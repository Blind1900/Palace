'use strict';
// DMG roots (the user's mining redesign, 2026-11-30; PLAY.md, 2026-12-02: "roots grow out from the
// main core of each pop. seed to harvest ore underground"). Metal roots of the dead god machine -
// black, Life crawling white along their casing - grow from the main core of every capital through
// the ground to the ore, wrap it and harvest it, and carry it home to the core. They compete for the
// ore (a root is a wall to another root), blasts break them, and what is cut off from its core dies
// back into the ground; the part still joined grows on again from the cut once its side holds the
// ground there (no enemy unit within ENEMY_NEAR - the user's, 2026-12-01). Our own code: a tip feels
// its way through the ground, a flood from the core tells what still joins it, a small Life of its
// own runs on the casing.
// A farm with no water in reach (the user's (D), 2026-12-02: "farms spawn water roots like the main
// core does, for water") grows the same roots to a lake instead, drinks through its bed and is
// watered while it does - its Life a pale blue.
// They run where the mines are retired (WGM's PW.RETIRED: at the flip, the roots being here) - the
// HM's one source then - or, beside the miners, where PW.ROOTS is on (the page's ?roots=1);
// and hand their ore to their side's stock at the core, as a pipe's delivery does; WGM's
// pipes.receive takes over the handing in, and the miners go, in the joint sequence (the roots and
// pipes proposal, 2026-11-30).
(function () {
  const PW = window.PW;
  const { M, ID_MASK } = PW;
  // (the switch is the pages' - WGM's pw-app and capital lab set PW.ROOTS: on wherever the mines are
  // retired, or with ?roots=1 for the tests - this file only reads it)
  const on = () => !!(PW.ROOTS || PW.RETIRED);
  // (the game's scale - pw-core's PW.SCALE: lengths in cells are today's over k, sc a float, sci whole
  // cells never under 1; k = 1 as before. The roots grow as many metres a second; an ore cell at k
  // holds k^2 of today's ore, so it is worth k^2 the HM and takes k^2 the time to harvest - a body
  // gives the HM it gave, as fast. A root is a cell across at k = 4, three today)
  const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
  const GROW = sc(17);          // cells/s a core's roots grow, shared by its growing tips (the user's: 24 proposed, 17 ruled 2026-12-03 on the test's screenshots)
  const DRILL_TIME = 0.55 * K * K;   // s a gripping tip takes over an ore cell - the miners' rate (the user's)
  // (WIDTH BY FLOW's harvest: with PW.FLOW_WIDTH a gripping tip drills at FLOW_HARVEST times the miners'
  // rate - the one named setting the user's 12-15 answer keeps the roots' total HM by, within about 10%
  // of today's; theirs to raise for a richer economy, PW.FLOW_HARVEST. 1, today's balance: flag on within
  // 3% of flag off at minute 20 on s7, s3 and s11. Was none)
  const FLOW_HARVEST = 1;
  const GRIP_MAX = 2;           // tips harvesting one ore body at once - as the miners' two
  const SENSE = sc(1600);       // cells: how far a tip feels for ore
  const REACH = sci(3);         // cells: a tip this near a body's ore grips it
  const NECK = sci(8);          // rows the first tip goes straight down from under the core's vault
  const COVER = sci(6);         // rows of ground a root keeps over it (it never breaks the surface)
  const HALF = (sci(3) - 1) >> 1;   // (cells either side of a root's middle: 1 today, none at k = 4)
  const NEAR = sci(2), BOX_PAD = sci(2), DROP = sci(4), DOWN = sci(60), FAR = sc(200);   // (lengths, over k)
  const LINES = sci(90);        // (rows under a core the supply lines are looked for: the deepest bundle's, and more)
  const HARD = 0.5;             // ground this hard or harder (stone)...
  const HARD_COST = 2.5;        // ...costs this many cells' growth a cell: soil one, stone 2.5 (the proposal's 0.4)
  const STUCK = sci(30);        // steps without coming nearer, then a tip feels its way round (a step is a cell: a length)
  const GIVE_UP = sci(700);     // steps a tip may wander without nearing its ore, then it stops
  const MISS_FOR = 180 * 60;    // ticks a body a tip could not reach is not aimed at again by its core's roots
  const RETRY = 30 * 60;        // ticks a root with nowhere left to sprout from waits, then tries its dead ends again
  const CHECK = 60;             // ticks between looks at what of a core's roots still joins it
  const DIE = sci(6);           // cells of a cut-off part dying back a tick (as many metres a second)
  const ENEMY_NEAR = sc(200);   // a cut grows again only while no enemy unit is this near it
  const HM_PER = [1, 2, 3, 3].map((h) => h * K * K);   // HM an ore cell is worth, by its variant (pw-mining's; k^2 the ore at k)
  // (the farms' water roots - the user's (D), 2026-12-02: farms spawn water roots as the main core
  // does, for water. A farm with no water in reach - no lake by it, no aquifer under it: WGM's
  // stepWells, world.wells 'none' - grows its own to a lake, comes up under its bed and drinks through
  // it, a cell at the miners' pace, k^2 of today's water a cell; while one of its tips drinks, the
  // farm is watered - WGM's stepWells asks PW.roots.watered)
  // (how far a farm's tip feels for a lake: any distance - with the aquifers gone, every farm had a well
  // under its site, and at ?scale=2 the map holds four lakes: a neutral farm of seed 7's lies 1452
  // cells from the nearest, past WGM's WELL_REACH. A far farm's roots are long in coming, not never)
  const WATER_SENSE = Infinity;
  // (rows under the ground line a water root runs on its way to its lake - under the towns' footings
  // and cellars - coming up to the bed only under the lake: at the least depth it may take, seed 7's
  // ran into a building's foundations at ?scale=2, a pocket it had no way out of)
  const WATER_RUN = sci(100);
  const WATER_REACH = COVER + REACH;   // cells: a tip this near water grips it - through the bed, or a bank's COVER
  const DRINK_TIME = 0.55 * K * K;     // s a gripping tip takes to drink a cell of water
  const WATER_PER = K * K;      // water a cell is worth (k^2 of today's at k)
  const LAKE_GRIP = 6;          // tips drinking from one lake at once
  const LIFE_EVERY = 8;         // ticks a generation of the casing's Life
  const ANCHOR = sc(80);        // cells: root cells this near the core's place join it (the core moves as its city grows)
  const RELINK = 1800;          // ticks a core moved away from its roots may take to grow back to them before they are cut off
  const TAP_JUDGE = 180, TAP_BACK = 1800;   // ticks: a tap taken and its P not reached this long leads nowhere - the junction again this long
  const REACH_LOOK = 4000, REACH_TRIES = 3;   // cells looked over at most for a root's way up to its tap's foot; tips sent along it at most
  const ROOM = 300;             // cells a new root must have to grow into from its tap's foot, or it starts under its core
  const SHUT_FEW = 40;          // cells: a root this small shut in where it stands is started again under its core (see sprout)
  const DIRS = [[0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1]];
  const BRIDGE_BOX = sci(24), BRIDGE_LOOK = 3000;   // (the bridge's way round: cells past the two ends' box it may look over; places at most)

  function createRoots(world) {
    const { mat, width: W, height: H } = world;
    const { hardness, terrain } = PW.mat;
    const CLEAR_RT = (PW.roadTunnels && PW.roadTunnels.CLEAR) || sci(96);
    const systems = [];              // one a capital (ore) or a dry farm (water): its core, its cells, its tips
    const grips = new Map();         // ore body or lake -> tips gripping it
    const stats = { systems: 0, cells: 0, tips: 0, gripping: 0, harvested: 0, hm: 0, died: 0, cuts: 0, regrown: 0, waiting: 0, relinks: 0, steps: 0, farms: 0, watered: 0, drunk: 0, metered: 0, water: 0, gated: 0, hmIn: 0, waterIn: 0, spilled: 0, put: 0, lost: 0, faded: 0, tapBack: 0, tapNoWay: 0, widened: 0 };
    let gen = 0;
    // Item 15 (the user's, 2026-12-10: roots, pipes and highways one system, run by conductivity):
    // under PW.PIPE_WAVE a root is a conductor - an ore root's cells carry HM, a water root's water -
    // and what a tip takes goes home through it as a quantum (an ore cell's HM, a draw's water),
    // credited to its side's stock as it reaches the core's place (the main core is a taker of its
    // own: a trunk cut does not starve it, a root cut holds it at the cut - agreed with WGM). A tip
    // holding OWED_MAX not yet put into its root - the root full - takes no more till it is. Off, the
    // stock straight away, as before.
    const wave = () => !!(PW.PIPE_WAVE && PW.conduct);
    const OWED_MAX = 3;
    // WIDTH BY FLOW (the user's: a root thickens with what it carries - board/WIDTH-BY-FLOW-PLAN-ps.md),
    // step 1: ore goes home a UNIT at a time - an ore cell's HM as quanta of HM_UNIT, not one lump - so
    // what a root can carry is what its lanes hold: OWED_UNITS waiting to go in, its tip waits.
    // Behind PW.FLOW_WIDTH. (HM_UNIT an ore cell's worth at the most - HM_PER's top, 3 k^2: a cell's HM
    // one quantum, as with the flag off. Smaller, the HM in flight was that many more quanta, held at the
    // cells they share with the SM and the water: quanta of 1, 4 to 12 an ore cell at k2, and the SM and
    // water delivered half as much; of k^2, 1 to 3 a cell, s7 still delivered 13% less SM and 15% less
    // water at minute 20. One a cell: ore, HM, SM and water within 3% of the flag off's at minute 20 on
    // s7, s3 and s11 - the width smoke, 12-15, WGM's board ruling of within 10%)
    const units = () => PW.FLOW_WIDTH === true && wave();
    const HM_UNIT = 3 * K * K;
    const OWED_UNITS = 3;         // (quanta waiting to go in before its tip waits)
    const conductKind = (sys) => (sys.kind === 'water' ? 'water' : 'hm');
    let rootKeys = 0;
    // (the kind a cell carries: an ore root's or a water root's - its cells, and those of it cut off and
    // dying, which hold what is in them till they die)
    // (kept as a cell's system as it is laid; let go as it is found no longer root, or dies back)
    const cellSys = new Map();
    const kindOfCell = (i) => { const sys = cellSys.get(i); return sys && (sys.cells.has(i) || sys.dyingSet.has(i)) ? sys.kind : null; };
    // (under PW.CONDUIT a tendril's bores are lanes - the pipes' own test carries them; no root is laid)
    if (PW.conduct && !(PW.CONDUIT && PW.conduit)) {
      PW.conduct.kindTest('hm', (w, i) => w === world && (w.mat[i] & ID_MASK) === M.ROOT && kindOfCell(i) === 'ore');
      PW.conduct.kindTest('water', (w, i) => w === world && (w.mat[i] & ID_MASK) === M.ROOT && kindOfCell(i) === 'water');
    }
    // (its takers: the cells about the core's place, read again as the core moves)
    function credit(sys, kind, side, amount) {
      const stock = world.stock || (world.stock = {});
      const st = stock[side] || (stock[side] = { sm: 0, hm: 0, water: 0 });
      st[kind] = (st[kind] || 0) + amount;
      if (kind === 'hm') { stats.hmIn += amount; if (!world.hmDelivered) world.hmDelivered = {}; world.hmDelivered[side] = (world.hmDelivered[side] || 0) + amount; } else stats.waterIn += amount;
    }
    // (the core's place: its root cells within ANCHOR of it - what joins the core, as check reads it -
    // looked at again each CHECK, and its takers laid again when they changed)
    // (item 22, the user's 2026-12-11 - every core a node of the wires: an ore root's own end joined to
    // its capital's HM port, WGM's portOf - the capital's stores intake, a taker with its share, and
    // what is over it on down the HM lane to the military's. The root cell nearest the core's place
    // joined to it, again as the root or the core moves. No port - no line threaded yet, none on the
    // page - its own takers, as before)
    // (a building's tap, laid: its root port P - b.rootPort, WGM's - where the cell under it is ground a
    // root may take or its own root already; null if it has none)
    function tapOf(rec) {
      const p = rec && rec.rootPort;
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
      return p;
    }
    // (its capital's main's tap, for an ore root: its ore goes home through it, cell by cell - no hop)
    const tapFor = (sys) => (sys.kind === 'ore' && sys.city && sys.city.main && world.buildings ? tapOf(world.buildings[sys.city.main.owner - 1]) : null);
    // (its main's own share groups on the lines - its core's, its in-riser's (pw-pipes' shareOf names:
    // c<id>, r<id>) - every one of them there FULL, off till its round opens: true)
    function mainFull(sys, kind) {
      const id = sys.city && sys.city.main && sys.city.main.owner;
      if (!id || !world.pipes || !world.pipes.lines || !PW.conduct.group) return false;
      let any = false;
      for (const line of world.pipes.lines) for (const nm of [`c${id}`, `r${id}`]) {
        const g = PW.conduct.group(world, kind, `${line.owner}:${nm}`);
        if (!g) continue;
        if (g.on) return false;
        any = true;
      }
      return any;
    }
    function takers(sys) {
      const tick = world.tick || 0;
      if (sys.sinkIn === world.conduct && tick - (sys.takersAt ?? -Infinity) < CHECK) return;
      sys.takersAt = tick;
      // (its capital's main has a tap: its root meets the tap's bore, and the field runs from the trunk's
      // takers down the in-riser and the tap into it - no junction, no takers of its own: the ore goes
      // home by plain conduction, into one side of the core's bed and out the other)
      // The tap is taken only while it carries: its foot the root's own (a root cell by P) and P in the
      // field, the trunk's takers reached down it. Short of either - the root not grown to it yet, the tap
      // cut where it crosses the line's other lanes, a building over it - today's junction carries the ore
      // home meanwhile and the root is sent to the foot again: no ore stranded in a root that leads nowhere
      // (Whether it carries is read off the field with the junction gone - with it, P is reached through
      // the root itself: taken, and TAP_JUDGE on P still not reached - the tap leads nowhere - the
      // junction again for TAP_BACK, then the tap tried again. P only: a gripping tip's cell read too gave
      // the tap up 27 times in 8 minutes on s7 - a tip's newest cell not yet in a field being filled)
      const tap = tapFor(sys), body = bodyOf(sys);
      const met = !!tap && footMet(body, tap);
      if (tap && !met && !sys.tips.some((t) => t.link && !t.done)) meetTap(sys, tap, body);
      if (met && tick >= (sys.tapBack || 0) && PW.conduct.conducts(world, tap.y * W + tap.x, conductKind(sys))) {
        const sig = `tap:${tap.x},${tap.y}`;
        if (sys.sinkSig !== sig || sys.sinkIn !== world.conduct) {
          if (sys.sinkIn !== world.conduct) sys.key = null;
          sys.sinkIn = PW.conduct.state(world);
          if (sys.key) { PW.conduct.drop(world, sys.key); sys.key = null; }
          sys.sinkSig = sig; sys.port = -1; sys.tapAt = tick;
          return;
        }
        if (tick - sys.tapAt < TAP_JUDGE || PW.conduct.distAt(world, tap.y * W + tap.x, conductKind(sys)) !== undefined) return;
        // (its main's own share groups FULL - each round's share taken, their takers out of the field
        // till the round opens again - is no dead tap: P is unreached only because nothing takes there
        // for now. The judge waits and starts over when they open. A group cut off stays on and never
        // fills, so a tap truly leading nowhere is still given up. WGM's s11 trace, PS's yes, 12-15)
        if (mainFull(sys, conductKind(sys))) { sys.tapAt = tick; return; }
        sys.tapBack = tick + TAP_BACK; stats.tapBack += 1;
      }
      const near = [];
      let end = -1, endD = Infinity;
      for (const i of body) {
        const d = Math.hypot(i % W - sys.ox, ((i / W) | 0) - sys.oy);
        if (d > ANCHOR) continue;
        near.push(i);
        if (d < endD || (d === endD && i < end)) { endD = d; end = i; }
      }
      // (the user's: every live core stays a conduit TAKER. The junction to its main's port only while
      // the line takes HM there - the port in the field, reached from a taker of the line's; a plain
      // main with no stores intake, no outpost fed on its line, has none, and its root's ore went into
      // a line that took it nowhere: the capital lab's s11, nothing home. Then taken at the core's
      // place, as with no port. Each way reads the port honestly - the root has no takers of its own
      // while joined, and is not joined while it takes)
      // (no tap standing - the decision of 12-20, the user's report: the root's end hops to the NEAREST CELL of its side's line, and
      // the ore rides the line from there - its main takes its share where the ore passes its port, the rest goes on to the capital.
      // Its main's port, 43 cells off on s7, was a taker: the ore hopped into it and was gone. The line's cell in the field, as the
      // port was: a line that takes nothing leaves the root its own takers)
      const lineCells = (n) => (sys.kind === 'ore' && world.pipes && world.pipes.laneNear ? world.pipes.laneNear(sys.side, end % W, (end / W) | 0, 'hm', ANCHOR, n) : n > 1 ? [] : -1);
      let port = end >= 0 ? lineCells(1) : -1;
      if (port >= 0 && PW.conduct.distAt(world, port, conductKind(sys)) === undefined) port = -1;
      // (WIDTH BY FLOW: its end step widened to w lanes leaves by w line cells - the nearest, as many as it has lanes - and
      // run.lanesOf(k), its lanes in order: one junction hop a lane, all under its one key - so a thick neck's outlet is as wide
      // as it is. Narrow, or neither there, the one hop)
      let pairs = null;
      if (port >= 0 && units() && sys.run && typeof sys.run.lanesOf === 'function' && sys.run.stepAt.has(end)) {
        const lanes = sys.run.lanesOf(sys.run.stepAt.get(end)) || [], ports = lanes.length > 1 ? lineCells(lanes.length).filter((p) => PW.conduct.distAt(world, p, conductKind(sys)) !== undefined) : [];
        const n = Math.min(lanes.length, ports.length);
        if (n > 1) { pairs = []; for (let q = 0; q < n; q += 1) pairs.push(lanes[q], ports[q]); }
      }
      const sig = pairs ? `ports:${pairs.join(',')}` : port >= 0 ? `port:${end}:${port}` : `${sys.oy * W + sys.ox}:${near.length}`;
      if (sys.sinkSig === sig && sys.sinkIn === world.conduct) return;
      if (sys.sinkIn !== world.conduct) sys.key = null;   // (the world's conductors made anew - a lab's reset)
      sys.sinkIn = PW.conduct.state(world);
      if (sys.key) PW.conduct.drop(world, sys.key); else sys.key = `root:${rootKeys += 1}`;
      sys.sinkSig = sig;
      sys.port = port;
      const kind = conductKind(sys);
      if (pairs) { for (let q = 0; q < pairs.length; q += 2) PW.conduct.junction(world, [bridge(sys, pairs[q], pairs[q + 1]), pairs[q + 1]], kind, sys.key); return; }
      if (port >= 0) { PW.conduct.junction(world, [bridge(sys, end, port), port], kind, sys.key); return; }
      for (const i of near) PW.conduct.sink(world, i, kind, (w, side, kd, c, amount) => credit(sys, kd, side, amount), sys.key);
    }
    // THE ROOT LAID TO ITS LINE (the user's 'have the pipes/roots seamlessly connect'; WGM's measure on 5c87d22, s7 m8-16): the hop
    // from its end to its line's cell was a jump through the ground between, 5-19 cells of soil and made ground, nothing laid along it
    // (i10ps/root-gap.js). Its conduit is laid on along the straight run from `from` to the line cell `to`, a root's 8-way step at a
    // time, through ground it may take - its own bores' rules (stepOK, lay) - till it stands beside the line or the next cell is not its
    // to take (the line's casing, another's cells, water, a tunnel); the hop then joins that cell to the line. Laid again where the hop
    // is set anew. Returns the cell the hop leaves from
    function bridge(sys, from, to) {
      const tx = to % W, ty = (to / W) | 0;
      let x = from % W, y = (from / W) | 0, last = from, laid = 0;
      for (let n = 0; n < ANCHOR * 2 && Math.max(Math.abs(tx - x), Math.abs(ty - y)) > 1; n += 1) {
        const nx = x + Math.sign(tx - x), ny = y + Math.sign(ty - y), i = ny * W + nx;
        if (!sys.cells.has(i)) {
          // (the run between two points under the ground - its end and its line, each at its own depth - is no shallower than the
          // shallower of them: the COVER rows a tip keeps under the ground are not kept along it, as at its tap's foot (atFoot) - over a
          // shallow line, 12 rows under the ground on s7, the run stood 9 short of it. Anyone's cells, a tunnel, water, a road's
          // clearance still stop it)
          const ok = stepOK(sys, nx, ny) ? lay(sys, nx, ny) : sys.run && (growable(nx, ny, -H) || ownCasing(sys, nx, ny)) && ringOK(sys, nx, ny, true) ? stampAt(sys, nx, ny) : 0;
          if (!ok) break;
          laid += 1;
        }
        x = nx; y = ny; last = i;
      }
      // (ROUND, PW.BRIDGE_ROUND - pw-root-joins s7 on WGM's lake head, 12-23: the straight run stopped at another's cell - a building's
      // pipe at 5206,921-922 lying between the neutral root's end and its line 3 rows over - and the root stood short of its line for good.
      // Stopped short, it looks for a way ROUND: a short search over the cells it may take (BRIDGE_LOOK at most, within BRIDGE_BOX of
      // the two ends) to a cell beside the line cell, and lays that way, cell by cell, by the same rules - anyone's cells still stop it)
      if (PW.BRIDGE_ROUND !== false && Math.max(Math.abs(tx - x), Math.abs(ty - y)) > 1) {
        const may = (cx, cy) => sys.cells.has(cy * W + cx) || stepOK(sys, cx, cy) || (sys.run && (growable(cx, cy, -H) || ownCasing(sys, cx, cy)));
        const bx0 = Math.min(x, tx) - BRIDGE_BOX, bx1 = Math.max(x, tx) + BRIDGE_BOX, by0 = Math.min(y, ty) - BRIDGE_BOX, by1 = Math.max(y, ty) + BRIDGE_BOX;
        const start = y * W + x, prev = new Map([[start, -1]]), queue = [start];
        let end = -1;
        for (let q = 0; q < queue.length && queue.length < BRIDGE_LOOK && end < 0; q += 1) {
          const cx = queue[q] % W, cy = (queue[q] / W) | 0;
          for (const [dx, dy] of DIRS) {
            const nx = cx + dx, ny = cy + dy, j = ny * W + nx;
            if (nx < bx0 || nx > bx1 || ny < by0 || ny > by1 || prev.has(j) || !may(nx, ny)) continue;
            prev.set(j, queue[q]); queue.push(j);
            if (Math.max(Math.abs(tx - nx), Math.abs(ty - ny)) <= 1) { end = j; break; }
          }
        }
        if (end >= 0) {
          const path = [];
          for (let i = end; i !== start; i = prev.get(i)) path.push(i);
          path.reverse();
          for (const i of path) {
            const nx = i % W, ny = (i / W) | 0;
            if (!sys.cells.has(i)) {
              const ok = stepOK(sys, nx, ny) ? lay(sys, nx, ny) : sys.run && (growable(nx, ny, -H) || ownCasing(sys, nx, ny)) && ringOK(sys, nx, ny, true) ? stampAt(sys, nx, ny) : 0;
              if (!ok) break;
              laid += 1;
            }
            last = i;
          }
          stats.bridgedRound = (stats.bridgedRound || 0) + 1;
        }
      }
      if (laid) { stats.bridged = (stats.bridged || 0) + laid; sys.bodyAt = -1; }
      return sys.cells.has(last) ? last : from;
    }
    // (room for a root to grow out from (x, y): ROOM cells it may take, joined to it)
    function roomAt(sys, x, y) {
      const start = y * W + x, seen = new Set([start]), queue = [start];
      for (let q = 0; q < queue.length && queue.length < ROOM; q += 1) {
        const cx = queue[q] % W, cy = (queue[q] / W) | 0;
        for (const [dx, dy] of DIRS) { const j = (cy + dy) * W + cx + dx; if (!seen.has(j) && stepOK(sys, cx + dx, cy + dy)) { seen.add(j); queue.push(j); } }
      }
      return queue.length >= ROOM;
    }
    // (its body: the largest piece of it, 8-joined. A line laid through its neck - the trunk wins, WGM's
    // yieldCells - leaves the cells by the core's place a piece of their own, within ANCHOR still and so
    // not cut off: the junction or the tap joined to that piece, the body's ore had no way home - the
    // capital lab, 7 cells at the tap's foot, 301 and all the HM in the body)
    function bodyOf(sys) {
      if (sys.bodyAt === world.tick && sys.bodyN === sys.cells.size) return sys.body;
      const left = new Set(sys.cells);
      let best = [];
      while (left.size) {
        const first = left.values().next().value, piece = [first];
        left.delete(first);
        for (let q = 0; q < piece.length; q += 1) for (const [dx, dy] of DIRS) { const j = piece[q] + dy * W + dx; if (left.has(j)) { left.delete(j); piece.push(j); } }
        if (piece.length > best.length) best = piece;
      }
      sys.body = new Set(best); sys.bodyAt = world.tick; sys.bodyN = sys.cells.size;
      return sys.body;
    }
    // (a cell of its body by its tap's P - one of P's eight: the conductor's neighbours - the foot met)
    const footMet = (body, p) => DIRS.some(([dx, dy]) => body.has((p.y + dy) * W + p.x + dx));
    // (a tap laid after its root formed, or laid again - WGM's, 12-12: its foot off where the root leaves,
    // and the root's cells near enough the new place that it never links back. The root grows to it: a
    // tip from its cell nearest the foot, first of its tips, on to the cell under P - the root one piece
    // all the way, the foot met only when the tip is in it. Laid first and linked back, a link boxed in
    // left the foot a lone cell by P: the tap taken, the ore stuck in the rest. The foot not to be had
    // yet, the junction carries meanwhile - see takers. A root on a tee joins through its tee, not this)
    // Its way there looked for first, out from the foot over what the root may take (REACH_LOOK cells
    // at most) to a cell of its body - through any piece of it cut off by the core's place - and the
    // tip walks it from there: s7's taps lie in a pocket between the
    // bed and the trunk's casing, no way up to them - sent blind, a tip wandered 130 cells under the
    // trunk and gave up, and again a few seconds on. No way: none sent while P stays where it is.
    function meetTap(sys, p, body) {
      if (sys.tee !== undefined || !body.size) return;
      const x = p.x, y = p.y + 1, foot = y * W + x, at = `${p.x},${p.y}`;
      if (body.has(foot) || sys.noWay === at || !stepOK(sys, x, y)) return;
      // (sent REACH_TRIES times to this P and still not there - its way refused on the way: none more)
      sys.reachTries = sys.reachAt === at ? sys.reachTries + 1 : 1; sys.reachAt = at;
      if (sys.reachTries > REACH_TRIES) { sys.noWay = at; stats.tapNoWay += 1; return; }
      const from = new Map([[foot, -1]]), queue = [foot];
      let end = -1;
      for (let q = 0; q < queue.length && queue.length < REACH_LOOK && end < 0; q += 1) {
        const i = queue[q], cx = i % W, cy = (i / W) | 0;
        for (const [dx, dy] of DIRS) {
          const j = (cy + dy) * W + cx + dx;
          if (body.has(j)) { end = j; from.set(j, i); break; }
          if (from.has(j) || !stepOK(sys, cx + dx, cy + dy)) continue;
          from.set(j, i); queue.push(j);
        }
      }
      if (end < 0) { sys.noWay = at; stats.tapNoWay += 1; return; }
      const path = [];
      for (let i = from.get(end); i !== -1; i = from.get(i)) path.push(i);
      const tip = newTip(sys, end % W, (end / W) | 0, { x, y });
      sys.tips.unshift(sys.tips.pop());
      tip.link = true; tip.reach = true; tip.path = path; tip.pathAt = 0;
      stats.relinks += 1;
    }
    // (what its tips took, into the root at a gripping tip - or, none gripping now, where it last took)
    function putIn(sys) {
      if (!sys.owed.length) return;
      const kind = conductKind(sys), at = [];
      for (const tip of sys.tips) if (tip.grip && !tip.done) at.push(tip.y * W + tip.x);
      if (!at.length && sys.lastAt !== undefined) at.push(sys.lastAt);
      for (const c of at) {
        for (let k = -1; k < DIRS.length && sys.owed.length; k += 1) {
          const i = k < 0 ? c : c + DIRS[k][1] * W + DIRS[k][0];
          if (sys.cells.has(i) && PW.conduct.inject(world, i, kind, sys.side, sys.owed[0])) { stats.put += sys.owed[0]; sys.owed.shift(); }
        }
      }
    }
    const full = (sys) => wave() && sys.owed.length >= (units() ? OWED_UNITS : OWED_MAX);
    // (ground a root may grow into: the land's own - nobody's, not a tunnel, a bore, a road or a
    // pipe, not bedrock, ore or another root - under COVER rows of it)
    const growable = (x, y, cover = COVER) => {
      if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) return false;
      const id = mat[y * W + x] & ID_MASK;
      if (!terrain[id] || id === M.BEDROCK || id === M.ORE || id === M.ROOT || id === M.PIPE || id === M.LINING || id === M.ROADBED || id === M.ASPHALT || id === M.WATER) return false;
      if (PW.getOwner(world, x, y) !== 0) return false;
      const f = PW.getFlags(world, x, y);
      if (f & (PW.FLAG.TUNNEL | (PW.FLAG.HOLLOW || 0))) return false;
      // (nor into a road tunnel's clearance - a root there would wall the army's way: WGM's)
      if (inRoadClear(x, y)) return false;
      return y >= world.groundTop[x] + cover;
    };
    const inRoadClear = (x, y) => {
      for (const rt of world.roadTunnels || []) {
        if (x < rt.a || x > rt.b || !rt.floorAt) continue;
        const fl = rt.floorAt(x);
        if (y >= fl - CLEAR_RT && y <= fl + NEAR) return true;
      }
      return false;
    };
    const costOf = (x, y) => (hardness[mat[y * W + x] & ID_MASK] >= HARD ? HARD_COST : 1);
    // One conduit (the user's, 2026-12-11: "pipes and roots merged as one thing, not two separate
    // designs" - PW.CONDUIT, WGM's pw-conduit): a root is a tendril, the conduit's thin end - a bore of
    // its kind's lane in a ring of the pipe's casing, laid a step at a time by WGM's stampStep where the
    // root laid M.ROOT. Its steering, its grip and its dying back are the root's; its cells
    // (sys.cells) are its bores. Read as a system is made: a system keeps what it was made as.
    const conduitOn = () => !!(PW.CONDUIT && PW.conduit && PW.conduit.stampStep);
    const FLAG_HOLLOW = PW.FLAG.HOLLOW || 0;
    // (a tendril's bore keeps a cell clear of what its ring may not close over - a tunnel, another
    // bore (two lanes of a kind corner to corner would be one), water (it would run into the bore), a
    // road tunnel's clearance - and its ring's top row COVER under the ground; ore beside it is its
    // casing there)
    const ringOK = (sys, x, y, foot = false) => {
      for (const [dx, dy] of DIRS) {
        const xx = x + dx, yy = y + dy, j = yy * W + xx;
        if (sys.cells.has(j)) continue;
        if (foot && (dy < 0 || PW.getOwner(world, xx, yy) !== 0)) continue;
        if (PW.getFlags(world, xx, yy) & (PW.FLAG.TUNNEL | FLAG_HOLLOW)) return false;
        if ((mat[j] & ID_MASK) === M.WATER || inRoadClear(xx, yy)) return false;
        if (!foot && yy < world.groundTop[xx] + COVER) return false;
      }
      return true;
    };
    // (the cell under its tap's P - WGM's tap: the root's bore meets the tap's channel there, the two one
    // lane. Its ring closes against P and P's jackets over it and the building's own cells by it, and it
    // lies under the works, not under open ground: no COVER rows kept. P is laid on the first solid row
    // under the bed, so the foot is often within COVER of the ground's top - kept to it, the root started
    // rows under the tap, the gap again: capital lab, groundTop 758, P 760, the root's nearest cell 6 off)
    const atFoot = (sys, x, y) => { const p = tapFor(sys); return !!p && x === p.x && y === p.y + 1; };
    // (a cell of its own casing - the ring laid round its last step, where its next step goes)
    const ownCasing = (sys, x, y) => (mat[y * W + x] & ID_MASK) === M.PIPE && PW.getOwner(world, x, y) === sys.run.owner && !sys.cells.has(y * W + x);
    const boreOK = (sys, x, y) => { const foot = atFoot(sys, x, y); return (growable(x, y, foot ? -H : COVER) || ownCasing(sys, x, y)) && ringOK(sys, x, y, foot); };
    // (a tendril's step: its bore - and the ring round it - laid, and the conductor told. Its cost the
    // ground the bore took, as a root's - the ground under its own casing as it was before the ring
    // took it, remembered as the ring is laid: a tendril is as slow through stone as a root. 0: refused)
    function stampAt(sys, x, y) {
      const i = y * W + x;
      if (sys.cells.has(i)) return 1;
      const cost = sys.under.get(i) ?? costOf(x, y);
      const ring = [];
      for (const [dx, dy] of DIRS) { const j = i + dy * W + dx; if (!sys.under.has(j) && PW.getOwner(world, x + dx, y + dy) === 0) ring.push(j, costOf(x + dx, y + dy)); }
      if (!PW.conduit.stampStep(world, sys.run, x, y).cost) return 0;
      for (let k = 0; k < ring.length; k += 2) if ((mat[ring[k]] & ID_MASK) === M.PIPE) sys.under.set(ring[k], ring[k + 1]);
      sys.under.delete(i);
      sys.cells.add(i);
      cellSys.set(i, sys);
      return cost;
    }
    // (a bore lost - blown away, filled, its lane gone: WGM's cutStep; and a step taken up - its bore's
    // lane off (the conductor hands what is in it on, or spills it), the bore filled, the casing no
    // other bore of it holds: removeStep - the conductor mended where they were)
    const boreLost = (sys, i) => { const k = sys.run.stepAt.get(i); return k === undefined || PW.conduit.cutStep(world, sys.run, k); };
    function unlay(sys, i) {
      const k = sys.run.stepAt.get(i);
      if (k === undefined) return [];
      const x = i % W, y = (i / W) | 0;
      // (a bore lost but its lane left - its cell filled, not its own any more: the lane off here, and the
      // conductor told, as removeStep tells it of what it takes)
      const lane = PW.laneAt(world, x, y) === PW.conduit.KINDS.indexOf(sys.run.kind) + 1;
      if (lane) PW.setLane(world, x, y, 0);
      const gone = PW.conduit.removeStep(world, sys.run, k);
      sys.body.delete(i);
      for (const c of gone) sys.under.delete(c);
      if (lane && !gone.includes(i) && wave()) PW.conduct.dirty(world, conductKind(sys), [i]);
      return gone;
    }
    function runFor(sys) {
      if (!sys.run) { sys.run = PW.conduit.run({ kind: conductKind(sys), side: sys.side, width: 1 }); sys.body = new Set(); sys.under = new Map(); }
      return sys.run;
    }
    // (where a tip may step: ground it may take, or its own root - a root is laid three across about
    // its tip, so the cells round the tip are root already. What a step costs is the ground it lays
    // anew: see lay)
    const stepOK = (sys, x, y) => (sys.run ? boreOK(sys, x, y) : growable(x, y, atFoot(sys, x, y) ? -H : COVER)) || sys.cells.has(y * W + x);
    // (lay the root's cells: three across, about the centre cell - HALF either side - only into ground it
    // may take. Its cost: the hardest ground it took - a cell's growth if it took none)
    function lay(sys, cx, cy) {
      if (sys.run) return boreOK(sys, cx, cy) || sys.cells.has(cy * W + cx) ? stampAt(sys, cx, cy) : 0;
      let cost = 1;
      const laid = wave() ? [] : null;
      for (let dy = -HALF; dy <= HALF; dy += 1) for (let dx = -HALF; dx <= HALF; dx += 1) {
        const x = cx + dx, y = cy + dy;
        if (!growable(x, y)) continue;
        cost = Math.max(cost, costOf(x, y));
        PW.set(world, x, y, M.ROOT | (PW.hash2(x, y) & 3) << 6, { quiet: true });
        sys.cells.add(y * W + x);
        cellSys.set(y * W + x, sys);
        if (laid) laid.push(y * W + x);
      }
      // (the conductor grown on: its steps to the core at once)
      if (laid && laid.length) PW.conduct.grew(world, laid, conductKind(sys));
      return cost;
    }
    // (the ore bodies of the map, as the generator laid them: what is left of each)
    const nodes = () => (world.layout && world.layout.nodes) || [];
    // (what is left of a mark: an ore body's ore; a lake, 1 while it holds water over its middle)
    const leftOf = (n) => (n.lake ? (wet(n.lake) ? 1 : 0) : n.rootLeft === undefined ? (n.amount || 0) : n.rootLeft);
    // (the lakes of the map, as the generator laid them - a water tip's marks: the point under its
    // middle, under its bed; one mark a lake, kept, its point read again as the water falls. Water
    // ends the sky - pw-core's skyline - so a lake's ground line is its water's top)
    const lakes = () => (world.layout && world.layout.lakes) || [];
    const midOf = (l) => Math.max(0, Math.min(W - 1, Math.round(l.x)));
    const wet = (l) => { const x = midOf(l), y = world.groundTop[x]; return y > 0 && y < H && (mat[y * W + x] & ID_MASK) === M.WATER; };
    const lakeMarks = new Map();
    const markOf = (l) => {
      let t = lakeMarks.get(l);
      if (!t) lakeMarks.set(l, (t = { lake: l, x: 0, y: 0 }));
      t.x = midOf(l);
      let bed = world.groundTop[t.x];
      while (bed < H - 2 && (mat[bed * W + t.x] & ID_MASK) === M.WATER) bed += 1;
      t.y = Math.max(bed + 1, world.groundTop[t.x] + COVER);
      return t;
    };
    // (the nearest lake holding water for a tip at (x, y), within WATER_SENSE, not drunk from by
    // LAKE_GRIP tips already)
    function lakeFor(x, y) {
      let best = null, bd = Infinity;
      for (const l of lakes()) {
        if (!wet(l)) continue;
        const t = markOf(l);
        if ((grips.get(t) || 0) >= LAKE_GRIP) continue;
        const d = Math.hypot(t.x - x, t.y - y);
        if (d <= WATER_SENSE && d < bd) { bd = d; best = t; }
      }
      return best;
    }
    // (a water cell within r of (x, y), nearest first - or null)
    function waterNear(x, y, r) {
      let best = null, bd = Infinity;
      for (let dy = -r; dy <= r; dy += 1) for (let dx = -r; dx <= r; dx += 1) {
        const wx = x + dx, wy = y + dy;
        if (wx < 1 || wy < 1 || wx >= W - 1 || wy >= H - 1 || (mat[wy * W + wx] & ID_MASK) !== M.WATER) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = [wx, wy]; }
      }
      return best;
    }
    // (by the system's kind: its next mark from (x, y); what of the mark a tip at (x, y) may grip; how
    // many tips may grip one)
    const aimFor = (sys, x, y) => (sys.kind === 'water' ? lakeFor(x, y) : targetFor(x, y, sys));
    // (a tip boxed in or given up on its way to body n: n not aimed at again by its core's roots a while -
    // every tip aimed at the same biggest body out of reach, was boxed in and left its whole way a dead
    // end, and the capital's roots grew no more all match: s7's right capital, round 2)
    const missed = (sys, tip) => { if (tip.target && !tip.link && !tip.target.lake) (sys.miss || (sys.miss = new Map())).set(tip.target, (world.tick || 0) + MISS_FOR); };
    const inReach = (sys, n, x, y) => (sys.kind === 'water' ? waterNear(x, y, WATER_REACH) : oreNear(n, x, y, REACH));
    const gripMax = (n) => (n.lake ? LAKE_GRIP : GRIP_MAX);
    // (the best body for a tip at (x, y) to go for: the most ore for the way to it, within SENSE,
    // not gripped by GRIP_MAX tips already)
    // (the user's, 12-12, with WIDTH BY FLOW: ore roots join the trunk at the NODE nearest the ore - a
    // body is its own side's nearest sprouting node's to root to - a capital's or a population city's
    // main core (WGM's sprouters; a junction node's when they come) - not every node's in SENSE of it:
    // its ore goes into the trunk nearest where it was mined)
    function nearestNode(n, side) {
      let best = null, bd = Infinity;
      for (const s of systems) {
        if (s.kind !== 'ore' || s.side !== side || fallen(s)) continue;
        const d = Math.hypot(n.x - s.ox, n.y - s.oy);
        if (d < bd || (d === bd && best && s.city.id < best.city.id)) { bd = d; best = s; }
      }
      return best;
    }
    function targetFor(x, y, sys) {
      let best = null, score = 0;
      const now = world.tick || 0;
      for (const n of nodes()) {
        if (leftOf(n) <= 0 || (grips.get(n) || 0) >= GRIP_MAX) continue;
        if (sys && sys.miss && (sys.miss.get(n) ?? -1) > now) continue;
        if (units() && sys && nearestNode(n, sys.side) !== sys) continue;
        const d = Math.hypot(n.x - x, n.y - y);
        if (d > SENSE) continue;
        const s = leftOf(n) / (d + FAR);
        if (s > score) { score = s; best = n; }
      }
      return best;
    }
    // (an ore cell of body n within r of (x, y), nearest first - or null)
    function oreNear(n, x, y, r) {
      let best = null, bd = Infinity;
      for (let dy = -r; dy <= r; dy += 1) for (let dx = -r; dx <= r; dx += 1) {
        const ox = x + dx, oy = y + dy;
        if (ox < 1 || oy < 1 || ox >= W - 1 || oy >= H - 1) continue;
        if ((mat[oy * W + ox] & ID_MASK) !== M.ORE) continue;
        if (n && (ox < n.box.x0 - BOX_PAD || ox > n.box.x1 + BOX_PAD || oy < n.box.y0 - BOX_PAD || oy > n.box.y1 + BOX_PAD)) continue;
        const d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = [ox, oy]; }
      }
      return best;
    }
    const enemyNear = (side, x, y) => {
      for (const k of ['troops', 'tanks', 'mechs', 'jets']) for (const u of world[k] || []) {
        if (u.dead || !u.side || u.side === side) continue;
        // (its side holds the ground there: no enemy over it, along the land - however deep the root)
        if (Math.abs(u.x - x) < ENEMY_NEAR) return true;
      }
      return false;
    };
    function newTip(sys, x, y, target) {
      const tip = { x, y, x0: x, y0: y, target, grip: null, timer: 0, best: target ? Math.hypot(target.x - x, target.y - y) : Infinity, since: 0, steps: 0, done: false, visited: new Set(), neck: 0, link: false, own: new Set() };
      sys.tips.push(tip);
      return tip;
    }
    // (a link from (x, y) back to the root's cell `to`: the cells laid where it starts its own, not the
    // root it is to join. First of its tips - the growth shared round them in order, and a root's tips
    // reaching for ore always have a step to take: last, it would never be reached)
    function linkTip(sys, x, y, to) {
      const tip = newTip(sys, x, y, { x: to % W, y: (to / W) | 0 });
      sys.tips.unshift(sys.tips.pop());
      tip.link = true;
      for (let dy = -HALF; dy <= HALF; dy += 1) for (let dx = -HALF; dx <= HALF; dx += 1) tip.own.add((y + dy) * W + x + dx);
      stats.relinks += 1;
      return tip;
    }
    // (where a city's roots start: the first cell of the land's own under its main core - under the
    // vault and the building's footings; found again each look, as the core moves when the city
    // re-seats its main on an age-up - WGM's seatChain)
    function originOf(city, sys) {
      const rec = city.main && world.buildings ? world.buildings[city.main.owner - 1] : null;
      if (!rec || !rec.cores || !rec.cores.length) return null;
      return originUnder(rec, sys);
    }
    // (under a building: its core's, or - a farm with none recorded - its body's middle)
    function originUnder(rec, sys) {
      if (!rec || rec.underConstruction) return null;
      // (the user's, 12-12: no gap between a core and its root, the cargo seen going in one side of the
      // node and out the other. A building with a TAP - WGM's: a one-lane HM conduit of its own from its
      // root port P, up through its footings and its core's bed, into its main's in-riser - roots from
      // under P: the root's bore meets the tap's, and what it carries goes home through the tap cell by
      // cell. With none, below its lines and footings as before - see takers. And so too for a root with
      // no way up to its tap's foot (meetTap): P in the pocket over a bundle the next lines warn of, the
      // root's place kept where its root is)
      const tap = tapOf(rec);
      if (tap && !(sys && sys.noWay === `${tap.x},${tap.y}`)) return [tap.x, tap.y + 1];
      const core = rec.cores && rec.cores.length ? rec.cores.find((k) => k.vault) || rec.cores[0] : null;
      if (!core && !rec.body) return null;
      const ox = Math.round(core ? (core.vault ? (core.vault.x0 + core.vault.x1) / 2 : core.x) : (rec.body.left + rec.body.right) / 2);
      let oy = Math.round(core ? (core.vault ? core.vault.bottom + 1 : core.y + DROP) : (rec.ground ?? rec.body.bottom) + 1);
      // (below the supply lines under it - a bundle under the street, the casing round its core - and
      // below its building's footings: a pocket of ground between the vault and a bundle, or between
      // the vault's slab and a grade beam under it (?scale=2: one row of soil between them, the piles
      // closing it), would fence the roots in for good, as a root never breaks a pipe nor anyone's
      // cell. The deepest line or owned cell within LINES rows, and the ground under it)
      for (let k = 0, top = oy; k < LINES; k += 1) {
        const y = top + k;
        if (y >= H - 2) break;
        if ((mat[y * W + ox] & ID_MASK) === M.PIPE || (PW.getFlags(world, ox, y) & (PW.FLAG.HOLLOW || 0)) || PW.getOwner(world, ox, y) !== 0) oy = y + 1;
      }
      for (let k = 0; k < DOWN && !growable(ox, oy); k += 1) oy += 1;
      return growable(ox, oy) ? [ox, oy] : null;
    }
    // (ROOM cells of the land's own joined to (x, y) - roomAt's, asked where there is no root yet: see
    // sprout's start again)
    function roomy(x, y) {
      if (!growable(x, y)) return false;
      const start = y * W + x, seen = new Set([start]), queue = [start];
      for (let q = 0; q < queue.length && queue.length < ROOM; q += 1) {
        const cx = queue[q] % W, cy = (queue[q] / W) | 0;
        for (const [dx, dy] of DIRS) { const j = (cy + dy) * W + cx + dx; if (!seen.has(j) && growable(cx + dx, cy + dy)) { seen.add(j); queue.push(j); } }
      }
      return queue.length >= ROOM;
    }
    // (the capitals standing - a match's left and right, the lab's own, and the neutral towns' (the
    // user's, 2026-12-03: "neutrals' main buildings have their own roots") - one system of roots each,
    // from its main core; a neutral's HM goes to the neutral side's stock where there is one)
    function adopt() {
      const G = world.capitalGrowth;
      if (!G || !G.cities) return;
      for (const city of G.cities) {
        if (city.fallen || city.kind !== 'capital') continue;
        if (systems.some((s) => s.city === city)) continue;
        const o = originOf(city);
        if (!o) continue;
        const [ox, oy] = o;
        const sys = { kind: 'ore', city, side: city.faction || 'neutral', ox, oy, cells: new Set(), tips: [], budget: 0, dying: [], dyingSet: new Set(), owed: [], life: new Map(), lastCheck: world.tick || 0, linkSince: -1 };
        start(sys);
      }
      // (2d's tee nodes behind their own switch, PW.FLOW_TEES: with roots of their own a side mined far
      // more - s7/s3/s11 at minute 20, ore +11 to +58%, HM +30 to +137%, no shared tip allowance holding
      // it - till a tee is a port only: WGM's board ruling of 12-15)
      if (units() && PW.FLOW_TEES) { teeForOre(); adoptJunctions(); }
    }
    // (WIDTH BY FLOW 2d, the contract with WGM: an ore body with ore left that no sprouting node of a side
    // is in SENSE of is given a node on that side's trunk nearest it - world.pipes.teeNode(side, x), a
    // junction record with its own small core, its root port the tee's mouth: adopted below as any
    // junction. Its ore then goes into the trunk where it was mined, not round by a far capital. Asked
    // again for that body and side only TEE_AGAIN on - refused (no trunk in reach, no room under it) it
    // is not asked every look)
    // (along the trunk: a node is near a body when it is within SENSE across - the body's depth is the
    // tendril's to reach. Read in the round, a node under the trunk was never near the deep bodies, and
    // each asked for its own: 134 tees on s7 in the first minute, 58 with one a look. And one new node a
    // side every TEE_PACE at most, none across SENSE of another of its side's nodes)
    const TEE_AGAIN = 1800, TEE_PACE = 600;
    const teeAsked = new Map(), teeAt = new Map();
    function teeForOre() {
      const P = world.pipes;
      if (!P || !P.teeNode) return;
      const sides = new Set(systems.filter((s) => s.kind === 'ore' && s.side !== 'neutral' && !fallen(s)).map((s) => s.side));
      const now = world.tick || 0;
      for (const side of sides) {
        if (now < (teeAt.get(side) ?? -Infinity)) continue;
        const near = (x) => systems.some((s) => s.kind === 'ore' && s.side === side && !fallen(s) && Math.abs(x - s.ox) <= SENSE)
          || (world.buildings || []).some((b) => b && b.junction && !b.ruined && b.side === side && b.rootPort && Math.abs(x - b.rootPort.x) <= SENSE);
        for (const n of nodes()) {
          if (n.lake || leftOf(n) <= 0 || near(n.x)) continue;
          const key = `${side}:${Math.round(n.x)},${Math.round(n.y)}`;
          if (now < (teeAsked.get(key) ?? -Infinity)) continue;
          teeAsked.set(key, now + TEE_AGAIN);
          if (P.teeNode(side, Math.round(n.x))) { stats.teeNodes = (stats.teeNodes || 0) + 1; teeAt.set(side, now + TEE_PACE); break; }
        }
      }
    }
    // (WIDTH BY FLOW: a JUNCTION node - WGM's tee-node, a record with junction true, a small core of its
    // own and its root port under the tee - sprouts roots as a capital's main does: one system each, its
    // node's stand-in city (its own main, its side, level 1), fallen with its record. Made, aimed and
    // tapped as any node - see nearestNode and tapFor)
    const junctionCity = new Map();
    function adoptJunctions() {
      for (const b of world.buildings || []) {
        if (!b || b.junction !== true || b.ruined || junctionCity.has(b.id)) continue;
        const side = b.faction || b.side || 'neutral';
        const city = { id: 100000 + b.id, kind: 'junction', main: { owner: b.id }, level: 1, faction: side, get fallen() { const r = (world.buildings || [])[b.id - 1]; return !r || r !== b || !!b.ruined; } };
        const o = originUnder(b);
        if (!o) continue;
        junctionCity.set(b.id, city);
        const sys = { kind: 'ore', city, side, ox: o[0], oy: o[1], cells: new Set(), tips: [], budget: 0, dying: [], dyingSet: new Set(), owed: [], life: new Map(), lastCheck: world.tick || 0, linkSince: -1 };
        start(sys);
      }
    }
    // (a tendril - a system made under PW.CONDUIT - is grown by the growers' driver, pw-grower: its tips
    // the fronts, its bores the steps, its core's place its node's; what is its own - where it goes,
    // its grip, its drinking and carrying, its look - it gives the driver)
    function asGrower(sys) {
      sys.grower = PW.growers.create(world).add({
        kind: 'tendril', side: sys.side, rate: GROW, steps: sys.cells, dying: sys.dying, dyingSet: sys.dyingSet,
        alive: () => !fallen(sys),
        fronts: () => sys.tips.filter((t) => !t.done && !t.grip),
        growing: (t) => !t.done && !t.grip,
        steer: (t) => steerTip(sys, t),
        stamp: (s) => lay(sys, s.x, s.y),
        onStep: (t, s) => advanceTip(sys, t, s),
        refused: (t, s) => refuseTip(sys, t, s),
        ok: (i) => !boreLost(sys, i),
        unstamp: (i, why) => {
          if (cellSys.get(i) === sys) cellSys.delete(i);
          const gone = unlay(sys, i);
          // (faded - unused, the user's 12-12: its cells given back to the ground as the ground round them
          // is, no scar - WGM's natural fill, PW.conduit.naturalFill, where it is in. And DIED - its node gone,
          // its town fallen: as unused as a faded one, given back the same way. Left as unlay leaves it, a dead
          // root's casing came down as loose stone with its bore's air in it: s7's neutral town's ore root,
          // 642 cells in a 170-wide band through the inner right mountain's east flank, went loose at minute
          // 10.75, slid into its own bore, broke into the water pocket 40 rows under it and drained it - the
          // flank sank 35 rows across the armies' crossing (WGM's reach census, 12-20). Lost - a blast's, a
          // work's - stays as it is: something else took it)
          if ((why === 'faded' || why === 'died') && gone.length && PW.conduit.naturalFill) PW.conduit.naturalFill(world, gone);
          stats[why === 'died' ? 'died' : why === 'faded' ? 'faded' : 'lost'] += 1;
        },
        kept: () => keptOf(sys),
        near: (i) => servedNear(sys, i),
        rooted: () => (sys.tee !== undefined ? teeRooted(sys) : rootedOf(sys, world.tick || 0)),
        origin: () => [sys.ox, sys.oy],
        onCut: (reached) => cutTips(sys, reached),
        onNodeDead: () => nodeGone(sys),
        repair: () => sprout(sys),
        work: (dt) => {
          for (const tip of sys.tips) if (tip.grip && !tip.done) harvest(sys, tip, dt);
          if (wave()) { if (sys.tee === undefined) takers(sys); putIn(sys); }
          if (units() && (world.tick || 0) % CROWD_EVERY === 0) crowding(sys);
          sys.tips = sys.tips.filter((t) => !t.done || t.grip);
        },
        settle: () => {
          if (sys.kind === 'water') sys.watered = sys.tips.some((t) => t.grip && !t.done);
          if ((world.tick || 0) % LIFE_EVERY === 0) life(sys);
        },
      });
    }
    // (how crowded each of a tendril's steps is: the share of the time its bore holds cargo - looked at
    // every CROWD_EVERY ticks, an average over CROWD_TIME - sys.crowd, by step. A lane at what it can
    // carry is near always full; CROWDED of the time and over, it is to thicken - see the plan)
    // (CROWDED 0.6 -> 0.42, the user's 12-21 go: e420267's conduction fix took the stale-distance holds out of the lanes - half the 'held'
    // was artificial, and the roots' busiest steps fell from 0.95 of the time occupied to about 0.5 with the same cargo delivered. Measured
    // on the roots mark's world, 10 min: s7 44 wide steps (43 before the fix), s11 none (none before); s3 none - its old 35 came from the
    // stale holds (7.2 M held against 1.9 M now) and no value near this one brings it back without doubling s7's)
    const CROWD_EVERY = 60, CROWD_TIME = 20, CROWDED = 0.42;
    function crowding(sys) {
      const s = world.conduct, crowd = sys.crowd || (sys.crowd = new Map()), a = CROWD_EVERY / 60 / CROWD_TIME;
      const held = new Set();
      if (s && s.occ && s.occ.size) for (const i of s.occ.keys()) if (sys.cells.has(i)) held.add(i);
      let over = 0;
      for (const i of sys.cells) {
        const c = (crowd.get(i) || 0) * (1 - a) + (held.has(i) ? a : 0);
        if (c < 1e-3) crowd.delete(i); else crowd.set(i, c);
        if (c >= CROWDED) over += 1;
      }
      for (const i of crowd.keys()) if (!sys.cells.has(i)) crowd.delete(i);
      sys.crowded = over;
      if (over) thicken(sys);
    }
    // WIDTH BY FLOW, step 2: a crowded stretch thickens - a lane more, up to WIDE_MAX, WIDEN_EVERY steps a
    // look at most, from its core's end out: a step widens only beside one nearer its core already as
    // wide as it is to be (or the end nearest its core), so the root thickens from its base, the way the
    // flow builds up. WGM's run.widen(world, k, w) lays the ring and lanes about the standing bore, never
    // clearing a lane cell - false, blocked: tried again next look. sys.wide: a step's width (1 left out).
    const WIDE_MAX = 3, WIDEN_EVERY = 2;
    function thicken(sys) {
      const run = sys.run;
      if (!run || typeof run.widen !== 'function') return;
      const wide = sys.wide || (sys.wide = new Map()), widthOf = (i) => wide.get(i) || 1;
      // (its steps' distance along it from its end by its core - the cell its cargo leaves it by)
      let end = -1, ed = Infinity;
      for (const i of sys.cells) { const e = Math.hypot(i % W - sys.ox, ((i / W) | 0) - sys.oy); if (e < ed || (e === ed && i < end)) { ed = e; end = i; } }
      if (end < 0) return;
      const along = new Map([[end, 0]]), order = [end];
      for (let q = 0; q < order.length; q += 1) for (const [dx, dy] of DIRS) { const j = order[q] + dy * W + dx; if (sys.cells.has(j) && !along.has(j)) { along.set(j, along.get(order[q]) + 1); order.push(j); } }
      const d = (i) => along.get(i) ?? Infinity;
      const want = [];
      for (const [i, c] of sys.crowd) if (c >= CROWDED && widthOf(i) < WIDE_MAX && run.stepAt.has(i) && along.has(i)) want.push(i);
      want.sort((a, b) => d(a) - d(b) || a - b);
      let n = 0;
      for (const i of want) {
        if (n >= WIDEN_EVERY) break;
        const w = widthOf(i) + 1;
        let base = i === end;
        for (let k = 0; k < DIRS.length && !base; k += 1) { const j = i + DIRS[k][1] * W + DIRS[k][0]; if (sys.cells.has(j) && d(j) < d(i) && widthOf(j) >= w) base = true; }
        if (!base) continue;
        if (!run.widen(world, run.stepAt.get(i), w)) continue;
        wide.set(i, w);
        stats.widened += 1;
        n += 1;
      }
    }
    // (what of a tendril stands, unused roots fading - see pw-grower's fade: its live tips, growing or
    // gripping; its tee; where what it took and has not yet put in goes in; a step holding cargo)
    function keptOf(sys) {
      const out = [];
      for (const t of sys.tips) if (!t.done) out.push(t.y * W + t.x);
      if (sys.tee !== undefined) out.push(sys.tee);
      if (sys.owed.length && sys.lastAt !== undefined) out.push(sys.lastAt);
      const s = world.conduct;
      if (s && s.occ && s.occ.size) for (const i of s.occ.keys()) if (sys.cells.has(i)) out.push(i);
      return out;
    }
    // (step i lies by what it serves, still to be had: within SERVED of an ore body with ore left - by the
    // generator's record of it, not the ore standing as casing about its bores - or, a farm's, a lake's
    // water. Its own name: as NEAR it hid the module's NEAR from all of createRoots - a road tunnel's
    // clearance and a link's join read 16 for 2)
    const SERVED = sci(16);
    function servedNear(sys, i) {
      const x = i % W, y = (i / W) | 0;
      if (sys.kind === 'water') return !!waterNear(x, y, SERVED);
      for (const n of nodes()) {
        if (!n.box || leftOf(n) <= 0) continue;
        if (x >= n.box.x0 - SERVED && x <= n.box.x1 + SERVED && y >= n.box.y0 - SERVED && y <= n.box.y1 + SERVED) return true;
      }
      return false;
    }
    // (a teed tendril joins its node through its tee: the tee step, while it stands - its core's place read
    // again as the core moves; the tee lost, all of it let go, and the next sprout asks for a tee again)
    function teeRooted(sys) {
      const o = originOfSys(sys);
      if (o) { sys.ox = o[0]; sys.oy = o[1]; }
      return sys.cells.has(sys.tee) ? [sys.tee] : [];
    }
    // (its home gone: its tips with it, its takers dropped - what it carries waits in it and is handed on
    // or spills as it dies back; what it had not put in yet, spilled now)
    function nodeGone(sys) {
      sys.watered = false;
      for (const t of sys.tips) { release(t); t.done = true; }
      if (sys.key && PW.conduct) { PW.conduct.drop(world, sys.key); sys.key = null; sys.sinkSig = ''; }
      for (const a of sys.owed) stats.spilled += a;
      sys.owed.length = 0;
    }
    // (a new system: its first cell and its first tip, down its neck - a tendril's run made, its first
    // bore the first cell under its origin its ring may close round)
    function start(sys) {
      systems.push(sys);
      // (its tap's foot in a pocket - over a bundle, between footings - no room to grow out of it: its
      // place under its core instead, as meetTap finds for a root already standing)
      const tap = tapFor(sys);
      if (tap && sys.ox === tap.x && sys.oy === tap.y + 1 && !roomAt(sys, sys.ox, sys.oy)) {
        sys.noWay = `${tap.x},${tap.y}`; stats.tapNoWay += 1;
        const o = originOfSys(sys);
        if (o) { sys.ox = o[0]; sys.oy = o[1]; }
      }
      let sx = sys.ox, sy = sys.oy;
      if (conduitOn()) {
        runFor(sys); asGrower(sys);
        const tee = teeFor(sys);
        // (its first step under the tee's mouth - refused there, its start under the core as before)
        if (tee >= 0 && stampAt(sys, tee % W, (tee / W) | 0)) { sys.tee = tee; sx = tee % W; sy = (tee / W) | 0; }
        else { for (let k = 0; k < DOWN && !boreOK(sys, sys.ox, sys.oy); k += 1) sys.oy += 1; sx = sys.ox; sy = sys.oy; }
      }
      if (sys.tee === undefined) lay(sys, sx, sy);
      const tip = newTip(sys, sx, sy, null);
      tip.neck = NECK;
    }
    // (the user's, 12-11: roots and pipes FUNCTION as one whole, like a real root - a capital's ore tendril
    // branches off its side's trunk at a TEE, WGM's pipes.tee: the fitting every branch of the pipes has,
    // its mouth opened under the trunk, the tendril's first step laid under it - bore to bore; its ore into
    // the trunk's HM lane as a pump's water goes, no junction of its own at the core, no takers of its own.
    // No line near: its start under the core and its takers there, as before. -1: none)
    function teeFor(sys) {
      // (a capital's ore only: a farm's water is its own - its takers at the farm's core, its watered rule
      // reading them - WGM's 12-11)
      if (sys.kind !== 'ore') return -1;
      const building = sys.city && sys.city.main && sys.city.main.owner;
      // (behind PW.CONDUIT_TEE, off: with the tees the water the lines deliver fell by a fifth to a third on s7
      // and s11, minutes 10-20 - WGM's to look at; flags=CONDUIT_TEE:1 to try them)
      if (!PW.CONDUIT_TEE || !building || !world.pipes || !world.pipes.tee) return -1;
      // (a tee with no room under it - another line, another run or a building close below: WGM's teeRoom -
      // is none, and the start is under the core as before: a tendril hung between two lines boxed itself in)
      const t = world.pipes.tee(sys.side, sys.ox, conductKind(sys), building);
      if (!t || !(t.cell >= 0)) return -1;
      // (its mouth joined to the riser's lane over it - else the cargo would have no way on: no tee)
      const lane = PW.conduit.KINDS.indexOf(conductKind(sys)) + 1, m = t.mouth ?? t.cell - W;
      return PW.laneAt(world, m % W, ((m / W) | 0) - 1) === lane ? t.cell : -1;
    }
    // (the farms with no water in reach - WGM's stepWells found none: no lake by it, no aquifer under it
    // - one system of water roots each, from under its core)
    function adoptFarms() {
      const wells = world.wells;
      if (!wells) return;
      for (const b of world.buildings || []) {
        if (!b || b.type !== 'farm' || !b.body || b.dismantled || b.ruined) continue;
        const w = wells.get(b.id);
        if (!w || w.by !== 'none' || systems.some((s) => s.farm === b)) continue;
        const o = originUnder(b);
        if (!o) continue;
        const [ox, oy] = o;
        const sys = { kind: 'water', farm: b, city: null, side: b.faction ?? b.side ?? 'neutral', ox, oy, cells: new Set(), tips: [], budget: 0, dying: [], dyingSet: new Set(), owed: [], life: new Map(), lastCheck: world.tick || 0, linkSince: -1, watered: false };
        start(sys);
      }
    }
    // (a system's home gone: its capital fallen; its farm ruined, taken down or no longer the map's)
    const fallen = (sys) => (sys.kind === 'water' ? !sys.farm.body || sys.farm.dismantled || sys.farm.ruined || (world.buildings || [])[sys.farm.id - 1] !== sys.farm : sys.city.fallen);
    const originOfSys = (sys) => (sys.kind === 'water' ? originUnder(sys.farm, sys) : originOf(sys.city, sys));
    // One step of a growing tip: down its neck first, then to its body's ore - the way that comes
    // nearest, the way it was going on a tie; held up (STUCK steps no nearer), it feels its way round
    // what is in its way, never back over its own path; GIVE_UP steps without nearing, it stops.
    // Returns the step's cost, or 0 if it could not move. (Its parts - where it goes, and how the tip
    // moves on - apart, for the growers' driver: see pw-grower)
    function grow(sys, tip) {
      const s = steerTip(sys, tip);
      if (!s) return 0;
      const c = lay(sys, s.x, s.y);
      if (!c) { refuseTip(sys, tip, s); return 0; }
      advanceTip(sys, tip, s);
      return c;
    }
    // (where it goes next - null: nowhere this time, its target or its grip changed)
    function steerTip(sys, tip) {
      if (tip.neck > 0) {
        const y = tip.y + 1;
        if (!stepOK(sys, tip.x, y)) { tip.neck = 0; return null; }
        return { x: tip.x, y, neck: true };
      }
      // (a link: back to its roots from the core's new place - joined once it lies beside them; one out
      // to a tap's foot - there once it is in it)
      if (tip.reach) {
        const i = tip.path[tip.pathAt];
        if ((tip.x === tip.target.x && tip.y === tip.target.y) || i === undefined || tip.since > GIVE_UP) { tip.done = true; return null; }
        return { x: i % W, y: (i / W) | 0, tx: tip.target.x, ty: tip.target.y };
      }
      if (tip.link) {
        for (let dy = -NEAR; dy <= NEAR; dy += 1) for (let dx = -NEAR; dx <= NEAR; dx += 1) {
          const i = (tip.y + dy) * W + tip.x + dx;
          if (sys.cells.has(i) && Math.hypot(i % W - tip.target.x, ((i / W) | 0) - tip.target.y) > 0 && !tip.own.has(i)) { tip.done = true; return null; }
        }
      }
      const n = tip.target;
      if (!tip.link && (!n || leftOf(n) <= 0)) { tip.target = aimFor(sys, tip.x, tip.y); if (!tip.target) { tip.done = true; return null; } tip.best = Math.hypot(tip.target.x - tip.x, tip.target.y - tip.y); tip.since = 0; return null; }
      // (near enough its ore - or its lake's water: it grips the body, if the body has room for another tip)
      if (!tip.link && inReach(sys, n, tip.x, tip.y)) {
        if ((grips.get(n) || 0) < gripMax(n)) { tip.grip = n; grips.set(n, (grips.get(n) || 0) + 1); tip.timer = 0; return null; }
        tip.target = null; return null;
      }
      let tx = n.x, ty = n.y;
      // (a water tip: down to WATER_RUN under the ground where it is, and on at that depth to under its
      // lake's near shore - then up under the bed. Its best reckoned afresh when it turns up)
      if (n.lake) {
        const half = Math.max(1, Math.round(n.lake.half || 0)), edge = Math.max(0, Math.min(W - 1, Math.round(n.x + (Math.sign(tip.x - n.x) || 1) * half)));
        const under = Math.abs(tip.x - n.x) <= half;
        if (!under) { tx = edge; ty = Math.max(n.y, world.groundTop[Math.max(0, Math.min(W - 1, tip.x))] + WATER_RUN); }
        if (tip.under !== under) { tip.under = under; tip.best = Math.hypot(tx - tip.x, ty - tip.y); tip.since = 0; }
      }
      const wander = tip.since >= STUCK;
      let bx = 0, by = 0, bd = Infinity;
      for (const [dx, dy] of DIRS) {
        const x = tip.x + dx, y = tip.y + dy;
        if (!stepOK(sys, x, y) || tip.visited.has(y * W + x)) continue;
        const d = Math.hypot(tx - x, ty - y) + (wander ? (PW.hash3(x, y, tip.steps) & 15) : 0);
        if (d < bd) { bd = d; bx = x; by = y; }
      }
      // (boxed in - its own way back the only way: the cells it walked are a dead end, and the next tip
      // sprouts elsewhere - see sprout)
      if (bd === Infinity) { tip.done = true; missed(sys, tip); const dead = sys.dead || (sys.dead = new Set()); dead.add(tip.y0 * W + tip.x0); for (const i of tip.visited) dead.add(i); return null; }
      return { x: bx, y: by, tx, ty };
    }
    // (its step refused - the conduit would not lay its bore there: that way closed to it)
    function refuseTip(sys, tip, s) { if (s.neck) tip.neck = 0; else { tip.visited.add(s.y * W + s.x); tip.since += 1; } }
    // (the tip moved on to its step)
    function advanceTip(sys, tip, s) {
      if (s.neck) {
        tip.y = s.y; tip.neck -= 1;
        if (tip.neck === 0) { tip.target = aimFor(sys, tip.x, tip.y); if (!tip.target) tip.done = true; else tip.best = Math.hypot(tip.target.x - tip.x, tip.target.y - tip.y); }
        return;
      }
      const bx = s.x, by = s.y, tx = s.tx, ty = s.ty;
      if (tip.link) for (let dy = -HALF; dy <= HALF; dy += 1) for (let dx = -HALF; dx <= HALF; dx += 1) tip.own.add((by + dy) * W + bx + dx);
      tip.visited.add(by * W + bx);
      tip.x = bx; tip.y = by; tip.steps += 1; stats.steps += 1;
      if (tip.path) tip.pathAt += 1;
      const d = Math.hypot(tx - bx, ty - by);
      if (d < tip.best - 0.5) { tip.best = d; tip.since = 0; } else tip.since += 1;
      if (tip.since > GIVE_UP) { tip.done = true; missed(sys, tip); }
    }
    // A gripping tip harvests: every DRILL_TIME the ore cell of its body nearest it is taken - the root
    // grows into it, closing over the hole, and its HM goes home to the core.
    function harvest(sys, tip, dt) {
      if (sys.kind === 'water') { drink(sys, tip, dt); return; }
      const n = tip.grip;
      // (its root full of what it took and has not yet carried: it waits, the ore left in the ground)
      if (full(sys)) return;
      tip.timer += dt;
      // (WIDTH BY FLOW: at FLOW_HARVEST of the miners' rate - a number set on PW, none under 0)
      const h = typeof PW.FLOW_HARVEST === 'number' ? Math.max(0, PW.FLOW_HARVEST) : FLOW_HARVEST;
      const drill = units() ? DRILL_TIME / h : DRILL_TIME;
      while (tip.timer >= drill) {
        tip.timer -= drill;
        const at = oreNear(n, tip.x, tip.y, REACH + 1);
        if (!at) { release(tip); if (leftOf(n) > 0) tip.since = 0; else tip.target = null; return; }
        let [x, y] = at;
        if (sys.run) {
          // (a tendril: a bore a step from its tip to the ore - the first ore cell on the way the one it
          // takes this time, a cell of ore a DRILL_TIME as the root took; the ore about its bores left
          // standing, its casing there. Its way barred, it lets go)
          const n2 = Math.max(Math.abs(x - tip.x), Math.abs(y - tip.y));
          let barred = false;
          for (let k = 1; k < n2; k += 1) {
            const bx = Math.round(tip.x + (x - tip.x) * k / n2), by = Math.round(tip.y + (y - tip.y) * k / n2);
            if ((mat[by * W + bx] & ID_MASK) === M.ORE) { x = bx; y = by; break; }
            if (!stepOK(sys, bx, by)) { barred = true; break; }
            if (!stampAt(sys, bx, by)) { barred = true; break; }
          }
          if (barred) { release(tip); tip.target = null; return; }
          const m = mat[y * W + x];
          if (!stampAt(sys, x, y)) { release(tip); tip.target = null; return; }
          sys.body.add(y * W + x);
          sys.lastAt = y * W + x;
          n.rootLeft = Math.max(0, leftOf(n) - 1);
          tip.x = x; tip.y = y;
          deliver(sys, HM_PER[(m >> 6) & 3] || 1);
          stats.harvested += 1;
          if (n.rootLeft <= 0) { release(tip); tip.target = null; return; }
          continue;
        }
        const m = mat[y * W + x];
        const laid = wave() ? [] : null;
        // (the root closes over the ground between it and the ore it takes, so what it took stays joined)
        for (let k = 1, n2 = Math.max(Math.abs(x - tip.x), Math.abs(y - tip.y)); k < n2; k += 1) {
          const bx = Math.round(tip.x + (x - tip.x) * k / n2), by = Math.round(tip.y + (y - tip.y) * k / n2);
          if (growable(bx, by)) { PW.set(world, bx, by, M.ROOT | (PW.hash2(bx, by) & 3) << 6, { quiet: true }); sys.cells.add(by * W + bx); cellSys.set(by * W + bx, sys); if (laid) laid.push(by * W + bx); }
        }
        PW.set(world, x, y, M.ROOT | (m & 0xc0), { quiet: true });
        sys.cells.add(y * W + x);
        cellSys.set(y * W + x, sys);
        if (laid) { laid.push(y * W + x); PW.conduct.grew(world, laid, 'hm'); sys.lastAt = y * W + x; }
        n.rootLeft = Math.max(0, leftOf(n) - 1);
        tip.x = x; tip.y = y;
        deliver(sys, HM_PER[(m >> 6) & 3] || 1);
        stats.harvested += 1;
        if (n.rootLeft <= 0) { release(tip); tip.target = null; return; }
      }
    }
    // A water tip drinks: every DRINK_TIME, while water lies within its reach - through the bed over it
    // - a cell's worth is metered to the farm's side, and the farm is watered while it does; the water
    // gone from over it, it lets go and feels for another. The lake is not drawn down: a well meters,
    // it moves no cell (the user's standing water rule, 2026-12-06 - pumps never drain basins: the
    // shallow, wadeable lakes stay as they are and go on feeding the farms. It took the cell before,
    // stats.drunk; stats.metered counts its draws now)
    function drink(sys, tip, dt) {
      if (full(sys)) return;
      tip.timer += dt;
      while (tip.timer >= DRINK_TIME) {
        tip.timer -= DRINK_TIME;
        const at = waterNear(tip.x, tip.y, WATER_REACH + 1);
        if (!at) { release(tip); tip.target = null; return; }
        stats.metered += 1;
        sys.lastAt = tip.y * W + tip.x;
        deliverWater(sys, WATER_PER);
      }
    }
    // (the water at the farm: its side's stock, whole - WGM's pick (b), 2026-12-03: not through the
    // farm's own core into the line, a packet bound back to its own port; the root itself is what an
    // enemy cuts, as the pump's line is. Under PW.PIPE_WAVE, through the root to the farm's core's place)
    function deliverWater(sys, n) {
      stats.water += n;
      if (wave()) { sys.owed.push(n); return; }
      const stock = world.stock || (world.stock = {});
      const st = stock[sys.side] || (stock[sys.side] = { sm: 0, hm: 0, water: 0 });
      st.water = (st.water || 0) + n;
    }
    function release(tip) {
      if (!tip.grip) return;
      grips.set(tip.grip, Math.max(0, (grips.get(tip.grip) || 1) - 1));
      tip.grip = null; tip.timer = 0;
    }
    // (the ore at the core: its side's HM, as a pipe's delivery to a core is - see the header)
    // (handed in at the capital's main, as WGM's pipes take it - PW.pipes.receive: into its line's
    // lane at the core's connector, or, no line threaded yet, its side's stock whole. Where there are
    // no such pipes, its side's stock, as a pipe's delivery to a core is)
    function deliver(sys, hm) {
      stats.hm += hm;
      // (item 15: through the root, a quantum of the ore cell's HM - see putIn and takers)
      if (wave()) { if (units()) for (let u = 0; u < hm; u += HM_UNIT) sys.owed.push(Math.min(HM_UNIT, hm - u)); else sys.owed.push(hm); return; }
      if (PW.pipes && PW.pipes.receive && sys.city.main) { PW.pipes.receive(sys.city.main.owner, 'hm', hm); return; }
      const st = world.stock && world.stock[sys.side];
      if (st) st.hm += hm;
      if (!world.hmDelivered) world.hmDelivered = {};
      world.hmDelivered[sys.side] = (world.hmDelivered[sys.side] || 0) + hm;
    }
    // What still joins the core: the roots' cells looked over, those no longer root (blown away)
    // let go, and a flood from the core through the rest - what it does not reach is cut off, and
    // dies back, nearest the cut first. Its tips go with it.
    function check(sys, tick) {
      const size0 = sys.cells.size;
      for (const i of sys.cells) if ((mat[i] & ID_MASK) !== M.ROOT) { sys.cells.delete(i); cellSys.delete(i); }
      if (sys.cells.size !== size0 && wave()) PW.conduct.dirty(world, conductKind(sys));
      const start = rootedOf(sys, tick);
      if (!start) return;
      const reached = new Set();
      const queue = start.slice();
      for (const i of start) reached.add(i);
      for (let q = 0; q < queue.length; q += 1) {
        const i = queue[q];
        for (const [dx, dy] of DIRS) { const j = i + dy * W + dx; if (sys.cells.has(j) && !reached.has(j)) { reached.add(j); queue.push(j); } }
      }
      if (reached.size === sys.cells.size) return;
      const cut = [];
      for (const i of sys.cells) if (!reached.has(i)) cut.push(i);
      // (nearest the core first: the cut end dies back towards the tip)
      cut.sort((a, b) => Math.hypot(a % W - sys.ox, ((a / W) | 0) - sys.oy) - Math.hypot(b % W - sys.ox, ((b / W) | 0) - sys.oy));
      for (const i of cut) { sys.cells.delete(i); sys.dying.push(i); sys.dyingSet.add(i); }
      if (wave()) PW.conduct.dirty(world, conductKind(sys));
      cutTips(sys, reached);
    }
    // (what joins the core: its root cells near the core's place, ANCHOR at most - the core
    // re-seated away from them, a link grows from it back to the nearest, and till it joins -
    // RELINK at most - nothing is cut off: null)
    function rootedOf(sys, tick) {
      const o = originOfSys(sys);
      if (o) { sys.ox = o[0]; sys.oy = o[1]; }
      // (its body met at its tap's foot: what joins the core is what joins P - the tap the one way home.
      // ANCHOR's slack is for a core moved off its roots: kept here, a way back to the old place stood as
      // a second way home that carried nothing, and a piece by the core's place joined to nothing stood)
      const tap = tapFor(sys);
      if (tap && sys.tee === undefined) {
        // (one cell: the foot, or the first by P - the ways out from it one tree, as the root grew: from
        // all three by P, a second way to a body stood as the kept one, the way it was mined by faded)
        const body = bodyOf(sys);
        for (const [dx, dy] of DIRS) { const i = (tap.y + dy) * W + tap.x + dx; if (body.has(i)) { sys.linkSince = -1; return [i]; } }
      }
      const start = [];
      let near = null, nd = Infinity;
      for (const i of sys.cells) {
        const d = Math.hypot(i % W - sys.ox, ((i / W) | 0) - sys.oy);
        if (d <= ANCHOR) start.push(i);
        if (d < nd) { nd = d; near = i; }
      }
      if (!start.length && sys.cells.size) {
        if (sys.linkSince < 0) {
          sys.linkSince = tick;
          if (o) { lay(sys, sys.ox, sys.oy); linkTip(sys, sys.ox, sys.oy, near); }
        }
        if (tick - sys.linkSince < RELINK) return null;
      } else sys.linkSince = -1;
      return start;
    }
    // (cut off: its tips not reached go with what was let go)
    function cutTips(sys, reached) {
      stats.cuts += 1;
      for (const tip of sys.tips) {
        if (tip.done) continue;
        const i = tip.y * W + tip.x;
        if (!reached.has(i)) { release(tip); tip.done = true; }
      }
    }
    function dieBack(sys) {
      for (let k = 0; k < DIE && sys.dying.length; k += 1) {
        const i = sys.dying.shift();
        sys.dyingSet.delete(i);
        if (cellSys.get(i) === sys) cellSys.delete(i);
        if ((mat[i] & ID_MASK) !== M.ROOT) continue;
        PW.set(world, i % W, (i / W) | 0, M.LOOSE_STONE, { quiet: true });
        sys.life.delete(i);
        stats.died += 1;
      }
    }
    // (the work gate on a growth front at (x, y) - its tip, or where a cut is mended from: the front
    // and GATE_AHEAD every way it may grow, GATE_OVER over it - asked once a tick a tip; a tip held
    // says so, t.wait, for the labs)
    const GATE_AHEAD = sc(48), GATE_OVER = sc(160);
    function gateOpen(x, y, tick, t) {
      if (!PW.workGate) return true;
      if (t && t.gateAt === tick) return t.wait !== 'debris';
      const open = PW.workGate(world, { x0: Math.floor(x - GATE_AHEAD), y0: Math.floor(y - GATE_OVER), x1: Math.ceil(x + GATE_AHEAD), y1: Math.ceil(y + GATE_AHEAD) }).open;
      if (t) { t.gateAt = tick; t.wait = open ? '' : 'debris'; if (!open) stats.gated += 1; }
      return open;
    }
    // (a new tip, as the city's level allows - a farm's, one: from the joined root nearest the best body
    // still to be had - if its side holds the ground there; the core itself, if nothing of it is left)
    function sprout(sys) {
      const want = sys.kind === 'water' ? 1 : Math.min(6, 1 + (sys.city.level || 1));
      const live = sys.tips.filter((t) => !t.done);
      if (live.length >= want) return;
      if (live.some((t) => t.neck > 0)) return;
      let from = null, bd = Infinity, target = null;
      const fresh = !sys.cells.size;
      if (!sys.cells.size && sys.tee !== undefined) {
        // (a teed tendril with nothing left: a tee again, its first step laid there)
        const tee = teeFor(sys);
        if (tee >= 0 && stampAt(sys, tee % W, (tee / W) | 0)) { sys.tee = tee; from = [tee % W, (tee / W) | 0]; }
        else { sys.tee = undefined; from = [sys.ox, sys.oy]; }
        target = aimFor(sys, from[0], from[1]);
      } else if (!sys.cells.size) { from = [sys.ox, sys.oy]; target = aimFor(sys, sys.ox, sys.oy); }
      else {
        // (a few cells of it shut in where they stand, no room to grow out of - a tap laid across its neck
        // after it started, what was left over the cut in a pocket between the tap's runs - and its place
        // under the core open: started again there, its neck down - the first row under it it may lay its
        // bore in. s7's two capitals on the tap branch, rooted in two cells all match)
        if (sys.cells.size < SHUT_FEW && !live.length) {
          const o = originOfSys(sys);
          const shut = ![...sys.cells].some((i) => roomAt(sys, i % W, (i / W) | 0));
          if (o && shut && !sys.cells.has(o[1] * W + o[0])) {
            for (let k = 0, y = o[1]; k < DOWN; k += 1, y += 1) {
              if (!roomy(o[0], y) || !lay(sys, o[0], y)) continue;
              sys.ox = o[0]; sys.oy = y; sys.dead = null; sys.retryAt = undefined;
              const tip = newTip(sys, o[0], y, null);
              tip.neck = NECK;
              stats.restarted = (stats.restarted || 0) + 1;
              return;
            }
          }
        }
        // (the best body for the whole of it: from the core's place, then its nearest root cell)
        target = aimFor(sys, sys.ox, sys.oy + FAR);
        if (!target) return;
        // (never from a dead end a tip was boxed in at)
        const pick = () => {
          for (const i of sys.cells) {
            if (sys.dead && sys.dead.has(i)) continue;
            const x = i % W, y = (i / W) | 0, d = Math.hypot(target.x - x, target.y - y);
            if (d < bd) { bd = d; from = [x, y]; }
          }
        };
        pick();
        // (all of it dead ends, no tip living: a while on, its dead ends are tried again - towards another
        // body now, the one out of reach passed over (see missed). Kept dead, a capital earned nothing)
        if (!from && !live.length && sys.dead) {
          const now = world.tick || 0;
          if (sys.retryAt === undefined) sys.retryAt = now + RETRY;
          if (now >= sys.retryAt) { sys.dead = null; sys.retryAt = undefined; stats.retried = (stats.retried || 0) + 1; pick(); }
        }
      }
      if (!from) return;
      if (enemyNear(sys.side, from[0], from[1])) { stats.waiting += 1; return; }
      // (nor mended - a new tip from the cut - while debris moves over the place: see gateOpen)
      if (!gateOpen(from[0], from[1], world.tick || 0, null)) { stats.gated += 1; return; }
      const tip = newTip(sys, from[0], from[1], target);
      if (fresh) tip.neck = NECK;
      stats.regrown += fresh ? 0 : 1;
    }
    // The casing's Life: the root cells with open ground (not root) beside them, B3/S23 among
    // themselves - drawn white over the black metal, crawling along it; seeded where it dies out.
    // (the look only - nothing of the world reads it: stepped for a system the camera last drew near,
    // LIFE_MARGIN round its box, the box looked over again every BOX_EVERY generations - a Large match's
    // growers spent 2 ms a tick on it, every system's Life on the same tick, the 12-18 frame budget)
    const LIFE_MARGIN = 64, BOX_EVERY = 16;
    let lifeView = null;
    function boxOf(sys) {
      if (sys.box && gen - sys.box.gen < BOX_EVERY) return sys.box;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const i of (sys.run ? sys.body : sys.cells)) {
        const x = i % W, y = (i / W) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      sys.box = { x0, y0, x1, y1, gen };
      return sys.box;
    }
    function inView(sys, v) {
      const b = boxOf(sys);
      return b.x1 >= v.x0 - LIFE_MARGIN && b.x0 <= v.x1 + LIFE_MARGIN && b.y1 >= v.y0 - LIFE_MARGIN && b.y0 <= v.y1 + LIFE_MARGIN;
    }
    function life(sys) {
      if (!lifeView || !inView(sys, lifeView)) return;
      const casing = [];
      // (a tendril's: the casing of its bores in the ore it took - where it wraps the body - the rest
      // of it the pipe's own look)
      if (sys.run) {
        const seen = new Set();
        for (const b of sys.body) for (const [dx, dy] of DIRS) {
          const i = b + dy * W + dx;
          if (seen.has(i)) continue;
          seen.add(i);
          if ((mat[i] & ID_MASK) === M.PIPE && PW.getOwner(world, i % W, (i / W) | 0) === sys.run.owner) casing.push(i);
        }
      } else for (const i of sys.cells) {
        if ((mat[i - 1] & ID_MASK) !== M.ROOT || (mat[i + 1] & ID_MASK) !== M.ROOT || (mat[i - W] & ID_MASK) !== M.ROOT || (mat[i + W] & ID_MASK) !== M.ROOT) casing.push(i);
      }
      const isCasing = new Set(casing), next = new Map();
      for (const i of casing) {
        let n = 0;
        for (const [dx, dy] of DIRS) if (sys.life.has(i + dy * W + dx)) n += 1;
        const alive = sys.life.has(i);
        if (n === 3 || (alive && n === 2)) next.set(i, 1);
      }
      // (thinned out: a few cells of it come alive again, here and there along it)
      if (next.size < casing.length / 12) for (const i of casing) if ((PW.hash3(i % W, (i / W) | 0, gen) & 7) === 0) next.set(i, 1);
      for (const i of next.keys()) if (!isCasing.has(i)) next.delete(i);
      sys.life = next;
    }
    function step(dt) {
      if (!on()) return;
      const tick = world.tick || 0;
      if (tick % 30 === 0) { adopt(); adoptFarms(); }
      let cells = 0, tips = 0, gripping = 0, farms = 0, watered = 0;
      for (const sys of systems) {
        // (a tendril: the growers' driver grows it - stepped below; counted with the rest after)
        if (sys.grower) continue;
        if (fallen(sys)) {
          sys.watered = false;
          if (sys.cells.size) { for (const i of sys.cells) { sys.dying.push(i); sys.dyingSet.add(i); } sys.cells.clear(); for (const t of sys.tips) { release(t); t.done = true; } }
          // (its takers gone with its core: what it carried waits in it, and spills as it dies; what it
          // had not put in yet, spilled now)
          if (sys.key && PW.conduct) { PW.conduct.drop(world, sys.key); sys.key = null; sys.sinkSig = ''; }
          for (const a of sys.owed) stats.spilled += a;
          sys.owed.length = 0;
          dieBack(sys);
          continue;
        }
        // (its growth this tick, shared by its growing tips, round and round - not a tip with debris
        // moving over it or in its way: it holds where it is till that has lain still a while, the work
        // gate - the user's, 2026-12-08; a tip gripping its ore drills on, the user's yes, 2026-12-09)
        sys.budget = Math.min(sys.budget + GROW * dt, GROW);
        const growing = sys.tips.filter((t) => !t.done && !t.grip && gateOpen(t.x, t.y, tick, t));
        let spent = true;
        while (sys.budget >= 1 && growing.length && spent) {
          spent = false;
          for (const tip of growing) {
            if (tip.done || tip.grip || sys.budget < 1) continue;
            const c = grow(sys, tip);
            if (c > 0) { sys.budget -= c; spent = true; }
          }
        }
        for (const tip of sys.tips) if (tip.grip && !tip.done) harvest(sys, tip, dt);
        // (item 15: its takers at the core's place, and what its tips took put into the root)
        if (wave()) { takers(sys); putIn(sys); }
        sys.tips = sys.tips.filter((t) => !t.done || t.grip);
        if (tick - sys.lastCheck >= CHECK) { sys.lastCheck = tick; check(sys, tick); sprout(sys); }
        // (a farm is watered while a tip of its, still joined to it, drinks)
        if (sys.kind === 'water') { sys.watered = sys.tips.some((t) => t.grip && !t.done); farms += 1; if (sys.watered) watered += 1; }
        dieBack(sys);
        if (tick % LIFE_EVERY === 0) life(sys);
        cells += sys.cells.size; tips += sys.tips.length; gripping += sys.tips.filter((t) => t.grip).length;
      }
      // (the tendrils - grown by the growers' driver, the app stepping it - counted with the rest)
      if (world.growers) {
        for (const sys of systems) {
          if (!sys.grower || fallen(sys)) continue;
          if (sys.kind === 'water') { farms += 1; if (sys.watered) watered += 1; }
          cells += sys.cells.size; tips += sys.tips.length; gripping += sys.tips.filter((t) => t.grip).length;
        }
      }
      if (tick % LIFE_EVERY === 0) gen += 1;
      stats.systems = systems.length; stats.cells = cells; stats.tips = tips; stats.gripping = gripping; stats.farms = farms; stats.watered = watered;
    }
    // The Life on the casings: white over the black metal, where the camera looks - a farm's water
    // roots' a pale blue, so the two kinds read apart.
    const LIFE_TONES = { ore: 'rgba(236, 238, 244, 0.92)', water: 'rgba(150, 196, 240, 0.92)' };
    function draw(renderer) {
      if (!on() || !systems.length) return;
      const { ctx, camera, view } = renderer;
      const z = camera.zoom, size = Math.max(1, Math.round(z));
      const x0 = camera.x - 2, y0 = camera.y - 2, x1 = camera.x + view.width / z + 2, y1 = camera.y + view.height / z + 2;
      lifeView = { x0, y0, x1, y1 };
      for (const kind of ['ore', 'water']) {
        ctx.fillStyle = LIFE_TONES[kind];
        ctx.beginPath();
        for (const sys of systems) {
          if (sys.kind !== kind || !sys.life.size || !inView(sys, lifeView)) continue;
          for (const i of sys.life.keys()) {
            const x = i % W, y = (i / W) | 0;
            if (x < x0 || x > x1 || y < y0 || y > y1) continue;
            ctx.rect(Math.round((x - camera.x) * z), Math.round((y - camera.y) * z), size, size);
          }
        }
        ctx.fill();
      }
      // (item 15: what a root carries home under PW.PIPE_WAVE - its ore violet, its water blue - drawn
      // where it is, over the root; drawn from the state, nothing of the world changed by it)
      if (!wave() || !world.conduct) return;
      for (const [kind, tone] of [['hm', CARGO_TONES.hm], ['water', CARGO_TONES.water]]) {
        ctx.fillStyle = tone;
        ctx.beginPath();
        PW.conduct.each(world, (i, k) => {
          if (k !== kind || (mat[i] & ID_MASK) !== M.ROOT) return;
          const x = i % W, y = (i / W) | 0;
          if (x < x0 || x > x1 || y < y0 || y > y1) return;
          ctx.rect(Math.round((x - camera.x) * z), Math.round((y - camera.y) * z), size, size);
        });
        ctx.fill();
      }
    }
    const CARGO_TONES = { hm: 'rgba(196, 132, 255, 0.95)', water: 'rgba(110, 200, 255, 0.95)' };
    // (is this farm watered by its roots? - WGM's stepWells asks, for a farm with no other water)
    const watered = (id) => systems.some((s) => s.kind === 'water' && s.farm.id === id && s.watered);
    // (step H, the user's 2026-12-06: the deepest row a root runs at column x - a water tip's run
    // under the ground there, and an ore tip's from its capital's origin, at its neck's foot, on
    // down to its ore. A supply line laid under this - and under the ore bodies, WGM's own - is never
    // in a root's way: a root crosses no pipe, and a line between a tip and its mark walls it off for
    // good - seed 7's neutral farms' tips, boxed in under their lakes' bundles)
    // (an ore tip's: the capitals whose roots feel as far as x - SENSE - from their origins, at their
    // necks' foot; the ore they go down to is WGM's to read, layout.nodes)
    function band(x) {
      const xc = Math.max(0, Math.min(W - 1, Math.round(x)));
      // (a tendril's ring a row under its bore)
      const half = HALF + (conduitOn() ? 1 : 0);
      let deep = world.groundTop[xc] + WATER_RUN + half + 1;
      const G = world.capitalGrowth;
      for (const city of (G && G.cities) || []) {
        if (city.fallen || city.kind !== 'capital') continue;
        const o = originOf(city);
        if (o && Math.abs(o[0] - xc) <= SENSE) deep = Math.max(deep, o[1] + NECK + half + 1);
      }
      return deep;
    }
    const api = { step, draw, stats, systems, watered, band, GROW, DRILL_TIME, DRINK_TIME, FLOW_HARVEST };
    world.roots = api;
    return api;
  }

  PW.createRoots = createRoots;
  // (the pages' handle - WGM's hooks in pw-app and pw-capital-lab: a world's roots made on its first
  // step, stepped and drawn each frame; they grow only while PW.ROOTS or PW.RETIRED is on - see on)
  PW.roots = {
    create: (world) => world.roots || createRoots(world),
    step: (world, dt) => (world.roots || createRoots(world)).step(dt),
    draw: (renderer, world) => { if (world && world.roots) world.roots.draw(renderer); },
    // (a farm watered by its water roots - WGM's stepWells, for a farm with no lake or well)
    watered: (world, id) => !!(world && world.roots && world.roots.watered(id)),
    // (the deepest row a root runs at column x - step H's deep lines are laid under it: see band.
    // Asked as the lines are laid, before the world's roots are made: answered by a look-only
    // instance kept aside, so the world's own are made when they always were)
    band: (world, x) => {
      if (world.roots) return world.roots.band(x);
      let r = lookers.get(world);
      if (!r) { r = createRoots(world); world.roots = undefined; lookers.set(world, r); }
      return r.band(x);
    },
  };
  const lookers = new WeakMap();
})();
