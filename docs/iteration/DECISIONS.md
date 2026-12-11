# BACH ATTACK! — Decisions of Record

**Date:** 2026-12-11
**Owner:** Victor (`vmaceda`)
**Baseline Reviewed:** `476fce5` (current head at session start: `df2309d`)

All decisions below were confirmed by Victor during the Part A grilling session. Per [PLAYBOOK.md](PLAYBOOK.md) and [CRITERIA.md](CRITERIA.md), rejected items must not be built.

---

## Vision & Guardrails

- **ID:** VISION
  - **Question:** What is BACH ATTACK!, who is it for, and what must never change?
  - **Victor's Answer:** "Casual, chaotic Kiwi comedy trap-defence shooter — quick laughs, chunky retro-anime charm, easy to pick up on desktop or mobile, single HTML file forever"
  - **Status:** `accepted`
  - **Action:** Keep the single-file `< 2 MB` esbuild bundle (`index.html`), procedural textures/models/audio fallback, desktop + touch + gamepad support, and fast comedic tone.

- **ID:** BAZZA
  - **Question:** Bazza's name and look: keep or change?
  - **Victor's Answer:** "Keep Bazza's name and look as-is"
  - **Status:** `rejected` (change rejected)
  - **Action:** Leave Bazza's name, cap/singlet/stubbies/jandals outfit system, and model untouched.

- **ID:** R12
  - **Question:** Shaggy Shaman theme/lines (`KAWHAKI SPIRITS!`, `POUNAMU SHIELD!`, flax cloak).
  - **Victor's Answer:** "Keep Shaggy Shaman completely unchanged (reject R12)"
  - **Status:** `rejected`
  - **Action:** Do not modify Shaggy Shaman's name, model, mechanics, or voice lines.

- **ID:** CRITERIA
  - **Question:** Scored criteria weights, 80-point bar, and R17 final docs/regression.
  - **Victor's Answer:** "Accept CRITERIA.md weights (C1:20, C2:20, C3:20, C4:10, C5:10, C6:10, C7:10; bar 80/100, min 6) + R17 final regression/SPEC.md/REPORT.md, with an explicit note honouring R12 rejection and optional sfx/ Kiwi commentator clips"
  - **Status:** `accepted`
  - **Action:** Score every iteration against `CRITERIA.md` (with C3 explicitly respecting the R12 exclusion) and achieve >= 80 with all 7 gates green and no criterion below 6.

- **ID:** PROCESS_BRANCH
  - **Question:** Working branch for Part B commits.
  - **Victor's Answer:** "Push directly to `main` after each iteration (matching GEMINI.md's current workflow), still tagging `iter-1`, `iter-2`, `iter-3`"
  - **Status:** `changed`
  - **Action:** Commit and push directly to `main` after each iteration and create annotated/lightweight tags `iter-1`, `iter-2`, `iter-3`.

- **ID:** PROCESS_AGENTS_GPU
  - **Question:** Multi-agent workflow and browser/GPU environment.
  - **Victor's Answer:** "Yes — use parallel subagents / workflows for Build owners and fresh blind Council reviewers, and run headless Chrome at `C:\Program Files\Google\Chrome\Application\chrome.exe` with real GPU (no SwiftShader) for captures & perf"
  - **Status:** `accepted`
  - **Action:** Use parallel subagents for build owners and fresh blind Council reviewers; use real-GPU Chrome in `capture.mjs` (never pass `--use-angle=swiftshader` for captures/perf).

---

## Iteration 1 — The First Five Minutes & Measuring Tools

- **ID:** R1
  - **Question:** How should Level 1 size and generation work?
  - **Victor's Answer:** "Make Level 1 a small, compact randomly generated bach (~32×65m, pest doors ~35-45m away) so every run is fresh AND fast to start, keeping classicLevel() for `?classic=1`"
  - **Status:** `changed`
  - **Action:** In `sim/index.js`, default Campaign Level 1 to `generateLevel(1, seed)` (unless `?classic=1`), and update `generateLevel(1, seed)` in `levelgen.js` to build a compact ~32×62 m starter bach with pest doors ~35–42 m ahead of spawn.

- **ID:** R2 & R3
  - **Question:** Fix wave-1 crash (`PEST_LINES`), fail `smoke.mjs` on `window.__errors`, and keep sane control defaults (Invert-Y off, Q swap, sensitivity cycle, Backspace confirm).
  - **Victor's Answer:** "Accept R2 & R3: keep all 78cad0a control defaults and make smoke.mjs fail on any window.__errors entry"
  - **Status:** `accepted`
  - **Action:** Verify `78cad0a` control defaults remain intact and ensure `smoke.mjs` fails on any `window.__errors` or unexpected console/page errors.

- **ID:** R4
  - **Question:** First-minute onboarding prompts, pest-door pointer, and build timer.
  - **Victor's Answer:** "Accept R4: add 3 lightweight first-run prompts (Protect the Fridge -> Place a Trap -> Send Wave 1), a glowing direction arrow/beacon toward the pest doors, and shorten build timer to 20s (or start Wave 1 shortly after first trap)"
  - **Status:** `accepted`
  - **Action:** Add 3 staged first-run HUD prompts, a 3D glowing direction chevron/beacon pointing toward pest doors during build phase, set `ECONOMY.firstBuild = 20`, and shorten remaining Wave 1 build timer to <= 6 s upon first trap placement.

- **ID:** R5
  - **Question:** Icons, weapon HUD, crosshair swap label, and visible Build Mode trap blurb.
  - **Victor's Answer:** "Accept R5: upgrade trap & weapon canvas icons to crisp 48px silhouettes, add a 2-slot weapon HUD + brief crosshair swap label, and show the selected trap's blurb in Build Mode"
  - **Status:** `accepted`
  - **Action:** Render 48×48 procedural trap and weapon icons, show a 2-slot weapon indicator + 1.4 s centered crosshair swap label on `Q`/wheel swap, and show the active trap's blurb & mount type in Build Mode.

- **ID:** R6
  - **Question:** Gradual trap/pest unlocks and Level 1 boss cap.
  - **Victor's Answer:** "Accept R6: start Campaign Level 1 with 4 starter traps (Wet Decking, Flying Jandal, Sausage Sizzle, Yeast Spread) and unlock the rest across Levels 2–5; pace new pest types smoothly and cap Level 1 boss to 1 (Endless/Daily keep all traps unlocked)"
  - **Status:** `accepted`
  - **Action:** Gate traps by `unlockLevel` in Campaign (`1`: `wet`, `jandal`, `sizzle`, `marmite`; `2`: `barricade`, `catapult`; `3`: `gate`, `stomper`; `4`: `zapper`; `5`: `hoist`, `laserkiwi`); unlock all 11 in Endless/Daily; cap Level 1 boss to 1 and pace new pests cleanly.

- **ID:** R7 & R8
  - **Question:** Measuring tools (`balance.mjs`, `playtest.mjs`, `metrics.mjs`, `capture.mjs`, `npm run check`, `npm run evidence`) and `README.md` accuracy.
  - **Victor's Answer:** "Accept R7 & R8: fix balance.mjs, add playtest.mjs / metrics.mjs / capture.mjs (real GPU) + npm run check & npm run evidence, and keep README.md synced every iteration"
  - **Status:** `accepted`
  - **Action:** Implement all measurement/evidence scripts in `source/tools/` and `source/package.json`, collect `iter-0` baseline, and keep `README.md` synced every iteration.

---

## Iteration 2 — Every Bach Is Different & Kiwi Humour

- **ID:** R9
  - **Question:** Per-level layout blueprints, twists, and Red Ute frequency.
  - **Victor's Answer:** "Accept R9 (Randomised per Blueprint): Levels 1–8 each randomly generate their layout within a distinct blueprint (size, tempo, trap unlocks, featured pest & 1 rule twist like 2× yeet pay or low-tide lane, with Red Ute frequent from L2+), followed by Endless scaling L9+"
  - **Status:** `accepted`
  - **Action:** Add `LEVEL_BLUEPRINTS` for Levels 1–8 driving `generateLevel` geometry, doors, tempo, featured pests, and level-specific rules (e.g. 2× yeet shrapnel on L2 Compost Gully, low-roof carport focus on L3, forked driveway on L4, open-sky air wave on L5, cyclic low-tide shortcut lane on L6, Raider/Ute Dairy Run on L7, Council Inspection finale on L8).

- **ID:** WAVES_PER_LEVEL
  - **Question:** Waves per level.
  - **Victor's Answer:** "Shorten Campaign levels to 5–6 waves (e.g. 5 waves on L1, 6 waves on L2–L7, tight boss finale on L8) so players see new baches & trap unlocks faster (Endless stays infinite with dairy restocks every 5 waves)"
  - **Status:** `changed`
  - **Action:** Parameterize Campaign wave count per level (`L1: 5`, `L2–L7: 6`, `L8: 2` tight boss finale) while keeping Endless infinite with dairy restock every 5 waves.

- **ID:** R10
  - **Question:** Difficulty curve targets (`L1 >= 90%`, `L3 50-80%`, `L5 20-50%`, idle loses L1 by wave 3).
  - **Victor's Answer:** "Accept R10: tune wave budgets so the reference bot clears L1 >=90%, L3 50–80%, L5 20–50%, while an idle player still loses L1 by wave 3"
  - **Status:** `accepted`
  - **Action:** Tune wave budgets & scaling against `playtest.mjs` across 20 seeds per level.

- **ID:** R11 & COMMENTATOR
  - **Question:** Kiwi humour audit, local references, level intro/game-over jokes, and commentator text + audio.
  - **Victor's Answer:** "Accept R11: swap Australian-leaning strings (Sunset Barbie, Combo Cobber, Oi oi oi, Into the swag, durry) for authentic Kiwi ones, add a Kiwi joke on every level intro & game-over card, and weave in trademark-safe NZ references; keep optional MP3 clips with Kiwi commentator text AND use `audio-studio` MCP to generate the voices using an angry loud Kiwi accent commentator"
  - **Status:** `accepted` (with custom `audio-studio` voice generation)
  - **Action:** Replace Australian-leaning strings, enrich intro/game-over jokes, update `commentator.js` text to Kiwi callouts, and use `audio-studio` MCP (`generate_song`/`generate_audio` + `process_audio`) to produce loud, angry Kiwi-accent commentator clips for `sfx/*.mp3` (keeping `index.html` playable if `sfx/` is absent).

- **ID:** R13
  - **Question:** HUD fit at 1920×1080, 1280×720, and mobile landscape.
  - **Victor's Answer:** "Accept R13: verify and polish HUD layout at 1920×1080, 1280×720, and mobile landscape so zero elements overlap or clip text"
  - **Status:** `accepted`
  - **Action:** Audit captured screenshots across all three resolutions and fix any overlaps or clipping.

---

## Iteration 3 — Uprate, Don't Replace

- **ID:** R14
  - **Question:** Visual upgrades while keeping chunky primitive anime charm.
  - **Victor's Answer:** "Accept R14: keep chunky models & anime colors, upgrade textures to 512px with less tiling, turn the purple slab into a glowing portal ring, shrink/shorten seagull poo splat (~1.1s), tame grass clipping, and compose a hero title screen camera"
  - **Status:** `accepted`
  - **Action:** Upgrade `textures.js` to 512 px with macro variation, build swirling glowing portal rings in `scene.js`, tighten `.splat` to ~1.1 s compact corner splat, lower grass blade height near player/decking, and frame Bazza + bach + fridge for the Title Screen camera.

- **ID:** R15
  - **Question:** Settings screen reachable from Title and Pause.
  - **Victor's Answer:** "Accept R15: add a clean Settings screen reachable from both Title and Pause with Mouse Sensitivity slider, Invert-Y toggle, FOV slider, and SFX/Music volume controls (all saved in localStorage)"
  - **Status:** `accepted`
  - **Action:** Add Settings modal wired to Title and Pause with persisted sensitivity, invert-Y, FOV, SFX volume, and Music volume controls.

- **ID:** R16
  - **Question:** Hit feedback.
  - **Victor's Answer:** "Accept R16: add brief white hit-flashes on damaged pests, punchier micro screen-shake on crits/boss/combo kills, and clearer damage numbers"
  - **Status:** `accepted`
  - **Action:** Add pooled/zero-alloc emissive white hit-flash on damaged pests, crit/boss micro screen-shake, and sharper floating damage popups.

- **ID:** R17
  - **Question:** Final regression, `SPEC.md`, `README.md`, and `REPORT.md`.
  - **Victor's Answer:** Accept R17 as part of CRITERIA + Playbook B2.
  - **Status:** `accepted`
  - **Action:** Run all 7 gates cleanly (including offline HTTP boot with/without `music/` & `sfx/`), run blind A/B + final verification, and write `SPEC.md`, `README.md`, and `docs/iteration/REPORT.md`.

---

GO-AHEAD: Victor confirmed these decisions on 2026-12-11. Part B may start.
