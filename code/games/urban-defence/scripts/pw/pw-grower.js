'use strict';
// One growth (the user's, 2026-12-11: "pipes and roots merged as one thing"; "make sure buildings are
// built in the same way roots grow, since they grow out of the top of cores") - PS's driver. Whatever
// grows is a GROWER, and the driver grows it a step at a time, finds what of it is lost, takes back
// what no longer joins its node and has it grow again - never knowing what it grows. A tendril (a
// root, pw-roots) is the first; the trunk (WGM's router) and buildings (item 13) plug in the same way.
//
// A grower (what it gives the driver):
//   kind, side, rate          - cells a second its fronts share (a core's roots: GROW)
//   alive()                   - its node lives (its building's core; WGM's nodeLive when it comes)
//   growing(front)            - a front still growing (not done, not gripping)
//   fronts()                  - where it grows from now (a tendril's tips; a trunk's ends; a building's
//                               blueprint cursor); each { x, y, ... } of its own
//   steer(front)              - the next step { x, y }, or null (a front done, gripping, turned)
//   stamp(step)               - lay it: its cost in growth (the ground), 0 refused
//   onStep(front, step, cost) - the front moved on;  refused(front, step) - that way closed to it
//   ok(i)                     - step i still stands (a tendril: its bore whole)
//   unstamp(i, why)           - take step i up (why: 'lost', 'died') (a tendril: bore first, then casing; the conductor told)
//   rooted()                  - its steps that join its node now: [i...], or null while it may not be
//                               judged (a tendril's core moved and its link not yet grown back)
//   origin()                  - its node's place [x, y]: what dies back goes nearest it first
//   onCut(reached)            - what is no longer reached was let go (its fronts there done)
//   onNodeDead()              - its node gone, once (a tendril: its takers dropped, what it owed spilled)
//   decay?()                  - its node gone, once, in place of dying back (a building: its ruin)
//   repair()                  - grow again where it may (a tendril: a tip from the nearest joined step)
//   kept?()                   - (to fade, below) its steps that stand now, and the way from each to its node:
//                               its live fronts, its gripping tips, a step holding cargo
//   near?(i)                  - step i lies by what it serves still (ore left in a body, a lake's water):
//                               its way to its node stands too
//   work(dt), settle()        - its own work after growing (a tendril's grip, drill, drink and carrying),
//                               and after the look (a farm watered)
// The driver keeps, on the grower: steps (a Set of cells), dying (in order), dyingSet, budget, and
// gives it gate(x, y, tick, front) - the work gate, asked once a tick a front.
(function () {
  const PW = window.PW;
  const sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
  const CHECK = 60;             // ticks between looks at what of a grower still joins its node
  const DIE = sci(6);           // steps of a cut-off part taken back a tick (as many metres a second)
  // (the work gate on a front at (x, y): the front and GATE_AHEAD every way it may grow, GATE_OVER over
  // it - the user's, 2026-12-08: nothing grows while debris moves there)
  const GATE_AHEAD = sc(48), GATE_OVER = sc(160);
  const DIRS = [[0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1]];
  // UNUSED ROOTS FADE (the user's, 12-12: "unused roots should decay away and become regular earthly
  // terrain" - the root lines left round a base once used). A grower that says what of it stands (kept,
  // near) fades the rest: a part of it no cargo has gone through for FADE_IDLE - no live front, no tip
  // gripping, nothing held in it, nothing it serves near it - is taken back from its far end towards its
  // node, FADE_RATE cells a second, each cell given back to the ground (its unstamp, why 'faded'). What a
  // kept step hangs on stands: the way from it to the node. What joins it to its node - its start, a
  // tendril's root cells by its core, where its takers are - stands always: what grows again grows from
  // it, and its takers are never moved. PW.ROOT_DECAY: on - the user's go, 12-12, the before and after
  // pictures seen; flags=ROOT_DECAY:0 turns it off.
  if (PW.ROOT_DECAY === undefined) PW.ROOT_DECAY = true;
  const FADE_IDLE = 150 * 60;   // ticks a part stands unused before it fades (WGM's plan, the recommended answer)
  const FADE_RATE = sc(4);      // cells a second it fades back at - slow, to be seen (2 a second at the game's k2)
  const CARGO_LOOK = 4;         // ticks between one look at where the cargo is and the next (a step it passes is in use - see fade)
  const fadeOn = () => PW.ROOT_DECAY === true;

  function createGrowers(world) {
    const W = world.width;
    const list = [];
    const stats = { growers: 0, steps: 0, stamped: 0, refused: 0, lost: 0, cuts: 0, died: 0, gated: 0, faded: 0 };
    function add(g) {
      g.steps = g.steps || new Set();
      g.dying = g.dying || [];
      g.dyingSet = g.dyingSet || new Set();
      g.budget = g.budget || 0;
      g.lastCheck = world.tick || 0;
      g.gate = gateOpen;
      list.push(g);
      return g;
    }
    function remove(g) { const at = list.indexOf(g); if (at >= 0) list.splice(at, 1); }
    function gateOpen(x, y, tick, t) {
      if (!PW.workGate) return true;
      if (t && t.gateAt === tick) return t.wait !== 'debris';
      const open = PW.workGate(world, { x0: Math.floor(x - GATE_AHEAD), y0: Math.floor(y - GATE_OVER), x1: Math.ceil(x + GATE_AHEAD), y1: Math.ceil(y + GATE_AHEAD) }).open;
      if (t) { t.gateAt = tick; t.wait = open ? '' : 'debris'; if (!open) stats.gated += 1; }
      return open;
    }
    // (its budget this tick, shared by its fronts round and round - not a front with debris moving over
    // it or in its way)
    function grow(g, dt, tick) {
      g.budget = Math.min(g.budget + g.rate * dt, g.rate);
      const fronts = g.fronts().filter((f) => gateOpen(f.x, f.y, tick, f));
      let spent = true;
      while (g.budget >= 1 && fronts.length && spent) {
        spent = false;
        for (const f of fronts) {
          if (g.budget < 1 || !g.growing(f)) continue;
          const s = g.steer(f);
          if (!s) continue;
          const c = g.stamp(s);
          if (!c) { g.refused(f, s); stats.refused += 1; continue; }
          g.onStep(f, s, c);
          stats.stamped += 1;
          g.budget -= c; spent = true;
        }
      }
    }
    // What still joins its node: its steps looked over, those lost taken up; a flood from what joins the
    // node through the rest - what it does not reach is let go, and dies back nearest the node first
    function check(g) {
      for (const i of g.steps) if (!g.ok(i)) { g.steps.delete(i); g.unstamp(i, 'lost'); stats.lost += 1; }
      const start = g.rooted();
      if (!start) return;
      const reached = new Set(start);
      const queue = start.slice();
      for (let q = 0; q < queue.length; q += 1) {
        const i = queue[q];
        for (const [dx, dy] of DIRS) { const j = i + dy * W + dx; if (g.steps.has(j) && !reached.has(j)) { reached.add(j); queue.push(j); } }
      }
      if (reached.size !== g.steps.size) {
        const cut = [];
        for (const i of g.steps) if (!reached.has(i)) cut.push(i);
        letGo(g, cut);
        stats.cuts += 1;
        g.onCut(reached);
      }
      if (g.kept && fadeOn()) fade(g, start);
    }
    // What of it has gone unused FADE_IDLE, at its far ends: the next FADE_RATE a second of it to fade,
    // g.fading. (Its steps from its start - what joins its node, kept - breadth first: each
    // step's distance and the step it hangs on; what is kept, and the way to it, stands; the rest is
    // timed from when it was first found standing unused, g.idleSince)
    function fade(g, start) {
      const tick = world.tick || 0;
      const order = start.filter((i) => g.steps.has(i));
      if (!order.length) return;
      const dist = new Map(order.map((i) => [i, 0])), up = new Map(), keep = new Set(order);
      for (let q = 0; q < order.length; q += 1) {
        const i = order[q], d = dist.get(i) + 1;
        for (const [dx, dy] of DIRS) { const j = i + dy * W + dx; if (g.steps.has(j) && !dist.has(j)) { dist.set(j, d); up.set(j, i); order.push(j); } }
      }
      // (the way from a kept step home: of the steps a step nearer, one cargo is passing through first - a
      // loop has two ways of the same length, and the tree's pick held the arm nothing used while the arm
      // carrying the ore faded or stood beside it: s3's 24 cells at 12827-12850, idle 8 minutes, pw-roots-fade)
      const occ = world.conduct && world.conduct.occ;
      const nearer = (i) => {
        const d = dist.get(i) - 1;
        if (occ && occ.size) for (const [dx, dy] of DIRS) { const j = i + dy * W + dx; if (dist.get(j) === d && occ.has(j)) return j; }
        return up.get(i);
      };
      const hold = (i) => { while (i !== undefined && !keep.has(i)) { keep.add(i); i = nearer(i); } };
      for (const i of g.kept()) if (dist.has(i)) hold(i);
      const since = g.idleSince || (g.idleSince = new Map());
      for (const i of since.keys()) if (!dist.has(i) || keep.has(i)) since.delete(i);
      const due = [];
      const cargoAt = g.cargoAt;
      if (cargoAt) for (const i of cargoAt.keys()) if (!dist.has(i)) cargoAt.delete(i);
      for (const i of order) {
        if (keep.has(i)) continue;
        let s = since.get(i);
        if (s === undefined) { since.set(i, tick); s = tick; }
        // (its idle time runs from the last cargo through it: a step the ore passes is in use, whatever the way home from its tip
        // reads - the user's rule is about use. WGM's 12-20 trace, s3 pw-roots-fade from 4806e86 on: the tap no longer re-dug at
        // every level-up, a root's foot stretch from P stood still and its ten cells faded with B's ore passing through them,
        // the tree's way home running to the start cells by the core another way. Sampled every CARGO_LOOK ticks in step)
        const c = cargoAt && cargoAt.get(i);
        if (c !== undefined && c > s) { since.set(i, c); s = c; }
        if (tick - s >= FADE_IDLE) due.push(i);
      }
      g.fading = [];
      if (!due.length) return;
      // (furthest first; a step fades only once nothing further out hangs on it - each step whose way to
      // the node goes through it fading with it, or gone. Not merely any neighbour further out: a loop's
      // other arm, in use, lies further out by the tree's count beside an unused arm, and that arm stood
      // for good - s3's 24 cells at 12827-12850, idle 8 minutes, by the conductor's way home, pw-roots-fade;
      // and a kept step holds its own way home, so it never holds this one)
      due.sort((a, b) => dist.get(b) - dist.get(a) || a - b);
      const want = Math.max(1, Math.ceil(FADE_RATE * CHECK / 60)), out = new Set();
      for (const i of due) {
        if (out.size >= want) break;
        if (keep.has(i)) continue;
        if (g.near && g.near(i)) { hold(i); continue; }
        const d = dist.get(i);
        let leaf = true;
        for (const [dx, dy] of DIRS) { const j = i + dy * W + dx; if (up.get(j) === i && !keep.has(j) && dist.get(j) > d && !out.has(j)) { leaf = false; break; } }
        if (leaf) out.add(i);
      }
      g.fading = [...out];
    }
    // (FADE_RATE cells a second of what is fading - not a step a live front stands at now: grown from it
    // since the look, it is in use)
    function fadeStep(g, dt) {
      g.fadeBudget = Math.min((g.fadeBudget || 0) + FADE_RATE * dt, FADE_RATE);
      if (g.fadeBudget < 1) return;
      const fronts = g.fronts();
      while (g.fadeBudget >= 1 && g.fading.length) {
        const i = g.fading.shift();
        if (!g.steps.has(i)) continue;
        const x = i % W, y = (i / W) | 0;
        if (fronts.some((f) => Math.abs(f.x - x) <= 1 && Math.abs(f.y - y) <= 1)) continue;
        g.steps.delete(i);
        if (g.idleSince) g.idleSince.delete(i);
        // (a far end of its conductor's field: taken out of it, a fill of the field on its way or not - see
        // PW.conduct's dirty)
        if (PW.conduct && PW.conduct.fading && world.conduct) PW.conduct.fading(world, () => g.unstamp(i, 'faded'));
        else g.unstamp(i, 'faded');
        stats.faded += 1;
        g.fadeBudget -= 1;
      }
    }
    function letGo(g, cells) {
      const [ox, oy] = g.origin();
      cells.sort((a, b) => Math.hypot(a % W - ox, ((a / W) | 0) - oy) - Math.hypot(b % W - ox, ((b / W) | 0) - oy));
      for (const i of cells) { g.steps.delete(i); g.dying.push(i); g.dyingSet.add(i); }
    }
    function dieBack(g) {
      for (let k = 0; k < DIE && g.dying.length; k += 1) {
        const i = g.dying.shift();
        g.dyingSet.delete(i);
        g.unstamp(i, 'died');
        stats.died += 1;
      }
    }
    function step(dt) {
      const tick = world.tick || 0;
      let steps = 0;
      // (where cargo is, every CARGO_LOOK ticks: the tick each grower's step last held some - see fade)
      if (fadeOn() && tick % CARGO_LOOK === 0 && world.conduct && world.conduct.occ && world.conduct.occ.size) {
        for (const i of world.conduct.occ.keys()) for (const g of list) if (g.steps.has(i)) { (g.cargoAt || (g.cargoAt = new Map())).set(i, tick); break; }
      }
      for (const g of list) {
        if (!g.alive()) {
          // (its node gone: a grower with a decay of its own - a building, today's ruin (item 13) - has
          // it, once; the rest dies back, nearest the node first)
          if (g.decay) { if (!g.dead) { g.dead = true; g.decay(); } continue; }
          if (g.steps.size) letGo(g, [...g.steps]);
          if (!g.dead) { g.dead = true; g.onNodeDead(); }
          dieBack(g);
          continue;
        }
        grow(g, dt, tick);
        if (g.work) g.work(dt);
        if (tick - g.lastCheck >= CHECK) { g.lastCheck = tick; check(g); g.repair(); }
        if (g.settle) g.settle();
        dieBack(g);
        if (g.fading !== undefined && g.fading.length && fadeOn()) fadeStep(g, dt);
        steps += g.steps.size;
      }
      stats.growers = list.length; stats.steps = steps;
    }
    const api = { add, remove, step, gateOpen, stats, list };
    world.growers = api;
    return api;
  }
  PW.growers = { create: (world) => world.growers || createGrowers(world), CHECK, DIE, FADE_IDLE, FADE_RATE };
})();
