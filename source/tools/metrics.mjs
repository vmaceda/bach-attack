// node tools/metrics.mjs [--json] — computes C1–C5 structural, balance, NZ-humour, and control metrics across Levels 1–8.
import fs from 'node:fs';
import path from 'node:path';
import { createSim, blankCmd } from '../src/sim/index.js';
import { generateLevel } from '../src/sim/levelgen.js';
import { TRAPS, ENEMIES, ECONOMY, LEVEL_BLUEPRINTS, wavesInLevel } from '../src/contracts.js';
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
  const bp = LEVEL_BLUEPRINTS[lvl - 1];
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
    waves: wavesInLevel(lvl, 'campaign'),
    meanRouteM: +meanRoute.toFixed(1),
    spawnToNearestDoorM: +minDoorDist.toFixed(1),
    buildTimerS: lvl === 1 ? ECONOMY.firstBuild : (bp?.buildTimer ?? ECONOMY.levelBuild),
    rule: bp?.rule || 'none',
    featured: (bp?.featured || []).join(','),
  });
}

// L1 idle time-to-first-pest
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

// One-plan test across Levels 1–6: fixed starter traps (wet+sizzle) vs adaptive full kit
const fixedPlanClears = [];
for (const seed of [4344, 4481]) {
  const res = runSimBot({ seed, maxLevels: 6, maxSec: 600, onlyTrapIds: ['wet', 'sizzle'], shooter: true });
  fixedPlanClears.push({ seed, levelsCleared: res.levelsCleared, lostAtLevel: res.level, lostAtWave: res.wave + 1 });
}

// First 2 minutes mean across 5 seeds so yeets/combos/kills are accurately sampled
const twoMinRuns = [4207, 4344, 4481, 4618, 4892].map((seed) => runSimBot({ seed, maxLevels: 1, maxSec: 120 }));
const meanOf = (fn) => +(twoMinRuns.reduce((a, r) => a + fn(r), 0) / twoMinRuns.length).toFixed(1);

// Count distinct NZ terms in player-facing source files (for C3 cadence check)
const srcBundle = ['src/contracts.js', 'src/hud.js', 'src/commentator.js', 'src/render/view.js', 'template.html']
  .map((f) => fs.readFileSync(path.resolve(f), 'utf8')).join('\n').toLowerCase();
const NZ_TERMS = ['bach', 'crib', 'jandal', 'chilly bin', 'gumboot', 'no. 8 wire', 'dairy', 'pūkeko', 'wētā', 'kea', 'laser kiwi', 'pōhutukawa', 'chur', 'sweet as', 'tu meke', 'yeah, nah', 'yeast spread', 'smoko', 'arvo', 'ute', 'ghost chip', 'tinnies', 'mince', 'sausage sizzle', 'pavlova', 'hokey pokey', 'togs', 'wop-wops', 'tiki tour', 'tomato sauce', 'sandflies', 'el in pea', 'mitartin', 'raglan', 'piha', 'taupō', 'kaikōura'];
const foundNzTerms = NZ_TERMS.filter((t) => srcBundle.includes(t));

const bindingsTable = [
  { control: 'Move', binding: 'WASD', normMatch: true },
  { control: 'Jump / Dash', binding: 'Space / Shift', normMatch: true },
  { control: 'Mouse Look / Invert-Y', binding: 'Pointer Lock (Invert-Y default OFF)', normMatch: true },
  { control: 'Swap Weapon', binding: 'Q / Wheel', normMatch: true },
  { control: 'Trap Slots', binding: '1-9, 0, -', normMatch: true },
  { control: 'Pause', binding: 'Esc / P', normMatch: true },
  { control: 'Destructive Confirm', binding: 'Backspace asks confirm', normMatch: true },
];

const out = {
  levels,
  l1IdleBuildWaitS: l1BuildWait,
  l1TimeToFirstPestAfterWaveS: l1FirstSightAfterWave,
  l1TotalPassiveWaitS: +(l1BuildWait + l1FirstSightAfterWave).toFixed(1),
  twoMinRef: {
    kills: meanOf((r) => r.kills),
    yeets: meanOf((r) => r.yeets),
    combos: meanOf((r) => r.combos),
    firstContactT: meanOf((r) => r.firstContactT),
  },
  onePlanTest: {
    fixedPlanMaxCleared: Math.max(...fixedPlanClears.map((r) => r.levelsCleared)),
    runs: fixedPlanClears,
  },
  nzReferences: { distinctTerms: foundNzTerms.length, per20sTargetIn5Min: +(foundNzTerms.length / 15).toFixed(2), sample: foundNzTerms },
  bindingsTable,
  trapCount: TRAPS.length,
  enemyCount: Object.keys(ENEMIES).length,
};

if (asJson) {
  console.log(JSON.stringify(out, null, 2));
} else {
  console.table(levels);
  console.log(`L1 passive wait: ${out.l1TotalPassiveWaitS}s (build=${l1BuildWait}s + walk=${l1FirstSightAfterWave}s), L1 spawn-to-door=${levels[0].spawnToNearestDoorM}m`);
  console.log(`2-min ref mean: kills=${out.twoMinRef.kills}, yeets=${out.twoMinRef.yeets}, combos=${out.twoMinRef.combos}`);
  console.log(`One-plan test max cleared levels (fixed wet+sizzle): ${out.onePlanTest.fixedPlanMaxCleared}`);
  console.log(`Distinct NZ terms: ${foundNzTerms.length}`);
}
