// BACH ATTACK! — entry point / controller.
//
//   input (DOM) ──► controller (this file) ──cmd──► sim (fixed 60 Hz, pure JS) ──state/events──► view (three.js)
//                                                                                          └──► hud (DOM) / audio
// The sim never sees the DOM or three.js; the view never writes sim state. Hooks for tests: window.__game,
// ?autostart=1 (skip title), ?drag=1 (force drag-orbit mode), ?seed=N.
import { Raycaster, Vector2, Vector3 } from 'three';
import { createSim, blankCmd } from './sim/index.js';
import { createFixedStep } from './sim/loop.js';
import { createScene } from './render/scene.js';
import { createPost } from './render/post.js';
import { createFX } from './render/fx.js';
import { createView } from './render/view.js';
import { createInput } from './input.js';
import { createTouchControls } from './touch.js';
import { createGamepad } from './gamepad.js';
import { createAudio } from './audio.js';
import { createHUD } from './hud.js';
import { createCommentator } from './commentator.js';
import { createFullscreen } from './fullscreen.js';
import { createHaptics } from './haptics.js';
import { CAMERA, TRAPS, WORKBENCH_PERKS, OUTFITS } from './contracts.js';
import { loadMeta, saveMeta, dailySeed, dateKey, checkAchievements, finalizeRun, shareText, outfitUnlocked } from './meta.js';

const meta = loadMeta();

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('c');
const uiRoot = document.getElementById('ui');

let gfx;
try { gfx = createScene(canvas); } catch (err) {
  document.querySelector('.boot-msg').textContent = 'WebGL is unavailable — this game needs a GPU-enabled browser.';
  throw err;
}
const { renderer, scene, camera } = gfx;
const post = createPost(renderer, scene, camera, params);
const randomSeed = () => ((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0) || 1;
const sim = createSim({ seed: +(params.get('seed') || randomSeed()), classic: !!params.get('classic'), gen: !!params.get('gen'), perks: meta.perks });
const fx = createFX(scene);
const audio = createAudio();
const hud = createHUD(uiRoot);
const commentator = createCommentator({ onCall: (name, text) => hud.commentary(text, name) });
const view = createView({ scene, camera, fx, audio, hud, onFridgeSteal: () => gfx.openFridge() });
const input = createInput(canvas);
const fullscreen = createFullscreen({
  onChange: (active) => {
    uiRoot.classList.toggle('fs-on', active);
    gfx.resize();
    post.resize();
    hud.setFullscreen(active);
  },
  onLandscapeChange: (on) => {
    hud.setLandscape(on);
  },
  onUnsupported: (why) => {
    if (why === 'standalone') hud.toast('Already running in fullscreen mode');
    else if (why === 'ios') hud.toast('Tap Share → Add to Home Screen for fullscreen');
    else hud.toast('Fullscreen blocked by browser');
  },
});
async function toggleLandscapeMode() {
  const res = await fullscreen.toggleLandscape();
  if (!fullscreen.landscape) { hud.toast('Landscape Lock: Off'); return; }
  if (res.locked) hud.toast('Landscape Mode: Locked');
  else if (window.innerWidth < window.innerHeight) hud.toast('Rotate your device sideways for landscape mode');
  else hud.toast('Landscape Lock: On (active in fullscreen)');
}
const touch = createTouchControls({ uiRoot, input, params, getBuild: () => ctl.build, onFullscreen: () => fullscreen.toggle(), onLandscape: toggleLandscapeMode, onPause: pause });
const haptics = createHaptics({ onChange: (on) => hud.setVibrate(on) });
const gamepad = createGamepad({ input, hud, getState: () => state, getBuild: () => ctl.build });
if (params.get('drag')) input.forceMode('drag');

commentator.setMuted(audio.muted);
commentator.setVolume(audio.sfxVolume);
const ctl = { yaw: sim.state.layout.playerSpawn.yaw, pitch: 12, build: false, trap: 0, rot: 0 };
let invertY = params.get('invy') === '1' ? true : params.get('invy') === '0' ? false : (() => { try { return localStorage.getItem('bach.invY') === '1'; } catch { return false; } })();
const SENS_STEPS = [0.5, 1.0, 1.5, 2.0];
let sensScale = (() => { try { const v = parseFloat(localStorage.getItem('bach.sens')); return Number.isFinite(v) && v >= 0.4 && v <= 2.5 ? v : 1.0; } catch { return 1.0; } })();
let fovSetting = (() => { try { const v = parseFloat(localStorage.getItem('bach.fov')); return Number.isFinite(v) && v >= 55 && v <= 90 ? v : CAMERA.fov; } catch { return CAMERA.fov; } })();
function applyFov(v) {
  fovSetting = Math.max(55, Math.min(90, Math.round(v)));
  try { localStorage.setItem('bach.fov', String(fovSetting)); } catch {}
  camera.userData.userFov = fovSetting;
  const aspect = Math.max(1, window.innerWidth) / Math.max(1, window.innerHeight);
  camera.userData.baseFov = aspect < 1 ? fovSetting / Math.max(0.66, Math.sqrt(aspect)) : fovSetting;
  camera.fov = camera.userData.baseFov;
  camera.updateProjectionMatrix();
}
applyFov(fovSetting);
function toggleInvertY() { invertY = !invertY; try { localStorage.setItem('bach.invY', invertY ? '1' : '0'); } catch {} hud.syncSettings({ invertY }); hud.toast(invertY ? 'Invert Y-Axis: On' : 'Invert Y-Axis: Off'); }
function cycleSens() {
  sensScale = SENS_STEPS[(SENS_STEPS.indexOf(sensScale) + 1) % SENS_STEPS.length];
  try { localStorage.setItem('bach.sens', String(sensScale)); } catch {}
  hud.syncSettings({ sensScale });
  hud.toast(`Mouse Sensitivity: ${sensScale.toFixed(1)}×`);
}
hud.syncSettings({ sensScale, invertY, fov: fovSetting, sfxVol: audio.sfxVolume, musicVol: audio.musicVolume });
let restartAt = 0;
let cmd = blankCmd();
let state = 'title', overTimer = 0, place = null;

const fixed = createFixedStep({
  hz: 60, maxSteps: 4,
  step: (h) => {
    sim.step(h, cmd);
    // edge-triggered actions are consumed by the first step that sees them
    cmd.jump = cmd.dash = cmd.swap = cmd.place = cmd.sell = cmd.upgrade = cmd.startWave = cmd.altFire = cmd.chips = cmd.nextLevel = false;
  },
});

// ------------------------------------------------------------------ state machine
let pausedAt = 0, modalAt = 0;
function setState(s) {
  if (s !== state && s !== 'playing') modalAt = performance.now();
  state = s;
  hud.show(s === 'playing' ? 'playing' : s);
  input.enabled = s === 'playing';
  touch.setPlaying(s === 'playing');
  canvas.style.cursor = s === 'playing' && input.mode === 'lock' ? 'none' : s === 'playing' && input.mode === 'drag' ? 'crosshair' : 'default';
}
function startGame() {
  audio.init();
  commentator.unlock();
  audio.levelMusic();
  setState('playing');
  if (touch.enabled && fullscreen.landscape && fullscreen.supported && !fullscreen.active) fullscreen.enter();
  input.requestLock();
  hud.banner('BUILD YOUR DEFENCES', touch.enabled ? 'Tap [X BUILD] to place traps · Tap SEND WAVE when ready' : 'Protect the beer fridge · B or 1–9 to place traps · G to send wave 1', '#ffd21f');
}
function pause() {
  if (state !== 'playing') return;
  pausedAt = performance.now();
  setState('paused');
  if (document.pointerLockElement) input.releaseLock();
}
function resume() {
  if (state !== 'paused' || performance.now() - pausedAt < 450) return;
  audio.init();
  commentator.unlock();
  setState('playing');
  if (touch.enabled && fullscreen.landscape && fullscreen.supported && !fullscreen.active) fullscreen.enter();
  input.requestLock();
}
let wbReturn = 'title', lastRunRes = null;
function applyCurrentOutfit() { view.setOutfit(OUTFITS.find((o) => o.id === meta.outfit) || OUTFITS[0]); }
function startMode(mode) {
  const s = mode === 'daily' ? dailySeed() : (params.get('seed') ? +params.get('seed') : randomSeed());
  sim.reset(meta.perks, s, mode); view.reset(); fixed.reset(); commentator.reset();
  cmd = blankCmd();
  Object.assign(ctl, { yaw: sim.state.layout.playerSpawn.yaw, pitch: 12, build: false, trap: 0, rot: 0 });
  overTimer = 0; lastRunRes = null;
  audio.init();
  commentator.unlock();
  audio.levelMusic();
  setState('playing');
  if (touch.enabled && fullscreen.landscape && fullscreen.supported && !fullscreen.active) fullscreen.enter();
  input.requestLock();
  if (mode === 'daily') hud.banner(`DAILY CHALLENGE · ${dateKey()}`, 'Same maze for everyone today — one shot at glory!', '#3fd0ff');
  else if (mode === 'endless') hud.banner('ENDLESS SURVIVAL', 'Waves never stop — dairy restocks every 5 waves!', '#ffd21f');
  else hud.banner('BUILD YOUR DEFENCES', 'Press B or 1–9 to place traps · G to send the first wave', '#ffd21f');
}
function pickBoon(idx) {
  if (state !== 'boon') return;
  sim.chooseBoon(idx);
  audio.init(); audio.play('combo', 2, 0.05);
  setState('playing');
  if (touch.enabled && fullscreen.landscape && fullscreen.supported && !fullscreen.active) fullscreen.enter();
  input.requestLock();
}
function restart(fixedSeed) {
  const mode = sim.state.mode || 'campaign';
  const nextSeed = fixedSeed !== undefined ? fixedSeed : (mode === 'daily' ? dailySeed() : (params.get('seed') ? undefined : randomSeed()));
  sim.reset(meta.perks, nextSeed, mode); view.reset(); fixed.reset(); commentator.reset();
  cmd = blankCmd();
  Object.assign(ctl, { yaw: sim.state.layout.playerSpawn.yaw, pitch: 12, build: false, trap: 0, rot: 0 });
  overTimer = 0; lastRunRes = null;
  audio.init();
  commentator.unlock();
  audio.levelMusic();
  setState('playing');
  if (touch.enabled && fullscreen.landscape && fullscreen.supported && !fullscreen.active) fullscreen.enter();
  input.requestLock();
  hud.banner('BUILD YOUR DEFENCES', touch.enabled ? 'Tap [X BUILD] to place traps · Tap SEND WAVE when ready' : 'Press B or 1–9 to place traps · G to send the first wave', '#ffd21f');
}

input.onLockLost = (byTab) => { if (!byTab && state === 'playing') pause(); };
input.onLockRetry = () => hud.toast('Click the game again to capture the mouse');
input.onModeChange = (m) => {
  hud.toast(m === 'touch' ? 'Touch Controls active — left stick moves, drag to aim' : m === 'drag' ? 'Mouse lock unavailable — Right-Drag to orbit, aim follows the cursor' : 'Mouse Look mode — click the game to capture the mouse');
  setState(state);
};

uiRoot.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  const slot = e.target.closest('[data-slot]');
  if (slot && state === 'playing') { const idx = +slot.dataset.slot; if (ctl.build && ctl.trap === idx) ctl.build = false; else { ctl.build = true; ctl.trap = idx; } return; }
  if (!b) return;
  if (state !== 'playing' && state !== 'title' && performance.now() - modalAt < 650) return;
  const a = b.dataset.act;
  if (a === 'start') startGame();
  else if (a === 'daily') startMode('daily');
  else if (a === 'endless') startMode('endless');
  else if (a === 'resume') resume();
  else if (a === 'restart') restart();
  else if (a === 'retrySeed') restart(sim.state.seed);
  else if (a === 'menu') { hud.renderTitle(meta); setState('title'); }
  else if (a === 'share' && lastRunRes) {
    const txt = shareText(sim.state, lastRunRes);
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(() => hud.toast('Result copied to clipboard!'), () => hud.toast('Copy failed — check console'));
    else hud.toast('Result ready in console');
  }
  else if (a === 'pickBoon') pickBoon(+b.dataset.idx);
  else if (a === 'records') { wbReturn = state; hud.renderRecords(meta); setState('records'); }
  else if (a === 'recBack') { setState(wbReturn); }
  else if (a === 'pickOutfit') {
    const o = OUTFITS.find((x) => x.id === b.dataset.outfit);
    if (o && outfitUnlocked(meta, o)) { meta.outfit = o.id; saveMeta(meta); applyCurrentOutfit(); hud.renderRecords(meta); hud.toast(`Equipped ${o.name}`); }
  }
  else if (a === 'mute') audio.init(), audio.toggleMute();
  else if (a === 'music') audio.init(), audio.toggleMusic();
  else if (a === 'mode') input.forceMode(input.mode === 'lock' ? 'drag' : 'lock');
  else if (a === 'touch') touch.setEnabled(!touch.enabled);
  else if (a === 'hudmin') touch.setHudMin(!touch.hudMin);
  else if (a === 'fullscreen') fullscreen.toggle();
  else if (a === 'landscape') toggleLandscapeMode();
  else if (a === 'vibrate') hud.toast(haptics.toggle() ? 'Vibration: On' : 'Vibration: Off');
  else if (a === 'sens') cycleSens();
  else if (a === 'invy') toggleInvertY();
  else if (a === 'dismissHint') hud.dismissHint();
  else if (a === 'chips' && state === 'playing') cmd.chips = true;
  else if (a === 'workbench') { wbReturn = state; hud.renderWorkbench(meta); setState('workbench'); }
  else if (a === 'wbBack') { setState(wbReturn); }
  else if (a === 'settings') { wbReturn = state; hud.syncSettings({ sensScale, invertY, fov: fovSetting, sfxVol: audio.sfxVolume, musicVol: audio.musicVolume }); setState('settings'); }
  else if (a === 'setBack') { setState(wbReturn); }
  else if (a === 'nextLevel' && state === 'levelClear') { sim.setPerks(meta.perks); sim.nextLevel(); setState('playing'); input.requestLock(); }
  else if (a === 'buyPerk') {
    const pid = b.dataset.perk, P = WORKBENCH_PERKS.find((x) => x.id === pid);
    const rank = meta.perks[pid] || 0;
    if (P && rank < P.max && meta.tinnies >= P.costs[rank]) {
      meta.tinnies -= P.costs[rank]; meta.perks[pid] = rank + 1; saveMeta(meta);
      sim.setPerks(meta.perks); hud.renderWorkbench(meta); hud.renderTitle(meta);
      audio.init(); audio.play('combo', rank + 1, 0.05);
    }
  }
});

uiRoot.addEventListener('input', (e) => {
  const inp = e.target.closest('[data-set]');
  if (!inp) return;
  const k = inp.dataset.set, v = parseFloat(inp.value);
  if (!Number.isFinite(v)) return;
  if (k === 'sens') {
    sensScale = Math.max(0.4, Math.min(2.5, v));
    try { localStorage.setItem('bach.sens', String(sensScale)); } catch {}
    hud.syncSettings({ sensScale });
  } else if (k === 'fov') {
    applyFov(v);
    hud.syncSettings({ fov: fovSetting });
  } else if (k === 'sfxVol') {
    audio.init();
    const s = audio.setSfxVolume(v / 100);
    commentator.setVolume(s);
    hud.syncSettings({ sfxVol: s });
  } else if (k === 'musicVol') {
    audio.init();
    const m = audio.setMusicVolume(v / 100);
    hud.syncSettings({ musicVol: m });
  }
});

// ------------------------------------------------------------------ per-frame controller
const raycaster = new Raycaster();
const ndc = new Vector2();
const camFwd = new Vector3();
function handleKeys(inp) {
  const p = inp.pressed;
  if (p.has('F11')) { fullscreen.toggle(); }
  if (p.has('KeyM')) { audio.init(); audio.toggleMute(); commentator.setMuted(audio.muted); }
  if (p.has('KeyV')) hud.toast(commentator.toggle() ? 'Commentator on' : 'Commentator off');
  if (p.has('KeyN')) { audio.init(); hud.toast(audio.toggleMusic() ? 'Music on — chur' : 'Music off'); }
  if (p.has('Backspace') && state !== 'title') {
    if (state === 'playing' && sim.state.t > 5 && performance.now() - restartAt > 2500) {
      restartAt = performance.now();
      hud.toast('Press Backspace again to restart');
      return;
    }
    restart(); return;
  }
  if (state === 'over') { if (p.has('Enter') || p.has('NumpadEnter')) restart(); return; }
  if (state === 'boon') {
    if (p.has('Digit1') || p.has('Numpad1')) pickBoon(0);
    else if (p.has('Digit2') || p.has('Numpad2')) pickBoon(1);
    else if (p.has('Digit3') || p.has('Numpad3')) pickBoon(2);
    return;
  }
  if (state === 'records') { if (p.has('Escape')) setState(wbReturn); return; }
  if (state === 'levelClear') { if (p.has('Enter') || p.has('NumpadEnter')) { sim.setPerks(meta.perks); sim.nextLevel(); setState('playing'); input.requestLock(); } return; }
  if (state === 'workbench') { if (p.has('Escape')) setState(wbReturn); return; }
  if (state === 'settings') { if (p.has('Escape')) setState(wbReturn); return; }
  if (state === 'paused') { if (p.has('KeyP') || p.has('Escape')) resume(); return; }
  if (state === 'title') { if (p.has('Enter')) startGame(); return; }
  // playing
  if (p.has('Escape') || p.has('KeyP')) { pause(); return; }
  if (p.has('Tab')) input.releaseLock();
  if (p.has('KeyB')) ctl.build = !ctl.build;
  TRAPS.forEach((t, i) => {
    const hit = t.key === '-' ? (p.has('Minus') || p.has('NumpadSubtract')) : (p.has('Digit' + t.key) || p.has('Numpad' + t.key));
    if (hit) { if (ctl.build && ctl.trap === i) ctl.build = false; else { ctl.build = true; ctl.trap = i; } }
  });
  if (p.has('KeyR')) ctl.rot = (ctl.rot + 1) % 12;
  if (p.has('KeyX') && ctl.build) cmd.sell = true;
  if (p.has('KeyU') && ctl.build) cmd.upgrade = true;
  if (p.has('KeyG')) {
    if (input.down('ShiftLeft') || input.down('ShiftRight')) sim.startWave({ spicy: true });
    else cmd.startWave = true;
  }
  if (p.has('KeyF')) cmd.chips = true;
  if (p.has('KeyQ') || p.has('SwapWep')) cmd.swap = true;
  if (p.has('RecenterLook')) { ctl.yaw = sim.state.player.yaw; ctl.pitch = 12; haptics.pulse(18, true); }
  if (p.has('Space')) cmd.jump = true;
  if (p.has('ShiftLeft') || p.has('ShiftRight')) cmd.dash = true;
  if (p.has('KeyE') && ctl.build) cmd.upgrade = true;
  if (p.has('Mouse0') && ctl.build) cmd.place = true;
  if (p.has('Mouse2')) { if (ctl.build) cmd.sell = true; else if (input.mode === 'drag') cmd.altFire = true; }
  if (inp.wheel) { if (ctl.build) ctl.trap = (ctl.trap + (inp.wheel > 0 ? 1 : TRAPS.length - 1)) % TRAPS.length; else cmd.swap = true; }
}

function frame(dt) {
  gamepad.poll(dt);
  const inp = input.consume();
  handleKeys(inp);
  const S = sim.state;
  if (state === 'playing') {
    // look: yaw from mouse X; pitch is the camera's elevation (+ = looking down), clamped -35..+65
    const sens = CAMERA.sens * sensScale;
    ctl.yaw -= inp.dx * sens;
    ctl.pitch = Math.min(CAMERA.pitchMax, Math.max(CAMERA.pitchMin, ctl.pitch + inp.dy * (invertY ? -1 : 1) * sens * 57.3));
    // camera-relative movement (keyboard + touch stick + paired gamepad stick)
    let f = (input.down('KeyW') || input.down('ArrowUp') ? 1 : 0) - (input.down('KeyS') || input.down('ArrowDown') ? 1 : 0) + input.stick.y + gamepad.stick.y;
    let r = (input.down('KeyD') || input.down('ArrowRight') ? 1 : 0) - (input.down('KeyA') || input.down('ArrowLeft') ? 1 : 0) + input.stick.x + gamepad.stick.x;
    const mag = Math.hypot(f, r);
    if (mag > 1) { f /= mag; r /= mag; }
    const sy = Math.sin(ctl.yaw), cy = Math.cos(ctl.yaw);
    cmd.mx = -sy * f + cy * r; cmd.mz = -cy * f - sy * r; cmd.strafe = r;
    const canShoot = input.mode === 'drag' || input.mode === 'touch' || input.locked;
    cmd.fire = (canShoot && (input.mouse(0) || input.touchFire) || gamepad.fire) && !ctl.build;
    cmd.altHold = (canShoot && (input.mouse(2) || input.touchAlt) || gamepad.altHold) && !ctl.build;
    cmd.build = ctl.build; cmd.trap = ctl.trap; cmd.rot = ctl.rot;
  } else { cmd.mx = cmd.mz = cmd.strafe = 0; cmd.fire = false; cmd.altHold = false; }

  // aim ray: screen centre (mouse look) or through the cursor (drag fallback)
  let rx = innerWidth / 2, ry = innerHeight / 2;
  if (input.mode === 'drag') { rx = input.cursorX; ry = input.cursorY; }
  ndc.set((rx / innerWidth) * 2 - 1, -(ry / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const ro = raycaster.ray.origin, rd = raycaster.ray.direction;
  cmd.rayO.x = ro.x; cmd.rayO.y = ro.y; cmd.rayO.z = ro.z;
  cmd.rayD.x = rd.x; cmd.rayD.y = rd.y; cmd.rayD.z = rd.z;
  if (input.mode === 'drag') {
    const h = sim.raycastAll(cmd.rayO, cmd.rayD, 150);
    cmd.aimYaw = Math.atan2(-(h.x - S.player.x), -(h.z - S.player.z));
  } else cmd.aimYaw = ctl.yaw;

  // dramatic slow-mo while the Rain of Chips is called in + micro-hitstop on heavy impacts
  if (typeof frame.hitstop !== 'number') frame.hitstop = 0;
  frame.hitstop = Math.max(0, frame.hitstop - dt);
  const R = sim.state.rain, timeScale = frame.hitstop > 0 ? 0.12 : (R.active && R.t < 0.55 ? 0.3 : 1);
  const alpha = state === 'playing' ? fixed.advance(dt * timeScale) : 1;
  audio.setIntensity(S.phase === 'wave');
  audio.duck(state === 'paused' || state === 'over');
  commentator.duck(state === 'paused');
  place = ctl.build && state !== 'title' ? sim.queryPlacement(cmd.rayO, cmd.rayD, ctl.trap, ctl.rot) : null;

  const events = sim.drainEvents();
  view.handle(events, S);
  for (const e of events) commentator.onEvent(e, S.t); // game time, so bursts respect slow-mo and frame rate
  for (const e of events) {
    if (e.type === 'playerHurt' || e.type === 'splat') haptics.pulse([45, 25, 45], true);
    else if (e.type === 'chipsStart') haptics.pulse([25, 25, 50], true);
    else if (e.type === 'fire') haptics.pulse(e.w === 'fizz' ? 22 : 36);
    else if (e.type === 'yeet' || e.type === 'kill') haptics.pulse(18);
    if (e.type === 'hit' && e.crit) frame.hitstop = Math.max(frame.hitstop, 0.025);
    if (e.type === 'uteDestroyed' || (e.type === 'kill' && (e.etype === 'boss' || e.etype === 'ute'))) frame.hitstop = Math.max(frame.hitstop, 0.045);
    if (e.type === 'endlessTinny') { meta.tinnies += e.reward || 1; saveMeta(meta); hud.toast(`♾️ Endless Wave ${e.wave}: +${e.reward || 1} 🍺!`); }
    if (e.type === 'lost') { overTimer = 1.6; audio.play('lose'); lastRunRes = finalizeRun(meta, S); hud.gameOver(S, lastRunRes, meta); hud.renderTitle(meta); hud.renderWorkbench(meta); }
    if (e.type === 'levelClear') {
      meta.tinnies += e.tinnies || 1;
      const got = checkAchievements(meta, S, { levelsCleared: S.levelsCleared, rating: S.levelRating });
      saveMeta(meta);
      for (const a of got) hud.toast(`🎖️ ${a.name} (+${a.reward} 🍺)`);
      hud.showLevelClear(S, meta); hud.renderTitle(meta); setState('levelClear');
      if (document.pointerLockElement) input.releaseLock();
    }
    if (e.type === 'boonOffer' && state === 'playing') { hud.showBoon(S); setState('boon'); if (document.pointerLockElement) input.releaseLock(); }
    if (e.type === 'levelStart') { audio.levelMusic(); ctl.yaw = S.layout.playerSpawn.yaw; ctl.pitch = 14; ctl.build = false; }
  }
  if (overTimer > 0) { overTimer -= dt; if (overTimer <= 0 && state === 'playing') { setState('over'); if (document.pointerLockElement) input.releaseLock(); } }

  view.update(dt, S, ctl, place, alpha);
  if (state === 'title') view.titleCamera(dt, S); else view.updateCamera(dt, S, ctl, alpha);
  if (params.get('cam')) { const c = params.get('cam').split(',').map(Number); camera.position.set(c[0], c[1], c[2]); camera.lookAt(c[3], c[4], c[5]); }
  gfx.update(dt, S);
  fx.update(dt, S, camera);
  if (state !== 'title') {
    touch.sync(S, ctl);
    hud.update(dt, S, {
      build: ctl.build, trap: ctl.trap, rot: ctl.rot, place, reticleX: rx, reticleY: ry, hitMark: view.hitMark,
      mode: input.mode, locked: input.locked, muted: audio.muted, touch: touch.enabled, hudMin: touch.hudMin, invertY, sensScale, project, trapPrice: sim.trapCost,
    });
  }
  post.update(dt);
  post.render();
}

const pv = new Vector3();
function project(x, y, z) {
  pv.set(x, y, z).project(camera);
  if (pv.z > 1) return null;
  return { x: (pv.x * 0.5 + 0.5) * innerWidth, y: (-pv.y * 0.5 + 0.5) * innerHeight };
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  try { frame(dt); } catch (err) { console.error(err); (window.__errors ||= []).push(String(err && err.stack || err)); }
  requestAnimationFrame(loop);
}

applyCurrentOutfit();
hud.renderWorkbench(meta);
hud.renderTitle(meta);
hud.show('title');
audio.titleMusic(); // starts on the first click/key (browser autoplay rules)
document.getElementById('boot').classList.add('done');
setTimeout(() => document.getElementById('boot').remove(), 500);
hud.setFullscreen(fullscreen.active);
hud.setLandscape(fullscreen.landscape);
hud.setVibrate(haptics.enabled);
uiRoot.classList.toggle('fs-on', fullscreen.active);
window.__game = { sim, input, touch, gamepad, fullscreen, haptics, ctl, view, audio, commentator, get state() { return state; }, get invertY() { return invertY; }, toggleInvertY, startGame, restart, pause, resume, camera };
if (params.get('autostart')) startGame();
requestAnimationFrame(loop);
