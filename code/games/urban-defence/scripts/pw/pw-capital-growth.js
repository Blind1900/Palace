'use strict';
// N44: capital growth. A dropped seed grows a settlement over lab time: a capital raises rings of
// population towers (newest ring loosest, the centre tightening as the city levels - N43 - and the
// skyline falling off from tall centre to low edge - N45); a farm spreads crop fields across the
// flatland, with lesser plank bridges over small water and never through mountains (N46); a
// military seed digs in where it stands. Cities stay cut off from water bodies and mountains until
// they reach a high enough level (N44), then capitals bridge the water and climb the flanks.
// The buildings are the real kit canvases seated by PW.foundations.place, so they look exactly as
// they do in the game. This module is the growth system's first slice: the lab drives it by hand,
// the game will drive it from seeds.
(function () {
  const PW = window.PW;
  const { M, FLAG } = PW;
  const Q = { quiet: true };
  // (the rescale, PW.SCALE: a length in today's cells at this scale - L(n) as a distance, Li(n) in
  // whole cells (never under 1) for a stride, an offset or a count of rows; both are n at the default)
  const SCALE_K = (PW.SCALE && PW.SCALE.k) || 1;
  const L = (n) => n / SCALE_K;
  const Li = (n) => (SCALE_K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / SCALE_K)));

  const GROW_EVERY = 3.2;        // growth-seconds between a city's actions
  const MAX_LEVEL = 7;
  const UNLOCK = 5;              // N44: capitals cross water / climb mountains from this level
  const TUNNEL_LEVEL = 3;        // the user's: a seed's city bores its road through a mountain from this level
  const TUNNEL_MAX = 560;        // N3: longest drive the crews bore through a mountain
  const TUNNEL_CLEAR = 38;       // ...headroom over its floor: the tallest hull and its margin
  const FARM_BRIDGE_LEVEL = 3;   // N46: farms bridge small water from this level...
  const FARM_BRIDGE_MAX = L(72);    // ...and only this narrow (a lesser bridge)
  const CAPITAL_BRIDGE_MAX = L(1400);
  const TIGHTEN = L(3), GAP_MIN = L(7);    // N43: gaps tighten toward the centre as the city levels
  const SPREAD_RING = L(12);            // N94: each ring out stands this much further from the last
  const GAP0 = L(12), GAP_RING = L(9);     // (fallback only: lots carry their own gap now - N51)
  const APPEND_EVERY = 110;      // growth-seconds before a side's edge creeps out another ring
  // The user's rule (2026-12-08): NEUTRALS build and repair more slowly than the two sides -
  // their growth clock (rings, level-ups, infill, joints, ageing, bridge-laying) and their
  // repair crews (pw-repair) run at this fraction of a side's pace. Crops ripen as ever.
  PW.NEUTRAL_PACE = PW.NEUTRAL_PACE ?? 0.5;
  const paceOf = (city) => (city && city.faction === 'neutral' ? PW.NEUTRAL_PACE : 1);
  const INFILL_EVERY = 160;      // growth-seconds between looks for a gap worth filling in (N51)
  const AGE_PER_LEVEL = 140;     // N48: a building levels up as it stands - one level per this much age
  // N54: growth shapes the ground. A spreading town or farm regrades the span ahead into one
  // straight slope - built along the original shape - but only while the work is modest.
  const GRADE = { maxSlope: 0.5, maxMove: L(26) };         // a town's earthworks (streets take a 1-in-2)
  const FARM_GRADE = { maxSlope: 0.4, maxMove: L(20) };    // a farm's lighter ones
  const CLAIM = L(46);              // land a city claims beyond its built edge (where merges happen)
  const RIPEN = 1 / 260;         // crop growth per growth-second: a field ripens in ~4 lab minutes

  function createCapitalGrowth(world, opts = {}) {
    const T = PW.buildingTypes;
    const ST = PW.settlementTools;
    const cities = [];
    const flashes = [];
    const dbg = [];
    const rand = PW.createRandom((opts.seed || 1) + 4242);
    let seedN = (opts.seed || 1) * 31 + 7;
    // N4 (first slice): a faction city's growth is paid for and paced by what the bundle
    // actually delivers to its side's stock - HM pays for the works, and the levels only
    // rise at full pace while the city is watered and fed. The lab's sandbox cities carry
    // no faction and grow free, as a design lab should.
    const COST_HM = { lot: 24, level: 50, mil: 40 };
    const RESERVE_HM = 60;       // the war chest the growth never spends into
    // ECONOMY stage 2 (the user's 12-19 approval, the plan's §2.2; behind PW.ENERGY_PRICES on by default): what a POPULATION,
    // MILITARY or FARM city's growth cost in HM it costs in ENERGY now - the same numbers, 1 ENERGY for 1 HM of the old price
    // (the first cut, PMS tunes); the processing PLANT, the thing that makes ENERGY, and everything else stay on HM. The ENERGY
    // reserve is small: a side's float is its opening, not a war chest.
    const RESERVE_ENERGY = 20;
    const energyPrices = () => PW.ENERGY !== false && PW.ENERGY_PRICES !== false;
    // (a purse with no ENERGY field is a world with no energy economy - the lab's, a worldgen town's outside a match: HM as before;
    // pw-growth-churn's towns stood still with no float to spend)
    const resOf = (city) => { const p = purseOf(city); return energyPrices() && p && p.energy !== undefined && city && (city.kind === 'capital' || city.kind === 'military' || city.kind === 'farm') ? 'energy' : 'hm'; };
    const reserveOf = (res) => (res === 'energy' ? RESERVE_ENERGY : RESERVE_HM);
    const shortNote = (city) => (resOf(city) === 'energy' ? 'short of energy' : 'the war chest is short');
    let manual = false;          // N116: in a match the levels are bought by hand (see upgrade)
    let factionFacing = false;   // N115: in a match a side's military faces the enemy's end (canvasFor)
    // N122 (the user's): in a match a seed's one building - its main - takes this long to grow
    // fully, at each level (and its next level can't be bought until it has): the crews' pace is
    // set by it (pw-repair), not by its cores
    // (N139, the user's, 2026-11-25: no building takes more than 11 seconds to build - the seed
    // buildings' N122 minutes with them; the upgrade stays on offer while one grows)
    const GROW_SECS = PW.SLOW_SEEDS ? { capital: 180, military: 120, farm: 90, plant: 120, mine: 120 } : { capital: 11, military: 11, farm: 11, plant: 11, mine: 11 };
    // (a neutral town in a match has no side to pay its way - N130: it grows on the match's own
    // clock, free; outside a match the world's own stock keeps it, as ever)
    const purseOf = (city) => (city && city.faction && !(city.faction === 'neutral' && city.neutralGrows) && world.stock && world.stock[city.faction]) || null;
    // (can it pay - without paying: the growth engine judges a level's fit only for a town that could
    // buy it, a canvas being dear to build)
    function canPay(city, kind) {
      const purse = purseOf(city), res = resOf(city);
      return !purse || (purse[res] || 0) >= (COST_HM[kind] || 0) + reserveOf(res);
    }
    function pay(city, kind) {
      const purse = purseOf(city);
      if (!purse) return true;
      const res = resOf(city), cost = COST_HM[kind] || 0;
      if ((purse[res] || 0) < cost + reserveOf(res)) return false;
      purse[res] -= cost;
      return true;
    }
    // (a paid lot that then takes no seat - placeLot refused it - gives its price back: each try cost the lot's HM
    // for nothing, and a town whose lots wait on a root, PW.PLATE_GROW, paid 48 HM a look - pw-game-test's free first seed)
    function refund(city, kind) { const purse = purseOf(city); if (purse) { const res = resOf(city); purse[res] = (purse[res] || 0) + (COST_HM[kind] || 0); } }
    const supplied = (city) => { const p = purseOf(city); return !p || ((p.water || 0) >= 20 && (p.sm || 0) >= 20); };

    // ---- N4: the people. Standing towers house population; the people drink and eat from
    // the side's stores on their own clock (farms send SM down the line, pumps send water -
    // the drain is what makes the thresholds LIVE); the fed and watered field the whole
    // workforce, a starved side a skeleton crew. Workers drive the feed: how fast the
    // towers come of age. A world without purses (the lab) runs free, as ever.
    const POP_PER_LEVEL = 6;       // souls a tower houses per level
    const DRINK = 0.004;           // water a soul draws from the stores, per second
    const EAT = 0.0028;            // and soft materials
    const ECON_EVERY = 2;          // seconds between census and consumption passes
    let econClock = 0;
    function economy(dt) {
      econClock += dt;
      if (econClock < ECON_EVERY || !world.stock) return;
      const dtE = econClock;
      econClock = 0;
      const census = {};
      for (const city of cities) {
        if (!city.faction) continue;
        let pop = 0;
        for (const lot of [...city.rings.left, ...city.rings.right, city.main]) {
          if (!lot || !lot.placed || lot.type !== 'population' || lot.mil) continue;
          const b = world.buildings[lot.owner - 1];
          if (!b || !b.canvas || b.underConstruction || b.ruined) continue;
          pop += Math.max(1, lot.level || 1) * POP_PER_LEVEL;
        }
        census[city.faction] = (census[city.faction] || 0) + pop;
      }
      syncPlants();
      syncFarms();
      syncHomes();
      syncMines();
      syncIntakes();
      if ((world.tick || 0) % 300 === 150) paintCarryRows();
      for (const faction of Object.keys(census)) {
        const purse = world.stock[faction] || (world.stock[faction] = { sm: 0, hm: 0, water: 0 });
        purse.pop = census[faction];
        // (the HOME SLOTS - today's 6 a level - kept beside the living for the ARMY CAP: the plan's first cut keeps the army on the
        // slots, and the civilians come in only as the farms deliver - early in a match the cap sat at its floor of 8, PS's chain gate 12-20)
        purse.slots = census[faction];
        // (stage 4: the people are PS's civilians once they walk - POP the ones alive, WORKERS the ones at work)
        // (PS's count(world, side, {}) is the object form; WORKERS = the EMPLOYED - civilians with a post - not the ones inside it this
        // moment (the shift cycle keeps 40% of them walking or home, which would pin the feed near its floor: PS's 12-20 review)
        if (civiliansOn() && PW.civilians && PW.civilians.count) {
          const c = PW.civilians.count(world, faction, {}) || {};
          if (Number.isFinite(c.total)) purse.pop = c.total; else if (Number.isFinite(c.alive)) purse.pop = c.alive;
          purse.civiliansEmployed = Number.isFinite(c.employed) ? c.employed : undefined;
        }
        purse.water = Math.max(0, (purse.water || 0) - purse.pop * DRINK * dtE);
        purse.sm = Math.max(0, (purse.sm || 0) - purse.pop * EAT * dtE);
        const fed = (purse.water || 0) >= 20 && (purse.sm || 0) >= 20;
        purse.workers = Math.round((purse.civiliansEmployed !== undefined ? purse.civiliansEmployed : purse.pop) * (fed ? 1 : 0.25));
      }
    }

    // ---- Reading the land --------------------------------------------------------------------
    const surf = (x) => (world.surface0 || world.groundTop)[Math.max(0, Math.min(world.width - 1, x))];
    const wetAt = (x) => (PW.get(world, x, world.groundTop[x]) & 63) === M.WATER;
    // Water bodies and mountain flanks, judged once on the natural ground: the barriers growth
    // stops at (N44). Steepness is judged over 16 columns, like ploughable land (about 1 in 1.8).
    const HILL_RISE = L(176);   // N144: a road tunnel's bore (96) and 80 rows of rock over it
    function computeBarriers() {
      const out = [], W = world.width;
      for (let x = Li(8); x < W - Li(8); x += 1) {
        if (!wetAt(x)) continue;
        let x1 = x; while (x1 < W - Li(8) && wetAt(x1 + 1)) x1 += 1;
        if (x1 - x >= Li(8)) out.push({ kind: 'water', x0: x - Li(2), x1: x1 + Li(2) });
        x = x1;
      }
      let run0 = -1;
      for (let x = Li(24); x < W - Li(8); x += 1) {
        const steep = Math.abs(surf(x) - surf(x - Li(16))) > Li(9);
        if (steep && run0 < 0) run0 = x - Li(16);
        if (!steep && run0 >= 0) { if (x - run0 >= Li(24)) out.push({ kind: 'mountain', x0: run0, x1: x }); run0 = -1; }
      }
      if (run0 >= 0) out.push({ kind: 'mountain', x0: run0, x1: W - Li(9) });
      // A water body's shore can read steep: steep ground overlapping water belongs to the water,
      // so a bridged pond does not leave a phantom mountain behind.
      const waters = out.filter((b) => b.kind === 'water');
      const land = [];
      for (const m of out) {
        if (m.kind !== 'mountain') { land.push(m); continue; }
        let pieces = [[m.x0, m.x1]];
        for (const w of waters) {
          const cut = [w.x0 - Li(18), w.x1 + Li(18)];
          pieces = pieces.flatMap(([a, b]) => {
            if (cut[1] < a || cut[0] > b) return [[a, b]];
            const kept = [];
            if (cut[0] - 1 > a) kept.push([a, cut[0] - 1]);
            if (cut[1] + 1 < b) kept.push([cut[1] + 1, b]);
            return kept;
          });
        }
        for (const [a, b] of pieces) if (b - a >= Li(24)) land.push({ kind: 'mountain', x0: a, x1: b });
      }
      land.sort((a, b) => a.x0 - b.x0);
      // N144 (the user's screenshot): a steep flank only a hill's height is no mountain - the town
      // grows on over it, grading it, rather than stopping at its foot to bore a road through it
      // (a hill bored was all cut and void, a base sitting over the hole). A mountain's flank rises
      // more than a road tunnel's bore and its rock cover.
      // (judged by its whole massif - the flanks within RANGE_GAP of each other are one mountain, a
      // shoulder or a shelf of a great mountain is no hill: its top over its lower foot)
      if (PW.NO_HILL_PASS) return land;
      const pieces = land.filter((b) => b.kind === 'mountain'), keep = new Set();
      for (const b of pieces) {
        let x0 = b.x0, x1 = b.x1, grew = true;
        while (grew) {
          grew = false;
          for (const q of pieces) if (q.x1 >= x0 - Li(260) && q.x0 <= x1 + Li(260) && (q.x0 < x0 || q.x1 > x1)) { x0 = Math.min(x0, q.x0); x1 = Math.max(x1, q.x1); grew = true; }
        }
        let top = Infinity;
        for (let x = x0; x <= x1; x += Li(2)) top = Math.min(top, surf(x));
        const foot = Math.max(surf(Math.max(0, x0 - Li(20))), surf(Math.min(world.width - 1, x1 + Li(20))));
        if (foot - top >= HILL_RISE) keep.add(b);
      }
      return land.filter((b) => b.kind !== 'mountain' || keep.has(b));
    }
    const barriers = computeBarriers();
    // N104: the whole massif a mountain barrier belongs to - its flanks, the shelves and saddles
    // between them (pieces within RANGE_GAP of each other are one mountain to a road through it)
    const RANGE_GAP = L(260);
    function mountainRange(b) {
      const ms = barriers.filter((q) => q.kind === 'mountain');
      let x0 = b.x0, x1 = b.x1, grew = true;
      while (grew) {
        grew = false;
        for (const q of ms) {
          if (q.x1 >= x0 - RANGE_GAP && q.x0 <= x1 + RANGE_GAP && (q.x0 < x0 || q.x1 > x1)) { x0 = Math.min(x0, q.x0); x1 = Math.max(x1, q.x1); grew = true; }
        }
      }
      return [x0, x1];
    }
    // (a road tunnel's WAY - its span, portal to portal, and a lot's breadth past each portal: no seed
    // takes root on it. s3's growpast town #128 on plate #129 at 7167-7248 was seeded on road #2's floor
    // near its portal (7087..7972), its works an 18-row step across the only hull way west to the left's
    // capital - 18 siege tanks held at 7313 all match, PS's trace 12-17)
    const ROAD_KEEP = L(120);
    // (the WAY, not the mountain over it: past each portal, and inside the span only where the land stands
    // within the road's clearance of its floor - the open cut and thin cover. A summit over a deep bore is
    // anyone's: refusing the whole span refused every mountain base on a range with a road through its
    // foot - pw-mil-exits' perch hunt found 'a road tunnel runs here' at every spot, 12-17)
    const ROAD_CLEAR = (PW.roadTunnels && PW.roadTunnels.CLEAR) || 96;
    function onRoadWay(x) {
      for (const t of world.roadTunnels || []) {
        if (x < t.a - ROAD_KEEP || x > t.b + ROAD_KEEP) continue;
        if (x < t.a || x > t.b || !t.floorAt) return t;
        const xi = Math.max(0, Math.min(world.width - 1, Math.round(x)));
        if (world.groundTop[xi] >= t.floorAt(xi) - ROAD_CLEAR - L(40)) return t;
      }
      return null;
    }
    // (the user's 12-17 order 4i: only the CENTRE massif carries highway tunnels - a city's road through any
    // other range is a plain land-level cut)
    const centreRange = (m0, m1) => ((world.layout && world.layout.mountains) || []).some((mm) => mm.centre && m0 <= mm.x + (mm.half || 0) && m1 >= mm.x - (mm.half || 0));
    // OVER THE TOP, kept as the land lies (the user's 12-18, Checklist turn 275: 'buildings on top of
    // mountains create inaccessible terrain for units to pass by - make sure when buildings generate over
    // sloped terrain it keeps the original land shape'). A side range (m.over, turn 270) is the armies'
    // only way over it, and every building there - a summit capital's plate, a base's benches, a town's
    // edge up its flank - stood across that way: s7/s3 at minute 20, five of six ranges stopped a man and
    // a tank at a plate's end or a base's yard. So no lot seats on a side range's SLOPE - its land more
    // than SLOPE_RISE over the foot on that side (as generated: surface0) - and the range keeps its shape.
    // The feet and the flats round them build as ever. PW.SIDE_TUNNELS: the old ways.
    const SLOPE_RISE = Li(16);
    const sideTop = new WeakMap();
    function onSideSlope(xa, xb) {
      if (PW.SIDE_TUNNELS) return null;
      const L = world.layout;
      if (!L || !L.mountains) return null;
      const s0 = world.surface0 || world.groundTop, W = world.width;
      for (const m of L.mountains) {
        if (!m.over) continue;
        const m0 = Math.max(0, Math.round(m.x - m.half)), m1 = Math.min(W - 1, Math.round(m.x + m.half));
        if (xb < m0 || xa > m1) continue;
        let top = sideTop.get(m);
        if (top === undefined) { top = m0; for (let x = m0; x <= m1; x += 1) if (s0[x] < s0[top]) top = x; sideTop.set(m, top); }
        for (let x = Math.max(xa, m0); x <= Math.min(xb, m1); x += 2) if (s0[x] < (x <= top ? s0[m0] : s0[m1]) - SLOPE_RISE) return m;
      }
      return null;
    }
    function barrierIn(xa, xb) {
      const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb);
      let hit = null;
      for (const b of barriers) if (b.x1 >= x0 && b.x0 <= x1 && (!hit || (b.kind === 'water' && hit.kind !== 'water'))) hit = b;
      return hit;
    }

    // ---- Owners and records ------------------------------------------------------------------
    // Each building owns a slot in world.buildings (structure, cores and blasts find it there).
    // An emptied slot (a dismantled lot) must still look like a building to every engine sweep:
    // pw-structure's collapse walks ALL records reading body/works (a body-less placeholder
    // crashed the frame when the user blasted near a dismantled lot), and analyse/repair read
    // the canvas. The empty record lives far off-world with a one-cell canvas.
    const EMPTY_CANVAS = { width: 1, height: 1, ground: 0, body: { left: 0, right: 0, top: 0, bottom: 0 },
      mat: new Uint16Array(1), back: new Uint32Array(1), deco: new Uint32Array(1), paint: new Uint32Array(1), role: new Uint8Array(1),
      floors: [], stairs: [], doors: [], slots: [], panels: [], cores: [], devices: [], windows: [], storage: [], lamps: [] };
    // (at the world's origin with one cell, NOT off-world: N42O's structure sweep clamps a
    // record's scan box to the world and an off-world box went negative - a crashing array)
    const emptyRecord = (id) => ({ id, canvas: EMPTY_CANVAS, ox: 0, oy: 0, ground: 0,
      cores: [], floors: [], stairs: [], doors: [], slots: [], panels: [], devices: [], windows: [], storage: [],
      health: 0, body: { left: 0, right: 0, top: 0, bottom: 0 }, works: [0, 0] });
    function allotOwner() { const id = world.buildings.length + 1; world.buildings.push(emptyRecord(id)); return id; }
    // (a lot ERASED leaves its id behind as an empty record - and an empty record has a body at the origin, so a reader asking only
    // "a body, not ruined" took it for a standing building: pw-civilians kept six civilians homed in an erased home on seed 7 and
    // never rehomed them. An erased lot's record says the building is gone: dismantled, as every module already skips)
    const erasedRecord = (id) => Object.assign(emptyRecord(id), { dismantled: true, erased: true });

    function clearSimAround(x0, y0, x1, y1) {
      if (!PW.clearSimRect || !world.chunksX) return;
      const CS = world.width / world.chunksX;
      const c0x = Math.max(0, Math.floor(x0 / CS)), c1x = Math.min(world.chunksX - 1, Math.floor(x1 / CS));
      const c0y = Math.max(0, Math.floor(y0 / CS)), c1y = Math.min(Math.ceil(world.height / CS) - 1, Math.floor(y1 / CS));
      for (let cy = c0y; cy <= c1y; cy += 1) for (let cx = c0x; cx <= c1x; cx += 1) PW.clearSimRect(world, cy * world.chunksX + cx);
      if (world.activeList) {
        let keep = 0;
        for (let i = 0; i < world.activeList.length; i += 1) {
          const v = world.activeList[i];
          const x = v % world.width, y = (v / world.width) | 0;
          if (x >= x0 && x <= x1 && y >= y0 && y <= y1) { if (world.simActive) world.simActive[v] = 0; continue; }
          world.activeList[keep] = v; keep += 1;
        }
        world.activeList.length = keep;
      }
    }

    // ---- Stamping, erasing, moving -----------------------------------------------------------
    // N45: the growth system's own skyline curve - a far wider spread of storeys than the town
    // generator uses, so the centre towers over the low-rise edge. The capital keeps the kit's
    // default: the widest building, not the tallest (N33).
    const skylineStoreys = (level) => Math.max(4, Math.round(1.6 + level * 2.5));
    // (the A/B switch: flags=ONE_PIECE_BASES:1 keeps the one-piece base, tower and hangar together)
    const SPLIT_BASES = () => !PW.OLD_BASES && !PW.ONE_PIECE_BASES;
    function canvasFor(city, lot) {
      const level = lot.type === 'military' ? (lot.variant === 'tower' || lot.variant === 'mast' ? Math.max(1, Math.min(6, lot.level)) : Math.max(2, Math.min(5, 1 + lot.level))) :
        lot.type === 'farm' ? Math.max(1, Math.min(7, lot.level)) : Math.max(1, Math.min(7, lot.level));   // N69: farms reach as high as the rest
      // (N115, the user's: in a match a side's military buildings face the enemy's end - the left
      // side's right, the right side's left - wherever they stand in their city)
      const toFoe = factionFacing && (lot.type === 'military' || lot.type === 'core') && (city.faction === 'left' || city.faction === 'right');
      const facing = toFoe ? (city.faction === 'left' ? 1 : -1) : lot.side === 'left' ? 1 : -1;
      const opts = { style: city.style, level, variant: lot.variant, seed: lot.seedN, facing };
      if (lot.type === 'population' && lot.ring >= 0) opts.storeys = skylineStoreys(level);
      // (THE GROWTH ENGINE, the user's 12-14: buildings still grow wider, but less than before - half
      // of each level's widening - and their plates are extended for it: see widenTarget)
      if (PW.GROWTH && (lot.type === 'population' || lot.type === 'farm')) opts.widen = GROW_WIDEN;
      // N33: the capital's seat houses the MAIN core - the heart of the side's core tree.
      if (city.kind === 'capital' && lot.ring === -1 && lot.type === 'population') opts.mainCore = true;
      if (lot.type === 'military') {
        opts.vertical = true;   // N57: taller bases, narrower hangars
        if (city.setting && city.setting !== 'urban') opts.setting = city.setting;   // N59: dressed for its ground
        // (the user's, 2026-12-02: a military seed's main is its HANGAR - the hall, the pad and the
        // wing, the building that deploys - and its tower stands apart on a lot of its own: layMast)
        if (city.kind === 'military' && lot.ring === -1 && SPLIT_BASES()) opts.part = 'hangar';
      }

      // (the rescale: drawn at today's detail, the garage added, then reduced - PW.scaleCanvas)
      let cv = (T[lot.type].raw || T[lot.type])(opts);
      // N55/N63: a militarised tower is rebuilt bulkier - armour skin, steel floors, gunmetal,
      // and the grey annex merged on its outward flank (the user's sketch).
      // N155 (the user's): now a garage beside it, the building itself left as it was.
      if (lot.mil && lot.type === 'population' && (PW.militaryGarage || PW.militarise)) {
        const make = !PW.OLD_BASES && PW.militaryGarage ? PW.militaryGarage : PW.militarise;
        cv = make(cv, city.style, lot.milBoth ? 0 : (lot.side === 'left' ? -1 : 1));
      }
      return PW.scaleCanvas ? PW.scaleCanvas(cv) : cv;
    }
    const bodyWidth = (canvas) => canvas.body.right - canvas.body.left + 1;
    const GROW_WIDEN = 0.5;

    const apronSig = (p) => {
      let sig = 0;
      for (let x = Math.max(Li(2), p.worksL - Li(18)); x <= p.worksL - Li(2); x += 1) sig += world.groundTop[x];
      for (let x = p.worksR + Li(2); x <= Math.min(world.width - Li(3), p.worksR + Li(18)); x += 1) sig += world.groundTop[x];
      return sig;
    };
    // N75: when two same-side cities meet, their pipelines become one - the engine's own
    // merge event is the authoritative touch (the lines trail the cities' edges by their
    // approach spans, so distance alone never closes a welded seam's twin bundles).
    function linkLines(city, other) {
      if (!city || !other || !city.faction || other.faction !== city.faction) return;
      if (world.pipes && world.pipes.unite) world.pipes.unite(city.faction, Math.min(city.x, other.x), Math.max(city.x, other.x));
    }
    // N73: a lot whose building is still rising from its core (its first build job working).
    const stillBuilding = (lot) => {
      const r = lot && lot.owner ? world.buildings[lot.owner - 1] : null;
      return !!(r && r.underConstruction);
    };
    // (a building still up on the heap it came down in, its crews taking it home (N100): a re-seat
    // would set it afresh on the heap and the come-down be forgotten - at k=2 on seed 7 an inner
    // tower's age-up re-seated the chain outward and left one 32 rows over its old ground for good)
    const heaped = (lot) => {
      const r = lot && lot.owner ? world.buildings[lot.owner - 1] : null;
      // (and home, until its crews have taken away the mound beside it: re-seated before, it was set
      // down again on the mound)
      return !!(r && ((r.homeGround !== undefined && r.ground < r.homeGround) || r.mound
        // (THE FLIP, 12-12: a RUINED lot whose crews are resurrecting it - its balls home or still
        // out, its repair job alive - is mid-way down the same road; an age-up re-seat here cleared
        // the lot from under the working crews, and the user's repair-through-the-cores was forgotten)
        // (and NOT only while it reads ruined: the resurrection clears that flag once the balls are
        // home and the health climbs, while its crews work on - s7's tower #6 was re-seated by an
        // age-up at t6362 with its job alive, the job died with the erase and its 240-cell heap lay
        // there for good, 12-13. A live repair job holds the lot.)
        || (world.repair && world.repair.jobs && world.repair.jobs.has(r.id) && (r.ruined || (r.health !== undefined && r.health < 1)))
        // (nor while a RESURRECTED lot's crews are still finishing - whole again, its job still taking the
        // heap down and bedding its footing (pw-repair's job end): s7's tower #6 at health 1 was aged up
        // at t16573 with its job alive, the erase took its own deck and vault steel and the new stamp's
        // footing hung over the hole - two air seams, pw-heap-rebuild 12-15. A parked job holds nothing.)
        || (r.coresHome && world.repair && world.repair.jobs && (() => { const j = world.repair.jobs.get(r.id); return !!j && !j.parked; })())));
    };
    // N132 (the user's): no building stands raised over the ground beside it - a lot set on falling
    // ground (a slope, the dip a road tunnel's approach or the supply line's trench left by a portal)
    // gets made ground banked up against it on each side, from its floor's level falling away at the
    // land's own grade until it meets the ground: it sits on the land, its floor met level, no flat
    // plinth stood up over a drop (the user's N127 rule too). The bank stops short of a neighbour's
    // works (their apron watch would read it as earthmoving), a road, water and the supply line.
    const APRON = Li(160), APRON_GRADE = 0.45;
    function apronFill(city, lot, ground) {
      const p = lot.placed;
      let filled = false;
      // (every other building's whole extent - its works and its body, a site's blueprint not yet
      // raised too: made ground over it would stand where its crews are to build)
      const others = [];
      for (const b of world.buildings || []) {
        if (!b || !b.body || b.id === lot.owner || b.dismantled) continue;
        // (a RAISED neighbour anchors only its BODY - its works yard's ground is unowned earth
        // and is exactly what must grade; a site still building keeps its whole works clear,
        // where its crews are to work. The old works-span block made every column between two
        // abutting lots untouchable, and an 80-row floor difference stood as benches nobody was
        // allowed to shape.)
        if (b.underConstruction) { const w = b.works || [b.body.left, b.body.right]; others.push([Math.min(w[0], b.body.left), Math.max(w[1], b.body.right)]); }
        else others.push([b.body.left, b.body.right]);
      }
      const own = world.buildings[lot.owner - 1];
      // (the band starts at the lot's own BODY, so its works yard - the terrace strip between
      // wall and works edge, where the 40-row benches stood - grades with the apron; owned
      // cells inside it anchor themselves)
      const ownL = own && own.body ? own.body.left : Math.min(p.x0, p.worksL), ownR = own && own.body ? own.body.right : Math.max(p.x1, p.worksR);
      // (up to a neighbour's works, banked between the two; the neighbours' apron watch is told the
      // new lie of the ground below, so it reads no earthmoving and nothing re-seats)
      const blocked = (x) => others.some((q) => x >= q[0] - Li(2) && x <= q[1] + Li(2));
      // The dirt-layer fix (the user's 2026-12-07 hold): the old walk abandoned its ramp FULL
      // HEIGHT at every break - a road, water, anyone's cells, the APRON cap - and every re-seat
      // banked a fresh ramp against the stale one. PS's write-trace: the 40-row steps round a
      // military base were 100% growth-written here. Now the whole apron is a computed PROFILE -
      // natural ground combed to the apron grade from the lot's edge and from every ANCHOR, both
      // directions, so a blocked column tapers the bank back instead of cliffing it - written in
      // ONE pass: fill below the line, take back the lot's OWN stale bank above it (the fill
      // ledger decides whose earth it is; never below its recorded pre-bank surface, never under
      // anything standing - anchored columns are not touched at all). One stability look judges
      // the finished shape; an unchanged re-seat writes nothing at all (no sets, no disturb).
      const prior = new Map();
      for (const r of lot.fill || []) prior.set(r[0], r);
      const kept = new Map(prior);
      let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
      for (const dir of [-1, 1]) {
        const edge = dir < 0 ? ownL - 1 : ownR + 1;
        const xs = [], free = [], cur = [];
        for (let k = 0; k < APRON; k += 1) {
          const x = edge + dir * k;
          if (x < Li(4) || x > world.width - Li(5)) break;
          PW.refreshGroundTop(world, x);
          const g = world.groundTop[x];
          let anchor = blocked(x);
          if (!anchor) {
            const surface = PW.get(world, x, g) & 63;
            if (surface === M.ASPHALT || surface === M.ROADBED || (world.roadTunnels || []).some((t) => x >= t.a - 30 && x <= t.b + 30)) anchor = true;
          }
          if (!anchor) {
            const hi = Math.max(2, Math.min(g, Math.round(ground)) - Li(4)), lo = Math.min(world.height - 3, Math.max(g, Math.round(ground)) + Li(4));
            for (let y = hi; y <= lo && !anchor; y += 1) {
              const id = PW.get(world, x, y) & 63;
              // (the user's s7 rule: a LINE's cells do NOT anchor a column - anchoring every
              // riser column pinned the comb to the old ground there, a spike in the profile.
              // Pipes are cased underground everywhere else: the profile grades THROUGH a
              // riser's column and the write fills AROUND the casing.)
              if (id === M.WATER || id === M.ASPHALT || id === M.ROADBED) anchor = true;
            }
          }
          if (!anchor) {
            // A structure anchors only where it STANDS PROUD of its neighbours' ground - a
            // buried footing, a pier in its seat trench, a vault course is covered earth: the
            // comb grades over it and the write fills AROUND the owned cells (PS's q1/q2,
            // 2026-12-08: burying is fine, buried structure stays undiggable, no lane opens).
            // A wall, a fence post, a gate still anchors. (The s7 sawtooth: 1-column pier
            // trenches 15 rows deep, each pier anchoring the open notch it stood in.)
            let ownedTop = Infinity;
            for (let y = Math.max(2, g - Li(16)); y <= Math.min(world.height - 3, g + Li(4)); y += 1) {
              const o = PW.getOwner(world, x, y);
              if (o > 0 && o < 60000) { ownedTop = y; break; }
            }
            const gL = world.groundTop[Math.max(2, x - 1)], gR = world.groundTop[Math.min(world.width - 3, x + 1)];
            if (ownedTop < Math.min(gL, gR) - Li(2)) anchor = true;
          }
          xs.push(x); free.push(!anchor); cur.push(g);
        }
        if (!xs.length) continue;
        const prof = new Float64Array(xs.length);
        for (let k = 0; k < xs.length; k += 1) prof[k] = cur[k];
        for (let pass = 0; pass < 2; pass += 1) {
          let prev = ground;
          for (let k = 0; k < xs.length; k += 1) {
            if (free[k]) prof[k] = Math.max(prev - APRON_GRADE, Math.min(prev + APRON_GRADE, prof[k]));
            prev = prof[k];
          }
          for (let k = xs.length - 2; k >= 0; k -= 1) {
            if (free[k]) prof[k] = Math.max(prof[k + 1] - APRON_GRADE, Math.min(prof[k + 1] + APRON_GRADE, prof[k]));
          }
        }
        for (let k = 0; k < xs.length; k += 1) {
          if (!free[k]) continue;
          const x = xs[k], t = Math.round(prof[k]), g = cur[k];
          if (t < g) {
            for (let y = t; y < g; y += 1) {
              // (around the casing, never over it: a riser's pipe cells and the line's bed
              // boxes keep their own cells; the ground stands against them as it does over
              // every buried main)
              if ((PW.get(world, x, y) & 63) === M.PIPE || PW.getOwner(world, x, y)) continue;
              const d = y - t;
              PW.set(world, x, y, (d < Li(2) ? M.GRASS : d < Li(10) ? M.TOPSOIL : M.SOIL) | ((PW.hash2((x * SCALE_K) >> 3, (y * SCALE_K) >> 3) & 3) << 6), Q);
            }
            const old = prior.get(x);
            kept.set(x, [x, t, Math.max(g, old ? old[2] : g), old ? old[3] : (world.surface0 ? world.surface0[x] : g)]);
            PW.refreshGroundTop(world, x);
            if (world.surface0) world.surface0[x] = world.groundTop[x];
            bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, t - Li(2)); by1 = Math.max(by1, g + Li(2));
            filled = true;
          } else if (t > g) {
            const old = prior.get(x);
            if (!old) continue;   // (not our earth: a natural rise stays as it lies)
            const floor = Math.min(t, old[3] ?? t);
            let cutTo = g;
            for (let y = g; y < floor; y += 1) {
              const id = PW.get(world, x, y) & 63;
              if ((id !== M.GRASS && id !== M.TOPSOIL && id !== M.SOIL) || PW.getOwner(world, x, y) || (PW.getFlags(world, x, y) & FLAG.ROAD)) break;
              PW.set(world, x, y, M.AIR, Q);
              PW.setLayer(world, 'deco', x, y, 0);
              cutTo = y + 1;
            }
            if (cutTo > g) {
              PW.refreshGroundTop(world, x);
              if (world.surface0) world.surface0[x] = world.groundTop[x];
              if (cutTo >= (old[3] ?? cutTo)) kept.delete(x); else kept.set(x, [x, cutTo, old[2], old[3]]);
              bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, g - Li(2)); by1 = Math.max(by1, cutTo + Li(2));
              filled = true;
            }
          }
        }
      }
      // The compound's OWN yards (the user's s7 find, part two): the ground between a record's
      // wings lies INSIDE rec.body, in no apron band at all - the seat's terrace benches and the
      // risers' pedestals stood there untouched by any grading. The same profile runs across the
      // body span: walls and every owned course anchor, the line's cells do not; benches are
      // shaved (the lot's own seat ground, soil only, bounded), hollows filled. PS's q3 numbers:
      // the comb's grade is far under the 72-degree face rule, and the one disturb below covers
      // this box too.
      {
        const xs = [], free = [], cur = [];
        for (let x = Math.max(Li(4), ownL + 1); x < Math.min(world.width - Li(5), ownR); x += 1) {
          PW.refreshGroundTop(world, x);
          const g = world.groundTop[x];
          let anchor = false;
          const surface = PW.get(world, x, g) & 63;
          if (surface === M.ASPHALT || surface === M.ROADBED) anchor = true;
          if (!anchor) for (let y = Math.max(2, g - Li(24)); y <= Math.min(world.height - 3, g + Li(24)) && !anchor; y += 1) {
            if ((PW.get(world, x, y) & 63) === M.WATER) anchor = true;
          }
          if (!anchor) {
            // (same proud-structure rule as the outer band: buried footings are covered earth)
            let ownedTop = Infinity;
            for (let y = Math.max(2, g - Li(16)); y <= Math.min(world.height - 3, g + Li(4)); y += 1) {
              const o = PW.getOwner(world, x, y);
              if (o > 0 && o < 60000) { ownedTop = y; break; }
            }
            const gL = world.groundTop[Math.max(2, x - 1)], gR = world.groundTop[Math.min(world.width - 3, x + 1)];
            if (ownedTop < Math.min(gL, gR) - Li(2)) anchor = true;
          }
          xs.push(x); free.push(!anchor); cur.push(g);
        }
        if (xs.length > 2) {
          const prof = new Float64Array(xs.length);
          for (let k = 0; k < xs.length; k += 1) prof[k] = cur[k];
          for (let pass = 0; pass < 2; pass += 1) {
            for (let k = 1; k < xs.length; k += 1) if (free[k]) prof[k] = Math.max(prof[k - 1] - APRON_GRADE, Math.min(prof[k - 1] + APRON_GRADE, prof[k]));
            for (let k = xs.length - 2; k >= 0; k -= 1) if (free[k]) prof[k] = Math.max(prof[k + 1] - APRON_GRADE, Math.min(prof[k + 1] + APRON_GRADE, prof[k]));
          }
          for (let k = 0; k < xs.length; k += 1) {
            if (!free[k]) continue;
            const x = xs[k], t = Math.round(prof[k]), g = cur[k];
            if (t < g) {
              for (let y = t; y < g; y += 1) {
                if ((PW.get(world, x, y) & 63) === M.PIPE || PW.getOwner(world, x, y)) continue;
                const d = y - t;
                PW.set(world, x, y, (d < Li(2) ? M.GRASS : d < Li(10) ? M.TOPSOIL : M.SOIL) | ((PW.hash2((x * SCALE_K) >> 3, (y * SCALE_K) >> 3) & 3) << 6), Q);
              }
              const old = prior.get(x);
              kept.set(x, [x, t, Math.max(g, old ? old[2] : g), old ? old[3] : (world.surface0 ? world.surface0[x] : g)]);
              PW.refreshGroundTop(world, x);
              if (world.surface0) world.surface0[x] = world.groundTop[x];
              bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, t - Li(2)); by1 = Math.max(by1, g + Li(2));
              filled = true;
            } else if (t > g) {
              const lim2 = Math.min(t, g + Li(40));
              let cutTo = g;
              for (let y = g; y < lim2; y += 1) {
                const id = PW.get(world, x, y) & 63;
                if ((id !== M.GRASS && id !== M.TOPSOIL && id !== M.SOIL) || PW.getOwner(world, x, y) || (PW.getFlags(world, x, y) & FLAG.ROAD)) break;
                PW.set(world, x, y, M.AIR, Q);
                PW.setLayer(world, 'deco', x, y, 0);
                cutTo = y + 1;
              }
              if (cutTo > g) {
                PW.refreshGroundTop(world, x);
                if (world.surface0) world.surface0[x] = world.groundTop[x];
                bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, g - Li(2)); by1 = Math.max(by1, cutTo + Li(2));
                filled = true;
              }
            }
          }
        }
      }
      // RE-SEAT LEFTOVERS (PS's pw-vehicle trace, freeze 4): an owned course of FOUNDATION or
      // CONCRETE outside the body, standing over a void, does not BEAR - to a hull, to
      // stability, to a man (s3's re-seat left concrete over a 3-row hollow at x900: a 13-row
      // pit to the enemy hull, 'no room'). Outside the BODY but inside the WORKS (a ramp, a
      // margin) the course keeps its owner and any plain-air pocket directly beneath it is
      // BEDDED shut; outside the WORKS it is nobody's structure - released to plain buried
      // ground and bedded the same. The one disturb below covers these boxes too.
      {
        const bed = (x, fromY) => {
          let wrote = 0;
          for (let y = fromY; y <= Math.min(world.height - 3, fromY + Li(12) - 1); y += 1) {
            if ((PW.get(world, x, y) & 63) !== M.AIR || PW.getLayer(world, 'back', x, y)) break;
            if (PW.getFlags(world, x, y) & (FLAG.TUNNEL | FLAG.CARVED | FLAG.HOLLOW)) break;
            if (PW.getOwner(world, x, y)) break;
            PW.set(world, x, y, M.SOIL | ((PW.hash2((x * SCALE_K) >> 3, (y * SCALE_K) >> 3) & 3) << 6), Q);
            wrote += 1;
          }
          return wrote;
        };
        const wL = Math.min(p.worksL, p.x0), wR = Math.max(p.worksR, p.x1);
        const sweep = (a, b) => {
          for (let x = Math.max(Li(4), Math.round(a)); x <= Math.min(world.width - Li(5), Math.round(b)); x += 1) {
            const g = world.groundTop[x];
            const inWorks = x >= wL && x <= wR;
            let touched = 0, lowest = -1;
            // (outside the works, the PROUD part of a leftover course - standing above the
            // ground line - is TAKEN UP to air, never released in place: released standing
            // concrete made a kerb the hull could not nose off (PS's freeze-5 trace, s7
            // 'drop'). Only the at-or-below-ground part becomes plain buried ground.)
            for (let y = Math.max(2, g - Li(16)); y <= Math.min(world.height - 3, g + Li(60)); y += 1) {
              if (PW.getOwner(world, x, y) !== lot.owner) continue;
              const id = PW.get(world, x, y) & 63;
              if (id !== M.FOUNDATION && id !== M.CONCRETE && id !== M.SLAB) continue;
              if (!inWorks) {
                if (y < g - Li(2)) {
                  PW.set(world, x, y, M.AIR, Q);
                  PW.setLayer(world, 'paint', x, y, 0);
                  PW.setLayer(world, 'deco', x, y, 0);
                  PW.setOwner(world, x, y, 0);
                } else PW.setOwner(world, x, y, 0);
              }
              touched += 1; lowest = y;
            }
            if (!touched) continue;
            const wrote = bed(x, lowest + 1);
            if (wrote || !inWorks) {
              PW.refreshGroundTop(world, x);
              bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x);
              by0 = Math.min(by0, g - Li(2)); by1 = Math.max(by1, lowest + wrote + Li(2));
              filled = true;
            }
          }
        };
        sweep(ownL - APRON, ownL - 1);
        sweep(ownR + 1, ownR + APRON);
      }
      lot.fill = kept.size ? [...kept.values()] : null;
      if (filled && world.stability && world.stability.disturb) world.stability.disturb(Math.max(2, bx0 - Li(2)), Math.max(2, by0 - Li(4)), Math.min(world.width - 3, bx1 + Li(2)), Math.min(world.height - 3, by1 + Li(4)));
      if (filled) for (const c of cities) for (const l of [c.main, ...c.rings.left, ...c.rings.right]) {
        if (l && l !== lot && l.placed && l.groundSig !== undefined) l.groundSig = apronSig(l.placed);
      }
    }
    // (see placeLot's slope seat: the land's mean grade under the body and a little round it, as the
    // slope-site suite reads it; PW.SLOPE_SEAT = false keeps the plates everywhere)
    const SLOPE_SEAT = 0.35, HANGAR_STEEP = 0.7, HANGAR_DROP = Li(80);
    // (a HANGAR or a runway on such a site: 'steep' - no seat takes it, its floor being the hulls' way out, and its plate
    // there was the summit bench's face of the user's second shot, 62-104 rows on s7/s3/s11's mountain bases at grades 0.78-1.43; placeLot refuses it over HANGAR_STEEP)
    function slopeSite(bL, bR, canvas) {
      if (!PW.BACK_GRID || !PW.layers || PW.SLOPE_SEAT === false || PW.SLOPE_SEAT === 0) return false;
      const a = Math.max(0, bL - Li(20)), b = Math.min(world.width - 1, bR + Li(20));
      let r = 0, n = 0, lo = Infinity, hi = -Infinity;
      for (let x = a; x + 8 <= b; x += 4) { r += Math.abs(world.groundTop[x + 8] - world.groundTop[x]) / 8; n += 1; }
      for (let x = a; x <= b; x += 2) { lo = Math.min(lo, world.groundTop[x]); hi = Math.max(hi, world.groundTop[x]); }
      // (a hangar's plate banks down off a gentle slope well enough - a mountain's flank, over HANGAR_STEEP, it does not;
      // nor one a little gentler but as wide as a hangar and its runway: the land falling HANGAR_DROP (40 rows at k2) and more under it
      // stood its deck's low end a face over the flank - s11's left outer base main #97 at 3917..4052, a 0.65 grade
      // over 130 columns, an 83-row face, turn 308's second shot)
      const onMtn = (((world.layout && world.layout.mountains) || []).some((m) => b >= m.x - m.half && a <= m.x + m.half));
      if (canvas.hangar || canvas.runway) return (n > 0 && r / n > HANGAR_STEEP) || (onMtn && hi - lo > HANGAR_DROP) ? 'steep' : false;
      if (!(n > 0 && r / n > SLOPE_SEAT)) return false;
      return true;
    }
    function placeLot(city, lot, centerX, opts = {}) {
      const canvas = lot.canvas || (lot.canvas = canvasFor(city, lot));
      const w = bodyWidth(canvas);
      const worldX = Math.round(centerX - canvas.body.left - w / 2);
      // (a FARM'S FIELD is no lot's ground - fields and roads never share it, and a town's building is no
      // different: s3's capitals #33 and #46 seated on farms #2's and #9's fields, their plates over the crops,
      // the farms left fieldless by minute 6, 12-19. A farm's own works keep their ground by it.)
      if (city.kind !== 'farm' && city.kind !== 'military') {
        const a0 = worldX + canvas.body.left - Li(10), a1 = worldX + canvas.body.right + Li(10);
        if ((world.buildings || []).some((b) => b && b.field && !b.ruined && !b.dismantled && !b.takenUp && b.field.x1 >= a0 && b.field.x0 <= a1)) return false;
      }
      // (S4, 12-24 - a side's HOME PAD is no lot's ground either: the capital's rings grew straight onto it - s11's population #39
      // seated at 2,265-2,320 on the left pad 2,259-2,359 - and the levelled strip drew the lots. The pad's span + Li(10) is kept
      // clear of every lot of every city; the pad is laid free beside the seat and stays the helicopters'. PW.HOME_PADS = false: as before)
      if (PW.HOME_PADS !== false && world.helipads && world.helipads.length) {
        const p0 = worldX + canvas.body.left - Li(10), p1 = worldX + canvas.body.right + Li(10);
        if (world.helipads.some((h) => h && h.kind === 'pad' && h.base && h.x1 >= p0 && h.x0 <= p1)) return false;
      }
      // (turn 275: never on a side range's slope - its plate's margin too)
      // (a MILITARY base is the one thing that digs into a mountain - N130's shafts, adits and spawn cores, the
      // only work the side ranges took before turn 270; its own side passes its works, the enemy breaks them)
      if (city.kind !== 'military' && onSideSlope(worldX + canvas.body.left - Li(30), worldX + canvas.body.right + Li(30))) return false;
      // N3: no lot seats over a mountain drive - its terracing and aprons reach ~30 cells
      // past the body and would chew the road's earthworks (the seatChain's transient
      // re-seats did exactly that). The drive is the road's ground, kept clear like a
      // barrier's. One rule here covers appends, infill, chains and joints alike.
      // (N139 exposed: the guard read city.tunnels - but a tunnel is the WORLD's, and a SECOND
      // city growing toward a portal another bored never saw it: its terrace walled the mouth 57
      // rows high ten cells outside the exit, seed 3. Every city's lots keep off every drive.)
      // (and MAINS keep off too - a military base seated sixteen cells outside a mouth walled the
      // army's way out 57 rows high: the hull's nose met it with the suite's goal 18 cells inside
      // it. But only the MOUTHS are the drive's ground, ~60 cells past each exit: the first cut
      // guarded the tunnel's whole span, and the far city - whose portal it IS - slid fourteen
      // hundred cells off it. The bore runs deep; the surface above it is anyone's.)
      const drives = [...(lot.ring >= 0 ? city.tunnels || [] : []),
        ...(world.roadTunnels || []).flatMap((t) => [
          { nearX: t.a - 26, farX: t.a + 26 },
          { nearX: t.b - 26, farX: t.b + 26 },
        ]),
        // (and the ADIT MOUTHS - the miners' way out is a drive like any other: on freeze 4's
        // s7 a growing capital's ring lot seated its concrete straight across the mountain
        // base's adit mouth and spoil ramp, and the trooper's way down ended at a wall. The
        // mouth and its walk-out are the drive's ground; the bore inside the hill is nobody's
        // surface, as with the road tunnels.)
        ...cities.flatMap((c) => (c.shaft && c.shaft.exit && c.shaft.exit.mouth !== undefined
          ? [{ nearX: c.shaft.exit.mouth - (c.shaft.exit.dir > 0 ? Li(10) : Li(40)), farX: c.shaft.exit.mouth + (c.shaft.exit.dir > 0 ? Li(40) : Li(10)) }]
          : []))];
      // (a lot's reach includes its RUNWAY: the deck runs far past the body, and on s11 a
      // hangar's deck seated with its body clear of an adit's mouth zone laid its runway
      // right across the mouth - one row of crawl space left under it, 'no headroom')
      const rwc = canvas.runway;
      const extL = rwc && Math.sign(rwc.direction || 0) < 0 ? Math.abs(rwc.length || 0) : 0;
      const extR = rwc && Math.sign(rwc.direction || 0) > 0 ? Math.abs(rwc.length || 0) : 0;
      // (a building regrown on its own plate keeps its seat - the lot was judged clear of the
      // drives when it was founded)
      if (!opts.onPlate) for (const t of drives) {
        const tA = Math.min(t.nearX ?? t.x0, t.farX ?? t.x1) - 34, tB = Math.max(t.nearX ?? t.x0, t.farX ?? t.x1) + 34;
        if (centerX + w / 2 + extR > tA && centerX - w / 2 - extL < tB) return false;
      }
      // THE USER'S 12-17 ORDER 3: MILITARY BEFORE POPULATION where their bodies would overlap. A base's
      // tower (layMast) set past its main's works with a barrier look only, a compound squeezed into a
      // capital: on s7 and s11 at minute 30, 5 and 2 masts stood 2-14 columns into a population tower of
      // their own side, and a compound 40 into another (the user's 40:24 screenshot: the lattice mast and
      // its boxes drawn inside a blue-glass tower). A military lot's same-side population lots under its
      // body (and a margin for its attachments) yield - taken down, the town regrows them elsewhere; a
      // population lot is refused where a military body stands. A capital's own main never yields.
      if (!opts.onPlate) {
        const MIL_MARGIN = Li(6);
        const b0 = worldX + canvas.body.left - MIL_MARGIN, b1 = worldX + canvas.body.right + MIL_MARGIN;
        const isMil = (l, c) => (l.type || (c && c.kind)) === 'military';
        const bodyOf = (l) => { const r = l.owner ? world.buildings[l.owner - 1] : null; return r && r.body ? [r.body.left, r.body.right] : l.placed ? [l.placed.x0, l.placed.x1] : null; };
        const meMil = isMil(lot, city);
        for (const c of cities) {
          for (const l of [c.main, ...c.rings.left, ...c.rings.right]) {
            if (!l || l === lot || !l.placed) continue;
            const s = bodyOf(l);
            if (!s || s[1] < b0 || s[0] > b1) continue;
            const lMil = isMil(l, c);
            if (!meMil && lMil) return false;
            if (meMil && !lMil && (l.type || 'population') === 'population' && c.faction === city.faction && l !== c.main) {
              eraseLot(l);
              for (const side of ['left', 'right']) { c.rings[side] = c.rings[side].filter((q) => q !== l); c.rings[side].forEach((q, i) => { q.ring = i; }); }
              note(c, 'a population building gave way to the base');
            } else if (meMil && !lMil) {
              // (a lot that does NOT yield - a capital's own main, another side's, a farm - is not built over either:
              // s11's base mast #35 was seated across capital 8's main #28, its core cells never stamped in the
              // other's grid, so it had no living core and its plate no crew - plate #36 at 21 of 435 cells for the
              // whole match, pw-plate-grow 12-19. Refused, the mast is tried elsewhere.)
              return false;
            }
          }
        }
      }
      // N73: cores first - with a repair system standing, only the gift and the hearts are
      // stamped; the body above is blueprint, raised by the translators cell by cell.
      const grow = !!(world.repair && !PW.INSTANT_BUILDS);
      // THE FOUNDATIONAL GROUND LAYER, runtime (Q14 P2, behind PW.PLATES): the lot stands on a
      // plate of its own - planned round its body, built, and the building seated on the deck
      // with its reserved id; if it will not seat, what was built is lifted again and the lot
      // takes its foundations as ever.
      let res = null;
      // THE SLOPE SEAT (the user's 12-19, Checklist turns 308/316): a site whose land runs at a mean grade over
      // SLOPE_SEAT takes no flat plate - the plate's low face was the cliff in the user's shots - but stands on
      // stilts with its floor at the site's top (PW.foundations, the layers only); the walk keeps the slope.
      // (not a hangar or a runway: their floor is the vehicles' way out, at grade)
      const site = !opts.onPlate && slopeSite(worldX + canvas.body.left, worldX + canvas.body.right, canvas);
      // (at the FOUNDING only: a base standing there already levels up in place - refused, its level-up never came, pw-mil-base s7)
      if (site === 'steep' && !opts.start && !(city.main && city.main.everPlaced) && !city.everFounded) { note(city, 'a hangar refused: the slope is too steep for its floor'); return false; }
      const seat = site === true;
      // (THE GROWTH ENGINE, stage 1: a building regrown IN PLACE seats on the plate it already
      // stands on - no plate laid, none taken up, no bank or regrade round it; if its body does
      // not lie on one level of that plate the regrowth is refused, nothing else tried)
      if (opts.onPlate) {
        const host = opts.onPlate, bL = worldX + canvas.body.left, bR = worldX + canvas.body.right;
        const seated = PW.plates && PW.plates.levelUnder(host, bL, bR) ? PW.plates.seat(world, host, canvas, worldX, { id: lot.owner, grow }) : null;
        if (!seated || !seated.record) return false;
        const r = seated.record;
        res = { stamp: { canvas, x: r.ox, y: r.oy, width: canvas.width, height: canvas.height }, works: host.works, grown: grow, plate: host };
        lot.plate = host.id;
      } else if (PW.PLATES && PW.plates && !seat) {
        const bL = worldX + canvas.body.left, bR = worldX + canvas.body.right;
        // (THE PLATE GROWS out of a ROOT - the user's 12-18: the roots grow outward first, and a core spawns
        // where one runs. A new lot - not the city's main, the roots' own source - takes root only over a
        // conduit (a root or a line: one conduit, the user's 12-11) running under its span; none there yet, the
        // city waits ROOT_WAIT s for one and then builds all the same, never stalling for good)
        // (a MILITARY base's own lots - its mast, its hangar - are the base's body, not a town's growth from its roots:
        // no root wait for them; pw-mil-base under the flag, the tower 60 s late on s7/s11, 12-19)
        if (PW.PLATE_GROW && grow && lot !== city.main && lot.ring !== -1 && city.kind !== 'military' && PW.laneAt) {
          let rooted = false;
          for (let x = bL - Li(10); x <= bR + Li(10) && !rooted; x += 2) {
            const g0 = world.groundTop[Math.max(0, Math.min(world.width - 1, x))];
            for (let y = g0; y <= g0 + Li(90) && !rooted; y += 2) if (PW.laneAt(world, x, y)) rooted = true;
          }
          const t0 = world.tick || 0;
          if (rooted) city.rootWait = undefined;
          else {
            if (city.rootWait === undefined) city.rootWait = t0;
            if (t0 - city.rootWait < ROOT_WAIT * 60) return false;
          }
        }
        // (the plate's margin round the body stops short of a standing neighbour plate's works, its own
        // head wall included: s3's #118, laid round its lot with the full margin, reached 7 columns into
        // #1's west end, and its stamp carved its gallery through #1's head wall and first deck column -
        // the two galleries one, and 104 of the left's men shut in them at minute 30, PS's round 3 12-16)
        let pL = bL - Li(24), pR = bR + Li(24);
        const ET = PW.plates.P ? PW.plates.P.EDGE_T : Li(6);
        for (const r2 of world.buildings) {
          if (!r2 || !r2.plate || !r2.works || r2.takenUp || r2.dismantled) continue;
          if (r2.works[1] < bL) pL = Math.max(pL, Math.min(bL, r2.works[1] + 1 + ET));
          if (r2.works[0] > bR) pR = Math.min(pR, Math.max(bR, r2.works[0] - 1 - ET));
        }
        const ps = PW.plates.planAround(world, pL, pR, [[bL, bR]]);
        // NO LADDER-ONLY EDGE (the user's 12-18 turns 267 and 275: building generation must leave the tanks
        // their way and the land its shape). A deck sits at the highest ground in its span, so a step at its
        // end comes from the land outside: a hill beyond it (the deck's edge under the land) or a neighbour's
        // deck below it. Where that step is over a tank's ledge and its bank cannot fit - a 2-a-row wedge on
        // this deck between the edge and the building, within a third of the deck, or a bank down onto the
        // neighbour's deck within a third of it - the plate rules fall back to a LADDER, a wall to every hull
        // (s7 #61 'uphill 35 ladder' under its street, s3 #74 'uphill 79', s11 #112 'ladder d29': twelve on
        // s7/s3/s11 at minute 10, WGM's slope-site probe). Such a lot is not seated here; the town grows on
        // elsewhere or stops at the hill as at any wall. The city's main lot always seats.
        // (a MILITARY city's main too - its hangar, the one lot no slope seat takes (its floor is the hulls' way
        // out): a base seeded on a mountain's flank laid its hangar's deck as a 90-row face across the way over
        // the top, s3's right outer mountain at 14726, every man's plan ending on it - pw-passes, 12-19; refused,
        // the base takes root where its hangar's deck banks down)
        if (ps.length && (lot !== city.main || city.kind === 'military') && PW.plates.edgeTrouble) {
          const t = PW.plates.edgeTrouble(world, ps, [[bL, bR]]);
          if (t) { note(city, `a lot refused: ${t.why}`); return false; }
        }
        // (THE PLATE GROWS, behind PW.PLATE_GROW: built as a blueprint, laid by the crews out of the core of
        // the building seated on it - see pw-plates seedAround/growStep; its ramps, saddles and bridges then)
        const recs = ps.length ? PW.plates.build(world, ps, { grow, overFields: city.kind === 'military' }) || [] : [];
        const host = recs.find((r) => PW.plates.levelUnder(r, bL, bR));
        const seated = host ? PW.plates.seat(world, host, canvas, worldX, { id: lot.owner, grow }) : null;
        if (seated && seated.record) {
          const r = seated.record;
          res = { stamp: { canvas, x: r.ox, y: r.oy, width: canvas.width, height: canvas.height }, works: host.works, grown: grow, plate: host };
          lot.plate = host.id;
          if (host.plateGrow && PW.plates.seedAround) {
            // (its core is the plate's start: the first cells beside it, the rest grown out of them)
            const xs = (r.cores || []).map((q) => q.x);
            PW.plates.seedAround(world, host, xs.length ? xs : [Math.round(centerX)]);
            for (const o of recs) if (o !== host && o.plateGrow && PW.plates.stampNow) PW.plates.stampNow(world, o);   // (a piece no lot stands on: the ground's at once)
          } else {
            // (12-13: a late plate bridges to each standing neighbour - the playtest cliff-belt fix)
            if (PW.plates.bridgeTo) PW.plates.bridgeTo(world, host);
            // (and the NEIGHBOURHOOD re-banks its stale edges against the changed ground)
            if (PW.plates.regrade) for (const r2 of world.buildings) { if (r2 && r2.plate && r2.plates && r2.plates.length && !r2.takenUp && !r2.dismantled && Math.abs((r2.plates[0].x0 + r2.plates[r2.plates.length - 1].x1) / 2 - centerX) < Li(400)) PW.plates.regrade(world, r2); }
          }
        } else for (const r of recs) PW.plates.takeUp(world, r);
      }
      // (the land's line under a seat as it lay when the seat was taken - the walk it must keep)
      const seatLine = seat ? { x0: worldX + canvas.body.left, ys: Array.from(world.groundTop.subarray(worldX + canvas.body.left, worldX + canvas.body.right + 1)) } : null;
      if (!res) res = PW.foundations.place(world, canvas, worldX, { style: city.style, owner: lot.owner, grow, slopeSeat: seat });
      if (!res) return false;
      lot.seat = seat || undefined;
      lot.everPlaced = true; if (lot === city.main) city.everFounded = true;
      lot.seatLine = seatLine || undefined;
      lot.x = Math.round(centerX);
      lot.placed = { x0: res.stamp.x, y0: res.stamp.y, x1: res.stamp.x + res.stamp.width - 1,
        y1: res.stamp.y + res.stamp.height - 1, worksL: res.works[0], worksR: res.works[1] };
      for (let x = lot.placed.worksL - Li(4); x <= lot.placed.worksR + Li(4); x += 1) PW.refreshGroundTop(world, x);
      // N57: remember the lie of the ground BESIDE the works (the approach strips - over the
      // works themselves groundTop reads the building's own roof). A neighbour's later
      // earthmoving is noticed by this signature changing, and the lot re-seats.
      lot.groundSig = apronSig(lot.placed);
      world.buildings[lot.owner - 1] = PW.buildingRecord(world, res.stamp,
        // (side is layout here; faction is the real allegiance - the tanks' gate rule keys
        // off b.faction ?? b.side, PS's half)
        { id: lot.owner, side: 'left', faction: city.faction || null, type: lot.type, style: city.style, level: lot.level, kind: city.kind,
          onPlate: res.plate ? res.plate.id : undefined });
      // N132: banked up to on either side where the ground falls away from its floor
      // (a plate lot too: its own edge ramp is refused wherever its run meets another's works,
      // and the head wall stood as a step no hull climbs - the apron's profile banks down from
      // the wall's top, anchored on it, as round any lot. Grown capital, Large seed 11)
      if (!PW.NO_APRON_FILL && !PW.BACK_GRID && Number.isFinite(world.buildings[lot.owner - 1].ground)) {   // (three layers: no banks, no yard grading - the ground stays)
        apronFill(city, lot, world.buildings[lot.owner - 1].ground);
        lot.groundSig = apronSig(lot.placed);
      }
      // The newcomer threads its vault cores onto its faction's bundle (the worldgen rule,
      // step E): the line grows out to it or the stretch is taken up and re-laid through
      // its connectors - which also heals any cut the foundation work just made. A re-seat
      // released the old threading in eraseLot, so the pair never doubles up.
      lot.faction = city.faction;
      // (a NEUTRAL town's line is side 'neutral', not no side: gated on the faction, a neutral
      // town's re-seat neither released its old threading nor threaded the new seat - two
      // population towers moved a hundred cells and stood unthreaded beside their own stale
      // sockets, the race origin's pipes check met one roll in a few)
      lot.pipeSide = city.faction || 'neutral';
      if (world.pipes && world.pipes.connectCore) {
        const rec = world.buildings[lot.owner - 1];
        for (const core of rec.cores || []) {
          if (core.standing || (!core.vault && !core.orb)) continue;
          // (the CAPITAL BUNKER's core is the ORB, no vault: threaded at its pit floor's row - the row the tap crosses
          // (layTapFor's bedRow) - so the trunk runs under the pit, not through it. Skipped with the vaultless, the
          // starting capitals' mains were on NO line: portOf -1, no tap, their roots took the ore at their own end
          // and it never entered the pipe - PS's trace of the user's 12-20 report; the skip was older than the bunker)
          // (the bunker's STORES INTAKE - PS's pipes.attachIntake, the pit riser worldgen's build() lays for a settlement's
          // bunker: from the side's line up into the pit floor beside the pedestal, main: true, every lane delivering at the
          // intake weight. Without the API, or with no pit, the orb threads as a line core at its pit floor's row)
          // (and when no line of the side stands near yet - the STARTING capital is its side's first seed, the line is founded
          // by its core (connectCore, N75) - the orb threads as a core now and syncIntakes lays the riser once the line stands)
          if (core.orb) { if (!(world.pipes.attachIntake && rec.pit && world.pipes.attachIntake(rec))) world.pipes.connectCore(core.x, threadRowForOrb(core, lot.pipeSide, rec), lot.pipeSide, world.pipes.TAPS[lot.type], lot.owner, { span: orbSpan(rec) }); continue; }
          // (a SEAT's vault stands on its column over the slope: the line meets it at the column's foot, in the
          // land - fed up to the vault in the air, its riser stood in the walk, a 17-row post under s11's #89)
          const foot = lot.seatLine ? lot.seatLine.ys[Math.max(0, Math.min(lot.seatLine.ys.length - 1, core.x - lot.seatLine.x0))] + Li(6) : -Infinity;
          world.pipes.connectCore(core.x, Math.max(core.y, foot), lot.pipeSide, world.pipes.TAPS[lot.type], lot.owner);
        }
      }
      // N73: the build order the user asked for - the cores stand first and the pipes already
      // run out of their sides; now repair raises the body out of the translator (pillars up
      // the core's top, floors branching outward, walls trailing - the F2 order), the lot a
      // construction site until it stands whole. Its whole body is prepaid by the lot price.
      if (res.grown) {
        const rec = world.buildings[lot.owner - 1];
        rec.underConstruction = true;
        rec.buildFree = true;
        rec.health = 0.02;
        rec.siteWanted = true;
        rec.growing = true;
        rec.grewAt = world.tick || 0;
        // (the main: ring -1 - at the seed's drop, city.main is set only once its lot has taken)
        if (manual && (lot === city.main || lot.ring === -1) && GROW_SECS[city.kind]) { rec.paceSecs = GROW_SECS[city.kind]; rec.paceCells = 0; rec.paceAt = world.tick || 0; }   // N122
        world.repair.jobs.delete(lot.owner);   // (a re-seat's old job holds stale coordinates)
        world.repair.notify(lot.owner);
      }
      clearSimAround(lot.placed.x0 - Li(8), lot.placed.y0 - Li(8), lot.placed.x1 + Li(8), lot.placed.y1 + Li(60));
      clearPlants(lot.placed);
      flashes.push({ box: { ...lot.placed }, age: 0 });
      // (a seat changes the lane - the keeper looks WITHIN A SECOND, not on the very next
      // step: at zero, a build storm had it sweeping the city's whole width nearly every
      // step, and the mountain-base story ran 594 wall seconds against the baseline's 322)
      city.laneKeepAt = Math.min(city.laneKeepAt ?? Infinity, city.clock + 1);
      return true;
    }
    // N120 (the user's): growth replaces the trees in its way - every plant rooted in the lot's
    // ground goes whole (its crown with it, wherever it reaches), and any green left in its box
    function clearPlants(p) {
      const a = Math.min(p.x0, p.worksL ?? p.x0) - Li(4), b = Math.max(p.x1, p.worksR ?? p.x1) + Li(4);
      const wipe = (x, y) => {
        if (!(PW.getFlags(world, x, y) & FLAG.FLORA)) return;
        PW.setLayer(world, 'deco', x, y, 0);
        PW.setFlag(world, x, y, FLAG.FLORA | FLAG.WOOD | FLAG.CHARRED, false);
      };
      const list = world.flora || [];
      for (let i = list.length - 1; i >= 0; i -= 1) {
        const r = list[i];
        if (!r || r.width === undefined) continue;
        // (rooted in its ground, or reaching into its box - a crown leaning in over the lot goes too)
        const base = r.x + r.width / 2;
        const reaches = r.x <= p.x1 && r.x + r.width >= p.x0 && r.y <= p.y1 && r.y + r.height >= p.y0;
        if ((base < a || base > b) && !reaches) continue;
        for (let k = 0; k < r.width * r.height; k += 1) {
          if (r.mask && !(r.mask[k >> 3] >> (k & 7) & 1)) continue;
          wipe(r.x + (k % r.width), r.y + ((k / r.width) | 0));
        }
        list.splice(i, 1);
        world.floraIndex = null;
      }
      for (let y = p.y0; y <= p.y1; y += 1) for (let x = p.x0; x <= p.x1; x += 1) wipe(x, y);
    }

    // N120: a tree felled after a lot was cleared - its ground dug from under it by a neighbour's works,
    // a blast - can come down across the building; the crews carry a log out of the body (above its
    // floor) as they work. One look a second per city; a log on the works or the apron is left lying.
    function clearLogs(city) {
      const list = world.flora;
      if (!list || !list.length) return;
      for (const lot of [city.main, ...city.rings.left, ...city.rings.right]) {
        const rec = lot && lot.placed && lot.owner ? world.buildings[lot.owner - 1] : null;
        if (!rec || !rec.body || !Number.isFinite(rec.ground)) continue;
        const L = rec.body.left, R = rec.body.right, T = rec.body.top ?? lot.placed.y0, G = rec.ground;
        for (let i = list.length - 1; i >= 0; i -= 1) {
          const r = list[i];
          if (!r || !r.fallen || r.width === undefined) continue;
          if (r.x > R || r.x + r.width <= L || r.y >= G || r.y + r.height <= T) continue;
          for (let k = 0; k < r.width * r.height; k += 1) {
            if (r.mask && !(r.mask[k >> 3] >> (k & 7) & 1)) continue;
            const x = r.x + (k % r.width), y = r.y + ((k / r.width) | 0);
            if (!(PW.getFlags(world, x, y) & FLAG.FLORA)) continue;
            PW.setLayer(world, 'deco', x, y, 0);
            PW.setFlag(world, x, y, FLAG.FLORA | FLAG.WOOD | FLAG.CHARRED, false);
          }
          list.splice(i, 1);
          world.floraIndex = null;
          if (world.floraDirty) world.floraDirty.delete(r);
        }
      }
    }

    // Option A (the user's, 2026-12-01; ordered done 2026-12-04): a lot's banks go with it - apronFill's
    // record - from the top down while each is still its own earth, to the first cell a road, a pipe
    // or works has taken since. A column another bank has covered since (its top moved) is left be.
    // Never below the land's surface as it stood before the bank (its record, s0): a bank laid over a
    // pit - an erased lot's hole not yet closed - is that pit's filling too, and stays.
    function takeUpBanks(lot) {
      let moved = false;
      for (let i = lot.fill.length - 1; i >= 0; i -= 1) {
        const [x, top, bottom, s0] = lot.fill[i];
        PW.refreshGroundTop(world, x);
        if (world.groundTop[x] !== top) continue;
        for (let y = top, end = Math.min(bottom, s0 ?? bottom); y < end; y += 1) {
          const id = PW.get(world, x, y) & 63;
          if ((id !== M.GRASS && id !== M.TOPSOIL && id !== M.SOIL) || PW.getOwner(world, x, y) || (PW.getFlags(world, x, y) & FLAG.ROAD)) break;
          PW.set(world, x, y, M.AIR, Q);
          PW.setLayer(world, 'deco', x, y, 0);
          moved = true;
        }
        PW.refreshGroundTop(world, x);
        if (world.surface0) world.surface0[x] = world.groundTop[x];
      }
      lot.fill = null;
      if (moved) for (const c of cities) for (const l of [c.main, ...c.rings.left, ...c.rings.right]) {
        if (l && l !== lot && l.placed && l.groundSig !== undefined) l.groundSig = apronSig(l.placed);
      }
    }

    // Take a building out of the world and regrow the natural ground under it, so it can be
    // seated again (a level-up, or the centre tightening - N43).
    // (opts.keepGround - THE GROWTH ENGINE's in-place regrowth: only the BUILDING goes; its plate
    // keeps standing and gets the gallery band under the building back, and no ground anywhere is
    // refilled, re-banked or disturbed - the lot regrows on the very same deck)
    function eraseLot(lot, opts = {}) {
      const p = lot.placed;
      if (!p) return;
      // Let go of the bundle first: spans and threaded cores off, the pipe itself stays.
      const pipeSide = lot.pipeSide || lot.faction || 'neutral';   // (a gen-laid town's lot never passed placeLot: it has no pipeSide yet)
      if (pipeSide && world.pipes && world.pipes.releaseBuilding) world.pipes.releaseBuilding(pipeSide, lot.owner);
      // N73: a build job still working this lot dies with it (its coordinates go stale).
      if (world.repair && world.repair.jobs) world.repair.jobs.delete(lot.owner);
      // (and its mounted turret goes with it, quietly - the mounts' sweep seats one again on the new
      // plate once it stands. Left for the sweep's next look, a second away, the defence's own base
      // check found the plate gone first and dropped the head as a wreck across the lane - seed 7 at
      // k=2, a 400-cell slab in pw-vehicle's way for good)
      if (world.mountUnits) for (const [key, u] of world.mountUnits) if (key.startsWith(`b${lot.owner}:`) && !u.dead) { u.dead = true; u.hp = 0; }
      // A wing's welds go with it (they live OUTSIDE the lot's own box).
      if (lot.weldL) clearWeld(lot, 'weldL');
      if (lot.weldR) clearWeld(lot, 'weldR');
      const x0 = p.worksL - Li(8), x1 = p.worksR + Li(8);
      // (from the top of its canvas: a tower's crown stands well over its body's top - left behind,
      // it floated in the sky over the new tower, the seed-11 re-seat)
      const rec = world.buildings[lot.owner - 1];
      const canvasTop = rec && Number.isFinite(rec.oy) ? rec.oy : p.y0 - Li(220);
      const y0 = Math.max(Li(2), Math.min(p.y0 - Li(4), canvasTop - Li(2))), y1 = Math.min(world.height - Li(30), p.y1 + Li(150));
      let boreL = Infinity, boreR = -Infinity;
      // (three layers: the lot's cells live in ITS grid - cleared there; the world pass below still
      // sweeps any legacy middle cells. Its id comes off back.held, so the back structure lets go.)
      const eg = PW.gridOf ? PW.gridOf(world, rec) : world;
      if (eg !== world) {
        for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
          // (the lot's own cells - and, in ITS grid, the stamp's UNOWNED dress too: a mast's
          // scenery solids carry no owner, the erase skipped them, the new canvas left them in
          // its air, and clearOut lifted them as an owner-0 falling piece that killed the
          // side's own deploys on the pad at match start - 12-12. The back grid holds nothing
          // but the stamp in this box, so an unowned solid here is the old stamp's by
          // construction; the middle pass below keeps its owner rule, terrain is the world's.)
          const own = PW.getOwner(eg, x, y) === lot.owner;
          const strayDress = !own && !PW.getOwner(eg, x, y) && PW.mat.phase[PW.get(eg, x, y) & 63] > PW.PHASE.GAS && !PW.mat.terrain[PW.get(eg, x, y) & 63];
          if (!own && !strayDress) continue;
          PW.set(eg, x, y, M.AIR, Q);
          PW.setLayer(eg, 'paint', x, y, 0); PW.setLayer(eg, 'back', x, y, 0); PW.setLayer(eg, 'deco', x, y, 0);
          PW.setOwner(eg, x, y, 0);
        }
        if (eg.held) eg.held.delete(lot.owner);
        if (PW.ducts && PW.ducts.of) { const f0 = PW.ducts.of(world); if (f0) for (const d of [...f0.list]) if (d.owner === lot.owner) PW.ducts.remove(d); }   // (the lift goes with the lot)
      }
      for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
        if (PW.getOwner(world, x, y) !== lot.owner) continue;
        if (PW.getFlags(world, x, y) & FLAG.HOLLOW) { boreL = Math.min(boreL, x); boreR = Math.max(boreR, x); }
        // (water or steam standing in the lot's rooms is the world's, not the lot's: it stays and
        // falls out where the building was - PS's find, a re-seat in a flood deleted 237 cells of it)
        const mid = PW.get(world, x, y) & 63;
        if (mid !== M.WATER && mid !== M.STEAM) PW.set(world, x, y, M.AIR, Q);
        PW.setLayer(world, 'paint', x, y, 0);
        PW.setLayer(world, 'back', x, y, 0);
        PW.setLayer(world, 'deco', x, y, 0);
        PW.setOwner(world, x, y, 0);
        // (its own paving's road mark goes with the paving: left on the air, the refill below read a
        // road there and kept the 96 rows over it open - a forecourt's pit stood 40 rows under the
        // flats, and a road tunnel's foot was planned in it, ?scale=1 seed 11)
        PW.setFlag(world, x, y, FLAG.LADDER | FLAG.FIXTURE | FLAG.HATCH | FLAG.NOBUILD | FLAG.CARVED | FLAG.ROAD, false);
      }
      if (lot.fill && !PW.NO_BANK_TAKEUP && !PW.BACK_GRID) takeUpBanks(lot);
      // (Q14 P2: the lot's own plate lifts as a unit, the ground restored to its natural line -
      // no leftover course, no plate-shaped pit; the building on it has just been erased)
      if (!lot.plate && PW.plates && rec && rec.onPlate) PW.plates.reseal(world, world.buildings[rec.onPlate - 1], x0, x1);
      if (lot.plate && PW.plates) {
        const br = world.buildings[lot.owner - 1];
        if (br && br.onPlate === lot.plate) br.onPlate = null;
        const pr = world.buildings[lot.plate - 1];
        if (opts.keepGround) {
          // (the plate stands: its band under the building is its own again, sealed)
          if (pr && pr.plate && !pr.takenUp) PW.plates.reseal(world, pr, x0, x1);
        } else {
          if (pr && pr.plate && !pr.takenUp) PW.plates.takeUp(world, pr);
          lot.plate = null;
        }
      }
      if (opts.keepGround) {
        clearSimAround(x0, y0, x1, y1);
        if (boreR >= boreL && world.pipes && world.pipes.heal) world.pipes.heal(boreL - Li(4), boreR + Li(4));
        lot.placed = null;
        world.buildings[lot.owner - 1] = erasedRecord(lot.owner);
        return;
      }
      // (where the line ran through made ground the lot stood on - above the land's first surface -
      // its trench is backfilled too, so the re-lay below has ground to carve its lanes in)
      const trench = (x) => {
        if (x < boreL - Li(4) || x > boreR + Li(4) || !world.pipes || !world.pipes.lines) return Infinity;
        let top = Infinity;
        for (const line of world.pipes.lines) if (x >= line.x0 && x <= line.x1) top = Math.min(top, line.ys[x - line.x0] - Li(3));
        return top;
      };
      // (re-opened under the flag by the user's 12-12 plates rule: an erased lot's span and
      // the LINE TRENCH through it refill to the old surface - with this off, every re-lay
      // left an open casing trench at the street, the 11-14 cell cliff of the user's shots)
      for (let x = x0; x <= x1; x += 1) {
        const s = surf(x);
        // (never refill a TUNNEL and never bury a ROAD: an erase by seed 11's b mouth laid
        // its regrown hillside straight through the bore's clearance - a 56-row earth plug
        // at 10434 reading as 'natural' topsoil over soil - and the same fill plugs under a
        // mouth's arch ring, where the road runs in the open. The road's air is the army's.)
        let roadY = Infinity;
        for (let y = y1; y >= Math.max(y0, Math.min(s, trench(x))); y -= 1) {
          const c = PW.get(world, x, y) & 63;
          if (c === M.ASPHALT || c === M.ROADBED || (PW.getFlags(world, x, y) & FLAG.ROAD)) roadY = y;
        }
        for (let y = Math.max(y0, Math.min(s, trench(x))); y <= y1; y += 1) {
          if ((PW.get(world, x, y) & 63) !== M.AIR || PW.getLayer(world, 'back', x, y)) continue;
          if (PW.getFlags(world, x, y) & (FLAG.TUNNEL | FLAG.CARVED)) continue;
          if (y < roadY && y > roadY - Li(96)) continue;
          const d = y - s;
          // (inside a settlement's made-ground span the town's ground IS made ground, its
          // full depth - a natural regrow there left grass and topsoil lenses buried under
          // the re-laid street, and the pipes' bedded band read them as never-dug soil)
          const inMade = (world.settlements || []).some((st) => st.madeGround && st.madeGround.ends && x >= st.madeGround.ends[0] && x <= st.madeGround.ends[1]);
          const id = inMade ? M.FILL : d < 0 ? M.SOIL : d < Li(3) ? M.GRASS : d < Li(16) ? M.TOPSOIL : d < Li(260) ? M.SOIL : M.STONE;
          PW.set(world, x, y, id | (PW.hash2((x * SCALE_K) >> 3, (y * SCALE_K) >> 3) & 3) << 6, Q);
        }
        PW.refreshGroundTop(world, x);
      }
      clearSimAround(x0, y0, x1, y1);
      // (PS's shelf rule needs a LOOK where the ground dropped: stability only judges what
      // something disturbs, and paving this erase leaves hanging - one end joined, air below -
      // otherwise rests untouched until a hull rests ON it, blocked for ever. The disturb
      // makes the next look run here and the shelves come down.)
      if (!PW.NO_ERASE_DISTURB && world.stability && world.stability.disturb) world.stability.disturb(x0, y0, x1, y1);
      // (a lot whose works had sleeved the supply line - a plinth laid across the bore - hands those
      // columns back filled: the line lays them again, its lanes carved through the fill - the
      // seed-11 re-seat left ten lane cells bare air)
      if (boreR >= boreL && world.pipes && world.pipes.heal) world.pipes.heal(boreL - Li(4), boreR + Li(4));
      lot.placed = null;
      world.buildings[lot.owner - 1] = erasedRecord(lot.owner);
      // (an erase changes the lane too - same rule as a seat; no city rides in here, and an
      // erase is rare enough that every keeper may look. But NOT at the erase's own ground:
      // the keepers' burst at the erase tick banked twenty-eight columns beside a heap lot
      // in the same breath as its re-seat, and the tower re-founded ninety rows up on the
      // bank (seed 11, the PSRUN probe). The erased works span is the crews' for a while.)
      for (const c of cities) {
        (c.noBank = c.noBank || []).push({ a: p.worksL - Li(12), b: p.worksR + Li(12), until: c.clock + 120 });
        c.laneKeepAt = Math.min(c.laneKeepAt ?? Infinity, c.clock + 1);   // (within a second, as a seat's)
      }
    }

    // ---- Streets and bridges -----------------------------------------------------------------
    // N141 kept (N139 exposed it): an erase AFTER the lane's last paving leaves its restored
    // ground - or a seam over a valley - unpaved and unbanked, and no later seat may ever span
    // it. The lane keeps itself: every LANE_KEEP seconds of a city's clock its street span is
    // scanned for columns fallen more than 4 below their neighbours' line or stripped of their
    // road, and only AROUND a find is the segment banked and paved again. And the moment any
    // lot seats or goes, the keeper looks on the NEXT step - the one keep at a city's birth
    // covers only its birth edges, and a drive can come sooner than any cadence returns.
    const LANE_KEEP = 10;
    // FACE LADDERS (PS's round 2 at 2b65e41, 12-14: 44 left men stood at the foot of a 25-row face of
    // fill and soil in s3's town - plate banks, regrades and street underpins stacked by many writers,
    // none of them leaving a way up): a slow sweep over the town's ground, and wherever it steps up by
    // more than a man scrambles (the scramble's own height, 8 rows at k2) on ground no building stands
    // on, the low side's open air gets a ladderway up the face (N37's kind: men climb, hulls do not; the
    // ground itself untouched). Never in a building's body, never down into water.
    // (one row under the scramble (SCRAMBLE_UP = 8 rows at k2): a face read as 8 at the sampled columns is 9 at an uneven lip - s11 town 1's
    // soil step onto plate #118's slab at 4,865-4,869, refused by the men at minute 20 of the round-2 audit, 12-23)
    const FACE_UP = Li(14);
    // (any record's body, a plate's too - pw-no-stairs' belt counts them all, the user's 12-12 rule: no
    // ladder in a building. A ladder over a plate's deck stands above its body; one inside its box does not)
    // (a foundation PLATE is ground, not a building - pw-no-stairs' belt counts the buildings only, and a pit in a plate's deck gets the
    // plates' own ladders (pw-plates ruinLadders). Counting a plate's box here left the face at s7 town 1's deck edge (5,636, 14 rows into
    // the plate's fill), s3's 5,450 at home #62 and s11's 13,256 at ruined plate #118 without a way up, 12-23. PW.FACE_UNDER_BODY = false: as before)
    // (and a RUINED building is no building either - pw-no-stairs passes ruins too; its lifts are gone with it: s11 town 1's west end,
    // three ruined records and a 31-row ruin field the legs stopped at, 12-23)
    const inAnyBody = (x, y) => (world.buildings || []).some((q) => q && q.body && !q.dismantled && !q.takenUp && !(q.ruined && PW.FACE_UNDER_BODY !== false)
      && (q.plate ? PW.FACE_UNDER_BODY === false && x >= q.body.left && x <= q.body.right && y >= q.body.top && y <= q.body.bottom
        : x >= q.body.left - 1 && x <= q.body.right + 1 && y >= q.body.top - 1 && y <= Math.max(q.ground ?? q.body.bottom, q.body.bottom)));
    const inBodyStrict = (x, y) => (world.buildings || []).some((q) => q && q.body && !q.dismantled && !q.takenUp && !q.plate && !q.ruined
      && x >= q.body.left && x <= q.body.right && y >= q.body.top && y <= Math.max(q.ground ?? q.body.bottom, q.body.bottom));
    function faceLadders(city) {
      if (!city.edge) return 0;
      const laid = faceSweep(Math.round(city.edge.left) - Li(60), Math.round(city.edge.right) + Li(60));
      if (laid) city.faceLadders = (city.faceLadders || 0) + laid;
      return laid;
    }
    // (and the ground just past every standing bridge's ends - the banks the armies come off the water
    // onto: s3's left lake, PS's round at c8e92f3 - men stood in a gully under a 17-row outcrop at the
    // bridge's foot, its ladder 12 rows short of them: laid before the gully deepened, and out of any
    // town's sweep to be carried down)
    // (RULE 2, 12-24 - PW.FACE_FEET: the face pass sweeps each kept RANGE way's span too, one range a look, staggered with the bridges' -
    // a plate's edge, a bank, a ruin's face at a range's foot outside any town gets its ladderway: s11's x14965, plate #118's edge at the
    // range's east foot, 120 columns short of the crossing. PW.FACE_FEET = false: towns and bridge ends only, as before)
    let feetIdx = 0;
    function feetFaceLadders() {
      // (only in a generated world the crew has walked: a sandbox has no layout and no ways - pw-no-stairs, pw-tank-ramp)
      if (PW.FACE_FEET === false || !PW.wayCrew || !PW.wayCrew.ways || !world.layout || !world.wayCrew) return 0;
      const ranges = PW.wayCrew.ways(world).filter((w) => w.kind === 'range');
      if (!ranges.length) return 0;
      feetIdx = (feetIdx + 1) % ranges.length;
      const w = ranges[feetIdx];
      return faceSweep(w.x0 - Li(60), w.x1 + Li(60));
    }
    function bridgeFaceLadders() {
      let laid = 0;
      for (const br of bridgeWorks()) {
        if (!br.built || br.broken) continue;
        // (and a deck end LEVEL with a bank that came later but stands SHORT of it - a plate's deck
        // laid beside the bridge after it was finished, s3's at 3836, the deck's end at 3832 over a
        // gap to the beach, 34 men on the ladder there, 12-16 - is carried on to the bank's face at
        // its own level: an abutment, the step onto the bank a step)
        // (its LAND ends are SOLID: under the deck, from each end inward over dry ground, the space down
        // to the ground is filled - an abutment, as a real bridge's - and anyone standing in it is
        // set on top. Left open, the bank's slope under the deck was a pocket capped by it: s3's west
        // end at 3533..3577, two men walked down it before the deck came and stood there all match,
        // PS's trace 12-16)
        for (const [xe, inward] of [[br.x0, 1], [br.x1, -1]]) {
          let filled = 0;
          for (let k = 0; k <= Li(120); k += 1) {
            const x = xe + inward * k;
            if (x <= br.x0 - 1 || x >= br.x1 + 1) break;
            const under = deckRowAt(br, x) + (br.off ? br.off[x - br.x0] || 0 : 0) + (br.rows || 1);
            let g = under;
            while (g < world.height - 4 && (PW.get(world, x, g) & 63) === M.AIR) g += 1;
            if ((PW.get(world, x, g) & 63) === M.WATER || g - under > Li(160)) break;   // the water's edge: the span begins
            for (let y = under; y < g; y += 1) if (!inAnyBody(x, y)) { PW.set(world, x, y, M.FOUNDATION, { quiet: true }); filled += 1; }
            PW.refreshGroundTop(world, x);
          }
          if (filled && PW.plates && PW.plates.liftMen) PW.plates.liftMen(world, Math.min(xe, xe + inward * Li(120)), Math.max(xe, xe + inward * Li(120)));
          laid += filled;
        }
        // (and anyone the span itself has shut in - a deck raised over a man wading or standing on the
        // bed, his bay between two piers lower than he is tall: s3's man at 4221,948 under the deck at
        // 936, 11 rows over the bed, noWay since d444973, PS's trace 12-17 - comes up onto the deck;
        // a man with his height clear under it, swimming or wading, is left)
        if (PW.plates && PW.plates.liftMen) PW.plates.liftMen(world, br.x0, br.x1);
        // (and anyone IN THE WATER under the deck: its piers run deck to bed, so each bay between two is a
        // closed box - s3's man at 4221,948 had his height clear under the deck, 11 rows, and stood on the
        // bed between the piers at 4217 and 4259 all match, noWay, round 3 on 47a8f42 (WGM's trace 12-17);
        // set on the deck's top over him)
        for (const t of world.troops || []) {
          if (t.dead || t.inside || t.x < br.x0 || t.x > br.x1) continue;
          const x = Math.round(t.x), top = deckRowAt(br, x) + (br.off ? br.off[x - br.x0] || 0 : 0);
          if (t.y <= top) continue;
          const id0 = PW.get(world, x, Math.round(t.y) - 1) & 63, id1 = PW.get(world, x, Math.round(t.y)) & 63;
          if (id0 !== M.WATER && id1 !== M.WATER) continue;
          t.y = top - 1; t.vy = 0; t.onGround = true; t.fallFrom = t.y; t.buried = false; t.route = null;
        }
        for (const [xe, out] of [[br.x0, -1], [br.x1, 1]]) {
          // (the deck where it lies NOW: a sagged span's end has come down with it - br.off)
          const row = deckRowAt(br, xe) + (br.off ? br.off[xe - br.x0] || 0 : 0);
          // (the bank: the first column with something solid near the deck's level - a plate's deck counts,
          // and groundTop does not read a building's cells)
          const solidNear = (x) => { for (let y = row - Li(6); y <= row + Li(2); y += 1) { const id = PW.get(world, x, y) & 63; if (id !== M.AIR && id !== M.WATER && PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]) return true; } return false; };
          let bank = -1;
          for (let k = 1; k <= Li(14); k += 1) if (solidNear(xe + out * k)) { bank = k; break; }
          if (bank <= 1) continue;
          for (let k = 1; k < bank; k += 1) {
            const x = xe + out * k;
            for (let y = row; y <= row + Li(2); y += 1) if ((PW.get(world, x, y) & 63) === M.AIR && !inAnyBody(x, y)) { PW.set(world, x, y, M.FOUNDATION, { quiet: true }); laid += 1; }
            PW.refreshGroundTop(world, x);
          }
        }
        laid += faceSweep(br.x0 - Li(80), br.x0 + Li(10)) + faceSweep(br.x1 - Li(10), br.x1 + Li(80));
      }
      return laid;
    }
    function faceSweep(a0, b0) {
      const a = Math.max(4, Math.round(a0)), b = Math.min(world.width - 5, Math.round(b0));
      const body = inAnyBody;
      let laid = 0;
      for (let x = a; x < b; x += 1) {
        const g0 = world.groundTop[x], g1 = world.groundTop[x + 1];
        if (Math.abs(g0 - g1) <= FACE_UP) continue;
        const lowX = g0 > g1 ? x : x + 1, highX = g0 > g1 ? x + 1 : x, top = Math.min(g0, g1), foot = Math.max(g0, g1);
        const o = PW.getOwner(world, highX, top), rec = o && o < 60000 ? world.buildings[o - 1] : null;
        // (a building's WALL - the face's top within its body rows - has its own lifts and doors; its MADE GROUND below the body (the fill, the
        // slab a crater cut into) is a face like any other, the ladderway in the open air beside it, outside the box: s3's 12-row face at
        // home #62's edge (5,450) and s7's 13-row asphalt step in town 1 (5,636), the proof round 12-23. PW.FACE_UNDER_BODY = false: the old rule)
        // (made ground: the record's ground row and below - its body box may count its ground row)
        const groundRow = (q) => (Number.isFinite(q.ground) ? q.ground : q.body.bottom + 1);
        if (rec && !rec.plate && (PW.FACE_UNDER_BODY === false || !rec.body || (!rec.ruined && top < groundRow(rec)))) continue;
        // (under a body the low column is the one beside the building - inside the belt's one-column margin - so the margin is dropped there: the ladder
        // stands outside the building's own columns, never in them)
        const underBody = !!(rec && !rec.plate && rec.body && (rec.ruined || top >= groundRow(rec)));
        if ((PW.get(world, lowX, foot) & 63) === M.WATER) continue;
        for (let y = top - Li(6); y < foot; y += 1) {
          // (it stops at the first solid it meets on the way down - a bridge's deck laid across the
          // face's foot is where the way down ENDS: carried on through it, s3's ladder at 4171 led
          // under the deck into a closed bay over the water and 10 men stood on its head, 12-15)
          if (y > top && (PW.get(world, lowX, y) & 63) !== M.AIR && PW.mat.phase[PW.get(world, lowX, y) & 63] > PW.PHASE.GAS) break;
          if ((PW.get(world, lowX, y) & 63) !== M.AIR || (PW.getFlags(world, lowX, y) & FLAG.LADDER) || (underBody ? inBodyStrict(lowX, y) : body(lowX, y))) continue;
          PW.setFlag(world, lowX, y, FLAG.LADDER);
          laid += 1;
        }
      }
      return laid;
    }
    function laneKeep(city) {
      if (PW.NO_LANE_BANK || city.kind === 'farm') return;
      city.laneKeepAt = city.laneKeepAt || 0;
      if (city.clock < city.laneKeepAt) return;
      city.laneKeepAt = city.clock + LANE_KEEP;
      city.noBank = (city.noBank || []).filter((n) => city.clock < n.until);
      const L = Math.min(city.edge.left, city.capEdge.left) + Li(8), R = Math.max(city.edge.right, city.capEdge.right) - Li(8);
      if (R - L < Li(40)) return;
      // (the baseline reaches past a seam's own width - inside a nine-wide gap the near
      // neighbours are just as deep and a short look saw nothing; and the pave spans the WHOLE
      // run - a clipped window left a cliff face mid-seam, 'too steep' where 'drop' had been)
      const base = (x) => Math.min(world.groundTop[Math.max(Li(4), x - Li(12))], world.groundTop[Math.min(world.width - Li(5), x + Li(12))]);
      for (let x = L + Li(2); x < R - Li(2); x += Li(3)) {
        // (a road tunnel's whole neighbourhood is its own: the lane-keeper's fills kept turning
        // portal approaches into steep banks and the mouths' openings into walls)
        if ((world.roadTunnels || []).some((t) => x >= t.a - 80 && x <= t.b + 80)) continue;
        if (city.noBank.some((n) => x >= n.a && x <= n.b)) continue;   // (the erased span is the crews')
        if (world.groundTop[x] - base(x) <= Li(4)) continue;
        let ra = x, rb = x;
        while (ra > L + Li(2) && world.groundTop[ra - 1] - base(ra - 1) > Li(4)) ra -= 1;
        while (rb < R - Li(2) && world.groundTop[rb + 1] - base(rb + 1) > Li(4)) rb += 1;
        if (rb - ra + 1 <= Li(120)) paveSegment(city, Math.max(L, ra - Li(20)), Math.min(R, rb + Li(20)));
        x = rb + Li(20);
      }
      // (a ONE-column crack the stride never samples: the seam between a re-seated apron
      // and the raised ground beside it stood twenty deep and one wide at 1964, seed 11 -
      // the wheels arc over cracks, but no detector sampling every third column can see
      // one. Cracks are cheap to find exactly: integer compares, stride one.)
      for (let x = L + Li(2); x < R - Li(2); x += 1) {
        const g = world.groundTop[x], target = Math.max(world.groundTop[x - 1], world.groundTop[x + 1]);
        if (g - target <= Li(12)) continue;
        if ((world.roadTunnels || []).some((t) => x >= t.a - 80 && x <= t.b + 80)) continue;
        if (city.noBank.some((n) => x >= n.a && x <= n.b)) continue;
        let bad = false;
        for (let y = target; y < Math.min(world.height - Li(2), g) && !bad; y += 1) {
          const cid = PW.get(world, x, y) & 63;
          if (cid === M.WATER || cid === M.PIPE || PW.getOwner(world, x, y) >= 60000 || (PW.getFlags(world, x, y) & FLAG.HOLLOW)) bad = true;
        }
        if (bad) continue;
        // (a gap between pieces of WRECK is no road crack: a fallen tower's heap is the rebuild
        // crews' to eat, and packing its gaps with made ground left a mound under the re-found
        // lot - heap-rebuild check 4, seed 3, once the sides grew wider against slower neutrals)
        const wreck = (cx) => { const id = PW.get(world, cx, world.groundTop[cx]) & 63; return id === M.DEBRIS || id === M.RUBBLE || id === M.RUIN || id === M.LOOSE_SOIL || id === M.LOOSE_STONE; };
        if (wreck(x - 1) || wreck(x + 1) || wreck(x)) continue;
        for (let y = target; y < g; y += 1) {
          if (PW.getOwner(world, x, y)) continue;
          PW.set(world, x, y, M.FILL | ((PW.hash2((x * SCALE_K) >> 3, (y * SCALE_K) >> 3) & 3) << 6), Q);
          PW.setLayer(world, 'deco', x, y, 0);   // (whatever stood there - a runway light - is buried)
        }
        PW.refreshGroundTop(world, x);
        if (world.surface0) world.surface0[x] = world.groundTop[x];
      }
    }
    function paveSegment(city, a, b) {
      const x0 = Math.max(Li(4), Math.min(a, b)), x1 = Math.min(world.width - Li(5), Math.max(a, b));
      if (x1 - x0 < Li(3)) return;
      // N132 extended to the LANE (N139/N154 exposed it): each lot banks up to its own floor, but
      // the seam BETWEEN two lots had no banking rule at all - over a valley the lane simply ended
      // in a hundred-row void nine cells wide, and the hull rightly halted at the brink (seed 3,
      // pw-vehicle). The lane is banked to a straight line between its shoulders before it is
      // paved: made ground the apron way, capped at MAX_FILL-deep like a bridge's embankment.
      if (!PW.NO_LANE_BANK) {
        // (NARROW seams only: a run of at most SEAM wide between solid shoulders. The first cut
        // of this rule banked whole mountain-foot valleys before their tunnels were planned and
        // buried the portals - a wide fall is the land's own, a bridge's or a tunnel's job.)
        const SEAM = L(120);   // (wide enough for a portal-approach depression laneKeep hands over)
        // The gate is LOCATION, not material: the lane is the city's own span, so seams are
        // banked only strictly INSIDE its edges - never past them, where mountain notches and
        // future portals live. (Material couldn't tell: the city's own banking wears grass.)
        const inCity = (x) => x > Math.min(city.edge.left, city.capEdge.left) + Li(8) && x < Math.max(city.edge.right, city.capEdge.right) - Li(8);
        const seamTop = (x) => world.groundTop[Math.max(Li(4), Math.min(world.width - Li(5), x))];
        let run = null;
        const runs = [];
        for (let x = x0; x <= x1 + 1; x += 1) {
          const deep = x <= x1 && seamTop(x) - Math.min(seamTop(x0 - Li(2)), seamTop(x1 + Li(2))) > Li(4) && inCity(x);
          if (deep) { if (!run) run = [x, x]; else run[1] = x; } else if (run) { runs.push(run); run = null; }
        }
        for (const [ra, rb] of runs) {
          if (rb - ra + 1 > SEAM) continue;
          if (!inCity(ra - 1) || !inCity(rb + 1)) continue;
          const shA = seamTop(ra - 1), shB = seamTop(rb + 1);
          // (the bank is a LANE, so it keeps to the grade a hull CLIMBS, not what it survives
          // going down: a rise taller than a tank's stride (PW.tanks.STEP) climbs only at
          // MAX_SLOPE or less, and the straight line between far-apart shoulders laid 45
          // degrees - taken downhill, a wall uphill. Two thirds of the climb grade keeps a
          // margin. Shoulders past the straight line's capacity - a lot's high terrace over
          // a valley, seeds 3 and 11 - get ONE ramp off the HIGH shoulder, run on past the
          // seam's far edge until it meets the land: an embankment ends in a ramp, never in
          // a plateau's new cliff.)
          // (fixed, not read from PW.tanks: troopers walk these lanes too, and a raised tank climb
          // must not steepen every bank the city lays)
          const TK = { MAX_SLOPE: 43, STEP: L(22) };
          const MAXG = Math.tan((TK.MAX_SLOPE * Math.PI) / 180) * 0.72;
          const span = Math.max(1, rb - ra);
          // (the bank stays off what is not the LANE's: a FIELD keeps its crop - fields and
          // roads never share ground - and a building's footprint keeps its own floor and
          // mounds - each lot banks up to its floor itself, and a ramp that filled ACROSS a
          // lot left five thousand cells of made ground on a heap-rebuild's lot, seed 11.
          // A run punctured by a body fills either side of it; a ramp ENDS at one.)
          // (the FIELD flag rides the crop's own row, which sits a cell or two off groundTop
          // where the land steps - a single-row read left the same three boundary cells
          // shared on every seed, every matrix)
          const fieldAt = (x) => {
            const q = Math.max(Li(4), Math.min(world.width - Li(5), x)), g = seamTop(q);
            for (let yy = Math.max(Li(2), g - Li(2)); yy <= Math.min(world.height - Li(2), g + Li(2)); yy += 1) if (PW.getFlags(world, q, yy) & FLAG.FIELD) return true;
            return false;
          };
          // (and a HEAP is not the lane's either: a collapse's wreck and rubble belong to the
          // crews' rebuild - banks laid into a heap mid-cycle left thirteen thousand cells of
          // made ground on the lot, the come-down landed ninety rows high, and a line buried
          // under such a bank re-laid itself across seed 11's bore)
          const heapish = (x) => {
            const g = seamTop(x);
            for (let y = Math.max(2, g - Li(2)); y < Math.min(world.height - 2, g + Li(8)); y += 1) {
              const cid = PW.get(world, x, y) & 63;
              // (a heap's top is mostly LOOSE ground and debris - rubble and wreck alone
              // missed it, and thirteen thousand cells of bank landed on the lot anyway)
              if (cid === M.RUBBLE || cid === M.WRECK || cid === M.DEBRIS || cid === M.LOOSE_SOIL || cid === M.LOOSE_STONE) return true;
            }
            return false;
          };
          // (a REBUILDING building gets a wide berth, ±8 past its body: the keeper paved
          // road bed at the natural line beside a blown tower's feet - just outside the old
          // ±2 - and the come-down chased ninety rows past its first ground onto that bed,
          // seed 11's heap scenario. A standing tower keeps the tight margin: its street
          // runs to its works.)
          const berth = (b) => (b.ruined || b.underConstruction || (b.health ?? 1) < 0.97) ? Li(8) : Li(2);
          const offLane = (x) => fieldAt(x) || fieldAt(x - Li(2)) || fieldAt(x + Li(2)) || heapish(x)
            || (city.noBank || []).some((n) => city.clock < n.until && x >= n.a && x <= n.b)
            || (world.buildings || []).some((b) => b && b.body && x >= b.body.left - berth(b) && x <= b.body.right + berth(b))
            || (world.buildings || []).some((b) => b && b.type === 'farm' && b.works && x >= b.works[0] - Li(2) && x <= b.works[1] + Li(2));   // (a farm's WORKS, not its barn's body: the street-under-a-farm columns were the yard)
          const cols = [];
          if (Math.abs(shB - shA) <= Math.max(TK.STEP, MAXG * span)) {
            for (let x = ra; x <= rb; x += 1) { if (!offLane(x)) cols.push([x, Math.round(shA + (shB - shA) * ((x - ra) / span))]); }
          } else {
            const d = shA <= shB ? 1 : -1;   // (downhill: away from the high shoulder)
            const sx = d > 0 ? ra : rb, sy = d > 0 ? shA : shB;
            for (let x = sx, j = 0; inCity(x); x += d, j += 1) {
              if ((world.roadTunnels || []).some((q) => x >= q.a - 80 && x <= q.b + 80)) break;   // (the mouth's ±80, as the detector keeps - a ramp stopped at 30 buried seed 3's b approach, its loose fill settling over the mouth)
              if ((PW.get(world, x, seamTop(x)) & 63) === M.WATER) break;
              if (offLane(x)) break;
              const t = sy + Math.round(MAXG * j);
              if (seamTop(x) <= t) { if (j > span + Li(20)) break; continue; }
              cols.push([x, t]);
            }
          }
          // (a column AT or ABOVE its line is simply not in cols - it must not veto the rest:
          // beside a lot's terrace the border columns always touch the line, and that veto left
          // seed 3's valley seam refused on every pass while the hull stood at the brink. And
          // only WATER and a true void veto now: the seams between lots are peppered with owned
          // cells - weld beams and ties, which live OUTSIDE a lot's box by design, footing
          // ledges, even owned AIR a re-seat left behind - and one such cell refused every bank
          // on seed 11. A structure's cell is kept as it stands; the bank fills the air around
          // it, as an embankment buries a tie.)
          let ok = cols.length > 0;
          for (const [x, target] of cols) {
            const g = seamTop(x);
            // (60, not the road's 200: the lane's bank is a lane's, and at 200 the ramp
            // legally raised ninety-row terrace walls mid-city - lots then SEATED on them,
            // a tower stood ninety rows over its natural ground before seed 11's heap
            // scenario even acted, and a pipe riser threaded one such wall by the s11 lane.
            // A deeper fall is the land's own, a bridge's or a tunnel's job.)
            if (g - target > Li(60)) ok = false;
            if ((world.roadTunnels || []).some((t) => x >= t.a - 80 && x <= t.b + 80)) ok = false;   // (±80: one margin for detector and fill alike)
            // (and the BUNDLE vetoes as it always did - 'never dug nor banked over': a bank
            // over the supply line sends the line re-laying itself, and on seed 3 the re-laid
            // line crossed the road tunnel's bore above its road - 0 rows clear, five checks
            // down, NO_LANE_BANK:1 restoring all eighteen. Building-owned cells stay
            // fill-around; the line's own cells and lanes stay untouchable.)
            for (let y = target; y < Math.min(world.height - 2, g + Li(4)) && ok; y += 1) {
              const cid = PW.get(world, x, y) & 63;
              if (cid === M.WATER && y < g) ok = false;
              if (PW.getOwner(world, x, y) >= 60000 || cid === M.PIPE || (PW.getFlags(world, x, y) & FLAG.HOLLOW)) ok = false;
            }
          }
          if (!ok) continue;
          for (const [x, target] of cols) {
            const g = seamTop(x);
            for (let y = target; y < g; y += 1) {
              if (PW.getOwner(world, x, y)) continue;   // (kept as it stands, the bank around it)
              // (MADE GROUND, the apron way - the first cut filled with grass and soil, and
              // every street paved over it stood baseless: town streets stand on a base
              // course and sub-base, and the sub-base is the bank's own body)
              PW.set(world, x, y, M.FILL | ((PW.hash2((x * SCALE_K) >> 3, (y * SCALE_K) >> 3) & 3) << 6), Q);
              PW.setLayer(world, 'deco', x, y, 0);   // (whatever stood there - a runway light - is buried)
            }
            PW.refreshGroundTop(world, x);
            if (world.surface0) world.surface0[x] = world.groundTop[x];
          }
          // (NO pipes.heal here: a line buried by the bank stays as it lies. The heal call
          // that eraseLot makes is a LOCAL backfill of its own bore columns; made from the
          // lane it re-laid the whole line, and on seed 3 the rebuilt line crossed the road
          // tunnel's bore ABOVE its road and walled it - 0 rows clear, pipe over the road.)
        }
      }
      ST.paveStreet(world, x0, x1, (x) => {
        const g = world.groundTop[x];
        if (PW.getOwner(world, x, g) || PW.getOwner(world, x, g - 1)) return null;
        if ((PW.get(world, x, g) & 63) === M.WATER) return null;
        // (±2 columns AND ±2 rows: the crop's margin, and the FIELD flag rides the crop's
        // own row, a cell or two off groundTop where the land steps)
        for (let d = -Li(2); d <= Li(2); d += 1) {
          const q = Math.max(4, Math.min(world.width - 5, x + d)), qg = world.groundTop[q];
          for (let yy = Math.max(2, qg - Li(2)); yy <= Math.min(world.height - 2, qg + Li(2)); yy += 1) {
            if (PW.getFlags(world, q, yy) & FLAG.FIELD) return null;
          }
        }
        // (a farm's WORKS are the farm's: no street under the yard)
        for (const b of world.buildings) {
          if (b && b.type === 'farm' && b.works && x >= b.works[0] - Li(2) && x <= b.works[1] + Li(2)) return null;
        }
        if ((city.noBank || []).some((n) => city.clock < n.until && x >= n.a && x <= n.b)) return null;
        // (never pave a HEAP: a road crust laid over a collapse's loose mound reads as made
        // ground, the courses then fill beneath it, and the re-seat took the crust for its
        // ground - the tower came down ninety rows high on seed 11, the heap never eaten)
        for (let y = Math.max(2, g - Li(2)); y < Math.min(world.height - 2, g + Li(8)); y += 1) {
          const hid = PW.get(world, x, y) & 63;
          if (hid === M.RUBBLE || hid === M.WRECK || hid === M.DEBRIS || hid === M.LOOSE_SOIL || hid === M.LOOSE_STONE) return null;
        }
        // (N139 exposed: inside a gate hall, a few solid rows a re-seat left behind read as the
        // ground - paving them hung a ROAD-flagged shelf three cells over the hall floor, and a
        // road-following hull routed onto it and dead-ended against the pier, "no room". A street
        // is never paved in the air of a hall: mid-body, above the building's floor, no road.)
        for (const b of world.buildings) {
          if (!b || !b.body) continue;
          // (the rebuild's wide berth, as the bank keeps it: no road bed laid at a blown
          // tower's feet for its come-down to land on)
          if ((b.ruined || b.underConstruction || (b.health ?? 1) < 0.97) && x >= b.body.left - Li(8) && x <= b.body.right + Li(8)) return null;
          if (x < b.body.left || x > b.body.right) continue;
          if (g < PW.foundations.floorLineAt(b, x) - Li(2)) return null;
        }
        return g;
      }, () => city.style);
      for (let x = x0; x <= x1; x += 1) PW.refreshGroundTop(world, x);
      // (three layers, plan 5: the grown town's ground coat - the exposed natural surface beside
      // the lane skins over in the style's concrete; the land's shape is untouched)
      if (ST.urbanSkin) ST.urbanSkin(world, x0, x1, () => city.style);
      // (the courses under the paving: a repave over regrown or heaped ground lays its own
      // base course and sub-base - town streets stand on them, and a lane re-paved by the
      // keeper stood on bare soil, 95 of 129 columns uncoursed on seed 7. Owned cells, the
      // bundle and water stay as they are; only the natural band under the road turns.)
      for (let x = x0; x <= x1; x += 1) {
        const g = world.groundTop[x];
        if (!(PW.getFlags(world, x, g) & FLAG.ROAD)) continue;
        for (let y = g + Li(4); y < Math.min(world.height - 2, g + Li(11)); y += 1) {
          const cid = PW.get(world, x, y) & 63;
          if (PW.getOwner(world, x, y) || cid === M.FILL || cid === M.WATER || cid === M.PIPE || (PW.getFlags(world, x, y) & FLAG.HOLLOW)) continue;
          PW.set(world, x, y, M.FILL | ((PW.hash2((x * SCALE_K) >> 3, (y * SCALE_K) >> 3) & 3) << 6), Q);
        }
      }
    }

    // A bridge across a water barrier. A farm's lesser bridge is a plank deck on slim timber
    // piers (N46, weaker than the main ones); a capital's main bridge is a steel deck on pillars.
    // N136 (the user's, 2026-11-24): a bridge is the world's, not its town's. The towns raise them as
    // they level (the neutral towns too, levelled through a match); two mini cores stand on the banks
    // at its ends and build it - its deck laid out from both ends, a few columns a step, till they meet.
    // A town that falls leaves its bridge standing; a bridge broken (blown, snapped) is laid again by
    // its mini cores while a town stands beside it - any town or seed next to it, of any side, with no
    // level asked when a bridge is already there. With both mini cores gone, a town beside it sets
    // new ones down.
    const BRIDGE_COLS = Li(6), BRIDGE_NEAR = L(500), MINI_W = Li(7), MINI_H = Li(10);
    const DECK_GRADE = 1;   // rows a column a deck climbs between banks of different heights (45 degrees)
    const deckRowAt = (br, x) => (br.ys ? br.ys[Math.max(0, Math.min(br.ys.length - 1, x - br.x0))] : br.y);
    const deckLow = (br) => (br.ys ? Math.max(...br.ys) : br.y);   // (the deck's lowest row: br.y is its highest)
    // (a bank's height past a deck's end at x, outward `out`: the highest ground a few cells on - the
    // water's edge right at the end is often a low beach under a steep bank, s3's second left lake)
    const bankTop = (x, out) => {
      let top = Infinity;
      for (let k = Li(2); k <= Li(14); k += 1) top = Math.min(top, world.groundTop[Math.max(0, Math.min(world.width - 1, x + out * k))]);
      return top;
    };
    const PILE_MAX = Li(160);   // rows a pier's leg is driven on through a loose bed to firm ground
    const bridgeWorks = () => world.bridgeWorks || (world.bridgeWorks = []);
    const bridgeAt = (b) => bridgeWorks().find((br) => Math.abs(br.x0 - (b.x0 - Li(2))) < Li(8) && Math.abs(br.x1 - (b.x1 + Li(2))) < Li(8)) || null;
    // (an ORB core's crossing row. A bunker with a PIT: UNDER the pit's floor - ground + pit.depth + Li(2) - the one formula PS's
    // layTapFor and threadY read too, so the tap and the line meet (PS's cell dump, 12-21: the old row, core.y + radius + Li(4),
    // landed 3-5 rows INSIDE the pit's open space, the trunk climbing to it in a V that the pit drew over - the main pipe seen
    // stopping at both pit walls, the user's report 1). An orb without a pit keeps the old row.)
    // (PS's measure, 12-21: with +Li(2) the casing's shoulders - three rows over the core's row - still reached inside the pit; +Li(6)
    // clears it. The MAX of the two rows, never shallower than the old: the one formula PS's layTapFor and threadY take)
    const orbBedRow = (core, rec) => Math.max(Math.round(core.y + Math.max(3, Math.round(core.radius || Li(10))) + Li(4)),
      rec && rec.pit && rec.ground !== undefined ? Math.round(rec.ground + rec.pit.depth + Li(6)) : -Infinity);
    // (the user's 12-21, report 1 - a visual disconnect UNDER the main bunker core: the orb threaded at its pit floor's row
    // while the trunk already ran a few rows deeper, so snapToCores stepped the line up to a short plateau under the orb with
    // a 45-degree ramp either side - a staircase of lanes that read as a second line split off the main pipe, the intake
    // riser landing on the west ramp. Where a line of the side already passes under the pit within reach, the orb threads at
    // THAT row: no step, the black bore runs straight through under the core)
    // (an orb's plateau on the line spans its PIT, so the line's ramps fall at the pit walls, not under the bunker's open floor;
    // read by pw-pipes' snapToCores as core.span - PS's two lines, 12-21)
    const orbSpan = (rec) => (rec && rec.pit ? Math.max(Li(20), Math.round((rec.pit.right - rec.pit.left) / 2)) : undefined);
    const threadRowForOrb = (core, side, rec) => {
      const bed = orbBedRow(core, rec), P = world.pipes;
      const line = P && P.lines ? P.lines.find((l) => l.side === side && l.ys && l.x0 <= core.x && l.x1 >= core.x) : null;
      if (!line) return bed;
      const half = ((P.BORE || 5) >> 1);
      const row = line.ys[core.x - line.x0] + half;
      return Math.abs(row - bed) <= Li(16) ? row : bed;
    };
    function bridge(city, b, strong) {
      const have = bridgeAt(b);
      if (have) { if (!city.bridges.includes(have)) city.bridges.push(have); return have; }
      // (over the water, never in it: read off the ground as it stands at both banks and the water's
      // own surface at the middle - surf()'s smoothed line dips into a lake's bowl, and laid by it a
      // deck went down 25 rows under the surface, the lake flowing through its gaps and its legs)
      const gt = (x) => world.groundTop[Math.max(0, Math.min(world.width - 1, x))];
      // (the deck's underside two rows clear of the water)
      const rows = strong ? Li(4) : Li(2);
      const clear = gt((b.x0 + b.x1) >> 1) - rows - Li(10);
      // THE DECK FOLLOWS ITS BANKS (PS's round-2 trace, 12-14: laid flat at the higher bank's height, a
      // bridge between banks of different heights ended in mid-air 60 rows over the lower shore, and
      // the men who crossed stood stranded at its end - s3's left lake). Each end is laid at its own
      // bank (never lower than the water's clearance), and the deck climbs from the lower end toward
      // the higher at DECK_GRADE rows a column - a grade hulls and men both take - level once it meets
      // the higher bank's height. What the span is too short to climb is a face at the high end: a
      // ladderway up it once the deck stands (men only).
      const yL = Math.min(bankTop(b.x0, -1), clear) - Li(2), yR = Math.min(bankTop(b.x1, 1), clear) - Li(2);
      const n = b.x1 - b.x0 + Li(2) * 2 + 1;
      const ys = new Int32Array(n);
      for (let i = 0; i < n; i += 1) ys[i] = yL > yR ? Math.max(yR, Math.round(yL - i * DECK_GRADE)) : Math.max(yL, Math.round(yR - (n - 1 - i) * DECK_GRADE));
      const deckTop = Math.min(yL, yR);
      const br = { x0: b.x0 - Li(2), x1: b.x1 + Li(2), y: deckTop, ys, rows, strong, piers: [], legGap: strong ? Li(5) : Li(4), sag: 0,
        laid: new Uint8Array(n), built: false, cores: [] };
      bridgeWorks().push(br);
      city.bridges.push(br);
      plantMiniCores(br);
      note(city, strong ? 'a main bridge begins: its mini cores raise it from both banks' : 'a lesser bridge begins from both banks');
      return br;
    }
    // THE USER'S 12-13 LAKE RULING (WGM's half): the armies cross deep water by BRIDGES or on tanks -
    // a trooper redirects over a built bridge on or near his way (PS's planner reads bridgesBuilt), and
    // the computer may ASK for one where its way meets water too deep to wade (requestBridge): a main
    // bridge over the water barrier at x, raised by its two bank mini cores as any town's bridge, paid
    // from the purse of one of the side's cities standing within a bridge's reach of it. A bridge is
    // the world's (N136): asked again, the standing one is answered.
    function requestBridge(side, x) {
      const b = barrierIn(Math.round(x) - Li(4), Math.round(x) + Li(4));
      if (!b || b.kind !== 'water') return { ok: false, note: 'no water there' };
      const have = bridgeAt(b);
      if (have) return { ok: true, bridge: have, note: have.built ? 'a bridge stands there' : 'a bridge is going up there' };
      // (an army's ask is the ARMY's, standing at the water: any living city of the side pays for it, the
      // nearest, its military bases among them, and stands as the bridge's town while it is raised (br.by).
      // Twice a town's reach was still short - s7's left base stood 730 from the lake its army met,
      // PS's round 2 at 7298123)
      const near = cities.filter((c) => c.faction === side && !c.fallen && c.edge);
      const city = near.sort((p, q) => Math.abs(p.x - x) - Math.abs(q.x - x))[0];
      if (!city) return { ok: false, note: 'no town of yours near enough to raise it' };
      if (!pay(city, 'lot')) return { ok: false, note: shortNote(city) };
      const br = bridge(city, b, true);
      br.by = city.id;
      return { ok: true, bridge: br, note: 'a main bridge begins' };
    }
    // (the bridges a planner may use: complete decks only - one still going up is a dead end)
    // (y: the deck's highest row; a deck between banks of different heights climbs - yAt(x) is its
    // row over column x, ends its two end rows)
    const bridgesBuilt = () => bridgeWorks().filter((br) => br.built && !br.broken).map((br) => ({ x0: br.x0, x1: br.x1, y: br.y,
      ends: [deckRowAt(br, br.x0), deckRowAt(br, br.x1)], yAt: (x) => deckRowAt(br, x) }));
    // The two mini cores on the banks: a steel cradle with the core's glow, on the ground at each end.
    function plantMiniCores(br) {
      br.cores = [];
      for (const dir of [-1, 1]) br.cores.push(plantMiniCore(br, dir));
      clearSimAround(br.x0 - Li(20), br.y - Li(20), br.x1 + Li(20), deckLow(br) + Li(20));
    }
    // (one cradle, on the bank the core's dir points to - the pair's planting, and a dead core's replanting on its own (fix A, 12-24))
    function plantMiniCore(br, dir) {
      // (set back past the approach ramp's foot where a deck end will stand over its bank - the ramp comes down at
      // DECK_GRADE, one column a row - so the cradle never stands in the hulls' way up: seed 2's west cradle sat exactly
      // where the ramp landed, 12-20)
      const setBack = (xe, out) => { const top = bankTop(xe, out), row = deckRowAt(br, xe); return Math.max(0, top - row) + Li(2); };
      {
        const x = dir < 0 ? br.x0 - Li(12) - setBack(br.x0, -1) : br.x1 + Li(12) + setBack(br.x1, 1);
        const g = world.groundTop[Math.max(0, Math.min(world.width - 1, x))];
        const cells = [];
        for (let h = 1; h <= MINI_H; h += 1) for (let dx = -Li(3); dx <= Li(3); dx += 1) {
          const cx = x + dx, cy = g - h;
          if ((PW.get(world, cx, cy) & 63) !== M.AIR) continue;
          const glow = Math.abs(dx) <= 1 && h >= Li(4) && h <= Li(7), edge = Math.abs(dx) === Li(3) || h === MINI_H;
          PW.set(world, cx, cy, M.STEEL, Q);
          PW.setLayer(world, 'paint', cx, cy, PW.abgr ? PW.abgr(...(glow ? [96, 214, 236] : edge ? [110, 114, 120] : [64, 68, 74]), 255) : 0);
          cells.push(cy * world.width + cx);
        }
        return { x, y: g - 1, cells, dir };
      }
    }
    const coreAlive = (k) => k.cells.length > 0 && k.cells.filter((i) => (world.mat[i] & 63) === M.STEEL).length >= k.cells.length * 0.5;
    // The deck over column x: still there?
    const deckHeld = (br, x) => {
      const y = deckRowAt(br, x) + (br.off ? br.off[x - br.x0] : 0);
      const id = PW.get(world, x, y) & 63;
      // (a flag alone is no deck: a blast leaves the cell air with its flag still set)
      if ((PW.getFlags(world, x, y) & FLAG.BRIDGE) && id !== M.AIR && id !== M.WATER) return true;
      return id !== M.AIR && id !== M.WATER && PW.mat.phase[id] >= PW.PHASE.POWDER;   // (the bank itself at its ends)
    };
    // Build and mend: each step the mini cores lay a few more columns from each end of what is missing.
    function stepBridgeWorks() {
      for (const br of bridgeWorks()) {
        const nearCity = cities.find((c) => !c.fallen && Math.min(Math.abs(c.edge.left - br.x1), Math.abs(c.edge.right - br.x0),
          Math.abs(c.x - br.x0), Math.abs(c.x - br.x1)) < BRIDGE_NEAR + (c.edge.right - c.edge.left) / 2)
          || (br.by && cities.find((c) => c.id === br.by && !c.fallen));   // (an army's ask: the town that paid raises it)
        const near = !!nearCity;
        // (a neutral town's crews lay and mend at the neutral pace: a step only every 1/pace)
        if (nearCity && paceOf(nearCity) < 1) {
          br.paceAcc = (br.paceAcc || 0) + paceOf(nearCity);
          if (br.paceAcc < 1 && !br.built) continue;
          if (br.paceAcc >= 1) br.paceAcc -= 1;
        }
        if (br.built) {
          // (a standing bridge: broken somewhere along it?)
          let gap = false;
          for (let x = br.x0; x <= br.x1 && !gap; x += Li(3)) if (!deckHeld(br, x)) gap = true;
          if (!gap) continue;
          br.built = false; br.broken = true; br.dead = false; br.sag = 0;
          for (let x = br.x0; x <= br.x1; x += 1) br.laid[x - br.x0] = deckHeld(br, x) ? 1 : 0;
          br.off = null;
        }
        if (!near) continue;   // (no town beside it: it waits, broken or half built)
        // (Q18: nor while debris moves over the span - laying and mending wait for the calm)
        // (MENDED WHERE IT IS WORKED - the Checklist's lake decision, 12-22: the calm is read over the columns each end's crew lays
        // next, not over the whole span. s11's lake bridge, 1,240 columns with an army at each end, broke at minute 15 and never
        // stood calm end to end again: it lay broken over the lake the armies stood either side of. PW.BRIDGE_MEND_LOCAL = false:
        // the whole span's calm, as before)
        const local = PW.BRIDGE_MEND_LOCAL !== false;
        if (!local && !calmDeck(br, br.x0, br.x1)) { br.waiting = 'debris'; continue; }
        br.waiting = null;
        let alive = br.cores.filter(coreAlive);
        if (!alive.length) { plantMiniCores(br); continue; }
        // (FIX A, 12-24 - PW.BRIDGE_CORE_REPLANT: a dead core beside a living one is replanted on its own, once a look (5 s) - the pair
        // was replanted only when BOTH were dead, and s11's lake bridge lay frozen at 351 of 745 columns for twenty minutes with a 29%
        // west core and a whole east one, the west gate open the while. = false: as before)
        if (PW.BRIDGE_CORE_REPLANT !== false && alive.length < br.cores.length && (world.tick || 0) >= (br.replantAt || 0)) {
          br.replantAt = (world.tick || 0) + 300;
          br.cores = br.cores.map((k) => (coreAlive(k) ? k : plantMiniCore(br, k.dir)));
          br.replanted = (br.replanted || 0) + 1;
          alive = br.cores.filter(coreAlive);
        }
        // from each living core's end inward, the first missing columns
        const relaid = [];   // (the columns laid this sweep - the completion pass works on these alone)
        for (const k of alive) {
          let n = 0;
          const from = k.dir < 0 ? br.x0 : br.x1, step = k.dir < 0 ? 1 : -1;
          if (local) {
            let first = from;
            while (first >= br.x0 && first <= br.x1 && br.laid[first - br.x0]) first += step;
            const a = Math.min(first, first + step * BRIDGE_COLS), b = Math.max(first, first + step * BRIDGE_COLS);
            if (first >= br.x0 && first <= br.x1 && !calmDeck(br, a - Li(10), b + Li(10))) { br.waiting = 'debris'; continue; }
          }
          for (let x = from; x >= br.x0 && x <= br.x1 && n < BRIDGE_COLS; x += step) {
            if (br.laid[x - br.x0]) continue;
            layBridgeColumn(br, x);
            br.laid[x - br.x0] = 1; relaid.push(x);
            n += 1;
          }
        }
        // (FIX C, 12-24 - PW.BRIDGE_REDRIVE: a pier whose legs lost their footing is RE-DRIVEN at the mend, once a look - the legs laid
        // again down through the loose bed to firm ground (layBridgeColumn's pile, PILE_MAX) - before the deck is completed. Without it
        // the mend relaid the deck over a footless span and the finished deck sagged, snapped and was relaid round and round: s7's
        // 11,338..12,031 fourteen minutes with both gates open (laid 681>683>680>670>691...), the sandbox scene 3 snaps and 7
        // completions in 150 s with two adjacent piers on sand. A pier that still finds no footing is left as today. = false: as before)
        if (PW.BRIDGE_REDRIVE !== false && br.piers && br.piers.length && (world.tick || 0) >= (br.redriveAt || 0)) {
          br.redriveAt = (world.tick || 0) + 300;
          for (const px of br.piers) if (!pierHolds(br, px)) { layBridgeColumn(br, px, { redrive: true }); br.redriven = (br.redriven || 0) + 1; }
        }
        if (br.laid.every(Boolean)) {
          br.built = true; br.broken = false;
          // (the completion pass is INCREMENTAL (#8, 12-22): a deck hit in battle and relaid every sweep ran the whole pass each
          // time - groundTop refreshed across the 700 columns of the lake bridge and the ladder, abutment and ramp work redone -
          // 170-280 ms a tick while the armies fought over it. Now only the columns laid this sweep are refreshed, and the end
          // work runs once, or again only when a column within reach of an end was relaid)
          for (const x of relaid) for (let dx = -1; dx <= 1; dx += 1) PW.refreshGroundTop(world, x + dx);
          const END_REACH = Li(14), endWork = !br.finishedAt || relaid.some((x) => x <= br.x0 + END_REACH || x >= br.x1 - END_REACH);
          br.finishedAt = world.tick || 0;
          if (endWork) {
          // (a bank's face ladder laid before the deck came across its foot stops at the deck now: its
          // rungs in and under the deck are taken off - s3's 4171 led into the bay under it, 12-15)
          for (let x = br.x0 - Li(3); x <= br.x1 + Li(3); x += 1) {
            const dr = deckRowAt(br, Math.max(br.x0, Math.min(br.x1, x)));
            for (let y = dr; y <= deckLow(br) + Li(24); y += 1) if (PW.getFlags(world, x, y) & FLAG.LADDER) PW.setFlag(world, x, y, FLAG.LADDER, false);
          }
          // (what the deck could not meet at an end: a ladderway between it and its bank - up the bank's
          // face from the deck's end where the deck ends under the bank (a span too short to climb), or
          // down from the deck to the bank where it stands over it (the water's clearance held it up))
          for (const [xe, out] of [[br.x0, -1], [br.x1, 1]]) {
            const top = bankTop(xe, out), row = deckRowAt(br, xe), dy = row - top;
            // (a deck level with its bank but SHORT of it - open columns down to the water between its
            // end and the bank's face: s3's east end at 3832 stopped 4 columns off a plate's deck at 861,
            // the men at the end over a gap to the beach, 12-16 - is carried on to the face, an abutment
            // at its own level; a step up or down onto the bank stays a step)
            if (Math.abs(dy) <= Li(6)) {
              for (let k = 1; k <= Li(14); k += 1) {
                const x = xe + out * k;
                if (world.groundTop[x] <= row + Li(2)) break;   // the bank
                for (let y = row; y <= row + Li(2); y += 1) if ((PW.get(world, x, y) & 63) === M.AIR && !inAnyBody(x, y)) PW.set(world, x, y, M.FOUNDATION, { quiet: true });
                PW.refreshGroundTop(world, x);
              }
            }
            if (dy > Li(6)) {
              // (the ladder stands AT THE BANK'S FACE, the deck carried on to it as an abutment: at the
              // deck's own end a gap of open columns lay between it and the bank - s3's west end at 4173,
              // the bank's edge at 4170 - and men off the bank took a face ladder at 4171 down past the
              // deck into the bay under it, 12-15. Two columns, the face's and the next: a man on a
              // ladder spans his column and the one beside it.)
              // (the face: the last open column outward from the deck's end that is still as deep as the deck)
              let faceX = xe;
              for (let k = 1; k <= Li(14); k += 1) { const x = xe + out * k; if (world.groundTop[x] > row - Li(4)) faceX = x; else break; }
              for (let x = faceX; x !== xe; x -= out) {
                for (let y = row; y <= row + Li(2); y += 1) if ((PW.get(world, x, y) & 63) === M.AIR && !inAnyBody(x, y)) PW.set(world, x, y, M.FOUNDATION, { quiet: true });
                PW.refreshGroundTop(world, x);
              }
              for (const lx of [faceX, faceX - out]) {
                for (let y = top - Li(6); y < row; y += 1) if ((PW.get(world, lx, y) & 63) === M.AIR && !inAnyBody(lx, y)) PW.setFlag(world, lx, y, FLAG.LADDER);
              }
              br.ladder = (br.ladder || 0) + dy;
            } else if (dy < -Li(6)) {
              // (12-20, the user's "bridges block tanks": a deck end held up over the water's clearance stood 8 rows over
              // a low shore and 5 columns out over the water (seed 2's west end at 3480), a ladder its only way up - men
              // climbed, the hulls wading at the shore drove on into the lake under it. An APPROACH RAMP instead: the
              // deck carried on landward - level over the water to the shore, then down at DECK_GRADE to the bank's own
              // ground, solid fill beneath it on land - an abutment a hull drives up. Never into anyone's body; where the
              // ramp cannot be laid the ladder stands as before)
              let ramp = 0;
              {
                const plank = [[126, 96, 58], [110, 84, 50], [96, 72, 44]], steel = [[96, 100, 106], [84, 88, 94], [70, 74, 80]];
                let y = row, onLand = false, blocked = false, x0r = xe, x1r = xe;
                for (let k = 1; k <= Li(160); k += 1) {
                  const x = xe + out * k;
                  if (x < 2 || x >= world.width - 2) break;
                  const g = world.groundTop[x];
                  // (the shore: the top is land - or SHALLOW water, a sheet a few rows deep over the beach (seed 2's west
                  // shore lay under one row of the lake): the ramp lands one row over that surface, where a hull wades)
                  let land = (PW.get(world, x, g) & 63) !== M.WATER;
                  if (!land) { let bed = g; while (bed < g + Li(6) && (PW.get(world, x, bed) & 63) === M.WATER) bed += 1; land = bed - g <= Li(3) && (PW.get(world, x, bed) & 63) !== M.AIR; }
                  if (land) onLand = true;
                  else if (!onLand && k > Li(16)) { blocked = true; break; }   // (no shore within reach: no deck strung out over deep water)
                  if (onLand) y = Math.min(y + DECK_GRADE, g - 1);
                  if (onLand && y >= g - 1) break;   // (flush with the ground: the ramp has landed)
                  if (inAnyBody(x, y) || inAnyBody(x, y + br.rows - 1)) { blocked = true; break; }
                  for (let r = 0; r < br.rows; r += 1) {
                    const yy = y + r, id = PW.get(world, x, yy) & 63;
                    if (id !== M.AIR) continue;   // (the water is never written over: the deck here runs in the air above it)
                    PW.set(world, x, yy, (br.strong ? M.BRIDGE : M.WOOD) | ((PW.hash2(x, yy) & 3) << 6), { quiet: true });
                    const c = br.strong ? steel[Math.min(2, r + 1)] : plank[PW.hash2(x, r) % 3];
                    PW.setLayer(world, 'paint', x, yy, PW.abgr ? PW.abgr(c[0], c[1], c[2], 255) : 0);
                    PW.setFlag(world, x, yy, FLAG.BRIDGE);
                    ramp += 1;
                  }
                  if (onLand) for (let yy = y + br.rows; yy < g; yy += 1) if ((PW.get(world, x, yy) & 63) === M.AIR && !inAnyBody(x, yy)) PW.set(world, x, yy, M.FOUNDATION, { quiet: true });
                  x0r = Math.min(x0r, x); x1r = Math.max(x1r, x);
                  PW.refreshGroundTop(world, x);
                }
                if (blocked) { ramp = 0; }
                else if (ramp && PW.plates && PW.plates.liftMen) PW.plates.liftMen(world, x0r, x1r);
                if (ramp) br.ramp = (br.ramp || 0) + ramp;
              }
              // (two columns, the deck's next and the one beyond: a man on a ladder spans his column and
              // the one west of it, and at an EAST end the column west of the first is the deck's own end
              // and its pier - s3's east end at 3832, 50 rows over the bank, held no one, 12-16)
              if (!ramp) for (const lx of [xe + out, xe + 2 * out]) {
                for (let y = row - Li(6); y < world.groundTop[lx]; y += 1) if ((PW.get(world, lx, y) & 63) === M.AIR && !inAnyBody(lx, y)) PW.setFlag(world, lx, y, FLAG.LADDER);
              }
              br.ladder = (br.ladder || 0) - dy;
            }
          }
          clearSimAround(br.x0 - Li(4), br.y - Li(4), br.x1 + Li(4), deckLow(br) + Li(60));
          }
        }
      }
    }
    function layBridgeColumn(br, x, opts = {}) {
      const b = { x0: br.x0 + Li(2), x1: br.x1 - Li(2) }, strong = br.strong, deckTop = deckRowAt(br, x), rows = br.rows, legGap = br.legGap, piers = br.piers;
      // (piers a third as often as they were: each leg displaces the lake it stands in - water kept,
      // never deleted (N153) - and over a wide, deep lake 18 apart they raised it 14 rows over the
      // deck; at these spans the deck still holds with one pier lost (SAG_SPAN))
      const SPREAD = SCALE_K === 1 ? 1 : 1.5;   // (the user's: at the rescale fewer, thicker legs, further apart)
      const pierEvery = strong ? Li(54 * SPREAD) : Li(34 * SPREAD);
      const plank = [[126, 96, 58], [110, 84, 50], [96, 72, 44]];
      const steel = [[96, 100, 106], [84, 88, 94], [70, 74, 80]];
      // (a deck or leg cell laid where the lake stands displaces its water - never deleted: PS found
      // the old write losing 5,375 cells in a tick on seed 7's end lake. The water is poured back on
      // the lake's surface in the open water beside the pier once the column is laid - a drop sent up
      // from inside a leg came down into the leg cells above it and turned the leg back to water.)
      let spill = 0;
      // (and a cell that was water is written loud, not quiet: the water's own book-keeping must
      // hear that it is gone - written quiet, the lake flowed straight back into the legs within
      // a second, top down, and the bridge sagged and snapped as soon as it stood)
      const wetSet = (sx, sy, byte) => {
        if ((PW.get(world, sx, sy) & 63) === M.WATER) { spill += 1; PW.set(world, sx, sy, byte); return; }
        PW.set(world, sx, sy, byte, Q);
      };
      const pour = () => {
        // (the open water out to either side of the pier, nearest first - a leg's column of a deep
        // lake is more than a few columns' gap under the deck holds)
        const offs = [];
        for (let d = Li(3); d <= Li(48); d += 1) offs.push(-d, legGap + d);
        for (const off of offs) {
          const cx = x + off;
          if (cx < 2 || cx >= world.width - 2) continue;
          // (the open air just over the water there, under the deck)
          let y = deckTop + rows;
          while (spill > 0 && y < world.height - 30) {
            const id = PW.get(world, cx, y) & 63;
            if (id === M.WATER) break;
            if (id !== M.AIR) { y = -1; break; }
            y += 1;
          }
          if (y < 0) continue;
          for (let k = y - 1; spill > 0 && k >= deckTop + rows && (PW.get(world, cx, k) & 63) === M.AIR; k -= 1) { PW.set(world, cx, k, M.WATER, Q); spill -= 1; }
          if (!spill) return;
        }
        // (no room under the deck to take it: laid on the deck, to run off it into the lake - cells,
        // not drops: a drop has a life and may be gone before it lands)
        for (const off of offs) {
          const cx = x + off;
          if (cx < 2 || cx >= world.width - 2) continue;
          for (let k = deckTop - 1; spill > 0 && k > deckTop - Li(40) && (PW.get(world, cx, k) & 63) === M.AIR; k -= 1) { PW.set(world, cx, k, M.WATER, Q); spill -= 1; }
          if (!spill) return;
        }
      };
      {
        for (let r = 0; r < rows; r += 1) {
          const y = deckTop + r;
          const id = PW.get(world, x, y) & 63;
          if (id !== M.AIR && id !== M.WATER) continue;
          wetSet(x, y, (strong ? M.BRIDGE : M.WOOD) | ((PW.hash2(x, y) & 3) << 6));
          const joint = ((x * SCALE_K) % 6) === 0;
          const c = strong ? (r === 0 ? (joint ? [226, 190, 60] : steel[0]) : steel[1 + (r & 1)])
            : (joint ? [70, 52, 34] : plank[PW.hash2(x, r) % 3]);
          PW.setLayer(world, 'paint', x, y, PW.abgr ? PW.abgr(c[0], c[1], c[2], 255) : 0);
          PW.setFlag(world, x, y, FLAG.BRIDGE);
        }
        // N56: each pier is an open truss the river passes THROUGH - two slim legs with brace
        // dashes between them. Real support for the deck, no dam in the water: the flow runs
        // round the legs and through the windows between the braces.
        if (((x - b.x0) % pierEvery) === 2 && x > b.x0 + 1 && x < b.x1 - Li(2) - legGap) {
          let bottom = deckTop + rows;
          // (each leg two cells thick: the water a leg displaces comes back in on the lake and runs
          // at the legs as a front - a leg one thick is knocked out by it, two thick holds (PS's pier
          // rule, a3c9891))
          for (const px of SCALE_K === 1 ? [x, x + 1, x + legGap - 1, x + legGap] : [x, x + 1]) {
            // (and on through the lake's loose bed - sand, silt, rubble - as a driven pile, down to
            // ground that bears it: a leg standing on sand is no footing (legHolds), and a long
            // bridge over a sandy bed sagged and snapped the moment it was finished)
            let pile = 0;
            for (let y = deckTop + rows; y < world.height - 30; y += 1) {
              const id = PW.get(world, px, y) & 63;
              // (fix C, 12-24: a standing leg's own cells are walked THROUGH, not stopped at - a RE-DRIVE of a pier whose foot stands on
              // sand carries its pile on down to firm ground; stopping at the first pillar cell laid nothing: 58 re-drives, no footing)
              if (opts.redrive && (id === M.PILLAR || id === M.WOOD) && (PW.getFlags(world, px, y) & FLAG.BRIDGE)) { bottom = Math.max(bottom, y); continue; }
              const loose = id === M.SAND || id === M.LOOSE_SOIL || id === M.LOOSE_STONE || id === M.DEBRIS || id === M.RUBBLE || id === M.ASH;
              if (id !== M.AIR && id !== M.WATER && !(loose && pile < PILE_MAX)) break;
              if (loose) pile += 1;
              wetSet(px, y, (strong ? M.PILLAR : M.WOOD) | ((PW.hash2(px, y) & 3) << 6));
              PW.setLayer(world, 'paint', px, y, PW.abgr ? PW.abgr(...(strong ? [84, 88, 94, 255] : [92, 70, 44, 255])) : 0);
              PW.setFlag(world, px, y, FLAG.BRIDGE);
              bottom = Math.max(bottom, y);
            }
          }
          for (let y = deckTop + rows + Li(2); y < bottom - 1; y += Li(4)) {
            for (let bx = x + 2; bx < x + legGap - 1; bx += 1) {
              const id = PW.get(world, bx, y) & 63;
              if (id !== M.AIR && id !== M.WATER) break;
              wetSet(bx, y, (strong ? M.PILLAR : M.WOOD) | ((PW.hash2(bx, y) & 3) << 6));
              PW.setLayer(world, 'paint', bx, y, PW.abgr ? PW.abgr(...(strong ? [70, 74, 80, 255] : [78, 60, 38, 255])) : 0);
              PW.setFlag(world, bx, y, FLAG.BRIDGE);
            }
          }
          if (!piers.includes(x)) piers.push(x);
          // (a pier is a braced truss, each leg capped by the deck and tied by the braces: PS's
          // slender-column rule read a fresh leg 100 rows tall and one wide as a spire and toppled
          // it as it was laid - the deck then sagged over the gap and snapped. Nothing topples for
          // the laying itself; a blast or a cut later still brings a leg down.)
          if (world.stability && world.stability.disturb) world.stability.disturb(x - 1, deckTop, x + legGap + 1, bottom + Li(2), { noTopple: true });
        }
      }
      if (spill) pour();
      PW.refreshGroundTop(world, x);
    }

    // N3: a mountain in the road is CROSSED, not noted. One constant-grade drive runs
    // portal to portal at the hulls' slope: columns the rock roofs are BORED as the side's
    // own tunnel (lining follows at the dig system's pace, a struck vein opens a mine);
    // shallow rock above the line is CUT open; ground below it is FILLED as embankment;
    // the whole drive is paved. Where the two ends stand far apart the drive runs on into
    // the high flank until the grade meets the ground (a real mountain road's length).
    // Refused - left blocked as before - when the massif outruns the crews (TUNNEL_MAX),
    // when water stands anywhere over the line (a flooded bore), or over a true chasm.
    function mountainPass(city, b, side) {
      if (!ST || !ST.paveStreet) return false;
      const dir = side === 'left' ? -1 : 1;
      let nearX = dir > 0 ? Math.max(6, b.x0 - 8) : Math.min(world.width - 7, b.x1 + 8);
      let farX = dir > 0 ? Math.min(world.width - 7, b.x1 + 8) : Math.max(6, b.x0 - 8);
      // the portal stands clear of the city's own works - the whole corridor column (an
      // edge lot's armoured vault bed can jut over the face), with a LOOK-AHEAD so the
      // drive never starts under a bed it must yield to. The city's own street grading
      // owns everything before the portal.
      const worksAt = (x) => {
        const g = world.groundTop[x];
        for (let y = g - 44; y <= g + 2; y += 3) {
          const o = PW.getOwner(world, x, y);
          if (o > 0 && o < 50000) return true;   // a building's; the pipeline's own spans re-lay
        }
        return false;
      };
      const clearRun = (x) => {
        for (let k = 0; k < 18; k += 1) {
          const cx = x + dir * k;
          if (cx < 6 || cx > world.width - 7) return false;
          if (worksAt(cx)) return false;
        }
        return true;
      };
      while (!clearRun(nearX)) {
        nearX += dir;
        if (Math.abs(farX - nearX) < 40) return false;   // the city's own works wall the face
      }
      const G = 0.45;                                  // the drive's grade, under the hulls' 0.58
      const yNear = world.groundTop[nearX] - 1;
      if (Math.abs(world.groundTop[farX] - 1 - yNear) > Math.abs(farX - nearX) * G) {
        const need = Math.ceil(Math.abs(world.groundTop[farX] - 1 - yNear) / G);
        farX = Math.max(6, Math.min(world.width - 7, nearX + dir * need));
      }
      if (Math.abs(farX - nearX) > TUNNEL_MAX) return false;
      const yFar = world.groundTop[farX] - 1;
      const span = farX - nearX;
      if (Math.abs(yFar - yNear) > Math.abs(span) * (G + 0.1)) return false;
      const fAt = (x) => Math.round(yNear + (yFar - yNear) * (x - nearX) / span);
      const x0 = Math.min(nearX, farX), x1 = Math.max(nearX, farX);
      // the guards: no water over the line, no chasm under it, no neighbour's works carved
      for (let x = x0; x <= x1; x += 1) {
        const f = fAt(x), g = world.groundTop[x];
        if (g - f > 60) return false;        // a true chasm: a causeway won't bank it (no road)
        for (let y = Math.min(g, f - TUNNEL_CLEAR); y <= f + 2; y += 1) {
          if ((PW.get(world, x, y) & 63) === M.WATER) return false;      // the bore would flood
        }
      }
      // bore the roofed stretches as the side's own tunnel
      const sideName = city.faction || 'right';
      let net = null, cells = 0;
      for (let sx = x0; sx <= x1; sx += 14) {
        const ex = Math.min(x1, sx + 15);
        const top = Math.min(fAt(sx), fAt(ex)) - TUNNEL_CLEAR;
        let roofed = false;
        for (let x = sx; x <= ex; x += 3) if (world.groundTop[x] < top - 4) { roofed = true; break; }
        if (!roofed || !PW.tunnels) continue;
        if (!net) {
          for (let x = x0; x <= x1 && !net; x += 20) {
            const f = PW.tunnels.networkAt(world, x, fAt(x) - 8);
            if (f && f.side === sideName) net = f;
          }
          if (!net) net = PW.tunnels.createNetwork(world, { side: sideName, x: Math.round((x0 + x1) / 2), y: fAt(Math.round((x0 + x1) / 2)) });
        }
        const r = PW.tunnels.digBox(world, net, sx, top, ex, Math.max(fAt(sx), fAt(ex)) + 2);
        if (r && r.cells) cells += r.cells;
        if (r && r.ok && PW.mining) {
          const op = PW.mining.afterDig(world, net, { x0: sx, y0: top, x1: ex, y1: Math.max(fAt(sx), fAt(ex)) + 2 });
          if (op && !op.blocked && world.pipes && world.pipes.attach) world.pipes.attach(op);
        }
      }
      // cut the shallow faces open, fill the dips - the road's own earthworks
      for (let x = x0; x <= x1; x += 1) {
        const f = fAt(x), g = world.groundTop[x], ceil = f - TUNNEL_CLEAR;
        if (g <= ceil - 4) { /* roofed: the bore above took it */ }
        else {
          // open stretch: a DAYLIGHT cut - everything above the road line is cleared to the
          // sky, so no lip is left hanging to avalanche into the corridor. The pipeline's
          // old spans clear with the rock (the line heals itself along the new grade - the
          // N3 heals - a surface pipe like any city street's, a bump the hulls step over).
          // Dips fill as embankment.
          let air = 0;
          for (let y = f - 1; y >= 2 && air < 12; y -= 1) {
            const o = PW.getOwner(world, x, y);
            if (o > 0 && o < 50000) break;         // a building's works stand; the road yields
            const id = PW.get(world, x, y) & 63;
            if (!id) { air += 1; continue; }
            if (id === M.ORE || id === M.BEDROCK) { air = 0; continue; }
            air = 0;
            PW.set(world, x, y, M.AIR, { quiet: true });
            PW.setLayer(world, 'paint', x, y, 0); PW.setLayer(world, 'deco', x, y, 0);
          }
          for (let y = g; y > f; y -= 1) {
            const o = PW.getOwner(world, x, y);
            if (o > 0 && o < 50000) continue;
            PW.set(world, x, y, M.FOUNDATION, { quiet: true });
          }
        }
        PW.refreshGroundTop(world, x);
      }
      ST.paveStreet(world, x0, x1, (x) => fAt(x), () => city.style);
      for (let x = x0; x <= x1; x += 1) PW.refreshGroundTop(world, x);
      (city.tunnels = city.tunnels || []).push({ x0: b.x0, x1: b.x1, nearX, farX, floorL: fAt(x0), floorR: fAt(x1), cells });
      note(city, cells ? 'the road bores through the mountain' : 'the road is cut over the flank');
      return true;
    }

    // ---- Cities ------------------------------------------------------------------------------
    function note(city, text) { city.notes.push(text); if (city.notes.length > 4) city.notes.shift(); }
    const claimSpan = (c) => [c.edge.left - CLAIM, c.edge.right + CLAIM];
    // (N6: a fallen city - every core of it destroyed, see PW.game - claims nothing: its ruins are
    // open ground for anyone's seed)
    function claimed(x0, x1, self) {
      for (const c of cities) {
        if (c === self || c.fallen) continue;
        const [l, r] = claimSpan(c);
        if (r >= Math.min(x0, x1) && l <= Math.max(x0, x1)) return c;
      }
      return null;
    }

    // `faction` names the side ('left'/'right') whose supply bundle the city threads onto as
    // it grows (the live world passes it; the lab has no lines and passes none).
    // N33: a side's capitals rank by founding order - the first is the grandest (cap 7),
    // each later one caps a level lower, floored at 4. Adopted towns count: a standing
    // town that joined first IS the side's seat, and a seed after it founds a lesser city.
    function capitalCap(faction) {
      const rank = cities.filter((o) => o.kind === 'capital' && (o.faction || null) === (faction || null)).length + 1;
      return Math.max(4, MAX_LEVEL - (rank - 1));
    }

    // N120/N112 (the user's): could a seed go here - and what would stand? The drop's own tests, and
    // its main building measured on the ground (PW.foundations.measure: nothing is written). Answers
    // { ok, note, canvas, worldX, floor } - the canvas and where it would stand, for the preview.
    const previewCanvas = new Map();
    function canDrop(xIn, kind, style, faction, opts = {}) {
      const x = Math.round(xIn);
      if (x < Li(120) || x > world.width - Li(120)) return { ok: false, note: 'off the map' };
      const b = barrierIn(x - Li(40), x + Li(40));
      if (b && (b.kind === 'water' || kind !== 'military')) return { ok: false, note: b.kind === 'water' ? 'open water' : 'mountain: only military digs in here' };
      if (kind !== 'military' && onSideSlope(x - Li(60), x + Li(60))) return { ok: false, note: 'a side mountain: its slopes are the way over the top, kept as the land lies - only a military base digs in there' };
      // The CENTRE mountains are the neutral middle faction's alone (the user, 2026-12-07):
      // no side's seed takes root on the middle massif - not even a military one. (A summit is
      // LAND between its flank barriers, so this is the massif's own footprint by the layout's
      // centre mark, not a barrier look.)
      if (faction !== 'neutral') for (const mm of (world.layout && world.layout.mountains) || []) {
        if (mm.centre && Math.abs(x - mm.x) <= (mm.half || 0)) return { ok: false, note: 'the centre mountains are neutral ground' };
      }
      if (!opts.start && onRoadWay(x)) return { ok: false, note: 'a road tunnel runs here' };
      if (kind === 'capital' && !opts.start && PW.PIT_RULE !== false && pitAt(x)) return { ok: false, note: 'a blasted pit: the war has dug the land out here - a capital takes root on the land' };
      // (a fallen city's ground is its CONQUEROR's while the takeover runs - the loser's own seed dropped back on
      // its ruins first, s3's farm 10 on farm 5's, 12-19)
      if (!opts.start && !opts.takeover) { const res = reservedFor(x); if (res && res !== faction) return { ok: false, note: `the ruins are ${res.toUpperCase()}'s to take` }; }
      const other = claimed(x - Li(60), x + Li(60), null);
      // (a military seed joins only its OWN side's capital: dropped in a neutral town's claim - or the
      // enemy's - it merged into that city all the same, and s7's left pressed its seeds into the
      // neutral town's gaps 75 times in ten minutes, 'the works would not fit', PS's trace 12-16)
      if (other && !(kind === 'military' && other.kind === 'capital' && other.faction === faction)) return { ok: false, note: `claimed by ${other.kind} ${other.id}` };
      const start = kind === 'capital' && !!opts.start;
      const type = start ? 'core' : kind === 'capital' ? 'population' : kind;
      const key = `${type}|${style}|${faction}`;
      let canvas = previewCanvas.get(key);
      if (!canvas) {
        const stub = { kind, style, faction: faction || null, level: 1, setting: null };
        canvas = canvasFor(stub, { type, level: 1, ring: -1, side: 'right', variant: start ? 'core' : kind === 'capital' ? 'offset' : kind === 'farm' ? 'farmhouse' : kind === 'plant' ? 'works' : kind === 'mine' ? 'headframe' : 'compound', seedN: 17 });
        previewCanvas.set(key, canvas);
      }
      if (other) return { ok: true, note: `joins capital ${other.id}`, canvas: null };   // (a military seed merging into a capital)
      const worldX = Math.round(x - canvas.body.left - bodyWidth(canvas) / 2);
      // (WARZONES: refused, not queued - the preview shows red with the reason; see warzone)
      if (kind !== 'military' && !start && !opts.overRuins && warLot(x, bodyWidth(canvas))) {
        return { ok: false, war: true, note: 'warzone: the land is scarred - it takes a population or farm seed once nature has grown back', canvas, worldX };
      }
      const m = PW.foundations.measure(world, canvas, worldX, style);
      if (!m) return { ok: false, note: 'ground too steep for a seed', canvas, worldX };
      if (!start && !calmSpan(x - Li(120), x + Li(120))) return { ok: true, note: 'waiting: debris - it takes root when the ground is still', canvas, worldX, floor: m.plan.G, waiting: 'debris' };
      return { ok: true, note: '', canvas, worldX, floor: m.plan.G };
    }
    // (opts.start - N115's gameplay test: a side's STARTING capital, its main the core bunker - the
    // orb in its pit under the floating armoured block - standing fixed as a home town's does, the
    // rings growing round it; a later capital's main is the capital building, as ever)
    const waitingSeeds = [];
    // (the waiting seeds, looked at twice a second: one whose ground is still takes root - or is
    // let go if the world changed under it and it is refused now)
    function stepSeeds() {
      for (let i = 0; i < waitingSeeds.length; i += 1) {
        const q = waitingSeeds[i];
        if (!calmSpan(q.x - Li(120), q.x + Li(120))) continue;
        waitingSeeds.splice(i, 1); i -= 1;
        const r = drop(q.x, q.kind, q.style, q.faction, { ...q.opts, fromQueue: true });
        if (r && r.city && q.opts.onRoot) q.opts.onRoot(r.city);
      }
    }
    function drop(xIn, kind, style, faction, opts = {}) {
      const x = Math.round(xIn);
      if (x < Li(120) || x > world.width - Li(120)) return { ok: false, note: 'off the map' };
      const b = barrierIn(x - Li(40), x + Li(40));
      if (b && (b.kind === 'water' || kind !== 'military')) return { ok: false, note: b.kind === 'water' ? 'open water' : 'mountain: only military digs in here' };
      if (kind !== 'military' && onSideSlope(x - Li(60), x + Li(60))) return { ok: false, note: 'a side mountain: its slopes are the way over the top, kept as the land lies - only a military base digs in there' };
      // The CENTRE mountains are the neutral middle faction's alone (the user, 2026-12-07):
      // no side's seed takes root on the middle massif - not even a military one. (A summit is
      // LAND between its flank barriers, so this is the massif's own footprint by the layout's
      // centre mark, not a barrier look.)
      if (faction !== 'neutral') for (const mm of (world.layout && world.layout.mountains) || []) {
        if (mm.centre && Math.abs(x - mm.x) <= (mm.half || 0)) return { ok: false, note: 'the centre mountains are neutral ground' };
      }
      if (!opts.start && onRoadWay(x)) return { ok: false, note: 'a road tunnel runs here' };
      if (kind === 'capital' && !opts.start && PW.PIT_RULE !== false && pitAt(x)) return { ok: false, note: 'a blasted pit: the war has dug the land out here - a capital takes root on the land' };
      // (a fallen city's ground is its CONQUEROR's while the takeover runs - the loser's own seed dropped back on
      // its ruins first, s3's farm 10 on farm 5's, 12-19)
      if (!opts.start && !opts.takeover) { const res = reservedFor(x); if (res && res !== faction) return { ok: false, note: `the ruins are ${res.toUpperCase()}'s to take` }; }
      const other = claimed(x - Li(60), x + Li(60), null);
      if (other) {
        // N55: the military is the most versatile - dropped inside a capital's claim it
        // squeezes a hangar tower into a gap, or merges into the nearest tower outright.
        if (kind === 'military' && other.kind === 'capital' && other.faction === faction) return militariseDrop(other, x);
        return { ok: false, note: `claimed by ${other.kind} ${other.id}` };
      }
      if (kind !== 'military' && !opts.start && !opts.overRuins) {
        const look = canDrop(x, kind, style, faction, opts);
        if (look.war) return { ok: false, note: look.note };
      }
      let setting = null;
      if (kind === 'military') {
        // N59: the base reads its ground - mountains at hand, fields or a farm nearby, else urban
        const nearMtn = barrierIn(x - Li(140), x + Li(140));
        let farmish = false;
        for (let dx = -Li(300); dx <= Li(300) && !farmish; dx += Li(12)) {
          const gx = x + dx;
          if (gx < 4 || gx >= world.width - 4) continue;
          if (PW.getFlags(world, gx, world.groundTop[gx]) & FLAG.FIELD) farmish = true;
        }
        if (!farmish) for (const o of cities) if (o.kind === 'farm' && Math.abs(o.x - x) < Li(700)) farmish = true;
        setting = nearMtn && nearMtn.kind === 'mountain' ? 'mountain' : farmish ? 'farm' : 'urban';
      }
      // THE WORK GATE (Q18): a seed dropped where debris still moves WAITS - queued, the player's click
      // kept - and takes root once the ground round it has been still a while (stepSeeds). A side's
      // starting capital is the match's opening and never waits.
      if (!opts.start && !opts.fromQueue && !calmSpan(x - Li(120), x + Li(120))) {
        waitingSeeds.push({ x, kind, style, faction, opts: { ...opts } });
        return { ok: true, queued: true, note: 'waiting: debris - it takes root when the ground is still' };
      }
      const city = { id: cities.length + 1, kind, style, x, setting, faction: faction || null, level: 1, clock: 0, actions: 0,
        appendClock: { left: APPEND_EVERY, right: APPEND_EVERY },   // the first rings come at once
        infillClock: 0,
        rings: { left: [], right: [] }, edge: { left: x, right: x }, capEdge: { left: x, right: x },
        blocked: { left: null, right: null }, fields: [], fieldEdge: { left: x, right: x },
        bridges: [], joints: [], jointClock: 0, merged: new Set(), notes: [] };
      // N33: the FIRST capital of a side is the grandest - each later seat caps a level
      // lower (never under 4), so the founding city keeps its crown as the side spreads.
      if (kind === 'capital') city.levelCap = capitalCap(faction);
      // N2: the seed grows a core with a LEVEL-1 building - the seat is born modest
      // (core and gift first, the body raised by the crews) and re-seats grander with
      // every level-up, to its rank's cap (N33).
      const start = kind === 'capital' && !!opts.start;
      const main = { type: start ? 'core' : kind === 'capital' ? 'population' : kind, level: 1, ring: -1, side: 'right',
        // (N95: a farm's first and main building is its storage silos)
        bornLevel: 1, variant: start ? 'core' : kind === 'capital' ? 'offset' : kind === 'farm' ? 'farmhouse' : kind === 'plant' ? 'works' : kind === 'mine' ? 'headframe' : 'compound',
        seedN: seedN += 17, owner: allotOwner(), x };
      if (!placeLot(city, main, x)) {
        world.buildings.pop();
        return { ok: false, note: 'ground too steep for a seed' };
      }
      if (start) { main.fixed = true; city.start = true; }
      if (opts.overRuins) city.overRuins = opts.overRuins;
      city.main = main;
      city.capEdge = { left: main.placed.worksL - Li(2), right: main.placed.worksR + Li(2) };
      city.edge = { left: city.capEdge.left, right: city.capEdge.right };
      city.fieldEdge = { left: main.placed.worksL - Li(4), right: main.placed.worksR + Li(4) };
      cities.push(city);
      if (kind === 'military') layRunway(city);   // N57: the base's runway from the first day
      if (kind === 'military') layMast(city);
      // (ECONOMY stage 1: a side's STARTING capital opens with one processing plant behind it - the plan's §0 - so the first
      // minutes play as now)
      if (start && PW.ENERGY !== false) city.plantDue = true;
      note(city, `${kind} seed takes root`);
      return { ok: true, city };
    }

    // ---- N3: the worldgen towns adopt the engine -----------------------------------------------
    // The towns that generated with the world join the growth system as standing cities:
    // their population towers become ring lots, AGED so their levels stand (the aging only
    // ever raises them from here); their farms, bases and the core building hold their
    // ground as FIXED ring members the chains never move; and from then on the engine runs
    // their appends, infill, level-ups and joints like any seed city's - paid from the
    // faction's stock like everything else (N4), threaded on the bundle like everything
    // else (the worldgen already threaded them; re-seats release and re-thread).
    function adoptSettlements() {
      let adopted = 0;
      for (const s of world.settlements || []) {
        if (s.adopted) continue;
        const buildings = (s.buildings || []).filter((b) => b && b.body && b.works);
        if (buildings.length < 2) continue;
        const main = buildings.find((b) => b.type === 'core') || buildings[0];
        const cx = Math.round((main.body.left + main.body.right) / 2);
        const city = { id: cities.length + 1, kind: 'capital', style: s.style, x: cx, setting: 'urban',
          faction: s.side || null, level: 1, clock: 0, actions: 0,
          appendClock: { left: APPEND_EVERY * 0.5, right: APPEND_EVERY * 0.5 }, infillClock: 0,
          rings: { left: [], right: [] }, edge: { left: cx, right: cx }, capEdge: { left: main.works[0] - Li(2), right: main.works[1] + Li(2) },
          blocked: { left: null, right: null }, fields: [], fieldEdge: { left: main.works[0] - Li(4), right: main.works[1] + Li(4) },
          bridges: [], joints: [], jointClock: 0, merged: new Set(), notes: [], adopted: true };
        city.main = { type: 'core', level: main.level || 1, ring: -1, side: 'right', bornLevel: 1,
          variant: 'core', seedN: 1, owner: main.id, x: cx, fixed: true, faction: s.side || null,
          placed: { x0: main.body.left, y0: main.body.top, x1: main.body.right, y1: main.body.bottom, worksL: main.works[0], worksR: main.works[1] } };
        let maxLevel = 1;
        for (const b of buildings) {
          if (b === main) continue;
          const meta = (b.canvas && b.canvas.meta) || {};
          const bx = Math.round((b.body.left + b.body.right) / 2);
          const side = bx < cx ? 'left' : 'right';
          const pop = b.type === 'population';
          const lot = { type: b.type, level: b.level || meta.level || 1, age: 0, ring: 0, side,
            bornLevel: 1, variant: meta.variant || b.variant || 'slab', seedN: meta.seed || (b.id * 31 + 7),
            owner: b.id, x: bx, gapWant: GAP_MIN + Li(12), faction: s.side || null, fixed: !pop,
            placed: { x0: b.body.left, y0: b.body.top, x1: b.body.right, y1: b.body.bottom, worksL: b.works[0], worksR: b.works[1] } };
          lot.age = Math.max(0, (lot.level - 1) * AGE_PER_LEVEL + (AGE_PER_LEVEL >> 1));
          if (pop) maxLevel = Math.max(maxLevel, lot.level);
          city.rings[side].push(lot);
        }
        for (const side of ['left', 'right']) {
          const dir = side === 'left' ? -1 : 1;
          city.rings[side].sort((a, b) => (dir * (a.x - b.x) > 0 ? 1 : -1));
          city.rings[side].forEach((l, i) => { l.ring = i; });
          const last = city.rings[side][city.rings[side].length - 1];
          city.edge[side] = last ? (dir > 0 ? last.placed.worksR + Li(2) : last.placed.worksL - Li(2)) : city.capEdge[side];
        }
        // N33: the town ranks like any capital - but never capped under what already stands.
        city.levelCap = Math.max(Math.min(MAX_LEVEL, Math.max(2, maxLevel)), capitalCap(s.side || null));
        city.level = Math.min(MAX_LEVEL, Math.max(2, maxLevel));
        // (N130, the user's: in a match a neutral town starts at the lowest level - the level of
        // the buildings it stands with; PW.game's neutral clock sets it there as the match opens)
        city.firstLevel = Math.min(MAX_LEVEL, Math.max(1, maxLevel));
        cities.push(city);
        s.adopted = true;
        adopted += 1;
        note(city, 'the standing town joins the growth');
      }
      return adopted;
    }

    // ---- Capital growth (N43 rings, N45 skyline) ---------------------------------------------
    const POP_LOT_VARIANTS = ['slab', 'setback', 'tapered', 'spire', 'needle', 'crown'];
    // N51: spacing is no uniform row. Each lot carries its own gap, set when it is placed -
    // a little jitter on level land, and mostly the lie of the ground: where the terrain
    // rises or falls across the span, the buildings stand further apart.
    function terrainGap(xa, xb) {
      let lo = 1e9, hi = -1e9;
      for (let x = Math.max(Li(4), Math.min(xa, xb)); x <= Math.min(world.width - Li(5), Math.max(xa, xb)); x += Li(2)) {
        const s = surf(x);
        lo = Math.min(lo, s); hi = Math.max(hi, s);
      }
      return hi < lo ? 0 : Math.max(0, Math.min(Li(46), Math.round((hi - lo) * 1.4)));
    }
    const gapFor = (city, lot) => Math.max(GAP_MIN,
      (lot.gapWant ?? (GAP0 + lot.ring * GAP_RING)) - TIGHTEN * (city.level - lot.bornLevel));

    // N54: the earthwork. [xa, xb] is regraded into one straight slope from the ground at one
    // end to the ground at the other (cut above the line, fill below it) - growth built along
    // the original shape. Refused when the line would run steeper than maxSlope, any column
    // would move more than maxMove, a cut would bite into rock, or anything built, paved,
    // sown or wet stands in the way. The graded line becomes the land's new natural shape
    // (surface0), so spacing, erasing and re-seating all read it as the ground thereafter.
    let regradeCount = 0;
    function regrade(xa, xb, maxSlope, maxMove) {
      let x0 = Math.max(Li(8), Math.round(Math.min(xa, xb))), x1 = Math.min(world.width - Li(9), Math.round(Math.max(xa, xb)));
      // N3: a mountain drive's earthworks are already at the hulls' grade - the pre-seat
      // grading stops at its portals (a second line cut through the drive chews the road)
      for (const c of cities) {
        for (const t of c.tunnels || []) {
          const tA = Math.min(t.nearX ?? t.x0, t.farX ?? t.x1), tB = Math.max(t.nearX ?? t.x0, t.farX ?? t.x1);
          if (x1 < tA || x0 > tB) continue;
          if (x0 < tA && x1 <= tB) x1 = tA - 1;
          else if (x0 >= tA && x1 > tB) x0 = tB + 1;
          else return false;
        }
      }
      if (x1 - x0 < Li(8)) return false;
      const g0 = world.groundTop[x0], g1 = world.groundTop[x1];
      const refuse = (why) => { dbg.push(`grade-${why}@${x0}`); if (dbg.length > 40) dbg.shift(); return false; };
      if (Math.abs(g1 - g0) / (x1 - x0) > maxSlope) return refuse('slope');
      const line = (x) => Math.round(g0 + (g1 - g0) * (x - x0) / (x1 - x0));
      const soilish = (id) => id === M.GRASS || id === M.TOPSOIL || id === M.SOIL || id === M.LOOSE_SOIL || id === M.SAND;
      let needed = false, lo = 1e9, hi = -1e9;
      for (let x = x0; x <= x1; x += 1) {
        const g = world.groundTop[x], t = line(x);
        if (Math.abs(g - t) > maxMove) return refuse('move');
        if ((PW.get(world, x, g) & 63) === M.WATER) return refuse('wet');
        if (PW.getFlags(world, x, g) & (FLAG.ROAD | FLAG.FIELD)) return refuse('paved');
        if (PW.getOwner(world, x, g) || PW.getOwner(world, x, g - 1)) return refuse('built');
        for (let y = Math.min(g, t); y < Math.max(g, t); y += 1) {
          if (y >= g && !soilish(PW.get(world, x, y) & 63)) return refuse('rock');
          if (PW.getOwner(world, x, y)) return refuse('built');
        }
        if (Math.abs(g - t) > Li(2)) needed = true;
        lo = Math.min(lo, Math.min(g, t)); hi = Math.max(hi, Math.max(g, t));
      }
      if (!needed) return true;
      for (let x = x0; x <= x1; x += 1) {
        const g = world.groundTop[x], t = line(x);
        if (g < t) {
          for (let y = g; y < t; y += 1) PW.set(world, x, y, M.AIR, Q);           // cut the bump
          PW.setLayer(world, 'deco', x, g - 1, 0);
        } else {
          for (let y = t; y < g; y += 1) {                                        // fill the dip
            const d = y - t;
            PW.set(world, x, y, (d < Li(3) ? M.GRASS : d < Li(16) ? M.TOPSOIL : M.SOIL) | (PW.hash2((x * SCALE_K) >> 3, (y * SCALE_K) >> 3) & 3) << 6, Q);
          }
        }
        for (let y = t; y < t + Li(3); y += 1) {
          if ((PW.get(world, x, y) & 63) !== M.AIR) PW.set(world, x, y, M.GRASS | (PW.hash2(x, y) & 3) << 6, Q);
        }
        for (let y = t - Li(30); y < t; y += 1) PW.setLayer(world, 'deco', x, y, 0);  // plants over the works are cleared
        world.surface0[x] = t;
        PW.refreshGroundTop(world, x);
      }
      clearSimAround(x0, lo - Li(4), x1, hi + Li(6));
      regradeCount += 1;
      return true;
    }
    // N69: a farm SMOOTHS the ground it grows over and keeps the slope - the profile is
    // eased toward its own windowed mean, so the land keeps its shape with the bumps and
    // nicks taken out, never flattened to a line. Moves are clamped to the budget rather
    // than refused, and a column the works may not touch (wet, paved, built, rock in the
    // cut) is frozen where it lies, the easing relaxing into it over a couple of cells.
    function smoothGrade(xa, xb, maxMove, reach = Li(18)) {
      if (PW.BACK_GRID) return;   // (three layers: the ground stays)
      const x0 = Math.max(Li(8), Math.round(Math.min(xa, xb))), x1 = Math.min(world.width - Li(9), Math.round(Math.max(xa, xb)));
      if (x1 - x0 < Li(10)) return false;
      const n = x1 - x0 + 1;
      const g = new Int32Array(n), t = new Int32Array(n), frozen = new Uint8Array(n);
      const soilish = (id) => id === M.GRASS || id === M.TOPSOIL || id === M.SOIL || id === M.LOOSE_SOIL || id === M.SAND;
      for (let k = 0; k < n; k += 1) g[k] = world.groundTop[x0 + k];
      for (let k = 0; k < n; k += 1) {
        let sum = 0, wsum = 0;
        for (let d = -reach; d <= reach; d += 1) {
          const j = Math.max(0, Math.min(n - 1, k + d));
          const w = reach + 1 - Math.abs(d);
          sum += g[j] * w; wsum += w;
        }
        t[k] = g[k] + Math.max(-maxMove, Math.min(maxMove, Math.round(sum / wsum) - g[k]));
      }
      for (let k = 0; k < n; k += 1) {
        const x = x0 + k, gk = g[k];
        let ok = (PW.get(world, x, gk) & 63) !== M.WATER
          && !(PW.getFlags(world, x, gk) & (FLAG.ROAD | FLAG.FIELD))
          && !PW.getOwner(world, x, gk) && !PW.getOwner(world, x, gk - 1);
        for (let y = Math.min(gk, t[k]); ok && y < Math.max(gk, t[k]); y += 1) {
          if (y >= gk && !soilish(PW.get(world, x, y) & 63)) ok = false;
          if (PW.getOwner(world, x, y)) ok = false;
        }
        if (!ok) { t[k] = gk; frozen[k] = 1; }
      }
      // (the easing never steps more than two cells a column into a frozen stretch)
      for (let pass = 0; pass < 3; pass += 1) {
        for (let k = 1; k < n; k += 1) if (!frozen[k]) t[k] = Math.max(t[k - 1] - 2, Math.min(t[k - 1] + 2, t[k]));
        for (let k = n - 2; k >= 0; k -= 1) if (!frozen[k]) t[k] = Math.max(t[k + 1] - 2, Math.min(t[k + 1] + 2, t[k]));
      }
      let changed = false, lo = 1e9, hi = -1e9;
      for (let k = 0; k < n; k += 1) {
        if (Math.abs(t[k] - g[k]) < Li(2)) continue;
        const x = x0 + k, gk = g[k], tk = t[k];
        if (gk < tk) {
          for (let y = gk; y < tk; y += 1) PW.set(world, x, y, M.AIR, Q);
          PW.setLayer(world, 'deco', x, gk - 1, 0);
        } else {
          for (let y = tk; y < gk; y += 1) {
            const d = y - tk;
            PW.set(world, x, y, (d < Li(3) ? M.GRASS : d < Li(16) ? M.TOPSOIL : M.SOIL) | (PW.hash2((x * SCALE_K) >> 3, (y * SCALE_K) >> 3) & 3) << 6, Q);
          }
        }
        for (let y = tk; y < tk + Li(3); y += 1) {
          if ((PW.get(world, x, y) & 63) !== M.AIR) PW.set(world, x, y, M.GRASS | (PW.hash2(x, y) & 3) << 6, Q);
        }
        for (let y = tk - Li(30); y < tk; y += 1) PW.setLayer(world, 'deco', x, y, 0);
        world.surface0[x] = tk;
        PW.refreshGroundTop(world, x);
        changed = true;
        lo = Math.min(lo, Math.min(gk, tk)); hi = Math.max(hi, Math.max(gk, tk));
      }
      if (changed) {
        clearSimAround(x0, lo - Li(4), x1, hi + Li(6)); regradeCount += 1;
        // (no void under the beds, 2026-12-06: a lane graded over the shape's slopes sweeps
        // its own span for wedge hollows, the way the pave and runway layers do)
        if (ST.underpin) ST.underpin(world, x0 - Li(12), x1 + Li(12));
      }
      return changed;
    }
    // N3 vehicle rule: the street strip between two works is graded to armour's limits - a
    // straight ramp no steeper than ~30 degrees, cut and filled with the farms' machinery,
    // frozen where buildings, laid roads, water or fields stand. Too steep to ramp at all
    // (a cliff between pads tighter than the grade allows) is left honest and unpaved.
    function gradeLane(xa, xb) {
      let x0 = Math.max(Li(8), Math.round(Math.min(xa, xb))), x1 = Math.min(world.width - Li(9), Math.round(Math.max(xa, xb)));
      // N3: a mountain drive is already graded at the hulls' slope by its own earthworks -
      // the street grading stops at its portals instead of re-cutting a second road
      // through the span (two graders fighting left interleaved steps).
      for (const c of cities) {
        for (const t of c.tunnels || []) {
          const tA = Math.min(t.nearX ?? t.x0, t.farX ?? t.x1), tB = Math.max(t.nearX ?? t.x0, t.farX ?? t.x1);
          if (x1 < tA || x0 > tB) continue;
          if (x0 < tA && x1 <= tB) x1 = tA - 1;
          else if (x0 >= tA && x1 > tB) x0 = tB + 1;
          else if (x0 >= tA && x1 <= tB) return false;   // wholly inside the drive: nothing to do
          else return false;                             // spans the whole drive: the drive stands
        }
      }
      const n = x1 - x0 + 1;
      if (n < Li(4)) return false;
      const g = new Int32Array(n), t = new Int32Array(n), frozen = new Uint8Array(n);
      const soilish = (id) => id === M.GRASS || id === M.TOPSOIL || id === M.SOIL || id === M.LOOSE_SOIL || id === M.SAND;
      for (let k = 0; k < n; k += 1) g[k] = world.groundTop[x0 + k];
      const dh = g[n - 1] - g[0];
      if (Math.abs(dh) > Math.floor(n * 0.58)) return false;   // steeper than armour climbs: no ramp fits
      for (let k = 0; k < n; k += 1) t[k] = g[0] + Math.round(dh * k / Math.max(1, n - 1));
      frozen[0] = 1; frozen[n - 1] = 1; t[0] = g[0]; t[n - 1] = g[n - 1];
      for (let k = 0; k < n; k += 1) {
        const x = x0 + k, gk = g[k];
        let ok = (PW.get(world, x, gk) & 63) !== M.WATER
          && !(PW.getFlags(world, x, gk) & FLAG.FIELD)
          && !PW.getOwner(world, x, gk) && !PW.getOwner(world, x, gk - 1);
        for (let y = Math.min(gk, t[k]); ok && y < Math.max(gk, t[k]); y += 1) {
          if (y >= gk && !soilish(PW.get(world, x, y) & 63) && (PW.get(world, x, y) & 63) !== M.ASPHALT) ok = false;
          if (PW.getOwner(world, x, y)) ok = false;
        }
        if (!ok) { t[k] = gk; frozen[k] = 1; }
      }
      for (let pass = 0; pass < 3; pass += 1) {
        for (let k = 1; k < n; k += 1) if (!frozen[k]) t[k] = Math.max(t[k - 1] - 2, Math.min(t[k - 1] + 2, t[k]));
        for (let k = n - 2; k >= 0; k -= 1) if (!frozen[k]) t[k] = Math.max(t[k + 1] - 2, Math.min(t[k + 1] + 2, t[k]));
      }
      let changed = false, lo = 1e9, hi = -1e9;
      for (let k = 0; k < n; k += 1) {
        if (t[k] === g[k]) continue;
        const x = x0 + k, gk = g[k], tk = t[k];
        if (gk < tk) {
          for (let y = gk; y < tk; y += 1) PW.set(world, x, y, M.AIR, Q);
          PW.setLayer(world, 'deco', x, gk - 1, 0);
        } else {
          for (let y = tk; y < gk; y += 1) {
            const d = y - tk;
            PW.set(world, x, y, (d < Li(3) ? M.GRASS : d < Li(16) ? M.TOPSOIL : M.SOIL) | (PW.hash2((x * SCALE_K) >> 3, (y * SCALE_K) >> 3) & 3) << 6, Q);
          }
        }
        for (let y = tk - Li(30); y < tk; y += 1) PW.setLayer(world, 'deco', x, y, 0);
        world.surface0[x] = tk;
        PW.refreshGroundTop(world, x);
        changed = true;
        lo = Math.min(lo, Math.min(gk, tk)); hi = Math.max(hi, Math.max(gk, tk));
      }
      if (changed) {
        clearSimAround(x0, lo - Li(4), x1, hi + Li(6)); regradeCount += 1;
        // (no void under the beds, 2026-12-06: a lane graded over the shape's slopes sweeps
        // its own span for wedge hollows, the way the pave and runway layers do)
        if (ST.underpin) ST.underpin(world, x0 - Li(12), x1 + Li(12));
      }
      return changed;
    }
    // (grading beside a standing lot changes the apron the N57 watcher reads - the sig is
    // refreshed so a LANE's own earthworks never read as a neighbour's and churn a re-seat)
    function refreshSigs(city, x0, x1) {
      for (const lot of [...city.rings.left, ...city.rings.right, city.main]) {
        if (!lot || !lot.placed) continue;
        if (lot.placed.worksR + Li(18) < x0 || lot.placed.worksL - Li(18) > x1) continue;
        lot.groundSig = apronSig(lot.placed);
      }
    }
    // A long span grades in strides: a polyline of straight slopes along the original shape,
    // each stride cut and filled on its own (a refused stride stays as it was).
    function regradeRun(xa, xb, grade) {
      // (the user's 12-12 plates rule re-opened this for the layers too: the strip ahead of
      // the town is the STREET'S corridor - engineered ground like the plates and roads it
      // joins - and with it off the towns grew kerb cliffs no unit could step. Buildings
      // still never alter terrain: smoothGrade (farms) and layPodiums stay off under the flag.)
      let x0 = Math.round(Math.min(xa, xb));
      const x1 = Math.round(Math.max(xa, xb));
      // the street's flare at the span's head is stepped past, not a reason to refuse
      while (x0 < x1 && (PW.getFlags(world, x0, world.groundTop[x0]) & FLAG.ROAD)) x0 += 1;
      let any = false;
      for (let a = x0; a < x1; a += Li(96)) any = regrade(a, Math.min(x1, a + Li(96)), grade.maxSlope, grade.maxMove) || any;
      return any;
    }

    function tryAppend(city, side) {
      if (city.blocked[side] === 'merged' || city.blocked[side] === 'edge') return false;
      const dir = side === 'left' ? -1 : 1;
      const ring = city.rings[side].length;
      // The spread outruns its upkeep: no more rings than the city's level affords (N44 size).
      if (ring >= city.level + 3) { if (!city.blocked[side]) city.blocked[side] = 'upkeep'; return false; }
      // N60: the edge does not build into a fresh crater's reach
      if (nearBlast(Math.min(city.edge[side], city.edge[side] + dir * Li(320)) - Li(120), Math.max(city.edge[side], city.edge[side] + dir * Li(320)) + Li(120))) return false;
      if (!calmSpan(Math.min(city.edge[side], city.edge[side] + dir * Li(320)), Math.max(city.edge[side], city.edge[side] + dir * Li(320)))) return false;   // Q18: its front
      const lot = { type: 'population', level: 1, age: 0, ring, side, bornLevel: city.level,
        variant: POP_LOT_VARIANTS[rand.int(0, POP_LOT_VARIANTS.length - 1)], seedN: seedN += 17, owner: 0 };
      const canvas = canvasFor(city, lot);
      const w = bodyWidth(canvas);
      // N54: the ground ahead is graded in strides into straight slopes while the work is
      // modest. The spread then reads the smoothed ground: a graded stretch packs close, and
      // ground the earthworks refuse still spreads the N51 way or blocks as a barrier.
      regradeRun(city.edge[side], city.edge[side] + dir * (GAP_MIN + L(21) + w + L(36)), GRADE);
      // N51: the town spreads out - gaps start loose and varied, with the odd plaza-sized hole
      // left open (one lot in six), and the infill fills them in as it grows (the tightening
      // on level-up pulls the centre in besides).
      // N94 (the user's): and the further out a ring, the further apart - the capital's middle
      // the densest
      // (the compact pass, 2026-12-06: the random part of a street gap trimmed ~10% - towns
      // pack tighter and the open country reads wider; GAP_MIN and the terrain's own gap stay.
      // FLOOR at L(24): a doorway keeps a working apron - the sim sets carried debris down
      // CARRY_AWAY off the door AND off the neighbour, flatter than repose, and gaps tighter
      // than that read 'the way out is shut': the clearing stalled and a poured storey kept
      // its rubble, pw-physics' tower check)
      lot.gapWant = Math.max(L(24), GAP_MIN + L(rand.int(7, 30)) + (rand.int(0, 5) === 0 ? L(100 + rand.int(0, 45)) : 0)
        + terrainGap(city.edge[side], city.edge[side] + dir * (w + L(36))) + (PW.NO_RING_SPREAD ? 0 : ring * SPREAD_RING));
      let cursor = city.edge[side] + dir * lot.gapWant;
      let far = cursor + dir * (w + Li(6));
      if (far < Li(80) || far > world.width - Li(80)) { city.blocked[side] = 'edge'; return false; }
      const b = barrierIn(cursor, far);
      // N104 (the user's): a mountain is no wall to wait at for a population or military city - the
      // one that reaches its foot bores a road through it (pw-road-tunnels: portals on the flats at
      // each foot, tall enough for the whole army). The spread waits while the bore goes on and carries
      // on past the far portal once it is through. (Water still waits for the level.)
      // (a city grown from a seed - the world's own standing towns, adopted, keep to their old ways:
      // the match's passes give the armies a road through the ranges between the capitals)
      // (N130, the user's: a neutral town growing through a match does make its tunnels and bridges)
      if (b && b.kind === 'mountain' && PW.roadTunnels && (!city.adopted || city.neutralGrows) && (city.kind === 'capital' || city.kind === 'military')) {
        // (the user's: a seed never makes a tunnel at once - it builds its road at level 3, and
        // till then its spread waits at the mountain's foot)
        if (city.level < TUNNEL_LEVEL) { city.blocked[side] = 'mountain'; return false; }
        const [m0, m1] = mountainRange(b);
        // (OVER THE TOP, the user's 12-18 turn 270: no road is bored through a SIDE range - the armies go
        // over it; a city's spread stops at its foot as at any wall. PW.SIDE_TUNNELS: the old bores)
        if (!centreRange(m0, m1) && !PW.SIDE_TUNNELS) { city.blocked[side] = 'mountain'; return false; }
        const r = PW.roadTunnels.forMountain(world, m0, m1, { side: city.faction || 'neutral', style: city.style, by: city.id, plain: !centreRange(m0, m1), from: dir > 0 ? 'a' : 'b' });
        if (!r.ok) { city.blocked[side] = 'mountain'; if (city.roadWhy !== r.note) { city.roadWhy = r.note; note(city, `the mountain: ${r.note}`); } return false; }
        const t = r.tunnel;
        if (!(city.tunnels || []).some((q) => q.road === t.id)) {
          (city.tunnels = city.tunnels || []).push({ road: t.id, x0: m0, x1: m1, nearX: dir > 0 ? t.a : t.b, farX: dir > 0 ? t.b : t.a });
          note(city, 'a road is bored through the mountain');
        }
        if (!t.done) { city.blocked[side] = 'boring'; return false; }
        // (the next lot seats clear of the far portal's approach - and clear of the drives
        // guard's mouth corridor, which holds lot edges 60 off each exit: at 40 the seat was
        // refused and the whole march died at the mouth, the city never crossing its own bore)
        cursor = dir > 0 ? Math.max(cursor, t.b + 70) : Math.min(cursor, t.a - 70);
        lot.massEdge = cursor;                      // born on the far side: it stays there (N43)
        far = cursor + dir * (w + 6);
        if (far < 80 || far > world.width - 80) { city.blocked[side] = 'edge'; return false; }
        if (barrierIn(cursor, far)) { city.blocked[side] = 'mountain'; return false; }
        city.blocked[side] = null;
      } else if (b) {
        // (N136: a bridge already over this water - standing, broken, or half built - asks no level of
        // a town beside it: it crosses when it stands, and its mini cores mend it meanwhile)
        const there = b.kind === 'water' ? bridgeAt(b) : null;
        if (city.level < UNLOCK && !there) { city.blocked[side] = b.kind; return false; }
        if (b.kind === 'water') {
          if (b.x1 - b.x0 > CAPITAL_BRIDGE_MAX && !there) { city.blocked[side] = 'water-wide'; return false; }
          const br = bridge(city, b, true);
          if (!br.built) { city.blocked[side] = 'bridging'; return false; }
        } else {
          // N3: the road bores a tunnel through the mountain (wider massifs stay walls)
          if (b.x1 - b.x0 > TUNNEL_MAX) { city.blocked[side] = 'mountain-wide'; return false; }
          if (!(city.tunnels || []).some((t) => t.x0 === b.x0)) mountainPass(city, b, side);
        }
        cursor = dir > 0 ? b.x1 + Li(8) : b.x0 - Li(8);
        // N3: the next lot seats CLEAR of the drive's earthworks - a lot's own terracing
        // and aprons reach back ~26 cells, and a failed try leaves its groundwork (the
        // engine never unwinds terrain), so repeated failed seats would chew the road
        const drive = (city.tunnels || []).find((t) => t.x0 === b.x0);
        if (drive && drive.farX !== undefined) cursor = dir > 0 ? Math.max(cursor, drive.farX + 30) : Math.min(cursor, drive.farX - 30);
        lot.massEdge = cursor;                      // born on the far side: it stays there (N43)
        far = cursor + dir * (w + Li(6));
        if (barrierIn(cursor, far)) { city.blocked[side] = 'mountain'; return false; }
      }
      // Claims: a military base never stops the town (N59) - the spread passes it and grows
      // alongside, holding beyond it as its own land mass. Any other claim merges as before.
      for (let hops = 0; hops < 2; hops += 1) {
        const other = claimed(cursor, cursor + dir * (w + Li(6)), city);
        if (!other) break;
        if (other.kind !== 'military' || city.kind === 'military') {
          city.blocked[side] = 'merged';
          if (!city.merged.has(other.id)) {
            city.merged.add(other.id); other.merged.add(city.id);
            linkLines(city, other);   // N75: met - one pipeline now
            const oside = other.x > city.x ? 'left' : 'right';
            other.blocked[oside] = 'merged';
            if (!PW.NO_LANE_GRADING) gradeLane(city.edge[side], dir > 0 ? other.edge.left : other.edge.right);   // N3 vehicle rule
            paveSegment(city, city.edge[side], dir > 0 ? other.edge.left : other.edge.right);
            refreshSigs(city, Math.min(city.edge[side], other.edge.left), Math.max(city.edge[side], other.edge.right));
            note(city, `merged with ${other.kind} ${other.id}`); note(other, `merged with ${city.kind} ${city.id}`);
          }
          return false;
        }
        cursor = dir > 0 ? other.edge.right + CLAIM + Li(6) : other.edge.left - CLAIM - Li(6);
        lot.massEdge = cursor;
        if (!city.merged.has(other.id)) {
          city.merged.add(other.id); other.merged.add(city.id);
          linkLines(city, other);   // N75
          note(city, 'the town grows alongside the base');
        }
        const past = cursor + dir * (w + Li(6));
        if (Math.min(cursor, past) < Li(80) || Math.max(cursor, past) > world.width - Li(80)) { city.blocked[side] = 'edge'; return false; }
        const b2 = barrierIn(cursor, past);
        if (b2) { city.blocked[side] = b2.kind; return false; }
      }
      far = cursor + dir * (w + Li(6));
      // The map's edge stops the spread (the adopted border towns sit right against it -
      // an append that walked off the world threaded cores at negative x into the bundle).
      if (Math.min(cursor, far) < Li(80) || Math.max(cursor, far) > world.width - Li(80)) { city.blocked[side] = 'edge'; return false; }
      // (WARZONES: the town's edge waits at scarred land until nature has grown back over it - tried
      // again each round, never blocked for good)
      if (warLot(cursor + dir * (w / 2 + Li(2)), w)) { city.warWait = (city.warWait || 0) + 1; return false; }
      if (!pay(city, 'lot')) { city.blocked[side] = 'upkeep'; return false; }   // N4: the works are paid for
      lot.canvas = canvas;
      lot.owner = allotOwner();
      const center = cursor + dir * (w / 2 + Li(2));
      if (!placeLot(city, lot, center)) {
        world.buildings.pop();
        refund(city, 'lot');
        // (S4, 12-24: a side's HOME PAD in the way - placeLot keeps every lot off it - is passed in ONE step, the edge set to the
        // pad's far side: stepping Li(12) a try, the 110-column strip beside the seat held the capital at one lot for eighteen rounds -
        // pw-game-test red on b84, seeds 7 and 11. The street is then paved across the pad to the next lot.)
        const padWay = PW.HOME_PADS !== false && (world.helipads || []).find((h) => h && h.kind === 'pad' && h.base
          && h.x1 + Li(10) >= Math.min(cursor, far) && h.x0 - Li(10) <= Math.max(cursor, far));
        if (padWay) city.edge[side] = dir > 0 ? padWay.x1 + Li(14) : padWay.x0 - Li(14);
        // too steep for a lot right here: step past the rough patch next attempt
        else city.edge[side] += dir * Li(12);
        return false;
      }
      // N51: if the newcomer's works reached back and swallowed the gap, re-seat it further out.
      {
        const got = Math.abs((dir > 0 ? lot.placed.worksL : lot.placed.worksR) - city.edge[side]);
        if (got + Li(3) < lot.gapWant) {
          const c2 = center + dir * (lot.gapWant - got);
          eraseLot(lot);
          if (!placeLot(city, lot, c2)) placeLot(city, lot, center);
          if (!lot.placed) { world.buildings.pop(); refund(city, 'lot'); return false; }
        }
      }
      city.rings[side].push(lot);
      const prevEdge = city.edge[side];
      city.edge[side] = dir > 0 ? Math.max(prevEdge, lot.placed.worksR + Li(2)) : Math.min(prevEdge, lot.placed.worksL - Li(2));
      // N3 vehicle rule: the new strip is graded to armour's limits before it is paved
      if (!PW.NO_LANE_GRADING) gradeLane(prevEdge, dir > 0 ? lot.placed.worksL : lot.placed.worksR);
      paveSegment(city, prevEdge, dir > 0 ? lot.placed.worksL : lot.placed.worksR);
      // ...and the APPROACH beyond the city's new outer edge ramps long into the open
      // country, so a bank at the frontier never stands steeper than a tank climbs
      // (PS's drive: a 57-degree bank left a whole tower unreachable from its own side).
      if (!PW.NO_LANE_GRADING) gradeLane(city.edge[side], city.edge[side] + dir * Li(160));
      refreshSigs(city, Math.min(prevEdge, lot.placed.worksL) - Li(10), Math.max(prevEdge, lot.placed.worksR) + Li(170));
      city.blocked[side] = null;
      return true;
    }

    // N51: as the town grows it fills its gaps in. The widest hole between two neighbours (or
    // against the capital's works) that can take a level-1 tower with its margins gets one -
    // a young, small building squeezed in between its elders (N48 keeps it low until it has
    // stood a while). The newcomer takes the inner lot's land mass.
    function tryInfill(city) {
      for (const side of ['left', 'right']) {
        const dir = side === 'left' ? -1 : 1;
        const lots = city.rings[side];
        if (!lots.length) continue;
        let best = null;
        for (let i = 0; i < lots.length; i += 1) {
          if (!lots[i].placed) continue;
          const inner = i === 0 ? city.capEdge[side] : (dir > 0 ? lots[i - 1].placed.worksR : lots[i - 1].placed.worksL);
          const outer = dir > 0 ? lots[i].placed.worksL : lots[i].placed.worksR;
          if (dir > 0 ? outer <= inner : outer >= inner) continue;   // out of order: never fill into a scramble
          // (nor into a gap a JOINT already spans: stamped over the joint in its grid, the infill broke its
          // vault's grating, the breach took its floor and the joint pancaked in peace - s7's pw-growth-churn,
          // joint #40 between #22 and #23 at 5.3 min, PS's dc08c0b)
          const g0 = Math.min(inner, outer), g1 = Math.max(inner, outer);
          if ((city.joints || []).some((J) => J.placed && J.placed.worksR >= g0 && J.placed.worksL <= g1)) continue;
          const room = Math.abs(outer - inner);
          if (!best || room > best.room) best = { i, room, inner, outer };
        }
        if (!best) continue;
        const lot = { type: 'population', level: 1, age: 0, ring: best.i, side, bornLevel: city.level,
          variant: 'slab', seedN: seedN += 17, owner: 0 };   // the narrowest design takes the slot
        const canvas = canvasFor(city, lot);
        const w = bodyWidth(canvas);
        if (best.room < w + 2 * GAP_MIN + Li(6)) { dbg.push(`infill-tight ${side} room${best.room} need${w + 2 * GAP_MIN + Li(6)}`); if (dbg.length > 40) dbg.shift(); continue; }
        if (barrierIn(best.inner, best.outer)) { dbg.push(`infill-barrier ${side}`); if (dbg.length > 40) dbg.shift(); continue; }
        const center = Math.round((best.inner + best.outer) / 2);
        // N59: never fill into a military base's claim - a span across the base reads as one
        // huge gap, and an infill once planted a tower mid-claim
        const midC = claimed(center - (w >> 1) - Li(6), center + (w >> 1) + Li(6), city);
        if (midC) { dbg.push(`infill-claimed ${side}`); if (dbg.length > 40) dbg.shift(); continue; }
        if (warLot(center, w)) { city.warWait = (city.warWait || 0) + 1; dbg.push(`infill-warzone ${side}`); if (dbg.length > 40) dbg.shift(); continue; }
        lot.canvas = canvas;
        lot.gapWant = GAP_MIN + L(rand.int(2, 10));
        lot.massEdge = best.i === 0 ? null : lots[best.i - 1].massEdge;
        if (!pay(city, 'lot')) return false;   // N4
        lot.owner = allotOwner();
        if (!placeLot(city, lot, center)) { world.buildings.pop(); refund(city, 'lot'); continue; }
        lots.splice(best.i, 0, lot);
        lots.forEach((l, k) => { l.ring = k; });
        note(city, 'a gap fills in');
        return true;
      }
      return false;
    }

    // Seat one lot at its tightened gap from `edge`. A lot stays on the land mass it was born
    // on (N43's drift-free rule): one born across a barrier is held past it (lot.massEdge), one
    // born on the near side packs up against the shore and never crosses. Returns the new outer
    // edge, or null if the lot could not be seated at all.
    function seatOne(city, lot, dir, edge) {
      const w = bodyWidth(lot.canvas || (lot.canvas = canvasFor(city, lot)));
      let cursor = edge + dir * gapFor(city, lot);
      if (lot.massEdge != null) cursor = dir > 0 ? Math.max(cursor, lot.massEdge) : Math.min(cursor, lot.massEdge);
      const b = barrierIn(cursor, cursor + dir * (w + Li(6)));
      if (b) {
        if ((dir > 0 && lot.x <= b.x0) || (dir < 0 && lot.x >= b.x1)) {
          // its own shore: hold short of the barrier. If the shore is already full, there is
          // no seat left on this land mass - the lot is dismantled rather than stamped over
          // its neighbour (the overlap that scrambled the gothic waterfront).
          const shore = dir > 0 ? b.x0 - Li(6) - w : b.x1 + Li(6) + w;
          cursor = dir > 0 ? Math.min(cursor, shore) : Math.max(cursor, shore);
          if (dir > 0 ? cursor < edge + GAP_MIN : cursor > edge - GAP_MIN) return null;
        } else {
          cursor = dir > 0 ? b.x1 + Li(8) : b.x0 - Li(8);   // born beyond it: the bridge or road is laid
        }
      }
      // N59: a military base in the way of a re-seat - the town holds short of its claim
      // when the slot fits, and otherwise passes beyond it; it never builds over the base
      // (the base's growing claim used to swallow re-seated lots).
      if (cursor !== null && city.kind !== 'military') {
        const span0 = Math.min(cursor, cursor + dir * (w + Li(6))), span1 = Math.max(cursor, cursor + dir * (w + Li(6)));
        const milC = (() => { const o = claimed(span0, span1, city); return o && o.kind === 'military' ? o : null; })();
        if (milC) {
          const cl = milC.edge.left - CLAIM - Li(4), cr = milC.edge.right + CLAIM + Li(4);
          if (dir > 0) {
            const hold = Math.min(cursor, cl - (w + Li(6)));
            if (hold >= edge + GAP_MIN) cursor = hold;
            else { cursor = cr; lot.massEdge = cursor; }
          } else {
            const hold = Math.max(cursor, cr + (w + Li(6)));
            if (hold <= edge - GAP_MIN) cursor = hold;
            else { cursor = cl; lot.massEdge = cursor; }
          }
        }
      }
      let center = cursor === null ? lot.x : cursor + dir * (w / 2 + Li(2));
      // The map's edge: the chain may not push past it - the caller holds everything from
      // here at its old seat (jumping some lots and holding others scrambled the order, and
      // the infill then stamped into the scramble).
      if (center - w / 2 < Li(60) || center + w / 2 > world.width - Li(60)) return 'stop';
      if (!placeLot(city, lot, center) && !placeLot(city, lot, center + dir * Li(8)) && !placeLot(city, lot, lot.x)) return null;
      // N51: honour the gap as the eye sees it. A building's works (retaining walls, stages)
      // can reach back toward its inner neighbour and swallow the spacing - if they did,
      // re-seat once, further out by what was lost.
      if (cursor !== null && !b) {
        const want = Math.abs(cursor - edge);
        const got = Math.abs((dir > 0 ? lot.placed.worksL : lot.placed.worksR) - edge);
        if (got + Li(3) < want) {
          const c2 = center + dir * (want - got);
          eraseLot(lot);
          if (!placeLot(city, lot, c2) && !placeLot(city, lot, center)) return null;
        }
      }
      return dir > 0 ? lot.placed.worksR + Li(2) : lot.placed.worksL - Li(2);
    }
    // Re-seat a side's rings from `fromRing` outward: everything shuffles to its tightened gap
    // (N43), pushed out or pulled in as the widths demand.
    function seatChain(city, side, fromRing) {
      const dir = side === 'left' ? -1 : 1;
      const lots = city.rings[side];
      clearJoints(city, side, fromRing);   // N58: a joint comes down before its neighbours move
      let chain = lots.slice(fromRing);
      // N3 adoption: a standing town's own farm, base or core building never moves - the
      // chain re-seats up to it, and everything beyond keeps its ground.
      const fixedAt = chain.findIndex((l) => l.fixed);
      if (fixedAt >= 0) chain = chain.slice(0, fixedAt);
      for (const l of chain) eraseLot(l);
      let edge = fromRing === 0 ? city.capEdge[side] :
        (dir > 0 ? lots[fromRing - 1].placed.worksR + Li(2) : lots[fromRing - 1].placed.worksL - Li(2));
      for (let n = 0; n < chain.length; n += 1) {
        const e = seatOne(city, chain[n], dir, edge);
        if (e === 'stop') {
          // against the map's edge: this lot and all beyond it keep exactly their old seats
          city.blocked[side] = 'edge';
          for (let m = n; m < chain.length; m += 1) {
            const r = chain[m];
            if (!placeLot(city, r, r.x)) r.placed = null;
            else edge = dir > 0 ? r.placed.worksR + Li(2) : r.placed.worksL - Li(2);
          }
          break;
        }
        if (e === null) { chain[n].placed = null; continue; }
        edge = e;
      }
      city.rings[side] = lots.filter((l) => l.placed);
      city.rings[side].forEach((l, i) => { l.ring = i; });
      // (the side's edge is the OUTERMOST stand - with a fixed tail beyond the chain, the
      // chain's own end is not the town's end)
      const lastL = city.rings[side][city.rings[side].length - 1];
      city.edge[side] = lastL ? (dir > 0 ? lastL.placed.worksR + Li(2) : lastL.placed.worksL - Li(2)) : edge;
      return city.edge[side];
    }

    // N48: levels rise with age. A building starts at level 1 when the edge reaches it and
    // levels up as it stands, so the innermost are the highest for having stood longest, and
    // the rise rolls outward with time - the N45 skyline is the age gradient made visible.
    // (A lot never outlevels its city.) A taller tower is wider too: it keeps its tightened
    // inner gap (N43), and it and every lot outward of it re-seat, the chain shuffling out by
    // the width gained - the centre stays packed while the towers rise. One building comes of
    // age per tick, oldest first.
    function ageLots(city) {
      for (const lot of [...city.rings.left, ...city.rings.right].sort((a, b) => a.ring - b.ring)) {
        if (lot.type !== 'population' && !(lot.type === 'military' && lot.variant === 'tower')) continue;
        if (city.blocked[lot.side] === 'edge') continue;   // pinned at the map's edge: no room to grow
        if (lot.placed && nearBlast(lot.placed.worksL, lot.placed.worksR)) continue;   // N60: never into a live collapse
        if (lot.placed && !calmSpan(lot.placed.worksL, lot.placed.worksR)) continue;   // Q18: nor while debris moves over it
        // (nor while it, or any lot its re-seat would move, burns - the work gate's fire half: a tower
        // re-seated mid-fire left its fire behind with its old canvas, PS's pw-fire s3)
        if (PW.fire && PW.fire.burning && city.rings[lot.side].some((l) => l.ring >= lot.ring && l.owner && world.buildings[l.owner - 1] && PW.fire.burning(world.buildings[l.owner - 1]))) continue;
        if (stillBuilding(lot)) continue;   // N73: a tower finishes rising before it ages
        // (nor while it, or a lot its re-seat would move, is still coming down off its heap)
        // (nor while a building its re-seat would move is still going up: re-seated, a site starts
        // again from its gift, and a town ageing every few seconds kept its new lots at 2% for good -
        // pw-vehicle at k=2 on seed 7, once nothing else paused the growth)
        // (the growth engine moves nothing round it: only the lot itself must be still)
        if ((PW.GROWTH ? [lot] : city.rings[lot.side].filter((l) => l.ring >= lot.ring)).some((l) => heaped(l) || stillBuilding(l))) continue;
        const target = Math.min(MAX_LEVEL, city.level, 1 + Math.floor(lot.age / AGE_PER_LEVEL));
        if (target <= lot.level) continue;
        if (PW.GROWTH) {
          // (in place on its own plate - judged before it is paid for; a lot whose next level will
          // not lie on its plate is done growing at this level)
          if (lot.inPlaceMax === lot.level) continue;
          if (!manual && !canPay(city, 'level')) continue;
          const up = (l) => { l.level += 1; };
          if (!inPlaceTarget(city, lot, up)) { lot.inPlaceMax = lot.level; continue; }
          if (!manual && !pay(city, 'level')) continue;
          if (!regrowInPlace(city, lot, up)) { lot.inPlaceMax = lot.level; continue; }
          note(city, `ring ${lot.ring} comes of age: level ${lot.level}`);
          if ((lot.mil || lot.variant === 'tower') && lot.level % 2 === 0) {
            const lots = city.rings[lot.side];
            const next = [lots[lot.ring - 1], lots[lot.ring + 1]].find((n) => n && n.placed && n.type === 'population' && !n.mil && !stillBuilding(n));
            if (next && regrowInPlace(city, next, (l) => { l.mil = true; }, { widen: true })) note(city, 'the armour spreads to the next tower');
          }
          return true;
        }
        // N4: a tower coming of age is a level-up - it is paid for. An unfunded town stops
        // aging (so its re-seats stop churning its bundle: the mend then drains the cuts
        // instead of racing free age-ups for ever - the adoption era's bundle-break fix).
        if (!manual && !pay(city, 'level')) continue;
        lot.level += 1;
        lot.canvas = canvasFor(city, lot);
        seatChain(city, lot.side, lot.ring);
        if (!lot.placed) {
          lot.level -= 1; lot.canvas = null;
          seatChain(city, lot.side, Math.min(lot.ring, city.rings[lot.side].length));
          dbg.push(`age-lost ${lot.side}`);
          if (dbg.length > 40) dbg.shift();
          return false;
        }
        note(city, `ring ${lot.ring} comes of age: level ${lot.level}`);
        // N55: the military spreads along as it grows - every other level, the armour takes
        // the next tower over, and the merged bases tie themselves together below grade.
        if ((lot.mil || lot.variant === 'tower') && lot.level % 2 === 0) {
          const lots = city.rings[lot.side];
          const next = [lots[lot.ring - 1], lots[lot.ring + 1]].find((n) => n && n.placed && n.type === 'population' && !n.mil && !stillBuilding(n));
          if (next) {
            next.mil = true; next.canvas = null;
            seatChain(city, lot.side, Math.min(lot.ring, next.ring));
            if (!next.placed) { next.mil = false; next.canvas = null; seatChain(city, lot.side, Math.min(lot.ring, next.ring)); }
            else note(city, 'the armour spreads to the next tower');
          }
        }
        if (lot.mil || lot.variant === 'tower') layPodiums(city, lot.side);
        return true;
      }
      return false;
    }

    // The city levels up: the capital grows grander, and the whole cluster tightens toward it
    // (N43) - every ring is re-seated inner-first with its tightened gap. Rings past a barrier
    // stay on their own land mass, pulled up against its shore.
    // A main re-stamped one size up where it stands - planned on the land under the standing one
    // before it is taken down, and if neither the bigger nor the old one will seat again after
    // the erase, the old one is put back as it was. The capital's and the farm's level-ups erased
    // first and read the new seat blind: on s11's watch match (12-13) a capital being shelled
    // could seat neither, its main came back null, and the computer's paid upgrade crashed the
    // match (.worksL of null). militaryLevelUp learned this at scale 2; the rule is the same.
    // THE GROWTH ENGINE, stage 1 (PW.GROWTH - the user's 12-13 priority): a placed lot NEVER MOVES.
    // A level-up, a tower coming of age, a wing: the building alone is regrown in place on the plate
    // it stands on - nothing round it re-seated, no plate taken up or re-laid, no ground refilled or
    // re-banked. The impact data (board/ENGINE-IMPACT-REPORT-12-13.md): the re-seat chain took up
    // and re-laid 559-733 plates a seed in twenty minutes and wrote ~600k terrain cells - 41% of the
    // stuck units stood at ground the towns had made. Width is fixed at founding: a body that will
    // not lie on one level of its own plate is refused, and the standing one stays.
    // (the target, judged dry: the lot's fields as `change` leaves them, the canvas, the host - or
    // null; the lot itself is left exactly as it was)
    const LOT_KEYS = ['level', 'variant', 'mil', 'milBoth', 'canvas'];
    // (the plate a lot stands on: its own record of it, or - a town the world was made with, its lots
    // adopted - the building's onPlate, or the live plate whose one level carries its body)
    function hostPlate(lot) {
      const ok = (p) => p && p.plate && !p.takenUp && !p.dismantled ? p : null;
      if (lot.plate) return ok(world.buildings[lot.plate - 1]);
      const rec = lot.owner ? world.buildings[lot.owner - 1] : null;
      if (rec && rec.onPlate) return ok(world.buildings[rec.onPlate - 1]);
      if (!rec || !rec.body) return null;
      return (world.buildings || []).find((p) => ok(p) && PW.plates.levelUnder(p, rec.body.left, rec.body.right)) || null;
    }
    function inPlaceTarget(city, lot, change) {
      if (!lot || !lot.placed || !PW.plates) return null;
      const host = hostPlate(lot);
      if (!host) return null;
      const was = {};
      for (const k of LOT_KEYS) was[k] = lot[k];
      change(lot);
      lot.canvas = null;
      const next = canvasFor(city, lot);
      const after = {};
      for (const k of LOT_KEYS) after[k] = lot[k];
      Object.assign(lot, was);
      const worldX = Math.round(lot.x - next.body.left - bodyWidth(next) / 2);
      if (!PW.plates.levelUnder(host, worldX + next.body.left, worldX + next.body.right)) return null;
      return { next, after, host };
    }
    // (the user's 12-14 correction: a building may still grow WIDER - by half of each level's widening,
    // canvasFor's GROW_WIDEN - and its plate grows with it: new deck added outward past the plate's
    // OUTER head walls (PW.plates.extend), the old cells never lifted or re-laid, nothing under them
    // dug. Only where every new column lies clear of all other lots' works, by a berth; asked dry on
    // both sides first, so a plate never grows for a building that then will not fit.)
    function widenTarget(city, lot, change) {
      if (!lot || !lot.placed || !PW.plates || !PW.plates.extend) return null;
      const host = hostPlate(lot);
      if (!host || !host.plates || !host.plates.length) { lot.widenWhy = 'no live plate under it'; return null; }
      const was = {};
      for (const k of LOT_KEYS) was[k] = lot[k];
      change(lot);
      lot.canvas = null;
      const next = canvasFor(city, lot);
      Object.assign(lot, was);
      const worldX = Math.round(lot.x - next.body.left - bodyWidth(next) / 2);
      const bx0 = worldX + next.body.left, bx1 = worldX + next.body.right;
      const first = host.plates[0], last = host.plates[host.plates.length - 1], E = PW.plates.P.EDGE_T;
      const needL = Math.max(0, first.x0 - bx0), needR = Math.max(0, bx1 - last.x1);
      const no = (why) => { lot.widenWhy = why; return null; };
      if (!needL && !needR) return no(`not past an outer deck (body ${bx0}..${bx1}, decks ${host.plates.map((d) => `${d.x0}..${d.x1}`).join(' ')})`);
      // (off an OUTER deck only: the body must end on one deck - past both ends only of a one-deck plate)
      if (host.plates.length > 1 && ((needL && bx1 > first.x1) || (needR && bx0 < last.x0))) return no('across a joint');
      const pad = Li(4), nL = needL ? needL + pad : 0, nR = needR ? needR + pad : 0;
      const berth = Li(8);
      const spans = [];
      if (nL) spans.push([first.x0 - E - nL - berth, first.x0 - E - 1]);
      if (nR) spans.push([last.x1 + E + 1, last.x1 + E + nR + berth]);
      for (const c of cities) for (const l of [c.main, ...c.rings.left, ...c.rings.right]) {
        if (!l || l === lot || !l.placed) continue;
        if (spans.some(([a, b]) => l.placed.worksR >= a && l.placed.worksL <= b)) return no(`#${l.owner}'s works in the way (need L${nL} R${nR})`);
      }
      if (nL && !PW.plates.extend(world, host, -1, nL, { dry: true })) return no(host.extendWhy);
      if (nR && !PW.plates.extend(world, host, 1, nR, { dry: true })) return no(host.extendWhy);
      if (nL && !PW.plates.extend(world, host, -1, nL)) return no(host.extendWhy);
      if (nR && !PW.plates.extend(world, host, 1, nR)) return no(host.extendWhy);
      lot.widenWhy = `extended L${nL} R${nR}`;
      return inPlaceTarget(city, lot, change);
    }
    // THE GROWTH ENGINE, stage 3 (the user's 12-14: a building never erases itself to build its upgraded
    // version - board/STAGE3-PLAN-wgm-12-14.md, PS's review): behind PW.GROW_ACCRETE the record keeps its
    // id, its plate and its cores, and takes the next canvas where it stands; the repair crews grow the
    // difference in the F2 order (each cell asked of PS's wouldHold), and what the old body had that the
    // new one does not want is taken out as material once the work is done (pw-repair's job end). A
    // SITE while it grows (PS's review: measured against the bigger blueprint it would read ruined at
    // the first look).
    const RETARGET_KEYS = ['canvas', 'ox', 'oy', 'ground', 'body', 'floors', 'stairs', 'doors', 'slots', 'panels', 'devices', 'windows',
      'storage', 'hatches', 'spine', 'strikeBand', 'gates', 'hangar', 'pad', 'runway', 'shaft', 'pit', 'floating'];
    function accreteInPlace(city, lot, t) {
      const rec = world.buildings[lot.owner - 1];
      if (!rec || !rec.canvas || rec.ruined || rec.dismantled || rec.takenUp || !world.repair || !t.host) return false;
      const c = t.next;
      const worldX = Math.round(lot.x - c.body.left - bodyWidth(c) / 2);
      const plate = PW.plates.levelUnder(t.host, worldX + c.body.left, worldX + c.body.right);
      if (!plate) return false;
      const oy = PW.plates.deckRow(plate) - c.ground;
      const prev = { x0: Math.min(rec.ox, worldX), x1: Math.max(rec.ox + rec.canvas.width, worldX + c.width) - 1,
        y0: Math.min(rec.oy, oy), y1: Math.max(rec.oy + rec.canvas.height, oy + c.height) - 1 };
      // (the cores stay where they are, their vaults with them - PS's review: each vault's blueprint is
      // frozen from the OLD canvas, in world cells, so the breach rule and the crews read the vault
      // it is, not whatever the new canvas draws over its box)
      for (const core of rec.cores || []) {
        const v = core.vault;
        if (!v || core.vaultPrint) continue;
        const cells = [];
        const oc = rec.canvas;
        for (let y = v.lid ?? v.top; y <= v.bottom; y += 1) for (let x = v.x0; x <= v.x1; x += 1) {
          const lx = x - rec.ox, ly = y - rec.oy;
          if (lx < 0 || ly < 0 || lx >= oc.width || ly >= oc.height) continue;
          const m = oc.mat[ly * oc.width + lx] & 63;
          if (m && m !== M.CORE) cells.push(x, y, m);
        }
        core.vaultPrint = cells;
      }
      // (PS's 12-19: a standing tap is kept unless its port moves - a forced retap on every level-up cleared the channel and
      // the next reconcile dug a new one beside it, the slab and dirt over the old falling loose under the work gate)
      const portWas = world.pipes && world.pipes.portOf ? world.pipes.portOf(rec.id, 'hm') : null;
      const fresh = PW.buildingRecord(world, { canvas: c, x: worldX, y: oy }, {});
      for (const k of RETARGET_KEYS) rec[k] = fresh[k];
      rec.level = t.after.level;
      // (pw-structure's caches, PS's list; the vents and the pace follow the canvas)
      rec.blueprint = undefined; rec.bpJob = undefined; rec.basePrint = undefined; rec.area = null;
      rec.vents = null; rec.paceCells = 0;
      // (a site while it grows: never ruined for standing short of the bigger blueprint)
      rec.site = true; rec.underConstruction = true; rec.asBuilt = null; rec.grownFrame = undefined; rec.mostSupport = null;
      rec.buildFree = true; rec.growing = true; rec.grewAt = world.tick || 0;
      // (N122, as placeLot paces a level bought by hand: the seed's main grows in its kind's time - the
      // clock starts now, or the old record's founding clock let it stand whole as soon as it was built:
      // pw-game-upgrade with the flag on, 8 s against 11)
      if (manual && (lot === city.main || lot.ring === -1) && GROW_SECS[city.kind]) { rec.paceSecs = GROW_SECS[city.kind]; rec.paceCells = 0; rec.paceAt = world.tick || 0; }
      rec.accrete = prev;
      // (as seat() does: the building's own cells are no gallery - the seal stays on the plate's air)
      for (let y = 0; y < c.height; y += 1) for (let x = 0; x < c.width; x += 1) {
        const wx = worldX + x, wy = oy + y, i = y * c.width + x;
        if (wx < 0 || wy < 0 || wx >= world.width || wy >= world.height || !(c.mat[i] || c.back[i])) continue;
        if (PW.getFlags(world, wx, wy) & FLAG.HOLLOW) PW.setFlag(world, wx, wy, FLAG.HOLLOW, false);
      }
      Object.assign(lot, t.after);
      lot.canvas = c;
      lot.plate = t.host.id;
      lot.placed = { ...lot.placed, x0: worldX, y0: oy, x1: worldX + c.width - 1, y1: oy + c.height - 1 };
      world.repair.jobs.delete(rec.id);
      world.repair.notify(rec.id);
      // (its root's tap, laid round the old body, is let go now - the lines' tap step lays it round the
      // body as it grows - and again when the growth is done: pw-repair's clearAccreted)
      const portNow = world.pipes && world.pipes.portOf ? world.pipes.portOf(rec.id, 'hm') : null;
      // (portOf answers a CELL INDEX, not a point - read as .x/.y it "moved" at every level-up and the tap was re-dug each
      // time; PS's catch 12-20. -1 is no port: moved only if it was one or is one now)
      const portMoved = (portWas ?? -1) !== (portNow ?? -1);
      if (portMoved && world.pipes && world.pipes.retap) world.pipes.retap(rec.id);
      city.accreted = (city.accreted || 0) + 1;
      return true;
    }
    function regrowInPlace(city, lot, change, opts = {}) {
      let t = inPlaceTarget(city, lot, change);
      if (!t && PW.GROWTH) t = widenTarget(city, lot, change);
      if (!t) return opts.widen && !PW.GROWTH ? regrowWider(city, lot, change) : false;
      if (PW.GROW_ACCRETE && accreteInPlace(city, lot, t)) return true;
      const was = {};
      for (const k of LOT_KEYS) was[k] = lot[k];
      eraseLot(lot, { keepGround: true });
      Object.assign(lot, t.after);
      lot.canvas = t.next;
      if (placeLot(city, lot, lot.x, { onPlate: t.host })) return true;
      Object.assign(lot, was);
      if (!placeLot(city, lot, lot.x, { onPlate: t.host })) note(city, 'a building could not be set back on its plate');
      return false;
    }
    // (a WING - a tower militarised, its second wing - is an add-on at the tower's side: it never lies
    // on the tower's own plate. Its lot alone re-lays its plate wider round the same centre, and only
    // where the wider works overlap no other lot's: nothing round it moves (pw-mil-join, s7, 12-13).
    // Rare, the side's own act - not the churn the engine removes.)
    function regrowWider(city, lot, change) {
      if (!lot.placed) return false;
      const was = {};
      for (const k of LOT_KEYS) was[k] = lot[k];
      change(lot);
      lot.canvas = null;
      const next = canvasFor(city, lot);
      const after = {};
      for (const k of LOT_KEYS) after[k] = lot[k];
      Object.assign(lot, was);
      const half = bodyWidth(next) / 2 + Li(30);
      const a = lot.x - half, b = lot.x + half;
      const others = [];
      for (const c of cities) for (const l of [c.main, ...c.rings.left, ...c.rings.right]) if (l && l !== lot && l.placed) others.push(l);
      if (others.some((l) => l.placed.worksR >= a && l.placed.worksL <= b)) return false;
      eraseLot(lot);
      Object.assign(lot, after);
      lot.canvas = next;
      if (placeLot(city, lot, lot.x)) return true;
      Object.assign(lot, was);
      if (!placeLot(city, lot, lot.x)) note(city, 'a building could not be set back');
      return false;
    }
    function regrowMain(city, level, variant) {
      const was = { level: city.main.level, variant: city.main.variant, canvas: city.main.canvas };
      city.main.level = level;
      if (variant) city.main.variant = variant;
      city.main.canvas = null;
      const next = canvasFor(city, city.main);
      const fits = PW.foundations && PW.foundations.plan && PW.foundations.plan(world, next, Math.round(city.main.x - next.body.left - bodyWidth(next) / 2), city.style);
      if (!fits) { Object.assign(city.main, was); return (city.regrow = 'none'); }
      eraseLot(city.main);
      city.main.canvas = next;
      if (placeLot(city, city.main, city.main.x)) return (city.regrow = 'grown');
      Object.assign(city.main, was);
      if (placeLot(city, city.main, city.main.x)) return (city.regrow = 'kept');
      note(city, 'the main could not be set again where it stood');
      return (city.regrow = 'lost');
    }
    function levelUp(city) {
      // (THE GROWTH ENGINE: the main grows in place if its bigger self lies on its own plate, and
      // the rings stay where they stand - no tightening re-seat. The city levels either way: its
      // level is what lets its towers come of age, each on its own plate.)
      if (PW.GROWTH) {
        if (!city.main.fixed && regrowInPlace(city, city.main, (l) => { l.level = Math.min(city.levelCap || 7, city.level + 2); })) {
          city.capEdge = { left: city.main.placed.worksL - Li(2), right: city.main.placed.worksR + Li(2) };
        }
        city.level += 1;
        // (a level lets a side stopped by water, upkeep or a mountain try again, as before - held
        // blocked for good, s3's town never reached its lake to bridge it: pw-lakes-water, 12-13)
        for (const side of ['left', 'right']) {
          if (city.blocked[side] && city.blocked[side] !== 'merged' && city.blocked[side] !== 'edge') city.blocked[side] = null;
        }
        paveSegment(city, city.edge.left, city.edge.right);
        note(city, `level ${city.level}`);
        return true;
      }
      // N3 adoption: a standing town's main is the god's own core building - it is never
      // erased or re-stamped; the rings tighten around it as it stands.
      if (!city.main.fixed) {
        // N33: the seat's own grandeur follows its rank - a later capital's main stays
        // below the first's even full-grown.
        const r = regrowMain(city, Math.min(city.levelCap || 7, city.level + 2));
        if (r === 'none' || r === 'lost') return false;
        city.capEdge = { left: city.main.placed.worksL - Li(2), right: city.main.placed.worksR + Li(2) };
      }
      city.level += 1;
      for (const side of ['left', 'right']) {
        seatChain(city, side, 0);
        if (city.blocked[side] && city.blocked[side] !== 'merged' && city.blocked[side] !== 'edge') city.blocked[side] = null;
      }
      paveSegment(city, city.edge.left, city.edge.right);
      note(city, `level ${city.level}: the centre tightens`);
      mountainRoad(city);
      return true;
    }
    // N104 (the user's): a mountain base come to half its height of levels (a base's top is MIL_TOP)
    // bores a road through its mountain - portals on the flats at each foot (pw-road-tunnels), once;
    // one already through it, anyone's, is the one it uses
    const MIL_TOP = 6;
    function mountainRoad(city) {
      if (PW.RETIRED) return;   // (the retirement: no runtime road boring - the labyrinth's roads instead)
      if (city.kind !== 'military' || city.setting !== 'mountain' || !PW.roadTunnels) return;
      if (city.level < Math.ceil(MIL_TOP / 2) || (city.tunnels || []).some((q) => q.road)) return;
      const b = barrierIn(city.x - 400, city.x + 400);
      if (!b || b.kind !== 'mountain') return;
      const [m0, m1] = mountainRange(b);
      if (!centreRange(m0, m1) && !PW.SIDE_TUNNELS) return;   // (a side range: no bore - over the top, turn 270)
      const r = PW.roadTunnels.forMountain(world, m0, m1, { side: city.faction || 'neutral', style: city.style, by: city.id, plain: !centreRange(m0, m1), from: city.x < (m0 + m1) / 2 ? 'a' : 'b' });
      if (r.ok) {
        (city.tunnels = city.tunnels || []).push({ road: r.tunnel.id, x0: m0, x1: m1 });
        note(city, r.tunnel.by === city.id ? 'the base bores a road through its mountain' : 'the base takes the road through its mountain');
      } else if (city.roadWhy !== r.note) { city.roadWhy = r.note; note(city, `the mountain: ${r.note}`); }
    }

    // ---- Farms (N46): fields first, outbuildings sometimes -----------------------------------
    function extendFields(city, side) {
      if (city.blocked[side] && city.blocked[side] !== 'water' && city.blocked[side] !== 'water-wide') return false;
      const dir = side === 'left' ? -1 : 1;
      const from = city.fieldEdge[side] + dir * Li(3);
      const len = Li(44) + rand.int(0, Li(26));
      const to = from + dir * len;
      if (Math.min(from, to) < Li(60) || Math.max(from, to) > world.width - Li(60)) { city.blocked[side] = 'edge'; return false; }
      const b = barrierIn(from, to);
      if (b) {
        if (b.kind === 'mountain') { city.blocked[side] = 'farm-mountain'; return false; }   // farms never cross
        if (b.x1 - b.x0 > FARM_BRIDGE_MAX) { city.blocked[side] = 'water-wide'; return false; }
        if (city.level < FARM_BRIDGE_LEVEL) { city.blocked[side] = 'water'; return false; }
        if (!city.bridges.some((g) => g.x0 === b.x0)) bridge(city, b, false);
        city.fieldEdge[side] = dir > 0 ? b.x1 + Li(3) : b.x0 - Li(3);
        city.blocked[side] = null;
        return true;
      }
      // (WARZONES: no field sown on scarred land - the farm waits for nature to grow back over it)
      if (warzone(from, to)) { city.warWait = (city.warWait || 0) + 1; return false; }
      // N54/N69: the farm smooths its land first - the slope KEEPS its relative height,
      // the shape just eased (never flattened to a line); what the smoothing cannot
      // touch, the old slope gate still judges.
      smoothGrade(from, to, FARM_GRADE.maxMove);
      for (let x = Math.min(from, to) + Li(16); x <= Math.max(from, to); x += 1) {
        if (Math.abs(surf(x) - surf(x - Li(16))) > Li(9)) { city.blocked[side] = 'farm-mountain'; return false; }
      }
      const other = claimed(from, to, city);
      if (other) {
        if (other.kind === 'military') {
          // N59: the base never stops the farm - the fields pass it and carry on beyond
          city.fieldEdge[side] = dir > 0 ? other.edge.right + CLAIM + Li(4) : other.edge.left - CLAIM - Li(4);
          if (!city.merged.has(other.id)) { city.merged.add(other.id); other.merged.add(city.id); linkLines(city, other); note(city, 'the fields pass the base'); }
          return true;
        }
        city.blocked[side] = 'merged';
        if (!city.merged.has(other.id)) { city.merged.add(other.id); other.merged.add(city.id); linkLines(city, other); note(city, `fields meet ${other.kind} ${other.id}`); }
        return false;
      }
      const field = ST.sowField(world, Math.min(from, to), Math.max(from, to), (x) => world.groundTop[x], rand);
      field.growth = 0.12;
      ST.drawCrop(world, field);
      field.stage = 0;
      city.fields.push(field);
      city.fieldEdge[side] = to;
      city.edge[side] = dir > 0 ? Math.max(city.edge[side], to) : Math.min(city.edge[side], to);
      city.blocked[side] = null;
      return true;
    }
    const FARM_OUT = ['barn', 'greenhouse', 'silos'];
    function farmOutbuilding(city, side) {
      // Outbuildings are the exception among the fields, never a march of their own: a blocked
      // side stays blocked, the map's edge stops them, and they stay few against the fields
      // (unchecked, a line of 46 barns once crawled thirteen thousand cells off the map).
      if (city.blocked[side]) return false;
      if (city.rings[side].length >= 2 + Math.floor(city.fields.length / 4)) return false;
      const dir = side === 'left' ? -1 : 1;
      const lot = { type: 'farm', level: 1 + rand.int(0, 1), ring: city.rings[side].length, side, bornLevel: city.level,
        variant: FARM_OUT[rand.int(0, FARM_OUT.length - 1)], seedN: seedN += 17, owner: 0 };
      const canvas = canvasFor(city, lot);
      const w = bodyWidth(canvas);
      const cursor = city.fieldEdge[side] + dir * Li(10);
      const far = cursor + dir * (w + Li(8));
      if (Math.min(cursor, far) < Li(80) || Math.max(cursor, far) > world.width - Li(80)) { city.blocked[side] = 'edge'; return false; }
      if (barrierIn(cursor, far) || claimed(cursor, far, city)) return false;
      if (warLot(cursor + dir * (w / 2 + Li(2)), w)) { city.warWait = (city.warWait || 0) + 1; return false; }   // (WARZONES)
      if (!pay(city, 'lot')) { city.blocked[side] = 'upkeep'; return false; }   // N4
      lot.canvas = canvas;
      lot.owner = allotOwner();
      if (!placeLot(city, lot, cursor + dir * (w / 2 + Li(2)))) { world.buildings.pop(); refund(city, 'lot'); return false; }
      city.rings[side].push(lot);
      city.fieldEdge[side] = dir > 0 ? lot.placed.worksR + Li(4) : lot.placed.worksL - Li(4);
      city.edge[side] = dir > 0 ? Math.max(city.edge[side], lot.placed.worksR) : Math.min(city.edge[side], lot.placed.worksL);
      return true;
    }

    // N55: dropped into the city, the military squeezes a vertical hangar between buildings
    // if a gap takes it, and otherwise merges into the nearest population tower - the tower
    // militarised: bulkier, harder walls and floors, an armour layer over its bones.
    function militariseDrop(city, x) {
      // (the user's 12-17 order 6: a side's capital grows its military at its FRONT - the ring facing the
      // middle - and only farms and homes at its back, the edge side)
      const front = city.faction === 'left' ? 'right' : city.faction === 'right' ? 'left' : null;
      for (const side of ['left', 'right']) {
        if (front && side !== front) continue;
        const dir = side === 'left' ? -1 : 1;
        const lots = city.rings[side];
        for (let i = 0; i < lots.length; i += 1) {
          if (!lots[i].placed) continue;
          const inner = i === 0 ? city.capEdge[side] : (dir > 0 ? lots[i - 1].placed.worksR : lots[i - 1].placed.worksL);
          const outer = dir > 0 ? lots[i].placed.worksL : lots[i].placed.worksR;
          if (dir > 0 ? outer <= inner : outer >= inner) continue;
          const lo = Math.min(inner, outer), hi = Math.max(inner, outer);
          if (x < lo + Li(20) || x > hi - Li(20)) continue;            // the drop must point into this gap
          if (hi - lo < L(116) + 2 * GAP_MIN) continue;           // the tower needs its slot
          const lot = { type: 'military', level: Math.max(1, city.level - 2), age: 0, ring: i, side, bornLevel: city.level,
            variant: 'tower', seedN: seedN += 17, owner: 0, gapWant: GAP_MIN + rand.int(Li(2), Li(8)) };
          lot.canvas = canvasFor(city, lot);
          lot.massEdge = i === 0 ? null : lots[i - 1].massEdge;
          if (!pay(city, 'mil')) return { ok: false, note: shortNote(city) };   // N4
          lot.owner = allotOwner();
          if (!placeLot(city, lot, Math.round((lo + hi) / 2))) { world.buildings.pop(); continue; }
          lots.splice(i, 0, lot);
          lots.forEach((l, k) => { l.ring = k; });
          layPodiums(city, side);
          layWingRunway(city, lot);
          note(city, 'a hangar tower squeezes in between the buildings');
          return { ok: true, city };
        }
      }
      // N67: a drop aimed AT an already-militarised tower grows its SECOND wing - add-ons
      // stand on the left, the right, or both sides, each joining the building beside it.
      const secondWing = (l) => {
        if (nearBlast(l.placed.worksL, l.placed.worksR)) return { ok: false, note: 'under fire - wait for the dust' };
        if (!pay(city, 'mil')) return { ok: false, note: shortNote(city) };   // N4
        if (PW.GROWTH) {
          clearWeld(l, 'weldL'); clearWeld(l, 'weldR');
          if (!regrowInPlace(city, l, (q) => { q.milBoth = true; }, { widen: true })) return { ok: false, note: 'the works would not fit' };
          note(city, 'the second wing goes up: add-ons both sides');
          return { ok: true, city };
        }
        l.milBoth = true; l.canvas = null;
        clearWeld(l, 'weldL'); clearWeld(l, 'weldR');
        seatChain(city, l.side, l.ring);
        if (!l.placed) { l.milBoth = false; l.canvas = null; seatChain(city, l.side, Math.min(l.ring, city.rings[l.side].length)); return { ok: false, note: 'the works would not fit' }; }
        layPodiums(city, l.side);
        note(city, 'the second wing goes up: add-ons both sides');
        return { ok: true, city };
      };
      for (const side of ['left', 'right']) for (const l of city.rings[side]) {
        if (l.mil && !l.milBoth && l.placed && x >= l.placed.worksL - Li(12) && x <= l.placed.worksR + Li(12)) return secondWing(l);
      }
      let best = null;
      for (const side of ['left', 'right']) for (const l of city.rings[side]) {
        if (l.type !== 'population' || l.mil || !l.placed) continue;
        if (!best || Math.abs(l.x - x) < Math.abs(best.x - x)) best = l;
      }
      // (with every tower already militarised, the drop falls to the nearest single wing)
      if (!best) {
        for (const side of ['left', 'right']) for (const l of city.rings[side]) {
          if (l.type !== 'population' || !l.mil || l.milBoth || !l.placed) continue;
          if (!best || Math.abs(l.x - x) < Math.abs(best.x - x)) best = l;
        }
        if (!best) return { ok: false, note: 'no tower to militarise' };
        return secondWing(best);
      }
      if (nearBlast(best.placed.worksL, best.placed.worksR)) return { ok: false, note: 'under fire - wait for the dust' };
      if (!pay(city, 'mil')) return { ok: false, note: shortNote(city) };   // N4
      if (PW.GROWTH) {
        if (!regrowInPlace(city, best, (q) => { q.mil = true; }, { widen: true })) return { ok: false, note: 'the works would not fit' };
        layWingRunway(city, best);
        note(city, 'a tower is militarised: armour over its bones');
        return { ok: true, city };
      }
      best.mil = true; best.canvas = null;
      seatChain(city, best.side, best.ring);
      if (!best.placed) { best.mil = false; best.canvas = null; seatChain(city, best.side, Math.min(best.ring, city.rings[best.side].length)); return { ok: false, note: 'the works would not fit' }; }
      layPodiums(city, best.side);
      layWingRunway(city, best);
      note(city, 'a tower is militarised: armour over its bones');
      return { ok: true, city };
    }
    // N55: the bases of armoured neighbours merge - an armoured tie below grade redesigns the
    // ground between them into one defensive footing, a hazard seam at the surface.
    function layPodiums(city, side) {
      if (PW.BACK_GRID) return;   // (three layers: the ground stays)
      const lots = city.rings[side];
      const armoured = (l) => l && l.placed && (l.mil || l.variant === 'tower');
      for (let i = 0; i + 1 < lots.length; i += 1) {
        const a = lots[i], b2 = lots[i + 1];
        if (!armoured(a) || !armoured(b2)) continue;
        const [L, R] = a.placed.worksR < b2.placed.worksR ? [a, b2] : [b2, a];
        const x0 = L.placed.worksR + 1, x1 = R.placed.worksL - 1;
        if (x1 - x0 < Li(2) || x1 - x0 > 160 / SCALE_K) continue;
        for (let x = x0; x <= x1; x += 1) {
          const g = world.groundTop[x];
          // the apron is FLUSH with the grade - the grass row becomes plate, no step to climb
          for (let y = g; y <= g + Li(5); y += 1) {
            const id = PW.get(world, x, y) & 63;
            if (id === M.FOUNDATION) break;
            if (id !== M.GRASS && id !== M.TOPSOIL && id !== M.SOIL) continue;
            PW.set(world, x, y, M.FOUNDATION, Q);
            const hazard = y === g && ((x * SCALE_K) & 7) < 3;
            PW.setLayer(world, 'paint', x, y, PW.abgr ? PW.abgr(...(hazard ? [196, 164, 58, 255] : y === g ? [96, 100, 106, 255] : ((x + y) & 1) ? [74, 78, 84, 255] : [64, 67, 73, 255])) : 0);
          }
          PW.setLayer(world, 'deco', x, g - 1, 0);   // the grass blades over the apron are cleared
        }
        clearSimAround(x0, world.groundTop[x0] - Li(2), x1, world.groundTop[x1] + Li(8));
      }
    }

    // N57: a military base gets its runway for the planes and mechs - graded level with the
    // hangar floor out from the door, paved the settlements' way. Laid at the drop and again
    // after each level-up (the door moves as the base grows).
    function layRunway(city) {
      const rec = world.buildings[city.main.owner - 1];
      if (!rec || !rec.runway || !ST.paveRunway) return;
      const len = Math.min(rec.runway.length || Li(380), Li(380));
      const from = rec.runway.from, dir = rec.runway.direction, end = from + dir * len;
      if (Math.min(from, end) < Li(60) || Math.max(from, end) > world.width - Li(60)) return;
      if (barrierIn(Math.min(from, end), Math.max(from, end))) return;   // never over water or a flank
      // (the user's, 2026-12-03: nor over another building's works - with no clear strip the hangar
      // simply has no runway; it was never a condition of the base)
      const lo = Math.min(from, end), hi = Math.max(from, end);
      if ((world.buildings || []).some((b) => b && b.body && b.id !== rec.id && !b.dismantled && (b.works ? b.works[1] : b.body.right) >= lo && (b.works ? b.works[0] : b.body.left) <= hi)) {
        city.runwayNote = 'no room'; return;
      }
      ST.terracePad(world, Math.min(from, end), Math.max(from, end), rec.ground);
      ST.paveRunway(world, from, dir, len, rec.ground, city.style);
      for (let x = Math.min(from, end) - Li(2); x <= Math.max(from, end) + Li(2); x += 1) PW.refreshGroundTop(world, x);
      clearSimAround(Math.min(from, end), rec.ground - Li(6), Math.max(from, end), rec.ground + Li(8));
      city.runway = { from, to: end, y: rec.ground };
      if (dir > 0) city.edge.right = Math.max(city.edge.right, end + Li(4));
      else city.edge.left = Math.min(city.edge.left, end - Li(4));
      note(city, 'the runway is laid');
    }
    // N65: a militarised tower's wing lays its own runway - a strip out from the wing's foot
    // at the grade, paved the settlements' way. The PAD stops short of the next building, but
    // the PAVING runs on into its apron (the user's rule: runways merge with the base of farm
    // and population buildings) - it rides the podium plates, cutting nothing.
    function layWingRunway(city, lot) {
      if (!ST.paveRunway || !ST.terracePad || !lot.placed) return;
      const dir = lot.side === 'left' ? -1 : 1;
      const from = dir > 0 ? lot.placed.worksR + Li(2) : lot.placed.worksL - Li(2);
      const lots = city.rings[lot.side];
      const next = lots[lot.ring + 1];
      const open = next && next.placed ? Math.abs((dir > 0 ? next.placed.worksL : next.placed.worksR) - from) - Li(4) : Li(150);
      let padLen = Math.max(Li(24), Math.min(Li(170), open));
      let paveLen = Math.min(Li(200), padLen + (next && next.placed ? Li(26) : 0));
      let end = from + dir * paveLen;
      if (Math.min(from, end) < Li(60) || Math.max(from, end) > world.width - Li(60)) { city.runwayNote = 'edge'; return; }
      // a pond or a flank in the way shortens the strip - the runway stops at the shore.
      // Even a short strip is laid: between towers it is the apron joining the two bases.
      const bar = barrierIn(Math.min(from, end), Math.max(from, end));
      if (bar) {
        const stop = dir > 0 ? bar.x0 - Li(6) : bar.x1 + Li(6);
        paveLen = Math.max(0, Math.abs(stop - from) - Li(2));
        padLen = Math.min(padLen, paveLen);
        if (paveLen < Li(18)) { city.runwayNote = `shore at ${bar.x0}..${bar.x1}`; return; }
        end = from + dir * paveLen;
      }
      city.runwayNote = `laid ${paveLen}`;
      const g = world.groundTop[from];
      const padEnd = from + dir * padLen;
      ST.terracePad(world, Math.min(from, padEnd), Math.max(from, padEnd), g);
      ST.paveRunway(world, from, dir, paveLen, g, city.style);
      for (let x = Math.min(from, end) - Li(2); x <= Math.max(from, end) + Li(2); x += 1) PW.refreshGroundTop(world, x);
      clearSimAround(Math.min(from, end), g - Li(6), Math.max(from, end), g + Li(8));
      note(city, 'the wing lays its runway');
    }
    // N65: a re-seat beside a wing regrows the ground over its strip - so, like the base
    // runways (laid again after each level-up), the wings' strips are mended as the city
    // settles: one a step at most, under the heavy-work budget.
    function mendWingRunways(city) {
      for (const side of ['left', 'right']) {
        for (const l of city.rings[side]) {
          if (!l.placed || !(l.mil || (l.type === 'military' && l.variant === 'tower'))) continue;
          const dir = side === 'left' ? -1 : 1;
          const x = (dir > 0 ? l.placed.worksR : l.placed.worksL) + dir * Li(12);
          if (x < 2 || x >= world.width - 2) continue;
          // judge by the MATERIAL, not the flag: a re-seat's regrow turns the asphalt back
          // to grass but the ROAD flag survives it, and a flag test slept through the ruin
          const id = PW.get(world, x, world.groundTop[x]) & 63;
          if (id === M.ASPHALT || id === M.ROADBED) continue;
          layWingRunway(city, l);
          return true;
        }
      }
      return false;
    }
    // N66/N67: the merged mass reads as ONE building - no slot of air between a wing and
    // the building it reaches toward. A settle pass welds the gap world-side, the N58 way:
    // the wing's floor rows carried across as gallery slabs, the roof rows carried over
    // (the host's terrace design on a sloped tower), the band between back-filled, and a
    // doorway cut into the neighbour at every floor with a room behind the wall. The weld
    // belongs to the wing's owner; a dismantled wing takes it up (eraseLot wipes weldSpan),
    // and a re-seated neighbour gets it laid afresh (the signature goes stale).
    // (KIT is declared further down; the kit global is loaded first. The weld works in world space
    // against reduced buildings: the kit's storey, slab and door at this scale)
    // (item 10: at the drawings' own reduction, PW.SCALE.build)
    const WB = (PW.SCALE && PW.SCALE.build) || SCALE_K, Wi = (n) => Math.max(1, Math.round(n / WB));
    const S = SCALE_K === 1 ? PW.buildingKit.S : { FLOOR: Wi(PW.buildingKit.S.FLOOR), SLAB: Wi(PW.buildingKit.S.SLAB), DOOR_H: Wi(PW.buildingKit.S.DOOR_H) };
    function clearWeld(l, key) {
      const w = l[key];
      if (!w) { l[key] = null; return; }
      // (N97: exactly the cells the weld laid - its runs reach into the buildings' recesses, and a
      // box round them took the wing's own glacis with it, the wing being the weld's owner too)
      const take = (x, y) => {
        if (PW.getOwner(world, x, y) !== l.owner) return;
        PW.set(world, x, y, M.AIR, Q);
        PW.setLayer(world, 'paint', x, y, 0);
        PW.setLayer(world, 'back', x, y, 0);
        PW.setOwner(world, x, y, 0);
      };
      if (w.cells) for (const i of w.cells) take(i % world.width, (i / world.width) | 0);
      else if (w.span) {
        const [wx0, wx1, wy0, wy1] = w.span;
        for (let y = Math.max(2, wy0); y <= Math.min(world.height - 2, wy1); y += 1) for (let x = wx0; x <= wx1; x += 1) take(x, y);
      }
      l[key] = null;
    }
    function weldWingAt(city, l, n, dir) {
      const key = dir > 0 ? 'weldR' : 'weldL';
      const a = dir > 0 ? l.placed.worksR + 1 : n.placed.worksR + 1;
      const b = dir > 0 ? n.placed.worksL - 1 : l.placed.worksL - 1;
      const gapW = b - a + 1;
      // (N94 stands the outer rings further apart: a wing still meets its neighbour across it)
      if (gapW < 1 || gapW > L(66)) return false;
      // N97: the faces are met as they STAND - so the weld waits until both buildings have risen
      // (N73, as the joints do), and is laid once more when both are whole: a weld laid round a
      // blueprint met no face and carried nothing across (the user's gaps).
      if (stillBuilding(l) || stillBuilding(n)) return false;
      const rec = world.buildings[l.owner - 1], nrec = world.buildings[n.owner - 1];
      const whole = (r) => ((r && r.health) || 0) >= 0.99 ? 1 : 0;
      // (and looked over again each minute: the crews finishing either face can take a pocket of
      // the weld's back wall with them)
      const sig = `${n.placed.x0}|${a}|${whole(rec)}${whole(nrec)}|${Math.floor((world.tick || 0) / 3600)}`;
      if (l[key] && l[key].sig === sig) return false;
      const wing = (rec.floors || []).filter((f) => f.wing).sort((p, q) => p.y - q.y);
      if (!wing.length) return false;
      clearWeld(l, key);
      const sloped = ['setback', 'tapered', 'crown', 'spire', 'needle'].includes(l.variant || '');
      const wingTopY = wing[0].y - S.FLOOR + S.SLAB;   // the wing's roof band sits here
      const backTone = (x, y) => ((((x + y) * SCALE_K) % 9) ? [34, 38, 46] : [40, 45, 54]);
      const slabRow = new Map();
      for (const f of wing) for (let r = 0; r < S.SLAB; r += 1) slabRow.set(f.y + r, r);
      // N97: every row of the merged height is carried across from the one building's face to
      // the other's - the faces as they stand, not the lots' works lines: a sloped tower's
      // storeys recede inside its works, and a weld laid between the works lines left open air
      // either side of it (and a band under each slab bare). Roof rows as the roof, floor rows
      // as gallery slabs, every row between them back-walled, all of it the wing's.
      const xc = Math.round((a + b) / 2);
      const open = (x, y) => (PW.get(world, x, y) & 63) === M.AIR && !PW.getLayer(world, 'back', x, y) && !PW.getOwner(world, x, y);
      const own = (x, y) => { const o = PW.getOwner(world, x, y); return o === l.owner || o === n.owner; };
      const REACH = Li(70);
      let spanL = a, spanR = b;
      const faceAt = new Map();   // row -> the neighbour's face met there
      const laid = [];            // every cell the weld lays (clearWeld takes up exactly these)
      const bottomY = world.groundTop[Math.max(0, Math.min(world.width - 1, xc))];
      for (let yy = wingTopY - 1; yy < bottomY; yy += 1) {
        if (!open(xc, yy)) continue;
        let L = xc, R = xc;
        while (xc - L < REACH && open(L - 1, yy)) L -= 1;
        while (R - xc < REACH && open(R + 1, yy)) R += 1;
        // (closed in on both sides by the two buildings - else it is sky or ground, not a gap)
        if (!own(L - 1, yy) || !own(R + 1, yy)) continue;
        faceAt.set(yy, dir > 0 ? R + 1 : L - 1);
        spanL = Math.min(spanL, L); spanR = Math.max(spanR, R);
        for (let x = L; x <= R; x += 1) {
          if (yy <= wingTopY) {
            PW.set(world, x, yy, sloped ? M.CONCRETE : M.STEEL, Q);
            PW.setLayer(world, 'paint', x, yy, PW.abgr(...(sloped ? [104, 106, 110, 255] : ((((x * SCALE_K) >> 1) & 1) ? [196, 164, 58, 255] : [64, 68, 74, 255]))));
          } else if (slabRow.has(yy)) {
            PW.set(world, x, yy, M.STEEL, Q);
            PW.setLayer(world, 'paint', x, yy, PW.abgr(...(slabRow.get(yy) === 0 ? [88, 92, 100, 255] : [56, 60, 68, 255])));
          } else PW.setLayer(world, 'back', x, yy, PW.abgr(...backTone(x, yy), 255));
          PW.setOwner(world, x, yy, l.owner);
          laid.push(yy * world.width + x);
        }
      }
      // ...and no pocket of open air is left sealed in the joined mass: between the two
      // buildings' middles, under the wing's roof, a run with neither cell nor back wall closed
      // in on both sides by the two (an armour skin's plates and belts round a recess left
      // some) is back-walled, the wing's
      const recN = world.buildings[n.owner - 1];
      const mid = (r, p) => (r && r.body ? Math.round((r.body.left + r.body.right) / 2) : Math.round((p.worksL + p.worksR) / 2));
      const px0 = Math.min(mid(rec, l.placed), mid(recN, n.placed)), px1 = Math.max(mid(rec, l.placed), mid(recN, n.placed));
      for (let yy = wingTopY - 1; yy < bottomY; yy += 1) {
        let x = px0;
        while (x <= px1) {
          if (!open(x, yy)) { x += 1; continue; }
          let e = x;
          while (e <= px1 && open(e, yy)) e += 1;
          // (N121: the taller gate halls stand the towers further apart at their feet - pockets up
          // to the joint's reach)
          // (a face's own sill or a crown's step a cell proud of it still closes the pocket in)
          const shut = (q) => own(q, yy) || own(q, yy - 1) || own(q, yy + 1);
          if (e <= px1 && e - x < Li(60) && (shut(x - 1) || shut(x - 2)) && (shut(e) || shut(e + 1))) {
            for (let k = x; k < e; k += 1) {
              PW.setLayer(world, 'back', k, yy, PW.abgr(...backTone(k, yy), 255));
              PW.setOwner(world, k, yy, l.owner);
              laid.push(yy * world.width + k);
            }
            spanL = Math.min(spanL, x); spanR = Math.max(spanR, e - 1);
          }
          x = e;
        }
      }
      // a doorway into the neighbour at every floor with a room behind its wall - cut where its
      // face stands at that row
      for (const f of wing) {
        const face = faceAt.get(f.y - Li(2));
        const wallX0 = face !== undefined ? (dir > 0 ? face : face - Li(7)) : (dir > 0 ? n.placed.worksL : n.placed.worksR - Li(7));
        const probeX = dir > 0 ? wallX0 + Li(9) : wallX0 - Li(2);
        let roomRows = 0;
        for (let yy = f.y - S.DOOR_H; yy < f.y; yy += 1) {
          if ((PW.get(world, probeX, yy) & 63) === M.AIR && PW.getLayer(world, 'back', probeX, yy)) roomRows += 1;
        }
        if (roomRows < S.DOOR_H * 0.6) continue;
        for (let yy = f.y - S.DOOR_H; yy < f.y; yy += 1) {
          for (let d = 0; d < Li(8); d += 1) {
            const x = wallX0 + d;
            if (PW.getOwner(world, x, yy) !== n.owner) continue;
            const id = PW.get(world, x, yy) & 63;
            if (!PW.mat.structural[id] && id !== M.GLASS) continue;
            PW.set(world, x, yy, M.AIR, Q);
            PW.setLayer(world, 'paint', x, yy, 0);
            if (!PW.getLayer(world, 'back', x, yy)) PW.setLayer(world, 'back', x, yy, PW.abgr(40, 44, 52, 255));
          }
        }
      }
      l[key] = { sig, span: [spanL, spanR, wingTopY - Li(2), bottomY], cells: laid };
      clearSimAround(spanL - Li(2), wingTopY - Li(4), spanR + Li(2), bottomY + Li(4));
      note(city, 'the wing is welded to its neighbour: one building');
      return true;
    }
    function weldWings(city) {
      for (const side of ['left', 'right']) {
        const lots = city.rings[side];
        const dir = side === 'left' ? -1 : 1;
        for (const l of lots) {
          if (!l.mil || !l.placed) continue;
          const out = lots[l.ring + 1];
          if (out && out.placed && weldWingAt(city, l, out, dir)) return true;
          // N67: a both-sided tower also joins the building on its inner flank
          if (l.milBoth) {
            const inn = l.ring > 0 ? lots[l.ring - 1] : null;
            if (inn && inn.placed && weldWingAt(city, l, inn, -dir)) return true;
          }
        }
      }
      return false;
    }
    // N57: the bases of population and farm buildings adapt to the military's terrain changes
    // as it grows - a neighbour whose facing lots sit on reshaped ground re-seats there.
    function adaptNeighbours(milCity) {
      if (PW.GROWTH) return;   // (the growth engine: a placed lot never moves - see regrowInPlace)
      const clL = milCity.edge.left - CLAIM, clR = milCity.edge.right + CLAIM;
      for (const other of cities) {
        if (other === milCity || other.kind === 'military') continue;
        const side = other.x < milCity.x ? 'right' : 'left';
        const lots = other.rings[side];
        // N59: the base grew - lots held beyond it move their hold out with it, and any lot
        // the new works now reach under re-seats clear of them.
        for (const lot of lots) {
          if (lot.massEdge == null) continue;
          if (lot.massEdge > clL && lot.massEdge < clR) lot.massEdge = other.x < milCity.x ? clR + Li(6) : clL - Li(6);
        }
        for (let i = 0; i < lots.length; i += 1) {
          const lot = lots[i];
          if (!lot.placed) continue;
          if (lot.placed.worksR >= clL && lot.placed.worksL <= clR) {
            seatChain(other, side, lot.ring);
            note(other, 'the town makes room for the base');
            break;
          }
        }
        for (let i = Math.max(0, lots.length - 2); i < lots.length; i += 1) {
          const lot = lots[i];
          if (!lot.placed || lot.groundSig === undefined) continue;
          if (apronSig(lot.placed) === lot.groundSig) continue;
          seatChain(other, side, lot.ring);
          note(other, 'the town re-seats around the military works');
          break;
        }
      }
    }

    // ---- Military ----------------------------------------------------------------------------
    const MIL_MAIN = ['compound', 'fortress', 'command', 'bastion'];
    // The user's (2026-12-02): the base's TOWER stands apart from its hangar, a building of its own
    // - on the hangar's back, the side away from the door and the runway, a short gap between. It is
    // the first lot of that side's ring, it rises with the base's level (re-stamped at the same x:
    // the hangar keeps its width at every level, the annex's ground held from the first), and it
    // deploys nothing (a post to the game: canvas meta.post).
    function layMast(city) {
      if (!SPLIT_BASES() || !city.main || !city.main.placed) return false;
      const rec = world.buildings[city.main.owner - 1];
      const facing = rec && rec.canvas && rec.canvas.meta ? rec.canvas.meta.facing || 1 : 1;
      const side = facing > 0 ? 'left' : 'right', dir = side === 'left' ? -1 : 1;
      let lot = city.rings[side].find((l) => l.variant === 'mast');
      if (lot && PW.GROWTH) return regrowInPlace(city, lot, (l) => { l.level = city.level; });
      if (lot) {
        eraseLot(lot);
        lot.level = city.level; lot.canvas = null;
        if (placeLot(city, lot, lot.x)) return true;
        city.rings[side] = city.rings[side].filter((l) => l !== lot);
        city.rings[side].forEach((l, i) => { l.ring = i; });
        return false;
      }
      lot = { type: 'military', variant: 'mast', level: city.level, ring: 0, side, bornLevel: city.level, seedN: seedN += 17, owner: 0 };
      const canvas = canvasFor(city, lot);
      const w = bodyWidth(canvas);
      const cursor = (dir > 0 ? city.main.placed.worksR : city.main.placed.worksL) + dir * 14;
      if (barrierIn(Math.min(cursor, cursor + dir * (w + 8)), Math.max(cursor, cursor + dir * (w + 8)))) { note(city, 'no room for its tower'); return false; }
      lot.canvas = canvas;
      lot.owner = allotOwner();
      if (!placeLot(city, lot, cursor + dir * (w / 2 + 2))) { world.buildings.pop(); note(city, 'no ground for its tower'); return false; }
      city.rings[side].unshift(lot);
      city.rings[side].forEach((l, i) => { l.ring = i; });
      city.edge[side] = dir > 0 ? Math.max(city.edge[side], lot.placed.worksR + 2) : Math.min(city.edge[side], lot.placed.worksL - 2);
      note(city, 'its tower stands apart');
      return true;
    }
    // A base digs in deeper: a level up, its main re-stamped the bigger variant.
    function militaryLevelUp(city) {
      // (THE GROWTH ENGINE: the main digs in deeper in place on its own plate, its tower likewise;
      // the neighbours' lots are no longer re-seated round it)
      if (PW.GROWTH) {
        const L = city.level + 1;
        if (!regrowInPlace(city, city.main, (l) => { l.level = L; l.variant = MIL_MAIN[Math.min(3, (L - 1) >> 1)]; })) return false;
        city.level = L;
        city.capEdge = { left: city.main.placed.worksL - Li(2), right: city.main.placed.worksR + Li(2) };
        city.edge = { left: Math.min(city.edge.left, city.capEdge.left), right: Math.max(city.edge.right, city.capEdge.right) };
        layRunway(city);
        layMast(city);
        basePerimeter(city);
        note(city, `dug in deeper: level ${city.level}`);
        mountainRoad(city);
        return true;
      }
      // (only where the bigger main fits: planned on the land under the standing one before it is
      // taken down - erased first, on uneven ground neither the bigger nor the old main could be set
      // again, and the base was left with none (seed 11 at scale 2, pw-mil-exits))
      const was = { level: city.main.level, variant: city.main.variant, canvas: city.main.canvas };
      city.main.level = city.level + 1;
      city.main.variant = MIL_MAIN[Math.min(3, (city.level + 1 - 1) >> 1)];
      city.main.canvas = null;
      const next = canvasFor(city, city.main);
      const fits = PW.foundations && PW.foundations.plan && PW.foundations.plan(world, next, Math.round(city.main.x - next.body.left - bodyWidth(next) / 2), city.style);
      if (!fits) { Object.assign(city.main, was); return false; }
      city.main.canvas = next;
      city.level += 1;
      eraseLot(city.main);
      city.main.level = city.level;
      if (!placeLot(city, city.main, city.main.x)) { city.main.level -= 1; city.main.canvas = null; placeLot(city, city.main, city.main.x); }
      if (!city.main.placed) { city.level -= 1; Object.assign(city.main, was); placeLot(city, city.main, city.main.x); return false; }
      city.capEdge = { left: city.main.placed.worksL - Li(2), right: city.main.placed.worksR + Li(2) };
      city.edge = { left: Math.min(city.edge.left, city.capEdge.left), right: Math.max(city.edge.right, city.capEdge.right) };
      layRunway(city);          // N57: the door moved with the bigger base - the strip follows
      layMast(city);            // (its tower rises with the level, re-stamped where it stands)
      basePerimeter(city);      // N89: the fences go out with it (and onto its new record's gates)
      adaptNeighbours(city);    // N57: the neighbours' bases adapt to the reshaped ground
      note(city, `dug in deeper: level ${city.level}`);
      mountainRoad(city);
      return true;
    }
    function militaryAct(city) {
      // (N116: in a match a base levels only when its side pays for it - see upgrade)
      if (!manual && city.actions % 3 === 2 && city.level < MIL_TOP && !nearBlast(city.capEdge.left, city.capEdge.right)) return militaryLevelUp(city);
      const side = city.actions % 2 ? 'left' : 'right';
      // N89 (the user's): the base spreads over smaller buildings round its main - a watchtower, a
      // barracks, a bunker - more of them as it levels (POSTS_MOST by level, each side)
      const most = PW.NO_POSTS ? 0 : Math.min(3, 1 + (city.level >> 1));
      // (its own tower is no post: it never counts against them)
      if (city.rings[side].filter((l) => l.variant !== 'mast').length >= most) return false;
      const dir = side === 'left' ? -1 : 1;
      const ring = city.rings[side].length;
      const lot = { type: 'military', level: 1, ring, side, bornLevel: city.level,
        variant: POST_KINDS[(ring + (side === 'left' ? 0 : 1)) % POST_KINDS.length], seedN: seedN += 17, owner: 0 };
      // N155 (the user's): a hangar, standing apart, only where the ground is open - one a base,
      // from its second level, never on a mountain: the run out from its edge level and dry
      // (a split base's main IS its hangar - no second one: the posts stay watchtower, barracks, bunker)
      if (!PW.OLD_BASES && !SPLIT_BASES() && city.level >= 2 && city.setting !== 'mountain'
        && ![...city.rings.left, ...city.rings.right].some((l) => l.variant === 'hangar')) {
        const a = city.edge[side] + dir * Li(14), b = a + dir * Li(250);
        let lo = Infinity, hi = -Infinity, dry = true;
        for (let x = Math.round(Math.min(a, b)); x <= Math.max(a, b) && dry; x += Li(4)) {
          if (x < Li(60) || x > world.width - Li(60)) { dry = false; break; }
          const g = world.groundTop[x];
          if ((PW.get(world, x, g) & 63) === M.WATER) dry = false;
          lo = Math.min(lo, g); hi = Math.max(hi, g);
        }
        if (dry && hi - lo <= Li(12)) lot.variant = 'hangar';
      }
      const canvas = canvasFor(city, lot);
      const w = bodyWidth(canvas);
      const cursor = city.edge[side] + dir * Li(14);
      {
        // (a base's posts may stand on its own side's capital's claimed ground - not on its lots)
        const x0p = Math.min(cursor, cursor + dir * (w + Li(8))), x1p = Math.max(cursor, cursor + dir * (w + Li(8)));
        const lotIn = (c) => [c.main, ...c.rings.left, ...c.rings.right].some((q) => q && q.placed && q.placed.worksR >= x0p && q.placed.worksL <= x1p);
        let by = claimed(cursor, cursor + dir * (w + Li(8)), city);
        if (by && city.faction && by.faction === city.faction && by.kind !== 'military' && !lotIn(by)) by = null;
        const bar = barrierIn(cursor, cursor + dir * (w + Li(8)));
        if (bar || by) {
          const why = bar ? `a ${bar.kind} in the way` : `${by.kind} ${by.id}'s ground`;
          if (city.ringWhy !== `${side}:${why}`) { city.ringWhy = `${side}:${why}`; note(city, `no room on the ${side}: ${why}`); }
          return false;
        }
      }
      if (!pay(city, 'lot')) { city.blocked[side] = 'upkeep'; return false; }   // N4
      lot.canvas = canvas;
      lot.owner = allotOwner();
      if (!placeLot(city, lot, cursor + dir * (w / 2 + Li(2)))) { world.buildings.pop(); refund(city, 'lot'); return false; }
      city.rings[side].push(lot);
      city.edge[side] = dir > 0 ? lot.placed.worksR + Li(2) : lot.placed.worksL - Li(2);
      if (!PW.NO_LANE_GRADING) gradeLane(city.capEdge[side], dir > 0 ? lot.placed.worksL : lot.placed.worksR);   // N3 vehicle rule
      paveSegment(city, city.capEdge[side], dir > 0 ? lot.placed.worksL : lot.placed.worksR);
      refreshSigs(city, Math.min(city.capEdge[side], lot.placed.worksL), Math.max(city.capEdge[side], lot.placed.worksR));
      basePerimeter(city);
      return true;
    }
    // N89: the base's perimeter - at its outer edge each side a barrier across the way in: concrete
    // T-wall blocks on the side facing the enemy, a chain-link fence topped with barbed wire on the
    // other, FENCE_H high - over a man's step (they stop troopers), under a hull's (tanks drive
    // over them). They are the main building's works, marked as its gate piers (record.gates), so
    // the base's own men pass them as they pass its halls; another side's are stopped.
    const POST_KINDS = ['watchtower', 'barracks', 'bunker'];
    const FENCE_H = Li(13);
    function basePerimeter(city) {
      const rec = city.main && world.buildings[city.main.owner - 1];
      if (!rec || !rec.body) return;
      const foe = city.faction === 'left' ? 1 : city.faction === 'right' ? -1 : 0;
      city.fences = city.fences || {};
      for (const side of ['left', 'right']) {
        const dir = side === 'left' ? -1 : 1;
        // (laid afresh each time: the base may have grown out, or its main been raised a new record)
        const old = city.fences[side];
        if (old) for (const [x, y] of old.cells) if (PW.getOwner(world, x, y) === old.owner) {
          PW.set(world, x, y, M.AIR, { quiet: true }); PW.setOwner(world, x, y, 0);
          if (FLAG.FENCE) PW.setFlag(world, x, y, FLAG.FENCE, false);
        }
        // (and its dressing - the cages, wire, boom and plate - where it still shows)
        if (old && old.dress) for (const [layer, x, y, v] of old.dress) if (PW.getLayer(world, layer, x, y) === v) PW.setLayer(world, layer, x, y, 0);
        const wall = dir === foe;   // (the T-walls face the enemy)
        const thick = wall ? Li(3) : 1, cells = [];
        // (the first open stretch of ground out past the base's edge - its works, a runway's end, a
        // tree's trunk are passed over)
        const openAt = (xs) => {
          for (let k = 0; k < thick; k += 1) {
            const x = xs + dir * k, g = world.groundTop[x];
            if (Math.abs(g - world.groundTop[xs]) > Li(2)) return false;
            for (let y = g - FENCE_H; y < g; y += 1) if (!PW.mat.open[PW.get(world, x, y) & 63] || PW.getOwner(world, x, y)) return false;
          }
          return true;
        };
        // N154 push (PS's find, 2026-11-28): a wall sited at the lip of the base's plateau stood
        // over a bank neither man nor tank could climb - nobody outside ever REACHED it, and a
        // barrier nobody reaches guards nothing. So the approach is judged too: 40 cells out past
        // the wall the ground must come up to its foot the way a trooper walks (a step at most 5
        // a column, no water). The first spot whose approach walks wins; failing every one, the
        // first open spot keeps the old behaviour - a fence at the lip beats no fence at all.
        const approachable = (xs) => {
          let prev = world.groundTop[xs + dir * thick];
          for (let k = thick; k < thick + Li(40); k += 1) {
            const x = xs + dir * k;
            if (x < Li(40) || x > world.width - Li(40)) return false;
            const g = world.groundTop[x];
            if (Math.abs(g - prev) > Li(5) || (PW.get(world, x, g) & 63) === M.WATER) return false;
            prev = g;
          }
          return true;
        };
        let x0 = null, fallback = null;
        for (let off = Li(10); off <= Li(200) && x0 === null; off += Li(3)) {
          const xs = Math.round(city.edge[side] + dir * off);
          if (!openAt(xs)) continue;
          if (fallback === null) fallback = xs;
          if (approachable(xs)) x0 = xs;
        }
        if (x0 === null) x0 = fallback;
        const ok = x0 !== null;
        rec.gates = (rec.gates || []).filter((q) => q.fence !== side);
        if (!ok) { city.fences[side] = null; continue; }
        // N155 + N163 (the user's): drawn from the photos - on the enemy's side a precast T-wall
        // block (a ribbed face, the joint, its foot), a row of sand-filled HESCO cages behind it and
        // concertina wire over; on the home side the gate: steel posts and a striped boom, the
        // faction's emblem on a plate at the post, chain-link and wire either way. Every cell of
        // it FLAG.FENCE (own units pass, an enemy's troopers are stopped, tanks drive over).
        const open = (x, y) => PW.mat.open[PW.get(world, x, y) & 63];
        const dress = [];
        const dressAt = (layer, x, y, c) => {
          if (!open(x, y) || PW.getOwner(world, x, y)) return;
          const v = PW.abgr(c[0], c[1], c[2]);
          PW.setLayer(world, layer, x, y, v); dress.push([layer, x, y, PW.getLayer(world, layer, x, y)]);
        };
        const backAt = (x, y, c) => dressAt('back', x, y, c), decoAt = (x, y, c) => dressAt('deco', x, y, c);
        for (let k = 0; k < thick; k += 1) {
          const x = x0 + dir * k, g = world.groundTop[x];
          for (let y = g - FENCE_H; y < g; y += 1) {
            const up = g - 1 - y;
            const c = wall ? ((up * SCALE_K) < 2 ? [112, 110, 104] : k === 1 && (up * SCALE_K) % 4 === 1 ? [128, 126, 118] : k === 0 ? [146, 142, 132] : [158, 154, 144])
              : (up === FENCE_H - 1 ? [150, 156, 160] : (up * SCALE_K) % 4 === 0 ? [84, 88, 90] : [104, 108, 108]);
            PW.set(world, x, y, wall ? M.CONCRETE : M.STEEL, { quiet: true });
            PW.setLayer(world, 'paint', x, y, PW.abgr(c[0], c[1], c[2]));
            PW.setLayer(world, 'deco', x, y, 0);   // (the grass it stands in goes - no plant on a wall)
            PW.setFlag(world, x, y, FLAG.FLORA | FLAG.WOOD, false);
            if (FLAG.FENCE) PW.setFlag(world, x, y, FLAG.FENCE, true);
            PW.setOwner(world, x, y, rec.id);
            cells.push([x, y]);
          }
          rec.gates.push({ x, y0: g - FENCE_H, y1: g - 1, fence: side });
        }
        const g0 = world.groundTop[x0];
        if (wall) {
          // the HESCO cages behind the wall (back layer: sand in grey mesh, a cage 12 wide)
          for (let dx = 1; dx <= Li(26); dx += 1) {
            const x = x0 - dir * dx, g = world.groundTop[x];
            if (Math.abs(g - g0) > Li(3)) break;
            for (let up = 0; up < FENCE_H - Li(2); up += 1) {
              const mesh = (dx * SCALE_K) % 12 === 0 || (up * SCALE_K) % 4 === 0;
              backAt(x, g - 1 - up, mesh ? [112, 114, 110] : (PW.hash2(x, up) & 3) === 0 ? [150, 136, 104] : [164, 150, 116]);
            }
          }
          // concertina wire over the wall's top, coil on coil
          for (let dx = Li(-4); dx <= Li(6); dx += 1) {
            const x = x0 + dir * (dx < 0 ? dx : dx - Li(3)), t = ((dx % 4) + 4) % 4, y = g0 - FENCE_H - 1 - [0, 1, 2, 1][t];
            decoAt(x, y, [156, 160, 164]); if (t === 2) decoAt(x, y + 2, [120, 124, 128]);
          }
        } else {
          // the gate: posts either side, the boom across at shoulder height over the way in
          for (const px of [x0 - dir * Li(14), x0 + dir * Li(2)]) {
            const g = world.groundTop[px];
            for (let up = 0; up < Li(24); up += 1) for (let w = 0; w < Li(2); w += 1) backAt(px + w, g - 1 - up, up === Li(24) - 1 ? [70, 72, 72] : [92, 96, 96]);
          }
          for (let k = Li(-14); k <= Li(2); k += 1) {
            const x = x0 + dir * k, y = g0 - Li(18);
            const band = ((k * SCALE_K + 16) >> 2) & 1;
            decoAt(x, y, band ? [196, 192, 182] : [150, 52, 44]); decoAt(x, y + 1, band ? [168, 164, 156] : [120, 42, 36]);
          }
          // the faction's emblem on a plate at the far post (N163: emblems on flags, gates, fences only)
          if (PW.factionEmblem) {
            const mark = PW.factionEmblem(city.style || 'modern', 5), px = x0 + dir * Li(9), py = g0 - Li(33);
            for (let dy = Li(-7); dy <= Li(7); dy += 1) for (let dx = Li(-7); dx <= Li(7); dx += 1) {
              const edge = Math.abs(dx) === Li(7) || Math.abs(dy) === Li(7);
              decoAt(px + dx, py + dy, edge ? [64, 66, 64] : mark(dx * SCALE_K, dy * SCALE_K) ? [222, 218, 202] : [74, 84, 70]);
            }
            for (let up = 0; up < Li(26); up += 1) decoAt(px, g0 - 1 - up, [86, 88, 86]);
          }
          // chain-link either way of the gate, barbed wire along its top
          for (let dx = Li(-24); dx <= Li(20); dx += 1) {
            const x = x0 + dx, g = world.groundTop[x];
            if (Math.abs(g - g0) > Li(3)) continue;
            for (let y = g - FENCE_H + 1; y < g; y += 1) if ((((x + y) * SCALE_K) & 3) === 0 || (((x - y) * SCALE_K) & 3) === 0) backAt(x, y, [84, 90, 94]);
            decoAt(x, g - FENCE_H - (((x * SCALE_K) & 2) ? 1 : 0), [160, 164, 168]);
          }
        }
        city.fences[side] = { x: x0, cells, wall, owner: rec.id, dress };
      }
    }

    // ---- N58: merge points ---------------------------------------------------------------------
    // Where two buildings stand close, they join through a merge point: a three-floor base
    // spanning the gap, continuing the floor design, with a monument, statue, fountain or
    // park in its ground hall - whichever suits the pair - and at its middle a NEW PRIMAL
    // CORE in its own vault. When either neighbour re-seats, the joint is taken down first
    // and the pair may merge again once they stand still.
    const JOINT_EVERY = 200, JOINT_MIN = L(10), JOINT_MAX = L(110);   // N70: a tight slot is the divided wall - it joints too
    const KIT = PW.buildingKit;
    const tone = KIT.tone;
    function jointDecorKind(a, b) {
      const kinds = [a, b].sort().join('+');
      if (kinds.includes('military')) return kinds.includes('population') ? 'statue' : 'monument';
      if (kinds.includes('farm')) return 'park';
      return (PW.hash2(seedN, 7) & 1) ? 'fountain' : 'park';
    }
    function jointDecor(c, kind, cx, ground, P) {
      const d = KIT.deco, s = (x, y, m, col) => KIT.solid(c, x, y, m, col, 6);
      if (kind === 'fountain') {
        for (let dx = -13; dx <= 13; dx += 1) {
          const edge = Math.abs(dx) >= 12;
          s(cx + dx, ground - 1, M.MASONRY, edge ? tone(P.ornament, 1.1) : [96, 152, 192]);
          s(cx + dx, ground - 2, M.MASONRY, edge ? tone(P.ornament, 0.9) : [134, 192, 226]);
        }
        s(cx - 1, ground - 3, M.MASONRY, tone(P.ornament, 1.05)); s(cx + 1, ground - 3, M.MASONRY, tone(P.ornament, 1.05));
        s(cx, ground - 4, M.MASONRY, tone(P.ornament, 1.15));
        for (let dy = 5; dy <= 14; dy += 1) d(c, cx, ground - dy, dy > 12 ? [214, 238, 252] : [152, 206, 240]);
        for (const [dx, dy] of [[-2, 12], [2, 12], [-4, 9], [4, 9], [-1, 14], [1, 14], [-3, 6], [3, 6]]) d(c, cx + dx, ground - dy, [192, 226, 246]);
      } else if (kind === 'statue') {
        for (let dx = -5; dx <= 5; dx += 1) for (let dy = 1; dy <= 3; dy += 1) {
          s(cx + dx, ground - dy, M.MASONRY, tone(P.ornament, dy === 3 ? 1.2 : 1));
        }
        const bronze = [104, 84, 56], dark = [74, 60, 40];
        for (let dy = 4; dy <= 10; dy += 1) { s(cx - 1, ground - dy, M.COVER_METAL, dy & 1 ? bronze : dark); s(cx + 1, ground - dy, M.COVER_METAL, dy & 1 ? dark : bronze); }
        for (let dy = 11; dy <= 14; dy += 1) s(cx, ground - dy, M.COVER_METAL, bronze);
        s(cx, ground - 15, M.COVER_METAL, [128, 104, 70]);                        // the head
        s(cx - 2, ground - 12, M.COVER_METAL, dark); s(cx - 3, ground - 13, M.COVER_METAL, bronze);   // the raised arm
      } else if (kind === 'monument') {
        for (let dx = -6; dx <= 6; dx += 1) for (let dy = 1; dy <= 3; dy += 1) s(cx + dx, ground - dy, M.MASONRY, tone(P.ornament, dy === 3 ? 1.15 : 0.95));
        for (let dy = 4; dy <= 30; dy += 1) {
          const half = Math.max(1, Math.round(3 * (1 - (dy - 4) / 30)));
          for (let dx = -half; dx <= half; dx += 1) s(cx + dx, ground - dy, M.MASONRY, dx < 0 ? [168, 164, 156] : dx > 0 ? [112, 110, 104] : [142, 139, 132]);
        }
        d(c, cx, ground - 31, [226, 190, 60]);                                    // the gold cap
      } else {   // the park
        for (let dx = -16; dx <= 16; dx += 1) s(cx + dx, ground - 1, M.GRASS, [86, 126, 56]);
        for (const tx of [cx - 10, cx + 9]) {
          for (let dy = 2; dy <= 7; dy += 1) s(tx, ground - dy, M.WOOD, [104, 76, 48]);
          for (let dy = 6; dy <= 12; dy += 1) for (let dx = -3; dx <= 3; dx += 1) {
            if (Math.abs(dx) + Math.abs(dy - 9) <= 4) d(c, tx + dx, ground - dy, (PW.hash2(tx + dx, dy) & 3) ? [84, 136, 60] : [108, 162, 74]);
          }
        }
        for (let dx = -2; dx <= 2; dx += 1) d(c, cx + dx, ground - 3, [140, 104, 66]);   // the bench
        d(c, cx - 2, ground - 2, [96, 70, 46]); d(c, cx + 2, ground - 2, [96, 70, 46]);
      }
    }
    // The joint's canvas: three floors on the kit's own pitch, slabs and back walls in the
    // pair's style, frame columns at the seams, the decor in the ground hall, the primal
    // core's vault under the middle.
    // N70: where two bases meet they CONNECT - the joint roots its core in the centre of
    // the gap, and a central PILLAR rises from the joint block to the shorter tower's
    // roofline, tying the two through their floors (slab arms at every storey row) and
    // their roofs (the spine's cap). `rise` is how far the spine climbs above the block.
    function buildJoint(style, w, decorKind, rise = 0) {
      const S2 = KIT.S, P = KIT.STYLES[style], R = KIT;
      // (N121: its ground storey a gate hall as tall as the towers' either side of it)
      const raise = PW.NO_UNDERCROFT || PW.NO_HALL_RAISE ? 0 : S2.HALL_RAISE;
      const ground = 3 * S2.FLOOR + raise + 10 + Math.max(0, rise);
      const c = R.createCanvas(w, ground + R.VAULT_DEPTH + 5, ground);
      c.meta = { type: 'joint', style, decor: decorKind, hallRaise: raise };
      const floorRow = (k) => ground - k * S2.FLOOR - (k > 0 ? raise : 0);
      for (let k = 0; k < 3; k += 1) {
        const fRow = floorRow(k);
        R.rect(c, 2, floorRow(k + 1) + S2.SLAB, w - 3, fRow - 1, (x, y) => R.back(c, x, y, R.backWallColor(style, x, y, fRow - 1 - y, 2, w - 3)));
        for (let wx = 10; wx < w - 16; wx += 30) if (k > 0) R.backWindow(c, style, wx, fRow, (PW.hash2(wx, k) & 3) !== 0);
        R.ceilingLamp(c, style, w >> 1, fRow - S2.CLEAR + 2);
        for (let x = 2; x < w - 2; x += 1) for (let r = 0; r < S2.SLAB; r += 1) {
          R.solid(c, x, floorRow(k + 1) + r, M.CONCRETE, R.slabColor(style, r, x, floorRow(k + 1) + r), k === 2 ? 4 : 2);
        }
      }
      for (let x = 2; x < w - 2; x += 1) for (let r = 0; r < S2.SLAB; r += 1) {
        R.solid(c, x, ground - 1 - r, M.CONCRETE, R.slabColor(style, r, x, ground - 1 - r), 2);
      }
      for (const lx of [0, 1, w - 2, w - 1]) {
        for (let y = floorRow(3) - S2.SLAB; y < ground; y += 1) R.solid(c, lx, y, M.STEEL, tone(P.frame, lx < 2 ? 1.05 : 0.8), 1);
      }
      // The spine: the central pillar over the core, arms at every storey row, the cap.
      if (rise > S2.FLOOR && w >= 12) {
        const cx = w >> 1;
        const spineTop = floorRow(3) - rise;                 // rows above the block it climbs
        const arms = Math.floor((rise - 8) / S2.FLOOR);
        for (let y = Math.max(6, spineTop); y <= floorRow(3); y += 1) {
          for (let dx = -3; dx <= 4; dx += 1) {
            const edge = dx === -3 || dx === 4;
            const band = ((floorRow(3) - y) % S2.FLOOR) < 2;
            R.solid(c, cx + dx, y, M.PILLAR, tone(P.frame, edge ? 0.78 : band ? 1.18 : 1), 1);
          }
        }
        for (let j = 1; j <= arms; j += 1) {
          const ay = floorRow(3 + j);
          if (ay < Math.max(6, spineTop) + 4) break;
          for (let x = 0; x < w; x += 1) {
            for (let r = 0; r < S2.SLAB; r += 1) R.solid(c, x, ay + r, M.CONCRETE, R.slabColor(style, r, x, ay + r), 2);
          }
          // a thin rail over the open bridge, posts every few cells
          for (let x = 3; x < w - 3; x += 6) {
            for (let r = 1; r <= 3; r += 1) R.solidIfEmpty(c, x, ay - r, M.STEEL, tone(P.ornament, r === 3 ? 1.1 : 0.85), 4);
          }
          R.ceilingLamp(c, style, cx - 8, ay - S2.CLEAR + 10);
        }
        const capY = Math.max(4, spineTop - 2);
        for (let x = 0; x < w; x += 1) {
          for (let r = 0; r < S2.SLAB; r += 1) R.solid(c, x, capY + r, M.CONCRETE, R.slabColor(style, r, x, capY + r), 4);
        }
        for (const lx of [1, w - 2]) for (let r = 1; r <= 2; r += 1) R.solidIfEmpty(c, lx, capY - r, M.CONCRETE, tone(P.ornament, 0.9), 4);
      }
      if (w >= 26) jointDecor(c, decorKind, w >> 1, ground, P);   // (a narrow slot has no room for the piece)
      R.core(c, w >> 1, ground);
      R.corePillars(c, style);
      if (!PW.NO_UNDERCROFT) R.undercroft(c, style, 0, w - 1);   // N3 vehicle rule: the spine arches over the lane at grade
      R.bakeLights(c, style);
      c.body = { left: 0, right: w - 1, top: 0, bottom: ground - 1 };
      return c;
    }
    function eraseJoint(city, J) {
      eraseLot({ owner: J.owner, placed: J.placed, faction: J.faction || city.faction || null });
      const un = (ow) => {
        for (const side of ['left', 'right']) for (const l of city.rings[side]) if (l.owner === ow) l.jointWith = null;
      };
      un(J.a); un(J.b);
    }
    function clearJoints(city, side, fromRing) {
      // joints find their neighbours by OWNER at call time - ring indices go stale the moment
      // an infill splices or a lot is dismantled (a stale index left one joint standing alone
      // in the open after its towers re-seated away)
      const lots = city.rings[side];
      const ringOf = (ow) => { const l = lots.find((q) => q.owner === ow); return l ? l.ring : Infinity; };
      for (let j = city.joints.length - 1; j >= 0; j -= 1) {
        const J = city.joints[j];
        if (J.side !== side) continue;
        if (ringOf(J.a) >= fromRing || ringOf(J.b) >= fromRing) { eraseJoint(city, J); city.joints.splice(j, 1); }
      }
    }
    function tryJoint(city) {
      // N70: a joint its towers have OUTGROWN rebuilds with a taller spine - the user's
      // case: two towers aged past their stubby early joint, a dead shaft of air between
      // them. One rebuild a pass; the ordinary pair scan re-joints it next call.
      const storeysOf = (ow) => { const r3 = world.buildings[ow - 1]; return (r3 && r3.canvas && r3.canvas.meta && r3.canvas.meta.storeys) || 3; };
      const riseFor = (aOw, bOw) => Math.max(0, Math.min(10 * KIT.S.FLOOR, (Math.min(storeysOf(aOw), storeysOf(bOw)) - 3) * KIT.S.FLOOR - 6));
      for (let ji = 0; ji < city.joints.length; ji += 1) {
        const J = city.joints[ji];
        if (riseFor(J.a, J.b) > (J.rise || 0) + KIT.S.FLOOR) {
          eraseJoint(city, J);
          city.joints.splice(ji, 1);
          note(city, 'the towers outgrew their joint: the spine rises taller');
          break;   // (fall through: the pair scan below re-joints it in this same call)
        }
      }
      for (const side of ['left', 'right']) {
        const dir = side === 'left' ? -1 : 1, lots = city.rings[side];
        for (let i = 0; i + 1 < lots.length; i += 1) {
          const A = lots[i], B = lots[i + 1];
          if (!A.placed || !B.placed || A.jointWith || B.jointWith) continue;
          if (A.level < 2 || B.level < 2) continue;
          if (stillBuilding(A) || stillBuilding(B)) continue;   // N73: joints weld finished towers
          if (heaped(A) || heaped(B)) continue;   // (nor one still coming down off its heap: welded at its height, it held it there)
          const [L2, R2] = A.placed.worksR < B.placed.worksR ? [A, B] : [B, A];
          const gap = R2.placed.worksL - L2.placed.worksR - 1;
          if (gap < JOINT_MIN || gap > JOINT_MAX) continue;
          if (barrierIn(L2.placed.worksR, R2.placed.worksL)) continue;
          // the joint welds wall to wall: it reaches 3 cells into each neighbour's apron (the
          // works' edge is wider than the visible wall - a flush joint, no slit of air)
          const x0 = L2.placed.worksR - Li(2), w = gap + Li(6);
          const decorKind = jointDecorKind(A.type, B.type);
          // N70: the spine climbs to the SHORTER tower's roofline, tying floors and roofs.
          const rise = riseFor(A.owner, B.owner);
          // (drawn at today's detail - w cells at this scale are w x the build factor of today's - then reduced)
          const BUILD = (PW.SCALE && PW.SCALE.build) || SCALE_K;
          const canvas = PW.scaleCanvas ? PW.scaleCanvas(buildJoint(city.style, Math.round(w * BUILD), decorKind, rise)) : buildJoint(city.style, w, decorKind, rise);
          const owner = allotOwner();
          // N73: the joint too - its core lands first, and the spine climbs out of it.
          const growJ = !!(world.repair && !PW.INSTANT_BUILDS);
          const res = PW.foundations.place(world, canvas, x0, { style: city.style, owner, grow: growJ });
          if (!res) { world.buildings.pop(); continue; }
          const rec = PW.buildingRecord(world, res.stamp, { id: owner, side: 'left', faction: city.faction || null, type: 'joint', style: city.style, level: 1, kind: city.kind });
          for (const k of rec.cores) k.kind = 'main';
          rec.primal = true;
          world.buildings[owner - 1] = rec;
          const placed = { x0: res.stamp.x, y0: res.stamp.y, x1: res.stamp.x + res.stamp.width - 1,
            y1: res.stamp.y + res.stamp.height - 1, worksL: res.works[0], worksR: res.works[1] };
          for (let x = placed.worksL - Li(2); x <= placed.worksR + Li(2); x += 1) PW.refreshGroundTop(world, x);
          // N70: doorways through both towers' walls at every arm row with a room behind it,
          // so the floors genuinely run through the spine (the N66 weld's probe rule).
          {
            // (the kit's storey and door at this scale: the towers stand reduced)
            const BLD = (PW.SCALE && PW.SCALE.build) || SCALE_K;   // (item 10: the drawings' own reduction)
            const S3 = { FLOOR: KIT.S.FLOOR / BLD, DOOR_H: Math.max(1, Math.round(KIT.S.DOOR_H / BLD)) };
            const groundW = world.buildings[owner - 1].ground;
            const arms = Math.floor((rise - 8) / KIT.S.FLOOR);
            for (let j = 1; j <= arms + 3; j += 1) {
              const fy = Math.round(groundW - j * S3.FLOOR);
              for (const [wallX0, probeX, into] of [[placed.worksL, placed.worksL + Li(9), L2], [placed.worksR - Li(7), placed.worksR - Li(9), R2]]) {
                let roomRows = 0;
                for (let yy = fy - S3.DOOR_H; yy < fy; yy += 1) {
                  if ((PW.get(world, probeX + (into === L2 ? -Li(14) : Li(14)), yy) & 63) === M.AIR && PW.getLayer(world, 'back', probeX + (into === L2 ? -Li(14) : Li(14)), yy)) roomRows += 1;
                }
                if (roomRows < S3.DOOR_H * 0.6) continue;
                for (let yy = fy - S3.DOOR_H; yy < fy; yy += 1) {
                  for (let d = 0; d < Li(8); d += 1) {
                    const x = wallX0 + d;
                    if (PW.getOwner(world, x, yy) !== into.owner) continue;
                    const id = PW.get(world, x, yy) & 63;
                    if (!PW.mat.structural[id] && id !== M.GLASS) continue;
                    PW.set(world, x, yy, M.AIR, Q);
                    PW.setLayer(world, 'paint', x, yy, 0);
                    if (!PW.getLayer(world, 'back', x, yy)) PW.setLayer(world, 'back', x, yy, PW.abgr(40, 44, 52, 255));
                  }
                }
              }
            }
          }
          // N70/slice 2: the joint's primal core threads the faction's bundle like any other.
          if (city.faction && world.pipes && world.pipes.connectCore) {
            for (const k of rec.cores) {
              if (k.standing || (!k.vault && !k.orb)) continue;
              if (k.orb && world.pipes.attachIntake && rec.pit && world.pipes.attachIntake(rec)) continue;
              world.pipes.connectCore(k.x, k.orb ? threadRowForOrb(k, city.faction, rec) : k.y, city.faction, world.pipes.TAPS.population, owner, k.orb ? { span: orbSpan(rec) } : undefined);
            }
          }
          if (res.grown) {
            rec.underConstruction = true; rec.buildFree = true; rec.health = 0.02;
            rec.siteWanted = true; rec.growing = true; rec.grewAt = world.tick || 0;
            world.repair.jobs.delete(owner);
            world.repair.notify(owner);
          }
          clearSimAround(placed.x0 - Li(6), placed.y0 - Li(6), placed.x1 + Li(6), placed.y1 + Li(40));
          flashes.push({ box: placed, age: 0 });
          city.joints.push({ owner, side, a: A.owner, b: B.owner, ringA: A.ring, ringB: B.ring, placed, decor: decorKind, faction: city.faction || null, rise });
          A.jointWith = B.owner; B.jointWith = A.owner;
          note(city, `a ${decorKind} joins the two: core at the centre, the spine ties their floors`);
          return true;
        }
      }
      return false;
    }

    // ---- N56: bridge support -------------------------------------------------------------------
    // A bridge with too little support bends at its point of least resistance, snaps and
    // breaks apart (the earthquake references). Every half second each bridge checks its
    // piers: one holds while either leg runs unbroken from the deck to the bed. The longest
    // unheld run sags the deck a little further each check; past the limit the deck snaps at
    // the sag's centre and the freed span falls as rigid pieces for the fragments to break.
    // (at the rescale the piers stand half as far again apart - the user's: fewer, thicker legs - and the
    // span the deck holds over grows with them: one pier lost, it still stands)
    const SAG_SPAN = SCALE_K === 1 ? { strong: L(120), plank: L(70) } : { strong: L(180), plank: L(105) };
    const SNAP_SAG = L(5);
    function legHolds(br, px) {
      for (let y = deckRowAt(br, px) + br.rows; y < world.height - Li(28); y += 1) {
        const id = PW.get(world, px, y) & 63;
        if (id === M.PILLAR || id === M.WOOD || id === M.BRIDGE) continue;   // leg, plank or the sagged deck itself
        if (id === M.AIR || id === M.WATER || PW.mat.phase[id] === PW.PHASE.GAS) return false;
        // rubble heaped against a cut leg is no footing - only solid ground holds a bridge
        if (id === M.DEBRIS || id === M.RUBBLE || id === M.SAND || id === M.ASH || id === M.LOOSE_SOIL || id === M.LOOSE_STONE) return false;
        return true;
      }
      return false;
    }
    const pierHolds = (br, px) => legHolds(br, px) || legHolds(br, px + br.legGap);
    // ---- N136 (the user's, 2026-11-24): a farm needs water ---------------------------------------
    // A farm grows nothing without a water supply. One near a lake on the surface draws from it (the
    // lake pump's way). Any other drills a well down to the nearest underground lake within reach - a
    // cased bore sunk a stretch at a time from its side's supply line - and when it reaches the lake's
    // roof a pump riser takes the water up into the line, metered like the lake pump. Till then, or
    // while the line between is cut, the farm stands dry: its fields yield nothing (pw-pipes'
    // farmYield). One with no water within reach stays dry.
    // (WELL_REACH: an underground lake lies under every settlement site, and a farm grows out along
    // its town's rings - up to its spread cap - so the reach is the cap's, not the old 1400 that left
    // seed 7's base and town farms all dry)
    // (DRILL_STEP: a well is down in about ten seconds - at 14 rows a step its farm stood dry most of
    // a match's first two minutes, and its town's fields gave nothing)
    // (LAKE_REACH: the spread cap's too, like WELL_REACH - a base's pond sits on its outer side and
    // its farms grow out along the rings, so the old 700 measured pond-to-farm when the farms stood
    // at the site's edge; the compact batch put the farms deeper in and the zone lakes in the wild
    // slots, and seed 7's four farms all missed it by 1260-2611 (the ponds' own farms included) -
    // watered from the start again, the way they were)
    const WELL_REACH = L(2400), LAKE_REACH = L(2800), DRILL_STEP = Li(40), DRILL_EVERY = 0.6;
    function stepWells() {
      const wells = world.wells || (world.wells = new Map());
      const P = world.pipes, aquifers = (world.layout && world.layout.aquifers) || [], lakes = (world.layout && world.layout.lakes) || [];
      const now = PW.tunnels ? PW.tunnels.state(world).time : (world.tick || 0) / 60;
      for (const b of world.buildings || []) {
        // (ECONOMY stage 1: a PLANT needs water as a farm does - the same lake, well and water-root path)
        if (!b || (b.type !== 'farm' && b.type !== 'plant') || !b.body || b.dismantled || b.ruined) continue;
        let w = wells.get(b.id);
        const bx = Math.round((b.body.left + b.body.right) / 2), side = b.faction ?? b.side ?? 'neutral';
        if (!w) {
          const lake = lakes.find((l) => Math.abs(l.x - bx) - l.half < LAKE_REACH);
          // (the well is sunk from where the side's line already runs, over the lake: a riser beyond
          // the line's end grew the line out to it, joining bundles and laying new bends the lanes
          // could not pass - so an underground lake is in reach only where the line lies over it)
          const line = P && P.lineNear ? P.lineNear(side, bx) : P && P.lineFor ? P.lineFor(side) : null;
          if (!line && !lake) continue;   // (no line yet: looked at again when there is one)
          const lx0 = line ? line.x0 + Li(24) : 0, lx1 = line ? line.x1 - Li(24) : 0;
          let best = null, bestD = WELL_REACH;
          for (const a of aquifers) {
            const inset = Math.round((a.x1 - a.x0) * 0.25), ax0 = Math.max(a.x0 + inset, lx0), ax1 = Math.min(a.x1 - inset, lx1);
            if (ax1 < ax0) continue;
            const d = Math.max(0, Math.abs(a.x - bx) - (a.x1 - a.x0) / 2);
            if (d <= bestD) { bestD = d; best = a; best.wx0 = ax0; best.wx1 = ax1; }
          }
          // (N147: the cavern's roof is rough - the well sunk over its deep middle, to the roof
          // over that column)
          const wx = best ? Math.max(best.wx0, Math.min(best.wx1, bx)) : 0;
          // (the bottom cut, PS's belt-and-braces: a well never drills under the pipes' own floor, 22 rows over the world's bottom)
          const to = best ? Math.min(world.height - Li(44), (best.roofs ? best.roofs[wx - best.x0] : best.roof) - Li(3)) : 0;
          w = lake ? { by: 'lake', done: true } : best ? { by: 'well', x: wx, to, y: null, at: now, done: false } : { by: 'none' };
          wells.set(b.id, w);
          if (w.by === 'well') noteFarm(b, 'dry: its well is drilling');
          if (w.by === 'none') noteFarm(b, 'dry: no water within reach');
        }
        if (w.by === 'lake') { b.dry = false; continue; }
        // (no lake or well in reach: its water roots, PS's, water it once a tip grips a lake - dry
        // while they reach for one, or while the roots are off)
        if (w.by === 'none') { b.dry = !(PW.roots && PW.roots.watered && PW.roots.watered(world, b.id)); continue; }
        // (the line the well hangs from - the nearest of its side's: the neutral towns each have one)
        const line = P && P.lineNear ? P.lineNear(side, w.x) : P && P.lineFor ? P.lineFor(side) : null;
        if (!w.done) {
          b.dry = true;
          if (!line || w.x < 2 || now < w.at) continue;
          w.at = now + DRILL_EVERY;
          if (w.y === null) w.y = line.ys[Math.max(0, Math.min(line.ys.length - 1, w.x - line.x0))] + (P.BORE || Li(7)) + Li(2);
          // (the drill's casing, three wide, sunk a stretch: the riser is laid over it when it is down)
          const y1 = Math.min(w.to, w.y + DRILL_STEP);
          for (let y = w.y; y < y1; y += 1) for (let dx = -1; dx <= 1; dx += 1) {
            const id = PW.get(world, w.x + dx, y) & 63;
            if (id === M.WATER || PW.getOwner(world, w.x + dx, y)) continue;
            PW.set(world, w.x + dx, y, M.PIPE, Q);
            PW.setLayer(world, 'paint', w.x + dx, y, PW.abgr ? PW.abgr(...(dx ? [70, 74, 80] : [40, 44, 48]), 255) : 0);
          }
          w.y = y1;
          if (w.y >= w.to) {
            w.done = P.attachWell ? P.attachWell(side, w.x, w.to, b.id) : false;
            if (w.done) noteFarm(b, 'its well is down: water comes up to the fields');
            else w.at = now + 10;
          }
          continue;
        }
        // (a cut in the line between the well and the cores dries the farm again till it is mended)
        b.dry = !!(line && P.flowing && !P.flowing(line, w.x));
      }
    }
    function noteFarm(b, text) {
      const c = cities.find((q) => q.main && q.main.owner === b.id) || cities.find((q) => [...q.rings.left, ...q.rings.right].some((l) => l.owner === b.id));
      if (c) note(c, text);
    }
    function stepBridges(city) {
      for (const br of city.bridges) {
        if (br.dead || br.built === false) continue;   // (N136: a bridge still building or mending does not sag)
        // (in order along the deck: N136's mini cores lay it from both banks at once, so its piers are
        // listed end, end, next, next - read unsorted, the first "span" ran bank to bank and every
        // bridge sagged and snapped as it was finished)
        const holds = [br.x0, ...(br.piers || []).filter((px) => pierHolds(br, px)).map((px) => px + (br.legGap >> 1)), br.x1].sort((a, b) => a - b);
        let worst = null;
        for (let i = 0; i + 1 < holds.length; i += 1) {
          const run = holds[i + 1] - holds[i];
          if (!worst || run > worst.run) worst = { run, a: holds[i], b: holds[i + 1] };
        }
        const limit = br.strong ? SAG_SPAN.strong : SAG_SPAN.plank;
        if (!worst || worst.run <= limit) { br.sag = 0; continue; }
        br.sag += L(1);
        br.sagAt = Math.round((worst.a + worst.b) / 2);
        bendDeck(br, worst);
        if (br.sag >= SNAP_SAG) snapBridge(city, br, worst);
      }
    }
    function bendDeck(br, span) {
      br.off = br.off || new Int16Array(br.x1 - br.x0 + 1);
      const mid = (span.a + span.b) / 2, half = Math.max(1, (span.b - span.a) / 2);
      for (let x = Math.max(br.x0, span.a + 1); x <= Math.min(br.x1, span.b - 1); x += 1) {
        const t = 1 - Math.abs(x - mid) / half;
        const want = Math.round(br.sag * t * t * 1.4);
        const k = x - br.x0;
        while (br.off[k] < want) {
          const yTop = deckRowAt(br, x) + br.off[k], yBot = yTop + br.rows - 1;
          const below = PW.get(world, x, yBot + 1) & 63;
          if (below !== M.AIR && below !== M.WATER && PW.mat.phase[below] !== PW.PHASE.GAS) break;
          for (let y = yBot; y >= yTop; y -= 1) {
            PW.set(world, x, y + 1, PW.get(world, x, y), Q);
            PW.setLayer(world, 'paint', x, y + 1, PW.getLayer(world, 'paint', x, y));
            PW.setFlag(world, x, y + 1, FLAG.BRIDGE);
          }
          PW.set(world, x, yTop, below === M.WATER ? M.WATER : M.AIR, Q);
          PW.setLayer(world, 'paint', x, yTop, 0);
          PW.setFlag(world, x, yTop, FLAG.BRIDGE, false);
          br.off[k] += 1;
        }
      }
      clearSimAround(span.a - Li(2), br.y - Li(2), span.b + Li(2), deckLow(br) + br.rows + SNAP_SAG + Li(6));
    }
    function snapBridge(city, br, span) {
      const cut = Math.min(Math.max(br.sagAt, span.a + Li(4)), span.b - Li(4));
      const deckCells = (xa, xb) => {
        const cells = [];
        for (let x = Math.max(br.x0, xa); x <= Math.min(br.x1, xb); x += 1) {
          const k = x - br.x0, y0 = deckRowAt(br, x) + (br.off ? br.off[k] : 0);
          for (let y = y0; y < y0 + br.rows; y += 1) {
            if (PW.getFlags(world, x, y) & FLAG.BRIDGE) {
              cells.push(y * world.width + x);
              PW.setFlag(world, x, y, FLAG.BRIDGE, false);
            }
          }
        }
        return cells;
      };
      for (let x = cut - 1; x <= cut + 1; x += 1) {
        const k = x - br.x0, y0 = deckRowAt(br, x) + (br.off ? br.off[k] : 0);
        for (let y = y0; y < y0 + br.rows; y += 1) {
          if (!(PW.getFlags(world, x, y) & FLAG.BRIDGE)) continue;
          PW.set(world, x, y, M.AIR, Q);
          PW.setLayer(world, 'paint', x, y, 0);
          PW.setFlag(world, x, y, FLAG.BRIDGE, false);
        }
      }
      const bed = deckLow(br) + br.rows + Li(60);
      const launch = (cells, dir) => {
        if (!cells.length) return;
        if (world.fragments && world.fragments.spawn) {
          world.fragments.spawn({ cells, drop: true, floor: bed, base: bed, omega: dir * 0.04 });
        } else {
          for (const i of cells) PW.set(world, i % world.width, (i / world.width) | 0, M.DEBRIS | 2 << 6, {});
        }
      };
      launch(deckCells(span.a + 1, cut - 2), -1);
      launch(deckCells(cut + 2, span.b - 1), 1);
      br.dead = true; br.snaps = (br.snaps || 0) + 1;   // (counted: a test reads snaps without racing the mend's reset of dead)
      note(city, 'the bridge gives: it bends, snaps, and falls');
    }

    // ---- The clock ---------------------------------------------------------------------------
    function farmLevelUp(city) {
      // (item 10, the user's: a farm's one building, the farmhouse, at every level)
      if (PW.GROWTH) {
        if (!regrowInPlace(city, city.main, (l) => { l.level = Math.min(7, city.level + 2); l.variant = 'farmhouse'; })) return false;
        city.level += 1;
        city.capEdge = { left: city.main.placed.worksL - Li(2), right: city.main.placed.worksR + Li(2) };
        note(city, `the farm grows: level ${city.level}`);
        return true;
      }
      const r = regrowMain(city, Math.min(7, city.level + 2), 'farmhouse');
      if (r === 'none' || r === 'lost') return false;
      city.level += 1;
      city.capEdge = { left: city.main.placed.worksL - Li(2), right: city.main.placed.worksR + Li(2) };
      note(city, `the farm grows: level ${city.level}`);
      return true;
    }
    // (ECONOMY stage 1: the plant's one building - the works - at every level, as the farm's; more cylinders with the level)
    function plantLevelUp(city) {
      if (PW.GROWTH) {
        if (!regrowInPlace(city, city.main, (l) => { l.level = Math.min(7, city.level + 2); l.variant = 'works'; })) return false;
      } else {
        const r = regrowMain(city, Math.min(7, city.level + 2), 'works');
        if (r === 'none' || r === 'lost') return false;
      }
      city.level += 1;
      city.capEdge = { left: city.main.placed.worksL - Li(2), right: city.main.placed.worksR + Li(2) };
      note(city, `the plant grows: level ${city.level}`);
      return true;
    }
    // (ECONOMY stage 5: the mine's one building - the headframe - at every level; levels buy drifts, see branchesDue)
    function mineLevelUp(city) {
      if (PW.GROWTH) {
        if (!regrowInPlace(city, city.main, (l) => { l.level = Math.min(5, city.level + 1); l.variant = 'headframe'; })) return false;
      } else {
        const r = regrowMain(city, Math.min(5, city.level + 1), 'headframe');
        if (r === 'none' || r === 'lost') return false;
      }
      city.level += 1;
      city.capEdge = { left: city.main.placed.worksL - Li(2), right: city.main.placed.worksR + Li(2) };
      note(city, `the mine grows: level ${city.level}`);
      return true;
    }
    // THE MINES' RECORDS (the plan's §3, for PS's miners): world.mines - one a mine city whose headframe stands, with its shaft, its
    // drifts and their faces, and the MACHINE at the shaft's foot that lifts the ore to the pipeline (a conduit node by the core)
    // (the capital bunkers' STORES INTAKES, laid once their side's line stands near: the starting capital is placed before any
    // line of its side exists - its core founds the line - so attachIntake at the placing lays nothing; asked again each
    // economy tick it returns the riser it has, or lays it when the line has come. PS's pipes.attachIntake, 12-20)
    function syncIntakes() {
      if (!world.pipes || !world.pipes.attachIntake) return;
      for (const city of cities) {
        if (!city.faction || city.fallen || !city.main || !city.main.placed) continue;
        const b = world.buildings[city.main.owner - 1];
        if (!b || b.ruined || b.underConstruction || !b.pit || !(b.cores || []).some((c) => c.orb)) continue;
        if (b.intakeAt !== undefined && world.tick - b.intakeAt < 300) continue;   // (asked every 5 s until it stands)
        const r = world.pipes.attachIntake(b);
        b.intakeAt = r ? Infinity : (world.tick || 0);
      }
    }
    // (REPORT 1's last visual, PS's read 12-21: under the capital's orb the line's bundle is not laid across the core's own
    // columns - pw-pipes' throughAt, core.x +- (HOP - 1) - the bed's CARRY ROW of PIPE cells, owned by the bunker, carries the
    // cargo through, and the rows over and under it are plain soil. Every other building draws that bed from its blueprint's
    // CORE/CRADLE roles; the bunker has none at that row, so the bore read as BROKEN under the core - the user's report 1.
    // The PAINT LAYER ONLY: across those columns the bore's rows take the casing and lane colours of the bore beside them,
    // read off the column one outside the port; no cell, owner or lane is touched - a cradle stamped there covered the two
    // PORT cells and the capital's stores read no live port (pw-energy-prices s3 / pw-homes s7, PS's bisect). Looked at every
    // five seconds: the line re-lays itself and the soil's paint survives it.)
    function paintCarryRows() {
      const P = world.pipes; if (!P || !P.lines || !PW.setLayer || !PW.getLayer) return;
      const HOP = Li(11), BORE = P.BORE || 5, MASK = PW.ID_MASK || 63;
      for (const city of cities) {
        if (!city.faction || city.fallen || !city.main || !city.main.placed) continue;
        const b = world.buildings[city.main.owner - 1];
        if (!b || b.ruined || !b.pit) continue;
        const orb = (b.cores || []).find((k) => k.orb); if (!orb) continue;
        const line = P.lines.find((l) => l.side === city.faction && l.ys && l.x0 <= orb.x && l.x1 >= orb.x); if (!line) continue;
        const lc = (line.cores || []).find((k) => k.building === b.id) || (line.cores || []).find((k) => Math.abs(k.x - orb.x) <= Li(2)); if (!lc) continue;
        const src = lc.x - HOP - 1; if (src < line.x0 || lc.x + HOP + 1 > line.x1) continue;
        const srcTop = line.ys[src - line.x0];
        for (let r = 0; r < BORE; r += 1) {
          const col = PW.getLayer(world, 'paint', src, srcTop + r); if (!col) continue;
          for (let x = lc.x - (HOP - 1); x <= lc.x + (HOP - 1); x += 1) {
            const y = line.ys[x - line.x0] + r;
            const id = PW.get(world, x, y) & MASK;
            if (!PW.mat.ground || !PW.mat.ground[id]) continue;   // (the carry row's PIPE cells are PS's and keep their paint; air stays air)
            if (PW.getOwner(world, x, y)) continue;
            if (PW.getLayer(world, 'paint', x, y) !== col) PW.setLayer(world, 'paint', x, y, col);
          }
        }
      }
    }
    function syncMines() {
      if (PW.MINESHAFTS === false) return;
      const out = [];
      for (const city of cities) {
        if (city.kind !== 'mine' || city.fallen || !city.main || !city.main.placed || !city.faction) continue;
        const b = world.buildings[city.main.owner - 1];
        if (!b || !b.canvas || b.ruined || b.dismantled) continue;
        const s = city.shaft, core = (b.cores || []).find((k) => !k.dead) || null;
        out.push({ id: city.id, city: city.id, side: city.faction, building: b.id, core, level: city.level,
          head: { x: s ? s.x : (b.canvas.shaft ? b.ox + b.canvas.shaft.x : Math.round((b.body.left + b.body.right) / 2)), y: b.ground },
          shaft: s ? { x: s.x, top: s.top, bottom: s.bottom, y: s.y, sunk: !!s.sunk, lift: !!s.lift, done: !!s.done, why: s.why || null } : null,
          drifts: s ? s.branches.map((d) => ({ x0: Math.min(d.from.x, d.x), x1: Math.max(d.from.x, d.x), y: d.y, node: d.node, end: d.end, face: d.face || null })) : [],
          machine: s && s.sunk ? { x: s.x, y: s.bottom } : null,
          nodes: s ? s.branches.map((d) => d.node) : [], posts: b.posts || [] });
      }
      // (the key appears only with a mine in the world until pw-core declares it - the collapse check's rule)
      if (out.length || world.mines) world.mines = out;
    }
    // (the starting capital's opening plant: behind the town, away from the middle of the map - as its starter farms)
    function starterPlant(city) {
      if (!city.plantDue || city.fallen) return false;
      const away = city.x < world.width / 2 ? 'left' : 'right', dir = away === 'left' ? -1 : 1;
      for (const side of [away, away === 'left' ? 'right' : 'left']) {
        const d0 = side === away ? dir : -dir;
        for (let d = Li(160); d <= Li(700); d += Li(90)) {
          const r = drop(city.edge[side] + d0 * d, 'plant', city.style, city.faction, { onRoot: (p) => { p.fromStart = city.id; } });
          if (r.ok) { city.plantDue = false; if (r.city) r.city.fromStart = city.id; note(city, r.city ? 'a processing plant takes root beside it' : 'a plant waits for the dust to settle'); return true; }
        }
      }
      if ((city.plantTries = (city.plantTries || 0) + 1) > 20) city.plantDue = false;   // (no ground for one: the builder brain plants one later)
      return false;
    }
    // THE PLANTS' RECORDS (the plan's §3, for PS's flow sim): world.plants - one a plant city with its main standing, and one
    // a starting capital's MAIN core converting at half a plant's rate (§0's floor: a lost plant never halts all growth)
    const PLANT_RATE = () => PW.PLANT_RATE ?? 1.5;   // HM a second into ENERGY at level 1, scaled by the level
    function syncPlants() {
      if (PW.ENERGY === false) { world.plants = []; return; }
      const out = [];
      for (const city of cities) {
        if (city.fallen || !city.main || !city.main.placed || !city.faction) continue;
        const b = world.buildings[city.main.owner - 1];
        if (!b || !b.canvas || b.ruined || b.dismantled) continue;
        const core = (b.cores || []).find((k) => !k.dead) || null;
        if (city.kind === 'plant') {
          const w = world.wells && world.wells.get(b.id);
          const slot = (b.slots || []).find((q) => q.kind === 'energy-out') || null;
          out.push({ id: city.id, city: city.id, side: city.faction, building: b.id, core, out: slot ? { x: slot.x, y: slot.y } : null,
            tap: w ? w.by : 'none', dry: !!b.dry, rate: b.underConstruction || b.dry ? 0 : PLANT_RATE() * Math.max(1, city.level), level: city.level, main: false, posts: [] });   // (dry, it idles: rate 0 - one source of truth for PS's produce)
        } else if (city.kind === 'capital' && city.start) {
          out.push({ id: -city.id, city: city.id, side: city.faction, building: b.id, core, out: null, tap: 'none', dry: false, rate: PLANT_RATE() / 2, level: city.level, main: true, posts: [] });
        }
      }
      // (entries the engine did not make - a suite's or a lab's, with no city - are kept: pw-energy-lane's own plant record was swept
      // away every 2 s and its conversion fell to the default, 12-19)
      world.plants = [...out, ...(world.plants || []).filter((p) => p && p.city === undefined && !out.some((o) => o.building === p.building))];
    }
    // ECONOMY stage 3, the WGM half (the plan's §2.3; behind PW.FARM_STORE on by default): the farm's main building keeps an SM
    // STORE - b.store = { sm, cap }, cap the farmhouse's storage capacity (80 + 20 a level to 4) - that PS's farmers unload into and
    // the pipes drain on demand; and a GROWN farm's strips reach its record: b.fields (the city's live list) and b.field, one
    // composite reading (columns, alive, growth over all its strips; x0..x1 their span) for pw-pipes' farmYield, which reads only
    // b.field / b.lotField and gave a grown farm a flat 0.5. A worldgen farm's own b.field stands as it is.
    function syncFarms() {
      if (PW.FARM_STORE === false) return;
      for (const city of cities) {
        if (city.kind !== 'farm' || city.fallen || !city.main || !city.main.placed) continue;
        const b = world.buildings[city.main.owner - 1];
        if (!b || !b.canvas || b.ruined || b.dismantled) continue;
        const cap = (b.storage && b.storage[0] && b.storage[0].capacity) || (80 + 20 * Math.min(4, Math.max(0, (city.level || 1) - 1)));
        if (!b.store) b.store = { sm: 0, cap };
        else b.store.cap = cap;
        if (b.store.sm > cap) b.store.sm = cap;
        const strips = (city.fields || []).filter((f) => f && f.columns > 0);
        b.fields = city.fields || [];   // (the city's LIVE list, not a copy: a strip sown between two syncs is on the record at once - s7's farm read 8 of 9, 12-20)
        if (strips.length && (!b.field || b.field.composite)) {
          const columns = strips.reduce((s, f) => s + f.columns, 0), alive = strips.reduce((s, f) => s + (f.alive || 0), 0);
          const growth = columns ? strips.reduce((s, f) => s + Math.min(1, f.growth) * f.columns, 0) / columns : 0;
          b.field = { composite: true, x0: Math.min(...strips.map((f) => f.x0)), x1: Math.max(...strips.map((f) => f.x1)), columns, alive, growth, strips: strips.length };
        }
      }
    }
    // ECONOMY stage 4, the WGM half (the plan's §2.4, the user's population rule; behind PW.CIVILIANS on by default): the records
    // carry what PS's civilians need - HOME SLOTS on a population building (H = 6 a level, today's POP a tower), WORK POSTS on a
    // plant and a farm (2 + level/2), each slot a standing cell with the DOOR the walker comes to (never into the body: the
    // three layers' rule), and a CHIMNEY on a population building's roof for PS's smoke while anyone is home. The windows are lit
    // by who is home (PW.civilians.inside), repainted no more than once in 5 s a building. The census reads PS's counts when
    // they exist: POP = the civilians alive, WORKERS = those at work; the army cap stays on the home slots (the plan's first cut).
    // (posts sized to the homes - PS's 12-20 probe: at 2 + level/2 a post, 30 of 36 civilians a side had nowhere to go and the
    // streets were empty; the user's item 6 is every civilian visible going to work)
    const HOMES_PER_LEVEL = 6, POSTS = (level) => HOMES_PER_LEVEL * Math.max(1, level || 1);
    const civiliansOn = () => PW.CIVILIANS !== false;
    const doorOf = (b) => { const d = (b.doors || [])[0]; return d ? { x: d.x, y: d.bottom } : { x: Math.round((b.body.left + b.body.right) / 2), y: b.ground - 1 }; };
    function slotsAlong(b, n, rows) {
      // (n standing cells spread along the given floor rows, inside the walls, round-robin over the rows)
      const out = [], door = doorOf(b);
      const floors = rows.length ? rows : [{ y: b.ground, left: b.body.left + Li(6), right: b.body.right - Li(6) }];
      for (let k = 0; k < n; k += 1) {
        const f = floors[k % floors.length], per = Math.ceil(n / floors.length), j = Math.floor(k / floors.length);
        const span = Math.max(1, f.right - f.left), x = Math.round(f.left + span * ((j + 0.5) / per));
        out.push({ x, y: f.y - 1, door, taken: false });
      }
      return out;
    }
    function syncHomes() {
      if (!civiliansOn()) return;
      for (const city of cities) {
        if (city.fallen || !city.faction) continue;
        for (const lot of [city.main, ...city.rings.left, ...city.rings.right]) {
          if (!lot || !lot.placed) continue;
          const b = world.buildings[lot.owner - 1];
          if (!b || !b.canvas || !b.body || b.ruined || b.dismantled) continue;
          if (b.type === 'population' && !lot.mil) {
            const n = Math.max(1, lot.level || 1) * HOMES_PER_LEVEL;
            if (!b.homes || b.homes.length !== n || b.homes.ox !== b.ox) { const h = slotsAlong(b, n, (b.floors || []).filter((f) => f.storey > 0)); h.ox = b.ox; b.homes = h; }
            if (!b.chimney || b.chimney.ox !== b.ox) b.chimney = { x: Math.round((b.body.left + b.body.right) / 2), y: b.body.top, ox: b.ox };
          } else if (b.type === 'plant' || b.type === 'farm' || b.type === 'mine') {
            const n = POSTS(city.level);
            if (!b.posts || b.posts.length !== n || b.posts.ox !== b.ox) { const p = slotsAlong(b, n, []); p.ox = b.ox; b.posts = p; }
          }
          // (the windows lit by who is home: PS's count, this side's repaint)
          if (PW.CIVILIAN_LIGHTS !== false && b.type === 'population' && !b.underConstruction && PW.civilians && PW.civilians.inside) {
            const t = world.tick || 0;
            if (t - (b.litAt || -1e9) >= 300) {
              const home = (PW.civilians.inside(world, b.id) || {}).home || 0, lit = home > 0;
              if (b.lit !== lit) { lightWindows(b, lit); b.lit = lit; }
              b.litAt = t;
            }
          }
        }
      }
    }
    // (the windows' glass repainted lit or dark - the cells round each window point in the building's own grid)
    const LIT = [255, 214, 140], DARK = [54, 82, 100];
    function lightWindows(b, lit) {
      const g = PW.gridOf ? PW.gridOf(world, b) : world, GLASS = PW.M.GLASS;
      const col = (x, y) => PW.abgr(lit ? LIT[0] - ((x * 3 + y) % 5) * 6 : DARK[0], lit ? LIT[1] : DARK[1], lit ? LIT[2] : DARK[2]);
      // (the GLASS of its facade and walls, found once a body: b.windows are the back wall's painted panes, not glass)
      // (the glass found again whenever the body changes - its origin, its level, its building - and never kept as an EMPTY list: a
      // home first looked at while it was still a site cached no glass and never lit, PS's review of 12-20)
      const key = `${b.ox}:${b.level}:${b.underConstruction ? 1 : 0}`;
      if (!b.glassCells || b.glassCells.key !== key || !b.glassCells.length) { const cells = []; for (let y = b.body.top; y < b.ground; y += 1) for (let x = b.body.left; x <= b.body.right; x += 1) if ((PW.get(g, x, y) & 63) === GLASS && PW.getOwner(g, x, y) === b.id) cells.push(x, y); cells.key = key; b.glassCells = cells; }
      let n = 0;
      for (let i = 0; i < b.glassCells.length; i += 2) { const x = b.glassCells[i], y = b.glassCells[i + 1]; if ((PW.get(g, x, y) & 63) !== GLASS) continue; PW.setLayer(g, 'paint', x, y, col(x, y)); n += 1; }
      return n;
    }
    // N116 (the user's): in a match no city levels by itself - its side chooses which to raise and
    // pays for it (PW.game.upgrade); the spread and the towers coming of age follow on their own up
    // to the level it has (the towers' ages then free: the upgrade paid for them). (`manual` is
    // declared with the purse rules, above.)
    const topLevel = (city) => (city.kind === 'military' ? MIL_TOP : city.kind === 'farm' || city.kind === 'plant' ? 7 : city.kind === 'mine' ? 5 : (city.levelCap || MAX_LEVEL));
    function upgrade(city) {
      if (!city || city.fallen) return { ok: false, note: 'no such city' };
      if (city.level >= topLevel(city)) return { ok: false, note: `level ${city.level} is its top` };
      if (!city.main || !city.main.placed) return { ok: false, note: 'still building its main' };
      const span = city.kind === 'capital' ? city.edge : city.capEdge || city.edge;
      if (nearBlast(span.left, span.right)) return { ok: false, note: 'too near a fresh blast' };
      const ok = city.kind === 'capital' ? levelUp(city) : city.kind === 'farm' ? farmLevelUp(city) : city.kind === 'plant' ? plantLevelUp(city) : city.kind === 'mine' ? mineLevelUp(city) : militaryLevelUp(city);
      return ok ? { ok: true, level: city.level } : { ok: false, note: 'no room to grow' };
    }
    // N120 (the user's): from the first seed, the core, growth spreads outward - its towers, and its
    // farms: past its edge, once it has STARTER_FARMS[k] rings, a farm of its own takes root (free).
    const STARTER_FARMS = [2, 5];
    function starterFarm(city) {
      if (!city.start || city.fallen) return false;
      const k = city.farmsSown || 0;
      if (k >= STARTER_FARMS.length || city.rings.left.length + city.rings.right.length < STARTER_FARMS[k]) return false;
      // (the side away from the middle of the map first - the farms behind the town)
      const away = city.x < world.width / 2 ? 'left' : 'right';
      for (const side of k % 2 ? [away === 'left' ? 'right' : 'left', away] : [away, away === 'left' ? 'right' : 'left']) {
        const dir = side === 'left' ? -1 : 1;
        for (let d = Li(140); d <= Li(520); d += Li(95)) {
          // (a farm sown where debris still moves waits for the calm - Q18 - and is its town's when it roots)
          const r = drop(city.edge[side] + dir * d, 'farm', city.style, city.faction, { onRoot: (farm) => { farm.fromStart = city.id; } });
          if (r.ok) { city.farmsSown = k + 1; if (r.city) r.city.fromStart = city.id; note(city, r.city ? 'a farm takes root beside it' : 'a farm waits for the dust to settle'); return true; }
        }
      }
      city.farmTries = (city.farmTries || 0) + 1;
      if (city.farmTries > 6) { city.farmsSown = k + 1; city.farmTries = 0; }   // (no ground for it: the next)
      return false;
    }
    function act(city) {
      city.actions += 1;
      if (city.kind === 'capital' && starterFarm(city)) return true;
      if (city.kind === 'capital' && starterPlant(city)) return true;
      if (city.kind === 'capital') {
        const lots = city.rings.left.length + city.rings.right.length;
        if (!manual && lots >= city.level * 2 && city.level < (city.levelCap || MAX_LEVEL)
          && !nearBlast(city.edge.left, city.edge.right)
          // (nor while a building of it is still coming down off its heap: the level-up re-seats the
          // rings and the come-down is forgotten - seed 7 at k=2; nor while one is still going up: the
          // re-seat starts its site again from the gift)
          && ![city.main, ...city.rings.left, ...city.rings.right].some((l) => heaped(l) || stillBuilding(l))) { if (!pay(city, 'level')) return false; return levelUp(city); }   // N60 fire gate; N4 paid; N33 rank cap; N116 by hand in a match
        // The edge creeps out on its own slow clock; the towers level by age, not here (N48).
        const sides = city.rings.left.length <= city.rings.right.length ? ['left', 'right'] : ['right', 'left'];
        for (const s of sides) {
          if (city.appendClock[s] < APPEND_EVERY) continue;
          if (tryAppend(city, s)) { city.appendClock[s] = 0; return true; }
          city.appendClock[s] = APPEND_EVERY * 0.6;   // blocked: look again a little later
        }
        if (city.infillClock >= INFILL_EVERY && calmCity(city)) {       // N51: the town fills its gaps as it grows
          city.infillClock = 0;
          if (tryInfill(city)) return true;
        }
        return false;
      }
      if (city.kind !== 'capital' && !calmCity(city)) return false;
      if (city.kind === 'plant') {
        // (ECONOMY stage 1: the plant is its one building - levelled by hand in a match, by itself in the lab; no outbuildings)
        if (!manual && city.level < 7 && city.actions % 10 === 9 && pay(city, 'level')) return plantLevelUp(city);
        return false;
      }
      if (city.kind === 'mine') {
        // (ECONOMY stage 5: the mine is its headframe; its shaft and drifts are coreShaft's work)
        if (!manual && city.level < 5 && city.actions % 10 === 9 && pay(city, 'level')) return mineLevelUp(city);
        return false;
      }
      if (city.kind === 'farm') {
        if (city.actions % 5 === 4) {
          if (!manual && city.level < 7 && city.actions % 10 === 9 && pay(city, 'level')) return farmLevelUp(city);   // N69 cap; N4 paid; N116 by hand in a match
          // (item 10, the user's 2026-12-10: no outbuildings - a farm is its one building and its fields)
          return false;
        }
        const sides = city.actions % 2 ? ['left', 'right'] : ['right', 'left'];
        for (const s of sides) if (extendFields(city, s)) return true;
        return false;
      }
      return militaryAct(city);
    }

    // N60: the lab must run smoothly through mass development and blast storms at once. The
    // crews take cover: while the air is thick (particles) or pieces are still falling
    // (fragments), growth does NO heavy work - no appends, no re-seats, no joints - and even
    // in calmer moments only one heavy op runs per tick while any dust hangs. A fresh crater
    // keeps restamps away locally besides (never rebuild into a live collapse).
    // A storm is falling pieces, a very recent blast, or an extreme particle load - NOT the
    // smoke that hangs for minutes after (the long smoulders kept the crews in cover forever).
    const stormy = () => {
      if (world.fragments && typeof world.fragments.list === 'function') {
        const fl = world.fragments.list();
        if (fl && fl.length > 0) return true;
      }
      // (matter only since PS's effects pool - about 4% of a storm's particles, bursty: PS's measure,
      // seed 7 at k=2 - its 100 is "a battle is on" as the old 6000 of both was, 80% of a storm against
      // 92%. The effects never gate the world: the detail level may cut them)
      if (world.particles && world.particles.count > 100) return true;
      if (world.labBlasts && world.labBlasts.length) {
        const last = world.labBlasts[world.labBlasts.length - 1];
        if ((world.tick || 0) - last.t < 240) return true;
      }
      return false;
    };
    // THE WORK GATE (Q18, the user's yes 2026-12-09): no growth where debris moves over, in or
    // ahead of it - PS's PW.workGate over the span widened GATE_SIDE each way, from GATE_ABOVE over
    // the highest roof or ground across it to just under the lowest. An append asks it of its front,
    // a tower coming of age of its own lot; the clocks keep what they have and the action is tried
    // again. (A level-up the side PAYS for is the player's choice and is not held: the crews who
    // raise what it re-seats are - their gate is the repair's.) Absent the gate, always calm.
    const GATE_SIDE = Li(24), GATE_ABOVE = Li(160);
    const calmSpan = (x0, x1) => {
      if (!PW.workGate) return true;
      const a = Math.max(0, Math.round(Math.min(x0, x1)) - GATE_SIDE), z = Math.min(world.width - 1, Math.round(Math.max(x0, x1)) + GATE_SIDE);
      let top = Infinity, bot = -Infinity;
      for (let x = a; x <= z; x += Li(8)) { const g = world.groundTop[x]; if (g < top) top = g; if (g > bot) bot = g; }
      if (!Number.isFinite(top)) return true;
      const g = PW.workGate(world, { x0: a, y0: Math.max(0, top - GATE_ABOVE), x1: z, y1: Math.min(world.height - 1, bot + Li(24)) });
      return !g || g.open;
    };
    // (FIX B, 12-24 - PW.BRIDGE_GATE_DECK: a BRIDGE crew's box. The general box runs from GATE_ABOVE over the ground down to
    // groundTop + 12, and over a lake groundTop is the water's surface - so the box reached 12 rows under it, and every powder cell
    // shifting in a sandy bed stamped it: s11's east end read 'debris' twenty minutes with nobody there (bridges-s11.log). The deck's
    // box ends at the deck's lowest row + its thickness + Li(6): what falls ON the work gates it, the bed under the water does not.
    // = false: the general box, as before)
    const calmDeck = (br, x0, x1) => {
      if (PW.BRIDGE_GATE_DECK === false) return calmSpan(x0, x1);
      if (!PW.workGate) return true;
      const a = Math.max(0, Math.round(Math.min(x0, x1)) - GATE_SIDE), z = Math.min(world.width - 1, Math.round(Math.max(x0, x1)) + GATE_SIDE);
      let top = Infinity;
      for (let x = a; x <= z; x += Li(8)) { const g = Math.min(world.groundTop[x], deckRowAt(br, Math.max(br.x0, Math.min(br.x1, x)))); if (g < top) top = g; }
      if (!Number.isFinite(top)) return true;
      const g = PW.workGate(world, { x0: a, y0: Math.max(0, top - GATE_ABOVE), x1: z, y1: Math.min(world.height - 1, deckLow(br) + (br.rows || 2) + Li(6)) });
      return !g || g.open;
    };
    // (a city's whole span, looked at once a half second for the work that may land anywhere in it -
    // infill, joints, wings, a farm's fields, a base's outbuildings)
    const calmCity = (city) => {
      const t = world.tick || 0;
      if (city.gateAt !== undefined && t < city.gateAt) return !city.waiting;
      city.gateAt = t + 30;
      const es = [city.edge, city.fieldEdge].filter(Boolean);
      if (!es.length) return true;
      const l = Math.min(...es.map((e) => e.left));
      const r = Math.max(...es.map((e) => e.right));
      city.waiting = calmSpan(l, r) ? null : 'debris';
      return !city.waiting;
    };
    const nearBlast = (x0, x1) => {
      if (!world.labBlasts) return false;
      const now = world.tick || 0;
      for (const bl of world.labBlasts) {
        if (now - bl.t > 180) continue;
        if (bl.x >= x0 - Li(400) && bl.x <= x1 + Li(400)) return true;
      }
      return false;
    };
    // WARZONES (the user's 12-13; design accepted 12-14): land the war has scarred - scorched by
    // missiles or fire, ash, or heaped with debris, rubble, ruin or wrecks - takes no population
    // building and no farm until nature has grown back over it. pw-life's slow lane does the healing:
    // scorch fades, ash and rubble weather into soil, grass comes back, in some game minutes. Military
    // buildings and hangars build there; the starting capitals, a winner's capital raised over the
    // ruins and a city's own main standing again are exempt. A span is a warzone if more than
    // WAR_SHARE of the top WAR_DEPTH cells of what lies on it (read down from above the surface - a
    // debris heap is no groundTop matter) are scarred: scorched, ash, or battle debris. (The user's
    // 12-14: scorch counts like debris - with 'any scorched cell' one small scar held a lot for the
    // thirteen minutes its last cell took to fade.)
    const WAR_DEPTH = Li(8), WAR_SHARE = 0.05, WAR_LOOK = Li(64);
    const WAR_JUNK = new Uint8Array(64);
    for (const id of [M.DEBRIS, M.RUBBLE, M.RUIN, M.WRECK]) if (id !== undefined) WAR_JUNK[id] = 1;
    function warzone(x0, x1) {
      let cells = 0, junk = 0;
      for (let x = Math.max(2, Math.round(Math.min(x0, x1))); x <= Math.min(world.width - 3, Math.round(Math.max(x0, x1))); x += 1) {
        let y = Math.max(3, world.groundTop[x] - WAR_LOOK);
        while (y < world.height - 3 && (PW.get(world, x, y) & 63) === M.AIR) y += 1;
        for (const end = Math.min(world.height - 3, y + WAR_DEPTH); y < end; y += 1) {
          if (PW.getOwner(world, x, y)) continue;
          const id = PW.get(world, x, y) & 63;
          if (id === M.AIR || id === M.WATER) continue;
          cells += 1;
          // (a lump the weather leaves in the dirt it made of a heap - one rubble cell in four, by place:
          // pw-life's - is the land's now; counted, a weathered heap's lumps held a lot for good)
          if (id === M.RUBBLE && PW.weatherLump && PW.weatherLump(x, y)) continue;
          if (WAR_JUNK[id] || id === M.ASH || (PW.getFlags(world, x, y) & FLAG.SCORCH)) junk += 1;
        }
      }
      return cells > 0 && junk > cells * WAR_SHARE;
    }
    // (a lot's warzone look: its body and one lot gap either side)
    const warLot = (cx, w) => warzone(cx - w / 2 - L(24), cx + w / 2 + L(24));
    // NO CAPITAL IN A BLASTED PIT (W2, the passages plan approved 12-22): a capital other than a side's
    // starting one is not planted where the war has dug the land out - the ground over its site lying, by
    // its median column, more than two storeys (Li(76)) under the line the world was made with. s7's
    // forward-capital site at x 3,948 changed hands nine times in 45 minutes, each fall deepening the pit
    // (its floor 80-100 rows down), and the men inside could not climb out toward the enemy (PS's trace).
    // The takeover then tries its next place along; nature and the way crew fill the pit meanwhile.
    // (PW.PIT_RULE = false: the rule off - capitals planted as before. A function, not consts: a drop can come before this line runs)
    function pitAt(cx) {
      const made = world.terrainTop, look = Li(60), deep = Li(76);
      if (!made) return false;
      const d = [];
      for (let x = Math.max(2, Math.round(cx - look)); x <= Math.min(world.width - 3, Math.round(cx + look)); x += 1) d.push(world.groundTop[x] - made[x]);
      if (!d.length) return false;
      d.sort((a, b) => a - b);
      return d[d.length >> 1] > deep;
    }
    let stepTick = 0;
    // N129 (the user's, 2026-11-24): a city's tunnel grows from the centre bottom of its core - a
    // lined neck through the hatch in the core's casing, then a shaft straight down, a box at a time
    // as the workings' clock goes on, to the depth of the ore it is bound for; then it branches out
    // sideways, a drive to each body of ore in reach, and where a branch comes to the ore a mine opens
    // there. A city digs from TUNNEL_LEVEL, with BRANCHES_AT3 branches and one more a level. A
    // military base on a mountain digs its own from its first level, three times slower, and its
    // tunnel goes on growing: another branch every BRANCH_GAP while ore is in reach. (Towns laid at
    // the world's making have their own starter mines.)
    const SHAFT_STEP = Li(12), SHAFT_EVERY = 1.6, NECK = Li(4), BRANCHES_AT3 = 2, BRANCH_GAP = 150, BRANCH_MAX = 6;
    const mountainBase = (city) => city.kind === 'military' && city.setting === 'mountain';
    const claims = () => world.miningClaims || (world.miningClaims = new Set());
    // How many branches the tunnel may have by now.
    function branchesDue(city, s, now) {
      if (mountainBase(city)) return Math.min(BRANCH_MAX, 1 + Math.floor((now - s.born) / (BRANCH_GAP * s.slow)));
      return Math.min(BRANCH_MAX, BRANCHES_AT3 + Math.max(0, city.level - TUNNEL_LEVEL));
    }
    // The next body of ore for a branch: the nearest one in reach not yet reached, nor sought. Depth
    // costs the shaft little - it goes on down - so ore is judged mostly by how far out it lies.
    const BRANCH_REACH = Li(1400);
    function nextOre(s) {
      const taken = new Set(claims());
      for (const o of PW.mining.list(world)) { taken.add(o.node); if (o.prospect) taken.add(o.prospect.node); }
      for (const o of PW.mining.trips(world)) if (o.prospect) taken.add(o.prospect.node);
      let node = null, best = Infinity;
      for (const n of (world.layout && world.layout.nodes) || []) {
        if (n.found || taken.has(n) || s.tried.has(n) || (n.amount || 0) < 40) continue;
        const dx = Math.abs(n.x - s.x);
        // (the bottom cut, 12-22: a mine's depths - the vein's least depth under the ground, the workings' clearance over the
        // bottom, the shaft's foot - scale with the ground left under the base line: 132 of 260 rows under the cut, so a shaft
        // half as deep; the flag off, the scale is exactly 1)
        const ur = underScale(world);
        if (dx > BRANCH_REACH || n.y < world.groundTop[n.x] + Li(220) * ur || n.y > world.height - Li(150) * ur) continue;
        const d = dx + 0.5 * Math.abs(n.y - (s.bottom || s.top + Li(300)));
        if (d < best) { best = d; node = n; }
      }
      if (node) { s.tried.add(node); claims().add(node); }
      return node;
    }
    // (the bottom cut's share of the underground: 1 with the flag off; 132/260 with the 128-row cut)
    function underScale(world) {
      const cut = PW.BOTTOM_CUT_ROWS || 0, base = world.layout && world.layout.baseY;
      return cut > 0 && Number.isFinite(base) ? (world.height - base) / (world.height - base + cut) : 1;
    }
    function coreShaft(city) {
      // (a side's city, or a neutral town growing through a match - N130; the world's standing towns
      // otherwise keep their starter mines)
      if (!PW.tunnels || !PW.mining || city.kind === 'farm' || city.kind === 'plant' || !city.main || !city.main.placed) return false;
      if (!(city.neutralGrows || (city.faction && !city.adopted))) return false;
      // (the retirement: only a mountain base still digs - its shaft and its way out, nothing more - and, stage 5, a MINE: its
      // shaft from the headframe's mouth and its drifts to the ore, behind PW.MINESHAFTS)
      const isMine = city.kind === 'mine' && PW.MINESHAFTS !== false;
      if (PW.RETIRED && !mountainBase(city) && !isMine) return false;
      if (city.kind === 'mine' && !isMine) return false;
      const T = PW.tunnels.state(world);
      let s = city.shaft;
      if (!s) {
        // (the user's: a seed makes no tunnel at once - its city starts digging at TUNNEL_LEVEL; a
        // mountain base from the first; and a side's starting base - the core bunker its match opens
        // with - has its tunnel from the start of the game, growing down from under the bunker)
        const recNow = world.buildings[city.main.owner - 1];
        // (N155: a watch-tower base - on a mountain its shaft still goes down from the spawn core's
        // vault, where its adit to the mountain's foot and its link are planned from: seed 7's adit,
        // started from the tower's foot, ran out over a cave and left its men no way down)
        // (a split base's tower stands apart from its hangar - the user's, 2026-12-02: the shaft goes
        // down from the foot of the 'mast' lot's tower; till it stands, from the spawn core's vault)
        const mast = [...city.rings.left, ...city.rings.right].find((l) => l.variant === 'mast' && l.placed);
        const towerRec = mast ? world.buildings[mast.owner - 1] : recNow;
        const watch = towerRec && towerRec.canvas && towerRec.canvas.watch && towerRec.canvas.watch.shaft && !mountainBase(city) ? towerRec.canvas.watch : null;
        if (city.level < TUNNEL_LEVEL && !mountainBase(city) && !city.start && !watch && !isMine) return false;
        const rec = recNow;
        if (!rec || rec.underConstruction || !rec.cores || !rec.cores.length) return false;
        const core = rec.cores.find((k) => k.vault) || rec.cores[0];
        // (N155, the user's: each base builds its own tunnel system from the foot of its tower - the
        // shaft goes down from under the tower's stair, not the spawn core's vault)
        // (its ladder going on down the tower's own: the shaft's ladder is laid 2 left of its middle)
        // (a MINE's shaft goes down from the headframe's mouth, the cage's place under the sheaves)
        const mouth = isMine && rec.canvas.shaft ? { x: Math.round(rec.ox + rec.canvas.shaft.x), top: rec.ground } : null;
        const x = mouth ? mouth.x : watch ? Math.round(towerRec.ox + (watch.ladderX ?? (watch.shaft[0] + watch.shaft[1]) / 2) + Li(2))
          : Math.round(core.vault ? (core.vault.x0 + core.vault.x1) / 2 : core.x);
        // (the hatch: the first row under the core's own casing - its steel and plate are left whole)
        let top = mouth ? mouth.top : watch ? towerRec.ground : Math.round(core.vault ? core.vault.bottom : core.y + Li(6));
        const shaftOwner = watch ? towerRec.id : city.main.owner;
        const casing = (id) => id !== M.AIR && id !== M.FOUNDATION;
        while (top < world.height - Li(200) * underScale(world) && PW.getOwner(world, x, top) === shaftOwner && casing(PW.get(world, x, top) & 63)) top += 1;
        const g = world.groundTop[x], tried = new Set();
        s = { x, top, y: top, bottom: 0, net: 0, at: T.time + SHAFT_EVERY, tried, branches: [], born: T.time, level: city.level, owner: shaftOwner,
          slow: mountainBase(city) ? 3 : 1, done: false, sunk: false };
        const first = [];
        if (!PW.RETIRED || isMine) for (let k = 0; k < branchesDue(city, s, T.time); k += 1) { const n = nextOre(s); if (n) first.push(n); }   // (a mine sinks to its ore's depth)
        // (deep enough for the deepest ore it is bound for, its floor a little under the body's middle)
        const ur = underScale(world);
        s.bottom = Math.round(Math.min(world.height - Li(140) * ur, Math.max(top + Li(160) * ur, g + Li(240) * ur, ...first.map((n) => n.y + Li(8)))));
        s.targets = first;
        s.net = PW.tunnels.createNetwork(world, { side: city.faction || 'neutral', x, y: top, building: city.main.owner, use: isMine ? 'mine' : undefined, crude: isMine }).id;
        // N130: a base up on a mountain digs its way out - an adit from its shaft at the level of the
        // mountain's foot on its front, out to the daylight there (the shaft goes at least that deep)
        if (mountainBase(city)) {
          const exit = exitPlan(city, s);
          if (exit) { s.exit = exit; s.bottom = Math.min(world.height - Li(140), Math.max(s.bottom, exit.row + Li(2))); }
        }
        city.shaft = s;
      }
      if (s.done || T.time < s.at) return false;
      s.at = T.time + SHAFT_EVERY * s.slow;
      const net = T.networks[s.net - 1];
      if (!net) { s.done = true; s.why = 'no network'; return false; }
      // N139 exposed: the fast clock re-seats a city's main AFTER its tunnel has started, and the
      // shaft kept digging at the OLD x - a naked 9-wide neck deepening in the open lane (seed 3's
      // 56-row pit across the drive, pw-vehicle). A shaft still sinking whose mouth no longer sits
      // under its own main is abandoned: the neck is backfilled to the surface, the ground made
      // whole, and the city starts a fresh shaft from where its main stands now.
      // (judged by POSITION, not cell owner - the lining rewrites the hatch cells to the
      // network's own stamp on every healthy shaft)
      // (the building the shaft went down from: the main, or a split base's tower standing apart)
      const mainRec = world.buildings[(s.owner || city.main.owner) - 1];
      const orphaned = mainRec && mainRec.body && (s.x < mainRec.body.left - Li(4) || s.x > mainRec.body.right + Li(4));
      if (orphaned) {
        // (sunk or not: the MOUTH is sealed - the first sixty rows - so no open neck cuts the
        // lane; what was dug below stays as an abandoned working, and the city sinks a fresh
        // shaft from where its main stands now)
        const half = Math.max(NECK, Li(5));
        for (let y = s.top; y <= Math.min(s.y + Li(2), s.top + Li(60), world.height - 2); y += 1) {
          for (let x = s.x - half; x <= s.x + half; x += 1) {
            const id0 = PW.get(world, x, y) & 63;
            if (PW.mat.phase[id0] <= PW.PHASE.GAS && !PW.getOwner(world, x, y)) {
              PW.set(world, x, y, M.SOIL, { quiet: true });
              PW.setFlag(world, x, y, FLAG.TUNNEL | FLAG.CARVED | FLAG.RAW | FLAG.LADDER, false);
            }
          }
        }
        for (let x = s.x - half - Li(2); x <= s.x + half + Li(2); x += 1) PW.refreshGroundTop(world, x);
        city.shaft = null;
        return false;
      }
      if (!s.sunk) {
        // ---- straight down ----
        const y1 = Math.min(s.bottom, s.y + SHAFT_STEP);
        // (a shaft stops short of a mountain's road tunnel: its foot is where it stands then)
        // (and short of an underground lake under it - N136: a shaft is never sunk into the water)
        if ((PW.mining.crossesRoad && PW.mining.crossesRoad(world, s.x - Li(34), s.y, s.x + Li(34), y1 + Li(34)))
          || (PW.mining.crossesAquifer && PW.mining.crossesAquifer(world, s.x - Li(34), s.y, s.x + Li(34), y1 + Li(34)))) {
          if (s.y - s.top < Li(40)) { s.done = true; s.why = 'a road tunnel or a lake under it'; return false; }
          s.bottom = s.y;
        } else {
          // (the neck: narrow through the made ground the core stands in, the shaft's full width below)
          const half = s.y - s.top < Li(40) ? NECK : Li(11);
          if (!PW.tunnels.digBox(world, net, s.x - half, s.y, s.x + half, y1, { kind: 'shaft', keepOre: true }).ok) { s.done = true; s.why = 'blocked'; return false; }
          if (ST.ladder) ST.ladder(world, s.x - Li(2), s.y, y1 - 1);
          s.y = y1;
        }
        if (s.y >= s.bottom) {
          // the shaft's foot: a landing, and the branches set out from the shaft
          PW.tunnels.digBox(world, net, s.x - Li(34), s.bottom - Li(30), s.x + Li(34), s.bottom + Li(2), { kind: 'room', keepOre: true });
          s.sunk = true; s.sunkAt = T.time;
          // (a MINE: the elevator down the shaft - the building lifts' own duct - and the MACHINE at the foot)
          if (isMine) {
            if (PW.foundations && PW.foundations.siteColumn && !s.lift) { PW.foundations.siteColumn(world, s.x, s.top - Li(10), s.bottom, mainRec ? mainRec.id : city.main.owner); s.lift = true; }
            city.machine = { x: s.x, y: s.bottom };
          }
        }
        // (the way out leaves as soon as the shaft has passed its level)
        if (s.exit && s.y >= s.exit.row) stepExit(city, s, net, T);
        return true;
      }
      if (s.exit) stepExit(city, s, net, T);
      if (PW.RETIRED && !isMine) return true;   // (the way out alone: no link to the capital, no ore branches - a mine drives its drifts)
      if (mountainBase(city)) stepLink(city, s, net, T);
      // ---- out sideways: each branch a step ----
      const live = s.branches.filter((b) => !b.end);
      for (const t of s.targets.splice(0)) live.push(branch(s, t, T.time));
      if (s.branches.length < branchesDue(city, s, T.time) && T.time >= (s.sniffAt || 0)) {
        const n = nextOre(s);
        if (n) live.push(branch(s, n, T.time)); else s.sniffAt = T.time + 30;   // (no ore in reach: look again later)
      }
      if (!live.length) return false;
      for (const b of live) {
        if (b.node.found && !b.opened) { b.end = 'reached by another'; continue; }
        const r = PW.mining.driveStep(world, net, b);
        if (r === 'done') b.end = 'mine';
        else if (r === 'stop') b.end = 'stopped';
        if (b.end) claims().delete(b.node);
      }
      return true;
    }
    // ---- N130 (the user's, 2026-11-24): a mountain base's ways out ----------------------------------
    // Before a base up on a mountain sends out a man it needs a proper way out. Its shaft goes down
    // to the level of the mountain's foot on its front, and an adit is driven out from it at that
    // level to the daylight there. Once the adit is through, a room is opened by the shaft, and when
    // its dust has settled a military spawn core is set down on its floor and built up: from it the
    // base's troopers come up and walk out (PW.game's way out - hulls still wait for the road tunnel).
    // And the base's tunnels are joined to its side's main base: a drive from the shaft's foot to the
    // capital's shaft, slowly, as the rest of its tunnel grows.
    const ADIT_STEP = Li(12), ADIT_H = Li(30), ADIT_MAX = Li(6000), ROOM_W = Li(80), ROOM_H = Li(44), SETTLE = 6, CORE_BUILD = 0.08;
    const front = (city) => (city.faction === 'right' ? -1 : 1);
    // Under a neutral gun: within a standing neutral autocannon's sight, wherever it is mounted.
    // (A town's guns are not all in its street - seed 3's neutral@12787, its street 12744..13119,
    // had a turret out at 12643 that shelled a base's first man at the mouth 218 cells off, while
    // the street said he was 320 off.)
    function underNeutralGun(x) {
      const reach = PW.units && PW.units.SIGHT && PW.units.SIGHT.turret ? PW.units.SIGHT.turret.reach : 0;
      const T = PW.defence && PW.defence.TYPES;
      return (world.defence || []).some((u) => !u.dead && u.side === 'neutral' && T && T[u.type] && T[u.type].kind === 'cannon'
        && Math.abs(u.x - x) <= reach);
    }
    function exitPlan(city, s) {
      const rel = world.layout && world.layout.relief;
      if (!rel) return null;
      // The adit drives DOWN to the mountain's foot - so it goes the way the flank actually
      // descends, not blindly toward the enemy. An outpost on a flank that RISES to its front
      // (into a taller neighbour - the reshaped world's ranges climbing to the centre: seed 3's
      // base at 5485 on a range rising right, its front 'foot' higher than the shaft) would find
      // no foot that way and never plan an adit (mil-exits' 'no exit planned'). Both sides are
      // measured; the front is kept when it descends enough, else the downhill side carries the
      // way out. (A man still walks from the mouth round to the front over open ground.)
      const foot = (dir) => {
        let x = s.x;
        while (x > Li(80) && x < world.width - Li(80) && rel[x] > 0.15) x += dir * Li(8);
        return { dir, x, row: world.groundTop[x] - 1 };
      };
      const f = foot(front(city)), b = foot(-front(city));
      // (prefer the front where it drops a real adit's worth; else whichever side drops more)
      let pick = (f.row - s.top >= Li(60)) ? f : (b.row - s.top > f.row - s.top ? b : f);
      // (the base's OWN runway holds its front ground: an adit breaking out among the runway's
      // footing courses walls its own way out - freeze 4's s7, the mouth at 5861 under the deck
      // from 5797. A foot whose walk-out lies in the runway's span steps aside, and the other
      // side carries the way out when it drops enough - N130's own rule, one more reason.)
      const mainRec = world.buildings[(s.owner || city.main.owner) - 1];
      const rw = mainRec && mainRec.runway;
      const rspan = rw ? [Math.min(rw.from, rw.from + (rw.direction || 1) * (rw.length || 0)), Math.max(rw.from, rw.from + (rw.direction || 1) * (rw.length || 0))] : null;
      const overlaps = (ft) => {
        if (!rspan) return false;
        const z0 = Math.min(ft.x - Li(20), ft.x + ft.dir * Li(80)), z1 = Math.max(ft.x - Li(20), ft.x + ft.dir * Li(80));
        return z1 >= rspan[0] - Li(10) && z0 <= rspan[1] + Li(10);
      };
      // (and the NEUTRALS' ground: a mouth opening onto an armed neutral town's field of fire
      // is no way out either - s11's foot at 5146 lay 150 cells from neutral@4391's street,
      // and its cannon shelled the first man straight down the open bore. Whether neutral
      // guns should fire on a passer-by at all is the USER's policy question, logged for the
      // morning; the miners meanwhile pick the other flank when it drops enough.)
      const nearNeutralGuns = (ft) => (world.settlements || []).some((st) => st.side === 'neutral'
        && st.buildings && st.buildings.some((bb) => bb.type === 'military')
        && ft.x >= st.streetLeft - Li(500) && ft.x <= st.streetRight + Li(500))
        || underNeutralGun(ft.x);
      const bad = (ft) => overlaps(ft) || nearNeutralGuns(ft);
      const other = pick === f ? b : f;
      if (bad(pick) && !bad(other) && other.row - s.top >= Li(40)) pick = other;
      if (pick.row - s.top < Li(40) || pick.row > world.height - Li(160)) return null;   // (truly at the foot: its gate is its way)
      return { dir: pick.dir, row: pick.row, x: s.x + pick.dir * Li(11), footX: pick.x, done: false, why: null, room: null, core: null };
    }
    function stepExit(city, s, net, T) {
      const e = s.exit;
      if (e.why) return;
      if (!e.done) {
        const nx = e.x + e.dir * ADIT_STEP, a = Math.min(e.x, nx), b = Math.max(e.x, nx);
        // (meeting a mountain road tunnel the adit stops there: that is its way out)
        if (PW.mining.crossesRoad && PW.mining.crossesRoad(world, a, e.row - ADIT_H - Li(4), b, e.row + Li(4))) {
          e.done = true; e.via = 'road tunnel';
          // (and it is driven ON INTO the road - before, it stopped short in the rock and its men had
          // no way out but over the top: s11's base over the side range's road, 12-15. The last stretch
          // joins the road's own floor - a gravel step-ramp where the levels differ - and the way out is
          // the road's portal on the adit's side, its daylight.)
          const t = (world.roadTunnels || []).find((q) => nx >= q.a - Li(8) && nx <= q.b + Li(8));
          if (t && t.done) {
            const ix = Math.max(t.a, Math.min(t.b, nx + e.dir * Li(6)));
            const f = Math.round(t.floorAt(ix));
            if (Math.abs(f - e.row) <= Li(24)) {
              const lo = Math.min(e.x, ix), hi = Math.max(e.x, ix);
              const top = Math.min(e.row, f) - ADIT_H + 1, bot = Math.max(e.row, f);
              if (PW.tunnels.digBox(world, net, lo, top, hi, bot, { kind: 'drift', exact: true }).ok) {
                // the step-ramp from the adit's floor to the road's, a row a column, gravel (muck)
                for (let k = 0; k <= hi - lo; k += 1) {
                  const x = e.dir > 0 ? lo + k : hi - k;
                  const want = e.row + Math.sign(f - e.row) * Math.min(Math.abs(f - e.row), k);
                  for (let y = want + 1; y <= bot; y += 1) if ((PW.get(world, x, y) & 63) === M.AIR) PW.set(world, x, y, M.GRAVEL | ((PW.hash2(x, y) & 3) << 6), Q);
                }
                e.x = ix; e.mouth = e.dir > 0 ? t.b : t.a; e.joined = t.id;
              }
            }
          }
          return;
        }
        // (a way out is cut clean: ore in its way is broken out with the rock, and a cave it crosses
        // gets a floor laid level across it - no lump to climb, no pit to fall in)
        if (Math.abs(nx - s.x) > ADIT_MAX || !PW.tunnels.digBox(world, net, a, e.row - ADIT_H + 1, b, e.row, { kind: 'drift', exact: true }).ok) { e.why = 'blocked'; return; }
        levelFloor(a, b, e.row);
        e.x = nx;
        // (daylight: the flank's surface ahead has come down to the adit's floor)
        const ahead = Math.max(0, Math.min(world.width - 1, e.x + e.dir * Li(6)));
        // (k>1: the flank keeps its grade while a man's step shrinks with the cells - the mouth is
        // only through when the very next column is down to the floor too, no lined sliver left
        // standing in it taller than a step; at k=1 this is the same test as ever)
        const near = SCALE_K === 1 ? ahead : Math.max(0, Math.min(world.width - 1, e.x + e.dir));
        if (world.groundTop[ahead] >= e.row - Li(2) && world.groundTop[near] >= e.row - Li(2)) {
          e.done = true; e.mouth = e.x; portal(e, net);
          // (the shaft's foot made good level with the adit's floor: it ran a row or two deeper, a pit
          // under the ladder with no rung in it - a man coming back fell in and stayed, PS's mil-exits s11)
          levelFloor(s.x - Li(40), s.x + Li(40), e.row);
          // (and the LIP: the through test above only proves no WALL stands ahead - on a steep
          // flank the ground outside can lie rows BELOW the floor, and a man steps out of the
          // mouth into a drop ('no floor', mil-exits s7/s11 on the free mountains once the
          // centre went neutral). The crews tip their muck at the mouth: a gravel spoil ramp
          // from the floor line down to the flank, one row a column, so the way out WALKS.
          // Gravel is not in the muck-out list, so the ramp survives the keeper.)
          // (first the SILL: the flank can stand a row or two ABOVE the floor past the mouth -
          // the through test allows Li(2) - and a man's step meets a lip of earth (s11's east
          // mouth, 'no floor' two cells out). The miners cut the last lip to the floor: soil
          // only, down to the bore's bottom row, until the flank falls to or below the floor.)
          for (let k = 1; k <= Li(24); k += 1) {
            const x = Math.max(2, Math.min(world.width - 3, e.mouth + e.dir * k));
            PW.refreshGroundTop(world, x);
            const g0 = world.groundTop[x];
            if (g0 > e.row + 1) break;        // below the floor already: the ramp's job
            let cut = false;
            for (let y = g0; y <= Math.min(e.row, world.height - 3); y += 1) {
              const id0 = PW.get(world, x, y) & 63;
              if (PW.getOwner(world, x, y) || (id0 !== M.GRASS && id0 !== M.TOPSOIL && id0 !== M.SOIL && id0 !== M.GRAVEL && id0 !== M.SAND && id0 !== M.CLAY)) { cut = 'stop'; break; }
              PW.set(world, x, y, M.AIR, Q);
              PW.setLayer(world, 'deco', x, y, 0);
              cut = true;
            }
            if (cut === 'stop') break;        // rock or someone's cells: the mouth stands here
            if (cut) PW.refreshGroundTop(world, x);
          }
          let rampY = e.row + 1;
          let rx0 = e.mouth, rx1 = e.mouth;
          for (let k = 1; k <= Li(32); k += 1) {
            const x = Math.max(2, Math.min(world.width - 3, e.mouth + e.dir * k));
            PW.refreshGroundTop(world, x);
            const g = world.groundTop[x];
            if (g <= rampY) break;              // the flank has met the ramp: the way is down
            rampY = Math.min(g, rampY + 1);     // descend at most one row a column
            let wrote = false;
            for (let y = rampY; y < Math.min(g, rampY + Li(24)); y += 1) {
              const id0 = PW.get(world, x, y) & 63;
              if (id0 !== M.AIR || PW.getOwner(world, x, y) || PW.getLayer(world, 'back', x, y)) break;
              if (PW.getFlags(world, x, y) & (FLAG.TUNNEL | FLAG.CARVED)) break;
              PW.set(world, x, y, M.GRAVEL | ((PW.hash2(x, y) & 3) << 6), Q);
              wrote = true;
            }
            if (wrote) { PW.refreshGroundTop(world, x); rx0 = Math.min(rx0, x); rx1 = Math.max(rx1, x); }
          }
          if ((rx0 !== e.mouth || rx1 !== e.mouth) && world.stability && world.stability.disturb) {
            world.stability.disturb(Math.max(2, Math.min(rx0, rx1) - Li(2)), Math.max(2, e.row - Li(6)), Math.min(world.width - 3, Math.max(rx0, rx1) + Li(2)), Math.min(world.height - 3, e.row + Li(30)));
          }
        }
        return;
      }
      // (the way out kept clear: what falls into the adit - a tree felled over its mouth, rock off the
      // flank - is mucked out by its crews, so the men's way down never closes behind a heap; on
      // seed 11 a tree came down into the mouth and left the adit 20 rows high for a 25-row man)
      if (e.mouth !== undefined && T.time >= (e.muckAt || 0)) {
        e.muckAt = T.time + 2;
        const a = Math.min(s.x + e.dir * Li(12), e.mouth + e.dir * Li(8)), b = Math.max(s.x + e.dir * Li(12), e.mouth + e.dir * Li(8));
        for (let x = a; x <= b; x += 1) for (let y = e.row - ADIT_H + 1; y <= e.row; y += 1) {
          const id = PW.get(world, x, y) & 63;
          if (id === M.DEBRIS || id === M.RUBBLE || id === M.LOOSE_SOIL || id === M.LOOSE_STONE || id === M.ASH || id === M.SAND
            || ((PW.getFlags(world, x, y) & FLAG.WOOD) && PW.mat.phase[id] === PW.PHASE.SOLID)) PW.set(world, x, y, M.AIR, Q);
        }
      }
      if (!e.room) {
        const a = s.x + e.dir * Li(12), b = s.x + e.dir * (Li(12) + ROOM_W);
        if (!PW.tunnels.digBox(world, net, Math.min(a, b), e.row - ROOM_H + 1, Math.max(a, b), e.row, { kind: 'room', exact: true }).ok) { e.why = 'no room'; return; }
        levelFloor(Math.min(a, b), Math.max(a, b), e.row);
        e.room = { x0: Math.min(a, b), x1: Math.max(a, b), y0: e.row - ROOM_H + 1, y1: e.row, at: T.time };
        return;
      }
      const rec = world.buildings[city.main.owner - 1];
      if (!e.core) {
        // (the space has cleared: settled a while, nothing loose or fallen left standing in it)
        if (T.time - e.room.at < SETTLE) return;
        const r = e.room;
        for (let y = r.y0 + 2; y < r.y1; y += 2) for (let x = r.x0 + 2; x < r.x1 - 2; x += 2) {
          const id = PW.get(world, x, y) & 63;
          // (a road-joined adit's own gravel step-ramp may run through the room: that is its floor)
          if (!PW.mat.open[id] && !(e.joined && id === M.GRAVEL)) { e.room.at = T.time; return; }
        }
        // (the spawn core carries its adit's daylight mouth, so the deploy's way-out aims there -
        // not at the front: an outpost on a flank that rises to its front drives its adit DOWNHILL
        // the other way, and a man comes up at the core and walks out that mouth to daylight, then
        // round to the battle over open ground - mil-exits seed 3/11, 'no path down from the mountain')
        e.core = { x: Math.round((r.x0 + r.x1) / 2), y: r.y1, build: 0, ready: false, dead: false, spawn: true, mouth: e.mouth, mouthRow: e.row, outDir: e.dir };
      }
      if (rec && rec.body && !(rec.spawnCores || []).includes(e.core)) rec.spawnCores = [e.core];   // (a re-seat's fresh record)
      if (!e.core.ready) {
        e.core.build = Math.min(1, e.core.build + CORE_BUILD);
        drawSpawnCore(e.core, city);
        if (e.core.build >= 1) { e.core.ready = true; note(city, 'a spawn core stands in its tunnel - its men can go out by the adit'); }
      }
    }
    // The floor under a way out, made good: open cells under its floor row filled with stone (down to
    // what bears, a few rows at most - a cave's pit under it is bridged, not filled).
    function levelFloor(a, b, row) {
      for (let x = a; x <= b; x += 1) {
        for (let y = row + 1; y <= row + Li(4); y += 1) {
          const id = PW.get(world, x, y) & 63;
          if (!PW.mat.open[id] && id !== M.WATER) break;
          PW.set(world, x, y, M.STONE | ((PW.hash2(x, y) & 3) << 6), Q);
        }
      }
    }
    // The adit's mouth: a cast frame on the flank, two posts and a lintel, on the back layer.
    function portal(e, net) {
      const steel = PW.abgr ? PW.abgr(92, 96, 100, 255) : 0, dark = PW.abgr ? PW.abgr(54, 56, 60, 255) : 0;
      for (let dx = 0; dx <= Li(3); dx += 1) for (let y = e.row - ADIT_H - Li(2); y <= e.row; y += 1) {
        const x = e.mouth - e.dir * (Li(2) + dx);
        if (dx >= Li(2) && y > e.row - ADIT_H) continue;
        PW.setLayer(world, 'back', x, y, dx === 1 ? dark : steel);
        PW.setFlag(world, x, y, FLAG.FIXTURE);
      }
    }
    // The spawn core, built up from its floor: a steel cradle, the core's glow in its middle, a
    // hazard band at its foot - back layer only (nothing in a man's way).
    function drawSpawnCore(k, city) {
      const c = (r, g, b) => (PW.abgr ? PW.abgr(r, g, b, 255) : 0);
      const H = Li(26), upTo = Math.round(H * k.build);
      for (let h = 0; h < upTo; h += 1) {
        const y = k.y - h;
        for (let dx = -Li(8); dx <= Li(8); dx += 1) {
          const x = k.x + dx, edge = Math.abs(dx) >= Li(7), band = h < Li(2);
          const glow = Math.abs(dx) <= Li(3) && h >= Li(6) && h <= Li(18);
          const col = band ? ((((x >> 1) + h) & 1) ? c(222, 186, 52) : c(30, 30, 32))
            : edge ? c(110, 114, 120) : glow ? (city.faction === 'right' ? c(240, 96, 80) : c(96, 214, 236)) : c(64, 68, 74);
          PW.setLayer(world, 'back', x, y, col);
          PW.setFlag(world, x, y, FLAG.FIXTURE);
        }
      }
    }
    // The drive joining the base's tunnels to its side's main base: from the shaft's foot towards the
    // nearest capital's shaft, a step at a time (the prospectors' drift, stairs where the levels part).
    function stepLink(city, s, net, T) {
      if (s.link && s.link.end) return;
      if (!s.link) {
        const caps = cities.filter((c) => c !== city && c.faction === city.faction && c.kind === 'capital' && !c.fallen && c.shaft && c.shaft.sunk);
        if (!caps.length) return;
        const cap = caps.sort((p, q) => Math.abs(p.x - city.x) - Math.abs(q.x - city.x))[0], cs = cap.shaft;
        const dir = Math.sign(cs.x - s.x) || 1;
        // (its level: deep under the lowest ground between - the drive keeps well under the land all
        // the way, under the valleys too - and no higher than the capital's shaft reaches)
        let row = Math.max(cs.top + Li(80), Math.min(cs.bottom, s.bottom));
        // (the land's own surface - a shaft or pit open to the sky is not the ground's level)
        const land = world.surface0 || world.groundTop;
        for (let x = Math.min(s.x, cs.x); x <= Math.max(s.x, cs.x); x += Li(16)) row = Math.max(row, land[x] + Li(200));
        row = Math.min(world.height - Li(260), row);   // (room left under it to go below what stands in its way)
        const x = s.x + dir * Li(11);
        s.link = { to: cap.id, node: { x: cs.x - dir * Li(11), y: row - Li(8) }, shaftX: cs.x, capBottom: cs.bottom, row, x, y: row, dir, steps: 0, caves: 0, path: [x, row], from: { x, y: row }, end: null, opened: null, through: true };
      }
      const L = s.link;
      // (the base's shaft first goes on down to the drive's level)
      if (s.y < L.row) {
        const y1 = Math.min(L.row, s.y + SHAFT_STEP);
        if (!PW.tunnels.digBox(world, net, s.x - Li(11), s.y, s.x + Li(11), y1, { kind: 'shaft', keepOre: true }).ok) { L.end = 'stopped'; return; }
        if (ST.ladder) ST.ladder(world, s.x - Li(2), s.y, y1 - 1);
        s.y = y1;
        return;
      }
      if (Math.abs(L.x - L.node.x) <= Li(12)) {
        // (through into the capital's shaft - a raise up to its foot where the drive runs under it)
        PW.tunnels.digBox(world, net, Math.min(L.x, L.shaftX + L.dir * Li(11)), L.y - ADIT_H + 1, Math.max(L.x, L.shaftX + L.dir * Li(11)), L.y, { kind: 'drift', exact: true, through: true });
        if (L.y > L.capBottom) {
          PW.tunnels.digBox(world, net, L.shaftX - Li(11), L.capBottom - Li(2), L.shaftX + Li(11), L.y, { kind: 'shaft', exact: true, through: true });
          if (ST.ladder) ST.ladder(world, L.shaftX - Li(2), L.capBottom - Li(2), L.y - 1);
        }
        L.end = 'joined';
        note(city, 'its tunnels reach the capital\'s');
        return;
      }
      // (something in its way - another's lined tunnel, a road tunnel: it goes down under it, a
      // flight of stairs at a time, and on at the new level; a few tries, then it stops there)
      if (L.under > 0) {
        // (down where there is depth for it, else up over it - never within the cover of the land)
        if (!L.way) L.way = L.y + Li(70) < world.height - Li(150) ? 2 : -2;
        const nx = L.vert ? L.x : L.x + L.dir * Li(3), ny = L.y + L.way;
        // (the vertical way round an underground lake is a shaft a man's width, on the near side)
        const bx0 = L.vert ? (L.dir > 0 ? L.x - Li(12) : L.x) : Math.min(L.x, nx), bx1 = L.vert ? (L.dir > 0 ? L.x : L.x + Li(12)) : Math.max(L.x, nx);
        const tooHigh = ny - ADIT_H < (world.surface0 || world.groundTop)[Math.max(0, Math.min(world.width - 1, nx))] + Li(160);
        const wet = PW.mining.crossesAquifer && PW.mining.crossesAquifer(world, bx0, ny - ADIT_H - Li(4), bx1, ny + Li(4));
        if (ny > world.height - Li(150) || tooHigh || wet || !PW.tunnels.digBox(world, net, bx0, ny - ADIT_H + 1, bx1, ny, { kind: L.vert ? 'shaft' : 'incline', keepOre: true, exact: true, through: true }).ok) {
          if (!L.flipped) { L.flipped = true; L.way = -L.way; return; }
          L.end = 'stopped'; L.why = `no way past at ${L.x},${L.y}`; return;
        }
        for (let d = 0; d <= Li(3); d += 1) PW.setFlag(world, L.x + L.dir * d, ny, FLAG.LADDER);
        L.x = nx; L.y = ny; L.node.y = ny - Li(8); L.path.push(L.x, L.y);
        L.under -= 1;
        if (!L.under) L.vert = false;
        return;
      }
      L.steps = 0;   // (a long drive: the prospectors' step limit is not its)
      const r = PW.mining.driveStep(world, net, L);
      if (r === 'stop') {
        // (what stood in its way, for the suites)
        const ax = L.x + L.dir * Li(12), seen = new Set();
        for (let y = L.y - ADIT_H - Li(4); y <= L.y + Li(4); y += 2) for (let x = Math.min(L.x, ax); x <= Math.max(L.x, ax); x += 2) {
          const id = PW.get(world, x, y) & 63;
          if (id === M.REINFORCED) { const o = PW.getOwner(world, x, y); seen.add(`lining of ${o}`); }
        }
        if (PW.mining.crossesRoad && PW.mining.crossesRoad(world, Math.min(L.x, ax), L.y - ADIT_H - Li(4), Math.max(L.x, ax), L.y + Li(4))) seen.add('a road tunnel');
        if (L.y - ADIT_H < (world.surface0 || world.groundTop)[Math.max(0, Math.min(world.width - 1, ax))] + Li(140)) seen.add('the land too near over it');
        L.blockedBy = [...seen].slice(0, 4).join(', ') || 'unknown';
        L.unders = (L.unders || 0) + 1;
        L.way = 0; L.flipped = false;
        // (N136: an underground lake ahead is gone round, under it or over it, by as much as it
        // takes - its whole height and the keep, not the usual 60 rows - choosing the side the
        // land and the world's floor leave room on)
        const aq = ((world.layout && world.layout.aquifers) || []).find((a) => ax >= a.x0 - Li(20) && L.x <= a.x1 + Li(20) || ax <= a.x1 + Li(20) && L.x >= a.x0 - Li(20));
        if (aq && L.y >= aq.roof - Li(40) && L.y - ADIT_H <= aq.bottom + Li(40)) {
          const downRows = aq.bottom + Li(16) + ADIT_H - L.y, upRows = L.y - (aq.roof - Li(16));
          const roomUp = aq.roof - Li(16) - ADIT_H > (world.surface0 || world.groundTop)[Math.max(0, Math.min(world.width - 1, aq.x))] + Li(160);
          const roomDown = aq.bottom + Li(16) + ADIT_H < world.height - Li(150);
          if (roomDown || roomUp) {
            L.way = roomDown && (downRows <= upRows || !roomUp) ? 2 : -2;
            L.under = Math.ceil((L.way > 0 ? downRows : upRows) / 2) + 4;
            L.vert = true;   // (straight down or up beside it: stepping on along would run into it)
            seen.add('an underground lake');
            L.blockedBy = [...seen].slice(0, 4).join(', ');
          }
        }
        if (L.unders > 6) { L.end = 'stopped'; L.why = `stopped ${L.unders - 1} times, last at ${L.x},${L.y}`; } else if (!L.under) L.under = Math.ceil(Li(60) / 2);   // (60 rows down or up, 90 along)
      } else if (r === 'done') L.opened = null;   // (a mine opened on its way: it drives on)
    }
    // A branch leaves the shaft at the row nearest its ore's depth, through the shaft's side wall.
    function branch(s, node, born) {
      const dir = Math.sign(node.x - s.x) || 1;
      const y = Math.max(s.top + Li(80), Math.min(s.bottom, Math.round(node.y + Li(8))));
      const x = s.x + dir * Li(11);
      const b = { node, x, y, dir, steps: 0, caves: 0, path: [x, y], from: { x, y }, born, end: null, opened: null };
      s.branches.push(b);
      return b;
    }
    // NATURE TAKES THE RUINS BACK (the user's 12-18, turn 267: a territory whose every core is gone can no
    // longer regrow - its ruins are overgrown, and anyone may build over them, N6). OVERGROW_AFTER s after it
    // fell, a plant every OVERGROW_EVERY s takes root on its ruins - a column of its span whose top is a
    // ruin's matter (PW.RUBBLE_OF) or the town's own made ground (made ground, slab, courses, its street's
    // bed and asphalt, a plate's foundation), open over it - growing out of the heap as regrowth does (unveil), bushes
    // mostly, a birch now and then; OVERGROW_MAX in all. Spots by hash: deterministic.
    const OVERGROW_AFTER = 60, OVERGROW_EVERY = 6, OVERGROW_MAX = 24;
    const ROOT_WAIT = 60;
    const TOWN_GROUND = new Set([M.FILL, M.SLAB, M.COURSE, M.ROADBED, M.ASPHALT, M.FOUNDATION].filter((v) => v !== undefined));
    function overgrow(city) {
      if (!PW.flora || !PW.flora.plant || !PW.RUBBLE_OF || !city.edge) return;
      const t = world.tick || 0;
      if (city.fallenTick === undefined) city.fallenTick = t;
      const n = city.overgrown || 0;
      if (n >= OVERGROW_MAX || t - city.fallenTick < OVERGROW_AFTER * 60 || t - (city.overgrewAt ?? -Infinity) < OVERGROW_EVERY * 60) return;
      city.overgrewAt = t;
      const x0 = Math.round(city.edge.left), span = Math.max(1, Math.round(city.edge.right - city.edge.left));
      for (let k = 0; k < 8; k += 1) {
        const x = x0 + PW.hash2(city.id * 131 + n, k + 7) % span;
        if (x < 4 || x > world.width - 5) continue;
        const y = world.groundTop[x];
        const top = PW.get(world, x, y) & 63;
        if (!PW.RUBBLE_OF[top] && !TOWN_GROUND.has(top)) continue;
        let open = true;
        for (let dy = 1; dy <= Li(20) && open; dy += 1) if (!PW.mat.open[PW.get(world, x, y - dy) & 63]) open = false;
        if (!open) continue;
        // (the pioneers' sizes, as the wild's first growth on bare ground: a bush 12-22, a birch 90-140)
        const h = PW.hash2(x, city.id), birch = (PW.hash2(x, n) & 7) === 0;
        PW.flora.plant(world, birch ? 'birch' : 'bush', x, { row: y, unveil: true, grow: birch ? 180 : 60, seed: h || 1, size: birch ? 90 + (h % 51) : 12 + (h % 11) });
        city.overgrown = n + 1;
        return;
      }
    }
    // THE CONQUEROR TAKES THE LAND (the user's 12-19: 'a faction's growth takes over enemy-held land when its
    // territory falls or is overrun, rather than leaving it neutral or empty'). TAKEOVER_AFTER s after a city
    // falls - its ruins overgrowing, claiming nothing - the side that took it seeds a capital of its own over
    // them (drop's overRuins: the victor builds on the war's ground, as the win's raised capital does): a
    // side's fallen city goes to the other side; a neutral town to the nearer side that still holds a capital.
    // Tried at its main and a little either side, again every TAKEOVER_RETRY s, TAKEOVER_TRIES times.
    // A side's starting capital is not taken: its fall ends the match. PW.TAKEOVER = false: left to nature.
    const TAKEOVER_AFTER = 90, TAKEOVER_RETRY = 20, TAKEOVER_TRIES = 6;
    const takerOf = (city) => {
      if (city.faction === 'left') return 'right';
      if (city.faction === 'right') return 'left';
      const near = (sd) => Math.min(Infinity, ...cities.filter((c) => c.kind === 'capital' && c.faction === sd && !c.fallen).map((c) => Math.abs(c.x - city.x)));
      return near('left') <= near('right') ? 'left' : 'right';
    };
    // (the side a fallen city's ground is held for, at x - while its takeover is still to come)
    function reservedFor(x) {
      if (PW.TAKEOVER === false) return null;
      for (const c of cities) {
        if (!c.fallen || c.start || !c.edge || (c.takenOver && (c.takenOver.by || c.takenOver.gaveUp))) continue;
        // (the NEW town's likely span - its seed and a lot either side - against the ruins and their claim: a loser's farm
        // seeded just past the ruins' edge spread its lot back over them, and claimed every spot the taker tried, s3)
        if (x + Li(160) >= c.edge.left - Li(60) && x - Li(160) <= c.edge.right + Li(60)) return takerOf(c);
      }
      return null;
    }
    function takeover(city) {
      if (PW.TAKEOVER === false || city.start || (city.takenOver && (city.takenOver.by || city.takenOver.gaveUp))) return;
      const t = world.tick || 0;
      if (city.fallenTick === undefined) city.fallenTick = t;
      const st = city.takenOver || (city.takenOver = { tries: 0, at: city.fallenTick + (PW.TAKEOVER_AFTER ?? TAKEOVER_AFTER) * 60 });
      if (t < st.at) return;
      st.at = t + TAKEOVER_RETRY * 60;
      const holds = (side) => cities.filter((c) => c.kind === 'capital' && c.faction === side && !c.fallen);
      const side = takerOf(city);
      const home = holds(side)[0];
      if (!home) { st.gaveUp = 'no capital of the taker stands'; return; }
      // (a seed queued for the dust to still lands later by itself: found by where it was dropped)
      if (st.pending) {
        const got = cities.find((c) => c.kind === 'capital' && c.faction === st.pending.side && !c.fallen && Math.abs(c.x - st.pending.x) < Li(200));
        if (got) { st.by = got.id; st.side = got.faction; note(city, `taken over by ${got.faction.toUpperCase()}: its capital ${got.id} rises over the ruins`); return; }
        if (t - st.pending.at < TAKEOVER_TRIES * TAKEOVER_RETRY * 60) return;
        st.pending = null;
      }
      const x0 = Math.round((city.main && city.main.x) || city.x);
      for (const d of [0, -Li(60), Li(60), -Li(120), Li(120)]) {
        const r = drop(x0 + d, 'capital', home.style, side, { overRuins: true, takeover: true });
        if (r && r.ok && r.city) { st.by = r.city.id; st.side = side; note(city, `taken over by ${side.toUpperCase()}: its capital ${r.city.id} rises over the ruins`); return; }
        if (r && r.ok && r.queued) { st.pending = { x: x0 + d, side, at: t }; st.why = r.note; return; }
        st.why = r && r.note;
      }
      if ((st.tries += 1) >= TAKEOVER_TRIES) st.gaveUp = st.why || 'no ground took the seed';
    }
    // THE RESPAWN DELAY (the user's 12-19, Checklist turn 300 (4); the numbers WGM's, PS's yes): a building
    // whose cores are laid open - shot open, wrecked or ruined - or one of whose cores is destroyed, has
    // none go home to its vault, nor its bed re-founded, for RESPAWN_RING s (RESPAWN_MAIN s for a city's
    // main or a main bunker core): they stay out to be shot. pw-cores holds them on b.coresBackAt, the
    // world tick before which none goes back (PS's hook). PW.RESPAWN_DELAY = false: no hold.
    const RESPAWN_RING = 60, RESPAWN_MAIN = 120;
    function respawnHold() {
      if (PW.RESPAWN_DELAY === false || PW.RESPAWN_DELAY === 0) return;
      const t = world.tick || 0;
      let mains = null;
      for (const b of world.buildings || []) {
        if (!b || !b.cores || !b.cores.length) continue;
        const dead = b.cores.filter((q) => q.dead && !q.standing).length;
        const key = `${b.coresOpen || 0}|${dead}`;
        if (b.respawnKey === undefined) { b.respawnKey = key; continue; }   // (as it stood when first seen: no hold)
        if (key === b.respawnKey) continue;
        const opened = b.coresOpen && !String(b.respawnKey).startsWith(`${b.coresOpen}|`);
        const died = dead > Number(String(b.respawnKey).split('|')[1] || 0);
        b.respawnKey = key;
        if (!opened && !died) continue;
        if (!mains) { mains = new Set(); for (const c of cities) if (c.main && c.main.owner) mains.add(c.main.owner); }
        const main = mains.has(b.id) || b.cores.some((q) => q.orb && q.kind === 'main');
        b.coresBackAt = Math.max(b.coresBackAt || 0, t + (main ? RESPAWN_MAIN : RESPAWN_RING) * 60);
      }
    }
    function step(dt) {
      // Idle engine, idle cost: with no city grown (the live world before any seed lands)
      // nothing is scanned - the storm check alone walked the falling-pieces list every
      // tick and that garbage showed in pw-collapse's at-the-line budget.
      if ((world.tick || 0) % 15 === 4) respawnHold();   // the user's 12-19 (4) - every building's, a seed city or none
      if (!cities.length && !flashes.length) return;
      economy(dt);   // N4: census, consumption, workers
      stepTick += 1;
      if (stepTick % 30 === 0) for (const city of cities) stepBridges(city);   // N56
      if (stepTick % 30 === 15) stepBridgeWorks();   // N136: built and mended by their mini cores
      if (PW.GROWTH && stepTick % 120 === 60) bridgeFaceLadders();
      if (PW.GROWTH && stepTick % 120 === 90) feetFaceLadders();
      if (stepTick % 30 === 7 && waitingSeeds.length) stepSeeds();   // Q18: seeds waiting for the dust
      if (stepTick % 60 === 17 && !PW.NO_FARM_WATER) stepWells();   // N136
      const storm = stormy();
      const heavyMax = storm ? 0 : (world.particles && world.particles.count > 60 ? 1 : 3);   // (matter only: the old 1500 of both - 82% of a storm against 98%)
      let heavy = 0;
      for (const city of cities) {
        if (city.fallen) { overgrow(city); if (stepTick % 30 === 23) takeover(city); continue; }   // (N6: nothing grows from a fallen city - nature takes it back; the 12-19 takeover)
        if (city.kind === 'farm') {
          for (const field of city.fields) {
            if (field.growth >= 1) continue;
            field.growth = Math.min(1, field.growth + dt * RIPEN);
            const stage = field.growth >= 0.85 ? 2 : field.growth >= 0.4 ? 1 : 0;
            if (stage !== field.stage) { field.stage = stage; ST.drawCrop(world, field); }
          }
        }
        const gdt = dt * paceOf(city);   // (the neutrals' slower clock: everything built below)
        if (city.kind === 'capital') {
          city.appendClock.left += gdt; city.appendClock.right += gdt;
          city.infillClock += gdt;
          // N4: the WORKERS set the pace the towers come of age - the whole workforce when
          // fed and watered, the skeleton crew when the stores run dry.
          const purse = purseOf(city);
          const feed = purse && purse.pop ? Math.max(0.25, Math.min(1, (purse.workers || 0) / purse.pop))
            : supplied(city) ? 1 : 0.25;
          for (const side of ['left', 'right']) for (const l of city.rings[side]) l.age += gdt * feed;
        }
        if (!PW.NO_CORE_SHAFT && (stepTick + city.id) % 20 === 0) coreShaft(city);   // N129
        if ((stepTick + city.id) % 60 === 0) clearLogs(city);   // N120
        laneKeep(city);   // N141: the lane keeps itself (self-gated on PW.NO_LANE_BANK)
        if (PW.GROWTH && (stepTick + city.id) % 120 === 0) faceLadders(city);
        city.jointClock += gdt;
        if (city.jointClock >= JOINT_EVERY && calmCity(city)) {   // N58: close neighbours join through a merge point
          city.jointClock = 0;
          if (heavy < heavyMax && tryJoint(city)) heavy += 1;
        }
        city.clock += gdt;
        while (city.clock >= GROW_EVERY && heavy < heavyMax) {
          city.clock -= GROW_EVERY;
          if (act(city)) heavy += 1;
        }
        if (city.clock > GROW_EVERY * 4) city.clock = GROW_EVERY * 4;
        if (city.kind === 'capital' && heavy < heavyMax && ageLots(city)) heavy += 1;
        if (city.kind === 'capital' && heavy < heavyMax && calmCity(city) && mendWingRunways(city)) heavy += 1;
        if (city.kind === 'capital' && heavy < heavyMax && calmCity(city) && weldWings(city)) heavy += 1;
      }
      for (let i = flashes.length - 1; i >= 0; i -= 1) { flashes[i].age += 1 / 60; if (flashes[i].age > 0.9) flashes.splice(i, 1); }
    }

    // ---- Overlay -----------------------------------------------------------------------------
    const BLOCK_NOTES = { water: `water · level ${UNLOCK} bridges it`, 'water-wide': 'water · too wide',
      mountain: `mountain · level ${UNLOCK} climbs it`, 'farm-mountain': 'mountain · farms never cross',
      merged: 'merged', edge: 'map edge', upkeep: 'upkeep holds the spread' };
    const BLOCK_TONES = { water: '#6fb7e8', 'water-wide': '#6fb7e8', mountain: '#b9b2a4', 'farm-mountain': '#b9b2a4',
      merged: '#e8c86f', edge: '#888', upkeep: '#9fc28a' };
    function draw(renderer, time) {
      const { ctx, camera } = renderer, z = camera.zoom;
      const sx = (x) => Math.round((x - camera.x) * z), sy = (y) => Math.round((y - camera.y) * z);
      ctx.save();
      ctx.font = `${Math.max(11, Math.min(18, Math.round(10 * Math.max(1, z * 2))))}px Consolas, monospace`;
      ctx.textAlign = 'center';
      for (const f of flashes) {
        ctx.strokeStyle = `rgba(255,255,230,${(0.9 - f.age) * 0.8})`;
        ctx.lineWidth = 2;
        ctx.strokeRect(sx(f.box.x0) - 2, sy(f.box.y0) - 2, (f.box.x1 - f.box.x0) * z + 4, (f.box.y1 - f.box.y0) * z + 4);
      }
      for (const city of cities) {
        if (!city.main || !city.main.placed) continue;
        const topY = sy(city.main.placed.y0) - 10;
        ctx.fillStyle = '#e8f0d8';
        ctx.fillText(`${city.kind.toUpperCase()} ${city.id} · LV ${city.level}`, sx(city.x), topY);
        if (city.notes.length) { ctx.fillStyle = 'rgba(232,240,216,0.55)'; ctx.fillText(city.notes[city.notes.length - 1], sx(city.x), topY + 14); }
        for (const side of ['left', 'right']) {
          const why = city.blocked[side];
          if (!why || why === null) continue;
          const bx = city.kind === 'farm' ? city.fieldEdge[side] : city.edge[side];
          const dir = side === 'left' ? -1 : 1;
          const gx = sx(bx + dir * Li(8)), gy = sy(world.groundTop[Math.max(0, Math.min(world.width - 1, bx))]);
          const pulse = 0.55 + 0.35 * Math.sin(time * 3 + city.id);
          ctx.strokeStyle = BLOCK_TONES[why] || '#aaa';
          ctx.globalAlpha = pulse;
          ctx.setLineDash([4, 4]);
          ctx.beginPath(); ctx.moveTo(gx, gy - 34); ctx.lineTo(gx, gy + 4); ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
          ctx.fillStyle = BLOCK_TONES[why] || '#aaa';
          ctx.fillText(BLOCK_NOTES[why] || why, gx, gy - 40);
        }
      }
      ctx.restore();
    }

    function describe() {
      if (!cities.length) return 'drop a seed: CAPITAL, FARM or MILITARY, then click the land';
      return cities.map((c) => {
        const lots = c.rings.left.length + c.rings.right.length;
        const blocked = ['left', 'right'].filter((s) => c.blocked[s]).map((s) => `${s[0].toUpperCase()}:${c.blocked[s]}`).join(' ');
        return `#${c.id} ${c.kind} ${c.style} lv${c.level} lots ${lots}${c.fields.length ? ` fields ${c.fields.length}` : ''}${blocked ? ` [${blocked}]` : ''}`;
      }).join(' | ');
    }

    const api = { cities, barriers, drop, adoptSettlements, step, draw, describe, dbg, regrades: () => regradeCount, requestBridge, bridgesBuilt, faceSweep,   // (faceSweep: the pw-town-crew look, 12-23)
      warzone,             // (the user's 12-13 WARZONES: is this span scarred land - see warzone)
      pitAt,               // (W2: does a capital's site here lie in a blasted pit - see pitAt)
      isMain: (id) => cities.some((c) => c.main && c.main.owner === id),   // (a city's own main building)
      // (a building of a FALLEN city - the ruins a winner's capital is raised over)
      ofFallen: (id) => cities.some((c) => c.fallen && ((c.main && c.main.owner === id) || [...c.rings.left, ...c.rings.right].some((l) => l && l.owner === id))),
      _adapt: adaptNeighbours,     // (test hook: the N57 neighbour re-seat, called by the harness)
      _levelUp: levelUp, mountainRange,   // (N104: a level-up by hand for the suites; the massif a barrier is part of)
      upgrade, topLevel,   // N116: a level bought by the city's side
      GROW_SECS,           // N122: how long a match's seed building takes to grow, by kind
      canDrop,             // N120/N112: would a seed take here - and the building that would stand
      underNeutralGun,     // is x within a standing neutral autocannon's sight
      waitingSeeds: () => waitingSeeds,   // Q18: seeds dropped while debris moved, waiting to take root
      get manual() { return manual; }, set manual(v) { manual = !!v; },
      get factionFacing() { return factionFacing; }, set factionFacing(v) { factionFacing = !!v; } };
    world.capitalGrowth = api;     // N2: vision reads the engine's cities off the world
    return api;
  }

  PW.createCapitalGrowth = createCapitalGrowth;
})();
