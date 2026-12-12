// One conduit (the user's, 2026-12-11): a tendril is the pipe's thin end - its bore a conducting lane
// cell in a ring of the pipe's casing. The stamp alone, on a patch of the world's ground (PW.conduit):
//  1. a run laid straight, diagonal and down: every bore conducts its kind, every bore's eight
//     neighbours are casing, its own bores or ore - the ring closed on the diagonal steps too;
//  2. ore in its way stands as its casing (none deleted); the ground cost is the bore cell's;
//  3. a ring breach is no cut, a bore lost is;
//  4. die-back: the bore first (no lane, loose stone in it), its casing with it, no cell of the run left.
// --page=pixel-world.html --params=det=1&seed=N
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const C = PW.conduit, M = PW.M, W = world.width;
check(!!C, `the conduit stamp is loaded (${!!C})`);
if (!C) return { checks };
// a patch of plain ground well under the surface, clear of everything owned
let px = -1, py = -1;
for (let x = 400; x < W - 400 && px < 0; x += 37) {
  const y = world.groundTop[x] + 40;
  let clear = true;
  for (let dy = -6; dy <= 30 && clear; dy += 1) for (let dx = -6; dx <= 40 && clear; dx += 1) {
    const id = PW.get(world, x + dx, y + dy) & 63;
    if (PW.getOwner(world, x + dx, y + dy) || !PW.mat.terrain[id] || id === M.WATER || (PW.getFlags(world, x + dx, y + dy) & (PW.FLAG.TUNNEL | PW.FLAG.HOLLOW))) clear = false;
  }
  if (clear) { px = x; py = y; }
}
check(px > 0, `a clear patch of ground (${px},${py})`);
if (px < 0) return { checks };
// an ore cell in the way, to stand as casing
PW.set(world, px + 6, py - 1, M.ORE);
const r = C.run({ kind: 'hm', side: 'left' });
const path = [];
for (let k = 0; k < 10; k += 1) path.push([px + k, py]);              // straight
for (let k = 1; k <= 8; k += 1) path.push([px + 9 + k, py + k]);      // diagonal down
for (let k = 1; k <= 8; k += 1) path.push([px + 17, py + 8 + k]);     // straight down
let cost = 0, laid = 0;
for (const [x, y] of path) { const c = C.stampStep(world, r, x, y).cost; cost += c; if (c > 0) laid += 1; }
check(laid === path.length, `every step laid (${laid} of ${path.length}, ground cost ${cost.toFixed(1)})`);
let conducts = 0, open = 0;
for (const i of r.steps) { if (PW.conduct.conducts(world, i, 'hm')) conducts += 1; if (PW.mat.open[PW.get(world, i % W, (i / W) | 0) & 63]) open += 1; }
check(conducts === r.steps.length && open === r.steps.length, `every bore is open and conducts its ore (${conducts}/${open} of ${r.steps.length})`);
let leaks = 0, first = '';
for (const i of r.steps) {
  const x = i % W, y = (i / W) | 0;
  for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
    if (!dx && !dy) continue;
    const j = (y + dy) * W + x + dx, id = PW.get(world, x + dx, y + dy) & 63;
    const ok = r.stepAt.has(j) || (id === M.PIPE && PW.getOwner(world, x + dx, y + dy) === r.owner) || id === M.ORE;
    if (!ok) { leaks += 1; if (!first) first = `${x + dx},${y + dy} ${PW.mat.names[id]}`; }
  }
}
check(leaks === 0, `the casing ring is closed round every bore, the diagonal steps too (${leaks} gaps${first ? '; first ' + first : ''})`);
check((PW.get(world, px + 6, py - 1) & 63) === M.ORE, `ore in its way stands as its casing (${PW.mat.names[PW.get(world, px + 6, py - 1) & 63]})`);
// 3. a ring breach is no cut; a bore lost is
const k5 = 5, b5 = r.steps[k5], bx = b5 % W, by = (b5 / W) | 0;
PW.set(world, bx, by + 1, M.AIR);
check(!C.cutStep(world, r, k5), `a hole in the casing is no cut`);
PW.set(world, bx, by, M.DEBRIS);
check(C.cutStep(world, r, k5), `the bore filled is a cut`);
// 4. die-back
const n = r.steps.length;
let taken = 0;
for (let k = 0; k < n; k += 1) taken += C.removeStep(world, r, k).length;
let left = 0;
for (let y = py - 4; y <= py + 20; y += 1) for (let x = px - 4; x <= px + 22; x += 1) if (PW.getOwner(world, x, y) === r.owner || PW.laneAt(world, x, y)) left += 1;
check(left === 0 && taken > n, `died back whole: no cell of it left (${left}), ${taken} cells taken, the bores filled`);
// 5. PS's API: stamp / boreOK / unstamp by cell, keep() honoured for the casing
{
  const kx = px + 2, ky = py + 4;
  PW.set(world, kx + 1, ky, M.STONE);
  const keepCell = ky * W + kx + 1;
  const s1 = C.stamp(world, { x: kx, y: ky, dir: 0, width: 1, kind: 'hm', side: 'left' }, { keep: (j) => j === keepCell });
  check(s1.bore === ky * W + kx && s1.cost > 0 && C.boreOK(world, s1.bore), `stamp lays a bore (${s1.bore}, cost ${s1.cost}) and boreOK reads it whole`);
  check((PW.get(world, kx + 1, ky) & 63) === M.STONE && PW.getOwner(world, kx + 1, ky) !== s1.run.owner, `a kept cell is never made casing (${PW.mat.names[PW.get(world, kx + 1, ky) & 63]})`);
  const gone = C.unstamp(world, s1.bore);
  check(gone.length > 0 && !C.boreOK(world, s1.bore) && !PW.laneAt(world, kx, ky), `unstamp takes it back, bore first (${gone.length} cells)`);
}
// 6. The user's 12-12 rule, the fill half: a faded step's cells become the neighbours' ground -
// no LOOSE_STONE scar, no lane, no owner, no layer paint; ore is never written back.
{
  const fx = px + 30, fy = py + 6;
  const r6 = C.run({ kind: 'hm', side: 'left' });
  const laid = [];
  for (let k = 0; k < 6; k += 1) { const s = C.stampStep(world, r6, fx + k, fy); laid.push(...s.cells); }
  let gone6 = [];
  for (let k = 5; k >= 0; k -= 1) gone6 = gone6.concat(C.removeStep(world, r6, k));
  C.naturalFill(world, gone6);
  let scars = 0, owned = 0, laned = 0, ground = 0, ore = 0;
  for (const i of gone6) {
    const x = i % W, y = (i / W) | 0, id = PW.get(world, x, y) & 63;
    if (id === M.LOOSE_STONE || id === M.PIPE) scars += 1;
    if (PW.getOwner(world, x, y)) owned += 1;
    if (PW.laneAt(world, x, y)) laned += 1;
    if (id === M.ORE) ore += 1;
    if (PW.mat.terrain[id] && id !== M.ORE) ground += 1;
  }
  check(gone6.length > 10 && scars === 0 && owned === 0 && laned === 0 && ore === 0 && ground >= gone6.length * 0.8,
    `naturalFill turns a faded run back to earth (${gone6.length} cells: ${ground} ground, ${scars} scars, ${owned} owned, ${laned} laned, ${ore} ore)`);
}
return { checks };
