// Procedural canvas textures (immediate fallback — zero data: blobs) + progressive Blender PBR asset upgrades.
import { CanvasTexture, TextureLoader, RepeatWrapping, ClampToEdgeWrapping, SRGBColorSpace, NoColorSpace, LinearMipmapLinearFilter } from 'three';

const loader = new TextureLoader();
const extCache = new Map();

export function loadExternalTex(url, { srgb = true, repeat = false, rx = 1, ry = 1, clamp = false } = {}, onLoad) {
  if (typeof location !== 'undefined' && location.protocol === 'file:') return null;
  if (extCache.has(url)) {
    const cached = extCache.get(url);
    if (cached && onLoad) onLoad(cached);
    return cached;
  }
  const tex = loader.load(url, (t) => {
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    t.wrapS = clamp ? ClampToEdgeWrapping : (repeat ? RepeatWrapping : ClampToEdgeWrapping);
    t.wrapT = clamp ? ClampToEdgeWrapping : (repeat ? RepeatWrapping : ClampToEdgeWrapping);
    if (repeat) t.repeat.set(rx, ry);
    t.minFilter = LinearMipmapLinearFilter;
    t.anisotropy = 8;
    t.needsUpdate = true;
    extCache.set(url, t);
    onLoad && onLoad(t);
  }, undefined, () => {
    extCache.set(url, null);
  });
  return tex;
}

export function applyBlenderPBR(name, mat, rx = 1, ry = 1) {
  if (!mat) return;
  loadExternalTex(`assets/tex/${name}_albedo.png`, { srgb: true, repeat: true, rx, ry }, (t) => {
    mat.map = t;
    mat.needsUpdate = true;
  });
  loadExternalTex(`assets/tex/${name}_normal.png`, { srgb: false, repeat: true, rx, ry }, (t) => {
    mat.normalMap = t;
    mat.needsUpdate = true;
  });
  loadExternalTex(`assets/tex/${name}_rough.png`, { srgb: false, repeat: true, rx, ry }, (t) => {
    mat.roughnessMap = t;
    mat.needsUpdate = true;
  });
}

let seed = 1337;
const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
const cache = new Map();

function make(name, size, draw, anisotropy = 8) {
  if (cache.has(name)) return cache.get(name);
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = anisotropy;
  cache.set(name, t);
  return t;
}

// PBR companions for a colour texture: a tangent-space normal map (Sobel of the luminance height field, wrapped so it
// tiles) and a roughness map (crevices rougher, raised/polished bits smoother). o.invert flips the height (grooves
// that are light in the albedo), o.height(x,y) overrides it with an analytic field (corrugated iron).
const pbrCache = new Map();
export function pbr(tex, o = {}) {
  const key = tex.uuid + JSON.stringify(o, (k, v) => (typeof v === 'function' ? String(v) : v));
  if (pbrCache.has(key)) return pbrCache.get(key);
  const src = tex.image, w = src.width, h = src.height;
  const px = src.getContext('2d').getImageData(0, 0, w, h).data;
  const H = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    let v = (px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114) / 255;
    if (o.invert) v = 1 - v;
    if (o.height) v = o.height(x / w, y / h, v);
    H[y * w + x] = v;
  }
  const strength = o.strength ?? 2.5, [r0, r1] = o.rough ?? [0.55, 0.95];
  const nc = document.createElement('canvas'), rc = document.createElement('canvas');
  nc.width = rc.width = w; nc.height = rc.height = h;
  const nctx = nc.getContext('2d'), rctx = rc.getContext('2d');
  const nd = nctx.createImageData(w, h), rd = rctx.createImageData(w, h);
  const at = (x, y) => H[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x - 1, y) + at(x - 1, y + 1));
    const dy = (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1)) - (at(x - 1, y - 1) + 2 * at(x, y - 1) + at(x + 1, y - 1));
    let nx = -dx * strength, ny = dy * strength, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4;
    nd.data[i] = (nx * 0.5 + 0.5) * 255; nd.data[i + 1] = (ny * 0.5 + 0.5) * 255; nd.data[i + 2] = (nz * 0.5 + 0.5) * 255; nd.data[i + 3] = 255;
    const r = (r1 - (r1 - r0) * at(x, y)) * 255;
    rd.data[i] = rd.data[i + 1] = rd.data[i + 2] = r; rd.data[i + 3] = 255;
  }
  nctx.putImageData(nd, 0, 0); rctx.putImageData(rd, 0, 0);
  const mk = (c) => { const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = NoColorSpace; t.minFilter = LinearMipmapLinearFilter; t.anisotropy = 8; return t; };
  const out = { normalMap: mk(nc), roughnessMap: mk(rc) };
  pbrCache.set(key, out);
  return out;
}

const speckle = (g, s, n, cols, rmin, rmax, a = 1) => {
  g.globalAlpha = a;
  for (let i = 0; i < n; i++) {
    g.fillStyle = cols[(rnd() * cols.length) | 0];
    const r = rmin + rnd() * (rmax - rmin);
    g.fillRect(rnd() * s, rnd() * s, r, r);
  }
  g.globalAlpha = 1;
};

export const TEX = {
  waterNormals: () => {
    if (cache.has('waterN')) return cache.get('waterN');
    const n = 256, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d'), d = g.createImageData(n, n);
    const waves = []; for (let i = 0; i < 24; i++) waves.push([Math.floor(1 + rnd() * 9) * (rnd() < 0.5 ? -1 : 1), Math.floor(1 + rnd() * 9) * (rnd() < 0.5 ? -1 : 1), rnd() * 6.28, 0.3 + rnd()]);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let hx = 0, hy = 0;
      for (const [kx, ky, ph, a] of waves) { const p = (kx * x + ky * y) / n * 6.2832 + ph, cs = Math.cos(p) * a / Math.hypot(kx, ky); hx += cs * kx; hy += cs * ky; }
      let nx = -hx * 0.08, ny = -hy * 0.08, nz = 1; const l = Math.hypot(nx, ny, nz);
      const i = (y * n + x) * 4; d.data[i] = (nx / l * 0.5 + 0.5) * 255; d.data[i + 1] = (ny / l * 0.5 + 0.5) * 255; d.data[i + 2] = (nz / l * 0.5 + 0.5) * 255; d.data[i + 3] = 255;
    }
    g.putImageData(d, 0, 0);
    const t = new CanvasTexture(c); t.wrapS = t.wrapT = RepeatWrapping; t.colorSpace = NoColorSpace;
    cache.set('waterN', t); return t;
  },
  grass: () => make('grass', 512, (g, s) => {
    g.fillStyle = '#5f9a3a'; g.fillRect(0, 0, s, s);
    // subtle macro grass mottling & mown backyard stripes
    for (let i = 0; i < 6; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,255,220,0.05)' : 'rgba(20,55,15,0.06)';
      g.fillRect(i * (s / 6), 0, s / 6, s);
    }
    for (let i = 0; i < 28; i++) {
      g.fillStyle = i % 2 ? 'rgba(42,88,24,0.14)' : 'rgba(135,192,78,0.12)';
      g.beginPath(); g.ellipse(rnd() * s, rnd() * s, 18 + rnd() * 44, 14 + rnd() * 34, rnd() * 3, 0, 7); g.fill();
    }
    speckle(g, s, 6800, ['#6fae43', '#4f8a30', '#7dbb4c', '#578f35', '#8cc35a'], 1, 3);
    g.strokeStyle = 'rgba(40,80,20,0.36)';
    for (let i = 0; i < 2200; i++) { const x = rnd() * s, y = rnd() * s; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 4, y - 3 - rnd() * 6); g.stroke(); }
    speckle(g, s, 85, ['#f3f1d9', '#ffe36b', '#ffffff'], 2, 3); // daisies / buttercups
  }),
  dirt: () => make('dirt', 512, (g, s) => {
    g.fillStyle = '#6b4a2e'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 18; i++) {
      g.fillStyle = i % 2 ? 'rgba(40,24,10,0.16)' : 'rgba(138,102,68,0.14)';
      g.beginPath(); g.ellipse(rnd() * s, rnd() * s, 20 + rnd() * 40, 12 + rnd() * 26, rnd() * 3, 0, 7); g.fill();
    }
    speckle(g, s, 6500, ['#5a3d24', '#7a5634', '#4a321d', '#866142'], 1, 4);
    for (let y = 0; y < s; y += 22 + rnd() * 14) { g.fillStyle = 'rgba(40,25,10,0.22)'; g.fillRect(0, y, s, 3 + rnd() * 5); }
  }),
  compost: () => make('compost', 512, (g, s) => {
    g.fillStyle = '#3d2a17'; g.fillRect(0, 0, s, s);
    speckle(g, s, 6500, ['#2d1e0f', '#523920', '#4b3a1a', '#6b5a2a'], 2, 6);
    speckle(g, s, 280, ['#c9a227', '#8a9a3a', '#d77a2a', '#e8e0c8'], 3, 7); // banana peels, grass clippings, eggshell
  }),
  planks: () => make('planks', 512, (g, s) => {
    const n = 10, w = s / n;
    for (let i = 0; i < n; i++) {
      const base = 114 + rnd() * 46;
      g.fillStyle = `rgb(${base + 40},${base * 0.72 + 10},${base * 0.45})`; g.fillRect(i * w, 0, w, s);
      g.strokeStyle = 'rgba(60,35,15,0.22)';
      for (let k = 0; k < 20; k++) { const x = i * w + rnd() * w; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + 4, s * 0.3, x - 4, s * 0.6, x + 2, s); g.stroke(); }
      // subtle wood knot macro detail
      if (rnd() < 0.7) { g.fillStyle = 'rgba(48,26,10,0.24)'; g.beginPath(); g.ellipse(i * w + w * (0.25 + rnd() * 0.5), rnd() * s, 4, 9, 0.1, 0, 7); g.fill(); }
      g.fillStyle = 'rgba(255,235,200,0.16)'; g.fillRect(i * w + 2, 0, 2, s); // sunlit plank bevel edge
      g.fillStyle = 'rgba(30,18,8,0.78)'; g.fillRect(i * w, 0, 2, s);
      const cut = rnd() * s; g.fillRect(i * w, cut, w, 2);
      g.fillStyle = 'rgba(40,40,40,0.8)'; g.fillRect(i * w + 5, cut + 7, 3, 3); g.fillRect(i * w + w - 8, cut + 7, 3, 3);
    }
  }),
  weatherboard: (col = '#e9dfb8') => make('wb' + col, 512, (g, s) => {
    g.fillStyle = col; g.fillRect(0, 0, s, s);
    const n = 12, h = s / n;
    for (let i = 0; i < n; i++) {
      const gr = g.createLinearGradient(0, i * h, 0, (i + 1) * h);
      gr.addColorStop(0, 'rgba(255,255,255,0.18)'); gr.addColorStop(0.85, 'rgba(0,0,0,0.05)'); gr.addColorStop(1, 'rgba(0,0,0,0.36)');
      g.fillStyle = gr; g.fillRect(0, i * h, s, h);
    }
    speckle(g, s, 950, ['rgba(0,0,0,0.07)', 'rgba(255,255,255,0.09)'], 1, 3);
  }),
  corrugated: (col = '#8fa3a0') => make('corr' + col, 512, (g, s) => {
    g.fillStyle = col; g.fillRect(0, 0, s, s);
    const n = 20, w = s / n;
    for (let i = 0; i < n; i++) {
      const gr = g.createLinearGradient(i * w, 0, (i + 1) * w, 0);
      gr.addColorStop(0, 'rgba(0,0,0,0.32)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.28)'); gr.addColorStop(1, 'rgba(0,0,0,0.32)');
      g.fillStyle = gr; g.fillRect(i * w, 0, w, s);
    }
    speckle(g, s, 600, ['rgba(140,70,30,0.34)', 'rgba(90,50,20,0.28)'], 2, 7); // weathered bach rust
  }),
  palings: () => make('palings', 512, (g, s) => {
    const n = 12, w = s / n;
    for (let i = 0; i < n; i++) {
      const b = 120 + rnd() * 42;
      g.fillStyle = `rgb(${b},${b * 0.86},${b * 0.68})`; g.fillRect(i * w, 0, w - 3, s);
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(i * w + w - 3, 0, 3, s);
      g.strokeStyle = 'rgba(70,55,40,0.24)';
      for (let k = 0; k < 10; k++) { const x = i * w + rnd() * w; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (rnd() - 0.5) * 6, s); g.stroke(); }
    }
    g.fillStyle = 'rgba(60,45,30,0.6)'; g.fillRect(0, s * 0.18, s, 9); g.fillRect(0, s * 0.78, s, 9);
  }),
  hedge: () => make('hedge', 512, (g, s) => {
    g.fillStyle = '#2f5a24'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 6400; i++) {
      const c = ['#3b6e2c', '#264a1d', '#4a8236', '#1f3d18', '#56913f'][(rnd() * 5) | 0];
      g.fillStyle = c; g.beginPath(); g.ellipse(rnd() * s, rnd() * s, 3 + rnd() * 5, 2 + rnd() * 3, rnd() * 3, 0, 7); g.fill();
    }
  }),
  brick: () => make('brick', 512, (g, s) => {
    g.fillStyle = '#c9c1b2'; g.fillRect(0, 0, s, s);
    const rows = 10, bh = s / rows, bw = s / 5;
    for (let r = 0; r < rows; r++) for (let c = -1; c < 6; c++) {
      const x = c * bw + (r % 2 ? bw / 2 : 0), b = 134 + rnd() * 48;
      g.fillStyle = `rgb(${b + 30},${b * 0.5},${b * 0.38})`; g.fillRect(x + 3, r * bh + 3, bw - 6, bh - 6);
    }
    speckle(g, s, 450, ['rgba(0,0,0,0.08)', 'rgba(255,255,255,0.06)'], 1, 3);
  }),
  sign: (lines, bg = '#ffd21f', fg = '#111', size = 256) => make('sign' + lines.join('|') + bg, size, (g, s) => {
    g.fillStyle = bg; g.fillRect(0, 0, s, s);
    g.strokeStyle = fg; g.lineWidth = s * 0.04; g.strokeRect(s * 0.05, s * 0.05, s * 0.9, s * 0.9);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const n = lines.length;
    lines.forEach((l, i) => {
      g.font = `900 ${Math.floor(s / (n + 1.6))}px Impact, "Arial Black", sans-serif`;
      g.fillText(l, s / 2, s * (0.5 + (i - (n - 1) / 2) / (n + 0.8)), s * 0.84);
    });
  }, 4),
  // sun-tanned skin with ink: a silver fern up the arm and koru swirls
  tattooSkin: () => make('tattoo', 256, (g, sz) => {
    g.fillStyle = '#c98a62'; g.fillRect(0, 0, sz, sz);
    speckle(g, sz, 900, ['rgba(120,60,30,0.10)', 'rgba(255,220,190,0.08)'], 1, 3);
    g.strokeStyle = 'rgba(30,40,45,0.78)'; g.lineWidth = 3; g.lineCap = 'round';
    for (const cx of [64, 192]) { // fern frond running along the arm (u wraps round, v runs along)
      g.beginPath(); g.moveTo(cx, 20); g.quadraticCurveTo(cx + 10, 128, cx - 4, 236); g.stroke();
      for (let i = 0; i < 12; i++) { const y = 30 + i * 17, l = 22 - Math.abs(i - 6) * 1.8; g.beginPath(); g.moveTo(cx + 3, y); g.quadraticCurveTo(cx + l * 0.6, y - 6, cx + l, y - 2); g.stroke(); g.beginPath(); g.moveTo(cx + 3, y); g.quadraticCurveTo(cx - l * 0.6, y - 6, cx - l, y - 2); g.stroke(); }
    }
    for (const [x, y] of [[128, 60], [128, 180], [20, 128], [236, 128]]) { g.beginPath(); for (let a = 0; a < 12; a += 0.2) { const r = 2 + a * 1.6; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.stroke(); }
  }),
  burlap: (text) => make('burlap' + text, 256, (g, sz) => {
    g.fillStyle = '#a8865a'; g.fillRect(0, 0, sz, sz);
    for (let i = 0; i < sz; i += 4) { g.fillStyle = i % 8 ? 'rgba(80,55,25,0.25)' : 'rgba(230,200,150,0.18)'; g.fillRect(i, 0, 2, sz); g.fillRect(0, i, sz, 2); }
    speckle(g, sz, 500, ['rgba(60,40,20,0.3)', 'rgba(200,170,120,0.3)'], 1, 4);
    g.fillStyle = '#7a5a3a'; g.fillRect(150, 30, 60, 50); g.fillStyle = '#8a6a48'; g.fillRect(30, 170, 50, 45); // patches
    if (text) { g.fillStyle = 'rgba(40,25,10,0.85)'; g.font = '900 64px Impact, "Arial Black", sans-serif'; g.textAlign = 'center'; g.fillText(text, sz / 2, sz / 2 + 22); }
  }),
  ironRunes: () => make('iron', 256, (g, sz) => {
    g.fillStyle = '#3a3c40'; g.fillRect(0, 0, sz, sz);
    speckle(g, sz, 1600, ['#2a2b2e', '#4a4c50', '#5a3a28', '#6b4128'], 1, 5);
    g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 3; g.strokeRect(6, 6, sz - 12, sz / 2 - 8); g.strokeRect(6, sz / 2 + 2, sz - 12, sz / 2 - 8);
    g.fillStyle = '#1a1a1a'; for (const [x, y] of [[14, 14], [sz - 18, 14], [14, sz - 18], [sz - 18, sz - 18], [14, sz / 2 + 10], [sz - 18, sz / 2 + 10]]) { g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); }
  }),
  runeGlow: () => make('runeGlow', 256, (g, sz) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, sz, sz);
    g.strokeStyle = '#ff3a1a'; g.lineWidth = 3; g.shadowColor = '#ff2a00'; g.shadowBlur = 8;
    for (let i = 0; i < 9; i++) { const x = 30 + (i % 3) * 80 + rnd() * 20, y = 30 + Math.floor(i / 3) * 80 + rnd() * 20; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 10, y + 26); g.lineTo(x + 20, y); g.moveTo(x + 4, y + 12); g.lineTo(x + 16, y + 12); g.stroke(); }
    g.beginPath(); for (let i = 0; i < 6; i++) { g.moveTo(rnd() * sz, rnd() * sz); g.lineTo(rnd() * sz, rnd() * sz); } g.globalAlpha = 0.5; g.stroke();
  }, 4),
  canLabel: () => make('canLabel', 256, (g, sz) => {
    const gr = g.createLinearGradient(0, 0, sz, 0); gr.addColorStop(0, '#1d3f8a'); gr.addColorStop(0.5, '#3a6ad8'); gr.addColorStop(1, '#1d3f8a');
    g.fillStyle = gr; g.fillRect(0, 0, sz, sz);
    g.fillStyle = '#e8a83a'; g.beginPath(); g.ellipse(sz / 2, sz / 2, 90, 60, 0, 0, 7); g.fill();
    g.fillStyle = '#1d3f8a'; g.font = '900 40px Impact, sans-serif'; g.textAlign = 'center'; g.fillText('BACH', sz / 2, sz / 2 - 4); g.font = '900 30px Impact, sans-serif'; g.fillText('GOLD', sz / 2, sz / 2 + 30);
    g.fillStyle = '#fff'; for (let i = 0; i < 4; i++) g.fillText('★', sz / 2 - 45 + i * 30, sz / 2 + 80);
  }),
  lpLabel: () => make('lpLabel', 128, (g, sz) => {
    g.fillStyle = '#2a1a0a'; g.beginPath(); g.arc(sz / 2, sz / 2, sz / 2, 0, 7); g.fill();
    g.fillStyle = '#ffd21f'; g.beginPath(); g.arc(sz / 2, sz / 2, sz / 2 - 8, 0, 7); g.fill();
    g.fillStyle = '#3a1f0a'; g.font = '900 28px Impact, sans-serif'; g.textAlign = 'center'; g.fillText('El in Pea', sz / 2, sz / 2 + 10, sz * 0.78);
  }, 4),
  breeza: () => make('breeza', 256, (g, sz) => {
    g.fillStyle = '#e8641a'; g.fillRect(0, 0, sz, sz);
    g.fillStyle = '#1a1a1a'; g.fillRect(0, sz * 0.38, sz, sz * 0.24);
    g.fillStyle = '#ffffff'; g.font = '900 38px Impact, sans-serif'; g.textAlign = 'center'; g.fillText('BREEZA 5000', sz / 2, sz / 2 + 13);
    speckle(g, sz, 300, ['rgba(0,0,0,0.25)', 'rgba(255,255,255,0.15)'], 1, 4);
  }),
  label: (text, bg, fg, w = 256, h = 128) => make('lbl' + text + bg + fg, w, (g, s) => {
    g.fillStyle = bg; g.fillRect(0, 0, s, s);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `900 ${Math.floor(s / 5)}px Impact, "Arial Black", sans-serif`;
    g.fillText(text, s / 2, s / 2, s * 0.9);
  }, 4),
  blobShadow: () => {
    if (cache.has('blobShadow')) return cache.get('blobShadow');
    const s = 64, c = document.createElement('canvas'); c.width = c.height = s;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    gr.addColorStop(0, 'rgba(8,14,18,0.52)');
    gr.addColorStop(0.55, 'rgba(8,14,18,0.28)');
    gr.addColorStop(1, 'rgba(8,14,18,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    const t = new CanvasTexture(c);
    t.wrapS = t.wrapT = ClampToEdgeWrapping;
    cache.set('blobShadow', t);
    return t;
  },
  swandri: () => make('swandri', 128, (g, s) => {
    g.fillStyle = '#b82222'; g.fillRect(0, 0, s, s);
    const n = 4, w = s / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const sum = (x + y) % 2;
      g.fillStyle = sum ? 'rgba(18,20,22,0.88)' : (x % 2 ? 'rgba(18,20,22,0.45)' : 'rgba(255,90,70,0.18)');
      g.fillRect(x * w, y * w, w, w);
    }
    speckle(g, s, 260, ['rgba(255,255,255,0.08)', 'rgba(0,0,0,0.2)'], 1, 2);
  }),
  bazzaBack: () => make('bazzaBack', 256, (g, s) => {
    g.fillStyle = '#1f252c'; g.fillRect(0, 0, s, s);
    g.fillStyle = '#f2c41f'; g.fillRect(s * 0.14, s * 0.16, s * 0.72, 10);
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '900 44px Impact, "Arial Black", sans-serif';
    g.fillText('BAZZA', s / 2, s * 0.34);
    g.fillStyle = '#f2c41f';
    g.font = '900 96px Impact, "Arial Black", sans-serif';
    g.fillText('08', s / 2, s * 0.67);
  }, 4),
  sand: () => make('sand', 512, (g, s) => {
    g.fillStyle = '#d9c496'; g.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += 6) {
      g.fillStyle = y % 12 === 0 ? 'rgba(170,138,88,0.22)' : 'rgba(255,244,210,0.18)';
      g.fillRect(0, y, s, 3);
    }
    speckle(g, s, 3500, ['#e8d7ad', '#c8b080', '#fff7e0', '#9e8860'], 1, 3, 0.55);
  }),
  geothermal: () => make('geothermal', 512, (g, s) => {
    g.fillStyle = '#a89f78'; g.fillRect(0, 0, s, s);
    speckle(g, s, 1400, ['#c4bc96', '#7c7456', '#d8cf62', '#524b38'], 4, 14, 0.35);
    speckle(g, s, 900, ['#dfd44a', '#b5aa38'], 2, 7, 0.28);
  }),
};
