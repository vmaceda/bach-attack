# BACH ATTACK! — Domain Context & Glossary

Canonical vocabulary for `source/src/sim/`, `contracts.js`, `hud.js`, `render/`, and `tools/`.

- **Bach** (`layout`): One playable stage/arena (house, porch, lawn, obstacles, pits, doors, fridge goal). In Campaign, Levels 1–8 each generate a distinct randomised bach from `LEVEL_BLUEPRINTS`; `?classic=1` forces the original handcrafted `classicLevel()`.
- **Fridge** (`S.fridge` / `goal`): The objective on the south porch holding 25 beers (cold tinnies). Pests reaching it drain beers and trigger `fridge` events; 0 beers = loss.
- **Pest** (`S.enemies`): Attacking Kiwi nuisance fauna and bosses (`gull`, `magpie`, `shaman`, `possum`, `raider`, `mower`, `pukeko`, `hedgehog`, `kea`, `weta`, `wetaling`, `boss`, `ute`, `collie`). Note: **Shaggy Shaman** (`shaman`) is kept unchanged per R12 decision.
- **Trap** (`S.traps` / `TRAPS`): Player-placed defences across 3 mount types (`floor`, `wall`, `ceil`, `any`) costing **shrapnel** (`S.money`). Campaign unlocks traps from Level 1 (`4` starter traps) through Level 5 (`11` total); Endless/Daily unlock all 11 immediately.
- **Mount** (`T.mount`): Placement surface constraint (`floor`, `wall`, `ceil`, or `any` for floor/roof).
- **Yeet** (`yeet` / `pit`): Knocking a pest off a ledge or into a compost pit/gully for an instant pit kill and combo/fever bonus.
- **Shrapnel** (`S.money`): In-run currency dropped by pests, wave clear bonuses, and pickups (`80%` sell refund between waves, `60%` mid-wave).
- **Golden Tinnies** (`meta.tinnies`): Persistent meta-progression currency spent at the **MitarTin Workbench** on permanent perks (`WORKBENCH_PERKS`).
- **Wave** (`S.wave`): One assault schedule of pest groups from north/side doors (`spawnQ`). Campaign uses shorter 5–6 wave levels (`L1: 5`, `L2–L7: 6`, `L8: 2` boss finale); Endless is infinite.
- **Level** (`S.level`): A full bach stage; clearing all waves of a level refunds 100% of placed traps, offers a 3-choice **Boon** (`BOONS`), and generates the next level.
- **Combo** (`S.combo` / `e.chain`): Scoring hits from multiple distinct traps/hazards/weapons on the same pest before it dies, multiplying shrapnel bounty and building Fever.
- **Chur Fever** (`S.fever`): Overdrive state granting infinite Fizz, faster fire/move/dash, 2× shrapnel, and overclocked nearby traps.
- **Ghost Chips** (`S.rain` / `CHIPS`): Super meter charged to 40 pest points (non-chip kills), activated via `F`/UI button. Rains transparent blue Ghost Chips that turn non-boss pests into evaporating blue souls (`"You know I can't grab your ghost chips!"`), deal `20` damage to bosses without soul evaporation, and give flying pests a 50% dodge chance.
- **Blueprint** (`LEVEL_BLUEPRINTS`): Per-level generator specification controlling arena width/depth, feature set, door count, build timer, featured pest/traps, and level rule twist (e.g., 2× yeet shrapnel, cyclic low-tide shortcut).
