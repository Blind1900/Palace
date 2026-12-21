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
}
pwApp.setPaused(false);
return { checks, shots };
