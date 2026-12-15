'use strict';
// Stamping building canvases into the world, and a flat gallery world for inspecting buildings.
(function () {
  const PW = window.PW;
  const { M } = PW;

  // Write a building canvas into the world with its ground row on world row `groundY`.
  // Cells with a back colour are open space (interiors above ground, the bunker pit and the core
  // vaults below it), so any terrain there is carved out; other cells below the ground keep their
  // soil unless the building has structure there (a vault's armour). Every written cell gets the
  // owner id.
  function stampBuilding(world, canvas, worldX, groundY, options = {}) {
    const ox = Math.round(worldX), oy = Math.round(groundY - canvas.ground);
    const { width, height } = canvas;
    const owner = options.owner || 0;
    const quiet = { quiet: true, keepPaint: true };
    // Three layers, stage 1 (flags=BACK_GRID): the building's every cell goes to the BACK GRID -
    // the grid is world-shaped (pw-layers), so the same writes land there and the MIDDLE's terrain
    // is never touched (the user's rule: buildings never alter terrain; they stand on it). Off,
    // g IS the world and nothing changes. options.grid overrides (the gallery, a lab).
    const g = options.grid || (PW.BACK_GRID && PW.layers ? PW.layers.ensure(world) : world);
    // (the grid's own roll of the buildings it holds - PS's structure judges each building on
    // ONE grid: the back's takes these, the world's leaves them to it)
    if (g.isBackGrid && owner) (g.held || (g.held = new Set())).add(owner);
    // (R2a: inside a building only WALLS and SLABS bar a man - the drawn stairs, ornaments, props
    // and devices PASS. Marked here with FLAG.PASS for PS's blocksIn; glass stays a barrier till shot.)
    const ROLE = PW.buildingKit && PW.buildingKit.ROLE;
    const passRole = g.isBackGrid && PW.FLAG.PASS && ROLE ? new Set([ROLE.STAIR, ROLE.ORNAMENT, ROLE.PROP, ROLE.DEVICE]) : null;
    // (the standing neighbours' doorways, within this stamp's span: no other record's door may
    // be filled by this canvas's matter)
    // (a PLATE'S deck is the ground a door opens onto, never matter in its way: a hangar's door box,
    // read against the deck being laid, cut a 13-wide hole through it - s3's plate #133 under military
    // #132, a pit the tanks stood at 'no room' (WGM, from PS's tank-stops probe, 12-15))
    const neighbourDoors = [];
    if (world.buildings && !options.ignoreDoors) for (const b of world.buildings) {
      if (!b || !b.doors || b.dismantled || (owner && b.id === owner)) continue;
      for (const d of b.doors) if (d.x + 8 >= ox && d.x - 8 <= ox + width) neighbourDoors.push({ x0: d.x - 6, x1: d.x + 6, top: d.top, bottom: d.bottom });
    }
    for (let y = 0; y < height; y += 1) {
      const wy = oy + y;
      if (wy < 0 || wy >= world.height) continue;
      for (let x = 0; x < width; x += 1) {
        const wx = ox + x;
        if (wx < 0 || wx >= world.width) continue;
        const i = y * width + x;
        const mat = canvas.mat[i];
        const any = mat || canvas.back[i] || canvas.deco[i];
        if (!any) continue;
        if (mat) {
          // (a canvas's solid cells never land in a NEIGHBOUR'S doorway: the compact towns pack
          // tighter, and one tower's drawn sandbags filled the door of the next - its back and
          // deco may pass, matter may not)
          if (neighbourDoors.length) {
            let blocked = false;
            for (let k = 0; k < neighbourDoors.length; k += 1) { const d = neighbourDoors[k]; if (wx >= d.x0 && wx <= d.x1 && wy >= d.top && wy <= d.bottom) { blocked = true; break; } }
            if (blocked) continue;
          }
          PW.set(g, wx, wy, mat, quiet);
          PW.setLayer(g, 'paint', wx, wy, canvas.paint[i]);
        } else if (canvas.back[i]) {
          const current = g.mat[wy * g.width + wx] & 63;
          if (current !== M.AIR && current !== M.WATER) PW.set(g, wx, wy, M.AIR, quiet);
        }
        if (canvas.back[i]) PW.setLayer(g, 'back', wx, wy, canvas.back[i]);
        // Building deco replaces wild deco (grass) in the same cell.
        if (canvas.deco[i] || mat) PW.setLayer(g, 'deco', wx, wy, canvas.deco[i]);
        if (owner) PW.setOwner(g, wx, wy, owner);
        if (passRole && mat && passRole.has(canvas.role[i])) PW.setFlag(g, wx, wy, PW.FLAG.PASS);
      }
    }
    // Grated drain spans (N64): the cells are solid roof - and any coping or ridge course the
    // style lays over them - flagged so water passes through; open air in the span is skipped.
    for (const h of canvas.hatches || []) {
      for (let y = Math.max(0, h.y0); y <= Math.min(height - 1, h.y1); y += 1) {
        const wy = oy + y;
        if (wy < 0 || wy >= world.height) continue;
        for (let x = h.x0; x <= h.x1; x += 1) {
          const wx = ox + x;
          if (wx >= 0 && wx < world.width && canvas.mat[y * width + x]) PW.setFlag(g, wx, wy, PW.FLAG.HATCH);
        }
      }
    }
    // N121: the canvas's ladders (the gate hall's up to its first floor) are climbable in the world
    for (const l of canvas.ladders || []) {
      for (let y = Math.max(0, l.y0); y <= Math.min(height - 1, l.y1); y += 1) for (let x = l.x0; x <= l.x1; x += 1) {
        const wx = ox + x, wy = oy + y;
        if (wx >= 0 && wx < world.width && wy >= 0 && wy < world.height) PW.setFlag(g, wx, wy, PW.FLAG.LADDER);
      }
    }
    // (three layers: the spine's AIR COLUMN registered with PS's ducts - the lift lives. A base
    // may carry MORE than one: its wing's spine and, later, its pad's column - c.ducts beside
    // c.spine; the owner's old set comes off once, then every entry goes on.)
    const ductEntries = [canvas.spine, ...(canvas.ducts || [])].filter(Boolean);
    if (ductEntries.length && g.isBackGrid && PW.ducts && PW.ducts.add && owner) {
      { const f0 = PW.ducts.of(world); if (f0) for (const d of [...f0.list]) if (d.owner === owner && !d.site) PW.ducts.remove(d); }   // (a SITE column - a wall lift - outlives the restamp)
      const alive = () => { const b = (world.buildings || [])[owner - 1]; return !!b && !b.ruined && (!PW.game || !PW.game.livingCore || PW.game.livingCore(b, world)); };
      for (const sp of ductEntries) PW.ducts.add(g, { x0: ox + sp.x0, x1: ox + sp.x1, yTop: oy + sp.yTop, yBottom: oy + sp.yBottom, emitterY: oy + sp.emitterY, owner, alive });
    }
    return { x: ox, y: oy, width, height, canvas };
  }

  // World-space copy of a stamped canvas's metadata (floors, stairs, doors, slots, panels...).
  function buildingRecord(world, stamp, info) {
    const { canvas, x: ox, y: oy } = stamp;
    const pt = (p) => ({ ...p, x: p.x + ox, y: p.y + oy });
    const box = (b) => b && { left: b.left + ox, right: b.right + ox, top: b.top + oy, bottom: b.bottom + oy };
    const record = {
      ...info,
      canvas, ox, oy,
      ground: canvas.ground + oy,
      body: box(canvas.body),
      floors: canvas.floors.map((f) => ({ ...f, y: f.y + oy, left: f.left + ox, right: f.right + ox })),
      stairs: canvas.stairs.map((s) => ({ ...s, from: s.from + ox, to: s.to + ox, floorRow: s.floorRow + oy, upperRow: s.upperRow + oy })),
      doors: canvas.doors.map((d) => ({ ...d, x: d.x + ox, top: d.top + oy, bottom: d.bottom + oy })),
      slots: canvas.slots.map(pt), panels: canvas.panels.map(pt),
      cores: canvas.cores.map((c) => ({ ...pt(c), vault: c.vault && { x0: c.vault.x0 + ox, x1: c.vault.x1 + ox, top: c.vault.top + oy, bottom: c.vault.bottom + oy, lid: c.vault.lid + oy } })),
      // (a turret's base plate, N103, at its place in the world too)
      devices: canvas.devices.map((d) => ({ ...pt(d), base: d.base && { ...d.base, x0: d.base.x0 + ox, x1: d.base.x1 + ox, y: d.base.y + oy } })),
      windows: canvas.windows.map(pt), storage: (canvas.storage || []).map(pt),
      hatches: (canvas.hatches || []).map((h) => ({ x0: h.x0 + ox, x1: h.x1 + ox, y0: h.y0 + oy, y1: h.y1 + oy })),
      spine: canvas.spine && { x0: canvas.spine.x0 + ox, x1: canvas.spine.x1 + ox, yTop: canvas.spine.yTop + oy, yBottom: canvas.spine.yBottom + oy, emitterY: canvas.spine.emitterY + oy },
      // The STRIKE BAND (2026-12-06, for PS's drones): the solid storeys a warhead should meet -
      // from a storey over the highest floor down to the lowest floor above the ground line -
      // excluding the crown, spire or glazing above and the gate hall's open mouth below. A
      // kamikaze aimed in this band meets structure on every variant; drawn from the floors'
      // records themselves, so it needs no per-style table and no world cells.
      strikeBand: (() => {
        const fs = canvas.floors.filter((f) => f.y <= canvas.ground).map((f) => f.y + oy);
        if (!fs.length) return null;
        const top = Math.min(...fs), bottom = Math.max(...fs);
        return { top: Math.max((canvas.body ? canvas.body.top + oy : top) + 2, top - 24), bottom };
      })(),
      // N3 vehicle rule: the gate piers at grade (kept structure a friendly hull may pass;
      // the pass-through physics is the tanks' half, keyed off these spans)
      gates: (canvas.gates || []).map((q) => ({ x: q.x + ox, y0: q.y0 + oy, y1: q.y1 + oy })).concat(stamp.posts || []),   // (N124: and the posts under a raised deck)
      hangar: canvas.hangar && { ...box(canvas.hangar), door: { x: canvas.hangar.door.x + ox, top: canvas.hangar.door.top + oy, bottom: canvas.hangar.door.bottom + oy },
        spawn: pt(canvas.hangar.spawn) },
      // (N111: the spawn pad in the hangar floor - y its deck row; every unit the base deploys comes up on it)
      pad: canvas.pad && { x0: canvas.pad.x0 + ox, x1: canvas.pad.x1 + ox, y: canvas.pad.y + oy },
      runway: canvas.runway && { ...canvas.runway, from: canvas.runway.from + ox, y: canvas.runway.y + oy },
      shaft: canvas.shaft && { x: canvas.shaft.x + ox, top: canvas.shaft.top + oy },
      pit: canvas.pit && { left: canvas.pit.left + ox, right: canvas.pit.right + ox, depth: canvas.pit.depth },
      floating: box(canvas.floating),
      health: 1,
    };
    return record;
  }

  // (the rescale: the galleries' lengths over k, whole cells - n itself at k = 1)
  const GK = () => (PW.SCALE && PW.SCALE.k) || 1;
  const Lg = (n) => (GK() === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / GK())));
  // Flat world strip for the building gallery.
  function flattenStrip(world, x0, x1, groundY) {
    const { mat, width: W, height: H } = world;
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x += 1) {
      for (let y = 0; y < H; y += 1) {
        let id;
        if (y < groundY) id = M.AIR;
        else if (y < groundY + Lg(3)) id = M.GRASS;
        else if (y < groundY + Lg(16)) id = M.TOPSOIL;
        else if (y < groundY + Lg(260)) id = M.SOIL;
        else if (y < H - Lg(26)) id = M.STONE;
        else id = M.BEDROCK;
        mat[y * W + x] = id | (PW.hash2(x >> 3, y >> 3) & 3) << 6;
      }
    }
  }

  // Natural ground shaped by surfaceAt(x) (soil strata under it) over [x0, x1).
  function profileStrip(world, x0, x1, surfaceAt) {
    const { mat, width: W, height: H } = world;
    for (let x = Math.max(0, x0); x < Math.min(W, x1); x += 1) {
      const s = Math.round(surfaceAt(x));
      for (let y = 0; y < H; y += 1) {
        let id;
        if (y < s) id = M.AIR;
        else if (y < s + Lg(3)) id = M.GRASS;
        else if (y < s + Lg(16)) id = M.TOPSOIL;
        else if (y < s + Lg(260)) id = M.SOIL;
        else if (y < H - Lg(26)) id = M.STONE;
        else id = M.BEDROCK;
        mat[y * W + x] = id | (PW.hash2(x >> 3, y >> 3) & 3) << 6;
      }
    }
  }
  // Each style's buildings on three kinds of slope: a gentle rise, a steep hillside, and the foot
  // of a mountain.
  function slopeGallery(world, seed, groundY) {
    const T = PW.buildingTypes;
    const styles = ['asian', 'gothic', 'modern'];
    const band = Lg(3000), K = GK();
    const smoothstep = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
    const lots = [];
    styles.forEach((style, n) => {
      const b0 = Lg(300) + n * band;
      // Gentle rise to the right (1:4), a crest, a steep hillside falling to the right (1:1.2) to a
      // valley floor, then a mountain that steepens as it climbs and falls back to the plain.
      const valley = groundY + Lg(200), peak = valley - Lg(380);
      // (the profile in today's cells along u, its rows over k)
      const surfaceAt = (x) => {
        const u = (x - b0) * K;
        if (u < 100) return groundY;
        if (u < 800) return groundY - (u - 100) / 4 / K;
        if (u < 900) return groundY - 175 / K;
        if (u < 2050) return Math.min(valley, groundY - 175 / K + (u - 900) / 1.2 / K);
        if (u < 2500) return valley - 380 / K * Math.pow((u - 2050) / 450, 1.6);
        return peak + (groundY - peak) * smoothstep((u - 2500) / 350);
      };
      profileStrip(world, b0 - Lg(150), b0 + band - Lg(150), surfaceAt);
      lots.push({ style, kind: 'population-rise', x: b0 + Lg(450), make: () => T.population({ style, level: 4, variant: 'setback', seed: seed + n * 7, facing: 1 }) });
      lots.push({ style, kind: 'population-hillside', x: b0 + Lg(1120), make: () => T.population({ style, level: 3, variant: 'slab', seed: seed + n * 11, facing: -1 }) });
      lots.push({ style, kind: 'military-mountain-foot', x: b0 + Lg(2050), make: () => T.military({ style, level: 3, variant: 'command', seed: seed + n * 13, facing: -1 }) });
    });
    PW.rebuildGroundTop(world);
    world.surface0 = Int32Array.from(world.groundTop);
    const placed = [];
    for (const lot of lots) {
      const canvas = lot.make();
      const width = canvas.body.right - canvas.body.left + 1;
      const worldX = Math.round(lot.x - canvas.body.left - width / 2);
      const result = PW.foundations.place(world, canvas, worldX, { style: lot.style, owner: placed.length + 1 });
      if (!result) continue;
      placed.push({ ...result.stamp, style: lot.style, kind: lot.kind, plan: result.plan, walls: result.walls, under: result.under, cores: result.cores,
        works: result.works, owner: placed.length + 1 });
    }
    return placed;
  }

  function generateGallery(world, seed, set = 'population') {
    const groundY = Lg(1500);
    flattenStrip(world, 0, world.width, groundY);
    world.surface0 = new Int32Array(world.width).fill(groundY);
    PW.rebuildGroundTop(world);
    if (set === 'slopes') {
      world.gallery = slopeGallery(world, seed, groundY);
      return { placed: world.gallery, groundY, sites: [], lakes: [], mountains: [], nodes: [], caves: [], baseY: groundY };
    }
    const placed = [];
    let x = Lg(160);
    const styles = ['asian', 'gothic', 'modern'];
    const row = (y, kinds) => {
      x = Lg(160);
      for (const style of styles) {
        for (const kind of kinds) {
          const canvas = kind.make(style);
          placed.push({ ...stampBuilding(world, canvas, x, y), style, kind: kind.name });
          x += canvas.width + Lg(50);
        }
        x += Lg(160);
      }
    };
    const T = PW.buildingTypes;
    if (set === 'mirror') {
      // Each design facing right, then mirrored facing left, to compare the pairs.
      const pairs = [
        ['population-offset', (style, f) => T.population({ style, level: 5, variant: 'offset', seed: seed + 3, facing: f })],
        ['population-crown', (style, f) => T.population({ style, level: 4, variant: 'crown', seed: seed + 5, facing: f })],
        ['military-fortress', (style, f) => T.military({ style, level: 4, variant: 'fortress', seed: seed + 7, facing: f })],
        ['farm-farmhouse', (style, f) => T.farm({ style, level: 5, variant: 'farmhouse', seed: seed + 11, facing: f })],
        ['mine', (style, f) => T.mine({ style, facing: f, seed })],
      ];
      row(groundY, pairs.flatMap(([name, make]) => [1, -1].map((f) => ({ name: `${name}${f > 0 ? '' : '-mirrored'}`, make: (style) => make(style, f) }))));
    } else if (set === 'military') {
      row(groundY, [...PW.MILITARY_VARIANTS.map((variant, index) => ({ name: `military-${variant}`,
        make: (style) => T.military({ style, level: 3 + index % 3, variant, seed: seed + index * 17, facing: 1 }) })),
      { name: 'core', make: (style) => T.core({ style, facing: 1 }) }]);
    } else if (set === 'farm') {
      row(groundY, [...PW.FARM_VARIANTS.map((variant, index) => ({ name: `farm-${variant}`,
        make: (style) => T.farm({ style, level: 2 + index, variant, seed: seed + index * 13, facing: 1 }) })),
      { name: 'mine', make: (style) => T.mine({ style, facing: 1, seed }) }]);
    } else {
      row(groundY, PW.POPULATION_VARIANTS.map((variant, index) => ({ name: `population-${variant}`,
        make: (style) => T.population({ style, level: 1 + index % 7, variant, seed: seed + index * 31, facing: 1 }) })));
    }
    PW.rebuildGroundTop(world);
    world.gallery = placed;
    return { placed, groundY, sites: [], lakes: [], mountains: [], nodes: [], caves: [], baseY: groundY };
  }

  // ---- The rescale (the user's, 2026-12-02): a building drawn at today's detail, reduced k times ----
  // Each k-by-k block of the canvas becomes one cell. The block takes the strongest class it holds -
  // a core's parts, then structure (wall, frame, slab, roof, stair, bridge, grate), then glass, then
  // the finery - where that class crosses it at least as a line (k cells: a one-cell wall or slab
  // through the block keeps it, so no wall or floor ever opens a gap); the cell kept is a real one of
  // that class, its paint and role with it. The back wall and the deco follow by majority. Every
  // place, span and size the canvas records goes over k with it. At k = 1 the canvas is returned as
  // drawn. (No design changes: the same drawing, a coarser grain.)
  const R = () => (PW.buildingKit && PW.buildingKit.ROLE) || {};
  const ROLE_CLASS = new Uint8Array(32);
  {
    const r = R();
    for (const k of ['CRADLE', 'CROWN', 'VAULT']) if (r[k] !== undefined) ROLE_CLASS[r[k]] = 4;
    if (r.GRATE !== undefined) ROLE_CLASS[r.GRATE] = 5;
    if (r.CORE !== undefined) ROLE_CLASS[r.CORE] = 6;
    for (const k of ['WALL', 'FRAME', 'SLAB', 'ROOF', 'STAIR', 'BRIDGE']) if (r[k] !== undefined) ROLE_CLASS[r[k]] = 3;
    if (r.GLASS !== undefined) ROLE_CLASS[r.GLASS] = 2;
    for (const k of ['ORNAMENT', 'DEVICE', 'PROP', 'NONE']) if (r[k] !== undefined) ROLE_CLASS[r[k]] = 1;
  }
  const SPAN_KEYS = new Set(['x', 'y', 'x0', 'x1', 'y0', 'y1', 'left', 'right', 'top', 'bottom', 'from', 'to', 'floorRow', 'upperRow',
    'radius', 'length', 'ladderX', 'cabFloor', 'cabTop', 'lid', 'ground', 'shaft', 'hall', 'wing', 'annex', 'cx', 'cy', 'w', 'h', 'width', 'height', 'bed', 'deck', 'depth', 'yTop', 'yBottom', 'emitterY']);
  const KEEP_KEYS = /^(storey|dir|side|facing|direction|strength|color|tier|seed|level|n|count|kind|variant|hallRaise|amount|share|i|id|mat|role|r|g|b|alpha|angle|lit|capacity|fieldSide|normal)$/;
  const X_POS = new Set(['x', 'x0', 'x1', 'left', 'right', 'cx', 'ladderX', 'from', 'to']);
  const Y_POS = new Set(['y', 'y0', 'y1', 'top', 'bottom', 'floorRow', 'upperRow', 'cabFloor', 'cabTop', 'lid', 'ground', 'cy', 'yTop', 'yBottom', 'emitterY']);
  const unscaledSeen = new Set();
  // (a place - a column or a row - is the block it falls in; a length rounds)
  const place = (v, k, key, p, q) => (X_POS.has(key) ? Math.floor((v + p) / k) : Y_POS.has(key) ? Math.floor((v + q) / k) : Math.round(v / k));
  function scaleFields(v, k, key, p = 0, q = 0) {
    if (typeof v === 'number') {
      if (SPAN_KEYS.has(key)) return place(v, k, key, p, q);
      if (key && !KEEP_KEYS.test(key) && !unscaledSeen.has(key)) { unscaledSeen.add(key); if (typeof console !== 'undefined') console.warn(`scaleCanvas: '${key}' left unscaled`); }
      return v;
    }
    if (Array.isArray(v)) return SPAN_KEYS.has(key) ? v.map((u) => (typeof u === 'number' ? place(u, k, key, p, q) : scaleFields(u, k, key, p, q))) : v.map((u) => scaleFields(u, k, key, p, q));
    if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) {
      const o = {};
      for (const [kk, u] of Object.entries(v)) o[kk] = typeof u === 'function' ? u : scaleFields(u, k, kk, p, q);
      if (key !== 'hatches' && typeof v.x0 === 'number' && typeof v.x1 === 'number' && v.x1 >= v.x0) {
        const w = Math.max(1, Math.round((v.x1 - v.x0 + 1) / k)), mid = ((v.x0 + v.x1) / 2 + p + 0.5) / k;
        o.x0 = Math.round(mid - w / 2); o.x1 = o.x0 + w - 1;
      }
      return o;
    }
    return v;
  }
  // (item 10, the user's 2026-12-10: buildings at the UNITS' scale - reduced k x unit times, PS's
  // PW.SCALE.build, 3 at the game's scale 2: a storey 13 rows, a door 9, as the men are sized; the
  // vehicle halls, cores, pads and mounts are drawn build / k times larger so they hold their size)
  function scaleCanvas(c) {
    const k = (PW.SCALE && (PW.SCALE.build || PW.SCALE.k)) || 1;
    if (k <= 1 || !c || c.scaled) return c;
    // (the grid is laid from the body's back edge - its left facing right, its right facing left - so
    // a design and its mirror reduce to mirror images about the body)
    const b = (c.meta && c.meta.garageBody) || c.body || { left: 0, right: c.width - 1 };
    const p = c.meta && c.meta.facing < 0 ? (k - ((b.right + 1) % k)) % k : (k - (b.left % k)) % k;
    // (and its rows from the ground row: the floor's own block row ends on it)
    const q = (k - (c.ground % k)) % k;
    const W = Math.ceil((c.width + p) / k), H = Math.ceil((c.height + q) / k), n = W * H;
    const out = {};
    for (const [key, v] of Object.entries(c)) if (!ArrayBuffer.isView(v) && key !== 'meta') out[key] = scaleFields(v, k, key, p, q);
    Object.assign(out, { width: W, height: H, ground: (c.ground + q) / k, meta: c.meta, scaled: k,
      mat: new Uint8Array(n), paint: new Uint32Array(n), role: new Uint8Array(n), back: new Uint32Array(n), deco: new Uint32Array(n),
      light: c.light && c.light.length === c.width * c.height ? new Float32Array(n) : new Float32Array(0) });
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      let bestClass = 0, pick = -1, backN = 0, backI = -1, decoN = 0, decoI = -1;
      const classN = [0, 0, 0, 0, 0, 0, 0], classFirst = [-1, -1, -1, -1, -1, -1, -1];
      for (let dy = 0; dy < k; dy += 1) {
        const sy = y * k + dy - q;
        if (sy < 0) continue;
        if (sy >= c.height) break;
        for (let dx = 0; dx < k; dx += 1) {
          const sx = x * k + dx - p;
          if (sx < 0) continue;
          if (sx >= c.width) break;
          const i = sy * c.width + sx;
          if (c.mat[i]) { const cl = ROLE_CLASS[c.role[i]] || 1; classN[cl] += 1; if (classFirst[cl] < 0) classFirst[cl] = i; }
          if (c.back[i]) { backN += 1; if (backI < 0) backI = i; }
          if (c.deco[i]) { decoN += 1; if (decoI < 0) decoI = i; }
        }
      }
      // (a core's part or structure keeps the cell from a line through it; glass and finery need a line too)
      for (let cl = 6; cl >= 1; cl -= 1) if (classN[cl] >= k) { bestClass = cl; pick = classFirst[cl]; break; }
      if (pick < 0 && classN[1] + classN[2] + classN[3] + classN[4] + classN[5] + classN[6] >= k) {
        for (let cl = 6; cl >= 1; cl -= 1) if (classN[cl]) { bestClass = cl; pick = classFirst[cl]; break; }
      }
      const o = y * W + x;
      if (pick >= 0) { out.mat[o] = c.mat[pick]; out.paint[o] = c.paint[pick]; out.role[o] = c.role[pick]; }
      if (backN * 2 >= k * k || (pick < 0 && backN >= k)) out.back[o] = c.back[backI];
      if (decoN >= k) out.deco[o] = c.deco[decoI];
      if (out.light.length) out.light[o] = c.light[Math.max(0, Math.min(c.height - 1, y * k + (k >> 1) - q)) * c.width + Math.max(0, Math.min(c.width - 1, x * k + (k >> 1) - p))];
      void bestClass;
    }
    // (a crumb the reduction left - one cell with nothing solid round it, the last of a member
    // thinner than the grain - goes: it would hang in the air, item 10's mountain-foot base at 3)
    if (k > 2) for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      const o = y * W + x;
      if (!out.mat[o] || ROLE_CLASS[out.role[o]] >= 4) continue;
      let lone = true;
      for (let dy = -1; dy <= 1 && lone; dy += 1) for (let dx = -1; dx <= 1 && lone; dx += 1) {
        if ((dx || dy) && x + dx >= 0 && x + dx < W && y + dy >= 0 && y + dy < H && out.mat[(y + dy) * W + x + dx]) lone = false;
      }
      if (lone) { out.mat[o] = 0; out.paint[o] = 0; out.role[o] = 0; }
    }
    // (a core's place is its reduced cell: the nearest CORE cell to where it fell)
    if (Array.isArray(out.cores) && PW.M && PW.M.CORE) for (const kc of out.cores) {
      if (typeof kc.x !== 'number' || typeof kc.y !== 'number') continue;
      let best = null;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const x = kc.x + dx, y = kc.y + dy;
        if (x < 0 || y < 0 || x >= W || y >= H || out.mat[y * W + x] !== PW.M.CORE) continue;
        const d = Math.abs(dx) + Math.abs(dy);
        if (!best || d < best.d) best = { x, y, d };
      }
      if (best) { kc.x = best.x; kc.y = best.y; }
    }
    // (a gate is a column: the hall's piers found again on the reduced canvas - within each run of
    // gates of one height, every column holding a wall, frame or glass cell over its rows)
    if (Array.isArray(out.gates) && out.gates.length) {
      const RL = R(), PIER = new Set([RL.WALL, RL.FRAME, RL.GLASS]), runs = new Map();
      for (const g of out.gates) {
        const key = `${g.y0}:${g.y1}`, r = runs.get(key);
        if (!r) runs.set(key, { y0: g.y0, y1: g.y1, x0: g.x, x1: g.x, extra: g });
        else { r.x0 = Math.min(r.x0, g.x); r.x1 = Math.max(r.x1, g.x); }
      }
      const gates = [];
      for (const r of runs.values()) {
        for (let x = Math.max(0, r.x0 - 1); x <= Math.min(W - 1, r.x1 + 1); x += 1) {
          let pier = false;
          for (let y = Math.max(0, r.y0); y <= Math.min(H - 1, r.y1) && !pier; y += 1) { const i = y * W + x; if (out.mat[i] && PIER.has(out.role[i])) pier = true; }
          if (pier) gates.push({ ...r.extra, x, y0: r.y0, y1: r.y1 });
        }
      }
      out.gates = gates;
    }
    return out;
  }
  PW.scaleCanvas = scaleCanvas;
  // (every building type hands back its canvas reduced; .raw is the drawing at today's detail, for a
  // caller that works on it further before the reduction - capital-growth's garages)
  if (PW.buildingTypes && (PW.SCALE && PW.SCALE.k > 1)) {
    for (const [name, fn] of Object.entries(PW.buildingTypes)) {
      if (typeof fn !== 'function' || fn.raw) continue;
      // (the military clearway judges the SCALED canvas - the world's real grain; a gen-scale
      // pass read the wrong cells, and scaleCanvas rebuilds the gates list besides, so the
      // clearway's gate entries must append after the rebuild - Q15, the user's crouch ruling)
      const wrapped = name === 'military' && PW.militaryClearway
        ? (opts) => PW.militaryClearway(scaleCanvas(fn(opts)))
        : (opts) => scaleCanvas(fn(opts));
      wrapped.raw = fn;
      PW.buildingTypes[name] = wrapped;
    }
  } else if (PW.buildingTypes && PW.militaryClearway && typeof PW.buildingTypes.military === 'function' && !PW.buildingTypes.military.raw) {
    // (k1: no scale wrapper - the clearway runs on the canvas as drawn)
    const fn = PW.buildingTypes.military;
    const wrapped = (opts) => PW.militaryClearway(fn(opts));
    wrapped.raw = fn;
    PW.buildingTypes.military = wrapped;
  }

  PW.stampBuilding = stampBuilding;
  PW.buildingRecord = buildingRecord;
  PW.flattenStrip = flattenStrip;
  PW.generateGallery = generateGallery;
})();
