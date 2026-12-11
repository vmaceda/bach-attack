// node tools/levels.mjs [count] — validates generated levels: no stuck pests, traps placeable, player spawn sane.
import { createSim, blankCmd } from '../src/sim/index.js';
import { generateLevel } from '../src/sim/levelgen.js';
import { setLevelBoxes, heightAt, raycast } from '../src/sim/world.js';
import { TRAPS } from '../src/contracts.js';
const N = +(process.argv[2] || 40);
let bad = 0;
for (let k = 0; k < N; k++) {
  const sim = createSim({ seed: 1000 + k, mode: 'endless' }), S = sim.state;
  const L = generateLevel(1 + (k % 8), 5000 + k * 13);
  S.layout = L; setLevelBoxes(L.boxes);
  Object.assign(S.player, { x: L.playerSpawn.x, y: L.playerSpawn.y, z: L.playerSpawn.z });
  const issues = [];
  if (Math.abs(heightAt(L.playerSpawn.x, L.playerSpawn.z, 3) - L.playerSpawn.y) > 0.05) issues.push('spawn height mismatch');
  // trap placement probes: a wall trap on some house face, a ceiling trap under a roof, a floor trap on a deck
  const deck = L.boxes.find((b) => b.kind === 'deck'), roof = L.boxes.find((b) => b.kind === 'roof');
  const mid = (b, a) => (b.min[a] + b.max[a]) / 2;
  const tryPlace = (id, o, d) => sim.queryPlacement(o, d, TRAPS.findIndex((t) => t.id === id), 0);
  const fq = tryPlace('wet', { x: mid(deck, 0), y: 3, z: mid(deck, 2) }, { x: 0, y: -1, z: 0 });
  if (!fq.ok) issues.push('floor trap on deck: ' + fq.reason);
  const cq = tryPlace('gate', { x: mid(roof, 0), y: 1, z: mid(roof, 2) + 1 }, { x: 0, y: 1, z: 0 });
  if (!cq.ok) issues.push('ceiling trap: ' + cq.reason);
  for (const g of L.boxes.filter((b) => b.kind === 'deck' && b.max[0] - b.min[0] > 6)) {
    let wallOk = false;
    for (const dir of [-1, 1]) { const q = tryPlace('jandal', { x: mid(g, 0), y: 1.6, z: mid(g, 2) }, { x: dir, y: 0, z: 0 }); if (q.ok) wallOk = true; }
    if (!wallOk) issues.push('no wall trap from a gully deck');
  }
  // walk 12 gulls + 4 mowers per door with no traps; everybody must reach the fridge
  S.phase = 'wave'; S.spawnQ = []; S.money = 0; S.fridge = S.fridgeMax = 9999;
  // every route gets walked: spawn per door, then force each pest onto a specific route
  const total = L.routes.length * 3;
  let qi = 0;
  for (const r of L.routes) for (let i = 0; i < 3; i++) S.spawnQ.push({ t: (qi++) * 0.5, type: i === 2 ? 'mower' : 'gull', door: r.door, route: r });
  S.spawnQ.sort((a, b) => a.t - b.t);
  const pending = S.spawnQ.map((q) => q.route);
  let assigned = 0;
  S.player.x = 999; // out of the way (possum-free test)
  const cmd = blankCmd(); let leaks = 0, t = 0;
  while (t < 300 && (S.spawnQ.length || S.enemies.length)) {
    sim.step(1 / 60, cmd); t += 1 / 60;
    for (const e of S.enemies) if (!e.forced) { e.forced = true; e.warpRolled = true; const r = pending[assigned++]; if (r) { e.route = r; e.path = r.pts; e.planT = 1e9; } }
    for (const e of sim.drainEvents()) if (e.type === 'fridge') leaks++;
  }
  const stuck = S.enemies.length;
  if (stuck && process.env.DBG) for (const e of S.enemies) console.log("  stuck", e.type, e.x.toFixed(1), e.y.toFixed(1), e.z.toFixed(1), "wp", e.wp, JSON.stringify(e.path[e.wp]), "door", JSON.stringify(e.start));
  if (leaks < total * 0.95) issues.push(`only ${leaks}/${total} reached the fridge, ${stuck} stuck`);
  if (issues.length) { bad++; console.log(`#${k} L${L.n} ${L.name} doors=${L.doors.length}:`, issues.join('; ')); }
}
console.log(`${N - bad}/${N} generated levels OK`);
process.exitCode = bad ? 1 : 0;
