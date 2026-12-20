'use strict';
// Tunnel networks. Every tunnel is dug raw: bare rock held up by timber sets (posts, cap boards
// and knee braces), plank lagging under the roof, a muddy floor and dim bulbs. Each network then
// develops outward from its root (the original branch) along every branch at a slow, steady
// pace: the rock around each stretch is lined with reinforced concrete, steel ribs replace the
// timber, and the walls get their faction's fit-out. Another side can only dig into a raw stretch:
// developed lining stops their diggers. A side may cut through its own lining to branch off.
// Each faction develops its tunnels its own way:
//   modern - a bunker bore of cast concrete segments: olive dado, cable trays, a ventilation duct,
//            linear lights, stencilled sector numbers, steel bulkheads with hazard stripes.
//   asian  - grey brick lining and stone-flagged floors; lime-plastered walls over a red lacquer
//            dado with gold sector numbers, a timber-beamed ceiling, red paper lanterns, and
//            lacquered gate frames between sectors.
//   gothic - an ashlar crypt with sett floors: pointed ribs carrying the vault, blind lancet
//            niches between them, hanging iron lanterns, an iron water main, and heavy piers with
//            carved sector plaques between sectors.
(function () {
  const PW = window.PW;
  const { M, FLAG, ID_MASK, CHUNK_SHIFT, CHUNK_MASK, CHUNK_CELLS } = PW;

  // (the rescale, PW.SCALE: today's rows over k, whole cells - n itself at the default)
  const SCALE_K = (PW.SCALE && PW.SCALE.k) || 1;
  const Li = (n) => (SCALE_K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / SCALE_K)));
  const RATE = 3 / SCALE_K;    // cells of tunnel developed per second along a branch (its metres kept)
  const LINE = Li(4);          // lining thickness (0.28 m)
  const SET_PITCH = Li(36);    // timber sets 2.5 m apart
  const RIB_PITCH = Li(40);    // steel ribs 2.8 m apart
  const LAMP_PITCH = Li(64);
  const ROOF_RAISE = 0.015;  // N109: roofs 1.5% higher than laid out, in whole rows (more head room)
  const ROOF_COVER = Li(6);  // ...but never within this many rows of the surface
  const ROAD_CLEAR = Math.max(1, Math.round(96 / SCALE_K));   // N104: a road tunnel's open rows over its road (pw-road-tunnels' CLEAR, at k - the user's 12-17 4c)
  const OWNER_BASE = 50000;

  const rgb = (c) => PW.abgr(c[0] | 0, c[1] | 0, c[2] | 0);
  const tone = (c, k) => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const mod = (a, n) => ((a % n) + n) % n;
  // A ramp step's SLOPED crown (the user's 12-17 order 4h, slopeCrown): seg.slope = { dir, rise, run }
  // - the roof stands at seg.y0 at the step's low end and climbs `rise` rows over `run` columns toward
  // `dir`, so a climb of steps has one smooth roof. Every look and box test reads the top through this.
  const topAt = (seg, x) => {
    const s = seg.slope;
    if (!s) return seg.y0;
    const along = s.dir > 0 ? x - seg.x0 : seg.x1 - x;
    return seg.y0 - Math.round(Math.max(0, along) * s.rise / s.run);
  };
  const crownOf = (seg) => (seg.slope ? seg.y0 - seg.slope.rise : seg.y0);
  const inBox = (seg, x, y) => x >= seg.x0 && x <= seg.x1 && y >= topAt(seg, x) && y <= seg.y1;

  const RAW = { rock: [44, 37, 31], dark: [33, 28, 23], light: [58, 49, 40], post: [122, 88, 54], postDark: [86, 60, 37],
    postLight: [152, 114, 72], plank: [108, 79, 50], mud: [60, 48, 37], bulb: [255, 196, 112], cable: [26, 24, 22] };
  // Developed: a bunker bore of cast concrete segments. Back wall from the floor up: a kerb, the
  // painted lower band with a stripe, stencilled sector numbers, a water main, cable trays, a big
  // ventilation duct on hangers, and linear lights along the crown of the vault.
  const DEV = { face: [142, 144, 140], lining: [126, 128, 124], deep: [110, 112, 108], joint: [100, 102, 98],
    back: [88, 92, 92], ring: [66, 70, 70], ringLight: [112, 116, 116], dado: [84, 92, 62], dadoEdge: [56, 62, 42],
    kerb: [118, 120, 116], cable: [30, 30, 34], cableRed: [96, 34, 30], cableBlue: [34, 48, 84], tray: [98, 102, 108],
    pipe: [62, 112, 112], pipeDark: [42, 82, 84], duct: [112, 118, 122], ductLight: [140, 146, 150], ductDark: [78, 82, 86],
    hanger: [60, 64, 68], housing: [48, 50, 54], tube: [236, 246, 250], stencil: [214, 214, 200],
    rib: [70, 76, 84], ribLight: [106, 112, 122], lamp: [228, 242, 248], cage: [52, 56, 60],
    stripe: [191, 123, 25], stripeDark: [38, 36, 32], line: [218, 180, 56], glow: [214, 234, 242] };
  const ASIAN = { brick: [92, 96, 102], brickDark: [78, 82, 88], brickLight: [108, 112, 118], mortar: [128, 124, 114],
    plaster: [150, 140, 120], plasterShade: [136, 126, 108], lacquer: [140, 42, 34], lacquerDark: [104, 30, 26], lacquerLight: [176, 62, 46],
    gold: [214, 168, 60], goldDark: [160, 118, 38], beam: [70, 50, 36], beamDark: [52, 36, 26], beamLight: [96, 70, 48],
    flag: [164, 146, 112], flagLight: [180, 162, 126], flagJoint: [112, 98, 76], stone: [118, 114, 106],
    lantern: [206, 58, 40], lanternLight: [236, 96, 60], lanternDark: [150, 36, 28], lanternCore: [255, 150, 96],
    cord: [40, 30, 24], bronze: [126, 96, 56], bronzeDark: [88, 66, 38], cable: [30, 28, 26], glow: [255, 176, 96],
    dado: [74, 92, 60], dadoDark: [56, 70, 46], stencil: [222, 216, 196] };
  const GOTHIC = { stone: [110, 106, 120], stoneLit: [128, 124, 138], stoneDark: [92, 88, 102], joint: [66, 62, 76],
    rib: [146, 142, 156], ribMid: [120, 116, 130], ribDark: [86, 82, 96], niche: [40, 38, 48], nicheEdge: [84, 80, 94],
    iron: [38, 36, 42], ironLight: [80, 78, 86], flame: [255, 206, 110], flameCore: [255, 244, 204], glow: [255, 190, 108],
    sett: [106, 100, 104], settLit: [124, 118, 122], settJoint: [62, 58, 66], plaque: [150, 144, 156], carve: [78, 74, 88],
    moss: [66, 80, 56], plinth: [74, 70, 84], plinthLit: [100, 96, 110] };
  // 3x5 stencil digits for the sector numbers.
  const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
    '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111'];

  // ---- State and sparse per-cell layers ---------------------------------------------------------------
  function state(world) {
    if (!world.tunnels) world.tunnels = { networks: [], segments: [], breaches: [], time: 0, pending: createHeap() };
    return world.tunnels;
  }
  function getL(world, name, x, y) {
    const chunks = world[name];
    if (!chunks || x < 0 || y < 0 || x >= world.width || y >= world.height) return 0;
    const chunk = chunks[(y >> CHUNK_SHIFT) * world.chunksX + (x >> CHUNK_SHIFT)];
    return chunk ? chunk[(y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK] : 0;
  }
  function setL(world, name, Type, x, y, value) {
    if (!world[name]) world[name] = new Array(world.chunkCount).fill(null);
    const c = (y >> CHUNK_SHIFT) * world.chunksX + (x >> CHUNK_SHIFT);
    let chunk = world[name][c];
    if (!chunk) { if (!value) return; chunk = world[name][c] = new Type(CHUNK_CELLS); }
    chunk[(y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK] = value;
  }
  const netAt = (world, x, y) => getL(world, 'tunnelNet', x, y);
  const segAt = (world, x, y) => getL(world, 'tunnelSeg', x, y);
  const devAtOf = (world, x, y) => getL(world, 'tunnelDev', x, y);

  // Binary min-heap of (time, cell index).
  function createHeap() {
    const keys = [], vals = [];
    const swap = (a, b) => { [keys[a], keys[b]] = [keys[b], keys[a]]; [vals[a], vals[b]] = [vals[b], vals[a]]; };
    return {
      get size() { return keys.length; },
      peek: () => keys[0],
      push(key, value) {
        keys.push(key); vals.push(value);
        for (let i = keys.length - 1; i > 0;) { const p = (i - 1) >> 1; if (keys[p] <= keys[i]) break; swap(p, i); i = p; }
      },
      pop() {
        const value = vals[0], lastKey = keys.pop(), lastValue = vals.pop();
        if (keys.length) {
          keys[0] = lastKey; vals[0] = lastValue;
          for (let i = 0; ;) {
            const l = 2 * i + 1, r = l + 1;
            let m = i;
            if (l < keys.length && keys[l] < keys[m]) m = l;
            if (r < keys.length && keys[r] < keys[m]) m = r;
            if (m === i) break;
            swap(i, m); i = m;
          }
        }
        return value;
      },
    };
  }

  // ---- Networks ----------------------------------------------------------------------------------------
  // info: { side: 'left' | 'right' | 'neutral', x, y (root cell), building (owner building id), rate,
  // style (defaults to the side's faction style) }
  function createNetwork(world, info) {
    const T = state(world);
    const id = T.networks.length + 1;
    const style = info.style || (world.styles && world.styles[info.side]) || 'modern';
    // (crude: a player's MINE from its headframe - raw rock, no lining (12-19). Keyed on its own flag, not on use 'mine':
    // the worldgen's neutral mountain mines carry use 'mine' too and must keep their modern lining - pw-styles s7, 12-20)
    const net = { id, side: info.side, style, use: info.use || 'military', crude: !!info.crude, building: info.building || 0,
      root: { x: Math.round(info.x), y: Math.round(info.y) },
      rate: info.rate || RATE, owner: OWNER_BASE + id, cells: 0, developed: 0, lined: 0 };
    T.networks.push(net);
    return net;
  }
  function networkOfOwner(world, owner) {
    const T = state(world);
    return owner > OWNER_BASE ? T.networks[owner - OWNER_BASE - 1] || null : null;
  }
  function networkAt(world, x, y) {
    const id = netAt(world, x, y);
    if (id) return state(world).networks[id - 1];
    if ((PW.get(world, x, y) & ID_MASK) === M.REINFORCED) return networkOfOwner(world, PW.getOwner(world, x, y));
    return null;
  }

  // ---- Raw and developed looks (per cell, so any order of painting gives the same picture) ----------
  // (rawBack sets rawFit when the colour it gives belongs to a timber set, a lamp or its cable:
  // things standing in front of the rock face, that a pipe along the wall passes behind)
  let rawFit = false;
  const fit = (c) => { rawFit = true; return c; };
  function rawBack(net, seg, x, y) {
    rawFit = false;
    let c = RAW.rock;
    const patch = PW.hash2(x >> 2, y >> 2) & 7;
    if (patch < 2) c = RAW.dark; else if (patch === 7) c = RAW.light;
    if ((PW.hash2(x, y) & 63) === 0) c = tone(RAW.light, 1.12);   // pick marks
    // Overbreak beyond the planned profile: broken rock in shadow behind the timber and lagging.
    if (!inBox(seg, x, y)) return tone(c, 0.72);
    let glow = 0;
    if (seg.kind === 'shaft') {
      const along = mod(y - net.root.y, SET_PITCH);
      if (along < 3) return fit(along === 0 ? RAW.postLight : along === 2 ? RAW.postDark : RAW.post);        // bearer across the shaft
      if (x - seg.x0 < 2 || seg.x1 - x < 2) return fit(x === seg.x0 || x === seg.x1 ? RAW.postDark : RAW.post);  // wall plates
      const by = net.root.y + Math.round((y - net.root.y - SET_PITCH / 2) / (2 * SET_PITCH)) * 2 * SET_PITCH + SET_PITCH / 2;
      const bx = seg.x1 - 4;
      if (x === bx && y === by) return fit(RAW.bulb);
      glow = Math.max(0, 1 - Math.hypot(x - bx, y - by) / 22);
    } else {
      const top = topAt(seg, x), bottom = seg.y1;
      const u = mod(x - net.root.x, SET_PITCH);
      const du = u <= SET_PITCH / 2 ? u - 1 : u - 1 - SET_PITCH;   // from the post's centre column
      if (Math.abs(du) <= 1 && y > top + 2) return fit(du < 0 ? RAW.postLight : du > 0 ? RAW.postDark : RAW.post);   // post
      if (y - top < 3 && Math.abs(du) <= 7) return fit(y === top + 2 ? RAW.postDark : RAW.post);                  // cap board
      const ky = y - (top + 3);
      if (ky >= 0 && ky < 5 && Math.abs(du) >= 2 && (Math.abs(du) === 6 - ky || Math.abs(du) === 7 - ky)) return fit(RAW.postDark);   // knee braces
      if (y - top < 2) return fit(x % 7 === 0 ? RAW.dark : y === top ? RAW.plank : tone(RAW.plank, 0.84));         // lagging
      // A bulb hangs from every second cap, midway between sets.
      const bx = net.root.x + Math.round((x - net.root.x - SET_PITCH / 2) / (2 * SET_PITCH)) * 2 * SET_PITCH + SET_PITCH / 2;
      const by = top + 4;
      if (x === bx && (y === top + 2 || y === top + 3)) return fit(RAW.cable);
      if (Math.abs(x - bx) <= 1 && y === by) return fit(RAW.bulb);
      glow = Math.max(0, 1 - Math.hypot(x - bx, (y - by) * 0.8) / 24);
      if (bottom - y < 2) c = mix(c, RAW.mud, 0.55);
    }
    return glow > 0 ? mix(c, RAW.bulb, glow * glow * 0.32) : c;
  }
  // Paint a raw tunnel cell's back wall, marking its fittings.
  function paintRaw(world, net, seg, x, y) {
    PW.setLayer(world, 'back', x, y, rgb(rawBack(net, seg, x, y)));
    PW.setFlag(world, x, y, FLAG.FITTING, rawFit);
  }
  const RING = 20;          // concrete segment rings, 1.4 m
  const BULKHEAD = 160;     // steel bulkhead frames between sectors
  // Is cell (sx, sy) of a two-digit sector number (7 x 5 cells, digits 3 wide) lit?
  function sectorDigit(net, along, sx, sy) {
    if (sx < 0 || sx >= 7 || sy < 0 || sy >= 5 || sx === 3) return false;
    const sector = 10 + mod(Math.floor(along / BULKHEAD) + net.id * 7, 89);
    const digit = sx < 3 ? Math.floor(sector / 10) % 10 : sector % 10;
    return DIGITS[digit][(4 - sy) * 3 + (sx < 3 ? sx : sx - 4)] === '1';
  }
  function devBack(net, seg, x, y) {
    if (net.use === 'civic') return civicBack(net, seg, x, y);
    return (net.style === 'asian' ? asianBack : net.style === 'gothic' ? gothicBack : modernBack)(net, seg, x, y);
  }
  function liningColor(net, x, y, depth, facing, rise) {
    if (net.use === 'civic') return civicLining(net, x, y, depth, facing, rise);
    return (net.style === 'asian' ? asianLining : net.style === 'gothic' ? gothicLining : modernLining)(net, x, y, depth, facing, rise);
  }

  // ---- Civic (N53): the population tunnel. A wide, high bore in smooth pale concrete, read
  // from the memorial-tunnel references: glossy tiled wainscot with a dark trim line, a
  // CONTINUOUS light strip along the crown, a handrail, green exit signs after each frame,
  // and little else - clean where the military bores are cluttered with duct and cable.
  const CIVIC = { back: [164, 166, 168], ring: [146, 148, 150], ringLight: [182, 184, 186],
    tile: [198, 206, 210], tileDark: [176, 186, 192], tileJoint: [142, 152, 158], trim: [88, 94, 100],
    kerb: [122, 124, 126], tube: [248, 250, 240], housing: [108, 112, 118], glow: [255, 250, 220],
    exit: [66, 198, 108], exitDark: [34, 120, 66], rail: [158, 162, 166], stencil: [224, 227, 230] };
  function civicBack(net, seg, x, y) {
    if (seg.kind === 'shaft') {
      const along = mod(y - net.root.y, RING);
      let c = along === 0 ? CIVIC.ring : along === 1 ? CIVIC.ringLight : CIVIC.back;
      const fromLeft = x - seg.x0;
      if (fromLeft >= 2 && fromLeft <= 3) c = fromLeft === 2 ? CIVIC.trim : CIVIC.rail;   // handrail down the shaft
      const ly = net.root.y + Math.round((y - net.root.y - RING / 2) / LAMP_PITCH) * LAMP_PITCH + RING / 2;
      const lx = seg.x1 - 6;
      if (Math.abs(x - lx) <= 1 && Math.abs(y - ly) <= 3) return Math.abs(x - lx) === 1 ? CIVIC.housing : CIVIC.tube;
      const glow = Math.max(0, 1 - Math.hypot(x - lx, (y - ly) * 0.7) / 30);
      return glow > 0 ? mix(c, CIVIC.glow, glow * glow * 0.4) : c;
    }
    const top = topAt(seg, x), bottom = seg.y1, height = bottom - top + 1;
    const rise = bottom - y, fromTop = y - top, along = x - net.root.x;
    // The light strip, continuous along the crown, a housing joint every ring.
    if (fromTop === 0) return CIVIC.housing;
    if (fromTop === 1) return mod(along, RING) < 2 ? CIVIC.housing : CIVIC.tube;
    let c;
    const ring = mod(along, RING);
    c = ring === 0 ? CIVIC.ring : ring === 1 ? CIVIC.ringLight : CIVIC.back;
    // Tiled wainscot to a third of the height, a dark trim line over it, the kerb at the foot.
    const wain = Math.max(14, Math.round(height / 3));
    if (rise <= 1) c = CIVIC.kerb;
    else if (rise === wain) c = CIVIC.trim;
    else if (rise < wain) {
      const row = Math.floor((bottom - y) / 4), shift = (row & 1) * 3;
      c = mod(y, 4) === 3 || mod(x + shift, 6) === 0 ? CIVIC.tileJoint
        : (PW.hash2(Math.floor((x + shift) / 6), row) & 7) === 0 ? CIVIC.tileDark : CIVIC.tile;
    }
    // The handrail along the wainscot, on a bracket every so often.
    if (rise === wain - 6) c = CIVIC.rail;
    else if (rise === wain - 7 && mod(along, 14) === 0) c = CIVIC.trim;
    // A green exit sign after each bulkhead frame.
    const b = mod(along, BULKHEAD);
    if (b >= 20 && b < 29 && fromTop >= 6 && fromTop < 11) {
      const inner = b >= 21 && b < 28 && fromTop >= 7 && fromTop < 10;
      c = inner ? ((b === 24 || (b >= 22 && b <= 26 && fromTop === 8)) ? CIVIC.stencil : CIVIC.exit) : CIVIC.exitDark;
    }
    if (sectorDigit(net, along, b - 40, rise - 5)) c = tone(CIVIC.trim, 0.9);
    // The crown curves away: shadow grades the top rows into the arch.
    if (fromTop >= 2 && fromTop < 9 && c === CIVIC.back) c = tone(c, 0.74 + (fromTop - 2) * 0.04);
    const lx = net.root.x + Math.round((along - LAMP_PITCH / 2) / LAMP_PITCH) * LAMP_PITCH + LAMP_PITCH / 2;
    const glow = Math.max(0, 1 - Math.hypot((x - lx) * 0.5, fromTop - 2) / 44);
    return glow > 0 ? mix(c, CIVIC.glow, glow * glow * 0.5) : c;
  }
  function civicLining(net, x, y, depth, facing, rise) {
    if (facing === 'floor' && depth <= 2) {
      // Broad pale paving slabs with a contrast joint, flush and clean.
      return depth === 2 ? CIVIC.trim : mod(x + (Math.floor(y / 4) & 1) * 8, 16) === 0 ? CIVIC.tileJoint
        : tone(CIVIC.ringLight, (PW.hash2(x >> 4, y >> 2) & 3) === 0 ? 0.95 : 1.02);
    }
    let c = tone(CIVIC.ring, depth <= 1 ? 1.12 : depth === 2 ? 1.02 : 0.9);
    if (facing === 'wall' && depth <= 2 && rise >= 0 && rise < 4) c = depth <= 1 ? CIVIC.tileDark : CIVIC.tileJoint;   // tiled skirting
    return c;
  }
  // N53: the two bores' proportions, for whoever digs them - the army's galleries run narrow
  // and low, the population's wide and high-crowned (the dig tool and the base generators use
  // military; the city growth will dig civic).
  const PROFILES = Object.freeze({ military: { width: 60, height: 36 }, civic: { width: 76, height: 48 } });

  // ---- Asian: brick, lime plaster and timber, lacquered gates and paper lanterns ----------------------
  const A = ASIAN;
  // Grey brick: courses two cells high with a mortar row, joints staggered course by course.
  function brickAt(x, y) {
    const course = Math.floor(y / 3), shift = (course & 1) * 4;
    if (mod(y, 3) === 2 || mod(x + shift, 8) === 0) return A.mortar;
    const h = PW.hash2(Math.floor((x + shift) / 8), course) % 5;
    return h === 0 ? A.brickDark : h === 4 ? A.brickLight : A.brick;
  }
  // A red paper lantern centred on (0, 0): gold caps, a glowing middle, a tassel below.
  function lanternCell(dx, dy) {
    if (dy === -4 || dy === 4) return Math.abs(dx) <= 1 ? (dx < 0 ? A.gold : A.goldDark) : null;
    if (dy >= -3 && dy <= 3) {
      const half = Math.abs(dy) === 3 ? 1 : 2;
      if (Math.abs(dx) > half) return null;
      if (dy === 0 || Math.abs(dy) === 2) return dx === -half ? A.lanternLight : dx === half ? A.lanternDark : A.lantern;   // ribs
      return dx === -half ? A.lanternLight : dx === half ? A.lanternDark : A.lanternCore;
    }
    return (dy === 5 || dy === 6) && dx === 0 ? A.lacquerDark : null;
  }
  function asianBack(net, seg, x, y) {
    let c, glow = 0;
    if (seg.kind === 'shaft') {
      const along = mod(y - net.root.y, 2 * RING);
      c = brickAt(x, y);
      if (along < 2) c = along === 0 ? A.lacquerLight : A.lacquer;                       // lacquered bands
      else if (along === 2) c = A.gold;
      const fromLeft = x - seg.x0, fromRight = seg.x1 - x;
      if (fromLeft >= 2 && fromLeft <= 3) c = fromLeft === 2 ? A.cable : tone(A.cable, 1.4);
      if (fromRight >= 2 && fromRight <= 3) c = mod(y, 16) === 0 ? A.goldDark : fromRight === 2 ? A.bronzeDark : A.bronze;
      const ly = net.root.y + Math.round((y - net.root.y - RING / 2) / LAMP_PITCH) * LAMP_PITCH + RING / 2, lx = seg.x1 - 8;
      const lantern = lanternCell(x - lx, y - ly);
      if (lantern) return lantern;
      glow = Math.max(0, 1 - Math.hypot(x - lx, (y - ly) * 0.7) / 28);
      return glow > 0 ? mix(c, A.glow, glow * glow * 0.4) : c;
    }
    const top = topAt(seg, x), bottom = seg.y1, height = bottom - top + 1;
    const rise = bottom - y, fromTop = y - top, along = x - net.root.x;
    // Lacquered gate frame between sectors: posts on stone footings, gold bands, a lintel.
    const b = mod(along, BULKHEAD);
    if (b < 4) {
      if (rise < 3) return rise === 2 ? tone(A.stone, 1.12) : A.stone;
      if (rise === 16 || rise === height - 12) return b < 2 ? A.gold : A.goldDark;
      return b === 0 ? A.lacquerLight : b === 3 ? A.lacquerDark : A.lacquer;
    }
    if ((b < 14 || b >= BULKHEAD - 10) && fromTop >= 6 && fromTop <= 9) {
      return fromTop === 6 ? A.gold : fromTop === 9 ? A.lacquerDark : (mod(along, 6) === 0 ? A.lacquerDark : A.lacquer);
    }
    // Red paper lanterns hanging from the ridge beam midway between gates and rafters.
    const lx = net.root.x + Math.round((along - LAMP_PITCH / 2) / LAMP_PITCH) * LAMP_PITCH + LAMP_PITCH / 2, ly = top + 15;
    const lantern = height > 30 ? lanternCell(x - lx, y - ly) : null;
    if (lantern) return lantern;
    if (x === lx && fromTop >= 3 && y < ly - 4) return A.cord;
    glow = Math.max(0, 1 - Math.hypot(x - lx, (y - ly) * 0.8) / 32);
    // Ridge beam and rafter ends overhead, a brick plinth, an olive dado with a red line, and
    // lime-plastered walls above.
    if (fromTop < 3) c = [A.beamDark, A.beam, A.beamLight][Math.max(0, fromTop)];   // (overbreak above the profile: beam shadow)
    else if (fromTop < 6 && mod(along, RING) < 3) c = fromTop === 5 && mod(along, RING) === 1 ? A.gold : A.beam;
    else if (rise <= 2) c = brickAt(x, y);
    else if (rise <= 14) c = rise === 14 ? A.lacquer : rise === 13 ? A.gold : rise === 3 ? A.dadoDark : A.dado;
    else {
      c = (PW.hash2(x >> 2, y >> 2) & 7) === 0 ? A.plasterShade : A.plaster;
      if (fromTop < 10) c = tone(c, 0.78 + fromTop * 0.022);                             // shadow under the beams
    }
    // A bronze water pipe on the wall and a cable under the beams.
    const pipe = Math.round(height * 0.45);
    if (rise === pipe || rise === pipe + 1) c = mod(along, 16) === 0 ? A.goldDark : rise === pipe ? A.bronzeDark : A.bronze;
    if (fromTop === 10 && c !== A.beam) c = A.cable;
    // A red slogan banner after each gate (gold characters), and the sector number stencilled in
    // white on the dado.
    const bx = b - 24, by = rise - 18;
    if (bx >= 0 && bx < 9 && by >= 0 && by < Math.min(22, height - 30)) {
      const glyph = bx >= 2 && bx <= 6 && mod(by, 5) < 4 && (PW.hash2(bx + net.id * 9, Math.floor(by / 5) * 7 + Math.floor(along / BULKHEAD)) & 3) !== 0;
      c = bx === 0 || bx === 8 ? A.lacquerDark : glyph ? A.gold : A.lacquer;
    }
    if (sectorDigit(net, along, b - 10, rise - 6)) c = A.stencil;
    return glow > 0 ? mix(c, A.glow, glow * glow * 0.38) : c;
  }
  function asianLining(net, x, y, depth, facing, rise) {
    let c;
    if (facing === 'floor' && depth <= 2) {
      // Stone flags, 12 cells long, laid in staggered rows.
      const row = Math.floor(y / 4);
      c = depth === 2 ? A.flagJoint : mod(x + (row & 1) * 6, 12) === 0 ? A.flagJoint : (PW.hash2(Math.floor(x / 12), row) & 3) === 0 ? A.flagLight : A.flag;
    } else c = tone(brickAt(x, y), depth <= 1 ? 1.16 : depth === 2 ? 1.06 : 0.92);
    if (facing === 'wall' && depth <= 2 && rise >= 0 && rise < 6) c = rise === 5 ? A.gold : depth === 1 ? A.lacquerLight : A.lacquer;   // lacquered skirting
    return c;
  }

  // ---- Gothic: an ashlar crypt -------------------------------------------------------------------------
  const G = GOTHIC;
  const RIB = 32;           // vault ribs 2.2 m apart
  // Ashlar: blocks 12 cells long and 6 high (with their joints), staggered course by course.
  function ashlarAt(x, y) {
    const course = Math.floor(y / 6), shift = (course & 1) * 6;
    if (mod(y, 6) === 5 || mod(x + shift, 12) === 0) return G.joint;
    const h = PW.hash2(Math.floor((x + shift) / 12), course) % 6;
    return h === 0 ? G.stoneDark : h === 5 ? G.stoneLit : G.stone;
  }
  // An iron lantern centred on (0, 0): a pointed cap, a cage of bars round a flame, a drip pan.
  function ironLantern(dx, dy) {
    if (dy === -5) return dx === 0 ? G.iron : null;
    if (dy === -4) return Math.abs(dx) <= 1 ? G.iron : null;
    if (dy === -3 || dy === 3) return Math.abs(dx) <= 2 ? (dx < 0 ? G.ironLight : G.iron) : null;
    if (dy > -3 && dy < 3) {
      if (Math.abs(dx) === 2) return dx < 0 ? G.ironLight : G.iron;
      if (Math.abs(dx) > 2) return null;
      return dx === 0 && dy >= -1 && dy <= 1 ? G.flameCore : G.flame;
    }
    return dy === 4 && Math.abs(dx) <= 1 ? G.iron : null;
  }
  function gothicBack(net, seg, x, y) {
    let c, glow = 0;
    if (seg.kind === 'shaft') {
      const along = mod(y - net.root.y, 2 * RING);
      c = ashlarAt(x, y);
      if (along < 3) c = along === 0 ? G.rib : along === 1 ? G.ribMid : G.ribDark;          // string courses
      const fromRight = seg.x1 - x;
      if (fromRight >= 2 && fromRight <= 3) c = mod(y, 18) < 2 ? G.ironLight : fromRight === 2 ? G.iron : tone(G.iron, 1.3);   // iron main
      const ly = net.root.y + Math.round((y - net.root.y - RING / 2) / LAMP_PITCH) * LAMP_PITCH + RING / 2, lx = seg.x1 - 9;
      const lamp = ironLantern(x - lx, y - ly);
      if (lamp) return lamp;
      glow = Math.max(0, 1 - Math.hypot(x - lx, (y - ly) * 0.7) / 28);
      return glow > 0 ? mix(c, G.glow, glow * glow * 0.42) : c;
    }
    const top = topAt(seg, x), bottom = seg.y1, height = bottom - top + 1;
    const rise = bottom - y, fromTop = y - top, along = x - net.root.x;
    const capital = Math.round(height * 0.55);
    // A heavy pier between sectors, banded with iron, and a carved plaque with the sector number.
    const b = mod(along, BULKHEAD);
    if (b < 6) {
      if (mod(rise - 8, 14) === 0 || rise < 2) return rise < 2 ? G.plinth : G.iron;
      return b === 0 ? G.rib : b === 5 ? G.ribDark : ashlarAt(x, y) === G.joint ? G.ribDark : G.ribMid;
    }
    if (b >= 9 && b <= 19 && rise >= 17 && rise <= 25) {
      if (b === 9 || b === 19 || rise === 17 || rise === 25) return rise === 25 || b === 9 ? G.rib : G.ribDark;
      return sectorDigit(net, along, b - 11, rise - 19) ? G.carve : G.plaque;
    }
    // Hanging iron lanterns between the ribs.
    const lx = net.root.x + Math.round((along - LAMP_PITCH / 2) / LAMP_PITCH) * LAMP_PITCH + LAMP_PITCH / 2 + RIB / 2, ly = top + 14;
    const lamp = height > 30 ? ironLantern(x - lx, y - ly) : null;
    if (lamp) return lamp;
    if (x === lx && fromTop >= 0 && y < ly - 5) return mod(y, 2) ? G.iron : G.ironLight;    // chain
    glow = Math.max(0, 1 - Math.hypot(x - lx, (y - ly) * 0.75) / 34);
    // Ribs from the floor to the crown, with a base and a capital that stand out from them.
    const r = mod(along, RIB);
    if (r < 3) c = rise >= capital && rise < capital + 2 ? G.rib : [G.rib, G.ribMid, G.ribDark][r];
    else if ((r === 3 || r === RIB - 1) && (rise < 3 || (rise >= capital && rise < capital + 2))) c = G.ribMid;
    else {
      c = rise <= 1 ? (rise === 1 ? G.plinthLit : G.plinth) : ashlarAt(x, y);
      // A blind lancet niche between the ribs: straight jambs, a pointed head (two arcs).
      const half = 6, mid = (RIB + 2) / 2, nx = Math.abs(r - mid);
      const spring = capital - 4 - Math.round(half * Math.sqrt(3)), base = 4;
      if (height > 26 && spring > base + 2) {
        let edge = -1;
        if (rise >= base && rise <= spring) edge = half - nx;
        else if (rise > spring) { const t = rise - spring; edge = Math.sqrt(Math.max(0, 4 * half * half - t * t)) - half - nx; }
        if (edge >= 0) c = edge < 1 ? G.nicheEdge : G.niche;
      }
    }
    // The vault falls into shadow towards the crown; damp and moss low on the walls.
    if (fromTop < 10 && r >= 3) c = tone(c, 0.68 + fromTop * 0.032);
    if (rise >= 2 && rise < 6 && (PW.hash2(x, y >> 1) % 9) === 0) c = mix(c, G.moss, 0.6);
    // A cast-iron water main on brackets.
    const pipe = Math.round(height * 0.38);
    if (rise === pipe || rise === pipe + 1) c = mod(along, 18) < 2 ? G.ironLight : rise === pipe ? G.iron : tone(G.iron, 1.35);
    return glow > 0 ? mix(c, G.glow, glow * glow * 0.42) : c;
  }
  function gothicLining(net, x, y, depth, facing, rise) {
    let c;
    if (facing === 'floor' && depth <= 2) {
      // Setts: small stone blocks 4 x 3, staggered.
      const row = Math.floor(y / 3);
      c = depth === 2 || mod(y, 3) === 2 || mod(x + (row & 1) * 2, 4) === 0 ? G.settJoint : (PW.hash2(x >> 2, row) & 1) ? G.settLit : G.sett;
    } else c = tone(ashlarAt(x, y), depth <= 1 ? 1.14 : depth === 2 ? 1.04 : 0.92);
    if (facing === 'wall' && depth <= 2 && rise >= 0 && rise < 6) c = rise === 5 ? G.plinthLit : G.plinth;   // plinth course
    return c;
  }

  // ---- Modern: a cast concrete bunker bore --------------------------------------------------------------
  function modernBack(net, seg, x, y) {
    let glow = 0, c;
    if (seg.kind === 'shaft') {
      const along = mod(y - net.root.y, RING);
      c = along === 0 ? DEV.ring : along === 1 ? DEV.ringLight : DEV.back;          // segment rings
      const fromLeft = x - seg.x0, fromRight = seg.x1 - x;
      if (fromLeft >= 2 && fromLeft <= 4) c = fromLeft === 3 ? DEV.cableRed : DEV.cable;   // cable run down the wall
      if (fromRight >= 2 && fromRight <= 3) c = fromRight === 2 ? DEV.pipeDark : DEV.pipe;  // water riser
      const ly = net.root.y + Math.round((y - net.root.y - RING / 2) / LAMP_PITCH) * LAMP_PITCH + RING / 2;
      const lx = seg.x1 - 7;
      if (Math.abs(x - lx) <= 1 && Math.abs(y - ly) <= 3) return Math.abs(x - lx) === 1 ? DEV.housing : DEV.tube;   // wall light
      glow = Math.max(0, 1 - Math.hypot(x - lx, (y - ly) * 0.7) / 30);
      return glow > 0 ? mix(c, DEV.glow, glow * glow * 0.4) : c;
    }
    const top = topAt(seg, x), bottom = seg.y1, height = bottom - top + 1;
    const rise = bottom - y, fromTop = y - top;
    const along = x - net.root.x;
    // Steel bulkhead frame with hazard stripes on its foot.
    const b = mod(along, BULKHEAD);
    if (b < 4) {
      if (rise < 10) return mod(x + y, 6) < 3 ? DEV.stripe : DEV.stripeDark;
      return b === 0 ? DEV.ribLight : DEV.rib;
    }
    // Linear lights along the crown.
    const lx = net.root.x + Math.round((along - LAMP_PITCH / 2) / LAMP_PITCH) * LAMP_PITCH + LAMP_PITCH / 2;
    if (Math.abs(x - lx) <= 5 && fromTop >= 1 && fromTop <= 2) return fromTop === 1 ? DEV.housing : DEV.tube;
    glow = Math.max(0, 1 - Math.hypot((x - lx) * 0.8, fromTop - 3) / 36);
    const ring = mod(along, RING);
    c = ring === 0 ? DEV.ring : ring === 1 ? DEV.ringLight : DEV.back;
    if (rise <= 1) c = DEV.kerb;                                                        // kerb
    else if (rise < 15) c = rise === 14 ? DEV.dadoEdge : rise === 13 ? DEV.line : DEV.dado;   // painted band
    // Ventilation duct on hangers just under the vault.
    const ductTop = 5, ductBottom = 10;
    if (fromTop >= ductTop && fromTop <= ductBottom) {
      c = fromTop === ductTop ? DEV.ductLight : fromTop === ductBottom ? DEV.ductDark : DEV.duct;
      if (mod(along, 30) <= 1) c = DEV.ductDark;                                        // flange joints
    } else if (fromTop > 2 && fromTop < ductTop && mod(along, 30) === 15) c = DEV.hanger;
    // Cable trays and the water main on the wall.
    const tray = Math.round(height * 0.6);
    if (rise === tray + 3) c = DEV.tray;
    else if (rise >= tray && rise <= tray + 2) c = [DEV.cable, DEV.cableBlue, DEV.cableRed][rise - tray];
    else if (rise === tray - 1 && mod(along, 12) === 0) c = DEV.tray;
    const pipe = Math.round(height * 0.4);
    if (rise === pipe || rise === pipe + 1) c = mod(along, 16) === 0 ? DEV.ductDark : rise === pipe ? DEV.pipeDark : DEV.pipe;
    // Stencilled sector number on the painted band every bulkhead.
    if (sectorDigit(net, along, mod(along, BULKHEAD) - 12, rise - 5)) c = DEV.stencil;
    // The vault curves away overhead: the top rows fall into shadow.
    if (fromTop < 8 && c === DEV.back) c = tone(c, 0.72 + fromTop * 0.035);
    return glow > 0 ? mix(c, DEV.glow, glow * glow * 0.42) : c;
  }
  // facing: where the tunnel is from this lining cell ('floor': tunnel above it, 'ceiling': below,
  // 'wall': beside). rise: rows above the tunnel floor (for wall faces).
  function modernLining(net, x, y, depth, facing, rise) {
    let c = depth <= 1 ? DEV.face : depth === 2 ? DEV.lining : depth === 3 ? tone(DEV.lining, 0.93) : DEV.deep;
    const along = facing === 'wall' ? y - net.root.y : x - net.root.x;
    if (mod(along, 24) === 0) c = DEV.joint;                                          // formwork joints
    if (facing === 'floor' && depth === 1 && mod(x, 8) < 5) c = DEV.line;             // painted safety line
    if (facing === 'wall' && depth <= 2 && rise >= 0 && rise < 6) c = mod(x + y, 8) < 4 ? DEV.stripe : DEV.stripeDark;   // hazard stripes
    if ((PW.hash2(x, y) & 31) === 0) c = tone(c, 0.9);
    return c;
  }

  // ---- Digging -------------------------------------------------------------------------------------------
  // Dig the box [x0..x1] x [y0..y1] as raw tunnel for `net`. Another side's developed lining in the
  // box stops the whole dig (nothing is carved); another side's raw tunnel is broken into.
  // options.kind: 'drift' | 'shaft' | 'room' (default by the box's shape).
  function digBox(world, net, x0, y0, x1, y1, options = {}) {
    const T = state(world);
    const { mat, width: W, height: H } = world;
    [x0, x1] = [Math.max(1, Math.round(Math.min(x0, x1))), Math.min(W - 2, Math.round(Math.max(x0, x1)))];
    [y0, y1] = [Math.max(1, Math.round(Math.min(y0, y1))), Math.min(H - 2, Math.round(Math.max(y0, y1)))];
    const kind = options.kind || (y1 - y0 > (x1 - x0) * 1.5 ? 'shaft' : x1 - x0 > 120 && y1 - y0 > 40 ? 'room' : 'drift');
    // N109 (the user's): every roof stands ROOF_RAISE higher than it was laid out - more head room,
    // in whole rows (a row for a hallway, two or three for the great rooms) - unless that would
    // bring it within ROOF_COVER of the surface (a shallow drive keeps its roof). A shaft is a
    // shaft: no roof to raise.
    if (kind !== 'shaft' && !options.exact) {
      // (in today's rows, then over k: a raise under half a row at this scale is none)
      const raise = SCALE_K === 1 ? Math.ceil((y1 - y0 + 1) * ROOF_RAISE) : Math.round(Math.ceil((y1 - y0 + 1) * SCALE_K * ROOF_RAISE) / SCALE_K);
      let cover = Infinity;
      for (let x = x0; x <= x1; x += 4) cover = Math.min(cover, y0 - raise - world.groundTop[x]);
      if (cover >= ROOF_COVER) y0 = Math.max(1, y0 - raise);
    }
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const id = mat[y * W + x] & ID_MASK;
        if (id !== M.REINFORCED) continue;
        const other = networkOfOwner(world, PW.getOwner(world, x, y));
        // (a mountain road tunnel's lining stops no one: the miners' drifts cross it as they go - N104)
        // (N130: a drive joining a base to its capital passes through what lies across its way - its
        // own side's or a neutral town's lined shaft - and on out the far side; an enemy's stops it)
        if (options.through && other && (!other.side || other.side === 'neutral' || other.side === net.side)) continue;
        if (other && other.side !== net.side && other.use !== 'road') return { ok: false, blocked: true, at: { x, y }, by: other.id, cells: 0 };
      }
    }
    const seg = { id: T.segments.length + 1, net: net.id, x0, y0, x1, y1, kind };
    T.segments.push(seg);
    const fresh = [];
    const breached = new Set();
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const i = y * W + x;
        const owned = netAt(world, x, y);
        if (owned) {
          if (owned !== net.id && !breached.has(owned)) { breached.add(owned); T.breaches.push({ by: net.id, into: owned, x, y, time: T.time }); }
          continue;
        }
        const id = mat[i] & ID_MASK;
        if (id === M.BEDROCK || (options.keepOre && id === M.ORE)) continue;
        // (the SKY is no tunnel's - the user's 12-19, Checklist turn 302: 'the entrances to mountain tunnels
        // are sticking out of the side'. A box whose last step reaches out of a flank claimed the open air over
        // the slope as its own, its back wall painted there and the crews lining it: a tiled box standing in
        // the air. Open air over the land's surface that no one owns is left the sky - the bore ends at the
        // slope, its mouth open, and pw-tunnels' portal frames it. PW.SKY_BOXES: as before)
        if (id === M.AIR && y < world.groundTop[x] && !PW.getOwner(world, x, y) && !PW.SKY_BOXES) continue;
        // N37: a bore the dig crosses is not cut - its casing becomes the wall's own conduit
        // (the pipe layer), the cell opens for the troopers, and the flow never notices:
        // the break watch reads the layer as intact and the cargo rides the same rows.
        if (id === M.PIPE) {
          const keep = PW.getLayer(world, 'paint', x, y);
          if (keep) PW.setLayer(world, 'pipe', x, y, keep);
          PW.setFlag(world, x, y, FLAG.HOLLOW, false);
        }
        if (id !== M.AIR) PW.set(world, x, y, M.AIR, { quiet: true });
        PW.setLayer(world, 'deco', x, y, 0);
        setL(world, 'tunnelNet', Uint16Array, x, y, net.id);
        setL(world, 'tunnelSeg', Uint16Array, x, y, seg.id);
        PW.setFlag(world, x, y, FLAG.TUNNEL | FLAG.CARVED | FLAG.RAW);
        PW.setFlag(world, x, y, FLAG.DEVELOPED, false);
        PW.setOwner(world, x, y, net.owner);
        paintRaw(world, net, seg, x, y);
        fresh.push(i);
      }
    }
    // Overbreak: a raw tunnel's rock face is rough. Rock breaks away a few cells past the planned
    // profile, mostly in the roof (floors stay walkable); developing the stretch fills it back in
    // with concrete to the clean profile.
    const rough = PW.createNoise1D(PW.hash2(x0, y0) + seg.id * 131, 5);
    const breakOut = (x, y) => {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || netAt(world, x, y)) return;
      if (!liningTarget(mat[y * W + x] & ID_MASK)) return;
      PW.set(world, x, y, M.AIR, { quiet: true });
      PW.setLayer(world, 'deco', x, y, 0);
      setL(world, 'tunnelNet', Uint16Array, x, y, net.id);
      setL(world, 'tunnelSeg', Uint16Array, x, y, seg.id);
      PW.setFlag(world, x, y, FLAG.TUNNEL | FLAG.CARVED | FLAG.RAW | FLAG.OVERBREAK);
      PW.setOwner(world, x, y, net.owner);
      paintRaw(world, net, seg, x, y);
      fresh.push(y * W + x);
    };
    if (seg.kind === 'shaft') {
      for (let y = y0 + 8; y <= y1; y += 1) {
        for (let k = 1; k <= Math.round((rough(y) + 1) * 1.1 / SCALE_K); k += 1) breakOut(x0 - k, y);
        for (let k = 1; k <= Math.round((rough(y + 997) + 1) * 1.1 / SCALE_K); k += 1) breakOut(x1 + k, y);
      }
    } else {
      for (let x = x0; x <= x1; x += 1) {
        const roof = SCALE_K === 1 ? Math.round((rough(x) + 1) * 1.5) + (PW.hash2(x >> 3, seg.id) % 9 === 0 ? 2 : 0)
          : Math.round(((rough(x) + 1) * 1.5 + (PW.hash2((x * SCALE_K) >> 3, seg.id) % 9 === 0 ? 2 : 0)) / SCALE_K);
        for (let k = 1; k <= roof; k += 1) breakOut(x, y0 - k);
      }
      for (let y = y0; y <= y1 - 3; y += 1) {
        for (let k = 1; k <= Math.round((rough(y + 500) + 1) * 1.2 / SCALE_K); k += 1) breakOut(x0 - k, y);
        for (let k = 1; k <= Math.round((rough(y + 1500) + 1) * 1.2 / SCALE_K); k += 1) breakOut(x1 + k, y);
      }
    }
    net.cells += fresh.length;
    schedule(world, net, fresh);
    return { ok: true, blocked: false, cells: fresh.length, segment: seg, breached: [...breached] };
  }

  // A single cell opened by mining (ore removed at the face) joins the network as raw tunnel of
  // segment `seg`, and develops in its turn like the rest.
  function claimCell(world, net, seg, x, y) {
    if (netAt(world, x, y)) return false;
    if ((PW.get(world, x, y) & ID_MASK) !== M.AIR) PW.set(world, x, y, M.AIR, { quiet: true });
    setL(world, 'tunnelNet', Uint16Array, x, y, net.id);
    setL(world, 'tunnelSeg', Uint16Array, x, y, seg.id);
    PW.setFlag(world, x, y, FLAG.TUNNEL | FLAG.CARVED | FLAG.RAW);
    PW.setOwner(world, x, y, net.owner);
    PW.setLayer(world, 'deco', x, y, 0);
    paintRaw(world, net, seg, x, y);
    net.cells += 1;
    schedule(world, net, [y * world.width + x]);
    return true;
  }

  // A drift's step becomes a ramp step with a sloped crown (seg.slope, topAt): the rock between its box
  // roof and the slope's line is opened into the segment - only where `ok(x, y)` lets it, never bedrock,
  // water, ore, a hollow or anyone's cells - and the step's own overbreak under the line is kept open
  // (it would be cast back in concrete as the old corner) and repainted to the new profile.
  function slopeCrown(world, net, seg, dir, rise, run, ok) {
    if (!seg || seg.kind === 'shaft' || !(rise > 0) || !(run > 0)) return 0;
    seg.slope = { dir: dir > 0 ? 1 : -1, rise, run };
    let opened = 0;
    for (let x = seg.x0; x <= seg.x1; x += 1) {
      for (let y = Math.max(1, topAt(seg, x)); y < seg.y0; y += 1) {
        if (ok && !ok(x, y)) continue;
        const mine = netAt(world, x, y);
        if (mine) {
          const f = PW.getFlags(world, x, y);
          if (mine === net.id && (f & FLAG.OVERBREAK) && (f & FLAG.RAW)) {
            PW.setFlag(world, x, y, FLAG.OVERBREAK, false);
            setL(world, 'tunnelSeg', Uint16Array, x, y, seg.id);
            paintRaw(world, net, seg, x, y);
          }
          continue;
        }
        const id = PW.get(world, x, y) & ID_MASK;
        if (id === M.BEDROCK || id === M.WATER || id === M.ORE || PW.getOwner(world, x, y)) continue;
        if (PW.getFlags(world, x, y) & FLAG.HOLLOW) continue;
        if (claimCell(world, net, seg, x, y)) opened += 1;
      }
    }
    return opened;
  }

  // N116 (the user's): a side spends HM to rush a network's growth. The next `span` seconds of its
  // work - the development wave still to come and the digs planned for it - come in 1/factor of
  // the time (what lies beyond comes that much sooner too), and what it digs while rushed develops
  // `factor` times as fast. (The cells' old entries in the queue find them done and pass.)
  const RUSH = { factor: 4, span: 240 };
  const rushOf = (T, net) => (net && net.rushUntil > T.time ? net.rushFactor || RUSH.factor : 1);
  // (how fast a network's work goes now: rushed, and the world's build speed - N115's test)
  function paceOf(world, net) { return rushOf(state(world), net) * (world.buildSpeed || 1); }
  function rush(world, net, factor = RUSH.factor, span = RUSH.span) {
    const T = state(world), now = T.time, W = world.width;
    const squeeze = (t) => (t <= now ? t : t <= now + span ? now + (t - now) / factor : t - span + span / factor);
    let cells = 0;
    for (const seg of T.segments) {
      if (seg.net !== net.id) continue;
      for (let y = Math.max(0, crownOf(seg) - 4); y <= Math.min(world.height - 1, seg.y1 + 4); y += 1) {
        for (let x = Math.max(0, seg.x0 - 4); x <= Math.min(W - 1, seg.x1 + 4); x += 1) {
          if (netAt(world, x, y) !== net.id || !(PW.getFlags(world, x, y) & FLAG.RAW)) continue;
          const t = devAtOf(world, x, y);
          if (!(t > now)) continue;
          const t2 = squeeze(t);
          setL(world, 'tunnelDev', Float32Array, x, y, t2);
          T.pending.push(t2, y * W + x);
          cells += 1;
        }
      }
    }
    let plans = 0;
    for (const p of world.minePlans || []) if (p.net === net.id && p.at > now) { p.at = squeeze(p.at); plans += 1; }
    if (plans) world.minePlans.sort((p, q) => p.at - q.at);
    net.rushUntil = Math.max(net.rushUntil || 0, now + span / factor);
    net.rushFactor = factor;
    return { cells, plans, until: net.rushUntil };
  }
  // When each new cell develops: the wave reaches it one step (1 / rate s) after its neighbour,
  // and never before now, so a new branch is developed from where it joins, at the same pace.
  function schedule(world, net, fresh) {
    if (!fresh.length) return;
    const T = state(world);
    const W = world.width;
    const step = 1 / (net.rate * rushOf(T, net));
    const best = new Map();
    const queue = createHeap();
    const inFresh = new Set(fresh);
    const offer = (i, t) => { if (!best.has(i) || t < best.get(i)) { best.set(i, t); queue.push(t, i); } };
    // (8-connected: a diagonal-only join - two boxes meeting at a corner, a walkway clipped
    // along a cave wall - must carry the wave too, or its far side stays raw forever)
    for (const i of fresh) {
      for (const j of [i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1]) {
        if (inFresh.has(j) || netAt(world, j % W, (j / W) | 0) !== net.id) continue;
        offer(i, Math.max(T.time, devAtOf(world, j % W, (j / W) | 0)) + step);
      }
    }
    // EVERY disconnected group of the batch gets a seed - the network's first dig, and any
    // group cut off inside its own box (a drift crossing a kept ore vein splits in two; the
    // far side must still develop, or it stands raw forever).
    for (;;) {
      if (!queue.size) {
        let start = -1, bestD = Infinity;
        for (const i of fresh) {
          if (best.has(i)) continue;
          const d = Math.abs(i % W - net.root.x) + Math.abs(((i / W) | 0) - net.root.y);
          if (d < bestD) { bestD = d; start = i; }
        }
        if (start < 0) break;
        offer(start, T.time);
      }
      while (queue.size) {
        const t = queue.peek(), i = queue.pop();
        if (t > best.get(i)) continue;
        const x = i % W, y = (i / W) | 0;
        setL(world, 'tunnelDev', Float32Array, x, y, t);
        T.pending.push(t, i);
        for (const j of [i - 1, i + 1, i - W, i + W, i - W - 1, i - W + 1, i + W - 1, i + W + 1]) if (inFresh.has(j)) offer(j, t + step);
      }
    }
  }

  // ---- Development -----------------------------------------------------------------------------------------
  const isInterior = (world, x, y) => netAt(world, x, y) !== 0;
  function insideAnyBox(world, net, x, y) {
    for (const seg of state(world).segments) {
      if (seg.net === net.id && inBox(seg, x, y)) return true;
    }
    return false;
  }
  function liningTarget(id) {
    return (PW.mat.terrain[id] && id !== M.ORE && id !== M.BEDROCK) || id === M.LINING;
  }
  function developCell(world, i) {
    const { mat, width: W } = world;
    const x = i % W, y = (i / W) | 0;
    const flags = PW.getFlags(world, x, y);
    if (!(flags & FLAG.RAW)) return false;
    const T = state(world);
    const net = T.networks[netAt(world, x, y) - 1];
    const seg = T.segments[segAt(world, x, y) - 1];
    if (!net || !seg) return false;
    if ((flags & FLAG.OVERBREAK) && !insideAnyBox(world, net, x, y)) {
      // Rock that broke away past the profile is filled with concrete: the lining's face. A
      // fitting fixed there (a pipe along the wall) is cast into the concrete in a sleeve.
      const pipe = PW.getLayer(world, 'pipe', x, y);
      const fitting = pipe || (flags & FLAG.FIXTURE ? PW.getLayer(world, 'back', x, y) : 0);
      setL(world, 'tunnelNet', Uint16Array, x, y, 0);
      setL(world, 'tunnelSeg', Uint16Array, x, y, 0);
      PW.setFlag(world, x, y, FLAG.TUNNEL | FLAG.CARVED | FLAG.RAW | FLAG.OVERBREAK | FLAG.FITTING, false);
      PW.setLayer(world, 'back', x, y, 0);
      PW.setLayer(world, 'pipe', x, y, 0);
      if (pipe) PW.setFlag(world, x, y, FLAG.FIXTURE);   // (the pipe goes on in its sleeve)
      if (PW.mat.open[mat[i] & ID_MASK]) {
        if (net.crude && PW.MINE_CRUDE !== false) {
          // (a mine's overbreak closes with ROCK, no one's - crude workings have no cast concrete)
          PW.set(world, x, y, M.STONE, { quiet: true }); PW.setLayer(world, 'paint', x, y, 0); PW.setOwner(world, x, y, 0);
        } else {
          const facing = y < topAt(seg, x) ? 'ceiling' : y > seg.y1 ? 'floor' : 'wall';
          PW.set(world, x, y, M.REINFORCED, { quiet: true });
          PW.setLayer(world, 'paint', x, y, fitting || rgb(liningColor(net, x, y, 1, facing, seg.y1 - y)));
          PW.setOwner(world, x, y, net.owner);
        }
      }
      net.developed += 1;
      return true;
    }
    // (CRUDE WORKINGS - the user's 12-19: a mine's shaft and drifts are not as developed as the military tunnels. A MINE network's
    // cells leave the pass raw rock: no back wall worked in, no reinforced lining round them (the overbreak above still closes); the
    // miners' hoses and timber are the dressing it gets. PW.MINE_CRUDE = false develops them as every network)
    if (net.crude && PW.MINE_CRUDE !== false) { PW.setFlag(world, x, y, FLAG.RAW, false); net.developed += 1; return true; }
    PW.setFlag(world, x, y, FLAG.RAW | FLAG.FITTING, false);
    PW.setFlag(world, x, y, FLAG.DEVELOPED);
    // (N88: a hall's or room's type worked into the faction's back wall)
    if (!(flags & FLAG.FIXTURE)) PW.setLayer(world, 'back', x, y, rgb(seg.span ? typeBack(net, seg, x, y, devBack(net, seg, x, y)) : devBack(net, seg, x, y)));
    net.developed += 1;
    // Only cells at the tunnel's edge line the rock around them.
    let edge = false;
    for (let dy = -1; dy <= 1 && !edge; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (!isInterior(world, x + dx, y + dy)) { edge = true; break; }
    if (!edge) return true;
    for (let dy = -LINE; dy <= LINE; dy += 1) {
      for (let dx = -LINE; dx <= LINE; dx += 1) {
        const nx = x + dx, ny = y + dy;
        if (nx < 1 || ny < 1 || nx >= W - 1 || ny >= world.height - 1 || isInterior(world, nx, ny)) continue;
        const j = ny * W + nx;
        const m = mat[j], id = m & ID_MASK;
        const depth = Math.max(Math.abs(dx), Math.abs(dy));
        if (id === M.REINFORCED) {
          // Already lined: keep the thinner (closer to a face) shading, and only for this network.
          if (PW.getOwner(world, nx, ny) !== net.owner || (m >> 6) + 1 <= depth) continue;
        } else if (!liningTarget(id)) continue;
        const facing = dy > 0 && Math.abs(dx) < depth ? 'floor' : dy < 0 && Math.abs(dx) < depth ? 'ceiling' : 'wall';
        PW.set(world, nx, ny, M.REINFORCED | (depth - 1) << 6, { quiet: true });
        PW.setLayer(world, 'paint', nx, ny, rgb(liningColor(net, nx, ny, depth, facing, seg.y1 - ny)));
        PW.setLayer(world, 'deco', nx, ny, 0);
        PW.setOwner(world, nx, ny, net.owner);
        if (id !== M.REINFORCED) net.lined += 1;
      }
    }
    return true;
  }
  // ---- Repair -------------------------------------------------------------------------------------------
  // A blast that reaches a tunnel fills it with rubble and blows its lining away. The crew comes
  // a few seconds later and works the damaged stretch over and over while the ground around it is
  // still settling: it digs out the rubble that fell in (a hundred-odd cells a second), timbering what it
  // opens as raw tunnel, and every hole blown through the lining around the tunnel's profile is
  // claimed again to be cast in concrete when development comes back round to it - so the tunnel
  // rebuilds itself along its own profile, around whatever the blast and the slide left.
  const REPAIR_DELAY = 3, REPAIR_EVERY = 1.5, REPAIR_PER_STEP = 2;   // (about 120 cells a second)
  function damaged(world, x0, y0, x1, y1) {
    const T = state(world);
    for (const seg of T.segments) {
      if (seg.x1 + LINE < x0 || seg.x0 - LINE > x1 || seg.y1 + LINE < y0 || crownOf(seg) - LINE > y1) continue;
      // (the whole stretch the blast reached: rubble spreads along it, and the roof beyond the hole
      // may come down into it)
      if ((T.repairs || []).some((b) => b.seg === seg)) continue;
      const box = { seg, x0: seg.x0 - LINE, y0: crownOf(seg) - LINE, x1: seg.x1 + LINE, y1: seg.y1 + LINE, at: T.time + REPAIR_DELAY, work: null };
      (T.repairs || (T.repairs = [])).push(box);
    }
  }
  // Work out what a damaged stretch needs: rubble to dig out of its profile, holes in its lining.
  function survey(world, box) {
    const { seg } = box, net = state(world).networks[seg.net - 1], W = world.width, out = [];
    for (let y = box.y0; y <= box.y1; y += 1) for (let x = box.x0; x <= box.x1; x += 1) {
      const id = PW.get(world, x, y) & ID_MASK, inside = inBox(seg, x, y);
      // (a ROAD's bore is dug to its lowest floor and its bed laid back under the road's line where the
      // road runs higher - that bed is no rubble: dug out after a blast, it left the road a cell-deep hole
      // cast round in lining, and every hull stopped at it, 'tunnel' - s7's left army, 21 tanks in the side
      // road at 7351 from minute 20, WGM's reach trace 12-18)
      // A blast's crater there is the bed's to fill again (kind 3), not a profile to open: the crews put the
      // road back under the hulls, as they cast the lining back round the bore.
      // (by the segment's COLUMNS, not its box's rows: a paved highway's floor line is its asphalt, the row
      // under the box - a crater there read as the ring round the profile and was cast in lining)
      if (seg.span && seg.span.floorAt && x >= seg.x0 && x <= seg.x1 && y >= seg.span.floorAt(x)) { if (PW.mat.open[id]) out.push(y * W + x, 3); continue; }
      if (inside) {
        // (the profile itself: anything that is not open space, and not ore left as the face)
        if (netAt(world, x, y) === net.id && !PW.mat.open[id] && id !== M.ORE && id !== M.BEDROCK && (PW.mat.phase[id] === PW.PHASE.POWDER || PW.mat.terrain[id])) out.push(y * W + x, 1);
      } else if (PW.mat.open[id] && !netAt(world, x, y) && y > world.groundTop[x]) {
        // (the ring around the profile, blown open into a void: lining to cast again)
        let near = false;
        for (let dy = -1; dy <= 1 && !near; dy += 1) for (let dx = -1; dx <= 1; dx += 1) if (netAt(world, x + dx, y + dy) === net.id) { near = true; break; }
        if (near) out.push(y * W + x, 2);
      }
    }
    return out;
  }
  function repairStep(world, dt) {
    const T = state(world);
    if (!T.repairs || !T.repairs.length) return;
    const box = T.repairs.find((b) => b.at <= T.time);
    if (!box) return;
    if (!box.work) { box.work = survey(world, box); box.k = 0; }
    const net = T.networks[box.seg.net - 1], W = world.width, fresh = [];
    for (let n = 0; n < REPAIR_PER_STEP && box.k < box.work.length; n += 1, box.k += 2) {
      const i = box.work[box.k], kind = box.work[box.k + 1], x = i % W, y = (i / W) | 0;
      const id = PW.get(world, x, y) & ID_MASK;
      if (kind === 3) {
        // (a road's bed, cratered: laid back - foundation, no longer the bore's air)
        if (!PW.mat.open[id]) continue;
        PW.set(world, x, y, M.FOUNDATION);
        setL(world, 'tunnelNet', Uint16Array, x, y, 0);
        setL(world, 'tunnelSeg', Uint16Array, x, y, 0);
        PW.setFlag(world, x, y, FLAG.TUNNEL | FLAG.CARVED | FLAG.RAW | FLAG.OVERBREAK | FLAG.DEVELOPED, false);
        PW.setLayer(world, 'back', x, y, 0);
        T.repaired = (T.repaired || 0) + 1;
        continue;
      }
      if (kind === 1) {
        if (!PW.mat.open[id]) PW.set(world, x, y, M.AIR);
        setL(world, 'tunnelNet', Uint16Array, x, y, net.id);
        setL(world, 'tunnelSeg', Uint16Array, x, y, box.seg.id);
        PW.setFlag(world, x, y, FLAG.TUNNEL | FLAG.CARVED | FLAG.RAW);
        PW.setFlag(world, x, y, FLAG.DEVELOPED, false);
        PW.setOwner(world, x, y, net.owner);
        paintRaw(world, net, box.seg, x, y);
      } else {
        if (!PW.mat.open[id]) continue;
        setL(world, 'tunnelNet', Uint16Array, x, y, net.id);
        setL(world, 'tunnelSeg', Uint16Array, x, y, box.seg.id);
        PW.setFlag(world, x, y, FLAG.TUNNEL | FLAG.CARVED | FLAG.RAW | FLAG.OVERBREAK);
        PW.setOwner(world, x, y, net.owner);
        paintRaw(world, net, box.seg, x, y);
      }
      fresh.push(i);
      T.repaired = (T.repaired || 0) + 1;
    }
    if (fresh.length) schedule(world, net, fresh);
    // (when a pass is done, the stretch is looked over again a moment later: more may have slid
    // in while the crew worked; once a look finds nothing to do, it is finished)
    if (box.k >= box.work.length) {
      if (box.work.length) { box.work = null; box.at = T.time + REPAIR_EVERY; } else T.repairs.splice(T.repairs.indexOf(box), 1);
    }
    void dt;
  }
  // Advance the development waves by dt seconds (budgeted per call).
  // N36: the workings GROW. A mine's chambers, side rooms and deeper levels are planned at
  // generation (world.minePlans, sorted by time) and dug as the clock reaches them - the way
  // a mine cross-section accretes - each fresh dig raw and timbered, developed by the wave
  // from the drift it grew out of. A plan must never kill the clock.
  function runPlans(world, T) {
    const plans = world.minePlans;
    while (plans && plans.length && plans[0].at <= T.time) {
      const p = plans.shift();
      try { p.fn(); } catch (e) { if (!T.planErrors) { T.planErrors = 1; console.warn('mine plan failed', e); } }
    }
  }
  function step(world, dt, budget = 2000) {
    const T = state(world);
    T.time += dt * (world.buildSpeed || 1);   // (N115: the test's build speed runs the workings' clock faster)
    runPlans(world, T);
    repairStep(world, dt);
    let n = 0;
    while (T.pending.size && T.pending.peek() <= T.time && n < budget) {
      developCell(world, T.pending.pop());
      n += 1;
    }
    return n;
  }
  // Develop everything that is due by `time` (tests and fast-forward). Plans fire in order as
  // the clock passes them, each after the development already due - so a chamber dug at its
  // planned minute grows out of walls the wave has reached by then.
  function advanceTo(world, time) {
    const T = state(world);
    let n = 0;
    const plans = world.minePlans;
    while (plans && plans.length && plans[0].at <= time) {
      const next = plans[0].at;
      while (T.pending.size && T.pending.peek() <= next) { developCell(world, T.pending.pop()); n += 1; }
      T.time = Math.max(T.time, next);
      runPlans(world, T);
    }
    while (T.pending.size && T.pending.peek() <= time) { developCell(world, T.pending.pop()); n += 1; }
    T.time = Math.max(T.time, time);
    return n;
  }

  function stats(world) {
    const T = state(world);
    return { time: T.time, pending: T.pending.size, breaches: T.breaches.length,
      networks: T.networks.map((n) => ({ id: n.id, side: n.side, cells: n.cells, developed: n.developed, lined: n.lined })) };
  }

  // ---- Cave bases (step C) -----------------------------------------------------------------------
  // When a tunnel breaks into a cave (step H wires the trigger), the cave's chamber can be made
  // over into an underground base: the floor of its bowl is levelled and flagged, the lower walls
  // are smoothed behind a faction lining band, lamps go up - and the rest of the cave, its domed
  // roof, its formations and its pools, is kept as it was found (formations off the pad stay as
  // decoration). A cave base is cheaper than a surface base: how many troops it deploys and how
  // much POP it asks for follow from the size of the chamber it was built in.
  const CB = {
    modern: { floor: DEV.kerb, floorLit: [134, 136, 132], band: DEV.lining, bandDeep: DEV.deep, trim: DEV.stripe },
    asian: { floor: ASIAN.flag, floorLit: ASIAN.flagLight, band: ASIAN.brick, bandDeep: ASIAN.brickDark, trim: ASIAN.lacquer },
    gothic: { floor: GOTHIC.sett, floorLit: GOTHIC.settLit, band: GOTHIC.stone, bandDeep: GOTHIC.stoneDark, trim: GOTHIC.plinthLit },
  };
  const solidAt = (world, x, y) => { const id = PW.get(world, x, y) & ID_MASK; return id !== M.AIR && id !== M.WATER; };
  function caveBase(world, chamber, side) {
    const style = (world.styles && world.styles[side]) || 'modern';
    const col = CB[style] || CB.modern;
    const floorY = chamber.y + Math.round(chamber.halfH * 0.55);
    let x0 = Math.round(chamber.x - chamber.halfW * 0.74), x1 = Math.round(chamber.x + chamber.halfW * 0.74);
    // The pad keeps clear of the chamber's pool: it stops 6 short of standing water.
    for (let x = Math.round(chamber.x); x >= x0; x -= 1) if ((PW.get(world, x, floorY + 1) & ID_MASK) === M.WATER) { x0 = x + 6; break; }
    for (let x = Math.round(chamber.x); x <= x1; x += 1) if ((PW.get(world, x, floorY + 1) & ID_MASK) === M.WATER) { x1 = x - 6; break; }
    if (x1 - x0 < 60) return null;
    const mid0 = Math.round((x0 * 2 + x1) / 3), mid1 = Math.round((x0 + x1 * 2) / 3);
    let padCells = 0;
    for (let x = x0; x <= x1; x += 1) {
      // The middle third is cleared to head height - a turret's on its base, N103 (formations there
      // give way to the pad; the ones either side stay as the cave's own decoration).
      if (x >= mid0 && x <= mid1) {
        for (let y = floorY - 48; y < floorY; y += 1) if (solidAt(world, x, y)) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setLayer(world, 'deco', x, y, 0); }
      }
      // The floor: filled up from the bowl's rock in solid courses, flagged on top.
      let depth = 0;
      while (depth < 60 && !solidAt(world, x, floorY + depth)) depth += 1;
      for (let d = 0; d < depth + 2; d += 1) {
        const y = floorY + d;
        let c = d === 0 ? ((x & 3) === 0 ? col.floorLit : col.floor) : d === 1 ? col.bandDeep : (y & 7) === 0 || (x + ((y >> 3) & 1) * 4) % 9 === 0 ? col.bandDeep : col.band;
        // The fill fades towards the rock with depth: only the top courses read built.
        if (d > 2) c = mix(c, RAW.rock, Math.min(0.75, (d - 2) * 0.06));
        PW.set(world, x, y, M.FOUNDATION, { quiet: true });
        PW.setLayer(world, 'paint', x, y, rgb(c));
        PW.setLayer(world, 'deco', x, y, 0);
      }
      padCells += 1;
      // The back of the base: a smoothed wall band over the pad, so it reads built and holds the
      // lamplight; a thin trim line along its top.
      let roof = floorY - 1;
      while (roof > floorY - 44 && !solidAt(world, x, roof - 1)) roof -= 1;
      for (let y = Math.max(roof, floorY - 34); y < floorY; y += 1) {
        const band = y === Math.max(roof, floorY - 34) ? col.trim : mix(RAW.rock, col.band, 0.55 - (floorY - y) * 0.008);
        if (!solidAt(world, x, y)) PW.setLayer(world, 'back', x, y, rgb(tone(band, 0.5)));
      }
      // The lower walls beside the pad: smoothed with the lining colour where the rock faces in.
      for (let y = floorY - 26; y < floorY; y += 1) {
        for (const dx of [-1, 1]) {
          if (solidAt(world, x + dx, y) && !solidAt(world, x, y)) PW.setLayer(world, 'paint', x + dx, y, rgb(col.band));
        }
      }
    }
    PW.settlementTools.tunnelLamps(world, x0, x1, floorY - 30, 72);
    // Cheaper than a surface base, sized by the cave: how many it deploys, what POP it needs.
    const area = Math.round(Math.PI * chamber.halfW * chamber.halfH * 0.5);
    const capacity = Math.max(2, Math.min(8, Math.round(area / 2600)));
    const record = { side, style, x: Math.round(chamber.x), y: floorY, x0, x1, capacity, popNeed: capacity * 2,
      area, padCells, chamber };
    (world.caveBases = world.caveBases || []).push(record);
    return record;
  }

  // ---- Halls and rooms (N88, the user's tunnel and room-type photos) ---------------------------------
  // A tunnel laid out as the user's references show them: narrow hallways that open, through a door
  // frame, into bigger rooms with higher roofs - rooms of every size - and on into the next hallway.
  //   hallways: 'corridor' (cast concrete, a chequer-plate walkway, ducts and pipes - T2, T7, T9),
  //             'gallery' (sprayed concrete, strip lights in the wall, a gutter grating - T3),
  //             'drift' (a mine drift: timber sets, rails underfoot - R1), 'tube' (a bored tube of
  //             concrete segment rings, rails - R5);
  //   rooms:    'cavern' (raw rock with blockhouses built inside - T6), 'vault' (a ribbed vaulted hall
  //             - R2), 'canal' (a canal hall, the water along its quay - R3, R4), 'hub' (arched side
  //             passages opening off it - R6), 'hangar' (the great vault, off a vehicle drive - T8);
  //   doors:    'blast' (a steel blast door's frame, hazard striped - T5), 'steel' (a heavy steel
  //             frame - T7), 'gate' (an arched grille gate - T6), 'timber' (a timber set - R1).
  // Each faction still lines and fits its tunnels its own way when they develop; the types are worked
  // into its back wall (and the door frames stand in front of it, as fixtures).
  const HALLS = ['corridor', 'gallery', 'drift', 'tube'];
  const ROOMS = ['cavern', 'vault', 'canal', 'hub'];
  const DOOR_FOR = { corridor: 'steel', gallery: 'blast', drift: 'timber', tube: 'gate' };
  // planTunnel(world, { x, floor, dir, length, seed, vehicle }) -> { sections, doors }
  //   sections: [{ kind: 'hall' | 'room', type, x0, x1, floor, top }] - floor the row the floor is
  //   under (a man stands on floor); doors: [{ x, type, floor, top }] where a hall meets a room.
  function planTunnel(world, opts) {
    const random = PW.createRandom((opts.seed || 1) * 977 + 13);
    const between = (a, b) => Math.round(a + random() * (b - a));
    const dir = opts.dir < 0 ? -1 : 1, floor = Math.round(opts.floor), vehicle = !!opts.vehicle;
    const sections = [], doors = [];
    let at = Math.round(opts.x), left = opts.length || 1200, hall = true, nh = 0, nr = 0;
    while (left > 60) {
      let kind, type, len, height;
      if (hall) {
        kind = 'hall';
        type = opts.halls ? opts.halls[nh % opts.halls.length] : HALLS[(between(0, 99) + nh) % HALLS.length];
        nh += 1;
        len = Math.min(left, between(70, 240));
        height = vehicle ? between(46, 52) : between(34, 42);
      } else {
        kind = 'room';
        const big = vehicle && random() < 0.3;
        type = big ? 'hangar' : opts.rooms ? opts.rooms[nr % opts.rooms.length] : ROOMS[between(0, ROOMS.length - 1)];
        nr += 1;
        // (rooms vary in size: the user's) - a guard post's chamber to a hall the length of a street
        len = Math.min(left, big ? between(360, 560) : between(100, 520));
        height = big ? between(130, 160) : between(60, 140);
      }
      const x0 = dir > 0 ? at : at - len, x1 = dir > 0 ? at + len : at;
      sections.push({ kind, type, x0, x1, floor, top: floor - height });
      if (sections.length > 1) {
        const a = sections[sections.length - 2], b = sections[sections.length - 1];
        const h = a.kind === 'hall' ? a : b;
        doors.push({ x: dir > 0 ? b.x0 : b.x1, type: DOOR_FOR[h.type] || 'steel', floor, top: h.top });
      }
      at += dir * len; left -= len; hall = !hall;
    }
    return { sections, doors, dir, floor };
  }
  // Dig the plan for the network: each hall one box, each room a vault - its middle at full height,
  // its shoulders lower, so the roof steps down to its walls - then the door frames.
  function carveTunnel(world, net, plan, opts = {}) {
    const T = state(world), cells0 = net.cells;
    for (const s of plan.sections) {
      const span = { x0: s.x0, x1: s.x1, top: s.top, floor: s.floor, kind: s.kind, type: s.type };
      const boxes = [];
      if (s.kind === 'hall') boxes.push([s.x0, s.top, s.x1, s.floor - 1]);
      else {
        const w = s.x1 - s.x0, h = s.floor - s.top, shoulder = Math.min(48, Math.round(w * 0.18)), low = Math.round(h * 0.72);
        boxes.push([s.x0, s.floor - low, s.x0 + shoulder, s.floor - 1]);
        boxes.push([s.x0 + shoulder, s.top, s.x1 - shoulder, s.floor - 1]);
        boxes.push([s.x1 - shoulder, s.floor - low, s.x1, s.floor - 1]);
      }
      for (const [x0, y0, x1, y1] of boxes) {
        const r = digBox(world, net, x0, y0, x1, y1, { kind: s.kind === 'hall' ? 'drift' : 'room' });
        // (the type's art reads from the roof as dug - raised a row or so, N109)
        if (r.ok) { r.segment.type = s.type; r.segment.span = span; span.top = Math.min(span.top, r.segment.y0); }
      }
    }
    for (const d of plan.doors) doorFrame(world, net, d);
    // N103: a turret on its base in each room (60 rows and more: room for it), set back from the door
    // it guards - the one it was come at by, along the way the tunnel runs
    let turrets = 0;
    if (PW.mounts && opts.turrets !== false) for (const s of plan.sections) {
      if (s.kind !== 'room') continue;
      const door = plan.dir > 0 ? s.x0 : s.x1;
      const m = PW.mounts.room(world, s.x0, s.x1, s.floor, s.floor - s.top, { side: net.side || 'neutral', style: net.style,
        facing: -plan.dir, near: door + plan.dir * 70 });
      if (m) { m.network = net.id; turrets += 1; }
    }
    return { cells: net.cells - cells0, segments: T.segments.length, turrets };
  }
  // A door frame where a hall meets a room: two posts and a lintel at the hall's roof, drawn as a
  // fixture over the back wall (development paints round it).
  const DOOR = { blast: { post: [62, 66, 72], lit: [96, 102, 110], stripe: [191, 123, 25], dark: [38, 36, 32] },
    steel: { post: [48, 50, 56], lit: [84, 88, 96], stripe: [70, 74, 80], dark: [30, 32, 36] },
    gate: { post: [56, 58, 64], lit: [92, 96, 104], stripe: [40, 42, 48], dark: [24, 26, 30] },
    timber: { post: RAW.post, lit: RAW.postLight, stripe: RAW.postDark, dark: RAW.postDark } };
  function doorFrame(world, net, d) {
    const P = DOOR[d.type] || DOOR.steel, h = d.floor - d.top;
    const put = (x, y, c) => {
      if (!netAt(world, x, y)) return;
      PW.setLayer(world, 'back', x, y, rgb(c));
      PW.setFlag(world, x, y, FLAG.FIXTURE);
    };
    for (let y = d.top; y < d.floor; y += 1) {
      const rise = d.floor - 1 - y;
      for (let k = -4; k <= 4; k += 1) {
        const x = d.x + k, post = Math.abs(k) >= 2;
        if (!post && y > d.top + 3) continue;
        let c = Math.abs(k) === 4 ? P.dark : k === -3 || k === 2 ? P.lit : P.post;
        // (a blast door's frame is hazard striped up its jambs; a gate's arch closes over the top)
        if (d.type === 'blast' && post && mod(rise + k, 8) < 4) c = P.stripe;
        if (d.type === 'gate' && y <= d.top + 6 && Math.abs(k) <= 1) c = P.lit;
        put(x, y, c);
      }
    }
    if (d.type === 'gate') {
      // (the grille: bars across the arch's upper part, in front of the room's dark)
      for (let y = d.top; y < d.top + Math.round(h * 0.28); y += 1) for (let k = -14; k <= 14; k += 3) put(d.x + k, y, P.post);
    }
  }
  // The room or hall type worked into a developed back wall cell (over the faction's own).
  function typeBack(net, seg, x, y, c) {
    const s = seg.span;
    if (!s) return c;
    const rise = s.floor - 1 - y, fromTop = y - s.top, along = x - s.x0, w = s.x1 - s.x0;
    const dim = (k) => tone(c, k);
    switch (s.type) {
      case 'corridor':
        if (rise <= 1) return mod(x + y, 3) === 0 ? [150, 154, 158] : [118, 122, 126];                    // chequer plate
        return c;
      case 'gallery': {
        if (rise <= 1) return mod(x, 4) === 0 ? [40, 42, 46] : [76, 80, 84];                                // gutter grating
        if (mod(along, 64) === 32 && rise > 8 && rise < 20) return [236, 246, 250];                          // strip lights
        const g = PW.hash2(x >> 1, y >> 1) & 15;
        return g < 3 ? dim(0.86) : g > 13 ? dim(1.1) : c;                                                    // shotcrete
      }
      case 'drift': {
        const u = mod(along, SET_PITCH);
        if (rise <= 2 && rise >= 1 && mod(along, 9) < 2) return RAW.postDark;                                // sleepers
        if (rise === 2) return [60, 62, 66];                                                                 // rail
        if (u <= 2 && fromTop > 2) return u === 1 ? RAW.post : RAW.postDark;                                 // timber set
        if (fromTop <= 2) return RAW.plank;
        return c;
      }
      case 'tube': {
        const ring = mod(along, RING);
        if (rise === 2) return [70, 72, 78];
        if (rise <= 1 && mod(along, 8) < 2) return [56, 50, 44];
        if (ring === 0) return [70, 74, 80];
        if (ring === 1) return [150, 156, 162];
        if (fromTop >= 4 && fromTop <= 8 && mod(fromTop, 2) === 0) return [52, 56, 62];                     // cable racks
        return c;
      }
      case 'cavern': {
        // (raw rock left as found, a blockhouse or two built against it)
        const cab = cabinAt(s, x, rise);
        if (cab) return cab;
        const g = PW.hash2(x >> 2, y >> 2) & 15;
        return g < 4 ? [58, 52, 46] : g > 12 ? [92, 84, 74] : [74, 67, 59];
      }
      case 'vault': {
        if (mod(along, 28) <= 1 && rise > 4) return mod(along, 28) === 0 ? dim(1.3) : dim(1.1);             // the ribs
        if (rise <= 2 && (PW.hash2(x, y) & 7) === 0) return [104, 100, 94];                                  // rubble
        return fromTop < 10 ? dim(0.7 + fromTop * 0.03) : c;
      }
      case 'canal': {
        // (the canal runs along the hall, behind its quay: dark water below the quay's edge)
        if (rise === 4) return [150, 150, 144];
        if (rise >= 5 && rise <= 18) return mod(x + (y >> 1) * 3, 23) === 0 ? [70, 110, 140] : [22, 40, 56];
        if (rise === 19 && mod(along, 60) < 3) return [40, 40, 44];                                          // bollards
        return c;
      }
      case 'hub': {
        // (arched passages off the hall, one every 90 cells, tiled round their mouths)
        const a = mod(along - 45, 90) - 45;
        const ah = Math.round((s.floor - s.top) * 0.62), half = 15;
        if (Math.abs(a) <= half + 2 && rise < ah + 2) {
          const inArch = Math.abs(a) <= half && (rise < ah - half || Math.hypot(a, rise - (ah - half)) <= half);
          if (inArch) return [14, 16, 20];
          return [40, 60, 120];                                                                               // blue tile trim
        }
        return c;
      }
      case 'hangar':
        if (rise <= 1 && mod(along, 40) < 24) return [214, 180, 56];                                         // guide lines
        if (mod(along, 40) <= 1 && rise > 6) return dim(1.25);
        return c;
      case 'road': {
        // N104: a mountain road tunnel's walls, after the motorway bores: the walkway's kerb low on
        // the wall, pale tiles to door height under an amber band, strip lights along the wall, jet
        // fans hung under the crown every 220 cells, an emergency niche - its green sign - every 250
        // (its floor slopes portal to portal: rows are read from the road under this column)
        // (the art is laid out in k=1 rows: each column's row and distance are read back at k=1, and a one-row
        // line is a band one k wide - the user's 12-17 4c, the road at the units' size)
        const f = s.floorAt ? s.floorAt(x) : s.floor, top = f - ROAD_CLEAR;
        const r = (f - 1 - y) * SCALE_K, ft = (y - top) * SCALE_K, al = along * SCALE_K, xk = x * SCALE_K;
        const at = (v, n) => v >= n && v < n + SCALE_K;
        if (r < 0) return c;
        const niche = mod(al, 250);
        if (niche >= 200 && niche < 230 && r >= 6 && r < 44) {
          if (r >= 38) return niche >= 206 && niche < 224 ? [46, 168, 92] : [36, 40, 38];                       // the green sign
          return at(niche, 200) || at(niche, 229) || at(r, 37) ? [70, 74, 72] : [28, 32, 30];                     // the niche
        }
        if (r <= 5) return at(r, 5) ? [198, 198, 190] : mod(xk, 12) < SCALE_K ? [104, 104, 98] : [132, 132, 126]; // walkway kerb
        if (r < 34) return mod(xk, 10) < SCALE_K || mod(r, 9) < SCALE_K ? [150, 156, 152] : [206, 212, 206];     // tiles
        if (r < 36) return [204, 152, 40];                                                                     // amber band
        const fan = mod(al, 220);
        if (ft >= 6 && ft <= 18 && fan >= 100 && fan < 140) {                                                    // jet fan
          if (at(ft, 6) || at(ft, 18)) return [58, 60, 64];
          return mod(fan, 5) < SCALE_K ? [40, 42, 46] : fan < 104 || fan > 135 ? [70, 72, 78] : [96, 100, 106];
        }
        if (ft >= 1 && ft < 6 && (at(fan, 108) || at(fan, 131))) return [70, 72, 76];                          // its hangers
        if (at(r, 52) && mod(al, 24) < 14) return [242, 246, 236];                                              // strip lights
        if (at(r, 51 - SCALE_K + 1) || at(r, 53)) return mod(al, 24) < 14 ? [180, 186, 176] : c;
        return ft < 10 ? dim(0.7 + ft * 0.03) : c;
      }
      default: return c;
    }
  }
  // (a cavern's blockhouses: small rendered huts against the rock, a door and a stencilled number)
  function cabinAt(s, x, rise) {
    const w = s.x1 - s.x0;
    for (const at of [0.22, 0.68]) {
      const cx = s.x0 + Math.round(w * at);
      if (w < 160 && at > 0.5) continue;
      const dx = x - cx;
      if (Math.abs(dx) > 22 || rise > 30) continue;
      if (rise === 30 || Math.abs(dx) === 22) return [176, 196, 186];
      if (dx >= -6 && dx <= 3 && rise < 22) return [40, 44, 46];                                             // door
      if (dx >= 8 && dx <= 18 && rise >= 12 && rise <= 20) return [34, 50, 52];                              // window
      return [150, 178, 168];
    }
    return null;
  }

  PW.tunnels = { RATE, LINE, SET_PITCH, RIB_PITCH, PROFILES, createNetwork, digBox, claimCell, slopeCrown, step, advanceTo, networkAt, networkOfOwner, stats, state, damaged, rush, paceOf, RUSH, devAt: devAtOf,
    netAt, devAtOf, rawBack, devBack, caveBase, planTunnel, carveTunnel, HALLS, ROOMS };
})();
