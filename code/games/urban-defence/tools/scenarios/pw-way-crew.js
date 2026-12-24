// THE WAY CREW (W1 of the passages plan, approved 12-22): the neutral crew keeps the ways as the match began - the grade over each
// side range, the lakes at their start's depth - at a crew's pace, and not where a battle is on. On the game page, the war held
// (both computers held, the armies stood down: the ground is judged, not the war - as pw-passes does):
//   1. a blast SCAR cut in a side range's flank (17 rows in 8 columns, s11's) is laid back to the grade - the time measured;
//   2. a PIT dug at a range's foot (60 rows, s7's kind) caves to walkable sides: a man's plan crosses it - the time measured;
//   3. a LAKE given junk on its bed, a hole under it and water standing over its level is put back as it was at the start - its
//      designed sinkholes kept;
//   4. nothing is mended with men of both sides at the spot - and it is once they go;
//   5. PW.WAY_CREW = false: nothing is mended;
//   6. a debris plug in a road's bore, debris moving nearby in the same sweep: the road crew clears it, its calm read range by
//      range (PW.ROAD_CREW_LOCAL); the flag off, the whole sweep shut, it stays;
//   7. a standoff in a lake - men of both sides over a hole in its bed: held the first 60 s, then the bed silts back at half pace;
//   8. an overfilled lake with men of both sides in it: the excess drains all the same (the outflow, not crew work).
// --page=pixel-world.html --params=mode=game&start=watch&det=1&seed=N
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const M = PW.M, L = world.layout || {}, W = world.width;
const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));
if (!PW.wayCrew) return { checks: ['FAIL PW.wayCrew is in'] };
pwApp.stepWorld(120);
// (the war held: both sides' controllers held, their clocks parked, every match unit stood down)
const match = pwApp.match && pwApp.match();
if (match) { for (const s of Object.values(match.sides)) s.controller = 'held'; match.autoClock = 1e9; match.ruleClock = 1e9; }
const standDown = () => { for (const key of ['troops', 'tanks', 'mechs']) for (const u of world[key] || []) if (u.game && !u.dead) { u.dead = true; u.hp = 0; } };
standDown();
const ways = PW.wayCrew.ways(world);
const ranges = ways.filter((w) => w.kind === 'range'), lakes = ways.filter((w) => w.kind === 'lake');
check(ranges.length >= 4 && lakes.length >= 1, `the kept ways: ${ranges.length} side ranges, ${lakes.length} lakes`);
const steps = (s) => { for (let t = 0; t < s; t += 1) { standDown(); pwApp.stepWorld(60); } };
const stillFree = (x0, x1) => !(world.buildings || []).some((b) => b && b.body && !b.ruined && b.body.right >= x0 - Li(40) && b.body.left <= x1 + Li(40));
const gt = () => world.groundTop;
const worst = (x0, x1) => { const w = Li(8), base = Math.ceil(w * PW.wayCrew.GRADE) + 1; let ex = 0; for (let x = x0; x + w <= x1; x += 1) ex = Math.max(ex, Math.abs(gt()[x + w] - gt()[x]) - base); return ex; };
// a spot on a range's flank, clear of buildings, its ground as made
const flankSpot = (r, from) => {
  for (let x = from; x < r.x1 - Li(60); x += Li(20)) if (stillFree(x - Li(40), x + Li(40)) && worst(x - Li(20), x + Li(40)) <= 0 && Math.abs(gt()[x + Li(20)] - gt()[x]) > Li(6)) return x;
  return -1;
};
// 1. a scar
let r1 = ranges[0], sx = -1;
for (const r of ranges) { sx = flankSpot(r, r.x0 + Li(200)); if (sx >= 0) { r1 = r; break; } }
if (sx < 0) check(false, '1. a clear spot on a side range\'s flank');
else {
  const cut = (x0, rows, cols) => { for (let x = x0; x < x0 + cols; x += 1) { const top = gt()[x]; for (let y = top; y < top + rows; y += 1) if (!PW.getOwner(world, x, y)) PW.set(world, x, y, M.AIR); } };
  cut(sx, Li(34), Li(8));   // (17 rows at the game scale, 8 columns: s11's scar)
  const ex0 = worst(sx - Li(20), sx + Li(30));
  let t = 0; while (t < 120 && worst(sx - Li(20), sx + Li(30)) > 0) { steps(1); t += 1; }
  const ex1 = worst(sx - Li(20), sx + Li(30));
  check(ex0 > 0 && ex1 <= 0, `1. a scar cut at x ${sx} on range ${r1.x} (${ex0} rows over the grade) is laid back to it in ${t} s (left ${ex1} over)`);
}
// 2. a pit at a range's foot
const r2 = ranges[ranges.length - 1];
let px = -1;
for (const x of [r2.x0 + Li(40), r2.x1 - Li(140), r2.x0 + Li(80)]) if (stillFree(x - Li(30), x + Li(80))) { px = x; break; }
if (px < 0) check(false, '2. a clear spot at a range\'s foot');
else {
  const PW_ = Li(50), PD = Li(120);
  for (let x = px; x < px + PW_; x += 1) { const top = gt()[x]; for (let y = top; y < top + PD; y += 1) if (!PW.getOwner(world, x, y)) PW.set(world, x, y, M.AIR); }
  const walk = (fx, tx) => {
    let x = fx + 0.5, y = gt()[fx] - 1;
    for (let h = 0; h < 6; h += 1) {
      const u = PW.troops.create(world, { x, y, side: 'left', style: 'modern', facing: Math.sign(tx - x) });
      const plan = PW.troops.goTo(world, u, tx, gt()[tx] - 1);
      u.dead = true; const i = world.troops.indexOf(u); if (i >= 0) world.troops.splice(i, 1);
      if (plan && plan.reached) return true;
      const end = plan && plan.legs && plan.legs.length ? plan.legs[plan.legs.length - 1] : null;
      if (!end || Math.abs(tx - end.x) >= Math.abs(tx - x) - 4) return false;
      x = end.x + 0.5; y = end.y;
    }
    return false;
  };
  const a = px - Li(80), b = px + PW_ + Li(80);
  const before = walk(a, b) && walk(b, a);
  let t = 0, open = false;
  while (t < 300 && !open) { steps(10); t += 10; open = worst(px - Li(60), px + PW_ + Li(60)) <= 0 || (walk(a, b) && walk(b, a)); }
  check(!before && open, `2. a pit ${PD} rows deep, ${PW_} wide at x ${px} (a man crosses it at once: ${before}) is walkable both ways in ${t} s`);
}
// 3. a lake
const lk = lakes.slice().sort((p, q) => (q.x1 - q.x0) - (p.x1 - p.x0))[0];
if (!lk) check(false, '3. a lake');
else {
  const mid = Math.round((lk.x0 + lk.x1) / 2), bedAt = (x) => lk.bed0[x - lk.x0], deep = (x) => { let y = lk.level; while ((PW.get(world, x, y) & 63) === M.WATER) y += 1; return y; };
  const holes = ((L.lakes || []).find((q) => Math.round(q.left) === lk.x0) || {}).sinkholes || [];
  const inHole = (x) => holes.some((h) => x >= h.x0 - 2 && x <= h.x1 + 2);
  let jx = mid - Li(60); while (inHole(jx) || inHole(jx + Li(20))) jx += Li(10);
  let hx = mid + Li(40); while (inHole(hx) || inHole(hx + Li(10))) hx += Li(10);
  // (junk: rubble filling the water over 20 columns; a hole 12 rows under the bed over 10; water 2 rows over the level on 40%)
  for (let x = jx; x < jx + Li(20); x += 1) for (let y = lk.level; y < bedAt(x); y += 1) PW.set(world, x, y, M.RUBBLE);
  for (let x = hx; x < hx + Li(10); x += 1) for (let y = bedAt(x); y < bedAt(x) + Li(24); y += 1) PW.set(world, x, y, M.WATER);
  const n = Math.round((lk.x1 - lk.x0) * 0.4);
  for (let x = lk.x0 + 2; x < lk.x0 + 2 + n; x += 1) if (bedAt(x) > lk.level) for (let y = lk.level - 2; y < lk.level; y += 1) PW.set(world, x, y, M.WATER);
  const sink0 = holes.map((h) => deep(Math.round((h.x0 + h.x1) / 2)));
  const junk = () => { let c = 0; for (let x = jx; x < jx + Li(20); x += 1) for (let y = lk.level; y < bedAt(x); y += 1) if ((PW.get(world, x, y) & 63) === M.RUBBLE) c += 1; return c; };
  const hole = () => { let c = 0; for (let x = hx; x < hx + Li(10); x += 1) c = Math.max(c, deep(x) - bedAt(x)); return c; };
  const high = () => { let c = 0; for (let x = lk.x0; x <= lk.x1; x += 1) if ((PW.get(world, x, lk.level - 1) & 63) === M.WATER) c += 1; return c; };
  const j0 = junk(), h0 = hole(), w0 = high();
  let t = 0; while (t < 300 && (junk() > 0 || hole() > 0 || high() > (lk.x1 - lk.x0) * 0.25)) { steps(5); t += 5; }
  const sink1 = holes.map((h) => deep(Math.round((h.x0 + h.x1) / 2)));
  check(j0 > 0 && junk() === 0 && h0 > 0 && hole() === 0 && w0 > 0 && high() <= (lk.x1 - lk.x0) * 0.25,
    `3. the lake ${lk.x0}-${lk.x1} (level ${lk.level}) put back in ${t} s: junk ${j0} -> ${junk()} cells, a hole ${h0} -> ${hole()} rows under the bed, water over the level on ${w0} -> ${high()} columns`);
  check(sink0.every((d, i) => d === sink1[i]), `   its ${holes.length} designed sinkholes kept (${sink0.join('/')} -> ${sink1.join('/')})`);
}
// 4. a battle at the spot holds the crew
const r4 = ranges[1] || ranges[0];
const qx = flankSpot(r4, r4.x0 + Li(260));
if (qx < 0) check(false, '4. a clear spot for the battle test');
else {
  for (let x = qx; x < qx + Li(8); x += 1) { const top = gt()[x]; for (let y = top; y < top + Li(34); y += 1) if (!PW.getOwner(world, x, y)) PW.set(world, x, y, M.AIR); }
  const ex0 = worst(qx - Li(20), qx + Li(30));
  const men = ['left', 'right'].map((side) => PW.troops.create(world, { x: qx + (side === 'left' ? -Li(60) : Li(60)), y: gt()[qx + (side === 'left' ? -Li(60) : Li(60))] - 1, side, style: 'modern', facing: 1 }));
  for (let t = 0; t < 15; t += 1) { for (const u of men) { u.hp = Math.max(u.hp || 0, 1e6); u.order = { type: 'hold' }; } pwApp.stepWorld(60); }
  const ex1 = worst(qx - Li(20), qx + Li(30));
  for (const u of men) { u.dead = true; const i = world.troops.indexOf(u); if (i >= 0) world.troops.splice(i, 1); }
  let t = 0; while (t < 120 && worst(qx - Li(20), qx + Li(30)) > 0) { steps(1); t += 1; }
  check(ex0 > 0 && ex1 >= ex0 - 1 && worst(qx - Li(20), qx + Li(30)) <= 0, `4. a scar with men of both sides at it held 15 s (${ex0} -> ${ex1} rows over), mended ${t} s after they went`);
}
// 5. the flag off
PW.WAY_CREW = false;
const fx = flankSpot(ranges[2] || ranges[0], (ranges[2] || ranges[0]).x0 + Li(320));
if (fx >= 0) {
  for (let x = fx; x < fx + Li(8); x += 1) { const top = gt()[x]; for (let y = top; y < top + Li(34); y += 1) if (!PW.getOwner(world, x, y)) PW.set(world, x, y, M.AIR); }
  const e0 = worst(fx - Li(20), fx + Li(30)); steps(20); const e1 = worst(fx - Li(20), fx + Li(30));
  check(e0 > 0 && e1 >= e0 - 1, `5. PW.WAY_CREW off: a scar stays (${e0} -> ${e1} rows over in 20 s)`);
}
PW.WAY_CREW = true;
// 6. a road's bore: a plug of rubble in it, debris kept moving a little way off in the same sweep - the road crew clears it,
// its calm read range by range (PW.ROAD_CREW_LOCAL); the flag off, the one window shut by the stirring holds it
const road = (world.roadTunnels || []).find((t) => t.done && t.floorAt && t.b - t.a > Li(400));
if (!road) check(false, '6. a road tunnel to plug');
else {
  // (RUBBLE - solid by phase, it holds its shape: a debris plug slumps along the floor out of any box by itself)
  const plugAt = (cx) => { for (let x = cx; x < cx + Li(12); x += 1) for (let y = road.floorAt(x) - Li(16); y < road.floorAt(x); y += 1) PW.set(world, x, y, M.RUBBLE); };
  const plugged = (cx) => { let n = 0; for (let x = cx - Li(30); x < cx + Li(42); x += 1) for (let y = road.floorAt(x) - Li(20); y < road.floorAt(x); y += 1) if ((PW.get(world, x, y) & 63) === M.RUBBLE) n += 1; return n; };
  const stir = (cx) => () => { if (PW.debris && PW.debris.stampBox) for (const d of [-Li(100), Li(100)]) PW.debris.stampBox(world, cx + d, road.floorAt(cx) - Li(40), cx + d + Li(10), road.floorAt(cx)); };
  const run = (cx, s) => { const was = road.clearAt; for (let t = 0; t < s; t += 1) { standDown(); stir(cx)(); pwApp.stepWorld(60); } return was; };
  const c1 = Math.round(road.a + (road.b - road.a) * 0.4);
  plugAt(c1); const p0 = plugged(c1);
  let t = 0; while (t < 150 && plugged(c1) > 0) { run(c1, 5); t += 5; }
  const p1 = plugged(c1);
  PW.ROAD_CREW_LOCAL = false;
  const c2 = Math.round(road.a + (road.b - road.a) * 0.6);
  plugAt(c2); const q0 = plugged(c2);
  run(c2, 120);
  const q1 = plugged(c2);
  PW.ROAD_CREW_LOCAL = undefined;
  // 6b. a HULL standing still on a plug: it kept the one gate over the whole window (its blade dozing the rubble, pw-tank-ramp), and a
  // hull STUCK on that very rubble held the crew off for ever (s11's bore at 10,698, the proof round 12-23) - after STUCK_S (20 s) still,
  // it holds nothing; the plug goes from under it
  const c3 = Math.round(road.a + (road.b - road.a) * 0.5);
  plugAt(c3); const s0 = plugged(c3);
  const hull = PW.tanks && PW.tanks.create ? PW.tanks.create(world, { style: 'modern', side: 'left', x: c3 + Li(6), facing: 1 }) : null;
  let s1 = -1, ts = 0, u0 = -1, u1 = -1, c4 = -1;
  if (hull) {
    hull.y = road.floorAt(c3 + Li(6)) - Li(16);
    const pin = () => { hull.hp = Math.max(hull.hp || 0, 1e6); hull.dead = false; hull.x = c3 + Li(6); hull.vx = 0; if (hull.game) hull.game.order = { type: 'hold' }; else hull.order = { type: 'hold' }; hull.target = null; };
    // (debris stirred either side as in 6: the one gate over the whole window is shut while the hull counts; once it counts as stuck the
    // calm is read range by range again and the plug goes)
    while (ts < 150 && plugged(c3) > 0) { for (let k = 0; k < 5; k += 1) { standDown(); pin(); stir(c3)(); pwApp.stepWorld(60); } ts += 5; }
    s1 = plugged(c3);
    // (the flag off: the same hull, the same stir - the plug stays)
    PW.ROAD_CREW_STUCK = false;
    c4 = c3 + Li(60);
    plugAt(c4); u0 = plugged(c4); hull.x = c4 + Li(6); hull.y = road.floorAt(c4 + Li(6)) - Li(16);
    const pin4 = () => { hull.hp = Math.max(hull.hp || 0, 1e6); hull.dead = false; hull.x = c4 + Li(6); hull.vx = 0; if (hull.game) hull.game.order = { type: 'hold' }; else hull.order = { type: 'hold' }; hull.target = null; };
    for (let k = 0; k < 60; k += 1) { standDown(); pin4(); stir(c4)(); pwApp.stepWorld(60); }
    u1 = plugged(c4);
    PW.ROAD_CREW_STUCK = undefined;
    hull.dead = true; const i = (world.tanks || []).indexOf(hull); if (i >= 0) world.tanks.splice(i, 1);
  }
  check(!!hull && s0 > 0 && s1 === 0 && ts >= 20 && u0 > 0 && u1 >= u0 * 0.9, `6b. a hull standing still on a plug of ${s0} rubble cells at x ${c3}, debris stirred either side: cleared from under the hull after the ${Number.isFinite(PW.ROAD_CREW_STUCK_S) ? PW.ROAD_CREW_STUCK_S : 20}-s timeout (${s1} left after ${ts} s); the flag off, at x ${c4} after 60 s ${u0} -> ${u1} left`);
  check(p0 > 0 && p1 === 0 && q0 > 0 && q1 >= q0 * 0.9, `6. a plug of ${p0} rubble cells in road #${road.id}'s bore at x ${c1}, debris moving ${Li(100)} either side: cleared in ${t} s; the flag off, at x ${c2} after 120 s ${q0} -> ${q1} left`);
}
// 7. a standoff in a lake: men of both sides standing over a hole in its bed - held for the first STANDOFF (60) s, then the bed
// silts back regardless at half pace (nothing drained or hauled over them)
const lk7 = lakes.slice().sort((p, q) => (q.x1 - q.x0) - (p.x1 - p.x0))[0];
if (lk7) {
  const holes7 = ((L.lakes || []).find((q) => Math.round(q.left) === lk7.x0) || {}).sinkholes || [];
  let hx = Math.round(lk7.x0 + (lk7.x1 - lk7.x0) * 0.25);
  while (holes7.some((h) => hx >= h.x0 - Li(30) && hx <= h.x1 + Li(30))) hx += Li(10);
  const bedAt = (x) => lk7.bed0[x - lk7.x0], deep = (x) => { let y = lk7.level; while ((PW.get(world, x, y) & 63) === M.WATER) y += 1; return y; };
  for (let x = hx; x < hx + Li(10); x += 1) for (let y = bedAt(x); y < bedAt(x) + Li(16); y += 1) PW.set(world, x, y, M.WATER);
  const hole = () => { let c = 0; for (let x = hx; x < hx + Li(10); x += 1) c = Math.max(c, deep(x) - bedAt(x)); return c; };
  const men = ['left', 'right'].map((side, i) => PW.troops.create(world, { x: hx + (i ? Li(14) : -Li(4)), y: lk7.level - 1, side, style: 'modern', facing: 1 }));
  const hold = (s) => { for (let t = 0; t < s; t += 1) { for (const u of men) { u.hp = Math.max(u.hp || 0, 1e6); u.dead = false; u.order = { type: 'hold' }; } pwApp.stepWorld(60); } };
  const h0 = hole(); hold(40); const h1 = hole(); hold(80); const h2 = hole();
  for (const u of men) { u.dead = true; const i = world.troops.indexOf(u); if (i >= 0) world.troops.splice(i, 1); }
  // (the sand of the bed slumps into a fresh hole a little by itself - powder: the crew's silting is what comes after the 60 s)
  check(h0 > 0 && h1 >= h0 - 3 && h2 <= h1 - 3, `7. a standoff over a hole in the lake bed at x ${hx}: held the first 40 s (${h0} -> ${h1} rows under the bed), silting by 120 s (${h2})`);
}
// 8. an overfilled lake with a battle in it: water 3 rows over the level across half of it, men of both sides standing in it - the
// excess drains all the same (the lake's outflow over its rim, not the crew's work over the men)
const lk8 = lakes.slice().sort((p, q) => (q.x1 - q.x0) - (p.x1 - p.x0))[0];
if (lk8) {
  const span = Math.round((lk8.x1 - lk8.x0) * 0.5), a8 = lk8.x0 + Math.round((lk8.x1 - lk8.x0) * 0.25);
  for (let x = a8; x < a8 + span; x += 1) if (lk8.bed0[x - lk8.x0] > lk8.level) for (let y = lk8.level - 3; y < lk8.level; y += 1) PW.set(world, x, y, M.WATER);
  const high8 = () => { let c = 0; for (let x = lk8.x0; x <= lk8.x1; x += 1) if ((PW.get(world, x, lk8.level - 1) & 63) === M.WATER) c += 1; return c; };
  const mx = a8 + (span >> 1);
  const men8 = ['left', 'right'].map((side, i) => PW.troops.create(world, { x: mx + (i ? Li(10) : -Li(10)), y: lk8.level - 4, side, style: 'modern', facing: 1 }));
  const w0 = high8();
  for (let t = 0; t < 60; t += 1) { for (const u of men8) { u.hp = Math.max(u.hp || 0, 1e6); u.dead = false; u.order = { type: 'hold' }; } pwApp.stepWorld(60); }
  const w1 = high8();
  for (const u of men8) { u.dead = true; const i = world.troops.indexOf(u); if (i >= 0) world.troops.splice(i, 1); }
  check(w0 > 0 && w1 <= (lk8.x1 - lk8.x0) * 0.25, `8. an overfilled lake with men of both sides in it drains all the same: water over its level on ${w0} -> ${w1} columns in 60 s`);
}
// 8b. ONE row over the level along the lake's east end, 15% of its columns - under the quarter the outflow once asked for before it
// drained anything: s7's lake east of the massif stood so from minute 20 to 45 with the left army in it (6 rows of water, over the
// 5.5-row wading cap). It drains now (05dad359); the old quarter set back (PW.LAKE_OUTFLOW_SHARE = 0.25), it stays
const lk9 = lakes.slice().sort((p, q) => (q.x1 - q.x0) - (p.x1 - p.x0))[0];
if (lk9) {
  const n9 = Math.round((lk9.x1 - lk9.x0) * 0.15), a9 = lk9.x1 - n9;
  const raise = () => { for (let x = a9; x <= lk9.x1; x += 1) if (lk9.bed0[x - lk9.x0] > lk9.level) PW.set(world, x, lk9.level - 1, M.WATER); };
  const high9 = () => { let c = 0; for (let x = lk9.x0; x <= lk9.x1; x += 1) if ((PW.get(world, x, lk9.level - 1) & 63) === M.WATER) c += 1; return c; };
  raise(); const v0 = high9();
  let t9 = 0; while (t9 < 150 && high9() > Math.ceil(v0 * 0.1)) { steps(1); t9 += 1; }
  const v1 = high9();
  PW.LAKE_OUTFLOW_SHARE = 0.25;
  raise(); const u0 = high9(); steps(30); const u1 = high9();
  PW.LAKE_OUTFLOW_SHARE = undefined;
  // (a few columns slosh back over the level as the lake settles - s3 keeps 10 of 108 high by the shelf; within 12% is drained)
  check(v0 > 0 && v1 <= Math.ceil(v0 * 0.12) && u0 > 0 && u1 >= u0 * 0.8, `8b. one row over the level along the east end of lake ${lk9.x0}-${lk9.x1} (${v0} columns, 15%): drained in ${t9} s (${v1} left); the old quarter share set back, ${u0} -> ${u1} columns still high after 30 s`);
}
// 12. a RUINED record's cells on a range way are a ruin's, cleared like rubble (12-23: s11's x4225 crossing stopped at a ruined settlement at the
// range's foot the crew left alone as made ground).
const r12 = ranges[3] || ranges[0];
// (a spot with bare air over the ground round it: s11's flank at 14,595 carries a cover line - cover rock three rows over the grass, a
// work the crew fills nothing through, rightly)
const bare = (c) => { for (let x = c - Li(12); x <= c + Li(20); x += 1) for (let y = gt()[x] - 3; y < gt()[x]; y += 1) if ((PW.get(world, x, y) & 63) !== M.AIR) return false; return true; };
let rx = -1;
for (let from = r12.x0 + Li(200); from < r12.x1 - Li(120) && rx < 0; from += Li(40)) { const c = flankSpot(r12, from); if (c >= 0 && bare(c)) rx = c; }
// (a stub record, dead from the start - a live record's ruined flag is the game's to set back; taken out again after)
if (rx < 0) check(false, '12. a flank spot for a ruin');
else {
  world.buildings = world.buildings || [];
  const rb = { id: world.buildings.length + 1, type: 'ruin-stub', kind: 'ruin-stub', ruined: true, plate: false, dismantled: false, takenUp: false, body: { left: rx, right: rx + Li(8) - 1, top: gt()[rx] - Li(16), bottom: gt()[rx] - 1 }, ground: gt()[rx], cores: [], placed: true };
  world.buildings.push(rb);
  const g0 = []; for (let x = rx; x < rx + Li(8); x += 1) g0.push(gt()[x]);
  for (let x = rx; x < rx + Li(8); x += 1) { const top = gt()[x]; for (let y = top - Li(16); y < top; y += 1) { PW.set(world, x, y, M.SLAB); PW.setOwner(world, x, y, rb.id); } PW.refreshGroundTop && PW.refreshGroundTop(world, x); }
  // (measured as the crew measures: a window's rise against the grade, or the start's own rise there plus one where that was steeper -
  // the suite's worst() knows only the grade, and a flank at the start's own steepness reads 'over' to it for ever)
  const over = (x0, x1) => { const w = Li(8), base = Math.ceil(w * PW.wayCrew.GRADE) + 1; let e = 0; for (let x = x0; x + w <= x1; x += 1) { const allow = Math.max(base, Math.abs(r12.line0[x + w - r12.x0] - r12.line0[x - r12.x0]) + 1); e = Math.max(e, Math.abs(gt()[x + w] - gt()[x]) - allow); } return e; };
  const e0 = over(rx - Li(20), rx + Li(30));
  let t = 0; while (t < 200 && over(rx - Li(20), rx + Li(30)) > 0) { steps(1); t += 1; }
  const e1 = over(rx - Li(20), rx + Li(30));
  let owned = 0; for (let x = rx; x < rx + Li(8); x += 1) for (let y = gt()[x] - Li(20); y < gt()[x] + Li(4); y += 1) if (PW.getOwner(world, x, y) === rb.id) owned += 1;
  rb.dismantled = true; rb.takenUp = true;   // (retired, not nulled - a null record breaks pw-structure's step, 12-24)
  // (the grade is the measure - the crew grades a ruin down to the way's line, it does not erase it: what lies within the grade stays)
  check(e0 > 0 && e1 <= 0 && owned < Li(8) * Li(16), `12. a ruin's slab (owner-tagged, ${Li(8)} x ${Li(16)} cells) on the flank at x ${rx} graded back as rubble in ${t} s (${e0} -> ${e1} rows over the crew's grade; ${Li(8) * Li(16) - owned} of its cells taken, ${owned} left within it)`);
}
// 13. RULE 1 (12-24, PW.RANGE_JUNK): junk on a STANDING plate's deck on a range flank is the crew's - the rubble goes, the deck stays
// (a stub plate record with a FOUNDATION deck laid on the flank; s7's x4366, a heap on standing plate #86 at the range's foot)
{
  const r13 = ranges[1] || ranges[0];
  let px = -1; for (let from = r13.x0 + Li(120); from < r13.x1 - Li(120) && px < 0; from += Li(40)) { const c = flankSpot(r13, from); if (c >= 0 && bare(c)) px = c; }
  if (px < 0) check(false, '13. a bare flank spot for a plate deck');
  else {
    world.buildings = world.buildings || [];
    const deckTop = Math.min(...[...Array(Li(20)).keys()].map((k) => gt()[px + k])) - 1;
    const pl = { id: world.buildings.length + 1, type: 'plate-stub', kind: 'plate-stub', plate: true, ruined: false, dismantled: false, takenUp: false, body: { left: px, right: px + Li(20) - 1, top: deckTop - 2, bottom: deckTop + 20 }, placed: true, cores: [] };
    world.buildings.push(pl);
    for (let x = px; x < px + Li(20); x += 1) { for (let y = deckTop - 2; y < gt()[x] + 2; y += 1) { PW.set(world, x, y, M.FOUNDATION); PW.setOwner(world, x, y, pl.id); } PW.refreshGroundTop && PW.refreshGroundTop(world, x); }
    const hx = px + Li(6); let laid = 0;
    for (let x = hx; x < hx + Li(8); x += 1) for (let y = deckTop - 2 - Li(16); y < deckTop - 2; y += 1) { PW.set(world, x, y, M.RUBBLE); laid += 1; }
    for (let x = hx; x < hx + Li(8); x += 1) PW.refreshGroundTop && PW.refreshGroundTop(world, x);
    const rub = () => { let n = 0; for (let x = px - Li(10); x < px + Li(30); x += 1) for (let y = deckTop - 2 - Li(24); y < deckTop - 2; y += 1) if ((PW.get(world, x, y) & 63) === M.RUBBLE) n += 1; return n; };
    const deck = () => { let n = 0; for (let x = px; x < px + Li(20); x += 1) for (let y = deckTop - 2; y < deckTop + 20; y += 1) if (PW.getOwner(world, x, y) === pl.id && (PW.get(world, x, y) & 63) === M.FOUNDATION) n += 1; return n; };
    const d0 = deck(), r0 = rub();
    let t = 0; while (t < 120 && rub() > laid * 0.1) { steps(1); t += 1; }
    const r1 = rub(), d1 = deck();
    pl.dismantled = true; pl.takenUp = true;   // (retired, not nulled - a null record breaks pw-structure's step)
    check(r0 > 0 && r1 <= laid * 0.1 && d1 === d0, `13. rubble (${laid} cells) on standing plate-stub #${pl.id}'s deck on the flank at x ${hx}: ${r0} -> ${r1} cells in ${t} s, the deck's ${d0} foundation cells untouched (${d1})`);
  }
}
// 14. RULE 2 (12-24, PW.FACE_FEET): a face at a RANGE's foot, outside any town, gets its ladderway from the feet pass (a bedrock-lined
// two-column shaft, asphalt-floored, at the range's foot; s11's x14965 - plate #118's edge at the range's east foot)
{
  const r14 = ranges[2] || ranges[0];
  const fx14 = r14.x0 + Li(30), top14 = gt()[fx14], depth14 = Li(24);
  for (let x = fx14 - 1; x <= fx14; x += 1) { for (let y = top14 - Li(8); y < top14 + depth14; y += 1) if (y >= 0) PW.set(world, x, y, M.AIR); PW.set(world, x, top14 + depth14, M.ASPHALT); PW.refreshGroundTop && PW.refreshGroundTop(world, x); }
  for (let y = top14 - Li(8); y <= top14 + depth14; y += 1) { if (y >= 0) { PW.set(world, fx14 - 2, y, M.BEDROCK); PW.set(world, fx14 + 1, y, M.BEDROCK); } }
  PW.refreshGroundTop && PW.refreshGroundTop(world, fx14 - 2); PW.refreshGroundTop && PW.refreshGroundTop(world, fx14 + 1);
  let t14 = 0; const rungs14 = () => { let n = 0; for (let y = top14; y < top14 + depth14; y += 1) if ((PW.getFlags(world, fx14, y) | PW.getFlags(world, fx14 - 1, y)) & PW.FLAG.LADDER) n += 1; return n; };
  while (t14 < 20 && rungs14() < depth14 * 0.6) { steps(1); t14 += 1; }
  check(rungs14() >= depth14 * 0.6, `14. a ${depth14}-row shaft cut at the range's foot (x ${fx14}, outside any town): ${rungs14()} rungs laid by the feet pass within ${t14} s`);
}
// 15. RULE 4 (12-24, PW.HULL_STEPS): a kept rise taller than the hull's climb (17 rows at k2) is graded down even where the start's own
// line allowed it; the flag off, it stays (s3's basin rim, a 13-row ledge; the basin's 28-row descent)
{
  const r15 = ranges[3] || ranges[0];
  const mk = (from) => { let c = -1; for (let f = from; f < r15.x1 - Li(120) && c < 0; f += Li(40)) { const s = flankSpot(r15, f); if (s >= 0 && bare(s)) c = s; } return c; };
  const ledge = (cx, rows) => { for (let x = cx; x < cx + Li(12); x += 1) { const g = gt()[x]; for (let y = g - rows; y < g; y += 1) PW.set(world, x, y, M.SOIL); PW.refreshGroundTop && PW.refreshGroundTop(world, x); r15.line0[x - r15.x0] = gt()[x]; } for (let x = cx - Li(8); x < cx; x += 1) r15.line0[x - r15.x0] = gt()[x]; };
  const rise = (cx) => { const w = Li(8); let e = 0; for (let x = cx - Li(12); x + w <= cx + Li(20); x += 1) e = Math.max(e, Math.abs(gt()[x + w] - gt()[x])); return e; };
  const cx15 = mk(r15.x0 + Li(140));
  if (cx15 < 0) check(false, '15. a bare flank spot for a ledge');
  else {
    ledge(cx15, Li(48)); const e0 = rise(cx15);
    let t15 = 0; while (t15 < 150 && rise(cx15) > Li(34)) { steps(1); t15 += 1; }
    const e1 = rise(cx15);
    PW.HULL_STEPS = false;
    const cx15b = mk(cx15 + Li(100));
    let f0 = -1, f1 = -1;
    if (cx15b >= 0) { ledge(cx15b, Li(48)); f0 = rise(cx15b); steps(30); f1 = rise(cx15b); }
    PW.HULL_STEPS = undefined;
    check(e0 > Li(34) && e1 <= Li(34) && f0 > Li(34) && f1 >= f0 - 2, `15. a ${Li(48)}-row rise written into the way's own line at x ${cx15}: graded to ${e1} rows (over ${Li(8)} columns) in ${t15} s, from ${e0}; the flag off, at x ${cx15b} it stays (${f0} -> ${f1} in 30 s)`);
  }
}
info(`crew stats ${JSON.stringify(world.wayCrew && world.wayCrew.stats).replace(/"/g, '')}`);
return { checks };
