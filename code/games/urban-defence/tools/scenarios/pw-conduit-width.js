// Width by flow, WGM's half (PS's plan, board/WIDTH-BY-FLOW-PLAN-ps.md; the user's: a root thickens with
// the flow it carries). The stamp's widths on a patch of the world's ground (PW.conduit):
//  1. run.widen(world, k, 3): a straight, a diagonal and a downward stretch each stand three lanes wide -
//     every lane open, owned, its kind's lane, conducting; run.lanesOf(k) gives them by x, then y;
//  2. the ring is closed round every lane, and nothing standing was cleared - a quantum in flight on the
//     bore is where it was, every lane cell laid where there was free ground or the run's own casing;
//  3. a step whose side is not free (owned) is not widened - false, nothing laid;
//  4. a lane blown since is left out of lanesOf, and widen lays it again;
//  5. stampStep(..., width 3) lays a new step three wide at once;
//  6. die-back takes a wide step's lanes with it, no cell of the run left;
//  7. pipes.portsOf(building, 'hm'): each side's capital's live ports, 1 to 3, by x then y, portOf's among them.
// --page=pixel-world.html --params=det=1&seed=N
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const C = PW.conduit, M = PW.M, W = world.width;
check(!!(C && C.widen && C.lanesOf), `the stamp's widths are loaded (${!!(C && C.widen)})`);
if (!C || !C.widen) return { checks };
let px = -1, py = -1;
for (let x = 400; x < W - 400 && px < 0; x += 37) {
  const y = world.groundTop[x] + 40;
  let clear = true;
  for (let dy = -8; dy <= 32 && clear; dy += 1) for (let dx = -8; dx <= 60 && clear; dx += 1) {
    const id = PW.get(world, x + dx, y + dy) & 63;
    if (PW.getOwner(world, x + dx, y + dy) || !PW.mat.terrain[id] || id === M.WATER || id === M.ORE || (PW.getFlags(world, x + dx, y + dy) & (PW.FLAG.TUNNEL | PW.FLAG.HOLLOW))) clear = false;
  }
  if (clear) { px = x; py = y; }
}
check(px > 0, `a clear patch of ground (${px},${py})`);
if (px < 0) return { checks };
const lane = 1;   // (hm's lane value)
const isLaneCell = (r, j) => PW.getOwner(world, j % W, (j / W) | 0) === r.owner && PW.laneAt(world, j % W, (j / W) | 0) === lane && PW.mat.open[PW.get(world, j % W, (j / W) | 0) & 63];
// 1. widen a run of three stretches
const r = C.run({ kind: 'hm', side: 'left' });
const path = [];
for (let k = 0; k < 10; k += 1) path.push([px + k, py]);
for (let k = 1; k <= 8; k += 1) path.push([px + 9 + k, py + k]);
for (let k = 1; k <= 8; k += 1) path.push([px + 17, py + 8 + k]);
for (const [x, y] of path) C.stampStep(world, r, x, y);
// (a quantum in flight on the bore of step 3, before widening)
const q3 = r.steps[3];
const injected = PW.conduct && PW.conduct.inject ? PW.conduct.inject(world, q3, 'hm', 'pw-conduit-width', 1) : false;
let widened = 0;
for (let k = 0; k < r.steps.length; k += 1) if (r.widen(world, k, 3)) widened += 1;
let three = 0, live = 0, sorted = 0, conducts = 0, all = 0;
const lanes = new Set();
for (let k = 0; k < r.steps.length; k += 1) {
  const l = r.lanesOf(k);
  if (l.length === 3) three += 1;
  if (l.every((j, q) => q === 0 || (l[q - 1] % W) < (j % W) || ((l[q - 1] % W) === (j % W) && l[q - 1] < j))) sorted += 1;
  for (const j of l) { lanes.add(j); all += 1; if (isLaneCell(r, j)) live += 1; if (PW.conduct.conducts(world, j, 'hm')) conducts += 1; }
}
// (a step on a bend may share a lane cell with its neighbour step - counted once there)
check(widened === r.steps.length && three >= r.steps.length - 4, `every step widened to three lanes (${widened} of ${r.steps.length} widened, ${three} with three of their own - the bends share)`);
check(live === all && conducts === all && sorted === r.steps.length, `every lane is open, owned, its kind's lane and conducts (${live}/${conducts} of ${all}); lanesOf by x then y (${sorted} of ${r.steps.length})`);
// 2. the ring closed round every lane; nothing in flight disturbed
let leaks = 0, first = '';
for (const i of lanes) {
  const x = i % W, y = (i / W) | 0;
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
    if (!dx && !dy) continue;
    const j = (y + dy) * W + x + dx, id = PW.get(world, x + dx, y + dy) & 63;
    const ok = lanes.has(j) || (id === M.PIPE && PW.getOwner(world, x + dx, y + dy) === r.owner);
    if (!ok) { leaks += 1; if (!first) first = `${x + dx},${y + dy} ${PW.mat.names[id]}`; }
  }
}
check(leaks === 0, `the casing ring is closed round every lane (${leaks} gaps${first ? '; first ' + first : ''})`);
let held = -1;
if (injected) PW.conduct.each(world, (i, k, side) => { if (side === 'pw-conduit-width') held = i; });
check(!injected || held === q3, `a quantum in flight on a bore is where it was after widening (${injected ? (held === q3 ? 'in place' : 'moved to ' + held) : 'no injector'})`);
// 3. a side not free: not widened, nothing laid
const r3 = C.run({ kind: 'hm', side: 'left' });
const bx = px + 30, by = py + 4;
for (let k = 0; k < 3; k += 1) C.stampStep(world, r3, bx + k, by);
const sideCell = [bx + 1, by - 1];
const o0 = PW.getOwner(world, sideCell[0], sideCell[1]);
PW.setOwner(world, sideCell[0], sideCell[1], 1);
const before = r3.lanesOf(1).length, ok3 = r3.widen(world, 1, 3), after = r3.lanesOf(1).length;
PW.setOwner(world, sideCell[0], sideCell[1], o0);
check(!ok3 && before === 1 && after === 1, `a step with an owned cell beside it is not widened - false, nothing laid (${ok3}, lanes ${before} -> ${after})`);
// 4. a lane blown since: left out, laid again
const k4 = 2, l4 = r.lanesOf(k4), blown = l4.find((j) => j !== r.steps[k4]);
PW.set(world, blown % W, (blown / W) | 0, M.DEBRIS);
PW.setLane(world, blown % W, (blown / W) | 0, 0);
const afterBlow = r.lanesOf(k4).length, again = r.widen(world, k4, 3), relaid = r.lanesOf(k4).length;
check(afterBlow === 2 && again && relaid === 3 && isLaneCell(r, blown), `a lane blown is left out of lanesOf (${afterBlow}) and widen lays it again (${again}, ${relaid})`);
// 5. a new step laid three wide at once
const r5 = C.run({ kind: 'hm', side: 'left' });
for (let k = 0; k < 6; k += 1) C.stampStep(world, r5, bx + 10 + k, by + 12, null, 3);
const w5 = r5.steps.map((_, k) => r5.lanesOf(k).length);
check(w5.every((n) => n === 3), `stampStep(..., 3) lays each new step three wide (${w5.join(',')})`);
// 6. die-back of the wide runs
let taken = 0;
for (const rr of [r, r3, r5]) for (let k = 0; k < rr.steps.length; k += 1) taken += C.removeStep(world, rr, k).length;
let left = 0;
for (let y = py - 6; y <= py + 24; y += 1) for (let x = px - 6; x <= px + 56; x += 1) {
  const o = PW.getOwner(world, x, y);
  if (o === r.owner || o === r3.owner || o === r5.owner || PW.laneAt(world, x, y)) left += 1;
}
check(left === 0 && taken > lanes.size, `died back whole, lanes and all: no cell of them left (${left}), ${taken} cells taken`);
// 7. portsOf (half a minute in: the lines laid, their fields filled)
for (let t = 0; t < 1800; t += 1) pwApp.stepWorld(1);
const P = world.pipes;
check(!!(P && P.portsOf), `pipes.portsOf is there (${!!(P && P.portsOf)})`);
if (P && P.portsOf) {
  let asked = 0, good = 0;
  const notes = [];
  for (const b of world.buildings || []) {
    if (!b || b.plate || !b.cores || !b.cores.length || b.ruined) continue;
    const one = P.portOf(b.id, 'hm');
    if (one < 0) continue;
    asked += 1;
    const ps = P.portsOf(b.id, 'hm');
    const inOrder = ps.every((j, q) => q === 0 || (ps[q - 1] % W) < (j % W) || ((ps[q - 1] % W) === (j % W) && ps[q - 1] < j));
    const live = ps.every((j) => PW.conduct.conducts(world, j, 'hm'));
    if (ps.length >= 1 && ps.length <= 3 && inOrder && live) good += 1;
    if (notes.length < 8) notes.push(`#${b.id} ${b.type} ${ps.length}${ps.includes(one) ? '' : ' (portOf ' + one + ' not among them)'}`);
  }
  check(asked > 0 && good === asked, `every building with a port has 1 to 3 live ports by x then y (${good} of ${asked})`);
  info(`ports: ${notes.join(', ')}`);
}
return { checks };
