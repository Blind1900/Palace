'use strict';
// Ground stability: landslides, cave-ins and avalanches. Ground stands where it rests on what is
// under it; where it reaches out over a void it is held only by the ground beside it, and each kind
// of ground can reach out only so far (its cohesion: soil a few cells, stone a wide span). Ground
// that reaches out further than that breaks loose and falls, and whatever rested on it goes with it.
// Only ground that something disturbed is looked at (a blast, a piece of a building striking it), so
// a mountain stands until it is blown open: then the rock over the hole comes down, the slope above
// it loses its footing, and the slide pours down the mountainside. A blast also shakes the steep
// ground around it, loosening the surface so it slides away.
(function () {
  const PW = window.PW;
  const { M, ID_MASK } = PW;
  const { phase, terrain, breaksTo, cohesion, open } = PW.mat;
  // (the game's scale - pw-core's PW.SCALE: every length and rate in cells is today's over k, sc a
  // float, sci whole cells never under 1; k = 1 as before. The cells a look or a sag works through a
  // tick are budgets over an area - k^2 fewer at the scale, as the same ground is; a shock's energy
  // is a length cubed - its reach the cube root - so k^3 less. What other modules hand in - a
  // blast's energy, PW.mat's cohesion and shake, PW.GRAVITY - is theirs, at the scale already.
  // Not sc in look(), where `sc` is its scan: its reaches are named below)
  const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
  // Solid made things - a building's frame and foundations, a core, a pipe, a tunnel's lining, a
  // ruin lying where it fell - and bedrock: never sheared with the ground as it sags (see sinkOne).
  const RIGID = new Uint8Array(64);
  for (let id = 0; id < 64; id += 1) if (PW.mat.structural[id]) RIGID[id] = 1;
  for (const id of [M.PIPE, M.REINFORCED, M.LINING, M.SLAB, M.COURSE, M.CORE, M.RUIN, M.BEDROCK, M.FOUNDATION,
    M.COVER_ROCK, M.COVER_WOOD, M.COVER_METAL, M.COVER_SAND]) if (id !== undefined) RIGID[id] = 1;

  const SETTLE = 8;          // ticks after a disturbance before the ground there is looked at
  const AGAIN = 20;          // and again this long after, while the slide goes on
  const ROUNDS = 40;         // at most this many looks at one disturbance
  const OVERTIME = 20;       // ...and this many more while its ground is still running off
  const MAX_TALL = sci(1200);   // rows a look at the surface reaches up the face or slope above it
  const QUIET = 3;           // it is let be after this many looks in a row that broke nothing (what
                             // the ground rested on may still be sliding away from under it)
  const RAIN_DEPTH = sc(4);  // ground breaking over a void deeper than this falls as a particle
  // (cells a tick: budgets over an area, k^2 fewer at the scale - the same ground, worked through in
  // as many ticks. A look's is whole: its passes go on from where it stopped, by cell)
  const CELLS_PER_TICK = Math.max(1, Math.round(16000 / (K * K)));   // cells of a look worked through per tick
  const BREAKS_PER_TICK = 1200 / (K * K);   // cells broken loose per tick
  const SAG_LOOKS_PER_TICK = 3000 / (K * K);   // cells about to break, and open cells under them, looked at for a
                                     // hollow to sag into per tick (a great mountain's flank: ten
                                     // thousand of them, over a few ticks)
  const GROW = sci(200);     // rows a look reaches higher when the slide goes on above its box
  const GROW_SIDE = sci(160);   // columns it reaches further out when the slide goes on past its sides
  // (and how near the top of its box, or a side, the slide must reach for that - the side within so
  // far of the surface; the box round what came away its trees and props are looked at in)
  const GROW_NEAR = sc(6), SIDE_NEAR = sc(12), SURFACE_BAND = sc(40);
  const AFTER_SIDE = sci(4), AFTER_UP = sci(400), AFTER_FLORA_UP = sci(40);
  // (a strip of a road's paving this thick or less, with the open air under it, is a shelf: see shelf)
  const SHELF_THICK = sci(2);
  // A cut face stands only so tall: a free face taller than FACE x the ground's cohesion (soil about
  // a metre, rock four or five) fails - a wedge of it comes away, thicker the higher the face
  // stood (WEDGE cells per cell of height over what it can hold), and pours down the slope; the face
  // goes on failing until what fell banks against its foot and buttresses it.
  // (FACE times the cohesion - a length, PW.mat's, at the scale - and WEDGE a cell per cell: ratios)
  const FACE = 4, WEDGE = 0.4, MAX_WEDGE = sc(80);
  // A column of rock standing free - open air on both sides of it - stands only so tall for its
  // width: under four times as tall as it is wide (1 + its cohesion / SLENDER, its cohesion that
  // of the rock at its foot; bands of gravel or clay in it count in its height). A spire or a
  // pillar the blasts round it left taller than that topples, as one solid piece that tips over its
  // foot and breaks up where it lands. (A column standing on earth is the cut faces' business - see
  // FACE. Not where a falling piece of rock landed, nor round what a topple left: one topple never
  // sets off another.)
  // (1 + cohesion / SLENDER is a column's height for its width: the cohesion a length - PW.mat's, at
  // the scale - SLENDER goes over k with it, and the ratio stays)
  const SLENDER = sc(6);
  const SLENDER_MIN = sc(10);   // rows: a column lower than this stands
  const TOPPLE_PIECE = 300 / (K * K);   // cells (an area): a column smaller than this is left to the rest of the rules
  const SPIRE_MAX = 15000 / (K * K);    // cells (an area): (a "column" bigger than this is no column)
  const ROCK = new Uint8Array(64);
  ROCK[M.STONE] = 1; ROCK[M.ORE] = 1;
  const PAVING = new Uint8Array(64);
  PAVING[M.ASPHALT] = 1; PAVING[M.ROADBED] = 1;
  // (and a town's paving - the concrete skin the urban works lay over its ground, two rows deep, no
  // one's (pw-settlements' urbanSkin): no ground of the rules', it was never judged, and a crust of it
  // stood in the air wherever the ground went from under it - 294 cells of it over open air on s3 by
  // minute 15, a roof over the tanks' way and a lip over the men's pits)
  PAVING[M.CONCRETE] = 1;
  const SLENDER_ABOVE = sci(300), SLENDER_SIDE = sci(40);   // how far round a disturbance columns are looked for
  // Ground over a hollow - a cave or a blasted void shut in under a thick cover of ground - does not
  // cave in as a chimney: it sags. The ground over it sinks into it column by column, the most over
  // its middle, out to a bowl wider than the hollow by the angle of draw, with everything standing
  // on it (buildings shear and may give way; trees go down with their foot). It sinks slowly at
  // first, gathers pace and eases off. How far depends on the hollow's size: it sinks by the
  // hollow's volume less what its broken rock bulks up to (BULK), so a great hollow leaves a deep
  // bowl and a small one far down only fills with its own broken roof. A cover thinner than
  // ROOF_THIN caves in instead, opening a sinkhole.
  const ROOF_THIN = sc(10);  // cells of cover
  const DRAW = 0.45;         // tan of the angle of draw (about 24 degrees off the vertical)
  const BULK = 0.25;         // share of a hollow its broken rock fills up
  const HOLLOW_REACH = sci(300);   // cells: a hollow reaching further than this from where it was found
                             // is looked at as it is
  const SAG_CELLS = 30000 / (K * K);   // cells moved per tick, at most, by all the sags under way (a budget)
  // (an area: whole - its queue is made this long)
  const HOLLOW_MAX = Math.max(1, Math.round(30000 / (K * K)));   // cells: a hollow bigger than this is looked at as it is
  const BORE = PW.FLAG.HOLLOW || 0;   // (the open inside of a supply line's bore: see findHollow)
  // Broken rock takes up about a third more room than it did whole, so a hollow under a cover
  // more than CHOKE times its own height fills with its own broken roof before anything shows at
  // the surface: it chokes (the fill goes in a share a tick).
  const CHOKE = 3, FILL_PER_TICK = 1500 / (K * K);
  // (a shock's energy is a length cubed - its size, the cube root, a reach in cells: k^3 less)
  const SHOCK_MIN = 6000 / (K * K * K);   // a shock weaker than this is felt by nothing (a few pebbles landing)
  const SHOCK_FULL = sc(48);  // cells: a shock this size shakes at full power
  const STIR_FELT = 0.12;    // a shake felt this hard (times how loose the stuff is) stirs a heap
  const SLIDE_SPEED = sc(40);   // cells a second ground breaking loose comes down at, for its shock
  const SHOCK_EVERY = 6;     // ticks between gathering up the strikes of flying debris
  // (round a shake, every so many columns, a box of the heaps is stirred: its stride and reach; how
  // deep the steep ground ravels, at the most)
  const STIR_EVERY = sci(8), STIR_SIDE = sci(4), STIR_UP = sci(12), STIR_DOWN = sci(24), RAVEL = sc(7);
  // A shock's vibration runs on through the ground as a wave, far beyond where it stirs the heaps
  // (see shake): where it passes, the loose top of the ground shivers - its grains hop a cell or
  // two and settle back - the more the nearer the shock and the looser the stuff.
  const WAVE_SPEED = sc(1400);   // cells/s the shiver runs out at (about 100 m/s, as in loose ground)
  const WAVE_REACH = 12;     // times a shock's size (the cube root of its energy) the wave carries
  const WAVE_MIN = sc(24);   // a shock smaller than this sends out no wave to see
  // (grains along the top of the ground - a line: k fewer at the scale)
  const WAVE_HOPS = 120 / K; // grains a tick, at most, all the waves together set hopping
  // (shocks this near - and a wave not yet run this far past its start - run out as one; the heap
  // over the ground's line a wave looks up through; a grain's hop, cells/s: up, more the harder
  // shaken, and sideways)
  const WAVE_JOIN = sc(120), WAVE_JOIN_RUN = sc(60), HEAP_UP = sc(60);
  const HOP_UP = sc(18), HOP_MORE = sc(24), HOP_SIDE = sc(12);
  const WAVE_MAX = 24;       // waves running at once, at most
  const FAR = 0xffff;

  function createStability(world, particles) {
    const { mat, width: W, height: H } = world;
    const F = PW.PARTICLE;
    // (and those kept only once something happens, on it from the start - see pw-core's createWorld)
    const stats = { regions: 0, looked: 0, broken: 0, loosened: 0,
      choked: undefined, hollowMs: undefined, hollowN: undefined, hollowOpen: undefined, maxMs: undefined, maxStage: undefined,
      maxMs2: undefined, maxStage2: undefined,
      ms: undefined, panelsDropped: undefined, recent: undefined, ruinsLoosened: undefined, sagMs: undefined, sagOverMax: undefined,
      sags: undefined, shivered: undefined, shocks: undefined, stage: undefined, toppled: undefined, topples: undefined };
    const pending = [];
    let tick = 0;
    // THREE LAYERS (the user's, 12-11): made for a BACK grid - the buildings behind the street - it
    // looks after their ruins and the panels they came down with, held by what is solid in the middle
    // (MID: the world's cells the grid lies over) as by their own grid's: a ruin lying on the middle's
    // ground is held, a bit of it left over open air in both comes down. (No ground of its own to
    // judge: the middle's is the world's stability's.)
    const MID = world.isBackGrid === true ? Object.getPrototypeOf(world).mat : null;
    // (its ruins: a back grid's own list - the world's are the middle's, never looked at or forgotten
    // from behind the street)
    const ruinList = () => (MID !== null && !Object.prototype.hasOwnProperty.call(world, 'ruins') ? undefined : world.ruins);

    // Ground that can break loose: natural or made ground no building or tunnel owns.
    const breakable = (i, x, y) => {
      const id = mat[i] & ID_MASK;
      return terrain[id] && phase[id] === PW.PHASE.SOLID && cohesion[id] < 255 && !PW.getOwner(world, x, y);
    };
    // (a road's paving - asphalt, its bed, no one's - stands as it is laid, as a building's steel
    // does, reaching out over a cut or a portal as the road was made; but a piece of it left hanging
    // in the open, joined to nothing that stands - laid on a heap that has gone from under it -
    // comes down: nothing floats. It is judged by the last pass only, what holds is followed out
    // through it, and it anchors nothing by itself. Judging every paving cell's reach as ground's
    // broke roads at the portals into holes nothing mends, and slowed the roads' long suites)
    const paving = (i, x, y) => PAVING[mat[i] & ID_MASK] === 1 && !PW.getOwner(world, x, y);
    // (and a strip of it a cell or two thick with the open air under it - left as a shelf where the
    // ground went from under the road after it was laid, joined at one end - reaches out over the
    // void only as far as its cohesion, as ground does: the rest of it comes down. A road's own
    // thickness - its bed, the made ground under it - over a portal or a cut stands as laid; a
    // span flagged a BRIDGE is the road's crossing, never judged)
    const BRIDGE = PW.FLAG.BRIDGE || 0;
    const shelf = (i, x, y) => {
      if (!paving(i, x, y) || (BRIDGE && (PW.getFlags(world, x, y) & BRIDGE))) return false;
      let top = y, bottom = y;
      while (top > 1 && y - top < SHELF_THICK && phase[mat[(top - 1) * W + x] & ID_MASK] === PW.PHASE.SOLID) top -= 1;
      while (bottom < H - 2 && bottom - y < SHELF_THICK && phase[mat[(bottom + 1) * W + x] & ID_MASK] === PW.PHASE.SOLID) bottom += 1;
      if (bottom - top + 1 > SHELF_THICK) return false;
      const j = (bottom + 1) * W + x;
      return open[mat[j] & ID_MASK] === 1 && !holds(j, x, bottom + 1);
    };
    const reaches = (i, x, y) => breakable(i, x, y) || (PAVING[mat[i] & ID_MASK] === 1 && shelf(i, x, y));
    const judged = (i, x, y) => breakable(i, x, y) || paving(i, x, y);
    // A cell that bears weight: anything solid or heaped (a building, rubble, ground), or a propped
    // tunnel (its timbering holds its roof up). Air, gas and water do not.
    // (open sky above the ground is never a tunnel, so its flags are not looked up)
    const bears = (i, x, y) => phase[mat[i] & ID_MASK] >= PW.PHASE.POWDER
      || (y > world.groundTop[x] && open[mat[i] & ID_MASK] && (PW.getFlags(world, x, y) & PW.FLAG.TUNNEL) !== 0);
    // What holds solid ground up: solid ground, a structure, a propped tunnel - never a heap of
    // loose rubble or earth, which slides out from under it.
    const holds = (i, x, y) => phase[mat[i] & ID_MASK] === PW.PHASE.SOLID
      || (y > world.groundTop[x] && open[mat[i] & ID_MASK] && (PW.getFlags(world, x, y) & PW.FLAG.TUNNEL) !== 0);
    // Open sky a face of ground stands free against (a cave's walls and roof are held by the rock
    // round them - see reach - and a tunnel's or a building's by their props).
    const free = (x, y) => {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || y >= world.groundTop[x] || !open[mat[y * W + x] & ID_MASK]) return false;
      const o = PW.getOwner(world, x, y);
      return !(o > 0 && o < 50000);
    };

    // Work out, for every bearing cell in the box, how far it reaches out from where its load goes
    // straight down to the ground: 0 for a cell standing on a column of ground, k for a cell k
    // cells out along an overhang (a cell resting on an overhang reaches as far out as it does).
    // Ground reaching further than its cohesion breaks loose.
    // A look is worked through a few rows a tick, from the bottom of the box up; it returns the
    // number of cells that broke loose once it reaches the top, or -1 while it is still going.
    function look(region) {
      if (!region.scan) {
        const x0 = Math.max(2, region.x0), x1 = Math.min(W - 3, region.x1);
        let top = region.y1;
        for (let x = x0; x <= x1; x += 1) top = Math.min(top, world.groundTop[x]);
        // (from the disturbance up - at the surface, all the way up the face or slope over it;
        // underground, further up round by round while the slide reaches the top of the box - but
        // never above the surface)
        const y0 = Math.max(2, top - 2, region.atSurface ? Math.min(region.y0, region.y1 - MAX_TALL) : region.y0), y1 = Math.min(H - 3, region.y1);
        const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
        // (a box with nothing in it - a disturbance off the world's edge, or one whose top the surface has come down past (a blast
        // that dug its column below the box's bottom): nothing to look at. Made anyway, its arrays' length came out negative and the
        // whole step threw - s11 at minute 17 on 6b65013, the 45-min reruns, every tick after)
        if (bw <= 0 || bh <= 0) { stats.emptyBoxes = (stats.emptyBoxes || 0) + 1; return 0; }
        // (rr: for the row being worked, whether each cell reaches - asked once a cell, for the
        // first pass and the last: it looks up the cell's owner, and a box is tens of thousands)
        // (and what its later stages keep on it, on it from the start: one shape - see pw-core's
        // createWorld)
        // (hr, hb: whether each cell of the row being worked, and of the row under it, holds -
        // asked once a cell, not five times over the row's passes)
        region.scan = { x0, x1, y0, y1, bw, bh, top, y: y1, reach: new Uint16Array(bw * bh).fill(FAR), out: [], rr: new Uint8Array(bw), ob: new Uint8Array(bw),
          hr: new Uint8Array(bw), hb: new Uint8Array(bw),
          faceY: undefined, faces: undefined, linked: undefined, queue: undefined, head: undefined, seedK: undefined, finK: undefined,
          held: undefined, fresh: false, sagging: undefined, done: undefined, slender: undefined, slenderDone: undefined };
      }
      stats.stage = `scan ${region.scan.bw}x${region.scan.bh}`;
      const { x0, x1, y0, y1, bw, bh, reach, out, rr, ob } = region.scan;
      let { hr, hb } = region.scan;
      // (the row under the first one worked this tick, as it is now: the world has moved since)
      if (region.scan.y >= y0 && region.scan.y < y1) {
        const yb = region.scan.y + 1;
        for (let x = x0; x <= x1; x += 1) hb[x - x0] = holds(yb * W + x, x, yb) ? 1 : 0;
      }
      let budget = CELLS_PER_TICK;
      for (; region.scan.y >= y0 && budget > 0; region.scan.y -= 1, budget -= bw) {
        const y = region.scan.y;
        const row = (y - y0) * bw;
        for (let x = x0; x <= x1; x += 1) hr[x - x0] = holds(y * W + x, x, y) ? 1 : 0;
        for (let x = x0; x <= x1; x += 1) {
          const i = y * W + x;
          if (!bears(i, x, y)) { rr[x - x0] = 0; ob[x - x0] = 0; continue; }
          const r = reaches(i, x, y) ? 1 : 0;
          rr[x - x0] = r;
          // (a building's own cell - see the side pass; a town's plate is ground, not a building here)
          const o = r ? 0 : PW.getOwner(world, x, y), ob1 = o > 0 && o < 50000 ? world.buildings && world.buildings[o - 1] : null;
          ob[x - x0] = ob1 && !ob1.plate && ob1.type !== 'plate' ? 1 : 0;
          // (the box's bottom row, its sides where ground carries on beyond them, and anything not
          // ground, stand on their own)
          const edge = (x === x0 && bears(i - 1, x - 1, y)) || (x === x1 && bears(i + 1, x + 1, y));
          if (y === y1 || edge || !r) { reach[row + x - x0] = 0; continue; }
          const below = y + 1 <= y1 ? reach[row + bw + x - x0] : 0;
          if (below !== FAR && hb[x - x0]) reach[row + x - x0] = below;
        }
        // Along the row both ways: a cell held from the side by solid ground reaches one further
        // than its holder. (Not by a building: its walls and frame bear what rests on them, but ground
        // against their side is not held up by them - earth does not cling to a wall. A town's plate is
        // the middle's engineered ground, the user's 12-12, a retaining wall: a bank leans on it. A curtain of fill
        // and loose stone glued to a ruined building's steel hung a row or two over the street's floor,
        // too low to pass under: s7 round 2 at 7298123, fifteen men held by it)
        for (let pass = 0; pass < 2; pass += 1) {
          const step = pass ? -1 : 1;
          for (let k = 0; k < bw; k += 1) {
            const x = pass ? x1 - k : x0 + k, prev = x - step;
            if (prev < x0 || prev > x1) continue;
            const here = row + x - x0, there = row + prev - x0;
            if (reach[there] === FAR || !hr[x - x0] || !hr[prev - x0] || ob[prev - x0]) continue;
            if (reach[there] + 1 < reach[here]) reach[here] = reach[there] + 1;
          }
        }
        // What reaches out too far breaks (and holds nothing up any more).
        for (let x = x0; x <= x1; x += 1) {
          const here = row + x - x0, i = y * W + x;
          if (!rr[x - x0] || !hr[x - x0]) continue;
          if (reach[here] > cohesion[mat[i] & ID_MASK]) { out.push(i); reach[here] = FAR; }
        }
        // (this row is the next one's row under it)
        const t = hb; hb = hr; hr = t;
      }
      region.scan.hr = hr; region.scan.hb = hb;
      if (region.scan.y >= y0) return -1;
      stats.stage = `faces ${bw}x${bh}`;
      // Faces cut too tall fail (see FACE): a wedge comes away from each, thickest at the top.
      if (region.scan.faceY === undefined) region.scan.faceY = y0;
      if (region.scan.faceY < y1) {
        let budget = CELLS_PER_TICK;
        for (; region.scan.faceY < y1 && budget > 0; region.scan.faceY += 1, budget -= bw) {
          const y = region.scan.faceY;
          for (let x = x0 + 1; x < x1; x += 1) {
            const k = (y - y0) * bw + x - x0, i = y * W + x;
            if (reach[k] === FAR || !holds(i, x, y) || !breakable(i, x, y)) continue;
            const hc = FACE * cohesion[mat[i] & ID_MASK];
            for (let d = -1; d <= 1; d += 2) {
              if (!free(x + d, y)) continue;
              // (how far the face drops below it, steeper than about 72° - it may lean a little:
              // the open air is followed down a line one cell out for every three down)
              let depth = 0;
              while (depth <= hc + MAX_WEDGE / WEDGE && free(x + d * (1 + Math.floor((depth + 1) / 3)), y + 1 + depth)) depth += 1;
              if (depth <= hc) continue;
              const wedge = Math.min(MAX_WEDGE, 1 + Math.floor((depth - hc) * WEDGE));
              for (let w = 0; w < wedge; w += 1) {
                const wx = x - d * w, kk = k - d * w;
                if (wx <= x0 || wx >= x1) break;
                const j = y * W + wx;
                if (reach[kk] === FAR || !holds(j, wx, y) || !breakable(j, wx, y)) break;
                out.push(j); reach[kk] = FAR;
                region.scan.faces = (region.scan.faces || 0) + 1;
              }
              break;
            }
          }
        }
        if (region.scan.faceY < y1) return -1;
      }
      // Nothing is left hanging cut off: solid ground is followed out from what anchors it (the
      // ground under the box, ground carrying on past its sides, buildings, propped tunnels),
      // through solid ground only; any ground it does not reach - an island left by the slide, a
      // block resting on loose rubble - comes down too.
      // (its passes over the box - finding what anchors, following it out, gathering what it did not
      // reach - are worked through CELLS_PER_TICK cells a tick between them, like the scan)
      stats.stage = `link ${bw}x${bh}`;
      const sc = region.scan, n = bw * bh;
      // (held: what was solid ground as the box was first followed out - ground laid in it after, as
      // the works pack a building's new bed while the look goes on over a few ticks, was never followed
      // out, and is not what this look judges: the box is looked at afresh for it - see fresh)
      if (!sc.linked) { sc.linked = new Uint8Array(n); sc.held = new Uint8Array(n); sc.queue = []; sc.head = 0; sc.seedK = 0; sc.finK = 0; }
      const { linked, queue, held } = sc;
      let left = CELLS_PER_TICK;
      if (sc.seedK < n) {
        const end = Math.min(n, sc.seedK + left);
        left -= end - sc.seedK;
        for (let k = sc.seedK; k < end; k += 1) {
          const x = x0 + (k % bw), y = y0 + ((k / bw) | 0), i = y * W + x;
          const h = holds(i, x, y);
          if (h) held[k] = 1;
          if (reach[k] === FAR || !h) continue;
          if (y === y1 || x === x0 || x === x1 || !judged(i, x, y)) { linked[k] = 1; queue.push(k); }
        }
        sc.seedK = end;
        if (sc.seedK < n || left <= 0) return -1;
      }
      if (sc.head < queue.length) {
        while (sc.head < queue.length && left > 0) {
          const k = queue[sc.head++];
          left -= 4;
          const kx = k % bw;
          // (over, under, left, right - in that order, no list made for them)
          for (let q = 0; q < 4; q += 1) {
            const j = q === 0 ? k - bw : q === 1 ? k + bw : q === 2 ? (kx > 0 ? k - 1 : -1) : (kx < bw - 1 ? k + 1 : -1);
            if (j < 0 || j >= n || linked[j] || reach[j] === FAR) continue;
            const x = x0 + (j % bw), y = y0 + ((j / bw) | 0);
            if (!holds(y * W + x, x, y)) continue;
            linked[j] = 1; queue.push(j);
          }
        }
        if (sc.head < queue.length || left <= 0) return -1;
      }
      if (sc.finK < n) {
        const end = Math.min(n, sc.finK + left);
        for (let k = sc.finK; k < end; k += 1) {
          if (linked[k] || reach[k] === FAR) continue;
          const x = x0 + (k % bw), y = y0 + ((k / bw) | 0), i = y * W + x;
          if (holds(i, x, y) && judged(i, x, y)) {
            // (laid since: a re-founded tower's bed packed down to the rock under a crater, k = 1 seed
            // 7, half laid as the look followed the box out - 5000 cells of it broke loose as cut off)
            if (!held[k]) { sc.fresh = true; continue; }
            out.push(i); reach[k] = FAR;
          }
        }
        sc.finK = end;
        if (sc.finK < n) return -1;
        // (from the bottom up, so each comes away from under what rested on it)
        out.sort((a, b) => b - a);
        return -1;
      }
      // (what broke loose comes away a share at a time, from the bottom up)
      stats.stage = `break ${out.length}`;
      if (region.scan.done === undefined) {
        // (what would break over a hollow under a thick cover is left to it to sag - see ROOF_THIN:
        // looked at SAG_LOOKS_PER_TICK cells a tick)
        if (out.length) {
          const t0 = performance.now();
          const s = region.scan.sagging;
          stats.stage = s ? `sag over ${out.length}` : `sag start ${out.length}`;
          if (!s) region.scan.sagging = sagOverStart(out);
          else sagOverStep(s, SAG_LOOKS_PER_TICK);
          stats.sagOverMax = Math.max(stats.sagOverMax || 0, performance.now() - t0);
          if (!s || s.k < s.kept.length || s.found) return -1;
          const kept = sagOverFinish(s); out.length = 0; for (const i of kept) out.push(i);
          region.scan.sagging = null;
        }
        region.scan.done = 0; stats.looked += bw * bh;
      }
      const until = Math.min(out.length, region.scan.done + BREAKS_PER_TICK);
      // (still ground that can break: something else - a rising core, a landing piece - may have
      // taken the cell since it was looked at)
      // (and not ground laid there since the box was followed out: see held)
      const heldThen = region.scan.held;
      for (; region.scan.done < until; region.scan.done += 1) {
        const i = out[region.scan.done], x = i % W, y = (i / W) | 0;
        if (heldThen && !heldThen[(y - y0) * bw + x - x0]) { region.scan.fresh = true; continue; }
        if (judged(i, x, y)) breakLoose(x, y, mat[i]);
      }
      if (region.scan.done < out.length) return -1;
      // Slender columns (see SLENDER), where ground just broke away - round it and up over it: row
      // by row from the top, each run of natural ground with open air at both its ends stands as
      // tall as the free run over it plus one; where one standing on rock stands taller than its
      // width allows, what is over it comes down.
      if (out.length && !region.noTopple && !region.scan.slenderDone) {
        if (!region.scan.slender) {
          let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
          for (const i of out) { const x = i % W, y = (i / W) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
          region.scan.slender = { y: Math.max(y0, by0 - SLENDER_ABOVE), sx0: Math.max(x0, bx0 - SLENDER_SIDE), sx1: Math.min(x1, bx1 + SLENDER_SIDE),
            sy1: Math.min(y1, by1 + 2), prev: [], bases: new Map() };
        }
        const sl = region.scan.slender, { sx0, sx1 } = sl;
        stats.stage = `slender ${sx1 - sx0 + 1}x${sl.sy1 - sl.y + 1}`;
        let budget = CELLS_PER_TICK;
        for (; sl.y <= sl.sy1 && budget > 0; sl.y += 1, budget -= sx1 - sx0 + 1) {
          const y = sl.y, row = (y - y0) * bw, runs = [];
          // (natural ground - a building's walls are its own business, and a ruin or a heap is what
          // came down already - measured through its bands of gravel and clay; only a column
          // standing on rock topples, earth's faces are the face rule's)
          const stands = (x) => {
            const i = y * W + x;
            return reach[row + x - x0] !== FAR && (mat[i] & ID_MASK) !== M.RUIN && breakable(i, x, y);
          };
          for (let x = sx0; x <= sx1; x += 1) {
            if (!stands(x)) continue;
            const a = x;
            while (x + 1 <= sx1 && stands(x + 1)) x += 1;
            const b = x;
            // (open at both ends: a heap of rubble banked against it holds nothing up)
            const free = a > sx0 && b < sx1 && !holds(y * W + a - 1, a - 1, y) && !holds(y * W + b + 1, b + 1, y);
            const run = { a, b, free, up: 1, key: y * W + a, capped: !free };
            for (const r of sl.prev) {
              if (r.b < a || r.a > b) continue;
              if (!r.free || r.capped) run.capped = true;
              else if (r.up + 1 > run.up) { run.up = r.up + 1; run.key = r.key; }
            }
            if (run.free && !run.capped && run.up >= SLENDER_MIN) {
              const id = mat[y * W + ((a + b) >> 1)] & ID_MASK;
              if (ROCK[id] && run.up > (1 + cohesion[id] / SLENDER) * (b - a + 1)) sl.bases.set(run.key, { y, a, b });
            }
            runs.push(run);
          }
          sl.prev = runs;
        }
        if (sl.y <= sl.sy1) return -1;
        // (each column comes down from the lowest row it is too slender at - once for a
        // disturbance: what is left of a column that went over is the slide's to settle)
        for (const base of sl.bases.values()) topple(base, region.scan, region);
        if (sl.bases.size) region.noTopple = true;
        region.scan.slenderDone = true;
      }
      // (a slide that reached the top of the box goes on above it: the next look reaches higher;
      // one running down the surface that reached a side reaches further out, so it never stops at
      // a straight seam - a cave-in underground stays the chimney it is)
      if (out.some((i) => ((i / W) | 0) < y0 + GROW_NEAR) && y0 > region.scan.top) region.y0 -= GROW;
      const surface = (i) => ((i / W) | 0) < world.groundTop[i % W] + SURFACE_BAND;
      if (region.atSurface && out.some((i) => i % W < x0 + SIDE_NEAR && surface(i))) region.x0 = Math.max(2, region.x0 - GROW_SIDE);
      if (region.atSurface && out.some((i) => i % W > x1 - SIDE_NEAR && surface(i))) region.x1 = Math.min(W - 3, region.x1 + GROW_SIDE);
      // A slide shakes the ground around it in its turn: its mass coming down (the rock that rains
      // down adds its own strikes where it lands). Trees and plants on the ground that came away
      // come down with it, and so do boulders and cover that lost their footing.
      stats.stage = `after ${out.length}`;
      if (out.length) {
        // (the last few looks that broke ground, for the tests)
        (stats.recent || (stats.recent = [])).push({ tick, box: [x0, y0, x1, y1], broke: out.length, faces: region.scan.faces || 0 });
        if (stats.recent.length > 30) stats.recent.shift();
        let sx = 0, sy = 0, bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
        for (const i of out) {
          const x = i % W, y = (i / W) | 0;
          sx += x; sy += y;
          if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y;
        }
        // (its cells - an area, k^2 fewer - times its speed squared, k^2 less: once k more is a
        // length cubed again, as a shock's energy is)
        shock(sx / out.length, sy / out.length, out.length * SLIDE_SPEED * SLIDE_SPEED / 40 * K);
        const box = { x0: bx0 - AFTER_SIDE, y0: by0 - AFTER_UP, x1: bx1 + AFTER_SIDE, y1: by1 + AFTER_SIDE };
        if (PW.flora) PW.flora.afterBlast(world, particles, box, null, { x0: box.x0, y0: by0 - AFTER_FLORA_UP, x1: box.x1, y1: box.y1 });
        if (PW.props) PW.props.afterBlast(world, particles, box);
      }
      // (and the ruins in and over it, and their panels: see panels)
      loose(x0, region.scan.top - PANEL_UP, x1, y1);
      // (ground laid in it while it was looked at: looked at again, as it now is - see held)
      if (region.scan.fresh) disturb(x0, y0, x1, y1);
      region.scan = null;
      return out.length;
    }
    // ---- Slender columns (see SLENDER) -------------------------------------------------------------
    // A column too slender for its ground, from the run [a..b] of row y up, goes over as one solid
    // piece over the edge of its foot it leans towards - at the start of the next tick (lifting it
    // out is the falling pieces' work, not this look's).
    const toppling = [];
    function topple(base, scan, region) {
      const { x0, y0, bw, reach } = scan;
      const seen = new Set(), cells = [], stack = [];
      for (let x = base.a; x <= base.b; x += 1) { const i = base.y * W + x; seen.add(i); stack.push(i); }
      while (stack.length && cells.length <= SPIRE_MAX) {
        const i = stack.pop();
        cells.push(i);
        // (down too, short of its foot: a ledge of it may hang below a part of it)
        for (const j of [i - W, i - 1, i + 1, i + W]) {
          const jx = j % W, jy = (j / W) | 0;
          if (seen.has(j) || jy > base.y || jy < y0 || jx < x0 || jx >= x0 + bw) continue;
          seen.add(j);
          if (reach[(jy - y0) * bw + jx - x0] !== FAR && (mat[j] & ID_MASK) !== M.RUIN && breakable(j, jx, jy)) stack.push(j);
        }
      }
      if (cells.length > SPIRE_MAX || cells.length < TOPPLE_PIECE || !world.fragments) return;
      for (const i of cells) reach[(((i / W) | 0) - y0) * bw + (i % W) - x0] = FAR;
      let sx = 0;
      for (const i of cells) sx += i % W;
      const lean = sx / cells.length - (base.a + base.b) / 2;
      const dir = Math.abs(lean) > 0.5 ? Math.sign(lean) : (PW.hash2(base.a, base.y) & 1 ? 1 : -1);
      toppling.push({ cells, owner: 0, pivot: { x: dir > 0 ? base.b + 1 : base.a, y: base.y + 1 }, base: base.y + 1, dir, omega: dir * 0.05 });
      stats.toppled = (stats.toppled || 0) + 1;
      // (the last few, for the tests)
      (stats.topples || (stats.topples = [])).push({ tick, x: base.a, y: base.y, w: base.b - base.a + 1, cells: cells.length, rounds: region.rounds });
      if (stats.topples.length > 20) stats.topples.shift();
    }
    function goOver() {
      const spire = toppling.shift();
      spire.cells = spire.cells.filter((i) => (mat[i] & ID_MASK) !== M.RUIN && breakable(i, i % W, (i / W) | 0));
      if (spire.cells.length < TOPPLE_PIECE) return;
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      for (const i of spire.cells) { const x = i % W, y = (i / W) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
      world.fragments.spawn(spire);
      stats.broken += spire.cells.length;
      // (what stood round its foot is looked at again - but nothing topples for it)
      disturb(bx0, by0, bx1, by1 + sci(8), { noTopple: true });
    }
    // (a piece of rock is still coming down: the ground where it lands is yet to be looked at)
    const stillFalling = () => !!world.fragments && world.fragments.list.some((p) => !p.owner && !p.flora);

    // ---- Sags (see ROOF_THIN) --------------------------------------------------------------------
    const sags = [];
    const inSag = (x, y) => sags.some((s) => x >= s.x0 && x <= s.x1 && y <= s.yBottom && y >= s.yTop);
    const tunnelAt = (x, y) => (PW.getFlags(world, x, y) & PW.FLAG.TUNNEL) !== 0;
    // Of the cells about to break, those over a hollow shut in under a thick cover are left to
    // that hollow's sag (started here), as is whatever lies in a sag already under way. Returns the
    // cells that break as they would.
    const queue = new Int32Array(HOLLOW_MAX + 8);
    // (in steps: started over the whole list - what is not in a sag already, and one marker for
    // every open space looked at - then its cells looked at a share a tick, by the open cells their
    // hollows took looking through, then what is left)
    function sagOverStart(out) {
      const kept = out.filter((i) => !inSag(i % W, (i / W) | 0));
      if (!kept.length) return { kept, k: 0, box: null, started: false };
      // (one marker for every open space looked at here - the cells over a crater open to the sky
      // are many, and each is looked at once - over the cells about to break and round them as far
      // as a hollow may reach)
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      for (const i of kept) { const x = i % W, y = (i / W) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
      const box = { x0: Math.max(1, bx0 - HOLLOW_REACH), y0: Math.max(1, by0 - 2), x1: Math.min(W - 2, bx1 + HOLLOW_REACH), y1: Math.min(H - 2, by1 + HOLLOW_REACH) };
      box.w = box.x1 - box.x0 + 1;
      box.mark = new Uint8Array(box.w * (box.y1 - box.y0 + 1));
      return { kept, k: 0, box, started: false };
    }
    // (a great hollow found is set sagging the tick after: the looking and the setting each a tick's work)
    function sagOverStep(s, budget) {
      const { kept, box } = s;
      if (s.found) { budget -= s.found.size; if (startSag(s.found)) s.started = true; s.found = null; }
      for (; s.k < kept.length && budget > 0; s.k += 1, budget -= 1) {
        const i = kept[s.k], x = i % W, y = (i / W) | 0, j = i + W;
        if (y + 2 >= H || box.mark[(y + 1 - box.y0) * box.w + x - box.x0] || !open[mat[j] & ID_MASK] || y + 1 <= world.groundTop[x] || tunnelAt(x, y + 1) || (PW.getFlags(world, x, y + 1) & BORE)) continue;
        const t0 = performance.now();
        const hollow = findHollow(x, y + 1, box);
        const ms = performance.now() - t0;
        if (ms > (stats.hollowMs || 0)) { stats.hollowMs = ms; stats.hollowN = hollow.size; stats.hollowOpen = hollow.open; }
        budget -= hollow.size;
        if (hollow.open) continue;
        if (hollow.size > SAG_LOOKS_PER_TICK) { s.found = hollow; s.k += 1; return; }
        if (startSag(hollow)) s.started = true;
      }
    }
    const sagOverFinish = (s) => (s.started ? s.kept.filter((i) => !inSag(i % W, (i / W) | 0)) : s.kept);
    // The hollow open cell (x, y) is part of: the open cells joined to it under the ground line -
    // not a tunnel (its timbering holds its roof up), a building's rooms, nor the bore of a supply
    // line (open inside its steel casing). `open` when it opens
    // to the sky (an overhang, a crater: that is the ordinary breaking's) or reaches too far.
    // (each column's top kept by column over the box while it is looked through - a Map of them made
    // for a hollow shut in, and the columns it took cleared again for the next)
    const NO_TOP = 0x7fffffff;
    function findHollow(sx, sy, box) {
      const { mark, w, x0: ox, y0: oy, x1: ex, y1: ey } = box;
      const tops = box.tops || (box.tops = new Int32Array(w).fill(NO_TOP));
      let n = 0, minX = sx, maxX = sx, maxY = sy, isOpen = false;
      mark[(sy - oy) * w + sx - ox] = 1; queue[n++] = sy * W + sx;
      const visit = (nx, ny) => {
        if (nx < ox || ny < oy || nx > ex || ny > ey) { isOpen = true; return; }
        const k = (ny - oy) * w + nx - ox;
        if (mark[k]) return;
        mark[k] = 1;
        if (!open[mat[ny * W + nx] & ID_MASK]) return;
        const o = PW.getOwner(world, nx, ny);
        // (a building's rooms, a tunnel, a supply line's bore - open inside its casing - are no
        // hollow in the ground)
        if (tunnelAt(nx, ny) || (o > 0 && o < 50000) || (PW.getFlags(world, nx, ny) & BORE) !== 0) return;
        if (n >= HOLLOW_MAX) { isOpen = true; return; }
        queue[n++] = ny * W + nx;
      };
      for (let q = 0; q < n && !isOpen; q += 1) {
        const i = queue[q], x = i % W, y = (i / W) | 0;
        if (y <= world.groundTop[x]) { isOpen = true; break; }
        if (y < tops[x - ox]) tops[x - ox] = y;
        if (x < minX) minX = x; if (x > maxX) maxX = x; if (y > maxY) maxY = y;
        visit(x + 1, y); visit(x - 1, y); visit(x, y + 1); visit(x, y - 1);
      }
      // (a hollow's columns run on unbroken: it is one piece)
      const top = isOpen ? null : new Map();
      for (let x = minX; x <= maxX; x += 1) { if (top && tops[x - ox] !== NO_TOP) top.set(x, tops[x - ox]); tops[x - ox] = NO_TOP; }
      return { cells: isOpen ? null : queue.slice(0, n), open: isOpen, size: n, minX, maxX, maxY, top };
    }
    // Set the ground over a hollow sagging into it - or, too small a hollow for it to show at the
    // surface (see CHOKE), let it fill with its own broken roof. False for a cover thin enough to
    // cave in.
    function startSag(h) {
      let cover = 0, slip = 0, roofTop = Infinity;
      for (const [x, y] of h.top) { cover += y - world.groundTop[x]; slip += y; if (y < roofTop) roofTop = y; }
      cover /= h.top.size; slip = Math.round(slip / h.top.size);
      if (cover < ROOF_THIN) return false;
      const xc = (h.minX + h.maxX) / 2, reach = (h.maxX - h.minX + 1) / 2 + cover * DRAW + sc(4);
      // (what it fills with: the ground over it, broken and packed down under the weight on it -
      // loose stone would hold nothing up)
      const mx = Math.round(xc), roof = mat[((h.top.get(mx) ?? slip) - 1) * W + mx] & ID_MASK;
      const loose = breaksTo[roof] || M.LOOSE_STONE, rubble = PW.mat.settlesTo[loose] || M.GRAVEL;
      const fill = h.cells.sort().reverse();   // (deepest first)
      // (a bowl of cos^2 across 2 x reach holds reach cells of sinking per cell of its depth)
      // (its depth, a length: under a cell and a half at k = 1)
      if (h.cells.length * (1 - BULK) / reach < sc(1.5) || cover > CHOKE * (h.maxY - roofTop + 1)) {
        // (it chokes: the hollow is left to fill with its broken roof, a share a tick)
        sags.push({ choke: true, x0: h.minX, x1: h.maxX, yTop: roofTop - sc(30), yBottom: h.maxY, fill, filled: 0, rubble });
        stats.choked = (stats.choked || 0) + 1;
        return true;
      }
      const x0 = Math.max(2, Math.floor(xc - reach)), x1 = Math.min(W - 3, Math.ceil(xc + reach));
      // (a column with a tunnel in it is held up by the tunnel's timbering)
      const segs = PW.tunnels ? PW.tunnels.state(world).segments.filter((g) => g.x1 >= x0 && g.x0 <= x1 && g.y0 <= h.maxY) : [];
      const target = new Float32Array(x1 - x0 + 1), hold = sc(4);
      let sum = 0;
      for (let k = 0; k < target.length; k += 1) {
        const x = x0 + k, d = Math.abs(x + 0.5 - xc) / reach;
        const held = segs.some((g) => x >= g.x0 - hold && x <= g.x1 + hold && g.y1 + hold >= world.groundTop[x] && g.y0 - hold <= slip);
        target[k] = d < 1 && !held ? Math.cos(d * Math.PI / 2) ** 2 : 0;
        sum += target[k];
      }
      const depth = h.cells.length * (1 - BULK) / Math.max(1, sum);
      for (let k = 0; k < target.length; k += 1) target[k] = Math.round(target[k] * depth);
      const plants = (world.flora || []).filter((r) => r.anchorX >= x0 && r.anchorX <= x1 && !r.fallen);
      const owners = (world.buildings || []).filter((b) => b.body.right >= x0 && b.body.left <= x1).map((b) => b.id);
      sags.push({ x0, x1, yTop: -Infinity, yBottom: h.maxY, slip, target, done: new Int32Array(target.length), hollow: new Set(h.cells), fill, filled: 0,
        rubble, age: 0, T: Math.min(9, 1.5 + depth / sc(10)), plants, owners });
      stats.sags = (stats.sags || 0) + 1;
      return true;
    }
    // The sags under way sink a little further each tick, along a smooth curve (slow, faster, slow),
    // as far as the budget lets them.
    function stepSags(dt) {
      let budget = SAG_CELLS;
      // (the broken rock going into a hollow, a share a tick: true once it is full)
      const fillIn = (s) => {
        let left = FILL_PER_TICK;
        while (s.filled < s.fill.length && left > 0) {
          const i = s.fill[s.filled++];
          if ((!s.hollow || s.hollow.has(i)) && open[mat[i] & ID_MASK]) { PW.set(world, i % W, (i / W) | 0, s.rubble); left -= 1; }
        }
        return s.filled >= s.fill.length;
      };
      for (let n = sags.length - 1; n >= 0; n -= 1) {
        const s = sags[n];
        if (s.choke) { if (fillIn(s)) sags.splice(n, 1); continue; }
        s.age += dt;
        const u = Math.min(1, s.age / s.T), f = (1 - Math.cos(Math.PI * u)) / 2;
        let behind = false;
        for (let k = 0; k < s.target.length && budget > 0; k += 1) {
          const want = Math.round(s.target[k] * f);
          while (s.done[k] < want && budget > 0) {
            const cost = sinkOne(s, s.x0 + k);
            if (cost < 0) { s.target[k] = s.done[k]; break; }
            s.done[k] += 1; budget -= cost;
          }
          if (s.done[k] < s.target[k]) behind = true;
        }
        for (const r of s.plants) carryPlant(s, r);
        // (twice a second, and once it is done: what stands on the sinking ground looks again at
        // what still holds it - a building, a prop or a rock, a lamp, a core - and stands, or
        // comes down whole and breaks)
        if (Math.floor(s.age * 2) !== Math.floor((s.age - dt) * 2) || (u >= 1 && !behind)) {
          // (its ground sinking under it is a hard blow - see PW structure's urgent)
          if (s.owners.length && world.structure && world.structure.urgent) for (const id of s.owners) world.structure.urgent(id);
          if (s.owners.length && world.onDamage) for (const id of s.owners) world.onDamage(id, 0);
          const box = { x0: s.x0, y0: s.slip - sci(300), x1: s.x1, y1: s.yBottom };
          if (PW.props) PW.props.afterBlast(world, particles, box);
          if (PW.streetProps) PW.streetProps.afterBlast(world, particles, box, null);
          if (world.cores && world.cores.supportLost) world.cores.supportLost(box.x0, box.y0, box.x1, box.y1);
        }
        if (u < 1 || behind) continue;
        // Sunk as far as it goes: the rest of the hollow is the broken rock's, bulked up.
        if (!fillIn(s)) continue;
        sags.splice(n, 1);
        // (the grass left in the air over it drops; the edges of the bowl are looked at - for what
        // the sinking cut loose, not for columns: a sag settles the ground, it topples nothing)
        const up = sci(600);
        if (PW.flora) PW.flora.afterBlast(world, particles, { x0: s.x0, y0: s.slip - up, x1: s.x1, y1: s.yBottom }, null, { x0: s.x0, y0: s.slip - up, x1: s.x1, y1: s.yBottom });
        disturb(s.x0, s.slip - sci(200), s.x1, s.yBottom, { noTopple: true });
      }
    }
    // Sink column x of sag s by a cell: the ground in it sinks into the hollow under it, or -
    // beside the hollow - presses the ground at the hollow's level out sideways into it. Only the
    // ground: earth, rock, loose stuff and what lies in it. Anything solid that was made - a
    // building and its foundations, a core, a pipe, a lining, a ruin, a prop - is a shape of its
    // own: it is never sheared column by column with the ground. The ground under it sinks away
    // and it is left over the gap, to stand on what still holds it, or come down whole and break
    // (see the structure system, the props, the cores). The cells moved; -1 when it cannot sink
    // (nothing of the hollow left to take it, or something solid right over it).
    // (steam in the hollow the ground fills condenses there: its water goes on as a drop)
    const condense = (i) => {
      if ((mat[i] & ID_MASK) === M.STEAM && particles) particles.spawn(i % W + 0.5, ((i / W) | 0) + 0.5, 0, -sc(20), M.WATER, 0, PW.PARTICLE.WATER, 6);
    };
    const sinksWith = (x, y, id) => {
      if (RIGID[id]) return false;
      const o = PW.getOwner(world, x, y);
      if (o > 0 && o < 50000) return false;
      return terrain[id] || phase[id] <= PW.PHASE.POWDER;
    };
    function sinkOne(s, x) {
      let bottom = -1;
      for (let y = world.groundTop[x]; y <= s.yBottom; y += 1) if (s.hollow.has(y * W + x) && open[mat[y * W + x] & ID_MASK]) { bottom = y; break; }
      const beside = bottom < 0;
      // (beside the hollow: the ground at its level is pressed out into it)
      if (beside) {
        bottom = Math.max(world.groundTop[x] + 2, s.slip);
        if (!sinksWith(x, bottom, mat[bottom * W + x] & ID_MASK)) return -1;
      }
      // (its top: up from there through the ground - and any heap lying on it - to the open air
      // over it, or to the first solid made thing in the way, which stays where it is)
      let top = bottom;
      for (let y = bottom - 1; y > 1; y -= 1) {
        const id = mat[y * W + x] & ID_MASK;
        if (y < world.groundTop[x] && (id === M.AIR || phase[id] < PW.PHASE.POWDER)) break;   // (the open air over the ground)
        if (!sinksWith(x, y, id)) break;
        top = y;
      }
      if (top >= bottom) return -1;
      if (beside) {
        let into = -1;
        while (s.filled < s.fill.length && into < 0) { const i = s.fill[s.filled++]; if (s.hollow.has(i) && open[mat[i] & ID_MASK]) into = i; }
        if (into < 0) return -1;
        s.hollow.delete(into);
        condense(into);
        // (what is pressed out goes in: ground as rubble; water lying there as the water it is)
        const pressed = mat[bottom * W + x];
        PW.set(world, into % W, (into / W) | 0, phase[pressed & ID_MASK] === PW.PHASE.LIQUID ? pressed : s.rubble);
      } else { s.hollow.delete(bottom * W + x); condense(bottom * W + x); }
      PW.sinkColumn(world, x, top, bottom);
      return bottom - top + 1;
    }
    // A plant goes down with the ground at its foot, whole.
    function carryPlant(s, r) {
      const dy = s.done[r.anchorX - s.x0] - (r.sunk || 0);
      if (dy <= 0 || r.fallen) return;
      const PLANT = PW.FLAG.FLORA | PW.FLAG.WOOD | PW.FLAG.CHARRED;
      for (let sy = r.height - 1; sy >= 0; sy -= 1) for (let sx = 0; sx < r.width; sx += 1) {
        const k = sy * r.width + sx;
        if (!(r.mask[k >> 3] & (1 << (k & 7)))) continue;
        const x = r.x + sx, y = r.y + sy, deco = PW.getLayer(world, 'deco', x, y), flags = PW.getFlags(world, x, y) & PLANT;
        if (!deco || !(flags & PW.FLAG.FLORA)) continue;
        PW.setLayer(world, 'deco', x, y, 0);
        PW.setFlag(world, x, y, PLANT, false);
        if ((mat[(y + dy) * W + x] & ID_MASK) !== M.AIR || PW.getLayer(world, 'deco', x, y + dy)) continue;   // (crushed against the ground)
        PW.setLayer(world, 'deco', x, y + dy, deco);
        PW.setFlag(world, x, y + dy, flags);
      }
      r.y += dy; r.row += dy; r.sunk = (r.sunk || 0) + dy;
      if (r.trunk) { r.trunk.y0 += dy; r.trunk.y1 += dy; }
      if (r.foot) for (let k = 0; k < r.foot.length; k += 1) if (r.foot[k] >= 0) r.foot[k] += dy;
    }
    function breakLoose(x, y, m) {
      const id = m & ID_MASK, loose = breaksTo[id] || M.LOOSE_SOIL;
      const paint = PW.getLayer(world, 'paint', x, y);
      let depth = 0;
      while (depth <= RAIN_DEPTH && y + depth + 1 < H - 1 && open[mat[(y + depth + 1) * W + x] & ID_MASK]) depth += 1;
      // (on a free face it topples off outward, and pours down the slope below)
      const side = free(x - 1, y) ? -1 : free(x + 1, y) ? 1 : 0;
      // (over a deep void it falls as a particle, and rolls off what it lands on)
      if ((depth > RAIN_DEPTH || side) && particles && F) {
        PW.set(world, x, y, M.AIR);
        PW.setLayer(world, 'paint', x, y, 0);
        particles.spawn(x + 0.5, y + 0.5, sc((PW.hash3(x, y, 7) & 63) - 32 + side * (30 + (PW.hash3(x, y, 9) & 31))), side ? -sc(8) : 0, loose, paint || 0, F.LAND, 8);
      } else {
        PW.set(world, x, y, loose | (m & 0xc0));
        PW.stir(world, x, y, x, y);   // (broken loose, it is moving: it slides off)
      }
      stats.broken += 1;
    }

    // Look at the ground in a box, and everything above it up to the surface, a moment from now.
    // (options.noTopple: nothing topples for it - where a piece of rock landed, or round what a
    // column that toppled left)
    function disturb(x0, y0, x1, y1, options) {
      const pad = sci(24);   // (as far as any ground but bedrock reaches out, and more)
      // (a disturbance at the surface - anywhere along it: at the foot of a cliff too - may set off
      // a slide that runs out along it; one deep underground only a cave-in)
      // (the ground's line looked at every `every` columns)
      let low = -Infinity;
      const every = sci(4);
      for (let x = Math.max(0, Math.floor(x0) - pad); x <= Math.min(W - 1, Math.ceil(x1) + pad); x += every) low = Math.max(low, world.groundTop[x]);
      pending.push({ x0: Math.floor(x0) - pad, y0: Math.floor(y0), x1: Math.ceil(x1) + pad, y1: Math.ceil(y1), at: tick + SETTLE, rounds: 0,
        atSurface: y0 < low + sc(80), noTopple: !!(options && options.noTopple) });
      stats.regions += 1;
    }
    // Vibration is the shock of things striking each other, as strong as the energy of the strike:
    // a falling piece's or a landing rain of rubble's kinetic energy (weight x speed squared), a
    // blast's (its heat and pressure), a slide's. Its reach grows with the cube root of the energy
    // (a blast of radius r and power p has (r p)^3): a pebble is felt by nothing, a tower coming
    // down shakes the heaps a long way off.
    function shock(x, y, energy) {
      if (!(energy > SHOCK_MIN)) return;
      const size = Math.cbrt(energy);
      shake(x, y, size * 1.65, Math.min(1.6, size / SHOCK_FULL));
      if (size >= WAVE_MIN) wave(x, size);
      stats.shocks = (stats.shocks || 0) + 1;
    }
    // (flying debris's strikes: see step)
    const struck = (x, y, energy) => shock(x, y, energy * K);
    // (the wave a shock at x of `size` sends out along the ground: it starts where its shake ends.
    // Shocks coming together - a collapse's blows, a slide's - run out as one, the strongest)
    const waves = [];
    function wave(x, size) {
      for (const w of waves) if (Math.abs(w.x - x) < WAVE_JOIN && w.r < w.start + WAVE_JOIN_RUN) { if (size > w.size) { w.size = size; w.reach = size * WAVE_REACH; } return; }
      if (waves.length >= WAVE_MAX) return;
      const start = size * 1.65;
      waves.push({ x: Math.round(x), size, start, r: start, reach: size * WAVE_REACH, n: 0 });
    }
    // Each tick the waves run on WAVE_SPEED / 60 cells each way; in each column they pass where the
    // top of the ground is loose stuff lying open, a grain may hop - the likelier the nearer and
    // the looser - and it comes down again as such grains do (rolling where it lands, by its heap's
    // slope: see pw-particles).
    function stepWaves() {
      if (!waves.length) return;
      let hops = particles && particles.count < particles.capacity * 0.6 ? WAVE_HOPS : 0;
      const shakeOf = PW.mat.shake, POWDER = PW.PHASE.POWDER;
      for (let k = waves.length - 1; k >= 0; k -= 1) {
        const w = waves[k], r0 = w.r;
        w.r = Math.min(w.reach, w.r + WAVE_SPEED / 60);
        const amp = Math.min(1.5, w.size / SHOCK_FULL);
        for (let d = Math.floor(r0) + 1; d <= w.r && hops > 0; d += 1) {
          const felt = amp * (1 - d / w.reach) * (1 - d / w.reach);
          for (const x of [w.x - d, w.x + d]) {
            if (x < 2 || x >= W - 2) continue;
            // (the top of what lies loose on the ground there - a heap of building rubble does not
            // count as the ground's line: see PW.mat.skyline)
            let g = world.groundTop[x];
            for (let up = 0; up < HEAP_UP && g > 2 && phase[mat[(g - 1) * W + x] & ID_MASK] === POWDER; up += 1) g -= 1;
            if (g < 2 || g >= H - 2) continue;
            const m = mat[g * W + x], id = m & ID_MASK;
            // (ground already stirred - a heap sliding, rubble coming down on it - is moving as it
            // is: the wave adds nothing to see there)
            if (phase[id] !== POWDER || !PW.mat.open[mat[(g - 1) * W + x] & ID_MASK] || PW.stirred(world, x, g)) continue;
            w.n += 1;
            const h = PW.hash3(x, g, w.n);
            if ((h & 1023) / 1023 > Math.min(0.8, felt * shakeOf[id] * 1.2)) continue;
            // (a hop of a cell or two - the harder it is shaken, the higher)
            const v = HOP_UP + felt * HOP_MORE * ((h >>> 10 & 255) / 255);
            const paint = PW.getLayer(world, 'paint', x, g);
            PW.set(world, x, g, M.AIR, { quiet: true });
            particles.spawn(x + 0.5, g + 0.5, (((h >>> 18) & 31) / 31 - 0.5) * HOP_SIDE, -v, m, paint, F.LAND | F.LOOSE, 3);
            stats.shivered = (stats.shivered || 0) + 1;
            if ((hops -= 1) <= 0) break;
          }
        }
        if (w.r >= w.reach) waves.splice(k, 1);
      }
    }
    // Vibration from a shock at (cx, cy): it dies away over `reach`.
    // Each kind of ground feels it as much as the element table's `shake` says: the surface of
    // steep ground ravels away (bare soil on a steep face, gravel on gentler ones; rock and made
    // ground stand), and loose heaps within reach - sand, ash, rubble, spoil - settle and slump.
    function shake(cx, cy, reach, power = 1) {
      const x0 = Math.max(2, Math.floor(cx - reach)), x1 = Math.min(W - 3, Math.ceil(cx + reach));
      for (let x = x0; x <= x1; x += 1) {
        const g = world.groundTop[x], d = Math.hypot(x - cx, g - cy) / reach;
        if (d >= 1) continue;
        const felt = (1 - d) * Math.min(1.5, power);
        // (loose heaps at the surface here are stirred - the looser and the harder shaken, the
        // longer: a light shake leaves heavy rubble standing as it lay - and set moving)
        const loose = PW.mat.shake[mat[g * W + x] & ID_MASK];
        if (loose > 0.2 && PW.wakeCell) PW.wakeCell(world, x, g);
        if (x % STIR_EVERY === 0 && felt * loose > STIR_FELT) PW.stir(world, x - STIR_SIDE, g - STIR_UP, x + STIR_SIDE, g + STIR_DOWN, Math.round(20 + felt * loose * 150));
        const slope = Math.abs(world.groundTop[x + 2] - world.groundTop[x - 2]) / 4;
        const depth = Math.round(felt * RAVEL * Math.min(1.6, slope));
        for (let y = g; y < g + depth; y += 1) {
          const i = y * W + x, m = mat[i], id = m & ID_MASK, s = PW.mat.shake[id];
          if (!s || !breakable(i, x, y)) continue;
          // (the looser the ground, the gentler the slope it ravels on)
          if (slope < 0.85 - Math.min(0.6, s * 3)) continue;
          if ((PW.hash3(x, y, 0x5ac) & 255) / 255 > Math.min(0.95, felt * s * 25)) continue;
          PW.set(world, x, y, (breaksTo[id] || M.LOOSE_SOIL) | (m & 0xc0));
          stats.loosened += 1;
        }
      }
    }
    // ---- Panels ------------------------------------------------------------------------------------
    // A panel of back wall a ruin came down with (FLAG.PANEL) is a thin wall: it stands only while
    // solid holds it at its sides, touching it on two opposite sides (a wall between its pillars,
    // or between floor and ceiling). Held on one side only, a ledge of it PANEL_NEAR deep stays;
    // touching nothing, it comes down - its ruin shaken loose, blown away - a third of it in
    // chunks, the rest as dust. (Only ruins' panels: walls standing on their own by design - a
    // gate, a machine, a lantern drawn on the wall layer - are the props' own business. Looked at
    // in a box after every look, round a damaged building when it is looked at, and now and then
    // round each ruin, in case what held them went without a look.)
    // (whole cells at the scale, never under 1: boxes and a ledge's depth go by cell)
    const PANEL_NEAR = sci(5), PANEL_UP = sci(300), PANEL_SIDE = sci(48), PANEL_EVERY = 10;
    // (the grids a look at the panels in a box works on, kept and cleared for the next: looked at
    // several times a tick round a fallen building, they were tens of megabytes a second to the
    // garbage collector)
    const PANEL_GRIDS = { mark: new Uint8Array(0), seen: new Uint8Array(0), dist: new Int16Array(0) };
    function scratch(key, n) {
      let a = PANEL_GRIDS[key];
      if (a.length < n) a = PANEL_GRIDS[key] = new a.constructor(Math.max(n, a.length * 2));
      else a.fill(0, 0, n);
      return a;
    }
    const solidAt = (x, y) => x >= 0 && y >= 0 && x < W && y < H && (phase[mat[y * W + x] & ID_MASK] === PW.PHASE.SOLID || (MID !== null && phase[MID[y * W + x] & ID_MASK] === PW.PHASE.SOLID));
    function panels(x0, y0, x1, y1) {
      x0 = Math.max(1, Math.floor(x0)); y0 = Math.max(1, Math.floor(y0)); x1 = Math.min(W - 2, Math.ceil(x1)); y1 = Math.min(H - 2, Math.ceil(y1));
      if (x1 < x0 || y1 < y0) return 0;
      const { CHUNK_SHIFT: S, CHUNK_MASK: K } = PW, PANEL = PW.FLAG.PANEL;
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      let mark = null, n = 0;
      // (the loose walls in the box)
      for (let cy = y0 >> S; cy <= y1 >> S; cy += 1) {
        for (let cx = x0 >> S; cx <= x1 >> S; cx += 1) {
          const c = cy * world.chunksX + cx, back = world.back[c];
          if (!back) continue;
          const flags = world.flags[c], owner = world.owner[c];
          for (let y = Math.max(y0, cy << S); y <= Math.min(y1, (cy << S) + K); y += 1) {
            for (let x = Math.max(x0, cx << S); x <= Math.min(x1, (cx << S) + K); x += 1) {
              const l = (y & K) << S | (x & K);
              if (!back[l] || !flags || !(flags[l] & PANEL)) continue;
              // (a wall a building or something fixed to the ground took back: no longer a panel)
              if (owner && owner[l]) { flags[l] &= ~PANEL; continue; }
              (mark || (mark = scratch('mark', w * h)))[(y - y0) * w + (x - x0)] = 1;
              n += 1;
            }
          }
        }
      }
      if (!n) return 0;
      // (each clump of them: what holds it, where it touches solid)
      const seen = scratch('seen', w * h), dist = scratch('dist', w * h), drop = [];
      for (let k0 = 0; k0 < w * h; k0 += 1) {
        if (mark[k0] !== 1 || seen[k0]) continue;
        const clump = [k0];
        seen[k0] = 1;
        let lt = false, rt = false, up = false, dn = false, edge = false;
        for (let q = 0; q < clump.length; q += 1) {
          const k = clump[q], x = x0 + (k % w), y = y0 + ((k / w) | 0);
          if (solidAt(x - 1, y)) lt = true; if (solidAt(x + 1, y)) rt = true;
          if (solidAt(x, y - 1)) up = true; if (solidAt(x, y + 1)) dn = true;
          for (let dy = -1; dy <= 1; dy += 1) {
            for (let dx = -1; dx <= 1; dx += 1) {
              const nx = x + dx - x0, ny = y + dy - y0;
              if (nx < 0 || ny < 0 || nx >= w || ny >= h) { edge = true; continue; }
              const j = ny * w + nx;
              if (mark[j] === 1 && !seen[j]) { seen[j] = 1; clump.push(j); }
            }
          }
        }
        // (running on out of the box: not known here - left for a look round it)
        if (edge || (lt && rt) || (up && dn)) continue;
        // (held on one side: only a ledge of it near where it touches, out through the clump)
        const ring = [];
        for (const k of clump) {
          const x = x0 + (k % w), y = y0 + ((k / w) | 0);
          dist[k] = solidAt(x - 1, y) || solidAt(x + 1, y) || solidAt(x, y - 1) || solidAt(x, y + 1) ? 1 : 0;
          if (dist[k]) ring.push(k);
        }
        for (let q = 0; q < ring.length; q += 1) {
          const k = ring[q];
          if (dist[k] >= PANEL_NEAR) continue;
          for (const j of [k - 1, k + 1, k - w, k + w]) if (j >= 0 && j < w * h && mark[j] === 1 && !dist[j] && Math.abs((j % w) - (k % w)) <= 1) { dist[j] = dist[k] + 1; ring.push(j); }
        }
        for (const k of clump) if (!dist[k]) drop.push(k);
      }
      // (down they come: in panels - whole patches of it come away as chunks, the rest to dust)
      for (const k of drop) {
        const x = x0 + (k % w), y = y0 + ((k / w) | 0);
        const color = PW.getLayer(world, 'back', x, y);
        PW.setLayer(world, 'back', x, y, 0);
        PW.setFlag(world, x, y, PANEL, false);
        if (particles && (PW.hash2(Math.floor((x + (PW.hash2(y >> 1, 3) & 3)) / 5), Math.floor(y / 5)) % 3) === 0) particles.spawn(x + 0.5, y + 0.5, 0, 0, M.DEBRIS, color, PW.PARTICLE.LAND, 6, 0);
        else if ((PW.hash2(x, y) & 15) === 0 && (mat[y * W + x] & ID_MASK) === M.AIR) PW.set(world, x, y, M.DUST | 1 << 6, { quiet: true });
      }
      stats.panelsDropped = (stats.panelsDropped || 0) + drop.length;
      return drop.length;
    }
    // A bit of a ruin left touching nothing that bears - the heap it lay on run off from under it,
    // what it leaned on gone - breaks up and comes down as rubble. (Clumps of ruin in the box.)
    // (the cells of ruin already looked at, kept for all the boxes one loose() looks over: a clump
    // looked at once was settled then - come down, or held, and what came down beside it only holds
    // it the more - so it is not filled again for each ruin box it lies in. Stamped in a grid over
    // the boxes, any cell of a clump reaching out beyond them in a set)
    const SEEN = { grid: new Uint32Array(0), stamp: 0, x0: 0, y0: 0, w: 0, h: 0, far: new Set(), clump: new Int32Array(1024) };
    // (cells of a clump followed out, at most - an area: k^2 fewer at the scale)
    const RUIN_CLUMP = 20000 / (K * K);
    function seenOver(x0, y0, x1, y1) {
      const w = Math.max(1, x1 - x0 + 1), h = Math.max(1, y1 - y0 + 1);
      if (SEEN.grid.length < w * h) SEEN.grid = new Uint32Array(Math.ceil(w * h * 1.25));
      SEEN.stamp += 1;
      if (SEEN.stamp >= 0xffffffff) { SEEN.grid.fill(0); SEEN.stamp = 1; }
      SEEN.x0 = x0; SEEN.y0 = y0; SEEN.w = w; SEEN.h = h; SEEN.far.clear();
    }
    // (marks cell i seen; false if it was already)
    function see(i) {
      const x = i % W - SEEN.x0, y = ((i / W) | 0) - SEEN.y0;
      if (x >= 0 && y >= 0 && x < SEEN.w && y < SEEN.h) {
        const k = y * SEEN.w + x;
        if (SEEN.grid[k] === SEEN.stamp) return false;
        SEEN.grid[k] = SEEN.stamp; return true;
      }
      if (SEEN.far.has(i)) return false;
      SEEN.far.add(i); return true;
    }
    function looseRuins(x0, y0, x1, y1) {
      x0 = Math.max(1, x0); y0 = Math.max(1, y0); x1 = Math.min(W - 2, x1); y1 = Math.min(H - 2, y1);
      const RUIN = M.RUIN, SOLID = PW.PHASE.SOLID, POWDER = PW.PHASE.POWDER;
      // (what holds it: solid beside it, or anything heaped under it - a heap beside or on it holds
      // nothing up)
      // (behind the street, the middle's too - see MID)
      const solidBy = (i) => { const id = mat[i] & ID_MASK; return (id !== RUIN && phase[id] === SOLID) || (MID !== null && phase[MID[i] & ID_MASK] === SOLID); };
      const under = (i) => { const id = mat[i] & ID_MASK; return (id !== RUIN && phase[id] >= POWDER) || (MID !== null && phase[MID[i] & ID_MASK] >= POWDER); };
      const add = (j) => {
        if ((mat[j] & ID_MASK) !== RUIN || !see(j)) return;
        if (SEEN.n === SEEN.clump.length) { const c = new Int32Array(SEEN.n * 2); c.set(SEEN.clump); SEEN.clump = c; }
        SEEN.clump[SEEN.n++] = j;
      };
      let n = 0;
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          const i0 = y * W + x;
          if ((mat[i0] & ID_MASK) !== RUIN || !see(i0)) continue;
          SEEN.clump[0] = i0; SEEN.n = 1;
          let held = false;
          for (let q = 0; q < SEEN.n && SEEN.n < RUIN_CLUMP; q += 1) {
            const i = SEEN.clump[q];
            if (!held && (under(i + W) || solidBy(i - 1) || solidBy(i + 1) || solidBy(i - W))) held = true;
            add(i - W - 1); add(i - W); add(i - W + 1); add(i - 1); add(i + 1); add(i + W - 1); add(i + W); add(i + W + 1);
          }
          if (held) continue;
          const clump = SEEN.clump;
          for (let q = 0; q < SEEN.n; q += 1) {
            const i = clump[q], keep = mat[i] & 0xc0, cx = i % W, cy = (i / W) | 0;
            PW.set(world, cx, cy, (breaksTo[M.RUIN] || M.DEBRIS) | keep, { keepPaint: true });
            PW.stir(world, cx, cy, cx, cy);
          }
          n += SEEN.n;
        }
      }
      stats.ruinsLoosened = (stats.ruinsLoosened || 0) + n;
      return n;
    }
    // (is anything of ruin r left - a cell of it, or a panel?)
    function ruinLeft(r) {
      const PANEL = PW.FLAG.PANEL;
      for (let y = Math.max(1, r.y0); y <= Math.min(H - 2, r.y1); y += 1) {
        for (let x = Math.max(1, r.x0); x <= Math.min(W - 2, r.x1); x += 1) {
          if ((mat[y * W + x] & ID_MASK) === M.RUIN || (PW.getFlags(world, x, y) & PANEL)) return true;
        }
      }
      return false;
    }
    // (both, in a box: bits of ruin first - their panels may go with them. Only where a ruin lies:
    // its bits and panels are never outside its box, a panel's ledge never further than
    // PANEL_SIDE from it)
    function loose(x0, y0, x1, y1) {
      let n = 0;
      seenOver(Math.max(0, Math.floor(x0) - 1), Math.max(0, Math.floor(y0) - 1), Math.min(W - 1, Math.ceil(x1) + 1), Math.min(H - 1, Math.ceil(y1) + 1));
      for (const r of ruinList() || []) {
        const rx0 = Math.max(Math.floor(x0), r.x0 - PANEL_SIDE), ry0 = Math.max(Math.floor(y0), r.y0 - PANEL_SIDE);
        const rx1 = Math.min(Math.ceil(x1), r.x1 + PANEL_SIDE), ry1 = Math.min(Math.ceil(y1), r.y1 + PANEL_SIDE);
        if (rx1 < rx0 || ry1 < ry0) continue;
        n += looseRuins(rx0, ry0, rx1, ry1) + panels(rx0, ry0, rx1, ry1);
      }
      return n;
    }
    // (asked for by others - round a damaged building - and looked at here, one box a tick)
    const looseQueue = [];
    function looseLater(x0, y0, x1, y1) {
      if (looseQueue.some((q) => q[0] === x0 && q[1] === y0 && q[2] === x1 && q[3] === y1)) return;
      looseQueue.push([x0, y0, x1, y1]);
    }
    let ruinAt = 0;
    function step() {
      tick += 1;
      if (looseQueue.length) loose(...looseQueue.shift());
      // (now and then a ruin is looked at again - its panels and its bits: what held them may have
      // gone without a look, the heap it lay on run off from under it)
      const ruins = ruinList();
      if (ruins && ruins.length && tick % PANEL_EVERY === 0) {
        ruinAt = (ruinAt + 1) % ruins.length;
        const r = ruins[ruinAt];
        loose(r.x0 - PANEL_SIDE, r.y0 - PANEL_SIDE, r.x1 + PANEL_SIDE, r.y1 + PANEL_SIDE);
        // (a ruin all gone - crumbled, cleared, built over - is forgotten)
        if (!ruinLeft(r)) ruins.splice(ruinAt, 1);
      }
      if (sags.length) { const t0 = performance.now(); stepSags(1 / 60); stats.sagMs = performance.now() - t0; }
      stepWaves();
      if (toppling.length) goOver();
      // The strikes of flying debris, gathered tile by tile, each felt as one shock.
      // (pw-particles hands them in as they come - cells times speed squared, k^4 less at the scale:
      // k more is a shock's length cubed - see shock)
      if (tick % SHOCK_EVERY === 0 && particles && particles.drainImpacts) particles.drainImpacts(struck);
      // (one disturbance looked at at a time, a few rows a tick)
      const k = pending.findIndex((r) => r.at <= tick);
      if (k < 0) return;
      const region = pending[k];
      const started = performance.now();
      const broke = look(region);
      stats.ms = performance.now() - started;
      // (the worst tick a look took, and the second worst - what is judged: one stray pause of the
      // page's, a garbage collection landing in a tick, cannot make it - the user's, 2026-12-01)
      if (stats.ms > (stats.maxMs || 0)) { stats.maxMs2 = stats.maxMs; stats.maxStage2 = stats.maxStage; stats.maxMs = stats.ms; stats.maxStage = stats.stage; }
      else if (stats.ms > (stats.maxMs2 || 0)) { stats.maxMs2 = stats.ms; stats.maxStage2 = stats.stage; }
      if (broke < 0) return;
      region.rounds += 1;
      region.quiet = broke ? 0 : (region.quiet || 0) + 1;
      // (a slide is not over while its ground is still running off: the face it was banked against
      // may come free yet - though never for ever)
      if (region.quiet >= QUIET && region.rounds < ROUNDS + OVERTIME && running(region)) region.quiet = QUIET - 1;
      if (region.quiet < QUIET && region.rounds < ROUNDS + (running(region) ? OVERTIME : 0)) region.at = tick + AGAIN;
      else pending.splice(k, 1);
    }
    // (ground ran off somewhere in the region's box in the last second: see the sim's run)
    function running(region) {
      const seen = world.running;
      if (!seen || !seen.size) return false;
      const now = world.tick || 0;
      for (let ty = region.y0 >> 6; ty <= region.y1 >> 6; ty += 1) for (let tx = region.x0 >> 6; tx <= region.x1 >> 6; tx += 1) {
        const at = seen.get(ty * 4096 + tx);
        if (at !== undefined && now - at < 60) return true;
      }
      return false;
    }
    // (is the ground in the box still settling - a look at it waiting or under way, a sag there,
    // a column going over? A big slide's last looks come seconds after it: what is left standing
    // is judged once it is not)
    function settling(x0, y0, x1, y1) {
      for (const r of pending) {
        const top = r.atSurface ? Math.min(r.y0, r.y1 - MAX_TALL) : r.y0;
        if (r.x0 <= x1 && r.x1 >= x0 && top <= y1 && r.y1 >= y0) return true;
      }
      return sags.some((s) => s.x0 <= x1 && s.x1 >= x0) || toppling.length > 0;
    }
    // Nothing moving in the box (for what waits on a wreck to come to rest - a core coming down
    // onto it to found its building again, N87): no look of the ground's own pending there (see
    // settling), no piece of anything in flight or swinging there (pw-fragments), and no powder or
    // water still running in a chunk of it (the cell sim's awake chunks). A caller wanting it quiet
    // a while counts its own looks: it is cheap, but not free - a few times a second is plenty.
    function atRest(x0, y0, x1, y1) {
      if (settling(x0, y0, x1, y1)) return false;
      const fr = world.fragments;
      if (fr) for (const p of fr.list) {
        const c = Math.cos(p.angle), s = Math.sin(p.angle), cx = p.px + p.gx * c - p.gy * s, cy = p.py + p.gx * s + p.gy * c;
        if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) return false;
      }
      const S = PW.CHUNK_SHIFT, CX = world.chunksX, R = world.simRect;
      for (let cy = Math.max(0, y0 >> S); cy <= Math.min(world.chunksY - 1, y1 >> S); cy += 1) {
        for (let cx = Math.max(0, x0 >> S); cx <= Math.min(CX - 1, x1 >> S); cx += 1) {
          const c = cy * CX + cx;
          if (!world.simActive[c]) continue;
          // (at the scale a chunk - PW.CHUNK cells, as it is - is k times as far across: at k = 4 some
          // 36 m, and one cell of dust drifting in a cave some 27 m off a box kept it awake - PS's, seed 3.
          // There it is what its next pass will look at, its rect, that must cross the box. k = 1: the
          // chunk, as before)
          if (K > 1 && R) {
            const o = c * 4, bx = cx << S, by = cy << S;
            if (R[o + 2] < R[o] || bx + R[o + 2] < x0 || bx + R[o] > x1 || by + R[o + 3] < y0 || by + R[o + 1] > y1) continue;
          }
          return false;
        }
      }
      return true;
    }
    // (the ground coming down in the box now - a sag or a column going over there: the work gate's, see
    // PW.debris. Not a look of its own pending: one is raised by every building put down and every
    // cell dug, and the next one beside it was held 5 s for it - WGM's find, the gate live, pw-fences;
    // nor a column going over anywhere in the world, as settling has it)
    function moving(x0, y0, x1, y1) {
      for (const s of sags) if (s.x0 <= x1 && s.x1 >= x0 && s.yTop <= y1 && s.yBottom >= y0) return true;
      for (const t of toppling) if (t.pivot.x >= x0 - sc(60) && t.pivot.x <= x1 + sc(60) && t.base >= y0 && t.base - sc(120) <= y1) return true;
      return false;
    }
    return { step, disturb, shock, panels, loose, looseLater, stats, settling, moving, atRest, busy:() => pending.length > 0 || sags.length > 0 || toppling.length > 0 || stillFalling() };
  }

  PW.createStability = createStability;

  // Step H (the user's, 2026-12-06: the supply line reaches a mountain outpost deep under the massif
  // and rises inside the rock to its core): may a riser's bore be sunk through the box [x0..x1] x
  // [y0..y1]? Into solid ground only - no tunnel or hand-drilled bore, no void (a cave, the maze's
  // passages, any open cell under the ground's surface, a line's hollow), no other building's works
  // or rooms, no other line's casing, nor bedrock - and with SUPPORT_MIN of rock left between it and
  // any void, gallery or tunnel beside it, so it never thins the rock that holds a cave's roof or a
  // gallery's wall up. opts.owners: the owners whose cells it may meet (the outpost it rises into,
  // the line it rises from). { ok, why, x, y } - why 'tunnel' | 'void' | 'gallery' | 'works' |
  // 'pipe' | 'bedrock' | 'support', at the first cell that fails (WGM's pw-pipes asks it, placing)
  const SUPPORT_MIN = sci(8);
  function corridorOK(world, x0, y0, x1, y1, opts = {}) {
    const W = world.width, H = world.height, mat = world.mat, top = world.groundTop, FL = PW.FLAG;
    const mine = new Set(opts.owners || []);
    const ownerOf = (x, y) => PW.getOwner(world, x, y);
    // (what a cell is, to the bore: '' sound rock or ground, or the reason it is not)
    // (owners: a building's 1 to 49999, a tunnel network's 50000 on - pw-tunnels' - a supply line's
    // 60000 on - pw-pipes')
    const what = (x, y) => {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return 'bedrock';
      const f = PW.getFlags(world, x, y);
      const o = ownerOf(x, y), id = mat[y * W + x] & ID_MASK;
      if (o && mine.has(o)) return '';
      if (f & (FL.TUNNEL | (FL.BORE || 0))) return 'tunnel';
      if (o >= 60000 || id === M.PIPE || (f & FL.HOLLOW)) return 'pipe';
      if (o >= 50000) return 'tunnel';
      if (o) return open[id] ? 'gallery' : 'works';
      if (id === M.BEDROCK) return 'bedrock';
      // (open under the ground's surface - a cave, the maze's passages - or water standing there)
      if ((open[id] || phase[id] === PW.PHASE.LIQUID) && y > top[x]) return 'void';
      return '';
    };
    const fail = (why, x, y) => ({ ok: false, why, x, y });
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
    for (let y = ay; y <= by; y += 1) for (let x = ax; x <= bx; x += 1) {
      // (over the ground's surface the bore is in the open over it - the outpost's own works, or
      // its core's connector, the caller's: only what lies under the surface is asked)
      if (y <= top[Math.max(0, Math.min(W - 1, x))]) continue;
      const why = what(x, y);
      if (why) return fail(why, x, y);
    }
    // (the rock left either side and over and under it: no void, gallery or tunnel within SUPPORT_MIN)
    for (let y = ay - SUPPORT_MIN; y <= by + SUPPORT_MIN; y += 1) for (let x = ax - SUPPORT_MIN; x <= bx + SUPPORT_MIN; x += 1) {
      if (x >= ax && x <= bx && y >= ay && y <= by) continue;
      if (y <= top[Math.max(0, Math.min(W - 1, x))]) continue;
      const why = what(x, y);
      if (why === 'void' || why === 'gallery' || why === 'tunnel') return fail('support', x, y);
    }
    return { ok: true, why: '', x: -1, y: -1 };
  }
  PW.stability = Object.assign(PW.stability || {}, { corridorOK, SUPPORT_MIN });
})();
