// Shared headless bot helpers for balance.mjs, playtest.mjs, and metrics.mjs.
import { createSim, blankCmd } from '../src/sim/index.js';
import { TRAPS, CHIPS } from '../src/contracts.js';

const FLOOR_PREF = ['wet', 'marmite', 'sizzle', 'zapper', 'catapult', 'stomper'];
const WALL_PREF = ['jandal', 'barricade'];
const CEIL_PREF = ['gate', 'hoist', 'laserkiwi'];

/**
 * Discovers valid trap placement candidates along the current layout's lanes, decks, and roofs.
 * @param {ReturnType<typeof createSim>} sim
 * @param {Set<string>|null} onlyIds
 */
export function discoverPlacements(sim, onlyIds = null) {
  const S = sim.state, L = S.layout;
  const idx = (id) => TRAPS.findIndex((t) => t.id === id);
  const cand = [];
  const seen = new Set();
  const tryPush = (id, o, d, rot = 0, pri = 0) => {
    if (onlyIds && !onlyIds.has(id)) return;
    const ti = idx(id);
    if (ti < 0) return;
    const tr = TRAPS[ti];
    if (S.mode === 'campaign' && tr.unlockLevel && S.level < tr.unlockLevel) return;
    const q = sim.queryPlacement(o, d, ti, rot);
    if (!q.ok && !q.poor) return; // ignore slots rejected for geometry/unlock; keep valid spots even if currently unaffordable
    let bestRot = rot;
    if (id === 'wet' && L.pits && L.pits.length) {
      let bestP = L.pits[0], bp = 1e9;
      for (const p of L.pits) {
        const px = (p.x0 + p.x1) * 0.5, pz = (p.z0 + p.z1) * 0.5;
        const dd = Math.hypot(px - q.x, pz - q.z);
        if (dd < bp) { bp = dd; bestP = p; }
      }
      const px = (bestP.x0 + bestP.x1) * 0.5;
      bestRot = px >= q.x ? 0 : 2;
    }
    const k = `${id}:${q.key || `${Math.round(o.x)},${Math.round(o.z)}`}`;
    if (seen.has(k)) return;
    seen.add(k);
    cand.push({ id, ti, o, d, rot: bestRot, pri });
  };

  // Sample route waypoints and segments
  const pts = [];
  for (const r of (L.routes || [])) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.max(1, Math.floor(len / 2.5));
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        pts.push({ x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u });
      }
    }
  }
  for (const d of L.boxes.filter((b) => b.kind === 'deck')) {
    const cx = (d.min[0] + d.max[0]) * 0.5;
    for (let z = d.min[2] + 1; z <= d.max[2] - 1; z += 2.5) pts.push({ x: cx, z });
  }

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const pri = Math.round(p.z);
    for (const ox of [0, -2, 2]) {
      const px = p.x + ox;
      const edgePenalty = ox === 0 ? 0 : -10;
      const fPick = FLOOR_PREF[(i + Math.abs(ox)) % FLOOR_PREF.length];
      tryPush(fPick, { x: px, y: 2.2, z: p.z }, { x: 0, y: -1, z: 0 }, 0, pri + 4 + edgePenalty);
      for (const id of FLOOR_PREF) tryPush(id, { x: px, y: 2.2, z: p.z }, { x: 0, y: -1, z: 0 }, 0, pri + edgePenalty);
    }
    for (const id of WALL_PREF) {
      if (id === 'barricade') {
        tryPush(id, { x: p.x, y: 2.2, z: p.z }, { x: 0, y: -1, z: 0 }, 0, pri + 2);
      } else {
        for (const dx of [-1, 1]) tryPush(id, { x: p.x, y: 1.5, z: p.z }, { x: dx, y: 0, z: 0 }, 0, pri + 2);
        for (const dz of [-1, 1]) tryPush(id, { x: p.x, y: 1.5, z: p.z }, { x: 0, y: 0, z: dz }, 0, pri + 2);
      }
    }
  }

  for (const r of L.boxes.filter((b) => b.kind === 'roof')) {
    const cx = (r.min[0] + r.max[0]) * 0.5;
    for (let z = r.min[2] + 1; z <= r.max[2] - 1; z += 2.5) {
      for (const id of CEIL_PREF) tryPush(id, { x: cx, y: Math.max(0.4, r.min[1] - 1.2), z }, { x: 0, y: 1, z: 0 }, 0, Math.round(z) + 12);
    }
  }

  // Spread traps along the path prioritizing high-synergy mid/late spots
  cand.sort((a, b) => b.pri - a.pri);
  return cand;
}

/**
 * Runs a single headless bot playtest simulation.
 */
export function runSimBot({
  seed = 4207,
  classic = false,
  mode = 'campaign',
  targetLevel = 1,
  maxLevels = 1,
  maxSec = 420,
  idle = false,
  firstTimer = false,
  shooter = true,
  onlyTrapIds = null,
  deterministic = true,
} = {}) {
  const sim = createSim({ seed, classic, mode });
  const S = sim.state;
  const cmd = blankCmd();
  const h = 1 / 20;
  let candidates = discoverPlacements(sim, onlyTrapIds ? new Set(onlyTrapIds) : null);
  let candIdx = 0;
  let simT = 0;
  let waveStartT = 0;
  let firstContactT = null;
  let firstWaveStartT = null;
  let trapsPlaced = 0;
  let curFridge = S.fridge;
  const beersLostByWave = [];
  const waveDurations = [];
  let levelsCleared = 0;
  let softLock = false;
  let sawNaN = false;
  let wonPath = false, lostPath = false;

  let clearShot = true, losCd = 0;
  const pickAimAndMove = () => {
    const P = S.player;
    cmd.fire = false;
    cmd.altFire = false;
    cmd.swap = false;
    cmd.mx = 0; cmd.mz = 0; cmd.strafe = 0;
    losCd -= h;
    if (idle || P.dead) return;
    let best = null, bd = firstTimer ? 28 : 54, bestGoalDist = 1e9, cluster = 0;
    for (const e of S.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.x - P.x, e.z - P.z);
      const gd = Math.hypot(e.x - S.layout.goal.x, e.z - S.layout.goal.z);
      if (d < bd && gd < bestGoalDist) { bd = d; bestGoalDist = gd; best = e; }
    }
    if (!best) {
      const waitZ = Math.max(S.layout.arena.z0 + 16, S.layout.goal.z - 8);
      if (S.enemies.length === 0 && Math.abs(P.z - waitZ) > 2) {
        const dx = S.layout.goal.x - P.x, dz = waitZ - P.z;
        const l = Math.hypot(dx, dz) || 1;
        cmd.aimYaw = 0;
        cmd.mz = -(dz / l); cmd.strafe = dx / l;
      }
      return;
    }
    for (const e of S.enemies) {
      if (!e.dead && Math.hypot(e.x - best.x, e.z - best.z) < 3.4) cluster++;
    }
    if (!firstTimer && ((cluster >= 3 && P.weapon === 'fizz') || (cluster < 2 && P.weapon === 'pie'))) {
      cmd.swap = true;
    }
    const jitter = firstTimer ? 0.45 : 0.05;
    const jx = deterministic ? Math.sin(simT * 7.3) * jitter : (Math.random() - 0.5) * jitter;
    const jz = deterministic ? Math.cos(simT * 5.7) * jitter : (Math.random() - 0.5) * jitter;
    const o = { x: P.x, y: P.y + 1.5, z: P.z };
    const t = { x: best.x + best.vx * 0.18 + jx, y: best.y + 0.75, z: best.z + best.vz * 0.18 + jz };
    const l = Math.hypot(t.x - o.x, t.y - o.y, t.z - o.z) || 1;
    cmd.rayO = o;
    cmd.rayD = { x: (t.x - o.x) / l, y: (t.y - o.y) / l, z: (t.z - o.z) / l };
    cmd.aimYaw = Math.atan2(-(t.x - o.x), -(t.z - o.z));
    if (losCd <= 0) {
      losCd = 0.15;
      const rc = shooter ? sim.raycastAll(o, cmd.rayD, 60) : null;
      clearShot = shooter && (!rc?.box || !!rc.enemy);
    }
    if (clearShot || bd < 12) {
      cmd.fire = true;
      if (!firstTimer && S.player.shakeT <= 0 && bd < 12 && S.player.fizz >= 35) cmd.altFire = true;
    }
    if (!firstTimer) {
      // Hold safe south yard intercept point ahead of goal, without stepping into pits
      const homeX = S.layout.goal.x, homeZ = S.layout.goal.z - 2.8;
      const dx = homeX - P.x, dz = homeZ - P.z;
      if (Math.hypot(dx, dz) > 2.0) {
        const fwdX = -Math.sin(cmd.aimYaw), fwdZ = -Math.cos(cmd.aimYaw);
        const rightX = -fwdZ, rightZ = fwdX;
        const l = Math.hypot(dx, dz) || 1;
        cmd.mz = (dx * fwdX + dz * fwdZ) / l;
        cmd.strafe = (dx * rightX + dz * rightZ) / l;
      } else if (!clearShot) {
        cmd.strafe = Math.sin(simT * 2.5) > 0 ? 0.5 : -0.5;
      }
    }
  };

  const tryPlaceOne = (budgetLimit = 999999) => {
    for (let i = 0; i < candidates.length && S.money > 80; i++) {
      const c = candidates[i];
      if (!c || TRAPS[c.ti].cost > budgetLimit) continue;
      if (c.id === 'barricade' && S.barricadesCount >= 2) continue;
      const q = sim.queryPlacement(c.o, c.d, c.ti, c.rot);
      if (q.ok) {
        sim.step(1 / 60, { ...blankCmd(), build: true, place: true, trap: c.ti, rayO: c.o, rayD: c.d, rot: c.rot });
        trapsPlaced++;
        return true;
      }
    }
    return false;
  };

  while (simT < maxSec && S.phase !== 'lost' && S.phase !== 'won') {
    if (S.boonOffer) {
      const ri = S.fridge < 20 ? S.boonOffer.indexOf('restock') : -1;
      sim.chooseBoon(ri >= 0 ? ri : 0);
    }

    if (S.phase === 'build' && !idle) {
      if (firstTimer) {
        if (S.wave === 0 && trapsPlaced < 1) tryPlaceOne();
        if (trapsPlaced >= 1) cmd.startWave = true;
      } else {
        let placedThisBuild = 0;
        const maxPlace = (S.wave === 0 && S.level > 1) ? 24 : 10;
        while (placedThisBuild < maxPlace && tryPlaceOne()) placedThisBuild++;
        // Upgrade existing traps if we still have surplus shrapnel
        if (S.money > 350 && S.traps.length) {
          for (const tr of S.traps) {
            if (tr.tier < 3 && S.money > 250) sim.upgradeTrap(tr.id);
          }
        }
        cmd.startWave = true;
      }
    } else {
      cmd.startWave = false;
    }

    cmd.chips = !idle && !firstTimer && S.chipMeter >= CHIPS.need && S.enemies.length >= 4;
    pickAimAndMove();
    sim.step(h, cmd);
    simT += h;

    if (S.phase === 'wave' && firstWaveStartT === null) {
      firstWaveStartT = simT;
      waveStartT = simT;
    }
    if (firstContactT === null && S.phase === 'wave') {
      const P = S.player;
      if (S.enemies.some((e) => !e.dead && Math.hypot(e.x - P.x, e.z - P.z) < 28)) {
        firstContactT = simT;
      }
    }

    for (const ev of sim.drainEvents()) {
      if (ev.type === 'waveStart') waveStartT = simT;
      if (ev.type === 'waveClear') {
        beersLostByWave.push(curFridge - S.fridge);
        curFridge = S.fridge;
        waveDurations.push(+(simT - waveStartT).toFixed(2));
        if (simT - waveStartT > 320) softLock = true;
      }
      if (ev.type === 'levelClear') {
        levelsCleared++;
        wonPath = true;
        if (levelsCleared >= maxLevels) {
          // Record last wave before breaking
          return {
            outcome: 'cleared',
            level: S.level,
            wave: S.wave,
            levelsCleared,
            fridge: S.fridge,
            money: S.money,
            kills: S.stats.kills,
            yeets: S.stats.yeets,
            combos: S.stats.combos,
            trapsPlaced,
            firstWaveStartT: firstWaveStartT ?? simT,
            firstContactT: firstContactT ?? simT,
            beersLostByWave,
            waveDurations,
            softLock,
            sawNaN,
            wonPath,
            lostPath,
          };
        }
        sim.nextLevel();
        candidates = discoverPlacements(sim, onlyTrapIds ? new Set(onlyTrapIds) : null);
        candIdx = 0;
        curFridge = S.fridge;
      }
      if (ev.type === 'lost') lostPath = true;
    }

    for (const e of S.enemies) {
      if (!Number.isFinite(e.x + e.y + e.z)) sawNaN = true;
    }
    if (!Number.isFinite(S.player.x + S.player.y + S.player.z)) sawNaN = true;
    if (S.phase === 'levelClear' && S.levelT <= 0.1) {
      // handled by levelClear event or sim auto nextLevel
    }
    // Check if nextLevel happened automatically
    if (S.level > targetLevel + levelsCleared && levelsCleared === 0) {
      candidates = discoverPlacements(sim, onlyTrapIds ? new Set(onlyTrapIds) : null);
    }
  }

  if (S.phase === 'lost') lostPath = true;
  if (S.phase === 'won') wonPath = true;

  return {
    outcome: S.phase === 'lost' ? 'lost' : S.phase === 'won' ? 'won' : 'timeout',
    level: S.level,
    wave: S.wave,
    levelsCleared,
    fridge: S.fridge,
    money: S.money,
    kills: S.stats.kills,
    yeets: S.stats.yeets,
    combos: S.stats.combos,
    trapsPlaced,
    firstWaveStartT: firstWaveStartT ?? simT,
    firstContactT: firstContactT ?? simT,
    beersLostByWave,
    waveDurations,
    softLock,
    sawNaN,
    wonPath,
    lostPath,
    left: S.enemies.slice(0, 5).map((e) => ({ t: e.type, x: +e.x.toFixed(1), y: +e.y.toFixed(1), z: +e.z.toFixed(1), hp: +e.hp.toFixed(1), wp: e.wp, stuck: +e.stuckT.toFixed(1) })),
  };
}
