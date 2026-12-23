'use strict';
// THE WAY CREW (W1 of the passages plan, approved 12-22: board/NO-WINNER-PASSAGES-PLAN-ps-wgm.md). The ways across the world are
// made once, when it is generated - the graded way over each side range, the lakes held to wading depth - and nothing kept them
// open once the war began: by minute 20 the armies stood bunched at a scar, a pit or a lake for 25 minutes and more (PS's trace;
// WGM's passage audit: every way open at the start on s7, s3 and s11). A neutral crew now keeps them as they were when the match
// began, at a crew's pace - no instant fixes (the user's no-fakes rule) - and only where no battle is on at the spot (men of both
// sides within reach): it keeps the way for both sides, as N104's roads are anyone's. Two jobs, a pass every EVERY s:
//
//  1. THE GRADE over each side range and its feet: a step steeper than the way was at the start (the generator's walkable slope,
//     GRADE, or the start's own where that was steeper - a base's bench, a plate's edge) is laid back - loose material from the
//     high column dropped onto the low one, a cell at a time, as a heap slumps. A blast scar (s11's 17 rows in 8 columns) is laid
//     down; a pit (s7's at the west foot, 80-100 rows) caves in from its walls until its sides are walkable. Made things -
//     buildings, plates, roads, pipes, owned cells, bedrock - are never moved, nor the ground under a standing building; water
//     columns are the lake keeper's.
//  2. THE LAKES as they were at the start (generated to the user's wading cap, 5.5 rows; PS's planner wades to 6): water standing
//     over the lake's level drains off once a real share of it stands high; junk lying where the start had water (rubble, debris,
//     a wreck) is hauled out, the water closing over it; a hole under the start's bed silts up - the designed sinkholes (the
//     user's 12-06: pits a wading man must jump) were the start's bed and stay. By minute 20 s3's lake had 10-11-row holes and
//     pits 30 rows down, s11's a bed of rubble with the water 2 rows up, and both armies stood at the two ends of a broken bridge.
//
// (W1's third job, the road bores and the maze, is pw-road-tunnels' road crew - clearKeep.)
//
//   PW.wayCrew.step(world, dt)    called by pw-app after the road tunnels
//   PW.wayCrew.ways(world)        the kept ways: { kind: 'range' | 'lake', x0, x1, ... }
//   world.wayCrew                 { clock, at, stats: { graded, drained, hauled, silted, held } }
//
// PW.WAY_CREW (on by default): off, nothing is kept - the world as before.
(function () {
  const PW = window.PW;
  if (PW.WAY_CREW === undefined) PW.WAY_CREW = true;
  const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));
  const EVERY = 1;              // s between passes
  const RATE = 40;              // cells a second, each way (the road crew clears 120 a second of loose stuff; this one moves it)
  const GRADE = Math.tan((43 - 5) * Math.PI / 180);   // the generator's walkable slope on mountains (LAND_SLOPE 43 less its margin 5)
  const HIGH_SHARE = 0.25;      // a lake drains once this share of its columns has water over its level
  const SKIP_FOR = 20;          // s a step the crew could not move is passed over
  const DRAIN_X = 3;            // the outflow over a lake's rim runs at this many times the crew's pace, on its own count
  const STANDOFF = 60;          // s of battle at a lake column before its bed silts back regardless (see keepLake)
  let M = null, MOVE = null, JUNK = null;
  const init = () => {
    if (M) return;
    M = PW.M;
    MOVE = new Uint8Array(64);   // what the grade keeper may move
    // (and the war's wrecks and ruin lying on a slope: s11's range 6,356 west flank on 483f09a, steps of 6-11 rows the crew left - their
    // top cells WRECK, not on this list; the lakes' hauling already takes them)
    for (const id of [M.RUBBLE, M.DEBRIS, M.LOOSE_SOIL, M.LOOSE_STONE, M.ASH, M.GRASS, M.TOPSOIL, M.SOIL, M.CLAY, M.GRAVEL, M.SAND, M.FILL, M.STONE, M.WRECK, M.RUIN])
      if (id !== undefined) MOVE[id] = 1;
    JUNK = new Uint8Array(64);   // what is hauled out of where the lake stood
    for (const id of [M.RUBBLE, M.DEBRIS, M.LOOSE_SOIL, M.LOOSE_STONE, M.ASH, M.WRECK, M.RUIN, M.GRAVEL, M.SOIL, M.TOPSOIL, M.STONE, M.FILL, M.SAND, M.CLAY, M.GRASS])
      if (id !== undefined) JUNK[id] = 1;
  };
  const idAt = (world, x, y) => PW.get(world, x, y) & 63;
  // (made: HOLLOW first - the plates' galleries and the sealed lanes, which looseFree does not look at; then a road's own bed (ROAD -
  // debris lying on it is not flagged so, and moves); then the owner - loose stuff lying in a line's or network's space is free to
  // the crew, PS's W3 PW.looseFree (a boolean; before W3 every owned cell is made))
  const made = (world, x, y) => {
    const f = PW.getFlags(world, x, y);
    if (f & (PW.FLAG.HOLLOW | PW.FLAG.ROAD)) return true;
    return PW.looseFree ? !PW.looseFree(world, x, y) : PW.getOwner(world, x, y) > 0;
  };

  // the kept ways, with the start's state taken at the crew's first pass
  function ways(world) {
    const lay = world.layout;
    if (!lay) return [];
    if (world.wayList && world.wayList.lay === lay) return world.wayList.list;
    const list = [], gt = world.groundTop;
    for (const m of lay.mountains || []) {
      if (m.centre) continue;
      const x0 = Math.max(10, Math.round(m.x - m.half - Li(160))), x1 = Math.min(world.width - 11, Math.round(m.x + m.half + Li(160)));
      list.push({ kind: 'range', x: Math.round(m.x), x0, x1, line0: Int32Array.from(gt.subarray(x0, x1 + 1)), skip: new Map() });
    }
    for (const lake of lay.lakes || []) {
      if (lake.river || !Number.isFinite(lake.level) || !Number.isFinite(lake.left)) continue;
      const x0 = Math.round(lake.left), x1 = Math.round(lake.right), level = Math.round(lake.level);
      // (the start's bed: the first cell under the level that is not water, column by column)
      const bed0 = new Int32Array(x1 - x0 + 1);
      for (let x = x0; x <= x1; x += 1) { let y = level; while (y < world.height - 2 && idAt(world, x, y) === M.WATER) y += 1; bed0[x - x0] = y; }
      list.push({ kind: 'lake', x0, x1, level, bed0 });
    }
    world.wayList = { lay, list };
    return list;
  }
  // where the men of each side stand this pass, sorted: a battle at x is men of both within reach
  function sidesAt(world) {
    const at = { left: [], right: [] };
    for (const key of ['troops', 'tanks', 'mechs']) for (const u of world[key] || []) if (!u.dead && at[u.side]) at[u.side].push(u.x);
    at.left.sort((a, b) => a - b); at.right.sort((a, b) => a - b);
    return at;
  }
  const near = (xs, a, b) => { let lo = 0, hi = xs.length; while (lo < hi) { const m = (lo + hi) >> 1; if (xs[m] < a) lo = m + 1; else hi = m; } return lo < xs.length && xs[lo] <= b; };
  const battle = (at, a, b) => { const r = Li(160); return near(at.left, a - r, b + r) && near(at.right, a - r, b + r); };
  // (a standing building over or beside a column: the ground under it is its own. A PLATE is no such building - its own cells are made
  // ground, never moved - and a building ON a plate stands on the plate, not on the land beside it: for those only their own columns
  // count. s11 on 483f09a: a 37-row slot at plate #114's west edge (15,356-15,362), military #113 on the plate, was never filled - the crew
  // kept off the land Li(16) round both. fill: the column to be FILLED - only a standing building's own columns refuse it, backfill
  // beside a wall being no harm)
  function standingNear(world, x, fill) {
    for (const b of world.buildings || []) {
      if (!b || !b.body || b.ruined || b.dismantled || b.plate) continue;
      const m = fill || b.onPlate ? 0 : Li(16);
      if (x >= b.body.left - m && x <= b.body.right + m) return true;
    }
    return false;
  }
  const calm = (world, x0, y0, x1, y1) => !PW.workGate || PW.workGate(world, { x0, y0, x1, y1 }).open;

  // ---- 1. the grade ----------------------------------------------------------------------------------------------------------
  // the steepest step over the way, as (high column, low column, excess) - a window of Li(8) columns, its rise against what it
  // may be: the generator's grade, or the start's own rise there if that was steeper
  function steepest(world, way, clock) {
    const gt = world.groundTop, w = Li(8), base = Math.ceil(w * GRADE) + 1;
    let best = null;
    for (let x = way.x0; x + w <= way.x1; x += 1) {
      const a = gt[x], b = gt[x + w];
      const rise = Math.abs(b - a);
      if (rise <= base) continue;
      const allow = Math.max(base, Math.abs(way.line0[x + w - way.x0] - way.line0[x - way.x0]) + 1);
      if (rise <= allow) continue;
      const hi = a < b ? x : x + w;
      const until = way.skip.get(hi);
      if (until !== undefined && until > clock) continue;
      const ex = rise - allow;
      if (!best || ex > best.ex) best = { hi, lo: a < b ? x + w : x, ex };
    }
    return best;
  }
  // one cell from the high side onto the low side: the top cell of the highest column behind the edge, laid on the lowest column
  // below it - false when that may not move
  function slump(world, s) {
    const gt = world.groundTop, dir = Math.sign(s.lo - s.hi), w = Li(8);
    let from = -1, to = -1;
    for (let k = 0; k <= w; k += 1) { const x = s.hi - dir * k; if (from < 0 || gt[x] < gt[from]) from = x; }   // (the crest behind the edge)
    for (let x = s.lo; x !== s.hi; x -= dir) if (to < 0 || gt[x] > gt[to]) to = x;                                // (the foot below it)
    if (from < 0 || to < 0 || gt[to] - gt[from] < 2) return false;
    const fy = gt[from], ty = gt[to] - 1;
    const id = idAt(world, from, fy);
    if (!MOVE[id] || made(world, from, fy) || made(world, from, fy + 1) || standingNear(world, from) || standingNear(world, to, true)) return false;
    // (never onto made ground - a street, a plate, a road: the fill would bury it - nor onto water)
    if (idAt(world, to, gt[to]) === M.WATER || idAt(world, to, ty) !== M.AIR || made(world, to, ty) || made(world, to, gt[to]) || idAt(world, to, gt[to]) === M.ASPHALT) return false;
    const lay = id === M.GRASS || id === M.TOPSOIL ? M.SOIL : id;   // (turf torn up lands as soil)
    PW.set(world, from, fy, M.AIR); PW.setLayer(world, 'deco', from, fy, 0); PW.setLayer(world, 'paint', from, fy, 0);
    PW.set(world, to, ty, lay); PW.setLayer(world, 'deco', to, ty, 0);
    return true;
  }
  function keepGrade(world, way, budget, st, at, clock) {
    let n = 0;
    for (let k = 0; k < budget; k += 1) {
      const s = steepest(world, way, clock);
      if (!s) break;
      const a = Math.min(s.hi, s.lo) - Li(4), b = Math.max(s.hi, s.lo) + Li(4);
      if (battle(at, a, b)) { way.skip.set(s.hi, clock + SKIP_FOR); st.held += 1; continue; }
      if (!calm(world, a, Math.min(world.groundTop[s.hi], world.groundTop[s.lo]) - Li(8), b, Math.max(world.groundTop[s.hi], world.groundTop[s.lo]))) { way.skip.set(s.hi, clock + 5); st.held += 1; continue; }
      if (!slump(world, s)) { way.skip.set(s.hi, clock + SKIP_FOR); continue; }
      n += 1;
    }
    st.graded += n;
    return n;
  }

  // ---- 2. the lakes ----------------------------------------------------------------------------------------------------------
  function keepLake(world, way, budget, st, at, clock) {
    const held = way.held || (way.held = new Float64Array(way.x1 - way.x0 + 1).fill(-1));
    const lvl = way.level;
    let n = 0, dn = 0, high = 0;   // (dn: the outflow's own count - DRAIN_X times the crew's budget, beside it)
    for (let x = way.x0; x <= way.x1; x += 1) if (idAt(world, x, lvl - 1) === M.WATER) high += 1;
    const drain = high > (way.x1 - way.x0 + 1) * HIGH_SHARE;
    // (from a different column each pass: the budget goes round the lake, not always to its west shore)
    const len = way.x1 - way.x0 + 1, from = way.cursor || 0;
    let k = 0;
    for (; k < len && (n < budget || (drain && dn < budget * DRAIN_X)); k += 1) {
      const x = way.x0 + (from + k) % len, bed = way.bed0[x - way.x0];
      if (bed <= lvl) continue;                    // (dry at the start: a shore)
      // (water standing over the level drains off, while a real share of the lake stands high - battle or not: it is the lake's outflow
      // over its rim, not the crew's work, and lowering the water over a man is no work over his head. s7's lake east of the massif
      // (11,337-12,030, level 912) stood 7 rows over its level at minute 20, 10-12 deep, both armies in it and the crew held)
      if (drain) for (let y = lvl - 1; y > lvl - Li(30) && dn < budget * DRAIN_X && idAt(world, x, y) === M.WATER; y -= 1) { PW.set(world, x, y, M.AIR); dn += 1; st.drained += 1; }
      // (a battle at the spot holds the crew - but a STANDOFF, both sides parked in the water past STANDOFF s, is a jam the war keeps
      // deepening while the crew waits for good: s7's lake east of the massif at minute 20, both armies standing in it, 10-12 rows of
      // water over the cratered bed. There the bed alone silts back from its floor, at half pace; nothing hauled over the men)
      if (battle(at, x, x)) {
        st.held += 1;
        if (held[x - way.x0] < 0) held[x - way.x0] = clock;
        if (n >= budget || clock - held[x - way.x0] < STANDOFF || (k & 1)) continue;
        let f = bed;
        while (f < world.height - 2 && f - bed < Li(80) && idAt(world, x, f) === M.WATER) f += 1;
        if (f > bed) { PW.set(world, x, f - 1, M.SAND); n += 1; st.silted += 1; st.standoff = (st.standoff || 0) + 1; }
        continue;
      }
      held[x - way.x0] = -1;
      // (junk lying where the start had water: hauled out, the water closing over it)
      for (let y = lvl; y < bed && n < budget; y += 1) {
        const id = idAt(world, x, y);
        if (id === M.WATER || !JUNK[id] || made(world, x, y)) continue;
        PW.set(world, x, y, M.WATER); PW.setLayer(world, 'deco', x, y, 0); n += 1; st.hauled += 1;
      }
      // (a hole under the start's bed silts up from its floor)
      if (n < budget) {
        let f = bed;
        while (f < world.height - 2 && f - bed < Li(80) && idAt(world, x, f) === M.WATER) f += 1;
        if (f > bed) { PW.set(world, x, f - 1, M.SAND); n += 1; st.silted += 1; }
      }
    }
    way.cursor = (from + k) % len;
    return n;
  }

  function step(world, dt) {
    if (PW.WAY_CREW === false || !world || !world.layout || !world.groundTop) return;
    init();
    const st = world.wayCrew || (world.wayCrew = { clock: 0, at: 0, stats: { graded: 0, drained: 0, hauled: 0, silted: 0, held: 0 } });
    st.clock += dt;
    const list = ways(world);   // (the start's state: taken at the first step)
    if (st.clock - st.at < EVERY) return;
    const span = st.clock - st.at;
    st.at = st.clock;
    const budget = Math.max(1, Math.round(RATE * span)), at = sidesAt(world);
    for (const way of list) {
      if (way.kind === 'range') keepGrade(world, way, budget, st.stats, at, st.clock);
      else keepLake(world, way, budget, st.stats, at, st.clock);
    }
  }
  PW.wayCrew = { step, ways, GRADE };
})();
