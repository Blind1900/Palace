'use strict';
// Repair through the cores (step F). While any of a building's cores survives, the building heals
// itself: debris lying in its wounds is recycled into a little HM, the bundle's HM adds more, and
// each core's translator turns 1 HM every quarter second into a repair pixel - one cell of the
// building restored from its own blueprint, in the order a building grows (F2): the frame and the
// cores' housing first, then floors and stairs, then walls, then glass, the trimmings last, each
// class from the bottom up. The restored cell announces itself with a white fleck of light at the
// translator's work. A ruined building does not repair here: its cores are busy rising out of the
// rubble (the rebuild from the bed is the second half of F).
(function () {
  const PW = window.PW;
  const { M, ID_MASK } = PW;
  // (the rescale, PW.SCALE: lengths in today's cells at this scale, whole cells; a building has k x k
  // fewer cells, so what an HM buys in cells goes down by k squared and a rebuild costs what it did)
  const SCALE_K = (PW.SCALE && PW.SCALE.k) || 1;
  const Li = (n) => (SCALE_K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / SCALE_K)));
  const LOT_GAP = Li(24);   // (a warzone look's margin past the body: one lot gap - pw-capital-growth's)

  const RATE = 0.15;              // seconds per HM per living core (user: reconstruction 67% faster)
  const CELLS_PER_HM = 8 / (SCALE_K * SCALE_K);         // repair pixels one HM buys (the translator turns HM into a burst)
  // What a recycled cell of debris is worth: half a repair pixel (N100, the user's: the rubble goes
  // into the rebuild two pixels to one)
  const HM_PER_DEBRIS = 1 / (2 * CELLS_PER_HM);
  // (the freeze, the user's 12-22: a cell PS's stability said would not hold yet is not asked again for this long - a growing
  // tower's restore asked it for every candidate of every 400-cell scan, 80-197 scans a tick, 4-15 s a tick from minute 34)
  // (a third of a second: a growing plate's front is held ring by ring and a 2 s hold left the plates unfinished, pw-plate-grow)
  const HOLD_RETRY = 60;
  const SCAN_COLS = 8;            // canvas columns rescanned per damaged building per tick
  // The F2 order, by the blueprint's role classes (the user's support hierarchy): the cores'
  // main pillars and frame first - the primary support - then the floors that tie pillar to
  // pillar, then the back walls, then the side walls closing the building, the glass and the
  // finery last. LEAD staggers the classes by storey: the pillars run about a storey ahead of
  // the floors, and each secondary class trails the one before it down the build.
  const PRIORITY = new Uint8Array(16).fill(5);
  const ROLES = { FRAME: 12, CRADLE: 9, VAULT: 11, SLAB: 2, ROOF: 4, STAIR: 3, WALL: 1, GLASS: 5, CORE: 8, GRATE: 15 };
  for (const r of [ROLES.FRAME, ROLES.CRADLE, ROLES.VAULT]) PRIORITY[r] = 0;
  for (const r of [ROLES.SLAB, ROLES.ROOF, ROLES.STAIR]) PRIORITY[r] = 1;
  PRIORITY[ROLES.WALL] = 3;                       // (back walls take 2: see the scan's queue push)
  PRIORITY[ROLES.GLASS] = 4;
  const LEAD = [48, 0, -8, -16, -24, -24].map((n) => (n ? Li(n) : 0));        // sort-row head start per priority class
  const LOOSE = new Uint8Array(64);
  for (const id of [M.DEBRIS, M.RUBBLE, M.LOOSE_SOIL, M.LOOSE_STONE, M.SAND, M.ASH, M.RUIN]) LOOSE[id] = 1;
  if (M.WRECK) LOOSE[M.WRECK] = 1;   // N77: crews salvage a burnt hull for HM like any ruin
  // The resurrection is on: the structure side knows construction sites (b.growing) now.
  if (PW.REBUILD_RUINS === undefined) PW.REBUILD_RUINS = true;

  function createRepair(world, particles) {
    const F = PW.PARTICLE;
    const stats = { scanned: 0, restored: 0, backRestored: 0, recycled: 0, hmFromDebris: 0, hmFromStock: 0, waiting: 0 };
    const jobs = new Map();       // building id -> { scanCol, queue, pool, backCredit }
    let fcSweep = 0;              // (the forecourt sweep's place in the buildings' list)
    const notify = (id) => {
      const b = (world.buildings || [])[id - 1];
      if (!b || !b.canvas) return;
      const job = jobs.get(id) || { scanCol: 0, queue: [], seen: new Set(), pool: 0, budget: 0 };
      // (a scan already under way finishes first; it starts over once it is done, so steady
      // bombardment cannot keep the scanner at column nought for ever)
      if (job.scanCol >= (((world.buildings || [])[id - 1] || {}).canvas || { width: 0 }).width) job.scanCol = 0;
      job.printAt = 0;   // the prints (N50: the pump) are looked over again on any damage
      jobs.set(id, job);
    };
    // N87: a building re-founded at a new level keeps its blueprint but not its old work - the
    // queue holds world cells of the old placement. The job starts over from the new one, its
    // salvage carried across - and the wreck packed into the new footing is salvage too, worth
    // what the same debris recycled would have been (the rebuild eats its own wreck).
    const refit = (id, packed = 0) => {
      const old = jobs.get(id);
      jobs.delete(id);
      notify(id);
      const job = jobs.get(id);
      if (!job) return;
      job.pool = (old ? old.pool || 0 : 0) + packed * HM_PER_DEBRIS;
      stats.hmFromDebris += packed * HM_PER_DEBRIS;
    };
    // ---- N100: the rebuild waits for the fall to end, eats its own heap, and comes down with it ----
    // (the user's: no rebuilding while the structure is still falling; as it settles the cores
    // take the rubble under them into the rebuild, two pixels of it for each one built; and as
    // the heap is used up the whole building comes down with it - not a tower left on a hill)
    const HEAP = new Uint8Array(64);
    for (const id of [M.DEBRIS, M.RUBBLE, M.RUIN]) HEAP[id] = 1;
    const EAT_PER_CELL = 2;        // heap cells taken into each restored cell
    const SINK_STEP = Li(3);           // rows the building comes down at a time
    const SINK_EVERY = 12;         // ticks between steps at the most
    const SINK_LOW = Math.max(1, Math.round(16 / (SCALE_K * SCALE_K)));           // heap credit under which the crews take the next rows from under the bed
    const FENCE = Li(96);              // cells either side of the body the heap is taken from
    const REST_LOOKS = 3, REST_STEADY = 12, REST_EVERY = 20, REST_GIVE_UP = 30 * 60;
    // (the ground row the building first stood on: it never comes down past it)
    const homeOf = (b) => (b.homeGround !== undefined ? b.homeGround : b.ground);
    // (the user's, 2026-11-30: a building is rebuilt when its units can WALK OUT of it.
    // Doorways are the spans between gate piers; each must stand open a trooper's height
    // off its own floor line. The crews clear what blocks a doorway - unowned, not the
    // bundle's, not water - and a doorway another's cells wall stays a site's problem.)
    // (the doorway rule reads the TROOPS' OWN height, not a copy: when PS's shrink lands the
    // unit at 8 cells, the gates clear the real man - the 25 stands only while troops stand 25)
    const TROOPER_H = (PW.troops && PW.troops.HEIGHT) || Li(25);
    const doorways = (b) => {
      const piers = (b.gates || []).slice().sort((p, q) => p.x - q.x), out = [];
      for (let i = 0; i + 1 < piers.length; i += 1) {
        const gap = piers[i + 1].x - piers[i].x;
        if (gap >= Li(4) && gap <= Li(40)) out.push([piers[i].x + 1, piers[i + 1].x - 1]);
      }
      return out;
    };
    const doorBlocked = (b, x) => {
      const f = PW.foundations && PW.foundations.floorLineAt ? PW.foundations.floorLineAt(b, x) : b.ground;
      for (let y = f - 1; y > f - TROOPER_H; y -= 1) {
        if (PW.mat.phase[PW.get(world, x, y) & 63] > PW.PHASE.GAS) return y;
      }
      return 0;
    };
    const gatesPass = (b) => doorways(b).every(([a, c]) => { for (let x = a; x <= c; x += 1) if (doorBlocked(b, x)) return false; return true; });
    // (only the columns it cleared are refreshed, and a doorway walled by what the crews may not
    // take - another's cells, the bundle - is looked at again once a second, not every tick: the
    // whole-column refreshes of every doorway, tick after tick on a site that could not close,
    // were 70 s of pw-mil-exits' 650, PS's profile)
    const clearGates = (b) => {
      let cleared = 0;
      // (three layers: a doorway's blocking terrain is the MIDDLE's - under the flag it stays,
      // the user's rule; the lift is the way in and street units pass the walls anyway)
      if (PW.BACK_GRID) return 0;
      for (const [a, c] of doorways(b)) {
        for (let x = a; x <= c; x += 1) {
          const f = PW.foundations && PW.foundations.floorLineAt ? PW.foundations.floorLineAt(b, x) : b.ground;
          let top = -1;
          for (let y = f - 1; y > f - TROOPER_H; y -= 1) {
            const cid = PW.get(world, x, y) & 63;
            if (PW.mat.phase[cid] <= PW.PHASE.GAS) continue;
            const o = PW.getOwner(world, x, y);
            if ((o && o !== b.owner) || o >= 60000 || cid === PW.M.PIPE || cid === PW.M.WATER || (PW.getFlags(world, x, y) & PW.FLAG.HOLLOW)) continue;
            PW.set(world, x, y, PW.M.AIR, { quiet: true });
            if (o) PW.setOwner(world, x, y, 0);
            top = y;
          }
          if (top >= 0) { PW.refreshGroundTop(world, x); cleared += 1; }
        }
      }
      return cleared;
    };
    const bundleAt = (x, y) => (PW.get(world, x, y) & ID_MASK) === M.PIPE || (PW.getFlags(world, x, y) & PW.FLAG.HOLLOW) !== 0;
    const tunnelAt = (x, y) => (PW.getFlags(world, x, y) & PW.FLAG.TUNNEL) !== 0;
    // (the bundle's bed beside its bore is the line's, not the heap)
    const byBore = (x, y) => bundleAt(x - 1, y) || bundleAt(x + 1, y) || bundleAt(x, y - 1) || bundleAt(x, y + 1)
      || bundleAt(x, y - Li(2)) || bundleAt(x, y + Li(2));
    // The heap: wreck lying loose, and the mound a re-found packed under the building (made ground
    // in the mound's columns over the ground the building first stood on - b.mound, pw-cores)
    const moundAt = (b, x, y) => !!b.mound && x >= b.mound.x0 && x <= b.mound.x1 && y < homeOf(b) - Li(2)
      && (PW.get(world, x, y) & ID_MASK) === M.FILL && !PW.getOwner(world, x, y) && !byBore(x, y);
    // (and the street the town paved over the mound while the building stood up on it - its asphalt
    // and bed, laid on the made ground: taken with the mound, the town paves again at the old level.
    // At k=2 on seed 7 that cap held 157 cells of mound beside the tower for good)
    const pavedMound = (b, x, y) => {
      const id = PW.get(world, x, y) & ID_MASK;
      if ((id !== M.ASPHALT && id !== M.ROADBED) || PW.getOwner(world, x, y) || !b.mound || x < b.mound.x0 || x > b.mound.x1 || y >= homeOf(b) - Li(2)) return false;
      for (let d = 1; d <= Li(4); d += 1) if ((PW.get(world, x, y + d) & ID_MASK) === M.FILL) return true;
      return false;
    };
    const heapAt = (b, x, y) => (HEAP[PW.get(world, x, y) & ID_MASK] === 1 && !PW.getOwner(world, x, y)) || moundAt(b, x, y) || pavedMound(b, x, y);
    const looseAt = (x, y) => LOOSE[PW.get(world, x, y) & ID_MASK] === 1 && !PW.getOwner(world, x, y);
    const openAt = (x, y) => PW.mat.phase[PW.get(world, x, y) & ID_MASK] <= PW.PHASE.GAS && !PW.getOwner(world, x, y);
    // (what the bed may come down into: open air, loose wreck, the mound, the bundle - re-laid after)
    // (open air the bundle holds - the clearance round its bore, re-laid with it after - gives too: at
    // k=2 on seed 3 one such cell held the whole come-down 39 rows up)
    const lineAir = (x, y) => {
      const o = PW.getOwner(world, x, y);
      return !!o && PW.mat.phase[PW.get(world, x, y) & ID_MASK] <= PW.PHASE.GAS && !!(world.pipes && world.pipes.lines && world.pipes.lines.some((l) => l.owner === o));
    };
    // (and the bundle's own wreck - a casing the blast broke to rubble still wears the line's owner -
    // is the heap's too: the line mends itself after. With the hangar split, seed 3's rebuilt slab
    // tower stood on one such cell 42 rows up for good)
    const lineWreck = (x, y) => {
      const o = PW.getOwner(world, x, y);
      if (!o || !world.pipes || !world.pipes.lines || !world.pipes.lines.some((l) => l.owner === o)) return false;
      const id = PW.get(world, x, y) & ID_MASK;
      return id === M.RUBBLE || id === M.DEBRIS || id === M.WRECK || id === M.LOOSE_SOIL || id === M.LOOSE_STONE;
    };
    // (a PLATE's sealed gallery is the room a seated building's core vaults hang into: its open air
    // gives to a building coming back down onto the deck - Q14, the vaults otherwise held a tower
    // on a plate 5 rows over its home for good)
    const plateAir = (x, y) => {
      const o = PW.getOwner(world, x, y);
      return !!o && PW.mat.phase[PW.get(world, x, y) & ID_MASK] <= PW.PHASE.GAS && !!(world.buildings[o - 1] && world.buildings[o - 1].plate);
    };
    const giveAt = (b, x, y) => !tunnelAt(x, y) && (openAt(x, y) || plateAir(x, y) || looseAt(x, y) || bundleAt(x, y) || lineAir(x, y) || lineWreck(x, y)
      || ((PW.get(world, x, y) & ID_MASK) === M.FILL && !PW.getOwner(world, x, y))
      // (the heap's loose stone settled to gravel - PS's physics settles it in time - is still the
      // heap: in the mound's columns over the ground it first stood on. At k=2 on seed 3 a few
      // such cells held the whole come-down 39 rows up)
      || (!!b.mound && x >= b.mound.x0 && x <= b.mound.x1 && y < homeOf(b) && (PW.get(world, x, y) & ID_MASK) === M.GRAVEL && !PW.getOwner(world, x, y))
      // (on a PLATE the deck is the ground: whatever unowned matter lies above the home row in the
      // building's own columns - gravel, soil, packed wreck - is its heap, Q14)
      || (!!b.onPlate && y < homeOf(b) && x >= b.body.left - Li(2) && x <= b.body.right + Li(2) && !PW.getOwner(world, x, y))
      // (N154: the street's own bed on the last rows home - a followed first seat keeps the road
      // bed beside its floor, and one such cell at home+2 held a whole come-down 33 rows up for
      // ever on seed 7. The town re-paves its street under a landed building as it always has.)
      || (y >= homeOf(b) - Li(4) && !PW.getOwner(world, x, y)
        && ((PW.get(world, x, y) & ID_MASK) === M.ROADBED || (PW.get(world, x, y) & ID_MASK) === M.ASPHALT)));
    // THE WORK GATE (Q18, the user's yes 2026-12-09): no crew works while debris moves over its
    // building, in it or falling toward it, nor while it burns - PS's PW.workGate over the zone
    // (the footprint and GATE_SIDE either side, GATE_ABOVE over its top), looked at a couple of
    // times a second. Closed, the job's tick is skipped whole: no budget, no HM drawn, no
    // recycling, no sinking; the job shows waiting 'debris' or 'fire'. Absent the gate, always open.
    const GATE_SIDE = Li(24), GATE_ABOVE = Li(160), GATE_EVERY = 30;
    // (the user's 12-21 (A): the gate gets the rest-check's half-minute rule. A lot whose rubble never stills - a level-7 tower's
    // slide after a bombardment kept a 17,000-cell job on 'debris' for good, the tower a stump below ground, neither ruin nor
    // rebuilt - is worked anyway once the hold has run this long with a live core: a bombarded tower starts rebuilding about
    // 30 s after the last hit instead of never. Was: held until five calm seconds came, however long that took.)
    const GATE_GIVE_UP = 30 * 60;
    function gateOpen(b, job) {
      if (!PW.workGate) return true;
      const tick = world.tick || 0;
      if (tick < (job.gateAt || 0)) return !job.waiting;
      job.gateAt = tick + GATE_EVERY;
      const top = Math.min(b.body.top, Number.isFinite(b.oy) ? b.oy : b.body.top);
      const g = PW.workGate(world, { x0: Math.max(0, b.body.left - GATE_SIDE), y0: Math.max(0, top - GATE_ABOVE),
        x1: Math.min(world.width - 1, b.body.right + GATE_SIDE), y1: Math.min(world.height - 1, (b.ground || b.body.bottom) + Li(6)) }, b);
      const was = job.waiting;
      job.waiting = g && !g.open ? (g.why || 'debris') : null;
      if (job.waiting) {
        if (job.gateHeldAt === undefined) job.gateHeldAt = tick;
        // (a PLATE has no cores: its live crew is the buildings standing on it - plateCrew. Read by its own cores, a holed plate in a town
        // at war was held on 'debris' for good: s3's plate #1 at 5,028-5,359 on 83d4c4c, three live buildings on it, a 13-row hole in its
        // deck all match long, the way through the town shut there - the town audit. PW.TOWN_CREW = false: as before)
        const live = b.plate && PW.TOWN_CREW !== false ? plateCrew(b) : coresAlive(b);
        if (tick - job.gateHeldAt >= GATE_GIVE_UP && live > 0) { job.waiting = null; stats.gateForced = (stats.gateForced || 0) + 1; }
      } else job.gateHeldAt = undefined;
      // (the calm come, the crews take up at once: the first cell's worth in hand - item 10's smaller
      // towers banked it slowly from nothing, a second or two late)
      if (was && !job.waiting) job.budget = Math.max(job.budget || 0, 1);
      b.waiting = job.waiting;
      if (job.waiting) stats.gated = (stats.gated || 0) + 1;
      return !job.waiting;
    }
    // (1) At rest: the building's lot - the body and the fence round it, down to where its heap
    // lies - quiet, no ball of it still rising or floating, a few looks running. Quiet is PS's
    // recipe with the solids judged by the heap's own profile (as the re-found's look does: smoke
    // drifting over a wreck keeps the sim's chunks awake long after the rubble has stopped): no
    // stability look pending in the box, no piece of anything in flight in it, and the surface
    // across it where it was at the last look. Once at work, only something coming down over it
    // again - a piece of it in the air - stands them down (a wound alone does not: a tower being
    // rammed is patched as it is struck, or it goes over). A first rise has nothing falling about
    // it and is never held; a wreck that never settles is worked after half a minute anyway.
    function settled(b, job) {
      if (b.underConstruction && !b.ruined) return true;
      const tick = world.tick || 0;
      if (tick < (job.restLookAt || 0)) return !!job.calm;
      job.restLookAt = tick + REST_EVERY;
      const x0 = Math.max(1, b.body.left - FENCE), x1 = Math.min(world.width - 2, b.body.right + FENCE);
      const y0 = b.body.top - Li(20), y1 = b.ground + Li(120);
      const fr = world.fragments;
      let piece = false;
      if (fr) for (const p of fr.list) {
        const cs = Math.cos(p.angle), sn = Math.sin(p.angle), cx = p.px + p.gx * cs - p.gy * sn, cy = p.py + p.gx * sn + p.gy * cs;
        if (cx >= x0 && cx <= x1 && cy >= y0 && cy <= y1) { piece = true; break; }
      }
      if (job.calm) {
        if (piece) { job.calm = false; job.restLooks = 0; job.steadyLooks = 0; job.restTops = null; job.restSince = tick; }
        return job.calm;
      }
      if (job.restSince === undefined) job.restSince = tick;
      if (tick - job.restSince > REST_GIVE_UP) { job.calm = true; return true; }
      const S = world.stability;
      const quiet = !(S && S.settling && S.settling(x0, y0, x1, y1));
      const tops = [];
      for (let x = x0; x <= x1; x += Li(3)) tops.push(world.groundTop[x]);
      const prev = job.restTops;
      job.restTops = tops;
      const moved = prev && prev.length === tops.length ? tops.filter((y, i) => Math.abs(y - prev[i]) > Li(2)).length : Infinity;
      const steady = moved <= Math.max(2, tops.length * 0.05);
      // (a ball out of its bed - climbing out of the wreck, or in the air over its bed; one come
      // down onto it, or fallen past it, waits there for the crews)
      const floating = (b.cores || []).some((c) => !c.orb && !c.standing && !c.lost && !c.dead && c.homeY !== undefined && !c.settled
        && (!c.free || c.y < c.homeY));
      job.restLooks = quiet && steady && !piece && !floating ? (job.restLooks || 0) + 1 : 0;
      // (as the re-found's look: a lot that has held its shape for four seconds with nothing in the
      // air over it is at rest, whatever bookkeeping stability still has queued round it - a
      // neighbour's crews and judges at work keep it looking there as long as they work)
      job.steadyLooks = steady && !piece && !floating ? (job.steadyLooks || 0) + 1 : 0;
      if (job.restLooks >= REST_LOOKS || job.steadyLooks >= REST_STEADY) job.calm = true;
      return !!job.calm;
    }
    // The building's foot in each canvas column - its lowest cell there (-1: none standing).
    // Three layers (flags=BACK_GRID): a building's OWN cells live in the grid it was stamped in -
    // the back grid when its id is on back.held, else the world. The crews read and raise the body
    // there; the middle's debris, mounds and sinking stay the world's below.
    const G = (b) => (PW.BACK_GRID && world.backGrid && world.backGrid.held && world.backGrid.held.has(b.id)) ? world.backGrid : world;
    function mapFoot(b, job) {
      const c = b.canvas, foot = new Int32Array(c.width).fill(-1);
      const y1 = Math.min(world.height - 3, b.oy + c.height);
      for (let lx = 0; lx < c.width; lx += 1) {
        const x = b.ox + lx;
        if (x < 1 || x >= world.width - 1 || printed(c)[lx] < 0) continue;
        for (let y = y1; y >= b.oy; y -= 1) if (PW.getOwner(G(b), x, y) === b.id) { foot[lx] = y; break; }
      }
      job.foot = foot;
    }
    // The lowest row of the blueprint in each canvas column, -1 where it has none (read once a
    // blueprint).
    const printed = (c) => {
      if (c.printBottom) return c.printBottom;
      const bottom = new Int16Array(c.width).fill(-1);
      for (let lx = 0; lx < c.width; lx += 1) for (let ly = c.height - 1; ly >= 0; ly -= 1) if (c.mat[ly * c.width + lx] || c.back[ly * c.width + lx]) { bottom[lx] = ly; break; }
      return (c.printBottom = bottom);
    };
    // (not under the building: the ground below its footing goes only as it comes down - eaten
    // from above, a column of it standing empty was dug into a pit under the wall that would stand
    // there; inside the blueprint's outline the crews dig what is in the way as they build anyway,
    // and under an eave or a wing held out over the ground it is the mound's slope)
    const beside = (b, x, y) => {
      const lx = x - b.ox;
      if (lx < 0 || lx >= b.canvas.width) return true;
      const bottom = printed(b.canvas)[lx];
      return bottom < 0 || b.oy + bottom < b.ground - 1 || y <= b.oy + bottom;
    };
    // (2) Take up to n cells of the heap round the building, from its top - the slopes of the
    // mound it stands on and the wreck lying by it, only what lies over the ground the building
    // first stood on. Each taken cell is gone.
    function eatHeap(b, job, n) {
      const tick = world.tick || 0;
      if (tick < (job.heapIdleUntil || 0)) return 0;
      const home = homeOf(b);
      let took = 0;
      const x0 = Math.max(2, b.body.left - FENCE), x1 = Math.min(world.width - 3, b.body.right + FENCE), w = x1 - x0 + 1;
      for (let k = 0; k < w && took < n; k += 1) {
        const x = x0 + (job.eatOut = ((job.eatOut || 0) + 1) % w);
        const y = world.groundTop[x];
        if (y >= home || !beside(b, x, y) || !heapAt(b, x, y)) continue;
        PW.set(world, x, y, M.AIR, { quiet: true });
        took += 1; stats.eaten = (stats.eaten || 0) + 1;
      }
      // (THE FLIP, 12-12: the tower falls in its OWN grid now - half its heap rests there, on the
      // middle's ground line. The crews eat that half too, from the top of each back column over
      // the home ground, where it is wreck and no one's; the middle's mound keeps its own rule.)
      const g = G(b);
      if (g !== world && took < n) {
        for (let k = 0; k < w && took < n; k += 1) {
          const x = x0 + (job.eatBack = ((job.eatBack || 0) + 1) % w);
          for (let y = Math.max(2, home - Li(400)); y < home; y += 1) {
            const bid = PW.get(g, x, y) & ID_MASK;
            if (bid === M.AIR || PW.mat.phase[bid] <= PW.PHASE.GAS) continue;
            if (HEAP[bid] === 1 && !PW.getOwner(g, x, y) && beside(b, x, y)) {
              PW.set(g, x, y, M.AIR, { quiet: true });
              took += 1; stats.eaten = (stats.eaten || 0) + 1;
            }
            break;   // (only the heap's surface: the first solid of the column, as the mound's rule eats from the top)
          }
        }
      }
      // (none left within reach: look again in a while, not every cell)
      if (!took) job.heapIdleUntil = tick + 300;
      return took;
    }
    // The building whole and home, what is left of its mound - the made ground packed beside it -
    // is taken away too, a lap of its columns at a time, so no hill of it stays (the side's stock
    // has what it was worth). False once a whole lap finds none.
    // (a lane the bundle no longer runs in - its run moved down with the building's cores as it came
    // home, the old lane's flags left on the air in the mound - is no bore: the made ground beside it
    // is the mound's, not the line's bed. With the hangar split, seed 3's slab tower came home and
    // 139 cells of the mound stood at its canvas edges round such a lane, 34 rows up)
    const liveLane = (x, y) => (world.pipes && world.pipes.lines || []).some((l) => x >= l.x0 && x <= l.x1
      && y >= l.ys[x - l.x0] - 1 && y <= l.ys[x - l.x0] + (world.pipes.BORE || 6));
    const shedStaleLanes = (x, y0, y1) => {
      let shed = false;
      for (let y = y0; y < y1; y += 1) {
        if ((PW.getFlags(world, x, y) & PW.FLAG.HOLLOW) && openAt(x, y) && !liveLane(x, y)) { PW.setFlag(world, x, y, PW.FLAG.HOLLOW, false); shed = true; }
      }
      return shed;
    };
    function clearMound(b, job) {
      const m = b.mound, w = m.x1 - m.x0 + 1;
      let took = 0;
      for (let k = 0; k < w && took < Math.max(1, Math.round(40 / (SCALE_K * SCALE_K))); k += 1) {
        const x = m.x0 + (job.moundCol = ((job.moundCol || 0) + 1) % w);
        const y = world.groundTop[x];
        if (y >= homeOf(b) - Li(2) || !beside(b, x, y)) continue;
        if (!heapAt(b, x, y) && !(shedStaleLanes(x, y, homeOf(b) - Li(2)) && heapAt(b, x, y))) continue;
        PW.set(world, x, y, M.AIR, { quiet: true });
        took += 1;
      }
      job.heapCredit = (job.heapCredit || 0) + took;
      stats.eaten = (stats.eaten || 0) + took;
      return took > 0;
    }
    // (3) The building comes down with its heap: a few rows of what lies under the whole of its
    // bed are taken into the work (two of them a cell, as any heap) and the building is set down
    // into their place in the same breath - every column of it, its cells and whatever stands in
    // its rooms, its cores and its record with it (the N87 re-found's machinery, downward in
    // steps) - so it never hangs over a gap. Only while there is heap or open air under every
    // column of it, and never past the ground it first stood on; never while a ball of it is out.
    // The bundle lets go first and threads the beds again after; the crews look the blueprint
    // over afresh at its new place.
    function trySink(b, job) {
      let dy = Math.min(SINK_STEP, homeOf(b) - b.ground), any = false;
      if (dy <= 0) return false;
      if ((b.cores || []).some((q) => q.free && !q.orb && !q.standing && !q.lost && !q.dead)) return false;
      // (read afresh: the crews build lower cells as they go)
      mapFoot(b, job);
      const foot = job.foot;
      for (let lx = 0; lx < foot.length && dy > 0; lx += 1) {
        if (foot[lx] < 0) continue;
        any = true;
        const x = b.ox + lx;
        let g = 0;
        while (g < dy) {
          const y = foot[lx] + 1 + g;
          if (!giveAt(b, x, y)) break;
          g += 1;
        }
        dy = g;
      }
      if (!any || dy <= 0) return false;
      const c = b.canvas, P = world.pipes;
      const sides = new Set();
      if (P && P.lines) for (const l of P.lines) if (l.cores.some((q) => q.building === b.id)) sides.add(l.side);
      for (const side of sides) P.releaseBuilding(side, b.id);
      // (a cell of another building, a tunnel or the bundle is neither carried nor written over)
      // (a PLATE's gallery air is open room, not structure: a building coming down carries its cells
      // - its cores - into it. Held 'fixed', the cores' cells were dropped on the way down and the
      // tower's cores died in the gallery - no living core, no crews, no rise, Q14)
      // (bundleAt is any HOLLOW cell, and a plate's gallery is HOLLOW: its air must not count as the
      // bundle - PS's trace)
      // (on a plate, the building's OWN cells carried into the gallery keep its HOLLOW flag - they
      // are the building's, carried again, never the bundle: PS's step trace, the core clipped a
      // row a step against them until its death-watch blasted it)
      const ownHollow = (x, y) => !!b.onPlate && PW.getOwner(world, x, y) === b.id;
      const fixed = (x, y) => (bundleAt(x, y) && !plateAir(x, y) && !ownHollow(x, y)) || tunnelAt(x, y) || (PW.getOwner(world, x, y) && PW.getOwner(world, x, y) !== b.id && !lineWreck(x, y) && !plateAir(x, y));
      // A building's OWN CORE cells are never dropped on the way down: carried into any open cell
      // that is not another building's - lane air, a plate's gallery, the clearance round a bore
      // (the bundle threads the cores again after the sink, as it always does). Dropped there,
      // the cores bled out a cell a step and died 40 rows above home - PS's trace, Q14.
      const coreOf = (x, y) => !!b.onPlate && (PW.get(world, x, y) & ID_MASK) === M.CORE && PW.getOwner(world, x, y) === b.id;   // (plates only: today's come-down elsewhere is unchanged)
      // (and into a PLATE's deck in its own column: a vault replaced the deck there when the building
      // was seated, and it takes its place again coming home)
      const plateCell = (x, y) => { const o = PW.getOwner(world, x, y); return !!o && !!(world.buildings[o - 1] && world.buildings[o - 1].plate); };
      const carriesCore = (x, ty) => {
        if (tunnelAt(x, ty)) return false;
        if (plateCell(x, ty)) return true;
        if (PW.mat.phase[PW.get(world, x, ty) & ID_MASK] > PW.PHASE.GAS) return false;
        const o = PW.getOwner(world, x, ty);
        return !o || o === b.id || lineAir(x, ty) || o >= 60000;
      };
      const LAYERS = ['paint', 'back', 'deco'];
      const put = (x, ty, value, owner, layers, flags) => {
        PW.set(world, x, ty, value, { quiet: true, keepPaint: true });
        for (let k = 0; k < 3; k += 1) PW.setLayer(world, LAYERS[k], x, ty, layers[k]);
        PW.setOwner(world, x, ty, owner);
        const g = PW.getFlags(world, x, ty);
        if (g & ~flags) PW.setFlag(world, x, ty, g & ~flags, false);
        if (flags & ~g) PW.setFlag(world, x, ty, flags & ~g, true);
      };
      const NONE = [0, 0, 0];
      let ate = 0;
      for (let lx = 0; lx < foot.length; lx += 1) {
        if (foot[lx] < 0) continue;
        const x = b.ox + lx, top = Math.max(1, b.oy);
        for (let y = foot[lx] + 1; y <= foot[lx] + dy; y += 1) if (!bundleAt(x, y) && !openAt(x, y) && giveAt(b, x, y)) ate += 1;
        // (from the foot up: each cell read before anything is written over it)
        for (let y = foot[lx]; y >= top; y -= 1) {
          const ty = y + dy;
          if (fixed(x, ty) && !(coreOf(x, y) && carriesCore(x, ty))) continue;
          // (a core cell the tap threads into wears the bore's HOLLOW flag - it is still the core's)
          if (fixed(x, y) && !coreOf(x, y)) { put(x, ty, M.AIR, 0, NONE, 0); continue; }
          put(x, ty, PW.get(world, x, y), PW.getOwner(world, x, y), LAYERS.map((l) => PW.getLayer(world, l, x, y)), PW.getFlags(world, x, y));
        }
        for (let y = top; y < top + dy; y += 1) if (!fixed(x, y)) put(x, y, M.AIR, 0, NONE, 0);
        if (PW.refreshGroundTop) PW.refreshGroundTop(world, x, Math.max(0, top - Li(4)));
      }
      job.heapCredit = (job.heapCredit || 0) + ate;
      stats.eaten = (stats.eaten || 0) + ate;
      // the record, at its new place (the blueprint the same, its rows dy lower)
      const fresh = PW.buildingRecord(world, { canvas: c, x: b.ox, y: b.oy + dy }, {});
      if (b.y === b.oy) b.y += dy;
      for (const key of ['oy', 'ground', 'body', 'floors', 'stairs', 'doors', 'slots', 'panels', 'devices', 'windows', 'storage', 'hatches', 'gates', 'hangar', 'pad', 'floating', 'runway', 'shaft']) b[key] = fresh[key];
      (b.cores || []).forEach((core, i) => {
        const f = fresh.cores[i];
        if (!f) return;
        core.vault = f.vault;
        core.homeY = f.y;
        core.y += dy;
      });
      // (its mounted guns come down on their mounts; the batteries on the ground stay where they are)
      for (const u of world.defence || []) if (u.building === b.id && u.type === 'turret' && !u.dead) { u.y += dy; if (u.base) u.base = { ...u.base, y: u.base.y + dy }; }
      if (b.base) {
        if (b.base.G !== undefined) b.base.G += dy;
        if (b.base.cores) b.base.cores = b.base.cores.map((q) => ({ x: q.x, y: q.y + dy }));
      }
      for (const side of sides) {
        const taps = P.TAPS && P.TAPS[b.type];
        for (const core of b.cores) {
          if (core.standing || core.lost || (!core.vault && !core.orb)) continue;
          // (an ORB - the capital bunker's - threads at its pit floor's row, as at its placing: pw-capital-growth's orbBedRow)
          // (a bunker re-found: its STORES INTAKE riser laid again by PS's attachIntake where the API stands; else the orb threads as a core)
          if (core.orb && P.attachIntake && b.pit && P.attachIntake(b)) continue;   // (no line near: the core threads below and syncIntakes lays the riser later)
          // (an orb threads at the trunk's own row where a line of the side passes under the pit - no step under the core, 12-21)
          // (a bunker with a pit: under its floor, ground + pit.depth + Li(6) at the least, the row PS's tap reads - pw-capital-growth's orbBedRow, 12-21)
          let y = core.orb ? Math.max(Math.round((core.homeY ?? core.y) + Math.max(3, Math.round(core.radius || Li(10))) + Li(4)), b.pit && b.ground !== undefined ? Math.round(b.ground + b.pit.depth + Li(6)) : -Infinity) : core.homeY;
          if (core.orb && P.lines) { const line = P.lines.find((l) => l.side === side && l.ys && l.x0 <= core.x && l.x1 >= core.x); if (line) { const row = line.ys[core.x - line.x0] + ((P.BORE || 5) >> 1); if (Math.abs(row - y) <= Li(16)) y = row; } }
          P.connectCore(core.x, y, side, taps, b.id, core.orb && b.pit ? { span: Math.max(Li(20), Math.round((b.pit.right - b.pit.left) / 2)) } : undefined);
        }
      }
      // (the work looked over afresh from the new place - its pool and its heap credit kept; the
      // judges look again, as at any change - not as a blow: a struck site's props let go)
      job.queue = []; job.seen = new Set(); job.dead = 0; job.rot = 0; job.sinceReady = 0; job.scanCol = 0; job.printAt = 0;
      mapFoot(b, job);
      if (world.structure && world.structure.notify) world.structure.notify(b.id);
      b.sunk = (b.sunk || 0) + dy;
      stats.sunk = (stats.sunk || 0) + dy;
      return true;
    }
    // The flat list of a building's print cells (N50: world-drawn works like the lake pump,
    // captured at generation, rebuilt by the same translators as the canvas).
    const printCells = (b) => (b.prints ? (b.printList || (b.printList = b.prints.flatMap((p) => p.cells))) : EMPTY_PRINT);
    const EMPTY_PRINT = [];
    // (a plate's crews: those of the buildings standing on it - their living cores)
    const plateCrew = (p) => (world.buildings || []).reduce((n, o) => n + (o && o.onPlate === p.id && !o.ruined && !o.dismantled && !o.takenUp && o.canvas ? coresAlive(o) : 0), 0);
    // (the stock a building's work draws on: its side's - a PLATE has no side of its own, its mend
    // is paid by the side of the buildings standing on it; read off b.side the plate's crews
    // starved, 9 cells a minute off the rubble, PS's lab 12-15)
    const stockOf = (b) => {
      if (!world.stock) return null;
      if (!b.plate || b.side) return world.stock[b.side] || null;
      const on = (world.buildings || []).find((o) => o && o.onPlate === b.id && !o.ruined && !o.dismantled && !o.takenUp && o.side);
      return on ? world.stock[on.side] || null : null;
    };
    // ECONOMY stage 2 (the plan's §2.2, behind PW.ENERGY_PRICES): a POPULATION, MILITARY, FARM or CORE building's crews draw
    // ENERGY from the stock where they drew HM; a plant's, a plate's and the rest draw HM as before
    const resOf = (b) => { const st = stockOf(b); return PW.ENERGY !== false && PW.ENERGY_PRICES !== false && st && st.energy !== undefined && b && (b.type === 'population' || b.type === 'military' || b.type === 'farm' || b.type === 'core') ? 'energy' : 'hm'; };
    const coresAlive = (b) => (b.cores || []).filter((core) => {
      // A core is alive while any of its own heart cells still stands.
      // (the livingCore rule, 12-12: an exposed, risen or settled-home ball is a MIDDLE thing -
      // expose swaps it out of the building's grid and settle redraws it in the world - so the
      // heart is looked for in BOTH; read building-grid-only, every ruin's crews counted their
      // own cores dead and no resurrection ever worked)
      const g = G(b);
      for (let dy = -Li(2); dy <= Li(2); dy += 1) for (let dx = -Li(2); dx <= Li(2); dx += 1) {
        if ((PW.get(g, core.x + dx, core.y + dy) & ID_MASK) === M.CORE) return true;
        if (g !== world && (PW.get(world, core.x + dx, core.y + dy) & ID_MASK) === M.CORE) return true;
      }
      return false;
    }).length;
    // Scan a few blueprint columns for wounds: cells the building should have and has not. While
    // a building's cores are out of their vaults, their whole descent corridor is left unscanned:
    // a risen core IS its own cells and brings them back down with it, and nothing may be rebuilt
    // across its way home. Once the cores settle, the corridor is scanned like everything else.
    const inUnit = (b, x, y) => !!b.coresOpen && (b.cores || []).some((core) => !core.orb && !core.settled && !core.lost && Math.abs(x - core.x) <= Li(14)
      && y >= Math.min(core.y, core.homeY ?? core.y) - Li(18) && y <= (core.homeY ?? core.y) + Li(11));
    // ---- N98 (the user's, 2026-11-22): the work vents through the building's top --------------------
    // While the crews work, the dust and the gas of the work go out through vents in the roof, as a
    // ventilation system's would. A building's vents (b.vents, found once per blueprint) are the
    // open cells over its highest roof near each end of its body; the roof cell under each carries
    // FLAG.VENT and world.vents maps its index to the building - the outlet PS's air (PW.air.vents)
    // lets the inside's gas out by. Every VENT_EVERY cells of work, a puff goes up out of one.
    const VENT_EVERY = 5;
    function ventsOf(b) {
      if (b.vents && b.vents.canvas === b.canvas) return b.vents.list;
      const list = [];
      const { left, right, top, bottom } = b.body;
      const roofAt = (x) => { for (let y = Math.max(1, top - Li(2)); y <= bottom; y += 1) if (PW.getOwner(G(b), x, y) === b.id && !PW.mat.open[PW.get(G(b), x, y) & ID_MASK]) return y; return -1; };
      const span = right - left;
      for (const f of span > Li(60) ? [0.22, 0.78] : [0.5]) {
        let best = null;
        // (looked for a third of the roof either way: item 10's smaller roofs carry their plates and
        // parapets over more of their span, and a tower on seed 11 found no open place at 12%)
        for (let d = 0; d < Math.max(Li(8), span * 0.3) && !best; d += 1) {
          for (const x of [Math.round(left + span * f) + d, Math.round(left + span * f) - d]) {
            const y = roofAt(x);
            if (y > 1 && PW.mat.open[PW.get(G(b), x, y - 1) & ID_MASK] && PW.mat.open[PW.get(G(b), x, y - 2) & ID_MASK]) { best = { x, y: y - 1, roof: y }; break; }
          }
        }
        if (best) list.push(best);
      }
      const map = world.vents || (world.vents = new Map());
      for (const v of list) {
        PW.setFlag(G(b), v.x, v.roof, PW.FLAG.VENT || 0);
        map.set(v.roof * world.width + v.x, b.id);
      }
      b.vents = { canvas: b.canvas, list };
      return list;
    }
    function vent(b, job, n) {
      if (!particles || !F || !n) return;
      job.ventWork = (job.ventWork || 0) + n;
      if (job.ventWork < VENT_EVERY) return;
      job.ventWork %= VENT_EVERY;
      const list = ventsOf(b);
      if (!list.length) return;
      const v = list[(job.ventN = ((job.ventN || 0) + 1)) % list.length];
      const h = PW.hash2(v.x * 7 + (job.ventN || 0), (world.tick || 0) & 1023);
      // the work's gas - a grey breath rising out of the vent - and now and then a fleck of its dust
      const g = 112 + (h & 31);
      particles.spawn(v.x + 0.5, v.y - 0.5, (((h >>> 5 & 31) - 16) * 0.4) / SCALE_K, (-34 - (h >>> 10 & 15)) / SCALE_K, 0, PW.abgr(g, g - 2, g - 6, 170), F.SMOKE | F.THIN, 2.6 + (h >>> 14 & 7) * 0.3);
      if ((h >>> 17 & 3) === 0) particles.spawn(v.x + 0.5, v.y - 0.5, (((h >>> 19 & 31) - 16) * 0.6) / SCALE_K, -40 / SCALE_K, M.DUST | 1 << 6, 0, 0, 2);
    }
    // (N122: the seconds a paced building has been growing - world time, at the build speed)
    const paceElapsed = (b) => ((world.tick || 0) - (b.paceAt || 0)) / 60 * (world.buildSpeed || 1);
    // (N122: the cells of a paced building's blueprint a second - counted once per build)
    function cellsOf(b) {
      const c = b.canvas;
      if (!b.paceCells && c) {
        let n = 0;
        for (let i = 0; i < c.mat.length; i += 1) n += (c.mat[i] ? 1 : 0) + (c.back && c.back[i] ? 1 : 0);
        b.paceCells = Math.max(1, n);
      }
      return b.paceCells || 1;
    }
    const BUILD_MAX = 11;   // N139: seconds (at the build speed) any building takes at the most
    // (held for a while - the work gate's calm, a plate still growing under it - a paced building lays in the time it has left,
    // never faster than 30% of its kind's time: pw-game-upgrade under PLATE_GROW, the gate 5.5 s on the tap re-laid at the click)
    const heldFor = (b, dt) => { if (!b.paceSecs || !b.buildFree) return; if (b.plateHeldAt !== b.paceAt) { b.plateHeldAt = b.paceAt; b.plateHeld = 0; } b.plateHeld = (b.plateHeld || 0) + dt * (world.buildSpeed || 1); };
    function paceOf(b) { const held = b.plateHeldAt === b.paceAt ? (b.plateHeld || 0) : 0; return cellsOf(b) / Math.max(b.paceSecs * 0.3, b.paceSecs - held); }
    const frozenVault = (b, x, y) => (b.cores || []).some((k) => k.vaultPrint && k.vault && x >= k.vault.x0 && x <= k.vault.x1
      && y >= (k.vault.lid ?? k.vault.top) && y <= k.vault.bottom);
    function scan(b, job) {
      const c = b.canvas, W = c.width;
      for (let n = 0; n < SCAN_COLS && job.scanCol < W; n += 1, job.scanCol += 1) {
        const lx = job.scanCol;
        for (let ly = 0; ly < c.height; ly += 1) {
          const i = ly * W + lx;
          const wanted = c.mat[i] & ID_MASK;
          const x = b.ox + lx, y = b.oy + ly;
          if (inUnit(b, x, y)) continue;
          // (a core kept across a level-up grown in place keeps its own vault - frozen from the canvas
          // it was laid with, pw-cores' vaultPrint: the new canvas's cells over its box are not built)
          if (b.accrete !== undefined && frozenVault(b, x, y)) continue;
          if (wanted && c.role[i] !== ROLES.CORE && c.role[i] !== ROLES.GRATE) {
            const now = PW.get(G(b), x, y) & ID_MASK;
            if ((now !== wanted || PW.getOwner(G(b), x, y) !== b.id) && !job.seen.has(i)) {
              job.seen.add(i);
              job.queue.push({ x, y, i, back: false, p: PRIORITY[c.role[i]] });
            }
          } else if (!wanted && c.back[i]) {
            // (a back layer that is there but not owned is a ruin's smeared panel, not the wall:
            // it is re-laid and claimed like a missing one; a room still full of unowned natural
            // ground - a growing lot, a slide through the wound - is queued for digging out)
            const now = PW.get(G(b), x, y) & ID_MASK;
            const open = now === M.AIR && (!PW.getLayer(G(b), 'back', x, y) || PW.getOwner(G(b), x, y) !== b.id);
            if ((open || diggable(b, now, x, y)) && !job.seen.has(-i - 1)) {
              job.seen.add(-i - 1);
              job.queue.push({ x, y, i, back: true, p: 2 });
            }
          }
        }
        stats.scanned += 1;
      }
      // The prints after the canvas (N50): same wounds, same queue, same translators. Print
      // cells take synthetic indices past the canvas's so the seen set and tombstones hold.
      const prints = printCells(b);
      if (job.scanCol >= W && prints.length) {
        const base = c.width * c.height;
        let at = job.printAt || 0;
        for (let n = 0; n < SCAN_COLS * 40 && at < prints.length; n += 1, at += 1) {
          const pc = prints[at];
          const key = base + at;
          const now = PW.get(G(b), pc.x, pc.y) & ID_MASK;
          if (pc.mat) {
            const wanted = pc.mat & ID_MASK;
            if (wanted === M.CORE) continue;             // hearts are not rebuilt, as in the canvas
            if ((now !== wanted || PW.getOwner(G(b), pc.x, pc.y) !== b.id) && !job.seen.has(key)) {
              job.seen.add(key);
              job.queue.push({ x: pc.x, y: pc.y, i: key, print: pc, back: false, p: 2 });
            }
          } else if (pc.back) {
            const open = now === M.AIR && (!PW.getLayer(G(b), 'back', pc.x, pc.y) || PW.getOwner(G(b), pc.x, pc.y) !== b.id);
            if ((open || diggable(b, now, pc.x, pc.y)) && !job.seen.has(-key - 1)) {
              job.seen.add(-key - 1);
              job.queue.push({ x: pc.x, y: pc.y, i: key, print: pc, back: true, p: 2 });
            }
          }
        }
        job.printAt = at;
      }
      if (job.scanCol >= b.canvas.width && (job.printAt || 0) >= prints.length && job.queue.length) {
        if (job.dead) { job.queue = job.queue.filter(Boolean); job.dead = 0; job.rot = 0; }
        // The build order (F2): from the bottom up, the cores' pillars running a storey ahead
        // (LEAD), the floors tying them, back then side walls trailing, glass last - and each
        // row grown from the middle outward, so the work never leans lopsided off its support
        // and topples. (Work is taken from the END of the queue, so the first work sorts last.)
        const cx = (b.body.left + b.body.right) / 2;
        job.queue.sort((a, q) => ((a.y + LEAD[a.p]) - (q.y + LEAD[q.p])) || (q.p - a.p) || (Math.abs(q.x - cx) - Math.abs(a.x - cx)));
      }
    }
    // Unowned natural ground standing inside the blueprint is the builders' to dig: a growing
    // lot's hillside, or the slide that filled a wound (A2.3b). Never ore and never bedrock.
    // (a GROWING PLATE takes back whatever unowned solid stands in its print - the dirt, and the orphaned matter
    // a bed's underpin or a street left there before it: 90 gallery cells of unowned concrete under s7's
    // capital stalled its plate at 93% for good - never ore, bedrock or a core)
    const diggable = (b, now, x, y) => (PW.mat.terrain[now] || (b.plateGrow && !b.plateGrow.done && now !== M.CORE && PW.mat.phase[now] === PW.PHASE.SOLID)) && now !== M.ORE && now !== M.BEDROCK && !PW.getOwner(G(b), x, y);
    // The work SPREADS like Life (the user's model): a cell may only be built touching work
    // that already stands, each class growing its own way - the pillars climb from the
    // translator on top of the core; the floors branch off the pillars and reach outward; the
    // back walls and side walls fill in from the pillars and floors; the finery from anything.
    // The sorted queue stays as the order the frontier PREFERS; readiness decides what it MAY
    // take. (Anything the building owns counts as standing - the bed and the gift below ground
    // are the first sources, so a newborn grows out of its translator exactly as asked.)
    const builtAt = (b, x, y) => PW.getOwner(G(b), x, y) === b.id;
    // The blueprint role under a neighbour (-1 outside the blueprint: the bed and the gift,
    // which count as structure).
    const roleAt = (b, x, y) => {
      const c = b.canvas, lx = x - b.ox, ly = y - b.oy;
      return lx >= 0 && ly >= 0 && lx < c.width && ly < c.height ? c.role[ly * c.width + lx] : -1;
    };
    const FLOORY = (r) => r === ROLES.SLAB || r === ROLES.ROOF || r === ROLES.STAIR;
    function ready(b, cell) {
      const { x, y, p } = cell;
      if (cell.print) {
        // A print cell grows against the building's own cells or the earth around the work
        // (the pump chamber rebuilds inward from the ground it is dug into - N50).
        const anchored = (ax, ay) => {
          if (PW.getOwner(G(b), ax, ay) === b.id) return true;
          const id = PW.get(G(b), ax, ay) & ID_MASK;
          return id !== M.AIR && id !== M.WATER && PW.mat.terrain[id];
        };
        return anchored(x - 1, y) || anchored(x + 1, y) || anchored(x, y + 1) || anchored(x, y - 1);
      }
      if (p === 0) return builtAt(b, x, y + 1) || builtAt(b, x - 1, y + 1) || builtAt(b, x + 1, y + 1) || builtAt(b, x, y - 1);
      if (p === 1) return builtAt(b, x - 1, y) || builtAt(b, x + 1, y) || builtAt(b, x, y + 1);
      if (p === 3) {
        // The side walls follow once the floors reach the ends (N23F): a wall cell climbs its
        // own wall, stands on a floor, a pillar or the bed, or starts beside the floor that
        // has just arrived at the building's end - never off the back walls alone.
        // (the owner first, the role only where the owner holds: the same answer, the blueprint
        // read for a fraction of the cells - roleAt was a seventh of repair's storm cost)
        if (builtAt(b, x, y + 1)) {
          const under = roleAt(b, x, y + 1);
          if (under === ROLES.WALL || under === ROLES.FRAME || under === -1 || FLOORY(under)) return true;
        }
        const side = (nx) => { if (!builtAt(b, nx, y)) return false; const r = roleAt(b, nx, y); return FLOORY(r) || r === ROLES.WALL; };
        return side(x - 1) || side(x + 1);
      }
      return builtAt(b, x - 1, y) || builtAt(b, x + 1, y) || builtAt(b, x, y + 1) || builtAt(b, x, y - 1);
    }
    // Restore one queued cell. Debris in the wound is swept into the recycler first - that is
    // where the building's own HM comes from. The sort already orders the work storey by storey
    // with the frame ahead of the finery at each height, so every class builds in its turn.
    function restore(b, job) {
      // The queue is sorted with the first work at the END; finished or impossible entries
      // become tombstones and the array is compacted now and then. Each placement attempt
      // looks at a bounded window, the window's start going round the queue across calls -
      // the old rotate-to-front deferral moved the whole queue for every unready cell, which
      // on a sixty-thousand-cell blueprint was O(n^2) and froze the page (the user's crash;
      // repair's share of the performance pass).
      const q = job.queue;
      const tick = world.tick || 0;
      // (a job with nothing to pay a cell with scans an eighth of a window: the free work - debris recycled, a cell already
      // standing struck off - goes on at that pace, and the pool's top-up is not waited on at 400 asks a call)
      const broke = !(b.buildFree || !world.stock || job.pool >= 1 / CELLS_PER_HM || (job.heapCredit || 0) >= EAT_PER_CELL
        || ((stockOf(b) || {})[resOf(b)] || 0) >= 1 || tick >= (job.heapIdleUntil || 0));
      // (the held cells by position: a cell laid releases the hold on its four neighbours at once - a growing plate or tower lays
      // its front cell by cell, and each next cell had just been refused; without the release every cell waited the hold out)
      const HK = (x, y) => y * world.width + x;
      const held = job.held || (job.held = new Map());
      const release = (x, y) => { if (!held.size) return; for (const k of [HK(x - 1, y), HK(x + 1, y), HK(x, y - 1), HK(x, y + 1)]) { const h = held.get(k); if (h) { h.holdAt = undefined; held.delete(k); } } };
      const kill = (idx, cell) => { q[idx] = null; job.dead = (job.dead || 0) + 1; job.seen.delete(cell.back ? -cell.i - 1 : cell.i); };
      const compact = () => {
        // (the old 2048 floor let a small job sit at 1322 entries, 1321 of them dead, for ever)
        if ((job.dead || 0) > 128 && job.dead * 3 > q.length) { job.queue = q.filter(Boolean); job.dead = 0; job.rot = 0; }
      };
      const pay = () => {
        // N100: the heap first - two of its cells into each one built: one off the mound's slopes
        // round the building each time (the whole mound goes down together), the rest from what
        // came out from under the bed as it came down - then the pool and the stock
        const credit = job.heapCredit || 0;
        job.heapCredit = credit + eatHeap(b, job, credit < EAT_PER_CELL ? EAT_PER_CELL - credit : 1);
        if (job.heapCredit >= EAT_PER_CELL) { job.heapCredit -= EAT_PER_CELL; stats.fromHeap = (stats.fromHeap || 0) + 1; return true; }
        if (job.pool >= 1 / CELLS_PER_HM) { job.pool -= 1 / CELLS_PER_HM; return true; }
        // N73: a newborn's whole body is already paid for (the growth engine's lot price) -
        // its first rise draws no stock. A world with no economy at all (the lab) builds free.
        if (b.buildFree || !world.stock) { job.pool += 1 - 1 / CELLS_PER_HM; return true; }
        // The bundle's HM tops the pool up, one unit at a time.
        const stock = stockOf(b), res = resOf(b);
        if (stock && (stock[res] || 0) >= 1) { stock[res] -= 1; job.pool += 1 - 1 / CELLS_PER_HM; stats.hmFromStock += 1; if (res === 'energy') stats.energyFromStock = (stats.energyFromStock || 0) + 1; job.drawn = (job.drawn || 0) + 1; return true; }
        stats.waiting += 1;
        return false;
      };
      const attempt = (idx, cell, force) => {
        const c = b.canvas, i = cell.i;
        const now = PW.get(G(b), cell.x, cell.y) & ID_MASK;
        // Not touching standing work yet: the frontier passes it by (unless forced: an island
        // cut off in the blueprint must not stall the work forever).
        if (!force && !ready(b, cell)) return 'skip';
        if (cell.back) {
          if (LOOSE[now]) {
            PW.set(G(b), cell.x, cell.y, M.AIR, { quiet: true });
            job.pool += HM_PER_DEBRIS; stats.recycled += 1; stats.hmFromDebris += HM_PER_DEBRIS;
          } else if (diggable(b, now, cell.x, cell.y)) {
            PW.set(G(b), cell.x, cell.y, M.AIR, { quiet: true });
            job.pool += HM_PER_DEBRIS * 0.5; stats.dug = (stats.dug || 0) + 1;
          } else if (now !== M.AIR || (PW.getLayer(G(b), 'back', cell.x, cell.y) && PW.getOwner(G(b), cell.x, cell.y) === b.id)) { kill(idx, cell); return 'again'; }
          if (!pay()) return false;
          PW.setLayer(G(b), 'back', cell.x, cell.y, cell.print ? cell.print.back : c.back[i]);
          PW.setOwner(G(b), cell.x, cell.y, b.id);
          stats.backRestored += 1;
          job.built = (job.built || 0) + 1;   // (a laid back-wall cell is the job's work too - the counter read front-only)
          job.passProgress = (job.passProgress || 0) + 1;
          release(cell.x, cell.y);
          kill(idx, cell);
          return true;
        }
        const wanted = (cell.print ? cell.print.mat : c.mat[i]) & ID_MASK;
        if (now === wanted && PW.getOwner(G(b), cell.x, cell.y) === b.id) { kill(idx, cell); return 'again'; }
        // A core cell is never built over - its own building's or not: only a blast takes it. (On
        // seed 7 at 3ac33b4 a sag pushed a bed's core cells a row down into its steel; built over
        // as the building's own cells, 29 of them were lost for good - hearts are not rebuilt.)
        if (now === M.CORE) return 'skip';
        const openish = now === M.AIR || now === M.WATER || PW.mat.phase[now] === PW.PHASE.GAS;
        // (STAGE 3, a building growing into its next canvas: only a cell PS's wouldHold says would
        // stand is laid - the rest wait their support. One ask a placed cell, no notify on the way:
        // the hold set made once follows the grown cells - PS's review)
        if (b.accrete && openish && !force && PW.stability && PW.stability.wouldHold && !PW.stability.wouldHold(world, cell.x, cell.y, b.id)) { cell.holdAt = tick; held.set(HK(cell.x, cell.y), cell); return 'held'; }
        // (a GROWING PLATE's cell going into the open stands only where PS's plateHolds says it would - joined
        // to ground or its own laid cells and spanned; a cell replacing ground passes at once - PS's review (b))
        if (b.plateGrow && !b.plateGrow.done && openish && !force && PW.stability && PW.stability.plateHolds && !PW.stability.plateHolds(world, cell.x, cell.y, b.id)) return 'skip';
        // (PLATE_SEED_GROUNDED, 12-24 - the Checklist's ruling read whole: a growing plate's cell is laid only OVER solid ground or a cell
        // the plate already holds - direct support, from the ground up. plateHolds' span rule (joined and spanned within 30) let the
        // crews lay a course over a hollow that the stability then dropped: s3's plate #50, 37 cells on rows 902-903 gone in one tick,
        // become air, dust, loose soil and debris. = false: plateHolds alone, as before)
        if (b.plateGrow && !b.plateGrow.done && openish && !force && PW.PLATE_SEED_GROUNDED !== false) {
          const g = G(b), below = PW.get(g, cell.x, cell.y + 1) & 63;
          const held = PW.mat.phase[below] >= PW.PHASE.POWDER || PW.getOwner(g, cell.x, cell.y + 1) === b.id;
          if (!held) return 'skip';
        }   // (a plate's refusals are not held: its growth is read cell by cell - pw-plate-grow's 'rise over time' - and plateHolds was never the stall)
        // (nor over the ground its root comes up through to its tap's foot - pw-roots-tap with
        // GROW_ACCRETE on, s3; the lines lay the tap again round the body - see clearAccreted)
        // ('fenced', not 'skip': a fenced cell is never the fallback the forced lap takes - taken as the fallback it skipped again,
        // reset sinceReady, and the six edge-wall cells behind it in the queue were never forced: pw-grow-stand on the size
        // ladder, a level-3 tower whole but for 14 cells and its job open for ever, 12-22)
        if (b.accrete && b.rootPort && Math.abs(cell.x - b.rootPort.x) <= Li(2) && cell.y > b.rootPort.y && cell.y <= b.rootPort.y + Li(8)) return 'fenced';
        if (!openish && !LOOSE[now] && PW.getOwner(G(b), cell.x, cell.y) !== b.id) {
          // A risen core standing in the cell moves on later: the work waits its turn again.
          if (now === M.CORE || now === M.STEEL) return 'skip';
          if (!diggable(b, now, cell.x, cell.y)) { kill(idx, cell); return 'again'; }
        }
        if (LOOSE[now]) {
          job.pool += HM_PER_DEBRIS; stats.recycled += 1; stats.hmFromDebris += HM_PER_DEBRIS;
        } else if (!openish && diggable(b, now, cell.x, cell.y)) {
          job.pool += HM_PER_DEBRIS * 0.5; stats.dug = (stats.dug || 0) + 1;
        }
        // Water standing in the wound is never destroyed by the rebuild (PS's flood test:
        // every cell stamped over a flooded spot deleted a water cell). It is displaced to
        // the top of its column, the way the particles' displace() does; shut in with
        // nowhere to go, the cell waits its turn. The seat is CHECKED before pay and the
        // water MOVED only after it - lifting first duplicated a cell every time the HM ran
        // out between the two (PS's second catch: +27 cells on the same flood).
        let liftTo = -1;
        if (now === M.WATER) {
          let top = cell.y;
          while (top > 1 && (PW.get(G(b), cell.x, top - 1) & ID_MASK) === M.WATER) top -= 1;
          if ((PW.get(G(b), cell.x, top - 1) & ID_MASK) !== M.AIR) return 'skip';
          liftTo = top - 1;
        }
        if (!pay()) return false;
        if (liftTo >= 0) PW.set(G(b), cell.x, liftTo, PW.get(G(b), cell.x, cell.y), { quiet: true });
        PW.set(G(b), cell.x, cell.y, cell.print ? cell.print.mat : c.mat[i], { quiet: true });
        PW.setLayer(G(b), 'paint', cell.x, cell.y, cell.print ? cell.print.paint : c.paint[i]);
        PW.setOwner(G(b), cell.x, cell.y, b.id);
        { const RO = PW.buildingKit && PW.buildingKit.ROLE; if (G(b).isBackGrid && PW.FLAG.PASS && RO && !cell.print) { const r = c.role[cell.i]; if (r === RO.STAIR || r === RO.ORNAMENT || r === RO.PROP || r === RO.DEVICE) PW.setFlag(G(b), cell.x, cell.y, PW.FLAG.PASS); } }
        // A rebuilt grated drain span gets its HATCH flag back (N64: water passes through it).
        if ((b.hatches || []).some((h) => cell.x >= h.x0 && cell.x <= h.x1 && cell.y >= h.y0 && cell.y <= h.y1)) {
          PW.setFlag(G(b), cell.x, cell.y, PW.FLAG.HATCH);
        }
        if (!cell.print && c.deco[i]) PW.setLayer(G(b), 'deco', cell.x, cell.y, c.deco[i]);
        stats.restored += 1;
        job.built = (job.built || 0) + 1;
        job.passProgress = (job.passProgress || 0) + 1;
        if (particles && F && (stats.restored & 3) === 0) {
          particles.spawn(cell.x + 0.5, cell.y + 0.5, (((PW.hash2(cell.x, cell.y) & 63) - 32) * 0.6) / SCALE_K, -26 / SCALE_K, M.DEBRIS | 3 << 6, 0, 0, 3);
        }
        release(cell.x, cell.y);
        kill(idx, cell);
        return true;
      };
      const SCAN_CAP = 400, cap = broke ? SCAN_CAP >> 3 : SCAN_CAP;
      let scanned = 0, fallbackIdx = -1, fallbackCell = null, n = 0, heldSkips = 0;
      const start = q.length - 1 - (job.rot || 0);
      // (the window walks down the queue and wraps at its foot: the same slots in the same order
      // as ((start - n) mod length), one subtraction a slot instead of two modulos - the hottest
      // line of repair's storm cost, PS's profile)
      let idx = q.length ? ((start % q.length) + q.length) % q.length : 0;
      for (; n < q.length && scanned < cap; n += 1, idx = idx > 0 ? idx - 1 : q.length - 1) {
        const cell = q[idx];
        if (!cell) continue;
        // (a candidate stability held lately is passed over without the ask, a few seconds; the walk itself is bounded)
        if (cell.holdAt !== undefined && tick - cell.holdAt < HOLD_RETRY) { heldSkips += 1; if (n > SCAN_CAP * 4) break; continue; }
        scanned += 1;
        const r = attempt(idx, cell, false);
        if (r === true) { job.sinceReady = 0; compact(); return true; }
        if (r === false) return false;
        if ((r === 'skip' || r === 'held') && fallbackIdx < 0) { fallbackIdx = idx; fallbackCell = cell; }   // (a 'fenced' cell is passed over, never the fallback)
      }
      // (the window advances by the cap as it always did - by the slots walked it covered the queue in another order and a
      // capital on seed 3 appended a lot it should not have, pw-energy-prices; a broke job advances by its eighth)
      job.rot = ((job.rot || 0) + cap) % Math.max(1, q.length);
      job.sinceReady = (job.sinceReady || 0) + scanned + heldSkips;   // (a held cell passed over was looked at and found not ready, as before: the forced lap comes no later)
      // A whole lap found nothing touching: take the best candidate anyway, so an island cut
      // off in the blueprint never stalls the work.
      if (fallbackCell && job.sinceReady > q.length + SCAN_CAP) {
        job.sinceReady = 0;
        const r = attempt(fallbackIdx, fallbackCell, true);
        if (r === true) { compact(); return true; }
        if (r === false) return false;
      }
      compact();
      return false;
    }
    // The recycler: debris lying against the building - on its floors, its roof, in its rooms -
    // is swept into the pool, a few cells a second, while the building wants HM.
    function recycle(b, job, cells) {
      // (the flip: the building's floors, rooms and roof - and the wreck lying on them - are in
      // its own grid; the recycler read the middle and ate nothing)
      const g = G(b);
      const left = b.body.left - Li(2), right = b.body.right + Li(2);
      const top = b.body.top - Li(4), bottom = (b.ground || b.body.bottom) + Li(6);
      for (let n = 0; n < cells * 8 && n < (right - left + 1); n += 1) {
        const x = left + ((job.recCol = ((job.recCol || 0) + 1)) % (right - left + 1));
        for (let y = top; y <= bottom; y += 1) {
          const id = PW.get(g, x, y) & ID_MASK;
          if (!LOOSE[id]) continue;
          const touching = PW.getOwner(g, x, y - 1) === b.id || PW.getOwner(g, x, y + 1) === b.id
            || PW.getOwner(g, x - 1, y) === b.id || PW.getOwner(g, x + 1, y) === b.id;
          if (!touching) continue;
          PW.set(g, x, y, M.AIR, { quiet: true });
          job.pool += HM_PER_DEBRIS;
          job.passProgress = (job.passProgress || 0) + 1;
          stats.recycled += 1;
          stats.hmFromDebris += HM_PER_DEBRIS;
          if ((cells -= 1) <= 0) return;
        }
      }
    }
    // THE FORECOURT (PS's 12-19 finding, s7's base #91: rebuilt whole, its own grid clear, and 969 cells of its own collapse's
    // rubble lying across its front in the STREET grid - the middle layer is no building's, so nobody cleared it and its door and
    // pad stayed buried; behind PW.CLEAR_FORECOURT on by default): a building held in its own grid has its crews take the loose
    // stuff - debris, rubble, loose soil and stone, no one's - lying in the world grid over its footprint and FORECOURT either
    // side, from its ground row up, as heap credit, at the recycler's pace and under the same calm. The war's rubble beyond the
    // forecourt stays for the tanks' blades and the mechs; the plate's own deck and anything owned is never touched.
    const FORECOURT = Li(24), FORECOURT_UP = Li(60), FORECOURT_MIN = Li(40), FORECOURT_LOOK = 300;
    // (how much loose, no one's, lies in the world grid over the footprint and forecourt - counted to limit)
    function forecourtHeap(b, limit = 1e9) {
      if (!b.body || !b.ground) return 0;
      let n = 0;
      const left = Math.max(1, b.body.left - FORECOURT), right = Math.min(world.width - 2, b.body.right + FORECOURT), top = Math.max(1, b.ground - FORECOURT_UP);
      for (let x = left; x <= right; x += 1) for (let y = b.ground - 1; y >= top; y -= 1) { const id = PW.get(world, x, y) & ID_MASK; if (LOOSE[id] && !PW.getOwner(world, x, y) && (n += 1) >= limit) return n; }
      return n;
    }
    function clearForecourt(b, job, cells) {
      if (PW.CLEAR_FORECOURT === false || G(b) === world || !b.body || !b.ground) return;
      const left = Math.max(1, b.body.left - FORECOURT), right = Math.min(world.width - 2, b.body.right + FORECOURT);
      const top = Math.max(1, b.ground - FORECOURT_UP), bottom = b.ground - 1;
      for (let n = 0; n < cells * 8 && n < (right - left + 1); n += 1) {
        const x = left + ((job.fcCol = ((job.fcCol || 0) + 1)) % (right - left + 1));
        for (let y = bottom; y >= top; y -= 1) {
          const id = PW.get(world, x, y) & ID_MASK;
          if (!LOOSE[id] || PW.getOwner(world, x, y)) continue;
          PW.set(world, x, y, M.AIR, { quiet: true });
          job.pool += HM_PER_DEBRIS;
          job.passProgress = (job.passProgress || 0) + 1;
          stats.recycled += 1; stats.forecourt = (stats.forecourt || 0) + 1;
          stats.hmFromDebris += HM_PER_DEBRIS;
          if ((cells -= 1) <= 0) return;
        }
      }
    }
    // (a rebuilt building's footing is bedded on the ground under it: a column whose lowest cell stands
    // over a seam of air a few rows deep has its own footing carried down to the ground - the building's
    // own cells, in its own grid; the land is not touched. Uncoated by the town's skin, the loose stuff
    // a ruin settled on can run out from under one column - pw-heap-rebuild s3/s11, 12-14)
    // (STAGE 3's close: a building grown into its next canvas gives up what its old body had that the
    // new one does not want - its old roof where the new canvas has a room, a column past a narrower
    // body - taken out as material, as a heap is (counted to the job's heap credit). Never a core,
    // never a vault's cell, never anyone else's)
    function clearAccreted(b, job) {
      const p = b.accrete;
      b.accrete = null;
      if (!p || !b.canvas) return 0;
      const g = G(b), c = b.canvas;
      const vault = (x, y) => (b.cores || []).some((k) => k.vault && x >= k.vault.x0 && x <= k.vault.x1 && y >= Math.min(k.vault.top, k.vault.lid ?? k.vault.top) && y <= k.vault.bottom);
      let n = 0;
      for (let y = p.y0; y <= p.y1; y += 1) for (let x = p.x0; x <= p.x1; x += 1) {
        if (PW.getOwner(g, x, y) !== b.id) continue;
        const id = PW.get(g, x, y) & ID_MASK;
        if (id === M.CORE || vault(x, y)) continue;
        const lx = x - b.ox, ly = y - b.oy, inC = lx >= 0 && ly >= 0 && lx < c.width && ly < c.height, i = ly * c.width + lx;
        if (inC && c.mat[i]) continue;
        if (inC && c.back[i] && id === M.AIR) continue;
        if (id !== M.AIR) { PW.set(g, x, y, M.AIR, { quiet: true }); n += 1; }
        if (!(inC && c.back[i])) { PW.setLayer(g, 'back', x, y, 0); PW.setOwner(g, x, y, 0); }
        PW.setLayer(g, 'paint', x, y, 0);
      }
      if (n) {
        job.heapCredit = (job.heapCredit || 0) + n * 0.5;
        stats.accreteCleared = (stats.accreteCleared || 0) + n;
        if (world.structure && world.structure.notify) world.structure.notify(b.id);
      }
      // (its root's tap - the building's own channel, laid against the old body - is let go, and the
      // lines' tap step lays it again round the body as it now stands: pw-roots-tap with the flag on,
      // s3, a capital root left stranded by the junction)
      if (world.pipes && world.pipes.retap) world.pipes.retap(b.id);
      return n;
    }
    function bedFooting(b) {
      if (!b || !b.body || b.ground === undefined) return 0;
      const g = G(b);
      let laid = 0;
      for (let x = b.body.left; x <= b.body.right; x += 1) {
        let low = -1;
        for (let y = b.ground + Li(80); y >= b.ground - Li(4); y -= 1) if (PW.getOwner(g, x, y) === b.id) { low = y; break; }
        if (low < 0) continue;
        const cells = [];
        for (let d = 1; d <= Li(3); d += 1) {
          const y = low + d;
          if (PW.mat.phase[PW.get(world, x, y) & ID_MASK] > PW.PHASE.GAS || PW.mat.phase[PW.get(g, x, y) & ID_MASK] > PW.PHASE.GAS) break;
          if (PW.getFlags(world, x, y) & (PW.FLAG.HOLLOW | PW.FLAG.TUNNEL)) { cells.length = 0; break; }
          cells.push(y);
          if (d === Li(3)) cells.length = 0;   // (deeper than a seam: not a footing's to fill)
        }
        for (const y of cells) {
          PW.set(g, x, y, M.FOUNDATION, { quiet: true });
          PW.setOwner(g, x, y, b.id);
          PW.setLayer(g, 'paint', x, y, PW.abgr ? PW.abgr(118, 116, 110) : 0);
          laid += 1;
        }
      }
      if (laid) stats.bedded = (stats.bedded || 0) + laid;
      return laid;
    }
    function step(dt = 1 / 60) {
      // (THE FORECOURT SWEEP: a standing building with no job, held in its own grid, whose forecourt lies under a heap of the
      // war's rubble gets its crews called out - a few buildings a look, every FORECOURT_LOOK ticks)
      if (PW.CLEAR_FORECOURT !== false && world.backGrid && world.backGrid.held) {
        const t = world.tick || 0, list = world.buildings || [];
        if (list.length && t % FORECOURT_LOOK === 7) {
          const from = (fcSweep = (fcSweep || 0) % list.length);
          for (let k = 0; k < 12 && k < list.length; k += 1) {
            const b = list[(from + k) % list.length];
            fcSweep = (from + k + 1) % list.length;
            if (!b || !b.canvas || b.plate || b.ruined || b.dismantled || b.takenUp || b.underConstruction || jobs.has(b.id) || !world.backGrid.held.has(b.id)) continue;
            if (forecourtHeap(b, FORECOURT_MIN) >= FORECOURT_MIN) { notify(b.id); stats.forecourtCalls = (stats.forecourtCalls || 0) + 1; }
          }
        }
      }
      for (const [id, job] of jobs) {
        const b = (world.buildings || [])[id - 1];
        // (a re-seated lot leaves an empty record behind: no canvas, nothing to build)
        // (nor a plate lifted again - taken up, its record stays for its id, its job let go)
        if (!b || !b.canvas || b.takenUp) { jobs.delete(id); continue; }
        // While this job works the building is a construction site (b.growing): the structure
        // system judges it by what stands, not against its blueprint, and it shrugs off light
        // blows. Cleared the moment the work is done or stops.
        b.growing = false;
        // The resurrection (F part 2): a ruined building rebuilds while its cores stand risen
        // over the wreck, or have already gone home alive (each settles the moment its vault is
        // rebuilt and clear, and works on from there); the descent corridors of the cores still
        // out stay open under them. When enough stands the ruin is over, the vaults close and
        // the fine work follows.
        // (a building going up for the first time counts too: its cores are already home in
        // fresh beds, nothing ever rose - but below the ruin line it must still be worked)
        const risen = PW.REBUILD_RUINS && b.ruined && (!!b.underConstruction
          || (b.cores || []).some((core) => core.free || core.settled) || !!b.coresHome
          // (a ruined PLATE with a building still standing on it is that building's to mend - see alive)
          || (!!b.plate && plateCrew(b) > 0));
        if (b.ruined && !risen) continue;
        // (WARZONES, the user's 12-13: a ruined population building or farm rises again only once
        // nature has grown back over its ground - never a city's own main, or a shelled city could
        // not come back; military buildings and hangars rebuild as ever. Its VAULTS are made good
        // first all the same, and its risen cores taken home. And a FALLEN city's ruins are the
        // win's ground, exempt as the victor's capital over them is: held, their work never cleared
        // the wreck from the victor's site - s11's win stood at 9% for five minutes, 12-14)
        const CG = world.capitalGrowth;
        // (a FALLEN city's ruins are never rebuilt - the user's 12-18 rule, turn 267: once every core of a territory is
        // gone it can no longer regrow; nature, or its conqueror, takes the ground. Its crews had cast a farm's core
        // anew in its ruin, pw-territory-fall's s3, 12-19)
        if (b.ruined && CG && CG.ofFallen && CG.ofFallen(b.id) && !PW.FALLEN_REBUILD) { job.waiting = 'fallen'; b.waiting = 'fallen'; continue; }
        // (THE CENTRE FORTRESS, S1 - the user's 12-22: its blockhouses are repaired only while a neutral town round the middle keeps
        // a living core (pw-centre-fort fed); the towns gone, nothing on the summit is rebuilt - what stands fights on)
        if (PW.centreFort && PW.CENTRE_FORT !== false && PW.centreFort.isPost(world, b) && !PW.centreFort.fed(world)) { job.waiting = 'unfed'; b.waiting = 'unfed'; continue; }
        // (held so, it says so: the job's last gate answer otherwise stood as its label - 'debris' long
        // after the debris had stilled, PS's trace of pw-heap-rebuild, 12-14)
        // (12-14, WGM's recommendation taken under the standing orders, the user's veto open: a ruin
        // rebuilds from its OWN heap at once - N100's rule - and the warzone rule holds only NEW
        // population buildings and farms. The hold below stays behind PW.WAR_HOLD_RUINS for the veto)
        if (PW.WAR_HOLD_RUINS && b.ruined && !b.underConstruction && (b.type === 'population' || b.type === 'farm') && CG && CG.warzone && b.body
          && !(b.cores || []).some((core) => core.free) && !CG.isMain(b.id) && !(CG.ofFallen && CG.ofFallen(b.id))
          && CG.warzone(b.body.left - LOT_GAP, b.body.right + LOT_GAP)) { job.waiting = 'warzone'; b.waiting = 'warzone'; continue; }
        // N87: while its balls float and the new bed is being decided, the crews keep off the
        // lot - eating the heap would carry the ground the bed must sit on away under it.
        if (b.refoundPending) continue;
        // N100: nor while what came down is still coming down (the user's: rebuilt only once the
        // structure has finished falling and settled)
        if (!settled(b, job)) continue;
        // A parked job stood down starved: its queue and seen set are let go (tens of
        // thousands of entries per tower - the long war's memory leak, PS's soak). It wakes
        // when HM reaches its side's stock, or when fresh damage calls notify (scanCol 0),
        // and the scan rebuilds its work from the blueprint.
        if (job.parked) {
          const stock = stockOf(b);
          if (job.scanCol === 0 || (stock && (stock[resOf(b)] || 0) >= 1)) { job.parked = false; job.scanCol = 0; job.printAt = 0; }
          else continue;
        }
        const printsLen = printCells(b).length;
        if (job.scanCol < b.canvas.width || (job.printAt || 0) < printsLen) scan(b, job);
        // (the wound is looked over whatever the gate says - looking is not work; the work waits)
        if (!gateOpen(b, job)) { heldFor(b, dt); continue; }
        // (ORNAMENTS alone left - a cornice beyond the plate's edge waiting on the skirt - do not keep a paced site open past its time:
        // the building counts whole, and they are laid as wounds when the ground beside carries them; 14 cells held s7's base a
        // site 20 s under PLATE_GROW, 12-19)
        // (a regrowing body's cells over its root's channel - the fence at restore's rootPort skip - are
        // never laid while the old tap stands; they do not hold the site open. Once the rest is whole the
        // accreted close below lets the tap go and lays it again round the new body, and ONE more pass
        // lays them (or finds the new tap there). A level-3 capital's wider cradle sat on the channel's
        // column and the job never ended at health 1.00 - pw-grow-accrete on the size ladder, 12-21)
        const fencedBy = b.accrete && b.rootPort ? (cell) => cell && !cell.back && Math.abs(cell.x - b.rootPort.x) <= Li(2) && cell.y > b.rootPort.y && cell.y <= b.rootPort.y + Li(8) : null;
        const fenced = fencedBy ? job.queue.reduce((n, cell) => n + (fencedBy(cell) ? 1 : 0), 0) : 0;
        const pending = job.queue.length - (job.dead || 0) - fenced;
        const RO = PW.buildingKit && PW.buildingKit.ROLE;
        const ornamentsOnly = pending > 0 && pending <= 64 && b.paceSecs && b.buildFree && paceElapsed(b) >= b.paceSecs && RO
          && job.queue.every((cell) => !cell || cell.back || b.canvas.role[cell.i] === RO.ORNAMENT);
        if (pending <= 0 || ornamentsOnly) {
          if (job.scanCol >= b.canvas.width && (job.printAt || 0) >= printsLen) {
            // A pass that built or cleared anything may have unblocked wounds that were dropped
            // while debris or wreckage sat in them (and back walls hidden behind solids are not
            // even seen until the cell clears) - look over the blueprint again. Only a pass that
            // changed nothing ends the work.
            if ((job.passProgress || 0) > 0) { job.passProgress = 0; job.scanCol = 0; job.printAt = 0; job.queue = []; job.dead = 0; job.rot = 0; }
            // N100: whole again, but still up on what is left of its heap - the crews work on
            // down through it (what they take goes to the side's stock), the building coming
            // down with it to the ground it first stood on
            else if (homeOf(b) > b.ground && ((world.tick || 0) < (job.sinkAt || 0) || trySink(b, job))) {
              if ((world.tick || 0) >= (job.sinkAt || 0)) job.sinkAt = (world.tick || 0) + SINK_EVERY;
            } else if (b.mound && homeOf(b) <= b.ground + Li(3) && clearMound(b, job)) {
              // (home: the rest of the mound goes)
            } else if (b.paceSecs && b.buildFree && paceElapsed(b) < b.paceSecs) {
              // (N122: built, it is not whole till its kind's time is up - the last touches)
            } else if ((world.tick || 0) < (job.gateLookAt || 0)) {
              // (a doorway the crews could not clear: looked at again once a second)
            } else if (!PW.BACK_GRID && !gatesPass(b)) {
              // (under the three layers the doorway rule does not hold the site: a doorway's blocking terrain is the MIDDLE's and
              // clearGates may not take it, the lift is the way in and street units pass the walls - so a doorway that lay into a
              // rise kept a WHOLE building a site for ever, its job open: the size ladder's wider level-3 tower in the lab,
              // pw-grow-stand, 12-22. Off the flag the gates are cleared and judged as ever)
              // (the user's, 2026-11-30: a rebuilt building COUNTS rebuilt only once its own
              // units pass its gates - a doorway the heap, a bank or the works left walled is
              // the crews' to clear before the site closes. clearGates takes the unowned
              // blockage out of each doorway; what it cannot take - another's cells, the
              // bundle - keeps the job open and the building a site.)
              if (!clearGates(b)) job.gateLookAt = (world.tick || 0) + 60;
            } else {
              if (b.mound && homeOf(b) <= b.ground + Li(3)) b.mound = null;
              // (STAGE 3's close re-baselines the structure's as-built: while the wider body went up, the old frame stood
              // beside the new and the judge learnt their support TOGETHER (mostSupport); the old columns taken out here
              // then read as a storey with half its supports lost, and the tower pancaked in peace 30 s after its
              // level-up - s7's #4 on pw-growth-churn, 12-19. Judged afresh, as it stands now, from here on)
              if (b.accrete) {
                clearAccreted(b, job); b.siteWanted = true; b.asBuilt = null; b.mostSupport = null; b.grownAnchored = undefined; b.grownFrame = undefined; b.struckAt = undefined;
                // (the fence is down with the old tap: the cells it held back are looked over once more)
                if (fenced > 0) { job.passProgress = 0; job.scanCol = 0; job.printAt = 0; job.queue = []; job.seen = new Set(); job.dead = 0; job.rot = 0; continue; }
              }
              // (whole, but its forecourt under a heap - the street-grid rubble no one else clears: the job stays open for it)
              if (PW.CLEAR_FORECOURT !== false && G(b) !== world && forecourtHeap(b, 1) > 0) { clearForecourt(b, job, 6); continue; }
              bedFooting(b);
              const stock = stockOf(b);
              if (stock && job.heapCredit) { stock.hm += job.heapCredit * HM_PER_DEBRIS; stats.hmFromDebris += job.heapCredit * HM_PER_DEBRIS; }
              jobs.delete(id); b.growing = false; b.waiting = null;
              // N73: the first build is over - the site opens, and later wounds pay their way.
              if (b.buildFree) b.buildFree = false;
              if (b.underConstruction) b.underConstruction = false;
            }
          }
          continue;
        }
        // (a PLATE has no cores of its own: it is mended by the crews of the buildings standing on it -
        // engineered ground under a building that still stands is that building's to keep. Round 3 on
        // 71316f5, s7: plate #96's deck blown out from under standing military #95, a 25-wide hole 40
        // rows deep that no man could cross onto, 95 of the right army jammed at it. With no building
        // standing on it, a ruined plate is taken up whole instead - pw-plates' clearRuin)
        const alive = b.plate ? plateCrew(b) : coresAlive(b);
        if (!alive) continue;
        // (THE PLATE GROWS first: a building seated on a plate still growing waits with its gift - its core,
        // its bed - and its body rises only once the plate is done; pw-plates growStep tells it then)
        // (a PACED building held so counts the time: once let go it catches up within its kind's time - paceOf, below;
        // pw-game-upgrade under the flag, whole in 44-51 s against 11, 12-19)
        if (!b.plate && b.onPlate) {
          const host = world.buildings[b.onPlate - 1];
          if (host && host.plateGrow && !host.plateGrow.done) {
            heldFor(b, dt);
            continue;
          }
        }
        b.growing = true;
        // (the user's 2026-12-08 rule: a NEUTRAL building's crews clear, mend, rebuild and raise
        // at the neutral pace - PW.NEUTRAL_PACE, set with the growth clock's)
        const rdt = (b.faction ?? b.side) === 'neutral' ? dt * (PW.NEUTRAL_PACE ?? 0.5) : dt;
        // The recyclers clear the site as fast as the translators build: wreckage lying against
        // the building's own cells melts away (during a resurrection that includes what the
        // remnant stands on - demolition comes before reconstruction).
        // A resurrected site keeps clearing at the translators' own pace after the ruin is over
        // (b.coresHome): the fine work cannot close walls into heaps of its old wreck. An
        // ordinary wounded building still only sips from the debris touching it.
        const rate = risen || b.coresHome ? alive * CELLS_PER_HM / RATE : (job.pool < 2 ? 5 / (SCALE_K * SCALE_K) : 0);
        if (rate > 0) {
          job.recycleBudget = (job.recycleBudget || 0) + rdt * rate;
          if (job.recycleBudget >= 1) { const take = Math.floor(job.recycleBudget); recycle(b, job, take); clearForecourt(b, job, take); job.recycleBudget %= 1; }
        }
        // N122: a match's seed building on its first build grows at the pace that makes it whole in
        // its kind's time (b.paceSecs, set by the growth), whatever its cores
        // (a little ahead of its time, then held whole-but-for-the-touches until the time is up)
        const pace = b.paceSecs && b.buildFree ? paceOf(b) * 1.15 : 0;
        // N139 (the user's, 2026-11-25): no building takes more than BUILD_MAX seconds to build - a
        // site's crews lay at least its blueprint's cells in that time, whatever its cores
        const floor = b.underConstruction && !PW.NO_FAST_BUILD ? cellsOf(b) / BUILD_MAX * 1.1 : 0;
        // (THE PLATE GROWS at the pace of the paced building seated on it: a seed's first plate, or a level-up's, finishes
        // with the body it carries instead of at the crews' own rate - pw-game-upgrade under the flag, 12-19)
        const pacedOn = b.plate && b.plateGrow && !b.plateGrow.done ? (world.buildings || []).find((o) => o && o.onPlate === b.id && o.paceSecs && o.buildFree && !o.ruined && !o.dismantled && !o.takenUp) : null;
        const platePace = pacedOn ? cellsOf(b) / (pacedOn.paceSecs * 0.35) : 0;
        if (pace || platePace || floor > alive * CELLS_PER_HM / RATE) {
          const r = Math.max(pace, platePace, floor);
          job.budget = Math.min(r * rdt * 2 + 2, (job.budget || 0) + rdt * r);
        } else job.budget = Math.min(alive * CELLS_PER_HM * 2, (job.budget || 0) + rdt * alive * CELLS_PER_HM / RATE);
        const before = stats.restored + stats.backRestored + stats.recycled + (stats.dug || 0);
        // N100: the stuff from the heap running low - the next rows from under the bed, and the
        // building comes down onto what is left (a few times a second at most); home, what is left
        // of the mound beside it goes into the work
        if ((job.heapCredit || 0) < SINK_LOW && (world.tick || 0) >= (job.sinkAt || 0)) {
          job.sinkAt = (world.tick || 0) + SINK_EVERY;
          if (!trySink(b, job) && b.mound && homeOf(b) <= b.ground + Li(3)) clearMound(b, job);
        }
        while (job.budget >= 1) {
          if (!restore(b, job)) break;
          job.budget -= 1;
        }
        // Starved and still for half a minute - no cell placed, cleared or recycled, no HM in
        // the pool or the stock - the crews stand down and the job's memory is let go.
        const worked = stats.restored + stats.backRestored + stats.recycled + (stats.dug || 0) - before;
        if (worked > 0) vent(b, job, worked);   // N98: the work's dust and gas out through the roof
        if (worked !== 0) job.idle = 0;
        else if ((job.idle = (job.idle || 0) + 1) > 1800 && job.pool < 1 / CELLS_PER_HM
          && !(stockOf(b) && (stockOf(b)[resOf(b)] || 0) >= 1)) {
          job.queue = []; job.seen = new Set(); job.dead = 0; job.rot = 0; job.sinceReady = 0;
          job.scanCol = b.canvas.width; job.parked = true; job.idle = 0;
          b.growing = false;
        }
      }
    }
    return { step, notify, refit, stats, jobs };
  }

  PW.createRepair = createRepair;
})();
