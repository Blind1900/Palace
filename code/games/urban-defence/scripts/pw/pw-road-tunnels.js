'use strict';
// Mountain road tunnels (N104, the user's). A road bored through a mountain from the flat ground at one
// foot to the flat ground at the other, tall enough for the whole army - a tank, a mech leaping, a man -
// its two portals opening onto the flats. A different thing from the miners' tunnels (the user's rule):
// those are for men on foot only; this is the vehicles' way through - its road the only tunnel floor
// marked a road (FLAG.ROAD) - and the miners' drifts cross it as they go. Anyone may drive it; the side
// that bored it keeps barricades in it that its own pass and an enemy must run over or blow apart (the
// passing, the ramming and the damage are PS's: world.barricades says where each stands and whose).
//
//   PW.roadTunnels.plan(world, m0, m1)            the way through the mountain [m0, m1]: its portals on the
//                                                 flats, a straight floor line between them, or null + why
//   PW.roadTunnels.build(world, plan, opts)       bored at once (opts.instant: the match's passes), or a
//                                                 box at a time from opts.from's portal as time passes
//   PW.roadTunnels.forMountain(world, x0, x1, o)  planned and built for the mountain [x0, x1] - once a side
//   PW.roadTunnels.step(world, dt)                the bores advance; the barricades are kept
// world.roadTunnels: [{ id, a, b, ya, yb, side, style, net, done, from, barricades, why }]
// world.barricades:  [{ id, tunnel, side, x0, x1, y0, y1 }] (cells the tunnel's network owns)
(function () {
  const PW = window.PW;
  const { M, ID_MASK } = PW;

  // (the user's 12-17 order 4c: the road's CROSS-SECTION and its dressing at the units' own size. Every
  // number here was today's k=1 and none was ever scaled: at the shipped k=2 the bore stood 96 rows for a
  // man of 13 and a tank of 29 - five storeys of tiled box at a hill's thin foot, its mouth's stone face
  // and parapet standing free in the air. The PLANNING distances - flats, search, lengths, cover - are
  // left as tuned.)
  const K = (PW.SCALE && PW.SCALE.k) || 1;
  const Li = (v) => Math.max(1, Math.round(v / K));
  const CLEAR = Li(96);        // open rows over the road: a tank 58, a mech 48 and its leap, a man 25 (at k=1)
  const GRADE = 0.45;          // the road's steepest grade (the hulls climb 0.58)
  const FLAT_RUN = 40;         // a portal opens where the land outside has run this far...
  const FLAT_GIVE = 3;         // ...within this many rows of level
  const SEARCH = 900;          // cells out from a flank the flats are looked for
  const MAX_LEN = 2600;        // portal to portal at the most
  const MAX_FILL = 200;        // rows of embankment under the road over a valley at the most
  const COVER = 12;            // rock over the crown below which the road runs in an open cut
  const DECK_UNDER = 6, PIER_EVERY = 24, PIER_W = 4;   // (step 2's deck: its depth under the road, the piers' pitch and width)
  const MOUNTAIN_COVER = 80;   // N144: rock over the crown somewhere along the way, or it is a hill
  const STEP = 16;             // the bore advances a box at a time
  const BORE_RATE = 24;        // cells a second a growing city's bore advances
  const PIPE_UNDER = 18;       // rows under the road the bundle is laid again (clear of the road's bed)
  const PORTAL_THICK = Li(10); // the headwall's thickness
  const BARRICADE_W = Li(70);      // a barricade across the road: jersey blocks and steel hedgehogs (five pieces, 14 apart -
                               // its span covers the last of them: at 64 the end block stood outside it, read as rock)
  const KEEP_EVERY = 5;        // s between looks at the barricades
  const QUIET = 20;            // s with no enemy near before a broken barricade is laid again
  const CONCRETE = [150, 148, 140], CONCRETE_DARK = [112, 110, 104], CONCRETE_LIT = [178, 176, 168];
  const STRIPE = [214, 164, 40], STRIPE_DARK = [40, 40, 44], STEEL = [92, 98, 106], STEEL_DARK = [58, 62, 68];
  const DIG_MARKS = PW.FLAG.TUNNEL | PW.FLAG.CARVED | PW.FLAG.RAW | PW.FLAG.OVERBREAK | PW.FLAG.DEVELOPED;
  let seq = 0, bseq = 0;

  const idAt = (world, x, y) => PW.get(world, x, y) & ID_MASK;
  const rgb = (c) => PW.abgr(c[0] | 0, c[1] | 0, c[2] | 0, 255);
  const works = (world, x, y) => { const o = PW.getOwner(world, x, y); return o > 0 && o < 50000; };
  // (the bundle's own cells - its casing, its lanes, the line's - are never dug nor banked over)
  const bundle = (world, x, y) => idAt(world, x, y) === M.PIPE || (PW.getFlags(world, x, y) & PW.FLAG.HOLLOW) !== 0 || PW.getOwner(world, x, y) >= 60000;
  const wet = (world, x) => idAt(world, x, world.groundTop[x]) === M.WATER;

  // ---- The way through ------------------------------------------------------------------------------
  // From a flank at x, outward (dir away from the mountain), the first stretch of flats: FLAT_RUN of dry
  // land within FLAT_GIVE of level, clear of a building's works where the portal stands. The portal is
  // its end nearest the mountain.
  // A town grown up to the mountain stops the search: the portal opens where the town ends - the road
  // runs on into its street - not out past it among its buildings.
  // (a site counts by its body: its blueprint is not cells yet, and a foot read through a half-raised
  // tower's bare columns put the b portal inside its body - the bundle climbed over the road to the
  // core standing at the mouth, ?scale=1 seed 3)
  const builtAt = (world, p) => {
    for (let y = world.groundTop[p] - CLEAR; y < world.groundTop[p] + 4; y += 4) if (works(world, p, y)) return true;
    return (world.buildings || []).some((b) => b && b.body && !b.dismantled && !b.ruined && p >= b.body.left && p <= b.body.right);
  };
  function footOf(world, x, dir, flatRun = FLAT_RUN, flatGive = FLAT_GIVE) {
    // (a town grown up onto the mountain's own foot: the portal opens short of its first building, a
    // dozen cells clear - found at the search's first step, the old rule gave back the foot itself,
    // inside the building, and the bore came out through a half-raised tower's floor, ?scale=1 seed 3)
    if (builtAt(world, Math.round(x))) {
      let p = Math.round(x);
      for (let k = 0; k < SEARCH && builtAt(world, p); k += 1) p -= dir;
      return builtAt(world, p) ? null : p - dir * 12;
    }
    for (let k = 0; k < SEARCH; k += 2) {
      const p = Math.round(x + dir * k);
      if (p < 8 || p > world.width - 9) return null;
      if (builtAt(world, p)) return Math.round(x + dir * Math.max(0, k - 12));
      let lo = Infinity, hi = -Infinity, ok = true;
      for (let j = 0; j <= flatRun && ok; j += 2) {
        const q = p + dir * j, g = world.groundTop[q];
        if (wet(world, q)) ok = false;
        lo = Math.min(lo, g); hi = Math.max(hi, g);
      }
      if (!ok || hi - lo > flatGive) continue;
      return p;
    }
    return null;
  }
  function plan(world, m0, m1, opts = {}) {
    // (the labyrinth's gen-time road asks with a looser flat - the wilds hold no graded forty
    // anywhere near a valley wall's foot; the portal's own apron machinery grades the approach
    // either way, so the strict run is a nicety for the towns' streets, not a safety)
    const a = footOf(world, Math.round(m0), -1, opts.flatRun, opts.flatGive), b = footOf(world, Math.round(m1), 1, opts.flatRun, opts.flatGive);
    if (a === null || b === null) return { why: 'no flat ground at a foot' };
    // (the labyrinth's road may run the centre massif's whole length - s7's measures 2828 portal
    // to portal, the towns' bores keep the old cap)
    if (b - a > (opts.maxLen || MAX_LEN)) return { why: `too long (${b - a})` };
    const ya = world.groundTop[a], yb = world.groundTop[b];
    if (Math.abs(yb - ya) > (b - a) * GRADE) return { why: 'too steep between the feet' };
    const floorAt = (x) => Math.round(ya + (yb - ya) * (x - a) / (b - a));
    // N144 (the user's screenshot): a road is bored through a mountain, not a hill - a range whose
    // rock stands no more than the bore's own height over the line is crossed over the top (a hill
    // bored through was all cut and void, a base sitting over the hole)
    let deepest = -Infinity;
    for (let x = a; x <= b; x += 4) deepest = Math.max(deepest, floorAt(x) - CLEAR - world.groundTop[x]);
    if (deepest < MOUNTAIN_COVER && !PW.NO_HILL_PASS) return { why: 'a hill, not a mountain: the road goes over it' };
    for (let x = a; x <= b; x += 2) {
      const f = floorAt(x), g = world.groundTop[x];
      if (g - f > MAX_FILL) return { why: 'a chasm under the line' };
      for (let y = f - CLEAR; y <= f; y += 3) if (idAt(world, x, y) === M.WATER) return { why: 'water over the line' };
    }
    return { a, b, ya, yb, floorAt };
  }

  // ---- Building it ----------------------------------------------------------------------------------
  function build(world, p, opts = {}) {
    if (!p || p.a === undefined || !PW.tunnels) return null;
    const side = opts.side || 'neutral', style = opts.style || 'modern';
    const net = PW.tunnels.createNetwork(world, { side, style, use: 'road', x: p.a, y: p.ya });
    const from = opts.from === 'b' ? 'b' : 'a';
    const t = { id: ++seq, a: p.a, b: p.b, ya: p.ya, yb: p.yb, side, style, net: net.id, from, done: false,
      at: from === 'a' ? p.a : p.b, barricades: [], portals: [], by: opts.by || null, span: null,
      // (a side's own tunnel is barricaded; the match's neutral passes are no one's)
      barricaded: opts.barricades !== false && side !== 'neutral' && !opts.plain };
    // (the user's 12-17 order 4i: only the CENTRE mountain carries highway tunnels; a side mountain's
    // way through is a PLAIN cut at the land's level - the bore and its bed for the hulls, no highway
    // dressing: no tiled walls, lights and fans, no dressed portal, no barricades, no paving)
    t.plain = !!opts.plain;
    t.floorAt = p.floorAt;
    t.instant = !!opts.instant;   // (the world's own passes, bored at once as it is made - see dig's tunnel rule)
    // (the BORE is the road's one main covered stretch - its longest run with rock over the crown; a
    // hillock out on the approach is cut open, never bored as a stub of tunnel of its own: with the road
    // at the units' size a tree-topped bump in s7's flat covered the crown, took the west portal and stood
    // as a box of tiled bore with square ends in the open, the user's 'cut-off end', 12-17 4a)
    t.main = mainSpan(world, p);
    // (the walls' art reads its rows from the road under each column - pw-tunnels' typeBack 'road')
    t.span = { x0: p.a, x1: p.b, top: Math.min(p.ya, p.yb) - CLEAR, floor: Math.max(p.ya, p.yb), kind: 'road', type: t.plain ? 'plain' : 'road', floorAt: p.floorAt };   // (a plain cut: the drift's own look - typeBack's default)
    (world.roadTunnels || (world.roadTunnels = [])).push(t);
    // (the bundle goes through with the road: laid again under its bed, portal to portal, before a
    // cell is dug - a bore cut through it where it climbed the flank)
    // (THE TUNNEL RULE, step 3, the user's 12-14: in the match the line is not re-laid - the bore
    // crosses it as pw-tunnels' digBox crosses any line, its casing kept as the wall's own conduit in
    // a sleeve; the world's own passes re-lay as before)
    if (world.pipes && world.pipes.relayAlong && (opts.instant || PW.OPEN_CUTS)) world.pipes.relayAlong(p.a, p.b, (x) => p.floorAt(x) + PIPE_UNDER);
    // (an instant bore - the world's own, the centre's highway - lays its FIRST portal once it is dug: laid
    // before, its concrete face was the first box's rock and the bore cut it away - s7's west mouth stood
    // a bare tube under an earth face, the user's 12-19 turn 302 'entrances sticking out of the side')
    if (!opts.instant) portal(world, t, from);
    if (opts.instant) { while (!t.done) advance(world, t, STEP); portal(world, t, from); }
    return t;
  }
  const netOf = (world, t) => PW.tunnels.state(world).networks[t.net - 1];
  // One box of the way: bored where the rock over its crown runs COVER deep, else cut open to the sky
  // (a daylight cut - no lip left hanging over the road), the dips under it banked up; then the road.
  // (done: the column the last box already dug - shared with this one; its cover is the cut's or the
  // bore's now, not the hill's, and read as the hill's it cut every box after the first open to the sky)
  // N132 (the user's, 2026-11-24): a building standing over the line keeps the ground it stands on.
  // The bottom row of a building's works over the road at x (within reach of the dig), or null.
  function worksOver(world, x, f) {
    // (over the road only: a town's foundations and made ground under its street are no roof)
    for (let y = f - 1; y > Math.max(2, f - CLEAR - 420); y -= 1) if (works(world, x, y)) return y;
    return null;
  }
  // Under a building the way is bored, never cut open: the bore's rows only, SKIN rows of ground
  // kept under the building's bottom (its footings, its bed), so it is not left hanging over a pit.
  const SKIN = 6;
  function boreUnder(world, x, f, bottom) {
    for (let y = Math.max(f - CLEAR, bottom + SKIN + 1); y < f; y += 1) {
      if (works(world, x, y) || bundle(world, x, y)) continue;
      const id = idAt(world, x, y);
      if (id === M.AIR || id === M.BEDROCK) continue;
      PW.set(world, x, y, M.AIR, { quiet: true });
      PW.setLayer(world, 'paint', x, y, 0); PW.setLayer(world, 'deco', x, y, 0);
      PW.setFlag(world, x, y, PW.FLAG.TUNNEL, true);
    }
  }
  function dig(world, t, x0, x1, done = null) {
    const net = netOf(world, t);
    let fLow = -Infinity, fHigh = Infinity, cover = Infinity;
    for (let x = x0; x <= x1; x += 1) { const f = t.floorAt(x); fLow = Math.max(fLow, f); fHigh = Math.min(fHigh, f); }
    const top = fHigh - CLEAR;
    for (let x = x0; x <= x1; x += 1) if (x !== done) cover = Math.min(cover, top - world.groundTop[x]);
    // (the columns a building stands over: bored under it by hand, whatever the cover)
    const built = new Map();
    if (!PW.NO_BORE_UNDER) for (let x = x0; x <= x1; x += 1) { const lo = worksOver(world, x, t.floorAt(x)); if (lo !== null) built.set(x, lo); }
    if (built.size) {
      for (const [x, lo] of built) boreUnder(world, x, t.floorAt(x), lo);
      const rest = [];
      for (let x = x0; x <= x1; x += 1) if (!built.has(x)) rest.push(x);
      // (the rest of the box as it would have been, a run at a time)
      for (let i = 0; i < rest.length;) {
        let j = i;
        while (j + 1 < rest.length && rest[j + 1] === rest[j] + 1) j += 1;
        dig(world, t, rest[i], rest[j], done);
        i = j + 1;
      }
      if (!t.plain && PW.settlementTools && PW.settlementTools.paveStreet) for (const x of built.keys()) PW.settlementTools.paveStreet(world, x, x, (q) => t.floorAt(q), () => t.style);
      return;
    }
    // THE TUNNEL RULE (the user's 12-14): a bore in the match grows by adding to what is there - it never
    // cuts the hill open to the sky (a forced road bore on s7 cut 27,750 cells of hill to air outside
    // its own box). Where the rock over its crown runs thin it is bored all the same, and that thin
    // roof is cast as lining in place - rigid, owned by the bore - under the surface's own top rows, so
    // the hill keeps its line. The world's own passes, bored at once as it is made, keep their open
    // cuts (PW.OPEN_CUTS: every bore as before).
    const inMain = !t.main || (x1 >= t.main[0] && x0 <= t.main[1]);
    if (!inMain) cover = -1;   // (off the main bore: cut open)
    const lined = inMain && cover < COVER && !t.instant && !PW.OPEN_CUTS;
    if (cover >= COVER || lined) {
      const r = PW.tunnels.digBox(world, net, x0, top, x1, fLow - 1, { kind: 'drift', exact: true });
      if (r && r.segment) { if (!t.plain) r.segment.type = 'road'; r.segment.span = t.span; }
      // (the box is dug to its lowest floor; where the road runs a row or two higher in it, the road
      // bed is laid back under it - the road is paved on ground, never over a gap)
      for (let x = x0; x <= x1; x += 1) {
        for (let y = t.floorAt(x); y < fLow; y += 1) {
          if (PW.mat.phase[idAt(world, x, y)] > PW.PHASE.GAS) continue;
          PW.set(world, x, y, M.FOUNDATION, { quiet: true });
          PW.setFlag(world, x, y, PW.FLAG.TUNNEL, false);
        }
      }
      if (lined) {
        const crown = PW.abgr ? PW.abgr(124, 122, 116) : 0;
        for (let x = x0; x <= x1; x += 1) {
          const g = world.groundTop[x];
          if (g >= top || top - g >= COVER) continue;   // (open air over the crown here, or rock enough to stand by itself)
          const keep = Math.min(2, Math.max(0, top - g - 2));   // (the surface's own top rows stay as they are)
          for (let y = Math.max(2, g + keep); y < top; y += 1) {
            if (PW.getOwner(world, x, y) || works(world, x, y) || bundle(world, x, y)) continue;
            const id = idAt(world, x, y);
            if (!PW.mat.terrain[id] || id === M.BEDROCK || id === M.WATER) continue;
            PW.set(world, x, y, M.REINFORCED, { quiet: true });
            PW.setLayer(world, 'paint', x, y, crown);
            PW.setOwner(world, x, y, net.owner);
          }
        }
      }
    } else {
      for (let x = x0; x <= x1; x += 1) {
        const f = t.floorAt(x);
        for (let y = f - 1, air = 0; y >= 2 && air < 14; y -= 1) {
          if (works(world, x, y)) break;
          if (bundle(world, x, y)) continue;
          const id = idAt(world, x, y);
          // (a bored box beside the cut marks rock past its sides for the lining crews - overbreak;
          // cut to the sky, that mark goes too, or the crews cast a wall of lining across the road)
          const g = PW.getFlags(world, x, y) & DIG_MARKS;
          if (g) PW.setFlag(world, x, y, g, false);
          // (the broken-out rock is open already - it is not the sky the cut climbs to)
          if (id === M.AIR) { if (!g) air += 1; continue; }
          air = 0;
          if (id === M.BEDROCK) continue;
          PW.set(world, x, y, M.AIR, { quiet: true });
          PW.setLayer(world, 'paint', x, y, 0); PW.setLayer(world, 'deco', x, y, 0);
        }
      }
    }
    // (banked up where the ground falls away under the line: made ground, never a building's)
    // THE TUNNEL RULE, step 2 (the user's 12-14: no re-grading round a tunnel): in the match a dip
    // deeper than DECK_UNDER under the road is spanned, not banked - a deck of foundation under the
    // road on piers every PIER_EVERY columns, the land under it left as it lies. A shallow dip is
    // still filled (a pier there would be all fill anyway); the world's own passes bank as before.
    const span = !t.instant && !PW.OPEN_CUTS;
    for (let x = x0; x <= x1; x += 1) {
      const f = t.floorAt(x), g = world.groundTop[x];
      const deep = span && g - f > DECK_UNDER;
      const pier = !deep || ((x - t.a) % PIER_EVERY + PIER_EVERY) % PIER_EVERY < PIER_W;
      const end = deep && !pier ? f + DECK_UNDER : g + 1;
      for (let y = f; y < end && y < world.height - 2; y += 1) {
        const id = idAt(world, x, y);
        if (works(world, x, y) || bundle(world, x, y) || (id !== M.AIR && id !== M.WATER)) continue;
        PW.set(world, x, y, M.FOUNDATION, { quiet: true });
      }
    }
    if (!t.plain && PW.settlementTools && PW.settlementTools.paveStreet) PW.settlementTools.paveStreet(world, x0, x1, (x) => t.floorAt(x), () => t.style);
    // (from the SKY, not from over the crown: a bored box under a mountain refreshed from
    // crown-40 landed on the rock still standing there and ERASED the mountain from the sky
    // line - seed 11's labyrinth road read the massif's ground at the bore, 12-13. A cut box
    // still finds its cut line; a bored one keeps the mountain over it.)
    for (let x = x0; x <= x1; x += 1) PW.refreshGroundTop(world, x, 0);
    // N132 (the user's): the ground the works leave is the land's surface from now on - the growth
    // seats its lots on world.surface0, and read as the hill that was there before the cut and the
    // banking, the lots by a portal stood raised on plinths over the road's level (a building's own
    // columns aside: they keep the ground they were laid on)
    if (world.surface0) for (let x = x0; x <= x1; x += 1) if (!builtAt(world, x)) world.surface0[x] = world.groundTop[x];
    openBores(world, t, x0, x1);
  }
  // The bore goes on `cells` from where it stands, a box at a time; through, the far portal and the
  // barricades go in.
  function advance(world, t, cells) {
    if (t.done) return;
    const dir = t.from === 'a' ? 1 : -1, end = t.from === 'a' ? t.b : t.a;
    // (the bore's pace: a box when a box's worth has been earned)
    t.earned = (t.earned || 0) + cells;
    while (t.earned >= STEP && !t.done) {
      const x0 = t.at, x1 = dir > 0 ? Math.min(end, t.at + STEP) : Math.max(end, t.at - STEP);
      dig(world, t, Math.min(x0, x1), Math.max(x0, x1), t.started ? x0 : null);
      t.started = true;
      t.earned -= STEP;
      t.at = x1;
      if (t.at === end) {
        t.done = true;
        portal(world, t, t.from === 'a' ? 'b' : 'a');
        if (t.barricaded) barricades(world, t);
        // (the parked spawn rig - the lorry with the core's reactor on its bed - is gone: the user's 12-17
        // order 4d, 'remove the truck in the middle'. Its decor only; nothing spawned from it.)
        if (PW.SPAWN_RIG) spawnRig(world, t);
        // (the bed clean AT completion: the world asks the instant the bore is done, and
        // the keep's first tick comes five seconds too late for every 'as bored' question)
        bedKeep(world, t, true);
      }
    }
  }

  // ---- The portals --------------------------------------------------------------------------------
  // Where the cut meets the hill: a concrete headwall from the crown up to the slope over it - the
  // portal's face, retaining the ground above the mouth - with a crown beam over the mouth, a hazard
  // band along it and a lamp either side. At the first column from that end where the rock over the
  // crown runs deep enough to bore; none where the whole way is an open cut.
  // (the longest run, portal side to portal side, where the rock over the crown runs deep enough to bore -
  // a gap of a few columns within it is no break; [x0, x1], or null when the whole way is an open cut)
  function mainSpan(world, p) {
    const GAP = Li(24);
    let best = null, run0 = null, lastIn = null;
    for (let x = p.a; x <= p.b; x += 2) {
      const covered = p.floorAt(x) - CLEAR - world.groundTop[x] >= COVER;
      if (covered) {
        if (run0 === null || x - lastIn > GAP) run0 = x;
        lastIn = x;
        if (!best || lastIn - run0 > best[1] - best[0]) best = [run0, lastIn];
      }
    }
    return best;
  }
  function portal(world, t, end) {
    const dir = end === 'a' ? 1 : -1, x1 = end === 'a' ? t.b : t.a;
    const x0 = t.main ? (end === 'a' ? t.main[0] : t.main[1]) : (end === 'a' ? t.a : t.b);
    let px = null;
    for (let x = x0; (x - x1) * dir <= 0; x += dir * 2) {
      if (t.floorAt(x) - CLEAR - world.groundTop[x] >= COVER) { px = x; break; }
    }
    if (px === null) return;
    const net = netOf(world, t), owner = net ? net.owner : 0;
    const top = t.floorAt(px) - CLEAR;
    for (let k = 0; k < PORTAL_THICK; k += 1) {
      const x = px + dir * k;
      const g = Math.min(world.groundTop[x], top - 2);
      // (the face: from the slope down to the crown beam)
      for (let y = Math.max(2, g - 2); y < top; y += 1) {
        const beam = y >= top - Li(8), band = y === top - Li(8) || y === top - Li(8) + 1;
        // (a plain cut's mouth: the same retaining face, in the rock's own dull colours - no striped beam)
        const rock = [[96, 90, 82], [84, 78, 70], [108, 101, 92]][PW.hash2(x >> 1, y >> 1) % 3];
        const c = t.plain ? rock : band ? (((x + y) >> 2) & 1 ? STRIPE : STRIPE_DARK) : beam ? (y === top - 1 ? CONCRETE_DARK : CONCRETE_LIT) : ((y - g) % 10 === 0 ? CONCRETE_DARK : CONCRETE);
        PW.set(world, x, y, M.REINFORCED, { quiet: true });
        PW.setLayer(world, 'paint', x, y, rgb(c));
        PW.setLayer(world, 'deco', x, y, 0);
        PW.setOwner(world, x, y, owner);
      }
    }
    // (a lamp either side of the mouth, on the face)
    // (the lamp ON the headwall's own concrete, a cell in from the face - the hood that carried it a cell OUT is gone (item 37, flush
    // portals), and a deco pixel there lay on the hillside's soil: pw-grounding s7 "no deco cell lies on terrain", 12-21)
    if (!t.plain) for (const ly of [top - Li(4)]) for (const lx of [px + dir * Li(2)]) { if ((PW.get(world, lx, ly) & ID_MASK) === M.REINFORCED) PW.setLayer(world, 'deco', lx, ly, rgb([255, 236, 170])); }
    if (!PW.NO_PORTAL_DETAIL && !t.plain) entrance(world, t, px, dir, top, owner);
    t.portals.push({ x: px, top, floor: t.floorAt(px), end });
    if (!PW.NO_PORTAL_DETAIL && !t.plain) joinDoorway(world, t, px, dir, top, owner);
    // (the flats are graded the moment the mouth stands - the keep clock's first tick can
    // come after the world has already asked whether the portal opens onto them)
    apron(world, t, end);
  }
  // N121 (the user's, 2026-11-23, after the four tunnel-mouth photos): the mouth is an entrance,
  // not a sharp cut in the hill - an arch ring of dressed voussoirs projecting out over the road
  // (its soffit curving up from the crown, its ring stones banded), a coursed stone portal face
  // with a cornice and a crenellated parapet over it, stepped wing walls running down to the
  // road's shoulders, a signal gantry hung inside the mouth (red and green lane lights, an amber
  // sign) and lamps on the face. Everything of it is the tunnel's own concrete (REINFORCED).
  // (12-19, the user's item 37 - "protruding stubs": the ring stood out HOOD cells over the road and the stepped wing walls
  // five blocks out past it on the back layer with nothing behind them - at a cliff face a floating staircase stub and a stone
  // stub over the crown. The entrance is FLUSH now: the arch ring and keystone are painted on the headwall's own cells round
  // the opening, the wing walls are a stone facing on the hillside's own solid cells beside the mouth where a slope stands,
  // and nothing of the portal stands out of the face plane. The gantry and lane lights hang inside the mouth as before.)
  const HOOD = Li(2);         // the frame's reach out of the face (the covered way to a doorway starts here)
  const STONE = [132, 128, 120], STONE_LIT = [164, 160, 150], STONE_DARK = [92, 88, 82], MORTAR = [70, 68, 64];
  function entrance(world, t, px, dir, top, owner) {
    const out = -dir, floor = t.floorAt(px);
    // the arch ring and keystone, IN the face: the headwall's band over the opening (PORTAL_THICK columns into the hill)
    // repainted as dressed voussoirs, radial joints, a keystone on the mouth's column
    for (let k = 0; k < PORTAL_THICK; k += 1) {
      const x = px + dir * k;
      for (let y = top - Li(9); y < top; y += 1) {
        if ((PW.get(world, x, y) & ID_MASK) !== M.REINFORCED) continue;
        const v = (k * 3 + Math.floor((top - 1 - y) / Li(3))) % 5, joint = v === 0 || y === top - Li(9);
        const key = k <= Li(2) && y < top - Li(5);
        PW.setLayer(world, 'paint', x, y, rgb(key ? STONE_LIT : joint ? MORTAR : y === top - 1 ? STONE_DARK : (k & 3) === 0 ? STONE_LIT : STONE));
      }
    }
    // the wing walls: a coursed stone FACING on the hill's own solid cells beside the mouth, stepping down from the crown
    // to the road's shoulder - only where a slope stands over the road there (a cliff face or flat ground gets none)
    const stoneAt = (x, y, y0) => {
      const course = Math.floor((y - y0) / Li(5)), stagger = (course & 1) * Li(4);
      const joint = (y - y0) % Li(5) === 0 || ((x + stagger) % Li(9)) === 0;
      return joint ? MORTAR : ((x * 13 + course * 7) % 5 === 0 ? STONE_DARK : STONE);
    };
    for (let s = 0; s < 5; s += 1) {
      const stepTop = top - Li(12) + Math.round((s + 1) * (CLEAR - Li(4)) / 6);
      for (let k = 0; k < Li(9); k += 1) {
        const x = px + out * (Li(1) + s * Li(9) + k);
        if (x < 2 || x > world.width - 3) continue;
        if (world.groundTop[x] >= floor - Li(2)) continue;   // (no slope over the road here: nothing to retain)
        for (let y = Math.max(stepTop, world.groundTop[x]); y < floor; y += 1) {
          const id = idAt(world, x, y);
          if (PW.mat.open[id] || !PW.mat.terrain[id] || bundle(world, x, y) || works(world, x, y)) continue;
          PW.setLayer(world, 'paint', x, y, rgb(y === stepTop ? STONE_LIT : stoneAt(x, y, stepTop)));
        }
      }
    }
    // the signal gantry inside the mouth: a steel beam under the crown, red and green lane lights,
    // an amber sign between them; a lamp on the headwall either side of the ring
    const gx = px + dir * Li(10);
    for (let k = -Li(8); k <= Li(8); k += 1) { const x = gx + k; if ((PW.get(world, x, top + Li(3)) & ID_MASK) === M.AIR) PW.setLayer(world, 'deco', x, top + Li(3), rgb(STEEL_DARK)); }
    for (const [k, c] of [[-Li(6), [60, 220, 110]], [Li(6), [230, 60, 50]]]) PW.setLayer(world, 'deco', gx + k, top + Li(4), rgb(c));
    for (let k = -Li(2); k <= Li(2); k += 1) PW.setLayer(world, 'deco', gx + k, top + Li(4), rgb(k & 1 ? [255, 168, 60] : [40, 30, 20]));
  }
  // ...and where a base building's doorway stands by the mouth (its gate hall or hangar door at the
  // road's level, a short way out), the ring carries on to it as a covered way: a roof slab from the
  // hood to the building's face, walls left open - the army goes straight from the hall into the
  // mountain under cover.
  function joinDoorway(world, t, px, dir, top, owner) {
    const out = -dir, floor = t.floorAt(px);
    let best = null;
    for (const b of world.buildings || []) {
      if (!b || !b.body || b.ruined || (b.type !== 'military' && b.type !== 'population')) continue;
      const face = out > 0 ? b.body.left : b.body.right;
      const gap = (face - (px + out * HOOD)) * out;
      if (gap < 2 || gap > Li(60) || Math.abs((b.ground ?? floor) - floor) > Li(6)) continue;
      if (!best || gap < best.gap) best = { b, face, gap };
    }
    if (!best) return;
    const roof = top - Li(10);
    for (let x = px + out * (HOOD + 1); (best.face - x) * out > 0; x += out) {
      for (let y = roof; y < roof + Li(6); y += 1) {
        if ((PW.get(world, x, y) & ID_MASK) !== M.AIR) continue;
        PW.set(world, x, y, M.REINFORCED, { quiet: true });
        PW.setLayer(world, 'paint', x, y, rgb(y === roof ? STONE_LIT : y === roof + Li(6) - 1 ? STONE_DARK : (x & 7) === 0 ? MORTAR : STONE));
        PW.setOwner(world, x, y, owner);
      }
      if (((x - px) & 15) === 0) PW.setLayer(world, 'deco', x, roof + Li(6), rgb([255, 236, 170]));
    }
    t.joined = best.b.id;
  }

  // ---- Barricades ---------------------------------------------------------------------------------
  // Three across the road: a little inside each portal, and one at the middle - jersey blocks and steel
  // hedgehogs, the boring side's. Its own units pass them; an enemy's must run them over or blow them
  // apart (PS's). Each laid as real cells the tunnel's network owns, and laid again when it has been
  // broken and no enemy has come near it a while.
  function barricades(world, t) {
    const ins = t.portals.map((p) => p.x + (p.end === 'a' ? 1 : -1) * Li(70));
    const xs = [...ins, Math.round((t.a + t.b) / 2)].filter((x) => x > t.a + Li(40) && x < t.b - Li(40));
    for (const cx of xs) {
      const bar = { id: ++bseq, tunnel: t.id, side: t.side, x0: cx - BARRICADE_W / 2, x1: cx + BARRICADE_W / 2, y0: 0, y1: 0, cells: [], brokenAt: null };
      layBarricade(world, t, bar);
      t.barricades.push(bar);
      (world.barricades || (world.barricades = [])).push(bar);
    }
  }
  function layBarricade(world, t, bar) {
    const net = netOf(world, t), owner = net ? net.owner : 0;
    bar.cells = [];
    let y0 = Infinity, y1 = -Infinity;
    const put = (x, y, mat, c) => {
      if (idAt(world, x, y) !== M.AIR) return;
      PW.set(world, x, y, mat, { quiet: true });
      PW.setLayer(world, 'paint', x, y, rgb(c));
      PW.setOwner(world, x, y, owner);
      bar.cells.push(y * world.width + x);
      y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    };
    // (the pieces: block, hedgehog, block, hedgehog, block)
    const pieces = ['block', 'hog', 'block', 'hog', 'block'];
    let x = bar.x0;
    for (const kind of pieces) {
      const f = t.floorAt(x);
      if (kind === 'block') {
        // (a jersey barrier: wide foot, narrow top, a hazard stripe)
        const H = Li(12);
        for (let h = 0; h < H; h += 1) {
          const hk = h * K, inset = Math.round((hk < 3 ? 0 : hk < 6 ? 1 : 2 + Math.floor((hk - 6) / 3)) / K);
          for (let dx = inset; dx < H - inset; dx += 1) put(x + dx, f - 1 - h, M.CONCRETE, h === Math.round(7 / K) ? (((x + dx) >> 1) & 1 ? STRIPE : STRIPE_DARK) : h === H - 1 ? CONCRETE_LIT : dx === inset ? CONCRETE_DARK : CONCRETE);
        }
        x += Li(14);
      } else {
        // (a Czech hedgehog: three steel beams crossed - drawn as an X on a foot)
        const H = Li(12);
        for (let k = 0; k < H; k += 1) {
          put(x + k, f - 1 - k, M.STEEL, k % 3 ? STEEL : STEEL_DARK);
          put(x + H - 1 - k, f - 1 - k, M.STEEL, k % 3 ? STEEL : STEEL_DARK);
        }
        for (let dx = Li(2); dx < H - Li(2); dx += 1) put(x + dx, f - 1, M.STEEL, STEEL_DARK);
        x += Li(14);
      }
    }
    bar.y0 = y0; bar.y1 = y1; bar.laid = bar.cells.length;
  }
  // (an enemy of the tunnel's side within reach of the barricade)
  function enemyNear(world, t, bar, reach = 300) {
    const cx = (bar.x0 + bar.x1) / 2;
    for (const k of ['troops', 'tanks', 'mechs', 'jets']) for (const u of world[k] || []) {
      if (!u.dead && u.side && u.side !== t.side && Math.abs(u.x - cx) < reach) return true;
    }
    return false;
  }
  function keep(world, t, time) {
    for (const bar of t.barricades) {
      let stand = 0;
      for (const i of bar.cells) { const id = world.mat[i] & ID_MASK; if (id === M.CONCRETE || id === M.STEEL) stand += 1; }
      if (!bar.laid || stand >= bar.laid * 0.6) { bar.brokenAt = null; continue; }
      if (enemyNear(world, t, bar)) { bar.brokenAt = time; continue; }
      if (bar.brokenAt === null) bar.brokenAt = time;
      if (time - bar.brokenAt >= QUIET) { layBarricade(world, t, bar); bar.brokenAt = null; bar.relaid = (bar.relaid || 0) + 1; }
    }
  }

  // ---- The mountain at hand, and time -------------------------------------------------------------
  // One road through a mountain, once: whoever bores it, anyone may use it (the user's) - asked again,
  // by any side, while the bore goes on or after, the asker is told of the one there is.
  // ---- N155 (the user's): the spawn core rig on the go -----------------------------------------------
  // A road tunnel through is dressed with a mobile spawn rig parked in it: a six-wheeled olive lorry
  // with the core's reactor unit on its bed - the amber heart between its ringed stacks, clamped - a
  // generator set, a folded light mast, cables to the wall. Decor only, on the back wall behind the
  // road (FIXTURE: the lining crews keep it), at the bored stretch nearest the middle.
  const RIG_W = 96;
  function spawnRig(world, t) {
    if (t.rig) return;
    const mid = Math.round((t.a + t.b) / 2);
    // (parked on the levellest bored stretch, the nearer the middle the better)
    let x0 = null, best = Infinity;
    for (let k = 0; k < (t.b - t.a) / 2 - RIG_W - 40; k += 8) for (const s of [1, -1]) {
      const x = Math.round(mid + s * k - RIG_W / 2);
      let ok = true;
      for (let dx = 0; dx <= RIG_W && ok; dx += 8) if (t.floorAt(x + dx) - CLEAR - world.groundTop[x + dx] < COVER) ok = false;
      if (!ok) continue;
      const fall = Math.abs(t.floorAt(x) - t.floorAt(x + RIG_W)) + k / 400;
      if (fall < best) { best = fall; x0 = x; }
    }
    if (x0 === null || best > 12) return;
    // (its wheels on the road at its lower end: the higher end's road hides the wheels' feet)
    const floor = Math.max(t.floorAt(x0), t.floorAt(x0 + RIG_W));
    const dir = t.side === 'right' ? -1 : 1;   // (its cab towards the side's front)
    const lx = (k) => (dir > 0 ? x0 + k : x0 + RIG_W - k);
    const put = (k, up, c) => {
      const x = lx(k), y = floor - 1 - up;
      if (!PW.mat.open[idAt(world, x, y)]) return;
      PW.setLayer(world, 'back', x, y, rgb(c));
      PW.setFlag(world, x, y, PW.FLAG.FIXTURE, true);
    };
    const OLIVE = [86, 92, 66], OLIVE_DK = [64, 70, 50], OLIVE_LT = [108, 114, 84], TYRE = [34, 34, 36], HUB = [96, 98, 94];
    const CORE = [255, 164, 20], CORE_DK = [150, 78, 8], RING = [74, 78, 84], RING_LT = [112, 118, 124];
    // the wheels: three axles pairs (rear two under the bed, front one under the cab)
    for (const wk of [12, 26, 78]) for (let dx = -5; dx <= 5; dx += 1) for (let up = 0; up <= 10; up += 1) {
      const d = Math.hypot(dx, up - 5);
      if (d <= 5.3) put(wk + dx, up, d <= 1.6 ? HUB : d <= 2.4 ? [60, 62, 60] : TYRE);
    }
    // the chassis and bed
    for (let k = 4; k <= 90; k += 1) for (let up = 8; up <= 12; up += 1) put(k, up, up === 12 ? OLIVE_LT : up === 8 ? OLIVE_DK : OLIVE);
    // the cab: a squared armoured front, a narrow windscreen, a roof hatch
    for (let k = 68; k <= 92; k += 1) for (let up = 13; up <= 38; up += 1) {
      const glass = up >= 28 && up <= 33 && k >= 78 && k <= 90;
      const edge = k === 68 || k === 92 || up === 38;
      put(k, up, glass ? [52, 68, 80] : edge ? OLIVE_DK : (k + up) % 11 === 0 ? OLIVE_DK : OLIVE);
    }
    for (let k = 74; k <= 80; k += 1) put(k, 39, OLIVE_DK);
    put(91, 18, [236, 220, 170]); put(91, 19, [236, 220, 170]);   // headlamp
    // the reactor unit on the bed: a dark housing, two ringed stacks, the amber heart clamped between
    for (let k = 14; k <= 50; k += 1) for (let up = 13; up <= 40; up += 1) {
      const sk = k - 14, edge = sk === 0 || sk === 36 || up === 40 || up === 13;
      let c = edge ? [40, 42, 46] : [54, 58, 62];
      const inStack = (sk >= 3 && sk <= 9) || (sk >= 27 && sk <= 33);
      if (inStack && up >= 16 && up <= 37) c = (up - 16) % 4 === 0 ? RING_LT : RING;
      const d = Math.hypot(sk - 18, up - 26);
      if (d <= 6) c = d <= 3 ? [255, 220, 120] : CORE;
      else if (d <= 8) c = CORE_DK;
      else if (!inStack && !edge && d <= 14) c = [Math.min(255, c[0] + (14 - d) * 9), Math.min(255, c[1] + (14 - d) * 5), c[2]];
      if (!edge && (up === 33 || up === 19) && Math.abs(sk - 18) >= 6 && Math.abs(sk - 18) <= 9) c = [96, 100, 106];   // the clamp arms
      put(k, up, c);
    }
    // the generator set behind it, a folded light mast along the bed, cables down to the road
    for (let k = 52; k <= 64; k += 1) for (let up = 13; up <= 26; up += 1) put(k, up, up === 26 || k === 52 || k === 64 ? OLIVE_DK : ((k + up) & 3) === 0 ? [70, 74, 58] : OLIVE);
    for (let k = 4; k <= 60; k += 1) put(k, 43, k % 6 === 0 ? [140, 144, 140] : [104, 108, 104]);
    put(3, 44, [240, 236, 210]); put(4, 44, [240, 236, 210]);
    for (let up = 1; up < 13; up += 1) put(2 - (up >> 2), up, [30, 30, 32]);
    for (let k = -10; k <= 2; k += 1) put(k, 0, [30, 30, 32]);
    t.rig = { x0: Math.min(lx(0), lx(RIG_W)), x1: Math.max(lx(0), lx(RIG_W)) };
  }

  function forMountain(world, m0, m1, opts = {}) {
    const have = (world.roadTunnels || []).find((t) => t.a < m1 && t.b > m0);
    if (have) return { ok: true, tunnel: have, note: have.done ? 'through' : 'boring' };
    const p = plan(world, m0, m1, opts);
    if (!p || p.a === undefined) return { ok: false, note: (p && p.why) || 'no way through' };
    const t = build(world, p, opts);
    return t ? { ok: true, tunnel: t, note: t.done ? 'through' : 'boring' } : { ok: false, note: 'not built' };
  }
  // (portals on the flats at each foot - and KEPT flat: the flats search can be stopped at a
  // town's edge with no give test at all, the town re-seated away later, settling re-shape a
  // foot - and the mouth is left opening onto a slope (seed 11's b foot fell 9 rows in 44).
  // The road grades its own approach: the strip outside each end is eased up to the road
  // line - unowned dry ground only, filled the apron way and re-grassed, never dug - and the
  // embankment tapers off at the road's grade past the strip, a ramp rather than a face.)
  function apron(world, t, end) {
    if (PW.NO_PORTAL_APRON) return;   // (the A/B switch: flags=NO_PORTAL_APRON:1)
    const out = end === 'a' ? -1 : 1, x0 = end === 'a' ? t.a : t.b;
    const floor = t.floorAt(x0);
    // (a town UPHILL of its mouth: the strip's far ground stands well over the floor, and a
    // line held at floor level would ask for twenty-row trenches through the town's buried
    // works - refused, rightly, and the strip stayed a stair no trooper climbs. The line
    // CLIMBS instead, floor to the far ground across the strip, and every correction
    // becomes a shallow bump-trim either side of it.)
    const farG = Math.min(world.groundTop[x0 + out * (FLAT_RUN - 2)], world.groundTop[x0 + out * FLAT_RUN], world.groundTop[x0 + out * (FLAT_RUN + 2)]);
    const rise = Math.max(0, floor - farG);
    // (the climb BEGINS past the arch ring's shadow, ~14 out: under the ring the road runs
    // LEVEL - a line that rose at j=6 put four rows of apron over the very column the
    // ring's clearance is judged at, and both mouths read walled on seed 11)
    const line0 = rise > FLAT_GIVE
      ? (j) => floor - Math.round(Math.min(rise, (Math.max(0, j - 14) * rise) / Math.max(1, FLAT_RUN - 14)))
      : (j) => floor + Math.round(Math.min(FLAT_GIVE, (j * FLAT_GIVE) / FLAT_RUN) + Math.max(0, j - FLAT_RUN) * GRADE);
    // (the taper runs on until it meets the land, as deep an embankment as the road may build -
    // a fixed ninety past the strip ended s7's labyrinth road in a 34-row face over the valley,
    // the taper still 82 rows short of it, 12-13)
    // (and a taper that would reach WATER while still over the shore comes down STEEPER past the
    // strip to meet the shore at the water's edge - at most the stepped 2.5 the plates' banks
    // use, under what men and hulls climb: at the road's own grade it met s7's lake 28 rows over
    // the water in a face)
    let line = line0;
    const reach = FLAT_RUN + Math.ceil(MAX_FILL / GRADE);
    for (let j = FLAT_RUN + 1; j <= reach; j += 1) {
      const x = x0 + out * j;
      if (x < 8 || x > world.width - 9) break;
      if (world.groundTop[x] <= line0(j)) break;
      if (wet(world, x)) {
        const over = world.groundTop[x] - line0(j);
        if (over > FLAT_GIVE * 2) {
          const base = line0(FLAT_RUN), steep = Math.min(2.5, (world.groundTop[x] - 1 - base) / Math.max(1, j - 1 - FLAT_RUN));
          line = (jj) => (jj <= FLAT_RUN ? line0(jj) : Math.round(base + (jj - FLAT_RUN) * steep));
        }
        break;
      }
    }
    for (let j = 1; j <= reach; j += 1) {
      const x = x0 + out * j;
      if (x < 8 || x > world.width - 9) break;
      if (wet(world, x)) break;
      // (the road meets a STREET: a real built front - neighbours built too - ends the apron,
      // the town's ground beyond it. A lone post or a works sliver must not: the apron broke
      // at one eleven cells out and left the whole measured strip behind it ungraded.)
      if (builtAt(world, x) && (builtAt(world, x + out * 2) || builtAt(world, x + out * 4))) break;
      if (builtAt(world, x)) continue;
      const target = line(j), g = world.groundTop[x];
      if (j > FLAT_RUN && g <= target) break;   // (the taper has met the land)
      // (never bury a road: the portal's own exit runs under the arch ring right where the
      // apron begins, and a line anchored above it would wall the mouth with its own fill)
      const sid = idAt(world, x, g);
      if (sid === M.ASPHALT || sid === M.ROADBED || (PW.getFlags(world, x, g) & PW.FLAG.ROAD)) continue;
      if (g < target) {
        // (a bump ABOVE the line is cut down to it - the road's own strip gets a road's own
        // cut: unowned natural ground only, never works nor the bundle, two dozen rows at
        // the most. The fill alone left the give failing at the city-side mouths, where a
        // neighbour lot's terracing reaches into the measured strip and roughens it.)
        // (48, not 24: a town standing on a PLATEAU at the mouth - thirty-nine rows over
        // the road one column out, seed 11 - gets a road's own answer, a CUTTING graded
        // through its unowned ground; works, bundle and roads still stop the blade)
        if (target - g > 48) continue;
        // (the LIVE bundle stops the blade - pipe or the pipes' own cells; a bare lane flag on
        // unowned earth is a stale one an erase's refill buried, and it held seed 11's b mouth
        // under a 38-row plug of refilled hillside)
        let cutBad = false;
        for (let y = g; y < target && !cutBad; y += 1) if (idAt(world, x, y) === M.PIPE || PW.getOwner(world, x, y) >= 60000 || works(world, x, y)) cutBad = true;
        if (cutBad) continue;
        for (let y = g; y < target; y += 1) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setFlag(world, x, y, PW.FLAG.HOLLOW, false); }
        PW.refreshGroundTop(world, x);
        if (world.surface0) world.surface0[x] = world.groundTop[x];
        continue;
      }
      if (g === target) continue;
      let bad = false;
      for (let y = target; y < g && !bad; y += 1) if (bundle(world, x, y) || works(world, x, y)) bad = true;
      if (bad) continue;
      for (let y = target; y < g; y += 1) {
        const d = y - target;
        PW.set(world, x, y, (d < 2 ? M.GRASS : d < 10 ? M.TOPSOIL : M.SOIL) | ((PW.hash2(x >> 3, y >> 3) & 3) << 6), { quiet: true });
      }
      PW.refreshGroundTop(world, x);
      if (world.surface0) world.surface0[x] = world.groundTop[x];
    }
  }
  // (the bundle under its bed, KEPT there: the build-time relay found no pipes system on
  // some worlds - the tunnel built before the first line - and a line grown through later
  // crosses the bore where it climbed the flank. The keep looks for bundle cells in the
  // road's clearance and lays the line again under the bed, as the build meant to.)
  // (where along the road a bundle stands in its clearance, from the sample walk - null if nowhere: the
  // keep's sweep looks there, not down the whole road)
  function bundleSpan(world, t) {
    let lo = Infinity, hi = -Infinity;
    for (let x = t.a + 10; x <= t.b - 10; x += 14) {
      const f = t.floorAt(x);
      for (let y = f - CLEAR + 4; y < f - 2; y += 4) if (bundle(world, x, y)) { lo = Math.min(lo, x); hi = Math.max(hi, x); break; }
    }
    return lo <= hi ? [lo - 24, hi + 24] : null;
  }
  // (one pass keeps the bed: the line re-laid under it when bundle cells stand in the
  // clearance, the HUSK the bore never digs handed back to the road, and any FLOATING
  // crumb with it - one unsupported soil cell held 'tall enough' at 20 for a whole roll.
  // Forced at bore completion - the world asks 'as bored' before any keep tick - and run
  // on the keep clock after, gated on the bundle so a quiet bore costs a sample walk.)
  function bedKeep(world, t, force) {
    const span = bundleSpan(world, t), over = !!span;
    // (re-laid where it stood over the road - its window, not the whole road: the line's relay down all of the
    // labyrinth road's 2,800 columns was most of the same hitch)
    if (over && world.pipes && world.pipes.relayAlong) world.pipes.relayAlong(Math.max(t.a, span[0]), Math.min(t.b, span[1]), (x) => t.floorAt(x) + PIPE_UNDER);
    if (!force && !over) return;
    // (the sweep: the whole road when forced - the bore just done - else only where the bundle stood, and
    // each pass after the first only round the columns the last one changed: six passes down the whole of
    // the labyrinth's 2,800-column road in one keep tick were PS's 28 ms road hitch, s7 minute 15)
    const sx0 = force ? t.a + 2 : Math.max(t.a + 2, span[0]), sx1 = force ? t.b - 2 : Math.min(t.b - 2, span[1]);
    let cols = null;
    // (bounded passes: a floating BAND collapses one bottom cell per sweep - a three-row
    // soil sliver hanging mid-clearance outlived a single forced pass and the keep's later
    // looks, gated on a bundle that no longer existed, never returned for it)
    for (let pass = 0, again = true; pass < 6 && again; pass += 1) {
      again = false;
      const next = new Set();
      for (const x of cols ? [...cols].sort((p, q) => p - q) : (function* () { for (let x = sx0; x <= sx1; x += 1) yield x; })()) {
      const f = t.floorAt(x);
      let dug = false;
      for (let y = f - CLEAR + 1; y <= f - 1; y += 1) {
        const cid = idAt(world, x, y);
        // (AIR in the clearance sheds a stale lane flag whoever owns it - one tunnel-owned
        // air cell wearing HOLLOW read as 'pipe over the road' on its own; and the tunnel's
        // OWN loose crumbs are diggable - its rig, its barricades, its lining are not)
        if (cid === M.AIR) {
          if (PW.getFlags(world, x, y) & PW.FLAG.HOLLOW) { PW.setFlag(world, x, y, PW.FLAG.HOLLOW, false); dug = true; }
          continue;
        }
        const o = PW.getOwner(world, x, y);
        const soft = cid === M.LOOSE_SOIL || cid === M.LOOSE_STONE || cid === M.SOIL || cid === M.TOPSOIL || cid === M.GRASS || cid === M.RUBBLE || cid === M.DEBRIS;
        const floating = !bundle(world, x, y) && !o && idAt(world, x, y + 1) === M.AIR;
        if (!bundle(world, x, y) && !floating && !(soft && o >= 50000)) continue;
        if (o > 0 && o < 50000) continue;
        if (o >= 50000 && o < 60000 && !soft) continue;
        PW.set(world, x, y, M.AIR, { quiet: true });
        PW.setOwner(world, x, y, 0);
        PW.setFlag(world, x, y, PW.FLAG.HOLLOW, false);
        dug = true;
      }
      if (dug) { PW.refreshGroundTop(world, x); again = true; for (let d = -1; d <= 1; d += 1) if (x + d >= t.a + 2 && x + d <= t.b - 2) next.add(x + d); }
      }
      cols = next;
    }
    // (the mouths too, out past the ring's shadow: a stale lane flag on unowned air at the
    // portal's own columns read as pipe over the road, seed 11's b. Only unowned air - the
    // riser outside a face is the pipes' own, and keeps its lanes.)
    for (const [m0, m1] of [[t.a - 14, t.a + 1], [t.b - 1, t.b + 14]]) {
      for (let x = Math.max(2, m0); x <= Math.min(world.width - 3, m1); x += 1) {
        const f = t.floorAt(Math.max(t.a, Math.min(t.b, x)));
        for (let y = f - CLEAR + 1; y <= f - 1; y += 1) {
          if (idAt(world, x, y) === M.AIR && !PW.getOwner(world, x, y) && (PW.getFlags(world, x, y) & PW.FLAG.HOLLOW)) PW.setFlag(world, x, y, PW.FLAG.HOLLOW, false);
        }
      }
    }
  }
  // ---- The road crews ------------------------------------------------------------------------------
  // (12-16, PS's s7 front trace: the right's mountain road #3 caved in the fighting - its own lining and
  // the rock over it came down into the road at 12355-12397, a heap 20 rows high with a piece of the
  // lining standing in it, every cell the road network's. The blade brings down only loose unowned stuff
  // and nothing else ever cleared a road: the left's armour stood west of it from minute 14 to 30, the
  // right's on top of it, the one hull way through that mountain shut for good. A road's crews keep its
  // own way open: what has come down into the open rows over the floor - fallen lining, rubble, debris,
  // slumped ground - is hauled out a sweep at a time, never a barricade, concrete or steel (a portal's,
  // a barricade's), a line, bedrock or anyone's works, nor the crown's rows, and never while debris still
  // moves there (the work gate).)
  // (12-17, PS's s3 trace: a road dug THROUGH a supply line - the line laid first - kept the line's cells
  // as they were, so its lane air kept the bore bit inside the road's open rows, and blocks() reads a
  // shut bore as wall: two diagonal bores across a road's west mouth, 65 of the left's men at their far
  // end, noWay. In a road's open way a bore stands uncased, fixed to the wall face - open ground, as
  // pw-pipes' layCell makes it when the line is the later one. The casing's solid cells and the line's
  // own flags stay: the line is whole.)
  function openBores(world, t, x0, x1) {
    const bits = world.boreBits;
    if (!bits || !t.floorAt) return 0;
    const W = world.width;
    let n = 0;
    for (let x = Math.max(1, x0); x <= Math.min(W - 2, x1); x += 1) {
      const f = t.floorAt(Math.max(t.a, Math.min(t.b, x)));
      for (let y = Math.max(1, f - CLEAR); y < f; y += 1) {
        const k = y * W + x;
        if (!((bits[k >> 3] >> (k & 7)) & 1)) continue;
        if (idAt(world, x, y) !== M.AIR) continue;
        bits[k >> 3] &= ~(1 << (k & 7));
        n += 1;
      }
    }
    t.boresOpened = (t.boresOpened || 0) + n;
    return n;
  }
  const CLEAR_RATE = 120, CLEAR_SWEEP = 300, CROWN_ROWS = 4;
  const HAUL = new Uint8Array(64);
  for (const id of [M.RUBBLE, M.DEBRIS, M.LOOSE_SOIL, M.LOOSE_STONE, M.ASH, M.WRECK, M.RUIN, M.REINFORCED, M.LINING,
    M.GRASS, M.TOPSOIL, M.SOIL, M.CLAY, M.GRAVEL, M.STONE, M.SAND, M.FILL]) if (id !== undefined) HAUL[id] = 1;
  const still = new WeakMap();   // (each hull's last place and how long it has stood there - the hull gate's timeout)
  function clearKeep(world, t, dt) {
    if (!t.floorAt) return 0;
    const W = world.width, bars = new Set();
    for (const bar of t.barricades || []) for (const i of bar.cells || []) bars.add(i);
    const x0 = Math.max(t.a, Math.min(t.b, t.clearAt ?? t.a)), x1 = Math.min(t.b, x0 + CLEAR_SWEEP);
    t.clearAt = x1 >= t.b ? t.a : x1 + 1;
    // (the bores across the way opened in the same sweep - a sweep at a portal reaching out over its
    // approach, where s3's two crossed)
    openBores(world, t, x0 === t.a ? x0 - FLAT_RUN : x0, x1 === t.b ? x1 + FLAT_RUN : x1);
    const cells = [];
    let lo = Infinity, hi = -Infinity;
    for (let x = x0; x <= x1; x += 1) {
      const f = t.floorAt(x);
      let yTop = Math.max(2, f - CLEAR + CROWN_ROWS), wo;
      for (let y = yTop; y < f; y += 1) {
        const id = idAt(world, x, y);
        if (!HAUL[id] || bars.has(y * W + x) || works(world, x, y) || bundle(world, x, y)) continue;
        // (under a building the bore kept SKIN rows of ground below its bottom: those stay)
        if (wo === undefined) { wo = worksOver(world, x, f); if (wo !== null && y <= wo + SKIN) { yTop = wo + SKIN + 1; y = yTop - 1; continue; } }
        cells.push(x, y); lo = Math.min(lo, y); hi = Math.max(hi, y);
      }
    }
    if (!cells.length) return 0;
    // (the calm is read RANGE BY RANGE along the sweep - Li(40) columns each - not over the whole window: a fight anywhere in the
    // 300 columns shut the gate on all of them, and a plug at one end waited on debris at the other. The passages plan W1, the
    // Checklist's order of 12-22. PW.ROAD_CREW_LOCAL = false: the one window's calm, as before)
    let open = null;
    // (but a window a HULL is in - a tank or a mech dozing there - keeps the one gate over it all, as before: its blade is working that
    // rubble, and read range by range the crew cleared it out from under the blade - pw-tank-ramp s7, a sheer face dozed in a road's
    // open cut, 1,025 cells gone. Men at a plug do not count: there the ranges stand)
    // (a hull that has not moved for STUCK_S seconds is stuck ON the rubble, not dozing it - the gate waited for the hull, the hull for the
    // crew, nobody moved: s11's bore at 10,698 in the proof round, PS's read 12-23. It no longer holds the crew off. PW.ROAD_CREW_STUCK = false: as before)
    const STUCK_S = Number.isFinite(PW.ROAD_CREW_STUCK_S) ? PW.ROAD_CREW_STUCK_S : 20;
    const stuck = (u) => { if (PW.ROAD_CREW_STUCK === false) return false; const s = still.get(u); return !!s && s.for >= STUCK_S; };
    let hulled = false; const stuckXs = [];
    for (const key of ['tanks', 'mechs']) for (const u of world[key] || []) {
      if (u.dead || u.x < x0 - Li(120) || u.x > x1 + Li(120)) continue;
      if (stuck(u)) stuckXs.push(u.x); else hulled = true;
    }
    // (and the stuck hull's own range is worked whatever the debris there does: a hull standing on rubble keeps it stirring under its
    // tracks, so that range never reads calm and the plug under it stayed)
    const underStuck = (x) => stuckXs.some((hx) => Math.abs(hx - x) <= Li(40));
    if (PW.workGate && (PW.ROAD_CREW_LOCAL === false || hulled)) { if (!PW.workGate(world, { x0, y0: lo, x1, y1: hi }).open) return 0; }
    else if (PW.workGate) {
      const R = Li(40), shut = new Map();
      open = (x) => { if (underStuck(x)) return true; const r = Math.floor((x - x0) / R); if (!shut.has(r)) { const a = x0 + r * R; shut.set(r, !PW.workGate(world, { x0: a, y0: lo, x1: Math.min(x1, a + R - 1), y1: hi }).open); } return !shut.get(r); };
    }
    const n = Math.min(cells.length / 2, Math.round(CLEAR_RATE * dt));
    let done = 0;
    for (let k = 0; k < cells.length / 2 && done < n; k += 1) {
      const x = cells[2 * k], y = cells[2 * k + 1];
      if (open && !open(x)) continue;
      done += 1;
      PW.set(world, x, y, M.AIR, { quiet: true });
      PW.setLayer(world, 'paint', x, y, 0); PW.setLayer(world, 'deco', x, y, 0);
      PW.setOwner(world, x, y, 0);
      PW.setFlag(world, x, y, PW.FLAG.TUNNEL, true);
    }
    t.cleared = (t.cleared || 0) + done;
    if (done < cells.length / 2) t.clearAt = x0;   // (more here: the next look comes back to it)
    return done;
  }
  function step(world, dt) {
    const list = world.roadTunnels;
    if (!list || !list.length) return;
    world.roadClock = (world.roadClock || 0) + dt;
    // (N116: a bore its side has paid to rush goes at the rushed pace; N115: the test's build speed)
    for (const t of list) if (!t.done) advance(world, t, BORE_RATE * dt * PW.tunnels.paceOf(world, netOf(world, t)));
    if (world.roadClock - (world.roadKeptAt || 0) >= KEEP_EVERY) {
      world.roadKeptAt = world.roadClock;
      // (every hull's standing time, kept each look whether a sweep window holds it or not - the hull gate's timeout, clearKeep)
      for (const key of ['tanks', 'mechs']) for (const u of world[key] || []) {
        if (u.dead) { still.delete(u); continue; }
        const s = still.get(u);
        if (!s || Math.abs(u.x - s.x) > Li(4)) still.set(u, { x: u.x, for: 0 }); else s.for += KEEP_EVERY;
      }
      for (const t of list) if (t.done) {
        keep(world, t, world.roadClock); apron(world, t, 'a'); apron(world, t, 'b');
        bedKeep(world, t, false);
        if (!PW.NO_ROAD_CREWS) clearKeep(world, t, KEEP_EVERY);
      }
    }
  }
  // (is (x, y) on a road tunnel's way - for the vehicles' rule: the only tunnel they may enter)
  function onRoad(world, x, y) {
    for (const t of world.roadTunnels || []) if (x >= t.a && x <= t.b && y <= t.floorAt(x) && y > t.floorAt(x) - CLEAR) return t;
    return null;
  }

  PW.roadTunnels = { plan, build, forMountain, step, onRoad, footOf, CLEAR, GRADE, MAX_LEN, BARRICADE_W, PIPE_UNDER };
})();
