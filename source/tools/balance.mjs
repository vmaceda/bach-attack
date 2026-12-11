// node tools/balance.mjs [seed] [--shoot] — passive-player balance run using dynamic map placements.
import { createSim, blankCmd } from '../src/sim/index.js';
import { discoverPlacements } from './botlib.mjs';

const sim = createSim({ seed: +(process.argv[2] || 4207) }), S = sim.state;
const shooter = process.argv.includes('--shoot');
let order = discoverPlacements(sim);
let next = 0, lastLevel = S.level;
const cmd = blankCmd();

function aim() {
  const P = S.player;
  let best = null, bd = 40;
  for (const e of S.enemies) {
    const d = Math.hypot(e.x - P.x, e.z - P.z);
    if (d < bd) { bd = d; best = e; }
  }
  cmd.fire = false;
  if (!best || !shooter) return;
  const o = { x: P.x, y: P.y + 1.6, z: P.z };
  const t = { x: best.x + (Math.random() - 0.5) * 0.8, y: best.y + 0.6 + Math.random() * 0.4, z: best.z + (Math.random() - 0.5) * 0.8 };
  const l = Math.hypot(t.x - o.x, t.y - o.y, t.z - o.z) || 1;
  cmd.rayO = o; cmd.rayD = { x: (t.x - o.x) / l, y: (t.y - o.y) / l, z: (t.z - o.z) / l };
  cmd.aimYaw = Math.atan2(-(t.x - o.x), -(t.z - o.z));
  cmd.fire = true;
}

while (S.phase !== 'won' && S.phase !== 'lost' && S.t < 900) {
  if (S.level !== lastLevel) {
    lastLevel = S.level;
    order = discoverPlacements(sim);
    next = 0;
  }
  if (S.boonOffer) sim.chooseBoon(0);
  if (S.phase === 'build') {
    let tries = 0;
    while (next < order.length && tries < 24) {
      tries++;
      const c = order[next], q = sim.queryPlacement(c.o, c.d, c.ti, c.rot);
      if (!q.ok) {
        if (q.poor) break;
        next++;
        continue;
      }
      sim.step(1 / 60, { ...blankCmd(), build: true, place: true, trap: c.ti, rayO: c.o, rayD: c.d, rot: c.rot });
      next++;
    }
    cmd.startWave = true;
  } else {
    cmd.startWave = false;
  }
  aim();
  sim.step(1 / 60, cmd);
  for (const e of sim.drainEvents()) {
    if (e.type === 'waveClear' || e.type === 'lost' || e.type === 'won' || e.type === 'levelClear') {
      console.log(`${e.type.padEnd(10)} level=${S.level} wave=${(e.wave ?? S.wave) + 1} fridge=${S.fridge} money=${S.money} traps=${S.traps.length} kills=${S.stats.kills} yeets=${S.stats.yeets} combos=${S.stats.combos}`);
    }
  }
}
