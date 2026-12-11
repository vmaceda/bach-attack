# BACH ATTACK!

A third-person shooter trap-defence game set in a suburban Kiwi bach. Seagulls, possums and one feral ride-on mower
are after the beers in the bach fridge. You have wet decking, flying jandals, a sausage sizzle, Yeast Spread and a No. 8 wire
farm gate to stop them.

**`index.html` is the whole game:** one ~1.0 MB file (~285 KB gzipped), plus the optional `music/` (~8 MB) and `sfx/` (commentator, ~50 KB) folders of MP3s. The game file itself has no external CDNs, no external asset files, and zero embedded media `data:` URIs (only an empty `<link rel="icon" href="data:,">` placeholder to prevent a browser 404).
It follows the same model as WHITEOUT: three.js r180 is bundled by esbuild into a single HTML file, every texture is
drawn on a canvas at load time, and every sound is synthesised with Web Audio.

## Controls

| Action | Input |
|---|---|
| Mouse look | Click the game to capture the mouse (Pointer Lock). Pitch is clamped to −35° … +65°. Invert-Y defaults to **Off** (configurable with sensitivity & FOV in **Settings** and Pause) |
| Fallback look | If Pointer Lock is blocked (for example in a sandboxed iframe), the game switches to **right-drag to orbit** (middle-drag and Alt+left-drag also work), and you aim at the 3D point under the cursor |
| Move / jump / dash | WASD (camera-relative) · Space · Shift (short cooldown, brief invulnerability) |
| Fire | LMB. **El in Pea Fizz Cannon**: headshots ("cracker shots") do 2.2× damage and knock the target back. Press **Q** or scroll the mouse wheel to swap to the **Mince Pie Launcher** (lobbed, splash damage) |
| Alt-fire / Shaken Can | Hold **RMB** (or touch **LT ALT**) to shake up & lob a **Shaken Can Bomb** (`30` Fizz explosive cluster burst) |
| Build | B toggles build mode. 1–9, 0, and − select a trap (unlocking from 4 starters on Level 1 to all 11 by Level 5 in Campaign; all 11 unlocked immediately in Endless & Daily). LMB places, R rotates directional traps, E/U upgrades, X or RMB sells for an 80 % refund (between waves, 60 % mid-wave) |
| Waves | G starts the next wave early, with bonus shrapnel for the time left on the build timer |
| Super | F calls in **Ghost Chips** when the gauge is full |
| Meta | **Settings** (Title & Pause) adjusts Mouse Sensitivity (`0.4×–2.5×`), Invert-Y, FOV (`55°–90°`), SFX Volume & Music Volume (saved in `localStorage`) · P or Esc pauses · Tab frees the cursor without pausing · M mutes everything · N toggles the music · V toggles the commentator · Backspace asks before restarting · Enter restarts from the end screen |

## Campaign progression & random levels

Campaign levels are **5–6 waves** (`5` waves on Level 1, `6` waves on Levels 2–7, `2`-wave boss finale on Level 8). Clear a level and your traps are packed into the ute (100 % refund), the fridge gets a restock
from the dairy (+6 beers), you pick 1 of 3 run **Boons**, and you're dropped into a **brand-new, randomly generated bach** — "Uncle Dave's Crib,
Raglan", "The Johnsons' Glamping Disaster, Piha"… Endless mode keeps scaling forever with dairy restocks every 5 waves.

The generator (`source/src/sim/levelgen.js`) builds a **compact starter bach (~32 × 50 m)** on Level 1 so action starts within seconds, and progresses across **8 distinct campaign blueprints (`LEVEL_BLUEPRINTS`)** (*Starter Bach*, *The Compost Gully* `2×` yeet bonus, *Carport Rush* `12 s` fast-build, *The Long Driveway* 3-lane fork, *Magpie Season* sky assault, *Low Tide at the Crib* cyclic speed tides, *Dairy Run*, and *Council Inspection* 2-wave finale). Segments compose north → south from **Gully**, **Carport**, **Overpass**, **Courtyard**, **Bridge**, **Split**, and **Crossroad**. `tools/levels.mjs` validates 40/40 generated maps (`?classic=1` loads the original "Suburban Bach Chokepoint", `?seed=N` replays a run).

## Super power: GHOST CHIPS

Every pest you sort charges the **Ghost Chips gauge** (bottom right): seagull 1, possum 2, mower 5,
40 points to fill. When it's full the carton glows and jiggles, and **F** (or clicking the box) calls it in:

1. The sky turns spectral blue, Bazza yells *"YOU KNOW I CAN'T GRAB YOUR GHOST CHIPS!!"*, and panicked pests react.
2. Transparent blue Ghost Chips pour from the sky for 4.5 s: non-boss pests struck by a chip die and evaporate as rising blue souls asking *"You know I can't grab your ghost chips!"*.
3. **Flying pests** (Magpies, Keas, Shaggy Shamans) have a 50% chance to swoop and dodge incoming Ghost Chips. **Multi-hit bosses** take `20` damage per chip without soul evaporation.

Chip kills don't recharge the gauge, and the charge carries over between waves and levels.

## Commentator

Recorded call-outs in `sfx/` (next to `index.html`), each played at the moment its file name describes:

| Clip | When |
|---|---|
| `double-kill.mp3` | 2 pests sorted within 1.6 s of each other |
| `multi-kill.mp3` | 3–5 pests in one burst |
| `unstoppable.mp3` | 6+ pests in one burst, or a Rain of Chips that sorts 10+ |
| `dominating.mp3` | 25 pests in a row without losing a beer, or 3 waves in a row cleared with no beers lost |
| `you-have-won-the-match.mp3` | clearing a level (5–6 waves in Campaign, or 2 waves in Level 8) |

Kills from traps, weapons, the compost gully and Ghost Chips all count. One clip plays at a time; a bigger moment
cuts off a smaller one, never the other way round. Each call-out slams Kiwi commentator text across the top of the screen (*PAIR OF 'EM!*, *TRIPLE SORT!*, *ABSOLUTE SCENES!*, *TOO GOOD, BRO!*, *TAKEN THE CUP!*) and falls back cleanly to loud `en-NZ` `speechSynthesis` if optional `sfx/` clips are absent.
**V** toggles the commentator; **M** mutes everything. Bazza and the pests still chatter in speech bubbles with the
gibberish blurt voice.

## Characters

- **Bazza, Defender of the Bach** (you): sun-browned, swept mullet and wraparound sunnies under a backwards navy-and-gold cap, tight black `"CHUR!"` / `"BAZZA 08"` tee, fern-tattooed arms, pounamu on a cord, red-and-black Swandri tied around the waist, tradie shorts with a tool belt, and Red Band gumboots. Carries a chunky brass-and-glass pressurised **El in Pea Fizz Cannon** (gauges, hose, flared nozzle) and a **Mince Pie Launcher**. Idle him and he dances, drums his belly or blows bubble gum. He talks constantly.
- **Seagull Bandit**: ruffled plumage, heavy-lidded shifty eyes, smug hooked beak, a bottle-cap monocle on a chain and
  a stolen tinny clutched to its chest. Posh and greedy ("Indeed. MINE."). Poops on you; near the fridge it may
  **swoop** straight at it.
- **Possum Burglar**: huge unhinged eyes and a toothy grin, bushy ringed tail with a cloth tie, green bandana, patched
  leather vest and tool belt, a twirling grappling hook and a bulging **SWAG** sack. Lobs pine cones and bum-wiggles
  when one lands.
- **The Grim Cutter** (feral ride-on mower): rune-etched dark iron armour that glows red, burning red headlight eyes,
  a fanged snarling grille and spiked bumper, a vine-wrapped skull on the hood, horned seat with chains, spiked tyres,
  sparking blades and twin exhausts belching black smoke and flame. Roars instead of honking.

(Beer labels are generic "BACH GOLD" rather than real brands.)

## Smarter pests and alternative paths

- Most generated maps include one or two **forks**: a house in the middle with a lane down each side (one a raised
  deck, the other under a pergola), so every door has several routes to the fridge. Pests spread across them.
- Each wave and level raises the **Pest IQ** (shown in the wave panel). Thinking pests:
  - pick the **least-trapped route** when they spawn and **re-plan before forks** as you build ("REROUTE!");
  - **jump** floor traps (gulls flap higher and further) or **side-step** them when there's room;
  - **dash** out from under a dropping No. 8 wire gate or gumboot stomper;
  - mowers are too heavy to jump and think slowly, but they still choose routes.
- Level 1 pests are thick as; by level 5–6 they read your build, so trap every branch.

## The level: "The Suburban Bach Chokepoint"

```
 N   [door L]  ▌divider▐  [door R]      ← garage block (spawns)
          courtyard merge  ⟶  chokepoint (bach wall | low hedge)
 ┌bach┐ ║ WET DECK (y 0.6) ║  COMPOST GULLY (y −7)  │porch/catwalk (y 2.4)
 │wall│ ║  jandal → → → → →║→ yeet                  │ rail, steps at both ends
 └────┘ ║                  ║                        │
 carport wall │ CARPORT (roof 2.8: gate mounts) │ shed
          yard · 🍺 BACH BEER FRIDGE & PIE WARMER   S
```

- **Two spawn doors (north):** the doors are split by a brick divider. Both lanes merge in the courtyard into one chokepoint.
- **Wet deck and gully drop (mid lane):** a raised timber deck runs beside a 7 m compost gully. The bach's east wall,
  at x = −5, is the jandal wall: wet decking skids pests toward the edge, and a jandal yeets them in. Pests that fall
  into the compost die.
- **Carport archway (late lane):** a low roof supports floor, wall and overhead traps together. Yeast Spread, a sizzle and the
  gate are the intended combination here.
- **Objective (south):** the fridge, with an integrity ring on the ground that shifts from green to red and pulses
  faster as the beers run out. Pests that reach it take 1, 2 or 5 beers. If all 25 go, you lose.
- **Porch catwalk (east):** a raised vantage point above the gully, with steps down to the courtyard and to the yard.
  Shots and the aim ray pass between the railing's balusters.

## Traps and pests

| Trap | Mount | Unlock | Effect |
|---|---|---|---|
| 1 Wet Decking (150) | floor | L1 | Low traction plus a sideways skid. R picks the skid direction (4 options) |
| 2 Flying Jandal (275) | wall | L1 | Launches a giant spinning jandal across the lane. R angles it (3 options) |
| 3 Sausage Sizzle (225) | floor | L1 | 0.7 s of steam as a warning, then a 55-damage burst plus burning |
| 4 Yeast Spread Floor (100) | floor | L1 | Slows pests to 28 % speed, with a short linger after they leave |
| 5 No. 8 Wire Gate (375) | ceiling | L3 | Drops after a short delay: 95 crush damage and a 1.6 s stun |
| 6 Chilly Bin Launcher (300) | floor | L2 | Fires pests high into the air. R picks landing direction |
| 7 Electric Fence (250) | wall | L4 | Hot-wired No. 8 wire: zaps everything in front of it (18 damage, short stun) |
| 8 Gumboot Stomper (325) | ceiling | L3 | Giant gumboot piston: fast, repeated stomps (42 damage, short stun) |
| 9 Pallet Barricade (125) | floor | L2 | Blocks lanes and funnels pests into killboxes |
| 0 Whirligig Clothesline AA (260) | any | L5 | Auto-spinning clothesline turret shooting flyers from floors or roofs |
| − Laser Kiwi Scarecrow (340) | any | L5 | Long-range AA laser targeting Shaggy Shamans & flyers first |

## Pests & How to Beat Them

| Pest | Behaviour & Threat | How to Beat It |
|---|---|---|
| **Chip-Thief Seagull** | Fast, fragile ground swarmer. Poops on Bazza and surges near the fridge. | Any floor/wall trap or quick **El in Pea Fizz Cannon** headshots. |
| **Swooping Magpie** | Flies over floor traps and dives at Bazza's head at high speed. | Place **Whirligig Clothesline AA (`0`)** or **Laser Kiwi Scarecrow (`-`)** on floors/roofs, or swat mid-dive. |
| **Shaggy Shaman** | High flyer that projects a green shield dome over nearby pests (`SHIELDED!`). Sacrifices itself to freeze Bazza (`1.5 s`) if it gets close. | **Laser Kiwi Scarecrow** prioritises Shamans first; sniping the Shaman shatters its shield and stuns everything underneath. |
| **Pine-Cone Possum** | Stops at mid-range to lob pine cones that disable traps for `4 s` and yoinks dropped shrapnel. | Rush it with **Fizz** / **Mince Pie**, or hit it from behind while it's frozen in headlights. |
| **Dairy Ram Raider** | Fast heavy rusher that charges Bazza and smashes **Pallet Barricades**, exploding on impact. | Place **Wet Decking** to make it skid wildly into a **Compost Pit** or **BBQ**, or detonate it early with a **Mince Pie**. |
| **Feral Ride-On Mower** | `340 HP` armoured juggernaut (`mass 4.5`) that shrugs off light knockback and chews up floor traps. | Slow it with **Yeast Spread Floor** or **Steaming Gravy Puddle**, then stack **No. 8 Wire Gate** + **Sausage Sizzle** + **Chilly Bin Launcher**. |
| **Feral Pūkeko** | High-speed swamp sprinter in a stolen hi-vis vest. Vaults (`PARKOUR!!`) over Barricades & Yeast Spread, high-steps over Wet Decking without slipping, panics (`KEEE-AWK!!`) into a `1.75×` zig-zag when aimed at, and pries extra coins out of the fridge with its butter knife. | Pin its spindly legs for `3 s` with a **Steaming Gravy Puddle**, catch it mid-vault with **No. 8 Wire Gate** / **Gumboot Stomper** / **Flying Jandal**, or blow it off-path. |
| **Spiky Hedgehog** | Curls into a spinning bowling ball (`SONIC MODE!`) when hit by light shots/traps or Wet Decking. Takes `70%` reduced damage from Fizz/Whirligig Clothesline AA while rolling, **pops Flying Jandals** (disabling the launcher for `3.5 s`), and ricochets off walls like a pinball. | Launch a **Shaken Can Bomb** or **Mince Pie** to crack it open (`1.35×` bonus), fry it with **Sausage Sizzle / Electric Fence / BBQ**, or bog it down in a **Steaming Gravy Puddle** to uncurl it. |
| **Cheeky Alpine Kea** | Mountain parrot in a tool belt. Dismantles traps (`5 s` disable), pickpockets uncollected shrapnel (`KEEE-AAA! YOINK!`), slaps Bazza's screen with a windscreen wiper blade, and throws **guided butter knife missiles** that home in on Bazza. | Snipe it out of the sky with **Laser Kiwi Scarecrow / Whirligig Clothesline AA**, dash behind cover to break knife homing, or blast it away from your traps. |
| **Wētā Broodmother & Baby Nymphs** | Mahogany-armoured matriarch in a floral sunhat. Kicks Bazza backwards if circled, spills `2` baby **Wētālings** on heavy hits (`>= 30` dmg), and bursts into `6` hyper-fast ankle-biting nymphs on death (latching onto Bazza's gumboots for `0.65×` speed until you **Jump** or **Dash**). | Drop a **Steaming Gravy Puddle** under her before the killing blow to trap the whole swarm, or finish her with **Sausage Sizzle**, **BBQ**, or a **Compost Pit yeet** (`FRIED THE EGGS!`) to prevent the hatch! |
| **The Council Inspector (Boss)** | `1150 HP` titan with a frontal riot shield (blocks front Fizz shots), shockwave slam, red-tape tickets, and trap-demolish charges. | Flank behind him for **`2×` backstab damage**, or hammer him with **No. 8 Wire Gate**, **Gumboot Stomper**, **Mince Pies**, and **Shaken Cans**. |
| **Backcountry Red Ute & Sheepdog Pip (Boss)** | `640 HP` (`4` beer drain) fast red ute driven by **The Good Keen Bushie** — appears mid-wave from Level 2+ and on boss waves. Deploys **Sheepdog Pip** (`110 HP`) to herd/bite Bazza unless distracted by nearby Dairy Ram Raiders. Leaves a smoking wreck saying *"Bugger."* | Bog the ute in **Yeast Spread** or **Wet Decking**, or stun it with **Pallet Barricades** for `1.6×` damage. |

**Combos & Synergies:** every trap, weapon or environment hit on a pest is tagged. If a pest takes a different tag within `3 s` and its chain contains at least one trap, it triggers a combo link (paying out shrapnel + charging **CHUR FEVER** overdrive). Key synergies:
- **Electro-Skid:** Wet Decking + Electric Fence (`1.45×` dmg + stun)
- **Flaming Spread:** Yeast Spread Floor + Sausage Sizzle (`1.4×` dmg + `3 s` burn)
- **Airborne Slam:** Chilly Bin Launcher (or airborne) + Flying Jandal / Gate / Stomper (`1.35×` dmg)
- **Environmental Hazards:** Flick, knock, or shoot **BBQs**, **Wasp Nests**, and **Downed Power Lines** for reusable area bursts.

## Look and sound

- **Graphics:** physical (Preetham) sky baked into an image-based-lighting environment, a 4096² soft sun shadow map,
  PBR materials with normal and roughness maps generated from every procedural texture, ~30,000 instanced grass
  blades swaying in the breeze, a reflective animated sea, organic tree canopies (pohutukawa in flower) and rolling
  hills. A post chain adds ground-truth ambient occlusion (GTAO), soft bloom, AgX filmic tonemapping and a warm summer
  colour grade with vignette and grain. `?q=med` drops AO, `?q=low` turns post-processing off; an auto-governor does
  the same if the frame rate sags.
- **Music:** three soundtrack MP3s live in `music/` next to `index.html`: **Island Defense March** plays on the
  title screen, and every level picks a random track (*Kiwi Quest*, *The Great Kiwi Heist*, *Island Defense March*,
  never the same twice in a row), crossfading between levels. Browsers only allow audio after the first click or key,
  so the title track starts then. Every 9–22 s a farmyard gag plays over the top (a sheep, a tūī, cackling gulls or a
  distant cow). N toggles the music, M mutes everything. If the `music/` folder is missing (for example when you copy
  only `index.html`), a procedural ukulele-and-kazoo ditty plays instead, so the single file still works on its own.

## Source layout (`source/`)

The build is the same as WHITEOUT's: `build.mjs`, `glsl-min.mjs`, `template.html` with `/*CSS*/` and `/*SCRIPT*/`
slots, esbuild IIFE output, and a hard 2 MB budget.

```
src/
  contracts.js      level-1 boxes, traps, enemies, waves (+ generated waves), economy. Pure data
    levelgen.js     (in sim/) random level layouts: boxes, doors, enemy paths, goal, porch, decor anchors
  sim/              simulation: no three.js, no DOM, runs headless in node
    world.js        AABB collision, heightAt, raycast, sphere sweep (also used for camera collision)
    index.js        player, weapons, blower, traps, enemies + path following, projectiles, waves, combos, placement
    loop.js         fixed-step accumulator (from the onefile-aaa cookbook)
  render/           three.js, read-only view of sim state
    scene.js        renderer, sun/hemi/shadows, sky dome, level meshes generated FROM the collision boxes, set dressing
    textures.js     procedural canvas textures (grass, planks, weatherboard, corrugated iron, hedge…)
    models.js       Bazza, 14 pests, all 11 traps, translucent build ghosts
    fx.js           pooled point-sprite particles + projectile / coin pools
    post.js         EffectComposer: GTAO, bloom, colour grade, OutputPass, quality governor
    view.js         state → meshes sync, TPS camera rig (swept shoulder + boom), events → FX/audio/HUD
  input.js          Pointer Lock + drag-orbit fallback, keyboard, edge-triggered presses
  audio.js          procedural Web Audio SFX + soundtrack jukebox + mower drone + surf ambience, mute
  commentator.js    recorded commentator call-outs (sfx/*.mp3) picked from kill bursts, streaks and level wins
  hud.js            DOM HUD: wave panel and preview, shrapnel, fridge bar, hotbar, callouts, floaters, control hint
  main.js           controller: input → cmd → sim.step (60 Hz) → events → view/hud/audio; state machine
tools/  botlib.mjs · soak.mjs · balance.mjs · levels.mjs · stucktest.mjs · playtest.mjs · metrics.mjs (headless sims) · poses.mjs · capture.mjs · smoke.mjs · check.mjs · evidence.mjs (Playwright / real-GPU checks)
```

The controller only talks to the sim through a per-step `cmd` object: move vector, aim yaw, camera ray, and
edge-triggered fire, place, sell and start-wave flags. The renderer only reads `sim.state` and drains `sim.events`. That
separation is what lets `tools/balance.mjs` play all campaign waves headless in under a second.

## Build and test

```bash
cd source && npm i
npm run build          # → source/dist/index.html
npm run check          # all automated gates (build, smoke, soak, stucktest, levels, playtest)
npm run evidence       # real-GPU captures + metrics pack → docs/iteration/evidence/
npm run soak           # headless sim: trap build + all waves, NaN / stuck checks
npm run balance        # headless: dynamic build order + aimbot player, prints per-wave results
CHROME_PATH="C:\Program Files\Google\Chrome\Application\chrome.exe" npm run smoke
```

Test hooks: `?autostart=1` skips the title screen, `?drag=1` forces drag-orbit mode, `?seed=N` sets the seed,
`?cam=x,y,z,tx,ty,tz` fixes the camera, and `window.__game` exposes the game for scripts.
