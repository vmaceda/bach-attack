// node tools/metrics.mjs [--json] — computes C1–C4 structural, route, and balance metrics across Levels 1–8.
import { createSim, blankCmd } from '../src/sim/index.js';
import { generateLevel } from '../src/sim/levelgen.js';
import { TRAPS, ENEMIES, ECONOMY } from '../src/contracts.js';
import { runSimBot } from './botlib.mjs';

const asJson = process.argv.includes('--json');

function routeLength(pts) {
  let d = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    d += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
  }
  return d;
}

// Level 1-8 structural metrics
const levels = [];
for (let lvl = 1; lvl <= 8; lvl++) {
  const sim = createSim({ seed: 4207 });
  const L = lvl === 1 ? sim.state.layout : generateLevel(lvl, 4207 + lvl * 97);
  const w = L.arena.x1 - L.arena.x0;
  const d = L.arena.z1 - L.arena.z0;
  const rLens = (L.routes || []).map((r) => routeLength(r.pts));
  const meanRoute = rLens.length ? rLens.reduce((a, b) => a + b, 0) / rLens.length : 0;
  const minDoorDist = Math.min(...L.doors.map((dr) => Math.hypot(dr.x - L.playerSpawn.x, dr.z - L.playerSpawn.z)));
  levels.push({
    level: lvl,
    name: L.name,
    widthM: +w.toFixed(1),
    depthM: +d.toFixed(1),
    doors: L.doors.length,
    meanRouteM: +meanRoute.toFixed(1),
    spawnToNearestDoorM: +minDoorDist.toFixed(1),
    buildTimerS: lvl === 1 ? ECONOMY.firstBuild : ECONOMY.levelBuild,
  });
}

// L1 idle time-to-first-pest (after Wave 1 starts and including passive build wait)
let l1FirstSightAfterWave = 0, l1BuildWait = 0;
{
  const sim = createSim({ seed: 4207 });
  const S = sim.state, P = S.player;
  let t = 0, waveStartedAt = null;
  while (t < 240) {
    sim.step(1 / 30, blankCmd());
    t += 1 / 30;
    if (S.phase === 'wave' && waveStartedAt === null) waveStartedAt = t;
    if (waveStartedAt !== null && S.enemies.some((e) => !e.dead && Math.hypot(e.x - P.x, e.z - P.z) < 35)) {
      l1FirstSightAfterWave = +(t - waveStartedAt).toFixed(1);
      l1BuildWait = +waveStartedAt.toFixed(1);
      break;
    }
  }
}

// One-plan test: fixed starter floor plan ('wet', 'sizzle') vs full adaptive build across Levels 1–6
const fixedPlanClears = [];
for (const seed of [4207, 5113]) {
  const res = runSimBot({ seed, maxLevels: 6, maxSec: 1800, onlyTrapIds: ['wet', 'sizzle'], shooter: false });
  fixedPlanClears.push({ seed, levelsCleared: res.levelsCleared, lostAtLevel: res.level, lostAtWave: res.wave + 1 });
}

// Reference first 2 minutes kills/yeets/combos
const twoMin = runSimBot({ seed: 4207, maxLevels: 1, maxSec: 120 });

const out = {
  levels,
  l1IdleBuildWaitS: l1BuildWait,
  l1TimeToFirstPestAfterWaveS: l1FirstSightAfterWave,
  l1TotalPassiveWaitS: +(l1BuildWait + l1FirstSightAfterWave).toFixed(1),
  twoMinRef: { kills: twoMin.kills, yeets: twoMin.yeets, combos: twoMin.combos, firstContactT: +twoMin.firstContactT.toFixed(1) },
  onePlanTest: {
    fixedPlanMaxCleared: Math.max(...fixedPlanClears.map((r) => r.levelsCleared)),
    runs: fixedPlanClears,
  },
  trapCount: TRAPS.length,
  enemyCount: Object.keys(ENEMIES).length,
};

if (asJson) {
  console.log(JSON.stringify(out, null, 2));
} else {
  console.table(levels);
  console.log(`L1 passive wait: ${out.l1TotalPassiveWaitS}s (build=${l1BuildWait}s + walk=${l1FirstSightAfterWave}s), L1 spawn-to-door=${levels[0].spawnToNearestDoorM}m`);
  console.log(`2-min ref bot: kills=${out.twoMinRef.kills}, yeets=${out.twoMinRef.yeets}, combos=${out.twoMinRef.combos}`);
  console.log(`One-plan test max cleared levels (fixed wet+sizzle, no shoot): ${out.onePlanTest.fixedPlanMaxCleared}`);
}
