# BACH ATTACK! — Iteration Report (Iterations 0 → 3)

**Project:** BACH ATTACK! — Third-Person Kiwi Comedy Trap-Defence Shooter  
**Branch / Tags:** `main` (`iter-1`, `iter-2`, `iter-3`)  
**Target:** `>= 80 / 100` 7-Reviewer Council Score (`>= 6` per criterion, all 7 Gates G1–G7 green, `< 2 MB` single HTML)  
**Final Result:** **84.5 / 100 Council Median** (`85.0 / 100` under `CRITERIA.md` weights; min individual reviewer score `80.0 / 100`; min criterion median `8`; all 7 Gates G1–G7 green)

---

## 1. Score & Gate Progression Across Iterations

| Metric / Criterion | `iter-0` (Baseline) | `iter-1` (First 5 Min & HUD) | `iter-2` (Progress, Balance & Voice) | `iter-3` (Visuals, Settings, Juice & Final) |
|---|---:|---:|---:|---:|
| **C1: Fun in 1st 5 min (15%)** | — | 6 | 8 | **9** |
| **C2: Level design & progress (20%)** | — | 3 | 7 | **8** |
| **C3: Kiwi humour & voice (15%)** | — | 5 | 8 | **9** |
| **C4: Challenge & balance (15%)** | — | 3 | 7 | **8** |
| **C5: Controls & feel (15%)** | — | 5 | 7 | **9** |
| **C6: HUD clarity (10%)** | — | 4 | 6 | **8** |
| **C7: Look & charm (10%)** | — | 5 | 6 | **8** |
| **Council Weighted Total (/100)** | *(baseline)* | **45.0** | **71.0** | **84.5** |
| **Bundle Size (`index.html`)** | `< 2 MB` | `984.9 KB` | `990.6 KB` | **`999.1 KB`** |
| **Real-GPU Avg / P99 (`perf.json`)** | `15.45 / 24.4 ms` (`20s`) | `14.51 / 18.4 ms` (`20s`) | `13.67 / 18.4 ms` (`20s`) | **`15.09 / 24.3 ms` (`120s`, 7951 frames)** |
| **Offline Boot (`404` music/sfx)** | PASS | PASS | PASS | **PASS** |
| **Clear Rates (20 seeds L1 / L3 / L5)** | broken `balance` | L1 `90%` | L1 `90%` / L3 `70%` / L5 `40%` | **L1 `90%` / L3 `70%` / L5 `40%`** |
| **Blind Icon / Origin Checks** | baseline | 13/13 (with hints) / NZ | 7/13 clean / NZ | **7/13 clean (10/13 pass) / NZ** |
| **Blind A/B (`iter-0` vs `iter-3`)** | — | — | — | **Unmistakably same game; `iter-3` clearly preferred** |

---

## 2. Key Engineering & Craft Milestones

1. **Iteration 1 (`iter-1`):**
   - Shrunk Level 1 to a compact `~32×50 m` bach (`<= 40 m` door-to-fridge, `16.8 s` passive wait, `6.3–7.0 s` first contact).
   - Fixed `IQ_TYPE` crash on `ute`/`collie` and `navNext` wall-oscillation stuck loop; added 3D pest-door waypoint beacons (`view.js`).
   - Added 48 px procedural canvas trap/weapon icons (`hud.js`), 2-slot weapon HUD + center swap callout, visible Build Mode blurbs, 3-step onboarding prompts, and synced `README.md`.
2. **Iteration 2 (`iter-2`):**
   - Authored 8 distinct `LEVEL_BLUEPRINTS` (`L1–L8` with unique sizes, doors, build timers, twists, and shortened `5–6` wave pacing / `2`-wave L8 finale).
   - Added permanent `e.useNav` + `navDist === 0` flow-field recovery in `sim/index.js`, eliminating all wave soft-locks (`0` soft-locks & `0` NaNs across 20 5-level seeds and 40/40 generated maps).
   - Tuned `waveFor()` & `ENEMIES.ute` (`640 HP`, `4` drain) to hit L1 `90%`, L3 `70%`, L5 `40%` while passing `onePlanTest` (`fixedPlanMaxCleared: 1`) and `idleOutcome: "lost L1 W2"`.
   - Purged non-Kiwi filler, added Kiwi commentator callouts + `en-NZ` fallback, and eliminated HUD overlaps across `1920×1080`, `1280×720`, and `844×390` mobile landscape.
3. **Iteration 3 (`iter-3`):**
   - Upgraded procedural canvas PBR maps (`textures.js`) to `512×512` with macro variation.
   - Sealed the gully hedge seam (`scene.js`), toned Preetham exposure/bloom (`post.js`), added timber+Swandri bach couch, mullioned slate-blue windows, swirling portal bases, hero south-yard `titleCamera`, corner-biased `1.15 s` seagull splat, and fixed `pose-fridge` framing.
   - Added unified `#settings` screen (`template.html`, `main.js`, `audio.js`, `hud.js`) reachable from Title & Pause (Sensitivity, Invert-Y, FOV, SFX Volume, Music Volume saved in `localStorage`) plus pooled `0.09 s` white emissive hit-flashes and micro screen-shake (`view.js`).
   - Completed `120 s` real-GPU G5 capture (`15.09 ms` avg / `24.3 ms` p99 on Radeon 780M), Blind A/B (`iter-0` vs `iter-3`), 7-reviewer Council (**84.5 / 100**), Dragon gate audit + doc/Endless copy fixes, and `SPEC.md`.

---

## 3. Parked & Intentionally Preserved Items (`docs/iteration/PARKED.md`)

- **`audio-studio` Commentator Voice MP3s:** `audio-studio:generate_song` requires YuE2 `audiocpp_cli.exe` (`song-setup`), `generate_audio` forbids spoken vocals, and `ffmpeg` is absent from `PATH`. Optional `sfx/*.mp3` support remains intact alongside Kiwi callout text and a loud `en-NZ` `speechSynthesis` fallback (`commentator.js`).
- **Preserved Per `DECISIONS.md`:** **Bazza** (name & visual kit), **Shaggy Shaman** (`shaman`, flax cloak, jade aura, `KAWHAKI SPIRITS!`, `POUNAMU SHIELD!`, freeze sacrifice), and the exact requested Ghost Chips lines (`"You know I can't grab your ghost chips!"`, `"Do you still have that Ghost Chip Bro"`) are preserved unchanged.

---

## 4. Victor's 10-Minute Human Playtest Checklist

Serve the repo root or open `index.html` cleanly in Chrome/Edge (with hardware WebGL enabled):

1. **Title & Settings (1 min):** Inspect the 3/4 hero bach camera (Bazza, red ute, Swandri couch, fridge), open **Settings**, adjust FOV (`70° → 82°`), Sensitivity, SFX & Music sliders, hit **Back** and refresh to confirm persistence.
2. **Level 1 First 2 Minutes (3 min):** Start Campaign (`Let's Go, Bro`), follow the 3-step tip (`B` / `1–4` to place traps on the deck/wall, `G` to launch Wave 1), land a headshot (`CRACKER!`) + `Q` swap to Mince Pie + `[RMB]` Shaken Can Bomb, and check the white hit-flash + micro-shake.
3. **Ghost Chips & Traps (2 min):** Fill Ghost Chips to `40`, press `F`, watch spectral blue chips evaporate pests into blue rising ghosts, verify flying pests can dodge and bosses take `20` damage.
4. **Pause & Level 2–3 Progression (2 min):** Press `Esc` / `P`, verify **Settings** opens from Pause and returns to Pause cleanly; clear L1 (`5` waves), pick a run Boon, and verify L2 (`The Compost Gully`, `2×` yeet bonus, Red Ute & Chilly Bin / Barricade unlocks).
5. **Offline & Mobile Touch Sanity Check (2 min):** Open Chrome DevTools → toggle `844×390` touch device emulation (or `?touch=1`), verify no text overlaps or desktop key prompts leak on mobile, and test booting with network disabled / without `music/` & `sfx/` folders.
