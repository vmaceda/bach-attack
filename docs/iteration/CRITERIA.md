# BACH ATTACK! — criteria

This is how each iteration is judged. It borrows its shape from [kea-game](https://github.com/cgbarlow/kea-game) and the [whiteout-onefile](https://github.com/elcronos/whiteout-onefile) method: **gates** that a tool checks and that must all pass, plus **scored criteria** that independent reviewers mark from evidence.

Victor may change any weight, threshold or criterion during the grilling session. Once the build starts, the criteria are fixed for all three iterations so the scores can be compared.

## Priorities when criteria conflict

1. Fun in the first five minutes
2. Funny to New Zealanders
3. Levels that differ and get harder
4. Looks and polish
5. File size

## Guardrails

These are not scored. Breaking one fails the iteration.

- **Victor's decisions stand.** Nothing is built that `docs/iteration/DECISIONS.md` rejects.
- **One file.** `index.html` is the whole game, under 2 MB, with no CDN and no `data:` blobs.
- **Procedural.** New textures, icons, models and sound effects are generated in code. No new asset files. The existing `music/` and `sfx/` MP3s stay optional: the game must be fully playable from `index.html` alone.
- **The split holds.** `source/src/sim/` imports no three.js and touches no DOM, and still runs headless in node.
- **Same game.** Bazza, the fridge, the pests, the traps and the tone are recognisably the same. Changes to named characters need a decision from Victor.
- **The joke is on the situation.** Pests, bureaucracy and the long weekend are fair game. Real people, real organisations and cultures are not.

## Gates

All seven must pass in the same build. `npm run check` (added in iteration 1) runs them and exits non-zero on any failure.

| Gate | Passes when | Status at review |
|---|---|---|
| **G1 Build** | `npm run build` succeeds; `index.html` is under 2 MB with no `data:` blobs; the game boots with `music/` and `sfx/` removed | Passes |
| **G2 Clean run** | A scripted five-minute session logs zero console errors, zero page errors and nothing in `window.__errors` | **Fails** (wave-1 `TypeError`) |
| **G3 Sims** | `soak.mjs` and `stucktest.mjs` pass; `levels.mjs` reports 40 of 40; no NaN | **Fails** (29 of 40) |
| **G4 Playtest** | The reference bot clears level 1 on at least 18 of 20 seeds; an idle player loses level 1; the win, lose and restart paths all run | **Fails** (no bot clears level 1) |
| **G5 Performance** | On a real GPU at 1080p, a fixed two-minute bot run averages 16.7 ms or less per frame with 99th percentile 33 ms or less | Not measured |
| **G6 Method** | The guardrails above hold: `sim/` runs headless, and no asset files, CDN links or `data:` blobs were added | Passes |
| **G7 Docs** | Every control, trap, pest, level and number stated in `README.md` matches the code | **Fails** |

Real GPU means not SwiftShader or llvmpipe. The existing tools pass `--use-angle=swiftshader`; captures and performance runs must not.

## Scored criteria

Seven criteria, 100 points. Each reviewer gives each criterion 0–10 from the evidence pack. The criterion's mark is the **median** across reviewers.

**Score = Σ (weight × median ÷ 10).**

**An iteration passes at 80 or more, with no criterion below 6 and every gate green.**

| # | Criterion | Weight | Baseline |
|---|---|---|---|
| C1 | Fun in the first five minutes | 20 | 3 |
| C2 | Level design and progression | 20 | 3 |
| C3 | Kiwi humour and authenticity | 20 | 6 |
| C4 | Challenge and balance | 10 | 3 |
| C5 | Controls and feel | 10 | 4 |
| C6 | HUD clarity | 10 | 3 |
| C7 | Look and charm | 10 | 6 |
| | **Total** | **100** | **about 40** |

The baseline is the Council's estimate from the [review](REVIEW.md). It is indicative: it was marked from evidence but before the measuring tools below existed.

### Marking scale

| Mark | Meaning |
|---|---|
| 9–10 | You would show this to a mate without apologising for anything |
| 7–8 | Good. Small rough edges a player might not notice |
| 5–6 | Works, but a player notices the problem within a minute |
| 3–4 | Gets in the way of playing |
| 1–2 | Broken or missing |

Reviewers give evidence for every mark and list concrete defects. They do not praise.

### C1 — Fun in the first five minutes (20)

A new player, with no instructions, is playing and grinning inside a minute.

Checks the evidence pack must report:
- Seconds from clicking start to the first pest on screen on level 1 (target: 20 or less, including build time if the player does nothing clever).
- Distance from player spawn to the nearest pest door on level 1 (target: 40 m or less).
- Whether the objective, placing a trap and sending the wave are each prompted on a first run.
- Whether a first-time bot that only follows on-screen prompts places a trap and survives wave 1.
- Kills, combos or yeets in the first two minutes of the reference bot's run.

### C2 — Level design and progression (20)

Level 1 is small and teaches. Later levels differ in size and tempo, and each asks for a different plan.

Checks:
- Arena size, route length, door count and build timer for levels 1–8, as a table. Level 1 is the smallest; at least one later level is clearly large and at least one is clearly fast.
- Each of the first six levels has a distinct combination of size, tempo, featured pest and rule.
- **The one-plan test.** A single fixed build order must not clear all of levels 1–6. At least three levels need a build order of their own for the bot to clear them.
- New pests and traps are introduced no faster than one of each per level after level 1.

### C3 — Kiwi humour and authenticity (20)

A New Zealander recognises their own summer and laughs. Someone who has never been here still knows which country this is.

Checks:
- **The where-is-this test.** A reviewer who sees only the on-screen strings and screenshots, with the title removed, names New Zealand without hesitating.
- A count of distinct New Zealand references a player sees or hears in the first five minutes (target: one every 20 seconds or better), and across levels 1–6.
- No strings from the Australian-leaning list in the review remain, except where Victor chose to keep them.
- The loudest moments (commentator, banners, level intros, game over) carry local jokes.
- Every pest type has voice lines.
- Nothing mocks a real person, organisation or culture.

### C4 — Challenge and balance (10)

Easy to start, hard to finish, and never unfair.

Checks, over 20 seeds each:
- Reference bot clear rate: level 1 at 90% or more, level 3 between 50% and 80%, level 5 between 20% and 50%.
- Idle player loses level 1 by wave 3.
- Beers lost per wave rises broadly through a level with no single wave more than double the one before.
- No soft-locks: every wave ends within its time limit in every run.

### C5 — Controls and feel (10)

Nothing needs changing before you can play.

Checks:
- A table of default bindings and settings against the genre norm: WASD, Space, Shift, mouse look not inverted, Q or wheel to swap, number keys for slots, Esc to pause.
- Every key the game tells the player about does what it says.
- Sensitivity and invert are adjustable and remembered.
- No destructive action happens on a single unconfirmed key.
- Gamepad and touch still pass their existing checks.

### C6 — HUD clarity (10)

You can tell what you are holding and what you are about to build at a glance.

Checks:
- **The icon test.** A reviewer shown each trap and weapon icon alone at 48 px, with a list of names, matches at least 80% correctly.
- The current weapon is visible near the centre of the screen for at least a second after a swap.
- No overlapping or clipped HUD elements at 1920 × 1080, 1280 × 720 and mobile landscape.
- Each thing has one name everywhere.

### C7 — Look and charm (10)

Sharper than before, and still unmistakably BACH ATTACK!.

Checks:
- Six fixed camera poses plus two random-yaw shots, captured on a real GPU, before and after.
- **Blind A/B.** A reviewer who doesn't know which is which prefers the new build on at least four of six poses.
- **The same-game test.** The same reviewer agrees both sets are obviously the same game.
- No placeholder-looking surfaces, no full-screen overlays that hide play for more than a second.

## Who marks

Seven reviewers, each a separate subagent with a fresh context: the six Council animals (Bear, Cat, Owl, Puppy, Rabbit, Wolf) and Simon, who also writes the synthesis. They see the criteria, the evidence pack and the build. They do not see the builders' reasoning or earlier scores.

Where a check above is a blind test, a separate subagent runs it and only the result goes into the evidence pack.

## The evidence pack

Built by `npm run evidence` (added in iteration 1) into `docs/iteration/evidence/iter-N/`:

- `gates.json` — each gate, pass or fail, with the tool output
- `metrics.json` — every number the checks above ask for
- `shots/` — the six poses, two yaw shots, title, HUD at three sizes, icon sheet
- `strings.txt` — every player-facing string
- `playtest.log` — the reference bot's runs

## Stop rules

- Run exactly three iterations.
- After the third, the gates must all be green. Keep fixing until they are; fix regressions only, add nothing.
- If the third iteration scores under 80, do not start a fourth. Ship the best-scoring build and list what is left in the final report.
- If an iteration scores lower than the one before, revert to the earlier tag and redo the iteration from there with a smaller scope.
