# BACH ATTACK! — Council Review (Iteration 1)

**Date:** 2026-12-11 · **Tag:** `iter-1` · **Baseline Target:** R1–R8 (First Five Minutes & Measuring Tools)
**Outcome:** **FAIL** (`45.0 / 100` — target `>= 80`, no criterion `< 6`, all 7 gates green). Iteration 1 focused on R1–R8; R9–R17 are scheduled for Iterations 2 and 3.

---

## Gates Table

| Gate | Status | Evidence (`iter-1/gates.json` & `shots/perf.json`) |
|---|---|---|
| G1 Build | **PASS** | `984.9 KB` (`< 2 MB`), zero `data:` blobs, copied to `index.html`; `offlineBootOk: true` (`music/` & `sfx/` 404). |
| G2 Clean run | **PASS** | `smoke.mjs` HTTP run exited `0`, `consoleErrors: []`, `pageErrors: []`, `errs: []`. |
| G3 Sims | **PASS** | `soak.mjs` ok, `stucktest.mjs` ok, `levels.mjs` `40/40`, zero NaNs / softlocks. |
| G4 Playtest | **PASS** | `l1ClearRate: 0.90` (`18/20`), `firstTimerSurvivedW1: true`, `idleLostByW3: true` (`lost L1 W2`), `lostOk/restartOk: true`. |
| G5 Performance | **PARTIAL** | Real GPU `AMD Radeon 780M Graphics` (`isSwiftShader: false`), `avgMs: 14.51 ms` (`<= 16.7`), `p99Ms: 18.4 ms` (`<= 33`), ran `20 s` (needs full `120 s` run for final G5). |
| G6 Method | **UNLOGGED** | Verified by `check.mjs` (`sim/` DOM/three-free) but missing explicit `gates.json` entry in `evidence.mjs`. |
| G7 Docs | **UNLOGGED** | `README.md` synced (R8), needs automated check entry in `gates.json`. |

### Blind Tests (`iter-1`)
- **48 px Icon Test (`shots/icons.png`):** **100% (13/13)** matched accurately (pass bar `>= 80%`).
- **Where-Is-This Test (`strings.txt`, `title.png`, `hud-720p.png`):** Unanimously identified **New Zealand (Aotearoa)** immediately.

---

## Scored Criteria (7 Independent Blind Reviewers)

| Criterion | Weight | Bear | Cat | Owl | Puppy | Rabbit | Wolf | Simon | **Median** | **Weighted** |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| C1 Fun in the first 5 min | 20 | 6 | 5 | 6 | 5 | 6 | 6 | 6 | **6** | 12.0 |
| C2 Level design & progression | 20 | 3 | 2 | 3 | 3 | 3 | 2 | 3 | **3** | 6.0 |
| C3 Kiwi humour & authenticity | 20 | 6 | 5 | 6 | 6 | 5 | 5 | 5 | **5** | 10.0 |
| C4 Challenge & balance | 10 | 4 | 3 | 3 | 3 | 4 | 3 | 4 | **3** | 3.0 |
| C5 Controls & feel | 10 | 5 | 4 | 4 | 5 | 5 | 4 | 5 | **5** | 5.0 |
| C6 HUD clarity | 10 | 4 | 3 | 4 | 4 | 4 | 4 | 4 | **4** | 4.0 |
| C7 Look & charm | 10 | 5 | 4 | 4 | 4 | 5 | 5 | 5 | **5** | 5.0 |
| **Total** | **100** | 48 | 38 | 45 | 44 | 45 | 40 | 46 | — | **45.0 / 100** |

---

## Key Defects & Action Routing

| ID | Sev | Criterion | Defect | Owner / Target |
|---|---|---|---|---|
| D1 | CRITICAL | C2 | L2–L8 remain `169–207 m` corridors (`362–612.5 m` routes, flat `30 s` build timers, no twists) | Iter 2 (Levels & Balance: `LEVEL_BLUEPRINTS`) |
| D2 | CRITICAL | C4 | `l3ClearRate: 0`, `l5ClearRate: 0` (targets `50–80%`, `20–50%`); `twoMinRef` seed `4207` had `0` yeets/combos; missing per-wave beer drain metric | Iter 2 (Levels & Balance: R10 curve + `metrics.mjs`) |
| D3 | CRITICAL | C2 | `onePlanTest` lost on L1 W5 (`fixedPlanMaxCleared: 0`), not reaching L2–L6 | Iter 2 (Levels & Balance: R10 & `metrics.mjs`) |
| D4 | HIGH | C6 | HUD overlaps/clips across 1080p (`.weapon-row` hits slot 1), 720p (clipped `OVERHEAD`/`FLOOR/ROOF`, dark locked slots, persistent right controls box, banner vs speech), and mobile (`LT ALT` vs toast, `BUILD YOUR DEFENCES` over reticle, desktop keys in touch prompt) | Iter 2 (HUD & Controls: R13) |
| D5 | HIGH | C3 | Missing NZ-reference cadence count, per-pest voice lines in `strings.txt`, level intro/game-over jokes, Kiwi commentator callouts, and awkward phrasing (`chuck another snag on`, `Hubba hubba!`, missing dash before `Back in`/`Respawning`) | Iter 2 (Words & Voice: R11 + `audio-studio`) |
| D6 | HIGH | C7 | Placeholder purple blockout slab, blown-out white sky/roof glare, tiled brick/lawn, grass clipping deck/puddles, and centered title buttons hiding Bazza | Iter 3 (Look: R14) |
| D7 | HIGH | C5 | No Title/Pause Settings screen (sensitivity, Invert-Y, FOV, volumes), C5 bindings verification table missing | Iter 3 (HUD & Controls: R15) |
| D8 | HIGH | G5/G6/G7 | `perfSec: 20` instead of `120 s` G5 check; `G6 Method` & `G7 Docs` omitted from `gates.json`; reviewer prompts omitted full pose set for some reviewers | Iter 2 & 3 (Tools & Evidence: `evidence.mjs`, `capture.mjs`) |

---

## Parked Items Note
- Victor approved `R6` (4 starter traps on L1, unlocking `barricade`/`catapult` on L2, `gate`/`stomper` on L3, `zapper` on L4, `hoist`/`laserkiwi` on L5), `R12` rejection (Shaggy Shaman unchanged), and keeping Bazza's name/look unchanged. These decisions are binding over any reviewer preference.
