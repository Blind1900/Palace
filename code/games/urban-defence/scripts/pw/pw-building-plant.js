'use strict';
// THE PROCESSING PLANT (the user's 12-19 economy order, stage 1; board/ECONOMY-CIVILIAN-PLAN-wgm-ps.md §2.1, §3b): the
// building that turns HM into ENERGY. Drawn to the user's refinery pictures: a wide low lot - a two-storey process hall
// with the core at its foundation centre, three to five upright steel CYLINDERS beside it under a lattice PIPE RACK
// with lamps, one tall STACK at the far end - the water tap at the end away from the stack. HM and water come in at
// the core (PS's taps); the ENERGY leaves along the rack to the core's connector (the 'energy-out' slot) - PS's quanta.
// The three aesthetics change the rack and the hall's dress (gothic: dark iron, pointed arches; asian: red-lacquer
// frames, tiled canopies; modern: the photos' blue steel). The palette, lamp glow and grime wait for the visual rework.
(function () {
  const PW = window.PW;
  const { M } = PW;
  const K = PW.buildingKit;
  const { S, STYLES, ROLE, tone, mix } = K;
  const PLANT_VARIANTS = ['works'];
  const STEEL = [168, 174, 180], STEEL_DARK = [112, 118, 126], STEEL_LIT = [214, 220, 226];
  const RACK = { modern: [58, 120, 170], gothic: [62, 58, 56], asian: [168, 44, 36] };

  function siding(style, x, y, d, P) {
    if (style === 'asian') return tone(P.frame, (x % 6 === 0 ? 0.72 : 1) * (d === 0 ? 0.85 : 1));
    if (style === 'gothic') return tone(P.frame, (y % 6 === 0 || (x + Math.floor(y / 6) % 2 * 6) % 12 === 0) ? 0.78 : 1);
    return tone([150, 160, 170], x % 4 === 0 ? 0.8 : x % 4 === 1 ? 1.12 : 1);
  }
  function wallBox(c, style, P, x0, x1, y0, y1, thickness = 5) {
    for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) {
      const d = Math.min(x - x0, x1 - x);
      if (d < thickness) K.solid(c, x, y, P.wallMat, siding(style, x, y, d, P), ROLE.WALL);
      else K.back(c, x, y, tone(siding(style, x, y, 2, P), 0.42));
    }
  }
  // an upright cylinder: a steel shell standing on the ground, domed, shaded round - ornament (never a wall a man
  // walks into: the three layers' rule keeps the walkers to the hall's doors)
  function cylinder(c, x0, w, top, ground) {
    const r = w / 2;
    for (let x = x0; x < x0 + w; x += 1) {
      const u = (x - x0 + 0.5) / w - 0.5, shade = 1.18 - Math.abs(u) * 0.7;
      const cap = Math.round((1 - Math.sqrt(Math.max(0, 1 - (u * 2) ** 2))) * r * 0.6);
      for (let y = top + cap; y < ground; y += 1) {
        const band = (y - top) % 22 === 0;
        K.solid(c, x, y, M.STEEL, tone(band ? STEEL_DARK : STEEL, shade), ROLE.ORNAMENT);
      }
    }
    // a hatch and a ladder line up its side
    for (let y = top + 6; y < ground; y += 3) K.solid(c, x0 + 2, y, M.STEEL, STEEL_LIT, ROLE.ORNAMENT);
  }
  // the lattice rack: two chords and diagonals, lamps hung under it
  function rack(c, style, x0, x1, y, h) {
    const col = RACK[style] || RACK.modern;
    for (let x = x0; x <= x1; x += 1) {
      K.solid(c, x, y, M.STEEL, tone(col, 1.1), ROLE.ORNAMENT);
      K.solid(c, x, y + h, M.STEEL, tone(col, 0.9), ROLE.ORNAMENT);
      const k = (x - x0) % 16;
      if (k === 0) for (let yy = y; yy <= y + h; yy += 1) K.solid(c, x, yy, M.STEEL, col, ROLE.ORNAMENT);
      else if (k < h) K.solid(c, x, y + k, M.STEEL, tone(col, 0.95), ROLE.ORNAMENT);
      if ((x - x0) % 32 === 16) K.ceilingLamp(c, style, x, y + h + 1);
    }
  }
  // the stack: a tall tube with a collar and a red light
  function stack(c, x, w, top, ground) {
    for (let xx = x; xx < x + w; xx += 1) for (let y = top; y < ground; y += 1) {
      const u = (xx - x + 0.5) / w - 0.5;
      K.solid(c, xx, y, M.STEEL, tone(y % 40 < 3 ? STEEL_DARK : STEEL, 1.15 - Math.abs(u) * 0.6), ROLE.ORNAMENT);
    }
    for (let xx = x - 1; xx <= x + w; xx += 1) K.solid(c, xx, top + 8, M.STEEL, STEEL_DARK, ROLE.ORNAMENT);
    c.lamps.push({ x: x + Math.floor(w / 2), y: top - 1, radius: 14, strength: 0.4 });
  }

  function plant(options) {
    const style = options.style, level = options.level || 1;
    const facing = options.facing || 1, seed = options.seed || 1;
    const P = STYLES[style];
    const storeys = K.SIZE_STEPS() ? K.STEP.at(K.STEP.plantStoreys, level) : level >= 4 ? 3 : 2;   // (12-21 ladder: 2 -> 4 storeys)
    const tanks = Math.min(5, 3 + Math.floor((level - 1) / 2));
    const hallW = 150 + (K.SIZE_STEPS() ? 14 * (level - 1) : 0), tankW = 34, gap = 10, margin = 20, stackW = 14;   // (a longer hall each level)
    const yardW = Math.round((tanks * (tankW + gap) + gap) * (options.widen ?? 1));
    const roofH = 12;
    const rackH = 10;
    const tankTop = S.FLOOR * 2 + 40;                       // the cylinders' height over the ground
    const stackH = tankTop + 90 + (K.SIZE_STEPS() ? 20 * Math.max(0, level - 3) : 0);   // (a taller stack from level 4)
    const ground = Math.max(storeys * S.FLOOR + roofH + rackH + 24, stackH + 12);
    const width = margin * 2 + hallW + yardW + gap + stackW + gap;
    const c = K.createCanvas(width, ground + K.VAULT_DEPTH + 5, ground);
    c.meta = { type: 'plant', style, level, variant: 'works', facing, seed, storeys, tanks };
    c.storage = [];
    // (the hall on the TAP side - the water comes in behind it - the yard and the stack toward the front)
    const X = (lx) => (facing > 0 ? margin + lx : width - 1 - margin - lx);
    const xs = (a, b) => [Math.min(X(a), X(b)), Math.max(X(a), X(b))];
    const floorRow = (k) => ground - k * S.FLOOR;
    const [h0, h1] = xs(0, hallW - 1);
    wallBox(c, style, P, h0, h1, floorRow(storeys), ground - 1, S.WALL);
    for (let k = 1; k <= storeys; k += 1) for (let x = h0; x <= h1; x += 1) for (let r = 0; r < S.SLAB; r += 1) {
      K.solid(c, x, floorRow(k) + r, k === storeys ? P.wallMat : M.STEEL, K.slabColor(style, r, x, floorRow(k) + r), ROLE.SLAB);
    }
    // a flat industrial roof with a parapet (gothic: a stepped parapet; asian: a tiled canopy line)
    for (let x = h0; x <= h1; x += 1) for (let k = 0; k < roofH; k += 1) {
      const edge = x - h0 < 6 || h1 - x < 6, para = k < 4 && (edge || style === 'gothic' ? (x % 10 < 5) : true);
      if (k >= 4 || para) K.solid(c, x, floorRow(storeys) - 1 - k, style === 'asian' && k < 4 ? M.TILE : P.wallMat, tone(style === 'asian' && k < 4 ? P.roof : P.frame, k === roofH - 1 ? 1.2 : 0.95), ROLE.ROOF);
    }
    // windows in the hall's walls, each storey (sill 9, head 24 as the farm's: a man fires out)
    for (let k = 1; k <= storeys; k += 1) {
      for (const side of [0, 1]) for (let d = 0; d < S.WALL; d += 1) for (let v = 9; v <= 24; v += 1) {
        const [x] = xs(side ? hallW - 1 - d : d, side ? hallW - 1 - d : d), y = floorRow(k) - 1 - v;
        K.solid(c, x, y, M.GLASS, tone(mix(K.GLASS_DARK, P.lamp, 0.3), 1 - d * 0.04), ROLE.GLASS);
      }
      K.backWindow(c, style, X(Math.round(hallW / 2) - 30), floorRow(k), true);
    }
    // the process floor: consoles and racks; a crate; lamps
    K.FURNITURE.console(c, X(S.WALL + 10), ground); K.FURNITURE.rack(c, X(hallW - 50), ground); K.FURNITURE.crate(c, X(Math.round(hallW / 2) + 20), ground);
    for (let k = 1; k < storeys; k += 1) { K.FURNITURE.console(c, X(Math.round(hallW / 2)), floorRow(k)); K.ceilingLamp(c, style, X(Math.round(hallW / 2)), floorRow(k) - S.CLEAR); }
    K.ceilingLamp(c, style, X(Math.round(hallW / 2)), ground - S.CLEAR);
    // doors: a works door to the yard (front) and a man's door at the back
    const cart = Math.round(S.DOOR_H * 1.3);
    for (let y = ground - cart; y < ground; y += 1) for (let d = 0; d < S.WALL; d += 1) { const [x] = xs(hallW - 1 - d, hallW - 1 - d); K.clear(c, x, y); K.back(c, x, y, tone(P.frame, 0.3)); }
    c.doors.push({ x: X(hallW - 1), side: facing, top: ground - cart, bottom: ground - 1 });
    for (let y = ground - S.DOOR_H; y < ground; y += 1) for (let d = 0; d < S.WALL; d += 1) { const [x] = xs(d, d); K.clear(c, x, y); K.back(c, x, y, tone(P.frame, 0.3)); }
    c.doors.push({ x: X(0), side: -facing, top: ground - S.DOOR_H, bottom: ground - 1 });
    // the yard: the cylinders in a row, the rack over them, the stack at the far end
    let lx = hallW + gap;
    for (let t = 0; t < tanks; t += 1) {
      const [a] = xs(lx, lx);
      cylinder(c, Math.min(a, X(lx + tankW - 1)), tankW, ground - tankTop, ground);
      lx += tankW + gap;
    }
    const [r0, r1] = xs(hallW - 20, hallW + yardW);
    rack(c, style, r0, r1, ground - tankTop - rackH - 6, rackH);
    const sx = Math.min(X(hallW + yardW + gap), X(hallW + yardW + gap + stackW - 1));
    stack(c, sx, stackW, ground - stackH, ground);
    // pipes from the hall to the cylinders along the ground (ornament; the real line is PS's under the core)
    for (let x = r0; x <= r1; x += 1) K.solid(c, x, ground - 3, M.STEEL, tone(STEEL_DARK, x % 9 === 0 ? 1.3 : 1), ROLE.ORNAMENT);
    c.floors = Array.from({ length: storeys }, (_, k) => ({ storey: k, y: floorRow(k), left: h0 + S.WALL, right: h1 - S.WALL }));
    // the connector the ENERGY leaves by (PS's quanta read it): the hall's yard-side wall foot; the water comes in at the back
    c.slots.push({ x: X(hallW - S.WALL - 4), y: ground, storey: 0, facing, kind: 'energy-out' });
    c.slots.push({ x: X(S.WALL + 4), y: ground, storey: 0, facing: -facing, kind: 'water-in' });
    c.storage.push({ x: X(Math.round(hallW / 2)), y: ground - 20, capacity: 0 });
    K.core(c, X(Math.round(hallW / 2)), ground);
    K.corePillars(c, style);
    if (PW.BACK_GRID) K.spine(c, style, X(Math.round(hallW / 2)), floorRow(storeys), ground);
    K.bakeLights(c, style);
    const [l, r] = xs(0, hallW + yardW + gap + stackW - 1);
    c.body = { left: l, right: r, top: 0, bottom: ground - 1 };
    if (PW.BACK_GRID) K.facade(c, style);
    c.tapSide = -facing;   // (the water tap behind the hall)
    return c;
  }

  PW.buildingTypes = PW.buildingTypes || {};
  PW.buildingTypes.plant = plant;
  PW.PLANT_VARIANTS = PLANT_VARIANTS;
})();
