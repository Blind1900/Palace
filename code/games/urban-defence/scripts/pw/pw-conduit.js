'use strict';
// One conduit (the user's, 2026-12-11: "pipes and roots MERGED as ONE THING, not two designs").
// The supply trunk is the conduit's thick end; a root - a TENDRIL now - its thin, branching, ore-seeking
// end, built the same way: a conducting core cell (the bore: open, HOLLOW, its LANE field the cargo's
// kind, the lane's colour behind it) inside a ring of the pipe's own casing. Same material, same
// conductor, same look; one lane, not three.
//
// A RUN is an ordered list of bore cells (8-connected steps) and a width - what a tendril is. The
// trunk keeps its columns (pw-pipes) for now; the stamp here is the shared cross-section the growth
// (PS's pw-growth / pw-roots) lays a step at a time. Behind PW.CONDUIT until the flip.
//
// API (agreed with PS, board/ITEM-CONDUIT-REVIEW-ps.md):
//   PW.conduit.run({ kind, side, width }) -> a run { id, owner, kind, side, width, steps: [] }
//   PW.conduit.stampStep(world, run, x, y, ok?) -> { cost, cells }: the ground cost of the step (its bore cell's, 0
//       when the bore cannot be laid there; `ok(x, y)` may refuse a cell (the grower's own keep-outs)
//   PW.conduit.cutStep(world, run, k) -> true when step k's bore is lost (not open bore of the run any
//       more, or its LANE gone) - a ring breach alone is no cut (PS: as hard to cut as a root today)
//   PW.conduit.removeStep(world, run, k) -> the cells taken (for PW.conduct.dirty) - die-back order:
//       the bore first (its LANE off, so the substrate hands its cargo on or spills it; filled with
//       loose stone, no 1-cell tunnel left), then the casing no other live bore of the run touches
//   PW.conduit.ownerOf(i) -> the run a cell belongs to, or null
//   WIDTH BY FLOW (PS's plan): run.widen(world, k, w) -> true when step k stands w lanes wide (1-3),
//       lanes laid beside the standing bore, nothing cleared; run.lanesOf(k) -> its lane cells by x then y;
//       stampStep(..., ok, width) lays a new step as wide as the ground lets it
(() => {
  const PW = window.PW;
  const { M, FLAG } = PW;
  const ID_MASK = 63;
  const OWNER_BASE = 63000;   // (owners are 16-bit: lines 60000+, runs 63000+ - every system reads 60000+ as
                              // the conduit's; buildings under 50000)
  const KINDS = ['hm', 'sm', 'water'];
  // (the pipe's own palette - pw-pipes' casing and lanes - so a tendril reads as the pipe's thin end)
  const CASING = [[52, 58, 68], [74, 92, 106], [48, 54, 66]];
  const JACKET = [140, 160, 174];
  const rgb = (c) => PW.abgr(c[0] | 0, c[1] | 0, c[2] | 0);
  // THE FLIP (2026-12-12 night, the user's go of 12-11): the one conduit is the game - pipes and roots
  // one thing, one growth and one die-back on PW.growers, root-wins precedence, the stale-lane clearing
  // and the old-riser take-up. flags=CONDUIT:0 is the old game, byte-identical to item 22 (7b53b1a) in
  // minutes 10-20 on s7/s3/s11. The tees (CONDUIT_TEE) stay off: post-flip with width-by-flow.
  if (PW.CONDUIT === undefined) PW.CONDUIT = true;
  let seq = 0;
  const byOwner = new Map();
  function run({ kind = 'hm', side = null, width = 1 } = {}) {
    seq += 1;
    // (WIDTH BY FLOW: a step's lanes beside its bore - wide.get(k), the cells; laneOf, a lane cell's step)
    const r = { id: seq, owner: OWNER_BASE + seq, kind, side, width, steps: [], stepAt: new Map(), wide: new Map(), laneOf: new Map() };
    r.widen = (world, k, w) => widen(world, r, k, w);
    r.lanesOf = (k) => lanesOf(r, k);
    byOwner.set(r.owner, r);
    return r;
  }
  // (a cell of the run's lanes: a step's bore, or a lane beside one)
  const isLane = (r, j) => r.stepAt.has(j) || r.laneOf.has(j);
  const ownerOf = (world, i) => byOwner.get(PW.getOwner(world, i % world.width, (i / world.width) | 0)) || null;
  // (a cell the conduit may take: open ground or open space under the ground line - never a building's,
  // a line's or another run's, never water, never a tunnel or road)
  function free(world, x, y) {
    if (x < 2 || y < 2 || x >= world.width - 2 || y >= world.height - 2) return false;
    const o = PW.getOwner(world, x, y);
    if (o) return false;
    const id = PW.get(world, x, y) & ID_MASK;
    if (id === M.WATER || id === M.CORE || id === M.BEDROCK) return false;
    if (PW.getFlags(world, x, y) & (FLAG.TUNNEL | FLAG.ROAD | FLAG.HOLLOW)) return false;
    return !!(PW.mat.terrain[id] || PW.mat.open[id] || id === M.ROOT);
  }
  // (a cell the casing ring may take: anything but what is owned, ore (its own casing), bedrock, a core,
  // a tunnel's or a road's clearance, a bore - air and water included: the ring seals)
  function ringable(world, x, y) {
    if (x < 2 || y < 2 || x >= world.width - 2 || y >= world.height - 2) return false;
    if (PW.getOwner(world, x, y)) return false;
    const id = PW.get(world, x, y) & ID_MASK;
    if (id === M.ORE || id === M.CORE || id === M.BEDROCK) return false;
    if (PW.getFlags(world, x, y) & (FLAG.TUNNEL | FLAG.ROAD | FLAG.HOLLOW)) return false;
    return !!(PW.mat.terrain[id] || PW.mat.open[id] || id === M.WATER || id === M.ROOT);
  }
  // (the ground cost of a cell - stone harder than soil, as the roots' own costOf)
  const costOf = (world, x, y) => {
    const id = PW.get(world, x, y) & ID_MASK;
    return id === M.STONE || id === M.GRAVEL || id === M.ORE ? 2.5 : 1;
  };
  // (a lane cell laid: open, HOLLOW, the cargo's kind in its LANE field, BLACK behind it - the user's
  // 12-18, turn 267: a root's and a pipe's inside completely black between the walls, so the cargo
  // travelling in it shows exactly, each resource in its own colour)
  const INSIDE = [10, 10, 12];
  function laneCell(world, r, x, y) {
    PW.set(world, x, y, M.AIR, { quiet: true, lay: true });
    PW.setOwner(world, x, y, r.owner);
    PW.setFlag(world, x, y, FLAG.HOLLOW);
    PW.setLane(world, x, y, KINDS.indexOf(r.kind) + 1);
    PW.setLayer(world, 'back', x, y, rgb(INSIDE));
    PW.setLayer(world, 'paint', x, y, 0);
    PW.setLayer(world, 'deco', x, y, 0);
  }
  // the casing ring - all eight round a lane cell, so a diagonal step closes too (two runs never
  // meet corner to corner); ore stands as its own casing (a root grips the body, never wastes it)
  function ringAround(world, r, x, y, cells) {
    const W = world.width;
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      if (!dx && !dy) continue;
      const cx = x + dx, cy = y + dy, j = cy * W + cx;
      if (isLane(r, j)) continue;
      const o = PW.getOwner(world, cx, cy);
      if (o === r.owner) continue;   // (already its casing)
      if (!ringable(world, cx, cy)) continue;
      const id = PW.get(world, cx, cy) & ID_MASK;
      // (the ring seals air and water too - a tendril across a cave is closed, nothing runs into its
      // bore; the water it takes is set free, not lost)
      if (id === M.WATER && world.particles) world.particles.spawn(cx + 0.5, cy + 0.5, 0, -15, M.WATER, 0, PW.PARTICLE.WATER, 6);
      PW.set(world, cx, cy, M.PIPE, { quiet: true, lay: true });
      cells.push(j);
      PW.setOwner(world, cx, cy, r.owner);
      const edge = dy < 0 || dx < 0;
      PW.setLayer(world, 'paint', cx, cy, rgb(edge ? JACKET : CASING[(cx * 3 + cy) % 3]));
    }
  }
  // stampStep(world, run, x, y, ok?, width?) - width (WIDTH BY FLOW) lays the step at once as wide, as far
  // as the ground lets it (see widen); left out, one lane, as ever
  function stampStep(world, r, x, y, ok, width = 1) {
    const W = world.width, i = y * W + x;
    r.W = W;
    if (r.stepAt.has(i)) return { cost: 1, cells: [] };
    // (a lane beside a step grown on as a step of its own: the lane is its bore now - its cell as it is)
    if (r.laneOf.has(i)) unLane(r, i);
    const own = PW.getOwner(world, x, y) === r.owner;   // (its own casing: the bore takes it over)
    if ((!own && !free(world, x, y)) || (ok && !ok(x, y))) return { cost: 0, cells: [] };
    const cost = costOf(world, x, y);
    laneCell(world, r, x, y);
    r.stepAt.set(i, r.steps.length);
    r.steps.push(i);
    const cells = [i];
    ringAround(world, r, x, y, cells);
    // (the substrate told at once - the new bore's steps to the taker - so no caller can forget)
    if (PW.conduct && PW.conduct.grew && PW.PIPE_WAVE) PW.conduct.grew(world, [i], r.kind);
    if (width > 1) { const more = widenCells(world, r, r.steps.length - 1, width, false); if (more) cells.push(...more); }
    return { cost, cells };
  }
  // ---- WIDTH BY FLOW (PS's plan, board/WIDTH-BY-FLOW-PLAN-ps.md; the user's: a root thickens with the
  // flow it carries) - a step's lanes beside its bore, across the way it runs: width 2 one beside it,
  // 3 one either side (the trunk's three). Across a run going mostly along, the lanes stand over and
  // under its bore; going mostly up or down, beside it. The lanes are bores of the run's kind, as the
  // bore is - the conductor's wave carries them side by side, and where a run narrows the wider part
  // funnels into the narrower by the 8 neighbours. Nothing standing is cleared: a lane goes only into
  // the run's own casing or free ground, and the ring is laid round the new lanes only.
  function across(r, k) {
    const W = r.W || 0, i = r.steps[k];
    let j = -1;
    for (const q of [k - 1, k + 1]) if (q >= 0 && q < r.steps.length && r.steps[q] >= 0) { j = r.steps[q]; break; }
    if (j < 0 || !W) return [0, 1];
    const dx = Math.abs((j % W) - (i % W)), dy = Math.abs(((j / W) | 0) - ((i / W) | 0));
    return dx >= dy ? [0, 1] : [1, 0];
  }
  function widenCells(world, r, k, w, strict) {
    const W = world.width, i = r.steps[k];
    if (i === undefined || i < 0) return null;
    r.W = W; r.wd = world;
    const x = i % W, y = (i / W) | 0, [ax, ay] = across(r, k);
    const want = w >= 3 ? [1, -1] : w >= 2 ? [1] : [];
    // (a lane of it blown or dug out since: forgotten, to be laid again)
    const lane = KINDS.indexOf(r.kind) + 1;
    for (const j of [...(r.wide.get(k) || [])]) if (PW.getOwner(world, j % W, (j / W) | 0) !== r.owner || PW.laneAt(world, j % W, (j / W) | 0) !== lane) unLane(r, j);
    const have = r.wide.get(k) || [];
    const lay = [];
    for (const s of want) {
      const lx = x + ax * s, ly = y + ay * s, j = ly * W + lx;
      if (have.includes(j)) continue;
      // (a cell of the run's lanes already - another step's bore or lane - counts as this step's lane)
      if (isLane(r, j)) continue;
      const own = PW.getOwner(world, lx, ly) === r.owner;
      if (!own && !free(world, lx, ly)) { if (strict) return null; continue; }
      lay.push([lx, ly, j]);
    }
    const cells = [];
    for (const [lx, ly, j] of lay) {
      laneCell(world, r, lx, ly);
      have.push(j);
      r.laneOf.set(j, k);
      cells.push(j);
    }
    if (have.length) r.wide.set(k, have);
    for (const [lx, ly] of lay) ringAround(world, r, lx, ly, cells);
    if (lay.length && PW.conduct && PW.conduct.grew && PW.PIPE_WAVE) PW.conduct.grew(world, lay.map((c) => c[2]), r.kind);
    return cells;
  }
  // run.widen(world, k, w) -> true when step k stands w lanes wide (PS's thicken asks it, a lane more at a
  // time): its lanes and their ring laid about the standing bore - cargo in flight untouched, no lane
  // cell cleared; false (nothing laid) when the ground beside it will not take them
  function widen(world, r, k, w) {
    if (w <= 1) return r.steps[k] !== undefined && r.steps[k] >= 0;
    return widenCells(world, r, k, w, true) !== null;
  }
  // run.lanesOf(k) -> step k's lane cells, its bore among them, in lane order (by x, then y - as
  // pipes.portsOf's, so a thick neck's lanes pair with the ports left to right)
  function lanesOf(r, k) {
    const i = r.steps[k];
    if (i === undefined || i < 0) return [];
    const W = r.W || 1, wd = r.wd, lane = KINDS.indexOf(r.kind) + 1;
    // (a lane blown or dug out since is no lane: left out)
    const live = (j) => !wd || (PW.getOwner(wd, j % W, (j / W) | 0) === r.owner && PW.laneAt(wd, j % W, (j / W) | 0) === lane);
    const out = [i, ...(r.wide.get(k) || []).filter(live)];
    return out.sort((a, b) => (a % W) - (b % W) || a - b);
  }
  // (a lane cell given up: its lane off, filled - the substrate hands its cargo on or spills it)
  function unLane(r, j) {
    const k = r.laneOf.get(j);
    r.laneOf.delete(j);
    const l = r.wide.get(k);
    if (l) { const at = l.indexOf(j); if (at >= 0) l.splice(at, 1); if (!l.length) r.wide.delete(k); }
  }
  function dropLane(world, r, j, out) {
    const W = world.width, x = j % W, y = (j / W) | 0;
    unLane(r, j);
    if (PW.getOwner(world, x, y) !== r.owner) return;
    PW.setLane(world, x, y, 0);
    PW.setFlag(world, x, y, FLAG.HOLLOW, false);
    PW.setLayer(world, 'back', x, y, 0);
    PW.setOwner(world, x, y, 0);
    if (PW.mat.open[PW.get(world, x, y) & ID_MASK]) PW.set(world, x, y, M.LOOSE_STONE, { quiet: true });
    out.push(j);
  }
  // (the casing round a cell no lane of the run touches any more: released)
  function releaseAround(world, r, x, y, out) {
    const W = world.width;
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      if (!dx && !dy) continue;
      const cx = x + dx, cy = y + dy;
      if (PW.getOwner(world, cx, cy) !== r.owner || isLane(r, cy * W + cx)) continue;
      let held = false;
      for (let ey = -1; ey <= 1 && !held; ey += 1) for (let ex = -1; ex <= 1 && !held; ex += 1) if (isLane(r, (cy + ey) * W + cx + ex)) held = true;
      if (held) continue;
      PW.setOwner(world, cx, cy, 0);
      PW.setLayer(world, 'paint', cx, cy, 0);
      if ((PW.get(world, cx, cy) & ID_MASK) === M.PIPE) PW.set(world, cx, cy, M.LOOSE_STONE, { quiet: true });
      out.push(cy * W + cx);
    }
  }
  function cutStep(world, r, k) {
    const i = r.steps[k];
    if (i === undefined || i < 0) return true;
    const x = i % world.width, y = (i / world.width) | 0;
    const id = PW.get(world, x, y) & ID_MASK;
    return !PW.mat.open[id] || PW.getOwner(world, x, y) !== r.owner || PW.laneAt(world, x, y) !== KINDS.indexOf(r.kind) + 1;
  }
  function removeStep(world, r, k) {
    const W = world.width, i = r.steps[k];
    if (i === undefined || i < 0) return [];
    const x = i % W, y = (i / W) | 0, out = [];
    // the bore first: its LANE off - the substrate hands what it holds on, or spills it - then filled
    if (PW.getOwner(world, x, y) === r.owner) {
      PW.setLane(world, x, y, 0);
      PW.setFlag(world, x, y, FLAG.HOLLOW, false);
      PW.setLayer(world, 'back', x, y, 0);
      PW.setOwner(world, x, y, 0);
      if (PW.mat.open[PW.get(world, x, y) & ID_MASK]) PW.set(world, x, y, M.LOOSE_STONE, { quiet: true });
      out.push(i);
    }
    r.stepAt.delete(i);
    r.steps[k] = -1;
    // (its lanes beside it - width by flow - go with it)
    const side = r.wide.get(k) ? [...r.wide.get(k)] : [];
    for (const j of side) dropLane(world, r, j, out);
    // then the casing no other live lane of the run touches
    releaseAround(world, r, x, y, out);
    for (const j of side) releaseAround(world, r, j % W, (j / W) | 0, out);
    if (out.length && PW.conduct && PW.conduct.dirty && PW.PIPE_WAVE) PW.conduct.dirty(world, [r.kind], out);
    return out;
  }
  // ---- PS's API (board/ITEM-CONDUIT-REVIEW-ps.md §G): the stamp by cell, for the shared grower ----
  // stamp(world, { x, y, dir, width, kind, side, run }, { keep }) -> { bore, cells, cost } (bore -1 when
  // refused). Without `run` a run per side and kind is used. `keep(i)` marks cells never overwritten
  // (standing ore of a body - as casing); `cost` is the bore cell's ground only. Width 1 is the tendril;
  // the trunk's three-lane width stays pw-pipes' columns until the lifecycle merge (step 4).
  const shared = new Map();
  const runFor = (o) => o.run || shared.get(`${o.side}:${o.kind}`) || (() => { const r = run({ kind: o.kind, side: o.side, width: o.width || 1 }); shared.set(`${o.side}:${o.kind}`, r); return r; })();
  function stamp(world, o, { keep } = {}) {
    const r = runFor(o), W = world.width;
    const ok = keep ? (x, y) => !keep(y * W + x) : null;
    const res = stampStepKeep(world, r, o.x, o.y, ok, keep, o.width);
    if (!res.cost) return { bore: -1, cells: [], cost: 0, run: r };
    return { bore: o.y * W + o.x, cells: res.cells, cost: res.cost, run: r };
  }
  // (the stamp with `keep` honoured for the casing too - a kept cell is never made casing)
  function stampStepKeep(world, r, x, y, ok, keep, width = 1) {
    if (!keep) return stampStep(world, r, x, y, ok, width);
    const W = world.width, saved = [];
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const j = (y + dy) * W + x + dx;
      if ((dx || dy) && keep(j)) saved.push([x + dx, y + dy, PW.get(world, x + dx, y + dy), PW.getOwner(world, x + dx, y + dy), PW.getLayer(world, 'paint', x + dx, y + dy)]);
    }
    const c = stampStep(world, r, x, y, ok, width);
    for (const [sx, sy, v, o, p] of saved) { PW.set(world, sx, sy, v, { quiet: true, lay: true }); PW.setOwner(world, sx, sy, o); PW.setLayer(world, 'paint', sx, sy, p); }
    return c;
  }
  // unstamp(world, bore, width) -> cells taken: the bore first (its lane off), then its casing
  // ( given, the step is found in it even when its bore has lost its owner - overwritten, blown)
  function unstamp(world, bore, run) {
    const r = run || ownerOf(world, bore);
    if (!r) return [];
    if (r.laneOf.has(bore)) { const out = []; dropLane(world, r, bore, out); releaseAround(world, r, bore % world.width, (bore / world.width) | 0, out); if (out.length && PW.conduct && PW.conduct.dirty && PW.PIPE_WAVE) PW.conduct.dirty(world, [r.kind], out); return out; }
    const k = r.stepAt.get(bore);
    return k === undefined ? [] : removeStep(world, r, k);
  }
  // boreOK(world, i): the one step's cut test - its bore still open bore of its run, its lane on
  function boreOK(world, i, run) {
    const r = run || ownerOf(world, i);
    if (!r) return false;
    const k = r.stepAt.get(i);
    return k !== undefined && !cutStep(world, r, k);
  }
  // yieldCells(world, cells): a trunk laid (or laid again) through a tendril - the trunk is the town's and
  // wins, as a line laid through a root always did: each bore of a tendril in the way is taken up as
  // its step (lane off - its cargo handed on or spilled), each casing cell released; the tendril's
  // grower sees the cut (cutStep) and dies back or grows round. The cells are reported to the substrate.
  const isRunOwner = (o) => o >= OWNER_BASE && o < 65536;
  function yieldCells(world, cells) {
    const W = world.width, gone = new Map();
    for (const i of cells) {
      const x = i % W, y = (i / W) | 0, o = PW.getOwner(world, x, y);
      if (!isRunOwner(o)) continue;
      const r = byOwner.get(o);
      if (!r) { PW.setOwner(world, x, y, 0); continue; }
      const k = r.stepAt.get(i);
      if (k !== undefined) { for (const j of removeStep(world, r, k)) { const l = gone.get(r.kind) || []; l.push(j); gone.set(r.kind, l); } continue; }
      // (a lane beside a step: that lane alone given up - the step goes on narrower)
      if (r.laneOf.has(i)) {
        const out = [];
        dropLane(world, r, i, out);
        releaseAround(world, r, x, y, out);
        const l = gone.get(r.kind) || []; l.push(...out); gone.set(r.kind, l);
        continue;
      }
      PW.setOwner(world, x, y, 0);
      PW.setLayer(world, 'paint', x, y, 0);
      const l = gone.get(r.kind) || []; l.push(i); gone.set(r.kind, l);
    }
    return gone;
  }
  // naturalFill(world, cells): a FADED step's cells become the ground again (the user's 12-12 rule:
  // unused roots decay away and become regular earthly terrain, no scar). removeStep has already
  // taken the lane and owner off and left LOOSE_STONE; this repaints each cell as its NEIGHBOURS'
  // ground - the commonest terrain among the eight - with the depth profile as the fallback
  // (topsoil near the surface, soil below, stone deep; FILL inside a settlement's made ground).
  // Ore is never restored; water is never overwritten; open air above the ground line stays air.
  function naturalFill(world, cells) {
    const W = world.width, Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));
    const terrain = PW.mat.terrain;
    const counts = new Map();
    for (const i of cells) {
      const x = i % W, y = (i / W) | 0;
      if (x < 2 || y < 2 || x >= W - 2 || y >= world.height - 2) continue;
      if (PW.getOwner(world, x, y)) continue;                      // (someone took the spot already)
      const id = PW.get(world, x, y) & 63;
      if (id !== M.LOOSE_STONE && id !== M.AIR && id !== M.PIPE) continue;
      if (PW.getFlags(world, x, y) & (FLAG.TUNNEL | FLAG.ROAD | FLAG.HOLLOW)) continue;
      const gt = world.groundTop[x];
      // (THE VOTE FIRST, the ground line second - 12-19, PMS's seeds 3 and 7: a root's vertical run fading read every cell as
      // "above the ground line" once removeStep's loose stone had let groundTop[x] fall to the run's foot, and the whole run came
      // out as AIR - a 10-wide, 50-70-row slot through the road and the pipe line that stopped every tank. Earth on both sides
      // of a cell makes it ground, whatever groundTop says; only a cell with no settled neighbourhood is open air above the line)
      counts.clear();
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        if (!dx && !dy) continue;
        const n = PW.get(world, x + dx, y + dy) & 63;
        // (the vote is SETTLED ground only: a just-faded neighbour's loose stone must not elect itself)
        if (terrain[n] && n !== M.ORE && n !== M.BEDROCK && n !== M.LOOSE_STONE && n !== M.LOOSE_SOIL && n !== M.DEBRIS && !PW.getOwner(world, x + dx, y + dy)) counts.set(n, (counts.get(n) || 0) + 1);
      }
      let pick = 0, best = 0;
      for (const [m, n] of counts) if (n > best) { best = n; pick = m; }
      if (best < 3 && y < gt) {                                     // (no settled neighbourhood, above the ground line: open air, layers wiped)
        if (id !== M.AIR) PW.set(world, x, y, M.AIR, { quiet: true });
        PW.setLayer(world, 'back', x, y, 0); PW.setLayer(world, 'paint', x, y, 0); PW.setLayer(world, 'deco', x, y, 0);
        continue;
      }
      if (best < 3) {                                               // (no clear neighbourhood: the depth profile)
        const d = y - gt;
        const inMade = (world.settlements || []).some((st) => st.madeGround && st.madeGround.ends && x >= st.madeGround.ends[0] && x <= st.madeGround.ends[1]);
        pick = inMade ? M.FILL : d < Li(16) ? M.TOPSOIL : d < Li(260) ? M.SOIL : M.STONE;
      }
      PW.set(world, x, y, pick | ((PW.hash2(x, y) & 3) << 6), { quiet: true });
      PW.setLayer(world, 'back', x, y, 0); PW.setLayer(world, 'paint', x, y, 0); PW.setLayer(world, 'deco', x, y, 0);
    }
  }
  // nodeLive(world, buildingId): is this building a live node of the conduit network - a node is a
  // BUILDING (the user's 12-11: only live cores of its own side; one core per building to come). Today:
  // true while any of its cores lives, by the win rule's own test (PW.game.livingCore); when buildings
  // have one core, only what is inside here changes.
  // (a building its side is still RAISING is a node too - its cores stamped first, its cells coming
  // in by the crews: read by the win test alone it was no node, and the stretch a new farm's line had
  // just been laid out to died back half a second later as a stub past the last live node; s7's left
  // farms injected SM into cut ports all match and the side's deploys stopped at minute 3, 12-13)
  function nodeLive(world, id) {
    const b = id ? (world.buildings || [])[id - 1] : null;
    if (!b || b.ruined) return false;
    if (b.underConstruction && !b.decayed && !b.cutOff && (b.cores || []).some((c) => !c.dead && !c.lost)) return true;
    if (PW.game && PW.game.livingCore) return PW.game.livingCore(b, world);
    return (b.cores || []).some((c) => !c.dead && !c.lost) && !b.decayed && !b.cutOff;
  }
  PW.conduit = { run, stampStep, cutStep, removeStep, ownerOf, stamp, unstamp, boreOK, yieldCells, isRunOwner, nodeLive, naturalFill, widen, lanesOf, OWNER_BASE, KINDS };
})();
