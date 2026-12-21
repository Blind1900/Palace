'use strict';
// Farms (the farmhouse-store, one building - the user's, 2026-12-10) and mine headframes.
(function () {
  const PW = window.PW;
  const { M } = PW;
  const K = PW.buildingKit;
  const { S, STYLES, ROLE, tone, mix } = K;
  const FARM_VARIANTS = ['farmhouse'];   // (item 10, the user's: one farm building)
  const GRAIN = [214, 176, 92];
  const CORE_DROP = 14;   // N95: how much lower the silo bank's core sits, for the manifold over it

  function siding(style, x, y, d, P) {
    // Farm walls: Asian red timber, Gothic stone base with timber, Modern ribbed metal.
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

  // ---- The farm (the user's answer, 2026-12-10, item 10): ONE building - the farmhouse-store - holding
  // the farm's SM, its fields round it; no barn, silo bank, greenhouse, windmill, tractor or yard. A
  // ground-floor store with a cart door onto the field (the SM goes down through the core under it),
  // the house over it - two storeys at the first levels, three from level 3, and from level 5 a
  // one-storey loading wing on the field side. Drawn in the kit's storeys, reduced as every building.
  function farm(options) {
    const style = options.style, level = options.level || 2;
    const facing = options.facing || 1, seed = options.seed || 1;
    const P = STYLES[style];
    const storeys = K.SIZE_STEPS() ? K.STEP.at(K.STEP.farmStoreys, level) : level >= 3 ? 3 : 2, wing = level >= 5;   // (12-21 ladder: 2 -> 5 storeys)
    // (options.widen: the share of the loading wing's width drawn - see populationTower's)
    const w = 150 + (K.SIZE_STEPS() ? 16 * (level - 1) : 0), wingW = wing ? Math.round(72 * (K.SIZE_STEPS() && level >= 7 ? 1.5 : 1) * (options.widen ?? 1)) : 0, roofH = 40, margin = 20;   // (a wider loading wing at the top level)
    const ground = storeys * S.FLOOR + roofH + 30;
    const width = margin * 2 + w + wingW;
    const c = K.createCanvas(width, ground + K.VAULT_DEPTH + 5, ground);
    c.meta = { type: 'farm', style, level, variant: 'farmhouse', facing, seed, storeys };
    c.storage = [];
    const X = (lx) => (facing > 0 ? margin + lx : width - 1 - margin - lx);
    const xs = (a, b) => [Math.min(X(a), X(b)), Math.max(X(a), X(b))];
    const floorRow = (k) => ground - k * S.FLOOR;
    const [h0, h1] = xs(0, w - 1);
    // the house: walls, a slab at every storey, the store on the ground floor
    wallBox(c, style, P, h0, h1, floorRow(storeys), ground - 1, S.WALL);
    for (let k = 1; k <= storeys; k += 1) for (let x = h0; x <= h1; x += 1) for (let r = 0; r < S.SLAB; r += 1) {
      K.solid(c, x, floorRow(k) + r, k === storeys ? P.wallMat : M.WOOD, K.slabColor(style, r, x, floorRow(k) + r), ROLE.SLAB);
    }
    // the gable roof
    for (let dx = -8; dx < w + 8; dx += 1) {
      const rise = Math.round((1 - Math.abs(dx - w / 2) / (w / 2 + 8)) * roofH);
      const [x] = xs(dx, dx);
      for (let k = 0; k < 5; k += 1) K.solid(c, x, floorRow(storeys) - rise + k, M.TILE, tone(P.roof, k === 0 ? 1.3 : dx % 7 === 0 ? 0.85 : 1), ROLE.ROOF);
      if (dx >= 0 && dx < w) for (let y = floorRow(storeys) - rise + 5; y < floorRow(storeys); y += 1) K.back(c, x, y, tone(P.frame, 0.3));
    }
    // windows on the upper storeys, in the wall: sill 9 over the floor, head 24 (at the build scale
    // 3 and 8 rows - a man standing fires out, PS's ask: sill <= 4, head >= 7)
    const win = (k) => {
      for (const side of [0, 1]) for (let d = 0; d < S.WALL; d += 1) for (let v = 9; v <= 24; v += 1) {
        const [x] = xs(side ? w - 1 - d : d, side ? w - 1 - d : d), y = floorRow(k) - 1 - v;
        K.solid(c, x, y, M.GLASS, tone(mix(K.GLASS_DARK, P.lamp, 0.3), 1 - d * 0.04), ROLE.GLASS);
      }
      K.backWindow(c, style, X(Math.round(w / 2) - 30), floorRow(k), true);
    };
    for (let k = 1; k < storeys; k += 1) win(k);
    // the store: sacks, barrels and shelves; the cart door onto the field; the SM's slot
    const [s0] = xs(S.WALL + 6, S.WALL + 6);
    K.FURNITURE.sacks(c, Math.min(s0, X(w - 60)), ground); K.FURNITURE.barrel(c, X(Math.round(w / 2)), ground); K.FURNITURE.shelf(c, X(30), ground);
    const cart = Math.round(S.DOOR_H * 1.3);
    for (let y = ground - cart; y < ground; y += 1) for (let d = 0; d < S.WALL; d += 1) { const [x] = xs(w - 1 - d, w - 1 - d); K.clear(c, x, y); K.back(c, x, y, tone(P.frame, 0.3)); }
    c.doors.push({ x: X(w - 1), side: facing, top: ground - cart, bottom: ground - 1 });
    // and a man's door at the back
    for (let y = ground - S.DOOR_H; y < ground; y += 1) for (let d = 0; d < S.WALL; d += 1) { const [x] = xs(d, d); K.clear(c, x, y); K.back(c, x, y, tone(P.frame, 0.3)); }
    c.doors.push({ x: X(0), side: -facing, top: ground - S.DOOR_H, bottom: ground - 1 });
    // the way up: a ladder through a hatch in every slab, at the back wall
    const lx = S.WALL + 14;
    if (!PW.BACK_GRID) for (let k = 0; k < storeys - 1; k += 1) {   // (no ladders under the flag: the lift only)
      const fRow = floorRow(k), upper = floorRow(k + 1);
      const [x] = xs(lx, lx);
      for (let y = upper; y < fRow; y += 1) { K.back(c, x - 2, y, tone(P.ornament, 0.62)); K.back(c, x + 2, y, tone(P.ornament, 0.62)); if ((fRow - y) % 4 === 0) for (let xx = x - 1; xx <= x + 1; xx += 1) K.back(c, xx, y, tone(P.ornament, 0.82)); }
      for (let xx = x - K.Vr(3); xx <= x + K.Vr(3); xx += 1) for (let r = 0; r < S.SLAB; r += 1) {
        const i = (upper + r) * c.width + xx;
        if (c.role[i] === ROLE.SLAB) { c.mat[i] = M.PLATFORM; c.paint[i] = K.pack(tone(K.slabColor(style, r, xx, upper + r), 0.86)); }
      }
      (c.ladders = c.ladders || []).push({ x0: x - 1, x1: x + 1, y0: upper - 2, y1: fRow - 1 });
      c.stairs.push({ storey: k, dir: facing, from: x, to: x, floorRow: fRow, upperRow: upper, ladder: true });
    }
    for (let k = 1; k < storeys; k += 1) { K.FURNITURE[k === 1 ? 'table' : 'bed'](c, X(Math.round(w / 2)), floorRow(k), P); K.ceilingLamp(c, style, X(Math.round(w / 2)), floorRow(k) - S.CLEAR); }
    K.ceilingLamp(c, style, X(Math.round(w / 2)), ground - S.CLEAR);
    // the loading wing (level 5): one storey, its own cart door onto the field
    let bodyRight = w - 1;
    if (wing) {
      const [w0, w1] = xs(w, w + wingW - 1);
      wallBox(c, style, P, w0, w1, floorRow(1), ground - 1, S.WALL);
      for (let x = w0; x <= w1; x += 1) for (let r = 0; r < 4; r += 1) K.solid(c, x, floorRow(1) - r, M.TILE, tone(P.roof, r === 3 ? 1.25 : 1), ROLE.ROOF);
      // (the house's field wall is the wing's back: a door through it at the ground)
      for (let y = ground - cart; y < ground; y += 1) for (let d = 0; d < S.WALL; d += 1) { const [x] = xs(w + wingW - 1 - d, w + wingW - 1 - d); K.clear(c, x, y); K.back(c, x, y, tone(P.frame, 0.3)); }
      c.doors.push({ x: X(w + wingW - 1), side: facing, top: ground - cart, bottom: ground - 1 });
      bodyRight = w + wingW - 1;
    }
    c.floors = Array.from({ length: storeys }, (_, k) => ({ storey: k, y: floorRow(k), left: h0 + S.WALL, right: h1 - S.WALL }));
    c.storage.push({ x: X(Math.round(w / 2)), y: ground - 20, capacity: 80 + 20 * Math.min(4, level - 1) });
    K.core(c, X(Math.round(w / 2) - 20), ground);
    K.corePillars(c, style);
    // (three layers: the farmhouse's SPINE too - short, two or three storeys, over the house centre)
    if (PW.BACK_GRID) K.spine(c, style, X(Math.round(w / 2)), floorRow(storeys), ground);
    K.bakeLights(c, style);
    const [l, r] = xs(0, bodyRight);
    c.body = { left: l, right: r, top: 0, bottom: ground - 1 };
    if (PW.BACK_GRID) K.facade(c, style);   // (three layers, stage 5)
    c.fieldSide = facing;   // crops grow on the front side
    return c;
  }

  // Mine headframe: steel A-frame with sheave wheels over the shaft, hoist house and ore bin.
  function mine(options) {
    const style = options.style, facing = options.facing || 1, seed = options.seed || 1, level = options.level || 1;
    const P = STYLES[style];
    // Headframe at the front, hoist house behind it (the whole frame fits the canvas either way).
    // (12-21 ladder: the frame grows a tier - 16 rows - and wider legs every level)
    const towerH = 160 + (K.SIZE_STEPS() ? 16 * (level - 1) : 0), legGrow = K.SIZE_STEPS() ? 3 * (level - 1) : 0;
    const width = 220 + 2 * legGrow, ground = Math.max(230, towerH + 70), height = ground + K.VAULT_DEPTH + 5;
    const c = K.createCanvas(width, height, ground);
    c.meta = { type: 'mine', style, facing, seed };
    const shaftX = facing > 0 ? width - 70 : 69;
    const frameColor = style === 'asian' ? [176, 58, 46] : style === 'gothic' ? [74, 70, 80] : [96, 140, 170];
    const halfAt = (y) => Math.round(26 + legGrow - y / towerH * 18);   // (a wider-legged frame each level)
    for (let y = 0; y < towerH; y += 1) {
      const half = halfAt(y);
      for (const s of [-1, 1]) for (let k = 0; k < 3; k += 1) K.solid(c, shaftX + s * (half - k), ground - 1 - y, M.STEEL, tone(frameColor, k === 0 ? 1.15 : 0.9), ROLE.WALL);
      if (y % 20 === 0) for (let dx = -half; dx <= half; dx += 1) K.solid(c, shaftX + dx, ground - 1 - y, M.STEEL, tone(frameColor, 0.85), ROLE.WALL);
    }
    // X-bracing across each 20-row panel, drawn as unbroken lines between the legs.
    for (let y0 = 0; y0 < towerH - 1; y0 += 20) {
      const y1 = Math.min(y0 + 20, towerH - 1), h0 = halfAt(y0) - 2, h1 = halfAt(y1) - 2;
      for (const s of [-1, 1]) {
        const steps = Math.max(h0 + h1, y1 - y0);
        for (let i = 0; i <= steps; i += 1) {
          // (rounded before the side is applied, so the mirrored frame is exact)
          const x = shaftX + s * Math.round(-h0 + (h0 + h1) * i / steps), y = ground - 1 - Math.round(y0 + (y1 - y0) * i / steps);
          if (!c.mat[y * width + x]) K.solid(c, x, y, M.STEEL, tone(frameColor, 0.75), ROLE.WALL);
        }
      }
    }
    // Back leg towards the hoist house.
    for (let k = 0; k < 120; k += 1) for (let t = 0; t < 3; t += 1) K.solid(c, shaftX - facing * (26 + Math.round(k * 0.55)), ground - towerH + 12 + k + t, M.STEEL, tone(frameColor, 0.95), ROLE.WALL);
    // Sheave wheels.
    for (const dx of [-8, 8]) for (let a = 0; a < 64; a += 1) {
      const angle = a / 64 * Math.PI * 2;
      for (const r of [9, 10]) K.solid(c, shaftX + dx + Math.round(Math.cos(angle) * r), ground - towerH - 6 + Math.round(Math.sin(angle) * r), M.STEEL, P.ornament, ROLE.ORNAMENT);
      if (a % 8 === 0) for (let r = 0; r < 9; r += 1) K.solid(c, shaftX + dx + Math.round(Math.cos(angle) * r), ground - towerH - 6 + Math.round(Math.sin(angle) * r), M.STEEL, [90, 96, 104], ROLE.ORNAMENT);
    }
    // Cables and the cage hanging over the shaft mouth.
    for (let y = ground - towerH; y < ground - 40; y += 1) { K.deco(c, shaftX - 2, y, [170, 170, 170]); K.deco(c, shaftX + 2, y, [170, 170, 170]); }
    K.rect(c, shaftX - 8, ground - 40, shaftX + 8, ground - 16, (x, y) => K.deco(c, x, y, (x + y) % 4 === 0 ? [80, 84, 90] : (x === shaftX - 8 || x === shaftX + 8 || y === ground - 40) ? [150, 154, 160] : 0));
    // Hoist house.
    const hx = shaftX - facing * 110;
    const [h0, h1] = [Math.min(hx, hx + facing * 70), Math.max(hx, hx + facing * 70)];
    wallBox(c, style, P, h0, h1, ground - 46, ground - 1, 5);
    for (let x = h0 - 4; x <= h1 + 4; x += 1) for (let r = 0; r < 5; r += 1) K.solid(c, x, ground - 46 - r, M.TILE, tone(P.roof, r === 4 ? 1.3 : 1), ROLE.ROOF);
    for (let a = 0; a < 48; a += 1) { const angle = a / 48 * Math.PI * 2; K.back(c, Math.round((h0 + h1) / 2 + Math.cos(angle) * 12), ground - 22 + Math.round(Math.sin(angle) * 12), [120, 124, 130]); }
    // Shaft mouth (open to be dug down by the tunnel crews).
    c.shaft = { x: shaftX, top: ground };
    K.core(c, Math.round((h0 + h1) / 2), ground);
    K.corePillars(c, style);
    c.body = { left: Math.min(h0, shaftX - 30), right: Math.max(h1, shaftX + 30), top: ground - towerH - 20, bottom: ground - 1 };
    K.bakeLights(c, style);
    return c;
  }

  PW.buildingTypes = PW.buildingTypes || {};
  PW.buildingTypes.farm = farm;
  PW.buildingTypes.mine = mine;
  PW.FARM_VARIANTS = FARM_VARIANTS;
})();
