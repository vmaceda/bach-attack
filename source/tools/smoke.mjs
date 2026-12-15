// node tools/smoke.mjs — boots dist/index.html over local HTTP in Chromium, plays scripted inputs, fails on console/page/__errors.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const distHtml = path.resolve('dist/index.html');
const rootDir = path.resolve('..');
const out = process.argv[3] || 'shots';
const q = process.argv[2] || '?autostart=1&classic=1';
fs.mkdirSync(out, { recursive: true });

const mime = { '.html': 'text/html; charset=utf-8', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const clean = (req.url || '/').split('?')[0];
  if (clean === '/' || clean === '/index.html') {
    res.writeHead(200, { 'Content-Type': mime['.html'] });
    fs.createReadStream(distHtml).pipe(res);
    return;
  }
  if (clean.startsWith('/music/') || clean.startsWith('/sfx/') || clean.startsWith('/assets/')) {
    const f = path.join(rootDir, clean.slice(1));
    if (fs.existsSync(f)) {
      res.writeHead(200, { 'Content-Type': mime[path.extname(f)] || 'application/octet-stream' });
      fs.createReadStream(f).pipe(res);
      return;
    }
  }
  res.writeHead(404);
  res.end();
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}/index.html${q}`;

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

try {
  await page.goto(url);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/01-start.png` });
  const G = (fn, arg) => page.evaluate(fn, arg);
  await G(() => { const g = window.__game; g.ctl.build = true; g.ctl.trap = 0; });
  await page.keyboard.down('KeyA'); await page.waitForTimeout(600); await page.keyboard.up('KeyA');
  await page.screenshot({ path: `${out}/02-build.png` });
  const placed = await G(() => {
    const g = window.__game, s = g.sim, S = s.state;
    const down = (x, z) => ({ o: { x, y: 2, z }, d: { x: 0, y: -1, z: 0 } });
    const res = [];
    for (const [t, o, d, rot] of [[0, down(-1, -3).o, down(-1, -3).d, 0], [0, down(-1, -1).o, down(-1, -1).d, 0], [1, { x: 0, y: 1.5, z: -3 }, { x: -1, y: 0, z: 0 }, 0], [3, down(-1, 13).o, down(-1, 13).d, 0], [2, down(-1, 15).o, down(-1, 15).d, 0]]) {
      const q = s.queryPlacement(o, d, t, rot); res.push(q.ok ? 'ok' : q.reason);
      if (q.ok) s.step(1 / 60, { ...g.ctl, mx: 0, mz: 0, strafe: 0, aimYaw: 0, rayO: o, rayD: d, build: true, place: true, trap: t, rot });
    }
    g.ctl.build = false;
    return res.join(', ') + ' money=' + S.money;
  });
  console.log('placed:', placed);
  await page.keyboard.press('KeyG');
  await page.mouse.move(640, 360);
  await page.mouse.down(); await page.waitForTimeout(1500); await page.mouse.up();
  await page.waitForTimeout(6000);
  await page.screenshot({ path: `${out}/03-wave.png` });
  await G(() => { const g = window.__game; g.ctl.yaw = Math.PI * 0.5 + 0.25; g.ctl.pitch = 25; });
  await page.waitForTimeout(4000);
  await page.screenshot({ path: `${out}/04-deck.png` });
  await page.keyboard.press('KeyE');
  await page.keyboard.press('Digit2');
  await page.waitForTimeout(300);
  await page.screenshot({ path: `${out}/05-ghost.png` });
  const st = await G(() => { const S = window.__game.sim.state; return { phase: S.phase, wave: S.wave, enemies: S.enemies.length, kills: S.stats.kills, combos: S.stats.combos, fridge: S.fridge, money: S.money, errs: window.__errors || [] }; });
  console.log(JSON.stringify(st));
  console.log('errors:', errors.length ? errors : 'none');
  if (errors.length || st.errs.length) process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
