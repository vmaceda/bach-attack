# BACH ATTACK! — Technical & Design Specification

**Build:** Single-file self-contained HTML5/WebGL (`index.html`, ~1.0 MB uncompressed / ~285 KB gzipped; `< 2 MB` budget)  
**Engine:** Three.js r180 bundled via `esbuild` (`source/build.mjs`) + Web Audio synthesizer + deterministic pure-JS 60 Hz simulation (`source/src/sim/`)

---

## 1. Architecture & Strict Layer Boundary

```
DOM / Input / Gamepad / Touch  ──►  main.js (controller, state machine, localStorage settings/meta)
                                        │  per-tick cmd object (move, yaw, rayO/rayD, edge flags)
                                        ▼
                                    sim/ (pure JS @ 60 Hz — zero three, DOM, or window refs)
                                      ├── contracts.js  (constants, weapons, 11 traps, 14 pests, L1–L8 blueprints)
                                      ├── levelgen.js   (deterministic seeded bach generator + classicLevel)
                                      ├── world.js      (AABB heightAt, collideCylinder, ceilingAt, sweepSphere)
                                      ├── index.js      (waves, BFS flow-field navNext/navDist, traps, AI, combos)
                                      └── loop.js       (fixed-step 60 Hz accumulator)
                                        │  read-only state snapshot + drained events[]
                                        ▼
                                    render/ + hud.js + audio.js + commentator.js
                                      ├── textures.js   (512×512 procedural canvas PBR albedo/normal/roughness)
                                      ├── models.js     (procedural 3D Bazza, 14 pests, 11 traps, ghosts)
                                      ├── scene.js      (Preetham sky, PMREM IBL, 2048² PCF sun, 22k grass blades)
                                      ├── post.js       (EffectComposer: GTAO -> UnrealBloom -> Grade -> AgX)
                                      ├── view.js       (sync meshes, pooled white hit-flash, micro shake, FX)
                                      ├── audio.js      (Web Audio SFX, dual <audio> crossfade + procedural kazoo, volumes)
                                      └── hud.js        (pooled floaters/bubbles/gravy timers, 48 px icons, Settings)
```

---

## 2. Core Gameplay Loop & Combat Rules

- **Objective:** Protect the **25 beers** in the Bach Beer Fridge (`ECONOMY.fridge = 25`, restocks `+6` per cleared level in Campaign, every `5` waves in Endless) across **8 Campaign blueprints** (`L1: 5 waves`, `L2–L7: 6 waves`, `L8: 2-wave finale`).
- **Weapons (`WEAPONS`):**
  - `1 / Primary`: **El in Pea Fizz Cannon** — rapid fizz bolts, `2.2×` headshot knockback crits (`"CRACKER!"`), alt-fire `[RMB]` **Shaken Can Bomb** (`30` Fizz explosive cluster).
  - `2 / Secondary`: **Mince Pie Launcher** (`Q` or mouse wheel) — lobbed splash pastry AoE.
- **Ghost Chips Super (`CHIPS`):** `40` kill points fills the Ghost Chips carton (`F` key or click). Calls in transparent spectral blue Ghost Chips (`4.5 s`): non-boss pests evaporate into blue rising ghosts (*"You know I can't grab your ghost chips!"*), flying pests (`magpie`, `kea`, `shaman`) have a `50%` dodge chance, and multi-hit bosses take `20` damage per chip. Bazza's respawn ghost asks *"Do you still have that Ghost Chip Bro"*.
- **11 Traps (`TRAPS` — gradual Campaign unlocks L1 → L5; all 11 open in Endless/Daily):**
  - `1` Wet Decking (`150`, floor, L1), `2` Flying Jandal (`275`, wall, L1), `3` Sausage Sizzle (`225`, floor, L1), `4` Yeast Spread Floor (`100`, floor, L1)
  - `6` Chilly Bin Launcher (`300`, floor, L2), `9` Pallet Barricade (`125`, floor, L2, verified via `buildNav` BFS so all doors keep an open path)
  - `5` No. 8 Wire Gate (`375`, ceil, L3), `8` Gumboot Stomper (`325`, ceil, L3)
  - `7` Electric Fence (`250`, wall, L4)
  - `0` Whirligig Clothesline AA (`260`, any, L5), `-` Laser Kiwi Scarecrow (`340`, any, L5 — prioritizes Shaggy Shamans & flyers)

---

## 3. Campaign Blueprints (`LEVEL_BLUEPRINTS`, `L1–L8`)

| Level | Name | Width (m) | Doors | Build (s) | Waves | Twist Rule | Signature Pests |
|---:|---|---:|---:|---:|---:|---|---|
| 1 | Starter Bach | 30–34 | 2 | 16 | 5 | — | Seagull, Pūkeko, Possum |
| 2 | The Compost Gully | 34–38 | 2 | 22 | 6 | `yeetBonus` (2× pit yeet shrapnel) | Dairy Ram Raider, Backcountry Red Ute |
| 3 | Carport Rush | 34–38 | 2 | 12 | 6 | `fastBuild` | Spiky Hedgehog, Feral Mower, Ute |
| 4 | The Long Driveway | 46–52 | 3 | 28 | 6 | `multiLane` (3-way splits/mazes) | Wētā Broodmother, Ram Raider, Ute |
| 5 | Magpie Season | 40–44 | 3 | 22 | 6 | `skyAssault` | Swooping Magpie, Alpine Kea, Shaggy Shaman, Ute |
| 6 | Low Tide at the Crib | 40–44 | 2 | 20 | 6 | `tideCycle` (16 s speed surge + 1.5× yeet) | Kea, Ram Raider, Ute |
| 7 | Dairy Run | 38–42 | 3 | 14 | 6 | `fastBuild` | Ram Raider, Ute, Feral Mower |
| 8 | Council Inspection | 34–38 | 2 | 24 | 2 | `finale` | Backcountry Red Ute + Council Inspector Boss |

- **Invariants:** Ground enemies use `e.useNav` + `navNext`/`navDist` 2 m BFS flow-field recovery whenever knocked off-route or navigating barricades (`navDist === 0` steers cleanly to `GOAL`), guaranteeing `0` stuck soft-locks across 40/40 generated maps and 20-seed multi-level runs.

---

## 4. Unified Settings, Audio & Visual Specs

- **Unified Settings Modal (`#settings`):** Accessible from both Title and Pause (`Esc` / Back returns cleanly). All controls persist in `localStorage` (`try/catch`-guarded):
  - Mouse Sensitivity (`0.4×–2.5×`), Invert Y-Axis (`On/Off`), Field of View (`55°–90°`, dynamically updates `camera.fov` + `resize()`), SFX & Commentator Volume (`0–100%`), Music Volume (`0–100%`).
- **Commentator (`commentator.js`):** Kiwi commentator lines (*PAIR OF 'EM!*, *TRIPLE SORT!*, *ABSOLUTE SCENES!*, *TOO GOOD, BRO!*, *TAKEN THE CUP!*) using optional `sfx/*.mp3` clips with an automatic loud `en-NZ` `speechSynthesis` fallback when offline clips are absent (`Audio-Studio` YuE2 status logged in `docs/iteration/PARKED.md`).
- **Automated Gate Suite (`source/tools/`):**
  - `node tools/check.mjs`: G1 Build + `< 2 MB` size + `index.html` copy, G2 Playwright real-GPU smoke (`0` errors across desktop & mobile), G3 (`soak.mjs`, `stucktest.mjs`, `levels.mjs 40`), G4 (`playtest.mjs --l1 --strict` + full 20-seed 5-level `playtest.mjs --seeds 20 --json`), G6 CDN/sim isolation checks.
  - `node tools/evidence.mjs <tag> --perfSec 120`: Builds full `docs/iteration/evidence/<tag>/` pack (`metrics.json`, `gates.json`, `strings.txt`, `playtest.log`, 6 fixed camera poses, yaw sweeps, 3-resolution HUD captures, `48 px` icon sheet, offline boot probe, and real-GPU 120 s `perf.json`).
