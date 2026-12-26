'use strict';
// Settlements: the two bases and three neutral clusters, placed on terraced pads that blend into
// the terrain, with streets through the ground floors, runways, farm fields, pumps, starter mine
// tunnels down to the ore nodes and ground defences facing the enemy.
(function () {
  const PW = window.PW;
  const { M, FLAG } = PW;
  const K = PW.buildingKit;
  const { tone, mix, S } = K;
  const rgb = (c) => PW.abgr(c[0], c[1], c[2]);

  // ---- Plans ---------------------------------------------------------------------------------------
  function shuffleStyles(random) {
    const styles = ['asian', 'gothic', 'modern'];
    for (let i = styles.length - 1; i > 0; i -= 1) {
      const j = Math.floor(random() * (i + 1));
      [styles[i], styles[j]] = [styles[j], styles[i]];
    }
    return { left: styles[0], right: styles[1], neutral: styles[2] };
  }
  // Rear (map edge, pond side) to front (towards the enemy).
  function basePlan(random) {
    const pick = (list) => list[Math.floor(random() * list.length)];
    return [
      // (item 10, the user's 2026-12-10: a farm is ONE building, the farmhouse-store, its fields round it)
      { type: 'farm', variant: 'farmhouse', level: 2, rear: true, field: true },
      { type: 'core' },
      { type: 'population', variant: pick(PW.POPULATION_VARIANTS), level: 3 },
      { type: 'population', variant: pick(PW.POPULATION_VARIANTS), level: 2 },
      { type: 'population', variant: pick(PW.POPULATION_VARIANTS), level: 4, optional: true },
      { type: 'military', variant: pick(PW.MILITARY_VARIANTS), level: 3, front: true },
    ];
  }
  // Tight neutral cluster with every building type (they start out under construction).
  function neutralPlan(random) {
    const pick = (list) => list[Math.floor(random() * list.length)];
    return [
      { type: 'farm', variant: 'farmhouse', level: 1, field: true },
      { type: 'population', variant: pick(PW.POPULATION_VARIANTS), level: 1 },
      { type: 'military', variant: pick(PW.MILITARY_VARIANTS), level: 1 },
      { type: 'population', variant: pick(PW.POPULATION_VARIANTS), level: 1 },
      // (the retirement, the user's pick a: no mine buildings past the flip - the roots harvest the ore)
      ...(PW.RETIRED ? [] : [{ type: 'mine' }]),
    ];
  }

  // ---- Terrain shaping -------------------------------------------------------------------------------
  // Level the ground to padY over [x0, x1] and blend it back into the land on either side. The cut
  // or fill at each edge fades out over a batter, with a rounded shoulder and toe, adding no more
  // than `ramp` cells a column to the land's own slope: past the pad the land keeps its own shape
  // (a mountain beside a pad is not regraded), and no sheer earth face is left anywhere. Lakes and
  // ponds are left alone (no soil laid on water, no bed cut out from under it), and so is anything
  // built, paved or sown. Returns the span it shaped.
  function terracePad(world, x0, x1, padY, ramp = 0.9, opts = {}) {
    const W = world.width;
    // The land as it was, for the edges and the batters.
    const lo = Math.max(1, x0 - Li(900)), hi = Math.min(W - 2, x1 + Li(900));
    const land = world.groundTop.slice(lo, hi + 1), natural = (x) => land[x - lo];
    const smoothstep = (t) => t * t * (3 - 2 * t);
    const goals = new Map();
    for (let x = Math.max(lo, x0); x <= Math.min(hi, x1); x += 1) goals.set(x, padY);
    let from = x0, to = x1;
    for (const side of [-1, 1]) {
      const edge = side < 0 ? x0 : x1;
      if (edge < lo || edge > hi) continue;
      const h = padY - natural(edge);
      const L = Math.min(Li(880), Math.ceil(Math.abs(h) * 1.5 / ramp));
      for (let d = 1; d <= L; d += 1) {
        const x = edge + side * d;
        if (x < lo || x > hi) break;
        goals.set(x, Math.round(natural(x) + h * (1 - smoothstep(d / L))));
        if (side < 0) from = x; else to = x;
      }
    }
    // (a plate's own ramp is engineered ground too, its soil no one's: a later pad cut it away -
    // seed 7's farmhouse plant pad took plate #1's west ramp, its deck left an 11-row face over the
    // field and 32 men stood at it, 12-15. The ramp's columns are left as laid - but a defence
    // wall's emplacement (opts.overRamps) still levels its own seat over a ramp's toe: s11's at
    // 6355 needs its ground, and the line moved off it shifted the whole world's generation.)
    const rampCols = new Set();
    for (const b of world.buildings || []) {
      if (!b || !b.plate || !b.fills || b.takenUp) continue;
      for (let i = 0; i < b.fills.length; i += 2) if (goals.has(b.fills[i])) rampCols.add(b.fills[i]);
    }
    for (const [x, goal] of goals) {
      const pad = x >= x0 && x <= x1;
      if ((pad && opts.overRamps) || !rampCols.has(x)) shapeColumn(world, x, goal, pad);
    }
    // Plants and rocks that lost the ground under them (a hilltop cut away) fall, as after a blast.
    const box = { x0: from, y0: padY - Li(1200), x1: to, y1: padY + Li(300) };
    if (PW.flora) PW.flora.afterBlast(world, null, box);
    if (PW.props) PW.props.afterBlast(world, null, box);
    (world.pads || (world.pads = [])).push({ x0, x1, y: padY, from, to, edges: [padY - natural(Math.max(lo, x0)), padY - natural(Math.min(hi, x1))] });
    return { from, to };
  }
  // Cut or fill column x so its surface is at row `goal`: under a pad (or a field) topsoil, beyond
  // it grass. Water is left alone (no soil laid on water, no bed cut out from under it), and so is
  // anything built, paved or sown: nothing is dug out from under (or buried) that already stands
  // there, like a pump's plinth, and a street, a runway or a field is not re-levelled.
  // THE APPROACHES (the user's 12-25, via the Checklist; PW.PAD_APPROACHES, on): from a pad's end outward, a way at the tank's grade -
  // APPROACH_GRADE rows a column, an absolute grade - cut or filled column by column until it meets the land (within the grade's cone),
  // water (the ford's shore) or a column that is owned, paved or sown (shapeColumn's own refusals). terracePad's batter ADDS 0.9 a
  // column to the land's own slope, so a pad end against a mountain foot came out at 40-50 degrees; the s11 seat stood on a plateau
  // over a 1:1.3 bank 71 rows down to a lake - both above armour's limit (gradeLane's 0.58). Returns the columns shaped.
  // (APPROACH_MAX, APPROACH_CUT_MAX in full-scale cells: Li is declared later in this module, so it is applied at call time)
  const APPROACH_GRADE = 0.45, APPROACH_MAX = 1200, APPROACH_CUT_MAX = 120;
  function approachPad(world, edgeX, dir, padY) {
    if (PW.PAD_APPROACHES === false) return 0;
    const W = world.width, reach = Li(APPROACH_MAX), cutMax = Li(APPROACH_CUT_MAX);
    const water = (x) => (world.mat[world.groundTop[x] * W + x] & 63) === M.WATER;
    // A dry read first: the first water within the way's reach, if any (the shore the ford or the bridge starts from).
    let shore = 0;
    for (let d = 1; d <= reach; d += 1) { const x = edgeX + dir * d; if (x < 2 || x > W - 3) break; if (water(x)) { shore = x; break; } }
    let shaped = 0, flat = 0;
    // The way out: cut or filled column by column at the grade from the pad's end till the land is met within the grade's cone.
    for (let d = 1; d <= reach; d += 1) {
      const x = edgeX + dir * d;
      if (x < 2 || x > W - 3 || x === shore) break;
      const natural = world.groundTop[x];
      const lo = Math.round(padY - APPROACH_GRADE * d), hi = Math.round(padY + APPROACH_GRADE * d);   // the grade cone from the pad end
      if (natural >= lo && natural <= hi) { flat += 1; if (flat >= Li(6)) break; continue; }   // (the land is within the grade: met)
      flat = 0;
      if (natural < lo && lo - natural > cutMax) break;   // (a wall it will not cut through - a mountain's flank, the rim: the way ends at its foot)
      if (shore && natural > hi) break;   // (the land falls away toward the water: the shore's ramp below takes the descent, no fill cone to a wall)
      const goal = natural < lo ? lo : hi;   // (land above the cone: cut down to it; below: fill up to it)
      if (!shapeColumn(world, x, goal, false)) break;   // (owned, paved, sown or water: the approach stops there, honest)
      shaped += 1;
    }
    if (shore) {
      // THE SEAT CUT: where the way reaches water, the bank is a ramp CUT BACK from the shore at the grade into the land behind it, till
      // it meets the ground (s11's left seat: the plateau's 1:1.3 bank, 71 rows over 90 columns down to the lake 460 columns past the
      // site's end; at 1:2.2 the ramp runs ~158 columns back from the shore into the plateau). The ford or the bridge starts at the
      // water's level, so the ramp lands there.
      const ys = world.groundTop[shore], ripple = Li(20);
      // (the ramp's span first, nothing written: back from the shore to the last column standing over the line before the land falls
      // away under it - a shallow ripple under the line is part of the ramp, a drop of more than ripple rows (10 at k=2) ends it, the land met)
      let kEnd = 0;
      for (let k = 1; k <= reach; k += 1) {
        const x = shore - dir * k; if (x < 2 || x > W - 3 || (dir > 0 ? x < edgeX : x > edgeX)) break;   // (back to the pad's end at the most)
        const cone = Math.round(ys - APPROACH_GRADE * k), n = world.groundTop[x];
        if (n > cone) { if (n - cone > ripple) break; continue; }
        if (cone - n > cutMax) break;   // (a wall over the line it will not cut through)
        if (n < cone) kEnd = k;
      }
      for (let k = 1; k <= kEnd; k += 1) {
        const x = shore - dir * k, cone = Math.round(ys - APPROACH_GRADE * k);
        if (world.groundTop[x] === cone) continue;
        if (!shapeColumn(world, x, cone, false)) break;   // (owned, paved, sown or water: the cut stops there, honest; above the line cut, a ripple under it filled)
        shaped += 1;
      }
    }
    return shaped;
  }
  function shapeColumn(world, x, goal, pad) {
    const { mat, width: W } = world;
    const natural = world.groundTop[x];
    if (goal === natural || (mat[natural * W + x] & 63) === M.WATER) return false;
    if (PW.getOwner(world, x, natural) || PW.getOwner(world, x, natural - 1)) return false;
    if (PW.getFlags(world, x, natural) & (FLAG.ROAD | FLAG.FIELD)) return false;
    if (goal > natural) {
      // Cut: remove ground above the goal, then re-grass the new surface.
      for (let y = natural; y < goal; y += 1) {
        const id = mat[y * W + x] & 63;
        if (id !== M.AIR && id !== M.WATER) PW.set(world, x, y, M.AIR, { quiet: true });
      }
      // (the cut's re-grass respects the made-ground span too: its grass surface, buried
      // under a later street raise, was half the eternal 19 cells - the fill's lenses the
      // other half)
      const inMadeCut = (world.settlements || []).some((st) => st.madeGround && st.madeGround.ends && x >= st.madeGround.ends[0] && x <= st.madeGround.ends[1]);
      for (let y = goal; y < goal + Li(3); y += 1) {
        if ((mat[y * W + x] & 63) === M.WATER) continue;
        PW.set(world, x, y, (inMadeCut ? M.FILL : pad ? M.TOPSOIL : M.GRASS) | (PW.hash2(x, y) & 3) << 6, { quiet: true });
      }
      for (let y = goal - Li(200); y < goal; y += 1) PW.setLayer(world, 'deco', x, y, 0);
    } else {
      // Fill: soil up to the goal, grass on top outside the pads.
      // (inside a town's made-ground span the ground IS made ground: a re-seat's pad fill
      // wrote grass and topsoil lenses through the street's bedded band, and the pipes'
      // band read them as never-dug soil - the eternal 19 cells, unmoved across seeds,
      // matrices and every fix aimed at the wrong author)
      const inMade = (world.settlements || []).some((st) => st.madeGround && st.madeGround.ends && x >= st.madeGround.ends[0] && x <= st.madeGround.ends[1]);
      for (let y = goal; y < natural; y += 1) {
        const id = inMade ? M.FILL : y < goal + Li(3) && !pad ? M.GRASS : y < goal + Li(14) ? M.TOPSOIL : M.SOIL;
        PW.set(world, x, y, id | (PW.hash2(x, y) & 3) << 6, { quiet: true });
        PW.setLayer(world, 'deco', x, y, 0);   // whatever stood here is buried by the fill
      }
    }
    // Wild deco above the new ground in the pad is cleared (grass regrows on the shoulders).
    if (pad) for (let y = goal - Li(60); y < goal + Li(4); y += 1) PW.setLayer(world, 'deco', x, y, 0);
    return true;
  }
  // The deepest cut or fill a pad laid out on the land may take (about 1.4 m): deeper than that,
  // the pad does not belong there.
  const PAD_DEPTH = Math.max(1, Math.round(20 / ((PW.SCALE && PW.SCALE.k) || 1)));
  // How far the ground over [x0, x1] strays from the level padY (the deepest cut or fill a pad
  // there would need).
  function padDepth(world, x0, x1, padY) {
    let worst = 0;
    for (let x = x0; x <= x1; x += 1) worst = Math.max(worst, Math.abs(world.groundTop[x] - padY));
    return worst;
  }
  // How far from x towards `dir` (up to `limit`) the land stays dry and gentle enough to plough:
  // no steeper than about 1 in 2, judged over 16 columns (the land's small ripples don't count).
  function ploughable(world, x, dir, limit) {
    let d = 0;
    for (; d < limit; d += 1) {
      const k = x + dir * d;
      if (k < Li(40) || k > world.width - Li(40) || (PW.get(world, k, world.groundTop[k]) & 63) === M.WATER) break;
      if (d >= Li(16) && Math.abs(world.groundTop[k] - world.groundTop[k - dir * Li(16)]) > 9 * Li(16) / 16) break;
    }
    return d;
  }
  // The level that needs the least earthwork over [x0, x1]: the median of the ground there.
  function medianGround(world, x0, x1) {
    const rows = [];
    for (let x = x0; x <= x1; x += 1) rows.push(world.groundTop[x]);
    rows.sort((p, q) => p - q);
    return rows[rows.length >> 1];
  }

  // ---- Street paving (district paving palettes from the style lab, scaled) ----------------------------
  const PAVING = {
    gothic: { paving: [128, 122, 118], joint: [80, 74, 72], base: [70, 62, 58] },
    asian: { paving: [176, 156, 120], joint: [120, 70, 50], base: [96, 80, 60] },
    modern: { paving: [64, 66, 72], joint: [226, 190, 60], base: [44, 44, 48] },
  };
  // ---- Road foundations -------------------------------------------------------------------------------
  // Under the paving a road is built up in courses, as in a road cutting: a base course of crushed
  // stone (dark grey with pale chips), a sub-base of sand and gravel with pebbles, then the subgrade,
  // the land itself compacted (darker, with fine cracks), whose foot wanders into the undisturbed
  // ground. Each style lays its own upper courses: setts sit on a sand bed and broken-granite
  // hardcore, stone slabs on a lime-sand bed and a tamped earth crust. The base and sub-base are
  // wider than the paving, their edges battered back into the ground beside the road.
  const BASE_ROWS = 4, SUBBASE_ROWS = 3, SUBGRADE_ROWS = 3;
  const ROAD_DEPTH = 4 + BASE_ROWS + SUBBASE_ROWS + SUBGRADE_ROWS;   // (paving rows first)
  // (the rescale, PW.SCALE: the rows above are today's; a street is laid in world rows - PAVE_W of
  // paving - each world row's course read at today's row row x k; all as before at the default)
  const SCALE_K = (PW.SCALE && PW.SCALE.k) || 1;
  const Li = (n) => (SCALE_K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / SCALE_K)));
  const PAVE_W = Li(4);
  function naturalColor(world, x, y, m) {
    const id = m & 63, c = PW.unpack(PW.mat.palettes[id][(m >> 6) * 2]);
    const soil = world.soil, k = 1 - Math.min(0.28, Math.max(0, y - (world.surface0 || world.groundTop)[x]) / 1260);
    const t = soil && (id === M.SOIL || id === M.CLAY || id === M.LOOSE_SOIL) ? [soil.tint[x * 3] / 256, soil.tint[x * 3 + 1] / 256, soil.tint[x * 3 + 2] / 256] : [1, 1, 1];
    return [c[0] * t[0] * k, c[1] * t[1] * k, c[2] * t[2] * k];
  }
  // The course `row` cells below the street's top (4 = first row under the paving) at (x, y).
  function roadCourse(world, style, x, y, row, m, wx = x) {
    const h = PW.hash2(x, y * 7 + 3), piece = PW.hash2(x >> 1, y);   // (chips and pebbles two cells long)
    if (row < 4 + BASE_ROWS) {
      if (style === 'gothic' && row === 4) return { id: M.FILL, color: (h & 3) ? [176, 160, 124] : [190, 176, 140] };       // setts' sand bed
      if (style === 'asian') return { id: M.FILL, color: row < 7 ? ((h & 7) ? [206, 198, 172] : [222, 214, 192]) : (x % 6 === 0 ? [126, 106, 76] : [148, 126, 90]) };   // lime-sand bed, tamped crust
      if (style === 'gothic') return { id: M.FILL, color: (piece & 7) === 0 ? [138, 82, 62] : (piece & 7) < 3 ? [124, 120, 118] : [86, 82, 80] };   // hardcore
      return { id: M.FILL, color: (piece & 7) < 2 ? [172, 170, 162] : (piece & 7) < 4 ? [114, 116, 118] : (h & 1) ? [62, 64, 68] : [74, 76, 80] };   // crushed stone
    }
    if (row < 4 + BASE_ROWS + SUBBASE_ROWS) {
      const pebble = PW.hash2(x >> 1, y >> 1) & 15;
      return { id: M.FILL, color: pebble === 0 ? [122, 112, 100] : pebble === 1 ? [148, 98, 70] : pebble === 2 ? [196, 184, 160] : (h & 3) ? [170, 146, 106] : [184, 160, 120] };
    }
    // Subgrade: the land itself, compacted; fine cracks run down through it.
    const c = naturalColor(world, wx, y, m), crack = PW.hash2(x - (y >> 1), y >> 2) % 19 === 0;
    const k = crack ? 0.62 : 0.84;
    return { id: m & 63, color: [c[0] * k, c[1] * k, c[2] * k], natural: true };
  }
  function layRoadBase(world, x, top, style, rows = ROAD_DEPTH) {
    const { mat, width: W } = world;
    // (the subgrade's foot wanders a row or two into the ground under it)
    const last = Math.round(Math.min(rows, ROAD_DEPTH - 2 + (PW.hash2(x >> 2, 0x5b6) % 3)) / SCALE_K);
    for (let row = PAVE_W; row < last; row += 1) {
      const y = top + row;
      if (y >= world.height - 30) break;
      const m = mat[y * W + x], id = m & 63;
      if (!PW.mat.terrain[id] || id === M.FILL || id === M.SLAB || id === M.COURSE || id === M.ORE || id === M.BEDROCK || id === M.WATER) continue;
      if (PW.getOwner(world, x, y) || (PW.getFlags(world, x, y) & (FLAG.TUNNEL | FLAG.ROAD))) continue;
      const course = roadCourse(world, style, x * SCALE_K, y, row * SCALE_K, m, x);
      if (!course.natural) PW.set(world, x, y, course.id | (PW.hash2(x, y) & 3) << 6, { quiet: true });
      PW.setLayer(world, 'paint', x, y, rgb(course.color.map((v) => Math.round(v))));
    }
  }
  // No void under the beds (the user's, 2026-12-06): a bed, step or ramp laid over a falling
  // slope left a wedge of air beneath - roofed man-made, no back wall, drawn as a black cave
  // and sitting as a water and stability trap under the road. The wedge is filled with made
  // ground down to the land. What is NOT a wedge is left alone: a bridge spans on purpose; a
  // tunnel, gallery or any owned or back-walled space is a room; water lies where it lies; and
  // a fall deeper than the lane bank's cap is the land's own, a bridge's or a tunnel's job.
  const MADE_ROOF = new Set([M.ASPHALT, M.ROADBED, M.FILL, M.SLAB, M.COURSE, M.FOUNDATION, M.CONCRETE]);
  function underpin(world, xa, xb) {
    const a = Math.max(1, Math.min(xa, xb)), b = Math.min(world.width - 2, Math.max(xa, xb));
    // (the cap matches the seam width the lane bank hands over, not its depth cap: the shape's
    // mid-slopes leave step-wedges of 40-50 rows under the forecourt roads, and the user's rule
    // is that none is left; a fall deeper than this is a chasm for a bridge or a tunnel)
    const CAP = Li(120);
    for (let x = a; x <= b; x += 1) {
      // (a stale ground line is healed first: a seat's raw cut left groundTop claiming a row of
      // open air - the render then drew the sky under it as a cave, and no wedge could even be
      // judged from it. Building cells are not skyline by design, so the line falls to the land.)
      if ((PW.get(world, x, world.groundTop[x]) & 63) === M.AIR) PW.refreshGroundTop(world, x);
      const g = world.groundTop[x];
      // (EVERY roof down the band is judged with the pocket under it - picking one roof per
      // column let the buried footing below a wedge claim the roof's place, and the wedge
      // between the two stood through three probes)
      let y = Math.max(1, g - Li(2));
      const yEnd = Math.min(world.height - 2, g + Li(100));
      while (y < yEnd) {
        const id = PW.get(world, x, y) & 63;
        if (id === M.BRIDGE) break;
        let roof = -1, owned = 0, cap = CAP;
        if (id !== M.AIR) {
          const o = PW.getOwner(world, x, y);
          if (MADE_ROOF.has(id) && !o) { roof = y; owned = 0; }
          else if (o > 0 && o < 50000) { roof = y; owned = o; }
          // (the supply line's own cells: a one-or-two-cell air gap directly under a pipe is a
          // bedding seam - the probe's last seven cells across three seeds - and gets its
          // bedding; anything deeper under the line is the bundle's gallery and stays)
          else if (o >= 60000 && id === M.PIPE) { roof = y; owned = 0; cap = Li(4); }
        }
        if (roof < 0) { y += 1; continue; }
        // (the walk STOPS at an owned cell, a flagged gallery or a back-walled room and fills
        // what lies above it: the bundle keeps its gallery, the wedge over it still goes)
        let foot = roof + 1, blockedAt = false;
        while (foot < world.height - 2 && foot - roof <= cap) {
          const fid = PW.get(world, x, foot) & 63;
          if (fid !== M.AIR) break;
          if (PW.getOwner(world, x, foot) || (PW.getFlags(world, x, foot) & (FLAG.TUNNEL | FLAG.HOLLOW | FLAG.HATCH)) || PW.getLayer(world, 'back', x, foot)) { blockedAt = true; break; }
          foot += 1;
        }
        if (foot > roof + 1 && foot - roof <= cap) {
          // (under a BUILDING'S roof the pocket is that building's own room - a canvas band
          // below the grade, a gate hall, the space its legs stand over: it gets a back wall
          // and stays open for whatever passes there; an unowned bed's wedge fills solid)
          if (owned) {
            for (let yy = roof + 1; yy < foot; yy += 1) PW.setLayer(world, 'back', x, yy, rgb(tone(TUNNEL.back, (PW.hash2(x, yy) & 15) === 0 ? 0.82 : 0.68)));
          } else {
            for (let yy = roof + 1; yy < foot; yy += 1) PW.set(world, x, yy, M.FILL | (PW.hash2(x, yy) & 3) << 6, { quiet: true });
          }
        }
        y = Math.max(foot, roof + 1) + (blockedAt ? 1 : 0);
      }
    }
  }
  // Where a run of road ends, its base and sub-base reach on under the ground beside it, battered
  // back at about 1:1.2 (deeper rows reach further).
  function flareRoadBase(world, end, side, top, style) {
    const { mat, width: W } = world;
    for (let d = 1; d <= Li(6); d += 1) {
      const x = end + side * d;
      if (x < 1 || x >= W - 1 || (PW.getFlags(world, x, world.groundTop[x]) & FLAG.ROAD)) break;
      for (let row = Math.round((4 + Math.ceil(d * SCALE_K * 1.2)) / SCALE_K); row < Math.round((4 + BASE_ROWS + SUBBASE_ROWS) / SCALE_K); row += 1) {
        const y = top + row;
        if (y < world.groundTop[x] + Li(2)) continue;
        const m = mat[y * W + x], id = m & 63;
        if (!PW.mat.terrain[id] || id === M.FILL || id === M.SLAB || id === M.COURSE || id === M.ORE || id === M.WATER) continue;
        if (PW.getOwner(world, x, y) || (PW.getFlags(world, x, y) & FLAG.TUNNEL)) continue;
        const course = roadCourse(world, style, x * SCALE_K, y, row * SCALE_K, m, x);
        PW.set(world, x, y, course.id | (PW.hash2(x, y) & 3) << 6, { quiet: true });
        PW.setLayer(world, 'paint', x, y, rgb(course.color.map((v) => Math.round(v))));
      }
    }
  }
  // The street's top row is padY, or padY(x) where it follows the ground (null: no street there).
  // THE URBAN SKIN (three layers, plan 5, behind BACK_GRID): a town's ground reads as CONCRETE.
  // The street itself is levelled and paved (road work, kept); this takes the EXPOSED natural
  // surface beside and behind it - where the yards, pads and plates used to lay their decks -
  // and skins its top two rows in the style's own concrete tones. Ground only: never a road's
  // paving, never water, a tunnel, anyone's cells or the supply line's bed; the shape of the
  // land is untouched (the user's rule) - only its coat changes.
  // (ONE coat, of the land's own ground: groundTop reads through concrete, so a column already skinned
  // read its ground two rows down and the next repave coated those too - over a heap on a plate's deck,
  // coat on coat till a lump of concrete stood ten rows over the deck (s7's right base, PS's round 2,
  // 12-14; a column of it up a 25-row face on s3); and loose stuff landing round a wreck on a deck was
  // crusted into a wall with an overhang that held 29 tanks (s11, 7298123). A column with its skin on
  // is let be; heaps, debris, rubble, ruin and wreck keep their own stuff.)
  const SKINNABLE = new Uint8Array(64);
  for (const id of [M.GRASS, M.TOPSOIL, M.SOIL, M.CLAY, M.GRAVEL, M.STONE, M.SAND, M.FILL]) SKINNABLE[id] = 1;
  function urbanSkin(world, x0, x1, styleAt) {
    if (!PW.BACK_GRID) return;
    for (let x = Math.max(2, x0); x <= Math.min(world.width - 3, x1); x += 1) {
      const gt = world.groundTop[x];
      if (gt === undefined || gt >= world.height - 3) continue;
      let skinned = false;
      for (let y = gt - 1; y >= Math.max(2, gt - 3) && !skinned; y -= 1) if ((PW.get(world, x, y) & 63) === M.CONCRETE && !PW.getOwner(world, x, y)) skinned = true;
      if (skinned) continue;
      for (let r = 0; r < 2; r += 1) {
        const y = gt + r;
        const id = PW.get(world, x, y) & 63;
        if (!SKINNABLE[id]) continue;
        if (PW.getOwner(world, x, y) || (PW.getFlags(world, x, y) & (FLAG.ROAD | FLAG.TUNNEL | FLAG.HOLLOW))) continue;
        const P = PAVING[styleAt(x)] || PAVING.modern;
        const px = x * SCALE_K;
        const color = r === 1 ? tone(P.base, 0.92) : (px + r * 7) % 13 === 0 ? P.joint : tone(P.paving, (PW.hash2(px >> 2, gt >> 2) & 1) ? 1.03 : 0.94);
        PW.set(world, x, y, M.CONCRETE | ((PW.hash2(x, y) & 3) << 6), { quiet: true });
        PW.setLayer(world, 'paint', x, y, rgb(color));
      }
    }
  }
  function paveStreet(world, x0, x1, padY, styleAt) {
    const topAt = (x) => (typeof padY === 'function' ? padY(x) : padY);
    for (const [end, side] of [[x0, -1], [x1, 1]]) {
      const top = topAt(end);
      if (top !== null && top !== undefined) flareRoadBase(world, end, side, top, styleAt(end));
    }
    for (let x = x0; x <= x1; x += 1) {
      const top = topAt(x);
      if (top === null || top === undefined) continue;
      const style = styleAt(x);
      layRoadBase(world, x, top, style);
      const P = PAVING[style];
      // (the paving stops two rows - the bundle's sand bed - above the supply line: where a
      // line runs shallow under a street, the four paving rows had turned its bed into road
      // bed, and the bundle lay unbedded under the street. Origin raced into it one run in
      // two; the lane-keeper's tick-1 repave did it every time. The bed is the line's.)
      let rows = PAVE_W;
      for (let r = 0; r < Li(7); r += 1) {
        const yy = top + r, bid = PW.get(world, x, yy) & 63;
        if (bid === M.PIPE || PW.getOwner(world, x, yy) >= 60000 || (PW.getFlags(world, x, yy) & FLAG.HOLLOW)) { rows = Math.min(PAVE_W, r - Li(2)); break; }
      }
      if (rows < 1) continue;
      for (let row = 0; row < rows; row += 1) {
        const y = top + row;
        const id = PW.get(world, x, y) & 63;
        if (!PW.mat.ground[id] || id === M.WATER) continue;
        let color;
        // (the paving's pattern at today's grain: this world row and column times k)
        const pr = row * SCALE_K, px = x * SCALE_K;
        if (pr === 3) color = P.base;
        else if (style === 'modern') color = pr === 0 && px % 48 < 24 ? (px % 48 < 2 ? P.joint : P.paving) : pr === 1 && px % 24 < 12 ? tone(P.paving, 0.86) : P.paving;
        else if (style === 'gothic') color = (px + pr * 6) % 9 === 0 || pr === 2 ? P.joint : tone(P.paving, (PW.hash2(px >> 3, pr) & 1) ? 1.06 : 0.95);
        else color = (px + pr * 9) % 18 === 0 || pr === 2 ? P.joint : tone(P.paving, (PW.hash2(px / 18 | 0, pr) & 1) ? 1.04 : 0.96);
        if (row === 0 && (PW.hash2(x, y) & 15) === 0) color = tone(color, 0.9);
        PW.set(world, x, y, row === 0 ? M.ASPHALT : M.ROADBED, { quiet: true });
        PW.setLayer(world, 'paint', x, y, rgb(color));
        PW.setFlag(world, x, y, FLAG.ROAD);
      }
    }
    // (every pave sweep re-checks its own span for wedges: gen and the lane-keeper's repaves
    // go through here alike)
    underpin(world, x0 - Li(12), x1 + Li(12));
  }
  // Runways by faction: modern - pale concrete slabs with white markings and blue edge lights;
  // asian - dark asphalt with a yellow dashed centre line and white edges, amber lights; gothic -
  // worn asphalt patched with darker repairs, faded markings, warm white lights.
  const RUNWAY = {
    modern: { top: [146, 144, 136], seam: [112, 110, 104], base: [96, 94, 90], mark: [236, 236, 230], centre: [236, 236, 230], light: [110, 180, 255], slab: 20 },
    asian: { top: [52, 54, 58], seam: [44, 46, 50], base: [36, 36, 40], mark: [232, 232, 226], centre: [232, 196, 52], light: [255, 176, 70], slab: 0 },
    gothic: { top: [72, 72, 74], seam: [56, 56, 58], base: [44, 44, 46], mark: [198, 196, 188], centre: [198, 196, 188], light: [255, 228, 170], slab: 0, patched: true },
  };
  function paveRunway(world, from, direction, length, padY, style = 'modern') {
    const R = RUNWAY[style] || RUNWAY.modern;
    // (the rescale: laid in PAVE_W world rows; its slabs, repairs and markings read at today's grain -
    // row, column and length times k - so the strip keeps its look; as it was at the default)
    const LEN = length * SCALE_K;
    for (let i = 0; i < length; i += 1) {
      const x = from + direction * i;
      const xi = x * SCALE_K, ii = i * SCALE_K;
      for (let row = 0; row < PAVE_W; row += 1) {
        const y = padY + row, pr = row * SCALE_K;
        let color = pr === 3 ? R.base : R.top;
        if (R.slab && pr < 3 && mod(xi, R.slab) === 0) color = R.seam;                             // slab joints
        if (R.patched && pr < 2 && (PW.hash2(Math.floor(xi / 14), 3) % 4) === 0) color = tone(R.top, 0.82);   // repairs
        if (pr === 0 && ii % 60 < 30 && ii > 20 && ii < LEN - 40) color = R.centre;               // centre line
        if (pr === 0 && ii > LEN - 30 && ii % 6 < 3) color = R.mark;                              // threshold bars
        if (R.patched && pr === 0 && color === R.mark && (PW.hash2(xi, 9) & 3) === 0) color = tone(R.mark, 0.7);   // worn paint
        if (pr === 1 && (PW.hash2(x, y) & 7) === 0) color = tone(color, 1.12);
        PW.set(world, x, y, row === 0 ? M.ASPHALT : M.ROADBED, { quiet: true });
        PW.setLayer(world, 'paint', x, y, rgb(color));
        PW.setFlag(world, x, y, FLAG.ROAD);
      }
      for (let y = padY - Li(60); y < padY; y += 1) PW.setLayer(world, 'deco', x, y, 0);
      // Edge lights on short posts.
      // (a post stands only in the open: where a street runs on over the strip's end, none is buried in it)
      if ((SCALE_K === 1 ? i % 30 === 6 : i % Li(30) === Li(6)) && (PW.get(world, x, padY - 1) & 63) === M.AIR && (PW.get(world, x, padY - 2) & 63) === M.AIR) { PW.setLayer(world, 'deco', x, padY - 1, rgb([40, 40, 44])); PW.setLayer(world, 'deco', x, padY - 2, rgb(R.light)); }
    }
    // (a runway laid at match time over the shape's slopes left wedge hollows under its apron
    // ends, outside any paveStreet span: the strip sweeps itself)
    underpin(world, Math.min(from, from + direction * length) - Li(12), Math.max(from, from + direction * length) + Li(12));
  }
  const mod = (a, n) => ((a % n) + n) % n;

  // ---- Farms: wheat field and shore pump ----------------------------------------------------------------
  // A field is a surface, like a road: its tilled rows carry the FIELD flag. A field never goes
  // over a road, and never over anything a building owns (a building standing on a field keeps it
  // under its floor). field.columns is what was sown, field.alive what is still field: together
  // with the crop's growth they set the farm's SM output. A field follows the land: `surface` is its
  // row, or a function giving its row at each column (field.ys; field.y is its middle row).
  const fieldY = (field, x) => (field.ys ? field.ys[Math.max(0, Math.min(field.ys.length - 1, x - field.x0))] : field.y);
  function sowField(world, x0, x1, surface, random) {
    const ys = new Int32Array(x1 - x0 + 1);
    for (let x = x0; x <= x1; x += 1) ys[x - x0] = typeof surface === 'function' ? surface(x) : surface;
    const sorted = Array.from(ys).sort((p, q) => p - q);
    const field = { x0, x1, y: sorted[sorted.length >> 1], ys, growth: 0.55 + random() * 0.4, stalks: [], columns: 0, alive: 0 };
    let first = -1, last = -1;
    for (let x = x0; x <= x1; x += 1) {
      const padY = ys[x - x0];
      if (PW.getFlags(world, x, padY) & FLAG.ROAD) continue;
      if (PW.getOwner(world, x, padY)) continue;
      let sown = false;
      for (let row = 0; row < Li(3); row += 1) {
        const y = padY + row;
        if (!PW.mat.ground[PW.get(world, x, y) & 63] || PW.getOwner(world, x, y)) continue;
        PW.set(world, x, y, M.TOPSOIL | (row << 6), { quiet: true });
        const furrow = ((x * SCALE_K) % 6) < 3;                                   // dark furrows between the rows
        PW.setLayer(world, 'paint', x, y, rgb(row === 0 ? (furrow ? [48, 37, 28] : [82, 63, 45]) : [64, 49, 35]));
        PW.setFlag(world, x, y, FLAG.FIELD);
        sown = true;
      }
      if (sown) { field.columns += 1; if (first < 0) first = x; last = x; }
    }
    // The field ends where its sowing ends: a road or a yard at its edge trims it, never
    // stands inside it unsown (seed 11: a street end over farm 24's first five columns).
    if (first > x0 || (last >= 0 && last < x1)) {
      field.ys = ys.slice(first - x0, last - x0 + 1);
      field.x0 = first; field.x1 = last;
    }
    field.alive = field.columns;
    drawCrop(world, field);
    return field;
  }
  // Columns of a field still under crop (a road laid over part of it takes those away).
  function recountField(world, field) {
    let alive = 0;
    for (let x = field.x0; x <= field.x1; x += 1) if (PW.getFlags(world, x, fieldY(field, x)) & FLAG.FIELD) alive += 1;
    field.alive = alive;
    return alive;
  }
  // Draw (or redraw) a field's wheat at its current growth: green shoots when young, golden ears
  // when ripe. Stalks only grow from tilled soil that is still there, into open air.
  // The crop: maize in dense rows, as in the field references. Young plants are short green shoots;
  // grown ones are tall green stalks (taller than a trooper) with leaves arching out and golden
  // tassels on top; ripe ones dry to straw gold. Nothing is drawn inside a building or over a yard
  // prop, and only on ground that is still field.
  const MAIZE = { stalk: [[66, 108, 44], [80, 124, 50]], leaf: [[92, 146, 58], [70, 118, 46], [108, 160, 66]],
    tassel: [[226, 200, 112], [204, 174, 92], [240, 216, 132]], straw: [[196, 168, 96], [176, 148, 80]], strawLeaf: [[170, 142, 74], [150, 124, 64]],
    husk: [[220, 196, 120], [196, 170, 100]] };
  function drawCrop(world, field) {
    const { x0, x1, growth } = field;
    const base = (x) => fieldY(field, x);
    const open = (x, y) => (PW.get(world, x, y) & 63) === M.AIR && !(PW.getFlags(world, x, y) & FLAG.CHARRED)
      && !PW.getLayer(world, 'back', x, y) && !PW.getOwner(world, x, y) && (!PW.getLayer(world, 'deco', x, y) || (PW.getFlags(world, x, y) & FLAG.FLORA));
    for (let x = x0 - Li(4); x <= x1 + Li(4); x += 1) {
      const b = base(x);
      for (let i = 1; i <= Li(36); i += 1) {
        if (PW.getFlags(world, x, b - i) & FLAG.FLORA) { PW.setLayer(world, 'deco', x, b - i, 0); PW.setFlag(world, x, b - i, FLAG.FLORA | FLAG.WOOD | FLAG.CHARRED | FLAG.FIELD, false); }
      }
    }
    field.stalks = [];
    const put = (x, y, color) => {
      if (x < x0 - Li(3) || x > x1 + Li(3) || !open(x, y)) return false;
      PW.setLayer(world, 'deco', x, y, rgb(color));
      PW.setFlag(world, x, y, FLAG.FLORA);
      // (the user's 12-12 item 3: under the layers switch a crop cell carries FIELD, and the
      // renderer draws FIELD deco in the MIDDLE pass - crops behind the units, trees in front)
      if (PW.BACK_GRID) PW.setFlag(world, x, y, FLAG.FIELD);
      return true;
    };
    const ripe = growth >= 0.85, young = growth < 0.4;
    for (let x = x0; x <= x1; x += Li(2)) {
      const padY = base(x);
      if (!(PW.getFlags(world, x, padY) & FLAG.FIELD)) continue;
      const full = Li(24) + (PW.hash2(x, 41) % Li(9));                      // 1.7-2.3 m
      const h = Math.max(Li(2), Math.round(full * Math.min(1, growth * 1.1)));
      field.stalks.push({ x, h });
      const pick = (list, k) => list[PW.hash2(x, k) % list.length];
      for (let i = 1; i <= h; i += 1) {
        const top = i > h - Li(4) && !young;
        const color = young ? pick(MAIZE.leaf, i) : top ? (ripe ? pick(MAIZE.husk, i) : pick(MAIZE.tassel, i)) : ripe ? pick(MAIZE.straw, i) : pick(MAIZE.stalk, i);
        if (!put(x, padY - i, color)) break;
        // Leaves arch out from the stalk every few cells, on alternating sides, drooping at the tip.
        if (!top && i > Li(3) && (i * SCALE_K + (PW.hash2(x, 7) & 3)) % 5 === 0) {
          const side = ((i * SCALE_K / 5) | 0) % 2 ? 1 : -1, leaf = ripe ? pick(MAIZE.strawLeaf, i) : pick(MAIZE.leaf, i + 1);
          put(x + side, padY - i - 1, leaf); put(x + Li(2) * side, padY - i - 1, leaf); put(x + Li(3) * side, padY - i, leaf);
          if (!young) put(x + Li(4) * side, padY - i + 1, leaf);
        }
        // An ear of corn halfway up a grown stalk.
        if (!young && i === Math.round(h * 0.55)) put(x + 1, padY - i, pick(MAIZE.husk, i));
      }
      // The tassel's side spikes.
      if (!young && h > Li(6)) { put(x - 1, padY - h + 1, pick(MAIZE.tassel, 3)); put(x + 1, padY - h + Li(2), pick(MAIZE.tassel, 4)); }
    }
  }
  // (CHAMBER: the reach the old pump chamber took round its intake - kept as the strip a lake's
  // intake reserves, so the wild growth still grows the world it always did; see pumpSite)
  const CHAMBER = Object.freeze({ half: Li(28), height: Li(30), wall: Li(4), cover: Li(10) });
  const PUMP_STEEL = [122, 130, 136];
  // Where a farm's intake goes on this lake: wholly under the water, where the floor round it
  // is gentle, nearest the given shore (over the deepest spot, if the floor is uneven
  // everywhere). Split out of lakePump for N62: a lake that already has its one intake still
  // RESERVES the strip a second would have taken, so the wild growth sees the same world.
  function pumpSite(world, lake, towardX, taken = () => false) {
    const near = towardX < lake.x ? -1 : 1, shore = near < 0 ? lake.left : lake.right;
    const bedAt = (x) => PW.supportBelow(world, x, world.groundTop[x], true);
    const wetAt = (x) => (PW.get(world, x, world.groundTop[x]) & 63) === M.WATER;
    const reach = CHAMBER.half + CHAMBER.wall;
    let best = null, deepest = null;
    for (let x = lake.left + reach + Li(4); x <= lake.right - reach - Li(4); x += Li(2)) {
      if (taken(x)) continue;
      let top = Infinity, low = -Infinity, wet = true;
      for (let k = -reach; k <= reach; k += 1) {
        const b = bedAt(x + k);
        top = Math.min(top, b); low = Math.max(low, b);
        if (!wetAt(x + k)) wet = false;
      }
      if (!wet) continue;
      if (!deepest || low > deepest.low) deepest = { x, top, low };
      if (low - top > Li(24)) continue;
      const score = Math.abs(x - shore) + (low - top) * 2;
      if (!best || score < best.score) best = { x, score, top, low };
    }
    const at = best || deepest;
    if (!at) return null;
    return { cx: at.x, near, low: at.low, left: at.x - reach, right: at.x + reach };
  }
  // N160 (the user's, 2026-11-27): no pump design - the pipe just connects to the body of water. The
  // farm's water pipe comes up through the ground under the lake and opens in its bed: a short
  // perforated end set flush in the floor, the pipe straight down from it to the depth the water
  // main runs at. No chamber, no machine, no core of its own; the water is metered as before (no
  // cell is taken out of the lake).
  const INTAKE_DOWN = Li(16);   // rows of pipe from the bed down to where the main's riser takes it
  function lakePump(world, lake, towardX, style, owner, taken = () => false) {
    const site = pumpSite(world, lake, towardX, taken);
    if (!site) return null;
    const cx = site.cx;
    const bedAt = (x) => PW.supportBelow(world, x, world.groundTop[x], true);
    const put = (x, y, id, color) => {
      PW.set(world, x, y, id, { quiet: true });
      PW.setLayer(world, 'paint', x, y, rgb(color));
      PW.setOwner(world, x, y, owner);
    };
    const bed = bedAt(cx);
    let low = bed;
    for (let dx = -Li(3); dx <= Li(3); dx += 1) low = Math.max(low, bedAt(cx + dx));
    // the open end flush in the bed: perforated, the water's way in
    for (let dx = -Li(2); dx <= Li(2); dx += 1) put(cx + dx, bedAt(cx + dx), M.PIPE, (dx & 1) ? [40, 46, 52] : PUMP_STEEL);
    // the pipe straight down out of it, three wide, its casing lit on the left and shaded on the right
    const bottom = low + INTAKE_DOWN;
    for (let y = bed + 1; y <= bottom; y += 1) for (let dx = -1; dx <= 1; dx += 1) put(cx + dx, y, M.PIPE, dx < 0 ? [150, 156, 160] : dx > 0 ? [70, 76, 82] : [118, 124, 130]);
    return { x: cx, y: bottom - 1, left: cx - Li(3), right: cx + Li(3), lake, intakeX: cx, intake: true,
      span: [cx - Li(3), cx + Li(3)],
      box: { x0: cx - 4, x1: cx + 4, y0: bed - 2, y1: bottom + 2 } };
  }
  // N50: a world-drawn work (the lake pump) captured as a print - the cells repair rebuilds
  // it from, the way a canvas serves a stamped building. Owner-filtered over the given box;
  // solid cells keep their material and paint, room cells their back wall.
  function capturePrint(world, owner, box) {
    const cells = [];
    for (let y = box.y0; y <= box.y1; y += 1) for (let x = box.x0; x <= box.x1; x += 1) {
      if (PW.getOwner(world, x, y) !== owner) continue;
      const mat = PW.get(world, x, y);
      const back = PW.getLayer(world, 'back', x, y);
      if (!(mat & 63) && !back) continue;
      cells.push({ x, y, mat: (mat & 63) ? mat : 0, paint: PW.getLayer(world, 'paint', x, y), back });
    }
    return { box, cells };
  }
  // Called once generation is COMPLETE (after pipes and made ground): every pump's cells, as
  // the world finally stands, become the print its repair rebuilds from (N50).
  function capturePumpPrints(world) {
    for (const b of world.buildings || []) {
      if (!b || !b.pump || b.prints) continue;
      b.prints = [capturePrint(world, b.id, b.pump.box)];
      b.printList = null;
    }
  }

  // ---- Tunnels: lined shafts, drifts and rooms (tunnel network lab look) ---------------------------------
  const TUNNEL = { back: [24, 23, 22], floor: [44, 36, 28], prop: [76, 54, 32], lamp: [255, 220, 140], rail: [150, 112, 62], rung: [214, 178, 112] };
  // Carve an axis-aligned interior box; line its rim with orange LINING where it meets ground.
  function carveBox(world, x0, y0, x1, y1, owner, lining = Li(4)) {
    const { mat, width: W } = world;
    for (let y = y0 - lining; y <= y1 + lining; y += 1) {
      for (let x = x0 - lining; x <= x1 + lining; x += 1) {
        if (!PW.inside(world, x, y)) continue;
        const interior = x >= x0 && x <= x1 && y >= y0 && y <= y1;
        const id = mat[y * W + x] & 63;
        if (interior) {
          if (id !== M.AIR) PW.set(world, x, y, M.AIR, { quiet: true });
          const fromTop = y - y0, fromBottom = y1 - y;
          const color = fromBottom < Li(3) ? TUNNEL.floor : tone(TUNNEL.back, fromTop < Li(4) ? 0.8 : (PW.hash2(x, y) & 15) === 0 ? 1.25 : 1);
          PW.setLayer(world, 'back', x, y, rgb(color));
          PW.setFlag(world, x, y, FLAG.TUNNEL | FLAG.CARVED);
          PW.setLayer(world, 'deco', x, y, 0);
        } else if (PW.getFlags(world, x, y) & FLAG.CARVED) {
          continue;
        } else if (id !== M.AIR && id !== M.WATER && id !== M.ORE && id !== M.BEDROCK && !PW.mat.structural[id]) {
          PW.set(world, x, y, M.LINING, { quiet: true });
        }
        if (owner) PW.setOwner(world, x, y, owner);
      }
    }
  }
  function tunnelLamps(world, x0, x1, ceilingY, step = Li(64)) {
    for (let x = x0 + Li(20); x <= x1 - Li(10); x += step) {
      for (let dx = -Li(2); dx <= Li(2); dx += 1) PW.setLayer(world, 'back', x + dx, ceilingY, rgb(TUNNEL.lamp));
      for (let y = ceilingY + 1; y < ceilingY + Li(26); y += 1) {
        for (let dx = -Li(16); dx <= Li(16); dx += 1) {
          const d = Math.hypot(dx * SCALE_K, (y - ceilingY) * SCALE_K * 0.8) / 18;
          if (d >= 1) continue;
          const current = PW.getLayer(world, 'back', x + dx, y);
          if (!current) continue;
          PW.setLayer(world, 'back', x + dx, y, rgb(mix(PW.unpack(current), TUNNEL.lamp, (1 - d) * (1 - d) * 0.35)));
        }
      }
    }
  }
  function ladder(world, x, y0, y1) {
    for (let y = y0; y <= y1; y += 1) {
      for (let dx = 0; dx < Li(12); dx += 1) {
        const rail = SCALE_K === 1 ? dx < 2 || dx > 9 : dx === 0 || dx === Li(12) - 1;
        const rung = (y % Li(6)) === 0;
        if (rail || rung) {
          PW.setLayer(world, 'back', x + dx, y, rgb(rail ? TUNNEL.rail : TUNNEL.rung));
          PW.setFlag(world, x + dx, y, FLAG.FIXTURE);   // tunnel development paints around it
        }
        PW.setFlag(world, x + dx, y, FLAG.LADDER);
      }
    }
  }
  // Where a drift running from x towards `dir` first meets ore within rows [top, bottom]: the
  // column just short of the vein, so the ore forms the working face. Falls back to the node's
  // centre minus its half-width when the vein misses the drift's level.
  // The height a drift coming from column `from` should run at to meet the vein's body: the middle
  // of the ore in the vein's first column of ore on that side (a vein slants and curls, so its
  // centre's height may be bare rock where the drift arrives).
  function veinRow(world, node, from) {
    const box = node.box;
    if (!box) return node.y;
    const dir = from < (box.x0 + box.x1) / 2 ? 1 : -1;
    for (let cx = dir > 0 ? box.x0 : box.x1; dir > 0 ? cx <= box.x1 : cx >= box.x0; cx += dir) {
      const rows = [];
      for (let y = box.y0; y <= box.y1; y += 1) if ((PW.get(world, cx, y) & 63) === M.ORE) rows.push(y);
      // (a column of a few cells is the vein's frayed tip; the body is where it runs thick)
      if (rows.length >= 4) return rows[rows.length >> 1];
    }
    return node.y;
  }
  function oreFace(world, node, x, dir, top, bottom) {
    for (let k = 0; k < 700; k += 1) {
      const cx = x + dir * k;
      for (let y = top; y <= bottom; y += 1) if ((PW.get(world, cx, y) & 63) === M.ORE) return cx - dir;
      if ((cx - node.x) * dir > node.radius + 40) break;
    }
    return node.x - dir * (node.radius + 6);
  }
  // Starter workings from the core pit down to the ore vein: shaft, drift and storage room. They
  // are a tunnel network rooted at the top of the shaft: dug raw (timbered), then developed into
  // reinforced concrete from the shaft head outward as the match goes on.
  function starterMine(world, core, node, dir, side) {
    // The shaft drops from a side of the pit - the nearer to the node that still leaves a drift's
    // length to the vein (never straight down onto it); the drift runs to the vein's face.
    const sides = [Math.round(core.pit.left + 60), Math.round(core.pit.right - 60)];
    const clear = sides.filter((x) => Math.abs(x - node.x) >= (node.radius || 60) + 40);
    const sx = (clear.length ? clear : sides).sort((a, b) => Math.abs(a - node.x) - Math.abs(b - node.x))[clear.length ? 0 : 1];
    const toward = Math.sign(node.x - sx) || dir;
    const pitFloor = core.ground + core.pit.depth;
    const driftBottom = veinRow(world, node, sx) + 20, driftTop = driftBottom - 44;
    const net = PW.tunnels.createNetwork(world, { side, x: sx, y: pitFloor - 2, building: core.id });
    PW.tunnels.digBox(world, net, sx - 15, pitFloor - 2, sx + 15, driftBottom, { kind: 'shaft' });
    const face = Math.sign(node.x - sx) || toward;
    const reach = oreFace(world, node, sx + face * 16, face, driftTop, driftBottom);
    const d0 = Math.min(sx, reach), d1 = Math.max(sx, reach);
    PW.tunnels.digBox(world, net, d0, driftTop, d1, driftBottom, { kind: 'drift' });
    // Storage room on the far side of the shaft from the node.
    const r0 = face > 0 ? sx - 190 : sx + 40, r1 = r0 + 150;
    PW.tunnels.digBox(world, net, Math.min(r0, sx), driftTop - 8, Math.max(r1, sx), driftBottom, { kind: 'room' });
    ladder(world, toward > 0 ? sx - 14 : sx + 3, pitFloor - 2, driftBottom - 1);
    return { network: net.id, shaft: { x: sx, top: pitFloor, bottom: driftBottom }, drift: { x0: d0, x1: d1, top: driftTop, bottom: driftBottom },
      storage: { x0: Math.min(r0, sx), x1: Math.max(r1, sx), top: driftTop - 8, bottom: driftBottom }, node };
  }
  // N11F: the miners push on from every mine - hallways of varying height and look that SERVE
  // as rooms (storage, pipe control, processing, an armoury, a mossy room, trash), dug just
  // beside the workings but always heading toward ore, and using caves as highways: break in
  // at the nearest reach, carry on from the cave's point nearest the next vein. N12F keeps the
  // headings honest: a body already worked sends the heading on to the next, or to a cave.
  // N36: the specialised rooms - each with a higher roof than the plain connecting drifts and
  // its own look (the user's subway / underground / mine-banner references).
  const HALL_ROOMS = [
    { kind: 'storage', h: 44, w: 130 }, { kind: 'pipes', h: 36, w: 100 }, { kind: 'processing', h: 42, w: 120 },
    // (N103: the armoury stands tall enough for a turret on its base - plate, head and a margin)
    { kind: 'armoury', h: 48, w: 110 }, { kind: 'mossy', h: 32, w: 95 },
    { kind: 'trash', h: 26, w: 90 },
    // (N108: the 'subliminal' room - its walls inked black round one white point - is gone: the user
    // kept meeting it as a black box with a white dot in the tunnels. A small pipe-control room takes
    // its turn, the same size - the workings' layout, and the world laid out after them, unchanged)
    { kind: 'pipes', h: 22, w: 70 },
  ];
  function furnishHallRoom(world, kind, x0, x1, floor, h, random, side = null, dir = 1) {
    const deco = (x, y, c) => { if ((PW.get(world, x, y) & 63) === M.AIR) PW.setLayer(world, 'deco', x, y, rgb(c)); };
    // Arch ribs up the walls and across the roof every so often (the underground-railroad and
    // Euston references): a darker band in the back wall that reads as the room's framing.
    {
      for (let x = x0 + 7; x < x1 - 4; x += 14) {
        for (let y = floor - h + 1; y <= floor; y += 1) {
          const nearRoof = y < floor - h + 4;
          const current = PW.getLayer(world, 'back', x, y);
          if (!current) continue;
          const c = PW.unpack(current);
          PW.setLayer(world, 'back', x, y, rgb([c[0] * 0.72 | 0, c[1] * 0.72 | 0, c[2] * 0.72 | 0]));
          if (nearRoof) {
            for (const dx of [-1, 1]) {
              const c2 = PW.getLayer(world, 'back', x + dx, y);
              if (c2) { const u = PW.unpack(c2); PW.setLayer(world, 'back', x + dx, y, rgb([u[0] * 0.82 | 0, u[1] * 0.82 | 0, u[2] * 0.82 | 0])); }
            }
          }
        }
      }
    }
    if (kind === 'processing') {
      // The crusher line (the mine-banner reference): a chute from the roof into two angled
      // screen decks, an ore bin under the lower end.
      const cx2 = Math.round((x0 + x1) / 2);
      for (let dy = 0; dy < Math.min(14, h - 12); dy += 1) {
        deco(cx2 - 2 + (dy & 1), floor - h + 2 + dy, [88, 92, 98]);
        deco(cx2 + 2 - (dy & 1), floor - h + 2 + dy, [70, 74, 80]);
      }
      for (let d = 0; d < 22; d += 1) {
        deco(cx2 - 14 + d, floor - 14 + (d >> 1), [120, 112, 92]);
        deco(cx2 - 10 + d, floor - 8 + (d >> 1) - (d & 1), [104, 96, 78]);
      }
      for (let dy = 0; dy < 7; dy += 1) for (let dx = 0; dx < 12; dx += 1) {
        deco(cx2 + 12 + dx, floor - 1 - dy, dy === 6 || dx === 0 || dx === 11 ? [80, 84, 90] : (dx + dy) % 4 ? [58, 50, 40] : [96, 76, 50]);
      }
    } else if (kind === 'mossy') {
      // The mossy hall: green growth hanging from the roof and creeping the walls, a damp
      // sheen along the floor (the user's overgrown-tunnel references).
      for (let x = x0 + 2; x < x1 - 1; x += 1) {
        const hng = (PW.hash2(x, floor) & 7);
        if (hng < 5) {
          for (let d = 0; d <= (hng & 3); d += 1) {
            const cur = PW.getLayer(world, 'back', x, floor - h + 1 + d);
            if (cur) PW.setLayer(world, 'back', x, floor - h + 1 + d, rgb([38 + (hng << 2), 84 + ((x * 7) % 24), 40]));
          }
          if ((PW.hash2(x, 3) & 3) === 0) deco(x, floor - h + 2 + (hng & 3), [52, 108, 54]);
        }
        if ((PW.hash2(x, 9) & 3) === 0) {
          const cur = PW.getLayer(world, 'back', x, floor);
          if (cur) PW.setLayer(world, 'back', x, floor, rgb([44, 92, 58]));
        }
      }
    }
    if (kind === 'storage') {
      for (let n = 0; n < 3; n += 1) {
        const bx = x0 + 18 + n * Math.round((x1 - x0 - 36) / 3) + random.int(-6, 6);
        for (let dy = 0; dy < 10; dy += 1) for (let dx = 0; dx < 14; dx += 1) {
          deco(bx + dx, floor - 1 - dy, dy === 9 || dx === 0 || dx === 13 ? [74, 60, 40] : (dx + dy) % 5 ? [108, 88, 58] : [90, 72, 48]);
        }
      }
    } else if (kind === 'pipes') {
      const px = Math.round((x0 + x1) / 2);
      for (let dy = 6; dy < h - 6; dy += 1) PW.setLayer(world, 'back', px, floor - dy, rgb([52, 56, 60]));
      for (const wx of [px - 14, px + 14]) {
        for (let a = 0; a < 12; a += 1) {
          const ang = a * Math.PI / 6;
          deco(wx + Math.round(Math.cos(ang) * 4), floor - 16 + Math.round(Math.sin(ang) * 4), [130, 136, 142]);
        }
        deco(wx, floor - 16, [10, 10, 12]);
      }
    } else if (kind === 'armoury') {
      for (let n = 0; n < 4; n += 1) {
        const ax = x0 + 16 + n * 18;
        for (let dy = 0; dy < 16; dy += 1) deco(ax, floor - 1 - dy, dy === 15 || dy === 0 ? [96, 100, 108] : [48, 50, 56]);
        deco(ax + 1, floor - 16, [96, 100, 108]);
      }
      // N103: a turret on its base in the armoury, at its far end, guarding the way in
      if (PW.mounts) PW.mounts.room(world, x0, x1, floor + 1, h, { side: side || 'neutral', style: (world.styles && world.styles[side]) || undefined,
        facing: -dir, near: dir > 0 ? x1 - 30 : x0 + 30 });
    } else if (kind === 'trash') {
      // (drawn junk, not loose cells: real debris in a raw tunnel would sit in cells the
      // development can never line, and the network would never count as whole)
      for (let n = 0; n < 5; n += 1) {
        const tx = x0 + 10 + random.int(0, Math.max(8, x1 - x0 - 26));
        const w = 5 + random.int(0, 7), hh = 2 + random.int(0, 3);
        for (let dy = 0; dy < hh; dy += 1) for (let dx = dy; dx < w - dy; dx += 1) {
          deco(tx + dx, floor - 1 - dy, (dx + dy) % 3 ? [74, 68, 58] : [96, 86, 66]);
        }
      }
    }
  }
  // N36/N31, from the mine cross-section references: levels connect by INCLINED galleries
  // with stairs, not only ladders. A stepped decline - two rows down per three columns, about
  // 34 degrees - dug as overlapping boxes so the development wave flows along it, timber
  // treads on its floor, climbable like a ladder. Returns the x where it reaches toY.
  function digIncline(world, net, fromX, fromY, toY, dir) {
    const CLEAR = 20;   // N37: the roof above the stairs stands higher than a drift's
    let x = fromX, y = fromY;
    while (y < toY) {
      const step = Math.min(2, toY - y);
      PW.tunnels.digBox(world, net, Math.min(x, x + dir * 4), y - CLEAR, Math.max(x, x + dir * 4), y + step, { kind: 'incline', keepOre: true });
      for (let d = 0; d <= 3; d += 1) {
        const tx = x + dir * d, ty = y + step;
        PW.setLayer(world, 'back', tx, ty, rgb(d === 0 ? [112, 86, 54] : [96, 74, 48]));
        PW.setFlag(world, tx, ty, FLAG.LADDER);
      }
      x += dir * 3; y += step;
    }
    return x;
  }
  function mineWorkings(world, layout, from, side, random) {
    if (!from || !from.network || !PW.tunnels) return;
    const net = PW.tunnels.state(world).networks[from.network - 1];
    if (!net) return;
    if (from.node) from.node.worked = (from.node.worked || 0) + 1;
    let wayX = from.drift ? Math.round((from.drift.x0 + from.drift.x1) / 2) : from.shaft.x;
    let wayY = from.drift ? from.drift.bottom : from.shaft.bottom;
    const targets = (layout.nodes || [])
      .filter((n) => n !== from.node && !n.worked && Math.abs(n.x - wayX) < 1600 && Math.abs(n.y - wayY) < 700
        && n.y > world.groundTop[Math.max(0, Math.min(world.width - 1, Math.round(n.x)))] + 260)
      .sort((p, q) => (Math.abs(p.x - wayX) + Math.abs(p.y - wayY) * 2) - (Math.abs(q.x - wayX) + Math.abs(q.y - wayY) * 2))
      .slice(0, 2);
    let roomIdx = (from.shaft ? from.shaft.x : 0) % HALL_ROOMS.length;
    // (N36: the growth plans - rooms and a deeper working level dug as the clock reaches them)
    const plans = world.minePlans || (world.minePlans = []);
    let planAt = PW.tunnels.state(world).time + 25 + ((from.shaft ? from.shaft.x : wayX) % 13);
    // No box of the workings may cut a cave's standing formations (columns, stalagmites - the
    // grounding rule): a leg or shaft that would clip one is clipped back instead.
    const clearOfProps = (x0, y0, x1, y1) => {
      let a = Math.min(x0, x1), b2 = Math.max(x0, x1);
      for (const p of world.props || []) {
        if (p.y1 < y0 - 2 || p.y0 > y1 + 2 || p.x1 < a - 2 || p.x0 > b2 + 2) continue;
        if (p.x0 > a) b2 = Math.min(b2, p.x0 - 4); else a = Math.max(a, p.x1 + 4);
      }
      return b2 - a > 20 ? [a, b2] : null;
    };
    // Returns the span really dug (clearOfProps may clip it), or null: the caller must walk on
    // from the DUG end, never past a gap - a leg started beyond a clipped one is an island the
    // development wave can never reach.
    const digLeg = (x0, y, x1, h, kind) => {
      const span = clearOfProps(x0, y - h + 1, x1, y);
      if (!span) return null;
      return PW.tunnels.digBox(world, net, span[0], y - h + 1, span[1], y, { kind, keepOre: true }).ok ? span : null;
    };
    for (const target of targets) {
      // A cave on the way is a highway: dig to its nearest reach, walk its open dark, carry on
      // from its point nearest the vein.
      let hop = null;
      for (const cave of layout.caves || []) {
        for (const p of cave.points) {
          const between = (p.x - wayX) * (target.x - wayX) > 0 && Math.abs(p.x - wayX) < Math.abs(target.x - wayX);
          if (!between || Math.abs(p.y - wayY) > 420) continue;
          if (!hop || Math.abs(p.x - wayX) < Math.abs(hop.in.x - wayX)) {
            const out = cave.points.reduce((b2, q) => Math.abs(q.x - target.x) + Math.abs(q.y - target.y) < Math.abs(b2.x - target.x) + Math.abs(b2.y - target.y) ? q : b2, p);
            hop = { in: p, out };
          }
        }
      }
      const stops = hop ? [{ x: Math.round(hop.in.x), y: Math.round(hop.in.y) }, { x: Math.round(hop.out.x), y: Math.round(hop.out.y), skipTo: true }, target] : [target];
      let guard = 0;
      for (const stop of stops) {
        if (stop.skipTo) {
          // Through the cave itself - and the next leg starts at the FAR wall, not among the
          // chamber's formations: the way walks on through open dark until rock closes in.
          const inX = wayX, inY = wayY;
          wayX = stop.x; wayY = stop.y;
          const on = Math.sign((stops[stops.length - 1].x || wayX) - wayX) || 1;
          for (let d = 0; d < 220; d += 1) {
            const id = PW.get(world, wayX + on, wayY - 10) & 63;
            if (id !== M.AIR || (PW.getFlags(world, wayX + on, wayY - 10) & FLAG.TUNNEL)) break;
            wayX += on;
          }
          // The highway is claimed as the miners' own walkway through the chamber (prop-guarded,
          // mostly open air already): without it the far side's halls are cut off from the
          // development wave and stay raw forever.
          // Dig ORDER is connectivity: a box only gets its development times from cells already
          // claimed when it is dug - so the entry leg first, the shaft off it, the far leg off
          // that. (The shaft-first version left permanently raw islands.)
          const wkA = digLeg(Math.min(inX, stop.x), inY, Math.max(inX, stop.x), 30, 'drift');
          if (Math.abs(stop.y - inY) > 16) {
            const sy0 = Math.min(inY, stop.y) - 2, sy1 = Math.max(inY, stop.y);
            PW.tunnels.digBox(world, net, stop.x - 12, sy0, stop.x + 12, sy1, { kind: 'shaft', keepOre: true });
            ladder(world, stop.x - 6, sy0, sy1 - 1);   // (N37: every shaft climbable on foot)
          }
          const wkB = digLeg(Math.min(stop.x, wayX), wayY, Math.max(stop.x, wayX), 30, 'drift');
          // (a clipped walkway cannot carry the development wave: nothing is dug beyond it)
          if (!wkA || !wkB || (wkB[1] < wayX && wayX > stop.x) || (wkB[0] > wayX && wayX < stop.x)) { guard = 99; break; }
          continue;
        }
        while (Math.abs(stop.x - wayX) > 60 && guard++ < 16) {
          const dir = Math.sign(stop.x - wayX) || 1;
          // The run first, the climb at its far end: a vertical dug beside the mine's own
          // surface shaft would widen that opening past what the pipe router can bridge, and
          // the line would dive seven hundred rows into the pit it tore open.
          let run = Math.max(70, Math.min(random.int(170, 260), Math.abs(stop.x - wayX) - 30));
          // A leg breaching a cave stops at the wall: the chamber beyond is the highway, and
          // its formations - columns, stalagmites, the standing dark - are left as they are.
          let breached = false;
          for (let d = 20; d <= run; d += 1) {
            const cx2 = wayX + dir * d;
            if ((PW.get(world, cx2, wayY - 10) & 63) === M.AIR && !(PW.getFlags(world, cx2, wayY - 10) & FLAG.TUNNEL)) { run = d + 2; breached = true; break; }
          }
          const h = 28;   // the default drift: simple and narrow, just clearance for a trooper (N36)
          const dug = digLeg(wayX, wayY, wayX + dir * run, h, 'drift');
          if (!dug) { guard = 99; break; }
          wayX = dir > 0 ? dug[1] : dug[0];
          if (breached) break;   // the wall is open: the cave carries the way from here
          const aimY = stop === target ? veinRow(world, target, wayX) + 10 : stop.y;
          const dy = Math.max(-60, Math.min(60, aimY - wayY));
          if (Math.abs(dy) > 16) {
            const yA = Math.min(wayY, wayY + dy) - 2, yB = Math.max(wayY, wayY + dy);
            // (a climb that would cut through anything standing - a cave's formations, the
            // mine's own crates on the floor above - waits for the next leg)
            const clips = (world.props || []).some((p) => !(p.x1 < wayX - 16 || p.x0 > wayX + 16 || p.y1 < yA - 4 || p.y0 > yB + 2));
            if (!clips) {
              PW.tunnels.digBox(world, net, wayX - 12, yA, wayX + 12, yB, { kind: 'shaft', keepOre: true });
              ladder(world, wayX - 6, yA, yB - 1);
              wayY += dy;
            }
          }
          if ((guard & 1) === 1 && stop === target) {
            // Every other leg widens into a room with a purpose - but not yet (N36): the
            // corridor is DRIVEN now, a plain narrow drift through the chamber site (so the
            // way runs on and the path's geometry is what it always was), and the widening
            // is planned: when the clock reaches it, the drift is dug out into the taller
            // room, raw and timbered, developed by the wave from the walls it grew from.
            const spec = HALL_ROOMS[roomIdx % HALL_ROOMS.length]; roomIdx += 1;
            const rw = spec.w + random.int(-12, 12);
            const corridor = digLeg(wayX, wayY, wayX + dir * rw, h, 'drift');
            if (corridor) {
              const [roomY, roomDir] = [wayY, dir];
              plans.push({ at: planAt, net: net.id, fn: () => {
                // (a chamber never widens up into the surface: fields, streets and the wild
                // above stay whole - a shallow stretch keeps its plain drift)
                let gt = 1e9;
                for (let x = corridor[0]; x <= corridor[1]; x += 10) gt = Math.min(gt, world.groundTop[Math.max(0, Math.min(world.width - 1, x))]);
                if (roomY - spec.h < gt + 36) return;
                const room = digLeg(corridor[0], roomY, corridor[1], spec.h, 'room');
                if (room) furnishHallRoom(world, spec.kind, room[0], room[1], roomY, spec.h, random, side, roomDir);
              } });
              planAt += 18;
              wayX = dir > 0 ? corridor[1] : corridor[0];
            }
          }
        }
      }
      if (guard >= 16) continue;
      // The last leg stops just short of the vein: the ore stands as the face, and if nobody
      // works this body yet an operation opens (N12F's cap decides inside).
      const dir = Math.sign(target.x - wayX) || 1;
      const face = oreFace(world, target, wayX, dir, wayY - 40, wayY);
      const dug = digLeg(wayX, wayY, face - dir, 40, 'drift');
      if (dug && PW.mining) PW.mining.afterDig(world, net, { x0: dug[0], y0: wayY - 39, x1: dug[1], y1: wayY });
      target.worked = (target.worked || 0) + 1;
      // N36: in time, a deeper working level opens under the face drift - reached by an
      // INCLINED stair gallery (the cross-section references: levels connect by declines,
      // not only ladders), a narrow drift running along the new level from its foot.
      if (dug) {
        const [bx2, by2, bd] = [Math.round((dug[0] + dug[1]) / 2), wayY, dir];
        plans.push({ at: planAt + 85 + ((bx2 % 7) * 6), net: net.id, fn: () => {
          const yA = by2 - 2, yB = by2 + 54;
          const dxTotal = Math.ceil((yB - by2) / 2) * 3 + 6;
          const ix0 = Math.min(bx2, bx2 + bd * dxTotal), ix1 = Math.max(bx2, bx2 + bd * dxTotal);
          const clips = (world.props || []).some((p) => !(p.x1 < ix0 - 4 || p.x0 > ix1 + 4 || p.y1 < yA - 4 || p.y0 > yB + 2));
          if (clips) return;
          const footX = digIncline(world, net, bx2, by2, yB, bd);
          digLeg(footX - bd * 6, yB, footX + bd * 170, 28, 'drift');
        } });
      }
    }
    plans.sort((a, b2) => a.at - b2.at);
  }
  // A mine headframe's own shaft: straight down to a nearby vein, or a short sump if none is near.
  function headframeShaft(world, mine, nodes, side) {
    const x = mine.shaft.x, top = mine.shaft.top;
    // (the nearest vein in reach of a drift: below the shaft's first 200 rows, within 800 columns.
    // A town's mine is sunk where there is ore: failing one in reach, there is a stringer vein a
    // short drift from the shaft.)
    let node = nodes.filter((n) => n.y > top + 200 && n.y < top + 1300 && Math.abs(n.x - x) < 800)
      .sort((a, b) => Math.abs(a.x - x) - Math.abs(b.x - x))[0];
    if (!node && PW.oreStringer) {
      const random = PW.createRandom(PW.hash2(x, top));
      node = PW.oreStringer(world, x + (random() < 0.5 ? -1 : 1) * random.range(180, 300), top + random.range(320, 460), random);
      if (node) nodes.push(node);
    }
    const bottom = node ? veinRow(world, node, x) + 20 : top + 220;
    const net = PW.tunnels.createNetwork(world, { side, x, y: top, building: mine.id });
    PW.tunnels.digBox(world, net, x - 15, top, x + 15, bottom, { kind: 'shaft' });
    let drift = null;
    if (node) {
      const dir = Math.sign(node.x - x) || 1;
      const reach = oreFace(world, node, x + dir * 16, dir, bottom - 44, bottom);
      PW.tunnels.digBox(world, net, Math.min(x, reach), bottom - 44, Math.max(x, reach), bottom, { kind: 'drift' });
      drift = { x0: Math.min(x, reach), x1: Math.max(x, reach), top: bottom - 44, bottom };
    }
    ladder(world, x - 14, top, bottom - 1);
    return { network: net.id, x, top, bottom, node, shaft: { x, top, bottom }, drift };
  }

  // ---- Ground defences --------------------------------------------------------------------------------------
  // A sandbag wall (cover: it stops shots) on a levelled seat, then Czech hedgehogs and concertina
  // wire towards the enemy. Hedgehog feet and wire coils sit on the ground wherever it slopes.
  const STEEL = { lit: [118, 122, 128], base: [82, 86, 92], dark: [56, 58, 62] };
  function decoAir(world, x, y, color) {
    if ((PW.get(world, x, y) & 63) !== M.AIR) return false;
    PW.setLayer(world, 'deco', x, y, rgb(color));
    return true;
  }
  function beam(world, x0, y0, x1, y1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let s = 0; s <= n; s += 1) {
      const x = Math.round(x0 + (x1 - x0) * s / n), y = Math.round(y0 + (y1 - y0) * s / n);
      decoAir(world, x, y, STEEL.lit);
      if (Li(2) > 1) decoAir(world, x, y + 1, STEEL.dark);
    }
  }
  // Czech hedgehog, 1.3 m: two beams cross at the hub (the third is seen end-on), feet on the ground.
  function hedgehog(world, hx) {
    const footL = hx - Li(10), footR = hx + Li(10);
    const gL = world.groundTop[footL] - 1, gR = world.groundTop[footR] - 1;
    const hubY = Math.round((gL + gR) / 2) - Li(9);
    beam(world, footL, gL - 1, hx + Math.round((hx - footL) * 0.8), hubY + Math.round((hubY - gL) * 0.8));
    beam(world, footR, gR - 1, hx + Math.round((hx - footR) * 0.8), hubY + Math.round((hubY - gR) * 0.8));
    const HB = Li(4), h0 = -(HB >> 1), h1 = HB - (HB >> 1) - 1;
    for (let dy = h0; dy <= h1; dy += 1) for (let dx = h0; dx <= h1; dx += 1) decoAir(world, hx + dx, hubY + dy, dy < 0 && dx < 0 ? STEEL.lit : STEEL.base);
    // Feet: the lowest cell of each beam rests on the ground.
    decoAir(world, footL, gL, STEEL.dark); decoAir(world, footR, gR, STEEL.dark);
    return { feet: [[footL, gL], [footR, gR]] };
  }
  // Concertina wire: overlapping coils (0.9 m) whose lowest point touches the ground, on stakes.
  function concertina(world, a, b) {
    const x0 = Math.min(a, b), x1 = Math.max(a, b);
    const touches = [];
    for (let cx = x0; cx <= x1; cx += Li(3)) {
      const g = world.groundTop[cx] - 1;
      const cy = g - Li(6);
      for (let t = 0; t < 64; t += 1) {
        const angle = t / 64 * Math.PI * 2;
        const px = Math.round(cx + Math.cos(angle) * 4 / SCALE_K), py = Math.round(cy + Math.sin(angle) * 6 / SCALE_K);
        // (at a coarser grain the overlapping coils would fill in to a solid band: every other cell, wire)
        if (SCALE_K === 1 || ((px + py) & 1) === 0) decoAir(world, px, py, (t & 3) ? [110, 112, 118] : [150, 152, 156]);
      }
      touches.push([cx, g]);
      if ((cx - x0) % Li(24) === 0) for (let y = g; y >= g - Li(13); y -= 1) decoAir(world, cx, y, [96, 74, 48]);
    }
    return touches;
  }
  function groundDefences(world, x, dir, random, taken = () => false) {
    const wall = PW.props.sandbags(random, 5, 4);
    // Start clear of anything already built (a pump house, a field), then go only as far as dry
    // land does (the line stops at a lake shore).
    for (let shift = 0; shift < Li(240); shift += 1) {
      let free = true;
      for (let k = 0; k <= wall.width + Li(4) && free; k += 1) if (taken(x + dir * k)) free = false;
      if (free) break;
      x += dir;
    }
    // The sandbag wall's seat: a small emplacement dug into the first stretch of dry ground outward
    // that takes one - where the land in front of a town climbs too steeply for that, on the crest
    // above it (the line holds the high ground; it is never dug into a cliff).
    const dryAt = (k) => k >= Li(20) && k <= world.width - Li(20) && !taken(k) && (PW.get(world, k, world.groundTop[k]) & 63) !== M.WATER;
    let left = null, seat = null;
    for (let s = 0; s <= Li(400) && left === null; s += Li(4)) {
      const l = dir > 0 ? x + s : x - s - wall.width;
      if (!dryAt(l - Li(2)) || !dryAt(l + wall.width + Li(2))) { if (s > 0 && !dryAt(dir > 0 ? l : l + wall.width)) break; continue; }
      const y = medianGround(world, l - Li(2), l + wall.width + Li(2));
      if (padDepth(world, l - Li(2), l + wall.width + Li(2), y) <= PAD_DEPTH * 2) { left = l; seat = y; }
    }
    if (left === null) return null;
    x = dir > 0 ? left : left + wall.width;
    // From there the line runs on as far as dry land does (it stops at a lake shore), and not up a
    // mountainside: it stops where the land climbs steeper than about 35°.
    let reach = 0;
    while (reach < wall.width + Li(214)) {
      const k = x + dir * reach;
      if (!dryAt(k)) break;
      if (reach > wall.width + Li(8) && Math.abs(world.groundTop[k] - world.groundTop[k - dir * Li(8)]) > 5 * Li(8) / 8) break;
      reach += 1;
    }
    if (reach < wall.width + Li(4)) return null;
    terracePad(world, left - Li(2), left + wall.width + Li(2), seat, undefined, { overRamps: true });
    const cover = PW.props.place(world, wall, left + wall.anchorX, seat, { kind: 'sandbags', setting: 'defence' });
    if (!cover) {
      const blockers = {};
      for (let k = left; k < left + wall.width; k += 1) for (let y = seat - wall.height; y < seat; y += 1) {
        const m = PW.get(world, k, y) & 63;
        if (m !== M.AIR) blockers[PW.mat.names[m]] = (blockers[PW.mat.names[m]] || 0) + 1;
      }
      world.defenceIssues = (world.defenceIssues || []).concat([{ x, dir, seat, blockers }]);
    }
    const hedgehogs = [];
    for (let k = 0; k < 3; k += 1) {
      const d = wall.width + Li(54) + k * Li(46);
      if (d + Li(12) < reach) hedgehogs.push(hedgehog(world, x + dir * d));
    }
    const wireFrom = x + dir * (wall.width + Li(18)), wireTo = x + dir * Math.min(wall.width + Li(200), reach - Li(8));
    const wire = (wireTo - wireFrom) * dir > Li(12) ? concertina(world, wireFrom, wireTo) : [];
    const far = x + dir * Math.min(wall.width + Li(214), reach);
    return { cover, hedgehogs, wire, span: [Math.min(left, far), Math.max(left + wall.width, far)] };
  }

  // ---- Generation ------------------------------------------------------------------------------------------
  // (opts.homes false - N115's gameplay test: the two sides' home towns are not built, each side
  // places its own starting capital; the neutral towns are)
  function generateSettlements(world, layout, seed, opts = {}) {
    const random = PW.createRandom(seed + 4242);
    const styles = shuffleStyles(random);
    // (N118: the person's side in the aesthetic they chose - swapped with whichever side the dice gave
    // it, so the dice and the world they lay are the same either way)
    const want = opts.style;
    if (want && want.side && want.style && styles[want.side] !== want.style) {
      const holder = Object.keys(styles).find((k) => styles[k] === want.style);
      if (holder) { styles[holder] = styles[want.side]; styles[want.side] = want.style; }
    }
    world.styles = styles;
    // (the labyrinth was bored before the styles were dealt: its neutral networks take the neutral
    // side's style now - a raw drift shows none yet, the lining wears it as it develops)
    if (layout.labyrinth && PW.tunnels && styles.neutral) {
      for (const net of PW.tunnels.state(world).networks) if (net.side === 'neutral') net.style = styles.neutral;
      for (const t of world.roadTunnels || []) if (t.side === 'neutral') t.style = styles.neutral;
    }
    world.buildings = [];
    world.settlements = [];
    const T = PW.buildingTypes;
    const make = (lot, style, facing, deviceFacing, index) => {
      const seedFor = seed + index * 977 + world.buildings.length * 31;
      if (lot.type === 'population') return T.population({ style, level: lot.level, variant: lot.variant, seed: seedFor, facing, deviceFacing });
      if (lot.type === 'military') return T.military({ style, level: lot.level, variant: lot.variant, seed: seedFor, facing, deviceFacing });
      if (lot.type === 'farm') return T.farm({ style, level: lot.level, variant: lot.variant, seed: seedFor, facing });
      if (lot.type === 'mine') return T.mine({ style, facing, seed: seedFor });
      return T.core({ style, facing });
    };
    for (const site of layout.sites) {
      const side = site.side;
      const style = styles[side];
      const padY = Math.round(site.level);
      const neutral = side === 'neutral';
      if (opts.homes === false && !neutral) {
        // (no home town: the side's SEAT is the site itself - its starting capital drops on it at match start, pw-game's placeStart -
        // and the site's two flanks get their approaches now, from the land's own level at each end: the user's 12-25, the seats included)
        site.approaches = [approachPad(world, site.x0, -1, world.groundTop[site.x0]), approachPad(world, site.x1, 1, world.groundTop[site.x1])];
        continue;
      }
      const dir = side === 'left' ? 1 : side === 'right' ? -1 : 0;
      const plan = neutral ? neutralPlan(random) : basePlan(random);
      // A neutral farm leads its town at the end with more ploughable land beyond it, where its
      // field has room to grow (not up a mountainside).
      if (neutral) {
        const f = plan.findIndex((lot) => lot.field);
        if (f >= 0 && ploughable(world, site.x1, 1, Li(500)) > ploughable(world, site.x0, -1, Li(500))) plan.push(plan.splice(f, 1)[0]);
      }
      // Each base's buildings face the enemy (the right base is the left base's mirror image);
      // a farm with a field faces outward, where its crops grow. Neutral buildings are mixed,
      // with at least one facing each way.
      const mixed = plan.map(() => (random() < 0.5 ? -1 : 1));
      if (neutral) {
        const free = plan.map((lot, i) => (lot.field ? -1 : i)).filter((i) => i >= 0);
        if (free.every((i) => mixed[i] === mixed[free[0]])) mixed[free[free.length >> 1]] *= -1;
      }
      // Build canvases and measure the cluster.
      const lots = plan.map((lot, index) => {
        // (a neutral farm leads the cluster, so its field grows out to the left)
        const facing = lot.field ? (dir ? -dir : index === 0 ? -1 : 1) : (dir || mixed[index]);
        const canvas = make(lot, style, facing, neutral ? 0 : dir, index);
        // (a farm keeps open ground beside it for its yard and field to grow into; the machine
        // rows of the old per-resource lines are gone - the bundle connects through the cores)
        const plantW = lot.type === 'farm' ? Li(110) : 0;
        return { ...lot, facing, canvas, plantW, bodyWidth: canvas.body.right - canvas.body.left + 1 };
      });
      const gapFor = () => Li(neutral ? random.int(8, 44) : random.int(24, 120));
      // A building's machines stand in the gap after it, in the order the lots are laid; the last
      // lot's (the front, with the runway beyond it) in the gap before it.
      const plantSpan = (edge, side, width) => ({ edge, side, x0: side > 0 ? edge + 1 : edge - width, x1: side > 0 ? edge + width : edge - 1 });
      // Place from the rear (bases) or centred (neutrals), dropping optional lots that don't fit.
      const runwayLength = Li(380);
      let total = lots.reduce((sum, lot) => sum + lot.bodyWidth + lot.plantW, 0) + Li(60) * (lots.length - 1);
      // (the user's, 2026-12-03: a base's runway is not required - no room is held back for it; it is
      // laid after the lots, only where a clear strip fits on the base's own ground)
      const room = site.x1 - site.x0 - (neutral ? Li(40) : Li(60));
      while (total > room && lots.some((lot) => lot.optional)) {
        const index = lots.findIndex((lot) => lot.optional);
        total -= lots[index].bodyWidth + lots[index].plantW + Li(60);
        lots.splice(index, 1);
      }
      const placed = [];
      // Every town is set into the land as it is: no site is levelled flat. Each building stands
      // on its own base (its floor between the high and the low ground, cut and walled uphill, on a
      // stage downhill) and neighbours are spaced so their works never meet. A base is laid from
      // its rear towards the front; a neutral town is laid out once to measure it, then again
      // centred on its site.
      const relief = !!PW.foundations;
      if (relief) {
        const step = neutral ? 1 : dir;
        const gaps = lots.map(() => Li(neutral ? random.int(4, 16) : random.int(20, 80)));
        const lay = (start) => {
          const row = [];
          let cursor = start;
          lots.forEach((lot, index) => {
            const last = index === lots.length - 1;
            if (last) cursor += step * lot.plantW;
            // (the lot's near edge at the cursor; nudged on until its works clear the cursor)
            let x = step > 0 ? cursor - lot.canvas.body.left + Li(4) : cursor - lot.canvas.body.right - Li(4);
            let m = PW.foundations.measure(world, lot.canvas, x, style);
            for (let n = 0; n < 4 && m && (step > 0 ? m.left < cursor : m.right > cursor); n += 1) {
              x += step > 0 ? cursor - m.left : cursor - m.right;
              m = PW.foundations.measure(world, lot.canvas, x, style);
            }
            // (standing water, or land too steep for the building - only military buildings go
            // on mountainsides: the lot is left out here)
            if (!m || !PW.foundations.allows(world, lot.type, m.plan.x0, m.plan.x1).ok) { cursor += step * (lot.bodyWidth + gaps[index]); return; }
            const near = step > 0 ? m.left : m.right, far = step > 0 ? m.right : m.left;
            const plant = lot.plantW ? (last ? plantSpan(near, -step, lot.plantW) : plantSpan(far, step, lot.plantW)) : null;
            row.push({ lot, x, m, plant });
            cursor = (plant && !last ? (step > 0 ? plant.x1 : plant.x0) : far) + step * (1 + gaps[index]);
          });
          return row;
        };
        let start = dir > 0 ? site.x0 + Li(30) : site.x1 - Li(30);
        if (neutral) {
          const centre = Math.round((site.x0 + site.x1) / 2);
          const trial = lay(centre - Math.round(total / 2));
          const span = trial.length ? [trial[0].m.left, trial[trial.length - 1].m.right] : [centre, centre];
          let shift = centre - Math.round((span[0] + span[1]) / 2);
          // Keep dry land at both ends of the town for the defence lines (200 cells), and beyond the
          // farm for its field, a pump house and its intake on the shore and the line (420): the town
          // moves away from a lake that crowds one end, as far as the other end can spare.
          const wet = (x) => layout.lakes.some((lake) => lake.left !== undefined && x > lake.left - Li(30) && x < lake.right + Li(30));
          const dry = (from, out, limit) => { let d = 0; while (d < limit && !wet(from + out * d)) d += 1; return d; };
          const farm = trial.find((row) => row.lot.field);
          const need = (out) => (farm && farm.lot.facing === out ? Li(420) : Li(200));
          const roomL = dry(span[0] + shift, -1, Li(800)) - need(-1), roomR = dry(span[1] + shift, 1, Li(800)) - need(1);
          if (roomL < 0 && roomR > 0) shift += Math.min(-roomL, roomR);
          else if (roomR < 0 && roomL > 0) shift -= Math.min(-roomR, roomL);
          // ...and back from a mountain at either end: a lot there would need a retaining wall far
          // taller than the deepest cut, so the town keeps to the foot of the slope.
          // (it tries shifts either way, nearest first, and takes the first that keeps every lot out
          // of the water and off ground too steep for it, with both end walls in bounds; failing
          // that, the most lots placed, then the lowest walls)
          const WALL_OK = PW.foundations.CUT_MAX_HANGAR;
          let chosen = null;
          for (let n = 0; n <= 60 && !(chosen && chosen.ok); n += 1) {
            const s = shift + (n & 1 ? 1 : -1) * Math.ceil(n / 2) * Li(24);
            const r = lay(centre - Math.round(total / 2) + s);
            if (!r.length) continue;
            const tallest = Math.max(r[0].m.wall[-1], r[r.length - 1].m.wall[1]);
            const better = !chosen || r.length > chosen.count || (r.length === chosen.count && tallest < chosen.tallest);
            if (better) chosen = { s, tallest, count: r.length, ok: r.length === lots.length && tallest <= WALL_OK };
          }
          if (chosen) shift = chosen.s;
          start = centre - Math.round(total / 2) + shift;
        }
        let row = lay(start);
        if (!neutral) {
          // A runway is welcome where the base can make room for it at no cost: the gaps close up
          // (never a lot left out for it - the user's, 2026-12-03); if its strip still runs off the
          // base's own ground, the hangar stands without one (see the paving below).
          const over = (r) => {
            if (!r.length) return 0;
            const m = r[r.length - 1].m, front = dir > 0 ? m.right + runwayLength : m.left - runwayLength;
            return dir > 0 ? front - (site.x1 + Li(60)) : (site.x0 - Li(60)) - front;
          };
          for (let n = 0; n < 6 && over(row) > 0; n += 1) {
            for (let k = 0; k < gaps.length; k += 1) gaps[k] = Math.max(Li(6), gaps[k] >> 1);
            row = lay(start);
          }
        }
        for (const { lot, x, plant } of row) {
          lot.canvasX = x;
          lot.plant = plant;
          lot.left = x + lot.canvas.body.left;
          lot.right = x + lot.canvas.body.right;
          placed.push(lot);
        }
      } else {
        let cursor = neutral ? Math.round((site.x0 + site.x1) / 2 - total / 2) : dir > 0 ? site.x0 + Li(30) : site.x1 - Li(30);
        const step = neutral ? 1 : dir;
        lots.forEach((lot, index) => {
          const { canvas } = lot;
          const last = index === lots.length - 1;
          // A farm's open strip lies on the side its field grows towards (its facing), so a farm
          // facing back into the row still has ground of its own; the last lot's lies before it.
          const stripFirst = lot.plantW > 0 && (last || lot.facing !== step);
          if (stripFirst) cursor += step * lot.plantW;
          const canvasX = step > 0 ? cursor - canvas.body.left : cursor - canvas.body.right;
          lot.canvasX = canvasX;
          lot.left = canvasX + canvas.body.left;
          lot.right = canvasX + canvas.body.right;
          const far = step > 0 ? lot.right : lot.left, near = step > 0 ? lot.left : lot.right;
          lot.plant = lot.plantW ? (stripFirst ? plantSpan(near, -step, lot.plantW) : plantSpan(far, step, lot.plantW)) : null;
          cursor = far + step * ((stripFirst ? 0 : lot.plantW) + gapFor());
          placed.push(lot);
        });
      }
      placed.sort((a, b) => a.left - b.left);
      // Each building placed with its own base (without the foundations, on one pad).
      const settlement = { side, style, padY, buildings: [], site };
      if (!relief) terracePad(world, placed[0].left - Li(50), placed[placed.length - 1].right + Li(50), padY);   // (the town's pad is engineered ground - the user's 12-12 plates rule)
      // (the pad's two approaches at the tank's grade, both ends, every settlement - the towns' and the bases': the user's 12-25)
      settlement.approaches = [approachPad(world, placed[0].left - Li(50), -1, padY), approachPad(world, placed[placed.length - 1].right + Li(50), 1, padY)];
      // THE FOUNDATIONAL GROUND LAYER (Q14, behind PW.PLATES): on relief, each run of
      // consecutive non-farm lots stands on ONE compound plate - flat decks per level, built
      // joints between, the root gallery under - and every building seats on its deck. Farms
      // keep their natural soil (the user's rule); a lot that cannot seat (its body spans no
      // single level) falls back to its own foundations, logged in settlement.plateNotes.
      const plated = new Map();   // lot -> compound record
      if (relief && PW.PLATES && PW.plates) {
        settlement.plateNotes = [];
        const runs = [];
        for (const lot of placed) {
          if (lot.type === 'farm') { runs.push(null); continue; }
          const r = runs[runs.length - 1];
          if (r) r.push(lot); else runs.push([lot]);
        }
        for (const run of runs) {
          if (!run) continue;
          let a = run[0].left - Li(20), b = run[run.length - 1].right + Li(20);
          let ps = PW.plates.planAround(world, a, b, run.map((l) => [l.left, l.right]));
          // (NO LADDER-ONLY EDGE - pw-plates edgeTrouble, the user's 12-18 turns 267/275: a run's end lot whose
          // outer edge would be a step no bank can take is not built - the standing town ends short of the hill
          // - and the run is planned again; s7's #61 'uphill 35 ladder' under its street was one)
          for (let t = PW.plates.edgeTrouble ? PW.plates.edgeTrouble(world, ps, run.map((l) => [l.left, l.right])) : null; t && run.length; t = run.length ? PW.plates.edgeTrouble(world, ps, run.map((l) => [l.left, l.right])) : null) {
            const gone = t.side < 0 ? run.shift() : run.pop();
            placed.splice(placed.indexOf(gone), 1);
            settlement.plateNotes.push(`lot ${gone.left}..${gone.right}: not built - ${t.why}`);
            if (!run.length) { ps = []; break; }
            a = run[0].left - Li(20); b = run[run.length - 1].right + Li(20);
            ps = PW.plates.planAround(world, a, b, run.map((l) => [l.left, l.right]));
          }
          if (!run.length) continue;
          const recs = ps.length ? PW.plates.build(world, ps) || [] : [];
          for (const lot of run) {
            const host = recs.find((r2) => PW.plates.levelUnder(r2, lot.left, lot.right));
            if (host) plated.set(lot, host);
            else settlement.plateNotes.push(`lot ${lot.left}..${lot.right}: no single plate level - own foundations`);
          }
        }
      }
      for (const lot of placed) {
        if (plated.has(lot)) {
          const res = PW.plates.seat(world, plated.get(lot), lot.canvas, lot.canvasX, { side, style, type: lot.type, variant: lot.variant,
            level: lot.level || 1, facing: lot.facing, neutral, underConstruction: neutral, works: [lot.left, lot.right], base: null, plant: lot.plant || null });
          if (res.record) { lot.works = [lot.left, lot.right]; settlement.buildings.push(res.record); continue; }
          settlement.plateNotes.push(`lot ${lot.left}..${lot.right}: ${res.why} - own foundations`);
        }
        const id = world.buildings.length + 1;
        let stamp, base = null;
        if (relief) {
          const result = PW.foundations.place(world, lot.canvas, lot.canvasX, { style, owner: id });
          if (!result) continue;
          stamp = result.stamp;
          base = { G: result.plan.G, walls: result.walls, under: result.under, cores: result.cores };
          lot.works = result.works;
        } else {
          stamp = PW.stampBuilding(world, lot.canvas, lot.canvasX, padY, { owner: id });
          lot.works = [lot.left, lot.right];
        }
        const record = PW.buildingRecord(world, stamp, { id, side, style, type: lot.type, variant: lot.variant,
          level: lot.level || 1, facing: lot.facing, neutral, underConstruction: neutral, works: lot.works, base, plant: lot.plant || null });
        world.buildings.push(record);
        settlement.buildings.push(record);
      }
      // Each building's machines get a level pad of their own, at the middle height of the ground
      // they stand on - where that takes no more than a shallow cut or fill; on steeper ground their
      // plinths are built up under them instead.
      if (relief) {
        for (const b of settlement.buildings) {
          if (!b.plant) continue;
          const rows = [];
          for (let x = b.plant.x0; x <= b.plant.x1; x += 1) if (!PW.getOwner(world, x, world.groundTop[x])) rows.push(world.groundTop[x]);
          if (!rows.length) continue;
          rows.sort((p, q) => p - q);
          const y = rows[rows.length >> 1];
          if (rows[rows.length - 1] - y <= PAD_DEPTH && y - rows[0] <= PAD_DEPTH) terracePad(world, b.plant.x0, b.plant.x1, y);   // (engineered ground - the user's 12-12 plates rule)
        }
      }
      // The street runs 50 cells past the end buildings - but a farm's ground is field, never road:
      // the street stops at a farm that ends the town, and leaves out a farm's lot inside it.
      const ends = settlement.buildings, first = ends[0], last = ends[ends.length - 1];
      const farms = settlement.buildings.filter((b) => b.type === 'farm');
      // (a farm's ground is field, never road: its lot, and the open strip its field grows into)
      const onFarm = (x) => farms.some((b) => (x >= b.works[0] - Li(2) && x <= b.works[1] + Li(2))
        || (b.plant && x >= Math.min(b.plant.x0, b.plant.x1) - Li(2) && x <= Math.max(b.plant.x0, b.plant.x1) + Li(2)));
      // (a hangar's runway takes over from the street at its door: run on past it, the street was paved
      // first and the runway graded over its end, a lid of runway over air and mixed courses under it -
      // seed 11, with the runway welcome where the gaps close up for it)
      const runFrom = (b, dir) => (b.type === 'military' && b.runway && Math.sign(b.runway.direction) === dir && !neutral ? b.runway.from : null);
      let streetLeft = first.type === 'farm' ? first.works[1] + Li(3) : first.works[0] - Li(50);
      let streetRight = last.type === 'farm' ? last.works[0] - Li(3) : last.works[1] + Li(50);
      if (runFrom(first, -1) !== null) streetLeft = Math.max(streetLeft, runFrom(first, -1) + 1);
      if (runFrom(last, 1) !== null) streetRight = Math.min(streetRight, runFrom(last, 1) - 1);
      settlement.streetLeft = streetLeft; settlement.streetRight = streetRight;
      // Streets through the ground floors (style paving) and the runway. In a neutral town the
      // street follows the ground between the buildings' bases (which have their own paving,
      // stages and steps) and runs through each ground floor.
      const streetAt = (x) => {
        if (onFarm(x)) return null;
        if (!relief) return padY;
        for (const b of settlement.buildings) {
          if (x >= b.body.left && x <= b.body.right) return b.ground;
          if (x >= b.works[0] && x <= b.works[1]) return null;
        }
        return world.groundTop[x];
      };
      settlement.streetAt = streetAt;
      // (the user's 2026-12-08 ruling: STREETS ARE LEVELLED - a neutral town's street ran
      // over every rubble hump between its buildings, the supply line weaving over the
      // mounds. Before paving, each open stretch between lots is graded to a smooth line -
      // a running mean anchored at every building's own floor across its body, so the
      // grade meets each door flush - humps cut, dips filled, the skin re-laid.)
      if (relief && streetRight - streetLeft > 2) {
        const n = streetRight - streetLeft + 1;
        const line = new Float64Array(n);
        for (let x = streetLeft; x <= streetRight; x += 1) {
          const b = settlement.buildings.find((q) => x >= q.body.left && x <= q.body.right);
          line[x - streetLeft] = b ? b.ground : world.groundTop[x];
        }
        const MEAN = Li(26), sm = new Float64Array(n);
        for (let i = 0; i < n; i += 1) {
          let sum = 0, c = 0;
          for (let k = -MEAN; k <= MEAN; k += 1) { const j = i + k; if (j >= 0 && j < n) { sum += line[j]; c += 1; } }
          sm[i] = sum / c;
        }
        for (let x = streetLeft; x <= streetRight; x += 1) {
          if (onFarm(x)) continue;
          if (settlement.buildings.some((q) => (x >= q.body.left && x <= q.body.right) || (x >= q.works[0] && x <= q.works[1]))) continue;
          shapeColumn(world, x, Math.round(sm[x - streetLeft]), true);
          PW.refreshGroundTop(world, x);
          if (world.surface0) world.surface0[x] = world.groundTop[x];   // (gen combs re-baseline like the runtime apron: a later rebuild must not read this grade as a mound)
        }
      }
      paveStreet(world, streetLeft, streetRight, streetAt, () => style);
      urbanSkin(world, streetLeft, streetRight, () => style);   // (three layers: the town's ground coat)
      // Each farm's own lot is field (under and around its buildings, its yard among the crops).
      // (N154: sown along each column's own floor line - under a risen floor the line IS the owned
      // floor cell and the sowing skips it, so no crop ever sprouts inside the building)
      for (const b of farms) b.lotField = sowField(world, b.works[0], b.works[1], (x) => PW.foundations.floorLineAt(b, x), random);
      // The runway is graded level with its hangar's floor (a runway is the one strip that is) - where
      // a clear strip fits: on the base's own ground (within 60 of the site's end), inside the map, off
      // the lakes. Where none does, the hangar stands without one (the user's rule).
      for (const b of settlement.buildings) {
        if (b.type !== 'military' || !b.runway || neutral) continue;
        const end = b.runway.from + b.runway.direction * runwayLength, runY = relief ? b.ground : padY;
        const lo = Math.min(b.runway.from, end), hi = Math.max(b.runway.from, end);
        const fits = lo >= Math.max(Li(4), site.x0 - Li(60)) && hi <= Math.min(world.width - Li(5), site.x1 + Li(60))
          && !layout.lakes.some((lake) => lake.left !== undefined && hi > lake.left - Li(30) && lo < lake.right + Li(30));
        if (!fits) { settlement.runwayNote = `no room for a runway (${lo}..${hi} on ${site.x0}..${site.x1})`; continue; }
        terracePad(world, Math.min(b.runway.from, end), Math.max(b.runway.from, end), runY);
        paveRunway(world, b.runway.from, b.runway.direction, runwayLength, runY, style);
        settlement.runway = { from: b.runway.from, to: end, y: runY };
      }
      // Everything laid on the surface, so wild growth keeps clear of it.
      const footprints = settlement.footprints = [[streetLeft, streetRight], ...farms.map((b) => [b.works[0], b.works[1]])];
      if (settlement.runway) footprints.push([Math.min(settlement.runway.from, settlement.runway.to), Math.max(settlement.runway.from, settlement.runway.to)]);
      // Farm fields on the farm's outward side (stopping short of any water), and a pump at the
      // nearest lake.
      const wetAt = (x) => layout.lakes.some((lake) => lake.left !== undefined && x > lake.left - Li(30) && x < lake.right + Li(30));
      for (const b of settlement.buildings.filter((item) => item.type === 'farm')) {
        // (N154: a followed record carries a CLONE of the lot's canvas - the join matches the
        // clone's pristine source too, or every followed farm skipped its field and its pump)
        const lot = placed.find((item) => item.canvas === b.canvas || (b.canvas.follow && item.canvas === b.canvas.follow.source));
        if (!lot) continue;
        const outward = b.facing;
        // (on a flat base the field carries straight on from the lot; on rolling ground it is its
        // own terrace a little way off)
        const gap = relief ? Li(14) : 1;
        const start = outward > 0 ? b.works[1] + gap : b.works[0] - gap;
        // (the farm's own yard takes the first stretch of its land, before the field; a farm
        // without a leading field of its own still ploughs the open strip it was given)
        let length = lot.field ? (neutral ? Li(110) : Li(150)) : Li(90);
        // (and short of a neighbour's works: a field never goes over what a building owns - with the
        // gaps closed up for a runway (the user's rule), seed 7's farm 4 sowed on into tower 5's street
        // and its paved columns stood inside the field unsown)
        const others = settlement.buildings.filter((q) => q !== b && q.body).map((q) => [Math.min(q.body.left, (q.works || [q.body.left])[0]) - Li(4), Math.max(q.body.right, (q.works || [0, q.body.right])[1]) + Li(4)]);
        for (let d = 0; d <= length; d += 1) {
          const x = start + outward * d;
          // (it stops short of the shore: the lake guards a town on that side)
          if (x < 40 || x > world.width - 40 || wetAt(x) || others.some(([a, c]) => x >= a && x <= c)) { length = d - 1; break; }
        }
        // The field follows the lie of the land, ploughed along the slope as fields on rolling
        // ground are: its surface is only eased of bumps and notches (a running mean over 13
        // columns), and it reaches out only as far as the land stays gentle enough to plough
        // (about 1 in 2) - it stops short where the land climbs or falls away.
        length = Math.min(length, ploughable(world, start, outward, length));
        if (length >= Li(60)) {
          const x0 = Math.min(start, start + outward * length), x1 = Math.max(start, start + outward * length);
          const ys = new Int32Array(x1 - x0 + 1);
          for (let x = x0; x <= x1; x += 1) {
            let sum = 0;
            for (let k = -Li(6); k <= Li(6); k += 1) sum += world.groundTop[x + k];
            ys[x - x0] = Math.round(sum / (Li(6) * 2 + 1));
          }
          if (!PW.BACK_GRID) for (let x = x0; x <= x1; x += 1) shapeColumn(world, x, ys[x - x0], true);   // (three layers: the field lies on the land as it is)
          b.field = sowField(world, x0, x1, (x) => world.groundTop[x], random);
          footprints.push([x0, x1]);
        }
        const lake = layout.lakes.filter((item) => item.left !== undefined)
          .sort((p, q) => Math.abs(p.x - b.body.left) - Math.abs(q.x - b.body.left))[0];
        // N62: only one water pump per body of water - the first farm to reach a lake builds
        // THE pump (with its own small core, N50); every later farm shares the water through
        // the bundle instead of sinking a second chamber under the same basin. The strip a
        // second pump WOULD have taken stays reserved all the same, so the wild growth grows
        // the same world it always did (its serial stream reshuffled the whole map's trees
        // otherwise, and one such reshuffle left a flood eroding forever on seed 7).
        if (lake && Math.abs(lake.x - b.body.left) < Li(2200)) {
          const inUse = (spans) => (x) => spans.some(([a, c]) => x >= a - Li(8) && x <= c + Li(8));
          const taken = (x) => inUse(footprints)(x) || world.settlements.some((s) => inUse(s.footprints || [])(x));
          if (lake.pumpOwner) {
            const site = pumpSite(world, lake, b.body.left, taken);
            if (site) footprints.push([site.left, site.right]);
          } else {
            b.pump = lakePump(world, lake, b.body.left, style, b.id, taken);
            if (b.pump) lake.pumpOwner = b.id;
          }
          if (b.pump) {
            footprints.push(b.pump.span);
            // (N160: the intake has no core of its own - it is a pipe. Its print is captured by
            // capturePumpPrints at the END of generation - the pipes and the made ground rework
            // cells in this box after settlements, and a print taken now would fight them)
            if (b.pump.core) b.cores.push({ x: b.pump.core.x, y: b.pump.core.y, kind: 'pump', orb: true, small: true });
          }
        }
      }
      // Base workings: starter shaft from the core pit to the starter node; neutral mine shafts.
      // Both are furnished with cover (mine cars on rails, drums, crates, sandbags...).
      const core = settlement.buildings.find((item) => item.type === 'core');
      if (core) settlement.core = core;
      // (the retirement: no starter mine, no workings - the labyrinth and the roots take their place)
      if (core && !PW.RETIRED) {
        const node = layout.nodes.find((n) => n.starter === side) || layout.nodes.slice().sort((p, q) => Math.abs(p.x - core.body.left) - Math.abs(q.x - core.body.left))[0];
        core.mine = starterMine(world, core, node, dir || 1, side);
        core.mine.props = PW.props.furnishMine(world, core.mine, random);
        if (PW.mining) core.mine.operation = PW.mining.openFromWorkings(world, core.mine, side);
        mineWorkings(world, layout, core.mine, side, random);
      }
      for (const mine of PW.RETIRED ? [] : settlement.buildings.filter((item) => item.type === 'mine')) {
        mine.workings = headframeShaft(world, mine, layout.nodes, side);
        mine.workings.props = PW.props.furnishMine(world, mine.workings, random);
        if (PW.mining) mine.workings.operation = PW.mining.openFromWorkings(world, mine.workings, side);
        mineWorkings(world, layout, mine.workings, side, random);
      }
      // Ground defences beyond the front of each base (past the runway's end); neutrals guard both
      // ends of their street.
      settlement.defences = [];
      // (past the whole town: its street, and any farm and field at its ends)
      const extent = [streetLeft, streetRight, ...settlement.buildings.flatMap((b) => [b.works[0], b.works[1]]),
        ...settlement.buildings.flatMap((b) => [b.field, b.lotField]).filter(Boolean).flatMap((f) => [f.x0, f.x1])];
      const front = (d) => {
        if (settlement.runway && d === dir) return d > 0 ? Math.max(settlement.runway.from, settlement.runway.to) + Li(40) : Math.min(settlement.runway.from, settlement.runway.to) - Li(40);
        return d > 0 ? Math.max(...extent) + Li(40) : Math.min(...extent) - Li(40);
      };
      const builtOn = (x) => [footprints, ...world.settlements.map((s) => s.footprints || [])]
        .some((spans) => spans.some(([a, c]) => x >= a - Li(6) && x <= c + Li(6)));
      for (const d of neutral ? [-1, 1] : [dir]) {
        const start = front(d);
        // The line's own street end is where it starts, so only other works count as taken.
        const line = groundDefences(world, start, d, random, (x) => (x - start) * d > 0 && builtOn(x) && !(x >= streetLeft && x <= streetRight));
        if (!line) continue;
        settlement.defences.push(line);
        footprints.push(line.span);
      }
      world.settlements.push(settlement);
    }
    for (const settlement of world.settlements) gradeYards(world, settlement);
    mountainOutposts(world, layout, seed, styles);
    if (PW.generateDistricts) PW.generateDistricts(world, seed);
    return world.settlements;
  }

  // Between two of a town's lots seated at different floors, the yard grades as a BANK, never a
  // cut (the runtime aprons' rule, generation-side - the user's dirt-layer ruling, 2026-12-07:
  // seed 11's gothic street ended 17 rows above its own farm's bench in a 2-column wall, and the
  // made ground later died against it as a sheer grey face). Every maximal run of open columns
  // (no owner, no road, no field, no water at the surface) inside the town's reach is re-profiled
  // as a smoothstep from the ground at its one anchor to the ground at its other, so the strata
  // laid later outcrop along the bank and pinch out row by row.
  function gradeYards(world, settlement) {
    // (re-opened under the flag by the user's 12-12 plates rule: a town's yards, pads and
    // street banks are its ENGINEERED GROUND, the plates' and roads' own family - with them
    // off, the towns grew kerb cliffs no unit could step. Wild fields stay as the land lies.)
    const bs = settlement.buildings;
    if (!bs || !bs.length) return;
    const left = Math.min(...bs.map((b) => (b.works ? b.works[0] : b.body.left)));
    const right = Math.max(...bs.map((b) => (b.works ? b.works[1] : b.body.right)));
    const a0 = Math.max(Li(40), Math.min(left, settlement.streetLeft || left) - Li(60));
    const b0 = Math.min(world.width - Li(40), Math.max(right, settlement.streetRight || right) + Li(60));
    // The street and runway keep their own ground even where unpaved (a street stops short at an
    // end farm), and the ground under a standing prop (a fence on the bank) is never cut from
    // under it: those columns are the banks' anchors, not their material.
    const spans = [[settlement.streetLeft, settlement.streetRight]];
    if (settlement.runway) spans.push([Math.min(settlement.runway.from, settlement.runway.to), Math.max(settlement.runway.from, settlement.runway.to)]);
    for (const p of world.props || []) if (!p.broken && p.x1 >= a0 && p.x0 <= b0) spans.push([p.x0 - 1, p.x1 + 1]);
    const openCol = (x) => {
      if (spans.some(([a, b]) => a != null && x >= a && x <= b)) return false;
      const g = world.groundTop[x];
      if ((world.mat[g * world.width + x] & 63) === M.WATER) return false;
      if (PW.getOwner(world, x, g) || PW.getOwner(world, x, g - 1)) return false;
      if (PW.getFlags(world, x, g) & (FLAG.ROAD | FLAG.FIELD)) return false;
      return true;
    };
    const smooth = (t) => t * t * (3 - 2 * t);
    let x = a0;
    while (x <= b0) {
      if (!openCol(x)) { x += 1; continue; }
      let r = x;
      while (r + 1 <= b0 && openCol(r + 1)) r += 1;
      const runW = r - x + 1;
      // Only a run BETWEEN two anchors is a yard (a run touching the sweep's bound is the open
      // land past the town's end: the terrain pass owns that); and only a real floor difference
      // is a bank worth cutting.
      if (x > a0 && r < b0 && runW >= Li(6) && runW <= Li(240)) {
        const gA = world.groundTop[x - 1], gB = world.groundTop[r + 1];
        if (Math.abs(gB - gA) >= Li(10)) {
          for (let k = x; k <= r; k += 1) {
            const goal = Math.round(gA + (gB - gA) * smooth((k - x + 0.5) / (runW + 1)));
            shapeColumn(world, k, goal, false);
            PW.refreshGroundTop(world, k);
            if (world.surface0) world.surface0[k] = world.groundTop[k];
          }
          const yTop = Math.min(gA, gB) - Li(60), yBot = Math.max(gA, gB) + Li(10);
          if (PW.flora) PW.flora.afterBlast(world, null, { x0: x, y0: yTop, x1: r, y1: yBot });
        }
      }
      x = r + 1;
    }
    // (the user's 2026-12-08 street ruling, part two: a compound's own yard - the open
    // ground INSIDE its body between its courts and pads - rolls with the raw land and
    // reads as street humps where the street runs through the ground floor. The same
    // bank rule combs it: owned courts, roads, fields and water anchor; a line's casing
    // does not (its column is refused cell-wise by shapeColumn and keeps its collar);
    // free soil grades to the comb's line, mounds cut, dips filled, skin re-laid.)
    for (const b of bs) {
      if (!b.body || b.body.right - b.body.left < Li(12)) continue;
      // (a building seated on a plate stands on the deck, its yard already dead flat: the comb read
      // through its core vaults' open grating to the ground under them and filled the vaults with
      // soil - their foundation lost, the cores breached at once, Large seed 11)
      if (b.onPlate) continue;
      const xs = [], free = [], cur = [];
      for (let x2 = Math.max(Li(4), b.body.left + 1); x2 < Math.min(world.width - Li(5), b.body.right); x2 += 1) {
        const g = world.groundTop[x2];
        const sid = world.mat[g * world.width + x2] & 63;
        let anchor = sid === M.WATER || sid === M.ASPHALT || sid === M.ROADBED;
        if (!anchor) { const o = PW.getOwner(world, x2, g); if (o > 0 && o < 60000) anchor = true; }
        if (!anchor && (PW.getFlags(world, x2, g) & (FLAG.ROAD | FLAG.FIELD))) anchor = true;
        xs.push(x2); free.push(!anchor); cur.push(g);
      }
      if (xs.length < 3) continue;
      const prof = new Float64Array(xs.length);
      for (let i = 0; i < xs.length; i += 1) prof[i] = cur[i];
      const GRADE = 0.45;
      for (let pass = 0; pass < 2; pass += 1) {
        for (let i = 1; i < xs.length; i += 1) if (free[i]) prof[i] = Math.max(prof[i - 1] - GRADE, Math.min(prof[i - 1] + GRADE, prof[i]));
        for (let i = xs.length - 2; i >= 0; i -= 1) if (free[i]) prof[i] = Math.max(prof[i + 1] - GRADE, Math.min(prof[i + 1] + GRADE, prof[i]));
      }
      for (let i = 0; i < xs.length; i += 1) if (free[i] && Math.round(prof[i]) !== cur[i]) {
        shapeColumn(world, xs[i], Math.round(prof[i]), true);
        PW.refreshGroundTop(world, xs[i]);
        if (world.surface0) world.surface0[xs[i]] = world.groundTop[xs[i]];
      }
    }
  }

  // ---- Military on the mountains ---------------------------------------------------------------------
  // Each base garrisons the high ground of its own half: the tallest massifs carry an outpost
  // blockhouse on a bench cut into the summit, on stepped foundations down to the rock, with
  // HESCO gabion walls on the terraces (the mountain-fortress and HESCO refs). The middle of the
  // map belongs to no one, and its summits stay bare. Outposts are not settlements: no street, no
  // pipes, no made ground - a garrison holds a rock.
  // (the user's 12-18 ruling: neutral ground only in the CENTRE, and a side starts only at its own END
  // of the map - no side's building stands at generation between its end and the other's. A side's
  // END ZONE runs from the map's edge to a margin short of the first neutral town on its way in; where
  // a world has no neutral town, its own outer third.)
  function endZone(layout, side, W) {
    const ns = ((layout && layout.sites) || []).filter((s) => s.side === 'neutral');
    if (!ns.length) return side === 'left' ? [0, Math.round(W / 3)] : [Math.round(W * 2 / 3), W];
    return side === 'left' ? [0, Math.min(...ns.map((s) => s.x0)) - Li(200)] : [Math.max(...ns.map((s) => s.x1)) + Li(200), W];
  }
  PW.endZone = endZone;
  function mountainOutposts(world, layout, seed, styles) {
    const random = PW.createRandom(seed + 7171);
    const W = world.width, centre = W / 2;
    world.outposts = [];
    const nearSite = (x) => layout.sites.some((s) => x > s.x0 - Li(500) && x < s.x1 + Li(500));
    const inZone = (m) => {
      const z = endZone(layout, m.x < centre ? 'left' : 'right', W);
      return m.x - m.half * 0.3 >= z[0] && m.x + m.half * 0.3 <= z[1];
    };
    const candidates = layout.mountains
      .filter((m) => m.height >= Li(430) && !nearSite(m.x) && Math.abs(m.x - centre) > W * 0.06 && inZone(m))
      .sort((a, b) => b.height - a.height);
    // (the user's 12-19: the sides' BEGINNER bases on their mountains are gone - a side's military grows from its own
    // seeds now; the centre's neutral bases stay. PW.SIDE_OUTPOSTS: the old way)
    if (PW.SIDE_OUTPOSTS) for (const m of candidates) {
      const side = m.x < centre ? 'left' : 'right';
      // Tallest first, until each side holds two summits; a peak too sheer even for terraces is
      // passed over for the next, and only built outposts keep others at a distance.
      if (world.outposts.filter((p) => p.side === side).length >= 2) continue;
      if (world.outposts.some((p) => Math.abs(p.summit - m.x) < Li(1600))) continue;
      placeOutpost(world, seed, random, side, styles[side], { m });
    }
    centreBases(world, layout, seed, styles, random);
  }
  // One outpost: on mountain `at.m`'s summit, or (at.xOf) at the column it gives for the blockhouse's
  // half-width. Its works run their lift on down into the labyrinth where `at.maze` finds it under the
  // shaft. A NEUTRAL one (side 'neutral') faces `at.facing`. Null where the site won't take one.
  function placeOutpost(world, seed, random, side, style, at) {
    const T = PW.buildingTypes, W = world.width;
    const neutral = side === 'neutral';
    const facing = at.facing || (side === 'left' ? 1 : -1);
    const id = world.buildings.length + 1;
    const canvas = T.military({ style, level: 3, variant: 'outpost', seed: seed + id * 613, facing, deviceFacing: facing });
    // The summit itself (the massif's highest column near the main peak), cut down to a bench
    // wide enough for the blockhouse and a walk around it.
    const half = Math.ceil((canvas.body.right - canvas.body.left) / 2) + Li(16);
    let summit;
    if (at.xOf) {
      summit = at.xOf(half);
      if (summit === null) return null;
    } else {
      const m = at.m, span = Math.max(Li(60), Math.round(m.half * 0.3));
      summit = Math.round(m.x);
      for (let x = Math.round(m.x) - span; x <= Math.round(m.x) + span; x += 1) {
        if (x > 2 && x < W - 3 && world.groundTop[x] < world.groundTop[summit]) summit = x;
      }
    }
    // The bench is cut at least 56 into the summit (C2: the base sits IN the mountain, rock
    // shoulders rising either side of it) - deeper on a sheer crag, so its edges need no more
    // build-up than solid terraces can give; a peak that would need more than a 104-cell cut
    // is left to the next candidate.
    let benchMax = 0;
    for (let x = summit - half; x <= summit + half; x += 1) benchMax = Math.max(benchMax, world.groundTop[x]);
    const Y0 = Math.max(world.groundTop[summit] + Li(56), benchMax - Li(100));
    // (at.benchY: a bench row shared with a neighbour - the middle massif's inner pair, one floor
    // across the summit; its depth judged by the pair's own rule there)
    const Y = at.benchY ? at.benchY(Y0, summit, half) : Y0;
    if (!at.benchY && Y - world.groundTop[summit] > Li(104)) return null;
    const terrace = PW.foundations.rockTerrace(world, summit - half, summit + half, Y, style, id);
    if (!terrace) return null;
    const canvasX = summit - Math.round((canvas.body.left + canvas.body.right) / 2);
    const result = PW.foundations.place(world, canvas, canvasX, { style, owner: id });
    if (!result) return null;
    const record = PW.buildingRecord(world, result.stamp, { id, side, style, type: 'military', variant: 'outpost',
      level: 3, facing, neutral, underConstruction: false, works: [terrace.x0, terrace.x1], plant: null,
      base: { G: result.plan.G, walls: result.walls, under: result.under, cores: result.cores } });
    world.buildings.push(record);
    // HESCO gabions on the terraces: a basket on each tread past the first (clear of the walls
    // and doors), so the steps carry a broken defensive wall down both flanks.
    for (const tread of terrace.treads) if (Math.abs(tread.x - summit) > half + Li(20)) hesco(world, tread, style, random);
    const works = mountainWorks(world, summit, half, Y, id, facing, record.cores.map((q) => q.x), at.maze || null);
    const post = { side, style, building: record, terrace, summit, half, benchY: Y, ladder: works.ladder || null,
      footprints: [[terrace.x0 - Li(10), terrace.x1 + Li(10)], ...works.footprints] };
    if (at.xOf) { post.centre = true; post.maze = works.maze; }
    world.outposts.push(post);
    return post;
  }
  // THE MIDDLE MASSIF'S FOUR BASES (the user's 12-17 order 4f and drawing: 'four military bases on
  // top, with entrances into the labyrinth'). The old rule kept the middle's summits bare; now its
  // crest carries four outposts, all NEUTRAL (the user's 12-18 ruling: neutral ground only in the
  // centre, no side's base there at generation - their guns fire on everyone, in the neutral colour),
  // the west pair facing west, the east pair east - each the blockhouse on its bench with its works
  // under it, and each one's lift running on down into the labyrinth's top level: the base's way into
  // the maze. They are no town's: no supply line reaches out to them (pw-pipes passes `centre` posts).
  // The road's lifts (order 4g) are given their columns here, each owned by the nearest base.
  function centreBases(world, layout, seed, styles, random) {
    const lab = layout.labyrinth, MM = layout.mountains && layout.mountains.find((m) => m.centre);
    if (!lab || !MM || !PW.foundations || !PW.foundations.rockTerrace) return;
    const W = world.width, gT = world.groundTop;
    const top = (lab.galleries || []).find((g) => g.top);
    let summit = Math.round(MM.x);
    for (let x = Math.round(MM.x - MM.half * 0.3); x <= MM.x + MM.half * 0.3; x += 1) if (x > 8 && x < W - 9 && gT[x] < gT[summit]) summit = x;
    // (the maze under a column: the labyrinth's top level, its first open row and its floor)
    const maze = top ? (x, below) => {
      const SW = Li(7) + Li(4);
      if (x - SW < top.x0 || x + SW > top.x1) return null;
      // (a lift is found by its COLUMN - pw-troops ductAt: one column, one lift - so no base's shaft
      // shares columns with a road lift's under it)
      if ((lab.lifts || []).some((L) => !L.why && Math.abs(L.x - x) < Li(26))) return null;
      for (let y = Math.max(8, below); y <= top.floor; y += 1) {
        if (PW.tunnels.netAt(world, x, y) === lab.net) return { top: y, floor: top.floor };
      }
      return null;
    } : null;
    // Outward from the summit, a pair a side: each site its blockhouse's half-width past the last one's
    // works (the crest a ridge GAP wide between the inner pair), stepped on down the flank where a
    // site won't take one (too sheer for the bench) - while it still stands over the maze's top level.
    // (the INNER PAIR stand back to back on ONE bench across the summit - the same row cut under both,
    // the deeper of their own two - so a man up there has a floor from one to the other and down their
    // terraces, not a spike of rock between two cuts that he walks into and stops at: PS's crest suite,
    // the man set down on the summit, 12-18)
    const GAP = Li(30), STEP = Li(24);
    // (THE CENTRE FORTRESS, stage S1 - the user's 12-22, board/CENTRE-MOUNTAIN-PLAN-wgm.md: the inner pair stand PAD apart, the
    // rock between them cut to one flat DROP ZONE at their shared bench row for the helicopters' fast-rope, behind every crest
    // gun's cone; the outer pair each carry a gun shelf outside their bench with two neutral crest guns facing outward and
    // downhill. PW.CENTRE_FORT off: the pair as before, no shelf, no guns)
    const FORT = PW.CENTRE_FORT !== false;
    // (the summit is cut down to ONE level bench first - the pad and both inner benches in one cut at the row a post's bench
    // would take at the summit - and the inner pair seated on it either side of the pad: set 120 cells down the flanks on
    // their own, an inner post's uphill side rose far more than its bench could be stepped and the cutter refused it)
    let PAD = 0, padY = null;
    if (FORT) {
      const span = Li(240) / 2 + 2 * Li(62) + Li(8);
      let bm = 0; for (let x = summit - span; x <= summit + span; x += 1) bm = Math.max(bm, gT[Math.max(0, Math.min(W - 1, x))]);
      const Y = Math.max(gT[summit] + Li(56), bm - Li(100));
      if (summit - span > 8 && summit + span < W - 9 && rockBench(world, summit - span, summit + span, Y, styles.neutral || styles.left)) { PAD = Li(240); padY = Y; }
    }
    const naturalY = (s, h) => {
      let bm = 0;
      for (let x = s - h; x <= s + h; x += 1) bm = Math.max(bm, gT[Math.max(0, Math.min(W - 1, x))]);
      return Math.max(gT[s] + Li(56), bm - Li(100));
    };
    let innerY = null;
    const sited = [];
    const style = styles.neutral || styles.left;
    for (const dir of [-1, 1]) {
      let edge = summit;   // (the inner edge the next site must stand clear of: the summit itself for the inner pair)
      for (let k = 0; k < 2; k += 1) {
        let post = null;
        // (the fortress's OUTER post: its bench pre-cut as rock at its row before it is placed - built up over the pad's stepped edge
        // as its own fill, the planner seated it on the surface under the fill, 11-16 rows down. Moved clear of the summit cut onto
        // untouched rock instead, it found no flank it could bench on seeds 3 and 11 before the maze's top gallery ended)
        if (padY !== null && k === 1) { const h = Li(62), sx = edge + dir * h, Yo = padY + Li(120); rockBench(world, Math.min(sx - h - Li(8), sx + h + Li(8)), Math.max(sx - h - Li(8), sx + h + Li(8)), Yo, style); }
        for (let tries = 0; tries < (padY !== null ? 14 : 8) && !post; tries += 1) {
          post = placeOutpost(world, seed, random, 'neutral', style, { maze, facing: dir, xOf: (half) => {
            const x = edge + dir * (half + (k === 0 ? PAD / 2 : 0) + tries * STEP);
            return x - half < 8 || x + half > W - 9 || (top && (x < top.x0 || x > top.x1)) ? null : x;
          }, benchY: k === 0 && tries === 0 ? (Y0, x, half) => {
            if (padY !== null) { innerY = padY; return padY; }
            if (innerY === null) innerY = Math.max(Y0, naturalY(Math.round(2 * summit - x), half));
            return Math.max(innerY, Y0);
          } : padY !== null && k === 1 ? (Y0) => Math.min(Y0, padY + Li(120)) : null });
        }
        if (!post) break;
        post.dir = dir; post.inner = k === 0;
        sited.push(post);
        edge = post.summit + dir * (post.half + GAP);
      }
    }
    // (the road's lifts: a column each, owned by the nearest base - it rides while that base's core lives -
    // its stops the road's floor and the leg's: d.stops, for pw-troops' ride)
    for (const L of lab.lifts || []) {
      if (!sited.length || !PW.foundations.siteColumn) break;
      if (L.why) continue;   // (a shaft the maze could not sink: its reason kept on the record)
      const owner = sited.reduce((b, p) => (Math.abs(p.summit - L.x) < Math.abs(b.summit - L.x) ? p : b), sited[0]).building.id;
      const d = PW.foundations.siteColumn(world, L.x, L.top - Li(4), L.foot + 1, owner);
      if (d) { d.stops = L.stops || [L.foot, L.top]; d.tunnel = true; L.owner = owner; }
    }
    if (FORT && sited.length) centreFortWorks(world, sited, innerY, style, summit);
  }
  // The fortress's works on the summit (S1): the DROP ZONE between the inner pair - their two benches joined by one flat cut at
  // the shared row, painted as a landing strip (paint only), recorded in world.helipads for PS's helicopter AI - and the GUN
  // SHELVES: a flat shelf cut outside each outer blockhouse's bench at its own bench row, two neutral turret bases on it facing
  // outward (at 'crest': pw-mounts re-seats them only while the fortress is fed, and they go with the last blockhouse core).
  // The drop zone lies behind every gun's 75-degree cone and above the shelves; the maze's middle lift comes up through it.
  // A ROCK BENCH: the terrace cutter's cut and build-up, then its unowned foundation made STONE again, so the bench is LAND -
  // the planner seats a building on the first unowned earth of a column, and on made ground it seated the blockhouses down
  // inside the bench (12 rows for the inner pair, their doors opening into the pad). The look is the cutter's stepped courses.
  function rockBench(world, x0, x1, Y, style) {
    const W = world.width;
    if (!PW.foundations.rockTerrace(world, x0, x1, Y, style, 0)) return false;
    for (let x = Math.max(1, x0 - Li(120)); x <= Math.min(W - 2, x1 + Li(120)); x += 1) {
      for (let y = Math.max(1, Y - Li(10)); y <= Math.min(world.height - 2, Y + Li(130)); y += 1) {
        if ((PW.get(world, x, y) & PW.ID_MASK) === M.FOUNDATION && !PW.getOwner(world, x, y)) PW.set(world, x, y, M.STONE | ((PW.hash2(x, y) & 3) << 6), { quiet: true });
      }
    }
    refreshTop(world, x0 - Li(120), x1 + Li(120), Y);
    return true;
  }
  // (the terrace cutter leaves world.groundTop as it was: under a shelf built UP the table still read the flank under the fill,
  // and pw-mounts' finder saw no flat there; after a cut it read air. Read again from above the works)
  function refreshTop(world, x0, x1, Y) {
    if (!PW.refreshGroundTop) return;
    for (let x = Math.max(1, x0); x <= Math.min(world.width - 2, x1); x += 1) PW.refreshGroundTop(world, x, Math.max(0, Math.min(world.groundTop[x], Y - Li(8))));
  }
  // (a cut capped in FOUNDATION is no ground to world.groundTop - the table skips it to the rock under the fill - so the
  // mounts' finder read the flank there and the pad its cut floor; the pad and the shelves are PAVED: asphalt on a road
  // bed, the land's own kinds, which the table counts and a plate seats on)
  function pave(world, x0, x1, Y) {
    for (let x = Math.max(1, x0); x <= Math.min(world.width - 2, x1); x += 1) {
      const top = PW.get(world, x, Y) & PW.ID_MASK;
      if ((top !== M.FOUNDATION && top !== M.STONE) || PW.getOwner(world, x, Y)) continue;
      PW.set(world, x, Y, M.ASPHALT, { quiet: true }); PW.setOwner(world, x, Y, 0);
      const under = PW.get(world, x, Y + 1) & PW.ID_MASK;
      if ((under === M.FOUNDATION || under === M.STONE) && !PW.getOwner(world, x, Y + 1)) { PW.set(world, x, Y + 1, M.ROADBED, { quiet: true }); PW.setOwner(world, x, Y + 1, 0); }
    }
  }
  function centreFortWorks(world, sited, innerY, style, summit) {
    // (the gun shelf outside an outer blockhouse: two plates SPACING apart; the inner one held Li(16) off the terrace - the
    // blockhouse claims the air over its terrace's last cells, and at Li(140) with the inner plate at the shelf's end the west
    // shelf had no room for it on seed 7)
    const W = world.width, SHELF = Li(160);
    const L = sited.find((p) => p.dir === -1 && p.inner), R = sited.find((p) => p.dir === 1 && p.inner);
    world.helipads = world.helipads || [];
    if (L && R && innerY !== null) {
      const x0 = L.summit + L.half + 1, x1 = R.summit - R.half - 1;
      const cut = x1 - x0 >= Li(160) ? PW.foundations.rockTerrace(world, x0, x1, innerY, style, 0) : null;
      if (cut) {
        pave(world, x0, x1, innerY);
        refreshTop(world, x0, x1, innerY);
        // (a landing strip: the pad's two top rows pale, a dark dash every Li(20) - the paint layer only, no cell changed)
        const pale = PW.abgr(176, 178, 172, 255), dark = PW.abgr(58, 60, 58, 255);
        for (let x = x0; x <= x1; x += 1) for (let y = innerY; y < innerY + Li(2); y += 1) {
          const id = PW.get(world, x, y) & PW.ID_MASK;
          if (id !== M.ASPHALT && id !== M.ROADBED && id !== M.FOUNDATION) continue;
          PW.setLayer(world, 'paint', x, y, ((x - x0) % Li(20)) < Li(6) && x > x0 + Li(10) && x < x1 - Li(10) ? dark : pale);
        }
        world.helipads.push({ x0, x1, y: innerY, kind: 'drop', side: 'neutral', town: null, live: true });
      }
    }
    for (const p of sited) {
      if (p.inner || !PW.mounts || !PW.mounts.place) continue;
      const dir = p.dir;
      // (just past the blockhouse's own terrace: cut inside it, the shelf lay under the terrace's stepped fill and had no sky over it)
      const a = dir > 0 ? p.terrace.x1 + 1 : p.terrace.x0 - 1, b = a + dir * (SHELF - 1);
      const s0 = Math.max(8, Math.min(a, b)), s1 = Math.min(W - 9, Math.max(a, b));
      // (the shelf steps DOWN with the flank: at least Li(10) under the bench, and no deeper in fill than the cutter builds up -
      // cut at the bench row its far end wanted 85 rows of fill on the east flank and the cutter refused)
      let hi = 0; for (let x = s0; x <= s1; x += 1) hi = Math.max(hi, world.groundTop[x]);
      const Y = Math.max(p.benchY + Li(10), hi - Li(100));
      if (!PW.foundations.rockTerrace(world, s0, s1, Y, style, 0)) continue;
      pave(world, s0, s1, Y);
      refreshTop(world, s0 - Li(100), s1 + Li(100), Y);
      const inner = dir > 0 ? [s0 + Li(16), s0 + Li(70)] : [s1 - Li(70), s1 - Li(16)], outer = dir > 0 ? [s1 - Li(50), s1] : [s0, s0 + Li(50)];
      for (const [q0, q1] of [outer, inner]) {
        PW.mounts.place(world, q0, q1, { near: (q0 + q1) / 2, side: 'neutral', style, facing: dir, at: 'crest', road: true });   // (road: the shelf is paved)
      }
    }
    townPads(world, summit);
  }
  // THE TOWNS' LANDING PADS (plan section 5, approved 12-22): a paved, level plate PAD_W wide past each neutral town's street
  // edge on the massif's side - out where the world's own turret plates stand for the same reason: a town grades and builds
  // over its own span as it grows and would take a pad laid in it. The flattest stretch in reach (nearest among equals), clear of
  // water, roads, tunnels and the highway's approaches, with no line or anyone's cells within a few rows of the surface; levelled
  // at its median row - cut and filled with the land's own soil, blended into the land over RAMP cells either side (no step a man
  // or a hull balks at) - and paved. Recorded in world.helipads as kind 'pad' with its town's span; pw-centre-fort keeps its
  // `live` - the town standing - each second. Its use (land, reload, board, a side taking it over) is PS's H5.
  // ONE PAD past a site's two edges - the flattest stretch nearest the site, toward first, then the far side - levelled, blended and
  // paved as the towns' pads are (S1); the record pushed to world.helipads with rec's side, town, base and site. Callable after
  // generation as PW.helipadLay (the sides' HOME pads, S4 - pw-centre-fort lays one beside each seat once the seat stands, 12-24).
  function layPad(world, edgeL, edgeR, toward, rec) {
    rec = rec || {};
    const W = world.width, gt = world.groundTop, PAD_W = Li(200), RAMP_MIN = Li(40), RAMP_MAX = Li(120), FAR = Li(1400);
    const rampOf = (range) => Math.max(RAMP_MIN, Math.min(RAMP_MAX, 2 * range));
    const roads = (world.roadTunnels || []).map((t) => [t.a - Li(120), t.b + Li(120)]);
    const plates = (world.mounts || []).map((m) => [m.base.x0 - Li(30), m.base.x1 + Li(30)]);
    // (and the towns' own works out on the land: a defence line's sandbags, hedgehogs and wire, a runway, a farm's field - the
    // first pad on seed 7 ramped into the east town's defence line, soil over its props and ground cut from under its hedgehogs)
    const works = [];
    for (const st of world.settlements || []) {
      for (const line of st.defences || []) if (line && line.span) works.push([line.span[0] - Li(20), line.span[1] + Li(20)]);
      if (st.runway) works.push([Math.min(st.runway.from, st.runway.to) - Li(20), Math.max(st.runway.from, st.runway.to) + Li(20)]);
    }
    for (const b of world.buildings || []) if (b && b.field) works.push([b.field.x0 - Li(20), b.field.x1 + Li(20)]);
    const surfaceBad = (x) => {
      const g = gt[x], id = PW.get(world, x, g) & PW.ID_MASK;
      if (id === M.WATER || (PW.get(world, x, g - 1) & PW.ID_MASK) === M.WATER || PW.getOwner(world, x, g)) return true;
      if (PW.getFlags(world, x, g) & (FLAG.ROAD | FLAG.TUNNEL)) return true;
      return roads.some((r) => x >= r[0] && x <= r[1]) || plates.some((r) => x >= r[0] && x <= r[1]) || works.some((r) => x >= r[0] && x <= r[1]);
    };
    // (nothing to cut into: no line, no bore, nobody's cells in the rows the pad touches - from over the stretch's top to its two
    // paving rows under its bottom; a check Li(24) deep found the towns' shallow supply trunks under every stretch on seeds 3 and 11)
    const deepBad = (x, lo, hi) => {
      for (let y = Math.max(1, lo - Li(4)); y <= Math.min(world.height - 2, hi + 3); y += 1) {
        if ((PW.get(world, x, y) & PW.ID_MASK) === M.PIPE || PW.getOwner(world, x, y)) return true;
        if (PW.getFlags(world, x, y) & (FLAG.TUNNEL | FLAG.HOLLOW)) return true;
      }
      return false;
    };
      let best = null;
      const tally = { surface: 0, deep: 0, steep: 0, ok: 0 };
      for (const dir of [toward, -toward]) {
      if (best) break;
      const edge = dir > 0 ? edgeR : edgeL;
      for (let d = Li(140); d <= FAR; d += 2) {
        const a = edge + dir * d, x0 = dir > 0 ? a : a - PAD_W, x1 = x0 + PAD_W;
        if (x0 - RAMP_MAX < 10 || x1 + RAMP_MAX > W - 10) break;
        let lo = Infinity, hi = -Infinity, ok = true;
        for (let x = x0; x <= x1 && ok; x += 1) { if (surfaceBad(x)) ok = false; else { lo = Math.min(lo, gt[x]); hi = Math.max(hi, gt[x]); } }
        const RAMP = ok ? rampOf(hi - lo) : 0;
        for (let x = x0 - RAMP; x <= x1 + RAMP && ok; x += 1) if ((x < x0 || x > x1) && surfaceBad(x)) ok = false;
        if (!ok) { tally.surface += 1; continue; }
        tally.ok += 1;
        const score = (hi - lo) * 10 + d / Li(20);   // (the flattest first; among equals the nearest)
        if (best && score >= best.score) continue;
        let deep = false;
        for (let x = x0 - RAMP; x <= x1 + RAMP && !deep; x += 2) deep = deepBad(x, Math.min(lo, gt[x]), Math.max(hi, gt[x]));
        if (!deep) best = { x0, x1, lo, hi, score, ramp: RAMP }; else tally.deep += 1;
      }
      }
      // (a town left without a pad says why, for the suites and the helicopters: world.padsMissing)
      if (!best || best.hi - best.lo > Li(100)) { (world.padsMissing || (world.padsMissing = [])).push({ site: [edgeL, edgeR], tally, best: best && { x0: best.x0, range: best.hi - best.lo } }); return null; }
      const rows = []; for (let x = best.x0; x <= best.x1; x += 1) rows.push(gt[x]); rows.sort((p, q) => p - q);
      const Y = rows[rows.length >> 1];
      const dash = PW.abgr(58, 60, 58, 255), yellow = PW.abgr(196, 172, 70, 255);
      const RAMP = best.ramp;
      for (let x = best.x0 - RAMP; x <= best.x1 + RAMP; x += 1) {
        const g = gt[x], out = x < best.x0 ? best.x0 - x : x > best.x1 ? x - best.x1 : 0;
        const T = out ? Math.round(Y + (g - Y) * (out / RAMP)) : Y;
        for (let y = Math.min(g, T) - Li(240); y < Math.min(g, T); y += 1) if (y > 0) PW.setLayer(world, 'deco', x, y, 0);
        if (T > g) for (let y = g; y < T; y += 1) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setLayer(world, 'deco', x, y, 0); }
        if (T < g) for (let y = T; y < g; y += 1) { PW.set(world, x, y, M.SOIL | ((PW.hash2(x, y) & 3) << 6), { quiet: true }); PW.setLayer(world, 'deco', x, y, 0); }
        PW.setLayer(world, 'deco', x, T, 0);
        if (!out) {
          PW.set(world, x, Y, M.ASPHALT, { quiet: true });
          PW.set(world, x, Y + 1, M.ROADBED, { quiet: true });
          PW.setLayer(world, 'paint', x, Y, ((x - best.x0) % Li(20)) < Li(6) && x > best.x0 + Li(10) && x < best.x1 - Li(10) ? dash : yellow);
        } else if (T !== g) {
          const top = PW.get(world, x, T) & PW.ID_MASK;
          if (top === M.SOIL || top === M.STONE || top === M.CLAY || top === M.GRAVEL) PW.set(world, x, T, M.TOPSOIL | ((PW.hash2(x, T) & 3) << 6), { quiet: true });
        }
      }
      refreshTop(world, best.x0 - RAMP, best.x1 + RAMP, Math.min(Y, best.lo) - Li(4));
      const pad = { x0: best.x0, x1: best.x1, y: Y, kind: 'pad', side: rec.side || 'neutral', town: rec.town ?? null, base: rec.base ?? null, site: rec.site || { x0: edgeL, x1: edgeR }, live: true };
      world.helipads = world.helipads || [];
      world.helipads.push(pad);
      return pad;
  }
  PW.helipadLay = layPad;
  function townPads(world, summit) {
    for (const st of world.settlements || []) {
      if (st.side !== 'neutral' || !Number.isFinite(st.streetLeft) || !Number.isFinite(st.streetRight)) continue;
      // (the massif's side first; where the town's own works fill that side - seeds 3 and 11 - its far side)
      const toward = Math.sign(summit - (st.streetLeft + st.streetRight) / 2) || 1;
      layPad(world, st.streetLeft, st.streetRight, toward, { side: 'neutral', town: null, site: { x0: st.streetLeft, x1: st.streetRight } });
    }
  }
  // C2 (your update): the base is IN the mountain, not perched on it. Under the bench two
  // galleries are carved into the massif, Maginot-fashion - command over stores - joined by a
  // ladder shaft that runs on down to a junction stub for the tunnels (step H). A portal with a
  // cast concrete frame opens on the home flank for resupply, embrasure slits look out over the
  // enemy side, and the crown of the summit round the works is lined with reinforcement that
  // follows the mountain's own shape.
  const REINF = [96, 104, 100], REINF_DARK = [74, 80, 78], REINF_LIT = [122, 130, 124];
  function mountainWorks(world, summit, half, Y, id, facing, coreXs = [], maze = null) {
    const footprints = [];
    const armour = (x, y, edge, stud) => {
      PW.set(world, x, y, M.REINFORCED, { quiet: true });
      PW.setLayer(world, 'paint', x, y, rgb(edge ? REINF_DARK : stud ? REINF_LIT : REINF));
      PW.setLayer(world, 'deco', x, y, 0);
      PW.setOwner(world, x, y, id);
    };
    const rock = (x, y) => { const d = PW.get(world, x, y) & 63; return d !== M.AIR && d !== M.WATER && PW.mat.ground[d]; };
    // The two galleries inside the massif, and the reinforced shell round each. A gallery takes
    // only the rock that is really there: its span is clamped to the columns with solid cover
    // over the shell (a narrow crag pushes it deeper and narrower rather than poking its ring
    // out of the mountainside).
    const clamp = (g) => {
      let x0 = g.x0, x1 = g.x1;
      const covered = (x) => world.groundTop[x] <= g.y0 - Li(14);
      while (x0 < x1 && !covered(x0)) x0 += 1;
      while (x1 > x0 && !covered(x1)) x1 -= 1;
      if (x1 - x0 < Li(50)) return null;
      return { x0, x1, y0: g.y0, y1: g.y1 };
    };
    // (48 below the bench: the blockhouse's beds and vaults - and the bundle through their
    // connectors - sit whole above the command gallery's ceiling, nothing cut off)
    const g1 = clamp({ x0: summit - half + Li(6), x1: summit + half - Li(6), y0: Y + Li(48), y1: Y + Li(88) })
      || clamp({ x0: summit - half + Li(6), x1: summit + half - Li(6), y0: Y + Li(78), y1: Y + Li(118) });
    if (!g1) return { footprints, galleries: [], shaft: null };
    const g2 = clamp({ x0: summit - half + Li(16), x1: summit + half - Li(2), y0: g1.y1 + Li(26), y1: g1.y1 + Li(66) });
    for (const g of [g1, g2]) {
      if (!g) continue;
      PW.bunkers.reinforce(world, g.x0 - Li(4), g.y0 - Li(4), g.x1 + Li(4), g.y1 + Li(4), id);
      carveBox(world, g.x0, g.y0, g.x1, g.y1, id, Li(4));
      tunnelLamps(world, g.x0, g.x1, g.y0 + Li(2), Li(48));
    }
    // The ladder shaft: bench to command, command to stores, and on down to the tunnels' stub.
    // It keeps clear of every core (the user's note: nothing cuts a bed off) - candidates are
    // tried until one stands at least 20 from each, inside the command gallery's span.
    let shaftX = summit - facing * Math.round(half * 0.45);
    for (const f of [0.45, 0.25, 0.62, 0.08, -0.18, -0.4]) {
      const cand = Math.max(g1.x0 + Li(10), Math.min(g1.x1 - Li(10), summit - facing * Math.round(half * f)));
      if (coreXs.every((cx) => Math.abs(cand - cx) >= Li(20))) { shaftX = cand; break; }
    }
    // (none of those clear of the beds - item 10's narrower blockhouse sets its cores closer: the
    // shaft cut down through a vault, its grating gone, and its men came up into the pit - seed 3)
    if (!coreXs.every((cx) => Math.abs(shaftX - cx) >= Li(20))) {
      let best = -1;
      for (let x = g1.x0 + Li(10); x <= g1.x1 - Li(10); x += 1) {
        const d = coreXs.length ? Math.min(...coreXs.map((cx) => Math.abs(x - cx))) : Infinity;
        if (d > best) { best = d; shaftX = x; }
      }
    }
    // (a middle-massif base - 4f: where the labyrinth's top level lies under the shaft, the shaft and its
    // lift run on down into it, the maze the base's junction - no stub chamber cut over a sixty-row drop)
    let link = maze ? maze(shaftX, (g2 || g1).y1 + Li(26)) : null;
    if (maze && !link) {
      for (const f of [0.45, 0.25, 0.62, 0.08, -0.18, -0.4, 0.75, -0.6]) {
        const cand = Math.max(g1.x0 + Li(10), Math.min(g1.x1 - Li(10), summit - facing * Math.round(half * f)));
        if (!coreXs.every((cx) => Math.abs(cand - cx) >= Li(20))) continue;
        const l2 = maze(cand, (g2 || g1).y1 + Li(26));
        if (l2) { shaftX = cand; link = l2; break; }
      }
    }
    const shaftBottom = link ? link.top - 1 : g2.y1 + Li(50);
    // (item 10: a man's door at the drawings' own reduction)
    const DH = Math.max(1, Math.round(S.DOOR_H / ((PW.SCALE && PW.SCALE.build) || SCALE_K))), SW = Li(7);
    // N35: the shaft is lined and its junction stub is a carved, lit chamber - built works in
    // the tunnel-lab language, never a black cut the eye reads as severed core matter.
    PW.bunkers.reinforce(world, shaftX - SW, Y - DH, shaftX + SW, link ? shaftBottom : shaftBottom + Li(26), id);
    for (let y = Y - DH; y <= shaftBottom; y += 1) {
      for (let dx = -SW; dx <= SW; dx += 1) {
        if (PW.get(world, shaftX + dx, y) & 63) PW.set(world, shaftX + dx, y, M.AIR, { quiet: true });
        const tk = Math.abs(dx) >= Li(6) ? 0.62 : 0.78;
        PW.setLayer(world, 'back', shaftX + dx, y, rgb([TUNNEL.back[0] * tk | 0, TUNNEL.back[1] * tk | 0, TUNNEL.back[2] * tk | 0]));
        PW.setLayer(world, 'deco', shaftX + dx, y, 0);
      }
    }
    let shaftLadder = null;   // (the shaft's ladder and landings, kept by keepShafts)
    const landings = [];
    if (!PW.BACK_GRID) ladder(world, shaftX - Li(6), Y - DH + Li(4), link ? link.floor : shaftBottom - Li(2));
    // (the user's 12-12 rule: the drawn shaft ladder goes - the lifts' same anti-grav column
    // rides the shaft between the gallery and the tunnel junction instead)
    else if (PW.foundations && PW.foundations.siteColumn) {
      PW.foundations.siteColumn(world, shaftX, Y - DH + Li(4), link ? link.floor + 1 : shaftBottom + Li(2), id);
      // (and the shaft flagged a LADDER its whole width, as the road lifts are - undrawn, the 12-12 rule: a man
      // crossing the bench stands across the mouth on its top rung, and climbs it down or out. Open, the mouth
      // was a 5-column hole 115 rows deep in the summit's walk - PS's s3 run, 285 men in one cell at a base's
      // lift, 12-19; every outer-mountain base on s7/s3/s11)
      // (from the bench's deck down - its top rung flush with the floor men stand on: the door's height over
      // the bench, and the row they stand in, are inside the outpost's body, and the 12-12 rule allows no
      // ladder cell there - pw-no-stairs s7, 80 cells)
      // (and its air the LAND's, not the outpost's: lined, the shaft's cells kept the base's id, and a building's
      // own cell is passed as the building - no wall, no floor, and its ladder no ladder to the way-finding. Men in
      // the galleries planned no way out but the adit: s11's right outer base, every plan from g1/g2 west ending at
      // the shaft's wall at 15002, and the armies that walked in by the adit piled there - r@15020,600, PS's
      // 45-min rounds 12-19. A climbable shaft in the rock, as N37's mine shafts are)
      for (let y = Y + 1; y <= (link ? link.floor : shaftBottom - Li(2)); y += 1) {
        for (let dx = -SW; dx <= SW; dx += 1) if (!(PW.get(world, shaftX + dx, y) & 63)) { PW.setFlag(world, shaftX + dx, y, FLAG.LADDER); PW.setOwner(world, shaftX + dx, y, 0); }
      }
      // (a LANDING where each gallery meets the shaft: a platform row across it at the gallery's floor, its
      // ladder flag kept - PS's plan() steps off a ladder mid-height only at one; with none a man in a gallery
      // had no way to the shaft, nor one on the ladder into the gallery: s11's right outer base, 12-19)
      // (and one at the MOUTH, the bench's deck row: the hole in the summit's walk decked over - a hull drives across
      // it, a man stands on it or climbs down through it. With the galleries' landings under an open mouth, the
      // hulls' look-ahead read the shaft as a tunnel's way down and stopped at it - pw-passes s3/s7/s11)
      for (const g of [{ x0: shaftX - SW, x1: shaftX + SW, y1: Y, mouth: true }, g1, g2]) {
        if (!g || g.x0 > shaftX + SW + 1 || g.x1 < shaftX - SW - 1) continue;
        const fy = g.y1 + 1;
        if ((!g.mouth && fy <= Y + 1) || fy >= (link ? link.floor : shaftBottom - Li(2))) continue;
        for (let dx = -SW; dx <= SW; dx += 1) {
          PW.set(world, shaftX + dx, fy, M.PLATFORM, { quiet: true });
          PW.setOwner(world, shaftX + dx, fy, 0);
          PW.setFlag(world, shaftX + dx, fy, FLAG.LADDER, true);
        }
        landings.push(fy);
      }
      shaftLadder = { x0: shaftX - SW, x1: shaftX + SW, y0: Y + 1, y1: link ? link.floor : shaftBottom - Li(2), landings };
    }
    if (!link) {
      carveBox(world, shaftX - Li(16), shaftBottom + Li(2), shaftX + Li(16), shaftBottom + Li(24), id, Li(4));
      tunnelLamps(world, shaftX - Li(16), shaftX + Li(16), shaftBottom + Li(4), Li(64));
      PW.setFlag(world, shaftX, shaftBottom + Li(12), FLAG.TUNNEL);
    }
    // The portal on the home flank: cut from the command gallery out to daylight, then the cast
    // concrete frame round the mouth (the Cheyenne portal of your refs).
    const px = facing > 0 ? g1.x0 : g1.x1;
    const portal = PW.bunkers.cutOpening(world, px - facing, g1.y1 - Li(16), -facing, 0, Li(15), Li(140), id);
    if (portal) {
      const mouth = facing > 0 ? portal.x0 : portal.x1;
      for (let d = 0; d < Li(4); d += 1) {
        const x = mouth - facing * d;
        for (let k = -Li(20); k <= Li(20); k += 1) {
          const y = g1.y1 - Li(16) + k;
          const rim = Math.abs(k) > Li(15);
          if (!rim && d > 0) continue;
          if (rock(x, y) || rim) armour(x, y, d === Li(4) - 1 || Math.abs(k) === Li(20), ((k * SCALE_K) & 7) === 0);
        }
      }
      footprints.push([Math.min(mouth, px) - Li(4), Math.max(mouth, px) + Li(4)]);
      // (the portal opens UP through a notch where the cover thins, its floor still under the slope: a LADDER up
      // its last columns from the floor to the open face, so a man walks out of it - and in. Without one the
      // portal was a dead end 16 rows under the flank: s7's right outer base at 15174,636, PS's down-exits
      // planned men over the summit, down the shaft and out by it, and they stood at its end - pw-passes s7)
      // (its last columns opened to the sky as a slot - the notch through the lining was plugged with the slope's
      // soil over it, s7 at 15169-15174 row 618 - the cut's own lining and the rock over them taken out up to the
      // face, then laddered floor to face; the portal's end is the slot, the cut runs the other way: inward is
      // the way the portal came, +facing)
      const floor = g1.y1 - Li(16) + Li(15);
      for (let d = 0; d <= Li(3); d += 1) {
        const x = mouth + facing * d;
        const top = Math.min(world.groundTop[x], world.groundTop[x - facing] ?? world.groundTop[x]) - 1;
        let high = -1;
        for (let y = floor; y > Math.max(top, floor - Li(60)); y -= 1) {
          const m = PW.get(world, x, y) & 63;
          if (m && !(PW.mat.terrain[m] || ((m === M.REINFORCED || m === M.CONCRETE) && PW.getOwner(world, x, y) === id))) break;
          if (m) PW.set(world, x, y, M.AIR, { quiet: true });
          PW.setOwner(world, x, y, 0);
          PW.setFlag(world, x, y, FLAG.LADDER, true);
          high = y;
        }
        // (decked at the face - a landing, the shaft mouth's way: the slope's walk goes on over it, a man climbs
        // down through it; open, the slot was a drop in the flank's walk - pw-traverse s3 at 4006 and 14510)
        if (high > 0 && high < floor) { PW.set(world, x, high, M.PLATFORM, { quiet: true }); PW.setOwner(world, x, high, 0); PW.setFlag(world, x, high, FLAG.LADDER, true); }
        PW.refreshGroundTop(world, x);
      }
    }
    // (N32 REMOVED by the user: the embrasure slits that climbed from the command
    // gallery to the face are gone - no shoot-out openings on mountain bases. The
    // resupply PORTAL above stays: it is an entrance, and entrances stay.)
    // The crown armoured along the mountain's own shape: the rock face round the works, from
    // shoulder to shoulder, lined five deep wherever it is not already the base's own work. At
    // either end the lining tapers out and breaks up into the bare rock (no hard seam).
    const a0 = summit - half - Li(24), a1 = summit + half + Li(24);
    for (let x = a0; x <= a1; x += 1) {
      const s = world.groundTop[x];
      if (s >= g1.y0 - Li(2)) continue;
      if (PW.getOwner(world, x, s + 1)) continue;
      const end = Math.min(x - a0, a1 - x);
      const depth = end >= Li(16) ? Li(5) : 1 + ((end * (Li(5) - 1) / Li(16)) | 0);
      for (let d = 1; d <= depth; d += 1) {
        const y = s + d;
        if (!rock(x, y) || PW.getOwner(world, x, y)) continue;
        if (end < Li(16) && (PW.hash2((x * SCALE_K) >> 2, d) & 7) < 3) continue;   // ragged where it runs out (in clumps, no speckle)
        armour(x, y, d === depth, ((x * SCALE_K) & 7) === 0 && ((y * SCALE_K) & 7) === 0);
      }
    }
    // N79: the blockhouse BEARS. The gallery carve runs under the fort, and its ceiling
    // lining sat a few rows below the plinth - the whole keep hung on static building
    // cells over an air seam (the user's floating-spawn bug class). Underpin every short
    // gap between the fort's lowest cell and the first solid below with its own masonry:
    // the piers between galleries carry it, the gallery spans themselves stay open rooms.
    const fort = world.buildings[id - 1];
    if (fort && fort.body) {
      for (let x = fort.body.left - Li(2); x <= fort.body.right + Li(2); x += 1) {
        let base = -1;
        for (let y = fort.ground + Li(40); y >= fort.body.top; y -= 1) {
          if (PW.getOwner(world, x, y) === id && (PW.get(world, x, y) & 63) !== 0) { base = y; break; }
        }
        if (base < 0) continue;
        let gap = 0, bore = false;
        while (gap < Li(9) && (PW.get(world, x, base + 1 + gap) & 63) === 0) {
          // N83: an open cell flagged HOLLOW is the supply bundle's carved lane, not a
          // seam to pack - the fort spans the bundle like any other room.
          if (PW.getFlags(world, x, base + 1 + gap) & PW.FLAG.HOLLOW) { bore = true; break; }
          gap += 1;
        }
        if (bore || gap === 0 || gap >= Li(9)) continue;   // seated, bore below, or spanning a room by design
        for (let g = 1; g <= gap; g += 1) {
          PW.set(world, x, base + g, M.MASONRY, { quiet: true });
          PW.setOwner(world, x, base + g, id);
          PW.setLayer(world, 'paint', x, base + g, rgb([74 - g * 3, 76 - g * 3, 80 - g * 3]));
        }
      }
    }
    return { footprints, galleries: [g1, g2], shaft: { x: shaftX, top: Y, bottom: shaftBottom }, ladder: shaftLadder, maze: link ? { x: shaftX, top: link.top, floor: link.floor } : null };
  }
  // A HESCO gabion on a terrace tread: a wire basket of ballast, drawn as a sand-coloured block
  // with the mesh as a dark grid over its face and a folded steel lip along the top. (Solid as a
  // foundation: the mesh is what keeps a basket of sand standing.)
  const HESCO_W = Li(12), HESCO_H = Li(12);
  function hesco(world, tread, style, random) {
    const x0 = tread.side > 0 ? tread.x - HESCO_W + 1 : tread.x;
    const sandy = [172 - random.int(0, 14), 152 - random.int(0, 12), 110 - random.int(0, 10)];
    for (let x = x0; x < x0 + HESCO_W; x += 1) {
      for (let y = tread.y - HESCO_H; y < tread.y; y += 1) {
        const mesh = ((x - x0) * SCALE_K) % 4 === 0 || ((tread.y - y) * SCALE_K) % 4 === 1;
        const lip = y === tread.y - HESCO_H;
        const c = lip ? [88, 92, 96] : mesh ? [96, 86, 62] : sandy;
        PW.set(world, x, y, M.FOUNDATION, { quiet: true });
        PW.setLayer(world, 'paint', x, y, rgb(c));
      }
    }
  }

  // A mountain base's SHAFT is kept a way up and down whatever the war does to it: every open cell of it flagged a
  // LADDER again, each landing laid again where it is open. A blast's set clears a cell's flags and takes the landing's
  // deck - s7's right outer base at minute 20, its shaft bare and its mouth's deck gone, and 56 of the right's men
  // stood in a blasted pocket beside it, their way through the shaft the plan still read (b620375, WGM's probe 12-19).
  // Rubble in it is left to the men's own dig; nothing is laid over a cell that is not open.
  function keepShafts(world) {
    for (const o of world.outposts || []) {
      const L = o.ladder;
      if (!L) continue;
      for (let y = L.y0; y <= L.y1; y += 1) for (let x = L.x0; x <= L.x1; x += 1) {
        if (PW.get(world, x, y) & 63) continue;
        if (L.landings.includes(y)) { PW.set(world, x, y, M.PLATFORM, { quiet: true }); PW.setOwner(world, x, y, 0); PW.setFlag(world, x, y, FLAG.LADDER, true); continue; }
        if (!(PW.getFlags(world, x, y) & FLAG.LADDER)) PW.setFlag(world, x, y, FLAG.LADDER, true);
        if (PW.getOwner(world, x, y)) PW.setOwner(world, x, y, 0);
      }
    }
  }
  PW.keepShafts = keepShafts;
  PW.generateSettlements = generateSettlements;
  PW.capturePumpPrints = capturePumpPrints;
  PW.settlementTools = { terracePad, paveStreet, urbanSkin, paveRunway, carveBox, ladder, tunnelLamps, sowField, drawCrop, recountField, fieldY, underpin, TUNNEL, PAVING, PAD_DEPTH };
})();
