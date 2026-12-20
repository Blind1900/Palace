'use strict';
// Pixel world renderer. Chunks are rasterised once into small canvases (per level of detail) and
// redrawn only when their cells change. Zoom snaps to steps where every cell covers a whole number
// of screen pixels (or a whole power-of-two group of cells per pixel), so no pixel is ever split.
(function () {
  const PW = window.PW;
  const { M, ID_MASK, CHUNK, CHUNK_SHIFT, CHUNK_MASK, DIRTY_BASE, DIRTY_DECO } = PW;
  const { palettes, phase } = PW.mat;

  // Device pixels per cell. Below 1, each screen pixel shows a power-of-two block of cells.
  // (the rescale, PW.SCALE: a cell k times bigger in metres is drawn k times bigger on screen, so
  // every step shows the same metres as before - a trooper as tall on screen, coarser; as it was at
  // the default)
  const ZOOM_STEPS = [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 3, 4, 6, 8].map((z) => z * ((PW.SCALE && PW.SCALE.k) || 1));
  const MAX_LOD = 3;            // chunk rasters exist for 1, 1/2, 1/4 and 1/8 scale
  const OVERVIEW_LOD = 3;       // whole-map overview is stored at 1/8 scale
  const RASTER_BUDGET = 28;     // new chunk rasters per frame (the rest show a coarser placeholder)
  const RASTER_MS = 9;          // wall-clock cap on a frame's raster work (a buildLight-heavy
  // chunk costs far more than a bare one, so a count alone let a storm's re-rasters overrun;
  // past this the rest hold their stale raster a frame or two - invisible, and the frame holds)
  const OVERVIEW_MS = 3;        // the background overview refresh yields to a busy frame at this
  const CACHE_LIMIT = 1400;     // cached chunk canvases before least-recently-used eviction

  const SKY_TOP = [8, 13, 22];
  const SKY_HORIZON = [34, 50, 60];

  function makeCanvas(width, height) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    return canvas;
  }

  function createRenderer(canvas, world, options = {}) {
    const ctx = canvas.getContext('2d', { alpha: false });
    const camera = { x: 0, y: 0, zoom: 1, zoomIndex: 4, fitZoom: 1 };
    const view = { width: 1, height: 1, dpr: 1 };
    const cache = new Map();   // key -> { canvas, version, used }
    let frame = 0;
    let rastersThisFrame = 0, rasterT0 = 0;

    // ---- Cell colour (tunnel network lab shading) --------------------------------------------
    const { mat, width: W } = world;
    const groundTop = world.groundTop;
    // Original surface line: depth darkening is measured from it so craters don't recolour rock.
    const surface0 = world.surface0 || groundTop;
    // 256 = full brightness. Rock darkens by up to 28% over the first 1260 cells of depth.
    const depthTone = new Uint16Array(world.height + 1);
    for (let depth = 0; depth <= world.height; depth += 1) depthTone[depth] = Math.round(256 * (1 - Math.min(0.28, depth / 1260)));
    // Wavy strata bands, 27 cells tall.
    const bandWobble = new Int16Array(W);
    for (let x = 0; x < W; x += 1) bandWobble[x] = Math.round(9 * Math.sin(x / 33) + 4 * Math.sin(x / 151 + 1.3));
    const BAND_TONES = [256, 241, 266];
    const natural = new Uint8Array(64), banded = new Uint8Array(64);
    for (const id of [M.GRASS, M.TOPSOIL, M.SOIL, M.CLAY, M.GRAVEL, M.STONE, M.BEDROCK, M.SAND, M.LOOSE_SOIL, M.LOOSE_STONE]) natural[id] = 1;
    for (const id of [M.SOIL, M.CLAY, M.GRAVEL, M.STONE]) banded[id] = 1;
    // Subsoil country (pw-gen-terrain): each column's tint of the subsoil colours (brown earth,
    // pale loess, red laterite). Loess stands in vertical joints: short darker streaks down it.
    const soil = world.soil || null;
    const tinted = new Uint8Array(64);
    for (const id of [M.SOIL, M.CLAY, M.LOOSE_SOIL]) tinted[id] = 1;
    function soilShade(color, x, y, k) {
      const i = x * 3;
      if (soil.loess[x] > 0.5 && (PW.hash2(x, (y / 7) | 0) & 15) === 0) k = k * 230 >> 8;
      // The belt colours are weathering crusts: they fade back to plain earth with depth.
      const fade = Math.max(0, 340 - Math.max(0, y - surface0[x]));
      const t = (i3) => 256 + ((soil.tint[i3] - 256) * fade / 340 | 0);
      const r = Math.min(255, ((color & 255) * t(i) >> 8) * k >> 8);
      const g = Math.min(255, ((color >>> 8 & 255) * t(i + 1) >> 8) * k >> 8);
      const b = Math.min(255, ((color >>> 16 & 255) * t(i + 2) >> 8) * k >> 8);
      return (0xff000000 | b << 16 | g << 8 | r) >>> 0;
    }
    // Grass roots: pale strands from the turf down into the dark topsoil, two to five cells long,
    // in about one column in three, fading into the soil at their tips.
    const ROOT = [112, 96, 66];
    function rootDepth(x, y) {
      for (let d = 1; d <= 5; d += 1) if ((mat[(y - d) * W + x] & ID_MASK) === M.GRASS) return d;
      return 0;
    }
    // Massif rock (pw-gen-terrain's foot line): the body of a mountain is one rock mass, not
    // country strata. Grey granite parted by two wandering families of joints into blocky masses,
    // each mass in a slightly different tone, with sparse rusty iron stains and a pale weathered
    // crust along the open faces. Gravel in the massif (scree, talus) is the same rock broken
    // small, so the walls and the rubble under them read as one stone.
    const massifBottom = world.massifBottom || null;
    const GRANITE_PAL = [[106, 104, 99], [100, 98, 94], [112, 110, 104], [96, 94, 90], [108, 106, 100], [102, 100, 96], [115, 113, 106], [98, 96, 92]];
    const SCREE_PAL = [[118, 114, 106], [104, 101, 95], [126, 122, 113], [98, 95, 90], [121, 117, 108], [108, 105, 98], [130, 126, 116], [101, 98, 92]];
    function rockColor(id, m, x, y, h, g, dk) {
      // The joints wander, and most segments have healed shut, so the rock parts into uneven
      // blocky masses rather than a laid wall of even courses.
      const wob = bandWobble[x] * 0.5 + 4 * Math.sin(0.043 * x + 0.071 * y) + 2.5 * Math.sin(0.013 * x - 0.027 * y);
      const u = 0.44 * x - 0.9 * y + wob, v = 0.9 * x + 0.44 * y + wob * 0.6;
      const iu = Math.floor(u / 17), iv = Math.floor(v / 29);
      let k = (230 + (PW.hash2(iu, iv ^ 0x9e37) & 3) * 13) * dk >> 8;
      // Joint lines part the solid rock; broken rock (gravel) has no joints left to show.
      if (id !== M.GRAVEL) {
        const open = u - iu * 17 < 1.4 ? PW.hash2(iu * 3 + 1, iv) : v - iv * 29 < 1.4 ? PW.hash2(iu, iv * 5 + 2) : 0;
        if (open && (open & 7) < 5) k = k * 192 >> 8;
      }
      k = k * grainTone(g) >> 8;
      if ((h & 63) === 0) k = k * 204 >> 8;   // dark mineral flecks
      if (y - groundTop[x] < 10) k = k * 272 >> 8;
      const c = (id === M.GRAVEL ? SCREE_PAL : GRANITE_PAL)[(m >> 6) * 2 + (h & 1)];
      // Rusty iron stains in patches, their edges frayed cell by cell.
      if ((PW.hash2(x >> 4, (y >> 4) ^ 0x150) & 15) === 0 && (h >> 2 & 3) !== 0) return toned([c[0] * 1.2, c[1] * 0.94, c[2] * 0.72], k);
      return toned(c, k);
    }
    const voidColor = [30, 24, 19];
    const waterTop = PW.abgr(128, 186, 236);
    const waterBase = [52, 120, 200];
    const oreSpark = PW.abgr(240, 210, 255), pebble = [114, 96, 74];
    const liningBase = [191, 123, 25];

    function toned(rgb, k) {
      const r = Math.min(255, rgb[0] * k >> 8), g = Math.min(255, rgb[1] * k >> 8), b = Math.min(255, rgb[2] * k >> 8);
      return (0xff000000 | b << 16 | g << 8 | r) >>> 0;
    }
    function shade(color, k) {
      const r = Math.min(255, (color & 255) * k >> 8), g = Math.min(255, (color >>> 8 & 255) * k >> 8);
      const b = Math.min(255, (color >>> 16 & 255) * k >> 8);
      return (color & 0xff000000 | b << 16 | g << 8 | r) >>> 0;
    }
    const grainOf = (h) => h >>> 13 & 15;
    const grainTone = (g) => g < 3 ? 236 : g > 13 ? 271 : 256;
    function openAt(x, y) {
      if (x < 0 || y < 0 || x >= W || y >= world.height) return false;
      return (mat[y * W + x] & ID_MASK) === M.AIR;
    }

    // Ore is a mass of crystals: a jittered 5-cell grid of crystals, each with a facet lit from the
    // upper left and a darker one in shade, dark seams between crystals, colour zoned like
    // amethyst from a pale quartz selvage at the vein wall to lavender crystal and a deep purple
    // core (variants 0-2), with sparkling crystal points (variant 3).
    // Ore is crystal: the generator lays out each crystal's faces in the cell variants (0 pale
    // selvage, 1 a lit face, 2 a shaded face, 3 a bright point), drawn as clean tones with only a
    // faint grain, so the facets read sharply.
    const ORE_ZONES = [[214, 204, 234], [188, 132, 240], [112, 58, 172], [238, 212, 255]];
    function oreColor(x, y, variant, h) {
      if (variant === 3 && (h & 3) === 0) return oreSpark;
      return toned(ORE_ZONES[variant], (grainTone(grainOf(h)) + 256) >> 1);
    }

    // ---- Daylight in caves and hollows ------------------------------------------------------------
    // Open air under the ground line is dark - a cave, a blasted hollow, the space under an
    // overhang or a thin roof - but daylight gets in at its mouth and fades away into it smoothly,
    // never in hard-edged blocks: further sideways than down, and least up under a ceiling (it
    // falls in from the sky). It is the distance in from the open sky through open cells, weighted
    // so (an anisotropic chamfer distance), worked out over each raster and a margin round it, so
    // it carries on across chunks. How dark the air is there: 255 deep in, 0 at the mouth.
    const LIGHT_REACH = 150;      // chamfer units it fades over (3 a cell sideways: 50 cells)
    const LIGHT_PAD = 52;         // cells of margin round a raster that light can come in from
    const L_SIDE = 3, L_DOWN = 4, L_UP = 6, L_DOWN_DIAG = 5, L_UP_DIAG = 7;
    const passesLight = PW.mat.passesLight;
    // (open air under the ground line with nothing behind it: drawn dark, as a cave)
    const voidAt = (x, y) => (mat[y * W + x] & ID_MASK) !== M.AIR && !gasAlpha[mat[y * W + x] & ID_MASK] ? false
      : y >= groundTop[x] && !PW.getLayer(world, 'back', x, y);
    const dark = new Uint8Array(256);   // darkness by distance
    for (let d = 0; d < 256; d += 1) { const t = Math.min(1, d / LIGHT_REACH); dark[d] = Math.round(255 * t * t * (3 - 2 * t)); }
    // The field being drawn from: distances on a grid of samples `step` cells apart from (ox, oy)
    // (a coarse raster's own sample grid), or a chunk's stored darkness (see chunkDark).
    const field = { on: false, ox: 0, oy: 0, w: 0, h: 0, step: 1, d: null, blocked: null, stored: null, sx: 0, sy: 0 };
    const chunkDark = new Map();        // chunk -> its cells' darkness, from its last full raster
    // Work out the field for the raster [rx0..rx1] x [ry0..ry1] sampled every `step` cells (first
    // sample at rx0 + step / 2). False when there is no dark air in it (nothing to light).
    function buildLight(rx0, ry0, rx1, ry1, step) {
      field.on = false; field.stored = null;
      const half = step >> 1;
      let any = false;
      for (let y = ry0 + half; y <= ry1 && !any; y += step) for (let x = rx0 + half; x <= rx1; x += step) if (voidAt(x, y)) { any = true; break; }
      if (!any) return false;
      const pad = Math.ceil(LIGHT_PAD / step);
      const ox = rx0 - pad * step, oy = ry0 - pad * step;
      const w = Math.floor((rx1 - rx0) / step) + 1 + pad * 2, h = Math.floor((ry1 - ry0) / step) + 1 + pad * 2, n = w * h;
      if (!field.d || field.d.length < n) { field.d = new Uint8Array(n); field.blocked = new Uint8Array(n); }
      const { d, blocked } = field;
      for (let j = 0, k = 0; j < h; j += 1) {
        const y = oy + j * step + half;
        for (let i = 0; i < w; i += 1, k += 1) {
          const x = ox + i * step + half;
          if (x < 0 || y < 0 || x >= W || y >= world.height) { d[k] = 255; blocked[k] = 1; continue; }
          // (thick smoke blocks the light - the user's, 2026-12-08, Q17: light, not sight; a drawing's
          // matter only, the world the same)
          const cm = mat[y * W + x], pass = passesLight[cm & ID_MASK] && !((cm & ID_MASK) === M.SMOKE && (cm >> 6) >= 2);
          blocked[k] = pass ? 0 : 1;
          d[k] = pass && y < groundTop[x] ? 0 : 255;
        }
      }
      const S = L_SIDE * step, D = L_DOWN * step, U = L_UP * step, DD = L_DOWN_DIAG * step, UD = L_UP_DIAG * step;
      const relax = (k, j, cost) => { const v = d[j] + cost; if (v < d[k]) d[k] = v > 255 ? 255 : v; };
      for (let round = 0; round < 2; round += 1) {
        for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) {
          const k = j * w + i;
          if (blocked[k] || d[k] === 0) continue;
          if (i > 0 && !blocked[k - 1]) relax(k, k - 1, S);
          if (j > 0) {
            if (!blocked[k - w]) relax(k, k - w, D);
            if (i > 0 && !blocked[k - w - 1]) relax(k, k - w - 1, DD);
            if (i < w - 1 && !blocked[k - w + 1]) relax(k, k - w + 1, DD);
          }
        }
        for (let j = h - 1; j >= 0; j -= 1) for (let i = w - 1; i >= 0; i -= 1) {
          const k = j * w + i;
          if (blocked[k] || d[k] === 0) continue;
          if (i < w - 1 && !blocked[k + 1]) relax(k, k + 1, S);
          if (j < h - 1) {
            if (!blocked[k + w]) relax(k, k + w, U);
            if (i < w - 1 && !blocked[k + w + 1]) relax(k, k + w + 1, UD);
            if (i > 0 && !blocked[k + w - 1]) relax(k, k + w - 1, UD);
          }
        }
      }
      Object.assign(field, { on: true, ox, oy, w, h, step });
      return true;
    }
    // How dark the open air at (x, y) is, 0-255 (255 with no field: deep underground).
    function darknessAt(x, y) {
      if (field.stored) return field.stored[((y - field.sy) << CHUNK_SHIFT) + (x - field.sx)];
      if (!field.on) return 255;
      const i = Math.floor((x - field.ox) / field.step), j = Math.floor((y - field.oy) / field.step);
      return dark[field.d[j * field.w + i]];
    }

    // Gas opacity by density (variant 0-3).
    const gasAlpha = new Array(64).fill(null);
    const RIM = [255, 232, 140];   // (COLOUR LANGUAGE: the walkable tops' warm rim)
    // (and rubble's hue by where it came from, as seen by the side playing - world.fogSide)
    const RUBBLE = { enemy: [168, 78, 38], own: [104, 122, 146], neutral: [156, 144, 98], left: [176, 112, 72], right: [98, 126, 162] };
    const rubbleHue = (s) => {
      const v = world.fogSide || null;
      if (!v) return s === 'left' ? RUBBLE.left : s === 'right' ? RUBBLE.right : RUBBLE.neutral;
      return s === v ? RUBBLE.own : s === 'neutral' ? RUBBLE.neutral : RUBBLE.enemy;
    };
    // (thick smoke darker - it blocks the light: the user's, Q17; was 0.4 and 0.49 at its two thickest)
    gasAlpha[M.SMOKE] = [0.18, 0.3, 0.5, 0.66];
    gasAlpha[M.STEAM] = [0.18, 0.3, 0.42, 0.55];
    gasAlpha[M.DUST] = [0.24, 0.4, 0.55, 0.68];
    // (floats, by full cell byte: flotsam - wood debris, leaves - lies ON the water, so the
    // depth field and the surface line read it as open rather than as a roof over deep water;
    // the zero fallback keeps this inert until the physics track's floats table ships)
    const OPEN = PW.mat.open, FLOATS = PW.mat.floats || new Uint8Array(256);

    // Colour of one cell for the base layer (0 = transparent sky). waterDepth counts the water
    // cells from the surface down to this one (1 = the surface cell).
    // What is behind open air at a cell: the back wall, with a supply pipe fixed to it showing over
    // the bare wall face but behind every fitting in front of it (timbers, lamps, ladders, rails);
    // across a cave or a blast hole the pipe runs over the rock. 0 when nothing is.
    // In a finished (developed) tunnel the pipe is part of its fit-out: held to the wall by steel
    // clamp bands every 18 cells along it.
    const CLAMP = PW.abgr(118, 124, 130), CLAMP_EDGE = PW.abgr(78, 82, 88);
    function wallBehind(x, y, local, backChunk, pipeChunk, flagsChunk) {
      const back = backChunk ? backChunk[local] : 0;
      const pipe = pipeChunk ? pipeChunk[local] : 0;
      if (!pipe) return back;
      const flags = flagsChunk ? flagsChunk[local] : 0;
      if (back && (flags & PW.HIDES_PIPE)) return back;
      // N37: crossing a carved tunnel the conduit is PART of the back wall - blended into it
      // and dimmed so it reads behind the room, never overlapping it.
      if (back && (flags & PW.FLAG.CARVED)) {
        const p = PW.unpack(pipe), b = PW.unpack(back);
        return PW.abgr((p[0] * 0.5 + b[0] * 0.5) | 0, (p[1] * 0.5 + b[1] * 0.5) | 0, (p[2] * 0.5 + b[2] * 0.5) | 0);
      }
      if (!(flags & PW.FLAG.DEVELOPED)) return pipe;
      // (along a run: clamps across it; up a riser: clamps round it)
      const along = PW.getLayer(world, 'pipe', x - 3, y) && PW.getLayer(world, 'pipe', x + 3, y) ? x : y;
      const k = ((along % 18) + 18) % 18;
      return k === 0 ? CLAMP_EDGE : k === 1 ? CLAMP : pipe;
    }
    // The dark of a cave or hollow at (x, y), shading k, as dark as daylight leaves it there (the
    // sky shows through where it is light; 0 where it is as light as the sky).
    function voidColorAt(x, y, k) {
      const a = darknessAt(x, y);
      if (a < 6) return 0;
      return (toned(voidColor, k) & 0x00ffffff | a << 24) >>> 0;
    }
    function baseColor(x, y, paintChunk, backChunk, waterDepth, pipeChunk, flagsChunk) {
      const index = y * W + x;
      const m = mat[index];
      const id = m & ID_MASK;
      const local = (y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK;
      if (id === M.AIR) {
        const behind = wallBehind(x, y, local, backChunk, pipeChunk, flagsChunk);
        if (behind) return behind;
        if (y < groundTop[x]) return 0;
        return voidColorAt(x, y, grainOf(PW.hash2(x, y)) < 4 ? 218 : 256);
      }
      if (gasAlpha[id]) {
        // Gas is translucent: blend it over whatever is behind it (back wall, cave, or the sky,
        // which shows through the raster's alpha). Thicker gas (higher variant) is more opaque.
        let under = wallBehind(x, y, local, backChunk, pipeChunk, flagsChunk);
        if (!under && y >= groundTop[x]) under = voidColorAt(x, y, 256);
        const h = PW.hash2(x, y);
        const a = Math.min(0.92, gasAlpha[id][m >> 6] * ((h & 7) === 0 ? 0.8 : 1));
        const gc = palettes[id][(m >> 6) * 2 + (h & 1)];
        if (!under) return (gc & 0x00ffffff | Math.round(a * 255) << 24) >>> 0;
        // (over what is behind it, itself perhaps see-through - a hollow's dim mouth)
        const ua = (under >>> 24) / 255, oa = a + ua * (1 - a), wu = ua * (1 - a) / oa, wg = a / oa;
        const r = (under & 255) * wu + (gc & 255) * wg, g = (under >>> 8 & 255) * wu + (gc >>> 8 & 255) * wg;
        const b = (under >>> 16 & 255) * wu + (gc >>> 16 & 255) * wg;
        return (Math.round(oa * 255) << 24 | Math.round(b) << 16 | Math.round(g) << 8 | Math.round(r)) >>> 0;
      }
      if (paintChunk) {
        const paint = paintChunk[local];
        if (paint) return paint;
      }
      const h = PW.hash2(x, y);
      const g = grainOf(h);
      if (id === M.WATER) {
        if (waterDepth <= 1) return waterTop;
        // Full darkening (-42%) is reached WATER_REACH cells from open air.
        const k = Math.round(256 * (1.05 - Math.min(waterDepth, PW.WATER_REACH) * (0.42 / PW.WATER_REACH))) * (g === 0 ? 287 : 256) >> 8;
        return toned(waterBase, k);
      }
      if (natural[id]) {
        const depth = Math.max(0, y - surface0[x]);
        const dk = depthTone[Math.min(depth, world.height)];
        if (banded[id]) {
          // Inside a massif, stone and gravel are mountain rock (hash-dithered over the last 24
          // cells above the foot line, so the two looks interlock instead of meeting at a seam).
          if (massifBottom && (id === M.STONE || id === M.GRAVEL)) {
            const mb = massifBottom[x] - y;
            if (mb > 24 || (mb > 0 && (h >>> 5 & 31) * 24 < mb * 31)) return rockColor(id, m, x, y, h, g, dk);
          }
          if ((h & 1023) === 0 || (h & 1023) === 1) return toned(pebble, dk * grainTone(g) >> 8);
          const band = ((((y + bandWobble[x]) / 27) | 0) % 3 + 3) % 3;
          // The banding fades with depth (N37): near the surface the horizons read as soil
          // layers, but repeated to the world's bottom they became mechanical stripes.
          let bt = BAND_TONES[band];
          if (depth > 140) bt += (256 - bt) * Math.min(256, depth - 140) >> 8;
          const k = (bt * dk >> 8) * grainTone(g) >> 8;
          return soil && tinted[id] ? soilShade(palettes[id][(m >> 6) * 2 + (h & 1)], x, y, k) : shade(palettes[id][(m >> 6) * 2 + (h & 1)], k);
        }
        if (id === M.TOPSOIL && y > 5) {
          const d = rootDepth(x, y), rh = PW.hash2(x, 0x5007);
          if (d && rh % 3 === 0 && d <= 2 + (rh >>> 4) % 4) {
            const t = d / (3 + (rh >>> 4) % 4);
            const base = palettes[id][(m >> 6) * 2 + (h & 1)];
            const r = (base & 255) + (ROOT[0] - (base & 255)) * (1 - t), gg = (base >>> 8 & 255) + (ROOT[1] - (base >>> 8 & 255)) * (1 - t);
            const b = (base >>> 16 & 255) + (ROOT[2] - (base >>> 16 & 255)) * (1 - t);
            return toned([r, gg, b], dk * grainTone(g) >> 8);
          }
        }
        const k = (id === M.GRASS ? 256 : dk) * grainTone(g) >> 8;
        return soil && tinted[id] ? soilShade(palettes[id][(m >> 6) * 2 + (h & 1)], x, y, k) : shade(palettes[id][(m >> 6) * 2 + (h & 1)], k);
      }
      if (id === M.ORE) return oreColor(x, y, m >> 6, h);
      if (id === M.LINING) {
        const course = (y / 6) | 0;
        const joint = y % 6 === 0 || (x + (course & 1) * 6) % 12 === 0;
        const facing = openAt(x - 1, y) || openAt(x + 1, y) || openAt(x, y - 1) || openAt(x, y + 1);
        const k = (joint ? 205 : 256) * (facing ? 292 : 243) >> 8;
        return toned(liningBase, k * (g === 0 ? 230 : g === 1 ? 276 : 256) >> 8);
      }
      return shade(palettes[id][(m >> 6) * 2 + (h & 1)], grainTone(g));
    }

    // ---- Chunk rasters -----------------------------------------------------------------------
    const scratch = new Map();  // "w,h" -> { image, pixels }
    function scratchImage(width, height = width) {
      const key = width * 1024 + height;
      let entry = scratch.get(key);
      if (!entry) {
        const image = new ImageData(width, height);
        entry = { image, pixels: new Uint32Array(image.data.buffer) };
        scratch.set(key, entry);
      }
      return entry;
    }
    const waterRun = new Int32Array(CHUNK);

    // ---- Cave and ore outlines ---------------------------------------------------------------
    // Rock beside open underground air (caves and blasted cavities, not tunnels or rooms, which
    // have a back wall) darkens towards the opening: dusty floors, shadowed ceilings and wet
    // walls, fading out over four cells; the cave's back wall catches a little light along its
    // edges. Ore nodes get a dark facet on their own edge, a dark contact rim in the rock and a
    // halo of mineral specks that thins out over five cells. Distances are 3-4 chamfer steps
    // (3 per straight cell), worked out per raster from the cells themselves, so a blasted cavity
    // or a mined-out node outlines itself.
    const PROX_PAD = 5, FAR = 250;
    const prox = { x0: 0, y0: 0, w: 0, h: 0, air: false, ore: false, toAir: null, toRock: null, toOre: null };
    const POWDER = PW.PHASE.POWDER;
    const DUST = [134, 118, 98], ORE_DARK = [58, 30, 78], ORE_TINT = [150, 90, 200];
    // Open underground air whose rock edges show: caves and blasted cavities (no back wall), and
    // raw tunnels, whose walls are still freshly cut rock (lined tunnels are not).
    const RAW_TUNNEL = PW.FLAG.RAW;
    function caveAirAt(x, y) {
      if ((mat[y * W + x] & ID_MASK) !== M.AIR || y <= groundTop[x]) return false;
      const backs = world.back[(y >> CHUNK_SHIFT) * world.chunksX + (x >> CHUNK_SHIFT)];
      if (!backs || !backs[(y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK]) return true;
      return (PW.getFlags(world, x, y) & RAW_TUNNEL) !== 0;
    }
    function chamfer(d, w, h) {
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
        const i = y * w + x;
        let v = d[i];
        if (v === 0) continue;
        if (x > 0 && d[i - 1] + 3 < v) v = d[i - 1] + 3;
        if (y > 0) {
          if (d[i - w] + 3 < v) v = d[i - w] + 3;
          if (x > 0 && d[i - w - 1] + 4 < v) v = d[i - w - 1] + 4;
          if (x < w - 1 && d[i - w + 1] + 4 < v) v = d[i - w + 1] + 4;
        }
        d[i] = v;
      }
      for (let y = h - 1; y >= 0; y -= 1) for (let x = w - 1; x >= 0; x -= 1) {
        const i = y * w + x;
        let v = d[i];
        if (v === 0) continue;
        if (x < w - 1 && d[i + 1] + 3 < v) v = d[i + 1] + 3;
        if (y < h - 1) {
          if (d[i + w] + 3 < v) v = d[i + w] + 3;
          if (x < w - 1 && d[i + w + 1] + 4 < v) v = d[i + w + 1] + 4;
          if (x > 0 && d[i + w - 1] + 4 < v) v = d[i + w - 1] + 4;
        }
        d[i] = v;
      }
    }
    // Distance maps for the cells [x0..x1] x [y0..y1] plus a margin. False when there is neither
    // cave air nor ore nearby (nothing to outline).
    function buildProximity(x0, y0, x1, y1) {
      const rx0 = Math.max(0, x0 - PROX_PAD), ry0 = Math.max(0, y0 - PROX_PAD);
      const rx1 = Math.min(W - 1, x1 + PROX_PAD), ry1 = Math.min(world.height - 1, y1 + PROX_PAD);
      const w = rx1 - rx0 + 1, h = ry1 - ry0 + 1, n = w * h;
      if (!prox.toAir || prox.toAir.length < n) {
        prox.toAir = new Uint8Array(n); prox.toRock = new Uint8Array(n); prox.toOre = new Uint8Array(n);
      }
      const { toAir, toRock, toOre } = prox;
      let air = false, ore = false;
      for (let y = ry0, k = 0; y <= ry1; y += 1) {
        const row = y * W;
        for (let x = rx0; x <= rx1; x += 1, k += 1) {
          const id = mat[row + x] & ID_MASK;
          const cave = id === M.AIR && caveAirAt(x, y);
          toAir[k] = cave ? 0 : FAR;
          toRock[k] = phase[id] >= POWDER ? 0 : FAR;
          toOre[k] = id === M.ORE ? 0 : FAR;
          if (cave) air = true;
          else if (id === M.ORE) ore = true;
        }
      }
      prox.x0 = rx0; prox.y0 = ry0; prox.w = w; prox.h = h; prox.air = air; prox.ore = ore;
      if (air) { chamfer(toAir, w, h); chamfer(toRock, w, h); }
      if (ore) chamfer(toOre, w, h);
      return air || ore;
    }
    function mixPacked(color, rgb, t) {
      const r = color & 255, g = color >>> 8 & 255, b = color >>> 16 & 255;
      return (0xff000000 | Math.round(b + (rgb[2] - b) * t) << 16 | Math.round(g + (rgb[1] - g) * t) << 8 | Math.round(r + (rgb[0] - r) * t)) >>> 0;
    }
    const oreAt = (x, y) => (PW.get(world, x, y) & ID_MASK) === M.ORE;
    function outlineShade(color, x, y) {
      const { w } = prox;
      const k = (y - prox.y0) * w + (x - prox.x0);
      const id = mat[y * W + x] & ID_MASK;
      if (id === M.AIR) {
        if (!prox.air || prox.toAir[k] !== 0) return color;
        const d = prox.toRock[k];
        if (d === 0 || d > 9) return color;
        return shade(color, d <= 3 ? 372 : d <= 6 ? 316 : 282);
      }
      if (id === M.ORE) {
        return oreAt(x - 1, y) && oreAt(x + 1, y) && oreAt(x, y - 1) && oreAt(x, y + 1) ? color : shade(color, 200);
      }
      if (!natural[id]) return color;
      // Painted rock (flowstone, scorch marks) keeps its own colour.
      if (PW.getLayer(world, 'paint', x, y)) return color;
      let c = color;
      if (prox.ore) {
        const d = prox.toOre[k];
        // A dark contact line round the ore, then the rock's alteration fading out (no specks).
        if (d > 0 && d <= 6) {
          if (d <= 3) c = mixPacked(shade(c, 160), ORE_DARK, 0.3);
          else c = mixPacked(c, ORE_TINT, d === 4 ? 0.12 : d === 5 ? 0.07 : 0.03);
        }
      }
      if (prox.air) {
        const d = prox.toAir[k];
        if (d > 0 && d <= 12) {
          const above = k >= w ? prox.toAir[k - w] : FAR;
          if (d <= 3) {
            // The rock face itself: a dusty floor, a dark wall or ceiling edge.
            const floor = above === 0;
            const ceiling = k + w < prox.toAir.length && prox.toAir[k + w] === 0;
            c = floor ? mixPacked(shade(c, 240), DUST, 0.5) : ceiling ? shade(c, 108) : shade(c, 120);
          } else if (d <= 4 && above <= 3 && above > 0 && k >= 2 * w && prox.toAir[k - 2 * w] === 0) {
            c = mixPacked(shade(c, 220), DUST, 0.22);   // second dusty row under the floor surface
          } else if (d <= 6) c = shade(c, 172);
          else if (d <= 9) c = shade(c, (PW.hash2(x, y) & 1) ? 204 : 218);
          else c = shade(c, (PW.hash2(x + 5, y) % 3) === 0 ? 222 : 240);
        }
      }
      return c;
    }

    // Raster a chunk at a level of detail; at full resolution an optional local cell rectangle
    // [lx0..lx1] x [ly0..ly1] limits the work to the part that changed.
    function rasterBase(c, lod, lx0 = 0, ly0 = 0, lx1 = CHUNK - 1, ly1 = CHUNK - 1) {
      const cx = c % world.chunksX, cy = (c / world.chunksX) | 0;
      const size = CHUNK >> lod, step = 1 << lod, half = step >> 1;
      if (lod > 0) { lx0 = 0; ly0 = 0; lx1 = size - 1; ly1 = size - 1; }
      const w = lx1 - lx0 + 1, h = ly1 - ly0 + 1;
      const { image, pixels } = scratchImage(w, h);
      const paintChunk = world.paint[c], backChunk = world.back[c], pipeChunk = world.pipe[c], flagsChunk = world.flags[c];
      const x0 = cx << CHUNK_SHIFT, y0 = cy << CHUNK_SHIFT;
      // Outlines are only drawn where cells are big enough to see them (1/2 scale and closer).
      const outline = lod <= 1 && buildProximity(x0 + lx0 * step, y0 + ly0 * step, x0 + lx1 * step + step - 1, y0 + ly1 * step + step - 1);
      // Daylight in its hollows: worked out for a whole chunk at full size and kept for redrawing
      // parts of it (anything that changes the light there redraws it whole: see beginFrame); for
      // a coarser raster, on its own samples.
      if (lod > 0) buildLight(x0, y0, x0 + CHUNK - 1, y0 + CHUNK - 1, step);
      else if (lx0 === 0 && ly0 === 0 && lx1 === CHUNK - 1 && ly1 === CHUNK - 1) {
        if (buildLight(x0, y0, x0 + CHUNK - 1, y0 + CHUNK - 1, 1)) {
          // (reuse the chunk's own darkness buffer: a blast's flicker re-rasters the same
          // chunks every few ticks, and a fresh 16 KB each time was most of the GC stall
          // the physics track measured - 18 MB over one blast's slow seconds)
          const stored = chunkDark.get(c) || new Uint8Array(CHUNK * CHUNK);
          for (let ly = 0; ly < CHUNK; ly += 1) for (let lx = 0; lx < CHUNK; lx += 1) stored[(ly << CHUNK_SHIFT) + lx] = darknessAt(x0 + lx, y0 + ly);
          chunkDark.set(c, stored);
          Object.assign(field, { stored, sx: x0, sy: y0 });
        } else chunkDark.delete(c);
      } else {
        const stored = chunkDark.get(c) || null;
        Object.assign(field, { on: !!stored, stored, sx: x0, sy: y0 });
      }
      // Water depth above the first sampled row of each column (scan up to 40 cells).
      for (let tx = 0; tx < w; tx += 1) {
        const x = x0 + (lx0 + tx) * step + half;
        let run = 0;
        for (let y = y0 + ly0 * step + half - 1; y >= 0 && run < 40; y -= 1) {
          if ((mat[y * W + x] & ID_MASK) !== M.WATER) break;
          run += 1;
        }
        waterRun[tx] = run;
      }
      // Close up, water is shaded by its distance to open air in any direction (one body of water
      // reads as one: a flooded shaft and the tunnel it fills blend seamlessly).
      const rx0 = x0 + lx0 * step, ry0 = y0 + ly0 * step;
      const depth = lod <= 1 ? buildWaterDepth(rx0, ry0, x0 + lx1 * step + step - 1, y0 + ly1 * step + step - 1) : null;
      let i = 0;
      for (let ty = 0; ty < h; ty += 1) {
        const y = y0 + (ly0 + ty) * step + half;
        for (let tx = 0; tx < w; tx += 1) {
          const x = x0 + (lx0 + tx) * step + half;
          const isWater = (mat[y * W + x] & ID_MASK) === M.WATER;
          // Rows skipped between samples at coarser levels count as water when this sample is.
          waterRun[tx] = isWater ? waterRun[tx] + (ty === 0 ? 1 : step) : 0;
          let run = waterRun[tx];
          if (isWater && depth) {
            // The bright surface line only where open air (or flotsam riding it) is directly above.
            run = y > 0 && (OPEN[mat[(y - 1) * W + x] & ID_MASK] || FLOATS[mat[(y - 1) * W + x]]) ? 1
              : Math.max(2, Math.round(depth[(y - depthY0) * depthW + (x - depthX0)] / 3));
          }
          let color = baseColor(x, y, paintChunk, backChunk, run, pipeChunk, flagsChunk);
          // (COLOUR LANGUAGE, behind PW.PALETTE: every top a man can stand on - a solid cell with open
          // air over it - wears a thin warm rim; board/COLOUR-LANGUAGE-PLAN-wgm.md)
          if (PW.PALETTE && color && y > 0 && !isWater) {
            const id = mat[y * W + x] & ID_MASK, up = mat[(y - 1) * W + x];
            // (RUBBLE by its side - PS's PW.rubbleSide, the ruin's ground round a ruined building: the enemy's
            // rust - you walk and shoot through it - your own grey-blue - you walk over it, it stops your
            // rounds - neutral khaki; watching both sides, each faction's own)
            if (PW.paletteTint && PW.RUBBLE_OF && PW.RUBBLE_OF[id] && PW.rubbleSide) {
              const side = PW.rubbleSide(world, x, y);
              if (side) color = PW.paletteTint(color, rubbleHue(side), 0.62);
            }
            // (scorched land reads BLACK - the user's 12-18 turn 274: a burnt top keeps no bright rim, only a
            // faint one, so the ground under a burnt tree is charred, not lined in yellow. PS's ask)
            // (the INSIDE OF A BORE is no top a man stands on: a pipe's carved lanes, a root's channel and a tap's join
            // column are open air marked HOLLOW, and the rim on the solid cell under them floored every line in tan and
            // plugged the black of a root's join to its line with one tan cell - the user's barrier, 12-20)
            if (!OPEN[id] && !gasAlpha[id] && OPEN[up & ID_MASK] && (up & ID_MASK) !== M.WATER
              && !(PW.getFlags(world, x, y - 1) & PW.FLAG.HOLLOW)) {
              color = mixPacked(color, RIM, (PW.getFlags(world, x, y) & PW.FLAG.SCORCH) ? 0.12 : 0.6);
            }
          }
          pixels[i++] = outline && color ? outlineShade(color, x, y) : color;
        }
      }
      return image;
    }
    // Distance from each water cell to open air through water (3-4 chamfer units, 3 per cell),
    // over [rx0..rx1] x [ry0..ry1] plus a WATER_REACH margin. Rock and structures block it, so it
    // measures how deep inside the body of water a cell is, smoothly in every direction.
    const WATER_CAP = PW.WATER_REACH, WATER_FAR = 255;
    let depthBuffer = null, depthBlock = null, depthW = 0, depthX0 = 0, depthY0 = 0;
    function buildWaterDepth(rx0, ry0, rx1, ry1) {
      let any = false;
      for (let y = ry0; y <= ry1 && !any; y += 1) {
        const row = y * W;
        for (let x = rx0; x <= rx1; x += 1) if ((mat[row + x] & ID_MASK) === M.WATER) { any = true; break; }
      }
      if (!any) return null;
      const px0 = Math.max(0, rx0 - WATER_CAP), py0 = Math.max(0, ry0 - WATER_CAP);
      const px1 = Math.min(W - 1, rx1 + WATER_CAP), py1 = Math.min(world.height - 1, ry1 + WATER_CAP);
      const w = px1 - px0 + 1, h = py1 - py0 + 1, n = w * h;
      if (!depthBuffer || depthBuffer.length < n) { depthBuffer = new Uint8Array(n); depthBlock = new Uint8Array(n); }
      const d = depthBuffer, block = depthBlock;
      depthW = w; depthX0 = px0; depthY0 = py0;
      for (let y = py0, k = 0; y <= py1; y += 1) {
        const row = y * W;
        for (let x = px0; x <= px1; x += 1, k += 1) {
          const m = mat[row + x], id = m & ID_MASK, open = OPEN[id] || FLOATS[m];
          d[k] = open ? 0 : WATER_FAR;
          block[k] = !open && id !== M.WATER ? 1 : 0;
        }
      }
      for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
        const k = y * w + x;
        if (block[k] || d[k] === 0) continue;
        let v = d[k];
        if (x > 0 && !block[k - 1] && d[k - 1] + 3 < v) v = d[k - 1] + 3;
        if (y > 0) {
          if (!block[k - w] && d[k - w] + 3 < v) v = d[k - w] + 3;
          if (x > 0 && !block[k - w - 1] && d[k - w - 1] + 4 < v) v = d[k - w - 1] + 4;
          if (x < w - 1 && !block[k - w + 1] && d[k - w + 1] + 4 < v) v = d[k - w + 1] + 4;
        }
        d[k] = v;
      }
      for (let y = h - 1; y >= 0; y -= 1) for (let x = w - 1; x >= 0; x -= 1) {
        const k = y * w + x;
        if (block[k] || d[k] === 0) continue;
        let v = d[k];
        if (x < w - 1 && !block[k + 1] && d[k + 1] + 3 < v) v = d[k + 1] + 3;
        if (y < h - 1) {
          if (!block[k + w] && d[k + w] + 3 < v) v = d[k + w] + 3;
          if (x < w - 1 && !block[k + w + 1] && d[k + w + 1] + 4 < v) v = d[k + w + 1] + 4;
          if (x > 0 && !block[k + w - 1] && d[k + w - 1] + 4 < v) v = d[k + w - 1] + 4;
        }
        d[k] = v;
      }
      return d;
    }
    // Deco never covers terrain: plants and props buried by a debris heap or a sand slide are
    // hidden where the ground now is, and show again if it is dug away.
    const terrainIds = PW.mat.terrain;
    // N9 (the renderer's half of the sway): while the wind is up, lod-0 deco rasters STRIP
    // the leaves that can move (the plant half says which: PW.flora.leafSway) into a per-
    // chunk list, and drawLeaves() paints them each frame at the offsets the sway table
    // gives. Calm air strips nothing - the rasters stay exactly as baked, zero overhead -
    // and the flip between the two drops the deco cache (debounced, so gusts at the
    // threshold cannot thrash it).
    let swaying = false, swayFlipAt = -1e9, lastDecoLeaves = null;
    function swayState() {
      if (!PW.flora || !PW.flora.leafSway || !PW.flora.swayCalm) return false;
      const now = frame;
      const want = !PW.flora.swayCalm(world);
      if (want !== swaying && now - swayFlipAt > 120) {
        swaying = want; swayFlipAt = now;
        for (const key of [...cache.keys()]) if (key % 3 === 1) cache.delete(key);   // deco entries re-raster (mid holds no leaves)
      }
      return swaying;
    }
    function rasterDeco(c, lod, mode = 'all') {
      const decoChunk = world.deco[c];
      if (!decoChunk) return null;
      const size = CHUNK >> lod, step = 1 << lod, half = step >> 1;
      const { image, pixels } = scratchImage(size);
      const x0 = (c % world.chunksX) << CHUNK_SHIFT, y0 = ((c / world.chunksX) | 0) << CHUNK_SHIFT;
      const strip = lod === 0 && swaying && mode !== 'mid';
      const leaves = strip ? new Map() : null;
      // (the user's 12-12 item 3: FIELD-flagged deco cells - the crops - leave the front deco
      // raster and draw in the MIDDLE pass, behind the units; trees and the rest stay front)
      const FIELD = PW.FLAG.FIELD;
      let any = false, i = 0;
      for (let ty = 0; ty < size; ty += 1) {
        const ly = ty * step + half, row = ly << CHUNK_SHIFT, worldRow = (y0 + ly) * W + x0;
        for (let tx = 0; tx < size; tx += 1) {
          const lx = tx * step + half;
          let color = decoChunk[row | lx];
          if (color && terrainIds[mat[worldRow + lx] & ID_MASK]) color = 0;
          // (a crop grows in the open air only: a crop cell since filled - a street's concrete, a
          // plate laid over the field - is the fill's, not maize drawn over it. PS's find 12-18)
          if (color && (PW.getFlags(world, x0 + lx, y0 + ly) & FIELD) && (mat[worldRow + lx] & ID_MASK) !== M.AIR) color = 0;
          if (color && mode !== 'all'
            && ((PW.getFlags(world, x0 + lx, y0 + ly) & FIELD) !== 0) !== (mode === 'mid')) color = 0;
          if (color && strip) {
            const key = PW.flora.leafSway(world, x0 + lx, y0 + ly);
            if (key) {
              let b = leaves.get(color);
              if (!b) leaves.set(color, b = []);
              b.push(x0 + lx, y0 + ly, key);
              color = 0;
            }
          }
          pixels[i++] = color;
          if (color) any = true;
        }
      }
      // (bucketed by colour, the css built once: the per-frame pass sets fillStyle a handful
      // of times per chunk, not once per leaf)
      lastDecoLeaves = leaves && leaves.size
        ? [...leaves.entries()].map(([col, pts]) => [`rgb(${col & 255},${(col >> 8) & 255},${(col >> 16) & 255})`, pts]) : null;
      return any || lastDecoLeaves ? image : null;
    }

    function chunkRaster(c, lod, layer, allowNew) {
      const key = (c * 8 + lod) * 3 + (layer === 'deco' ? 1 : layer === 'decoMid' ? 2 : 0);
      let entry = cache.get(key);
      const version = world.chunkVersion[c];
      // (the palette switched: drawn again, whole)
      const palOk = !entry || entry.pal === !!PW.PALETTE;
      if (entry && palOk && entry.version === version) { entry.used = frame; return entry; }
      // N123: out of the watching side's sight, a chunk keeps the picture it had when last seen
      // (the fog greys it over); it is drawn afresh when the side sees it again
      if (entry && entry.canvas && world.fogSide && PW.vision && !PW.vision.chunkInSight(world, world.fogSide, c)) { entry.used = frame; return entry; }
      // Gas-only dirt (chunkHardVersion unmoved: just smoke or dust drifting through) does not
      // deserve a full re-raster every frame - during a blast that re-rastered nearly every
      // visible chunk for seconds on end (the perf pass). Deco never shows gas, so it stays
      // cached outright; the base waits its turn, every third frame, staggered chunk by chunk.
      const hardV = world.chunkHardVersion;
      if (entry && palOk && entry.canvas && hardV && entry.hardVersion === hardV[c]) {
        if (layer !== 'base' || (frame + c) % 3 !== 0) { entry.used = frame; return entry; }
      }
      // Out of budget - by count, or by the frame's raster time already spent (a storm of
      // buildLight-heavy chunks): the chunk holds its stale raster this frame.
      if (!allowNew || rastersThisFrame >= RASTER_BUDGET
        || (rastersThisFrame > 2 && performance.now() - rasterT0 > RASTER_MS)) return entry && entry.canvas ? entry : null;
      const rect = world.dirtyRect, o = c * 4;
      if (layer === 'base' && lod === 0 && entry && palOk && entry.canvas && rect[o] >= 0) {
        // Only part of the chunk changed: redraw that rectangle (snapped to 16-cell tiles so the
        // scratch image sizes stay few) into the cached canvas.
        const rx0 = rect[o] & ~15, ry0 = rect[o + 1] & ~15, rx1 = rect[o + 2] | 15, ry1 = rect[o + 3] | 15;
        const area = (rx1 - rx0 + 1) * (ry1 - ry0 + 1);
        rastersThisFrame += Math.max(0.05, area / (CHUNK * CHUNK));
        const image = rasterBase(c, 0, rx0, ry0, rx1, ry1);
        entry.canvas.getContext('2d').putImageData(image, rx0, ry0);
        rect[o] = -1;
        entry.version = version;
        if (world.chunkHardVersion) entry.hardVersion = world.chunkHardVersion[c];
        entry.used = frame;
        return entry;
      }
      rastersThisFrame += 1;
      if (layer === 'base' && lod === 0) rect[o] = -1;
      const image = layer === 'base' ? rasterBase(c, lod)
        : rasterDeco(c, lod, layer === 'decoMid' ? 'mid' : PW.BACK_GRID ? 'front' : 'all');
      if (!entry) { entry = { canvas: null, version, used: frame }; cache.set(key, entry); }
      entry.version = version;
      entry.pal = !!PW.PALETTE;
      if (world.chunkHardVersion) entry.hardVersion = world.chunkHardVersion[c];
      entry.used = frame;
      if (layer === 'deco') entry.leaves = lod === 0 ? lastDecoLeaves : null;   // (N9: the stripped leaves ride the entry)
      if (!image) { entry.canvas = null; entry.empty = true; return entry; }
      entry.empty = false;
      if (!entry.canvas || entry.canvas.width !== image.width) entry.canvas = makeCanvas(image.width, image.height);
      entry.canvas.getContext('2d').putImageData(image, 0, 0);
      return entry;
    }

    function evict() {
      if (cache.size <= CACHE_LIMIT) return;
      const entries = [...cache.entries()].sort((a, b) => a[1].used - b[1].used);
      for (let i = 0; i < entries.length - CACHE_LIMIT * 0.8; i += 1) cache.delete(entries[i][0]);
    }

    // ---- Whole-map overview (1/8 scale) ---------------------------------------------------------
    const overviewScale = 1 << OVERVIEW_LOD;
    const overview = makeCanvas(world.width / overviewScale, world.height / overviewScale);
    const overviewCtx = overview.getContext('2d');
    const overviewVersion = new Uint32Array(world.chunkCount).fill(0xffffffff);
    function refreshOverview(limit) {
      let done = 0;
      const size = CHUNK >> OVERVIEW_LOD;
      const t0 = performance.now();
      for (let c = 0; c < world.chunkCount && done < limit; c += 1) {
        if (overviewVersion[c] === world.chunkVersion[c]) continue;
        // The overview is background work: it keeps a little progress every frame but yields
        // the rest to a busy one (a storm dirties it faster than it can be rebuilt, and the
        // coarse tiles only show zoomed right out, where a frame or two of lag is invisible).
        if (done >= 4 && performance.now() - t0 > OVERVIEW_MS) break;
        overviewVersion[c] = world.chunkVersion[c];
        const image = rasterBase(c, OVERVIEW_LOD);
        const deco = world.deco[c] ? rasterDeco(c, OVERVIEW_LOD) : null;
        const cx = c % world.chunksX, cy = (c / world.chunksX) | 0;
        if (deco) {
          // Merge deco over base for the overview.
          const base = new Uint32Array(image.data.buffer.slice(0));
          const top = new Uint32Array(deco.data.buffer);
          for (let i = 0; i < base.length; i += 1) if (top[i]) base[i] = top[i];
          overviewCtx.putImageData(new ImageData(new Uint8ClampedArray(base.buffer), size, size), cx * size, cy * size);
        } else {
          overviewCtx.putImageData(image, cx * size, cy * size);
        }
        done += 1;
      }
      return done;
    }

    // ---- Camera ---------------------------------------------------------------------------------
    function resize(cssWidth, cssHeight) {
      view.dpr = window.devicePixelRatio || 1;
      view.width = Math.max(1, Math.round(cssWidth * view.dpr));
      view.height = Math.max(1, Math.round(cssHeight * view.dpr));
      canvas.width = view.width;
      canvas.height = view.height;
      camera.fitZoom = Math.min(view.width / world.width, view.height / world.height * 3);
      clampCamera();
    }
    function zoomValue(index) { return index < 0 ? camera.fitZoom : ZOOM_STEPS[index]; }
    function minZoomIndex() {
      // The fit zoom is the furthest view; steps smaller than it are skipped.
      let index = 0;
      while (index < ZOOM_STEPS.length - 1 && ZOOM_STEPS[index] < camera.fitZoom) index += 1;
      return index - 1;   // -1 means "fit"
    }
    function setZoomIndex(index, anchorX = view.width / 2, anchorY = view.height / 2) {
      index = Math.max(minZoomIndex(), Math.min(ZOOM_STEPS.length - 1, index));
      const before = screenToWorldDevice(anchorX, anchorY);
      camera.zoomIndex = index;
      camera.zoom = zoomValue(index);
      camera.x = before.x - anchorX / camera.zoom;
      camera.y = before.y - anchorY / camera.zoom;
      clampCamera();
    }
    function clampCamera() {
      const visibleW = view.width / camera.zoom, visibleH = view.height / camera.zoom;
      camera.x = visibleW >= world.width ? (world.width - visibleW) / 2 : Math.max(0, Math.min(world.width - visibleW, camera.x));
      // The view may rise above the grid (open sky for jets and missiles) but never below bedrock.
      const top = -world.height * 0.3;
      // N137 (the user's): zoomed out past the world's whole height, the world sits centred in the
      // view - the band from over its highest peak down to its bedrock in the middle of the screen,
      // not pressed to its foot under a sky three times its own height
      if (visibleH >= world.height - top) {
        let peak = world.height;
        const g = world.groundTop;
        if (g) for (let x = 0; x < world.width; x += 16) if (g[x] < peak) peak = g[x];
        const bandTop = Math.max(top, peak - world.height * 0.12);
        camera.y = (bandTop + world.height) / 2 - visibleH / 2;
      } else camera.y = Math.max(top, Math.min(world.height - visibleH, camera.y));
      // Snap so cell edges land on whole device pixels.
      if (camera.zoom >= 1) {
        camera.x = Math.round(camera.x * camera.zoom) / camera.zoom;
        camera.y = Math.round(camera.y * camera.zoom) / camera.zoom;
      } else {
        const block = 1 / camera.zoom;
        camera.x = Math.round(camera.x / block) * block;
        camera.y = Math.round(camera.y / block) * block;
      }
    }
    function screenToWorldDevice(x, y) { return { x: x / camera.zoom + camera.x, y: y / camera.zoom + camera.y }; }
    function screenToWorld(cssX, cssY) { return screenToWorldDevice(cssX * view.dpr, cssY * view.dpr); }
    function worldToScreen(x, y) {   // returns CSS pixels
      return { x: (x - camera.x) * camera.zoom / view.dpr, y: (y - camera.y) * camera.zoom / view.dpr };
    }
    function worldToDevice(x, y) { return { x: (x - camera.x) * camera.zoom, y: (y - camera.y) * camera.zoom }; }
    function focus(x, y, zoomIndex) {
      if (zoomIndex !== undefined) { camera.zoomIndex = zoomIndex; camera.zoom = zoomValue(zoomIndex); }
      camera.x = x - view.width / camera.zoom / 2;
      camera.y = y - view.height / camera.zoom / 2;
      clampCamera();
    }
    function panByDevice(dx, dy) {
      camera.x -= dx / camera.zoom;
      camera.y -= dy / camera.zoom;
      clampCamera();
    }

    // ---- Sky ------------------------------------------------------------------------------------
    const sky = createSky(world, options.seed || 1);
    function drawSky() {
      const gradient = ctx.createLinearGradient(0, (-world.height * 0.35 - camera.y) * camera.zoom, 0,
        (world.height * 0.5 - camera.y) * camera.zoom);
      gradient.addColorStop(0, `rgb(${SKY_TOP})`);
      gradient.addColorStop(1, `rgb(${SKY_HORIZON})`);
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, view.width, view.height);
      sky.draw(ctx, camera, view, frame);
      // (N137: zoomed out with the world centred, the view reaches under its bedrock - deep rock
      // there, and behind the ground below the land's lowest surface, where the whole-map overview
      // may not yet have drawn a chunk: never the sky's colour under the ground)
      if (camera.zoom < 0.25) {
        const s = world.surface0 || world.groundTop;
        let deepest = 0;
        for (let x = 0; x < world.width; x += 32) if (s[x] > deepest) deepest = s[x];
        const under = Math.round((deepest + 60 - camera.y) * camera.zoom);
        if (under < view.height) { ctx.fillStyle = 'rgb(30, 27, 24)'; ctx.fillRect(0, Math.max(0, under), view.width, view.height - Math.max(0, under)); }
      }
    }

    // ---- Layers ---------------------------------------------------------------------------------
    function visibleChunkRange() {
      const x0 = Math.max(0, Math.floor(camera.x) >> CHUNK_SHIFT);
      const y0 = Math.max(0, Math.floor(camera.y) >> CHUNK_SHIFT);
      const x1 = Math.min(world.chunksX - 1, Math.floor(camera.x + view.width / camera.zoom) >> CHUNK_SHIFT);
      const y1 = Math.min(world.chunksY - 1, Math.floor(camera.y + view.height / camera.zoom) >> CHUNK_SHIFT);
      return { x0, y0, x1, y1 };
    }
    function lodForZoom() {
      if (camera.zoom >= 1) return 0;
      return Math.min(MAX_LOD + 1, Math.round(Math.log2(1 / camera.zoom)));
    }
    function chunkScreenRect(cx, cy) {
      const left = Math.round(((cx << CHUNK_SHIFT) - camera.x) * camera.zoom);
      const top = Math.round(((cy << CHUNK_SHIFT) - camera.y) * camera.zoom);
      const right = Math.round((((cx + 1) << CHUNK_SHIFT) - camera.x) * camera.zoom);
      const bottom = Math.round((((cy + 1) << CHUNK_SHIFT) - camera.y) * camera.zoom);
      return { left, top, width: right - left, height: bottom - top };
    }
    function drawOverviewRegion() {
      const sx = camera.x / overviewScale, sy = camera.y / overviewScale;
      const sw = view.width / camera.zoom / overviewScale, sh = view.height / camera.zoom / overviewScale;
      ctx.imageSmoothingEnabled = camera.zoom < 1 / overviewScale;
      // Clip the source rect to the overview to avoid browser edge differences.
      const cx0 = Math.max(0, sx), cy0 = Math.max(0, sy);
      const cx1 = Math.min(overview.width, sx + sw), cy1 = Math.min(overview.height, sy + sh);
      if (cx1 <= cx0 || cy1 <= cy0) return;
      const dx = (cx0 - sx) / sw * view.width, dy = (cy0 - sy) / sh * view.height;
      const dw = (cx1 - cx0) / sw * view.width, dh = (cy1 - cy0) / sh * view.height;
      ctx.drawImage(overview, cx0, cy0, cx1 - cx0, cy1 - cy0, dx, dy, dw, dh);
      ctx.imageSmoothingEnabled = false;
    }
    function drawLayer(layer) {
      const lod = lodForZoom();
      if (lod > MAX_LOD) {
        if (layer === 'base') drawOverviewRegion();
        return;
      }
      ctx.imageSmoothingEnabled = false;
      const range = visibleChunkRange();
      // The render profile (2026-11-28): at 1/8 zoom the view spans ~5,700 chunks, and a drawImage
      // for every one of them each frame held the idle view at ~42 fps with the sim at 0.2 ms. The
      // overview is stored at that very scale with the deco baked in, so one blit of it IS the
      // lod-3 frame; only the chunks it hasn't caught up with yet (overviewVersion lags the world
      // by the refresh budget) are drawn the long way - both their layers, here in the base pass.
      const sheet = lod === MAX_LOD && OVERVIEW_LOD === MAX_LOD && !PW.NO_SHEET;
      if (sheet && layer !== 'base') return;
      if (sheet) drawOverviewRegion();
      for (let cy = range.y0; cy <= range.y1; cy += 1) {
        for (let cx = range.x0; cx <= range.x1; cx += 1) {
          const c = cy * world.chunksX + cx;
          if (sheet && overviewVersion[c] === world.chunkVersion[c]) continue;
          if (layer !== 'base' && !world.deco[c]) continue;
          let entry = chunkRaster(c, lod, layer, true);
          let usedLod = lod;
          // Placeholder from a coarser raster while the budget catches up.
          for (let coarser = lod + 1; (!entry || !entry.canvas && !entry.empty) && coarser <= MAX_LOD; coarser += 1) {
            const fallback = cache.get((c * 8 + coarser) * 3 + (layer === 'deco' ? 1 : layer === 'decoMid' ? 2 : 0));
            if (fallback && fallback.canvas) { entry = fallback; usedLod = coarser; }
          }
          const rect = chunkScreenRect(cx, cy);
          if (!entry || !entry.canvas) {
            if (layer === 'base' && (!entry || !entry.empty)) {
              const size = CHUNK >> OVERVIEW_LOD;
              ctx.drawImage(overview, cx * size, cy * size, size, size, rect.left, rect.top, rect.width, rect.height);
            }
            continue;
          }
          ctx.drawImage(entry.canvas, 0, 0, CHUNK >> usedLod, CHUNK >> usedLod, rect.left, rect.top, rect.width, rect.height);
          // (a stale chunk drawn over the sheet carries its deco with it: the deco pass returned;
          // under the flag the crops' mid raster rides along too, under the front deco)
          if (sheet && world.deco[c]) {
            if (PW.BACK_GRID) {
              const dm = chunkRaster(c, lod, 'decoMid', true);
              if (dm && dm.canvas) ctx.drawImage(dm.canvas, 0, 0, CHUNK >> lod, CHUNK >> lod, rect.left, rect.top, rect.width, rect.height);
            }
            const d = chunkRaster(c, lod, 'deco', true);
            if (d && d.canvas) ctx.drawImage(d.canvas, 0, 0, CHUNK >> lod, CHUNK >> lod, rect.left, rect.top, rect.width, rect.height);
          }
        }
      }
    }

    // Where something opened up or closed off, the daylight in the hollows round about changes: a
    // chunk with hollows in it, or near enough for the light to reach, is redrawn whole.
    function relight() {
      const list = world.shapeChanged, rect = world.dirtyRect;
      for (const c of list) {
        world.shapeFlag[c] = 0;
        const cx = c % world.chunksX, cy = (c / world.chunksX) | 0;
        for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
          const nx = cx + dx, ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= world.chunksX || ny >= world.chunksY) continue;
          const n = ny * world.chunksX + nx;
          let lit = chunkDark.has(n);
          if (!lit && n === c && rect[n * 4] >= 0) {
            // (a hollow opened in it just now)
            const x0 = (nx << CHUNK_SHIFT) + rect[n * 4], y0 = (ny << CHUNK_SHIFT) + rect[n * 4 + 1];
            const x1 = (nx << CHUNK_SHIFT) + rect[n * 4 + 2], y1 = (ny << CHUNK_SHIFT) + rect[n * 4 + 3];
            for (let y = y0; y <= y1 && !lit; y += 2) for (let x = x0; x <= x1; x += 2) if (voidAt(x, y)) { lit = true; break; }
          }
          if (!lit) continue;
          // (a light change is hard dirt: it must not ride the gas throttle for 3 frames)
          if (n !== c) { world.chunkVersion[n] += 1; if (world.chunkHardVersion) world.chunkHardVersion[n] += 1; }
          rect[n * 4] = -1;
        }
      }
      list.length = 0;
    }
    function beginFrame() {
      frame += 1;
      rastersThisFrame = 0;
      rasterT0 = performance.now();   // the frame's raster wall-clock starts here (RASTER_MS)
      swayState();   // (N9: one wind judgement a frame; a flip re-rasters the deco, debounced)
      relight();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.imageSmoothingEnabled = false;
      // Keep the overview current in the background (time-budgeted: it yields to a busy frame).
      refreshOverview(camera.zoom < 1 / 4 ? 48 : 12);
      if (frame % 120 === 0) evict();
    }
    function drawBase() { drawLayer('base'); }
    function drawDeco() { drawLayer('deco'); }
    // The user's 12-12 item 3: the farm fields' crops, drawn in the MIDDLE - after the back
    // grid's buildings, before the units - while the rest of the deco stays in front.
    function drawDecoMid() { if (PW.BACK_GRID) drawLayer('decoMid'); }
    // N9: the leaves themselves, painted each frame at the sway table's offsets. Only at
    // lod 0 (a distant crown doesn't visibly sway at coarser scales - those rasters keep
    // their leaves baked) and only while the wind is up (calm air baked them like always).
    function drawLeaves(time) {
      if (!swaying || !PW.flora || !PW.flora.swayTable || lodForZoom() !== 0) return;
      const table = PW.flora.swayTable(world, time);
      const z = camera.zoom, size = Math.max(1, Math.round(z));
      const range = visibleChunkRange();
      for (let cy = range.y0; cy <= range.y1; cy += 1) {
        for (let cx = range.x0; cx <= range.x1; cx += 1) {
          const c = cy * world.chunksX + cx;
          if (!world.deco[c]) continue;
          const entry = cache.get((c * 8) * 2 + 1);
          if (!entry || !entry.leaves) continue;
          for (const [css, pts] of entry.leaves) {
            ctx.fillStyle = css;
            for (let i = 0; i < pts.length; i += 3) {
              const v = table[pts[i + 2]];
              const x = pts[i] + ((v & 3) - 1), y = pts[i + 1] + (((v >> 2) & 3) - 1);
              ctx.fillRect(Math.round((x - camera.x) * z), Math.round((y - camera.y) * z), size, size);
            }
          }
        }
      }
    }
    // Draw a cell-art canvas with its top-left at world cell (x, y), scaled `scale` cells per art pixel.
    function drawCells(image, x, y, sw, sh, flip) {
      const left = Math.round((Math.round(x) - camera.x) * camera.zoom);
      const top = Math.round((Math.round(y) - camera.y) * camera.zoom);
      const right = Math.round((Math.round(x) + sw - camera.x) * camera.zoom);
      const bottom = Math.round((Math.round(y) + sh - camera.y) * camera.zoom);
      if (right < 0 || bottom < 0 || left > view.width || top > view.height) return;
      if (flip) {
        ctx.save();
        ctx.translate(left + right, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(image, 0, 0, sw, sh, left, top, right - left, bottom - top);
        ctx.restore();
      } else {
        ctx.drawImage(image, 0, 0, sw, sh, left, top, right - left, bottom - top);
      }
    }
    // Fill one world cell (or a block) in screen space, aligned to the grid.
    function fillCell(x, y, color, size = 1) {
      const gx = Math.floor(x), gy = Math.floor(y);
      const left = Math.round((gx - camera.x) * camera.zoom);
      const top = Math.round((gy - camera.y) * camera.zoom);
      const extent = Math.max(1, Math.round((gx + size - camera.x) * camera.zoom) - left);
      ctx.fillStyle = color;
      ctx.fillRect(left, top, extent, Math.max(1, Math.round((gy + size - camera.y) * camera.zoom) - top));
    }
    // The overview tiles baked once more from scratch. The loading screen's frames bake tiles while
    // the gen stages are still painting (vegetation, made ground, the daylight settling), and a tile
    // whose chunk never changes again keeps that half-made look for ever - invisible at 1/16 scale
    // and beyond, pixel-for-pixel wrong at 1/8 now that the sheet path blits it there. Until a tile
    // is rebaked the sheet draw treats its chunk as stale and draws it the long way, so the pixels
    // are right from the first frame and the blit takes over as the rebake converges.
    function resetOverview() { overviewVersion.fill(0xffffffff); }
    function invalidateAll() {
      for (const c of world.chunkVersion.keys()) {
        world.chunkVersion[c] += 1;
        if (world.chunkHardVersion) world.chunkHardVersion[c] += 1;   // (a style switch redraws NOW)
      }
    }
    // The colour a cell is drawn in (a piece of ground lifted out of the world keeps its look).
    function colorAt(x, y) {
      const c = (y >> CHUNK_SHIFT) * world.chunksX + (x >> CHUNK_SHIFT);
      return baseColor(x, y, world.paint[c], world.back[c], 2, world.pipe[c], world.flags[c]);
    }

    resize(canvas.clientWidth || canvas.width, canvas.clientHeight || canvas.height);
    camera.zoomIndex = minZoomIndex();
    camera.zoom = zoomValue(camera.zoomIndex);
    clampCamera();

    return {
      ctx, camera, view, ZOOM_STEPS,
      resize, setZoomIndex, focus, panByDevice, clampCamera, minZoomIndex,
      screenToWorld, screenToWorldDevice, worldToScreen, worldToDevice,
      beginFrame, drawSky, drawBase, drawDeco, drawDecoMid, drawLeaves, drawCells, fillCell, refreshOverview, resetOverview, invalidateAll, colorAt,
      leafEntry: (c) => { const e = cache.get((c * 8) * 2 + 1); return e ? e.leaves : null; },   // (N9 probes)
      swayDebug: () => ({ swaying, flipAt: swayFlipAt, frame }),   // (N9 probes)
      stats: () => ({ cached: cache.size, frame, zoom: camera.zoom, lod: lodForZoom() }),
      get frame() { return frame; },
    };
  }

  // ---- Night sky: stars, moon and drifting pixel clouds (cells on the same grid) ----------------
  function createSky(world, seed) {
    const random = PW.createRandom(seed * 7919 + 17);
    const top = -Math.round(world.height * 1.4);
    const stars = [];
    for (let i = 0; i < 5200; i += 1) {
      const y = Math.round(top + random() * (world.height * 0.5 - top));
      stars.push({ x: Math.round(random() * world.width), y, b: random(), twinkle: random() * 6.28, big: random() < 0.06 });
    }
    const moon = { x: Math.round(world.width * (0.25 + random() * 0.5)), y: Math.round(-world.height * 0.3), r: 46 };
    const moonCanvas = drawMoon(moon.r, random);
    const clouds = [];
    for (let i = 0; i < 30; i += 1) {
      const sprite = drawCloud(random, 180 + random() * 420, 40 + random() * 70);
      clouds.push({ sprite, x: random() * world.width, y: Math.round(-world.height * 0.15 + random() * world.height * 0.33),
        speed: 0.6 + random() * 1.4 });
    }
    let last = 0;
    function draw(ctx, camera, view, frame) {
      const now = performance.now() / 1000;
      const dt = last ? Math.min(0.1, now - last) : 0;
      last = now;
      const z = camera.zoom;
      const x0 = camera.x, y0 = camera.y, x1 = camera.x + view.width / z, y1 = camera.y + view.height / z;
      const px = Math.max(1, Math.round(z));
      for (const star of stars) {
        if (star.x < x0 || star.x > x1 || star.y < y0 || star.y > y1) continue;
        const flicker = 0.65 + 0.35 * Math.sin(now * 1.7 + star.twinkle);
        const level = Math.round((70 + star.b * 150) * flicker);
        ctx.fillStyle = `rgb(${level},${level + 8},${Math.min(255, level + 30)})`;
        const sx = Math.round((star.x - x0) * z), sy = Math.round((star.y - y0) * z);
        ctx.fillRect(sx, sy, px, px);
        if (star.big && z >= 2) {
          ctx.globalAlpha = 0.45;
          ctx.fillRect(sx - px, sy, px, px); ctx.fillRect(sx + px, sy, px, px);
          ctx.fillRect(sx, sy - px, px, px); ctx.fillRect(sx, sy + px, px, px);
          ctx.globalAlpha = 1;
        }
      }
      const mx = Math.round((moon.x - moon.r - x0) * z), my = Math.round((moon.y - moon.r - y0) * z);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(moonCanvas, mx, my, Math.round(moonCanvas.width * z), Math.round(moonCanvas.height * z));
      for (const cloud of clouds) {
        cloud.x += cloud.speed * dt;
        if (cloud.x > world.width + 400) cloud.x = -cloud.sprite.width;
        const cx = Math.round(cloud.x), cy = cloud.y;
        if (cx + cloud.sprite.width < x0 || cx > x1 || cy + cloud.sprite.height < y0 || cy > y1) continue;
        ctx.drawImage(cloud.sprite, Math.round((cx - x0) * z), Math.round((cy - y0) * z),
          Math.round(cloud.sprite.width * z), Math.round(cloud.sprite.height * z));
      }
    }
    return { draw, stars, moon, clouds };
  }
  function drawMoon(r, random) {
    const size = r * 2 + 1;
    const canvas = makeCanvas(size, size);
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(size, size);
    const pixels = new Uint32Array(image.data.buffer);
    const craters = Array.from({ length: 9 }, () => ({ x: (random() * 1.4 - 0.7) * r, y: (random() * 1.4 - 0.7) * r,
      r: r * (0.08 + random() * 0.18) }));
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const dx = x - r, dy = y - r;
        const d = Math.hypot(dx, dy);
        if (d > r) continue;
        let light = 0.78 + 0.22 * (-(dx + dy) / (r * 1.4));
        for (const crater of craters) if (Math.hypot(dx - crater.x, dy - crater.y) < crater.r) light -= 0.12;
        if (d > r - 1.5) light -= 0.1;
        const dither = (PW.hash2(x, y) & 7) / 7 * 0.05;
        const v = Math.max(0, Math.min(1, light + dither));
        pixels[y * size + x] = PW.abgr(Math.round(170 * v + 40), Math.round(176 * v + 40), Math.round(160 * v + 46));
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }
  function drawCloud(random, width, height) {
    width = Math.round(width); height = Math.round(height);
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext('2d');
    const image = ctx.createImageData(width, height);
    const pixels = new Uint32Array(image.data.buffer);
    const puffs = Array.from({ length: 7 + Math.floor(random() * 6) }, () => ({
      x: width * (0.12 + random() * 0.76), y: height * (0.45 + random() * 0.3), r: height * (0.22 + random() * 0.32) }));
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let density = 0;
        for (const puff of puffs) {
          const d = Math.hypot((x - puff.x) / 1.6, y - puff.y) / puff.r;
          if (d < 1) density = Math.max(density, 1 - d);
        }
        if (y > height * 0.78) density *= Math.max(0, 1 - (y - height * 0.78) / (height * 0.22));
        if (density <= 0) continue;
        // Ordered dithering keeps the soft edge on whole cells.
        const threshold = ((x & 3) * 4 + (y & 3) ^ 5) / 16;
        if (density * 2.2 < threshold) continue;
        const lit = y < height * 0.5 ? 1 : 0.8;
        pixels[y * width + x] = PW.abgr(Math.round(34 * lit + 6), Math.round(42 * lit + 6), Math.round(58 * lit + 8), 200);
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas;
  }

  PW.createRenderer = createRenderer;
  PW.ZOOM_STEPS = ZOOM_STEPS;
})();
