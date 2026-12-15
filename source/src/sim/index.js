// BACH ATTACK! simulation. Pure JS (no three.js, no DOM): runs headless under node for soak tests.
//
//   const sim = createSim({ seed });
//   sim.step(h, cmd)            // fixed step; cmd = per-step command built by the controller (see blankCmd)
//   sim.state                   // everything the renderer / HUD / audio read
//   sim.state.events            // one-shot events this step batch (renderer drains with sim.drainEvents())
//   sim.queryPlacement(o, d, trapIndex, rot) / sim.raycastAll(o, d)
//
// The renderer never mutates state; the controller only talks to the sim through cmd.
import {
  PLAYER, WEAPONS, FIZZ, TRAPS, TRAP_BY_ID, UPGRADE_COST_MUL, TRAP_TAG, WEAPON_TAG, ENEMIES, ECONOMY, PIT, SELL_REFUND, GRID, CALLOUTS,
  WAVES_PER_LEVEL, wavesInLevel, waveFor, waveDifficulty, CHIPS, FEVER, WAVE_MUTATORS, BOONS, BOON_EVERY,
} from '../contracts.js';
import { boxes, heightAt, collideCylinder, ceilingAt, raycast, solidAt, setLevelBoxes } from './world.js';
import { classicLevel, generateLevel } from './levelgen.js';

const mulberry32 = (seed) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const isTrapTag = (t) => t in TRAP_TAG;
const tagName = (t) => TRAP_TAG[t] || WEAPON_TAG[t] || t;

export function blankCmd() {
  return {
    mx: 0, mz: 0, strafe: 0, aimYaw: 0, rayO: { x: 0, y: 2, z: 0 }, rayD: { x: 0, y: 0, z: -1 },
    fire: false, altFire: false, altHold: false, jump: false, dash: false, swap: false,
    build: false, trap: 0, rot: 0, place: false, sell: false, upgrade: false, startWave: false, chips: false, nextLevel: false,
  };
}

export function createSim({ seed = 4207, classic = false, gen = false, perks = null, mode = 'campaign' } = {}) {
  let rng = mulberry32(seed);
  let S;
  let P_PERKS = Object.assign({ shrapnel: 0, trapCd: 0, fizzMax: 0, cheapCade: 0, chipsLen: 0 }, perks || {});
  const bn = (id) => (S && S.boons && S.boons[id]) || 0; // current run boon rank
  const trapCost = (T) => {
    const base = T.id === 'barricade' ? Math.max(50, T.cost - P_PERKS.cheapCade * 15) : T.cost;
    return bn('discount') ? Math.round(base * (1 - 0.1 * bn('discount'))) : base;
  };
  const cdScale = () => Math.pow(0.92, P_PERKS.trapCd) * Math.pow(0.9, bn('trapCd')) * Math.pow(0.84, bn('doubleSpring'));
  const fizzMax = () => FIZZ.max + P_PERKS.fizzMax * 20 + bn('fizzRegen') * 15;
  const fizzRegen = () => (FIZZ.regen + P_PERKS.fizzMax * 2) * (1 + 0.3 * bn('fizzRegen'));
  const hpMax = () => PLAYER.hp + bn('hp') * 25;
  let navNext = new Map(), navDist = new Map();

  function setPerks(next) {
    P_PERKS = Object.assign({ shrapnel: 0, trapCd: 0, fizzMax: 0, cheapCade: 0, chipsLen: 0, extraBeer: 0, critEdge: 0 }, next || {});
  }

  function reset(nextPerks, nextSeed, nextMode) {
    if (nextPerks) setPerks(nextPerks);
    if (nextSeed !== undefined) seed = nextSeed;
    if (nextMode) mode = nextMode;
    rng = mulberry32(seed);
    const layout = classic ? classicLevel() : generateLevel(1, seed);
    setLevelBoxes(layout.boxes);
    const PLAYER_SPAWN = layout.playerSpawn;
    S = {
      layout, level: 1, levelT: 0, levelElapsed: 0, levelRating: 0, mode, seed, levelsCleared: 0,
      boons: {}, boonOffer: null, boonsPicked: 0,
      t: 0, phase: 'build', wave: 0, buildT: ECONOMY.firstBuild, waveT: 0,
      money: ECONOMY.start + (P_PERKS.shrapnel || 0) * 100, fridge: ECONOMY.fridge + (P_PERKS.extraBeer || 0) * 2, fridgeMax: ECONOMY.fridge + (P_PERKS.extraBeer || 0) * 2,
      player: {
        x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y, z: PLAYER_SPAWN.z,
        prevX: PLAYER_SPAWN.x, prevY: PLAYER_SPAWN.y, prevZ: PLAYER_SPAWN.z,
        vx: 0, vy: 0, vz: 0, onGround: true,
        yaw: PLAYER_SPAWN.yaw, prevYaw: PLAYER_SPAWN.yaw, hp: PLAYER.hp, hpMax: PLAYER.hp, dead: false, respawnT: 0, dashT: 0, dashCd: 0, dashX: 0, dashZ: 0,
        fireCd: 0, weapon: 'fizz', fizz: fizzMax(), fizzMax: fizzMax(), slowT: 0, freezeT: 0, shakeT: 0, shakeSfxT: 0, throwT: -9,
        lastHurt: -99, faceAimT: 0, moving: 0, firedT: -9,
      },
      enemies: [], traps: [], shots: [], cones: [], pickups: [], flyers: [], chips: [], hazards: [], barricadesCount: 0,
      envHazards: (layout.envHazards || []).map((hz) => ({ ...hz })),
      portals: layout.portals || [],
      bouncePads: layout.bouncePads || [],
      chipMeter: 0, rain: { active: false, t: 0, kills: 0, scatter: 0 },
      fever: { meter: 0, active: false, t: 0, ext: 0, idleT: 0 },
      spawnQ: [], spawned: 0, waveTotal: 0, mutator: null, spicy: false, spicyWaves: 0,
      combo: { streak: 0, streakT: 0, best: 0, links: 0 },
      stats: { kills: 0, yeets: 0, combos: 0, leaks: 0, byTag: {} },
      events: [], nextId: 1,
    };
    sim.state = S;
    rebuildNav();
    planWave();
    return S;
  }

  // 2m-grid BFS from the beer fridge to verify barricade placement never seals all routes and to steer around barricades
  function buildNav(blockX = null, blockZ = null) {
    const A = S.layout.arena, G = S.layout.goal;
    const gx0 = Math.floor(A.x0 / GRID) * GRID + 1, gx1 = Math.floor(A.x1 / GRID) * GRID + 1;
    const gz0 = Math.floor(A.z0 / GRID) * GRID + 1, gz1 = Math.floor(A.z1 / GRID) * GRID + 1;
    const hMap = new Map(), next = new Map(), dist = new Map(), q = [];
    for (let cx = gx0; cx <= gx1; cx += GRID) {
      for (let cz = gz0; cz <= gz1; cz += GRID) {
        if (blockX !== null && Math.abs(cx - blockX) < 0.1 && Math.abs(cz - blockZ) < 0.1) continue;
        const y = heightAt(cx, cz, 2.5, 0.2);
        if (y < -0.5) continue;
        if (solidAt(cx, y + 0.5, cz)) continue;
        hMap.set(`${cx},${cz}`, y);
      }
    }
    const gcx = Math.floor(G.x / GRID) * GRID + 1, gcz = Math.floor(G.z / GRID) * GRID + 1;
    for (const [k, y] of hMap) {
      const [cx, cz] = k.split(',').map(Number);
      if ((cx === gcx && cz === gcz) || (Math.hypot(cx - G.x, cz - G.z) <= 2.4 && hasClearLine(cx, y, cz, G.x, G.z))) {
        dist.set(k, 0); q.push([cx, cz, y, k]);
      }
    }
    if (!q.length && hMap.size) {
      let bk = null, bx = 0, bz = 0, by = 0, bd = 1e9;
      for (const [k, y] of hMap) {
        const [cx, cz] = k.split(',').map(Number);
        const dd = Math.hypot(cx - G.x, cz - G.z);
        if (dd < bd) { bd = dd; bk = k; bx = cx; bz = cz; by = y; }
      }
      if (bk) { dist.set(bk, 0); q.push([bx, bz, by, bk]); }
    }
    let head = 0;
    const DIRS = [[GRID, 0], [-GRID, 0], [0, GRID], [0, -GRID]];
    while (head < q.length) {
      const [cx, cz, cy, ck] = q[head++];
      const cd = dist.get(ck);
      for (const [dx, dz] of DIRS) {
        const nx = cx + dx, nz = cz + dz, nk = `${nx},${nz}`;
        if (dist.has(nk)) continue;
        const ny = hMap.get(nk);
        if (ny === undefined || Math.abs(ny - cy) > 0.75) continue;
        dist.set(nk, cd + 1);
        next.set(nk, { x: cx, z: cz });
        q.push([nx, nz, ny, nk]);
      }
    }
    let allReach = true;
    for (const dr of S.layout.doors) {
      let ok = false;
      for (const [k] of dist) {
        const [cx, cz] = k.split(',').map(Number);
        if (Math.hypot(cx - dr.x, cz - dr.z) <= 2.8) { ok = true; break; }
      }
      if (!ok) { allReach = false; break; }
    }
    return { ok: allReach, next, dist };
  }
  function rebuildNav() { const b = buildNav(); navNext = b.next; navDist = b.dist; }

  const ev = (type, o) => { o = o || {}; o.type = type; S.events.push(o); return o; };

  // ------------------------------------------------------------------ queries
  const tmpHit = {};
  // world + enemies along a ray. returns {t, x,y,z, enemy|null, box|null}
  const _losO = { x: 0, y: 0, z: 0 }, _losD = { x: 0, y: 0, z: 0 }, _losHit = {};
  function hasClearLine(ax, ay, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz);
    if (l < 0.1) return true;
    _losO.x = ax; _losO.y = ay + 0.7; _losO.z = az;
    _losD.x = dx / l; _losD.y = 0; _losD.z = dz / l;
    const h = raycast(_losO, _losD, l, 0, _losHit, 'rail');
    return !h || !!(h.box && (h.box.trapId || h.box.kind === 'fridge'));
  }

  function raycastAll(o, d, tMax = 150) {
    const w = raycast(o, d, tMax, 0, tmpHit, 'rail'); // shots + aim pass between the porch balusters
    let best = w ? w.t : tMax, en = null;
    for (const e of S.enemies) {
      if (e.dead) continue;
      const D = ENEMIES[e.type];
      const cx = e.x - o.x, cy = e.y + D.height * 0.5 - o.y, cz = e.z - o.z;
      const tc = cx * d.x + cy * d.y + cz * d.z;
      if (tc < 0 || tc > best) continue;
      const px = cx - d.x * tc, py = cy - d.y * tc, pz = cz - d.z * tc;
      const rr = Math.max(D.radius, D.height * 0.55);
      const d2 = px * px + py * py + pz * pz;
      if (d2 > rr * rr) continue;
      const t = tc - Math.sqrt(rr * rr - d2);
      if (t < best) { best = Math.max(0, t); en = e; }
    }
    return { t: best, x: o.x + d.x * best, y: o.y + d.y * best, z: o.z + d.z * best, enemy: en, box: en ? null : w ? w.box : null };
  }

  const upgradeCost = (tr) => (tr.tier >= 3 ? 0 : Math.round(trapCost(TRAP_BY_ID[tr.type]) * UPGRADE_COST_MUL[tr.tier]));
  function removeBarricadeBox(id) {
    const bi = boxes.findIndex((b) => b.trapId === id);
    if (bi >= 0) { boxes.splice(bi, 1); rebuildNav(); }
  }

  // trap placement validation (also used by the renderer to colour the ghost)
  function queryPlacement(o, d, ti, rot = 0) {
    const T = TRAPS[ti];
    const cost = trapCost(T);
    const q = { ok: false, reason: '', mount: T.mount, type: T.id, x: 0, y: 0, z: 0, nx: 0, nz: 0, rot, key: '', cost, sellId: 0, sellVal: 0, upId: 0, upCost: 0, upTier: 0, hit: false };
    const h = raycast(o, d, 45, 0, {}, 'rail'); // build over the porch railing
    if (!h) { q.reason = T.mount === 'ceil' ? 'Aim up at the carport ceiling, bro' : T.mount === 'wall' ? 'Aim at a wall, bro' : T.mount === 'any' ? 'Aim at a floor, deck, or roof, bro' : 'Aim at the ground, bro'; return q; }
    q.hit = true; q.x = h.x; q.y = h.y; q.z = h.z;
    if (T.unlockLevel && S.mode === 'campaign' && S.level < T.unlockLevel) { q.reason = `Unlocks on Level ${T.unlockLevel}`; return q; }
    // existing trap under the reticle (for selling / upgrading)
    let near = null, nd = 2.2;
    for (const t of S.traps) {
      const dd = Math.hypot(t.x - h.x, t.y - h.y, t.z - h.z);
      if (dd < nd) { nd = dd; near = t; }
    }
    if (near) {
      q.sellId = near.id;
      q.sellVal = Math.round(near.spent * (S.phase === 'wave' ? 0.6 : SELL_REFUND));
      q.upTier = near.tier || 1;
      if (q.upTier < 3) { q.upId = near.id; q.upCost = upgradeCost(near); }
      else if (near.type === 'barricade' && near.hp < near.maxHp) { q.upId = near.id; q.upCost = 35; q.upRepair = true; }
    }
    const kind = h.box.kind;
    if (T.mount === 'any') {
      const look = h.box.look;
      const validSurface = kind === 'ground' || kind === 'deck' || kind === 'porch' || kind === 'roof' || look === 'bach' || look === 'bachblue' || look === 'bachyellow';
      if (h.ny < 0.5 || !validSurface) { q.reason = 'AA trap — aim at a floor, deck, or roof'; return q; }
      const cx = Math.floor(h.x / GRID) * GRID + GRID / 2, cz = Math.floor(h.z / GRID) * GRID + GRID / 2;
      const y = heightAt(cx, cz, h.y + 0.8, 0.8);
      q.x = cx; q.y = y; q.z = cz;
      if (y < -1) { q.reason = 'Can\'t build in the compost'; return q; }
      if (S.layout.doors.some((dr) => Math.hypot(cx - dr.x, cz - dr.z) < 3.5)) { q.reason = 'Too close to the door'; return q; }
      if (Math.hypot(cx - S.layout.goal.x, cz - S.layout.goal.z) < 2.6) { q.reason = 'Hands off the fridge'; return q; }
      q.key = `a:${cx}:${cz}:${Math.round(y * 10)}`;
      q.nx = 0; q.nz = 1;
    } else if (T.mount === 'floor') {
      if (h.ny < 0.5 || !(kind === 'ground' || kind === 'deck' || kind === 'porch')) { q.reason = 'Floor trap — aim at the ground'; return q; }
      const cx = Math.floor(h.x / GRID) * GRID + GRID / 2, cz = Math.floor(h.z / GRID) * GRID + GRID / 2, y = h.y;
      q.x = cx; q.y = y; q.z = cz;
      if (y < -1) { q.reason = 'Can\'t build in the compost'; return q; }
      const s = GRID / 2 - 0.15;
      for (const [ax, az] of [[0, 0], [-s, -s], [s, -s], [-s, s], [s, s]]) {
        if (Math.abs(heightAt(cx + ax, cz + az, y + 0.01, 0.05) - y) > 0.02 || solidAt(cx + ax, y + 0.5, cz + az)) { q.reason = 'Uneven ground — needs a flat 2×2'; return q; }
      }
      if (S.layout.doors.some((dr) => Math.hypot(cx - dr.x, cz - dr.z) < 3.5)) { q.reason = 'Too close to the door'; return q; }
      if (Math.hypot(cx - S.layout.goal.x, cz - S.layout.goal.z) < 2.6) { q.reason = 'Hands off the fridge'; return q; }
      if (T.id === 'barricade' && !buildNav(cx, cz).ok) { q.reason = 'Can\'t block the last path to the beers!'; return q; }
      q.key = `f:${cx}:${cz}:${y}`;
      const a = (rot % 4) * Math.PI * 0.5; q.nx = Math.cos(a); q.nz = Math.sin(a);
    } else if (T.mount === 'wall') {
      if (Math.abs(h.ny) > 0.1 || kind !== 'wall') { q.reason = 'Wall trap — aim at a wall'; return q; }
      const nx = h.nx, nz = h.nz, b = h.box;
      const alongX = Math.abs(nz) > 0.5; // face normal along z → wall runs along x
      const a = alongX ? h.x : h.z;
      const ca = Math.floor(a / GRID) * GRID + GRID / 2;
      const lo = alongX ? b.min[0] : b.min[2], hi = alongX ? b.max[0] : b.max[2];
      if (ca - 1 < lo - 0.01 || ca + 1 > hi + 0.01) { q.reason = 'Not enough wall there'; return q; }
      const fx = alongX ? ca : h.x, fz = alongX ? h.z : ca;
      const px = fx + nx * 0.8, pz = fz + nz * 0.8;
      const fl = heightAt(px, pz, h.y, 0.7);
      if (fl < -1) { q.reason = 'Nothing to slap over there'; return q; }
      for (const s of [-0.85, 0.85]) {
        const sx = alongX ? px + s : px, sz = alongX ? pz : pz + s;
        if (Math.abs(heightAt(sx, sz, fl + 0.05, 0.1) - fl) > 0.05) { q.reason = 'Floor in front is uneven'; return q; }
      }
      if (b.max[1] < fl + 2.2 || b.min[1] > fl + 0.05) { q.reason = 'Wall too low'; return q; }
      if (solidAt(px, fl + 1.1, pz)) { q.reason = 'Blocked'; return q; }
      q.x = fx; q.z = fz; q.y = fl + 1.15; q.floor = fl;
      const ang = [0, 0.6, -0.6][rot % 3], c = Math.cos(ang), s = Math.sin(ang);
      q.nx = nx * c - nz * s; q.nz = nx * s + nz * c; q.wnx = nx; q.wnz = nz;
      q.key = `w:${fx.toFixed(2)}:${fz.toFixed(2)}:${nx}:${nz}`;
    } else {
      if (h.ny > -0.5 || kind !== 'roof') { q.reason = 'Overhead trap — aim at a roof underside'; return q; }
      const b = h.box;
      const cx = Math.floor(h.x / GRID) * GRID + GRID / 2, cz = Math.floor(h.z / GRID) * GRID + GRID / 2;
      if (cx - 1 < b.min[0] - 0.01 || cx + 1 > b.max[0] + 0.01 || cz - 1 < b.min[2] - 0.01 || cz + 1 > b.max[2] + 0.01) { q.reason = 'Needs more roof'; return q; }
      const fl = heightAt(cx, cz, b.min[1] - 0.5, 0);
      q.x = cx; q.z = cz; q.y = b.min[1]; q.floor = fl;
      q.key = `c:${cx}:${cz}`;
    }
    const occ = S.traps.find((t) => t.key === q.key);
    if (occ) { q.sellId = occ.id; q.reason = 'Already a trap there'; return q; }
    if (S.money < cost) { q.reason = 'Not enough shrapnel'; q.poor = true; return q; }
    q.ok = true;
    return q;
  }

  function placeTrap(q) {
    if (!q.ok) { ev('deny', { text: q.reason }); return null; }
    const T = TRAP_BY_ID[q.type], cost = trapCost(T);
    S.money -= cost;
    const tr = {
      id: S.nextId++, type: q.type, mount: q.mount, key: q.key, x: q.x, y: q.y, z: q.z, nx: q.nx, nz: q.nz,
      wnx: q.wnx || 0, wnz: q.wnz || 0, floor: q.floor ?? q.y, rot: q.rot, cd: 0, phase: 'idle', pt: 0, disabledT: 0,
      inside: new Set(), prevInside: new Set(), fired: 0, spent: cost, tier: 1,
      hp: T.hp || 0, maxHp: T.hp || 0,
    };
    S.traps.push(tr);
    if (tr.type === 'barricade') {
      S.barricadesCount++;
      boxes.push({ min: [tr.x - 0.95, tr.y, tr.z - 0.95], max: [tr.x + 0.95, tr.y + 1.35, tr.z + 0.95], kind: 'barricade', look: 'barricade', trapId: tr.id });
      rebuildNav();
    }
    ev('trap', { act: 'place', trap: tr });
    if (S.level === 1 && S.wave === 0 && S.phase === 'build' && S.traps.length === 1 && S.buildT > 6) {
      S.buildT = 6;
      ev('msg', { text: 'Choice trap! Wave 1 incoming in 6s (or press G)', small: true });
    }
    return tr;
  }

  function sellTrap(id) {
    const i = S.traps.findIndex((t) => t.id === id);
    if (i < 0) return false;
    const tr = S.traps[i];
    const v = Math.round(tr.spent * (S.phase === 'wave' ? 0.6 : SELL_REFUND));
    S.money += v; S.traps.splice(i, 1);
    if (tr.type === 'barricade') { S.barricadesCount = Math.max(0, S.barricadesCount - 1); removeBarricadeBox(tr.id); }
    ev('trap', { act: 'sell', trap: tr, value: v });
    return true;
  }

  function upgradeTrap(id) {
    const tr = S.traps.find((t) => t.id === id);
    if (!tr) return false;
    if (tr.wrecked) {
      const repCost = Math.round(trapCost(TRAP_BY_ID[tr.type]) * 0.4);
      if (S.money < repCost) { ev('deny', { text: `Need ${repCost} shrapnel to repair` }); return false; }
      S.money -= repCost; tr.spent += repCost; tr.wrecked = false; tr.disabledT = 0;
      if (tr.type === 'barricade') tr.hp = tr.maxHp;
      ev('trap', { act: 'enable', trap: tr });
      return true;
    }
    if (tr.tier >= 3 && !(tr.type === 'barricade' && tr.hp < tr.maxHp)) { ev('deny', { text: 'Already Tier 3 maxed out!' }); return false; }
    const cost = tr.tier >= 3 ? 35 : upgradeCost(tr);
    if (S.money < cost) { ev('deny', { text: 'Not enough shrapnel to upgrade' }); return false; }
    S.money -= cost; tr.spent += cost;
    if (tr.tier < 3) tr.tier++;
    if (tr.type === 'barricade') { tr.maxHp = [180, 280, 420][tr.tier - 1]; tr.hp = tr.maxHp; }
    ev('trap', { act: 'upgrade', trap: tr, tier: tr.tier, cost });
    return true;
  }

  function destroyTrap(tr, reason, act = 'demolish') {
    if (!tr || tr.wrecked) return false;
    tr.wrecked = true;
    tr.disabledT = 9999;
    if (tr.type === 'barricade') {
      S.barricadesCount = Math.max(0, S.barricadesCount - 1);
      removeBarricadeBox(tr.id);
    }
    ev('trap', { act: 'disable', trap: tr });
    ev('msg', { text: (reason || 'Trap wrecked!') + ' (Press E to repair for 40%)', small: true });
    return true;
  }

  function damageBarricade(tr, dmg) {
    if (!tr || tr.type !== 'barricade' || tr.hp <= 0) return;
    tr.hp -= dmg;
    ev('trap', { act: 'hurt', trap: tr, dmg });
    if (tr.hp <= 0) {
      const i = S.traps.findIndex((t) => t.id === tr.id);
      if (i >= 0) S.traps.splice(i, 1);
      S.barricadesCount = Math.max(0, S.barricadesCount - 1);
      removeBarricadeBox(tr.id);
      ev('trap', { act: 'break', trap: tr });
      ev('msg', { text: 'They smashed a Pallet Barricade!', small: true });
    }
  }

  // ------------------------------------------------------------------ roguelite boons
  function offerBoons() {
    const pool = BOONS.filter((b) => (S.boons[b.id] || 0) < b.max);
    const pick = [];
    while (pick.length < 3 && pool.length) pick.push(pool.splice(Math.floor(rng() * pool.length), 1)[0].id);
    S.boonOffer = pick;
    ev('boonOffer', { ids: pick });
  }
  function chooseBoon(i) {
    if (!S.boonOffer) return false;
    const id = S.boonOffer[clamp(i | 0, 0, S.boonOffer.length - 1)];
    S.boonOffer = null;
    S.boons[id] = (S.boons[id] || 0) + 1;
    S.boonsPicked++;
    const P = S.player;
    if (id === 'restock') { S.fridgeMax += 2; S.fridge = Math.min(S.fridgeMax, S.fridge + 5); }
    else if (id === 'cash') S.money += 400;
    else if (id === 'hp') { P.hpMax = hpMax(); P.hp = Math.min(P.hpMax, P.hp + 25); }
    else if (id === 'fizzRegen') { P.fizzMax = fizzMax(); }
    const B = BOONS.find((b) => b.id === id);
    ev('boonPicked', { id, name: B.name, rank: S.boons[id] });
    return true;
  }

  // ------------------------------------------------------------------ waves
  function startWave(opts = null) {
    if (S.phase !== 'build') return;
    if (S.boonOffer) chooseBoon(0); // headless / impatient: take the first card
    const bonus = Math.floor(S.buildT * ECONOMY.earlyPerSec);
    if (bonus > 0 && S.wave > 0) { S.money += bonus; ev('msg', { text: `Early start: +${bonus} shrapnel`, small: true }); }
    S.spicy = !!(opts && opts.spicy);
    if (S.spicy) { S.spicyWaves = (S.spicyWaves || 0) + 1; ev('msg', { text: 'SPICY SEND! +25% pests for +40% shrapnel & +1 Golden Tinny!', small: true }); }
    const W = S.nextWave;
    const q = [], nd = S.layout.doors.length;
    let alt = 0;
    for (const [type, count, every, door, delay] of W.groups) {
      const cnt = S.spicy ? Math.ceil(count * 1.25) : count;
      for (let i = 0; i < cnt; i++) q.push({ t: delay + i * every + rng() * 0.25, type, door: door === 'A' ? (alt++) % nd : door === 'L' ? 0 : nd - 1 });
    }
    q.sort((a, b) => a.t - b.t);
    S.spawnQ = q; S.waveTotal = q.length; S.spawned = 0; S.waveT = 0; S.phase = 'wave';
    ev('waveStart', { wave: S.wave, name: W.name, mutator: S.mutator, spicy: S.spicy });
  }

  function spawnEnemy(type, door, opts = null) {
    const D = ENEMIES[type], dr = S.layout.doors[door];
    const d = waveDifficulty(S.level, S.wave);
    const mut = S.mutator;
    const elite = !opts && !D.boss && d >= 2 && rng() < Math.min(0.35, 0.08 + d * 0.025 + (mut?.eliteBonus || 0));
    const affixPool = ['fireproof', 'unstoppable', 'armored'];
    const affix = !opts && !D.boss && d >= 1 && rng() < Math.min(0.4, 0.06 + d * 0.025 + (mut?.affixBonus || 0))
      ? affixPool[Math.floor(rng() * affixPool.length)]
      : null;
    const hp = elite ? Math.round(D.hp * 1.65) : D.hp;
    const e = {
      id: S.nextId++, type, x: opts ? opts.x : dr.x + (rng() - 0.5) * 2.4, y: opts ? opts.y : 0, z: opts ? opts.z : dr.z + rng() * 0.6, vx: 0, vy: 0, vz: 0,
      yaw: 0, hp, maxHp: hp, elite, affix, bountyMul: elite ? 2 : 1,
      path: opts ? opts.path : S.layout.paths[door], route: opts ? opts.route : null, door, wp: opts ? opts.wp : 0, start: null, onGround: true, dead: false,
      stunT: 0, slowT: 0, slowMul: 1, burnT: 0, burnDps: 0, wetX: 0, wetZ: 0, onWet: false, mar: false,
      chain: [], chainT: -9, lastSrc: '', shootT: 1 + rng() * 1.5, shots: 0, mode: 'walk', hurtT: -9,
      bob: rng() * 10, airT: 0, poopCd: 2 + rng() * 4, tauntT: 0, honkT: 3 + rng() * 6, jumpCd: 0, judged: 0, dashT: 0, planT: 1 + rng(), sideT: 0, sideX: 0, sideZ: 0,
      stuckT: 0, lastX: dr.x, lastZ: dr.z, unstickSide: rng() < 0.5 ? 1 : -1, useNav: false, stealing: 0, avoidCd: rng() * 0.1, lastTrapN: -1,
      gravyT: 0, gravyRootT: 0, gravyImmT: 0, gravyTickT: 0, chewCd: 0, shockCd: D.shockCd ? D.shockCd * 0.5 : 0, shockWind: 0, ticketCd: D.ticketCd ? D.ticketCd * 0.55 : 0, demolishCd: D.demolishCd ? D.demolishCd * 0.65 : 0,
      orbitDir: rng() < 0.5 ? 1 : -1, orbitR: 4.5 + rng() * 1.8, orbitT: 1.6 + rng() * 2.0, orbitAng: rng() * Math.PI * 2, circleT: 0,
      chewTrapId: 0, chewTrapT: 0, trapChewCd: 0, chewTried: type === 'mower' ? new Set() : null,
      vaultCd: 0, curledT: 0, sabotageCd: 1.5 + rng(), knifeCd: 2.0 + rng() * 1.5,
      warpTarget: null, warpRolled: false, warpSeekT: 0,
      bogT: 0, dogCd: 1.5, dogId: 0, biteCd: 0, zigT: rng() * 6,
    };
    if (D.flyer && !opts) { e.y = D.flyY || 2.2; e.onGround = false; }
    e.start = { x: e.x, z: e.z };
    if (!opts) chooseRoute(e, true);
    S.enemies.push(e);
    S.spawned++;
    ev('spawn', { id: e.id, etype: type, x: e.x, z: e.z, elite: e.elite, affix: e.affix });
  }

  // ------------------------------------------------------------------ combat
  function tag(e, t) {
    if (S.t - e.chainT > 3) e.chain.length = 0;
    e.chainT = S.t;
    if (e.chain.includes(t)) return; // only a NEW kind of hit extends the chain (no ping-pong farming)
    e.chain.push(t);
    if (e.chain.length >= 2 && e.chain.length <= 6 && e.chain.some(isTrapTag)) comboLink(e);
  }

  function addFever(amt) {
    const F = S.fever;
    if (!F || amt <= 0) return;
    F.idleT = 0;
    if (F.active) return;
    F.meter = Math.min(FEVER.max, F.meter + amt);
    if (F.meter >= FEVER.max) {
      F.active = true; F.meter = FEVER.max; F.t = FEVER.duration; F.ext = 0;
      ev('feverStart', { duration: FEVER.duration });
    }
  }

  function comboLink(e) {
    const n = e.chain.length;
    const C = S.combo;
    C.streak++; C.streakT = 4; C.links++; S.stats.combos++;
    addFever(FEVER.comboGain);
    if (C.streak > C.best) C.best = C.streak;
    const bonus = Math.round(3 * n * (1 + 0.1 * Math.min(C.streak, 10)));
    const pool = CALLOUTS[Math.min(n - 2, CALLOUTS.length - 1)];
    const text = pool[Math.floor(rng() * pool.length)];
    dropPickup(e.x, e.y + 0.8, e.z, bonus);
    ev('combo', { text, chain: e.chain.map(tagName).join(' → '), n, bonus, streak: C.streak, x: e.x, y: e.y, z: e.z });
  }

  function dropPickup(x, y, z, v) {
    if (S.pickups.length >= 45) { S.money += v; return; }
    S.pickups.push({ id: S.nextId++, x, y, z, vy: 4 + rng() * 2, vx: (rng() - 0.5) * 3, vz: (rng() - 0.5) * 3, v, t: 0 });
  }

  function damage(e, dmg, src, o) {
    if (e.dead || e.stealing > 0) return;
    const D = ENEMIES[e.type];
    if (e.shielded && src !== 'shamanBreak' && src !== 'pit' && src !== 'chips') {
      ev('shieldDeflect', { x: e.x, y: e.y + D.height * 0.7, z: e.z, shamanId: e.shieldShamanId });
      return;
    }
    let mult = 1;
    if (e.gravyT > 0 && (src === 'sizzle' || src === 'zapper' || src === 'pie' || src === 'canBomb')) mult *= 1.25;
    if (dmg > 0) {
      if (src === 'zapper' && (e.onWet || e.chain.includes('wet'))) {
        mult *= 1.45; e.stunT = Math.max(e.stunT, 0.5);
        ev('synergy', { text: 'ELECTRO-SKID!', color: '#66ccff', x: e.x, y: e.y + D.height + 0.4, z: e.z });
      } else if (src === 'sizzle' && (e.mar || e.chain.includes('marmite')) && e.affix !== 'fireproof') {
        mult *= 1.4; e.burnT = Math.max(e.burnT, 3.0);
        ev('synergy', { text: 'FLAMING SPREAD!', color: '#ff7a1a', x: e.x, y: e.y + D.height + 0.4, z: e.z });
      } else if ((src === 'jandal' || src === 'gate' || src === 'stomper') && (!e.onGround || e.chain.includes('catapult'))) {
        mult *= 1.35;
        ev('synergy', { text: 'AIRBORNE SLAM!', color: '#ffd21f', x: e.x, y: e.y + D.height + 0.4, z: e.z });
      }
    }
    if (D.ute && (e.bogT > 0 || e.stunT > 0) && dmg > 0) mult *= 1.6;
    if (e.affix === 'fireproof' && src === 'sizzle') mult *= 0.35;
    if (e.affix === 'armored') {
      if (src === 'fizz' || src === 'jandal') mult *= 0.65;
      else if (src === 'zapper' || src === 'pie' || src === 'canBomb') mult *= 1.25;
    }
    if (D.spiky && dmg > 0) {
      if (src === 'pie' || src === 'canBomb' || src === 'sizzle' || src === 'bbq' || src === 'zapper') {
        if (e.curledT > 0) { e.curledT = 0; mult *= 1.35; }
      } else if (e.curledT > 0 && (src === 'fizz' || src === 'hoist')) {
        mult *= 0.3;
      } else if (e.curledT <= 0 && (src === 'fizz' || src === 'hoist' || src === 'jandal' || src === 'stomper')) {
        e.curledT = 2.6; ev('hedgehogCurl', { x: e.x, y: e.y, z: e.z });
      }
    }
    if (D.boss && dmg > 0) {
      if (src === 'gate' || src === 'stomper' || src === 'pie' || src === 'canBomb') mult *= 1.6;
      else if (o && o.hitDir) {
        const fwdX = -Math.sin(e.yaw), fwdZ = -Math.cos(e.yaw);
        const dot = o.hitDir.x * fwdX + o.hitDir.z * fwdZ;
        if (src === 'fizz' && e.stunT <= 0 && dot < -0.25) {
          ev('shieldBlock', { x: e.x, y: e.y + 1.45, z: e.z });
          return;
        }
        if (dot < -0.25) { mult *= 0.6; ev('armorHit', { x: e.x, y: e.y + 1.2, z: e.z }); }
        else if (dot > 0.25) mult *= 2.0; // backstab weak spot!
      }
    }
    if (dmg > 0 && bn('trapDmg') && isTrapTag(src)) mult *= 1 + 0.15 * bn('trapDmg');
    if (dmg > 0 && bn('fizzDmg') && (src === 'fizz' || src === 'pie' || src === 'canBomb')) mult *= 1 + 0.2 * bn('fizzDmg');
    if (o && o.crit && (P_PERKS.critEdge || 0) > 0) mult *= 1 + 0.15 * (P_PERKS.critEdge || 0);
    const finalDmg = dmg * mult;
    e.hp -= finalDmg; e.hurtT = S.t;
    if (dmg > 0 && bn('chainFizz') && (src === 'fizz' || src === 'pie') && !(o && o.chained)) {
      let arcs = bn('chainFizz');
      for (const g of S.enemies) {
        if (arcs <= 0) break;
        if (g.dead || g.id === e.id) continue;
        if (Math.hypot(g.x - e.x, g.z - e.z) <= 4.5) {
          arcs--;
          damage(g, Math.max(4, Math.round(finalDmg * 0.35)), 'zap', { chained: true });
        }
      }
    }
    if (D.brood && finalDmg >= 30 && e.hp > 0 && (e.broodCd || 0) <= 0) {
      e.broodCd = 1.6;
      for (let i = 0; i < 2; i++) {
        const ang = rng() * Math.PI * 2;
        spawnEnemy('wetaling', e.door, { x: e.x + Math.cos(ang) * 0.7, y: e.y + 0.1, z: e.z + Math.sin(ang) * 0.7, path: e.path, route: e.route, wp: e.wp });
      }
      ev('wetaBurst', { x: e.x, y: e.y, z: e.z });
    }
    if (o && (o.kx || o.kz || o.ky)) {
      const m = D.mass;
      const km = (S.mutator?.knockMul || 1) * (1 + 0.2 * bn('knock')) * (S.fever.active ? FEVER.knockMul : 1);
      e.vx += ((o.kx || 0) * km) / m; e.vz += ((o.kz || 0) * km) / m; e.vy += ((o.ky || 0) * km) / Math.sqrt(m);
      if (o.ky && e.vy > 0.5) e.onGround = false;
    }
    e.lastSrc = src;
    tag(e, src);
    if (o && o.crit) addFever(FEVER.critGain);
    ev('hit', { id: e.id, etype: e.type, x: e.x, y: e.y + D.height * 0.7, z: e.z, dmg: finalDmg, crit: !!(o && o.crit), src });
    if (e.hp <= 0) kill(e, src);
  }

  function kill(e, how) {
    if (e.dead) return;
    e.dead = true;
    const D = ENEMIES[e.type];
    // charge the Rain of Chips (chip kills don't count, or it would recharge itself)
    if (how !== 'chips' && !S.rain.active && S.chipMeter < CHIPS.need) {
      S.chipMeter = Math.min(CHIPS.need, S.chipMeter + CHIPS.points[e.type] * (1 + 0.25 * bn('chips')));
      if (S.chipMeter >= CHIPS.need) ev('chipsReady', {});
    }
    const chainMult = e.chain.length >= 4 ? 2.0 : e.chain.length === 3 ? 1.5 : 1.0;
    const yeetMul = (how === 'pit' && S.layout.blueprint?.rule === 'yeetBonus') ? 2 : (how === 'pit' && S.layout.blueprint?.rule === 'tideCycle' && Math.floor(S.t / 16) % 2 === 0) ? 1.5 : 1;
    const bounty = Math.round(D.bounty * chainMult * yeetMul * (e.bountyMul || 1) * (S.mutator?.bountyMul || 1) * (S.spicy ? 1.4 : 1) * (1 + 0.15 * bn('bounty')) * (S.fever.active ? FEVER.bountyMul : 1));
    S.money += bounty; S.stats.kills++;
    if (S.stats.byTag) S.stats.byTag[how] = (S.stats.byTag[how] || 0) + 1;
    if (e.gravyRootT > 0 && bn('gravySpread')) {
      const gy = Math.max(0, heightAt(e.x, e.z, e.y + 0.5, 0.7));
      S.hazards.push({ id: S.nextId++, kind: 'gravy', x: e.x, y: gy, z: e.z, r: 2.5, life: 4.5 });
      ev('gravySplash', { x: e.x, y: gy, z: e.z });
    }
    if (how === 'pit') { S.stats.yeets++; addFever(FEVER.yeetGain); }
    if (S.fever.active && S.fever.ext < FEVER.maxExt) {
      const add = Math.min(FEVER.extPerKill, FEVER.maxExt - S.fever.ext);
      S.fever.t += add; S.fever.ext += add;
    }
    if (e.chain.length >= 2) S.player.fizz = Math.min(S.player.fizzMax, S.player.fizz + FIZZ.comboGain);
    if (e.chain.length >= 3) dropPickup(e.x, e.y + 0.8, e.z, 12 * e.chain.length);
    if (D.boss) {
      for (let i = 0; i < 6; i++) dropPickup(e.x + (rng() - 0.5) * 2, e.y + 1.2, e.z + (rng() - 0.5) * 2, 35);
      if (D.ute) ev('uteDestroyed', { id: e.id, x: e.x, y: e.y, z: e.z, yaw: e.yaw });
    } else if (e.type === 'shaman') {
      const r2 = (D.shieldR + 0.9) * (D.shieldR + 0.9);
      for (const g of S.enemies) {
        if (g.dead || g.id === e.id) continue;
        const dx = g.x - e.x, dz = g.z - e.z;
        if (g.shieldShamanId === e.id || dx * dx + dz * dz <= r2) {
          g.shielded = false; g.shieldShamanId = 0;
          g.stunT = Math.max(g.stunT, 2.2); g.vx *= 0.2; g.vz *= 0.2;
        }
      }
      ev('shamanShatter', { x: e.x, y: e.y + 0.6, z: e.z, r: D.shieldR });
    } else if (D.brood) {
      if (how === 'pit' || how === 'sizzle' || how === 'bbq') {
        ev('wetaFried', { x: e.x, y: e.y, z: e.z });
      } else {
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          spawnEnemy('wetaling', e.door, { x: e.x + Math.cos(ang) * 0.85, y: e.y + 0.15, z: e.z + Math.sin(ang) * 0.85, path: e.path, route: e.route, wp: e.wp });
        }
        ev('wetaBurst', { x: e.x, y: e.y, z: e.z });
      }
    } else if (e.type === 'possum' && e.loot > 0) {
      const pinata = Math.round(e.loot * 2);
      const chunks = Math.min(5, Math.max(2, Math.ceil(pinata / 12)));
      const each = Math.max(1, Math.round(pinata / chunks));
      for (let i = 0; i < chunks; i++) dropPickup(e.x + (rng() - 0.5) * 1.4, e.y + 1.0, e.z + (rng() - 0.5) * 1.4, each);
      ev('possumPinata', { x: e.x, y: e.y + 1.0, z: e.z, v: each * chunks });
    }
    ev('kill', { id: e.id, etype: e.type, x: e.x, y: e.y, z: e.z, how, bounty, chain: e.chain.length, mult: chainMult });
  }

  function hurtPlayer(dmg, x, z) {
    const P = S.player;
    if (P.dead || P.dashT > 0) return;
    P.hp -= dmg; P.lastHurt = S.t;
    ev('playerHurt', { dmg, x, z });
    if (P.hp <= 0) { P.hp = 0; P.dead = true; P.respawnT = PLAYER.respawn; ev('playerDead', {}); }
  }

  function respawnPlayer(msg) {
    const P = S.player;
    const PLAYER_SPAWN = S.layout.playerSpawn;
    Object.assign(P, {
      x: PLAYER_SPAWN.x, y: PLAYER_SPAWN.y, z: PLAYER_SPAWN.z,
      prevX: PLAYER_SPAWN.x, prevY: PLAYER_SPAWN.y, prevZ: PLAYER_SPAWN.z,
      prevYaw: P.yaw, vx: 0, vy: 0, vz: 0, hp: hpMax(), hpMax: hpMax(), dead: false, dashT: 0, freezeT: 0,
    });
    if (msg) ev('respawn', { text: msg });
  }

  function fire(cmd) {
    const P = S.player, W = WEAPONS[P.weapon];
    const fy = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = -fz, rz = fy; // forward / right of the aim yaw
    const mx = P.x + fy * 0.55 + rx * 0.38, my = P.y + 1.42, mz = P.z + fz * 0.55 + rz * 0.38;
    const hit = raycastAll(cmd.rayO, cmd.rayD, 150);
    let dx = hit.x - mx, dy = hit.y - my, dz = hit.z - mz;
    let dist = Math.hypot(dx, dy, dz);
    if (dist < 1.2) { dx = cmd.rayD.x; dy = cmd.rayD.y; dz = cmd.rayD.z; dist = 30; } else { dx /= dist; dy /= dist; dz /= dist; }
    // gravity compensation so the arc lands on the reticle point
    const tf = Math.min(dist, 60) / W.speed;
    const lift = 0.5 * W.gravity * tf;
    S.shots.push({ id: S.nextId++, w: P.weapon, x: mx, y: my, z: mz, vx: dx * W.speed, vy: dy * W.speed + lift, vz: dz * W.speed, life: W.life });
    P.fireCd = S.fever.active ? W.every / FEVER.fireRateMul : W.every; P.firedT = S.t; P.faceAimT = 0.7;
    ev('fire', { w: P.weapon, x: mx, y: my, z: mz, dx, dy, dz });
  }

  function altFire(cmd, charge = 0) {
    const P = S.player, W = WEAPONS[P.weapon];
    if (!S.fever.active) {
      if (P.fizz < W.altCost) { ev('deny', { text: `Need ${W.altCost} Fizz for ${W.altName}!` }); return; }
      P.fizz -= W.altCost;
    }
    const fy = -Math.sin(P.yaw), fz = -Math.cos(P.yaw), rx = -fz, rz = fy;
    const mx = P.x + fy * 0.55 + rx * 0.38, my = P.y + 1.42, mz = P.z + fz * 0.55 + rz * 0.38;
    const hit = raycastAll(cmd.rayO, cmd.rayD, 150);
    let dx = hit.x - mx, dy = hit.y - my, dz = hit.z - mz;
    let dist = Math.hypot(dx, dy, dz);
    if (dist < 1.2) { dx = cmd.rayD.x; dy = cmd.rayD.y; dz = cmd.rayD.z; dist = 25; } else { dx /= dist; dy /= dist; dz /= dist; }
    const spd = 23 + charge * 4, grav = 16, tf = Math.min(dist, 45) / spd;
    const wKind = P.weapon === 'fizz' ? 'canBomb' : 'gravyShot';
    S.shots.push({ id: S.nextId++, w: wKind, x: mx, y: my, z: mz, vx: dx * spd, vy: dy * spd + 0.5 * grav * tf, vz: dz * spd, life: 3.5, charge });
    P.fireCd = 0.45; P.firedT = S.t; P.faceAimT = 0.7;
    if (wKind === 'canBomb') P.throwT = S.t;
    ev('fire', { w: wKind, x: mx, y: my, z: mz, dx, dy, dz, charge });
  }

  // ------------------------------------------------------------------ player
  function stepPlayer(h, cmd) {
    const P = S.player;
    P.prevX = P.x; P.prevY = P.y; P.prevZ = P.z; P.prevYaw = P.yaw;
    P.fireCd -= h; P.dashCd -= h; P.faceAimT -= h;
    P.portalCd = Math.max(0, (P.portalCd || 0) - h);
    P.warpTipCd = Math.max(0, (P.warpTipCd || 0) - h);
    P.bounceCd = Math.max(0, (P.bounceCd || 0) - h);
    P.slowT = Math.max(0, (P.slowT || 0) - h);
    P.ankleBiteT = Math.max(0, (P.ankleBiteT || 0) - h);
    P.freezeT = Math.max(0, (P.freezeT || 0) - h);
    if (P.dead) {
      P.respawnT -= h;
      if (P.respawnT <= 0) respawnPlayer('Harden up! Back on the porch.');
      return;
    }
    const frozen = P.freezeT > 0;
    let wx = frozen ? 0 : cmd.mx, wz = frozen ? 0 : cmd.mz;
    const wl = Math.hypot(wx, wz);
    if (wl > 1) { wx /= wl; wz /= wl; }
    P.moving = frozen ? 0 : Math.min(1, wl);
    if (!frozen) {
      if (cmd.swap) { P.weapon = P.weapon === 'fizz' ? 'pie' : 'fizz'; ev('swap', { w: P.weapon }); }
      if (cmd.jump && P.onGround) { P.vy = PLAYER.jump; P.onGround = false; P.ankleBiteT = 0; ev('jump', {}); }
      if (cmd.dash && P.dashCd <= 0) {
        P.ankleBiteT = 0;
        let dx = wx, dz = wz;
        if (wl < 0.1) { dx = -Math.sin(P.yaw); dz = -Math.cos(P.yaw); }
        const l = Math.hypot(dx, dz) || 1;
        P.dashX = dx / l; P.dashZ = dz / l; P.dashT = PLAYER.dashTime; P.dashCd = S.fever.active ? PLAYER.dashCd * FEVER.dashCdMul : PLAYER.dashCd;
        ev('dash', { x: P.x, y: P.y, z: P.z });
      }
    }
    if (frozen) {
      P.vx = 0; P.vz = 0; P.dashT = 0; P.shakeT = 0;
    } else if (P.dashT > 0) {
      P.dashT -= h;
      P.vx = P.dashX * PLAYER.dashSpeed; P.vz = P.dashZ * PLAYER.dashSpeed;
      if (P.dashT <= 0) { P.vx *= 0.35; P.vz *= 0.35; }
    } else {
      const a = (P.onGround ? PLAYER.accel : PLAYER.airAccel) * h;
      const pSpd = PLAYER.speed * (P.slowT > 0 ? 0.55 : 1) * (P.ankleBiteT > 0 ? 0.65 : 1) * (S.fever.active ? FEVER.speedMul : 1);
      const tx = wx * pSpd - P.vx, tz = wz * pSpd - P.vz;
      const tl = Math.hypot(tx, tz);
      if (tl <= a) { P.vx += tx; P.vz += tz; } else { P.vx += (tx / tl) * a; P.vz += (tz / tl) * a; }
    }
    P.vy -= PLAYER.gravity * h;
    const wasGround = P.onGround, y0 = P.y;
    if (!frozen) {
      const stepDist = Math.hypot(P.vx * h, P.vz * h);
      const sub = stepDist > PLAYER.radius * 0.75 ? Math.ceil(stepDist / (PLAYER.radius * 0.75)) : 1;
      for (let s = 0; s < sub; s++) {
        P.x += (P.vx * h) / sub; P.z += (P.vz * h) / sub;
        collideCylinder(P, PLAYER.radius, PLAYER.height, PLAYER.stepUp);
      }
      const A0 = S.layout.arena;
      P.x = clamp(P.x, A0.x0 + PLAYER.radius, A0.x1 - PLAYER.radius);
      P.z = clamp(P.z, A0.z0 + PLAYER.radius, A0.z1 - PLAYER.radius);
      collideCylinder(P, PLAYER.radius, PLAYER.height, PLAYER.stepUp);
    }
    P.y += P.vy * h;
    if (P.vy > 0) {
      const c = ceilingAt(P.x, P.z, y0 + PLAYER.height - 0.05);
      if (P.y + PLAYER.height > c) { P.y = c - PLAYER.height; P.vy = 0; }
    }
    const g = heightAt(P.x, P.z, Math.max(P.y, y0), PLAYER.stepUp);
    if (P.y <= g + 0.02 && P.vy <= 0) { P.y = g; P.vy = 0; P.onGround = true; }
    else if (wasGround && P.vy <= 0 && y0 - g < 0.35 && y0 - g > 0) { P.y = g; P.vy = 0; P.onGround = true; } // stick to small drops
    else P.onGround = false;
    if (P.y < PIT.killY) { P.hp = 0; P.dead = true; P.respawnT = PLAYER.respawn; P.vx = P.vy = P.vz = 0; ev('playerDead', { pit: true }); return; }
    if (!frozen && P.bounceCd <= 0 && S.bouncePads) {
      for (const bp of S.bouncePads) {
        if (Math.hypot(P.x - bp.x, P.z - bp.z) < 1.25 && Math.abs(P.y - bp.y) < 1.2) {
          P.vy = bp.vy || 13.5; P.onGround = false; P.bounceCd = 0.45;
          ev('bounce', { x: bp.x, y: bp.y, z: bp.z });
          break;
        }
      }
    }
    if (!frozen && S.layout.portals) {
      for (const p of S.layout.portals) {
        if (Math.hypot(P.x - p.x, P.z - p.z) >= 1.35 || Math.abs(P.y - p.y) >= 1.5) continue;
        if (p.kind === 'warp') {
          if (P.warpTipCd <= 0) { P.warpTipCd = 5.0; ev('msg', { text: 'Purple Pest Warp — knock pests in to send them back to start!', small: true }); }
          continue;
        }
        if (P.portalCd <= 0 && p.kind === 'player') {
          const ny = Math.max(0, heightAt(p.destX, p.destZ, 4, 0.7));
          const ox = P.x, oy = P.y, oz = P.z;
          P.x = P.prevX = p.destX; P.z = P.prevZ = p.destZ; P.y = P.prevY = ny;
          P.portalCd = 1.8;
          ev('portal', { who: 'player', x: ox, y: oy, z: oz, tx: P.x, ty: P.y, tz: P.z, color: p.color });
          break;
        }
      }
    }

    if (!frozen) {
      // facing: aim direction when firing / strafing / building, else the way we walk
      const strafing = Math.abs(cmd.strafe) > 0.3;
      let target = null;
      if (P.faceAimT > 0 || strafing || cmd.build || cmd.fire) target = cmd.aimYaw;
      else if (Math.hypot(P.vx, P.vz) > 1) target = Math.atan2(-P.vx, -P.vz);
      if (target !== null) P.yaw += angDiff(P.yaw, target) * Math.min(1, (P.faceAimT > 0 || cmd.fire ? 20 : 11) * h);
    }

    if (!frozen && !cmd.build) {
      if (P.weapon === 'fizz') {
        if (cmd.altHold && P.fireCd <= 0) {
          if (P.shakeT === 0 && !S.fever.active && P.fizz < WEAPONS.fizz.altCost) {
            if (cmd.altFire) ev('deny', { text: `Need ${WEAPONS.fizz.altCost} Fizz for ${WEAPONS.fizz.altName}!` });
          } else {
            P.shakeT += h; P.faceAimT = 0.25; P.shakeSfxT -= h;
            if (P.shakeSfxT <= 0) { P.shakeSfxT = 0.16; ev('canShake', { pct: Math.min(1, P.shakeT / 1.5), over: P.shakeT > 2.2, x: P.x, y: P.y + 1.5, z: P.z }); }
            if (P.shakeT >= 3.0) {
              P.shakeT = 0; P.fizz = Math.max(0, P.fizz - WEAPONS.fizz.altCost); P.fireCd = 0.5;
              const fx = -Math.sin(P.yaw), fz = -Math.cos(P.yaw);
              P.vx -= fx * 8; P.vz -= fz * 8; P.vy = Math.max(P.vy, 5); P.onGround = false;
              hurtPlayer(8, P.x, P.z);
              ev('canOverShake', { x: P.x, y: P.y + 1.5, z: P.z });
            }
          }
        } else if (P.shakeT > 0) {
          const ch = Math.min(1, P.shakeT / 1.5);
          P.shakeT = 0; P.yaw = P.yaw + angDiff(P.yaw, cmd.aimYaw) * 0.6;
          altFire(cmd, ch);
        } else if (cmd.altFire && P.fireCd <= 0) {
          P.yaw = P.yaw + angDiff(P.yaw, cmd.aimYaw) * 0.6; altFire(cmd, 0);
        } else if (cmd.fire && P.fireCd <= 0) {
          P.yaw = P.yaw + angDiff(P.yaw, cmd.aimYaw) * 0.6; fire(cmd);
        }
      } else {
        P.shakeT = 0;
        if ((cmd.altFire || cmd.altHold) && P.fireCd <= 0) { P.yaw = P.yaw + angDiff(P.yaw, cmd.aimYaw) * 0.6; altFire(cmd, 0); }
        else if (cmd.fire && P.fireCd <= 0) { P.yaw = P.yaw + angDiff(P.yaw, cmd.aimYaw) * 0.6; fire(cmd); }
      }
    } else {
      P.shakeT = 0;
    }
    P.fizz = Math.min(P.fizzMax, P.fizz + fizzRegen() * h);
    if (S.t - P.lastHurt > PLAYER.regenDelay) P.hp = Math.min(P.hpMax || PLAYER.hp, P.hp + PLAYER.regen * h);
  }

  // ------------------------------------------------------------------ traps
  function inZone(tr, e) {
    if (tr.type === 'barricade') return false;
    const D = ENEMIES[e.type];
    if (tr.mount === 'floor') {
      if (D.flyer) return false; // Swooping Magpies fly over floor traps!
      return Math.abs(e.x - tr.x) < 1.05 + D.radius * 0.3 && Math.abs(e.z - tr.z) < 1.05 + D.radius * 0.3 && Math.abs(e.y - tr.y) < 0.45;
    }
    if (tr.mount === 'wall') {
      const T = TRAP_BY_ID[tr.type];
      const dx = e.x - tr.x, dz = e.z - tr.z;
      const d = dx * tr.wnx + dz * tr.wnz, s = -dx * tr.wnz + dz * tr.wnx;
      return d > -0.2 && d < T.reach + D.radius && Math.abs(s) < 1.3 + D.radius * 0.5 && e.y > tr.floor - 0.6 && e.y < tr.floor + 2.7;
    }
    return Math.abs(e.x - tr.x) < 1.4 + D.radius * 0.4 && Math.abs(e.z - tr.z) < 1.4 + D.radius * 0.4 && e.y < tr.y && e.y > tr.y - 3.6;
  }

  function stepTraps(h) {
    for (let i = 0; i < S.enemies.length; i++) { const e = S.enemies[i]; e.onWet = false; e.mar = false; }
    const cs = cdScale();
    for (const tr of S.traps) {
      if (tr.type === 'barricade' || tr.wrecked) continue;
      const oc = S.fever.active && (bn('feverMagnet') > 0 || Math.hypot(tr.x - S.player.x, tr.z - S.player.z) <= FEVER.overclockR) ? FEVER.overclockMul : 1;
      tr.cd -= h * oc;
      if (tr.disabledT > 0) { tr.disabledT -= h; if (tr.disabledT <= 0) ev('trap', { act: 'enable', trap: tr }); tr.inside.clear(); continue; }
      const T = TRAP_BY_ID[tr.type], tier = tr.tier || 1;
      if (T.aa) {
        if (tr.cd > 0) continue;
        const rngMax = T.range * [1, 1.15, 1.3][tier - 1];
        let best = null, bestScore = Infinity;
        for (let i = 0; i < S.enemies.length; i++) {
          const e = S.enemies[i];
          if (e.dead || e.stealing > 0 || !ENEMIES[e.type].flyer) continue;
          const dd = Math.hypot(e.x - tr.x, e.y - tr.y, e.z - tr.z);
          if (dd > rngMax) continue;
          // Laser Kiwi prioritizes Shaggy Shamans over Swooping Magpies
          const sc = (tr.type === 'laserkiwi' && e.type === 'shaman' ? -100 : 0) + dd;
          if (sc < bestScore) { bestScore = sc; best = e; }
        }
        if (best) {
          tr.cd = [T.cd, T.cd * 0.82, T.cd * 0.68][tier - 1] * cs;
          tr.fired++;
          tr.aimYaw = Math.atan2(-(best.x - tr.x), -(best.z - tr.z));
          const dmg = T.dmg * [1, 1.35, 1.75][tier - 1];
          const hd = Math.hypot(best.x - tr.x, best.z - tr.z) || 1;
          damage(best, dmg, tr.type, {
            kx: ((best.x - tr.x) / hd) * (tr.type === 'hoist' ? 2.5 : 1.0),
            kz: ((best.z - tr.z) / hd) * (tr.type === 'hoist' ? 2.5 : 1.0),
            crit: tr.type === 'laserkiwi',
          });
          ev('trap', { act: 'fire', trap: tr, tx: best.x, ty: best.y + ENEMIES[best.type].height * 0.5, tz: best.z });
        }
        continue;
      }
      const now = tr.prevInside;
      now.clear();
      for (let i = 0; i < S.enemies.length; i++) { const e = S.enemies[i]; if (!e.dead && inZone(tr, e)) now.add(e); }
      if (tr.type === 'wet') {
        const push = 6 + (tier - 1) * 2.5;
        for (const e of now) {
          if (e.affix === 'unstoppable') continue;
          if (ENEMIES[e.type].vaulter) {
            if (!tr.inside.has(e)) ev('pukekoSplash', { x: e.x, y: e.y, z: e.z });
            continue;
          }
          if (ENEMIES[e.type].spiky) e.curledT = Math.max(e.curledT || 0, 3.0);
          if (ENEMIES[e.type].ute) {
            if (!tr.inside.has(e)) ev('synergy', { text: 'UTE BOGGED!', color: '#5ad1ff', x: e.x, y: e.y + 2.0, z: e.z });
            e.bogT = Math.max(e.bogT || 0, 2.5);
          }
          e.onWet = true; e.wetX = tr.nx; e.wetZ = tr.nz;
          if (!tr.inside.has(e)) {
            damage(e, 0, 'wet', { kx: tr.nx * push, kz: tr.nz * push });
            ev('trap', { act: 'fire', trap: tr, x: e.x, z: e.z }); tr.fired++;
          }
        }
      } else if (tr.type === 'marmite') {
        const slow = [T.slow, 0.20, 0.14][tier - 1], linger = [T.linger, 1.2, 1.6][tier - 1];
        for (const e of now) {
          if (e.affix === 'unstoppable') continue;
          if (ENEMIES[e.type].ute) {
            if (!tr.inside.has(e)) ev('synergy', { text: 'UTE BOGGED!', color: '#c49456', x: e.x, y: e.y + 2.0, z: e.z });
            e.bogT = Math.max(e.bogT || 0, 2.5);
          }
          e.mar = true; e.slowT = linger; e.slowMul = slow;
          if (!tr.inside.has(e)) { tag(e, 'marmite'); ev('trap', { act: 'fire', trap: tr, x: e.x, z: e.z }); tr.fired++; }
        }
      } else if (tr.type === 'sizzle') {
        if (tr.phase === 'idle' && tr.cd <= 0 && now.size) { tr.phase = 'warn'; tr.pt = T.warn; ev('trap', { act: 'warn', trap: tr }); }
        else if (tr.phase === 'warn') {
          tr.pt -= h;
          if (tr.pt <= 0) {
            tr.phase = 'idle'; tr.cd = T.cd * cs; tr.fired++;
            const dmg = [T.dmg, 75, 100][tier - 1], burn = [T.burn, 15, 22][tier - 1];
            ev('trap', { act: 'fire', trap: tr });
            for (const e of now) { if (!e.shielded && e.affix !== 'fireproof') { e.burnT = T.burnT; e.burnDps = burn; } damage(e, dmg, 'sizzle', { ky: 3 }); }
            if (tier >= 2) S.hazards.push({ id: S.nextId++, kind: 'ember', x: tr.x, y: tr.y, z: tr.z, r: 1.4, life: 2.5, dps: burn * 0.8 });
          }
        }
      } else if (tr.type === 'jandal') {
        const cd = [T.cd, 1.5, 1.2][tier - 1] * cs, dmg = [T.dmg, 24, 34][tier - 1];
        if (tr.cd <= 0 && now.size) {
          tr.cd = cd; tr.fired++;
          ev('trap', { act: 'fire', trap: tr });
          const ox = tr.x + tr.wnx * 0.35, oz = tr.z + tr.wnz * 0.35;
          let tgt = null, td = 1e9;
          for (const e of now) { const d = Math.hypot(e.x - ox, e.z - oz); if (d < td) { td = d; tgt = e; } }
          let dx = tr.nx, dz = tr.nz;
          if (tgt) {
            const lead = td / T.speed;
            let ax = tgt.x + tgt.vx * lead - ox, az = tgt.z + tgt.vz * lead - oz;
            const l = Math.hypot(ax, az) || 1; ax /= l; az /= l;
            const c = ax * tr.nx + az * tr.nz;
            if (c > Math.cos(0.7)) { dx = ax; dz = az; }
            else { const sg = Math.sign(tr.nx * az - tr.nz * ax) || 1, a = 0.7 * sg; dx = tr.nx * Math.cos(a) - tr.nz * Math.sin(a); dz = tr.nx * Math.sin(a) + tr.nz * Math.cos(a); }
          }
          S.flyers.push({
            id: S.nextId++, x: ox, y: tgt && ENEMIES[tgt.type].flyer ? tgt.y + 0.3 : tr.floor + 0.85, z: oz,
            vx: dx * T.speed, vy: 2.2, vz: dz * T.speed, dx, dz, life: T.range, hit: new Set(), trapType: 'jandal', dmg, trapId: tr.id,
          });
        }
      } else if (tr.type === 'zapper') {
        if (tr.cd <= 0 && now.size) {
          tr.cd = T.cd * cs; tr.fired++;
          const dmg = [T.dmg, 26, 36][tier - 1];
          const targets = [], hitSet = new Set();
          for (const e of now) {
            hitSet.add(e.id);
            if (!e.shielded) e.stunT = Math.max(e.stunT, T.stun);
            targets.push({ x: e.x, y: e.y + ENEMIES[e.type].height * 0.6, z: e.z });
            damage(e, dmg, 'zapper');
          }
          if (tier >= 2 && targets.length) {
            let chains = tier - 1;
            const anchor = targets[0];
            for (const e of S.enemies) {
              if (chains <= 0 || e.dead || hitSet.has(e.id)) continue;
              if (Math.hypot(e.x - anchor.x, e.z - anchor.z) < 3.5) {
                chains--; hitSet.add(e.id);
                if (!e.shielded) e.stunT = Math.max(e.stunT, T.stun);
                targets.push({ x: e.x, y: e.y + ENEMIES[e.type].height * 0.6, z: e.z });
                damage(e, dmg * 0.85, 'zapper');
              }
            }
          }
          ev('trap', { act: 'fire', trap: tr, targets });
        }
      } else if (tr.type === 'catapult') {
        if (tr.phase === 'idle' && tr.cd <= 0 && now.size) { tr.phase = 'drop'; tr.pt = T.delay; ev('trap', { act: 'warn', trap: tr }); }
        else if (tr.phase === 'drop') {
          tr.pt -= h;
          if (tr.pt <= 0) {
            tr.phase = 'idle'; tr.cd = T.cd * cs; tr.fired++;
            const lift = [T.lift, 15, 17][tier - 1], dmg = [T.dmg, 18, 28][tier - 1];
            ev('trap', { act: 'fire', trap: tr });
            for (const e of now) {
              e.y += 0.05;
              if (tier >= 2 && !e.shielded) e.stunT = Math.max(e.stunT, tier === 2 ? 0.9 : 1.5);
              damage(e, dmg, 'catapult', { kx: tr.nx * T.push, kz: tr.nz * T.push, ky: lift });
              e.onGround = false;
            }
          }
        }
      } else if (tr.type === 'stomper') {
        if (tr.phase === 'idle' && tr.cd <= 0 && now.size) { tr.phase = 'drop'; tr.pt = T.delay; ev('trap', { act: 'warn', trap: tr }); dodgeDrop(tr, now); }
        else if (tr.phase === 'drop') {
          tr.pt -= h;
          if (tr.pt <= 0) {
            tr.phase = 'idle'; tr.cd = [T.cd, 1.15, 0.95][tier - 1] * cs; tr.fired++;
            const dmg = [T.dmg, 60, 85][tier - 1];
            ev('trap', { act: 'fire', trap: tr });
            for (const e of now) { if (!e.shielded) e.stunT = Math.max(e.stunT, T.stun); damage(e, dmg, 'stomper', { ky: -2 }); }
          }
        }
      } else if (tr.type === 'gate') {
        if (tr.phase === 'idle' && tr.cd <= 0 && now.size) { tr.phase = 'drop'; tr.pt = T.delay; ev('trap', { act: 'warn', trap: tr }); dodgeDrop(tr, now); }
        else if (tr.phase === 'drop') {
          tr.pt -= h;
          if (tr.pt <= 0) {
            tr.phase = 'idle'; tr.cd = [T.cd, 4.6, 3.8][tier - 1] * cs; tr.fired++;
            const dmg = [T.dmg, 130, 175][tier - 1];
            ev('trap', { act: 'fire', trap: tr });
            for (const e of now) {
              if (e.type === 'raider' && !e.dead && e.stealing <= 0 && !e.shielded) { tag(e, 'gate'); detonateRaider(e); continue; }
              if (!e.shielded) e.stunT = T.stun;
              damage(e, dmg, 'gate', { ky: -2 });
            }
          }
        }
      }
      tr.prevInside = tr.inside;
      tr.inside = now;
    }
  }

  // ------------------------------------------------------------------ enemies
  // ================================================================== pest brains
  // IQ rises every wave and every level: level 1 pests are thick as; higher-IQ pests read your build,
  // dodge single traps, and require multi-trap combos (e.g. slow/skid into a wall/ceiling trap) to catch.
  const IQ_TYPE = {
    gull: { route: 0.9, jump: 1.15, dash: 1.15 },
    magpie: { route: 0.9, jump: 0, dash: 0.9 },
    shaman: { route: 0.95, jump: 0, dash: 0.5 },
    possum: { route: 1.25, jump: 1.05, dash: 0.95 },
    raider: { route: 0.75, jump: 0, dash: 0.35 },
    mower: { route: 0.7, jump: 0, dash: 0.45 },
    pukeko: { route: 0.95, jump: 1.3, dash: 1.0 },
    hedgehog: { route: 0.75, jump: 0, dash: 0.4 },
    kea: { route: 1.0, jump: 0, dash: 0.9 },
    weta: { route: 0.7, jump: 0, dash: 0.3 },
    wetaling: { route: 0.85, jump: 1.1, dash: 1.1 },
    boss: { route: 0.5, jump: 0, dash: 0 },
    ute: { route: 0.65, jump: 0, dash: 0.2 },
    collie: { route: 0.95, jump: 0.9, dash: 0.85 },
  };
  const THREAT = { wet: 1.1, marmite: 1.4, sizzle: 2.2, jandal: 2.8, zapper: 2.2, gate: 2.8, catapult: 2.8, stomper: 2.3 };
  const FLOOR = new Set(['wet', 'marmite', 'sizzle', 'catapult']);
  function iq() { return Math.min(0.96, Math.max(0, (S.level - 1) * 0.18 + S.wave * 0.025 - 0.02)); }
  function routeDanger(pts, from) {
    let d = 0, hits = 0;
    for (const tr of S.traps) {
      if (tr.disabledT > 0) continue;
      const tx = tr.mount === 'wall' ? tr.x + tr.wnx * 1.8 : tr.x;
      const tz = tr.mount === 'wall' ? tr.z + tr.wnz * 1.8 : tr.z;
      const rad = tr.mount === 'wall' ? 3.4 : 2.6;
      for (let i = Math.max(0, from); i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1], abx = b.x - a.x, abz = b.z - a.z, l2 = abx * abx + abz * abz || 1;
        const t = Math.max(0, Math.min(1, ((tx - a.x) * abx + (tz - a.z) * abz) / l2));
        if (Math.hypot(a.x + abx * t - tx, a.z + abz * t - tz) < rad) { hits++; d += (THREAT[tr.type] || 1) * (1 + hits * 0.12); break; }
      }
    }
    return d;
  }
  const routeLen = (pts, from) => { let l = 0; for (let i = Math.max(0, from); i < pts.length - 1; i++) l += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z); return l; };
  // pick among the routes from this pest's door that share the path it has already walked
  function chooseRoute(e, fresh) {
    const all = S.layout.routes.filter((r) => r.door === e.door);
    if (all.length < 2) { if (!e.route) { e.route = all[0]; e.path = all[0].pts; } return; }
    if (!fresh && e.lastTrapN === S.traps.length) return;
    e.lastTrapN = S.traps.length;
    const cur = e.path, k = fresh ? 0 : e.wp;
    const same = (a, b) => Math.abs(a.x - b.x) < 0.01 && Math.abs(a.z - b.z) < 0.01;
    const cands = fresh ? all : all.filter((r) => { for (let i = 0; i <= k && i < r.pts.length; i++) if (!same(r.pts[i], cur[i])) return false; return true; });
    if (cands.length < 2) return;
    const smart = (e.type === 'possum' ? Math.max(0.75, iq()) : iq()) * IQ_TYPE[e.type].route;
    const thinking = rng() < smart;
    if (!fresh && !thinking) return; // only a thinking pest changes its mind mid-run
    let pick = cands[Math.floor(rng() * cands.length)];
    if (thinking) { // a thinking pest: least trapped (then shortest) way to the beer
      let best = Infinity;
      for (const r of cands) { const sc = routeDanger(r.pts, k) * 10 + routeLen(r.pts, k) * 0.05 + rng() * 0.5; if (sc < best) { best = sc; pick = r; } }
    }
    if (pick !== e.route) {
      const switched = !fresh && e.route;
      e.route = pick; e.path = pick.pts;
      if (switched) ev('dodge', { id: e.id, etype: e.type, kind: 'reroute', x: e.x, y: e.y, z: e.z });
    }
  }
  // look ahead for traps and flying jandals; jump, dash, or side-step unless slowed/stunned
  function avoidFloorTraps(e, D, dirx, dirz, speed) {
    if (!e.onGround || e.stunT > 0 || e.jumpCd > 0 || speed < 0.5 || e.chewTrapId) return;
    if (e.slowT > 0 && e.slowMul < 0.7) return; // Marmite / heavy slow pins pests so multi-trap combos land
    const smart = e.type === 'possum' ? Math.max(0.75, iq()) : iq();
    if (smart <= 0) return;
    const T = IQ_TYPE[e.type] || { route: 0.8, jump: 0, dash: 0.4 };
    // dodge incoming flying jandal projectiles
    for (const f of S.flyers) {
      const fx = e.x - f.x, fz = e.z - f.z, d = Math.hypot(fx, fz);
      if (d > 4.2 || d < 0.3) continue;
      if (fx * f.dx + fz * f.dz <= 0) continue;
      if (e.judged === -f.id) continue;
      e.judged = -f.id;
      if (T.jump > 0 && rng() < smart * T.jump * 0.65) {
        e.vx = dirx * speed * 1.25; e.vz = dirz * speed * 1.25; e.vy = 6.8; e.onGround = false; e.jumpCd = 1.1;
        ev('dodge', { id: e.id, etype: e.type, kind: 'jump', x: e.x, y: e.y, z: e.z });
        return;
      }
      if (rng() < smart * 0.65) {
        const side = (-fx * f.dz + fz * f.dx) > 0 ? 1 : -1;
        const sx = e.x + -dirz * side * 1.8, sz = e.z + dirx * side * 1.8;
        if (Math.abs(heightAt(sx, sz, e.y + 0.3, 0.3) - e.y) < 0.05) { e.sideX = -dirz * side; e.sideZ = dirx * side; e.sideT = 0.7; e.jumpCd = 0.7; ev('dodge', { id: e.id, etype: e.type, kind: 'step', x: e.x, y: e.y, z: e.z }); }
        return;
      }
    }
    for (const tr of S.traps) {
      if (tr.disabledT > 0 || Math.abs((tr.floor ?? tr.y) - e.y) > 0.6) continue;
      const rx = tr.x - e.x, rz = tr.z - e.z, along = rx * dirx + rz * dirz, lat = -rx * dirz + rz * dirx;
      if (along < 0.7 || along > 3.0 || Math.abs(lat) > (tr.mount === 'wall' ? 2.6 : 1.5)) continue;
      if (e.judged === tr.id) continue;
      e.judged = tr.id;
      if (FLOOR.has(tr.type)) {
        if (tr.type === 'sizzle' && tr.phase === 'warn' && rng() < smart * T.dash * 0.85) {
          e.dashT = 0.4; e.jumpCd = 0.9;
          ev('dodge', { id: e.id, etype: e.type, kind: 'dash', x: e.x, y: e.y, z: e.z });
          return;
        }
        if (T.jump > 0 && rng() < smart * T.jump * 0.88) {
          const boost = e.type === 'gull' ? 1.45 : 1.32, up = e.type === 'gull' ? 7.3 : 6.7;
          e.vx = dirx * speed * boost; e.vz = dirz * speed * boost; e.vy = up; e.onGround = false; e.jumpCd = 1.05;
          ev('dodge', { id: e.id, etype: e.type, kind: 'jump', x: e.x, y: e.y, z: e.z });
          return;
        }
        if (rng() < smart * 0.7) {
          const side = lat > 0 ? -1 : 1, off = 1.6 + Math.abs(lat) * 0.2;
          const sx = tr.x + -dirz * side * (1.1 + off), sz = tr.z + dirx * side * (1.1 + off);
          if (Math.abs(heightAt(sx, sz, e.y + 0.3, 0.3) - e.y) < 0.05) { e.sideX = -dirz * side; e.sideZ = dirx * side; e.sideT = 0.9; ev('dodge', { id: e.id, etype: e.type, kind: 'step', x: e.x, y: e.y, z: e.z }); }
        }
        return;
      } else if (rng() < smart * 0.55) {
        // sidestep away from wall/ceiling traps if there is level floor beside the lane
        const side = lat > 0 ? -1 : 1;
        const sx = e.x + -dirz * side * 2.2, sz = e.z + dirx * side * 2.2;
        if (Math.abs(heightAt(sx, sz, e.y + 0.3, 0.3) - e.y) < 0.05) { e.sideX = -dirz * side; e.sideZ = dirx * side; e.sideT = 0.85; e.jumpCd = 0.8; ev('dodge', { id: e.id, etype: e.type, kind: 'step', x: e.x, y: e.y, z: e.z }); }
        return;
      }
    }
  }
  // a gate or stomper is dropping on me: leg it
  function dodgeDrop(tr, now) {
    const smart = iq();
    for (const e of now) {
      if (e.stunT > 0 || rng() >= smart * IQ_TYPE[e.type].dash) continue;
      e.dashT = 0.45; ev('dodge', { id: e.id, etype: e.type, kind: 'dash', x: e.x, y: e.y, z: e.z });
    }
  }

  function detonateRaider(e) {
    if (e.dead || e.stealing > 0) return;
    const D = ENEMIES.raider, P = S.player;
    e.dead = true;
    S.stats.kills++;
    const trapped = e.chain.some(isTrapTag);
    if (trapped) dropPickup(e.x, e.y + 0.8, e.z, 35);
    if (!S.rain.active) {
      const before = S.chipMeter;
      S.chipMeter = Math.min(CHIPS.need, S.chipMeter + (CHIPS.points.raider || 3));
      if (before < CHIPS.need && S.chipMeter >= CHIPS.need) ev('chipsReady', {});
    }
    const blastR = D.blastR * (e.elite ? 1.3 : 1);
    const blastDmg = D.blastDmg * (e.elite ? 1.35 : 1);
    const pd = Math.hypot(P.x - e.x, P.z - e.z);
    if (!P.dead && pd < blastR) {
      const hd = pd || 1;
      P.vx += ((P.x - e.x) / hd) * D.blastKnock;
      P.vz += ((P.z - e.z) / hd) * D.blastKnock;
      P.vy = Math.max(P.vy, 5.5); P.onGround = false;
      hurtPlayer(blastDmg, e.x, e.z);
    }
    for (const o of S.enemies) {
      if (o.dead || o.id === e.id || o.stealing > 0) continue;
      const od = Math.hypot(o.x - e.x, o.z - e.z);
      if (od < blastR) {
        const hd = od || 1;
        o.vx += ((o.x - e.x) / hd) * 7; o.vz += ((o.z - e.z) / hd) * 7;
      }
    }
    ev('raiderBoom', { id: e.id, x: e.x, y: e.y, z: e.z, trapped });
  }

  function detonateShaman(e) {
    if (e.dead || e.stealing > 0) return;
    e.dead = true;
    S.stats.kills++;
    for (const g of S.enemies) {
      if (!g.dead && g.shieldShamanId === e.id) { g.shielded = false; g.shieldShamanId = 0; }
    }
    const P = S.player;
    const dur = ENEMIES.shaman.freezeDur || 1.5;
    if (!P.dead) {
      P.freezeT = Math.max(P.freezeT || 0, dur);
      P.dashT = 0; P.shakeT = 0; P.vx = 0; P.vz = 0;
    }
    ev('shamanFreeze', { id: e.id, x: e.x, y: e.y, z: e.z, px: P.x, py: P.y, pz: P.z, dur });
    ev('msg', { text: 'SHAMAN SACRIFICE! Bazza is frozen solid for 1.5s!', small: true });
  }

  function triggerEnvHazard(hz) {
    if (!hz || hz.cd > 0) return;
    hz.cd = hz.maxCd;
    addFever(FEVER.hazardGain);
    const targets = [];
    if (hz.kind === 'bbq') {
      for (const e of S.enemies) {
        if (e.dead || e.stealing > 0) continue;
        const dx = e.x - hz.x, dz = e.z - hz.z, dd = Math.hypot(dx, dz);
        if (dd > 4.6 + ENEMIES[e.type].radius) continue;
        const hd = dd || 1;
        if (!e.shielded && e.affix !== 'fireproof') { e.burnT = Math.max(e.burnT, 3.5); e.burnDps = Math.max(e.burnDps, 14); }
        damage(e, 85 * (1 - 0.35 * clamp(dd / 4.6, 0, 1)), 'bbq', { kx: (dx / hd) * 12, kz: (dz / hd) * 12, ky: 5, crit: true });
      }
    } else if (hz.kind === 'wasp') {
      for (const e of S.enemies) {
        if (e.dead || e.stealing > 0) continue;
        const dd = Math.hypot(e.x - hz.x, e.z - hz.z);
        if (dd > 4.2 + ENEMIES[e.type].radius) continue;
        if (!e.shielded) {
          e.stunT = Math.max(e.stunT, 3.5);
          e.burnT = Math.max(e.burnT, 3.0); e.burnDps = Math.max(e.burnDps, 15);
        }
        damage(e, 35, 'wasp', { crit: true });
      }
    } else if (hz.kind === 'power') {
      let left = 4;
      for (const e of S.enemies) {
        if (left <= 0 || e.dead || e.stealing > 0) continue;
        const dd = Math.hypot(e.x - hz.x, e.z - hz.z);
        if (dd > 5.0 + ENEMIES[e.type].radius) continue;
        left--;
        if (!e.shielded) e.stunT = Math.max(e.stunT, 1.4);
        targets.push({ x: e.x, y: e.y + ENEMIES[e.type].height * 0.6, z: e.z });
        damage(e, 55, 'power', { crit: true });
      }
    }
    ev('envHazard', { kind: hz.kind, x: hz.x, y: hz.y, z: hz.z, targets });
  }

  function stepEnemies(h, cmd) {
    const P = S.player;
    for (const hz of S.envHazards) hz.cd = Math.max(0, hz.cd - h);
    // Shaggy Shaman spirit shield aura pass
    for (const e of S.enemies) { e.shielded = false; e.shieldShamanId = 0; }
    for (const s of S.enemies) {
      if (s.dead || s.type !== 'shaman' || s.stealing > 0 || s.stunT > 0 || s.gravyRootT > 0) { s.shielding = false; continue; }
      const sr = ENEMIES.shaman.shieldR + (s.elite ? 1.2 : 0);
      const r2 = sr * sr;
      let cnt = 0;
      for (const g of S.enemies) {
        if (g.dead || g.id === s.id || g.stealing > 0) continue;
        const dx = g.x - s.x, dz = g.z - s.z;
        if (dx * dx + dz * dz <= r2) { g.shielded = true; g.shieldShamanId = s.id; cnt++; }
      }
      s.shielding = cnt > 0;
      s.chantCd = Math.max(0, (s.chantCd || 0) - h);
      if (s.shielding && s.chantCd <= 0) {
        s.chantCd = 5.5;
        ev('shamanChant', { id: s.id, x: s.x, y: s.y, z: s.z });
      }
    }
    for (const e of S.enemies) {
      if (e.dead) continue;
      const D = ENEMIES[e.type];
      if (e.stealing > 0) {
        e.stealing -= h;
        if (e.stealing <= 0) { e.dead = true; continue; }
        e.vy -= 22 * h;
        if (e.stealing > 1.75) {
          // celebrate at the fridge: jump & belly-laugh facing the player
          e.vx *= 0.85; e.vz *= 0.85;
          if (e.onGround) { e.vy = 5.6; e.onGround = false; }
        } else {
          // sprint away cackling with the stolen beer!
          const escYaw = e.yaw + Math.PI;
          e.vx = -Math.sin(escYaw) * D.speed * 1.35;
          e.vz = -Math.cos(escYaw) * D.speed * 1.35;
          if (e.onGround) { e.vy = 4.8; e.onGround = false; }
        }
        e.x += e.vx * h; e.z += e.vz * h;
        collideCylinder(e, D.radius, D.height, 0.7);
        e.y += e.vy * h;
        const g = heightAt(e.x, e.z, e.y, 0.7);
        if (e.y <= g + 0.02 && e.vy <= 0) { e.y = g; e.vy = 0; e.onGround = true; }
        continue;
      }
      e.stunT -= h; e.slowT -= h; e.bob += h; e.gravyT = Math.max(0, e.gravyT - h); e.chewCd = Math.max(0, e.chewCd - h);
      e.swoopRecover = Math.max(0, (e.swoopRecover || 0) - h); e.touchCd = Math.max(0, (e.touchCd || 0) - h);
      e.gravyImmT = Math.max(0, (e.gravyImmT || 0) - h);
      if (e.gravyRootT > 0) {
        e.gravyRootT = Math.max(0, e.gravyRootT - h);
        if (e.gravyRootT === 0) e.gravyImmT = 1.5;
        e.gravyT = Math.max(e.gravyT, 0.5);
        e.hp -= 8 * h;
        e.gravyTickT = (e.gravyTickT || 0) - h;
        if (e.gravyTickT <= 0) { e.gravyTickT = 0.75; ev('gravySizzle', { id: e.id, x: e.x, y: e.y + D.height * 0.7, z: e.z }); }
        if (e.hp <= 0) { kill(e, 'gravy'); continue; }
      }
      if (e.slowT <= 0) e.slowMul = 1;
      if (e.burnT > 0) {
        e.burnT -= h;
        if (!e.shielded) {
          e.hp -= e.burnDps * h;
          if (e.hp <= 0) { kill(e, 'sizzle'); continue; }
        }
      }
      // ---- navigation: use 2m flow-field around Pallet Barricades OR permanently once knocked off-route
      const hasBarricades = S.barricadesCount > 0;
      const useFlow = !D.flyer && (hasBarricades || e.useNav);
      const path = e.path, last = path.length - 1;
      let tx, tz;
      let flowUsed = false;
      if (useFlow) {
        const cx = Math.floor(e.x / GRID) * GRID + 1, cz = Math.floor(e.z / GRID) * GRID + 1;
        const cellKey = `${cx},${cz}`;
        const direct = navNext.get(cellKey);
        if (navDist.get(cellKey) === 0) {
          tx = S.layout.goal.x; tz = S.layout.goal.z;
          flowUsed = true;
        } else if (direct) {
          const nxt2 = navNext.get(`${direct.x},${direct.z}`);
          if (nxt2 && e.stuckT <= 0.25) {
            const mx = (direct.x + nxt2.x) * 0.5, mz = (direct.z + nxt2.z) * 0.5;
            if (hasClearLine(e.x, e.y, e.z, mx, mz)) { tx = mx; tz = mz; }
            else { tx = direct.x; tz = direct.z; }
          } else {
            tx = direct.x; tz = direct.z;
          }
          flowUsed = true;
        } else {
          let bestClearX = 0, bestClearZ = 0, bestClearD2 = 1e9;
          let bestAnyX = 0, bestAnyZ = 0, bestAnyD2 = 1e9;
          for (let rad = 1; rad <= 4; rad++) {
            for (let ox = -rad; ox <= rad; ox++) {
              for (let oz = -rad; oz <= rad; oz++) {
                if (Math.abs(ox) !== rad && Math.abs(oz) !== rad) continue;
                const nx = cx + ox * GRID, nz = cz + oz * GRID;
                if (!navDist.has(`${nx},${nz}`)) continue;
                const d2 = (nx - e.x) * (nx - e.x) + (nz - e.z) * (nz - e.z);
                if (hasClearLine(e.x, e.y, e.z, nx, nz)) {
                  if (d2 < bestClearD2) { bestClearD2 = d2; bestClearX = nx; bestClearZ = nz; }
                } else if (d2 < bestAnyD2) {
                  bestAnyD2 = d2; bestAnyX = nx; bestAnyZ = nz;
                }
              }
            }
            if (bestClearD2 < 1e9) break;
          }
          if (bestClearD2 < 1e9) { tx = bestClearX; tz = bestClearZ; flowUsed = true; }
          else if (bestAnyD2 < 1e9) { tx = bestAnyX; tz = bestAnyZ; flowUsed = true; }
        }
      }
      if (!flowUsed) {
        let A = e.wp > 0 ? path[e.wp - 1] : e.start, B = path[e.wp];
        let abx = B.x - A.x, abz = B.z - A.z, L2 = abx * abx + abz * abz || 1;
        let tt = ((e.x - A.x) * abx + (e.z - A.z) * abz) / L2;
        if (e.wp < last && (tt > 0.94 || Math.hypot(B.x - e.x, B.z - e.z) < 1.8 || Math.hypot(path[e.wp + 1].x - e.x, path[e.wp + 1].z - e.z) < Math.hypot(B.x - e.x, B.z - e.z))) {
          e.wp++; A = B; B = path[e.wp];
          abx = B.x - A.x; abz = B.z - A.z; L2 = abx * abx + abz * abz || 1;
          tt = ((e.x - A.x) * abx + (e.z - A.z) * abz) / L2;
        }
        const lookAhead = Math.min(1, Math.max(0, tt) + 2.5 / Math.sqrt(L2));
        tx = e.wp === last && lookAhead >= 1 ? B.x : A.x + abx * lookAhead; tz = e.wp === last && lookAhead >= 1 ? B.z : A.z + abz * lookAhead;
      }
      // ---- enemies randomly choose to use nearby purple warp portals
      if (!D.boss && e.warpCd <= 0 && S.layout.portals && S.layout.portals.length) {
        if (e.warpTarget) {
          e.warpSeekT -= h;
          if (e.warpSeekT <= 0 || e.stuckT > 0.5) e.warpTarget = null;
          else { tx = e.warpTarget.x; tz = e.warpTarget.z; }
        } else if (!e.warpRolled) {
          for (const p of S.layout.portals) {
            if (p.kind !== 'warp') continue;
            if (Math.hypot(e.x - p.x, e.z - p.z) < 14) {
              e.warpRolled = true;
              if (rng() < 0.32) { e.warpTarget = p; e.warpSeekT = 5.0; tx = p.x; tz = p.z; }
              break;
            }
          }
        }
      }
      // ---- Shaggy Shaman: escort nearest non-shaman squad from above, or dive over Bazza when close
      if (e.type === 'shaman') {
        let escort = null, bd = 26;
        for (const g of S.enemies) {
          if (g.dead || g.id === e.id || g.type === 'shaman' || g.stealing > 0) continue;
          const gd = Math.hypot(g.x - e.x, g.z - e.z) - (g.type === 'boss' || g.type === 'raider' || g.type === 'mower' ? 3 : 0);
          if (gd < bd) { bd = gd; escort = g; }
        }
        if (escort) { tx = escort.x; tz = escort.z; }
        if (!P.dead && e.stunT <= 0 && e.gravyRootT <= 0 && Math.abs(e.y - P.y) < 7) {
          const pd = Math.hypot(P.x - e.x, P.z - e.z);
          if (pd < 4.5 || (!escort && pd < 7.0)) {
            tx = P.x; tz = P.z;
          }
        }
      }
      // ---- Feral Ride-On Mower: randomly chews & destroys ground traps it rolls over
      let chewingTrap = false;
      if (e.type === 'mower') {
        e.trapChewCd = Math.max(0, (e.trapChewCd || 0) - h);
        if (e.chewTrapId) {
          const tr = S.traps.find((t) => t.id === e.chewTrapId);
          if (!tr || e.stunT > 0 || e.gravyRootT > 0 || Math.hypot(tr.x - e.x, tr.z - e.z) > 2.4 || Math.abs(e.y - tr.y) > 1.4) {
            e.chewTrapId = 0; e.chewTrapT = 0; e.trapChewCd = 2.0;
          } else {
            tx = tr.x; tz = tr.z; chewingTrap = true;
            e.chewTrapT -= h;
            if (e.chewTrapT <= 0) {
              e.chewTrapId = 0; e.chewTrapT = 0; e.trapChewCd = D.chewCd || 5.5;
              destroyTrap(tr, 'MULCHED! A Feral Ride-On Mower chewed up your ground trap!', 'chew');
            }
          }
        } else if (e.onGround && e.stunT <= 0 && e.gravyRootT <= 0 && e.trapChewCd <= 0) {
          for (const tr of S.traps) {
            if (tr.mount !== 'floor' || tr.type === 'barricade') continue;
            if (Math.hypot(e.x - tr.x, e.z - tr.z) < 1.8 && Math.abs(e.y - tr.y) < 0.75) {
              if (!e.chewTried) e.chewTried = new Set();
              if (e.chewTried.has(tr.id)) continue;
              e.chewTried.add(tr.id);
              if (rng() < (e.elite ? 0.75 : (D.chewChance || 0.35))) {
                e.chewTrapId = tr.id; e.chewTrapT = e.elite ? 0.6 : (D.chewTime || 1.15);
                tx = tr.x; tz = tr.z; chewingTrap = true;
                ev('mowerChewStart', { id: e.id, x: tr.x, y: tr.y, z: tr.z, trapId: tr.id });
                break;
              }
            }
          }
        }
      }
      // ---- Dairy Ram Raider: smashes barricades in its path OR locks onto Bazza (only with clear line of sight)
      let targetBarricade = null;
      if (e.type === 'raider') {
        e.raiderIgnoreT = Math.max(0, (e.raiderIgnoreT || 0) - h);
        if (e.stuckT > 0.7 && e.lockedOn) { e.raiderIgnoreT = 4.5; e.lockedOn = false; }
        if (e.raiderIgnoreT <= 0) {
          let bd = 12;
          for (const tr of S.traps) {
            if (tr.type !== 'barricade') continue;
            const dd = Math.hypot(tr.x - e.x, tr.z - e.z);
            if (dd < bd && Math.abs(tr.y - e.y) < 2 && hasClearLine(e.x, e.y, e.z, tr.x, tr.z)) { bd = dd; targetBarricade = tr; }
          }
          if (targetBarricade) {
            if (!e.lockedOn) { e.lockedOn = true; ev('raiderShout', { id: e.id, x: e.x, y: e.y, z: e.z }); }
            tx = targetBarricade.x; tz = targetBarricade.z;
          } else if (!P.dead && Math.hypot(P.x - e.x, P.z - e.z) < D.aggroRange && Math.abs(P.y - e.y) < 5 && hasClearLine(e.x, e.y, e.z, P.x, P.z)) {
            if (!e.lockedOn) { e.lockedOn = true; ev('raiderShout', { id: e.id, x: e.x, y: e.y, z: e.z }); }
            tx = P.x; tz = P.z;
          } else {
            e.lockedOn = false;
          }
        } else {
          e.lockedOn = false;
        }
      }
      // ---- Swooping Magpie: flies over floor traps and dives at Bazza's head at breakneck speed (never sticky!)
      if ((e.type === 'magpie' || e.type === 'kea') && !P.dead && e.swoopRecover <= 0 && Math.hypot(P.x - e.x, P.z - e.z) < 9.5 && Math.hypot(S.layout.goal.x - e.x, S.layout.goal.z - e.z) > 8) {
        if (!e.diving) { e.diving = true; ev('magpieDive', { id: e.id, x: e.x, y: e.y, z: e.z }); }
        tx = P.x; tz = P.z;
      } else if (e.type === 'magpie' || e.type === 'kea') {
        e.diving = false;
      }
      // ---- Backcountry Red Ute: erratic backroads shortcuts, drops Sheepdog Pip, gets bogged in traps
      if (D.ute) {
        e.bogT = Math.max(0, (e.bogT || 0) - h);
        e.dogCd = Math.max(0, (e.dogCd || 0) - h);
        e.zigT = (e.zigT || 0) + h * 2.4;
        const pd = Math.hypot(P.x - e.x, P.z - e.z);
        if (!P.dead && pd < 24 && Math.abs(P.y - e.y) < 5) {
          const ax = P.x - e.x, az = P.z - e.z, al = Math.hypot(ax, az) || 1;
          const weave = Math.sin(e.zigT) * 4.0;
          tx = P.x - (az / al) * weave; tz = P.z + (ax / al) * weave;
        } else {
          const ax = S.layout.goal.x - e.x, az = S.layout.goal.z - e.z, al = Math.hypot(ax, az) || 1;
          const weave = Math.sin(e.zigT) * 3.5;
          tx = tx - (az / al) * weave; tz = tz + (ax / al) * weave;
        }
        const dogAlive = e.dogId && S.enemies.some((x) => !x.dead && x.id === e.dogId);
        if (!P.dead && !dogAlive && e.dogCd <= 0 && pd < 16) {
          e.dogCd = D.dogCd;
          const prevLen = S.enemies.length;
          spawnEnemy('collie', e.door, { x: e.x + 1.0, y: e.y + 0.6, z: e.z, path: e.path, route: e.route, wp: e.wp });
          const pup = S.enemies[prevLen];
          if (pup) { pup.vy = 4.2; pup.onGround = false; e.dogId = pup.id; }
          ev('dogDeploy', { id: e.id, x: e.x, y: e.y + 1.2, z: e.z });
        }
      }
      // ---- Sheepdog Pip: distracted by sheep (raiders), otherwise circles/cuts off & bites Bazza
      if (D.dog) {
        e.biteCd = Math.max(0, (e.biteCd || 0) - h);
        let sheep = null, sd = 16;
        for (const g of S.enemies) {
          if (g.dead || g.type !== 'raider') continue;
          const d = Math.hypot(g.x - e.x, g.z - e.z);
          if (d < sd) { sd = d; sheep = g; }
        }
        if (sheep) {
          e.orbitAng = (e.orbitAng || 0) + e.orbitDir * 2.4 * h;
          tx = sheep.x + Math.cos(e.orbitAng) * 2.2;
          tz = sheep.z + Math.sin(e.orbitAng) * 2.2;
        } else if (!P.dead) {
          e.orbitAng = (e.orbitAng || 0) + e.orbitDir * 2.2 * h;
          const cutX = P.x + P.vx * 0.4, cutZ = P.z + P.vz * 0.4;
          tx = cutX + Math.cos(e.orbitAng) * 2.4;
          tz = cutZ + Math.sin(e.orbitAng) * 2.4;
          const pd = Math.hypot(P.x - e.x, P.z - e.z);
          if (pd < 1.35 && Math.abs(P.y - e.y) < 1.8) {
            const hd = pd || 1;
            P.vx += ((P.x - e.x) / hd) * 5.5; P.vz += ((P.z - e.z) / hd) * 5.5;
            if (e.biteCd <= 0) { e.biteCd = D.biteCd; hurtPlayer(D.biteDmg, e.x, e.z); }
          }
        }
      }
      const dx = tx - e.x, dz = tz - e.z, dist = Math.hypot(dx, dz);
      e.jumpCd -= h; e.dashT -= h; e.sideT -= h; e.planT -= h; e.avoidCd -= h;
      if (e.planT <= 0) { e.planT = 0.7 + rng() * 0.4; if (iq() > 0) chooseRoute(e, false); }
      const GOAL = S.layout.goal;
      let speed = D.speed * (e.slowT > 0 ? e.slowMul : 1) * (S.mutator?.speedMul || 1);
      if (D.ute && e.bogT > 0) speed *= 0.18;
      if (D.spiky) {
        e.curledT = Math.max(0, (e.curledT || 0) - h);
        if (e.curledT > 0) { speed = D.speed * 1.55 * (S.mutator?.speedMul || 1); e.onWet = false; e.mar = false; }
      }
      if (D.vaulter) {
        e.vaultCd = Math.max(0, (e.vaultCd || 0) - h);
        e.panicT = Math.max(0, (e.panicT || 0) - h);
        e.panicCd = Math.max(0, (e.panicCd || 0) - h);
        if (e.panicCd <= 0 && e.stunT <= 0 && e.gravyRootT <= 0 && cmd && cmd.rayD) {
          const rx = e.x - cmd.rayO.x, ry = e.y + 0.6 - cmd.rayO.y, rz = e.z - cmd.rayO.z;
          const proj = rx * cmd.rayD.x + ry * cmd.rayD.y + rz * cmd.rayD.z;
          if (proj > 0 && proj < 32) {
            const perp = Math.hypot(rx - cmd.rayD.x * proj, ry - cmd.rayD.y * proj, rz - cmd.rayD.z * proj);
            if (perp < 1.8) { e.panicT = 1.3; e.panicCd = 3.5; e.panicDir = rng() < 0.5 ? 1 : -1; ev('pukekoPanic', { x: e.x, y: e.y, z: e.z }); }
          }
        }
        if (e.panicT > 0) {
          speed *= 1.75;
          const ux0 = dist > 0.01 ? dx / dist : 0, uz0 = dist > 0.01 ? dz / dist : 1;
          e.sideX = -uz0 * (e.panicDir || 1) * Math.sin(S.t * 14);
          e.sideZ = ux0 * (e.panicDir || 1) * Math.sin(S.t * 14);
          e.sideT = 0.08;
        }
        if (e.onGround && e.vaultCd <= 0 && e.stunT <= 0) {
          for (const tr of S.traps) {
            if (tr.type !== 'barricade' && tr.type !== 'wet' && tr.type !== 'marmite') continue;
            if (Math.hypot(tr.x - e.x, tr.z - e.z) < 2.4 && Math.abs(tr.y - e.y) < 0.8) {
              e.vy = 8.8; e.onGround = false; e.vaultCd = 2.6;
              ev('pukekoVault', { x: e.x, y: e.y, z: e.z });
              break;
            }
          }
        }
      }
      if (D.saboteur) {
        e.sabotageCd = Math.max(0, (e.sabotageCd || 0) - h);
        e.knifeCd = Math.max(0, (e.knifeCd || 0) - h);
        if (e.knifeCd <= 0 && !P.dead && e.stunT <= 0 && e.gravyRootT <= 0 && Math.hypot(P.x - e.x, P.z - e.z) < 26) {
          e.knifeCd = 4.2 + rng() * 1.2;
          const ox = e.x, oy = e.y + 0.6, oz = e.z;
          const dx0 = P.x - ox, dy0 = P.y + 1.1 - oy, dz0 = P.z - oz, l = Math.hypot(dx0, dy0, dz0) || 1;
          const spd = 12.5;
          S.cones.push({ x: ox, y: oy, z: oz, vx: (dx0 / l) * spd, vy: (dy0 / l) * spd, vz: (dz0 / l) * spd, g: 0, trapId: 0, life: 4.5, kind: 'knife' });
          ev('knifeThrow', { id: e.id, x: ox, y: oy, z: oz });
        }
        // Shrapnel pickpocket: swoop onto uncollected coins
        for (const p of S.pickups) {
          if (p.dead) continue;
          const pd = Math.hypot(p.x - e.x, p.z - e.z);
          if (pd < 1.3) { p.dead = true; ev('keaSteal', { x: p.x, y: p.y, z: p.z }); break; }
          if (pd < 8 && dist > 1) { tx = p.x; tz = p.z; break; }
        }
        if (e.sabotageCd <= 0 && e.stunT <= 0 && e.gravyRootT <= 0) {
          for (const tr of S.traps) {
            if (tr.type === 'barricade' || tr.disabledT > 0) continue;
            if (Math.hypot(tr.x - e.x, tr.z - e.z) < 3.2) {
              tr.disabledT = Math.max(tr.disabledT || 0, 5.0);
              e.sabotageCd = 6.0;
              ev('trap', { act: 'disable', trap: tr });
              ev('keaJam', { x: tr.x, y: tr.y, z: tr.z });
              break;
            }
          }
        }
      }
      if (e.elite) speed *= e.type === 'mower' ? 1.25 : e.type === 'gull' ? 1.2 : 1.1;
      if (S.layout.blueprint?.rule === 'tideCycle' && Math.floor(S.t / 16) % 2 === 1) speed *= 1.18;
      if (e.diving) speed *= 1.45;
      if (chewingTrap) speed *= 0.15;
      if (Math.hypot(GOAL.x - e.x, GOAL.z - e.z) < 14) speed *= 1.15; // aggressive surge near the fridge
      if (e.dashT > 0) speed *= 2.6;
      if (e.stunT > 0 || e.gravyRootT > 0) speed = 0;
      // ---- possum: lob pine cones on the move, snag shrapnel, and freeze in headlights
      if (e.type === 'possum') {
        e.snatchCd = Math.max(0, (e.snatchCd || 0) - h);
        e.headlightT = Math.max(0, (e.headlightT || 0) - h);
        e.headlightCd = Math.max(0, (e.headlightCd || 0) - h);
        e.skipCd = Math.max(0, (e.skipCd || 0) - h);
        if (e.onGround && e.stunT <= 0 && e.gravyRootT <= 0 && e.skipCd <= 0 && speed > 1) {
          e.vy = 4.3 + rng() * 1.1; e.onGround = false; e.skipCd = 0.42 + rng() * 0.25;
        }
        const pd = Math.hypot(P.x - e.x, P.z - e.z);
        if (!P.dead && e.snatchCd <= 0 && e.stunT <= 0 && pd < 1.65 && S.money >= 5) {
          const stolen = Math.min(S.money, 10);
          S.money -= stolen; e.loot = (e.loot || 0) + stolen; e.snatchCd = 2.8;
          ev('possumYoink', { id: e.id, v: stolen, x: e.x, y: e.y + 1.0, z: e.z, fromPlayer: true });
        }
        if (!P.dead && e.headlightCd <= 0 && e.stunT <= 0 && pd < 14 && cmd && cmd.rayD) {
          const rx = e.x - cmd.rayO.x, ry = (e.y + 0.6) - cmd.rayO.y, rz = e.z - cmd.rayO.z;
          const proj = rx * cmd.rayD.x + ry * cmd.rayD.y + rz * cmd.rayD.z;
          if (proj > 1.5 && proj < 16) {
            const px = rx - cmd.rayD.x * proj, py = ry - cmd.rayD.y * proj, pz = rz - cmd.rayD.z * proj;
            if (px * px + py * py + pz * pz < 0.56) {
              e.headlightT = 0.45; e.headlightCd = 5.5; e.stunT = Math.max(e.stunT, 0.45); speed = 0;
              const sideSign = rng() < 0.5 ? -1 : 1;
              e.sideT = 0.95; e.sideX = -cmd.rayD.z * sideSign; e.sideZ = cmd.rayD.x * sideSign;
              ev('possumHeadlight', { id: e.id, x: e.x, y: e.y + 1.0, z: e.z });
            }
          }
        }
      }
      if (D.range && e.stunT <= 0) {
        const pd = Math.hypot(P.x - e.x, P.z - e.z);
        const engaged = !P.dead && pd < D.range && Math.abs(P.y - e.y) < 6;
        e.mode = engaged ? 'shoot' : 'walk';
        if (engaged) {
          speed *= 0.85;
          e.shootT -= h;
          if (e.shootT <= 0) {
            e.shootT = D.every * (e.elite ? 0.78 : 1); e.shots++;
            let tx = P.x + P.vx * 0.5, ty = P.y + 1.1, tz = P.z + P.vz * 0.5, trapId = 0;
            if (e.shots % 3 === 0) {
              let best = null, bd = 13;
              for (const tr of S.traps) { const d2 = Math.hypot(tr.x - e.x, tr.z - e.z); if (d2 < bd && tr.disabledT <= 0) { bd = d2; best = tr; } }
              if (best) { tx = best.x; ty = best.mount === 'floor' ? best.y : best.floor; tz = best.z; trapId = best.id; }
            }
            const ox = e.x, oy = e.y + 1.0, oz = e.z;
            const dd = Math.hypot(tx - ox, tz - oz), tf = clamp(dd / 12, 0.5, 1.5), g = 18;
            const bvx = (tx - ox) / tf, bvy = (ty - oy) / tf + 0.5 * g * tf, bvz = (tz - oz) / tf;
            const spread = e.elite ? [-0.32, -0.16, 0, 0.16, 0.32] : [-0.18, 0, 0.18];
            for (const ang of spread) {
              const ca = Math.cos(ang), sa = Math.sin(ang);
              S.cones.push({ x: ox, y: oy, z: oz, vx: bvx * ca - bvz * sa, vy: bvy, vz: bvx * sa + bvz * ca, g, trapId, life: 4 });
            }
            ev('cone', { x: ox, y: oy, z: oz });
            e.yaw = Math.atan2(-(tx - ox), -(tz - oz));
          }
        }
      }
      // ---- steering (low traction on wet decking = skid)
      let wx = 0, wz = 0;
      if (dist > 0.01) {
        let ux = dx / dist, uz = dz / dist;
        if (e.avoidCd <= 0) { e.avoidCd = 0.1; avoidFloorTraps(e, D, ux, uz, speed); }
        if (e.sideT > 0) { ux += e.sideX * 0.9; uz += e.sideZ * 0.9; const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l; }
        if (!flowUsed && e.stuckT > 0.35) {
          // steer tangentially around whatever wall/corner/crowd is blocking us, avoiding pits
          let sx = -uz * e.unstickSide, sz = ux * e.unstickSide;
          if (heightAt(e.x + sx * 1.3, e.z + sz * 1.3, e.y + 1) < -0.5 && heightAt(e.x - sx * 1.3, e.z - sz * 1.3, e.y + 1) >= -0.5) {
            e.unstickSide *= -1; sx = -sx; sz = -sz;
          }
          ux = ux * 0.2 + sx * 1.4; uz = uz * 0.2 + sz * 1.4;
          const l = Math.hypot(ux, uz) || 1; ux /= l; uz /= l;
        }
        wx = ux * speed; wz = uz * speed;
      }
      let trac = e.onGround ? (e.onWet ? 0.45 : 9) : (D.flyer ? 5.5 : 0.3);
      if (e.type === 'raider' && e.onGround) trac = e.onWet ? 0.28 : (e.stuckT > 0.35 ? 8.5 : 3.2); // terrible steering unless unsticking
      else if (D.mass > 3 && e.onGround) trac = e.onWet ? 0.9 : 6;
      const k = Math.min(1, trac * h);
      e.vx += (wx - e.vx) * k; e.vz += (wz - e.vz) * k;
      if (e.onWet && e.onGround && !e.chewTrapId) { e.vx += e.wetX * 14 * h; e.vz += e.wetZ * 14 * h; }
      if (D.spiky) e.curledT = 0;
    if (D.flyer) {
        // Flying pests (magpie, kea, shaman): look ahead for roofs and smoothly steer OVER or UNDER them
        const fl = Math.max(0, heightAt(e.x, e.z, Math.max(e.y, 2.5), 0.2));
        e.groundY = fl;
        const dive = (e.type === 'magpie' || e.type === 'kea') && ((!P.dead && e.swoopRecover <= 0 && Math.hypot(P.x - e.x, P.z - e.z) < 3.4) || Math.hypot(GOAL.x - e.x, GOAL.z - e.z) < 4.5);
        let minFlyY = fl + 0.35, maxFlyY = 1e8;
        let targetY = e.gravyRootT > 0 ? fl + 0.35 : fl + (dive ? 0.6 : (D.flyY || 1.75) + Math.sin(e.bob * 4) * 0.2);
        const lookPad = D.radius + 2.8, edgePad = D.radius + 0.25;
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i];
          if (b.kind !== 'roof') continue;
          const mn = b.min, mx = b.max;
          if (e.x < mn[0] - lookPad || e.x > mx[0] + lookPad || e.z < mn[2] - lookPad || e.z > mx[2] + lookPad) continue;
          const canUnder = mn[1] - (fl + 0.35) >= D.height + 0.14;
          const inside = e.x >= mn[0] && e.x <= mx[0] && e.z >= mn[2] && e.z <= mx[2];
          const midY = (mn[1] + mx[1]) * 0.5;
          const goOver = !canUnder || (!(e.gravyRootT > 0 || dive) && (inside
            ? (e.y + D.height * 0.5 >= midY)
            : (e.type === 'shaman' || e.y + D.height * 0.5 >= midY || (e.id % 3 === 0))));
          const nearEdge = e.x >= mn[0] - edgePad && e.x <= mx[0] + edgePad && e.z >= mn[2] - edgePad && e.z <= mx[2] + edgePad;
          if (goOver) {
            minFlyY = Math.max(minFlyY, nearEdge ? mx[1] + 0.05 : fl + 0.35);
            targetY = Math.max(targetY, mx[1] + 0.45);
          } else if (e.y + D.height * 0.5 < mn[1] + 0.2) {
            maxFlyY = Math.min(maxFlyY, mn[1] - D.height - 0.14);
          }
        }
        const ceil = ceilingAt(e.x, e.z, Math.min(e.y, fl + 0.5));
        if (ceil < 1e8 && e.y + D.height * 0.5 < ceil + 0.25) maxFlyY = Math.min(maxFlyY, ceil - D.height - 0.14);
        if (maxFlyY < minFlyY) maxFlyY = minFlyY;
        if (e.stuckT > 0.45) targetY = Math.max(targetY, fl + 5.2); // lift over blocking walls
        targetY = clamp(targetY, minFlyY, maxFlyY);
        e.vy += (targetY - e.y) * 9 * h - e.vy * 4 * h;
        e.y = clamp(e.y + e.vy * h, minFlyY, maxFlyY);
        if ((e.y === maxFlyY && e.vy > 0) || (e.y === minFlyY && e.vy < 0)) e.vy = 0;
        e.x += e.vx * h; e.z += e.vz * h;
        const bonk = collideCylinder(e, D.radius, D.height, 0.7);
        const A0 = S.layout.arena;
        e.x = clamp(e.x, A0.x0 + D.radius, A0.x1 - D.radius);
        e.z = clamp(e.z, A0.z0 + D.radius, A0.z1 - D.radius);
        const moved = Math.hypot(e.x - e.lastX, e.z - e.lastZ);
        if (e.stunT <= 0 && (moved < 0.35 * h || bonk)) e.stuckT += h * (bonk ? 2 : 1);
        else e.stuckT = Math.max(0, e.stuckT - h * 2);
        e.lastX = e.x; e.lastZ = e.z;
        if (e.stuckT > 1.2) {
          e.unstickSide *= -1;
          if (e.wp < last && (e.y > 4.5 || hasClearLine(e.x, e.y, e.z, path[e.wp + 1].x, path[e.wp + 1].z))) e.wp++;
          e.stuckT = 0.4;
          e.vy = Math.max(e.vy, 5.5);
        }
        e.onGround = false;
        if ((e.type === 'magpie' || e.type === 'kea') && !P.dead && Math.hypot(P.x - e.x, P.z - e.z) < 1.5 && Math.abs(P.y + 1.3 - e.y) < 1.3 && e.chewCd <= 0) {
          e.chewCd = 1.6; e.swoopRecover = 1.6; e.diving = false;
          const hd = Math.hypot(e.x - P.x, e.z - P.z) || 1;
          e.vx = ((e.x - P.x) / hd) * D.speed * 1.25; e.vz = ((e.z - P.z) / hd) * D.speed * 1.25; e.vy = 4.2;
          hurtPlayer(D.diveDmg || 10, e.x, e.z);
          if (e.type === 'kea') ev('wiperSlap', { x: P.x, y: P.y + 1.5, z: P.z });
        }
        if (e.type === 'shaman' && !P.dead && e.stealing <= 0 && e.gravyRootT <= 0) {
          const hd = Math.hypot(P.x - e.x, P.z - e.z);
          const dy = e.y - P.y;
          if (hd <= (D.sacrificeR || 1.65) && dy >= -0.2 && dy <= 5.5) {
            detonateShaman(e);
            continue;
          }
        }
      } else {
        e.vy -= 22 * (S.mutator?.gravMul || 1) * h;
        const y0 = e.y;
        e.x += e.vx * h; e.z += e.vz * h;
        const bonk = collideCylinder(e, D.radius, D.height, 0.7);
        const A0 = S.layout.arena;
        e.x = clamp(e.x, A0.x0 + D.radius, A0.x1 - D.radius);
        e.z = clamp(e.z, A0.z0 + D.radius, A0.z1 - D.radius);
        if (bonk && D.spiky && e.curledT > 0) {
          e.vx = -e.vx * 1.15; e.vz = -e.vz * 1.15; e.vy = Math.max(e.vy, 3.2); e.onGround = false;
          ev('hedgehogBounce', { x: e.x, y: e.y, z: e.z });
        } else if (bonk && !e.onGround && Math.hypot(e.vx, e.vz) > 8) { damage(e, 6, 'wall'); e.vx *= -0.3; e.vz *= -0.3; }
        // Barricade ramming / chewing
        if (e.stunT <= 0 && e.chewCd <= 0) {
          for (const tr of S.traps) {
            if (tr.type !== 'barricade' || Math.abs(tr.y - e.y) > 1.5) continue;
            if (Math.hypot(tr.x - e.x, tr.z - e.z) < 1.35 + D.radius) {
              if (e.type === 'raider') {
                damageBarricade(tr, 110); e.chewCd = 1.0;
                damage(e, 60, 'barricade', { kx: -(tr.x - e.x) * 8, kz: -(tr.z - e.z) * 8 });
              } else if (D.ute) {
                damageBarricade(tr, 220); e.chewCd = 1.2; e.stunT = Math.max(e.stunT, 2.0);
                ev('synergy', { text: 'STOPPED!', color: '#ffd21f', x: e.x, y: e.y + 2.0, z: e.z });
              } else if (e.stuckT > 0.35 || e.type === 'mower' || e.type === 'boss') {
                const cdmg = e.type === 'boss' ? 95 : e.type === 'mower' ? 55 : e.type === 'possum' ? 22 : 10;
                damageBarricade(tr, cdmg); e.chewCd = 0.9;
              }
              break;
            }
          }
        }
        const moved = Math.hypot(e.x - e.lastX, e.z - e.lastZ);
        const toX = tx - e.x, toZ = tz - e.z, toL = Math.hypot(toX, toZ) || 1;
        const prog = ((e.x - e.lastX) * toX + (e.z - e.lastZ) * toZ) / toL;
        if (e.stunT <= 0 && (moved < 0.35 * h || (bonk && e.onGround) || (!e.forced && !D.ute && e.stuckT > 0.2 && prog < 0.15 * speed * h))) e.stuckT += h * (bonk ? 2 : 1);
        else e.stuckT = Math.max(0, e.stuckT - h * 2);
        e.lastX = e.x; e.lastZ = e.z;
        if (e.stuckT > 0.8 && !D.flyer && !e.forced) e.useNav = true;
        if (e.stuckT > 0.85 && e.stunT <= 0 && e.onGround && !e.onWet) {
          e.vy = 5.4; e.onGround = false;
        }
        if (e.stuckT > 1.2 && e.stuckT < 1.3) e.unstickSide *= -1;
        if (e.stuckT > 2.2) {
          e.unstickSide *= -1;
          if (!D.flyer && !e.forced) e.useNav = true;
          if (e.wp < last && hasClearLine(e.x, e.y, e.z, path[e.wp + 1].x, path[e.wp + 1].z)) e.wp++;
          e.stuckT = 0.4;
          const sx = dist > 0.01 ? -(dz / dist) * e.unstickSide : e.unstickSide;
          const sz = dist > 0.01 ? (dx / dist) * e.unstickSide : 0;
          e.sideX = sx; e.sideZ = sz; e.sideT = 0.65;
        }
        e.y += e.vy * h;
        if (e.vy > 0) {
          const c = ceilingAt(e.x, e.z, y0 + D.height - 0.05);
          if (e.y + D.height > c) { e.y = c - D.height; e.vy = 0; }
        }
        const g = heightAt(e.x, e.z, Math.max(e.y, y0), 0.7);
        if (e.y <= g + 0.02 && e.vy <= 0) {
          if (!e.onGround && e.airT > 0.6) ev('land', { id: e.id, x: e.x, y: g, z: e.z, etype: e.type });
          e.y = g; e.vy = 0; e.onGround = true; e.airT = 0;
          // If a ground enemy landed on top of a roof or high wall (> 2.1m, not a deck/step), nudge it off toward the lane
          if (g > 2.1) {
            const under = solidAt(e.x, g - 0.1, e.z);
            if (under && (under.kind === 'roof' || under.kind === 'wall')) {
              const cx = (under.min[0] + under.max[0]) * 0.5;
              const offX = e.x >= cx ? 1 : -1;
              e.vx = offX * Math.max(5.5, D.speed);
              e.vy = 2.0; e.onGround = false;
              e.sideX = offX; e.sideZ = 0; e.sideT = 0.85;
            }
          }
        } else if (e.onGround && e.vy <= 0 && y0 - g < 0.3 && y0 > g) { e.y = g; e.vy = 0; }
        else { e.onGround = false; e.airT += h; }
      }
      if (Math.hypot(e.vx, e.vz) > 0.4 && e.mode !== 'shoot') e.yaw += angDiff(e.yaw, Math.atan2(-e.vx, -e.vz)) * Math.min(1, 10 * h);
      // ---- yeeted into the pit
      if (e.y < PIT.killY) {
        const pits = S.layout.pits || [];
        let pit = pits.find((p) => e.x >= p.x0 - 1 && e.x <= p.x1 + 1 && e.z >= p.z0 - 1 && e.z <= p.z1 + 1);
        if (!pit && pits.length) pit = pits[0];
        tag(e, 'pit');
        kill(e, 'pit');
        ev('yeet', { id: e.id, x: e.x, y: e.y, z: e.z, vx: e.vx, vy: e.vy, vz: e.vz, yaw: e.yaw, etype: e.type, theme: (pit && pit.theme) || 'compost' });
        continue;
      }
      // ---- environmental level hazards & back-to-start warp portals (triggered when flicked/knocked/hurt into them)
      e.warpCd = Math.max(0, (e.warpCd || 0) - h);
      const flicked = e.onWet || (S.t - e.hurtT) < 1.5;
      if (flicked) {
        for (const hz of S.envHazards) {
          if (hz.cd > 0) continue;
          if (Math.hypot(e.x - hz.x, e.z - hz.z) < hz.r + D.radius * 0.4 && Math.abs(e.y - hz.y) < 1.8) {
            triggerEnvHazard(hz);
          }
        }
      }
      if (!e.dead && e.warpCd <= 0 && !D.boss && S.layout.portals) {
        for (const p of S.layout.portals) {
          if (p.kind !== 'warp') continue;
          if (Math.hypot(e.x - p.x, e.z - p.z) < 1.3 && Math.abs(e.y - p.y) < 2.6) {
            const ox = e.x, oy = e.y, oz = e.z;
            e.x = p.destX; e.z = p.destZ; e.y = D.flyer ? (D.flyY || 2.0) : 0.2; e.wp = 0; e.warpCd = 15.0;
            e.warpTarget = null; e.warpSeekT = 0;
            tag(e, 'portal');
            ev('portal', { who: 'pest', id: e.id, x: ox, y: oy, z: oz, tx: e.x, ty: e.y, tz: e.z, color: p.color });
            break;
          }
        }
      }
      // ---- Dairy Ram Raider detonation on contact with Bazza
      if (e.type === 'raider' && !P.dead && Math.hypot(P.x - e.x, P.z - e.z) < D.radius + PLAYER.radius + 0.55 && Math.abs(P.y - e.y) < 2.2) {
        detonateRaider(e);
        continue;
      }
      // ---- Any other enemy touching Bazza damages & nudges him
      if (!D.flyer && e.type !== 'raider' && !P.dead && e.stunT <= 0 && e.touchCd <= 0 && Math.hypot(P.x - e.x, P.z - e.z) < D.radius + PLAYER.radius + 0.35 && Math.abs(P.y - e.y) < D.height + 0.4) {
        e.touchCd = 1.0;
        const cdmg = D.spiky && e.curledT > 0 ? 10 : D.brood ? 12 : ({ gull: 5, possum: 8, mower: 18, boss: 20 }[e.type] || 8);
        const hd = Math.hypot(P.x - e.x, P.z - e.z) || 1;
        const knock = D.spiky && e.curledT > 0 ? 11 : D.brood ? 9 : 6;
        P.vx += ((P.x - e.x) / hd) * knock; P.vz += ((P.z - e.z) / hd) * knock; P.vy = Math.max(P.vy, 3.2); P.onGround = false;
        if (e.type === 'wetaling') { P.ankleBiteT = 1.8; ev('ankleBite', { x: P.x, y: P.y, z: P.z }); }
        if (D.brood) ev('wetaKick', { x: e.x, y: e.y, z: e.z });
        hurtPlayer(cdmg, e.x, e.z);
      }
      // ---- reached the fridge: steal beers & laugh out loud!
      if (Math.hypot(GOAL.x - e.x, GOAL.z - e.z) < GOAL.r + D.radius) {
        e.stealing = 2.6;
        S.fridge = Math.max(0, S.fridge - D.drain); S.stats.leaks++;
        if (e.type === 'pukeko') dropPickup(GOAL.x + (rng() - 0.5) * 2.5, 0.5, GOAL.z - 1.5, 18);
        e.yaw = Math.atan2(-(P.x - e.x), -(P.z - e.z));
        ev('fridge', { id: e.id, dmg: D.drain, etype: e.type, x: e.x, y: e.y, z: e.z, left: S.fridge });
        continue;
      }
      if (e.type === 'gull' && rng() < h * 0.12) ev('squawk', { x: e.x, z: e.z });
      // ---- pure annoyance: gulls poop on you, mowers honk, everyone taunts
      e.tauntT -= h;
      if (e.type === 'gull') {
        e.poopCd -= h;
        const pd = Math.hypot(P.x - e.x, P.z - e.z);
        if (!P.dead && e.poopCd <= 0 && pd < 8 && pd > 1 && Math.abs(P.y - e.y) < 4) {
          e.poopCd = 5 + rng() * 5;
          const ox = e.x, oy = e.y + 1.3, oz = e.z, tx = P.x + P.vx * 0.5, ty = P.y + 1.7, tz = P.z + P.vz * 0.5;
          const tf = 0.75, g = 18;
          S.cones.push({ x: ox, y: oy, z: oz, vx: (tx - ox) / tf, vy: (ty - oy) / tf + 0.5 * g * tf, vz: (tz - oz) / tf, g, trapId: 0, life: 3, kind: 'poop' });
          ev('poopLaunch', { id: e.id, x: ox, y: oy, z: oz });
        }
        // the bandit swoop: close to the fridge, flap up and glide straight for it
        const G0 = S.layout.goal, gd = Math.hypot(G0.x - e.x, G0.z - e.z);
        if (!e.swooped && e.onGround && e.stunT <= 0 && gd < 16 && gd > 6) {
          e.swooped = true;
          if (rng() < 0.12 + iq() * 0.6) {
            const ux = (G0.x - e.x) / gd, uz = (G0.z - e.z) / gd;
            e.vx = ux * D.speed * 1.6; e.vz = uz * D.speed * 1.6; e.vy = 6.5; e.onGround = false;
            ev('dodge', { id: e.id, etype: 'gull', kind: 'swoop', x: e.x, y: e.y, z: e.z });
          }
        }
      } else if (e.type === 'mower') {
        e.honkT -= h;
        if (e.honkT <= 0) { e.honkT = 6 + rng() * 6; ev('honk', { id: e.id, x: e.x, z: e.z }); }
      } else if (e.type === 'boss') {
        if (e.stunT > 0) { e.shockWind = 0; }
        else if (e.shockWind > 0) {
          e.shockWind -= h;
          if (e.shockWind <= 0) {
            e.shockCd = D.shockCd;
            ev('bossShock', { id: e.id, x: e.x, y: e.y, z: e.z, r: D.shockR });
            // Trap Audit & Demolition: randomly tear down nearby traps or slap STOP WORK stickers on up to 2 traps
            const nearTraps = S.traps.filter((tr) => Math.hypot(tr.x - e.x, tr.z - e.z) < D.shockR);
            for (let i = nearTraps.length - 1; i > 0; i--) {
              const j = Math.floor(rng() * (i + 1));
              const tmp = nearTraps[i]; nearTraps[i] = nearTraps[j]; nearTraps[j] = tmp;
            }
            let stamped = 0, affected = 0;
            for (const tr of nearTraps) {
              if (affected >= 2) break;
              if (tr.audited || rng() < 0.5) {
                if (destroyTrap(tr, tr.audited ? 'REPEAT OFFENDER! The Council Inspector tore down an audited trap!' : 'UNCONSENTED STRUCTURE! The Council Inspector demolished a trap!')) {
                  affected++;
                }
              } else if (tr.type === 'barricade') {
                damageBarricade(tr, 140);
                affected++;
              } else {
                tr.audited = true; tr.disabledT = 999; stamped++; affected++;
                ev('trap', { act: 'audit', trap: tr });
              }
            }
            if (stamped) ev('msg', { text: 'STOP WORK! Blast the red stickers off with your El in Pea Fizz Cannon!', small: true });
            const pd = Math.hypot(P.x - e.x, P.z - e.z);
            if (!P.dead && pd < D.shockR) {
              const hd = pd || 1;
              P.vx += ((P.x - e.x) / hd) * 12; P.vz += ((P.z - e.z) / hd) * 12; P.vy = Math.max(P.vy, 4); P.onGround = false;
              hurtPlayer(12, e.x, e.z);
            }
          }
        } else {
          e.shockCd -= h;
          if (e.shockCd <= 0 && S.traps.some((tr) => Math.hypot(tr.x - e.x, tr.z - e.z) < D.shockR)) {
            e.shockWind = 0.9;
            ev('bossWarn', { id: e.id, x: e.x, y: e.y, z: e.z });
          }
          // Red Tape Barrage: rapid 4-ticket spread that slows & damages Bazza (and can condemn traps)
          e.ticketCd -= h;
          const pd = Math.hypot(P.x - e.x, P.z - e.z);
          if (!P.dead && e.ticketCd <= 0 && pd < (D.ticketRange || 34) && Math.abs(P.y - e.y) < 12) {
            e.ticketCd = D.ticketCd;
            const ox = e.x, oy = e.y + 1.65, oz = e.z;
            const ax = P.x + P.vx * 0.35, ay = P.y + 1.2, az = P.z + P.vz * 0.35;
            const al = Math.hypot(ax - ox, az - oz) || 1;
            const rx = -(az - oz) / al, rz = (ax - ox) / al;
            for (const off of [-1.6, -0.55, 0.55, 1.6]) {
              const tx = ax + rx * off, ty = ay, tz = az + rz * off;
              const dd = Math.hypot(tx - ox, tz - oz) || 1, tf = clamp(dd / 18, 0.35, 1.35), g = 9;
              S.cones.push({ x: ox, y: oy, z: oz, vx: (tx - ox) / tf, vy: (ty - oy) / tf + 0.5 * g * tf, vz: (tz - oz) / tf, g, trapId: 0, life: 3.8, kind: 'ticket' });
            }
            ev('ticketVolley', { id: e.id, x: ox, y: oy, z: oz });
          }
          // Ranged Demolition Order: lob a heavy condemnation stamp projectile at a random placed trap
          e.demolishCd -= h;
          if (e.demolishCd <= 0 && S.traps.length > 0) {
            const dr = D.demolishRange || 26;
            const cands = S.traps.filter((tr) => Math.hypot(tr.x - e.x, tr.z - e.z) < dr && Math.abs((tr.floor ?? tr.y) - e.y) < 10);
            if (cands.length > 0) {
              const target = cands[Math.floor(rng() * cands.length)];
              e.demolishCd = D.demolishCd * (0.85 + rng() * 0.35);
              const ox = e.x, oy = e.y + 1.8, oz = e.z;
              const tx = target.x, ty = (target.floor ?? target.y) + 0.35, tz = target.z;
              const dd = Math.hypot(tx - ox, tz - oz) || 1, tf = clamp(dd / 15, 0.45, 1.45), g = 13;
              S.cones.push({ x: ox, y: oy, z: oz, vx: (tx - ox) / tf, vy: (ty - oy) / tf + 0.5 * g * tf, vz: (tz - oz) / tf, g, trapId: target.id, life: 4.0, kind: 'demolish' });
              ev('demolishShot', { id: e.id, x: ox, y: oy, z: oz, trapId: target.id });
            }
          }
        }
      }
    }
    // separation (cheap O(n²), n ≤ ~70)
    const L = S.enemies;
    for (let i = 0; i < L.length; i++) {
      const a = L[i]; if (a.dead) continue;
      const ra = ENEMIES[a.type].radius;
      for (let j = i + 1; j < L.length; j++) {
        const b = L[j]; if (b.dead) continue;
        const rb = ENEMIES[b.type].radius, dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz, rr = (ra + rb) * 0.9;
        if (d2 >= rr * rr || d2 < 1e-6 || Math.abs(a.y - b.y) > 1) continue;
        const d = Math.sqrt(d2), push = (rr - d) * 0.5 / d;
        const ma = ENEMIES[a.type].mass, mb = ENEMIES[b.type].mass, wa = mb / (ma + mb), wb = ma / (ma + mb);
        a.x -= dx * push * wa * 2; a.z -= dz * push * wa * 2; b.x += dx * push * wb * 2; b.z += dz * push * wb * 2;
      }
    }
    const A0 = S.layout.arena;
    for (let i = 0; i < L.length; i++) {
      const e = L[i]; if (e.dead) continue;
      const r = ENEMIES[e.type].radius;
      e.x = clamp(e.x, A0.x0 + r, A0.x1 - r);
      e.z = clamp(e.z, A0.z0 + r, A0.z1 - r);
    }
  }

  // ------------------------------------------------------------------ GHOST CHIPS
  // Wind-up (Bazza calls it in, the sky turns spectral blue), then transparent blue ghost chips pour from the sky.
  // Non-boss pests evaporate into ghost souls asking for ghost chips; flying pests have a 50% chance to swoop/dodge;
  // multi-hit bosses take 20 damage per chip without ghost-soul evaporation.
  function startRain() {
    if (S.rain.active) return;
    if (S.chipMeter < CHIPS.need) { ev('deny', { text: `Ghost Chips not ready — sort ${Math.ceil((CHIPS.need - S.chipMeter))} more pest points` }); return; }
    if (!S.enemies.length) { ev('deny', { text: 'No pests to ghost-chip, bro — save it!' }); return; }
    S.chipMeter = 0;
    S.rain = { active: true, t: 0, kills: 0, scatter: 0 };
    for (const e of S.enemies) { e.chipT = 0; e.stunT = Math.max(e.stunT, CHIPS.windup + 0.4); e.awe = true; } // everyone stops and stares at the sky
    ev('chipsStart', {});
  }
  function stepRain(h) {
    const R = S.rain;
    if (R.active) {
      R.t += h;
      if (R.t > CHIPS.windup) {
        // aimed chips: one per pest (re-aimed if it missed / the pest moved)
        for (const e of S.enemies) {
          if (e.dead) continue;
          e.chipT = (e.chipT || 0) - h;
          if (e.chipT > 0) continue;
          e.chipT = 0.7 + rng() * 0.3;
          const H = 13 + rng() * 3, vy0 = -6, g = 26, tf = (-vy0 - Math.sqrt(vy0 * vy0 + 2 * g * H)) / -g;
          const tx = e.x + e.vx * tf, tz = e.z + e.vz * tf;
          S.chips.push({ x: tx + (rng() - 0.5) * 0.3, y: e.y + H, z: tz + (rng() - 0.5) * 0.3, vx: 0, vy: vy0, vz: 0, spin: rng() * 6 });
        }
        // the downpour: scatter over the whole yard
        R.scatter += h * 70;
        const A = S.layout.arena;
        while (R.scatter >= 1) {
          R.scatter--;
          S.chips.push({ x: A.x0 + rng() * (A.x1 - A.x0), y: 12 + rng() * 6, z: A.z0 + rng() * (A.z1 - A.z0), vx: (rng() - 0.5) * 2, vy: -4 - rng() * 4, vz: (rng() - 0.5) * 2, spin: rng() * 6 });
        }
      }
      if (R.t > CHIPS.windup + CHIPS.duration + P_PERKS.chipsLen) { R.active = false; ev('chipsEnd', { kills: R.kills }); }
    }
    for (const c of S.chips) {
      c.vy -= 26 * h; c.x += c.vx * h; c.y += c.vy * h; c.z += c.vz * h; c.spin += h * 12;
      for (const e of S.enemies) {
        if (e.dead) continue;
        const D = ENEMIES[e.type];
        if (Math.hypot(e.x - c.x, e.z - c.z) < D.radius + 0.45 && c.y > e.y - 0.3 && c.y < e.y + D.height + 0.6) {
          if (D.flyer) {
            c.dodged = c.dodged || new Set();
            if (c.dodged.has(e.id)) continue;
            c.dodged.add(e.id);
            if (rng() < 0.5) {
              const ang = rng() * Math.PI * 2;
              e.vx += Math.cos(ang) * 7.5; e.vz += Math.sin(ang) * 7.5;
              e.vy = Math.max(e.vy || 0, 2.2);
              ev('chipDodge', { id: e.id, etype: e.type, x: e.x, y: e.y + D.height, z: e.z });
              continue;
            }
          }
          c.dead = true;
          if (D.boss) {
            damage(e, 20, 'chips', { ky: 1 });
            if (e.dead) R.kills++;
            ev('chipHit', { id: e.id, etype: e.type, x: e.x, y: e.y + D.height, z: e.z, boss: true });
          } else {
            R.kills++;
            ev('chipHit', { id: e.id, etype: e.type, x: e.x, y: e.y + D.height, z: e.z, height: D.height, radius: D.radius, ghost: true });
            kill(e, 'chips');
          }
          break;
        }
      }
      if (!c.dead && c.y < heightAt(c.x, c.z, c.y + 1, 0) + 0.02) { c.dead = true; if (rng() < 0.08) ev('chipLand', { x: c.x, y: c.y, z: c.z }); }
    }
    S.chips = S.chips.filter((c) => !c.dead);
  }

  // ------------------------------------------------------------------ flying jandals
  function stepFlyers(h) {
    for (const f of S.flyers) {
      const T = TRAP_BY_ID[f.trapType];
      f.life -= h;
      f.vy -= 7 * h;
      f.x += f.vx * h; f.y += f.vy * h; f.z += f.vz * h;
      for (const e of S.enemies) {
        if (e.dead || f.hit.has(e.id)) continue;
        const D = ENEMIES[e.type];
        if (Math.hypot(e.x - f.x, e.z - f.z) > D.radius + 0.75 || f.y < e.y - 0.4 || f.y > e.y + D.height + 0.5) continue;
        f.hit.add(e.id);
        if (e.type === 'hedgehog' && e.curledT > 0) {
          f.dead = true;
          const srcTrap = f.trapId && S.traps.find((t) => t.id === f.trapId);
          if (srcTrap) { srcTrap.disabledT = Math.max(srcTrap.disabledT || 0, 3.5); ev('trap', { act: 'disable', trap: srcTrap }); }
          ev('jandalPop', { x: f.x, y: f.y, z: f.z });
          break;
        }
        damage(e, f.dmg || T.dmg, 'jandal', { kx: f.dx * T.push, kz: f.dz * T.push, ky: T.lift });
        ev('jandalHit', { x: f.x, y: f.y, z: f.z });
      }
      const g = heightAt(f.x, f.z, f.y, 0);
      if (f.life <= 0 || f.y <= g + 0.05 || solidAt(f.x, f.y, f.z)) { f.dead = true; ev('jandalLand', { x: f.x, y: Math.max(f.y, g), z: f.z }); }
    }
    S.flyers = S.flyers.filter((f) => !f.dead);
  }

  function stickInGravy(e, dur = 3.0, direct = false) {
    if (e.dead || e.stealing > 0 || e.gravyImmT > 0 || e.affix === 'unstoppable') return;
    const D = ENEMIES[e.type];
    if (e.shielded) { ev('shieldDeflect', { x: e.x, y: e.y + D.height * 0.7, z: e.z, shamanId: e.shieldShamanId }); return; }
    if (D.spiky) e.curledT = 0;
    if (D.flyer) {
      const fl = Math.max(0, heightAt(e.x, e.z, 2.5, 0.2));
      if (!direct && e.y > fl + 1.35) return;
      e.gravyRootT = Math.max(e.gravyRootT || 0, 1.5);
      e.diving = false; e.vx *= 0.2; e.vz *= 0.2; e.vy = -4;
    } else {
      e.gravyRootT = Math.max(e.gravyRootT || 0, dur);
      e.lockedOn = false; e.dashT = 0; e.vx *= 0.15; e.vz *= 0.15;
    }
    e.gravyT = Math.max(e.gravyT || 0, dur);
    tag(e, 'gravy');
  }

  function stepHazards(h) {
    for (const hz of S.hazards) {
      hz.life -= h;
      if (hz.life <= 0) continue;
      for (const e of S.enemies) {
        if (e.dead) continue;
        if (Math.hypot(e.x - hz.x, e.z - hz.z) > hz.r || Math.abs(e.y - hz.y) > 1.5) continue;
        if (hz.kind === 'gravy') {
          if (e.affix !== 'unstoppable') {
            stickInGravy(e, 3.0, false);
            e.slowT = Math.max(e.slowT, 0.35);
            e.slowMul = Math.min(e.slowMul, 0.45);
            e.gravyT = Math.max(e.gravyT, 1.5);
          }
        } else if (hz.kind === 'syrup' && !ENEMIES[e.type].flyer) {
          if (e.affix !== 'unstoppable') {
            e.slowT = Math.max(e.slowT, 0.35);
            e.slowMul = Math.min(e.slowMul, 0.42);
          }
        } else if (hz.kind === 'ember' && !ENEMIES[e.type].flyer) {
          if (!e.shielded && e.affix !== 'fireproof') {
            e.burnT = Math.max(e.burnT, 1.0);
            e.burnDps = Math.max(e.burnDps, hz.dps || 12);
          }
        }
      }
    }
    S.hazards = S.hazards.filter((hz) => hz.life > 0);
  }

  // ------------------------------------------------------------------ projectiles / pickups
  function stepShots(h) {
    for (const s of S.shots) {
      const isAlt = s.w === 'canBomb' || s.w === 'gravyShot';
      const W = isAlt ? { gravity: 16, radius: 0.22 } : WEAPONS[s.w];
      s.life -= h;
      s.vy -= W.gravity * h;
      const len = Math.hypot(s.vx, s.vy, s.vz) * h;
      const d = { x: s.vx * h / (len || 1), y: s.vy * h / (len || 1), z: s.vz * h / (len || 1) };
      for (const c of S.cones) {
        if (c.dead || c.kind !== 'knife') continue;
        const proj = clamp((c.x - s.x) * d.x + (c.y - s.y) * d.y + (c.z - s.z) * d.z, 0, len + W.radius);
        if (Math.hypot(s.x + d.x * proj - c.x, s.y + d.y * proj - c.y, s.z + d.z * proj - c.z) < 0.95 + W.radius) {
          c.dead = true; s.dead = true; S.money += 15;
          ev('knifeShotDown', { x: c.x, y: c.y, z: c.z });
          break;
        }
      }
      if (s.dead) continue;
      const hit = raycastAll(s, d, len + W.radius);
      if (hit.t < len + W.radius - 1e-6 || s.life <= 0) {
        s.dead = true;
        const hx = hit.x, hy = hit.y, hz = hit.z;
        for (const hObj of S.envHazards) {
          if (hObj.cd <= 0 && Math.hypot(hx - hObj.x, hz - hObj.z) < 1.65 && Math.abs(hy - hObj.y) < 2.0) triggerEnvHazard(hObj);
        }
        for (const tr of S.traps) {
          if (tr.audited && Math.hypot(hx - tr.x, hz - tr.z) < 1.9 && Math.abs(hy - tr.y) < 1.9) {
            tr.audited = false; tr.disabledT = 0; ev('trap', { act: 'unstick', trap: tr });
          }
        }
        if (s.w === 'canBomb') {
          const ch = s.charge ?? 0.5;
          const blastR = 2.6 + ch * 2.4, knock = 7 + ch * 10, dmg = 24 + ch * 26, stun = 0.8 + ch * 1.4;
          const sy = Math.max(0, heightAt(hx, hz, hy + 0.5, 0.7));
          S.hazards.push({ id: S.nextId++, kind: 'syrup', x: hx, y: sy, z: hz, r: 2.2 + ch * 1.6, life: 3.5 + ch * 3.5 });
          ev('canBoom', { x: hx, y: hy, z: hz, r: blastR, charge: ch });
          for (const e of S.enemies) {
            if (e.dead) continue;
            const D = ENEMIES[e.type];
            const ex = e.x - hx, ey = e.y + D.height * 0.5 - hy, ez = e.z - hz, dd = Math.hypot(ex, ey, ez);
            if (dd > blastR + D.radius) continue;
            const f = 1 - 0.45 * clamp(dd / blastR, 0, 1), hd = Math.hypot(ex, ez) || 1;
            if (!e.shielded) e.stunT = Math.max(e.stunT, stun * f);
            if (D.boss) ev('shieldBreak', { id: e.id, x: e.x, y: e.y + 1.5, z: e.z });
            damage(e, dmg * f, 'canBomb', { kx: (ex / hd) * knock * f, kz: (ez / hd) * knock * f, ky: (3.5 + ch * 4) * f });
          }
        } else if (s.w === 'gravyShot') {
          const gy = Math.max(0, heightAt(hx, hz, hy + 0.5, 0.7));
          S.hazards.push({ id: S.nextId++, kind: 'gravy', x: hx, y: gy, z: hz, r: 3.2, life: 6.5 });
          for (const e of S.enemies) {
            if (e.dead) continue;
            const D = ENEMIES[e.type];
            if (Math.hypot(e.x - hx, e.z - hz) <= 3.2 + D.radius) stickInGravy(e, 3.0, true);
          }
          ev('gravySplash', { x: hx, y: gy, z: hz });
        } else if (s.w === 'pie') {
          const rMul = 1 + 0.35 * bn('pieShrapnel'), dMul = 1 + 0.25 * bn('pieShrapnel');
          const spR = W.splash * rMul;
          ev('splash', { x: hx, y: hy, z: hz, r: spR });
          for (const e of S.enemies) {
            if (e.dead) continue;
            const D = ENEMIES[e.type];
            const ex = e.x - hx, ey = e.y + D.height * 0.5 - hy, ez = e.z - hz, dd = Math.hypot(ex, ey, ez);
            if (dd > spR + D.radius) continue;
            const f = 1 - 0.6 * clamp(dd / spR, 0, 1), hd = Math.hypot(ex, ez) || 1;
            damage(e, W.dmg * dMul * f, 'pie', { kx: (ex / hd) * W.knock * f, kz: (ez / hd) * W.knock * f, ky: 3 * f });
          }
        } else if (hit.enemy && hit.t < len + W.radius) {
          const e = hit.enemy, D = ENEMIES[e.type];
          const crit = hy > e.y + D.height * 0.66;
          const o = crit ? { kx: d.x * W.critKnock, kz: d.z * W.critKnock, ky: 2, crit: true, hitDir: d } : { crit: false, hitDir: d };
          damage(e, W.dmg * (crit ? W.crit : 1), 'fizz', o);
        } else ev('impact', { x: hx, y: hy, z: hz, w: s.w });
      } else { s.x += s.vx * h; s.y += s.vy * h; s.z += s.vz * h; }
    }
    S.shots = S.shots.filter((s) => !s.dead);

    const P = S.player;
    for (const c of S.cones) {
      c.life -= h;
      if (c.kind === 'knife' && !P.dead) {
        const dx0 = P.x - c.x, dy0 = P.y + 1.1 - c.y, dz0 = P.z - c.z, l = Math.hypot(dx0, dy0, dz0) || 1;
        const spd = 12.5, turn = Math.min(1, 3.2 * h);
        c.vx += ((dx0 / l) * spd - c.vx) * turn;
        c.vy += ((dy0 / l) * spd - c.vy) * turn;
        c.vz += ((dz0 / l) * spd - c.vz) * turn;
      } else c.vy -= c.g * h;
      c.x += c.vx * h; c.y += c.vy * h; c.z += c.vz * h;
      const hitR = c.kind === 'demolish' ? 1.1 : 0.9;
      if (!P.dead && Math.hypot(P.x - c.x, P.y + 1.3 - c.y, P.z - c.z) < hitR) {
        c.dead = true;
        if (c.kind === 'knife') {
          hurtPlayer(11, c.x, c.z);
          const kd = Math.hypot(P.x - c.x, P.z - c.z) || 1;
          P.vx += ((P.x - c.x) / kd) * 5; P.vz += ((P.z - c.z) / kd) * 5;
          ev('knifeHit', { x: c.x, y: c.y, z: c.z });
          continue;
        }
        if (c.kind === 'poop') { hurtPlayer(2, c.x, c.z); ev('splat', { x: c.x, y: c.y, z: c.z }); continue; }
        if (c.kind === 'ticket') { hurtPlayer(ENEMIES.boss.ticketDmg || 6, c.x, c.z); P.slowT = Math.max(P.slowT || 0, 2.5); ev('redTape', { x: c.x, y: c.y, z: c.z }); continue; }
        if (c.kind === 'demolish') {
          hurtPlayer(ENEMIES.boss.demolishDmg || 14, c.x, c.z);
          P.slowT = Math.max(P.slowT || 0, 3.0);
          const kd = Math.hypot(P.x - c.x, P.z - c.z) || 1;
          P.vx += ((P.x - c.x) / kd) * 6; P.vz += ((P.z - c.z) / kd) * 6;
          ev('redTape', { x: c.x, y: c.y, z: c.z, heavy: true });
          continue;
        }
        hurtPlayer(ENEMIES.possum.coneDmg, c.x, c.z); ev('coneHit', { x: c.x, y: c.y, z: c.z });
        // the possum that threw it does a little victory bum-wiggle
        let best = null, bd = 30;
        for (const e of S.enemies) if (e.type === 'possum' && !e.dead) { const d = Math.hypot(e.x - c.x, e.z - c.z); if (d < bd) { bd = d; best = e; } }
        if (best) { best.tauntT = 1.4; ev('taunt', { id: best.id, etype: 'possum' }); }
        continue;
      }
      const g = heightAt(c.x, c.z, c.y, 0);
      if (c.y <= g || solidAt(c.x, c.y, c.z) || c.life <= 0) {
        c.dead = true;
        const iy = Math.max(c.y, g);
        ev('impact', { x: c.x, y: iy, z: c.z, w: c.kind || 'cone' });
        if (c.kind === 'demolish') {
          let tr = c.trapId ? S.traps.find((t) => t.id === c.trapId && Math.hypot(t.x - c.x, t.z - c.z) < 3.2) : null;
          if (!tr) tr = S.traps.find((t) => Math.hypot(t.x - c.x, t.z - c.z) < 2.4 && Math.abs((t.floor ?? t.y) - iy) < 3.0);
          if (tr) destroyTrap(tr, 'DEMOLITION ORDER! The Council Inspector blasted a trap!');
        } else if (c.kind === 'ticket') {
          const tr = S.traps.find((t) => Math.hypot(t.x - c.x, t.z - c.z) < 1.8 && Math.abs((t.floor ?? t.y) - iy) < 2.4);
          if (tr && rng() < 0.25) destroyTrap(tr, 'RED TAPE CONDEMNATION! A Council ticket wrecked a trap!');
        } else if (c.trapId) {
          const tr = S.traps.find((t) => t.id === c.trapId);
          if (tr && Math.hypot(tr.x - c.x, tr.z - c.z) < 2.2) { tr.disabledT = ENEMIES.possum.disable; ev('trap', { act: 'disable', trap: tr }); ev('msg', { text: 'Yeah, nah! A possum gummed up your trap', small: true }); }
        }
      }
    }
    S.cones = S.cones.filter((c) => !c.dead);

    let hasPossum = false;
    for (const e of S.enemies) if (!e.dead && e.type === 'possum' && e.stealing <= 0 && e.stunT <= 0) { hasPossum = true; break; }
    const possumR2 = 3.8 * 3.8;
    for (const p of S.pickups) {
      p.t += h;
      // greedy possums vacuum nearby loose shrapnel pickups into their swag bag
      let thief = null, bd2 = possumR2;
      if (hasPossum && p.t > 0.3 && !p.dead) {
        for (const e of S.enemies) {
          if (e.dead || e.type !== 'possum' || e.stealing > 0 || e.stunT > 0) continue;
          const edx = e.x - p.x, edz = e.z - p.z, ed2 = edx * edx + edz * edz;
          if (ed2 < bd2) { bd2 = ed2; thief = e; }
        }
      }
      if (thief) {
        const tx = thief.x - p.x, ty = thief.y + 0.7 - p.y, tz = thief.z - p.z, td = Math.hypot(tx, ty, tz) || 1;
        const sp = 11;
        p.x += (tx / td) * sp * h; p.y += (ty / td) * sp * h; p.z += (tz / td) * sp * h;
        if (td < 0.85) { p.dead = true; thief.loot = (thief.loot || 0) + p.v; ev('possumYoink', { id: thief.id, v: p.v, x: thief.x, y: thief.y + 1.0, z: thief.z, fromPlayer: false }); }
        continue;
      }
      const dx = P.x - p.x, dy = P.y + 1 - p.y, dz = P.z - p.z, d = Math.hypot(dx, dy, dz);
      if (!P.dead && (p.t > 3.5 || d < 2.2) && p.t > 0.5) {
        const sp = 9 + p.t * 4;
        p.x += (dx / d) * sp * h; p.y += (dy / d) * sp * h; p.z += (dz / d) * sp * h;
        if (d < 0.7) { p.dead = true; S.money += p.v; ev('pickup', { v: p.v, x: p.x, y: p.y, z: p.z }); }
      } else {
        p.vy -= 14 * h; p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h;
        const g = heightAt(p.x, p.z, p.y, 0.3);
        if (p.y < g + 0.3) { p.y = g + 0.3; p.vy = Math.abs(p.vy) * 0.35; p.vx *= 0.6; p.vz *= 0.6; }
      }
    }
    S.pickups = S.pickups.filter((p) => !p.dead);
  }

  // ------------------------------------------------------------------ step
  function step(h, cmd) {
    if (S.phase === 'lost') { S.t += h; return; }
    S.t += h;
    if (S.phase === 'wave') S.levelElapsed += h;
    // build / sell / upgrade / wave control
    if (cmd.startWave) startWave();
    if (cmd.chips && !(S.player.freezeT > 0)) startRain();
    if (cmd.nextLevel && S.phase === 'levelClear') { nextLevel(); return; }
    if (cmd.build && cmd.place && !S.player.dead && !(S.player.freezeT > 0)) placeTrap(queryPlacement(cmd.rayO, cmd.rayD, cmd.trap, cmd.rot));
    if (cmd.build && cmd.sell && !(S.player.freezeT > 0)) {
      const q = queryPlacement(cmd.rayO, cmd.rayD, cmd.trap, cmd.rot);
      if (q.sellId) sellTrap(q.sellId); else ev('deny', { text: 'No trap there to flog' });
    }
    if (cmd.build && cmd.upgrade && !S.player.dead && !(S.player.freezeT > 0)) {
      const q = queryPlacement(cmd.rayO, cmd.rayD, cmd.trap, cmd.rot);
      if (q.upId) upgradeTrap(q.upId); else if (q.sellId) ev('deny', { text: 'Already Tier 3 maxed out!' });
    }
    stepPlayer(h, cmd);
    stepTraps(h);
    stepHazards(h);
    stepEnemies(h, cmd);
    stepRain(h);
    stepFlyers(h);
    stepShots(h);
    S.enemies = S.enemies.filter((e) => !e.dead);
    if (S.combo.streakT > 0) { S.combo.streakT -= h; if (S.combo.streakT <= 0) S.combo.streak = 0; }
    const F = S.fever;
    if (F.active) {
      F.t -= h;
      if (F.t <= 0) { F.active = false; F.t = 0; F.meter = 0; ev('feverEnd', {}); }
    } else if (F.meter > 0 && S.phase === 'wave') {
      F.idleT += h;
      if (F.idleT > FEVER.idleDelay) F.meter = Math.max(0, F.meter - FEVER.decayPerSec * h);
    }

    if (S.phase === 'build') {
      S.buildT -= h;
      if (S.buildT <= 0) startWave();
    } else if (S.phase === 'wave') {
      S.waveT += h;
      while (S.spawnQ.length && S.spawnQ[0].t <= S.waveT) { const s = S.spawnQ.shift(); spawnEnemy(s.type, s.door); }
      if (!S.spawnQ.length && !S.enemies.some((e) => !e.stealing)) {
        const bonus = ECONOMY.waveBonus + ECONOMY.waveBonusPer * S.wave;
        S.money += bonus;
        ev('waveClear', { wave: S.wave, bonus });
        S.wave++;
        if (S.mode !== 'endless' && S.wave >= wavesInLevel(S.level, S.mode)) {
          const ff = S.fridge / S.fridgeMax;
          const beerPts = ff >= 0.85 ? 3 : ff >= 0.5 ? 2 : 1;
          const par = wavesInLevel(S.level, S.mode) * ECONOMY.parWaveSec;
          const timePts = S.levelElapsed <= par ? 2 : S.levelElapsed <= par * 1.35 ? 1 : 0;
          const tinnies = Math.min(5, Math.max(1, beerPts + timePts)) + (S.spicyWaves > 0 ? 1 : 0);
          S.levelRating = tinnies;
          S.levelsCleared++;
          S.phase = 'levelClear'; S.levelT = 4.5;
          ev('levelClear', { level: S.level, tinnies, fridge: S.fridge, fridgeMax: S.fridgeMax, elapsed: S.levelElapsed, campaignWon: S.mode !== 'endless' && S.level === 8, spicyBonus: S.spicyWaves > 0 ? 1 : 0 });
        }
        else {
          S.phase = 'build'; S.buildT = ECONOMY.build; planWave();
          if (S.mode === 'endless' && S.wave % 4 === 0) ev('endlessTinny', { reward: 1, wave: S.wave });
          if (S.mode === 'endless' && S.wave % 5 === 0) {
            S.fridge = Math.min(S.fridgeMax, S.fridge + ECONOMY.restock);
            ev('msg', { text: `Wave ${S.wave} survived! The dairy restocked +${ECONOMY.restock} beers` });
          }
          if (S.wave % BOON_EVERY === 0) offerBoons();
        }
      }
    } else if (S.phase === 'levelClear') {
      S.levelT -= h;
      if (S.levelT <= 0) nextLevel();
    }
    if (S.fridge <= 0 && S.phase !== 'lost') { S.phase = 'lost'; ev('lost', {}); }
  }

  // a brand-new randomly generated map: traps are packed up (full refund), the fridge gets a restock from the dairy
  function nextLevel() {
    let refund = 0;
    for (const tr of S.traps) refund += tr.spent;
    for (const p of S.pickups) refund += p.v;
    S.money += refund;
    S.traps = []; S.flyers = []; S.shots = []; S.cones = []; S.pickups = []; S.enemies = []; S.chips = []; S.hazards = []; S.barricadesCount = 0; S.rain.active = false; S.mutator = null;
    S.level++; S.wave = 0; S.levelElapsed = 0; S.levelRating = 0;
    S.layout = generateLevel(S.level, (rng() * 1e9) | 0);
    S.envHazards = (S.layout.envHazards || []).map((hz) => ({ ...hz }));
    S.portals = S.layout.portals || [];
    S.bouncePads = S.layout.bouncePads || [];
    setLevelBoxes(S.layout.boxes);
    rebuildNav();
    S.fridge = Math.min(S.fridgeMax, S.fridge + ECONOMY.restock);
    S.phase = 'build'; S.buildT = Math.max(20, S.layout.blueprint?.buildTimer ?? ECONOMY.levelBuild);
    planWave();
    respawnPlayer(null);
    S.player.yaw = S.player.prevYaw = S.layout.playerSpawn.yaw;
    ev('levelStart', { level: S.level, name: S.layout.name, intro: S.layout.blueprint?.intro || '', refund });
    offerBoons();
  }

  // the upcoming wave is decided at the start of each build phase (deterministic per level seed) so the HUD can preview it
  function planWave() {
    const d = waveDifficulty(S.level, S.wave);
    const totalW = wavesInLevel(S.level, S.mode);
    S.spicy = false;
    S.nextWave = waveFor(d, mulberry32((S.layout.seed * 31 + d * 977) | 0), S.mode === 'endless' ? S.wave % 5 === 4 : S.wave === totalW - 1, S.level, S.wave);
    S.mutator = (S.level > 1 || S.wave >= 2) && rng() < 0.75 ? WAVE_MUTATORS[Math.floor(rng() * WAVE_MUTATORS.length)] : null;
    S.waveDef = S.nextWave;
  }

  function drainEvents() { const e = S.events; S.events = []; return e; }

  const sim = { state: null, get iq() { return iq(); }, reset, step, drainEvents, queryPlacement, raycastAll, sellTrap, upgradeTrap, setPerks, startWave, nextLevel, chooseBoon, trapCost };
  reset();
  return sim;
}
