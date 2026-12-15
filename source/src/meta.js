// Persistent player profile (localStorage): Golden Tinnies + workbench perks, lifetime stats, local Hall of Fame,
// Daily Challenge records + streak, Endless best, achievements and the unlocked wardrobe. Pure JS, no DOM beyond storage.
import { WORKBENCH_PERKS, ACHIEVEMENTS, OUTFITS, WAVES_PER_LEVEL, LEVEL_BLUEPRINTS } from './contracts.js';

const META_KEY = 'bach.meta';

export function loadMeta() {
  const def = {
    tinnies: 0, perks: { shrapnel: 0, trapCd: 0, fizzMax: 0, cheapCade: 0, chipsLen: 0, extraBeer: 0, critEdge: 0 },
    life: { runs: 0, kills: 0, yeets: 0, combos: 0 },
    scores: [], // top 10 { score, mode, date, level, wave }
    daily: {}, // dateKey -> { best, attempts }
    streak: 0, lastDaily: '',
    endlessBest: 0,
    ach: {}, // id -> unlock date
    outfit: 'classic',
  };
  try {
    const raw = JSON.parse(localStorage.getItem(META_KEY) || 'null');
    if (raw && typeof raw === 'object') {
      if (Number.isFinite(raw.tinnies) && raw.tinnies >= 0) def.tinnies = Math.floor(raw.tinnies);
      if (raw.perks && typeof raw.perks === 'object') {
        for (const p of WORKBENCH_PERKS) {
          const v = raw.perks[p.id];
          if (Number.isFinite(v)) def.perks[p.id] = Math.max(0, Math.min(p.max, Math.floor(v)));
        }
      }
      if (raw.life && typeof raw.life === 'object') for (const k of Object.keys(def.life)) if (Number.isFinite(raw.life[k])) def.life[k] = raw.life[k];
      if (Array.isArray(raw.scores)) def.scores = raw.scores.filter((s) => s && Number.isFinite(s.score)).slice(0, 10);
      if (raw.daily && typeof raw.daily === 'object') def.daily = raw.daily;
      if (Number.isFinite(raw.streak)) def.streak = raw.streak;
      if (typeof raw.lastDaily === 'string') def.lastDaily = raw.lastDaily;
      if (Number.isFinite(raw.endlessBest)) def.endlessBest = raw.endlessBest;
      if (raw.ach && typeof raw.ach === 'object') def.ach = raw.ach;
      if (typeof raw.outfit === 'string' && OUTFITS.some((o) => o.id === raw.outfit)) def.outfit = raw.outfit;
    }
  } catch {}
  return def;
}

export function saveMeta(meta) { try { localStorage.setItem(META_KEY, JSON.stringify(meta)); } catch {} }

// ------------------------------------------------------------------ daily challenge
const pad = (n) => String(n).padStart(2, '0');
export function dateKey(d = new Date()) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
export function dailySeed(key = dateKey()) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) { h ^= key.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 999999937) + 1;
}
function yesterdayKey() { const d = new Date(); d.setDate(d.getDate() - 1); return dateKey(d); }

// ------------------------------------------------------------------ scoring
export function wavesSurvived(S) {
  if (S.mode === 'endless') return S.wave;
  let total = S.wave;
  for (let lv = 1; lv < S.level; lv++) {
    const bp = LEVEL_BLUEPRINTS[lv - 1];
    total += bp ? bp.waves : WAVES_PER_LEVEL;
  }
  return total;
}
export function runScore(S) {
  const st = S.stats;
  return Math.round(st.kills * 10 + st.yeets * 25 + st.combos * 15 + S.combo.best * 40 + wavesSurvived(S) * 150 + (S.levelsCleared || 0) * 1000 + Math.max(0, S.fridge) * 20);
}

// ------------------------------------------------------------------ achievements
// r = { level, levelsCleared, rating, comboBest, endlessWave, boonsPicked, dailyDone }, L = lifetime incl. this run
const ACH_TEST = {
  firstClear: (r) => r.levelsCleared >= 1,
  lvl3: (r) => r.level >= 3,
  perfect: (r) => r.rating >= 5,
  combo10: (r) => r.comboBest >= 10,
  combo25: (r) => r.comboBest >= 25,
  yeet100: (r, L) => L.yeets >= 100,
  kills1000: (r, L) => L.kills >= 1000,
  endless10: (r) => r.endlessWave >= 10,
  endless25: (r) => r.endlessWave >= 25,
  daily1: (r) => r.dailyDone,
  streak3: (r, L, m) => m.streak >= 3,
  boons5: (r) => r.boonsPicked >= 5,
  runs10: (r, L) => L.runs >= 10,
};

function runFacts(S, extra = {}) {
  return {
    level: S.level, levelsCleared: S.levelsCleared || 0, rating: S.levelRating || 0, comboBest: S.combo.best,
    endlessWave: S.mode === 'endless' ? S.wave : 0, boonsPicked: S.boonsPicked || 0, dailyDone: false, ...extra,
  };
}

// returns newly unlocked achievements (and grants their tinnies). committed=true when life stats already include the run
export function checkAchievements(meta, S, extra = {}, committed = false) {
  const r = runFacts(S, extra);
  const L = committed ? meta.life : {
    runs: meta.life.runs + 1, kills: meta.life.kills + S.stats.kills, yeets: meta.life.yeets + S.stats.yeets, combos: meta.life.combos + S.stats.combos,
  };
  const got = [];
  for (const a of ACHIEVEMENTS) {
    if (meta.ach[a.id]) continue;
    const t = ACH_TEST[a.id];
    if (t && t(r, L, meta)) { meta.ach[a.id] = dateKey(); meta.tinnies += a.reward; got.push(a); }
  }
  return got;
}

export function outfitUnlocked(meta, o) { return !o.unlock || !!meta.ach[o.unlock]; }

// ------------------------------------------------------------------ end of run bookkeeping
// returns { score, isBest, rank, dailyBest, newAch[], streak }
export function finalizeRun(meta, S) {
  const score = runScore(S);
  meta.life.runs++;
  meta.life.kills += S.stats.kills; meta.life.yeets += S.stats.yeets; meta.life.combos += S.stats.combos;
  const today = dateKey();
  const prevTop = meta.scores.length ? meta.scores[0].score : 0;
  meta.scores.push({ score, mode: S.mode, date: today, level: S.level, wave: wavesSurvived(S) });
  meta.scores.sort((a, b) => b.score - a.score);
  meta.scores = meta.scores.slice(0, 10);
  const rank = meta.scores.findIndex((s) => s.score === score && s.date === today) + 1;
  let dailyBest = 0, dailyDone = false;
  if (S.mode === 'daily') {
    dailyDone = true;
    const d = meta.daily[today] || { best: 0, attempts: 0 };
    d.attempts++; d.best = Math.max(d.best, score); meta.daily[today] = d; dailyBest = d.best;
    if (meta.lastDaily !== today) { meta.streak = meta.lastDaily === yesterdayKey() ? meta.streak + 1 : 1; meta.lastDaily = today; }
    // keep the daily table small
    const keys = Object.keys(meta.daily).sort();
    while (keys.length > 30) delete meta.daily[keys.shift()];
  }
  if (S.mode === 'endless') meta.endlessBest = Math.max(meta.endlessBest, S.wave);
  const wSurv = wavesSurvived(S);
  const consolationTinnies = S.phase === 'lost' ? Math.floor(wSurv / 3) : 0;
  if (consolationTinnies > 0) meta.tinnies += consolationTinnies;
  const newAch = checkAchievements(meta, S, { dailyDone }, true);
  saveMeta(meta);
  return { score, isBest: score > prevTop, rank, dailyBest, newAch, streak: meta.streak, consolationTinnies };
}

export function nextGoal(meta) {
  const candidates = [
    { id: 'yeet100', cur: meta.life.yeets, target: 100, unit: 'yeets' },
    { id: 'kills1000', cur: meta.life.kills, target: 1000, unit: 'pests sorted' },
    { id: 'runs10', cur: meta.life.runs, target: 10, unit: 'runs' },
    { id: 'endless10', cur: meta.endlessBest || 0, target: 10, unit: 'Endless waves' },
    { id: 'endless25', cur: meta.endlessBest || 0, target: 25, unit: 'Endless waves' },
  ];
  let best = null;
  for (const c of candidates) {
    if (meta.ach[c.id]) continue;
    const pct = Math.min(0.99, c.cur / c.target);
    if (!best || pct > best.pct) {
      const a = ACHIEVEMENTS.find((x) => x.id === c.id);
      best = { name: a ? a.name : c.id, cur: c.cur, target: c.target, unit: c.unit, pct, reward: a ? a.reward : 1 };
    }
  }
  return best;
}

export function shareText(S, res) {
  const modeName = S.mode === 'daily' ? `Daily ${dateKey()}` : S.mode === 'endless' ? 'Endless Survival' : 'Campaign';
  const beers = Math.max(0, Math.min(5, Math.round((Math.max(0, S.fridge) / S.fridgeMax) * 5)));
  const lines = [
    `🍺 BACH ATTACK! — ${modeName}`,
    `🏆 Score ${res.score.toLocaleString()}${S.mode === 'endless' ? ` · Wave ${S.wave}` : ` · Lvl ${S.level} Wave ${Math.min(S.wave + 1, WAVES_PER_LEVEL)}`}`,
    `🐦 ${S.stats.kills} sorted · 🗑️ ${S.stats.yeets} yeeted · 🔗 ×${S.combo.best} best combo`,
    `${'🍺'.repeat(beers)}${'⬛'.repeat(5 - beers)} beers left`,
  ];
  if (S.mode === 'daily' && res.streak > 1) lines.push(`🔥 ${res.streak}-day streak`);
  lines.push('Reckon you can do better? Yeah, nah.');
  return lines.join('\n');
}
