// node tools/evidence.mjs [iter-N] [--perfSec 120] — generates full evidence pack into docs/iteration/evidence/iter-N/
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as contracts from '../src/contracts.js';
const { ENEMIES, TRAPS, BOONS, WORKBENCH_PERKS, WAVE_MUTATORS, CHIPS, CALLOUTS } = contracts;

const args = process.argv.slice(2);
const iterName = args.find((a) => !a.startsWith('--')) || 'iter-0';
const pIdx = args.indexOf('--perfSec');
const perfSec = pIdx >= 0 ? args[pIdx + 1] : '20';

const root = path.resolve('..');
const evDir = path.join(root, 'docs', 'iteration', 'evidence', iterName);
const shotsDir = path.join(evDir, 'shots');
fs.mkdirSync(shotsDir, { recursive: true });

function captureRun(name, toolArgs) {
  const t0 = Date.now();
  try {
    const out = execFileSync(process.execPath, toolArgs, {
      encoding: 'utf8',
      env: { ...process.env, CHROME_PATH: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' },
    });
    return { name, ok: true, ms: Date.now() - t0, stdout: out.trim() };
  } catch (err) {
    return { name, ok: false, ms: Date.now() - t0, stdout: (err.stdout || '').trim(), stderr: (err.stderr || err.message || '').trim() };
  }
}

const gBuild = captureRun('G1 Build', ['build.mjs']);
const gSmoke = captureRun('G2 Smoke', ['tools/smoke.mjs']);
const gSoak = captureRun('G3 Soak', ['tools/soak.mjs']);
const gStuck = captureRun('G3 Stucktest', ['tools/stucktest.mjs']);
const gLevels = captureRun('G3 Levels', ['tools/levels.mjs', '40']);
const gPlay = captureRun('G4 Playtest', ['tools/playtest.mjs', ...(iterName === 'iter-1' ? ['--l1'] : []), '--json']);
const gMetrics = captureRun('Metrics', ['tools/metrics.mjs', '--json']);
const gCapture = captureRun('G5 Capture & Perf', ['tools/capture.mjs', shotsDir, '--perfSec', perfSec]);

fs.writeFileSync(path.join(evDir, 'gates.json'), JSON.stringify([gBuild, gSmoke, gSoak, gStuck, gLevels, gPlay, gCapture].map(({ name, ok, ms, stderr }) => ({ name, ok, ms, stderr })), null, 2));
if (gMetrics.stdout) fs.writeFileSync(path.join(evDir, 'metrics.json'), gMetrics.stdout);
if (gPlay.stdout) fs.writeFileSync(path.join(evDir, 'playtest.log'), gPlay.stdout);

// Extract player-facing strings snapshot for blind C3 review
const strings = [];
for (const t of TRAPS) strings.push(`[TRAP] ${t.name}: ${t.blurb}`);
for (const e of Object.values(ENEMIES)) strings.push(`[PEST] ${e.name}`);
for (const b of BOONS) strings.push(`[BOON] ${b.name}: ${b.desc}`);
for (const p of WORKBENCH_PERKS) strings.push(`[PERK] ${p.name}: ${p.desc}`);
for (const m of WAVE_MUTATORS) strings.push(`[MUTATOR] ${m.name}: ${m.desc}`);
for (const c of CALLOUTS.flat()) strings.push(`[CALLOUT] ${c}`);
if (Array.isArray(contracts.LEVEL_BLUEPRINTS)) {
  for (const lb of contracts.LEVEL_BLUEPRINTS) strings.push(`[LEVEL] ${lb.name}: ${lb.intro || ''}`);
}
for (const file of ['src/hud.js', 'src/commentator.js', 'src/render/view.js', 'template.html']) {
  const p = path.resolve(file);
  if (fs.existsSync(p)) {
    const txt = fs.readFileSync(p, 'utf8');
    const matches = txt.match(/(?:hud\.(?:banner|toast|callout|speech|floater)|bazzaSay|set\('[a-zA-Z]+',)\s*[^;]{3,160}/g) || [];
    for (const m of matches.slice(0, 60)) strings.push(`[${file}] ${m.replace(/\s+/g, ' ')}`);
  }
}
fs.writeFileSync(path.join(evDir, 'strings.txt'), strings.join('\n'));
console.log(`Evidence written to ${evDir}`);
