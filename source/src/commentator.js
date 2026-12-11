// The commentator: plays recorded call-outs in sfx/ (optional, next to index.html) or an energetic Kiwi speechSynthesis fallback.
//   double-kill              2 pests sorted within KILL_WINDOW of each other
//   multi-kill               3-5 pests in one burst
//   unstoppable              6+ pests in one burst, or Ghost Chips sorting 10+
//   dominating               25 pests in a row without losing a beer, or 3 waves in a row cleared with no beers lost
//   you-have-won-the-match   clearing a level
export const CLIPS = {
  'double-kill': { pri: 1, text: 'PAIR OF \'EM!', shout: 'Pair of em, bro!' },
  'multi-kill': { pri: 2, text: 'TRIPLE SORT!', shout: 'Chur! Multi sort!' },
  'unstoppable': { pri: 3, text: 'ABSOLUTE SCENES!', shout: 'Absolute scenes! Unstoppable!' },
  'dominating': { pri: 4, text: 'TOO GOOD, BRO!', shout: 'Too good bro! Mean as!' },
  'you-have-won-the-match': { pri: 5, text: 'TAKEN THE CUP!', shout: 'Taken the cup! Sorted, mate!' },
};
const KILL_WINDOW = 1.6;
const DOMINATE_STREAK = 25;

export function createCommentator({ onCall } = {}) {
  let enabled = true, muted = false, volume = 1;
  try { enabled = localStorage.getItem('bach.commentator') !== '0'; } catch {}
  const audio = {};
  for (const k of Object.keys(CLIPS)) { const a = new Audio(`sfx/${k}.mp3`); a.preload = 'auto'; audio[k] = a; }
  let playing = null, playingPri = 0, playingUntil = 0;
  let lastKill = -99, burst = 0, burstTier = 0, streak = 0, cleanWaves = 0, waveLeaked = false, lastDominate = -99;

  function speakKiwi(text) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      const u = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices?.() || [];
      const nz = voices.find((v) => /en-NZ/i.test(v.lang)) || voices.find((v) => /en-AU|en-GB/i.test(v.lang));
      if (nz) u.voice = nz;
      u.lang = 'en-NZ'; u.pitch = 0.78; u.rate = 1.12; u.volume = Math.max(0.1, Math.min(1, volume));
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
        a.currentTime = 0; a.volume = volume;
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
        burst = t - lastKill <= KILL_WINDOW ? burst + 1 : 1;
        lastKill = t;
        if (burst === 1) burstTier = 0;
        const tier = burst >= 6 ? 3 : burst >= 3 ? 2 : burst === 2 ? 1 : 0;
        if (tier > burstTier) { burstTier = tier; call(tier === 3 ? 'unstoppable' : tier === 2 ? 'multi-kill' : 'double-kill', t); }
        if (streak > 0 && streak % DOMINATE_STREAK === 0 && t - lastDominate > 15) { lastDominate = t; call('dominating', t); }
        break;
      }
      case 'fridge': streak = 0; waveLeaked = true; break;
      case 'waveStart': waveLeaked = false; break;
      case 'waveClear':
        cleanWaves = waveLeaked ? 0 : cleanWaves + 1;
        if (cleanWaves >= 3 && cleanWaves % 3 === 0 && t - lastDominate > 15) { lastDominate = t; call('dominating', t); }
        break;
      case 'chipsEnd': if (e.kills >= 10 && burstTier < 3) { burstTier = 3; call('unstoppable', t); } break;
      case 'levelClear': call('you-have-won-the-match', t); break;
      case 'lost': streak = 0; cleanWaves = 0; break;
    }
  }

  return {
    onEvent,
    reset() { playingUntil = 0; playingPri = 0; lastKill = -99; burst = 0; burstTier = 0; streak = 0; cleanWaves = 0; waveLeaked = false; lastDominate = -99; },
    get enabled() { return enabled; },
    toggle() { enabled = !enabled; try { localStorage.setItem('bach.commentator', enabled ? '1' : '0'); } catch {} if (!enabled && playing) playing.pause(); return enabled; },
    setMuted(m) { muted = m; if (m && playing) playing.pause(); },
    setVolume(v) { volume = Math.max(0, Math.min(1, v)); if (playing) playing.volume = volume; },
    duck(on) { volume = on ? Math.min(volume, 0.35) : 1; if (playing) playing.volume = volume; },
  };
}
