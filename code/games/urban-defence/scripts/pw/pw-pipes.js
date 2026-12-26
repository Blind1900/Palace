'use strict';
// The resource pipeline (step E): ONE thin bundle per town, about a metre down, running through
// the cores and connected only to them - no machines. The bundle carries all three resources in
// three lanes inside one casing (HM on top, SM in the middle, water below), threads every
// building's core bed through its left and right connector sockets (the user's core sketch), and
// reaches farther out to the military: the base's bundle runs on under the wild to its mountain
// outposts and flank bunkers. The dead god machine grips the line: black tendril wisps wrap the
// casing every few metres, a white glint where they catch the light.
//
// Cargo is real: every unit of water, SM or ore travels as pixel particles down its lane from its
// source core (a farm's SM, the lake pump's water, a mining hopper's ore) to the core it is bound
// for, passing through the beds of the cores between. A blast that cuts the bundle spills the
// water in the cut span; the crew re-lays a broken stretch around the crater after a delay, a few
// cells a second, for HM per cell. Pumps only measure their lake: they never take water out.
(function () {
  const PW = window.PW;
  const { M, FLAG, ID_MASK } = PW;
  const { structural, terrain } = PW.mat;
  // N38 part 4: the bore as REAL space. Each lane row is carved to real air with the lane's colour
  // on the back wall behind it - smoke drifts, water drops and debris rains through the actual
  // tube under the ordinary physics - while the casing and the lane dividers stay solid steel.
  // (Off - flags=PIPE_CAVITY:0 - the inside of the bore is solid M.PIPE painted as the lanes, and
  // nothing passes through it: the physics no longer reads FLAG.HOLLOW.)
  if (PW.PIPE_CAVITY === undefined) PW.PIPE_CAVITY = true;

  // (the rescale, PW.SCALE: lengths over k, whole cells - n itself at the default)
  const SCALE_K = (PW.SCALE && PW.SCALE.k) || 1;
  const Li = (n) => (SCALE_K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / SCALE_K)));
  // The bore's rows, top to bottom: c casing, l a lane, d a divider. The user's pick (b) at the rescale
  // (2026-12-03): three lanes and no dividers - casing, HM, SM, water, casing; today's seven at k = 1.
  const ROWS = SCALE_K === 1 ? 'cldldlc' : 'clllc';
  const LANE_ROWS = [...ROWS].map((r, i) => (r === 'l' ? i : -1)).filter((i) => i >= 0);
  const LANE_AT = [...ROWS].map((r, i) => LANE_ROWS.indexOf(i));   // a row's lane, -1 if none
  const isLane = (row) => ROWS[row] === 'l';
  const isDivider = (row) => ROWS[row] === 'd';
  const ORE_BITS = [[240, 210, 255], [192, 107, 252], [155, 86, 203], [127, 71, 167]];
  // The three lanes, top to bottom inside the casing. `row` is the lane's row within the bore.
  const LANES = [
    // N34/N38 redesign: the lanes read as neon conduits in a dark shell - the cyberpunk
    // sci-fi the user asked for - violet ore, acid-green soft materials, electric water.
    { resource: 'hm', row: LANE_ROWS[0], channel: [84, 52, 148], cargo: ORE_BITS, speed: 15 / SCALE_K, every: 0 },
    { resource: 'sm', row: LANE_ROWS[1], channel: [38, 136, 70], cargo: [[127, 214, 91], [190, 206, 96], [96, 170, 70]], speed: 26 / SCALE_K, every: 0.3 },
    { resource: 'water', row: LANE_ROWS[2], channel: [30, 128, 168], cargo: [[140, 210, 226], [96, 170, 214], [200, 236, 246]], speed: 42 / SCALE_K, every: 0.1 },
  ];
  const LANE_OF = { hm: 0, sm: 1, water: 2, energy: 0 };   // (ENERGY rides the HM lane - see ENERGY below)
  // ENERGY (the user's 12-19 economy plan, stage 1, approved - board/ECONOMY-CIVILIAN-PLAN-wgm-ps.md §5.1, PW.ENERGY): a processing plant
  // (WGM's 'plant' lot) takes HM and WATER in at its core and turns them into ENERGY there - each HM that has ARRIVED, with
  // PLANT_WATER of water, an ENERGY quantum fed out at its connector, at its rate (world.plants' rate) - and the ENERGY runs on the
  // HM lane, the ore going in and the energy coming out passing in it (pw-core's passing rule), to the population, military and
  // farm buildings and the capital, which take it into their side's stock (stock.energy). Its quanta a cold white-cyan.
  const ENERGY_BITS = [[214, 248, 255], [160, 232, 250], [244, 254, 255]];
  const PLANT_WATER = 0.25;   // water a plant uses for each HM it turns into ENERGY
  const energyOn = () => !!PW.ENERGY;
  const DEPTH = Li(16);                  // cover: about a metre of ground over the casing (urban)
  const DEEP = Li(46);                   // in open country the bundle runs three metres down (user)
  const DEEP_EASE = Li(140);             // columns over which it eases between the two depths
  const BORE = ROWS.length;          // casing, hm, divider, sm, divider, water, casing (at the rescale: casing, hm, sm, water, casing)
  const HALF = BORE >> 1;            // (a riser's columns either side of its axis)
  const BED = Li(2);                     // sand bed rows above and below the bundle
  const SMOOTH = Li(28);                 // a line's bends are eased over this many columns each way
  const HOIST = 40 / SCALE_K;                  // cells per second up and down the few risers left
  const MAX_PACKETS = 1500;          // cargo in transit per line, at most (PS's soak backstop)
  const SPAN = Li(20);                   // half-width of a core's pass-through span
  const STOREY_TOP = 13;                  // storeys a tower's share counts at most (see weightOf)
  const INTAKE_RISE = Li(8);              // rows a capital bunker's pit floor stands over its trunk at most, and the trunk's core there is its intake (see attachIntake)
  const RAMP = Li(14);                   // columns over which the line eases to a connector row
  const HOP = Li(11);                    // the bed itself: the bundle vanishes into one port, out the other
  const OWNER_BASE = 60000;
  const REPAIR_DELAY = 6 * 60, REPAIR_HM_PER_CELL = 0.25 * SCALE_K * SCALE_K;
  const TENDRIL_EVERY = Li(44), TENDRIL_W = Li(5);
  // (the casing's other periods along the line, over k as the tendril's: the neon collar every 36
  // cells and 2 wide, the plate joints and seam bands every 14)
  const COLLAR_EVERY = Li(36), COLLAR_W = Li(2), JOINT_EVERY = Li(14);

  // N34/N38 redesign: near-black gunmetal shell with a teal sheen on the spine - vertical
  // and horizontal are one design, one palette (the riser is the same pipe turned).
  const CASING = [52, 58, 68], CASING_LIT = [74, 92, 106], CASING_DARK = [48, 54, 66], DIVIDER = [20, 23, 29];
  // N84: the armoured JACKET - a second shell ring outside the bore (rows -1 and BORE, the
  // first trench row), light cool steel over the gunmetal casing so the tube reads as a
  // thick cased body against its own neon lanes and against the ground round it. Lit on
  // the spine (top / left), shaded underneath (bottom / right), plates jointed every 14.
  const JACKET_LIT = [140, 160, 174], JACKET_DARK = [92, 104, 118];
  const NEON_RING = [96, 212, 232], NEON_RING_DIM = [48, 110, 124];
  const SAND = [170, 156, 118], STEEL = [120, 128, 134], STEEL_DARK = [72, 78, 84];
  const INK = [10, 10, 12], WHITE_DIM = [152, 158, 164];

  const rgb = (c) => PW.abgr(c[0] | 0, c[1] | 0, c[2] | 0);
  const tone = (c, k) => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
  // What each kind of building draws from or feeds, through its cores' connectors.
  const TAPS = {
    core: { sm: 'in', hm: 'in', water: 'in', energy: 'in' }, population: { sm: 'in', water: 'in', energy: 'in' }, military: { hm: 'in', sm: 'in', energy: 'in' },
    farm: { sm: 'out', water: 'in', energy: 'in' }, mine: { hm: 'out' }, plant: { hm: 'in', water: 'in', energy: 'out' },
  };

  function createPipes(world) {
    const { mat, width: W, height: H } = world;
    const lines = [];
    const stats = { lines: 0, cells: 0, cores: 0, caps: 0, broken: 0, repaired: 0, repairHM: 0, packets: 0, spawned: 0, delivered: { sm: 0, hm: 0, water: 0 }, spilled: 0 };
    let tick = 0;
    // Every registered core span on the map: the bundle may pass through these (and only these)
    // parts of a building, straight into the bed's connector sockets. Indexed by column, so the
    // routing's clearance scans pay for the spans actually there, not the whole list.
    const spans = [];
    const spanMap = new Map();
    const addSpan = (s) => {
      spans.push(s);
      for (let x = s.x0; x <= s.x1; x += 1) {
        const list = spanMap.get(x);
        if (list) list.push(s); else spanMap.set(x, [s]);
      }
    };
    // A grown building taken out of the world (a lot re-seated for a level-up, the centre
    // tightening, a dismantling) lets go of the line: its spans' licences die and its cores
    // come off the threading, so the next re-read of the stretch runs the bundle straight
    // again. The laid pipe itself stays - it is the line's, not the building's - and cargo
    // already bound for a removed core simply delivers to the side's stock at the old port.
    const removeSpans = (building) => {
      for (let i = spans.length - 1; i >= 0; i -= 1) {
        if (spans[i].building !== building) continue;
        const s = spans[i];
        spans.splice(i, 1);
        for (let x = s.x0; x <= s.x1; x += 1) {
          const list = spanMap.get(x);
          if (!list) continue;
          const at = list.indexOf(s);
          if (at >= 0) list.splice(at, 1);
          if (!list.length) spanMap.delete(x);
        }
      }
    };
    // N3: a re-seat heals its own cut. When a building lets go of the bundle, the pass-through
    // spans its beds carried are laid as REAL bore at the next step (the bed is still being
    // wiped during this call) instead of being left for the crews - on an adopted town's long
    // line the churn outran the starved crews and the breaks froze (the adoption-era pool).
    let pendingHeals = [];
    const teePin = new Map();   // (a tee's op id -> the column it stands in, for good)
    function releaseBuilding(side, building) {
      removeSpans(building);
      // (N75: a side may hold several lines until they merge - the release walks them all,
      // so a core threaded on the second line never gets orphaned on the first)
      for (const line of lines) {
        if (line.side !== side) continue;
        const before = line.cores.length;
        for (const c of line.cores) {
          if (c.building === building) pendingHeals.push({ line, x0: c.x - HOP - Li(4), x1: c.x + HOP + Li(4) });
        }
        line.cores = line.cores.filter((c) => c.building !== building);
        stats.cores -= before - line.cores.length;
        // N81: the building's risers go WITH its cores - a pit riser left standing is a
        // plugged ghost mouth every later packet jams behind. Cargo climbing the dead
        // shaft spills into the works; cargo bound for it in-lane re-routes next step.
        // (a TEE stays: it is the conduit's own fitting, not the building's - a level-up lets the building
        // go and seats it again, and its tendril must not lose the trunk meanwhile; the building dead,
        // its tendril dies back by the growers' rule and the tee carries nothing)
        const dead = [];
        line.risers = line.risers.filter((r) => { if (r.building === building && r.kind !== 'tee') { dead.push(r); return false; } return true; });
        if (dead.length) {
          for (const p of line.packets) {
            if (p.done || !p.dst || !dead.includes(p.dst.riser)) continue;
            if (p.stage === 2) { p.done = true; stats.spilled += 1; }
            else p.dst = null;
          }
        }
        if (dead.length || line.cores.length !== before) refreshLanes(line);   // N162
      }
    }
    // N80: let go of ONE bare seed core, by position - a planted seed whose building never
    // came (grow refused the ground) is unplanted, and its thread on the line goes with it.
    // releaseBuilding(side, 0) would shed every seed core of the side at once.
    function releaseSeedCore(side, x) {
      for (const line of lines) {
        if (line.side !== side) continue;
        const before = line.cores.length;
        for (const c of line.cores) {
          if (c.building === 0 && Math.abs(c.x - x) <= Li(2)) pendingHeals.push({ line, x0: c.x - HOP - Li(4), x1: c.x + HOP + Li(4) });
        }
        line.cores = line.cores.filter((c) => !(c.building === 0 && Math.abs(c.x - x) <= Li(2)));
        stats.cores -= before - line.cores.length;
        if (line.cores.length !== before) refreshLanes(line);   // N162
      }
    }
    // N81/N25F: any pass that can move the run's level snapshots its risers first and lays
    // every riser whose column moved again afterwards - an old ladder tops out at a row
    // that no longer exists, and every climbing packet jams at the ceiling for ever (the
    // silent HM famine). Cargo caught mid-shaft spills into the works.
    function snapRisers(line) {
      const m = new Map();
      for (const r of line.risers) m.set(r, line.ys[Math.max(0, Math.min(line.ys.length - 1, r.x - line.x0))]);
      return m;
    }
    function relayMovedRisers(line, snap) {
      for (let i = 0; i < line.risers.length; i += 1) {
        const r = line.risers[i];
        const now = line.ys[Math.max(0, Math.min(line.ys.length - 1, r.x - line.x0))];
        if (snap.has(r) && snap.get(r) === now) continue;
        for (const p of line.packets) {
          if (p.done) continue;
          if (p.riser === r || (p.dst && p.dst.riser === r && p.stage === 2)) { p.done = true; stats.spilled += 1; }
          else if (p.dst && p.dst.riser === r) p.dst = null;
        }
        line.risers[i] = layRiser(line, { x: r.fedFrom ?? r.x, y: r.anchorY, flow: r.flow, kind: r.kind, resource: r.resource, building: r.building, op: r.op, main: r.main });
        // (its fittings laid again over the columns the old one's take-up re-laid)
        if (dropOldRiser(line, r, line.risers[i])) line.risers[i] = layRiser(line, { x: r.fedFrom ?? r.x, y: r.anchorY, flow: r.flow, kind: r.kind, resource: r.resource, building: r.building, op: r.op, main: r.main });
      }
    }
    // (a riser laid again in another column - shifted clear of a fitting before and straight down now,
    // or the other way - leaves its old body and its old FEEDER behind: they are taken up, and the run's
    // columns they crossed laid again, so no stale casing walls a lane. s7 at minute 9 with the tees on:
    // the lake pump's riser came back from 1702 to its own column 1521, and its old feeder, left lying
    // across the re-routed trunk, shut the water lane at 1527-1528 - the left side's water was cut for
    // good, 146 in minutes 10-20 against ~4400)
    function dropOldRiser(line, old, now) {
      if (!PW.CONDUIT || !old || (now && now.x === old.x && now.fedFrom === old.fedFrom)) return 0;   // (behind the switch with the batch)
      const feederAt = (q, x, y) => q.fedFrom !== undefined && x >= Math.min(q.fedFrom, q.x) - HALF - 1 && x <= Math.max(q.fedFrom, q.x) + HALF + 1 && Math.abs(y - q.anchorY) <= HALF + 1;
      // (the old one's reach: its body, flanges, T-piece and valve hardware, and its feeder)
      const inBox = (q, x, y) => (Math.abs(x - q.x) <= 8 && y >= Math.min(q.tTop ?? q.y0, q.y0) - 2 && y <= Math.max(q.tBot ?? q.y1, q.y1) + 2) || feederAt(q, x, y);
      // (what stands of the others: their bodies and flanges only, and their feeders - their hardware in
      // the run's band is laid again with them)
      const body = (q, x, y) => (Math.abs(x - q.x) <= HALF + 1 && y >= q.y0 - 1 && y <= q.y1 + 1) || (Math.abs(x - q.x) <= 4 && (y === q.y0 - 1 || y === q.y1 + 1)) || feederAt(q, x, y);
      const keep = (x, y) => line.risers.some((q) => q && q !== old && body(q, x, y));
      const cols = new Set();
      const x0 = Math.min(old.x - 8, old.fedFrom ?? old.x), x1 = Math.max(old.x + 8, old.fedFrom ?? old.x);
      const y0 = Math.min(old.tTop ?? old.y0, old.y0, old.anchorY - HALF - 1) - 2, y1 = Math.max(old.tBot ?? old.y1, old.y1, old.anchorY + HALF + 1) + 2;
      for (let x = Math.max(1, x0 - HALF - 1); x <= Math.min(W - 2, x1 + HALF + 1); x += 1) {
        for (let y = Math.max(1, y0); y <= Math.min(H - 2, y1); y += 1) {
          if (!inBox(old, x, y) || keep(x, y)) continue;
          if (takeUp(line, x, y)) { PW.setLayer(world, 'pipe', x, y, 0); if (x >= line.x0 && x <= line.x1) cols.add(x); }
        }
      }
      // (the run's own columns among them laid again - bore, lanes and jacket - and their lanes stamped)
      for (const x of cols) layColumn(line, x);
      if (cols.size) { const ks = [...cols].map((x) => x - line.x0); layWells(line, Math.max(1, Math.min(...ks) - FIT), Math.min(line.ys.length - 1, Math.max(...ks) + FIT)); }
      // (the user's 12-12 plates rule, behind the layers switch: the old riser's SHAFT - the
      // open dig its take-up leaves from the surface down toward the trunk - refills to the
      // land's own line, so no re-lay leaves a cliff no unit can cross at a plate's edge.
      // Capped by the LOWER outside shoulder and by nature's first surface, so no soil
      // pillar ever rises. The live game keeps its open shafts until the joint flag-off
      // look with PS: filling them there moves the storm marks.)
      if (PW.BACK_GRID) {
        const boxL = Math.max(2, x0 - HALF - 1), boxR = Math.min(W - 3, x1 + HALF + 1);
        const gL = world.groundTop[Math.max(2, boxL - 1)], gR = world.groundTop[Math.min(W - 3, boxR + 1)];
        for (let x = boxL; x <= boxR; x += 1) {
          PW.refreshGroundTop(world, x);
          const nat = world.surface0 ? world.surface0[x] : world.groundTop[x];
          const want = Math.max(nat, Math.min(gL, gR));
          const g = world.groundTop[x];
          if (g <= want + 1) continue;
          for (let y = Math.max(2, want); y < g; y += 1) {
            if (PW.getOwner(world, x, y)) break;
            if ((PW.get(world, x, y) & 63) !== 0) break;
            if (PW.getFlags(world, x, y) & (PW.FLAG.TUNNEL | PW.FLAG.HOLLOW)) break;
            PW.set(world, x, y, M.SOIL | ((PW.hash2(x, y) & 3) << 6), { quiet: true });
          }
          PW.refreshGroundTop(world, x);
        }
      }
      return cols.size;
    }
    // N81: the LAW, enforced on any stretch a lay, merge or re-thread touched - after it,
    // neighbouring columns differ by at most one cell outside a registered well. The
    // sweeps only ever DEEPEN (always safe to lay into), the bed rows are re-pinned each
    // round, every column that moved is taken up and laid again, and layWells re-reads
    // the stretch so any step the pins force (a deep trunk against a bed's shelf) stands
    // as a proper shaft with its swept elbows - never a bare cliff through the lanes.
    function enforceGrade(line, k0, k1) {
      // N81: a step a lay/merge/re-thread spliced in must stand as a SWEPT bend or a
      // proper shaft, not a bare cliff that walls the lanes - layWells turns every step
      // over one cell (down to a mitred bend, a shaft for the taller ones) into open
      // pipe. No global deepening: that dragged the whole run below the made ground that
      // beds it (seed 3's gothic neutral). The turn stays where the contour put it.
      // (a fitting reaches FIT columns from its step: one re-laid in its box is re-laid whole)
      const a = Math.max(0, k0 - FIT), b = Math.min(line.ys.length - 1, k1 + FIT);
      if (b > a) layWells(line, a, b);
    }
    const FIT = Li(5);
    // A lot taken down where its works had sleeved the bundle (a plinth laid across the bore) hands
    // those columns back: they are laid again at the next step, the lanes carved through the fill.
    function heal(x0, x1) {
      for (const line of lines) if (x1 >= line.x0 && x0 <= line.x1) pendingHeals.push({ line, x0, x1 });
    }
    function runHeals() {
      if (!pendingHeals.length) return;
      for (const h of pendingHeals) {
        const line = h.line;
        const k0 = Math.max(0, h.x0 - line.x0), k1 = Math.min(line.ys.length - 1, h.x1 - line.x0);
        if (k1 < k0) continue;
        for (let k = k0; k <= k1; k += 1) layColumn(line, line.x0 + k);
        layWells(line, Math.max(1, k0 - FIT), Math.min(line.ys.length - 1, k1 + FIT));
        checkSpan(line, k0, k1);
        stats.healed = (stats.healed || 0) + (k1 - k0 + 1);
      }
      pendingHeals = [];
    }
    const spanAt = (x, y) => {
      const list = spanMap.get(x);
      if (!list) return false;
      for (const s of list) if (y >= s.y0 && y <= s.y1) return true;
      return false;
    };

    // ---- Routing ----------------------------------------------------------------------------------
    const isTunnel = (x, y) => (PW.getFlags(world, x, y) & FLAG.TUNNEL) !== 0;
    const buildingOwned = (x, y) => { const o = PW.getOwner(world, x, y); return o > 0 && o < OWNER_BASE - 10000; };
    function blocked(x, y) {
      if (spanAt(x, y)) return false;
      const i = y * W + x, id = mat[i] & ID_MASK;
      if (id === M.ORE || id === M.CORE || (structural[id] && !isTunnel(x, y))) return true;
      // Bare open sky refuses the laying (layCell's own rule), so to the router it is as hard
      // as rock: a ravine with no wall face to fix to is dived under, never planed across.
      // (seed 7's climb to the mining riser crossed such a notch - 25 columns of nothing the
      // watch could only ever read as a wound, and the mend starved against the same sky)
      if (PW.mat.open[id] && y < world.groundTop[x] && !isTunnel(x, y) && !buildingOwned(x, y) && !PW.getLayer(world, 'back', x, y)) return true;
      return buildingOwned(x, y) && !isTunnel(x, y) && !terrain[id];
    }
    // The row a road tunnel's bundle runs at in column x (its rows under the road), or -1.
    // (and a mountain's troops' pass the same way - 12-15: s7's bundle ran a row under the pass's
    // floor for 100 columns, its hollow lane a trench across the men's way)
    function roadRow(x) {
      const RT = PW.roadTunnels;
      const under = (RT && RT.PIPE_UNDER) || Li(18);
      for (const t of world.roadTunnels || []) if (t.floorAt && x >= t.a && x <= t.b) return t.floorAt(x) + under;
      const passes = world.layout && world.layout.passes;
      if (passes) for (const p of passes) if (Number.isFinite(p.a) && x >= p.a && x <= p.b) return p.floor + under;
      return -1;
    }
    // Pipe top row per column: cover depth under the ground, then below anything in the way.
    function contour(x0, x1, depth) {
      // A reversed span must never ask for a negative array: under the adoption era's
      // constant release-and-rethread a mend can race a re-lay and hand a span inside
      // out; it collapses to its own first column and the next pass reads it fresh.
      // (breadcrumbed for the quiet investigation: see the progress notes)
      if (x1 < x0) x1 = x0;
      const depthAt = typeof depth === 'function' ? depth : () => depth;
      const ys = new Int32Array(x1 - x0 + 1);
      const BRIDGE = Li(20);
      const probe = (x) => {
        let g = world.groundTop[x];
        for (let n = 0; n < Li(600) && g < H - 1; n += 1) {
          const id = mat[g * W + x] & ID_MASK;
          if (PW.mat.ground[id] && (terrain[id] || !buildingOwned(x, g))) break;
          g += 1;
        }
        if ((mat[g * W + x] & ID_MASK) === M.WATER) g = PW.supportBelow(world, x, g, true);
        return g;
      };
      // The costly ground probe runs once per column; the bridge probes read the cache.
      const C0 = Math.max(0, x0 - BRIDGE), C1 = Math.min(W - 1, x1 + BRIDGE);
      const cache = new Int32Array(C1 - C0 + 1);
      for (let x = C0; x <= C1; x += 1) cache[x - C0] = probe(x);
      const groundAt = (x) => cache[Math.max(0, Math.min(C1 - C0, x - C0))];
      const grounds = new Int32Array(ys.length);
      const clear = (x, ground, y) => {
        // (the bore, its jacket ring and its bed clear of what blocks)
        for (let scan = ground; scan < y + BORE + 1 + BED && scan < H - Li(40); scan += 1) if (blocked(x, scan)) y = Math.max(y, scan + 2 + BED);
        return y;
      };
      for (let x = x0; x <= x1; x += 1) {
        const own = groundAt(x);
        const bank = (dir) => {
          for (let d = 1; d <= BRIDGE; d += 1) { const g = groundAt(Math.max(0, Math.min(W - 1, x + dir * d))); if (g < own - Li(4)) return g; }
          return own;
        };
        const left = bank(-1), right = bank(1);
        let ground = left < own && right < own ? Math.max(left, right) : Math.min(left, right);
        for (let y = ground; y < own && ground < own; y += 1) {
          const id = mat[y * W + x] & ID_MASK;
          if (PW.mat.open[id] && !isTunnel(x, y) && !buildingOwned(x, y) && !PW.getLayer(world, 'back', x, y)) ground = own;
        }
        grounds[x - x0] = ground;
        // (N104: under a mountain's road the bundle runs below the road's bed - its cover read off
        // the mountainside over the bore laid it in the tunnel's headroom, across the army's way,
        // wherever a town's growth re-laid it; every pass after only deepens)
        ys[x - x0] = Math.max(clear(x, ground, ground + depthAt(x)), roadRow(x));
      }
      // The passes and the slope clamps run to a fixed point TOGETHER: the clamps alone could
      // lift a column back into what clear() had dodged (seed 7's climb to the mining riser
      // pinned the bore inside the vein's edge - half-laid columns the watch read as a wound
      // the mend could never close). Every operation only ever deepens, so this converges:
      // where ore or works bar the way, the whole stretch dives below them.
      for (let round = 0; round < 6; round += 1) {
        for (let pass = 0; pass < 3; pass += 1) {
          smooth(ys, SMOOTH);
          let moved = false;
          for (let k = 0; k < ys.length; k += 1) {
            const y = clear(x0 + k, grounds[k], ys[k]);
            if (y !== ys[k]) { ys[k] = y; moved = true; }
          }
          if (!moved) break;
        }
        for (let k = 1; k < ys.length; k += 1) ys[k] = Math.max(ys[k], ys[k - 1] - 1);
        for (let k = ys.length - 2; k >= 0; k -= 1) ys[k] = Math.max(ys[k], ys[k + 1] - 1);
        let dirty = false;
        for (let k = 0; k < ys.length && !dirty; k += 1) if (clear(x0 + k, grounds[k], ys[k]) !== ys[k]) dirty = true;
        if (!dirty) break;
      }
      return ys;
    }
    // In place: each value becomes the mean, over k +/- reach, of the running maximum over the same
    // reach (so no value ever gets shallower than it was).
    function smooth(ys, reach) {
      const n = ys.length, R = Math.min(reach, (n - 1) >> 1);
      if (R < 1) return;
      const peak = new Float64Array(n), queue = new Int32Array(n);
      let head = 0, tail = 0, next = 0;
      for (let k = 0; k < n; k += 1) {
        for (; next <= Math.min(n - 1, k + R); next += 1) {
          while (tail > head && ys[queue[tail - 1]] <= ys[next]) tail -= 1;
          queue[tail++] = next;
        }
        while (queue[head] < k - R) head += 1;
        peak[k] = ys[queue[head]];
      }
      const sum = new Float64Array(n + 1);
      for (let k = 0; k < n; k += 1) sum[k + 1] = sum[k] + peak[k];
      for (let k = 0; k < n; k += 1) {
        const a = Math.max(0, k - R), b = Math.min(n - 1, k + R);
        ys[k] = Math.ceil((sum[b + 1] - sum[a]) / (b - a + 1) - 1e-9);
      }
    }
    // Ease the line into each core's connector row: the span itself sits exactly on the row, and
    // the approach never differs from it by more than a cell a column.
    function snapToCores(ys, x0, cores) {
      for (const core of cores) {
        const T = core.y - HALF;
        for (let dx = -SPAN; dx <= SPAN; dx += 1) {
          const k = core.x + dx - x0;
          if (k >= 0 && k < ys.length) ys[k] = T;
        }
        // The approach eases to the connector row one cell a column (the |d| cone): the
        // span itself sits on the row, and each column out differs from the last by at
        // most one - a smooth roll-off, no corner (N34), lanes open the whole way.
        for (let d = 1; d <= RAMP + SPAN; d += 1) {
          for (const k of [core.x - SPAN - d - x0, core.x + SPAN + d - x0]) {
            if (k < 0 || k >= ys.length) continue;
            ys[k] = Math.max(Math.min(ys[k], T + d), T - d);
          }
        }
      }
      // N37: between neighbouring beds of the same town the line runs straight ON - a shelf
      // from connector to connector - instead of diving back to depth and climbing again.
      // The V-jog beside every cabinet read as a break at the user's close look.
      const sorted = [...cores].sort((a, b) => a.x - b.x);
      for (let i = 0; i + 1 < sorted.length; i += 1) {
        const a = sorted[i], b = sorted[i + 1];
        if (b.x - a.x > Li(140)) continue;
        const Ta = a.y - HALF, Tb = b.y - HALF;
        const s0 = a.x + SPAN, s1 = b.x - SPAN;
        const shelfY = (x) => Math.round(Ta + (Tb - Ta) * ((x - s0) / Math.max(1, s1 - s0)));
        // N83: only where the straight shelf is clear - run bed to bed through a neighbour's
        // works (a stage's flight of steps between two towers, seed 7) its cells were refused
        // and the lanes cut there. A blocked shelf keeps the contour's dive under them.
        let clear = true;
        for (let x = s0; x <= s1 && clear; x += 1) {
          const y = shelfY(x);
          for (let yy = y - 1; yy <= y + BORE && clear; yy += 1) if (blocked(x, yy)) clear = false;
        }
        if (!clear) continue;
        // The shelf runs straight bed to bed; any single level change it leaves is turned
        // into a swept mitred bend or a well by layWells (N81), never a bare cliff.
        for (let x = s0; x <= s1; x += 1) {
          const k = x - x0;
          if (k < 0 || k >= ys.length) continue;
          ys[k] = shelfY(x);
        }
      }
      // A column whose bore would hang in bare open sky is tucked under that column's own
      // ground line instead, and the wells climb the steps this leaves at the edges. The
      // approach cone to a mountain core planed across a ravine on seed 7 (x~18311): 25
      // columns of air that layCell rightly refused, which the watch could only ever read
      // as a wound and the mend could only starve against. Only the bed itself stays as
      // pinned (through its ports the bundle is carried inside); an eased approach with
      // nothing under it dives like any other stretch and climbs back in by a well.
      for (let k = 0; k < ys.length; k += 1) {
        const x = x0 + k;
        if (cores.some((c) => Math.abs(x - c.x) <= HOP)) continue;
        for (let r = 0; r < BORE; r += 1) {
          const yy = ys[k] + r, id = mat[yy * W + x] & ID_MASK;
          if (PW.mat.open[id] && yy < world.groundTop[x] && !isTunnel(x, yy) && !buildingOwned(x, yy) && !PW.getLayer(world, 'back', x, yy)) {
            ys[k] = Math.min(H - Li(44), world.groundTop[x] + Li(3));
            break;
          }
        }
      }
      // A one-row wobble in the line shorter than a read window - a dip, or a bump the smoothing's rounding left - is set to its nearer
      // shoulder where the rows are clear (the approaches step, 12-25: the right base's east approach shaved the hill crest over its
      // bundle at 17,374-17,540 on seed 7, and the line laid after it carried two single-row bumps over the rounded top - the smooth-curve
      // read at k=2 counts one row over 8 columns as a notch, and the base already had three such bumps; three passes, never past a
      // core's span and its eased cone, never into a blocked cell).
      for (let pass = 0; pass < 3; pass += 1) {
        let moved = false;
        for (let k = 1; k < ys.length - 1; k += 1) {
          const v = ys[k], L = ys[k - 1];
          if (v === L) continue;
          let j = k; while (j + 1 < ys.length && ys[j + 1] === v) j += 1;
          if (j + 1 >= ys.length || j - k + 1 > Li(32)) { k = j; continue; }
          const R = ys[j + 1];
          const dip = v > L && v > R, bump = v < L && v < R;
          if (!dip && !bump) { k = j; continue; }
          const to = dip ? Math.max(L, R) : Math.min(L, R);
          if (Math.abs(v - to) > Li(4)) { k = j; continue; }
          let ok = true;
          for (let q = k; q <= j && ok; q += 1) {
            const x = x0 + q;
            if (cores.some((c) => Math.abs(x - c.x) <= SPAN + RAMP)) ok = false;
            for (let yy = Math.min(v, to) - 1; yy <= Math.max(v, to) + BORE && ok; yy += 1) if (blocked(x, yy)) ok = false;
          }
          if (ok) { for (let q = k; q <= j; q += 1) ys[q] = to; moved = true; }
          k = j;
        }
        if (!moved) break;
      }
    }

    // ---- The bundle itself -----------------------------------------------------------------------------
    // Colour of bore row `row` at `along` cells down the line. Every TENDRIL_EVERY cells a black
    // tendril wisp wraps the casing: the god machine's grip on the flow.
    const tendrilAt = (along) => ((along % TENDRIL_EVERY) + TENDRIL_EVERY) % TENDRIL_EVERY < TENDRIL_W;
    function pipeColor(row, along) {
      const wisp = tendrilAt(along);
      if (row < 0 || row >= BORE) {
        if (wisp) return INK;   // (the tendril grips the whole tube, jacket and all)
        if (collarAt(along)) return row < 0 ? NEON_RING : NEON_RING_DIM;
        const plate = row < 0 ? JACKET_LIT : JACKET_DARK;
        return along % JOINT_EVERY === 0 ? tone(plate, 0.7) : plate;
      }
      if (row === 0 || row === BORE - 1) {
        if (wisp) return ((along + row) % 7 === 3) ? WHITE_DIM : INK;
        // N34/N38 redesign: the collar is a NEON RING every 36 cells - a glowing coupler
        // band in the dark shell (the cyberpunk read), the same ring on the risers.
        if (collarAt(along)) return row === 0 ? NEON_RING : NEON_RING_DIM;
        if (along % JOINT_EVERY === 0) return tone(row === 0 ? CASING_LIT : CASING_DARK, 1.25);   // a seam band
        return row === 0 ? CASING_LIT : CASING_DARK;
      }
      // (the user's 12-18, turn 267: the INSIDE between the outer walls is completely black - lanes,
      // dividers, the lanes behind a ring - so the cargo travelling in it shows exactly, each resource in
      // its own colour; the walls and their neon rings stay)
      return INK;
    }
    const collarAt = (along) => !tendrilAt(along) && ((along % COLLAR_EVERY) + COLLAR_EVERY) % COLLAR_EVERY < COLLAR_W;
    // ---- N162 (the user's, 2026-11-27): one pipe design, each resource by its coloured lane ----------
    // A branch carries one resource and is drawn as one lane in that resource's colour. The main is
    // the highway: a resource's lane shows open only over the stretch its sources and the places that
    // take it span (both ways along the line - cargo is shared out over every taker and re-routes to
    // any), so the main reads two lanes or three where the branches have merged in, and narrows past
    // the last of them. A closed lane is only painted as casing: inside it is the same open bore as
    // ever (PS: the cavity physics, the lanes' checks and the walking lumps rely on it).
    function laneSpans(line) {
      const out = {};
      for (const lane of LANES) {
        const res = lane.resource, xs = [];
        let src = 0, dst = 0;
        for (const c of line.cores) { const f = c.taps[res]; if (!f) continue; xs.push(c.x); if (f === 'out') src += 1; else dst += 1; }
        for (const r of line.risers) {
          if (r.flow === 'in') { xs.push(r.x); dst += 1; } else if (r.resource === res) { xs.push(r.x); src += 1; }
        }
        out[res] = src && dst ? [Math.min(...xs) - SPAN, Math.max(...xs) + SPAN] : null;
      }
      return out;
    }
    const laneOpen = (spans, res, x) => !spans || (!!spans[res] && x >= spans[res][0] && x <= spans[res][1]);
    // (a shut lane reads as a dark empty channel - near-black, the slim intake's ink: the lanes'
    // checks read ink as passable bore, which it still is)
    const closedLane = (along) => (along % JOINT_EVERY === 0 ? [28, 30, 33] : [20, 22, 27]);
    // (laid afresh where a lane opened or closed: after a build, and whenever a source or a taker
    // comes or goes)
    function refreshLanes(line, all = false) {
      const old = line.lanes || null;
      line.lanes = laneSpans(line);
      // (item 15: the wires follow the spans, and the line's ends are wired afresh)
      if (wave()) { line.rewireQ = true; queueStamp(line, 0, line.ys.length - 1); }
      // (only the lane cells' colour changes - nothing is laid again: re-laying the columns walled a
      // fitting's lanes off at seed 3's step at 34070, the elbow's own cells being the fitting's)
      for (let x = line.x0; x <= line.x1; x += 1) {
        const k = x - line.x0, y = line.ys[k];
        if (throughAt(line, x) || inIntake(line, x)) continue;
        if ((k > 0 && line.ys[k - 1] !== y) || (k < line.ys.length - 1 && line.ys[k + 1] !== y)) continue;   // (a fitting keeps its own lanes)
        for (const lane of LANES) {
          const on = laneOpen(line.lanes, lane.resource, x);
          if (!all && on === laneOpen(old, lane.resource, x)) continue;
          const cy = y + lane.row, id = mat[cy * W + x] & ID_MASK;
          const c = rgb(on ? pipeColor(lane.row, x) : closedLane(x));
          if (id === M.PIPE && PW.getOwner(world, x, cy) === line.owner) PW.setLayer(world, 'paint', x, cy, c);
          else if (PW.getFlags(world, x, cy) & FLAG.HOLLOW) {
            if (PW.getLayer(world, 'pipe', x, cy)) PW.setLayer(world, 'pipe', x, cy, c); else PW.setLayer(world, 'back', x, cy, c);
          }
        }
      }
      // N162, PS's 2026-12-07 ruling applied to FITTINGS: the run loop above skips a fitting's
      // columns (its lanes are not at ys + lane.row - the 34070 note), so a lane span that grows
      // over a standing fitting never opened it, and a town that grew a new taker past an elbow
      // could not feed it (seed 3's sm at the x1351 step). A fitting lays all its lane channels
      // as open bore; here each lane cell it recorded is PAINTED to the current span - open in
      // its channel colour, shut as dark ink (closedLane, still open bore to the cargo and the
      // flood) - colour only, never material, so nothing is walled.
      for (const w of [...(line.wells || []), ...(line.joints || [])]) {
        if (!w.cells) continue;
        for (const [key, v] of w.cells) {
          const idx = (v >> 2) - 1;
          if (idx < 0 || idx >= BORE || !isLane(idx)) continue;
          const x = key % W, cy = (key - x) / W;
          const res = LANES[LANE_AT[idx]].resource;
          const c = rgb(laneOpen(line.lanes, res, x) ? pipeColor(idx, x + cy) : closedLane(x + cy));
          const id = mat[cy * W + x] & ID_MASK;
          if (id === M.PIPE && PW.getOwner(world, x, cy) === line.owner) PW.setLayer(world, 'paint', x, cy, c);
          else if (PW.getFlags(world, x, cy) & FLAG.HOLLOW) {
            if (PW.getLayer(world, 'pipe', x, cy)) PW.setLayer(world, 'pipe', x, cy, c); else PW.setLayer(world, 'back', x, cy, c);
          }
        }
      }
    }
    // (a branch's single lane: every row inside its casing in its resource's colour, ribbed)
    function branchColor(res, row, along) {
      if (row < 0 || row >= BORE || row === 0 || row === BORE - 1) return pipeColor(row, along);
      return INK;   // (the inside black: the user's 12-18)
    }
    // Lay one bundle cell: in the ground a PIPE cell; across open space underground it is fixed to
    // the wall face; through a core's span it breaches plate and foundation into the bed's socket.
    // `row` is the cell's row within the bore (its column, stood on end) - casing 0 and BORE-1,
    // lanes 1/3/5, dividers 2/4; omitted for fittings laid solid whatever the mode. `solid`
    // keeps the lanes solid even with the cavity on: a riser pierces the surface and the
    // machines - carved open it would drain the pump's own lake into the line for real.
    // (the bore's mark off a cell, and with it the lane field a wire's cell carries - item 15)
    // (item 15: a lane cell taken up with cargo in it leaves the unit an orphan, re-homed onto the
    // run's new lane cell once the re-lay is stamped - see rehome)
    const orphans = [];
    function unhollow(x, y) {
      PW.setFlag(world, x, y, FLAG.HOLLOW, false);
      const v = PW.setLane ? PW.laneAt(world, x, y) : 0;
      if (!v) return;
      PW.setLane(world, x, y, 0);
      if (wave()) orphans.push(y * W + x, v - 1);
    }
    // (one conduit: a line never lays through a tendril - the tendril keeps its cell and the line leaves it,
    // as a line has always left a root's (M.ROOT is not terrain); PS's s3 trace: yielding them made a churn
    // loop - every re-lay cut the tendrils grown back into its bed. PW.conduit.yieldCells stays for a
    // deliberate case.)
    const runCell = (x, y) => !!(PW.conduit && PW.conduit.isRunOwner(PW.getOwner(world, x, y)));
    function layCell(line, x, y, color, row, solid, through) {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return false;
      if (runCell(x, y)) return false;
      // The bore is hollow (N17F): its inside rows are marked - bookkeeping for the line's own
      // take-up and repair; what the physics sees is the carve itself, its lanes open air (see
      // PW.PIPE_CAVITY above).
      const inside = row !== undefined && row > 0 && row < BORE - 1;
      const id = mat[y * W + x] & ID_MASK;
      // N83: the line's own carved channel is re-laid as what it now is - a lane takes its new
      // lane's colour (re-read as open space it kept the OLD lane's back wall), and any other
      // row closes it into body (re-read as open space, a casing row stayed open air).
      if (id !== M.PIPE && (PW.mat.open[id] || id === M.WATER) && (PW.getFlags(world, x, y) & FLAG.HOLLOW)
        && PW.getOwner(world, x, y) === line.owner) {
        if (PW.PIPE_CAVITY && !solid && inside && isLane(row)) {
          PW.setLayer(world, 'back', x, y, rgb(color));
          PW.setLayer(world, 'pipe', x, y, 0);
          return true;
        }
        // (hardware - a flange, a valve, a tee's socket - never plugs a live channel)
        if (row === undefined && !solid) return false;
        if (id === M.WATER && world.particles) world.particles.spawn(x + 0.5, y + 0.5, 0, -30 / SCALE_K, M.WATER, 0, PW.PARTICLE.WATER, 6);
        PW.set(world, x, y, M.PIPE, { quiet: true, lay: true });
        if (!inside) unhollow(x, y);
        PW.setLayer(world, 'back', x, y, 0);
        PW.setLayer(world, 'pipe', x, y, 0);
        PW.setLayer(world, 'paint', x, y, rgb(color));
        return true;
      }
      const cover = id === M.COVER_ROCK || id === M.COVER_WOOD || id === M.COVER_METAL || id === M.COVER_SAND;
      if (PW.mat.open[id] || id === M.WATER || cover) {
        // Across sheltered open space the bundle is fixed to the wall face (A2.6): a tunnel's, a
        // building's, or any back wall standing there (a terrace's bench wall, a bunker room).
        // Only bare open sky refuses it - the router bridges where a wall face is, and without
        // this the laying refused what the route relied on, leaving the line broken in the open.
        // N83: a JOINT is the exception (`through`): a shaft crossing a bare cleft stands as a
        // real cased tube, anchored into the ground above and below - never a gap in the lanes.
        // (the HOLLOW mark goes only on cells actually laid: a refused cell flagged anyway
        // would read as bore to every guard that honours the mark)
        const bare = y < world.groundTop[x] && !isTunnel(x, y) && !buildingOwned(x, y) && !PW.getLayer(world, 'back', x, y);
        if (bare && !through) return false;
        if (!bare) {
          if (inside) {
            PW.setFlag(world, x, y, FLAG.HOLLOW);
            // (in a tunnel's open way the bore is fixed to the wall face with no casing round it -
            // not shut in, so open ground: pw-core's own rule where a casing is broken. Its bit
            // left set, a summit base's core riser crossing a range's road walled the way, 12-15;
            // and PS's bore sweep would read such cells as a shaft gone by no break and open the
            // whole riser through the rock. The flag stays, the line's own bookkeeping; the
            // conductor's lanes read PW.laneAt only - PS's yes, any tunnel)
            if (world.boreBits && isTunnel(x, y)) { const kb = y * W + x; world.boreBits[kb >> 3] &= ~(1 << (kb & 7)); }
          }
          PW.setLayer(world, 'pipe', x, y, rgb(color));
          return true;
        }
        // bare + through: real tube cells across the cleft (the terrain gate below would
        // refuse the open cell and leave the shaft a stub again).
        if (id === M.WATER && world.particles) world.particles.spawn(x + 0.5, y + 0.5, 0, -30 / SCALE_K, M.WATER, 0, PW.PARTICLE.WATER, 6);
        if (inside) PW.setFlag(world, x, y, FLAG.HOLLOW);
        if (PW.PIPE_CAVITY && !solid && inside && isLane(row)) {
          PW.set(world, x, y, M.AIR, { quiet: true, lay: true });
          PW.setLayer(world, 'back', x, y, rgb(color));
          PW.setLayer(world, 'paint', x, y, 0);
          PW.setOwner(world, x, y, line.owner);
          return true;
        }
        PW.set(world, x, y, M.PIPE, { quiet: true, lay: true });
        PW.setLayer(world, 'paint', x, y, rgb(color));
        PW.setOwner(world, x, y, line.owner);
        return true;
      }
      if (inside) PW.setFlag(world, x, y, FLAG.HOLLOW);
      if (id === M.REINFORCED || id === M.LINING) {
        PW.setLayer(world, 'paint', x, y, rgb(color));
        PW.setFlag(world, x, y, FLAG.FIXTURE);
        return true;
      }
      // Through a registered core span the bundle runs in a SLEEVE through whatever the building
      // put there - vault plate, plinth, a stage's timber pier, a buttress - painted across it,
      // the structure itself untouched (nothing load-bearing is cut). A fitting (`through`)
      // sleeves through any works it meets: the router picks a shaft's two levels, never what
      // stands between them, and refused there the lanes broke (seed 7's 289-row shaft down
      // through a building's floors).
      // (a PLATE's pier, deck or body is engineered ground, built for the lanes to run in: the bore
      // cuts it as it cuts the ground. Sleeved like a building's frame, a riser meeting a pier kept
      // the pier's concrete in its lanes - three lanes squeezed to one open column, Large seed 3)
      const plateOwner = PW.getOwner(world, x, y), plateRec = plateOwner && plateOwner < 60000 && world.buildings && world.buildings[plateOwner - 1];
      const plateCell = !!(plateRec && plateRec.plate) && id !== M.CORE;
      if (!plateCell && ((spanAt(x, y) && structural[id])
        || (through && (structural[id] || (buildingOwned(x, y) && !terrain[id])) && id !== M.CORE))) {
        PW.setLayer(world, 'paint', x, y, rgb(color));
        PW.setFlag(world, x, y, FLAG.FIXTURE);
        return true;
      }
      // Foundation work (terraced footings, benched fill) is fill, not frame: the bundle sleeves
      // through it anywhere it crosses, painted over it, nothing load-bearing cut. Without this
      // the line broke wherever the route clipped a town-edge terrace.
      if (id === M.FOUNDATION) {
        PW.setLayer(world, 'paint', x, y, rgb(color));
        PW.setFlag(world, x, y, FLAG.FIXTURE);
        return true;
      }
      // (ore the route could not see - a stringer vein a few cells thick, missed between its
      // samples - is cut through by the bore like the ground round it: refused, it stood in the
      // lanes as cut cells, Large world seed 3. The router still steers clear of real lodes.)
      if (!plateCell && !terrain[id] && id !== M.PIPE && id !== M.ASPHALT && id !== M.ROADBED && id !== M.ORE) return false;
      // N38 part 4: with the cavity on, a lane row in the ground is REAL space - the tube is
      // terrain, not deco. The lane's ribbed colour becomes the back wall behind the channel.
      if (PW.PIPE_CAVITY && !solid && inside && isLane(row)) {
        PW.set(world, x, y, M.AIR, { quiet: true, lay: true });   // (N17: laying never unseals the bore)
        PW.setLayer(world, 'back', x, y, rgb(color));
        PW.setLayer(world, 'paint', x, y, 0);
        PW.setOwner(world, x, y, line.owner);
        return true;
      }
      PW.set(world, x, y, M.PIPE, { quiet: true, lay: true });
      PW.setLayer(world, 'paint', x, y, rgb(color));
      PW.setOwner(world, x, y, line.owner);
      return true;
    }
    // The trench around the bundle: a sand bed above and below (ink-dark where a tendril wraps).
    function bedCell(x, y, color) {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return;
      const id = mat[y * W + x] & ID_MASK;
      if (!terrain[id] || id === M.ORE || id === M.BEDROCK || PW.getOwner(world, x, y) || isTunnel(x, y)) return;
      PW.set(world, x, y, M.FILL, { quiet: true, lay: true });
      PW.setLayer(world, 'paint', x, y, rgb(color));
    }
    // N84: one cell of the armoured jacket - the line's own solid PIPE wherever the bed would
    // lie (never over a road, a tunnel, ore or someone's building), sleeve paint through
    // works the bundle may cross, wall-face paint across sheltered space. `through` lays it
    // real over a bare cleft, as the fittings' bore is (N83).
    function jacketCell(line, x, y, color, through) {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return false;
      if (runCell(x, y)) return false;
      const id = mat[y * W + x] & ID_MASK;
      const own = PW.getOwner(world, x, y) === line.owner;
      if (id === M.PIPE) {
        if (!own) return false;
        unhollow(x, y);
        PW.setLayer(world, 'back', x, y, 0);
        PW.setLayer(world, 'paint', x, y, rgb(color));
        return true;
      }
      if (PW.getFlags(world, x, y) & FLAG.HOLLOW) {
        if (!own) return false;   // (another line's bore)
        fillCell(line, x, y, color);
        return true;
      }
      const cover = id === M.COVER_ROCK || id === M.COVER_WOOD || id === M.COVER_METAL || id === M.COVER_SAND;
      if (PW.mat.open[id] || id === M.WATER || cover) {
        const bare = y < world.groundTop[x] && !isTunnel(x, y) && !buildingOwned(x, y) && !PW.getLayer(world, 'back', x, y);
        if (!bare) { PW.setLayer(world, 'pipe', x, y, rgb(color)); return true; }
        if (!through || id === M.WATER || cover) return false;
      } else if (id === M.REINFORCED || id === M.LINING || id === M.FOUNDATION
        || (spanAt(x, y) && structural[id])
        || (through && (structural[id] || (buildingOwned(x, y) && !terrain[id])) && id !== M.CORE)) {
        PW.setLayer(world, 'paint', x, y, rgb(color));
        PW.setFlag(world, x, y, FLAG.FIXTURE);
        return true;
      } else if (!terrain[id] || id === M.ORE || id === M.BEDROCK || isTunnel(x, y) || buildingOwned(x, y)) {
        return false;
      }
      PW.set(world, x, y, M.PIPE, { quiet: true, lay: true });
      PW.setLayer(world, 'paint', x, y, rgb(color));
      PW.setOwner(world, x, y, line.owner);
      return true;
    }
    // Is (x, y) the line's own work? Its casing and dividers are its M.PIPE cells; with the bore
    // carved (PW.PIPE_CAVITY) its open lane cells are its too, marked HOLLOW under its owner.
    // (the material is read first: the repair sweeps ask this for every cell of a wide band,
    // and the chunked owner lookup is only worth paying on the few cells that could be the
    // line's - the sweeps' old cost, kept)
    function boreCell(line, x, y) {
      const id = mat[y * W + x] & ID_MASK;
      if (id === M.PIPE) return PW.getOwner(world, x, y) === line.owner;
      if (!PW.PIPE_CAVITY) return false;
      return (PW.getFlags(world, x, y) & FLAG.HOLLOW) !== 0 && PW.getOwner(world, x, y) === line.owner;
    }
    // Dig up one cell of the line's own work: back to bed fill, every mark cleared. Water
    // standing in a carved lane is ejected as a drop first, never buried (the N42O rule:
    // the world's water is only ever moved, not minted away).
    function takeUp(line, x, y) {
      if (!boreCell(line, x, y)) return false;
      if (PW.PIPE_CAVITY) {
        if ((mat[y * W + x] & ID_MASK) === M.WATER && world.particles) {
          world.particles.spawn(x + 0.5, y + 0.5, 0, -30 / SCALE_K, M.WATER, 0, PW.PARTICLE.WATER, 6);
        }
        PW.setLayer(world, 'back', x, y, 0);
      }
      PW.set(world, x, y, M.FILL, { quiet: true, lay: true });
      unhollow(x, y);
      PW.setLayer(world, 'paint', x, y, rgb(tone(SAND, (PW.hash2(x, y) & 3) === 0 ? 0.88 : 1)));
      PW.setOwner(world, x, y, 0);
      return true;
    }
    // A column of a core's own bed is not laid: the bundle enters one connector and leaves by the
    // other, carried through inside.
    const throughAt = (line, x) => line.cores.some((c) => Math.abs(x - c.x) <= HOP - 1);
    // Inside a pump's intake stretch the bundle is painted as the pump's own conduit:
    // the same dark shell, every lane blacked out but the one glowing water run (N38 -
    // the trunk is the town's; the lake reach reads as the pump's slim tap, not a
    // second pipeline cutting the main one).
    const inIntake = (line, x) => {
      const z = line.intake;
      return !!(z && ((z.left && x >= z.left[0] && x <= z.left[1]) || (z.right && x >= z.right[0] && x <= z.right[1])));
    };
    function intakeColor(row, along) {
      if (row === 0 || row === BORE - 1) {
        if (collarAt(along)) return row === 0 ? NEON_RING_DIM : tone(NEON_RING_DIM, 0.7);
        return row === 0 ? tone(CASING_DARK, 1.15) : CASING_DARK;
      }
      return INK;   // (the inside black, the water lane's too: the user's 12-18)
    }
    function layColumn(line, x) {
      if (throughAt(line, x)) return;
      const y = line.ys[x - line.x0];
      const slim = inIntake(line, x);
      const wisp = tendrilAt(x);
      // N84: the first trench row is the armoured jacket; the gravel bed lies beyond it.
      jacketCell(line, x, y - 1, pipeColor(-1, x));
      jacketCell(line, x, y + BORE, pipeColor(BORE, x));
      for (let b = 2; b <= BED; b += 1) {
        const sand = (k) => (wisp ? tone(INK, 1 + Math.abs(k)) : tone(SAND, (PW.hash2(x, y + k) & 3) === 0 ? 0.62 : 0.74));
        bedCell(x, y - b, sand(-b));
        bedCell(x, y + BORE - 1 + b, sand(b));
      }
      // (the line runs INSIDE a town's made ground - and where the contour had to dive
      // below a thin made body, the trench is made REAL above the bed: natural cells
      // between the bed's top and the ground above become fill, up to the street's first
      // rows. Seed 3's eternal nineteen cells - topsoil a horizontal bore never disturbed,
      // sitting between a deep line and a thin made body - were exactly this gap.)
      if ((world.settlements || []).some((st) => st.madeGround && st.madeGround.ends && x >= st.madeGround.ends[0] && x <= st.madeGround.ends[1])) {
        const gt = world.groundTop[x];
        for (let yy = y - BED - 1; yy > gt + Li(3); yy -= 1) {
          const cid = mat[yy * W + x] & ID_MASK;
          if (!terrain[cid] || cid === M.ORE || cid === M.BEDROCK || PW.getOwner(world, x, yy) || isTunnel(x, yy)) break;
          PW.set(world, x, yy, M.FILL, { quiet: true, lay: true });
          PW.setLayer(world, 'paint', x, yy, rgb(tone(SAND, 0.8)));
        }
      }
      for (let r = 0; r < BORE; r += 1) {
        const lane = isLane(r) ? LANES[LANE_AT[r]] : null;
        const shut = lane && !laneOpen(line.lanes, lane.resource, x);
        layCell(line, x, y + r, slim ? intakeColor(r, x) : shut ? closedLane(x) : pipeColor(r, x), r);
      }
      queueStamp(line, x - line.x0, x - line.x0);
    }
    // A riser between the line and an anchor at (x, y): for the few taps that are not cores (the
    // lake pump, a mining hopper, the main core's pedestal). It is the SAME pipe, turned (the
    // user's rule: vertical and horizontal are one design): the full bore stood on end, casing,
    // lanes, tendril wraps and collars, flanged where it meets the run below - the pump merges
    // into the line as one continuous flow.
    // N161 (the user's, 2026-11-27): a pipe joining the main never joins it near a core, nor over one.
    // A branch whose tee would fall within TEE_CLEAR of a core on the line runs along at its own
    // depth to the nearest clear column first, and tees in there.
    const TEE_CLEAR = Li(60);   // (30 still set the valve's handwheel by the vault: the eye read it as joining the core)
    function teeClear(line, x, self = null) {
      // (at the rescale two branches teed in at one column - its riser's - and read as one: a column
      // another riser stands in is not clear)
      const near = (cx) => line.cores.some((c) => Math.abs(c.x - cx) < TEE_CLEAR)
        || (SCALE_K > 1 && line.risers.some((q) => q && !(self && q.building === self.building && q.resource === self.resource && q.kind === self.kind)
          && Math.abs(q.x - cx) < BORE + 2));
      if (!near(x)) return x;
      for (let d = 1; d < Li(400); d += 1) for (const cx of [x - d, x + d]) {
        if (cx < line.x0 + Li(8) || cx > line.x1 - Li(8)) continue;
        if (!near(cx)) return cx;
      }
      return x;
    }
    // (the run along: the same casing as the riser, laid on its side at the branch's own depth)
    function layFeeder(line, x0, x1, y, res) {
      const a = Math.min(x0, x1) - HALF, b = Math.max(x0, x1) + HALF;
      for (let x = a; x <= b; x += 1) {
        for (let r = 0; r < BORE; r += 1) layCell(line, x, y - HALF + r, res ? branchColor(res, r, x) : pipeColor(r, x), r, true);
        jacketCell(line, x, y - HALF - 1, pipeColor(-1, x));
        jacketCell(line, x, y - HALF + BORE, pipeColor(BORE, x));
      }
    }
    // (a tee's column: clear of the cores' and the other risers' (teeClear), never down a road tunnel's bore)
    function teeColumn(line, x, anchor) {
      let xt = teeClear(line, x, anchor);
      for (const t of world.roadTunnels || []) if (xt >= t.a - 2 && xt <= t.b + 2) { xt = (xt - t.a < t.b - xt) ? t.a - 4 : t.b + 4; break; }
      return xt;
    }
    function layRiser(line, anchor) {
      // (a tee keeps the column it was first laid in - its tendril's first step is under its mouth there,
      // so a re-lay never walks it off sideways, nor feeds it from the side)
      const pin = anchor.kind === 'tee' ? teePin.get(anchor.op) : undefined;
      if (pin !== undefined) anchor = { ...anchor, x: pin, fedFrom: undefined };
      else if (anchor.kind === 'tee') {
        const xt = teeColumn(line, anchor.x, anchor);
        teePin.set(anchor.op, xt);
        anchor = { ...anchor, x: xt };
      } else if (anchor.kind !== 'core') {
        let xt = teeClear(line, anchor.x, anchor);
        // (no riser down a road tunnel's bore: on seed 11 the one column a tower's riser
        // wanted was the b mouth itself - the through-line lays under the bed, but a riser
        // crossing the road's clearance walls the army's way. It comes down just outside
        // the face instead, its feeder reaching the rest of the way, as teeClear's shifts
        // always have.)
        for (const t of world.roadTunnels || []) {
          if (xt >= t.a - 2 && xt <= t.b + 2) { xt = (xt - t.a < t.b - xt) ? t.a - 4 : t.b + 4; break; }
        }
        if (xt !== anchor.x) { layFeeder(line, anchor.x, xt, anchor.y, anchor.flow === 'out' ? anchor.resource : null); anchor = { ...anchor, x: xt, fedFrom: anchor.x }; }
      }
      const lineY = line.ys[Math.max(0, Math.min(line.ys.length - 1, anchor.x - line.x0))];
      // (a tee hangs UNDER the trunk, its drop read at the column it stands in - shifted clear of a
      // fitting, or the line laid deeper since, it is never turned round into a riser from above)
      if (anchor.kind === 'tee' && anchor.y < lineY + BORE + Li(3)) anchor = { ...anchor, y: lineY + BORE - 1 + (anchor.drop || Li(10)) };
      const yA = Math.min(anchor.y, lineY), yB = Math.max(anchor.y, lineY + BORE - 1);
      // N83: the run's own band (jacket to jacket) passes straight through the tee - laid over
      // it, the solid riser walled every lane of the trunk for seven columns. The riser stops
      // at the trunk's jacket, and its lanes open into the trunk there as ports.
      const inBand = (x, y) => {
        const yr = line.ys[Math.max(0, Math.min(line.ys.length - 1, x - line.x0))];
        return y >= yr - 1 && y <= yr + BORE;
      };
      // (N162: a branch of one resource is drawn as that resource's one lane)
      const one = anchor.flow === 'out' && anchor.resource && LANE_OF[anchor.resource] !== undefined ? anchor.resource : null;
      for (let r = 0; r < BORE; r += 1) {
        const x = anchor.x - HALF + r;
        for (let y = yA; y <= yB; y += 1) if (!inBand(x, y)) layCell(line, x, y, one ? branchColor(one, r, y) : pipeColor(r, y), r, true);
      }
      // (N84: the jacket stands up the riser too - one design, turned)
      for (let y = yA; y <= yB; y += 1) {
        if (!inBand(anchor.x - HALF - 1, y)) jacketCell(line, anchor.x - HALF - 1, y, pipeColor(-1, y));
        if (!inBand(anchor.x + HALF + 1, y)) jacketCell(line, anchor.x + HALF + 1, y, pipeColor(BORE, y));
      }
      {
        const above = anchor.y < lineY;
        for (const lane of LANES) {
          if (anchor.resource && lane.resource !== anchor.resource) continue;
          const x = anchor.x - HALF + lane.row;
          const yr = line.ys[Math.max(0, Math.min(line.ys.length - 1, x - line.x0))];
          for (const y of above ? [yr - 1, yr] : [yr + BORE - 1, yr + BORE]) {
            if (boreCell(line, x, y) && (mat[y * W + x] & ID_MASK) === M.PIPE) PW.setLayer(world, 'paint', x, y, rgb(INK));   // (a port through the casing: the inside's black)
          }
        }
      }
      layFlange(line, anchor.x, yA - 1);
      if (yB > lineY + BORE - 1) layFlange(line, anchor.x, yB + 1);
      // N30: where the vertical tees into the run it is a proper T-piece with a valve (the
      // user's underground-pipe reference) - never a clogged corner. The junction's lip rows
      // widen into a socket collar, and a gate-valve body with its handwheel sits on the
      // vertical arm just off the main, the same casing language as everything else.
      const xc = anchor.x, fromAbove = anchor.y < lineY;
      for (const ly of [lineY - 1, lineY + BORE]) {
        layCell(line, xc - 4, ly, tone(CASING, 1.18));
        layCell(line, xc + 4, ly, tone(CASING, 1.18));
      }
      layCell(line, xc - 4, lineY, [168, 174, 182]);
      layCell(line, xc + 4, lineY, [168, 174, 182]);
      const vy = fromAbove ? lineY - 7 : lineY + BORE + 5;
      if (vy > yA + 2 && vy < yB - 2) {
        // the valve body: a dark banded block across the vertical arm, bolted
        for (let r = -4; r <= 4; r += 1) {
          layCell(line, xc + r, vy, Math.abs(r) === 4 ? [198, 202, 206] : STEEL_DARK);
          layCell(line, xc + r, vy + 1, Math.abs(r) === 4 ? tone(STEEL, 0.8) : tone(CASING, 0.66));
        }
        // the stem and handwheel: a short spindle off the body, a small bright wheel at its end
        layCell(line, xc + 5, vy, tone(STEEL, 0.9));
        layCell(line, xc + 6, vy, tone(STEEL, 0.9));
        layCell(line, xc + 7, vy - 1, [205, 209, 213]);
        layCell(line, xc + 8, vy, [205, 209, 213]);
        layCell(line, xc + 7, vy + 1, [205, 209, 213]);
        layCell(line, xc + 7, vy, STEEL);
        // (WIDTH BY FLOW, a TEE-NODE's riser - PS's 2d, the contract of 12-15: its one small core sits in
        // the T-piece's own hardware band, beside the valve where a plain tee has its handwheel, laid as the
        // line's work ({ lay: true }: the bore bits stay right) - so every re-lay of the riser, a heal, a
        // merge, lays it again)
        const nodeRec = anchor.kind === 'tee' && anchor.building ? (world.buildings || [])[anchor.building - 1] : null;
        if (nodeRec && nodeRec.junction) {
          const r0 = Math.max(1, Li(4)), cx0 = xc + HALF + 2 + r0;
          for (let dy = -r0; dy <= r0; dy += 1) for (let dx = -r0; dx <= r0; dx += 1) {
            if (dx * dx + dy * dy > r0 * r0 + 0.5) continue;
            const x = cx0 + dx, y = vy + dy;
            if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
            const o = PW.getOwner(world, x, y);
            if (o && o !== line.owner) continue;
            const hot = dx === 0 && dy === 0;
            PW.set(world, x, y, M.CORE, { quiet: true, lay: true });
            PW.setOwner(world, x, y, line.owner);
            PW.setLayer(world, 'paint', x, y, rgb(hot ? [255, 244, 214] : [236, 168, 64]));
          }
          nodeRec.cores = [{ x: cx0, y: vy, standing: true, kind: 'sub', tier: 'sub', group: 1, half: r0, streak: 0 }];
        }
      }
      // The user's slope rule (2026-12-07): a riser crossing a DIP in the ground is BERMED -
      // soil shoulders rise against the casing to the slope's own line between its two sides,
      // so the run reads as buried with a collar at the surface, never a bare periscope.
      // Where a riser crosses real open air (an undercroft, a stage among its piers) a side
      // has no soil line to meet, or the gap is too deep to close, and nothing is written.
      {
        const BERM_MAX = Math.max(4, Math.round(30 / SCALE_K));
        const soilAt = (x) => {
          for (let y = Math.max(2, yA - BERM_MAX); y < Math.min(world.height - 2, yB + BERM_MAX); y += 1) {
            const id = mat[y * W + x] & ID_MASK;
            if (id === M.AIR) continue;
            if (id === M.WATER || id === M.PIPE) return null;
            const o = PW.getOwner(world, x, y);
            if (o) {
              // (the user's 12-12 plates rule, behind the layers switch: a PLATE'S DECK is
              // engineered ground - its surface anchors the berm like any soil line, so a
              // riser standing in the slot at a plate's flank is bermed works-to-land
              // instead of leaving the pit no unit crosses. Anyone else's cells still refuse.)
              if (PW.BACK_GRID && o < 60000) {
                const pb = (world.buildings || [])[o - 1];
                if (pb && pb.plate && !pb.takenUp && !pb.dismantled) return y;
              }
              return null;
            }
            return y;
          }
          return null;
        };
        const soilEdge = (x0, dir) => {
          for (let k = 0; k <= Math.round(12 / SCALE_K); k += 1) { const t = soilAt(x0 + dir * k); if (t !== null) return { x: x0 + dir * k, y: t }; }
          return null;
        };
        const eL = soilEdge(anchor.x - HALF - 2, -1), eR = soilEdge(anchor.x + HALF + 2, 1);
        if (eL && eR) {
          let wroteAny = false, by0 = Infinity, by1 = -Infinity;
          for (let x = eL.x + 1; x < eR.x; x += 1) {
            const T = Math.round(eL.y + (eR.y - eL.y) * ((x - eL.x) / (eR.x - eL.x)));
            // scan first: the column must CLOSE on casing or ground within the berm's budget
            let depth = 0, closes = false;
            for (let y = T; y <= Math.min(world.height - 3, T + BERM_MAX); y += 1) {
              const id = mat[y * W + x] & ID_MASK;
              if (id === M.AIR) { depth += 1; continue; }
              if (id === M.WATER) break;
              closes = true; break;
            }
            if (!closes || !depth) continue;
            for (let y = T; y < T + depth; y += 1) {
              const d = y - T;
              PW.set(world, x, y, (d < Math.max(1, Math.round(2 / SCALE_K)) ? M.GRASS : M.SOIL) | ((PW.hash2(x, y) & 3) << 6), { quiet: true });
            }
            PW.refreshGroundTop(world, x);
            wroteAny = true; by0 = Math.min(by0, T - 2); by1 = Math.max(by1, T + depth + 2);
          }
          if (wroteAny && world.stability && world.stability.disturb) world.stability.disturb(Math.max(2, eL.x), Math.max(2, by0), Math.min(W - 3, eR.x), Math.min(world.height - 3, by1));
        }
      }
      const riser = { x: anchor.x, y0: yA, y1: yB, anchorY: anchor.y, flow: anchor.flow, kind: anchor.kind, resource: anchor.resource, main: anchor.main,
        tTop: lineY - 9, tBot: lineY + BORE + 9,   // (the T-piece and valve hardware live in this band)
        building: anchor.building, op: anchor.op, fedFrom: anchor.fedFrom, occ: new Uint8Array(yB - yA + 1), timer: 0, pending: 0 };
      if (anchor.kind === 'tee') openMouth(line, riser);
      return riser;
    }
    // (a tee's mouth - the one conduit: its lane's column opened on through the riser's end, the cap and
    // flange and any casing of the line's own under it, as far as the first cell that is not the line's;
    // the riser ends there and its junction runs on to it. Here, so every re-lay of the riser - a moved
    // line, a heal - opens it again; the cell under it is the tendril's first step, bore to bore)
    function openMouth(line, r) {
      const lane = LANE_OF[r.resource];
      if (lane === undefined) return;
      const cx = r.x - HALF + LANES[lane].row;
      for (let y = r.y1, n = 0; n < Li(12) && y < H - 3; y += 1, n += 1) {
        if (y > r.y1 && PW.getOwner(world, cx, y) !== line.owner) break;
        PW.set(world, cx, y, M.AIR, { quiet: true, lay: true });
        PW.setOwner(world, cx, y, line.owner);
        PW.setFlag(world, cx, y, FLAG.HOLLOW);
        PW.setLane(world, cx, y, lane + 1);
        PW.setLayer(world, 'back', cx, y, rgb(INK));
        PW.setLayer(world, 'paint', cx, y, 0);
        r.y1 = y;
      }
      r.occ = new Uint8Array(r.y1 - r.y0 + 1);
      r.mouth = r.y1 * W + cx;
      line.rewireQ = true;
    }
    // The run's underground ends are closed with a bolted blind flange, its outer face domed -
    // a cap the eye reads as BUILT shut, not as the pipe cut off mid-ground (N37).
    function capEnd(line, side) {
      const endX = side > 0 ? line.x1 : line.x0, y = line.ys[side > 0 ? line.ys.length - 1 : 0];
      for (let c = 1; c <= 3; c += 1) for (let r = -1; r <= BORE; r += 1) {
        const lip = r === -1 || r === BORE;
        if (c === 3 && (r <= 0 || r >= BORE - 1)) continue;   // (shoulders cut: a domed face)
        if (lip && c === 3) continue;
        const bolt = c === 1 && (r === 1 || r === BORE - 2);
        layCell(line, endX + side * c, y + r, lip ? STEEL_DARK : bolt ? [200, 204, 206] : c === 3 ? tone(STEEL, 0.7) : c === 2 ? tone(STEEL, 0.86) : STEEL);
      }
      stats.caps += 1;
    }
    // Wherever the route steps more than a couple of rows between neighbouring columns - diving
    // under a base's works at a snap boundary, dropping off the urban shelf into the deep
    // country run - a WELL joins the two levels: the whole bore turned vertical, casing, lanes,
    // tendril wraps and collar bands running across it, sleeved through structure like a span
    // and cased through the ground. The line reads joined, and the cargo climbs it instead of
    // teleporting (the user's gaps, run to ground by the physics track).
    // A flange where a vertical run meets a horizontal one: a dark banded joint across the
    // bore, bolts at its corners - the same joint whichever way the pipe turns (one design).
    function layFlange(line, xc, y) {
      for (let dx = -4; dx <= 4; dx += 1) {
        const corner = Math.abs(dx) === 4;
        layCell(line, xc + dx, y, corner ? [150, 156, 164] : tone(CASING, 0.7));
      }
    }
    // A solid cell of a fitting's body (N83): lays real tube even over a bare void (`through`),
    // and clears any carved-lane mark it covers so no stale channel haunts the body.
    function fillCell(line, x, y, color) {
      const id0 = mat[y * W + x] & ID_MASK;
      // (already the line's own body: repaint only - a re-laid fitting rewriting every cell
      // fed the structure system churn it never needed)
      if (id0 === M.PIPE && PW.getOwner(world, x, y) === line.owner) {
        if (PW.getFlags(world, x, y) & FLAG.HOLLOW) unhollow(x, y);
        PW.setLayer(world, 'back', x, y, 0);
        PW.setLayer(world, 'paint', x, y, rgb(color));
        return;
      }
      // The line's own carved channel becomes body directly: layCell would read the open
      // cell with its lane back wall as sheltered space and only paint it. Standing water
      // is ejected first, never buried (the N42O rule, as in takeUp).
      if (id0 !== M.PIPE && (PW.getFlags(world, x, y) & FLAG.HOLLOW) && PW.getOwner(world, x, y) === line.owner) {
        if (id0 === M.WATER && world.particles) {
          world.particles.spawn(x + 0.5, y + 0.5, 0, -30 / SCALE_K, M.WATER, 0, PW.PARTICLE.WATER, 6);
        }
        PW.set(world, x, y, M.PIPE, { quiet: true, lay: true });
        unhollow(x, y);
        PW.setLayer(world, 'back', x, y, 0);
        PW.setLayer(world, 'paint', x, y, rgb(color));
        return;
      }
      if (!layCell(line, x, y, color, undefined, true, true)) return;
      if ((mat[y * W + x] & ID_MASK) === M.PIPE) {
        unhollow(x, y);
        PW.setLayer(world, 'back', x, y, 0);
      }
    }
    // The cells of one fitting: key (y*W+x) -> (idx+1)*4 + kind, idx the ring (-1 and BORE the
    // jacket, 0..BORE-1 the bore's rows), kind 0 a ramp column, 1 the shaft, 2 a turn.
    // A fitting serves a run of level changes that lean the same way with their boxes
    // touching (a staircase the grade left, every 2-row step its own box once - they cut each
    // other's lanes). It meets the runs where they actually arrive, just outside its span.
    // Gentle enough (a row a column or less) it is a RAMP: the bore laid on a slant across
    // the span, every lane running straight through. Steeper, it ramps a row a column into
    // a SHAFT at its tallest step, between two swept TURNS - each a set of concentric
    // quarter rings about the turn's inner corner, so the lane on the outside of the run
    // stays on the outside round the turn and no channel ever crosses another (the old
    // elbows reversed the order against the shaft and dead-ended 45 of 51 lane paths on
    // seed 7). Past the jacket ring the outer corner goes back to the bed: the silhouette
    // itself sweeps. `tops` is the level every ramp and shaft-face column now has.
    // (p..q: the columns the fitting rewrites, met to the runs at p-1 and q+1; kc0 its tallest
    // step. A core bed's carry zone is never written - the bundle is carried inside it.)
    function fittingCells(line, p, q, kc0) {
      const cells = new Map();
      const put = (x, y, idx, kind) => {
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || throughAt(line, x)) return;
        cells.set(y * W + x, (idx + 1) * 4 + kind);
      };
      const at = (kk) => line.ys[Math.max(0, Math.min(line.ys.length - 1, kk))];
      const A0 = at(p - 1), B0 = at(q + 1), D = B0 - A0, s = Math.sign(D);
      const span = q - p + 1;
      const tops = new Map();
      cells.tops = tops;
      cells.kc = -1;
      if (Math.abs(D) <= span + 1 || span < BORE) {
        for (let kk = p; kk <= q; kk += 1) tops.set(kk, Math.round(A0 + D * (kk - p + 1) / (span + 1)));
      } else {
        const kc = Math.max(p + HALF, Math.min(q - HALF, kc0));
        for (let kk = p; kk <= kc - HALF - 1; kk += 1) tops.set(kk, A0 + s * (kk - p + 1));
        for (let kk = q; kk >= kc + HALF + 1; kk -= 1) tops.set(kk, B0 - s * (q + 1 - kk));
        const A = kc - HALF - 1 >= p ? tops.get(kc - HALF - 1) : A0, B = kc + HALF + 1 <= q ? tops.get(kc + HALF + 1) : B0;
        cells.kc = kc;
        shaftCells(put, line.x0 + kc, A, B);
        // (the shaft's own columns read their faces' levels: a single clean step at kc)
        for (let kk = kc - HALF; kk <= kc + HALF; kk += 1) tops.set(kk, kk < kc ? A : B);
      }
      for (const [kk, top] of tops) {
        if (cells.kc >= 0 && Math.abs(kk - cells.kc) <= HALF) continue;
        for (let r = -1; r <= BORE; r += 1) put(line.x0 + kk, top + r, r, 0);
      }
      return cells;
    }
    function shaftCells(put, xc, A, B) {
      const down = B > A, hi = Math.min(A, B), lo = Math.max(A, B);
      const x0 = xc - HALF, x1 = xc + HALF;
      const colIdx = (c) => (down ? BORE - 1 - c : c);
      for (let y = hi + BORE; y < lo; y += 1) for (let c = -1; c <= BORE; c += 1) put(x0 + c, y, colIdx(c), 1);
      const turn = (y0, y1, cx, cy, idxOf, farX) => {
        for (let y = y0; y <= y1; y += 1) {
          for (let x = Math.min(x0, farX); x <= Math.max(x1, farX); x += 1) {
            const ring = Math.floor(Math.hypot(x - cx, y - cy));
            if (ring <= BORE) put(x, y, idxOf(ring), 2);
          }
        }
      };
      // the turn off the higher run (the run on the left when the line steps down), and the
      // turn onto the lower run (on the right when it steps down)
      turn(hi - 1, hi + BORE - 1, down ? x0 - 0.5 : x1 + 0.5, hi + BORE - 0.5,
        (ring) => (ring >= BORE ? -1 : BORE - 1 - ring), down ? x1 + 1 : x0 - 1);
      turn(lo, lo + BORE, down ? x1 + 0.5 : x0 - 0.5, lo - 0.5, (ring) => ring, down ? x0 - 1 : x1 + 1);
    }
    // A turn's colour: the ring's own tone, ribbed lanes, no collar or tendril cut across it.
    function plainColor(idx, along) {
      if (idx < 0) return JACKET_LIT;
      if (idx >= BORE) return JACKET_DARK;
      if (idx === 0) return CASING_LIT;
      if (idx === BORE - 1) return CASING_DARK;
      return INK;   // (the inside black: the user's 12-18)
    }
    // Would a fitting's turns or shaft (kinds 1 and 2) stand in a tunnel's open air or in a
    // building's works? (its own line's cells and a core bed's licenced span are its own to take)
    function fitBad(line, cells) {
      for (const [key, v] of cells) {
        if (!(v & 3)) continue;
        const x = key % W, y = (key - x) / W, id = mat[key] & ID_MASK;
        if (PW.getOwner(world, x, y) === line.owner) continue;
        if (spanAt(x, y)) {
          // Licensed or not, a turn's ring on a building's SOLID works is sleeved, and a sleeved
          // ring is a cut lane (N154's followed bases put the dive right at the span's edge). Only
          // the span's open room is the fitting's to take.
          if (!PW.mat.open[id] && buildingOwned(x, y) && !terrain[id]) return true;
          continue;
        }
        if (PW.mat.open[id] && isTunnel(x, y)) return true;
        if (!PW.mat.open[id] && buildingOwned(x, y) && !terrain[id]) return true;
      }
      return false;
    }
    function layFitting(line, p, q, kc0, others) {
      const cells = fittingCells(line, p, q, kc0);
      const slim = inIntake(line, line.x0 + ((p + q) >> 1));
      // Clear what the fitting's own columns no longer hold (the run laid there before it,
      // an old fitting) - never a riser standing in them.
      let y0 = Infinity, y1 = -Infinity;
      for (const key of cells.keys()) { const y = (key / W) | 0; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      for (let kk = p; kk <= q; kk += 1) {
        const yr = line.ys[Math.max(0, Math.min(line.ys.length - 1, kk))];
        y0 = Math.min(y0, yr - 2); y1 = Math.max(y1, yr + BORE + 1);
      }
      for (let x = line.x0 + p; x <= line.x0 + q; x += 1) {
        if (throughAt(line, x)) continue;
        for (let y = Math.max(1, y0 - 1); y <= Math.min(H - 2, y1 + 1); y += 1) {
          const key = y * W + x;
          if (cells.has(key) || others.some((w) => w.cells && w.cells.has(key))) continue;
          if (line.risers.some((q) => Math.abs(x - q.x) <= 8 && y >= Math.min(q.y0, q.tTop ?? q.y0) - 1 && y <= Math.max(q.y1, q.tBot ?? q.y1) + 1)) continue;
          if (takeUp(line, x, y)) PW.setLayer(world, 'pipe', x, y, 0);
        }
      }
      for (const [key, v] of cells) {
        const x = key % W, y = (key - x) / W;
        const idx = (v >> 2) - 1, kind = v & 3;
        const along = kind === 0 ? x : kind === 1 ? y : x + y;
        const color = idx < 0 || idx >= BORE ? (kind === 2 ? plainColor(idx, along) : pipeColor(idx, along))
          : slim ? intakeColor(idx, along) : kind === 2 ? plainColor(idx, along) : pipeColor(idx, along);
        if (idx < 0 || idx >= BORE) jacketCell(line, x, y, color, true);
        else if (isLane(idx)) layCell(line, x, y, color, idx, false, true);
        else fillCell(line, x, y, color);
      }
      // The fitting IS the run through its columns: their levels are now what was laid (the
      // watch, the cargo and the sweeps all read the bore off ys - a staircase or a one-column
      // spike left in it would read as wounds under a whole ramp, and re-lay differently).
      for (const [kk, top] of cells.tops) if (kk >= 0 && kk < line.ys.length) line.ys[kk] = top;
      queueStamp(line, p, q);
      return cells;
    }
    // Is (x, y) one of a standing fitting's own cells? (the sweeps must leave them be)
    function fittingAt(line, x, y) {
      const key = y * W + x;
      for (const list of [line.wells || [], line.joints || []]) {
        for (const w of list) {
          if (x < w.xa || x > w.xb || y < w.y0 || y > w.y1) continue;
          if (w.cells.has(key)) return true;
        }
      }
      return false;
    }
    function layWells(line, k0 = 1, k1 = Infinity) {
      line.joints = line.joints || [];
      line.wells = line.wells || [];
      // (a fitting spanning the window's edge is re-laid whole, never cut in two)
      const meets = (w) => w.kl >= k0 && w.k <= k1;
      for (const w of [...line.wells, ...line.joints]) if (meets(w)) { k0 = Math.min(k0, w.k); k1 = Math.max(k1, w.kl); }
      const dropped = [...line.wells, ...line.joints].filter(meets);
      line.wells = line.wells.filter((w) => !meets(w));
      line.joints = line.joints.filter((w) => !meets(w));
      const len = line.ys.length;
      for (let k = Math.max(1, k0); k <= Math.min(len - 1, k1); k += 1) {
        const step = line.ys[k] - line.ys[k - 1];
        // N81: a 2-cell step is NOT flat enough to leave bare - the neighbour casing juts
        // into the lane and walls the cargo. One cell is a true flat run; everything over
        // that is a fitting (N83), ramp or shaft.
        if (Math.abs(step) <= 1) continue;
        // the run of steps leaning the same way whose boxes touch this one's
        let kl = k;
        for (let j = k + 1; j < len && j <= kl + 8; j += 1) {
          const d = line.ys[j] - line.ys[j - 1];
          if (d && Math.sign(d) !== Math.sign(step)) break;
          if (Math.abs(d) >= 2) kl = j;
        }
        // The span it rewrites, kept out of any core bed's carry zone: a fitting against a bed
        // meets the bed's own pinned level at the zone's edge (seed 7: a shaft whose box
        // reached into a core unit, its lanes refused by the core's own cells).
        let p = k - 3, q = kl + 3, kc0 = k, best = -1;
        for (let kk = k; kk <= kl; kk += 1) { const d = Math.abs(line.ys[kk] - line.ys[kk - 1]); if (d > best) { best = d; kc0 = kk; } }
        for (const c of line.cores) {
          const zs = c.x - (HOP - 1) - line.x0, ze = c.x + (HOP - 1) - line.x0;
          if (ze < p - 1 || zs > q + 1) continue;
          if (zs + ze > k + kl) q = Math.min(q, zs - 1); else p = Math.max(p, ze + 1);
        }
        if (q < p) { k = kl; continue; }
        // (never across a break: the regrowth lays the broken columns along its own fresh path,
        // and a fitting re-levelling them under it kept re-breaking the front as fast as it
        // healed - seed 11's cut never closed. The step is fitted once the front has passed.)
        let cut = false;
        for (let kk = Math.max(0, p - 1); kk <= Math.min(len - 1, q + 1) && !cut; kk += 1) if (line.broken[kk]) cut = true;
        if (cut) { k = kl; continue; }
        // (cut short by a bed and too steep to ramp: the free side gives the shaft its room)
        const rise = Math.abs(line.ys[Math.min(len - 1, q + 1)] - line.ys[Math.max(0, p - 1)]);
        if (rise > q - p + 2 && q - p + 1 < 9) {
          if (q < kl + 3 && p === k - 3) p = Math.max(1, q - 8);
          else if (p > k - 3 && q === kl + 3) q = Math.min(len - 2, p + 8);
        }
        // (N155: a fitting's turns and shaft are never hung in a tunnel's open air nor pressed into
        // a building's works - seed 7's step stood against a mine's open shaft, seed 3's against a
        // stage's steps, and the lanes came out of the turn shut: the fitting is widened away
        // from them, the shaft set in the rock beyond, a ramp carrying the run to it)
        // (and a shaft's turn must meet a level run: where the run beyond it is still climbing or
        // falling, the turn's rings crossed the ramp's lanes - seed 3 - and the step is widened
        // until it is laid as one straight ramp instead)
        const sloped = (a, b) => {
          const at = (kk) => line.ys[Math.max(0, Math.min(len - 1, kk))];
          const s = Math.sign(at(b + 1) - at(a - 1));
          // (only a run going on the step's own way: arriving already on the move, or leaving it)
          return s !== 0 && (Math.sign(at(a - 1) - at(a - 3)) === s || Math.sign(at(b + 3) - at(b + 1)) === s);
        };
        const unfit = (a, b, kc) => { const cs = fittingCells(line, a, b, kc); return fitBad(line, cs) || (cs.kc >= 0 && sloped(a, b)); };
        if (unfit(p, q, kc0)) {
          const zoneHit = (a, b) => line.cores.some((c) => { const zs = c.x - (HOP - 1) - line.x0, ze = c.x + (HOP - 1) - line.x0; return !(ze < a - 1 || zs > b + 1); });
          const brokenIn = (a, b) => { for (let kk = Math.max(0, a - 1); kk <= Math.min(len - 1, b + 1); kk += 1) if (line.broken[kk]) return true; return false; };
          let found = null;
          // (out to Li(140), not Li(32): the climb to a mountain outpost steps 90-140 rows at
          // the bench's edge, and every spot within 32 pressed the shaft into the outpost's
          // own galleries - the fitting was laid anyway with a 10-row rock plug mid-shaft,
          // and every lane died there: pw-pipe-lanes' 12, seed 7. The wider walk finds rock
          // of the mountain's own, and the ramp carries the run to it.)
          for (let shift = Li(4); shift <= Li(64) && !found; shift += Li(4)) {
            for (const [dl, dr] of [[0, shift], [shift, 0], [shift >> 1, shift >> 1]]) {
              const p2 = p - dl, q2 = q + dr;
              if (p2 < 1 || q2 > len - 2 || zoneHit(p2, q2) || brokenIn(p2, q2)) continue;
              const kc2 = dr > dl ? q2 - 3 : dl > dr ? p2 + 3 : kc0;
              if (!unfit(p2, q2, kc2)) { found = { p: p2, q: q2, kc: kc2 }; break; }
            }
          }
          if (found) { p = found.p; q = found.q; kc0 = found.kc; }
        }
        const others = [...line.wells, ...line.joints];
        const cells = layFitting(line, p, q, kc0, others);
        let y0 = Infinity, y1 = -Infinity, xa = Infinity, xb = -Infinity;
        for (const key of cells.keys()) {
          const y = (key / W) | 0, x = key - y * W;
          if (y < y0) y0 = y; if (y > y1) y1 = y; if (x < xa) xa = x; if (x > xb) xb = x;
        }
        const kc = cells.kc;
        const rec = { k: p, kl: q, x: line.x0 + (kc >= 0 ? kc : (p + q) >> 1), xa, xb, y0, y1, cells };
        if (kc >= 0) {
          line.wells.push(rec);
          stats.wells = (stats.wells || 0) + 1;
        } else {
          line.joints.push(rec);
        }
        k = kl;
      }
      // A fitting whose step a fresh route smoothed away (or moved) takes its old cells
      // with it: whatever no standing fitting and no live run column holds is dug up.
      const held = (x, y, key) => {
        const kk = x - line.x0;
        if (kk >= 0 && kk < line.ys.length && y >= line.ys[kk] - 1 && y <= line.ys[kk] + BORE) return true;
        return line.wells.some((q) => q.cells && q.cells.has(key)) || line.joints.some((q) => q.cells && q.cells.has(key));
      };
      for (const w of dropped) {
        if (!w.cells) continue;
        for (const key of w.cells.keys()) {
          const x = key % W, y = (key - x) / W;
          if (held(x, y, key)) continue;
          takeUp(line, x, y);
          PW.setLayer(world, 'pipe', x, y, 0);
        }
      }
    }
    // Grow a line to [x0, x1]; new columns get their y from ysFor and are laid.
    function extendTo(line, x0, x1, ysFor) {
      const ys = new Int32Array(x1 - x0 + 1);
      for (let c = x0; c <= x1; c += 1) ys[c - x0] = c >= line.x0 && c <= line.x1 ? line.ys[c - line.x0] : ysFor(c);
      const broken = new Uint8Array(ys.length), brokenAt = new Int32Array(ys.length), occ = new Uint8Array(ys.length * 3);
      broken.set(line.broken, line.x0 - x0); brokenAt.set(line.brokenAt, line.x0 - x0); occ.set(line.occ, (line.x0 - x0) * 3);
      const old0 = line.x0, old1 = line.x1;
      Object.assign(line, { x0, x1, ys, broken, brokenAt, occ });
      for (let c = x0; c <= x1; c += 1) if (c < old0 || c > old1) layColumn(line, c);
    }

    // ---- Cores on the line -----------------------------------------------------------------------------
    // The cores a building threads on the bundle: its vault cores, left to right. Each carries the
    // building's taps: which lanes it draws from or feeds there.
    const coresOf = (b) => (b.cores || []).filter((c) => !c.orb && !c.standing).sort((p, q) => p.x - q.x);
    function registerSpan(core, building) {
      // (wide enough for the whole eased approach, so a pier or footing on the way in is sleeved
      // through rather than dived under)
      const reach = SPAN * 2 + RAMP + Li(2);
      // (the eased approach may ride up to `reach` rows below the connector row before it levels
      // out, so the licence covers that whole wedge; a sleeve only paints, it cuts nothing)
      addSpan({ x0: core.x - reach, x1: core.x + reach, y0: core.y - Li(24), y1: core.y + reach + BORE, building });
    }
    function coreEntry(core, b) {
      const taps = {};
      for (const [resource, flow] of Object.entries(TAPS[b.type] || {})) taps[resource] = flow;
      return { x: core.x, y: core.y, building: b.id, type: b.type, taps, timer: 0, store: taps.energy === 'out' ? { hm: 0, water: 0 } : null, made: 0 };
    }

    // ---- Build -------------------------------------------------------------------------------------
    // The bundle hugs the surface only where people live: a metre down through towns and the
    // military's works, easing to three metres down in the open country between (the user's
    // rule - the shallow band belongs to the urbanised ground).
    let depthAt = () => DEPTH;
    function buildDepths() {
      const spans = [];
      // (the shallow band runs well past the streets, so the dive begins beyond the made
      // ground's fraying edge, out in the open country proper)
      for (const s of world.settlements || []) spans.push([s.streetLeft - Li(200), s.streetRight + Li(200)]);
      for (const p of [...(world.outposts || []), ...(world.bunkers || [])]) {
        for (const f of p.footprints || []) spans.push([f[0] - Li(40), f[1] + Li(40)]);
      }
      depthAt = (x) => {
        let dist = Infinity;
        for (const [a, b] of spans) {
          const d = x < a ? a - x : x > b ? x - b : 0;
          if (d < dist) dist = d;
        }
        return Math.round(DEPTH + Math.min(1, dist / DEEP_EASE) * (DEEP - DEPTH));
      };
    }
    // (owners come off a sequence, never lines.length: a merge splices lines out (N75), and a
    // recycled owner would hand one line's leavings to another)
    let lineSeq = 0;
    function newLine(side, settlement, x0, x1, cores, coreX) {
      return { id: lineSeq, side, settlement, spec: { bundle: true }, owner: OWNER_BASE + (lineSeq += 1) - 1,
        x0, x1, ys: null, coreX, cores, risers: [], broken: new Uint8Array(x1 - x0 + 1), brokenAt: new Int32Array(x1 - x0 + 1),
        occ: new Uint8Array((x1 - x0 + 1) * 3), packets: [], next: { sm: 0, hm: 0, water: 0 } };
    }
    function build() {
      buildDepths();
      for (const settlement of world.settlements || []) {
        const users = settlement.buildings.filter((b) => TAPS[b.type]);
        const cores = [];
        const anchors = [];
        let mainCore = null;
        for (const b of users) {
          for (const core of coresOf(b)) { registerSpan(core, b.id); cores.push(coreEntry(core, b)); }
          const orb = (b.cores || []).find((c) => c.orb);
          if (orb && b.pit) {
            // The main core: the bundle rises into the pit floor beside the pedestal.
            const rx = orb.x - Li(26), ry = b.ground + b.pit.depth - 1;
            addSpan({ x0: rx - HALF, x1: rx + HALF, y0: ry - Li(2), y1: ry + Li(12), building: b.id });
            // (the pit riser is the town's STORES intake: every lane delivers here - ore,
            // soft materials and water alike - so no resource tag)
            anchors.push({ x: rx, y: ry, kind: 'core', flow: 'in', building: b.id, main: true });
            mainCore = b;
          }
          if (b.pump) anchors.push({ x: b.pump.x, y: b.pump.y + Li(2), kind: 'pump', resource: 'water', flow: 'out', building: b.id });
        }
        // This town's own mining operations feed the bundle's HM lane.
        const near = (x) => x > settlement.streetLeft - Li(600) && x < settlement.streetRight + Li(600);
        for (const op of world.miningOps || []) {
          if (op.side === settlement.side && op.riser && near(op.riser.x)) anchors.push({ x: op.riser.x, y: op.riser.y, kind: 'mining', resource: 'hm', flow: 'out', op: op.id });
        }
        if (cores.length + anchors.length < 2) continue;
        const xs = [...cores.map((c) => c.x), ...anchors.map((a) => a.x)];
        const x0 = Math.min(...xs) - SPAN - Li(4), x1 = Math.max(...xs) + SPAN + Li(4);
        // N38 refine (the user's pump rule): the TRUNK is the town's - the pump connects
        // the way a building does, and the stretch out to its lake intake is the pump's
        // own slim conduit (same shell, one glowing water lane), tee'd off the trunk at
        // the town edge instead of dragging the whole three-lane bundle to the shore.
        const lakeXs = [...cores.filter((c) => c.core && c.core.kind === 'pump').map((c) => c.x),
          ...anchors.filter((a) => a.kind === 'pump').map((a) => a.x)];
        const townOnly = xs.filter((v) => !lakeXs.includes(v));
        let intake = null;
        if (lakeXs.length && townOnly.length) {
          const tx0 = Math.min(...townOnly) - SPAN - Li(4), tx1 = Math.max(...townOnly) + SPAN + Li(4);
          intake = { left: x0 < tx0 - Li(8) ? [x0, tx0] : null, right: x1 > tx1 + Li(8) ? [tx1, x1] : null };
          if (!intake.left && !intake.right) intake = null;
        }
        const coreX = mainCore ? Math.round((mainCore.body.left + mainCore.body.right) / 2) : Math.round((x0 + x1) / 2);
        const line = newLine(settlement.side, settlement, x0, x1, cores.sort((p, q) => p.x - q.x), coreX);
        line.intake = intake;
        line.ys = contour(x0, x1, depthAt);
        snapToCores(line.ys, x0, line.cores);
        for (let x = x0; x <= x1; x += 1) layColumn(line, x);
        layWells(line);
        for (const a of anchors) line.risers.push(layRiser(line, a));
        // the tee where the pump's conduit leaves the trunk: flanged above and below
        for (const z of [intake && intake.left && intake.left[1], intake && intake.right && intake.right[0]]) {
          if (!z) continue;
          const ly = line.ys[Math.max(0, Math.min(line.ys.length - 1, z - x0))];
          layFlange(line, z, ly - 1);
          layFlange(line, z, ly + BORE);
        }
        capEnd(line, -1); capEnd(line, 1);
        enforceGrade(line, 0, line.ys.length - 1);   // N81: born lawful
        refreshLanes(line);   // N162: only the lanes its sources and takers span show open
        stats.cells += x1 - x0 + 1;
        stats.cores += cores.length;
        lines.push(line);
      }
      // The base bundles reach farther, out to the military holding the mountains.
      // (STEP H, the user's pick, 2026-12-07, built with PS's physics half: the line no longer
      // follows the surface up an outpost's bench face - the 90-140-row climbs put every step
      // fitting's shaft into the fortress's own galleries, and the pipes trio's lanes died
      // there. The bundle holds ONE DEEP LEVEL through the massif - the dive-under-towns idiom
      // extended - and the outpost's core is fed by a vertical JUNCTION RISER from the deep
      // line up through the rock: the same pit-intake pattern a town's main core uses, so the
      // riser carries layRiser's hardware, tTop/tBot and delivery from birth. The outpost core
      // is a RISER-FED taker now, never an in-line bed: it stays out of line.cores, so
      // snapToCores cannot haul the bundle up the bench and throughAt never reads it as a
      // carried-through bed.)
      for (const side of ['left', 'right']) {
        const line = lines.find((l) => l.side === side);
        if (!line) continue;
        // (the middle massif's bases - 4f - are no town's: no line runs out under the labyrinth to them)
        const posts = [...(world.outposts || []), ...(world.bunkers || [])].filter((p) => p.side === side && !p.centre).map((p) => p.building);
        const feeds = [];
        for (const b of posts) for (const core of coresOf(b)) { registerSpan(core, b.id); feeds.push({ core, b }); }
        if (!feeds.length) continue;
        const xs = feeds.map((f) => f.core.x);
        const x0 = Math.min(line.x0, Math.min(...xs) - SPAN - Li(4)), x1 = Math.max(line.x1, Math.max(...xs) + SPAN + Li(4));
        // On its way out to the mountains the bundle dives under any other town it crosses: the
        // shallow band there belongs to that town's own bundle.
        const foreign = (world.settlements || []).filter((s) => s !== line.settlement);
        // The dive under a foreign town covers that town's WHOLE shallow region - its street,
        // its outskirts and its own line's approaches - so two lines never braid into what
        // reads as a fork (N13F: every pipe is one continuous run, no splits); outside it the
        // passing line keeps the deep-country level.
        const depthThere = (x) => foreign.some((s) => x > s.streetLeft - Li(260) && x < s.streetRight + Li(260)) ? DEEP + Li(40) : depthAt(x);
        const fresh = contour(x0, x1, depthThere);
        // (contour's own shallow level under the OWN base town, kept: the reach to a centre-side
        // outpost crosses the base's own street, and the user's rule holds the bundle a metre
        // down through a town, deep only in open country. The hold and seam below deepen for the
        // open-country run; restored across the own street+outskirts afterward so the dive never
        // runs under the base's own fill - seed 11's right@11622, the bundle bedded in natural
        // ground below the street's made ground.)
        const townLevel = Int32Array.from(fresh);
        const own = line.settlement, ownL = own.streetLeft - Li(200), ownR = own.streetRight + Li(200);
        // H1: the deep hold. Over each outpost's stretch the line keeps the DEEPER of its two
        // approach levels - never the bench's - and sits below the water roots' band (PS's
        // PW.roots.band, stubbed permissive until it lands) and any ore node in the stretch,
        // with a margin, so the capital's roots pass over it to the centre's ore untouched.
        // Deepening-only, so contour's own converged invariants hold.
        for (const b of new Set(feeds.map((f) => f.b))) {
          const a = Math.max(x0 + 1, (b.works ? b.works[0] : b.body.left) - Li(60));
          const z = Math.min(x1 - 1, (b.works ? b.works[1] : b.body.right) + Li(60));
          if (z <= a) continue;
          let holdY = Math.max(fresh[Math.max(0, a - 1 - x0)], fresh[Math.min(fresh.length - 1, z + 1 - x0)]);
          if (PW.roots && PW.roots.band) for (let x = a; x <= z; x += Li(8)) holdY = Math.max(holdY, PW.roots.band(world, x) + Li(10));
          for (const n of (world.layout && world.layout.nodes) || []) {
            if (n.x >= a - Li(40) && n.x <= z + Li(40)) holdY = Math.max(holdY, (n.y1 ?? n.y ?? 0) + Li(10));
          }
          for (let x = a; x <= z; x += 1) {
            const k = x - x0;
            if (k >= 0 && k < fresh.length) fresh[k] = Math.max(fresh[k], holdY);
          }
          // (and the held stretch re-dodges what blocks, as contour's own clear() does - the
          // hold ran after contour converged, and the deepened run clipped a small ore vein
          // the node list never names: 73 ORE cells across the lanes at the left massif.
          // Deepening-only, then the one-cell-a-column law re-walked over the stretch.)
          for (let round = 0; round < 4; round += 1) {
            let moved = false;
            for (let x = Math.max(x0, a - Li(20)); x <= Math.min(x1, z + Li(20)); x += 1) {
              const k = x - x0;
              if (k < 0 || k >= fresh.length) continue;
              let y = fresh[k];
              for (let scan = y - BED; scan < y + BORE + 1 + BED && scan < H - Li(40); scan += 1) if (blocked(x, scan)) y = Math.max(y, scan + 2 + BED);
              if (y !== fresh[k]) { fresh[k] = y; moved = true; }
            }
            for (let k = 1; k < fresh.length; k += 1) fresh[k] = Math.max(fresh[k], fresh[k - 1] - 1);
            for (let k = fresh.length - 2; k >= 0; k -= 1) fresh[k] = Math.max(fresh[k], fresh[k + 1] - 1);
            if (!moved) break;
          }
        }
        // (the join to the standing span is SEAMLESS: extendTo keeps every original column, so
        // the fresh contour must ARRIVE at the old edges' levels - left deep-ramping at the
        // boundary it put a storey-tall step and its shaft right under the base street's made
        // ground, seed 11's right@11622. The cone clamps fresh to within one row a column of
        // each old edge, widening outward: the hold is simply reached farther out in the open
        // country, and a last dodge round keeps the clamped columns off ore and works.)
        for (const s2 of [-1, 1]) {
          const edgeK = (s2 < 0 ? line.x0 : line.x1) - x0;
          if (edgeK < 0 || edgeK >= fresh.length) continue;
          const edgeY = line.ys[s2 < 0 ? 0 : line.ys.length - 1];
          for (let d = 0; ; d += 1) {
            const k = edgeK + s2 * d;
            if (k < 0 || k >= fresh.length) break;
            fresh[k] = Math.max(Math.min(fresh[k], edgeY + d), edgeY - d);
          }
        }
        for (let round = 0; round < 3; round += 1) {
          let moved = false;
          for (let k = 0; k < fresh.length; k += 1) {
            const xr = x0 + k;
            let y = fresh[k];
            for (let scan = y - BED; scan < y + BORE + 1 + BED && scan < H - Li(40); scan += 1) if (blocked(xr, scan)) y = Math.max(y, scan + 2 + BED);
            if (y !== fresh[k]) { fresh[k] = y; moved = true; }
          }
          for (let k = 1; k < fresh.length; k += 1) fresh[k] = Math.max(fresh[k], fresh[k - 1] - 1);
          for (let k = fresh.length - 2; k >= 0; k -= 1) fresh[k] = Math.max(fresh[k], fresh[k + 1] - 1);
          if (!moved) break;
        }
        // The own base town's band is held at contour's shallow level, undoing any deepening
        // the hold or seam put under its own street (the user's metre-down-through-a-town).
        for (let x = Math.max(x0, ownL); x <= Math.min(x1, ownR); x += 1) fresh[x - x0] = townLevel[x - x0];
        // ...re-smoothed into the deep run on either side so the shoulder is no sheer step.
        for (const edge of [ownL, ownR]) {
          for (let d = 1; d <= RAMP + SPAN; d += 1) {
            const k = (edge === ownL ? ownL - d : ownR + d) - x0;
            if (k < 0 || k >= fresh.length) continue;
            const ref = fresh[(edge === ownL ? ownL : ownR) - x0];
            fresh[k] = Math.max(Math.min(fresh[k], ref + d), ref - d);
          }
        }
        snapToCores(fresh, x0, line.cores);
        extendTo(line, x0, x1, (c) => fresh[c - x0]);
        layWells(line);
        // H2: the junction risers - one per outpost core, the pit-intake pattern, rising from
        // the deep line through the massif's rock into the core's vault. The column is checked
        // against PS's corridor rule (galleries, tunnels, the maze's voids, caves, thin
        // support) and walks sideways within the core's span when refused; permissive while
        // the export is still to land.
        for (const { core, b } of feeds) {
          const top = core.y + Li(6);
          // (PS's P1 as built: owners passed are always fine - the line it rises from, the
          // outpost it rises into; only cells under groundTop are asked)
          const corridorOK = (cx) => (PW.stability && PW.stability.corridorOK
            ? PW.stability.corridorOK(world, cx, top, cx, fresh[Math.max(0, Math.min(fresh.length - 1, cx - x0))], { owners: [line.owner, b.id] }).ok
            : true);
          let rx = core.x - Li(26);
          for (let step = 0; step <= SPAN && !corridorOK(rx); step += Li(4)) {
            if (corridorOK(core.x - Li(26) + step)) { rx = core.x - Li(26) + step; break; }
            if (corridorOK(core.x - Li(26) - step)) { rx = core.x - Li(26) - step; break; }
          }
          addSpan({ x0: rx - HALF, x1: rx + HALF, y0: top - Li(8), y1: top + Li(12), building: b.id });
          line.risers.push(layRiser(line, { x: rx, y: top, kind: 'core', flow: 'in', building: b.id }));
        }
        if (x0 < line.x0 + 1) capEnd(line, -1);
        if (x1 > line.x1 - 1) capEnd(line, 1);
        enforceGrade(line, 0, line.ys.length - 1);   // N81: the long reach obeys the law
        // (the lanes re-read their spans: refreshLanes ran at the line's birth, BEFORE the
        // junction risers joined as takers - every lane's painted stretch stopped at the old
        // span and the outposts' cargo travelled 'outside its open lane' the whole reach)
        refreshLanes(line);
        stats.cores += feeds.length;
      }
      stats.lines = lines.length;
      world.pipes = api;
      return lines;
    }

    // ---- Breaks and repair -----------------------------------------------------------------------------
    // (at the rescale - pick b - the bore has no dividers: it is whole while its shell stands, the
    // line's own or sleeved, and no lane holds anything solid that is not the line's own)
    const standsAt = (line, x, y) => {
      const id = mat[y * W + x] & ID_MASK;
      if (id === M.PIPE && PW.getOwner(world, x, y) === line.owner) return true;
      if (PW.getLayer(world, 'pipe', x, y)) return true;
      if ((structural[id] || id === M.REINFORCED || id === M.LINING || id === M.FOUNDATION) && (PW.getFlags(world, x, y) & FLAG.FIXTURE)) return true;
      return !!spanAt(x, y);
    };
    const wholeOpen = (line, x) => {
      const y = line.ys[x - line.x0];
      // (something of its shell stands - a turn's column has its casing elsewhere than the run's rows)
      let shell = false;
      for (let r = -1; r <= BORE && !shell; r += 1) if (standsAt(line, x, y + r)) shell = true;
      if (!shell) return false;
      for (const r of LANE_ROWS) {
        const id = mat[(y + r) * W + x] & ID_MASK;
        if (PW.mat.open[id] || id === M.WATER || id === M.PIPE || spanAt(x, y + r) || PW.getLayer(world, 'pipe', x, y + r)) continue;
        if (PW.getFlags(world, x, y + r) & FLAG.FIXTURE) continue;
        return false;
      }
      return true;
    };
    const intactAt = (line, x) => {
      if (throughAt(line, x)) return true;   // carried through a core's bed
      if (SCALE_K > 1) return wholeOpen(line, x);
      const y = line.ys[x - line.x0];
      // (today the dividers are the bundle's inside steel; at the rescale there are none - pick (b) -
      // and the casing rows are what stands of it)
      for (let r = SCALE_K === 1 ? 1 : 0; r < (SCALE_K === 1 ? BORE - 1 : BORE); r += 1) {
        const id = mat[(y + r) * W + x] & ID_MASK;
        if (id === M.PIPE) return true;
        if (PW.getLayer(world, 'pipe', x, y + r)) return true;
        if ((structural[id] || id === M.REINFORCED || id === M.LINING) && (PW.getFlags(world, x, y + r) & FLAG.FIXTURE)) return true;   // in a sleeve
        // N3: within a building's licenced span the carriage is sleeved through its works -
        // the bed's shoulder armour is NOT a cut (the watch froze against it for ever).
        if (spanAt(x, y + r)) return true;
      }
      return false;
    };
    // Breakage bookkeeping is incremental (the physics track profiled the old full scan at
    // 34 ms of intactAt around a big blast): a column is marked the moment a scan finds it
    // cut - the hurt span grows with it - and unmarked when a scan or the regrowth finds it
    // whole; when a line's last broken column heals, the ground round the whole hurt is combed
    // for flung casing, and once more a little later for pieces still landing.
    function markBroken(line, k) {
      if (line.broken[k]) return;
      line.broken[k] = 1; line.brokenAt[k] = tick;
      line.brokenCount = (line.brokenCount || 0) + 1;
      spill(line, line.x0 + k);
      queueStamp(line, k, k);   // (item 15: a cut column conducts nothing - its cargo holds at the cut)
      line.hurt = line.hurt ? { k0: Math.min(line.hurt.k0, k), k1: Math.max(line.hurt.k1, k) } : { k0: k, k1: k };
    }
    function clearBroken(line, k) {
      if (!line.broken[k]) return;
      // (one conduit: a column that died back - cut off from every live node - stays dead, sleeve and all,
      // till it is grown again from a joined side; the watch reading its sleeve whole does not revive it)
      if (line.deadX && line.deadX.has(line.x0 + k)) return;
      line.broken[k] = 0;
      line.brokenCount -= 1;
      // (item 22: under the wave a healed column is laid again as bore - the growing end's stamped
      // verticals could stand across the lanes where the ends met, solid casing the packets never
      // noticed and the wire stops at: seed 7's mended cut took 1.2 water a second of 8)
      if (wave() && !throughAt(line, line.x0 + k)) layColumn(line, line.x0 + k);
      queueStamp(line, k, k);
      if (!line.brokenCount && line.hurt) {
        // (the fittings kept off the break while it was open are laid across the whole healed
        // span now it has closed - a step a few columns from the last column to heal was left
        // bare otherwise - and as far round it as the sweep combs: the regrowth re-reads its path as
        // it goes, and a column healed a while before can take a new level then, outside the hurt
        // span the last column left - the bottom cut's s7, a 9-row step 5 columns off a one-column
        // hurt, no well, pw-pipes 4 runs in 5)
        layWells(line, Math.max(1, line.hurt.k0 - Li(44)), Math.min(line.ys.length - 1, line.hurt.k1 + Li(44)));
        sweepAround(line, line.hurt.k0, line.hurt.k1);
        line.tidy = { k0: line.hurt.k0, k1: line.hurt.k1, at: tick + 10 * 60 };
        line.hurt = null;
      }
    }
    // The watch walks each line in windows (a stretch per check, the cursor going round), so a
    // quiet line costs almost nothing per tick; damage reported by a blast is looked at at
    // once (notifyDamage), and anything a window misses is found within a few seconds.
    const CHECK_WINDOW = Li(1600);
    let dirtyPending = false;
    function checkSpan(line, kA, kB) {
      for (let k = Math.max(0, kA); k <= Math.min(line.ys.length - 1, kB); k += 1) {
        if (intactAt(line, line.x0 + k)) clearBroken(line, k); else markBroken(line, k);
      }
    }
    function check() {
      for (const line of lines) {
        if (line.dirty) { checkSpan(line, line.dirty.k0, line.dirty.k1); line.dirty = null; }
        if (tick % 30 === 0) {
          const k0 = line.checkK || 0;
          checkSpan(line, k0, k0 + CHECK_WINDOW - 1);
          line.checkK = k0 + CHECK_WINDOW >= line.ys.length ? 0 : k0 + CHECK_WINDOW;
          // (a hurt line is watched whole: the regrowth's work must be seen promptly)
          if (line.hurt) checkSpan(line, line.hurt.k0 - Li(2), line.hurt.k1 + Li(2));
        }
      }
      dirtyPending = false;
      stats.broken = lines.reduce((n, l) => n + (l.brokenCount || 0), 0);
    }
    // The open mouths of the bore where a line is broken, for the physics track's N17F gas
    // rule: grid smoke reaching a break becomes smoke pixels entering the pipe here. A mouth
    // is an intact column beside a broken one, reported at the bore's centre row. Only hurt
    // lines are walked, and only their hurt span, so the call costs nothing while whole.
    function openEnds() {
      const ends = [];
      for (const line of lines) {
        if (!line.brokenCount || !line.hurt) continue;
        const kE = line.broken.length - 1;
        const k0 = Math.max(0, line.hurt.k0 - 1), k1 = Math.min(kE, line.hurt.k1 + 1);
        for (let k = k0; k <= k1; k += 1) {
          if (line.broken[k]) continue;
          if ((k > 0 && line.broken[k - 1]) || (k < kE && line.broken[k + 1])) {
            ends.push({ x: line.x0 + k, y: line.ys[k] + (BORE >> 1) });
          }
        }
      }
      return ends;
    }
    // A blast tells the lines where it struck: those columns are looked at next tick instead
    // of waiting for the window to come round.
    function notifyDamage(x0, x1) {
      for (const line of lines) {
        if (x1 < line.x0 || x0 > line.x1) continue;
        const k0 = Math.max(0, x0 - line.x0), k1 = Math.min(line.ys.length - 1, x1 - line.x0);
        line.dirty = line.dirty ? { k0: Math.min(line.dirty.k0, k0), k1: Math.max(line.dirty.k1, k1) } : { k0, k1 };
        dirtyPending = true;
      }
    }
    // ---- Regrowth (the user's design) -------------------------------------------------------------
    // No printer-scan crew. The HM that clogs at a broken end is what rebuilds the pipe; water
    // and SM arriving there spill out and merge into the ground. Each broken end regrows
    // outward from where it broke - the two ends seek each other along a fresh local path
    // re-read from the land as it settles, branching little ink feelers as they go (the
    // Game-of-Life habit of the god's work) - until they meet and the flow closes again.
    const REGROW_DELAY = 4 * 60;     // a break settles a moment before the ends start seeking
    const GROW_EVERY = 18 * SCALE_K;           // ticks between one growth step at each end
    const STARVED = 10 * 60;         // no clogged HM for this long: the cores send a trickle instead
    const PATH_REFRESH = 150;        // ticks a local path is trusted before the ends re-read the land
    function freshPath(line, a, b) {
      const g = line.growPath;
      if (g && g.a <= a && g.b >= b && tick - g.at < PATH_REFRESH) return g;
      // (the adoption era re-threads lines while they mend: a stale hurt index past the
      // line's end must never ask for a negative span)
      const b0 = Math.min(line.ys.length - 1, b + Li(10));
      const a0 = Math.max(0, Math.min(a - Li(10), b0));
      const ys = contour(line.x0 + a0, line.x0 + b0, depthAt);
      snapToCores(ys, line.x0 + a0, line.cores.filter((c) => c.x >= line.x0 + a0 - SPAN && c.x <= line.x0 + b0 + SPAN));
      return (line.growPath = { at: tick, a: a0, b: b0, ys });
    }
    function growEnd(line, k, dir) {
      const path = freshPath(line, Math.max(0, k - Li(2)), Math.min(line.ys.length - 1, k + Li(2)));
      const ny = path.ys[k - path.a];
      const old = line.ys[k];
      // A riser standing here (a pump's, a hopper's) never pins the run (N25F): the level
      // moves wherever the fresh path goes, the old level is taken up even beside the riser,
      // and the riser simply re-joins the run below - its vertical laid again down to the new
      // level. Only the riser's own fresh vertical bore is spared from the take-up.
      const rr = Math.abs(ny - old) > 1 ? line.risers.find((q) => Math.abs(line.x0 + k - q.x) <= 4) : null;
      const rY0 = rr ? Math.min(rr.anchorY, ny) : 0, rY1 = rr ? Math.max(rr.anchorY, ny + BORE - 1) : 0;
      if (Math.abs(ny - old) > 1) {
        // Take up what is left of the old run in this column - the WHOLE span between the old
        // level and the new one (a freshly read path can move the line by storeys; nothing of
        // the abandoned level may stay behind), plus a margin for casing the blast let lie.
        const lo = Math.min(ny, old) - Li(8), hi = Math.max(ny, old) + BORE + Li(8);
        for (let y = Math.max(1, lo), x = line.x0 + k; y <= Math.min(H - 2, hi); y += 1) {
          if (y >= ny - 1 && y <= ny + BORE) continue;   // the new bore and its lip stay
          if (rr && Math.abs(x - rr.x) <= 3 && y >= rY0 - 1 && y <= rY1 + 1) continue;
          takeUp(line, x, y);
          PW.setLayer(world, 'pipe', x, y, 0);
        }
      }
      line.ys[k] = ny;
      layColumn(line, line.x0 + k);
      layWells(line, Math.max(1, k - FIT), Math.min(line.ys.length - 1, k + FIT));
      if (rr) {
        const fresh = layRiser(line, { x: rr.fedFrom ?? rr.x, y: rr.anchorY, flow: rr.flow, kind: rr.kind, resource: rr.resource, building: rr.building, op: rr.op });
        Object.assign(rr, { y0: fresh.y0, y1: fresh.y1, occ: fresh.occ, tTop: fresh.tTop, tBot: fresh.tBot });
      }
      // The growing end is the pipe stamping its own cross-section outward (N14F/N16F - the
      // user kept the glitch as the feature): a vertical segment of the same bore design at
      // the tip, each step's stamp left standing behind the last, so the reaching end trails
      // a brief curtain of verticals - and when the ends meet, the closure sweeps leave one
      // clean pipe and nothing else. Same design as every pipe; no overlay.
      const tipX = line.x0 + k + dir * (HALF + 1);
      for (let r = 0; r < BORE; r += 1) {
        // (only into the gap: stamped over the standing run beyond a narrow cut, the vertical
        // turned its lanes on end, the watch read those columns as broken, and the break rolled
        // on ahead of the front for ever - seed 11's cut never closed)
        const kk = tipX - HALF + r - line.x0;
        if (kk < 0 || kk >= line.broken.length || !line.broken[kk]) continue;
        for (let y = ny - Li(8); y < ny + BORE + Li(8); y += 1) layCell(line, tipX - HALF + r, y, pipeColor(r, y), r);
      }
      // A searching feeler now and then: a few cells of ink reaching off the fresh work into
      // the ground, grown over as the end moves on (painted; it cuts nothing).
      if ((PW.hash2(line.x0 + k, tick) & 7) === 3) {
        const fy = ny + ((PW.hash2(k, tick) & 1) ? -2 : BORE + 1);
        for (let d = 0; d < Li(2) + (PW.hash2(tick, k) & 1); d += 1) {
          const x = line.x0 + k + dir * d, y = fy + ((PW.hash2(x, d) & 1) ? d : -d);
          if (y > 1 && y < H - 1 && terrain[mat[y * W + x] & ID_MASK]) PW.setLayer(world, 'paint', x, y, rgb([10, 10, 12]));
        }
      }
      if (intactAt(line, line.x0 + k)) {
        clearBroken(line, k);
        // (the fittings round the healed column are laid now the front has passed it - they
        // keep off broken columns, and this one was broken until a moment ago)
        layWells(line, Math.max(1, k - FIT), Math.min(line.ys.length - 1, k + FIT));
        // The wreck of the old run in this column is taken up as the end closes over it - a
        // wide sweep for casing the blast let come to rest anywhere nearby (wells and the
        // risers' own verticals excepted).
        for (let r = -Li(26), x = line.x0 + k; r <= BORE + Li(34); r += 1) {
          if (r >= -1 && r <= BORE) continue;
          const y = ny + r;
          if (y < 1 || y >= H - 1) continue;
          if (fittingAt(line, x, y)) continue;
          if (line.risers.some((q) => (Math.abs(x - q.x) <= 4 && y >= q.y0 - 1 && y <= q.y1 + 1)
            || (Math.abs(x - q.x) <= 8 && y >= (q.tTop ?? q.y0) && y <= (q.tBot ?? q.y1)))) continue;   // (shaft, and the T-valve's band out to +-8)
          takeUp(line, x, y);
          PW.setLayer(world, 'pipe', x, y, 0);
        }
        stats.repaired += 1;
        stats.repairHM += REPAIR_HM_PER_CELL;
      } else line.brokenAt[k] = tick;
    }
    // When a gap's last column closes, the ground round the old crater is combed once more: the
    // blast threw casing well past where the ends regrow, and it is taken up with the rest.
    function sweepAround(line, kA, kB = kA) {
      for (let k = Math.max(0, kA - Li(44)); k <= Math.min(line.ys.length - 1, kB + Li(44)); k += 1) {
        const x = line.x0 + k, y0 = line.ys[k];
        // (the band reaches well above and below: a path re-read mid-growth can wander by
        // storeys, and everything of the line's own left off the final route is garbage)
        for (let r = -Li(70); r <= BORE + Li(44); r += 1) {
          if (r >= -1 && r <= BORE) continue;
          const y = y0 + r;
          if (y < 1 || y >= H - 1) continue;
          if (fittingAt(line, x, y)) continue;
          // (a riser's fresh vertical is the line's own and stays; old casing in its columns
          // but outside it is wreckage like any other - a pump must not shelter a snarl)
          if (line.risers.some((q) => (Math.abs(x - q.x) <= 4 && y >= q.y0 - 1 && y <= q.y1 + 1)
            || (Math.abs(x - q.x) <= 8 && y >= (q.tTop ?? q.y0) && y <= (q.tBot ?? q.y1)))) continue;   // (shaft, and the T-valve's band out to +-8)
          if (takeUp(line, x, y)) PW.setLayer(world, 'pipe', x, y, 0);
        }
      }
    }
    // THE WORK GATE (Q18, the user's yes 2026-12-09): a cut's two ends regrow only while the ground
    // round the gap - the gap, GATE_AHEAD past each end, GATE_ABOVE over the bore - has been still a
    // while (PS's PW.workGate). Waiting, the ends draw no HM; the open ends keep spilling and
    // clogging as ever (that is the cut's physics, not work), and the lanes still standing carry
    // their cargo - transport is never gated. Absent the gate, always calm.
    const GATE_AHEAD = Li(48), GATE_ABOVE = Li(160);
    function gapCalm(line, k0, k1) {
      if (!PW.workGate) return true;
      const xa = Math.max(0, line.x0 + k0 - GATE_AHEAD), xb = Math.min(W - 1, line.x0 + k1 + GATE_AHEAD);
      const ya = Math.min(line.ys[k0], line.ys[k1]), yb = Math.max(line.ys[k0], line.ys[k1]);
      const g = PW.workGate(world, { x0: xa, y0: Math.max(0, ya - GATE_ABOVE), x1: xb, y1: Math.min(H - 1, yb + BORE + Li(24)) });
      return !g || g.open;
    }
    function regrow() {
      for (const line of lines) {
        if (!line.brokenCount || !line.hurt) { if (!line.brokenCount) line.growPath = null; continue; }
        // (only the hurt span is walked - the physics track profiled the full-line walk; a
        // snapshot, because the closure sweep clears line.hurt the moment the last column heals.
        // Clamped to the arrays: a re-thread mid-mend can leave the hurt pointing past them.)
        const h0 = Math.max(0, line.hurt.k0);
        const h1 = Math.min(line.hurt.k1, line.broken.length - 1, line.ys.length - 1);
        for (let k = h0; k <= h1; k += 1) {
          if (!line.broken[k]) continue;
          let k1 = k;
          while (k1 + 1 < line.broken.length && line.broken[k1 + 1]) k1 += 1;
          const settled = tick - Math.max(line.brokenAt[k], line.brokenAt[k1]) >= REGROW_DELAY;
          stats.gapsSeen = (stats.gapsSeen || 0) + 1;
          if (!settled) stats.gapsFresh = (stats.gapsFresh || 0) + 1;
          if (settled && tick % GROW_EVERY === 0 && !gapCalm(line, k, k1)) { stats.growGated = (stats.growGated || 0) + 1; line.waiting = 'debris'; }
          else if (settled && tick % GROW_EVERY === 0) {
            line.waiting = null;
            stats.growTries = (stats.growTries || 0) + 1;
            // Starved ends draw from their side's stock (the cores send it down the line);
            // otherwise the clogged HM pays for every cell. A RICH purse buys a bigger
            // draught - the adoption era's re-seat churn cuts the line by the dozen, and a
            // one-coin trickle paced the crews to minutes; a funded town mends in step
            // with its own growth (still paid for, coin for coin: N4).
            // (item 15: under the wave no cargo clogs at a cut to fuel it - the cut holds what it
            // carries - so the mend draws on the stock at once)
            if ((line.fuel || 0) < REPAIR_HM_PER_CELL && (wave() || tick - (line.fedAt || 0) > STARVED)) {
              const stock = world.stock && world.stock[line.side];
              if (stock && stock.hm >= 1) {
                const draw = Math.min(8, Math.floor(stock.hm / 40) + 1, stock.hm);
                stock.hm -= draw; line.fuel = (line.fuel || 0) + draw;
              }
            }
            for (const [kk, dir] of k1 === k ? [[k, 1]] : [[k, 1], [k1, -1]]) {
              if ((line.fuel || 0) < REPAIR_HM_PER_CELL) break;
              line.fuel -= REPAIR_HM_PER_CELL;
              growEnd(line, kk, dir);
            }
          }
          k = k1;
        }
      }
    }
    // ---- One conduit, step 4: the TRUNK as a grower on PS's driver (PW.growers, behind PW.CONDUIT) ----
    // The user's rules (12-11): one growth for every conduit; whatever joins no live core of its side dies
    // back, trunks too. A line's steps are its columns (a step cell keyed by the column alone - row 1 - so
    // a re-lay moving the bore does not move its step); a step stands while its column is not broken (the
    // line's own watch). Its nodes are the live buildings it threads - cores, and risers with a building
    // (an outpost, a lake pump's orb) - by PW.conduit.nodeLive. A stretch joined to none dies back, column
    // by column, taken up; a gap's end grows on only from a side that is joined (the old regrowth's settle
    // delay, work gate and HM, unchanged). Off, regrow() mends as ever.
    const stepOf = (x) => W + x, colOf = (i) => i - W;
    const trunkOn = () => wave() && PW.CONDUIT && PW.growers && PW.conduit && PW.conduit.nodeLive;
    function trunkNodes(line) {
      const xs = [];
      for (const c of line.cores) if (c.building && PW.conduit.nodeLive(world, c.building)) xs.push(c.x);
      for (const r of line.risers) if (r.building && PW.conduit.nodeLive(world, r.building)) xs.push(r.x);
      return xs;
    }
    function trunkGrower(line) {
      const g = {
        kind: 'trunk', side: line.side, line,
        get rate() { return Math.max(1, this._fronts ? this._fronts.length : 1) * 60 / GROW_EVERY; },
        alive: () => lines.includes(line) && trunkNodes(line).length > 0,
        // (the ends of each gap whose side still joins a live node - a settled, calm gap; the reach of
        // the old regrowth: the hurt span)
        fronts() {
          const out = [];
          if (!line.brokenCount) { g._fronts = out; return out; }
          const joined = g._joined || new Set();
          for (let k = 0; k < line.broken.length; k += 1) {
            if (!line.broken[k]) continue;
            let k1 = k;
            while (k1 + 1 < line.broken.length && line.broken[k1 + 1]) k1 += 1;
            const settled = tick - Math.max(line.brokenAt[k], line.brokenAt[k1]) >= REGROW_DELAY;
            if (settled && gapCalm(line, k, k1)) {
              if (k > 0 && joined.has(stepOf(line.x0 + k - 1))) out.push({ x: line.x0 + k, y: line.ys[k], k, dir: 1 });
              if (k1 + 1 < line.broken.length && joined.has(stepOf(line.x0 + k1 + 1))) out.push({ x: line.x0 + k1, y: line.ys[k1], k: k1, dir: -1 });
            } else if (settled) line.waiting = 'debris';
            k = k1;
          }
          g._fronts = out;
          return out;
        },
        growing: (f) => f.k >= 0 && f.k < line.broken.length && !!line.broken[f.k],
        steer: (f) => ({ x: line.x0 + f.k, y: 1, k: f.k, dir: f.dir }),
        // (laid as the old regrowth lays an end - paid for coin by coin from the cut's fuel, else the stock)
        stamp(st) {
          if ((line.fuel || 0) < REPAIR_HM_PER_CELL) {
            const stock = world.stock && world.stock[line.side];
            if (stock && stock.hm >= 1) { const draw = Math.min(8, Math.floor(stock.hm / 40) + 1, stock.hm); stock.hm -= draw; line.fuel = (line.fuel || 0) + draw; }
          }
          if ((line.fuel || 0) < REPAIR_HM_PER_CELL) return 0;
          line.fuel -= REPAIR_HM_PER_CELL;
          line.waiting = null;
          if (line.deadX) line.deadX.delete(line.x0 + st.k);
          growEnd(line, st.k, st.dir);
          if (intactAt(line, line.x0 + st.k)) clearBroken(line, st.k);
          return 1;
        },
        onStep(f, st) { if (!line.broken[st.k]) { g.steps.add(stepOf(line.x0 + st.k)); f.k = st.k + st.dir; } },
        refused() {},
        ok: (i) => { const k = colOf(i) - line.x0; return k >= 0 && k < line.broken.length && !line.broken[k]; },
        // (died: the column taken up - cut off from every live node; it may grow again from a joined side)
        unstamp(i, why) {
          const k = colOf(i) - line.x0;
          if (k < 0 || k >= line.ys.length || why !== 'died') return;
          const x = line.x0 + k, y = line.ys[k];
          for (let r = -1; r <= BORE; r += 1) { takeUp(line, x, y + r); PW.setLayer(world, 'pipe', x, y + r, 0); }
          markBroken(line, k);
          (line.deadX || (line.deadX = new Set())).add(x);
          queueStamp(line, k, k);
        },
        // (what joins a node now: the columns at live nodes; and the steps kept to the line's span -
        // a column laid or re-laid whole joins them, one broken or gone leaves)
        rooted() {
          for (let k = 0; k < line.ys.length; k += 1) {
            const i = stepOf(line.x0 + k);
            if (line.broken[k]) g.steps.delete(i); else if (!g.dyingSet.has(i)) g.steps.add(i);
          }
          for (const i of [...g.steps]) { const k = colOf(i) - line.x0; if (k < 0 || k >= line.ys.length) g.steps.delete(i); }
          g._cut = false;
          const start = [];
          for (const x of trunkNodes(line)) { const i = stepOf(Math.round(x)); if (g.steps.has(i)) start.push(i); }
          return start;
        },
        origin: () => { const xs = trunkNodes(line); return [xs.length ? xs[0] : line.x0, 1]; },
        onCut(reached) { g._cut = true; g._joined = reached; },
        onNodeDead() {},
        // (no cut at the look: every standing column joins - the ends of every gap may grow)
        repair() { if (!g._cut) g._joined = new Set(g.steps); },
      };
      return g;
    }
    // (each line has its grower while the conduit is on; an absorbed or dropped line's goes with it)
    function syncTrunks() {
      const G = PW.growers.create(world);
      for (const line of lines) if (!line.grower) { line.grower = G.add(trunkGrower(line)); line.grower.rooted(); line.grower._joined = new Set(line.grower.steps); }
      for (const g of [...G.list]) if (g.kind === 'trunk' && !lines.includes(g.line)) G.remove(g);
    }
    // A core grown after the world was made - a dropped seed, a new building - joins its side's
    // bundle: the line grows out to it if it must, or the span around it is taken up and re-laid
    // through its connectors, and its taps go live.
    // N75: the nearest line of the side, by distance to its span - a seed joins the pipeline
    // closest to where it lands, never "the first one built" half a map away.
    function lineNear(side, x) {
      let best = null, bestD = Infinity;
      for (const l of lines) {
        if (l.side !== side) continue;
        const d = x < l.x0 ? l.x0 - x : x > l.x1 ? x - l.x1 : 0;
        if (d < bestD) { bestD = d; best = l; }
      }
      return best;
    }
    // N75: one pipeline. A line grown out to a seed that reaches another line of its own side
    // ABSORBS it - every core threads the one bundle, the old run is taken up back to bed
    // fill, its risers are laid again on the survivor (the user's rule: a single resource
    // pipeline across all seeds, joining friendly lines wherever their cores sit on it).
    const MERGE_TOUCH = Li(30);
    function absorb(line, M) {
      // the old run goes first, while its ys still describe it - bore, caps and wreckage
      for (let k = 0; k < M.ys.length; k += 1) {
        const x = M.x0 + k, y0 = M.ys[k];
        for (let y = Math.max(1, y0 - Li(9)); y <= Math.min(H - 2, y0 + BORE + Li(9)); y += 1) {
          if (takeUp(M, x, y)) PW.setLayer(world, 'pipe', x, y, 0);
        }
      }
      for (const r of M.risers) {
        const yA = Math.max(1, Math.min(r.tTop ?? r.y0, r.y0) - 2), yB = Math.min(H - 2, Math.max(r.tBot ?? r.y1, r.y1) + 2);
        for (let x = r.x - 8; x <= r.x + 8; x += 1) {
          for (let y = yA; y <= yB; y += 1) if (takeUp(M, x, y)) PW.setLayer(world, 'pipe', x, y, 0);
        }
      }
      const x0 = Math.min(line.x0, M.x0), x1 = Math.max(line.x1, M.x1);
      line.cores = [...line.cores, ...M.cores].sort((p, q) => p.x - q.x);
      const fresh = contour(x0, x1, depthAt);
      snapToCores(fresh, x0, line.cores);
      extendTo(line, x0, x1, (c) => fresh[c - x0]);
      for (const a of M.risers) {
        line.risers.push(layRiser(line, { x: a.fedFrom ?? a.x, y: a.anchorY, flow: a.flow, kind: a.kind, resource: a.resource, building: a.building, op: a.op, main: a.main }));
      }
      layWells(line);
      capEnd(line, -1); capEnd(line, 1);
      // N81: the fused JOIN obeys the law (windowed - a whole-line sweep per merge blew
      // the collapse suite's frame budget under the adoption era's churn)
      enforceGrade(line, Math.max(0, M.x0 - line.x0 - Li(60)), Math.min(line.ys.length - 1, M.x1 - line.x0 + Li(60)));
      checkSpan(line, Math.max(0, M.x0 - line.x0 - Li(2)), Math.min(line.ys.length - 1, M.x1 - line.x0 + Li(2)));
      stats.cores += 0;   // (the cores only changed hands)
      stats.merged = (stats.merged || 0) + 1;
      if (wave()) PW.conduct.drop(world, M.owner);   // (item 15: the absorbed line's ends go with it)
      if (wave() && PW.CONDUIT && M.marked) { const cells = []; for (const set of M.marked.values()) for (const i of set) { const x = i % W, y = (i / W) | 0; if (PW.laneAt(world, x, y)) { PW.setLane(world, x, y, 0); cells.push(i); } } if (cells.length) PW.conduct.dirty(world, KIND, cells); M.marked = null; }
      refreshLanes(line, true);   // (N162: the fused line's lanes laid afresh over its whole length)
    }
    // N75: the city engine says two same-side cities have MET - every line of the side
    // within reach of the pair fuses into one, the connecting stretch laid whole. (The
    // lines trail the cities' edges by the approach spans, so span-touch alone would
    // leave twin bundles under a welded seam for ever.)
    function unite(side, xa, xb) {
      const near = lines.filter((l) => l.side === side && l.x1 >= xa - Li(420) && l.x0 <= xb + Li(420));
      if (near.length < 2) return false;
      let keep = near[0];
      for (const l of near) if ((l.x1 - l.x0) > (keep.x1 - keep.x0)) keep = l;
      for (const M of near) {
        if (M === keep) continue;
        const at = lines.indexOf(M);
        if (at >= 0) lines.splice(at, 1);
        absorb(keep, M);
      }
      stats.lines = lines.length;
      return true;
    }
    function mergeTouching(line) {
      for (let i = lines.length - 1; i >= 0; i -= 1) {
        const M = lines[i];
        if (M === line || M.side !== line.side) continue;
        if (M.x0 > line.x1 + MERGE_TOUCH || M.x1 < line.x0 - MERGE_TOUCH) continue;
        lines.splice(i, 1);
        absorb(line, M);
        stats.lines = lines.length;
      }
    }
    // (N162: a core joining - or a line it grew into another - opens the lanes its taps reach to)
    function connectCore(x, y, side, taps, building) {
      const core = connectCoreTo(x, y, side, taps, building);
      if (core) for (const line of lines) if (line.side === side && line.cores.includes(core)) refreshLanes(line);
      return core;
    }
    function connectCoreTo(x, y, side, taps, building) {
      let line = lineNear(side, x);
      // A core the map cannot hold cannot thread (a walked-off append once offered one at
      // negative x, and the line extended right off the world after it).
      if (x < Li(80) || x > world.width - Li(80)) return null;
      const core = { x, y, building: building || 0, type: taps ? 'building' : 'seed', taps: taps || { hm: 'in', sm: 'in', water: 'in' }, timer: 0 };
      // (a core that gives ENERGY - a plant's - keeps a store of what it turns: see convert)
      if (core.taps.energy === 'out') { core.store = { hm: 0, water: 0 }; core.made = 0; }
      // N75: no line of this side anywhere - the FIRST seed founds the pipeline: a short
      // run through its own connectors, capped both ends. Every later seed joins THIS line.
      if (!line) {
        const f0 = Math.max(4, x - SPAN - Li(6)), f1 = Math.min(world.width - 5, x + SPAN + Li(6));
        line = newLine(side, null, f0, f1, [], x);
        line.ys = contour(f0, f1, depthAt);
        lines.push(line);
        registerSpan(core, building || 0);
        line.cores.push(core);
        stats.cores += 1;
        snapToCores(line.ys, f0, line.cores);
        for (let c = f0; c <= f1; c += 1) layColumn(line, c);
        layWells(line);
        capEnd(line, -1); capEnd(line, 1);
        stats.cells += f1 - f0 + 1;
        stats.lines = lines.length;
        return core;
      }
      registerSpan(core, building || 0);
      line.cores.push(core);
      line.cores.sort((p, q) => p.x - q.x);
      stats.cores += 1;
      if (x - SPAN - Li(4) < line.x0 || x + SPAN + Li(4) > line.x1) {
        // Beyond an end: the line runs on to it.
        const x0 = Math.min(line.x0, x - SPAN - Li(4)), x1 = Math.max(line.x1, x + SPAN + Li(4));
        const oldX0 = line.x0, oldX1 = line.x1;
        const fresh = contour(x0, x1, depthAt);
        snapToCores(fresh, x0, line.cores);
        extendTo(line, x0, x1, (c) => fresh[c - x0]);
        layWells(line);
        if (x0 < line.x0 + 1) capEnd(line, -1);
        if (x1 > line.x1 - 1) capEnd(line, 1);
        // N81: only the grown stretch needs the law (windowed for the frame budget)
        if (x0 < oldX0) enforceGrade(line, 0, Math.min(line.ys.length - 1, oldX0 - x0 + Li(80)));
        if (x1 > oldX1) enforceGrade(line, Math.max(0, oldX1 - x0 - Li(80)), line.ys.length - 1);
        // N75: the grown line may now touch another of its side - they become one.
        mergeTouching(line);
        return core;
      }
      // A mid-run core threads IN-LINE: the splice below eases the line to its connector and
      // threads the new bed (N87) - a re-founded building sits high on its heap but SINKS back
      // as the heap is eaten, so the line follows it down; it must not be riser-fed. (An earlier
      // riser-fed branch here caught every high mid-run core, including a re-founded one, and the
      // bundle never threaded its new bed - pw-refound / pw-heap-rebuild. Mountain OUTPOSTS, which
      // are permanently perched, are riser-fed in the base-reach loop, not here.)
      // sleeveOverlap: the bore sleeved through whatever building sits over this new bed
      // (registerSpan above licensed the span; re-laying the columns across the building's body
      // makes layCell paint its structural cells as the line's own conduit - FIXTURE, N37 - the
      // load-bearing steel untouched and the lanes open). The splice path calls it at its end, so
      // a building that grew over a line it was already joined to keeps its lanes (k1 s7 x14467),
      // and where the splice hauls the line up into a grown building's bed the lanes sleeve
      // through instead of dying (seed 3 x1351).
      const sleeveOverlap = () => {
        const brec = world.buildings[(building || 0) - 1] && world.buildings[(building || 0) - 1].id === building
          ? world.buildings[building - 1] : (world.buildings || []).find((bb) => bb && bb.id === building);
        if (brec && brec.body) {
          const lo = Math.max(line.x0, brec.body.left - Li(2)), hi = Math.min(line.x1, brec.body.right + Li(2));
          for (let cx = lo; cx <= hi; cx += 1) layColumn(line, cx);
        }
      };
      // RISER-FED when a GROWTH-appended core's bed sits a real ramp above the line (a town lot
      // grown onto a flank, or over another line's approach: the splice would haul the line up
      // into its bed where layColumn won't carve the lanes - seed 3's x1343 over x1351). But NOT
      // a re-founded/repairing building: it sits high on its heap only transiently and SINKS back
      // as the heap is eaten, so it must thread IN-LINE and the line follows it down (riser-feeding
      // it left the bundle never threading the new bed - pw-refound / pw-heap-rebuild). The repair
      // job is the tell: a refound/mend has one, a fresh growth-append does not.
      const lineY = line.ys[Math.max(0, Math.min(line.ys.length - 1, x - line.x0))];
      const repairing = !!(world.repair && world.repair.jobs && world.repair.jobs.has(building));
      if (Math.abs(y - lineY) > RAMP + SPAN && !repairing) {
        line.cores = line.cores.filter((c) => c !== core);
        stats.cores -= 1;
        const top = y + Li(6);
        const okAt = (rx) => (PW.stability && PW.stability.corridorOK
          ? PW.stability.corridorOK(world, rx, top, rx, line.ys[Math.max(0, Math.min(line.ys.length - 1, rx - line.x0))], { owners: [line.owner, building || 0] }).ok
          : true);
        let rx = x;
        for (let step = 0; step <= SPAN && !okAt(rx); step += Li(4)) {
          if (okAt(x + step)) { rx = x + step; break; }
          if (okAt(x - step)) { rx = x - step; break; }
        }
        addSpan({ x0: rx - HALF, x1: rx + HALF, y0: top - Li(8), y1: top + Li(12), building: building || 0 });
        line.risers.push(layRiser(line, { x: rx, y: top, kind: 'core', flow: 'in', building: building || 0, resource: null }));
        sleeveOverlap();
        refreshLanes(line);
        return core;
      }
      // Mid-run: the stretch around it is taken up and re-laid through its connectors. The
      // window reaches the NEIGHBOURING cores when they stand close, so the N37 shelf
      // between beds is actually rewritten - a window narrower than the shelf left the old
      // V-dive standing beside every new cabinet (the user's reopened bend screenshots).
      let aX = x - (SPAN * 2 + RAMP + Li(6)), bX = x + SPAN * 2 + RAMP + Li(6);
      for (const c of line.cores) {
        if (c.x < x && x - c.x <= Li(150)) aX = Math.min(aX, c.x - SPAN - Li(2));
        if (c.x > x && c.x - x <= Li(150)) bX = Math.max(bX, c.x + SPAN + Li(2));
      }
      const a = Math.max(0, aX - line.x0), bk = Math.min(line.ys.length - 1, bX - line.x0);
      const fresh = contour(line.x0 + a, line.x0 + bk, depthAt);
      snapToCores(fresh, line.x0 + a, line.cores.filter((c) => c.x >= line.x0 + a - SPAN && c.x <= line.x0 + bk + SPAN));
      const rsnap = snapRisers(line);   // N81/N25F: risers the splice moves are laid again below
      const ease = (t) => t * t * (3 - 2 * t);
      for (let j = 0; j <= bk - a; j += 1) {
        const k = a + j, old = line.ys[k];
        const t = ease(Math.min(1, Math.min(k - a, bk - k) / RAMP));
        const ny = Math.round(old + (fresh[j] - old) * t);
        if (ny === old) continue;
        // (take up the old pipe in this column, then lay it on the new row)
        for (let r = -1; r <= BORE; r += 1) {
          const yy = old + r, xx = line.x0 + k;
          takeUp(line, xx, yy);
          if (r >= 0 && r < BORE) PW.setLayer(world, 'pipe', xx, yy, 0);
        }
        // N34 reopen: where the path moves whole storeys, the abandoned corridor's pale
        // trench bed FADES back to turned earth - the old re-lays' bright loops read as a
        // second overlapping tube at the user's close look.
        if (Math.abs(ny - old) > Li(6)) {
          const xx = line.x0 + k;
          for (let yy = old - BED - Li(2); yy <= old + BORE + BED + Li(2); yy += 1) {
            if (yy >= ny - 1 && yy <= ny + BORE) continue;
            if ((mat[yy * W + xx] & ID_MASK) === M.FILL && !PW.getOwner(world, xx, yy)) {
              PW.setLayer(world, 'paint', xx, yy, rgb(tone([108, 88, 60], (PW.hash2(xx, yy) & 3) === 0 ? 0.88 : 1)));
            }
          }
        }
        line.ys[k] = ny;
      }
      for (let k = a; k <= bk; k += 1) layColumn(line, line.x0 + k);
      layWells(line, Math.max(1, a - FIT), Math.min(line.ys.length - 1, bk + FIT));
      relayMovedRisers(line, rsnap);
      enforceGrade(line, a, bk);   // N81: the window's seams obey the law
      // N3: the re-lay closes its own window now - stale marks clear here, not when the
      // starved crews get round to them.
      for (let k = a; k <= bk; k += 1) if (line.broken[k] && intactAt(line, line.x0 + k)) clearBroken(line, k);
      // ...and the bore sleeved through the building over this new bed (N37), the same as the
      // riser-fed path: a building that grew on an in-line core would otherwise have its steel
      // across the lane rows the splice just laid.
      sleeveOverlap();
      refreshLanes(line);
      if (wave()) flushStamps();   // (item 15: the splice wired and its cargo carried across now)
      return core;
    }
    // N104: a road bored through a mountain carries the bundle with it - every line crossing [x0, x1]
    // is taken up and laid again on rowAt(x) (under the road's bed), easing back to its own run over
    // RAMP columns either side - the splice above, along a given line instead of the ground's.
    function relayAlong(x0, x1, rowAt) {
      let moved = 0;
      const X0 = Math.round(x0), X1 = Math.round(x1);
      for (const line of lines) {
        if (X1 < line.x0 || X0 > line.x1) continue;
        // (the ease is long enough that the line never climbs more than its grade allows on the way
        // in or out - a short ease stepped it storeys a column, and the lanes could not pass)
        const at = (x) => line.ys[Math.max(0, Math.min(line.ys.length - 1, x - line.x0))];
        const ramp = Math.max(RAMP, Math.ceil(Math.max(Math.abs(rowAt(X0) - at(X0)), Math.abs(rowAt(X1) - at(X1))) / 1.4));
        const a = Math.max(0, X0 - ramp - line.x0), bk = Math.min(line.ys.length - 1, X1 + ramp - line.x0);
        if (bk - a < 2) continue;
        const rsnap = snapRisers(line);
        const ease = (t) => t * t * (3 - 2 * t);
        for (let k = a; k <= bk; k += 1) {
          const x = line.x0 + k, old = line.ys[k];
          // (full depth inside the span, eased in over the ramp at either end - and never moved at a
          // core's connectors: a town's beds by the portal keep the line where it plugs in)
          const into = Math.min(x - X0 + ramp, X1 + ramp - x);
          let near = Infinity;
          for (const c of line.cores) near = Math.min(near, Math.abs(x - c.x));
          // (the cores' keep-out is short - the long ease is for climbing in and out of the span; used
          // round a town's beds by the portal it left the line where it was for hundreds of columns
          // into the tunnel, across the road)
          const t = ease(Math.max(0, Math.min(1, into / ramp))) * ease(Math.max(0, Math.min(1, (near - SPAN - Li(2)) / (RAMP * 2))));
          const target = rowAt(Math.max(X0, Math.min(X1, x)));
          const ny = Math.round(old + (target - old) * t);
          if (ny === old) continue;
          for (let r = -1; r <= BORE; r += 1) {
            takeUp(line, x, old + r);
            if (r >= 0 && r < BORE) PW.setLayer(world, 'pipe', x, old + r, 0);
          }
          line.ys[k] = ny;
          moved += 1;
        }
        if (!moved) continue;
        for (let k = a; k <= bk; k += 1) layColumn(line, line.x0 + k);
        layWells(line, Math.max(1, a - FIT_RELAY), Math.min(line.ys.length - 1, bk + FIT_RELAY));
        relayMovedRisers(line, rsnap);
        enforceGrade(line, a, bk);
        for (let k = a; k <= bk; k += 1) if (line.broken[k] && intactAt(line, line.x0 + k)) clearBroken(line, k);
      }
      if (moved && wave()) flushStamps();   // (item 15: the new run wired and its cargo carried across now)
      return moved;
    }
    const FIT_RELAY = Li(5);
    // Is the line carrying from (x) to the core? (no break between them)
    function flowing(line, x) {
      const a = Math.min(x, line.coreX), b = Math.max(x, line.coreX);
      for (let c = Math.max(line.x0, a); c <= Math.min(line.x1, b); c += 1) if (line.broken[c - line.x0]) return false;
      return true;
    }
    // One bundle a side: the resource argument names the lane, the line is the same.
    function lineFor(side) { return lines.find((l) => l.side === side) || null; }
    // Connect a mining operation opened during play: grow the bundle to it, riser up to its hopper.
    function attach(op) {
      const line = op.riser ? lineNear(op.side, op.riser.x) : null;   // (N75: the nearest, as seeds do)
      if (!line || !op.riser) return false;
      const x = op.riser.x;
      const grow = [];
      if (x - 1 < line.x0) grow.push(-1);
      if (x + 1 > line.x1) grow.push(1);
      if (grow.length) {
        const x0 = Math.min(line.x0, x - 1), x1 = Math.max(line.x1, x + 1), fresh = contour(x0, x1, DEPTH);
        snapToCores(fresh, x0, line.cores);
        extendTo(line, x0, x1, (c) => fresh[c - x0]);
      }
      line.risers.push(layRiser(line, { x, y: op.riser.y, flow: 'out', kind: op.kind || 'mining', resource: op.resource || 'hm', op: op.id, building: op.building || 0, drop: op.drop }));
      for (const side of grow) capEnd(line, side);
      refreshLanes(line);   // N162: its resource's lane opens to where it is taken
      return true;
    }
    // attachIntake(building) -> its riser, or null: a capital bunker's STORES INTAKE laid at run time, as worldgen's build() lays a
    // settlement bunker's - a riser from its side's line up into the pit floor beside the orb (orb.x - Li(26), ground + pit depth - 1),
    // `main`: the intake's weight, every lane delivering there, and the side's capital its ore's home (shareOf). The bunkers placed
    // in a match had none (attach lays OUT risers only), and their roots' ore was taken at the root's own end - the user's 12-20
    // report; WGM calls this from the bunker's placing and re-found. One a building: asked again, the one it has.
    function attachIntake(building) {
      const b = building && typeof building === 'object' ? building : (world.buildings || [])[building - 1];
      const orb = b && b.body && (b.cores || []).find((c) => c.orb);
      if (!orb || !b.pit) return null;
      const line = lineNear(b.faction || b.side, orb.x);
      if (!line) return null;
      const had = line.risers.find((r) => r.building === b.id && r.flow === 'in' && r.main);
      if (had) return had;
      const rx = orb.x - Li(26), ry = b.ground + b.pit.depth - 1;
      // (the trunk already through the bunker's bed - the orb threaded at its pit's floor, WGM's bf8ec12 - no more than INTAKE_RISE
      // under the pit's floor: the line's own core there IS the intake, no riser. Laid, the riser went DOWN its two rows and laid
      // its lanes as a diagonal staircase off the trunk - a second pipe dropping away from the main one under the capital's core,
      // the user's report 1, 12-20)
      // (not on the line yet - a bunker placed with its side's line already laid: the orb threaded here, at its bed under the pit's
      // floor, as pw-capital-growth's orbBedRow and pw-cores' threadY thread it)
      let core = line.cores.find((c) => c.building === b.id);
      const trunkY = line.ys[Math.max(0, Math.min(line.ys.length - 1, rx - line.x0))];
      if (rx >= line.x0 && rx <= line.x1 && trunkY - ry <= INTAKE_RISE) {
        if (!core) core = connectCore(orb.x, Math.max(Math.round(orb.y + Math.max(3, Math.round(orb.radius || Li(10))) + Li(4)), b.ground + b.pit.depth + Li(6)), b.faction || b.side, TAPS.core, b.id);
        if (core) {
          // (the STORES' intake takes every kind - as its riser did, HM too: the bunker's own core threaded with its building's taps
          // (TAPS.population: no HM) took none, and the capital's stores filled the slower - pw-work-gate s3, its crews waiting on HM
          // 127 s after the calm against 95. Its own taps: TAPS' objects are shared by every core of a kind)
          if (!core.intake) { core.intake = true; core.taps = { ...core.taps, ...TAPS.core }; line.rewireQ = true; stats.intakeCores = (stats.intakeCores || 0) + 1; refreshLanes(line); }
          return core;
        }
      }
      const grow = [];
      if (rx - SPAN < line.x0) grow.push(-1);
      if (rx + SPAN > line.x1) grow.push(1);
      if (grow.length) {
        const x0 = Math.min(line.x0, rx - SPAN), x1 = Math.max(line.x1, rx + SPAN), fresh = contour(x0, x1, DEPTH);
        snapToCores(fresh, x0, line.cores);
        extendTo(line, x0, x1, (c) => fresh[c - x0]);
      }
      addSpan({ x0: rx - HALF, x1: rx + HALF, y0: ry - Li(2), y1: ry + Li(12), building: b.id });
      const r = layRiser(line, { x: rx, y: ry, kind: 'core', flow: 'in', building: b.id, main: true });
      line.risers.push(r);
      for (const side of grow) capEnd(line, side);
      refreshLanes(line);
      return r;
    }
    // One conduit (the user's, 12-11: roots and pipes FUNCTION as one whole): a tendril branches off its
    // side's trunk at a TEE - the same fitting every branch of the pipes has (a riser off the trunk's lane of
    // its kind, joined as a junction like a pump's or a hopper's), never a link of its own at a core. The
    // tendril's first step is laid at the returned cell, under the riser's mouth; its cargo goes into the
    // trunk the way a pump's water does. { cell, riser } or null (no line near).
    function tee(side, x, resource = 'hm', building = 0, drop = Li(10)) {
      const line = lineNear(side, x);
      if (!line) return null;
      const cx = Math.max(line.x0 + Li(8), Math.min(line.x1 - Li(8), x));
      const y = line.ys[cx - line.x0] + BORE + drop, id = `tee-${building}-${resource}-${cx}`;
      // (one tee a building and kind at a place: asked again - a tendril sprouting anew - the same one)
      let r = line.risers.find((q) => q.kind === 'tee' && q.op === id);
      if (!r && !teeRoom(line, teeColumn(line, cx, { kind: 'tee', resource, building }), resource, drop)) return null;
      if (!r) {
        if (!attach({ side, riser: { x: cx, y }, id, kind: 'tee', resource, building, drop })) return null;
        r = line.risers[line.risers.length - 1];
      }
      // (its mouth is opened by layRiser - openMouth - through the cap and casing; the tendril's first
      // step is laid under it, bore to bore, the conduit one continuous thing)
      if (r.mouth === undefined) return null;
      return { cell: r.mouth + W, riser: r, line, mouth: r.mouth };
    }
    // A TEE-NODE (WIDTH BY FLOW, PS's 2d; the contract agreed 12-15): when an ore body has no sprouting node
    // in its sense but its side's trunk is in reach, PS's nearestNode asks for one here. It is a routing node
    // and nothing more - a junction record with ONE small core (group 1) in its tee's hardware band, laid as
    // the line's own work in the T-piece's footprint, its root port the cell under the tee's mouth, where
    // the tendril starts. No share group, no intake (PS (a)); no city's, so the win never counts it, no
    // advance or siege target (pw-game, PS (c)). Asked again near a node it has: that node. null: no line
    // near, or no room under a tee there (teeRoom).
    const NODE_NEAR = Li(60), NODE_DROP = Li(24);
    function teeNode(side, x) {
      const line = lineNear(side, x);
      if (!line) return null;
      for (const b of world.buildings || []) {
        if (b && b.junction && !b.ruined && b.side === side && b.onLine === line.owner && Math.abs(b.nodeX - x) <= NODE_NEAR) return b;
      }
      const id = world.buildings.length + 1;
      const rec = { id, type: 'junction', junction: true, side, faction: side, level: 1, cores: [], canvas: null, plate: false, onLine: line.owner, nodeX: x };
      world.buildings[id - 1] = rec;
      const t = tee(side, x, 'hm', id, NODE_DROP);
      if (!t || !rec.cores.length) {
        // (no tee there: the record taken back, its id left as no building - as an erased lot's is)
        world.buildings[id - 1] = undefined;
        if (world.buildings.length === id) world.buildings.length = id - 1;
        return null;
      }
      const r = t.riser, mx = t.mouth % W, my = (t.mouth / W) | 0;
      rec.rootPort = { x: mx, y: my };
      rec.ground = line.ys[Math.max(0, Math.min(line.ys.length - 1, r.x - line.x0))];
      rec.body = { left: r.x - 8, right: r.x + 8, top: Math.min(r.tTop, r.y0), bottom: r.y1 + 1 };
      stats.teeNodes = (stats.teeNodes || 0) + 1;
      return rec;
    }
    // A tee-node LIVES while its trunk still reaches a live node of its side - an unbroken stretch of the line
    // from its tee to a living city building's core or in-riser on it (PS's ask, 12-15: the user's rule, a
    // conduit joined to no live core of its side dies back; a junction's core is never that core by itself,
    // or a root network cut off from every city would live on through its tee). Cut off, it is b.cutOff -
    // no node by the live-core rule - and after 30-60 s it decays as a cut-off core does: ruined, its core
    // cells loose stone. The trunk mended, teeNode asked again lays a new one.
    function trunkReaches(line, x) {
      const live = new Set();
      const ok = (id) => { const b = id ? (world.buildings || [])[id - 1] : null; return !!b && !b.junction && !b.ruined && (!PW.game || !PW.game.livingCore || PW.game.livingCore(b, world)); };
      for (const c of line.cores) if (ok(c.building)) live.add(c.x - line.x0);
      for (const r of line.risers) if (r && r.flow === 'in' && ok(r.building)) live.add(r.x - line.x0);
      if (!live.size) return false;
      const k0 = Math.max(0, Math.min(line.ys.length - 1, x - line.x0));
      for (const dir of [-1, 1]) {
        for (let k = k0; k >= 0 && k < line.ys.length; k += dir) {
          if (line.broken[k]) break;
          if (live.has(k)) return true;
        }
      }
      return false;
    }
    function nodesStep() {
      for (const b of world.buildings || []) {
        if (!b || !b.junction || b.ruined) continue;
        const line = lines.find((l) => l.owner === b.onLine);
        const reach = !!line && trunkReaches(line, Math.round((b.body.left + b.body.right) / 2));
        if (reach) { b.cutOff = false; b.cutSince = undefined; continue; }
        b.cutOff = true;
        if (b.cutSince === undefined) b.cutSince = tick;
        if (tick - b.cutSince < (30 + (PW.hash2(b.id, 0x7ee) % 31)) * 60) continue;
        // (ruined as a cut-off building is, its cores already out - no vault for pw-cores to open: coresOpen)
        b.ruined = true; b.decayed = true; b.coresOpen = 1;
        for (const c of b.cores) {
          const r0 = (c.half || 2) + 1;
          for (let y = Math.round(c.y) - r0; y <= Math.round(c.y) + r0; y += 1) for (let x = c.x - r0; x <= c.x + r0; x += 1) {
            if ((mat[y * W + x] & ID_MASK) === M.CORE) PW.set(world, x, y, M.LOOSE_STONE, { quiet: true });
          }
          c.dead = true;
        }
        stats.teeNodesDecayed = (stats.teeNodesDecayed || 0) + 1;
      }
    }
    // (room under a tee for its tendril to grow: no other line or run in the ground under its mouth, and no
    // building in the first rows - s7's neutral towns sit over the left and right trunks: their tees' tendrils,
    // boxed between their own trunk and the other side's, grew a few hundred cells into dead ends and never
    // reached ore, where the start under the core, below the other trunk, always did. No room: no tee - the
    // tendril starts under its core as before)
    function teeRoom(line, xt, resource, drop) {
      const cx = xt - HALF + LANES[LANE_OF[resource]].row;
      const y0 = line.ys[Math.max(0, Math.min(line.ys.length - 1, xt - line.x0))] + BORE + drop + 1;
      for (let y = y0; y < Math.min(H - 3, y0 + Li(60)); y += 1) {
        for (let x = cx - 2; x <= cx + 2; x += 1) {
          const o = PW.getOwner(world, x, y);
          if (!o || o === line.owner) continue;
          if (o >= 60000 && !(PW.conduit && PW.conduit.isRunOwner(o) && y > y0 + Li(4))) return false;
          if (o < 60000 && y < y0 + Li(12)) return false;
        }
      }
      return true;
    }
    // N136: a farm's well - the same pipe stood on end, down from the side's line to an underground
    // lake's roof, a pump riser: water comes up it at the lake pump's rate (metered: no cell moves).
    function attachWell(side, x, y, building) {
      return attach({ side, riser: { x, y }, id: `well-${building}`, kind: 'pump', resource: 'water', building });
    }

    // ---- Cargo ------------------------------------------------------------------------------------------
    // A packet is one unit of cargo in its lane. It enters at its source core's connector (or down
    // the few risers), runs along the lane, passes through the beds of the cores between, and is
    // counted in at the core it is bound for.
    const laneOf = (line, x, lane) => (x - line.x0) * 3 + lane;
    const rowOf = (line, x, lane) => line.ys[Math.max(0, Math.min(line.ys.length - 1, x - line.x0))] + LANES[lane].row;
    const free = (line, x, lane) => x >= line.x0 && x <= line.x1 && !line.broken[x - line.x0] && !line.occ[laneOf(line, x, lane)];
    const heading = (p) => Math.sign(p.dstX - p.x) || 1;
    // The port columns either side of a core's bed.
    const ports = (core) => [core.x - HOP, core.x + HOP];

    // ---- Item 15: the lanes as wires (PW.PIPE_WAVE) ------------------------------------------------------
    // The user's conductivity rule (2026-12-10): cargo is conducted cell by cell along the lanes - a
    // stream down a one-cell lane, by PS's substrate (PW.conduct) - instead of carried as packets.
    // What a lane cell IS says what it conducts: its LANE field (PW.laneAt, 1 hm / 2 sm / 3 water),
    // stamped here over every open, unbroken lane cell of a run and of its fittings. What the cells
    // cannot say is listed: the junctions - a core's bed (in one port, out the other) and a riser's
    // shaft (the anchor end down its lane column to the trunk's lane) - and the ends: an in-tap
    // core's ports and an in-riser's mouth take cargo in (sinks), a source injects at its port.
    // Off (the default until the flip), nothing here runs and the packets carry as ever.
    const KIND = LANES.map((l) => l.resource);
    const wave = () => !!(PW.PIPE_WAVE && PW.conduct && PW.setLane);
    const cellIx = (x, y) => y * W + x;
    // (a lane cell's own field - set over open, unbroken lane, cleared everywhere else it was)
    let laneChanged = false, laneCells = [];   // (a stamp that changed no cell leaves the fields be - item 22: a refill on
                               // every growth re-lay kept the substrate's fills from ever finishing)
    function laneCell(x, y, v) {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return;
      const was = PW.laneAt(world, x, y);
      if (!v) { if (was) { PW.setLane(world, x, y, 0); laneChanged = true; laneCells.push(y * W + x); } return; }
      if (was !== v && (PW.getFlags(world, x, y) & FLAG.HOLLOW)) { PW.setLane(world, x, y, v); laneChanged = true; laneCells.push(y * W + x); }
    }
    // (a SHUT lane - past the last of its sources and takers - still conducts, as it was always open
    // bore to the packets: no taker lies beyond it, so nothing is drawn in, and cargo caught in a span
    // that closes finds its way to the takers left instead of spilling - PS's 10-min s7 count)
    // (the run's own lane cells - every column at ys + the lane's row, a one-row grade step
    // included (its cells meet corner to corner); only a cell a fitting lays is left to the fitting)
    function stampLanes(line, k0 = 0, k1 = line.ys.length - 1) {
      k0 = Math.max(0, k0); k1 = Math.min(line.ys.length - 1, k1);
      if (k1 < k0) return;
      const fitted = (x, y) => [...(line.wells || []), ...(line.joints || [])].some((w) => w.cells && x >= w.xa && x <= w.xb && w.cells.has(y * W + x));
      // (each column's marked lane cells are kept: a column laid again elsewhere - a re-route, a splice -
      // or built over leaves cells it no longer lays; their marks are taken off, so what they held is
      // handed on or spilled, never an island waiting for ever - PS's s7 trace: 6036 HM held so)
      // (behind PW.CONDUIT, as the rest of the batch: off, the stamp is item 22's to the cell - PS's det hash
      // found the off path changed from minute 3 and ~4.5k more cargo held on the wires)
      const track = !!PW.CONDUIT;
      const marked = line.marked || (line.marked = new Map()), now = new Map();
      const mark = (x, y, v) => { laneCell(x, y, v); if (track && v && PW.laneAt(world, x, y) === v) { let m = now.get(x); if (!m) now.set(x, (m = new Set())); m.add(y * W + x); } };
      let y0 = Infinity, y1 = -Infinity;
      for (let k = k0; k <= k1; k += 1) {
        const x = line.x0 + k, y = line.ys[k];
        y0 = Math.min(y0, y); y1 = Math.max(y1, y + BORE);
        const dead = line.broken[k] || throughAt(line, x);
        for (let lane = 0; lane < LANES.length; lane += 1) {
          const ly = y + LANES[lane].row;
          if (fitted(x, ly)) continue;
          mark(x, ly, dead ? 0 : lane + 1);
        }
      }
      for (const w of [...(line.wells || []), ...(line.joints || [])]) {
        if (!w.cells || w.xb < line.x0 + k0 || w.xa > line.x0 + k1) continue;
        for (const [key, v] of w.cells) {
          const idx = (v >> 2) - 1;
          if (idx < 0 || idx >= BORE || !isLane(idx)) continue;
          const x = key % W, y = (key - x) / W, k = x - line.x0;
          if (k < k0 || k > k1) continue;
          const lane = LANE_AT[idx];
          mark(x, y, line.broken[k] ? 0 : lane + 1);
          y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        }
      }
      if (track) for (let k = k0; k <= k1; k += 1) {
        const x = line.x0 + k, keep = now.get(x), old = marked.get(x);
        if (old) for (const i of old) if (!keep || !keep.has(i)) { const cy = (i / W) | 0; if (PW.laneAt(world, x, cy)) { PW.setLane(world, x, cy, 0); laneChanged = true; laneCells.push(i); } }
        if (keep) marked.set(x, keep); else marked.delete(x);
      }
      if (laneChanged) { if (track) PW.conduct.dirty(world, KIND, laneCells.slice()); else PW.conduct.dirty(world, KIND); }   // (the lane kinds only - round the cells changed under the conduit)
      laneChanged = false; laneCells = [];
    }
    // (a line's re-stamp waits for the step: every re-lay, cut and heal of a tick in one pass)
    function queueStamp(line, k0, k1) {
      if (!wave()) return;
      const q = line.stampQ;
      line.stampQ = q ? [Math.min(q[0], k0), Math.max(q[1], k1)] : [k0, k1];
    }
    // A riser's path for one lane: its lane column from the anchor's end to the run, then the run's
    // own lane cell at that column (the shaft's cells are the riser's occupancy today, in order).
    function riserPath(line, r, lane) {
      const cx = r.x - HALF + LANES[lane].row;
      const yr = line.ys[Math.max(0, Math.min(line.ys.length - 1, cx - line.x0))];
      const out = [];
      if (r.anchorY < yr) for (let y = r.y0; y <= yr - 2; y += 1) out.push(cellIx(cx, y));
      else for (let y = r.y1; y >= yr + BORE + 1; y -= 1) out.push(cellIx(cx, y));
      out.push(cellIx(cx, yr + LANES[lane].row));
      return out;
    }
    const riserLanes = (r) => LANES.map((l, i) => i).filter((i) => r.flow === 'in' || !r.resource || LANES[i].resource === r.resource);
    // A core's port cell for a lane, either side of its bed.
    const portCells = (line, core, lane) => ports(core).map((px) => cellIx(px, rowOf(line, px, lane)));
    // Cargo counted in where it arrives - the side's stock, as the packets' deliver().
    const takerAt = new Map(), lineOf = new Map();   // (a taking cell -> its taker's name, for the per-taker count - item 22)
    function arrive(w, side, kind, i, amount = 1) {
      stats.delivered[kind] = (stats.delivered[kind] || 0) + amount;
      { const pc = plantAt.get(i); if (pc && pc.store && (kind === 'hm' || kind === 'water')) { pc.store[kind] += amount; return; } }
      const who = takerAt.get(i);
      if (who) {
        const t = stats.byTaker || (stats.byTaker = {}); t[who] = (t[who] || 0) + amount;
        const line = lineOf.get(who.slice(0, who.indexOf(':')));
        if (line) { const fl = line.flowIn || (line.flowIn = { hm: 0, sm: 0, water: 0, energy: 0 }); fl[kind] = (fl[kind] || 0) + amount; }
      }
      const stock = world.stock || (world.stock = {});
      const own = stock[side] || (stock[side] = { sm: 0, hm: 0, water: 0 });
      // (a BALANCE SETTING, the user's choice 12-11, not physics: under the share rule each unit of SM a
      // building takes counts as PW.SHARE.smValue in its side's purse - it makes good the SM the farms
      // lose while the line shares it out; the cargo itself is one unit, as ever)
      own[kind] = (own[kind] || 0) + amount * (kind === 'sm' ? PW.SHARE.smValue : 1);
    }
    // ---- Item 22: every taker takes its share, the rest passes on (the user's rule b, 12-10) ----------
    // A line's takers of one kind are one POOL; each taker (a core's two ports, an intake's mouth) one
    // GROUP with a SHARE. A group with its share stops taking and the cargo runs on to the next; when
    // every group of the pool has its share the round starts again (PS's rounds - the line's end gets
    // its share as surely as its head). A cut stalls the round: the groups past it never fill, the
    // sources back up, and what they could not put in is lost - a cut costs the side its income.
    // The shares are in proportion to the takers' weights; a round is about EVERY seconds of the
    // line's supply. Every number here is the user's to tune.
    PW.SHARE = PW.SHARE || {
      every: 20,                                               // (s: a stalled round restarts after this)
      weight: { storey: 0.5, population: 1, military: 1.5, farm: 1, intake: 2, plant: 1, other: 1 },
      minRound: { hm: 240, sm: 8, water: 8, energy: 8 },                  // (the smallest round a pool takes, in cargo - a root's ore
                                                               // comes 4-12 to a unit, a lane's one)
      ahead: 1,                                                // (a round is this many rounds' time of the supply - over 1
                                                               // the takers short of a cut soak it all up and the cut costs nothing)
      smValue: 1.14,                                           // (BALANCE: a delivered SM unit's worth in the purse - the user's, 12-11)
      farm: 1,                                                 // (a farm's SM under the share rule - the user's rebalance, 12-11)
      measure: false,                                          // (re-size the rounds from the inflow measured - off: a cut
                                                               // shrinks what comes in, and the rounds with it)
      backlog: 20,                                             // (units a core may hold back to feed in)
    };
    function weightOf(id, type) {
      const W8 = PW.SHARE.weight, b = id ? (world.buildings || [])[id - 1] : null;
      const t = (b && b.type) || type;
      // (its storeys counted to STOREY_TOP at most - the tallest tower the shares were measured on, 12-20: WGM's level-up size steps
      // build a level-7 tower 22 storeys, and its weight 11 against the capital's intake 2 took the capitals' ore away from the logged
      // rule - PS's review of wgm-sizes, 12-21)
      if (t === 'population') return W8.population + W8.storey * (Math.min(STOREY_TOP, (b && b.canvas && b.canvas.meta && b.canvas.meta.storeys) || 2) - 2);
      return W8[t] ?? W8.other;
    }
    // (the line's supply of a kind, cells a second as the sources feed it: a farm's SM, a pump's water,
    // a hopper's ore - and what the roots hand in at the line's cores)
    function supplyOf(line, res) {
      const lane = LANES[LANE_OF[res]];
      let s = 0;
      for (const c of line.cores) if (c.taps[res] === 'out' && lane.every) s += 1 / lane.every;
      for (const r of line.risers) if (r.flow === 'out' && r.resource === res) s += r.kind === 'pump' ? 1 / LANES[LANE_OF.water].every : 15;   // (a hopper feeds a unit every 4 ticks)
      if (res === 'hm' && PW.roots && PW.roots.rate) s += PW.roots.rate(world, line.side) || 0;
      if (res === 'energy') for (const c of line.cores) if (c.store) s += plantRate(c);
      return s;
    }
    // (a pool's round: twice what came in over the last round's time, or the sources' nominal rate till
    // that is known - the near takers can take the whole supply even while the far ones, minutes
    // down a long line, are still waiting for theirs; a measured round follows the roots' ore too)
    function roundOf(line, res) {
      const r = line.round && line.round[res];
      return Math.max(PW.SHARE.minRound[res], r || supplyOf(line, res) * PW.SHARE.every * PW.SHARE.ahead);
    }
    // (each round's time, the measured inflow re-sizes a line's rounds - re-wired when one moved by a
    // fifth or more)
    function measureRounds() {
      const T = Math.round(PW.SHARE.every * 60);
      if (!PW.SHARE.measure || tick % T) return;
      for (const line of lines) {
        const fl = line.flowIn || { hm: 0, sm: 0, water: 0 };
        const r = line.round || (line.round = {});
        let moved = false;
        for (const res of KIND) {
          const want = Math.max(PW.SHARE.minRound[res], Math.round(fl[res] * PW.SHARE.ahead), Math.round(supplyOf(line, res) * PW.SHARE.every));
          const was = r[res] || roundOf(line, res);
          if (Math.abs(want - was) > was * 0.2) { r[res] = want; moved = true; }
        }
        line.flowIn = { hm: 0, sm: 0, water: 0 };
        if (moved) line.rewireQ = true;
      }
    }
    // (the ore's home: the side's standing CAPITAL - its starting capital city (c.start; every population city is a 'capital'
    // kind), its main and its rings' buildings, those of them on the line (the city's seed core is on none) - takes all the HM that comes to it - the decision of 12-20
    // under the standing go, the user's report: ore passes its own main's port, the main takes its share there, the rest rides
    // the line on to the capital. Its group never fills, so it never holds a round up: the pool starts again on its time)
    function capitalBuildings(side) {
      const eng = world.capitalGrowth, out = new Set();
      for (const c of (eng && eng.cities) || []) {
        if (c.kind !== 'capital' || !c.start || c.faction !== side || c.fallen) continue;
        for (const lot of [c.main, ...((c.rings && c.rings.left) || []), ...((c.rings && c.rings.right) || [])]) if (lot && lot.placed && lot.owner) out.add(lot.owner);
      }
      return out;
    }
    function shareOf(line, res, name, w, cells, building = 0) {
      for (const i of cells || []) takerAt.set(i, `${line.owner}:${name}:${res}`);
      lineOf.set(String(line.owner), line);
      if (!line.shareW) line.shareW = {};
      const sum = line.shareW[res] || 1;
      const round = roundOf(line, res);
      const home = PW.CAPITAL_HOME === true && res === 'hm' && building && capitalBuildings(line.side).has(building);
      return { group: `${line.owner}:${name}`, pool: `${line.owner}`, share: home ? Infinity : Math.max(1, Math.round(round * w / sum)), every: PW.SHARE.every };
    }
    // (the pool's total weight, per kind, read before the takers are registered)
    function sumWeights(line) {
      // (a group counted once - a building with several cores on the line is one taker, one share)
      const sum = { hm: 0, sm: 0, water: 0, energy: 0 }, seen = new Set();
      const add = (res, name, w) => { if (seen.has(res + name)) return; seen.add(res + name); sum[res] += w; };
      const kinds = energyOn() ? [...KIND, 'energy'] : KIND;
      for (const core of line.cores) if (throughAt(line, core.x)) for (const res of kinds) if (core.taps[res] === 'in') add(res, `c${core.building || core.x}`, core.intake ? PW.SHARE.weight.intake : weightOf(core.building, core.type));
      for (const r of line.risers) if (r.flow === 'in') for (const res of kinds) add(res, `r${r.building || r.x}`, r.main ? PW.SHARE.weight.intake : weightOf(r.building, 'military'));
      line.shareW = sum;
    }
    // A line's junctions and taking ends, laid afresh (keyed by its owner: one drop clears the old set).
    // (the kinds a lane conducts: its own, and on the HM lane ENERGY too)
    const laneKinds = (lane) => (lane === LANE_OF.hm && energyOn() ? [KIND[lane], 'energy'] : [KIND[lane]]);
    // (a plant's taking cells - what arrives there is its store's, not the purse's)
    const plantAt = new Map();
    function rewire(line) {
      if (!wave()) return;
      for (const [i, c] of plantAt) if (line.cores.includes(c)) plantAt.delete(i);
      const C = PW.conduct, key = line.owner;
      // (the old junctions' cargo is re-homed if its cell is gone from the new set - a riser laid
      // again, a bed moved by a splice)
      for (const [i, lane] of line.juncCells || []) orphans.push(i, lane);
      const keep = line.juncCells = [];
      C.drop(world, key);
      sumWeights(line);
      // (a plant's own ports are never an ENERGY taker's - a core whose bed overlaps it shares its port cells, and what it fed out
      // sat there taken by neither, its port blocked)
      const plantPorts = new Set();
      if (energyOn()) for (const core of line.cores) if (core.store && throughAt(line, core.x)) for (const i of portCells(line, core, LANE_OF.hm)) plantPorts.add(i);
      for (const core of line.cores) {
        if (!throughAt(line, core.x)) continue;
        for (let lane = 0; lane < LANES.length; lane += 1) {
          const res = KIND[lane], cells = portCells(line, core, lane);
          C.junction(world, cells, laneKinds(lane), key);
          for (const i of cells) keep.push([i, lane]);
          for (const kr of laneKinds(lane)) if (core.taps[kr] === 'in') for (const i of cells) { if (core.store) plantAt.set(i, core); if (kr === 'energy' && plantPorts.has(i)) continue; C.sink(world, i, kr, arrive, key, shareOf(line, kr, `c${core.building || core.x}`, core.intake ? PW.SHARE.weight.intake : weightOf(core.building, core.type), cells, core.building)); }
        }
      }
      // (cores whose beds overlap - a building with several cores, or neighbours close together - are
      // one node: each one's right port linked to the next one's left. Their bed hops overlapped and
      // never met, and a full core of them could not pass the cargo on - PS's find, seed 7's #4)
      const thru = line.cores.filter((c) => throughAt(line, c.x)).sort((a, b) => a.x - b.x);
      for (let j = 0; j + 1 < thru.length; j += 1) {
        if (thru[j + 1].x - thru[j].x > 2 * HOP) continue;
        for (let lane = 0; lane < LANES.length; lane += 1) {
          const pair = [portCells(line, thru[j], lane)[1], portCells(line, thru[j + 1], lane)[0]];
          C.junction(world, pair, laneKinds(lane), key);
          for (const i of pair) keep.push([i, lane]);
        }
      }
      for (const r of line.risers) {
        for (const lane of riserLanes(r)) {
          const path = riserPath(line, r, lane);
          C.junction(world, path, laneKinds(lane), key);
          for (const i of path) keep.push([i, lane]);
          if (r.flow === 'in') for (const kr of laneKinds(lane)) C.sink(world, path[0], kr, arrive, key, shareOf(line, kr, `r${r.building || r.x}`, r.main ? PW.SHARE.weight.intake : weightOf(r.building, 'military'), [path[0]], r.building));
        }
      }
    }
    // A source's cargo into the wire: a core at the port nearer its nearest taker if that one is
    // full, the other; a riser at its mouth. False when the wire is full there (the source holds
    // its feed back and tries again, as a packet waits for a free lane).
    function injectAt(line, resource, source) {
      const lane = LANE_OF[resource], C = PW.conduct;
      if (source.riser) return C.inject(world, riserPath(line, source.riser, lane)[0], resource, line.side);
      for (const i of portCells(line, source.core, lane)) if (C.inject(world, i, resource, line.side)) return true;
      return false;
    }
    // For PS's roots: where a building's root joins its line for `resource` - the capital's main core
    // is the stores intake riser (its mouth takes every lane: a sink, so the root's cargo is counted
    // in there); any other building, the port of its core on the line. -1 with no line threaded yet.
    // (`building` is the building's id - risers and cores keep the id; a record is taken too)
    // ---- THE TAP (the user's 12-12 item 1): the root meets its core, visibly -------------------
    // A 1-lane hm channel OWNED BY THE BUILDING, from a port cell P just under the works down
    // at the root's old origin, up the core's column, THROUGH THE CORE BED'S SOCKET ROW (in one
    // side, out the other - the bed's white port points finally mean something), and on to the
    // in-riser's lane. PS's half (pw-roots) anchors the root's bore at the cell under P and
    // drops the invisible 37-75 cell junction hop - the ore then travels home by plain
    // conduction, seen the whole way. Behind PW.TAP (default on; TAP:0 lays nothing and the
    // old junction stays). A building with no clean route gets NO rootPort - the fallback.
    const taps = new Map();   // building id -> { cells: [i...], soil: [i...], port: {x,y} }
    const tapWhy = new Map();   // (diagnostics: why a building has no tap)
    function clearTap(id) {
      const t = taps.get(id);
      if (!t) return;
      for (const i of t.cells) laneCell(i % W, (i / W) | 0, 0);
      if (t.key && PW.conduct && PW.conduct.drop) PW.conduct.drop(world, t.key);
      const b = (world.buildings || [])[id - 1];
      if (b && b.rootPort) delete b.rootPort;
      taps.delete(id);
    }
    // (pw-roots' ROOM and its growable ground, asked before the tap is laid: `route` is taken as
    // laid already, with the side jackets its natural cells get)
    const FOOT_ROOM = 300;
    function footRoom(x0, y0, route) {
      const laid = new Set();
      for (const [x, y] of route) { laid.add(y * W + x); laid.add(y * W + x - 1); laid.add(y * W + x + 1); }
      const ok = (x, y) => {
        if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) return false;
        const i = y * W + x, id = mat[i] & ID_MASK;
        if (laid.has(i) || !PW.mat.terrain[id] || PW.getOwner(world, x, y)) return false;
        if (id === M.BEDROCK || id === M.ORE || id === M.ROOT || id === M.PIPE || id === M.LINING || id === M.ROADBED || id === M.ASPHALT || id === M.WATER) return false;
        return !(PW.getFlags(world, x, y) & (FLAG.TUNNEL | FLAG.HOLLOW));
      };
      if (!ok(x0, y0)) return false;
      const start = y0 * W + x0, seen = new Set([start]), queue = [start];
      for (let q = 0; q < queue.length && queue.length < FOOT_ROOM; q += 1) {
        const cx = queue[q] % W, cy = (queue[q] / W) | 0;
        for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
          const j = (cy + dy) * W + cx + dx;
          if ((dx || dy) && !seen.has(j) && ok(cx + dx, cy + dy)) { seen.add(j); queue.push(j); }
        }
      }
      return queue.length >= FOOT_ROOM;
    }
    function layTapFor(line, b, join) {
      const r = { x: join % W, y: (join / W) | 0 };   // (the join: the building's own hm port cell - portOf)
      // The core NEAREST THE PORT: a spread-core building registers several cores on the
      // line and portOf answers beside one of them - a tap built at another core ran 30-40
      // columns sideways and crossed the neighbours' buried cells (s7 #15: core 12757, port
      // 12716). The CAPITAL BUNKER's core is the ORB (no vault): its pit floor is the
      // crossing row and its radius the half.
      const cands = (b.cores || []).filter((c) => c.vault || c.orb);
      if (!cands.length) { tapWhy.set(b.id, 'no vaulted or orb core'); return false; }
      const core = cands.sort((a, q) => Math.abs(a.x - r.x) - Math.abs(q.x - r.x))[0];
      let half, bedRow;
      if (core.vault) {
        const v = core.vault;
        half = Math.max(2, Math.round((v.x1 - v.x0) / 2));
        bedRow = v.bottom - Math.max(2, half - 1);               // (the socket row: the bed's connectors)
      } else {
        half = Math.max(3, Math.round(core.radius || Li(10)));
        // (under the orb - and under its pit's floor: inside the pit the trunk climbed into its open space, the bunker drawn over it, the
        // main pipe broken under the capital's core on screen - the user's report 1, 12-20. WGM's orbBedRow and pw-cores' threadY the same)
        // (the row the line THREADS the orb at, read off the line - its core there, as a vault's socket row is read off its vault: the
        // placing's row, whichever it is. Worked out afresh it stood Li(6) under the pit while the placing still threaded the orb at its
        // old row, the tap laid for a trunk not there, and the capital's ore came the slower - the gate's pw-work-gate s3, 12-21. An orb
        // the line does not thread - worldgen's bunkers, fed by their intake riser - keeps the row it always had)
        const threaded = line.cores.find((c) => c.building === b.id && Math.abs(c.x - core.x) <= Li(2));
        bedRow = threaded ? Math.round(threaded.y) : Math.round(core.y + half + Li(4));
      }
      const off = half + 2;
      // P on the side AWAY from the join: the route comes back to the port along the join's row,
      // and with P always on the left that return run passed under P's foot whenever the port
      // lay to the left - P shut in a pocket between the socket row and the return, no root
      // could reach it (PS's trace, s7 b3, 12-14)
      const sgn = r.x < core.x ? -1 : 1;
      const xP = core.x - sgn * off, xJ = core.x + sgn * off;
      if (Math.min(xP, xJ) < 3 || Math.max(xP, xJ) > W - 4) { tapWhy.set(b.id, 'map edge'); return false; }
      // (a port out of the tap's REACH: no tap - the root hops to the line, as an untapped building's does. The tap's last leg runs flat
      // along the join's row to the port, however far: s11 on S2's head, building #49's port lay 590 columns off and its 588-cell wire
      // along row 693 fenced the right's root at 16183 off its line 10 rows above - pw-root-joins, PS's trace 12-22. PW.TAP_REACH = false:
      // no limit, as before)
      if (PW.TAP_REACH !== false && Math.abs(r.x - xJ) > Li(120)) { tapWhy.set(b.id, `port out of reach (${Math.abs(r.x - xJ)} columns)`); return false; }
      // P: down from the bed at xP to the first groundable row - natural, unowned, no pipe -
      // and UNDER THE BUNDLE: a pocket of ground with a line within reach below it fences
      // the root in for good (originUnder's own rule), so any such pocket is passed over
      // and P lands below the deepest line in the column.
      let gy = -1;
      const FENCE = Li(24);
      for (let y = bedRow + 1; y < Math.min(H - 3, bedRow + Li(120)); y += 1) {
        const id = mat[y * W + xP] & ID_MASK;
        if (id === M.WATER) return false;
        if (PW.getOwner(world, xP, y) || id === M.PIPE || (PW.getFlags(world, xP, y) & FLAG.HOLLOW)) continue;
        if (!(PW.mat.terrain[id] && PW.mat.phase[id] === PW.PHASE.SOLID)) continue;
        let fenced = -1;
        for (let yy = y + 1; yy <= Math.min(H - 3, y + FENCE); yy += 1) {
          const mid = mat[yy * W + xP] & ID_MASK;
          if (mid === M.PIPE || PW.getOwner(world, xP, yy) >= 60000) fenced = yy;
        }
        if (fenced >= 0) { y = fenced; continue; }   // (jump past the bundle, search on below it)
        gy = y; break;
      }
      if (gy < 0) { tapWhy.set(b.id, 'no groundable row under the bed and the bundle'); return false; }
      const P = { x: xP, y: gy - 1 };
      // the route, strictly 4-connected: up at xP, across the socket row, then to the port -
      // the building's own hm port cell (portOf: its in-riser's lane, or its core port on a
      // through line), vertical then horizontal
      const route = [];
      for (let y = P.y; y >= bedRow; y -= 1) route.push([xP, y]);
      for (let x = xP + sgn; x !== xJ + sgn; x += sgn) route.push([x, bedRow]);
      const dy = r.y > bedRow ? 1 : -1;
      for (let y = bedRow + dy; dy > 0 ? y <= r.y : y >= r.y; y += dy) route.push([xJ, y]);
      const dx = r.x > xJ ? 1 : r.x < xJ ? -1 : 0;
      if (dx) for (let x = xJ + dx; dx > 0 ? x <= r.x : x >= r.x; x += dx) route.push([x, r.y]);
      // P's foot must open onto ground a root can grow into - the roots' own test (ROOM cells
      // joined to it, pw-roots' roomAt) - with the route and its jackets counted as laid
      if (!footRoom(P.x, P.y + 1, route)) { tapWhy.set(b.id, 'no room under P at ' + P.x + ',' + P.y); return false; }
      // feasibility first: never through water, another building, a tunnel or a road
      for (const [x, y] of route) {
        const o = PW.getOwner(world, x, y);
        const oRec = o && o < 60000 ? (world.buildings || [])[o - 1] : null;
        if (o && o < 60000 && o !== b.id && !(oRec && oRec.plate)) { tapWhy.set(b.id, 'route crosses building #' + o + ' at ' + x + ',' + y); return false; }
        const id = mat[y * W + x] & ID_MASK;
        if (id === M.WATER) return false;
        // (TUNNEL only: a core port on a through line sits in the trunk's band UNDER THE
        // STREET, so the join always crosses ROAD-flagged rows - the tap slips beneath the
        // road exactly as the trunk does; refusing ROAD refused every through-line capital)
        if (PW.getFlags(world, x, y) & FLAG.TUNNEL) { tapWhy.set(b.id, 'tunnel at ' + x + ',' + y); return false; }
      }
      const Q = { quiet: true, lay: true };
      // a TENDRIL on the route yields its cells first, as a trunk laid through one does -
      // cells kept at 63000+ walled the tap's own lane (PS's trace, s11)
      if (PW.conduit && PW.conduit.yieldCells) PW.conduit.yieldCells(world, route.map(([x, y]) => y * W + x));
      const cells = [], soil = [], spans = [];
      let run = null, lastMade = -1;
      const ring = rgb(CASING), ringLit = rgb(CASING_LIT), chanCol = rgb(INK);
      for (const [x, y] of route) {
        const i = y * W + x;
        const before = mat[i] & ID_MASK;
        const natural = !PW.getOwner(world, x, y) && PW.mat.terrain[before];
        if (PW.laneAt(world, x, y)) {
          // A CROSSED LANE KEEPS ITS KIND - re-laning a trunk's SM or water cell to HM cut
          // those lanes dead (PS's trace: 78 cells re-kinded in 40 s). The crossing becomes
          // a JUNCTION span instead: from the last tap cell to the crossed cells, read as
          // hm by the conductor while the cells keep their own lane.
          if (!run) { run = lastMade >= 0 ? [lastMade] : []; }
          run.push(i);
          continue;
        }
        if (run) { spans.push(run.concat(i)); run = null; }
        PW.set(world, x, y, M.PIPE, Q);
        PW.setFlag(world, x, y, FLAG.HOLLOW, true);
        if (!PW.getOwner(world, x, y)) PW.setOwner(world, x, y, b.id);
        PW.setLayer(world, 'paint', x, y, chanCol);
        cells.push(i);
        lastMade = i;
        // the visible jacket, only where the channel crosses open ground: the casing the
        // root's own casing meets at P
        if (natural) {
          soil.push(i);
          // (side jackets only: a cap cell under P would be an OWNED cell at the root's
          // doorstep - originUnder pushes below owned cells, and the gap would come back)
          for (const [ox, oy] of [[-1, 0], [1, 0]]) {
            const nx = x + ox, ny = y + oy;
            const nid = mat[ny * W + nx] & ID_MASK;
            if (PW.getOwner(world, nx, ny) || !PW.mat.terrain[nid] || PW.mat.phase[nid] !== PW.PHASE.SOLID) continue;
            PW.set(world, nx, ny, M.STEEL, Q);
            PW.setOwner(world, nx, ny, b.id);
            PW.setLayer(world, 'paint', nx, ny, ((nx + ny) & 1) ? ring : ringLit);
          }
        }
      }
      if (run && run.length) spans.push(run);
      for (const i of cells) laneCell(i % W, (i / W) | 0, 1);   // (the hm lane, value lane+1 - MADE cells only)
      const key = 'tap:' + b.id;
      for (const sp of spans) if (sp.length > 1) PW.conduct.junction(world, sp, ['hm'], key);
      PW.conduct.dirty(world, KIND, cells.slice());
      b.rootPort = P;
      taps.set(b.id, { cells, soil, spans, key, port: P, join, sinkIn: PW.conduct.state(world) });
      return true;
    }
    // A riser's top is never left open to the sky: when what stood over it is gone - its building
    // ruined and blown away, its flange torn off - its open lanes made a slot BORE wide and the riser's
    // height deep, a pit no tank bridges and men fell into (PS's s11 13674-13677: a 4-wide, 18-deep
    // slot between two ruined plates held 2 tanks; 26 men stood trapped at bared bores on s7). The cap
    // flange is laid again over it, the lanes under it untouched. A tee's mouth is open by design.
    function capRisers() {
      for (const line of lines) for (const r of line.risers) {
        if (!r || r.kind === 'tee') continue;
        const yc = r.y0 - 1;
        if (yc < 3) continue;
        let open = false;
        for (let x = r.x - HALF; x <= r.x - HALF + BORE - 1 && !open; x += 1) {
          if (PW.mat.open[mat[yc * W + x] & ID_MASK] && PW.mat.open[mat[(yc - 1) * W + x] & ID_MASK] && !PW.getOwner(world, x, yc)) open = true;
        }
        if (!open) continue;
        layFlange(line, r.x, yc);
        stats.risersCapped = (stats.risersCapped || 0) + 1;
      }
    }
    function tapsStep() {
      if (PW.TAP === false) return;
      // THE TAP BELONGS TO THE CITY MAINS - the buildings whose roots go home through it
      // (PS's tapFor reads city.main's record): every building holding a CORE on a line or
      // an in-riser of its own, with a vaulted core. The join is the building's own hm
      // port cell, portOf - its in-riser's lane or its core port on a through line.
      const seen2 = new Set();
      for (const line of lines) {
        const ids = new Set();
        for (const c of line.cores) if (c.building) ids.add(c.building);
        for (const r of line.risers) if (r && r.flow === 'in' && r.building) ids.add(r.building);
        for (const id of ids) {
          if (seen2.has(id)) continue;
          seen2.add(id);
          const b = (world.buildings || [])[id - 1];
          if (!b || !b.cores || b.plate) continue;
          if (b.ruined || b.dismantled || b.takenUp) { if (taps.has(id)) clearTap(id); continue; }
          const join = portOf(id, 'hm');
          if (join < 0) { if (taps.has(id)) clearTap(id); continue; }
          const t = taps.get(id);
          if (t) {
            // A STANDING tap is kept, never re-dug: a full relay each time its lane blinked
            // dug a new channel beside the old owned one, deeper every pass - P drifted down
            // under a sea of dead pipe (the s7 dump at #26). And the KEEP TEST is the real
            // criterion - P CONDUCTS - not the join column, which jitters with every riser
            // re-anchor (PS counted 8-11 re-digs per tap in 4 minutes from that drift, each
            // one dirtying all three kinds into the mend window). Two cold looks in a row
            // before any relay; re-MARK the same cells otherwise.
            const conducts = PW.conduct && PW.conduct.conducts && PW.conduct.conducts(world, t.port.y * W + t.port.x, 'hm');
            t.cold = conducts ? 0 : (t.cold || 0) + 1;
            if (t.cold >= 2) { clearTap(id); }
            else {
              if (!b.rootPort) b.rootPort = t.port;
              let dirty = false;
              for (const i of t.cells) {
                const x = i % W, y = (i / W) | 0;
                if ((mat[i] & ID_MASK) !== M.PIPE && !PW.laneAt(world, x, y)) {
                  PW.set(world, x, y, M.PIPE, { quiet: true, lay: true });
                  PW.setFlag(world, x, y, FLAG.HOLLOW, true);
                }
                if (!PW.laneAt(world, x, y)) { laneCell(x, y, 1); dirty = true; }
              }
              if (dirty) PW.conduct.dirty(world, KIND, t.cells.slice());
              // (the conductor renewed: the crossing junctions are its state's - laid again)
              if (t.sinkIn !== PW.conduct.state(world)) {
                t.sinkIn = PW.conduct.state(world);
                for (const sp of t.spans || []) if (sp.length > 1) PW.conduct.junction(world, sp, ['hm'], t.key);
              }
              continue;
            }
          }
          layTapFor(line, b, join);
        }
      }
    }
    function portOf(building, resource = 'hm') {
      if (building && typeof building === 'object') building = building.id;
      const lane = LANE_OF[resource];
      // (12-13, PS's s3 trace: a port can sit on a LANE-LESS DEAD END of the trunk - a stub cut
      // or re-laid under the layers, open bore, lanes off, conducting nowhere - and everything
      // steered at it delivers into a wall. A port ANSWERS ONLY IF IT CONDUCTS; a dead stub
      // falls back to the line's nearest LIVE in-riser: the system's real mouth by this
      // building, which is what every caller actually wants of a port.)
      // (and the test must not be fooled by a JUNCTION: conducts() answers true for any cell a
      // junction feeds - including the dead stub the junction itself was laid to - so the port's
      // own junction entry is set aside for the look and put straight back. Wire truth only.)
      const live = (cell) => {
        if (cell < 0) return false;
        if (!PW.conduct || !PW.conduct.conducts) return true;
        const S = PW.conduct.state ? PW.conduct.state(world) : null;
        const j = S && S.junc ? S.junc.get(cell) : null;
        if (!j) return PW.conduct.conducts(world, cell, resource);
        S.junc.delete(cell);
        const ok = PW.conduct.conducts(world, cell, resource);
        S.junc.set(cell, j);
        return ok;
      };
      // (a RISER's column has no lane field of its own: it conducts only by its junction, down to
      // the trunk's lane - by design. Judged with that junction set aside, every intake riser read
      // dead, and the capitals' stores port answered -1 from the flip on (s7's two capitals, 12-13:
      // no tap, and the roots' port missing). A riser is live when the TRUNK LANE its path ends on
      // conducts; its mouth is the port.)
      const riserLive = (line, q) => { const path = riserPath(line, q, lane); return live(path[path.length - 1]) ? path[0] : -1; };
      for (const line of lines) {
        const r = line.risers.find((q) => q.building === building && q.flow === 'in');
        const core = line.cores.find((c) => c.building === building);
        if (!r && !core) continue;
        if (r) { const p = riserLive(line, r); if (p >= 0) return p; }
        if (core && throughAt(line, core.x)) { const p = portCells(line, core, lane)[0]; if (live(p)) return p; }
        const bx = r ? r.x : core.x;
        let best = -1, bestD = Infinity;
        for (const q of line.risers) {
          if (q.flow !== 'in') continue;
          const p = riserLive(line, q);
          if (p < 0) continue;
          const d = Math.abs(q.x - bx);
          if (d < bestD) { best = p; bestD = d; }
        }
        if (best >= 0) return best;
      }
      return -1;
    }
    // portsOf(building, resource) -> its live port cells, 1 to 3, by x then y (WIDTH BY FLOW: a thick
    // neck leaves by as many ports as it has lanes - PS's pairs them with run.lanesOf in the same order).
    // Its own ways in only: its in-risers' mouths and its core's ports either side of its bed on a
    // through line; none of them live, portOf's answer alone (the nearest live in-riser), or none.
    function portsOf(building, resource = 'hm') {
      if (building && typeof building === 'object') building = building.id;
      const lane = LANE_OF[resource], found = new Set();
      // (wire truth, as portOf's: the cell's own junction set aside for the look)
      const conducts = (cell) => {
        if (cell < 0) return false;
        if (!PW.conduct || !PW.conduct.conducts) return true;
        const S = PW.conduct.state ? PW.conduct.state(world) : null, j = S && S.junc ? S.junc.get(cell) : null;
        if (!j) return PW.conduct.conducts(world, cell, resource);
        S.junc.delete(cell);
        const ok = PW.conduct.conducts(world, cell, resource);
        S.junc.set(cell, j);
        return ok;
      };
      for (const line of lines) {
        for (const r of line.risers) {
          if (r.building !== building || r.flow !== 'in') continue;
          const path = riserPath(line, r, lane);
          if (conducts(path[path.length - 1])) found.add(path[0]);
        }
        for (const core of line.cores) {
          if (core.building !== building || !throughAt(line, core.x)) continue;
          for (const p of portCells(line, core, lane)) if (conducts(p)) found.add(p);
        }
      }
      if (!found.size) { const p = portOf(building, resource); return p >= 0 ? [p] : []; }
      return [...found].sort((a, b) => (a % W) - (b % W) || a - b).slice(0, 3);
    }
    // laneNear(side, x, y, resource, reach, n) -> the conducting lane cell (n > 1: the n cells) of a line of that side nearest (x, y), within reach columns
    // either side, or -1: where a root with no tap hands its ore onto the line - the nearest line cell, not its main's port (the
    // decision of 12-20: the ore rides the line; a port is a taker, and the ore hopped 43 cells into it and was gone). Wire truth as
    // portOf's: a cell's own junction set aside for the look.
    function laneNear(side, x, y, resource = 'hm', reach = Li(60), n = 1) {
      const lane = LANE_OF[resource];
      const S = PW.conduct && PW.conduct.state ? PW.conduct.state(world) : null;
      const conducts = (cell) => {
        if (!PW.conduct || !PW.conduct.conducts) return true;
        const j = S && S.junc ? S.junc.get(cell) : null;
        if (!j) return PW.conduct.conducts(world, cell, resource);
        S.junc.delete(cell);
        const ok = PW.conduct.conducts(world, cell, resource);
        S.junc.set(cell, j);
        return ok;
      };
      // (the n nearest - a wide root neck leaves by as many cells as it has lanes)
      const found = [];
      for (const line of lines) {
        if (line.side !== side || x + reach < line.x0 || x - reach > line.x1) continue;
        for (let px = Math.max(line.x0, x - reach); px <= Math.min(line.x1, x + reach); px += 1) {
          const ry = rowOf(line, px, lane), cell = cellIx(px, ry);
          if (conducts(cell)) found.push([Math.hypot(px - x, ry - y), cell]);
        }
      }
      found.sort((a, q) => a[0] - q[0] || a[1] - q[1]);
      return n > 1 ? found.slice(0, n).map((f) => f[1]) : found.length ? found[0][1] : -1;
    }
    // A source's next unit: into the wire under the wave, as a packet otherwise.
    const feed = (line, resource, source) => (wave() ? injectAt(line, resource, source) : spawnAt(line, resource, source));
    // A re-lay's orphans, each moved to its lane's cell on the new run - its own column, else one
    // or two over (the substrate hands a unit on only two cells: a splice moving the bore 7-30 rows,
    // or a fitting laid again, spilled what it carried - PS's 10-min s7 count). An empty cell or
    // one with nowhere to go is left to the substrate's own hand-off.
    function rehome() {
      if (!PW.conduct.move) { orphans.length = 0; return; }
      for (let j = 0; j < orphans.length; j += 2) {
        const from = orphans[j], lane = orphans[j + 1], x = from % W;
        if (PW.conduct.conducts(world, from, KIND[lane])) continue;   // (still a wire: nothing to carry)
        const line = lines.find((l) => x >= l.x0 && x <= l.x1);
        if (!line) continue;
        for (let a = 0; a <= 16; a += 1) {
          const d = a & 1 ? -((a + 1) >> 1) : a >> 1;   // (0, -1, 1, -2, 2 ... out to 8: a busy stream fills the nearest)
          const tx = x + d;
          if (tx < line.x0 || tx > line.x1) continue;
          if (PW.conduct.move(world, from, cellIx(tx, rowOf(line, tx, lane)))) break;
        }
      }
      orphans.length = 0;
    }
    function flushStamps() {
      for (const line of lines) {
        if (line.rewireQ) { line.rewireQ = false; rewire(line); }
        if (!line.stampQ) continue;
        const [k0, k1] = line.stampQ;
        line.stampQ = null;
        stampLanes(line, k0, k1);
      }
      if (orphans.length) rehome();
    }
    // Where packets of `resource` may be delivered.
    function destinations(line, resource) {
      const out = [];
      for (const core of line.cores) if (core.taps[resource] === 'in') out.push({ core });
      // Every in-riser is a stores intake (the pit drinks every lane; a hopper is a source,
      // not listed). The grade law (swept bends, no bare cliff) is what keeps the lanes open
      // to them - the deadlock watch in pw-pipe-flow proves cargo reaches them.
      for (const r of line.risers) if (r.flow === 'in') out.push({ riser: r });
      return out;
    }
    function spawnAt(line, resource, source) {
      // (backstop: however the war goes, a line never holds more cargo than this - the sources
      // hold their feed back rather than bury the lane; the clog rule drains jams from the front)
      if (line.packets.length >= MAX_PACKETS) { stats.choked = (stats.choked || 0) + 1; return false; }
      const targets = destinations(line, resource);
      if (!targets.length) return false;
      const lane = LANE_OF[resource];
      const dst = targets[line.next[resource]++ % targets.length];
      const dstX = dst.core ? dst.core.x : dst.riser.x;
      if (source.riser) {
        const r = source.riser;
        const at = r.anchorY < rowOf(line, r.x, lane) ? 0 : r.occ.length - 1;
        if (r.occ[at]) return false;
        r.occ[at] = 1;
        line.packets.push({ stage: 0, lane, resource, riser: r, dst, dstX, x: r.x, y: r.y0 + at, frac: 0, shade: PW.hash2(stats.spawned, line.id) & 3 });
      } else {
        // Out of the source core's connector, heading for its destination.
        const core = source.core;
        const x = ports(core)[dstX < core.x ? 0 : 1];
        if (!free(line, x, lane)) return false;
        line.occ[laneOf(line, x, lane)] = 1;
        line.packets.push({ stage: 1, lane, resource, dst, dstX, x, y: rowOf(line, x, lane), frac: 0, shade: PW.hash2(stats.spawned, line.id) & 3 });
      }
      stats.spawned += 1;
      return true;
    }
    // Producers: farm cores send SM as their fields yield; the pump sends water at a steady rate;
    // a mining operation sends the ore its miners load (see carry()).
    // (a plant's rate, ENERGY a second: its world.plants record's - a number, or a function of its level - else 1)
    // (its world.plants entry - WGM's, rebuilt every 2 s: { building, rate, tap, dry, main, side, ... })
    const idOf = (v) => (v && typeof v === 'object' ? v.id : v);
    const plantRec = (core) => (world.plants || []).find((q) => q && !q.main && idOf(q.building) === core.building) || null;
    function plantRate(core) {
      const rec = plantRec(core);
      const b = (world.buildings || [])[core.building - 1];
      const rt = rec ? rec.rate : 1;
      return Math.max(0, typeof rt === 'function' ? rt((b && b.level) || 1) : Number(rt) || 0);
    }
    // (a plant with a tap of its own - a lake's, a well's, as a farm's - and not dry is watered by it: what its line brings in is
    // then its store's beside; with none, the line's water it has taken)
    function convert(line, core, dt) {
      const st = core.store, rec = plantRec(core), tapped = !!rec && !!rec.tap && rec.tap !== 'none' && !rec.dry;
      core.ptimer = Math.min(2, (core.ptimer || 0) + dt * plantRate(core));
      while (core.ptimer >= 1 && st.hm >= 1 && (tapped || st.water >= PLANT_WATER)) {
        if (!feed(line, 'energy', { core })) break;
        st.hm -= 1; if (!tapped) st.water -= PLANT_WATER; core.ptimer -= 1; core.made += 1;
        stats.energyMade = (stats.energyMade || 0) + 1;
      }
      core.idle = !tapped && st.water < PLANT_WATER ? 'no water' : st.hm < 1 ? 'no HM' : plantRate(core) <= 0 ? 'idle' : '';
    }
    // (THE CAPITAL'S FLOOR CONVERTER - the plan's §0, WGM's world.plants entry with main: true at its rate: the side's own HM turned
    // into ENERGY in its stock, a little at a time, so no side sits at none with HM in its purse - its store's, not a line's)
    function floorConvert(dt) {
      for (const q of world.plants || []) {
        if (!q || !q.main || !q.side || !(q.rate > 0)) continue;
        const st = world.stock && world.stock[q.side];
        if (!st) continue;
        const n = Math.min(st.hm || 0, q.rate * dt);
        if (n <= 0) continue;
        st.hm -= n; st.energy = (st.energy || 0) + n;
        stats.energyFloor = (stats.energyFloor || 0) + n;
      }
    }
    function produce(dt) {
      if (energyOn()) floorConvert(dt);
      for (const line of lines) {
        if (energyOn() && wave()) for (const core of line.cores) if (core.store && throughAt(line, core.x)) convert(line, core, dt);
        for (const core of line.cores) {
          for (const [resource, flow] of Object.entries(core.taps)) {
            if (flow !== 'out' || !LANES[LANE_OF[resource]].every) continue;
            // (item 22, the user's choice 3: under the share rule a farm yields more - its sharing costs a
            // long line's SM while the near takers wait for the far ones; PW.SHARE.farm makes it good)
            // (a FARM's SM - its record's type: cores connected after the world was made are typed 'building' - by the economy's stage 3:
            // its STORE (WGM's b.store on the farm's main record) is what it feeds in from, on demand, no faster than its lane takes it -
            // the farmers (PW.farmers) filling it, or, none serving it, the farm's own ripeness (farmRate); with no store, its farmers
            // carrying it in at its core - it feeds none of its own; neither, as before)
            if (resource === 'sm') {
              const rec = core.building ? (world.buildings || [])[core.building - 1] : null;
              if (rec && rec.type === 'farm') {
                const served = !!(PW.farmers && PW.farmers.serves(world, core.building));
                // (the store's own ledger, carried with it across a re-target: in = what came in, out = what went into the line)
                if (rec.store && rec.store.cap > 0) {
                  if (!served) { const was = rec.store.sm || 0; rec.store.sm = Math.min(rec.store.cap, was + farmRate(core.building) * dt); rec.store.in = (rec.store.in || 0) + (rec.store.sm - was); }
                  if (tick % 4 === 0 && rec.store.sm >= 1 && feed(line, 'sm', { core })) { rec.store.sm -= 1; rec.store.out = (rec.store.out || 0) + 1; stats.storeFed = (stats.storeFed || 0) + 1; const by = stats.storeFedBy || (stats.storeFedBy = {}); by[core.building] = (by[core.building] || 0) + 1; }
                  continue;
                }
                if (served) continue;
              }
            }
            const rate = core.type === 'farm' && resource === 'sm' ? farmYield(core.building) * (wave() ? PW.SHARE.farm : 1) : 1;
            if (rate <= 0) continue;
            core.timer += dt * rate;
            if (core.timer >= LANES[LANE_OF[resource]].every && feed(line, resource, { core })) core.timer = 0;
          }
        }
        // (the roots' backlog at a core feeds in no faster than its lane carries, as a hopper's does)
        for (const core of line.cores) {
          if (!core.pending) continue;
          for (const resource of ['hm', 'sm', 'water']) {
            if (core.pending[resource] > 0 && tick % 4 === 0 && feed(line, resource, { core })) core.pending[resource] -= 1;
          }
        }
        for (const riser of line.risers) {
          if (riser.flow !== 'out') continue;
          if (riser.kind === 'pump') {
            riser.timer += dt;
            if (riser.timer >= LANES[LANE_OF.water].every && feed(line, 'water', { riser })) riser.timer = 0;
          }
          // (a hopper's backlog feeds in no faster than its lane carries, so the lane never jams solid)
          if (riser.pending > 0 && tick % 4 === 0 && feed(line, riser.resource, { riser })) riser.pending -= 1;
        }
      }
    }
    function farmYield(id) {
      const b = (world.buildings || [])[id - 1];
      if (!b) return 1;
      // N136 (the user's): a farm without a water supply grows nothing - its well still drilling, or
      // cut (pw-capital-growth's wells)
      if (b.dry) return 0;
      const fields = [b.field, b.lotField].filter(Boolean);
      const sown = fields.reduce((s, f) => s + (f.columns || 0), 0);
      if (!sown) return 0.5;
      return fields.reduce((s, f) => s + (f.alive || 0) * Math.min(1, f.growth), 0) / sown;
    }
    // The roots' harvest (PS's, the mines' heirs): `value` of a resource handed in at a building's
    // core - the capital's main - enters the lane at its connector, a packet a beat, no faster than
    // the lane carries (the hopper's own rule). No line or no core threaded yet: the side's stock
    // takes it whole, so nothing of the harvest is lost while the bundle grows out.
    function receive(building, resource, value) {
      if (!(value > 0) || LANE_OF[resource] === undefined) return false;
      for (const line of lines) {
        const core = line.cores.find((c) => c.building === building);
        if (core) {
          const p = core.pending || (core.pending = { hm: 0, sm: 0, water: 0 });
          p[resource] = Math.min(p[resource] + value, PW.SHARE.backlog);   // (item 22: held back past a cut, the rest is lost)
          return true;
        }
      }
      const stock = world.stock || (world.stock = {});
      const b = (world.buildings || [])[building - 1];
      const side = (b && (b.faction ?? b.side)) || 'neutral';
      const own = stock[side] || (stock[side] = { sm: 0, hm: 0, water: 0 });
      own[resource] = (own[resource] || 0) + value;
      return false;
    }
    // (how much of `resource` a building's core will take in now - its backlog's room - Infinity with no line threaded: the stock takes it
    // whole; PW.farmers' unloads, which keep what does not go in)
    function room(building, resource) {
      for (const line of lines) {
        const core = line.cores.find((c) => c.building === building);
        if (core) return Math.max(0, PW.SHARE.backlog - ((core.pending && core.pending[resource]) || 0));
      }
      return Infinity;
    }
    // A mining operation loads `value` HM into its hopper riser.
    function carry(op, value) {
      const line = lineFor(op.side);
      const riser = line && line.risers.find((r) => r.op === op.id);
      if (riser) riser.pending += value;
    }
    function moveRiser(packet, riser, toward) {
      const k = packet.y - riser.y0, n = k + Math.sign(toward - packet.y);
      if (n < 0 || n >= riser.occ.length || riser.occ[n]) return false;
      riser.occ[k] = 0; riser.occ[n] = 1; packet.y = riser.y0 + n;
      return true;
    }
    function deliver(line, p) {
      p.done = true;
      stats.delivered[p.resource] += 1;
      const stock = world.stock || (world.stock = {});
      const own = stock[line.side] || (stock[line.side] = { sm: 0, hm: 0, water: 0 });
      own[p.resource] += 1;
    }
    // N17's lump walk, for the packets and the wires alike (item 15): the stray lump at (nx, ty) in
    // a lane is shoved portward along the lane, burned at a core's mouth, or ground where it jams.
    // False when the stream must wait a step behind it (ground or burned in a jam).
    function walkLump(line, nx, ty, lane, dir) {
      // (<= HOP + 2, not === HOP: the bed's socket juts a cell or two proud of the port
      // column, and a lump rolled up against it must burn there, not grind - PS's
      // end-to-end catch: every lump at line 0's core ground away, none ever burned)
      const atPort = line.cores.some((c) => Math.abs(nx - c.x) <= HOP + Li(2));
      if (atPort && PW.boreBurn && PW.boreBurn(world, nx, ty)) {
        stats.burned = (stats.burned || 0) + 1;
      } else {
        // The walk always heads for the NEAREST core, whichever way the shoving packet
        // travels - two streams meeting over a lump once ping-ponged it round an
        // equilibrium outside the burn mouth for ever (141 shoves, nothing burned).
        // The stream's job is disposal: every shove moves the lump portward.
        let home = null;
        for (const c of line.cores) if (!home || Math.abs(nx - c.x) < Math.abs(nx - home.x)) home = c;
        const dirL = home ? (Math.sign(home.x - nx) || dir) : dir;
        // The walk follows the LANE, row by row - the bore eases toward every bed over
        // its ramp, and a straight-row shove jammed lumps into the bend's casing where
        // the grind quietly ate them short of the mouth (12 shoves, nothing burned).
        const rowAt = (qx) => line.ys[Math.max(0, Math.min(line.ys.length - 1, qx - line.x0))] + LANES[lane].row;
        let shifted = false;
        for (let m = 1; m <= Li(10) && !shifted; m += 1) {
          const qx = nx + dirL * m;
          if (qx < line.x0 + 1 || qx > line.x1 - 1) break;
          const qy = rowAt(qx);
          const qid = mat[qy * W + qx] & ID_MASK;
          if (qid === M.PIPE) break;   // jammed against true casing: nothing rolls
          // (only along the lane itself: inside a bed's carry zone, or anywhere the row is not
          // the line's own channel, the shove swapped the made ground under a building's
          // footing sideways a cell at a time - seed 11's re-founded tower got its seams so)
          if (throughAt(line, qx) || !(PW.getFlags(world, qx, qy) & FLAG.HOLLOW) || PW.getOwner(world, qx, qy) !== line.owner) break;
          if (qid === M.AIR || PW.mat.phase[qid] <= PW.PHASE.GAS) {
            for (let j = m - 1; j >= 0; j -= 1) {
              const ax = nx + dirL * j, bx = nx + dirL * (j + 1);
              PW.swapCells(world, rowAt(ax) * W + ax, rowAt(bx) * W + bx);
            }
            stats.pushed = (stats.pushed || 0) + m;
            shifted = true;
          }
        }
        if (!shifted) {
          // Jammed against the line's own works INSIDE a core's approach, the lump has
          // ARRIVED: the socket, the approach well's wall, the casing before the port
          // are the core's works, and its energy takes the lump there. (PS's end-to-end
          // catch, twice over: nothing ever stood on the exact port column - the
          // approach well stood a cell or two short, and the grind ate every lump
          // unburned.) Elsewhere a jam is ground down a cell a step, the way the
          // mouth-choking debris goes (N38): a lane never walls itself shut.
          const nearCore = line.cores.some((c) => Math.abs(nx - c.x) <= SPAN + RAMP);
          if (nearCore && PW.boreBurn && PW.boreBurn(world, nx, ty)) {
            stats.burned = (stats.burned || 0) + 1;
          } else {
            PW.set(world, nx, ty, M.AIR, { quiet: true, lay: true });
            stats.ground = (stats.ground || 0) + 1;
          }
          return false;   // (the stream waits this step; the way is open next)
        }
      }
      return true;
    }
    const looseId = (sid) => sid === M.DEBRIS || sid === M.RUBBLE || sid === M.SAND || sid === M.ASH
      || sid === M.LOOSE_SOIL || sid === M.LOOSE_STONE;
    // (item 15: under the wave the stream walks its lumps too - cargo in or beside a loose lump
    // in its lane shoves it on, a few times a second; the wire conducts through the lump meanwhile)
    function lumpWave() {
      if (tick % 6) return;
      PW.conduct.each(world, (i, kind) => {
        const lane = LANE_OF[kind];
        if (lane === undefined) return;
        const x = i % W, y = (i - x) / W;
        const line = lines.find((l) => x >= l.x0 && x <= l.x1 && rowOf(l, x, lane) === y);
        if (!line) return;
        for (const d of [0, -1, 1]) {
          const nx = x + d;
          if (nx < line.x0 || nx > line.x1 || line.broken[nx - line.x0] || throughAt(line, nx)) continue;
          const ty = rowOf(line, nx, lane);
          if (Math.abs(ty - y) > 1 || !looseId(mat[ty * W + nx] & ID_MASK)) continue;
          walkLump(line, nx, ty, lane, d || 1);
          return;
        }
      });
    }
    function stepPacket(line, p) {
      if (p.stage === 0) {
        // Down (or up) the source riser into a free lane.
        const target = rowOf(line, p.riser.x, p.lane);
        if (p.y !== target) return moveRiser(p, p.riser, target);
        if (!free(line, p.x, p.lane)) return false;
        p.riser.occ[p.y - p.riser.y0] = 0;
        p.stage = 1;
        line.occ[laneOf(line, p.x, p.lane)] = 1;
        return true;
      }
      if (p.stage === 1) {
        // N81: a destination that died mid-journey (its building released, its riser gone,
        // its core off the line) re-routes the cargo to a living mouth - or spills it into
        // the works if the side has none left. Nothing waits for ever on a ghost.
        if (!p.dst || (p.dst.riser && !line.risers.includes(p.dst.riser))
          || (p.dst.core && !line.cores.includes(p.dst.core))) {
          const targets = destinations(line, p.resource);
          if (!targets.length) {
            line.occ[laneOf(line, p.x, p.lane)] = 0;
            p.done = true; stats.spilled += 1;
            return true;
          }
          p.dst = targets[line.next[p.resource]++ % targets.length];
          p.dstX = p.dst.core ? p.dst.core.x : p.dst.riser.x;
        }
        // Arrived: a core counts it in at its port; a riser is climbed first.
        if (p.dst.core && Math.abs(p.x - p.dst.core.x) <= HOP) {
          line.occ[laneOf(line, p.x, p.lane)] = 0;
          deliver(line, p);
          return true;
        }
        if (p.dst.riser && p.x === p.dst.riser.x) {
          const k = rowOf(line, p.x, p.lane) - p.dst.riser.y0;
          if (k < 0 || k >= p.dst.riser.occ.length || p.dst.riser.occ[k]) return false;
          line.occ[laneOf(line, p.x, p.lane)] = 0;
          p.dst.riser.occ[k] = 1; p.stage = 2; p.y = p.dst.riser.y0 + k;
          return true;
        }
        const dir = heading(p);
        let nx = p.x + dir;
        // Passing a core on the way: through its bed, in one connector and out the other.
        const between = line.cores.find((c) => Math.abs(nx - c.x) < HOP);
        if (between) { nx = between.x + HOP * dir; between.flashAt = tick; }
        // Arrived at a broken end: the cargo IS the mend's supply (the user's N15F design,
        // wired at last - it was written in the comments and never in the code). The HM that
        // clogs here fuels the regrowth; water runs out into the hole; SM merges into the
        // ground. Nothing waits at a wound for ever - unwired, packets piled without bound
        // through a long war and the heap grew until the browser died (PS's soak).
        const kn = nx - line.x0;
        if (kn < 0 || kn >= line.broken.length || line.broken[kn]) {
          // N38: before anything else the pixel PUSHES OUT - the stream blasts the debris
          // choking its mouth, a few cells per arriving pixel, so a buried end eats itself
          // free while the regrowth reaches for the far side.
          const my = rowOf(line, p.x, p.lane);
          let cleared = 0;
          for (let d = 1; d <= Li(4) && cleared < 3; d += 1) {
            const tx = p.x + dir * d;
            if (tx < 1 || tx >= W - 1) break;
            for (let r = -1; r <= 1 && cleared < 3; r += 1) {
              const ty = my + r;
              if (ty < 1 || ty >= H - 1) continue;
              const id2 = mat[ty * W + tx] & ID_MASK;
              if (id2 === M.DEBRIS || id2 === M.RUBBLE || id2 === M.SAND || id2 === M.ASH
                || id2 === M.LOOSE_SOIL || id2 === M.LOOSE_STONE) {
                PW.set(world, tx, ty, M.AIR, { quiet: true, lay: true });
                cleared += 1;
              }
            }
          }
          line.occ[laneOf(line, p.x, p.lane)] = 0;
          if (line.atCol) line.atCol.delete(p.lane * W + p.x);
          p.done = true;
          if (p.resource === 'hm') { line.fuel = (line.fuel || 0) + 1; line.fedAt = tick; stats.clogged = (stats.clogged || 0) + 1; }
          // (water and SM just drain into the torn ground - no standing water appears: the
          // pump only measured the lake, so cargo materialising as cells would mint water)
          else stats.spilled += 1;
          return true;
        }
        // A well between the columns: the packet climbs the shaft, a few cells a step,
        // instead of teleporting between the levels.
        const ty = rowOf(line, nx, p.lane);
        if (Math.abs(ty - p.y) > 1) { p.y += Math.sign(ty - p.y) * Math.min(3, Math.abs(ty - p.y)); return true; }
        // N17 (the pipes half): a stray lump sitting in the lane - debris in through a breach,
        // the rubble of a blown divider - is PUSHED ALONG by the stream, one cell a step, and
        // at the core's connector it reaches it disintegrates and ignites (the user's rule:
        // what gets in and cannot escape is walked to a core and burns).
        const sid = mat[ty * W + nx] & ID_MASK;
        // Only the loose junk is walked or ground - the blast's own debris family (as the
        // N38 mouth-clearing). A heart, a steel, a water cell in the lane just stops the
        // stream: hearts are sacred, water is conserved (N42O), and both leave by their
        // own rules.
        const loose = sid === M.DEBRIS || sid === M.RUBBLE || sid === M.SAND || sid === M.ASH
          || sid === M.LOOSE_SOIL || sid === M.LOOSE_STONE;
        // Everything else in a lane - water spilled at a cut, collapsed ground at a wound,
        // a fallen heart - is some other rule's business (the drain, the regrow, the rise),
        // and the stream rides past it as it always did.
        if (loose && !walkLump(line, nx, ty, p.lane, dir)) return false;
        if (!free(line, nx, p.lane)) {
          // Two streams meet head-on in the one lane: the packets slip past each other. The
          // lookup is indexed per tick - searching the whole packet list for every blocked
          // packet went quadratic in a supply jam and ate whole frames (the perf pass).
          const q = nx >= line.x0 && nx <= line.x1 && !line.broken[nx - line.x0] && line.atCol
            ? line.atCol.get(p.lane * W + nx) : null;
          if (!q || q === p || q.stage !== 1 || q.x !== nx || heading(q) !== -dir) return false;
          line.atCol.set(p.lane * W + nx, p);
          line.atCol.set(p.lane * W + p.x, q);
          q.x = p.x; q.y = rowOf(line, q.x, q.lane);
          p.x = nx; p.y = rowOf(line, nx, p.lane);
          return true;
        }
        line.occ[laneOf(line, p.x, p.lane)] = 0;
        if (line.atCol) { line.atCol.delete(p.lane * W + p.x); line.atCol.set(p.lane * W + nx, p); }
        p.x = nx; p.y = rowOf(line, nx, p.lane);
        line.occ[laneOf(line, nx, p.lane)] = 1;
        return true;
      }
      if (p.y !== p.dst.riser.anchorY) return moveRiser(p, p.dst.riser, p.dst.riser.anchorY);
      p.dst.riser.occ[p.y - p.dst.riser.y0] = 0;
      deliver(line, p);
      return true;
    }
    function moveCargo(dt) {
      let count = 0;
      for (const line of lines) {
        // (the per-column index for head-on slip-pasts, rebuilt once a tick)
        const at = line.atCol || (line.atCol = new Map());
        at.clear();
        for (const p of line.packets) if (p.stage === 1) at.set(p.lane * W + p.x, p);
        for (const p of line.packets) {
          const v = p.stage === 1 ? LANES[p.lane].speed * dt : Math.max(LANES[p.lane].speed, HOIST) * dt;
          p.frac += v;
          while (p.frac >= 1 && !p.done) {
            if (!stepPacket(line, p)) { p.frac = Math.min(p.frac, 1); break; }
            p.frac -= 1;
          }
        }
        if (line.packets.some((p) => p.done)) line.packets = line.packets.filter((p) => !p.done);
        count += line.packets.length;
      }
      stats.packets = count;
    }
    // A cut spills what was in the span: water runs out into the hole; grain and ore are lost.
    function spill(line, x) {
      for (const p of line.packets) {
        if (p.stage !== 1 || p.x !== x) continue;
        line.occ[laneOf(line, p.x, p.lane)] = 0;
        p.done = true;
        stats.spilled += 1;
        // (counted: water let into the world by the line, not drawn from it - the tests' water tally)
        if (p.resource === 'water' && (mat[p.y * W + p.x] & ID_MASK) === M.AIR) { PW.set(world, p.x, p.y, M.WATER); stats.waterSpilled = (stats.waterSpilled || 0) + 1; }
      }
    }

    function step(dt = 1 / 60) {
      tick += 1;
      runHeals();   // (N3: released beds' spans close before the watch looks)
      if (tick % 120 === 90) capRisers();
      if (tick % 60 === 30) nodesStep();
      if (tick % 120 === 60) tapsStep();   // (the user's 12-12 item 1: every main keeps its TAP - laid once, RE-MARKED every two seconds against the lines' own take-up boxes blinking it, re-laid only when its join moves, cleared with its building)
      if (dirtyPending || tick % 30 === 0) check();
      if (trunkOn()) syncTrunks();
      else if (stats.broken) regrow();
      for (const line of lines) {
        if (line.tidy && tick >= line.tidy.at) { sweepAround(line, line.tidy.k0, line.tidy.k1); line.tidy = null; }
      }
      // (item 15: under the wave the cargo is the substrate's - the wires stamped and wired before
      // the sources feed them, and no packet moves)
      if (wave()) { measureRounds(); flushStamps(); produce(dt); lumpWave(); return; }
      produce(dt);
      moveCargo(dt);
    }

    // ---- Drawing: the cargo moves -----------------------------------------------------------------------
    function draw(renderer, time) {
      const { ctx, camera, view } = renderer;
      const z = camera.zoom;
      if (z < 0.25) return;
      const size = Math.max(1, Math.round(z));
      const vx0 = camera.x - 4, vx1 = camera.x + view.width / z + 4, vy0 = camera.y - 4, vy1 = camera.y + view.height / z + 4;
      const put = (x, y, c) => {
        ctx.fillStyle = `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})`;
        ctx.fillRect(Math.round((x - camera.x) * z), Math.round((y - camera.y) * z), size, size);
      };
      const cell = (x, y, c) => {
        if (x < vx0 || x > vx1 || y < vy0 || y > vy1) return;
        const id = mat[y * W + x] & ID_MASK;
        // (a carved lane (PW.PIPE_CAVITY) is real open space: the cargo pixel shows in it)
        if (id === M.PIPE || ((id === M.REINFORCED || id === M.LINING) && (PW.getFlags(world, x, y) & FLAG.FIXTURE))
          || (PW.mat.open[id] && (PW.pipeShows(world, x, y)
            || (PW.PIPE_CAVITY && (PW.getFlags(world, x, y) & FLAG.HOLLOW))))) put(x, y, c);
      };
      for (const line of lines) {
        if (line.x1 < vx0 || line.x0 > vx1) continue;
        for (const p of line.packets) {
          if (p.x < vx0 - 2 || p.x > vx1 + 2) continue;
          const cargo = LANES[p.lane].cargo;
          // Each resource pixel travels along the path of a sine wave (the user's design): the
          // wave is fixed in space, per lane on its own phase, and the pixel traces it as it
          // moves - the wave itself does not ripple along. One pixel per unit of cargo, so
          // every pixel of water, SM and HM stays visible as its own; climbing a riser or a
          // well it runs straight.
          const wob = p.stage === 1 ? Math.round(Math.sin(p.x * (0.42 * SCALE_K) + p.lane * 2.1) * (1.1 / SCALE_K)) : 0;
          cell(p.x, p.y + wob, cargo[p.shade % 3]);
        }
      }
      // (item 15: under the wave the cargo is in the wires' cells - one pixel per unit, where it is;
      // no wobble, a conducted unit sits in its cell)
      if (wave() && PW.conduct.each) {
        PW.conduct.each(world, (i, kind) => {
          const lane = LANE_OF[kind];
          if (lane === undefined) return;
          const x = i % W, y = (i - x) / W;
          cell(x, y, (kind === 'energy' ? ENERGY_BITS : LANES[lane].cargo)[(PW.hash2(x, y) >>> 0) % 3]);
        });
      }
      // ---- The god's life in the plant (N27F) ---------------------------------------------------------
      // Quiet black-and-white signs in the energy ball's own language - a white point, a grey
      // fleck, an ink streak, never more than a few pixels at a time - that read the pipes,
      // pumps, wells and the repairing stream as living god-machinery over the industrial
      // plant. All drawn each frame; nothing is written into the world's cells.
      if (z >= 0.75) {
        const GWHITE = [238, 242, 246], GDIM = [150, 156, 162], GINK = [10, 10, 12];
        const tsec = time * 0.001;
        const mid = BORE >> 1;
        // (a small still eye with one slow fleck about it: the ball's atom, in miniature)
        const eye = (x, y, phase) => {
          put(x, y, GWHITE);
          const a = tsec * 1.6 + phase;
          put(x + Math.round(Math.cos(a) * 2.2), y + Math.round(Math.sin(a) * 1.4), GDIM);
        };
        for (const line of lines) {
          if (line.x1 < vx0 || line.x0 > vx1) continue;
          const span = line.ys.length;
          // The line's pulse: one white signal glides the run every few seconds, a dim then
          // inky trail behind it - and it dies at any wound it meets.
          const lap = Math.max(5, span / (240 / SCALE_K));
          const ph = ((line.x0 * 131) % 977) / 977;
          const k = Math.min(span - 1, Math.floor((((tsec / lap) + ph) % 1) * span));
          const px = line.x0 + k;
          if (px >= vx0 && px <= vx1 && !line.broken[k]) {
            put(px, line.ys[k] + mid, GWHITE);
            for (let d = 1; d <= 3; d += 1) {
              const kb = k - d;
              if (kb >= 0 && !line.broken[kb]) put(line.x0 + kb, line.ys[kb] + mid, d === 1 ? GDIM : GINK);
            }
          }
          // Wellheads and pump mouths keep watch.
          for (const w of line.wells || []) if (w.x >= vx0 && w.x <= vx1) eye(w.x, w.y0 + 2, w.x & 7);
          for (const r of line.risers) if (r.kind === 'pump' && r.x >= vx0 && r.x <= vx1) eye(r.x, r.y0 + 3, r.x & 7);
          // A packet through a core's bed: the connectors blink white as it passes.
          for (const c of line.cores) {
            if (!c.flashAt || tick - c.flashAt > 20 || c.x < vx0 - HOP || c.x > vx1 + HOP) continue;
            const fade = tick - c.flashAt < 10 ? GWHITE : GDIM;
            for (const s of [-1, 1]) {
              const k2 = Math.max(0, Math.min(span - 1, c.x + s * HOP - line.x0));
              put(line.x0 + k2, line.ys[k2] + mid, fade);
            }
          }
        }
        // The repairing stream: the god's attention rests on each open mouth - a white point
        // with hair-fine flickering rays, an ink fleck beneath (the feelers, made light).
        if (stats.broken) {
          for (const e of openEnds()) {
            if (e.x < vx0 || e.x > vx1) continue;
            put(e.x, e.y, GWHITE);
            const h = PW.hash2(e.x, tick >> 2);
            for (let i = 0; i < 3; i += 1) {
              const a = ((h >> (i * 3)) & 7) * (Math.PI / 4);
              put(e.x + Math.round(Math.cos(a) * (1 + (h >> (i + 9) & 1))),
                e.y + Math.round(Math.sin(a) * (1 + (h >> (i + 11) & 1))), (h >> i & 1) ? GDIM : GWHITE);
            }
            put(e.x + ((h >> 5 & 1) ? 1 : -1), e.y + 2, GINK);
          }
        }
      }
    }

    // (what a farm yields, SM a second - what its core fed in at its ripeness, PW.farmers' to carry in)
    const farmRate = (id) => farmYield(id) * (wave() ? PW.SHARE.farm : 1) / LANES[LANE_OF.sm].every;
    const api = { farmRate, room, build, step, draw, attach, attachIntake, attachWell, carry, receive, connectCore, releaseBuilding, releaseSeedCore, notifyDamage, heal, openEnds, unite, lines, stats, tapWhy, retap: (id) => clearTap(id), flowing, lineFor, lineNear, contour, relayAlong, BORE, BED, LANES, TAPS, portOf, portsOf, laneNear, tee, teeNode };
    return api;
  }

  // Item 15: a lane cell conducts its own kind - read off its LANE field (1 hm, 2 sm, 3 water), set
  // by the lines over open, unbroken lane (see stampLanes). Registered once; it reads nothing
  // until PW.PIPE_WAVE puts cargo on the wires.
  if (PW.conduct && PW.conduct.kindTest && PW.laneAt && !PW.conduct.pipeLanes) {
    PW.conduct.pipeLanes = true;
    LANES.forEach((lane, k) => PW.conduct.kindTest(lane.resource, (world, i) => PW.laneAt(world, i % world.width, (i / world.width) | 0) === k + 1));
    PW.conduct.kindTest('energy', (world, i) => !!PW.ENERGY && PW.laneAt(world, i % world.width, (i / world.width) | 0) === LANE_OF.hm + 1);
  }
  PW.createPipes = createPipes;
  PW.PIPE_LANES = LANES;
})();
