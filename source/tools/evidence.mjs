// node tools/evidence.mjs [iter-N] [--perfSec 120] — generates full evidence pack into docs/iteration/evidence/iter-N/
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as contracts from '../src/contracts.js';
import { CLIPS } from '../src/commentator.js';

const { ENEMIES, TRAPS, BOONS, WORKBENCH_PERKS, WAVE_MUTATORS, CALLOUTS, LEVEL_BLUEPRINTS } = contracts;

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
if (gBuild.ok && fs.existsSync('dist/index.html')) fs.copyFileSync('dist/index.html', path.join(root, 'index.html'));
const gSmoke = captureRun('G2 Smoke', ['tools/smoke.mjs']);
const gSoak = captureRun('G3 Soak', ['tools/soak.mjs']);
const gStuck = captureRun('G3 Stucktest', ['tools/stucktest.mjs']);
const gLevels = captureRun('G3 Levels', ['tools/levels.mjs', '40']);
const gPlay = captureRun('G4 Playtest', ['tools/playtest.mjs', ...(iterName === 'iter-1' ? ['--l1'] : []), '--json']);
const gMetrics = captureRun('Metrics', ['tools/metrics.mjs', '--json']);
const gCapture = captureRun('G5 Capture & Perf', ['tools/capture.mjs', shotsDir, '--perfSec', perfSec]);

// Explicitly verify G6 Method & G7 Docs
const simFiles = fs.readdirSync('src/sim').filter((f) => f.endsWith('.js'));
const simBad = simFiles.filter((f) => /\b(three|document|window)\b/i.test(fs.readFileSync(path.join('src/sim', f), 'utf8').replace(/\/\/.*/g, '')));
const htmlSize = fs.existsSync('dist/index.html') ? fs.statSync('dist/index.html').size : 9e9;
const gMethod = { name: 'G6 Method', ok: simBad.length === 0 && htmlSize < 2 * 1024 * 1024, ms: 5, stderr: simBad.length ? `sim imports forbidden globals: ${simBad.join(',')}` : '' };

const readmeTxt = fs.existsSync(path.join(root, 'README.md')) ? fs.readFileSync(path.join(root, 'README.md'), 'utf8') : '';
const docsOk = readmeTxt.includes('Ghost Chips') && readmeTxt.includes('Backcountry Red Ute') && readmeTxt.includes('1–9, 0, and −');
const gDocs = { name: 'G7 Docs', ok: docsOk, ms: 5, stderr: docsOk ? '' : 'README.md out of sync' };

fs.writeFileSync(path.join(evDir, 'gates.json'), JSON.stringify([gBuild, gSmoke, gSoak, gStuck, gLevels, gPlay, gCapture, gMethod, gDocs].map(({ name, ok, ms, stderr }) => ({ name, ok, ms, stderr })), null, 2));
if (gMetrics.stdout) fs.writeFileSync(path.join(evDir, 'metrics.json'), gMetrics.stdout);
if (gPlay.stdout) fs.writeFileSync(path.join(evDir, 'playtest.log'), gPlay.stdout);

// Extract complete player-facing strings snapshot for blind C3 review
const strings = [];
for (const t of TRAPS) strings.push(`[TRAP] ${t.name}: ${t.blurb}`);
for (const e of Object.values(ENEMIES)) strings.push(`[PEST] ${e.name}`);
for (const b of BOONS) strings.push(`[BOON] ${b.name}: ${b.desc}`);
for (const p of WORKBENCH_PERKS) strings.push(`[PERK] ${p.name}: ${p.desc}`);
for (const m of WAVE_MUTATORS) strings.push(`[MUTATOR] ${m.name}: ${m.desc}`);
for (const c of CALLOUTS.flat()) strings.push(`[CALLOUT] ${c}`);
for (const [k, c] of Object.entries(CLIPS)) strings.push(`[COMMENTATOR:${k}] ${c.text} (${c.shout})`);
if (Array.isArray(LEVEL_BLUEPRINTS)) {
  for (const lb of LEVEL_BLUEPRINTS) strings.push(`[LEVEL ${lb.level}] ${lb.name}: ${lb.intro || ''}`);
}

const viewTxt = fs.readFileSync(path.resolve('src/render/view.js'), 'utf8');
const pestBlock = viewTxt.match(/const PEST_LINES = \{([\s\S]*?)\};/);
if (pestBlock) {
  for (const line of pestBlock[1].split('\n').map((l) => l.trim()).filter(Boolean)) {
    strings.push(`[PEST_VOICE] ${line}`);
  }
}
const hudTxt = fs.readFileSync(path.resolve('src/hud.js'), 'utf8');
const overBlock = hudTxt.match(/const OVER_JOKES = \[([\s\S]*?)\];/);
if (overBlock) {
  for (const line of overBlock[1].split('\n').map((l) => l.trim()).filter(Boolean)) {
    strings.push(`[OVER_JOKE] ${line}`);
  }
}
for (const file of ['src/hud.js', 'src/render/view.js', 'template.html']) {
  const txt = fs.readFileSync(path.resolve(file), 'utf8');
  const matches = txt.match(/(?:hud\.(?:banner|toast|callout|speech|floater)|bazzaSay|set\('[a-zA-Z]+',)\s*[^;]{3,160}/g) || [];
  for (const m of matches.slice(0, 60)) strings.push(`[${file}] ${m.replace(/\s+/g, ' ')}`);
}
fs.writeFileSync(path.join(evDir, 'strings.txt'), strings.join('\n'));
console.log(`Evidence written to ${evDir}`);
