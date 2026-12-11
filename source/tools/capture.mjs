// node tools/capture.mjs [outDir] [--perfSec 15] — Real-GPU screenshot suite, HUD resolution shots, icon sheet & frame timing.
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const outDir = path.resolve(args.find((a) => !a.startsWith('--')) || 'shots');
const pIdx = args.indexOf('--perfSec');
const perfSec = pIdx >= 0 ? Math.max(3, +args[pIdx + 1]) : 15;
const chromePath = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

fs.mkdirSync(outDir, { recursive: true });

function startStaticServer({ blockMedia = false } = {}) {
  const distDir = path.resolve('dist');
  const rootDir = path.resolve('..');
  const mime = { '.html': 'text/html; charset=utf-8', '.mp3': 'audio/mpeg', '.js': 'application/javascript', '.css': 'text/css', '.png': 'image/png' };
  const server = http.createServer((req, res) => {
    const clean = (req.url || '/').split('?')[0];
    if (clean === '/' || clean === '/index.html') {
      res.writeHead(200, { 'Content-Type': mime['.html'] });
      fs.createReadStream(path.join(distDir, 'index.html')).pipe(res);
      return;
    }
    if (!blockMedia && (clean.startsWith('/music/') || clean.startsWith('/sfx/'))) {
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
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

const { server, port } = await startStaticServer();
const baseUrl = `http://127.0.0.1:${port}/index.html`;

const browser = await chromium.launch({
  executablePath: chromePath,
  args: ['--use-gl=angle', '--use-angle=d3d11'],
});

const consoleErrors = [];
const pageErrors = [];
let gpuRenderer = 'unknown';

try {
  // 1. Check real GPU & Title screen (1280x720)
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1600);
  gpuRenderer = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2') || c.getContext('webgl');
    if (!g) return 'NO_WEBGL';
    const ext = g.getExtension('WEBGL_debug_renderer_info');
    return ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
  });
  await page.screenshot({ path: path.join(outDir, 'title.png') });

  // 2. Six fixed poses (classic=1&cam= for consistent before/after camera comparison)
  const poses = {
    top: '2,70,0.1,2,0,0',
    courtyard: '-4,6,-26,0,0,-10',
    deck: '-3,4,-14,0,0,4',
    carport: '-1,2.2,6,-1,1,20',
    fridge: '3.5,2.4,19.8,-0.5,1.1,25.7',
    gully: '14,6,-12,5,-6,2',
  };
  for (const [k, c] of Object.entries(poses)) {
    await page.goto(`${baseUrl}?classic=1&cam=${c}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1300);
    await page.evaluate(() => { const ui = document.getElementById('ui'); if (ui) ui.style.display = 'none'; });
    await page.waitForTimeout(120);
    await page.screenshot({ path: path.join(outDir, `pose-${k}.png`) });
  }

  // 3. HUD captures at 1280x720, 1920x1080, 844x390 + 2 random-yaw gameplay shots + 48px icon sheet
  await page.goto(`${baseUrl}?autostart=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1500);
  await page.keyboard.press('KeyG');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: path.join(outDir, 'hud-720p.png') });

  // Icon sheet capture: enlarge cloned .trap-ico and .wep-canvas icons cleanly to 48x48 on a neutral dark grid
  await page.evaluate(() => {
    const ov = document.createElement('div');
    ov.id = '__icon_sheet';
    ov.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#182028;display:flex;flex-wrap:wrap;gap:18px;padding:32px;align-content:flex-start;';
    const items = [...document.querySelectorAll('.hotbar .slot canvas, .weapon-row canvas')];
    items.forEach((cv, i) => {
      const box = document.createElement('div');
      box.style.cssText = 'display:flex;flex-direction:column;align-items:center;gap:6px;color:#fff;font:700 14px sans-serif;';
      const c = document.createElement('canvas');
      c.width = 48; c.height = 48;
      c.style.cssText = 'width:48px;height:48px;background:#24303c;border-radius:8px;padding:4px;';
      c.getContext('2d').drawImage(cv, 0, 0, 48, 48);
      const lbl = document.createElement('span');
      lbl.textContent = `#${i + 1}`;
      box.append(c, lbl);
      ov.appendChild(box);
    });
    document.body.appendChild(ov);
  });
  await page.waitForTimeout(100);
  await page.screenshot({ path: path.join(outDir, 'icons.png') });
  await page.evaluate(() => document.getElementById('__icon_sheet')?.remove());

  // 2 random yaw gameplay shots
  await page.evaluate(() => { window.__game.ctl.yaw += 0.9; window.__game.ctl.pitch = 10; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, 'yaw-a.png') });
  await page.evaluate(() => { window.__game.ctl.yaw -= 2.1; window.__game.ctl.pitch = 18; });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(outDir, 'yaw-b.png') });

  // Mobile landscape HUD (844x390 with touch enabled)
  const mobPage = await browser.newPage({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  mobPage.on('pageerror', (e) => pageErrors.push(String(e)));
  mobPage.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text()); });
  await mobPage.goto(`${baseUrl}?autostart=1`, { waitUntil: 'domcontentloaded' });
  await mobPage.waitForTimeout(1500);
  await mobPage.screenshot({ path: path.join(outDir, 'hud-mobile.png') });
  await mobPage.close();

  // 4. 1080p HUD + Real-GPU performance run (G5: avg <= 16.7ms, p99 <= 33ms)
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto(`${baseUrl}?autostart=1`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1400);
  await page.keyboard.press('KeyG');
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(outDir, 'hud-1080p.png') });

  const perf = await page.evaluate((durSec) => new Promise((resolve) => {
    const times = [];
    let last = performance.now();
    const end = last + durSec * 1000;
    function tick(t) {
      times.push(t - last);
      last = t;
      const g = window.__game;
      if (g && g.ctl) g.ctl.yaw += 0.008;
      if (t >= end) {
        const sorted = [...times].sort((a, b) => a - b);
        const avg = times.reduce((a, b) => a + b, 0) / Math.max(1, times.length);
        const p99 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.99))] || avg;
        resolve({ frames: times.length, avgMs: +avg.toFixed(2), p99Ms: +p99.toFixed(2), errs: (window.__errors || []).slice() });
        return;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  }), perfSec);

  await page.close();

  // 5. Offline media check (G1: boot with music/ and sfx/ returning 404)
  const offSrv = await startStaticServer({ blockMedia: true });
  const offPage = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  const offPageErrors = [];
  offPage.on('pageerror', (e) => offPageErrors.push(String(e)));
  await offPage.goto(`http://127.0.0.1:${offSrv.port}/index.html?autostart=1`, { waitUntil: 'domcontentloaded' });
  await offPage.waitForTimeout(1400);
  await offPage.keyboard.press('KeyG');
  await offPage.waitForTimeout(1500);
  const offState = await offPage.evaluate(() => ({ phase: window.__game?.sim?.state?.phase, errs: window.__errors || [] }));
  await offPage.close();
  offSrv.server.close();

  const summary = {
    gpuRenderer,
    isSwiftShader: /swiftshader|llvmpipe/i.test(gpuRenderer),
    perfSec,
    ...perf,
    offlineBootOk: offState.phase === 'wave' && offPageErrors.length === 0 && offState.errs.length === 0,
    consoleErrors,
    pageErrors,
  };
  fs.writeFileSync(path.join(outDir, 'perf.json'), JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary, null, 2));

  if (summary.isSwiftShader || consoleErrors.length || pageErrors.length || perf.errs.length || !summary.offlineBootOk) {
    process.exitCode = 1;
  }
} finally {
  await browser.close();
  server.close();
}
