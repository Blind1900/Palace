// ITS TRACKS AT WORK (the user's 12-19, item 50; run with det=1): driving over a bed of packed rubble its
// tracks raise a DUST trail behind it (the world's dust cells, in the ground's colour), thick over loose
// rubble and thin over bare stone; their teeth tear cells off at the back and throw them back, packed
// rubble ground finer into debris - and none of it lost; its blade shoves a BERM on before it (the bow
// wave); a big gun's muzzle blast and a mech's dodge wash drive the air on.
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
// (the world stepped, as in a match: the dust drifts, loose stuff slumps - the tanks stepped with it)
const run = (secs) => pwApp.stepWorld(Math.round(secs / DT));
const count = (x0, x1, y0, y1, ids) => { let n = 0; for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) if (ids.includes(PW.get(world, x, y) & 63)) n += 1; return n; };
if (!T || !world.particles) check(false, 'PW.tanks and the particles');
else {
  // 1. Over a bed of packed rubble: its dust trail, what its teeth tear off and throw back, the rubble ground finer - none lost
  {
    const D = site(700);
    if (!D) check(false, 'a stretch of the wilds for the rubble bed');
    else {
      const { x0, g } = D, a = x0 + sci(200), b = x0 + sci(520), deep = sci(6);
      // (the bed laid over the stone: its top at the course's ground - rubble where the stone was)
      fill(a, g - deep, b, g - 1, M.RUBBLE);
      PW.rebuildGroundTop(world);
      const top = g - deep, box = [x0, x0 + sci(700), top - sci(80), g + 1];
      // (all of it: whatever the world makes of what lies there meanwhile - surface rubble settling to soil (44 cells in 10 s, s7) - every cell on
      // the course but air, dust and the course's stone)
      const mass = (x0, x1, y0, y1) => { let n = 0; for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) { const id = PW.get(world, x, y) & 63; if (id !== M.AIR && id !== M.DUST && id !== M.STONE) n += 1; } return n; };
      const before = mass(...box);
      const t = T.create(world, { style: 'modern', x: x0 + sci(110), y: top, facing: 1 });
      T.drive(t, 1);
      let shot1 = false;
      for (let s = 0; s < 8 * 4 && t.x < b - sci(60); s += 1) {
        run(0.25);
        if (!shot1 && t.x > a + sci(160)) { shot1 = true; await view('tank-dust-trail', t.x - sci(40), top - sci(20), 6); }
      }
      const dustCells = count(a, Math.round(t.x), top - sci(60), top, [M.DUST]);
      T.drive(t, 0);
      run(4);
      const after = mass(...box), fine = count(a, b, top - sci(40), g, [M.DEBRIS]);
      check((t.dusted || 0) > 20 / (K * K) && dustCells > 0, `over a bed of rubble its tracks raise a dust trail: ${t.dusted || 0} grains, ${dustCells} dust cells hanging behind it`);
      check((t.flung || 0) >= 3 && (t.ground || 0) >= 1 && fine >= (t.ground || 0) * 0.5,
        `their teeth tear off and throw back what they bite (${t.flung || 0} cells), rubble ground finer into debris (${t.ground || 0}; ${fine} cells of debris on the bed after)`);
      check(Math.abs(after - before) <= Math.max(2, before * 0.01), `none of it lost: ${before} cells of rubble and debris on the course before, ${after} after (rubble, debris and what the world settled of it)`);
      // 2. thick over loose rubble, thin over bare stone
      const t2 = T.create(world, { style: 'modern', x: b + sci(40), y: g, facing: 1 });
      T.drive(t2, 1);
      const sec0 = 0;
      run(1.5);
      const d0 = t.dusted, perRubble = (t.dusted || 0) / Math.max(0.01, (b - a - sci(160)) / T.VMAX);
      void sec0; void d0;
      const perStone = (t2.dusted || 0) / 1.5;
      check(perRubble > perStone * 2, `thick over rubble, thin over bare stone: ${perRubble.toFixed(0)} grains a second over the bed, ${perStone.toFixed(0)} over stone`);
      world.tanks.length = 0;
    }
  }
  // 3. Its blade shoves a berm on before it (the bow wave)
  {
    const D = site(700);
    if (!D) check(false, 'a stretch of the wilds for the heap');
    else {
      const { x0, g } = D, hx = x0 + sci(260);
      for (let x = hx - sci(40); x <= hx + sci(40); x += 1) for (let y = g - sci(20) + Math.round(Math.abs(x - hx) / 2); y < g; y += 1) PW.set(world, x, y, M.DEBRIS, { quiet: true });
      const t = T.create(world, { style: 'asian', x: x0 + sci(110), y: g, facing: 1 });
      const bow0 = T.stats.bow || 0;
      T.drive(t, 1);
      let mid = null;
      for (let s = 0; s < 20 * 4 && t.x < hx + sci(60); s += 1) {
        run(0.25);
        // (half way through the heap: what it has pushed lies in a berm just before its nose)
        if (!mid && t.x >= hx - sci(20)) {
          const nose = Math.round(t.x + sci(58));
          mid = { near: count(nose, nose + sci(40), g - sci(40), g - 1, [M.DEBRIS]), far: count(nose + sci(41), nose + sci(160), g - sci(40), g - 1, [M.DEBRIS]) };
          await view('tank-bow-wave', t.x + sci(40), g - sci(20), 6);
        }
      }
      const bow = (T.stats.bow || 0) - bow0;
      check(bow > 20 / (K * K) && !!mid && mid.near > mid.far, `its blade shoves a berm on before it: ${bow} cells into the bow wave; half way through the heap ${mid ? mid.near : '-'} cells of debris lie within 40 of its nose, ${mid ? mid.far : '-'} further on`);
      world.tanks.length = 0;
    }
  }
  // 4. A big gun's muzzle blast and a mech's dodge wash drive the air on
  {
    const D = site(400);
    if (!D || !world.air) check(false, `a stretch of the wilds and the air (${!!D}, ${!!world.air})`);
    else {
      const { x0, g } = D;
      const t = T.create(world, { style: 'modern', x: x0 + sci(120), y: g, facing: 1 });
      T.aimAt(t, x0 + sci(400), g - sci(10));
      for (let k = 0; k < 180 && !t.laid; k += 1) T.step(world, DT);
      const m = T.muzzle(t), px = Math.round(m.x + m.dx / Math.hypot(m.dx, m.dy) * sc(20)), py = Math.round(m.y + m.dy / Math.hypot(m.dx, m.dy) * sc(20));
      const w0 = world.air.wind(px, py)[0];
      t.reload = 0;
      const shot = T.fire(world, t);
      const w1 = world.air.wind(px, py)[0];
      check(!!shot && w1 - w0 > sc(10), `a tank's muzzle blast drives the air before it on the way it fired: ${w0.toFixed(1)} -> ${w1.toFixed(1)} cells/s ${sci(20)} cells off its muzzle`);
      world.tanks.length = 0;
      if (!PW.mechs || !PW.mechs.jetWash) check(false, 'PW.mechs.jetWash');
      else {
        const mx = x0 + sci(250), mech = PW.mechs.create(world, { x: mx, side: 'left', style: 'modern', facing: 1 });
        mech.vx = sc(60);
        const below = world.air.wind(mx, g - sci(4))[1], behind = world.air.wind(mx - sci(10), g - sci(10))[0];
        const dust0 = count(mx - sci(40), mx + sci(40), g - sci(30), g - 1, [M.DUST]);
        PW.mechs.jetWash(world, mech);
        world.particles.step(DT);
        const below1 = world.air.wind(mx, g - sci(4))[1], behind1 = world.air.wind(mx - sci(10), g - sci(10))[0];
        check(below1 - below > sc(10) || behind - behind1 > sc(10), `a mech's dodge washes the air under and behind it: down ${below.toFixed(1)} -> ${below1.toFixed(1)}, back ${behind.toFixed(1)} -> ${behind1.toFixed(1)} cells/s; ${(PW.mechs.stats.washed || 0)} washes (dust about it ${dust0})`);
        world.mechs = (world.mechs || []).filter((q) => q !== mech);
      }
    }
  }
}
pwApp.setPaused(false);
return { checks, shots };
