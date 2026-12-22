// THE BLADE AT A HOLD (the user's 12-21 live report and board/TANK-DROPS-PLAN-ps.md; run with det=1): a tank stopped at a drop off a
// heap of rubble into a blasted pit, or at a face of debris or wreck, and HELD there by its side (as pw-game's advance holds one, drive
// 0, g.stuck), works its blade: the lip let down into the pit as a ramp, the face dozed, wreck shoved too at half the pace - and
// the way open again, it goes on. Nothing but loose stuff no one owns moves; none of it lost.
const { world, layout } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const T = PW.tanks, DT = 1 / 60;
const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const fill = (a, b, c, d, m) => { for (let y = b; y <= d; y += 1) for (let x = a; x <= c; x += 1) { PW.set(world, x, y, m, { quiet: true }); if (m === M.AIR) PW.setLayer(world, 'deco', x, y, 0); } };
const used = [];
function site(len) {
  len = sci(len);
  for (const rough of K === 1 ? [sc(60)] : [sc(60), sc(160), sc(400)])
  for (const zone of layout.wilds) for (let x = Math.ceil(zone.x0) + sci(60); x + len < zone.x1 - sci(60); x += sci(40)) {
    if (used.some(([a, b]) => x < b + sci(60) && x + len > a - sci(60))) continue;
    if ((world.buildings || []).some((bd) => bd.body && x < bd.body.right + sci(60) && x + len > bd.body.left - sci(60))) continue;
    const tops = Array.from({ length: len + 1 }, (_, d) => world.groundTop[x + d]);
    const g = Math.min(...tops);
    if (Math.max(...tops) - g > rough) continue;
    used.push([x, x + len]);
    fill(x, g - sci(170), x + len, g - 1, M.AIR);
    for (let xx = x; xx <= x + len; xx += 1) for (let y = g; y <= tops[xx - x] + sci(3) || y <= g + sci(3); y += 1) { PW.set(world, xx, y, M.STONE, { quiet: true }); PW.setLayer(world, 'deco', xx, y, 0); }
    if (world.flora) { world.flora = world.flora.filter((r) => { const ax = r.anchorX ?? r.x; return ax < x - sci(3) || ax > x + len + sci(3); }); world.floraIndex = null; }
    return { x0: x, g };
  }
  return null;
}
const run = (secs) => pwApp.stepWorld(Math.round(secs / DT));
const mass = (x0, x1, y0, y1) => { let n = 0; for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) { const id = PW.get(world, x, y) & 63; if (id !== M.AIR && id !== M.DUST && id !== M.STONE) n += 1; } return n; };
// (held as pw-game's advance holds a tank stopped by ground no tank takes: no drive, g.stuck its reason)
const hold = (t) => { T.drive(t, 0); t.game = { side: t.side, kind: 'tank', order: { type: 'hold' }, stuck: t.stopAt ? t.stopAt[2] : 'drop', born: 0 }; };
const release = (t) => { t.game.stuck = null; t.game.order = { type: 'auto' }; };
if (!T) check(false, 'PW.tanks');
else {
  const cases = [
    { name: 'drop', label: 'a drop off a heap of rubble into a blasted pit', m: M.RUBBLE },
    { name: 'face', label: 'a face of packed rubble', m: M.RUBBLE },
    { name: 'wreck', label: 'a face of wreck', m: M.WRECK },
  ];
  for (const C of cases) {
    const D = site(700);
    if (!D) { check(false, `a stretch of the wilds for ${C.label}`); continue; }
    const { x0, g } = D, hgt = C.name === 'wreck' ? sci(40) : sci(50);
    if (C.name === 'drop') {
      // (a plateau of rubble hgt rows over the stone from x0 to x0+300, its east edge sheer down to the pit floor)
      fill(x0, g - hgt, x0 + sci(300), g - 1, C.m);
    } else {
      // (flat stone, and a face of it ahead: hgt rows, sci(80) wide)
      fill(x0 + sci(300), g - hgt, x0 + sci(380), g - 1, C.m);
    }
    PW.rebuildGroundTop(world);
    const box = [x0 - sci(60), x0 + sci(760), g - sci(200), g - 1], before = mass(...box);
    const start = C.name === 'drop' ? g - hgt : g;
    const t = T.create(world, { style: 'modern', x: x0 + sci(200), y: start, facing: 1 });
    T.drive(t, 1);
    let k = 0;
    for (; k < 40 && !(t.stopAt && t.blocked && Math.abs(t.v) < sc(1)); k += 1) run(0.25);
    const why = t.stopAt ? t.stopAt[2] : '-', x1 = t.x;
    checks.push(`INFO ${C.name}: after ${(k / 4).toFixed(1)} s at ${Math.round(t.x)},${Math.round(t.y)} blocked '${t.blocked}' v ${(t.v || 0).toFixed(1)} stop ${JSON.stringify(t.stopAt)}`);
    const stopped = why !== '-';
    if (stopped) hold(t);
    const dz0 = (t.dozed || 0) + (t.slumped || 0) + (t.plowed || 0);
    run(20);
    const worked = (t.dozed || 0) + (t.slumped || 0) + (t.plowed || 0) - dz0;
    if (stopped) release(t);
    T.drive(t, 1);
    for (let q = 0; q < 120 && t.x < x0 + sci(520); q += 1) run(0.25);
    T.drive(t, 0);
    run(4);
    const after = mass(...box);
    await view(`tank-ramp-${C.name}`, t.x, t.y - sci(30), 6);
    check(worked > 0 || (!stopped && C.name === 'wreck'), `${C.label}: ${stopped ? `stopped ('${why}' at ${Math.round(x1)}), held 20 s, its blade worked it all the same` : `not stopped - it rams or shoves through it as it goes (at ${Math.round(x1)} after ${(k / 4).toFixed(0)} s; on s11 its ram crushes it, nothing for the blade)`} - ${worked} cells moved`);
    check(t.x >= x0 + sci(400), `and once let go it goes on over it: from ${Math.round(x1)} to ${Math.round(t.x)} (past ${x0 + sci(400)})`);
    // (wreck its plow crushes as it goes - pw-fragments' throw, not the blade's - some of it to dust and the dust share off its deck:
    // 1172 -> 993 with flags=HULL_LOAD:0 on s7, 884 with it; told, not judged)
    if (C.name === 'wreck') checks.push(`INFO wreck crushed as it plowed through: ${before} cells before, ${after} after`);
    else check(Math.abs(after - before) <= Math.max(2, before * 0.01), `none of it lost: ${before} cells of ${C.name === 'wreck' ? 'wreck' : 'rubble'} before, ${after} after`);
    world.tanks.length = 0;
  }
  // (the retry, board/TANK-RAMP-RETRY-PLAN-ps.md: two tanks held nose to tail, each at its own face - the rear one's blade is still
  // while the front one stands within a hull's length on from it, and the front one gets through first. Each set down short of its
  // face and its stop read there, not driven at it: driving, its blade works as before and it may climb half up it first)
  const setAt = (x, g) => { const t = T.create(world, { style: 'modern', x, y: g, facing: 1 }); run(1); const why = T.ahead(world, t, 1); if (why === 'too steep') hold(t); return why; };
  const S = site(900);
  if (!S || !T.DOZE_TRIES) check(false, `a stretch of the wilds for two tanks nose to tail${T.DOZE_TRIES ? '' : ' (no PW.tanks.DOZE_TRIES)'}`);
  else {
    const { x0, g } = S, hgt = sci(50), half = Math.round(T.DOZE_CLEAR / 2);
    // (the front one's face; the rear one's just behind the front one's tail, the rear one short of it)
    const fx = x0 + sci(500), bx = fx - half - sci(6), ax = bx - sci(40);
    fill(fx + half, g - hgt, fx + half + sci(80), g - 1, M.RUBBLE);
    fill(ax, g - hgt, bx, g - 1, M.RUBBLE);
    PW.rebuildGroundTop(world);
    const fw0 = setAt(fx - sci(6), g), front = world.tanks[world.tanks.length - 1];
    const rw0 = setAt(ax - half - sci(6), g), rear = world.tanks[world.tanks.length - 1];
    checks.push(`INFO nose to tail: front at ${Math.round(front.x)} '${fw0}', rear at ${Math.round(rear.x)} '${rw0}' - ${Math.round(front.x - rear.x)} apart, a hull's length ${T.DOZE_CLEAR}`);
    const f0 = front.dozed || 0, r0 = rear.dozed || 0, b0 = T.stats.dozeBehind || 0;
    run(20);
    const fw = (front.dozed || 0) - f0, rw = (rear.dozed || 0) - r0, waits = (T.stats.dozeBehind || 0) - b0;
    const both = !!(front.game && front.game.stuck && rear.game && rear.game.stuck);
    check(both && rw === 0 && waits > 0, `held nose to tail 20 s${both ? '' : ' (NOT both held)'}: the rear one's blade still (${rw} cells dozed, ${waits} pushes held back for the one in front), the front one's working (${fw} cells)`);
    if (front.game) release(front); if (rear.game) release(rear);
    T.drive(front, 1); T.drive(rear, 1);
    const past = fx + half + sci(100);
    let fAt = -1, rAt = -1;
    for (let q = 0; q < 240 && (fAt < 0 || rAt < 0); q += 1) { run(0.25); if (fAt < 0 && front.x >= past) fAt = q; if (rAt < 0 && rear.x >= past) rAt = q; }
    T.drive(front, 0); T.drive(rear, 0);
    await view('tank-ramp-nose-to-tail', (front.x + rear.x) / 2, front.y - sci(30), 6);
    check(fAt >= 0 && (rAt < 0 || fAt <= rAt), `let go, the front one gets through first: past ${past} at ${fAt < 0 ? 'never' : (fAt / 4).toFixed(1) + ' s'}, the rear one ${rAt < 0 ? 'not in 60 s' : 'at ' + (rAt / 4).toFixed(1) + ' s'}`);
    world.tanks.length = 0;
  }
  // (and two tanks held face to face at one heap, more than a hull's length apart - the trace's jam, s3: each dozes the heap on at
  // the other, and what one shoves the other's face. DOZE_TRIES pushes each, then their blades still till RETRY_AFTER s are out)
  const U = site(700);
  if (!U || !T.DOZE_TRIES) check(false, 'a stretch of the wilds for two tanks face to face at one heap');
  else {
    const { x0, g } = U, half = Math.round(T.DOZE_CLEAR / 2), hx0 = x0 + sci(300), hx1 = hx0 + sci(120);
    fill(hx0, g - sci(50), hx1, g - 1, M.RUBBLE);
    PW.rebuildGroundTop(world);
    const a = T.create(world, { style: 'modern', x: hx0 - half - sci(6), y: g, facing: 1 });
    const b = T.create(world, { style: 'modern', x: hx1 + half + sci(6), y: g, facing: -1 });
    run(1);
    const wa = T.ahead(world, a, 1), wb = T.ahead(world, b, -1);
    if (wa === 'too steep') hold(a); if (wb === 'too steep') hold(b);
    const done = (t) => !!(t.dozeHold && t.dozeHold.wait > 0);
    let s = 0, most = 0;
    for (; s < 720 && !(done(a) && done(b)); s += 1) { run(0.25); for (const t of [a, b]) most = Math.max(most, t.dozeHold ? t.dozeHold.tries : 0); }
    const d0 = (a.dozed || 0) + (b.dozed || 0);
    run(10);
    const still = (a.dozed || 0) + (b.dozed || 0) - d0;
    // (the cap: never more than DOZE_TRIES pushes between waits, and still once stopped. Whether they reach it depends on the heap - on
    // s7 and s3 its slump keeps their blades near idle; on s11 both reach it in seconds - told, not judged)
    check(wa === 'too steep' && wb === 'too steep' && most <= T.DOZE_TRIES && (!(done(a) || done(b)) || still === 0),
      `two held face to face at one heap ('${wa}', '${wb}', ${Math.round(b.x - a.x)} apart): ${done(a) && done(b) ? `both stopped after ${T.DOZE_TRIES} pushes` : `stopped: ${done(a) ? 'one' : 'not the one'}, ${done(b) ? 'the other' : 'not the other'}`} in ${(s / 4).toFixed(1)} s (${a.dozed || 0} + ${b.dozed || 0} cells), then still - ${still} cells in the next 10 s`);
    run(T.RETRY_AFTER);
    checks.push(`INFO and ${T.RETRY_AFTER} s on they try again: ${(a.dozed || 0) + (b.dozed || 0) - d0} cells more`);
    await view('tank-ramp-face-to-face', (a.x + b.x) / 2, a.y - sci(40), 6);
    world.tanks.length = 0;
  }
  // (the blade/slump loop, board/TANK-RUBBLE-LOOP-PLAN-ps.md: a tank DRIVING at a sheer face of rubble - 25 rows, 40 deep - gets over it.
  // On s11 its blade and the face's slump had traded the same cells for a minute, no column gained)
  const V = site(700);
  if (!V || !T.LOOP_SECS) check(false, `a stretch of the wilds for a sheer face${T.LOOP_SECS ? '' : ' (no PW.tanks.LOOP_SECS)'}`);
  else {
    const { x0, g } = V, half = Math.round(T.DOZE_CLEAR / 2), fx = x0 + sci(300), fe = fx + sci(80);
    fill(fx, g - sci(50), fe, g - 1, M.RUBBLE);
    PW.rebuildGroundTop(world);
    const box = [x0 - sci(60), x0 + sci(660), g - sci(200), g - 1], before = mass(...box);
    const t = T.create(world, { style: 'modern', x: fx - half - sci(40), y: g, facing: 1 });
    run(1);
    T.drive(t, 1);
    let s = 0;
    for (; s < 120 && t.x < fe + sci(20); s += 1) run(0.25);
    T.drive(t, 0);
    run(4);
    const after = mass(...box);
    await view('tank-ramp-sheer-face', t.x, t.y - sci(30), 6);
    check(t.x >= fe + sci(20), `driving at a sheer face of rubble (25 rows, 40 deep): over it in ${t.x >= fe + sci(20) ? (s / 4).toFixed(1) + ' s' : 'not in 30 s - at ' + Math.round(t.x) + ', its end ' + fe} (${t.dozed || 0} cells dozed, ${t.slumped || 0} slumped)`);
    check(Math.abs(after - before) <= Math.max(2, before * 0.01), `none of it lost: ${before} cells of rubble before, ${after} after`);
    world.tanks.length = 0;
  }
  // (and DRIVING at a face no blade opens - rubble before a stone wall: it never works it on and on - in no 10 s from 20 s on do its blade
  // and the slump move more than LOOP_CELLS; where they would, the guard stops it RETRY_AFTER s, counted)
  const Wz = site(700);
  if (!Wz || !T.LOOP_SECS) check(false, 'a stretch of the wilds for a face no blade opens');
  else {
    const { x0, g } = Wz, half = Math.round(T.DOZE_CLEAR / 2), fx = x0 + sci(300);
    fill(fx, g - sci(100), fx + sci(60), g - 1, M.RUBBLE);
    fill(fx + sci(60), g - sci(160), fx + sci(260), g - 1, M.STONE);
    PW.rebuildGroundTop(world);
    const t = T.create(world, { style: 'modern', x: fx - half - sci(6), y: g, facing: 1 });
    run(1);
    const l0 = T.stats.bladeLoops || 0, cells = () => (t.dozed || 0) + (t.slumped || 0);
    T.drive(t, 1);
    run(20);
    let worst = 0;
    for (let k = 0; k < 4; k += 1) { const c0 = cells(); run(T.LOOP_SECS); worst = Math.max(worst, cells() - c0); }
    T.drive(t, 0);
    await view('tank-ramp-guard', t.x, t.y - sci(40), 6);
    check(worst <= T.LOOP_CELLS, `driving at a face no blade opens: at most ${worst} cells in any 10 s from 20 s to 60 s (the guard at ${T.LOOP_CELLS}; it stopped ${(T.stats.bladeLoops || 0) - l0} time(s), ${cells()} cells in all)`);
    world.tanks.length = 0;
  }
}
pwApp.setPaused(false);
return { checks, shots };
