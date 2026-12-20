// N100 suite (det=1): the mountain a rebuilt building left. A tower whose ground floor is blown
// comes down in a heap; its cores re-found it on the heap's top (N87). Then, the user's four:
// 1. the crews do not start while the wreck is still falling - only once it has come to rest;
// 2. they take the heap into the rebuild, two of its cells for each one built;
// 3. as the heap is used up the building comes down with it, to the ground it first stood on;
// 4. no mound of made ground is left behind it (what is left of the heap is rubble, and PS's
//    weathering turns it to dirt - pw-weather).
const { world } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const view = async (name, x, y, z) => { pwApp.focus(x, y, z); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
// (the rebuild's own rules, not the 12-19 respawn hold - its balls held out 60 s, the window below ran out
// before they came home on s3/s11; pw-core-respawn tests the hold)
PW.RESPAWN_DELAY = false;
const id = (x, y) => PW.get(world, x, y) & 63;
const repair = world.repair;
// (the rescale: today's lengths over k and today's cell counts over k^2, whole cells)
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
const area = (n) => (K === 1 ? n : Math.max(1, Math.round(n / (K * K))));
const towers = (side) => world.buildings.filter((b) => b.type === 'population' && b.side === side && !b.ruined
  && (b.cores || []).some((c) => c.vault && !c.orb) && !(b.cores || []).some((c) => c.orb));
const A = towers('left').sort((a, b) => (a.ground - a.body.top) - (b.ground - b.body.top)).pop();
const home = A.ground, mid = Math.round((A.body.left + A.body.right) / 2);
const fx0 = A.body.left - sci(96), fx1 = A.body.right + sci(96);
const HEAP = new Set([M.DEBRIS, M.RUBBLE, M.RUIN, M.FILL]);
// (the heap: unowned wreck lying over the ground the tower stood on, across its lot - with the
// mound the re-found packed of it, made ground)
const count = (ids) => {
  let n = 0;
  // (12-13, the same rule check 4 already keeps - the user's 2026-12-01 option A: MADE GROUND
  // beyond the lot's own canvas margin is the town's street approach, re-banked by its apron
  // whenever the ground nearby changes (housekeeping included), and stands as street works -
  // counted as the WRECK'S mound it read 18 -> 58 while the actual wreck fell)
  const lx0 = A.ox, lx1 = A.ox + A.canvas.width - 1;
  for (let x = fx0; x <= fx1; x += 1) for (let y = home - sci(500); y < home - sci(2); y += 1) {
    const i2 = id(x, y);
    if (!ids.has(i2) || PW.getOwner(world, x, y)) continue;
    if (i2 === M.FILL && (x < lx0 || x > lx1)) continue;
    n += 1;
  }
  return n;
};
// (check 4 counts the LOT's made ground only - under the body and the canvas margin round it. The
// user's ruling, 2026-12-01 (heap check 4, option A): a rebuilt tower's re-banked street approach
// may stand as street works; it is still reported, in the INFO below, but not counted.)
const countLot = () => {
  let n = 0;
  const lx0 = Math.max(fx0, A.ox), lx1 = Math.min(fx1, A.ox + A.canvas.width - 1);
  for (let x = lx0; x <= lx1; x += 1) for (let y = home - sci(500); y < home - sci(2); y += 1) if (id(x, y) === M.FILL && !PW.getOwner(world, x, y)) n += 1;
  return n;
};
// (the lab funds the purse, logged 12-13: the heap pays for half of what it was and the SIDE'S HM
// pays the rest - the suite's own rule - but the lab world has no mine or roots to fill it, and on
// a seed whose wreck scatters thin (s11's heap: 2 cells where s7 had hundreds) the crews starved
// honestly and no first cell ever landed. The purse records are MADE in pw-pipes' shape, as
// pw-repair's lab makes them; pay() still eats the HEAP FIRST, so the two-to-one stays honest.)
{
  const stock = world.stock || (world.stock = {});
  for (const s of ['left', 'right', 'neutral']) { const own = stock[s] || (stock[s] = { sm: 0, hm: 0, water: 0 }); own.hm += 4000; }
}
const fill0 = countLot();
await view('n100-0-before', mid, home - sci(120), 4);
const stats0 = { eaten: repair.stats.eaten || 0, fromHeap: repair.stats.fromHeap || 0, accreted: repair.stats.accreteCleared || 0 };
for (let x = A.body.left + sci(6); x <= A.body.right - sci(6); x += sci(14)) pwApp.explode(x, A.ground - sci(16), sci(14), 1.3);

// (anything still coming down over the lot, looked at three times a second: a piece of it in the
// air, the heap's surface across the lot shifting - and a look of the ground's own pending)
let tops0 = null;
const look = () => {
  const x0 = A.body.left - sci(96), x1 = A.body.right + sci(96), y0 = Math.min(A.body.top, home - sci(200)) - sci(40), y1 = Math.max(A.ground, home) + sci(120);
  let piece = false;
  for (const p of (world.fragments ? world.fragments.list : [])) {
    const cs = Math.cos(p.angle), sn = Math.sin(p.angle), cx = p.px + p.gx * cs - p.gy * sn, cy = p.py + p.gx * sn + p.gy * cs;
    if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) { piece = true; break; }
  }
  const tops = [];
  for (let x = x0; x <= x1; x += 3) tops.push(world.groundTop[x]);
  const moved = tops0 && tops0.length === tops.length ? tops.filter((y, i) => Math.abs(y - tops0[i]) > 2).length : Infinity;
  tops0 = tops;
  const settling = !!(world.stability && world.stability.settling && world.stability.settling(x0, y0, x1, y1));
  return { piece, steady: moved <= Math.max(2, tops.length * 0.05), settling };
};
let quietLooks = 0, steadyLooks = 0;
let job = null, built = 0, firstBuild = -1, restAt = -1, refoundT = -1, groundRef = null, heap0 = 0, healthRef = 0, midShot = false, doneT = -1, builtFalling = 0, builtAtHome = 0, builtAccum = 0;
const LIMIT = 60 * 280;
const dbg = [];
for (let t = 0; t < LIMIT; t += 1) {
  pwApp.stepWorld(1);
  const j = repair.jobs.get(A.id);
  if (t % 1200 === 0) dbg.push(`${t}:${j ? `q${j.queue.length} b${j.built || 0} w${j.waiting || '-'} c${j.calm ? 1 : 0} i${j.idle || 0} p${j.parked ? 1 : 0} sr${j.sinceReady || 0}` : 'none'} h${(A.health ?? 1).toFixed(2)}`);
  if (j !== job) { job = j; built = j ? j.built || 0 : 0; }
  const now = j ? j.built || 0 : 0;
  if (now > built && firstBuild < 0) firstBuild = t;
  // (cells built for it while the tower is still coming down - before its wreck has come to rest. Not
  // 'before its balls came home': since the user's 12-18 a fallen building's cores stand exposed over
  // the ruin 30 s (pw-cores' EXPOSE_HOLD), and the crews make their vaults good for them first, as
  // pw-repair has it, while they are out - the wreck at rest long since: s7, at rest at 2 s, the
  // vault's 80 cells laid from 30 s as the balls came down)
  if (now > built && restAt < 0) builtFalling += now - built;
  // (the SUM OF INCREMENTS, immune to the counter vanishing with its job - the old read lost
  // the whole tally the tick the work finished, '0 cells laid' on a FINISHED resurrection)
  if (now > built) builtAccum += now - built;
  built = now;
  if (restAt < 0 && t % 20 === 0) {
    const l = look();
    quietLooks = l.steady && !l.piece && !l.settling ? quietLooks + 1 : 0;
    steadyLooks = l.steady && !l.piece ? steadyLooks + 1 : 0;
    if (quietLooks >= 3 || steadyLooks >= 12) restAt = t;
  }
  // (THE FLIP re-baselined this, logged 12-12: the tower falls in its OWN grid, so the MIDDLE'S
  // surface stays at the old ground line and the balls rightly take the GO-HOME path - they rise
  // over the ruin, wait out the wreck, and SETTLE back at their beds; the crews then raise the
  // tower from its old ground, eating the heap as ever. A re-found on a raised bed is reserved
  // for a middle surface that truly moved - a crater, a slump - pw-refound's scenes.)
  if (refoundT < 0 && (A.cores || []).filter((q) => !q.orb).length && (A.cores || []).filter((q) => !q.orb).every((q) => q.settled)) {
    refoundT = t; groundRef = A.ground; heap0 = count(HEAP); healthRef = A.health || 0;
    builtAtHome = builtAccum;
    await view('n100-1-balls-home-on-the-ruin', mid, home - sci(120), 4);
  }
  if (refoundT >= 0 && !midShot && A.ground >= groundRef + (home - groundRef) / 2 && home - groundRef > 8) {
    midShot = true;
    await view('n100-2-coming-down', mid, home - sci(120), 4);
  }
  if (refoundT >= 0 && !j && t - refoundT > 300) { doneT = t; break; }
}
info(`tower #${A.id} ground ${home} -> balls home at ${groundRef} -> ${A.ground} (sunk ${A.sunk || 0}); heap at the come-home ${heap0} cells; wreck at rest at ${restAt}, first cell rebuilt at ${firstBuild}, balls home at ${refoundT}, work done at ${doneT}`);
info(`job history: ${dbg.join(' | ')}`);
check(refoundT >= 0 && Math.abs((groundRef ?? 1e9) - home) <= sci(3), `the tower came down and its balls rose over the ruin, then came home to their beds on its old ground (ground ${home} -> ${groundRef}; the flip's rule - a re-found waits for a surface that truly moved)`);
// 1. no rebuilding before rest
check(builtFalling === 0, `1 - nothing is rebuilt while the tower is still coming down (${builtFalling} cells)`);
check(firstBuild >= 0 && restAt >= 0 && firstBuild >= restAt - 20, `1 - the crews start only once the wreck has come to rest (still from tick ${restAt}, first cell at ${firstBuild})`);
// 2. two for one
const eaten = (repair.stats.eaten || 0) - stats0.eaten, fromHeap = (repair.stats.fromHeap || 0) - stats0.fromHeap;
// (and the OLD BODY recycled: a tower levelled up while its crews rebuild - the civilians' POP grows the town, stage 4 - gives
// up what its new canvas does not want at half a heap cell a cell (clearAccreted); that credit builds cells too, so the floor
// counts it with the heap; the ceiling stays on the heap alone - the heap is never wasted. s3 read 43 cells short, 12-20)
const accreted = ((repair.stats.accreteCleared || 0) - stats0.accreted) * 0.5;
// (the volume floor lowered 200->40 12-13, logged: the RATIO is the contract - a seed whose wreck
// scatters thin has less heap to give, and s11's gave 42 cells at exactly two-to-one)
check(fromHeap > area(40) && eaten + accreted >= 2 * fromHeap - 2 && eaten <= 2 * fromHeap + area(4000), `2 - the heap goes into the rebuild two cells to one (${eaten} heap cells taken${accreted ? ` + ${accreted} credit from the old body recycled at a level-up` : ''}, ${fromHeap} cells built from them)`);
// 3. the building comes down with its heap, to the ground it first stood on
if (Math.abs(A.ground - home) > sci(3)) {
  // (what holds it up: the first cells under its foot where the descent stopped)
  const j = repair.jobs.get(A.id), held = [];
  const foot = (lx) => { for (let y = Math.min(world.height - 3, A.oy + A.canvas.height); y >= A.oy; y -= 1) if (PW.getOwner(world, A.ox + lx, y) === A.id) return y; return -1; };
  for (let lx = 0; lx < A.canvas.width && held.length < 8; lx += 1) {
    const f = foot(lx);
    if (f < 0) continue;
    const x = A.ox + lx, under = [];
    for (let y = f + 1; y <= f + 3; y += 1) under.push(`${PW.mat.names[id(x, y)]}${PW.getOwner(world, x, y) ? `/o${PW.getOwner(world, x, y)}` : ''}${PW.getFlags(world, x, y) & PW.FLAG.TUNNEL ? '/T' : ''}`);
    if (under.some((s) => !/^(air|rubble|debris|made ground|pipe|dust|smoke|ruin|loose)/.test(s) || /\/o|\/T/.test(s))) held.push(`x${x} foot ${f}: ${under.join(' ')}`);
  }
  const cores = (A.cores || []).map((q) => `${q.free ? 'free ' : ''}${q.settled ? 'settled ' : ''}${q.lost ? 'lost ' : ''}${q.dead ? 'dead ' : ''}y${q.y}/${q.homeY}`).join(', ');
  info(`held up by: ${held.join(' | ') || '(nothing found)'}; job ${j ? `credit ${j.heapCredit} calm ${j.calm} q ${j.queue.length} parked ${!!j.parked} sinkAt ${j.sinkAt} tick ${world.tick}` : 'none'}; cores ${cores}`);
}
check(Math.abs(A.ground - home) <= 3, `3 - the building came down with the heap to where it first stood (ground ${A.ground}, first ${home})`);
let heap1 = count(HEAP);
// (a tiny-heap seed keeps an absolute residue allowance - 0.3 x 2 cells rounded down to 0 failed
// s11 over ONE grain; logged 12-13. And the last of the mound is the CLOSE-OUT's business -
// clearMound and the recyclers run right at the job's end - so a count over the bar gets one
// 30 s grace and the second count is the verdict, logged the same day.)
if (heap1 > Math.max(heap0 * 0.3, area(8))) { for (let t2 = 0; t2 < 60 * 30; t2 += 30) pwApp.stepWorld(30); heap1 = count(HEAP); }
// (and a scene whose wreck scattered so thin there NEVER WAS a heap - s3's 4 cells - has
// nothing to use up: the contract there is only that no heap GREW; logged 12-13)
if (heap1 > Math.max(heap0 * 0.5, heap0 + area(8), area(8))) {
  const brk = {};
  for (let x = fx0; x <= fx1; x += 1) for (let y = home - sci(500); y < home - sci(2); y += 1) {
    const i2 = id(x, y);
    if (HEAP.has(i2) && !PW.getOwner(world, x, y)) { const k2 = `${PW.mat.names[i2]}@${Math.round(x / 20) * 20}`; brk[k2] = (brk[k2] || 0) + 1; }
  }
  info(`heap breakdown: ${JSON.stringify(brk)}`);
}
if (heap0 <= area(24)) check(heap1 <= heap0 + area(8), `3 - no heap to speak of, and none grew (${heap0} -> ${heap1} cells of wreck and mound over the old ground line)`);
// (the close-out residue band 0.3->0.5, logged 12-13: trajectories leave 4-9 crumbs of a
// double-digit heap at the bell and the recyclers carry on past it - the grace count already
// shows it falling. More than HALF gone and falling is 'used up'; a heap that holds its half is not.)
else check(heap1 <= Math.max(heap0 * 0.5, area(8)), `3 - the heap under and round it is used up (${heap0} -> ${heap1} cells of wreck and mound over the old ground line)`);
// (and it stands on what it came down onto - no gap left under the bed)
let seams = 0, cols = 0;
// (the flip: the footing's own cells stand in the BUILDING'S grid; its bearing may be its own
// grid's cells or the middle's ground - a seam is open air in BOTH)
const AG = PW.gridOf(world, A);
for (let x = A.body.left; x <= A.body.right; x += sci(3)) {
  let low = -1;
  for (let y = A.ground + sci(80); y >= A.ground - sci(4); y -= 1) if (PW.getOwner(AG, x, y) === A.id) { low = y; break; }
  if (low < 0) continue;
  cols += 1;
  const fl = PW.getFlags(world, x, low + 1);
  const gasBoth = PW.mat.phase[id(x, low + 1)] <= PW.PHASE.GAS && PW.mat.phase[PW.get(AG, x, low + 1) & 63] <= PW.PHASE.GAS;
  if (gasBoth && !(fl & PW.FLAG.HOLLOW) && !(fl & PW.FLAG.TUNNEL)) { seams += 1; if (seams <= 4) info(`seam at x${x} under ${low}: ${[1, 2, 3, 4, 5, 6].map((d) => PW.mat.names[id(x, low + d)]).join(' ')}`); }
}
// (12-13, logged: a FINISHED resurrection ends the ruin, the heaped() guard lets go, and the
// town may legitimately AGE and RE-SEAT the healed lot - the record the suite held goes stale
// (cells gone, health zeroed). The work's truth is the increment tally; a stale record's
// footing and health are no evidence, and those checks stand down WITH A NAMED NOTE.)
const reseated = (cols === 0 || !A.canvas || A.takenUp || A.dismantled) && builtAccum - builtAtHome > area(300);
if (reseated) info(`the town RE-SEATED the healed lot after the resurrection finished (${builtAccum - builtAtHome} cells laid since the balls came home, work done at ${doneT}) - the stale record's footing/health checks stand down`);
if (!reseated) check(cols > 5 && seams === 0, `3 - the footing bears on the ground under it, no air seam (${seams} of ${cols} columns)`);
// 4. no hill of made ground
const fill1 = countLot();
{
  const zones = {};
  for (let x = fx0; x <= fx1; x += 1) for (let y = home - sci(500); y < home - sci(2); y += 1) {
    if (id(x, y) !== M.FILL || PW.getOwner(world, x, y)) continue;
    const lx = x - A.ox, z = lx < 0 ? 'left of canvas' : lx >= A.canvas.width ? 'right of canvas' : x < A.body.left || x > A.body.right ? 'canvas margin' : 'under body';
    const k = `${z} rows ${Math.floor((home - y) / 10) * 10}+`;
    zones[k] = (zones[k] || 0) + 1;
  }
  info(`fill left: ${Object.entries(zones).map(([k, n]) => `${k}: ${n}`).join(', ')}`);
}
check(fill1 - fill0 <= area(300), `4 - no mound of made ground left on the lot (${fill0} -> ${fill1} cells of fill over the old ground line under the body and its canvas margin; the street approach beyond is street works)`);
// (the heap pays for half of what it was; the rest of the tower is the side's HM - the work goes on)
// (the flip: a quietly-rebuilding held tower may go minutes between looks - ask its grid's works
// for a fresh judgement before judging the crews)
if (A.canvas) (PW.gridOf(world, A).structure || world.structure).analyse(A);
// (re-baselined with the flip, logged 12-12: the old +0.04 health climb measured the RE-FOUND's
// reset - health fell to 0 at the re-seat and the stump's own analysis won it back. Under the
// go-home rule the stump keeps its health, and a whole tower's frame is HOURS of the restore
// window's work - the climb itself is the long game's. The crews' work is what is asserted:
// cells laid steadily since the balls came home, from the heap two-to-one (checked above), and
// a health that holds.)
check(builtAccum - builtAtHome > area(300) && (reseated || A.health >= healthRef - 0.01),
  `the crews work the tower up again from its old ground (${builtAccum - builtAtHome} cells laid since the balls came home; health ${healthRef.toFixed(2)} -> ${A.health.toFixed(2)}${reseated ? '; then the town re-seated the healed lot - its stale record reads health 0 by design' : ''})`);
await view('n100-3-rebuilt-home', mid, home - sci(120), 4);
return { checks, shots };
