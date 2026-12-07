// Android / touch-screen overlay controls: twin-stick look + movement + action buttons.
// Uses PointerEvents with pointerId tracking so left move stick, right camera pad, look-drag, and buttons work simultaneously.
import { TRAPS, CHIPS } from './contracts.js';

const LOOK_SENS = 1.4;
const CAM_PAN_SPEED = 11.5; // continuous pan speed when holding the camera pad near its rim
const DEADZONE = 0.12;

export function createTouchControls({ uiRoot, input, params, getBuild, onFullscreen, onLandscape, onPause }) {
  const q = (s) => uiRoot.querySelector(s);
  const layer = q('[data-bind="touchLayer"]');
  const lookEl = q('[data-bind="touchLook"]');
  const stickEl = q('[data-bind="touchStick"]');
  const knobEl = q('[data-bind="stickKnob"]');
  const camEl = q('[data-bind="touchCam"]');
  const camKnob = q('[data-bind="camKnob"]');
  const btns = {};
  for (const b of layer.querySelectorAll('[data-tact]')) btns[b.dataset.tact] = b;

  const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches;
  const pTouch = params.get('touch');
  let enabled = pTouch === '1' ? true : pTouch === '0' ? false : hasTouch;
  let hudMin = false, playing = false;

  let stickPtr = null, stickCx = 0, stickCy = 0, stickMax = 44;
  let camPtr = null, camCx = 0, camCy = 0, camMax = 36, camLastX = 0, camLastY = 0;
  let camStartX = 0, camStartY = 0, camDownAt = 0, camLastTapAt = 0, camHoldTimer = 0, camRecentered = false;
  const camVec = { x: 0, y: 0 };
  let lookPtr = null, lookX = 0, lookY = 0;
  let firePtr = null, fireLastX = 0, fireLastY = 0, ltHeld = false, rtAt = 0, ltAt = 0;

  function resetAll() {
    stickPtr = null; camPtr = null; lookPtr = null; firePtr = null; ltHeld = false;
    clearTimeout(camHoldTimer); camHoldTimer = 0; camRecentered = false;
    input.stick.x = 0; input.stick.y = 0;
    camVec.x = 0; camVec.y = 0;
    input.touchFire = false; input.touchAlt = false;
    knobEl.style.transform = '';
    camKnob.style.transform = '';
    for (const b of Object.values(btns)) b.classList.remove('active');
  }

  function updateLayer() {
    layer.hidden = !enabled || !playing;
  }

  function setEnabled(on) {
    enabled = !!on;
    updateLayer();
    uiRoot.classList.toggle('touch-on', enabled);
    if (enabled) {
      input.forceMode('touch');
    } else {
      resetAll();
      if (input.mode === 'touch') {
        const lockOk = !!(document.getElementById('c')?.requestPointerLock && 'pointerLockElement' in document);
        input.forceMode(lockOk ? 'lock' : 'drag');
      }
    }
  }

  // ---- virtual left thumbstick (movement) ----
  function updateStick(cx, cy) {
    let dx = cx - stickCx, dy = cy - stickCy;
    const dist = Math.hypot(dx, dy);
    if (dist > stickMax) { dx = (dx / dist) * stickMax; dy = (dy / dist) * stickMax; }
    knobEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    const nx = dx / stickMax, ny = dy / stickMax;
    const mag = Math.hypot(nx, ny);
    if (mag < DEADZONE) { input.stick.x = 0; input.stick.y = 0; }
    else {
      const s = (mag - DEADZONE) / (1 - DEADZONE);
      input.stick.x = (nx / mag) * s;
      input.stick.y = -(ny / mag) * s; // up on screen = +forward
    }
  }

  stickEl.addEventListener('pointerdown', (e) => {
    if (!enabled || !input.enabled || stickPtr !== null) return;
    e.preventDefault(); e.stopPropagation();
    stickPtr = e.pointerId;
    try { stickEl.setPointerCapture(e.pointerId); } catch {}
    const r = stickEl.getBoundingClientRect();
    stickCx = r.left + r.width / 2;
    stickCy = r.top + r.height / 2;
    stickMax = Math.max(28, r.width * 0.4);
    updateStick(e.clientX, e.clientY);
  });
  stickEl.addEventListener('pointermove', (e) => {
    if (e.pointerId !== stickPtr) return;
    e.preventDefault();
    updateStick(e.clientX, e.clientY);
  });
  const endStick = (e) => {
    if (e.pointerId !== stickPtr) return;
    stickPtr = null;
    input.stick.x = 0; input.stick.y = 0;
    knobEl.style.transform = '';
  };
  stickEl.addEventListener('pointerup', endStick);
  stickEl.addEventListener('pointercancel', endStick);

  // ---- dedicated right camera control pad (swipe + edge-hold continuous pan) ----
  function updateCamPad(cx, cy) {
    let dx = cx - camCx, dy = cy - camCy;
    const dist = Math.hypot(dx, dy);
    if (dist > camMax) { dx = (dx / dist) * camMax; dy = (dy / dist) * camMax; }
    camKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
    const nx = dx / camMax, ny = dy / camMax;
    const mag = Math.hypot(nx, ny);
    if (mag < 0.45) { camVec.x = 0; camVec.y = 0; }
    else {
      const s = (mag - 0.45) / 0.55;
      camVec.x = (nx / mag) * s;
      camVec.y = (ny / mag) * s;
    }
  }

  function triggerCamRecenter() {
    if (camRecentered) return;
    camRecentered = true;
    clearTimeout(camHoldTimer); camHoldTimer = 0;
    input.press('RecenterLook');
    camEl.classList.add('recenter');
    setTimeout(() => camEl.classList.remove('recenter'), 220);
  }

  camEl.addEventListener('pointerdown', (e) => {
    if (!enabled || !input.enabled || camPtr !== null) return;
    e.preventDefault(); e.stopPropagation();
    camPtr = e.pointerId;
    camLastX = camStartX = e.clientX; camLastY = camStartY = e.clientY;
    camDownAt = performance.now(); camRecentered = false;
    try { camEl.setPointerCapture(e.pointerId); } catch {}
    const r = camEl.getBoundingClientRect();
    camCx = r.left + r.width / 2;
    camCy = r.top + r.height / 2;
    camMax = Math.max(22, r.width * 0.38);
    updateCamPad(e.clientX, e.clientY);
    const inCenter = Math.hypot(e.clientX - camCx, e.clientY - camCy) <= camMax * 0.65;
    if (inCenter) {
      clearTimeout(camHoldTimer);
      camHoldTimer = setTimeout(() => {
        if (camPtr !== null && Math.hypot(camLastX - camStartX, camLastY - camStartY) < 10) triggerCamRecenter();
      }, 1500);
    }
  });
  camEl.addEventListener('pointermove', (e) => {
    if (e.pointerId !== camPtr) return;
    e.preventDefault();
    const ddx = e.clientX - camLastX, ddy = e.clientY - camLastY;
    camLastX = e.clientX; camLastY = e.clientY;
    input.addLook(ddx * LOOK_SENS, ddy * LOOK_SENS);
    updateCamPad(e.clientX, e.clientY);
    if (Math.hypot(e.clientX - camStartX, e.clientY - camStartY) >= 10) {
      clearTimeout(camHoldTimer); camHoldTimer = 0;
    }
  });
  const endCam = (e) => {
    if (e.pointerId !== camPtr) return;
    clearTimeout(camHoldTimer); camHoldTimer = 0;
    camPtr = null;
    camVec.x = 0; camVec.y = 0;
    camKnob.style.transform = '';
  };
  camEl.addEventListener('pointerup', endCam);
  camEl.addEventListener('pointercancel', endCam);

  // ---- open-screen camera look drag zone (also works anywhere not hitting buttons/sticks) ----
  lookEl.addEventListener('pointerdown', (e) => {
    if (!enabled || !input.enabled || lookPtr !== null) return;
    e.preventDefault();
    lookPtr = e.pointerId;
    lookX = e.clientX; lookY = e.clientY;
    try { lookEl.setPointerCapture(e.pointerId); } catch {}
  });
  lookEl.addEventListener('pointermove', (e) => {
    if (e.pointerId !== lookPtr) return;
    e.preventDefault();
    const ddx = e.clientX - lookX, ddy = e.clientY - lookY;
    lookX = e.clientX; lookY = e.clientY;
    input.addLook(ddx * LOOK_SENS, ddy * LOOK_SENS);
  });
  const endLook = (e) => {
    if (e.pointerId === lookPtr) lookPtr = null;
  };
  lookEl.addEventListener('pointerup', endLook);
  lookEl.addEventListener('pointercancel', endLook);

  // ---- action buttons ----
  const tapMap = {
    jump: 'Space',
    dash: 'ShiftLeft',
    swap: 'SwapWep',
    build: 'KeyB',
    rot: 'KeyR',
    upgrade: 'KeyU',
    wave: 'KeyG',
    pause: 'KeyP',
  };

  for (const [act, btn] of Object.entries(btns)) {
    if (act === 'fullscreen' || act === 'landscape' || act === 'pause') {
      btn.addEventListener('click', (e) => {
        if (!enabled || !input.enabled) return;
        e.preventDefault(); e.stopPropagation();
        if (act === 'fullscreen') onFullscreen && onFullscreen();
        else if (act === 'landscape') onLandscape && onLandscape();
        else if (onPause) onPause();
        else input.press('KeyP');
      });
      continue;
    }
    btn.addEventListener('pointerdown', (e) => {
      if (!enabled || !input.enabled) return;
      e.preventDefault(); e.stopPropagation();
      btn.classList.add('active');
      try { btn.setPointerCapture(e.pointerId); } catch {}
      const now = performance.now();
      if (act === 'fire') {
        firePtr = e.pointerId;
        fireLastX = e.clientX; fireLastY = e.clientY;
        if (getBuild()) input.press('Mouse0');
        else {
          rtAt = now;
          input.touchFire = true;
          if (ltHeld || now - ltAt < 140) input.press('KeyF');
        }
      } else if (act === 'lt') {
        if (getBuild()) input.press('KeyX');
        else {
          ltAt = now;
          ltHeld = true; input.touchAlt = true; input.press('Mouse2');
          if (input.touchFire || now - rtAt < 140) input.press('KeyF');
        }
      } else if (act === 'hud') {
        setHudMin(!hudMin);
      } else if (tapMap[act]) {
        input.press(tapMap[act]);
      }
    });
    if (act === 'fire') {
      // drag on the FIRE button to aim while shooting with one thumb
      btn.addEventListener('pointermove', (e) => {
        if (e.pointerId !== firePtr || getBuild()) return;
        e.preventDefault();
        const ddx = e.clientX - fireLastX, ddy = e.clientY - fireLastY;
        fireLastX = e.clientX; fireLastY = e.clientY;
        input.addLook(ddx * LOOK_SENS, ddy * LOOK_SENS);
      });
    }
    const releaseBtn = (e) => {
      btn.classList.remove('active');
      if (act === 'fire' && e.pointerId === firePtr) {
        firePtr = null;
        input.touchFire = false;
      } else if (act === 'lt') {
        ltHeld = false;
        input.touchAlt = false;
      }
    };
    btn.addEventListener('pointerup', releaseBtn);
    btn.addEventListener('pointercancel', releaseBtn);
  }

  function setHudMin(on) {
    hudMin = !!on;
    uiRoot.classList.toggle('hud-min', hudMin);
    if (btns.hud) btns.hud.classList.toggle('on', hudMin);
  }

  function setPlaying(on) {
    playing = !!on;
    if (!playing) resetAll();
    updateLayer();
  }

  function sync(S, ctl) {
    if (!enabled) return;
    if (camPtr !== null && (camVec.x || camVec.y)) {
      input.addLook(camVec.x * CAM_PAN_SPEED, camVec.y * CAM_PAN_SPEED);
    }
    const b = ctl.build;
    uiRoot.classList.toggle('build-on', b);
    btns.fire.querySelector('span').textContent = b ? 'PLACE' : 'FIRE';
    btns.fire.classList.toggle('build', b);
    btns.lt.querySelector('span').textContent = b ? 'SELL' : 'ALT';
    btns.lt.classList.toggle('sell', b);
    btns.build.classList.toggle('on', b);
    btns.rot.hidden = !b || TRAPS[ctl.trap].dirs <= 1;
    btns.upgrade.hidden = !b;
    btns.wave.hidden = S.phase !== 'build';
    const chipsReady = S.chipMeter >= CHIPS.need && !S.rain.active && !b;
    btns.fire.classList.toggle('chips-ready', chipsReady);
    btns.lt.classList.toggle('chips-ready', chipsReady);
    btns.dash.classList.toggle('cd', S.player.dashCd > 0);
  }

  setEnabled(enabled);
  return {
    get enabled() { return enabled; },
    get hudMin() { return hudMin; },
    setEnabled,
    setPlaying,
    setHudMin,
    reset: resetAll,
    sync,
  };
}
