'use strict';
// Building kit: scale constants, faction style palettes and the cell canvas that building
// generators draw into. Everything is sized for a 25-cell trooper (one cell is about 7 cm).
(function () {
  const PW = window.PW;
  const { M } = PW;

  // (item 10, the user's 2026-12-10: a drawing is reduced PW.SCALE.build times - k x unit, 3 at the
  // game's scale - so a building stands at the men's size; what a VEHICLE or the game's own rules
  // need at its world size - the gate halls, the hangar, the spawn pad, the cores and their vaults -
  // is drawn V = build / k times larger, and so holds the size it had)
  const V = (PW.SCALE && PW.SCALE.k > 1) ? (PW.SCALE.build || PW.SCALE.k) / PW.SCALE.k : 1;
  const Vr = (n) => Math.round(n * V);
  const HALL = Vr(96);
  const S = Object.freeze({
    TROOPER: 25,      // standing trooper height (GIF art, 1:1 - UNCHANGED by the compact pass)
    // (the compact pass, the user's 2026-12-06: buildings smaller and more compact so the map
    // feels larger - the units themselves unchanged, so every vehicle-sized opening holds)
    FLOOR: 38,        // floor-to-floor pitch (about 2.7 m - was 44; 19 cells at the game's scale 2)
    SLAB: 4,          // floor slab thickness
    CLEAR: 34,        // clear height inside a storey (17 at scale 2; the trooper's 25 passes)
    WALL: 5,          // exterior wall thickness (lower storeys; was 6)
    WALL_UPPER: 4,    // exterior wall thickness (upper half of tall towers; was 5)
    DOOR_H: 28,       // door opening height (trooper 25 + 3 clear; was 30)
    STAIR_RUN: 38,    // a flight rises one storey over 38 columns (45 degrees, the compact pitch)
    STEP: 4,          // step rise and tread
    STAIR_THICK: 4,
    LANDING: 10,
    SLOT: 22,         // spacing between guard positions (was 26 - the compact pass)
    // N121 (the user's: surface doorways as tall as the mountain road tunnels - raised): a ground
    // storey that is a vehicle GATE HALL stands HALL clear (the road tunnels' 96), its floors above
    // raised by HALL_RAISE over the plain pitch (the hall's FLOOR - SLAB + 1 rows, slab absorbed,
    // plus this - 41 + 55: the storey's 44 left the hall as tall as before, the tunnels' 96)
    HALL,             // (x V: a mech's 48 rows at any build scale)
    HALL_RAISE: HALL - (38 - 4 + 1),   // (re-paired with the compact FLOOR 38: hall = FLOOR - SLAB + 1 + raise = 96, the tunnels' height held; was 55 against the old 44)
  });

  // Faction styles from the building style lab (frame colour, ornament colour, lamp light).
  const STYLES = Object.freeze({
    asian: { name: 'asian', frame: [176, 58, 46], ornament: [226, 178, 64], lamp: [255, 214, 120],
      wallMat: M.WOOD, trim: [120, 36, 30], roof: [58, 56, 56], roofLight: [86, 80, 74], glow: [255, 190, 90] },
    gothic: { name: 'gothic', frame: [120, 116, 132], ornament: [176, 150, 210], lamp: [236, 214, 255],
      wallMat: M.MASONRY, trim: [84, 80, 96], roof: [64, 68, 78], roofLight: [96, 100, 112], glow: [255, 214, 120] },
    modern: { name: 'modern', frame: [96, 140, 170], ornament: [196, 224, 236], lamp: [188, 242, 236],
      wallMat: M.CONCRETE, trim: [70, 100, 124], roof: [64, 66, 72], roofLight: [120, 128, 136], glow: [240, 250, 255] },
  });
  const CORE_COLOR = [255, 164, 20], CORE_SHADE = [150, 78, 8], BEACON = [235, 52, 40], SCREEN = [120, 230, 140];
  const GLASS_DARK = [54, 82, 100], GLASS_SIDE = [92, 136, 158], SHINE = [178, 216, 230];

  const clamp255 = (v) => v < 0 ? 0 : v > 255 ? 255 : v | 0;
  const tone = (c, k) => [clamp255(c[0] * k), clamp255(c[1] * k), clamp255(c[2] * k)];
  const mix = (a, b, t) => [clamp255(a[0] + (b[0] - a[0]) * t), clamp255(a[1] + (b[1] - a[1]) * t), clamp255(a[2] + (b[2] - a[2]) * t)];
  const pack = (c) => PW.abgr(c[0], c[1], c[2], c[3] ?? 255);
  const grain = (x, y) => (Math.imul(x * 374761393 + y * 668265263, 1274126177) >>> 13) & 15;

  // Roles let construction, collapse and units tell parts apart.
  // LEVEL-UP SIZE STEPS (the user's 12-21, report 2: the size difference between levels should be dramatic). Each level
  // reads as a clear jump - about a quarter to a third bigger than the last in height and width, a new visible element every
  // second level - instead of today's one storey every two levels. The top is capped by the SKY: a tower of 22 storeys is
  // ~520 rows at k2 and clears a capital's ground with margin; 29 would not. PW.SIZE_STEPS = false: the old sizes.
  if (PW.SIZE_STEPS === undefined) PW.SIZE_STEPS = true;
  const SIZE_STEPS = () => PW.SIZE_STEPS !== false;
  const STEP = Object.freeze({
    towerStoreys: [6, 8, 10, 13, 16, 19, 22],   // by level 1..7
    towerSlots: [2, 3, 4, 5, 7, 9, 11],         // soldier slots across (the body's width)
    farmStoreys: [2, 2, 3, 3, 4, 4, 5],
    plantStoreys: [2, 2, 2, 3, 3, 4, 4],
    at(table, level) { return table[Math.max(0, Math.min(table.length - 1, (level | 0) - 1))]; },
    // (the user's 12-21 answer 3: the price grows LINEARLY with the footprint, no steeper - the ladder's
    // body is about five times the area at level 7 - so the AI still reaches the top levels; PMS checks it)
    cost(level) { return 1 + (2 / 3) * Math.max(0, (level | 0) - 1); },
  });
  const ROLE = Object.freeze({ NONE: 0, WALL: 1, SLAB: 2, STAIR: 3, ROOF: 4, GLASS: 5, ORNAMENT: 6, DEVICE: 7,
    CORE: 8, CRADLE: 9, CROWN: 10, VAULT: 11, FRAME: 12, BRIDGE: 13, PROP: 14, GRATE: 15 });

  // A building canvas: local cells for the physical layer (mat + paint + role), the back wall layer
  // and the front deco layer. `ground` is the local row of the terrain surface under the building.
  function createCanvas(width, height, ground) {
    const n = width * height;
    return {
      width, height, ground,
      mat: new Uint8Array(n), paint: new Uint32Array(n), role: new Uint8Array(n),
      back: new Uint32Array(n), deco: new Uint32Array(n), light: new Float32Array(0),
      floors: [], stairs: [], doors: [], slots: [], cores: [], lamps: [], devices: [], panels: [], windows: [],
      // hatches: grated drain spans (N64) - the cells stay solid; stamping flags them HATCH so
      // the water physics passes through them (the roof over a stairwell drains down the well).
      hatches: [],
      meta: {},
    };
  }
  const inside = (c, x, y) => x >= 0 && y >= 0 && x < c.width && y < c.height;
  function solid(c, x, y, mat, color, role) {
    x |= 0; y |= 0;
    if (!inside(c, x, y)) return;
    const i = y * c.width + x;
    c.mat[i] = mat; c.paint[i] = pack(color); c.role[i] = role;
  }
  function solidIfEmpty(c, x, y, mat, color, role) {
    x |= 0; y |= 0;
    if (!inside(c, x, y) || c.mat[y * c.width + x]) return false;
    solid(c, x, y, mat, color, role);
    return true;
  }
  function clear(c, x, y) {
    x |= 0; y |= 0;
    if (!inside(c, x, y)) return;
    const i = y * c.width + x;
    c.mat[i] = 0; c.paint[i] = 0; c.role[i] = 0;
  }
  function back(c, x, y, color) {
    x |= 0; y |= 0;
    if (inside(c, x, y)) c.back[y * c.width + x] = pack(color);
  }
  function backIfEmpty(c, x, y, color) {
    x |= 0; y |= 0;
    if (inside(c, x, y) && !c.back[y * c.width + x]) c.back[y * c.width + x] = pack(color);
  }
  function deco(c, x, y, color) {
    x |= 0; y |= 0;
    if (inside(c, x, y)) c.deco[y * c.width + x] = pack(color);
  }
  function isSolid(c, x, y) { return inside(c, x | 0, y | 0) && c.mat[(y | 0) * c.width + (x | 0)] !== 0; }
  function rect(c, x0, y0, x1, y1, fn) {
    for (let y = Math.round(y0); y <= y1; y += 1) for (let x = Math.round(x0); x <= x1; x += 1) fn(x, y);
  }
  // Draw from a small ASCII bitmap; `map` turns a character into a callback or null.
  function bitmap(rows, x0, y0, flip, map) {
    const width = Math.max(...rows.map((row) => row.length));
    rows.forEach((row, dy) => {
      for (let dx = 0; dx < row.length; dx += 1) {
        const fn = map[row[dx]];
        if (fn) fn(x0 + (flip ? width - 1 - dx : dx), y0 + dy);
      }
    });
    return width;
  }

  // ---- Wall surfaces ---------------------------------------------------------------------------
  // Side wall cell colour (d = depth into the wall from the outside, rise = rows above the floor).
  function wallColor(style, d, wall, rise, x, y) {
    const P = STYLES[style];
    let color = P.frame;
    const g = grain(x, y);
    if (style === 'gothic') {
      const course = Math.floor(rise / 6), joint = rise % 6 === 0;
      color = tone(color, d === 0 ? 1.12 : d === wall - 1 ? 0.86 : 1);
      if (joint || ((x + (course % 2) * 6) % 12 === 0 && d > 0 && d < wall - 1)) color = tone(color, 0.78);
      if (rise <= 1) color = mix(P.frame, P.ornament, 0.45);
    } else if (style === 'asian') {
      color = tone(color, d === 1 ? 1.16 : d === 0 ? 0.82 : d === wall - 1 ? 0.8 : 0.94);
      if (rise <= 2 || rise >= S.FLOOR - 3) color = P.ornament;
      else if (rise === 3) color = tone(P.ornament, 0.7);
      else if (rise === 20 || rise === 21) color = tone(P.frame, 0.66);
    } else {
      color = tone(color, d === 0 ? 1.3 : d === wall - 1 ? 0.78 : 1);
      if (rise <= 1) color = tone(P.frame, 0.6);
      else if (rise % 8 === 0) color = tone(color, 0.84);
    }
    if (g === 0) color = tone(color, 0.9); else if (g === 15) color = tone(color, 1.08);
    return color;
  }
  // Floor slab colour (row 0 = walking surface).
  function slabColor(style, row, x, y) {
    const P = STYLES[style];
    const g = grain(x, y);
    let color;
    if (style === 'asian') color = row === 0 ? P.ornament : row === S.SLAB - 1 ? tone(P.frame, 0.55) : tone(P.frame, row === 1 ? 0.9 : 0.75);
    else if (style === 'gothic') color = row === 0 ? tone(P.frame, 1.22) : row === S.SLAB - 1 ? tone(P.frame, 0.62) : tone(P.frame, 0.92);
    else color = row === 0 ? [176, 178, 180] : row === S.SLAB - 1 ? tone(P.frame, 0.55) : tone(P.frame, 0.85);
    return g === 0 ? tone(color, 0.92) : color;
  }
  // Back (interior) wall colour behind units.
  function backWallColor(style, x, y, rise, left, right) {
    const P = STYLES[style];
    const base = tone(P.frame, 0.4);
    const g = grain(x, y);
    let color = base;
    if (style === 'asian') {
      // Dark lacquered panels between timber posts and rails.
      if ((x - left) % 28 < 3) color = tone(P.frame, 0.56);
      else if (rise === 12 || rise === 13 || rise === 30) color = tone(P.frame, 0.5);
    } else if (style === 'gothic') {
      const course = Math.floor(rise / 6);
      if (rise % 6 === 0 || (x + (course % 2) * 7) % 14 === 0) color = tone(P.frame, 0.32);
    } else {
      if ((x - left) % 16 === 0) color = tone(P.frame, 0.32);
      else if (rise === 4 || rise === 32) color = tone(P.frame, 0.34);
    }
    if (g < 2) color = tone(color, 0.92);
    return color;
  }

  // ---- Windows ---------------------------------------------------------------------------------
  // Back-wall window (decorative glass in the interior wall). Returns its width.
  function backWindow(c, style, x0, floorRow, lit) {
    const P = STYLES[style];
    const glass = (gx, gy, k = 1) => {
      const light = lit ? mix(GLASS_DARK, P.lamp, 0.42 + 0.12 * ((gy & 3) === 0)) : GLASS_DARK;
      back(c, gx, gy, tone(light, k));
    };
    const frame = (gx, gy) => back(c, gx, gy, tone(P.frame, 0.62));
    const trim = (gx, gy) => back(c, gx, gy, tone(P.ornament, 0.8));
    if (style === 'gothic') {
      // Pointed lancet with a mullion and a round tracery eye.
      const w = 13, h = 24, top = floorRow - 31;
      for (let dy = 0; dy < h; dy += 1) {
        const archHalf = dy < 7 ? Math.round(Math.sqrt(Math.max(0, 49 - (7 - dy) * (7 - dy))) * 0.9) : 6;
        for (let dx = -6; dx <= 6; dx += 1) {
          if (Math.abs(dx) > archHalf) continue;
          const edge = Math.abs(dx) >= archHalf - 1 || dy === h - 1;
          const gx = x0 + 6 + dx, gy = top + dy;
          if (edge) frame(gx, gy);
          else if (dx === 0 && dy > 8) trim(gx, gy);
          else if (dy >= 3 && dy <= 7 && Math.hypot(dx, dy - 5) < 2.6 && Math.hypot(dx, dy - 5) > 1.4) trim(gx, gy);
          else glass(gx, gy, dx < 0 && dy < 12 ? 1.12 : 1);
        }
      }
      return w;
    }
    if (style === 'asian') {
      // Square lattice window with a gold frame.
      const w = 18, h = 18, top = floorRow - 28;
      rect(c, x0, top, x0 + w - 1, top + h - 1, (gx, gy) => {
        const dx = gx - x0, dy = gy - top;
        if (dx < 2 || dy < 2 || dx >= w - 2 || dy >= h - 2) (dy < 2 || dy >= h - 2 ? trim : frame)(gx, gy);
        else if ((dx - 2) % 5 === 4 || (dy - 2) % 5 === 4) frame(gx, gy);
        else glass(gx, gy, dx < 8 && dy < 8 ? 1.1 : 1);
      });
      return w;
    }
    // Modern: tall glazed panel with a transom.
    const w = 14, h = 27, top = floorRow - 31;
    rect(c, x0, top, x0 + w - 1, top + h - 1, (gx, gy) => {
      const dx = gx - x0, dy = gy - top;
      if (dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1 || dy === 8) frame(gx, gy);
      else if (dx === 1 && dy < 7) back(c, gx, gy, SHINE);
      else glass(gx, gy, dx < 5 ? 1.08 : 1);
    });
    return w;
  }

  // ---- Furniture (back layer, never blocks units) -------------------------------------------------
  const FURNITURE = {
    bed(c, x, floor, P, flip) {
      const w = 30;
      rect(c, x, floor - 9, x + w - 1, floor - 1, (gx, gy) => {
        const dx = flip ? x + w - 1 - gx : gx - x, dy = floor - gy;
        if (dy <= 2 && (dx < 2 || dx > w - 3)) back(c, gx, gy, [70, 52, 36]);
        else if (dy <= 2) return;
        else if (dy <= 4) back(c, gx, gy, [96, 72, 50]);
        else if (dx < 7) back(c, gx, gy, dy > 7 ? [214, 210, 200] : [196, 192, 182]);
        else back(c, gx, gy, tone(mix(P.frame, [200, 200, 200], 0.35), dy > 7 ? 1.1 : 0.95));
      });
      rect(c, flip ? x + w - 3 : x, floor - 15, flip ? x + w - 1 : x + 2, floor - 3, (gx, gy) => back(c, gx, gy, [86, 62, 42]));
    },
    sofa(c, x, floor, P) {
      const w = 26, col = mix(P.frame, [120, 120, 130], 0.4);
      rect(c, x, floor - 12, x + w - 1, floor - 1, (gx, gy) => {
        const dx = gx - x, dy = floor - gy;
        if (dy <= 1) { if (dx < 2 || dx > w - 3) back(c, gx, gy, [40, 34, 30]); return; }
        if (dx < 3 || dx > w - 4) back(c, gx, gy, tone(col, dy > 8 ? 1.0 : 0.85));
        else if (dy > 7) back(c, gx, gy, tone(col, 0.92));
        else if (dy > 2) back(c, gx, gy, tone(col, (dx % 7 === 0) ? 0.8 : 1.12));
      });
    },
    table(c, x, floor) {
      rect(c, x, floor - 12, x + 21, floor - 11, (gx, gy) => back(c, gx, gy, [122, 90, 60]));
      for (const lx of [x + 2, x + 19]) rect(c, lx, floor - 10, lx + 1, floor - 1, (gx, gy) => back(c, gx, gy, [84, 62, 42]));
      back(c, x + 8, floor - 13, [210, 210, 196]); back(c, x + 9, floor - 13, [210, 210, 196]);
      back(c, x + 14, floor - 14, [96, 150, 200]); back(c, x + 14, floor - 13, [96, 150, 200]);
    },
    chair(c, x, floor, P, flip) {
      const col = [104, 76, 52];
      rect(c, x, floor - 8, x + 7, floor - 7, (gx, gy) => back(c, gx, gy, col));
      rect(c, flip ? x + 6 : x, floor - 17, flip ? x + 7 : x + 1, floor - 1, (gx, gy) => back(c, gx, gy, tone(col, 0.85)));
      rect(c, flip ? x : x + 6, floor - 6, flip ? x + 1 : x + 7, floor - 1, (gx, gy) => back(c, gx, gy, tone(col, 0.85)));
    },
    shelf(c, x, floor) {
      rect(c, x, floor - 30, x + 15, floor - 1, (gx, gy) => {
        const dx = gx - x, dy = floor - gy;
        if (dx < 1 || dx > 14 || dy % 8 === 0 || dy > 29) back(c, gx, gy, [92, 66, 44]);
        else {
          const book = (PW.hash2(gx, Math.floor(dy / 8)) % 5);
          const colors = [[150, 60, 50], [60, 90, 130], [190, 160, 80], [70, 110, 70], [120, 80, 120]];
          if (dy % 8 > 6 - (PW.hash2(gx, 3) & 1)) back(c, gx, gy, tone(colors[book], 0.4));
          else back(c, gx, gy, colors[book]);
        }
      });
    },
    plant(c, x, floor) {
      rect(c, x + 2, floor - 6, x + 9, floor - 1, (gx, gy) => back(c, gx, gy, gy === floor - 6 ? [150, 92, 60] : [124, 74, 48]));
      for (let i = 0; i < 70; i += 1) {
        const a = (PW.hash2(x, i) & 1023) / 1023 * Math.PI, r = 3 + (PW.hash2(i, x) % 7);
        const lx = Math.round(x + 6 + Math.cos(a) * r * 0.9), ly = Math.round(floor - 8 - Math.sin(a) * r * 1.4);
        back(c, lx, ly, (i & 3) === 0 ? [92, 140, 70] : [58, 102, 52]);
      }
    },
    tv(c, x, floor) {
      rect(c, x + 7, floor - 8, x + 10, floor - 1, (gx, gy) => back(c, gx, gy, [40, 40, 44]));
      rect(c, x, floor - 20, x + 17, floor - 9, (gx, gy) => {
        const dx = gx - x, dy = gy - (floor - 20);
        back(c, gx, gy, dx === 0 || dy === 0 || dx === 17 || dy === 11 ? [30, 30, 34] : dy < 4 ? [110, 170, 220] : [70, 120, 170]);
      });
    },
    lampStand(c, x, floor, P) {
      rect(c, x + 2, floor - 26, x + 2, floor - 1, (gx, gy) => back(c, gx, gy, [70, 70, 72]));
      rect(c, x, floor - 31, x + 4, floor - 27, (gx, gy) => back(c, gx, gy, mix(P.lamp, [255, 255, 255], 0.2)));
      c.lamps.push({ x: x + 2, y: floor - 29, radius: 20, strength: 0.32 });
    },
    kitchen(c, x, floor) {
      rect(c, x, floor - 14, x + 31, floor - 1, (gx, gy) => {
        const dx = gx - x, dy = floor - gy;
        back(c, gx, gy, dy === 14 ? [190, 190, 186] : dy > 12 ? [150, 150, 146] : dx % 10 === 0 ? [92, 92, 96] : [124, 124, 128]);
      });
      // Kettle and a pot on the counter (no wall cabinets, so windows stay clear).
      rect(c, x + 6, floor - 19, x + 11, floor - 15, (gx, gy) => back(c, gx, gy, gy === floor - 19 ? [70, 70, 74] : [176, 60, 50]));
      rect(c, x + 20, floor - 18, x + 27, floor - 15, (gx, gy) => back(c, gx, gy, [150, 152, 156]));
    },
    crate(c, x, floor) {
      rect(c, x, floor - 18, x + 17, floor - 1, (gx, gy) => {
        const dx = gx - x, dy = floor - 1 - gy;
        const edge = dx < 2 || dx > 15 || dy < 2 || dy > 15;
        const brace = Math.abs(dx - dy) < 1.5 || Math.abs(dx + dy - 17) < 1.5;
        back(c, gx, gy, edge ? [92, 98, 60] : brace ? [104, 110, 66] : [74, 80, 50]);
      });
    },
    console(c, x, floor) {
      rect(c, x, floor - 14, x + 23, floor - 1, (gx, gy) => back(c, gx, gy, (gy - floor) % 5 === 0 ? [52, 58, 64] : [66, 72, 80]));
      rect(c, x + 2, floor - 24, x + 21, floor - 15, (gx, gy) => {
        const dx = gx - x - 2, dy = gy - (floor - 24);
        back(c, gx, gy, dx === 0 || dy === 0 || dx === 19 || dy === 9 ? [40, 44, 48] : (dx + dy) % 7 === 0 ? [200, 255, 210] : SCREEN);
      });
    },
    rack(c, x, floor) {
      rect(c, x, floor - 28, x + 19, floor - 1, (gx, gy) => {
        const dx = gx - x, dy = floor - gy;
        if (dx < 1 || dx > 18 || dy === 28 || dy === 1) back(c, gx, gy, [70, 74, 78]);
        else if (dx % 4 === 2 && dy > 4 && dy < 25) back(c, gx, gy, [40, 42, 44]);
        else back(c, gx, gy, [52, 56, 60]);
      });
    },
    locker(c, x, floor) {
      rect(c, x, floor - 30, x + 11, floor - 1, (gx, gy) => {
        const dx = gx - x, dy = floor - gy;
        back(c, gx, gy, dx === 0 || dx === 11 || dx === 6 ? [80, 88, 92] : dy % 6 === 3 && dx > 1 ? [70, 76, 80] : [104, 112, 118]);
      });
    },
    sacks(c, x, floor) {
      for (let i = 0; i < 3; i += 1) {
        const sx = x + i * 9 + (i === 2 ? -4 : 0), sy = i === 2 ? floor - 9 : floor;
        rect(c, sx, sy - 9, sx + 9, sy - 1, (gx, gy) => {
          const dx = gx - sx - 4.5, dy = gy - (sy - 5);
          if (dx * dx / 25 + dy * dy / 20 <= 1) back(c, gx, gy, dy < -1 ? [206, 186, 140] : [178, 158, 116]);
        });
      }
    },
    barrel(c, x, floor) {
      rect(c, x, floor - 14, x + 9, floor - 1, (gx, gy) => {
        const dx = gx - x, dy = floor - gy;
        back(c, gx, gy, dy === 3 || dy === 11 ? [60, 60, 62] : dx < 3 ? [126, 86, 52] : dx > 7 ? [86, 58, 36] : [108, 74, 46]);
      });
    },
  };

  // N3 vehicle rule: the ground storey reads and works as a GATE HALL. Everything loose -
  // furniture, glass fronts, trim - is struck from the first storey, an asphalt lane runs
  // flush through, and every load-bearing wall and pillar crossing the band is kept but
  // MARKED as a gate pier (c.gates), wearing gate livery. The piers must stand - in a 2D
  // world they are the only thing carrying the tower (a full clear dropped whole cities:
  // the drive audit's amputated stumps) - so the PASS-THROUGH itself is the physics half:
  // a friendly hull drives through marked gate cells as water passes a HATCH (with PS).
  function undercroft(c, style, boundL, boundR) {
    const g = c.ground;
    // one slab course is absorbed into the hall: 37 clear rows, so the tallest hull (35
    // rows, needing its height plus one) passes with a true row to spare - at exactly 36
    // the Abrams kissed the slab's bottom edge mid-hall and stopped
    // (N121: a canvas built with the raised hall carries its raise - the hall then stands HALL clear)
    const top = g - (S.FLOOR - S.SLAB + 1) - ((c.meta && c.meta.hallRaise) || 0);
    const L = boundL ?? c.body.left, R = boundR ?? c.body.right;
    const GATE = [172, 150, 58], GATE_DK = [60, 56, 40];
    c.gates = c.gates || [];
    const pierCol = new Uint8Array(c.width);
    for (let x = L; x <= R; x += 1) {
      let pier = false;
      for (let y = top; y < g; y += 1) {
        const i = y * c.width + x;
        const role = c.role[i];
        if (!c.mat[i]) continue;
        if (role === ROLE.WALL || role === ROLE.FRAME || role === ROLE.GLASS) {
          pier = true;
          // gate livery: the pier keeps every cell of its matter (in a 2D world it carries
          // the tower - a cleared band dropped whole cities), banded so the passage reads meant
          if (role !== ROLE.GLASS && ((g - y) & 7) < 2) c.paint[i] = pack(((g - y) & 15) < 2 ? GATE : GATE_DK);
        }
      }
      if (pier) { pierCol[x] = 1; c.gates.push({ x, y0: top, y1: g - 1 }); }
    }
    // the lane: an asphalt wear course over the floor line, only where nothing stands on it
    // (a road row under a wall's foot severed every tower from its bed - the collapse)
    for (let x = L; x <= R; x += 1) {
      if (pierCol[x]) continue;
      for (let r = 0; r < 2; r += 1) {
        const i = (g + r) * c.width + x;
        const role = c.role[i];
        if (role !== ROLE.NONE && role !== ROLE.ORNAMENT) continue;
        if (!c.mat[i]) continue;
        c.mat[i] = M.ASPHALT;
        c.paint[i] = pack(tone([74, 76, 80], (x & 3) === 0 ? 1.08 : r ? 0.9 : 1));
      }
    }
    // portal dressing: hazard chevrons on the jamb stubs and thresholds, lamps down the lane
    for (const [px, side] of [[L, 1], [R, -1]]) {
      for (let d = 0; d < 6; d += 1) {
        const x = px + side * d;
        deco(c, x, g - 1, (d & 1) ? [188, 158, 48] : [30, 30, 32]);
        if (d < 3) deco(c, x, top - 1, (d & 1) ? [188, 158, 48] : [30, 30, 32]);
      }
      // the eave recess: canopies AND brackets overhanging the portal pinch the street's
      // headroom under armour height (PS's drives: an asian eave at g-37, then wooden
      // brackets at left-3 and right+3 that wore other roles and survived the first cut).
      // The rule is geometric now: in the eight rows over the portal's reach, any matter
      // whose own column stands CLEAR beneath it down to the lane is an overhang tip, and
      // it is struck - whatever role it wears. A wall's upper rows keep their wall below
      // and stand.
      for (let d = -5; d < 9; d += 1) {
        const x = px + side * d;
        if (x < 0 || x >= c.width) continue;
        const outside = d < 0;   // the approach strip beyond the facade
        let clearBelow = true;
        for (let y = top; y < g && clearBelow; y += 1) {
          const i = y * c.width + x;
          if (c.mat[i] && c.role[i] !== ROLE.STAIR && !(outside && c.role[i] === ROLE.ORNAMENT)) clearBelow = false;
        }
        if (!clearBelow) continue;
        // inside: only the eight rows over the band (the eaves); outside the facade the
        // WHOLE height clears - the ornament kit hangs its under-eave brackets a few
        // cells proud of the wall, and they stopped the tall hulls at every asian portal
        // (PS's stopCell: 'wood/o5' at left-3 and right+3)
        for (let y = top - 8; y < (outside ? g : top); y += 1) {
          const i = y * c.width + x;
          if (i < 0 || i >= c.mat.length || !c.mat[i]) continue;
          if (c.role[i] === ROLE.SLAB || c.role[i] === ROLE.CORE || c.role[i] === ROLE.GRATE) continue;
          if (outside && (c.role[i] === ROLE.WALL || c.role[i] === ROLE.FRAME)) continue;
          // a TRUE overhang carries nothing and rests on nothing: a cell with matter
          // directly beneath it stands ON that matter (a storey-2 wall foot on its slab)
          // and striking it shed whole upper storeys over the next minutes - the decayed
          // cities were this strike's slow wake, not physics
          if (!outside && (c.mat[(y + 1) * c.width + x] || c.mat[(y + 2) * c.width + x])) continue;
          c.mat[i] = 0; c.paint[i] = 0; c.role[i] = ROLE.NONE; c.deco[i] = 0;
        }
      }
    }
    for (let x = L + 20; x <= R - 20; x += 44) ceilingLamp(c, style, x, top + 1);
    // the THRESHOLD: the lane runs OUT of each portal at floor level for a few cells, so
    // the street's proud paving steps down BEFORE the lintel - at the plane itself the
    // tallest hull keeps the hall's full headroom (PS's drive: the 35-row Abrams stopped
    // with exactly 35 clear where a g-2 street ran under the facade).
    for (const [px, side] of [[L, -1], [R, 1]]) {
      for (let d = 1; d <= 6; d += 1) {
        const x = px + side * d;
        if (x < 1 || x >= c.width - 1) continue;
        for (let r = 0; r < 2; r += 1) {
          const i = (g + r) * c.width + x;
          const role = c.role[i];
          if (role === ROLE.CORE || role === ROLE.GRATE || role === ROLE.VAULT || role === ROLE.CRADLE) continue;
          if (c.mat[i] && role !== ROLE.NONE && role !== ROLE.ORNAMENT) continue;
          c.mat[i] = M.ASPHALT; c.role[i] = ROLE.NONE;
          c.paint[i] = pack(tone([74, 76, 80], (x & 3) === 0 ? 1.08 : r ? 0.9 : 1));
        }
      }
    }
    c.meta.undercroft = { top, height: g - top };
    return c;
  }

  // Ceiling light: the fixture plus a soft cone of light on the back wall below it.
  function ceilingLamp(c, style, x, ceilingRow) {
    const P = STYLES[style];
    rect(c, x - 3, ceilingRow, x + 3, ceilingRow + 1, (gx, gy) => back(c, gx, gy, [60, 60, 64]));
    rect(c, x - 2, ceilingRow + 2, x + 2, ceilingRow + 2, (gx, gy) => back(c, gx, gy, mix(P.lamp, [255, 255, 255], 0.3)));
    c.lamps.push({ x, y: ceilingRow + 2, radius: 34, strength: 0.5 });
  }
  // Apply every lamp's light to the back layer (a quantised, dithered falloff keeps whole cells).
  function bakeLights(c, style) {
    const P = STYLES[style];
    for (const lamp of c.lamps) {
      const r = lamp.radius;
      for (let y = Math.floor(lamp.y - r * 0.4); y <= lamp.y + r; y += 1) {
        for (let x = Math.floor(lamp.x - r); x <= lamp.x + r; x += 1) {
          if (!inside(c, x, y)) continue;
          const i = y * c.width + x;
          if (!c.back[i] || c.mat[i]) continue;
          const dy = y - lamp.y, dx = x - lamp.x;
          const d = Math.hypot(dx, dy * (dy < 0 ? 2.5 : 1)) / r;
          if (d >= 1) continue;
          const k = (1 - d) * (1 - d) * lamp.strength + ((x * 7 + y * 3) % 4) * 0.012;
          const color = PW.unpack(c.back[i]);
          c.back[i] = pack(mix(color, lamp.color || P.lamp, Math.min(0.75, k)));
        }
      }
    }
  }

  // ---- Cores ------------------------------------------------------------------------------------------
  // A building's core: a glowing amber orb held between two reactor stacks of diamond-plate rings
  // whose joints glow, gripped by clamp arms reaching in from above (after the refs: an energy core
  // in its clamps, a ringed reactor column, a dark armoured housing round a glowing heart). It is
  // kept simple and unmistakable: the brightest thing in the building, in one amber for every side.
  // Under a building it stands in an armoured steel vault below the ground floor, under a grating
  // its glow shows through; when the building is ruined the grating is blown off and the vault
  // lies open, so troops can reach the core and hit it (see pw-cores.js). `standing`: on a floor
  // (a hangar's) instead of in a vault.
  const CORE_HOT = [255, 240, 186], CORE_RIM = [206, 98, 8];
  const PLATE = [112, 118, 126], PLATE_LIT = [156, 162, 170], PLATE_DARK = [66, 70, 78], PLATE_BUMP = [176, 182, 190];
  const ARMOUR = [58, 60, 66], ARMOUR_LIT = [84, 88, 96], HAZARD = [230, 184, 40];
  const VAULT = Object.freeze({ half: Vr(11), height: Vr(30), wall: Vr(3), lid: Vr(2) });
  const VAULT_DEPTH = VAULT.lid + VAULT.height + VAULT.wall;   // rows under the ground floor
  // The column, from its bottom row `b` up 30 rows: ring, glow, ring, glow, neck, orb (r 5), neck,
  // glow, ring, glow, ring. Returns the orb's centre row.
  function coreColumn(c, cx, b) {
    const ring = (y0, rows, half) => {
      for (let r = 0; r < rows; r += 1) for (let dx = -half; dx <= half; dx += 1) {
        const x = cx + dx, y = y0 - r;
        const edge = Math.abs(dx) === half, top = r === rows - 1, bottom = r === 0;
        const bump = ((x + y) & 3) === 0 && ((x - y) & 3) === 2;
        solid(c, x, y, M.STEEL, edge ? PLATE_DARK : top ? PLATE_LIT : bottom ? PLATE_DARK : bump ? PLATE_BUMP : PLATE, ROLE.CRADLE);
      }
    };
    const glow = (y, half) => {
      for (let dx = -half; dx <= half; dx += 1) solid(c, cx + dx, y, M.CORE, (dx + y) % 3 === 0 ? CORE_HOT : CORE_COLOR, ROLE.CORE);
    };
    ring(b, 3, 8); glow(b - 3, 7); ring(b - 4, 3, 7); glow(b - 7, 6); ring(b - 8, 2, 4);
    const r = 5, oy = b - 15;
    for (let dy = -r; dy <= r; dy += 1) for (let dx = -r; dx <= r; dx += 1) {
      const d = Math.hypot(dx, dy);
      if (d > r + 0.3) continue;
      // White-hot where the light catches it, amber, deepening to the rim; a swirl in the glow.
      const hot = Math.hypot(dx + 1.6, dy + 1.6) < 1.8;
      const swirl = ((cx + dx) * 3 + (oy + dy) * 5) % 7 === 0;
      solid(c, cx + dx, oy + dy, M.CORE, hot ? CORE_HOT : mix(swirl ? tone(CORE_COLOR, 1.15) : CORE_COLOR, CORE_RIM, Math.max(0, d / r - 0.45) * 1.4), ROLE.CORE);
    }
    ring(b - 21, 2, 4); glow(b - 23, 5); ring(b - 24, 3, 6); glow(b - 27, 7); ring(b - 28, 2, 8);
    c.lamps.push({ x: cx, y: oy, radius: 34, strength: 0.75, color: CORE_COLOR });
    return oy;
  }
  // The core and its foundational bed (the user's design): two perfect squares, nothing fussy.
  // The BED is the plain square frame that carries the machinery - the connector socket on either
  // side (the resource bundle docks there in step E) and the translator nozzle on top (it grows
  // the building's pillar in F2). The CORE is the perfect square set in its middle that powers
  // it: the dead god machine's black tendrils curling about one white point - black and white,
  // nothing else. Stands on the vault floor `b`; returns the core's centre row.
  const INK = [8, 8, 10], INK_DEEP = [40, 40, 44], WHITE_CORE = [238, 242, 246], WHITE_DIM = [152, 158, 164];
  // N35: the three core tiers, each the user's same design at its own station - the MAIN
  // core the largest, the descendant smaller, the sub smaller still, and the sizes hold
  // wherever they are placed. Width and unit mass scale; the vault DEPTH stays one number
  // (the gift, floors and every stamp consumer key on it). The ball's recess never passes
  // 8.4: that is the disc the Life lives on (PS's caution - the white stays alive).
  const CORE_TIERS = Object.freeze({
    main: Object.freeze({ half: Vr(13), bed: Vr(12), streak: Vr(7), socket: Vr(13), nozzle: Vr(6), lamp: Vr(26), recess: 8.4 * V }),
    descendant: Object.freeze({ half: Vr(11), bed: Vr(10), streak: Vr(6), socket: Vr(11), nozzle: Vr(5), lamp: Vr(20), recess: 8.4 * V }),
    sub: Object.freeze({ half: Vr(8), bed: Vr(7), streak: Vr(4), socket: Vr(8), nozzle: Vr(3), lamp: Vr(14), recess: 5.4 * V }),
  });
  function coreUnit(c, cx, b, T = CORE_TIERS.descendant) {
    const B = T.bed;
    const oy = b - B;   // the bed: a perfect square, flush on the floor, sized to its tier
    // The bed plate, with a dark circular recess where the ball stands - no steel box about the
    // core any more (the user's redesign).
    for (let dy = -B; dy <= B; dy += 1) for (let dx = -B; dx <= B; dx += 1) {
      const edge = Math.abs(dx) === B || Math.abs(dy) === B;
      const d = Math.hypot(dx, dy);
      solid(c, cx + dx, oy + dy, M.STEEL,
        edge ? PLATE_DARK : d < T.recess ? mix(INK_DEEP, [24, 25, 30], Math.min(1, d / T.recess)) : dy === -(B - 1) ? PLATE_LIT : PLATE, ROLE.CRADLE);
    }
    // The ENERGY BALL (the user's design): a white heart in a black nucleus and lightning
    // streaks pointing in every direction - exponentially more at the poles - black and white,
    // nothing else. (pw-cores animates it; D15 made the white a LIVING Game of Life in
    // pw-life, so the painted streaks go dark ink - the Life is all the white there is,
    // playing over the dark filaments. Only the 2x2 heart stays painted white.)
    const ray = (a, len) => {
      for (let t = 2; t <= len; t += 1) {
        const j = ((grain(Math.round(a * 57) + cx, t) & 3) - 1.5) * 0.45;
        const px = cx + Math.round(Math.cos(a) * t + Math.cos(a + Math.PI / 2) * j);
        const py = oy + Math.round(Math.sin(a) * t + Math.sin(a + Math.PI / 2) * j);
        // (the ball keeps inside the plate's shelter: streak tips past the tier's reach
        // would trade armour for filament and die in every collapse)
        if (Math.abs(px - cx) > T.streak || Math.abs(py - oy) > T.streak) break;
        solid(c, px, py, M.CORE, t >= len - 1 ? INK : INK_DEEP, ROLE.CORE);
      }
    };
    for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) {
      if (Math.hypot(dx, dy) > 2.4) continue;
      solid(c, cx + dx, oy + dy, M.CORE, INK, ROLE.CORE);
    }
    for (const pole of [-Math.PI / 2, Math.PI / 2]) {
      for (let i = -2; i <= 2; i += 1) ray(pole + i * 0.24, T.streak - 1 + (2 - Math.abs(i)));
    }
    for (let i = 0; i < 8; i += 1) ray(i * Math.PI / 4 + 0.39, Math.max(3, T.streak - 2) + (grain(cx, i) & 1));
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) solid(c, cx + dx, oy + dy, M.CORE, WHITE_CORE, ROLE.CORE);
    // The bed's connectors, left and right: a plain socket with a white port point.
    for (const side of [-1, 1]) {
      for (let dy = -3; dy <= 3; dy += 1) for (let d = T.socket; d <= T.socket + 2; d += 1) {
        solid(c, cx + side * d, oy + dy, M.STEEL, Math.abs(dy) === 3 || d === T.socket + 2 ? PLATE_DARK : ARMOUR, ROLE.CRADLE);
      }
      solid(c, cx + side * (T.socket + 1), oy, M.CORE, WHITE_DIM, ROLE.CORE);
    }
    // The bed's translator on top: a plain nozzle with a white slot down its middle.
    const top = b - 2 * B;
    for (let y = top - 5; y <= top - 1; y += 1) for (let dx = -T.nozzle; dx <= T.nozzle; dx += 1) {
      const slot = Math.abs(dx) <= Math.max(1, T.nozzle - 3) && y >= top - 4;
      solid(c, cx + dx, y, slot ? M.CORE : M.STEEL,
        slot ? ((y + dx) & 1 ? WHITE_CORE : WHITE_DIM) : y === top - 5 || Math.abs(dx) === T.nozzle ? PLATE_DARK : PLATE,
        slot ? ROLE.CORE : ROLE.CRADLE);
    }
    c.lamps.push({ x: cx, y: oy, radius: T.lamp, strength: 0.5, color: WHITE_CORE });
    return oy;
  }
  function core(c, cx, floor, options = {}) {
    if (options.standing) {
      const oy = coreColumn(c, cx, floor - 1);
      c.cores.push({ x: cx, y: oy, standing: true });
      return;
    }
    // N35: the tier sets the size - main widest, descendant the standard, sub the smallest -
    // at one shared depth (every stamp consumer keys on VAULT_DEPTH).
    const tier = options.tier || (options.main ? 'main' : 'descendant');
    const T = CORE_TIERS[tier] || CORE_TIERS.descendant;
    const { height, wall, lid } = VAULT;
    const half = T.half;
    const top = floor + lid, bottom = top + height - 1;
    // The vault: armour walls and floor, dark ribbed panels inside, a hazard band along its rim.
    rect(c, cx - half - wall, floor, cx + half + wall, bottom + wall, (x, y) => {
      const inner = Math.abs(x - cx) <= half && y <= bottom;
      if (inner && y < top) return;
      if (inner) { back(c, x, y, (x - cx + half) % 6 === 0 ? [36, 38, 46] : [24, 26, 32]); return; }
      const rim = y === floor || y === floor + 1;
      const hazard = rim && ((x + y) >> 1 & 1) === 0;
      solid(c, x, y, M.STEEL, hazard ? HAZARD : rim ? [40, 40, 44] : (Math.abs(x - cx) === half + 1 || y === bottom + 1) ? ARMOUR_LIT : ARMOUR, ROLE.CRADLE);
    });
    // The grating over it, flush with the floor: troops walk on it, and the core's glow comes up
    // through its slots.
    for (let x = cx - half; x <= cx + half; x += 1) {
      solid(c, x, floor, M.PLATFORM, (x & 1) ? [92, 96, 104] : tone(WHITE_CORE, 0.55), ROLE.GRATE);
      solid(c, x, floor + 1, M.PLATFORM, (x % 4 === 0) ? [70, 74, 82] : [104, 108, 116], ROLE.GRATE);
    }
    const oy = coreUnit(c, cx, bottom, T);
    // N33/N35: the capital's seat carries the MAIN core - the root of the side's core
    // tree - at the largest tier; ring towers' primary cores are descendants; the
    // flanking cores a level-up widens a building with are SUBS, the smallest. The
    // vault records its own extents, so the sizes read off every placement.
    c.cores.push({ x: cx, y: oy, kind: tier, tier,
      vault: { x0: cx - half, x1: cx + half, top, bottom, lid: floor } });
    if (options.military) militaryCasing(c, cx, floor, T, options.seed || 1);
  }
  // N111: the militarised core - a base's heart under its spawn pad, its vault in an armoured
  // casing: riveted plate shoulders either side (inside the bundle's span, so the bundle sleeves
  // through them), a hazard collar round the mouth, coolant and power conduits down the casing,
  // red and amber status lamps, a stencilled number; inside, gunmetal, the conduits up its walls.
  const STENCIL = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
    '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];
  const MIL_GUN = [70, 74, 82], MIL_SEAM = [42, 44, 50], MIL_RIVET = [140, 146, 154];
  const COOLANT = [72, 178, 206], POWER = [214, 150, 40], LAMP_RED = [236, 64, 48], LAMP_AMBER = [246, 186, 52];
  function militaryCasing(c, cx, floor, T, seed) {
    const { height, wall, lid } = VAULT;
    const half = T.half, top = floor + lid, bottom = top + height - 1, foot = bottom + wall;
    const SH = Vr(5), in0 = half + wall + 1;   // the shoulders: 5 columns of plate either side of the walls
    const number = String(10 + (seed % 89));
    for (const side of [-1, 1]) {
      for (let d = 0; d < SH; d += 1) {
        const x = cx + side * (in0 + d);
        for (let y = floor; y <= foot; y += 1) {
          if (!inside(c, x, y)) continue;
          const rise = y - floor;
          // (the collar: the vault's hazard rim carried out over the shoulders, a step down at the edge)
          const collar = rise <= 2 && !(d === SH - 1 && rise === 0);
          const seam = rise % 8 === 7 || d === SH - 1;
          const rivet = rise % 8 === 3 && (d === 1 || d === 3);
          const color = collar ? (((x + y) >> 1 & 1) === 0 ? HAZARD : [40, 40, 44])
            : seam ? MIL_SEAM : rivet ? MIL_RIVET : tone(MIL_GUN, d === 0 ? 1.12 : 1 - d * 0.03);
          solid(c, x, y, M.STEEL, color, ROLE.CRADLE);
        }
      }
      // the conduits down the casing: coolant against the vault wall, power down the outer edge,
      // each turning in to the vault at its foot
      for (const [d, col] of [[0, COOLANT], [SH - 1, POWER]]) {
        const x = cx + side * (in0 + d);
        for (let y = floor + 3; y <= foot - 2; y += 1) {
          if (inside(c, x, y)) c.paint[y * c.width + x] = pack(tone(col, (y & 3) === 0 ? 1.25 : 0.95));
        }
        for (let k = 0; k <= d; k += 1) {
          const xx = cx + side * (in0 + k);
          if (inside(c, xx, foot - 2)) c.paint[(foot - 2) * c.width + xx] = pack(col);
        }
      }
      // the status lamps: red over amber, near the collar, glowing out of the casing
      for (const [ly, col] of [[floor + 5, LAMP_RED], [floor + 9, LAMP_AMBER]]) {
        for (let dy = 0; dy < 2; dy += 1) for (let k = 2; k <= 3; k += 1) {
          const x = cx + side * (in0 + k - 1);
          if (inside(c, x, ly + dy)) c.paint[(ly + dy) * c.width + x] = pack(dy === 0 ? tone(col, 1.1) : col);
        }
      }
      // the stencil, one digit a shoulder, under the lamps
      const digit = STENCIL[+number[side < 0 ? 0 : 1]];
      for (let r = 0; r < 5; r += 1) for (let k = 0; k < 3; k += 1) {
        if (digit[r * 3 + k] !== '1') continue;
        const x = cx + side * in0 + (side < 0 ? -3 + k : 1 + k), y = floor + 14 + r;
        if (inside(c, x, y)) c.paint[y * c.width + x] = pack([214, 210, 196]);
      }
    }
    // inside: gunmetal, a hazard band over the bed's nozzle, the conduits up the walls
    for (let y = top; y <= bottom; y += 1) {
      for (let x = cx - half; x <= cx + half; x += 1) {
        const i = y * c.width + x;
        if (!inside(c, x, y) || c.mat[i]) continue;
        const wallCol = Math.abs(x - cx) === half;
        const band = y - top < 3;
        c.back[i] = pack(band ? (((x + y) >> 1 & 1) === 0 ? tone(HAZARD, 0.7) : [30, 30, 34])
          : wallCol ? tone(x < cx ? COOLANT : POWER, (y & 3) === 0 ? 0.9 : 0.62)
          : tone(MIL_GUN, (x - cx + half) % 6 === 0 ? 0.62 : 0.48));
      }
    }
  }

  // F2 (the user's support hierarchy): each core's translator grows the building's MAIN PILLAR -
  // the primary support that holds the structure up. Floors tie pillar to pillar; back and side
  // walls are secondary. Stamped over the finished body: a 3-wide column rising from the vault's
  // grating to the roof over it, filling the open cells of each storey and leaving every floor,
  // stair, wall and fitting exactly as drawn (the pillar shows in the rooms, behind nothing).
  // THE FACADES (three layers, stage 5, behind BACK_GRID): the street-facing coat, four paint-only
  // passes over the standing cells - the refs taken as MOOD (materials, rhythm, colour families),
  // never traced (the user's Q-F1). Nothing moves a cell; the war grime runs after, on top, as
  // ever (Q-F2). Driven by c.floors, so a raised gate hall's storeys stay aligned.
  function facade(c, style) {
    const P = STYLES[style];
    if (!c.floors || !c.floors.length) return;
    const W2 = c.width;
    const at = (x, y) => y * W2 + x;
    const storeys = c.floors.length;
    // per-style band colours
    const BAND = style === 'gothic' ? tone(P.frame, 1.22) : style === 'asian' ? P.trim : [208, 214, 220];
    const PLINTH = style === 'gothic' ? tone(P.frame, 0.62) : style === 'asian' ? tone(P.trim, 0.72) : [52, 58, 66];
    const GLASS_TINT = style === 'gothic' ? [96, 86, 142] : style === 'asian' ? [214, 168, 96] : [128, 176, 204];
    for (const f of c.floors) {
      const k = f.storey, x0 = Math.max(1, f.left - S.WALL), x1 = Math.min(W2 - 2, f.right + S.WALL);
      const fy = f.y;
      for (let x = x0; x <= x1; x += 1) {
        // 1. the STRING COURSE / banding: the slab's second row takes the style's band
        const iB = at(x, fy + 1);
        if (c.role[iB] === ROLE.SLAB) c.paint[iB] = pack((x * 1) % 9 === 0 ? tone(BAND, 0.88) : BAND);
        // 4. the PLINTH: the ground storey's lowest three rows of wall and slab go to the base course
        if (k === 0) for (let r = 1; r <= 3; r += 1) {
          const iP = at(x, c.ground - r);
          if (c.role[iP] === ROLE.WALL || c.role[iP] === ROLE.SLAB) c.paint[iP] = pack(r === 3 ? tone(PLINTH, 1.12) : PLINTH);
        }
        // 2. WINDOW DISCIPLINE: the glass bands take the style's tint (bakeLights' glow unchanged)
        for (let y = fy - S.FLOOR + S.SLAB; y < fy; y += 1) {
          const iG = at(x, y);
          if (c.role[iG] === ROLE.GLASS) c.paint[iG] = pack(tone(GLASS_TINT, ((x + y) & 1) ? 0.92 : 1.04));
        }
        // 3. the BACK WALL's rhythm: gothic buttress shadows, asian warm bands under the eaves,
        // modern spandrel/glass parity - recomputed from the style's own backWallColor, toned
        for (let y = fy - S.FLOOR + S.SLAB; y < fy; y += 1) {
          const i = at(x, y);
          if (c.mat[i] || !c.back[i]) continue;
          const rise = c.ground - y;
          let m = 1;
          // (mirror-true: the shadow bands phase off the canvas's own facing, so a lot and
          // its mirror wear the same coat - the mirror gallery's 3%)
          const fcx = (c.meta && c.meta.facing) < 0 ? (c.width - 1 - x) : x;
          if (style === 'gothic') m = (fcx % 24) < 2 ? 0.82 : 1;
          else if (style === 'asian') m = (fy - y) > S.FLOOR - 5 ? 1.12 : 1;
          else m = (k % 2) ? 0.92 : 1.05;
          if (m !== 1) c.back[i] = pack(tone(backWallColor(style, x, y, rise, f.left, f.right), m));
        }
      }
    }
    // the SKYLINE note (pass 3's rest): the ornaments already run on every variant and the roofs
    // take P.roof - verified, nothing to redo; the centre-weighted crown waits for the town
    // planner's own pass (logged).
    void storeys;
  }
  // THE SPINE (three layers, the user's 12-11 revision: the building's central sprout over its core
  // IS the lift - an anti-grav AIR COLUMN, no car). A shaft from the roof line to the ground floor:
  // its interior is open to the back wall (the duct PS's PW.ducts drives), its posts are the style's
  // own, an entry stands open at every storey, the EMITTER (the lit cyan vent on the core's lid) at
  // its foot and the roof VENT over its head. The same cyan emitter and call-light language in every
  // style (the mockup's rule: the shaft changes with the style, the cues never do). Drawn only when
  // the three-layers flag is on; the canvas records c.spine for the stamp and the ducts.
  function spine(c, style, cx, yTop, ground, hw, opts) {
    const P = STYLES[style];
    // The lift stands RIGHT OVER the building's MAIN CORE (the user, 12-12): with exactly one
    // vaulted core on the canvas by now, the shaft centres on it and the emitter sits on its
    // lid. More cores than one is the one-core batch's business - the caller's cx stands and
    // the pw-spine-core suite flags the building.
    // (pinned - opts.pin - for a WATCH TOWER'S mast: the user's same 12-12 ruling puts THAT lift
    // IN THE TOWER, and the compound's main core lies under the HALL - recentred onto it, the
    // mast's carve cut a cab-height slot down through the hall's roof band at the core's x, and
    // EVERY military base shed that block as a falling piece at match start, killing its own
    // deploys on the pad)
    const mains = (c.cores || []).filter((k) => k.vault);
    const main = !(opts && opts.pin) && mains.length === 1 ? mains[0] : null;
    if (main) cx = main.x;
    const HW = hw || 12;                            // half-width of the interior, drawn cells (narrow for a mast)
    const x0 = cx - HW, x1 = cx + HW - 1;
    const CYAN = [120, 226, 248], CYAN_DK = [58, 111, 128], SHAFT_BACK = {
      asian: [46, 28, 22], gothic: [52, 48, 44], modern: [30, 42, 54],
    }[style] || [40, 40, 44];
    // the interior: everything cleared, the shaft's own back wall behind it
    for (let y = yTop; y < ground; y += 1) for (let x = x0; x <= x1; x += 1) { clear(c, x, y); back(c, x, y, SHAFT_BACK); }
    // the posts, full height, the style's frame; entries stay open - the posts ARE the bound, and
    // a man steps through between storeys' rails (role FRAME: a wall to nobody, PASS is not set on
    // WALL/SLAB only; FRAME is barred too by blocksIn, so the ENTRY rows are left unbuilt)
    const post = (x, y, col) => solid(c, x, y, P.wallMat, col, ROLE.FRAME);
    for (let y = yTop; y < ground; y += 1) {
      const doorBand = ((ground - y) % S.FLOOR) < S.DOOR_H && y > yTop + 2;   // (the entry at each storey)
      if (!doorBand) { post(x0 - 2, y, P.frame); post(x0 - 1, y, P.trim); post(x1 + 1, y, P.trim); post(x1 + 2, y, P.frame); }
    }
    // the style's dress
    if (style === 'gothic') {
      for (let k = 1; (ground - k * S.FLOOR) > yTop; k += 1) {
        const fy = ground - k * S.FLOOR;
        for (let x = x0; x <= x1; x += 1) back(c, x, fy - S.DOOR_H - 2 - Math.abs(x - cx) / 3 | 0, [84, 78, 94]);   // (the lancet's point)
      }
    } else if (style === 'asian') {
      for (let k = 1; (ground - k * S.FLOOR) > yTop; k += 1) {
        const fy = ground - k * S.FLOOR;
        // (a little eave over each entry - BORNE ONLY, and never over the housing: the topmost
        // entry's eave row can land ABOVE yTop, in the open air over the mast, where it floats.
        // Centred on a core the eaves landed inside the body and neither showed; PINNED in a
        // narrow mast - the 12-12 tower rule - 11 cells of wood floated at the asian
        // mountain-foot base, pw-slopes' catch. An eave is borne by what stands UNDER or OVER
        // it (the wall behind, the lintel above) - sideways chains of its own cells bear nothing.)
        {
          const ey = fy - S.FLOOR + 3;
          if (ey > yTop + 1) for (let x = x0 - 5; x <= x1 + 5; x += 1) {
            const held = [[x, ey + 1], [x, ey - 1]].some(([ax, ay]) => {
              const i = ay * c.width + ax;
              return ax >= 0 && ay >= 0 && ax < c.width && ay < c.height && (c.mat[i] & 63);
            });
            if (held || (x >= x0 - 1 && x <= x1 + 1)) solidIfEmpty(c, x, ey, M.WOOD, P.ornament, ROLE.ORNAMENT);
          }
        }
        { const fc0 = ((c.meta && c.meta.facing) || 1) > 0; for (let x = fc0 ? x0 + 1 : x1 - 1; fc0 ? x <= x1 - 1 : x >= x0 + 1; x += fc0 ? 2 : -2) back(c, x, fy - 4, [140, 106, 60]); }   // (lattice, mirror-true)
      }
    } else {
      for (let y = yTop; y < ground; y += 3) { back(c, x0, y, [51, 70, 90]); back(c, x1, y, [51, 70, 90]); }   // (mullions)
      { const fcb = ((c.meta && c.meta.facing) || 1); for (let y = yTop; y < ground; y += 1) back(c, cx + 3 * fcb, y, [136, 153, 170]); }   // (the cable, mirror-true)
    }
    // the EMITTER: the lit vent on the core's lid - the same in every style (with the main
    // core found, literally its lid; otherwise the rows over the street floor as before)
    const ey = (main ? main.vault.lid : ground) - 2;
    for (let x = x0; x <= x1; x += 1) {
      solid(c, x, ey, M.STEEL, CYAN, ROLE.DEVICE);
      solid(c, x, ey + 1, M.STEEL, CYAN_DK, ROLE.DEVICE);
    }
    // the roof VENT: the shaft's columns punched through whatever roofs them, a housing either side
    for (let y = yTop - 6; y < yTop; y += 1) for (let x = x0 + 2; x <= x1 - 2; x += 1) { if (c.mat[y * c.width + x]) clear(c, x, y); back(c, x, y, SHAFT_BACK); }
    for (let y = yTop - 6; y < yTop; y += 1) { post(x0 + 1, y, P.trim); post(x1 - 1, y, P.trim); }
    for (let x = x0 + 1; x <= x1 - 1; x += 1) solid(c, x, yTop - 7, P.wallMat, P.ornament, ROLE.ORNAMENT);   // (the housing's cap)
    // the call lights: one each side of every entry, red - the "in use" cue the rider code drives
    for (let k = 0; (ground - k * S.FLOOR) > yTop; k += 1) {
      const fy = ground - k * S.FLOOR;
      back(c, x0 - 3, fy - 9, [255, 85, 68]); back(c, x1 + 3, fy - 9, [255, 85, 68]);
    }
    // (a building's FIRST spine is c.spine; any further - a mast's over a wing's - joins c.ducts,
    // the stamp registers them all)
    const spec = { x0, x1, yTop: yTop - 6, yBottom: ground - 1, emitterY: ey };
    if (!c.spine) c.spine = spec; else (c.ducts = c.ducts || []).push(spec);
    return spec;
  }
  function corePillars(c, style) {
    const s = STYLES[style] || STYLES.modern;
    for (const core of c.cores || []) {
      if (core.standing || !core.vault) continue;
      const lid = core.vault.lid;
      // The roof over this pillar: walk up from the grating. The search reaches THROUGH an
      // undercroft hall (37 clear rows) to the first storey's slab - the old 8-row look
      // predated the halls and left every undercroft tower's core SEVERED from its
      // building (N80: the user's cut-off cores, root cause). Past 48 open rows it is sky
      // (a farm-yard vault keeps its open ground - no pillar into the air).
      let top = lid;
      for (let y = lid - 1; y >= 0 && top - y <= 48; y -= 1) {
        for (let dx = -2; dx <= 2; dx += 1) if (isSolid(c, core.x + dx, y)) { top = y; break; }
      }
      if (top >= lid - 2) continue;   // nothing standing over this core
      // N94 (the user's): the pillar is in the BACKGROUND - a broad column on the back wall,
      // thicker than it was, behind everything (no unit, deco or fitting is ever stopped by or
      // drawn under it); a capital and base where it meets a slab, darker flutes at its edges
      for (let y = top + 1; y < lid; y += 1) {
        for (let dx = -3; dx <= 3; dx += 1) {
          const x = core.x + dx;
          if (!inside(c, x, y) || isSolid(c, x, y) || c.deco[y * c.width + x]) continue;
          const joint = isSolid(c, x, y - 1) || isSolid(c, x, y + 1) || isSolid(c, x, y - 2) || isSolid(c, x, y + 2);
          const edge = Math.abs(dx) === 3, flute = Math.abs(dx) === 2;
          const color = tone(dx === 0 || Math.abs(dx) === 1 ? s.frame : s.trim, (joint ? 1.12 : 1) * (edge ? 0.62 : flute ? 0.8 : 0.92) * (grain(x, y) < 3 ? 0.94 : 1));
          back(c, x, y, color);
        }
      }
    }
    // The space between the cores is no bare earth: a reinforced concrete gallery ties bed to
    // bed, military-grade - the vaults' hazard-banded rim runs on across it, poured concrete in
    // shuttering courses below, bolted at the joints. And it RADIATES from the cores (the user's
    // rule: the cores create everything): finished god-metal at each bed, roughening and
    // earthening toward the middle of the span; a dashed ink circuit trace runs bed to bed with
    // the odd white point in it, and every bolt carries a little down-pointed spear tip - the
    // god's mark, kept subtle. The bundle sleeves through it, and in a collapse it breaks to
    // concrete debris like any foundation.
    const vaults = (c.cores || []).filter((k) => !k.standing && k.vault).sort((p, q) => p.x - q.x);
    for (let i = 0; i + 1 < vaults.length; i += 1) {
      const a = vaults[i].vault, b2 = vaults[i + 1].vault;
      const x0 = a.x1 + VAULT.wall + 2, x1 = b2.x0 - VAULT.wall - 2;
      if (x1 - x0 < 2 || a.lid !== b2.lid) continue;
      // A flat DECK, not a slab through the ground (the user's rule): the canvas carries only
      // the capping and eight rows of structure tying bed to bed; below that the world-side
      // underbody meets whatever terrain is really there (PW.foundations.bedUnderbody - embeds
      // where the land runs close, piers down to it where it falls away).
      const yTop = a.lid, yBot = yTop + 8;
      const halfSpan = Math.max(1, (x1 - x0) / 2);
      for (let y = yTop; y <= yBot; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          if (isSolid(c, x, y)) continue;
          if (y <= yTop + 1) {
            // the capping course: the vaults' rim carried across, hazard chevrons and all
            const hazard = y === yTop && ((x + y) >> 1 & 1) === 0;
            solid(c, x, y, M.STEEL, hazard ? HAZARD : [40, 40, 44], ROLE.CRADLE);
            continue;
          }
          // 1 against a bed, 0 midway between them: the finish radiates outward from the cores.
          const t = 1 - Math.min(x - x0, x1 - x) / halfSpan;
          if (y === yTop + 6 && (x - x0) % 3 !== 2) {
            solid(c, x, y, M.FOUNDATION, (x & 15) === 8 ? WHITE_DIM : INK, ROLE.VAULT);
            continue;
          }
          const course = (y - yTop) % 8 === 0, seam = ((x - x0) % 14) === 0;
          const bolt = course && seam, tip = (y - yTop) % 8 === 1 && seam;
          const rough = grain(x, y) < 3 + (1 - t) * 5;
          const color = bolt ? PLATE_LIT
            : tip ? [20, 22, 26]
            : course && t > 0.35 ? [64, 67, 73]
            : seam && t > 0.35 ? [78, 81, 87]
            : mix(tone([96, 100, 106], rough ? 0.88 : 1), [92, 86, 72], (1 - t) * 0.45);
          solid(c, x, y, M.FOUNDATION, color, ROLE.VAULT);
        }
      }
    }
    // (the roots under each bed are world-side work - the canvas ends at the bed's underside;
    // see PW.foundations.coreRoots, called on placement and on growth)
  }

  PW.buildingKit = { SIZE_STEPS, STEP,
    S, STYLES, ROLE, CORE_COLOR, CORE_SHADE, BEACON, SCREEN, GLASS_DARK, GLASS_SIDE, SHINE,
    tone, mix, pack, grain, clamp255,
    createCanvas, inside, solid, solidIfEmpty, clear, back, backIfEmpty, deco, isSolid, rect, bitmap,
    wallColor, slabColor, backWallColor, backWindow, FURNITURE, ceilingLamp, bakeLights, undercroft, core, coreColumn, coreUnit, corePillars, spine, facade, CORE_TIERS,
    VAULT, VAULT_DEPTH, CORE_HOT, V, Vr,
  };
})();
