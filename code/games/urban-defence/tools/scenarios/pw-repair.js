// Repair through the cores (run with --page=pixel-world.html --params=seed=N): a damaged building
// rebuilds itself from its blueprint while any of its cores survives - recycling the debris lying
// against it into HM, drawing more from the bundle, one repair pixel per quarter second per core,
// frame first, then floors, walls, glass. A ruined building does not repair (its cores are rising).
const { world } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
const repair = world.repair;
// (the rescale, PW.SCALE: today's lengths over k and today's cell counts over k^2, whole cells)
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
const area = (n) => (K === 1 ? n : Math.max(1, Math.round(n / (K * K))));
check(!!repair, 'the repair system is up');

// 1. Bite a hole in a standing tower's wall: the wound is found and queued.
const b = world.buildings.find((q) => q.type === 'population' && q.side === 'left');
const wx = Math.round((b.body.left + b.body.right) / 2);
await view('rp-before', wx, b.ground - sci(40), 4);
// (into the first storey's wall - over a tall gate hall (N121), that is the hall's height up)
const holeY = b.ground - sci(30) - ((b.canvas && b.canvas.meta && b.canvas.meta.hallRaise) || 0);
pwApp.explode(b.body.left + sci(10), holeY, sci(11), 1);
// (N100: the crews wait while what the blast loosed is still coming down - then set to)
pwApp.stepWorld(10);
const held = repair.jobs.get(b.id);
check(!!held && !held.calm && !(held.built > 0), `the crews hold off while the wreck is still falling (${held ? `calm ${!!held.calm}, ${held.built || 0} built` : 'no job'})`);
let waited = 10;
while (waited < 60 * 30 && !(repair.jobs.get(b.id) || {}).calm) { pwApp.stepWorld(10); waited += 10; }
pwApp.stepWorld(60);
const job = repair.jobs.get(b.id);
// (the work counted from the queueing on: at k=2 a hole this size is mended inside the vents' three
// seconds below - 128 cells by then, 2 in the 45 after)
const stQ = { restored: repair.stats.restored, recycled: repair.stats.recycled, hmStock: repair.stats.hmFromStock, hmDebris: repair.stats.hmFromDebris };
check(!!job && (job.queue.length > area(30) || repair.stats.restored > area(10)), `once it has come to rest (${(waited / 60).toFixed(1)} s) the wound is scanned and queued (${job ? job.queue.length : 0} cells queued)`);
await view('rp-hole', wx, b.ground - sci(40), 4);

// (the lab funds the purse UP FRONT - logged 12-12: the flip puts the blast's wreck in the
// building's own grid, so the middle's heap - the lab's old self-funding - is honestly empty,
// and the lazily-made purse arrives broke; broke crews do no work, grow no vents and breathe
// no gas - the repair itself, not the mine, is this test. The records are MADE here, the shape
// pw-pipes makes them in, so the funding holds whether the pipes have run yet or not.)
{
  const stock = world.stock || (world.stock = {});
  for (const s of ['left', 'right', 'neutral']) { const own = stock[s] || (stock[s] = { sm: 0, hm: 0, water: 0 }); own.hm += 2000; }
}

// 1b. N98 (the user's): while the crews work, the work's dust and gas go out through vents in the
// roof - flagged as the outlet for the air's flow.
{
  const P = world.particles, F = PW.PARTICLE;
  // (the work gate, Q18 - the user's rule, 2026-12-09: the crews start only once the blast's debris
  // round the building has lain still 5 s - looked for, 30 s at most, before the 3 s of work watched)
  let gateWait = 0;
  for (; gateWait < 60 * 30 && (repair.jobs.get(b.id) || {}).waiting; gateWait += 10) pwApp.stepWorld(10);
  if (gateWait) checks.push(`INFO the crews waited ${(gateWait / 60).toFixed(1)} s for the debris to lie still`);
  // (the work watched until its first vent breathes - 3 s at least, 30 at most: with the gate the
  // crews start from an empty budget once the debris is still, where they had banked it before -
  // and the crater's grains still sliding close the gate again now and then - seeds 3 and 11 needed
  // 10-14 s; was a flat 3 s)
  let worked = 0;
  for (; worked < 60 * 30 && (worked < 60 * 3 || !(b.vents && b.vents.list && b.vents.list.length)); worked += 10) pwApp.stepWorld(10);
  pwApp.stepWorld(60);
  checks.push(`INFO the crews worked ${(worked / 60).toFixed(1)} s to their first vent`);
  const vents = (b.vents && b.vents.list) || [];
  // (the flip: the roof and its flags live in the building's own grid)
  const flagged = vents.filter((v) => PW.getFlags(PW.gridOf(world, b), v.x, v.roof) & PW.FLAG.VENT).length;
  let puffs = 0;
  // (the user's option a, 2026-12-07: NO vent fan - PS shelved it - so the work's gas is not
  // funnelled to the flagged vent columns; it rises buoyantly and leaves over the ROOF. The
  // check counts the plume over the building's roof SPAN, above its top: the gas going out, as
  // N98 asks, whatever column it climbs. The vents are still flagged as the drawn outlets - the
  // first check holds - but the plume no longer has to stand right over them.)
  const roofTop = b.body.top;
  // (smoke is an effect - its own pool since PS's af91000: walked with both through scan)
  // (looked at over 6 s, the most at once: a vent breathes once in so much work, and one look at a
  // single moment caught it between breaths - 0 or 2 cells by chance, PS's note; item 10's smaller
  // towers work in fewer cells, their breaths further apart. The bar is as it was: some gas.)
  const count = () => { let n = 0; P.scan((i) => {
    if (!(P.flags[i] & F.SMOKE)) return;
    // (over the roof each vent stands on - a setback's lower roof too: its gas rises from there)
    if (P.px[i] < b.body.left - sci(10) || P.px[i] > b.body.right + sci(10)) return;
    const tops = [roofTop, ...((b.vents && b.vents.list) || []).map((v) => v.roof)];
    if (tops.some((t) => P.py[i] < t + sci(2) && P.py[i] > t - sci(140))) n += 1;
  }); return n; };
  for (let t = 0; t < 60 * 6 && puffs === 0; t += 10) { puffs = Math.max(puffs, count()); if (!puffs) pwApp.stepWorld(10); }
  check(vents.length >= 1 && flagged === vents.length && world.vents && world.vents.size >= vents.length,
    `its roof has vents (${vents.map((v) => `${v.x},${v.roof}`).join(' ')}), each flagged the air's outlet`);
  check(puffs > 0, `the work's gas rises over its roof as the crews work (${puffs} plume cells over the roof span)`);
  if (vents[0]) await view('n98-vent', vents[0].x, vents[0].y - sci(30), 5);
}

// 2. The building heals: debris recycled into HM, the bundle's HM drawn on, cells restored from
// the blueprint, bottom-up within each class.
// (the bundle was funded up front, before 1b)
// (the flip re-baselined this part, logged 12-12: a layered blast THROWS the wound's wreck out -
// 3 loose cells lay against the tower where dozens had - so the lab lays the wreck itself: a
// bed of rubble on the building's roof, resting owned-cell-under, in the building's own grid,
// and the contract stands as written - debris touching the building is recycled)
{
  const g = PW.gridOf(world, b);
  let laid = 0;
  for (let x = b.body.left; x <= b.body.right && laid < area(60); x += 1) {
    for (let y = Math.max(1, b.body.top - sci(2)); y <= b.body.bottom; y += 1) {
      const owned = PW.getOwner(g, x, y) === b.id && !PW.mat.open[PW.get(g, x, y) & 63];
      if (!owned) continue;
      if ((PW.get(g, x, y - 1) & 63) === M.AIR && !PW.getOwner(g, x, y - 1)) { PW.set(g, x, y - 1, M.RUBBLE, { quiet: true }); laid += 1; }
      break;
    }
  }
  checks.push(`INFO ${laid} cells of rubble laid on the roof for the recyclers`);
}
// (funded early, the crews mend the first hole inside 1b and the job closes - the recyclers work
// only for a living job, so this part opens its own wound and watches a working site. The flip's
// layered blast throws its wreck OUT of the wound where the old blast left it lying IN it - so
// the lab lays the wreck back in the hole, and the rebuild eats its own wreck as it always did)
pwApp.explode(b.body.left + sci(10), holeY, sci(11), 1);
for (let t = 0; t < 60 * 30 && !(repair.jobs.get(b.id) || {}).calm; t += 10) pwApp.stepWorld(10);
{
  const g = PW.gridOf(world, b);
  let inWound = 0;
  for (let dy = -sci(11); dy <= sci(11); dy += 1) for (let dx = -sci(11); dx <= sci(11); dx += 1) {
    const x = b.body.left + sci(10) + dx, y = holeY + dy;
    if ((PW.get(g, x, y) & 63) === M.AIR && !PW.getOwner(g, x, y)) { PW.set(g, x, y, M.RUBBLE, { quiet: true }); inWound += 1; }
  }
  checks.push(`INFO ${inWound} cells of the wound's wreck laid back into the hole`);
}
for (let t = 0; t < 60 * 30 && (repair.jobs.get(b.id) || {}).waiting; t += 10) pwApp.stepWorld(10);
const st0 = stQ;
pwApp.stepWorld(60 * 45);
const st1 = repair.stats;
check(st1.restored - st0.restored >= area(30), `repair pixels rebuild the wall (${st1.restored - st0.restored} cells in 45 s)`);
check(st1.recycled - st0.recycled >= area(10), `debris touching the building is recycled (${st1.recycled - st0.recycled} cells eaten)`);
check(st1.hmFromDebris - st0.hmDebris > 2 / (K * K) || st1.hmFromStock - st0.hmStock > 2 / (K * K),
  `the work is paid in HM (${(st1.hmFromDebris - st0.hmDebris).toFixed(1)} from debris, ${st1.hmFromStock - st0.hmStock} from the bundle)`);
await view('rp-healing', wx, b.ground - sci(40), 4);

// 3. The cores drive it: a building whose cores are all gone does not repair.
// (by its allegiance: a tower the growth re-seated carries the layout's side 'left' and its real faction -
// with the work gate's waits the test runs long enough for a re-seat, seed 7)
const other = world.buildings.find((q) => q && q.type === 'population' && (q.faction ?? q.side) === 'right' && !q.ruined && !q.underConstruction && q.cores && q.cores.length);
// (the flip: a seated core's ball lives in its building's grid - cutting the middle cut nothing,
// and the 'coreless' tower healed; the risen/exposed ball IS middle, so both grids are swept)
for (const core of other.cores || []) {
  for (const g of [PW.gridOf(world, other), world]) {
    for (let dy = -sci(8); dy <= sci(8); dy += 1) for (let dx = -sci(8); dx <= sci(8); dx += 1) {
      if ((PW.get(g, core.x + dx, core.y + dy) & 63) === M.CORE) PW.set(g, core.x + dx, core.y + dy, M.AIR);
    }
  }
}
pwApp.explode(other.body.left + sci(10), other.ground - sci(30), sci(10), 1);
// (the crews look it over once the wreck has come to rest - N100)
for (let t = 0; t < 60 * 30 && !(repair.jobs.get(other.id) || {}).calm; t += 10) pwApp.stepWorld(10);
pwApp.stepWorld(120);
const q0 = (repair.jobs.get(other.id) || { queue: [] }).queue.length;
pwApp.stepWorld(60 * 8);
const deadJob = repair.jobs.get(other.id);
check(!!deadJob && deadJob.queue.length >= Math.max(area(20), q0),
  `a coreless building keeps its wound (${q0} -> ${deadJob ? deadJob.queue.length : 0} cells open, nothing healed)`);
return { checks, stats: repair.stats, shots: shots.length };
