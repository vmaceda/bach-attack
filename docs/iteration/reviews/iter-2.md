# Iteration 2 Review & Council Evaluation

**Tag / Target:** `iter-2`  
**Date:** 2026-12-11  
**Focus:** Campaign Blueprints (L1–L8), Progression Pacing (C2), Balance Curve (C4), Kiwi Voice & Commentator (C3), Zero HUD Overlap (C6), Navigation Soft-Lock Fix.

---

## Automated Gate Summary (`docs/iteration/evidence/iter-2/gates.json`)

| Gate | Result | Notes |
|---|---|---|
| **G1 Build & Bundle** | PASS | `990.6 KB < 2048 KB`, copied cleanly to root `index.html` |
| **G2 Smoke** | PASS | Headless Chrome real-GPU boot, zero console/page errors |
| **G3 Sim Suite** | PASS | `soak.mjs`, `stucktest.mjs` (`ALL CHECKS PASSED`), `levels.mjs 40` (`40/40 OK`) |
| **G4 Playtest (20 seeds)** | PASS | `l1ClearRate: 0.90`, `l3ClearRate: 0.70`, `l5ClearRate: 0.40`, `idleOutcome: "lost L1 W2"`, `anyNaN: false`, `anySoftLock: false`, `onePlanTest.fixedPlanMaxCleared: 1` |
| **G5 Real-GPU Perf & Offline** | PASS | `ANGLE (AMD, AMD Radeon 780M Graphics Direct3D11)` (`isSwiftShader: false`), `avgMs: 13.67`, `p99Ms: 18.4`, `offlineBootOk: true` (20 s capture; 120 s capture scheduled for `iter-3`) |
| **G6 Method & Self-Contained** | PASS | `sim/` DOM/three-free, zero external CDN `<script>`/`<link>` URLs |
| **G7 Docs Sync** | PASS | `README.md` updated for `LEVEL_BLUEPRINTS`, Ute stats, Kiwi commentator lines & fallback |

---

## Independent Blind Perception Tests

### 1. Blind Icon Test (`iter-2/shots/icons.png`)
- **Clear at a glance:** `#2` pie, `#3` wet skid/puddle, `#5` sizzling BBQ plate, `#6` spread jar, `#9` lightning bolt, `#10` gumboot, `#11` wooden barricade.
- **Ambiguous at 48 px:** `#1` bottle (yellow cap/label), `#4` jandal (reads like blue gem/pill/surfboard at small scale), `#7` wire gate (`X` rectangle looks like an envelope), `#8` chilly bin (looks like boombox/cooler), `#12` clothesline AA, `#13` laser kiwi.

### 2. Where-Is-This Test (`title.png`, `hud-1080p.png`, `strings.txt`)
- **Result:** Unmistakably **New Zealand (Aotearoa)** (`32` distinct NZ terms, `2.13` per 20 s).
- **Remaining phrasing polish flagged:** `"Batch"` typo in L4/L7 level names (`Hot Water Beach Batch`, `Matakana Batch`), `"THE JOHNSONS'S"` double possessive, `"El in Pea"` vs `L&P` inconsistency in `README.md`, generic `"SONIC MODE!"` / `"GRIM CUTTER"` lines on hedgehog/mower, `"TRIPLE SORT"` noun usage, raw emoji in floater `'GLOOP! 👍'`, and *"Shreddin' the bach"* US surf slang.

---

## 7-Reviewer Council Scores (`CRITERIA.md`)

Weighted total formula: `(C1*15 + C2*20 + C3*15 + C4*15 + C5*15 + C6*10 + C7*10) / 10`.

| Reviewer | C1 (15%) | C2 (20%) | C3 (15%) | C4 (15%) | C5 (15%) | C6 (10%) | C7 (10%) | Weighted Total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Bear** (Mechanics & Systems) | 8 | 8 | 8 | 7 | 7 | 7 | 5 | **73.0** |
| **Cat** (Visual Art & UX) | 7 | 7 | 8 | 7 | 7 | 6 | 5 | **68.5** |
| **Owl** (Performance & Build) | 8 | 7 | 8 | 7 | 8 | 8 | 7 | **75.5** |
| **Puppy** (First-Time & Accessibility) | 7 | 7 | 8 | 7 | 7 | 6 | 7 | **70.5** |
| **Rabbit** (Comedy & Kiwi Voice) | 8 | 7 | 7 | 6 | 7 | 6 | 6 | **68.0** |
| **Wolf** (Balance & Progression) | 8 | 6 | 8 | 5 | 7 | 6 | 6 | **66.0** |
| **Simon** (Overall Product Critic) | 8 | 7 | 8 | 6 | 7 | 5 | 5 | **67.5** |
| **Council Median** | **8** | **7** | **8** | **7** | **7** | **6** | **6** | **71.0 / 100** |

**Progression vs Iteration 1:** **45.0 → 71.0 (+26.0 points)**; every criterion median is now `>= 6`.

---

## Key Defects Carried into Iteration 3 (Action List)

### Visual & Lighting (C7, High Priority)
1. **Giant untextured purple sofa/portal slab:** Right-bottom of `hud-1080p.png`, `hud-720p.png`, `hud-mobile.png`, `yaw-b.png` shows a huge flat purple/magenta stepped block; unexplained neon rings/posts (`pose-courtyard.png`) and primitive sphere wasp prop (`pose-carport.png`) look unfinished (`R14` portal & prop upgrade).
2. **`pose-fridge.png` framing & roof glare:** Camera sits on/over the corrugated iron roof looking away from the beer fridge, missing the objective (`capture.mjs` / `view.js` camera framing).
3. **White sky-gap seam & overexposed sky:** Horizon white void peeks under the right gully hedge (`hud-1080p.png`, `hud-720p.png`, `yaw-b.png`), and Preetham/bloom blows out the sky (`pose-carport.png`, `pose-deck.png`).
4. **Texture resolution & grass clipping:** Upgrade `textures.js` from `256` to `512`, tame grass height/placement (`R14`), add hero 3/4 `titleCamera` (`R14`), shrink/shorten seagull splat (`R14`), add pooled hit-flash & micro shake (`R16`).

### UX, HUD & Documentation Consistency (C5 / C6 / C3)
5. **Mobile HUD & touch-hint polish:** Remove desktop keyboard text (`B or 1-9`, `G`, `0% F`) from mobile `hud-mobile.png`, increase `GHOST CHIPS` sublabel readability, and prevent `.onboard-tip` from touching `BUILD YOUR DEFENCES` (`hud-mobile.png`).
6. **Desktop `hud-720p.png` & banner contrast:** Improve wave-banner subtitle contrast over bright sky, tighten long 3-line trap labels (`Whirligig Clothesline AA`), and move sensitivity/invert/FOV/audio sliders into a unified **Settings** screen (`R15`).
7. **Text & `README.md` cleanup:** Fix `"Batch"` → `"Bach"` on L4/L7 (`levelgen.js` / `contracts.js`), fix `"THE JOHNSONS'S"` → `"THE JOHNSONS'"`, remove raw emoji from floater `'GLOOP! 👍'`, sync `README.md` (`Shaken Can Bomb (30)` alt-fire vs `Leaf-blower`, `El in Pea Fizz Cannon`, trap/wave counts), and sharpen iconic trap/pest voice polish without altering Bazza or Shaggy Shaman.
8. **Balance & pacing cleanup (Wolf/Bear C2/C4):** Trim wave budget spikes (`beersLostByWave` `0 -> 15` / timeouts at L5), inspect trap/pest unlock spacing, and run full **120 s active-combat G5 perf** (`evidence.mjs iter-3 --perfSec 120`).
