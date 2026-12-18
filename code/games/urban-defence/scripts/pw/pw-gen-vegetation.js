'use strict';
// Vegetation drawn cell by cell into the deco layer: branching broadleaf trees, conifers, birches,
// bushes, dead trees, reeds, boulders, grass tufts and flowers. Deco never blocks units.
//
// Every plant is generated against the ground it stands on: a generator gets ground(dx), the row
// of the surface at each column relative to the anchor (positive = lower), so roots reach down a
// slope, bushes hug it, boulders settle into it and reeds rise from the lake bed. Stamping never
// draws over solid cells, so nothing floats above the terrain or covers it.
(function () {
  const PW = window.PW;
  const { M, ID_MASK } = PW;
  // (the game's scale for the plants' physics - pw-core's PW.SCALE: every length and speed in cells
  // is today's over k, sc a float, sci whole cells never under 1; k = 1 as before. A plant's size is
  // in today's cells at any scale - it is drawn at today's detail and reduced - so what is reckoned
  // from it as a length is over k here; a girth, measured in the world's cells, is a length already)
  const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);

  const rgb = (r, g, b) => PW.abgr(r, g, b);
  const LEAF = { deep: [26, 46, 28], shadow: [36, 64, 34], base: [52, 90, 44], light: [74, 118, 56], high: [98, 142, 70] };
  const NEEDLE = { deep: [20, 40, 32], shadow: [28, 54, 40], base: [40, 76, 52], light: [58, 100, 64], high: [80, 124, 78] };
  const BIRCH_LEAF = { deep: [42, 66, 30], shadow: [58, 88, 38], base: [80, 116, 48], light: [104, 140, 60], high: [128, 164, 74] };
  const BARK = { dark: [44, 34, 26], base: [70, 53, 38], light: [94, 72, 51] };
  const DEAD_BARK = { dark: [52, 46, 42], base: [84, 76, 68], light: [112, 102, 92] };
  const BIRCH_FOOT = { dark: [36, 34, 32], base: [92, 88, 82], light: [132, 128, 120] };
  const shadeColor = (rgbArray, k) => rgb(Math.min(255, rgbArray[0] * k | 0), Math.min(255, rgbArray[1] * k | 0), Math.min(255, rgbArray[2] * k | 0));
  const mixRGB = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // ---- Ground under a plant ------------------------------------------------------------------------
  const FLAT = Object.assign(() => 0, { surface: () => 0 });
  const MIN_COVER_ROCKS = 4;   // trooper-sized rocks the wild land always holds
  const MIN_TREES = 20;        // and trees
  // Reads the terrain around column x relative to the anchor row and remembers every value it was
  // asked for, so the exact same plant can be regenerated later (to fell it after a blast).
  function makeGround(world, x, row, wet) {
    const beds = new Map(), tops = new Map();
    const read = (dx) => {
      const col = Math.max(0, Math.min(world.width - 1, x + dx));
      const surface = world.groundTop[col];
      beds.set(dx, (wet ? PW.supportBelow(world, col, surface, true) : surface) - row);
      tops.set(dx, surface - row);
    };
    const ground = (dx) => { dx = Math.round(dx); if (!beds.has(dx)) read(dx); return beds.get(dx); };
    ground.surface = (dx) => { dx = Math.round(dx); if (!tops.has(dx)) read(dx); return tops.get(dx); };
    ground.freeze = () => {
      if (!beds.size) return null;
      let p0 = Infinity, p1 = -Infinity;
      for (const dx of beds.keys()) { if (dx < p0) p0 = dx; if (dx > p1) p1 = dx; }
      const bedRows = new Int16Array(p1 - p0 + 1), topRows = new Int16Array(p1 - p0 + 1);
      for (let dx = p0; dx <= p1; dx += 1) { bedRows[dx - p0] = ground(dx); topRows[dx - p0] = ground.surface(dx); }
      return { p0, beds: bedRows, tops: topRows };
    };
    return ground;
  }
  function frozenGround(profile) {
    if (!profile) return FLAT;
    const { p0, beds, tops } = profile;
    const at = (rows, dx) => rows[Math.max(0, Math.min(rows.length - 1, Math.round(dx) - p0))];
    return Object.assign((dx) => at(beds, dx), { surface: (dx) => at(tops, dx) });
  }
  // Deepest drop and highest rise of the ground over [a, b] (cells, never negative).
  function spanDrop(ground, a, b) { let d = 0; for (let dx = Math.floor(a); dx <= b; dx += 1) d = Math.max(d, ground(dx)); return d; }
  function spanRise(ground, a, b) {
    const top = ground.surface || ground;
    let d = 0;
    for (let dx = Math.floor(a); dx <= b; dx += 1) d = Math.max(d, -ground(dx), -top(dx));
    return d;
  }

  // ---- Sprites ---------------------------------------------------------------------------------------
  // A sprite is a small cell buffer with its anchor on the surface cell under the plant's centre.
  // `base` lists the columns (relative to the anchor) that must reach the ground.
  // (wood: which of its cells are wood - trunk, boughs, twigs, stems, a boulder's stone - whatever
  // is later drawn over them: leaves grow in front of their branches, the wood stays behind them)
  function createSprite(width, height) {
    return { width, height, pixels: new Uint32Array(width * height), wood: new Uint8Array(width * height), anchorX: width >> 1, anchorY: height - 1, base: null, trunk: null };
  }
  function put(sprite, x, y, color, wood = false) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= sprite.width || y >= sprite.height) return;
    sprite.pixels[y * sprite.width + x] = color;
    if (wood) sprite.wood[y * sprite.width + x] = 1;
  }
  function get(sprite, x, y) {
    if (x < 0 || y < 0 || x >= sprite.width || y >= sprite.height) return 0;
    return sprite.pixels[y * sprite.width + x];
  }
  // Generators draw on a roomy canvas; trim it to the drawn cells, keeping the anchor in place.
  function trim(sprite) {
    let x0 = sprite.width, y0 = sprite.height, x1 = -1, y1 = -1;
    for (let y = 0; y < sprite.height; y += 1) {
      for (let x = 0; x < sprite.width; x += 1) {
        if (!sprite.pixels[y * sprite.width + x]) continue;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    if (x1 < 0) return sprite;
    const out = createSprite(x1 - x0 + 1, y1 - y0 + 1);
    for (let y = y0; y <= y1; y += 1) {
      out.pixels.set(sprite.pixels.subarray(y * sprite.width + x0, y * sprite.width + x1 + 1), (y - y0) * out.width);
      out.wood.set(sprite.wood.subarray(y * sprite.width + x0, y * sprite.width + x1 + 1), (y - y0) * out.width);
    }
    out.anchorX = sprite.anchorX - x0;
    out.anchorY = sprite.anchorY - y0;
    out.base = sprite.base;
    out.trunk = sprite.trunk;
    return out;
  }
  // Roomy canvas with the anchor at the bottom centre and `below` spare rows for a falling slope.
  function canvasFor(height, widthFactor, heightFactor = 1.45, below = 0) {
    const sprite = createSprite(Math.round(height * widthFactor), Math.round(height * heightFactor) + 4 + below);
    sprite.anchorY = sprite.height - 2 - below;
    return sprite;
  }

  // Tapered limb from (x0,y0) to (x1,y1) with a gentle bend; bark is lit from the upper left.
  function limb(sprite, x0, y0, x1, y1, w0, w1, bark, random, bend = 0) {
    const length = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(2, Math.ceil(length * 1.5));
    const nx = -(y1 - y0) / (length || 1), ny = (x1 - x0) / (length || 1);
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps;
      const curve = Math.sin(t * Math.PI) * bend;
      const cx = x0 + (x1 - x0) * t + nx * curve, cy = y0 + (y1 - y0) * t + ny * curve;
      const r = (w0 + (w1 - w0) * t) / 2;
      for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy += 1) {
        for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx += 1) {
          if (dx * dx + dy * dy > r * r + 0.35) continue;
          const px = Math.round(cx + dx), py = Math.round(cy + dy);
          // Lit side faces the moon (upper left); grooves run along the limb.
          const side = (dx * -0.8 + dy * -0.6) / (r || 1);
          const groove = (PW.hash2(px, Math.round(py / 3)) & 7) === 0;
          const k = side > 0.35 ? 1.18 : side < -0.4 ? 0.72 : 1;
          put(sprite, px, py, groove ? shadeColor(bark.dark, 1) : shadeColor(bark.base, k), true);
        }
      }
    }
  }

  // Leaf mass: union of clumps with clustered texture, lit from the upper left, with gaps.
  function foliage(sprite, clumps, palette, random, options = {}) {
    if (!clumps.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of clumps) {
      x0 = Math.min(x0, c.x - c.r * (c.sx || 1)); x1 = Math.max(x1, c.x + c.r * (c.sx || 1));
      y0 = Math.min(y0, c.y - c.r * (c.sy || 1)); y1 = Math.max(y1, c.y + c.r * (c.sy || 1));
    }
    x0 = Math.floor(x0); y0 = Math.floor(y0);
    const seed = random.int(1, 1e9);
    const cluster = PW.createNoise2D(seed, options.clusterSize || 5);
    const fine = PW.createNoise2D(seed + 7, 2);
    const canopyTop = y0, canopyHeight = Math.max(1, y1 - y0);
    // (each pixel takes the clump it lies deepest in: worked clump by clump over its own box)
    const bw = Math.ceil(x1) - x0 + 1, bh = Math.ceil(y1) - y0 + 1;
    const depth = new Float32Array(bw * bh), owner = new Int32Array(bw * bh).fill(-1);
    clumps.forEach((c, n) => {
      const sx = c.sx || 1, sy = c.sy || 1;
      for (let y = Math.floor(c.y - c.r * sy); y <= c.y + c.r * sy; y += 1) for (let x = Math.floor(c.x - c.r * sx); x <= c.x + c.r * sx; x += 1) {
        const d = Math.hypot((x - c.x) / sx, (y - c.y) / sy) / c.r;
        if (d >= 1) continue;
        const k = (y - y0) * bw + (x - x0);
        if (k >= 0 && k < depth.length && 1 - d > depth[k]) { depth[k] = 1 - d; owner[k] = n; }
      }
    });
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const k = (y - y0) * bw + (x - x0);
        if (owner[k] < 0) continue;
        const best = depth[k], bestClump = clumps[owner[k]];
        const n = cluster(x, y), f = fine(x, y);
        // Ragged edge: leaf clusters push out or pull in the outline.
        if (best + n * 0.32 + f * 0.1 < (options.edge || 0.22)) continue;
        // Small holes inside the canopy let branches and sky show through. (Elsewhere the leaves
        // are in front of the wood they grow on: it stays wood behind them - see createSprite.)
        if (best > 0.25 && n < -0.55 && f < -0.1) continue;
        const ux = (x - bestClump.x) / bestClump.r, uy = (y - bestClump.y) / bestClump.r;
        const light = -ux * 0.55 - uy * 0.85 + n * 0.55 + (1 - (y - canopyTop) / canopyHeight) * 0.35;
        let color;
        if (light > 0.95) color = palette.high;
        else if (light > 0.45) color = palette.light;
        else if (light > -0.2) color = palette.base;
        else if (light > -0.65) color = palette.shadow;
        else color = palette.deep;
        // Single-cell leaf speckles break up flat areas.
        const speck = PW.hash2(x * 3 + seed, y) & 31;
        put(sprite, x, y, speck === 0 ? shadeColor(color, 1.16) : speck === 1 ? shadeColor(color, 0.82) : rgb(color[0], color[1], color[2]));
      }
    }
  }

  // Trunk foot and roots shaped by the ground: a buttress root each side runs down to where the
  // surface really is (longer on the downhill side) and ends in a thin root creeping along it;
  // then every column under the trunk and roots is filled down to the surface, so no light shows
  // under a tree standing on a slope or a hump. Returns the base columns.
  function rootFoot(sprite, cx, baseY, trunkW, ground, bark, random) {
    const half = Math.max(1, Math.round(trunkW / 2));
    let from = -half, to = half;
    for (const s of [-1, 1]) {
      const fall = Math.max(0, ground(s * (half + trunkW)) - ground(0));
      const reach = Math.round(half + trunkW * random.range(0.55, 1.05) + Math.min(trunkW * 0.9, fall * 0.35));
      const ex = s * reach;
      limb(sprite, cx + s * half * 0.35, baseY - trunkW * random.range(0.9, 1.3), cx + ex, baseY + ground(ex) + 1,
        trunkW * 0.6, Math.max(1.6, trunkW * 0.18), bark, random);
      const run = random.int(Math.max(2, Math.round(trunkW * 0.3)), Math.max(3, Math.round(trunkW * 1.1)));
      for (let k = 1; k <= run; k += 1) {
        const dx = ex + s * k;
        put(sprite, cx + dx, baseY + ground(dx) - 1, shadeColor(k > run * 0.6 ? bark.dark : bark.base, 0.92), true);
      }
      if (s < 0) from = Math.min(from, ex - run); else to = Math.max(to, ex + run);
    }
    // Only wood is drawn so far (the crown comes later), so the lowest visible cell above the
    // surface in each column is trunk or root. Where a root runs inside the slope (uphill) the
    // column gets a root lying on the surface instead.
    const reachUp = Math.max(4, Math.round(trunkW * 2.5));
    for (let dx = from; dx <= to; dx += 1) {
      const x = cx + dx, surface = baseY + ground(dx);
      let lowest = -1;
      for (let y = Math.min(sprite.height - 1, surface - 1); y >= Math.max(0, surface - 1 - reachUp); y -= 1) {
        if (get(sprite, x, y)) { lowest = y; break; }
      }
      if (lowest < 0) { put(sprite, x, surface - 1, shadeColor(bark.dark, 0.9), true); put(sprite, x, surface, shadeColor(bark.dark, 0.9), true); continue; }
      for (let y = lowest + 1; y <= surface; y += 1) put(sprite, x, y, shadeColor(y > lowest + 2 ? bark.dark : bark.base, 0.9), true);
    }
    return { from, to };
  }

  // ---- Generators: (random, size, ground) -> sprite --------------------------------------------------
  function broadleaf(random, height, ground = FLAT) {
    const trunkW = Math.max(4, height * random.range(0.055, 0.07));
    const reach = Math.ceil(trunkW * 3.6);
    const sprite = canvasFor(height, 1.9, 1.45, spanDrop(ground, -reach, reach) + 3);
    const base = { x: sprite.anchorX, y: sprite.anchorY };
    const trunkTop = { x: base.x + random.range(-0.06, 0.06) * height, y: base.y - height * random.range(0.42, 0.55) };
    const clumps = [];
    limb(sprite, base.x, base.y, trunkTop.x, trunkTop.y, trunkW, trunkW * 0.62, BARK, random, random.range(-2, 2));
    sprite.base = rootFoot(sprite, base.x, base.y, trunkW, ground, BARK, random);
    sprite.trunk = { dx: trunkTop.x - base.x, dy: trunkTop.y - base.y };
    // It grows as a tree does: the wood first - trunk, boughs, branches, and twigs off the ends of
    // the branches - then the leaves, in clusters along the outer branches and on the twigs, so
    // every leaf grows on wood a few cells from it (a bough that breaks off takes its leaves).
    const leafR = () => height * random.range(0.055, 0.085);
    const leavesAlong = (x0, y0, x1, y1, from) => {
      const len = Math.hypot(x1 - x0, y1 - y0);
      for (let t = from; t <= 1.001; t += Math.max(0.15, height * 0.05 / Math.max(1, len))) {
        const r = leafR();
        clumps.push({ x: x0 + (x1 - x0) * t + random.range(-0.3, 0.3) * r, y: y0 + (y1 - y0) * t - r * 0.35, r, sx: random.range(1.05, 1.3), sy: random.range(0.8, 0.95) });
      }
    };
    function branch(x, y, angle, length, w, depth) {
      const ex = x + Math.cos(angle) * length, ey = y + Math.sin(angle) * length;
      limb(sprite, x, y, ex, ey, w, w * 0.62, BARK, random, random.range(-length * 0.08, length * 0.08));
      if (depth <= 0 || length < height * 0.09) {
        // (twigs off the end, reaching up and out, each with its leaves)
        const twigs = random.int(2, 4);
        for (let i = 0; i < twigs; i += 1) {
          const a = (angle + random.range(-0.9, 0.9)) * 0.75 - Math.PI / 2 * 0.25, tl = height * random.range(0.05, 0.09);
          const tx = ex + Math.cos(a) * tl, ty = ey + Math.sin(a) * tl;
          limb(sprite, ex, ey, tx, ty, Math.max(1.2, w * 0.6), 1, BARK, random);
          const r = leafR();
          clumps.push({ x: tx, y: ty - r * 0.3, r, sx: random.range(1.05, 1.3), sy: random.range(0.8, 0.95) });
        }
        leavesAlong(x, y, ex, ey, 0.35);
        return;
      }
      if (depth === 1) leavesAlong(x, y, ex, ey, 0.6);
      const children = random.int(2, 3);
      for (let i = 0; i < children; i += 1) {
        const spread = random.range(0.25, 0.75) * (i % 2 ? 1 : -1);
        branch(ex, ey, angle + spread + random.range(-0.15, 0.15), length * random.range(0.6, 0.78), w * 0.62, depth - 1);
      }
    }
    const mainBranches = random.int(2, 4);
    for (let i = 0; i < mainBranches; i += 1) {
      const t = mainBranches === 1 ? 0 : i / (mainBranches - 1) - 0.5;
      branch(trunkTop.x, trunkTop.y, -Math.PI / 2 + t * random.range(1.1, 1.6), height * random.range(0.2, 0.28),
        trunkW * 0.62, random.int(2, 3));
    }
    // (a leader shoot carries on up from the top of the trunk, leafed like the rest)
    branch(trunkTop.x, trunkTop.y, -Math.PI / 2 + random.range(-0.15, 0.15), height * random.range(0.16, 0.22), trunkW * 0.5, 1);
    foliage(sprite, clumps, LEAF, random, { clusterSize: Math.max(3, height / 40) });
    return trim(sprite);
  }

  function conifer(random, height, ground = FLAT) {
    const maxHalf = height * random.range(0.2, 0.27);
    const trunkW = Math.max(3, height * 0.04);
    const reach = Math.ceil(trunkW * 3.6);
    const below = spanDrop(ground, -reach, reach) + 3;
    const sprite = createSprite(Math.round(maxHalf * 2.6 + 12), height + 8 + below);
    sprite.anchorY = sprite.height - 2 - below;
    const cx = sprite.anchorX, baseY = sprite.anchorY;
    const topX = cx + random.range(-1, 1);
    limb(sprite, cx, baseY, topX, baseY - height * 0.95, trunkW, 1.5, BARK, random);
    sprite.base = rootFoot(sprite, cx, baseY, trunkW, ground, BARK, random);
    sprite.trunk = { dx: topX - cx, dy: -height * 0.6 };
    const top = baseY - height;
    const skirt = height * random.range(0.12, 0.2);   // bare trunk at the bottom
    const tiers = random.int(7, 12);
    const crown = height - skirt;
    const noise = PW.createNoise1D(random.int(1, 1e9), 3);
    // The wood first: a whorl of branches out of the trunk for each tier, drooping to its tips;
    // then the needles along them.
    const trunkX = (y) => cx + (topX - cx) * (baseY - y) / (height * 0.95);
    const tierOf = [];
    for (let tier = 0; tier < tiers; tier += 1) {
      const t0 = tier / tiers, t1 = (tier + 1.35) / tiers;
      const yTop = top + crown * t0, yBottom = top + crown * Math.min(1, t1);
      const half = maxHalf * Math.pow((tier + 1) / tiers, 0.85) * random.range(0.85, 1.08);
      tierOf.push({ yTop, yBottom, half });
      const from = yTop + (yBottom - yTop) * 0.35;
      for (const s of [-1, 1]) limb(sprite, trunkX(from), from, cx + s * half * 0.88, yBottom - 1, Math.max(1.2, trunkW * 0.22), 1, BARK, random, s * random.range(0.5, 1.5));
    }
    // (the needles grow in front of the branches: the wood stays wood behind them)
    for (let tier = 0; tier < tiers; tier += 1) {
      const { yTop, yBottom, half } = tierOf[tier];
      for (let y = Math.floor(yTop); y <= yBottom; y += 1) {
        const v = (y - yTop) / Math.max(1, yBottom - yTop);
        // Each tier widens downward, with drooping, ragged needle tips.
        const spread = half * (0.25 + 0.75 * v) * (1 + noise(y * 1.7 + tier * 13) * 0.18);
        for (let x = Math.floor(cx - spread); x <= cx + spread; x += 1) {
          const u = (x - cx) / Math.max(1, spread);
          if (Math.abs(u) > 0.92 && (PW.hash2(x, y) & 3) === 0) continue;
          const light = -u * 0.65 - v * 0.9 + 0.45 + ((PW.hash2(x, y) & 15) - 7.5) / 22;
          const color = light > 0.75 ? NEEDLE.high : light > 0.3 ? NEEDLE.light : light > -0.15 ? NEEDLE.base
            : light > -0.55 ? NEEDLE.shadow : NEEDLE.deep;
          put(sprite, x, y, rgb(color[0], color[1], color[2]));
        }
      }
    }
    return trim(sprite);
  }

  function birch(random, height, ground = FLAT) {
    const trunkW = Math.max(3, height * 0.04);
    const reach = Math.ceil(trunkW * 3.6);
    const sprite = canvasFor(height, 1.1, 1.3, spanDrop(ground, -reach, reach) + 3);
    const cx = sprite.anchorX, baseY = sprite.anchorY;
    const lean = random.range(-0.08, 0.08) * height;
    const bark = { dark: [52, 48, 46], base: [196, 192, 178], light: [226, 224, 212] };
    limb(sprite, cx, baseY, cx + lean, baseY - height * 0.9, trunkW, 1.6, bark, random);
    // Birch bark is dark and rough at the foot.
    sprite.base = rootFoot(sprite, cx, baseY, trunkW, ground, BIRCH_FOOT, random);
    sprite.trunk = { dx: lean * 0.6, dy: -height * 0.55 };
    // Dark birch marks.
    for (let y = baseY - 4; y > baseY - height * 0.85; y -= random.int(5, 11)) {
      const t = (baseY - y) / (height * 0.9);
      const x = cx + lean * t;
      put(sprite, x - 1, y, rgb(40, 38, 36), true); put(sprite, x, y, rgb(40, 38, 36), true);
    }
    // Thin branches up and out of the trunk first, then the leaves hanging along them.
    const clumps = [];
    for (let i = 0; i < 9; i += 1) {
      const t = random.range(0.32, 0.9), side = i % 2 ? 1 : -1;
      const fx = cx + lean * t, fy = baseY - height * t;
      const a = -Math.PI / 2 + side * random.range(0.5, 1.1), len = height * random.range(0.1, 0.18);
      const ex = fx + Math.cos(a) * len, ey = fy + Math.sin(a) * len;
      limb(sprite, fx, fy, ex, ey, 1.8, 1, bark, random, side * random.range(0.5, 2));
      for (const along of [0.55, 1]) {
        clumps.push({ x: fx + (ex - fx) * along, y: fy + (ey - fy) * along + height * 0.02, r: height * random.range(0.05, 0.08), sx: 0.9, sy: 1.25 });
      }
    }
    clumps.push({ x: cx + lean * 0.9, y: baseY - height * 0.88, r: height * 0.07, sx: 0.9, sy: 1.25 });
    foliage(sprite, clumps, BIRCH_LEAF, random, { clusterSize: 3.5, edge: 0.28 });
    return trim(sprite);
  }

  // A bush is a leafy mound whose foot follows the ground column by column. On a steep bank it
  // grows narrower and its crown stays rounder (only half of the slope carries into the crown).
  function bush(random, height, ground = FLAT) {
    let half = Math.max(6, Math.round(height * random.range(1.15, 1.55)));
    const steep = Math.abs(ground(half) - ground(-half)) / (2 * half);
    if (steep > 0.5) half = Math.max(6, Math.round(half / (1 + (steep - 0.5) * 1.6)));
    const drop = spanDrop(ground, -half, half), rise = spanRise(ground, -half, half);
    const sprite = createSprite(half * 2 + 3, Math.round(height * 1.3) + rise + drop + 6);
    sprite.anchorX = half + 1;
    sprite.anchorY = sprite.height - 3 - drop;
    const palette = random() < 0.5 ? LEAF : BIRCH_LEAF;
    const seed = random.int(1, 1e9);
    const lobes = PW.createNoise1D(seed, Math.max(3, height * 0.35));
    const cluster = PW.createNoise2D(seed + 3, Math.max(2.5, height / 9));
    for (let dx = -half; dx <= half; dx += 1) {
      const t = dx / half;
      const h = height * Math.pow(Math.max(0, 1 - t * t), 0.6) * (0.8 + 0.28 * lobes(dx + half));
      const surface = sprite.anchorY + ground(dx);
      const crown = sprite.anchorY + Math.round(ground(dx) * 0.5) - h;
      const top = Math.round(Math.min(crown, surface - Math.min(h, 2)));
      if (surface - top < 1) continue;
      for (let y = top; y <= surface; y += 1) {
        const v = (y - top) / Math.max(1, surface - top);   // 0 at the crown, 1 at the ground
        const n = cluster(dx, y);
        if (y - top < 2 && surface - y > 2 && n < -0.15) continue;   // ragged crown edge (never at the foot)
        if (v > 0.15 && v < 0.62 && surface - y > 2 && n < -0.6) continue;   // gaps between leaf clusters
        const light = -t * 0.55 + (0.45 - v) * 1.3 + n * 0.55;
        let color = light > 0.95 ? palette.high : light > 0.45 ? palette.light : light > -0.2 ? palette.base
          : light > -0.65 ? palette.shadow : palette.deep;
        const stem = v > 0.8 && (PW.hash2(dx + seed, y) & 7) === 0;
        if (stem) color = BARK.dark;   // stems at the foot
        const speck = PW.hash2(dx * 3 + seed, y) & 31;
        put(sprite, sprite.anchorX + dx, y, speck === 0 ? shadeColor(color, 1.16) : speck === 1 ? shadeColor(color, 0.82) : rgb(color[0], color[1], color[2]), stem);
      }
    }
    sprite.base = { from: -half, to: half };
    return trim(sprite);
  }

  function deadTree(random, height, ground = FLAT) {
    const trunkW = Math.max(3, height * 0.05);
    const reach = Math.ceil(trunkW * 3.6);
    const sprite = canvasFor(height, 1.4, 1.1, spanDrop(ground, -reach, reach) + 3);
    const base = { x: sprite.anchorX, y: sprite.anchorY };
    const top = { x: base.x + random.range(-0.1, 0.1) * height, y: base.y - height * 0.6 };
    limb(sprite, base.x, base.y, top.x, top.y, trunkW, trunkW * 0.5, DEAD_BARK, random, random.range(-3, 3));
    sprite.base = rootFoot(sprite, base.x, base.y, trunkW, ground, DEAD_BARK, random);
    sprite.trunk = { dx: (top.x - base.x) * 0.8, dy: (top.y - base.y) * 0.8 };
    function branch(x, y, angle, length, w, depth) {
      const ex = x + Math.cos(angle) * length, ey = y + Math.sin(angle) * length;
      limb(sprite, x, y, ex, ey, w, Math.max(1, w * 0.55), DEAD_BARK, random, random.range(-2, 2));
      if (depth <= 0) return;
      for (let i = 0; i < 2; i += 1) branch(ex, ey, angle + random.range(0.2, 0.7) * (i ? 1 : -1), length * 0.66, Math.max(1, w * 0.6), depth - 1);
    }
    for (let i = 0; i < 3; i += 1) branch(top.x, top.y, -Math.PI / 2 + (i - 1) * random.range(0.4, 0.8), height * 0.25, trunkW * 0.55, 2);
    return trim(sprite);
  }

  // A boulder is a lumpy dome that settles along the slope (it tilts with most of it) and is
  // partly sunk; where the ground still falls away under its downhill edge, its shadowed foot
  // continues down to the surface. options: { dark (tone), moss (false in caves), palette }.
  const ROCK = [[138, 130, 118], [112, 104, 94], [90, 84, 76], [66, 61, 56]];
  function boulder(random, size, ground = FLAT, options = {}) {
    const half = Math.max(3, Math.round(size * random.range(0.7, 0.95)));
    const height = Math.max(3, Math.round(size));
    const sink = Math.round(height * random.range(0.1, 0.2));
    const drop = spanDrop(ground, -half, half), rise = spanRise(ground, -half, half);
    const sprite = createSprite(half * 2 + 3, height + sink + drop + rise + 8);
    sprite.anchorX = half + 1;
    sprite.anchorY = sprite.height - 3 - drop;
    const seed = random.int(1, 1e9);
    const noise = PW.createNoise2D(seed, Math.max(3, size / 4));
    const outline = PW.createNoise1D(seed + 1, Math.max(3, size / 3));
    const tone = random.range(0.85, 1.12) * (options.dark || 1);
    const palette = options.palette || ROCK;
    const moss = options.moss !== false;
    const settle = 0.45;
    for (let dx = -half; dx <= half; dx += 1) {
      const t = dx / half;
      const shape = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), 2.4)), 0.5) * (0.86 + 0.24 * outline(dx + half));
      const g = ground(dx);
      const baseRow = sprite.anchorY + sink + Math.round(g * settle);
      const top = Math.round(baseRow - (height + sink) * shape);
      const bottom = Math.max(baseRow, sprite.anchorY + g);
      for (let y = top; y <= bottom; y += 1) {
        const v = (y - top) / Math.max(1, baseRow - top);
        const n = noise(dx * 2, y * 2);
        const light = -t * 0.6 + (0.5 - v) * 0.9 + n * 0.35;
        let c = light > 0.55 ? palette[0] : light > 0.05 ? palette[1] : light > -0.5 ? palette[2] : palette[3];
        if (y > baseRow) c = palette[3];
        if (moss && v < 0.3 && noise(dx * 3, y * 3) > 0.15) c = [70, 96, 50];
        if (y === top && light > 0.2) c = mixRGB(c, [180, 172, 158], 0.35);   // lit crest
        put(sprite, sprite.anchorX + dx, y, shadeColor(c, tone), true);
      }
    }
    sprite.base = { from: -half, to: half };
    return sprite;
  }

  // Reeds rise from the bed through shallow water (submerged stalks take the water's tint).
  // ground(dx) is the bed, ground.surface(dx) the water surface (or the shore when dry).
  function reeds(random, height, ground = FLAT) {
    const width = random.int(6, 14);
    const deepest = spanDrop(ground, -width, width), rise = spanRise(ground, -width, width);
    const sprite = createSprite(width + 12, Math.round(height) + deepest + rise + 12);
    sprite.anchorX = (width >> 1) + 6;
    sprite.anchorY = sprite.height - 3 - deepest;
    const waterTint = [40, 92, 120];
    let from = Infinity, to = -Infinity;
    const roots = [];
    for (let i = 0; i < width; i += random.int(1, 3)) {
      const dx = i - (width >> 1);
      roots.push(dx);
      const bed = sprite.anchorY + ground(dx);
      const surface = sprite.anchorY + ground.surface(dx);
      const h = height * random.range(0.55, 1);
      const lean = random.range(-0.25, 0.25);
      const topRow = Math.round(surface - h);
      for (let y = bed; y >= topRow; y -= 1) {
        const above = surface - y;
        const x = sprite.anchorX + dx + (above > 0 ? Math.round(lean * above * 0.4) : 0);
        let shade = above > h * 0.7 ? [86, 112, 54] : [64, 92, 44];
        if (y >= surface && bed > surface) shade = mixRGB(shade, waterTint, 0.55);
        put(sprite, x, y, rgb(shade[0] | 0, shade[1] | 0, shade[2] | 0));
      }
      if (random() < 0.45) {   // cattail head
        const x = sprite.anchorX + dx + Math.round(lean * h * 0.82 * 0.4);
        for (let y = 0; y < 5; y += 1) put(sprite, x, topRow + Math.round(h * 0.18) + y, rgb(92, 58, 34));
      }
      from = Math.min(from, dx); to = Math.max(to, dx);
    }
    // Only the stalk roots must reach the bed; leaning tips over other columns are fine.
    sprite.base = { from, to, roots };
    return sprite;
  }

  const GENERATORS = { broadleaf, conifer, birch, bush, deadTree, boulder, reeds };
  const CATEGORY = { broadleaf: 'tree', conifer: 'tree', birch: 'tree', deadTree: 'tree', bush: 'bush', boulder: 'boulder', reeds: 'reeds' };

  // ---- Stamping --------------------------------------------------------------------------------------
  // Blit a sprite into the deco layer with its anchor on world cell (x, row). Only open air is drawn
  // into (and water, for reeds): never solid ground, structures or building interiors. Returns the
  // placement and, per base column, the lowest drawn row (the plant's foot).
  function stamp(world, sprite, x, row, options = {}) {
    const left = Math.round(x - sprite.anchorX), top = Math.round(row - sprite.anchorY);
    const { mat, width: W, height: H } = world;
    const base = sprite.base;
    const footX0 = base ? x + base.from : 0;
    const foot = base ? new Int32Array(base.to - base.from + 1).fill(-1) : null;
    // (which cells of its box the plant was drawn into, a bit each: what a blow or a fire later
    // takes from it is worked out from these, without drawing the plant again)
    const mask = new Uint8Array((sprite.width * sprite.height + 7) >> 3);
    // unveil (N23F): the cells are not drawn now but queued in growing order - the wood from
    // the base upward, then the leaves - and laid a few per tick, so a regrowing plant climbs
    // out of its ground the way a building grows instead of appearing whole.
    const grows = options.unveil ? [] : null;
    for (let sy = 0; sy < sprite.height; sy += 1) {
      const wy = top + sy;
      if (wy < 0 || wy >= H) continue;
      for (let sx = 0; sx < sprite.width; sx += 1) {
        const color = sprite.pixels[sy * sprite.width + sx];
        if (!color) continue;
        const wx = left + sx;
        if (wx < 0 || wx >= W) continue;
        const id = mat[wy * W + wx] & ID_MASK;
        if (id !== M.AIR && !(options.water && id === M.WATER)) continue;
        if (id === M.AIR && PW.getLayer(world, 'back', wx, wy)) continue;
        const k = sy * sprite.width + sx;
        const wood = !!(sprite.wood && sprite.wood[k]);
        if (grows) grows.push({ k, color, wood });
        else {
          PW.setLayer(world, 'deco', wx, wy, color);
          PW.setFlag(world, wx, wy, PW.FLAG.FLORA);   // plant matter: it can burn
          if (wood) PW.setFlag(world, wx, wy, PW.FLAG.WOOD);
        }
        mask[k >> 3] |= 1 << (k & 7);
        if (foot) {
          const k = wx - footX0;
          if (k >= 0 && k < foot.length && wy > foot[k]) foot[k] = wy;
        }
      }
    }
    if (foot && base.roots) {
      const rooted = new Set(base.roots);
      for (let k = 0; k < foot.length; k += 1) if (!rooted.has(base.from + k)) foot[k] = -1;
    }
    let unveil = null;
    if (grows) {
      grows.sort((a, b) => (b.wood - a.wood) || (b.k - a.k));
      unveil = { idx: Int32Array.from(grows, (g) => g.k), color: Uint32Array.from(grows, (g) => g.color),
        wood: Uint8Array.from(grows, (g) => g.wood ? 1 : 0), i: 0, n: grows.length, water: !!options.water };
    }
    return { x: left, y: top, width: sprite.width, height: sprite.height, foot, footX0, mask, unveil };
  }

  // Generate a plant against the ground at column x, stamp it and keep a record (with the ground
  // profile it was made for, so it can be regenerated exactly and felled after a blast).
  function plant(world, type, x, options = {}) {
    x = Math.round(x);
    const seed = (options.seed >>> 0) || PW.hash2(x, type.length) || 1;
    const size = options.size;
    const row = options.row ?? world.groundTop[x];
    const wet = type === 'reeds';
    const ground = makeGround(world, x, row, wet);
    const sprite = drawAt(type, PW.createRandom(seed), size, ground, options.look);
    const placed = stamp(world, sprite, x, row, { water: wet, unveil: options.unveil });
    // (options.grow: the seconds it takes to come up whole - a tree grows in as a building does, the
    // user's 12-18 turn 273: trunk from its foot, then its boughs and branches, then the leaves)
    if (placed.unveil && options.grow > 0) placed.unveil.pace = placed.unveil.n / (options.grow * 60);
    const record = { kind: CATEGORY[type], type, anchorX: x, row, seed, size, look: options.look || null,
      profile: ground.freeze(), x: placed.x, y: placed.y, width: placed.width, height: placed.height,
      foot: placed.foot, footX0: placed.footX0, mask: placed.mask,
      trunk: sprite.trunk ? { x0: x, y0: row - Math.max(1, Math.round(3 / SK())), x1: Math.round(x + sprite.trunk.dx), y1: Math.round(row + sprite.trunk.dy) } : null };
    (world.flora || (world.flora = [])).push(record);
    if (placed.unveil && placed.unveil.n) {
      record.unveil = placed.unveil;
      (world.floraUnveiling || (world.floraUnveiling = [])).push(record);
    }
    return record;
  }
  // ---- The rescale (the user's, 2026-12-02): a plant drawn at today's detail, reduced k times ----
  // The generator draws on the ground as it would be at today's grain (the final ground's offsets
  // times k); then each k-by-k block of the sprite becomes one cell: wood where a limb crosses it as
  // a line (a trunk or bough never breaks), leaves where a quarter of the block is leaf (the crown
  // keeps its outline), the anchor, foot and trunk over k. At k = 1 neither runs.
  const SK = () => (PW.SCALE && PW.SCALE.k) || 1;
  // Item 10, trees at the units' size: at the game scale the tall end stands no higher than 133
  // rows (a conifer stands at most ~0.57 of its drawn size, a broadleaf ~0.73). The sizes over the
  // knee are pressed in under the cap, not cut off at it, so a forest keeps its spread of heights.
  // [knee, the drawn range's top, the cap's size]
  const TALL = { conifer: [180, 290, 230], broadleaf: [140, 230, 178] };
  const tall = (type, size) => {
    const t = SK() > 1 && TALL[type];
    return !t || size <= t[0] ? size : t[0] + (size - t[0]) * (t[2] - t[0]) / (t[1] - t[0]);
  };
  // (a prop's floor profile has no surface of its own: its ground is its surface)
  // (each block of k columns from the anchor stands on its one final column's ground)
  const bigGround = (g, k) => Object.assign((dx) => g(Math.floor(dx / k)) * k, { surface: (dx) => (g.surface || g)(Math.floor(dx / k)) * k, freeze: g.freeze });
  function reduceSprite(s, k, ground = null) {
    // (the blocks are laid from the anchor: it falls on a block's corner)
    const padX = (k - (s.anchorX % k)) % k, padY = (k - (s.anchorY % k)) % k;
    const W = Math.ceil((s.width + padX) / k), H = Math.ceil((s.height + padY) / k), out = createSprite(W, H);
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      let woodN = 0, woodI = -1, leafN = 0, leafI = -1;
      for (let dy = 0; dy < k; dy += 1) for (let dx = 0; dx < k; dx += 1) {
        const sx = x * k + dx - padX, sy = y * k + dy - padY;
        if (sx < 0 || sy < 0 || sx >= s.width || sy >= s.height) continue;
        const i = sy * s.width + sx;
        if (!s.pixels[i]) continue;
        if (s.wood[i]) { woodN += 1; if (woodI < 0) woodI = i; } else { leafN += 1; if (leafI < 0) leafI = i; }
      }
      const o = y * W + x;
      if (woodN >= k) { out.pixels[o] = s.pixels[woodI]; out.wood[o] = 1; }
      else if ((woodN + leafN) * 4 >= k * k) out.pixels[o] = s.pixels[leafI >= 0 ? leafI : woodI];
    }
    out.anchorX = (s.anchorX + padX) / k; out.anchorY = (s.anchorY + padY) / k;
    if (s.base) {
      // (the foot: the columns whose whole block lies in the drawn foot - a block it only clips
      // stands under the crown, not on the ground)
      const from = Math.ceil(s.base.from / k), to = Math.max(from, Math.floor((s.base.to + 1) / k) - 1);
      out.base = { ...s.base, from, to };
      if (s.base.roots) out.base.roots = [...new Set(s.base.roots.map((r) => Math.floor(r / k)))].filter((r) => r >= from && r <= to);
    }
    out.trunk = s.trunk ? { dx: s.trunk.dx / k, dy: s.trunk.dy / k } : null;
    if (ground && out.base) {
      for (let dx = out.base.from; dx <= out.base.to; dx += 1) {
        const x = out.anchorX + dx, bed = out.anchorY + ground(dx) - 1;
        if (x < 0 || x >= W || bed < 0 || bed >= H) continue;
        let low = -1;
        for (let y = bed; y >= 0 && y >= bed - k; y -= 1) if (out.pixels[y * W + x]) { low = y; break; }
        if (low < 0 || low === bed) continue;
        // (only where the drawing reached its ground in this column's blocks)
        let met = false;
        for (let c = 0; c < k && !met; c += 1) {
          const sx = x * k + c - padX, sy = (bed + 1) * k - 1 - padY;
          if (sx >= 0 && sx < s.width && sy >= 0 && sy < s.height && s.pixels[sy * s.width + sx]) met = true;
        }
        if (!met) continue;
        for (let y = low + 1; y <= bed; y += 1) { out.pixels[y * W + x] = out.pixels[low * W + x]; out.wood[y * W + x] = out.wood[low * W + x]; }
      }
    }
    return out;
  }
  const drawAt = (type, random, size, ground, look) => {
    const k = SK();
    if (k <= 1) return GENERATORS[type](random, size, ground, look);
    return reduceSprite(GENERATORS[type](random, size, bigGround(ground, k), look), k, ground);
  };
  function regenerate(record) {
    // (a stored null look must reach the generator as undefined, so its options default applies)
    return drawAt(record.type, PW.createRandom(record.seed), record.size, frozenGround(record.profile), record.look || undefined);
  }

  // A plant's cell as it comes apart: leaves and needles flutter off as leaves; trunk, branches
  // and charred wood are thrown as splintered wood that lands as wood rubble. `vx`, `vy`: how it
  // is thrown.
  const WOOD_DEBRIS = M.DEBRIS | PW.DEBRIS_KIND.WOOD << 6;
  const leafy = (color) => { const c = PW.unpack(color); return c[1] > c[0] + 6 && c[1] >= c[2]; };
  // Charred wood is brittle: it comes apart as ash, with a puff of dust, more than as charcoal.
  function charcoal(world, particles, x, y, color, vx, vy) {
    const F = PW.PARTICLE, h = PW.hash2(x, y);
    if ((h & 3) === 0) particles.spawn(x + 0.5, y + 0.5, vx, vy, WOOD_DEBRIS, color, F.LAND, 8);
    else if ((h & 3) !== 3) particles.spawn(x + 0.5, y + 0.5, vx * 0.6, vy * 0.6, M.ASH | (h >>> 4 & 3) << 6, 0, F.LAND, 8);
    else if (world && (PW.get(world, x, y) & ID_MASK) === M.AIR) PW.set(world, x, y, M.DUST | (1 + (h >>> 6 & 1)) << 6, { quiet: true });
  }
  // A plant's cell as it comes apart. `hard`: thrown hard enough to hurt what it hits (blast
  // splinters); a branch that only breaks off and falls does not. `across`: how thick its wood is
  // there, if known (N85) - a twig drawn a cell wide is mostly air, a bough partly, a trunk solid:
  // a cell of each leaves a splinter one time in TWIG_CHIPS, BOUGH_CHIPS, TRUNK_CHIPS (and the rest
  // of it a puff of sawdust), so a tree blown apart lies as a litter, not a heap. (A trunk is round:
  // three quarters of its column is wood - and what flies from it in the world's depth spreads that
  // way too, not only along the ground as a heap drawn in cells does: about half of that lies here.)
  // (a twig TWIG_ACROSS cells across at most, a bough under BOUGH_ACROSS: girths, over k)
  const TWIG_CHIPS = 1 / 30, BOUGH_CHIPS = 1 / 6, TRUNK_CHIPS = 0.35, TWIG_ACROSS = sc(2), BOUGH_ACROSS = sc(6);
  const chips = (across) => (across <= TWIG_ACROSS ? TWIG_CHIPS : across < BOUGH_ACROSS ? BOUGH_CHIPS : TRUNK_CHIPS);
  // (true when it threw a splinter - a cell of wood debris that lands; `spent`: its plant's splinters all
  // thrown already - see fell's FELL_CHIPS - the wood goes as sawdust)
  function shed(particles, x, y, color, vx, vy, hard = true, world = null, across = 0, spent = false) {
    const F = PW.PARTICLE;
    if (!particles || !F) return false;
    const flags = world ? PW.getFlags(world, x, y) : 0;
    const wood = world ? (flags & (PW.FLAG.WOOD | PW.FLAG.CHARRED)) !== 0 : !leafy(color);
    // (wood of it that leaves no splinter: a puff of sawdust - or soot - now and then)
    if (wood && (spent || (across && (PW.hash3(x, y, 41) & 1023) >= chips(across) * 1024))) {
      if (leafy(color) && (PW.hash2(x, y) & 3) === 0) particles.spawn(x + 0.5, y + 0.5, vx, vy, 0, color, F.LEAF, 1.5);
      if (world && (PW.hash3(x, y, 43) & 7) === 0 && (PW.get(world, x, y) & PW.ID_MASK) === M.AIR) PW.set(world, x, y, M.DUST | 1 << 6, { quiet: true });
      return false;
    }
    if (flags & PW.FLAG.CHARRED) charcoal(world, particles, x, y, color, vx, vy);
    else if (!wood) {
      if ((PW.hash2(x, y) & 3) === 0) particles.spawn(x + 0.5, y + 0.5, vx, vy, 0, color, F.LEAF, 1.5 + (PW.hash2(y, x) & 3) * 0.5);
    } else {
      // (wood behind leaves: its leaves flutter off, its splinter is bark)
      if (leafy(color) && (PW.hash2(x, y) & 3) === 0) particles.spawn(x + 0.5, y + 0.5, vx, vy, 0, color, F.LEAF, 1.5);
      particles.spawn(x + 0.5, y + 0.5, vx, vy, WOOD_DEBRIS, leafy(color) ? barkTone(x, y) : color, hard ? F.LAND | F.DAMAGE : F.LAND, 8);
      return true;
    }
    return false;
  }
  // Leaves cut loose from their wood come down together, as a mass - sinking slowly, swaying and
  // spreading as they go, carried along on the wind, like a heavy gas settling - never left
  // hanging in the air. (cells: [x, y, ...] of plant cells to let go; charred ones crumble. `from`:
  // a blast that tore them off - the wave throws them out from it.)
  const LEAVES_MAX = 1500 / (K * K);   // leaves let go at a time as falling leaves (of a bigger mass, every
                                // second, third... of them) - an area's cells: over k^2
  // (they sink LEAF_SINK + some cells/s; a blast throws them LEAF_THROW at most, LEAF_FLING / (cells
  // from it + LEAF_NEAR): speeds over k, a speed x a length over k^2, a length over k)
  const LEAF_THROW = sc(160), LEAF_FLING = 4500 / (K * K), LEAF_NEAR = sc(40);
  function fallLeaves(world, particles, cells, from = null) {
    const F = PW.PARTICLE, n = cells.length / 2, stride = Math.max(1, Math.ceil(n / LEAVES_MAX));
    for (let j = 0; j < n; j += 1) {
      const x = cells[j * 2], y = cells[j * 2 + 1];
      const color = PW.getLayer(world, 'deco', x, y), flags = PW.getFlags(world, x, y);
      if (particles && F && color) {
        if (flags & PW.FLAG.CHARRED) charcoal(world, particles, x, y, color, 0, 0);
        else if (j % stride === 0) {
          const wind = world.air && world.air.wind ? world.air.wind(x, y)[0] : 0;
          let vx = wind * 0.3, vy = sc(4 + (PW.hash2(x, y) & 7));
          if (from && from.power) {
            const dx = x + 0.5 - from.x, dy = y + 0.5 - from.y, d = Math.hypot(dx, dy) || 1, v = Math.min(LEAF_THROW, from.power * LEAF_FLING / (d + LEAF_NEAR));
            vx += dx / d * v; vy += dy / d * v * 0.5 - v * 0.2;
          }
          particles.spawn(x + 0.5, y + 0.5, vx, vy, 0, color, F.LEAF, 2 + (PW.hash2(y, x) & 3) * 0.5);
        }
      }
      PW.setLayer(world, 'deco', x, y, 0);
      PW.setFlag(world, x, y, PW.FLAG.FLORA | PW.FLAG.CHARRED | PW.FLAG.WOOD, false);
    }
  }
  // (bark where wood shows from behind its leaves)
  const barkTone = (x, y) => shadeColor((PW.hash2(x, y) & 7) === 0 ? BARK.dark : BARK.base, 0.85 + (PW.hash2(y, x) & 3) * 0.06);
  // Is the plant cell at (x, y) wood (trunk, bough, twig, charcoal) rather than leaf?
  const woodFlag = (f) => (f & (PW.FLAG.WOOD | PW.FLAG.CHARRED)) !== 0;
  // A plant that lost its footing or had its trunk cut comes down: it topples away from the
  // blast (or to the side it leans), every cell of it thrown as leaves and splintered wood that
  // spreads further the higher it was, and lands as wood rubble.
  // (as a litter, not a heap - the user's 12-18, Checklist turn 273: a tree a tank pushed over lay as a wall
  // of wood rubble no man or tank got over: every cell of its wood landed as a splinter. Its splinters now go
  // by its wood's girth as a blasted tree's do (N85's chips: a twig's one in 30, a bough's one in 6, a
  // trunk's a third), and FELL_CHIPS of them at most - the rest sawdust: bits a man walks over)
  const FELL_CHIPS = Math.max(6, Math.round(60 / (K * K)));
  function fell(world, particles, record, from = null) {
    const { mask } = record, sprite = mask ? null : regenerate(record);
    const left = mask ? record.x : Math.round(record.anchorX - sprite.anchorX), top = mask ? record.y : Math.round(record.row - sprite.anchorY);
    const w = mask ? record.width : sprite.width, h = mask ? record.height : sprite.height;
    const side = from ? (record.anchorX >= from.x ? 1 : -1) : (PW.hash2(record.anchorX, record.row) & 1 ? 1 : -1);
    const C = cellsOf(world, record), girth = C.w === w && C.h === h ? girthOf(C.kind, w, h) : null;
    let n = 0, chipsLeft = FELL_CHIPS;
    for (let sy = 0; sy < h; sy += 1) {
      for (let sx = 0; sx < w; sx += 1) {
        const k = sy * w + sx;
        if (mask ? !(mask[k >> 3] >> (k & 7) & 1) : !sprite.pixels[k]) continue;
        const wx = left + sx, wy = top + sy;
        // (what is left of it there, burnt or not)
        const color = PW.getLayer(world, 'deco', wx, wy);
        if (!color || !(PW.getFlags(world, wx, wy) & PW.FLAG.FLORA)) continue;
        PW.setLayer(world, 'deco', wx, wy, 0);
        n += 1;
        const height = Math.max(0, record.row - wy), r = (PW.hash3(wx, wy, 7) & 255) / 255 - 0.5;
        const across = girth && C.kind[k] === 1 ? Math.max(1, girth[k]) : 0;
        if (shed(particles, wx, wy, color, side * height * (1.2 + r * 0.6) + r * sc(30), -sc(10 + (PW.hash3(wx, wy, 9) & 31)), false, world, across, chipsLeft <= 0)) chipsLeft -= 1;
        PW.setFlag(world, wx, wy, PW.FLAG.FLORA | PW.FLAG.CHARRED | PW.FLAG.WOOD, false);
      }
    }
    record.felled = true;
    world.floraIndex = null;
    return n;
  }
  // ---- A plant comes apart a piece at a time ---------------------------------------------------------
  // A plant is wood (trunk, boughs, twigs) holding leaves, and each leaf belongs to the wood nearest
  // it: a bough that breaks off takes its own leaves with it, so there is never a cut through the
  // crown. What is still joined, wood to wood, to its roots on solid ground stands with its leaves;
  // what is cut off comes apart by branch, each branch falling free as one rigid piece, and comes
  // to rest lying where it lands. Falling plants do not hurt what they land on, so one tree coming
  // down does not set off the next. A blast takes most of the leaves off first (see blowLeaves).
  // The cells of a plant still drawn, sorted: 1 wood, 2 leaf (in its box; see the mask).
  function cellsOf(world, record) {
    const { mask } = record, sprite = mask ? null : regenerate(record);
    const left = mask ? record.x : Math.round(record.anchorX - sprite.anchorX), top = mask ? record.y : Math.round(record.row - sprite.anchorY);
    const w = mask ? record.width : sprite.width, h = mask ? record.height : sprite.height, n = w * h;
    const kind = new Uint8Array(n);
    let cells = 0;
    for (let k = 0; k < n; k += 1) {
      if (mask ? !(mask[k >> 3] >> (k & 7) & 1) : !sprite.pixels[k]) continue;
      const wx = left + (k % w), wy = top + ((k / w) | 0);
      const color = PW.getLayer(world, 'deco', wx, wy), flags = PW.getFlags(world, wx, wy);
      if (!color || !(flags & PW.FLAG.FLORA)) continue;
      kind[k] = woodFlag(flags) ? 1 : 2;
      cells += 1;
    }
    return { left, top, w, h, n, kind, cells };
  }
  // Wood bends before it breaks, the more the thinner it is (its stiffness goes with its girth's
  // cross-section): a twig pressed into the ground by a falling tree bends up out of it to lie
  // along it, a branch a little, a bough or a trunk not at all. A stem one cell thick bends
  // BEND_REACH cells, one g thick BEND_REACH / g^2; leaves are pressed aside LEAF_BEND.
  // (at the scale: a reach over a girth squared is a length cubed - BEND_REACH over k^3, the girth in
  // the world's cells; leaves' a length, over k)
  const BEND_REACH = 12 / (K * K * K), LEAF_BEND = sci(10);
  const bendReach = (g) => Math.floor(BEND_REACH / Math.max(1, g * g));
  // Air drag on a plant, per cell of it (wood and leaves) over its weight (its wood): what the wind
  // pushes it with, and what holds a falling one back - a leafy twig flutters down, a tree falls
  // nearly free. (The falling pieces feel the same: see pw-fragments.)
  // (at the scale: cells over weight is the same share, the speed through the air over k - so k
  // times this keeps the drag's rate a second, and the wind's lean on a crown, the same)
  const AIR_DRAG = 6e-4 * K;
  // (what holds a plant up: anything powder or heavier - ground, rock, a rubble heap)
  const holds = (world, x, y) => PW.mat.phase[PW.get(world, x, y) & ID_MASK] >= PW.PHASE.POWDER;
  // (what a fallen plant lies on: ground or rubble - or water, which its wood floats on; a plant
  // still standing is held only by its ground)
  const bears = (world, x, y) => PW.mat.phase[PW.get(world, x, y) & ID_MASK] >= PW.PHASE.LIQUID;
  // How thick the wood is at each cell of a plant's box: its stem's girth, the shortest of the runs
  // of wood through it - across, up and down, and along both diagonals (a diagonal run is √2 as
  // long a cell) - up to 15.
  function girthOf(kind, w, h) {
    const girth = new Uint8Array(w * h).fill(15);
    const run = (x, y, dx, dy, scale) => {
      while (x >= 0 && y >= 0 && x < w && y < h) {
        if (kind[y * w + x] !== 1) { x += dx; y += dy; continue; }
        let len = 0;
        while (x + dx * len >= 0 && y + dy * len >= 0 && x + dx * len < w && y + dy * len < h && kind[(y + dy * len) * w + x + dx * len] === 1) len += 1;
        const g = Math.min(15, Math.round(len * scale));
        for (let k = 0; k < len; k += 1) { const i = (y + dy * k) * w + x + dx * k; if (g < girth[i]) girth[i] = g; }
        x += dx * len; y += dy * len;
      }
    };
    for (let y = 0; y < h; y += 1) { run(0, y, 1, 0, 1); run(0, y, 1, 1, Math.SQRT2); run(0, y, 1, -1, Math.SQRT2); }
    for (let x = 0; x < w; x += 1) { run(x, 0, 0, 1, 1); if (x) { run(x, 0, 1, 1, Math.SQRT2); run(x, h - 1, 1, -1, Math.SQRT2); } }
    return girth;
  }
  // The girth of the stem each cell of wood hangs from: the thinnest wood between it and the foot
  // of its piece (`seeds`, cells of the box: the trunk's foot, or where it broke off), along the
  // stoutest way there - so a knot of branches crossing far out in a crown is only as strong as
  // the branch it grows on. (Wood not reached from the seeds is left 0.)
  function stems(kind, girth, w, h, seeds) {
    const stem = new Uint8Array(w * h), buckets = Array.from({ length: 16 }, () => []);
    for (const k of seeds) if (kind[k] === 1 && girth[k] > stem[k]) { stem[k] = girth[k]; buckets[girth[k]].push(k); }
    for (let b = 15; b > 0; b -= 1) {
      const list = buckets[b];
      while (list.length) {
        const k = list.pop();
        if (stem[k] !== b) continue;
        const x = k % w, y = (k / w) | 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const j = ny * w + nx;
            if (kind[j] !== 1) continue;
            const g = Math.min(b, girth[j]);
            if (g > stem[j]) { stem[j] = g; buckets[g].push(j); }
          }
        }
      }
    }
    return stem;
  }
  // (a piece's foot: its wood within r of (fx, fy) in the box - or, none there, its wood nearest it)
  function footOf(box, ks, fx, fy, r) {
    const { w, kind } = box, near = [];
    let best = -1, bestD = Infinity;
    for (const k of ks) {
      if (kind[k] !== 1) continue;
      const d = Math.hypot((k % w) + 0.5 - fx, ((k / w) | 0) + 0.5 - fy);
      if (d <= r) near.push(k);
      if (d < bestD) { bestD = d; best = k; }
    }
    return near.length ? near : best >= 0 ? [best] : [];
  }
  // Lift a set of a plant's cells (`box`: see cellsOf) out of the world as data for a falling
  // piece: wood is what it strikes with (byte 1, or 2 if charred), leaves go along (byte 0); each
  // wood cell keeps the girth of the stem it hangs from (`foot`: see stems; how it bends and
  // breaks: see land and pw-fragments).
  function lift(world, box, ks, foot = null) {
    const { left, top, w } = box, n = ks.length;
    const girth = box.girth || (box.girth = girthOf(box.kind, w, box.h));
    const stem = foot && foot.length ? stems(box.kind, girth, w, box.h, foot) : null;
    const data = { x: new Int32Array(n), y: new Int32Array(n), color: new Uint32Array(n), byte: new Uint8Array(n), solid: new Uint8Array(n), girth: new Uint8Array(n) };
    ks.forEach((k, j) => {
      const x = left + (k % w), y = top + ((k / w) | 0), flags = PW.getFlags(world, x, y), color = PW.getLayer(world, 'deco', x, y);
      const wood = woodFlag(flags);
      data.x[j] = x; data.y[j] = y; data.color[j] = color;
      data.byte[j] = wood ? ((flags & PW.FLAG.CHARRED) ? 2 : 1) : 0; data.solid[j] = wood ? 1 : 0;
      data.girth[j] = wood ? (stem && stem[k]) || girth[k] || 1 : 0;
      PW.setLayer(world, 'deco', x, y, 0);
      PW.setFlag(world, x, y, PW.FLAG.FLORA | PW.FLAG.CHARRED | PW.FLAG.WOOD, false);
    });
    return data;
  }
  // (a whole tree's foot: the wood at the bottom of its trunk; a lying one's, its thickest wood)
  // (its reach: a share of the plant's size, today's cells - over k - FOOT_MIN at least)
  const FOOT_MIN = sc(3);
  const trunkFoot = (record, box, ks) => footOf(box, ks, record.anchorX - box.left + 0.5, record.row - box.top - 1, Math.max(FOOT_MIN, Math.round((record.size || 60) * 0.035 / K)));
  function thickest(box, ks) {
    const girth = box.girth || (box.girth = girthOf(box.kind, box.w, box.h));
    let best = -1;
    for (const k of ks) if (box.kind[k] === 1 && (best < 0 || girth[k] > girth[best])) best = k;
    return best >= 0 ? [best] : [];
  }
  // A blast takes a plant's leaves first: of those in the box, the share `share(d)` (d: their
  // distance from the blast over its radius; no blast, d is 0) comes off at once, falling and
  // thrown out from it (see fallLeaves). They are dropped from `box`'s kinds too.
  function blowLeaves(world, particles, box, from, share) {
    const { left, top, w, n, kind } = box, cells = [];
    for (let k = 0; k < n; k += 1) {
      if (kind[k] !== 2) continue;
      const x = left + (k % w), y = top + ((k / w) | 0);
      const d = from && from.r ? Math.hypot(x - from.x, y - from.y) / from.r : 0;
      if ((PW.hash3(x, y, 5) & 255) / 255 >= share(d)) continue;
      cells.push(x, y); kind[k] = 0;
    }
    if (cells.length) fallLeaves(world, particles, cells, from);
    return cells.length / 2;
  }
  // A piece cut off a plant comes apart by branch. From its foot (`foot`: cells of the box), the
  // wood is grown out through the stoutest way first (see stems); where the wood has thinned to a
  // share of the girth its branch started at - a limb leaving the trunk, the trunk's own top, a
  // twig off a limb - a branch of its own starts. A branch of too few cells stays with the stem it
  // grows on. Leaves go with the nearest wood. ([{ ks, foot }, ...]: the cells of each
  // branch and the cells it was joined at.)
  const BRANCH_THIN = 0.67, BRANCH_MIN = 20;
  function branches(box, ks, foot) {
    const { w, h, n, kind } = box;
    if (!foot.length) return [{ ks, foot }];
    const girth = box.girth || (box.girth = girthOf(kind, w, h)), stem = stems(kind, girth, w, h, foot);
    const mine = new Uint8Array(n);
    for (const k of ks) mine[k] = 1;
    const owner = new Int32Array(n), up = [0, 0], size = [0, 0], starts = [null, foot.filter((k) => mine[k] && kind[k] === 1)];
    const base = [0, starts[1].reduce((g, k) => Math.max(g, stem[k]), 1)];
    const buckets = Array.from({ length: 16 }, () => []);
    for (const k of starts[1]) { owner[k] = 1; size[1] += 1; buckets[stem[k]].push(k); }
    const wood = [];
    for (let b = 15; b >= 0; b -= 1) {
      const list = buckets[b];
      while (list.length) {
        const k = list.pop(), x = k % w, y = (k / w) | 0;
        wood.push(k);
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx, ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
            const j = ny * w + nx;
            if (kind[j] !== 1 || !mine[j] || owner[j]) continue;
            if (stem[j] <= base[owner[k]] * BRANCH_THIN) { owner[j] = size.length; up.push(owner[k]); size.push(1); starts.push([j]); base.push(Math.max(1, stem[j])); }
            else { owner[j] = owner[k]; size[owner[k]] += 1; }
            buckets[Math.min(stem[j], b)].push(j);
          }
        }
      }
    }
    // (a small branch, and the small ones off it, stay with the stem they grow on)
    const own = new Int32Array(size.length);
    for (let id = size.length - 1; id > 1; id -= 1) if (size[id] < BRANCH_MIN) size[up[id]] += size[id];
    for (let id = 1; id < size.length; id += 1) own[id] = id > 1 && size[id] < BRANCH_MIN ? own[up[id]] : id;
    const label = new Int32Array(n), queue = [];
    for (const k of wood) { label[k] = own[owner[k]]; queue.push(k); }
    for (let q = 0; q < queue.length; q += 1) {
      const k = queue[q], x = k % w, y = (k / w) | 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (kind[j] === 2 && mine[j] && !label[j]) { label[j] = label[k]; queue.push(j); }
        }
      }
    }
    const out = new Map();
    for (const k of ks) {
      const id = label[k] || 1;
      let part = out.get(id);
      if (!part) out.set(id, part = { ks: [], foot: id === 1 ? starts[1] : starts[id] });
      part.ks.push(k);
    }
    return [...out.values()];
  }
  // A falling piece of a plant torn at again (see pw-fragments' blast): its cells in its own grid
  // (`kind`, w x h: 1 wood, 2 leaf) come apart into what still hangs together, wood to wood, each
  // with the leaves nearest it - and, `byBranch`, each of those by branch, from its thickest
  // wood. ({ parts: [[grid index, ...], ...], loose: leaves no wood holds })
  function splitPiece(kind, w, h, byBranch) {
    const n = w * h, box = { w, h, n, kind }, label = new Int32Array(n), queue = [];
    let next = 0;
    for (let k0 = 0; k0 < n; k0 += 1) {
      if (kind[k0] !== 1 || label[k0]) continue;
      label[k0] = ++next;
      for (let q = queue.push(k0) - 1; q < queue.length; q += 1) {
        const k = queue[q], x = k % w, y = (k / w) | 0;
        for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx, ny = y + dy, j = ny * w + nx;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && kind[j] === 1 && !label[j]) { label[j] = next; queue.push(j); }
        }
      }
    }
    // (leaves, nearest wood first)
    for (let q = 0; q < queue.length; q += 1) {
      const k = queue[q], x = k % w, y = (k / w) | 0;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const nx = x + dx, ny = y + dy, j = ny * w + nx;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && kind[j] === 2 && !label[j]) { label[j] = label[k]; queue.push(j); }
      }
    }
    const groups = Array.from({ length: next }, () => []), loose = [];
    for (let k = 0; k < n; k += 1) if (kind[k]) (label[k] ? groups[label[k] - 1] : loose).push(k);
    const parts = [];
    for (const ks of groups) {
      if (!byBranch) { parts.push(ks); continue; }
      for (const part of branches(box, ks, thickest(box, ks))) parts.push(part.ks);
    }
    return { parts, loose };
  }
  // Where a plant's weight bears down: the middle of its wood, moved over by the wind on its crown
  // (the wind's push on all of it, at the height of its middle over its foot, over its weight).
  function balance(world, record, cells) {
    const { left, top, w, n, kind } = cells;
    let m = 0, mx = 0, a = 0, ax = 0, ay = 0;
    for (let k = 0; k < n; k += 1) {
      if (!kind[k]) continue;
      const x = left + (k % w) + 0.5, y = top + ((k / w) | 0) + 0.5;
      a += 1; ax += x; ay += y;
      if (kind[k] === 1) { m += 1; mx += x; }
    }
    if (!m) return record.anchorX + 0.5;
    ax /= a; ay /= a;
    const wind = world.air && world.air.wind ? world.air.wind(ax | 0, ay | 0)[0] : 0;
    return mx / m + AIR_DRAG * a * Math.abs(wind) * wind * Math.max(0, record.row - ay) / (m * PW.GRAVITY);
  }
  // Leaves with no wood among them and nothing under them - the twig they grew on broken off, burnt
  // or splintered away, or lifted away with another plant whose crown they were tangled in - fall
  // (see fallLeaves): every clump of leaves, any plant's, in the box (x0, y0)-(x1, y1) touching no
  // wood, no ground or rubble, and not running on out of the box. (Leaves a cell apart are one
  // clump: a crown's ragged edge hangs on it.)
  function loose(world, particles, x0, y0, x1, y1) {
    const { CHUNK_SHIFT, CHUNK_MASK } = PW, FLORA = PW.FLAG.FLORA;
    x0 = Math.max(1, Math.floor(x0)); y0 = Math.max(1, Math.floor(y0));
    x1 = Math.min(world.width - 2, Math.ceil(x1)); y1 = Math.min(world.height - 2, Math.ceil(y1));
    if (x1 < x0 || y1 < y0) return 0;
    const w = x1 - x0 + 1, h = y1 - y0 + 1, n = w * h;
    // (1 wood, 2 leaf: read straight from the chunks' layers)
    const live = new Uint8Array(n);
    let leaves = 0;
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const c = (y >> CHUNK_SHIFT) * world.chunksX + (x >> CHUNK_SHIFT), l = (y & CHUNK_MASK) << CHUNK_SHIFT | (x & CHUNK_MASK);
        const flags = world.flags[c], deco = world.deco[c];
        if (!flags || !deco || !deco[l] || !(flags[l] & FLORA)) continue;
        if (woodFlag(flags[l])) live[(y - y0) * w + (x - x0)] = 1;
        else { live[(y - y0) * w + (x - x0)] = 2; leaves += 1; }
      }
    }
    if (!leaves) return 0;
    // (held: out from all that holds - wood, leaves lying on something, the box's edge - through
    // leaves a cell apart at most)
    const held = new Uint8Array(n), queue = [];
    for (let k = 0; k < n; k += 1) {
      if (!live[k]) continue;
      const x = k % w, y = (k / w) | 0;
      if (live[k] === 1 || x < 2 || y < 2 || x >= w - 2 || y >= h - 2 || holds(world, x0 + x, y0 + y + 1)) { held[k] = 1; queue.push(k); }
    }
    for (let q = 0; q < queue.length; q += 1) {
      const k = queue[q], x = k % w, y = (k / w) | 0;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (live[j] === 2 && !held[j]) { held[j] = 1; queue.push(j); }
        }
      }
    }
    const drop = [];
    for (let k = 0; k < n; k += 1) if (live[k] === 2 && !held[k]) drop.push(x0 + (k % w), y0 + ((k / w) | 0));
    if (drop.length) fallLeaves(world, particles, drop);
    return drop.length / 2;
  }
  // (the box a plant takes up, and a little round it)
  // (lengths at the scale, whole cells: the box's margin, how near the standing wood a break is
  // looked for, the slope a plant leans down - LEAN_RUN either side, LEAN_RISE over it)
  const AROUND = sci(3), JOINT_NEAR = sci(3), LEAN_RUN = sci(24), LEAN_RISE = sc(2);
  const looseAround = (world, particles, r) => loose(world, particles, r.x - AROUND, r.y - AROUND, r.x + r.width + AROUND, r.y + r.height + AROUND);
  // Where each piece cut off a plant was joined to the wood still standing (label 1): the middle of
  // its wood within a few cells of that - the break. (label -> [x, y] in the plant's box)
  function joints(label, kind, w, h) {
    const sums = new Map();
    for (let k = 0; k < kind.length; k += 1) {
      if (kind[k] !== 1 || label[k] < 2) continue;
      const x = k % w, y = (k / w) | 0;
      // (only its edge can be at a break)
      if (x > 0 && y > 0 && x < w - 1 && y < h - 1 && kind[k - 1] === 1 && kind[k + 1] === 1 && kind[k - w] === 1 && kind[k + w] === 1) continue;
      let near = false;
      for (let dy = -JOINT_NEAR; dy <= JOINT_NEAR && !near; dy += 1) {
        for (let dx = -JOINT_NEAR; dx <= JOINT_NEAR; dx += 1) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (label[j] === 1 && kind[j] === 1) { near = true; break; }
        }
      }
      if (!near) continue;
      const s = sums.get(label[k]);
      if (s) { s[0] += x; s[1] += y; s[2] += 1; } else sums.set(label[k], [x, y, 1]);
    }
    const at = new Map();
    for (const [id, s] of sums) at.set(id, [s[0] / s[2] + 0.5, s[1] / s[2] + 0.5]);
    return at;
  }
  // (which way a plant leans to fall: down its slope, or as it happens to lean)
  function lean(world, record) {
    const x = record.anchorX, W = world.width;
    const a = world.groundTop[Math.max(0, x - LEAN_RUN)], b = world.groundTop[Math.min(W - 1, x + LEAN_RUN)];
    return b > a + LEAN_RISE ? 1 : a > b + LEAN_RISE ? -1 : (PW.hash2(record.anchorX, record.row) & 1 ? 1 : -1);
  }
  // (lengths at the scale: the trunk's least half-width; wood this near its row stands on its
  // roots; what stands counts above its stump, STUMP cells; a leaf hangs on wood LEAF_REACH_MIN
  // cells off at least (and a share of the plant's size, today's cells, over k); leaves blown off
  // thrown LEAVES_OFF_V aside, LEAVES_OFF_UP up; a break's foot FOOT_NEAR round it)
  const TRUNK_MIN = sci(2), ROOTED = sc(6), STUMP = sc(8), LEAF_REACH_MIN = sci(16), LEAVES_OFF_V = sc(10), LEAVES_OFF_UP = sc(4), FOOT_NEAR = sc(3);
  function settle(world, particles, record, from = null) {
    if (record.felled) return 0;
    let box = null;
    // A tree stands by its base. Where the ground under its trunk and roots gives way - a crater,
    // a slide, a dug hole - what is left of it must bear the tree: the middle of its weight (pushed
    // over by the wind on its crown) over the ground still under it, roots holding on either side
    // of a hole. If not, it is no longer attached: nothing of it stays rooted, most of its leaves
    // shake off, and it comes apart by branch, each falling free (no swing about a hinge: the air,
    // the wind and what it lands on turn it).
    let adrift = false, tip = 0;
    if (!record.fallen && record.kind === 'tree' && record.foot) {
      // (its trunk's half-width: a share of its size, today's cells - over k - TRUNK_MIN at least)
      const tw = Math.max(TRUNK_MIN, Math.round((record.size || 60) * 0.03 / K));
      let trunk = 0, held = 0, x0 = Infinity, x1 = -Infinity;
      for (let k = 0; k < record.foot.length; k += 1) {
        if (record.foot[k] < 0) continue;
        const x = record.footX0 + k, ok = holds(world, x, record.foot[k] + 1);
        if (Math.abs(x - record.anchorX) <= tw) { trunk += 1; if (ok) held += 1; }
        if (ok) { if (x < x0) x0 = x; if (x > x1) x1 = x; }
      }
      if (trunk && held < trunk) {
        box = cellsOf(world, record);
        if (x0 > x1) adrift = true;
        else { const cx = balance(world, record, box); adrift = cx < x0 || cx > x1 + 1; tip = cx < x0 ? -1 : 1; }
      }
    }
    if (!box) box = cellsOf(world, record);
    const { left, top, w, h, n, kind, cells } = box;
    if (!cells) { record.felled = true; return 0; }
    if (adrift) blowLeaves(world, particles, box, from, () => (from ? 0.9 : 0.6));
    // label: 1 wood joined to the roots (wood at the foot - anywhere along it, for a fallen tree -
    // on ground or rubble), 2.. each piece of wood cut off from them; leaves take their wood's.
    const label = new Int32Array(n), queue = [];
    for (let k = 0; k < n; k += 1) {
      if (kind[k] !== 1 || adrift) continue;
      const wx = left + (k % w), wy = top + ((k / w) | 0);
      if (record.fallen ? bears(world, wx, wy + 1) : wy >= record.row - ROOTED && holds(world, wx, wy + 1)) { label[k] = 1; queue.push(k); }
    }
    const spread = (q0, test) => {
      for (let q = q0; q < queue.length; q += 1) {
        const k = queue[q], x = k % w, y = (k / w) | 0;
        for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx, ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (!label[j] && test(j)) { label[j] = label[k]; queue.push(j); }
        }
      }
    };
    spread(0, (j) => kind[j] === 1);
    let next = 2;
    for (let k = 0; k < n; k += 1) {
      if (kind[k] !== 1 || label[k]) continue;
      const q0 = queue.length;
      label[k] = next++; queue.push(k);
      spread(q0, (j) => kind[j] === 1);
    }
    // (leaves, nearest wood first: one sweep out from all the wood at once. A leaf grows on wood a
    // few cells from it: one further than that from any wood - its twig gone - is held by nothing,
    // and drops)
    const reach = record.kind === 'bush' || record.kind === 'reeds' ? 255 : Math.max(LEAF_REACH_MIN, Math.round((record.size || 120) * 0.11 / K));
    const far = new Uint8Array(n);
    for (let q = 0; q < queue.length; q += 1) {
      const k = queue[q], x = k % w, y = (k / w) | 0;
      if (far[k] >= reach) continue;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (!label[j] && kind[j] === 2) { label[j] = label[k]; far[j] = far[k] + 1; queue.push(j); }
      }
    }
    // What fell: each piece, wood and its leaves, lifted out to fall on its own.
    const pieces = new Map();
    let held = 0, fell = 0;
    for (let k = 0; k < n; k += 1) {
      if (!kind[k]) continue;
      if (label[k] === 1) {
        // (what stands counts only above its stump: roots and a stump alone are a felled tree)
        if (record.fallen || top + ((k / w) | 0) < record.row - STUMP) held += 1;
        continue;
      }
      let list = pieces.get(label[k]);
      if (!list) pieces.set(label[k], list = []);
      list.push(k);
    }
    // (which way it goes: away from the blast; or over the side of its ground its weight hangs off)
    const side = from ? (record.anchorX >= from.x ? 1 : -1) : adrift && tip ? tip : lean(world, record);
    const at = from ? null : joints(label, kind, w, h);
    for (const [id, ks] of pieces) {
      fell += ks.length;
      // (leaves left with no wood at all come down: blown off by a blast, or falling together)
      if (!id) {
        if (!from) { fallLeaves(world, particles, ks.flatMap((k) => [left + (k % w), top + ((k / w) | 0)])); continue; }
        for (const k of ks) {
          const wx = left + (k % w), wy = top + ((k / w) | 0);
          if (particles) shed(particles, wx, wy, PW.getLayer(world, 'deco', wx, wy), side * LEAVES_OFF_V, -LEAVES_OFF_UP, false, world);
          PW.setLayer(world, 'deco', wx, wy, 0);
          PW.setFlag(world, wx, wy, PW.FLAG.FLORA | PW.FLAG.CHARRED | PW.FLAG.WOOD, false);
        }
        continue;
      }
      // (its foot: where it broke off; or, cut loose all round, its end nearest the plant's foot)
      const joint = at && at.get(id);
      const foot = joint ? footOf(box, ks, joint[0], joint[1], FOOT_NEAR) : record.fallen ? thickest(box, ks) : trunkFoot(record, box, ks);
      // (it comes apart by branch, each going its own way)
      for (const part of branches(box, ks, foot)) fall(world, particles, lift(world, box, part.ks, part.foot), from, side);
    }
    // (and what is left hangs together: leaves with nothing left holding them fall)
    looseAround(world, particles, record);
    if (!held) record.felled = true;
    return fell;
  }
  // A piece of a plant falls: flung away from a blast, or, cut loose, dropping free - the air and
  // the wind turning and carrying it as its shape and weight let them (see pw-fragments). Nothing
  // swings it about a hinge. A tall piece dropping free is never balanced on end: the way the tree
  // leant (`side`: its slope, its crown) starts it over, and its weight, once it lands, takes it
  // on over. (With no falling-piece system, it is drawn back where it lands at once.)
  const LEAN_SPIN = 0.06;       // rad/s a tall piece cut loose sets off turning, the way it leant
  // (a blast flings it FLUNG_V at most, FLUNG / (cells from it + FLUNG_NEAR) - as pw-fragments'
  // tear: a speed over k, a speed x a length over k^2, a length over k)
  const FLUNG_V = sc(240), FLUNG = 9000 / (K * K), FLUNG_NEAR = sc(40);
  function fall(world, particles, data, from, side = 0) {
    if (!world.fragments) { land(world, particles, data, null); return; }
    let mx = 0, my = 0, m = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let j = 0; j < data.x.length; j += 1) {
      if (!data.solid[j]) continue;
      const x = data.x[j], y = data.y[j];
      mx += x + 0.5; my += y + 0.5; m += 1;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    mx /= m || 1; my /= m || 1;
    if (from && from.power) {
      const dx = mx - from.x, dy = my - from.y, d = Math.hypot(dx, dy) || 1;
      const v = Math.min(FLUNG_V, from.power * FLUNG / (d + FLUNG_NEAR));
      const omega = (PW.hash2(mx | 0, 7) & 1 ? 1 : -1) * (0.5 + (PW.hash2(my | 0, 9) & 7) * 0.15);
      world.fragments.spawn({ data, flora: true, vx: dx / d * v, vy: dy / d * v * 0.5 - v * 0.3, omega, generation: 0 });
    } else world.fragments.spawn({ data, flora: true, vx: 0, vy: 0, omega: y1 - y0 > x1 - x0 ? side * LEAN_SPIN : 0 });
  }
  // Something strikes a plant at (x, y) with `power` (about 1 for a fast lump of debris, 8 for a
  // heavy piece of a building). Leaves are not knocked off - what flies through a crown passes
  // through it. Wood breaks where it is struck if the blow is enough for its thickness (a twig
  // easily, a bough to a hard blow, a trunk only to a heavy one; charred wood far more easily),
  // snapping cleanly across the stem; what it held up falls next tick, with its leaves. A blow
  // too light to break it bends it: the limb struck swings back from it about where it joins the
  // stouter wood it grows on, and springs back (see bend). (fx, fy: which way the blow goes.)
  const isWood = (world, x, y) => {
    const c = PW.getLayer(world, 'deco', x, y), f = PW.getFlags(world, x, y);
    return c !== 0 && (f & PW.FLAG.FLORA) !== 0 && woodFlag(f);
  };
  function strike(world, particles, x, y, power = 1, fx = 0, fy = 1) {
    const record = recordAt(world, x, y);
    if (!record) return false;
    if (!isWood(world, x, y)) return true;
    const charred = (PW.getFlags(world, x, y) & PW.FLAG.CHARRED) !== 0;
    const { across } = stem(world, x, y);
    if (power >= across * (charred ? 0.3 : 1)) {
      cut(world, particles, x, y);
      // (every plant whose crown is there looks again at what it still holds: crowns overlap)
      const dirty = world.floraDirty || (world.floraDirty = new Set());
      dirty.add(record);
      for (const r of world.floraIndex ? world.floraIndex.get(x >> 7) || [] : []) {
        if (!r.felled && x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) dirty.add(r);
      }
    } else if (!charred && power >= across * BEND_FROM) bend(world, record, x, y, power / across, fx, fy);
    return true;
  }
  // A limb bends under a blow and springs back. The limb is the wood out from the struck cell's
  // stem's joint - where it grows from wood half again as stout - that is no stouter than it there,
  // within reach of the joint (and its sub-limbs, twigs and leaves); it is lifted out as a piece
  // pinned at the joint on a spring (see pw-fragments' flex): the blow sets it swinging, the stiffer
  // the thicker (a twig whips, a bough barely stirs - stiffness goes with girth cubed), and it
  // rings down and is put back as it grew. (One limb of a plant swings at a time.)
  const BEND_FROM = 0.12;       // a blow this share of what would snap the wood bends it
  const BEND_SPIN = 2.2;        // rad/s a blow that would just snap a twig sets it swinging at
  const BEND_LEAVES = sci(6);   // cells out from its wood its leaves go with it
  const BENDS_PER_TICK = 4;
  // (at the scale: the trunk is TRUNK_GIRTH cells across at least - a girth, over k; a limb reaches
  // LIMB_REACH cells from its joint and 8 more a cell of its girth (cells a cell: as it is); one of
  // fewer than LIMB_CELLS cells does not swing, and its swing is slowed by its cells over LIMB_SPIN
  // (an area's: over k^2); how fast it rings, by its girth in cells - k times as much a cell, as
  // pw-fragments' limbs)
  const TRUNK_GIRTH = sc(3), LIMB_REACH = sc(14), LIMB_CELLS = 14 / (K * K), LIMB_SPIN = 40 / (K * K), RING_GIRTH = 2.5 * K;
  function bend(world, record, x, y, share, fx, fy) {
    if (!world.fragments || record.felled || record.fallen) return;
    if (world.bendTick !== world.tick) { world.bendTick = world.tick; world.bends = 0; }
    if (world.bends >= BENDS_PER_TICK) return;
    world.bends += 1;
    // (one limb of a plant swings at a time: the plant is busy until it has rung down)
    if (record.flexing && world.fragments.list.includes(record.flexing)) return;
    const box = cellsOf(world, record), { left, top, w, h, n, kind } = box;
    const kh = (y - top) * w + (x - left);
    if (kh < 0 || kh >= n || kind[kh] !== 1) return;
    const girth = box.girth || (box.girth = girthOf(kind, w, h));
    const woodKs = [];
    for (let k = 0; k < n; k += 1) if (kind[k] === 1) woodKs.push(k);
    const stemAt = stems(kind, girth, w, h, trunkFoot(record, box, woodKs));
    let most = 1;
    for (const k of woodKs) if (stemAt[k] > most) most = stemAt[k];
    const g0 = Math.max(1, stemAt[kh]);
    if (g0 >= Math.max(TRUNK_GIRTH, most * 0.67)) return;   // (the trunk does not bend so)
    // (out from the struck cell towards the foot, along ever-stouter wood, to where the stem is
    // half again as stout: the joint)
    let joint = kh, guard = 0;
    for (let g = g0; guard < 400; guard += 1) {
      const jx = joint % w, jy = (joint / w) | 0;
      let best = -1, bestG = g;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const nx = jx + dx, ny = jy + dy, j = ny * w + nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || kind[j] !== 1) continue;
        if (stemAt[j] > bestG || (stemAt[j] === bestG && best < 0 && ny > jy)) { best = j; bestG = stemAt[j]; }
      }
      if (best < 0 || bestG >= g0 * 1.5) break;
      joint = best; g = bestG;
    }
    // (the limb: its wood out from the joint no stouter than it, then its leaves)
    const jx = joint % w, jy = (joint / w) | 0, reach2 = (LIMB_REACH + 8 * g0) ** 2;
    const mine = new Uint8Array(n), ks = [joint];
    mine[joint] = 1;
    for (let q = 0; q < ks.length; q += 1) {
      const kx = ks[q] % w, ky = (ks[q] / w) | 0;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const nx = kx + dx, ny = ky + dy, j = ny * w + nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || mine[j] || kind[j] !== 1 || stemAt[j] > g0 || (nx - jx) ** 2 + (ny - jy) ** 2 > reach2) continue;
        mine[j] = 1; ks.push(j);
      }
    }
    if (ks.length < LIMB_CELLS) return;
    const wood = ks.length;
    // (its leaves: those within a few cells of its wood - a crown's leaves all touch, so not all
    // that touch it)
    let edge = ks.slice();
    for (let d = 0; d < BEND_LEAVES && edge.length; d += 1) {
      const next = [];
      for (const k of edge) {
        const kx = k % w, ky = (k / w) | 0;
        for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
          const nx = kx + dx, ny = ky + dy, j = ny * w + nx;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h || mine[j] || kind[j] !== 2) continue;
          mine[j] = 1; ks.push(j); next.push(j);
        }
      }
      edge = next;
    }
    // (the swing the blow sets going: about the joint, the way the blow turns it, the less the
    // stiffer the limb - and how fast it rings, the faster the stiffer)
    const px = left + jx + 0.5, py = top + jy + 0.5, rx = x + 0.5 - px, ry = y + 0.5 - py;
    const turn = Math.sign(rx * fy - ry * fx) || 1;
    const omega = turn * Math.min(3, BEND_SPIN * share * 3 / Math.max(1, Math.sqrt(wood / LIMB_SPIN)));
    const ring = Math.max(5, Math.min(16, 3 + RING_GIRTH * g0));
    const data = lift(world, box, ks, [joint]);
    data.record = record;
    record.flexing = world.fragments.spawn({ data, flora: true, pivot: { x: px, y: py }, flex: { spring: ring * ring, damp: 2 * 0.22 * ring }, omega });
    if (!record.flexing) unflex(world, data);
  }
  // A limb that has rung down is put back as it grew - where it still has room; a plant felled
  // meanwhile lets it fall instead.
  function unflex(world, data) {
    const record = data.record;
    if (record) record.flexing = null;
    if (!record || record.felled) { fall(world, null, data, null); return; }
    for (let j = 0; j < data.x.length; j += 1) {
      const x = data.x[j], y = data.y[j];
      if ((PW.get(world, x, y) & ID_MASK) !== M.AIR || PW.getLayer(world, 'deco', x, y)) continue;
      PW.setLayer(world, 'deco', x, y, data.color[j]);
      PW.setFlag(world, x, y, PW.FLAG.FLORA);
      PW.setFlag(world, x, y, PW.FLAG.WOOD, data.byte[j] !== 0);
      PW.setFlag(world, x, y, PW.FLAG.CHARRED, data.byte[j] === 2);
    }
  }
  // The wood at (x, y): how far it runs across and up, and which is its thickness.
  // (looked along STEM_LOOK cells each way - whole cells, over k)
  const STEM_LOOK = sci(12);
  function stem(world, x, y) {
    let h = 1, v = 1;
    for (const d of [-1, 1]) {
      for (let k = 1; k < STEM_LOOK && isWood(world, x + d * k, y); k += 1) h += 1;
      for (let k = 1; k < STEM_LOOK && isWood(world, x, y + d * k); k += 1) v += 1;
    }
    return { h, v, across: Math.min(h, v), upright: v >= h };
  }
  // Snap the stem at (x, y): two rows across an upright stem, two columns across a lying bough,
  // thrown off as splinters (charcoal crumbles to ash and dust).
  // (CUT_ROWS rows - whole cells, over k - its splinters thrown up to CUT_V either way, CUT_UP up:
  // speeds, over k)
  const CUT_ROWS = sci(2), CUT_V = sc(0.5), CUT_UP = sc(8);
  function cut(world, particles, x, y) {
    // (its splinters by how thick the stem is there: see shed, N85)
    const { upright, across } = stem(world, x, y);
    for (let a = 0; a < CUT_ROWS; a += 1) {
      for (const d of [-1, 1]) {
        for (let k = d < 0 ? 0 : 1; k < STEM_LOOK; k += 1) {
          const cx = upright ? x + d * k : x + a, cy = upright ? y + a : y + d * k;
          if (!isWood(world, cx, cy)) break;
          const color = PW.getLayer(world, 'deco', cx, cy);
          if (particles && (PW.hash2(cx, cy) & 1) === 0) shed(particles, cx, cy, color, ((PW.hash3(cx, cy, 3) & 63) - 32) * CUT_V, -CUT_UP, false, world, across);
          PW.setLayer(world, 'deco', cx, cy, 0);
          PW.setFlag(world, cx, cy, PW.FLAG.FLORA | PW.FLAG.CHARRED | PW.FLAG.WOOD, false);
        }
      }
    }
  }
  // Footing: every tick a few plants have the ground under their feet looked at - a plant whose
  // ground has given way since (dug out, slid or washed away, a rubble heap it lay on run off)
  // settles. (held: how many of its feet - its foot columns, or for a fallen plant the places it
  // lay on - have something under them; -1 for a plant with no feet kept)
  const FOOTING_PER_TICK = 48;
  function heldBy(world, r) {
    let n = 0;
    if (r.foot) {
      for (let k = 0; k < r.foot.length; k += 1) if (r.foot[k] >= 0 && holds(world, r.footX0 + k, r.foot[k] + 1)) n += 1;
      return n;
    }
    if (!r.rest) return -1;
    for (let k = 0; k < r.rest.length; k += 2) if (bears(world, r.rest[k], r.rest[k + 1] + 1)) n += 1;
    return n;
  }
  function footing(world) {
    const list = world.flora;
    if (!list || !list.length) return;
    let i = world.floraFooting || 0;
    for (let c = Math.min(FOOTING_PER_TICK, list.length); c > 0; c -= 1, i += 1) {
      if (i >= list.length) i = 0;
      const r = list[i];
      if (r.felled) continue;
      const held = heldBy(world, r);
      if (held < 0) continue;
      if (r.held !== undefined && held < r.held) (world.floraDirty || (world.floraDirty = new Set())).add(r);
      r.held = held;
    }
    world.floraFooting = i;
  }
  // Plants lost - felled, uprooted, blown away, fallen with their ground - are remembered where they
  // stood (world.floraLost), so the ground can grow them back from the plants still standing round
  // it (see pw-life). (A dead tree is remembered without its kind: what grows there is whatever
  // grows round it.)
  const LOST_MAX = 4000;
  function noteLost(world) {
    const lost = world.floraLost || (world.floraLost = []);
    for (const r of world.flora) {
      if (!r.felled || r.fallen || (r.kind !== 'tree' && r.kind !== 'bush')) continue;
      lost.push({ x: r.anchorX, type: r.type === 'deadTree' ? null : r.type, size: r.grow ? r.grow.full : r.size, look: r.look || null, at: world.tick || 0 });
    }
    if (lost.length > LOST_MAX) lost.splice(0, lost.length - LOST_MAX);
  }
  // A plant stamped with unveil grows into view a few cells a tick: the wood from the base
  // upward - trunk, boughs, branches - then the leaves filling the crown, the same pattern the
  // buildings grow by (N23F). Struck, felled or uprooted part-grown, it stops where it stands.
  const UNVEIL_BUDGET = Math.max(1, Math.round(32 / (K * K)));   // (cells a tick: an area's, over k^2 - a plant grows in as long)
  function unveilStep(world) {
    const list = world.floraUnveiling;
    if (!list || !list.length) return;
    const { mat, width: W, height: H } = world;
    let budget = UNVEIL_BUDGET;
    for (let i = 0; i < list.length && budget > 0;) {
      const r = list[i], u = r.unveil;
      if (!u || r.felled || r.fallen || !(world.flora || []).includes(r)) { r.unveil = null; list.splice(i, 1); continue; }
      // (a paced plant lays only what its time has earned - see plant's grow)
      let allow = budget;
      if (u.pace) { u.acc = (u.acc || 0) + u.pace; allow = Math.min(budget, Math.floor(u.acc)); }
      let laid = 0;
      while (u.i < u.n && laid < allow) {
        const k = u.idx[u.i], color = u.color[u.i], wood = u.wood[u.i];
        u.i += 1;
        const wx = r.x + (k % r.width), wy = r.y + ((k / r.width) | 0);
        if (wx < 0 || wx >= W || wy < 0 || wy >= H) continue;
        const id = mat[wy * W + wx] & ID_MASK;
        if (id !== M.AIR && !(u.water && id === M.WATER)) continue;
        if (id === M.AIR && PW.getLayer(world, 'back', wx, wy)) continue;
        // (a cell already drawn - a bent limb put back in place, a neighbour's crown - wins:
        // what is filled stays, the unveiled cell is dropped)
        if (PW.getLayer(world, 'deco', wx, wy)) continue;
        PW.setLayer(world, 'deco', wx, wy, color);
        PW.setFlag(world, wx, wy, PW.FLAG.FLORA);
        if (wood) PW.setFlag(world, wx, wy, PW.FLAG.WOOD);
        laid += 1;
      }
      budget -= laid;
      if (u.pace) u.acc -= laid;
      if (u.i >= u.n) { r.unveil = null; list.splice(i, 1); } else i += 1;
    }
  }
  // The plants struck or shaken lately settle (a couple of milliseconds' worth a tick).
  function step(world, particles) {
    footing(world);
    unveilStep(world);
    const dirty = world.floraDirty;
    if (!dirty || !dirty.size) return 0;
    let n = 0, felled = 0;
    const t0 = performance.now();
    // (those dirty now: what settling them makes dirty again waits for the next tick - never
    // round and round in one)
    for (const record of Array.from(dirty)) {
      dirty.delete(record);
      settle(world, particles, record, record.from || null);
      record.from = null;
      if (record.felled) felled += 1;
      n += 1;
      if (!PW.DETERMINISTIC && performance.now() - t0 > 2) break;
    }
    if (felled) { noteLost(world); world.flora = world.flora.filter((r) => !r.felled); world.floraIndex = null; }
    return n;
  }
  // The plant drawn at (x, y), found through a coarse index of their boxes.
  function recordAt(world, x, y) {
    if (!world.flora || !(PW.getFlags(world, x, y) & PW.FLAG.FLORA)) return null;
    if (!world.floraIndex || world.floraIndex.count !== world.flora.length) {
      const index = new Map();
      for (const r of world.flora) for (let b = r.x >> 7; b <= (r.x + r.width) >> 7; b += 1) { let list = index.get(b); if (!list) index.set(b, list = []); list.push(r); }
      index.count = world.flora.length;
      world.floraIndex = index;
    }
    for (const r of world.floraIndex.get(x >> 7) || []) {
      if (!r.felled && x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height) return r;
    }
    return null;
  }

  // ---- Swaying in the wind (N9) ---------------------------------------------------------------------
  // Plants' leaves sway in the wind: a crown leans with it and swings about it, all together, its
  // patches of leaves fluttering a little out of step; the higher in the crown the more (the stem
  // and the boughs low down hardly move), a bush less than a tree, a tuft's blade tips most of all.
  // The wood stands. Neighbouring plants and blades swing a little after one another, so a gust is
  // seen running across a stand of trees or a meadow. Under SWAY_CALM nothing sways.
  // (Drawn by the renderer's leaf pass: for each leaf cell it takes leafSway once - how far it can
  // sway, how its swing is timed - and each frame looks up where it is in swayTable: in cells, a
  // packed (dx + 1) | (dy + 1) << 2, dx and dy each -1, 0 or 1.)
  // (at the scale: the wind's speeds over k; a crown's height and a blade's, lengths over k)
  const SWAY_CALM = sc(5);      // cells/s of wind under which nothing sways (a breath of air)
  const SWAY_FULL = sc(20);     // cells/s of wind (about 1.4 m/s) a crown sways fully in
  const SWAY_TALL = sc(70), SWAY_LOW = sc(6), BLADE_FOOT = sc(2), BLADE_SWAY = 2 * K;
  const SWAY_HZ = 0.55;         // swings a second
  const SWAY = new Uint8Array(16 * 256), SINE = new Float32Array(256);
  for (let k = 0; k < 256; k += 1) SINE[k] = Math.sin(k / 256 * Math.PI * 2);
  // (a leaf cell at (x, y): (amp << 8) | phase - amp 0..15, how far it sways, 0 not at all; phase
  // 0..255, where in its swing it is)
  function leafSway(world, x, y) {
    const f = PW.getFlags(world, x, y);
    if (!(f & PW.FLAG.FLORA) || (f & (PW.FLAG.WOOD | PW.FLAG.CHARRED))) return 0;
    const r = recordAt(world, x, y);
    const flutter = (PW.hash2(x >> 2, y >> 2) & 31) - 16;
    if (!r) {
      // (a tuft: its blade from the ground up - the tip swings, the foot stays)
      const up = world.groundTop[x] - y;
      return up < BLADE_FOOT ? 0 : Math.min(15, 4 + up * BLADE_SWAY) << 8 | ((x * 5 + flutter) & 255);
    }
    const tall = Math.max(SWAY_LOW, r.row - r.y), up = Math.max(0, r.row - y), share = Math.min(1, up / tall);
    const amp = Math.round(15 * share * Math.sqrt(share) * Math.min(1, 0.35 + tall / SWAY_TALL));
    return amp << 8 | ((r.anchorX * 3 + (PW.hash2(r.anchorX, 31) & 63) + flutter) & 255);
  }
  // (the table for this frame, by the wind and the time t, in seconds)
  function swayTable(world, t) {
    const wind = world.wind || 0, calm = Math.abs(wind) < SWAY_CALM;
    const w = Math.min(1.5, Math.abs(wind) / SWAY_FULL), dir = wind < 0 ? -1 : 1;
    // (the swing, and the gusts coming and going on it)
    const turn = Math.floor(t * SWAY_HZ * 256) & 255, gust = 0.7 + 0.3 * SINE[Math.floor(t * 0.13 * 256) & 255];
    for (let amp = 0; amp < 16; amp += 1) {
      const a = amp / 15 * w * gust;
      for (let ph = 0; ph < 256; ph += 1) {
        let dx = 0, dy = 0;
        if (!calm && amp) {
          // (leaning with the wind, swinging about that; swung far, a leaf at the top dips)
          const d = a * (0.55 * dir + 0.75 * SINE[(ph + turn) & 255]);
          dx = d > 0.5 ? 1 : d < -0.5 ? -1 : 0;
          dy = (d > 1.1 || d < -1.1) && amp > 9 ? 1 : 0;
        }
        SWAY[amp << 8 | ph] = (dx + 1) | (dy + 1) << 2;
      }
    }
    return SWAY;
  }
  const swayCalm = (world) => Math.abs(world.wind || 0) < SWAY_CALM;
  // After a blast or a slide: the plants it reached settle - whatever lost its footing or was cut
  // off comes down with the ground. Grass and flowers left in the air drop too.
  // (tufts: the box grass and flowers are looked at in, when it is smaller than the plants' - a
  // slide's reaches far up for tall trees, but a tuft stands only a few cells over its ground)
  const TRUNK_STEP = sc(3);     // (cells between the looks along a trunk for the air through it: over k)
  function afterBlast(world, particles, box, from = null, tufts = box) {
    if (!world.flora) return 0;
    let felled = 0;
    const { mat, width: W } = world;
    dropTufts(world, particles, tufts);
    for (const record of world.flora) {
      if (record.x > box.x1 || record.x + record.width < box.x0 || record.y > box.y1 || record.y + record.height < box.y0) continue;
      // (only a plant that was hit, or whose footing or trunk is gone, needs looking at closely)
      let shaken = record.hit;
      if (!shaken && record.foot) {
        for (let k = 0; k < record.foot.length && !shaken; k += 1) if (record.foot[k] >= 0 && !holds(world, record.footX0 + k, record.foot[k] + 1)) shaken = true;
      }
      if (!shaken && record.rest) shaken = heldBy(world, record) < record.rest.length / 2;
      if (!shaken && record.trunk) {
        const { x0, y0, x1, y1 } = record.trunk;
        const steps = Math.max(2, Math.round(Math.abs(y1 - y0) / TRUNK_STEP));
        const open = (x, y) => (mat[y * W + x] & ID_MASK) === M.AIR && !PW.getLayer(world, 'deco', x, y);
        for (let s = 0; s <= steps && !shaken; s += 1) {
          const x = Math.round(x0 + (x1 - x0) * s / steps), y = Math.round(y0 + (y1 - y0) * s / steps);
          if (open(x, y) && open(x - 1, y) && open(x + 1, y)) shaken = true;
        }
      }
      // A blast that reached it pushes it: knocked over whole, or close to a strong one, broken
      // apart at its boughs and trunk.
      if (from && from.r && record.blasted) {
        record.blasted = false; record.hit = false;
        blastTree(world, particles, record, from);
        if (record.felled) felled += 1;
        continue;
      }
      if (!shaken) continue;
      record.hit = false;
      // (a blast's at once; a slide's over the next few ticks - it can shake a whole forested
      // flank at once)
      if (!particles || from) { settle(world, particles, record, from); if (record.felled) felled += 1; continue; }
      record.from = from;
      (world.floraDirty || (world.floraDirty = new Set())).add(record);
    }
    if (felled) { noteLost(world); world.flora = world.flora.filter((record) => !record.felled); world.floraIndex = null; }
    return felled;
  }
  // A blast of radius r and power p at (from.x, from.y) reached the plant. How hard it pushed it:
  // its strength over its distance from the plant. The wave takes most of its leaves first, the
  // more the harder it pushed. Close to a strong blast the plant is broken apart - its trunk and
  // boughs snap where the blast reached them. A blast at its base that its trunk cannot bear there
  // (the push on it there over its thickness) snaps it off its roots. Otherwise it stands. What is
  // snapped off comes apart by branch and is flung away (see settle and fall).
  // (at the scale: girths and lengths over k - BLAST_GRID the cells between the places looked at in
  // its reach, the base looked at BASE_LOW to BASE_HIGH cells over the roots)
  const BASE_SNAP = sc(6);      // a push of 1 snaps a trunk this many cells across at its base
  const push = (from, d) => from.power * from.r / (d + from.r * 0.5);
  const LOG_LENGTH = sci(30), TRUNK_ACROSS = sc(6), BLAST_GRID = sci(6), BASE_LOW = sci(3), BASE_HIGH = sci(8);
  function blastTree(world, particles, record, from) {
    const nx = Math.max(record.x, Math.min(record.x + record.width, from.x)), ny = Math.max(record.y, Math.min(record.y + record.height, from.y));
    const d = Math.hypot(from.x - nx, from.y - ny), near = d < from.r * 0.6 && from.power >= 1;
    const box = cellsOf(world, record);
    blowLeaves(world, particles, box, from, near ? (dd) => Math.max(0.5, 0.95 - dd * 0.3) : () => Math.min(0.9, push(from, d) * 0.6));
    if (near) {
      const { left, top, w, n, kind } = box;
      for (let k = 0; k < n; k += 1) {
        if (kind[k] !== 1) continue;
        const x = left + (k % w), y = top + ((k / w) | 0);
        if (x % BLAST_GRID || y % BLAST_GRID || Math.hypot(x - from.x, y - from.y) > from.r) continue;
        // (its boughs snapped all through; its trunk - stout enough to stand the heart of the blast
        // whole - broken into logs a couple of metres long, N85)
        if (isWood(world, x, y) && (y % LOG_LENGTH === 0 || stem(world, x, y).across < TRUNK_ACROSS)) cut(world, particles, x, y);
      }
    }
    if (!record.fallen && record.kind === 'tree' && record.foot) {
      // (the trunk a little over its roots)
      for (let y = record.row - BASE_LOW; y >= record.row - BASE_HIGH; y -= 1) {
        if (!isWood(world, record.anchorX, y)) continue;
        if (push(from, Math.hypot(record.anchorX - from.x, y - from.y)) * BASE_SNAP >= stem(world, record.anchorX, y).across) cut(world, particles, record.anchorX, y);
        break;
      }
    }
    settle(world, particles, record, from);
  }
  // A plant or a piece of one comes to rest: drawn again where it lies, as a fallen plant of its own
  // that can burn, be struck and be knocked about again. Where it was pressed into the ground or
  // into another plant, its twigs and leaves bend up out of it to lie along it, as far as their
  // girth lets them (see bendReach); what cannot bend so far is broken off, splintered. Its wood
  // lies over other plants' leaves.
  const REST_POINTS = 24;       // places it lies on, kept to look at again (see footing)
  // (wood lies up to LIE_UP cells up on what it is pressed into - whole cells, over k; what breaks
  // off is thrown LIE_SPLINTER_UP up, a speed over k)
  const LIE_UP = sci(2), LIE_SPLINTER_UP = sc(10);
  function land(world, particles, data, piece) {
    const { mat, width: W, height: H } = world;
    // (one come to rest floating lies in the water as it floated, its wood and leaves part under
    // the surface: see pw-fragments' buoy)
    const floating = !!piece && piece.floatedAt !== undefined && piece.age - piece.floatedAt < 0.5;
    const room = (x, y, wood) => {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || PW.getLayer(world, 'back', x, y)) return false;
      const id = mat[y * W + x] & ID_MASK;
      if (id !== M.AIR && !(floating && id === M.WATER)) return false;
      if (!PW.getLayer(world, 'deco', x, y)) return true;
      const f = PW.getFlags(world, x, y);
      return wood && (f & PW.FLAG.FLORA) !== 0 && !woodFlag(f);
    };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const kept = [];
    for (let j = 0; j < data.x.length; j += 1) {
      const x = data.x[j], wood = data.byte[j] !== 0;
      let y = data.y[j];
      if (!room(x, y, wood)) {
        // (any wood lies a cell or two up on what it came to rest pressed into: it stays whole)
        const reach = wood ? Math.max(LIE_UP, bendReach(data.girth ? data.girth[j] || 1 : 1)) : LEAF_BEND;
        let d = 1;
        while (d <= reach && !room(x, y - d, wood)) d += 1;
        if (d > reach) {
          if (particles && wood && (j & 3) === 0) particles.spawn(x + 0.5, y - 0.5, ((PW.hash2(x, y) & 63) - 32) * CUT_V, -LIE_SPLINTER_UP, WOOD_DEBRIS, data.color[j], PW.PARTICLE.LAND, 6);
          continue;
        }
        y -= d;
      }
      PW.setLayer(world, 'deco', x, y, data.color[j]);
      PW.setFlag(world, x, y, PW.FLAG.FLORA);
      PW.setFlag(world, x, y, PW.FLAG.WOOD, wood);
      PW.setFlag(world, x, y, PW.FLAG.CHARRED, data.byte[j] === 2);
      kept.push(x, y);
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (!kept.length) return null;
    const width = x1 - x0 + 1, height = y1 - y0 + 1, mask = new Uint8Array((width * height + 7) >> 3);
    const lies = [];
    for (let j = 0; j < kept.length; j += 2) {
      const x = kept[j], y = kept[j + 1], k = (y - y0) * width + (x - x0);
      mask[k >> 3] |= 1 << (k & 7);
      if (woodFlag(PW.getFlags(world, x, y)) && bears(world, x, y + 1)) lies.push(x, y);
    }
    const rest = [];
    for (let k = 0, stride = Math.ceil(lies.length / 2 / REST_POINTS) * 2; k < lies.length; k += stride) rest.push(lies[k], lies[k + 1]);
    const record = { kind: 'tree', type: 'fallen', fallen: true, anchorX: (x0 + x1) >> 1, row: y1, x: x0, y: y0, width, height, mask, foot: null, footX0: 0, trunk: null, rest: Int32Array.from(rest) };
    (world.flora || (world.flora = [])).push(record);
    world.floraIndex = null;
    // (leaves it came down with whose wood was splintered off, lying on nothing, fall on; and if
    // none of its wood lies on anything, it is looked at again - see settle)
    looseAround(world, particles, record);
    if (!rest.length) (world.floraDirty || (world.floraDirty = new Set())).add(record);
    void piece;
    return record;
  }
  // Grass blades and flowers whose ground is gone (no plant cell or solid ground under them, and
  // not part of a tree or bush) drop away as leaves.
  const TUFT_TALL = sci(30);    // (a tuft's height at most: whole cells, over k)
  function dropTufts(world, particles, box) {
    const { mat, width: W } = world;
    const inPlant = (x, y) => (world.flora || []).some((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
    const F = PW.PARTICLE;
    const { CHUNK_SHIFT, CHUNK_MASK } = PW, size = 1 << CHUNK_SHIFT;
    const x0 = Math.max(1, Math.floor(box.x0)), x1 = Math.min(W - 2, Math.ceil(box.x1));
    const y0 = Math.max(1, Math.floor(box.y0)), y1 = Math.min(world.height - 2, Math.ceil(box.y1));
    // (chunk by chunk: one with no plant marks at all - most of a mountain's inside - is passed over)
    for (let cy = y0 >> CHUNK_SHIFT; cy <= y1 >> CHUNK_SHIFT; cy += 1) for (let cx = x0 >> CHUNK_SHIFT; cx <= x1 >> CHUNK_SHIFT; cx += 1) {
      const flags = world.flags[cy * world.chunksX + cx];
      if (!flags) continue;
      for (let x = Math.max(x0, cx * size); x <= Math.min(x1, cx * size + size - 1); x += 1) for (let y = Math.max(y0, cy * size); y <= Math.min(y1, cy * size + size - 1); y += 1) {
        if (!(flags[(y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK] & PW.FLAG.FLORA) || !PW.getLayer(world, 'deco', x, y)) continue;
        const below = mat[(y + 1) * W + x] & ID_MASK;
        if (PW.mat.phase[below] >= PW.PHASE.POWDER || PW.getLayer(world, 'deco', x, y + 1) || inPlant(x, y)) continue;
        // (the whole tuft above it goes)
        for (let k = y; k >= y - TUFT_TALL && (PW.getFlags(world, x, k) & PW.FLAG.FLORA) && PW.getLayer(world, 'deco', x, k); k -= 1) {
          const color = PW.getLayer(world, 'deco', x, k);
          PW.setLayer(world, 'deco', x, k, 0);
          PW.setFlag(world, x, k, PW.FLAG.FLORA | PW.FLAG.WOOD | PW.FLAG.CHARRED, false);
          if (particles && F && (PW.hash2(x, k) & 3) === 0) particles.spawn(x + 0.5, k + 0.5, sc((PW.hash2(k, x) & 63) - 32), -LIE_SPLINTER_UP, 0, color, F.LEAF, 1.5);
        }
      }
    }
  }

  // ---- Wild growth -----------------------------------------------------------------------------------
  function grassTufts(world, random, blocked) {
    const meadow = PW.createNoise1D(random.int(1, 1e9), 260);
    const clumping = PW.createNoise1D(random.int(1, 1e9), 9);
    for (let x = 2; x < world.width - 2; x += 1) {
      if (blocked[x]) continue;
      const y = world.groundTop[x];
      if ((PW.get(world, x, y) & ID_MASK) !== M.GRASS) continue;
      const tall = Math.max(0, meadow(x * SK())) * 9;
      const clump = clumping(x * SK()) + ((PW.hash2(x, 3) & 15) - 7.5) / 20;
      if (clump < -0.25) continue;
      const h = Math.round(2 + clump * 4 + tall * (0.6 + (PW.hash2(x, 5) & 7) / 14));
      tuft(world, x, y, h);
    }
  }
  // One tuft of grass blades (and now and then a flower) on the grass cell at (x, y). Every cell
  // is marked as plant matter, so it can burn.
  const BLADES = [[88, 124, 54], [64, 96, 42], [100, 136, 62], [76, 110, 48], [110, 140, 66]];
  const FLOWERS = [[226, 220, 206], [236, 200, 70], [180, 120, 210], [220, 96, 110], [150, 190, 240]];
  function tuft(world, x, y, h) {
    const k1 = SK();
    if (k1 > 1) h = Math.max(1, Math.round(h / k1));   // (h in today's cells)
    const plantCell = (cx, cy, color) => {
      if ((PW.get(world, cx, cy) & ID_MASK) !== M.AIR || PW.getLayer(world, 'deco', cx, cy)) return false;
      PW.setLayer(world, 'deco', cx, cy, color);
      PW.setFlag(world, cx, cy, PW.FLAG.FLORA);
      PW.setFlag(world, cx, cy, PW.FLAG.CHARRED, false);
      return true;
    };
    const color = BLADES[PW.hash2(x, 9) % BLADES.length];
    const lean = (PW.hash2(x, 11) & 3) === 0 ? ((PW.hash2(x, 13) & 1) ? 1 : -1) : 0;
    let drawn = 0;
    for (let i = 1; i <= h; i += 1) {
      const bx = x + (lean && i > h * 0.6 ? lean : 0);
      const k = i === h ? 1.15 : i < 2 ? 0.85 : 1;
      if (!plantCell(bx, y - i, shadeColor(color, k))) break;
      drawn += 1;
    }
    if (drawn === h && (PW.hash2(x, 17) % 97) === 0 && h >= (k1 > 1 ? 1 : 3)) {
      const f = FLOWERS[PW.hash2(x, 19) % FLOWERS.length];
      const top = y - h - 1;
      plantCell(x, top, rgb(f[0], f[1], f[2]));
      if (k1 === 1) {
        plantCell(x + 1, top, rgb(f[0], f[1], f[2]));
        plantCell(x, top - 1, shadeColor(f, 1.12));
        plantCell(x + 1, top + 1, rgb(236, 210, 80));
      }
    }
    return drawn;
  }

  // Columns taken by settlements (streets, runways, fields, pumps, defences) and by the mountain
  // outposts' and bunkers' works, plus a margin.
  function blockedColumns(world, margin = 24) {
    const blocked = new Uint8Array(world.width);
    for (const holding of [...(world.settlements || []), ...(world.outposts || []), ...(world.bunkers || [])]) {
      for (const [a, b] of holding.footprints || [[holding.streetLeft, holding.streetRight]]) {
        for (let x = Math.max(0, Math.round(a) - margin); x <= Math.min(world.width - 1, Math.round(b) + margin); x += 1) blocked[x] = 1;
      }
    }
    return blocked;
  }

  // Wild vegetation, generated after the settlements so it grows on the final, terraced ground.
  function generateVegetation(world, layout, seed) {
    const random = PW.createRandom(seed + 991);
    const W = world.width;
    // (the rescale: spacing, margins and reaches in world cells; plant sizes stay in today's cells)
    const KS = SK(), Lv = (n) => n / KS;
    const Lvi = (n) => (KS === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / KS)));
    const blocked = blockedColumns(world, Lvi(24));
    // (the labyrinth's mouths: a tree planted straddling an adit's opening left foot columns
    // over the hole - 12 floating dead-tree columns on seed 11's tree line, 12-13)
    if (layout.labyrinth && layout.labyrinth.adits) {
      for (const a of layout.labyrinth.adits) {
        for (let x = Math.max(0, Math.round(a.mouth) - Lvi(40)); x <= Math.min(W - 1, Math.round(a.mouth) + Lvi(40)); x += 1) blocked[x] = 1;
      }
    }
    // (and MADE GROUND: nothing grows on a road's bed, its aprons and banks - foundation laid over the
    // land, which groundTop does not read (it holds the natural surface). A plant set by groundTop under
    // a road's apron fill stood its rows lower than the fill it was drawn around, its flare hanging -
    // s3's birch at 10619 by the labyrinth road's east apron, once the side road's mouth there went
    // plain, 12-17 4i)
    for (let x = 0; x < W; x += 1) {
      const g = world.groundTop[x];
      for (let y = Math.max(2, g - Lvi(120)); y <= g; y += 1) {
        const id = PW.get(world, x, y) & PW.ID_MASK;
        if (id === M.AIR || PW.mat.phase[id] <= PW.PHASE.GAS) continue;
        if (id === M.FOUNDATION) blocked[x] = 1;
        break;
      }
    }
    // (and a road's OPEN WAY - where the land stands within its clearance of its floor, the cut and its
    // banks - with a margin: a tree on a cut's lip hung a root column over the cut, s7 7911 and 8699)
    const CLR = (PW.roadTunnels && PW.roadTunnels.CLEAR) || 96;
    for (const t of world.roadTunnels || []) {
      if (!t.floorAt) continue;
      for (let x = Math.max(0, t.a); x <= Math.min(W - 1, t.b); x += 1) {
        if (world.groundTop[x] < t.floorAt(x) - CLR) continue;
        for (let k = Math.max(0, x - Lvi(24)); k <= Math.min(W - 1, x + Lvi(24)); k += 1) blocked[k] = 1;
      }
    }
    const clearOf = (x, half) => {
      for (let k = Math.round(x - half); k <= x + half; k += Lvi(3)) if (k < 0 || k >= W || blocked[k]) return false;
      return true;
    };
    const nearWater = (x, margin) => layout.lakes.some((lake) => x > (lake.left ?? lake.x - lake.half) - margin
      && x < (lake.right ?? lake.x + lake.half) + margin);
    const topId = (x) => PW.get(world, x, world.groundTop[x]) & ID_MASK;
    const soil = (x) => { const id = topId(x); return id === M.GRASS || id === M.TOPSOIL || id === M.SOIL || id === M.CLAY; };
    const rocky = (x) => { const id = topId(x); return soil(x) || id === M.GRAVEL || id === M.STONE || id === M.SAND; };
    const slopeAt = (x) => Math.abs(world.groundTop[Math.min(W - 1, x + Lvi(8))] - world.groundTop[Math.max(0, x - Lvi(8))]) / (2 * Lvi(8));
    const forest = PW.createNoise1D(seed + 7, 600);
    const next = () => random.int(1, 2147483646);
    const feet = new Uint8Array(W);   // columns under trunks, roots and bushes: no boulder on them
    const footClear = (x, half) => { for (let k = Math.max(0, Math.round(x - half)); k <= Math.min(W - 1, x + half); k += 1) if (feet[k]) return false; return true; };
    const markFeet = (x0, x1, margin) => { for (let k = Math.max(0, Math.round(x0 - margin)); k <= Math.min(W - 1, x1 + margin); k += 1) feet[k] = 1; };
    const grow = (type, x, size) => {
      const record = plant(world, type, x, { seed: next(), size });
      if (record.foot) markFeet(record.footX0, record.footX0 + record.foot.length - 1, Lvi(6));
      return record;
    };

    // Trees and bushes, in forests of varying density.
    const stats = world.vegetationStats = { candidates: 0, water: 0, ground: 0, crowded: 0, rocks: 0, planted: 0, tops: {} };
    let trees = 0;
    for (let x = Lvi(80); x < W - Lvi(80);) {
      // (the wild land is mostly mountainside: forest closes in on its slopes, as in a valley)
      const density = forest(x * KS) + (layout.baseY - world.groundTop[x] > Lvi(120) ? 0.3 : 0);
      const gap = Lvi(density > 0.25 ? random.int(12, 28) : density > -0.2 ? random.int(26, 60) : random.int(50, 110));
      x += gap;
      // Skip straight over streets, runways and fields: only wild land is sampled.
      while (x < W - Lvi(80) && blocked[x]) x += 1;
      if (x >= W - Lvi(80)) continue;
      stats.candidates += 1;
      if (nearWater(x, Lvi(46))) { stats.water += 1; continue; }
      const slope = slopeAt(x);
      // Old scree is colonised by pioneers: here and there a conifer, a birch or a bush where the
      // apron has eased off; the rest of it stays bare.
      const pioneer = topId(x) === M.GRAVEL && slope < 1.2 && random() < 0.55;
      if (!soil(x) && !pioneer) { stats.ground += 1; stats.tops[PW.mat.names[topId(x)]] = (stats.tops[PW.mat.names[topId(x)]] || 0) + 1; continue; }
      // (high on a mountain only conifers and dead snags hold on, near the tree line)
      const altitude = Math.max(layout.baseY - world.groundTop[x], layout.relief && layout.relief[x] > 0.5 ? Lvi(540) : 0);
      const roll = random();
      let type, size;
      if (pioneer) { type = roll < 0.55 ? 'conifer' : roll < 0.75 ? 'birch' : 'bush'; size = type === 'bush' ? random.range(12, 22) : random.range(90, 170); }
      else if (slope > 1.5) { type = 'bush'; size = random.range(12, 24); }
      else if (altitude > Lvi(520)) { type = roll < 0.55 ? 'deadTree' : 'conifer'; size = type === 'deadTree' ? random.range(70, 130) : random.range(110, 190); }
      else if (altitude > Lvi(260) || slope > 1) { type = roll < 0.7 ? 'conifer' : 'broadleaf'; size = type === 'conifer' ? random.range(150, 290) : random.range(120, 200); }
      else if (roll < 0.5) { type = 'broadleaf'; size = random.range(120, 230); }
      else if (roll < 0.72) { type = 'conifer'; size = random.range(140, 260); }
      else if (roll < 0.86) { type = 'birch'; size = random.range(110, 180); }
      else { type = 'bush'; size = random.range(18, 38); }
      size = tall(type, size);
      const half = type === 'bush' ? size * 1.6 : type === 'conifer' ? size * 0.3 : size * 0.55;
      if (!clearOf(x, Lv(half * 0.75))) { stats.crowded += 1; continue; }
      if (!footClear(x, Lv(type === 'bush' ? half : size * 0.08))) { stats.rocks += 1; continue; }
      grow(type, x, size);
      stats.planted += 1;
      if (type !== 'bush') trees += 1;
      // Undergrowth around trunks.
      if (random() < 0.6) {
        const bx = x + Lvi(random.int(-60, 60));
        const bushSize = random.range(14, 30);
        if (bx > Lvi(40) && bx < W - Lvi(40) && soil(bx) && slopeAt(bx) < 1.6 && !nearWater(bx, Lvi(40)) && clearOf(bx, Lv(bushSize * 1.6)) && footClear(bx, Lv(bushSize * 1.6))) {
          grow('bush', bx, bushSize);
        }
      }
    }
    // The wild land always holds some woodland: more trees on gentle soil if chance left too few.
    for (let i = 0; i < 12000 && trees < MIN_TREES; i += 1) {
      const x = random.int(Lvi(80), W - Lvi(80));
      const scree = topId(x) === M.GRAVEL, slope = slopeAt(x);
      // (conifers hold on to mountainsides up to about 56°; broadleaves want gentler ground)
      if (blocked[x] || !(soil(x) || scree) || nearWater(x, Lvi(46)) || slope > 1.5) continue;
      const type = scree || slope > 1 || layout.baseY - world.groundTop[x] > Lvi(260) ? 'conifer' : random() < 0.6 ? 'broadleaf' : 'birch';
      const size = type === 'conifer' ? random.range(140, 240) : random.range(110, 190);
      const half = type === 'conifer' ? size * 0.3 : size * 0.55;
      // (hedgerow trees may stand close to fields and streets, their crowns reaching over)
      if (!clearOf(x, Lv(half * 0.35)) || !footClear(x, Lv(size * 0.08))) continue;
      grow(type, x, size);
      stats.planted += 1;
      trees += 1;
    }
    // Boulders (more on high and steep ground, scree), settled into the slope and kept off the
    // roots. Rocks big enough to hide a crouched trooper are solid cover; pebbles stay scenery.
    const coverRock = (x, size) => {
      const row = world.groundTop[x];
      const rock = PW.props.surfaceBoulder(PW.createRandom(next()), size, PW.props.floorProfile(world, x, row, row - Math.round(Lv(size) * 2) - Lvi(40)));
      const record = PW.props.place(world, rock, x, row, { kind: 'boulder', setting: 'surface' });
      if (record) markFeet(record.x0, record.x1, Lvi(4));
      return !!record;
    };
    // Rocks gather where mountains shed them: thick near the summits and on the talus at their
    // feet, few out on the flats.
    const talus = layout.talus || [];
    const rockiness = (x) => {
      const high = layout.relief ? Math.max(0, Math.min(1, (layout.relief[x] - 0.55) / 0.3)) : 0;
      const foot = talus.some((a) => x >= a.x0 - Lvi(30) && x <= a.x1 + Lvi(30)) ? 1 : 0;
      return 0.18 + 0.82 * Math.max(high, foot);
    };
    let cover = 0;
    for (let i = 0, n = Math.round(1100 * W * KS / 16384); i < n; i += 1) {
      const x = random.int(Lvi(60), W - Lvi(60));
      if (random() > rockiness(x)) continue;
      if (blocked[x] || !rocky(x) || nearWater(x, Lvi(8))) continue;
      const altitude = layout.baseY - world.groundTop[x];
      let size = random.range(8, altitude > Lvi(300) ? 26 : 20);
      if (!clearOf(x, Lv(size) + Lvi(6)) || !footClear(x, Lv(size) + Lvi(4))) continue;
      // A big rock only rests where it would not roll (under ~35 degrees); on steeper ground only
      // small stones stay put.
      const sr = Lv(size);
      const lie = Math.abs(world.groundTop[Math.min(W - 1, x + Math.round(sr))] - world.groundTop[Math.max(0, x - Math.round(sr))]) / (2 * sr);
      if (lie > 1.2) size = random.range(5, 9);
      if (size >= 11 && PW.props) {
        if (coverRock(x, size)) cover += 1;
      } else {
        grow('boulder', x, size);
      }
    }
    // The wild land always holds a few rocks big enough to shelter a crouched trooper: more tries
    // on gentle ground if chance left too few.
    const why = stats.coverMisses = { blocked: 0, ground: 0, slope: 0, crowded: 0, place: 0 };
    for (let i = 0; i < 12000 && cover < MIN_COVER_ROCKS; i += 1) {
      const x = random.int(Lvi(60), W - Lvi(60)), size = random.range(11, 15);
      if (blocked[x]) { why.blocked += 1; continue; }
      if (!rocky(x) || nearWater(x, Lvi(8))) { why.ground += 1; continue; }
      if (slopeAt(x) > 1.3) { why.slope += 1; continue; }
      if (!clearOf(x, Lv(size)) || !footClear(x, Lv(size * 0.6))) { why.crowded += 1; continue; }
      if (coverRock(x, size)) cover += 1; else why.place += 1;
    }
    stats.cover = cover;
    // Reeds in the shallows and on the banks of lakes, rising from the bed.
    for (const lake of layout.lakes) {
      if (lake.left === undefined) continue;
      for (const [edge, inward] of [[lake.left, 1], [lake.right, -1]]) {
        const spots = [];
        for (let d = -Lvi(24); d <= Lvi(70); d += 1) {
          const x = edge + inward * d;
          // (and not where a boulder already sits on the bank)
          if (x < 2 || x >= W - 2 || blocked[x] || !footClear(x, Lvi(10))) continue;
          const surface = world.groundTop[x];
          const bed = PW.supportBelow(world, x, surface, true);
          const depth = bed - surface;
          const wet = (PW.get(world, x, surface) & ID_MASK) === M.WATER;
          // In the shallows, or on the bank right at the waterline (not up a steep bank, whose loose
          // shore sand slides down into the lake).
          if ((wet && depth <= Lvi(22)) || (!wet && d < 0 && lake.level - surface <= Lvi(5) && (soil(x) || topId(x) === M.SAND) && slopeAt(x) <= 0.5)) spots.push(x);
        }
        let last = -100;
        for (const x of spots) {
          if (Math.abs(x - last) < Lvi(9) || random() < 0.55) continue;
          plant(world, 'reeds', x, { seed: next(), size: random.range(14, 34) });
          last = x;
        }
      }
    }
    grassTufts(world, random, blocked);
    layout.vegetation = world.flora;
    return world.flora;
  }

  PW.generateVegetation = generateVegetation;

  PW.flora = { drawAt, plant, fell, regenerate, afterBlast, strike, settle, step, recordAt, shed, land, cut, makeGround, frozenGround, FLAT, tuft, bendReach, AIR_DRAG, loose, splitPiece, unflex,
    leafSway, swayTable, swayCalm };
  PW.vegetation = { broadleaf, conifer, birch, bush, deadTree, boulder, reeds, stamp, createSprite, foliage, limb, trim, spanDrop, spanRise };
})();
