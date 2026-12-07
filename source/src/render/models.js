// Procedural character / trap models built from primitives. Each builder returns a Group whose userData.parts holds
// the bits the view animates. Geometries and materials are shared between instances.
import {
  Group, Mesh, BoxGeometry, SphereGeometry, CylinderGeometry, ConeGeometry, CapsuleGeometry, TorusGeometry, PlaneGeometry,
  MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, Shape, ExtrudeGeometry, DoubleSide, CircleGeometry, Color, PointLight,
  TubeGeometry, CatmullRomCurve3, Vector3, Float32BufferAttribute,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { TEX } from './textures.js';

function stylizeMat(mat, key, rimStr = 0.38, edgeDark = 0.22) {
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `
      float _fres = 1.0 - max(dot(normal, normalize(vViewPosition)), 0.0);
      float _rim = smoothstep(0.48, 0.82, _fres);
      gl_FragColor.rgb *= mix(1.0, ${(1 - edgeDark).toFixed(2)}, smoothstep(0.66, 0.96, _fres));
      gl_FragColor.rgb += vec3(1.0, 0.96, 0.84) * (_rim * ${(rimStr * 1.35).toFixed(2)});
      #include <dithering_fragment>`);
  };
  return mat;
}
const mats = new Map();
const M = (color, o = {}) => {
  const k = color + JSON.stringify(o);
  if (!mats.has(k)) {
    const p = { color, roughness: 0.7, ...o };
    const mat = new MeshStandardMaterial(p);
    if (!o.transparent && !o.emissive) stylizeMat(mat, 'sty_std', 0.24, 0.16);
    mats.set(k, mat);
  }
  return mats.get(k);
};
const BAKED_MATTE = stylizeMat(new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.08 }), 'sty_matte', 0.28, 0.20);
const BAKED_METAL = stylizeMat(new MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.85 }), 'sty_metal', 0.36, 0.12);
const geos = new Map();
const G = (k, f) => { if (!geos.has(k)) geos.set(k, f()); return geos.get(k); };
function part(parent, geo, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new Mesh(geo, mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx; if (o.ry) m.rotation.y = o.ry; if (o.rz) m.rotation.z = o.rz;
  if (o.sx || o.sy || o.sz) m.scale.set(o.sx || 1, o.sy || 1, o.sz || 1);
  m.castShadow = o.cast !== false; m.receiveShadow = false;
  parent.add(m);
  return m;
}
const pivot = (parent, x = 0, y = 0, z = 0) => { const g = new Group(); g.position.set(x, y, z); parent.add(g); return g; };

// ------------------------------------------------------------------ googly eyes (every character gets a pair)
// root.userData.parts.eyes = [{ pupil, rest }]; the view wobbles the pupils with a damped spring so they rattle
// around whenever anything moves. Maximum annoyance per polygon.
export function googly(parent, x, y, z, r, list, spread = 1) {
  for (const s of [-1, 1]) {
    const e = pivot(parent, s * x * spread, y, z);
    part(e, G('gw' + r, () => new SphereGeometry(r, 20, 14)), M('#ffffff', { roughness: 0.2 }), 0, 0, 0, { cast: false });
    const pupil = part(e, G('gp' + r, () => new SphereGeometry(r * 0.55, 14, 10)), M('#0a0a0a', { roughness: 0.15 }), 0, 0, -r * 0.62, { cast: false, sz: 0.5 });
    list.push({ pupil, r, ox: 0, oy: 0, vx: 0, vy: 0 });
  }
}

// textured material cache (concept-art surfaces)
const TM = (key, f) => { if (!mats.has(key)) mats.set(key, f()); return mats.get(key); };

// ------------------------------------------------------------------ player: BAZZA, Heroic Kiwi Tradie & Bach Legend
// Athletic sun-bronzed hero: backwards navy/gold cap & swept Kiwi mullet, wraparound sunnies, trimmed beard, tight
// black t-shirt with "BAZZA 08" back print, El in Pea pressurizer twin-tank backpack, Swandri bush-shirt tied around
// waist, tradie shorts with tape measure, fern-tattooed forearms and iconic NZ Red Band gumboots.
export function makePlayer() {
  const root = new Group(), body = pivot(root, 0, 0, 0);
  const skin = M('#c98a62', { roughness: 0.58 });
  const tat = TM('tatSkin', () => new MeshStandardMaterial({ map: TEX.tattooSkin(), roughness: 0.6 }));
  const OWN = (color, o) => stylizeMat(new MeshStandardMaterial({ color, roughness: 0.7, ...o }), 'sty_std', 0.24, 0.16); // per-player, recolourable
  const shirt = OWN('#0a0b0d', { roughness: 0.82 }), shorts = OWN('#263242', { roughness: 0.88 }), boot = M('#16181a', { roughness: 0.38 });
  const redBand = M('#d82424', { roughness: 0.35 }), leather = M('#5a3a1e', { roughness: 0.7 }), brass = M('#c8a040', { metalness: 0.9, roughness: 0.28 });
  const hair = M('#382414', { roughness: 0.95 }), capBlue = OWN('#1d4e89', { roughness: 0.8 }), capGold = OWN('#f2c41f', { roughness: 0.45 });
  root.userData.outfit = { shirt, shorts, cap: capBlue, trim: capGold };
  const swandriMat = TM('swandri', () => new MeshStandardMaterial({ map: TEX.swandri(), roughness: 0.9 }));

  // legs + iconic NZ Red Band gumboots
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = pivot(body, s * 0.145, 0.94, 0);
    part(hip, G('bzThigh', () => new CylinderGeometry(0.095, 0.08, 0.34, 12)), skin, 0, -0.17, 0);
    part(hip, G('bzKnee', () => new SphereGeometry(0.082, 12, 10)), skin, 0, -0.34, -0.01);
    part(hip, G('bzBoot', () => new CylinderGeometry(0.102, 0.092, 0.48, 14)), boot, 0, -0.60, 0);
    part(hip, G('bzRedBand', () => new TorusGeometry(0.102, 0.022, 8, 18)), redBand, 0, -0.37, 0, { rx: Math.PI / 2, cast: false });
    part(hip, G('bzSole', () => new BoxGeometry(0.205, 0.08, 0.34)), M('#111111', { roughness: 0.6 }), 0, -0.89, -0.04);
    part(hip, G('bzSoleRed', () => new BoxGeometry(0.21, 0.025, 0.35)), redBand, 0, -0.92, -0.04, { cast: false });
    part(hip, G('bzToe', () => new SphereGeometry(0.105, 12, 8)), boot, 0, -0.85, -0.16, { sy: 0.55 });
    legs.push(hip);
  }

  // tradie work shorts + utility belt + tape measure + Swandri flannel tied around waist
  part(body, G('bzStub', () => new CylinderGeometry(0.24, 0.275, 0.24, 18)), shorts, 0, 0.95, 0);
  for (const s of [-1, 1]) part(body, G('bzStubLeg', () => new CylinderGeometry(0.115, 0.125, 0.14, 12)), shorts, s * 0.145, 0.79, 0);
  part(body, G('bzBelt', () => new CylinderGeometry(0.26, 0.26, 0.065, 18)), leather, 0, 1.07, 0);
  part(body, G('bzBuckle', () => new BoxGeometry(0.095, 0.07, 0.03)), brass, 0, 1.07, -0.26);
  part(body, G('bzTape', () => new CylinderGeometry(0.065, 0.065, 0.05, 12)), capGold, -0.27, 1.01, -0.04, { rz: Math.PI / 2, cast: false });
  part(body, G('bzPouch', () => new BoxGeometry(0.12, 0.14, 0.075)), leather, 0.25, 1.00, -0.08, { ry: -0.45 });
  // Swandri bush-shirt tied around waist with trailing sleeves in back
  part(body, G('bzSwandWrap', () => new CylinderGeometry(0.275, 0.29, 0.11, 18)), swandriMat, 0, 1.02, 0.01);
  part(body, G('bzSwandKnot', () => new SphereGeometry(0.065, 10, 8)), swandriMat, 0, 1.02, -0.26, { sx: 1.4, sy: 0.8, cast: false });
  const flannelL = pivot(body, -0.14, 1.00, 0.24), flannelR = pivot(body, 0.14, 1.00, 0.24);
  for (const [f, s] of [[flannelL, -1], [flannelR, 1]]) {
    part(f, G('bzSwandSlv', () => new CylinderGeometry(0.065, 0.052, 0.36, 10)), swandriMat, s * 0.03, -0.17, 0.04, { rx: 0.22, rz: s * 0.14, cast: false });
  }

  // athletic V-taper torso + tight black t-shirt + BAZZA 08 jersey back + El in Pea Fizz Pressurizer backpack
  const torso = pivot(body, 0, 1.08, 0);
  const belly = pivot(torso, 0, 0.08, 0);
  part(belly, G('bzWaist', () => new CylinderGeometry(0.265, 0.23, 0.22, 18)), shirt, 0, 0.02, 0, { sz: 0.78 });
  part(torso, G('bzChest', () => new CylinderGeometry(0.35, 0.26, 0.42, 20)), shirt, 0, 0.34, 0, { sz: 0.76 });
  part(torso, G('bzPecs', () => new SphereGeometry(0.30, 18, 12)), shirt, 0, 0.43, -0.03, { sy: 0.56, sz: 0.74 });
  part(torso, G('bzShoulders', () => new SphereGeometry(0.32, 18, 12)), shirt, 0, 0.55, 0.02, { sx: 1.06, sy: 0.42, sz: 0.68 });
  part(torso, G('bzCollar', () => new TorusGeometry(0.115, 0.022, 8, 18)), shirt, 0, 0.60, -0.01, { rx: Math.PI / 2, cast: false });
  part(torso, G('bzChur', () => new PlaneGeometry(0.24, 0.12)), TM('churLbl', () => new MeshStandardMaterial({ map: TEX.label('CHUR!', '#0a0b0d', '#f2c41f'), roughness: 0.9 })), 0.06, 0.38, -0.238, { ry: Math.PI, cast: false });
  // pounamu greenstone pendant
  part(torso, G('bzCord', () => new TorusGeometry(0.145, 0.006, 4, 20, Math.PI)), M('#2a1a10'), 0, 0.58, -0.11, { rx: 1.2, rz: Math.PI, cast: false });
  part(torso, G('bzPounamu', () => new CapsuleGeometry(0.024, 0.05, 4, 8)), M('#24c864', { roughness: 0.15, emissive: '#0c3a1c', emissiveIntensity: 0.4 }), 0, 0.42, -0.26, { cast: false });
  // compact El in Pea Pressurizer Backpack (iconic third-person silhouette + BAZZA 08 plate)
  const pack = pivot(torso, 0, 0.38, 0.30);
  part(pack, G('bzPackFrame', () => new BoxGeometry(0.34, 0.38, 0.1)), M('#2c3036', { roughness: 0.6, metalness: 0.5 }), 0, 0, -0.04);
  part(pack, G('bzBackPrint', () => new PlaneGeometry(0.24, 0.24)), TM('bzBackLbl', () => new MeshStandardMaterial({ map: TEX.bazzaBack(), roughness: 0.8 })), 0, -0.02, 0.095, { cast: false });
  for (const s of [-1, 1]) {
    part(pack, G('bzPackCyl', () => new CylinderGeometry(0.068, 0.068, 0.4, 14)), M('#f2c41f', { metalness: 0.35, roughness: 0.28, emissive: '#4a3800', emissiveIntensity: 0.3 }), s * 0.095, 0.01, 0.03);
    part(pack, G('bzPackCap', () => new CylinderGeometry(0.072, 0.072, 0.04, 12)), brass, s * 0.095, 0.22, 0.03, { cast: false });
    part(pack, G('bzPackCapB', () => new CylinderGeometry(0.072, 0.072, 0.04, 12)), brass, s * 0.095, -0.2, 0.03, { cast: false });
    part(torso, G('bzStrap', () => new BoxGeometry(0.055, 0.44, 0.24)), M('#1a1c1e'), s * 0.15, 0.36, 0.06, { cast: false });
  }
  part(pack, G('bzPackGauge', () => new CylinderGeometry(0.04, 0.04, 0.03, 12)), brass, 0, 0.22, 0.05, { rx: Math.PI / 2, cast: false });

  // head: sculpted jawline, trimmed beard, confident grin, coastal wraparound sunnies, backwards Kiwi cap & swept mullet
  const neck = pivot(torso, 0, 0.61, 0);
  part(neck, G('bzNeck', () => new CylinderGeometry(0.088, 0.105, 0.13, 12)), skin, 0, 0.04, 0);
  const head = pivot(neck, 0, 0.23, 0);
  part(head, G('bzHead', () => new SphereGeometry(0.16, 20, 14)), skin, 0, 0, 0, { sx: 0.96, sy: 1.12, sz: 1.0 });
  part(head, G('bzNose', () => new SphereGeometry(0.036, 12, 8)), M('#c87c56', { roughness: 0.55 }), 0, -0.01, -0.16, { sy: 1.15 });
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.056, 0.035, -0.125);
    const pupil = part(e, G('bzIris', () => new SphereGeometry(0.012, 8, 6)), M('#111111'), 0, 0, -0.01, { cast: false });
    eyes.push({ pupil, r: 0.025, ox: 0, oy: 0, vx: 0, vy: 0 });
  }
  // sleek curved wraparound coastal sunnies
  part(head, G('bzSunRim', () => new CylinderGeometry(0.166, 0.166, 0.058, 16, 1, false, Math.PI * 0.72, Math.PI * 0.56)), M('#141820', { roughness: 0.3, metalness: 0.7 }), 0, 0.036, 0.005, { cast: false });
  part(head, G('bzSunLens', () => new CylinderGeometry(0.168, 0.168, 0.044, 16, 1, false, Math.PI * 0.75, Math.PI * 0.5)), M('#1e7898', { metalness: 0.92, roughness: 0.06, emissive: '#082a38', emissiveIntensity: 0.4 }), 0, 0.036, 0.002, { cast: false });
  for (const s of [-1, 1]) part(head, G('bzSunArm', () => new BoxGeometry(0.018, 0.022, 0.16)), M('#141820'), s * 0.152, 0.042, -0.01, { cast: false });
  // trim rugged beard + confident grin
  part(head, G('bzJawBeard', () => new CylinderGeometry(0.125, 0.095, 0.13, 14)), hair, 0, -0.09, -0.03, { sz: 0.98 });
  part(head, G('bzChin', () => new SphereGeometry(0.085, 12, 10)), hair, 0, -0.145, -0.05, { sy: 0.95 });
  part(head, G('bzMo', () => new CapsuleGeometry(0.02, 0.085, 4, 8)), hair, 0, -0.055, -0.152, { rz: Math.PI / 2, cast: false });
  part(head, G('bzGrin', () => new BoxGeometry(0.07, 0.018, 0.02)), M('#fff6e0', { roughness: 0.3 }), 0, -0.082, -0.16, { cast: false });
  for (const s of [-1, 1]) part(head, G('bzEar', () => new SphereGeometry(0.034, 10, 8)), skin, s * 0.155, 0.0, 0.0, { sx: 0.5 });
  // swept Kiwi mullet under a backwards navy-and-gold cap
  const mullet = pivot(head, 0, 0.01, 0.08);
  part(mullet, G('bzHairBack', () => new CapsuleGeometry(0.115, 0.18, 4, 10)), hair, 0, -0.09, 0.05, { rx: 0.32 });
  for (let i = 0; i < 4; i++) part(mullet, G('bzLock', () => new ConeGeometry(0.04, 0.15, 6)), hair, -0.09 + i * 0.06, -0.25, 0.13 + Math.sin(i) * 0.02, { rx: Math.PI + 0.45, rz: (i - 1.5) * 0.14, cast: false });
  // backwards Kiwi cap
  part(head, G('bzCapCrown', () => new SphereGeometry(0.172, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)), capBlue, 0, 0.075, 0, { sx: 0.98, sz: 1.04 });
  part(head, G('bzCapBand', () => new CylinderGeometry(0.168, 0.172, 0.035, 18)), capGold, 0, 0.085, 0, { cast: false });
  part(head, G('bzCapBtn', () => new SphereGeometry(0.02, 8, 6)), capGold, 0, 0.25, 0, { cast: false });
  part(head, G('bzCapBrim', () => new CylinderGeometry(0.16, 0.16, 0.018, 16, 1, false, -Math.PI * 0.45, Math.PI * 0.9)), capGold, 0, 0.075, 0.12, { rx: 0.12, sz: 1.35 });
  // tight black short sleeves + tattooed forearms with articulated elbow joints
  const armR = pivot(torso, 0.34, 0.5, 0), armL = pivot(torso, -0.34, 0.5, 0);
  const foreR = pivot(armR, 0, -0.30, 0), foreL = pivot(armL, 0, -0.30, 0);
  armR.rotation.order = armL.rotation.order = foreR.rotation.order = foreL.rotation.order = 'YXZ';
  for (const [a, f] of [[armR, foreR], [armL, foreL]]) {
    part(a, G('bzDelt', () => new SphereGeometry(0.104, 14, 10)), shirt, 0, -0.02, 0);
    part(a, G('bzSleeve', () => new CylinderGeometry(0.095, 0.088, 0.17, 12)), shirt, 0, -0.09, 0);
    part(a, G('bzUpper', () => new CylinderGeometry(0.082, 0.072, 0.15, 12)), tat, 0, -0.22, 0);
    part(a, G('bzBicep', () => new SphereGeometry(0.072, 12, 8)), tat, 0, -0.20, -0.03, { sy: 1.25 });
    part(f, G('bzElbow', () => new SphereGeometry(0.07, 10, 8)), tat, 0, 0, 0, { cast: false });
    part(f, G('bzFore', () => new CylinderGeometry(0.07, 0.055, 0.28, 12)), tat, 0, -0.14, 0);
    part(f, G('bzFist', () => new SphereGeometry(0.065, 12, 8)), skin, 0, -0.30, 0, { sy: 0.85 });
  }
  // idle props: rolled joint (left hand), flickering lighter (right hand), and pink bubble gum (mouth)
  const joint = pivot(foreL, 0, -0.29, -0.06);
  part(joint, G('bzJointPaper', () => new CylinderGeometry(0.012, 0.007, 0.11, 8)), M('#f2efe4', { roughness: 0.9 }), 0, 0, -0.04, { rx: Math.PI / 2, cast: false });
  const jointGlow = part(joint, G('bzJointEmber', () => new SphereGeometry(0.013, 8, 6)), M('#ff4a11', { emissive: '#ff3300', emissiveIntensity: 2.5 }), 0, 0, -0.098, { cast: false });
  joint.visible = false;
  const lighter = pivot(foreR, 0, -0.29, -0.06);
  part(lighter, G('bzLighterBody', () => new BoxGeometry(0.028, 0.055, 0.02)), M('#d82424', { roughness: 0.35, metalness: 0.4 }), 0, 0, 0, { cast: false });
  part(lighter, G('bzLighterCap', () => new BoxGeometry(0.03, 0.014, 0.022)), M('#c8d0d8', { metalness: 0.85, roughness: 0.2 }), 0, 0.032, 0, { cast: false });
  const lighterFlame = part(lighter, G('bzFlame', () => new ConeGeometry(0.016, 0.05, 8)), M('#ffaa22', { emissive: '#ff7700', emissiveIntensity: 3.2 }), 0, 0.062, 0, { cast: false });
  lighter.visible = false;
  const gumBubble = part(head, G('bzGum', () => new SphereGeometry(0.12, 16, 12)), TM('gumMat', () => new MeshPhysicalMaterial({ color: '#ff66aa', emissive: '#55102a', emissiveIntensity: 0.25, roughness: 0.12, clearcoat: 1, transparent: true, opacity: 0.9 })), 0, -0.08, -0.185, { cast: false });
  gumBubble.visible = false;
  // arm poses are set by the view (two-handed hold aimed at the cannon's grip / fore-end)
  // the El in Pea FIZZ CANNON: glass pressure tank of fizzy yellow, brass fittings, gauges, hose, flared nozzle
  const gun = pivot(torso, 0.14, 0.3, -0.4);
  const fizz = pivot(gun, 0, 0, 0);
  part(fizz, G('fcTank', () => new CylinderGeometry(0.13, 0.13, 0.42, 18)), TM('fcGlass', () => new MeshPhysicalMaterial({ color: '#fff2a0', roughness: 0.05, transmission: 0.0, transparent: true, opacity: 0.55, clearcoat: 1 })), 0, 0.03, 0.05, { rx: Math.PI / 2 });
  part(fizz, G('fcFizz', () => new CylinderGeometry(0.115, 0.115, 0.38, 16)), M('#f2d51a', { roughness: 0.2, emissive: '#5a4a00', emissiveIntensity: 0.6 }), 0, 0.0, 0.05, { rx: Math.PI / 2, cast: false });
  for (const z of [-0.17, 0.27]) part(fizz, G('fcCap', () => new CylinderGeometry(0.14, 0.14, 0.05, 18)), brass, 0, 0.03, z, { rx: Math.PI / 2 });
  part(fizz, G('fcBadge', () => new CircleGeometry(0.075, 20)), TM('lpBadge', () => new MeshStandardMaterial({ map: TEX.lpLabel(), roughness: 0.5 })), 0.135, 0.03, 0.05, { ry: Math.PI / 2, cast: false });
  part(fizz, G('fcBarrel', () => new CylinderGeometry(0.05, 0.06, 0.4, 12)), M('#8a8f94', { metalness: 0.9, roughness: 0.3 }), 0, -0.04, -0.33, { rx: Math.PI / 2 });
  part(fizz, G('fcNozzle', () => new CylinderGeometry(0.075, 0.045, 0.1, 14)), brass, 0, -0.04, -0.56, { rx: Math.PI / 2 });
  for (const [x, z] of [[0.09, -0.22], [-0.02, 0.32]]) {
    const gg = pivot(fizz, x, 0.16, z);
    part(gg, G('fcGauge', () => new CylinderGeometry(0.04, 0.04, 0.025, 16)), brass, 0, 0, 0);
    part(gg, G('fcFace', () => new CircleGeometry(0.032, 16)), M('#f6f1e6'), 0, 0.014, 0, { rx: -Math.PI / 2, cast: false });
    part(gg, G('fcNeedle', () => new BoxGeometry(0.004, 0.002, 0.026)), M('#d8302a'), 0, 0.016, -0.006, { ry: 0.6, cast: false });
  }
  part(fizz, G('fcGrip', () => new BoxGeometry(0.05, 0.14, 0.06)), leather, 0, -0.14, 0.12, { rx: 0.25 });
  part(fizz, G('fcHose', () => new TorusGeometry(0.16, 0.014, 6, 16, Math.PI)), M('#222'), 0, -0.14, 0.2, { ry: Math.PI / 2, cast: false });
  const pie = pivot(gun, 0, 0, 0);
  const kettle = M('#7d8690', { metalness: 0.78, roughness: 0.35 });
  const rust = M('#7a3e20', { roughness: 0.85 });
  const timber = M('#6e4e2e', { roughness: 0.9 });
  part(pie, G('tube', () => new CylinderGeometry(0.145, 0.165, 0.68, 14)), kettle, 0, 0, 0, { rx: Math.PI / 2 });
  part(pie, G('grKettle', () => new CylinderGeometry(0.18, 0.17, 0.28, 14)), kettle, 0, 0.02, 0.12, { rx: Math.PI / 2 });
  part(pie, G('grSpout', () => new CylinderGeometry(0.19, 0.13, 0.18, 14)), M('#a8b2bc', { metalness: 0.85, roughness: 0.25 }), 0, 0.02, -0.38, { rx: Math.PI / 2 });
  for (const z of [-0.14, 0.04, 0.24]) part(pie, G('grClamp', () => new TorusGeometry(0.168, 0.016, 6, 14)), rust, 0, 0.01, z, { cast: false });
  part(pie, G('grStock', () => new BoxGeometry(0.08, 0.11, 0.36)), timber, 0, -0.14, 0.12, { rx: 0.15 });
  part(pie, G('pieTop', () => new CylinderGeometry(0.15, 0.13, 0.07, 14)), M('#d2903d'), 0, 0.19, 0.08);
  part(pie, G('grGlug', () => new CylinderGeometry(0.14, 0.14, 0.04, 14)), M('#4a240c', { roughness: 0.15 }), 0, 0.02, -0.45, { rx: Math.PI / 2, cast: false });
  pie.visible = false;
  const shakeCan = makeCanBomb();
  shakeCan.position.set(0, -0.32, -0.06);
  shakeCan.scale.setScalar(0.85);
  shakeCan.visible = false;
  foreR.add(shakeCan);
  const hammer = pivot(foreR, 0, -0.30, -0.08);
  part(hammer, G('bzHamHandle', () => new CylinderGeometry(0.022, 0.026, 0.36, 8)), timber, 0, 0, -0.12, { rx: Math.PI / 2, cast: false });
  part(hammer, G('bzHamHead', () => new BoxGeometry(0.08, 0.14, 0.08)), M('#98a2ac', { metalness: 0.85, roughness: 0.28 }), 0, 0.03, -0.28, { cast: false });
  hammer.visible = false;
  const muzzleFlash = new Mesh(G('muzFlash', () => new SphereGeometry(0.16, 8, 6)), new MeshBasicMaterial({ color: '#fff7a8', transparent: true, opacity: 0.9, depthWrite: false }));
  muzzleFlash.position.set(0, 0.02, -0.56);
  muzzleFlash.visible = false;
  muzzleFlash.castShadow = false;
  gun.add(muzzleFlash);
  root.userData.parts = { body, legs, torso, belly, neck, head, gun, fizz, pie, muzzleFlash, armR, armL, foreR, foreL, hammer, eyes, mullet, flannelL, flannelR, shakeCan, joint, jointGlow, lighter, lighterFlame, gumBubble };
  return root;
}

// recolour Bazza's kit from an OUTFITS entry ({ shirt, shorts, cap, trim })
export function applyOutfit(root, o) {
  const m = root && root.userData.outfit;
  if (!m || !o) return;
  for (const k of ['shirt', 'shorts', 'cap', 'trim']) if (o[k]) m[k].color.set(o[k]);
}

export function makeCanBomb() {
  const g = new Group();
  const lpYellow = M('#f2c41f', { metalness: 0.45, roughness: 0.25 });
  const stoutRed = M('#a8281c', { metalness: 0.5, roughness: 0.28 });
  const alum = M('#d4d8dc', { metalness: 0.85, roughness: 0.2 });
  const tape = M('#141414', { roughness: 0.85 });
  const crack = M('#ffbb22', { emissive: '#ff8800', emissiveIntensity: 2.2, roughness: 0.2 });
  // oversized 440ml El in Pea tinny strapped to dented beer tinny
  part(g, G('cbLP', () => new CylinderGeometry(0.115, 0.105, 0.34, 14)), lpYellow, -0.09, 0, 0, { rz: 0.08 });
  part(g, G('cbLPBulge', () => new SphereGeometry(0.122, 12, 10)), lpYellow, -0.09, 0, 0, { sy: 1.15, cast: false });
  part(g, G('cbLPTex', () => new CircleGeometry(0.06, 14)), TM('lpBadge', () => new MeshStandardMaterial({ map: TEX.lpLabel(), roughness: 0.5 })), -0.09, 0.02, -0.12, { cast: false });
  part(g, G('cbBeer', () => new CylinderGeometry(0.105, 0.1, 0.3, 14)), stoutRed, 0.09, -0.02, 0.02, { rz: -0.1 });
  // swollen seam stress glow + black electrical tape wrap
  for (const y of [-0.14, 0.14]) part(g, G('cbSeam', () => new TorusGeometry(0.11, 0.016, 6, 14)), crack, -0.09, y, 0, { rx: Math.PI / 2, cast: false });
  for (const y of [-0.06, 0.04]) part(g, G('cbTape', () => new BoxGeometry(0.38, 0.07, 0.24)), tape, 0, y, 0.01, { rz: y * 0.6, cast: false });
  // bent ring-pull pin on wire keyring
  part(g, G('cbTop', () => new CylinderGeometry(0.102, 0.105, 0.03, 12)), alum, 0.09, 0.14, 0.02, { cast: false });
  part(g, G('cbPin', () => new TorusGeometry(0.055, 0.012, 6, 12)), alum, 0.22, 0.18, 0.02, { ry: 0.4, cast: false });
  return g;
}

// ------------------------------------------------------------------ SEAGULL BANDIT
// Shifty coastal menace: ruffled plumage, half-lidded side-eye, smug hooked beak, a bottle-cap monocle on a chain,
// and a cold tinny clutched to its chest.
export function makeGull() {
  const root = new Group(), body = pivot(root, 0, 0, 0);
  const white = M('#f2f1ec', { roughness: 0.95 }), grey = M('#a3abb2', { roughness: 0.92 }), dark = M('#5a6168', { roughness: 0.9 }), orange = M('#f08a24', { roughness: 0.6 }), yellow = M('#f6c02a', { roughness: 0.5 });
  const legs = [];
  for (const s of [-1, 1]) {
    const l = pivot(body, s * 0.11, 0.4, 0.02);
    part(l, G('sgLeg', () => new CylinderGeometry(0.025, 0.02, 0.4, 6)), orange, 0, -0.2, 0);
    for (const a of [-0.5, 0, 0.5]) part(l, G('sgToe', () => new BoxGeometry(0.025, 0.018, 0.12)), orange, Math.sin(a) * 0.05, -0.4, -0.05, { ry: a });
    legs.push(l);
  }
  part(body, G('sgBody', () => new SphereGeometry(0.3, 20, 14)), white, 0, 0.62, 0, { sz: 1.4, sy: 0.92 });
  // ruffled plumage tufts all over the chest, neck and crown
  for (let i = 0; i < 22; i++) {
    const a = i * 2.39, h = (i % 7) / 7;
    part(body, G('sgTuft', () => new ConeGeometry(0.045, 0.13, 5)), i % 3 ? white : M('#e2e2dc', { roughness: 1 }), Math.cos(a) * 0.24 * (1 - h * 0.3), 0.5 + h * 0.42, -0.22 + Math.sin(a) * 0.12, { rx: -1.2 - h, rz: Math.cos(a) * 0.8, cast: false });
  }
  part(body, G('sgTail', () => new ConeGeometry(0.16, 0.36, 7)), grey, 0, 0.66, 0.46, { rx: 1.95 });
  part(body, G('sgTailTip', () => new ConeGeometry(0.1, 0.16, 6)), M('#1a1a1a'), 0, 0.71, 0.62, { rx: 1.95, cast: false });
  const head = pivot(body, 0, 0.98, -0.3);
  part(head, G('sgHead', () => new SphereGeometry(0.17, 20, 14)), white, 0, 0, 0, { sz: 1.1 });
  for (let i = 0; i < 6; i++) part(head, G('sgCrest', () => new ConeGeometry(0.03, 0.1, 4)), white, -0.06 + i * 0.025, 0.15, 0.03, { rx: 0.4 + (i % 2) * 0.3, rz: (i - 2.5) * 0.25, cast: false });
  // the hooked beak with its red spot, set in a smug grin
  part(head, G('sgBeakU', () => new ConeGeometry(0.06, 0.26, 8)), yellow, 0, -0.01, -0.24, { rx: -Math.PI / 2 - 0.12 });
  part(head, G('sgBeakHook', () => new SphereGeometry(0.03, 8, 6)), M('#e8a020'), 0, -0.04, -0.36, { cast: false });
  part(head, G('sgBeakL', () => new ConeGeometry(0.045, 0.2, 8)), yellow, 0, -0.06, -0.21, { rx: -Math.PI / 2 + 0.2 });
  part(head, G('sgSpot', () => new SphereGeometry(0.018, 8, 6)), M('#d8202a'), 0, -0.075, -0.29, { cast: false });
  part(head, G('sgSmirk', () => new TorusGeometry(0.06, 0.006, 4, 10, Math.PI * 0.6)), M('#7a5a10'), 0.02, -0.05, -0.16, { rz: Math.PI * 1.15, ry: 0.4, cast: false });
  // shifty half-lidded eyes (yellow iris), one behind a bottle-cap monocle
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.09, 0.045, -0.1);
    part(e, G('sgEyeW', () => new SphereGeometry(0.042, 14, 10)), M('#fbf6d8', { roughness: 0.2 }), 0, 0, 0, { cast: false });
    const pupil = part(e, G('sgIris', () => new SphereGeometry(0.026, 10, 8)), M('#d8c22a', { roughness: 0.2 }), 0, 0, -0.03, { cast: false, sz: 0.5 });
    part(pupil, G('sgPupil', () => new SphereGeometry(0.012, 8, 6)), M('#0a0a0a'), 0, 0, -0.012, { cast: false });
    part(e, G('sgLid', () => new SphereGeometry(0.046, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5)), M('#8a8f96', { roughness: 0.8 }), 0, 0, 0, { rx: -0.55, cast: false }); // heavy, suspicious lid
    part(e, G('sgBrow', () => new BoxGeometry(0.09, 0.02, 0.03)), dark, 0, 0.05, -0.02, { rz: s * -0.45, cast: false });
    eyes.push({ pupil, r: 0.04, ox: 0, oy: 0, vx: 0, vy: 0 });
  }
  const mono = pivot(head, -0.09, 0.045, -0.15);
  part(mono, G('sgCap', () => new CylinderGeometry(0.058, 0.062, 0.018, 21)), M('#1d3f8a', { metalness: 0.8, roughness: 0.3 }), 0, 0, 0, { rx: Math.PI / 2 });
  part(mono, G('sgCapLens', () => new CircleGeometry(0.044, 16)), TM('monoGlass', () => new MeshPhysicalMaterial({ color: '#e8f4ff', roughness: 0.02, transparent: true, opacity: 0.35, clearcoat: 1 })), 0, 0, -0.011, { ry: Math.PI, cast: false });
  for (let i = 0; i < 6; i++) part(mono, G('sgChain', () => new TorusGeometry(0.01, 0.003, 4, 8)), M('#d8b040', { metalness: 0.9, roughness: 0.3 }), -0.02 + i * 0.012, -0.06 - i * 0.022, 0.0, { ry: i % 2 ? Math.PI / 2 : 0, cast: false });
  // layered wings with dark tips
  const wings = [];
  for (const s of [-1, 1]) {
    const w = pivot(body, s * 0.25, 0.72, 0);
    part(w, G('sgWing', () => new BoxGeometry(0.52, 0.04, 0.46)), grey, s * 0.25, 0, 0);
    part(w, G('sgWing2', () => new BoxGeometry(0.4, 0.035, 0.34)), M('#b8bec4', { roughness: 0.9 }), s * 0.2, 0.025, -0.04, { cast: false });
    part(w, G('sgWingTip', () => new BoxGeometry(0.2, 0.03, 0.3)), M('#1d1d1d'), s * 0.56, -0.005, 0.08, { cast: false });
    wings.push(w);
  }
  // the stolen tinny, held to the chest
  const can = pivot(body, 0.12, 0.6, -0.36);
  part(can, G('sgCan', () => new CylinderGeometry(0.07, 0.07, 0.24, 16)), TM('canLbl', () => new MeshPhysicalMaterial({ map: TEX.canLabel(), roughness: 0.25, metalness: 0.6, clearcoat: 1 })), 0, 0, 0, { rz: 0.25 });
  part(can, G('sgCanTop', () => new CylinderGeometry(0.066, 0.07, 0.02, 16)), M('#c8ccd0', { metalness: 0.9, roughness: 0.25 }), -0.03, 0.12, 0, { rz: 0.25, cast: false });
  root.userData.parts = { body, legs, head, wings, chip: can, eyes };
  return root;
}

// ------------------------------------------------------------------ POSSUM BURGLAR
// Wide unhinged eyes and a toothy grin, bushy ringed tail (tied with a scrap of cloth), green bandana, patched leather
// vest and tool belt, a grappling hook in one paw and a pine cone in the other, and a bulging SWAG sack.
export function makePossum() {
  const root = new Group(), body = pivot(root, 0, 0, 0);
  const fur = M('#6e6258', { roughness: 1 }), furL = M('#b0a496', { roughness: 1 }), furD = M('#2e2824', { roughness: 1 }), pink = M('#e7a0a8', { roughness: 0.6 });
  const leather = M('#5a3a22', { roughness: 0.75 }), green = M('#4a6a3a', { roughness: 0.95 });
  const legs = [];
  for (const s of [-1, 1]) {
    const l = pivot(body, s * 0.17, 0.3, 0.04);
    part(l, G('pbLeg', () => new CylinderGeometry(0.08, 0.065, 0.3, 10)), fur, 0, -0.15, 0);
    part(l, G('pbFoot', () => new SphereGeometry(0.07, 10, 8)), pink, 0, -0.3, -0.06, { sy: 0.5, sz: 1.5 });
    legs.push(l);
  }
  part(body, G('pbBody', () => new SphereGeometry(0.34, 20, 14)), fur, 0, 0.56, 0, { sy: 1.15 });
  part(body, G('pbBelly', () => new SphereGeometry(0.24, 16, 12)), furL, 0, 0.5, -0.15);
  // patched leather vest + belt with tools
  part(body, G('pbVest', () => new CylinderGeometry(0.33, 0.35, 0.36, 16, 1, true)), TM('pbVestMat', () => new MeshPhysicalMaterial({ color: '#5a3a22', roughness: 0.75, side: DoubleSide })), 0, 0.62, 0.02, { sz: 0.95 });
  part(body, G('pbPatch', () => new PlaneGeometry(0.1, 0.09)), M('#7a5a3a', { roughness: 0.9 }), 0.2, 0.66, -0.26, { ry: Math.PI + 0.5, cast: false });
  part(body, G('pbBelt', () => new CylinderGeometry(0.35, 0.35, 0.05, 16)), M('#3a2414', { roughness: 0.7 }), 0, 0.44, 0);
  part(body, G('pbPouch', () => new BoxGeometry(0.1, 0.12, 0.07)), leather, -0.27, 0.42, -0.12, { ry: 0.6 });
  part(body, G('pbWrench', () => new BoxGeometry(0.025, 0.16, 0.012)), M('#9aa0a6', { metalness: 0.9, roughness: 0.3 }), 0.25, 0.42, -0.2, { rz: 0.3, cast: false });
  // the SWAG sack, bulging with loot
  const sack = pivot(body, 0, 0.78, 0.33);
  part(sack, G('pbSack', () => new SphereGeometry(0.3, 18, 14)), TM('swag', () => new MeshPhysicalMaterial({ map: TEX.burlap('SWAG'), roughness: 1, sheen: 0.5, sheenColor: new Color('#e0c090') })), 0, 0, 0, { sy: 1.05, ry: Math.PI });
  part(sack, G('pbNeck', () => new CylinderGeometry(0.08, 0.13, 0.12, 12)), TM('burlapPlain', () => new MeshStandardMaterial({ map: TEX.burlap(''), roughness: 1 })), 0, 0.32, 0);
  part(sack, G('pbRope', () => new TorusGeometry(0.085, 0.015, 6, 14)), M('#c8a870', { roughness: 1 }), 0, 0.3, 0, { rx: Math.PI / 2, cast: false });
  part(sack, G('pbSpoon', () => new CylinderGeometry(0.008, 0.008, 0.2, 5)), M('#d0d4d8', { metalness: 1, roughness: 0.2 }), 0.03, 0.44, 0, { rz: 0.3, cast: false });
  part(sack, G('pbClock', () => new CylinderGeometry(0.04, 0.04, 0.015, 14)), M('#d8b040', { metalness: 0.9, roughness: 0.3 }), -0.04, 0.4, 0.02, { rx: 1.2, cast: false });
  part(sack, G('pbKey', () => new TorusGeometry(0.02, 0.006, 4, 10)), M('#b88a3a', { metalness: 0.9 }), 0.12, 0.1, -0.24, { cast: false });
  for (const s of [-1, 1]) part(body, G('pbStrap', () => new TorusGeometry(0.3, 0.015, 4, 16, Math.PI * 0.7)), M('#c8a870', { roughness: 1 }), s * 0.18, 0.72, 0.05, { ry: Math.PI / 2, rz: 0.3 * s, cast: false });
  // head: big round skull, huge unhinged eyes, toothy grin, pink nose, big ears, whiskers, green bandana
  const head = pivot(body, 0, 1.0, -0.06);
  part(head, G('pbHead', () => new SphereGeometry(0.25, 20, 16)), fur, 0, 0, 0);
  part(head, G('pbMuzzle', () => new SphereGeometry(0.13, 14, 10)), furL, 0, -0.07, -0.19, { sz: 1.1 });
  part(head, G('pbNose', () => new SphereGeometry(0.05, 10, 8)), pink, 0, -0.03, -0.32, { sy: 0.8 });
  for (const s of [-1, 1]) {
    part(head, G('pbEar', () => new SphereGeometry(0.1, 12, 8)), fur, s * 0.17, 0.2, 0.0, { sx: 0.55, sy: 1.25, rz: s * 0.4 });
    part(head, G('pbEarIn', () => new SphereGeometry(0.075, 10, 8)), pink, s * 0.17, 0.2, -0.04, { sx: 0.4, sy: 1.1, rz: s * 0.4, cast: false });
    for (let k = 0; k < 3; k++) part(head, G('pbWhisk', () => new CylinderGeometry(0.0025, 0.0025, 0.22, 3)), M('#f0f0f0'), s * 0.14, -0.06 - k * 0.02, -0.24, { rz: Math.PI / 2 + s * (k - 1) * 0.15, cast: false });
  }
  const eyes = [];
  googly(head, 0.1, 0.07, -0.18, 0.1, eyes);
  for (const s of [-1, 1]) part(head, G('pbBrow', () => new BoxGeometry(0.1, 0.022, 0.03)), furD, s * 0.1, 0.19, -0.2, { rz: s * 0.35, cast: false }); // raised, manic
  part(head, G('pbMouth', () => new SphereGeometry(0.09, 14, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5)), M('#4a1a14'), 0, -0.11, -0.25, { sx: 1.3, sz: 0.5, cast: false });
  for (let i = 0; i < 6; i++) part(head, G('pbTooth', () => new ConeGeometry(0.012, 0.035, 4)), M('#fffbe6', { roughness: 0.3 }), -0.075 + i * 0.03, -0.115, -0.275, { rx: Math.PI, cast: false });
  part(head, G('pbBandana', () => new TorusGeometry(0.2, 0.04, 6, 16)), green, 0, -0.17, 0.02, { rx: Math.PI / 2 + 0.2 });
  part(head, G('pbBandanaTri', () => new ConeGeometry(0.12, 0.16, 3)), green, 0, -0.26, -0.13, { rx: Math.PI + 0.4, cast: false });
  // bushy ringed tail: a tapering chain of alternating dark / grey puffs, with a cloth tie
  const tail = pivot(body, 0, 0.36, 0.3);
  for (let i = 0; i < 10; i++) {
    const r = 0.13 - i * 0.006, a = i * 0.22;
    part(tail, G('pbRing' + i, () => new SphereGeometry(r, 12, 10)), i % 2 ? furD : fur, 0, Math.sin(a) * 0.55 + i * 0.03, 0.06 + Math.cos(a) * 0.1 + i * 0.07, { cast: i % 3 === 0 });
  }
  part(tail, G('pbTie', () => new TorusGeometry(0.11, 0.02, 4, 12)), M('#8a3a2a', { roughness: 0.9 }), 0, 0.48, 0.5, { rx: 1.2, cast: false });
  // throwing arm (pine cone) and the grappling-hook arm
  const arm = pivot(body, 0.3, 0.75, -0.1);
  part(arm, G('pbArm', () => new CylinderGeometry(0.05, 0.045, 0.35, 8)), fur, 0, -0.15, 0);
  part(arm, G('pbGlove', () => new SphereGeometry(0.055, 10, 8)), leather, 0, -0.32, 0);
  const cone = part(arm, G('pcone', () => new ConeGeometry(0.1, 0.24, 8)), M('#7a4a22', { roughness: 1 }), 0, -0.4, 0, { rx: Math.PI });
  const hookArm = pivot(body, -0.3, 0.8, -0.1);
  hookArm.rotation.set(-1.9, 0, -0.3);
  part(hookArm, G('pbArm', () => new CylinderGeometry(0.05, 0.045, 0.35, 8)), fur, 0, -0.15, 0);
  part(hookArm, G('pbGlove', () => new SphereGeometry(0.055, 10, 8)), leather, 0, -0.32, 0);
  const hook = pivot(hookArm, 0, -0.36, 0);
  const steel = M('#9aa2aa', { metalness: 0.95, roughness: 0.25 });
  part(hook, G('pbHookShaft', () => new CylinderGeometry(0.012, 0.012, 0.22, 6)), steel, 0, -0.08, 0);
  for (let i = 0; i < 3; i++) part(hook, G('pbProng', () => new TorusGeometry(0.05, 0.01, 4, 8, Math.PI * 0.8)), steel, Math.cos(i * 2.09) * 0.03, -0.2, Math.sin(i * 2.09) * 0.03, { ry: i * 2.09, rz: Math.PI * 0.6, cast: false });
  part(hook, G('pbRopeCoil', () => new TorusGeometry(0.07, 0.014, 6, 16)), M('#c8a870', { roughness: 1 }), 0, 0.06, 0, { rx: Math.PI / 2, cast: false });
  root.userData.parts = { body, legs, head, tail, arm, cone, eyes, hook, sack, hookArm };
  return root;
}

// ------------------------------------------------------------------ THE GRIM CUTTER (feral ride-on mower)
// Rune-etched dark iron armour, glowing red headlight eyes, a snarling fanged grille with a spiked bumper, a skull on
// the hood, spiked mud-caked tyres, horned seat with chains, spinning rusty blades and twin smoking exhausts.
export function makeMower() {
  const root = new Group(), body = pivot(root, 0, 0, 0);
  const iron = TM('ironRunes', () => new MeshPhysicalMaterial({ map: TEX.ironRunes(), emissiveMap: TEX.runeGlow(), emissive: new Color('#ff3a1a'), emissiveIntensity: 1.4, metalness: 0.75, roughness: 0.55, clearcoat: 0.2 }));
  const darkIron = M('#2a2b2e', { metalness: 0.8, roughness: 0.5 }), rust = M('#6b3a1e', { metalness: 0.5, roughness: 0.8 }), black = M('#141414', { roughness: 0.9 });
  const bone = M('#e8dcc0', { roughness: 0.7 }), fang = M('#e8e4d8', { roughness: 0.35 });
  part(body, G('gcDeck', () => new BoxGeometry(1.6, 0.25, 2.0)), darkIron, 0, 0.36, 0);
  part(body, G('gcBody', () => new BoxGeometry(1.25, 0.5, 1.75)), iron, 0, 0.72, 0.05);
  part(body, G('gcHood', () => new BoxGeometry(1.1, 0.5, 0.9)), iron, 0, 1.0, -0.45);
  part(body, G('gcHoodSlope', () => new BoxGeometry(1.08, 0.12, 0.5)), iron, 0, 1.28, -0.62, { rx: 0.35 });
  // the snarling face: dark maw, fangs top & bottom, glowing angry eyes under heavy brows
  part(body, G('gcMaw', () => new BoxGeometry(0.9, 0.34, 0.08)), M('#0a0505'), 0, 0.78, -0.9);
  for (let i = 0; i < 7; i++) {
    part(body, G('gcFangT', () => new ConeGeometry(0.045, 0.2, 5)), fang, -0.36 + i * 0.12, 0.88, -0.93, { rx: Math.PI, cast: false });
    part(body, G('gcFangB', () => new ConeGeometry(0.04, 0.15, 5)), fang, -0.3 + i * 0.1, 0.66, -0.93, { cast: false });
  }
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = pivot(body, s * 0.3, 1.08, -0.9);
    part(e, G('gcEyeSock', () => new CylinderGeometry(0.15, 0.15, 0.06, 16)), black, 0, 0, 0, { rx: Math.PI / 2, cast: false });
    const pupil = part(e, G('gcEye', () => new SphereGeometry(0.11, 16, 12)), M('#ff2a1a', { emissive: '#ff1a0a', emissiveIntensity: 6, roughness: 0.2 }), 0, 0, -0.03, { cast: false, sz: 0.6 });
    part(e, G('gcBrow', () => new BoxGeometry(0.38, 0.08, 0.1)), darkIron, 0, 0.13, -0.03, { rz: s * 0.5, cast: false });
    eyes.push({ pupil, r: 0.04, ox: 0, oy: 0, vx: 0, vy: 0 });
  }
  // spiked bumper
  part(body, G('gcBumper', () => new BoxGeometry(1.5, 0.16, 0.16)), rust, 0, 0.45, -1.05);
  for (let i = 0; i < 5; i++) part(body, G('gcSpike', () => new ConeGeometry(0.05, 0.3, 6)), M('#8a8f94', { metalness: 0.9, roughness: 0.4 }), -0.6 + i * 0.3, 0.45, -1.25, { rx: -Math.PI / 2 });
  // skull on the hood, wrapped in vines
  part(body, G('gcSkull', () => new SphereGeometry(0.15, 14, 12)), bone, 0.1, 1.42, -0.55, { sy: 0.9 });
  part(body, G('gcJaw', () => new BoxGeometry(0.16, 0.06, 0.12)), bone, 0.1, 1.31, -0.62);
  for (const s of [-1, 1]) part(body, G('gcSkullEye', () => new SphereGeometry(0.035, 8, 6)), M('#0a0505'), 0.1 + s * 0.055, 1.44, -0.68, { cast: false });
  for (let i = 0; i < 4; i++) part(body, G('gcVine', () => new TorusGeometry(0.16, 0.012, 4, 12, Math.PI * 1.2)), M('#4a6a2a', { roughness: 0.9 }), 0.1, 1.4, -0.55, { rx: i * 0.8, ry: i * 1.3, cast: false });
  // seat with horns and chains, steering wheel
  part(body, G('gcSeat', () => new BoxGeometry(0.62, 0.12, 0.52)), black, 0, 1.05, 0.48);
  part(body, G('gcBack', () => new BoxGeometry(0.62, 0.62, 0.12)), darkIron, 0, 1.38, 0.74);
  for (const s of [-1, 1]) part(body, G('gcHorn', () => new ConeGeometry(0.07, 0.42, 8)), bone, s * 0.36, 1.78, 0.74, { rz: -s * 0.6 });
  part(body, G('gcSeatEye', () => new SphereGeometry(0.06, 10, 8)), M('#ff2a1a', { emissive: '#ff1a0a', emissiveIntensity: 4 }), 0, 1.5, 0.67, { cast: false });
  for (let i = 0; i < 8; i++) part(body, G('gcLink', () => new TorusGeometry(0.035, 0.01, 4, 8)), M('#6a6e72', { metalness: 0.9, roughness: 0.4 }), -0.4 + i * 0.1, 1.15 - Math.sin(i / 7 * Math.PI) * 0.15, 0.2, { ry: i % 2 ? Math.PI / 2 : 0, cast: false });
  part(body, G('gcCol', () => new CylinderGeometry(0.04, 0.04, 0.5, 6)), black, 0, 1.35, -0.05, { rx: 0.4 });
  part(body, G('gcWheel', () => new TorusGeometry(0.2, 0.035, 6, 16)), black, 0, 1.58, -0.15, { rx: 1.2 });
  // horn (kept for the honk squash) = the left exhaust; twin smoking exhausts
  const horn = pivot(body, -0.45, 1.3, 0.35);
  part(horn, G('gcExhaust', () => new CylinderGeometry(0.07, 0.08, 0.6, 12)), rust, 0, 0.15, 0);
  part(horn, G('gcExRim', () => new TorusGeometry(0.075, 0.015, 6, 12)), M('#3a3a3a', { metalness: 0.8 }), 0, 0.45, 0, { rx: Math.PI / 2, cast: false });
  const exhaust = pivot(body, 0.45, 1.3, 0.35);
  part(exhaust, G('gcExhaust', () => new CylinderGeometry(0.07, 0.08, 0.6, 12)), rust, 0, 0.15, 0);
  part(exhaust, G('gcExRim', () => new TorusGeometry(0.075, 0.015, 6, 12)), M('#3a3a3a', { metalness: 0.8 }), 0, 0.45, 0, { rx: Math.PI / 2, cast: false });
  // spiked, mud-caked tyres
  const wheels = [];
  for (const [x, z, r] of [[-0.72, -0.62, 0.3], [0.72, -0.62, 0.3], [-0.74, 0.62, 0.42], [0.74, 0.62, 0.42]]) {
    const w = pivot(body, x, r, z);
    part(w, G('gcTyre' + r, () => new CylinderGeometry(r, r, 0.3, 18)), M('#1a1612', { roughness: 0.95 }), 0, 0, 0, { rz: Math.PI / 2 });
    part(w, G('gcRim' + r, () => new CylinderGeometry(r * 0.55, r * 0.55, 0.32, 12)), rust, 0, 0, 0, { rz: Math.PI / 2, cast: false });
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; part(w, G('gcTyreSpike', () => new ConeGeometry(0.03, 0.12, 5)), M('#8a8f94', { metalness: 0.9, roughness: 0.4 }), Math.sign(x) * 0.12, Math.sin(a) * (r + 0.04), Math.cos(a) * (r + 0.04), { rx: a + Math.PI / 2, cast: false }); }
    wheels.push(w);
  }
  const blade = part(body, G('gcBlade', () => new BoxGeometry(1.4, 0.03, 0.14)), M('#8a5a3a', { metalness: 0.7, roughness: 0.5 }), 0, 0.2, 0, { cast: false });
  root.userData.parts = { body, wheels, blade, exhaust, eyes, horn };
  return root;
}

// ------------------------------------------------------------------ DAIRY RAM RAIDER (Angry Merino Ram)
// Thick, mud-splattered fleece held together with bungee cords, crooked neon "OPEN" sign strapped across its back,
// cardboard dairy crate rigged to its chest overflowing with mince-and-cheese pies & green V cans, and a firework fuse tail.
export function makeRaider() {
  const root = new Group(), body = pivot(root, 0, 0, 0);
  const wool = M('#dfd5ba', { roughness: 1 });
  const woolD = M('#b5a789', { roughness: 1 });
  const mud = M('#6e5438', { roughness: 0.95 });
  const hoof = M('#1e1a16', { roughness: 0.85 });
  const hornMat = M('#c8b68c', { roughness: 0.65 });
  const card = M('#b8925a', { roughness: 0.9 });

  // 4 galloping legs with dark hooves
  const legs = [];
  for (const [x, z] of [[-0.28, -0.42], [0.28, -0.42], [-0.3, 0.42], [0.3, 0.42]]) {
    const l = pivot(body, x, 0.42, z);
    part(l, G('drLeg', () => new CylinderGeometry(0.08, 0.06, 0.36, 8)), woolD, 0, -0.18, 0);
    part(l, G('drHoof', () => new CylinderGeometry(0.065, 0.075, 0.1, 8)), hoof, 0, -0.37, 0);
    legs.push(l);
  }

  // thick, matted, mud-splattered fleece body + crisscrossing bungee cords
  part(body, G('drFleece0', () => new SphereGeometry(0.56, 18, 14)), wool, 0, 0.78, 0, { sz: 1.35, sy: 0.95 });
  for (let i = 0; i < 14; i++) {
    const a = i * 2.39, z = -0.48 + (i % 5) * 0.24;
    part(body, G('drPuff', () => new SphereGeometry(0.24, 10, 8)), i % 4 === 0 ? mud : i % 2 ? wool : woolD, Math.cos(a) * 0.38, 0.78 + Math.sin(a) * 0.28, z, { cast: false });
  }
  for (const [z, col] of [[-0.2, '#e85a2a'], [0.22, '#2a7fd4']]) {
    part(body, G('drCord', () => new TorusGeometry(0.54, 0.022, 6, 20)), M(col, { roughness: 0.7 }), 0, 0.78, z, { sx: 1.05, sy: 0.98, cast: false });
  }

  // fierce merino ram head + red-rimmed manic googly eyes + curled horns (lowers to headbutt!)
  const head = pivot(body, 0, 0.96, -0.68);
  part(head, G('drSkull', () => new SphereGeometry(0.27, 16, 12)), wool, 0, 0.04, 0, { sz: 1.1 });
  part(head, G('drSnout', () => new BoxGeometry(0.22, 0.2, 0.28)), M('#d6c6b2', { roughness: 0.9 }), 0, -0.05, -0.22, { rx: 0.22 });
  part(head, G('drMouth', () => new BoxGeometry(0.18, 0.07, 0.14)), M('#3a1010'), 0, -0.14, -0.24, { cast: false });
  for (let i = 0; i < 4; i++) part(head, G('drTooth', () => new ConeGeometry(0.018, 0.045, 4)), M('#fffbe6'), -0.06 + i * 0.04, -0.11, -0.31, { rx: Math.PI, cast: false });
  const eyes = [];
  for (const s of [-1, 1]) {
    part(head, G('drEyeRim', () => new SphereGeometry(0.078, 10, 8)), M('#c83030', { roughness: 0.5 }), s * 0.14, 0.08, -0.18, { cast: false });
    googly(head, s * 0.15, 0.08, -0.21, 0.065, eyes);
    part(head, G('drHornA', () => new TorusGeometry(0.23, 0.075, 8, 16, Math.PI * 1.45)), hornMat, s * 0.28, 0.08, 0.02, { ry: s * 0.5, rx: 0.4, rz: s * -0.4 });
    part(head, G('drHornB', () => new ConeGeometry(0.06, 0.22, 7)), hornMat, s * 0.42, -0.06, -0.16, { rx: -1.1, rz: s * 0.6 });
  }

  // cardboard dairy crate rigged to chest overflowing with mince-and-cheese pies, Pineapple Lumps & green V cans
  part(body, G('drCrate', () => new BoxGeometry(0.76, 0.34, 0.36)), card, 0, 0.56, -0.62, { rx: 0.18 });
  for (const x of [-0.24, 0.24]) part(body, G('drVCan', () => new CylinderGeometry(0.06, 0.06, 0.22, 10)), M('#22dd44', { metalness: 0.5, roughness: 0.25 }), x, 0.72, -0.68, { rz: x * 0.9 });
  for (const [x, y] of [[-0.08, 0.7], [0.1, 0.68], [0, 0.76]]) part(body, G('drPie', () => new BoxGeometry(0.18, 0.09, 0.15)), M('#d89a3a', { roughness: 0.7 }), x, y, -0.68, { ry: x * 1.4, rz: y * 0.25 });
  for (const x of [-0.15, 0.16]) part(body, G('drLump', () => new BoxGeometry(0.09, 0.07, 0.09)), M('#ffd21f', { roughness: 0.5 }), x, 0.66, -0.78, { ry: 0.5 });

  // crooked neon OPEN sign strapped across its back with bungee cords
  const sign = pivot(body, 0, 1.38, 0.05);
  sign.rotation.set(0.08, 0.1, -0.14);
  part(sign, G('drSignBox', () => new BoxGeometry(0.92, 0.4, 0.1)), M('#121826', { roughness: 0.4 }), 0, 0, 0);
  const openMat = new MeshStandardMaterial({ map: TEX.sign(['OPEN'], '#121826', '#ff6a2b'), emissive: '#ff5a1a', emissiveIntensity: 1.5, roughness: 0.3 });
  part(sign, G('drSignF', () => new PlaneGeometry(0.84, 0.32)), openMat, 0, 0, -0.055, { ry: Math.PI, cast: false });
  part(sign, G('drSignB', () => new PlaneGeometry(0.84, 0.32)), openMat, 0, 0, 0.055, { cast: false });
  for (const [x, col] of [[-0.28, '#e85a2a'], [0.28, '#2a7fd4']]) part(sign, G('drBungee', () => new CylinderGeometry(0.018, 0.018, 0.65, 6)), M(col, { roughness: 0.7 }), x, -0.05, 0, { rz: x * 0.9, cast: false });

  // sputtering firework fuse for a tail
  const fuse = pivot(body, 0, 0.76, 0.72);
  part(fuse, G('drFuseCord', () => new CylinderGeometry(0.03, 0.04, 0.42, 8)), M('#443322', { roughness: 0.9 }), 0, 0.08, 0.14, { rx: -1.0 });
  const fuseMat = new MeshStandardMaterial({ color: '#ff4a1a', emissive: '#ff3a00', emissiveIntensity: 2.2, roughness: 0.3 });
  const fuseTip = part(fuse, G('drFuseTip', () => new SphereGeometry(0.08, 10, 8)), fuseMat, 0, 0.18, 0.32, { cast: false });

  root.userData.parts = { body, head, eyes, legs, sign, fuseTip, fuseMat };
  return root;
}

function addLootBeer(body, parts, y = 1.25) {
  const loot = pivot(body, 0.2, y, -0.15);
  part(loot, G('lbCan', () => new CylinderGeometry(0.11, 0.11, 0.34, 14)), TM('canLbl', () => new MeshPhysicalMaterial({ map: TEX.canLabel(), roughness: 0.25, metalness: 0.6, clearcoat: 1 })), 0, 0, 0);
  part(loot, G('lbTop', () => new CylinderGeometry(0.105, 0.11, 0.03, 14)), M('#d0d4d8', { metalness: 0.9, roughness: 0.2 }), 0, 0.18, 0, { cast: false });
  for (let i = 0; i < 4; i++) part(loot, G('lbFoam', () => new SphereGeometry(0.055, 8, 6)), M('#ffffff', { roughness: 0.6 }), Math.cos(i * 1.57) * 0.06, 0.22 + (i % 2) * 0.03, Math.sin(i * 1.57) * 0.06, { cast: false });
  loot.visible = false;
  parts.loot = loot;
}

export function makeMagpie() {
  const root = new Group(), body = pivot(root);
  const blk = M('#12141a', { roughness: 0.28, metalness: 0.15 }), wht = M('#f4f6f8', { roughness: 0.65 });
  const beak = M('#cfd6de', { roughness: 0.35, metalness: 0.3 }), leg = M('#222428', { roughness: 0.7 });
  // sleek glossy black-and-white fighter-jet body + fanned tail
  part(body, G('mgBody', () => new SphereGeometry(0.32, 16, 12)), blk, 0, 0.32, 0, { sz: 1.48, sy: 0.82 });
  part(body, G('mgBreast', () => new SphereGeometry(0.28, 14, 10)), blk, 0, 0.3, -0.18, { sz: 1.0, sy: 0.9, cast: false });
  part(body, G('mgSaddle', () => new BoxGeometry(0.34, 0.12, 0.42)), wht, 0, 0.48, 0.14, { cast: false });
  part(body, G('mgUnder', () => new SphereGeometry(0.22, 12, 10)), wht, 0, 0.2, 0.22, { sz: 1.25, sy: 0.65, cast: false });
  for (const [x, ry] of [[-0.08, 0.16], [0, 0], [0.08, -0.16]]) {
    part(body, G('mgTailF', () => new BoxGeometry(0.14, 0.04, 0.62)), blk, x, 0.34, 0.56, { rx: 0.18, ry });
  }
  part(body, G('mgTailW', () => new BoxGeometry(0.28, 0.045, 0.22)), wht, 0, 0.36, 0.46, { rx: 0.18, cast: false });

  // head + screeching open beak + furious glowing amber eyes
  const head = pivot(body, 0, 0.56, -0.34);
  part(head, G('mgHead', () => new SphereGeometry(0.21, 14, 10)), blk, 0, 0, 0);
  part(head, G('mgBeakU', () => new ConeGeometry(0.065, 0.36, 8)), beak, 0, 0.02, -0.3, { rx: -Math.PI / 2 + 0.14 });
  const jaw = pivot(head, 0, -0.02, -0.14);
  part(jaw, G('mgBeakL', () => new ConeGeometry(0.05, 0.3, 8)), beak, 0, -0.02, -0.14, { rx: -Math.PI / 2 - 0.32 });
  part(head, G('mgThroat', () => new SphereGeometry(0.055, 8, 6)), M('#b82a2a', { roughness: 0.6 }), 0, -0.03, -0.18, { cast: false });
  const eyes = [];
  const amber = M('#ff9e1a', { emissive: '#ff6a00', emissiveIntensity: 1.8, roughness: 0.2 });
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.11, 0.05, -0.14);
    part(e, G('mgIris', () => new SphereGeometry(0.072, 12, 10)), amber, 0, 0, 0, { cast: false });
    const pupil = part(e, G('mgPup', () => new SphereGeometry(0.036, 10, 8)), M('#080808'), 0, 0, -0.048, { cast: false, sz: 0.5 });
    part(head, G('mgBrow', () => new BoxGeometry(0.11, 0.03, 0.06)), blk, s * 0.11, 0.12, -0.15, { rz: -s * 0.38, cast: false });
    eyes.push({ pupil, r: 0.072, ox: 0, oy: 0, vx: 0, vy: 0 });
  }

  // tiny stolen red-and-white bike helmet bristling with spiky plastic cable-ties!
  const helm = pivot(head, 0, 0.12, 0.01);
  part(helm, G('mgHelm', () => new SphereGeometry(0.24, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)), M('#d8302a', { roughness: 0.3 }), 0, 0, 0);
  part(helm, G('mgHelmW', () => new BoxGeometry(0.14, 0.06, 0.34)), wht, 0, 0.19, -0.02, { cast: false });
  for (const x of [-0.1, 0.1]) part(helm, G('mgVent', () => new BoxGeometry(0.05, 0.05, 0.18)), M('#222'), x, 0.17, -0.04, { cast: false });
  part(helm, G('mgStrap', () => new TorusGeometry(0.16, 0.014, 5, 12)), M('#222'), 0, -0.08, -0.02, { ry: Math.PI / 2, cast: false });
  const tieCols = ['#22dd44', '#ffd21f', '#2f6ff0', '#ff4a1a', '#c85aff', '#4dff7a', '#ff9a1a'];
  for (let i = 0; i < tieCols.length; i++) {
    const ax = (i - 3) * 0.28, az = (i % 2 === 0 ? -0.22 : 0.24);
    part(helm, G('mgTie', () => new CylinderGeometry(0.012, 0.018, 0.34, 5)), M(tieCols[i], { roughness: 0.4 }), Math.sin(ax) * 0.12, 0.28, Math.sin(az) * 0.12, { rz: -ax * 0.85, rx: az * 0.85, cast: false });
  }

  // fighter-jet swept-back wings with white wingbars
  const wings = [];
  for (const s of [-1, 1]) {
    const w = pivot(body, s * 0.22, 0.42, -0.04);
    w.rotation.y = -s * 0.48; // swept back like a fighter jet!
    part(w, G('mgWing', () => new BoxGeometry(0.82, 0.045, 0.36)), blk, s * 0.38, 0, 0.06);
    part(w, G('mgTip', () => new BoxGeometry(0.32, 0.04, 0.22)), blk, s * 0.72, 0, 0.18, { ry: -s * 0.25 });
    part(w, G('mgBar', () => new BoxGeometry(0.46, 0.05, 0.14)), wht, s * 0.28, 0.012, -0.04, { cast: false });
    wings.push(w);
  }

  // talons clutching a shiny bottle cap + loose shrapnel coins
  const legs = [];
  for (const s of [-1, 1]) {
    const l = pivot(body, s * 0.11, 0.14, 0.02);
    part(l, G('mgLeg', () => new CylinderGeometry(0.022, 0.022, 0.24, 6)), leg, 0, -0.1, 0);
    for (const a of [-0.35, 0, 0.35]) part(l, G('mgClaw', () => new BoxGeometry(0.025, 0.025, 0.11)), leg, a * 0.12, -0.22, -0.03, { rx: 0.45, ry: a, cast: false });
    legs.push(l);
  }
  const lootTalon = pivot(body, 0, -0.08, -0.02);
  part(lootTalon, G('mgCap', () => new CylinderGeometry(0.11, 0.12, 0.035, 14)), M('#d0d6dc', { metalness: 0.9, roughness: 0.18 }), -0.1, 0, -0.04, { rx: 1.1, rz: 0.3, cast: false });
  part(lootTalon, G('mgCapTop', () => new CylinderGeometry(0.085, 0.085, 0.04, 12)), M('#d8302a', { roughness: 0.35 }), -0.1, 0, -0.04, { rx: 1.1, rz: 0.3, cast: false });
  for (const [x, y, z, col] of [[0.11, -0.02, -0.02, '#ffd21f'], [0.16, -0.08, 0.02, '#ffd21f'], [0.06, -0.11, -0.06, '#d8dce2']]) {
    part(lootTalon, G('mgCoin', () => new CylinderGeometry(0.065, 0.065, 0.02, 10)), M(col, { metalness: 0.85, roughness: 0.2 }), x, y, z, { rx: 1.2, rz: x * 2, cast: false });
  }

  root.userData.parts = { body, head, jaw, wings, legs, eyes };
  return root;
}

export function makeBoss() {
  const root = new Group(), body = pivot(root);
  const skin = M('#c98a62', { roughness: 0.65 });
  const shirt = M('#7fa8d4', { roughness: 0.85 });
  const hivis = M('#ff6a14', { roughness: 0.55, emissive: '#661a00', emissiveIntensity: 0.35 });
  const refl = M('#e8ff4a', { emissive: '#88aa11', emissiveIntensity: 0.55, roughness: 0.35 });
  const shorts = M('#1b2840', { roughness: 0.9 });
  const sock = M('#2a2a2d', { roughness: 0.95 });
  const leather = M('#5a381e', { roughness: 0.65 });
  const alum = M('#b8c2cc', { metalness: 0.85, roughness: 0.25 });
  const hat = M('#ffffff', { roughness: 0.3 });
  const stampRed = M('#c92a22', { roughness: 0.4 });

  // Legs: classic Kiwi dad walk socks + leather sandals + dress shorts
  const legs = [];
  for (const s of [-1, 1]) {
    const hip = pivot(body, s * 0.28, 1.05, 0);
    part(hip, G('bsShort', () => new CylinderGeometry(0.21, 0.19, 0.38, 12)), shorts, 0, -0.14, 0);
    part(hip, G('bsKnee', () => new SphereGeometry(0.14, 12, 10)), skin, 0, -0.36, -0.02);
    part(hip, G('bsSock', () => new CylinderGeometry(0.14, 0.125, 0.48, 12)), sock, 0, -0.66, 0);
    part(hip, G('bsSole', () => new BoxGeometry(0.28, 0.09, 0.44)), leather, 0, -0.94, -0.06);
    part(hip, G('bsStrap', () => new BoxGeometry(0.29, 0.06, 0.14)), leather, 0, -0.88, -0.12);
    legs.push(hip);
  }
  part(body, G('bsPelvis', () => new BoxGeometry(0.84, 0.3, 0.52)), shorts, 0, 1.12, 0);

  // Barrel-chested torso: pressed blue shirt + pristine hi-vis vest + COUNCIL badge
  const torso = pivot(body, 0, 1.25, 0);
  part(torso, G('bsChest', () => new BoxGeometry(0.96, 0.92, 0.58)), hivis, 0, 0.44, 0);
  part(torso, G('bsCollar', () => new BoxGeometry(0.46, 0.18, 0.48)), shirt, 0, 0.88, -0.04);
  for (const y of [0.22, 0.62]) part(torso, G('bsRefl', () => new BoxGeometry(1.0, 0.11, 0.61)), refl, 0, y, 0, { cast: false });
  part(torso, G('bsBadge', () => new PlaneGeometry(0.32, 0.12)), TM('councilLbl', () => new MeshStandardMaterial({ map: TEX.label('COUNCIL', '#ff6a14', '#111'), roughness: 0.6 })), 0.24, 0.75, -0.305, { ry: Math.PI, cast: false });

  // Utility belt: yellow measuring tape + white parking ticket roll + radio
  part(torso, G('bsBelt', () => new BoxGeometry(0.98, 0.14, 0.62)), leather, 0, 0.04, 0);
  part(torso, G('bsTape', () => new CylinderGeometry(0.14, 0.14, 0.12, 14)), M('#ffd21f', { roughness: 0.35 }), -0.32, 0.05, -0.34, { rx: Math.PI / 2 });
  part(torso, G('bsTapeStrip', () => new BoxGeometry(0.05, 0.28, 0.02)), M('#ffd21f'), -0.44, -0.1, -0.34, { rz: 0.18, cast: false });
  part(torso, G('bsRoll', () => new CylinderGeometry(0.12, 0.12, 0.14, 14)), M('#f4f4f0', { roughness: 0.7 }), 0.24, 0.05, -0.34, { rz: Math.PI / 2 });
  part(torso, G('bsSlip', () => new BoxGeometry(0.11, 0.24, 0.02)), M('#ffffff'), 0.24, -0.1, -0.4, { rx: -0.15, cast: false });
  part(torso, G('bsRadio', () => new BoxGeometry(0.12, 0.24, 0.1)), M('#222428'), 0.48, 0.12, -0.22);

  // Head: furious stern scowl + dark aviator sunglasses + white hard hat + spinning red/amber beacon
  const head = pivot(torso, 0, 1.05, -0.02);
  part(head, G('bsHead', () => new SphereGeometry(0.28, 16, 12)), skin, 0, 0, 0);
  for (const s of [-1, 1]) {
    part(head, G('bsLens', () => new BoxGeometry(0.16, 0.11, 0.05)), M('#11151c', { metalness: 0.8, roughness: 0.15 }), s * 0.11, 0.03, -0.26, { rz: -s * 0.08, cast: false });
    part(head, G('bsBrow', () => new BoxGeometry(0.17, 0.045, 0.06)), M('#4a3220'), s * 0.11, 0.11, -0.26, { rz: -s * 0.22, cast: false });
  }
  part(head, G('bsBridge', () => new BoxGeometry(0.1, 0.03, 0.04)), M('#d4af37', { metalness: 0.9 }), 0, 0.05, -0.27, { cast: false });
  part(head, G('bsFrown', () => new BoxGeometry(0.16, 0.035, 0.04)), M('#5c2e20'), 0, -0.1, -0.26, { cast: false });
  part(head, G('bsHat', () => new SphereGeometry(0.32, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)), hat, 0, 0.08, 0);
  part(head, G('bsBrim', () => new CylinderGeometry(0.36, 0.37, 0.04, 16)), hat, 0, 0.08, -0.06);
  const beaconMat = new MeshStandardMaterial({ color: '#ff5a1a', emissive: '#ff4800', emissiveIntensity: 1.8, roughness: 0.2 });
  const beacon = pivot(head, 0, 0.42, 0);
  part(beacon, G('bsBBase', () => new CylinderGeometry(0.11, 0.12, 0.06, 12)), M('#222'), 0, 0, 0, { cast: false });
  part(beacon, G('bsBLamp', () => new CylinderGeometry(0.085, 0.1, 0.18, 12)), beaconMat, 0, 0.12, 0, { cast: false });

  // Left Arm: massive heavy-duty aluminium clipboard riot shield!
  const armL = pivot(torso, -0.62, 0.72, -0.06);
  part(armL, G('bsSleeveL', () => new BoxGeometry(0.28, 0.34, 0.28)), shirt, 0, -0.12, 0);
  part(armL, G('bsForeL', () => new CylinderGeometry(0.12, 0.11, 0.44, 10)), skin, 0, -0.4, -0.16, { rx: 0.7 });
  const shield = pivot(armL, 0.08, -0.44, -0.44);
  part(shield, G('bsBoard', () => new BoxGeometry(1.12, 1.38, 0.08)), alum, 0, 0, 0);
  part(shield, G('bsPaper', () => new PlaneGeometry(0.94, 1.12)), TM('clipPaper', () => new MeshStandardMaterial({ map: TEX.sign(['COUNCIL', 'PERMIT', 'DENIED'], '#f4f4ef', '#1a2840'), roughness: 0.7 })), 0, -0.04, -0.045, { ry: Math.PI, cast: false });
  part(shield, G('bsClip', () => new BoxGeometry(0.36, 0.14, 0.12)), alum, 0, 0.62, -0.04);

  // Right Arm: giant pneumatic "UNCONSENTED WORK" red-sticker stamp gun!
  const armR = pivot(torso, 0.62, 0.72, -0.06);
  part(armR, G('bsSleeveR', () => new BoxGeometry(0.28, 0.34, 0.28)), shirt, 0, -0.12, 0);
  part(armR, G('bsForeR', () => new CylinderGeometry(0.12, 0.11, 0.44, 10)), skin, 0, -0.4, -0.14, { rx: 0.65 });
  const gun = pivot(armR, 0, -0.5, -0.42);
  part(gun, G('bsGunBody', () => new BoxGeometry(0.32, 0.42, 0.56)), stampRed, 0, 0.06, -0.1);
  part(gun, G('bsGunPad', () => new BoxGeometry(0.42, 0.12, 0.62)), alum, 0, -0.16, -0.12);
  part(gun, G('bsStampLbl', () => new PlaneGeometry(0.5, 0.22)), TM('stampLbl', () => new MeshStandardMaterial({ map: TEX.label('UNCONSENTED!', '#d82020', '#ffffff'), roughness: 0.5 })), 0.165, 0.08, -0.1, { ry: Math.PI / 2, cast: false });

  root.userData.parts = { body, torso, head, legs, armL, armR, shield, gun, beacon, beaconMat };
  return root;
}

function collectKeep(val, set) {
  if (!val || typeof val !== 'object') return;
  if (val.isObject3D) { set.add(val); return; }
  if (Array.isArray(val)) { for (const x of val) collectKeep(x, set); return; }
  for (const k of Object.keys(val)) {
    const x = val[k];
    if (x && typeof x === 'object') {
      if (x.pupil && x.pupil.isObject3D) { set.add(x.pupil); if (x.pupil.parent) set.add(x.pupil.parent); }
      else collectKeep(x, set);
    }
  }
}

function bakeEnemyModel(root, typeKey) {
  const keepSet = new Set([root]);
  collectKeep(root.userData.parts, keepSet);
  const groups = [];
  root.traverse((o) => { if (o.isGroup) groups.push(o); });
  for (let pIdx = 0; pIdx < groups.length; pIdx++) {
    const g = groups[pIdx];
    const matte = [], metal = [];
    for (const m of g.children) {
      if (!m.isMesh || keepSet.has(m) || !m.material || m.material.map || m.material.transparent) continue;
      if (m.material.emissive && m.material.emissive.getHex() !== 0) continue;
      if ((m.material.metalness || 0) >= 0.45) metal.push(m);
      else matte.push(m);
    }
    for (const [bName, bucket] of [['matte', matte], ['metal', metal]]) {
      if (bucket.length < 2) continue;
      const gKey = `baked_${typeKey}_${pIdx}_${bName}`;
      if (!geos.has(gKey)) {
        const list = [];
        for (const m of bucket) {
          m.updateMatrix();
          const cg = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
          if (cg.attributes.uv) cg.deleteAttribute('uv');
          if (cg.attributes.uv1) cg.deleteAttribute('uv1');
          if (!cg.attributes.normal) cg.computeVertexNormals();
          cg.applyMatrix4(m.matrix);
          const count = cg.attributes.position.count;
          const colors = new Float32Array(count * 3);
          const col = m.material.color;
          for (let i = 0; i < count; i++) {
            const j = i * 3;
            colors[j] = col.r; colors[j + 1] = col.g; colors[j + 2] = col.b;
          }
          cg.setAttribute('color', new Float32BufferAttribute(colors, 3));
          list.push(cg);
        }
        const merged = mergeGeometries(list, false);
        for (const cg of list) cg.dispose();
        if (!merged) continue;
        geos.set(gKey, merged);
      }
      const cast = bucket.some((m) => m.castShadow);
      for (const m of bucket) g.remove(m);
      const bm = new Mesh(geos.get(gKey), bName === 'metal' ? BAKED_METAL : BAKED_MATTE);
      bm.castShadow = cast;
      bm.receiveShadow = false;
      g.add(bm);
    }
  }
  return root;
}

function trimShadows(r) {
  const casters = [];
  r.traverse((o) => {
    if (!o.isMesh) return;
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    if (o.castShadow) casters.push(o);
  });
  casters.sort((a, b) => (b.geometry.boundingSphere?.radius || 0) - (a.geometry.boundingSphere?.radius || 0));
  for (let i = 0; i < casters.length; i++) casters[i].castShadow = i < 2;
  return r;
}

export function makeShaman() {
  const root = new Group(), body = pivot(root, 0, 0, 0);
  const dark = M('#1b2226', { roughness: 0.9 }), slate = M('#2d383c', { roughness: 0.9 }), throat = M('#d8deda', { roughness: 0.9 });
  const flax = M('#cbb382', { roughness: 0.95 }), flaxTrim = M('#6b4423', { roughness: 0.9 }), beak = M('#c8a870', { roughness: 0.5 });
  const tin = M('#aeb6be', { metalness: 0.85, roughness: 0.25 }), jade = M('#1fc864', { emissive: '#18ff72', emissiveIntensity: 1.8, roughness: 0.2 });
  const legs = [];
  for (const s of [-1, 1]) {
    const l = pivot(body, s * 0.12, 0.38, 0.06);
    part(l, G('ssLeg', () => new CylinderGeometry(0.026, 0.022, 0.36, 6)), M('#222628', { roughness: 0.7 }), 0, -0.18, 0);
    legs.push(l);
  }
  part(body, G('ssBody', () => new SphereGeometry(0.27, 18, 14)), dark, 0, 0.62, 0.04, { sz: 1.55, sy: 0.88 });
  part(body, G('ssThroat', () => new SphereGeometry(0.18, 12, 10)), throat, 0, 0.66, -0.22, { sz: 1.1, sy: 0.95, cast: false });
  // woven flax cloak (kakahu)
  part(body, G('ssCloak', () => new CylinderGeometry(0.24, 0.36, 0.56, 12, 1, false, -Math.PI * 0.55, Math.PI * 1.1)), flax, 0, 0.72, 0.08, { rx: 1.25 });
  part(body, G('ssCloakTrim', () => new BoxGeometry(0.56, 0.05, 0.12)), flaxTrim, 0, 0.64, 0.42, { cast: false });
  // long neck + shaggy head + open chanting beak + glowing green eyes
  const head = pivot(body, 0, 0.84, -0.34);
  part(head, G('ssNeck', () => new CylinderGeometry(0.075, 0.1, 0.32, 10)), dark, 0, -0.1, 0.1, { rx: 0.5 });
  part(head, G('ssHead', () => new SphereGeometry(0.145, 16, 12)), slate, 0, 0.04, -0.02);
  part(head, G('ssCrest', () => new ConeGeometry(0.06, 0.18, 5)), dark, 0, 0.15, 0.08, { rx: -0.9, cast: false });
  part(head, G('ssBeakU', () => new ConeGeometry(0.036, 0.3, 6)), beak, 0, 0.03, -0.22, { rx: -Math.PI / 2 - 0.18 });
  const jaw = pivot(head, 0, -0.01, -0.1);
  part(jaw, G('ssBeakL', () => new ConeGeometry(0.028, 0.26, 6)), beak, 0, 0, -0.12, { rx: -Math.PI / 2 + 0.25, cast: false });
  const eyes = [];
  for (const s of [-1, 1]) {
    const e = pivot(head, s * 0.085, 0.07, -0.09);
    part(e, G('ssEyeG', () => new SphereGeometry(0.038, 12, 10)), jade, 0, 0, 0, { cast: false });
    const pupil = part(e, G('ssEyeP', () => new SphereGeometry(0.016, 8, 6)), M('#062010'), 0, 0, -0.028, { cast: false });
    eyes.push({ pupil, r: 0.035, ox: 0, oy: 0, vx: 0, vy: 0 });
  }
  // tin-can spirit rattle necklace + jade beads
  const rattle = pivot(body, 0, 0.68, -0.22);
  for (let i = -2; i <= 2; i++) {
    const x = i * 0.075, y = -0.08 + Math.abs(i) * 0.025, z = -0.14 + Math.abs(i) * 0.04;
    if (i % 2 === 0) part(rattle, G('ssCan', () => new CylinderGeometry(0.028, 0.028, 0.065, 8)), tin, x, y, z, { rz: i * 0.18, cast: false });
    else part(rattle, G('ssBead', () => new SphereGeometry(0.026, 8, 6)), jade, x, y, z, { cast: false });
  }
  // carved pounamu jade talisman clutched in talons
  const talisman = pivot(body, 0, 0.22, -0.02);
  part(talisman, G('ssTalis', () => new TorusGeometry(0.09, 0.032, 8, 14)), jade, 0, 0, 0, { cast: false });
  part(talisman, G('ssTalisCore', () => new SphereGeometry(0.045, 10, 8)), M('#a6ffcb', { emissive: '#38ff8c', emissiveIntensity: 2.5 }), 0, 0, 0, { cast: false });
  // wide dark coastal wings
  const wings = [];
  for (const s of [-1, 1]) {
    const w = pivot(body, s * 0.24, 0.72, 0.02);
    part(w, G('ssWing', () => new BoxGeometry(0.76, 0.04, 0.42)), dark, s * 0.38, 0, 0.04);
    part(w, G('ssWingTip', () => new BoxGeometry(0.28, 0.03, 0.28)), slate, s * 0.84, -0.01, 0.1, { cast: false });
    wings.push(w);
  }
  part(body, G('ssTail', () => new BoxGeometry(0.24, 0.03, 0.45)), dark, 0, 0.58, 0.56, { rx: 0.2, cast: false });
  // translucent emerald Spirit Shield Dome + ground rune ring
  const dome = new Group();
  const domeMat = new MeshBasicMaterial({ color: '#24ff7a', transparent: true, opacity: 0.2, side: DoubleSide, depthWrite: false });
  const domeMesh = new Mesh(G('ssDome', () => new SphereGeometry(4.2, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.5)), domeMat);
  domeMesh.renderOrder = 5;
  dome.add(domeMesh);
  const runeRing = new Mesh(G('ssRune', () => new TorusGeometry(4.15, 0.075, 6, 36)), new MeshBasicMaterial({ color: '#4dff94', transparent: true, opacity: 0.65, depthWrite: false }));
  runeRing.rotation.x = Math.PI / 2; runeRing.position.y = 0.06; runeRing.renderOrder = 5;
  dome.add(runeRing);
  dome.visible = false;
  root.add(dome);
  root.userData.parts = { body, legs, head, jaw, wings, eyes, rattle, talisman, dome, domeMat, runeRing };
  return root;
}

// ---- Feral Pukeko (indigo-blue plumage, stolen hi-vis vest, butter knife in crimson beak, long spindly red legs)
export function makePukeko() {
  const root = new Group(), body = pivot(root, 0, 0, 0);
  const blue = M('#1838b8', { roughness: 0.4 }), black = M('#161822', { roughness: 0.75 }), red = M('#e62e25', { roughness: 0.4 });
  const hivis = M('#d8ff1a', { roughness: 0.55 }), refl = M('#e4ecf2', { metalness: 0.6, roughness: 0.2 }), steel = M('#d8e0e8', { metalness: 0.9, roughness: 0.18 });
  const legs = [];
  for (const s of [-1, 1]) {
    const leg = pivot(body, s * 0.14, 0.62, 0);
    part(leg, G('pkLeg', () => new CylinderGeometry(0.022, 0.018, 0.62, 8)), red, 0, -0.31, 0);
    part(leg, G('pkFoot', () => new BoxGeometry(0.12, 0.028, 0.24)), red, 0, -0.61, -0.06, { cast: false });
    legs.push(leg);
  }
  part(body, G('pkBody', () => new SphereGeometry(0.28, 16, 12)), blue, 0, 0.72, 0.02, { sx: 0.88, sy: 0.96, sz: 1.15 });
  part(body, G('pkBack', () => new SphereGeometry(0.25, 14, 10)), black, 0, 0.76, 0.08, { sx: 0.92, sy: 0.8, sz: 1.05 });
  // Stolen miniature hi-vis safety vest + reflective strips
  part(body, G('pkVest', () => new CylinderGeometry(0.26, 0.25, 0.28, 14)), hivis, 0, 0.74, 0.03, { rx: 0.25, sx: 1.05, sz: 1.2 });
  part(body, G('pkVestRef', () => new CylinderGeometry(0.268, 0.258, 0.06, 14)), refl, 0, 0.73, 0.03, { rx: 0.25, sx: 1.06, sz: 1.21, cast: false });
  part(body, G('pkTail', () => new ConeGeometry(0.11, 0.24, 6)), M('#f5f7fa', { roughness: 0.8 }), 0, 0.8, 0.34, { rx: 0.7 });
  const wings = [];
  for (const s of [-1, 1]) {
    const w = pivot(body, s * 0.24, 0.78, 0.04);
    part(w, G('pkWing', () => new BoxGeometry(0.06, 0.26, 0.42)), black, s * 0.04, -0.08, 0.04);
    wings.push(w);
  }
  const head = pivot(body, 0, 1.04, -0.14);
  part(head, G('pkNeck', () => new CylinderGeometry(0.08, 0.11, 0.22, 10)), blue, 0, -0.08, 0.04, { rx: 0.25 });
  part(head, G('pkHead', () => new SphereGeometry(0.14, 14, 10)), black, 0, 0.08, -0.02);
  part(head, G('pkShield', () => new BoxGeometry(0.09, 0.13, 0.06)), red, 0, 0.12, -0.13);
  part(head, G('pkBeak', () => new ConeGeometry(0.065, 0.2, 8)), red, 0, 0.05, -0.21, { rx: -Math.PI / 2 });
  // Shiny stolen butter knife clenched sideways in beak
  part(head, G('pkKnifeBlade', () => new BoxGeometry(0.28, 0.045, 0.015)), steel, -0.06, 0.04, -0.24, { rz: 0.12, cast: false });
  part(head, G('pkKnifeHandle', () => new BoxGeometry(0.14, 0.055, 0.028)), M('#e8e4d8', { roughness: 0.4 }), 0.14, 0.06, -0.24, { rz: 0.12, cast: false });
  const eyes = []; googly(head, 0.085, 0.11, -0.1, 0.052, eyes);
  root.userData.parts = { body, legs, wings, head, eyes };
  return root;
}

// ---- Spiky Hedgehog (spiky bowling ball, mini bike helmet, twigs, skewered Pineapple Lump lolly)
export function makeHedgehog() {
  const root = new Group(), body = pivot(root, 0, 0, 0);
  const tan = M('#d4b48a', { roughness: 0.85 }), spine = M('#5a3e28', { roughness: 0.9 }), dark = M('#221812', { roughness: 0.6 });
  const helmRed = M('#d82e25', { roughness: 0.35 }), helmWhite = M('#f4f4f0', { roughness: 0.35 });
  const ball = pivot(body, 0, 0.36, 0);
  part(ball, G('hhCore', () => new SphereGeometry(0.33, 16, 12)), spine, 0, 0, 0.04, { sz: 1.15 });
  part(ball, G('hhFace', () => new SphereGeometry(0.24, 14, 10)), tan, 0, -0.04, -0.19, { sy: 0.88 });
  part(ball, G('hhNose', () => new SphereGeometry(0.05, 8, 6)), dark, 0, -0.03, -0.42);
  // Miniature red-and-white cycling helmet strapped under chin
  part(ball, G('hhHelm', () => new SphereGeometry(0.21, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)), helmRed, 0, 0.06, -0.16, { rx: -0.22, sz: 1.1 });
  part(ball, G('hhHelmStripe', () => new BoxGeometry(0.06, 0.08, 0.28)), helmWhite, 0, 0.22, -0.18, { rx: -0.22, cast: false });
  part(ball, G('hhStrap', () => new TorusGeometry(0.18, 0.015, 6, 16)), dark, 0, -0.06, -0.18, { ry: Math.PI / 2, cast: false });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const elev = 0.15 + (i % 4) * 0.42;
    part(ball, G('hhSp', () => new ConeGeometry(0.055, 0.25, 6)), spine, Math.cos(a) * 0.27, Math.sin(elev) * 0.26 + 0.05, Math.sin(a) * 0.27 + 0.06, { rx: Math.sin(a) * 0.9, rz: -Math.cos(a) * 0.9, cast: false });
  }
  // Skewered Pineapple Lump lolly & twig stuck in quills
  part(ball, G('hhTwig', () => new CylinderGeometry(0.014, 0.018, 0.34, 6)), M('#6a482a', { roughness: 0.95 }), -0.18, 0.32, 0.12, { rz: 0.45, rx: 0.3, cast: false });
  part(ball, G('hhPineYel', () => new BoxGeometry(0.12, 0.11, 0.09)), M('#ffe033', { roughness: 0.4 }), 0.18, 0.36, 0.14, { rz: -0.35, cast: false });
  part(ball, G('hhPineChoc', () => new BoxGeometry(0.125, 0.05, 0.095)), M('#3d2110', { roughness: 0.45 }), 0.19, 0.42, 0.14, { rz: -0.35, cast: false });
  const legs = [];
  for (const s of [-1, 1]) {
    const l = pivot(body, s * 0.16, 0.12, -0.04);
    part(l, G('hhPaw', () => new SphereGeometry(0.07, 8, 6)), tan, 0, -0.06, 0);
    legs.push(l);
  }
  const eyes = []; googly(ball, 0.1, 0.05, -0.35, 0.052, eyes);
  root.userData.parts = { body, ball, legs, eyes };
  return root;
}

// ---- Cheeky Alpine Kea (olive parrot, scarlet underwings, tool-belt pouches, windscreen wiper blade & spanner)
export function makeKea() {
  const root = new Group(), body = pivot(root, 0, 0, 0);
  const olive = M('#5a7a32', { roughness: 0.7 }), orange = M('#ff5e1a', { roughness: 0.55 }), dark = M('#22261e', { roughness: 0.6 });
  const canvas = M('#b8a078', { roughness: 0.9 }), steel = M('#c4ccd4', { metalness: 0.85, roughness: 0.25 });
  part(body, G('keaTorso', () => new SphereGeometry(0.26, 14, 10)), olive, 0, 0.5, 0, { sx: 0.9, sy: 0.9, sz: 1.3 });
  part(body, G('keaTail', () => new BoxGeometry(0.16, 0.05, 0.34)), olive, 0, 0.46, 0.36, { rx: 0.15 });
  // Miniature canvas tool-belt pouches
  part(body, G('keaBelt', () => new CylinderGeometry(0.24, 0.24, 0.06, 14)), M('#6a4828', { roughness: 0.85 }), 0, 0.45, 0.02, { sz: 1.25, cast: false });
  part(body, G('keaPouchL', () => new BoxGeometry(0.1, 0.12, 0.12)), canvas, -0.24, 0.44, -0.02, { cast: false });
  part(body, G('keaPouchR', () => new BoxGeometry(0.1, 0.12, 0.12)), canvas, 0.24, 0.44, -0.02, { cast: false });
  const wings = [];
  for (const s of [-1, 1]) {
    const w = pivot(body, s * 0.2, 0.56, -0.02);
    part(w, G('keaWing', () => new BoxGeometry(0.54, 0.05, 0.28)), olive, s * 0.26, 0, 0.02);
    part(w, G('keaUnder', () => new BoxGeometry(0.46, 0.03, 0.22)), orange, s * 0.24, -0.025, 0.03, { cast: false });
    wings.push(w);
  }
  const head = pivot(body, 0, 0.66, -0.24);
  part(head, G('keaHead', () => new SphereGeometry(0.16, 14, 10)), olive, 0, 0, 0);
  part(head, G('keaBeak', () => new ConeGeometry(0.055, 0.2, 8)), dark, 0, -0.04, -0.18, { rx: -Math.PI / 2 - 0.35 });
  // Stolen shiny butter knife clenched in beak
  part(head, G('keaKnifeBlade', () => new BoxGeometry(0.28, 0.045, 0.015)), steel, -0.06, -0.05, -0.22, { rz: 0.14, cast: false });
  part(head, G('keaKnifeHandle', () => new BoxGeometry(0.14, 0.055, 0.028)), M('#e8e4d8', { roughness: 0.4 }), 0.14, -0.03, -0.22, { rz: 0.14, cast: false });
  const legs = [];
  for (const s of [-1, 1]) { const l = pivot(body, s * 0.1, 0.26, 0.04); part(l, G('keaFoot', () => new CylinderGeometry(0.02, 0.02, 0.22, 6)), dark, 0, -0.1, 0); legs.push(l); }
  // Stolen rubber windscreen wiper blade (left claw) + silver spanner (right claw)
  part(legs[0], G('keaWiper', () => new BoxGeometry(0.04, 0.04, 0.58)), M('#1a1c20', { roughness: 0.7 }), -0.04, -0.2, -0.12, { rx: 0.35, ry: 0.25, cast: false });
  part(legs[1], G('keaWrench', () => new BoxGeometry(0.04, 0.03, 0.34)), steel, 0.03, -0.2, -0.08, { ry: -0.3, cast: false });
  part(legs[1], G('keaWrenchJaw', () => new TorusGeometry(0.05, 0.016, 6, 12, Math.PI * 1.4)), steel, 0.07, -0.2, -0.24, { rx: Math.PI / 2, cast: false });
  // Miniature shoulder-mounted guided missile launcher with butter-knife rocket tip
  part(body, G('keaTube', () => new CylinderGeometry(0.085, 0.085, 0.62, 12)), M('#3a4824', { roughness: 0.65 }), 0.25, 0.72, -0.04, { rx: Math.PI / 2 });
  part(body, G('keaTubeCone', () => new CylinderGeometry(0.105, 0.085, 0.1, 12)), M('#ff4b3e', { roughness: 0.45 }), 0.25, 0.72, -0.36, { rx: Math.PI / 2, cast: false });
  part(body, G('keaTubeRear', () => new CylinderGeometry(0.095, 0.075, 0.08, 12)), M('#22261e', { roughness: 0.6 }), 0.25, 0.72, 0.28, { rx: Math.PI / 2, cast: false });
  part(body, G('keaLoadedKnife', () => new BoxGeometry(0.05, 0.02, 0.24)), steel, 0.25, 0.72, -0.44, { cast: false });
  const eyes = []; googly(head, 0.09, 0.05, -0.11, 0.054, eyes);
  root.userData.parts = { body, wings, head, legs, eyes };
  return root;
}

// ---- Weta Broodmother (mahogany armor, floral sunhat, woven flax backpack bursting with baby nymphs)
export function makeWeta(withPack = true) {
  const root = new Group(), body = pivot(root, 0, 0, 0);
  const shell = M('#6e2812', { roughness: 0.26 }), dark = M('#3a1c0a', { roughness: 0.45 }), flax = M('#b8a268', { roughness: 0.9 });
  part(body, G('wtThorax', () => new SphereGeometry(0.32, 14, 10)), shell, 0, 0.42, -0.06, { sx: 0.95, sy: 0.85, sz: 1.2 });
  part(body, G('wtAbdomen', () => new SphereGeometry(0.38, 14, 12)), shell, 0, 0.46, 0.38, { sx: 0.95, sy: 0.9, sz: 1.35 });
  if (withPack) {
    // Woven harakeke flax backpack bursting with baby nymphs + floral sunhat
    part(body, G('wtPack', () => new SphereGeometry(0.32, 12, 10)), flax, 0, 0.78, 0.36, { sx: 0.95, sy: 0.9, sz: 1.05 });
    part(body, G('wtPackRim', () => new TorusGeometry(0.24, 0.04, 8, 16)), M('#98824a', { roughness: 0.9 }), 0, 0.98, 0.3, { rx: Math.PI / 2 - 0.35, cast: false });
    for (let i = 0; i < 4; i++) {
      part(body, G('wtNymphDot', () => new SphereGeometry(0.055, 6, 6)), dark, (i - 1.5) * 0.09, 1.02 + (i % 2) * 0.05, 0.3 + (i % 2) * 0.06, { cast: false });
    }
  }
  const head = pivot(body, 0, 0.42, -0.44);
  part(head, G('wtHead', () => new SphereGeometry(0.2, 12, 10)), dark, 0, 0, 0);
  if (withPack) {
    // Jaunty oversized floral sunhat perched on head
    part(head, G('wtHatBrim', () => new CylinderGeometry(0.36, 0.38, 0.03, 18)), M('#ecd9a6', { roughness: 0.85 }), 0, 0.19, 0.02, { rx: -0.15, cast: false });
    part(head, G('wtHatCrown', () => new CylinderGeometry(0.18, 0.21, 0.14, 14)), M('#e2cc92', { roughness: 0.85 }), 0, 0.25, 0.02, { rx: -0.15, cast: false });
    part(head, G('wtFlower1', () => new SphereGeometry(0.055, 8, 6)), M('#ff66aa', { roughness: 0.5 }), -0.14, 0.24, -0.14, { cast: false });
    part(head, G('wtFlower2', () => new SphereGeometry(0.05, 8, 6)), M('#ffd21f', { roughness: 0.5 }), -0.05, 0.25, -0.17, { cast: false });
    part(head, G('wtFlower3', () => new SphereGeometry(0.045, 8, 6)), M('#5fd0ff', { roughness: 0.5 }), 0.04, 0.24, -0.16, { cast: false });
  }
  const ant = [];
  for (const s of [-1, 1]) {
    const a = pivot(head, s * 0.08, 0.1, -0.12);
    part(a, G('wtAnt', () => new CylinderGeometry(0.01, 0.016, 0.72, 6)), dark, 0, 0.24, -0.22, { rx: -0.9, rz: s * 0.25, cast: false });
    ant.push(a);
  }
  const legs = [];
  for (const s of [-1, 1]) {
    for (const z of [-0.15, 0.08, 0.32]) {
      const l = pivot(body, s * 0.28, 0.34, z);
      part(l, G('wtLeg', () => new CylinderGeometry(0.028, 0.02, 0.44, 6)), dark, s * 0.16, -0.16, 0, { rz: s * 0.55 });
      legs.push(l);
    }
  }
  const eyes = []; googly(head, 0.11, 0.06, -0.14, 0.055, eyes);
  root.userData.parts = { body, head, ant, legs, eyes };
  return root;
}

// ---- Backcountry Red Ute (1982-style red farm ute, badge-free, with Good Keen Bushie driver)
export function makeUteBoss() {
  const root = new Group(), body = pivot(root, 0, 0, 0);
  const red = M('#c62828', { roughness: 0.45 }), darkRed = M('#8e1b1b', { roughness: 0.55 });
  const steel = M('#2b2f36', { metalness: 0.7, roughness: 0.35 }), chrome = M('#cfd6dc', { metalness: 0.88, roughness: 0.22 });
  const glass = M('#8ec8e8', { roughness: 0.15, metalness: 0.25 }), tyre = M('#181a1c', { roughness: 0.85 });
  const glow = M('#fff4b8', { emissive: '#ffdf78', emissiveIntensity: 1.8 });
  const skin = M('#c98a62'), hat = M('#4a3822', { roughness: 0.9 });
  // chassis, bonnet, cab & tray (facing -Z)
  part(body, G('utChassis', () => new BoxGeometry(1.62, 0.34, 3.25)), steel, 0, 0.44, 0);
  part(body, G('utHood', () => new BoxGeometry(1.58, 0.46, 1.08)), red, 0, 0.78, -1.04);
  part(body, G('utGrille', () => new BoxGeometry(1.36, 0.30, 0.08)), steel, 0, 0.74, -1.60);
  part(body, G('utBullbar', () => new BoxGeometry(1.66, 0.14, 0.14)), chrome, 0, 0.56, -1.68);
  for (const s of [-1, 1]) {
    part(body, G('utBarPost', () => new CylinderGeometry(0.035, 0.035, 0.44, 8)), chrome, s * 0.42, 0.72, -1.68);
    part(body, G('utHeadlight', () => new CylinderGeometry(0.11, 0.11, 0.06, 10)), glow, s * 0.54, 0.78, -1.61, { rx: Math.PI / 2 });
  }
  part(body, G('utCab', () => new BoxGeometry(1.54, 0.68, 1.05)), red, 0, 1.24, -0.14);
  part(body, G('utWind', () => new BoxGeometry(1.38, 0.48, 0.06)), glass, 0, 1.28, -0.66, { rx: -0.18 });
  part(body, G('utTray', () => new BoxGeometry(1.64, 0.42, 1.32)), darkRed, 0, 0.82, 1.04);
  part(body, G('utRollbar', () => new CylinderGeometry(0.04, 0.04, 0.7, 8)), steel, -0.7, 1.35, 0.48);
  part(body, G('utRollbar', () => new CylinderGeometry(0.04, 0.04, 0.7, 8)), steel, 0.7, 1.35, 0.48);
  part(body, G('utRollTop', () => new CylinderGeometry(0.04, 0.04, 1.44, 8)), steel, 0, 1.68, 0.48, { rz: Math.PI / 2 });
  // driver silhouette in cab (bushman in felt bush hat)
  part(body, G('utDrvHead', () => new SphereGeometry(0.16, 10, 8)), skin, -0.32, 1.26, -0.22);
  part(body, G('utDrvHat', () => new CylinderGeometry(0.14, 0.16, 0.12, 10)), hat, -0.32, 1.40, -0.22);
  part(body, G('utDrvBrim', () => new CylinderGeometry(0.28, 0.28, 0.025, 12)), hat, -0.32, 1.35, -0.22);
  // spare tyre on tray
  part(body, G('utSpare', () => new CylinderGeometry(0.32, 0.32, 0.22, 12)), tyre, 0, 1.08, 1.25, { rx: 0.4 });
  const wheels = [];
  for (const s of [-1, 1]) {
    for (const z of [-1.02, 1.02]) {
      const w = pivot(body, s * 0.82, 0.34, z);
      part(w, G('utTyre', () => new CylinderGeometry(0.34, 0.34, 0.24, 12)), tyre, 0, 0, 0, { rz: Math.PI / 2 });
      part(w, G('utRim', () => new CylinderGeometry(0.18, 0.18, 0.26, 8)), chrome, 0, 0, 0, { rz: Math.PI / 2 });
      wheels.push(w);
    }
  }
  root.userData.parts = { body, wheels };
  return root;
}

// ---- Sheepdog Pip (black-and-white border collie)
export function makeCollie() {
  const root = new Group(), body = pivot(root, 0, 0, 0);
  const black = M('#1b1d22', { roughness: 0.85 }), white = M('#f4f6f8', { roughness: 0.8 }), nose = M('#111');
  part(body, G('dgTorso', () => new CapsuleGeometry(0.18, 0.42, 6, 10)), black, 0, 0.42, 0.05, { rx: Math.PI / 2 });
  part(body, G('dgChest', () => new SphereGeometry(0.19, 10, 8)), white, 0, 0.44, -0.18, { sy: 1.05, sz: 0.9 });
  const head = pivot(body, 0, 0.60, -0.28);
  part(head, G('dgSkull', () => new SphereGeometry(0.16, 10, 8)), black, 0, 0, 0);
  part(head, G('dgMuzzle', () => new CylinderGeometry(0.06, 0.09, 0.18, 8)), white, 0, -0.04, -0.15, { rx: Math.PI / 2 });
  part(head, G('dgNose', () => new SphereGeometry(0.032, 6, 6)), nose, 0, -0.02, -0.24);
  for (const s of [-1, 1]) {
    part(head, G('dgEar', () => new ConeGeometry(0.06, 0.14, 5)), black, s * 0.11, 0.12, 0.02, { rz: -s * 0.45, rx: 0.25 });
  }
  const tail = pivot(body, 0, 0.46, 0.34);
  part(tail, G('dgTail', () => new CylinderGeometry(0.04, 0.025, 0.36, 8)), black, 0, 0.08, 0.14, { rx: 0.95 });
  part(tail, G('dgTailTip', () => new SphereGeometry(0.035, 6, 6)), white, 0, 0.18, 0.28);
  const legs = [];
  for (const s of [-1, 1]) {
    for (const z of [-0.16, 0.22]) {
      const l = pivot(body, s * 0.12, 0.34, z);
      part(l, G('dgLeg', () => new CylinderGeometry(0.045, 0.035, 0.32, 8)), white, 0, -0.16, 0);
      legs.push(l);
    }
  }
  const eyes = []; googly(head, 0.075, 0.04, -0.12, 0.042, eyes);
  root.userData.parts = { body, head, tail, legs, eyes };
  return root;
}

// ---- The Good Keen Bushie (climbs out of the wrecked red ute to say "Bugger.")
export function makeBushie() {
  const root = new Group();
  const skin = M('#c98a62'), flannel = M('#3e6b3a', { roughness: 0.9 }), jeans = M('#2a3b52', { roughness: 0.88 }), hat = M('#4a3822', { roughness: 0.92 }), boot = M('#221a14');
  for (const s of [-1, 1]) {
    part(root, G('buLeg', () => new CylinderGeometry(0.09, 0.08, 0.72, 10)), jeans, s * 0.13, 0.40, 0);
    part(root, G('buBoot', () => new BoxGeometry(0.16, 0.12, 0.24)), boot, s * 0.13, 0.06, -0.02);
  }
  part(root, G('buTorso', () => new CylinderGeometry(0.24, 0.22, 0.62, 12)), flannel, 0, 1.02, 0);
  for (const s of [-1, 1]) part(root, G('buArm', () => new CylinderGeometry(0.065, 0.055, 0.54, 8)), flannel, s * 0.30, 1.00, 0, { rz: s * 0.18 });
  part(root, G('buHead', () => new SphereGeometry(0.18, 12, 10)), skin, 0, 1.48, 0);
  part(root, G('buHat', () => new CylinderGeometry(0.15, 0.17, 0.13, 12)), hat, 0, 1.65, 0);
  part(root, G('buBrim', () => new CylinderGeometry(0.32, 0.32, 0.03, 14)), hat, 0, 1.59, 0);
  return root;
}

export const ENEMY_MODEL = {
  gull: () => { const r = makeGull(); addLootBeer(r.userData.parts.body, r.userData.parts, 1.25); return trimShadows(bakeEnemyModel(r, 'gull')); },
  magpie: () => { const r = makeMagpie(); addLootBeer(r.userData.parts.body, r.userData.parts, 1.15); return trimShadows(bakeEnemyModel(r, 'magpie')); },
  shaman: () => { const r = makeShaman(); addLootBeer(r.userData.parts.body, r.userData.parts, 1.25); return trimShadows(bakeEnemyModel(r, 'shaman')); },
  possum: () => { const r = makePossum(); addLootBeer(r.userData.parts.body, r.userData.parts, 1.35); return trimShadows(bakeEnemyModel(r, 'possum')); },
  raider: () => { const r = makeRaider(); addLootBeer(r.userData.parts.body, r.userData.parts, 1.75); return trimShadows(bakeEnemyModel(r, 'raider')); },
  mower: () => { const r = makeMower(); addLootBeer(r.userData.parts.body, r.userData.parts, 1.85); return trimShadows(bakeEnemyModel(r, 'mower')); },
  pukeko: () => { const r = makePukeko(); addLootBeer(r.userData.parts.body, r.userData.parts, 1.2); return trimShadows(bakeEnemyModel(r, 'pukeko')); },
  hedgehog: () => { const r = makeHedgehog(); addLootBeer(r.userData.parts.body, r.userData.parts, 0.9); return trimShadows(bakeEnemyModel(r, 'hedgehog')); },
  kea: () => { const r = makeKea(); addLootBeer(r.userData.parts.body, r.userData.parts, 1.05); return trimShadows(bakeEnemyModel(r, 'kea')); },
  weta: () => { const r = makeWeta(); addLootBeer(r.userData.parts.body, r.userData.parts, 1.2); return trimShadows(bakeEnemyModel(r, 'weta')); },
  wetaling: () => { const r = makeWeta(false); r.scale.setScalar(0.45); addLootBeer(r.userData.parts.body, r.userData.parts, 0.9); return trimShadows(bakeEnemyModel(r, 'wetaling')); },
  boss: () => { const r = makeBoss(); addLootBeer(r.userData.parts.body, r.userData.parts, 2.3); return trimShadows(bakeEnemyModel(r, 'boss')); },
  ute: () => { const r = makeUteBoss(); addLootBeer(r.userData.parts.body, r.userData.parts, 1.9); return trimShadows(bakeEnemyModel(r, 'ute')); },
  collie: () => { const r = makeCollie(); addLootBeer(r.userData.parts.body, r.userData.parts, 1.0); return trimShadows(bakeEnemyModel(r, 'collie')); },
};

// health bar (billboarded by the view)
export function makeHealthBar(width = 0.9) {
  const g = new Group();
  const bg = new Mesh(G('hbbg', () => new PlaneGeometry(1, 0.11)), new MeshBasicMaterial({ color: '#1b1b1b', transparent: true, opacity: 0.75, depthWrite: false }));
  const fg = new Mesh(G('hbfg', () => { const p = new PlaneGeometry(1, 0.07); p.translate(0.5, 0, 0.001); return p; }), new MeshBasicMaterial({ color: '#5cff5c', depthWrite: false, transparent: true }));
  fg.position.x = -0.5;
  g.add(bg, fg); g.scale.set(width, 1, 1);
  g.renderOrder = 10; bg.renderOrder = 10; fg.renderOrder = 11;
  g.userData.fg = fg;
  return g;
}

// ------------------------------------------------------------------ traps
function jandalShape() {
  // anatomical Kiwi jandal footprint (wider rounded toe box, sculpted arch, tapered heel)
  const s = new Shape();
  s.moveTo(0, -0.78);
  s.bezierCurveTo(0.34, -0.78, 0.36, -0.45, 0.31, -0.1);
  s.bezierCurveTo(0.28, 0.15, 0.44, 0.52, 0.32, 0.74);
  s.bezierCurveTo(0.18, 0.88, -0.14, 0.90, -0.28, 0.72);
  s.bezierCurveTo(-0.44, 0.50, -0.34, 0.12, -0.34, -0.15);
  s.bezierCurveTo(-0.36, -0.48, -0.34, -0.78, 0, -0.78);
  return s;
}

function buildJandalMesh() {
  const j = new Group();
  const blue = M('#1b58d6', { roughness: 0.55 });
  const white = M('#f4f7fb', { roughness: 0.7 });
  const strapMat = M('#ffffff', { roughness: 0.45 });
  const sole = new Mesh(G('jsole', () => new ExtrudeGeometry(jandalShape(), { depth: 0.08, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 })), blue);
  const top = new Mesh(G('jsoleTop', () => new ExtrudeGeometry(jandalShape(), { depth: 0.03, bevelEnabled: false })), white);
  top.position.z = 0.08; top.scale.set(0.94, 0.94, 1);
  // heel stripe + underside tread ribs
  const badge = new Mesh(G('jbadge', () => new BoxGeometry(0.36, 0.16, 0.015)), M('#ff3b2f', { roughness: 0.5 }));
  badge.position.set(0, -0.48, 0.115);
  j.add(sole, top, badge);
  for (let i = 0; i < 4; i++) {
    const rib = new Mesh(G('jrib', () => new BoxGeometry(0.46, 0.05, 0.02)), M('#0f2d73', { roughness: 0.8 }));
    rib.position.set(0, -0.45 + i * 0.32, -0.02);
    j.add(rib);
  }
  // classic 3-point Y-shaped thong strap + toe post + side plugs
  const strapL = new Mesh(G('jstrapL', () => new TubeGeometry(new CatmullRomCurve3([
    new Vector3(0.03, 0.42, 0.12), new Vector3(-0.08, 0.34, 0.30), new Vector3(-0.24, 0.16, 0.25), new Vector3(-0.31, -0.04, 0.10),
  ]), 14, 0.042, 7, false)), strapMat);
  const strapR = new Mesh(G('jstrapR', () => new TubeGeometry(new CatmullRomCurve3([
    new Vector3(0.03, 0.42, 0.12), new Vector3(0.14, 0.32, 0.29), new Vector3(0.28, 0.14, 0.24), new Vector3(0.31, -0.08, 0.10),
  ]), 14, 0.042, 7, false)), strapMat);
  const post = new Mesh(G('jpost', () => new CylinderGeometry(0.035, 0.04, 0.14, 8)), strapMat);
  post.rotation.x = Math.PI / 2; post.position.set(0.03, 0.42, 0.14);
  j.add(strapL, strapR, post);
  for (const [px, py] of [[0.03, 0.42], [-0.31, -0.04], [0.31, -0.08]]) {
    const plug = new Mesh(G('jplug', () => new CylinderGeometry(0.055, 0.055, 0.03, 8)), blue);
    plug.rotation.x = Math.PI / 2; plug.position.set(px, py, 0.105);
    j.add(plug);
  }
  return j;
}

export function makeTrap(type) {
  const root = new Group(), P = {};
  if (type === 'wet') {
    part(root, G('wdeck', () => new BoxGeometry(1.96, 0.04, 1.96)), M('#8a6a48', { roughness: 0.25 }), 0, 0.02, 0, { cast: false });
    part(root, G('wpuddle', () => new CircleGeometry(0.88, 24)), M('#5ad1ff', { roughness: 0.02, metalness: 0.1, transparent: true, opacity: 0.55, emissive: '#1e6f9a', emissiveIntensity: 0.45 }), 0, 0.05, 0, { rx: -Math.PI / 2, cast: false, sx: 1.05 });
    const arrows = pivot(root, 0, 0.07, 0);
    for (const x of [-0.52, 0, 0.52]) part(arrows, G('warrow', () => { const c = new ConeGeometry(0.25, 0.44, 3); c.rotateZ(-Math.PI / 2); c.scale(1, 1, 0.06); c.rotateX(Math.PI / 2); return c; }), M('#ffffff', { emissive: '#9ff2ff', emissiveIntensity: 0.9, transparent: true, opacity: 0.92 }), x, 0, 0, { cast: false });
    const sign = pivot(root, 0.72, 0, 0.72);
    const signMat = new MeshStandardMaterial({ map: TEX.sign(['CAUTION', 'WET', 'DECK'], '#ffd21f', '#111'), roughness: 0.6 });
    part(sign, G('wsign', () => new PlaneGeometry(0.4, 0.6)), signMat, 0, 0.3, 0.1, { rx: -0.28 });
    part(sign, G('wsign', () => new PlaneGeometry(0.4, 0.6)), signMat, 0, 0.3, -0.1, { rx: -0.28, ry: Math.PI });
    P.arrows = arrows;
  } else if (type === 'marmite') {
    const goo = new MeshPhysicalMaterial({ color: '#180902', roughness: 0.03, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04 });
    // glossy organic Marmite pool + sticky puddles
    part(root, G('mpool', () => new CylinderGeometry(0.96, 1.02, 0.06, 24)), goo, 0, 0.03, 0, { cast: false, sz: 0.92 });
    const blobs = [];
    for (let i = 0; i < 8; i++) {
      const b = part(root, G('mblob', () => new SphereGeometry(0.18 + (i % 3) * 0.06, 14, 10)), goo, Math.cos(i * 0.8) * 0.58, 0.06, Math.sin(i * 0.8) * 0.58, { sy: 0.32, cast: false });
      blobs.push(b);
    }
    // tipped-over iconic Marmite jar pouring glossy goo into the pool
    const jar = pivot(root, 0.74, 0.14, -0.74);
    jar.rotation.set(0.35, -0.7, 1.25);
    part(jar, G('mjar', () => new CylinderGeometry(0.18, 0.21, 0.42, 14)), M('#1a0a02', { roughness: 0.1, clearcoat: 0.8 }), 0, 0, 0);
    part(jar, G('mlbl', () => new CylinderGeometry(0.215, 0.215, 0.18, 14, 1, true)), new MeshStandardMaterial({ map: TEX.sign(['MARMITE'], '#f2c21a', '#b81d18'), roughness: 0.4 }), 0, 0, 0, { cast: false });
    part(root, G('mlid', () => new CylinderGeometry(0.17, 0.17, 0.08, 12)), M('#ffcf1a', { roughness: 0.35 }), 0.88, 0.04, -0.42);
    part(root, G('mooze', () => new CylinderGeometry(0.08, 0.18, 0.34, 10)), goo, 0.54, 0.09, -0.54, { rz: 0.65, ry: -0.7, cast: false });
    P.blobs = blobs;
  } else if (type === 'sizzle') {
    part(root, G('sbase', () => new BoxGeometry(1.9, 0.18, 1.9)), M('#2a2a2a', { metalness: 0.6, roughness: 0.5 }), 0, 0.09, 0, { cast: false });
    const glow = part(root, G('sglow', () => new PlaneGeometry(1.7, 1.7)), new MeshBasicMaterial({ color: '#ff5a1a', transparent: true, opacity: 0.25 }), 0, 0.185, 0, { rx: -Math.PI / 2, cast: false });
    for (let i = 0; i < 9; i++) part(root, G('sbar', () => new BoxGeometry(0.04, 0.04, 1.8)), M('#777', { metalness: 0.8, roughness: 0.3 }), -0.8 + i * 0.2, 0.21, 0, { cast: false });
    for (let i = 0; i < 5; i++) part(root, G('ssnag', () => new CapsuleGeometry(0.06, 0.45, 4, 8)), M('#8a3d1a', { roughness: 0.4 }), -0.6 + i * 0.3, 0.27, (i % 2) * 0.4 - 0.2, { rx: Math.PI / 2 });
    part(root, G('sbread', () => new BoxGeometry(0.3, 0.05, 0.3)), M('#f2d6a0'), 0.65, 0.25, 0.6, { ry: 0.3 });
    part(root, G('ssauce', () => new CylinderGeometry(0.06, 0.07, 0.3, 8)), M('#d81f1f', { roughness: 0.3 }), -0.75, 0.33, 0.7);
    P.glow = glow;
  } else if (type === 'jandal') {
    // root sits on the wall face; local -Z points out of the wall (view orients it)
    part(root, G('jplate', () => new BoxGeometry(1.6, 1.4, 0.08)), M('#6d5a48', { roughness: 0.8 }), 0, 0, -0.04);
    for (let i = 0; i < 4; i++) part(root, G('jspring', () => new TorusGeometry(0.16, 0.025, 6, 12)), M('#c8c8c8', { metalness: 0.9, roughness: 0.25 }), 0, 0, -0.12 - i * 0.07);
    const arm = pivot(root, 0, -0.6, -0.12); // hinge at the bottom
    part(arm, G('jpaddle', () => new BoxGeometry(0.9, 1.5, 0.06)), M('#8a6a48', { roughness: 0.8 }), 0, 0.7, -0.18);
    const loaded = pivot(arm, 0, 0, 0);
    const jmesh = buildJandalMesh();
    jmesh.position.set(0, 0.65, -0.23);
    jmesh.rotation.y = Math.PI; // sole against paddle, straps facing outward
    loaded.add(jmesh);
    P.arm = arm; P.loaded = loaded;
  } else if (type === 'gate') {
    // root at the roof underside; the gate hangs in "drop" child
    const steel = M('#c9d2d8', { metalness: 0.85, roughness: 0.3 });
    part(root, G('gbr', () => new BoxGeometry(1.9, 0.08, 0.2)), M('#555'), 0, -0.04, 0);
    const drop = pivot(root, 0, -0.25, 0);
    for (const z of [-0.85, 0.85]) part(drop, G('grail', () => new CylinderGeometry(0.04, 0.04, 1.9, 8)), steel, 0, 0, z, { rz: Math.PI / 2 });
    for (const x of [-0.92, 0.92]) part(drop, G('gstile', () => new CylinderGeometry(0.045, 0.045, 1.75, 8)), steel, x, 0, 0, { rx: Math.PI / 2 });
    for (let i = 1; i < 5; i++) part(drop, G('gbar', () => new CylinderGeometry(0.025, 0.025, 1.85, 6)), steel, 0, 0, -0.85 + i * 0.34, { rz: Math.PI / 2 });
    part(drop, G('gdiag', () => new CylinderGeometry(0.03, 0.03, 2.5, 6)), steel, 0, 0, 0, { rz: Math.PI / 2, ry: 0.75 });
    part(drop, G('gweight', () => new BoxGeometry(0.5, 0.3, 0.5)), M('#3a3a3a', { metalness: 0.4 }), 0, 0.1, 0);
    const wires = [];
    for (const [x, z] of [[-0.9, -0.85], [0.9, -0.85], [-0.9, 0.85], [0.9, 0.85]]) {
      const w = part(root, G('gwire', () => { const c = new CylinderGeometry(0.008, 0.008, 1, 4); c.translate(0, -0.5, 0); return c; }), M('#9a9a9a', { metalness: 0.8 }), x, 0, z, { cast: false });
      wires.push(w);
    }
    P.drop = drop; P.wires = wires;
  } else if (type === 'catapult') {
    // a chilly bin lid on a sprung hinge: P.lid pivots on its back edge (local +X is the launch direction)
    part(root, G('cbase', () => new BoxGeometry(1.9, 0.12, 1.9)), M('#3a3f45', { metalness: 0.5, roughness: 0.5 }), 0, 0.06, 0, { cast: false });
    const hinge = pivot(root, -0.9, 0.14, 0);
    const lid = pivot(hinge, 0, 0, 0);
    part(lid, G('clid', () => new BoxGeometry(1.8, 0.14, 1.75)), M('#f4f4f2', { roughness: 0.35 }), 0.9, 0.07, 0);
    part(lid, G('cbin', () => new BoxGeometry(1.7, 0.18, 1.65)), M('#2a7fd4', { roughness: 0.4 }), 0.9, -0.06, 0);
    part(lid, G('chandle', () => new BoxGeometry(0.5, 0.06, 0.12)), M('#ffffff'), 0.9, 0.17, 0);
    for (let i = 0; i < 3; i++) part(root, G('cspring', () => new TorusGeometry(0.22, 0.03, 6, 14)), M('#c8c8c8', { metalness: 0.9, roughness: 0.25 }), 0.2, 0.08 + i * 0.03, 0, { rx: Math.PI / 2, cast: false });
    const arrows = pivot(root, 0, 0.36, 0); // launch direction marker (same 3-chevron style as Wet Decking)
    for (const x of [-0.52, 0, 0.52]) part(arrows, G('warrow', () => { const c = new ConeGeometry(0.25, 0.44, 3); c.rotateZ(-Math.PI / 2); c.scale(1, 1, 0.06); c.rotateX(Math.PI / 2); return c; }), M('#ffd21f', { emissive: '#ffb000', emissiveIntensity: 0.85, transparent: true, opacity: 0.92 }), x, 0, 0, { cast: false });
    P.hinge = hinge; P.lid = lid; P.arrows = arrows;
  } else if (type === 'zapper') {
    // hot-wired No. 8 wire fence on the wall; local -Z points away from the wall
    part(root, G('zplate', () => new BoxGeometry(1.8, 1.2, 0.06)), M('#6d5a48', { roughness: 0.9 }), 0, 0, -0.03);
    const wireMat = new MeshStandardMaterial({ color: '#c9d0d4', metalness: 0.9, roughness: 0.3, emissive: '#66ccff', emissiveIntensity: 0 });
    for (const x of [-0.8, 0.8]) for (const y of [-0.45, 0, 0.45]) part(root, G('zins', () => new CylinderGeometry(0.04, 0.05, 0.14, 8)), M('#f6f0e0', { roughness: 0.3 }), x, y, -0.1, { rx: Math.PI / 2 });
    for (const y of [-0.45, 0, 0.45]) part(root, G('zwire', () => new CylinderGeometry(0.012, 0.012, 1.75, 5)), wireMat, 0, y, -0.17, { rz: Math.PI / 2, cast: false });
    part(root, G('zbox', () => new BoxGeometry(0.32, 0.4, 0.16)), M('#e8c21a', { roughness: 0.5 }), 0.62, 0.65, -0.1);
    part(root, G('zsign', () => new PlaneGeometry(0.5, 0.32)), new MeshStandardMaterial({ map: TEX.sign(['ELECTRIC', 'FENCE'], '#ffd21f', '#111'), roughness: 0.6 }), -0.4, 0.68, -0.07, { ry: Math.PI, cast: false });
    P.wireMat = wireMat;
  } else if (type === 'stomper') {
    // piston-driven giant gumboot under the roof; P.drop is lowered by the view
    part(root, G('sbr', () => new BoxGeometry(0.9, 0.12, 0.9)), M('#555b60', { metalness: 0.7, roughness: 0.4 }), 0, -0.06, 0);
    const drop = pivot(root, 0, -0.3, 0);
    const piston = part(root, G('spist', () => { const c = new CylinderGeometry(0.09, 0.09, 1, 10); c.translate(0, -0.5, 0); return c; }), M('#c9d2d8', { metalness: 0.9, roughness: 0.2 }), 0, -0.1, 0);
    const rub = M('#141414', { roughness: 0.35 });
    part(drop, G('sshaft', () => new CylinderGeometry(0.42, 0.46, 1.1, 18)), rub, 0, 0.0, 0);
    part(drop, G('sfoot', () => new BoxGeometry(0.95, 0.4, 1.5)), rub, 0, -0.6, -0.3);
    part(drop, G('stoe', () => new SphereGeometry(0.48, 20, 14)), rub, 0, -0.62, -0.95, { sy: 0.45 });
    part(drop, G('ssole', () => new BoxGeometry(1.0, 0.1, 1.95)), M('#3a2a1a', { roughness: 0.9 }), 0, -0.84, -0.48);
    part(drop, G('sband', () => new CylinderGeometry(0.47, 0.47, 0.08, 18)), M('#d8302a'), 0, 0.5, 0, { cast: false });
    P.drop = drop; P.piston = piston;
  } else if (type === 'barricade') {
    const body = pivot(root, 0, 0, 0);
    const wood = M('#b8864c', { roughness: 0.9 }), darkWood = M('#865b2d', { roughness: 0.92 }), wire = M('#aab4bc', { metalness: 0.85, roughness: 0.35 });
    for (const x of [-0.72, 0, 0.72]) part(body, G('bcPost', () => new BoxGeometry(0.18, 1.35, 0.22)), darkWood, x, 0.675, 0);
    for (const y of [0.22, 0.62, 1.02]) part(body, G('bcSlat', () => new BoxGeometry(1.88, 0.22, 0.14)), wood, 0, y, -0.14);
    for (const y of [0.32, 0.82]) part(body, G('bcSlatB', () => new BoxGeometry(1.88, 0.2, 0.12)), wood, 0, y, 0.14);
    part(body, G('bcBrace', () => new BoxGeometry(2.05, 0.14, 0.1)), darkWood, 0, 0.68, -0.2, { rz: 0.55 });
    for (const y of [0.44, 0.92]) part(body, G('bcWire', () => new CylinderGeometry(0.014, 0.014, 1.9, 6)), wire, 0, y, -0.22, { rz: Math.PI / 2, cast: false });
    P.body = body;
  } else if (type === 'hoist') {
    const steel = M('#a8b4bc', { metalness: 0.85, roughness: 0.3 }), base = M('#444a50', { roughness: 0.8 });
    part(root, G('hhBase', () => new CylinderGeometry(0.55, 0.65, 0.14, 14)), base, 0, 0.07, 0);
    part(root, G('hhPole', () => new CylinderGeometry(0.06, 0.08, 1.9, 10)), steel, 0, 0.98, 0);
    const head = pivot(root, 0, 1.9, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      const arm = pivot(head, 0, 0, 0); arm.rotation.y = a;
      part(arm, G('hhArm', () => new CylinderGeometry(0.025, 0.025, 0.95, 6)), steel, 0, 0.14, -0.45, { rx: 1.25, cast: false });
      part(arm, G('hhSock', () => new BoxGeometry(0.12, 0.24, 0.04)), M(['#ff4466', '#ffd21f', '#3b7bff', '#8ac926'][i], { roughness: 0.7 }), 0, 0.04, -0.72, { cast: false });
    }
    part(head, G('hhCap', () => new ConeGeometry(0.18, 0.22, 10)), M('#8ac926', { roughness: 0.4, emissive: '#1e3a06', emissiveIntensity: 0.4 }), 0, 0.32, 0, { cast: false });
    P.head = head;
  } else if (type === 'laserkiwi') {
    const post = M('#6b4a2a', { roughness: 0.88 }), kiwiBrown = M('#5a3e28', { roughness: 0.9 }), beak = M('#d8c49a', { roughness: 0.6 });
    const laserGreen = M('#24ff7a', { emissive: '#24ff7a', emissiveIntensity: 2.4, roughness: 0.2 });
    part(root, G('lkBase', () => new CylinderGeometry(0.5, 0.6, 0.14, 12)), M('#3d4248', { roughness: 0.8 }), 0, 0.07, 0);
    part(root, G('lkPost', () => new CylinderGeometry(0.11, 0.14, 1.45, 10)), post, 0, 0.76, 0);
    const head = pivot(root, 0, 1.52, 0);
    part(head, G('lkBody', () => new SphereGeometry(0.32, 14, 10)), kiwiBrown, 0, 0.18, 0.04, { sy: 1.1, sz: 1.25 });
    part(head, G('lkHead', () => new SphereGeometry(0.2, 12, 10)), kiwiBrown, 0, 0.36, -0.2, { cast: false });
    part(head, G('lkBeak', () => new ConeGeometry(0.045, 0.42, 8)), beak, 0, 0.32, -0.52, { rx: -Math.PI / 2, cast: false });
    part(head, G('lkGoggle', () => new BoxGeometry(0.28, 0.09, 0.12)), laserGreen, 0, 0.41, -0.32, { cast: false });
    P.head = head;
  }
  // Tier 2 / Tier 3 upgrade pips
  const tiers = [];
  const tierY = type === 'jandal' || type === 'zapper' ? 0.75 : type === 'gate' || type === 'stomper' ? -0.18 : type === 'barricade' ? 1.42 : 0.22;
  const tierZ = type === 'jandal' || type === 'zapper' ? -0.15 : 0.78;
  for (let i = 0; i < 2; i++) {
    const pip = part(root, G('tpip', () => new BoxGeometry(0.16, 0.16, 0.16)), M('#ffd21f', { emissive: '#ffaa00', emissiveIntensity: 1.4, roughness: 0.2 }), (i - 0.5) * 0.26, tierY, tierZ, { ry: 0.78, cast: false });
    pip.visible = false;
    tiers.push(pip);
  }
  P.tiers = tiers;
  // "disabled" pine-cone sludge marker + "STOP WORK / NON-COMPLIANT" Council Audit sticker
  const gum = part(root, G('gum', () => new SphereGeometry(0.25, 20, 14)), M('#5a3a1a', { roughness: 1 }), 0, type === 'jandal' || type === 'zapper' ? 0 : type === 'gate' || type === 'stomper' ? -0.4 : 0.3, type === 'jandal' || type === 'zapper' ? -0.3 : 0, { cast: false });
  gum.visible = false; P.gum = gum;
  const sticker = part(root, G('stopSticker', () => new BoxGeometry(0.86, 0.54, 0.06)), TM('stopLbl', () => new MeshStandardMaterial({ map: TEX.sign(['STOP WORK', 'NON-COMPLIANT'], '#d82020', '#ffffff'), emissive: '#660808', emissiveIntensity: 0.8, roughness: 0.4 })), 0, type === 'jandal' || type === 'zapper' ? 0.25 : type === 'gate' || type === 'stomper' ? -0.35 : 0.55, type === 'jandal' || type === 'zapper' ? -0.32 : 0, { rz: -0.12, cast: false });
  sticker.visible = false; P.sticker = sticker;
  root.userData.parts = P;
  root.userData.type = type;
  return root;
}

// the projectile the Flying Jandal trap launches
export function makeFlyingJandal() {
  const g = new Group();
  const inner = buildJandalMesh();
  inner.rotation.x = -Math.PI / 2; // lie flat, sole down, Y-strap up
  g.add(inner);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// translucent ghost (green = valid, red = invalid) + high-contrast animated rotation indicator
const ghostOk = new MeshBasicMaterial({ color: '#4dff7a', transparent: true, opacity: 0.42, depthWrite: false });
const ghostBad = new MeshBasicMaterial({ color: '#ff3b3b', transparent: true, opacity: 0.42, depthWrite: false });
const ghostDirOk = new MeshBasicMaterial({ color: '#ffd21f', transparent: true, opacity: 0.95, depthWrite: false, side: DoubleSide });
const ghostDirBad = new MeshBasicMaterial({ color: '#ff6b5a', transparent: true, opacity: 0.85, depthWrite: false, side: DoubleSide });
export function makeGhost(type) {
  const g = makeTrap(type);
  g.traverse((o) => { if (o.isMesh) { o.material = ghostOk; o.castShadow = false; o.renderOrder = 5; } });
  g.userData.parts.gum.visible = false;
  const pad = new Mesh(G('ghostPad', () => new PlaneGeometry(2, 2)), ghostOk);
  pad.rotation.x = -Math.PI / 2; pad.position.y = 0.03;
  if (type === 'wet' || type === 'marmite' || type === 'sizzle' || type === 'catapult' || type === 'barricade') g.add(pad);

  let dirGroup = null, dirRing = null;
  if (type === 'wet' || type === 'catapult' || type === 'jandal') {
    dirGroup = new Group();
    for (let i = 0; i < 3; i++) {
      const ch = new Mesh(G('gchev', () => {
        const c = new ConeGeometry(0.28, 0.52, 3);
        c.rotateZ(-Math.PI / 2); c.scale(1, 1, 0.08); c.rotateX(Math.PI / 2);
        return c;
      }), ghostDirOk);
      ch.position.x = (i - 1) * 0.55;
      ch.renderOrder = 6;
      ch.userData.isDir = true;
      dirGroup.add(ch);
    }
    if (type === 'catapult') {
      dirRing = new Mesh(G('glandring', () => { const c = new TorusGeometry(0.75, 0.08, 6, 24); c.rotateX(Math.PI / 2); return c; }), ghostDirOk);
      dirRing.position.set(5.4, 0.08, 0);
      dirRing.renderOrder = 6;
      dirRing.userData.isDir = true;
      g.add(dirRing);
    }
    if (type === 'jandal') {
      // jandal's dirGroup is oriented in view.js along (q.nx, q.nz)
      dirGroup.position.set(0, -0.35, -0.5);
    } else {
      dirGroup.position.set(0, 0.35, 0);
    }
    g.add(dirGroup);
    g.userData.dirGroup = dirGroup;
    g.userData.dirRing = dirRing;
  }

  g.userData.setOk = (ok) => g.traverse((o) => {
    if (o.isMesh) o.material = o.userData.isDir ? (ok ? ghostDirOk : ghostDirBad) : (ok ? ghostOk : ghostBad);
  });
  return g;
}
