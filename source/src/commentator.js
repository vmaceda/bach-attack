// The commentator: plays recorded call-outs in sfx/ (optional, next to index.html) or an energetic Kiwi speechSynthesis fallback.
//   first-blood              first pest sorted in a level
//   double-kill              2 pests sorted within KILL_WINDOW of each other
//   multi-kill               3-5 pests in one burst
//   ghost-chips              Ghost Chips super power activated
//   unstoppable              6-8 pests in one burst, or Ghost Chips sorting 10-11
//   boss-incoming            boss wave warning triggered
//   monster-kill             9+ pests in one burst, or Ghost Chips sorting 12+
//   dominating               25 pests in a row without losing a beer, or 3 waves in a row cleared with no beers lost
//   godlike                  50 pests in a row without losing a beer
//   you-have-won-the-match   clearing a level
//   chilly-bin-down          chilly bin emptied (match lost)
export const CLIPS = {
  'first-blood': { pri: 0, text: 'FIRST BLOOD!', shout: 'First blood!' },
  'double-kill': { pri: 1, text: 'DOUBLE ICE!', shout: 'Double Ice!' },
  'multi-kill': { pri: 2, text: 'MULTI SMOKE!', shout: 'Multi Smoke!' },
  'ghost-chips': { pri: 2, text: 'GHOST CHIPS!', shout: 'Ghost chips!' },
  'unstoppable': { pri: 3, text: 'UNSTOPPABLE, BRO!', shout: 'Unstoppable, bro!' },
  'boss-incoming': { pri: 3, text: 'BOSS INBOUND!', shout: 'Boss inbound!' },
  'monster-kill': { pri: 4, text: 'M-M-MONSTER SMOKE!', shout: 'M-M-Monster Smoke!' },
  'dominating': { pri: 4, text: 'DOMINATING, MATE!', shout: 'Dominating, mate!' },
  'godlike': { pri: 5, text: 'GODLIKE, BRO!', shout: 'Godlike, bro!' },
  'you-have-won-the-match': { pri: 6, text: 'TAKEN THE CUP!', shout: 'Taken the cup!' },
  'chilly-bin-down': { pri: 6, text: 'CHILLY BIN COOKED!', shout: 'Chilly bin cooked!' },
};
const KILL_WINDOW = 1.6;
const DOMINATE_STREAK = 25;
const GODLIKE_STREAK = 50;

export function createCommentator({ onCall } = {}) {
  let enabled = true, muted = false, baseVol = 1, ducked = false, unlocked = false;
  const effVol = () => (ducked ? Math.min(baseVol, 0.35) : baseVol);
  try { enabled = localStorage.getItem('bach.commentator') !== '0'; } catch {}
  const audio = {};
  for (const k of Object.keys(CLIPS)) { const a = new Audio(`sfx/${k}.wav`); a.preload = 'auto'; audio[k] = a; }
  let playing = null, playingPri = 0, playingUntil = 0;
  let lastKill = -99, burst = 0, burstTier = 0, streak = 0, cleanWaves = 0, waveLeaked = false, lastDominate = -99, firstBlood = false, lastBossWarn = -99;

  function speakKiwi(text) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices?.() || [];
      const nz = voices.find((v) => /en-NZ/i.test(v.lang)) || voices.find((v) => /en-AU|en-GB/i.test(v.lang));
      if (nz) u.voice = nz;
      u.lang = 'en-NZ'; u.pitch = 0.78; u.rate = 1.12; u.volume = Math.max(0.1, Math.min(1, effVol()));
      window.speechSynthesis.speak(u);
    } catch {}
  }

  function call(name, t) {
    const c = CLIPS[name];
    const busy = t < playingUntil;
    if (busy && c.pri <= playingPri) return false;
    if (playing && busy) { try { playing.pause(); playing.currentTime = 0; } catch {} }
    const a = audio[name];
    playing = a; playingPri = c.pri; playingUntil = t + (a.duration || 2.2);
    if (enabled && !muted) {
      try {
        a.muted = false; a.currentTime = 0; a.volume = effVol();
        const p = a.play();
        if (p && typeof p.catch === 'function') p.catch(() => speakKiwi(c.shout));
      } catch { speakKiwi(c.shout); }
    }
    if (enabled) onCall && onCall(name, c.text);
    return true;
  }

  function onEvent(e, t) {
    switch (e.type) {
      case 'kill': {
        streak++;
        if (!firstBlood) { firstBlood = true; call('first-blood', t); }
        burst = t - lastKill <= KILL_WINDOW ? burst + 1 : 1;
        lastKill = t;
        if (burst === 1) burstTier = 0;
        const tier = burst >= 9 ? 4 : burst >= 6 ? 3 : burst >= 3 ? 2 : burst === 2 ? 1 : 0;
        if (tier > burstTier) {
          burstTier = tier;
          call(tier === 4 ? 'monster-kill' : tier === 3 ? 'unstoppable' : tier === 2 ? 'multi-kill' : 'double-kill', t);
        }
        if (streak > 0 && streak % GODLIKE_STREAK === 0 && t - lastDominate > 15) { lastDominate = t; call('godlike', t); }
        else if (streak > 0 && streak % DOMINATE_STREAK === 0 && t - lastDominate > 15) { lastDominate = t; call('dominating', t); }
        break;
      }
      case 'fridge': streak = 0; waveLeaked = true; break;
      case 'waveStart': waveLeaked = false; break;
      case 'waveClear':
        cleanWaves = waveLeaked ? 0 : cleanWaves + 1;
        if (cleanWaves >= 3 && cleanWaves % 3 === 0 && t - lastDominate > 15) { lastDominate = t; call('dominating', t); }
        break;
      case 'chipsStart': call('ghost-chips', t); break;
      case 'chipsEnd':
        if (e.kills >= 12 && burstTier < 4) { burstTier = 4; call('monster-kill', t); }
        else if (e.kills >= 10 && burstTier < 3) { burstTier = 3; call('unstoppable', t); }
        break;
      case 'bossWarn':
        if (t - lastBossWarn > 20) { lastBossWarn = t; call('boss-incoming', t); }
        break;
      case 'levelStart': firstBlood = false; break;
      case 'levelClear': call('you-have-won-the-match', t); break;
      case 'lost': streak = 0; cleanWaves = 0; call('chilly-bin-down', t); break;
    }
  }

  return {
    onEvent,
    reset() { playingUntil = 0; playingPri = 0; lastKill = -99; burst = 0; burstTier = 0; streak = 0; cleanWaves = 0; waveLeaked = false; lastDominate = -99; firstBlood = false; lastBossWarn = -99; },
    get enabled() { return enabled; },
    toggle() { enabled = !enabled; try { localStorage.setItem('bach.commentator', enabled ? '1' : '0'); } catch {} if (!enabled && playing) playing.pause(); return enabled; },
    setMuted(m) { muted = m; if (m && playing) playing.pause(); },
    setVolume(v) { baseVol = Math.max(0, Math.min(1, v)); if (playing) playing.volume = effVol(); },
    duck(on) { if (on === ducked) return; ducked = on; if (playing) playing.volume = effVol(); },
    unlock() {
      if (unlocked) return;
      unlocked = true;
      for (const a of Object.values(audio)) {
        try {
          a.muted = true;
          const p = a.play();
          if (p && typeof p.then === 'function') {
            p.then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; });
          } else { a.pause(); a.currentTime = 0; a.muted = false; }
        } catch { a.muted = false; }
      }
    },
  };
}
