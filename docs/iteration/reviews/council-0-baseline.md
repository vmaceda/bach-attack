---
created: 2026-12-07
council-type: standalone
---

# Council Report

Subject: BACH ATTACK! at commit `476fce5`, reviewed against Chris Barlow's playtest feedback. The full review with evidence is in `docs/iteration/REVIEW.md`.

## Animal Perspectives

### Bear — Vision & Direction
- The vision is clear and strong: a Kiwi bloke defending the beer fridge from pests and a council inspector. A great deal was built in a week.
- The game has grown wide while the first five minutes have not kept up. Level 1 is a full-size random map (about 50 × 196 m); the handcrafted bach only loads with `?classic=1` (`source/src/main.js:39`).
- There is no written goal for "good": no spec, criteria or definition of done.
- Direction: freeze new systems for three iterations. First five minutes, then level identity, then polish.

### Cat — Risk & Scope
- A crash in wave 1: `source/src/render/view.js:1654` indexes `PEST_LINES` for pest types that have no lines; pūkeko arrive in wave 1. The error is swallowed and the frame is skipped.
- The safety net has holes: `levels.mjs` fails (29 of 40), `balance.mjs` uses coordinates for a map that no longer loads, and no automated player clears level 1.
- Difficulty is a quiet walk then a cliff: ten pest types in five waves, 119 pests in wave 8, up to five bosses in wave 10 of level 1.
- The "Shaggy Shaman" can read as a caricature of Māori spirituality. That is Victor's call.
- Three unattended iterations could add features and make the game worse unless gates block it.

### Owl — Process & Structure
- The structure is sound: headless sim, read-only renderer, template `build.mjs`.
- The process half of the whiteout method is missing: no spec, state file, scripted playtest, blind critic or hero-pose captures; visual checks run on software rendering.
- The README has drifted from the code in at least seven places.
- Sequence: decisions (grill Victor), gates, build, review, three times, with a state file.

### Puppy — Opportunities & Momentum
- The Council Inspector is the best joke in the game; do more in that vein.
- The trap blurbs, some of the best writing, are hidden in tooltips that can't be reached under pointer lock.
- Quick wins: one line fixes invert-Y, one binding makes Q work, one call shows the build banner, and a small level 1 already exists.
- Untapped material: pavlova, togs, pāua, hāngī, sandflies, ghost chips, the wop-wops, a tiki tour.

### Rabbit — Resources & Stakeholders
- Victor owns the game and every creative decision. Chris is a playtester offering a review. The audience is New Zealanders. The base method is Camilo Pestana's.
- Already available: headless sim, 17 tools, the classic level, a working build. Missing: a playtest bot, real-GPU capture, real icons.
- Victor's side needs Claude Code, two plugin sets and about an hour for the grilling, which cannot be unattended.
- New art must be procedural; the method allows no asset files.

### Wolf — Cohesion & Balance
- Rendering and content received most attention; onboarding, HUD clarity and controls received little. Hotbar "icons" are 22 px coloured dots, three of them blue.
- The loudest voice is not Kiwi: the commentator's lines are arena-shooter lines, and several strings lean Australian.
- Mouse-and-keyboard players are the neglected group: invert on by default, Q dead, no sensitivity, unconfirmed restart.
- Keep Victor at the centre: hand him choices, not verdicts.

## Consensus

**Common themes.** The concept and humour are strong. The weakness is the first five minutes: an oversized level 1, wrong control defaults, an unreadable hotbar and no onboarding. The tools cannot currently say whether the game is balanced.

**Key tensions.** More Kiwi content versus a content freeze (resolved: add jokes and level identity, not systems). Better graphics versus cheap charm (resolved: polish and readability, not realism). Unattended builds versus Victor's authority (resolved: he decides everything first; the build implements only what he confirmed).

**Assessment.** A funny, technically solid game whose opening hides how good it is. Most high-value fixes are small. It needs criteria and gates more than features. Indicative baseline against the proposed criteria: about 40 of 100, with three of seven gates failing.

## Recommended Next Steps

1. Fix the first five minutes: small level 1, the wave-1 crash, control defaults, the build banner, readable icons.
2. Give levels identity and a real difficulty curve, and repair the tools that measure it.
3. Lean harder into New Zealand in the places players look and listen.
4. Polish the look without losing the charm.
5. Run this as three gated iterations scored against written criteria, after Victor has confirmed every decision.
