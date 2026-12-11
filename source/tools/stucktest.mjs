// node tools/stucktest.mjs — verifies player and enemies never get stuck on walls, roofs, or outside arena bounds.
import { createSim, blankCmd } from '../src/sim/index.js';
import { solidAt } from '../src/sim/world.js';
import { PLAYER, ENEMIES, TRAPS, waveFor, waveDifficulty } from '../src/contracts.js';

const fail = (msg) => { console.error('STUCK TEST FAILED:', msg); process.exit(1); };

function checkBounds(label, x, z, r, arena) {
  if (x < arena.x0 + r - 0.05 || x > arena.x1 - r + 0.05 || z < arena.z0 + r - 0.05 || z > arena.z1 - r + 0.05) {
    fail(`${label} escaped arena bounds: (${x.toFixed(2)}, ${z.toFixed(2)}) outside [${arena.x0},${arena.x1}]x[${arena.z0},${arena.z1}]`);
  }
}

// 1. Player dash/jump wall & roof checks
{
  const sim = createSim({ seed: 4207, classic: true });
  const S = sim.state, P = S.player, A = S.layout.arena;

  // Dash into west perimeter wall
  P.x = A.x0 + 0.5; P.y = 0; P.z = -15; P.vx = 0; P.vz = 0;
  for (let i = 0; i < 30; i++) {
    sim.step(1 / 60, { ...blankCmd(), dash: i === 0, mx: -1, mz: 0 });
    checkBounds('player west dash', P.x, P.z, PLAYER.radius, A);
  }
  if (P.y < -0.5) fail(`player fell into void after west dash: y=${P.y.toFixed(2)}`);

  // Jump + dash under carport roof
  P.x = -1; P.y = 0; P.z = 15; P.vx = 0; P.vz = 0; P.dashCd = 0;
  for (let i = 0; i < 60; i++) {
    sim.step(1 / 60, { ...blankCmd(), jump: i === 0, dash: i === 5, mx: 0, mz: -1 });
    checkBounds('player carport jump+dash', P.x, P.z, PLAYER.radius, A);
    const inside = solidAt(P.x, P.y + 0.5, P.z);
    if (inside && (inside.kind === 'wall' || inside.kind === 'roof')) {
      fail(`player clipped inside ${inside.kind} at (${P.x.toFixed(2)}, ${P.y.toFixed(2)}, ${P.z.toFixed(2)})`);
    }
  }
}

// 2. Ground enemy launched onto roof must eject & stay inside arena
{
  const sim = createSim({ seed: 4207, classic: true });
  const S = sim.state, A = S.layout.arena;
  sim.step(1 / 60, { ...blankCmd(), startWave: true });
  for (let i = 0; i < 60 && !S.enemies.length; i++) sim.step(1 / 60, blankCmd());
  const e = S.enemies[0];
  if (!e) fail('no enemy spawned');
  e.x = -1; e.y = 1.0; e.z = 10.5; e.vy = 11; e.vz = 2; e.onGround = false;
  for (let i = 0; i < 180; i++) {
    sim.step(1 / 60, blankCmd());
    if (!e.dead) checkBounds('launched gull', e.x, e.z, ENEMIES[e.type].radius, A);
  }
  if (!e.dead && e.onGround && e.y > 2.1) {
    fail(`gull stayed stranded on roof/wall at y=${e.y.toFixed(2)}`);
  }
}

// 3. Multi-seed soak displacement check (classic + procedural levels)
for (const cfg of [{ seed: 4207, classic: true }, { seed: 4207, classic: false }, { seed: 101, classic: false }, { seed: 777, classic: false }]) {
  const sim = createSim(cfg);
  const S = sim.state, A = S.layout.arena;
  const idx = (id) => TRAPS.findIndex((t) => t.id === id);
  if (cfg.classic) {
    for (const [id, o, d] of [
      ['catapult', { x: -1, y: 2, z: 13 }, { x: 0, y: -1, z: 0 }],
      ['jandal', { x: 0, y: 1.5, z: 15 }, { x: -1, y: 0, z: 0 }],
    ]) {
      const q = sim.queryPlacement(o, d, idx(id), 0);
      if (q.ok) sim.step(1 / 60, { ...blankCmd(), build: true, place: true, trap: idx(id), rayO: o, rayD: d });
    }
  }
  const hist = new Map();
  for (let step = 0; step < 60 * 90; step++) {
    const cmd = blankCmd();
    if (S.phase === 'build' && step % 60 === 0) cmd.startWave = true;
    sim.step(1 / 60, cmd);
    sim.drainEvents();
    for (const e of S.enemies) {
      if (e.dead) continue;
      if (!Number.isFinite(e.x + e.y + e.z)) fail(`NaN enemy ${e.type} in ${JSON.stringify(cfg)}`);
      checkBounds(`${e.type}#${e.id}`, e.x, e.z, ENEMIES[e.type].radius, A);
    }
    if (step % 210 === 0) {
      for (const e of S.enemies) {
        if (e.dead || e.stunT > 0 || e.gravyRootT > 0 || e.stealing > 0 || e.chewTrapId || e.mode === 'shoot') {
          hist.delete(e.id);
          continue;
        }
        const prev = hist.get(e.id);
        if (prev && Math.hypot(e.x - prev.x, e.z - prev.z) < 0.7 && S.t - prev.t >= 3.4) {
          fail(`enemy ${e.type}#${e.id} stuck near (${e.x.toFixed(1)}, ${e.y.toFixed(1)}, ${e.z.toFixed(1)}) on ${JSON.stringify(cfg)}`);
        }
        hist.set(e.id, { x: e.x, z: e.z, t: S.t });
      }
    }
    if (S.phase === 'lost' || S.phase === 'won') break;
  }
}

// 4. Red Ute boss + Sheepdog Pip acceptance check (no stuck, dog deploy/herd, uteDestroyed event)
{
  const sim = createSim({ seed: 4207, classic: true });
  const S = sim.state, A = S.layout.arena, P = S.player;
  S.phase = 'wave'; S.spawnQ = [{ t: 0, type: 'ute', door: 0 }];
  sim.step(1 / 60, blankCmd());
  const ute = S.enemies.find((e) => e.type === 'ute');
  if (!ute) fail('ute did not spawn');
  P.x = 0; P.z = 5; P.y = 0;
  let sawDog = false, sawDestroyed = false;
  for (let i = 0; i < 60 * 12; i++) {
    sim.step(1 / 60, blankCmd());
    for (const ev of sim.drainEvents()) {
      if (ev.type === 'dogDeploy') sawDog = true;
      if (ev.type === 'uteDestroyed') sawDestroyed = true;
    }
    if (!ute.dead) checkBounds('ute', ute.x, ute.z, ENEMIES.ute.radius, A);
    if (i === 300) ute.hp = 1; // let next damage or pit or direct hit destroy it
    if (i === 310 && !ute.dead) {
      // shoot a fizz bolt straight at the ute
      const dx = ute.x - P.x, dy = ute.y + 0.8 - (P.y + 1.4), dz = ute.z - P.z;
      const l = Math.hypot(dx, dy, dz) || 1;
      sim.step(1 / 60, { ...blankCmd(), fire: true, aimYaw: Math.atan2(-dx, -dz), rayO: { x: P.x, y: P.y + 1.4, z: P.z }, rayD: { x: dx / l, y: dy / l, z: dz / l } });
    }
  }
  if (!sawDog) fail('ute did not deploy Sheepdog Pip near Bazza');
  if (!sawDestroyed) fail('destroying ute did not emit uteDestroyed');
}

// 5. Ghost Chips acceptance test (non-boss ghost evaporation, boss 20 dmg, flyer dodge)
{
  const sim = createSim({ seed: 77, classic: true });
  const S = sim.state;
  S.phase = 'wave';
  S.spawnQ = [
    { t: 0, type: 'gull', door: 0 },
    { t: 0, type: 'magpie', door: 0 },
    { t: 0, type: 'magpie', door: 1 },
    { t: 0, type: 'magpie', door: 0 },
    { t: 0, type: 'magpie', door: 1 },
    { t: 0, type: 'magpie', door: 0 },
    { t: 0, type: 'magpie', door: 1 },
    { t: 0, type: 'boss', door: 0 },
  ];
  sim.step(1 / 60, blankCmd());
  const boss = S.enemies.find((e) => e.type === 'boss');
  if (!boss) fail('boss did not spawn for Ghost Chips test');
  const bossBefore = boss.hp;
  S.chipMeter = 40;
  let sawGhost = false, sawBossHit = false, sawDodge = false;
  sim.step(1 / 60, { ...blankCmd(), chips: true });
  for (let i = 0; i < 60 * 6; i++) {
    sim.step(1 / 60, blankCmd());
    for (const ev of sim.drainEvents()) {
      if (ev.type === 'chipHit' && ev.ghost) sawGhost = true;
      if (ev.type === 'chipHit' && ev.boss) sawBossHit = true;
      if (ev.type === 'chipDodge') sawDodge = true;
    }
  }
  if (!sawGhost) fail('Ghost Chips did not emit ghost chipHit for non-boss pest');
  if (!sawBossHit || boss.hp >= bossBefore || (bossBefore - boss.hp) % 20 !== 0) {
    fail(`Ghost Chips boss damage mismatch: before=${bossBefore}, after=${boss.hp}`);
  }
  if (!sawDodge) fail('Flying enemies (magpies) never dodged a Ghost Chip');
}

// 6. Level 2+ Red Ute frequency & Dairy Ram Raider unstick regression test
{
  let uteWaves = 0;
  for (let w = 0; w < 10; w++) {
    const d = waveDifficulty(2, w);
    const def = waveFor(d, () => 0.4, w === 5 || w === 9, 2, w);
    if (def.groups.some((g) => g[0] === 'ute')) uteWaves++;
  }
  if (uteWaves < 3) fail(`Expected >=3 Red Ute waves on Level 2, got ${uteWaves}`);

  for (const seed of [4207, 1337, 9001]) {
    const sim = createSim({ seed, gen: true });
    const S = sim.state, A = S.layout.arena;
    S.phase = 'wave';
    S.spawnQ = [{ t: 0, type: 'raider', door: 0 }, { t: 0.2, type: 'raider', door: 1 }];
    sim.step(1 / 60, blankCmd());
    sim.step(0.25, blankCmd());
    const raiders = S.enemies.filter((e) => e.type === 'raider');
    if (raiders.length < 2) fail('raiders did not spawn');
    let maxStuck = 0;
    for (let i = 0; i < 60 * 14; i++) {
      sim.step(1 / 60, blankCmd());
      for (const r of raiders) {
        if (!r.dead) {
          checkBounds('raider', r.x, r.z, ENEMIES.raider.radius, A);
          if (r.stuckT > maxStuck) maxStuck = r.stuckT;
        }
      }
      if (raiders.every((r) => r.dead || r.stealing > 0)) break;
    }
    if (maxStuck > 2.6) fail(`raider stuckT reached ${maxStuck.toFixed(2)}s on seed ${seed}`);
  }
}

console.log('stucktest: ALL CHECKS PASSED');
