// Level generator. Pure data, no three.js. A layout is everything the sim and renderer need for one map:
//   { n, name, seed, boxes, doors[], paths[], goal, playerSpawn, arena, pits[], decor }
// Level 1 is the handcrafted "Suburban Bach Chokepoint" (contracts.BOXES); every level after that is generated
// from a seed by stacking lane features north → south between the spawn garage and the beer fridge:
//   GULLY     raised deck between a house wall (jandal/zapper mount) and a compost drop
//   CARPORT   walled lane with a low roof (gate/stomper mount)
//   COURTYARD open lawn with hedge blocks and junk to funnel around
//   BRIDGE    a narrow plank deck with compost drops on BOTH sides (catapult heaven)
// Every generated level has at least one GULLY and one CARPORT so every trap type has somewhere to live.
import { BOXES as CLASSIC_BOXES, DOORS as CLASSIC_DOORS, PATHS as CLASSIC_PATHS, GOAL as CLASSIC_GOAL, PLAYER_SPAWN, PIT, ARENA, LEVEL_BLUEPRINTS } from '../contracts.js';

const mulberry32 = (seed) => () => {
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const B = (x0, y0, z0, x1, y1, z1, kind, look) => ({ min: [x0, y0, z0], max: [x1, y1, z1], kind, look: look || kind });

const OWNERS = ['Uncle Dave', 'Nana', 'Big Trev', 'Aunty Shaz', 'Cousin Wayne', 'Gazza', 'Mum\'s mate Bev', 'Old Man Kev', 'Tama', 'Sharon from Work', 'The Johnsons', 'Barry\'s Ex'];
const PLACES = ['Raglan', 'Piha', 'Ōhope', 'Taupō', 'Mangawhai', 'Kaikōura', 'Waihi Beach', 'Gisborne', 'Ōakura', 'Whitianga', 'Hot Water Beach', 'Paekākāriki', 'Matakana', 'Golden Bay', 'Te Puke', 'Whangamatā'];
const SUFFIX = ['Bach', 'Crib', 'Holiday Shack', 'Sleepout', 'Glamping Disaster', 'Bach (Unconsented)', 'Coastal Shack'];

export function classicLevel() {
  const doors = [CLASSIC_DOORS.L, CLASSIC_DOORS.R].map((d) => ({ x: d.x, z: d.z }));
  return finish({
    n: 1, seed: 0, name: 'The Suburban Bach Chokepoint',
    boxes: CLASSIC_BOXES.map((b) => ({ min: [...b.min], max: [...b.max], kind: b.kind, look: b.look })),
    doors, paths: [CLASSIC_PATHS.L, CLASSIC_PATHS.R].map((p) => p.map((q) => ({ x: q.x, z: q.z }))),
    goal: { ...CLASSIC_GOAL }, playerSpawn: { ...PLAYER_SPAWN }, arena: { ...ARENA },
    pits: [{ x0: PIT.x0, x1: PIT.x1, z0: PIT.z0, z1: PIT.z1 }],
    fridge: { x: -1, z: 25.7 }, porchSide: 1,
    extras: { ute: { x: 11.25, z: 26.45, ry: 0 }, clothesline: { x: 7.5, z: -18 }, bee: { x: 1.2, y: 0.6, z: 9.2 }, gnome: { x: 10.3, z: -15.3 }, couch: { x: 5.3, z: 21.5 }, chillybin: { x: -10.5, z: -26.25 } },
    flax: [[-12, -15], [-12, 22], [-6.5, 28.5], [15.5, -29], [-12, -29.5], [5, 28.6]],
    signs: [{ lines: ['CAUTION:', 'COMPOST', 'GULLY'], x: 2.6, y: 1.5, z: -8.6, ry: 0 }, { lines: ['SLOW', 'PESTS AT', 'PLAY'], x: -1, y: 3.95, z: 10.9, ry: 0 }],
    envHazards: [
      { id: 1, kind: 'bbq', x: -3.5, y: 0, z: -12, r: 1.5, cd: 0, maxCd: 14 },
      { id: 2, kind: 'power', x: 1.0, y: 0, z: -15, r: 1.6, cd: 0, maxCd: 10 },
      { id: 3, kind: 'wasp', x: -4.2, y: 0, z: 2, r: 1.5, cd: 0, maxCd: 12 },
      { id: 4, kind: 'bbq', x: 2.2, y: 0, z: 15, r: 1.5, cd: 0, maxCd: 14 },
    ],
    portals: [
      { id: 'A1', kind: 'player', pair: 'A2', color: '#38d8ff', x: 13.5, y: 0, z: 20, destX: -9.5, destZ: -20 },
      { id: 'A2', kind: 'player', pair: 'A1', color: '#38d8ff', x: -9.5, y: 0, z: -20, destX: 13.5, destZ: 20 },
      { id: 'B1', kind: 'player', pair: 'B2', color: '#ff9a1a', x: -10.5, y: 0, z: 22, destX: 13.5, destZ: -12 },
      { id: 'B2', kind: 'player', pair: 'B1', color: '#ff9a1a', x: 13.5, y: 0, z: -12, destX: -10.5, destZ: 22 },
      { id: 'W1', kind: 'warp', color: '#c44dff', x: -2.0, y: 0, z: -14, destX: -1.5, destZ: -21 },
      { id: 'W2', kind: 'warp', color: '#c44dff', x: 13.5, y: 0, z: 8, destX: 1.5, destZ: -21 },
    ],
  });
}

export function generateLevel(n, seed) {
  const rnd = mulberry32(seed * 7919 + n * 104729);
  const R = (a, b) => a + rnd() * (b - a);
  const RI = (a, b) => Math.floor(R(a, b + 1));
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const even = (v) => Math.round(v / 2) * 2;

  const bp = n >= 1 && n <= LEVEL_BLUEPRINTS.length ? LEVEL_BLUEPRINTS[n - 1] : null;
  const isL1 = n === 1;
  const w = even(bp ? R(bp.width[0], bp.width[1]) : R(46, 56));
  const X0 = -Math.round(w / 2) + 2, X1 = X0 + w;
  const A = X0, Bx = X1; // flush with perimeter walls (no side margins)
  const Z0 = -32;

  // ---- feature sequence driven by LEVEL_BLUEPRINTS for Levels 1-8, procedural mix for Endless L9+
  let feats;
  if (bp) {
    feats = [...bp.feats];
    if (isL1 && rnd() < 0.5) feats.reverse();
    else if (!isL1 && rnd() < 0.45 && feats.length > 2) {
      const i = 1 + Math.floor(rnd() * (feats.length - 1));
      [feats[0], feats[i]] = [feats[i], feats[0]];
    }
  } else {
    feats = ['MAZE', 'GULLY', rnd() < 0.5 ? 'OVERPASS' : 'CARPORT', 'COURTYARD', 'SPLIT'];
    const extra = RI(1, 2);
    for (let i = 0; i < extra; i++) {
      const branchCount = feats.filter((f) => f === 'SPLIT' || f === 'CROSSROAD').length;
      const pool = branchCount < 2
        ? ['MAZE', 'HIGH_BRIDGE', 'OVERPASS', 'COURTYARD', 'BRIDGE', 'GULLY', 'CARPORT', 'SPLIT', 'CROSSROAD']
        : ['MAZE', 'HIGH_BRIDGE', 'OVERPASS', 'COURTYARD', 'BRIDGE', 'GULLY', 'CARPORT'];
      feats.push(pick(pool));
    }
    if (!feats.includes('OVERPASS') && !feats.includes('HIGH_BRIDGE')) feats[feats.length - 1] = rnd() < 0.5 ? 'OVERPASS' : 'HIGH_BRIDGE';
    for (let i = feats.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [feats[i], feats[j]] = [feats[j], feats[i]]; }
  }

  const boxes = [], pits = [], decorSigns = [], houses = [];
  const bands = []; // {z0, z1, pits:[[x0,x1]]}
  let z = Z0;
  const spawnDepth = (isL1 || n === 8) ? 8 : 12;
  bands.push({ z0: z, z1: z + spawnDepth, pits: [] });
  z += spawnDepth;
  const lane = []; // per feature {lx, exitLx?, branches?: [[{x,z},...]], pts?: [{x,z},...], z0, z1, type}
  const houseLooks = ['bach', 'bachblue', 'bachyellow', 'shed', 'brick'];
  let prevExitX = (A + Bx) / 2;
  for (let k = 0; k < feats.length; k++) {
    const type = feats[k];
    if (k > 0) { const jg = isL1 ? 4 : 6; bands.push({ z0: z, z1: z + jg, pits: [] }); z += jg; } // junction: room to zig-zag around hedges/pits
    let len, lx;
    const f0 = z;
    if (type === 'MAZE') {
      // Switchback labyrinth: 2-3 horizontal legs separated by solid baffle walls
      const legs = rnd() < 0.55 ? 3 : 2;
      const legLen = even(R(7, 9));
      len = legs * legLen;
      const xL = Math.round(R(A + 3.5, A + 7.5) * 2) / 2;
      const xR = Math.round(R(Bx - 7.5, Bx - 3.5) * 2) / 2;
      let goRight = prevExitX < (A + Bx) / 2;
      const pts = [{ x: prevExitX < (A + Bx) / 2 ? xL : xR, z: f0 - 0.6 }];
      for (let i = 0; i < legs; i++) {
        const lz0 = f0 + i * legLen, lz1 = lz0 + legLen, lzm = (lz0 + lz1) / 2;
        const fromX = goRight ? xL : xR;
        const toX = goRight ? xR : xL;
        pts.push({ x: fromX, z: lzm });
        pts.push({ x: toX, z: lzm });
        if (i < legs - 1) {
          // Baffle wall blocks most of the width, leaving a 6m opening at toX
          const gap = 6.4;
          const bw0 = goRight ? A : Math.min(Bx - 4, toX + gap * 0.55);
          const bw1 = goRight ? Math.max(A + 4, toX - gap * 0.55) : Bx;
          const look = pick(['hedge', 'brick', 'bach', 'shed']);
          const bh = look === 'hedge' ? 2.4 : look === 'brick' ? 2.8 : 3.6;
          const hb = B(bw0, 0, lz1 - 1.0, bw1, bh, lz1 + 1.0, 'wall', look);
          boxes.push(hb);
          if (look === 'bach') houses.push(hb);
        }
        if (i === 1) {
          // Pergola roof over a mid-maze turn for ceiling traps
          const rx0 = Math.max(A + 1, Math.min(fromX, toX) - 2);
          const rx1 = Math.min(Bx - 1, Math.max(fromX, toX) + 2);
          boxes.push(B(rx0, 2.8, lz0 + 1.2, rx1, 3.3, lz1 - 1.2, 'roof', 'carportroof'));
        }
        goRight = !goRight;
      }
      pts.push({ x: pts[pts.length - 1].x, z: f0 + len + 0.6 });
      bands.push({ z0: f0, z1: f0 + len, pits: [] });
      decorSigns.push({ lines: pick([['MAZE', 'AHEAD', 'GOOD LUCK'], ['NO', 'SHORTCUTS', 'BRO']]), x: (A + Bx) / 2, y: 2.8, z: f0 + 0.5, ry: Math.PI });
      lx = pts[0].x;
      const exitLx = pts[pts.length - 1].x;
      prevExitX = exitLx;
      lane.push({ lx, exitLx, pts, z0: f0, z1: f0 + len, type });
      z = f0 + len;
      continue;
    } else if (type === 'CROSSROAD') {
      // 3-lane braided hub with 2 parallel obstacle islands (left/center/right)
      len = even(R(18, 24));
      const mid = Math.round(((A + Bx) / 2 + R(-1.5, 1.5)) * 2) / 2;
      const iw = R(4.2, 5.4);
      const hA0 = Math.round((mid - iw - 3.2) * 2) / 2, hA1 = hA0 + iw;
      const hB0 = Math.round((mid + 3.2) * 2) / 2, hB1 = hB0 + iw;
      const lxL = Math.round(((A + hA0) / 2) * 2) / 2;
      const lxC = Math.round(((hA1 + hB0) / 2) * 2) / 2;
      const lxR = Math.round(((hB1 + Bx) / 2) * 2) / 2;
      const hbA = B(hA0, 0, f0, hA1, 4.0, f0 + len, 'wall', pick(['bach', 'bachblue', 'brick']));
      const hbB = B(hB0, 0, f0, hB1, 3.6, f0 + len, 'wall', pick(['shed', 'bachyellow', 'hedge']));
      boxes.push(hbA, hbB);
      if (hbA.look.startsWith('bach')) houses.push(hbA);
      if (hbB.look.startsWith('bach')) houses.push(hbB);
      // Center lane gets a pergola roof; one outer lane gets a raised deck
      boxes.push(B(hA1, 2.8, f0 + 2, hB0, 3.3, f0 + len - 2, 'roof', 'carportroof'));
      if (rnd() < 0.5) boxes.push(B(A, 0, f0, hA0, 0.6, f0 + len, 'deck', 'deck'));
      else boxes.push(B(hB1, 0, f0, Bx, 0.6, f0 + len, 'deck', 'deck'));
      bands.push({ z0: f0, z1: f0 + len, pits: [] });
      decorSigns.push({ lines: ['3-WAY', 'CHOKE', 'POINT'], x: lxC, y: 3.9, z: f0 + 1.8, ry: Math.PI });
      lx = lxC;
      prevExitX = lxC;
      lane.push({
        lx,
        branches: [
          [{ x: lxL, z: f0 - 0.6 }, { x: lxL, z: f0 + len + 0.6 }],
          [{ x: lxC, z: f0 - 0.6 }, { x: lxC, z: f0 + len + 0.6 }],
          [{ x: lxR, z: f0 - 0.6 }, { x: lxR, z: f0 + len + 0.6 }],
        ],
        z0: f0, z1: f0 + len, type,
      });
      z = f0 + len;
      continue;
    } else if (type === 'GULLY') {
      len = even(isL1 || n === 8 ? R(12, 16) : bp ? R(16, 20) : R(20, 28));
      const s = prevExitX < (A + Bx) / 2 ? 1 : -1; // alternate side across arena
      lx = s > 0 ? R(A + 6.5, Bx - 10.5) : R(A + 10.5, Bx - 6.5);
      lx = Math.round(lx * 2) / 2;
      const d0 = lx - 3.5, d1 = lx + 3.5;
      const [hx0, hx1] = s > 0 ? [A, d0] : [d1, Bx];
      const [px0, px1] = s > 0 ? [d1, Bx] : [A, d0];
      const look = pick(houseLooks);
      const hb = B(hx0, 0, f0, hx1, look === 'shed' ? 3.6 : 4.2, f0 + len, 'wall', look);
      boxes.push(hb); if (look !== 'shed' && look !== 'brick') houses.push(hb);
      boxes.push(B(d0, 0, f0, d1, 0.6, f0 + len, 'deck', 'deck'));
      pits.push({ x0: px0, x1: px1, z0: f0, z1: f0 + len });
      boxes.push(B(px0, 0, f0 - 0.6, px1, 1.0, f0, 'fence', 'lowhedge'));
      boxes.push(B(px0, 0, f0 + len, px1, 1.0, f0 + len + 0.6, 'fence', 'lowhedge'));
      bands.push({ z0: f0, z1: f0 + len, pits: [[px0, px1]] });
      decorSigns.push({ lines: ['CAUTION:', 'COMPOST', 'GULLY'], x: (px0 + px1) / 2, y: 1.5, z: f0 - 0.62, ry: Math.PI });
    } else if (type === 'OVERPASS') {
      // Over-under timber overpass: pests march underneath (ceiling traps mount below), Bazza climbs side stairs to snipe from above!
      len = even(isL1 ? 12 : R(14, 18));
      const preferRight = prevExitX < (A + Bx) / 2;
      lx = Math.round((preferRight ? R((A + Bx) / 2 + 1, Bx - 9) : R(A + 9, (A + Bx) / 2 - 1)) * 2) / 2;
      const ox0 = Math.max(A + 4, lx - 5), ox1 = Math.min(Bx - 4, lx + 5);
      boxes.push(B(ox0, 2.8, f0 + 2, ox1, 3.3, f0 + len - 2, 'roof', 'carportroof'));
      // Stepped timber stairs on both flanks climbing 0.55m per step up to y=3.3m
      const zMid = f0 + len / 2;
      for (const side of [-1, 1]) {
        const base = side < 0 ? ox0 - 4 : ox1;
        for (let st = 0; st < 6; st++) {
          const sx0 = side < 0 ? ox0 - (6 - st) * 0.7 : ox1 + st * 0.7;
          const sx1 = sx0 + 0.7;
          if (sx0 < A || sx1 > Bx) continue;
          boxes.push(B(sx0, 0, zMid - 2.2, sx1, (st + 1) * 0.55, zMid + 2.2, 'step', 'step'));
        }
        // Flanking low hedge guides pests under the overpass
        if (side < 0 && ox0 - A > 1) boxes.push(B(A, 0, f0 + 1, ox0 - 0.5, 1.4, f0 + 2, 'wall', 'hedge'));
        if (side > 0 && Bx - ox1 > 1) boxes.push(B(ox1 + 0.5, 0, f0 + 1, Bx, 1.4, f0 + 2, 'wall', 'hedge'));
      }
      bands.push({ z0: f0, z1: f0 + len, pits: [] });
      decorSigns.push({ lines: ['OVERPASS', 'HIGH GROUND', 'UP STAIRS'], x: lx, y: 3.9, z: f0 + 2.2, ry: Math.PI });
    } else if (type === 'HIGH_BRIDGE') {
      // 1.8m elevated bridge over twin compost pits, with 0.45m stepped ramps so both Bazza and pests climb it
      len = even(R(22, 26));
      const preferRight = prevExitX < (A + Bx) / 2;
      lx = Math.round((preferRight ? R((A + Bx) / 2 + 1, Bx - 8) : R(A + 8, (A + Bx) / 2 - 1)) * 2) / 2;
      const d0 = lx - 3, d1 = lx + 3;
      const rampD = 6; // 4 steps x 1.5m = 6m north & south
      const top0 = f0 + rampD, top1 = f0 + len - rampD;
      for (let st = 0; st < 4; st++) {
        const h = (st + 1) * 0.45;
        boxes.push(B(d0, 0, f0 + st * 1.5, d1, h, f0 + (st + 1) * 1.5, 'step', 'step'));
        boxes.push(B(d0, 0, f0 + len - (st + 1) * 1.5, d1, h, f0 + len - st * 1.5, 'step', 'step'));
      }
      boxes.push(B(d0, 0, top0, d1, 1.8, top1, 'deck', 'deck'));
      for (const [px0, px1] of [[A, d0], [d1, Bx]]) {
        pits.push({ x0: px0, x1: px1, z0: f0, z1: f0 + len });
        boxes.push(B(px0, 0, f0 - 0.6, px1, 1.0, f0, 'fence', 'lowhedge'));
        boxes.push(B(px0, 0, f0 + len, px1, 1.0, f0 + len + 0.6, 'fence', 'lowhedge'));
      }
      bands.push({ z0: f0, z1: f0 + len, pits: [[A, d0], [d1, Bx]] });
      decorSigns.push({ lines: ['SKY BRIDGE', 'WATCH THE', 'DROP!'], x: d0 - 1.2, y: 1.5, z: f0 - 0.62, ry: Math.PI });
      prevExitX = lx;
      lane.push({ lx, exitLx: lx, pts: [{ x: lx, z: f0 - 1.8 }, { x: lx, z: f0 + 1.5 }, { x: lx, z: f0 + len - 1.5 }, { x: lx, z: f0 + len + 1.8 }], z0: f0, z1: f0 + len, type });
      z = f0 + len;
      continue;
    } else if (type === 'BRIDGE') {
      len = even(R(14, 20));
      const preferRight = prevExitX < (A + Bx) / 2;
      lx = Math.round((preferRight ? R((A + Bx) / 2 + 2, Bx - 7) : R(A + 7, (A + Bx) / 2 - 2)) * 2) / 2;
      const d0 = lx - 2.5, d1 = lx + 2.5;
      boxes.push(B(d0, 0, f0, d1, 0.6, f0 + len, 'deck', 'deck'));
      for (const [px0, px1] of [[A, d0], [d1, Bx]]) {
        pits.push({ x0: px0, x1: px1, z0: f0, z1: f0 + len });
        boxes.push(B(px0, 0, f0 - 0.6, px1, 1.0, f0, 'fence', 'lowhedge'));
        boxes.push(B(px0, 0, f0 + len, px1, 1.0, f0 + len + 0.6, 'fence', 'lowhedge'));
      }
      bands.push({ z0: f0, z1: f0 + len, pits: [[A, d0], [d1, Bx]] });
      decorSigns.push({ lines: ['DODGY', 'BRIDGE', '(sorry)'], x: d0 - 1.2, y: 1.5, z: f0 - 0.62, ry: Math.PI });
    } else if (type === 'CARPORT') {
      len = even(R(14, 18));
      const preferRight = prevExitX < (A + Bx) / 2;
      lx = Math.round((preferRight ? R((A + Bx) / 2 + 1, Bx - 7) : R(A + 7, (A + Bx) / 2 - 1)) * 2) / 2;
      const look = pick(['carportwall', 'shed', 'bach', 'brick']);
      boxes.push(B(A, 0, f0, lx - 4.5, 3.4, f0 + len, 'wall', look));
      boxes.push(B(lx + 4.5, 0, f0, Bx, 3.4, f0 + len, 'wall', pick(['shed', 'carportwall', 'brick'])));
      boxes.push(B(lx - 4.5, 2.8, f0 + 1, lx + 4.5, 3.3, f0 + len, 'roof', 'carportroof'));
      bands.push({ z0: f0, z1: f0 + len, pits: [] });
      decorSigns.push({ lines: pick([['SLOW', 'PESTS AT', 'PLAY'], ['NO', 'PARKING', 'EVER'], ['MIND', 'YA HEAD']]), x: lx, y: 3.95, z: f0 + 0.9, ry: Math.PI });
    } else if (type === 'SPLIT') {
      // a fork: a house in the middle with a lane down each side. One side is a raised deck, the other runs under a
      // pergola (ceiling traps), and the house walls face both lanes (wall traps). Pests pick a side.
      len = even(R(20, 28));
      const cw = R(5.5, 7), c = Math.round(((A + Bx) / 2 + R(-2.2, 2.2)) * 2) / 2;
      const h0 = c - cw / 2, h1 = c + cw / 2;
      const lxL = Math.round(((A + h0) / 2) * 2) / 2, lxR = Math.round(((h1 + Bx) / 2) * 2) / 2;
      const look = pick(['bach', 'bachblue', 'bachyellow']);
      const hb = B(h0, 0, f0, h1, 4.2, f0 + len, 'wall', look);
      boxes.push(hb); houses.push(hb);
      const deckLeft = rnd() < 0.5;
      const [dx0, dx1] = deckLeft ? [A, h0] : [h1, Bx];
      const [rx0, rx1] = deckLeft ? [h1, Bx] : [A, h0];
      boxes.push(B(dx0, 0, f0, dx1, 0.6, f0 + len, 'deck', 'deck'));
      boxes.push(B(rx0, 2.8, f0 + 2, rx1, 3.3, f0 + len - 2, 'roof', 'carportroof'));
      bands.push({ z0: f0, z1: f0 + len, pits: [] });
      decorSigns.push({ lines: pick([['SHORTCUT', '(maybe)'], ['THIS WAY', 'OR THAT'], ['LEFT?', 'RIGHT?']]), x: c, y: 2.6, z: f0 - 0.08, ry: Math.PI });
      lx = c; prevExitX = c;
      lane.push({
        lx,
        branches: [
          [{ x: lxL, z: f0 - 0.6 }, { x: lxL, z: f0 + len + 0.6 }],
          [{ x: lxR, z: f0 - 0.6 }, { x: lxR, z: f0 + len + 0.6 }],
        ],
        z0: f0, z1: f0 + len, type,
      });
      z = f0 + len; continue;
    } else { // COURTYARD — slalom hedge maze with staggered chicane walls
      len = even(R(18, 22));
      const mid = (A + Bx) / 2;
      const side0 = prevExitX < mid ? 1 : -1;
      const xA = Math.round(R(A + 4.5, mid - 2.5) * 2) / 2;
      const xB = Math.round(R(mid + 2.5, Bx - 4.5) * 2) / 2;
      const pts = [];
      const slaloms = 3;
      const stepZ = len / (slaloms + 1);
      for (let i = 0; i < slaloms; i++) {
        const cz = f0 + stepZ * (i + 1);
        const blockLeft = (i % 2 === 0) ? side0 > 0 : side0 < 0;
        const passX = blockLeft ? xB : xA;
        const bw0 = blockLeft ? A : Math.min(Bx - 4, passX + 4.4);
        const bw1 = blockLeft ? Math.max(A + 4, passX - 4.4) : Bx;
        boxes.push(B(bw0, 0, cz - 0.9, bw1, rnd() < 0.5 ? 2.0 : 2.6, cz + 0.9, 'wall', pick(['hedge', 'brick', 'shed'])));
        pts.push({ x: passX, z: cz - 2.1 });
        pts.push({ x: passX, z: cz + 2.1 });
      }
      bands.push({ z0: f0, z1: f0 + len, pits: [] });
      lx = pts[0].x;
      const exitLx = pts[pts.length - 1].x;
      prevExitX = exitLx;
      lane.push({ lx, exitLx, pts, z0: f0, z1: f0 + len, type });
      z = f0 + len;
      continue;
    }
    prevExitX = lx;
    lane.push({ lx, exitLx: lx, z0: f0, z1: f0 + len, type });
    z = f0 + len;
  }
  const tailGap = isL1 ? 3 : 4;
  bands.push({ z0: z, z1: z + tailGap, pits: [] }); z += tailGap;
  const goalDepth = isL1 ? 8 : 11;
  bands.push({ z0: z, z1: z + goalDepth, pits: [] }); z += goalDepth;
  const Z1 = z;

  // ---- ground slabs (top y=0) with holes for the compost drops; pit floors at y=-7
  for (const b of bands) {
    const holes = b.pits.slice().sort((p, q) => p[0] - q[0]);
    let x = X0;
    for (const [h0, h1] of holes) {
      if (h0 > x) boxes.push(B(x, -8, b.z0, h0, 0, b.z1, 'ground', 'grass'));
      boxes.push(B(h0, -8, b.z0, h1, PIT.floor, b.z1, 'ground', 'compost'));
      x = h1;
    }
    if (x < X1) boxes.push(B(x, -8, b.z0, X1, 0, b.z1, 'ground', 'grass'));
  }

  // ---- boundary: garage (north), paling fences/hedges around perimeter
  boxes.push(B(X0 - 1, 0, Z0 - 2, X1 + 1, 4, Z0, 'wall', 'garage'));
  boxes.push(B(X1, 0, Z0 - 2, X1 + 2, 3.2, Z1 + 2, 'wall', 'hedge'));
  boxes.push(B(X0 - 2, 0, Z0 - 2, X0, 2.4, Z1 + 2, 'wall', 'fence'));
  boxes.push(B(X0 - 1, 0, Z1, X1 + 1, 2.4, Z1 + 2, 'wall', 'fence'));

  // ---- doors (2 on compact L1, blueprint-driven on L2-L8, 2-3 on Endless) + dividers
  const nd = bp ? bp.doors : (rnd() < 0.55 ? 2 : 3);
  const doors = [];
  for (let i = 0; i < nd; i++) doors.push({ x: Math.round((A + (i + 1) * (Bx - A) / (nd + 1)) * 2) / 2, z: Z0 + 1.5 });
  const divLen = (isL1 || n === 8) ? 5 : 8;
  for (let i = 0; i < nd - 1; i++) { const mx = (doors[i].x + doors[i + 1].x) / 2; boxes.push(B(mx - 1, 0, Z0, mx + 1, 3.2, Z0 + divLen, 'wall', 'brick')); }

  // ---- goal: fridge + pie warmer in the south yard
  const last = lane[lane.length - 1];
  const lastX = last.exitLx ?? last.lx;
  const gx = Math.min(Bx - 4, Math.max(A + 3, lastX));
  const fz = Z1 - 4.3;
  boxes.push(B(gx - 1.2, 0, fz - 0.7, gx + 1.2, 2.2, fz + 0.7, 'fridge', 'fridge'));
  boxes.push(B(gx + 1.5, 0, fz - 0.5, gx + 2.7, 1.1, fz + 0.5, 'prop', 'piewarmer'));
  const goal = { x: gx, z: fz - 1.4, r: 1.5 };

  // ---- enemy routes: door → merge → each feature (including switchback pts & multi-lane branches) → fridge.
  let combos = [[]];
  for (const L of lane) {
    const opts = L.branches || [L.pts || [{ x: L.lx, z: L.z0 - 0.8 }, { x: L.lx, z: L.z1 + 0.8 }]];
    const next = [];
    for (const c of combos) for (const pts of opts) next.push([...c, pts]);
    combos = next;
  }
  const routes = [];
  doors.forEach((d, di) => {
    for (const c of combos) {
      const p = [{ x: d.x, z: Z0 + ((isL1 || n === 8) ? 6.5 : 9) }]; // clear of the door dividers before turning
      lane.forEach((L, k) => {
        const seg = c[k];
        if (k > 0) {
          const prevSeg = c[k - 1];
          const prevEnd = prevSeg[prevSeg.length - 1];
          p.push({ x: prevEnd.x, z: lane[k - 1].z1 + 2.0 });
          p.push({ x: seg[0].x, z: L.z0 - 2.4 });
        }
        for (const pt of seg) p.push({ x: pt.x, z: pt.z });
      });
      p.push({ x: gx, z: goal.z - 1.5 });
      p.push({ x: gx, z: goal.z });
      routes.push({ door: di, pts: p });
    }
  });
  const paths = doors.map((d, di) => routes.find((r) => r.door === di).pts);

  // ---- extras placed off the lane
  const offLane = (zz) => { const lx = laneXAt(lane, zz, doors); return lx < (A + Bx) / 2 ? Bx - 3 : A + 3; };
  const ux = gx < (A + Bx) / 2 ? Math.min(Bx - 3.2, gx + 7) : Math.max(A + 3.2, gx - 7);
  boxes.push(B(ux - 2.6, 0, Z1 - 4.2, ux + 2.6, 1.6, Z1 - 0.5, 'prop', 'ute'));
  const cbx = offLane(Z0 + 5);
  boxes.push(B(cbx - 1, 0, Z0 + 4.2, cbx + 1, 0.9, Z0 + 5.7, 'prop', 'chillybin'));
  const owner = pick(OWNERS), place = pick(PLACES);
  const g = lane.find((L) => L.type === 'GULLY');

  // Helper to verify a ground spot (y=0) is clear of walls, decks, props, and compost pits
  const isClearGround = (x, zz, pad = 1.0) => {
    if (x < A + pad || x > Bx - pad || zz < Z0 + pad || zz > Z1 - pad) return false;
    for (const p of pits) if (x >= p.x0 - pad && x <= p.x1 + pad && zz >= p.z0 - pad && zz <= p.z1 + pad) return false;
    for (const b of boxes) {
      if (b.kind === 'ground' || b.kind === 'roof') continue;
      if (x >= b.min[0] - pad && x <= b.max[0] + pad && zz >= b.min[2] - pad && zz <= b.max[2] + pad) return false;
    }
    return true;
  };
  const noRoofAt = (x, zz, pad = 1.4) => !boxes.some((b) => b.kind === 'roof' && x >= b.min[0] - pad && x <= b.max[0] + pad && zz >= b.min[2] - pad && zz <= b.max[2] + pad);
  const offRoutes = (x, zz, minD = 2.6) => {
    for (const r of routes) for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1], abx = b.x - a.x, abz = b.z - a.z, l2 = abx * abx + abz * abz || 1;
      const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (zz - a.z) * abz) / l2));
      if (Math.hypot(a.x + abx * t - x, a.z + abz * t - zz) < minD) return false;
    }
    return true;
  };
  const findClearNear = (tx, tz, pad = 1.0, avoid = [], opts = null) => {
    const ok = (cx, cz) => isClearGround(cx, cz, pad)
      && avoid.every((a) => Math.hypot(cx - a.x, cz - a.z) >= (a.r || 4.5))
      && (!opts?.noRoof || noRoofAt(cx, cz, pad + 0.6))
      && (!opts?.offPath || offRoutes(cx, cz, 4.2));
    if (ok(tx, tz)) return { x: tx, z: tz };
    for (let r = 1.5; r <= 18; r += 1.5) {
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * Math.PI * 2;
        const cx = tx + Math.cos(ang) * r, cz = tz + Math.sin(ang) * r;
        if (ok(cx, cz)) return { x: cx, z: cz };
      }
    }
    return null;
  };

  const envHazards = [];
  const hKinds = ['bbq', 'wasp', 'power'];
  const hCds = { bbq: 14, wasp: 12, power: 10 };
  for (let i = 0; i < Math.min(6, lane.length); i++) {
    const L = lane[i];
    const kind = hKinds[(i + n + Math.floor(rnd() * 3)) % hKinds.length];
    const side = (rnd() < 0.5 ? 1 : -1) * R(2.2, 3.6);
    const refX = L.pts ? L.pts[Math.floor(L.pts.length / 2)].x : L.lx;
    const pos = findClearNear(Math.max(A + 2, Math.min(Bx - 2, refX + side)), (L.z0 + L.z1) / 2, 1.2) || { x: Math.max(A + 2, Math.min(Bx - 2, refX + side)), z: (L.z0 + L.z1) / 2 };
    envHazards.push({ id: i + 1, kind, x: pos.x, y: 0, z: pos.z, r: 1.55, cd: 0, maxCd: hCds[kind] });
  }
  const wantSpawnZ = isL1 ? fz - 4.5 : fz - 3.5;
  const spawnPt = findClearNear(gx + (gx < (A + Bx) / 2 ? 4 : -4), wantSpawnZ, 0.9, [], { noRoof: true })
    || findClearNear(gx, wantSpawnZ, 0.9, [], { noRoof: true })
    || { x: gx, z: goal.z - 2.5 };
  const avoidSpawn = [{ x: spawnPt.x, z: spawnPt.z, r: 5.5 }, { x: gx, z: fz, r: 4.0 }];
  const midYard = (A + Bx) / 2;
  const northPt = findClearNear(doors[0].x < midYard ? A + 3 : Bx - 3, Z0 + 9, 1.1, avoidSpawn) || { x: doors[0].x, z: Z0 + 9 };
  const southPt = findClearNear(gx < midYard ? Bx - 3 : A + 3, fz - 2.5, 1.1, avoidSpawn) || { x: A + 3, z: fz - 2.5 };
  const midL = lane[Math.floor(lane.length / 2)];
  const midZ = (midL.z0 + midL.z1) / 2;
  const westPt = findClearNear(A + 2.5, midZ, 1.1, [...avoidSpawn, southPt, northPt]) || { x: A + 2.5, z: midZ };
  const eastPt = findClearNear(Bx - 2.5, midZ, 1.1, [...avoidSpawn, southPt, northPt, westPt]) || { x: Bx - 2.5, z: midZ };
  const wL1 = lane[Math.max(0, Math.floor(lane.length * 0.3))];
  const wL2 = lane[Math.min(lane.length - 1, Math.max(1, Math.floor(lane.length * 0.7)))];
  const warp1 = findClearNear(Math.max(A + 2.5, Math.min(Bx - 2.5, wL1.lx + 4.5)), (wL1.z0 + wL1.z1) / 2, 1.1, [...avoidSpawn, southPt, northPt, westPt, eastPt], { offPath: true })
    || findClearNear(A + 3, fz - 5, 1.1, [...avoidSpawn, southPt, northPt, westPt, eastPt], { offPath: true });
  const warp2 = findClearNear(Math.max(A + 2.5, Math.min(Bx - 2.5, wL2.lx - 4.5)), (wL2.z0 + wL2.z1) / 2, 1.1, [...avoidSpawn, southPt, northPt, westPt, eastPt, ...(warp1 ? [{ x: warp1.x, z: warp1.z, r: 6.0 }] : [])], { offPath: true })
    || findClearNear(Bx - 3, fz - 5, 1.1, [...avoidSpawn, southPt, northPt, westPt, eastPt, ...(warp1 ? [{ x: warp1.x, z: warp1.z, r: 6.0 }] : [])], { offPath: true });
  const portals = [
    { id: 'A1', kind: 'player', pair: 'A2', color: '#38d8ff', x: southPt.x, y: 0, z: southPt.z, destX: northPt.x, destZ: northPt.z },
    { id: 'A2', kind: 'player', pair: 'A1', color: '#38d8ff', x: northPt.x, y: 0, z: northPt.z, destX: southPt.x, destZ: southPt.z },
    { id: 'B1', kind: 'player', pair: 'B2', color: '#ff9a1a', x: westPt.x, y: 0, z: westPt.z, destX: eastPt.x, destZ: eastPt.z },
    { id: 'B2', kind: 'player', pair: 'B1', color: '#ff9a1a', x: eastPt.x, y: 0, z: eastPt.z, destX: westPt.x, destZ: westPt.z },
  ];
  if (warp1) portals.push({ id: 'W1', kind: 'warp', color: '#c44dff', x: warp1.x, y: 0, z: warp1.z, destX: doors[0].x, destZ: Z0 + 9 });
  if (warp2) portals.push({ id: 'W2', kind: 'warp', color: '#c44dff', x: warp2.x, y: 0, z: warp2.z, destX: doors[doors.length - 1].x, destZ: Z0 + 9 });
  const bouncePads = [];
  for (let i = 0; i < lane.length && bouncePads.length < 4; i++) {
    const L = lane[i];
    if (L.type === 'OVERPASS' || L.type === 'CARPORT' || L.type === 'SPLIT' || L.type === 'HIGH_BRIDGE' || i % 2 === 0) {
      const side = (i % 2 ? 1 : -1) * 4.2;
      const bp = findClearNear(Math.max(A + 2, Math.min(Bx - 2, L.lx + side)), L.z0 + 2.5, 1.1, [], { noRoof: true });
      if (bp) bouncePads.push({ id: bouncePads.length + 1, x: bp.x, y: 0, z: bp.z, vy: 13.5 });
    }
  }
  const BIOMES = {
    coastal: { name: 'Coastal Surf', grass: '#d4e296', fog: '#9ad3ee', sun: '#fff4dc', sunInt: 3.7 },
    geothermal: { name: 'Rotorua Thermal', grass: '#a4b572', fog: '#c4cfc4', sun: '#ffe8cc', sunInt: 3.3 },
    bush: { name: 'Native Bush', grass: '#8cc06c', fog: '#9bc2d8', sun: '#eef7e2', sunInt: 3.4 },
    sunset: { name: 'Piha Sunset', grass: '#c8b878', fog: '#d8a684', sun: '#ffbc78', sunInt: 3.1 },
  };
  const coastalPlaces = new Set(['Raglan', 'Piha', 'Ōhope', 'Mangawhai', 'Waihi Beach', 'Hot Water Beach', 'Whitianga', 'Whangamatā']);
  const geoPlaces = new Set(['Taupō', 'Gisborne']);
  const biomeKey = rnd() < 0.25 ? 'sunset' : coastalPlaces.has(place) ? 'coastal' : geoPlaces.has(place) ? 'geothermal' : 'bush';
  const biome = { id: biomeKey, ...BIOMES[biomeKey] };

  const ownerPoss = owner.endsWith('s') ? `${owner}'` : `${owner}'s`;
  return finish({
    n, seed, name: bp ? `${bp.name} — ${ownerPoss} ${place} ${pick(SUFFIX)}` : `${ownerPoss} ${pick(SUFFIX)}, ${place}`,
    blueprint: bp,
    boxes, doors, paths, routes, goal, forks: lane.filter((L) => L.branches).length,
    playerSpawn: { x: spawnPt.x, y: 0, z: spawnPt.z, yaw: 0 },
    arena: { x0: X0, x1: X1, z0: Z0, z1: Z1 }, pits, fridge: { x: gx, z: fz },
    envHazards, portals, bouncePads, biome,
    extras: {
      ute: { x: ux, z: Z1 - 2.35, ry: 0 }, clothesline: rnd() < 0.7 ? { x: offLane(Z0 + 9), z: Z0 + 9.5 } : null,
      bee: g ? { x: g.lx + (rnd() < 0.5 ? -2.8 : 2.8), y: 0.6, z: g.z1 - 0.8 } : null,
      gnome: { x: Math.max(A + 1.5, gx - 4.5), z: fz - 1 }, couch: { x: ux, z: Z1 - 7 }, chillybin: { x: cbx, z: Z0 + 4.95 },
    },
    flax: [[X0 + 1, Z0 + 3], [X1 - 1, Z0 + 3], [X0 + 1, Z1 - 1.5], [X1 - 1, Z1 - 1.5], [(X0 + X1) / 2 + 6, Z1 - 1.2]],
    signs: decorSigns, houses,
  });
}

function laneXAt(lane, z, doors) { for (const L of lane) if (z <= L.z1) return L.lx; return lane[lane.length - 1].lx; }

// shared post-processing: pit themes, signs, and a stable id
const PIT_THEMES = ['shark', 'mud', 'mulcher', 'compost'];
const PIT_SIGN = {
  shark: ['CAUTION:', 'SHARK', 'TIDE POOL'],
  mud: ['CAUTION:', 'ROTORUA', 'MUD PIT'],
  mulcher: ['CAUTION:', 'RUSTY', 'MULCHER'],
  compost: ['CAUTION:', 'COMPOST', 'GULLY'],
};
let nextId = 1;
function finish(L) {
  L.id = nextId++;
  L.signs ||= [];
  L.pits ||= [];
  for (let i = 0; i < L.pits.length; i++) {
    const p = L.pits[i];
    if (!p.theme) p.theme = PIT_THEMES[((L.seed || 0) + i) % PIT_THEMES.length];
  }
  for (const s of L.signs) {
    if (s.lines && s.lines[0] === 'CAUTION:' && s.lines[1] === 'COMPOST') {
      const near = L.pits.find((p) => s.z >= p.z0 - 2 && s.z <= p.z1 + 2 && s.x >= p.x0 - 3 && s.x <= p.x1 + 3) || L.pits[0];
      if (near && PIT_SIGN[near.theme]) s.lines = PIT_SIGN[near.theme];
    }
  }
  L.routes ||= L.paths.map((pts, door) => ({ door, pts }));
  L.forks ||= 0;
  L.houses ||= L.boxes.filter((b) => b.look === 'bach');
  return L;
}
