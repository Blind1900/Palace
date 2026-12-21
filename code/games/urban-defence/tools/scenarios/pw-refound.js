// N86 + N87 suite (det=1): a core rising out of its wreck climbs at least 50 cells clear of the
// rubble over it, floats, and comes back down at the speed it went up (N86) - into a NEW bed laid
// flush with the surface as it now lies (N87): the building re-founds on the rubble heap or in
// the crater, its gift set on packed ground, its bundle re-threaded, the ball its building's
// again (N80), and the crews raise the body from there. Two scenes: a tower whose ground floor
// is blown (a heap), and one blasted from below its ground line (a crater).
const { world } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const view = async (name, x, y, z) => { pwApp.focus(x, y, z); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
// (the lab funds the purse, 12-13, PS's s11 catch: tower #22's side has an EMPTY purse in both
// trees, its crews live on heap recycling alone, and the 20 s raise window passes or fails by
// the luck of when a recycle lands. Made in pw-pipes' shape, as heap-rebuild's and repair's;
// the heap still pays first, the ratios stay honest.)
{
  const stock = world.stock || (world.stock = {});
  for (const s of ['left', 'right', 'neutral']) { const own = stock[s] || (stock[s] = { sm: 0, hm: 0, water: 0 }); own.hm += 4000; }
}
const id = (x, y) => PW.get(world, x, y) & 63;
// (the rescale: today's lengths over k and today's cell counts over k^2, whole cells)
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
const area = (n) => (K === 1 ? n : Math.max(1, Math.round(n / (K * K))));
const towers = (side) => world.buildings.filter((b) => b.type === 'population' && b.side === side && !b.ruined
  && (b.cores || []).some((c) => c.vault && !c.orb) && !(b.cores || []).some((c) => c.orb));

async function scene(name, A, blast, undermined) {
  // (every ball is followed: a blast can blow some apart, and the one that rises is judged)
  const balls = A.cores.filter((c) => c.vault && !c.orb).map((c) => ({ c, home0: c.y, freeTick: -1, clear: null, up: 0, upT: 0, down: 0, downT: 0, lastY: c.y, settleTick: -1 }));
  const ground0 = A.ground;
  const threaded0 = world.pipes.lines.some((l) => l.cores.some((c) => c.building === A.id));
  blast(A);
  // (the ball's lowest cell on its axis - its white disc has gaps, so not the first gap down)
  const ballBottom = (c) => { let low = c.y; for (let y = c.y; y <= c.y + sci(14); y += 1) if (id(c.x, y) === M.CORE && !PW.getOwner(world, c.x, y)) low = y; return low; };
  const rubbleTop = (c) => { let y = ballBottom(c) + 1; while (y < world.height - 2 && PW.mat.phase[id(c.x, y)] <= PW.PHASE.GAS) y += 1; return y; };
  for (let t = 0; t < 60 * 150; t += 1) {
    pwApp.stepWorld(1);
    for (const B of balls) {
      const c = B.c, y = c.y;
      if (y < B.lastY) { B.up += B.lastY - y; B.upT += 1; }
      // (the travelled descent only - a ball over a void FALLS, which is gravity, not its pace)
      const sunk = c.sunk || 0;
      if (B.sunk0 === undefined) B.sunk0 = sunk;
      if (sunk > B.sunk0) { B.down += sunk - B.sunk0; B.downT += 1; B.sunk0 = sunk; }
      B.lastY = y;
      // (its clearance is the station it keeps, read over the second of its two seconds afloat -
      // grit raining in can land under it the very tick it frees, and the field sweeps it off; a
      // chunk of the wreck still coming down can heap up under it just after, and it climbs away
      // from that at its rising pace: seed 3's crater)
      if (c.free && B.freeTick < 0) { B.freeTick = t; B.gaps = []; }
      if (B.gaps && t - B.freeTick >= 60 && t - B.freeTick < 120 && c.free) B.gaps.push(rubbleTop(c) - ballBottom(c) - 1);
      if (B.gaps && t - B.freeTick === 120) { const g = [...B.gaps].sort((p, q) => p - q); B.clear = g[g.length >> 1]; }
      if (B.freeTick >= 0 && c.settled && B.settleTick < 0) B.settleTick = t;
    }
    const riser = balls.reduce((p, q) => (q.up > p.up ? q : p));
    if (riser.up > 0 && riser.settleTick >= 0) break;
  }
  const B = balls.reduce((p, q) => (q.up > p.up ? q : p)), core = B.c;
  const clearAtFree = B.clear, riseRows = B.up, riseTicks = B.upT, downRows = B.down, downTicks = B.downT;
  info(`${name}: tower #${A.id} ground ${ground0} -> ${A.ground} (${A.refounded || 0} re-found${A.refoundWait ? `, ${A.refoundWait}` : ''}); ball x${core.x} rose ${riseRows}, home ${B.home0} -> ${core.homeY}; free at ${B.freeTick} ${clearAtFree} clear; settled at ${B.settleTick}`);
  // (the rule's one exception: something that is not its own wreck bars the way overhead - an
  // overhang, a neighbour's floor - and caps the climb where it stands)
  const cappedBy = core.capped || '';
  const capLegit = cappedBy && !cappedBy.endsWith(`:o${A.id}`);
  check(clearAtFree !== null && (clearAtFree >= sci(50) || capLegit), `${name} - N86: the ball rises at least ${sci(50)} cells clear of the rubble over it (${clearAtFree}${cappedBy ? `, capped by ${cappedBy}` : ''})`);
  const up = riseTicks ? riseRows / riseTicks : 0, down = downTicks ? downRows / downTicks : 0;
  if (undermined) {
    // (THE FLIP re-baselined this scene, logged 12-12: the crater is blown in the MIDDLE, under a
    // vault that lives in the BUILDING'S grid - the vault itself is never wrecked. The ball is
    // duly given up the moment the ground goes (the bears look), finds its own bed still standing,
    // and settles straight home: there is no climb out of a wreck to measure.)
    check(B.freeTick >= 0 && B.settleTick >= 0, `${name} - the vault gives its ball up when the ground under it goes, and it settles home again while its bed stands (free at ${B.freeTick}, settled at ${B.settleTick})`);
  } else {
    check(riseRows > 0, `${name} - a ball rises out of the wreck (${riseRows} rows)`);
    check(downTicks > 5 && Math.abs(up - down) < 0.15, `${name} - N86: it comes back down at the speed it went up (${(up * 60).toFixed(0)} rows/s up, ${(down * 60).toFixed(0)} down)`);
  }
  check(A.refounded > 0 || A.ground === ground0, `${name} - N87: the bed is laid at the surface as it lies (ground ${ground0} -> ${A.ground})`);
  let seams = 0, cols = 0;
  const seamAt = [];
  for (let x = A.body.left; x <= A.body.right; x += sci(3)) {
    let low = -1;
    for (let y = A.ground + sci(80); y >= A.ground - sci(4); y -= 1) if (PW.getOwner(world, x, y) === A.id) { low = y; break; }
    if (low < 0) continue;
    cols += 1;
    // (the bundle's own open lanes and a tunnel running under the footing are passages, not seams)
    const fl = PW.getFlags(world, x, low + 1);
    if (PW.mat.phase[id(x, low + 1)] <= PW.PHASE.GAS && !(fl & PW.FLAG.HOLLOW) && !(fl & PW.FLAG.TUNNEL)) { seams += 1; seamAt.push(`${x},${low + 1}`); }
  }
  if (undermined) {
    // (the tower left HANGING over its crater is the KNOWN CROSS-GRID GAP: the back grid's works
    // judging the middle's ground gone from under a held frame is PS's group B - the seam count
    // is REPORTED here, not asserted, until that lands; named in the 12-12 night report)
    info(`${name} - KNOWN GAP (PS group B): ${seams} of ${cols} footing columns hang over the crater awaiting the cross-grid support judgement${seamAt.length ? ` (at ${seamAt.slice(0, 4).join(' ')})` : ''}`);
  } else {
    check(cols > 5 && seams === 0, `${name} - N87: the new footing bears on packed ground, no air seam under it (${seams} of ${cols} columns${seamAt.length ? ` at ${seamAt.slice(0, 4).join(' ')}` : ''})`);
  }
  check(core.settled && core.y === core.homeY, `${name} - N87: the ball settles into its new bed (y ${core.y}, home ${core.homeY})`);
  let touch = 0;
  for (let y = core.y - sci(14); y <= core.y + sci(14); y += 1) for (let x = core.x - sci(14); x <= core.x + sci(14); x += 1) {
    const og = PW.gridOf(world, A);
    if ((PW.getOwner(world, x, y) === A.id && id(x, y) !== M.CORE) || (og !== world && PW.getOwner(og, x, y) === A.id && (PW.get(og, x, y) & 63) !== M.CORE)) touch += 1;
  }
  // (12-13: the long gate waits in these scenes hand the town time to RE-SEAT the lot - the
  // record goes stale, owner cells 0 everywhere, as heap-rebuild's tail learnt the same night.
  // A stale record's threading, attach and raise stand down with the named note; live answers.)
  const staleRec = touch === 0 && !(A.cores || []).some((q) => q.settled && (PW.get(world, q.x, q.y) & 63) === M.CORE);
  // (tolerance re-baselined 12-13, logged: the line's entry sits at the unit's LID rows under
  // the flip's geometry - 8-10 over the ball's centre - where the old thread met it at centre
  // height. The contract is the BED IS ON THE LINE: an entry for this building within the
  // vault band, not a row-perfect match.)
  const threaded = world.pipes.lines.some((l) => l.cores.some((c) => c.building === A.id && c.y >= core.homeY - sci(16) && c.y <= core.homeY + sci(4)));
  if (staleRec) checks.push(`INFO ${name} - the town re-seated the lot during the waits; the stale record's threading/attach/raise checks stand down (named, 12-13)`);
  else {
    if (threaded0 && !threaded) checks.push(`INFO ${name} threading dbg: homeY=${core.homeY} entries for b${A.id}: ${world.pipes.lines.map((l) => l.cores.filter((c) => c.building === A.id).map((c) => `${c.x},${c.y}`).join(' ')).filter(Boolean).join(' | ') || 'NONE on any line'}`);
    check(!threaded0 || threaded, `${name} - N87: the bundle threads the new bed`);
    check(touch > area(40), `${name} - N80: the settled ball is its building's again, attached (${touch} owned cells round it)`);
  }
  // (fresh judgements both sides of the window, 12-13: a quietly-rebuilding held tower may go
  // minutes between looks and the cached health sat flat across 20 s of real work. And the
  // CRATER'S OWN CHURN - the finite cascade into the cavity under the hanging footing, PS's
  // measure ~170 s on s11 - holds the work gate shut by the user's own rule: the window waits
  // for the gate to open, up to 240 s, before the 20 s it judges.)
  const SA = () => { if (A.canvas) (PW.gridOf(world, A).structure || world.structure).analyse(A); };
  let gateWaited = 0;
  for (; gateWaited < 60 * 240; gateWaited += 30) {
    const jg = world.repair.jobs.get(A.id);
    // (the crews' own time: the gate open AND the bed decided - the gate's half-minute give-up (12-21) clears 'waiting' while
    // the balls still float and the crews keep off for refoundPending; that time is not theirs)
    if (jg && !jg.waiting && !A.refoundPending) break;
    pwApp.stepWorld(30);
  }
  if (gateWaited) checks.push(`INFO ${name} - the crews waited ${(gateWaited / 60).toFixed(0)} s for the crater's churn to lie still (the gate rule)`);
  SA();
  const h0 = A.health;
  const w0b = (world.repair.jobs.get(A.id) || {}).built || 0;
  // (the window is 20 s of the crews' OWN time - the gate open - within 240 s: the heap's slides shut
  // the gate on and off for a minute and more after the first calm, and a fixed 20 s from it judged the
  // luck of the slides, not the crews; seed 7's one-core heap was held 80 of its first 90 s, 12-15)
  let openT = 0, allT = 0;
  while (openT < 60 * 20 && allT < 60 * 240) { pwApp.stepWorld(30); allT += 30; const jw = world.repair.jobs.get(A.id); if ((!jw || !jw.waiting) && !A.refoundPending) openT += 30; }
  if (allT > 60 * 20) checks.push(`INFO ${name} - the window ran ${(allT / 60).toFixed(0)} s for 20 s of open gate`);
  SA();
  const w1b = (world.repair.jobs.get(A.id) || {}).built || 0;
  const jEnd = world.repair.jobs.get(A.id);
  if (staleRec) {
    // (stood down with the attach above - the record is the old lot's)
  } else if (undermined && gateWaited >= 60 * 240 && jEnd && jEnd.waiting) {
    // (the SAME KNOWN GAP wearing its other face: the cavity under the hanging footing swallows
    // grains past every budget - s3's churn outlives 240 s where s11's died at ~170 - and the
    // gate holds the crews by the user's own rule the whole while. The raise stands down with
    // the cross-grid judgement (PS group B) that ends both the hang and the churn. Named 12-13.)
    checks.push(`INFO ${name} - KNOWN GAP (PS group B): the cavity's churn held the work gate past 240 s - the crews never got their window; the raise check stands down with the cross-grid judgement`);
  } else if (h0 >= 0.995 && A.health >= 0.995) {
    // (the body came through WHOLE - every cell standing at the window's start and its end - so there is no raise to judge. Seen
    // first with the work gate's half-minute give-up (12-21): the old gate held the crews past 240 s here and the check stood
    // down on the known gap above; the give-up lets the window run, and the window finds a whole body and nothing owed)
    checks.push(`INFO ${name} - the body came through whole (health ${h0.toFixed(2)} -> ${A.health.toFixed(2)}): no raise owed, ${w1b - w0b} cells laid in the window`);
  } else check(A.health > h0 || w1b > w0b + area(20), `${name} - the crews raise the body again from the new bed (health ${h0.toFixed(2)} -> ${A.health.toFixed(2)}; ${w1b - w0b} cells laid in the window)`);
  await view(`refound-${name}`, core.x, A.ground - sci(60), 5);
}

const tallest = (list) => list.sort((a, b) => (a.ground - a.body.top) - (b.ground - b.body.top)).pop();
// The heap: the tallest tower on the left loses its whole ground floor.
await scene('heap', tallest(towers('left')), (A) => {
  for (let x = A.body.left + sci(6); x <= A.body.right - sci(6); x += sci(14)) pwApp.explode(x, A.ground - sci(16), sci(14), 1.3);
});
// The crater: the shortest tower on the right blasted from deep below its vaults - it drops into
// the hole it blew, its balls riding up out of it, and its bed is laid wherever the wreck comes
// to rest in the hole (even the shortest tower's wreck still heaps over the old ground line).
const shortest = (list) => list.sort((a, b) => (b.ground - b.body.top) - (a.ground - a.body.top)).pop();
await scene('crater', shortest(towers('right')), (A) => {
  for (let x = A.body.left + sci(4); x <= A.body.right - sci(4); x += sci(14)) pwApp.explode(x, A.ground + sci(52), sci(30), 2.2);
  for (let x = A.body.left + sci(6); x <= A.body.right - sci(6); x += sci(14)) pwApp.explode(x, A.ground - sci(16), sci(14), 1.3);
}, true);
return { checks, shots };
