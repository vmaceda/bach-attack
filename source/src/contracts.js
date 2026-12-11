// BACH ATTACK! — shared data contract. Pure data, no three.js: read by the simulation (collision, nav, waves) AND the
// renderer (meshes are built from the very same boxes, so what you see is exactly what you collide with).
//
// Axes: +X east, +Y up, +Z south. The enemy doors are NORTH (-Z), the beer fridge is SOUTH (+Z).
// Units: metres, seconds. Every solid is an axis-aligned box {min:[x,y,z], max:[x,y,z], kind, look}.
//   kind: ground | wall (wall traps mount on its vertical faces) | deck | porch | step | roof (ceiling traps) |
//         fence | fridge | prop | rail
//   look: render hint only (the sim ignores it)

export const TITLE = 'BACH ATTACK!';
export const SEED = 4207;

const B = (x0, y0, z0, x1, y1, z1, kind, look) => ({ min: [x0, y0, z0], max: [x1, y1, z1], kind, look: look || kind });

// ---------------------------------------------------------------- "The Suburban Bach Chokepoint"
export const PIT = { x0: 2, x1: 11, z0: -8, z1: 10, floor: -7, killY: -3.2 }; // the compost gully (mid-lane drop)

export const BOXES = [
  // ground slabs (top y=0) around the compost gully; the gully floor sits at y=-7
  B(-13, -8, -31, 2, 0, 30, 'ground', 'grass'),
  B(11, -8, -31, 17, 0, 30, 'ground', 'grass'),
  B(2, -8, -31, 11, 0, -8, 'ground', 'grass'),
  B(2, -8, 10, 11, 0, 30, 'ground', 'grass'),
  B(2, -8, -8, 11, PIT.floor, 10, 'ground', 'compost'),

  // boundary: garage block north (spawn doors), macrocarpa hedge east, paling fences west/south
  B(-14, 0, -33, 19, 4, -31, 'wall', 'garage'),
  B(17, 0, -33, 19, 4.5, 32, 'wall', 'hedge'),
  B(-15, 0, -33, -13, 2.4, 32, 'wall', 'fence'),
  B(-14, 0, 30, 19, 2.4, 32, 'wall', 'fence'),

  // north courtyard: the divider between the two doors (merges into the courtyard chokepoint)
  B(-1, 0, -31, 1, 3.2, -20, 'wall', 'brick'),

  // the bach itself (mid-west). Its east face (x=-5) is THE jandal wall over the wet deck.
  B(-13, 0, -10, -5, 4.2, 10, 'wall', 'bach'),
  // raised timber deck alongside the gully (no rail on the gully side, on purpose)
  B(-5, 0, -8, 2, 0.6, 10, 'deck', 'deck'),
  // low hedge so courtyard pests don't wander off the north lip of the gully (they get yeeted, not lost)
  B(2, 0, -9, 11, 1.0, -8.4, 'fence', 'lowhedge'),

  // covered carport / veranda archway (late lane): side walls + low roof (ceiling traps)
  B(-13, 0, 10, -5, 3.4, 19, 'wall', 'carportwall'),
  B(3, 0, 10, 11, 3.4, 19, 'wall', 'shed'),
  B(-5, 2.8, 11, 3, 3.3, 19, 'roof', 'carportroof'),

  // east courtyard S-bend chicane walls (reclaiming the old porch space)
  B(11, 0, -4, 15, 2.4, 4, 'wall', 'brick'),
  B(11, 0, 12, 15, 2.4, 18, 'wall', 'hedge'),

  // the core objective and friends
  B(-2.2, 0, 25, 0.2, 2.2, 26.4, 'fridge', 'fridge'),
  B(0.5, 0, 25.2, 1.7, 1.1, 26.2, 'prop', 'piewarmer'),
  B(8.5, 0, 24.5, 14, 1.6, 28.4, 'prop', 'ute'),
  B(-11.5, 0, -27, -9.5, 0.9, -25.5, 'prop', 'chillybin'),
];

export const ARENA = { x0: -13, x1: 17, z0: -31, z1: 30 };

// enemy route: two doors → courtyard merge → chokepoint → wet deck → carport → fridge
export const DOORS = { L: { x: -7, z: -29.5 }, R: { x: 7, z: -29.5 } };
const LANE = [
  { x: -1.5, z: -15 }, { x: -1.5, z: -9 }, { x: -1.5, z: -2 }, { x: -1.5, z: 7 },
  { x: -1, z: 12 }, { x: -1, z: 18 }, { x: -1, z: 22.5 },
];
export const PATHS = {
  L: [{ x: -7, z: -23 }, ...LANE],
  R: [{ x: 7, z: -23 }, ...LANE],
};
export const GOAL = { x: -1, z: 24.3, r: 1.5 };
export const PLAYER_SPAWN = { x: 4.5, y: 0, z: 21.5, yaw: 0 }; // South Yard near the Fridge, facing North down the lanes

// ---------------------------------------------------------------- feel
export const PLAYER = {
  radius: 0.4, height: 1.8, stepUp: 0.7, speed: 7.2, accel: 70, airAccel: 14, jump: 8.4, gravity: 22,
  dashSpeed: 21, dashTime: 0.16, dashCd: 1.1, hp: 100, regenDelay: 4, regen: 6, respawn: 4,
};
export const CAMERA = {
  fov: 70, dist: 4.4, shoulder: 0.95, pivotY: 1.55, pitchMin: -35, pitchMax: 65, radius: 0.28,
  sens: 0.0023, fireKick: 1.6,
};

// ---------------------------------------------------------------- weapons (Q swaps primary)
export const WEAPONS = {
  fizz: {
    name: 'El in Pea Fizz Cannon', short: 'El in Pea', every: 0.13, speed: 75, gravity: 3, dmg: 14, crit: 2.2, critKnock: 7,
    radius: 0.12, life: 1.2, altName: 'Shaken Can Bomb', altCost: 30,
  },
  pie: {
    name: 'Mince Pie Launcher', short: 'PIE', every: 0.8, speed: 27, gravity: 15, dmg: 48, splash: 3.2, knock: 6,
    radius: 0.22, life: 3, altName: 'Steaming Gravy Puddle', altCost: 35,
  },
};
export const FIZZ = { max: 100, regen: 10, comboGain: 5 };

// ---------------------------------------------------------------- traps (hotkeys 1-9)
// mount: floor | wall | ceil. dirs: how many R-rotations the trap supports.
export const TRAPS = [
  { id: 'wet', key: '1', name: 'Wet Decking', mount: 'floor', cost: 150, dirs: 4, color: '#5ad1ff', unlockLevel: 1,
    blurb: 'Freshly hosed. Pests skid sideways — R sets the skid.' },
  { id: 'jandal', key: '2', name: 'Flying Jandal', mount: 'wall', cost: 275, dirs: 3, color: '#3b7bff', unlockLevel: 1,
    blurb: 'Spring-loaded launcher fires a giant spinning jandal across the lane. Wall mount.', cd: 1.8, push: 15, lift: 5.5,
    dmg: 16, reach: 3.6, speed: 19, range: 1.0 },
  { id: 'sizzle', key: '3', name: 'Sausage Sizzle', mount: 'floor', cost: 225, dirs: 1, color: '#ff7a2f', unlockLevel: 1,
    blurb: 'Steam warning, then a scorching burst. Bread not included.', cd: 3.4, warn: 0.7, dmg: 55, burn: 10, burnT: 3 },
  { id: 'marmite', key: '4', name: 'Yeast Spread Floor', mount: 'floor', cost: 100, dirs: 1, color: '#5a3416', unlockLevel: 1,
    blurb: 'You either love it or you\'re stuck in it. Heavy slow.', slow: 0.28, linger: 0.8 },
  { id: 'gate', key: '5', name: 'No. 8 Wire Gate', mount: 'ceil', cost: 375, dirs: 1, color: '#c9d2d8', unlockLevel: 3,
    blurb: 'Farm gate on a No. 8 wire hinge. Ceiling mount. Crush + stun.', cd: 5.5, delay: 0.22, dmg: 95, stun: 1.6 },
  { id: 'catapult', key: '6', name: 'Chilly Bin Launcher', mount: 'floor', cost: 300, dirs: 4, color: '#2a7fd4', unlockLevel: 2,
    blurb: 'Spring-loaded chilly bin lid. Pests go up. R picks where they come down.', cd: 3.0, delay: 0.12, push: 9, lift: 13, dmg: 10 },
  { id: 'zapper', key: '7', name: 'Electric Fence', mount: 'wall', cost: 250, dirs: 1, color: '#ffe14a', unlockLevel: 4,
    blurb: 'Hot-wired No. 8 wire. Zaps everything in front of it. Wall mount.', cd: 1.3, dmg: 18, stun: 0.5, reach: 4.2 },
  { id: 'stomper', key: '8', name: 'Gumboot Stomper', mount: 'ceil', cost: 325, dirs: 1, color: '#2b2b2b', unlockLevel: 3,
    blurb: 'A giant gumboot on a piston. Fast, angry stomping. Ceiling mount.', cd: 1.4, delay: 0.1, dmg: 42, stun: 0.6 },
  { id: 'barricade', key: '9', name: 'Pallet Barricade', mount: 'floor', cost: 125, dirs: 1, hp: 180, color: '#c49456', unlockLevel: 2,
    blurb: 'Blocks lanes and funnels pests into killboxes. Raiders & trapped pests can smash it.' },
  { id: 'hoist', key: '0', name: 'Whirligig Clothesline AA', mount: 'any', cost: 260, dirs: 1, color: '#8ac926', unlockLevel: 5,
    blurb: 'Auto-spinning clothesline AA turret. Rapid-fires pegs & socks at flyers! Floor or roof.',
    cd: 0.42, dmg: 9, range: 16, aa: true },
  { id: 'laserkiwi', key: '-', name: 'Laser Kiwi Scarecrow', mount: 'any', cost: 340, dirs: 1, color: '#24ff7a', unlockLevel: 5,
    blurb: 'Iconic Laser Kiwi AA tower. Zaps flyers from afar — targets Shaggy Shamans first! Floor or roof.',
    cd: 1.15, dmg: 22, range: 24, aa: true },
];
export const UPGRADE_COST_MUL = [0, 0.6, 1.0];
export const TRAP_BY_ID = Object.fromEntries(TRAPS.map((t) => [t.id, t]));
export const TRAP_TAG = { wet: 'Slip', jandal: 'Jandal Yeet', sizzle: 'Sizzle', marmite: 'Yeast Spread', gate: 'Gate Slam', catapult: 'Chilly Bin Launch', zapper: 'Zap', stomper: 'Gumboot Stomp', barricade: 'Barricade', hoist: 'Clothesline AA', laserkiwi: 'Laser Kiwi' };
export const WEAPON_TAG = { fizz: 'Fizz', pie: 'Pie', canBomb: 'Shaken Can', gravy: 'Gravy Puddle', pit: 'Compost', wall: 'Wall Bonk' };
export const SELL_REFUND = 0.8;
export const GRID = 2;

// ---------------------------------------------------------------- enemies
export const ENEMIES = {
  gull: { name: 'Chip-Thief Seagull', hp: 30, speed: 6.4, radius: 0.42, height: 0.95, mass: 0.7, drain: 1, bounty: 12 },
  magpie: { name: 'Swooping Magpie', hp: 42, speed: 7.4, radius: 0.44, height: 0.95, mass: 0.65, drain: 1, bounty: 20, flyer: true, flyY: 1.75, diveDmg: 10 },
  shaman: { name: 'Shaggy Shaman', hp: 90, speed: 4.9, radius: 0.55, height: 1.05, mass: 0.9, drain: 2, bounty: 45,
    flyer: true, flyY: 2.9, shieldR: 5.0, support: true, freezeDur: 1.5, sacrificeR: 1.65 },
  possum: { name: 'Pine-Cone Possum', hp: 75, speed: 5.6, radius: 0.5, height: 1.0, mass: 1.2, drain: 2, bounty: 28,
    range: 15, keep: 6, every: 2.1, coneDmg: 6, disable: 4 },
  raider: { name: 'Dairy Ram Raider', hp: 115, speed: 9.4, radius: 0.76, height: 1.45, mass: 2.2, drain: 3, bounty: 55,
    aggroRange: 26, blastDmg: 22, blastR: 4.5, blastKnock: 14 },
  mower: { name: 'Feral Ride-On Mower', hp: 340, speed: 2.7, radius: 1.0, height: 1.35, mass: 4.5, drain: 5, bounty: 65,
    chewChance: 0.5, chewTime: 0.85, chewCd: 4.0 },
  pukeko: { name: 'Feral Pūkeko', hp: 48, speed: 7.1, radius: 0.44, height: 1.15, mass: 0.85, drain: 1, bounty: 22, vaulter: true },
  hedgehog: { name: 'Spiky Hedgehog', hp: 95, speed: 4.6, radius: 0.48, height: 0.72, mass: 1.4, drain: 2, bounty: 32, spiky: true },
  kea: { name: 'Cheeky Alpine Kea', hp: 62, speed: 7.0, radius: 0.48, height: 1.0, mass: 0.75, drain: 2, bounty: 34, flyer: true, flyY: 2.35, diveDmg: 8, saboteur: true },
  weta: { name: 'Wētā Broodmother', hp: 175, speed: 3.7, radius: 0.72, height: 1.05, mass: 2.4, drain: 3, bounty: 48, brood: true },
  wetaling: { name: 'Wētāling', hp: 18, speed: 8.2, radius: 0.3, height: 0.52, mass: 0.4, drain: 1, bounty: 6 },
  boss: { name: 'The Council Inspector', hp: 1150, speed: 2.3, radius: 0.95, height: 2.55, mass: 7.5, drain: 8, bounty: 220,
    boss: true, shockCd: 5.5, shockR: 7.0, ticketCd: 2.6, demolishCd: 5.2, ticketDmg: 6, demolishDmg: 14, ticketRange: 34, demolishRange: 26 },
  ute: { name: 'Backcountry Red Ute', hp: 820, speed: 11.5, radius: 1.25, height: 1.65, mass: 9.0, drain: 6, bounty: 190,
    boss: true, ute: true, dogCd: 9.0 },
  collie: { name: 'Sheepdog Pip', hp: 110, speed: 9.2, radius: 0.45, height: 0.85, mass: 0.9, drain: 1, bounty: 30,
    dog: true, biteDmg: 6, biteCd: 1.1 },
};

// ---------------------------------------------------------------- wave mutators & elite affixes
export const WAVE_MUTATORS = [
  { id: 'turbo', name: 'TURBO ARVO', desc: '+22% pest speed!', color: '#ff8a1a', speedMul: 1.22 },
  { id: 'lowgrav', name: 'LOW-GRAVITY GULLS', desc: 'Extra knockback & floaty yeets!', color: '#7fe3ff', gravMul: 0.58, knockMul: 1.45 },
  { id: 'alphas', name: 'ALPHA STAMPEDE', desc: 'Extra Feral Alpha elites!', color: '#ffd21f', eliteBonus: 0.25 },
  { id: 'armored', name: 'HEAVY METAL', desc: 'More Armored & Fireproof pests!', color: '#a8b8c8', affixBonus: 0.28 },
  { id: 'pinata', name: 'SHRAPNEL FRENZY', desc: '+50% shrapnel drops!', color: '#4dff7a', bountyMul: 1.5 },
];
export const AFFIXES = {
  fireproof: { label: 'FIREPROOF', color: '#ff6a1a' },
  unstoppable: { label: 'UNSTOPPABLE', color: '#44ddff' },
  armored: { label: 'ARMORED', color: '#b8c8d8' },
};

// ---------------------------------------------------------------- waves
// groups: [type, count, every(s), door L|R|A(lternate), startDelay(s)]
export const WAVES = [
  { name: 'Smoko Snatchers', groups: [['gull', 9, 0.95, 'A', 0], ['pukeko', 2, 2.5, 'A', 4]] },
  { name: 'Hot Chip Heist', groups: [['gull', 10, 0.85, 'A', 0], ['pukeko', 3, 2.3, 'A', 2], ['possum', 2, 4.0, 'A', 4]] },
  { name: 'Backyard Blitz', groups: [['gull', 11, 0.8, 'A', 0], ['pukeko', 3, 2.1, 'A', 2], ['possum', 3, 3.6, 'A', 3]] },
  { name: '3 AM Pie Run', groups: [['gull', 10, 0.8, 'A', 0], ['pukeko', 3, 2.1, 'A', 2], ['possum', 3, 3.5, 'A', 3]] },
  { name: 'Mower Madness', groups: [['gull', 10, 0.75, 'A', 0], ['pukeko', 4, 2.0, 'A', 2], ['possum', 3, 3.2, 'A', 3], ['mower', 1, 1, 'A', 6]] },
  { name: 'Sunday Arvo Lawn Rage', groups: [['gull', 28, 0.35, 'A', 0], ['pukeko', 8, 1.5, 'A', 2], ['kea', 5, 2.8, 'A', 2], ['magpie', 8, 1.4, 'A', 2], ['shaman', 3, 4.8, 'A', 3], ['raider', 6, 3.6, 'A', 3], ['mower', 4, 3.5, 'A', 4], ['possum', 5, 2.4, 'A', 8]] },
  { name: 'Long Weekend Traffic', groups: [['gull', 24, 0.45, 'A', 0], ['possum', 8, 1.8, 'A', 2], ['hedgehog', 6, 2.6, 'A', 2], ['weta', 3, 5.5, 'A', 3], ['magpie', 10, 1.2, 'A', 2], ['shaman', 3, 4.5, 'A', 3], ['raider', 6, 3.5, 'A', 4], ['mower', 5, 3.8, 'A', 5]] },
  { name: 'THE BIG MOW', groups: [['gull', 32, 0.35, 'A', 0], ['pukeko', 9, 1.4, 'A', 2], ['kea', 6, 2.5, 'A', 2], ['hedgehog', 6, 2.8, 'A', 3], ['weta', 4, 5.5, 'A', 4], ['magpie', 10, 1.3, 'A', 2], ['possum', 9, 1.8, 'A', 3], ['shaman', 4, 4.2, 'A', 4], ['raider', 7, 3.2, 'A', 4], ['mower', 8, 3.0, 'A', 5], ['gull', 18, 0.25, 'A', 16]] },
];
export const ECONOMY = { start: 1100, firstBuild: 16, levelBuild: 30, build: 22, earlyPerSec: 5, waveBonus: 120, waveBonusPer: 30, fridge: 25, restock: 6, parWaveSec: 42 };
export const WAVES_PER_LEVEL = 6;
export function wavesInLevel(level, mode = 'campaign') {
  if (mode === 'endless') return 999;
  if (level === 1) return 5;
  if (level === 8) return 2;
  return 6;
}
// difficulty step for a wave: ramps through each 10-wave level, and each new level starts 7 steps harder
export const waveDifficulty = (level, wave) => (level - 1) * 7 + wave;
// GHOST CHIPS super: kill points needed to charge it (chip kills don't count), and how long it pours
export const CHIPS = { need: 40, points: { gull: 1, magpie: 2, shaman: 4, possum: 2, raider: 3, mower: 5, pukeko: 2, hedgehog: 3, kea: 3, weta: 4, wetaling: 1, boss: 10, ute: 8, collie: 2 }, windup: 1.2, duration: 4.5 };
export const FEVER = {
  max: 100, duration: 8, maxExt: 4, extPerKill: 0.5, idleDelay: 4, decayPerSec: 8,
  comboGain: 5, yeetGain: 9, hazardGain: 10, critGain: 4,
  fireRateMul: 1.4, speedMul: 1.25, dashCdMul: 0.5, knockMul: 1.35, bountyMul: 2,
  overclockR: 10, overclockMul: 1.4,
};

export const WORKBENCH_PERKS = [
  { id: 'shrapnel', name: 'Bulk Shrapnel', desc: '+100 starting shrapnel per rank', max: 3, costs: [1, 2, 3] },
  { id: 'trapCd', name: 'WD-40 Springs', desc: '-8% trap cooldown per rank', max: 3, costs: [1, 2, 3] },
  { id: 'fizzMax', name: '2-Litre Bottle', desc: '+20 max Fizz & +2/s regen per rank', max: 3, costs: [1, 2, 3] },
  { id: 'cheapCade', name: 'MitarTin Timber', desc: '-15 Pallet Barricade cost per rank', max: 3, costs: [1, 2, 3] },
  { id: 'chipsLen', name: 'Extra Ghost Scoop', desc: '+1.0s Ghost Chips duration per rank', max: 3, costs: [1, 2, 3] },
];

// ---------------------------------------------------------------- roguelite run boons (pick 1 of 3 every BOON_EVERY waves)
export const BOON_EVERY = 2;
export const BOONS = [
  { id: 'trapDmg', icon: '🔧', name: 'No. 8 Wire Upgrade', desc: '+15% trap damage', max: 5 },
  { id: 'trapCd', icon: '🌀', name: 'Duct-Tape Springs', desc: '-10% trap cooldowns', max: 4 },
  { id: 'bounty', icon: '💰', name: 'Op-Shop Haggler', desc: '+15% shrapnel from every kill', max: 5 },
  { id: 'fizzDmg', icon: '🥤', name: 'Extra Fizzy El in Pea', desc: '+20% Fizz, pie & can damage', max: 5 },
  { id: 'fizzRegen', icon: '♻️', name: 'Bottomless Bottle', desc: '+15 max Fizz & +30% Fizz regen', max: 4 },
  { id: 'discount', icon: '🏷️', name: 'Mates Rates', desc: '-10% trap & upgrade prices', max: 3 },
  { id: 'chips', icon: '👻', name: 'Ghost Chip Loyalty Card', desc: 'Ghost Chips charges 25% faster', max: 3 },
  { id: 'knock', icon: '💨', name: 'Big Yeet Energy', desc: '+20% knockback on everything', max: 3 },
  { id: 'hp', icon: '🥧', name: 'Mince & Cheese Pie', desc: '+25 max HP for Bazza', max: 3 },
  { id: 'restock', icon: '🍺', name: 'Dairy Run', desc: 'Instantly +5 beers in the fridge (and +2 max)', max: 99, instant: true },
  { id: 'cash', icon: '🎟️', name: 'Lotto Scratchie', desc: 'Instantly +400 shrapnel', max: 99, instant: true },
];

// ---------------------------------------------------------------- Bazza's wardrobe (cosmetic unlocks)
export const OUTFITS = [
  { id: 'classic', name: 'Classic Bazza', shirt: '#0a0b0d', shorts: '#263242', cap: '#1d4e89', trim: '#f2c41f', unlock: null },
  { id: 'allBlacks', name: 'Backyard Black Kit', shirt: '#050505', shorts: '#050505', cap: '#0a0a0a', trim: '#f4f4f4', unlock: 'yeet100' },
  { id: 'hiVis', name: 'Council Hi-Vis', shirt: '#d8ff1a', shorts: '#263242', cap: '#ff7a00', trim: '#d0d0d0', unlock: 'lvl3' },
  { id: 'hawaiian', name: 'Boxing Day Hawaiian', shirt: '#e84d8a', shorts: '#f2e3c0', cap: '#2bb3a3', trim: '#ffd21f', unlock: 'kills1000' },
  { id: 'camo', name: 'Duck-Shooting Camo', shirt: '#4a5a32', shorts: '#3a3524', cap: '#2e3a22', trim: '#a08850', unlock: 'endless25' },
  { id: 'sunset', name: 'Raglan Sunset', shirt: '#ff6a3d', shorts: '#3a2a5a', cap: '#ffb03a', trim: '#7a2a8a', unlock: 'streak3' },
  { id: 'pink', name: 'Pink Shirt Day', shirt: '#ff8fc8', shorts: '#263242', cap: '#ffffff', trim: '#ff3d8f', unlock: 'runs10' },
  { id: 'gold', name: 'Golden Tinny Legend', shirt: '#c8a020', shorts: '#1a1a1a', cap: '#f2c41f', trim: '#ffffff', unlock: 'combo25' },
];

// ---------------------------------------------------------------- achievements (Golden Tinny rewards; some unlock outfits)
export const ACHIEVEMENTS = [
  { id: 'firstClear', name: 'Sorted, Mate', desc: 'Clear your first level', reward: 2 },
  { id: 'lvl3', name: 'Bach Hopper', desc: 'Reach level 3 in one run', reward: 3 },
  { id: 'perfect', name: 'Five Tinny Arvo', desc: 'Clear a level with a 5-tinny rating', reward: 3 },
  { id: 'combo10', name: 'Combo Cobber', desc: 'Hit a ×10 combo streak', reward: 2 },
  { id: 'combo25', name: 'Chain Reaction Legend', desc: 'Hit a ×25 combo streak', reward: 4 },
  { id: 'yeet100', name: 'Compost Connoisseur', desc: 'Yeet 100 pests into pits (lifetime)', reward: 2 },
  { id: 'kills1000', name: 'Pest Control Professional', desc: 'Sort 1,000 pests (lifetime)', reward: 3 },
  { id: 'endless10', name: 'Long Weekend', desc: 'Survive 10 waves in Endless', reward: 2 },
  { id: 'endless25', name: 'Never-Ending Summer', desc: 'Survive 25 waves in Endless', reward: 4 },
  { id: 'daily1', name: 'Bach of the Day', desc: 'Finish a Daily Challenge', reward: 1 },
  { id: 'streak3', name: 'Regular at the Bach', desc: 'Play the Daily 3 days in a row', reward: 3 },
  { id: 'boons5', name: 'Kitted Out', desc: 'Pick 5 boons in a single run', reward: 1 },
  { id: 'runs10', name: 'Harden Up', desc: 'Play 10 runs', reward: 2 },
];

// difficulty d = (level-1)*7 + wave: the handcrafted WAVES first, then generated waves that keep escalating
export function waveFor(d, rnd, bossWave) {
  if (d < WAVES.length) return WAVES[d];
  const isBossWave = bossWave !== undefined ? bossWave : (d % WAVES_PER_LEVEL === WAVES_PER_LEVEL - 1);
  const isMidUte = !isBossWave && (d % 3 === 0 || d % WAVES_PER_LEVEL === 4);
  const budget = 46 + d * 14, groups = [], names = ['Pest Control Failure', 'Bring A Plate', 'Long Lunch Riot', 'Boxing Day Sales', 'Smoko Stampede', 'Feral Fortnight', 'Just One More Wave', 'The Neighbours Called'];
  let left = budget, t = 0;
  if (isBossWave) {
    const bossCount = d < 10 ? 1 : 1 + Math.floor(rnd() * 5);
    const useUte = d >= 8 && (Math.floor(d / WAVES_PER_LEVEL) % 2 === 1 || rnd() < 0.45);
    groups.push([useUte ? 'ute' : 'boss', useUte ? Math.min(2, bossCount) : bossCount, 3.5, 'A', 6]);
  } else if (isMidUte) {
    groups.push(['ute', 1, 1, 'A', 7]);
  }
  while (left > 0) {
    const r = rnd();
    const type = r < 0.24 ? 'gull' : r < 0.35 ? 'pukeko' : r < 0.45 ? 'magpie' : r < 0.54 ? 'kea' : r < 0.64 ? 'possum' : r < 0.74 ? 'hedgehog' : r < 0.82 ? 'shaman' : r < 0.90 ? 'raider' : r < 0.95 ? 'weta' : 'mower';
    const cost = { gull: 1, pukeko: 2, magpie: 2, kea: 3, possum: 3, hedgehog: 3, shaman: 4, raider: 5, weta: 5, mower: 8 }[type];
    const maxC = { gull: 16 + Math.floor(d * 0.75), pukeko: 9 + Math.floor(d / 2), magpie: 9 + Math.floor(d / 2), kea: 6 + Math.floor(d / 3), possum: 6 + Math.floor(d / 3), hedgehog: 6 + Math.floor(d / 3), shaman: 3 + Math.floor(d / 5), raider: 5 + Math.floor(d / 3), weta: 3 + Math.floor(d / 4), mower: 3 + Math.floor(d / 5) }[type];
    const every = { gull: 0.35, pukeko: 1.2, magpie: 1.2, kea: 2.0, possum: 1.8, hedgehog: 2.1, shaman: 3.8, raider: 3.5, weta: 4.0, mower: 3.0 }[type];
    const count = Math.max(1, Math.min(Math.floor(left / cost), maxC));
    groups.push([type, count, every, 'A', t]);
    left -= count * cost; t += 2 + rnd() * 4;
  }
  return { name: isBossWave ? 'COUNCIL INSPECTION!' : (names[d % names.length] + (d >= 16 ? ' (Hard Out)' : '')), groups };
}

// combo callouts by chain length (2, 3, 4, 5+)
export const CALLOUTS = [
  ['Sweet As!', 'Chur!', 'Tu meke!'],
  ['Choice Bro!', 'Mean As!', 'Good As Gold!'],
  ['Full Send!', 'Hard Out!', 'Stoked!'],
  ['ABSOLUTE UNIT!', 'She\'ll Be Right!', 'BUZZY AS!'],
];
