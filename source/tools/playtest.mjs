// node tools/playtest.mjs [--strict] [--json] [--seeds 20] — automated reference, first-timer, and idle bot suite.
import { createSim } from '../src/sim/index.js';
import { runSimBot } from './botlib.mjs';

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const asJson = args.includes('--json');
const l1Only = args.includes('--l1');
const seedsIdx = args.indexOf('--seeds');
const SEEDS = seedsIdx >= 0 ? Math.max(1, +args[seedsIdx + 1]) : 20;

const seeds = Array.from({ length: SEEDS }, (_, i) => 4207 + i * 137);

// 1. Reference bot across up to 5 levels (or Level 1 when --l1) on N seeds
let l1Clears = 0, l3Clears = 0, l5Clears = 0, anyNaN = false, anySoftLock = false;
const refRuns = [];
for (const seed of seeds) {
  const res = runSimBot({ seed, maxLevels: l1Only ? 1 : 5, maxSec: l1Only ? 300 : 1800 });
  if (res.levelsCleared >= 1) l1Clears++;
  if (res.levelsCleared >= 3) l3Clears++;
  if (res.levelsCleared >= 5) l5Clears++;
  if (res.sawNaN) anyNaN = true;
  if (res.softLock) anySoftLock = true;
  refRuns.push({
    seed,
    levelsCleared: res.levelsCleared,
    outcome: res.outcome,
    wave: res.wave + 1,
    kills: res.kills,
    yeets: res.yeets,
    combos: res.combos,
    trapsPlaced: res.trapsPlaced,
    firstContactT: +res.firstContactT.toFixed(1),
    beersLostByWave: res.beersLostByWave,
  });
}

// 2. First-timer bot (places 1 trap on wave 1, imperfect aim, survives wave 1)
const firstTimerRes = runSimBot({ seed: 4207, maxLevels: 1, maxSec: 180, firstTimer: true });
const firstTimerSurvivedW1 = firstTimerRes.wave >= 1 || firstTimerRes.levelsCleared >= 1 || firstTimerRes.kills >= 5;

// 3. Idle player (must lose L1 by wave 3, i.e. wave <= 2 in 0-based index)
const idleRes = runSimBot({ seed: 4207, maxLevels: 1, maxSec: 300, idle: true });
const idleLostByW3 = idleRes.outcome === 'lost' && idleRes.level === 1 && idleRes.wave <= 2;

// 4. Win / Lose / Restart lifecycle check
const lifeSim = createSim({ seed: 999 });
lifeSim.state.fridge = 0;
lifeSim.step(1 / 60, { mx: 0, mz: 0, strafe: 0, jump: false, dash: false, fire: false, altFire: false, swap: false, build: false, place: false, sell: false, upgrade: false, trap: 0, rot: 0, startWave: false, aimYaw: 0, rayO: { x: 0, y: 1, z: 0 }, rayD: { x: 0, y: 0, z: -1 } });
const lostOk = lifeSim.state.phase === 'lost';
lifeSim.reset();
const restartOk = lifeSim.state.phase === 'build' && lifeSim.state.fridge > 0 && lifeSim.state.level === 1;

const summary = {
  seeds: SEEDS,
  l1ClearRate: +(l1Clears / SEEDS).toFixed(2),
  l3ClearRate: +(l3Clears / SEEDS).toFixed(2),
  l5ClearRate: +(l5Clears / SEEDS).toFixed(2),
  firstTimerSurvivedW1,
  firstTimerTraps: firstTimerRes.trapsPlaced,
  idleOutcome: `${idleRes.outcome} L${idleRes.level} W${idleRes.wave + 1}`,
  idleLostByW3,
  lostOk,
  restartOk,
  anyNaN,
  anySoftLock,
  meanFirstContactT: +(refRuns.reduce((s, r) => s + r.firstContactT, 0) / SEEDS).toFixed(1),
  sampleRuns: refRuns.slice(0, 6),
};

if (asJson) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.log(`playtest (${SEEDS} seeds): L1=${Math.round(summary.l1ClearRate * 100)}% L3=${Math.round(summary.l3ClearRate * 100)}% L5=${Math.round(summary.l5ClearRate * 100)}% | firstTimerW1=${firstTimerSurvivedW1} | idleLostByW3=${idleLostByW3} (${summary.idleOutcome}) | resetOk=${lostOk && restartOk} | softLock=${anySoftLock} | NaN=${anyNaN}`);
}

const gatePass = !anyNaN && !anySoftLock && l1Clears >= Math.ceil(SEEDS * 0.9) && idleLostByW3 && lostOk && restartOk;
if (strict && !gatePass) {
  console.error('PLAYTEST GATE FAILED:', JSON.stringify(summary));
  process.exit(1);
}
