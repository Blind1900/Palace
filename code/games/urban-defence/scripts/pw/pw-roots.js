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
  const CHECK = 60;             // ticks between looks at what of a core's roots still joins it
  const DIE = sci(6);           // cells of a cut-off part dying back a tick (as many metres a second)
  const ENEMY_NEAR = sc(200);   // a cut grows again only while no enemy unit is this near it
  const HM_PER = [1, 2, 3, 3].map((h) => h * K * K);   // HM an ore cell is worth, by its variant (pw-mining's; k^2 the ore at k)
  const LIFE_EVERY = 8;         // ticks a generation of the casing's Life
  const ANCHOR = sc(80);        // cells: root cells this near the core's place join it (the core moves as its city grows)
  const RELINK = 1800;          // ticks a core moved away from its roots may take to grow back to them before they are cut off
  const DIRS = [[0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1]];

  function createRoots(world) {
    const { mat, width: W, height: H } = world;
    const { hardness, terrain } = PW.mat;
    const CLEAR_RT = (PW.roadTunnels && PW.roadTunnels.CLEAR) || sci(96);
    const systems = [];              // one a capital: its core, its cells, its tips
    const grips = new Map();         // ore body -> tips gripping it
    const stats = { systems: 0, cells: 0, tips: 0, gripping: 0, harvested: 0, hm: 0, died: 0, cuts: 0, regrown: 0, waiting: 0, relinks: 0, steps: 0 };
    let gen = 0;
    // (ground a root may grow into: the land's own - nobody's, not a tunnel, a bore, a road or a
    // pipe, not bedrock, ore or another root - under COVER rows of it)
    const growable = (x, y) => {
      if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) return false;
      const id = mat[y * W + x] & ID_MASK;
      if (!terrain[id] || id === M.BEDROCK || id === M.ORE || id === M.ROOT || id === M.PIPE || id === M.LINING || id === M.ROADBED || id === M.ASPHALT || id === M.WATER) return false;
      if (PW.getOwner(world, x, y) !== 0) return false;
      const f = PW.getFlags(world, x, y);
      if (f & (PW.FLAG.TUNNEL | (PW.FLAG.HOLLOW || 0))) return false;
      // (nor into a road tunnel's clearance - a root there would wall the army's way: WGM's)
      for (const rt of world.roadTunnels || []) {
        if (x < rt.a || x > rt.b || !rt.floorAt) continue;
        const fl = rt.floorAt(x);
        if (y >= fl - CLEAR_RT && y <= fl + NEAR) return false;
      }
      return y >= world.groundTop[x] + COVER;
    };
    const costOf = (x, y) => (hardness[mat[y * W + x] & ID_MASK] >= HARD ? HARD_COST : 1);
    // (where a tip may step: ground it may take, or its own root - a root is laid three across about
    // its tip, so the cells round the tip are root already. What a step costs is the ground it lays
    // anew: see lay)
    const stepOK = (sys, x, y) => growable(x, y) || sys.cells.has(y * W + x);
    // (lay the root's cells: three across, about the centre cell - HALF either side - only into ground it
    // may take. Its cost: the hardest ground it took - a cell's growth if it took none)
    function lay(sys, cx, cy) {
      let cost = 1;
      for (let dy = -HALF; dy <= HALF; dy += 1) for (let dx = -HALF; dx <= HALF; dx += 1) {
        const x = cx + dx, y = cy + dy;
        if (!growable(x, y)) continue;
        cost = Math.max(cost, costOf(x, y));
        PW.set(world, x, y, M.ROOT | (PW.hash2(x, y) & 3) << 6, { quiet: true });
        sys.cells.add(y * W + x);
      }
      return cost;
    }
    // (the ore bodies of the map, as the generator laid them: what is left of each)
    const nodes = () => (world.layout && world.layout.nodes) || [];
    const leftOf = (n) => (n.rootLeft === undefined ? (n.amount || 0) : n.rootLeft);
    // (the best body for a tip at (x, y) to go for: the most ore for the way to it, within SENSE,
    // not gripped by GRIP_MAX tips already)
    function targetFor(x, y) {
      let best = null, score = 0;
      for (const n of nodes()) {
        if (leftOf(n) <= 0 || (grips.get(n) || 0) >= GRIP_MAX) continue;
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
      const tip = { x, y, target, grip: null, timer: 0, best: target ? Math.hypot(target.x - x, target.y - y) : Infinity, since: 0, steps: 0, done: false, visited: new Set(), neck: 0, link: false, own: new Set() };
      sys.tips.push(tip);
      return tip;
    }
    // (where a city's roots start: the first cell of the land's own under its main core - under the
    // vault and the building's footings; found again each look, as the core moves when the city
    // re-seats its main on an age-up - WGM's seatChain)
    function originOf(city) {
      const rec = city.main && world.buildings ? world.buildings[city.main.owner - 1] : null;
      if (!rec || rec.underConstruction || !rec.cores || !rec.cores.length) return null;
      const core = rec.cores.find((k) => k.vault) || rec.cores[0];
      const ox = Math.round(core.vault ? (core.vault.x0 + core.vault.x1) / 2 : core.x);
      let oy = Math.round(core.vault ? core.vault.bottom + 1 : core.y + DROP);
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
        const sys = { city, side: city.faction || 'neutral', ox, oy, cells: new Set(), tips: [], budget: 0, dying: [], life: new Map(), lastCheck: world.tick || 0, linkSince: -1 };
        systems.push(sys);
        lay(sys, ox, oy);
        const tip = newTip(sys, ox, oy, null);
        tip.neck = NECK;
      }
    }
    // One step of a growing tip: down its neck first, then to its body's ore - the way that comes
    // nearest, the way it was going on a tie; held up (STUCK steps no nearer), it feels its way round
    // what is in its way, never back over its own path; GIVE_UP steps without nearing, it stops.
    // Returns the step's cost, or 0 if it could not move.
    function grow(sys, tip) {
      if (tip.neck > 0) {
        const y = tip.y + 1;
        if (!stepOK(sys, tip.x, y)) { tip.neck = 0; return 0; }
        const c = lay(sys, tip.x, y); tip.y = y; tip.neck -= 1;
        if (tip.neck === 0) { tip.target = targetFor(tip.x, tip.y); if (!tip.target) tip.done = true; else tip.best = Math.hypot(tip.target.x - tip.x, tip.target.y - tip.y); }
        return c;
      }
      // (a link: back to its roots from the core's new place - joined once it lies beside them)
      if (tip.link) {
        for (let dy = -NEAR; dy <= NEAR; dy += 1) for (let dx = -NEAR; dx <= NEAR; dx += 1) {
          const i = (tip.y + dy) * W + tip.x + dx;
          if (sys.cells.has(i) && Math.hypot(i % W - tip.target.x, ((i / W) | 0) - tip.target.y) > 0 && !tip.own.has(i)) { tip.done = true; return 0; }
        }
      }
      const n = tip.target;
      if (!tip.link && (!n || leftOf(n) <= 0)) { tip.target = targetFor(tip.x, tip.y); if (!tip.target) { tip.done = true; return 0; } tip.best = Math.hypot(tip.target.x - tip.x, tip.target.y - tip.y); tip.since = 0; return 0; }
      // (near enough its ore: it grips the body, if the body has room for another tip)
      if (!tip.link && oreNear(n, tip.x, tip.y, REACH)) {
        if ((grips.get(n) || 0) < GRIP_MAX) { tip.grip = n; grips.set(n, (grips.get(n) || 0) + 1); tip.timer = 0; return 0; }
        tip.target = null; return 0;
      }
      const tx = n.x, ty = n.y, wander = tip.since >= STUCK;
      let bx = 0, by = 0, bd = Infinity;
      for (const [dx, dy] of DIRS) {
        const x = tip.x + dx, y = tip.y + dy;
        if (!stepOK(sys, x, y) || tip.visited.has(y * W + x)) continue;
        const d = Math.hypot(tx - x, ty - y) + (wander ? (PW.hash3(x, y, tip.steps) & 15) : 0);
        if (d < bd) { bd = d; bx = x; by = y; }
      }
      if (bd === Infinity) { tip.done = true; return 0; }
      const c = lay(sys, bx, by);
      if (tip.link) for (let dy = -HALF; dy <= HALF; dy += 1) for (let dx = -HALF; dx <= HALF; dx += 1) tip.own.add((by + dy) * W + bx + dx);
      tip.visited.add(by * W + bx);
      tip.x = bx; tip.y = by; tip.steps += 1; stats.steps += 1;
      const d = Math.hypot(tx - bx, ty - by);
      if (d < tip.best - 0.5) { tip.best = d; tip.since = 0; } else tip.since += 1;
      if (tip.since > GIVE_UP) tip.done = true;
      return c;
    }
    // A gripping tip harvests: every DRILL_TIME the ore cell of its body nearest it is taken - the root
    // grows into it, closing over the hole, and its HM goes home to the core.
    function harvest(sys, tip, dt) {
      const n = tip.grip;
      tip.timer += dt;
      while (tip.timer >= DRILL_TIME) {
        tip.timer -= DRILL_TIME;
        const at = oreNear(n, tip.x, tip.y, REACH + 1);
        if (!at) { release(tip); if (leftOf(n) > 0) tip.since = 0; else tip.target = null; return; }
        const [x, y] = at, m = mat[y * W + x];
        // (the root closes over the ground between it and the ore it takes, so what it took stays joined)
        for (let k = 1, n2 = Math.max(Math.abs(x - tip.x), Math.abs(y - tip.y)); k < n2; k += 1) {
          const bx = Math.round(tip.x + (x - tip.x) * k / n2), by = Math.round(tip.y + (y - tip.y) * k / n2);
          if (growable(bx, by)) { PW.set(world, bx, by, M.ROOT | (PW.hash2(bx, by) & 3) << 6, { quiet: true }); sys.cells.add(by * W + bx); }
        }
        PW.set(world, x, y, M.ROOT | (m & 0xc0), { quiet: true });
        sys.cells.add(y * W + x);
        n.rootLeft = Math.max(0, leftOf(n) - 1);
        tip.x = x; tip.y = y;
        deliver(sys, HM_PER[(m >> 6) & 3] || 1);
        stats.harvested += 1;
        if (n.rootLeft <= 0) { release(tip); tip.target = null; return; }
      }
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
      for (const i of sys.cells) if ((mat[i] & ID_MASK) !== M.ROOT) sys.cells.delete(i);
      const o = originOf(sys.city);
      if (o) { sys.ox = o[0]; sys.oy = o[1]; }
      // (what joins the core: its root cells near the core's place, ANCHOR at most - the core
      // re-seated away from them, a link grows from it back to the nearest, and till it joins -
      // RELINK at most - nothing is cut off)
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
          if (o) { lay(sys, sys.ox, sys.oy); const tip = newTip(sys, sys.ox, sys.oy, { x: near % W, y: (near / W) | 0 }); tip.link = true; stats.relinks += 1; }
        }
        if (tick - sys.linkSince < RELINK) return;
      } else sys.linkSince = -1;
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
      for (const i of cut) { sys.cells.delete(i); sys.dying.push(i); }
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
        if ((mat[i] & ID_MASK) !== M.ROOT) continue;
        PW.set(world, i % W, (i / W) | 0, M.LOOSE_STONE, { quiet: true });
        sys.life.delete(i);
        stats.died += 1;
      }
    }
    // (a new tip, as the city's level allows: from the joined root nearest the best body still to be
    // had - if its side holds the ground there; the core itself, if nothing of it is left)
    function sprout(sys) {
      const want = Math.min(6, 1 + (sys.city.level || 1));
      const live = sys.tips.filter((t) => !t.done);
      if (live.length >= want) return;
      if (live.some((t) => t.neck > 0)) return;
      let from = null, bd = Infinity, target = null;
      if (!sys.cells.size) { from = [sys.ox, sys.oy]; target = targetFor(sys.ox, sys.oy); }
      else {
        // (the best body for the whole of it: from the core's place, then its nearest root cell)
        target = targetFor(sys.ox, sys.oy + FAR);
        if (!target) return;
        for (const i of sys.cells) {
          const x = i % W, y = (i / W) | 0, d = Math.hypot(target.x - x, target.y - y);
          if (d < bd) { bd = d; from = [x, y]; }
        }
      }
      if (!from) return;
      if (enemyNear(sys.side, from[0], from[1])) { stats.waiting += 1; return; }
      const tip = newTip(sys, from[0], from[1], target);
      if (!sys.cells.size) tip.neck = NECK;
      stats.regrown += sys.cells.size ? 1 : 0;
    }
    // The casing's Life: the root cells with open ground (not root) beside them, B3/S23 among
    // themselves - drawn white over the black metal, crawling along it; seeded where it dies out.
    function life(sys) {
      const casing = [];
      for (const i of sys.cells) {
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
      if (tick % 30 === 0) adopt();
      let cells = 0, tips = 0, gripping = 0;
      for (const sys of systems) {
        if (sys.city.fallen) { if (sys.cells.size) { for (const i of sys.cells) sys.dying.push(i); sys.cells.clear(); for (const t of sys.tips) { release(t); t.done = true; } } dieBack(sys); continue; }
        // (its growth this tick, shared by its growing tips, round and round)
        sys.budget = Math.min(sys.budget + GROW * dt, GROW);
        const growing = sys.tips.filter((t) => !t.done && !t.grip);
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
        sys.tips = sys.tips.filter((t) => !t.done || t.grip);
        if (tick - sys.lastCheck >= CHECK) { sys.lastCheck = tick; check(sys, tick); sprout(sys); }
        dieBack(sys);
        if (tick % LIFE_EVERY === 0) life(sys);
        cells += sys.cells.size; tips += sys.tips.length; gripping += sys.tips.filter((t) => t.grip).length;
      }
      if (tick % LIFE_EVERY === 0) gen += 1;
      stats.systems = systems.length; stats.cells = cells; stats.tips = tips; stats.gripping = gripping;
    }
    // The Life on the casings: white over the black metal, where the camera looks.
    function draw(renderer) {
      if (!on() || !systems.length) return;
      const { ctx, camera, view } = renderer;
      const z = camera.zoom, size = Math.max(1, Math.round(z));
      const x0 = camera.x - 2, y0 = camera.y - 2, x1 = camera.x + view.width / z + 2, y1 = camera.y + view.height / z + 2;
      ctx.fillStyle = 'rgba(236, 238, 244, 0.92)';
      ctx.beginPath();
      for (const sys of systems) for (const i of sys.life.keys()) {
        const x = i % W, y = (i / W) | 0;
        if (x < x0 || x > x1 || y < y0 || y > y1) continue;
        ctx.rect(Math.round((x - camera.x) * z), Math.round((y - camera.y) * z), size, size);
      }
      ctx.fill();
    }
    const api = { step, draw, stats, systems, GROW, DRILL_TIME };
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
  };
})();
