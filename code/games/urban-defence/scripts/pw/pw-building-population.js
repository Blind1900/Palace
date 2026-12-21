'use strict';
// Population towers at native scale: storeys, walls, slabs, switchback stairs, doors, side and back
// windows, furniture, ceiling lamps, guard slots, the top-floor control panel and buried cores.
(function () {
  const PW = window.PW;
  const { M } = PW;
  const K = PW.buildingKit;
  const { S, STYLES, ROLE, tone, mix } = K;

  const POPULATION_VARIANTS = ['slab', 'setback', 'offset', 'tapered', 'crown', 'spire', 'needle'];
  const stepValue = (pairs, t) => { let v = 0; for (const [at, value] of pairs) if (t >= at) v = value; return v; };
  function insetFor(variant, t, maxIn) {
    if (variant === 'setback') return Math.round(maxIn * stepValue([[0.45, 0.3], [0.68, 0.6], [0.86, 0.85]], t));
    if (variant === 'tapered') return Math.round(maxIn * 0.75 * t);
    if (variant === 'crown') return Math.round(maxIn * stepValue([[0.8, 0.25], [0.87, 0.5], [0.93, 0.8]], t));
    if (variant === 'spire') return t < 0.68 ? 0 : t < 0.8 ? Math.round(maxIn * 0.3) : Math.round(maxIn * (0.3 + 0.7 * (t - 0.8) / 0.2));
    if (variant === 'needle') return t <= 0.1 ? 0 : Math.round(maxIn * Math.pow((t - 0.1) / 0.9, 1.6));
    return 0;
  }
  // Same storey count rule as the lab: towers are 15-20 trooper heights tall (levels 1-7).
  function populationStoreys(level) {
    if (K.SIZE_STEPS()) return K.STEP.at(K.STEP.towerStoreys, level);   // (the user's 12-21 ladder: 6 -> 22 storeys over seven levels)
    return Math.max(6, Math.min(13, Math.floor(S.TROOPER * (15 + 5 * (level - 1) / 6) / S.FLOOR)));
  }
  function populationCores(level) { return Math.min(5, 2 + Math.floor((level - 1) / 2)); }

  const BAND = S.STAIR_RUN + 2 * S.LANDING;          // stair band width
  const INTERIOR_MIN = BAND + 40;                    // room beside the stairs

  // facing +1 is the design as drawn in the style lab (front to the right); facing -1 mirrors every
  // asymmetric part of it (offset block, stair flights, panel, furniture, crown and plant room) for
  // buildings that face left. Everything is drawn in canvas coordinates, so the light still comes
  // from the upper left like the rest of the world.
  function populationTower(options) {
    const style = options.style, level = options.level || 3, variant = options.variant || 'slab';
    const seed = options.seed || 1;
    const facing = options.facing || 1;
    const random = PW.createRandom(seed);
    const P = STYLES[style];
    // The storeys can be set directly (the growth system's skyline curve spreads wider than the
    // town generator's); left unset, the town curve holds.
    const storeys = options.storeys || populationStoreys(level);
    const soldiers = K.SIZE_STEPS() ? K.STEP.at(K.STEP.towerSlots, level) : 2 + Math.floor(level / 2);   // (the body's width climbs with the level too)
    // (options.widen: the share of the widening past level 1's interior the body takes - the growth
    // engine's half, the user's 12-14 'wider, but less than before'; unset, all of it)
    const full = Math.max(INTERIOR_MIN, soldiers * S.SLOT + BAND * 0.6 | 0);
    const base = Math.max(INTERIOR_MIN, 2 * S.SLOT + BAND * 0.6 | 0);
    const interior = options.widen === undefined ? full : base + Math.round((full - base) * options.widen);
    // (the compact pass: the variant allowances trimmed ~15% with the rest of the footprint)
    const extra = { slab: 0, crown: 0, setback: 26, tapered: 26, spire: 26, needle: 26, offset: 48 }[variant] || 0;
    const bodyWidth = interior + 2 * S.WALL + extra;
    // (N121: the ground storey a gate hall as tall as the road tunnels - the floors above it raised)
    const raise = PW.NO_UNDERCROFT || PW.NO_HALL_RAISE ? 0 : S.HALL_RAISE;
    const bodyHeight = storeys * S.FLOOR + S.SLAB + raise;
    const modern = style === 'modern';
    const crownLength = Math.min(150, Math.max(modern ? 72 : 54, Math.round(bodyHeight * (modern ? 0.32 : 0.28))));
    const margin = 20, coreDepth = K.VAULT_DEPTH + 3;
    const width = bodyWidth + margin * 2;
    const height = bodyHeight + crownLength + 44 + coreDepth;
    const ground = height - coreDepth - 1;
    const c = K.createCanvas(width, height, ground);
    c.meta = { type: 'population', style, level, variant, storeys, bodyWidth, margin, crownLength, seed, facing, hallRaise: raise };
    const floorRow = (k) => ground - k * S.FLOOR - (k > 0 ? raise : 0);
    const maxIn = Math.max(0, Math.floor((bodyWidth - (INTERIOR_MIN + 2 * S.WALL)) / 2));
    // Mirror a column about the body's centre line (identity when facing right).
    const mx = (x) => facing > 0 ? x : 2 * margin + bodyWidth - 1 - x;

    // Storey outlines.
    const spans = [];
    for (let k = 0; k < storeys; k += 1) {
      const t = (k + 0.5) / storeys;
      let left = margin, right = margin + bodyWidth - 1;
      if (variant === 'offset') {
        if (t >= 0.45) right = left + INTERIOR_MIN + 2 * S.WALL + 4;
      } else {
        const inset = insetFor(variant, t, maxIn);
        left += inset; right -= inset;
      }
      const wall = storeys >= 9 && k >= Math.ceil(storeys / 2) ? S.WALL_UPPER : S.WALL;
      spans.push({ k, left, right, wall });
    }
    // Stair band fits inside every storey that has a flight (laid out facing right, then mirrored).
    const narrowest = spans.reduce((best, s) => s.right - s.left < best.right - best.left ? s : best, spans[0]);
    // (three layers: the SPINE takes the centre, so the drawn flights move aside - flush inside the
    // narrowest span, as the offset variant always stood - and are never cut by the shaft)
    let bandLeft = variant === 'offset' || PW.BACK_GRID ? narrowest.left + S.WALL + 6 : Math.round((narrowest.left + narrowest.right) / 2 - BAND / 2);
    if (variant === 'offset') bandLeft = spans[0].left + S.WALL + 6;
    // A centred position, mirror-exact (rounding the same way on both sides).
    const midX = (left, right) => mx(Math.round((mx(left) + mx(right)) / 2));
    if (facing < 0) {
      for (const span of spans) [span.left, span.right] = [mx(span.right), mx(span.left)];
      bandLeft = mx(bandLeft + BAND - 1);
    }

    const lit = spans.map((span) => (PW.hash2(seed, span.k) & 3) !== 0);
    // Back walls, windows, furniture, lamps.
    for (const span of spans) {
      const fRow = floorRow(span.k), top = floorRow(span.k + 1) + S.SLAB;
      const innerLeft = span.left + span.wall, innerRight = span.right - span.wall;
      K.rect(c, innerLeft, top, innerRight, fRow - 1, (x, y) =>
        K.back(c, x, y, K.backWallColor(style, x, y, fRow - 1 - y, innerLeft, innerRight)));
      // Back windows on a regular grid centred in the room.
      const pitch = style === 'asian' ? 32 : style === 'gothic' ? 26 : 22;
      const usable = innerRight - innerLeft - 8;
      const count = Math.max(1, Math.floor(usable / pitch));
      const start = innerLeft + 4 + Math.floor((usable - (count - 1) * pitch - 14) / 2);
      for (let i = 0; i < count; i += 1) {
        const wx = start + i * pitch;
        K.backWindow(c, style, wx, fRow, lit[span.k] && (PW.hash2(wx, span.k + seed) % 5) !== 0);
        c.windows.push({ x: wx, y: fRow - 20, storey: span.k });
      }
      // Ceiling lamps.
      if (lit[span.k]) for (let x = innerLeft + 18; x < innerRight - 10; x += 46) K.ceilingLamp(c, style, x, top);
    }

    // Floor slabs and the roof.
    for (let k = 1; k <= storeys; k += 1) {
      const below = spans[k - 1];
      for (let row = 0; row < S.SLAB; row += 1) {
        for (let x = below.left; x <= below.right; x += 1) {
          const y = floorRow(k) + row;
          K.solid(c, x, y, k === storeys ? M.CONCRETE : M.CONCRETE, K.slabColor(style, row, x, y), k === storeys ? ROLE.ROOF : ROLE.SLAB);
        }
      }
    }
    // Side walls with doors and windows.
    for (const span of spans) {
      const fRow = floorRow(span.k), topRow = floorRow(span.k + 1);
      for (const side of [-1, 1]) {
        const outer = side < 0 ? span.left : span.right;
        for (let d = 0; d < span.wall; d += 1) {
          const x = outer - side * d;
          for (let y = topRow; y < fRow; y += 1) {
            const rise = fRow - 1 - y;
            K.solid(c, x, y, P.wallMat, K.wallColor(style, d, span.wall, rise, x, y), ROLE.WALL);
          }
        }
        if (span.k === 0) {
          // Ground-floor doors on both sides: the street runs through the building.
          for (let d = 0; d < span.wall; d += 1) {
            const x = outer - side * d;
            for (let y = fRow - S.DOOR_H; y < fRow; y += 1) {
              K.clear(c, x, y);
              K.back(c, x, y, tone(P.frame, 0.3));
            }
            K.solid(c, x, fRow - S.DOOR_H - 1, P.wallMat, P.ornament, ROLE.WALL);
          }
          c.doors.push({ x: side < 0 ? span.left : span.right, side, top: fRow - S.DOOR_H, bottom: fRow - 1 });
        } else {
          // Side window through the wall thickness. The band obeys the man (PS's re-measure,
          // 2026-12-06: the old probe read the record's centre row, and the build always let a
          // standing man fire out - the real spec is the SHRINK's): at the game scale with the
          // shrink (PW.uci present) the band is heights 4-9 over the feet row - rows fRow-20 to
          // fRow-10 on this grid - bottom one under the shrunk muzzle (5), top over the shrunk
          // eye (6); before the shrink, and always at scale 1, the 12-29 it always had.
          const shrunk = ((PW.SCALE && PW.SCALE.k) || 1) > 1 && PW.uci;
          const winTop = fRow - (shrunk ? 20 : 29), winBottom = fRow - (shrunk ? 10 : 12);
          for (let d = 0; d < span.wall; d += 1) {
            const x = outer - side * d;
            for (let y = winTop; y <= winBottom; y += 1) {
              const shine = y < winTop + 3 && d === 0;
              const glass = lit[span.k] ? mix(K.GLASS_SIDE, P.lamp, 0.42) : K.GLASS_SIDE;
              K.solid(c, x, y, M.GLASS, shine ? K.SHINE : tone(glass, 1 - d * 0.04), ROLE.GLASS);
            }
            K.solid(c, x, winTop - 1, P.wallMat, P.ornament, ROLE.WALL);
            K.solid(c, x, winBottom + 1, P.wallMat, tone(P.ornament, 0.75), ROLE.WALL);
          }
        }
      }
    }

    // N121: the tall gate hall's columns - square piers of the frame standing floor to first slab at
    // a third and two thirds of the hall (clear of the ladder and the core), carrying the tower over
    // the hall (its side walls are opened by the doors at the foot; the stair that tied the storeys
    // is a ladder now). The undercroft marks them gate piers: its own side's hulls pass them.
    if (raise) {
      // (laid out facing right, then mirrored - a left-facing tower is the right-facing one's mirror)
      const hall = spans[0];
      const hL = facing > 0 ? hall.left : mx(hall.right), hR = facing > 0 ? hall.right : mx(hall.left);
      const inL = hL + hall.wall, inR = hR - hall.wall;
      const bL = facing > 0 ? bandLeft : mx(bandLeft) - (BAND - 1);
      const coreX = margin + Math.round(bodyWidth / 2);
      for (const f of [1 / 3, 2 / 3]) {
        let px = Math.round(inL + (inR - inL) * f);
        // (clear of the ladder's band and the core under the middle)
        const band = [bL, bL + S.LANDING + S.STAIR_RUN + S.LANDING];
        if (px > band[0] - 6 && px < band[1] + 6) px = f < 0.5 ? band[0] - 8 : band[1] + 8;
        if (Math.abs(px - coreX) < 14) px += px < coreX ? -14 : 14;
        if (px < inL + 4 || px > inR - 7) continue;
        for (let y = floorRow(1) + S.SLAB; y < floorRow(0); y += 1) {
          for (let d = 0; d < 4; d += 1) K.solid(c, mx(px + d), y, M.CONCRETE, tone(P.frame, d === 0 ? 1.1 : d === 3 ? 0.75 : 0.92), ROLE.FRAME);
        }
      }
    }
    // Switchback stairs (one-way platforms) and stairwell openings in the slab above.
    // (three layers, the user's 12-12 rule: NO STAIRS under the flag - no flights, no ladders,
    // no records; the lift is the only way between floors. The roof drain keeps its place.)
    if (!PW.BACK_GRID) for (let k = 0; k < storeys - 1; k += 1) {
      const dir = (k % 2 === 0 ? 1 : -1) * facing;
      const fRow = floorRow(k);
      const flightStart = dir > 0 ? bandLeft + S.LANDING : bandLeft + S.LANDING + S.STAIR_RUN - 1;
      // (N121: up out of the tall gate hall by a ladder on its back wall, through a hatch in the
      // first floor's slab - a flight would have to run two and a half times as far)
      if (k === 0 && raise) {
        const lx = dir > 0 ? flightStart + 4 : flightStart - 4, upper = floorRow(1);
        const rail = tone(P.ornament, 0.62), rung = tone(P.ornament, 0.82);
        for (let y = upper; y < fRow; y += 1) {
          K.back(c, lx - 2, y, rail); K.back(c, lx + 2, y, rail);
          if ((fRow - y) % 4 === 0) for (let x = lx - 1; x <= lx + 1; x += 1) K.back(c, x, y, rung);
        }
        // (item 10: the hatch a man climbs through - at least 3 cells at the build scale, PS's ask)
        for (let x = lx - K.Vr(3); x <= lx + K.Vr(3); x += 1) {
          for (let row = 0; row < S.SLAB; row += 1) {
            const i = (upper + row) * c.width + x;
            if (c.role[i] === ROLE.SLAB) { c.mat[i] = M.PLATFORM; c.paint[i] = K.pack(tone(K.slabColor(style, row, x, upper + row), 0.86)); }
          }
        }
        (c.ladders = c.ladders || []).push({ x0: lx - 1, x1: lx + 1, y0: upper - 2, y1: fRow - 1 });
        c.stairs.push({ storey: 0, dir, from: lx, to: lx, floorRow: fRow, upperRow: upper, ladder: true });
        continue;
      }
      const steps = S.STAIR_RUN / S.STEP;
      const stairColor = tone(P.frame, 0.78);
      for (let i = 0; i < steps; i += 1) {
        const surface = fRow - S.STEP * (i + 1);
        for (let j = 0; j < S.STEP; j += 1) {
          const x = flightStart + dir * (i * S.STEP + j);
          for (let y = surface; y < Math.min(fRow, surface + S.STEP + S.STAIR_THICK); y += 1) {
            const nose = y === surface;
            K.solid(c, x, y, M.PLATFORM, nose ? tone(P.ornament, 0.85) : tone(stairColor, y > surface + S.STEP ? 0.82 : 1), ROLE.STAIR);
          }
        }
        // Handrail on the back wall above the nosing line.
        for (let j = 0; j < S.STEP; j += 1) {
          const x = flightStart + dir * (i * S.STEP + j);
          K.back(c, x, surface - 12 + Math.round(j * 0), tone(P.ornament, 0.7));
          if (j === 0 && i % 2 === 0) for (let y = surface - 11; y < surface; y += 1) K.back(c, x, y, tone(P.ornament, 0.5));
        }
      }
      // Slab above the flight becomes a one-way platform so climbers pass up through it.
      const upper = floorRow(k + 1);
      const lo = Math.min(flightStart, flightStart + dir * (S.STAIR_RUN - 1)) - 2;
      const hi = Math.max(flightStart, flightStart + dir * (S.STAIR_RUN - 1)) + 2;
      for (let x = lo; x <= hi; x += 1) {
        for (let row = 0; row < S.SLAB; row += 1) {
          const i = (upper + row) * c.width + x;
          if (c.role[i] === ROLE.SLAB) { c.mat[i] = M.PLATFORM; c.paint[i] = K.pack(tone(K.slabColor(style, row, x, upper + row), 0.86)); }
        }
      }
      c.stairs.push({ storey: k, dir, from: flightStart, to: flightStart + dir * (S.STAIR_RUN - 1), floorRow: fRow, upperRow: upper });
    }
    // N64: the stair chain reaches the roof as a grated drain hatch, continuing the switchback
    // where the next flight would run. The cells STAY roof concrete - the grate is paint and a
    // HATCH flag set at stamp time - so collapse breaks the roof exactly as before, while the
    // physics track's water rule (through platforms and hatch-flagged structure) drains the
    // roof down the stairwell level by level.
    {
      const k = storeys - 1;
      const dir = (k % 2 === 0 ? 1 : -1) * facing;
      const flightStart = dir > 0 ? bandLeft + S.LANDING : bandLeft + S.LANDING + S.STAIR_RUN - 1;
      const lo = Math.min(flightStart, flightStart + dir * (S.STAIR_RUN - 1)) - 2;
      const hi = Math.max(flightStart, flightStart + dir * (S.STAIR_RUN - 1)) + 2;
      const roofRow = floorRow(storeys);
      const mid = (lo + hi) / 2;
      for (let x = lo; x <= hi; x += 1) {
        // (slit pattern about the band's centre, so a mirrored building grates the same)
        const slit = Math.abs(x - mid) % 4 < 2;
        for (let row = 0; row < S.SLAB; row += 1) {
          const i = (roofRow + row) * c.width + x;
          if (c.role[i] === ROLE.ROOF) c.paint[i] = K.pack(tone(K.slabColor(style, row, x, roofRow + row), slit ? 0.55 : 0.95));
        }
      }
      // The span reaches 6 raw rows up through the roof covering: a style's coping or ridge
      // courses laid over the slab (the ornaments pass draws them later) are part of the
      // drain, or water would stand on them and never reach the grate (PS's seed-7 catch).
      // Open air in the reach is never flagged - the stamp and the repair only flag solid
      // cells. NOT deeper: flags clear through the crown's full coping let the air's flow
      // out the stairwell too, and the crews' work gas left by the drain instead of the
      // vents (pw-repair's N98 puffs read 0). The scupper channel below keeps the sky
      // open over the span instead.
      c.hatches.push({ x0: lo, x1: hi, y0: roofRow - 6, y1: roofRow + S.SLAB - 1 });
    }

    // Furniture, guard slots and the control panel (top accessible floor).
    const bandLo = bandLeft - 2, bandHi = bandLeft + BAND + 2;
    const furnitureSets = [['bed', 'plant', 'shelf'], ['sofa', 'tv', 'lampStand'], ['table', 'chair', 'kitchen'], ['shelf', 'bed', 'plant'],
      ['sofa', 'table', 'plant'], ['kitchen', 'table', 'chair']];
    const widths = { bed: 31, sofa: 27, table: 23, chair: 9, shelf: 17, plant: 12, tv: 19, lampStand: 6, kitchen: 33 };
    for (const span of spans) {
      const fRow = floorRow(span.k);
      const innerLeft = span.left + span.wall + 3, innerRight = span.right - span.wall - 3;
      const set = furnitureSets[(PW.hash2(seed, span.k + 11) % furnitureSets.length)];
      const free = [[innerLeft, Math.min(innerRight, bandLo)], [Math.max(innerLeft, bandHi), innerRight]].filter(([a, b]) => b - a > 12);
      // Rooms are furnished from the front: left to right, or right to left when mirrored.
      const rooms = facing > 0 ? free : free.slice().reverse();
      let item = 0;
      for (const [a, b] of rooms) {
        let lead = facing > 0 ? a + 4 : b - 4;
        while (item < set.length * 2) {
          const name = set[item % set.length], w = widths[name];
          const x = facing > 0 ? lead : lead - w;
          if (facing > 0 ? x + w >= b - 2 : x <= a + 2) break;
          K.FURNITURE[name](c, x, fRow, P, ((item & 1) === 1) !== (facing < 0));
          lead += facing * (w + 6 + (PW.hash2(mx(x), fRow) % 8));
          item += 1;
        }
      }
      // Guard positions: evenly along the free floor, away from the stairs.
      const perFloor = Math.min(soldiers, Math.max(1, Math.floor((innerRight - innerLeft - BAND) / S.SLOT)));
      let placed = 0;
      for (const [a, b] of rooms) {
        for (let k = 0; facing > 0 ? a + 12 + k * S.SLOT < b - 10 : b - 12 - k * S.SLOT > a + 10; k += 1) {
          if (placed >= perFloor) break;
          c.slots.push({ x: facing > 0 ? a + 12 + k * S.SLOT : b - 12 - k * S.SLOT, y: fRow, storey: span.k, facing: (placed % 2 ? -1 : 1) * facing });
          placed += 1;
        }
      }
    }
    const topSpan = spans[storeys - 1];
    const panelX = facing > 0 ? topSpan.left + topSpan.wall + 6 : topSpan.right - topSpan.wall - 6 - 17;
    drawPanel(c, style, panelX, floorRow(storeys - 1));
    c.panels.push({ x: panelX + 9, y: floorRow(storeys - 1), storey: storeys - 1 });

    // Roof ornaments, the crown and rooftop devices.
    const roofs = [];
    for (let k = 1; k <= storeys; k += 1) {
      const below = spans[k - 1], above = spans[k];
      const row = floorRow(k);
      if (!above) { roofs.push({ left: below.left, right: below.right, y: row, top: true }); continue; }
      if (above.left > below.left) roofs.push({ left: below.left, right: above.left - 1, y: row, top: false, side: -1 });
      if (above.right < below.right) roofs.push({ left: above.right + 1, right: below.right, y: row, top: false, side: 1 });
    }
    c.roofs = roofs;
    if (PW.buildingOrnaments) {
      PW.buildingOrnaments.roof(c, style, spans, roofs, floorRow, random, facing);
      const top = roofs.find((roof) => roof.top);
      const crown = options.crown ?? PW.buildingOrnaments.crownFor(style, `population|${variant}|${seed}`);
      PW.buildingOrnaments.crown(c, style, crown, midX(top.left, top.right), top.y - 1, crownLength, random, facing);
      if (level >= 3) PW.buildingOrnaments.devices(c, style, roofs, ['interceptor', 'turret'], options.deviceFacing ?? (options.facing || 1), random);
    }
    // The parapet breaks over the drain: a scupper SLOT open to the sky over the middle of
    // the hatch span, everything above the flagged curb cut away there. The compact crown's
    // merlons otherwise roofed the drain over - rain on the roof found only the crenels
    // (pw-physics 9's pour, 14 cells where it wanted 25) - and flagging the merlons deep
    // enough to drain them let the air's flow out the stairwell and stole the vents' gas
    // (pw-repair's N98 puffs). A slot, not the whole span: cut full-width, the crown mass
    // that corrals the crews' gas by the vents went with it and the puffs scattered - the
    // middle half gives the pour its 25+ cells and keeps the battlements either side.
    for (const h of c.hatches) {
      const mid = (h.x0 + h.x1) >> 1, arm = Math.max(10, Math.round((h.x1 - h.x0) * 0.28));
      const yTop = Math.max(0, h.y0 - crownLength - 10);
      for (let y = h.y0 - 1; y >= yTop; y -= 1) {
        for (let x = mid - arm; x <= mid + arm; x += 1) {
          const i = y * c.width + x;
          c.mat[i] = 0; c.role[i] = 0; c.paint[i] = 0;
          if (c.back) c.back[i] = 0;
        }
      }
      // ...and nothing left ADRIFT over the channel: the cut can take an ornament's legs -
      // the asian crown's mast stood square on the band and 64 steel cells floated for
      // pw-slopes' nothing-floats - so whatever the cut disconnected is taken down with it:
      // a bounded flood from the curb row and the window's edges, the stragglers cleared.
      {
        const bx0 = Math.max(0, h.x0 - 30), bx1 = Math.min(c.width - 1, h.x1 + 30), yBot = h.y0;
        const wN = bx1 - bx0 + 1, hN = yBot - yTop + 1;
        const ok = new Uint8Array(wN * hN);
        const stack = [];
        const seed = (x, y) => { const i = (y - yTop) * wN + (x - bx0); if (!ok[i] && c.mat[y * c.width + x]) { ok[i] = 1; stack.push(x, y); } };
        for (let x = bx0; x <= bx1; x += 1) seed(x, yBot);
        for (let y = yTop; y <= yBot; y += 1) { seed(bx0, y); seed(bx1, y); }
        while (stack.length) {
          const y = stack.pop(), x = stack.pop();
          for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx, ny = y + dy;
            if (nx < bx0 || nx > bx1 || ny < yTop || ny > yBot) continue;
            seed(nx, ny);
          }
        }
        for (let y = yTop; y < yBot; y += 1) for (let x = bx0 + 1; x < bx1; x += 1) {
          const i = y * c.width + x;
          if (c.mat[i] && !ok[(y - yTop) * wN + (x - bx0)]) { c.mat[i] = 0; c.role[i] = 0; c.paint[i] = 0; if (c.back) c.back[i] = 0; }
        }
      }
    }

    // The cores, each in its vault under the ground floor, spread along it. N33/N35: a
    // capital's seat sets its MAIN core (the largest tier) in the centre vault; a ring
    // tower's centre is a DESCENDANT; and the flanking cores a level-up widens the
    // building with are SUBS, the smallest - the three sizes in order wherever placed.
    const coreCount = populationCores(level);
    const reach = (K.CORE_TIERS ? K.CORE_TIERS.main.half : K.VAULT.half) + K.VAULT.wall;
    const centre = Math.round((coreCount - 1) / 2);
    for (let i = 0; i < coreCount; i += 1) {
      const cx = Math.round(margin + reach + (bodyWidth - 1 - 2 * reach) * (coreCount === 1 ? 0.5 : i / (coreCount - 1)));
      const tier = i === centre ? (options.mainCore ? 'main' : 'descendant') : 'sub';
      K.core(c, mx(cx), ground, { tier });
    }
    K.corePillars(c, style);
    if (!PW.NO_UNDERCROFT) K.undercroft(c, style, margin, margin + bodyWidth - 1);   // N3 vehicle rule: the ground storey is a drive-through
    // (three layers: the SPINE over the centre - the shaft, the emitter and the vent; the lift)
    if (PW.BACK_GRID) K.spine(c, style, Math.round(margin + bodyWidth / 2), floorRow(storeys), ground);
    K.bakeLights(c, style);
    c.floors = spans.map((span) => ({ storey: span.k, y: floorRow(span.k), left: span.left + span.wall, right: span.right - span.wall }));
    c.body = { left: margin, right: margin + bodyWidth - 1, top: floorRow(storeys), bottom: ground - 1 };
    if (PW.BACK_GRID) K.facade(c, style);   // (three layers, stage 5: the street-facing coat)
    return c;
  }

  // Hackable control panel: a console with a lit screen on the back wall.
  function drawPanel(c, style, x, floor) {
    const P = STYLES[style];
    K.rect(c, x, floor - 16, x + 17, floor - 1, (gx, gy) => {
      const dx = gx - x, dy = floor - 1 - gy;
      if (dy < 9) K.back(c, gx, gy, dx === 0 || dx === 17 ? [50, 54, 58] : dy === 8 ? tone(P.ornament, 0.9) : [70, 76, 82]);
      else if (dx > 1 && dx < 16) K.back(c, gx, gy, dy === 15 || dx === 2 || dx === 15 ? [40, 44, 48] : (dx + dy) % 6 === 0 ? [210, 255, 220] : K.SCREEN);
    });
    K.back(c, x + 4, floor - 4, K.BEACON); K.back(c, x + 5, floor - 4, K.BEACON);
    c.lamps.push({ x: x + 9, y: floor - 12, radius: 14, strength: 0.25 });
  }

  PW.buildingTypes = PW.buildingTypes || {};
  PW.buildingTypes.population = populationTower;
  PW.POPULATION_VARIANTS = POPULATION_VARIANTS;
  PW.buildingPanel = drawPanel;
  PW.populationStoreys = populationStoreys;
})();
