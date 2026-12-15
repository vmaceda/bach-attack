// Minimal DOM HUD. Reads sim state (never writes it); main.js forwards UI actions through callbacks.
import { TRAPS, ENEMIES, WEAPONS, PLAYER, WAVES_PER_LEVEL, wavesInLevel, CHIPS, FEVER, WORKBENCH_PERKS, BOONS, OUTFITS, ACHIEVEMENTS, TRAP_TAG, WEAPON_TAG } from './contracts.js';
import { dateKey, outfitUnlocked, wavesSurvived, nextGoal } from './meta.js';

const ICON = { gull: '🐦', magpie: '🐦‍⬛', shaman: '🪶', possum: '🐾', raider: '🐏', mower: '🚜', pukeko: '🦆', hedgehog: '🦔', kea: '🦜', weta: '🪲', wetaling: '🐛', boss: '👷', ute: '🛻', collie: '🐕' };
const MOUNT_LBL = { floor: 'FLOOR', wall: 'WALL', ceil: 'CEIL', any: 'ANY' };
const OVER_JOKES = [
  'The pests cleaned out the beer fridge. Even the pavlova is gone!',
  'Not a single tinny left, and someone stepped on the hokey pokey.',
  'Forgot your togs AND lost the fridge. Rough long weekend, bro.',
  'Outnumbered in the wop-wops — time to blame the Auckland traffic.',
  'The seagulls took the chips, the tomato sauce, and the 25th cold one.',
];

function drawTrapIcon(id, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  c.className = 'trap-ico';
  const g = c.getContext('2d');
  g.lineWidth = 2.6; g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = '#ffffff'; g.fillStyle = color;
  if (id === 'wet') {
    g.beginPath(); g.ellipse(24, 34, 18, 7, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(10, 20); g.quadraticCurveTo(17, 13, 24, 20); g.quadraticCurveTo(31, 27, 38, 20); g.stroke();
    g.beginPath(); g.moveTo(28, 12); g.lineTo(39, 12); g.lineTo(34, 7); g.moveTo(39, 12); g.lineTo(34, 17); g.stroke();
  } else if (id === 'jandal') {
    g.beginPath(); g.ellipse(24, 25, 10, 17, -0.35, 0, Math.PI * 2); g.fill(); g.stroke();
    g.lineWidth = 3.2; g.beginPath(); g.moveTo(16, 20); g.lineTo(22, 11); g.lineTo(30, 18); g.stroke();
  } else if (id === 'sizzle') {
    g.fillRect(7, 29, 34, 9); g.strokeRect(7, 29, 34, 9);
    g.fillStyle = '#d9481a'; g.beginPath(); g.roundRect(11, 23, 26, 6, 3); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(14, 19); g.quadraticCurveTo(11, 12, 16, 6); g.moveTo(24, 19); g.quadraticCurveTo(21, 11, 26, 5); g.moveTo(34, 19); g.quadraticCurveTo(31, 12, 36, 6); g.stroke();
  } else if (id === 'marmite') {
    g.beginPath(); g.roundRect(11, 13, 26, 28, 5); g.fill(); g.stroke();
    g.fillStyle = '#ffd21f'; g.fillRect(14, 6, 20, 7); g.strokeRect(14, 6, 20, 7);
    g.fillStyle = '#e8302a'; g.beginPath(); g.ellipse(24, 27, 8, 6, 0, 0, Math.PI * 2); g.fill();
  } else if (id === 'gate') {
    g.strokeRect(6, 11, 36, 26);
    g.beginPath(); g.moveTo(6, 19); g.lineTo(42, 19); g.moveTo(6, 29); g.lineTo(42, 29); g.moveTo(7, 12); g.lineTo(41, 36); g.moveTo(41, 12); g.lineTo(7, 36); g.stroke();
  } else if (id === 'catapult') {
    g.beginPath(); g.roundRect(8, 22, 30, 17, 4); g.fill(); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.moveTo(8, 21); g.lineTo(34, 8); g.stroke();
    g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(32, 6); g.lineTo(41, 7); g.lineTo(38, 15); g.closePath(); g.fill();
  } else if (id === 'zapper') {
    g.beginPath(); g.moveTo(27, 5); g.lineTo(14, 24); g.lineTo(24, 24); g.lineTo(18, 43); g.lineTo(35, 21); g.lineTo(25, 21); g.closePath(); g.fill(); g.stroke();
  } else if (id === 'stomper') {
    g.beginPath(); g.moveTo(15, 6); g.lineTo(29, 6); g.lineTo(29, 28); g.lineTo(39, 28); g.lineTo(39, 39); g.lineTo(11, 39); g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = '#ffd21f'; g.beginPath(); g.moveTo(11, 43); g.lineTo(39, 43); g.stroke();
  } else if (id === 'barricade') {
    g.fillRect(6, 10, 36, 7); g.fillRect(6, 22, 36, 7); g.fillRect(11, 7, 5, 34); g.fillRect(32, 7, 5, 34);
    g.strokeRect(6, 10, 36, 7); g.strokeRect(6, 22, 36, 7);
  } else if (id === 'hoist') {
    g.beginPath(); g.moveTo(24, 7); g.lineTo(24, 41); g.moveTo(7, 14); g.lineTo(41, 14); g.moveTo(10, 14); g.lineTo(24, 27); g.lineTo(38, 14); g.stroke();
    g.fillStyle = '#ff6a3d'; g.fillRect(10, 17, 5, 7); g.fillStyle = '#5ad1ff'; g.fillRect(33, 17, 5, 7);
  } else {
    g.fillStyle = '#6b4a2b'; g.beginPath(); g.ellipse(19, 27, 10, 8, -0.2, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.arc(27, 21, 5, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.moveTo(31, 22); g.lineTo(42, 26); g.stroke();
    g.strokeStyle = '#24ff7a'; g.lineWidth = 3.2; g.beginPath(); g.moveTo(29, 19); g.lineTo(45, 11); g.stroke();
  }
  return c;
}

function drawWeaponIcon(wep) {
  const c = document.createElement('canvas');
  c.width = c.height = 48;
  c.className = 'wep-canvas';
  const g = c.getContext('2d');
  g.lineWidth = 2.8; g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = '#fff';
  if (wep === 'fizz') {
    g.fillStyle = '#d8b638';
    g.beginPath(); g.roundRect(14, 12, 20, 28, 5); g.fill(); g.stroke();
    g.fillStyle = '#3fd0ff'; g.fillRect(19, 5, 10, 7); g.strokeRect(19, 5, 10, 7);
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(21, 24, 2.5, 0, Math.PI * 2); g.arc(28, 30, 2, 0, Math.PI * 2); g.fill();
  } else {
    g.fillStyle = '#d2903d';
    g.beginPath(); g.ellipse(24, 26, 17, 11, 0, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#ffd27a';
    g.beginPath(); g.ellipse(24, 24, 13, 8, 0, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#7a3e12'; g.beginPath(); g.moveTo(15, 22); g.lineTo(33, 26); g.moveTo(24, 18); g.lineTo(24, 30); g.stroke();
  }
  return c;
}

export function createHUD(root) {
  const $ = (b) => root.querySelector(`[data-bind="${b}"]`);
  const els = {};
  for (const n of root.querySelectorAll('[data-bind]')) els[n.dataset.bind] = n;
  const screens = {
    hud: root.querySelector('#hud'),
    title: root.querySelector('#title'),
    pause: root.querySelector('#pause'),
    over: root.querySelector('#over'),
    levelClear: root.querySelector('#levelClear'),
    workbench: root.querySelector('#workbench'),
    boon: root.querySelector('#boon'),
    records: root.querySelector('#records'),
    settings: root.querySelector('#settings'),
  };
  const setInputs = {};
  for (const inp of root.querySelectorAll('[data-set]')) setInputs[inp.dataset.set] = inp;
  const cache = {};
  const set = (k, v, html) => { if (cache[k] === v) return; cache[k] = v; if (html) els[k].innerHTML = v; else els[k].textContent = v; };

  // hotbar
  const slots = TRAPS.map((t, i) => {
    const d = document.createElement('div');
    d.className = 'slot';
    d.innerHTML = `<span class="k">${t.key}</span><div class="n">${t.name}</div><div class="c">${t.cost}</div><div class="m">${MOUNT_LBL[t.mount] || t.mount}</div>`;
    d.insertBefore(drawTrapIcon(t.id, t.color), d.querySelector('.n'));
    d.title = t.blurb;
    d.dataset.slot = i;
    els.hotbar.appendChild(d);
    return d;
  });
  const wepIcons = { fizz: drawWeaponIcon('fizz'), pie: drawWeaponIcon('pie') };
  if (els.wepSlotFizz) els.wepSlotFizz.replaceChildren(wepIcons.fizz);
  if (els.wepSlotPie) els.wepSlotPie.replaceChildren(wepIcons.pie);
  let lastWep = '', wepSwapT = 0;

  function show(name) {
    root.dataset.state = name;
    screens.title.hidden = name !== 'title';
    screens.pause.hidden = name !== 'paused';
    screens.over.hidden = name !== 'over';
    screens.levelClear.hidden = name !== 'levelClear';
    screens.workbench.hidden = name !== 'workbench';
    screens.boon.hidden = name !== 'boon';
    screens.records.hidden = name !== 'records';
    screens.settings.hidden = name !== 'settings';
    screens.hud.hidden = name === 'title' || name === 'workbench' || name === 'levelClear' || name === 'boon' || name === 'records' || name === 'settings';
  }

  let calloutRaf = 0, bannerRaf = 0, comRaf = 0;
  function reshow(el, prevRaf, setRaf) {
    el.classList.remove('show');
    if (prevRaf) cancelAnimationFrame(prevRaf);
    setRaf(requestAnimationFrame(() => el.classList.add('show')));
  }
  let calloutTimer = 0;
  function callout(text, chain) {
    const c = els.callout, ch = els.calloutChain;
    c.textContent = text; ch.textContent = chain || '';
    c.classList.remove('show'); ch.classList.remove('show');
    if (calloutRaf) cancelAnimationFrame(calloutRaf);
    calloutRaf = requestAnimationFrame(() => { c.classList.add('show'); ch.classList.add('show'); });
    calloutTimer = 1.6;
  }
  function banner(text, sub, color = '#fff') {
    const b = els.banner;
    b.textContent = text;
    if (sub) { const s = document.createElement('small'); s.textContent = sub; b.appendChild(s); }
    b.style.color = color;
    reshow(b, bannerRaf, (id) => { bannerRaf = id; });
  }
  function toast(text, cls = '') {
    if (els.toasts.firstChild && els.toasts.firstChild.textContent === text) return;
    const t = document.createElement('div');
    t.className = 'toast ' + cls; t.textContent = text;
    els.toasts.prepend(t);
    while (els.toasts.children.length > 3) els.toasts.lastChild.remove();
    setTimeout(() => t.remove(), 3000);
  }

  // floating numbers (capped at 20 pooled DOM nodes to stay fast during big waves)
  const floaters = [];
  function floater(text, cls, wx, wy, wz) {
    let f = floaters.find((x) => x.life <= 0);
    if (!f) {
      if (floaters.length >= 20) {
        f = floaters.reduce((a, b) => (a.life < b.life ? a : b));
      } else {
        const el = document.createElement('div'); el.className = 'fl'; els.floaters.appendChild(el);
        f = { el, life: 0, op: -1 }; floaters.push(f);
      }
    }
    f.el.textContent = text; f.el.className = 'fl ' + (cls || ''); f.el.style.display = '';
    f.x = wx; f.y = wy; f.z = wz; f.life = 0.85; f.vy = 1.6; f.jx = (Math.random() - 0.5) * 0.6; f.op = -1;
  }
  function updateFloaters(dt, project) {
    for (const f of floaters) {
      if (f.life <= 0) continue;
      f.life -= dt; f.y += f.vy * dt; f.vy *= 0.96;
      const p = project(f.x + f.jx, f.y, f.z);
      if (f.life <= 0 || !p) { f.el.style.display = 'none'; f.life = 0; continue; }
      f.el.style.transform = `translate3d(${Math.round(p.x)}px, ${Math.round(p.y)}px, 0) translate(-50%,-50%) scale(${(0.8 + Math.min(1, (0.85 - f.life) * 6) * 0.3).toFixed(2)})`;
      const op = Math.min(1, f.life * 2.5);
      if (Math.abs(op - f.op) > 0.04) { f.op = op; f.el.style.opacity = op.toFixed(2); }
    }
  }

  // speech bubbles (capped at 4 pooled DOM nodes)
  const bubbles = [];
  function speech(text, getPos, cls = '', life = 2.0) {
    let b = bubbles.find((x) => x.life <= 0);
    if (!b) {
      if (bubbles.length >= 4) {
        if (cls === 'pest') return; // never drop Bazza or important bubbles for spammy pest chatter
        b = bubbles.reduce((a, c) => (a.life < c.life ? a : c));
      } else {
        const el = document.createElement('div'); els.speech.appendChild(el); b = { el, life: 0, op: -1 }; bubbles.push(b);
      }
    }
    b.el.className = 'speech ' + cls; b.el.textContent = text; b.el.style.display = ''; b.getPos = getPos; b.life = life; b.max = life; b.op = -1;
  }
  function updateBubbles(dt, project) {
    for (const b of bubbles) {
      if (b.life <= 0) continue;
      b.life -= dt;
      const w = b.getPos(); const p = w && project(w.x, w.y, w.z);
      if (b.life <= 0 || !p) { b.el.style.display = 'none'; b.life = 0; continue; }
      const pop = Math.min(1, (b.max - b.life) * 8);
      b.el.style.transform = `translate3d(${Math.round(p.x)}px, ${Math.round(p.y)}px, 0) translate(-50%, -100%) scale(${(0.6 + 0.4 * pop).toFixed(2)})`;
      const op = Math.min(1, b.life * 3);
      if (Math.abs(op - b.op) > 0.04) { b.op = op; b.el.style.opacity = op.toFixed(2); }
    }
  }
  // commentator call-out: big slammed text across the top centre
  let comT = 0;
  function commentary(text, name) {
    const el = els.commentary;
    el.textContent = text; el.dataset.clip = name;
    reshow(el, comRaf, (id) => { comRaf = id; });
  }
  let splatT = 0;
  function splat() { splatT = 1.15; for (const i of els.splat.querySelectorAll('i')) i.style.transform = `rotate(${Math.random() * 360}deg) scale(${0.75 + Math.random() * 0.35})`; }

  // pooled 3-second gravy root countdown badges (zero-GC, textContent only)
  const gravyTimers = [];
  function updateGravyTimers(S, project) {
    let j = 0;
    for (let i = 0; i < S.enemies.length && j < 8; i++) {
      const e = S.enemies[i];
      if (!e.gravyRootT || e.gravyRootT <= 0) continue;
      const p = project(e.x, e.y + ENEMIES[e.type].height + 0.9, e.z);
      if (!p) continue;
      let el = gravyTimers[j];
      if (!el) { el = document.createElement('div'); el.className = 'fl gravy-tm'; els.floaters.appendChild(el); gravyTimers[j] = el; }
      el.style.display = '';
      el.textContent = `STUCK ${e.gravyRootT.toFixed(1)}s`;
      el.style.transform = `translate3d(${Math.round(p.x)}px, ${Math.round(p.y)}px, 0) translate(-50%,-50%)`;
      j++;
    }
    for (; j < gravyTimers.length; j++) gravyTimers[j].style.display = 'none';
  }

  let dmgFlash = 0;
  function hurt() { dmgFlash = 1; }
  let lastSlotMoney = -1, lastSlotBuild = null, lastSlotTrap = -1, lastSlotLevel = -1, lastSlotMode = '';
  const setStyle = (k, el, prop, val) => { if (cache[k] === val) return; cache[k] = val; el.style[prop] = val; };

  function update(dt, S, v) {
    const P = S.player, W = S.waveDef;
    const totalW = wavesInLevel(S.level, S.mode);
    const wLbl = S.mode === 'endless' ? `♾️ ENDLESS · WAVE ${S.wave + 1}` : S.mode === 'daily' ? `📅 DAILY · WAVE ${Math.min(S.wave + 1, totalW)}/${totalW}` : `LVL ${S.level} · WAVE ${Math.min(S.wave + 1, totalW)}/${totalW}`;
    set('waveNo', wLbl);
    set('waveName', W.name);
    const iq = Math.round(Math.min(0.96, Math.max(0, (S.level - 1) * 0.18 + S.wave * 0.025 - 0.02)) * 100);
    set('levelName', `${S.layout.name} · PEST IQ ${iq}${iq >= 50 ? ' 🧠' : ''}`);
    if (S.phase === 'build') {
      const mutTxt = S.mutator ? ` · ⚡ <b>${S.mutator.name}</b>` : '';
      const tideTxt = S.layout.blueprint?.rule === 'tideCycle' ? (Math.floor(S.t / 16) % 2 === 0 ? ' · 🌊 <b>LOW TIDE</b>' : ' · 🌊 HIGH TIDE') : '';
      set('waveStatus', (v.mode === 'touch' ? `Build: <b>${Math.ceil(S.buildT)}s</b> — tap <b>SEND WAVE</b>` : `Build: <b>${Math.ceil(S.buildT)}s</b> — <kbd>G</kbd> send · <kbd>Shift+G</kbd> Spicy (+40%💰/+1🍺)`) + mutTxt + tideTxt, true);
      const counts = {};
      for (const [type, n] of W.groups) counts[type] = (counts[type] || 0) + n;
      set('wavePreview', 'Incoming: ' + Object.entries(counts).map(([t, n]) => `<span>${ICON[t]} ${n}× ${ENEMIES[t].name}</span>`).join(''), true);
    } else if (S.phase === 'wave') {
      const left = S.spawnQ.length + S.enemies.length;
      set('waveStatus', `Pests remaining: <b>${left}</b> / ${S.waveTotal}`, true);
      set('wavePreview', '', true);
    } else if (S.phase === 'levelClear') {
      set('waveStatus', 'Level sorted! Packing the traps into the ute…');
      set('wavePreview', '', true);
    } else {
      set('waveStatus', 'The beer fridge is empty…');
      set('wavePreview', '', true);
    }
    set('money', String(S.money));
    set('fridgeTxt', `${S.fridge}/${S.fridgeMax}`);
    const ff = S.fridge / S.fridgeMax;
    setStyle('fridgeW', els.fridgeBar, 'width', (ff * 100).toFixed(1) + '%');
    els.fridgeBar.classList.toggle('low', ff < 0.35);
    setStyle('hpW', els.hpBar, 'width', ((P.hp / (P.hpMax || PLAYER.hp)) * 100).toFixed(1) + '%');
    setStyle('fizzW', els.fizzBar, 'width', (((P.fizz || 0) / (P.fizzMax || 100)) * 100).toFixed(1) + '%');
    const sh = P.shakeT > 0;
    els.shakeGauge.hidden = !sh;
    if (sh) {
      const pct = Math.min(1, P.shakeT / 1.5), over = P.shakeT > 2.2;
      setStyle('shakeW', els.shakeBar, 'width', (pct * 100).toFixed(0) + '%');
      els.shakeGauge.classList.toggle('over', over);
      set('shakeTxt', over ? 'ABOUT TO BLOW!!' : pct >= 1 ? 'MAX PRESSURE!' : `SHAKING ${Math.round(pct * 100)}%`);
    }
    set('weapon', WEAPONS[P.weapon].name);
    if (lastWep && lastWep !== P.weapon) { wepSwapT = 1.4; set('wepSwap', `EQUIPPED: ${WEAPONS[P.weapon].name.toUpperCase()}`); }
    lastWep = P.weapon;
    wepSwapT = Math.max(0, wepSwapT - dt);
    if (els.wepSwap) els.wepSwap.classList.toggle('on', wepSwapT > 0);
    if (els.wepSlotFizz) els.wepSlotFizz.classList.toggle('active', P.weapon === 'fizz');
    if (els.wepSlotPie) els.wepSlotPie.classList.toggle('active', P.weapon === 'pie');
    set('altName', `${WEAPONS[P.weapon].altName} (${WEAPONS[P.weapon].altCost})`);
    els.dashPip.classList.toggle('cd', P.dashCd > 0);
    els.mutePip.classList.toggle('off', v.muted);
    set('mutePip', v.muted ? 'MUTED M' : 'SOUND M');

    if (lastSlotMoney !== S.money || lastSlotBuild !== v.build || lastSlotTrap !== v.trap || lastSlotLevel !== S.level || lastSlotMode !== S.mode) {
      lastSlotMoney = S.money; lastSlotBuild = v.build; lastSlotTrap = v.trap; lastSlotLevel = S.level; lastSlotMode = S.mode;
      slots.forEach((s, i) => {
        const T = TRAPS[i];
        const locked = S.mode === 'campaign' && T.unlockLevel && S.level < T.unlockLevel;
        const price = v.trapPrice ? v.trapPrice(T) : T.cost;
        s.classList.toggle('sel', v.build && v.trap === i);
        s.classList.toggle('poor', !locked && S.money < price);
        s.classList.toggle('locked', !!locked);
        const cEl = s.querySelector('.c');
        if (cEl) cEl.textContent = locked ? `🔒 L${T.unlockLevel}` : String(price);
      });
    }
    if (v.build) {
      const T = TRAPS[v.trap];
      set('buildBanner', `BUILD: ${T.name} [${T.mount}] — ${T.blurb} · LMB place · R rotate · E/U upgrade · X sell · B exit`);
    }
    els.buildBanner.classList.toggle('on', v.build);

    if (els.onboardTip) {
      let msg = '';
      if (S.level === 1 && S.wave === 0) {
        if (v.mode === 'touch') {
          if (S.phase === 'build' && S.traps.length === 0) msg = '🛡️ Tap [X BUILD], pick a starter trap & tap the deck!';
          else if (S.phase === 'build') msg = `🚀 Tap [SEND WAVE] at top (or wait ${Math.ceil(S.buildT)}s)`;
          else if (S.phase === 'wave') msg = '🔫 Aim with [R · LOOK] · Hold [RT FIRE] · Tap [Y SWAP]!';
        } else {
          if (S.phase === 'build' && S.traps.length === 0) msg = '🛡️ Step 1: Protect the Beer Fridge! Press [B] or [1–4] + LMB to place a starter trap';
          else if (S.phase === 'build') msg = `🚀 Step 2: Press [G] to send Wave 1 now (pests arrive in ${Math.ceil(S.buildT)}s)`;
          else if (S.phase === 'wave') msg = '🔫 Step 3: Shoot [LMB] · Alt-fire [RMB] · Swap weapon [Q] · Watch the pest doors!';
        }
      }
      set('onboardTip', msg);
      els.onboardTip.classList.toggle('on', !!msg);
    }

    // reticle: screen centre in lock mode, the cursor in drag mode
    const ch = els.crosshair;
    setStyle('chX', ch, 'left', v.reticleX + 'px'); setStyle('chY', ch, 'top', v.reticleY + 'px');
    ch.classList.toggle('build', v.build);
    ch.classList.toggle('hit', v.hitMark > 0);
    if (v.build && v.place) {
      const q = v.place;
      const T = TRAPS[v.trap];
      const dirTxt = T.dirs === 4 ? ['East →', 'South ↓', 'West ←', 'North ↑'][v.rot % 4] : T.dirs === 3 ? ['Straight', 'Angled Right', 'Angled Left'][v.rot % 3] : '';
      const upTxt = q.upId ? ` · E/U ${q.upRepair ? 'repair' : 'T' + (q.upTier + 1)} (${q.upCost})` : '';
      const sellTxt = q.sellId ? ` · X sell (+${q.sellVal})` : '';
      const txt = (q.ok ? `${T.name} — ${q.cost}${dirTxt ? ` · ${dirTxt} (R)` : ''}` : q.reason) + upTxt + sellTxt;
      set('placeTip', txt);
      els.placeTip.className = 'place-tip ' + (q.ok || q.upId ? 'ok' : 'bad');
    } else set('placeTip', '');

    set('modeLine', v.mode === 'touch' ? '📱 Touch Controls active' : v.mode === 'lock' ? (v.locked ? '🖱 Mouse Look active · Esc/Tab frees the cursor' : '🖱 Click canvas for Mouse Look') : '🖐 Right-Drag to Orbit · aim follows your cursor');
    set('otherMode', v.mode === 'lock' ? 'drag-orbit' : 'mouse-look');
    set('touchState', v.touch ? 'On' : 'Off');
    set('hudMinState', v.hudMin ? 'On' : 'Off');
    set('invYState', v.invertY ? 'On' : 'Off');
    set('sensState', `${(v.sensScale || 1).toFixed(1)}×`);
    const C = S.combo;
    set('streak', C.streak > 1 ? `×${C.streak} COMBO STREAK` : '');
    set('deadMsg', P.dead ? `Do you still have that Ghost Chip Bro — Back in ${Math.ceil(P.respawnT)}…` : P.freezeT > 0 ? `FROZEN SOLID! ${P.freezeT.toFixed(1)}s` : '');
    els.deadMsg.classList.toggle('on', P.dead || P.freezeT > 0);

    dmgFlash = Math.max(0, dmgFlash - dt * 2.2);
    setStyle('dmgOp', els.damage, 'opacity', Math.max(dmgFlash, P.hp < 35 && !P.dead ? 0.35 + 0.15 * Math.sin(S.t * 6) : 0).toFixed(2));
    updateFloaters(dt, v.project);
    updateBubbles(dt, v.project);
    updateGravyTimers(S, v.project);
    const cf = Math.min(1, S.chipMeter / CHIPS.need), ready = cf >= 1 && !S.rain.active;
    setStyle('chipH', els.chipFill, 'height', (cf * 56).toFixed(1) + 'px');
    els.chipGauge.classList.toggle('ready', ready);
    set('chipText', S.rain.active ? 'SPOOKY!' : ready ? 'READY! PRESS' : `GHOST CHIPS ${Math.floor(cf * 100)}%`);
    els.rainOverlay.classList.toggle('on', S.rain.active);
    const F = S.fever;
    if (F) {
      const fp = F.active ? (F.t / FEVER.duration) * 100 : (F.meter / FEVER.max) * 100;
      setStyle('feverW', els.feverBar, 'width', Math.min(100, Math.max(0, fp)).toFixed(1) + '%');
      els.feverGauge.classList.toggle('on', F.active);
      els.feverEdge.classList.toggle('on', F.active);
      set('feverText', F.active ? `🔥 FEVER ${F.t.toFixed(1)}s` : `FEVER ${Math.floor(fp)}%`);
    }
    splatT = Math.max(0, splatT - dt);
    els.splat.style.opacity = Math.min(1, splatT / 0.45).toFixed(2);
  }

  function gameOver(S, res, meta) {
    const score = res ? res.score : 0;
    const ws = wavesSurvived(S);
    set('overTitle', 'YEAH, NAH…');
    const joke = OVER_JOKES[(ws + S.level) % OVER_JOKES.length];
    set('overSub', `${S.layout.name}: ${joke}`);
    set('overScore', `SCORE ${score.toLocaleString()}${res && res.isBest ? ' · NEW BEST!' : ''}`);
    let mvpTxt = '—';
    if (S.stats.byTag) {
      const top = Object.entries(S.stats.byTag).sort((a, b) => b[1] - a[1])[0];
      if (top) mvpTxt = `${TRAP_TAG[top[0]] || WEAPON_TAG[top[0]] || top[0]} (${top[1]})`;
    }
    const extra = S.mode === 'daily' && res ? `<span>Daily Best</span><b>${res.dailyBest.toLocaleString()}</b><span>Daily Streak</span><b>🔥 ${res.streak}</b>` : S.mode === 'endless' ? `<span>Mode</span><b>Endless</b>` : `<span>Level reached</span><b>${S.level}</b>`;
    const consTxt = res && res.consolationTinnies ? `<span>Consolation Tinnies</span><b>+${res.consolationTinnies} 🍺</b>` : '';
    set('overStats', `${extra}<span>Waves survived</span><b>${ws}</b><span>Pests sorted</span><b>${S.stats.kills}</b><span>Yeeted into the compost</span><b>${S.stats.yeets}</b><span>MVP</span><b>${mvpTxt}</b><span>Best combo streak</span><b>${S.combo.best}</b>${consTxt}`, true);
    if (els.overAch) {
      const achHtml = res && res.newAch && res.newAch.length ? res.newAch.map((a) => `<span>🎖️ ${a.name} (+${a.reward} 🍺)</span>`).join('') : '';
      const goal = meta ? nextGoal(meta) : null;
      const goalHtml = goal ? `<span>🎯 Next: ${goal.name} (${goal.cur}/${goal.target} ${goal.unit} · +${goal.reward} 🍺)</span>` : '';
      els.overAch.innerHTML = achHtml + goalHtml;
    }
    if (els.overWbBtn && meta) {
      const canBuy = WORKBENCH_PERKS.some((p) => (meta.perks[p.id] || 0) < p.max && meta.tinnies >= p.costs[meta.perks[p.id] || 0]);
      els.overWbBtn.hidden = !canBuy;
      if (canBuy) els.overWbBtn.textContent = `🔧 Workbench Upgrade Ready! (${meta.tinnies} 🍺)`;
    }
  }

  function showBoon(S) {
    const ids = S.boonOffer || [];
    set('boonTitle', `WAVE ${S.wave} SORTED — PICK A BOON`);
    els.boonGrid.innerHTML = ids.map((id, i) => {
      const b = BOONS.find((x) => x.id === id);
      const rank = S.boons[id] || 0;
      const rankTxt = b.instant ? 'Instant' : `Rank ${rank + 1}/${b.max}`;
      return `<button class="boon-card" data-act="pickBoon" data-idx="${i}"><div class="boon-ico">${b.icon}</div><div class="boon-name">${b.name}</div><div class="boon-desc">${b.desc} · ${rankTxt}</div><div class="boon-key">Press ${i + 1}</div></button>`;
    }).join('');
    const owned = Object.entries(S.boons || {}).map(([id, r]) => { const b = BOONS.find((x) => x.id === id); return b ? `${b.icon} ${b.name}${r > 1 ? ` ×${r}` : ''}` : ''; }).filter(Boolean);
    set('boonOwned', owned.length ? `Active this run: ${owned.join(' · ')}` : 'First upgrade of the run!');
  }

  function renderTitle(meta) {
    const today = dateKey();
    const d = meta.daily[today];
    set('titleTinnies', String(meta.tinnies));
    set('titleDaily', d ? `✓ ${d.best.toLocaleString()} · 🔥${meta.streak}` : `🔥 ${meta.streak}`);
    set('titleEndless', `Best: W${meta.endlessBest}`);
  }

  function renderRecords(meta) {
    els.recScores.innerHTML = meta.scores.length
      ? meta.scores.map((s, i) => `<li><span>#${i + 1} ${s.mode === 'daily' ? '📅' : s.mode === 'endless' ? '♾️' : '🏠'} L${s.level} W${s.wave} (${s.date})</span><b>${s.score.toLocaleString()}</b></li>`).join('')
      : '<li><span>No runs recorded yet — get stuck in!</span><b>—</b></li>';
    set('recSummary', `Lifetime: ${meta.life.runs} runs · ${meta.life.kills} sorted · ${meta.life.yeets} yeeted · Endless Best W${meta.endlessBest} · Streak 🔥${meta.streak}`);
    els.recOutfits.innerHTML = OUTFITS.map((o) => {
      const ok = outfitUnlocked(meta, o);
      const sel = meta.outfit === o.id;
      const req = o.unlock ? (ACHIEVEMENTS.find((a) => a.id === o.unlock)?.name || o.unlock) : 'Starter';
      return `<button class="outfit-card ${sel ? 'sel' : ''} ${ok ? '' : 'locked'}" data-act="pickOutfit" data-outfit="${o.id}" ${ok ? '' : 'disabled'}><div class="outfit-sw"><i style="background:${o.shirt}"></i><i style="background:${o.shorts}"></i><i style="background:${o.cap}"></i><i style="background:${o.trim}"></i></div><b>${o.name}</b><span>${sel ? 'Equipped' : ok ? 'Click to equip' : `🔒 ${req}`}</span></button>`;
    }).join('');
    const done = Object.keys(meta.ach).length;
    set('recAchCount', `(${done}/${ACHIEVEMENTS.length})`);
    els.recAch.innerHTML = ACHIEVEMENTS.map((a) => {
      const ok = !!meta.ach[a.id];
      return `<div class="ach-row ${ok ? 'done' : ''}"><div><b>${ok ? '✅' : '🔒'} ${a.name}</b><span>${a.desc}</span></div><b>+${a.reward} 🍺</b></div>`;
    }).join('');
  }

  function showLevelClear(S, meta) {
    const t = S.levelRating || 1;
    const wonCampaign = S.mode !== 'endless' && S.level === 8;
    set('clearTitle', wonCampaign ? '🏆 CAMPAIGN VICTORY — BACH SAVED!' : `LEVEL ${S.level} SORTED!`);
    set('clearSub', wonCampaign ? `Council Inspection defeated! Earned ${t} Golden Tinnies — push into Endless Victory Lap (L9+) or cash out!` : `${S.layout.name} defended — earned ${t} Golden Tinn${t > 1 ? 'ies' : 'y'}!`);
    set('clearTinnies', '🍺'.repeat(Math.min(6, t)) + '☆'.repeat(Math.max(0, 5 - t)));
    set('clearStats', `<span>Beers left</span><b>${S.fridge}/${S.fridgeMax}</b><span>Clear time</span><b>${Math.round(S.levelElapsed)}s</b><span>Golden Tinnies</span><b>+${t}</b><span>Total Bank</span><b>${meta.tinnies} 🍺</b>`, true);
    set('clearBank', String(meta.tinnies));
  }

  function renderWorkbench(meta) {
    set('titleTinnies', String(meta.tinnies));
    set('wbTinnies', String(meta.tinnies));
    set('clearBank', String(meta.tinnies));
    els.wbGrid.innerHTML = WORKBENCH_PERKS.map((p) => {
      const rank = meta.perks[p.id] || 0;
      const maxed = rank >= p.max;
      const cost = maxed ? 0 : p.costs[rank];
      const canBuy = !maxed && meta.tinnies >= cost;
      return `<div class="perk-card"><h4><span>${p.name}</span><span>${rank}/${p.max}</span></h4><p>${p.desc}</p><button class="btn ${canBuy ? 'btn-primary' : ''}" data-act="buyPerk" data-perk="${p.id}" ${canBuy ? '' : 'disabled'}>${maxed ? 'MAXED' : `Upgrade (${cost} 🍺)`}</button></div>`;
    }).join('');
  }

  const tbFs = root.querySelector('.tb-fs');
  const tbLand = root.querySelector('.tb-land');
  function setFullscreen(on) {
    const label = on ? 'On' : 'Off';
    set('fsTitleState', label);
    set('fsPauseState', label);
    if (tbFs) tbFs.classList.toggle('on', !!on);
  }
  function setLandscape(on) {
    set('landState', on ? 'On' : 'Off');
    if (tbLand) tbLand.classList.toggle('on', !!on);
  }
  function setVibrate(on) {
    set('vibState', on ? 'On' : 'Off');
  }

  function syncSettings({ sensScale, invertY, fov, sfxVol, musicVol }) {
    if (sensScale !== undefined) {
      if (setInputs.sens) setInputs.sens.value = String(sensScale);
      set('setSensVal', `${sensScale.toFixed(1)}×`);
      set('sensState', `${sensScale.toFixed(1)}×`);
    }
    if (invertY !== undefined) {
      set('setInvYVal', invertY ? 'On' : 'Off');
      set('invYState', invertY ? 'On' : 'Off');
    }
    if (fov !== undefined) {
      if (setInputs.fov) setInputs.fov.value = String(Math.round(fov));
      set('setFovVal', `${Math.round(fov)}°`);
    }
    if (sfxVol !== undefined) {
      const pct = Math.round(sfxVol * 100);
      if (setInputs.sfxVol) setInputs.sfxVol.value = String(pct);
      set('setSfxVal', `${pct}%`);
    }
    if (musicVol !== undefined) {
      const pct = Math.round(musicVol * 100);
      if (setInputs.musicVol) setInputs.musicVol.value = String(pct);
      set('setMusicVal', `${pct}%`);
    }
  }

  return { show, callout, banner, toast, floater, hurt, update, gameOver, showLevelClear, renderWorkbench, showBoon, renderTitle, renderRecords, syncSettings, speech, splat, commentary, setFullscreen, setLandscape, setVibrate, els, slots, dismissHint() { els.controlHint.classList.toggle('mini'); } };
}
