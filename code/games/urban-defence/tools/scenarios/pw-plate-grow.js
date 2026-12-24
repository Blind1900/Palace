// THE PLATE GROWS (the user's 12-18, Checklist turn 267; behind PW.PLATE_GROW): a town's foundation plate no
// longer appears whole - the building seated on it brings its core, the plate's first cells are laid beside
// that core, the crews grow the rest out of them replacing the dirt, and only then does the building rise.
// pixel-world.html?mode=game&start=watch&det=1&flags=PLATE_GROW:1
//  1. growing plates appear, each with a building seated on it;
//  2. a plate's laid cells rise over time from a part, never stamped whole;
//  3. no building's body rises while its plate grows (its gift - core, bed, vault - stands from the seat);
//  4. every plate begun in the first two minutes finishes, and its building then rises;
//  5. a GROWING plate lays no cell of its own outside its blueprint (its finish - ramps, bridges - may, as
//     a stamped plate's does).
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
if (!PW.PLATE_GROW) { checks.push('INFO PLATE_GROW off: does not apply'); return { checks }; }
// (the match HELD while the plates grow - the suite measures growth, not war: on seeds 3 and 11 shells landed on the neutral town
// whose plate it watched - 99 terrain cells to air in one tick, dust and debris storms - and the plate read as "stamped whole", 12-24)
const match = pwApp.match && pwApp.match();
// (flags=PLATE_SUITE_LIVE:1: the brains left running - a report-only sample of the real match's plate count, the Checklist's 12-24)
const LIVE = !!PW.PLATE_SUITE_LIVE;
if (match && !LIVE) { for (const s of Object.values(match.sides)) s.controller = 'held'; match.autoClock = 1e9; match.ruleClock = 1e9; }
const standDown = () => { if (LIVE) return; for (const key of ['troops', 'tanks', 'mechs', 'jets', 'helis']) for (const u of world[key] || []) if (u && !u.dead) { u.dead = true; u.hp = 0; } };
standDown();
const plates = () => (world.buildings || []).filter((b) => b && b.plate && b.plateGrow && !b.takenUp && !b.dismantled);
const laid = (r) => { let n = 0, t = 0; const c = r.canvas; for (let ly = 0; ly < c.height; ly += 1) for (let lx = 0; lx < c.width; lx += 1) { const i = ly * c.width + lx; if (!c.mat[i] && !c.back[i]) continue; t += 1; if (PW.getOwner(world, r.ox + lx, r.oy + ly) === r.id) n += 1; } return [n, t]; };
const on = (r) => (world.buildings || []).find((b) => b && b.onPlate === r.id && !b.ruined);
// (a building's body over its ground: its own cells above its ground row)
const body = (b) => { let n = 0; if (!b || !b.body) return 0; const g = PW.gridOf ? PW.gridOf(world, b) : world; for (let y = b.body.top; y < b.ground; y += 1) for (let x = b.body.left; x <= b.body.right; x += 1) if (PW.getOwner(g, x, y) === b.id) n += 1; return n; };
const strayOf = (r) => {
  let n = 0;
  const x0 = r.ox, x1 = r.ox + r.canvas.width - 1, y0 = r.oy, y1 = r.oy + r.canvas.height - 1;
  for (let y = y0 - 20; y <= y1 + 20; y += 1) for (let x = x0 - 40; x <= x1 + 40; x += 1) if ((x < x0 || x > x1 || y < y0 || y > y1) && PW.getOwner(world, x, y) === r.id) n += 1;
  return n;
};
const seen = new Map();
let stray = 0;
// (sampled every 2 s for 240 s: a plate paced to its building - the suites' 11-s GROW_SECS; 90-180 s in a match - grows over
// 8-10 s here, and a 10-s sample read it as stamped whole, 12-19)
// 6. PLATE_SEED_GROUNDED (12-24): the SEED stands - over a hollow dug under a clear stretch of a growing plate's slab row, seeding lays
// cells but none with air under them; the flag off, the slab course is seeded hanging. Run at the first sample a growing plate has a
// clear stretch (after the 240-s loop the plates are nearly laid). 'Hanging' = an owned cell with AIR directly under it
let six = null;
const trySix = () => {
  if (six) return;
  const R = PW.buildingKit && PW.buildingKit.ROLE, M = PW.M;
  const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));
  const W = Li(7), D = Li(10);   // (D: the clear-stretch search; the measuring box runs the plate's full depth)
  const slabRowOf = (r) => { const c = r.canvas; for (let ly = 0; ly < c.height; ly += 1) for (let lx = 0; lx < c.width; lx += 1) { const i = ly * c.width + lx; if (c.mat[i] && (!R || c.role[i] === R.SLAB)) return ly; } return -1; };
  const clearColumn = (r) => { const c = r.canvas, row = slabRowOf(r); if (row < 0) return -1; const owned = (x, y) => PW.getOwner(world, x, y) === r.id; outer: for (let lx = W; lx < c.width - W; lx += 1) { if (!c.mat[row * c.width + lx]) continue; for (let dx = -W; dx <= W; dx += 1) for (let dy = 0; dy < D; dy += 1) if (owned(r.ox + lx + dx, r.oy + row + dy)) continue outer; return lx; } return -1; };
  const cands = plates().filter((r) => r && r.canvas && !r.plateGrow.done).map((r) => ({ r, col: clearColumn(r) })).filter((q) => q.col >= 0);
  if (!cands.length || !PW.plates || !PW.plates.seedAround) return;
  const { r: grow, col } = cands[0]; const row = slabRowOf(grow); const wx = grow.ox + col, wy = grow.oy + row;
  const DEEP = grow.canvas.height - row;   // (to the plate's bottom row: the ground under it stays, a floor the seed can stand on)
  const box = (f2) => { let n = 0; for (let x = wx - W; x <= wx + W; x += 1) for (let y = wy; y < wy + DEEP; y += 1) if (f2(x, y)) n += 1; return n; };
  const hollow = () => { let n = 0; for (let x = wx - W; x <= wx + W; x += 1) if ((PW.get(world, x, wy + 1) & 63) === M.AIR) n += 1; return n; };
  const dig = () => box((x, y) => { const id = PW.get(world, x, y) & 63; if (id !== M.AIR && id !== M.BEDROCK && PW.getOwner(world, x, y) !== grow.id) { PW.set(world, x, y, M.AIR); return true; } return false; });
  // (only what seedAround LAYS counts: owned after minus owned before - the deep box may hold cells the plate already owned)
  const ownedSet = () => { const s = new Set(); box((x, y) => { if (PW.getOwner(world, x, y) === grow.id) s.add(y * world.width + x); return false; }); return s; };
  let pre = new Set();
  const seeded = () => box((x, y) => PW.getOwner(world, x, y) === grow.id && !pre.has(y * world.width + x));
  const hanging = () => box((x, y) => PW.getOwner(world, x, y) === grow.id && !pre.has(y * world.width + x) && (PW.get(world, x, y + 1) & 63) === M.AIR);
  const clearSeed = () => box((x, y) => { if (PW.getOwner(world, x, y) === grow.id && !pre.has(y * world.width + x)) { PW.setOwner(world, x, y, 0); PW.set(world, x, y, M.AIR); return true; } return false; });
  const dug = dig(); const hol = hollow(); pre = ownedSet();
  PW.plates.seedAround(world, grow, [wx]); const s1 = seeded(), h1 = hanging();
  clearSeed();
  PW.PLATE_SEED_GROUNDED = false; PW.plates.seedAround(world, grow, [wx]); const s2 = seeded(), h2 = hanging(); PW.PLATE_SEED_GROUNDED = undefined; clearSeed();
  six = { id: grow.id, wx, dug, hol, s1, h1, s2, h2 };
};
for (let s = 0; s < 120; s += 1) {
  standDown(); pwApp.stepWorld(60); standDown(); pwApp.stepWorld(60);
  trySix();
  for (const r of plates()) {
    const b = on(r);
    if (!b) continue;
    const e = seen.get(r.id) || { samples: [], doneAt: null, grow: 0, after: 0, total: 0, b: b.id, width: b.body ? b.body.right - b.body.left + 1 : 1, first: s };
    const [n, t] = laid(r);
    e.total = t;
    if (!r.plateGrow.done) { e.samples.push(n); e.grow = Math.max(e.grow, body(b)); stray += strayOf(r); }
    else { if (e.doneAt === null) e.doneAt = s; e.after = body(b); }
    seen.set(r.id, e);
  }
}
const all = [...seen.entries()];
info(`plates: ${all.map(([id, e]) => `#${id} (bldg ${e.b}) ${e.samples.join('>')}/${e.total} done@${e.doneAt === null ? '-' : (e.doneAt + 1) * 2 + 's'} body growing ${e.grow} after ${e.after}`).join(' | ')}`);
check(all.length > 0, `1. growing plates appear under seated buildings (${all.length})`);
// (rising within a dip of 1% between looks: a dozen cells a shot or a fall took and the crews re-laid is growth still, not a stamp -
// s7's #53 2741>2729 among 2846, 12-19)
const partial = all.filter(([, e]) => e.samples.length >= 1 && e.samples.every((v, i) => i === 0 || v >= e.samples[i - 1] - e.total * 0.01) && e.samples[0] < e.total * 0.95);
check(partial.length === all.length, `2. each plate's laid cells rise over time from a part, never stamped whole (${partial.length}/${all.length})`);
const over = all.filter(([, e]) => e.grow > e.width * 3);
check(over.length === 0, `3. no building's body rises while its plate grows - its gift only, up to three rows of its width (${over.map(([id, e]) => `#${id} ${e.grow}>${e.width * 3}`).join(', ') || 'none over'})`);
const begun = all.filter(([, e]) => e.first <= 11);
check(begun.length > 0 && begun.every(([, e]) => e.doneAt !== null && e.after > e.grow), `4. every plate begun in the first two minutes finishes, and its building then rises (${begun.filter(([, e]) => e.doneAt !== null && e.after > e.grow).length}/${begun.length})`);
check(stray === 0, `5. no growing plate lays a cell of its own outside its blueprint (${stray})`);
if (!six) check(false, '6. no growing plate had a clear slab stretch to dig under in 240 s');
else check(six.hol > 0 && six.h1 === 0 && six.s2 > 0 && six.h2 > 0, `6. plate #${six.id}: a hollow under a clear stretch of its slab row at x ${six.wx} (${six.dug} cells dug, ${six.hol} columns of air under the slab row); seeded with the flag on: ${six.s1} cells laid, ${six.h1} with air under them; the flag off: ${six.s2} laid, ${six.h2} hanging`);
return { checks };
