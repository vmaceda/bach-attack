# BACH ATTACK! — Council review

**Date:** 7 December 2026 · **Reviewed at:** commit `476fce5` (level with `vmaceda/bach-attack` `main`)
**Requested by:** Chris Barlow, after playing the game · **Method:** a [Campaign Mode](https://github.com/cgbarlow/campaign-mode) Council (six advisors plus a synthesiser), grounded in code reading, headless sim runs and real-GPU screenshots

> **Victor, this is your game.** Everything below is a proposal. Nothing here gets built until you have been asked about it, one decision at a time, and said yes, no, or "do it this way instead". See [PLAYBOOK.md](PLAYBOOK.md) for how that works.

## Summary

BACH ATTACK! has a great concept, a clear sense of humour and a solid technical base. A bloke defending the beer fridge from seagulls, possums and a Council Inspector, with flying jandals and No. 8 wire, is funny before you have even pressed a key.

What lets it down is the first five minutes. A new player starts on a very large map, a long way from any action, with the mouse inverted, a weapon-swap key that does nothing, and a hotbar of coloured dots. Most of the fixes are small, and several are a single line.

The review's main advice is to **stop adding systems for three iterations** and spend them on:

1. **The first five minutes** — small level 1, control defaults, readable icons, onboarding, and the tools that measure balance.
2. **Every bach is different** — levels with their own size, tempo and strategy, a real difficulty curve, and more New Zealand in the places players look.
3. **Uprate, don't replace** — sharpen the look while keeping the chunky, cheap charm.

Scored against the proposed [criteria](CRITERIA.md), the Council's indicative baseline is about **40 / 100**, with three of seven gates failing. The target is **80 or higher** with every gate passing.

## What is already good

These are worth protecting. The playbook treats them as things an iteration must not break.

- **The pitch and the tone.** The Council Inspector ("HAVE YOU GOT RESOURCE CONSENT FOR THIS DECK?!", "Section 124 — condemned") is the best joke in the game and aims at exactly the right target.
- **The trap kit.** Wet decking that skids pests into a compost gully, a jandal that yeets them, a sausage sizzle, Marmite floor. The combos (Electro-Skid, Flaming Marmite) reward thinking.
- **The architecture.** The simulation runs headless with no three.js or DOM; the renderer only reads state. `build.mjs` and `glsl-min.mjs` are byte-identical to the whiteout template. This is why automated testing is possible at all.
- **The render stack.** HDR, GTAO, bloom, AgX tonemapping, a physical sky, soft shadows and instanced grass, with an automatic quality governor.
- **The reach.** Touch, gamepad, haptics and fullscreen all work from one file.
- **The pace of work.** 78 commits in about a week.

## Findings

Each finding lists the evidence and where it lives in the code. Screenshots are in [`evidence/`](evidence/).

### 1. Level 1 is a full-size random map

This is the cause of "I saw no action and had to run a very long way".

- The handcrafted "Suburban Bach Chokepoint" only loads with `?classic=1`. `source/src/main.js:39` passes `classic: !!params.get('classic')`, and `source/src/sim/index.js:60` calls `generateLevel(1, seed)` otherwise. The README and the comment at `source/src/sim/levelgen.js:3` still say level 1 is handcrafted.
- Measured over 12 seeds, the level 1 a player actually gets is:

| Measure | Generated level 1 | Classic map (unused) |
|---|---|---|
| Arena | 48–56 m × 169–217 m | 30 m × 61 m |
| Pest route, door to fridge | 316–591 m (mean 435 m) | 54–56 m |
| Player spawn to nearest pest door | 160–208 m | 51 m |
| First pest within 25 m of an idle player | 45–80 s after the wave starts | 5 s |

- The player spawns 4 m from the fridge (`levelgen.js:437`); pests spawn on the far north wall (`levelgen.js:341`). At 7.2 m/s that is a 22–29 s run in a straight line, or about a minute through the maze.
- The first build timer is 75 s (`ECONOMY.firstBuild`, `source/src/contracts.js:179`). A player who doesn't know to press G waits about 145 s before anything arrives.

![Level start: an empty lawn, the pest doors out of sight](evidence/01-level-start.jpg)

### 2. Levels do not get bigger, smaller, faster or different

- The level number only feeds the random seed (`levelgen.js:54`) and the hazard rotation (`levelgen.js:431`). Mean depth over 300 seeds is 196 m at level 1, 195 m at level 2, 194 m at level 8 and 195 m at level 20.
- Every map is the same five base features plus one or two extras in shuffled order (`levelgen.js:66-76`). Biomes change grass, fog and sun only (`levelgen.js:469-478`).
- There are no per-level rules, objectives or modifiers, so no level asks for a different strategy from the one before.

### 3. The difficulty curve is a quiet walk, then a cliff

- Difficulty is `(level − 1) × 7 + wave` (`contracts.js:182`). Level 1 pest counts for waves 1–8 are 17, 26, 31, 47, 49, 67, 65 and 119.
- Ten pest types are introduced in the first five waves. Wave 10 of level 1 can spawn one to five Council Inspectors at 1150 HP each (`contracts.js:252`).
- All 11 traps and both weapons are available from the first second. Nothing is introduced.
- No automated player clears level 1. `progress.mjs` (aimbot plus auto-builder) loses on wave 6. An aimbot with no traps loses in waves 4–5. An idle player always loses in wave 2.

### 4. The balance tools have drifted

- `node tools/levels.mjs` fails: 29 of 40 generated levels pass. In 11, some pests never reach the fridge.
- `node tools/balance.mjs 4207 --shoot` runs on a generated map but places traps at classic-map coordinates (`tools/balance.mjs:4`), so 12 of 17 placements are skipped. Its output says nothing about balance.
- `soak.mjs` and `stucktest.mjs` pass. `GEMINI.md` lists soak, balance and stucktest as required checks but not `levels.mjs`.
- The Pest IQ shown in the HUD (`source/src/hud.js:171`) uses a different formula from the one the sim uses (`sim/index.js:974`).
- In two seeds, one or two Dairy Ram Raiders sat at full health about 26 m from a stationary player for a whole 30-minute run. The cause is not confirmed; 26 m is `raider.aggroRange` (`sim/index.js:1344`).

### 5. There is a crash in wave 1

- `source/src/render/view.js:1654` reads `PEST_LINES[e.type].length`. `PEST_LINES` (`view.js:572-580`) has no entry for `pukeko`, `hedgehog`, `kea`, `weta` or `wetaling`.
- Pūkeko arrive in wave 1, so it fires in the first wave: `TypeError: Cannot read properties of undefined (reading 'length')`.
- The error is caught at `source/src/main.js:356`, so the game carries on, but that frame skips the camera, HUD and render. The five most characterful New Zealand pests also have no voice lines.

### 6. Mouse-and-keyboard defaults need fiddling

- **Invert-Y defaults to on.** `source/src/main.js:76` reads `localStorage.getItem('bach.invY') !== '0'`, which is `true` for a new player. Confirmed on a fresh profile: moving the mouse down looks up. Gamepad and touch share the same path.
- **Q does nothing.** `contracts.js:83` says "Q swaps primary" and the README says the same, but there is no `KeyQ` handler. Weapon swap is mouse wheel only (`main.js:260`), and the wheel also cycles traps in build mode.
- There is no sensitivity or field-of-view setting, no settings screen on the title, and no key rebinding. The invert toggle is the last of 11 buttons in the pause menu.
- Backspace restarts the run instantly with no confirmation (`main.js:227`).

![Pause menu: invert is on by default and is the last option](evidence/06-pause-menu.jpg)

### 7. Weapons and traps are hard to tell apart

- **Traps have no icons.** Each hotbar slot is a 22 px flat colour circle with 12 px text (`hud.js:25-33`, `source/src/ui/ui.css:73-79`). Three are blue (Wet Decking, Flying Jandal, Chilly Bin Launcher), two are green, and the Gumboot Stomper is near-black on a dark panel.
- **Weapons have no icon at all.** The current weapon is one 14 px line of text in the bottom-left panel (`source/template.html:37`, `hud.js:203-204`).
- The swap toast is 13 px, sits top-left and overlaps the wave panel (`view.js:1512`, `ui.css:106`). Nothing appears near the crosshair, and the gun itself is hidden behind Bazza's body.
- The same weapon is called "L&P Fizz Cannon", "El in Pea Fizz Cannon" and "Extra Fizzy L&P" in different places.
- At 1280 × 720 the player panel overlaps slot 1 and the hotbar runs under the Fever and chip gauges.
- The pest preview uses a flamingo for the pūkeko, a generic parrot for the kea and a cricket for the wētā (`hud.js:5`).

![Hotbar: coloured dots, three of them blue](evidence/02-hotbar.jpg)
![Weapon indicator: one line of small text](evidence/03-weapon-panel.jpg)
![HUD collisions at 720p](evidence/05-hud-720p.jpg)

### 8. Onboarding is one small line of text

- Clicking "Let's Go, Bro" shows no banner. `startGame()` (`main.js:100-106`) never calls `hud.banner`; only mode start and restart do (`main.js:135`, `157`). A first run misses "BUILD YOUR DEFENCES".
- Nothing explains the objective (protect the fridge), which door pests come from, mount types, combos, or the Fever and Chips meters. There is no pointer to the action and no path preview.
- The control hint lists 17 bindings in 12 px text.

### 9. The humour is strong but not always Kiwi, and the best of it is hidden

- **Present and good:** bach/crib, jandals, No. 8 wire, Marmite, L&P, chilly bin, gumboots, Hills Hoist, Laser Kiwi, dairy, ute, smoko, chur, sweet as, tu meke, yeah nah, munted, "ya egg", Swanndri, pōhutukawa, mince-and-cheese pie, sausage sizzle, resource consent.
- **The loudest text is generic.** The commentator's "DOUBLE KILL", "UNSTOPPABLE", "DOMINATING" and "YOU HAVE WON THE MATCH" (`source/src/commentator.js:10-16`) are arena-shooter lines.
- **Some strings read as Australian** to a New Zealand ear: "Firing up the barbie…" (`template.html:184`), "Sunset Barbie" (`levelgen.js:473`), "Combo Cobber" (`contracts.js:233`), "Oi oi oi!" (`view.js:315`), "Into the swag!", "snag", "durry", and arguably the name "Bazza". The seagull's "old sport" and monocle is a British-toff gag.
- **Not in the game yet:** pavlova, hokey pokey, togs, pāua, hāngī, fish and chips at the beach, Wattie's tomato sauce, sandflies, tramping, "ghost chips", the wop-wops, a tiki tour.
- **Hidden jokes.** Trap blurbs exist only as hover tooltips (`hud.js:29`), which cannot be reached while the mouse is captured.
- **One to think about carefully.** The "Shaggy Shaman" shouts "KAWHAKI SPIRITS!" and "POUNAMU SHIELD!" and wears a flax cloak with a jade glow (`view.js:575`, `source/src/render/models.js:769-773`). It can read as a caricature of Māori spirituality, which is a different kind of joke from the rest of the game. This is your call.

### 10. The look has charm, with a few things that read as unfinished

- Every model is built from primitives (boxes, cylinders, spheres). This is the cheap charm, and it works.
- Textures are 256 px canvases tiled over large walls (`source/src/render/textures.js:89-258`); brick and hedge repeat visibly.
- A large flat purple slab sits beside the spawn and looks like a placeholder. It is probably a portal (`source/src/render/scene.js:443`).
- The seagull poo splat is flat ellipses covering about 40% of the screen for 3.2 s (`ui.css:122-129`).
- Grass blades are oversized white-tipped spikes that clip through Bazza's boots.
- UI type is system Impact and Trebuchet MS. The title screen is a slow orbit under a flat sky with the logo over scenery.

![Wave 1: the splat overlay covers the fight](evidence/04-wave-1-combat.jpg)

### 11. The whiteout method: what is kept and what has drifted

| Kept | Drifted |
|---|---|
| One `index.html` under 2 MB, built by the template `build.mjs` | Music and commentator are MP3 files beside the HTML (a procedural fallback exists) |
| three.js r180 bundled by esbuild, no CDN | No `SPEC.md`, state file, scripted playtest, blind critic or hero-pose captures |
| Canvas-drawn textures, Web Audio effects | Screenshot tools run on software rendering, which the method treats as meaningless for visuals |
| `contracts.js` as pure data, sim separate from render | `sim/index.js` is 2244 lines, `view.js` 1675, `models.js` 1274 (the method suggests about 800) |
| Headless sim tools | Scope is well past the method's cap (endless levels, 11 traps, 12 pests) |

None of this needs undoing. The playbook borrows the method's gates and blind review, and keeps its hard rules for anything new.

### 12. The README no longer matches the game

Level 1 handcrafted (false), traps on keys 1–8 (there are 11, on 1–9, 0 and −), Q swaps weapons (no handler), selling between waves only (mid-wave selling exists at 60%), "all eight waves" (ten), the porch catwalk (removed), "~755 KB" (984,521 bytes).

## Recommendations

Each has an ID so the grilling session can put it to Victor by name. "Where" is a starting point for the agent, not a prescription.

### Iteration 1 — The first five minutes

| ID | Recommendation | Where |
|---|---|---|
| R1 | **Make level 1 small.** Use the existing classic map (or a new layout of similar size) as level 1, with the player facing the pest doors and the first pest visible within about 10 s of the wave starting. | `main.js:39`, `sim/index.js:60`, `levelgen.js` `classicLevel()` |
| R2 | **Fix the wave-1 crash** by adding voice lines for pūkeko, hedgehog, kea, wētā and wētāling, and guard the lookup. Make the smoke test fail on any entry in `window.__errors`. | `view.js:572-580`, `view.js:1654`, `tools/smoke.mjs` |
| R3 | **Sane control defaults.** Invert-Y off (`=== '1'`, fallback `false`). Bind Q to weapon swap. Add mouse sensitivity to the pause menu. Ask before Backspace restarts. | `main.js:76`, `main.js:227`, `main.js:243-260`, `template.html:152-167` |
| R4 | **Teach the game in the first minute.** Show the build banner on first start. Add three staged prompts: protect the fridge, place a trap, send the wave. Point to the pest doors. Shorten the first build timer, or start wave 1 when the first trap is placed. | `main.js:100-106`, `hud.js`, `contracts.js:179` |
| R5 | **Real icons.** Draw a distinct silhouette icon on canvas for every trap and weapon (no image files). Add weapon slots to the HUD and a swap label near the crosshair. Use one name per weapon. Fix the pest emoji. | `hud.js:5`, `hud.js:25-33`, `ui.css:73-79`, `template.html:37` |
| R6 | **Introduce things gradually on level 1.** Start with about four traps and unlock the rest over the first levels. At most one new pest type per wave. One Council Inspector, not up to five, and not on level 1 unless you want a finale there. | `contracts.js:98-123`, `contracts.js:169-178`, `contracts.js:252` |
| R7 | **Repair the measuring tools.** `levels.mjs` to 40 of 40. Point `balance.mjs` at the level it actually plays. Add a scripted playtest bot and a single `npm run check` that runs every gate. Fix the raider stall and the Pest IQ mismatch. | `tools/`, `sim/index.js:974`, `sim/index.js:1344`, `hud.js:171`, `GEMINI.md` |
| R8 | **Make the README true** and keep it true in every iteration. | `README.md` |

### Iteration 2 — Every bach is different

| ID | Recommendation | Where |
|---|---|---|
| R9 | **Give each level an identity.** Make size, door count and feature count depend on the level, and give each of the first several levels a size, a tempo, a featured pest, a featured trap and one rule twist (see the sketch below). Endless generated levels follow, scaling from there. | `levelgen.js:54-76`, `levelgen.js:339`, `contracts.js` |
| R10 | **A curve, not a cliff.** Retune wave budgets so a reference bot clears level 1 almost always, struggles by level 3 and usually loses by level 5, while an idle player still loses level 1. | `contracts.js:169-182`, `contracts.js:249` |
| R11 | **Lean into New Zealand.** Kiwi commentator lines, more local references, the Australian-leaning strings swapped, a joke on every level intro and game-over card, and trap blurbs shown when a trap is selected. | `commentator.js:10-16`, `view.js:314-317`, `view.js:572-581`, `hud.js:29` |
| R12 | **Decide the Shaman's future.** Options: keep as is, re-theme (for example a weather-obsessed sheep "forecasting" a shield, or a Morris-dancing alpaca), or remove. | `view.js:575`, `models.js:769-773` |
| R13 | **Make the HUD fit** at 1280 × 720 and on mobile landscape with no overlaps or clipped text. | `ui.css` |

**A sketch for R9.** These are examples to react to, not a design. The point is that no two levels ask for the same plan.

| Level | Working title | Size | Tempo | What it teaches or twists |
|---|---|---|---|---|
| 1 | The Suburban Bach Chokepoint | Small | Gentle | The basics: fridge, one chokepoint, four traps |
| 2 | The Gully | Small, narrow | Medium | Yeeting. Pests knocked into the compost pay double |
| 3 | Carport Rush | Tiny | Fast, short build timers | Ceiling traps and Marmite under a low roof |
| 4 | The Long Driveway | Large, forked | Slow, long waves | Routing: pests split, so trap every branch or block one |
| 5 | Magpie Season | Medium, open | Medium | Air defence. Hills Hoist and Laser Kiwi unlock here |
| 6 | Low Tide at the Crib | Medium, bridges | Medium | A tide timer opens and closes a second lane |
| 7 | Dairy Run | Medium | Fast | Ram Raiders. Barricades and skids matter |
| 8 | Council Inspection | Small arena | One long fight | One Council Inspector and his paperwork |
| 9+ | Endless generated baches | Scaling | Scaling | Everything, with mutators |

### Iteration 3 — Uprate, don't replace

| ID | Recommendation | Where |
|---|---|---|
| R14 | **Sharpen the look, keep the charm.** Keep the chunky primitive models. Raise texture resolution and break up tiling. Give the purple slab a proper portal look. Shrink and shorten the poo splat. Tame the grass. Compose the title screen. Judge every change by blind before-and-after captures on a real GPU. | `textures.js`, `scene.js:443`, `scene.js:587`, `ui.css:122-129` |
| R15 | **A settings screen** reachable from the title and pause: sensitivity, invert, field of view, volumes. | `template.html`, `main.js` |
| R16 | **Hit feedback.** Small, cheap touches that make shots and trap kills feel good: hit flashes, screen shake on big kills, clearer damage numbers. | `fx.js`, `view.js` |
| R17 | **Final regression and docs.** Touch, gamepad, performance and file size checked; README, a short `SPEC.md` and a final report written. | whole repo |

## What this review did not cover

- Audio and music quality were not assessed.
- Touch and gamepad paths were read in code but not played.
- The boon, level-clear, game-over, workbench and records screens were not captured.
- No human has confirmed whether level 1 can be cleared by hand; only bots were tried.
- The causes of the `levels.mjs` failures and the raider stall were not found.
- Humour is judged here by an AI Council. A New Zealander laughing, or not, is the real test.
