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
// (a cell of a root - or, under PW.CONDUIT, a tendril's bore: its system's cells, or dying)
const rootCell = (i) => (world.mat[i] & 63) === M.ROOT || R.systems.some((q) => q.cells.has(i) || q.dyingSet.has(i));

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
const riserTrail = [];
const riserNote = (tag) => riserTrail.push(`${tag}:${((world.pipes && world.pipes.lines) || []).map((l) => l.risers.length).join('/') || '-'}`);
riserNote('start');
check(!!sys, `its roots start under its main core (${sys ? `at ${sys.ox},${sys.oy}, ${world.groundTop[sys.ox] ? sys.oy - world.groundTop[sys.ox] : '?'} rows down` : 'none'})`);
if (!sys) return { checks, shots };
await view('roots-0-start', sys.ox, sys.oy - sc(40), 5);

// 1b. The work gate (the user's, 2026-12-08; built 2026-12-09): debris moving - the powders, matter
// in flight, falling pieces - stamps PW.debris; water and smoke do not. A growing tip holds while debris
// moves over it or in its way, and grows on once it has lain still PW.debris.CALM seconds.
if (PW.debris && PW.workGate) {
  const D = PW.debris, now = () => world.tick || 0;
  // (the sky over a stretch of the land well off the city: water poured, smoke let out, debris thrown)
  const qx = Math.min(W - sci(200), sys.ox + sci(900)), qg = world.groundTop[qx], qy = qg - sci(140);
  const box = (x, y, r) => [x - r, y - r, x + r, y + r];
  const before = now();
  for (let y = qy; y < qy + sci(6); y += 1) for (let x = qx - sci(4); x <= qx + sci(4); x += 1) PW.set(world, x, y, M.WATER);
  for (let y = qy - sci(30); y < qy - sci(24); y += 1) for (let x = qx + sci(40); x <= qx + sci(48); x += 1) PW.set(world, x, y, M.SMOKE | 3 << 6);
  pwLab.stepWorld(90);
  const wet = D.lastMoved(world, qx - sci(20), qy - sci(10), qx + sci(20), qg + sci(4)), smoky = D.lastMoved(world, ...box(qx + sci(44), qy - sci(27), sci(30)));
  const t2 = now(), F = PW.PARTICLE, P = pwLab.particles || world.particles;
  for (let k = 0; k < 6; k += 1) P.spawn(qx - sci(80) + 0.5, qy - sci(60) + k, sc(40), -sc(20), M.DEBRIS, 0, F.LAND, 4);
  pwLab.stepWorld(1);
  const flying = D.lastMoved(world, ...box(qx - sci(80), qy - sci(57), sci(8)));
  check(!(wet >= before) && !(smoky >= before) && flying >= t2,
    `the debris signal: water poured and falling to the ground (${wet === -Infinity ? 'not' : `moved at ${wet}`}) and smoke drifting (${smoky === -Infinity ? 'not' : `moved at ${smoky}`}) are no debris moving; grains of debris in flight are (${flying >= t2 ? 'stamped' : 'not stamped'})`);
  // (a pocket opened over a growing tip - within its front's reach - and debris let fall into it)
  const tip = sys.tips.find((t) => !t.done && !t.grip);
  if (!tip) info('no growing tip to hold');
  else {
    const px = tip.x, p0 = tip.y - sci(70), p1 = tip.y - sci(20);
    for (let y = p0; y <= p1; y += 1) for (let x = px - sci(3); x <= px + sci(3); x += 1) PW.set(world, x, y, y < p0 + sci(10) ? M.DEBRIS : M.AIR, { quiet: true });
    for (let y = p0; y <= p1; y += sci(4)) PW.wake(world, px, y);
    const s0 = sys.cells.size, g0 = R.stats.gated, at0 = [tip.x, tip.y];
    pwLab.stepWorld(60 * 4);
    const grown4 = sys.cells.size - s0, held = grown4 === 0 && R.stats.gated > g0, wait = tip.wait;
    let back = -1;
    for (let s = 0; s < 60 * 10 && back < 0; s += 1) { pwLab.stepWorld(1); if (sys.cells.size > s0) back = s; }
    check(held && wait === 'debris' && back > 0,
      `a growing tip holds while debris falls over it (${grown4 === 0 ? 'not a cell grown' : `${grown4} grown`} in 4 s, waiting '${wait}', tip at ${at0}) and grows on once the debris has lain still ${D.CALM} s (${back > 0 ? `${((240 + back) / 60).toFixed(1)} s after it fell` : 'not within 14 s'})`);
  }
}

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
  // (an enemy trooper standing near the cut as it is made - over it, or the nearest open ground to it
  // within the root's ENEMY_NEAR: set down over it inside the city's buildings - seed 7 at k = 1 with
  // option A - he was dead at once, and the root never had an enemy to wait for)
  let fx = cutAt[0];
  const openOver = (x) => { const g = world.groundTop[x]; for (let y = g - sci(30); y < g; y += 1) if (PW.getOwner(world, x, y) || !PW.mat.open[PW.get(world, x, y) & PW.ID_MASK]) return false; return true; };
  for (let d = 0; d < sc(150) && !openOver(fx); d += 1) fx = openOver(cutAt[0] + d) ? cutAt[0] + d : cutAt[0] - d;
  const foe = PW.troops ? PW.troops.create(world, { x: fx, y: world.groundTop[fx] - 1, side: 'enemy', facing: 1 }) : null;
  pwLab.explode(cutAt[0], cutAt[1], sc(14), 1.2);
  for (let s = 0; s < 6 * 60; s += 1) pwLab.stepWorld(1);
  const died = R.stats.died - died0, regrownWith = R.stats.regrown, waited = R.stats.waiting;
  await view('roots-3-cut-dying-back', cutAt[0], cutAt[1], 4);
  check(died > 0 && sys.cells.size < cells0, `a blast cuts a root and the part beyond the cut dies back (${died} cells died back, ${cells0} -> ${sys.cells.size} cells of root)`);
  // (the enemy goes; the cut grows again)
  if (foe) { foe.dead = true; world.troops.splice(world.troops.indexOf(foe), 1); }
  const r0 = R.stats.regrown;
  // (and once the blast's debris has lain still about it: the work gate - its crater slumping a cell
  // or two every second or so for a dozen seconds, the cut grew again 17.6 s on, ?scale=2 seed 3)
  let regrewAt = -1;
  for (let s = 0; s < 30 * 60 && regrewAt < 0; s += 1) { pwLab.stepWorld(1); if (R.stats.regrown > r0) regrewAt = s; }
  check(waited > 0 && R.stats.regrown > r0, `the cut grows again only once no enemy is near it (waited ${waited} times while the trooper stood there; grew again ${R.stats.regrown - r0} time(s) after, ${regrewAt >= 0 ? `${(regrewAt / 60).toFixed(1)} s after it went - its debris still ${PW.debris ? PW.debris.CALM : 0} s first` : 'not within 30 s'})`);
  await view('roots-4-regrown', cutAt[0], cutAt[1], 4);
} else check(false, 'a root cell some way out to cut');
await view('roots-5-overview', sys.ox, sys.oy + sc(80), 2);

// 5. A farm's water roots (the user's (D), 2026-12-02): a farm with no water in reach - WGM's
// stepWells found it none - grows its own roots to a lake, 17 cells a second as the capital's, and
// is watered once one drinks; it drinks a cell at the miners' pace (k^2 of today's water a cell), the
// lake the lower by every cell drunk; the farm gone, its roots die back and it is watered no more.
{
  // (the farm on open ground away from the capital and its ore, a lake 500 off it - laid for the test:
  // a bowl dug in the ground and filled, as the generator's are)
  const room = (x) => x > sci(300) && x < W - sci(800);
  // (past the town's own rings and lots: 1600 out)
  const dir = room(sys.ox - sci(2200)) ? -1 : 1, fx = sys.ox + dir * sci(1600), lx = fx + dir * sci(500);
  // (its water's top under the ground all about it, so its banks hold it: two under the lowest of it)
  const half = sci(100), depth = sci(36);
  let low = -Infinity;
  for (let x = lx - half - sci(8); x <= lx + half + sci(8); x += 1) low = Math.max(low, world.groundTop[x]);
  const g = low + sci(2);
  for (let x = lx - half; x <= lx + half; x += 1) {
    const t = (x - lx) / half, d = Math.max(sci(2), Math.round(depth * (1 - t * t))), top = world.groundTop[x];
    for (let y = top; y < g; y += 1) PW.set(world, x, y, M.AIR, { quiet: true });
    for (let y = g; y < g + d; y += 1) PW.set(world, x, y, M.WATER, { quiet: true });
    for (let y = g + d; y < g + d + sci(4); y += 1) PW.set(world, x, y, M.SAND, { quiet: true });
  }
  PW.rebuildGroundTop(world);
  const lake = { x: lx, half, depth, level: g, left: lx - half, right: lx + half, form: 'test lake' };
  world.layout = world.layout || {};
  world.layout.lakes = [...(world.layout.lakes || []), lake];
  // (the water of a lake: every water cell in the columns about it - the one the tip drinks from, the
  // lab's own lakes too)
  const lakeWater = (l = lake) => { let n = 0; const x0 = Math.max(1, Math.round(l.x - l.half * 1.3)), x1 = Math.min(W - 2, Math.round(l.x + l.half * 1.3)); for (let y = 1; y < world.height - 1; y += 1) for (let x = x0; x <= x1; x += 1) if ((PW.get(world, x, y) & 63) === M.WATER) n += 1; return n; };
  // (the farm: a record of its own, as a farm's lot stands - no water by it: its well record 'none')
  const fg = world.groundTop[fx], id = world.buildings.length + 1;
  // (a side of its own: the lab's capital draws on its side's stock the while, and what the farm
  // hands in is read there alone)
  const farm = { id, type: 'farm', faction: 'roots-test', side: 'roots-test', body: { left: fx - sci(30), right: fx + sci(30), top: fg - sci(20), bottom: fg - 1 }, ground: fg, cores: [] };
  world.buildings.push(farm);
  (world.wells || (world.wells = new Map())).set(id, { by: 'none' });
  const w0 = lakeWater(), d0 = R.stats.drunk || 0, t1 = world.tick;
  let wateredAt = -1;
  for (let s = 0; s < 120 * 60 && wateredAt < 0; s += 1) { pwLab.stepWorld(1); if (PW.roots.watered(world, id)) wateredAt = (world.tick - t1) / 60; }
  const farmSys = R.systems.find((q) => q.farm === farm);
  check(!!farmSys && wateredAt > 0, `a farm with no water in reach grows water roots to a lake ${sci(500)} cells off and is watered once one drinks (${farmSys ? `its roots from ${farmSys.ox},${farmSys.oy}, ${farmSys.cells.size} cells` : 'no roots'}; ${wateredAt > 0 ? `watered after ${wateredAt.toFixed(1)} s` : 'never watered in 120 s'})`);
  if (farmSys) await view('roots-6-water-roots', (fx + lx) / 2, fg + sc(40), 3);
  // (the drinking: over 20 s, a cell's worth each DRINK_TIME a tip at most, metered - the lake not drawn
  // down: a well meters, it moves no cell (the user's standing water rule, 2026-12-06; it took the cells
  // before, the lake the lower by them all))
  const drinking = farmSys && farmSys.tips.find((t) => t.grip), from = drinking && drinking.grip.lake ? drinking.grip.lake : lake;
  // (what it drinks goes to its side's stock whole - WGM's pick (b))
  // (under PW.PIPE_WAVE - item 15 - what it drinks goes home through its root: the stock, and what is
  // in the root or waiting to go in, together)
  const onWay = () => {
    let n = 0;
    if (PW.PIPE_WAVE && PW.conduct) PW.conduct.each(world, (i, k, s, amount) => { if (k === 'water' && s === farm.faction && rootCell(i)) n += amount; });
    return n + (farmSys && farmSys.owed ? farmSys.owed.reduce((a, b) => a + b, 0) : 0);
  };
  const stockWater = () => ((world.stock || {})[farm.faction] || {}).water || 0;
  const d1 = R.stats.metered || 0, w1 = lakeWater(from), s1 = stockWater() + onWay();
  for (let s = 0; s < 20 * 60; s += 1) pwLab.stepWorld(1);
  const drunk = (R.stats.metered || 0) - d1, lost = w1 - lakeWater(from), tipsDrinking = farmSys ? farmSys.tips.filter((t) => t.grip).length || 1 : 1, stocked = stockWater() + onWay() - s1;
  check(drunk > 0 && drunk <= tipsDrinking * 20 / R.DRINK_TIME + 1 && lost === 0 && stocked >= drunk * K * K,
    `it meters the lake through its bed: ${drunk} cells' worth in 20 s by ${tipsDrinking} tip(s) - no faster than ${(1 / R.DRINK_TIME).toFixed(2)} a tip - and the lake is not drawn down (${lost} cells the lower, ${w0} at first); its side's stock ${stocked} water the richer (${K * K} a cell${PW.PIPE_WAVE ? ', with what is on its way home in its root' : ''})`);
  // (WGM's stepWells reads the roots for a farm with no well (71f977f): watered, its field is not dry -
  // pw-pipes' farmYield gives its SM again)
  check(farm.dry === false, `the farm's field while its roots drink is watered - WGM's stepWells reads them (b.dry ${farm.dry})`);
  // (the farm gone: its roots die back, and it is watered no more)
  farm.ruined = true;
  for (let s = 0; s < 8 * 60; s += 1) pwLab.stepWorld(1);
  check(!PW.roots.watered(world, id) && (!farmSys || farmSys.cells.size === 0), `its farm gone, the water roots die back and it is watered no more (${farmSys ? farmSys.cells.size : 0} cells left)`);
}
// 7. Item 15 (the user's, 2026-12-10: roots, pipes and highways one system, run by conductivity):
// under PW.PIPE_WAVE the root carries its HM home - an ore cell's worth put in at the tip as a
// quantum, carried through the root at the HM lane's speed, credited to its side as it reaches the
// core's place; nothing gained or lost: taken = arrived + in the root + waiting to go in + spilled.
if (PW.conduct) {
  const wave0 = PW.PIPE_WAVE;
  PW.PIPE_WAVE = true;
  // (item 22: its end joined to the capital's HM port where there is one - WGM's line, its stores
  // intake taking it there and the rest on down the lane - else taken at its own core's place: in
  // either way what it took goes into the root, and its side has HM come in)
  const side = sys.side;
  const inRoot = () => { let n = 0; PW.conduct.each(world, (i, k, s, amount) => { if (k === 'hm' && s === side && rootCell(i)) n += amount; }); return n; };
  const owed = () => (sys.owed || []).reduce((a, b) => a + b, 0);
  const cameIn = () => (((world.conduct && world.conduct.stats.arrivedBy) || {})[side] || { hm: 0 }).hm;
  // (what was on its way already - the wave on from the start, ?flags=PIPE_WAVE - counted from)
  const took0 = R.stats.hm, put0 = R.stats.put, in0 = cameIn(), wait0 = owed(), t1 = world.tick;
  let firstIn = -1, most = 0;
  for (let s = 0; s < 150 * 60 && (firstIn < 0 || world.tick - t1 < 60 * 60); s += 1) {
    pwLab.stepWorld(1);
    if (firstIn < 0 && cameIn() > in0) firstIn = (world.tick - t1) / 60;
    if (s % 60 === 0) most = Math.max(most, inRoot());
  }
  const took = R.stats.hm - took0, put = R.stats.put - put0, arrived = cameIn() - in0, wait = owed() - wait0;
  const q = grip || sys.tips.find((t) => t.grip);
  if (q) await view('roots-7-carrying', q.x, q.y, 5);
  riserNote('at-check');
  if (!(arrived > 0)) {
    checks.push(`INFO riser trail: ${riserTrail.join(' ')}`);
    const mrec = sys.city && sys.city.main ? world.buildings[sys.city.main.owner - 1] : null;
    checks.push(`INFO capital rec: ${mrec ? `id=${mrec.id} type=${mrec.type} orb=${!!(mrec.cores || []).find((c) => c.orb)} pit=${JSON.stringify(mrec.pit || null)} ruined=${!!mrec.ruined}` : 'none'}`);
    const S2 = PW.conduct.state(world);
    const wire = (cell) => { if (cell === undefined || cell < 0) return 'n/a'; const j = S2.junc.get(cell); if (!j) return PW.conduct.conducts(world, cell, 'hm'); S2.junc.delete(cell); const ok = PW.conduct.conducts(world, cell, 'hm'); S2.junc.set(cell, j); return ok + '(junc)'; };
    const main = sys.city && sys.city.main;
    checks.push(`INFO no-arrival dbg: port=${sys.port}${sys.port >= 0 ? ` at ${sys.port % W},${(sys.port / W) | 0} wire=${wire(sys.port)}` : ''} portOf(now)=${main && world.pipes && world.pipes.portOf ? world.pipes.portOf(main.owner, 'hm') : 'n/a'} sig=${sys.sinkSig} lines=${((world.pipes && world.pipes.lines) || []).map((l) => `x${l.x0}..${l.x1} risers ${l.risers.map((r) => r.building + '@' + r.x + ':' + r.flow).join(',')}`).join(' | ')}`);
  }
  check(took > 0 && arrived > 0 && most > 0 && took === put + wait,
    `under the conducting system its HM goes home through the root${sys.tee !== undefined ? ', branching off its trunk at a tee' : sys.port >= 0 ? ', its end joined to the capital\'s HM port' : ', taken at its core'}: ${took} HM taken at its tips = ${put} put into the root + ${wait >= 0 ? '+' : ''}${wait} waiting to go in; ${most} in the root at the most; its side's HM in from the wires ${arrived}, the first after ${firstIn.toFixed(1)} s`);
  PW.PIPE_WAVE = wave0;
}
info(`stats ${JSON.stringify(R.stats)}`);
return { checks, shots };
