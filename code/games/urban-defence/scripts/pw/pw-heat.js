'use strict';
// Heat and fire. Temperatures live in a sparse per-chunk layer (PW.heatAt / setHeat, moved with
// their material when cells swap). Every fourth simulation tick (15 Hz) the chunks holding heat
// exchange it between neighbouring cells by conductivity, lose it to the surroundings, and hot
// air carries it upward and downwind. Heat changes things: water boils into steam, very hot
// ground is scorched, and flammable materials and plants catch fire. Burning cells need air, are
// put out by water, stay hot (which is how fire spreads), give off smoke and burn down: grass to
// scorched soil, wood to ash, leaves away, trunks to charcoal. Flames are drawn as an overlay.
(function () {
  const PW = window.PW;
  const { M, FLAG, ID_MASK, CHUNK, CHUNK_SHIFT, CHUNK_MASK, AMBIENT } = PW;
  const { ignite, burnTime, burnsTo, open, terrain, palettes } = PW.mat;
  // (the game's scale - pw-core's PW.SCALE: every length and rate in cells is today's over k, sc a
  // float, sci whole cells never under 1; k = 1 as before. A fire goes as many metres a second: what
  // carries heat from cell to cell - conduction (PW.mat's conduct, as COND here), water's quench, hot
  // air rising, the wind's drift - and what lights the next cell - its catching, the creep along the
  // bark - go k times slower a cell, k times the stuff being in each. What a cell does by itself
  // stays: its losses to the air round it a second, and its fuel - a lit cell burns as one, so a tree
  // or a wall burns as long as it did, cell or cells; its smoke and ash go by its cells, k^2 fewer)
  const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
  const COND = PW.mat.conduct.map((c) => c / K);
  const PIPE_INSULATED = 0.03;   // a supply line's casing's conductivity under PW.PIPE_WAVE (item 15: see step)
  // (a share a tick, k times less: the same at k = 1, bit for bit)
  const lessOften = (share, bits) => K === 1 ? (h) => (h & bits) < share * (bits + 1) : (h) => (h & 1023) < 1024 * share / K;

  const EVERY = 4;                  // simulation ticks per heat tick
  const DT = EVERY / 60;            // seconds per heat tick
  const COLD = 1.5;                 // °C above ambient below which a cell counts as cold
  const BOIL = 100, LATENT = 250, SCORCH = 420, PLANT_IGNITE = 250;
  const FLAME = 820;                // flame temperature of a burning cell
  const LOSS_OPEN = 0.035, LOSS_OPEN_UNDER = 0.015, LOSS_WATER = 0.012, LOSS_SOLID = 0.004;
  // Water quenches: where water touches something solid (or a heap) the two trade heat far faster
  // than either conducts - the water boiling off it - so hot rock, metal or rubble that meets
  // water goes dark at once, in a hiss of steam. (QUENCH: the share of their difference traded
  // each heat tick.)
  const QUENCH = 0.4;
  // How much heat a cell holds for each degree, against rock's (its volumetric heat capacity -
  // the heat equation's, as the physics references have it): air and the gases little (kept a
  // little more than real, so a fire's heat still carries), water a great deal, metal more than
  // rock, wood and earth less.
  const CAP = new Float32Array(64).fill(1);
  for (const id of [M.AIR, M.SMOKE, M.STEAM, M.DUST]) CAP[id] = 0.1;
  CAP[M.WATER] = 2;
  for (const id of [M.STEEL, M.BRIDGE, M.PIPE, M.ROOT, M.COVER_METAL, M.CORE, M.LATTICE]) if (id !== undefined) CAP[id] = 1.5;
  for (const id of [M.WOOD, M.COVER_WOOD, M.LATTICE_WOOD, M.GRASS, M.TOPSOIL, M.SOIL, M.LOOSE_SOIL, M.ASH, M.SAND]) if (id !== undefined) CAP[id] = 0.7;
  // (SHARE[a * 64 + b]: what a cell of a gives up, in degrees, for each degree of a flux to a
  // cell of b - 2 cb / (ca + cb); b gains SHARE[b * 64 + a] of it. Together the two always close
  // their gap by twice the flux, as with equal capacities, so the exchange stays as stable.)
  const SHARE = new Float32Array(64 * 64);
  for (let a = 0; a < 64; a += 1) for (let b = 0; b < 64; b += 1) SHARE[a * 64 + b] = 2 * CAP[b] / (CAP[a] + CAP[b]);
  // (a cell counts as warm while it holds more than COLD degrees' worth of rock's heat - but never
  // longer than COLD degrees above the air: see heatTick)
  const HOLDS = CAP.map((c) => Math.min(1, c));
  // (the metals that melt, at MELT °C: steel beams and plate, bridge steel, metal cover, a pipe's
  // casing - mended like any break in it. Never a core: the god's metal does not melt)
  const MELT = 1350;
  const MELTS = new Uint8Array(64);
  for (const id of [M.STEEL, M.BRIDGE, M.COVER_METAL, M.PIPE]) if (id !== undefined) MELTS[id] = 1;
  const quench = (a, b) => (a === M.WATER) !== (b === M.WATER) && !open[a === M.WATER ? b : a];
  // (KK[a * 64 + b]: the share of their difference a cell of a and one of b trade each heat tick -
  // the lesser conductivity, or QUENCH)
  const KK = new Float32Array(64 * 64);
  for (let a = 0; a < 64; a += 1) for (let b = 0; b < 64; b += 1) KK[a * 64 + b] = quench(a, b) ? QUENCH / K : Math.min(COND[a], COND[b]);
  // (M.PIPE's conductivity as PW.PIPE_WAVE has it - insulating or steel's - and its row and column of
  // KK made again when that changes: see step)
  let pipeInsulated = false;
  function pipeConduct(on) {
    if (on === pipeInsulated) return;
    pipeInsulated = on;
    const p = M.PIPE;
    COND[p] = (on ? PIPE_INSULATED : PW.mat.conduct[p]) / K;
    for (let b = 0; b < 64; b += 1) {
      KK[p * 64 + b] = quench(p, b) ? QUENCH / K : Math.min(COND[p], COND[b]);
      KK[b * 64 + p] = quench(b, p) ? QUENCH / K : Math.min(COND[b], COND[p]);
    }
  }
  const RISE = 0.3 / K;             // share of hot air's excess carried up per heat tick
  const DRIFT_MAX = 0.25 / K;       // ...and downwind, at most (the wind's own speed in cells/s goes over k already)
  const SMOKE_CHANCE = 0.3;         // per burning cell per heat tick
  // (a burning bough lights the wood next to it a quarter of its burn ticks; a cell hot enough to
  // catch catches three heat ticks in eight - each k times less often at the scale: see lessOften)
  const creeps = lessOften(0.25, 7), catches = lessOften(0.375, 7);

  function createHeat(world) {
    const { mat, width: W, height: H, chunksX } = world;
    const burning = new Map();      // flat index -> { fuel (s), deco (bool), wood (bool), owner }
    const charredAt = new Map();    // flat index -> tick a plant's wood there was charred
    const CHAR_COOL = 60 * 60;      // ticks before charcoal can catch again (a later fire, not this one)
    const rects = new Map();        // chunk -> { warm, next: its warm tiles; box: [x0, y0, x1, y1] round them } (see heatTick)
    // (and those kept only once something happens, on it from the start - see pw-core's createWorld)
    const stats = { ms: 0, chunks: 0, burning: 0, ignited: 0, burnedOut: 0, boiled: 0, late: undefined, melted: undefined };
    let tick = 0;
    world.fireByOwner = new Map();  // building / infrastructure id -> burning cells (construction delays)
    const HEAT_POOL = 128;          // cold chunks' arrays kept for chunks warming, at most
    world.heatPool = world.heatPool || [];

    const decoAt = (x, y) => PW.getLayer(world, 'deco', x, y);
    const isOpenCell = (i) => open[mat[i] & ID_MASK] === 1;
    function hasAir(i, x, y) {
      return (x > 0 && isOpenCell(i - 1)) || (x < W - 1 && isOpenCell(i + 1)) || (y > 0 && isOpenCell(i - W)) || (y < H - 1 && isOpenCell(i + W));
    }
    function nearWater(i, x, y) {
      const w = (j) => (mat[j] & ID_MASK) === M.WATER;
      return (x > 0 && w(i - 1)) || (x < W - 1 && w(i + 1)) || (y > 0 && w(i - W)) || (y < H - 1 && w(i + W));
    }

    // ---- Ignition and burning -------------------------------------------------------------------
    const FOOT = sc(10), SMOULDER_UP = sc(2);
    function igniteCell(x, y) {
      const i = y * W + x;
      if (burning.has(i)) return false;
      const id = mat[i] & ID_MASK;
      if (ignite[id] && hasAir(i, x, y)) {
        burning.set(i, { fuel: burnTime[id] * (0.8 + (PW.hash2(x, y) & 7) / 20), deco: false, owner: PW.getOwner(world, x, y) });
        stats.ignited += 1;
        return true;
      }
      // A charred snag catches again in a later fire (it is charcoal: it burns a while, and the thin
      // of it goes).
      if (open[id] && decoAt(x, y) && (PW.getFlags(world, x, y) & (FLAG.FLORA | FLAG.CHARRED)) === (FLAG.FLORA | FLAG.CHARRED)) {
        // (not in the fire that charred it: only once it has gone cold)
        if (tick - (charredAt.get(i) ?? -Infinity) < CHAR_COOL) return false;
        burning.set(i, { fuel: 4 + (PW.hash2(x, y) & 7) * 0.4, deco: true, wood: true, charred: true, owner: 0 });
        stats.ignited += 1;
        return true;
      }
      if (open[id] && decoAt(x, y) && (PW.getFlags(world, x, y) & (FLAG.FLORA | FLAG.CHARRED)) === FLAG.FLORA) {
        const c = PW.unpack(decoAt(x, y));
        // green: leaves and grass; brown: bark and stems - a tree's trunk and boughs are wood that
        // burns long; grass, flowers and a bush's twigs flare and are gone
        const plant = PW.flora ? PW.flora.recordAt(world, x, y) : null;
        // (a boulder among the plants does not burn: the fire blackens it with soot)
        if (plant && plant.kind === 'boulder') {
          if (c[0] + c[1] + c[2] > 120) PW.setLayer(world, 'deco', x, y, scorched(decoAt(x, y), 0.5));
          return false;
        }
        const leaf = !(PW.getFlags(world, x, y) & FLAG.WOOD) || !plant;
        const timber = !leaf && plant.kind === 'tree';
        // Leaves flare up and are gone in a second or two; a tree's wood burns on for a long while
        // (a trunk smoulders on after its crown has burnt off) before it is left as charcoal.
        const h = PW.hash2(x, y);
        burning.set(i, { fuel: timber ? 9 + (h & 15) * 0.33 : leaf ? 1.2 + (h & 3) * 0.3 : 2.5 + (h & 7) * 0.2, deco: true, wood: !leaf, owner: 0 });
        // (bark blackens as it burns; where the fire reaches a tree's foot it may smoulder on there
        // for a minute or so after the fire has passed)
        if (!leaf) {
          // (the leaves in front of a branch go first, showing its bark)
          if (c[1] > c[0] + 8) { const k = 0.85 + (h & 3) * 0.06; PW.setLayer(world, 'deco', x, y, PW.abgr(70 * k, 53 * k, 38 * k)); }
          scorchBark(x, y, 0.4);
        }
        // (its foot: the lowest FOOT cells of it; the smoulder SMOULDER_UP over the bark, a few
        // cells wide - lengths, over k)
        if (timber && !plant.smouldered && y >= plant.row - FOOT && PW.addSmoulder) {
          plant.smouldered = true;
          if ((h >> 7 & 3) !== 0) PW.addSmoulder(world, x, y - SMOULDER_UP, 40 + (h >> 9 & 63), sc(3 + (h >> 4 & 3)));
        }
        stats.ignited += 1;
        return true;
      }
      // Splintered wood from trees and timber, loose or packed into rubble, burns too, to ash.
      if (woodRubble(i) && hasAir(i, x, y)) {
        burning.set(i, { fuel: 6 + (PW.hash2(x, y) & 15) * 0.27, deco: false, rubble: true, owner: 0 });
        stats.ignited += 1;
        return true;
      }
      return false;
    }
    const WOOD = PW.DEBRIS_KIND.WOOD;
    const woodRubble = (i) => { const m = mat[i], id = m & ID_MASK; return (id === M.DEBRIS || id === M.RUBBLE) && (m >> 6) === WOOD; };
    function extinguish(i, x, y) {
      burning.delete(i);
      PW.setHeat(world, x, y, Math.min(PW.heatAt(world, x, y), 90));
    }
    // (N128: burnt to the war photos' dark grey-brown - soot and ash over it - not to black)
    function scorched(color, k = 0.45) {
      const c = PW.unpack(color);
      return PW.abgr(c[0] * k + 22, c[1] * k + 20, c[2] * k + 18);
    }
    // How thick the wood is at (x, y): the narrower of its runs across and up (a trunk's width, a
    // bough's depth, a twig's one or two cells). Leaves do not count; charcoal does.
    const isWood = (x, y) => {
      if (!decoAt(x, y)) return false;
      const f = PW.getFlags(world, x, y);
      return (f & FLAG.FLORA) !== 0 && (f & (FLAG.WOOD | FLAG.CHARRED)) !== 0;
    };
    // (looked along WOOD_LOOK cells each way; it is thin under THIN_WOOD cells - THIN_CHARCOAL once
    // charcoal: lengths, over k)
    const WOOD_LOOK = sci(8), THIN_WOOD = sc(3), THIN_CHARCOAL = sc(5);
    function woodThickness(x, y) {
      let h = 1, v = 1;
      for (const d of [-1, 1]) {
        for (let k = 1; k < WOOD_LOOK && isWood(x + d * k, y); k += 1) h += 1;
        for (let k = 1; k < WOOD_LOOK && isWood(x, y + d * k); k += 1) v += 1;
      }
      return Math.min(h, v);
    }
    // What a fire leaves of a plant. Leaves, grass, flowers and twigs burn to ash - a little from a
    // leaf, more from wood - that drifts down onto the ground and lies there grey and white (and
    // weathers in time into rich soil, where the green comes back first). A tree's trunk and its
    // thickest boughs are left standing as charcoal - a black, leafless snag, flecked with white
    // ash - until another fire takes more of it; charcoal that burns again goes unless it is thick.
    // The ground a plant burnt on is charred black, and here and there a burnt trunk smoulders on
    // for a minute or so after the fire has passed.
    function burnOut(i, x, y, b) {
      burning.delete(i);
      stats.burnedOut += 1;
      if (b.deco) {
        const h = PW.hash2(x, y);
        const thin = b.wood && woodThickness(x, y) < (b.charred ? THIN_CHARCOAL : THIN_WOOD);
        const plant = PW.flora ? PW.flora.recordAt(world, x, y) : null;
        if (!b.wood || thin) {
          PW.setLayer(world, 'deco', x, y, 0);
          PW.setFlag(world, x, y, FLAG.FLORA | FLAG.CHARRED | FLAG.WOOD, false);
          // (what that held up may have lost its hold)
          if (thin && plant) (world.floraDirty || (world.floraDirty = new Set())).add(plant);
          // (a leaf leaves only a pinch of ash, a twig a little more: the ground gets a grey-white
          // dusting, not a heap)
          if ((h >> 3) % (b.wood ? 6 : 24) === 0 && world.particles) {
            world.particles.spawn(x + 0.5, y + 0.5, sc(((h >> 5 & 15) - 7.5) * 1.5), -sc(4), M.ASH | (h & 3) << 6, 0, PW.PARTICLE.LAND, 30);
          }
        } else {
          const k = 0.1 + (h & 3) * 0.03;
          PW.setLayer(world, 'deco', x, y, (h >> 4 & 15) === 0 ? PW.abgr(84, 80, 76) : PW.abgr(52 * k + 14, 44 * k + 13, 40 * k + 12));
          PW.setFlag(world, x, y, FLAG.CHARRED);
          charredAt.set(i, tick);
          if (charredAt.size > 60000) for (const [j, t] of charredAt) if (tick - t > CHAR_COOL) charredAt.delete(j);
        }
        charGround(x, y + 1);
        charUnder(x, y);
        return;
      }
      // (burnt-out wood rubble goes up as smoke and heat, a pinch of ash left - an eighth of it,
      // about what a burning plant's twigs leave: a burnt heap sinks to a grey drift, it does not
      // stay as high, N85)
      if (b.rubble) {
        if (woodRubble(i)) PW.set(world, x, y, (PW.hash2(x, y) & 15) < 2 ? M.ASH | (PW.hash2(x, y) >> 4 & 3) << 6 : M.SMOKE | 1 << 6);
        return;
      }
      const id = mat[i] & ID_MASK;
      const to = burnsTo[id];
      if (to === M.ASH) {
        PW.set(world, x, y, M.ASH | (PW.hash2(x, y) & 3) << 6);
      } else if (to) {
        // (burnt turf: charred, with its ash lying on it)
        PW.set(world, x, y, to | (mat[i] & 0xc0));
        PW.setLayer(world, 'paint', x, y, scorched(palettes[to][(PW.hash2(x, y) & 3) * 2], CHAR));
        PW.setFlag(world, x, y, FLAG.SCORCH);
        if (id === M.GRASS && y > 0 && (mat[i - W] & ID_MASK) === M.AIR && !decoAt(x, y - 1) && (PW.hash2(x, y) & 1)) PW.set(world, x, y - 1, M.ASH | (PW.hash2(y, x) & 3) << 6);
      }
    }
    // The ground under a plant that burnt is charred (once: the life lane fades it in time).
    const CHAR = 0.25;   // (charred near black - the user's 12-18, turn 274: scorched land reads black, not a darker green; was 0.45)
    // Bark scorched by the fire beside it, or burning: blackened (darker each time, to near black).
    const BARK_SCORCH = 330;          // °C
    function scorchBark(x, y, k) {
      const d = decoAt(x, y);
      if (!d) return;
      const c = PW.unpack(d);
      if (c[0] + c[1] + c[2] > 70) PW.setLayer(world, 'deco', x, y, scorched(d, k));
    }
    function charGround(x, y) {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return;
      const j = y * W + x, id = mat[j] & ID_MASK;
      if (!terrain[id] || PW.mat.phase[id] !== PW.PHASE.SOLID || (PW.getFlags(world, x, y) & FLAG.SCORCH)) return;
      const paint = PW.getLayer(world, 'paint', x, y) || palettes[id][((mat[j] >> 6) * 2 + (PW.hash2(x, y) & 1)) & 7];
      PW.setLayer(world, 'paint', x, y, scorched(paint, CHAR));
      PW.setFlag(world, x, y, FLAG.SCORCH);
    }
    // ...and the ground UNDER a burnt plant - a tree's crown burning over the grass - is charred too, the
    // grass and topsoil under and round it black (the user's 12-18, Checklist turn 274: the green under a
    // burnt tree read as untouched): the first ground down from it, a column either side, its top cell and
    // the one under. Not a building's roof or a plate (owned), not more than CHAR_DOWN down; the scorch
    // fades as the ground's always has (pw-life), and counts as the war's (pw-capital-growth's warzones)
    const CHAR_DOWN = sci(160), CHAR_SIDE = 1;
    function charUnder(x, y) {
      for (let cx = x - CHAR_SIDE; cx <= x + CHAR_SIDE; cx += 1) {
        if (cx < 1 || cx >= W - 1) continue;
        let gy = y + 1;
        const end = Math.min(H - 2, y + CHAR_DOWN);
        while (gy <= end && open[mat[gy * W + cx] & ID_MASK]) gy += 1;
        if (gy > end || PW.getOwner(world, cx, gy)) continue;
        charGround(cx, gy); charGround(cx, gy + 1);
      }
    }
    function puffSmoke(x, y) {
      for (let k = 1; k <= 3; k += 1) {
        if (y - k < 1) return;
        const j = (y - k) * W + x;
        if ((mat[j] & ID_MASK) === M.AIR) { PW.set(world, x, y - k, M.SMOKE | (2 + (PW.hash2(x, y + k) & 1)) << 6, { quiet: true }); return; }
        if (!open[mat[j] & ID_MASK]) return;
      }
    }
    function burnTick() {
      world.fireByOwner.clear();
      for (const [i, b] of burning) {
        const x = i % W, y = (i / W) | 0;
        const id = mat[i] & ID_MASK;
        if (b.deco ? !(open[id] && decoAt(x, y)) : b.rubble ? !woodRubble(i) : !ignite[id]) { burning.delete(i); continue; }
        if (nearWater(i, x, y)) { extinguish(i, x, y); continue; }
        // Starved of air (buried): it smoulders out.
        if (!b.deco && !hasAir(i, x, y)) { b.fuel -= DT * 3; if (b.fuel <= 0) burning.delete(i); continue; }
        PW.setHeat(world, x, y, Math.max(PW.heatAt(world, x, y), FLAME));
        if (y > 0) PW.setHeat(world, x, y - 1, Math.max(PW.heatAt(world, x, y - 1), FLAME * 0.8));
        if ((PW.hash3(x, y, tick) & 1023) / 1023 < SMOKE_CHANCE) puffSmoke(x, y);
        if (b.owner) world.fireByOwner.set(b.owner, (world.fireByOwner.get(b.owner) || 0) + 1);
        // (fire creeps along the bark, down a trunk as well as up it: the wood next to burning wood
        // catches, so a crown fire works its way down the trunk and out along the boughs)
        if (b.wood && creeps(PW.hash3(x, y, tick + 3))) {
          const d = PW.hash3(x, y, tick) & 3, nx = x + (d === 0 ? -1 : d === 1 ? 1 : 0), ny = y + (d === 2 ? 1 : d === 3 ? -1 : 0);
          if (isWood(nx, ny) && !(PW.getFlags(world, nx, ny) & FLAG.CHARRED)) igniteCell(nx, ny);
        }
        b.fuel -= DT;
        if (b.fuel <= 0) burnOut(i, x, y, b);
      }
      stats.burning = burning.size;
    }

    // ---- Heat transfer -----------------------------------------------------------------------------
    // Exchange between cells a and b (flat indices, temperatures in their chunk arrays).
    function chunkOf(x, y) { return (y >> CHUNK_SHIFT) * chunksX + (x >> CHUNK_SHIFT); }
    // (each chunk is worked every EVERY ticks, the chunks taking turns - a quarter of them a tick,
    // neighbours on different ticks - so a blast's heat, chunks of it at once, is not all worked
    // in the one tick)
    const turnOf = (c) => ((c % chunksX) + (((c / chunksX) | 0) << 1)) % EVERY;
    // (what of a chunk is worked: its warm tiles, 8 x 8 cells - those holding a warm cell when it
    // was last worked, or set since - and the tiles round them, as heat goes a cell a pass either
    // way. A blast's hot rubble lies scattered over chunks round it for many seconds: only the
    // tiles it lies in are worked, not all the chunk between)
    const TS = 3, TN = CHUNK >> TS, TILES = TN * TN;
    const work = new Uint8Array(TILES), spans = new Int32Array(TILES * 2), spanAt = new Int32Array(TN + 1);
    // (and the heat keeps to HEAT_BUDGET ms a tick, as the cell sim keeps to its own: a chunk whose
    // turn comes when the tick's heat work is spent is put off to the next tick - first in line
    // there - so on a loaded tick, the hot rubble of a whole town blown down at once, the heat runs
    // a little behind rather than the frame. Never in a deterministic run: see PW.DETERMINISTIC)
    const HEAT_BUDGET = 1.5;
    const late = new Uint8Array(world.chunkCount);
    function heatTick(turn) {
      const list = world.heatList;
      const keep = [], putOff = [], started = performance.now();
      let worked = 0;
      stats.late = 0;
      for (let n = 0; n < list.length; n += 1) {
        const c = list[n];
        if (turnOf(c) !== turn && !late[c]) { keep.push(c); continue; }
        if (!PW.DETERMINISTIC && worked > 0 && performance.now() - started > HEAT_BUDGET) { late[c] = 1; putOff.push(c); stats.late += 1; continue; }
        late[c] = 0; worked += 1;
        const T = world.heat[c];
        if (!T) { world.heatActive[c] = 0; rects.delete(c); PW.clearHeatBox(world, c); continue; }
        const cx = (c % chunksX) << CHUNK_SHIFT, cy = ((c / chunksX) | 0) << CHUNK_SHIFT;
        const xEnd = Math.min(CHUNK, W - cx), yEnd = Math.min(CHUNK, H - cy);
        // (the warm tiles it knew of, and those of the cells set since - where heat was added, or
        // carried in by a moving cell; a chunk just warmed holds only those)
        const B = world.heatBox, k4 = c << 2;
        let st = rects.get(c);
        if (!st) { st = { warm: new Uint8Array(TILES), next: new Uint8Array(TILES) }; rects.set(c, st); }
        const warm = st.warm, next = st.next;
        if (B[k4] <= B[k4 + 2]) {
          for (let ty = B[k4 + 1] >> TS; ty <= B[k4 + 3] >> TS; ty += 1) for (let tx = B[k4] >> TS; tx <= B[k4 + 2] >> TS; tx += 1) warm[ty * TN + tx] = 1;
        }
        PW.clearHeatBox(world, c);
        work.fill(0);
        for (let t = 0; t < TILES; t += 1) {
          if (!warm[t]) continue;
          const tx = t % TN, ty = (t / TN) | 0;
          for (let v = Math.max(0, ty - 1); v <= Math.min(TN - 1, ty + 1); v += 1) for (let u = Math.max(0, tx - 1); u <= Math.min(TN - 1, tx + 1); u += 1) work[v * TN + u] = 1;
        }
        // (the runs of worked tiles along each row of them, as cells [from, to): row ty's are
        // spans[spanAt[ty]] up to spans[spanAt[ty + 1]])
        let ns = 0;
        for (let ty = 0; ty < TN; ty += 1) {
          spanAt[ty] = ns;
          for (let tx = 0; tx < TN; tx += 1) {
            if (!work[ty * TN + tx]) continue;
            let te = tx;
            while (te + 1 < TN && work[ty * TN + te + 1]) te += 1;
            if (tx << TS < xEnd) { spans[ns++] = tx << TS; spans[ns++] = Math.min(xEnd, (te + 1) << TS); }
            tx = te;
          }
        }
        spanAt[TN] = ns;
        next.fill(0);
        let anyWarm = false;
        for (let ly = 0; ly < yEnd; ly += 1) {
          const s0 = spanAt[ly >> TS], s1 = spanAt[(ly >> TS) + 1];
          if (s0 === s1) continue;
          const y = cy + ly;
          for (let s = s0; s < s1; s += 2) for (let lx = spans[s], lxEnd = spans[s + 1]; lx < lxEnd; lx += 1) {
            const x = cx + lx, li = ly << CHUNK_SHIFT | lx, i = y * W + x;
            let t = T[li];
            // (it and the two it trades with, right and below, all at the air's heat near enough:
            // nothing to work - as is most of a chunk a blast warmed, round what is still hot)
            if (lx < CHUNK - 1 && ly < CHUNK - 1) {
              const a = t - AMBIENT, b = T[li + 1] - AMBIENT, d = T[li + CHUNK] - AMBIENT;
              if (a <= COLD && a >= -COLD && b <= COLD && b >= -COLD && d <= COLD && d >= -COLD) continue;
            }
            const id = mat[i] & ID_MASK;
            const k = COND[id];
            // Right and down neighbours (inside this chunk directly, across edges via the core).
            // (heat is energy: what passes between two cells warms each by it over its own heat
            // capacity - hot air hardly warms the rock it touches, and is cooled by it at once;
            // water takes a great deal to warm - and the pair never overshoot each other)
            const row = id << 6;
            if (x + 1 < W) {
              const j1 = mat[i + 1] & ID_MASK, kk = KK[row | j1];
              const tj = lx < CHUNK - 1 ? T[li + 1] : PW.heatAt(world, x + 1, y);
              const flux = kk * (t - tj);
              if (flux > 0.02 || flux < -0.02) {
                t -= flux * SHARE[row | j1];
                const tn = tj + flux * SHARE[j1 << 6 | id];
                if (lx < CHUNK - 1) T[li + 1] = tn; else PW.setHeat(world, x + 1, y, tn);
              }
            }
            if (y + 1 < H) {
              const j1 = mat[i + W] & ID_MASK, kk = KK[row | j1];
              const tj = ly < CHUNK - 1 ? T[li + CHUNK] : PW.heatAt(world, x, y + 1);
              const flux = kk * (t - tj);
              if (flux > 0.02 || flux < -0.02) {
                t -= flux * SHARE[row | j1];
                const tn = tj + flux * SHARE[j1 << 6 | id];
                if (ly < CHUNK - 1) T[li + CHUNK] = tn; else PW.setHeat(world, x, y + 1, tn);
              }
            }
            // Edges towards neighbours that hold no heat yet (they are not exchanging back).
            if (lx === 0 && x > 0 && !world.heat[c - 1]) {
              const j1 = mat[i - 1] & ID_MASK;
              const flux = Math.min(k, COND[j1]) * (t - AMBIENT);
              if (flux * SHARE[row | j1] > 0.5) { t -= flux * SHARE[row | j1]; PW.setHeat(world, x - 1, y, AMBIENT + flux * SHARE[j1 << 6 | id]); }
            }
            if (ly === 0 && y > 0 && !world.heat[c - chunksX]) {
              const j1 = mat[i - W] & ID_MASK;
              const flux = Math.min(k, COND[j1]) * (t - AMBIENT);
              if (flux * SHARE[row | j1] > 0.5) { t -= flux * SHARE[row | j1]; PW.setHeat(world, x, y - 1, AMBIENT + flux * SHARE[j1 << 6 | id]); }
            }
            let excess = t - AMBIENT;
            if (excess > COLD || excess < -COLD) {
              // Losses to the surroundings; hot air rises and drifts downwind. (A pipe's bore is
              // open air too, shut in by its casing: hot gas in it climbs its wells.)
              if (open[id]) {
                t -= excess * (y < world.groundTop[x] ? LOSS_OPEN : LOSS_OPEN_UNDER);
                excess = t - AMBIENT;
                if (excess > 5 && y > 0 && open[mat[i - W] & ID_MASK]) {
                  const up = excess * RISE;
                  t -= up;
                  if (ly > 0) T[li - CHUNK] += up; else PW.addHeat(world, x, y - 1, up);
                  const wind = world.wind || 0;
                  if (wind && y < world.groundTop[x]) {
                    const side = wind > 0 ? 1 : -1, share = Math.min(DRIFT_MAX, Math.abs(wind) / 80) * excess;
                    if (open[mat[i + side] & ID_MASK]) {
                      t -= share;
                      const lxs = lx + side;
                      if (lxs >= 0 && lxs < CHUNK) T[li + side] += share; else PW.addHeat(world, x + side, y, share);
                    }
                  }
                }
              } else if (id === M.WATER) t -= excess * LOSS_WATER;
              else t -= excess * LOSS_SOLID;
              T[li] = t;
              // (what keeps the chunk worked is the heat a cell holds: air a few degrees warm
              // holds less than rock a degree warm, and is let go with it - the last breath of a
              // fireball's heat, risen and spread over chunks of sky, is not worked for seconds)
              excess = (t - AMBIENT) * HOLDS[id];
              if (excess > COLD || excess < -COLD) {
                next[(ly >> TS) * TN + (lx >> TS)] = 1; anyWarm = true;
                if (t >= BOIL) effects(i, x, y, id, t);
              }
            } else T[li] = t;
          }
        }
        if (!anyWarm) {
          // Cold again: drop the chunk's array.
          // (its array kept for the next chunk to warm: see PW.heatChunk)
          if (world.heatPool.length < HEAT_POOL) world.heatPool.push(T);
          world.heat[c] = null; world.heatActive[c] = 0; rects.delete(c);
          continue;
        }
        st.warm = next; st.next = warm;
        // (and the box round its warm tiles, for its glow: see glowImage)
        let bx0 = TN, by0 = TN, bx1 = -1, by1 = -1;
        for (let t = 0; t < TILES; t += 1) {
          if (!next[t]) continue;
          const tx = t % TN, ty = (t / TN) | 0;
          if (tx < bx0) bx0 = tx; if (tx > bx1) bx1 = tx; if (ty < by0) by0 = ty; if (ty > by1) by1 = ty;
        }
        st.box = [bx0 << TS, by0 << TS, ((bx1 + 1) << TS) - 1, ((by1 + 1) << TS) - 1];
        keep.push(c);
      }
      // Chunks that gained heat during the pass were appended to the live list.
      for (let n = list.length; n < world.heatList.length; n += 1) keep.push(world.heatList[n]);
      world.heatList = putOff.length ? putOff.concat(keep) : keep;
      stats.chunks = world.heatList.length;
    }
    // What a hot cell does: water boils, ground scorches, fuel catches.
    function effects(i, x, y, id, t) {
      if (id === M.WATER) {
        // Boiling takes a lot of heat on top of reaching 100 °C (latent heat): water simmers until
        // it has taken that much more, then turns to steam at 100 °C or hotter.
        if (t >= BOIL + LATENT) {
          PW.set(world, x, y, M.STEAM | 3 << 6, { quiet: true });
          PW.setHeat(world, x, y, t - LATENT);
          stats.boiled += 1;
        }
        return;
      }
      // Metal is the one solid that gives way to heat: hot enough to melt, a cell of steel slumps -
      // it runs as a heavy, glowing metal slag that piles and spreads where it falls, keeping its
      // heat, and sets where it cools (see MELTS).
      if (MELTS[id] && t >= MELT) {
        const owner = PW.getOwner(world, x, y);
        PW.set(world, x, y, M.DEBRIS | PW.DEBRIS_KIND.METAL << 6);
        PW.setHeat(world, x, y, t);
        stats.melted = (stats.melted || 0) + 1;
        if (owner > 0 && owner < 50000 && world.onDamage) world.onDamage(owner, 1, x, y);
        if (id === M.PIPE && world.pipes && world.pipes.notifyDamage) world.pipes.notifyDamage(x - sci(2), x + sci(2));
        return;
      }
      if (t >= SCORCH && terrain[id] && !(PW.getFlags(world, x, y) & FLAG.SCORCH) && hasAir(i, x, y)) {
        const paint = PW.getLayer(world, 'paint', x, y) || palettes[id][((mat[i] >> 6) * 2 + (PW.hash2(x, y) & 1)) & 7];
        PW.setLayer(world, 'paint', x, y, scorched(paint, 0.5));
        PW.setFlag(world, x, y, FLAG.SCORCH);
      }
      // (wood the fire is beside is scorched black, even where it has not caught)
      if (t >= BARK_SCORCH && (PW.hash3(x, y, tick) & 3) === 0 && isWood(x, y) && !(PW.getFlags(world, x, y) & FLAG.CHARRED)) scorchBark(x, y, 0.6);
      // (only what can catch is tried: fuel, a plant in the open, splintered wood - not the hot
      // rubble of a building, cell after cell, heat tick after heat tick)
      if (t >= PLANT_IGNITE && (ignite[id] ? t >= ignite[id] : open[id] || woodRubble(i)) && !burning.has(i)) {
        // Catching is a little uneven, so fronts are ragged and sparse fuel lets a fire die.
        if (catches(PW.hash3(x, y, tick))) igniteCell(x, y);
      } else if (t >= CROP_IGNITE && t < PLANT_IGNITE && open[id] && cropAt(x, y) && !burning.has(i)) {
        if (catches(PW.hash3(x, y, tick))) igniteCell(x, y);
      }
    }
    // (a crop in a field - a plant's cell over a field's tilled ground - is dry and catches at
    // CROP_IGNITE: the user's, 2026-12-09, farms catch fire easily - a burning barn or a shell lights
    // its wheat)
    const CROP_IGNITE = 150;
    function cropAt(x, y) {
      if (!(PW.getFlags(world, x, y) & FLAG.FLORA) || !decoAt(x, y)) return false;
      for (let d = 1; d <= sci(12) && y + d < H; d += 1) {
        const j = (y + d) * W + x;
        if (open[mat[j] & ID_MASK]) continue;
        return (PW.getFlags(world, x, y + d) & FLAG.FIELD) !== 0;
      }
      return false;
    }

    // ---- Room fires (the user's, 2026-12-08, Q17) ------------------------------------------------------
    // A building's concrete does not burn; its contents do. A building's rooms - the air inside it, a
    // storey's at a time, parted by its walls (its canvas: no stuff, a back wall painted) - burn as
    // rooms: hits load a room with ignition points (a missile half of what lights it, a tank's shell a
    // third - two missiles or three shells light it, and the points wane, halving every 20 s); lit, its
    // fire grows across it and in 6 s fills it (flashover: the room ENGULFED, flames floor to ceiling,
    // tongues out of every window and door a storey and more high, over the roof from the top storey);
    // an engulfed room lights the next room on its storey in 4 s, the one over it - up its stairs, or
    // licking up the facade from window to window - in 12, down its stairs in 30, a neighbour's across a
    // gap of a few metres in 25; it burns on its contents (a minute at a home's load - see LOAD) and
    // dies down in 10 s, burnt out, till its building is whole again. Hit again while it burns, the
    // fire jumps on: a room lit only now flashes over at once, and the rooms by it catch twice as fast
    // a while. Water over a tenth of its floor puts it out; filled in or blown away, there is no room
    // left to burn. Men in an engulfed room are burnt (they get out - see PW.troops' fallZones), and
    // its smoke pours out of its openings. (The room is one state, not 950 degrees written into each
    // cell of its air: its heat goes out to the world at its openings - see roomHeat)
    // (the user's, 2026-12-09, on the first fires: too intense - slower to take a room and to spread,
    // smaller flames; a fire shows at its windows and over its roofline under a dark column of smoke,
    // the whole facade not ablaze. ENGULF 6 -> 12 s, NEXT 4 -> 8, UP 12 -> 20, DOWN 30 -> 40, ACROSS
    // 25 -> 40, TEMP 950 -> 800, TONGUE 1.2 -> 0.7 storeys, ROOF 0.6 -> 0.35)
    const R = {
      IGNITE: 1, IGNITE_BURNING: 0.5, HALF_LIFE: 20,
      ENGULF: 12, NEXT: 8, UP: 20, DOWN: 40, ACROSS: 40, BOOST: 10, FUEL: 60, DYING: 10, RELIGHT: 120,
      // (THREE LAYERS, plan R2b: up the lift's shaft, its air column drawing it, a fire climbs in half
      // the time it takes up the stairs - from a room by the shaft to the room by it over it; the
      // user's to tune)
      SHAFT_UP: 10,
      // (SMOKE: cells a second an engulfed room pours out, over k^2 - the world's smoke, that blocks
      // the light; the plume over a burning building is a smoulder's - see vent)
      SMOKE: 16, TEMP: 800, TONGUE: 0.7, ROOF: 0.35,
      HURT_MAN: 20, HURT_MECH: 20, HURT_TANK: 2,
      // (a few metres from a room, and across to a neighbour's: measured on buildings, so over
      // PW.SCALE.build - item 10, a building drawn k * unit smaller, its lots as close)
      NEAR: PW.bc(12), GAP: PW.bci(6), LINK_DX: sci(8),
      // (a hit's rows off a room's own that still light it - its floor and its ceiling, a cell or two)
      STOREY_IN: sci(3),
      // (the user's 12-17, fire weakening what it burns: an engulfed room WEAKEN_AFTER s on burns through
      // its ceiling's frame - WEAKEN_SHARE of its own cells over the rest of its fire, in a scatter -
      // and the building's structure judges what still holds: a long fire brings a floor down)
      WEAKEN_AFTER: 30, WEAKEN_SHARE: 0.2,
    };
    // (a patch of fire where a round struck: columns either side of the hit, PATCH)
    const PATCH = Math.max(1, sci(3));
    const BB = (PW.SCALE && PW.SCALE.build) || K;
    const ROOM_MIN = Math.max(4, Math.round(24 / (BB * BB)));   // cells: a pocket smaller is no room
    const GLASS_ROLE = PW.buildingKit && PW.buildingKit.ROLE ? PW.buildingKit.ROLE.GLASS : 5;
    // (what a room's contents burn for, against a home's - WGM's table, Q17: by the building's kind.
    // The user's, 2026-12-09: military buildings resist fire, farms catch easily - WGM's numbers)
    // (a farm is one building - the user's, 2026-12-10, item 10: its main building holding its store,
    // its fields round it - burning as the barn did, 2.2: LOAD_KIND's)
    const LOAD = { population: { asian: 1.4, gothic: 1.1, modern: 0.8, warehouse: 1.8 }, farm: {},
      // (by the variants the world's bases are: a compound's barracks and stores the most, a bunker next
      // to nothing - WGM's, 2026-12-09)
      military: { compound: 0.5, command: 0.4, fortress: 0.3, outpost: 0.3, bastion: 0.2, tower: 0.15, mast: 0.1, bunker: 0.05 } };
    const LOAD_KIND = { population: 1.0, farm: 2.2, military: 0.4 };
    // (and how hard its rooms are to light, and how slowly its fire goes on - each a share of a home's:
    // a military building's twice as hard, half again as slow; a farm's half as hard, faster)
    const IGNITE_KIND = { population: 1, farm: 0.5, military: 2 };
    const SPREAD_KIND = { population: 1, farm: 0.6, military: 1.5 };
    const igniteOf = (b) => IGNITE_KIND[b.type] ?? 1, spreadOf = (b) => SPREAD_KIND[b.type] ?? 1;
    const loadOf = (b) => { const t = LOAD[b.type] || {}; return t[b.variant] ?? t[b.style] ?? t[b.kind] ?? LOAD_KIND[b.type] ?? 0; };
    const burnable = (b) => !!(b && b.canvas && b.body && LOAD_KIND[b.type] !== undefined && loadOf(b) > 0 && !b.plate);
    // A canvas's rooms (once a canvas): roomMap (its cells' room, 1-based), and each room's rows of
    // runs [y, x0, x1], box, storey, openings (its mouths - a door, a window's glass, a hole to the
    // open: where its flames and smoke come out), and the rooms its fire goes on to.
    const roomGeo = new WeakMap();
    function geometry(c) {
      let g = roomGeo.get(c);
      if (g) return g;
      const w = c.width, h = c.height, map = new Uint16Array(w * h);
      const inner = (i) => c.mat[i] === 0 && c.back[i] !== 0;
      const fl = (c.floors || []).filter((f) => Number.isFinite(f.y)).slice().sort((a, b) => a.y - b.y);
      // (its storey: the floor just under it, across its x)
      const storeyOf = (x, y) => { for (let k = 0; k < fl.length; k += 1) { const f = fl[k]; if (f.y > y && x >= (f.left ?? 0) - 2 && x <= (f.right ?? w) + 2) return f.storey ?? k; } return -1; };
      const key = new Int16Array(w * h).fill(-2);
      for (let i = 0; i < w * h; i += 1) if (inner(i)) key[i] = storeyOf(i % w, (i / w) | 0);
      const rooms = [], queue = [];
      for (let i0 = 0; i0 < w * h; i0 += 1) {
        if (key[i0] === -2 || map[i0]) continue;
        const id = rooms.length + 1, k0 = key[i0], cells = [];
        map[i0] = id; queue.length = 0; queue.push(i0);
        while (queue.length) {
          const i = queue.pop(); cells.push(i);
          const x = i % w, y = (i / w) | 0;
          for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
            if (j >= 0 && !map[j] && key[j] === k0) { map[j] = id; queue.push(j); }
          }
        }
        if (cells.length < ROOM_MIN) { for (const i of cells) map[i] = 0xffff; continue; }
        let bx0 = w, by0 = h, bx1 = -1, by1 = -1;
        for (const i of cells) { const x = i % w, y = (i / w) | 0; if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; if (y < by0) by0 = y; if (y > by1) by1 = y; }
        rooms.push({ id, storey: k0, cells: cells.length, bx0, by0, bx1, by1, runs: null, mouths: null, links: [] });
      }
      for (let i = 0; i < w * h; i += 1) if (map[i] === 0xffff) map[i] = 0;
      for (const r of rooms) {
        const runs = [], mouths = [], seen = new Set();
        for (let y = r.by0; y <= r.by1; y += 1) {
          for (let x = r.bx0; x <= r.bx1; x += 1) {
            if (map[y * w + x] !== r.id) continue;
            let e = x;
            while (e + 1 <= r.bx1 && map[y * w + e + 1] === r.id) e += 1;
            runs.push(y, x, e);
            for (let q = x; q <= e; q += 1) {
              for (const [nx, ny] of [[q - 1, y], [q + 1, y], [q, y - 1], [q, y + 1]]) {
                const out = nx < 0 || ny < 0 || nx >= w || ny >= h;
                const j = ny * w + nx;
                if (!out && !(c.mat[j] === 0 && c.back[j] === 0) && c.role[j] !== GLASS_ROLE) continue;
                const k = (ny + 1) * (w + 2) + nx + 1;
                if (!seen.has(k)) { seen.add(k); mouths.push(nx, ny); }
              }
            }
            x = e;
          }
        }
        r.runs = Int16Array.from(runs);
        // (one mouth in every few: its smoke and tongues - not every cell of a window)
        const every = Math.max(1, Math.round((mouths.length / 2) / 24));
        const kept = [];
        for (let m = 0; m < mouths.length; m += 2 * every) kept.push(mouths[m], mouths[m + 1]);
        r.mouths = Int16Array.from(kept);
      }
      // (the rooms a room's fire goes on to, by the building's lay: the rooms on its floor - side by
      // side on the same band of rows, however their walls and the stair core part them - and those
      // over and under it across a slab where they overlap: up its stairs and shafts, up the facade.
      // Read off the cells next to each other, a stair core wider than a wall and a facade with no
      // glass of its own left most of a gothic tower's rooms apart, seed 7: its fire never left its
      // first two storeys)
      const link = (a, b, kind) => { if (a !== b && !a.links.some((l) => l.to === b.id - 1 && l.kind === kind)) a.links.push({ to: b.id - 1, kind }); };
      for (const a of rooms) for (const b of rooms) {
        if (a === b) continue;
        const over = Math.min(a.by1, b.by1) - Math.max(a.by0, b.by0) + 1, least = Math.min(a.by1 - a.by0, b.by1 - b.by0) + 1;
        const gapX = Math.max(a.bx0, b.bx0) - Math.min(a.bx1, b.bx1);
        if (over >= least * 0.5) link(a, b, 'next');
        // (b over a: its floor a slab's depth or so over a's ceiling, the two overlapping across)
        const slab = a.by0 - b.by1;
        if (slab >= 1 && slab <= R.LINK_DX + 2 && gapX < 0) { link(a, b, 'up'); link(b, a, 'down'); }
      }
      // (the top storey: the rooms nothing is over - over the roof from them, see drawRooms)
      let top = -1;
      for (const r of rooms) top = Math.max(top, r.storey);
      for (const r of rooms) r.top = !rooms.some((o) => o !== r && o.by1 < r.by0 && Math.min(o.bx1, r.bx1) >= Math.max(o.bx0, r.bx0));
      g = { map, w, h, rooms, top };
      roomGeo.set(c, g);
      return g;
    }
    // (a building's fire: its rooms' states - 0 none, 1 lit and growing, 2 engulfed, 3 dying down, 4
    // burnt out - their points, since when, their fuel, where each was lit; with the canvas it is of)
    const NONE = 0, LIT = 1, ENGULFED = 2, DYING = 3, BURNT = 4;
    // (the fire is the building's, by its id - world.buildings[id - 1] its record now: a building a
    // town levels up is given a new record, a new canvas, and its fire went with the old record,
    // its rooms lit for good and never engulfed - seed 7's block, mid-fire. On a new canvas each
    // room carries on as the old room it stands mostly in did - where it stood, the same fire; a
    // room where none stood is a new one)
    const fires = new Map();
    // (room i of building b's fire f lies by the building's lift shaft - its air column blowing, PW.ducts:
    // its box reaching to the shaft's walls, a cell or two, across)
    function byShaft(b, f, i) {
      const ds = PW.ducts && PW.ducts.of(world);
      if (!ds || !ds.list.length) return false;
      const r = f.g.rooms[i], rx0 = b.ox + r.bx0, rx1 = b.ox + r.bx1;
      for (const d of ds.list) if (d.owner === b.id && d.strength > 0 && rx1 >= d.x0 - 2 && rx0 <= d.x1 + 2) return true;
      return false;
    }
    // (cols: a lit room's fire as it stands across it - a flag a column of the room's box, lit where it
    // was hit and growing out from there, the user's 12-17: a fire where the round struck, not a room
    // ablaze at once; gl, gr: its growth owed to the left and right, in columns)
    const fresh = (g, b) => { const n = g.rooms.length; return { canvas: b.canvas, g, ox: b.ox, oy: b.oy, st: new Uint8Array(n), pts: new Float32Array(n), at: new Int32Array(n), t: new Int32Array(n),
      fuel: new Float32Array(n), fx: new Int16Array(n), boost: new Int32Array(n), vented: new Uint8Array(n), across: new Array(n).fill(null),
      cols: new Array(n).fill(null), gl: new Float32Array(n), gr: new Float32Array(n), wk: new Float32Array(n), burnt: new Float32Array(n) }; };
    function carry(f, b, g) {
      const n = fresh(g, b), og = f.g;
      for (let j = 0; j < g.rooms.length; j += 1) {
        const r = g.rooms[j], votes = new Map(), step = Math.max(1, Math.floor(r.cells / 24));
        let k = 0;
        for (let q = 0; q < r.runs.length; q += 3) for (let x = r.runs[q + 1]; x <= r.runs[q + 2]; x += 1, k += 1) {
          if (k % step) continue;
          const lx = b.ox + x - f.ox, ly = b.oy + r.runs[q] - f.oy;
          if (lx < 0 || ly < 0 || lx >= og.w || ly >= og.h) continue;
          const i = og.map[ly * og.w + lx];
          if (i) votes.set(i - 1, (votes.get(i - 1) || 0) + 1);
        }
        let best = -1, most = 0;
        for (const [i, v] of votes) if (v > most) { most = v; best = i; }
        if (best < 0) continue;
        n.st[j] = f.st[best]; n.pts[j] = f.pts[best]; n.at[j] = f.at[best]; n.t[j] = f.t[best]; n.fuel[j] = f.fuel[best]; n.boost[j] = f.boost[best]; n.vented[j] = f.vented[best];
        n.fx[j] = Math.max(r.bx0, Math.min(r.bx1, f.fx[best] + f.ox - b.ox));
        // (lit, its fire carried as it stood across the old room, shifted to the new one's box)
        if (n.st[j] === LIT) {
          const or = og.rooms[best], oc = f.cols[best], c = n.cols[j] = new Uint8Array(r.bx1 - r.bx0 + 1);
          if (oc) for (let x = 0; x < c.length; x += 1) { const ox = x + r.bx0 + b.ox - f.ox - or.bx0; if (ox >= 0 && ox < oc.length) c[x] = oc[ox]; }
          if (!c.some((v) => v)) patch(c, n.fx[j] - r.bx0);
        }
      }
      return n;
    }
    // (a patch of fire lit at column x of a room's box, PATCH either side)
    function patch(c, x) {
      const at = Math.max(0, Math.min(c.length - 1, Math.round(x)));
      for (let k = Math.max(0, at - PATCH); k <= Math.min(c.length - 1, at + PATCH); k += 1) c[k] = 1;
    }
    function fireOf(b) {
      if (!burnable(b)) return null;
      let f = fires.get(b.id);
      if (f && f.canvas !== b.canvas) { f = carry(f, b, geometry(b.canvas)); fires.set(b.id, f); }
      if (!f) { f = fresh(geometry(b.canvas), b); fires.set(b.id, f); }
      f.ox = b.ox; f.oy = b.oy;
      b.fire = f;
      return f;
    }
    // (the building ids with a room alight, loaded with points, or burnt out)
    const roomFire = new Set();
    const recordOf = (id) => { const b = world.buildings && world.buildings[id - 1]; return b && b.id === id ? b : null; };
    const ticksOf = (s) => Math.round(s * 60);
    const ptsNow = (f, i) => f.pts[i] * Math.pow(0.5, (tick - f.at[i]) / ticksOf(R.HALF_LIFE));
    function lightRoom(b, f, i, x) {
      if (f.st[i] !== NONE) return;
      const r = f.g.rooms[i];
      f.st[i] = LIT; f.t[i] = tick; f.pts[i] = 0;
      f.fuel[i] = R.FUEL * loadOf(b);
      f.fx[i] = Number.isFinite(x) ? Math.max(r.bx0, Math.min(r.bx1, Math.round(x - b.ox))) : (r.bx0 + r.bx1) >> 1;
      f.cols[i] = new Uint8Array(r.bx1 - r.bx0 + 1); f.gl[i] = 0; f.gr[i] = 0;
      patch(f.cols[i], f.fx[i] - r.bx0);
      roomFire.add(b.id);
      stats.roomsLit = (stats.roomsLit || 0) + 1;
    }
    const burningIn = (f) => { for (let i = 0; i < f.st.length; i += 1) if (f.st[i] === LIT || f.st[i] === ENGULFED) return true; return false; };
    // A blast at (cx, cy), reach r, bearing `points` toward lighting the rooms by it (see PW.explode).
    function roomsHit(cx, cy, r, points) {
      if (!(points > 0) || !world.buildings) return;
      // (within a few metres of the room across - or half its reach, for a big blast - and on its own
      // storey: a hit lights the room it struck, not the storeys over and under it as well - at the unit
      // sizes, item 10, a few metres were the next storey and the one after, and a missile lit three)
      const reach = Math.max(R.NEAR, r * 0.5), rise = Math.max(R.STOREY_IN, r * 0.25);
      for (const b of world.buildings) {
        if (!b || !b.body || cx < b.body.left - reach - r || cx > b.body.right + reach + r) continue;
        const f = fireOf(b);
        if (!f || b.ruined) continue;
        const alight = burningIn(f);
        for (let i = 0; i < f.g.rooms.length; i += 1) {
          const rm = f.g.rooms[i];
          if (cx < b.ox + rm.bx0 - reach || cx > b.ox + rm.bx1 + reach || cy < b.oy + rm.by0 - rise || cy > b.oy + rm.by1 + rise) continue;
          const s = f.st[i];
          // (hit as it catches: its fire lit where this one struck too, and growing faster a while - the
          // user's 12-17: a fire at the hit, not the whole room flashing over at the second round, a mech's
          // burst a dozen in a second)
          if (s === LIT) { patch(f.cols[i] || (f.cols[i] = new Uint8Array(rm.bx1 - rm.bx0 + 1)), cx - b.ox - rm.bx0); f.boost[i] = tick + ticksOf(R.BOOST); continue; }
          if (s === ENGULFED) { f.boost[i] = tick + ticksOf(R.BOOST); continue; }
          if (s !== NONE) continue;
          f.pts[i] = ptsNow(f, i) + points; f.at[i] = tick;
          roomFire.add(b.id);
          if (f.pts[i] >= (alight ? R.IGNITE_BURNING : R.IGNITE) * igniteOf(b) - 1e-6) lightRoom(b, f, i, cx);
        }
      }
    }
    // A blast by a burning building (the user's 12-17: fires blown away by explosions, vibrations): its wave
    // knocks the flames over, away from it, a moment (f.blow - drawn, see drawRooms), and a fire only just
    // caught in a room by it - not the room it struck - is blown out where the wave meets it: its columns
    // within BLAST_SNUFF of its reach, a strong blast's; all of them gone, the room's fire is out.
    const BLOW_T = 36, BLOW_REACH = 3, BLAST_SNUFF = 0.8, SNUFF_POWER = 0.8;
    function roomsBlast(cx, cy, r, power) {
      if (!roomFire.size || !(r > 0)) return;
      const reach = r * BLOW_REACH;
      for (const id of roomFire) {
        const b = recordOf(id), f = b && fires.get(id);
        if (!b || !f || !b.body || cx < b.body.left - reach || cx > b.body.right + reach || cy < b.body.top - reach || cy > b.ground + reach) continue;
        let any = false;
        for (let i = 0; i < f.st.length; i += 1) {
          const s = f.st[i];
          if (s !== LIT && s !== ENGULFED && s !== DYING) continue;
          any = true;
          const rm = f.g.rooms[i], x0 = b.ox + rm.bx0, x1 = b.ox + rm.bx1, y0 = b.oy + rm.by0, y1 = b.oy + rm.by1;
          const inside = cx >= x0 && cx <= x1 && cy >= y0 - R.STOREY_IN && cy <= y1 + R.STOREY_IN;
          if (s !== LIT || inside || power < SNUFF_POWER || !f.cols[i]) continue;
          const c = f.cols[i], cut = r * BLAST_SNUFF;
          let left = 0;
          for (let x = 0; x < c.length; x += 1) {
            const wx = x0 + x, d = Math.hypot(wx - cx, Math.max(0, Math.max(y0 - cy, cy - y1)));
            if (c[x] && d <= cut) c[x] = 0;
            if (c[x]) left += 1;
          }
          if (!left) { f.st[i] = NONE; f.pts[i] = 0; f.t[i] = tick; f.cols[i] = null; stats.blownOut = (stats.blownOut || 0) + 1; }
        }
        if (any) f.blow = { x: cx, at: tick, k: Math.min(1, power) };
      }
    }
    // (a room's heat as its fire stands: growing up to its full heat, full, dying down)
    function roomTemp(b, f, i) {
      const s = f.st[i], age = tick - f.t[i];
      if (s === LIT) return 300 + (R.TEMP - 300) * Math.min(1, age / ticksOf(R.ENGULF * spreadOf(b)));
      if (s === ENGULFED) return R.TEMP;
      if (s === DYING) return R.TEMP - (R.TEMP - 400) * Math.min(1, age / ticksOf(R.DYING));
      return AMBIENT;
    }
    // (how much of a room still stands as a room: its air, the building's, a sample of it - and how
    // much of its floor is under water)
    function roomState(b, f, i) {
      const r = f.g.rooms[i], runs = r.runs, step = Math.max(1, Math.floor(r.cells / 40));
      let n = 0, air = 0, k = 0, floor = 0, wet = 0;
      const low = r.by1 - Math.max(1, sci(2));   // (its floor: its lowest rows)
      for (let q = 0; q < runs.length; q += 3) for (let x = runs[q + 1]; x <= runs[q + 2]; x += 1, k += 1) {
        const wx = b.ox + x, wy = b.oy + runs[q];
        if (wx < 1 || wy < 1 || wx >= W - 1 || wy >= H - 1) continue;
        const id = mat[wy * W + wx] & ID_MASK;
        if (runs[q] > low) { floor += 1; if (id === M.WATER) wet += 1; }
        if (k % step) continue;
        n += 1;
        if (open[id] && PW.getOwner(world, wx, wy) === b.id) air += 1;
      }
      return { standing: n ? air / n : 0, wet: floor ? wet / floor : 0 };
    }
    // (the share of its floor's cells - its lowest rows - under water)
    function roomWet(b, f, i) {
      const r = f.g.rooms[i], runs = r.runs, low = r.by1 - Math.max(1, sci(2));
      let floor = 0, wet = 0;
      for (let q = runs.length - 3; q >= 0 && runs[q] > low; q -= 3) for (let x = runs[q + 1]; x <= runs[q + 2]; x += 1) {
        const wx = b.ox + x, wy = b.oy + runs[q];
        if (wx < 1 || wy < 1 || wx >= W - 1 || wy >= H - 1) continue;
        floor += 1;
        if ((mat[wy * W + wx] & ID_MASK) === M.WATER) wet += 1;
      }
      return floor ? wet / floor : 0;
    }
    // Its heat out to the world at its openings (a window glowing, the facade over it, what grows
    // by it catching), its smoke out of them, and the men in it burnt.
    // (at a few of its openings - MOUTH_HEAT of them, hot enough to light the wood and the grass by
    // them: written at every opening of every room, the heat woke the heat pass round every burning
    // building, and a block on fire cost 2 ms a tick more, ?scale=2 seed 11)
    const MOUTH_HEAT = 6, OUT_HEAT = 0.6;
    function roomHeat(b, f, i) {
      // (THREE LAYERS: in the BACK grid - where the buildings and their rooms are - there is nothing by its openings for
      // its heat to light: the wood and the grass are the street's. Written there, it warmed the building's own walls,
      // which hold it, and the back's heat pass worked round every burning building for nothing: 0.47 ms a tick of a
      // burning block's step, none of it lighting anything (its burns 0.001 ms) - PS's split of pw-fire's bench,
      // 12-19. Its openings show the fire as drawn (drawRooms' tongues and glow). PW.ROOM_HEAT_BACK = true writes it)
      if (world.isBackGrid === true && PW.ROOM_HEAT_BACK !== true) return;
      const r = f.g.rooms[i], T = roomTemp(b, f, i) * OUT_HEAT, m = r.mouths, every = Math.max(1, Math.ceil(m.length / 2 / MOUTH_HEAT));
      for (let q = 0; q < m.length; q += 2 * every) {
        const x = b.ox + m[q], y = b.oy + m[q + 1];
        if (x < 1 || y < 2 || x >= W - 1 || y >= H - 1) continue;
        if (PW.heatAt(world, x, y) < T) PW.setHeat(world, x, y, T);
      }
    }
    // (in puffs of PUFF cells - a little cloud at a time; and a building's share of it - a tower
    // with twenty rooms alight pours as much as one with SMOKE_ROOMS, not twenty rooms' worth into
    // the gas: see roomTick)
    const PUFF = 3, SMOKE_ROOMS = 6;
    function roomSmoke(b, f, i, share = 1) {
      const r = f.g.rooms[i], s = f.st[i];
      const rate = (s === ENGULFED ? 1 : s === LIT ? 0.4 : 0.5) * share * R.SMOKE / (K * K) * DT / PUFF;
      let n = Math.floor(rate);
      if ((PW.hash3(b.id * 131 + i, tick, 17) & 1023) / 1024 < rate - n) n += 1;
      for (let k = 0; k < n * PUFF; k += 1) {
        // (a puff's cells round where it comes out: its first, then one beside it, one over it)
        const h = PW.hash3(b.id * 131 + i, tick, Math.floor(k / PUFF) + 5), part = k % PUFF;
        let x, y;
        if (s === LIT) {
          // (lit, the smoke gathers under its ceiling first)
          const q = 3 * (h % (r.runs.length / 3));
          x = b.ox + r.runs[q + 1] + ((h >> 8) % (r.runs[q + 2] - r.runs[q + 1] + 1)); y = b.oy + r.by0 + ((h >> 4) & 1);
        } else if (r.mouths.length && (h & 3) !== 0) {
          const q = 2 * ((h >> 2) % (r.mouths.length / 2));
          x = b.ox + r.mouths[q]; y = b.oy + r.mouths[q + 1];
        } else if (r.top && (h & 1)) {
          // (through the roof from the top storey)
          x = b.ox + r.bx0 + ((h >> 4) % (r.bx1 - r.bx0 + 1)); y = b.body.top - 1;
        } else {
          // (out at its walls under its ceiling - a facade with no openings of its own still pours
          // smoke from its storeys: shut in, a gothic tower's smoke never showed, seed 7)
          x = (h >> 3) & 1 ? b.body.right + 1 : b.body.left - 1; y = b.oy + r.by0 + 1 + ((h >> 5) & 3);
        }
        if (part === 1) x += (h >> 13) & 1 ? 1 : -1; else if (part === 2) y -= 1;
        for (let up = 0; up <= 3; up += 1) {
          const yy = y - up;
          if (x < 1 || yy < 1 || x >= W - 1 || yy >= H - 1) break;
          const id = mat[yy * W + x] & ID_MASK;
          if (id === M.AIR) { PW.set(world, x, yy, M.SMOKE | (2 + ((h >> 12) & 1)) << 6, { quiet: true }); break; }
          if (!open[id]) break;
        }
      }
    }
    // An engulfed room's plume: a smoulder (PW.addSmoulder - a crater's plume, its own budget for
    // many at once) out at its facade under its ceiling - or on the roof over the top storey - for as
    // long as the room will burn. Cells alone, the smoke never showed: a dozen a second off a burning
    // floor, single cells of dark grey against the night, gone in seconds - seed 7's tower.
    // (VENTS of a building's rooms vent a plume at most: every engulfed room of a block its own, ninety
    // of them, filled the effects pool and cost a millisecond a tick to step; six a building left a
    // burning block on the Large world a tenth of a millisecond from its budget, ?scale=2 seed 3)
    const VENTS = 3;
    function vent(b, f, i) {
      if (!PW.addSmoulder) return;
      let venting = 0;
      for (let k = 0; k < f.st.length; k += 1) if (f.vented[k] && (f.st[k] === ENGULFED || f.st[k] === DYING)) venting += 1;
      if (venting >= VENTS) return;
      f.vented[i] = 1;
      const r = f.g.rooms[i], h = PW.hash3(b.id, i, 7);
      // (a top storey's over the whole of it; a storey's out at a side a few metres wide - a crater's
      // plume is a thin stream: a burning building's is a heavier one)
      const secs = Math.max(4, f.fuel[i]) + R.DYING, wide = Math.max(sc(6), Math.min(sc(60), r.bx1 - r.bx0 + 1));
      // (THREE LAYERS: a building behind the street smokes into the street's air - the FRONT, as its
      // debris' dust does: the plume the world's, stepped with its smoulders. On the back grid's own list
      // - made there when the world had none yet - it was never stepped: no plume, the flip's s7)
      const front = world.isBackGrid === true ? Object.getPrototypeOf(world) : world;
      if (r.top) PW.addSmoulder(front, b.ox + ((r.bx0 + r.bx1) >> 1), b.body.top - 1, secs, wide, true);
      else {
        const side = h & 1 ? 1 : -1, x = side > 0 ? b.body.right + sci(2) : b.body.left - sci(2);
        PW.addSmoulder(front, x, b.oy + r.by0 + 1, secs, Math.min(wide, sc(14)), true);
      }
    }
    function roomBurns(b, f, i) {
      const r = f.g.rooms[i], x0 = b.ox + r.bx0, x1 = b.ox + r.bx1, y0 = b.oy + r.by0, y1 = b.oy + r.by1 + 1;
      const dose = DT;
      const at = (u, x, y) => { const lx = Math.round(x) - b.ox, ly = Math.round(y) - b.oy; return lx >= 0 && ly >= 0 && lx < f.g.w && ly < f.g.h && f.g.map[ly * f.g.w + lx] === r.id; };
      // (THREE LAYERS: a room behind the street burns the men inside its building only - t.inside - and
      // tells only them to get out; one passing in front of it in the street is not in it, nor a
      // vehicle - see PW.troops' inside)
      const behind = world.isBackGrid === true;
      for (const t of world.troops || []) if (!t.dead && (!behind || t.inside === b.id) && t.x >= x0 && t.x <= x1 + 1 && t.y >= y0 && t.y <= y1 && at(t, t.x, t.y - 1) && PW.troops && PW.troops.hurt) PW.troops.hurt(world, t, R.HURT_MAN * dose, 'fire');
      if (!behind) for (const m of world.mechs || []) if (!m.dead && m.x >= x0 && m.x <= x1 && m.y >= y0 && m.y <= y1 && at(m, m.x, m.y - 1) && PW.mechs && PW.mechs.hurt) PW.mechs.hurt(world, m, R.HURT_MECH * dose, 'fire');
      if (!behind) for (const t of world.tanks || []) if (!t.dead && t.x >= x0 && t.x <= x1 && t.y >= y0 && t.y <= y1 && at(t, t.x, t.y - 1) && PW.tanks && PW.tanks.hurt) PW.tanks.hurt(world, t, R.HURT_TANK * dose, 'fire');
      // (and the men are told to get out, those by it not to walk in - see PW.troops' dodgeFall)
      if (PW.troops && PW.troops.warnZone && (tick - f.t[i]) % 30 < EVERY) PW.troops.warnZone(world, `fire ${b.id}:${i}`, behind ? { x0: x0 - 1, x1: x1 + 1, y0, y1, inside: b.id } : { x0: x0 - 1, x1: x1 + 1, y0, y1 }, 60);
    }
    // A burning room weakening its building: its ceiling's frame burnt through cell by cell - the slab
    // over it, in the building's own cells - at WEAKEN_SHARE of its span over the fire's life after
    // WEAKEN_AFTER s; the structure told (at most once in WEAK_TELL ticks a building), and it judges the storeys
    // over it. (f.wk: the cells owed; f.burnt: those gone, the room's)
    const weakTold = new Map(), WEAK_TELL = 360, WEAK_EVERY = 15;   // (ticks between its tellings, a building: the structure's look is the cost; heat ticks between a room's burnings through)
    function weaken(b, f, i) {
      const r = f.g.rooms[i], c = f.canvas, runs = r.runs, n = runs.length / 3;
      if (!c || !c.mat || !n) return;
      // (what is still to go - WEAKEN_SHARE of the room's own cells: its back wall, that carries the
      // storeys over it, as the structure counts it, and the slab over it - spread over the fuel it has left)
      const target = R.WEAKEN_SHARE * r.cells;
      f.wk[i] += Math.max(0, target - f.burnt[i]) / Math.max(2, f.fuel[i]) * DT * WEAK_EVERY;
      let gone = 0;
      for (; f.wk[i] >= 1 && f.burnt[i] < target; f.wk[i] -= 1) {
        // (a cell of it by the hash of its count: a scatter through it - the slab over it in one go of four)
        const h = PW.hash3(b.id, i, f.burnt[i] + 1) >>> 0, q = 3 * (h % n);
        f.burnt[i] += 1;
        const lx = runs[q + 1] + ((h >>> 12) % (runs[q + 2] - runs[q + 1] + 1)), ly = (h & 3) === 0 && r.by0 > 0 ? r.by0 - 1 : runs[q];
        const wx = b.ox + lx, wy = b.oy + ly;
        if (wx < 1 || wy < 1 || wx >= W - 1 || wy >= H - 1 || PW.getOwner(world, wx, wy) !== b.id) continue;
        const id = mat[wy * W + wx] & ID_MASK;
        if (!open[id]) PW.set(world, wx, wy, M.AIR, { quiet: true });
        else if (!PW.getLayer(world, 'back', wx, wy)) continue;
        PW.setLayer(world, 'back', wx, wy, 0);
        PW.setOwner(world, wx, wy, 0);
        for (const [nx, ny] of [[wx - 1, wy], [wx + 1, wy], [wx, wy - 1], [wx, wy + 1]]) { const back = PW.getLayer(world, 'back', nx, ny); if (back) PW.setLayer(world, 'back', nx, ny, scorched(back, 0.6)); }
        gone += 1;
        stats.frameBurnt = (stats.frameBurnt || 0) + 1;
      }
      if (gone && world.onDamage && tick - (weakTold.get(b.id) ?? -1e9) >= WEAK_TELL) { weakTold.set(b.id, tick); world.onDamage(b.id); }
    }
    // (burnt out: its walls and what was in it blackened - its back wall's paint)
    function charRoom(b, f, i) {
      const r = f.g.rooms[i];
      for (let q = 0; q < r.runs.length; q += 3) for (let x = r.runs[q + 1]; x <= r.runs[q + 2]; x += 1) {
        const wx = b.ox + x, wy = b.oy + r.runs[q];
        const back = PW.getLayer(world, 'back', wx, wy);
        if (back) PW.setLayer(world, 'back', wx, wy, scorched(back, 0.55));
      }
    }
    // (the rooms of the buildings by an engulfed room's openings, across a gap of a few metres)
    function acrossOf(b, f, i) {
      const out = [], r = f.g.rooms[i];
      for (const o of world.buildings) {
        if (!o || o === b || !o.body || o.body.right < b.ox + r.bx0 - R.GAP || o.body.left > b.ox + r.bx1 + R.GAP) continue;
        const g = fireOf(o);
        if (!g) continue;
        for (let q = 0; q < r.mouths.length; q += 2) {
          const mx = b.ox + r.mouths[q], my = b.oy + r.mouths[q + 1];
          for (let d = -R.GAP; d <= R.GAP; d += 1) {
            const lx = mx + d - o.ox, ly = my - o.oy;
            if (lx < 0 || ly < 0 || lx >= g.g.w || ly >= g.g.h) continue;
            const j = g.g.map[ly * g.g.w + lx];
            if (j && !out.some((p) => p[0] === o.id && p[1] === j - 1)) out.push([o.id, j - 1]);
          }
        }
      }
      return out;
    }
    // A lit room's fire growing across it: from each column alight to the next, at a pace that fills
    // the room lit at its middle in its ENGULF time - twice as fast a while after another hit - and
    // with the wind: downwind faster, into it slower (the user's 12-17: fires blown by the wind)
    const WIND_FULL = sc(20), WIND_LEAN = 0.6;
    function grow(b, f, i) {
      const c = f.cols[i];
      if (!c) return;
      const n = c.length, rate = n / (2 * R.ENGULF * spreadOf(b)) * (f.boost[i] > tick ? 2 : 1);
      const w = Math.max(-1, Math.min(1, (world.wind || 0) / WIND_FULL));
      f.gl[i] += rate * (1 - WIND_LEAN * w) * DT;
      f.gr[i] += rate * (1 + WIND_LEAN * w) * DT;
      for (; f.gl[i] >= 1; f.gl[i] -= 1) {
        for (let x = 0; x < n - 1; x += 1) if (!c[x] && c[x + 1] === 1) c[x] = 2;
        for (let x = 0; x < n; x += 1) if (c[x] === 2) c[x] = 1;
      }
      for (; f.gr[i] >= 1; f.gr[i] -= 1) {
        for (let x = n - 1; x > 0; x -= 1) if (!c[x] && c[x - 1] === 1) c[x] = 2;
        for (let x = 0; x < n; x += 1) if (c[x] === 2) c[x] = 1;
      }
    }
    function roomTick() {
      if (!roomFire.size) return;
      for (const id of [...roomFire]) {
        const b = recordOf(id), f = b && b.body ? fireOf(b) : null;
        if (!f) { fires.delete(id); roomFire.delete(id); continue; }
        let keep = false, alight = 0, hot = 0;
        // (anyone in or by the building at all - its rooms' burning of men looked for only then: each
        // engulfed room went through every man, mech and tank in the world each heat tick)
        const L0 = b.body.left - 2, L1 = b.body.right + 2, T0 = b.body.top - 2, T1 = b.ground + 2;
        const near = (list) => (list || []).some((u) => !u.dead && u.x >= L0 && u.x <= L1 && u.y >= T0 && u.y <= T1);
        const anyone = near(world.troops) || near(world.mechs) || near(world.tanks);
        for (let i = 0; i < f.st.length; i += 1) if (f.st[i] === ENGULFED || f.st[i] === DYING) hot += 1;
        const share = hot > SMOKE_ROOMS ? SMOKE_ROOMS / hot : 1;
        for (let i = 0; i < f.st.length; i += 1) {
          const s = f.st[i];
          if (s === NONE) {
            if (f.pts[i] > 0) { if (ptsNow(f, i) < 0.01) f.pts[i] = 0; else keep = true; }
            continue;
          }
          if (s === BURNT) {
            // (burnt out till its building stands whole again a while: the crews have mended it)
            if ((b.health ?? 1) >= 0.999 && tick - f.t[i] > ticksOf(R.RELIGHT)) { f.st[i] = NONE; f.t[i] = tick; } else keep = true;
            continue;
          }
          keep = true;
          // (ruined, its rooms go out; filled in or blown away, or under water, a room's fire is out)
          if (b.ruined) { f.st[i] = BURNT; f.t[i] = tick; continue; }
          // (water on its floor looked for every half second - its floor rows only: a dousing runs off
          // out of its door in a second or two, and looked for every two seconds it had gone, the fire
          // burning on - the Large world on its plates, ?scale=2 seed 3; how much of it stands, as before)
          if ((tick + i * 7) % 32 < EVERY && roomWet(b, f, i) >= 0.1) { f.st[i] = NONE; f.pts[i] = 0; f.t[i] = tick; continue; }
          if ((tick + i * 7) % 120 < EVERY) {
            const st = roomState(b, f, i);
            if (st.wet >= 0.1) { f.st[i] = NONE; f.pts[i] = 0; f.t[i] = tick; continue; }
            if (st.standing < 0.5) { f.st[i] = BURNT; f.t[i] = tick; continue; }
          }
          const age = tick - f.t[i];
          // (lit: its fire growing out across the room from where it caught - engulfed at its time, as
          // before: engulfed as soon as it filled the room, a small room's fire went on through the building
          // faster, a fifth more rooms ablaze in the cost bench's while)
          if (s === LIT) grow(b, f, i);
          if (s === LIT && age >= ticksOf(R.ENGULF * spreadOf(b))) { f.st[i] = ENGULFED; f.t[i] = tick; vent(b, f, i); }
          else if (s === ENGULFED) {
            f.fuel[i] -= DT;
            const fast = f.boost[i] > tick ? 0.5 : 1;
            for (const l of f.g.rooms[i].links) {
              const up = l.kind === 'up' && byShaft(b, f, i) && byShaft(b, f, l.to) ? R.SHAFT_UP : R.UP;
              const delay = ticksOf((l.kind === 'next' ? R.NEXT : l.kind === 'up' ? up : R.DOWN) * fast * spreadOf(b));
              if (age >= delay && f.st[l.to] === NONE) lightRoom(b, f, l.to, b.ox + f.g.rooms[l.to].bx0 + ((f.g.rooms[l.to].bx1 - f.g.rooms[l.to].bx0) >> 1));
            }
            if (age >= ticksOf(R.ACROSS * fast * spreadOf(b))) {
              if (!f.across[i]) f.across[i] = acrossOf(b, f, i);
              for (const [oid, j] of f.across[i]) { const o = recordOf(oid), g = o && fireOf(o); if (g && j < g.st.length && g.st[j] === NONE && !o.ruined) lightRoom(o, g, j); }
            }
            if (age >= ticksOf(R.WEAKEN_AFTER) && ((tick / EVERY + i) | 0) % WEAK_EVERY === 0) weaken(b, f, i);
            if (f.fuel[i] <= 0) { f.st[i] = DYING; f.t[i] = tick; }
          } else if (s === DYING && age >= ticksOf(R.DYING)) { f.st[i] = BURNT; f.t[i] = tick; charRoom(b, f, i); continue; }
          const now = f.st[i];
          if (now === LIT || now === ENGULFED || now === DYING) {
            alight += now === DYING ? 0 : 1;
            roomHeat(b, f, i);
            roomSmoke(b, f, i, share);
            if (now === ENGULFED && anyone) roomBurns(b, f, i);
          }
        }
        if (alight) world.fireByOwner.set(id, (world.fireByOwner.get(id) || 0) + alight);
        if (!keep) roomFire.delete(id);
      }
      let lit = 0, engulfed = 0;
      for (const id of roomFire) { const f = fires.get(id); if (f) for (const s of f.st) { if (s === LIT) lit += 1; else if (s === ENGULFED) engulfed += 1; } }
      stats.roomsAlight = lit + engulfed; stats.roomsEngulfed = engulfed;
    }

    function step(dtTicks = 1) {
      const started = performance.now();
      // (item 15, the user's 2026-12-10: a wire is a line of conducting pixels inside heat-resistant
      // ones - under PW.PIPE_WAVE a supply line's casing and jacket, M.PIPE, insulate: wood's 0.04 or
      // less, PIPE_INSULATED; the heat goes along the bore's air inside it. Off, steel's 0.24, as before)
      pipeConduct(!!PW.PIPE_WAVE);
      for (let k = 0; k < dtTicks; k += 1) {
        tick += 1;
        heatTick(tick % EVERY);
        if (tick % EVERY === 0) { burnTick(); roomTick(); }
      }
      stats.ms = performance.now() - started;
      return stats;
    }

    // ---- Flames overlay -------------------------------------------------------------------------------
    const FLAME_COLORS = ['rgba(255,244,190,0.95)', 'rgba(255,200,80,0.92)', 'rgba(244,128,36,0.88)', 'rgba(196,64,24,0.8)'];
    // (the detail ladder's knob - the user's order, 2026-12-01; turned by the governor, built after
    // the game is done: hot cells' glow drawn or not. Drawing only - the heat is the same)
    const detail = { glow: true };
    // A room's fire as drawn (drawing only: the fire is its state): the room lit up within by it, and
    // its flames - lit, growing out from where it caught; engulfed, low along its floor, white and
    // yellow at their roots, orange and red at their tips, flickering; tongues out of its openings
    // licking up the facade, and over the roof from the top storey; dying down, fewer and lower. A
    // few rectangles a row and a tongue: not a cell at a time.
    // (the user's, 2026-12-09: the fire seen at its windows and over its roofline - the room lit up within
    // and low flames on its floor, not flames floor to ceiling filling every storey: a facade ablaze
    // was too much. ROOM_GLOW 0.22 -> 0.14; its floor's flames a third of the room, not seven tenths;
    // no fire rolling under its ceiling; its openings' tongues the flames it shows)
    const ROOM_GLOW = 'rgba(255,120,40,0.14)', FLOOR_FLAME = 0.32;
    // THE LOOK (the user's 12-18: fire is the game's own pixels, as a tree burns - not drawn flames over it):
    // a room's fire shows as burning cells do - a tongue a cell wide over each cell alight, one to a few
    // cells high, white-yellow at its root, orange, red at its tip, flickering a cell this way and that -
    // over each column of its floor its fire has reached, at its openings, and over the roof from the top
    // storey. Each tongue goes up through the building's air only: a slab or a wall over it stops it. It
    // sways with the wind, and lies over away from a blast a moment (f.blow) and low; sparks rise off an
    // engulfed room a pixel at a time. Drawing only: the fire is its state.
    const LEAN_WIND = 0.35, LEAN_BLOW = 0.9;
    // (THE FLAMES' FRAME: drawn a cell at a time, a burning block's tongues were a few thousand rects a frame,
    // each walked and hashed anew sixty times a second - a millisecond a frame to draw, pw-fire's bench, s7/s3/s11
    // 12-19. They change twelve times a second (`frame`): walked once a flame frame, over the view and half a view
    // round it, into one image a pixel a cell, and that image laid over the world each frame - one drawImage; the
    // room glows and the sparks, a few, as before. A cell over which two tongues lie takes the later's colour, as
    // the rects' later fill lay over the earlier. PW.FLAME_IMAGE = false draws the rects as before)
    const FLAME_RGBA = FLAME_COLORS.map((s) => { const v = s.match(/[\d.]+/g).map(Number); return PW.abgr(v[0], v[1], v[2], Math.round(v[3] * 255)); });
    const flame = { frame: -1, rx0: 0, ry0: 0, rx1: -1, ry1: -1, x0: 0, y0: 0, w: 0, h: 0, canvas: null, ctx: null, image: null, px: null, cw: 0, ch: 0, any: false, glows: [], sparks: [], wind: 0, groups: [[], [], [], []] };
    // (the rooms' fire over the box (vx0, vy0) - (vx1, vy1): each tongue's cells to emit(shade, x, y), each room's
    // glow to glows, each spark's seed to sparks)
    function walkRooms(vx0, vy0, vx1, vy1, frame, emit, glows, sparks) {
      const wind = Math.max(-1, Math.min(1, (world.wind || 0) / WIND_FULL)) * LEAN_WIND;
      const openAt = (x, y) => x >= 0 && y >= 0 && x < W && y < H && !!open[mat[y * W + x] & ID_MASK];
      // (a tongue over the cell (x, base - 1): up to `tall` cells, through air only, leaning `lean` a cell
      // for each 1 / lean of its height)
      const tongue = (x, base, tall, lean, h) => {
        const top = Math.max(1, Math.round(tall));
        let px = x;
        for (let k = 0; k < top; k += 1) {
          const fy = base - 1 - k;
          const sway = k > 0 && (h >> (3 + (k & 7)) & 1) ? ((h >> 11 & 1) ? 1 : -1) : 0;
          const fx = Math.round(x + lean * k) + sway;
          if (!openAt(fx, fy)) break;
          if (fy < vy0 || fy > vy1 || fx < vx0 || fx > vx1) { px = fx; continue; }
          emit(Math.min(3, Math.floor((k / top) * 4 + ((h >> (16 + (k & 3))) & 1) * 0.6)), fx, fy);
          px = fx;
        }
        return px;
      };
      for (const id of roomFire) {
        const b = recordOf(id), f = fires.get(id);
        if (!b || !f || b.fire !== f || !b.body || b.body.right < vx0 || b.body.left > vx1) continue;
        // (a blast by it a moment ago: its flames knocked over away from it, and low)
        const bl = f.blow && tick - f.blow.at < BLOW_T ? f.blow : null, bk = bl ? bl.k * (1 - (tick - bl.at) / BLOW_T) : 0;
        const low = 1 - 0.55 * bk;
        for (let i = 0; i < f.st.length; i += 1) {
          const s = f.st[i];
          if (s !== LIT && s !== ENGULFED && s !== DYING) continue;
          const r = f.g.rooms[i], x0 = b.ox + r.bx0, x1 = b.ox + r.bx1, y0 = b.oy + r.by0, y1 = b.oy + r.by1;
          if (x1 < vx0 || x0 > vx1 || y1 < vy0 - sc(60) || y0 > vy1) continue;
          const age = tick - f.t[i], tall = r.by1 - r.by0 + 1;
          const p = s === LIT ? Math.min(1, age / ticksOf(R.ENGULF * spreadOf(b))) : s === DYING ? Math.max(0, 1 - age / ticksOf(R.DYING)) : 1;
          glows.push(x0, y0, x1 - x0 + 1, tall, p);
          const leanAt = (x) => wind + (bl ? Math.sign(x - bl.x || 1) * LEAN_BLOW * bk : 0);
          // (over every column of its floor its fire has reached - lit, only where it stands across the
          // room, see grow - FLOOR_FLAME of the room high at most, engulfed)
          const cols = s === LIT ? f.cols[i] : null, alightAt = (x) => !cols || !!cols[x - b.ox - r.bx0];
          const fl0 = b.oy + r.by1;
          const most = tall * FLOOR_FLAME * (s === LIT ? 0.35 + 0.65 * p : s === DYING ? p : 1) * low;
          for (let q = 0; q < r.runs.length; q += 3) {
            if (b.oy + r.runs[q] !== fl0) continue;   // (its floor row's runs)
            const a = b.ox + r.runs[q + 1], e = b.ox + r.runs[q + 2];
            for (let x = Math.max(a, Math.floor(vx0)); x <= Math.min(e, Math.ceil(vx1)); x += 1) {
              if (!alightAt(x)) continue;
              const h = PW.hash3(x, fl0, frame + (x & 3));
              tongue(x, fl0 + 1, most * (0.35 + (h & 255) / 255 * 0.85), leanAt(x), h);
            }
          }
          if (s === LIT && p < 0.6) continue;
          // (at its openings: out of its windows and doors, licking up the facade)
          const m = r.mouths, every = Math.max(1, Math.ceil(m.length / 2 / 8));
          const lick = tall * R.TONGUE * p * low;
          for (let q = 0; q < m.length; q += 2 * every) {
            const mx = b.ox + m[q], my = b.oy + m[q + 1], h = PW.hash3(mx, my, frame);
            if (cols && !alightAt(Math.max(b.ox + r.bx0, Math.min(b.ox + r.bx1, mx)))) continue;
            for (let d = -1; d <= 1; d += 1) {
              const hh = PW.hash3(mx + d, my, frame + 7);
              const tip = tongue(mx + d, my + 1, lick * (0.4 + (hh & 255) / 255 * 0.6) * (d ? 0.6 : 1), leanAt(mx), hh);
              if (s === ENGULFED && d === 0 && (h & 15) === 0) sparks.push(tip, my - lick, h);
            }
          }
          // (and over the roof from the top storey)
          if (s === ENGULFED && r.top) {
            const roofY = b.body.top, over = tall * R.ROOF * low;
            for (let x = Math.max(x0, Math.floor(vx0)); x <= Math.min(x1, Math.ceil(vx1)); x += 1) {
              const h = PW.hash3(x, roofY, frame + (x & 3));
              tongue(x, roofY, over * (0.3 + (h & 255) / 255 * 0.7), leanAt(x), h);
              if ((h & 31) === 0) sparks.push(x, roofY - over, h);
            }
          }
        }
      }
      return wind;
    }
    // (the glows, the sparks and the four shades' cells - in the screen's pixels - drawn)
    function drawGlowsSparks(ctx, camera, z, size, time, glows, sparks, wind, groups) {
      if (glows.length) {
        ctx.fillStyle = ROOM_GLOW;
        for (let k = 0; k < glows.length; k += 5) { ctx.globalAlpha = Math.min(1, 0.4 + glows[k + 4]); ctx.fillRect(Math.round((glows[k] - camera.x) * z), Math.round((glows[k + 1] - camera.y) * z), Math.round(glows[k + 2] * z), Math.round(glows[k + 3] * z)); }
        ctx.globalAlpha = 1;
      }
      // (sparks: a pixel each, rising and carried with the wind)
      for (let k = 0; k < sparks.length; k += 3) {
        const h = sparks[k + 2], rise = ((time * 10 + (h & 63)) % 12);
        groups[(h >> 6) & 1 ? 1 : 2].push(Math.round((sparks[k] + wind * rise * 2 - camera.x) * z), Math.round((sparks[k + 1] - rise - camera.y) * z));
      }
      for (let g = 0; g < 4; g += 1) {
        const list = groups[g];
        if (!list.length) continue;
        ctx.fillStyle = FLAME_COLORS[g];
        ctx.beginPath();
        for (let k = 0; k < list.length; k += 2) ctx.rect(list[k], list[k + 1], size, size);
        ctx.fill();
        list.length = 0;
      }
    }
    function drawRooms(renderer, time) {
      if (!roomFire.size) return;
      const { ctx, camera, view } = renderer;
      const z = camera.zoom, size = Math.max(1, Math.round(z));
      const vx0 = camera.x - 4, vy0 = camera.y - 4, vx1 = camera.x + view.width / z + 4, vy1 = camera.y + view.height / z + 4;
      // (the back grid's fire is drawn with no time - pw-layers: the clock's, then)
      if (!Number.isFinite(time)) time = (typeof performance !== 'undefined' ? performance.now() : 0) / 1000;
      const frame = Math.floor(time * 12);
      if (PW.FLAME_IMAGE === false || typeof document === 'undefined') {
        const groups = [[], [], [], []], sparks = [], glows = [];
        const wind = walkRooms(vx0, vy0, vx1, vy1, frame, (g, fx, fy) => groups[g].push(Math.round((fx - camera.x) * z), Math.round((fy - camera.y) * z)), glows, sparks);
        drawGlowsSparks(ctx, camera, z, size, time, glows, sparks, wind, groups);
        return;
      }
      // (walked again on a new flame frame, or the view gone past what was walked)
      if (flame.frame !== frame || vx0 < flame.rx0 || vy0 < flame.ry0 || vx1 > flame.rx1 || vy1 > flame.ry1) {
        const mx = (vx1 - vx0) / 2, my = (vy1 - vy0) / 2;
        flame.rx0 = vx0 - mx; flame.ry0 = vy0 - my; flame.rx1 = vx1 + mx; flame.ry1 = vy1 + my;
        flame.frame = frame;
        const cells = flame.groups;
        for (const l of cells) l.length = 0;
        flame.glows.length = 0; flame.sparks.length = 0;
        let ax = Infinity, ay = Infinity, bx = -Infinity, by = -Infinity;
        flame.wind = walkRooms(flame.rx0, flame.ry0, flame.rx1, flame.ry1, frame, (g, fx, fy) => {
          cells[g].push(fx, fy);
          if (fx < ax) ax = fx;
          if (fx > bx) bx = fx;
          if (fy < ay) ay = fy;
          if (fy > by) by = fy;
        }, flame.glows, flame.sparks);
        flame.any = bx >= ax;
        if (flame.any) {
          const w = bx - ax + 1, h = by - ay + 1;
          if (!flame.canvas || w > flame.cw || h > flame.ch) {
            flame.cw = Math.max(w, flame.cw); flame.ch = Math.max(h, flame.ch);
            flame.canvas = document.createElement('canvas'); flame.canvas.width = flame.cw; flame.canvas.height = flame.ch;
            flame.ctx = flame.canvas.getContext('2d');
            flame.image = flame.ctx.createImageData(flame.cw, flame.ch); flame.px = new Uint32Array(flame.image.data.buffer);
          }
          const px = flame.px, cw = flame.cw;
          for (let y = 0; y < h; y += 1) px.fill(0, y * cw, y * cw + w);
          for (let g = 0; g < 4; g += 1) { const l = cells[g], c = FLAME_RGBA[g]; for (let k = 0; k < l.length; k += 2) px[(l[k + 1] - ay) * cw + l[k] - ax] = c; }
          flame.ctx.putImageData(flame.image, 0, 0, 0, 0, w, h);
          flame.x0 = ax; flame.y0 = ay; flame.w = w; flame.h = h;
        }
      }
      const groups = flame.drawGroups || (flame.drawGroups = [[], [], [], []]);
      // (the room glows under the flames, as before; then the flames' image; then the sparks over them)
      drawGlowsSparks(ctx, camera, z, size, time, flame.glows, [], flame.wind, groups);
      if (flame.any) {
        ctx.save(); ctx.imageSmoothingEnabled = false;
        ctx.drawImage(flame.canvas, 0, 0, flame.w, flame.h, Math.round((flame.x0 - camera.x) * z), Math.round((flame.y0 - camera.y) * z), Math.round(flame.w * z), Math.round(flame.h * z));
        ctx.restore();
      }
      drawGlowsSparks(ctx, camera, z, size, time, [], flame.sparks, flame.wind, groups);
    }
    function draw(renderer, time) {
      if (detail.glow) glow(renderer);
      drawRooms(renderer, time);
      if (!burning.size) return;
      const { ctx, camera, view } = renderer;
      const z = camera.zoom, size = Math.max(1, Math.round(z));
      const x0 = camera.x - 2, y0 = camera.y - 8, x1 = camera.x + view.width / z + 2, y1 = camera.y + view.height / z + 2;
      const frame = Math.floor(time * 12);
      const groups = [[], [], [], []];
      for (const [i, b] of burning) {
        const x = i % W, y = (i / W) | 0;
        if (x < x0 || x > x1 || y < y0 || y > y1) continue;
        const h = PW.hash3(x, y, frame);
        // A tongue of flame rising from the cell: hottest at its base.
        const tall = b.deco ? 1 + (h & 1) : 1 + (h & 3);
        for (let k = 0; k <= tall; k += 1) {
          const fy = (b.deco ? y : y - 1) - k;
          const sway = k > 1 && (h >> (4 + k) & 1) ? ((h >> 8 & 1) ? 1 : -1) : 0;
          const shade = Math.min(3, k + (h >> 12 & 1));
          groups[shade].push(Math.round((x + sway - camera.x) * z), Math.round((fy - camera.y) * z));
        }
      }
      for (let g = 0; g < 4; g += 1) {
        const list = groups[g];
        if (!list.length) continue;
        ctx.fillStyle = FLAME_COLORS[g];
        ctx.beginPath();
        for (let k = 0; k < list.length; k += 2) ctx.rect(list[k], list[k + 1], size, size);
        ctx.fill();
      }
    }

    // ---- Glow ---------------------------------------------------------------------------------------
    // Heat is a property of each cell and tints it (see PW.glowAt): every cell hot enough - rock,
    // metal, rubble, smoke and dust in the hot air over a fire or a blast - glows into the heat's
    // colour, cell by cell, as hot as that cell is (the heat passing from cell to cell as it
    // conducts: see heatTick), and goes back to its own colour as it cools. Liquids do not glow:
    // they boil away first, and hot air itself is clear. Each hot chunk's tints are an image, one
    // pixel to a cell, made again each heat tick: each pixel the tint's colour at the tint's
    // strength, laid over its cell - so the cell's own colour shows through it.
    const GLOW_FROM = PW.GLOW_FROM, glowAt = PW.glowAt, phaseOf = PW.mat.phase;
    const glowImages = new Map();   // chunk -> { canvas, ctx, made (heat tick), w, h, lx, ly, any }
    function glowImage(c, T) {
      const r = rects.has(c) ? rects.get(c).box : null;
      let e = glowImages.get(c);
      const made = Math.floor(tick / EVERY);
      if (e && e.made === made) return e;
      if (!e) {
        const canvas = document.createElement('canvas');
        canvas.width = CHUNK; canvas.height = CHUNK;
        e = { canvas, ctx: canvas.getContext('2d'), made: -1, image: null, px: null, lx: 0, ly: 0, w: 0, h: 0, any: false };
        e.image = e.ctx.createImageData(CHUNK, CHUNK); e.px = new Uint32Array(e.image.data.buffer);
        glowImages.set(c, e);
      }
      e.made = made; e.any = false;
      if (!r || r[2] < r[0]) return e;
      const lx0 = Math.max(0, r[0] - 1), ly0 = Math.max(0, r[1] - 1), lx1 = Math.min(CHUNK - 1, r[2] + 1), ly1 = Math.min(CHUNK - 1, r[3] + 1);
      const w = lx1 - lx0 + 1, h = ly1 - ly0 + 1, px = e.px;
      const cx = (c % chunksX) << CHUNK_SHIFT, cy = ((c / chunksX) | 0) << CHUNK_SHIFT;
      for (let ly = 0; ly < h; ly += 1) {
        const row = (cy + ly0 + ly) * W + cx + lx0, trow = (ly0 + ly) << CHUNK_SHIFT;
        for (let lx = 0; lx < w; lx += 1) {
          const t = T[trow + lx0 + lx];
          let v = 0;
          if (t > GLOW_FROM) {
            const id = mat[row + lx] & ID_MASK;
            if (id !== M.AIR && phaseOf[id] !== PW.PHASE.LIQUID) { v = glowAt(t); e.any = true; }
          }
          px[ly * CHUNK + lx] = v;
        }
      }
      e.lx = lx0; e.ly = ly0; e.w = w; e.h = h;
      if (e.any) e.ctx.putImageData(e.image, 0, 0, 0, 0, w, h);
      return e;
    }
    function glow(renderer) {
      const list = world.heatList;
      if (!list.length) { if (glowImages.size) glowImages.clear(); return; }
      const { ctx, camera, view } = renderer, z = camera.zoom;
      const vx0 = camera.x, vy0 = camera.y, vx1 = vx0 + view.width / z, vy1 = vy0 + view.height / z;
      let drew = false;
      for (const c of list) {
        const T = world.heat[c];
        if (!T) continue;
        const cx = (c % chunksX) << CHUNK_SHIFT, cy = ((c / chunksX) | 0) << CHUNK_SHIFT;
        if (cx > vx1 || cy > vy1 || cx + CHUNK < vx0 || cy + CHUNK < vy0) continue;
        const e = glowImage(c, T);
        if (!e.any) continue;
        if (!drew) { ctx.save(); ctx.imageSmoothingEnabled = false; drew = true; }
        ctx.drawImage(e.canvas, 0, 0, e.w, e.h, Math.round((cx + e.lx - vx0) * z), Math.round((cy + e.ly - vy0) * z), Math.round(e.w * z), Math.round(e.h * z));
      }
      if (drew) ctx.restore();
      // (images of chunks no longer hot are let go)
      if (glowImages.size > list.length + 16) for (const c of glowImages.keys()) if (!world.heat[c]) glowImages.delete(c);
    }

    // Heat a disc (used by blasts, flame tools and later weapons): `peak` °C at the centre.
    function heatDisc(cx, cy, radius, peak) {
      const r2 = radius * radius;
      for (let y = Math.floor(cy - radius); y <= cy + radius; y += 1) {
        for (let x = Math.floor(cx - radius); x <= cx + radius; x += 1) {
          const d2 = (x - cx) * (x - cx) + (y - cy) * (y - cy);
          if (d2 > r2) continue;
          const t = AMBIENT + (peak - AMBIENT) * Math.pow(1 - Math.sqrt(d2) / radius, 1.5);
          if (t > PW.heatAt(world, x, y)) PW.setHeat(world, x, y, t);
        }
      }
    }

    // (the room fires' own: roomsHit for a blast's - see PW.explode; light, a room lit by hand - the
    // labs and the tests; rooms, a building's rooms as its fire sees them)
    // (a building is asked of by its record now - a record held from before a level-up is the
    // building's old one)
    const now = (b) => (b && recordOf(b.id)) || b;
    const rooms = {
      hit: roomsHit,
      blast: roomsBlast,
      light: (b, i, x) => { const c = now(b), f = fireOf(c); if (f && i >= 0 && i < f.st.length) lightRoom(c, f, i, x); return !!f; },
      of: (b) => fireOf(now(b)),
      active: roomFire, R,
    };
    return { step, draw, stats, heatDisc, igniteCell, extinguish, burning, EVERY, detail, rooms };
  }

  PW.createHeat = createHeat;
  // (whether a building is on fire - a room of it lit or engulfed: WGM's work gate asks it - no
  // repair, no building while it burns, Q17)
  PW.fire = {
    burning: (b) => { const f = b && b.fire; if (!f) return false; for (let i = 0; i < f.st.length; i += 1) if (f.st[i] === 1 || f.st[i] === 2) return true; return false; },
  };
})();
