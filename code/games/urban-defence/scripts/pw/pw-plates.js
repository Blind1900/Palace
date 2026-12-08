// Urban Defence - THE FOUNDATIONAL GROUND LAYER (the user's Q14, 2026-12-08).
// Every seed and building stands on a PLATE: one dead-flat engineered deck per level, so roots
// and ground floors always build on or in a flat surface, troops walk with no barriers, and
// every seed reads mechanical and industrial, like the DMG.
//
// Anatomy, top to bottom (the plan the user and PS agreed):
//   DECK    - the flat top courses the floors stamp onto and the troops walk; industrial tread
//             plate, riveted seams, faction-tinted.
//   BODY    - engineered fill down to the natural ground where the gap is shallow; PIERS with
//             open undercroft BAYS where it is deep (bay mouths count as openings to the
//             clearing - PS's note 1).
//   GALLERY - a SEALED service band directly under the deck where the DMG roots and the pipe
//             lanes run (PS's q-answer: sealed, HOLLOW-flagged, lineAt-undiggable).
//   EDGES   - a retaining head wall at each end, then a short apron ramp down to grade at
//             0.45 - the one surviving piece of old-style grading.
//   JOINTS  - two neighbouring plates at different levels meet at a built joint: a RAMP at
//             vehicle grade on every vehicle route, a STAIR flight for troops elsewhere.
//
// Ownership (PS's option (a)): each compound's plates share ONE structure record of their own -
// a works owner, not the buildings' - so hulls and troops meet a non-building owner and read
// the deck PLAIN, buildings anchor on it like ground, and the structure module judges the
// plate once (piers carry the deck; N151 as-is).
//
// Rules carried in from the fleet: plates and head walls STOP AT WATER (never delete a cell of
// it - deck spans over water are fine); plate TAKE-UP restores the ground beneath via surface0,
// like eraseLot; nothing is ever written into a TUNNEL or CARVED cell.
//
// OFF BY DEFAULT: nothing calls this module unless PW.PLATES is set - the engine is identical
// until the plate batch flips it on. Dev: pixel-world.html?plates=lab builds a demo plate.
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
  // Returns [{ x0, x1, level }] with level = the deck's top row (y), stepping only at joints.
  function plan(world, x0, x1) {
    const a = Math.max(Li(8), Math.min(x0, x1)), b = Math.min(world.width - Li(9), Math.max(x0, x1));
    if (b - a < P.MIN_W) return [];
    // the natural line, eased of single-cell noise
    const g = new Int32Array(b - a + 1);
    for (let x = a; x <= b; x += 1) {
      let s = 0, c = 0;
      for (let k = -Li(4); k <= Li(4); k += 1) { const j = Math.max(2, Math.min(world.width - 3, x + k)); s += world.groundTop[j]; c += 1; }
      g[x - a] = Math.round(s / c);
    }
    // greedy segmentation: extend a plate while the natural ground stays within STEP of the
    // segment's running median-ish anchor; close it at the step and start the next
    const plates = [];
    let s0 = 0, lo = g[0], hi = g[0];
    const close = (endI) => {
      if (endI <= s0) return;
      const level = Math.round((lo + hi) / 2) - 1;   // the deck top sits at/over the high ground
      plates.push({ x0: a + s0, x1: a + endI, level: Math.min(level, lo - 1) });
    };
    for (let i = 1; i < g.length; i += 1) {
      const nlo = Math.min(lo, g[i]), nhi = Math.max(hi, g[i]);
      if (nhi - nlo > P.STEP || Math.abs(g[i] - g[i - 1]) > P.DEEP_MAX) {
        close(i - 1);
        s0 = i; lo = g[i]; hi = g[i];
      } else { lo = nlo; hi = nhi; }
    }
    close(g.length - 1);
    // merge narrow slivers into their larger neighbour (level follows the absorber)
    for (let i = plates.length - 1; i >= 0; i -= 1) {
      if (plates[i].x1 - plates[i].x0 >= P.MIN_W) continue;
      const into = plates[i - 1] && (!plates[i + 1] || (plates[i - 1].x1 - plates[i - 1].x0) >= (plates[i + 1].x1 - plates[i + 1].x0)) ? i - 1 : i + 1;
      if (plates[into]) { plates[into][into < i ? 'x1' : 'x0'] = plates[i][into < i ? 'x1' : 'x0']; plates.splice(i, 1); }
    }
    return plates;
  }

  // ---- the builder: one plate, written cell by cell -------------------------------------------
  const TREAD = [152, 156, 150], TREAD_DARK = [118, 122, 118], SEAM = [86, 90, 88];
  const PIER_C = [124, 122, 116], WALL_C = [134, 132, 126], GALLERY_BACK = [40, 43, 46];
  const tone = (c, k) => [Math.min(255, c[0] * k) | 0, Math.min(255, c[1] * k) | 0, Math.min(255, c[2] * k) | 0];
  const rgb = (c) => PW.abgr(c[0], c[1], c[2]);
  const wet = (world, x, y) => (PW.get(world, x, y) & 63) === M.WATER;
  const guarded = (world, x, y) => (PW.getFlags(world, x, y) & (PW.FLAG.TUNNEL | PW.FLAG.CARVED)) !== 0;

  function build(world, plate, opts = {}) {
    const Q = { quiet: true };
    const owner = opts.owner || 0;
    const top = plate.level - P.DECK_T + 1;                 // deck top row (y of the walking surface is plate.level? keep: surface = top row of deck)
    const galY0 = plate.level + 1, galY1 = plate.level + P.GALLERY_H;   // the sealed band under the deck
    const put = (x, y, id, color) => {
      if (y < 3 || y > world.height - 3) return false;
      if (wet(world, x, y) || guarded(world, x, y)) return false;
      if (PW.getOwner(world, x, y) && PW.getOwner(world, x, y) !== owner) return false;
      PW.set(world, x, y, id | ((PW.hash2(x, y) & 3) << 6), Q);
      if (color) PW.setLayer(world, 'paint', x, y, rgb(color));
      if (owner) PW.setOwner(world, x, y, owner);
      return true;
    };
    let wrote = false;
    for (let x = plate.x0; x <= plate.x1; x += 1) {
      PW.refreshGroundTop(world, x);
      const g = world.groundTop[x];
      // the DECK: tread plate top course, structural slab under it
      for (let y = top; y <= plate.level; y += 1) {
        const first = y === top;
        const col = first ? ((x & 7) === 0 ? SEAM : ((x >> 2) + y) % 2 ? TREAD : TREAD_DARK) : tone(TREAD_DARK, 0.8 - 0.06 * (y - top));
        wrote = put(x, y, M.SLAB, col) || wrote;
      }
      // the GALLERY: a sealed hollow band under the deck (roots and lanes run here)
      for (let y = galY0; y <= galY1; y += 1) {
        if (wet(world, x, y) || guarded(world, x, y)) continue;
        if (PW.getOwner(world, x, y) && PW.getOwner(world, x, y) !== owner) continue;
        PW.set(world, x, y, M.AIR, Q);
        PW.setLayer(world, 'back', x, y, rgb(tone(GALLERY_BACK, ((x + y) & 3) === 0 ? 1.25 : 1)));
        PW.setFlag(world, x, y, PW.FLAG.HOLLOW, true);
        if (owner) PW.setOwner(world, x, y, owner);
        wrote = true;
      }
      // the BODY below the gallery, down to the natural ground
      const bodyTop = galY1 + 1;
      const gap = g - bodyTop;
      if (gap <= 0) continue;                                    // the ground is already there
      if (gap <= P.SHALLOW) {
        for (let y = bodyTop; y < g; y += 1) wrote = put(x, y, M.FILL, tone(PIER_C, 0.9 - 0.04 * ((y - bodyTop) % 6))) || wrote;
      } else {
        // piers and open bays: a pier column every BAY_W, PIER_W wide; the bays stay air
        const ph = (x - plate.x0) % (P.PIER_W + P.BAY_W);
        if (ph < P.PIER_W) {
          for (let y = bodyTop; y < Math.min(g, bodyTop + P.DEEP_MAX); y += 1) wrote = put(x, y, M.CONCRETE, tone(PIER_C, ph === 0 || ph === P.PIER_W - 1 ? 0.82 : 1)) || wrote;
        }
      }
    }
    // the EDGES: a head wall at each end, an apron ramp down to grade beyond it
    for (const [edge, dir] of [[plate.x0, -1], [plate.x1, 1]]) {
      for (let t = 0; t < P.EDGE_T; t += 1) {
        const x = edge + dir * t;
        if (x < 3 || x > world.width - 4) break;
        PW.refreshGroundTop(world, x);
        for (let y = top; y < Math.min(world.height - 3, Math.max(world.groundTop[x], galY1 + 1)); y += 1) {
          if (!put(x, y, M.CONCRETE, tone(WALL_C, t === 0 ? 1.08 : 1 - t * 0.05))) break;
        }
      }
      // the ramp: natural ground combed to the deck at RAMP_GRADE past the wall
      let want = plate.level - 1;
      for (let k = P.EDGE_T; k < P.EDGE_T + Li(200); k += 1) {
        const x = edge + dir * k;
        if (x < 3 || x > world.width - 4) break;
        PW.refreshGroundTop(world, x);
        const g = world.groundTop[x];
        want = Math.round(plate.level - 1 + (k - P.EDGE_T) * P.RAMP_GRADE);
        if (g <= want + 1 && g >= want - 1) break;              // met the land
        if (g > want) {                                          // fill up to the ramp line
          let filled = false;
          for (let y = want; y < g; y += 1) {
            if (wet(world, x, y) || guarded(world, x, y) || PW.getOwner(world, x, y)) break;
            PW.set(world, x, y, (y - want < Li(2) ? M.GRASS : M.SOIL) | ((PW.hash2(x, y) & 3) << 6), Q);
            filled = true;
          }
          if (!filled) break;
        } else break;                                            // the land stands above: the wall holds it
        PW.refreshGroundTop(world, x);
        if (world.surface0) world.surface0[x] = world.groundTop[x];
      }
    }
    for (let x = Math.max(3, plate.x0 - P.EDGE_T - Li(4)); x <= Math.min(world.width - 4, plate.x1 + P.EDGE_T + Li(4)); x += 1) PW.refreshGroundTop(world, x);
    if (wrote && world.stability && world.stability.disturb) {
      world.stability.disturb(Math.max(2, plate.x0 - Li(8)), Math.max(2, top - Li(8)), Math.min(world.width - 3, plate.x1 + Li(8)), Math.min(world.height - 3, plate.level + P.DEEP_MAX));
    }
    return wrote;
  }

  PW.plates = { P, plan, build };
})();
