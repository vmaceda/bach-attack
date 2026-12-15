// Visual effects: one pooled point-sprite particle system + pooled projectile / pickup meshes. Purely cosmetic:
// fed by sim events and sim arrays, never writes back to the sim.
import {
  BufferGeometry, BufferAttribute, Points, ShaderMaterial, AdditiveBlending, NormalBlending, Mesh, Group,
  SphereGeometry, CylinderGeometry, ConeGeometry, BoxGeometry, MeshStandardMaterial, MeshBasicMaterial, Color,
} from 'three';
import { makeCanBomb } from './models.js';
import { loadExternalTex } from './textures.js';

const N = 1500;
const N_ADD = 600;

function makeEmitter(scene, count, blending, renderOrder) {
  const pos = new Float32Array(count * 3), col = new Float32Array(count * 3), size = new Float32Array(count), alpha = new Float32Array(count), cell = new Float32Array(count);
  const vel = new Float32Array(count * 3), life = new Float32Array(count), max = new Float32Array(count), grav = new Float32Array(count), drag = new Float32Array(count), grow = new Float32Array(count);
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(pos, 3));
  geo.setAttribute('color', new BufferAttribute(col, 3));
  geo.setAttribute('size', new BufferAttribute(size, 1));
  geo.setAttribute('alpha', new BufferAttribute(alpha, 1));
  geo.setAttribute('cell', new BufferAttribute(cell, 1));
  const mat = new ShaderMaterial({
    transparent: true, depthWrite: false, blending,
    uniforms: { scale: { value: 600 }, uAtlas: { value: null }, uHasAtlas: { value: 0 } },
    vertexShader: `attribute float size; attribute float alpha; attribute float cell; attribute vec3 color; varying vec3 vC; varying float vA; varying float vCell; uniform float scale;
      void main(){ vC = color; vA = alpha; vCell = cell; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * scale / max(-mv.z, 0.1); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vC; varying float vA; varying float vCell; uniform sampler2D uAtlas; uniform float uHasAtlas;
      void main(){
        vec2 p = gl_PointCoord - 0.5; float d = dot(p,p);
        if (uHasAtlas > 0.5 && vCell >= 0.0) {
          float cx = mod(vCell, 4.0); float cy = 3.0 - floor(vCell / 4.0);
          vec2 uv = (vec2(cx, cy) + vec2(gl_PointCoord.x, 1.0 - gl_PointCoord.y)) * 0.25;
          vec4 tx = texture2D(uAtlas, uv);
          if (tx.a < 0.03) discard;
          gl_FragColor = vec4(vC * tx.rgb * 1.25, vA * tx.a);
          return;
        }
        if (d > 0.25) discard;
        float core = smoothstep(0.1, 0.0, d) * 0.45;
        gl_FragColor = vec4(mix(vC, vec3(1.0), core), vA * smoothstep(0.25, 0.06, d));
      }`,
  });
  const points = new Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = renderOrder;
  scene.add(points);
  for (let i = 0; i < count; i++) { life[i] = 0; alpha[i] = 0; pos[i * 3 + 1] = -999; cell[i] = -1; }
  return { count, pos, col, size, alpha, cell, vel, life, max, grav, drag, grow, geo, mat, head: 0, active: 0, dirty: false };
}

export function createFX(scene) {
  const normEm = makeEmitter(scene, N, NormalBlending, 20);
  const addEm = makeEmitter(scene, N_ADD, AdditiveBlending, 21);
  loadExternalTex('assets/tex/particles_atlas.png', { srgb: true, clamp: true }, (t) => {
    normEm.mat.uniforms.uAtlas.value = t; normEm.mat.uniforms.uHasAtlas.value = 1;
    addEm.mat.uniforms.uAtlas.value = t; addEm.mat.uniforms.uHasAtlas.value = 1;
  });

  const c = new Color();
  function emitTo(em, x, y, z, n, o) {
    if (n <= 0) return;
    em.dirty = true;
    em.active = Math.min(em.count, em.active + n);
    const color = o.color || '#ffffff', spd = o.speed ?? 3, lf = o.life ?? 0.8, sz = o.size ?? 0.25, cellIdx = o.cell ?? -1;
    const colors = Array.isArray(color) ? color : [color];
    for (let k = 0; k < n; k++) {
      const i = em.head; em.head = (em.head + 1) % em.count;
      const sp = o.spread ?? 0.1;
      em.pos[i * 3] = x + (Math.random() - 0.5) * sp; em.pos[i * 3 + 1] = y + (Math.random() - 0.5) * sp; em.pos[i * 3 + 2] = z + (Math.random() - 0.5) * sp;
      let vx = (Math.random() - 0.5) * 2, vy = (Math.random() - 0.5) * 2, vz = (Math.random() - 0.5) * 2;
      const l = Math.hypot(vx, vy, vz) || 1, s = spd * (0.4 + Math.random() * 0.6);
      vx = (vx / l) * s; vy = (vy / l) * s; vz = (vz / l) * s;
      if (o.dir) { vx = vx * (o.cone ?? 0.3) + o.dir[0] * s; vy = vy * (o.cone ?? 0.3) + o.dir[1] * s; vz = vz * (o.cone ?? 0.3) + o.dir[2] * s; }
      em.vel[i * 3] = vx; em.vel[i * 3 + 1] = vy + (o.up ?? 0); em.vel[i * 3 + 2] = vz;
      c.set(colors[(Math.random() * colors.length) | 0]);
      em.col[i * 3] = c.r; em.col[i * 3 + 1] = c.g; em.col[i * 3 + 2] = c.b;
      em.max[i] = em.life[i] = lf * (0.6 + Math.random() * 0.4);
      em.size[i] = sz * (0.6 + Math.random() * 0.8); em.grav[i] = o.gravity ?? 9; em.drag[i] = o.drag ?? 1.5; em.grow[i] = o.grow ?? 0;
      em.alpha[i] = o.alpha ?? 1;
      em.cell[i] = cellIdx;
    }
  }

  function emit(x, y, z, n, o = {}) {
    emitTo(o.additive ? addEm : normEm, x, y, z, n, o);
  }

  // ---- projectile / pickup pools
  const pools = {};
  const mk = (name, n, build) => { const g = new Group(); scene.add(g); const items = []; for (let i = 0; i < n; i++) { const m = build(); m.visible = false; g.add(m); items.push(m); } pools[name] = items; };
  const fizzMat = new MeshBasicMaterial({ color: '#fff27a' });
  mk('fizz', 60, () => { const m = new Mesh(new SphereGeometry(0.09, 8, 6), fizzMat); m.scale.z = 3; return m; });
  const pieMat = new MeshStandardMaterial({ color: '#d2903d', roughness: 0.6 });
  mk('pie', 16, () => new Mesh(new CylinderGeometry(0.2, 0.17, 0.1, 14), pieMat));
  const gravyShotMat = new MeshStandardMaterial({ color: '#4d260b', roughness: 0.1, metalness: 0.15 });
  mk('gravyShot', 10, () => { const m = new Mesh(new SphereGeometry(0.22, 10, 8), gravyShotMat); m.scale.set(1.15, 0.85, 1.3); return m; });
  mk('canBomb', 10, () => makeCanBomb());
  const coneMat = new MeshStandardMaterial({ color: '#7a4a22', roughness: 1 });
  mk('cone', 30, () => new Mesh(new ConeGeometry(0.11, 0.26, 8), coneMat));
  const poopMat = new MeshStandardMaterial({ color: '#f4f2ea', roughness: 0.4 });
  mk('poop', 30, () => { const m = new Mesh(new SphereGeometry(0.11, 10, 8), poopMat); m.scale.set(1, 0.7, 1.3); return m; });
  const ticketMat = new MeshStandardMaterial({ color: '#ff3b3b', emissive: '#cc1818', emissiveIntensity: 0.9, roughness: 0.45 });
  mk('ticket', 30, () => new Mesh(new BoxGeometry(0.38, 0.04, 0.54), ticketMat));
  const demolishBodyMat = new MeshStandardMaterial({ color: '#e01b1b', emissive: '#aa0f0f', emissiveIntensity: 0.95, roughness: 0.35 });
  const demolishBandMat = new MeshStandardMaterial({ color: '#ffd21f', emissive: '#a87c00', emissiveIntensity: 0.7, roughness: 0.3, metalness: 0.4 });
  const demolishHandleMat = new MeshStandardMaterial({ color: '#442614', roughness: 0.7 });
  mk('demolish', 12, () => {
    const g = new Group();
    const body = new Mesh(new BoxGeometry(0.42, 0.22, 0.42), demolishBodyMat);
    const band = new Mesh(new BoxGeometry(0.46, 0.08, 0.46), demolishBandMat);
    const handle = new Mesh(new CylinderGeometry(0.08, 0.1, 0.22, 8), demolishHandleMat);
    handle.position.y = 0.2;
    g.add(body, band, handle);
    return g;
  });
  const knifeBladeMat = new MeshStandardMaterial({ color: '#e6eef5', metalness: 0.9, roughness: 0.15, emissive: '#ff4b3e', emissiveIntensity: 0.35 });
  const knifeHandleMat = new MeshStandardMaterial({ color: '#ece6d8', roughness: 0.45 });
  mk('knife', 20, () => {
    const g = new Group();
    const blade = new Mesh(new BoxGeometry(0.08, 0.025, 0.44), knifeBladeMat); blade.position.z = 0.14;
    const handle = new Mesh(new BoxGeometry(0.09, 0.04, 0.22), knifeHandleMat); handle.position.z = -0.18;
    g.add(blade, handle);
    return g;
  });
  const coinMat = new MeshStandardMaterial({ color: '#ffcc33', metalness: 0.9, roughness: 0.25, emissive: '#6a4a00', emissiveIntensity: 0.6 });
  mk('coin', 60, () => { const m = new Mesh(new CylinderGeometry(0.2, 0.2, 0.05, 16), coinMat); m.rotation.x = Math.PI / 2; return m; });
  for (const k in pools) for (const m of pools[k]) m.castShadow = false;

  function syncPool(name, list, fn) {
    const items = pools[name];
    let j = 0;
    for (let i = 0; i < list.length && j < items.length; i++) { const it = list[i]; if (!fn(items[j], it)) continue; items[j].visible = true; j++; }
    for (; j < items.length; j++) items[j].visible = false;
  }

  function stepEmitter(em, dt, scaleVal) {
    em.mat.uniforms.scale.value = scaleVal;
    if (em.active <= 0 && !em.dirty) return;
    let alive = 0;
    for (let i = 0; i < em.count; i++) {
      if (em.life[i] <= 0) continue;
      em.life[i] -= dt;
      if (em.life[i] <= 0) { em.alpha[i] = 0; em.pos[i * 3 + 1] = -999; continue; }
      alive++;
      const dr = Math.max(0, 1 - em.drag[i] * dt);
      em.vel[i * 3] *= dr; em.vel[i * 3 + 1] = em.vel[i * 3 + 1] * dr - em.grav[i] * dt; em.vel[i * 3 + 2] *= dr;
      em.pos[i * 3] += em.vel[i * 3] * dt; em.pos[i * 3 + 1] += em.vel[i * 3 + 1] * dt; em.pos[i * 3 + 2] += em.vel[i * 3 + 2] * dt;
      const f = em.life[i] / em.max[i];
      em.alpha[i] = Math.min(1, f * 2.5);
      em.size[i] += em.grow[i] * dt;
    }
    em.active = alive;
    em.dirty = alive > 0;
    em.geo.attributes.position.needsUpdate = true;
    em.geo.attributes.alpha.needsUpdate = true;
    em.geo.attributes.size.needsUpdate = true;
    em.geo.attributes.color.needsUpdate = true;
    em.geo.attributes.cell.needsUpdate = true;
  }

  let t = 0;
  function update(dt, S, camera) {
    t += dt;
    const scaleVal = window.innerHeight * 0.9;
    stepEmitter(normEm, dt, scaleVal);
    stepEmitter(addEm, dt, scaleVal);

    // projectiles (trail particles on the fizz bolts)
    syncPool('fizz', S.shots, (m, s) => { if (s.w !== 'fizz') return false; m.position.set(s.x, s.y, s.z); m.lookAt(s.x + s.vx, s.y + s.vy, s.z + s.vz); if (Math.random() < 0.5) emit(s.x, s.y, s.z, 1, { color: ['#fff7b0', '#ffe066'], speed: 0.4, life: 0.25, size: 0.14, gravity: -1, additive: true, cell: 4 }); return true; });
    syncPool('pie', S.shots, (m, s) => { if (s.w !== 'pie') return false; m.position.set(s.x, s.y, s.z); m.rotation.x = t * 12; return true; });
    syncPool('gravyShot', S.shots, (m, s) => { if (s.w !== 'gravyShot') return false; m.position.set(s.x, s.y, s.z); m.rotation.set(t * 9, t * 6, 0); if (Math.random() < 0.7) emit(s.x, s.y, s.z, 1, { color: ['#ffffff', '#dddddd', '#5a2d0c'], speed: 0.5, up: 1.5, life: 0.4, size: 0.2, gravity: -1, cell: 0 }); return true; });
    syncPool('canBomb', S.shots, (m, s) => { if (s.w !== 'canBomb') return false; m.position.set(s.x, s.y, s.z); m.rotation.set(t * 16, t * 9, t * 6); if (Math.random() < 0.7) emit(s.x, s.y, s.z, 1, { color: ['#fff7b0', '#ffd21f', '#ffffff'], speed: 0.8, life: 0.3, size: 0.16, gravity: -1, additive: true, cell: 5 }); return true; });
    syncPool('cone', S.cones, (m, c) => { if (c.kind === 'poop' || c.kind === 'ticket' || c.kind === 'demolish' || c.kind === 'knife') return false; m.position.set(c.x, c.y, c.z); m.rotation.set(t * 9, t * 5, 0); return true; });
    syncPool('knife', S.cones, (m, c) => {
      if (c.kind !== 'knife') return false;
      m.position.set(c.x, c.y, c.z);
      m.lookAt(c.x + c.vx, c.y + c.vy, c.z + c.vz);
      m.rotateZ(t * 24);
      if (Math.random() < 0.65) emit(c.x, c.y, c.z, 1, { color: ['#ff4b3e', '#ffd21f', '#ffffff'], speed: 0.6, life: 0.24, size: 0.14, gravity: 0 });
      return true;
    });
    syncPool('poop', S.cones, (m, c) => { if (c.kind !== 'poop') return false; m.position.set(c.x, c.y, c.z); m.lookAt(c.x + c.vx, c.y + c.vy, c.z + c.vz); return true; });
    syncPool('ticket', S.cones, (m, c) => {
      if (c.kind !== 'ticket') return false;
      m.position.set(c.x, c.y, c.z);
      m.rotation.set(Math.sin(t * 18 + c.x) * 0.8, t * 10, Math.cos(t * 16 + c.z) * 0.7);
      if (Math.random() < 0.45) emit(c.x, c.y, c.z, 1, { color: ['#ff3b3b', '#ffffff'], speed: 0.5, life: 0.22, size: 0.12, gravity: 0 });
      return true;
    });
    syncPool('demolish', S.cones, (m, c) => {
      if (c.kind !== 'demolish') return false;
      m.position.set(c.x, c.y, c.z);
      m.rotation.set(t * 10, t * 14, t * 7);
      if (Math.random() < 0.75) emit(c.x, c.y, c.z, 1, { color: ['#ff2e2e', '#ffd21f', '#ffffff'], speed: 0.8, life: 0.32, size: 0.18, gravity: -0.5 });
      return true;
    });
    syncPool('coin', S.pickups, (m, p) => { m.position.set(p.x, p.y + Math.sin(t * 5 + p.id) * 0.08, p.z); m.rotation.z = t * 6 + p.id; return true; });
  }

  return { emit, update };
}
