// THE HULL'S LOAD (D1 - the user's 12-21, board/VEHICLE-DEBRIS-PLAN-ps.md; run with det=1): debris coming down on a tank is caught
// on its deck, not heaped round it; standing it keeps it; driving shakes it off its deck's ends - to the ground or up as dust, none
// lost but the dust; destroyed, all of it off at once. flags=HULL_LOAD:0: as before, through its hull.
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
// (a course: a stretch of the wilds made flat stone at g, cleared above - as pw-tank's)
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
const count = (x0, x1, y0, y1, ids) => { let n = 0; for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) if (ids.includes(PW.get(world, x, y) & 63)) n += 1; return n; };
const S = () => ({ caught: T.stats.loadCaught || 0, shed: T.stats.loadShed || 0, dust: T.stats.loadDust || 0 });
// (rain over a tank's hull: n particles of debris from sci(70) over it, and n2 grains of the sim's laid sci(40) over it, across its length)
const rain = (t, n, n2) => {
  const F = PW.PARTICLE, half = sci(16);
  for (let k = 0; k < n; k += 1) world.particles.spawn(t.x - half + (k * 7919 % (2 * half)), t.y - sci(70) - (k % 9), 0, 0, M.DEBRIS | (k & 3) << 6, 0, F.LAND | F.LOOSE, 8);
  for (let k = 0; k < n2; k += 1) { const x = Math.round(t.x - half + (k * 104729 % (2 * half))), y = Math.round(t.y - sci(40) - Math.floor(k / (2 * half))); if ((PW.get(world, x, y) & 63) === M.AIR) PW.set(world, x, y, M.DEBRIS | (k & 3) << 6); }
};
if (!T || !world.particles) check(false, 'PW.tanks and the particles');
else {
  const D = site(900);
  if (!D) check(false, 'a stretch of the wilds');
  else {
    const { x0, g } = D, half = sci(20);
    // 1. Rain on a standing tank: caught on its deck, not heaped round it - and with the flag off, as before, through it
    const heapBy = (t) => count(Math.round(t.x) - half, Math.round(t.x) + half, g - sci(40), g - 1, [M.DEBRIS]);
    const t = T.create(world, { style: 'modern', x: x0 + sci(200), y: g, facing: 1 });
    run(1);
    const s0 = S(), h0 = heapBy(t);
    rain(t, 80, 40);
    run(5);
    const s1 = S(), h1 = heapBy(t), held = t.load ? t.load.n : 0;
    await view('hull-load-rain', t.x, t.y - sci(30), 7);
    check(s1.caught - s0.caught >= 70 && held >= 40, `debris raining on a standing tank is caught on its deck: ${s1.caught - s0.caught} of 120 grains caught, ${held} lying on it`);
    check(h1 - h0 <= 50, `and not heaped round it: ${h1 - h0} cells of debris more on the ground under and beside its hull (${half} cells either side of it)`);
    // (the same rain on a tank with the flag off - as before 12-21: through its hull, heaped round it)
    const was = PW.HULL_LOAD;
    PW.HULL_LOAD = false;
    const t2 = T.create(world, { style: 'modern', x: x0 + sci(700), y: g, facing: 1 });
    run(1);
    const h2a = heapBy(t2);
    rain(t2, 80, 40);
    run(5);
    const h2b = heapBy(t2);
    PW.HULL_LOAD = was;
    check(h2b - h2a > h1 - h0, `(flags=HULL_LOAD:0, as before: ${h2b - h2a} cells heaped round the hull)`);
    world.tanks.splice(world.tanks.indexOf(t2), 1);
    // 2. Standing, it keeps its load; the heap at rest on its deck
    const n0 = t.load ? t.load.n : 0;
    run(3);
    const n1 = t.load ? t.load.n : 0;
    check(n1 >= n0 - 3, `standing still it keeps its load: ${n0} grains -> ${n1} after 3 s`);
    // 3. Driving shakes it off - over its deck's ends, thrown with its speed, to the ground or up as dust; none lost but the dust
    const s2 = S();
    T.drive(t, 1);
    let shot = false, k = 0;
    for (; k < 24 && t.x < x0 + sci(620); k += 1) { run(0.25); if (!shot && t.load && t.load.n < n1 * 0.8) { shot = true; await view('hull-load-shedding', t.x, t.y - sci(30), 7); } }
    T.drive(t, 0);
    run(2);
    const s3 = S(), n2 = t.load ? t.load.n : 0;
    check(n2 <= n1 * 0.75 && s3.shed - s2.shed + s3.dust - s2.dust >= n1 - n2 - 1, `driving shakes it off, off its tail the more: ${n1} grains -> ${n2} after ${(k / 4).toFixed(1)} s on the move, ${s3.shed - s2.shed} thrown off to the ground, ${s3.dust - s2.dust} up as dust`);
    check(s3.caught - s0.caught === (t.load ? t.load.n : 0) + (s3.shed - s0.shed) + (s3.dust - s0.dust), `every grain caught is on its deck, thrown off or gone as dust (${s3.caught - s0.caught} = ${t.load ? t.load.n : 0} + ${s3.shed - s0.shed} + ${s3.dust - s0.dust})`);
    // 4. Destroyed: what it carried comes off at once
    rain(t, 60, 0);
    run(4);
    const n3 = t.load ? t.load.n : 0, s4 = S();
    T.dropLoad(world, t);
    const s5 = S();
    check(n3 > 0 && (t.load ? t.load.n : 0) === 0 && (s5.shed - s4.shed) + (s5.dust - s4.dust) === n3, `destroyed, its load comes off at once: ${n3} grains, ${s5.shed - s4.shed} thrown, ${s5.dust - s4.dust} as dust`);
    world.tanks.length = 0;
  }
}
pwApp.setPaused(false);
return { checks, shots };
