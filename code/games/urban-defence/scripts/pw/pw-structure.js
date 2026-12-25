'use strict';
// Structural integrity of buildings after damage. A building's frame is its structure cells AND its
// back walls (in this side view the back walls stand for the facade and party walls that carry the
// floors: the end walls are mostly door and window). When a building is hit it is analysed (within a
// time budget, once per few ticks while it keeps being damaged):
//   - every part no longer joined to the ground (or to a neighbour it leans on) falls as a rigid
//     piece - straight down, grinding through whatever is left of the building under it - and small
//     bits crumble;
//   - each row above the floor compares the load it carries per supporting column with what it
//     carried as built (so every style is equally sturdy): a row that has lost too much of its
//     support gives way, and so does one whose load now overhangs its remaining supports;
//   - water standing or running against it pushes on it as a whole: a storey whose frame cannot
//     take the push of all the water against the building above its floor shears through (swept);
//   - a building on a raised deck - a stage on pillars, an undercroft's piers, pilotis - bears on
//     the ground through them (N151): too few of its floor's columns bearing for its weight, its
//     weight beyond them or its floor reaching a span past them, it gives way under its deck;
//   - everything above the failing row becomes ONE rigid piece that hinges down towards the side
//     that failed (crushing the stump as it goes) or, when it lost its supports evenly, drops into
//     its own footprint floor by floor - or, swept, is shoved off the way the water pushes; a
//     jagged band crumbles at the break;
//   - fittings (lamps, signs, railings) left hanging without what held them come down.
// A building that has lost three quarters of its frame is ruined.
(function () {
  const PW = window.PW;
  const { M, ID_MASK, CHUNK_SHIFT, CHUNK_MASK } = PW;
  const { phase, structural, breaksTo, hardness } = PW.mat;
  // (the game's scale - pw-core's PW.SCALE: every length and rate in cells is today's over k, sc a
  // float, sci whole cells never under 1; k = 1 as before. A building stands by a ratio - each row's
  // load per support against what it carried as built, FAIL_RATIO - and that is the same at any
  // scale: only its lengths go over k, and its areas - a load, a part's size, the cells worked
  // through a tick - over k^2. What other modules hand in - PW.mat, PW.GRAVITY, the water's head, a
  // tank's ram, a style's deck - is theirs, at the scale already)
  // (item 10, the user's 2026-12-10: a building drawn over PW.SCALE.build, k * unit - 3 at ?scale=2 - so
  // what is measured on a building - a floor's span, the gaps in a row, the load a row is judged from,
  // a part cut loose, its neighbours' and its ruins' reach - goes over that, bc and B; what is the
  // world's - a raised base's deck and piers, the water, the ground, a speed - stays over k)
  const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
  const B = (PW.SCALE && PW.SCALE.build) || K, bc = PW.bc || sc, bci = PW.bci || sci;
  const CLEAR_SOON = 600;       // ticks between looks over a building told of, at most (see clearOut)
  const groundMat = PW.mat.ground;

  const FAIL_RATIO = 1.8;     // a row gives way when each support carries 1.8 times its built load (a ratio: any scale)
  const TOPPLE_MARGIN = sc(3);    // cells the centre of the load may overhang its supports
  const MIN_LOAD = 80 / (B * B);  // rows carrying less than this are not checked (roof ornaments...) - frame cells: an area
  const CRUMBLE_ONLY = 40 / (K * K);   // parts smaller than this crumble instead of falling whole (cells: an area - the least piece, the lead's 3 x 3: over k^2)
  const SPAN = sc(60);            // cells (about 4 m) a raised base's deck spans unsupported before it sags in (the world's: see baseCheck)
  const ROW_SPAN = bc(60);        // ... and a building's floor (about 4 m of it)
  // (a row's load per support is a height - frame cells over a column: as built it is counted as a
  // cell of it at least)
  const LEAST_LOAD = sc(1);
  const BASE_PRINTS = 4;      // raised bases printed a tick, at most (see baseCheck)
  const REPEAT = 15;          // ticks between analyses of a building still being damaged
  const SOLID = 1, BACK = 2, FIT = 4, FRAME = SOLID | BACK;
  // A construction site (see analyse) is judged only once it has lost more than GROW_LOSS cells
  // of its frame from the most it had (light blows do not break into it: only something heavy
  // takes it away); its works hold its loose parts up while it was worked within SITE_IDLE ticks;
  // it is a building like any other again once SITE_DONE of it stands and the work has stopped.
  // (GROW_LOSS frame cells: an area)
  const GROW_LOSS = 60 / (B * B), SITE_IDLE = 1800, SITE_DONE = 0.9;
  // (N99: a storey of a site left standing on less than this share of the most it stood on was
  // struck, not built - it is judged: see analyse)
  const SITE_GIVE = 0.35;
  // Water against a building pushes on it with its pressure: in a row of its outer face, as a head
  // of water, the depth of the water standing outside it there (and, running at it, its speed's
  // v^2 / 2g more), less the water against its other face. The push on all of it above a row is
  // what the row's frame must take, sideways (it is a storey's shear): each frame cell across it
  // takes SHEAR x its stuff's hardness (a back wall stands for brick facades and party walls - in
  // this side view about a twentieth of the building's depth of brick, which shears at about
  // 0.3 MPa: some 22 cells of water head a cell). So a tower 13 m long gives way under a flood
  // some 6 m deep against one side, a cottage under 2-3 m, a concrete bunker hardly at all; and
  // what gives way is shoved off the way the water pushes, as fast as the push over what it
  // holds, over its weight, gives it while the water falls on it.
  // (at the scale: the push on a storey is a head over its rows - a length times a length - and what
  // it holds a head over the frame cells across it, so SHEAR, a head, goes over k with the rest)
  // (item 10: a building drawn B / k smaller is the same building - each frame cell of it stands for
  // B / k more of its wall across, (B / k)^2 more of its weight: it takes the water and a tank's ram as
  // it did, those the world's and a tank's as they were)
  const SHEAR = sc(55) * B / K;   // head (cells) a frame cell across a storey takes, per unit of hardness
  const BACK_HARD = 0.4;        // a back wall's hardness (brick)
  const SURGE_HEAD = sc(13);    // cells: water running at it at a surge's speed (60 cells/s at k = 1: see pw-sim)
  const WATER_HEAD_MAX = sc(400);
  const FACE_REACH = sc(40);    // cells out from its face the water's depth is looked for (past its eaves, a canopy)
  const WET_FOR = 300;          // ticks after water last pressed on a building that it is looked for
  const WATER_QUICK = 48, WATER_REPEAT = 6;   // ticks, from when water first comes against it, it is looked at this often
  const FRAME_WEIGHT = 0.35;    // a frame cell weighs about a third of a cell of water (for the same depth)
  const SWEEP_TIME = 0.5;       // s: about how long the push lasts on what gives way
  const SWEEP_MAX = sc(120);    // cells/s
  const RAM_FOR = 30;           // ticks a tank's ram goes on pushing on a building after it last struck it
  // (a ratio per frame cell: the load over the row, cells, and the push it is set against, summed
  // over cells too, go over k^2 alike - the same at any scale)
  const RAM_GRIP = 0.2 * (B / K) * (B / K);   // what a ram must overcome per frame cell over the row it shoves (its weight's friction - see SHEAR)
  // (reaches and margins, at the scale)
  const AREA_PAD = sci(4), BASE_BELOW = sci(190), FOOT_BELOW = sci(40);   // cells round and under it a building's area takes in (see areaOf)
  const BODY_PAD = sci(2);      // columns past its body a row's own columns are counted (see analyse)
  const GAP_SLACK = bc(12);     // cells wider than half again its widest gap as built a row's gap must be to bring it down
  const BIG_PART = 300 / (B * B);   // cells (an area): a part cut loose this big drops into its footprint, a smaller one tumbles
  const JAG = sci(2), JAG_RUN = sc(2);          // the ragged break: cells it wanders up or down, at most, and how wide a step of it
  const BAND_UP = sc(1), BAND_DOWN = sc(2);     // the band that crumbles at the break: rows over its line and under it
  const PUFF_RX = sc(4), PUFF_RY = sc(2);       // cells the dust puffed from the band spreads
  const LEAN_REACH = bc(60);    // cells round a collapse its neighbours are told of it
  const PANEL_SIDE = bci(48), PANEL_UP = bci(120);   // cells round a damaged building its ruins' panels are looked at (pw-stability's)
  const FIT_FLING = sc(60), FIT_HOP = sc(10);   // cells/s a fitting coming down is flung sideways (at most) and up
  const DECK = sci(4);          // cells: a raised base's deck, its style not saying
  const LADDER_PAD = sci(3);    // columns either side of a gate hall's ladder its hatch takes
  const LADDER_ROOF = sci(8);   // rows over a ladder's top its hatch may lie in (the floor it comes up through)
  const FALL_WARN = 180;        // ticks the men near a building giving way are warned off it (its pieces falling)

  function createStructure(world, fragments) {
    const { mat, width: W, height: H } = world;
    const due = new Map();
    // (and those kept only once something happens, on it from the start - see pw-core's createWorld)
    const stats = { analysed: 0, collapses: 0, detached: 0, crumbled: 0, orphans: 0, ms: 0, maxMs: 0, last: null, noCanvas: 0,
      clearFound: undefined, clearMaxMs: undefined, clearMs: undefined, clearRound: undefined, clearRoundAt: undefined,
      lastDetached: undefined, scaffolded: undefined, swept: undefined, unchanged: undefined };
    let tick = 0;
    const isStructure = (id) => phase[id] === PW.PHASE.SOLID && (structural[id] || groundMat[id]);
    // The water's push on a row of a building (rightward, as a head of water x cells). A building is
    // a box: its walls, doors and windows keep the water out - or, broken in, the water running
    // through its rooms spends its head on all that is in them, its partitions, stairs and far wall
    // - so the push on it is the water against its outer face upstream less that against its face
    // downstream: the head of water standing there (as deep as it stands out from the face - under
    // its eaves or a canopy only to their underside - or followed up under them to where it stands
    // open: see pw-sim's waterHead), and, running at it, its surge. Water as deep on both sides of
    // it pushes it no way at all. An open frame - a hall on pillars, a gate - the water runs
    // through, pushing only on the share of the row its frame fills; and water poured in at an open
    // ground floor runs on into it, so a short-lived flood pushes such a building less. A row
    // pushed against the ground - a vault in its pit, a wall dug into a slope - the ground holds.
    function waterOn(S, state, y, xl, xr, frame) {
      const push = headOf(xl - 1, y, 1) - headOf(xr + 1, y, -1);
      if (!push || groundAt(push > 0 ? xr + 1 : xl - 1, y)) return 0;
      return push * frame / (xr - xl + 1);
    }
    const groundAt = (x, y) => x < 1 || x >= W - 1 || (PW.mat.terrain[mat[y * W + x] & ID_MASK] === 1 && phase[mat[y * W + x] & ID_MASK] === PW.PHASE.SOLID) || groundUnder(y * W + x);
    // (the head of water at (x, y) pushing the way `dir`, 0 out of the water: the deepest it stands
    // in that row out from there, as far as FACE_REACH)
    // (the rows are looked at going down: how high each column's water reaches, kept from the row
    // above, so a column is climbed once an analysis)
    const colRow = new Map(), colTop = new Map();
    function headOf(x, y, dir) {
      if (x < 1 || x >= W - 1) return 0;
      const m = mat[y * W + x];
      if ((m & ID_MASK) !== M.WATER) return 0;
      let h = world.waterHead ? world.waterHead(x, y) : 1;
      for (let s = 0, cx = x; s < FACE_REACH && cx >= 1 && cx < W - 1 && (mat[y * W + cx] & ID_MASK) === M.WATER; s += 1, cx -= dir) {
        let top;
        if (colRow.get(cx) === y - 1) top = colTop.get(cx);
        else { top = y; for (let j = (y - 1) * W + cx; y - top < WATER_HEAD_MAX && top > 1 && (mat[j] & ID_MASK) === M.WATER; j -= W) top -= 1; }
        colRow.set(cx, y); colTop.set(cx, top);
        if (y - top + 1 > h) h = y - top + 1;
      }
      return (m & 0x80) && ((m & 0x40) ? 1 : -1) === dir ? h + SURGE_HEAD : h;
    }
    // (by material: frame, and what holds frame up - ground, or structure it does not own)
    const frameOf = new Uint8Array(ID_MASK + 1), holds = new Uint8Array(ID_MASK + 1);
    for (let id = 0; id <= ID_MASK; id += 1) {
      frameOf[id] = isStructure(id) ? 1 : 0;
      holds[id] = phase[id] === PW.PHASE.SOLID && (groundMat[id] === 1 || structural[id] === 1) ? 1 : 0;
    }
    // THREE LAYERS (the user's, 12-11; PS's half): a structure made for the BACK grid (PW.layers' - a
    // world-shaped grid over the world by delegation) judges only the buildings stamped in it (its
    // held), and stands them on what is solid in the MIDDLE - the world under it: its ground, a road, a
    // line's casing, anything solid that holds a frame up and is no building's - a frame cell beside it
    // there is held (the plan's cross-grid support; s7's tower had 7 cells resting on the bundle and the
    // street, not the ground). The world's own structure leaves those buildings to the back's. (Off,
    // with no back grid: every building, as before)
    const under = world.isBackGrid ? Object.getPrototypeOf(world) : null;
    if (under && !Object.prototype.hasOwnProperty.call(world, 'held')) world.held = new Set();
    if (under && !Object.prototype.hasOwnProperty.call(world, 'clearing')) world.clearing = undefined;   // (its own clearing state, not the world's by delegation)
    // (a building with no canvas - a tee junction of the roots' and pipes', FLOW_TEES: a node, no body of cells to bear - is none of the
    // structure's: skipped and counted, stats.noCanvas. FLOW_TEES on, its junction threw at areaOf's canvas.width and stopped the match:
    // the 12-25 test-fix batch, s7/s3/s11, confirmed with flags=FLOW_TEES:0)
    const mine = (b) => !!b && (b.canvas ? true : (stats.noCanvas += 1, false)) && (under ? world.held.has(b.id) : !(world.backGrid && world.backGrid.held && world.backGrid.held.has(b.id)));
    // (and a town plate's cells there - the user's 12-12: plates are the middle's engineered ground, as a
    // road is: what stands on one stands on ground. Any other building's middle cell holds nothing up)
    const groundUnder = (i) => {
      if (!under || holds[under.mat[i] & ID_MASK] !== 1) return false;
      const o = PW.getOwner(under, i % W, (i / W) | 0);
      if (!(o > 0 && o < 50000)) return true;
      const p = (under.buildings || [])[o - 1];
      return !!(p && p.plate);
    };
    const building = (id) => { const b = (world.buildings || [])[id - 1] || null; return mine(b) ? b : null; };
    const size = 1 << CHUNK_SHIFT;

    // ---- What a building is made of, now -----------------------------------------------------------
    // The area it can occupy (its canvas, its works and the ground under it).
    function areaOf(b) {
      // (where it stands now: re-founded on its heap - see PW.cores - it stands higher or lower)
      if (b.area && b.area.oy === b.oy && b.area.ground === b.ground) return b.area;
      // (below its floor: its cores, and the stage, piers and walls of a base on a slope)
      // (no canvas - see mine: its body's span alone, or the node's column - a junction has no body either - so a path round mine never throws)
      const span = b.body ? [b.body.left, b.body.right] : [b.nodeX || 0, b.nodeX || 0];
      const works = b.works || span;
      const cw = b.canvas ? b.canvas.width : (stats.noCanvas += 1, span[1] - span[0] + 1), ox = Number.isFinite(b.ox) ? b.ox : span[0];
      b.area = { x0: Math.max(0, Math.min(ox, works[0]) - AREA_PAD), x1: Math.min(W - 1, Math.max(ox + cw, works[1]) + AREA_PAD),
        y0: Math.max(0, b.oy - AREA_PAD), y1: Math.min(H - 1, b.ground + (b.base ? BASE_BELOW : FOOT_BELOW)), oy: b.oy, ground: b.ground };
      return b.area;
    }
    // (the grids an analysis works on, building-sized, kept and cleared for the next one: one
    // analysis after another round a falling building, they were megabytes a second to the garbage
    // collector. An analysis is never inside another)
    const GRIDS = new Map();
    function grid(key, Type, n, clear = true) {
      let a = GRIDS.get(key);
      if (!a || a.length < n) { a = new Type(Math.max(n, a ? a.length * 2 : 0)); GRIDS.set(key, a); }
      else if (clear) a.fill(0, 0, n);
      return a;
    }
    // Classify every cell the building owns: frame (structure, back wall) and fittings in front.
    // Reads the sparse layers chunk by chunk (no per-cell lookups).
    function scan(b) {
      const { x0, x1, y0, y1 } = areaOf(b);
      const gw = x1 - x0 + 3, gh = y1 - y0 + 3;
      const cls = grid('cls', Uint8Array, gw * gh);
      const at = (x, y) => (y - y0 + 1) * gw + (x - x0 + 1);
      let fx0 = Infinity, fy0 = Infinity, fx1 = -Infinity, fy1 = -Infinity, count = 0;
      const fits = [];
      for (let cy = y0 >> CHUNK_SHIFT; cy <= y1 >> CHUNK_SHIFT; cy += 1) {
        for (let cx = x0 >> CHUNK_SHIFT; cx <= x1 >> CHUNK_SHIFT; cx += 1) {
          const c = cy * world.chunksX + cx;
          const own = world.owner[c];
          if (!own) continue;
          const back = world.back[c], deco = world.deco[c];
          const bx = cx << CHUNK_SHIFT, by = cy << CHUNK_SHIFT;
          const ly0 = Math.max(0, y0 - by), ly1 = Math.min(size - 1, y1 - by), lx0 = Math.max(0, x0 - bx), lx1 = Math.min(size - 1, x1 - bx);
          for (let ly = ly0; ly <= ly1; ly += 1) {
            const y = by + ly;
            for (let lx = lx0; lx <= lx1; lx += 1) {
              const l = ly << CHUNK_SHIFT | lx;
              if (own[l] !== b.id) continue;
              const x = bx + lx;
              let k = 0;
              if (frameOf[mat[y * W + x] & ID_MASK]) k = SOLID;
              else if (back && back[l]) k = BACK;
              if (deco && deco[l]) k |= FIT;
              if (!k) continue;
              cls[at(x, y)] = k;
              count += 1;
              if (k & FRAME) { if (x < fx0) fx0 = x; if (x > fx1) fx1 = x; if (y < fy0) fy0 = y; if (y > fy1) fy1 = y; }
              else fits.push(at(x, y));
            }
          }
        }
      }
      // (fits: the fittings standing free of the frame, by cls index)
      fits.sort((a, b) => a - b);
      return { x0, y0, x1, y1, gw, gh, cls, at, count, fx0, fx1, fy0, fy1, fits };
    }
    // As built, from its canvas: per row above the floor, the load (frame above the row), the
    // supporting columns (frame with frame on top), their span and centre, the widest gap between
    // them, and whether the load sat over them.
    // (worked out a row at a time, `cells` of its canvas at most at a go - a tower's is tens of
    // thousands, too many for one tick ahead of need: it goes on from where it was the next time;
    // null until it is done. Asked for with no limit - by an analysis - it is finished then)
    function blueprintOf(b, cells = Infinity) {
      if (b.blueprint) return b.blueprint;
      const c = b.canvas, rows = c.ground, w = c.width;
      const J = b.bpJob || (b.bpJob = { y: 0, total: 0, above: 0, aboveX: 0, prev: new Uint8Array(w), cur: new Uint8Array(w),
        load: new Float32Array(rows), support: new Int32Array(rows), left: new Int32Array(rows).fill(1e9), right: new Int32Array(rows).fill(-1e9),
        supportX: new Float64Array(rows), maxGap: new Int32Array(rows), balanced: new Uint8Array(rows) });
      const { load, support, left, right, supportX, maxGap, balanced } = J;
      for (; J.y < rows && cells > 0; J.y += 1, cells -= w) {
        const y = J.y, cur = J.cur, prev = J.prev;
        for (let x = 0, i = y * w; x < w; x += 1, i += 1) cur[x] = frameOf[c.mat[i] & ID_MASK] || c.back[i] !== 0 ? 1 : 0;
        load[y] = J.above;
        let rowX = 0, rowN = 0, last = -1;
        for (let x = 0; x < w; x += 1) {
          if (!cur[x]) continue;
          rowN += 1; rowX += x + b.ox + 0.5; J.total += 1;
          if (y > 0 && prev[x]) {
            support[y] += 1; supportX[y] += x + b.ox + 0.5; left[y] = Math.min(left[y], x + b.ox); right[y] = Math.max(right[y], x + b.ox);
            if (last >= 0) maxGap[y] = Math.max(maxGap[y], x - last - 1);
            last = x;
          }
        }
        if (J.above) { const centre = J.aboveX / J.above; balanced[y] = centre >= left[y] - TOPPLE_MARGIN && centre <= right[y] + 1 + TOPPLE_MARGIN ? 1 : 0; }
        J.above += rowN; J.aboveX += rowX;
        J.prev = cur; J.cur = prev;
      }
      if (J.y < rows) return null;
      b.bpJob = null;
      b.blueprint = { load, support, supportX, maxGap, left, right, balanced, total: J.total };
      return b.blueprint;
    }
    // (a budget of work, cells: the same building at the scale is k^2 fewer)
    const BLUEPRINT_CELLS = 12000 / (K * K);   // canvas cells a tick worked through ahead of need
    // (the chunks over a building's area as they stand: their versions summed - see PW.markDirty;
    // any change in them but gas drifting through moves it on)
    function versionOf(b) {
      const A = areaOf(b), V = world.chunkHardVersion;
      if (!V) return NaN;
      let v = 0;
      for (let cy = A.y0 >> CHUNK_SHIFT; cy <= A.y1 >> CHUNK_SHIFT; cy += 1) for (let cx = A.x0 >> CHUNK_SHIFT; cx <= A.x1 >> CHUNK_SHIFT; cx += 1) v += V[cy * world.chunksX + cx];
      return v;
    }
    // (nothing in it or round it changed since it was last looked at - no cell broken, laid, fallen
    // or flooded there - and nothing else bears on it: no works on it, no water or tank pushing on
    // it. The same look would find the same: it is not looked at again)
    function unchanged(b) {
      if (b.seenV === undefined || b.site || b.siteWanted || b.growing) return false;
      const now = world.tick || 0;
      if (now - (b.waterAt ?? -1e9) < WET_FOR || (b.ram && now - b.ram.at < RAM_FOR) || tick - (b.floodAt ?? -1e9) < WATER_QUICK) return false;
      return versionOf(b) === b.seenV;
    }

    // ---- Analysis ---------------------------------------------------------------------------------
    // (a building is analysed at most once every REPEAT ticks however often it is hit - but when
    // water first comes against it, `soon`, at once and every WATER_REPEAT ticks for a while: a
    // flood's push is greatest as it strikes, and falls off as the water spreads)
    // (a whole building that stands on unchanged look after look - chipped by flying rubble, its
    // fittings knocked off, nothing of its frame giving - is looked at less and less often: REPEAT,
    // twice that, ... up to REPEAT << CALM_MAX ticks; struck hard - a blast, a heavy piece crushing
    // into it, its ground sinking - it is looked at again at once at the usual pace: see urgent)
    const last = new Map();
    const CALM_MAX = 3;
    function notify(id, soon = false) {
      const b = building(id);
      // (THREE LAYERS: a building held behind the street is its back grid's structure's to look at -
      // told here, the world's, of damage to it - the game's onDamage, a chip - it is told there)
      if (!b && under === null) { const g = world.backGrid; if (g && g.structure && g.held && g.held.has(id)) { g.structure.notify(id, soon); return; } }
      // (what of it is joined to what holds it is made again at the next ask - see wouldHold)
      if (b) holdSets.delete(id);
      // (struck, pushed on, a neighbour come down against it: what that put inside it is looked for
      // soon - see clearOut; once in CLEAR_SOON ticks at most - water pressing on one tells it every tick)
      if (b && !(tick - (b.clearSoonAt ?? -1e9) < CLEAR_SOON)) { b.clearSoon = true; b.clearSoonAt = tick; b.clearStuck = undefined; }
      if (!b || (due.has(id) && !soon)) return;
      if (soon) b.floodAt = tick;
      // (only a whole building calms: one damaged is looked at at the usual pace - what hangs loose
      // on it comes down, its repairs go on, see loosePanels - and so is one water or a tank pushes
      // on now, the push coming and going)
      const now = world.tick || 0, pushed = now - (b.waterAt ?? -1e9) < WET_FOR || (b.ram && now - b.ram.at < RAM_FOR);
      const wait = pushed || !(b.health >= 1) ? REPEAT : REPEAT << Math.min(CALM_MAX, b.calm || 0);
      due.set(id, soon ? Math.min(due.get(id) ?? Infinity, tick + 2) : Math.max(tick + 2, (last.get(id) ?? -1e9) + wait));
    }
    function urgent(id) {
      const b = building(id);
      if (!b) return;
      b.calm = 0;
      // (N99: struck - what of it this cuts loose comes down, site or not: see analyse)
      b.struckAt = tick;
      const at = Math.max(tick + 2, (last.get(id) ?? -1e9) + REPEAT);
      if (due.has(id) && due.get(id) > at) due.set(id, at);
    }
    // (what is found to come away is lifted out of the world as a falling piece on the tick after:
    // for a tower the search and the lifting are each tens of thousands of cells, and are not done
    // in the one tick - nor is anything else looked at in the tick it is lifted)
    const spawnQueue = [];
    const spawnLater = (spec) => { spawnQueue.push(spec); };
    let sweepAt = 0, blueprintAt = 0, printAt = 0;
    function step(budgetMs = 1.5) {
      tick += 1;
      const t0 = performance.now();
      while (spawnQueue.length) fragments.spawn(spawnQueue.shift());
      // (when each building was last being built - see PW.isGrowing - and so a site: see analyse)
      // (it becomes one once it has been judged as it stands, and stands: what damage started the
      // work is judged first)
      for (const b of world.buildings || []) if (b.growing) { b.grewAt = world.tick || 0; if (!b.site) b.siteWanted = true; }
      // (now and then a damaged building is looked at again: what held a bit of it up can go
      // without its knowing - rubble sliding off, a ruin that propped it crumbling, a risen core
      // clearing the heap)
      const all = world.buildings || [];
      if (tick % 15 === 0 && all.length) {
        for (let k = 0; k < all.length; k += 1) {
          const b = all[(sweepAt + k) % all.length];
          if (!mine(b) || b.health === undefined || b.health >= 1 || due.has(b.id) || tick - (last.get(b.id) ?? -1e9) < 60) continue;
          notify(b.id);
          sweepAt = (sweepAt + k + 1) % all.length;
          break;
        }
      }
      // (N151: each raised base printed as built, the first ticks it is looked after - see baseCheck)
      for (let n = 0; printAt < all.length && n < BASE_PRINTS; printAt += 1) {
        const b = all[printAt];
        if (!b || !mine(b) || b.basePrint !== undefined) continue;
        if (!raised(b)) { if (b.body && b.canvas) b.basePrint = null; continue; }
        b.basePrint = printOf(b);
        n += 1;
      }
      for (const [id, at] of due) {
        if (at > tick) continue;
        // (the time has gone - on pieces lifted out, or the last building looked at)
        if (!PW.DETERMINISTIC && performance.now() - t0 > budgetMs) break;
        due.delete(id);
        last.set(id, tick);
        const b = building(id);
        if (b && unchanged(b)) { stats.unchanged = (stats.unchanged || 0) + 1; b.calm = (b.calm || 0) + 1; continue; }
        analyse(b);
      }
      // (with time to spare, a building's blueprint is worked out ahead of the first blow to it - a
      // few of its rows a tick, one building after another - so the analysis right after a blast
      // does not pay for that too: it is the same whenever it is worked out)
      if (all.length && performance.now() - t0 < budgetMs * 0.5) {
        for (let k = 0; k < all.length; k += 1) {
          const b = all[(blueprintAt + k) % all.length];
          if (b.blueprint || !b.canvas) continue;
          if (blueprintOf(b, BLUEPRINT_CELLS)) blueprintAt = (blueprintAt + k + 1) % all.length;
          else blueprintAt = (blueprintAt + k) % all.length;
          break;
        }
      }
      stats.ms = performance.now() - t0;
      stats.maxMs = Math.max(stats.maxMs, stats.ms);
      // (and what has come to lie inside the finished buildings carried out of them: see clearOut)
      const t1 = performance.now();
      clearOut();
      stats.clearMs = performance.now() - t1;
      stats.clearMaxMs = Math.max(stats.clearMaxMs || 0, stats.clearMs);
    }
    // Mark the building's frame that is anchored - joined, 8-connected, to ground or to structure
    // it does not own - in `state`; [frame cells, anchored cells]. (A tower is a hundred thousand
    // cells, its rooms walled behind: its frame is searched in runs - unbroken stretches of a row -
    // each joined to the runs it touches, corners too, in the rows above and below.)
    // (a core of its own breached open - the user's enemy cores, PW.cores - holds none of it up: its
    // field holds the ball, out in the open, not the building round it; a raised tower blown off its
    // legs with its cores opened stood on them, whole - k = 1, pw-base-legs. Its matter: the core's
    // vault box and its column, as PW.cores keeps them)
    const OPEN_SIDE = sci(13), OPEN_UP = sci(17), OPEN_DOWN = sci(11);
    function openCoreAt(b, x, y) {
      for (const c of b.cores || []) {
        const v = c.vault;
        if (c.breach && v && x >= Math.min(v.x0, c.x - OPEN_SIDE) && x <= Math.max(v.x1, c.x + OPEN_SIDE) && y >= Math.min(v.lid, c.y - OPEN_UP) && y <= Math.max(v.bottom, c.y + OPEN_DOWN)) return true;
      }
      return false;
    }
    function anchor(b, S, state) {
      const { cls, at, gw } = S;
      const fy0 = S.fy0, fx0 = S.fx0, fx1 = S.fx1, runRows = S.fy1 - S.fy0 + 1;
      const rowAt = new Int32Array(runRows + 1), runX0 = [], runX1 = [], held = [];
      let frame = 0, anchored = 0;
      // (ground, or structure the building does not own, next to frame at cls index j, world i)
      // (N99: structure it does not own holds it only if that itself stands on the ground - a
      // neighbour's floor left hanging after a collapse holds nothing up)
      const support = (j, i) => {
        if (cls[j] & FRAME) return false;
        const id = mat[i] & ID_MASK;
        return (holds[id] === 1 && grounded(i) && !(id === M.CORE && openCoreAt(b, i % W, (i / W) | 0))) || groundUnder(i);
      };
      // The main base's armoured block floats over its pit, held up by its core's field for as
      // long as the core lives.
      const f = b.floating;
      const floats = !!f && (b.cores || []).some((core) => (mat[core.y * W + core.x] & ID_MASK) === M.CORE);
      for (let y = fy0; y <= S.fy1; y += 1) {
        rowAt[y - fy0] = runX0.length;
        const floatRow = floats && y >= f.top && y <= f.bottom;
        for (let x = fx0, k = at(x, y), i = y * W + x; x <= fx1; x += 1, k += 1, i += 1) {
          if (!(cls[k] & FRAME)) continue;
          const start = x;
          let seed = 0;
          for (; x <= fx1 && (cls[k] & FRAME); x += 1, k += 1, i += 1) {
            // (a core holds itself up by its field - risen out of the ruins too, hanging over the
            // wreck - and whatever is built onto it)
            if (!seed && ((mat[i] & ID_MASK) === M.CORE || (y + 1 < H && support(k + gw, i + W)) || (x + 1 < W && support(k + 1, i + 1)) || (x > 0 && support(k - 1, i - 1)) || (y > 0 && support(k - gw, i - W))
              || (floatRow && x >= f.left && x <= f.right))) seed = 1;
          }
          frame += x - start;
          runX0.push(start); runX1.push(x - 1); held.push(seed);
        }
      }
      rowAt[runRows] = runX0.length;
      const runs = runX0.length, runRow = new Int32Array(runs), stack = [];
      for (let r = 0; r < runRows; r += 1) for (let q = rowAt[r]; q < rowAt[r + 1]; q += 1) runRow[q] = r;
      for (let q = 0; q < runs; q += 1) if (held[q]) stack.push(q);
      while (stack.length) {
        const q = stack.pop(), a = runX0[q] - 1, z = runX1[q] + 1;
        for (let r = runRow[q] - 1; r <= runRow[q] + 1; r += 2) {
          if (r < 0 || r >= runRows) continue;
          // (the first run in that row reaching a, then each on that starts by z)
          let lo = rowAt[r], hi = rowAt[r + 1];
          while (lo < hi) { const mid = (lo + hi) >> 1; if (runX1[mid] < a) lo = mid + 1; else hi = mid; }
          for (let s = lo; s < rowAt[r + 1] && runX0[s] <= z; s += 1) if (!held[s]) { held[s] = 1; stack.push(s); }
        }
      }
      for (let q = 0; q < runs; q += 1) {
        if (!held[q]) continue;
        const k = at(runX0[q], fy0 + runRow[q]), n = runX1[q] - runX0[q] + 1;
        state.fill(1, k, k + n);
        anchored += n;
      }
      return [frame, anchored];
    }
    // Does the structure at world cell i stand on the ground - joined, solid cell to solid cell (any
    // building's, corners too), to the ground, or to a core (which holds itself up by its field)?
    // A neighbour's floor left hanging after a collapse holds nothing up, nor does a prop standing
    // on one. (The ground is the world's: a building's own pillars and footings, made of stuff that
    // is ground to the rest, stand only on what they stand on. Searched down first, so a standing
    // building finds its ground at once; each part found is remembered for the rest of the
    // analysis - all of it stands, or none of it.)
    // (cells searched, at most - an area: the same structure at the scale is k^2 fewer)
    const GROUND_SEARCH = 300000 / (K * K);
    let groundedOf = new Map();
    const owned = (i) => { const o = PW.getOwner(world, i % W, (i / W) | 0); return o > 0 && o < 50000; };
    function grounded(i0) {
      const id0 = mat[i0] & ID_MASK;
      if (id0 === M.CORE || (groundMat[id0] === 1 && !owned(i0)) || groundUnder(i0)) return true;
      const known = groundedOf.get(i0);
      if (known !== undefined) return known;
      const seen = new Set([i0]), stack = [i0];
      let found = false;
      while (stack.length) {
        const i = stack.pop(), id = mat[i] & ID_MASK;
        if (id === M.CORE || (groundMat[id] === 1 && !owned(i)) || groundUnder(i)) { found = true; break; }
        const k = groundedOf.get(i);
        if (k !== undefined) { found = k; break; }
        if (seen.size > GROUND_SEARCH) { found = true; break; }
        const x = i % W;
        // (pushed up first, so the way down is tried first)
        for (const j of [i - W - 1, i - W, i - W + 1, i - 1, i + 1, i + W - 1, i + W + 1, i + W]) {
          if (j < 0 || j >= W * H || seen.has(j) || (x === 0 && (j % W) === W - 1) || (x === W - 1 && (j % W) === 0)) continue;
          if (holds[mat[j] & ID_MASK] !== 1) continue;
          seen.add(j); stack.push(j);
        }
      }
      for (const i of seen) groundedOf.set(i, found);
      return found;
    }
    // ---- The base (N151, the user's: a stage's legs carry the building, and it falls when they are blown)
    // A building on a raised deck - a stage on timber pillars, an undercroft's piers, pilotis - bears on
    // the ground through them: each column of its floor carries its share down, through the structure
    // under it - its legs, piers, plinth, footings, a retaining wall - to the ground (or a core, which
    // holds itself up), or straight onto the ground where its floor lies on it. Not through a back wall:
    // the vault painted behind an arcade does not hold its deck up. As built, so many of its columns
    // bear, from here to there (its print, taken the first ticks it is looked after: see step); looked
    // at, so many bear now. Just under its deck it gives way - its floor and all on it coming down as one,
    // the stubs of its legs left to fall after - when
    //   - too few bear for its weight, each carrying FAIL_RATIO times what it did as built: all of them
    //     gone, or lost evenly, it drops into its footprint, grinding down through its legs; lost more
    //     on one side, it comes down onto that side;
    //   - the centre of its weight is past the last that bears: it tips over that way;
    //   - its floor reaches further than a floor spans (SPAN) past the last that bears, as built it did
    //     not: that end sags and it goes over that way; or it spans twice that between them: it drops.
    const raised = (b) => !!(b && b.base && b.base.under && b.body && b.canvas) && !b.floating;
    const deckOf = (b) => ((PW.foundations && PW.foundations.STYLE && PW.foundations.STYLE[b.style]) || {}).deck || DECK;
    // (which columns of b's floor bear it: `floorAt(x)` its floor is over column x, `own(x, y)` its
    // standing structure is at (x, y), `firm(i)` what is at world cell i bears it - how many, their x
    // summed, the first and last, the floor's ends, the widest run of its floor between two that bear
    // nothing, and how deep they go)
    function bearing(b, floorAt, own, firm) {
      const A = areaOf(b), G = b.ground;
      const r = { n: 0, sum: 0, lo: Infinity, hi: -Infinity, fl: Infinity, fr: -Infinity, gap: 0, gapAt: 0, deep: G };
      let run = -Infinity;
      for (let x = A.x0; x <= A.x1; x += 1) {
        if (!floorAt(x)) { run = -Infinity; continue; }
        if (x < r.fl) r.fl = x;
        if (x > r.fr) r.fr = x;
        let y = G;
        while (y <= A.y1 && own(x, y)) y += 1;
        if (y <= A.y1 && !firm(y * W + x)) { run += 1; continue; }
        if (run > r.gap) { r.gap = run; r.gapAt = x - (run >> 1); }
        run = 0;
        r.n += 1; r.sum += x + 0.5;
        if (x < r.lo) r.lo = x;
        if (x > r.hi) r.hi = x;
        if (y > r.deep) r.deep = y;
      }
      return r;
    }
    // (as built: everything of it stands)
    function printOf(b) {
      const G = b.ground;
      const own = (x, y) => ownerAt(x, y) === b.id && frameOf[mat[y * W + x] & ID_MASK] === 1;
      const P = bearing(b, (x) => own(x, G) || (ownerAt(x, G - 1) === b.id && (frameOf[mat[(G - 1) * W + x] & ID_MASK] === 1 || !!PW.getLayer(world, 'back', x, G - 1))),
        own, (i) => { const id = mat[i] & ID_MASK; return id === M.CORE || holds[id] === 1; });
      const mid = (b.body.left + b.body.right + 1) / 2;
      P.centred = P.n > 0 && mid >= P.lo - TOPPLE_MARGIN && mid <= P.hi + 1 + TOPPLE_MARGIN;
      P.G = G;
      return P;
    }
    // (now, with its frame that stands marked in `state`: how it fails, or null - `load` its frame over
    // its floor, `loadX` their x summed)
    function baseCheck(b, S, state, bp, load, loadX) {
      const P = b.basePrint;
      if (!P || !P.n || load < MIN_LOAD) return null;
      const { cls, at } = S, G = b.ground;
      const own = (x, y) => { const k = at(x, y); return (cls[k] & SOLID) !== 0 && state[k] === 1; };
      const now = bearing(b, (x) => state[at(x, G - 1)] === 1 || own(x, G), own, (i) => {
        const id = mat[i] & ID_MASK;
        if (id === M.CORE) return !openCoreAt(b, i % W, (i / W) | 0);
        return holds[id] === 1 && PW.getOwner(world, i % W, (i / W) | 0) !== b.id && grounded(i);
      });
      const built = bp.total / P.n, centre = loadX / load;
      const failed = (reason, dir, more) => ({ y: G + deckOf(b), dir, reason, load, support: now.n, built, builtSupport: P.n, under: true, base: P.deep, ...more });
      if (!now.n || load / now.n > FAIL_RATIO * Math.max(LEAST_LOAD, built)) {
        // (which side lost more: how far what still bears it has moved from where it bore as built)
        const shift = now.n ? (now.sum / now.n - P.sum / P.n) / (P.hi - P.lo + 1) : 0;
        const even = now.n < P.n * 0.08 || Math.abs(shift) < 0.1;
        return failed(even ? 'pancake' : 'crushed', shift > 0 ? -1 : 1, { shift });
      }
      if (P.centred && (centre < now.lo - TOPPLE_MARGIN || centre > now.hi + 1 + TOPPLE_MARGIN)) return failed('overhang', centre < now.lo ? -1 : 1);
      if (now.fr - now.hi > Math.max(SPAN, P.fr - P.hi + SPAN / 2)) return failed('crushed', 1, { reach: now.fr - now.hi });
      if (now.lo - now.fl > Math.max(SPAN, P.lo - P.fl + SPAN / 2)) return failed('crushed', -1, { reach: now.lo - now.fl });
      if (now.gap > Math.max(2 * SPAN, P.gap + SPAN)) return failed('pancake', 1, { gap: now.gap });
      return null;
    }
    function analyse(b) {
      if (!b) return null;
      stats.analysed += 1;
      groundedOf = new Map();
      const S = scan(b);
      const { cls, at, gw, gh } = S;
      const report = { id: b.id, frame: 0, anchored: 0, detached: 0, failed: null, orphans: 0 };
      // (no frame left: a ruin - but not a building still going up, its cores laid first and its frame
      // to come: read as a wreck the moment its plate's laying stirred its lot, a fresh farm was ruined
      // 14 ticks after its founding, its conduit node dead, the line to it taken up - s7, WGM's trace)
      if (S.fx1 < S.fx0) { if (b.underConstruction) return report; b.health = 0; b.ruined = true; loosePanels(b); return report; }
      // Anchored frame: joined to ground or to structure the building does not own (8-connected).
      const state = grid('state', Uint8Array, gw * gh);   // 1 anchored frame
      [report.frame, report.anchored] = anchor(b, S, state);
      // (the parts not anchored are searched cell by cell, on cls indices: frame lies inside the
      // scan's padded box, so a cell's 8 neighbours are k + NEAR)
      const queue = grid('queue', Int32Array, S.count + 1, false), NEAR = [-gw - 1, -gw, -gw + 1, -1, 1, gw - 1, gw, gw + 1];
      // A building going up - built or repaired cell by cell (b.growing) - is a construction site
      // (b.site) from the first time it is worked until it is all but whole (SITE_DONE), even
      // while the work pauses or stalls. What is being put up is not yet joined to what holds it -
      // a lintel over a doorway before its jambs, a floor put up before the pillars under it, the
      // heap or the risen core it was built against cleared away - so while the work goes on
      // (within SITE_IDLE of it), a site's loose parts are held up by the works (scaffolded);
      // abandoned, they come down as rubble where they are. Only once a site has lost much of
      // its frame (`lost`: a blast, a heavy piece through it - frame destroyed, not just cut off)
      // do its loose parts fall as any building's do. And a site is never judged against its
      // blueprint (half built, every storey of it falls short of it), only by what stood (below).
      // (N99: nor do the works hold up what a blow cut loose - struck since it was last looked at,
      // a blast, a piece crushing into it, its ground sinking, or giving way itself at the last
      // look: its crown knocked off its roof, the stubs of its storeys left over the break, a roof
      // on what is left of the tower come down. What they put up ahead of its supports they hold)
      const site = !!b.site, working = site && (world.tick || 0) - (b.grewAt ?? -1e9) <= SITE_IDLE;
      const struck = site && b.struckAt !== undefined && b.struckAt >= (b.lookedAt ?? -1);
      const bp = blueprintOf(b);
      // (a site its crews have let down since it was last looked at - on to what is left of its heap,
      // see PW.repair's sink - has not lost to a blow what the move cost it: what it has now is what it
      // goes on from. Let down two rows on seed 7 at ?scale=2, a tower going up again left 52 cells of
      // its frame on the bundle under it, and judged as one blown, the new columns its crews had just
      // put up gave way. Its storeys are still looked at as a site's are - see gave below)
      const moved = site && b.siteSunk !== undefined && (b.sunk || 0) !== b.siteSunk;
      b.siteSunk = site ? (b.sunk || 0) : undefined;
      if (moved && b.grownFrame !== undefined) b.grownFrame = Math.min(b.grownFrame, report.frame);
      const lost = site && !!b.asBuilt && report.frame < (b.grownFrame ?? 0) - GROW_LOSS;
      // Parts no longer joined to anything fall; small bits crumble.
      if (report.anchored < report.frame) {
        const seen = grid('seen', Uint8Array, gw * gh);
        // (world index of the cell at cls index k)
        const toCell = (k) => ((k / gw | 0) - 1 + S.y0) * W + (k % gw) - 1 + S.x0;
        for (let y = S.fy0; y <= S.fy1; y += 1) for (let x = S.fx0, k0 = at(S.fx0, y); x <= S.fx1; x += 1, k0 += 1) {
          if (!(cls[k0] & FRAME) || state[k0] || seen[k0]) continue;
          const part = [];
          let top = 0;
          queue[top++] = k0;
          seen[k0] = 1;
          while (top) {
            const kp = queue[--top];
            part.push(toCell(kp));
            for (let d = 0; d < 8; d += 1) {
              const k = kp + NEAR[d];
              if ((cls[k] & FRAME) && !state[k] && !seen[k]) { seen[k] = 1; queue[top++] = k; }
            }
          }
          // (N99: the works hold up only what their props can reach - a floor put up ahead of its
          // pillars, a lintel before its jambs, a storey or so over what is below; a roof cut loose
          // with the tower gone from under it has nothing for a prop to stand on, and comes down)
          if (site && !lost && !struck && (!working || propped(part))) {
            if (working) { stats.scaffolded = (stats.scaffolded || 0) + part.length; continue; }
            crumble(part); stats.crumbled += part.length; report.detached += part.length; continue;
          }
          report.detached += part.length;
          if (part.length < CRUMBLE_ONLY) { crumble(part); stats.crumbled += part.length; continue; }
          // A big part drops into the footprint under it, grinding down; a small one tumbles.
          const big = part.length >= BIG_PART;
          spawnLater({ cells: part.concat(fittingsOn(S, part)), owner: b.id, drop: big, floor: b.ground, base: b.ground,
            omega: big ? 0 : ((PW.hash2(x, y) % 7) - 3) * 0.05 });
          if (big) (b.failures || (b.failures = [])).push('drop');
          stats.detached += 1;
          // (the last part that came away, for the tests: where, how big, how much of it wall)
          let px0 = Infinity, py0 = Infinity, px1 = -Infinity, py1 = -Infinity, walls = 0;
          for (const i of part) { const ix = i % W, iy = (i / W) | 0; if (ix < px0) px0 = ix; if (ix > px1) px1 = ix; if (iy < py0) py0 = iy; if (iy > py1) py1 = iy; if (cls[at(ix, iy)] === BACK) walls += 1; }
          stats.lastDetached = { id: b.id, cells: part.length, walls, box: [px0, py0, px1, py1] };
        }
      }
      // Each row above the floor: load per support against the blueprint, and overhang (the
      // building's own columns only: a skybridge it owns rests on its neighbour, not on it).
      // A site is judged so only once it has lost much of what stood - and then against what
      // each row carried at its most (b.asBuilt), not against its blueprint; and no gap is too
      // wide on a site (its floors go up ahead of their pillars).
      // (THREE LAYERS: a town plate behind the street is the town's urbanised ground - the plan's R2a, its
      // FOUNDATION block down to the middle's ground under it - not a building of storeys: its rows are not
      // judged by what each carries against its blueprint. The buildings stood on it take its deck's
      // top rows as their own footings - s7's plate #19: 12-53 of its own cells left in its top rows over
      // 571 columns, its blueprint's 369 a row - and judged so, it pancaked in peace when a neighbour's
      // level-up had it looked at. What is cut off of it still comes away; a blast still breaks it)
      // (in either grid: a plate in the middle, its deck blown by three r9 blasts under a compound, was
      // judged row by row, pancaked whole and read ruined 15 s on - WGM's plate-mend lab, 12-15)
      const judge = (!site || lost) && !b.plate;
      const ref = site ? b.asBuilt : bp;
      const rows = bp.load.length, rowLoad = new Float32Array(rows), rowSup = new Int32Array(rows);
      const cx0 = Math.max(S.fx0, b.body.left - BODY_PAD), cx1 = Math.min(S.fx1, b.body.right + BODY_PAD);
      let load = 0, loadX = 0, fail = null, pushed = 0;
      // (only a building water has pressed on lately - see pw-sim's pushOn - or a tank has rammed:
      // its push, the way it drives, on the storeys it struck - see PW.tanks' ram)
      const wet = (world.tick || 0) - (b.waterAt ?? -1e9) < WET_FOR;
      const ram = b.ram && (world.tick || 0) - b.ram.at < RAM_FOR ? b.ram : null;
      colRow.clear(); colTop.clear();
      for (let y = S.fy0; y <= Math.min(S.fy1, b.ground - 1); y += 1) {
        const r = y - b.oy;
        let rowN = 0, rowX = 0, carried = 0, carriedX = 0, left = Infinity, right = -Infinity, last = -1, gap = 0, gapAt = 0, xl = -1, xr = -1;
        for (let x = cx0, k = at(cx0, y); x <= cx1; x += 1, k += 1) {
          if (!state[k]) continue;
          if (xl < 0) xl = x;
          xr = x;
          rowN += 1; rowX += x + 0.5;
          if (state[k - gw]) {
            carried += 1; carriedX += x + 0.5; if (x < left) left = x; if (x > right) right = x;
            if (last >= 0 && x - last - 1 > gap) { gap = x - last - 1; gapAt = (x + last) >> 1; }
            last = x;
          }
        }
        const support = carried;
        if (r >= 0 && r < rows) { rowLoad[r] = load; rowSup[r] = support; }
        // (N99: a site is not judged as it goes up - but a storey of it that has lost most of what
        // it stood on at its most was struck, not built: that storey is judged, against its
        // blueprint. A roof left on a strip of the tower under it comes down)
        const gave = site && !judge && r >= 0 && r < rows && b.mostSupport && b.mostSupport[r] > 0 && support < b.mostSupport[r] * SITE_GIVE;
        const against = gave ? bp : ref;
        if ((judge || gave) && r >= 0 && r < rows && load >= MIN_LOAD && against.support[r] > 0 && bp.support[r] > 0) {
          const built = against.load[r] / against.support[r];
          const centreX = loadX / load;
          if (!support || load / support > FAIL_RATIO * Math.max(LEAST_LOAD, built)) {
            // Crushed: the side that lost more of its support drops, pivoting about the far edge;
            // when it lost them evenly it comes straight down into its footprint. (Which side lost
            // more: how far what still carries it has moved from where its supports stood as
            // built - a sliver of wall left at a corner does not count as the side standing.)
            const span = bp.right[r] - bp.left[r] + 1;
            const shift = support ? (carriedX / support - bp.supportX[r] / bp.support[r]) / span : 0;
            const dir = shift > 0 ? -1 : 1;
            const even = support < against.support[r] * 0.08 || Math.abs(shift) < 0.1;
            fail = { y, dir, pivotX: dir < 0 ? (support ? right + 1 : bp.right[r] + 1) : (support ? left : bp.left[r]),
              reason: even ? 'pancake' : 'crushed', load, support, built, shift, row: r, builtSupport: against.support[r] };
          } else if (!site && gap > Math.max(ROW_SPAN, bp.maxGap[r] * 1.5 + GAP_SLACK) && state[at(gapAt, y - 1)]) {
            // Its walls blown out from under it: what is left of the row above spans a gap far
            // wider than anything it spanned as built, and comes down into it.
            fail = { y, dir: 1, pivotX: gapAt, reason: 'pancake', load, support, built, gap };
          } else if (bp.balanced[r] && (centreX < left - TOPPLE_MARGIN || centreX > right + 1 + TOPPLE_MARGIN)) {
            const dir = centreX < left ? -1 : 1;
            fail = { y, dir, pivotX: dir < 0 ? left : right + 1, reason: 'overhang', load, support, built };
          }
          // (keep going down: the lowest failing row brings the most down)
        }
        // Swept: the water against it - or a tank ramming it - above here pushes more than this row
        // of its frame takes.
        if ((wet || ram) && xl >= 0) {
          if (wet) pushed += waterOn(S, state, y, xl, xr, rowN);
          if (ram && y >= ram.y0 && y <= ram.y1) pushed += ram.dir * ram.push / (ram.y1 - ram.y0 + 1);
          if (pushed) {
            let holds = 0;
            for (let x = xl, k = at(xl, y), i = y * W + xl; x <= xr; x += 1, k += 1, i += 1) {
              if (state[k]) holds += SHEAR * (cls[k] & SOLID ? hardness[mat[i] & ID_MASK] : BACK_HARD);
            }
            // (a tank shoving it must also slide all the weight over the row along it: a tower
            // stands its ram where a barn goes over - see RAM_GRIP)
            if (ram) holds += load * RAM_GRIP;
            if (Math.abs(pushed) > holds) fail = { y, dir: Math.sign(pushed), reason: 'swept', load, support: carried, push: Math.abs(pushed), holds };
            // (the row nearest giving way, for the tests)
            if (!report.water || Math.abs(pushed) / holds > report.water.share) report.water = { y, push: Math.round(pushed), holds: Math.round(holds), share: Math.abs(pushed) / holds, load };
          }
        }
        load += rowN; loadX += rowX;
      }
      // (N151: what bears its floor, on a raised deck - giving way under the deck brings down all over
      // it, the lowest break of all. Struck before its print was taken, it is taken as it stands now;
      // re-founded on its heap - see PW.cores - it is taken again there. A site going up is judged so
      // only struck or much lost, as above: built up again over a deck long gone, the works hold it)
      if (raised(b) && !b.plate && (!site || lost || struck)) {
        if (b.basePrint === undefined || (b.basePrint && b.basePrint.G !== b.ground)) b.basePrint = printOf(b);
        const under = baseCheck(b, S, state, bp, load, loadX);
        if (under) fail = under;
      }
      if (fail) {
        report.failed = fail;
        (b.failed || (b.failed = [])).push({ reason: fail.reason, y: fail.y, support: fail.support, built: fail.builtSupport, shift: fail.shift && +fail.shift.toFixed(3), row: fail.row,
          push: fail.push && Math.round(fail.push), holds: fail.holds && Math.round(fail.holds), load: fail.load && Math.round(fail.load), under: fail.under, dir: fail.dir });
        collapse(b, fail, S, state);
      }
      report.orphans = clearFittings(b, S, state);
      const standing = report.anchored - (fail ? fail.cells || 0 : 0);
      // (a site: the most frame it had, the most that stood and what each row carried then;
      // judged, what it has and what stands now - it is judged against that from here on)
      if (site) {
        // (the most each storey has stood on, as it went up - see gave above; given way, what is left
        // of it is what it is built up again from - the storeys over the break from nothing)
        if (!b.mostSupport || b.mostSupport.length !== rows) b.mostSupport = new Int32Array(rows);
        if (fail) { const fr = fail.row ?? (fail.y - b.oy); for (let r = 0; r < rows; r += 1) b.mostSupport[r] = r < fr ? 0 : rowSup[r]; }
        else for (let r = 0; r < rows; r += 1) if (rowSup[r] > b.mostSupport[r]) b.mostSupport[r] = rowSup[r];
        b.grownFrame = lost ? report.frame - (fail ? fail.cells || 0 : 0) : Math.max(b.grownFrame ?? 0, report.frame);
        if (!fail && (judge || standing >= (b.grownAnchored ?? 0))) { b.grownAnchored = standing; b.asBuilt = { load: rowLoad, support: rowSup }; }
        else if (fail) b.grownAnchored = standing;
      } else if (b.siteWanted && !fail) {
        // (judged as it stands, and standing: a site from now on, as it is now)
        b.site = true; b.siteWanted = false;
        b.grownFrame = report.frame; b.grownAnchored = standing; b.asBuilt = { load: rowLoad, support: rowSup };
      }
      report.site = site;
      // (nothing gave and it stands as it stood: calmer - see notify)
      const was = b.health;
      b.health = Math.max(0, Math.min(1, standing / Math.max(1, bp.total)));
      b.calm = fail || report.detached || was === undefined || Math.abs(b.health - was) > 0.002 ? 0 : (b.calm || 0) + 1;
      // (nor is one going up for the first time a ruin for standing short of its blueprint - it is built
      // from nothing: read ruined below a quarter, every new building's conduit node died at its first
      // looks and its fresh line was taken up behind it - s7's farms and first ring lots)
      b.ruined = b.health < 0.25 && !b.underConstruction;
      // (all but whole, and no longer being worked: a building like any other again)
      if ((site || b.siteWanted) && b.health >= SITE_DONE && !PW.isGrowing(world, b)) { b.site = false; b.siteWanted = false; b.asBuilt = null; b.grownAnchored = undefined; b.grownFrame = undefined; b.mostSupport = null; }
      if (b.health < 1) loosePanels(b);
      // (the water has just come against it: looked at again soon - see notify)
      if (!fail && tick - (b.floodAt ?? -1e9) < WATER_QUICK) due.set(b.id, tick + WATER_REPEAT);
      // (how it stood when looked at - what it shed of its fittings counted in: see unchanged)
      b.seenV = fail ? undefined : versionOf(b);
      b.lookedAt = tick;
      stats.last = report;
      return report;
    }
    // (round a damaged building, the bits of its ruins and their panels stand only while something
    // holds them: see pw-stability's loose)
    function loosePanels(b) {
      if (!world.stability || !world.stability.looseLater) return;
      const A = areaOf(b);
      world.stability.looseLater(A.x0 - PANEL_SIDE, A.y0 - PANEL_UP, A.x1 + PANEL_SIDE, A.y1);
    }
    // Fittings in front that hang on a falling part (a sign on its wall, a lamp on its corner) go
    // with it: those joined to it through other fittings.
    // (on cls indices - a part is tens of thousands of cells: the same search, in the same order)
    const AROUND = (gw) => [-gw - 1, -gw, -gw + 1, -1, 0, 1, gw - 1, gw, gw + 1];
    function fittingsOn(S, part) {
      const { cls, at, gw, x0, y0 } = S, around = AROUND(gw);
      const out = [], seen = grid('fitSeen', Uint8Array, S.gw * S.gh);
      const queue = [];
      for (const i of part) queue.push(at(i % W, (i / W) | 0));
      for (let q = 0; q < queue.length; q += 1) {
        const k0 = queue[q];
        for (let d = 0; d < 9; d += 1) {
          const k = k0 + around[d];
          if (cls[k] !== FIT || seen[k]) continue;
          seen[k] = 1; out.push((((k / gw) | 0) - 1 + y0) * W + (k % gw) - 1 + x0); queue.push(k);
        }
      }
      return out;
    }
    // Fittings (front deco the building owns) left with nothing holding them come down: one stays
    // while it is joined to standing frame or stands on something solid.
    function clearFittings(b, S, state) {
      const { cls, gw, gh, x0, y0 } = S;
      const held = grid('held', Uint8Array, gw * gh);
      const queue = [];
      // (fittings over the frame travel with it; these are the free-standing ones)
      for (const k of S.fits) {
        const x = (k % gw) - 1 + x0, y = ((k / gw) | 0) - 1 + y0;
        // (standing on firm ground or structure: loose debris under it can slide away)
        if (phase[mat[Math.min(H - 1, y + 1) * W + x] & ID_MASK] === PW.PHASE.SOLID || state[k + 1] || state[k - 1] || state[k + gw] || state[k - gw]) { held[k] = 1; queue.push(k); }
      }
      for (let q = 0; q < queue.length; q += 1) {
        const kq = queue[q];
        for (let dy = -gw; dy <= gw; dy += gw) for (let dx = -1; dx <= 1; dx += 1) {
          const k = kq + dy + dx;
          if (cls[k] === FIT && !held[k]) { held[k] = 1; queue.push(k); }
        }
      }
      let removed = 0;
      for (const k of S.fits) {
        if (held[k]) continue;
        const x = (k % gw) - 1 + x0, y = ((k / gw) | 0) - 1 + y0;
        if (PW.getOwner(world, x, y) !== b.id || !PW.getLayer(world, 'deco', x, y)) continue;
        const color = PW.getLayer(world, 'deco', x, y);
        PW.setLayer(world, 'deco', x, y, 0);
        if (!isStructure(mat[y * W + x] & ID_MASK) && !PW.getLayer(world, 'back', x, y)) PW.setOwner(world, x, y, 0);
        removed += 1;
        if (world.particles && (PW.hash2(x, y) & 7) === 0) world.particles.spawn(x + 0.5, y + 0.5, ((PW.hash3(x, y, 5) & 255) / 255 - 0.5) * FIT_FLING, -FIT_HOP, M.DEBRIS, color, PW.PARTICLE.LAND, 6, 0);
      }
      stats.orphans += removed;
      return removed;
    }
    // (could the works' props hold this part up: something to stand on within SCAFFOLD_REACH of
    // open air under it, in some column of it - the ground, or structure that itself stands on the
    // ground, or a heap on either (a prop goes down through the heap to what bears it); not another
    // part left hanging, nor a heap on one)
    const SCAFFOLD_REACH = sc(48);
    function propped(part) {
      const low = new Map();
      for (const i of part) { const x = i % W, y = (i / W) | 0; if (!(low.get(x) >= y)) low.set(x, y); }
      for (const [x, y] of low) {
        for (let d = 0, j = (y + 1) * W + x; d <= SCAFFOLD_REACH && j < W * H; j += W) {
          const id = mat[j] & ID_MASK;
          if (phase[id] === PW.PHASE.POWDER) continue;
          if (phase[id] < PW.PHASE.POWDER || PW.mat.open[id]) { d += 1; continue; }
          if (grounded(j)) return true;
          break;   // (what is under it is hanging too: no footing there)
        }
      }
      return false;
    }
    // Small bits of frame break up where they are: structure turns to debris that falls, back wall
    // is thrown off as debris.
    function crumble(cells) {
      for (const i of cells) {
        const x = i % W, y = (i / W) | 0;
        const id = mat[i] & ID_MASK;
        if (isStructure(id)) PW.set(world, x, y, breaksTo[id] || M.DEBRIS);
        else {
          const back = PW.getLayer(world, 'back', x, y);
          PW.setLayer(world, 'back', x, y, 0);
          // (in panels: whole patches of it come away as chunks, the rest to dust)
          if (world.particles && (PW.hash2(Math.floor((x + (PW.hash2(y >> 1, 3) & 3)) / 5), Math.floor(y / 5)) % 3) === 0) world.particles.spawn(x + 0.5, y + 0.5, 0, 0, M.DEBRIS, back, PW.PARTICLE.LAND, 6, 0);
        }
        PW.setOwner(world, x, y, 0);
      }
    }
    // The building gives way at row fail.y: a jagged band crumbles and everything above it falls as
    // one piece, free - nothing swings it about a hinge. Coming straight down into its footprint
    // it sinks into it storey by storey; come down on the stump of one side only (the side that
    // lost its supports gone from under it), that is where it strikes, and the blow turns it over
    // that way; and wherever it strikes it folds up and breaks apart as its frame lets it (see
    // pw-fragments' strike, crumple and breaks).
    function collapse(b, fail, S, state) {
      const { at } = S;
      // (coming down: the men near it know, and get out from under it while its pieces fall - the
      // user's, 2026-12-04; see PW.troops.warn)
      if (PW.troops && PW.troops.warn) PW.troops.warn(world, b, FALL_WARN);
      const yf = fail.y;
      const piece = [], band = [];
      const jags = new Int8Array(S.fx1 - S.fx0 + 1);
      for (let x = S.fx0; x <= S.fx1; x += 1) jags[x - S.fx0] = (PW.hash2(Math.floor(x / JAG_RUN), yf) % (2 * JAG + 1)) - JAG;    // the break is ragged
      if (fail.under) {
        // (N151: given way under its deck, what comes down is the building and all joined to it over
        // the break - not a retaining wall or a flight of steps standing apart on its own footing -
        // and the band crumbles under it only)
        const { gw, gh } = S, NEAR = [-gw - 1, -gw, -gw + 1, -1, 1, gw - 1, gw, gw + 1];
        const queue = grid('queue', Int32Array, S.count + 1, false), seen = grid('under', Uint8Array, gw * gh);
        const over = (k) => { const x = (k % gw) - 1 + S.x0, y = ((k / gw) | 0) - 1 + S.y0; return x >= S.fx0 && x <= S.fx1 && y < yf + jags[x - S.fx0] - BAND_UP; };
        let top = 0, px0 = Infinity, px1 = -Infinity;
        for (let y = Math.max(S.fy0, b.body.top); y < b.ground; y += 1) {
          for (let x = Math.max(S.fx0, b.body.left), k = at(x, y); x <= Math.min(S.fx1, b.body.right); x += 1, k += 1) if (state[k] && !seen[k]) { seen[k] = 1; queue[top++] = k; }
        }
        while (top) {
          const k = queue[--top], x = (k % gw) - 1 + S.x0, y = ((k / gw) | 0) - 1 + S.y0;
          piece.push(y * W + x);
          if (x < px0) px0 = x;
          if (x > px1) px1 = x;
          for (let d = 0; d < 8; d += 1) { const k2 = k + NEAR[d]; if (state[k2] && !seen[k2] && over(k2)) { seen[k2] = 1; queue[top++] = k2; } }
        }
        for (const i of piece) state[at(i % W, (i / W) | 0)] = 0;
        for (let x = Math.max(S.fx0, px0); x <= Math.min(S.fx1, px1); x += 1) {
          const jag = jags[x - S.fx0];
          for (let y = Math.ceil(yf + jag - BAND_UP), k = at(x, y); y <= yf + jag + BAND_DOWN; y += 1, k += gw) if (state[k]) { band.push(y * W + x); state[k] = 0; }
        }
      } else {
        for (let y = S.fy0; y <= S.fy1; y += 1) {
          for (let x = S.fx0, k = at(x, y); x <= S.fx1; x += 1, k += 1) {
            if (!state[k]) continue;
            const jag = jags[x - S.fx0];
            if (y < yf + jag - BAND_UP) { piece.push(y * W + x); state[k] = 0; }
            else if (y <= yf + jag + BAND_DOWN) { band.push(y * W + x); state[k] = 0; }
          }
        }
      }
      if (piece.length < CRUMBLE_ONLY) { crumble(piece.concat(band)); fail.cells = piece.length + band.length; return; }
      crumble(band);
      for (const i of band) if ((PW.hash2(i, 3) & 7) === 0) fragments.puff(i % W, ((i / W) | 0) - 1, 2, PUFF_RX, PUFF_RY);
      // (come down off its legs, it grinds its own stubs down to the ground they stood on)
      const base = fail.base ?? b.ground;
      if (fail.reason === 'pancake') spawnLater({ cells: piece, owner: b.id, drop: true, floor: yf, base, dir: fail.dir });
      else if (fail.reason === 'swept') {
        // (shoved off the way the water pushes: the push over what the row held, over its weight)
        const vx = fail.dir * Math.min(SWEEP_MAX, PW.GRAVITY * (fail.push - fail.holds) / (piece.length * FRAME_WEIGHT) * SWEEP_TIME);
        spawnLater({ cells: piece, owner: b.id, floor: yf, base, dir: fail.dir, vx });
        stats.swept = (stats.swept || 0) + 1;
      } else spawnLater({ cells: piece, owner: b.id, floor: yf, base, dir: fail.dir });
      fail.cells = piece.length + band.length;
      b.collapses = (b.collapses || 0) + 1;
      b.struckAt = tick;   // (what it leaves over the break is struck loose: see analyse)
      (b.failures || (b.failures = [])).push(fail.reason);
      stats.collapses += 1;
      // The stump is checked again, and so are neighbours that leaned on it.
      due.set(b.id, tick + REPEAT);
      for (const other of world.buildings || []) {
        // (a lot cleared for building - see the capital lab - is a record with no body yet)
        if (other === b || !other || !other.body || other.body.right < b.body.left - LEAN_REACH || other.body.left > b.body.right + LEAN_REACH) continue;
        notify(other.id);
      }
    }

    // ---- Clearing out (the user's, 2026-11-24: debris is pushed out of the inside of a fully built
    // building - a system, not a fix) ---------------------------------------------------------------
    // What has come to lie inside a building that stands whole and finished - no site, nothing of it
    // being built or mended (see PW.isGrowing) - rubble, debris, loose earth and stone, sand, ash - is
    // carried out of it: along its rooms and down its stairs to the nearest way out - a door,
    // a gate hall's mouth - and set down outside it, where it settles as any loose ground does. None
    // of it is lost; water drains as it does. A site keeps what lies in it until it is built (see
    // pw-repair).
    // Here each building's way out is worked out - a distance over its rooms from the cells by its
    // openings (its own open cells beside or over open air not its own), the ways one carrying it
    // walks: along the floors, down a flight of stairs over its treads (and up one), up a step, down
    // through a stairwell's opening or a hatch as water goes - a share a tick, with what lies in it found as the rooms are looked over;
    // the carrying is the sim's (pw-sim's carried: a grain at rest goes on a cell by that way). Looked
    // over again every CLEAR_AGAIN ticks - every CLEAR_WAKE while it is being cleared, what is carried
    // having moved - and soon when the building is told of a blow.
    // (at the scale: the cells a tick are budgets of work - the same buildings are k^2 fewer cells, and
    // a building passed over costs its share of them alike; the reaches whole cells, never under 1)
    const CLEAR_LOOK = 3000 / (K * K);   // cells of the buildings' boxes looked at a tick, all together
    const CLEAR_PASS = 8 / (K * K);      // ... a building being carried out of costs the round, passed over
    const CLEAR_AGAIN = 300;      // ticks before a building is looked over again
    const CLEAR_WAKE = 90;        // ticks from one look over a building being cleared to the next
    const CLEAR_WAKES = 1500 / (K * K);  // cells of what was found woken a tick, at most
    const CLEAR_GIVE = 8;         // looks over it with none of it gone out before it is left be (till CLEAR_AGAIN)
    const CLEAR_FOLLOW = 180;     // ticks after a look found it all out that it is looked at again, while ...
    const CLEAR_SETTLE = 600;     // ... the last of it went out no more than this many ticks before (see looked)
    const CLEAR_GRATE = sci(16) + (K > 1 ? 2 : 0);  // cells of grate - a flight's steps - it is carried across, at most (pw-sim's GRATE_DEPTH, a cell more at either end past k = 1 as that is)
    const CLEAR_CLIMB = sci(5);   // cells: the face it is lifted up at most - a stair's tread is 4 (at k = 1)
    const CLEAR_STEP = sci(8);    // cells: the step outside a way out it is set out over, at most (pw-sim's CARRY_STEP)
    const CLEAR_FALL = sci(64);   // cells: how far it falls through a stairwell's opening onto the flight under it, at most
    const LOOSE = new Uint8Array(64);
    // (not earth that stands - a base let into a slope keeps the ground it is cut into)
    for (const m of [M.DEBRIS, M.RUBBLE, M.LOOSE_SOIL, M.LOOSE_STONE, M.SAND, M.ASH]) if (m !== undefined) LOOSE[m] = 1;
    // (found, what had packed down is broken up to be carried: rubble as debris)
    function found(c, i) {
      if ((mat[i] & ID_MASK) === M.RUBBLE) PW.set(world, i % W, (i / W) | 0, (mat[i] & ~ID_MASK) | M.DEBRIS, { quiet: true, keepPaint: true });
      c.found.push(i);
    }
    const OPEN = PW.mat.open;
    // (room in a building's rooms: open air, or standing water - what is carried is waded through it)
    const ROOM = new Uint8Array(64);
    for (let k = 0; k < 64; k += 1) ROOM[k] = OPEN[k] || phase[k] === PW.PHASE.LIQUID ? 1 : 0;
    // (a foundation plate - Q14 - is no building with rooms: its gallery sealed, its deck the ground,
    // nothing is ever carried out of it, and it takes none of the round's looking)
    const finished = (b) => !!(b && b.body && b.canvas && (b.health === undefined || b.health >= 1) && !b.ruined && !b.site && !b.siteWanted
      && !b.plate && !(PW.isGrowing && PW.isGrowing(world, b)));
    let clearAt = 0, soonAt = 0;
    // (the owner of cell (x, y), read straight from its chunk: the clearing looks at many)
    const OWNERS = world.owner, CX = world.chunksX;
    // (a look over building b begun again - in its last look's arrays, the same size; or, that look
    // still carried by while this one is made, in the one before it)
    function startClear(b, old = b.clear) {
      const x0 = Math.max(1, b.body.left - 1), x1 = Math.min(W - 2, b.body.right + 1);
      const y0 = Math.max(1, b.body.top - 1), y1 = Math.min(H - 2, b.ground);
      const w = x1 - x0 + 1, h = y1 - y0 + 1;
      const busy = !!old && !!world.clearing && world.clearing.get(b.id) === old;
      let from = busy ? old.spare : old;
      if (!from || from.dist.length !== w * h) from = null;
      if (busy) old.spare = null;
      // (its lift's shaft, capped over the box - by its roof a row over the body's top - and something
      // loose lying in it: roofed from the start. Read as open sky all the way down to its emitter, what
      // fell down it lay there for good, the column lifting nothing under a cap - s11 at the labyrinth
      // head. Only the shaft's columns, and only then: the rest of a roofline's ornaments keep the look's
      // own rule, and an empty shaft is no part of the way)
      const roofed = new Uint8Array(w);
      const F = PW.ducts && PW.ducts.of ? PW.ducts.of(world) : null;
      if (F) for (const d of F.list) {
        if (d.owner !== b.id || d.grid !== world || !d.top) continue;
        const xa = Math.max(x0, d.x0), xb = Math.min(x1, d.x1);
        let loose = false;
        for (let x = xa; x <= xb && !loose; x += 1) for (let y = Math.max(y0, d.top[x - d.x0] + 1); y < d.emitterY && !loose; y += 1) if (LOOSE[mat[y * W + x] & ID_MASK] === 1) loose = true;
        if (!loose) continue;
        for (let x = xa; x <= xb; x += 1) if (d.top[x - d.x0] < y0 && d.top[x - d.x0] !== d.emitterY) roofed[x - x0] = 1;
      }
      return {
        x0, y0, x1, y1, w, h, qn: 0, head: 0, k: 0, phase: 'seed', found: [], at: tick, canvas: b.canvas, spare: busy ? old : null, roofed,
        dist: from ? from.dist : new Int32Array(w * h), grates: from ? from.grates : new Uint8Array(w * h),
        heap: from ? from.heap : new Uint8Array(w * h), queue: from ? from.queue : new Int32Array(w * h),
      };
    }
    // (a grate it is carried down through: the openings over stairs' flights in the floors, M.PLATFORM -
    // and a roof's drain hatch, a gate hall's ladder hatch - as water runs through them: see pw-sim's
    // grate; not the steps of a flight - see treadAt)
    const HATCH = PW.FLAG.HATCH || 0, FLAGS = world.flags;
    const grateAt = (x, y, id) => {
      if (id === M.PLATFORM) return true;
      if (!HATCH || !structural[id]) return false;
      const f = FLAGS[(y >> CHUNK_SHIFT) * CX + (x >> CHUNK_SHIFT)];
      return !!f && (f[(y & CHUNK_MASK) << CHUNK_SHIFT | (x & CHUNK_MASK)] & HATCH) !== 0;
    };
    const ownerAt = (x, y) => { const o = OWNERS[(y >> CHUNK_SHIFT) * CX + (x >> CHUNK_SHIFT)]; return o ? o[(y & CHUNK_MASK) << CHUNK_SHIFT | (x & CHUNK_MASK)] : 0; };
    // (material id at (x, y) of building b's own design there)
    const designed = (b, x, y, id) => { const c = b.canvas, cx = x - b.ox, cy = y - b.oy; return cx >= 0 && cy >= 0 && cx < c.width && cy <= c.ground && (c.mat[cy * c.width + cx] & ID_MASK) === id; };
    // (cell (x, y) one of the steps of building b's stairs, by its design)
    const STAIR_ROLE = PW.buildingKit && PW.buildingKit.ROLE ? PW.buildingKit.ROLE.STAIR : -1;
    const treadAt = (b, x, y) => { const c = b.canvas, cx = x - b.ox, cy = y - b.oy; return !!c.role && cx >= 0 && cy >= 0 && cx < c.width && cy <= c.ground && c.role[cy * c.width + cx] === STAIR_ROLE; };
    // (column x under a ladder of building b's - a gate hall's, up through the hatch in its ceiling)
    // (by its rows too: the ladder's own, and the floor over its top its hatch is in - a stairwell's
    // opening in the same columns storeys higher is an opening, not its hatch; at ?scale=2 a tower's
    // openings over the gate hall's ladder were taken for hatches, and what was carried dropped down
    // through every floor of it past the flights)
    const ladderAt = (b, x, y) => (b.canvas.ladders || []).some((l) => x >= l.x0 + b.ox - LADDER_PAD && x <= l.x1 + b.ox + LADDER_PAD && y >= l.y0 + b.oy - LADDER_ROOF && y <= l.y1 + b.oy);
    // What is carried goes through the stairs and the floors' openings as one carrying it walks (the
    // user's, 2026-11-25: over the stairs, not through them) - each cell of them in the look, a GRATE:
    // - HATCH_WAY: a roof's drain hatch, a gate hall's ladder hatch: carried down through it, as water
    //   runs, to land where it falls (a ladder is gone down, not walked);
    // - OPENING: a stairwell's opening in a floor: carried down through it only onto a tread of the
    //   flight under it - never down the well beside the flights;
    // - TREAD: a step of a flight: it lies on it, goes down the flight over its treads, off each one's
    //   edge onto the next, never through one; a flight's foot, standing on the floor, is passed along
    //   the floor - as the troops pass it - not climbed over;
    // - PIER_WAY: a gate hall's pier, passed along the floor as a flight's foot is.
    const HATCH_WAY = 1, OPENING = 2, TREAD = 3, PIER_WAY = 4;
    // (cell (x, y) outside building b that what is carried out of it is set out to: room - air, or
    // water - not its own, and not in another building's body: see pw-sim's carried, which sets
    // nothing down there). In a back grid, room only where the middle is open too - the sim's shut: the
    // middle's ground or a town plate there is the floor what lies on it rests on, no way out. (A
    // building with none of its own floor under its ground storey - one core, its one vault and no
    // gallery between vaults - stands on the middle's: every cell of that storey's floor read as a way
    // out, nothing carried to its real ones, its stuff let be - WGM's one core, seed 7)
    const roomIn = (i) => ROOM[mat[i] & ID_MASK] === 1 && !(under && phase[under.mat[i] & ID_MASK] >= PW.PHASE.POWDER);
    function away(b, x, y) {
      if (!roomIn(y * W + x)) return false;
      const o = ownerAt(x, y);
      if (o === b.id) return false;
      const ob = o > 0 && o < 50000 ? building(o) : null;
      return !(ob && ob.body && x >= ob.body.left - 1 && x <= ob.body.right + 1);
    }
    // (cell i of the world in building b: its own and loose, not of its own design)
    function debrisAt(b, i) {
      const id = mat[i] & ID_MASK, x = i % W, y = (i / W) | 0;
      return LOOSE[id] === 1 && ownerAt(x, y) === b.id && !designed(b, x, y, id);
    }
    function clearOut() {
      const all = world.buildings || [];
      if (!all.length) return;
      let look = CLEAR_LOOK;
      const clearing = world.clearing || (world.clearing = new Map());
      // (first those being cleared, looked over again - what is in them moved since - and those told
      // of lately - struck, pushed, a neighbour come down on them; half the looking at most, the round
      // below the rest - each tick begun past the one the last tick's ran out at: the first being
      // cleared in the list had it all, tick after tick, looked over again and again, and one after it
      // waited on it - a stone slid back into a tower lay there 15 s, its look never done: seed 3 at
      // ?scale=2)
      let soon = CLEAR_LOOK / 2, n = 0;
      for (; n < all.length && soon > 0; n += 1) {
        const b = all[(soonAt + n) % all.length];
        if (!mine(b)) continue;
        if (b && b.clear && b.clear.phase !== 'carry' && clearing.has(b.id)) {
          if (!finished(b)) { b.clear = null; continue; }
          const u = lookOver(b, b.clear, soon); soon -= u; look -= u;
          continue;
        }
        // (a look booked after it was all carried out: see looked)
        if (b && b.clearAfter !== undefined && tick >= b.clearAfter) { b.clearAfter = undefined; b.clearSoon = true; }
        if (!b || !b.clearSoon) continue;
        if (!finished(b)) { b.clearSoon = false; continue; }
        if (!b.clear || b.clear.phase === 'carry' || b.clear.canvas !== b.canvas) b.clear = startClear(b);
        const u = lookOver(b, b.clear, soon); soon -= u; look -= u;
        if (b.clear.phase === 'carry') b.clearSoon = false;
      }
      if (soon <= 0) soonAt = (soonAt + n) % all.length;
      // (then looking over: one building at a time, round them all - how long a round takes kept)
      for (let n = 0; n < all.length && look > 0; n += 1) {
        if (clearAt % all.length === 0) { stats.clearRound = tick - (stats.clearRoundAt ?? tick); stats.clearRoundAt = tick; }
        const b = all[clearAt % all.length];
        if (!mine(b)) { clearAt += 1; continue; }
        if (!finished(b)) { if (b) b.clear = null; clearAt += 1; continue; }
        let c = b.clear;
        if (!c || c.canvas !== b.canvas || (c.phase === 'carry' && tick - c.at > CLEAR_AGAIN && !(world.clearing && world.clearing.has(b.id)))) c = b.clear = startClear(b);
        if (c.phase === 'carry') { clearAt += 1; look -= CLEAR_PASS; continue; }
        look -= lookOver(b, c, look);
        if (c.phase !== 'carry') break;
        clearAt += 1;
      }
      // (the carrying is the sim's - see pw-sim's carried: here each building being cleared is looked
      // over again CLEAR_WAKE ticks after its last look - carried on by that one till the new one is
      // made - and given up a while, CLEAR_GIVE looks with none of it gone out: see looked)
      // (what a look found woken CLEAR_WAKES cells a tick, all together, as the sim is to carry it)
      let wakes = CLEAR_WAKES;
      for (const [id, c] of clearing) {
        const b = building(id);
        if (!b || !finished(b) || (b.clear !== c && !(b.clear && b.clear.phase !== 'carry'))) { clearing.delete(id); continue; }
        for (const f = c.found; wakes > 0 && c.wakeK < f.length; wakes -= 1, c.wakeK += 1) PW.wakeCell(world, f[c.wakeK] % W, (f[c.wakeK] / W) | 0);
        if (b.clear === c && tick - (c.woke ?? -1e9) >= CLEAR_WAKE) b.clear = startClear(b, c);
      }
    }
    // Look over building b's box, `budget` cells at most: its rooms and what lies in them (seed), then
    // the way out from its openings (the distance, breadth first). The cells looked at.
    function lookOver(b, c, budget) {
      const { x0, y0, w, h, dist, grates, heap } = c, n = w * h;
      let used = 0;
      if (c.phase === 'seed') {
        const start = c.k, end = Math.min(n, c.k + budget);
        for (; c.k < end; c.k += 1) {
          const kx = c.k % w, x = x0 + kx, y = y0 + ((c.k / w) | 0), i = y * W + x;
          grates[c.k] = 0; heap[c.k] = 0;
          if (ownerAt(x, y) !== b.id) { dist[c.k] = -1; continue; }
          const id = mat[i] & ID_MASK, loose = LOOSE[id] === 1 && !designed(b, x, y, id);
          if (!ROOM[id] && !loose) {
            // (the stairs and the floors' openings - see GRATE: a hatch, an opening, a tread)
            const kind = !grateAt(x, y, id) ? 0 : treadAt(b, x, y) ? TREAD : id === M.PLATFORM && !ladderAt(b, x, y) ? OPENING : HATCH_WAY;
            if (kind) { dist[c.k] = 0x3fffffff; grates[c.k] = kind; } else dist[c.k] = -1;
            c.roofed[kx] = 1;
            continue;
          }
          // (its open cell over the middle's solid - the street's ground come in at its door, a step: no
          // room - the sim's shut - but a face, climbed up as a step is, as the sim carries it up one)
          if (!loose && !roomIn(i)) { dist[c.k] = -1; continue; }
          // (under the open sky - on its roof, between its ornaments: not inside it - what lies there
          // is left be, and no way out goes there)
          if (!c.roofed[kx]) { dist[c.k] = -1; continue; }
          dist[c.k] = 0x3fffffff;
          // (what lies there is in the way: given its way on from the room beside it, not a way itself)
          if (loose) { found(c, i); heap[c.k] = 1; }
          // (by an opening: open air - or water - beside it or under it not its own; or beside a step no
          // higher than CLEAR_STEP - what was set out before, packed down at the door - with open air
          // over it, belonging to no building, and room over it to lift it there: what is set out there
          // goes, over the step - see pw-sim's carried)
          // (open air there in no other building's body: a door into the gap by its neighbour is no way out)
          let opening = away(b, x - 1, y) || away(b, x + 1, y) || away(b, x, y + 1);
          for (let s = -1; s <= 1 && !opening; s += 2) {
            if (ownerAt(x + s, y) === b.id) continue;
            for (let up = 1; up <= CLEAR_STEP && y - up > 0; up += 1) {
              if (!roomIn(i - up * W)) break;
              if (roomIn(i - up * W + s)) { opening = away(b, x + s, y - up); break; }
            }
          }
          if (opening) { dist[c.k] = 0; if (!loose) c.queue[c.qn++] = c.k; }
        }
        used = end - start;
        if (c.k < n) return used;
        // (a gate hall's piers - see PW.tanks.gatesOf - its own people pass, as its own side's troops
        // do: crossed as a flight's foot is)
        for (const g of b.gates || []) {
          if (g.x < x0 || g.x >= x0 + w) continue;
          for (let y = Math.max(y0, g.y0); y <= Math.min(y0 + h - 1, g.y1); y += 1) {
            const k = (y - y0) * w + g.x - x0;
            if (dist[k] === -1 && ownerAt(g.x, y) === b.id) { dist[k] = 0x3fffffff; grates[k] = PIER_WAY; }
          }
        }
        c.phase = 'way'; c.head = 0;
        return used;
      }
      if (c.phase === 'way') {
        const q = c.queue;
        // (the ways a carried cell goes, as one carrying it walks, worked back from the openings - see
        // pw-sim's carried, which goes them: open cells only, a grate never a place to stop on the way.
        // Cell j to k: down, falling - through a hatch under it, or a stairwell's opening onto the
        // flight under that (see GRATE) - to the open cell under it; along onto k from where it lies on
        // something, over a hatch or an opening between them, or past a flight's foot or a pier from
        // the floor; up a face CLIMB cells at most - a step, a stair's tread - onto k, with room over it
        // to lift it. Over the rooms as they are: what lies in them is in the way - borne on, climbed,
        // never gone through - and gets its way on from the room it can go to: a heap is carried off
        // from its face, and what lies buried in it is given its way as it is uncovered, at a later look.)
        const room = (j) => dist[j] >= 0 && grates[j] === 0 && heap[j] === 0;
        const can = (j) => dist[j] >= 0 && grates[j] === 0;
        const face = (j) => dist[j] < 0 || grates[j] !== 0 || heap[j] === 1;
        const bears = (j) => j + w < n && face(j + w);
        // (falling from k, it comes down on a tread - of the flight under a stairwell's opening - or on
        // what lies on one)
        const ontoTread = (k) => { let m = k; for (let t = 0; t < CLEAR_FALL && m < n && (room(m) || heap[m]); t += 1) m += w; return m < n && grates[m] === TREAD; };
        // (j, lying on a tread, at a flight's foot sunk in the floor - its last step level with the
        // floor beside it, the floor's room on over that: on the floor, the foot passed along it as the
        // troops pass it. At ?scale=2 a flight's last step lies in the floor's row, and what came down
        // the flight was held there: never carried on past its foot to the stairwell's opening beyond)
        const footAt = (j, s) => { const jx = j % w; return jx - s >= 0 && jx - s < w && j + w - s < n && dist[j + w - s] === -1 && can(j - s); };
        let d = 0;
        const reach = (j) => { if (dist[j] > d && grates[j] === 0) { dist[j] = d; if (!heap[j]) q[c.qn++] = j; } };
        while (c.head < c.qn && used < budget) {
          const k = q[c.head++], kx = k % w;
          d = dist[k] + 1;
          used += 3;
          // (down onto k: from over it, or from over the hatch or the opening over it)
          if (k >= w) {
            let j = k - w, opening = false;
            for (let g = 0; g < CLEAR_GRATE && j >= w && (grates[j] === HATCH_WAY || grates[j] === OPENING); g += 1) { opening = opening || grates[j] === OPENING; j -= w; }
            if (can(j) && (!opening || ontoTread(k))) reach(j);
          }
          for (let s = -1; s <= 1; s += 2) {
            // (along onto k - over a hatch or an opening between, walked over; or past a flight's foot or
            // a pier standing on the floor, from the floor: never along a tread into its flight)
            let j = k - s, jx = kx - s, past = false;
            for (let g = 0; g < CLEAR_GRATE && jx > 0 && jx < w - 1 && grates[j] !== 0; g += 1) { past = past || grates[j] >= TREAD; j -= s; jx -= s; }
            if (jx >= 0 && jx < w && can(j) && bears(j) && !(past && j + w < n && grates[j + w] === TREAD && !footAt(j, s))) reach(j);
            // (up onto k, standing on its face, from beside the face's foot: the cells over the one
            // it comes from open up to k's height)
            if (kx - s < 0 || kx - s >= w) continue;
            for (let h = 1; h <= CLEAR_CLIMB; h += 1) {
              const f = k + h * w, j2 = f - s;
              if (f >= n || !face(f) || !room(j2 - w)) break;
              if (can(j2) && bears(j2)) reach(j2);
              if (!room(j2)) break;
            }
          }
        }
        if (c.head < c.qn) return used;
        c.qn = 0; c.head = 0; c.phase = 'carry'; c.at = tick; looked(b, c);
      }
      return used;
    }
    // (a look over b done: what lies in it woken, the sim to carry it out by the way worked out - or,
    // none, the building left be; and left be too - stuck - after CLEAR_GIVE looks with no less in it
    // than ever: its ways out heaped up outside, what is set out sliding back in. Stuck, it is let be
    // till there is less in it, or it is struck again - see notify. Kept on the building, look to look)
    function looked(b, c) {
      const clearing = world.clearing || (world.clearing = new Map());
      const n = c.found.length;
      if (!n) {
        clearing.delete(b.id); b.clearStuck = b.clearLeast = undefined; b.clearStill = 0;
        // (all out - but something set out of it lately may slump back in at its door, the sill a hollow
        // the heap outside slides into: looked at again CLEAR_FOLLOW on, while CLEAR_SETTLE has not run
        // since the last of it went out - not left to the round, 12 s on at ?scale=1 seed 7)
        if (b.carriedAt !== undefined && tick - b.carriedAt < CLEAR_SETTLE) b.clearAfter = tick + CLEAR_FOLLOW;
        return;
      }
      if (b.clearStuck !== undefined && n >= b.clearStuck) { clearing.delete(b.id); return; }
      b.clearStuck = undefined;
      // (less in it by a twentieth, two cells at least, is getting on; a cell or so less, now and then,
      // is the same few grains carried up a cell and falling back - its way out shut - and with that
      // taken for getting on it never let be, its crews' works churning for good: WGM's find, the work
      // gate live, pw-repair ?scale=2 seeds 7 and 11)
      if (n <= (b.clearLeast ?? Infinity) - Math.max(2, Math.ceil((b.clearLeast ?? 0) / 20))) { b.clearLeast = n; b.clearStill = 0; }
      else { if (b.clearLeast === undefined) b.clearLeast = n; b.clearStill = (b.clearStill || 0) + 1; }
      if (b.clearStill > CLEAR_GIVE) { clearing.delete(b.id); b.clearStuck = b.clearLeast; b.clearLeast = undefined; b.clearStill = 0; return; }
      clearing.set(b.id, c);
      c.wakeK = 0;
      c.woke = tick;
      stats.clearFound = (stats.clearFound || 0) + n;
    }

    // ---- Would it hold? (item 13's growth engine - PS's review §3: half-grown buildings stand) ----------
    // The building steering offers a cell only if a frame cell grown there for building b would stand by
    // the collapse's own rules, so nothing grows only to fall and growth never fights the collapse:
    //   - JOINED: beside ground or structure it does not own that stands (anchor's support - a road, a
    //     line's casing, a town plate, the middle's ground under the back grid), or a core, or, corners
    //     too, its own frame that is so joined (anchor's 8-connected runs);
    //   - SPANNED: with nothing that bears under it, no further along its row than a floor of it spans
    //     from a cell of the row that bears on what is under it - its blueprint's widest gap in that row,
    //     half of it from either side, or ROW_SPAN: the far end of a span before its wall reaches it
    //     does not stand.
    // Local and cheap: its frame joined to what holds it is kept as a set, made once from anchor's own
    // search and grown as the building grows (what was grown since is followed back to it, GROW_FOLLOW
    // cells at most); a blow to it - notify - or its moving makes it again.
    const GROW_FOLLOW = 4000 / (K * K);
    const holdSets = new Map();
    const ownerAtXY = (x, y) => PW.getOwner(world, x, y);
    const ownFrameAt = (b, x, y) => ownerAtXY(x, y) === b.id && (frameOf[mat[y * W + x] & ID_MASK] === 1 || !!PW.getLayer(world, 'back', x, y));
    // (what holds a frame cell beside it up - anchor's support: no frame of its own, solid that holds and
    // stands, the middle's ground or a plate under the back grid; or a core)
    const holdsUp = (b, x, y) => {
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      const i = y * W + x, id = mat[i] & ID_MASK;
      if (id === M.CORE && !openCoreAt(b, x, y)) return true;
      if (ownFrameAt(b, x, y)) return false;
      return (holds[id] === 1 && grounded(i)) || groundUnder(i);
    };
    function heldOf(b) {
      let h = holdSets.get(b.id);
      if (h && h.canvas === b.canvas && h.oy === b.oy) return h;
      const S = scan(b), set = new Set();
      if (S.fx1 >= S.fx0) {
        const state = grid('holdState', Uint8Array, S.gw * S.gh);
        groundedOf = new Map();
        anchor(b, S, state);
        for (let y = S.fy0; y <= S.fy1; y += 1) for (let x = S.fx0, k = S.at(S.fx0, y); x <= S.fx1; x += 1, k += 1) if (state[k]) set.add(y * W + x);
      }
      h = { set, canvas: b.canvas, oy: b.oy };
      holdSets.set(b.id, h);
      return h;
    }
    // (its frame cell at (x, y) joined to what holds it: in the set, or grown since and followed back to it)
    function joined(b, h, x, y) {
      if (!ownFrameAt(b, x, y)) return false;
      const i0 = y * W + x;
      if (h.set.has(i0)) return true;
      const seen = new Set([i0]), stack = [i0];
      let ok = false;
      while (stack.length && !ok && seen.size <= GROW_FOLLOW) {
        const i = stack.pop(), cx = i % W, cy = (i / W) | 0;
        for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) if (holdsUp(b, cx + dx, cy + dy)) { ok = true; break; }
        if (ok) break;
        for (let dy = -1; dy <= 1 && !ok; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
          if (!dx && !dy) continue;
          const nx = cx + dx, ny = cy + dy, j = ny * W + nx;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen.has(j) || !ownFrameAt(b, nx, ny)) continue;
          if (h.set.has(j)) { ok = true; break; }
          seen.add(j); stack.push(j);
        }
      }
      if (ok) for (const i of seen) h.set.add(i);
      return ok;
    }
    // (what is under (x, y) bears a frame cell there - under it or under a corner of it, as a corbel steps
    // out over the one below: its own frame joined to what holds it, or what holds)
    const bearsOn = (b, h, x, y) => {
      if (y + 1 >= H) return false;
      for (const dx of [0, -1, 1]) if (holdsUp(b, x + dx, y + 1) || joined(b, h, x + dx, y + 1)) return true;
      return false;
    };
    function wouldHold(b, x, y) {
      if (!b || !mine(b) || x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return false;
      const i = y * W + x, id = mat[i] & ID_MASK;
      const h = heldOf(b);
      // (its own already: as it stands)
      if (ownerAtXY(x, y) === b.id && (frameOf[id] === 1 || PW.getLayer(world, 'back', x, y))) return joined(b, h, x, y);
      // (taken - another's cell, or anything solid or lying there: not a place to grow into)
      if (ownerAtXY(x, y) || phase[id] >= PW.PHASE.POWDER) return false;
      // JOINED: beside what holds it up, or, corners too, its own frame that is joined
      let ok = false;
      for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1]]) if (holdsUp(b, x + dx, y + dy)) { ok = true; break; }
      for (let dy = -1; dy <= 1 && !ok; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if ((dx || dy) && joined(b, h, x + dx, y + dy)) { ok = true; break; }
      if (!ok) return false;
      // SPANNED: something that bears under it, or hung from its frame over it (a pendant, a crossbar's
      // end - as the collapse holds it), or a cell of its row within a floor's span that bears
      if (bearsOn(b, h, x, y)) return true;
      for (const dx of [0, -1, 1]) if (joined(b, h, x + dx, y - 1)) return true;
      const bp = b.blueprint, r = y - b.oy;
      const reach = Math.max(ROW_SPAN, bp && r >= 0 && r < bp.maxGap.length ? Math.ceil(bp.maxGap[r] / 2) + GAP_SLACK : 0);
      for (const s of [-1, 1]) {
        for (let d = 1; d <= reach; d += 1) {
          const cx = x + s * d;
          if (cx < 1 || cx >= W - 1 || !ownFrameAt(b, cx, y)) break;
          if (bearsOn(b, h, cx, y)) return true;
        }
      }
      return false;
    }
    // (a blow, a move: its set made again at the next ask)
    const forgetHold = (id) => holdSets.delete(id);

    // (the world's: water pressing on a building tells it - see pw-sim's pushOn)
    world.structure = { notify, urgent, step, analyse, stats, blueprintOf, clearOut, wouldHold, forgetHold };
    return world.structure;
  }

  PW.createStructure = createStructure;
  // PW.stability.wouldHold(world, x, y, owner): would a frame cell grown at (x, y) for building `owner` stand -
  // asked of the structure of the grid the building stands in (the back grid, with the layers on). No
  // structure (a page without the physics): anything holds.
  function wouldHold(world, x, y, owner) {
    const b = world && world.buildings ? world.buildings[owner - 1] : null;
    if (!b) return false;
    const g = PW.gridOf ? PW.gridOf(world, b) : world;
    const s = g && Object.prototype.hasOwnProperty.call(g, 'structure') ? g.structure : (g === world ? world.structure : null);
    return s && s.wouldHold ? s.wouldHold(b, x, y) : true;
  }
  // PW.stability.plateHolds(world, x, y, plateId): would a cell of a GROWING plate laid at (x, y) stand - the
  // plate's own question, not a building's (WGM's PLATE_GROW, the user's 12-18: a plate grows out from its core
  // cell by cell; PS's review). A plate replaces the ground in place: where the cell is solid now - ground,
  // made ground, a heap - it bore itself, and the plate's cell bears as it did. Into the open (a bank over a
  // dip, the deck over a hollow already open) it holds when it is JOINED - beside the ground or a cell of the
  // plate already laid, or corner to corner with one - and SPANNED - something solid under it, or along its
  // row, within PLATE_SPAN, a cell of the plate (or the ground) with something solid under it. The plate's
  // grid: the street's (its records stand in the middle).
  const PLATE_SPAN = sc(60);      // cells (about 4 m) a plate's deck spans unsupported - the raised base's SPAN
  function plateHolds(world, x, y, plateId) {
    if (!world || !world.mat || x < 1 || y < 1 || x >= world.width - 1 || y >= world.height - 2) return false;
    const W = world.width, mat = world.mat;
    const solidAt = (cx, cy) => phase[mat[cy * W + cx] & ID_MASK] >= PW.PHASE.POWDER;
    if (solidAt(x, y)) return true;
    // (the plate's own laid cells are solid, as the ground is: either joins it - plateId kept for the record)
    let joined = false;
    for (let dy = -1; dy <= 1 && !joined; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if ((dx || dy) && solidAt(x + dx, y + dy)) { joined = true; break; }
    if (!joined) return false;
    if (solidAt(x, y + 1)) return true;
    for (const s of [-1, 1]) {
      for (let d = 1; d <= PLATE_SPAN; d += 1) {
        const cx = x + s * d;
        if (cx < 1 || cx >= W - 1 || !solidAt(cx, y)) break;
        if (solidAt(cx, y + 1)) return true;
      }
    }
    return false;
  }
  PW.stability = Object.assign(PW.stability || {}, { wouldHold, plateHolds });
})();
