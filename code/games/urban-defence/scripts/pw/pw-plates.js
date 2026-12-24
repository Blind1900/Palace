// Urban Defence - THE FOUNDATIONAL GROUND LAYER (the user's Q14, 2026-12-08).
// Every seed and building stands on a PLATE: one dead-flat engineered deck per level, so roots
// and ground floors always build on or in a flat surface, troops walk with no barriers, and
// every seed reads mechanical and industrial, like the DMG.
//
// Anatomy, top to bottom (the plan the user and PS agreed):
//   DECK    - the flat top courses the floors stamp onto and the troops walk; industrial tread
//             plate, riveted seams.
//   GALLERY - a SEALED service band directly under the deck where the DMG roots and the pipe
//             lanes run (PS's answer: sealed, HOLLOW-flagged, lineAt-undiggable).
//   BODY    - engineered fill down to the natural ground where the gap is shallow; PIERS with
//             open undercroft BAYS where it is deep (bay mouths count as openings to the
//             clearing - PS's note).
//   EDGES   - a retaining head wall at each end, then a short apron ramp down to grade at
//             0.45 - the one surviving piece of old-style grading.
//
// OWNERSHIP (PS's record spec, 2026-12-08): the plate is ONE structure record of its own -
// PW.buildingRecord over a REAL canvas (deck SLAB, body WALL, piers FRAME), type 'plate',
// canvas.ground at the DEEPEST natural foot so the whole plate is judged as frame standing on
// ground, NO faction and NO side (gatesOf skips it, vision takes no eye, tanks never ghost or
// ram it - PS adds hull-PLAIN and clearOut-skip on their side). Buildings stamp onto the deck
// and anchor on it as structure not their own.
//
// Fleet rules carried in: plates STOP AT WATER (the planner splits at wet columns; nothing is
// ever written over water, tunnels or carved cells); edge ramps re-baseline surface0 like
// every gen comb; one stability look per plate.
//
// ON BY DEFAULT wherever this module is loaded (pw-app / the capital lab set PW.PLATES);
// flags=PLATES:0 turns it off, and nothing here runs then.
(() => {
  const PW = window.PW || (window.PW = {});
  const M = PW.M;
  const SCALE_K = (PW.SCALE && PW.SCALE.k) || 1;
  const Li = (n) => (SCALE_K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / SCALE_K)));

  const P = Object.freeze({
    STEP: Li(12),        // natural grounds within this of each other share one plate level
    MIN_W: Li(60),       // no plate narrower than this - it joins its neighbour instead
    DECK_T: Li(6),       // deck courses (tread plate over structural slab)
    GALLERY_H: Li(14),   // the sealed service band under the deck
    SHALLOW: Li(26),     // body gap at or under this fills solid; deeper goes to piers + bays
    PIER_W: Li(8), BAY_W: Li(26),
    EDGE_T: Li(6),       // head wall thickness
    RAMP_GRADE: 0.45,    // the edge apron's grade to natural ground
    DEEP_MAX: Li(120),   // a drop deeper than this ends the plate (a cliff is not bridged)
  });

  // ---- the planner: split a span into one-level plates from the natural ground ----------------
  // Returns [{ x0, x1, level }] - level is the DECK TOP row. Splits at steps over STEP, at
  // cliffs over DEEP_MAX, and at WATER (a lake ends a plate; nothing builds over it).
  function plan(world, x0, x1) {
    const a = Math.max(Li(8), Math.min(x0, x1)), b = Math.min(world.width - Li(9), Math.max(x0, x1));
    if (b - a < P.MIN_W) return [];
    const wet = new Uint8Array(b - a + 1);
    const g = new Int32Array(b - a + 1);
    for (let x = a; x <= b; x += 1) {
      let s = 0, c = 0;
      for (let k = -Li(4); k <= Li(4); k += 1) { const j = Math.max(2, Math.min(world.width - 3, x + k)); s += world.groundTop[j]; c += 1; }
      g[x - a] = Math.round(s / c);
      const gt = world.groundTop[x];
      for (let y = Math.max(2, gt - 2); y <= Math.min(world.height - 2, gt + Li(6)); y += 1) {
        if ((PW.get(world, x, y) & 63) === M.WATER) { wet[x - a] = 1; break; }
      }
    }
    const plates = [];
    let s0 = 0, lo = g[0], hi = g[0];
    const close = (endI) => {
      if (endI <= s0) return;
      plates.push({ x0: a + s0, x1: a + endI, level: Math.min(Math.round((lo + hi) / 2) - 1, lo - 1) });
    };
    for (let i = 1; i < g.length; i += 1) {
      if (wet[i]) { close(i - 1); while (i < g.length && wet[i]) i += 1; if (i >= g.length) { s0 = g.length; break; } s0 = i; lo = g[i]; hi = g[i]; continue; }
      const nlo = Math.min(lo, g[i]), nhi = Math.max(hi, g[i]);
      if (nhi - nlo > P.STEP || Math.abs(g[i] - g[i - 1]) > P.DEEP_MAX) { close(i - 1); s0 = i; lo = g[i]; hi = g[i]; }
      else { lo = nlo; hi = nhi; }
    }
    if (s0 < g.length) close(g.length - 1);
    for (let i = plates.length - 1; i >= 0; i -= 1) {
      if (plates[i].x1 - plates[i].x0 >= P.MIN_W) continue;
      const into = plates[i - 1] && (!plates[i + 1] || (plates[i - 1].x1 - plates[i - 1].x0) >= (plates[i + 1].x1 - plates[i + 1].x0)) ? i - 1 : i + 1;
      // (a sliver is ABSORBED by a near-level neighbour; one no neighbour can absorb is KEPT -
      // a short plate beats a hole in the compound. Deleting it left 29-row raw steps inside
      // what claimed to be one walkable ground.)
      if (plates[into] && Math.abs(plates[into].level - plates[i].level) <= P.STEP * 2) {
        plates[into][into < i ? 'x1' : 'x0'] = plates[i][into < i ? 'x1' : 'x0'];
        plates.splice(i, 1);
      }
    }
    return plates;
  }
  // A plan that never breaks INSIDE a kept span (a building's body must lie on one level):
  // the free planner's breaks that fall inside a span move to the span's start, and a plate
  // holding a span takes the span's HIGHEST natural ground as its floor (decks fill and pier
  // over dips, they never cut into a hill). keep = [[l, r], ...] in world columns.
  function planAround(world, x0, x1, keep) {
    const free = plan(world, x0, x1);
    if (!free.length || !keep || !keep.length) return free;
    const inside = (x) => keep.find(([l, r]) => x > l && x <= r);
    // the cut points of the free plan, moved out of every span
    const cuts = [];
    for (let i = 1; i < free.length; i += 1) {
      let c = free[i].x0;
      const k = inside(c);
      if (k) c = k[0];
      if (!cuts.includes(c) && c > free[0].x0 && c <= free[free.length - 1].x1) cuts.push(c);
    }
    cuts.sort((a, b) => a - b);
    const lo = free[0].x0, hi = free[free.length - 1].x1;
    const edges = [lo, ...cuts, hi + 1];
    const topOf = (a, b) => { let t = Infinity; for (let x = a; x <= b; x += 1) t = Math.min(t, world.groundTop[x]); return t; };
    let out = [];
    for (let i = 0; i + 1 < edges.length; i += 1) {
      const a = edges[i], b = edges[i + 1] - 1;
      if (b < a) continue;
      out.push({ x0: a, x1: b, level: topOf(a, b) - 1 });
    }
    // (the joint's wedge is carved into the LOWER plate from the boundary - so the boundary sits
    // at the far side of the gap between lots from the lower plate, and the wedge runs down
    // THROUGH the gap instead of into a lot's first columns)
    for (let i = 0; i + 1 < out.length; i += 1) {
      const A = out[i], B = out[i + 1];
      // (each pair judged on its levels as they stand NOW: the pair before may have moved A's
      // start, and a stale level sent seed 7's one-row wedge the wrong way, into the base's lot)
      A.level = topOf(A.x0, A.x1) - 1; B.level = topOf(B.x0, B.x1) - 1;
      if (B.level > A.level) {
        // B lower: its wedge runs right from its x0 - start B at the gap's start
        const prevRight = Math.max(A.x0 + Li(8), ...keep.filter(([, r]) => r < B.x0 && r >= A.x0).map(([, r]) => r + 1));
        if (prevRight < B.x0) { A.x1 = prevRight - 1; B.x0 = prevRight; }
      } else if (A.level > B.level) {
        // A lower: its wedge runs left from its x1 - end A at the gap's end
        const nextLeft = Math.min(B.x1 - Li(8), ...keep.filter(([l]) => l > A.x1 && l <= B.x1).map(([l]) => l - 1));
        if (nextLeft > A.x1) { A.x1 = nextLeft; B.x0 = nextLeft + 1; }
      }
    }
    out = out.map((p) => ({ ...p, level: topOf(p.x0, p.x1) - 1 }));
    // (water splits from the free plan stay splits: a piece crossing a gap of the free plan is
    // trimmed back to the free plan's covered columns)
    const covered = (x) => free.some((p) => x >= p.x0 && x <= p.x1);
    const trimmed = out.map((p) => {
      let a = p.x0, b = p.x1;
      while (a <= b && !covered(a)) a += 1;
      while (b >= a && !covered(b)) b -= 1;
      return { ...p, x0: a, x1: b };
    }).filter((p) => p.x1 - p.x0 >= Li(8)).map((p) => ({ ...p, level: topOf(p.x0, p.x1) - 1 }));
    // (a joint whose wedge would still run into a lot's body - no gap wide enough on the lower
    // side - is no joint: the two become ONE deck at the higher level, the lower ground filled
    // or piered up to it. A body never lies across a wedge, so it always seats.)
    const wedgeHits = (A, B) => {
      const d = Math.abs(A.level - B.level);
      if (!d) return false;
      const w0 = B.level > A.level ? B.x0 : A.x1 - d, w1 = B.level > A.level ? B.x0 + d : A.x1;
      return keep.some(([l, r]) => w1 >= l && w0 <= r);
    };
    for (let i = 0; i + 1 < trimmed.length;) {
      const A = trimmed[i], B = trimmed[i + 1];
      if (B.x0 - A.x1 <= 1 && wedgeHits(A, B)) {
        A.x1 = B.x1; A.level = Math.min(A.level, B.level);
        trimmed.splice(i + 1, 1);
        if (i > 0) i -= 1;   // (the merged deck may now meet its left neighbour's wedge)
      } else i += 1;
    }
    // (a sliver at either END that carries no lot is no plate: the run's margin past its last
    // building - a 10-column deck 10 to 65 rows under its neighbour, a head wall's cliff for
    // nothing, the line bedded over its gallery's air: seeds 7 and 3)
    const holds = (p) => keep.some(([l, r]) => r >= p.x0 && l <= p.x1);
    while (trimmed.length > 1 && trimmed[0].x1 - trimmed[0].x0 < P.MIN_W && !holds(trimmed[0])) trimmed.shift();
    while (trimmed.length > 1 && trimmed[trimmed.length - 1].x1 - trimmed[trimmed.length - 1].x0 < P.MIN_W && !holds(trimmed[trimmed.length - 1])) trimmed.pop();
    return PW.PLATE_STEPS === false ? trimmed : stepMargins(world, trimmed, keep, topOf);
  }
  // THE PLATE FOLLOWS THE SLOPE (the user's 12-19, Checklist turn 308: 'when buildings generate over sloped
  // terrain, their plate foundations and cores can also spawn diagonally to match the slope of the natural
  // terrain instead of a horizontally flat foundation on mountains creating a cliff'). A building needs its
  // floor flat, so the deck under its body keeps one level - its OWN ground's highest, not the margin's - but
  // each END of a run, past its outermost body, is laid as STEPS down (or up) the land: STEP_W columns each,
  // each on its own highest ground and never more than STEP_H from the one before, joined by the compound's
  // 2-a-row wedges - a stepped deck at the land's gradient, its last step near the ground, where a flat deck
  // stood high over the falling slope (a cliff, or a bank heaped down it) or under a rising one (a face).
  // PW.PLATE_STEPS = false: one flat deck as before.
  const STEP_W = Li(14), STEP_H = Li(10);
  function stepMargins(world, ps, keep, topOf) {
    if (!ps.length || !keep || !keep.length) return ps;
    const out = ps.slice();
    for (const end of [-1, 1]) {
      const i = end < 0 ? 0 : out.length - 1, p = out[i];
      const bodies = keep.filter(([l, r]) => r >= p.x0 && l <= p.x1);
      if (!bodies.length) continue;
      // (the margin: from the piece's end to a little short of its outermost body)
      const inner = end < 0 ? Math.min(...bodies.map(([l]) => l)) - Li(4) : Math.max(...bodies.map(([, r]) => r)) + Li(4);
      const width = end < 0 ? inner - p.x0 : p.x1 - inner;
      if (width < STEP_W * 2) continue;
      const main = end < 0 ? { ...p, x0: inner + 1 } : { ...p, x1: inner - 1 };
      main.level = topOf(main.x0, main.x1) - 1;
      const steps = [];
      let cur = main.level;
      for (let k = 0; k * STEP_W < width; k += 1) {
        const a = end < 0 ? Math.max(p.x0, inner - (k + 1) * STEP_W + 1) : inner + k * STEP_W, b = end < 0 ? inner - k * STEP_W : Math.min(p.x1, inner + (k + 1) * STEP_W - 1);
        if (b - a < Li(4)) { if (steps.length) { const s = steps[steps.length - 1]; if (end < 0) s.x0 = a; else s.x1 = b; } else if (end < 0) main.x0 = a; else main.x1 = b; break; }
        const own = topOf(a, b) - 1;
        cur = Math.max(cur - STEP_H, Math.min(cur + STEP_H, own));
        steps.push({ x0: a, x1: b, level: cur, step: true });
      }
      // (all steps within a row of the deck: the land is level there, the old flat deck is right)
      if (steps.every((s) => Math.abs(s.level - main.level) <= Li(2))) continue;
      const repl = end < 0 ? [...steps.reverse(), main] : [main, ...steps];
      out.splice(i, 1, ...repl);
    }
    return out;
  }
  // Contiguous runs of plates: a WATER split (or any true hole) parts a span into separate
  // compounds - each gets its own record, head walls and edge ramps.
  function groupsOf(plates) {
    const groups = [];
    for (const p of plates) {
      const g = groups[groups.length - 1];
      if (g && p.x0 - g[g.length - 1].x1 <= 1 + Li(2)) g.push(p);
      else groups.push([p]);
    }
    return groups;
  }

  // ---- the canvas: the plate drawn as a real structure ----------------------------------------
  const TREAD = [152, 156, 150], TREAD_DARK = [118, 122, 118], SEAM = [86, 90, 88];
  const PIER_C = [124, 122, 116], WALL_C = [134, 132, 126], GALLERY_BACK = [40, 43, 46];
  const tone = (c, k) => [Math.min(255, c[0] * k) | 0, Math.min(255, c[1] * k) | 0, Math.min(255, c[2] * k) | 0];

  // ONE canvas per COMPOUND (PS's record spec): all its plates, with built RAMP JOINTS where
  // the inner head walls would have stood - a tread wedge at one row a column (inside every
  // vehicle grade), the galleries linked by a sealed duct through each joint. Head walls and
  // edge aprons only at the two OUTER ends.
  function compoundCanvas(world, plates) {
    const K = PW.buildingKit, ROLE = K.ROLE;
    const first = plates[0], last = plates[plates.length - 1];
    const span0 = first.x0 - P.EDGE_T, span1 = last.x1 + P.EDGE_T;
    const width = span1 - span0 + 1;
    let topLevel = Infinity, deepest = -Infinity;
    for (const p of plates) {
      topLevel = Math.min(topLevel, p.level);
      for (let x = p.x0; x <= p.x1; x += 1) deepest = Math.max(deepest, Math.min(world.groundTop[x], p.level + P.DEEP_MAX));
    }
    const top = topLevel - P.DECK_T + 1;
    const height = (deepest - top + 1) + Li(8);
    const c = K.createCanvas(width, height, deepest - top);
    c.meta = { type: 'plate', plate: true, plates: plates.map((p) => ({ ...p })) };
    c.joints = [];
    const ly = (y) => y - top;
    const lx = (x) => x - span0;
    const deckCol = (x, y, levelTop) => {
      const firstRow = y === levelTop;
      return firstRow ? (((x - span0) & 7) === 0 ? SEAM : (((x >> 2) + y) % 2 ? TREAD : TREAD_DARK)) : tone(TREAD_DARK, 0.8 - 0.06 * (y - levelTop));
    };
    // the deck SURFACE line across the whole compound: per plate its level; across a joint a
    // one-row-a-column wedge between the two levels
    const surf = new Int32Array(width).fill(0);
    for (const p of plates) for (let x = p.x0; x <= p.x1; x += 1) surf[lx(x)] = p.level;
    for (let i = 0; i + 1 < plates.length; i += 1) {
      const a = plates[i], b = plates[i + 1];
      const hi = Math.min(a.level, b.level), lo = Math.max(a.level, b.level);
      const d = lo - hi;
      if (d <= 0) continue;
      // the wedge descends from the higher deck onto the lower, one row a column, carved out
      // of the LOWER plate's start (the higher deck keeps its full span)
      const downhill = a.level === lo ? a : b;        // the lower plate
      const dir = downhill === b ? 1 : -1;            // which way the wedge runs into it
      const start = downhill === b ? b.x0 : a.x1;     // the boundary column on the lower side
      for (let k = 0; k < d; k += 1) {
        const x = start + dir * k;
        if (x < downhill.x0 || x > downhill.x1) break;
        surf[lx(x)] = hi + k + 1;
      }
      c.joints.push({ at: start, from: hi, to: lo, dir });
    }
    for (const p of plates) {
      for (let x = p.x0; x <= p.x1; x += 1) {
        const sTop = surf[lx(x)] - P.DECK_T + 1;      // this column's deck top row
        const gNat = Math.min(world.groundTop[x], p.level + P.DEEP_MAX);
        for (let y = sTop; y <= surf[lx(x)]; y += 1) K.solid(c, lx(x), ly(y), M.SLAB, deckCol(x, y, sTop), ROLE.SLAB);
        // under a joint wedge, fill down to the plate's own deck top (the wedge bears on it)
        for (let y = surf[lx(x)] + 1; y <= p.level; y += 1) K.solid(c, lx(x), ly(y), M.FILL, tone(PIER_C, 0.86), ROLE.WALL);
        // the gallery: full height below the PLATE level (not the wedge), carved by the stamp
        for (let y = p.level + 1; y <= p.level + P.GALLERY_H; y += 1) {
          K.back(c, lx(x), ly(y), tone(GALLERY_BACK, (((x + y) & 3) === 0 ? 1.25 : 1)));
        }
        const bodyTop = p.level + P.GALLERY_H + 1;
        if (gNat <= bodyTop) continue;
        const gap = gNat - bodyTop;
        if (gap <= P.SHALLOW) {
          for (let y = bodyTop; y < gNat; y += 1) K.solid(c, lx(x), ly(y), M.FILL, tone(PIER_C, 0.9 - 0.04 * ((y - bodyTop) % 6)), ROLE.WALL);
        } else {
          const ph = (x - p.x0) % (P.PIER_W + P.BAY_W);
          if (ph < P.PIER_W) for (let y = bodyTop; y < gNat; y += 1) K.solid(c, lx(x), ly(y), M.CONCRETE, tone(PIER_C, ph === 0 || ph === P.PIER_W - 1 ? 0.82 : 1), ROLE.FRAME);
        }
      }
    }
    // the gallery LINK at each joint: a sealed duct joining the two galleries, two columns wide
    for (const j of c.joints) {
      const yTop = Math.min(j.from, j.to) + 1, yBot = Math.max(j.from, j.to) + P.GALLERY_H;
      for (const x of [j.at, j.at + j.dir]) {
        for (let y = yTop; y <= yBot; y += 1) {
          if (c.mat[ly(y) * width + lx(x)]) K.clear(c, lx(x), ly(y));
          K.back(c, lx(x), ly(y), tone(GALLERY_BACK, 1.15));
        }
      }
      j.duct = { x0: Math.min(j.at, j.at + j.dir), x1: Math.max(j.at, j.at + j.dir), y0: yTop, y1: yBot };
    }
    // head walls at the two OUTER ends only
    for (const [edge, dir, level] of [[first.x0, -1, first.level], [last.x1, 1, last.level]]) {
      for (let t = 1; t <= P.EDGE_T; t += 1) {
        const x = edge + dir * t;
        const gNat = Math.min(world.groundTop[Math.max(2, Math.min(world.width - 3, x))], deepest);
        for (let y = level - P.DECK_T + 1; y < gNat; y += 1) K.solid(c, lx(x), ly(y), M.CONCRETE, tone(WALL_C, t === 1 ? 1.08 : 1 - t * 0.04), ROLE.WALL);
      }
    }
    c.body = { left: 0, right: width - 1, top: 0, bottom: c.ground };
    return c;
  }

  // ---- build: ONE compound - canvas -> stamp -> record; outer edge ramps; galleries sealed ----
  // The ground raised under a standing man raises HIM: after any plate work fills cells, a trooper
  // whose body is no longer clear stands on the new surface (the first clear row over him). PS's
  // fill trace (12-13 round 2, s11): deck stamps, ramps, saddles and take-up refills laid DECK,
  // FOUNDATION, CONCRETE and soil into 19 standing men by minute 20 - hard matter a buried man
  // cannot dig (pw-troops' DIG_HARD), so they stood entombed for good. (A man in a building's
  // back grid stands on its floors, not on the middle's ground: left be.)
  function liftMen(world, x0, x1) {
    const T = PW.troops;
    if (!T || !T.clear) return 0;
    let n = 0;
    for (const t of world.troops || []) {
      if (t.dead || t.inside || t.x < x0 - T.HALF || t.x > x1 + T.HALF) continue;
      const h = T.heightOf ? T.heightOf(t) : T.HEIGHT;
      if (T.clear(world, t.x, t.y, h)) continue;
      for (let k = 1; k <= Li(260) && t.y - k > h + 2; k += 1) {
        if (!T.clear(world, t.x, t.y - k, h)) continue;
        t.y -= k; t.vy = 0; t.onGround = true; t.fallFrom = t.y; t.buried = false;
        n += 1;
        break;
      }
    }
    return n;
  }
  // A drop between two decks too tall for any bank to fit on the lower one gets a LADDERWAY
  // against the higher one's face instead (N37's kind: troops climb, hulls cannot - and no hull
  // crosses such a drop anyway). Open air only, never inside a building's body (the user's 12-12
  // lifts-only rule for buildings). Returns the cells flagged.
  function ladderUp(world, x, yTop, yBot) {
    if (x < 3 || x > world.width - 4) return 0;
    const inBody = (yy) => (world.buildings || []).some((b2) => b2 && b2.body && !b2.dismantled && !b2.takenUp && !b2.plate && x >= b2.body.left && x <= b2.body.right && yy >= b2.body.top && yy <= (b2.ground ?? b2.body.bottom));
    let n = 0;
    for (let y = Math.max(3, yTop); y <= Math.min(world.height - 4, yBot); y += 1) {
      if ((PW.get(world, x, y) & 63) === M.AIR && !inBody(y)) { PW.setFlag(world, x, y, PW.FLAG.LADDER); n += 1; }
    }
    // (and WIDE where there is air beside it, as the side roads' ladders are: a man on a ladder spans his
    // column and the one beside it, and a one-column ladder down a rock face held no one - s3's left army,
    // 114 men at the top of plate #76's east ladder at 3178 from minute 20, 'no way' to the slope below;
    // WGM's reach trace 12-18. Air only, never in a building's body: the no-ladders belt holds.)
    if (n) {
      for (const nx of [x - 1, x + 1]) {
        if (nx < 3 || nx > world.width - 4) continue;
        for (let y = Math.max(3, yTop); y <= Math.min(world.height - 4, yBot); y += 1) {
          if ((PW.get(world, nx, y) & 63) !== M.AIR) continue;
          if ((world.buildings || []).some((b2) => b2 && b2.body && !b2.dismantled && !b2.takenUp && !b2.plate && nx >= b2.body.left && nx <= b2.body.right && y >= b2.body.top && y <= (b2.ground ?? b2.body.bottom))) continue;
          PW.setFlag(world, nx, y, PW.FLAG.LADDER);
        }
      }
    }
    return n;
  }
  // The soil a plate's own banks lay (edge ramps, saddles, regrades), kept on its record so its
  // take-up lifts them with it: they are unowned ground, and left behind each one read as the
  // natural line for the next plate on the spot - s3's lots, re-seated by every level-up, sat 2-4
  // rows higher each time and the town stood on 90 rows of its own leftover banks by minute 15.
  function laidFill(record, x, y) { (record.fills || (record.fills = [])).push(x, y); }
  // A stepped FOUNDATION wedge on a LOWER deck climbing to higher ground at its edge (2 rows a
  // column - under what a tank climbs): from the junction column jx, stepping INTO the deck by
  // stepIn, from row topLv down to the deck at lowLv. Air only, never into a gallery, never
  // through anyone else's works; owned by ownerId, so it lifts with that deck.
  function wedgeUp(world, ownerId, jx, stepIn, topLv, lowLv) {
    const Q = { quiet: true };
    let laid = 0;
    for (let k = 0; ; k += 1) {
      const top = topLv + Math.ceil(k * 2);
      if (top >= lowLv) break;
      const x = jx + stepIn * k;
      if (x < 3 || x > world.width - 4) break;
      for (let y = top; y < lowLv; y += 1) {
        const o = PW.getOwner(world, x, y);
        if (o && o !== ownerId) break;                     // (a seated building's wall: stop)
        if (!o && (PW.get(world, x, y) & 63) !== M.AIR) break;   // (never cut standing ground)
        if (PW.getFlags(world, x, y) & PW.FLAG.HOLLOW) break;    // (never into a gallery)
        // (its own wedge already there is no new work: re-laid and counted every sweep, s11's #124 told its
        // ledger 'uphill 43 wedge' each minute and lifted its men each time, the step outside unchanged)
        if (o === ownerId && (PW.get(world, x, y) & 63) === M.FOUNDATION) continue;
        PW.set(world, x, y, M.FOUNDATION, Q);
        PW.setLayer(world, 'paint', x, y, PW.abgr(118, 116, 110));
        PW.setOwner(world, x, y, ownerId);
        laid += 1;
      }
      PW.refreshGroundTop(world, x);
    }
    return laid;
  }
  // (the wedge only where ALL of it can be laid: in open air or the deck's own cells. wedgeUp stops a
  // column at a building's cell and goes on to the next, so a wedge across a seated building laid
  // its foundation down onto the roof and left a cliff where it ended - s7's sunken #120, 12-14)
  function wedgeFits(world, ownerId, jx, stepIn, topLv, lowLv) {
    for (let k = 0; ; k += 1) {
      const top = topLv + Math.ceil(k * 2);
      if (top >= lowLv) return true;
      const x = jx + stepIn * k;
      if (x < 3 || x > world.width - 4) return false;
      for (let y = top; y < lowLv; y += 1) {
        const o = PW.getOwner(world, x, y);
        if (o && o !== ownerId) return false;
        if (!o && (PW.get(world, x, y) & 63) !== M.AIR) return false;
        if (PW.getFlags(world, x, y) & PW.FLAG.HOLLOW) return false;
      }
    }
  }
  // A ladderway up a high face at a deck's edge: in the first column from the edge INTO the deck
  // (stepIn) that is open air from the deck's walking row up past the land's top - the climb from
  // the deck onto the higher ground. (Flagged in the land's own column outside the edge, the old
  // ladder only ever marked a few cells over the hilltop and never reached the deck: s7's sunken
  // plates #107 and #120 had no way down, 12-14.)
  function faceLadder(world, edge, stepIn, upTop, level) {
    const walk = level - P.DECK_T, top = upTop - Li(6);
    for (let k = 0; k <= P.EDGE_T + Li(6); k += 1) {
      const x = edge + stepIn * k;
      if (x < 3 || x > world.width - 4) return 0;
      let open = true;
      for (let y = Math.max(3, upTop); y <= walk && open; y += 1) if ((PW.get(world, x, y) & 63) !== M.AIR) open = false;
      if (open) return ladderUp(world, x, top, walk);
    }
    return 0;
  }
  // (a bank between two decks may take at most this share of the lower deck's own run - PS's s3
  // find, 12-13: an uncapped 2-a-column wedge for a 158-row drop ran 79 columns over a 74-column
  // farm deck and buried the farm whole, every plan ending at its foot)
  const BANK_SHARE = 1 / 3;
  // (the STEEP banks' grade - the fallback edge ramp, regrade's re-banks, bridgeTo's - rows a column.
  // It was 2.5, meant as 'under what a tank climbs' (MAX_SLOPE 70: 2.75 a column), but laid in whole
  // cells a 2.5 bank steps 2,3,2,3 and pw-tank reads its 3-row columns as faces: PW.tanks.drivable
  // stopped 'too steep' on s3's #39 bank at 3253, 12-16. At 2 every column is under the climb.)
  const BANK_GRADE = 2;
  // (a FARM'S FIELD is no bank's ground - fields and roads never share ground, the lane bank's rule, and a
  // plate's banks are the same made ground: s3's right capital's plates #42/#43 banked 14 rows of soil over
  // farm #24's crops, and two farms of every world stood buried by minute 6, 12-19. Its tilled rows and the
  // crop rows over them carry FIELD)
  // (a MILITARY city's plates bank over a field all the same - military before population, the user's 12-17 overlap
  // ruling: refused there, a base's mast lot met an unbanked face by its farm and edgeTrouble refused it, the
  // base left towerless, s7's pw-mil-base)
  const fieldAt = (world, x, rec) => { if (PW.BANK_OVER_FIELDS || (rec && rec.overFields)) return false; const g = world.groundTop[x]; for (let y = Math.max(2, g - Li(30)); y <= Math.min(world.height - 2, g + Li(3)); y += 1) if (PW.getFlags(world, x, y) & PW.FLAG.FIELD) return true; return false; };
  function build(world, platesIn, opts = {}) {
    let plates = Array.isArray(platesIn) ? platesIn : [platesIn];
    if (!plates.length) return null;
    // a non-contiguous span builds one compound PER contiguous group
    const groups = groupsOf(plates);
    if (groups.length > 1) return groups.map((g2) => build(world, g2, opts)).flat();
    // (each deck on the ground as it stands NOW: a compound built before it in the same span ramps
    // its edge out over these columns - Large seed 3, a mountain post's pieces 4 columns apart,
    // the ramp left the next deck 24 rows under the ground and its canvas a negative height)
    plates = groups[0].map((p) => {
      let t = Infinity;
      for (let x = p.x0; x <= p.x1; x += 1) t = Math.min(t, world.groundTop[x]);
      return t - 1 < p.level ? { ...p, level: t - 1 } : p;
    });
    const Q = { quiet: true };
    const id = world.buildings.length + 1;
    const c = compoundCanvas(world, plates);
    const first = plates[0], last = plates[plates.length - 1];
    const worldX = first.x0 - P.EDGE_T;
    // (the natural line under the works, kept for TAKE-UP: the ground is restored to it)
    const natural = [];
    // (the ground itself: the first unowned terrain cell down from the top - over a neighbour's works
    // groundTop reads their roof, deck or bank, and a take-up refilled soil up to it: a pillar of
    // earth as tall as a tower's floor stood where a lot was re-seated, the hulls' way shut - the
    // grown capital, Large seed 7)
    for (let x = worldX; x < worldX + c.width; x += 1) {
      const cx = Math.max(0, Math.min(world.width - 1, x));
      let y = world.groundTop[cx];
      while (y < world.height - 3 && !(PW.mat.terrain[PW.get(world, cx, y) & 63] && !PW.getOwner(world, cx, y))) y += 1;
      natural.push(y);
    }
    const topLevel = Math.min(...plates.map((p) => p.level));
    const groundY = (topLevel - P.DECK_T + 1) + c.ground;      // canvas.ground's world row
    // THE USER'S 12-12 RULE: a plate is engineered MIDDLE-layer ground, like a road - whatever
    // the layers switch says. Buildings ride the back grid; the deck they stand on is the land's.
    // THE PLATE GROWS (the user's 12-18, turn 267; behind PW.PLATE_GROW): not one cell of it is stamped
    // now - the record is its blueprint. The building seated on it brings its core (seat's gift), the
    // plate's first cells are laid beside that core (seedAround), and the crews grow the rest out of
    // them, replacing the dirt (pw-repair); growStep finishes it - gallery seal, ramps, saddles - once
    // it all stands, and only then does the building over it rise.
    const growing = !!(opts.grow && PW.PLATE_GROW);
    const stamp = growing ? { x: worldX, y: groundY - c.ground, width: c.width, height: c.height, canvas: c }
      : PW.stampBuilding(world, c, worldX, groundY, { owner: id, grid: world, ignoreDoors: true });
    const record = PW.buildingRecord(world, stamp, {
      id, type: 'plate', plate: true, level: 1,
      plates: c.meta.plates, joints: c.joints, natural, naturalX: worldX, overFields: !!opts.overFields,
      works: [first.x0 - P.EDGE_T, last.x1 + P.EDGE_T],
      // (no side, no faction: gatesOf skips it, vision takes no eye, hulls never ghost or ram)
    });
    world.buildings[id - 1] = record;
    if (growing) {
      record.plateGrow = { done: false, at: world.tick || 0 };
      record.buildFree = true;   // (the lot's price pays its ground as it pays a newborn's body - N73)
      FINISH.set(record, { plates, c, worldX, groundY, topLevel, id });
      return [record];
    }
    finishBuild(world, record, plates, c, worldX, groundY, topLevel, id);
    return [record];
  }
  // (what a plate's stamp is followed by - the ladder belt, the gallery seal, the outer ramps, the saddles
  // to its neighbours, the stability's look and the lift of anyone the work filled over: at once for a
  // stamped plate, at the end of its growth for a grown one)
  const FINISH = new WeakMap();
  function finishBuild(world, record, plates, c, worldX, groundY, topLevel, id) {
    const Q = { quiet: true };
    const first = plates[0], last = plates[plates.length - 1];
    // (a ladderway an older face or a bridge end flagged where this plate now stands is its no more -
    // the user's 12-12 belt: no ladder inside any record's body)
    // (above the land's own surface only: a mine's shaft ladders under it are the miners' - N37)
    const S0 = world.surface0 || world.groundTop;
    if (record.body) for (let y = record.body.top; y <= record.body.bottom; y += 1) for (let x = record.body.left; x <= record.body.right; x += 1) {
      if (y < S0[x] && (PW.getFlags(world, x, y) & PW.FLAG.LADDER)) PW.setFlag(world, x, y, PW.FLAG.LADDER, false);
    }
    // the galleries' seal, plate by plate, plus every joint's duct: HOLLOW on the plate-owned
    // air (lineAt-undiggable; the lanes' and roots' run)
    const seal = (x, y) => {
      if ((PW.get(world, x, y) & 63) !== M.AIR) return;
      if (PW.getOwner(world, x, y) !== id) return;
      PW.setFlag(world, x, y, PW.FLAG.HOLLOW, true);
    };
    for (const p of plates) {
      for (let x = p.x0; x <= p.x1; x += 1) {
        for (let y = p.level + 1; y <= p.level + P.GALLERY_H; y += 1) seal(x, y);
        PW.refreshGroundTop(world, x);
      }
    }
    for (const j of c.joints) {
      if (!j.duct) continue;
      for (let x = j.duct.x0; x <= j.duct.x1; x += 1) for (let y = j.duct.y0; y <= j.duct.y1; y += 1) seal(x, y);
    }
    // (the back-grid foundation block is GONE with the user's 12-12 plates ruling: the plate
    // stamps into the middle in every mode now, so it stands in the ground itself - the old
    // flag-off physics, PS's urbanised-ground judging and all)
    // the OUTER edge ramps: natural ground combed to each end's deck at RAMP_GRADE
    for (const [edge, dir, level] of [[first.x0 - P.EDGE_T, -1, first.level], [last.x1 + P.EDGE_T, 1, last.level]]) {
      // (the ramp is built only if its whole run MEETS the land - within reach, before water or
      // anyone's cells. Over a drop to a lake it would bank soil out to the shore and stop there
      // in a sheer face, the cliff the user rules out; the plate's head wall is the edge instead)
      // (a supply line's casing at the surface is ground the ramp banks over, not anyone's works:
      // read as a building's, it refused every ramp in a grown capital where the line runs
      // shallow between the lots - a head wall's step at each lot's end, hulls stopped, pw-vehicle)
      const works = (x, y) => { const o = PW.getOwner(world, x, y); return o > 0 && o < 60000; };
      // (the user's 12-12 rule, behind the layers switch: if the gentle grade finds no land in
      // reach - a grown town's cliffs - a STEEPER stepped bank goes instead, still under what
      // a tank climbs; the live game keeps the one gentle grade it always had)
      const grades = PW.BACK_GRID ? [P.RAMP_GRADE, BANK_GRADE] : [P.RAMP_GRADE];
      let grade = 0, why = '';
      for (const tryGrade of grades) {
        for (let k = 1; k < Li(200); k += 1) {
          const x = edge + dir * k;
          if (x < 3 || x > world.width - 4) { why = `g${tryGrade}:world-edge@${x}`; break; }
          const g = world.groundTop[x], want = Math.round(level - 1 + k * tryGrade);
          if ((PW.get(world, x, g) & 63) === M.WATER) { why = `g${tryGrade}:water@${x}`; break; }
          if (fieldAt(world, x, record)) { why = `g${tryGrade}:field@${x}`; break; }
          if (works(x, g)) { why = `g${tryGrade}:works@${x}(o${PW.getOwner(world, x, g)})`; break; }
          if (g <= want + 1) { grade = tryGrade; break; }
          if (k === Li(200) - 1) why = `g${tryGrade}:no-land-in-${Li(200)}`;
        }
        if (grade) break;
      }
      // (the ramp's verdicts, kept on the record - the playtest's cliff hunt reads them;
      // pipes.tapWhy's pattern, 12-13)
      (record.rampWhy = record.rampWhy || []).push(`${dir < 0 ? 'L' : 'R'}@${edge}:${grade ? `laid g${grade}` : why || 'refused'}`);
      if (!grade) continue;
      let want = level - 1;
      // (from INSIDE the edge band outward, BEHIND THE SWITCH: the stamp's boundary carve can
      // leave an unowned NOTCH at the works' very edge - ground read below the deck in a one-
      // to-four column trench, the user's 12-12 cliff screenshots - and the band columns fill
      // level first. The live game keeps its k=1 start, byte for byte.)
      for (let k = PW.BACK_GRID ? -(P.EDGE_T + Li(4)) : 1; k < Li(200); k += 1) {
        const x = edge + dir * k;
        if (x < 3 || x > world.width - 4) { if (k <= 0) continue; break; }
        PW.refreshGroundTop(world, x);
        const g = world.groundTop[x];
        want = Math.round(level - 1 + Math.max(0, k) * grade);
        if (g <= want + 1) { if (k <= 0) continue; break; }      // the land meets the ramp (or stands above)
        let filled = false;
        for (let y = want; y < g; y += 1) {
          if ((PW.get(world, x, y) & 63) === M.WATER) { filled = false; break; }
          // (under the flag a ramp BANKS OVER a line's open carved trench at the surface - the
          // 12-12 cliff between a capital's deck and its street was exactly that; a tunnel's
          // own flag still stops the fill, and the live game still breaks on CARVED as ever)
          if (works(x, y) || (PW.getFlags(world, x, y) & (PW.BACK_GRID ? PW.FLAG.TUNNEL : (PW.FLAG.TUNNEL | PW.FLAG.CARVED)))) break;
          // (the line's own cells stay as laid - and under the flag a COLUMN of them is passed,
          // not a stop: a riser's reserved slot at a plate's edge aborted the whole ramp)
          if (PW.getOwner(world, x, y)) { if (PW.BACK_GRID) filled = true; continue; }
          PW.set(world, x, y, (y - want < Li(2) ? M.GRASS : M.SOIL) | ((PW.hash2(x, y) & 3) << 6), Q);
          laidFill(record, x, y);
          filled = true;
        }
        if (!filled) { if (k <= 0) continue; break; }   // (a solid band column is no stop - the notch may sit beside it)
        PW.refreshGroundTop(world, x);
        if (world.surface0) world.surface0[x] = world.groundTop[x];
      }
      // (the user's 12-12 rule, behind the switch: a LINE'S RISER stands in a narrow slot at
      // some works' edges - a few columns of the line's own reserved air the fill may not
      // touch, a pit no unit crosses. The deck throws a FOUNDATION BRIDGE over it at its own
      // level, works to land; the riser below stays as laid and serviceable.)
      if (PW.BACK_GRID) {
        let span = 0;
        while (span < Li(10)) {
          const x = edge + dir * (span + 1);
          if (x < 3 || x > world.width - 4) break;
          PW.refreshGroundTop(world, x);
          if (world.groundTop[x] > level + Li(10)) span += 1; else break;
        }
        const landX = edge + dir * (span + 1);
        if (span > 0 && span < Li(10) && Math.abs(world.groundTop[landX] - level) <= Li(12)) {
          for (let j = 0; j <= span + 1; j += 1) {
            const x = edge + dir * j;
            for (const y of [level, level + 1]) {
              // (a LINE'S reserved AIR yields to the bridge - its riser's SOLID cells never do)
              const o = PW.getOwner(world, x, y);
              if ((o && o < 60000) || (PW.get(world, x, y) & 63) !== M.AIR) continue;
              PW.set(world, x, y, M.FOUNDATION, Q);
              PW.setLayer(world, 'paint', x, y, PW.abgr(118, 116, 110));
              PW.setOwner(world, x, y, id);
            }
            PW.refreshGroundTop(world, x);
          }
        }
      }
    }
    // THE USER'S 12-12 RULE, part two: the plates of one town CONNECT. Where another compound's
    // deck stands within reach of an end, the gap between the two edges is combed to a walkable
    // saddle - down from each deck at RAMP_GRADE, FILL ONLY, nature never cut - so units and
    // hulls cross plate to plate instead of meeting a head wall's cliff. (Behind the layers
    // switch with the rest of the redesign; the live game keeps today's lone outer ramps.)
    if (PW.BACK_GRID) for (const [edge, dir, level] of [[first.x0 - P.EDGE_T, -1, first.level], [last.x1 + P.EDGE_T, 1, last.level]]) {
      let other = null, oEdge = 0, oLevel = 0;
      for (const ob of world.buildings) {
        if (!ob || !ob.plate || ob.id === id || ob.takenUp || ob.dismantled || !ob.works || !ob.plates || !ob.plates.length) continue;
        if (ob.plateGrow && !ob.plateGrow.done) continue;   // (a neighbour still growing saddles to this one when it is done)
        const [w0, w1] = ob.works;
        // (a REPLATED town's compounds can overlap by a band - the Li(24) slack still pairs them)
        if (dir < 0 && w1 <= edge + Li(24) && edge - w1 < Li(220) && (!other || w1 > oEdge)) { other = ob; oEdge = w1; oLevel = ob.plates[ob.plates.length - 1].level; }
        if (dir > 0 && w0 >= edge - Li(24) && w0 - edge < Li(220) && (!other || w0 < oEdge)) { other = ob; oEdge = w0; oLevel = ob.plates[0].level; }
      }
      if (!other) continue;
      const gapW = Math.abs(oEdge - edge), dLv = Math.abs(level - oLevel);
      // (a WIDER gap whose ground stands well over the lower deck is the higher deck's own land:
      // the saddle comb fills only down from the decks and left the lower deck's edge a 21-23
      // row cliff up to it - s11's plate 75, 26 under its neighbour across 22 columns, 12-13.
      // The lower deck gets its wedge there too, climbing to that ground, not over it.)
      const lowIsMine0 = level > oLevel, lowEdge = lowIsMine0 ? edge : oEdge, outOfLow = lowIsMine0 ? dir : -dir;
      let gapTop = Infinity;
      for (let k = 2; k <= Li(8); k += 1) { const gx = lowEdge + outOfLow * k; if (gx > 2 && gx < world.width - 3) gapTop = Math.min(gapTop, world.groundTop[gx]); }
      const cliffGap = gapW >= Li(40) && Number.isFinite(gapTop) && gapTop < Math.max(level, oLevel) - Li(8);
      if ((gapW < Li(40) || cliffGap) && dLv > Li(8)) {
        // ABUTTING decks at different heights (a replated town's benches): a stepped
        // FOUNDATION wedge on the LOWER deck climbs to the higher at 2 rows a column -
        // under what a tank climbs - so the junction is a step run, not a head wall.
        const lowIsMine = level > oLevel;                      // (bigger y = the lower deck)
        const lowLv = Math.max(level, oLevel), highLv = cliffGap ? Math.max(Math.min(level, oLevel), gapTop) : Math.min(level, oLevel);
        const stepIn = lowIsMine ? -dir : dir;                 // from the junction onto the lower deck
        const jx = lowIsMine ? edge : oEdge;
        const ownerId = lowIsMine ? id : other.id;
        const lowDeck = lowIsMine ? (dir < 0 ? first : last) : (dir < 0 ? other.plates[other.plates.length - 1] : other.plates[0]);
        if ((lowLv - highLv) / 2 > (lowDeck.x1 - lowDeck.x0) * BANK_SHARE) {
          // too tall a drop for a wedge on this deck: a ladderway up the higher deck's face, its
          // top over that deck's walking row, its foot on whatever ground lies below it
          const lx = (lowIsMine ? oEdge : edge) + stepIn;
          PW.refreshGroundTop(world, Math.max(3, Math.min(world.width - 4, lx)));
          if (ladderUp(world, lx, highLv - P.DECK_T - Li(6), world.groundTop[Math.max(3, Math.min(world.width - 4, lx))] - 1)) (record.rampWhy = record.rampWhy || []).push(`${dir < 0 ? 'L' : 'R'}@${jx}:ladder d${dLv}`);
          continue;
        }
        wedgeUp(world, ownerId, jx, stepIn, highLv, lowLv);
        continue;
      }
      const foreign = (x, y) => { const o = PW.getOwner(world, x, y); return o > 0 && o < 60000 && o !== id && o !== other.id; };
      const lo = Math.min(edge, oEdge) + 1, hi = Math.max(edge, oEdge) - 1;
      // (where the two gentle lines cannot MEET across the gap - the decks further apart in height than the
      // gap carries at RAMP_GRADE - the saddle is ONE straight line deck to deck, at the hulls' grade or under:
      // the higher deck's line alone stopped short over the gap and left the lower deck's edge a cliff up to
      // it - s7's #79, 55 under #76 across 42 columns, its saddle 39 over its deck and a ladder there, WGM's
      // slope-site probe 12-18)
      const meet = dLv <= gapW * P.RAMP_GRADE;
      const straight = !meet && gapW > 0 && dLv / gapW <= BANK_GRADE;
      for (let x = lo; x <= hi; x += 1) {
        if (x < 3 || x > world.width - 4) continue;
        const kA = Math.abs(x - edge), kB = Math.abs(x - oEdge);
        // (the saddle: the higher of the two decks' ramp lines - down from each at the grade)
        const want = straight ? Math.round(level - 1 + (oLevel - level) * (kA / gapW))
          : Math.round(Math.min(level - 1 + kA * P.RAMP_GRADE, oLevel - 1 + kB * P.RAMP_GRADE));
        PW.refreshGroundTop(world, x);
        const g = world.groundTop[x];
        if (g <= want + 1) continue;      // nature (or the other end's ramp) already carries it
        for (let y = want; y < g; y += 1) {
          if ((PW.get(world, x, y) & 63) === M.WATER || fieldAt(world, x, record)) break;   // never bank into water, nor over a farm's field
          if (foreign(x, y) || (PW.getFlags(world, x, y) & PW.FLAG.TUNNEL)) break;   // (the comb banks over carved surface trenches too - flag-on only code)
          if (PW.getOwner(world, x, y)) continue;   // (own and neighbour cells stay as laid)
          PW.set(world, x, y, (y - want < Li(2) ? M.GRASS : M.SOIL) | ((PW.hash2(x, y) & 3) << 6), Q);
          laidFill(record, x, y);
        }
        PW.refreshGroundTop(world, x);
        if (world.surface0) world.surface0[x] = world.groundTop[x];
      }
    }
    if (world.stability && world.stability.disturb) {
      world.stability.disturb(Math.max(2, first.x0 - P.EDGE_T - Li(8)), Math.max(2, topLevel - P.DECK_T - Li(8)),
        Math.min(world.width - 3, last.x1 + P.EDGE_T + Li(8)), Math.min(world.height - 3, groundY + Li(10)));
    }
    // (the ramps reach Li(200) out, the saddles Li(220): every man the work may have filled over)
    liftMen(world, first.x0 - P.EDGE_T - Li(230), last.x1 + P.EDGE_T + Li(230));
  }

  // ---- seat: a building stamped ONTO a plate's deck --------------------------------------------
  // The deck's top row is the building's ground row (the floors stamp straight onto the flat);
  // the building's body must lie on ONE level (never across a joint's wedge). The core vaults
  // hang down into the gallery and body as they hang into ground anywhere - their cells are the
  // building's, the rest of the gallery stays the plate's, sealed. Returns the record, or null
  // with a reason when the lot does not fit a level.
  function deckRow(plate) { return plate.level - P.DECK_T + 1; }
  function levelUnder(record, x0, x1) {
    const ps = record && record.plates;
    if (!ps) return null;
    return ps.find((p) => x0 >= p.x0 && x1 <= p.x1) || null;
  }
  function seat(world, record, canvas, worldX, info = {}) {
    const body = canvas.body || { left: 0, right: canvas.width - 1 };
    const bx0 = worldX + body.left, bx1 = worldX + body.right;
    const plate = levelUnder(record, bx0, bx1);
    if (!plate) return { record: null, why: `the body ${bx0}..${bx1} lies on no single plate level` };
    // (never onto a joint's wedge: its columns slope)
    for (const j of record.joints || []) {
      const w0 = Math.min(j.at, j.at + j.dir * Math.abs(j.to - j.from)), w1 = Math.max(j.at, j.at + j.dir * Math.abs(j.to - j.from));
      if (bx1 >= w0 && bx0 <= w1) return { record: null, why: `the body crosses the joint at ${j.at}` };
    }
    // (runtime growth passes the lot's reserved id and grows: only the gift - the cores - is
    // stamped and the crews raise the body, as on any runtime seat)
    const id = info.id || world.buildings.length + 1;
    const groundY = deckRow(plate);
    const stamp = info.grow && PW.foundations && PW.foundations.stampGift
      ? PW.foundations.stampGift(world, canvas, worldX, groundY, id)
      : PW.stampBuilding(world, canvas, worldX, groundY, { owner: id });
    const { grow, ...rest } = info;
    void grow;
    const rec = PW.buildingRecord(world, stamp, { ...rest, id, onPlate: record.id });
    world.buildings[id - 1] = rec;
    // (the building's own cells are no gallery: the seal stays on the plate's air only. Left on a
    // core vault hung into the band, its open cells were bore - a gas wall to a round - and a shot
    // down the vault stopped short of the core, Large seed 3, pw-shots)
    const oy = groundY - canvas.ground;
    for (let y = 0; y < canvas.height; y += 1) {
      const wy = oy + y;
      if (wy < 0 || wy >= world.height) continue;
      for (let x = 0; x < canvas.width; x += 1) {
        const wx = worldX + x, i = y * canvas.width + x;
        if (wx < 0 || wx >= world.width || !(canvas.mat[i] || canvas.back[i])) continue;
        if (PW.getFlags(world, wx, wy) & PW.FLAG.HOLLOW) PW.setFlag(world, wx, wy, PW.FLAG.HOLLOW, false);
      }
    }
    for (let x = worldX; x < worldX + canvas.width; x += 1) PW.refreshGroundTop(world, x);
    return { record: rec, why: null };
  }
  // A building erased off a compound's deck gives the gallery band under it back to the plate,
  // sealed again (its cells there were its own, unsealed, while it stood).
  function reseal(world, record, x0, x1) {
    if (!record || !record.plate || record.takenUp) return;
    for (const p of record.plates || []) {
      for (let x = Math.max(x0, p.x0); x <= Math.min(x1, p.x1); x += 1) {
        for (let y = p.level + 1; y <= p.level + P.GALLERY_H; y += 1) {
          if ((PW.get(world, x, y) & 63) !== M.AIR || PW.getOwner(world, x, y)) continue;
          PW.setOwner(world, x, y, record.id);
          PW.setFlag(world, x, y, PW.FLAG.HOLLOW, true);
        }
      }
    }
  }

  // ---- take-up: a compound's plate lifted as a unit, the ground restored beneath ---------------
  // (a re-seat or a fallen compound: PS's note - restore the ground, or the plate leaves a pit
  // and the faces bring back the loose skin.) Refused while any building still stands on it.
  // (12-13, THE PLAYTEST'S HEADLINE FIX: a MID-RUN plate seats beside a STANDING one - gen's
  // joints only pair plates planned together, so the boundary grew a head-wall cliff no tank
  // takes (80 and 103 rows on s7's right belt at x14986) and the AI's whole army jammed against
  // its own town. The late plate BRIDGES to each standing neighbour: a stepped bank at the
  // fallback grade, laid from the LOWER deck's edge up against the higher one, owned by the
  // LOWER record - the joint's effect without re-carving a deck that already bears a building.
  // Never over water, a tunnel, or anyone else's cells; groundTop re-read per column.)
  function bridgeTo(world, record) {
    if (!record || !record.plates || !record.plates.length) return 0;
    const GRADE = BANK_GRADE, LEDGE = Li(21);
    let banked = 0;
    for (const other of world.buildings || []) {
      if (!other || !other.plate || other.id === record.id || other.takenUp || other.dismantled || !other.plates || !other.plates.length) continue;
      if (other.plateGrow && !other.plateGrow.done) continue;   // (a neighbour still growing: it bridges to this one when it is done)
      for (const dir of [-1, 1]) {
        const mine = dir < 0 ? record.plates[0] : record.plates[record.plates.length - 1];
        const theirs = dir < 0 ? other.plates[other.plates.length - 1] : other.plates[0];
        const gap = dir < 0 ? mine.x0 - theirs.x1 : theirs.x0 - mine.x1;
        if (gap < -Li(4) || gap > Li(20)) continue;
        const d = Math.abs(mine.level - theirs.level);
        if (d <= LEDGE) continue;
        // (bigger y = lower deck; the bank climbs from the lower deck's edge toward the higher)
        const lowMine = mine.level > theirs.level;
        const low = lowMine ? mine : theirs, high = lowMine ? theirs : mine;
        const lowRec = lowMine ? record : other;
        const boundary = dir < 0 === lowMine ? low.x0 : low.x1;   // (the lower deck's edge facing the gap)
        const into = dir < 0 === lowMine ? 1 : -1;                // (the bank runs INTO the lower deck)
        const cols = Math.ceil(d / GRADE) + Li(4);
        if (cols - Math.abs(gap) > (low.x1 - low.x0) * BANK_SHARE) {
          // (too tall for a bank on the lower deck: the ladderway instead, as build's wedge does)
          const lx = boundary - into * Math.abs(gap) + into;   // (against the higher deck's face, the gap side)
          PW.refreshGroundTop(world, Math.max(3, Math.min(world.width - 4, lx)));
          if (ladderUp(world, lx, high.level - P.DECK_T - Li(6), world.groundTop[Math.max(3, Math.min(world.width - 4, lx))] - 1)) { banked += 1; (lowRec.rampWhy = lowRec.rampWhy || []).push(`@${boundary}:ladder d${d}`); }
          continue;
        }
        let laid = 0;
        for (let k = 0; k < cols; k += 1) {
          // (the gap's columns first - from the high side's edge to the lower deck's - then on
          // INTO the lower deck as the bank descends)
          const col = k <= Math.abs(gap) ? boundary - into * (Math.abs(gap) - k) : boundary + into * (k - Math.abs(gap));
          if (col < 3 || col > world.width - 4) break;
          const top = Math.round(high.level + k * GRADE);
          if (top >= low.level + P.DECK_T) break;   // (met the lower deck)
          let blocked = false;
          for (let y = top; y <= Math.min(low.level + P.DECK_T, world.height - 3); y += 1) {
            const cid = PW.get(world, col, y) & 63;
            const o = PW.getOwner(world, col, y);
            if (cid === M.WATER || fieldAt(world, col, lowRec) || (PW.getFlags(world, col, y) & (PW.FLAG.TUNNEL | PW.FLAG.CARVED))) { blocked = true; break; }
            if (o && o !== lowRec.id && o !== record.id && o !== other.id) { blocked = true; break; }
          }
          if (blocked) break;
          for (let y = top; y <= Math.min(low.level + P.DECK_T, world.height - 3); y += 1) {
            const cid = PW.get(world, col, y) & 63;
            if (cid !== 0 && PW.mat.phase[cid] > PW.PHASE.GAS && PW.getOwner(world, col, y)) continue;   // (standing deck courses keep)
            PW.set(world, col, y, M.FOUNDATION, { quiet: true });
            PW.setLayer(world, 'paint', col, y, PW.abgr(112, 110, 104, 255));
            PW.setOwner(world, col, y, lowRec.id);
            laid += 1;
          }
          PW.refreshGroundTop(world, col);
          if (world.surface0) world.surface0[col] = world.groundTop[col];
        }
        if (laid) {
          banked += 1;
          if (world.stability && world.stability.disturb) world.stability.disturb(Math.min(boundary, boundary + into * cols) - 4, high.level - Li(8), Math.max(boundary, boundary + into * cols) + 4, low.level + P.DECK_T + Li(8));
          liftMen(world, Math.min(boundary, boundary + into * cols) - Math.abs(gap) - 2, Math.max(boundary, boundary + into * cols) + Math.abs(gap) + 2);
        }
      }
    }
    return banked;
  }
  // (12-13, the belt's second half: ramps LAY at seat time and then the NEXT mid-run seat
  // changes the ground around them - stale banks, cross-refusals, a strip of staggered plates
  // each walling the last (the rampWhy ledgers on s7's right belt). regrade() re-walks a
  // record's edges against the ground AS IT STANDS NOW and re-banks any single step over the
  // tank ledge at the steeper stepped grade - the same fill rules as the ramps: never water,
  // never a tunnel's flag, a line's columns passed, foreign solids end the walk. Gen's gentle
  // ramps are untouched; this is the LATE seats' housekeeping, run over the neighbourhood
  // after each one.)
  function regrade(world, record) {
    // (nor a RUINED plate's: its deck blown away, banks and ladders were laid each round against the
    // edges of a deck no longer there - s11's #57 at minute 20, deck 0%, 'regraded' every sweep and its
    // ladderways hanging in open air over the rubble. clearRuin takes it up once nothing stands on it.)
    if (!record || !record.plates || !record.plates.length || record.takenUp || record.dismantled || record.ruined) return 0;
    if (record.plateGrow && !record.plateGrow.done) return 0;   // (growing: its finish banks it)
    const GRADE = BANK_GRADE, LEDGE = Li(21), Q = { quiet: true };
    const works = (x, y) => { const o = PW.getOwner(world, x, y); return o > 0 && o < 60000 && o !== record.id; };
    let banked = 0;
    for (const [edge, dir, level] of [[record.plates[0].x0 - P.EDGE_T, -1, record.plates[0].level], [record.plates[record.plates.length - 1].x1 + P.EDGE_T, 1, record.plates[record.plates.length - 1].level]]) {
      // the worst single step on the approach, as it stands NOW
      let worst = 0, last = level;
      for (let k = 1; k <= Li(40); k += 1) {
        const x = edge + dir * k;
        if (x < 3 || x > world.width - 4) break;
        PW.refreshGroundTop(world, x);
        const g = world.groundTop[x];
        worst = Math.max(worst, Math.abs(g - last)); last = g;
      }
      if (worst <= LEDGE) continue;
      // (UPHILL: the ground just outside stands over the deck by more than a ledge - the down-bank
      // below can never meet it, it met "the land" at its first column and stopped, and housekeeping
      // re-graded s11's plate 76 every minute for nothing, 12-13. The deck's edge gets the stepped
      // wedge up to that ground instead - or, too tall for a third of the deck, a ladderway.)
      let upTop = Infinity;
      for (let k = 2; k <= Li(8); k += 1) { const gx = edge + dir * k; if (gx > 2 && gx < world.width - 3) upTop = Math.min(upTop, world.groundTop[gx]); }
      if (Number.isFinite(upTop) && level - upTop > LEDGE) {
        const deck = dir < 0 ? record.plates[0] : record.plates[record.plates.length - 1];
        let done = 0;
        const wedge = (level - upTop) / 2 <= (deck.x1 - deck.x0) * BANK_SHARE && wedgeFits(world, record.id, edge, -dir, upTop, level);
        if (wedge) done = wedgeUp(world, record.id, edge, -dir, upTop, level);
        else done = faceLadder(world, edge, -dir, upTop, level);
        const upNote = `${dir < 0 ? 'L' : 'R'}@${edge}:uphill ${level - upTop} ${wedge ? 'wedge' : 'ladder'}`;
        if (done) { banked += 1; const why = (record.rampWhy = record.rampWhy || []); if (!why.includes(upNote)) why.push(upNote); liftMen(world, Math.min(edge, edge - dir * Li(30)), Math.max(edge, edge - dir * Li(30)) + Li(8)); }
        continue;
      }
      // (12-13, plate 87's lesson: the banks laid and a 24-proud step REMAINED - at the head-wall
      // BAND itself, the notch build()'s ramps fill from INSIDE the edge outward (its k starts at
      // -(EDGE_T+4)) and regrade's didn't. Same start here: band columns level first, then the
      // descent.)
      let want = level - 1, laidAny = false;
      for (let k = -(P.EDGE_T + Li(4)); k < Li(120); k += 1) {
        const x = edge + dir * k;
        if (x < 3 || x > world.width - 4) { if (k <= 0) continue; break; }
        PW.refreshGroundTop(world, x);
        const g = world.groundTop[x];
        want = Math.round(level - 1 + Math.max(0, k) * GRADE);
        if (g <= want + 1) { if (k <= 0) continue; break; }   // (the land meets the bank)
        // (never over a NEIGHBOUR's deck: its top is another's works, and the bank filled the open air over
        // it - s7's #76 banked down east over #78/#79's decks 30 rows deep by minute 5, and they read the
        // buried bank as an 'uphill 39' face and took a ladder, a wall to the hulls. Two decks meet by
        // bridgeTo's bank, laid on the lower one)
        if (k > 0 && works(x, g)) break;
        let filled = false, stop = false;
        for (let y = want; y < g; y += 1) {
          if ((PW.get(world, x, y) & 63) === M.WATER || fieldAt(world, x, record)) { stop = true; break; }
          if ((PW.getFlags(world, x, y) & PW.FLAG.TUNNEL)) { stop = true; break; }
          // (a base's PERIMETER - its T-wall or fence, N89, sited at the first open stretch past its edge - is
          // passed as a line's column is, the bank filled round it: its own side's men pass it by its gate
          // spans, and a bank that stopped there left s3's plate #76 a 50-row east face over the slope - the
          // left base's T-wall at 3181 - and 114 men at the top of a ladder down it, WGM's reach trace 12-18)
          if (PW.FLAG.FENCE && (PW.getFlags(world, x, y) & PW.FLAG.FENCE)) { filled = true; continue; }
          if (works(x, y)) { stop = true; break; }
          if (PW.getOwner(world, x, y)) { filled = true; continue; }   // (a line's column is passed, not a stop)
          PW.set(world, x, y, (y - want < Li(2) ? M.GRASS : M.SOIL) | ((PW.hash2(x, y) & 3) << 6), Q);
          laidFill(record, x, y);
          filled = true;
        }
        if (stop || !filled) { if (k <= 0) continue; break; }   // (a solid band column is no stop - the notch may sit beside it)
        laidAny = true;
        PW.refreshGroundTop(world, x);
        if (world.surface0) world.surface0[x] = world.groundTop[x];
      }
      if (laidAny) {
        banked += 1;
        // (once in the ledger per edge, then counted: a re-bank every sweep pushed a note every sweep - s7's
        // #74 had 19 by minute 20, a ledger growing all match long)
        const note = `${dir < 0 ? 'L' : 'R'}@${edge}:regraded g${GRADE}`, why = (record.rampWhy = record.rampWhy || []);
        if (!why.includes(note)) why.push(note);
        record.regrades = (record.regrades || 0) + 1;
        liftMen(world, Math.min(edge - dir * (P.EDGE_T + Li(4)), edge + dir * Li(120)), Math.max(edge - dir * (P.EDGE_T + Li(4)), edge + dir * Li(120)));
      }
      // (THE GROWTH ENGINE, stage 2: a plate is never re-laid now, so its edge is never left a cliff.
      // Whatever bank could be laid - none, where water, a tunnel or another's works stand in its run,
      // or one a blast has since bitten into - a step still over what a man scrambles at the column
      // just outside the edge gets a ladderway down from the deck to the land there (outside the
      // plate's body: the no-ladders belt holds). s3's raised plate #75 at 7298123 stood 8-74 rows
      // over ground its old banks had lost, and only a bank's absence ever laid this ladder.)
      {
        const lx = edge + dir;
        // (never into another plate's works: where two plates abut, the column outside one is the other's
        // head wall - bridgeTo's bank is their join - and a ladder there stands in a building's body, the
        // user's 12-12 belt: s3's #57 against #8 at 5702 once the lot margins stopped overlapping, 12-16)
        const theirs = (world.buildings || []).some((r2) => r2 && r2 !== record && r2.plate && r2.works && !r2.takenUp && !r2.dismantled && lx >= r2.works[0] && lx <= r2.works[1]);
        if (lx > 2 && lx < world.width - 3 && !theirs) {
          PW.refreshGroundTop(world, lx);
          const foot = world.groundTop[lx], walk = level - P.DECK_T;
          if (foot - walk > Li(16) && (PW.get(world, lx, foot) & 63) !== M.WATER && !(PW.getFlags(world, lx, foot - 1) & PW.FLAG.LADDER) && ladderUp(world, lx, walk, foot - 1)) {
            banked += 1;
            (record.rampWhy = record.rampWhy || []).push(`${dir < 0 ? 'L' : 'R'}@${edge}:ladder down ${foot - walk}`);
          }
        }
      }
    }
    return banked;
  }
  // (12-13 second round, THE PEN FIX - the jam analyzer's verdict on s11: six troopers stood
  // penned between the LINE'S RISER CASINGS (pipe/o60003, 30 rows tall in pairs) in a slot
  // INSIDE a deck's span, orderless, routeless, forever - the 12-12 rule's foundation bridge
  // only ever went over EDGE slots at build time. bridgeSlots sweeps the WHOLE span: every
  // line-slot pit gets (1) the line's own MAINTENANCE LADDERS flagged up both casing faces -
  // N37's kind, the self-rescue for anyone already down there - and (2) the FOUNDATION BRIDGE
  // at deck level once NO ONE stands inside (bridging over a penned man would entomb him).
  // Reserved air yields to the bridge; the riser's solid cells never do; water pits are let be.)
  function bridgeSlots(world, record) {
    if (!record || !record.plates || record.takenUp || record.dismantled || record.ruined) return 0;
    const Q = { quiet: true };
    let did = 0;
    for (const p of record.plates) {
      let x = p.x0;
      while (x <= p.x1) {
        PW.refreshGroundTop(world, x);
        if (world.groundTop[x] <= p.level + Li(10)) { x += 1; continue; }
        // a pit run
        let x1 = x;
        while (x1 + 1 <= p.x1) { PW.refreshGroundTop(world, x1 + 1); if (world.groundTop[x1 + 1] > p.level + Li(10)) x1 += 1; else break; }
        const wide = x1 - x + 1;
        let lineOwned = false, wet = false;
        for (let cx = x; cx <= x1 && !wet; cx += 1) for (let y = p.level; y <= Math.min(world.groundTop[cx], world.height - 3); y += 1) {
          const o = PW.getOwner(world, cx, y);
          if (o >= 60000) lineOwned = true;
          if ((PW.get(world, cx, y) & 63) === M.WATER) wet = true;
        }
        if (!wet && lineOwned && wide <= Li(14)) {
          // (1) the maintenance ladders: both end columns of the pit, flagged floor to deck -
          // but NEVER inside a building's body (the user's rule is lifts-only above grade; a
          // sunken open-yard slot ladder is N37's below-grade family, a ladder through a body
          // is not - pw-no-stairs' catch, 12-13)
          for (const lx of [x, x1]) {
            PW.refreshGroundTop(world, lx);
            const inBody = (yy) => (world.buildings || []).some((b2) => b2 && b2.body && !b2.dismantled && !b2.takenUp && lx >= b2.body.left && lx <= b2.body.right && yy >= b2.body.top && yy <= (b2.ground ?? b2.body.bottom));
            for (let y = p.level; y <= world.groundTop[lx] && y < world.height - 3; y += 1) {
              if ((PW.get(world, lx, y) & 63) === M.AIR && !inBody(y)) PW.setFlag(world, lx, y, PW.FLAG.LADDER);
            }
          }
          // (2) the bridge, once nobody stands in the pit
          let occupied = false;
          for (const t of world.troops || []) if (!t.dead && t.x >= x - 1 && t.x <= x1 + 1 && t.y > p.level) { occupied = true; break; }
          if (!occupied) {
            for (let cx = x - 1; cx <= x1 + 1; cx += 1) {
              for (const y of [p.level, p.level + 1]) {
                const o = PW.getOwner(world, cx, y);
                if ((o && o < 60000) || (PW.get(world, cx, y) & 63) !== M.AIR) continue;
                PW.set(world, cx, y, M.FOUNDATION, Q);
                PW.setLayer(world, 'paint', cx, y, PW.abgr(118, 116, 110));
                PW.setOwner(world, cx, y, record.id);
              }
              PW.refreshGroundTop(world, cx);
              if (world.surface0) world.surface0[cx] = world.groundTop[cx];
            }
            did += 1;
          }
        }
        x = x1 + 1;
      }
    }
    return did;
  }
  // (12-13 housekeeping: ANY late change - a seat, an apron, an erase, a collapse - can stale a
  // plate's banks, not just a neighbour plate's seat. One record re-walked per call, round-robin;
  // the measure is a 40-column look and costs nothing when the edges are sound. Called from the
  // app loop every few seconds.)
  let sweepN = 0, ruinN = 0;   // (module-local: a key added to the WORLD mid-game throws away every hot function - pw-collapse 12-13)
  // A plate's HEAD WALLS kept down to the ground: stamped to the land as it lay, a wall's foot left
  // a gap once the ground under it went - blown, cleared, slumped - and men walked in under the deck
  // into the pier bays, where the piers walled them in: s7's plate #117 at 5223, 50 men in its bays
  // by minute 20, PS's first-frames trace 12-16. Air only, the plate's own; anyone in it set on top.
  function skirt(world, record) {
    if (!record || !record.plates || !record.plates.length || record.ruined) return 0;
    const first = record.plates.reduce((a, p) => (p.x0 < a.x0 ? p : a)), last = record.plates.reduce((a, p) => (p.x1 > a.x1 ? p : a));
    let n = 0;
    for (const [edge, dir, level] of [[first.x0, -1, first.level], [last.x1, 1, last.level]]) {
      for (let t = 1; t <= P.EDGE_T; t += 1) {
        const x = edge + dir * t;
        if (x < 3 || x > world.width - 4) continue;
        for (let y = level - P.DECK_T + 1, k = 0; k < Li(200) && y < world.height - 4; y += 1, k += 1) {
          const id = PW.get(world, x, y) & 63;
          // (the ground under it: the wall stands on it - but its OWN cells are the wall: a hole blown
          // INSIDE it, under wall that still stands, is walked into and filled too. s3's #118 at 697ca50:
          // its west wall stood at 870-874 and 884-886 with the plate's own air between, 875-883, and
          // the left's men climbed in off the ladderway beside it)
          if (id !== M.AIR) { if (y > level && PW.getOwner(world, x, y) !== record.id) break; continue; }
          if (PW.getFlags(world, x, y) & PW.FLAG.TUNNEL) break;
          const o = PW.getOwner(world, x, y);
          if (o && o !== record.id) break;
          PW.set(world, x, y, M.CONCRETE, { quiet: true });
          PW.setOwner(world, x, y, record.id);
          n += 1;
        }
      }
    }
    // (and the POCKET under the deck filled: a plate laid over a slope - its deck on piers over the
    // dip - left the bays between the piers open to the ground, and men who had walked down that
    // slope before it stood were shut in under it: s7's #117, laid after minute 4.5 over men already
    // there, PS's trace 12-16. Below the sealed service band, down to the ground, is made ground now -
    // the plate IS the flat ground layer. Air only: the band, a line's lanes, roots, anyone's cells
    // and a tunnel's are left.)
    let filled = 0;
    for (const p of record.plates) {
      for (let x = p.x0; x <= p.x1; x += 1) {
        for (let y = p.level + P.GALLERY_H + 1, k = 0; k < Li(200) && y < world.height - 4; y += 1, k += 1) {
          const id = PW.get(world, x, y) & 63;
          if (id !== M.AIR) break;
          if (PW.getOwner(world, x, y) || (PW.getFlags(world, x, y) & (PW.FLAG.TUNNEL | PW.FLAG.HOLLOW))) break;
          // (a line's lane is known by its LANE bits too: on s3 under the bottom cut a lane's owner was wiped in bulk before the fill,
          // and the fill read it as plain air and closed line #3 there - pw-pipe-lanes, PS's trace 12-22)
          if (PW.laneAt && PW.laneAt(world, x, y)) break;
          PW.set(world, x, y, M.FILL, { quiet: true });
          filled += 1;
        }
      }
    }
    if (filled) {
      // anyone under the deck goes up on to it - lifted to the first clear row he would stand in the
      // service band, so he is set on the deck's top instead
      for (const t of world.troops || []) {
        if (t.dead || t.inside) continue;
        const p = record.plates.find((q) => t.x >= q.x0 && t.x <= q.x1);
        if (!p || t.y <= p.level - P.DECK_T) continue;
        if ((PW.get(world, Math.floor(t.x), Math.round(t.y) - 1) & 63) !== M.FILL) continue;   // (only one the fill closed in: a man in a tunnel under it is left be)
        t.y = p.level - P.DECK_T; t.vy = 0; t.onGround = true; t.fallFrom = t.y; t.buried = false; t.route = null;
      }
    }
    if (n) liftMen(world, first.x0 - P.EDGE_T - Li(4), last.x1 + P.EDGE_T + Li(4));
    return n + filled;
  }
  // (12-16, PS's s7 count: the right's first tank base #69 sent no tank out all match. The junction
  // between its plate #74 and the lower #88 was laid right - #88's wedge climbs to #74's level - but a
  // line's paved trench ran down through the 13-column gap between them, a V 30 rows deep, and the
  // wedge's top stood over it as a wall: every hull 'too steep' at 16007. Where two plates' ends face
  // each other across a short gap, their tops within a ledge of each other, and the ground between has
  // fallen away under them, the gap gets bridgeSlots' FOUNDATION bridge from top to top: a line's
  // reserved air yields to it, its solid cells, a bore, a tunnel and anyone's works never do; not while
  // anyone stands in the gap.)
  function junctionBridge(world, record) {
    if (!record || !record.plates || !record.plates.length || !record.works || record.takenUp || record.dismantled || record.ruined) return 0;
    const LEDGE = Li(21), GAP = Li(40), Q = { quiet: true };
    const solid = (x, y) => { const id = PW.get(world, x, y) & 63; return PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]; };
    let did = 0;
    for (const dir of [-1, 1]) {
      const edge = dir < 0 ? record.works[0] : record.works[1];
      let other = null, oEdge = 0;
      for (const ob of world.buildings) {
        if (!ob || !ob.plate || ob === record || !ob.works || !ob.plates || !ob.plates.length || ob.takenUp || ob.dismantled || ob.ruined) continue;
        const e = dir < 0 ? ob.works[1] : ob.works[0], gap = (e - edge) * dir;
        if (gap > 1 && gap <= GAP && (!other || gap < (oEdge - edge) * dir)) { other = ob; oEdge = e; }
      }
      if (!other) continue;
      // each end's top as it stands - the deck, or the wedge a junction laid on it - looked for from
      // over the higher deck's walking row
      const y0 = Math.max(3, Math.min(...record.plates.map((p) => p.level), ...other.plates.map((p) => p.level)) - P.DECK_T - Li(4));
      const yMax = Math.max(...record.plates.map((p) => p.level), ...other.plates.map((p) => p.level));
      const topAt = (x) => { let y = y0; while (y <= yMax && !solid(x, y)) y += 1; return y; };
      const tA = topAt(edge), tB = topAt(oEdge);
      if (tA > yMax || tB > yMax || Math.abs(tA - tB) > LEDGE) continue;   // (a drop: the wedge's or the ladder's)
      const lo = Math.min(edge, oEdge) + 1, hi = Math.max(edge, oEdge) - 1;
      const line = (x) => Math.round(tA + (tB - tA) * (x - edge) / (oEdge - edge));
      let fallen = false;
      for (let x = lo; x <= hi && !fallen; x += 1) { let g = line(x); while (g < world.height - 4 && !solid(x, g)) g += 1; if (g - line(x) > LEDGE) fallen = true; }
      if (!fallen) continue;
      if ((world.troops || []).some((t) => !t.dead && t.x >= lo - 1 && t.x <= hi + 1 && t.y > Math.min(tA, tB))) continue;
      const hull = (u) => u && !u.dead && u.x >= lo - Li(8) && u.x <= hi + Li(8);
      if ((world.tanks || []).some(hull) || (world.mechs || []).some(hull)) continue;
      let n = 0;
      for (let x = lo; x <= hi; x += 1) {
        for (const y of [line(x), line(x) + 1]) {
          const o = PW.getOwner(world, x, y);
          if ((o && o < 60000) || (PW.get(world, x, y) & 63) !== M.AIR) continue;
          if (PW.getFlags(world, x, y) & (PW.FLAG.TUNNEL | PW.FLAG.HOLLOW)) continue;
          PW.set(world, x, y, M.FOUNDATION, Q);
          PW.setLayer(world, 'paint', x, y, PW.abgr(118, 116, 110));
          PW.setOwner(world, x, y, record.id);
          n += 1;
        }
        PW.refreshGroundTop(world, x);
      }
      if (n) { did += 1; (record.rampWhy = record.rampWhy || []).push(`${dir < 0 ? 'L' : 'R'}@${edge}:junction bridge ${lo}..${hi} (${n})`); }
    }
    return did;
  }
  // (12-16, PS's s7 l@5736 at 2e80379: plate #1 ruined, its deck gone, its under-fill left as the floor;
  // the line's two risers through it stood 11-13 rows proud of that fill, 14 columns apart, the ruined
  // building's stub between them passable but no floor - a well 55 of the left's men stood in with no way
  // out (a casing is no face to scramble: the lines stay whole). Over a RUINED plate's works every riser
  // face standing more than a step over the floor beside it gets the line's maintenance ladder - N37's
  // kind - in the open or a ruin's passable cells, never inside a standing building's body.)
  // (and the same for a LIVE plate's deck blown open with nobody to mend it: the s7 well on the next
  // head was #1 at health 0.74, not ruined - two holes through its deck to the fill 14-20 rows down,
  // its one building (#3) ruined so its crew was nobody (plateCrew 0), 44 men in them at minute 30.
  // A pit is any column of the span whose floor lies more than a step under the deck; the faces round
  // it get the ladders, risers or not.)
  function ruinLadders(world, record) {
    if (!record || !record.plates || !record.works) return 0;
    const B = world.buildings || [];
    const STEP = Li(22);
    const solidMen = (x, y) => {
      const id = PW.get(world, x, y) & 63;
      if (!(PW.mat.phase[id] >= PW.PHASE.POWDER) || PW.mat.passable[id]) return false;
      const o = PW.getOwner(world, x, y);
      const b = o > 0 && o < 60000 ? B[o - 1] : null;
      return !(b && !b.plate);   // (a building's cells are no wall to a man - the 12-05 rule - nor a floor)
    };
    const liveBody = (x, y) => B.some((b) => b && b.body && !b.plate && !b.ruined && !b.dismantled && !b.takenUp && x >= b.body.left && x <= b.body.right && y >= b.body.top && y <= (b.ground ?? b.body.bottom));
    const from = Math.max(3, Math.min(...record.plates.map((p) => p.level)) - Li(200));
    const floorAt = (x) => { let y = from; while (y < world.height - 4 && !solidMen(x, y)) y += 1; return y; };
    // (a ladder laid here that rubble, wreck or debris has since filled is no ladder: its flag on solid matter read as
    // a way up to the way-finding while the man's body met the heap - s7 flags-on, 26-160 right men by neutral #10's
    // fallen block at 14093-14100, rows 861-887, 'route, not moving', PS's trace 12-19. Taken off; the next look
    // lays a fresh ladder down the heap's new face if a pit is still there)
    if (record.ladderCells) record.ladderCells = record.ladderCells.filter((i) => {
      const x = i % world.width, y = (i / world.width) | 0;
      if (!(PW.getFlags(world, x, y) & PW.FLAG.LADDER)) return false;
      if (!solidMen(x, y)) return true;
      PW.setFlag(world, x, y, PW.FLAG.LADDER, false);
      return false;
    });
    let n = 0;
    for (let x = Math.max(3, record.works[0]); x <= Math.min(world.width - 4, record.works[1]); x += 1) {
      const top = floorAt(x);
      for (const nb of [x - 1, x + 1]) {
        // (a pit: the floor beside lies more than a step under the deck of the plate over it - a ruined
        // plate's whole span once its deck is gone; never a slope out past the works)
        const p = record.plates.find((q) => nb >= q.x0 && nb <= q.x1);
        if (!p) continue;
        const foot = floorAt(nb);
        if (foot - top <= STEP || foot <= p.level - P.DECK_T + 1 + STEP || PW.getOwner(world, nb, foot) >= 60000) continue;
        for (let y = top - 1; y < foot; y += 1) {
          if (solidMen(nb, y) || liveBody(nb, y) || (PW.getFlags(world, nb, y) & PW.FLAG.LADDER)) continue;
          // (never down a line's BORE - its air is the conduit's, in a casing: s7's fallen farm #11, ladders laid into
          // the open bores at 14090-14100 under the heap, men climbed in and stood boxed, 12-19)
          if (PW.getOwner(world, nb, y) >= 60000 || (PW.getFlags(world, nb, y) & PW.FLAG.HOLLOW) || PW.getLayer(world, 'pipe', nb, y)) continue;
          PW.setFlag(world, nb, y, PW.FLAG.LADDER, true); n += 1;
          (record.ladderCells || (record.ladderCells = [])).push(y * world.width + nb);
        }
      }
    }
    if (n) (record.rampWhy = record.rampWhy || []).push(`ruin ${record.ruined ? '' : 'pit '}ladders (${n})`);
    return n;
  }
  // (12-17, the class fix with PS's blocks() rule - a plate's gallery air is no way to a man: every man
  // standing in a plate's sealed gallery is set on its deck top over him. Overlaps, head-wall holes and
  // now the core vaults a seated building hangs through the deck - building cells are no floor to a man,
  // so above each vault the deck had a man-sized hole: s3's #1 at 780c8b0 with the levy, 112 men in its
  // gallery by minute 20, all in by building #3's vault, WGM's trace. Way in after way in; the gallery
  // itself is shut to men now, and anyone found in it comes up.)
  function liftGalleryMen(world) {
    const B = world.buildings || [];
    let n = 0;
    for (const t of world.troops || []) {
      if (t.dead || t.inside) continue;
      const x = Math.floor(t.x), y = Math.round(t.y) - 1;
      // (in a live plate's gallery band, whatever owns the cell - the band index - or in a plate's own
      // sealed air where the index has not caught up)
      let level = null;
      // (in the deck band too: a man in a seated building's cells through the deck - s3's 13 at 5731,878
      // in #3's block, PS's gx1 - comes up onto the deck as well)
      const band = bandAt(world, x, y);
      if (band === 'gallery' || band === 'deck') level = bandsOf(world).lv[x];
      else {
        if (!(PW.getFlags(world, x, y) & PW.FLAG.HOLLOW) || (PW.get(world, x, y) & 63) !== M.AIR) continue;
        const o = PW.getOwner(world, x, y), r = o > 0 && o < 60000 ? B[o - 1] : null;
        if (!r || !r.plate || !r.plates || !r.plates.length) continue;
        const p = r.plates.find((q) => x >= q.x0 && x <= q.x1) || r.plates.reduce((a, q) => (Math.abs((q.x0 + q.x1) / 2 - x) < Math.abs((a.x0 + a.x1) / 2 - x) ? q : a));
        level = p.level;
      }
      t.y = level - P.DECK_T; t.vy = 0; t.onGround = true; t.fallFrom = t.y; t.buried = false; t.route = null;
      n += 1;
    }
    // (counted off the world, as the bands are: PW.plates.galleryLifts(world) reads it)
    if (n) { const bd = BANDS.get(world); if (bd) bd.lifts += n; }
    return n;
  }
  // (12-17, PS's ask after the gallery pair: the bands by the PLATE's own geometry, whatever owns a cell -
  // 13 men at s3's 5732 still stood in the gallery band in pockets not plate-owned: unowned air, and the
  // core vault building #3 hangs through the deck, whose cells are no wall and no floor to a man - the
  // way they came in. A column index over every live plate, rebuilt in housekeep: deckTop..level is the
  // DECK, level+1..level+GALLERY_H the GALLERY. A ruined plate is left out - its deck is blown, its pits
  // are ladders' work (ruinLadders), not a floor to read into the air.)
  // (kept OFF the world: a key added to it mid-game throws away every hot function's shape - pw-collapse's
  // 'no key added' check caught world.plateBandTop/Level, 12-17. Module-local by world, as sweepN is.)
  const BANDS = new WeakMap();
  const bandsOf = (world) => BANDS.get(world) || null;
  function rebuildBands(world) {
    const W = world.width;
    let bd = BANDS.get(world);
    if (!bd || bd.top.length !== W) BANDS.set(world, bd = { top: new Int16Array(W), lv: new Int16Array(W), lifts: bd ? bd.lifts : 0 });
    const top = bd.top.fill(0), lv = bd.lv.fill(0);
    for (const r of world.buildings || []) {
      if (!r || !r.plate || !r.plates || r.takenUp || r.dismantled || r.ruined) continue;
      if (r.plateGrow && !r.plateGrow.done) continue;   // (a plate still growing is no deck yet - PS's review (e))
      for (const p of r.plates) for (let x = Math.max(0, p.x0); x <= Math.min(W - 1, p.x1); x += 1) { top[x] = deckRow(p); lv[x] = p.level; }
    }
  }
  // the deck's top row of the live plate spanning column x, or -1 (PS's builtPass: a building's cells at
  // or under it are the building's footing through the plate - ground to a man, not 'no wall, no floor')
  function deckAt(world, x) {
    const bd = bandsOf(world);
    return bd && x >= 0 && x < bd.top.length && bd.top[x] ? bd.top[x] : -1;
  }
  // 'deck' | 'gallery' | null at (x, y) - by the live plates' geometry (rebuilt each housekeep)
  function bandAt(world, x, y) {
    const bd = bandsOf(world);
    if (!bd || x < 0 || x >= bd.top.length) return null;
    const t = bd.top[x];
    if (!t || y < t) return null;
    const l = bd.lv[x];
    if (y <= l) return 'deck';
    if (y <= l + P.GALLERY_H) return 'gallery';
    return null;
  }
  // ---- THE PLATE GROWS (behind PW.PLATE_GROW) --------------------------------------------------------
  // seedAround: the plate's first cells, laid beside the core of the building seated on it - each column of
  // its blueprint within SEED of a core, the deck's rows only (the slab), replacing the dirt - the cells the
  // crews' work spreads out of (pw-repair: a cell grows only touching what its own record already holds).
  const SEED = Li(6);
  function seedAround(world, record, xs) {
    if (!record || !record.plateGrow || record.plateGrow.done) return 0;
    const c = record.canvas, R = PW.buildingKit && PW.buildingKit.ROLE;
    let laid = 0;
    for (const cx of xs) {
      for (let wx = Math.round(cx) - SEED; wx <= Math.round(cx) + SEED; wx += 1) {
        const lx = wx - record.ox;
        if (lx < 0 || lx >= c.width || wx < 2 || wx > world.width - 3) continue;
        // (PLATE_SEED_GROUNDED, 12-24 - the Checklist's go: the seed is laid only where it STANDS, by the rule the crews already obey -
        // PS's PW.stability.plateHolds: solid now ("replacing the dirt"), or into the open only when joined to solid or laid cells and
        // spanned. The slab course seeded in the air over a hollow hung, and the stability dropped it in one tick - plate #58 under a
        // neutral building on seed 7, 42 cells gone, the fallen course then holding the work gate shut over the plate for good. A column
        // whose slab cell would hang is seeded at its LOWEST blueprint cell that holds instead - the hollow's floor - and the crews grow
        // the rest upward from it. = false: the slab course, as before.)
        const grounded = PW.PLATE_SEED_GROUNDED !== false;
        // (DIRECT support, the ruling read whole: the cell under it solid or the plate's own - plateHolds' span rule would seed a course
        // over air that it calls spanned, and the stability drops it all the same)
        const holds = (x, y) => { if (!grounded) return true; const below = PW.get(world, x, y + 1) & 63; return PW.mat.phase[below] >= PW.PHASE.POWDER || PW.getOwner(world, x, y + 1) === record.id; };
        let seedLy = -1;
        if (grounded) {
          const slabLy = []; for (let ly = 0; ly < c.height; ly += 1) { const i = ly * c.width + lx; if (c.mat[i] && (!R || c.role[i] === R.SLAB)) slabLy.push(ly); }
          if (slabLy.some((ly) => holds(wx, record.oy + ly))) seedLy = -2;   // (the slab course stands here: seeded as before)
          else for (let ly = c.height - 1; ly >= 0; ly -= 1) { const i = ly * c.width + lx; if (c.mat[i] && holds(wx, record.oy + ly)) { seedLy = ly; break; } }
        }
        for (let ly = 0; ly < c.height; ly += 1) {
          const i = ly * c.width + lx, wy = record.oy + ly;
          if (!c.mat[i]) continue;
          if (grounded) { if (seedLy === -2 ? ((R && c.role[i] !== R.SLAB) || !holds(wx, wy)) : ly !== seedLy) continue; }
          else if (R && c.role[i] !== R.SLAB) continue;
          const o = PW.getOwner(world, wx, wy);
          if (o && o !== record.id) continue;   // (the building's own gift there stays its own)
          const now = PW.get(world, wx, wy) & 63;
          if (now === M.BEDROCK || now === M.ORE || now === M.WATER) continue;
          PW.set(world, wx, wy, c.mat[i], { quiet: true, keepPaint: true });
          PW.setLayer(world, 'paint', wx, wy, c.paint[i]);
          PW.setLayer(world, 'deco', wx, wy, 0);
          PW.setOwner(world, wx, wy, record.id);
          laid += 1;
        }
      }
    }
    if (world.repair && world.repair.notify) world.repair.notify(record.id);
    return laid;
  }
  // growStep: a growing plate looked over now and then - its blueprint cells still not its own counted; once
  // none are left (or the last few the crews can never lay - bedrock, ore, water - and no progress for a
  // while), it is finished: the gallery sealed, its ramps and saddles laid, as a stamped plate's are at once.
  const GROW_LOOK = 120, GROW_GIVEUP = 20 * 60;
  // stampNow: a growing plate laid whole at once after all - a plan's second piece no lot stands on (it has no
  // crew to grow it), as the old flow left it: the ground's, stamped and finished.
  function stampNow(world, record) {
    if (!record || !record.plateGrow || record.plateGrow.done) return;
    const fin = FINISH.get(record);
    PW.stampBuilding(world, record.canvas, record.ox, record.oy + record.canvas.ground, { owner: record.id, grid: world, ignoreDoors: true });
    record.plateGrow.done = true;
    if (fin) { finishBuild(world, record, fin.plates, fin.c, fin.worldX, fin.groundY, fin.topLevel, fin.id); FINISH.delete(record); }
    rebuildBands(world);
  }
  function growStep(world) {
    const t = world.tick || 0;
    for (const r of world.buildings || []) {
      if (!r || !r.plate || !r.plateGrow || r.plateGrow.done || r.takenUp || r.dismantled) continue;
      const g = r.plateGrow;
      if (t - (g.lookedAt ?? -Infinity) < GROW_LOOK) continue;
      g.lookedAt = t;
      const c = r.canvas;
      let missing = 0, total = 0;
      for (let ly = 0; ly < c.height; ly += 1) for (let lx = 0; lx < c.width; lx += 1) {
        const i = ly * c.width + lx;
        if (!c.mat[i] && !c.back[i]) continue;
        const wx = r.ox + lx, wy = r.oy + ly;
        if (wx < 1 || wy < 1 || wx >= world.width - 1 || wy >= world.height - 1) continue;
        total += 1;
        const o = PW.getOwner(world, wx, wy);
        if (o === r.id) continue;
        if (o && o !== r.id) continue;   // (a building's own cells in the plate's print - its gift - are its)
        missing += 1;
      }
      if (g.missing === undefined || missing < g.missing) { g.missing = missing; g.progressAt = t; }
      g.total = total;
      const stalled = t - (g.progressAt ?? t) > GROW_GIVEUP && missing <= Math.max(4, total * 0.02);
      if (missing === 0 || stalled) {
        g.done = true;
        g.doneAt = t;
        const fin = FINISH.get(r);
        if (fin) { finishBuild(world, r, fin.plates, fin.c, fin.worldX, fin.groundY, fin.topLevel, fin.id); FINISH.delete(r); }
        rebuildBands(world);
        // (a grown plate bridges to its standing neighbours and the neighbourhood re-banks, as a stamped one
        // does the moment it is laid)
        bridgeTo(world, r);
        const mid = (r.plates[0].x0 + r.plates[r.plates.length - 1].x1) / 2;
        for (const r2 of world.buildings) if (r2 && r2.plate && r2.plates && r2.plates.length && !r2.takenUp && !r2.dismantled && Math.abs((r2.plates[0].x0 + r2.plates[r2.plates.length - 1].x1) / 2 - mid) < Li(400)) regrade(world, r2);
        // (and the building over it rises now: its crews were held while the plate grew)
        for (const b of world.buildings || []) if (b && b.onPlate === r.id && world.repair && world.repair.notify) world.repair.notify(b.id);
      }
    }
  }
  function housekeep(world) {
    if (PW.PLATE_GROW) growStep(world);
    // (a plate still GROWING is no finished ground yet: no skirt, no re-bank, no slot bridge round it - its
    // own finish lays its ramps and saddles once it stands)
    const recs = (world.buildings || []).filter((r) => r && r.plate && r.plates && r.plates.length && !r.takenUp && !r.dismantled && !(r.plateGrow && !r.plateGrow.done));
    if (!recs.length) return;
    rebuildBands(world);
    liftGalleryMen(world);
    sweepN = (sweepN + 1) % recs.length;
    skirt(world, recs[sweepN]);
    regrade(world, recs[sweepN]);
    bridgeSlots(world, recs[sweepN]);
    junctionBridge(world, recs[sweepN]);
    ruinLadders(world, recs[sweepN]);
    const ruins = recs.filter((r) => r.ruined);
    if (ruins.length) { ruinN = (ruinN + 1) % ruins.length; clearRuin(world, ruins[ruinN]); }
  }
  // A RUINED plate - its frame under a quarter (pw-structure) - with no building left on it is taken
  // up whole: nothing rebuilds a plate no building stands on, and its remnants hung 1-7 rows over the
  // ground and held tanks at 'no room' (PS's round 2, 12-14: s3 #682, s11 #286). Never with a hull
  // under its span - the refill would bury it (takeUp lifts men, not hulls) - nor while debris
  // still moves there (the work gate).
  function clearRuin(world, record) {
    const x0 = record.naturalX, x1 = x0 + (record.natural || []).length;
    if (!(x1 > x0)) return false;
    const hull = (u) => u && !u.dead && u.x >= x0 - Li(8) && u.x <= x1 + Li(8);
    if ((world.tanks || []).some(hull) || (world.mechs || []).some(hull)) return false;
    const yTop = Math.min(...record.plates.map((p) => p.level)) - P.DECK_T - Li(8);
    const yBot = Math.max(record.ground || 0, ...(record.natural || [])) + Li(10);
    if (PW.workGate && !PW.workGate(world, { x0, y0: yTop, x1, y1: yBot }).open) return false;
    return takeUp(world, record).ok;
  }
  // THE GROWTH ENGINE (the user's 12-14 correction): a building may still grow wider, a little, and
  // its plate grows with it - new deck added OUTWARD past the head wall, the old cells never lifted,
  // cut or re-laid, no ground under them dug. Each new column is solid foundation from the deck's top
  // down to the land, laid into open air only; the deck's span, works, body and natural line grow
  // with it, so a take-up still restores the land, and the new edge is re-banked (regrade). Refused,
  // nothing laid, where a new column meets water, a road, a tunnel, a carve, anyone's works, a cliff
  // or land standing over the deck (a hill is never cut). opts.dry: only asks. Returns the columns
  // added (0: refused).
  function extend(world, record, dir, n, opts = {}) {
    if (!record || !record.plates || !record.plates.length || record.takenUp || record.dismantled || !(n > 0)) return 0;
    const end = dir < 0 ? record.plates[0] : record.plates[record.plates.length - 1];
    const top = end.level - P.DECK_T + 1;
    const from = dir < 0 ? end.x0 - P.EDGE_T - 1 : end.x1 + P.EDGE_T + 1;
    const BLOCK = PW.FLAG.ROAD | PW.FLAG.TUNNEL | PW.FLAG.CARVED | PW.FLAG.HOLLOW | PW.FLAG.BRIDGE;
    const cols = [];
    // (why it was refused, kept on the record - rampWhy's pattern)
    const no = (why) => { record.extendWhy = `${dir < 0 ? 'L' : 'R'}${n}: ${why}`; return 0; };
    for (let k = 0; k < n; k += 1) {
      const x = from + dir * k;
      if (x < 3 || x > world.width - 4) return no('map edge');
      // (the column read down from the deck's top to the first thing standing - the land, or a town's
      // paving: its concrete skin is no groundTop matter, and the street lies a row under the deck)
      const above = PW.get(world, x, top - 1) & 63;
      if (above !== M.AIR && !PW.getOwner(world, x, top - 1)) return no(`land over the deck at ${x}`);
      let g = top;
      while (g < world.height - 3 && (PW.get(world, x, g) & 63) === M.AIR) {
        const o = PW.getOwner(world, x, g), f = PW.getFlags(world, x, g);
        if (o || (f & BLOCK)) return no(`${x},${g}: air${o ? '/o' + o : ''}${f & BLOCK ? ' flag ' + (f & BLOCK) : ''}`);
        g += 1;
        if (g - top > P.DEEP_MAX) return no(`a cliff at ${x}`);
      }
      const under = PW.getOwner(world, x, g);
      if (under && under < 60000 && under !== record.id) return no(`#${under}'s works under ${x}`);
      if ((PW.get(world, x, g) & 63) === M.WATER || (PW.getFlags(world, x, g) & (PW.FLAG.TUNNEL | PW.FLAG.CARVED))) return no(`water or a carve under ${x}`);
      cols.push([x, g]);
    }
    if (opts.dry) return n;
    const Q = { quiet: true };
    for (const [x, g] of cols) {
      for (let y = top; y < g; y += 1) {
        const r = y - top;
        const paint = r === 0 ? (((x & 7) === 0) ? SEAM : (((x >> 2) + y) % 2 ? TREAD : TREAD_DARK)) : r < P.DECK_T ? tone(TREAD_DARK, 0.8 - 0.06 * r) : [118, 116, 110];
        PW.set(world, x, y, M.FOUNDATION, Q);
        PW.setLayer(world, 'paint', x, y, PW.abgr(paint[0], paint[1], paint[2]));
        PW.setOwner(world, x, y, record.id);
        PW.setFlag(world, x, y, PW.FLAG.LADDER, false);
      }
      PW.refreshGroundTop(world, x);
    }
    const nat = cols.map(([, g]) => g);
    if (dir < 0) { end.x0 -= n; record.naturalX -= n; record.natural = nat.reverse().concat(record.natural || []); }
    else { end.x1 += n; record.natural = (record.natural || []).concat(nat); }
    const first = record.plates[0], last = record.plates[record.plates.length - 1];
    record.works = [first.x0 - P.EDGE_T, last.x1 + P.EDGE_T];
    if (record.body) { record.body.left = record.works[0]; record.body.right = record.works[1]; }
    record.area = null;
    record.extended = (record.extended || 0) + n;
    regrade(world, record);
    liftMen(world, Math.min(from, from + dir * n), Math.max(from, from + dir * n));
    return n;
  }
  function takeUp(world, record) {
    if (!record || !record.plate) return { ok: false, why: 'not a plate' };
    const standing = (world.buildings || []).some((b) => b && b.onPlate === record.id && !b.dismantled && !b.takenUp);
    if (standing) return { ok: false, why: 'a building still stands on it' };
    const Q = { quiet: true }, id = record.id;
    const x0 = record.naturalX, nat = record.natural || [];
    const yTop = Math.min(...(record.plates || []).map((p) => p.level)) - P.DECK_T - 2;
    const deepestNat = nat.length ? Math.max(...nat) : record.ground;
    const yBot = Math.min(world.height - 3, Math.max(deepestNat, record.ground) + Li(10));
    for (let i = 0; i < nat.length; i += 1) {
      const x = x0 + i;
      if (x < 2 || x > world.width - 3) continue;
      // 1. the plate's own cells go: matter to air, its paint, back and seal with them
      for (let y = Math.max(2, yTop); y <= yBot; y += 1) {
        if (PW.getOwner(world, x, y) !== id) continue;
        const cur = PW.get(world, x, y) & 63;
        if (cur !== M.WATER && cur !== M.STEAM) PW.set(world, x, y, M.AIR, Q);
        PW.setLayer(world, 'paint', x, y, 0);
        PW.setLayer(world, 'back', x, y, 0);
        PW.setFlag(world, x, y, PW.FLAG.HOLLOW, false);
        PW.setOwner(world, x, y, 0);
      }
      // 2. the ground back to the natural line: the carved gallery and any open air beneath it
      // refilled (soil, a grass skin), never over water, a tunnel, or anyone's cells
      const g = nat[i];
      for (let y = g; y <= yBot; y += 1) {   // (the plate carved the middle in every mode again - 12-12 - so take-up refills in every mode)
        const cur = PW.get(world, x, y) & 63;
        if (cur !== M.AIR) continue;
        if (PW.getOwner(world, x, y) || (PW.getFlags(world, x, y) & (PW.FLAG.TUNNEL | PW.FLAG.CARVED))) continue;
        PW.set(world, x, y, (y - g < Li(2) ? M.GRASS : M.SOIL) | ((PW.hash2(x, y) & 3) << 6), Q);
      }
      PW.refreshGroundTop(world, x);
      if (world.surface0) world.surface0[x] = world.groundTop[x];
    }
    // 2b. its own banks lifted with it - top down per column, only its own soil, stopping at the
    // first cell that is not (a neighbour's later bank, a deck, a footing keeps what bears it)
    if (record.fills && record.fills.length) {
      const W = world.width, own = new Set(), cols = new Set();
      for (let k = 0; k < record.fills.length; k += 2) { own.add(record.fills[k + 1] * W + record.fills[k]); cols.add(record.fills[k]); }
      const BANK = new Set([M.GRASS, M.SOIL, M.TOPSOIL]);
      for (const x of cols) {
        for (let y = world.groundTop[x]; y < world.height - 3; y += 1) {
          if (!own.has(y * W + x) || PW.getOwner(world, x, y) || !BANK.has(PW.get(world, x, y) & 63)) break;
          PW.set(world, x, y, M.AIR, Q);
          PW.setLayer(world, 'deco', x, y, 0);
        }
        PW.refreshGroundTop(world, x);
        if (world.surface0) world.surface0[x] = world.groundTop[x];
      }
      record.fills = null;
    }
    // 3. the gallery bands' seal on cells NO ONE owns now: a building seated on the deck took
    // the band under its footprint, and its erase gives the cells back unowned but sealed (the
    // line's own lanes keep theirs - owned >= 60000)
    const unseal = (x, y) => { if (!PW.getOwner(world, x, y)) PW.setFlag(world, x, y, PW.FLAG.HOLLOW, false); };
    for (const p of record.plates || []) for (let x = p.x0; x <= p.x1; x += 1) for (let y = p.level + 1; y <= p.level + P.GALLERY_H; y += 1) unseal(x, y);
    for (const j of record.joints || []) if (j.duct) for (let x = j.duct.x0; x <= j.duct.x1; x += 1) for (let y = j.duct.y0; y <= j.duct.y1; y += 1) unseal(x, y);
    record.takenUp = true; record.dismantled = true;
    if (world.stability && world.stability.disturb) world.stability.disturb(Math.max(2, x0 - Li(8)), Math.max(2, yTop - Li(8)), Math.min(world.width - 3, x0 + nat.length + Li(8)), yBot);
    liftMen(world, x0, x0 + nat.length);
    return { ok: true, why: null };
  }

  // NO LADDER-ONLY EDGE (the user's 12-18 turns 267 and 275: generation leaves the tanks their way and the land
  // its shape). Would a planned plate run's outer edge be a step over a tank's ledge that no bank can take -
  // a 2-a-row wedge on its end deck between the edge and the nearest body there (or a third of that deck), or
  // a bank down onto a neighbour's deck close by (a third of THAT deck) - so that regrade and bridgeTo fall
  // back to a ladder, a wall to every hull? ps: planAround's decks, keep: the bodies' [left, right] spans.
  // The reason, or null. (s7 #61 'uphill 35 ladder' under its street, s3 #74 'uphill 79', s11 #112
  // 'ladder d29': twelve on s7/s3/s11 at minute 10, WGM's slope-site probe 12-18.)
  function edgeTrouble(world, ps, keep) {
    if (!ps || !ps.length || PW.LADDER_EDGES) return null;
    const LEDGE = Li(21), ET = P.EDGE_T, share = (p) => (p.x1 - p.x0) / 3;
    // (a run reaching INTO a standing plate's works, a deck of one a face above or below the other over
    // the same columns: the higher hung over the lower, no bank between - s3's base mains #81 and #77 on
    // the right outer mountain, 100 rows apart over 16 columns, every man's way over the top ending there,
    // pw-passes 12-19. The neighbour look below only sees a plate beyond the edge.)
    for (const p of ps) {
      const over = (world.buildings || []).find((r2) => r2 && r2.plate && r2.plates && r2.plates.length && r2.works && !r2.takenUp && !r2.dismantled
        && r2.works[0] <= p.x1 && r2.works[1] >= p.x0 && r2.plates.some((d) => d.x1 + ET >= p.x0 && d.x0 - ET <= p.x1 && Math.abs(d.level - p.level) > LEDGE));
      if (over) return { side: 0, why: `into #${over.id}'s works, its deck a face from this one` };
    }
    for (const [p, dir, edgeX] of [[ps[0], -1, ps[0].x0], [ps[ps.length - 1], 1, ps[ps.length - 1].x1]]) {
      let out = Infinity;
      for (let k = 2; k <= Li(8); k += 1) { const gx = edgeX + dir * (ET + k); if (gx > 2 && gx < world.width - 3) out = Math.min(out, world.groundTop[gx]); }
      if (!Number.isFinite(out)) continue;
      let room = p.x1 - p.x0;
      for (const [l, r] of keep || []) if (r >= p.x0 && l <= p.x1) room = Math.min(room, dir < 0 ? l - p.x0 : p.x1 - r);
      const up = p.level - out;
      if (up > LEDGE && (Math.ceil(up / 2) + Li(2) > room || Math.ceil(up / 2) > share(p))) return { side: dir, why: `an uphill face of ${up} at its ${dir < 0 ? 'west' : 'east'} edge, no room to bank it` };
      const nb = (world.buildings || []).find((r2) => r2 && r2.plate && r2.plates && r2.plates.length && r2.works && !r2.takenUp && !r2.dismantled
        && (dir < 0 ? r2.works[1] < edgeX && edgeX - r2.works[1] <= Li(20) + ET : r2.works[0] > edgeX && r2.works[0] - edgeX <= Li(20) + ET));
      if (nb) {
        const theirs = dir < 0 ? nb.plates[nb.plates.length - 1] : nb.plates[0];
        const d = theirs.level - p.level;
        if (d > LEDGE && Math.ceil(d / 2) + Li(4) > share(theirs)) return { side: dir, why: `${d} over #${nb.id}'s deck, no room to bank down to it` };
      }
    }
    return null;
  }
  PW.plates = { P, plan, planAround, edgeTrouble, groupsOf, compoundCanvas, build, seat, seedAround, growStep, stampNow, reseal, takeUp, extend, deckRow, levelUnder, bridgeTo, regrade, housekeep, bridgeSlots, junctionBridge, ruinLadders, liftGalleryMen, liftMen, bandAt, deckAt, rebuildBands, galleryLifts: (world) => { const bd = BANDS.get(world); return bd ? bd.lifts : 0; } };
})();
