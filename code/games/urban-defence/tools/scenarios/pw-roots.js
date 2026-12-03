// DMG roots (the user's mining redesign, 2026-11-30; PLAY.md 2026-12-02), on the capital lab with
// ?roots=1&det=1&seed=N: a capital grows its main core, and from under it its roots grow - 17 cells
// a second, shared by its tips (the user's, shown here with screenshots before the constant is kept)
// - to the ore, grip it, harvest it at the miners' rate (0.55 s a cell, two tips a body at most)
// and hand its HM home; a blast cutting a root kills the part beyond the cut back into the ground,
// and the root grows on again from the cut while no enemy is near - not while one is.
const { world } = pwLab;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const view = async (name, x, y, z) => { pwLab.focus(x, y, z); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name)); };
// (a world's roots, made on its first step by the page's hook - or here, if the test comes first)
const R = world.roots || (PW.createRoots ? PW.createRoots(world) : null), M = PW.M, W = world.width;
// (the game's scale - pw-core's PW.SCALE: lengths in cells over k, sc a float, sci whole cells; an
// ore cell k^2 of today's ore, harvested in k^2 the time. k = 1 as before)
const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
check(!!(R && PW.ROOTS), `the roots are on (?roots=1): ${R ? 'pw-roots made' : 'no pw-roots'}`);
if (!R || !PW.ROOTS) return { checks, shots };

// 1. A capital on the flattest stretch, grown till its main stands.
let at = sci(1200), spread = 1e9;
for (let x = sci(500); x < W - sci(2100); x += sci(60)) {
  let lo = 1e9, hi = -1e9;
  for (let d = 0; d < sci(1600); d += sci(20)) { const g = world.groundTop[x + d]; lo = Math.min(lo, g); hi = Math.max(hi, g); }
  if (hi - lo < spread) { spread = hi - lo; at = x + sci(800); }
}
pwLab.setSpeed(20);
pwLab.drop(at, 'capital', 'modern');
const city = pwLab.growth.cities[0];
const built = () => { const r = city && city.main && world.buildings[city.main.owner - 1]; return !!r && !r.underConstruction; };
for (let s = 0; s < 240 && !built(); s += 1) pwLab.stepWorld(60);
pwLab.setSpeed(1);
check(built(), `the capital's main stands (${city ? `at ${city.x}, level ${city.level}` : 'no city'})`);
for (let s = 0; s < 60 && !R.systems.length; s += 1) pwLab.stepWorld(30);
const sys = R.systems[0];
check(!!sys, `its roots start under its main core (${sys ? `at ${sys.ox},${sys.oy}, ${world.groundTop[sys.ox] ? sys.oy - world.groundTop[sys.ox] : '?'} rows down` : 'none'})`);
if (!sys) return { checks, shots };
await view('roots-0-start', sys.ox, sys.oy - sc(40), 5);

// 2. Growth: 17 cells a second (the user's, 2026-12-03), shared by its tips - the length the tips grew
// over 20 s: in soil a cell a cell, in stone 2.5, so somewhat under it over the two
const steps0 = R.stats.steps;
const t0 = world.tick;
let firstGrip = -1;
// (the capital lab's land holds no ore: a body of it is laid for the test, in stone, off to one side
// and down from the core - as the generator lays a node: its cells, its middle, its box, its amount)
if (!((world.layout && world.layout.nodes) || []).length) {
  const ox = Math.min(W - sci(60), sys.ox + sci(420)), oy = Math.min(world.height - sci(40), sys.oy + sci(260)), r = sci(18);
  let amount = 0, x0 = ox, x1 = ox, y0 = oy, y1 = oy;
  for (let y = oy - r - sci(6); y <= oy + r + sci(6); y += 1) for (let x = ox - r - sci(6); x <= ox + r + sci(6); x += 1) {
    const d = Math.hypot(x - ox, (y - oy) * 1.6);
    if (d > r + sci(6)) continue;
    if (d > r) { PW.set(world, x, y, M.STONE, { quiet: true }); continue; }
    PW.set(world, x, y, M.ORE | (PW.hash2(x, y) & 3) << 6, { quiet: true });
    amount += 1; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  world.layout = world.layout || {};
  world.layout.nodes = [{ x: ox, y: oy, amount, box: { x0, y0, x1, y1 }, form: 'test body' }];
}
const nodes = (world.layout && world.layout.nodes) || [];
const nearest = nodes.reduce((b, n) => { const d = Math.hypot(n.x - sys.ox, n.y - sys.oy); return !b || d < b.d ? { n, d } : b; }, null);
info(`ore bodies on the map: ${nodes.length}; nearest the core ${nearest ? `${Math.round(nearest.d)} cells (${nearest.n.form || nearest.n.shape || '?'} of ${nearest.n.amount})` : '-'}`);
for (let s = 0; s < 20 * 60; s += 1) {
  pwLab.stepWorld(1);
  if (firstGrip < 0 && sys.tips.some((t) => t.grip)) firstGrip = (world.tick - t0) / 60;
}
const grew = R.stats.steps - steps0;
const rate = grew / 20;
check(rate >= R.GROW * 0.4 && rate <= R.GROW * 1.1, `its roots grow about ${R.GROW} cells a second (${R.GROW * K} today's - ${(R.GROW * K * 0.07).toFixed(2)} m), shared by their tips (${rate.toFixed(1)} cells/s of root over 20 s, ${sys.tips.length} tips, ${sys.cells.size} cells of root)`);
await view('roots-1-after-20s', sys.ox, sys.oy + sc(60), 3);

// 3. Ore gripped and harvested at the miners' rate; HM handed home.
const hm0 = R.stats.hm, cut0 = R.stats.harvested;
for (let s = 0; s < 120 * 60 && R.stats.harvested - cut0 < 40; s += 1) {
  pwLab.stepWorld(1);
  if (firstGrip < 0 && sys.tips.some((t) => t.grip)) firstGrip = (world.tick - t0) / 60;
}
const took = (world.tick - t0) / 60;
check(firstGrip > 0, `a tip reaches ore and grips it (${firstGrip > 0 ? `after ${firstGrip.toFixed(1)} s` : `not in ${took.toFixed(0)} s`})`);
const grip = sys.tips.find((t) => t.grip);
if (grip) await view('roots-2-gripping-ore', grip.x, grip.y, 5);
// (the rate: the cells one gripping tip takes a second, against the miners' 1 / 0.55)
const tH = (world.tick - t0) / 60;
const sH0 = R.stats.harvested;
for (let s = 0; s < 30 * 60; s += 1) pwLab.stepWorld(1);
const perTip = sys.tips.filter((t) => t.grip).length || 1;
const hRate = (R.stats.harvested - sH0) / 30;
check(R.stats.harvested > 0 && R.stats.hm > hm0 && hRate <= perTip * (1 / R.DRILL_TIME) + 0.2 / (K * K),
  `it harvests the ore and hands its HM home (${R.stats.harvested} cells, ${R.stats.hm} HM; ${hRate.toFixed(2)} cells/s over 30 s by ${perTip} gripping tip(s) - no faster than the miners' ${(1 / R.DRILL_TIME).toFixed(2)} a tip)`);
info(`after ${(tH + 30).toFixed(0)} s: ${sys.cells.size} cells of root, ${sys.tips.length} tips, ${R.stats.gripping} gripping`);

// 4. A blast cuts a root: what is beyond the cut dies back; the root grows again from the cut -
// not while an enemy stands near, and once it is gone.
let cutAt = null;
{
  // (a root cell some way out from the core, on the way to its ore)
  let best = -1;
  for (const i of sys.cells) { const x = i % W, y = (i / W) | 0, d = Math.hypot(x - sys.ox, y - sys.oy); if (d > sc(60) && d < sc(140) && d > best) { best = d; cutAt = [x, y]; } }
}
if (cutAt) {
  const cells0 = sys.cells.size, died0 = R.stats.died;
  // (an enemy trooper stands over the cut first)
  const foe = PW.troops ? PW.troops.create(world, { x: cutAt[0], y: world.groundTop[cutAt[0]] - 1, side: 'enemy', facing: 1 }) : null;
  pwLab.explode(cutAt[0], cutAt[1], sc(14), 1.2);
  for (let s = 0; s < 6 * 60; s += 1) pwLab.stepWorld(1);
  const died = R.stats.died - died0, regrownWith = R.stats.regrown, waited = R.stats.waiting;
  await view('roots-3-cut-dying-back', cutAt[0], cutAt[1], 4);
  check(died > 0 && sys.cells.size < cells0, `a blast cuts a root and the part beyond the cut dies back (${died} cells died back, ${cells0} -> ${sys.cells.size} cells of root)`);
  // (the enemy goes; the cut grows again)
  if (foe) { foe.dead = true; world.troops.splice(world.troops.indexOf(foe), 1); }
  const r0 = R.stats.regrown;
  for (let s = 0; s < 10 * 60; s += 1) pwLab.stepWorld(1);
  check(waited > 0 && R.stats.regrown > r0, `the cut grows again only once no enemy is near it (waited ${waited} times while the trooper stood there; grew again ${R.stats.regrown - r0} time(s) after)`);
  await view('roots-4-regrown', cutAt[0], cutAt[1], 4);
} else check(false, 'a root cell some way out to cut');
await view('roots-5-overview', sys.ox, sys.oy + sc(80), 2);
info(`stats ${JSON.stringify(R.stats)}`);
return { checks, shots };
