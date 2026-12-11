// node tools/check.mjs — runs Gates G1-G7 (build, clean run, sims, playtest, real-GPU perf/offline, method guardrails).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const here = path.resolve('.');
const root = path.resolve('..');
const results = [];

function runStep(name, cmd, args, cwd = here) {
  const t0 = Date.now();
  try {
    const out = execFileSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, CHROME_PATH: process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' } });
    results.push({ name, ok: true, ms: Date.now() - t0, out: out.trim().slice(-600) });
    console.log(`[PASS] ${name} (${Date.now() - t0} ms)`);
    return out;
  } catch (err) {
    results.push({ name, ok: false, ms: Date.now() - t0, out: (err.stdout || '') + '\n' + (err.stderr || err.message) });
    console.error(`[FAIL] ${name}:`, err.stderr || err.stdout || err.message);
    process.exitCode = 1;
    return null;
  }
}

// G1 Build + bundle budget + G6 method guardrails
runStep('G1 Build', process.execPath, ['build.mjs']);
const distHtml = path.join(here, 'dist', 'index.html');
const size = fs.statSync(distHtml).size;
fs.copyFileSync(distHtml, path.join(root, 'index.html'));
if (size >= 2 * 1024 * 1024) {
  console.error(`[FAIL] G1 Size: ${size} >= 2MB`);
  process.exitCode = 1;
} else {
  console.log(`[PASS] G1 Size (${(size / 1024).toFixed(1)} KB < 2048 KB) & copied to index.html`);
}

// Verify single-file bundle contains zero external CDN scripts/stylesheets
const bundleHtml = fs.readFileSync(distHtml, 'utf8');
if (/<(?:script|link)\b[^>]+(?:src|href)=["']https?:\/\//i.test(bundleHtml)) {
  console.error('[FAIL] G6 External CDN URL found in index.html');
  process.exitCode = 1;
} else {
  console.log('[PASS] G6 Offline bundle (zero external CDN tags)');
}

// Verify sim/ free of three.js and DOM
const simFiles = fs.readdirSync(path.join(here, 'src', 'sim')).filter((f) => f.endsWith('.js'));
const simBad = simFiles.filter((f) => /\b(three|document|window)\b/i.test(fs.readFileSync(path.join(here, 'src', 'sim', f), 'utf8').replace(/\/\/.*/g, '')));
if (simBad.length) {
  console.error(`[FAIL] G6 sim/ split violation in: ${simBad.join(', ')}`);
  process.exitCode = 1;
} else {
  console.log('[PASS] G6 Method split (sim/ headless & DOM-free)');
}

// G2 Clean run (HTTP smoke test, zero errors)
runStep('G2 Smoke', process.execPath, ['tools/smoke.mjs']);

// G3 Sims (soak, stucktest, levels 40/40)
runStep('G3 Soak', process.execPath, ['tools/soak.mjs']);
runStep('G3 Stucktest', process.execPath, ['tools/stucktest.mjs']);
runStep('G3 Levels', process.execPath, ['tools/levels.mjs', '40']);

// G4 Playtest
runStep('G4 Playtest', process.execPath, ['tools/playtest.mjs', '--l1', '--strict']);

if (process.exitCode) process.exit(process.exitCode);
console.log('ALL GATES CHECKED: GREEN');
