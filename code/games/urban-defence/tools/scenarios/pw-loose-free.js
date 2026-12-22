// LOOSE IS FREE (W3, board/NO-WINNER-PASSAGES-PLAN-ps-wgm.md, the user's approval 12-22; run with det=1): rubble lying in a road's
// bore - its network's space, owner 50000 on and tunnel-flagged - is no one's to the blade: a held tank at a plug of it dozes it, as it
// would on open ground; with PW.LOOSE_FREE off, as before, it moves none. A building's own cells stay its own. And a blast's piece
// carries off only its own building's owners and the cells it lifts out: a lane's owner it passes over stays.
const { world, layout } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const T = PW.tanks, DT = 1 / 60;
const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const run = (secs) => pwApp.stepWorld(Math.round(secs / DT));
const fill = (a, b, c, d, m) => { for (let y = b; y <= d; y += 1) for (let x = a; x <= c; x += 1) { PW.set(world, x, y, m, { quiet: true }); if (m === M.AIR) PW.setLayer(world, 'deco', x, y, 0); } };
const own = (a, b, c, d, id, tunnel) => { for (let y = b; y <= d; y += 1) for (let x = a; x <= c; x += 1) { PW.setOwner(world, x, y, id); if (tunnel) PW.setFlag(world, x, y, PW.FLAG.TUNNEL, true); } };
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
const hold = (t) => { T.drive(t, 0); t.game = { side: t.side, kind: 'tank', order: { type: 'hold' }, stuck: t.stopAt ? t.stopAt[2] : 'too steep', born: 0 }; };
const NET = 50002;
if (!PW.looseFree) check(false, 'PW.looseFree');
else {
  // (1) the reading itself
  const S = site(300);
  if (!S) check(false, 'a stretch of the wilds');
  else {
    const { x0, g } = S;
    fill(x0 + sci(20), g - sci(6), x0 + sci(30), g - 1, M.RUBBLE); own(x0 + sci(20), g - sci(6), x0 + sci(30), g - 1, NET, true);
    fill(x0 + sci(60), g - sci(6), x0 + sci(70), g - 1, M.RUBBLE); own(x0 + sci(60), g - sci(6), x0 + sci(70), g - 1, 7, false);
    const a = PW.looseFree(world, x0 + sci(25), g - 2), b = PW.looseFree(world, x0 + sci(65), g - 2), c = PW.looseFree(world, x0 + sci(100), g - 2);
    PW.LOOSE_FREE = false; const a0 = PW.looseFree(world, x0 + sci(25), g - 2); PW.LOOSE_FREE = true;
    check(a && !b && c && !a0, `rubble in a network's tunnel space is free (${a}; off: ${a0}); a building's own is not (${b}); no owner at all is (${c})`);
  }
  // (2) a held tank at a plug of rubble in the world's own labyrinth road - poured into its bore, the plug takes the bore's owner and
  // tunnel flag as rubble come down there does (s3's x 9,818-9,842, minute 30)
  const results = {};
  const lab = world.layout && world.layout.labyrinth, rt = lab && lab.road && (world.roadTunnels || []).find((q) => q.id === lab.road.id);
  if (!rt) check(false, 'the labyrinth road');
  else {
    const solid = (x, y) => { const id = PW.get(world, x, y) & PW.ID_MASK; return PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]; };
    const CLEAR = PW.roadTunnels.CLEAR, floorAt = (x) => rt.floorAt(Math.round(x)) + 1;   // (the first row under the road's way)
    const roofAt = (x, f) => f - CLEAR;
    // (the first clear stretch of the bore in from its west portal: open over its floor 120 back and 60 on)
    let px = null;
    for (let x = Math.round(rt.a + sci(200)); x < rt.b - sci(200) && px === null; x += sci(10)) {
      let bad = 0;
      for (let xx = x - sci(120); xx <= x + sci(60); xx += 3) if (solid(xx, floorAt(xx) - 4) || solid(xx, floorAt(xx) - sci(30)) || !solid(xx, floorAt(xx))) bad += 1;
      const open = bad <= 6;   // (a few odd columns - a lump on the bed, a lamp - of the 60 looked at)
      if (open && PW.roadWay(world, x - sci(60), floorAt(x - sci(60)) - 2) && PW.getOwner(world, x, floorAt(x) - 4) >= 50000) px = x;
    }
    if (px === null) { const s = []; for (let x = rt.a; x <= rt.b; x += Math.round((rt.b - rt.a) / 12)) s.push(`${x}: floor ${floorAt(x)} ${solid(x, floorAt(x)) ? 'S' : 'open'}, -4 ${solid(x, floorAt(x) - 4) ? 'S' : 'open'} own ${PW.getOwner(world, x, floorAt(x) - 4)}, -30 ${solid(x, floorAt(x) - sci(30)) ? 'S' : 'open'}`); check(false, `a clear stretch of the labyrinth road's bore (${rt.a}-${rt.b}, y ${rt.ya}/${rt.yb}): ${s.join(' | ')}`); }
    else {
      const f = floorAt(px), owner = PW.getOwner(world, px, f - 4), saved = [];
      for (const on of [true, false]) {
        PW.LOOSE_FREE = on;
        // (the plug: across the bore from its floor to its roof, 40 wide - only where it is open, so its cells keep the bore's owner)
        for (let x = px; x < px + sci(40); x += 1) { const r = roofAt(x, floorAt(x)); for (let y = r; y < floorAt(x); y += 1) if (!solid(x, y)) { saved.push([x, y]); PW.set(world, x, y, M.RUBBLE, { quiet: true }); } }
        const t = T.create(world, { style: 'modern', x: px - Math.round((T.DOZE_CLEAR || 36) / 2) - sci(8), y: f, facing: 1 });
        run(1);
        const why = T.ahead(world, t, 1);
        if (why) hold(t);
        const d0 = (t.dozed || 0) + (t.slumped || 0);
        run(20);
        results[on] = { why, worked: (t.dozed || 0) + (t.slumped || 0) - d0 };
        if (on) await view('loose-free-road', px, f - sci(30), 6);
        world.tanks.length = 0;
        // (the bore as it was, for the other run: every cell over the floor across the stretch back to air)
        for (let x = px - sci(80); x < px + sci(200); x += 1) { const fl = floorAt(x); for (let y = fl - CLEAR - sci(10); y < fl; y += 1) { const id = PW.get(world, x, y) & PW.ID_MASK; if (PW.mat.phase[id] === PW.PHASE.POWDER) PW.set(world, x, y, M.AIR, { quiet: true }); } }
        run(1);
      }
      PW.LOOSE_FREE = true;
      checks.push(`INFO the plug at x ${px}, the bore's floor ${f}, its owner ${owner}`);
      const r1 = results.true, r0 = results.false;
      check(r1.why === 'too steep' && r1.worked > 0, `a held tank at a plug of rubble in the labyrinth road works it ('${r1.why}'): ${r1.worked} cells moved in 20 s`);
      check(r0.worked === 0, `with PW.LOOSE_FREE off it moves none, as before ('${r0.why}'): ${r0.worked} cells`);
    }
  }
  // (3) a blast's piece: its own building's owners go, a lane's it passes over stays
  const P = site(200);
  if (!P || !world.fragments || !world.fragments.spawn) check(false, `a stretch of the wilds for a piece${world.fragments ? '' : ' (no world.fragments)'}`);
  else {
    const { x0, g } = P, B = 4321, LANE = 60001;
    const cells = [];
    for (let y = g - sci(20); y < g - sci(10); y += 1) for (let x = x0 + sci(40); x < x0 + sci(60); x += 1) {
      const heavy = x < x0 + sci(50);
      PW.set(world, x, y, heavy ? M.CONCRETE : M.AIR, { quiet: true });
      PW.setOwner(world, x, y, heavy ? B : (y < g - sci(15) ? LANE : B));
      if (!heavy) PW.setLayer(world, 'back', x, y, 0xff445566);
      cells.push(y * world.width + x);
    }
    const lx = x0 + sci(55), ly = g - sci(18), bx = x0 + sci(55), by = g - sci(12), hx = x0 + sci(45), hy = g - sci(15);
    world.fragments.spawn({ cells, owner: B, pivot: null, dir: 1, vx: 0, vy: 0, omega: 0, generation: 0 });
    const lane = PW.getOwner(world, lx, ly), mine = PW.getOwner(world, bx, by), gone = PW.getOwner(world, hx, hy);
    check(lane === LANE && mine === 0 && gone === 0, `a piece of building ${B} cut loose: a lane's owner it passed over stays (${lane}), its own building's back cell's goes (${mine}), a cell it lifted out has none (${gone})`);
  }
}
pwApp.setPaused(false);
return { checks, shots };
