# Iteration 3 Review, Blind Checks, & Dragon Gate Audit

**Tag / Target:** `iter-3`  
**Date:** 2026-12-11  
**Focus:** `512×512` Procedural PBR Textures, Swirl Portals & Swandri Couch, Hero 3/4 Title Camera, Gully Seam & Sky Exposure Fix, Unified Settings Modal (Sensitivity, Invert-Y, FOV, SFX & Music Volume), Pooled White Hit-Flashes & Micro Screen-Shake, `120 s` Real-GPU Perf Verification.

---

## Automated Gate Summary (`docs/iteration/evidence/iter-3/gates.json` + Dragon Re-Audit)

| Gate | Verdict | Observed Result |
|---|---|---|
| **G1 Build & Bundle** | **PASS** | `999.1 KB` (`1,023,058 B` < `2 MB` budget), identical single-file bundle copied cleanly to root `index.html`; `offlineBootOk: true` (note `<link rel="icon" href="data:,">` is a 6-byte favicon placeholder, zero media `data:` blobs) |
| **G2 Clean Run** | **PASS** | Headless Chrome real-GPU boot (`1280×720`, `1920×1080`, `844×390` mobile, offline boot) — zero console/page/runtime errors (`errs: []`) |
| **G3 Sim Suite** | **PASS** | `soak.mjs` (exited `0`, 0 NaNs), `stucktest.mjs` (`ALL CHECKS PASSED`), `levels.mjs 40` (`40/40 generated levels OK`) |
| **G4 Playtest (20 seeds)** | **PASS** | `l1ClearRate: 0.90`, `l3ClearRate: 0.70`, `l5ClearRate: 0.40`, `idleOutcome: "lost L1 W2"`, `firstTimerSurvivedW1: true`, `anyNaN: false`, `anySoftLock: false`, `onePlanTest.fixedPlanMaxCleared: 1` |
| **G5 Performance (`120 s`)** | **PASS** | `ANGLE (AMD, AMD Radeon 780M Graphics Direct3D11)` (`isSwiftShader: false`), `perfSec: 120`, `frames: 7951`, `avgMs: 15.09` (`66.3 FPS <= 16.7 ms`), `p99Ms: 24.3` (`<= 33 ms`) |
| **G6 Method Split** | **PASS** | `0` external CDN `<script>`/`<link>` tags in `index.html`; `0` `three`/`document`/`window` tokens in `source/src/sim/` |
| **G7 Docs Sync** | **PASS** | Dragon flagged 4 `README.md` mismatches (Bazza gear description, `~980 KB` vs `~1.0 MB`, L8 2-wave mention, `tools/` listing, `Hoist` label) + Endless restock banner (`10` vs `5` in `main.js:157`); all resolved before final build & tag |

---

## Independent Blind Perception & Comparison Tests

### 1. Blind A/B & Same-Game Comparison (`iter-0` Set X vs `iter-3` Set Y)
- **Same Game?** **Yes — 100% unmistakably the same game** (identical bach yard silhouette, weatherboard bach `"THE BACH EST. 1969"`, sunken gully, carport, 11-slot hotbar, fridge objective, and 14 pests).
- **Character Preservation:** **Bazza** and **Shaggy Shaman** (`KAWHAKI SPIRITS!`, `POUNAMU SHIELD!`, green dome) confirmed completely intact.
- **Preference:** **Set Y (`iter-3`) overwhelmingly preferred** — fixed south-yard hero `title.png` framing, visible recessed gully depth, cross-mullioned blue glass windows, dual-ring swirl portals, fixed ground-level `pose-fridge.png` framing, dark-pill readability behind subtitles/hints, Swandri plaid couch, and locked slot progression badges (`🔒 L2`–`L5`).

### 2. Blind Icon Test (`iter-3/shots/icons.png`)
- **Result:** **7 / 13 strictly clean** at a glance (`#1` fizzy bottle, `#2` meat pie, `#5` BBQ plate, `#6` spread jar, `#9` lightning bolt, `#10` gumboot, `#11` timber barricade), **3 / 13 mostly clean** (`#3` wet slick, `#8` chilly bin, `#12` clothesline), and **3 / 13 glance-ambiguous** at 48 px (`#4` jandal vs blue badge/gem, `#7` wire gate vs envelope, `#13` small laser kiwi bird silhouette).

### 3. Where-Is-This Test (`title.png`, `hud-1080p.png`, `hud-mobile.png`, `strings.txt`)
- **Result:** Unmistakably **New Zealand (Aotearoa)** (`32` distinct NZ terms, `2.13` per 20 s; coastal bach, pōhutukawa, cabbage trees, Buzzy Bee, Swandri, jandals, No. 8 wire, Ghost Chips, Laser Kiwi, Mangawhai, Te Reo callouts).
- **Minor tone polish noted:** `'Armored'` US spelling in mutator text (`Armoured`), generic cartoon lines on `mower`/`hedgehog` (`SONIC MODE!`), and `"Big Yeet Energy"` internet slang alongside traditional Kiwi vernacular.

---

## 7-Reviewer Council Evaluation (`CRITERIA.md`)

Prompt weighted total formula: `(C1*15 + C2*20 + C3*15 + C4*15 + C5*15 + C6*10 + C7*10) / 10`.  
*(Note: With `CRITERIA.md`'s 20/20/20/10/10/10/10 weights, the same median scores equal **85.0 / 100**.)*

| Reviewer | C1 (15%) | C2 (20%) | C3 (15%) | C4 (15%) | C5 (15%) | C6 (10%) | C7 (10%) | Weighted Total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **Bear** (Mechanics & Systems) | 9 | 8 | 9 | 8 | 9 | 8 | 8 | **84.5** |
| **Cat** (Visual Art & UX) | 9 | 8 | 9 | 8 | 8 | 7 | 8 | **82.0** |
| **Owl** (Performance & Build) | 9 | 9 | 9 | 8 | 9 | 8 | 8 | **86.5** |
| **Puppy** (First-Time & Accessibility) | 9 | 8 | 9 | 8 | 9 | 8 | 9 | **85.5** |
| **Rabbit** (Comedy & Kiwi Voice) | 8 | 8 | 9 | 8 | 9 | 8 | 8 | **83.0** |
| **Wolf** (Balance & Progression) | 8 | 8 | 8 | 7 | 9 | 8 | 8 | **80.0** |
| **Simon** (Overall Product Critic) | 8 | 8 | 9 | 8 | 9 | 8 | 8 | **83.0** |
| **Council Median** | **9** | **8** | **9** | **8** | **9** | **8** | **8** | **84.5 / 100** |

**Progression Summary:**
- **Iter-1:** `45.0 / 100` (C1=6, C2=3, C3=5, C4=3, C5=5, C6=4, C7=5)
- **Iter-2:** `71.0 / 100` (C1=8, C2=7, C3=8, C4=7, C5=7, C6=6, C7=6)
- **Iter-3:** `84.5 / 100` (C1=9, C2=8, C3=9, C4=8, C5=9, C6=8, C7=8) — **+39.5 points above Iter-1**, target `>= 80 / 100` achieved across ALL 7 individual reviewers (`min = 80.0`, `max = 86.5`).

---

## Dragon Final Audit & Follow-Up Resolution

1. **`DECISIONS.md` Hard Compliance:**
   - **Bazza** (`cap/mullet/sunnies/CHUR tee/BAZZA 08/Swandri/shorts/Red Band gumboots`) & `OUTFITS` preserved **100% untouched**.
   - **Shaggy Shaman** (`shaman`, flax cloak, jade aura, `KAWHAKI SPIRITS!`, `POUNAMU SHIELD!`, freeze sacrifice) preserved **100% untouched** (`R12` rejected).
   - **Ghost Chips** exact phrasing (`"You know I can't grab your ghost chips!"` & `"Do you still have that Ghost Chip Bro"`) verified verbatim in `view.js` & `hud.js`.
2. **Fixes Applied Right After Dragon Audit:**
   - Updated `README.md` (`~1.0 MB`, Bazza model accuracy, Level 8 2-wave mention, `Whirligig Clothesline AA`, `tools/` list including `botlib.mjs` & `poses.mjs`).
   - Updated `source/src/main.js` Endless start banner from `"every 10 waves"` to `"every 5 waves"` matching `sim/index.js` and `README.md`.
3. **Minor Non-Blocking Items Logged in `PARKED.md` / Post-Release Notes:**
   - `hdr`-free Preetham sky / instanced grass blade shading contrast & compost-pit water shader polish.
   - `Pause` screen deduplication of legacy `sens`/`invy` buttons (already cleanly exposed in `Settings`).
   - Multi-trap/pest unlock cadence smoothing beyond L5 and `Armoured` spelling in the `HEAVY METAL` mutator label.
