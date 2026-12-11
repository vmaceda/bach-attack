// View: mirrors sim.state into three.js objects every frame, runs the third-person camera rig (sphere-swept so walls
// and beams push it in), and turns sim events into particles, sounds and HUD pops. Never mutates the sim.
import { Vector3, Quaternion, Matrix4, Euler, Color, InstancedMesh, MeshStandardMaterial, Mesh, PlaneGeometry, BoxGeometry, CylinderGeometry, RingGeometry, MeshBasicMaterial, Group, ConeGeometry, CircleGeometry, SphereGeometry, BufferGeometry, Float32BufferAttribute, Line, LineBasicMaterial, AdditiveBlending, DoubleSide } from 'three';
import { makePlayer, ENEMY_MODEL, makeHealthBar, makeTrap, makeGhost, makeFlyingJandal, applyOutfit, makeUteBoss, makeBushie } from './models.js';
import { CAMERA, PLAYER, ENEMIES, TRAPS, TRAP_BY_ID, AFFIXES } from '../contracts.js';
import { sweepSphere, heightAt } from '../sim/world.js';
import { TEX } from './textures.js';

const D2R = Math.PI / 180;
const KILL_FX = {
  gull: { color: ['#ffffff', '#e8eaec', '#a9b1b8'], n: 26, speed: 5, size: 0.22, gravity: 2.5, drag: 2.5 },
  magpie: { color: ['#15171c', '#f4f6f8', '#99a2aa'], n: 28, speed: 5.5, size: 0.22, gravity: 2.8, drag: 2.5 },
  shaman: { color: ['#1fc864', '#38ff8c', '#cbb382', '#1b2226'], n: 36, speed: 6.5, size: 0.25, gravity: 4, drag: 2.2 },
  possum: { color: ['#6b5a4a', '#a8988a', '#3d3128'], n: 26, speed: 5, size: 0.24, gravity: 6 },
  raider: { color: ['#f2c249', '#8a4a1a', '#4dff7a', '#cfd4da', '#ffd21f'], n: 45, speed: 8.5, size: 0.28, gravity: 9 },
  mower: { color: ['#d8302a', '#333333', '#ffb43a', '#777777'], n: 50, speed: 8, size: 0.32, gravity: 9 },
  pukeko: { color: ['#1b4fd8', '#181a20', '#e62e25'], n: 28, speed: 6, size: 0.24, gravity: 3 },
  hedgehog: { color: ['#5a3e28', '#d4b48a', '#221812'], n: 26, speed: 5.5, size: 0.22, gravity: 6 },
  kea: { color: ['#5a7a32', '#ff5e1a', '#ffd21f'], n: 30, speed: 6, size: 0.24, gravity: 3 },
  weta: { color: ['#7a3e16', '#c8e060', '#3a1c0a'], n: 36, speed: 6.5, size: 0.26, gravity: 7 },
  wetaling: { color: ['#7a3e16', '#c8e060'], n: 14, speed: 4.5, size: 0.16, gravity: 6 },
  boss: { color: ['#ff6a14', '#4c545e', '#ffd21f', '#ffffff'], n: 75, speed: 10, size: 0.38, gravity: 8 },
  ute: { color: ['#c62828', '#ff6a14', '#333333', '#ffd21f'], n: 65, speed: 10, size: 0.36, gravity: 8 },
  collie: { color: ['#1b1d22', '#f4f6f8', '#ffd21f'], n: 24, speed: 5.5, size: 0.22, gravity: 4 },
};
const DIE_SFX = { gull: 'gullDie', magpie: 'gullDie', shaman: 'shamanBreak', possum: 'possumDie', raider: 'raiderBoom', mower: 'mowerDie', pukeko: 'gullDie', hedgehog: 'possumDie', kea: 'gullDie', weta: 'shamanBreak', wetaling: 'possumDie', boss: 'mowerDie', ute: 'mowerDie', collie: 'possumDie' };

export function createView({ scene, camera, fx, audio, hud, onFridgeSteal }) {
  const player = makePlayer();
  scene.add(player);
  const shadGeo = new CircleGeometry(0.5, 14);
  const shadMat = new MeshBasicMaterial({ color: '#09100a', transparent: true, opacity: 0.36, depthWrite: false });
  const makeShadow = (r) => { const m = new Mesh(shadGeo, shadMat); m.rotation.x = -Math.PI / 2; m.scale.setScalar(r * 2); m.visible = false; scene.add(m); return m; };
  const playerShad = makeShadow(0.52);
  const PP = player.userData.parts;
  const freezeMat = new MeshStandardMaterial({
    color: '#6ef7ff', emissive: '#18d8a8', emissiveIntensity: 0.75, roughness: 0.12, metalness: 0.15,
    transparent: true, opacity: 0.44, depthWrite: false,
  });
  const freezeBlock = new Group();
  const freezeCore = new Mesh(new CylinderGeometry(0.68, 0.78, 2.15, 6), freezeMat);
  freezeCore.position.y = 1.08;
  const shard1 = new Mesh(new ConeGeometry(0.28, 0.9, 5), freezeMat);
  shard1.position.set(0.45, 1.55, 0.25); shard1.rotation.set(0.35, 0.2, -0.4);
  const shard2 = new Mesh(new ConeGeometry(0.24, 0.8, 5), freezeMat);
  shard2.position.set(-0.42, 1.35, -0.22); shard2.rotation.set(-0.3, -0.3, 0.45);
  freezeBlock.add(freezeCore, shard1, shard2);
  freezeBlock.renderOrder = 10;
  freezeBlock.visible = false;
  player.add(freezeBlock);

  // ---- Bazza death ghost (rises, fades & evaporates while asking about the chips)
  const ghostMat = new MeshStandardMaterial({
    color: '#c8f9ff', emissive: '#6ef7ff', emissiveIntensity: 0.65, roughness: 0.25,
    transparent: true, opacity: 0.82, depthWrite: false,
  });
  const ghostCapMat = new MeshStandardMaterial({
    color: '#8be8ff', emissive: '#3fd0ff', emissiveIntensity: 0.45, roughness: 0.4,
    transparent: true, opacity: 0.85, depthWrite: false,
  });
  const ghostEyeMat = new MeshBasicMaterial({ color: '#0c2430', transparent: true, opacity: 0.9, depthWrite: false });
  const bazzaGhost = new Group();
  const gBody = new Mesh(new CylinderGeometry(0.28, 0.46, 1.05, 14), ghostMat);
  gBody.position.y = 0.85;
  const gTail = new Mesh(new ConeGeometry(0.45, 0.55, 14), ghostMat);
  gTail.position.y = 0.08; gTail.rotation.x = Math.PI;
  const gHead = new Mesh(new SphereGeometry(0.29, 14, 12), ghostMat);
  gHead.position.y = 1.48;
  const gCap = new Mesh(new CylinderGeometry(0.24, 0.26, 0.16, 14), ghostCapMat);
  gCap.position.y = 1.72;
  const gBrim = new Mesh(new CylinderGeometry(0.38, 0.40, 0.03, 14), ghostCapMat);
  gBrim.position.set(0, 1.65, -0.05);
  for (const s of [-1, 1]) {
    const gArm = new Mesh(new CylinderGeometry(0.07, 0.05, 0.52, 8), ghostMat);
    gArm.position.set(s * 0.36, 1.02, -0.08); gArm.rotation.z = s * 0.55; gArm.rotation.x = -0.35;
    const gEye = new Mesh(new SphereGeometry(0.045, 8, 8), ghostEyeMat);
    gEye.position.set(s * 0.1, 1.5, -0.26);
    bazzaGhost.add(gArm, gEye);
  }
  bazzaGhost.add(gBody, gTail, gHead, gCap, gBrim);
  bazzaGhost.visible = false;
  scene.add(bazzaGhost);
  let ghostActive = false, ghostT = 0, ghostBaseY = 0, ghostYaw = 0;

  // ---- Pooled enemy ghost souls (evaporate slowly when hit by Ghost Chips)
  const MAX_ENEMY_GHOSTS = 24;
  const egBodyGeo = new CylinderGeometry(0.24, 0.40, 0.9, 10);
  const egTailGeo = new ConeGeometry(0.39, 0.48, 10);
  const egHeadGeo = new SphereGeometry(0.25, 10, 8);
  const egEyeGeo = new SphereGeometry(0.04, 6, 6);
  const enemyGhostPool = [];
  for (let i = 0; i < MAX_ENEMY_GHOSTS; i++) {
    const mat = new MeshStandardMaterial({
      color: '#9cf6ff', emissive: '#3fd0ff', emissiveIntensity: 0.85, roughness: 0.25,
      transparent: true, opacity: 0.82, depthWrite: false,
    });
    const eyeMat = new MeshBasicMaterial({ color: '#0a2230', transparent: true, opacity: 0.9, depthWrite: false });
    const g = new Group();
    const b = new Mesh(egBodyGeo, mat); b.position.y = 0.72;
    const tl = new Mesh(egTailGeo, mat); tl.position.y = 0.08; tl.rotation.x = Math.PI;
    const hd = new Mesh(egHeadGeo, mat); hd.position.y = 1.28;
    const eL = new Mesh(egEyeGeo, eyeMat); eL.position.set(-0.09, 1.3, -0.22);
    const eR = new Mesh(egEyeGeo, eyeMat); eR.position.set(0.09, 1.3, -0.22);
    g.add(b, tl, hd, eL, eR);
    g.visible = false;
    scene.add(g);
    enemyGhostPool.push({ g, mat, eyeMat, active: false, life: 0, dur: 2.6, baseY: 0, baseScale: 1, phase: i * 1.3 });
  }
  let egCursor = 0, ghostSpeechCd = 0;
  function spawnEnemyGhost(x, y, z, scale = 1) {
    const slot = enemyGhostPool[egCursor];
    egCursor = (egCursor + 1) % MAX_ENEMY_GHOSTS;
    slot.active = true; slot.life = 0; slot.baseY = y; slot.baseScale = scale;
    slot.g.position.set(x, y, z);
    slot.g.rotation.y = Math.random() * Math.PI * 2;
    slot.g.scale.setScalar(scale);
    slot.mat.opacity = 0.82; slot.eyeMat.opacity = 0.9;
    slot.g.visible = true;
  }

  // ---- Backcountry Red Ute wreck + Good Keen Bushie for the "Bugger." punchline
  const uteWreck = makeUteBoss();
  uteWreck.visible = false;
  scene.add(uteWreck);
  const bushie = makeBushie();
  bushie.visible = false;
  scene.add(bushie);
  let wreckT = 0, wreckCamT = 0;

  // ---- 3D pest-door direction beacon (guides new players toward the incoming doors on Level 1 build)
  const doorBeacon = new Group();
  const beaconMat = new MeshStandardMaterial({ color: '#ffd21f', emissive: '#ff8a1a', emissiveIntensity: 1.4, roughness: 0.25, transparent: true, opacity: 0.9 });
  const beaconShaft = new Mesh(new CylinderGeometry(0.14, 0.14, 1.4, 8), beaconMat);
  beaconShaft.rotation.x = Math.PI / 2;
  const beaconHead = new Mesh(new ConeGeometry(0.42, 0.85, 8), beaconMat);
  beaconHead.rotation.x = Math.PI / 2; beaconHead.position.z = 0.95;
  doorBeacon.add(beaconShaft, beaconHead);
  doorBeacon.visible = false;
  scene.add(doorBeacon);

  const enemies = new Map(); // id → {root, bar, type, lastHp, pop, dist}
  const fallingPests = []; // pests mid-plunge into a pit for cartoon tumble + theme death gag
  const shredChunks = [];  // active 3D shredded body chunks in mulcher pits

  // ---- pooled Shark Lunger, Giant Compost Worm, and Mulcher Shred Chunks
  const sharkMat = new MeshStandardMaterial({ color: '#445562', roughness: 0.42, metalness: 0.1 });
  const sharkBellyMat = new MeshStandardMaterial({ color: '#d8e4ec', roughness: 0.5 });
  const toothMat = new MeshStandardMaterial({ color: '#fff8e8', roughness: 0.3 });
  const sharkPool = [];
  for (let i = 0; i < 4; i++) {
    const g = new Group();
    const head = new Mesh(new ConeGeometry(0.65, 1.5, 8), sharkMat);
    head.position.y = 0.55;
    const body = new Mesh(new CylinderGeometry(0.62, 0.52, 1.8, 10), sharkMat);
    body.position.y = -0.7;
    const belly = new Mesh(new CylinderGeometry(0.45, 0.38, 1.6, 8), sharkBellyMat);
    belly.position.set(0, -0.5, 0.25);
    const fin = new Mesh(new ConeGeometry(0.24, 0.75, 4), sharkMat);
    fin.position.set(0, -0.2, -0.62); fin.rotation.x = -0.65;
    const jaw = new Group();
    jaw.position.set(0, 0.15, 0.25);
    const jawMesh = new Mesh(new ConeGeometry(0.5, 1.05, 7), sharkBellyMat);
    jawMesh.position.set(0, 0.42, 0.12);
    jaw.add(jawMesh);
    for (let tI = -2; tI <= 2; tI++) {
      const th = new Mesh(new ConeGeometry(0.06, 0.18, 4), toothMat);
      th.position.set(tI * 0.14, 0.28, 0.38); th.rotation.x = Math.PI;
      g.add(th);
      const th2 = new Mesh(new ConeGeometry(0.055, 0.16, 4), toothMat);
      th2.position.set(tI * 0.13, 0.36, 0.26);
      jaw.add(th2);
    }
    g.add(head, body, belly, fin, jaw);
    g.userData.jaw = jaw;
    g.visible = false;
    scene.add(g);
    sharkPool.push(g);
  }

  const wormSkinMat = new MeshStandardMaterial({ color: '#d87a82', roughness: 0.45 });
  const wormRingMat = new MeshStandardMaterial({ color: '#b55660', roughness: 0.6 });
  const wormPool = [];
  for (let i = 0; i < 4; i++) {
    const g = new Group();
    for (let s = 0; s < 5; s++) {
      const r = 0.62 - s * 0.04;
      const seg = new Mesh(new CylinderGeometry(r, r * 0.94, 0.58, 12), s % 2 ? wormRingMat : wormSkinMat);
      seg.position.y = -s * 0.52;
      g.add(seg);
    }
    const maw = new Mesh(new CylinderGeometry(0.76, 0.56, 0.42, 12, 1, true), wormRingMat);
    maw.position.y = 0.38;
    g.add(maw);
    for (let ti = 0; ti < 8; ti++) {
      const a = (ti / 8) * Math.PI * 2;
      const th = new Mesh(new ConeGeometry(0.08, 0.28, 5), toothMat);
      th.position.set(Math.cos(a) * 0.52, 0.48, Math.sin(a) * 0.52);
      th.rotation.z = Math.cos(a) * 0.65;
      th.rotation.x = -Math.sin(a) * 0.65;
      g.add(th);
    }
    g.visible = false;
    scene.add(g);
    wormPool.push(g);
  }

  const shredGeo = new BoxGeometry(0.28, 0.22, 0.24);
  const shredPool = [];
  for (let i = 0; i < 36; i++) {
    const m = new Mesh(shredGeo, new MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 }));
    m.visible = false;
    m.castShadow = false;
    scene.add(m);
    shredPool.push(m);
  }
  const CHUNK_COLS = {
    gull: ['#ffffff', '#e8eaec', '#ff9a22'],
    magpie: ['#15171c', '#f4f6f8', '#777c85'],
    shaman: ['#1b2226', '#cbb382', '#24ff7a'],
    possum: ['#6b5a4a', '#a8988a', '#ffd21f'],
    raider: ['#dfd5ba', '#8a4a1a', '#ff3a00'],
    mower: ['#d8302a', '#333333', '#c8d0d8'],
    boss: ['#ff6a14', '#4c545e', '#ffd21f'],
  };
  const WHITE_COL = new Color('#ffffff');
  function prepFlashMats(root) {
    const list = [];
    root.traverse((o) => {
      if (!o.isMesh || !o.material || o.material.transparent) return;
      const mat = o.material.clone();
      if (!mat.emissive) return;
      o.material = mat;
      list.push({ mat, baseEm: mat.emissive.getHex(), baseInt: mat.emissiveIntensity || 0 });
    });
    root.userData.flashMats = list;
  }
  function setFlash(root, k) {
    const list = root.userData.flashMats;
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      f.mat.emissive.setHex(f.baseEm);
      if (k > 0) {
        f.mat.emissive.lerp(WHITE_COL, k);
        f.mat.emissiveIntensity = f.baseInt + 0.85 * k;
      } else {
        f.mat.emissiveIntensity = f.baseInt;
      }
    }
  }
  const enemyPool = { gull: [], magpie: [], shaman: [], possum: [], raider: [], mower: [], pukeko: [], hedgehog: [], kea: [], weta: [], wetaling: [], boss: [], ute: [], collie: [] };
  const PREWARM = { gull: 14, magpie: 5, shaman: 2, possum: 5, raider: 3, mower: 3, boss: 2 };
  for (const type of Object.keys(enemyPool)) {
    const count = PREWARM[type] || 1;
    for (let i = 0; i < count; i++) {
      const root = ENEMY_MODEL[type]();
      prepFlashMats(root);
      const bar = makeHealthBar(type === 'boss' ? 1.9 : type === 'mower' ? 1.4 : 0.8);
      const shad = makeShadow(type === 'boss' ? 1.0 : type === 'mower' ? 0.95 : 0.45);
      root.visible = false; bar.visible = false;
      scene.add(root, bar);
      enemyPool[type].push({ root, bar, shad });
    }
  }
  const traps = new Map();   // id → root
  const seen = new Set();
  const trapSeen = new Set();
  const ghosts = {};
  const ghostZoneMat = new MeshBasicMaterial({ color: '#4dff7a', transparent: true, opacity: 0.18, depthWrite: false });
  const ghostZone = new Mesh(new PlaneGeometry(1, 1), ghostZoneMat);
  ghostZone.rotation.x = -Math.PI / 2; ghostZone.renderOrder = 4; ghostZone.visible = false;
  scene.add(ghostZone);

  // flying jandal pool + lightning bolt pool (electric fence)
  const flyers = [];
  for (let i = 0; i < 12; i++) { const f = makeFlyingJandal(); f.visible = false; scene.add(f); flyers.push(f); }
  const bolts = [];
  for (let i = 0; i < 10; i++) {
    const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(new Float32Array(10 * 3), 3));
    const l = new Line(g, new LineBasicMaterial({ color: '#cfefff', transparent: true, opacity: 1, blending: AdditiveBlending, depthWrite: false }));
    l.frustumCulled = false; l.visible = false; l.userData.life = 0; scene.add(l); bolts.push(l);
  }
  function bolt(ax, ay, az, bx, by, bz, color = '#cfefff', jitter = 0.35) {
    const l = bolts.find((b) => b.userData.life <= 0) || bolts[0];
    l.material.color.set(color);
    const a = l.geometry.attributes.position;
    for (let i = 0; i < 10; i++) {
      const k = i / 9, j = i === 0 || i === 9 ? 0 : jitter;
      a.setXYZ(i, ax + (bx - ax) * k + (Math.random() - 0.5) * j, ay + (by - ay) * k + (Math.random() - 0.5) * j, az + (bz - az) * k + (Math.random() - 0.5) * j);
    }
    a.needsUpdate = true; l.userData.life = 0.16; l.visible = true;
  }

  // ---- GHOST CHIPS: instanced transparent spectral blue fries tumbling out of the sky
  const MAXCHIPS = 700;
  const chipMesh = new InstancedMesh(
    new BoxGeometry(0.16, 0.16, 0.95),
    new MeshStandardMaterial({
      color: '#7ce8ff', emissive: '#2cb8ff', emissiveIntensity: 1.1,
      roughness: 0.2, transparent: true, opacity: 0.62, depthWrite: false,
    }),
    MAXCHIPS,
  );
  chipMesh.frustumCulled = false; chipMesh.castShadow = false; chipMesh.renderOrder = 8; chipMesh.count = 0; scene.add(chipMesh);
  const _m = new Matrix4(), _q = new Quaternion(), _e = new Euler(), _p = new Vector3(), _s = new Vector3(1, 1, 1);

  // ---- Gravy puddle, Sticky El in Pea Syrup & ember hazard disc pool
  const hazardPool = [];
  const gravyMat = new MeshStandardMaterial({ color: '#4d260b', roughness: 0.08, metalness: 0.15, transparent: true, opacity: 0.9, depthWrite: false });
  const onionMat = new MeshStandardMaterial({ color: '#d8b46a', roughness: 0.5 });
  const syrupMat = new MeshBasicMaterial({ color: '#f2c41f', transparent: true, opacity: 0.65, depthWrite: false });
  const emberMat = new MeshBasicMaterial({ color: '#ff6a1a', transparent: true, opacity: 0.65, depthWrite: false, blending: AdditiveBlending });
  const hazardGeo = new CircleGeometry(1, 24); hazardGeo.rotateX(-Math.PI / 2);
  const onionGeo = new SphereGeometry(0.08, 6, 5);
  function makeHazardDisc() {
    const g = new Group();
    const disc = new Mesh(hazardGeo, gravyMat); disc.renderOrder = 3; g.add(disc);
    const bits = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4, r = 0.35 + (i % 3) * 0.18;
      const b = new Mesh(onionGeo, onionMat); b.position.set(Math.cos(a) * r, 0.02, Math.sin(a) * r); b.scale.set(1.2, 0.45, 0.8); b.renderOrder = 4;
      g.add(b); bits.push(b);
    }
    g.userData = { disc, bits };
    return g;
  }

  const cam = { pivot: new Vector3(14, 4, 2), dist: CAMERA.dist, kick: 0, recoil: 0, shake: 0, fwd: new Vector3(), right: new Vector3() };
  let t = 0, hitMark = 0, lastSquawk = 0, muzzleT = 0, muzzleKind = 'fizz';

  // ---- 1-draw-call instanced contact shadows under Bazza and all pests
  const MAX_BLOBS = 96;
  const blobGeo = new PlaneGeometry(1, 1); blobGeo.rotateX(-Math.PI / 2);
  const blobMesh = new InstancedMesh(blobGeo, new MeshBasicMaterial({ map: TEX.blobShadow(), transparent: true, depthWrite: false, opacity: 0.72 }), MAX_BLOBS);
  blobMesh.frustumCulled = false; blobMesh.renderOrder = 2; blobMesh.count = 0;
  scene.add(blobMesh);
  const _bq = new Quaternion(), _bp = new Vector3(), _bs = new Vector3(), _bm = new Matrix4();

  // ---- pooled expanding ground shockwave rings
  const ringGeo = new RingGeometry(0.75, 1.0, 28); ringGeo.rotateX(-Math.PI / 2);
  const rings = [];
  for (let i = 0; i < 6; i++) {
    const m = new Mesh(ringGeo, new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, side: DoubleSide, depthWrite: false, blending: AdditiveBlending }));
    m.visible = false; m.renderOrder = 6; scene.add(m);
    rings.push({ m, t: 0, dur: 0.45, maxR: 3 });
  }
  function spawnRing(x, y, z, maxR, color, dur = 0.45) {
    const r = rings.find((q) => !q.m.visible) || rings[0];
    r.m.visible = true; r.m.position.set(x, y + 0.06, z);
    r.m.material.color.set(color); r.m.material.opacity = 0.85;
    r.m.scale.setScalar(0.35);
    r.t = 0; r.dur = dur; r.maxR = maxR;
  }

  function reset() {
    for (const [, e] of enemies) { setFlash(e.root, 0); e.root.visible = false; e.root.rotation.set(0, 0, 0); e.root.scale.setScalar(1); e.bar.visible = false; if (e.shad) e.shad.visible = false; (enemyPool[e.type] || (enemyPool[e.type] = [])).push({ root: e.root, bar: e.bar, shad: e.shad }); }
    enemies.clear();
    for (const fp of fallingPests) {
      if (fp.v) { setFlash(fp.v.root, 0); fp.v.root.visible = false; fp.v.root.rotation.set(0, 0, 0); fp.v.root.scale.setScalar(1); fp.v.bar.visible = false; (enemyPool[fp.type] || (enemyPool[fp.type] = [])).push({ root: fp.v.root, bar: fp.v.bar }); }
      if (fp.actor) { fp.actor.visible = false; fp.actorPool.push(fp.actor); }
    }
    fallingPests.length = 0;
    for (const sc of shredChunks) { sc.m.visible = false; shredPool.push(sc.m); }
    shredChunks.length = 0;
    for (const [, r] of traps) scene.remove(r);
    traps.clear();
    ghostActive = false; ghostT = 0; bazzaGhost.visible = false;
    wreckT = 0; wreckCamT = 0; uteWreck.visible = false; bushie.visible = false;
  }

  // ------------------------------------------------------------------ camera rig
  const o3 = { x: 0, y: 0, z: 0 }, d3 = { x: 0, y: 0, z: 0 }, _ip = { x: 0, y: 0, z: 0, yaw: 0 };
  function interpPlayer(P, alpha = 1) {
    if (P.prevX === undefined || alpha >= 1 || Math.hypot(P.x - P.prevX, P.z - P.prevZ) > 2.5) {
      _ip.x = P.x; _ip.y = P.y; _ip.z = P.z; _ip.yaw = P.yaw;
      return _ip;
    }
    let dy = (P.yaw - P.prevYaw) % (Math.PI * 2);
    if (dy > Math.PI) dy -= Math.PI * 2;
    if (dy < -Math.PI) dy += Math.PI * 2;
    _ip.x = P.prevX + (P.x - P.prevX) * alpha;
    _ip.y = P.prevY + (P.y - P.prevY) * alpha;
    _ip.z = P.prevZ + (P.z - P.prevZ) * alpha;
    _ip.yaw = P.prevYaw + dy * alpha;
    return _ip;
  }
  function updateCamera(dt, S, ctl, alpha = 1) {
    if (wreckCamT > 0) {
      wreckCamT -= dt;
      const wx = uteWreck.position.x, wy = uteWreck.position.y + 1.1, wz = uteWreck.position.z;
      camera.position.set(wx + 5.2, wy + 2.6, wz + 6.4);
      camera.lookAt(wx + 0.6, wy, wz);
      return;
    }
    const P = S.player;
    const ip = interpPlayer(P, alpha);
    const ky = 1 - Math.exp(-12 * dt);
    cam.pivot.x = ip.x;
    cam.pivot.z = ip.z;
    cam.pivot.y += (ip.y + CAMERA.pivotY - cam.pivot.y) * ky;
    cam.recoil *= Math.max(0, 1 - dt * 12); cam.kick *= Math.max(0, 1 - dt * 8); cam.shake *= Math.max(0, 1 - dt * 6);
    const yaw = ctl.yaw, pitch = (ctl.pitch - cam.recoil) * D2R;
    const cp = Math.cos(pitch);
    const f = cam.fwd.set(-Math.sin(yaw) * cp, -Math.sin(pitch), -Math.cos(yaw) * cp);
    const r = cam.right.set(Math.cos(yaw), 0, -Math.sin(yaw));
    // 1) shoulder offset, swept (a wall at your right shoulder slides the camera over)
    o3.x = cam.pivot.x; o3.y = cam.pivot.y; o3.z = cam.pivot.z; d3.x = r.x; d3.y = 0; d3.z = r.z;
    const sh = Math.max(0, sweepSphere(o3, d3, CAMERA.shoulder, CAMERA.radius) - 0.02);
    o3.x += r.x * sh; o3.z += r.z * sh;
    // 2) boom back along -forward, swept (walls / the carport roof push the camera forward instead of clipping)
    d3.x = -f.x; d3.y = -f.y; d3.z = -f.z;
    const want = Math.max(0.15, sweepSphere(o3, d3, CAMERA.dist, CAMERA.radius) - 0.05);
    cam.dist = want < cam.dist ? want : cam.dist + (want - cam.dist) * Math.min(1, dt * 4);
    const sx = (Math.random() - 0.5) * cam.shake, sy = (Math.random() - 0.5) * cam.shake;
    camera.position.set(o3.x - f.x * cam.dist + sx, o3.y - f.y * cam.dist + sy, o3.z - f.z * cam.dist);
    camera.lookAt(camera.position.x + f.x, camera.position.y + f.y, camera.position.z + f.z);
    const baseFov = camera.userData.baseFov || CAMERA.fov;
    const fov = baseFov + cam.kick + (S.fever && S.fever.active ? 6 : 0);
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    player.visible = cam.dist > 0.8 || P.dead;
  }

  // title-screen hero flyover: warm 3/4 framing from the open south yard of Bazza, deck, and glowing beer fridge
  const _tcT = { x: 0, y: 0, z: 0 }, _tcD = { x: 0, y: 0, z: 0 };
  function titleCamera(dt, S) {
    t += dt;
    const A = S?.layout?.arena || { x0: -16, x1: 18, z0: -32, z1: 20 };
    const fx = S?.layout?.fridge?.x ?? 0, fz = S?.layout?.fridge?.z ?? 18;
    const px = S?.layout?.playerSpawn?.x ?? 0, pz = S?.layout?.playerSpawn?.z ?? 12;
    const tx = (px + fx) * 0.5, ty = 1.5, tz = (pz + fz) * 0.5;
    const wantX = Math.max(A.x0 + 2, Math.min(A.x1 - 2, fx + 4.8 + Math.sin(t * 0.28) * 2.2));
    const wantY = 3.6 + Math.sin(t * 0.4) * 0.35;
    const wantZ = Math.max(A.z0 + 4, Math.min(A.z1 - 1.5, pz - 4.8));
    const dx = wantX - tx, dy = wantY - ty, dz = wantZ - tz;
    const len = Math.hypot(dx, dy, dz) || 1;
    _tcT.x = tx; _tcT.y = ty; _tcT.z = tz;
    _tcD.x = dx / len; _tcD.y = dy / len; _tcD.z = dz / len;
    const safeDist = Math.max(1.5, sweepSphere(_tcT, _tcD, len, CAMERA.radius) - 0.15);
    camera.position.set(tx + _tcD.x * safeDist, ty + _tcD.y * safeDist, tz + _tcD.z * safeDist);
    camera.lookAt(tx, ty, tz);
    const baseFov = camera.userData.baseFov || CAMERA.fov;
    if (camera.fov !== baseFov) { camera.fov = baseFov; camera.updateProjectionMatrix(); }
  }

  // ------------------------------------------------------------------ actors
  // ---- googly-eye physics: pupils are little damped springs kicked by every lurch, turn and landing
  function wobbleEyes(eyes, kx, ky, dt) {
    for (const e of eyes) {
      e.vx += (-e.ox * 160 - e.vx * 7 + kx + (Math.random() - 0.5) * 6) * dt;
      e.vy += (-e.oy * 160 - e.vy * 7 + ky - 9) * dt;
      e.ox += e.vx * dt; e.oy += e.vy * dt;
      const lim = e.r * 0.42, l = Math.hypot(e.ox, e.oy);
      if (l > lim) { e.ox *= lim / l; e.oy *= lim / l; e.vx *= -0.4; e.vy *= -0.4; }
      e.pupil.position.x = e.ox; e.pupil.position.y = e.oy;
    }
  }

  // ---- BAZZA: athletic stride, forward articulated arms, & funny Kiwi hero idles
  const BZ = { lastYaw: 0, lastSp: 0, lastVy: 0, walkPh: 0, sw: 0, headX: 0, headZ: 0, headVX: 0, headVZ: 0, idleT: 0, idleSlot: -1, antic: -1, idlePhaseT: 0, smokeCd: 0, gumPopped: false, chat: 4 };
  const BAZZA_IDLE = ['Cold ones are safe with me.', 'Defendin\' the bach, bro!', 'Come at me, seagulls!', 'Ready when you are, mate.', 'Just warming up the guns.', 'Chur, send \'em!'];
  const BAZZA_HYPE = ['CHUR!', 'Sweet as, bro!', 'Hard out!', 'Too easy!', 'Mean as!', 'Yeah the boys!', 'Ka pai!', 'Get wrecked!', 'Chur bro!', 'She\'ll be right!'];
  const BAZZA_HURT = ['OI!', 'Aw, mate!', 'Me mullet!', 'Not the face!', 'Rude!', 'Ow, ya egg!'];
  const BAZZA_JUMP = ['Hup!', 'Wheee!', 'Look at me go!', 'Yeehaa!'];
  let lastSpeech = 0, killChain = 0, killChainT = 0;
  const bazzaPos = () => (player.visible || true) ? { x: player.position.x, y: player.position.y + 2.55, z: player.position.z } : null;
  function bazzaSay(list, force) {
    if (!force && t - lastSpeech < 2.5) return;
    lastSpeech = t;
    const text = typeof list === 'string' ? list : list[Math.floor(Math.random() * list.length)];
    hud.speech(text, bazzaPos, 'bazza', 1.9);
    audio.play('blurt', text.length, 0.3);
  }

  function syncPlayer(dt, S, ctl, alpha = 1) {
    const P = S.player;
    if (ghostActive) {
      if (!P.dead || ghostT >= PLAYER.respawn) {
        ghostActive = false;
        bazzaGhost.visible = false;
      } else {
        ghostT += dt;
        const p = Math.min(1, ghostT / PLAYER.respawn);
        const fade = Math.max(0, 1 - p * p);
        bazzaGhost.position.y = ghostBaseY + p * 2.6 + Math.sin(t * 3.0) * 0.08;
        bazzaGhost.rotation.y = ghostYaw + Math.sin(t * 1.8) * 0.16;
        bazzaGhost.scale.set(1 - p * 0.32, 1 + p * 0.42, 1 - p * 0.32);
        ghostMat.opacity = 0.82 * fade;
        ghostCapMat.opacity = 0.85 * fade;
        ghostEyeMat.opacity = 0.9 * fade;
        if (Math.random() < 0.45) {
          fx.emit(
            bazzaGhost.position.x + (Math.random() - 0.5) * 0.65,
            bazzaGhost.position.y + 0.5 + Math.random() * 0.9,
            bazzaGhost.position.z + (Math.random() - 0.5) * 0.65,
            1,
            { color: ['#aaf8ff', '#ffffff', '#6ef7ff'], speed: 0.9, up: 1.5, life: 0.6, size: 0.18, gravity: -1.3 },
          );
        }
      }
    }
    const ip = interpPlayer(P, alpha);
    player.position.set(ip.x, ip.y, ip.z);
    const pg = heightAt(ip.x, ip.z, ip.y + 0.5, 0.2);
    playerShad.visible = !P.dead && pg > -2;
    if (playerShad.visible) {
      playerShad.position.set(ip.x, pg + 0.03, ip.z);
      playerShad.scale.setScalar(Math.max(0.35, 1.05 - Math.max(0, ip.y - pg) * 0.14));
    }
    if (S.fever && S.fever.active && !P.dead && Math.random() < 0.45) {
      fx.emit(ip.x, ip.y + 0.8 + Math.random() * 0.8, ip.z, 1, { color: ['#ffd21f', '#3fd0ff', '#fff7a8'], speed: 1.8, up: 1.5, life: 0.35, size: 0.16, gravity: -1 });
    }
    player.rotation.y = ip.yaw;
    const frozen = (P.freezeT || 0) > 0 && !P.dead;
    freezeBlock.visible = frozen;
    if (frozen) {
      freezeMat.opacity = 0.36 + 0.12 * Math.sin(t * 14);
      PP.body.position.x = Math.sin(t * 55) * 0.025;
      PP.body.rotation.x = 0;
      PP.body.position.z = 0;
      PP.fizz.visible = P.weapon === 'fizz';
      PP.pie.visible = P.weapon === 'pie';
      if (PP.muzzleFlash) PP.muzzleFlash.visible = false;
      if (PP.shakeCan) PP.shakeCan.visible = false;
      if (PP.joint) PP.joint.visible = false;
      if (PP.lighter) PP.lighter.visible = false;
      if (PP.gumBubble) PP.gumBubble.visible = false;
      if (Math.random() < 0.35) {
        fx.emit(ip.x + (Math.random() - 0.5) * 0.8, ip.y + 0.4 + Math.random() * 1.5, ip.z + (Math.random() - 0.5) * 0.8, 1, {
          color: ['#6ef7ff', '#24ff7a', '#ffffff'], speed: 0.8, up: 0.6, life: 0.45, size: 0.14, gravity: -0.6,
        });
      }
      killChainT -= dt; if (killChainT <= 0) killChain = 0;
      return;
    }
    PP.body.position.x = 0;
    const sp = Math.hypot(P.vx, P.vz);
    const targetSw = P.onGround ? Math.min(1, sp / 6.5) * 0.68 : 0;
    BZ.sw += (targetSw - BZ.sw) * (1 - Math.exp(-16 * dt));
    const sw = BZ.sw;
    BZ.walkPh = (BZ.walkPh + dt * (P.onGround && sp > 0.35 ? 2.6 + sp * 1.45 : 0)) % (Math.PI * 2);
    const ph = BZ.walkPh;
    if (P.onGround) {
      PP.legs[0].rotation.x = Math.sin(ph) * sw; PP.legs[1].rotation.x = -Math.sin(ph) * sw;
    } else {
      const airL = Math.max(-0.5, Math.min(0.5, 0.35 - P.vy * 0.04));
      PP.legs[0].rotation.x += (airL - PP.legs[0].rotation.x) * (1 - Math.exp(-12 * dt));
      PP.legs[1].rotation.x += (-airL * 0.7 - PP.legs[1].rotation.x) * (1 - Math.exp(-12 * dt));
    }
    const dyaw = Math.atan2(Math.sin(ip.yaw - BZ.lastYaw), Math.cos(ip.yaw - BZ.lastYaw)); BZ.lastYaw = ip.yaw;
    // crisp athletic stride + smooth sin^2 bounce (no sharp cusp) + subtle turn banking
    PP.body.rotation.z = Math.sin(ph) * 0.032 * sw - Math.max(-0.12, Math.min(0.12, dyaw * 0.3));
    const strideBob = 0.5 - 0.5 * Math.cos(ph * 2);
    PP.body.position.y = 0.025 * sw + strideBob * 0.036 * sw;
    PP.torso.rotation.x = (P.dashT > 0 ? -0.45 : -0.10 * sw) - (ctl.pitch * D2R) * 0.25 * (P.onGround ? 1 : 0.5);
    // smooth frame-rate-independent head follow (no explicit Euler spring buzz)
    const hk = 1 - Math.exp(-12 * dt);
    const targetHeadX = Math.max(-0.12, Math.min(0.12, strideBob * 0.04 * sw - (P.onGround ? 0 : Math.max(-0.08, Math.min(0.08, P.vy * 0.01)))));
    const targetHeadZ = Math.max(-0.12, Math.min(0.12, dyaw * 0.28));
    BZ.headX += (targetHeadX - BZ.headX) * hk;
    BZ.headZ += (targetHeadZ - BZ.headZ) * hk;
    PP.neck.rotation.x = BZ.headX; PP.neck.rotation.z = BZ.headZ;
    PP.mullet.rotation.x = -BZ.headX * 0.5 + sw * 0.12 * strideBob;
    if (PP.flannelL) PP.flannelL.rotation.x = 0.15 + sw * 0.28 + Math.sin(ph) * 0.16 * sw;
    if (PP.flannelR) PP.flannelR.rotation.x = 0.15 + sw * 0.28 + Math.sin(ph + 1.5) * 0.16 * sw;
    const dvy = (P.vy - BZ.lastVy) / Math.max(dt, 1e-3); BZ.lastVy = P.vy; BZ.lastSp = sp;
    wobbleEyes(PP.eyes, -dyaw / Math.max(dt, 1e-3) * 1.5, -dvy * 0.05, dt);
    // funny & engaging hero idles after 2.2 s (randomly lighting a joint, blowing bubble gum, or classic Kiwi antics)
    const busy = sp > 0.5 || S.t - P.firedT < 1.5 || ctl.build || P.dead || !P.onGround;
    BZ.idleT = busy ? 0 : BZ.idleT + dt;
    const anticT = BZ.idleT - 2.2;
    const callIn = S.rain.active && S.rain.t < 2.2;
    let antic = -1;
    if (callIn) {
      antic = 0;
    } else if (anticT > 0) {
      const slot = Math.floor(anticT / 4.5);
      if (slot !== BZ.idleSlot) {
        BZ.idleSlot = slot;
        BZ.idlePhaseT = 0;
        BZ.smokeCd = 0;
        BZ.gumPopped = false;
        const pool = [4, 4, 5, 5, 0, 1, 2, 3].filter((x) => x !== BZ.antic);
        antic = pool[Math.floor(Math.random() * pool.length)];
      } else {
        antic = BZ.antic;
      }
      BZ.idlePhaseT += dt;
    } else {
      BZ.idleSlot = -1;
      BZ.idlePhaseT = 0;
    }
    if (antic !== BZ.antic) {
      BZ.antic = antic;
      if (antic >= 0 && !callIn) {
        if (antic === 4) bazzaSay(['Quick smoko break, bro.', 'Chur, sweet as Kiwi calm.', 'Just sparkin\' one up.'], true);
        else if (antic === 5) bazzaSay(['Check out this bubble, mate!', 'Choice as, bro!', 'Sweet as, bro!'], true);
        else bazzaSay(BAZZA_IDLE, true);
      }
    }
    const shaking = P.shakeT > 0;
    const throwing = S.t - (P.throwT || -9) < 0.28;
    PP.gun.visible = !ctl.build && (antic !== 0 && antic !== 3 && antic !== 4 && antic !== 5) && !shaking && !throwing;
    if (PP.hammer) PP.hammer.visible = ctl.build && !shaking && !throwing && antic < 0;
    if (PP.joint) PP.joint.visible = antic === 4 && !shaking && !throwing && !ctl.build;
    if (PP.lighter) PP.lighter.visible = antic === 4 && BZ.idlePhaseT < 1.55 && !shaking && !throwing && !ctl.build;
    if (PP.gumBubble) PP.gumBubble.visible = antic === 5 && !shaking && !throwing && !ctl.build;
    if (PP.muzzleFlash) {
      muzzleT = Math.max(0, muzzleT - dt);
      const mfOn = muzzleT > 0 && PP.gun.visible;
      PP.muzzleFlash.visible = mfOn;
      if (mfOn) {
        const s = 0.75 + (muzzleT / 0.065) * 0.85;
        PP.muzzleFlash.scale.setScalar(s);
        PP.muzzleFlash.rotation.z = t * 40;
        PP.muzzleFlash.material.color.set(muzzleKind === 'fizz' ? '#fff7a8' : '#ff9a38');
      }
    }
    if (PP.shakeCan) {
      PP.shakeCan.visible = shaking;
      if (shaking) {
        const sp2 = 42 + Math.min(1, P.shakeT / 1.5) * 28;
        PP.shakeCan.position.y = -0.32 + Math.sin(t * sp2) * 0.06;
        PP.shakeCan.rotation.z = Math.sin(t * sp2 * 0.7) * 0.35;
      }
    }
    const since = S.t - P.firedT;
    const rk = since < 0.1 ? (1 - since / 0.1) : 0;
    const sb = Math.sin(ph) * 0.06 * sw;
    PP.gun.position.set(0.14, 0.3, -0.4 + rk * 0.06);
    PP.gun.rotation.set(0, 0, 0);
    PP.torso.rotation.y = 0;
    let bodyY = 0;
    if (shaking) {
      const sh = Math.sin(t * (42 + Math.min(1, P.shakeT / 1.5) * 28));
      PP.armR.rotation.set(1.25 + sh * 0.25, 0.25, -0.1);
      PP.foreR.rotation.set(0.95 + sh * 0.45, 0.2, 0);
      PP.armL.rotation.set(0.75, -0.35, 0.1);
      PP.foreL.rotation.set(0.65, -0.2, 0);
    } else if (throwing) {
      const tp = (S.t - P.throwT) / 0.28;
      PP.armR.rotation.set(2.9 - tp * 2.3, 0.15, -0.05);
      PP.foreR.rotation.set(0.25 + tp * 0.35, 0, 0);
      PP.armL.rotation.set(0.9 - tp * 0.5, -0.3, 0.1);
      PP.foreL.rotation.set(0.4, 0, 0);
    } else if (ctl.build) {
      const tap = Math.sin(t * 5);
      PP.armR.rotation.set(0.95 + tap * 0.14, 0.25, 0);
      PP.foreR.rotation.set(0.9 + tap * 0.28, 0.2, 0);
      PP.armL.rotation.set(0.85, -0.3, 0);
      PP.foreL.rotation.set(0.85, -0.2, 0);
    } else if (antic === 0) { // victory double fist-pump & bounce
      const d = t * 8;
      PP.armR.rotation.set(2.15 + Math.sin(d) * 0.25, -0.35, 0);
      PP.foreR.rotation.set(0.95 + Math.sin(d) * 0.2, 0.2, 0);
      PP.armL.rotation.set(2.15 - Math.sin(d) * 0.25, 0.35, 0);
      PP.foreL.rotation.set(0.95 - Math.sin(d) * 0.2, -0.2, 0);
      PP.body.position.y = Math.abs(Math.sin(d)) * 0.06;
    } else if (antic === 1) { // air guitar on the El in Pea Fizz Cannon!
      PP.gun.position.set(0.02, 0.26, -0.36);
      PP.gun.rotation.set(0.15, 0.48, 0.42);
      PP.armL.rotation.set(1.25, -0.35, 0);
      PP.foreL.rotation.set(0.7, -0.35, 0);
      PP.armR.rotation.set(0.85, 0.25, 0);
      PP.foreR.rotation.set(0.75 + Math.sin(t * 22) * 0.45, 0.4, 0);
      PP.neck.rotation.x += Math.sin(t * 11) * 0.16;
    } else if (antic === 2) { // big enthusiastic Kiwi wave / salute
      PP.armR.rotation.set(0.85, 0.28, 0);
      PP.foreR.rotation.set(0.7, 0.2, 0);
      PP.armL.rotation.set(2.15, 0.42 + Math.sin(t * 9) * 0.2, 0);
      PP.foreL.rotation.set(0.65 + Math.sin(t * 9) * 0.2, -0.2, 0);
    } else if (antic === 3) { // cheeky shadow-boxing warmup!
      const s = Math.sin(t * 10), jR = Math.max(0, s), jL = Math.max(0, -s);
      PP.armR.rotation.set(1.15 + jR * 0.55, 0.22, 0);
      PP.foreR.rotation.set(1.15 - jR * 0.85, 0.2, 0);
      PP.armL.rotation.set(1.15 + jL * 0.55, -0.22, 0);
      PP.foreL.rotation.set(1.15 - jL * 0.85, -0.2, 0);
      PP.body.position.y = Math.abs(s) * 0.045;
      PP.torso.rotation.y = s * 0.16;
    } else if (antic === 4) { // lighting a joint & taking chilled puffs
      const lighting = BZ.idlePhaseT < 1.55;
      if (lighting) {
        PP.armL.rotation.set(1.18, -0.45, 0);
        PP.foreL.rotation.set(1.38, -0.15, 0);
        PP.armR.rotation.set(1.12, 0.42, 0);
        PP.foreR.rotation.set(1.36 + Math.sin(t * 18) * 0.05, 0.18, 0);
        if (PP.lighterFlame) PP.lighterFlame.scale.setScalar(0.82 + Math.sin(t * 48) * 0.25);
        if (PP.jointGlow) PP.jointGlow.scale.setScalar(0.9 + Math.sin(t * 30) * 0.25);
      } else {
        const puff = Math.sin((BZ.idlePhaseT - 1.55) * 2.4);
        PP.armL.rotation.set(0.88 + Math.max(0, puff) * 0.3, -0.42, 0);
        PP.foreL.rotation.set(0.92 + Math.max(0, puff) * 0.46, -0.15, 0);
        PP.armR.rotation.set(0.25, 0.15, -0.15);
        PP.foreR.rotation.set(0.35, 0.1, 0);
        if (PP.jointGlow) PP.jointGlow.scale.setScalar(0.85 + Math.max(0, puff) * 0.4);
        BZ.smokeCd -= dt;
        if (BZ.smokeCd <= 0) {
          BZ.smokeCd = 0.22;
          const fy = -Math.sin(ip.yaw), fz = -Math.cos(ip.yaw);
          fx.emit(ip.x + fy * 0.26, ip.y + 1.88, ip.z + fz * 0.26, 2, {
            color: ['#e8eef2', '#cfd8df', '#ffffff'], speed: 0.45, up: 0.9, life: 1.1, size: 0.16, gravity: -0.7, grow: 0.22, alpha: 0.55,
          });
        }
      }
      PP.neck.rotation.x = lighting ? 0.12 : -0.06 + Math.sin(t * 2.2) * 0.05;
    } else if (antic === 5) { // blowing & popping pink bubble gum
      PP.armR.rotation.set(0.28, 0.22, -0.22);
      PP.foreR.rotation.set(0.55, 0.35, 0);
      PP.armL.rotation.set(0.28, -0.22, 0.22);
      PP.foreL.rotation.set(0.55, -0.35, 0);
      const cyc = (BZ.idlePhaseT % 2.2) / 2.2;
      if (cyc < 0.8) {
        BZ.gumPopped = false;
        const gs = 0.14 + (cyc / 0.8) * 0.95;
        if (PP.gumBubble) PP.gumBubble.scale.setScalar(gs);
        PP.neck.rotation.x = -0.06 * (cyc / 0.8);
      } else {
        if (PP.gumBubble) PP.gumBubble.visible = false;
        if (!BZ.gumPopped) {
          BZ.gumPopped = true;
          const fy = -Math.sin(ip.yaw), fz = -Math.cos(ip.yaw);
          fx.emit(ip.x + fy * 0.24, ip.y + 1.82, ip.z + fz * 0.24, 14, {
            color: ['#ff66aa', '#ffb3d6', '#ffffff'], speed: 2.8, up: 1.2, life: 0.45, size: 0.14, gravity: 5,
          });
          hud.floater('POP!', 'crit', ip.x, ip.y + 2.2, ip.z);
        }
      }
    } else {
      // natural forward-facing two-handed weapon hold
      PP.armR.rotation.set(0.86 + rk * 0.18 + sb, 0.28, 0);
      PP.foreR.rotation.set(0.74 + rk * 0.15, 0.22, 0);
      PP.armL.rotation.set(1.04 + rk * 0.12 - sb, -0.52, 0);
      PP.foreL.rotation.set(0.62, -0.28, 0);
    }
    PP.body.rotation.y = bodyY;
    PP.body.rotation.x = P.dead ? -Math.PI / 2 : 0;
    PP.body.position.z = P.dead ? 0.6 : 0;
    PP.fizz.visible = P.weapon === 'fizz'; PP.pie.visible = P.weapon === 'pie';
    // random hype chatter mid-fight
    killChainT -= dt; if (killChainT <= 0) killChain = 0;
  }

  // ---- pests talk too. Constantly.
  const PEST_LINES = {
    gull: ['MINE!', 'Indeed. MINE.', 'Cheers for the tinny, old sport', 'Hot chips? Splendid. MINE.', 'One does love a bach fridge', 'Squawk off, bro', 'Monocle says: MINE.'],
    magpie: ['SWOOPING SEASON!', 'SHINY!', 'EYES UP, BRO!', 'CHUR FROM ABOVE!'],
    shaman: ['KAWHAKI SPIRITS!', 'UNBREAKABLE, BRO!', 'POUNAMU SHIELD!', 'CAN\'T TOUCH THE SQUAD!'],
    possum: ['Heh heh heh', 'Yoink!', 'Into the chilly bin!', 'Nice stuff ya got there', 'Don\'t mind me...', 'Mine now, bro', 'Is that a pie? IN THE SACK'],
    raider: ['CHUR BRO, WATCH OUT!', 'OUTTA THE WAY, PIE RUN!', 'YEAH NAH, BRAKES ARE COOKED!', 'GIZ A SMOKO!'],
    mower: ['I AM THE GRIM CUTTER', 'YOUR LAWN IS MINE', 'MOW... THEM... ALL', 'LAWN AND ORDER!', 'BOW BEFORE THE BLADES', 'NO BLADE OF GRASS IS SAFE'],
    pukeko: ['KEEE-AWK!!', 'NICE VEST, BRO!', 'PARKOUR!!', 'SHINY TINNIES!'],
    hedgehog: ['SONIC MODE!', 'CAN\'T TOUCH THIS!', 'PINBALL TIME!', 'PRICKLY AS!'],
    kea: ['KEEE-AAA!', 'NICE WIPERS, BRO!', 'YOUR SHRAPNEL IS MINE!', 'BUTTER KNIFE INCOMING!'],
    weta: ['MIND THE NYMPHS!', 'CHUR FROM THE BUSH!', 'BIG MUMMA COMING THROUGH!'],
    wetaling: ['ANKLE BITE!', 'NIBBLE NIBBLE!', 'GUMBOOT SNACK!'],
    boss: ['HAVE YOU GOT RESOURCE CONSENT FOR THIS DECK?!', 'THAT NO. 8 WIRE IS NOT UP TO CODE, MATE!', 'SECTION 42 INFRINGEMENT! PAYABLE IN SHRAPNEL!', 'UNCONSENTED WORK! SHUTTING IT DOWN!'],
    ute: ['HOLD ON MATE, SHE GETS A BIT BUMPY!', 'BACKROADS SHORT CUT!', 'THROUGH THE HEDGE, BRO!'],
    collie: ['ARF! ARF!', 'ROUND \'EM UP!', 'HEAD \'EM OFF!'],
  };
  const TAUNT = ['GOT YA BRO!', 'Hehehe, sucked in!', 'Bullseye!', 'Pine cone to the face!'];
  let pestChat = 3;
  function pestSay(e, text) {
    const id = e.id;
    hud.speech(text, () => { const v = enemies.get(id); return v ? { x: v.root.position.x, y: v.root.position.y + ENEMIES[v.type].height + 0.9, z: v.root.position.z } : null; }, 'pest', 1.7);
  }

  function syncEnemies(dt, S) {
    seen.clear();
    const nEnemies = S.enemies.length;
    const fxScale = nEnemies > 18 ? 18 / nEnemies : 1;
    const camX = camera.position.x, camZ = camera.position.z;
    for (const e of S.enemies) {
      seen.add(e.id);
      let v = enemies.get(e.id);
      if (!v) {
        const pooled = enemyPool[e.type].pop();
        let root, bar, shad;
        if (pooled) {
          root = pooled.root; bar = pooled.bar; shad = pooled.shad || makeShadow(e.type === 'boss' ? 1.0 : e.type === 'mower' ? 0.95 : 0.45);
          root.visible = true; bar.visible = false;
        } else {
          root = ENEMY_MODEL[e.type]();
          prepFlashMats(root);
          bar = makeHealthBar(e.type === 'boss' ? 1.9 : e.type === 'mower' ? 1.4 : 0.8);
          shad = makeShadow(e.type === 'boss' ? 1.0 : e.type === 'mower' ? 0.95 : 0.45);
          scene.add(root, bar);
        }
        v = { root, bar, shad, type: e.type, lastHp: e.hp, pop: 0, flashT: 0, _flashing: false, roll: 0, lastYaw: e.yaw, lastSp: 0, honk: 0 };
        setFlash(root, 0);
        enemies.set(e.id, v);
      }
      const D = ENEMIES[e.type], R = v.root, Pp = R.userData.parts;
      R.position.set(e.x, e.y, e.z);
      const eg = heightAt(e.x, e.z, e.y + 0.5, 0.2);
      if (v.shad) {
        v.shad.visible = eg > -2;
        if (v.shad.visible) {
          v.shad.position.set(e.x, eg + 0.03, e.z);
          const baseR = (e.type === 'boss' ? 1.9 : e.type === 'mower' ? 1.85 : e.type === 'wetaling' ? 0.48 : 0.9);
          v.shad.scale.setScalar(baseR * Math.max(0.35, 1 - Math.max(0, e.y - eg) * 0.12));
        }
      }
      R.rotation.y = e.yaw;
      if (e.hp < v.lastHp) { v.pop = 1; v.flashT = 0.09; }
      v.lastHp = e.hp;
      v.pop = Math.max(0, v.pop - dt * 6);
      if (v.flashT > 0 || v._flashing) {
        v.flashT = Math.max(0, v.flashT - dt);
        setFlash(R, v.flashT / 0.09);
        v._flashing = v.flashT > 0;
      }
      const sp = Math.hypot(e.vx, e.vz);
      v.roll += sp * dt;
      const s = (1 + v.pop * 0.15) * (e.elite ? 1.22 : 1);
      R.scale.set(s, s * (1 - v.pop * 0.1), s);
      // stun wobble / airborne tumble / hilarious beer-steal belly laugh
      if (e.stealing > 0) {
        Pp.body.rotation.z = Math.sin(t * 24) * 0.38;
        Pp.body.rotation.x = -0.22 + Math.sin(t * 28) * 0.16;
        if (Pp.head) Pp.head.rotation.x = -0.52 + Math.sin(t * 32) * 0.28;
        if (Pp.loot) {
          Pp.loot.visible = true;
          Pp.loot.rotation.z = Math.sin(t * 18) * 0.45;
          Pp.loot.position.y = (e.type === 'mower' ? 1.85 : 1.35) + Math.abs(Math.sin(t * 20)) * 0.22;
        }
        R.scale.set(1 + Math.sin(t * 24) * 0.08, 1 - Math.sin(t * 24) * 0.06, 1 + Math.sin(t * 24) * 0.08);
      } else {
        if (Pp.loot) Pp.loot.visible = false;
        if (Pp.head) Pp.head.rotation.x = 0;
        if (e.gravyRootT > 0) {
          Pp.body.rotation.z = Math.sin(t * 28 + e.id) * 0.28;
          Pp.body.rotation.x = Math.sin(t * 20 + e.id) * 0.12;
          Pp.body.position.y = Math.abs(Math.sin(t * 18 + e.id)) * 0.05;
          if (Pp.legs && Pp.legs.length >= 2) { Pp.legs[0].rotation.x = Math.sin(t * 26) * 0.55; Pp.legs[1].rotation.x = -Math.sin(t * 26) * 0.55; }
        } else {
          Pp.body.rotation.z = e.stunT > 0 ? Math.sin(t * 18) * 0.25 : !e.onGround ? Math.sin(t * 14 + e.id) * 0.5 : 0;
          Pp.body.rotation.x = !e.onGround && e.vy < -3 ? -0.6 : 0;
        }
      }
      const dyawE = Math.atan2(Math.sin(e.yaw - (v.lastYaw ?? e.yaw)), Math.cos(e.yaw - (v.lastYaw ?? e.yaw))); v.lastYaw = e.yaw;
      if (Pp.eyes && (nEnemies <= 18 || Math.hypot(e.x - camX, e.z - camZ) < 22)) {
        wobbleEyes(Pp.eyes, -dyawE / Math.max(dt, 1e-3) * 1.5 + (sp - (v.lastSp || 0)) * 3, (e.onGround ? 0 : e.vy * 2) + (v.pop > 0.5 ? 30 : 0), dt);
      }
      v.lastSp = sp;
      if (e.type === 'gull') {
        const ph = v.roll * 5;
        Pp.legs[0].rotation.x = Math.sin(ph) * 0.9; Pp.legs[1].rotation.x = -Math.sin(ph) * 0.9;
        const flap = !e.onGround || e.onWet ? Math.sin(t * 30) * 0.9 : Math.sin(t * 6 + e.id) * 0.1;
        Pp.wings[0].rotation.z = 0.2 + flap; Pp.wings[1].rotation.z = -0.2 - flap;
        Pp.head.position.y = 0.86 + Math.abs(Math.sin(ph)) * 0.05;
      } else if (e.type === 'magpie') {
        const flap = Math.sin(t * (e.diving ? 38 : 28) + e.id) * 0.9;
        Pp.wings[0].rotation.z = 0.15 + flap; Pp.wings[1].rotation.z = -0.15 - flap;
        Pp.body.rotation.x = e.diving ? 0.48 : 0.14;
        if (Pp.jaw) Pp.jaw.rotation.x = Math.max(0, Math.sin(t * 22 + e.id)) * 0.45;
        Pp.legs[0].rotation.x = 0.55; Pp.legs[1].rotation.x = 0.55;
      } else if (e.type === 'shaman') {
        const flap = Math.sin(t * 16 + e.id) * 0.65;
        Pp.wings[0].rotation.z = 0.1 + flap; Pp.wings[1].rotation.z = -0.1 - flap;
        Pp.body.rotation.x = 0.08;
        if (Pp.jaw) Pp.jaw.rotation.x = 0.18 + Math.max(0, Math.sin(t * 14 + e.id)) * 0.42;
        if (Pp.rattle) Pp.rattle.rotation.z = Math.sin(t * 24 + e.id) * 0.25;
        if (Pp.talisman) Pp.talisman.rotation.y = t * 3 + e.id;
        if (Pp.dome) {
          const active = e.stunT <= 0 && e.gravyRootT <= 0 && e.stealing <= 0 && e.shielding;
          Pp.dome.visible = !!active;
          if (active) {
            Pp.dome.position.y = (e.groundY ?? 0) - e.y;
            Pp.domeMat.opacity = 0.16 + 0.06 * Math.sin(t * 6 + e.id);
            Pp.runeRing.rotation.z = t * 1.4;
          }
        }
      } else if (e.type === 'boss') {
        const ph = v.roll * 2.8;
        if (Pp.legs) { Pp.legs[0].rotation.x = Math.sin(ph) * 0.65; Pp.legs[1].rotation.x = -Math.sin(ph) * 0.65; }
        Pp.body.position.y = Math.abs(Math.sin(ph)) * 0.05;
        Pp.beacon.rotation.y = t * 14;
        Pp.beaconMat.emissiveIntensity = e.shockWind > 0 ? 4.5 + Math.sin(t * 36) * 2.5 : 1.2 + Math.max(0, Math.sin(t * 10)) * 1.4;
        Pp.beaconMat.color.set(Math.sin(t * 12) > 0 ? '#ff3a1a' : '#ffaa1a');
        if (Pp.armL) { Pp.armL.rotation.y = e.stunT > 0 ? -1.1 : 0.15; Pp.armL.rotation.x = e.stunT > 0 ? 0.3 : -0.2; }
        if (Pp.armR) Pp.armR.rotation.x = e.shockWind > 0 ? -1.6 + Math.sin(t * 25) * 0.2 : Math.sin(ph) * 0.35;
        if (e.shockWind > 0) R.scale.setScalar(1 + Math.sin(t * 30) * 0.04);
      } else if (e.type === 'ute') {
        if (Pp.wheels) for (const w of Pp.wheels) w.rotation.x -= dt * (e.bogT > 0 ? 2 : 12);
        Pp.body.position.y = e.onGround ? Math.abs(Math.sin(v.roll * 4)) * 0.06 : 0;
        Pp.body.rotation.z = Math.sin(e.zigT || 0) * 0.08;
      } else if (e.type === 'collie') {
        const ph = v.roll * 7;
        if (Pp.legs) Pp.legs.forEach((l, i) => { l.rotation.x = Math.sin(ph + (i % 2 ? Math.PI : 0)) * 0.7; });
        if (Pp.tail) Pp.tail.rotation.z = Math.sin(t * 16 + e.id) * 0.6;
      } else if (e.type === 'pukeko') {
        const ph = v.roll * 5.2;
        Pp.legs[0].rotation.x = Math.sin(ph) * 1.05; Pp.legs[1].rotation.x = -Math.sin(ph) * 1.05;
        Pp.wings[0].rotation.z = !e.onGround ? Math.sin(t * 26) * 0.8 : 0.12;
        Pp.wings[1].rotation.z = -Pp.wings[0].rotation.z;
        Pp.head.rotation.x = Math.sin(ph * 2) * 0.22;
      } else if (e.type === 'hedgehog') {
        if (e.curledT > 0) {
          Pp.ball.rotation.x -= dt * 18;
          Pp.legs[0].visible = Pp.legs[1].visible = false;
        } else {
          Pp.ball.rotation.x = 0;
          Pp.legs[0].visible = Pp.legs[1].visible = true;
          const ph = v.roll * 6;
          Pp.legs[0].rotation.x = Math.sin(ph) * 0.6; Pp.legs[1].rotation.x = -Math.sin(ph) * 0.6;
        }
      } else if (e.type === 'kea') {
        const flap = Math.sin(t * 28 + e.id) * 0.85;
        Pp.wings[0].rotation.z = 0.12 + flap; Pp.wings[1].rotation.z = -0.12 - flap;
        Pp.body.rotation.x = e.diving ? 0.42 : 0.12;
      } else if (e.type === 'weta' || e.type === 'wetaling') {
        const ph = v.roll * 8;
        Pp.legs.forEach((l, i) => { l.rotation.x = Math.sin(ph + i * 1.1) * 0.55; });
        if (Pp.ant) Pp.ant.forEach((a, i) => { a.rotation.z = Math.sin(t * 14 + i + e.id) * 0.25; });
      } else if (e.type === 'possum') {
        const ph = v.roll * 4;
        if (Pp.sack) Pp.sack.scale.setScalar(1 + Math.min(1.1, (e.loot || 0) * 0.025));
        if (e.headlightT > 0) {
          Pp.legs[0].rotation.x = 0; Pp.legs[1].rotation.x = 0;
          Pp.body.position.y = 0.08;
          Pp.body.rotation.z = Math.sin(t * 55) * 0.08;
          Pp.arm.rotation.x = -2.8;
          if (Pp.hookArm) Pp.hookArm.rotation.x = -2.8;
          if (Pp.head) Pp.head.rotation.x = -0.25;
          for (const ey of Pp.eyes) ey.pupil.parent.scale.setScalar(1.75);
        } else {
          for (const ey of Pp.eyes) ey.pupil.parent.scale.setScalar(1);
          if (Pp.head) Pp.head.rotation.x = 0;
          if (Pp.hookArm) Pp.hookArm.rotation.set(-1.9, 0, -0.3);
          Pp.legs[0].rotation.x = Math.sin(ph) * 0.7; Pp.legs[1].rotation.x = -Math.sin(ph) * 0.7;
          Pp.tail.rotation.z = Math.sin(t * 3 + e.id) * 0.4;
          if (e.tauntT > 0) { // victory bum-wiggle
            R.rotation.y = e.yaw + Math.PI; Pp.body.rotation.z = Math.sin(t * 22) * 0.35; Pp.tail.rotation.z = Math.sin(t * 30) * 0.9; Pp.body.position.y = Math.abs(Math.sin(t * 11)) * 0.12;
          } else { Pp.body.position.y = 0; Pp.body.rotation.z = 0; }
          const throwP = e.mode === 'shoot' ? Math.max(0, 1 - (ENEMIES.possum.every - e.shootT) * 3) : 0;
          Pp.arm.rotation.x = e.mode === 'shoot' ? -2.4 + (1 - Math.min(1, e.shootT)) * 2 : 0;
          Pp.cone.visible = e.mode !== 'shoot' || e.shootT < ENEMIES.possum.every - 0.4;
          if (Pp.hook) Pp.hook.rotation.y = t * 9 + e.id; // twirling the grappling hook
        }
      } else if (e.type === 'raider') {
        const ph = v.roll * 5.2;
        Pp.legs[0].rotation.x = Math.sin(ph) * 0.95; Pp.legs[1].rotation.x = Math.sin(ph + 0.6) * 0.95;
        Pp.legs[2].rotation.x = -Math.sin(ph) * 0.95; Pp.legs[3].rotation.x = -Math.sin(ph + 0.6) * 0.95;
        Pp.body.position.y = Math.abs(Math.sin(ph)) * 0.08;
        if (e.stealing <= 0 && Pp.head) Pp.head.rotation.x = e.lockedOn ? 0.42 : 0; // lowers curled horns to ram!
        if (Pp.sign) Pp.sign.rotation.z = -0.14 + Math.sin(t * 16 + e.id) * 0.09;
        // firework fuse tail glows brighter red the closer it gets to Bazza, sputtering sparks & smoke
        const pd = Math.hypot(S.player.x - e.x, S.player.z - e.z);
        const prox = Math.max(0, Math.min(1, 1 - pd / 24));
        if (Pp.fuseMat) Pp.fuseMat.emissiveIntensity = 1.6 + prox * 6 + Math.sin(t * 40) * 0.8;
        const cy = Math.cos(e.yaw), sy = Math.sin(e.yaw);
        const fxX = e.x + 1.04 * sy, fxZ = e.z + 1.04 * cy;
        if (Math.random() < dt * (14 + prox * 24) * fxScale) fx.emit(fxX, e.y + 0.94, fxZ, 1, { color: ['#ff3a00', '#ffd21f', '#ffffff'], speed: 2.8, up: 1.5, life: 0.35, size: 0.14, gravity: 6 });
        if (Math.random() < dt * 10 * fxScale) fx.emit(fxX, e.y + 0.94, fxZ, 1, { color: ['#2a2a2a', '#555555'], speed: 0.8, up: 1.4, life: 1.0, size: 0.34, gravity: -1.2, grow: 0.6, alpha: 0.7 });
      } else {
        for (const w of Pp.wheels) w.rotation.x = -v.roll * 3;
        const chewing = e.chewTrapT > 0;
        Pp.blade.rotation.y = t * (chewing ? 95 : 40);
        const hk = v.honk = Math.max(0, (v.honk || 0) - dt * 3);
        Pp.horn.scale.set(1 + hk * 0.6, 1 + hk * 0.6, 1 - hk * 0.4);
        Pp.body.position.y = chewing ? Math.sin(t * 70) * 0.05 : Math.sin(t * 45) * 0.012;
        // twin exhausts belching black smoke, with the odd spurt of flame
        const cy = Math.cos(e.yaw), sy = Math.sin(e.yaw);
        for (const ex of [-0.45, 0.45]) {
          const wx = e.x + ex * cy + 0.35 * sy, wz = e.z - ex * sy + 0.35 * cy;
          if (Math.random() < dt * 9 * fxScale) fx.emit(wx, e.y + 1.9, wz, 1, { color: ['#1a1a1a', '#2a2a2a', '#3a3a3a'], speed: 0.7, up: 1.2, life: 1.6, size: 0.45, gravity: -1.2, grow: 0.9, alpha: 0.85 });
          if (Math.random() < dt * 1.2 * fxScale) fx.emit(wx, e.y + 1.9, wz, 4, { color: ['#ff5a1a', '#ffb43a'], speed: 1.2, up: 2, life: 0.3, size: 0.25, gravity: -2 });
        }
        if (chewing && Math.random() < dt * 28 * fxScale) {
          fx.emit(e.x + (Math.random() - 0.5) * 1.1, e.y + 0.18, e.z + (Math.random() - 0.5) * 1.1, 3, { color: ['#ffb43a', '#ff7a1a', '#78a840', '#c49456', '#d8e2ec'], speed: 4.5, up: 3.2, life: 0.45, size: 0.16, gravity: 11 });
        } else if (Math.random() < dt * 4 * fxScale) fx.emit(e.x + (Math.random() - 0.5), e.y + 0.15, e.z + (Math.random() - 0.5), 2, { color: ['#ffb43a', '#ff7a1a'], speed: 2.5, up: 1, life: 0.25, size: 0.08, gravity: 6 }); // blade sparks
      }
      if (e.shielded && Math.random() < dt * 6 * fxScale) fx.emit(e.x + (Math.random() - 0.5) * D.radius * 1.4, e.y + Math.random() * D.height, e.z + (Math.random() - 0.5) * D.radius * 1.4, 1, { color: ['#24ff7a', '#a6ffcb'], speed: 0.4, up: 0.8, life: 0.35, size: 0.12, gravity: -0.5 });
      if (e.burnT > 0 && Math.random() < dt * 25 * fxScale) fx.emit(e.x, e.y + D.height * 0.6, e.z, 1, { color: ['#ff7a1a', '#ffd23a', '#ff3a1a'], speed: 1, life: 0.5, size: 0.25, gravity: -3 });
      if ((e.mar || e.gravyRootT > 0) && Math.random() < dt * 10 * fxScale) fx.emit(e.x, e.y + 0.15, e.z, 1, { color: e.gravyRootT > 0 ? ['#4d260b', '#8a4a1a', '#ffffff'] : '#2c1606', speed: 0.6, up: e.gravyRootT > 0 ? 1.5 : 0, life: 0.6, size: 0.18, gravity: e.gravyRootT > 0 ? -1 : 4 });
      if (e.stunT > 0 && Math.random() < dt * 10 * fxScale) fx.emit(e.x + Math.cos(t * 9) * 0.4, e.y + D.height + 0.25, e.z + Math.sin(t * 9) * 0.4, 1, { color: '#ffe14a', speed: 0.2, life: 0.4, size: 0.16, gravity: 0 });
      if ((e.elite || e.affix) && Math.random() < dt * 4 * fxScale) {
        const col = e.elite ? '#ffd21f' : AFFIXES[e.affix].color;
        fx.emit(e.x + (Math.random() - 0.5) * 0.7, e.y + 0.4 + Math.random() * D.height, e.z + (Math.random() - 0.5) * 0.7, 1, {
          color: [col, '#ffffff'], speed: 0.7, up: 0.9, life: 0.45, size: 0.15, gravity: -0.5,
        });
      }
      // health bar (always shown on damaged pests, Alpha Elites, or Affixed pests)
      const bar = v.bar;
      const showBar = e.hp < e.maxHp || !!e.elite || !!e.affix;
      if (bar.visible !== showBar) bar.visible = showBar;
      if (showBar) {
        bar.position.set(e.x, e.y + D.height * (e.elite ? 1.22 : 1) + 0.45, e.z);
        bar.quaternion.copy(camera.quaternion);
        const f = Math.max(0, e.hp / e.maxHp);
        bar.userData.fg.scale.x = f;
        if (f >= 0.99 && (e.elite || e.affix)) {
          bar.userData.fg.material.color.set(e.elite ? '#ffd21f' : AFFIXES[e.affix].color);
        } else {
          bar.userData.fg.material.color.setRGB(f < 0.5 ? 1 : 2 * (1 - f), f > 0.5 ? 1 : f * 2, 0.25);
        }
      }
    }
    for (const [id, v] of enemies) if (!seen.has(id)) {
      if (v._flashing) { setFlash(v.root, 0); v._flashing = false; }
      v.root.visible = false; v.root.rotation.set(0, 0, 0); v.bar.visible = false; if (v.shad) v.shad.visible = false;
      (enemyPool[v.type] || (enemyPool[v.type] = [])).push({ root: v.root, bar: v.bar, shad: v.shad });
      enemies.delete(id);
    }
    for (let i = fallingPests.length - 1; i >= 0; i--) {
      const fp = fallingPests[i];
      fp.t += dt;
      const th = fp.theme;
      if (fp.state === 'fall') {
        fp.vy -= 18 * dt;
        fp.x += fp.vx * dt; fp.y += fp.vy * dt; fp.z += fp.vz * dt;
        if (fp.v) {
          fp.v.root.position.set(fp.x, fp.y, fp.z);
          fp.v.root.rotation.set(fp.t * 9, fp.t * 7, fp.t * 11);
          const Pp = fp.v.root.userData.parts;
          if (Pp.legs) for (let li = 0; li < Pp.legs.length; li++) Pp.legs[li].rotation.x = Math.sin(fp.t * 28 + li * 2) * 1.1;
          if (Pp.wings) { Pp.wings[0].rotation.z = Math.sin(fp.t * 32) * 1.0; Pp.wings[1].rotation.z = -Math.sin(fp.t * 32) * 1.0; }
        }
        // Shark & Giant Compost Worm lunge up out of the pit to intercept the falling pest mid-air!
        if ((th === 'shark' || th === 'compost') && fp.actor) {
          const p = Math.min(1, fp.t / fp.lungeDur);
          const rise = Math.sin(p * Math.PI);
          const ay = -7.6 + rise * fp.lungeH;
          fp.actor.position.set(fp.x, ay, fp.z);
          fp.actor.rotation.y = Math.sin(fp.t * 6) * 0.25;
          if (th === 'shark' && fp.actor.userData.jaw) {
            fp.actor.userData.jaw.rotation.x = p < 0.48 ? 0.78 : Math.max(0, 0.78 * (1 - (p - 0.48) * 10));
          }
          if (!fp.caught && (p >= 0.48 || fp.y <= ay + 0.6)) {
            fp.caught = true;
            if (fp.v) {
              fp.v.root.visible = false; fp.v.root.rotation.set(0, 0, 0); fp.v.root.scale.setScalar(1);
              enemyPool[fp.type].push({ root: fp.v.root, bar: fp.v.bar });
              fp.v = null;
            }
            if (th === 'shark') {
              audio.play('splat', null, 0.08);
              fx.emit(fp.x, Math.max(-6.0, ay + 0.4), fp.z, 36, { color: ['#1ca8c9', '#7fe3ff', '#ffffff'], speed: 7.5, up: 5, life: 0.9, size: 0.28, gravity: 11 });
              spawnRing(fp.x, -6.0, fp.z, fp.kaiju ? 4.4 : 3.2, '#7fe3ff', 0.55);
              hud.floater(fp.kaiju ? 'MEGA SHARK CHOMP!' : ['CHOMP!', 'SHARK BAIT!', 'EEL SNACK!'][Math.floor(Math.random() * 3)], 'yeet', fp.x, Math.max(-5.2, ay + 1.2), fp.z);
            } else {
              audio.play('squelch', null, 0.08); audio.play('thud', null, 0.05);
              fx.emit(fp.x, Math.max(-6.5, ay + 0.4), fp.z, 34, { color: ['#3d2a17', '#6b5a2a', '#f2cf3a', '#e87a8a'], speed: 6.8, up: 4.8, life: 0.95, size: 0.28, gravity: 11 });
              spawnRing(fp.x, -6.6, fp.z, fp.kaiju ? 4.2 : 2.8, '#e87a8a', 0.55);
              hud.floater(fp.kaiju ? 'GIANT COMPOST WORM!!' : ['GULPED!', 'WORM FOOD!', 'COMPOSTED, BRO!'][Math.floor(Math.random() * 3)], 'yeet', fp.x, Math.max(-5.2, ay + 1.3), fp.z);
            }
          }
          if (p >= 1) {
            fp.actor.visible = false;
            fp.actorPool.push(fp.actor);
            fp.actor = null;
            if (fp.v) { fp.v.root.visible = false; fp.v.root.rotation.set(0, 0, 0); fp.v.root.scale.setScalar(1); enemyPool[fp.type].push({ root: fp.v.root, bar: fp.v.bar }); fp.v = null; }
            fallingPests.splice(i, 1);
          }
        } else if (fp.y <= -6.05 || fp.t > 1.2) {
          if (th === 'mud' && fp.v) {
            fp.state = 'melt';
            fp.meltT = 0;
            fp.y = -5.95;
            fp.v.root.rotation.set(0, fp.v.root.rotation.y, 0);
            audio.play('squelch', null, 0.08);
            fx.emit(fp.x, -6.0, fp.z, 20, { color: ['#6e5a4a', '#a88c6f', '#c9b83a'], speed: 4.5, up: 3, life: 0.8, size: 0.26, gravity: 9 });
            spawnRing(fp.x, -6.0, fp.z, 2.8, '#a88c6f', 0.65);
          } else {
            if (fp.v) {
              fp.v.root.visible = false; fp.v.root.rotation.set(0, 0, 0); fp.v.root.scale.setScalar(1);
              enemyPool[fp.type].push({ root: fp.v.root, bar: fp.v.bar });
              fp.v = null;
            }
            fallingPests.splice(i, 1);
            if (th === 'mulcher') {
              audio.play('clang', null, 0.08); audio.play('mowerChew', null, 0.06);
              fx.emit(fp.x, -6.3, fp.z, 36, { color: ['#ff8a1a', '#ffd21f', '#8a3e1f', '#ffffff'], speed: 8.5, up: 5.5, life: 0.85, size: 0.24, gravity: 12 });
              spawnRing(fp.x, -6.3, fp.z, 3.0, '#ff8a1a', 0.45);
              hud.floater(['SHREDDED!', 'MULCHED!', 'LAWN DART!'][Math.floor(Math.random() * 3)], 'yeet', fp.x, -5.0, fp.z);
              const cols = CHUNK_COLS[fp.type] || ['#ffffff', '#888888'];
              for (let c = 0; c < 7 && shredPool.length; c++) {
                const m = shredPool.pop();
                m.visible = true;
                m.material.color.set(cols[c % cols.length]);
                m.position.set(fp.x + (Math.random() - 0.5) * 0.5, -6.2, fp.z + (Math.random() - 0.5) * 0.5);
                m.scale.set(0.7 + Math.random() * 0.7, 0.6 + Math.random() * 0.6, 0.7 + Math.random() * 0.7);
                const ang = Math.random() * Math.PI * 2, spd = 2.5 + Math.random() * 5.5;
                shredChunks.push({ m, vx: Math.cos(ang) * spd, vy: 5 + Math.random() * 5, vz: Math.sin(ang) * spd, life: 0.9 });
              }
            } else {
              audio.play('splat', null, 0.08);
              fx.emit(fp.x, -6.4, fp.z, 28, { color: ['#3d2a17', '#6b5a2a', '#f2cf3a', '#e87a8a'], speed: 6, up: 4.5, life: 0.95, size: 0.28, gravity: 11 });
              spawnRing(fp.x, -6.6, fp.z, 2.6, '#8a9a3a', 0.5);
              hud.floater(['COMPOSTED!', 'WORM FOOD!', 'YEET!'][Math.floor(Math.random() * 3)], 'yeet', fp.x, -5.2, fp.z);
            }
          }
        }
      } else if (fp.state === 'melt') {
        fp.meltT += dt;
        const mp = Math.min(1, fp.meltT / 0.85);
        if (fp.v) {
          fp.v.root.position.set(fp.x, -5.95 - mp * 0.65, fp.z);
          fp.v.root.scale.set(1 + mp * 0.55, Math.max(0.06, 1 - mp * 0.94), 1 + mp * 0.55);
          const Pp = fp.v.root.userData.parts;
          if (Pp.wings) { Pp.wings[0].rotation.z = 0.6 + Math.sin(fp.meltT * 18) * 0.4; Pp.wings[1].rotation.z = -0.6 - Math.sin(fp.meltT * 18) * 0.4; }
        }
        if (Math.random() < dt * 16) fx.emit(fp.x + (Math.random() - 0.5) * 0.9, -5.98, fp.z + (Math.random() - 0.5) * 0.9, 1, { color: ['#7c6654', '#c9b83a', '#ffffff'], speed: 0.6, up: 1.5, life: 0.5, size: 0.22, gravity: -1 });
        if (!fp.waved && mp >= 0.45) {
          fp.waved = true;
          hud.floater(['GLOOP!', 'MUD BATH!', 'MELTED!'][Math.floor(Math.random() * 3)], 'yeet', fp.x, -5.0, fp.z);
        }
        if (mp >= 1) {
          if (fp.v) {
            fp.v.root.visible = false; fp.v.root.rotation.set(0, 0, 0); fp.v.root.scale.setScalar(1);
            enemyPool[fp.type].push({ root: fp.v.root, bar: fp.v.bar });
            fp.v = null;
          }
          fallingPests.splice(i, 1);
        }
      }
    }
    for (let i = shredChunks.length - 1; i >= 0; i--) {
      const sc = shredChunks[i];
      sc.life -= dt;
      sc.vy -= 18 * dt;
      sc.m.position.x += sc.vx * dt; sc.m.position.y += sc.vy * dt; sc.m.position.z += sc.vz * dt;
      sc.m.rotation.x += dt * 12; sc.m.rotation.z += dt * 15;
      if (sc.m.position.y < -6.85) { sc.m.position.y = -6.85; sc.vy = Math.abs(sc.vy) * 0.45; sc.vx *= 0.7; sc.vz *= 0.7; }
      if (sc.life <= 0) {
        sc.m.visible = false;
        shredPool.push(sc.m);
        shredChunks.splice(i, 1);
      }
    }
  }

  function syncTraps(dt, S) {
    trapSeen.clear();
    const seen = trapSeen;
    for (const tr of S.traps) {
      seen.add(tr.id);
      let R = traps.get(tr.id);
      if (!R) {
        R = makeTrap(tr.type);
        orientTrap(R, tr);
        scene.add(R); traps.set(tr.id, R);
      }
      const P = R.userData.parts, T = TRAP_BY_ID[tr.type];
      if (P.tiers) { P.tiers[0].visible = (tr.tier || 1) >= 2; P.tiers[1].visible = (tr.tier || 1) >= 3; }
      if (tr.type === 'barricade' && P.body) {
        const dmgRatio = 1 - Math.max(0, tr.hp) / (tr.maxHp || 180);
        P.body.rotation.z = dmgRatio * 0.14 * Math.sin(tr.id * 3.1);
        P.body.rotation.x = dmgRatio * 0.12;
      }
      P.gum.visible = tr.disabledT > 0 && !tr.audited;
      if (P.sticker) { P.sticker.visible = !!tr.audited; if (tr.audited) P.sticker.rotation.z = -0.12 + Math.sin(t * 6 + tr.id) * 0.05; }
      if (tr.disabledT > 0) P.gum.scale.setScalar(1 + Math.sin(t * 8) * 0.1);
      if (tr.type === 'wet') {
        const off = ((t * 1.35) % 0.52) - 0.26;
        P.arrows.position.set(tr.nx * off, 0.07, tr.nz * off);
      } else if (tr.type === 'marmite' && P.blobs) {
        P.blobs.forEach((b, i) => { b.scale.y = 0.28 + 0.12 * Math.sin(t * 2.5 + i * 1.1); });
      } else if (tr.type === 'sizzle') {
        const g = P.glow.material;
        if (tr.phase === 'warn') { g.opacity = 0.45 + 0.45 * Math.abs(Math.sin(t * 22)); g.color.set('#ff8a1a'); if (Math.random() < dt * 40) fx.emit(tr.x + (Math.random() - 0.5) * 1.6, tr.y + 0.3, tr.z + (Math.random() - 0.5) * 1.6, 1, { color: ['#ffffff', '#dddddd'], speed: 0.8, up: 2.5, life: 0.8, size: 0.4, gravity: -1, grow: 0.8, alpha: 0.6 }); }
        else { g.opacity = tr.cd > 0 ? 0.12 : 0.22 + 0.06 * Math.sin(t * 5 + tr.id); g.color.set('#ff5a1a'); }
      } else if (tr.type === 'jandal') {
        const cd = T.cd - tr.cd;
        let a = 0;
        if (tr.fired && cd < 0.08) a = -1.3 * (cd / 0.08);
        else if (tr.fired && cd < 0.6) a = -1.3 * (1 - (cd - 0.08) / 0.52);
        P.arm.rotation.x = a;
        P.loaded.visible = !tr.fired || cd > T.cd * 0.65; // the jandal is in the air; a fresh one pops in when reloaded
        if (P.loaded.visible && tr.fired && cd < T.cd * 0.65 + 0.15) P.loaded.scale.setScalar(Math.min(1, (cd - T.cd * 0.65) / 0.15 + 0.01)); else P.loaded.scale.setScalar(1);
      } else if (tr.type === 'catapult') {
        const since = T.cd - tr.cd;
        let a = 0;
        if (tr.phase === 'drop') a = -0.04;
        else if (tr.fired && since < 0.1) a = 1.25 * (since / 0.1);
        else if (tr.fired && since < 1.2) a = 1.25 * (1 - (since - 0.1) / 1.1);
        P.lid.rotation.z = a;
        P.arrows.position.x = ((t * 1.35) % 0.52) - 0.26;
      } else if (tr.type === 'zapper') {
        const since = T.cd - tr.cd;
        P.wireMat.emissiveIntensity = tr.fired && since < 0.25 ? 6 * (1 - since / 0.25) : 0.15 + 0.15 * Math.max(0, Math.sin(t * 9 + tr.id));
        if (tr.cd <= 0 && Math.random() < dt * 3) fx.emit(tr.x + tr.wnx * 0.2 + (Math.random() - 0.5) * 1.6 * Math.abs(tr.wnz), tr.y + (Math.floor(Math.random() * 3) - 1) * 0.45, tr.z + tr.wnz * 0.2 + (Math.random() - 0.5) * 1.6 * Math.abs(tr.wnx), 2, { color: ['#cfefff', '#66ccff'], speed: 1.2, life: 0.18, size: 0.08, gravity: 0 });
      } else if (tr.type === 'stomper') {
        const bottom = -(tr.y - tr.floor) + 0.9;
        let y = -0.3;
        if (tr.phase === 'drop') { const p = 1 - Math.max(0, tr.pt) / T.delay; y = -0.3 + (bottom + 0.3) * p * p; }
        else if (tr.fired) { const since = T.cd - tr.cd; if (since < 0.15) y = bottom; else if (since < 0.9) y = bottom + (-0.3 - bottom) * ((since - 0.15) / 0.75); }
        P.drop.position.y = y;
        P.piston.scale.y = Math.max(0.05, -y - 0.2);
      } else if (tr.type === 'gate') {
        const bottom = -(tr.y - tr.floor) + 0.12;
        let y = -0.25;
        if (tr.phase === 'drop') { const p = 1 - Math.max(0, tr.pt) / T.delay; y = -0.25 + (bottom + 0.25) * p * p; }
        else if (tr.fired) {
          const since = T.cd - tr.cd;
          if (since < 0.45) y = bottom;
          else if (since < 2.2) y = bottom + (-0.25 - bottom) * ((since - 0.45) / 1.75);
        }
        P.drop.position.y = y;
        for (const w of P.wires) w.scale.y = Math.max(0.01, -y);
      } else if (tr.type === 'hoist' && P.head) {
        const fast = tr.fired && (T.cd - tr.cd) < 0.25;
        P.head.rotation.y += dt * (fast ? 16 : 4.5);
      } else if (tr.type === 'laserkiwi' && P.head && tr.aimYaw !== undefined) {
        let dy = (tr.aimYaw - P.head.rotation.y) % (Math.PI * 2);
        if (dy > Math.PI) dy -= Math.PI * 2; if (dy < -Math.PI) dy += Math.PI * 2;
        P.head.rotation.y += dy * Math.min(1, dt * 14);
      }
    }
    for (const [id, R] of traps) if (!seen.has(id)) { scene.remove(R); traps.delete(id); }
  }

  function orientTrap(R, tr) {
    R.position.set(tr.x, tr.y, tr.z);
    if (tr.mount === 'wall') {
      R.rotation.y = Math.atan2(-tr.wnx, -tr.wnz);
      const P = R.userData.parts;
      if (P.arm) { P.arm.rotation.order = 'YXZ'; P.arm.rotation.y = -Math.atan2(tr.wnx * tr.nz - tr.wnz * tr.nx, tr.wnx * tr.nx + tr.wnz * tr.nz); }
    } else if (tr.type === 'wet') {
      R.userData.parts.arrows.rotation.y = Math.atan2(-tr.nz, tr.nx);
    } else if (tr.type === 'catapult') {
      R.rotation.y = Math.atan2(-tr.nz, tr.nx); // local +X = launch direction
    }
  }

  // ------------------------------------------------------------------ build ghost
  function updateGhost(ctl, q) {
    for (const k in ghosts) ghosts[k].visible = false;
    ghostZone.visible = false;
    if (!ctl.build || !q || !q.hit) return;
    const T = TRAPS[ctl.trap];
    let g = ghosts[T.id];
    if (!g) { g = ghosts[T.id] = makeGhost(T.id); scene.add(g); }
    const valid = q.ok;
    g.userData.setOk(valid);
    ghostZoneMat.color.set(valid ? '#4dff7a' : '#ff3b3b');
    g.visible = true;
    if (q.key || q.ok) {
      orientTrap(g, { ...q, wnx: q.wnx || 0, wnz: q.wnz || 0, type: T.id, mount: T.mount });
      const pulse = 1 + Math.sin(t * 8) * 0.02;
      g.scale.setScalar(pulse);
      if (g.userData.dirGroup) {
        const dg = g.userData.dirGroup;
        if (T.id === 'jandal') {
          // point the ghost chevrons along the actual rotated jandal launch vector (q.nx, q.nz)
          const ang = Math.atan2(q.wnx * q.nz - q.wnz * q.nx, q.wnx * q.nx + q.wnz * q.nz);
          dg.rotation.set(0, Math.PI / 2 - ang, 0);
          dg.position.set(0, -0.35, -0.55 - ((t * 1.4) % 0.45));
        } else {
          dg.position.x = ((t * 1.6) % 0.5) - 0.15;
        }
      }
      // trigger zone preview for wall / ceiling traps
      if (T.mount === 'wall' && q.floor !== undefined) {
        const reach = T.reach;
        const dx = T.id === 'jandal' ? q.nx : q.wnx;
        const dz = T.id === 'jandal' ? q.nz : q.wnz;
        ghostZone.visible = true;
        ghostZone.scale.set(2.6, reach, 1);
        ghostZone.position.set(q.x + dx * reach / 2, q.floor + 0.04, q.z + dz * reach / 2);
        ghostZone.rotation.set(-Math.PI / 2, 0, Math.atan2(dx, dz));
      } else if (T.mount === 'ceil' && q.floor !== undefined) {
        ghostZone.visible = true; ghostZone.scale.set(2.8, 2.8, 1); ghostZone.position.set(q.x, q.floor + 0.04, q.z); ghostZone.rotation.set(-Math.PI / 2, 0, 0);
      }
    } else {
      g.position.set(q.x, q.y, q.z); g.rotation.set(0, 0, 0); g.scale.setScalar(0.8);
    }
  }

  // ------------------------------------------------------------------ events → fx / audio / hud
  const evMap = new Map();
  let evMapBuilt = false;
  function enemyById(S, id) {
    if (!evMapBuilt) { evMapBuilt = true; for (const q of S.enemies) evMap.set(q.id, q); }
    return evMap.get(id);
  }
  function handle(events, S) {
    if (!events.length) return;
    evMap.clear(); evMapBuilt = false;
    let hitFx = 10, floaters = 10;
    for (const e of events) {
      switch (e.type) {
        case 'fire':
          muzzleT = 0.065; muzzleKind = e.w;
          audio.play(e.w === 'pie' || e.w === 'gravyShot' ? 'pie' : 'fizz', null, 0.05);
          fx.emit(e.x + e.dx * 0.2, e.y + e.dy * 0.2, e.z + e.dz * 0.2, e.w === 'pie' ? 6 : 4, { color: e.w === 'pie' || e.w === 'gravyShot' ? ['#ffffff', '#d2903d'] : ['#fff7b0', '#e8ffd0', '#ffffff'], dir: [e.dx, e.dy, e.dz], speed: 4, life: 0.3, size: 0.14, gravity: 1, cone: 0.5 });
          cam.kick += e.w === 'pie' || e.w === 'canBomb' || e.w === 'gravyShot' ? 2.5 : CAMERA.fireKick * 0.6; cam.recoil += e.w === 'pie' || e.w === 'canBomb' || e.w === 'gravyShot' ? 2.2 : 0.45;
          break;
        case 'canShake':
          audio.play('fizz', Math.round(e.pct * 10), 0.06);
          fx.emit(e.x, e.y + 0.35, e.z, 3, { color: e.over ? ['#ff5a1a', '#ffd21f'] : ['#fff7b0', '#ffd21f', '#ffffff'], speed: 2.2, up: 1.5, life: 0.28, size: 0.13, gravity: 2 });
          break;
        case 'canOverShake':
          audio.play('raiderBoom', null, 0.1);
          cam.shake = Math.max(cam.shake, 0.25);
          fx.emit(e.x, e.y + 0.2, e.z, 32, { color: ['#fff7b0', '#ffd21f', '#ffffff', '#ff9a1a'], speed: 7, up: 3.5, life: 0.75, size: 0.22, gravity: 8 });
          bazzaSay('Aw, bugger!', true);
          hud.floater('OVER-SHAKEN!', 'yeet', e.x, e.y + 0.8, e.z);
          break;
        case 'canBoom':
          audio.play('raiderBoom', null, 0.08);
          cam.shake = Math.max(cam.shake, 0.16 + (e.charge || 0) * 0.18);
          fx.emit(e.x, e.y + 0.4, e.z, Math.round(26 + (e.charge || 0) * 28), { color: ['#fff7b0', '#f2c41f', '#ffd21f', '#ffffff'], speed: 7 + (e.charge || 0) * 4, up: 4, life: 0.85, size: 0.24, gravity: 9 });
          spawnRing(e.x, Math.max(0, heightAt(e.x, e.z, e.y + 0.5, 0.2)), e.z, e.r || 3.5, '#ffd21f', 0.42);
          hud.floater((e.charge || 0) >= 0.9 ? 'MAX FIZZ BOOM!' : 'FIZZ BOOM!', 'crit', e.x, e.y + 1.2, e.z);
          break;
        case 'gravySplash':
          audio.play('splat', null, 0.06);
          fx.emit(e.x, e.y + 0.2, e.z, 28, { color: ['#4d260b', '#8a4a1a', '#d8b46a', '#ffffff'], speed: 5.5, up: 2.8, life: 0.8, size: 0.25, gravity: 10 });
          spawnRing(e.x, e.y, e.z, 3.4, '#8a4a1a', 0.48);
          hud.floater('GRAVY ROOT 3s!', 'trap', e.x, e.y + 1.0, e.z);
          break;
        case 'gravySizzle':
          fx.emit(e.x, e.y, e.z, 4, { color: ['#ffffff', '#ffaa3a', '#6b3a16'], speed: 1.8, up: 2, life: 0.45, size: 0.16, gravity: -1.5 });
          break;
        case 'armorHit':
          fx.emit(e.x, e.y, e.z, 5, { color: ['#d8e2ec', '#ffd21f'], speed: 4, life: 0.3, size: 0.12, gravity: 8 });
          break;
        case 'bossWarn': {
          audio.play('horn');
          const m = S.enemies.find((q) => q.id === e.id);
          if (m) pestSay(m, 'HAVE YOU GOT RESOURCE CONSENT FOR THIS DECK?!');
          break;
        }
        case 'bossShock':
          audio.play('thud', null, 0.15);
          cam.shake = Math.max(cam.shake, 0.25);
          fx.emit(e.x, e.y + 0.4, e.z, 36, { color: ['#d82020', '#ffffff', '#ffd21f'], speed: 8.5, up: 2.5, life: 0.7, size: 0.26, gravity: 5 });
          spawnRing(e.x, Math.max(0, heightAt(e.x, e.z, e.y + 0.5, 0.2)), e.z, e.r || 6.5, '#ff2e2e', 0.52);
          hud.floater('STOP WORK!', 'yeet', e.x, e.y + 2.4, e.z);
          break;
        case 'shieldBlock':
          audio.play('clang', null, 0.08);
          fx.emit(e.x, e.y, e.z, 8, { color: ['#d8e2ec', '#ffffff', '#ffd21f'], speed: 4.5, life: 0.3, size: 0.12, gravity: 7 });
          hud.floater('CLIPBOARD!', 'trap', e.x, e.y + 0.5, e.z);
          break;
        case 'shieldBreak': {
          audio.play('crit', null, 0.06);
          const m = enemyById(S, e.id);
          if (m) pestSay(m, 'OI! MY CLIPBOARD!!');
          hud.floater('OFF BALANCE!', 'crit', e.x, e.y + 0.8, e.z);
          break;
        }
        case 'ticketVolley': {
          audio.play('squawk', null, 0.1);
          const m = enemyById(S, e.id);
          if (m && Math.random() < 0.65) pestSay(m, 'SECTION 42 INFRINGEMENT! PAYABLE IN SHRAPNEL!');
          break;
        }
        case 'demolishShot': {
          audio.play('thud', null, 0.08);
          const m = enemyById(S, e.id);
          if (m) pestSay(m, ['DEMOLITION ORDER ISSUED!', 'NO CONSENT — KNOCK IT DOWN!', 'SECTION 124 — CONDEMNED!'][Math.floor(Math.random() * 3)]);
          fx.emit(e.x, e.y, e.z, 12, { color: ['#ff2e2e', '#ffd21f', '#ffffff'], speed: 4, up: 1.5, life: 0.4, size: 0.18, gravity: 4 });
          hud.floater('DEMOLITION ORDER!', 'yeet', e.x, e.y + 0.9, e.z);
          break;
        }
        case 'redTape':
          audio.play('paper', null, 0.1);
          hud.floater(e.heavy ? 'CONDEMNED! (SLOW)' : 'RED TAPED! (SLOW)', 'yeet', e.x, e.y + 0.4, e.z);
          fx.emit(e.x, e.y, e.z, e.heavy ? 18 : 10, { color: e.heavy ? ['#ff2e2e', '#ffd21f', '#ffffff'] : ['#ff3b3b', '#ffffff'], speed: e.heavy ? 4.5 : 3, life: 0.55, size: e.heavy ? 0.2 : 0.16, gravity: 4 });
          if (e.heavy) cam.shake = Math.max(cam.shake, 0.14);
          break;
        case 'magpieDive': {
          audio.play('squawk', null, 0.05);
          const m = enemyById(S, e.id);
          if (m) pestSay(m, ['SWOOPING SEASON!', 'CLACK-CLACK!', 'WATCH THE HELMET!'][Math.floor(Math.random() * 3)]);
          break;
        }
        case 'hit':
          if (e.src === 'fizz' || e.src === 'pie') hitMark = 0.12;
          if (e.dmg >= 1) {
            if (floaters-- > 0) hud.floater(String(Math.round(e.dmg)), e.crit ? 'crit' : (e.src in TRAP_BY_ID ? 'trap' : ''), e.x, e.y, e.z);
            audio.play(e.crit ? 'crit' : 'hit', null, 0.04);
            if (e.crit) cam.shake = Math.max(cam.shake, 0.13);
            else if (e.etype === 'boss' || e.etype === 'ute') cam.shake = Math.max(cam.shake, 0.14);
            if (hitFx-- > 0) {
              const kf = KILL_FX[e.etype];
              fx.emit(e.x, e.y, e.z, e.crit ? 8 : 3, { color: kf.color, speed: 3, life: 0.5, size: 0.15, gravity: 6 });
            }
          }
          if (e.crit && floaters-- > 0) hud.floater('CRACKER!', 'crit', e.x, e.y + 0.5, e.z);
          break;
        case 'kill': {
          const kf = KILL_FX[e.etype];
          fx.emit(e.x, e.y + 0.6, e.z, kf.n, { ...kf, life: 1.1, up: 2 });
          if (e.etype === 'mower') { fx.emit(e.x, e.y + 0.8, e.z, 24, { color: ['#444', '#666', '#888'], speed: 3, life: 1.6, size: 0.6, gravity: -1.5, grow: 1, alpha: 0.7 }); cam.shake = 0.25; }
          else if (e.etype === 'boss' || e.etype === 'ute' || killChain >= 2) cam.shake = Math.max(cam.shake, 0.11);
          audio.play(DIE_SFX[e.etype], null, 0.05);
          killChain++; killChainT = 3; if (killChain === 4 || killChain === 8) bazzaSay(killChain === 8 ? 'UNSTOPPABLE, BRO!' : BAZZA_HYPE, true);
          if (e.how !== 'pit') hud.floater('+' + e.bounty + (e.mult > 1 ? ` ×${e.mult}` : ''), e.mult > 1 ? 'crit' : 'money', e.x, e.y + 1.4, e.z);
          break;
        }
        case 'yeet': {
          audio.play('yeet', null, 0.1);
          const th = e.theme || 'compost';
          const v = enemies.get(e.id);
          const lines = e.etype === 'boss'
            ? ['THIS PIT IS UNCONSENTED!!', 'MY CLIPBOARD!!']
            : th === 'shark' ? ['NOT THE SHARKS!!', 'EELS?! NOOOO!', 'I CAN\'T SWIM, BRO!']
            : th === 'mud' ? ['MUD IN ME EYES!', 'NOT THE ROTORUA SPA!', 'SO WARM... WAIT NO!']
            : th === 'mulcher' ? ['WATCH THE BLADES!!', 'NOT THE LAWNMOWER!!', 'AAAHHH MY FEATHERS!']
            : ['TELL MUM I LOVE CHIPS!', 'BANANA PEELS?!', 'EEWWW COMPOST!'];
          const line = lines[Math.floor(Math.random() * lines.length)];
          if (v) {
            enemies.delete(e.id);
            v.bar.visible = false;
            const kaiju = Math.random() < 0.35 || e.etype === 'boss' || e.etype === 'mower';
            const actorPool = th === 'shark' ? sharkPool : th === 'compost' ? wormPool : null;
            const actor = actorPool && actorPool.length ? actorPool.pop() : null;
            if (actor) {
              actor.visible = true;
              actor.scale.setScalar(kaiju ? 1.8 : 1.05);
              actor.position.set(e.x, -7.6, e.z);
            }
            const fp = {
              v, type: e.etype, x: e.x, y: e.y, z: e.z, vx: (e.vx || 0) * 0.4, vy: Math.min(-2, e.vy || -2), vz: (e.vz || 0) * 0.4,
              theme: th, state: 'fall', t: 0, kaiju, actor, actorPool,
              lungeDur: kaiju ? 1.05 : 0.75, lungeH: kaiju ? 6.2 : 3.4, caught: false, waved: false,
            };
            fallingPests.push(fp);
            hud.speech(line, () => (fp.v && fp.t <= 1.2 ? { x: fp.x, y: fp.y + 1.4, z: fp.z } : null), 'pest', 1.2);
          } else {
            hud.floater('YEET!', 'yeet', e.x, -1.5, e.z);
            fx.emit(e.x, -6.6, e.z, 22, { color: ['#3d2a17', '#6b5a2a', '#c9a227', '#8a9a3a'], speed: 5, up: 4, life: 1, size: 0.3, gravity: 12 });
          }
          break;
        }
        case 'combo':
          hud.callout(e.text, `${e.chain}  +${e.bonus}`);
          if (e.n >= 3 || Math.random() < 0.3) bazzaSay(BAZZA_HYPE);
          audio.play('combo', e.n, 0.08);
          hud.floater(`${e.n}-HIT COMBO`, 'crit', e.x, e.y + 2, e.z);
          break;
        case 'synergy':
          if (floaters-- > 0) hud.floater(e.text, 'crit', e.x, e.y, e.z);
          fx.emit(e.x, e.y - 0.3, e.z, 10, { color: [e.color || '#ffd21f', '#ffffff'], speed: 4.5, up: 2, life: 0.45, size: 0.16, gravity: 5 });
          break;
        case 'envHazard':
          if (e.kind === 'bbq') {
            audio.play('raiderBoom', null, 0.08);
            cam.shake = Math.max(cam.shake, 0.28);
            fx.emit(e.x, e.y + 0.5, e.z, 44, { color: ['#ff5a1a', '#ffd21f', '#ffffff', '#333333'], speed: 8.5, up: 4.5, life: 0.9, size: 0.28, gravity: 9 });
            spawnRing(e.x, e.y, e.z, 4.6, '#ff5a1a', 0.48);
            hud.floater('BBQ KABOOM!', 'crit', e.x, e.y + 1.8, e.z);
          } else if (e.kind === 'wasp') {
            audio.play('squawk', null, 0.08);
            fx.emit(e.x, e.y + 1.2, e.z, 36, { color: ['#ffd21f', '#1a1a1a', '#ff8a1a'], speed: 6, up: 2.5, life: 1.0, size: 0.18, gravity: 1 });
            spawnRing(e.x, e.y, e.z, 4.2, '#ffd21f', 0.5);
            hud.floater('WASP SWARM!', 'crit', e.x, e.y + 1.8, e.z);
          } else {
            audio.play('zap', null, 0.08);
            for (const g of e.targets || []) bolt(e.x, e.y + 0.25, e.z, g.x, g.y, g.z, '#38d8ff', 0.35);
            fx.emit(e.x, e.y + 0.3, e.z, 28, { color: ['#38d8ff', '#cfefff', '#ffffff'], speed: 6.5, up: 3, life: 0.55, size: 0.2, gravity: 4 });
            spawnRing(e.x, e.y, e.z, 5.0, '#38d8ff', 0.42);
            hud.floater('LIVE WIRE ZAP!', 'crit', e.x, e.y + 1.8, e.z);
          }
          break;
        case 'portal':
          audio.play('swap', null, 0.06);
          fx.emit(e.x, e.y + 0.8, e.z, 22, { color: [e.color || '#38d8ff', '#ffffff'], speed: 4.5, up: 2.5, life: 0.55, size: 0.2, gravity: -1 });
          fx.emit(e.tx, e.ty + 0.8, e.tz, 22, { color: [e.color || '#38d8ff', '#ffffff'], speed: 4.5, up: 2.5, life: 0.55, size: 0.2, gravity: -1 });
          hud.floater(e.who === 'pest' ? 'WARPED BACK!' : 'PORTAL!', 'crit', e.tx, e.ty + 1.8, e.tz);
          break;
        case 'pickup': audio.play('coin', null, 0.05); if (floaters-- > 0) hud.floater('+' + e.v, 'money', e.x, e.y + 0.4, e.z); break;
        case 'trap': trapEvent(e); break;
        case 'fridge': {
          onFridgeSteal && onFridgeSteal();
          audio.play('fridge', null, 0.1);
          audio.play('laugh', null, 0.14);
          const name = ENEMIES[e.etype].name;
          hud.toast(`Yeah, nah! A ${name} nicked ${e.dmg} beer${e.dmg > 1 ? 's' : ''} (${e.left} left)`, 'deny');
          const m = enemyById(S, e.id);
          const laughs = e.etype === 'gull' ? ['MWAHAHAHA! MINE!!', 'AHAHA! CHUR FOR THE TINNY!'] : e.etype === 'possum' ? ['LOOOOL! COLD ONE SECURED!', 'AHAHAHA! CHEAP AS, BRO!'] : ['MWAHAHA! SKOL!!', 'AHAHA! YEAH NAH, OURS!'];
          const line = laughs[Math.floor(Math.random() * laughs.length)];
          if (m) pestSay(m, line);
          else hud.speech(line, () => ({ x: S.layout.goal.x, y: 3, z: S.layout.goal.z }), 'pest', 2.2);
          bazzaSay(['OI! GET BACK HERE!', 'NOT ME BEERS!!', 'Yeah, nah!'], false);
          hud.floater(`-${e.dmg} 🍺 HAHAHA!`, 'yeet', S.layout.goal.x, 2.6, S.layout.goal.z + 1);
          fx.emit(S.layout.goal.x, 1.5, S.layout.goal.z + 1, 18, { color: ['#ffd21f', '#ffffff', '#7fe3ff'], speed: 5, up: 3, life: 0.9, size: 0.22, gravity: 8 });
          break;
        }
        case 'waveStart': audio.play('horn'); hud.banner(`WAVE ${e.wave + 1}: ${e.name.toUpperCase()}`, e.mutator ? `⚡ ${e.mutator.name} — ${e.mutator.desc}` : 'Here they come — chuck another sausage on!', e.mutator ? e.mutator.color : '#ffd21f'); break;
        case 'levelClear': audio.play('win'); hud.banner(`LEVEL ${e.level} SORTED!`, 'Chucking the traps in the ute — new bach incoming…', '#4dff7a'); break;
        case 'levelStart': audio.play('horn'); hud.banner(`LEVEL ${e.level}: ${e.name}`, e.intro || (S.layout.forks ? 'Watch the forks — they\'ll take the scenic tiki tour!' : 'Hold the deck and guard the cold ones!'), '#ffd21f'); hud.toast(`Traps refunded: +${e.refund} shrapnel · fridge restocked from the dairy`); break;
        case 'waveClear': audio.play('clear'); hud.banner('WAVE CLEARED — CHUR!', `+${e.bonus} shrapnel · build up, then press G`, '#4dff7a'); break;
        case 'playerHurt': hud.hurt(); audio.play('hurt', null, 0.1); if (Math.random() < 0.5) bazzaSay(BAZZA_HURT); cam.shake = Math.max(cam.shake, 0.08); break;
        case 'playerDead': {
          hud.toast('Do you still have that Ghost Chip Bro — Respawning…', 'deny');
          ghostActive = true; ghostT = 0; ghostBaseY = Math.max(-0.5, S.player.y + 0.35); ghostYaw = S.player.yaw;
          bazzaGhost.position.set(S.player.x, ghostBaseY, S.player.z);
          bazzaGhost.rotation.y = ghostYaw;
          bazzaGhost.scale.set(1, 1, 1);
          ghostMat.opacity = 0.82; ghostCapMat.opacity = 0.85; ghostEyeMat.opacity = 0.9;
          bazzaGhost.visible = true;
          fx.emit(S.player.x, Math.max(0.2, S.player.y + 1.0), S.player.z, 26, { color: ['#aaf8ff', '#ffffff', '#6ef7ff'], speed: 4.5, up: 3.2, life: 0.85, size: 0.24, gravity: -1.4 });
          break;
        }
        case 'respawn': hud.toast(e.text); break;
        case 'msg': hud.toast(e.text); break;
        case 'deny': hud.toast(e.text, 'deny'); audio.play('deny', null, 0.2); break;
        case 'cone': audio.play('cone', null, 0.1); break;
        case 'coneHit': fx.emit(e.x, e.y, e.z, 10, { color: ['#7a4a22', '#4a2a10'], speed: 3, life: 0.5, size: 0.15, gravity: 9 }); break;
        case 'dogDeploy':
          audio.play('squawk', null, 0.08);
          fx.emit(e.x, e.y, e.z, 14, { color: ['#ffffff', '#1b1d22', '#ffd21f'], speed: 4, up: 2.5, life: 0.6, size: 0.18, gravity: 7 });
          hud.floater('SHEEPDOG PIP!', 'trap', e.x, e.y + 1.4, e.z);
          break;
        case 'uteDestroyed':
          uteWreck.position.set(e.x, e.y, e.z);
          uteWreck.rotation.set(0.08, e.yaw, 0.22);
          uteWreck.visible = true;
          bushie.position.set(e.x + 1.8, e.y, e.z + 0.6);
          bushie.lookAt(e.x, e.y + 0.6, e.z);
          bushie.visible = true;
          wreckT = 4.2; wreckCamT = 1.9;
          audio.duck(true);
          setTimeout(() => audio.duck(false), 2400);
          setTimeout(() => audio.play('bugger', null, 0.1), 360);
          hud.banner('Bugger.', 'The Good Keen Bushie surveys the wreck', '#ff6a3d');
          hud.speech('Bugger.', () => bushie.visible ? { x: bushie.position.x, y: bushie.position.y + 2.0, z: bushie.position.z } : null, 'bazza', 3.4);
          break;
        case 'impact':
          if (e.w === 'demolish') {
            audio.play('thud', null, 0.08);
            fx.emit(e.x, e.y + 0.1, e.z, 16, { color: ['#ff2e2e', '#ffd21f', '#ffffff'], speed: 4.5, up: 2.2, life: 0.5, size: 0.2, gravity: 8 });
          } else if (e.w === 'ticket') {
            fx.emit(e.x, e.y + 0.05, e.z, 7, { color: ['#ff3b3b', '#ffd21f', '#ffffff'], speed: 3, up: 1.5, life: 0.4, size: 0.14, gravity: 7 });
          } else {
            fx.emit(e.x, e.y + 0.05, e.z, e.w === 'cone' ? 6 : 5, { color: e.w === 'cone' ? ['#7a4a22', '#4a2a10'] : ['#fff7b0', '#ffffff', '#e0ffb0'], speed: 2.5, up: 1.5, life: 0.4, size: 0.12, gravity: 8 });
            if (e.w !== 'cone') audio.play('impact', null, 0.05);
          }
          break;
        case 'splash':
          audio.play('splat', null, 0.05);
          fx.emit(e.x, e.y + 0.2, e.z, 30, { color: ['#d2903d', '#8a4a1a', '#5a2d0c', '#f2d6a0'], speed: 6, up: 3, life: 0.8, size: 0.24, gravity: 12 });
          cam.shake = Math.max(cam.shake, 0.05);
          break;
        case 'squawk': if (t - lastSquawk > 0.7) { lastSquawk = t; audio.play('squawk'); } break;
        case 'spawn':
          fx.emit(e.x, 0.3, e.z, e.elite ? 14 : 8, { color: e.elite ? ['#ffd21f', '#ffffff'] : ['#d8d2bf', '#aaaaaa'], speed: e.elite ? 3 : 2, life: 0.6, size: 0.4, gravity: 0, grow: 0.5, alpha: 0.6 });
          if (e.elite && floaters-- > 0) hud.floater('ALPHA!', 'crit', e.x, 1.8, e.z);
          else if (e.affix && floaters-- > 0) hud.floater(AFFIXES[e.affix].label, 'trap', e.x, 1.6, e.z);
          break;
        case 'land': fx.emit(e.x, e.y + 0.1, e.z, e.etype === 'mower' ? 14 : 6, { color: ['#c8b89a', '#8a7a5a'], speed: 2.5, life: 0.6, size: 0.35, gravity: 1, grow: 0.5, alpha: 0.6 }); break;
        case 'jandalHit': audio.play('slap', null, 0.04); hud.floater('SLAP!', 'trap', e.x, e.y + 0.6, e.z); fx.emit(e.x, e.y, e.z, 10, { color: ['#ffffff', '#2f6ff0'], speed: 4, life: 0.4, size: 0.15, gravity: 5 }); cam.shake = Math.max(cam.shake, 0.04); break;
        case 'jandalLand': audio.play('thud', null, 0.08); fx.emit(e.x, e.y + 0.05, e.z, 6, { color: ['#c8b89a', '#8a7a5a'], speed: 1.5, life: 0.5, size: 0.3, gravity: 1, grow: 0.4, alpha: 0.6 }); break;
        case 'dodge': {
          const lines = { swoop: ['MIIIINE!', 'Tally-ho!', 'Swooping in!'], jump: ['Nice try!', 'Hup!', 'Too slow, bro', 'Parkour!'], step: ['Nah yeah, nah', 'Saw that coming', 'Not today!'], dash: ['YOINK!', 'Missed me!', 'Ha!'], reroute: ['Other way, lads!', 'Shortcut!', 'Nah, round the back'] }[e.kind];
          const label = { swoop: 'SWOOP!', jump: 'JUMPED!', step: 'SIDESTEP!', dash: 'DODGED!', reroute: 'REROUTE!' }[e.kind];
          hud.floater(label, 'yeet', e.x, e.y + 1.8, e.z);
          const m = enemyById(S, e.id);
          if (m && (e.kind !== 'reroute' || Math.random() < 0.5)) pestSay(m, lines[Math.floor(Math.random() * lines.length)]);
          audio.play(e.kind === 'jump' ? 'jump' : 'dash', null, 0.15);
          if (e.kind !== 'reroute' && Math.random() < 0.25) bazzaSay(['Oi, cheater!', 'They\'re learning!', 'Clever little...', 'That\'s not fair!']);
          break;
        }
        case 'raiderShout': {
          audio.play('raiderRev', null, 0.1);
          const m = enemyById(S, e.id);
          const shouts = ['BAAAA-CHUR BRO!', 'BAAAA! PIE RUN!', 'BAAAA-OUTTA THE WAY!', 'BAAAA! BRAKES ARE COOKED!'];
          if (m) pestSay(m, shouts[Math.floor(Math.random() * shouts.length)]);
          hud.floater('BAAAA-CHUR BRO!', 'yeet', e.x, (e.y || 0) + 2.0, e.z);
          break;
        }
        case 'raiderBoom': {
          audio.play('raiderBoom', null, 0.08);
          cam.shake = Math.max(cam.shake, 0.35);
          cam.kick += 4;
          // cloud of singed wool, molten pie gravy, and flying energy cans!
          fx.emit(e.x, e.y + 0.8, e.z, 55, { color: ['#dfd5ba', '#2a2622', '#8a4a1a', '#f2c249', '#22dd44', '#cfd4da'], speed: 9.5, up: 5, life: 1.15, size: 0.3, gravity: 11 });
          spawnRing(e.x, Math.max(0, heightAt(e.x, e.z, e.y + 0.5, 0.2)), e.z, 4.8, '#ff5a1a', 0.48);
          hud.floater(e.trapped ? 'WOOL-SPLOSION! +35' : 'WOOL-SPLOSION!', 'crit', e.x, e.y + 1.8, e.z);
          bazzaSay(['SINGED WOOL EVERYWHERE!', 'MY PIES!!', 'WHOA, ANGRY RAM!'][Math.floor(Math.random() * 3)], true);
          break;
        }
        case 'possumYoink': {
          audio.play('giggle', null, 0.08);
          const m = enemyById(S, e.id);
          if (m) pestSay(m, e.fromPlayer ? ['Tax refund, bro!', 'Yoink! Cheers!', 'Look after ya shrapnel!'][Math.floor(Math.random() * 3)] : ['Mine now!', 'Into the swag!'][Math.floor(Math.random() * 2)]);
          if (e.fromPlayer) hud.floater('-' + e.v, 'yeet', e.x, e.y, e.z);
          break;
        }
        case 'possumPinata':
          audio.play('pickup', null, 0.04);
          hud.floater('SWAG PIÑATA! +' + e.v, 'money', e.x, e.y + 0.4, e.z);
          fx.emit(e.x, e.y, e.z, 22, { color: ['#ffd21f', '#e0c090', '#ffffff'], speed: 6.5, up: 3, life: 0.75, size: 0.2, gravity: 9 });
          break;
        case 'possumHeadlight': {
          audio.play('squawk', null, 0.08);
          const m = enemyById(S, e.id);
          if (m) pestSay(m, ['WOT?!', 'MY EYES!!', 'DON\'T SHINE THAT AT ME!'][Math.floor(Math.random() * 3)]);
          hud.floater('HEADLIGHTS!', 'crit', e.x, e.y + 0.4, e.z);
          break;
        }
        case 'shamanChant': {
          audio.play('shamanChant', null, 0.3);
          const m = enemyById(S, e.id);
          if (m) pestSay(m, ['KAWHAKI SPIRITS!', 'POUNAMU SHIELD!', 'CAN\'T TOUCH US, BRO!'][Math.floor(Math.random() * 3)]);
          break;
        }
        case 'shieldDeflect':
          audio.play('ricochet', null, 0.08);
          if (hitFx-- > 0) fx.emit(e.x, e.y, e.z, 8, { color: ['#38ff8c', '#ffffff', '#ffd21f'], speed: 5.5, life: 0.3, size: 0.12, gravity: 7 });
          if (floaters-- > 0) hud.floater('PANG! SHIELDED!', 'crit', e.x, e.y + 0.4, e.z);
          if (Math.random() < 0.22) bazzaSay('SHOOT THE SHAMAN!', true);
          break;
        case 'shamanShatter':
          audio.play('shamanBreak', null, 0.1);
          hud.floater('SHIELD SHATTERED!', 'crit', e.x, e.y + 0.6, e.z);
          fx.emit(e.x, e.y, e.z, 36, { color: ['#24ff7a', '#a6ffcb', '#ffffff'], speed: 8.5, up: 3, life: 0.85, size: 0.24, gravity: 7 });
          spawnRing(e.x, Math.max(0, heightAt(e.x, e.z, e.y + 0.5, 0.2)), e.z, e.r || 4.5, '#24ff7a', 0.5);
          break;
        case 'shamanFreeze':
          audio.play('raiderBoom', null, 0.08);
          audio.play('shamanBreak', null, 0.05);
          cam.shake = Math.max(cam.shake, 0.32); cam.kick += 4;
          fx.emit(e.x, e.y, e.z, 52, { color: ['#24ff7a', '#6ef7ff', '#d6ffff', '#1b2226', '#cbb382'], speed: 9, up: 4.5, life: 1.0, size: 0.26, gravity: 8 });
          spawnRing(e.px, Math.max(0, e.py), e.pz, 3.8, '#5ef7ff', 0.55);
          hud.floater('FROZEN 1.5s!', 'yeet', e.px, e.py + 2.3, e.pz);
          bazzaSay(['BRRR!! STIFF AS A BOARD!', 'OI! FROZEN SOLID, BRO!', 'CHILLY AS!!'][Math.floor(Math.random() * 3)], true);
          break;
        case 'chipsReady':
          audio.play('chipsReady');
          hud.banner('GHOST CHIPS READY!', 'Press F (or click the Ghost Chips box) to call them in', '#6ef7ff');
          bazzaSay('GHOST CHIPS ARE READY, BRO!', true);
          break;
        case 'feverStart':
          audio.play('fever'); cam.shake = 0.28; cam.kick += 6;
          hud.banner('CHUR FEVER!!', 'Unlimited Fizz · +40% Fire Rate · 2× Shrapnel · Trap Overclock!', '#ffd21f');
          bazzaSay('CHUR FEVER, BRO!!', true);
          spawnRing(S.player.x, S.player.y + 0.2, S.player.z, 5.5, '#ffd21f', 0.6);
          break;
        case 'feverEnd':
          hud.toast('Chur Fever ended — keep the combos rolling!');
          break;
        case 'bounce':
          audio.play('bounce');
          fx.emit(e.x, e.y + 0.4, e.z, 14, { color: ['#ffd21f', '#ffffff'], speed: 4, up: 4, life: 0.45, size: 0.18, gravity: 6 });
          break;
        case 'pukekoVault':
          audio.play('squawk', null, 0.08);
          if (floaters-- > 0) hud.floater('PARKOUR!!', 'yeet', e.x, e.y + 1.4, e.z);
          break;
        case 'pukekoSplash':
          fx.emit(e.x, e.y + 0.2, e.z, 10, { color: ['#6fd8ff', '#ffffff'], speed: 4, up: 3, life: 0.4, size: 0.16, gravity: 9 });
          if (floaters-- > 0) hud.floater('STEPPED OVER!', 'crit', e.x, e.y + 1.3, e.z);
          break;
        case 'pukekoPanic':
          audio.play('squawk', null, 0.12);
          if (floaters-- > 0) hud.floater('KEEE-AWK!!', 'yeet', e.x, e.y + 1.4, e.z);
          break;
        case 'jandalPop':
          audio.play('popHiss');
          fx.emit(e.x, e.y + 0.4, e.z, 12, { color: ['#3b7bff', '#ffffff', '#ffd21f'], speed: 4, up: 2, life: 0.45, size: 0.16, gravity: 6 });
          if (floaters-- > 0) hud.floater('POP! FSSSSS!', 'bad', e.x, e.y + 1.1, e.z);
          break;
        case 'hedgehogBounce':
          audio.play('ricochet', null, 0.08);
          if (floaters-- > 0) hud.floater('PINBALL!', 'crit', e.x, e.y + 1.0, e.z);
          break;
        case 'keaSteal':
          audio.play('squawk', null, 0.08);
          if (floaters-- > 0) hud.floater('KEEE-AAA! YOINK!', 'bad', e.x, e.y + 1.3, e.z);
          break;
        case 'wiperSlap':
          hud.splat();
          if (floaters-- > 0) hud.floater('WIPER SLAP!', 'bad', e.x, e.y + 0.6, e.z);
          break;
        case 'knifeThrow':
          audio.play('squawk', null, 0.1);
          if (floaters-- > 0) hud.floater('BUTTER KNIFE MISSILE!', 'bad', e.x, e.y + 1.4, e.z);
          break;
        case 'knifeHit':
          audio.play('impact', null, 0.1);
          fx.emit(e.x, e.y, e.z, 14, { color: ['#ff4b3e', '#e6eef5', '#ffd21f'], speed: 5, up: 2, life: 0.45, size: 0.18, gravity: 6 });
          if (floaters-- > 0) hud.floater('BUTTERED!', 'bad', e.x, e.y + 0.7, e.z);
          break;
        case 'knifeShotDown':
          audio.play('impact', null, 0.08);
          fx.emit(e.x, e.y, e.z, 18, { color: ['#ffd21f', '#ffffff', '#3fd0ff'], speed: 6, up: 2.5, life: 0.45, size: 0.2, gravity: 4 });
          if (floaters-- > 0) hud.floater('INTERCEPTED! +15', 'crit', e.x, e.y + 0.4, e.z);
          break;
        case 'wetaKick':
          audio.play('impact', null, 0.08);
          if (floaters-- > 0) hud.floater('SPIKED KICK!', 'bad', e.x, e.y + 1.2, e.z);
          break;
        case 'ankleBite':
          if (floaters-- > 0) hud.floater('ANKLE BITERS! JUMP!', 'bad', e.x, e.y + 1.0, e.z);
          break;
        case 'hedgehogCurl':
          audio.play('ricochet', null, 0.06);
          if (floaters-- > 0) hud.floater('SONIC MODE!', 'crit', e.x, e.y + 1.0, e.z);
          break;
        case 'keaJam':
          audio.play('squawk', null, 0.08);
          if (floaters-- > 0) hud.floater('KEA SABOTAGE!', 'bad', e.x, e.y + 1.5, e.z);
          fx.emit(e.x, e.y + 0.5, e.z, 12, { color: ['#ff5e1a', '#ffd21f'], speed: 4, up: 2, life: 0.5, size: 0.18, gravity: 6 });
          break;
        case 'wetaBurst':
          audio.play('shamanBreak', null, 0.08);
          if (floaters-- > 0) hud.floater('EGGS HATCHED!!', 'bad', e.x, e.y + 1.4, e.z);
          fx.emit(e.x, e.y + 0.5, e.z, 24, { color: ['#c8e060', '#7a3e16'], speed: 6, up: 3, life: 0.65, size: 0.2, gravity: 8 });
          break;
        case 'wetaFried':
          if (floaters-- > 0) hud.floater('FRIED THE EGGS!', 'crit', e.x, e.y + 1.4, e.z);
          break;
        case 'chipsStart':
          audio.play('chipsCall'); cam.shake = 0.35; cam.kick += 10;
          hud.speech("YOU KNOW I CAN'T GRAB YOUR GHOST CHIPS!!", bazzaPos, 'bazza', 2.8);
          audio.play('blurt', 20);
          for (const m of S.enemies) if (Math.random() < 0.6) pestSay(m, ['SPOON!', 'SPACEHEAD!', 'Puzzle time...', 'Internalising a complicated situation!', "You know I can't grab your ghost chips!"][Math.floor(Math.random() * 5)]);
          break;
        case 'chipDodge':
          audio.play('squawk', null, 0.08);
          if (floaters-- > 0) hud.floater(['DODGED!', 'SWOOPED!', "CAN'T GRAB ME!"][Math.floor(Math.random() * 3)], 'yeet', e.x, e.y + 0.5, e.z);
          if (hitFx-- > 0) fx.emit(e.x, e.y, e.z, 8, { color: ['#aaf8ff', '#ffffff'], speed: 3, up: 1.5, life: 0.35, size: 0.14, gravity: 2 });
          break;
        case 'chipHit': {
          if (e.ghost) {
            const sy = Math.max(0, e.y - (e.height || 1));
            spawnEnemyGhost(e.x, sy, e.z, Math.max(0.7, Math.min(1.55, (e.height || 1) * 0.85)));
            if (ghostSpeechCd <= 0) {
              ghostSpeechCd = 0.35;
              const sx = e.x, sz = e.z;
              hud.speech("You know I can't grab your ghost chips!", () => ({ x: sx, y: sy + 1.5, z: sz }), 'pest', 2.4);
            }
            if (floaters-- > 0) hud.floater('GHOST CHIPPED!', 'crit', e.x, e.y + 0.6, e.z);
          } else {
            if (floaters-- > 0) hud.floater('-20 GHOST CHIP!', 'crit', e.x, e.y + 0.6, e.z);
          }
          if (hitFx-- > 0) fx.emit(e.x, e.y, e.z, 18, { color: ['#88f4ff', '#3fd0ff', '#ffffff', '#c8f9ff'], speed: 6, up: 3, life: 0.7, size: 0.22, gravity: 9 });
          audio.play('chipThunk', null, 0.03);
          break;
        }
        case 'chipLand': if (hitFx-- > 0) fx.emit(e.x, e.y + 0.05, e.z, 3, { color: ['#88f4ff', '#c8f9ff'], speed: 1.5, up: 1, life: 0.3, size: 0.1, gravity: 8 }); break;
        case 'chipsEnd':
          audio.play('win');
          hud.callout(e.kills >= 20 ? 'SPOON!!' : e.kills >= 8 ? 'SPACEHEAD!' : 'GHOSTED!', `Ghost Chips: ${e.kills} pests evaporated`);
          break;
        case 'jump': audio.play('jump'); if (Math.random() < 0.35) bazzaSay(BAZZA_JUMP); break;
        case 'splat': hud.splat(); audio.play('poosplat'); bazzaSay(['Aw, MATE!', 'Right in the mullet!', 'Not again!', 'Is that... yep.'], true); break;
        case 'poopLaunch': audio.play('squawk', null, 0.2); if (Math.random() < 0.4) { const g = enemyById(S, e.id); if (g) pestSay(g, ['Bombs away!', 'Special delivery!', 'Incoming!', 'Hehe, gotcha'][Math.floor(Math.random() * 4)]); } break;
        case 'honk': { audio.play('roar', null, 0.4); const v = enemies.get(e.id); if (v) v.honk = 1; const m = S.enemies.find((q) => q.id === e.id); if (m && Math.random() < 0.5) pestSay(m, PEST_LINES.mower[Math.floor(Math.random() * PEST_LINES.mower.length)]); break; }
        case 'mowerChewStart': {
          audio.play('roar', null, 0.2);
          const v = enemies.get(e.id); if (v) v.honk = 1;
          const m = enemyById(S, e.id);
          if (m) pestSay(m, ['MULCHIN\' TIME!', 'MM-MM, SCRAP METAL!', 'NOM NOM TRAP!'][Math.floor(Math.random() * 3)]);
          hud.floater('CHEWING TRAP!', 'yeet', e.x, e.y + 1.5, e.z);
          break;
        }
        case 'taunt': { audio.play('giggle', null, 0.3); const m = S.enemies.find((q) => q.id === e.id); if (m) pestSay(m, TAUNT[Math.floor(Math.random() * TAUNT.length)]); break; }
        case 'dash': audio.play('dash'); fx.emit(e.x, e.y + 0.3, e.z, 10, { color: ['#ffffff', '#c8d8e8'], speed: 2, life: 0.4, size: 0.3, gravity: 0, alpha: 0.6 }); break;
        case 'swap': audio.play('swap'); hud.toast(e.w === 'pie' ? 'Mince Pie Launcher — splash damage, big arc' : 'El in Pea Fizz Cannon — aim high for cracker shots'); break;
        default: break;
      }
    }
  }

  function trapEvent(e) {
    const tr = e.trap;
    if (e.act === 'place') { audio.play('place'); fx.emit(tr.x, tr.y + 0.1, tr.z, 14, { color: ['#d8c8a8', '#ffffff'], speed: 2.5, life: 0.5, size: 0.3, gravity: 2, alpha: 0.7 }); return; }
    if (e.act === 'upgrade') { audio.play('combo', e.tier, 0.05); hud.floater(`TIER ${e.tier}!`, 'crit', tr.x, tr.y + 1.2, tr.z); fx.emit(tr.x, tr.y + 0.6, tr.z, 18, { color: ['#ffd21f', '#ffffff', '#ffaa00'], speed: 3.5, up: 3, life: 0.65, size: 0.2, gravity: 4 }); return; }
    if (e.act === 'hurt') { fx.emit(tr.x, tr.y + 0.7, tr.z, 8, { color: ['#c49456', '#865b2d'], speed: 3, up: 2, life: 0.45, size: 0.16, gravity: 10 }); return; }
    if (e.act === 'break') { audio.play('thud', null, 0.1); fx.emit(tr.x, tr.y + 0.6, tr.z, 26, { color: ['#c49456', '#865b2d', '#d8c8a8'], speed: 5, up: 3, life: 0.75, size: 0.22, gravity: 11 }); return; }
    if (e.act === 'chew') {
      audio.play('mowerChew', null, 0.08);
      cam.shake = Math.max(cam.shake, 0.16);
      fx.emit(tr.x, tr.y + 0.45, tr.z, 32, { color: ['#ffb43a', '#ff7a1a', '#78a840', '#c49456', '#d8e2ec'], speed: 6.5, up: 4.5, life: 0.8, size: 0.22, gravity: 11 });
      spawnRing(tr.x, Math.max(0, tr.y), tr.z, 2.6, '#ff8a1a', 0.42);
      hud.floater('CHEWED UP!', 'yeet', tr.x, tr.y + 1.2, tr.z);
      if (Math.random() < 0.7) bazzaSay(['OI! ME TRAP!!', 'BLOODY LAWNMOWER!', 'IT ATE ME TRAP!'][Math.floor(Math.random() * 3)], true);
      return;
    }
    if (e.act === 'demolish') {
      audio.play('raiderBoom', null, 0.1);
      cam.shake = Math.max(cam.shake, 0.18);
      fx.emit(tr.x, tr.y + 0.5, tr.z, 34, { color: ['#ff2e2e', '#ffd21f', '#c49456', '#865b2d', '#ffffff'], speed: 6.5, up: 4, life: 0.85, size: 0.24, gravity: 10 });
      spawnRing(tr.x, Math.max(0, tr.y), tr.z, 3.2, '#ff2e2e', 0.48);
      hud.floater('DEMOLISHED!', 'yeet', tr.x, tr.y + 1.2, tr.z);
      if (Math.random() < 0.7) bazzaSay(['OI! MY TRAP!!', 'BLOODY COUNCIL!', 'I HAD CONSENT FOR THAT!'][Math.floor(Math.random() * 3)], true);
      return;
    }
    if (e.act === 'sell') { audio.play('sell'); hud.floater('+' + e.value, 'money', tr.x, tr.y + 1, tr.z); return; }
    if (e.act === 'disable') { fx.emit(tr.x, tr.y + 0.3, tr.z, 16, { color: ['#7a4a22', '#4a2a10'], speed: 3, life: 0.7, size: 0.2, gravity: 8 }); return; }
    if (e.act === 'audit') { audio.play('thud', null, 0.08); hud.floater('NON-COMPLIANT!', 'yeet', tr.x, tr.y + 1.0, tr.z); fx.emit(tr.x, tr.y + 0.4, tr.z, 16, { color: ['#d82020', '#ffffff'], speed: 3.5, life: 0.6, size: 0.2, gravity: 6 }); return; }
    if (e.act === 'unstick') { audio.play('slap', null, 0.06); hud.floater('CONSENTED!', 'money', tr.x, tr.y + 1.0, tr.z); fx.emit(tr.x, tr.y + 0.4, tr.z, 14, { color: ['#ff3b3b', '#ffffff', '#4dff7a'], speed: 4, life: 0.5, size: 0.18, gravity: 5 }); return; }
    if (e.act === 'warn') { if (tr.type === 'sizzle') audio.play('sizzleWarn', null, 0.2); return; }
    if (e.act !== 'fire') return;
    switch (tr.type) {
      case 'wet': audio.play('slip', null, 0.08); fx.emit(e.x, tr.y + 0.1, e.z, 10, { color: ['#bff0ff', '#7fd8ff', '#ffffff'], speed: 3, up: 2, life: 0.5, size: 0.14, gravity: 9 }); break;
      case 'marmite': audio.play('squelch', null, 0.08); fx.emit(e.x, tr.y + 0.1, e.z, 8, { color: ['#2c1606', '#3a1f0a'], speed: 2, up: 1.5, life: 0.5, size: 0.18, gravity: 8 }); break;
      case 'sizzle':
        audio.play('sizzle', null, 0.1);
        fx.emit(tr.x, tr.y + 0.4, tr.z, 40, { color: ['#ff7a1a', '#ffd23a', '#ff3a1a', '#fff2a0'], speed: 3, up: 5, life: 0.7, size: 0.3, gravity: -2, spread: 1.6 });
        fx.emit(tr.x, tr.y + 0.6, tr.z, 16, { color: ['#ffffff', '#dddddd'], speed: 1, up: 3, life: 1.2, size: 0.6, gravity: -1, grow: 1, alpha: 0.5, spread: 1.4 });
        break;
      case 'jandal': audio.play('twang', null, 0.06); fx.emit(tr.x + tr.wnx * 0.4, tr.floor + 0.85, tr.z + tr.wnz * 0.4, 8, { color: ['#ffffff', '#d8c8a8'], speed: 2, life: 0.35, size: 0.2, gravity: 0, alpha: 0.6 }); break;
      case 'zapper':
        audio.play('zap', null, 0.08);
        for (const g of e.targets || []) bolt(tr.x + tr.wnx * 0.18, tr.y, tr.z + tr.wnz * 0.18, g.x, g.y, g.z);
        for (const g of e.targets || []) fx.emit(g.x, g.y, g.z, 8, { color: ['#cfefff', '#66ccff', '#ffffff'], speed: 4, life: 0.3, size: 0.12, gravity: 4 });
        break;
      case 'catapult': audio.play('boing', null, 0.08); fx.emit(tr.x, tr.y + 0.3, tr.z, 16, { color: ['#d8c8a8', '#ffffff'], speed: 3, up: 2, life: 0.5, size: 0.3, gravity: 3, alpha: 0.7, spread: 1.5 }); hud.floater('BOING!', 'trap', tr.x, tr.y + 1.5, tr.z); break;
      case 'stomper': audio.play('stomp', null, 0.08); fx.emit(tr.x, tr.floor + 0.15, tr.z, 22, { color: ['#c8b89a', '#a8987a', '#ffffff'], speed: 4, life: 0.6, size: 0.35, gravity: 1, grow: 0.5, alpha: 0.7, spread: 1.6 }); cam.shake = Math.max(cam.shake, 0.08); break;
      case 'gate': audio.play('clang', null, 0.1); fx.emit(tr.x, tr.floor + 0.2, tr.z, 26, { color: ['#c8b89a', '#a8987a', '#ffffff'], speed: 4, life: 0.7, size: 0.4, gravity: 1, grow: 0.6, alpha: 0.7, spread: 2 }); cam.shake = Math.max(cam.shake, 0.12); break;
      case 'hoist':
        audio.play('twang', null, 0.06);
        bolt(tr.x, tr.y + 1.9, tr.z, e.tx, e.ty, e.tz, '#ffd21f', 0.08);
        fx.emit(e.tx, e.ty, e.tz, 8, { color: ['#ffd21f', '#ff4466', '#ffffff'], speed: 4.5, life: 0.3, size: 0.14, gravity: 5 });
        break;
      case 'laserkiwi':
        audio.play('zap', null, 0.08);
        bolt(tr.x, tr.y + 1.93, tr.z, e.tx, e.ty, e.tz, '#24ff7a', 0.03);
        fx.emit(e.tx, e.ty, e.tz, 14, { color: ['#24ff7a', '#a6ffcb', '#ffffff'], speed: 5.5, life: 0.38, size: 0.18, gravity: 4 });
        break;
    }
  }

  function update(dt, S, ctl, q, alpha = 1) {
    t += dt;
    hitMark = Math.max(0, hitMark - dt);
    syncPlayer(dt, S, ctl, alpha);
    syncEnemies(dt, S);
    syncTraps(dt, S);
    updateGhost(ctl, q);
    // ground hazards (Steaming Gravy Puddles, Sticky El in Pea Syrup & Tier 2+ Sizzle Embers)
    const H = S.hazards || [];
    for (let i = 0; i < H.length; i++) {
      const hz = H[i];
      let m = hazardPool[i];
      if (!m) { m = hazardPool[i] = makeHazardDisc(); scene.add(m); }
      m.visible = true;
      m.userData.disc.material = hz.kind === 'ember' ? emberMat : hz.kind === 'syrup' ? syrupMat : gravyMat;
      const isGravy = hz.kind === 'gravy';
      if (m.userData.disc) {
        const dp = 1 + 0.025 * Math.sin(t * 5 + hz.id);
        m.userData.disc.scale.set(dp, 1, dp);
      }
      for (let bi = 0; bi < m.userData.bits.length; bi++) {
        const b = m.userData.bits[bi];
        b.visible = isGravy;
        if (isGravy) b.position.y = 0.02 + Math.abs(Math.sin(t * 4.5 + bi + hz.id)) * 0.045;
      }
      m.position.set(hz.x, hz.y + 0.04, hz.z);
      const pulse = hz.r * (0.95 + 0.05 * Math.sin(t * 6 + hz.id));
      m.scale.set(pulse, 1, pulse);
      if (isGravy && Math.random() < dt * 12) fx.emit(hz.x + (Math.random() - 0.5) * hz.r * 1.4, hz.y + 0.15, hz.z + (Math.random() - 0.5) * hz.r * 1.4, 1, { color: ['#ffffff', '#e8e8e8'], speed: 0.4, up: 1.8, life: 0.7, size: 0.35, gravity: -1.2, grow: 0.5, alpha: 0.45 });
    }
    for (let i = H.length; i < hazardPool.length; i++) hazardPool[i].visible = false;
    // Level 1 build-phase door direction beacon
    if (S.level === 1 && S.phase === 'build' && S.layout.doors?.length) {
      let bestDoor = S.layout.doors[0], bd = 1e9;
      for (const dr of S.layout.doors) {
        const d = Math.hypot(dr.x - S.player.x, dr.z - S.player.z);
        if (d < bd) { bd = d; bestDoor = dr; }
      }
      const dx = bestDoor.x - S.player.x, dz = bestDoor.z - S.player.z, l = Math.hypot(dx, dz) || 1;
      const pulse = Math.sin(t * 4.5);
      doorBeacon.visible = true;
      doorBeacon.position.set(S.player.x + (dx / l) * (4.5 + pulse * 0.4), S.player.y + 3.0 + Math.sin(t * 3.2) * 0.22, S.player.z + (dz / l) * (4.5 + pulse * 0.4));
      doorBeacon.rotation.y = Math.atan2(dx, dz);
    } else {
      doorBeacon.visible = false;
    }
    // grounded instanced contact shadows under Bazza + all living enemies
    let bn = 0;
    const P = S.player;
    if (!P.dead && bn < MAX_BLOBS) {
      const pgy = Math.max(0, heightAt(P.x, P.z, P.y + 0.5, 0.2));
      const psc = 1.45 * Math.max(0.35, 1 - Math.max(0, P.y - pgy) * 0.14);
      _bp.set(P.x, pgy + 0.03, P.z); _bs.set(psc, psc, psc); _bm.compose(_bp, _bq, _bs);
      blobMesh.setMatrixAt(bn++, _bm);
    }
    for (let i = 0; i < S.enemies.length && bn < MAX_BLOBS; i++) {
      const e = S.enemies[i];
      if (e.dead || e.y < -1) continue;
      const D = ENEMIES[e.type];
      const gy = D.flyer ? (e.groundY ?? 0) : Math.max(0, heightAt(e.x, e.z, e.y + 0.5, 0.2));
      const sc = D.radius * 2.4 * Math.max(0.35, 1 - Math.max(0, e.y - gy) * 0.14);
      _bp.set(e.x, gy + 0.03, e.z); _bs.set(sc, sc, sc); _bm.compose(_bp, _bq, _bs);
      blobMesh.setMatrixAt(bn++, _bm);
    }
    blobMesh.count = bn; blobMesh.instanceMatrix.needsUpdate = true;
    // pooled shockwave rings
    for (const r of rings) {
      if (!r.m.visible) continue;
      r.t += dt;
      const k = r.t / r.dur;
      if (k >= 1) { r.m.visible = false; continue; }
      const ease = 1 - (1 - k) * (1 - k);
      r.m.scale.setScalar(0.35 + ease * (r.maxR - 0.35));
      r.m.material.opacity = 0.85 * (1 - k);
    }
    // the chips themselves
    const C = S.chips, n = Math.min(C.length, MAXCHIPS);
    for (let i = 0; i < n; i++) {
      const c = C[i];
      _p.set(c.x, c.y, c.z); _q.setFromEuler(_e.set(c.spin, c.spin * 0.7, c.spin * 0.3)); _m.compose(_p, _q, _s);
      chipMesh.setMatrixAt(i, _m);
      if (i % 6 === 0 && Math.random() < 0.5) fx.emit(c.x, c.y + 0.4, c.z, 1, { color: ['#aaf8ff', '#3fd0ff'], speed: 0.2, life: 0.35, size: 0.18, gravity: 0, alpha: 0.8 });
    }
    chipMesh.count = n; chipMesh.instanceMatrix.needsUpdate = true;
    if (ghostSpeechCd > 0) ghostSpeechCd -= dt;
    for (let i = 0; i < MAX_ENEMY_GHOSTS; i++) {
      const eg = enemyGhostPool[i];
      if (!eg.active) continue;
      eg.life += dt;
      const p = Math.min(1, eg.life / eg.dur);
      const fade = Math.max(0, 1 - p * p);
      eg.g.position.y = eg.baseY + p * 3.1 + Math.sin(t * 3.6 + eg.phase) * 0.1;
      eg.g.rotation.y += dt * 1.4;
      const xz = eg.baseScale * (1 - p * 0.34), y = eg.baseScale * (1 + p * 0.48);
      eg.g.scale.set(xz, y, xz);
      eg.mat.opacity = 0.82 * fade;
      eg.eyeMat.opacity = 0.9 * fade;
      if (Math.random() < 0.32) {
        fx.emit(
          eg.g.position.x + (Math.random() - 0.5) * 0.5,
          eg.g.position.y + 0.4 + Math.random() * 0.8,
          eg.g.position.z + (Math.random() - 0.5) * 0.5,
          1,
          { color: ['#aaf8ff', '#ffffff', '#6ef7ff'], speed: 0.8, up: 1.4, life: 0.55, size: 0.15, gravity: -1.3 },
        );
      }
      if (eg.life >= eg.dur) { eg.active = false; eg.g.visible = false; }
    }
    if (S.rain.active && S.rain.t > 1.2) cam.shake = Math.max(cam.shake, 0.06);
    // background pest chatter: some random visible pest says something annoying every few seconds
    pestChat -= dt;
    if (pestChat <= 0 && S.enemies.length) {
      pestChat = 2.5 + Math.random() * 3.5;
      const e = S.enemies[Math.floor(Math.random() * S.enemies.length)];
      if (Math.hypot(e.x - S.player.x, e.z - S.player.z) < 30) {
        const L = PEST_LINES[e.type];
        if (L && L.length) pestSay(e, L[Math.floor(Math.random() * L.length)]);
        if (e.type === 'gull') audio.play('mine', null, 1); else if (e.type === 'possum') audio.play('giggle', null, 1);
      }
    }
    // flying jandals: frisbee spin + wobble, pointing along their flight
    for (let i = 0; i < flyers.length; i++) {
      const m = flyers[i], f = S.flyers[i];
      m.visible = !!f;
      if (!f) continue;
      m.position.set(f.x, f.y, f.z);
      m.rotation.set(Math.sin(t * 13 + f.id) * 0.25, t * 26 + f.id, Math.cos(t * 11 + f.id) * 0.2);
      if (Math.random() < 0.6) fx.emit(f.x, f.y, f.z, 1, { color: ['#ffffff', '#cfe0ff'], speed: 0.3, life: 0.25, size: 0.18, gravity: 0, alpha: 0.5 });
    }
    for (const b of bolts) if (b.userData.life > 0) { b.userData.life -= dt; b.material.opacity = Math.max(0, b.userData.life / 0.16); if (b.userData.life <= 0) b.visible = false; }
    if (wreckT > 0) {
      wreckT -= dt;
      if (Math.random() < 0.55) fx.emit(uteWreck.position.x + (Math.random() - 0.5) * 0.8, uteWreck.position.y + 1.2, uteWreck.position.z - 0.8, 1, { color: ['#222222', '#444444', '#ff6a1a'], speed: 1.2, up: 2.4, life: 0.9, size: 0.35, gravity: -1.5 });
      if (wreckT <= 0) { uteWreck.visible = false; bushie.visible = false; }
    }
    // mower drone loudness follows the nearest mower
    let near = 99;
    for (const e of S.enemies) if (e.type === 'mower') near = Math.min(near, Math.hypot(e.x - S.player.x, e.z - S.player.z));
    audio.setMower(near < 40 ? 1 - near / 40 : 0);
  }

  return { update, updateCamera, titleCamera, handle, reset, cam, BZ, setOutfit: (o) => applyOutfit(player, o), get hitMark() { return hitMark; } };
}
