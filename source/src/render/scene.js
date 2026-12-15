// Renderer, lighting, sky and the level. Level meshes are generated from the active layout's collision boxes (so what
// you see is what you collide with), then dressed generically: gable roofs, windows, roller doors, fridge, ute,
// clothesline, compost heaps, trees. buildLevel() runs again whenever the sim swaps in a newly generated map.
import {
  WebGLRenderer, Scene, PerspectiveCamera, HemisphereLight, DirectionalLight, PointLight, FogExp2, Color, Mesh, Group,
  BoxGeometry, CylinderGeometry, SphereGeometry, ConeGeometry, PlaneGeometry, TorusGeometry, CircleGeometry, RingGeometry, IcosahedronGeometry,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, DoubleSide, ACESFilmicToneMapping, SRGBColorSpace, RepeatWrapping,
  PCFSoftShadowMap, Vector3, Shape, ExtrudeGeometry, PMREMGenerator, InstancedMesh, Object3D, BufferGeometry, Float32BufferAttribute,
} from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { Water } from 'three/examples/jsm/objects/Water.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAMERA } from '../contracts.js';
import { TEX, pbr, applyBlenderPBR, loadExternalTex } from './textures.js';
import { heightAt } from '../sim/world.js';

const std = (o) => new MeshStandardMaterial(o);
// tiled PBR material: albedo + generated normal/roughness maps, world-space UVs (scale = metres per tile)
const tiled = (tex, scale, o = {}, p = {}) => {
  const { normalMap, roughnessMap } = pbr(tex, p);
  const m = std({ map: tex, normalMap, roughnessMap, roughness: 1, ...o });
  m.normalScale.set(p.ns ?? 1, p.ns ?? 1);
  m.userData.uvScale = scale; return m;
};

export const SUN_DIR = new Vector3(0.52, 0.72, 0.46).normalize();

export function createScene(canvas) {
  const renderer = new WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = ACESFilmicToneMapping; // punchy anime contrast & highlight saturation
  renderer.toneMappingExposure = 0.86;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(CAMERA.fov, 16 / 9, 0.1, 2000);

  // ---- physical sky (Preetham) — also baked into a PMREM environment so every PBR surface picks up sky light and
  //      reflections that match the sun
  const sky = new Sky();
  sky.scale.setScalar(1800);
  const su = sky.material.uniforms;
  su.turbidity.value = 1.6; su.rayleigh.value = 3.1; su.mieCoefficient.value = 0.0025; su.mieDirectionalG.value = 0.88;
  su.sunPosition.value.copy(SUN_DIR).multiplyScalar(1000);
  scene.add(sky);
  const pmrem = new PMREMGenerator(renderer);
  const envScene = new Scene();
  const envSky = new Sky(); envSky.scale.setScalar(1000); envScene.add(envSky);
  Object.assign(envSky.material.uniforms, { turbidity: { value: 1.6 }, rayleigh: { value: 3.1 }, mieCoefficient: { value: 0.0025 }, mieDirectionalG: { value: 0.88 } });
  envSky.material.uniforms.sunPosition.value.copy(SUN_DIR).multiplyScalar(1000);
  const groundDisc = new Mesh(new CircleGeometry(900, 16), new MeshBasicMaterial({ color: '#3b6a2c' })); groundDisc.rotation.x = -Math.PI / 2; groundDisc.position.y = -2; envScene.add(groundDisc);
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.92;
  scene.fog = new FogExp2(new Color('#9bd6ff'), 0.0012);

  // ---- light: crisp summer anime Kiwi arvo
  const hemi = new HemisphereLight('#bfe2ff', '#3a6a2e', 0.50);
  scene.add(hemi);
  const sun = new DirectionalLight('#fff3dc', 3.9);
  sun.position.copy(SUN_DIR).multiplyScalar(70).add(new Vector3(2, 0, 0));
  sun.target.position.set(2, 0, 0);
  sun.castShadow = true;
  const isMobile = typeof window !== 'undefined' && (navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches);
  sun.shadow.mapSize.set(isMobile ? 1024 : 2048, isMobile ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -40; sc.right = 40; sc.top = 40; sc.bottom = -40; sc.near = 10; sc.far = 160;
  sun.shadow.bias = -0.00025; sun.shadow.normalBias = 0.025; sun.shadow.radius = 3;
  scene.add(sun, sun.target);

  // ---- materials
  const M = {
    grass: tiled(TEX.grass(), 3, {}, { strength: 1.2, rough: [0.8, 1] }), dirt: tiled(TEX.dirt(), 3, {}, { strength: 3 }),
    compost: tiled(TEX.compost(), 3, {}, { strength: 4, rough: [0.5, 0.95] }),
    planks: tiled(TEX.planks(), 2.4, {}, { strength: 3, rough: [0.45, 0.9] }), planksDark: tiled(TEX.planks(), 2.4, { color: '#a08870' }, { strength: 3, rough: [0.5, 0.9] }),
    wbCream: tiled(TEX.weatherboard('#efe4bd'), 2, {}, { strength: 5, rough: [0.45, 0.75] }), wbBlue: tiled(TEX.weatherboard('#a9cfd2'), 2, {}, { strength: 5, rough: [0.45, 0.75] }),
    corrGarage: tiled(TEX.corrugated('#7f9a8c'), 2, { metalness: 0.6 }, { strength: 3, rough: [0.3, 0.7] }),
    corrShed: tiled(TEX.corrugated('#5f7f55'), 2, { metalness: 0.5 }, { strength: 3, rough: [0.35, 0.75] }),
    corrRoof: tiled(TEX.corrugated('#b5452e'), 2, { metalness: 0.45 }, { strength: 3, rough: [0.3, 0.7] }),
    corrZinc: tiled(TEX.corrugated('#c4cac6'), 2, { metalness: 0.85 }, { strength: 3, rough: [0.2, 0.55] }),
    palings: tiled(TEX.palings(), 2.5, {}, { strength: 4 }), hedge: tiled(TEX.hedge(), 3, {}, { strength: 6, rough: [0.6, 0.95] }),
    brick: tiled(TEX.brick(), 2, {}, { strength: 5, invert: true, rough: [0.7, 0.95] }),
    white: std({ color: '#f3f3ef', roughness: 0.25 }), black: std({ color: '#1b1b1b', roughness: 0.6 }),
    dark: std({ color: '#151210', roughness: 1 }), glass: new MeshPhysicalMaterial({ color: '#385e75', roughness: 0.14, metalness: 0.1, transmission: 0, reflectivity: 0.8, clearcoat: 0.9, envMapIntensity: 0.9 }),
    frame: std({ color: '#f7f7f2', roughness: 0.45 }), steel: std({ color: '#b9c2c7', metalness: 0.9, roughness: 0.28 }),
  };
  const LOOK = {
    grass: [M.dirt, M.dirt, M.grass, M.dirt, M.dirt, M.dirt], compost: M.compost,
    garage: M.corrGarage, hedge: M.hedge, fence: M.palings, brick: M.brick,
    bach: [M.wbCream, M.wbCream, M.corrRoof, M.wbCream, M.wbCream, M.wbCream],
    deck: [M.planksDark, M.planksDark, M.planks, M.planksDark, M.planksDark, M.planksDark], lowhedge: M.hedge,
    carportwall: M.wbBlue, shed: M.corrShed, carportroof: M.corrZinc, porch: [M.planksDark, M.planksDark, M.planks, M.planksDark, M.planksDark, M.planksDark],
    step: M.planks,
  };

  M.sand = tiled(TEX.sand(), 3, {}, { strength: 2.0, rough: [0.75, 0.95] });
  M.geothermal = tiled(TEX.geothermal(), 3, {}, { strength: 2.5, rough: [0.6, 0.92] });
  M.wbYellow = tiled(TEX.weatherboard('#f2d98a'), 2, {}, { strength: 5, rough: [0.45, 0.75] });
  LOOK.bachblue = [M.wbBlue, M.wbBlue, M.corrZinc, M.wbBlue, M.wbBlue, M.wbBlue];
  LOOK.bachyellow = [M.wbYellow, M.wbYellow, M.corrShed, M.wbYellow, M.wbYellow, M.wbYellow];
  applyBlenderPBR('grass', M.grass);
  applyBlenderPBR('sand', M.sand);
  applyBlenderPBR('weatherboard', M.wbCream);
  applyBlenderPBR('corrugated', M.corrRoof);
  applyBlenderPBR('brick', M.brick);
  applyBlenderPBR('geothermal', M.geothermal);
  const STATIC_MATS = new Set(Object.values(M));

  const addTo = (parent, geo, mat, x, y, z, o = {}) => {
    const m = new Mesh(geo, mat); m.position.set(x, y, z);
    if (o.ry) m.rotation.y = o.ry; if (o.rx) m.rotation.x = o.rx; if (o.rz) m.rotation.z = o.rz;
    if (o.s) m.scale.setScalar(o.s);
    m.castShadow = o.cast !== false; m.receiveShadow = true;
    parent.add(m); return m;
  };

  // ================================================================== static world (sky-side; never rebuilt)
  const world = new Group(); scene.add(world);
  const leafTex = TEX.hedge(), leafPbr = pbr(leafTex, { strength: 6, rough: [0.55, 0.9] });
  const leafMat = (color) => std({ color, map: leafTex, normalMap: leafPbr.normalMap, roughnessMap: leafPbr.roughnessMap, roughness: 1 });
  const hash = (x, y, z) => { const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - Math.floor(h); };
  const blobGeo = (detail, amp, seed) => {
    let g = new IcosahedronGeometry(1, detail); g.deleteAttribute('normal'); g.deleteAttribute('uv'); g = mergeVertices(g); // smooth, shared verts
    const p = g.attributes.position, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const n = 1 + amp * (hash(Math.round(x * 3) + seed, Math.round(y * 3), Math.round(z * 3)) - 0.5) + amp * 0.5 * (hash(x * 9 + seed, y * 9, z * 9) - 0.5);
      p.setXYZ(i, x * n, y * n, z * n);
      uv[i * 2] = (Math.atan2(z, x) / 6.283 + 0.5) * 4; uv[i * 2 + 1] = y * 2;
    }
    g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  };
  const crownGeos = [blobGeo(3, 0.35, 1), blobGeo(3, 0.35, 7), blobGeo(3, 0.4, 13)];
  const trunkTex = TEX.dirt(), trunkPbr = pbr(trunkTex, { strength: 5 });
  const trunk = std({ color: '#7a6250', map: trunkTex, normalMap: trunkPbr.normalMap, roughness: 1 });
  const crownG = leafMat('#7fbf5a'), crownG2 = leafMat('#9ccf6a'), crownR = std({ color: '#ff2a3a', roughness: 0.7, emissive: '#5a0008', emissiveIntensity: 0.4 });
  const flaxMat = std({ color: '#3f6b2a', roughness: 0.8, side: DoubleSide });
  const farGrass = (rep) => { const t = TEX.grass().clone(); t.repeat.set(rep, rep); t.needsUpdate = true; const p2 = pbr(TEX.grass(), { strength: 1.2, rough: [0.8, 1] }); const n = p2.normalMap.clone(); n.repeat.set(rep, rep); n.needsUpdate = true; return std({ map: t, normalMap: n, roughness: 1, color: '#d8e8c8' }); };
  const hillGeo = blobGeo(4, 0.12, 3), hillMat = farGrass(40);
  for (const [x, z, r, h] of [[-130, 40, 60, 28], [-65, 250, 70, 34], [75, 260, 80, 40], [150, 40, 60, 26], [-170, -20, 70, 30], [180, -40, 50, 20]]) {
    const m = addTo(world, hillGeo, hillMat, x, -3, z, { cast: false }); m.scale.set(r, h, r); m.rotation.y = x;
  }
  const water = new Water(new PlaneGeometry(1600, 700), {
    textureWidth: 512, textureHeight: 512, waterNormals: TEX.waterNormals(), sunDirection: SUN_DIR.clone(),
    sunColor: 0xfff2dd, waterColor: 0x0e4a6e, distortionScale: 2.2, fog: true,
  });
  water.rotation.x = -Math.PI / 2; water.position.set(0, -1.5, -410); water.material.uniforms.size.value = 6;
  scene.add(water);
  // Real rippled sand beach + animated shoreline foam band
  const beachMat = std({ color: '#f5e4be', map: M.sand.map, normalMap: M.sand.normalMap, roughness: 0.9 });
  addTo(world, new PlaneGeometry(1600, 60), beachMat, 0, -1.2, -65, { rx: -Math.PI / 2, cast: false });
  const foamMat = new MeshBasicMaterial({ color: '#eefaff', transparent: true, opacity: 0.42, depthWrite: false });
  const foamBand = addTo(world, new PlaneGeometry(1600, 3.6), foamMat, 0, -1.16, -61, { rx: -Math.PI / 2, cast: false });

  // Blender-rendered multi-layer NZ parallax horizon rings (Waitakere / Rangitoto + pohutukawa mid-ridge)
  const parFarMat = new MeshBasicMaterial({ transparent: true, opacity: 0.9, side: DoubleSide, depthWrite: false, fog: true, visible: false });
  const parMidMat = new MeshBasicMaterial({ transparent: true, opacity: 0.95, side: DoubleSide, depthWrite: false, fog: true, visible: false });
  addTo(world, new CylinderGeometry(280, 280, 68, 48, 1, true), parFarMat, 0, 22, 0, { cast: false });
  addTo(world, new CylinderGeometry(165, 165, 34, 48, 1, true), parMidMat, 0, 10, 0, { cast: false });
  loadExternalTex('assets/parallax/ridge_far.png', { srgb: true, repeat: true, rx: 3, ry: 1 }, (t) => { t.wrapT = t.wrapS = RepeatWrapping; parFarMat.map = t; parFarMat.visible = true; parFarMat.needsUpdate = true; });
  loadExternalTex('assets/parallax/ridge_mid.png', { srgb: true, repeat: true, rx: 4, ry: 1 }, (t) => { t.wrapT = t.wrapS = RepeatWrapping; parMidMat.map = t; parMidMat.visible = true; parMidMat.needsUpdate = true; });
  const cloudMat = std({ color: '#ffffff', roughness: 1, emissive: '#dfe8f2', emissiveIntensity: 0.55, fog: false });
  const clouds = new Group(); scene.add(clouds);
  const cloudGeo = blobGeo(2, 0.3, 21);
  for (let i = 0; i < 10; i++) {
    const g = new Group(); g.position.set(-300 + i * 70, 85 + (i % 3) * 14, -160 - (i % 4) * 50); clouds.add(g);
    for (let k = 0; k < 7; k++) { const m = new Mesh(cloudGeo, cloudMat); m.position.set(k * 8 - 24, (k % 2) * 5 + (k === 3 ? 6 : 0), (k % 3) * 4); m.scale.set(11 + (k % 3) * 3, 7 + (k % 2) * 3, 10); g.add(m); }
  }
  // swaying grass blade (instanced per level) with root-to-tip AO vertex color
  const grassUniforms = { uTime: { value: 0 } };
  const blade = new BufferGeometry();
  blade.setAttribute('position', new Float32BufferAttribute([-0.03, 0, 0, 0.03, 0, 0, -0.022, 0.33, 0, 0.022, 0.33, 0, -0.012, 0.66, 0, 0.012, 0.66, 0, 0, 1, 0], 3));
  blade.setAttribute('color', new Float32BufferAttribute([
    0.38, 0.48, 0.28,  0.38, 0.48, 0.28,
    0.65, 0.78, 0.46,  0.65, 0.78, 0.46,
    0.88, 0.96, 0.64,  0.88, 0.96, 0.64,
    1.00, 1.00, 0.76,
  ], 3));
  blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
  blade.computeVertexNormals();
  const bladeMat = std({ color: '#ffffff', vertexColors: true, roughness: 0.82, side: DoubleSide });
  bladeMat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = grassUniforms.uTime;
    sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float sway = sin(uTime * 1.7 + wp.x * 0.35 + wp.z * 0.21) * 0.6 + sin(uTime * 3.1 + wp.x * 1.3) * 0.25;
      transformed.x += sway * 0.12 * position.y * position.y;
      transformed.z += sway * 0.06 * position.y * position.y;`);
    sh.vertexShader = sh.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = vec3(0.0, 1.0, 0.0);');
  };
  const laneMat = new MeshBasicMaterial({ color: '#ffe14a', transparent: true, opacity: 0.55, depthWrite: false });
  const chevGeo = new ConeGeometry(0.35, 0.7, 3); chevGeo.rotateX(Math.PI / 2); chevGeo.scale(1, 0.15, 1);
  const ringMat = new MeshBasicMaterial({ color: '#43ff8a', transparent: true, opacity: 0.55, depthWrite: false });
  const fridgeGlow = std({ color: '#ffffff', emissive: '#7fe3ff', emissiveIntensity: 1.6 });
  const keep = new Set([...STATIC_MATS, crownG, crownG2, crownR, trunk, flaxMat, bladeMat, laneMat, ringMat, fridgeGlow]);

  // dynamic coastal time-of-day moods (indexed per level) & drifting pohutukawa petals
  const MOODS = [
    { sunDir: [0.52, 0.72, 0.46], sunCol: '#fff0d8', sunInt: 2.9, hemiSky: '#bfe0ff', hemiGnd: '#4a5e30', fog: '#86c5ec', turbidity: 1.4, rayleigh: 1.5 },
    { sunDir: [0.72, 0.34, 0.54], sunCol: '#ffcf94', sunInt: 3.4, hemiSky: '#ffd9b0', hemiGnd: '#594a28', fog: '#e4be9c', turbidity: 4.5, rayleigh: 3.4 },
    { sunDir: [-0.56, 0.62, 0.52], sunCol: '#fff7e8', sunInt: 3.5, hemiSky: '#d8eeff', hemiGnd: '#466238', fog: '#b9ddf0', turbidity: 1.8, rayleigh: 2.1 },
    { sunDir: [-0.74, 0.22, 0.48], sunCol: '#ff9658', sunInt: 2.9, hemiSky: '#8c9ed8', hemiGnd: '#3c3230', fog: '#c98d84', turbidity: 7.5, rayleigh: 4.0 },
  ];
  const baseSunDir = SUN_DIR.clone();
  const FOG0 = scene.fog.color.clone(), FOG_GOLD = new Color('#7fdcff'), HEMI0 = hemi.color.clone(), HEMI_GOLD = new Color('#9fe8ff'), SUN0 = sun.color.clone(), SUN_GOLD = new Color('#6fd8ff');
  const PETAL_N = 90;
  const petalMat = new MeshBasicMaterial({ color: '#ffffff', side: DoubleSide, transparent: true, opacity: 0.9, depthWrite: false });
  const petalGeo = new PlaneGeometry(0.11, 0.06);
  const petalMesh = new InstancedMesh(petalGeo, petalMat, PETAL_N);
  petalMesh.castShadow = false; petalMesh.frustumCulled = false; petalMesh.renderOrder = 15;
  scene.add(petalMesh);
  const petals = [];
  const pCol = new Color();
  for (let i = 0; i < PETAL_N; i++) {
    petals.push({ x: (Math.random() - 0.5) * 32, y: 0.5 + Math.random() * 8, z: (Math.random() - 0.5) * 32, vx: 0.4 + Math.random() * 0.6, vy: -(0.35 + Math.random() * 0.45), ph: Math.random() * 6.28 });
    pCol.set(i % 5 === 0 ? '#fff0a0' : i % 2 ? '#ff2a3a' : '#d81b2a');
    petalMesh.setColorAt(i, pCol);
  }
  const petalObj = new Object3D();
  let petalBounds = { x0: -20, x1: 20, z0: -20, z1: 20 };

  // ================================================================== level (rebuilt for every generated map)
  let level = null, lanes = null, ring = null, clothesline = null, current = null, fridgeDoor = null, fridgeLight = null, fridgeOpenT = 0, pitActors = [], envHazardMeshes = new Map(), portalMeshes = [], bounceMeshes = [];
  const DOOR_SIGNS = [[['GULLS', 'GO HOME'], '#ffffff', '#c22'], [['MIND', 'THE MOWER'], '#ffd21f', '#111'], [['NO', 'POSSUMS'], '#ffffff', '#1d4ea8'], [['BEWARE', 'OF THE', 'GULL'], '#ffd21f', '#111'], [['TRADES', 'ENTRANCE'], '#ffffff', '#333'], [['SHUT THE', 'GATE!'], '#ff5a3c', '#fff']];

  function disposeLevel(g) {
    g.traverse((o) => {
      if (o.geometry && o.geometry !== chevGeo && o.geometry !== blade && !crownGeos.includes(o.geometry)) o.geometry.dispose();
      if (o.material && !keep.has(o.material)) o.material.dispose?.();
    });
    scene.remove(g);
  }

  function buildLevel(L) {
    if (level) disposeLevel(level);
    current = L;
    pitActors = [];
    envHazardMeshes.clear();
    portalMeshes = [];
    bounceMeshes = [];
    const bm = L.biome;
    M.grass.color.set(bm ? bm.grass : '#ffffff');
    scene.fog.color.set(bm ? bm.fog : '#a9c9e2');
    sun.color.set(bm ? bm.sun : '#fff0d8');
    sun.intensity = bm ? bm.sunInt : 3.6;
    const isSunset = bm && bm.id === 'sunset';
    const curSunDir = isSunset ? new Vector3(0.66, 0.24, 0.71).normalize() : SUN_DIR;
    su.sunPosition.value.copy(curSunDir).multiplyScalar(1000);
    su.turbidity.value = isSunset ? 6.5 : 2.2;
    su.rayleigh.value = isSunset ? 3.2 : 2.6;
    hemi.color.set(isSunset ? '#ffd0a4' : '#cfe4ff');
    sun.position.copy(curSunDir).multiplyScalar(70).add(new Vector3(2, 0, 0));
    level = new Group(); scene.add(level);
    const add = (geo, mat, x, y, z, o = {}) => addTo(o.parent || level, geo, mat, x, y, z, o);
    const sign = (lines, w, h, x, y, z, ry, bg = '#ffd21f', fg = '#111') => add(new PlaneGeometry(w, h), std({ map: TEX.sign(lines, bg, fg), roughness: 0.7 }), x, y, z, { ry, cast: false });
    const A = L.arena;
    let sr = L.seed * 9301 + 49297; const rand = () => { sr = (sr * 9301 + 49297) % 233280; return sr / 233280; };

    // ---- collision boxes → meshes + carport/overpass timber support posts & festoon bulbs
    const bulbMat = new MeshBasicMaterial({ color: bm?.id === 'sunset' ? '#ffd86a' : '#fff4c8' });
    for (const b of L.boxes) {
      const mat = LOOK[b.look];
      if (!mat) continue;
      const mesh = new Mesh(worldBoxGeo(b, Array.isArray(mat) ? mat : [mat, mat, mat, mat, mat, mat]), mat);
      mesh.castShadow = b.kind !== 'ground'; mesh.receiveShadow = true;
      level.add(mesh);
      // Corrugated lean-to roof overhang + fascia trim for shed / garage boxes
      if (b.look === 'shed' || b.look === 'garage') {
        const bw = b.max[0] - b.min[0], bd = b.max[2] - b.min[2], bx = (b.min[0] + b.max[0]) / 2, bz = (b.min[2] + b.max[2]) / 2;
        add(new BoxGeometry(bw + 0.55, 0.12, bd + 0.55), M.corrRoof, bx, b.max[1] + 0.08, bz, { rx: 0.05 });
        add(new BoxGeometry(bw + 0.14, 0.16, bd + 0.14), M.planksDark, bx, b.min[1] + 0.08, bz);
      }
      if (b.kind === 'roof' && b.min[1] > 1.5) {
        const rx0 = b.min[0] + 0.18, rx1 = b.max[0] - 0.18, rz0 = b.min[2] + 0.18, rz1 = b.max[2] - 0.18, h = b.min[1];
        for (const px of [rx0, rx1]) for (const pz of [rz0, rz1]) add(new BoxGeometry(0.22, h, 0.22), M.planksDark, px, h / 2, pz);
        // Festoon string bulbs along north & south roof eaves
        const span = b.max[0] - b.min[0];
        const nb = Math.max(3, Math.floor(span / 1.8));
        for (const ez of [b.min[2] + 0.05, b.max[2] - 0.05]) {
          for (let i = 0; i < nb; i++) {
            const bx = b.min[0] + (i + 0.5) * (span / nb);
            add(new SphereGeometry(0.08, 8, 6), bulbMat, bx, h - 0.08 - Math.sin(((i + 0.5) / nb) * Math.PI) * 0.14, ez, { cast: false });
          }
        }
      }
    }

    // ---- houses: gable roof over the long axis, windows, chimney + TV aerial, a name sign
    L.houses.forEach((b, hi) => {
      const sx = b.max[0] - b.min[0], sz = b.max[2] - b.min[2], cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2, top = b.max[1];
      const alongZ = sz >= sx, span = alongZ ? sx : sz, len = (alongZ ? sz : sx) + 0.8, half = span / 2 + 0.4, rise = Math.min(2.2, span * 0.25);
      const slope = Math.hypot(half, rise), ang = Math.atan2(rise, half);
      const roofMat = LOOK[b.look][2];
      const wallMat = LOOK[b.look][0];
      for (const s of [-1, 1]) {
        const m = add(new BoxGeometry(alongZ ? slope : len, 0.14, alongZ ? len : slope), roofMat, cx + (alongZ ? s * half / 2 : 0), top + rise / 2, cz + (alongZ ? 0 : s * half / 2));
        if (alongZ) m.rotation.z = -s * ang; else m.rotation.x = s * ang;
      }
      const tri = new Shape(); tri.moveTo(-span / 2, 0); tri.lineTo(span / 2, 0); tri.lineTo(0, rise - 0.1); tri.closePath();
      const gable = new ExtrudeGeometry(tri, { depth: 0.1, bevelEnabled: false });
      for (const e of [-1, 1]) {
        const g = add(gable, wallMat, alongZ ? cx : cx + e * (sx / 2) - (e > 0 ? 0.1 : 0), top, alongZ ? cz + e * (sz / 2) - (e > 0 ? 0.1 : 0) : cz);
        if (!alongZ) g.rotation.y = Math.PI / 2;
      }
      // Crisp timber corner trim battens
      for (const tx of [b.min[0] + 0.05, b.max[0] - 0.05]) for (const tz of [b.min[2] + 0.05, b.max[2] - 0.05]) {
        add(new BoxGeometry(0.14, top, 0.14), M.frame, tx, top / 2, tz, { cast: false });
      }
      // windows on the long faces that face into the arena
      for (const side of [-1, 1]) {
        const face = alongZ ? (side < 0 ? b.min[0] : b.max[0]) : (side < 0 ? b.min[2] : b.max[2]);
        if (alongZ && (Math.abs(face - A.x0) < 0.2 || Math.abs(face - A.x1) < 0.2)) continue;
        const n = Math.max(1, Math.floor((len - 2) / 4.5));
        for (let i = 0; i < n; i++) {
          const u = (alongZ ? b.min[2] : b.min[0]) + (i + 0.5) * ((alongZ ? sz : sx) / n);
          const wx = alongZ ? face + side * 0.03 : u, wz = alongZ ? u : face + side * 0.03;
          add(new BoxGeometry(alongZ ? 0.08 : 1.9, 1.3, alongZ ? 1.9 : 0.08), M.frame, wx, top - 1.2, wz, { cast: false });
          add(new BoxGeometry(alongZ ? 0.06 : 1.7, 1.1, alongZ ? 1.7 : 0.06), M.glass, wx + (alongZ ? side * 0.02 : 0), top - 1.2, wz + (alongZ ? 0 : side * 0.02), { cast: false });
          add(new BoxGeometry(alongZ ? 0.09 : 1.75, 0.06, alongZ ? 1.75 : 0.09), M.frame, wx + (alongZ ? side * 0.02 : 0), top - 1.2, wz + (alongZ ? 0 : side * 0.02), { cast: false });
          add(new BoxGeometry(alongZ ? 0.09 : 0.06, 1.15, alongZ ? 0.06 : 0.09), M.frame, wx + (alongZ ? side * 0.02 : 0), top - 1.2, wz + (alongZ ? 0 : side * 0.02), { cast: false });
        }
        if (hi === 0 && side === (cx < (A.x0 + A.x1) / 2 ? 1 : -1)) {
          const sxp = alongZ ? face + side * 0.1 : cx, szp = alongZ ? cz + 0.9 : face + side * 0.1;
          sign(['THE BACH', 'EST. ' + (1962 + (L.n * 7) % 30)], 2.6, 1.0, sxp, top - 0.45, szp, alongZ ? side * Math.PI / 2 : (side > 0 ? 0 : Math.PI), '#f4ecd0', '#2b4a6b');
        }
      }
      if (hi === 0) {
        add(new BoxGeometry(0.7, 1.6, 0.7), M.brick, cx + (alongZ ? -span * 0.2 : len * 0.2), top + rise * 0.6, cz + (alongZ ? -len * 0.25 : 0));
        add(new CylinderGeometry(0.03, 0.03, 2, 6), M.steel, cx, top + rise + 0.9, cz + (alongZ ? len * 0.2 : 0));
        for (let i = 0; i < 5; i++) add(new BoxGeometry(1.4 - i * 0.2, 0.03, 0.03), M.steel, cx, top + rise + 1.2 + i * 0.18, cz + (alongZ ? len * 0.2 : 0), { cast: false });
      }
    });

    // ---- garage roller doors (spawn points) with cheeky signs
    const garage = L.boxes.find((b) => b.look === 'garage');
    const gz = garage ? garage.max[2] : A.z0;
    L.doors.forEach((d, i) => {
      add(new BoxGeometry(4.6, 3.1, 0.3), M.dark, d.x, 1.55, gz + 0.1, { cast: false });
      add(new BoxGeometry(4.6, 1.1, 0.12), tiled(TEX.corrugated('#d8d2bf'), 1, { metalness: 0.3 }, { strength: 2 }), d.x, 2.55, gz + 0.18);
      add(new BoxGeometry(5, 0.25, 0.4), M.frame, d.x, 3.2, gz + 0.2);
      for (const sx of [-2.4, 2.4]) add(new BoxGeometry(0.2, 3.2, 0.4), M.frame, d.x + sx, 1.6, gz + 0.2);
      const [lines, bg, fg] = DOOR_SIGNS[(i + L.n) % DOOR_SIGNS.length];
      sign(lines, 2.2, 1.1, d.x, 3.6, gz + 0.22, 0, bg, fg);
    });

    // ---- porch railing (see-through) and carport posts
    for (const b of L.boxes) if (b.look === 'rail') {
      const x = (b.min[0] + b.max[0]) / 2, len = b.max[2] - b.min[2], cz = (b.min[2] + b.max[2]) / 2, top = b.max[1];
      add(new BoxGeometry(0.14, 0.08, len), M.planks, x, top - 0.04, cz);
      add(new BoxGeometry(0.06, 0.05, len), M.planksDark, x, b.min[1] + 0.45, cz, { cast: false });
      for (let z = b.min[2] + 0.1; z <= b.max[2]; z += 1.5) add(new BoxGeometry(0.1, top - b.min[1], 0.1), M.planksDark, x, (top + b.min[1]) / 2, z);
    }
    for (const b of L.boxes) if (b.kind === 'roof') {
      for (const [x, z] of [[b.min[0] + 0.15, b.min[2] + 0.1], [b.max[0] - 0.15, b.min[2] + 0.1], [b.min[0] + 0.15, b.max[2] - 0.1], [b.max[0] - 0.15, b.max[2] - 0.1]]) add(new BoxGeometry(0.25, b.min[1], 0.25), M.planksDark, x, b.min[1] / 2, z);
      add(new BoxGeometry(b.max[0] - b.min[0] + 0.2, 0.3, 0.2), M.frame, (b.min[0] + b.max[0]) / 2, b.min[1] + 0.15, b.min[2] - 0.05);
    }
    for (const s of L.signs) sign(s.lines, 1.5, 1.5, s.x, s.y, s.z, s.ry || 0, s.bg || '#ffd21f', s.fg || '#111');

    // ---- objective: Bach Beer Fridge (with hinged door & stocked glowing interior) & Pie Warmer
    const F = L.fridge;
    const fridge = new Group(); fridge.position.set(F.x, 0, F.z); level.add(fridge);
    // hollow fridge cabinet (back, sides, top, bottom) + icy-blue lit interior shelves with beer cans
    add(new BoxGeometry(2.3, 2.2, 0.2), M.white, 0, 1.1, 0.55, { parent: fridge });
    add(new BoxGeometry(0.18, 2.2, 1.1), M.white, -1.06, 1.1, -0.05, { parent: fridge });
    add(new BoxGeometry(0.18, 2.2, 1.1), M.white, 1.06, 1.1, -0.05, { parent: fridge });
    add(new BoxGeometry(2.3, 0.2, 1.1), M.white, 0, 2.1, -0.05, { parent: fridge });
    add(new BoxGeometry(2.3, 0.25, 1.1), M.white, 0, 0.125, -0.05, { parent: fridge });
    add(new PlaneGeometry(1.9, 1.7), std({ color: '#cceeff', emissive: '#6ad8ff', emissiveIntensity: 0.75, roughness: 0.3 }), 0, 1.1, 0.44, { parent: fridge, ry: Math.PI, cast: false });
    const canMat = std({ map: TEX.canLabel(), roughness: 0.3, metalness: 0.5 });
    for (const sy of [0.6, 1.15, 1.65]) {
      add(new BoxGeometry(1.85, 0.04, 0.8), M.steel, 0, sy, 0.02, { parent: fridge, cast: false });
      for (let i = -3; i <= 3; i++) add(new CylinderGeometry(0.07, 0.07, 0.22, 10), canMat, i * 0.24, sy + 0.13, -0.15, { parent: fridge, cast: false });
    }
    fridgeLight = new PointLight('#7fe3ff', 0, 8, 2);
    fridgeLight.position.set(0, 1.2, -0.2);
    fridge.add(fridgeLight);
    // hinged door (pivots on left edge x=-1.15, z=-0.62, swings open toward -Z)
    fridgeDoor = new Group(); fridgeDoor.position.set(-1.15, 0, -0.6); fridge.add(fridgeDoor);
    add(new BoxGeometry(2.3, 2.16, 0.12), M.white, 1.15, 1.08, 0, { parent: fridgeDoor });
    add(new BoxGeometry(2.2, 0.03, 0.02), M.black, 1.15, 1.45, -0.07, { parent: fridgeDoor, cast: false });
    for (const y of [0.8, 1.8]) add(new BoxGeometry(0.08, 0.5, 0.08), M.steel, 2.1, y, -0.1, { parent: fridgeDoor });
    add(new PlaneGeometry(1.5, 0.75), std({ map: TEX.sign(['BEERS', 'HANDS OFF'], '#ffffff', '#1d4ea8'), roughness: 0.5 }), 1.05, 1.85, -0.075, { parent: fridgeDoor, ry: Math.PI, cast: false });
    add(new BoxGeometry(2.0, 0.08, 0.05), fridgeGlow, 1.15, 0.18, -0.07, { parent: fridgeDoor, cast: false });
    ring = add(new TorusGeometry(2.4, 0.07, 6, 48), ringMat, 0, 0.06, -0.3, { parent: fridge, rx: Math.PI / 2, cast: false });
    const warmer = new Group(); warmer.position.set(F.x + 2.1, 0, F.z); level.add(warmer);
    add(new BoxGeometry(1.2, 0.5, 1.0), M.steel, 0, 0.25, 0, { parent: warmer });
    add(new BoxGeometry(1.15, 0.55, 0.95), std({ color: '#ffb36b', emissive: '#ff7a1a', emissiveIntensity: 0.9, transparent: true, opacity: 0.55, roughness: 0.1 }), 0, 0.78, 0, { parent: warmer, cast: false });
    const pieMat = std({ color: '#c98a3c', roughness: 0.7 });
    for (let i = 0; i < 6; i++) add(new CylinderGeometry(0.15, 0.13, 0.08, 12), pieMat, -0.35 + (i % 3) * 0.35, 0.6 + Math.floor(i / 3) * 0.24, 0, { parent: warmer, cast: false });
    const warmLight = new PointLight('#ff9a4a', 6, 7, 2); warmLight.position.set(F.x + 1.4, 1.4, F.z - 1.1); level.add(warmLight);
    const crateMat = std({ color: '#c79a52', roughness: 0.9 }), bottleMat = std({ color: '#5a2d0c', roughness: 0.25, metalness: 0.1 });
    for (const [dx, dz, n] of [[-2.4, 0.5, 2], [-2.6, -1, 1]]) for (let k = 0; k < n; k++) {
      add(new BoxGeometry(0.9, 0.45, 0.6), crateMat, F.x + dx, 0.23 + k * 0.46, F.z + dz);
      for (let i = 0; i < 6; i++) add(new CylinderGeometry(0.05, 0.05, 0.22, 6), bottleMat, F.x + dx - 0.3 + (i % 3) * 0.3, 0.55 + k * 0.46, F.z + dz - 0.12 + Math.floor(i / 3) * 0.24, { cast: false });
    }
    const X = L.extras || {};
    if (X.couch) {
      const cg = new Group(); cg.position.set(X.couch.x, 0, X.couch.z); cg.rotation.y = 0.3; level.add(cg);
      const seatMat = std({ map: TEX.swandri(), roughness: 0.92 }), accentPillow = std({ color: '#d89b32', roughness: 0.85 });
      for (const lx of [-1.05, 1.05]) for (const lz of [-0.36, 0.36]) add(new BoxGeometry(0.12, 0.22, 0.12), M.planksDark, lx, 0.11, lz, { parent: cg, cast: false });
      add(new BoxGeometry(2.35, 0.14, 0.92), M.planksDark, 0, 0.26, 0, { parent: cg });
      add(new BoxGeometry(2.15, 0.24, 0.84), seatMat, 0, 0.44, -0.02, { parent: cg });
      add(new BoxGeometry(2.35, 0.62, 0.24), seatMat, 0, 0.68, 0.36, { parent: cg });
      for (const sx of [-1.08, 1.08]) add(new BoxGeometry(0.18, 0.44, 0.9), M.planksDark, sx, 0.5, 0, { parent: cg });
      add(new BoxGeometry(0.45, 0.34, 0.16), accentPillow, -0.65, 0.66, 0.18, { parent: cg, ry: 0.25, rz: 0.12, cast: false });
    }
    if (X.ute) {
      const ute = new Group(); ute.position.set(X.ute.x, 0, X.ute.z); ute.rotation.y = X.ute.ry || 0; level.add(ute);
      const paint = std({ color: ['#f1f1ee', '#c8302a', '#2a5ab8', '#3a3a3a'][L.n % 4], roughness: 0.3, metalness: 0.5, clearcoat: 1 }), tyre = std({ color: '#161616', roughness: 0.9 });
      add(new BoxGeometry(5.3, 0.75, 3.6), paint, 0, 0.85, 0, { parent: ute });
      add(new BoxGeometry(1.9, 0.8, 3.5), paint, -1.1, 1.6, 0, { parent: ute });
      add(new BoxGeometry(1.6, 0.6, 3.52), M.glass, -1.15, 1.62, 0, { parent: ute, cast: false });
      for (const [x, z] of [[-1.7, -1.75], [-1.7, 1.75], [1.7, -1.75], [1.7, 1.75]]) add(new CylinderGeometry(0.45, 0.45, 0.35, 16), tyre, x, 0.45, z, { parent: ute, rx: Math.PI / 2 });
      add(new BoxGeometry(2.6, 0.08, 0.6), std({ color: '#ff5a3c', roughness: 0.4 }), 1.3, 1.3, 0.2, { parent: ute, ry: 0.15 });
    }
    if (X.chillybin) {
      const bin = new Group(); bin.position.set(X.chillybin.x, 0, X.chillybin.z); level.add(bin);
      add(new BoxGeometry(2, 0.75, 1.5), std({ color: '#2a7fd4', roughness: 0.5 }), 0, 0.38, 0, { parent: bin });
      add(new BoxGeometry(2.05, 0.16, 1.55), M.white, 0, 0.82, 0, { parent: bin });
    }
    clothesline = null;
    if (X.clothesline) {
      const cl = new Group(); cl.position.set(X.clothesline.x, 0, X.clothesline.z); level.add(cl);
      add(new CylinderGeometry(0.05, 0.06, 2.4, 8), M.steel, 0, 1.2, 0, { parent: cl });
      for (let i = 0; i < 4; i++) add(new BoxGeometry(3.2, 0.04, 0.04), M.steel, 0, 2.35, 0, { parent: cl, ry: i * Math.PI / 4, cast: false });
      const cloth = ['#e3423a', '#2e6fd8', '#ffd23a', '#ffffff', '#1d1d1d'];
      for (let i = 0; i < 5; i++) { const a = i * 1.3; add(new PlaneGeometry(0.6, 0.8), std({ color: cloth[i], roughness: 1, side: DoubleSide }), Math.cos(a) * 1.1, 1.9, Math.sin(a) * 1.1, { parent: cl, ry: -a }); }
      clothesline = cl;
    }
    if (X.bee) {
      const bee = new Group(); bee.position.set(X.bee.x, X.bee.y, X.bee.z); bee.rotation.y = -0.8; level.add(bee);
      add(new SphereGeometry(0.28, 16, 12), std({ color: '#ffcc1a', roughness: 0.4 }), 0, 0.35, 0, { parent: bee });
      for (const z of [-0.08, 0.08]) add(new TorusGeometry(0.27, 0.035, 6, 16), std({ color: '#d83a2a' }), 0, 0.35, z, { parent: bee, cast: false });
      add(new SphereGeometry(0.18, 14, 10), std({ color: '#d83a2a' }), 0, 0.42, -0.36, { parent: bee });
      for (const s of [-1, 1]) add(new BoxGeometry(0.45, 0.04, 0.18), std({ color: '#3a7be0' }), s * 0.3, 0.62, 0, { parent: bee, rz: s * 0.4 });
      for (const s of [-1, 1]) add(new CylinderGeometry(0.1, 0.1, 0.05, 12), std({ color: '#3a7be0' }), s * 0.2, 0.1, 0, { parent: bee, rz: Math.PI / 2 });
    }
    if (X.gnome) {
      const gn = new Group(); gn.position.set(X.gnome.x, 0, X.gnome.z); level.add(gn);
      add(new CylinderGeometry(0.16, 0.2, 0.4, 10), std({ color: '#2f6fe0' }), 0, 0.2, 0, { parent: gn });
      add(new SphereGeometry(0.13, 12, 10), std({ color: '#f2c6a0' }), 0, 0.5, 0, { parent: gn });
      add(new ConeGeometry(0.14, 0.32, 10), std({ color: '#d8302a' }), 0, 0.72, 0, { parent: gn });
    }

    // ---- environmental level hazards (BBQ gas bottle, Angry Wasp Nest, Live Power-Line Puddle)
    for (const hz of L.envHazards || []) {
      const g = new Group(); g.position.set(hz.x, hz.y || 0, hz.z); level.add(g);
      const ringCol = hz.kind === 'bbq' ? '#ff5a1a' : hz.kind === 'wasp' ? '#ffd21f' : '#38d8ff';
      const warnRing = add(new RingGeometry(1.15, 1.45, 24), new MeshBasicMaterial({ color: ringCol, transparent: true, opacity: 0.48, side: DoubleSide, depthWrite: false }), 0, 0.04, 0, { parent: g, rx: -Math.PI / 2, cast: false });
      const activeGroup = new Group(); g.add(activeGroup);
      const hazardSign = (lines, bg, fg, y) => {
        const sm = std({ map: TEX.sign(lines, bg, fg), roughness: 0.7 });
        add(new PlaneGeometry(0.95, 0.38), sm, 0, y, 0.01, { parent: activeGroup, cast: false });
        add(new PlaneGeometry(0.95, 0.38), sm, 0, y, -0.01, { parent: activeGroup, ry: Math.PI, cast: false });
      };
      if (hz.kind === 'bbq') {
        // 4-legged Kiwi hooded BBQ + red propane gas bottle + clear "GAS BBQ" sign
        for (const sx of [-0.42, 0.42]) for (const sz of [-0.26, 0.26]) add(new CylinderGeometry(0.035, 0.035, 0.72, 6), M.steel, sx, 0.36, sz, { parent: activeGroup, cast: false });
        add(new BoxGeometry(1.0, 0.22, 0.62), M.black, 0, 0.78, 0, { parent: activeGroup });
        add(new BoxGeometry(0.9, 0.04, 0.52), std({ color: '#ff5a1a', emissive: '#cc2800', emissiveIntensity: 0.7 }), 0, 0.9, 0, { parent: activeGroup, cast: false });
        add(new CylinderGeometry(0.2, 0.22, 0.52, 12), std({ color: '#d82820', roughness: 0.4 }), -0.72, 0.26, 0, { parent: activeGroup });
        hazardSign(['GAS BBQ', 'SHOOT ME'], '#ffd21f', '#111', 1.32);
      } else if (hz.kind === 'wasp') {
        // Timber post + yellow-black striped wasp nest + hovering wasps + "WASPS!" sign
        add(new CylinderGeometry(0.07, 0.09, 1.85, 8), M.planksDark, 0, 0.92, 0, { parent: activeGroup });
        add(new BoxGeometry(0.62, 0.07, 0.07), M.planksDark, 0.22, 1.8, 0, { parent: activeGroup, cast: false });
        add(new SphereGeometry(0.32, 12, 10), std({ color: '#e6b830', roughness: 0.8 }), 0.42, 1.48, 0, { parent: activeGroup, sy: 1.3 });
        add(new TorusGeometry(0.31, 0.04, 6, 16), M.black, 0.42, 1.48, 0, { parent: activeGroup, rx: Math.PI / 2, cast: false });
        hazardSign(['WASPS!', 'SHOOT ME'], '#ffd21f', '#111', 2.05);
      } else {
        // High-voltage yellow/black transformer box + insulators + glowing zap pool + "ZAP! 240V" sign
        add(new BoxGeometry(0.75, 0.95, 0.55), std({ color: '#f2c41f', roughness: 0.45 }), 0, 0.48, 0, { parent: activeGroup });
        add(new BoxGeometry(0.77, 0.14, 0.57), M.black, 0, 0.2, 0, { parent: activeGroup, cast: false });
        add(new CylinderGeometry(0.06, 0.08, 0.22, 8), M.steel, -0.2, 1.05, 0, { parent: activeGroup, cast: false });
        add(new CylinderGeometry(0.06, 0.08, 0.22, 8), M.steel, 0.2, 1.05, 0, { parent: activeGroup, cast: false });
        add(new CircleGeometry(1.1, 20), new MeshBasicMaterial({ color: '#38d8ff', transparent: true, opacity: 0.5, depthWrite: false }), 0, 0.03, 0, { parent: activeGroup, rx: -Math.PI / 2, cast: false });
        hazardSign(['ZAP! 240V', 'SHOOT ME'], '#38d8ff', '#111', 1.4);
      }
      envHazardMeshes.set(hz.id, { activeGroup, warnRing });
    }

    // ---- teleport portals (cyan/orange player fast-travel, purple pest back-to-start warp)
    const portalPadMat = std({ color: '#242b33', roughness: 0.75, metalness: 0.25 });
    for (const p of L.portals || []) {
      const g = new Group(); g.position.set(p.x, p.y || 0, p.z); level.add(g);
      const col = p.color || '#38d8ff';
      add(new CylinderGeometry(1.18, 1.28, 0.1, 24), portalPadMat, 0, 0.05, 0, { parent: g, cast: false });
      const outer = add(new TorusGeometry(1.06, 0.09, 10, 28), new MeshBasicMaterial({ color: col }), 0, 0.11, 0, { parent: g, rx: Math.PI / 2, cast: false });
      const swirl = add(new TorusGeometry(0.68, 0.05, 8, 22), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.85 }), 0, 0.14, 0, { parent: g, rx: Math.PI / 2, cast: false });
      const disc = add(new CircleGeometry(0.98, 24), new MeshBasicMaterial({ color: col, transparent: true, opacity: 0.32, side: DoubleSide, depthWrite: false }), 0, 0.11, 0, { parent: g, rx: -Math.PI / 2, cast: false });
      const arch = add(new TorusGeometry(0.95, 0.065, 8, 24, Math.PI), new MeshBasicMaterial({ color: col }), 0, 0.18, 0, { parent: g, cast: false });
      portalMeshes.push({ outer, swirl, disc, arch, kind: p.kind });
    }
    for (const bp of L.bouncePads || []) {
      const g = new Group(); g.position.set(bp.x, bp.y || 0, bp.z); level.add(g);
      add(new TorusGeometry(0.75, 0.24, 10, 22), M.black, 0, 0.24, 0, { parent: g, rx: Math.PI / 2 });
      const spring = add(new CylinderGeometry(0.62, 0.62, 0.14, 20), new MeshBasicMaterial({ color: '#ffd21f' }), 0, 0.34, 0, { parent: g, cast: false });
      add(new RingGeometry(0.85, 1.05, 24), new MeshBasicMaterial({ color: '#ffd21f', transparent: true, opacity: 0.55, side: DoubleSide, depthWrite: false }), 0, 0.04, 0, { parent: g, rx: -Math.PI / 2, cast: false });
      bounceMeshes.push(spring);
    }

    // ---- themed pit contents: shark tide-pool, Rotorua mud pool, rusty scrapyard mulcher, or compost & worms
    const heap = std({ map: TEX.compost(), roughness: 1 }), peel = std({ color: '#f2cf3a', roughness: 0.6 });
    const tideMat = new MeshBasicMaterial({ color: '#1ca8c9', transparent: true, opacity: 0.72, depthWrite: false });
    const sharkMat = std({ color: '#465460', roughness: 0.45 }), eelMat = std({ color: '#2b4a3a', roughness: 0.35 });
    const mudMat = std({ color: '#6e5a4a', roughness: 0.2 }), mudBubbleMat = std({ color: '#7c6654', roughness: 0.25 }), sulfurMat = std({ color: '#c9b83a', roughness: 0.85 });
    const rustBladeMat = std({ color: '#8a3e1f', metalness: 0.65, roughness: 0.55 }), scrapMat = std({ color: '#6c747a', metalness: 0.7, roughness: 0.5 });
    const wormMat = std({ color: '#e87a8a', roughness: 0.35 }), jandalBlue = std({ color: '#2b6ef0', roughness: 0.6 });
    for (const p of L.pits) {
      const w = p.x1 - p.x0, d = p.z1 - p.z0, cx = (p.x0 + p.x1) / 2, cz = (p.z0 + p.z1) / 2;
      const theme = p.theme || 'compost';
      if (theme === 'shark') {
        const pool = add(new PlaneGeometry(w - 0.1, d - 0.1), tideMat, cx, -6.05, cz, { rx: -Math.PI / 2, cast: false });
        pool.renderOrder = 3;
        for (let i = 0; i < 6; i++) {
          const rock = add(new SphereGeometry(0.6 + rand() * 0.5, 8, 6), M.steel, p.x0 + 0.7 + rand() * Math.max(0.2, w - 1.4), -6.85, p.z0 + 0.7 + rand() * Math.max(0.2, d - 1.4), { cast: false });
          rock.scale.set(1.2, 0.5, 1);
        }
        const nSharks = Math.max(2, Math.min(4, Math.round((w * d) / 45)));
        for (let i = 0; i < nSharks; i++) {
          const fin = new Group();
          addTo(fin, new ConeGeometry(0.22, 0.72, 4), sharkMat, 0, 0.28, 0, { rx: -0.25, cast: false });
          addTo(fin, new BoxGeometry(0.24, 0.18, 0.9), sharkMat, 0, -0.05, 0.05, { cast: false });
          level.add(fin);
          pitActors.push({ kind: 'shark', mesh: fin, cx, cz, rx: Math.max(1.0, w * 0.34), rz: Math.max(1.2, d * 0.36), spd: (0.7 + i * 0.25) * (i % 2 ? -1 : 1), ph: i * 2.1 });
        }
        for (let i = 0; i < 2; i++) {
          const eel = new Group();
          for (let s = 0; s < 3; s++) addTo(eel, new SphereGeometry(0.14 - s * 0.02, 7, 5), eelMat, 0, 0, s * 0.28, { cast: false });
          level.add(eel);
          pitActors.push({ kind: 'eel', mesh: eel, cx, cz, rx: Math.max(0.8, w * 0.28), rz: Math.max(1.0, d * 0.32), spd: 1.2 + i * 0.4, ph: i * 3.1 });
        }
      } else if (theme === 'mud') {
        const pool = add(new PlaneGeometry(w - 0.1, d - 0.1), mudMat, cx, -6.05, cz, { rx: -Math.PI / 2, cast: false });
        pool.renderOrder = 3;
        for (let i = 0; i < 5; i++) {
          const rock = add(new SphereGeometry(0.5 + rand() * 0.4, 7, 5), sulfurMat, p.x0 + 0.6 + rand() * Math.max(0.2, w - 1.2), -6.1, p.z0 + 0.6 + rand() * Math.max(0.2, d - 1.2), { cast: false });
          rock.scale.set(1.2, 0.4, 1);
        }
        for (let i = 0; i < 7; i++) {
          const bx = p.x0 + 1 + rand() * Math.max(0.4, w - 2), bz = p.z0 + 1 + rand() * Math.max(0.4, d - 2);
          const b = add(new SphereGeometry(0.32, 10, 8), mudBubbleMat, bx, -6.05, bz, { cast: false });
          pitActors.push({ kind: 'bubble', mesh: b, spd: 0.7 + rand() * 0.6, ph: rand() * 6.28 });
        }
      } else if (theme === 'mulcher') {
        for (let i = 0; i < 8; i++) add(new CylinderGeometry(0.14, 0.14, 0.32, 8), scrapMat, p.x0 + 0.6 + rand() * Math.max(0.2, w - 1.2), -6.85, p.z0 + 0.6 + rand() * Math.max(0.2, d - 1.2), { rx: Math.PI / 2, ry: rand() * 3, cast: false });
        for (let i = 0; i < 4; i++) add(new BoxGeometry(1.4, 0.12, 0.35), M.planksDark, p.x0 + 1 + rand() * Math.max(0.4, w - 2), -6.9, p.z0 + 1 + rand() * Math.max(0.4, d - 2), { ry: rand() * 3, cast: false });
        const nBlades = Math.max(2, Math.min(4, Math.round((w * d) / 42)));
        for (let i = 0; i < nBlades; i++) {
          const spin = new Group();
          const bz = p.z0 + ((i + 0.5) / nBlades) * d;
          spin.position.set(cx, -6.45, bz);
          addTo(spin, new CylinderGeometry(0.35, 0.42, 0.5, 10), scrapMat, 0, -0.25, 0, { cast: false });
          const blLen = Math.min(w * 0.78, 5.2);
          addTo(spin, new BoxGeometry(blLen, 0.08, 0.36), rustBladeMat, 0, 0, 0, { cast: false });
          addTo(spin, new BoxGeometry(0.36, 0.08, blLen), rustBladeMat, 0, 0.02, 0, { cast: false });
          level.add(spin);
          pitActors.push({ kind: 'blade', mesh: spin, spd: (i % 2 ? -1 : 1) * (5.5 + i * 1.1) });
        }
      } else {
        const n = Math.max(1, Math.round(w * d / 40));
        for (let i = 0; i < n; i++) { const r = 1.4 + rand() * 1.2; const m = add(new SphereGeometry(1, 16, 10), heap, p.x0 + r * 0.6 + rand() * Math.max(0.1, w - r * 1.2), -7, p.z0 + r * 0.6 + rand() * Math.max(0.1, d - r * 1.2), { cast: false }); m.scale.set(r, r * 0.45, r); }
        for (let i = 0; i < 8; i++) add(new BoxGeometry(0.35, 0.06, 0.12), peel, p.x0 + 0.4 + rand() * (w - 0.8), -6.85 + rand() * 0.3, p.z0 + 0.4 + rand() * (d - 0.8), { ry: i, cast: false });
        add(new BoxGeometry(0.38, 0.08, 0.22), jandalBlue, cx + 0.8, -6.85, cz - 0.6, { ry: 0.7, cast: false });
        for (let i = 0; i < 4; i++) {
          const worm = new Group();
          const wx = p.x0 + 1 + rand() * Math.max(0.4, w - 2), wz = p.z0 + 1 + rand() * Math.max(0.4, d - 2);
          worm.position.set(wx, -6.78, wz);
          for (let s = 0; s < 4; s++) addTo(worm, new SphereGeometry(0.13, 8, 6), wormMat, (s - 1.5) * 0.2, 0, 0, { cast: false });
          level.add(worm);
          pitActors.push({ kind: 'worm', mesh: worm, baseY: -6.78, ph: i * 1.7 });
        }
      }
    }

    // ---- harakeke and trees around the section
    for (const [x, z] of L.flax) {
      const g = new Group(); g.position.set(x, 0, z); g.scale.setScalar(1.1); level.add(g);
      for (let i = 0; i < 11; i++) { const a = i * 2.4, m = add(new PlaneGeometry(0.14, 1.6), flaxMat, Math.cos(a) * 0.1, 0.75, Math.sin(a) * 0.1, { parent: g, ry: a, cast: false }); m.rotation.order = 'YXZ'; m.rotation.x = 0.15 + (i % 3) * 0.12; }
    }
    const pohutukawa = (x, z, s) => {
      const g = new Group(); g.position.set(x, 0, z); g.scale.setScalar(s); level.add(g);
      for (let k = 0; k < 3; k++) { const m = add(new CylinderGeometry(0.18, 0.4, 3.6, 8), trunk, Math.cos(k * 2.1) * 0.5, 1.6, Math.sin(k * 2.1) * 0.5, { parent: g }); m.rotation.set(Math.sin(k * 2.1) * 0.3, 0, -Math.cos(k * 2.1) * 0.3); }
      for (let i = 0; i < 14; i++) {
        const a = i * 2.39, r = i < 2 ? 0.3 : 1.2 + (i % 4) * 0.45, sz = 1.25 - (i % 3) * 0.15;
        const m = add(crownGeos[i % 3], i % 3 === 0 ? crownG2 : crownG, Math.cos(a) * r, 3.7 + (i % 5) * 0.32 + (i < 2 ? 0.7 : 0), Math.sin(a) * r, { parent: g });
        m.scale.set(sz, sz * 0.75, sz);
        if (i >= 2) { const f = add(crownGeos[(i + 1) % 3], crownR, Math.cos(a) * (r + 0.7), 4.1 + (i % 5) * 0.32, Math.sin(a) * (r + 0.7), { parent: g, cast: false }); f.scale.setScalar(0.45 + (i % 2) * 0.15); }
      }
    };
    const cabbage = (x, z, s) => {
      const g = new Group(); g.position.set(x, 0, z); g.scale.setScalar(s); level.add(g);
      add(new CylinderGeometry(0.12, 0.22, 4, 8), trunk, 0, 2, 0, { parent: g });
      for (let i = 0; i < 26; i++) { const m = add(new ConeGeometry(0.05, 1.3, 4), crownG, 0, 4.1, 0, { parent: g }); m.rotation.set(Math.cos(i * 2.4) * (0.6 + (i % 3) * 0.4), i * 2.4, Math.sin(i * 2.4) * (0.6 + (i % 3) * 0.4)); }
    };
    let k = 0;
    for (let z = A.z0 + 4; z < A.z1 + 6; z += 13 + rand() * 5) for (const x of [A.x0 - 7 - rand() * 3, A.x1 + 7 + rand() * 3]) (k++ % 3 === 2 ? cabbage : pohutukawa)(x, z, 1.2 + rand() * 0.5);
    for (let x = A.x0; x < A.x1; x += 12 + rand() * 4) pohutukawa(x, A.z1 + 8 + rand() * 3, 1.3 + rand() * 0.4);

    // ---- lane guide chevrons (build phase) along ALL open routes from every entrance door
    lanes = new Group(); level.add(lanes);
    const seen = new Set();
    const allRoutes = L.routes || L.paths.map((pts, door) => ({ door, pts }));
    allRoutes.forEach((r) => {
      const pts = [L.doors[r.door], ...r.pts];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], key = `${a.x},${a.z}>${b.x},${b.z}`;
        if (seen.has(key)) continue; seen.add(key);
        const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.floor(len / 2.2);
        for (let j = 0; j < n; j++) {
          const t = (j + 0.5) / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
          const m = new Mesh(chevGeo, laneMat); m.position.set(x, heightAt(x, z, 2, 0) + 0.04, z); m.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
          lanes.add(m);
        }
      }
    });

    // ---- grass blades on the lawns (trampled short along the pest route)
    const segs = [];
    L.paths.forEach((path, di) => { const pts = [L.doors[di], ...path]; for (let i = 0; i < pts.length - 1; i++) segs.push([pts[i], pts[i + 1]]); });
    const nearLane = (x, z) => {
      for (const [a, b] of segs) {
        const abx = b.x - a.x, abz = b.z - a.z, l2 = abx * abx + abz * abz || 1;
        const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / l2));
        if (Math.hypot(a.x + abx * t - x, a.z + abz * t - z) < 3) return true;
      }
      return false;
    };
    const N = isMobile ? 10000 : 22000, mesh = new InstancedMesh(blade, bladeMat, N);
    const o = new Object3D(), col = new Color();
    const lawn = L.boxes.filter((b) => b.look === 'grass' && b.max[1] === 0);
    const solids = L.boxes.filter((b) => b.kind !== 'ground' && b.min[1] < 0.5);
    let n = 0, guard = 0;
    while (n < N && guard++ < N * 4) {
      const b = lawn[Math.floor(Math.random() * lawn.length)];
      const x = b.min[0] + Math.random() * (b.max[0] - b.min[0]), z = b.min[2] + Math.random() * (b.max[2] - b.min[2]);
      if (heightAt(x, z, 0.5, 0) !== 0) continue;
      let block = false;
      for (const bb of solids) if (x > bb.min[0] - 0.45 && x < bb.max[0] + 0.45 && z > bb.min[2] - 0.45 && z < bb.max[2] + 0.45) { block = true; break; }
      if (!block && L.playerSpawn && Math.hypot(x - L.playerSpawn.x, z - L.playerSpawn.z) < 1.4) block = true;
      if (!block && L.fridge && Math.hypot(x - L.fridge.x, z - L.fridge.z) < 2.2) block = true;
      if (block) continue;
      const lane = nearLane(x, z);
      if (lane && Math.random() < 0.85) continue;
      const hgt = (lane ? 0.06 : 0.11) + Math.random() * (lane ? 0.05 : 0.13);
      o.position.set(x, 0, z); o.rotation.set((Math.random() - 0.5) * 0.4, Math.random() * Math.PI, (Math.random() - 0.5) * 0.4);
      o.scale.set(1 + Math.random(), hgt, 1); o.updateMatrix();
      mesh.setMatrixAt(n, o.matrix);
      col.setHSL(0.22 + Math.random() * 0.06, 0.45 + Math.random() * 0.2, 0.22 + Math.random() * 0.14);
      mesh.setColorAt(n, col);
      n++;
    }
    mesh.count = n; mesh.receiveShadow = true; mesh.castShadow = false; mesh.frustumCulled = false;
    level.add(mesh);

    // ---- dark-earth perimeter skirts sealing gully/wall seams & surrounding farmland planes
    const arenaD = (A.z1 - A.z0) + 8;
    const arenaMidZ = (A.z0 + A.z1) / 2;
    add(new BoxGeometry(2.2, 8.05, arenaD), M.dirt, A.x0 - 1.05, -4.0, arenaMidZ, { cast: false });
    add(new BoxGeometry(2.2, 8.05, arenaD), M.dirt, A.x1 + 1.05, -4.0, arenaMidZ, { cast: false });
    for (const [x0, x1, z0, z1] of [[-600, A.x0, A.z0 - 3, 600], [A.x1, 600, A.z0 - 3, 600], [A.x0, A.x1, A.z1 + 2, 600]]) {
      const fw = x1 - x0, fd = z1 - z0;
      add(new PlaneGeometry(fw, fd), farGrass(Math.max(fw, fd) / 4), (x0 + x1) / 2, -0.05, (z0 + z1) / 2, { rx: -Math.PI / 2, cast: false });
    }

    // ---- unify L.biome + MOODS and rebake PMREM IBL per biome/mood
    const mood = MOODS[((L.n || 1) - 1) % MOODS.length];
    const isGeo = bm && bm.id === 'geothermal';
    const isBush = bm && bm.id === 'bush';
    if (bm && bm.sunDir) baseSunDir.set(bm.sunDir[0], bm.sunDir[1], bm.sunDir[2]).normalize();
    else if (isSunset) baseSunDir.set(0.66, 0.24, 0.71).normalize();
    else baseSunDir.set(mood.sunDir[0], mood.sunDir[1], mood.sunDir[2]).normalize();

    const turb = isSunset ? 6.5 : isGeo ? 4.2 : mood.turbidity;
    const rayl = isSunset ? 3.2 : isBush ? 2.1 : mood.rayleigh;
    su.turbidity.value = turb; su.rayleigh.value = rayl;
    su.sunPosition.value.copy(baseSunDir).multiplyScalar(1000);
    envSky.material.uniforms.turbidity.value = turb; envSky.material.uniforms.rayleigh.value = rayl;
    envSky.material.uniforms.sunPosition.value.copy(baseSunDir).multiplyScalar(1000);
    const prevEnv = scene.environment;
    scene.environment = pmrem.fromScene(envScene, 0.02).texture;
    if (prevEnv && prevEnv !== scene.environment) prevEnv.dispose();

    water.material.uniforms.sunDirection.value.copy(baseSunDir);
    const sunHex = bm ? bm.sun : mood.sunCol;
    const fogHex = bm ? bm.fog : mood.fog;
    water.material.uniforms.sunColor.value.set(sunHex);
    water.material.uniforms.waterColor.value.set(isSunset ? '#2a364c' : isGeo ? '#1c4f54' : '#0e4a6e');
    beachMat.color.set(isSunset ? '#685f66' : isGeo ? '#c8be78' : '#f5e4be');
    SUN0.set(sunHex); HEMI0.set(isSunset ? '#ffd0a4' : mood.hemiSky); FOG0.set(fogHex);
    sun.color.copy(SUN0); sun.intensity = bm ? bm.sunInt : mood.sunInt;
    hemi.color.copy(HEMI0); hemi.groundColor.set(isGeo ? '#6e6446' : mood.hemiGnd);
    scene.fog.color.copy(FOG0);
    scene.fog.density = isGeo ? 0.0022 : isSunset ? 0.0016 : 0.0012;
    petalBounds = { x0: A.x0 - 2, x1: A.x1 + 2, z0: A.z0 - 2, z1: A.z1 + 2 };

    const cx = (A.x0 + A.x1) / 2, cz = (A.z0 + A.z1) / 2, ext = Math.max(A.x1 - A.x0, A.z1 - A.z0) / 2 + 12;
    sun.target.position.set(cx, 0, cz);
    sun.position.copy(baseSunDir).multiplyScalar(150).add(sun.target.position);
    Object.assign(sc, { left: -ext, right: ext, top: ext, bottom: -ext, near: 10, far: 340 });
    sc.updateProjectionMatrix();
  }

  let lastW = 0, lastH = 0;
  function resize() {
    const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
    if (w === lastW && h === lastH) return;
    lastW = w; lastH = h;
    renderer.setSize(w, h, false);
    const aspect = w / h;
    camera.aspect = aspect;
    // Widen vertical FOV slightly on portrait screens so lanes and Bazza stay comfortably framed
    const wantFov = camera.userData.userFov || CAMERA.fov;
    const baseFov = aspect < 1 ? wantFov / Math.max(0.66, Math.sqrt(aspect)) : wantFov;
    camera.userData.baseFov = baseFov;
    camera.fov = baseFov;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', () => setTimeout(resize, 60));
  if (window.visualViewport) window.visualViewport.addEventListener('resize', resize);
  resize();

  let t = 0, goldK = 0;
  function update(dt, S) {
    t += dt;
    clouds.position.x = Math.sin(t * 0.012) * 95;
    foamBand.position.z = -61 + Math.sin(t * 1.4) * 1.1;
    foamMat.opacity = 0.34 + 0.12 * Math.sin(t * 1.4 + 0.6);
    grassUniforms.uTime.value = t;
    water.material.uniforms.time.value = t * 0.35;
    if (S.layout !== current) buildLevel(S.layout);
    // Ghost Chips: the whole sky goes spectral blue while it pours
    goldK += ((S.rain && S.rain.active ? 1 : 0) - goldK) * Math.min(1, dt * 3);
    scene.fog.color.copy(FOG0).lerp(FOG_GOLD, goldK);
    hemi.color.copy(HEMI0).lerp(HEMI_GOLD, goldK); hemi.intensity = 0.50 + goldK * 0.6;
    sun.color.copy(SUN0).lerp(SUN_GOLD, goldK);
    scene.fog.density = 0.0012 + goldK * 0.0038;
    // drifting pohutukawa petals across the active arena
    const pw = petalBounds.x1 - petalBounds.x0, pd = petalBounds.z1 - petalBounds.z0;
    for (let i = 0; i < PETAL_N; i++) {
      const p = petals[i];
      p.x += (p.vx + Math.sin(t * 1.3 + p.ph) * 0.35) * dt;
      p.y += p.vy * dt;
      p.z += Math.cos(t * 1.1 + p.ph) * 0.3 * dt;
      if (p.y < 0.05) { p.y = 7 + (i % 4); p.x = petalBounds.x0 + ((i * 73) % 100) * 0.01 * pw; p.z = petalBounds.z0 + ((i * 37) % 100) * 0.01 * pd; }
      if (p.x > petalBounds.x1) p.x = petalBounds.x0;
      petalObj.position.set(p.x, p.y, p.z);
      petalObj.rotation.set(t * 2.1 + p.ph, t * 1.7 + p.ph, Math.sin(t * 3 + p.ph) * 0.8);
      petalObj.updateMatrix();
      petalMesh.setMatrixAt(i, petalObj.matrix);
    }
    petalMesh.instanceMatrix.needsUpdate = true;
    if (clothesline) clothesline.rotation.y += dt * 0.25;
    for (const hz of S.envHazards || []) {
      const hm = envHazardMeshes.get(hz.id);
      if (hm) {
        const ready = hz.cd <= 0;
        hm.activeGroup.visible = ready;
        hm.warnRing.material.opacity = ready ? 0.38 + 0.25 * Math.sin(t * 6 + hz.id) : 0.1;
      }
    }
    for (let i = 0; i < portalMeshes.length; i++) {
      const pm = portalMeshes[i];
      pm.outer.rotation.z += dt * (pm.kind === 'warp' ? -2.4 : 1.8);
      if (pm.swirl) pm.swirl.rotation.z -= dt * (pm.kind === 'warp' ? 3.2 : -2.6);
      pm.arch.rotation.y += dt * 1.1;
      pm.disc.material.opacity = 0.28 + 0.16 * Math.sin(t * 5 + i);
    }
    for (let i = 0; i < bounceMeshes.length; i++) bounceMeshes[i].position.y = 0.34 + 0.06 * Math.sin(t * 6 + i);
    for (let i = 0; i < pitActors.length; i++) {
      const a = pitActors[i];
      if (a.kind === 'shark' || a.kind === 'eel') {
        const ang = t * a.spd + a.ph;
        const x = a.cx + Math.cos(ang) * a.rx, z = a.cz + Math.sin(ang) * a.rz;
        const dx = -Math.sin(ang) * a.rx * a.spd, dz = Math.cos(ang) * a.rz * a.spd;
        a.mesh.position.set(x, a.kind === 'shark' ? -6.02 + Math.sin(t * 3 + a.ph) * 0.04 : -6.18, z);
        a.mesh.rotation.y = Math.atan2(dx, dz);
      } else if (a.kind === 'bubble') {
        const cy = ((t * a.spd + a.ph) % 1);
        const s = cy < 0.8 ? 0.15 + (cy / 0.8) * 1.1 : 0.01;
        a.mesh.scale.set(s, s * 0.75, s);
      } else if (a.kind === 'blade') {
        a.mesh.rotation.y += a.spd * dt;
      } else if (a.kind === 'worm') {
        a.mesh.rotation.y = Math.sin(t * 2.5 + a.ph) * 0.6;
        a.mesh.position.y = a.baseY + Math.abs(Math.sin(t * 4.5 + a.ph)) * 0.18;
      }
    }
    lanes.visible = S.phase === 'build';
    if (lanes.visible) laneMat.opacity = 0.35 + 0.25 * Math.sin(t * 4);
    // fridge health ring: green → amber → red, pulses faster when low
    const f = S.fridge / S.fridgeMax;
    ringMat.color.setRGB(f < 0.5 ? 1 : 2 * (1 - f) + 0.26, f > 0.5 ? 1 : f * 2, 0.3 * f);
    ringMat.opacity = 0.35 + 0.3 * (0.5 + 0.5 * Math.sin(t * (2 + (1 - f) * 10)));
    ring.scale.setScalar(1 + 0.04 * Math.sin(t * 3));
    fridgeGlow.emissiveIntensity = 0.6 + 1.4 * f;
    if (fridgeOpenT > 0) fridgeOpenT = Math.max(0, fridgeOpenT - dt);
    if (fridgeDoor) {
      const target = fridgeOpenT > 0 ? 1.55 : 0;
      fridgeDoor.rotation.y += (target - fridgeDoor.rotation.y) * Math.min(1, dt * (fridgeOpenT > 0 ? 14 : 6));
      if (fridgeLight) fridgeLight.intensity = Math.max(0, fridgeDoor.rotation.y / 1.55) * 14;
    }
  }

  return { renderer, scene, camera, sun, update, resize, water, buildLevel, openFridge: () => { fridgeOpenT = 1.5; } };
}

// box geometry whose UVs are world-space, so tiled textures line up across neighbouring boxes
function worldBoxGeo(b) {
  const sx = b.max[0] - b.min[0], sy = b.max[1] - b.min[1], sz = b.max[2] - b.min[2];
  const cx = (b.max[0] + b.min[0]) / 2, cy = (b.max[1] + b.min[1]) / 2, cz = (b.max[2] + b.min[2]) / 2;
  const geo = new BoxGeometry(sx, sy, sz);
  geo.translate(cx, cy, cz);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  const scale = [4, 4, 4, 4, 4, 4];
  const mats = arguments[1];
  for (let f = 0; f < 6; f++) {
    const s = (mats && mats[f] && mats[f].userData.uvScale) || 2;
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v, x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (f < 2) uv.setXY(i, z / s, y / s); else if (f < 4) uv.setXY(i, x / s, z / s); else uv.setXY(i, x / s, y / s);
    }
    scale[f] = s;
  }
  return geo;
}
