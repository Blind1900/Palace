'use strict';
// Free-flying cells: blast ejecta, building debris, water droplets, sparks, leaves and smoke.
// Each particle is traced cell by cell through the grid; landing particles turn back into world
// cells (water droplets always do, so water is conserved), fast debris chips structures it hits.
(function () {
  const PW = window.PW;
  const { M, ID_MASK } = PW;
  const { phase, structural, hardness, breaksTo, palettes, weight, advection, byteWeight: BYTE_WEIGHT, LEAF_WEIGHT, reposeRise: REPOSE_RISE, reposeRun: REPOSE_RUN } = PW.mat;
  // (the game's scale - pw-core's PW.SCALE: every length and rate in cells is today's over k, sc a
  // float, sci whole cells never under 1; k = 1 as before. What other modules hand in - a blast's
  // radius, PW.mat's values, the wind - is theirs, at the scale already)
  const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);

  const GRAVITY = sc(260);  // cells/s^2 (about 1.9 g at 7 cm per cell: snappy but readable) - PW.GRAVITY, at the scale
  const MAX_SPEED = sc(1500); // cells/s: nothing flies faster
  const SLIDE_KEEP = 0.94;  // share of its speed rubble keeps each time it strikes the slope it runs down
  const RUN_FROM = sc(30);  // cells/s a grain landing on a slope steeper than its heap's sets off down it at
  const FLAT_KEEP = 0.7;    // share of its speed along the ground it keeps each time it strikes the flat, or a gentle slope
  // BUBBLE: air in water. It rises (buoyancy against drag gives ~0.5 m/s), wobbles, slides along
  // anything solid above it and pops when it reaches open air. It never leaves the water.
  // LOOSE: a grain of stuff already loose - running down a slope, falling, blown up off the
  // ground - flies as a grain, never gathered into a chunk (see breakage).
  // FLOAT: a leaf lying on water, lighter than it (PW.mat.LEAF_WEIGHT): it rides the surface,
  // drifting with the wind over the water, until it is waterlogged (SOAKED) and sinks slowly
  // through the water to lie on the bottom a while (see floatLeaf).
  // SMOKE and FIRE: a pixel of smoke, or of a fireball's flame, after The Powder Toy's gases (our
  // own code): carried by the air - the weather's wind and a blast's - losing its own speed fast,
  // rising (fire faster), sliding along what it meets, never into it. Fire glows white-hot, then
  // yellow, orange, dark red as its life runs out, and dies - as a pixel of smoke, of the colour it
  // carries, if that colour is not see-through (alpha 0: it leaves nothing). Smoke fades out as its
  // life runs out.
  // (THIN: smoke that thins as it goes - a plume's, off smouldering ground: it leaves dark and thick
  // and is a quarter as thick by the end of its life, spread through the air it has climbed into)
  const F = Object.freeze({ LAND: 1, DAMAGE: 2, WATER: 4, GLOW: 8, SMOKE: 16, LEAF: 32, BUBBLE: 64, LOOSE: 128, FIRE: 256, FLOAT: 512, SOAKED: 1024, THIN: 2048 });
  const FLOAT_LIFE = [14, 30];             // s a leaf floats before it is waterlogged
  const SOAKED_LIFE = 10;                  // s a waterlogged leaf goes on sinking, at most
  const SOAKED_WEIGHT = 45;                // a waterlogged leaf, against water's 30: it sinks, slowly
  const FLOAT_DRIFT = 0.25;                // share of the wind's speed what floats drifts at (as pw-sim's)
  const FIRE_RISE = sc(70), SMOKE_RISE = sc(16);   // cells/s each rises at, in still air
  const FIRE_JITTER = sc(16), SMOKE_JITTER = sc(30);   // cells/s^2: how restless each is (see stepGas)
  const GAS_BRAKE = 7, GAS_LOSS = 3;       // per s: how fast one thrown out loses its own speed, at first and then
  const SMOKE_LIFE = [2.4, 4.6];           // s: what a fire pixel's smoke lives
  // (the flame's colour over its life: white-hot first, dark red last)
  const FLAME = [[255, 252, 236], [255, 240, 170], [255, 214, 104], [255, 178, 60], [248, 136, 40], [226, 96, 30], [184, 64, 26], [124, 40, 22]]
    .map((c) => PW.abgr(c[0], c[1], c[2]));
  // Heat is its own property of every pixel, beside what the pixel is (see PW.glowAt): each
  // carries its temperature, and hot it glows, cooling back to its own colour. Fire is a pixel of
  // its own - a flame, coloured by its life (white-hot as it bursts out, dark red as it dies: see
  // FLAME) - and it is hot too (FIRE_HOT, falling to FIRE_END over its life), so the smoke it dies
  // into is born red-hot and cools at SMOKE_COOL to its own shade within a moment. Sparks and
  // shrapnel, a blast's hot rubble, embers glow and cool as they fly (in COOL_SPARK, COOL_DEBRIS:
  // seconds to lose most of their heat over the air), and what lands hot is still hot in the
  // heap. A liquid does not glow: hot enough, a drop of water flashes to steam.
  const FIRE_HOT = 1500, FIRE_END = 560, SMOKE_COOL = 500;
  const COOL_SPARK = 1.2, COOL_DEBRIS = 2.5;
  const AMBIENT = PW.AMBIENT, GLOW_FROM = PW.GLOW_FROM;
  const BUBBLE_RISE = sc(7);  // cells/s terminal rise speed
  const BUBBLE_WOBBLE = sc(3);  // cells/s it sways from side to side at
  // (a leaf on the water: cells/s it sways at, sinks at waterlogged, and drops off at with the water
  // gone from under it; and cells under the surface it may lie and still be on it, and over it)
  const FLOAT_SWAY = sc(1.5), SOAKED_SINK = sc(2), FLOAT_DROP = sc(1);
  const SURFACE_DEEP = sci(4), SURFACE_OVER = sci(3);
  // (a falling leaf's eddy: its phase per cell across and down - a rate per cell, k times a cell's
  // at k - and its sway and flutter, cells/s^2; a grain's in water, cells/s^2)
  const EDDY_X = 0.045 * K, EDDY_Y = 0.03 * K;
  const LEAF_SWAY = sc(26), LEAF_FLUTTER = sc(8), LEAF_BOB = sc(14), WET_SWAY_X = sc(40), WET_SWAY_Y = sc(25);
  // (speeds, cells/s: debris knocking down plants and fittings it flies through, and its blow's
  // measure; a strike shaking the ground; one chipping a structure, and its measure there; slow
  // enough to come to rest; a leaf to lie where it came down; an effect to go out against what it
  // struck; rubble running fast enough to throw up dust, and how fast it drops onto the slope)
  const SMASH = sc(110), BLOW_UNIT = sc(200), SHOCK_FROM = sc(40), CHIP_FROM = sc(90), CHIP_UNIT = sc(400);
  const SETTLE = sc(45), LEAF_REST = sc(60), FIZZLE = sc(30), DUST_RUN = sc(110), RUN_DROP = sc(12);
  const DUST_UP = sci(3);   // cells over the slope the dust it throws up is laid
  // (whole cells: how far up a landing grain looks for room, and rolls down a heap at most; how tall
  // a column of water it displaces may be; how far up, and to the side, gas is pushed out of its way)
  const DEPOSIT_CLIMB = sci(400), ROLL_MAX = sci(160), COLUMN_MAX = sci(512), GAS_UP = sci(200), GAS_SIDE = sci(160);
  // (a chipped cell's throw - its jitter, and up - and shrapnel's lift off a chunk; how hard its
  // grains fly apart as a chunk shatters, at most; how fast cracked parts fly apart, and up; a drop
  // of steam condensing, its fall; cells/s all)
  const CHIP_JITTER = sc(40), CHIP_UP = sc(30), SHARD_UP = sc(15), KICK_MAX = sc(30), APART = sc(15), CRACK_UP = sc(10), STEAM_DROP = sc(20);

  function createParticles(world, capacity = 32768) {
    const { mat, width: W, height: H } = world;
    // Two pools in one store (the user's yes, 2026-12-04 - the storm tick's effects pool): matter -
    // what carries a cell of the world: grains, lumps, drops, chunks - in [0, count); the effects -
    // smoke, flame, sparks, leaves, bubbles, carrying none - in [E0, E0 + ecount), EFFECTS of them at
    // most. An effect never takes matter's place nor renumbers it, nothing the world does counts it
    // (count is matter's), and it writes nothing to the world - so how many effects there are, or
    // how finely they are drawn, never changes what happens.
    const EFFECTS = capacity >> 1, E0 = capacity, SIZE = capacity + EFFECTS;
    const px = new Float32Array(SIZE), py = new Float32Array(SIZE);
    const vx = new Float32Array(SIZE), vy = new Float32Array(SIZE);
    const life = new Float32Array(SIZE), age = new Float32Array(SIZE);
    const cell = new Uint8Array(SIZE), flags = new Uint16Array(SIZE);
    const color = new Uint32Array(SIZE), owner = new Uint16Array(SIZE);
    const painted = new Uint8Array(SIZE);   // carries its own colour (a piece of a building)
    const temp = new Float32Array(SIZE);    // °C
    // Shock energy of strikes, gathered over 16x16-cell tiles until the vibration system takes it.
    // (at the scale as it comes: a cell's weight times its speed in cells/s squared - what
    // pw-stability weighs it against is its own - over tiles IMPACT_TILE cells a side: a length,
    // over k, so as many strikes go into each shock as did)
    const IMPACT_TILE = sci(16);
    const impactKey = (cx, cy) => Math.floor(cy / IMPACT_TILE) * 4096 + Math.floor(cx / IMPACT_TILE);
    const impacts = new Map();
    function drainImpacts(fn) {
      for (const [key, energy] of impacts) fn((key % 4096) * IMPACT_TILE + IMPACT_TILE / 2, (key / 4096 | 0) * IMPACT_TILE + IMPACT_TILE / 2, energy);
      impacts.clear();
    }
    let count = 0, ecount = 0;
    const listeners = { chip: null, hitUnit: null };
    // (and the counts kept only once something happens, on it from the start: a key added mid-blast
    // throws away the step compiled against it - see pw-core's createWorld)
    const stats = { count: 0, effects: 0, landed: 0, chipped: 0, chunks: 0,
      grains: undefined, chunkCells: undefined, maxChunk: undefined, bigChunks: undefined, shattered: undefined, cracked: undefined,
      lumps: undefined, lumpCells: undefined, gasLost: undefined, evicted: undefined, effectsHalf: undefined };

    // A chunk: a particle that is a clump of cells flying together (see breakage). Its cells are
    // kept as offsets from its anchor (its bottom row, in the middle), the particle's position.
    const CHUNKS = 2048, CHUNK_CELLS = 256;
    const chunkOf = new Int16Array(SIZE).fill(-1);
    const chunkN = new Uint16Array(CHUNKS);
    const chunkDx = new Int8Array(CHUNKS * CHUNK_CELLS), chunkDy = new Int8Array(CHUNKS * CHUNK_CELLS);
    const chunkColor = new Uint32Array(CHUNKS * CHUNK_CELLS), chunkByte = new Uint8Array(CHUNKS * CHUNK_CELLS);
    const freeChunks = [];
    for (let k = CHUNKS - 1; k >= 0; k -= 1) freeChunks.push(k);

    // (`heat`: its temperature, °C; left out, a fire pixel is white-hot, smoke, a leaf or a bubble
    // is at the air's, and anything else is as hot as where it came from)
    function spawn(x, y, svx, svy, byte, rgba, fl, lifeSeconds = 6, own = 0, heat = 0) {
      // (what breaks off in the same tick is gathered first, to go as chunks - see breakage)
      if ((fl & F.LAND) && !(fl & (F.WATER | F.LEAF | F.GLOW | F.SMOKE | F.BUBBLE | F.LOOSE)) && kindOf(byte) !== KIND.NONE) {
        if (pend.n >= PEND_MAX) flushDebris();
        const k = pend.n++;
        pend.x[k] = x; pend.y[k] = y; pend.vx[k] = svx; pend.vy[k] = svy; pend.byte[k] = byte;
        pend.rgba[k] = rgba || 0; pend.fl[k] = fl; pend.life[k] = lifeSeconds; pend.own[k] = own; pend.heat[k] = heat || heatHere(x, y);
        return -1;
      }
      return spawnNow(x, y, svx, svy, byte, rgba, fl, lifeSeconds, own, heat);
    }
    const heatHere = (x, y) => PW.heatAt(world, x | 0, y | 0);
    // (a place for a particle carrying `byte`: matter in its pool, an effect in its own - see SIZE; -1
    // if its pool is full. Matter never waits on an effect, nor an effect on matter)
    const slotFor = (byte) => (byte ? (count < capacity ? count++ : -1) : (ecount < EFFECTS ? E0 + ecount++ : -1));
    function spawnNow(x, y, svx, svy, byte, rgba, fl, lifeSeconds = 6, own = 0, heat = 0) {
      if (!heat) heat = fl & F.FIRE ? FIRE_HOT : fl & (F.SMOKE | F.LEAF | F.BUBBLE) ? AMBIENT : heatHere(x, y);
      const i = slotFor(byte);
      if (i < 0) {
        // Over capacity: settle land particles straight into the grid, drop cosmetic ones. (Water
        // is never dropped: shut in, it goes to the nearest open cell.) An effect over its pool's
        // room is not made.
        if (byte && (fl & (F.LAND | F.WATER)) && !deposit(x, y, byte, fl, rgba, heat) && (fl & F.WATER)) depositNear(x, y, byte, fl, rgba, heat);
        return -1;
      }
      put(i, x, y, svx, svy, byte, rgba, fl, lifeSeconds, own, heat);
      return i;
    }
    function put(i, x, y, svx, svy, byte, rgba, fl, lifeSeconds, own, heat) {
      px[i] = x; py[i] = y; vx[i] = svx; vy[i] = svy;
      cell[i] = byte; flags[i] = fl; color[i] = rgba || paletteColor(byte, x, y); painted[i] = rgba ? 1 : 0;
      life[i] = lifeSeconds; age[i] = 0; owner[i] = own; chunkOf[i] = -1; temp[i] = heat;
    }

    // ---- Breakage ---------------------------------------------------------------------------------
    // Things do not break into a fine powder only: what breaks off together flies as chunks, as
    // its kind of stuff breaks. Earth falls as a smooth powder with an odd clod in it; rock and
    // concrete break into sharp, jagged lumps with dust and grit; a building's frame into slabs of
    // its floors, lengths of its pillars and blocks of its walls, with shrapnel and dust; wood into
    // lengths of trunk and branch, with splinters. Everything breaking off in one tick is gathered,
    // then cut along jagged lines into tiles (smaller for harder stuff); the cells of a tile that
    // touch each other and are flying the same way are one chunk, so a chunk takes the shape of
    // what it broke from - a slab off a floor, a length off a pillar - and goes with their speed.
    const KIND = Object.freeze({ NONE: 0, EARTH: 1, ROCK: 2, MASONRY: 3, METAL: 4, WOOD: 5 });
    const kindTable = new Uint8Array(256);
    for (let v = 0; v < 4; v += 1) {
      const b = (id) => (id | v << 6) & 255;
      for (const id of [M.LOOSE_SOIL, M.SAND, M.ASH, M.SOIL, M.TOPSOIL, M.CLAY, M.GRASS]) kindTable[b(id)] = KIND.EARTH;
      for (const id of [M.LOOSE_STONE, M.GRAVEL, M.STONE, M.ORE]) kindTable[b(id)] = KIND.ROCK;
      for (const id of [M.RUBBLE, M.RUIN]) kindTable[b(id)] = KIND.MASONRY;
      kindTable[b(M.WRECK)] = KIND.METAL;
    }
    kindTable[M.DEBRIS | PW.DEBRIS_KIND.CONCRETE << 6] = KIND.MASONRY;
    kindTable[M.DEBRIS | PW.DEBRIS_KIND.BRICK << 6] = KIND.MASONRY;
    kindTable[M.DEBRIS | PW.DEBRIS_KIND.METAL << 6] = KIND.METAL;
    kindTable[M.DEBRIS | PW.DEBRIS_KIND.WOOD << 6] = KIND.WOOD;
    const kindOf = (byte) => kindTable[byte & 255];
    // Per kind: how it breaks into tiles - blocks `big` cells across, each left whole (share
    // `whole`), cut in two each way (`halves`) or in three, along lines as jagged as `jag` (cells) -
    // so its chunks come in a range of sizes, concrete and rock from a few cells to a slab; the
    // share of tiles that hold together (the rest fall as grains); the share of cells that go as
    // dust, and thrown off as shrapnel or splinters (faster grains). And how hard a chunk of it
    // strikes something and still comes to rest whole, as a lump (cells/s): see the step.
    // (`big` whole cells and `jag` cells at the scale, `lands` cells/s; the shares as they are)
    const BREAK = [];
    BREAK[KIND.EARTH] = { big: sci(6), whole: 0.1, halves: 0.3, jag: sc(2), chunky: 0.1, dust: 0, shard: 0, lands: sc(60) };
    BREAK[KIND.ROCK] = { big: sci(16), whole: 0.3, halves: 0.4, jag: sc(4), chunky: 0.92, dust: 0.1, shard: 0.05, lands: sc(170) };
    BREAK[KIND.MASONRY] = { big: sci(16), whole: 0.3, halves: 0.4, jag: sc(3), chunky: 0.92, dust: 0.08, shard: 0.06, lands: sc(160) };
    BREAK[KIND.METAL] = { big: sci(8), whole: 0.2, halves: 0.4, jag: sc(2), chunky: 0.3, dust: 0, shard: 0.6, lands: sc(200) };
    BREAK[KIND.WOOD] = { big: sci(12), whole: 0.4, halves: 0.4, jag: sc(2), chunky: 0.92, dust: 0, shard: 0.1, lands: sc(150) };
    // (cells of a chunk - an area: over k^2 - from which it cracks into chunks, smaller into grains;
    // and from which into three, not two)
    const CRACK_MIN = 8 / (K * K), CRACK_THREE = 60 / (K * K);
    const PEND_MAX = 32768;
    const pend = { n: 0, x: new Float32Array(PEND_MAX), y: new Float32Array(PEND_MAX), vx: new Float32Array(PEND_MAX), vy: new Float32Array(PEND_MAX),
      byte: new Uint8Array(PEND_MAX), rgba: new Uint32Array(PEND_MAX), fl: new Uint16Array(PEND_MAX), life: new Float32Array(PEND_MAX), own: new Uint16Array(PEND_MAX), heat: new Float32Array(PEND_MAX) };
    // (a jagged line's run: cells along it each jag holds)
    const JAG_RUN = sc(3);
    const jag = (a, b, amp) => ((PW.hash2(Math.floor(a / JAG_RUN), b) & 7) / 7 - 0.5) * amp;
    // (the jagged tile the cell (x, y) of a kind breaks off in: its block, cut as the block is cut)
    function tileOf(x, y, kind, rule, out) {
      const jx = x + jag(y, 7, rule.jag), jy = y + jag(x, 9, rule.jag);
      const bx = Math.floor(jx / rule.big), by = Math.floor(jy / rule.big);
      const h = (PW.hash3(bx, by, kind + 31) & 1023) / 1024;
      const cuts = h < rule.whole ? 1 : h < rule.whole + rule.halves ? 2 : 3, size = rule.big / cuts;
      out[0] = bx * 3 + Math.min(cuts - 1, Math.floor((jx - bx * rule.big) / size));
      out[1] = by * 3 + Math.min(cuts - 1, Math.floor((jy - by * rule.big) / size));
      return out;
    }
    const TILE = [0, 0];
    // Debris broken off over a few ticks, piece by piece next to each other - a storey crushed row
    // by row, the foot of a building ground away - is held back and let go together, so it goes as
    // chunks too (slabs of its floors, lumps of its walls), not grain by grain.
    const HOLD_TICKS = 4, HOLD_MAX = 16384;
    const held = { n: 0, x: new Float32Array(HOLD_MAX), y: new Float32Array(HOLD_MAX), vx: new Float32Array(HOLD_MAX), vy: new Float32Array(HOLD_MAX),
      byte: new Uint8Array(HOLD_MAX), rgba: new Uint32Array(HOLD_MAX), fl: new Uint16Array(HOLD_MAX), life: new Float32Array(HOLD_MAX), own: new Uint16Array(HOLD_MAX), heat: new Float32Array(HOLD_MAX) };
    let heldFor = 0;
    function hold(x, y, svx, svy, byte, rgba, fl, lifeSeconds = 6, own = 0, heat = 0) {
      if (held.n >= HOLD_MAX || !(fl & F.LAND) || kindOf(byte) === KIND.NONE) return spawn(x, y, svx, svy, byte, rgba, fl, lifeSeconds, own, heat);
      const k = held.n++;
      held.x[k] = x; held.y[k] = y; held.vx[k] = svx; held.vy[k] = svy; held.byte[k] = byte;
      held.rgba[k] = rgba || 0; held.fl[k] = fl; held.life[k] = lifeSeconds; held.own[k] = own; held.heat[k] = heat || heatHere(x, y);
      return -1;
    }
    function release() {
      for (let k = 0; k < held.n; k += 1) {
        if (pend.n >= PEND_MAX) flushDebris();
        const j = pend.n++;
        pend.x[j] = held.x[k]; pend.y[j] = held.y[k]; pend.vx[j] = held.vx[k]; pend.vy[j] = held.vy[k]; pend.byte[j] = held.byte[k];
        pend.rgba[j] = held.rgba[k]; pend.fl[j] = held.fl[k]; pend.life[j] = held.life[k]; pend.own[j] = held.own[k]; pend.heat[j] = held.heat[k];
      }
      held.n = 0;
    }
    function flushDebris() {
      if (held.n && (heldFor += 1) >= HOLD_TICKS) { heldFor = 0; release(); }
      const n = pend.n;
      if (!n) return;
      pend.n = 0;
      // (each cell's tile: its kind, and the jagged tile it falls in)
      const groups = new Map();
      for (let k = 0; k < n; k += 1) {
        const kind = kindOf(pend.byte[k]), rule = BREAK[kind];
        const x = Math.floor(pend.x[k]), y = Math.floor(pend.y[k]);
        const [tx, ty] = tileOf(x, y, kind, rule, TILE);
        const key = (kind * 65536 + (ty & 65535)) * 65536 + (tx & 65535);
        let tile = groups.get(key);
        if (!tile) { tile = { tx, ty, ks: [] }; groups.set(key, tile); }
        tile.ks.push(k);
      }
      for (const tile of groups.values()) {
        const g = tile.ks, kind = kindOf(pend.byte[g[0]]), rule = BREAK[kind];
        const holds = g.length > 1 && (PW.hash3(tile.tx, tile.ty, kind + 17) & 1023) < rule.chunky * 1024;
        // (cells of the tile that touch each other are one chunk: looked up in a small grid over
        // the tile, stamped for this tile alone - a blast lets go of tens of thousands at once)
        stamp += 1;
        let gx0 = Infinity, gy0 = Infinity, gx1 = -Infinity, gy1 = -Infinity;
        if (holds) for (const k of g) { const x = Math.floor(pend.x[k]), y = Math.floor(pend.y[k]); if (x < gx0) gx0 = x; if (x > gx1) gx1 = x; if (y < gy0) gy0 = y; if (y > gy1) gy1 = y; }
        const small = gx1 - gx0 < TILE_GRID - 2 && gy1 - gy0 < TILE_GRID - 2;
        const at = holds && !small ? new Map() : null;
        if (holds) for (const k of g) {
          const x = Math.floor(pend.x[k]), y = Math.floor(pend.y[k]);
          if (at) { at.set(y * 65536 + x, k); continue; }
          const c = (y - gy0 + 1) * TILE_GRID + x - gx0 + 1;
          tileAt[c] = k; tileStamp[c] = stamp;
        }
        for (const k of g) {
          if (doneStamp[k] === stamp) continue;
          // (one list, emptied for each chunk - launch takes what it needs from it: a new one for
          // each of tens of thousands of cells kept the step being thrown away and made again)
          const part = partList;
          part.length = 0; part.push(k);
          doneStamp[k] = stamp;
          if (holds) for (let q = 0; q < part.length && part.length < CHUNK_CELLS; q += 1) {
            const cx = Math.floor(pend.x[part[q]]), cy = Math.floor(pend.y[part[q]]);
            for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
              let j;
              if (at) j = at.get((cy + dy) * 65536 + cx + dx);
              else { const c = (cy + dy - gy0 + 1) * TILE_GRID + cx + dx - gx0 + 1; j = tileStamp[c] === stamp ? tileAt[c] : undefined; }
              if (j !== undefined && doneStamp[j] !== stamp && part.length < CHUNK_CELLS) { doneStamp[j] = stamp; part.push(j); }
            }
          }
          launch(part, kind, rule);
        }
      }
    }
    const TILE_GRID = 32;
    const tileAt = new Int32Array(TILE_GRID * TILE_GRID), tileStamp = new Uint32Array(TILE_GRID * TILE_GRID), doneStamp = new Uint32Array(PEND_MAX);
    const lumpAt = new Uint32Array(64 * 64);
    let stamp = 0, lumpStamp = 0;
    const partList = [], keepList = [];   // (see flushDebris, launch)
    // Send the cells `part` (pending entries) off as one chunk - or, a single cell, as a grain; some
    // go as dust, some as shrapnel thrown off faster.
    function launch(part, kind, rule) {
      let keep = part;
      if (part.length > 1 && (rule.dust || rule.shard)) {
        keep = keepList;
        keep.length = 0;
        for (const k of part) {
          const h = (PW.hash3(Math.floor(pend.x[k]), Math.floor(pend.y[k]), 0xd5) & 1023) / 1024;
          if (h < rule.dust) {
            const x = Math.floor(pend.x[k]), y = Math.floor(pend.y[k]);
            if (x > 0 && y > 0 && x < W - 1 && y < H - 1 && (mat[y * W + x] & ID_MASK) === M.AIR) PW.set(world, x, y, M.DUST | 2 << 6, { quiet: true });
          } else if (h < rule.dust + rule.shard) {
            spawnNow(pend.x[k], pend.y[k], pend.vx[k] * 1.35, pend.vy[k] * 1.2 - SHARD_UP, pend.byte[k], pend.rgba[k], pend.fl[k], pend.life[k], pend.own[k], pend.heat[k]);
          } else keep.push(k);
        }
      }
      if (!keep.length) return;
      // (a chunk takes one place in matter's pool - see slotFor)
      const i = keep.length > 1 && freeChunks.length ? slotFor(pend.byte[keep[0]], F.LAND) : -1;
      if (i < 0) {
        stats.grains = (stats.grains || 0) + keep.length;
        for (const k of keep) spawnNow(pend.x[k], pend.y[k], pend.vx[k], pend.vy[k], pend.byte[k], pend.rgba[k], pend.fl[k], pend.life[k], pend.own[k], pend.heat[k]);
        return;
      }
      // (its anchor: the middle of its bottom row; it goes as one of its cells was thrown - so
      // chunks fly as far and as variously as the grains would have)
      let sx = 0, bottom = -Infinity, lifeMax = 0, fl = 0, heat = 0;
      for (const k of keep) {
        sx += Math.floor(pend.x[k]); bottom = Math.max(bottom, Math.floor(pend.y[k]));
        lifeMax = Math.max(lifeMax, pend.life[k]); fl |= pend.fl[k]; heat += pend.heat[k];
      }
      const ax = Math.round(sx / keep.length), m = keep.length;
      const k0 = keep[0], kv = keep[PW.hash2(ax, bottom) % m];
      // (a lump is as hot as its cells were, together)
      put(i, ax + 0.5, bottom + 0.5, pend.vx[kv], pend.vy[kv], pend.byte[k0], pend.rgba[k0], fl, lifeMax, pend.own[k0], heat / m || heatHere(ax + 0.5, bottom + 0.5));
      const c = freeChunks.pop(), base = c * CHUNK_CELLS;
      chunkOf[i] = c; chunkN[c] = m;
      // (its cells by place, stamped in a small grid round its anchor - (dx, dy) to (dx + 32,
      // dy + 63): a chunk is never wider than its tile)
      lumpStamp += 1;
      for (let q = 0; q < m; q += 1) {
        const k = keep[q];
        chunkDx[base + q] = Math.max(-127, Math.min(127, Math.floor(pend.x[k]) - ax));
        chunkDy[base + q] = Math.max(-127, Math.floor(pend.y[k]) - bottom);
        chunkByte[base + q] = pend.byte[k];
        chunkColor[base + q] = pend.rgba[k] || paletteColor(pend.byte[k], pend.x[k], pend.y[k]);
        const dx = chunkDx[base + q], dy = chunkDy[base + q];
        if (dx > -31 && dx < 31 && dy > -63) lumpAt[(dy + 63) * 64 + dx + 32] = lumpStamp;
      }
      const has = (dx, dy) => dx > -32 && dx < 32 && dy > -64 && dy <= 0 && lumpAt[(dy + 63) * 64 + dx + 32] === lumpStamp;
      // (a lump of something: lit along its top and left edges, in shadow along its bottom and
      // right - it reads as a solid lump, in the air and where it comes to rest)
      if (m >= 4) {
        for (let q = 0; q < m; q += 1) {
          const dx = chunkDx[base + q], dy = chunkDy[base + q];
          const top = !has(dx, dy - 1), lft = !has(dx - 1, dy);
          const bot = !has(dx, dy + 1), rgt = !has(dx + 1, dy);
          const k = top ? LUMP_LIT : bot ? LUMP_SHADE : lft ? (LUMP_LIT + 1) / 2 : rgt ? (LUMP_SHADE + 1) / 2 : 1;
          if (k !== 1) chunkColor[base + q] = shade(chunkColor[base + q], k);
        }
      }
      stats.chunks += 1;
      stats.chunkCells = (stats.chunkCells || 0) + m;
      if (m >= 30) stats.bigChunks = (stats.bigChunks || 0) + 1;
      stats.maxChunk = Math.max(stats.maxChunk || 0, m);
    }
    const LUMP_LIT = 1.22, LUMP_SHADE = 0.68;
    const shade = (rgba, k) => {
      const c = PW.unpack(rgba);
      return PW.abgr(Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k));
    };
    // Would a grain of `id` set down at (gx, gy), on what is under it, lie on a slope steeper than
    // a heap of it stands at, `d` way (its angle of repose: `rise` cells down over `run` cells out -
    // see PW.mat)? A step of two beside it is steeper than any; and more than `rise` down within
    // `run` cells out. Then it runs on down it.
    function steeper(gx, gy, d, id, fl) {
      const free = (x, y) => x >= 1 && x < W - 1 && y >= 0 && y < H - 1 && open(mat[y * W + x] & ID_MASK, fl) && !shut(y * W + x);
      if (free(gx + d, gy) && free(gx + d, gy + 1)) return true;
      const rise = REPOSE_RISE[id], run = REPOSE_RUN[id];
      if (run < 2) return false;
      for (let s = 1; s <= run; s += 1) if (!free(gx + s * d, gy)) return false;
      for (let s = 1; s <= rise; s += 1) if (!free(gx + run * d, gy + s)) return false;
      return true;
    }
    // A chunk come to rest with its anchor at (x, y): its cells into the grid, from its bottom row
    // up. It lies there whole, a lump the shape it broke off in - each of its cells where it is,
    // on what it came down on (held as loose stuff lying still is: see pw-sim) - but for what of
    // it is inside something, which settles on the heap as its stuff does. (A supply line's bore is
    // inside something: a lump landing at a break laid its cells along the lane past it - the bore's
    // air - ONE_CORE's seed 7 in pw-bore. Shut, as everywhere a grain lands; underSolid is in shut.)
    function depositChunk(i, x, y) {
      const c = chunkOf[i], base = c * CHUNK_CELLS, m = chunkN[c];
      const order = [];
      for (let q = 0; q < m; q += 1) order.push(q);
      order.sort((a, b) => chunkDy[base + b] - chunkDy[base + a]);
      for (const q of order) {
        const gx = x + chunkDx[base + q], gy = y + chunkDy[base + q], byte = chunkByte[base + q];
        if (gx >= 1 && gy >= 1 && gx < W - 1 && gy < H - 1 && (mat[gy * W + gx] & ID_MASK) === M.AIR && !shut(gy * W + gx)) {
          PW.set(world, gx, gy, byte);
          // (keeping its look: a piece of a building its colours, dulled with dust; any lump its
          // light and shadow - see launch)
          if ((byte & ID_MASK) === M.DEBRIS) PW.setLayer(world, 'paint', gx, gy, rubbleTone(chunkColor[base + q], gx, gy));
          else if (m >= 4) PW.setLayer(world, 'paint', gx, gy, chunkColor[base + q]);
          keepHeat(gx, gy, temp[i]);
          stats.landed += 1;
          continue;
        }
        const [cx, cy] = cellOf(c, q, x, y);
        deposit(cx, cy, byte, flags[i], chunkColor[base + q], temp[i]);
      }
      stats.lumps = (stats.lumps || 0) + 1;
      stats.lumpCells = (stats.lumpCells || 0) + m;
    }
    // (a piece of a building's colour as rubble: a little dulled with dust)
    const rubbleTone = (paint, x, y) => {
      const c = PW.unpack(paint), k = 0.78 + (PW.hash2(x, y) & 15) / 100;
      return PW.abgr(c[0] * k + 18, c[1] * k + 16, c[2] * k + 14);
    };
    function paletteColor(byte, x, y) {
      if (!byte) return PW.abgr(255, 255, 255);
      return palettes[byte & ID_MASK][(byte >> 6) * 2 + (PW.hash2(x | 0, y | 0) & 1)];
    }
    function kill(i) {
      if (chunkOf[i] >= 0) { freeChunks.push(chunkOf[i]); chunkOf[i] = -1; }
      // (the last of its own pool takes its place: an effect's death never renumbers matter)
      const last = i >= E0 ? E0 + --ecount : --count;
      if (i === last) return;
      px[i] = px[last]; py[i] = py[last]; vx[i] = vx[last]; vy[i] = vy[last];
      life[i] = life[last]; age[i] = age[last]; cell[i] = cell[last]; flags[i] = flags[last];
      color[i] = color[last]; owner[i] = owner[last]; painted[i] = painted[last]; temp[i] = temp[last];
      chunkOf[i] = chunkOf[last]; chunkOf[last] = -1;
    }
    // (colour c a share k of the way to colour d, and the more solid the more of d)
    const mix = (c, d, k) => {
      const r = (c & 255) + ((d & 255) - (c & 255)) * k, g = (c >>> 8 & 255) + ((d >>> 8 & 255) - (c >>> 8 & 255)) * k, b = (c >>> 16 & 255) + ((d >>> 16 & 255) - (c >>> 16 & 255)) * k;
      return (Math.max(c >>> 24, Math.round(255 * k)) << 24 | Math.round(b) << 16 | Math.round(g) << 8 | Math.round(r)) >>> 0;
    };
    // (what comes to rest hot is still hot where it lies: its heat goes into the cell - see pw-heat)
    const keepHeat = (x, y, t) => { if (t > AMBIENT + 30 && t > PW.heatAt(world, x, y)) PW.setHeat(world, x, y, t); };
    // Chunk i, at (x, y) going `speed`, breaks into its grains: each from its own cell, going on
    // as the chunk was going (a little apart from each other) - so each bounces or runs on down the
    // slope as a grain does. (The blow was the chunk's: its grains do no more damage.)
    function shatter(i, x, y, speed) {
      const c = chunkOf[i], base = c * CHUNK_CELLS, ax = Math.floor(x), ay = Math.floor(y);
      const kick = Math.min(KICK_MAX, speed * 0.1);
      for (let q = 0; q < chunkN[c]; q += 1) {
        const [gx, gy] = cellOf(c, q, ax, ay);
        const h = PW.hash3(gx, gy, q);
        const jx = ((h & 255) / 255 - 0.5) * 2 * kick, jy = ((h >>> 8 & 255) / 255 - 0.5) * kick;
        spawnNow(gx + 0.5, gy + 0.5, vx[i] + jx, vy[i] + jy, chunkByte[base + q], chunkColor[base + q], (flags[i] | F.LOOSE) & ~F.DAMAGE, life[i], owner[i], temp[i]);
      }
      stats.shattered = (stats.shattered || 0) + 1;
    }
    // Chunk i, at (x, y) going `speed`, struck hard: it cracks across - along a jagged line through
    // its middle, at a slant - into two smaller chunks (a big one into three), crumbling a little
    // as they come apart (see launch), each bouncing off what it struck the way the chunk was going,
    // the parts thrown a little apart. (False if it cannot: then it shatters.)
    function crack(i, x, y, speed, blockedX) {
      const c = chunkOf[i], base = c * CHUNK_CELLS, m = chunkN[c], ax = Math.floor(x), ay = Math.floor(y);
      if (pend.n + m > PEND_MAX || freeChunks.length < 3) return false;
      const kind = kindOf(chunkByte[base]), rule = BREAK[kind];
      const h = PW.hash3(ax, ay, m), a = (h & 1023) / 1024 * Math.PI, nx = Math.cos(a), ny = Math.sin(a);
      const parts = m >= CRACK_THREE ? 3 : 2;
      // (off a wall it bounces back; off the ground, up)
      const bvx = blockedX ? -vx[i] * 0.3 : vx[i] * 0.7, bvy = blockedX ? vy[i] * 0.7 : -Math.abs(vy[i]) * 0.3;
      // (its cells, as pending debris after the last of the tick's: see flushDebris)
      const k0 = pend.n, t = new Float32Array(m);
      let mx = 0, my = 0;
      for (let q = 0; q < m; q += 1) {
        const [gx, gy] = cellOf(c, q, ax, ay), k = k0 + q;
        pend.x[k] = gx + 0.5; pend.y[k] = gy + 0.5; pend.byte[k] = chunkByte[base + q]; pend.rgba[k] = chunkColor[base + q];
        pend.fl[k] = flags[i] & ~F.DAMAGE; pend.life[k] = life[i]; pend.own[k] = owner[i]; pend.heat[k] = temp[i];
        mx += gx; my += gy;
      }
      mx /= m; my /= m;
      let lo = Infinity, hi = -Infinity;
      for (let q = 0; q < m; q += 1) {
        const px0 = pend.x[k0 + q], py0 = pend.y[k0 + q];
        t[q] = (px0 - mx) * nx + (py0 - my) * ny + jag(px0 + py0, 13, rule.jag);
        if (t[q] < lo) lo = t[q]; if (t[q] > hi) hi = t[q];
      }
      const groups = Array.from({ length: parts }, () => []);
      for (let q = 0; q < m; q += 1) groups[Math.min(parts - 1, Math.floor((t[q] - lo) / (hi - lo + 1e-6) * parts))].push(k0 + q);
      groups.forEach((g, p) => {
        const apart = (p - (parts - 1) / 2) * (APART + speed * 0.12);
        for (const k of g) { pend.vx[k] = bvx + nx * apart; pend.vy[k] = bvy + ny * apart - CRACK_UP; }
        if (g.length) launch(g, kind, rule);
      });
      stats.cracked = (stats.cracked || 0) + 1;
      return true;
    }
    // Where cell q of chunk c (anchored at ax, ay) is in the world - or, if it is inside something
    // solid (the chunk's anchor is what it struck with: the rest of it may have swung into a
    // wall), at the anchor.
    function cellOf(c, q, ax, ay) {
      const base = c * CHUNK_CELLS, gx = ax + chunkDx[base + q], gy = ay + chunkDy[base + q];
      if (gx < 1 || gy < 1 || gx >= W - 1 || gy >= H - 1 || !OPEN[mat[gy * W + gx] & ID_MASK] || shut(gy * W + gx)) return [ax, ay];
      return [gx, gy];
    }
    // Particle i comes to rest at (x, y) in the grid (a chunk, all its cells).
    function land(i, x, y) {
      // (an effect comes to rest as nothing: it writes nothing to the world - see SIZE)
      if (i >= E0) return true;
      if (chunkOf[i] >= 0) { depositChunk(i, Math.floor(x), Math.floor(y)); return true; }
      return deposit(x, y, cell[i], flags[i], painted[i] ? color[i] : 0, temp[i]);
    }
    const landNear = (i, x, y) => depositNear(x, y, cell[i], flags[i], painted[i] ? color[i] : 0, temp[i]);
    // (into the nearest open cell within NEAR_REACH round (x, y), ring by ring)
    const NEAR_REACH = sci(48);
    function depositNear(x, y, byte, fl, paint, heat) {
      const cx = Math.floor(x), cy = Math.floor(y);
      for (let r = 1; r <= NEAR_REACH; r += 1) {
        for (let d = -r; d <= r; d += 1) {
          for (const [ox, oy] of [[d, -r], [d, r], [-r, d], [r, d]]) {
            const nx = cx + ox, ny = cy + oy;
            if (nx < 1 || ny < 1 || nx >= W - 1 || ny >= H - 1 || !OPEN[mat[ny * W + nx] & ID_MASK] || shut(ny * W + nx)) continue;
            return deposit(nx + 0.5, ny + 0.5, byte, fl, paint, heat);
          }
        }
      }
      return false;
    }
    // A grain coming to rest in water takes the place of the water it lands in, and that water
    // goes up to the top of the column it stands in: the surface rises by the grain's volume.
    // (false where the water is shut in and cannot rise)
    function displace(cx, cy) {
      let top = cy;
      while (top > 0 && phase[mat[(top - 1) * W + cx] & ID_MASK] === PW.PHASE.LIQUID && cy - top < COLUMN_MAX) top -= 1;
      if (top === 0 || !OPEN[mat[(top - 1) * W + cx] & ID_MASK] || shut((top - 1) * W + cx)) return false;
      clearGas(cx, top - 1);
      PW.set(world, cx, top - 1, mat[cy * W + cx]);
      return true;
    }
    // Smoke, dust or steam lying where something comes to rest is pushed out of its way, not lost:
    // up through the cloud to clear air over it, or, in a thick cloud, out to its side. (Steam with
    // nowhere to go condenses there as a drop of water: the water is never lost.)
    function clearGas(cx, cy) {
      const there = mat[cy * W + cx];
      if (phase[there & ID_MASK] !== PW.PHASE.GAS) return;
      // (smoke may go into a supply line's bore; steam and dust not - see shut)
      const may = (j) => (mat[j] & ID_MASK) === M.AIR && ((there & ID_MASK) === M.SMOKE || !shut(j));
      for (let up = cy - 1; up > 0 && cy - up <= GAS_UP; up -= 1) if (may(up * W + cx)) { PW.set(world, cx, up, there, { quiet: true }); return; }
      for (let k = 1; k <= GAS_SIDE; k += 1) for (const sx of [cx - k, cx + k]) {
        if (sx > 0 && sx < W - 1 && may(cy * W + sx)) { PW.set(world, sx, cy, there, { quiet: true }); return; }
      }
      if ((there & ID_MASK) === M.STEAM) { spawn(cx + 0.5, cy + 0.5, 0, -STEAM_DROP, M.WATER, 0, F.WATER, 6); return; }
      stats.gasLost = (stats.gasLost || 0) + 1;
    }
    // Put a landed particle into the first open cell at or above (x, y): air, or water it is heavy
    // enough to sink in (a light one rests on the surface). (A grain that came to rest and was
    // buried by the rest of the heap landing on it goes to the top of the heap.)
    // (a cell a grain may roll into: in the map, open, not a bore's - made once, not at each landing)
    const free = (x, y) => x >= 1 && x < W - 1 && y < H - 1 && OPEN[mat[y * W + x] & ID_MASK] && !shut(y * W + x);
    function deposit(x, y, byte, fl, paint = 0, heat = AMBIENT) {
      let cx = Math.max(1, Math.min(W - 2, Math.floor(x))), cy = Math.min(H - 1, Math.floor(y));
      for (let k = 0; k < DEPOSIT_CLIMB && cy >= 0; k += 1, cy -= 1) {
        const id = mat[cy * W + cx] & ID_MASK;
        const sinks = (fl & F.WATER) === 0 && phase[id] === PW.PHASE.LIQUID && weight[id] < BYTE_WEIGHT[byte];
        if ((OPEN[id] && !shut(cy * W + cx)) || (sinks && displace(cx, cy))) {
          // Rubble and earth landing on a heap roll off it, down its slope, so falling debris builds
          // a heap spreading out wide rather than a column - to the slope a heap of it stands at
          // (its angle of repose: see PW.mat): rolling on off a step of two beside it, or a slope
          // falling away more than `rise` within `run` cells out.
          if (!(fl & F.WATER) && OPEN[id] && phase[byte & ID_MASK] !== PW.PHASE.GAS) {
            const first = (cx + cy) & 1 ? 1 : -1, rise = REPOSE_RISE[byte & ID_MASK], run = REPOSE_RUN[byte & ID_MASK];
            const far = (d) => {
              if (run < 2) return false;
              for (let s = 1; s <= run; s += 1) if (!free(cx + s * d, cy)) return false;
              for (let s = 1; s <= rise; s += 1) if (!free(cx + run * d, cy + s)) return false;
              return true;
            };
            for (let roll = 0; roll < ROLL_MAX; roll += 1) {
              if (free(cx, cy + 1)) { cy += 1; continue; }
              let moved = false;
              // (its first way, then the other - not a fresh pair of them made at every roll)
              for (let t = 0, d = first; t < 2; t += 1, d = -first) {
                if (free(cx + d, cy) && free(cx + d, cy + 1)) { cx += d; cy += 1; moved = true; break; }
                if (far(d)) { cx += d; moved = true; break; }
              }
              if (!moved) break;
            }
          }
          // (smoke, dust or steam lying there is pushed out of its way, not lost)
          clearGas(cx, cy);
          PW.set(world, cx, cy, byte);
          keepHeat(cx, cy, heat);
          // (landing, it stirs the heap it lands on: the heap settles to its slope)
          if (!(fl & F.WATER)) PW.stir(world, cx, cy, cx, cy);
          // (a piece of a building keeps its colours as rubble, a little dulled with dust)
          if (paint && (byte & ID_MASK) === M.DEBRIS) {
            const c = PW.unpack(paint), k = 0.78 + (PW.hash2(cx, cy) & 15) / 100;
            PW.setLayer(world, 'paint', cx, cy, PW.abgr(c[0] * k + 18, c[1] * k + 16, c[2] * k + 14));
          }
          stats.landed += 1;
          return true;
        }
      }
      return false;
    }
    const OPEN = PW.mat.open;
    // (a supply line's bore - PW.boreAt, N17 - is shut to every pixel but smoke and flame, as solid
    // ground is: a drop, a grain or a lump flying at it strikes it, and nothing comes to rest in
    // it; one already inside - set there - may move on out of it)
    // THREE LAYERS (the user's, 12-11; PS's half): a system made for a BACK grid (PW.layers' - the world's
    // shape by delegation) carries the buildings' debris that falls behind the street: it rests on what
    // is solid in the MIDDLE as well as on its own grid's - the ground, a road - falling through the
    // middle's water to the bed (the plan's cross-grid settle). Shut, for it, are those cells too.
    const under = world.isBackGrid ? Object.getPrototypeOf(world) : null;
    const underSolid = (j) => under !== null && OPEN[under.mat[j] & ID_MASK] !== 1 && (under.mat[j] & ID_MASK) !== M.WATER;
    const shut = (j) => { const b = world.boreBits; return (b !== undefined && b !== null && (b[j >> 3] >> (j & 7) & 1) === 1) || underSolid(j); };
    // (the deco layer at a cell inside the map, from its chunks - `deco`: world.deco - as PW.getLayer reads it)
    const CS = PW.CHUNK_SHIFT, CM = PW.CHUNK_MASK, CX = world.chunksX;
    const decoAt = (deco, x, y) => { const c = deco[(y >> CS) * CX + (x >> CS)]; return c ? c[(y & CM) << CS | x & CM] : 0; };
    // (and a drop of water falls through a grate - stairs, the opening over a flight: M.PLATFORM -
    // as water in the grid runs through it: see pw-sim's underGrate)
    const open = (id, fl) => OPEN[id] === 1 || (id === M.WATER && (fl & F.WATER) === 0) || (id === M.PLATFORM && (fl & F.WATER) !== 0);
    // A pixel of smoke or flame moves as the air takes it (see F): towards the air's own motion and
    // its rise, losing the speed it was thrown with, a little restless; cell by cell, sliding along
    // anything not open to it (water too), never into it.
    const NO_WIND = [0, 0];
    // (a roof's drain hatch over its stairwell: concrete flagged FLAG.HATCH, a grate to water while
    // it stands - see the step, and pw-sim's grate)
    const HATCH = PW.FLAG.HATCH || 0;
    // (a supply pipe's bore is open air inside its casing: smoke and flame go in at a break and
    // along it among the cargo, up its wells, as anywhere open - see pw-pipes)
    const gasOpen = (x, y) => {
      if (x < 1 || x >= W - 1 || y >= H - 1) return false;
      if (y < 0) return true;
      const id = mat[(y | 0) * W + (x | 0)] & ID_MASK;
      return OPEN[id] === 1 && id !== M.WATER;
    };
    // (what is left of its own speed after a tick: thrown, at first, and then - the same for every
    // one, worked out once a step)
    let brakeThrown = 1, brakeAfter = 1, brakeDt = 0;
    // (the air's wind, looked up once a step: see step)
    let airWind = null;
    // (THREE LAYERS: the buildings' lift shafts - their air columns, PW.ducts - asked once a step:
    // null with none; in one, a light pixel is carried up, DUCT_GRIP of the way to the column's speed
    // a second, a flame or a wisp of smoke goes up with it)
    let ducts = null;
    const DUCT_GRIP = 6;
    function stepGas(i, fl, dt) {
      const fire = (fl & F.FIRE) !== 0;
      const x = px[i], y = py[i];
      const wind = airWind !== null ? airWind(x | 0, y | 0) : NO_WIND;
      if (dt !== brakeDt) { brakeDt = dt; brakeThrown = Math.exp(-GAS_BRAKE * dt); brakeAfter = Math.exp(-GAS_LOSS * dt); }
      const brake = age[i] < 0.4 ? brakeThrown : brakeAfter;
      // (a flame bursting out spreads first and rises as it slows: the heat lifts it once it has
      // stopped being thrown)
      const rise = fire ? FIRE_RISE * Math.min(1, age[i] * 2.5) * (0.4 + life[i] / (age[i] + life[i])) : SMOKE_RISE;
      const h = PW.hash3(i, (age[i] * 20) | 0, 77), jitter = fire ? FIRE_JITTER : SMOKE_JITTER;
      const tx = wind[0], ty = wind[1] - rise - (ducts !== null ? PW.ducts.liftIn(ducts, x, y) : 0);
      vx[i] = tx + (vx[i] - tx) * brake + ((h & 255) / 255 - 0.5) * jitter * dt;
      vy[i] = ty + (vy[i] - ty) * brake + ((h >>> 8 & 255) / 255 - 0.5) * jitter * dt;
      const dx = vx[i] * dt, dy = vy[i] * dt;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
      let cx = x, cy = y, sx = dx / steps, sy = dy / steps;
      // (a step that stays in the cell it is in needs no looking at; one that moves to another asks
      // gasOpen, written out here - a storm's ten thousand pixels of smoke each a tick)
      for (let s = 0; s < steps; s += 1) {
        if (sx) {
          const nx = cx + sx;
          if ((nx | 0) === (cx | 0) || (!(nx < 1 || nx >= W - 1 || cy >= H - 1) && (cy < 0 || (OPEN[mat[(cy | 0) * W + (nx | 0)] & ID_MASK] === 1 && (mat[(cy | 0) * W + (nx | 0)] & ID_MASK) !== M.WATER)))) cx = nx;
          else { vx[i] *= -0.15; sx = 0; }
        }
        if (sy) {
          const ny = cy + sy;
          if ((ny | 0) === (cy | 0) || (!(cx < 1 || cx >= W - 1 || ny >= H - 1) && (ny < 0 || (OPEN[mat[(ny | 0) * W + (cx | 0)] & ID_MASK] === 1 && (mat[(ny | 0) * W + (cx | 0)] & ID_MASK) !== M.WATER)))) cy = ny;
          else { vy[i] *= -0.15; sy = 0; }
        }
      }
      px[i] = cx; py[i] = cy;
      if (cy < -H * 0.3) life[i] = 0;
    }

    // A leaf on the water (FLOAT) keeps to the top of it: it rides the surface, drifting with the
    // wind over the water and turned this way and that by the ripples, and stops at the shore. Its
    // time up, it is waterlogged (SOAKED): heavier than the water now, it sinks, swaying. (The
    // water gone from under it, it falls on as any leaf does.)
    const isWet = (x, y) => x > 0 && x < W - 1 && y >= 0 && y < H && phase[mat[y * W + x] & ID_MASK] === PW.PHASE.LIQUID;
    // (the top water cell of the column at x by row y - at it, or just under it through the open:
    // -1 if there is none, or the leaf is deep under it)
    function surfaceNear(x, y) {
      if (isWet(x, y)) {
        let s = y;
        while (s > 0 && y - s < SURFACE_DEEP && isWet(x, s - 1)) s -= 1;
        return isWet(x, s - 1) ? -1 : s;
      }
      for (let d = 1; d <= SURFACE_OVER && y + d < H; d += 1) {
        if (isWet(x, y + d)) return y + d;
        if (!OPEN[mat[(y + d) * W + x] & ID_MASK]) break;
      }
      return -1;
    }
    function floatAt(i, x, y) {
      const s = surfaceNear(x, y);
      if (s < 0) return false;
      flags[i] = (flags[i] | F.FLOAT) & ~F.SOAKED;
      py[i] = s + 0.2; vy[i] = 0; vx[i] *= 0.3;
      life[i] = FLOAT_LIFE[0] + (PW.hash2(i, count) & 255) / 255 * (FLOAT_LIFE[1] - FLOAT_LIFE[0]);
      return true;
    }
    function floatLeaf(i, dt) {
      const x = px[i] | 0, s = surfaceNear(x, py[i] | 0);
      if (s < 0) { flags[i] &= ~F.FLOAT; vx[i] = 0; vy[i] = FLOAT_DROP; return; }
      if (life[i] <= 0) {
        flags[i] = (flags[i] & ~F.FLOAT) | F.SOAKED;
        life[i] = SOAKED_LIFE * (0.6 + (i & 3) * 0.13); py[i] = s + 0.6; vy[i] = SOAKED_SINK;
        return;
      }
      const target = (world.wind || 0) * FLOAT_DRIFT + Math.sin(age[i] * 1.3 + i * 2.1) * FLOAT_SWAY;
      vx[i] += (target - vx[i]) * Math.min(1, 2 * dt);
      const nx = px[i] + vx[i] * dt, ns = surfaceNear(nx | 0, s);
      if (ns >= 0 && Math.abs(ns - s) <= 1) { px[i] = nx; py[i] = ns + 0.2; }
      else { vx[i] = 0; py[i] = s + 0.2; }
    }
    // (live play, a heavy battle: once the particles' step has run past HALF_ON ms a tick, the
    // effects - smoke, flame, sparks, leaves, bubbles: the particles carrying no cell - go at half
    // rate, half of them each tick with twice the time, till it is back under HALF_OFF. They keep
    // moving; debris, water and every particle carrying a cell step every tick, so nothing the world
    // does waits: the user's, 2026-12-02 - a heavy battle holds the game's clock. Never in a
    // deterministic run)
    const HALF_ON = 1.5, HALF_OFF = 0.7;
    let effectsHalf = false, parity = 0;
    function step(dtStep) {
      const t0 = performance.now();
      flushDebris();
      const keepSpark = Math.exp(-dtStep / COOL_SPARK), keepDebris = Math.exp(-dtStep / COOL_DEBRIS);
      const half = effectsHalf && !PW.DETERMINISTIC;
      parity ^= 1;
      // (looked up once a tick for the cell-by-cell walk below, where a blast's fast debris crosses
      // tens of thousands of cells a tick: the bores' bits - laid by the pipes, never in this step -
      // and the deco layer's chunks, read as PW.getLayer reads them)
      const bores = world.boreBits || null, deco = world.deco;
      // (and the air: whether a blast has stirred it, and its wind - the same all the step long: it
      // moves in its own step, not in this one - asked once, not of every particle)
      const air = world.air || null, airBusy = air !== null && air.busy();
      // (the columns over the tanks' hulls - a grain falling into one is caught on its deck: PW.tanks' THE HULL'S LOAD)
      const hullCols = PW.tanks && PW.tanks.hullCatch && world.hullCols && ((world.tanks && world.tanks.length) || (world.mechs && world.mechs.length) || (world.helis && world.helis.length)) ? world.hullCols : null;   // (D2: the mechs' and helicopters' decks too)
      airWind = air !== null && air.wind ? air.wind : null;
      { const f = PW.ducts ? PW.ducts.of(world) : null; ducts = f !== null && f.list.length ? f : null; }
      // (one particle's tick - matter's, then the effects', each pool from its last down, as one pool
      // was: a death takes the last's place, already stepped)
      const one = (i) => {
        const fl = flags[i];
        // (at half rate, an effect steps every other tick, with the two ticks' time - see HALF_ON)
        const slow = half && i >= E0;
        if (slow && ((i + parity) & 1) === 1) return;
        const dt = slow ? dtStep * 2 : dtStep;
        age[i] += dt;
        life[i] -= dt;
        // Its heat: a flame's falls as its life burns; anything else hot cools - smoke at once to
        // its own colour, a spark or a lump over a second or two.
        if (fl & F.FIRE) temp[i] = FIRE_HOT - (FIRE_HOT - FIRE_END) * Math.min(1, age[i] / (age[i] + Math.max(0, life[i])));
        else if (temp[i] > AMBIENT + 0.5) temp[i] = fl & F.SMOKE ? Math.max(AMBIENT, temp[i] - SMOKE_COOL * dt) : AMBIENT + (temp[i] - AMBIENT) * (slow ? (fl & F.GLOW ? keepSpark * keepSpark : keepDebris * keepDebris) : (fl & F.GLOW ? keepSpark : keepDebris));
        // (a drop of water as hot as boiling flashes to steam)
        if ((fl & F.WATER) && temp[i] >= 100) {
          const cx = px[i] | 0, cy = py[i] | 0;
          // (no room for its steam where it is: it flies on, at the boil, and tries again)
          if (cx > 0 && cy > 0 && cx < W - 1 && cy < H - 1 && (mat[cy * W + cx] & ID_MASK) === M.AIR) {
            PW.set(world, cx, cy, M.STEAM | 3 << 6); PW.setHeat(world, cx, cy, temp[i]);
            kill(i);
            return;
          }
        }
        if (fl & (F.SMOKE | F.FIRE)) {
          if (life[i] <= 0) {
            // (a flame dies as a pixel of smoke, if it carries one - still red-hot, cooling)
            if ((fl & F.FIRE) && (color[i] >>> 24)) {
              flags[i] = F.SMOKE; age[i] = 0; temp[i] = FIRE_END;
              life[i] = SMOKE_LIFE[0] + (PW.hash2(i, count) & 255) / 255 * (SMOKE_LIFE[1] - SMOKE_LIFE[0]);
              vx[i] *= 0.5; vy[i] *= 0.5;
            } else kill(i);
            return;
          }
          stepGas(i, fl, dt);
          return;
        }
        if (fl & F.BUBBLE) {
          // Rise towards terminal speed, wobbling; water currents are not modelled per cell.
          vy[i] += (-BUBBLE_RISE - vy[i]) * Math.min(1, 4 * dt);
          vx[i] += (Math.sin(age[i] * 6 + i * 1.7) * BUBBLE_WOBBLE - vx[i]) * Math.min(1, 3 * dt);
          const ox = px[i], oy = py[i];
          let nx = ox + vx[i] * dt, ny = oy + vy[i] * dt;
          const at = (x, y) => (y < 0 || y >= H || x < 0 || x >= W) ? M.BEDROCK : mat[(y | 0) * W + (x | 0)] & ID_MASK;
          let here = at(nx, ny);
          if (here !== M.WATER && here !== M.AIR) {
            // Blocked above: slip sideways along the ceiling towards a way up.
            ny = oy;
            const side = Math.sin(i * 12.9898) > 0 ? 1 : -1;
            nx = ox + side * BUBBLE_RISE * dt;
            here = at(nx, ny);
            if (here !== M.WATER) { nx = ox; here = at(nx, ny); }
          }
          px[i] = nx; py[i] = ny;
          if (here !== M.WATER || life[i] <= 0) kill(i);   // reached air: pop
          return;
        }
        // (a leaf on the water rides it: see floatLeaf)
        if (fl & F.FLOAT) { floatLeaf(i, dt); return; }
        // (a leaf lying on something - stopped dead there - stays till its time is up, unless what
        // it lies on is gone)
        if ((fl & F.LEAF) && vx[i] === 0 && vy[i] === 0) {
          const cx = px[i] | 0, cy = (py[i] | 0) + 1;
          if (cy >= H || cx < 1 || cx >= W - 1 || !open(mat[cy * W + cx] & ID_MASK, fl)) {
            if (life[i] <= 0) kill(i);
            return;
          }
        }
        // What it is, and what it is flying through. In a liquid the weight of what it pushes
        // aside holds it up: a stone sinks slower, ash and wood float up, a leaf too until it is
        // waterlogged (the element table's weights, by the whole byte: see PW.mat.byteWeight).
        const own = cell[i] & ID_MASK;
        const ownWeight = fl & F.LEAF ? (fl & F.SOAKED ? SOAKED_WEIGHT : LEAF_WEIGHT) : own ? BYTE_WEIGHT[cell[i]] : 0;
        const ax = px[i] | 0, ay = py[i] | 0;
        const around = ay >= 0 && ay < H && ax >= 0 && ax < W ? mat[ay * W + ax] & ID_MASK : M.AIR;
        const inLiquid = phase[around] === PW.PHASE.LIQUID;
        // (a hot lump in water is quenched: its heat goes into the water about it, which boils - a
        // spark, an effect, is only put out: it writes nothing to the world, see SIZE)
        if (inLiquid && temp[i] > 100) { if (i < E0) PW.addHeat(world, px[i] | 0, py[i] | 0, (temp[i] - 100) * 0.5); temp[i] = 100 + (temp[i] - 100) * 0.5; }
        let g = GRAVITY * (fl & F.LEAF ? 0.25 : 1);
        if (inLiquid && ownWeight && !(fl & F.WATER)) g *= 1 - weight[around] / ownWeight;
        const buoyant = g < 0;
        vy[i] += g * dt;
        // Drag: what the air takes hold of most (the table's `wind`) is slowed most - ash and
        // grit drift down, a stone flies on.
        const drag = inLiquid ? 3.5 : fl & F.LEAF ? 1.6 : own ? 0.12 + 2.5 * advection[own] : 0.12;
        vx[i] *= Math.max(0, 1 - drag * dt); vy[i] *= Math.max(0, 1 - drag * dt);
        // A falling leaf sways as it sinks - with the leaves about it, in the same eddy - so a mass
        // of them comes down together like a heavy gas, swirling and spreading a little as it
        // settles; each flutters a little on its own as well.
        if (fl & F.LEAF) {
          const eddy = age[i] * 2.2 + px[i] * EDDY_X + py[i] * EDDY_Y;
          vx[i] += (Math.sin(eddy) * LEAF_SWAY + Math.sin(age[i] * 6 + i * 1.7) * LEAF_FLUTTER) * dt;
          vy[i] += Math.cos(eddy * 1.3) * LEAF_BOB * dt;
        }
        // (sinking or floating through water, each grain is turned this way and that by the
        // eddies it makes, so a mass of them spreads out)
        else if (inLiquid && own) { vx[i] += Math.sin(age[i] * 4 + i * 1.7) * WET_SWAY_X * dt; vy[i] += Math.cos(age[i] * 3 + i * 2.3) * WET_SWAY_Y * dt; }
        // Light things ride the wind above ground.
        const ride = fl & F.LEAF ? 1.5 : own && !inLiquid ? 3 * advection[own] : 0;
        if (ride) {
          const gx = Math.max(0, Math.min(W - 1, px[i] | 0));
          if (py[i] < world.groundTop[gx]) vx[i] += ((world.wind || 0) * 1.5 - vx[i]) * Math.min(1, ride * dt);
        }
        // A blast wave's wind pushes what flies through it: leaves are carried off, splinters and
        // grit pushed along, heavy rubble barely (as the element table's `wind` says).
        if (airBusy) {
          const a = air.at(px[i], py[i]);
          if (a[0] || a[1]) {
            const k = (fl & F.LEAF ? 0.7 : Math.max(0.03, advection[cell[i] & ID_MASK])) * Math.min(1, 6 * dt);
            vx[i] += (a[0] - vx[i]) * k; vy[i] += (a[1] - vy[i]) * k;
          }
        }
        // (in a lift shaft: a light pixel - a grain of debris or lighter, never a lump of a chunk - rides
        // the air column up)
        if (ducts !== null && chunkOf[i] < 0 && (fl & F.LEAF || (own && BYTE_WEIGHT[cell[i]] <= PW.ducts.LIGHT))) {
          const up = PW.ducts.liftIn(ducts, px[i], py[i]);
          if (up) vy[i] += (-up - vy[i]) * Math.min(1, DUCT_GRIP * dt);
        }
        // (nothing flies faster than MAX_SPEED: a bad push can never stall the step)
        if (!(Math.abs(vx[i]) <= MAX_SPEED)) vx[i] = Math.sign(vx[i]) * MAX_SPEED || 0;
        if (!(Math.abs(vy[i]) <= MAX_SPEED)) vy[i] = Math.sign(vy[i]) * MAX_SPEED || 0;
        let x = px[i], y = py[i];
        const nx = x + vx[i] * dt, ny = y + vy[i] * dt;
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(nx - x), Math.abs(ny - y))));
        const sx = (nx - x) / steps, sy = (ny - y) / steps;
        let removed = false, floated = false;
        const leafy = (fl & (F.LEAF | F.SOAKED)) === F.LEAF;
        // (a move well inside the map - all of it two cells or more in from its sides and a row in
        // from its top and bottom - never reaches its edges: they are not looked at cell by cell,
        // and a cell's column and row are its coordinates' whole parts)
        const inside = x >= 2 && nx >= 2 && x < W - 3 && nx < W - 3 && y >= 1 && ny >= 1 && y < H - 2 && ny < H - 2;
        for (let s = 0; s < steps; s += 1) {
          const tx = x + sx, ty = y + sy;
          const cx = inside ? tx | 0 : Math.floor(tx), cy = inside ? ty | 0 : Math.floor(ty);
          if (!inside) {
            if (cx < 1 || cx >= W - 1) {
              if (fl & (F.LAND | F.WATER)) { vx[i] = -vx[i] * 0.3; break; }
              kill(i); removed = true; break;
            }
            if (cy < 0) { x = tx; y = ty; continue; }          // above the grid: open sky
            if (cy >= H) { kill(i); removed = true; break; }
          }
          const j = cy * W + cx, id = mat[j] & ID_MASK;
          // (a supply line's bore: shut to it from outside - see shut)
          const intoBore = bores !== null && (bores[j >> 3] >> (j & 7) & 1) === 1 && !shut(Math.floor(y) * W + Math.floor(x));
          // (a leaf coming down onto water lies on it; one come up through it rides it: FLOAT)
          if (leafy && !intoBore && ((phase[id] === PW.PHASE.LIQUID && !inLiquid) || (buoyant && OPEN[id]))) {
            px[i] = tx;
            if (floatAt(i, cx, buoyant ? Math.floor(y) : cy)) { floated = true; break; }
          }
          // (floating up, it stops at the surface and rests there)
          if (buoyant && OPEN[id] && !intoBore) {
            if (land(i, x, y)) { kill(i); removed = true; break; }
          }
          if (hullCols !== null && vy[i] > 0 && (fl & (F.LAND | F.WATER)) === F.LAND && i < E0 && chunkOf[i] < 0 && hullCols[cx] && PW.tanks.hullCatch(world, tx, ty, cell[i], painted[i] ? color[i] : 0)) { kill(i); removed = true; break; }
          const hatch = (fl & F.WATER) !== 0 && HATCH !== 0 && structural[id] === 1 && (PW.getFlags(world, cx, cy) & HATCH) !== 0;
          if ((open(id, fl) || hatch) && !intoBore && !underSolid(j)) {
            // (a drop going through a grate - stairs, the opening over a flight, a roof's drain
            // hatch - drips straight down out of it: the grating breaks its run - see pw-sim's grate)
            if (id === M.PLATFORM || hatch) vx[i] = 0;
            // Fast heavy debris knocks down plants and smashes lamps and fittings it flies through.
            if ((fl & F.DAMAGE) && i < E0 && (Math.abs(vx[i]) + Math.abs(vy[i])) > SMASH && decoAt(deco, cx, cy)) {
              // (the blow: its speed and weight - a fast lump of rubble about 1.5)
              const blow = Math.hypot(vx[i], vy[i]) / BLOW_UNIT * Math.max(0.2, weight[cell[i] & ID_MASK] / 80);
              if (!(PW.flora && PW.flora.strike(world, api, cx, cy, blow, vx[i], vy[i]))) {
                PW.setLayer(world, 'deco', cx, cy, 0);
                if (PW.streetProps) PW.streetProps.struck(world, cx, cy);
                const owner = PW.getOwner(world, cx, cy);
                if (owner > 0 && owner < 50000 && world.onDamage) world.onDamage(owner, 0, cx, cy);
              }
              vx[i] *= 0.8; vy[i] *= 0.8;
            }
            x = tx; y = ty; continue;
          }
          // Collision with cell (cx, cy). The shock of the strike adds to the vibration where it
          // lands (its kinetic energy: the weight of what struck, times its speed squared).
          const speed = Math.hypot(vx[i], vy[i]);
          // (a chunk's shock is its grains', struck as it shatters: it is not counted twice)
          if (fl & (F.LAND | F.DAMAGE) && i < E0 && speed > SHOCK_FROM && chunkOf[i] < 0) {
            const key = impactKey(cx, cy);
            impacts.set(key, (impacts.get(key) || 0) + speed * speed * (PW.mat.weight[cell[i] & ID_MASK] / 80) / 40);
          }
          if ((fl & F.DAMAGE) && i < E0 && speed > CHIP_FROM && structural[id] && id !== M.CORE) chip(cx, cy, id, speed, i);   // (cores break only to blasts)
          const blockedX = Math.floor(x + sx) !== Math.floor(x) && !(open(mat[Math.floor(y) * W + cx] & ID_MASK, fl) && !shut(Math.floor(y) * W + cx));
          // A chunk striking something gently enough for its stuff comes to rest whole, a lump;
          // harder, it cracks into smaller chunks that bounce on; a small one shatters, its grains
          // going on from where they were, tumbling on along what it struck (and running and
          // settling as loose stuff does). (Whole or cracked, its shock is all its cells'.)
          if (chunkOf[i] >= 0) {
            const c = chunkOf[i], rule = BREAK[kindOf(chunkByte[c * CHUNK_CELLS])];
            const shock = () => {
              const key = impactKey(cx, cy);
              impacts.set(key, (impacts.get(key) || 0) + speed * speed * (PW.mat.weight[chunkByte[c * CHUNK_CELLS] & ID_MASK] / 80) / 40 * chunkN[c]);
            };
            if (speed < rule.lands) { if (speed > SHOCK_FROM) shock(); if (land(i, x, y)) { kill(i); removed = true; break; } }
            if (chunkN[c] >= CRACK_MIN) { shock(); if (crack(i, x, y, speed, blockedX)) { kill(i); removed = true; break; } }
            shatter(i, x, y, speed); kill(i); removed = true; break;
          }
          if ((fl & F.WATER) || ((fl & F.LAND) && speed < SETTLE)) {
            if (land(i, x, y)) { kill(i); removed = true; break; }
          }
          // Bounce: reflect the blocked component, keep some of the other.
          // Rubble and earth striking a slope do not bounce: they run on down it, a stream of
          // rock and earth that keeps its speed on a steep slope, loses it on a gentle one and
          // spreads to a stop at the foot, throwing up dust as it goes.
          let downhill = 0, braking = false;
          if (!blockedX && (fl & F.LAND) && vy[i] > 0) {
            const row = cy * W, l = open(mat[row + cx - 1] & ID_MASK, fl) && !shut(row + cx - 1), r = open(mat[row + cx + 1] & ID_MASK, fl) && !shut(row + cx + 1);
            downhill = l && r ? (Math.sign(vx[i]) || (i & 1 ? 1 : -1)) : l ? -1 : r ? 1 : 0;
            // (on a slope no steeper than the heap of its stuff stands at - see steeper - it brakes
            // as it would hopping along the flat, and stops where it strikes once it is slow)
            if (downhill && !steeper(Math.floor(x), Math.floor(y), downhill, cell[i] & ID_MASK, fl)) {
              if (Math.abs(vx[i]) * FLAT_KEEP >= RUN_FROM) braking = true;
              else {
                if (land(i, x, y)) { kill(i); removed = true; break; }
                downhill = 0;
              }
            }
          }
          if (downhill) {
            // (what it carried along the slope it keeps; the speed it fell at is spent in the heap
            // it strikes - a grain dropped from high up starts down the slope no faster than one
            // set going there: the heap's own run, a little more for a hard knock)
            const run = braking ? Math.abs(vx[i]) * FLAT_KEEP : Math.max(Math.abs(vx[i]) * SLIDE_KEEP, RUN_FROM + Math.min(RUN_FROM, Math.abs(vy[i]) * 0.1));
            vx[i] = downhill * run; vy[i] = RUN_DROP;
            x = cx + 0.5 + downhill; y = cy - 0.5;
            if (run > DUST_RUN && i < E0 && (PW.hash3(cx, cy, age[i] * 60 | 0) & 7) === 0 && open(mat[(cy - DUST_UP) * W + cx] & ID_MASK, fl) && (mat[(cy - DUST_UP) * W + cx] & ID_MASK) === M.AIR && !shut((cy - DUST_UP) * W + cx)) {
              PW.set(world, cx, cy - DUST_UP, M.DUST | 2 << 6, { quiet: true });
            }
            break;
          }
          if (blockedX) { vx[i] = -vx[i] * 0.25; vy[i] *= 0.75; } else { vy[i] = -vy[i] * 0.25; vx[i] *= FLAT_KEEP; }
          // (a leaf come down onto something lies on it a while - the rest of its life - before
          // it is gone)
          if ((fl & F.LEAF) && !blockedX && speed < LEAF_REST) { vx[i] = 0; vy[i] = 0; life[i] = Math.max(life[i], 2 + (i & 3) * 0.5); break; }
          if (!(fl & (F.LAND | F.WATER)) && speed < FIZZLE) { kill(i); removed = true; }
          break;
        }
        if (removed || floated) return;
        px[i] = x; py[i] = y;
        if (life[i] <= 0) {
          // (a leaf still in the air drifts on down until it comes to the ground: nothing hangs in
          // the air, nor goes before it lands)
          if ((fl & F.LEAF) && age[i] < 30) {
            const cx = Math.floor(x), cy = Math.floor(y) + 1;
            if (cy < H && cx > 0 && cx < W - 1 && OPEN[mat[cy * W + cx] & ID_MASK] && !shut(cy * W + cx)) { life[i] = 0.5; return; }
          }
          // (a drop of water shut in where it ends - buried by a heap, closed in by what was built
          // over it - comes out into the nearest open cell round it; with none, it waits and
          // tries again: the water is never lost)
          if ((fl & F.WATER) && !land(i, x, y) && !landNear(i, x, y)) { life[i] = 1; return; }
          if ((fl & F.LAND) && !(fl & F.WATER)) land(i, x, y);
          kill(i);
        }
      };
      for (let i = count - 1; i >= 0; i -= 1) one(i);
      for (let i = E0 + ecount - 1; i >= E0; i -= 1) one(i);
      // (matter falling - a grain, a lump, a chunk of debris that lands; not a drop of water, not a
      // crew's work fleck or a vent's dust, which land nothing - a city building at speed stamped its own
      // works every few seconds, WGM's find - and never an effect: the work gate's, see PW.debris)
      if (PW.debris) for (let i = 0; i < count; i += 1) if ((flags[i] & (F.LAND | F.WATER)) === F.LAND) PW.debris.stamp(world, px[i] | 0, py[i] | 0);
      stats.count = count; stats.effects = ecount;
      // (whether the next step takes the effects at half rate: see HALF_ON)
      if (!PW.DETERMINISTIC) { const ms = performance.now() - t0; effectsHalf = effectsHalf ? ms > HALF_OFF : ms > HALF_ON; stats.effectsHalf = effectsHalf; }
    }
    // A fast heavy fragment breaks the structure cell it hits (harder cells resist).
    function chip(cx, cy, id, speed, i) {
      const energy = speed / CHIP_UNIT;
      if (energy < hardness[id] * (0.6 + (PW.hash2(cx, cy) & 255) / 640)) return;
      // (a building going up shrugs off flying rubble: only a heavy blow breaks into it)
      if (PW.growing(world, cx, cy)) return;
      const ownerId = PW.getOwner(world, cx, cy);
      PW.set(world, cx, cy, M.AIR);
      PW.clearPaintAt(world, cx, cy);
      const jitter = ((PW.hash3(cx, cy, world.tick) & 255) / 255 - 0.5) * CHIP_JITTER;
      spawn(cx + 0.5, cy + 0.5, vx[i] * 0.4 + jitter, vy[i] * 0.3 - CHIP_UP, breaksTo[id] || M.DEBRIS, 0, F.LAND, 5, ownerId);
      stats.chipped += 1;
      if (listeners.chip) listeners.chip(ownerId, cx, cy);
      if (PW.debugHitboxes && PW.noteHit) PW.noteHit(ownerId, speed);   // (the hitbox debug view)
    }

    // Drawing. The particles are the pixels of one image laid over the world: a frame costs one
    // image however many fly. Close up (a cell a pixel or more on screen) it is a pixel to a cell,
    // scaled as the world's chunks are; far out (several cells to a pixel) a pixel of the screen,
    // each cell in the pixel it falls in, drawn as it is. One see-through over another of a
    // different colour in the same pixel is laid over it (the colour over the one under: src-over);
    // the same colour twice does not deepen. (Far out they were filled as rectangles batched by
    // colour - but a blast's flying pixels each carry a colour of their own, their heat's glow on
    // their stuff's: a fill for nearly every one, two to three times the image's cost.)
    let sheet = null, sheetCtx = null, sheetImage = null, sheetPx = null, sheetW = 0, sheetH = 0;
    let lastBox = null;
    function over(s, d) {
      const sa = (s >>> 24) / 255, da = (d >>> 24) / 255 * (1 - sa), a = sa + da, ks = sa / a, kd = da / a;
      const r = Math.round((s & 255) * ks + (d & 255) * kd), g = Math.round((s >>> 8 & 255) * ks + (d >>> 8 & 255) * kd), b = Math.round((s >>> 16 & 255) * ks + (d >>> 16 & 255) * kd);
      return (Math.round(a * 255) << 24 | b << 16 | g << 8 | r) >>> 0;
    }
    function draw(renderer) {
      const { ctx, camera, view } = renderer;
      const z = camera.zoom, far = z < 1, cx0 = camera.x, cy0 = camera.y;
      const ox = far ? 0 : Math.floor(cx0), oy = far ? 0 : Math.floor(cy0);
      const bw = far ? view.width + 1 : Math.ceil(view.width / z) + 2, bh = far ? view.height + 1 : Math.ceil(view.height / z) + 2;
      if (!sheet || sheetW < bw || sheetH < bh) {
        sheetW = Math.max(bw, sheetW); sheetH = Math.max(bh, sheetH);
        sheet = document.createElement('canvas');
        sheet.width = sheetW; sheet.height = sheetH;
        sheetCtx = sheet.getContext('2d');
        sheetImage = sheetCtx.createImageData(sheetW, sheetH);
        sheetPx = new Uint32Array(sheetImage.data.buffer);
        lastBox = null;
      }
      const P = sheetPx, SW = sheetW;
      // (last frame's pixels cleared)
      if (lastBox) for (let y = lastBox[1]; y <= lastBox[3]; y += 1) P.fill(0, y * SW + lastBox[0], y * SW + lastBox[2] + 1);
      let bx0 = SW, by0 = sheetH, bx1 = -1, by1 = -1;
      const put = (c, x, y) => {
        const a = c >>> 24;
        if (!a) return;
        const sx = far ? Math.round((x - cx0) * z) : x - ox, sy = far ? Math.round((y - cy0) * z) : y - oy;
        if (sx < 0 || sy < 0 || sx >= bw || sy >= bh) return;
        const k = sy * SW + sx, d = P[k];
        P[k] = a === 255 || !d ? c : d === c ? d : over(c, d);
        if (sx < bx0) bx0 = sx; if (sx > bx1) bx1 = sx; if (sy < by0) by0 = sy; if (sy > by1) by1 = sy;
      };
      plot(put, cx0, cy0, cx0 + view.width / z, cy0 + view.height / z);
      // (what changed - this frame's pixels and last frame's cleared - goes to the canvas)
      const box = bx1 >= 0 ? [bx0, by0, bx1, by1] : null;
      const up = lastBox && box ? [Math.min(lastBox[0], bx0), Math.min(lastBox[1], by0), Math.max(lastBox[2], bx1), Math.max(lastBox[3], by1)] : box || lastBox;
      if (up) sheetCtx.putImageData(sheetImage, 0, 0, up[0], up[1], up[2] - up[0] + 1, up[3] - up[1] + 1);
      lastBox = box;
      if (!box) return;
      const w = bx1 - bx0 + 1, h = by1 - by0 + 1;
      ctx.imageSmoothingEnabled = false;
      if (far) ctx.drawImage(sheet, bx0, by0, w, h, bx0, by0, w, h);
      else ctx.drawImage(sheet, bx0, by0, w, h, Math.round((ox + bx0 - cx0) * z), Math.round((oy + by0 - cy0) * z), Math.round(w * z), Math.round(h * z));
    }
    // (the detail ladder's knob - the user's order, 2026-12-01; the governor that turns it comes
    // after the game is done: the effects - smoke, flame, sparks, leaves, bubbles, the particles
    // carrying no cell - all drawn (1), every other one (0.5), none (0). Drawing only: they fly,
    // and do all they do, the same)
    const detail = { effects: 1 };
    // Every particle in view (x0, y0)-(x1, y1), as the cells it covers in its colour now: put(c, x, y).
    function plot(put, x0, y0, x1, y1) {
      const effects = detail.effects;
      // (matter's pool, then the effects': see SIZE)
      for (let n = 0, all = count + ecount; n < all; n += 1) {
        const i = n < count ? n : E0 + n - count;
        const x = px[i], y = py[i];
        if (x < x0 - 64 || x > x1 + 64 || y < y0 - 64 || y > y1 + 64) continue;
        if (effects < 1 && i >= E0 && (effects <= 0 || (i & 1) === 1)) continue;
        if (chunkOf[i] >= 0) {
          // (a chunk: each of its cells, on the grid)
          const c = chunkOf[i], base = c * CHUNK_CELLS, ax = Math.floor(x), ay = Math.floor(y);
          const t = temp[i], hot = t > GLOW_FROM;
          for (let q = 0; q < chunkN[c]; q += 1) put(hot ? PW.glowing(chunkColor[base + q], t) : chunkColor[base + q], ax + chunkDx[base + q], ay + chunkDy[base + q]);
          continue;
        }
        if (x < x0 || x > x1 || y < y0 || y > y1) continue;
        let c = color[i];
        const t = temp[i], fl = flags[i];
        if (fl & F.FIRE) {
          // (a flame, its own pixel: its colour by how much of its life is gone)
          c = FLAME[Math.min(FLAME.length - 1, (age[i] / (age[i] + life[i]) * FLAME.length) | 0)];
        } else if (fl & F.SMOKE) {
          // (its own shade, see-through as it was made, fading out over its last second and a half;
          // still red-hot from the flame it was, a moment, as it cools to that shade)
          const fade = Math.max(0, Math.min(1, life[i] / 1.5)) * (fl & F.THIN ? 1 - 0.75 * age[i] / (age[i] + Math.max(0, life[i])) : 1);
          const a = Math.round((c >>> 24) * fade / 32) * 32;
          if (a < 24) continue;
          c = (c & 0x00ffffff | Math.min(255, a) << 24) >>> 0;
          if (t > GLOW_FROM) c = mix(c, FLAME[FLAME.length - 1], Math.min(1, (t - GLOW_FROM) / (FIRE_END - GLOW_FROM)));
        } else if (fl & F.GLOW) {
          // (a spark is all light: its colour is its heat; spent, it is gone)
          if (t > GLOW_FROM) c = (PW.glowAt(t) | 0xff000000) >>> 0;
          else if (t > AMBIENT + 30) continue;
        } else if (t > GLOW_FROM) c = PW.glowing(c, t);
        put(c, Math.floor(x), Math.floor(y));
      }
    }
    // (the drops of water in the air: what the world's water is short of while they fly - they are
    // never gathered or held, so they are all among the live particles)
    // (or those in a box: x0, y0, x1, y1)
    const airWater = (x0 = -Infinity, y0 = -Infinity, x1 = Infinity, y1 = Infinity) => {
      let n = 0;
      for (let i = 0; i < count; i += 1) if ((flags[i] & F.WATER) && px[i] >= x0 && px[i] <= x1 + 1 && py[i] >= y0 && py[i] <= y1 + 1) n += 1;
      return n;
    };
    // (every particle in flight, matter's and the effects': fn(i) - for what looks at them all, the
    // tests; what the world does counts matter alone - count)
    const scan = (fn) => { for (let i = 0; i < count; i += 1) fn(i); for (let i = E0; i < E0 + ecount; i += 1) fn(i); };
    const api = { spawn, hold, step, draw, drainImpacts, flush: flushDebris, F, stats, listeners, get count() { return count + pend.n + held.n; }, get effects() { return ecount; }, scan, airWater, capacity, px, py, vx, vy, flags, detail };
    return api;
  }

  PW.createParticles = createParticles;
  PW.PARTICLE = F;
  PW.GRAVITY = GRAVITY;
})();
