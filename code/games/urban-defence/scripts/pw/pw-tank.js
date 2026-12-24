'use strict';
// Tanks (N10, N71, N72), after the user's TankMovement and TankAim GIFs, drawn at their real size
// (a cell is about 7 cm: a main battle tank's hull about 116 cells long, 2.44 m to its turret roof,
// its sight and weapon station low on it - 36 cells - under a gate hall's 36 clear). Every army's tank is the one design (N158, the user's,
// after their references - the Leopard 2A6, the M1A2, the Merkava IV): a long low hull under full
// skirts on seven road wheels, a wedge turret with a long bustle, its rack and a ball-and-chain
// curtain under it, smoke dischargers on its cheeks, a gunner's sight and a remote weapon station
// on its roof, and a long gun with a thermal sleeve - the armies told apart by their colours alone,
// each its own palette over the same disruptive pattern (DESIGN, STYLES). In two parts, as the user
// asked:
// - the hull and its running gear: each road wheel finds the ground under it on its own spring
//   (SPRING_UP / SPRING_DOWN cells of travel), the hull lies along the line through them, and the
//   track belt wraps the wheels as they lie - so the tracks always follow the ground under them.
//   The track's links and the wheels' spokes run round with the ground covered, a cell at a time
//   and as they roll (they never slide on it) - the user's 12-17, not the GIF's three-frame step. The hull is the same both ways round
//   (N72): it never turns round - to go the other way it just drives the other way.
// - the turret and its long gun: the turret sits on the hull and tilts with it (N71); it turns to
//   face the way the tank goes, or its target - only the turret turns. The gun is laid on its
//   target (or level ahead) in the world's frame, but only within its own reach of the hull: from
//   GUN_DOWN below the hull's line to GUN_UP above it, so it never dips into the hull nose-up nor
//   points at the sky nose-down - its range follows the hull (N71).
// A tank drives left or right only, reaching its top speed in 1.5 s, slower uphill - crawling up
// the steepest. It climbs slopes up to MAX_SLOPE and steps up to STEP cells, goes down slopes up to
// MAX_DESCENT and drives off a ledge up to DROP high, rolls over a trench up to TRENCH wide, and
// keeps going over a crest as it tips over it (the user's, 2026-11-30: tanks more versatile over
// bumps and steeper ground - short of a cliff). It will not go into a wall, a tunnel (it has no
// room there), deep water or over a higher edge; and where the ground is blown away from under it,
// it tips over the edge and falls.
// It drives right through its own side's buildings (N3, N72): all of them over their grade - walls,
// floors, stairs, piers - are nothing to it; it meets only the roads, the ground and a building's
// floor at grade, which bears it. An enemy's buildings, and ruins, it rams (N72, N77): what its hull
// meets is crushed and thrown on ahead, trees and street furniture knocked down, and it grinds on
// through, slowed by what it crushes; the building takes the push and, pushed over more than its
// storeys hold, goes over the way the tank drives (see pw-structure). Loose debris it drives over
// is flattened under its tracks into a hard layer of rubble.
// Each side's tanks are a real army's of its region (as its troopers are - see pw-unit-art):
//   modern - a US M1 Abrams: sand tan, an angular turret with a long bustle, side skirts, 7 wheels;
//   asian  - a PLA Type 99: olive green with digital camouflage, a long wedge turret, 6 wheels;
//   gothic - a Ukrainian T-64: dark green, a rounded turret, blocks of reactive armour on its
//            glacis and turret front, a white cross on its turret side, 6 small wheels.
(function () {
  const PW = window.PW;
  const { M, ID_MASK } = PW;
  const FENCE = PW.FLAG.FENCE || 0;   // (N89: a base's fences and T-walls - WGM's flag)
  // (the game's scale - pw-core's PW.SCALE: every length and rate in cells is today's over k, sc a
  // float, sci whole cells never under 1; k = 1 as before. The numbers in the comments are k = 1's)
  const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
  // (its body - its hull, wheels, turret and gun, the drawing of them, and what it climbs, noses off,
  // bridges and fords as a body its size does - over the unit scale too: PW.SCALE.unit, the user's
  // 2026-12-06, smaller against the world at ?scale=2; KB the body's cells of today a cell, bc a float,
  // bci whole cells never under 1. Its speeds, its gun's reach, its weight and its blows stay the world's)
  const UNIT = (PW.SCALE && PW.SCALE.unit) || 1, KB = K * UNIT;
  // (its real size - the user's, 2026-12-06: against the 1.8 m soldier, a main battle tank's hull about
  // 7.5 m long and 2.4 m to its turret roof, the same design: the design's hull, 117 of its cells long
  // and 35 to its roof, drawn 104 long and 33 high at scale 1 - KX of the design's cells a cell along
  // it, KY up it; bx along, bc up and for the rest - its wheels round, its chips and scars)
  const SIZE_X = 117 / 104, SIZE_Y = 35 / 33, KX = KB * SIZE_X, KY = KB * SIZE_Y;
  // (what it climbs, noses off, bridges and fords stays the world's as it was: STEP, DROP, TRENCH, DEEP - the
  // user's, 2026-12-06: the tanks smaller, their reach over the land as before)
  const bc = (n) => n / KY, bci = (n) => Math.max(1, Math.round(n / KY));
  const bx = (n) => n / KX, bxi = (n) => Math.max(1, Math.round(n / KX));
  // (a sprite cell's coordinate in the design's - today's - cells: the design's cell under its
  // middle - of the two there, the one nearer 0, so a cell and its mirror, x and -x - 1, stay each
  // other's; along it over KX, up it over KY)
  const desOf = (k) => (n) => { const p = (n + 0.5) * k; return p >= 0 ? Math.ceil(p) - 1 : Math.floor(p); };
  const desX = desOf(KX), des = desOf(KY);

  // (the user's, 2026-12-07 - tanks faster, and across steeper ground: 80 cells/s over k, 33 km/h against
  // the 1.8 m soldier, half again as quick as the nimble troops' walk so they lead their men; it was
  // 54.9, N107)
  const VMAX = sc(80);          // cells/s top speed
  const ACCEL = VMAX / 1.5;     // cells/s^2: from rest to top speed in 1.5 s
  const BRAKE = VMAX / 0.6;     // cells/s^2 to a stop
  // (it loses its pace climbing by the sine of the slope - never under SLOPE_FLOOR of it on ground it
  // climbs at all: on steep ground it slows, it never stops dead - the user's, 2026-12-07)
  const CLIMB = 0.7, SLOPE_FLOOR = 0.3;
  // (the user's, 2026-11-30 - tanks more versatile, short of a cliff: what is steeper or higher than
  // these stays a wall to it, as a mine's shaft and deep water do; the land's own grade is the
  // terrain's, not these - see pw-gen-terrain; the valley walls stand steeper, the rim a cliff)
  const MAX_SLOPE = 70;         // degrees it climbs, at most (was 60, 2026-11-30; 43, N72O)
  // (at the scale whole cells rounded down, never up)
  const STEP = Math.max(1, Math.floor(35 / K));   // cells it climbs straight up at most, of ground and rubble - 2.5 m (was 22, N107: a bank 1.6 m high)
  // (and of a building's own cells - a fallen storey's stub, a plinth, a foundation standing proud: a
  // storey's clear height less a cell at most, so it never mounts a storey - the user's (a), 2026-12-07)
  const STEP_BUILT = Math.max(1, Math.floor(22 / K));
  // (a drop deeper than it climbs back out of - STEP - is looked at as a trench first: a slot between
  // two lots, its far lip near its near one, is bridged, never a ledge it noses down into and stays in)
  const DROP = Math.max(1, Math.floor(42 / K));   // cells it drives off a ledge, nose down onto the ground below, at most (was 35, then 16)
  const MAX_DESCENT = 75;       // degrees it goes down at most, a face falling more than a DROP (it stops at its brink)
  const TRENCH = sci(30);       // cells across a trench or a crack it rolls over at most, its hull bridging it
                                // on the lips - 2.1 m (an Abrams is rated for 2.7)
  const LOOK = sci(96);         // cells ahead of its leading wheel it looks at the ground (room to brake, and
                                // to tell a slope a degree over MAX_SLOPE: a cell in 60)
  const NOSE = bx(60);          // cells from its middle its nose and lower plate reach, and a little
  const DEEP = sci(36);         // cells of water it fords at most (N107, the user's: through a pond's dip
                                // like the one in their screenshot, some 30 deep - its hull's height)
  // In water (N82; see wade): what of its hull is under the surface bears its weight off its tracks
  // and drags on it.
  const BUOY = 0.8;             // of its weight a hull wholly under water has borne off its tracks
  const WATER_DRAG = 2;         // /s: how hard water running past its hull drags it along, wholly under
  const WADE_SLOW = 0.55;       // of its top speed it loses wholly under water
  const GRIP = sc(84);          // cells/s^2 its tracks hold against a push, on dry ground (0.6 g)
  const FLOW = sc(60);          // cells/s a body of water on the move runs at (pw-sim's surge)
  const SPRING_UP = bc(5), SPRING_DOWN = bc(4);   // cells of travel each road wheel has, up and down (a float: the springs are)
  const WHEEL = bc(6);          // cells a road wheel's radius (about 0.85 m across)
  const MAX_TILT = 85;          // degrees the hull lies over at most, on its wheels
  const TIP = 3;                // rad/s^2 it tips over an edge with nothing under its middle
  const TIP_MAX = 80;           // degrees it tips to on the edge before it slides off it and falls
  const GUN_UP = 60, GUN_DOWN = 6;   // degrees the gun lays above and below the hull's line
  const SLEW = 1.4;             // rad/s the gun is laid at
  const TURN = 0.9;             // s the turret takes to turn round (half a turn)
  // Fighting (N77): its gun, its armour, and what is left of it.
  const RELOAD = 3.2;           // s between its rounds (its loader's drill)
  const RECOIL = 0.35;          // s its gun takes to run back and out again after a round
  const KICK = bx(7);           // cells the gun runs back into its mantlet
  const ARMOUR = 100;           // what its armour takes (see hurt): a dart through it does 60
  const SMOKES = 60, BURNS = 30;   // its armour's worth left under which it smokes from its engine deck, and burns
  const BURN_OUT = 14;          // s its wreck burns
  const G = PW.GRAVITY || sc(260);
  const deg = Math.PI / 180;

  // ---- The look --------------------------------------------------------------------------------------
  // Every army's tank is the one design (N158 - DESIGN), each army its own palette (the user's: each
  // side its own colour palette): its paint's base and the other two tones of its disruptive pattern -
  // the same pattern on every army's tank - a dark for its fittings and shadows, and its running
  // gear's. (N128's war-zone look: dull, dark and low in colour, as the war photos' armour; the 22%
  // less colour over all is pw-look's, at draw time)
  const STYLES = {
    modern: { base: [134, 126, 106], light: [148, 140, 118], deep: [112, 102, 84], dark: [96, 88, 73], wheel: [68, 66, 62] },   // (desert sand)
    asian: { base: [76, 82, 56], light: [90, 95, 66], deep: [60, 64, 44], dark: [47, 51, 36], wheel: [55, 58, 51] },          // (olive drab)
    gothic: { base: [72, 75, 78], light: [86, 89, 92], deep: [56, 58, 61], dark: [42, 44, 46], wheel: [54, 56, 58] },         // (gunmetal grey)
  };
  // The design: the hull's roof (deck) in cells over the track's bottom run - the turret stands 11 on
  // it; its seven road wheels, the outer ones `span` either side of its middle; its skirts over the
  // tracks (u from, u to, v from, v to); the gun's length; and the turret's side (t along it, s down
  // from its ring on the hull's roof) - a wedge forward of its roof, a long bustle behind it (its plan,
  // its half-width across at each t: see PLAN). (All of it - and the art's shapes and paint below,
  // PLAN, the turret's solid - in today's cells, k = 1's: the sprites take it at the game's scale,
  // a cell what is under its middle - see sprite, solidOf - and the hull's geometry is scaled where
  // artOf reads it.)
  const DESIGN = { deck: 24, wheels: 7, span: 46, skirt: [-50, 50, -18, -9], barrel: 80,
    turret: [[-40, -4], [-39, -10], [4, -11], [30, -6], [29, -2], [24, 0], [-26, 0], [-27, -4]] };
  const rgb = (c, k = 1) => PW.abgr(Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k));
  const TRACK = [44, 42, 38], LINK = [74, 72, 66], RUBBER = [34, 33, 31], HUB = [104, 100, 92];
  const IRON = [40, 40, 42], LAMP = [170, 164, 136];   // (tow hooks, the weapon station's gun; the lamps)
  const inPoly = (poly, x, y) => {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i, i += 1) {
      const [xi, yi] = poly[i], [xj, yj] = poly[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  // A sprite: a grid over [x0, x1] x [y0, y1] of colours (0: empty), shaded with the world's light
  // from above: top edges lit, bottom edges dark. (Its bounds in the world's cells; its shape and
  // colour the design's, in today's: a cell takes the shape at its middle, k of today's cells over,
  // and the paint of the design's cell there - see des)
  function sprite(x0, y0, x1, y1, shape, colour) {
    const w = x1 - x0 + 1, h = y1 - y0 + 1, px = new Uint32Array(w * h), on = new Uint8Array(w * h);
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) if (shape((x + 0.5) * KX, (y + 0.5) * KY)) on[(y - y0) * w + (x - x0)] = 1;
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
      const k = (y - y0) * w + (x - x0);
      if (!on[k]) continue;
      const up = y > y0 && on[k - w], down = y < y1 && on[k + w], side = x > x0 && x < x1 && on[k - 1] && on[k + 1];
      const light = !up ? 1.22 : !down ? 0.66 : !side ? 0.82 : 1 - (y - y0) / h * 0.18;
      px[k] = colour(desX(x), des(y), light);
    }
    return { x0, y0, x1, y1, w, h, px };
  }
  const at = (s, x, y) => (x < s.x0 || y < s.y0 || x > s.x1 || y > s.y1 ? 0 : s.px[(y - s.y0) * s.w + (x - s.x0)]);
  // (its disruptive pattern: blotches about 9 cells across and 6 high, their edges ragged - the same
  // on every army's tank, in its own palette's three tones; low in contrast, so its shape reads first)
  const toneAt = (st, x, y) => {
    const bx = Math.floor((x + 512 + (PW.hash2(y >> 2, 7) & 3)) / 9), by = Math.floor((y + 512 + (PW.hash2(x >> 2, 11) & 3)) / 6);
    const h = PW.hash2(bx * 13 + 5, by * 17 + 3) % 5;
    return h === 3 ? st.light : h === 4 ? st.deep : st.base;
  };
  const ART = new Map();
  function artOf(style) {
    let a = ART.get(style);
    if (a) return a;
    const st = STYLES[style] || STYLES.modern;
    // The hull (u along it, v down; v = 0 the bottom of the track's run under it), the same at both
    // ends: its upper body, a sloped plate and a lower plate at each end, the fenders over the
    // tracks, and its skirts.
    const { deck, skirt } = DESIGN;
    const body = [[-58, -19], [-32, -deck], [32, -deck], [58, -19], [58, -18], [53, -16], [-53, -16], [-58, -18]];
    // (a cell's distance along from the middle, the same for a cell and its mirror: cells x and
    // -x - 1 are each other's)
    const along = (x) => Math.abs(x + 0.5) - 0.5;
    // (the body tested on its |u|: a cell and its mirror come out alike even where an edge runs
    // through cell corners; the skirts' lower edge scalloped over each wheel's hub)
    const hull = sprite(-bxi(60), -bci(30), bxi(60), -bci(6), (u, v) => inPoly(body, Math.abs(u), v) || (u >= skirt[0] && u <= skirt[1] && v >= skirt[2] && v <= skirt[3] - ((Math.floor(Math.abs(u)) & 7) === 0 ? 1 : 0)), (u, v, light) => {
      let c = toneAt(st, u, v), k = light;
      const au = along(u);
      if (v === -17 || v === -18) k *= 0.62;                                  // (the fender's edge)
      if (v > -17) {
        k *= 0.9;
        if (au % 12 === 6) c = st.dark;                                        // (the skirts' panels, joined)
        else if (v === skirt[3] - 2 && au % 4 === 1) c = st.dark;              // (and bolted along their foot)
      }
      if (v < -18 && (au === 20 || au === 40)) k *= 0.78;                      // (the upper hull's plates)
      if (au >= 54 && au <= 55 && (v === -17 || v === -18)) { c = IRON; k = 1; }  // (its tow hooks)
      if (au >= 49 && au <= 51 && v === -20) { c = LAMP; k = 1; }             // (its lamps)
      if (au === 57) k *= 0.8;
      return rgb(c, k);
    });
    // The turret, facing right (t forward, s down across it; s = 0 its ring on the hull's roof): its
    // side (DESIGN.turret), the mantlet the gun pivots in, the gunner's sight and the remote weapon
    // station on its roof, and the chains hung under its bustle - see solidOf.
    const shape = DESIGN.turret;
    // (its side's paint at cell (t, s), lit by `light`: its pattern; the smoke dischargers in a row on
    // its cheek; the bustle's rack and what is stowed in it; its plates' seams - the turret's look from
    // every side: see makeTurnFrame)
    const turretColour = (t, s, light) => {
      let c = toneAt(st, t, s), k = light;
      if (t >= 11 && t <= 18 && s >= -9 && s <= -8) { c = st.dark; if ((t - 11) % 3 !== 2) k *= 0.72; }
      else if (t <= -30 && s >= -10 && s <= -5) c = (t + 40) % 4 === 0 || s === -10 || s === -5 ? st.dark : st.deep;
      else if (t === -18 || t === 2) k *= 0.8;
      return rgb(c, k);
    };
    const turret = sprite(-bxi(41), -bci(15), bxi(32), 0, (t, s) => inPoly(shape, t, s) || (t >= 24 && t <= 31 && s >= -9 && s <= -3), turretColour);
    // (road wheels evenly along the hull; a sprocket at one end and the idler at the other, the
    // same, raised; small return rollers under the belt's top run - in the world's cells, as all
    // of what follows is: the design's at the game's scale; its height, a count of rows, whole)
    const wheels = Array.from({ length: DESIGN.wheels }, (_, k) => bx(-DESIGN.span + (2 * DESIGN.span) * k / (DESIGN.wheels - 1)));
    a = { style, st, hull, turret, turretColour, shape, wheels, R: WHEEL, sprocket: [bx(-52), bc(-9), bc(6)], idler: [bx(52), bc(-9), bc(6)], rollers: [-30, 0, 30].map((u) => [bx(u), bc(-13), bc(1.5)]),
      trunnion: [bx(20), bc(-6)], barrel: bx(DESIGN.barrel), ring: [0, bc(-deck + 1)], height: bci(deck + 11), nose: Math.ceil(NOSE - bx(DESIGN.span)),
      barrelC: rgb(st.base, 0.95), barrelD: rgb(st.dark, 0.85), barrelL: rgb(st.base, 1.18) };
    ART.set(style, a);
    return a;
  }

  // ---- A tank on the ground ----------------------------------------------------------------------------
  // (what bears a tank: the ground, rubble and what is built - not water, smoke or cover, which it
  // passes like a trooper does, at another depth)
  const { phase, passable, hardness } = PW.mat, POWDER = PW.PHASE.POWDER;
  const isSupport = (m) => { const id = m & ID_MASK; return phase[id] >= POWDER && !passable[id]; };
  // A building's gate piers (N3): kept by column, x -> [y0, y1, side, kind, building, ...], made
  // again when the buildings change (and every second). A building's side: its faction. (For the
  // vehicle lanes' probes: a tank passes all of its own side's buildings now - see meets.)
  let gateCache = { list: null, n: -1, at: -1e9, map: new Map() };
  function gatesOf(world) {
    const list = world.buildings || [], now = world.tick || 0;
    if (gateCache.list === list && gateCache.n === list.length && now - gateCache.at < 60) return gateCache.map;
    // (each column's spans: y0, y1, side, what passes there - PIER, every cell of a pier; HALL,
    // the stairs standing in the hall between its piers, up to the storey over it: the troops'
    // way up, a flight at the back of the hall, the lane at its front - and whose they are)
    const map = new Map(), add = (x, y0, y1, side, kind, id) => { let a = map.get(x); if (!a) map.set(x, a = []); a.push(y0, y1, side, kind, id); };
    for (const b of list) {
      const side = b && (b.faction || b.side);
      if (!side || !b.gates || !b.gates.length) continue;
      let gx0 = Infinity, gx1 = -Infinity;
      for (const g of b.gates) { add(g.x, g.y0, g.y1, side, PIER, b.id); gx0 = Math.min(gx0, g.x); gx1 = Math.max(gx1, g.x); }
      const { y0, y1 } = b.gates[0];
      for (let x = gx0 + 1; x < gx1; x += 1) add(x, y0, y1, side, HALL, b.id);
    }
    gateCache = { list, n: list.length, at: now, map };
    return map;
  }
  const PIER = 0, HALL = 1;
  // What a tank meets, cell by cell (N3, N72). Its own side's buildings it drives through as if they
  // were not there - all of them over their grade (b.ground): walls, floors, stairs, piers - meeting
  // only the roads and the ground, and a building's floor at grade, which bears it. An enemy's
  // building over its grade, and a ruin, it rams (see ram): no support for it, nor in its way - they
  // are crushed as its hull meets them - unless harder than RAM_HARD (a reinforced lining, a core:
  // they stop it). What a building is set into the ground with, beside its body - the retaining wall
  // of a cut into a hill, the steps up out of its forecourt (pw-foundations) - is ground to every
  // tank: it climbs those steps as it would the hill they hold back. Loose debris it flattens (see
  // flatten): no support either - its tracks press down through it to the ground.
  const RAM_HARD = 0.65;
  // What lies on a loose heap - a slab of paving, a lump of packed rubble, HEAP_SLAB
  // thick at most, on the heap or over a hollow it settled into, HEAP_GAP at most - is loose with it
  // to a tank: its tracks press it down into the heap, as the debris (the user's: little bumps are
  // nothing for tracks). It never stands over them as a roof, 'no room', nor holds them up a heap's
  // height over the ground the rest of the heap is pressed down to, 'drop'. (Unowned only: a
  // building's own is the building's - see meets.)
  const LIES = new Uint8Array(64);
  // (a town's paving too - its concrete skin, no one's: see pw-stability's PAVING)
  for (const id of [M.ASPHALT, M.ROADBED, M.RUBBLE, M.CONCRETE]) if (id !== undefined) LIES[id] = 1;
  const HEAP_GAP = bci(3), HEAP_SLAB = bci(8);
  function onHeap(world, x, y, id) {
    const { mat, width: W, height: H } = world;
    let b = y + 1, s = 1;
    while (b < H && s <= HEAP_SLAB && LIES[mat[b * W + x] & ID_MASK]) { b += 1; s += 1; }
    if (s > HEAP_SLAB) return false;
    for (let g = 0; g <= HEAP_GAP && b < H; g += 1, b += 1) {
      const under = mat[b * W + x] & ID_MASK;
      if (CRUSHED[under]) return true;
      if (PW.mat.phase[under] > PW.PHASE.GAS) return false;
    }
    return false;
  }
  const CRUSHED = new Uint8Array(64);
  for (const id of [M.DEBRIS, M.LOOSE_SOIL, M.LOOSE_STONE, M.ASH]) CRUSHED[id] = 1;
  const PLAIN = 0, GHOST = 1, RAMS = 2, FLAT = 3;
  // (over water within HEAP_SLAB cells, through nothing but loose stuff: afloat - see meets)
  function afloat(world, x, y) {
    const { mat, width: W, height: H } = world, phase = PW.mat.phase;
    for (let b = y + 1, s = 0; s <= HEAP_SLAB && b < H; s += 1, b += 1) {
      const u = mat[b * W + x] & ID_MASK;
      if (phase[u] === PW.PHASE.LIQUID) return true;
      if (!(CRUSHED[u] || phase[u] === PW.PHASE.POWDER)) return false;
    }
    return false;
  }
  // (earth over a building's cell buries it - see meets: up through the cells of owner o over (x, y),
  // BURY_LOOK at most, the first cell not its own unowned earth)
  const EARTH = new Uint8Array(64);
  for (const id of [M.GRASS, M.TOPSOIL, M.SOIL, M.CLAY, M.SAND, M.GRAVEL, M.STONE, M.FILL]) if (id !== undefined) EARTH[id] = 1;
  const BURY_LOOK = bci(16);
  function buried(world, x, y, o) {
    const { mat, width: W } = world;
    for (let yy = y - 1, k = 0; yy >= 0 && k < BURY_LOOK; yy -= 1, k += 1) {
      const oo = PW.getOwner(world, x, yy);
      if (oo === o) continue;
      return oo <= 0 && EARTH[mat[yy * W + x] & ID_MASK] === 1;
    }
    return false;
  }
  // (what cell (x, y), of stuff m, is to tank t: PLAIN - an ordinary cell; GHOST - its own side's
  // building; RAMS - to be crushed; FLAT - loose debris to press down)
  function meets(world, t, x, y, m) {
    const id = m & ID_MASK;
    if (CRUSHED[id]) return FLAT;
    // (a ruin's stuff, and a burnt-out hull - another tank's wreck: shoved and crushed out of its way,
    // slowed by it. A wreck stood every tank behind it 'no room' - hard as it is, harder than it rams
    // a wall - and round 2's left army piled up behind two of them on its base's plate, s3 at 8b0fcd7)
    if (id === M.RUIN || id === M.WRECK) return RAMS;
    const o = PW.getOwner(world, x, y);
    // (a barricade across a road tunnel - N104: its own side's it drives through, another's it runs over)
    if (o >= 50000) { const bar = PW.barricadeAt(world, x, y, m); return !bar ? PLAIN : t && t.side && bar.side === t.side ? GHOST : RAMS; }
    // (a loose grain or a crumb of soft ground afloat - water under it, or loose stuff on water: a raft
    // of wreck floating on a pond with sand come down on it - is pushed aside as the hull fords through,
    // never a roof over the pond's bed it drives on: one cell of sand on floating debris stood the
    // whole group's tanks at a pond's edge, 'no room', ?scale=2 seed 3. And one lying on a heap of loose
    // stuff - a cell of topsoil caught in a wreck's spill - is pressed down with it, as the paving on a
    // heap is: one such stood them 33 s at a base's edge, the same world)
    if (o <= 0 && (PW.mat.phase[id] === PW.PHASE.POWDER || SOFT[id]) && (afloat(world, x, y) || onHeap(world, x, y, id))) return FLAT;
    if (o <= 0) return LIES[id] && onHeap(world, x, y, id) ? FLAT : PLAIN;
    // (a building's cell buried - up through its own cells over it, earth: a footing or a foundation
    // course the works graded over, WGM's apron fill - is the ground's, to every tank: neither rammed nor
    // passed through, so the earth over it is never a roof over a pocket. A capital re-seated left its
    // old seat's concrete under a cover of topsoil, and taken for one to ram, it stood the enemy's hull
    // 'no room', ramming nothing: ?scale=2 seed 3, pw-vehicle. Under rubble or wreck it is not buried -
    // that is what came down on it - and a wall standing open to the sky is rammed as ever)
    if (buried(world, x, y, o)) return PLAIN;
    const b = world.buildings && world.buildings[o - 1];
    // (a foundation plate - Q14, the user's: the flat ground layer under a seed, a record of its own
    // with no side - is ground to every tank, its deck, head walls and piers: never rammed nor passed
    // through. Its deck stands over the record's ground, the deepest natural foot under it: taken
    // for a building's own cells, it was a wall to ram to every side)
    if (b && b.plate) return PLAIN;
    // (THREE LAYERS - v1's Q6, plan R2a, the user's: with the buildings behind the street a tank drives
    // through every built thing left in the middle, any side's - a fence, a T-wall, a mount, a ruin's
    // stub: never rammed, never a roof; its foundations ground as ever, under its ground line too - see
    // PW.builtPass. It shells an enemy's building as any round does)
    if (b && PW.builtOn() && (m & ID_MASK) !== M.FOUNDATION && y < (b.ground ?? Infinity)) return GHOST;
    // (a base's fence or T-wall - N89, the user's: its own side's it drives through, another's it runs
    // down, wherever round the base it stands)
    if (FENCE && b && (PW.getFlags(world, x, y) & FENCE)) return t && t.side && (b.faction || b.side) === t.side ? GHOST : RAMS;
    // (a ruined building's own cells standing out beyond its body - its wreck, still answering to it,
    // a stub of it proud of the street - are a ruin to every tank, its own side's too: rammed, as
    // little in its way as a ruin is)
    if (b && b.ruined && b.body && (x < b.body.left || x > b.body.right)) return id !== M.CORE && hardness[id] <= RAM_HARD ? RAMS : PLAIN;
    if (!b || !(y < b.ground) || !b.body || x < b.body.left || x > b.body.right) return PLAIN;
    if (t && t.side && (b.faction || b.side) === t.side) return GHOST;
    return id !== M.CORE && hardness[id] <= RAM_HARD ? RAMS : PLAIN;
  }
  // (does cell (x, y) bear tank t, or stand in its way?)
  const solidFor = (world, t, x, y, m) => isSupport(m) && (!t || meets(world, t, x, y, m) === PLAIN);
  // (a crust of paving or rubble no one owns, HEAP_SLAB thick at most, hanging over open air - a road's
  // bed left in the air when the ground under it was blown out, the town's concrete skin over a pit:
  // its hull breaks it, as it does a ruin's - see ram - never a roof it stands under. Under one such, a
  // road's bed 9 rows over a hollow, five tanks stood 'no room' up to 2.5 minutes, s3 at 12-14. With
  // the humps - see ahead)
  const breaks = (world, x, y, m) => {
    if (PW.TANK_HUMPS === false || !LIES[m & ID_MASK] || PW.getOwner(world, x, y) > 0) return false;
    const { mat, width: W, height: H } = world;
    const crust = (yy) => yy > 0 && yy < H && LIES[mat[yy * W + x] & ID_MASK] === 1 && PW.getOwner(world, x, yy) <= 0;
    let a = y, b = y;
    while (crust(a - 1) && y - a < HEAP_SLAB) a -= 1;
    while (crust(b + 1) && b - y < HEAP_SLAB) b += 1;
    if (b - a + 1 > HEAP_SLAB || b + 1 >= H) return false;
    return PW.mat.phase[mat[(b + 1) * W + x] & ID_MASK] <= PW.PHASE.GAS && !(PW.getFlags(world, x, b + 1) & PW.FLAG.BRIDGE);
  };
  // (soft ground - its lips pressed down under the tracks: see surface)
  const SOFT = new Uint8Array(64);
  for (const id of [M.GRASS, M.TOPSOIL, M.SOIL, M.CLAY, M.SAND, M.GRAVEL, M.LOOSE_SOIL, M.LOOSE_STONE]) if (id !== undefined) SOFT[id] = 1;
  const LIP_GAP = bci(2), LIP_THICK = bci(3);   // cells of pocket under a lip, and of lip, at most
  // (the top of what can bear a tank in column x, from `from`: the top of the ground `from` is in -
  // looked for up as far as it climbs and a little more, a wall higher than that given as that
  // height - or, `from` in the open, the ground under it, down as far as it might go; -1 if nothing.
  // under: the column is under its hull - a road wheel's, its track's - not one it looks at ahead)
  function surface(world, x, from, t, under = false) {
    const { mat, width: W, height: H } = world;
    if (x < 1 || x >= W - 1) return -1;
    const f = Math.max(1, Math.min(H - 1, Math.round(from))), y0 = Math.max(1, f - STEP - bci(4)), y1 = Math.min(H - 1, f + sci(120));
    const bears = (y) => solidFor(world, t, x, y, mat[y * W + x]);
    // (and a thin lip of soft ground jutting a cell or two over it - the edge of a bank's grass
    // over a pocket, a crust - is pressed down under its tracks: the top of the lip bears it, not
    // the ground under the pocket, the lip standing in its way)
    const lip = (y) => {
      for (let gap = 1; gap <= LIP_GAP; gap += 1) {
        const ly = y - gap - 1;
        if (ly <= y0) return -1;
        if (!bears(ly)) continue;
        if (!SOFT[mat[ly * W + x] & ID_MASK] || PW.getOwner(world, x, ly)) return -1;
        let thick = 1;
        while (thick <= LIP_THICK && ly - thick > y0 && bears(ly - thick)) thick += 1;
        return thick <= LIP_THICK ? ly : -1;
      }
      return -1;
    };
    const top = (y) => {
      for (;;) {
        while (y > y0 && bears(y - 1)) y -= 1;
        const l = lip(y);
        if (l < 0) return y;
        y = l;
      }
    };
    // (under its hull, the ground found with a pocket over it lower than the hull, roofed - a vault
    // under a floor, the hull pitched down off a bank onto the floor, its wheel looked for on the
    // hull's line through the floor - is the floor's: the hull could never stand in the floor. Its
    // nose's wheel read on the vault's bottom, the floor over it a roof, and the enemy's hull stood
    // 'no room' on a capital's floor, ?scale=2 seed 11, pw-vehicle. Ahead of it the same - a hump, see
    // ahead: the top of what stands over a pocket there lower than its hull is the ground it drives on,
    // if it climbs to it; an overhang whose top is higher than it climbs - a tunnel's roof, a cliff's -
    // stays a roof over the ground under it: 'no room')
    // (and over that top another such - lumps one on another, a pipe's casing under a slab of a plate's
    // gravel a row over it: the top of them all, each lower than its hull over the last. Ridden onto the
    // first only, the next stood a tank 'no room' 3 minutes, s11 at 12-14)
    // (a crust hanging over open air is no hump to ride onto: its hull breaks it - see breaks)
    const roofed = (y) => {
      if (!under || !t) return y;
      for (let gap = 1; gap < t.art.height; gap += 1) {
        const ry = y - gap - 1;
        if (ry <= y0) return y;
        if (bears(ry) && !breaks(world, x, ry, mat[ry * W + x])) { const r = top(ry); return r > y0 ? roofed(r) : y; }
      }
      return y;
    };
    if (bears(f)) return roofed(top(f));
    // (`from` just under what bears it - a wheel hanging on its spring under the lip of a floor it
    // rolls onto, the hull pitched down off a step onto it: that floor, a spring's travel over it at
    // most - never the ground under the floor, the tank through it; and a hump over that floor's top,
    // as over any ground found - see roofed. Found so, unroofed, a lump of concrete crust over a pocket
    // a row over a soil bank's lip stood two tanks 'no room', s3 at 12-14)
    for (let y = f - 1; y >= Math.max(y0, f - SPRING_UP - 1); y -= 1) if (bears(y)) return roofed(top(y));
    for (let y = f + 1; y <= y1; y += 1) if (bears(y)) return roofed(y);
    return -1;
  }
  // (where a road wheel's rim meets the ground: the highest of the ground across its lower arc, so
  // it rolls up onto the corner of a step rather than dropping into it, and bridges a crack)
  // (the columns sci(4) either side of its hub: -4 to 4 at k = 1)
  const ARC = Array.from({ length: 2 * bci(4) + 1 }, (_, i) => i - bci(4)).map((d) => [d, WHEEL - Math.sqrt(WHEEL * WHEEL - d * d)]);
  function wheelGround(world, x, from, t) {
    let best = -1;
    for (const [d, lift] of ARC) {
      const y = surface(world, Math.round(x) + d, from, t, true);
      if (y >= 0 && (best < 0 || y + lift < best)) best = y + lift;
    }
    return best;
  }
  let current = null;
  // (spec.facing: the way its turret faces, -1 / +1; spec.side: its side, whose gates it passes)
  let tankN = 0;
  function create(world, spec) {
    const art = artOf(spec.style || 'modern'), facing = spec.facing || 1;
    const x = spec.x, y = spec.y ?? world.groundTop[Math.round(x)];
    const t = { kind: 'tank', art, style: art.style, side: spec.side || null, x, y, facing, angle: 0, spin: 0,
      v: 0, vy: 0, drive: 0, travel: 0, falling: false, tipping: false, blocked: '', dead: false,
      springs: new Float32Array(art.wheels.length), contact: new Uint8Array(art.wheels.length),
      target: null, elevation: 0, turning: 0,
      hp: ARMOUR, ammo: spec.ammo || 'he', reload: 0, recoil: 0, rear: -facing, scars: [], fumes: 0, hurtBy: '',
      holes: null, chipped: 0, seed: ++tankN, wet: 0, flow: 0, swept: 0 };
    (world.tanks || (world.tanks = [])).push(t);
    current = world;
    settle(world, t, 0);
    return t;
  }
  // (the hull's frame: u along it - to the right on level ground - v down across it)
  const dirOf = (t) => [Math.cos(t.angle), Math.sin(t.angle)];
  function toWorld(t, u, v) {
    const c = Math.cos(t.angle), s = Math.sin(t.angle);
    return [t.x + u * c - v * s, t.y + u * s + v * c];
  }
  // Lay the tank on the ground under it: each wheel finds the ground in its column; the hull lies
  // along the line through them (least squares, held within MAX_TILT, resting on the highest), and
  // each wheel takes up the rest on its spring. With its wheels all to one side of its middle (the
  // ground blown away from under the rest) it tips over the last of them; with none under it, it falls.
  const WX = new Float64Array(16), WY = new Float64Array(16);
  function settle(world, t, dt) {
    const { wheels } = t.art, n = wheels.length;
    let sx = 0, sy = 0, sxx = 0, sxy = 0, k = 0, lo = -1, hi = -1;
    for (let i = 0; i < n; i += 1) {
      const [wx, wy] = toWorld(t, wheels[i], 0);
      const y = wheelGround(world, wx, wy, t);
      WX[i] = wx; WY[i] = y;
      t.contact[i] = 0;
      if (y < 0 || y > wy + SPRING_DOWN + bc(2)) { WY[i] = -1; continue; }
      sx += wx; sy += y; sxx += wx * wx; sxy += wx * y; k += 1;
      if (lo < 0 || wx < WX[lo]) lo = i;
      if (hi < 0 || wx > WX[hi]) hi = i;
    }
    // (held up: its middle between wheels on the ground)
    if (k >= 2 && WX[lo] <= t.x + 0.5 && WX[hi] >= t.x - 0.5 && WX[hi] - WX[lo] > bx(2)) {
      const den = k * sxx - sx * sx, max = Math.tan(MAX_TILT * deg);
      const slope = Math.max(-max, Math.min(max, den > 1e-6 ? (k * sxy - sx * sy) / den : 0));
      const mx = sx / k, my = sy / k;
      // (the line rests on its highest wheels: none pressed past its spring into the ground)
      let lift = 0;
      for (let i = 0; i < n; i += 1) if (WY[i] >= 0) lift = Math.max(lift, my + slope * (WX[i] - mx) - WY[i] - SPRING_UP);
      t.angle = Math.atan(slope);
      t.y = my + slope * (t.x - mx) - lift;
      const cosA = Math.cos(t.angle);
      for (let i = 0; i < n; i += 1) {
        const off = WY[i] < 0 ? SPRING_DOWN : (WY[i] - (my + slope * (WX[i] - mx) - lift)) * cosA;
        t.springs[i] = Math.max(-SPRING_UP, Math.min(SPRING_DOWN, off));
        t.contact[i] = WY[i] >= 0 && off - t.springs[i] < 1.5 ? 1 : 0;   // (1.5: the ground's whole cells' slack, not scaled)
      }
      t.falling = t.tipping = false; t.spin = 0;
      return;
    }
    if (k >= 1 && dt > 0) {
      // Tipping: over the wheel nearest its middle, that wheel staying where it is, its middle
      // going down on the open side - until it hangs nearly straight down, when it slides off the
      // edge and falls.
      const p = WX[hi] <= t.x + 0.5 ? hi : lo, px = WX[p], py = WY[p];
      const side = Math.abs(t.x - px) > 0.5 ? Math.sign(t.x - px) : Math.sign(t.spin || t.angle || 1);
      t.spin += side * TIP * dt;
      t.angle += t.spin * dt;
      t.tipping = true;
      if (Math.abs(t.angle) < TIP_MAX * deg) {
        const [fx, fy] = dirOf(t), u = wheels[p];
        t.x = px - u * fx; t.y = py - u * fy;
        t.falling = false; t.vy = 0; t.contact[p] = 1;
        for (let i = 0; i < n; i += 1) t.springs[i] = i === p ? 0 : SPRING_DOWN;
        return;
      }
      const over = Math.sign(t.angle);
      t.angle = over * TIP_MAX * deg; t.spin = 0;
      if (!t.falling) t.x += over * (t.art.R + bx(2));
    }
    if (dt > 0) { t.falling = true; t.tipping = false; for (let i = 0; i < n; i += 1) t.springs[i] = SPRING_DOWN; }
  }
  // What stops it going on `dir` (-1 / +1) from here, looking LOOK cells on from its leading wheel:
  // ground too steep (see below); a drop; too little room over it (a tunnel, an overhang); deep
  // water. ('' if nothing; t.room is then how far it can still go, its nose short of it.) For the
  // probes, each look leaves on the tank where it stopped it: t.stopAt [column, ground there, why]
  // and, for 'no room', t.stopCell - the cell over that ground in its way (see explain).
  // Too steep: its tracks laid on the ground from any column to one further on, as a plank would lie
  // - resting on it there, nothing between standing over it - rising more than a STEP, and steeper
  // than MAX_SLOPE. So a flight of stairs is as steep as the line along its nosings, where its
  // tracks bear, not its risers; a kerb or a step up to STEP high it climbs, but not a bank higher
  // than that and steeper than MAX_SLOPE, nor a slope as steep as that from the top of a kerb (its
  // hull would lie steeper than it climbs, its tail below the kerb). (Ground drawn in cells is a
  // cell off its line at most: its rise is allowed that.)
  const SLACK = 1;              // (a whole cell at any scale: it is the cells' own roughness)
  const HS = new Float64Array(LOOK + 1), BUILT = new Uint8Array(LOOK + 1);
  // (the far lip of a trench or crack starting at column x, `prev` the near lip's height: m columns
  // on, TRENCH at most, its ground no drop from the near lip; 0 if none)
  function lip(world, x, dir, prev, t) {
    for (let m = 1; m <= TRENCH; m += 1) {
      const y = surface(world, x + dir * m, prev, t);
      if (y >= 0 && y - prev <= DROP) return m;
    }
    return 0;
  }
  // (a hole in loose ground - see ahead: deeper than its springs give, HOLE_W across at most - and its
  // far side within the springs of the near one's height, the column it starts at's m columns on; 0 if
  // none: a step down, the ground going on lower, is no hole)
  const LOOSE = new Uint8Array(64);
  for (const id of [M.RUBBLE, M.DEBRIS, M.LOOSE_SOIL, M.LOOSE_STONE, M.ASH, M.WRECK]) if (id !== undefined) LOOSE[id] = 1;
  const HOLE_DEEP = SPRING_DOWN + bc(2), HOLE_W = Math.max(2, Math.round(NOSE / 2));
  function hole(world, x, dir, prev, t) {
    for (let m = 1; m <= HOLE_W; m += 1) {
      const y = surface(world, x + dir * m, prev, t);
      if (y >= 0 && Math.abs(y - prev) <= HOLE_DEEP) return m;
    }
    return 0;
  }
  // Humps (the user's, 12-14, from their screenshot: tanks ride over humps): what stands over a pocket
  // in its way lower than its hull - a lump of rubble or earth over a hollow, a single tuft of grass
  // left hanging, a road's crust a row over the ground, a pipe's casing bared, a plate's deck over a
  // cavity blown under it - is a hump to ride over, its top the ground there, if that top is no higher
  // than it climbs (STEP); it climbs onto it and noses down off it, its hull pitching over it on its
  // wheels, as its wheels already ride such a top under it (see surface's roofed). Read as a roof over
  // the pocket, each stood whole columns of tanks at 'no room' for minutes (12-14, 20-minute matches on
  // seeds 3, 11 and 7: 61 times a tank wanting to go stood 30 s or more, 50 of them 'no room', every
  // one of those at such a lump 2-10 rows over the ground). An overhang whose top is higher than it
  // climbs - a tunnel's roof, a cliff's - is a roof as before: 'no room'.
  // And a hump narrower than its hull - a stub of wall, a heap's steep crown, a crater's lip: ground
  // rising in its way more steeply than it climbs, higher than a STEP, and back down to a STEP over
  // where it rose from within its hull's length (HUMP_W), its top no higher than a DROP over that
  // (the user's limit, 12-14: up to its ledge height) - its hull bridges it, its wheels riding up
  // over it and down, the hull pitching over it: no stop at its face, nor at its far side's fall.
  // Wider, or higher, it is a face as before: 'too steep'. flags=TANK_HUMPS:0 - neither: as before.
  if (PW.TANK_HUMPS === undefined) PW.TANK_HUMPS = true;
  const HUMP_W = Math.round(2 * NOSE);   // columns its hull spans, nose to tail
  // (the highest hump it pitches over: the user's 12-14 answer, "recommended" - its NORMAL CLIMB, a STEP
  // (17 cells at k2), not the ledge height DROP (21) it was first given; PS's picture had a tank balanced
  // on a 20-cell wall stub. Old 21 / new 17)
  const HUMP_TOP = STEP;
  const HT = new Float64Array(HUMP_W + 2);
  // (what bears it in column x, from y up as far as `most` - the top of a face higher than surface
  // looks up)
  const climbTo = (world, t, x, y, most) => {
    const { mat, width: W } = world;
    for (let n = 0; n < most && y > 1 && solidFor(world, t, x, y - 1, mat[(y - 1) * W + x]); n += 1) y -= 1;
    return y;
  };
  // (from column x0 - the foot of a face too steep, its ground `foot` - on `dir`: the columns of a hump
  // over it, the first one back down; 0 if none. Its columns' tops in HT)
  function humpOver(world, t, x0, dir, foot) {
    let y = foot, peak = foot;
    for (let m = 1; m <= HUMP_W + 1; m += 1) {
      const x = x0 + dir * m;
      let h = surface(world, x, y, t, true);
      if (h < 0) return 0;
      // (a face higher than surface looks up: its top, a DROP over the foot at most)
      if (h <= y - STEP) h = climbTo(world, t, x, h, HUMP_TOP + 2);
      if (foot - h > HUMP_TOP) return 0;
      HT[m] = h; y = h; peak = Math.min(peak, h);
      if (peak < foot - STEP && h >= foot - STEP) return h - foot <= HUMP_TOP ? m : 0;
    }
    return 0;
  }
  // (carried: borne along by a current, deep water ahead does not stop it - it is in it)
  function ahead(world, t, dir, carried = false) {
    const humps = PW.TANK_HUMPS !== false;
    const { mat, width: W } = world;
    const { wheels } = t.art, lead = dir > 0 ? wheels.length - 1 : 0;
    const [lx, ly] = toWorld(t, wheels[lead], t.springs[lead]);
    let x = Math.round(lx), prev = surface(world, x, ly, t, true);
    t.stopCell = null; t.stopAt = null; t.looked = 0;
    if (prev < 0) return '';
    // (its lead wheel hanging over a trench, the hull bridging it: the ground ahead is looked at from
    // the lips, not from the trench's bottom - a trench being a gap whose far lip, TRENCH on at most,
    // is back up at the wheel. Hanging over the far side of a crest, or a ledge it drives off, the
    // ground goes on down: looked at from there, as before)
    // (HANG_LIP, the Checklist's 12-24: the far lip found by the trench rule's own test - no more than a DROP below the wheel (and no
    // more than a STEP over it), and over the pit's floor under it by more than its springs, so a ledge going on down is still looked
    // at from below. s7, minute 35
    // on 90bc22f3: 14 tanks pitched on neutral capital #109's ruin at 14,336, the lead wheel at row 892.7 over a slot 12 wide filled
    // with debris (pressed down, no ground to it) to a floor at 925; the far lip, rubble at 14,317 row 908, 15 under the wheel, was
    // out of the springs' reach: read from the floor, 925 -> 908 'too steep', all 14 held. flags=TANK_HANG_LIP:0: the springs only)
    if (prev - ly > SPRING_DOWN + bc(2)) {
      const hang = PW.TANK_HANG_LIP !== false;
      for (let m = 1; m <= TRENCH; m += 1) {
        const y = surface(world, x + dir * m, ly, t);
        if (y >= 0 && (Math.abs(y - ly) <= SPRING_DOWN + bc(2) || (hang && y - ly <= DROP && ly - y <= STEP && y < prev - (SPRING_DOWN + bc(2))))) { prev = Math.round(ly); break; }
      }
    }
    const tanMax = Math.tan(MAX_SLOPE * deg), tanDown = Math.tan(MAX_DESCENT * deg);
    HS[0] = prev;
    let kNow = 0, lipK = -1, humpK = -1, humpJ = 0, humpFoot = 0, holeK = -1;
    const stop = (k, why) => { t.room = k - t.art.nose; t.stopAt = [x, HS[kNow], why]; t.looked = kNow; return why; };
    for (let k = 1; k <= LOOK; k += 1) {
      x += dir;
      let h = surface(world, x, prev, t, humps);
      // (a trench or a crack no wider than TRENCH it rolls over on its lips - its hull bridging it,
      // the road wheels over it finding nothing under them a moment (see settle) - not a drop: a seam
      // between two lots, a slot over a buried line, a fire trench; its columns up to the far lip
      // lie at the near lip's height, the far lip found once)
      // (looked for wherever the ground falls deeper than it climbs back out of: a slot shallower than a
      // DROP but deeper than a STEP is bridged too, never driven down into to stay in)
      if (h < 0 || h - prev > Math.min(STEP, DROP)) {
        if (k > lipK) { const m = lip(world, x, dir, prev, t); lipK = m ? k + m - 1 : -1; }
        if (k <= lipK) h = prev;
      // (TANK_TRENCH, the Checklist's 12-23: a NARROW hole in ANY ground is bridged too - s7, town 2, minute 25 on 3467adc: a slot 3 wide
      // and 14 deep (885 885 899 899 899 885 from its lead wheel) across the road over neutral capital #83's platform, shallower than a STEP so
      // the trench rule never took it; the tank nosed into it and the climb out on to the building's platform (STEP_BUILT) was refused -
      // all 24 of the right's tanks stacked there 107-842 s. flags=TANK_TRENCH:0: loose stuff only, as before)
      } else if (h - prev > HOLE_DEEP && (PW.TANK_TRENCH !== false || LOOSE[mat[h * W + x] & ID_MASK] || LOOSE[mat[prev * W + x - dir] & ID_MASK])) {
        // (a hole in a heap of loose stuff - a gap between its lumps a few cells across, its far side
        // back up at this one's height - its tracks span it, as a trench: no dip in the ground ahead.
        // Read as ground, a fallen building's heap looked jagged - 892 905 898 891 889 890 903 904 902,
        // column by column - and its holes' walls stopped the tanks before it as faces too steep, or
        // as drops: s7's left, 27 of 29 tanks held, minute 20 at d3d78c9)
        if (k > holeK) { const m = hole(world, x, dir, prev, t); holeK = m ? k + m - 1 : -1; }
        if (k <= holeK) h = prev;
      }
      // (over a hump it bridges - see humpOver: its columns lie at its foot's height to the planks and
      // the drops; the room over it is over its top)
      let ground = h;
      if (k <= humpK) { ground = HT[k - humpJ]; h = humpFoot; }
      HS[k] = h; kNow = k;
      // (the top it climbs on to there a building's own - see STEP_BUILT; a foundation plate's is
      // the ground's, see meets)
      { const ob = h >= 0 ? PW.getOwner(world, x, h) : 0, bb = ob > 0 && ob < 50000 ? world.buildings && world.buildings[ob - 1] : null; BUILT[k] = bb !== null && !(bb && bb.plate) ? 1 : 0; }
      if (h < 0 || h - prev > DROP) return stop(k - 1, 'drop');
      // (back from here: `least` the shallowest of the lines to here from the columns between - a
      // plank from column j lies on the ground there if no steeper than that)
      for (let j = k - 1, least = Infinity; j >= 0; j -= 1) {
        const rise = HS[j] - h, s = k - j;
        // (and down: a face falling more than a DROP, steeper than MAX_DESCENT, however it is drawn -
        // a cliff of little steps, each short of a DROP, is a cliff: it stops at its brink, never
        // noses down it to hang on its gun)
        if (-rise > DROP && -rise > s * tanDown + SLACK) return stop(j, 'drop');
        if (rise <= least * s + 1e-9 && rise > (BUILT[k] ? STEP_BUILT : STEP) && rise > s * tanMax + SLACK) {
          // (it stops at the foot of that rise - a slope drawn in cells rises with a level cell
          // here and there. The plank found may rest far back of the face - a wall's first column
          // short of a STEP, the next past it - so first on over the level ground or down to the
          // face's own foot, up none of it: a road under a portal's bank stopped 11 short of it)
          while (j + 1 < k && HS[j + 1] >= HS[j]) j += 1;
          while (j > 0 && (HS[j - 1] > HS[j] || (j > 1 && HS[j - 1] === HS[j] && HS[j - 2] > HS[j - 1]))) j -= 1;
          // (a hump narrower than its hull from that foot: bridged - see humpOver)
          const m = humps && k > humpK && !BUILT[k] ? humpOver(world, t, x - dir * (k - j), dir, HS[j]) : 0;
          if (m && j + m > k) { humpK = j + m - 1; humpJ = j; humpFoot = HS[j]; ground = HT[k - j]; h = humpFoot; HS[k] = h; break; }
          return stop(j, 'too steep');
        }
        least = Math.min(least, rise / s);
      }
      // (room for its height over its tracks: no tunnel, no overhang - its own side's buildings, and
      // what it rams or flattens, aside: see meets)
      for (let up = 1; up <= t.art.height && ground - up >= 0; up += 1) {
        if (solidFor(world, t, x, ground - up, mat[(ground - up) * W + x]) && !breaks(world, x, ground - up, mat[(ground - up) * W + x])) { t.stopCell = [x, ground - up]; return stop(k, 'no room'); }
        if (up <= bci(4) && (PW.getFlags(world, x, ground - up) & PW.FLAG.TUNNEL) && !PW.roadWay(world, x, ground - up)) return stop(k, 'tunnel');
      }
      let water = 0;
      while (water <= DEEP && ground - water - 1 >= 0 && (mat[(ground - water - 1) * W + x] & ID_MASK) === M.WATER) water += 1;
      if (water > DEEP && !carried) return stop(k, 'deep water');
      prev = h;
    }
    t.looked = LOOK;
    return '';
  }
  // (for the probes: where tank t is, what each of its wheels rests on - the ground cell its
  // wheel finds, as it finds it - and what stops it going on `dir`, with the ground it looked
  // over: one line each)
  function explain(world, t, dir = t.drive || 1) {
    const name = (x, y) => {
      const id = PW.get(world, x, y) & ID_MASK, o = PW.getOwner(world, x, y), b = o ? (world.buildings || [])[o - 1] : null;
      return `(${x},${y}) ${(PW.mat.names && PW.mat.names[id]) || id} owner ${o}${b ? ` ${b.type || 'building'} g${b.ground}` : ''}`;
    };
    const lines = [`hull at (${t.x.toFixed(1)}, ${t.y.toFixed(1)}) angle ${(t.angle / deg).toFixed(1)}${t.falling ? ' FALLING' : ''}${t.tipping ? ' TIPPING' : ''}, side ${t.side || '-'}, blocked '${t.blocked || ''}'`];
    t.art.wheels.forEach((u, i) => {
      const [wx, wy] = toWorld(t, u, 0), x = Math.round(wx), y = surface(world, x, wy, t, true);
      lines.push(`wheel ${i} at (${x}, ${wy.toFixed(1)}): ${y < 0 ? 'no ground under it' : 'over ' + name(x, y)}`);
    });
    const why = ahead(world, t, Math.sign(dir) || 1), seen = [];
    for (let k = 0; k <= t.looked; k += 1) seen.push(HS[k]);
    lines.push(`ahead: '${why}'${t.stopAt ? ` at column ${t.stopAt[0]} (ground there ${t.stopAt[1]})` : ''}${t.stopCell ? `, in its way ${name(t.stopCell[0], t.stopCell[1])}` : ''}, room ${t.room}`);
    lines.push(`ground ahead, column by column from its lead wheel: ${seen.join(' ')}`);
    return lines;
  }
  // (for the game's way-out of a base's hulls - WGM's ask, 12-16: can a tank drive len cells on dir from
  // (x, y)? - by ahead()'s own rules, the faces it climbs, the drops it noses off, the humps and trenches
  // it bridges, the room over it - for a tank of its side and style set down there, in no world's list:
  // its look ahead taken stretch by stretch, the tank set down again at each stretch's end. ok, how far
  // it got, and where and why it stopped if it did. Read only: nothing in the world is touched)
  function drivable(world, x, y, dir, len, spec = {}) {
    const art = artOf(spec.style || 'modern'), d = Math.sign(dir) || 1;
    const t = { kind: 'tank', art, style: art.style, side: spec.side || null, x, y: y ?? world.groundTop[Math.round(x)], facing: d, angle: 0, spin: 0,
      v: 0, vy: 0, drive: 0, falling: false, tipping: false, blocked: '', dead: false,
      springs: new Float32Array(art.wheels.length), contact: new Uint8Array(art.wheels.length) };
    settle(world, t, 0);
    const x0 = t.x, step = Math.max(sci(8), LOOK - sci(16));
    for (let n = 0; n < 400; n += 1) {
      const why = ahead(world, t, d);
      if (why) return { ok: false, reached: Math.abs(t.x - x0), stop: { x: t.stopAt ? t.stopAt[0] : Math.round(t.x), y: t.stopAt ? t.stopAt[1] : Math.round(t.y), why } };
      if (Math.abs(t.x - x0) >= len) return { ok: true, reached: Math.abs(t.x - x0) };
      // (the stretch's end set down on the ground there - looked for from the hull's height down a set depth: on a
      // steep way down - a 2-a-column bank or ramp off a plate, well inside MAX_DESCENT - a whole stretch fell
      // past that depth and the probe said 'no ground' where a tank drives on down, a cell a tick. The stretch
      // shortened till its end's ground is in reach - WGM's slope-site probe, 12-19: s3 3106,665, s11 3010,655)
      // (a FINISHED BRIDGE whose near end - its approach ramp's foot - the look just passed: crossed as the road its builders laid,
      // the probe set down past its far end and ramp. WGM keeps br.built and br.broken true to the deck, column by column, every
      // step. A hull drives it - seed 2's main bridge in 8 s - but this probe's stretches set it down level under the deck's rising
      // plank, its front wheels on the lake bed: 'deep water', and the AI's way out routed armies off a bridge they could cross.
      // WGM's bridge audit, 12-20)
      const pad = (w) => (w.ramp || 0) + sci(8);
      const span = (world.bridgeWorks || []).find((w) => w && w.built && !w.broken
        && (d > 0 ? w.x0 - pad(w) >= t.x - 1 && w.x0 - pad(w) <= t.x + LOOK : w.x1 + pad(w) <= t.x + 1 && w.x1 + pad(w) >= t.x - LOOK));
      if (span) {
        const fx = Math.round(d > 0 ? span.x1 + pad(span) : span.x0 - pad(span)), fy = fx > 1 && fx < world.width - 2 ? surface(world, fx, (span.y ?? t.y) - STEP, t, true) : -1;
        if (fy >= 0) { t.x = fx; t.y = fy; t.angle = 0; settle(world, t, 0); continue; }
      }
      let nx = t.x + d * step, ny = -1;
      for (let s = step; s >= 1; s = Math.floor(s / 2)) {
        nx = t.x + d * s;
        if (nx < 2 || nx > world.width - 3) return { ok: true, reached: Math.abs(t.x - x0) };
        ny = surface(world, Math.round(nx), t.y, t, true);
        if (ny >= 0) break;
      }
      if (ny < 0) return { ok: false, reached: Math.abs(t.x - x0), stop: { x: Math.round(nx), y: Math.round(t.y), why: 'no ground' } };
      t.x = nx; t.y = ny; t.angle = 0;
      settle(world, t, 0);
    }
    return { ok: true, reached: Math.abs(t.x - x0) };
  }
  // Ramming (N72, N77): as it drives, what of an enemy's building or a ruin its hull's leading edge
  // meets - from its tracks to its roof - is crushed, thrown on ahead of it as debris (pw-fragments'
  // crush), and the trees and street furniture there are knocked down (its sweep). Each cell crushed
  // costs it speed by the cell's hardness, so it grinds through a wall and drives on in the room
  // beyond; and the building feels the push - the tank's weight driving on, the way it goes - on
  // the storeys it strikes, as it feels a flood's: pushed harder than they hold, they give and what
  // is over them goes over that way (see pw-structure).
  // (at the game's scale: a cell crushed is k^2 as much wall and a cell/s k times the speed - sc(0.9)
  // x k^2, the same metres a second lost to the same wall)
  // (as much of its pace as before for its top speed: 0.9 a cell at 54.9, the speed raised to 80 -
  // ramming a facade slows it as much against its top speed as it did)
  const RAM_COST = 0.9 * K * 80 / 54.9;   // cells/s of its speed a cell crushed costs it, by the cell's hardness
  // (pw-structure weighs a push in cells' weights - a head of water by the cells across it, frame
  // cells by a head - a cell weighing k^2 as much at the game's scale: over k^2, the same tonnes)
  const RAM_PUSH = 9000 / (K * K);   // the push on a building it drives into (as pw-structure weighs a flood's): a
                                // farm's storeys hold some 6000-7800 against it, a tower's 11000-16000 - the
                                // one goes over the way it drives, the other stands, its ground floor smashed
  const RAM_SWEEPS = Math.max(1, Math.round(24 / (K * K)));   // trees' and furniture's cells it knocks down a tick, at most (an area's: over k^2)
  // (N105, the user's: a tank goes by most trees - drawn side on, they stand nearer or further than
  // its track - and knocks over only the one in TREE_LANE standing in its way: which, each tree's own,
  // the same every time; grass and flowers it rolls over and they stand)
  const TREE_LANE = 5;          // (one tree in so many: a count, not cells)
  const treeInWay = (r) => !!r && (PW.hash2(r.anchorX ?? r.x, (r.row ?? r.y) ^ 0x7a1) % TREE_LANE) === 0;
  // (the standing plant whose stem rises in column x - by its stem, not its box: crowns overlap. Not a
  // piece of one lying where it fell - pw-gen-vegetation's fallen record: it has nowhere to fall, and
  // the hull rolls over it. Knocked over again, its wood was flung on ahead of the hull at the men
  // walking there - seed 3 at ?scale=2, the assault's own tank killed four of its men with the
  // boughs of a tree it had knocked down three seconds before)
  function trunkAt(world, x, y) {
    if (!PW.flora || !world.flora) return null;
    PW.flora.recordAt(world, x, y);   // (a plant's cell: the plants' index made, if it is not yet)
    for (const r of (world.floraIndex && world.floraIndex.get(x >> 7)) || []) if (!r.felled && !r.fallen && Math.abs((r.anchorX ?? r.x) - x) <= sci(3)) return r;
    return null;
  }
  // (N142: a tree it would knock over the way it drives - just ahead of its nose - with its own side's
  // men standing where the tree would come down, out as far as it is tall: it holds short of it till
  // they are clear, as a crew would. Knocked over on them, the tree's boughs came down on them at a man's
  // run five times over, and a group lost half its men to its own tank going through a wood)
  // (how far past its nose it looks: room to brake from its top speed twice over - a stop at BRAKE is
  // VMAX^2 / 2 BRAKE, 0.3 VMAX: 24 cells at scale 1 since its speed went to 80 - the world's, as its
  // speed is, not its body's: drawn at its real size and the units' at ?scale=2 it looked 10 past its
  // nose, braked too late, and went into the tree at 24)
  const HOLD_AHEAD = Math.max(sci(34), Math.round(2 * VMAX * VMAX / (2 * BRAKE)) + sci(2));
  function treeHold(world, t, dir) {
    if (!dir || !world.troops || !world.troops.length || !t.side) return false;
    for (let k = bxi(56); k <= bxi(56) + HOLD_AHEAD; k += bxi(2)) {
      const x = Math.round(t.x + dir * k), r = trunkAt(world, x, Math.round(t.y));
      if (!r || !treeInWay(r) || r.rammed || r.felled) continue;
      const rx = r.anchorX ?? r.x, tall = r.height || sci(200), row = r.row ?? (r.y + r.height);
      // (its trunk there, standing in the open at the hull's height, as ram finds it - not the record
      // of one cleared away, nor its paint left in the ground laid over it)
      let trunk = false;
      for (let yy = row - sci(10); yy >= row - sci(40) && !trunk; yy -= 1) {
        trunk = (PW.getFlags(world, x, yy) & PW.FLAG.WOOD) !== 0 && !!PW.getLayer(world, 'deco', x, yy) && PW.mat.open[PW.get(world, x, yy) & ID_MASK] === 1;
      }
      if (!trunk) continue;
      // (where it comes down: on over its fall, and back under its crown on this side - its boughs
      // there drop where they hang as it goes over; and a man's walk into it: a tall tree knocked
      // over at ?scale=2 seed 7 dropped its near boughs, 39 cells back over the hull, on a man of the
      // group walking in under them 41 behind its trunk)
      const back = Math.max(0, dir > 0 ? rx - (r.x ?? rx) : (r.x ?? rx) + (r.width || 0) - rx) + sc(12);
      // (and it is said to be coming down - PW.troops' warnZone, a zone to keep out of: those just out
      // of it do not walk in, till its boughs are down, a fall from its top; those in it walk on out,
      // its tank waiting for them. A man walked in under one from 48 behind its trunk as it went over,
      // the tank already braking: seed 3 at ?scale=2)
      // (and down a slope the way it falls, to the lowest ground under its fall: a man wading a pond 80
      // rows under a tree's root row was under it as it came down the bank, neither held for nor told -
      // ?scale=1 seed 3, the patrol on the relocated world. Held for near its root row, either side, as
      // before; further down on its fall's side, within its height of its foot - far down a slope, only
      // so far out: held for all the zone's men down there, a group's pace fell 9% short at ?scale=2)
      // (and on ahead of where it comes down, as far again: knocked over in its hull's way, it is driven
      // on before the hull - a tree 129 rows tall was carried 250 cells on and came down on a man of the
      // group walking on ahead, 30 past where it would have fallen: ?scale=2 seed 11, the Large world)
      const fall = tall + sc(30), far = fall + tall;
      let low = row;
      for (let d = 0; d <= fall; d += 1) {
        const gx = rx + dir * d;
        if (gx < 0 || gx >= world.width) break;
        if (world.groundTop[gx] > low) low = world.groundTop[gx];
      }
      const z = { x0: dir > 0 ? rx - back : rx - far, x1: dir > 0 ? rx + far : rx + back, y0: row - tall - sc(20), y1: Math.max(row + sc(60), low + sc(10)), keepOut: true };
      const NEAR = sc(24);
      const under = (m) => Math.abs(m.y - row) < sc(60) || ((m.x - rx) * dir > 0 && m.y > row && m.y <= z.y1 && Math.hypot(m.x - rx, m.y - row) <= tall);
      const held = world.troops.some((m) => !m.dead && m.side === t.side && m.x >= z.x0 - NEAR && m.x <= z.x1 + NEAR && under(m));
      if (!held && PW.troops && PW.troops.warnZone) PW.troops.warnZone(world, `tree ${rx},${row}`, z, Math.ceil(60 * (Math.sqrt(2 * tall / G) + 0.5)));
      return held;
    }
    return false;
  }
  // (the user's, 2026-12-04: "a tank will wait until the friendly soldiers are out of the way" - a
  // building it would push over the way it drives - another side's, or a ruin: the cells ram would
  // crush, just ahead of its nose - is said to be coming down (PW.troops.warn: the men near it get out
  // from under it), and with its own side's men still where it may come down, it holds short of it
  // till they are clear. Pushed over on them, a neutral town's tower going up came down on a group's
  // own men walking by its tank - three of them, seed 7 at ?scale=2)
  function buildingHold(world, t, dir) {
    if (!dir || !t.side || !world.buildings || !PW.troops || !PW.troops.warn) return false;
    const { mat, width: W, height: H } = world, seen = new Set();
    let hold = false;
    // (only as far as it can get: stopped short of it - a face it cannot climb, an overhang - it brings
    // down nothing past its stop, and says nothing of it. Stopped 'no room' 18 columns short of three
    // buildings, thirteen of a base's tanks said them coming down every tick, and its men inside their
    // zones stood there for good - s11 round 2 at 2b65e41)
    const reach = t.blocked ? Math.max(0, t.room) + 1 : Infinity;
    // (as far ahead as a tree it holds for: room to brake before its nose is in it)
    for (let u = dir * bxi(56); Math.abs(u) <= bxi(56) + HOLD_AHEAD && Math.abs(u) - bxi(56) <= reach; u += dir) for (let v = -t.art.height; v <= bci(6); v += bci(2)) {
      const [wx, wy] = toWorld(t, u, v), x = Math.floor(wx), y = Math.floor(wy);
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
      const m = mat[y * W + x];
      if (!isSupport(m) || meets(world, t, x, y, m) !== RAMS) continue;
      const o = PW.getOwner(world, x, y);
      if (!(o > 0 && o < 50000) || seen.has(o)) continue;
      seen.add(o);
      const b = world.buildings[o - 1];
      // (a town's plate - the street's deck, ruined or whole - is crushed where the hull meets it and
      // never goes over: nothing of it, nor round it, is coming down. Ramming a ruined plate's remnant, five
      // of a base's tanks said its whole fall zone coming down every tick - a farm, two military
      // buildings, another plate in it - and waited on their men in it for good: s11 round 2 at c8e92f3)
      if (!b || !b.body || b.plate || b.type === 'plate') continue;
      PW.troops.warn(world, b);
      const z = PW.troops.fallZone(b);
      if (menIn(world, t, z)) hold = true;
      // (and the buildings standing where it comes down: it brings them down with it - said to be
      // coming down too, and their men out from under them first. A tank shoved a town's tower over
      // with none of its men by it, and its wreck shoved the barn beside it over on ten of them inside
      // - the nimbler men of 2026-12-06 ahead of their tanks, seed 7 at ?scale=2)
      for (const nb of world.buildings) {
        if (!nb || !nb.body || nb.ruined || seen.has(nb.id) || nb.body.right < z.x0 || nb.body.left > z.x1 || nb.body.top > z.y1 || (nb.ground ?? nb.body.bottom) < z.y0) continue;
        seen.add(nb.id);
        PW.troops.warn(world, nb);
        if (menIn(world, t, PW.troops.fallZone(nb))) hold = true;
      }
    }
    return hold;
  }
  const HOLD_MOST = 15;          // s a tank holds short of what it would bring down on its men, at most
  // (its own side's men in zone z)
  const menIn = (world, t, z) => (world.troops || []).some((mm) => !mm.dead && mm.side === t.side && mm.x >= z.x0 && mm.x <= z.x1 && mm.y >= z.y0 && mm.y <= z.y1);
  function ram(world, t) {
    const fr = world.fragments, dir = Math.sign(t.v);
    if (!fr || !fr.crush || !dir) return;
    const { mat, width: W, height: H } = world, v0 = Math.abs(t.v), hit = new Map();
    let sweeps = 0;
    // (the band it crushes: from just past its nose, as deep as it was before its real size - over the
    // unit scale, KB, not its shorter length: drawn shorter, over KX, it crushed 2 columns at ?scale=2
    // where it had crushed 3, too few cells to be slowed by a facade - pw-vehicle's enemy hull)
    const ramTo = bxi(56) + Math.max(1, Math.round(6 / KB));
    for (let u = dir * bxi(56); Math.abs(u) <= ramTo; u += dir) for (let v = -t.art.height; v <= bci(6); v += 1) {
      const [wx, wy] = toWorld(t, u, v), x = Math.floor(wx), y = Math.floor(wy);
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
      const m = mat[y * W + x];
      // (a tree, a lamp, a railing - not its own side's; N105: not a tree it goes by - see treeInWay)
      if (sweeps < RAM_SWEEPS && fr.sweep && PW.getLayer(world, 'deco', x, y) && meets(world, t, x, y, m) !== GHOST) {
        const f = PW.getFlags(world, x, y);
        if (f & PW.FLAG.FLORA) {
          // (a tree in its way: its trunk snapped where the hull meets it, low down, and the tree
          // goes over away from it - the plants' own way of coming down; one it goes by, untouched)
          const r = trunkAt(world, x, y);
          if (treeInWay(r) && !r.rammed && PW.flora.cut && PW.flora.settle) {
            // (its trunk in this column at the hull's height, over its roots' flare - the hull goes on
            // through its leaves till it meets it)
            const row = r.row ?? (r.y + r.height);
            for (let yy = row - sci(10); yy >= row - sci(40); yy -= 1) {
              if (!(PW.getFlags(world, x, yy) & PW.FLAG.WOOD) || !PW.getLayer(world, 'deco', x, yy)) continue;
              r.rammed = true;
              const from = { x: t.x - dir * bx(40), y: yy - bc(10) };
              PW.flora.cut(world, world.particles, x, yy);
              PW.flora.settle(world, world.particles, r, from);
              // (still held - snapped where a bough or its roots' flare holds it up: down all the same,
              // the hull driving on into it)
              if (!r.felled && PW.flora.fell) PW.flora.fell(world, world.particles, r, from);
              break;
            }
          }
        } else if (!(f & PW.FLAG.FIXTURE)) { fr.sweep(x, y, 8); sweeps += 1; }
      }
      // (and a crust hanging over open air - see breaks)
      if (!isSupport(m)) continue;
      const how = meets(world, t, x, y, m);
      if (how !== RAMS && !(how === PLAIN && breaks(world, x, y, m))) continue;
      const o = PW.getOwner(world, x, y), fence = FENCE && (PW.getFlags(world, x, y) & FENCE);
      fr.crush(x, y, o, x - dir * bxi(60));
      t.v -= dir * hardness[m & ID_MASK] * RAM_COST;
      t.rammed = (t.rammed || 0) + 1;
      // (a base's fence run down is that - its push not borne by the base's buildings, as a wall of
      // theirs it drove into would be; nor is a ruin's wreck out beyond its body - see meets: the
      // ruin is not rammed for it; nor the stuff of a ruin wherever it lies - the rubble of what stood
      // there before, still answering to a building its crews are raising over it, is no wall of the
      // building: crushed, it pushed the city's own rising tower, the friendly hull over its site,
      // ?scale=2 seed 7, pw-vehicle)
      const ob = o > 0 && o < 50000 && world.buildings ? world.buildings[o - 1] : null;
      const wreck = (m & ID_MASK) === M.RUIN || !!(ob && ob.ruined && ob.body && (x < ob.body.left || x > ob.body.right));
      if (o > 0 && o < 50000 && !fence && !wreck) { const r = hit.get(o); if (r) { r.y0 = Math.min(r.y0, y); r.y1 = Math.max(r.y1, y); } else hit.set(o, { y0: y, y1: y }); }
    }
    if (Math.sign(t.v) !== dir) t.v = 0;
    // (driving into it, it pushes with all its tracks' grip, however slowly it grinds on; rolling
    // on into it, with what its speed carries)
    const push = t.drive === dir ? RAM_PUSH : RAM_PUSH * v0 / VMAX;
    for (const [o, r] of hit) {
      const b = world.buildings[o - 1];
      if (b) b.ram = { at: world.tick || 0, dir, push, y0: r.y0, y1: r.y1 };
    }
  }
  // Loose debris under it - a heap of rubble, spoil, ash in its way - is pressed down under its
  // tracks as it drives over it: what lies in its hull's way and under it down to the ground is
  // packed onto that ground, hard as rubble in its own colours, cell for cell - as the world packs
  // loose stuff left lying, in place (pw-sim's compact): what breaks loose is the same cells as the
  // ground it broke from, and pressed it is that ground again. Nothing pressed is lost: what will
  // not go under its tracks there - a bed rising more than a step over them, something solid in the
  // way - is thrown out behind it off its tracks, loose. (It had been packed a third as deep and the
  // rest gone - in a match about two cells of every five it pressed, a column's few rounded up -
  // and every blast and pass took the ground lower: WGM's trace of a dip in s3's right town.) (Each
  // column once: what is left is no longer loose.) Only what is over the ground there: where its
  // hull dips into the ground - its tail, nose-up on a slope - what is under that ground is not its
  // to press (scree under a crust of rock).
  const PRESS_DEEP = sci(40);   // cells under its tracks it presses loose debris down through, at most
  const PACK = 1;               // cells of rubble a cell of loose stuff packs to
  const SPILL_V = sc(40), SPILL_UP = sc(30);   // cells/s it throws out behind it, back and up, and as much again at random
  function flatten(world, t) {
    const { mat, width: W, height: H } = world, c = Math.cos(t.angle), s = Math.sin(t.angle);
    const particles = world.particles, F = PW.PARTICLE, back = -Math.sign(t.v);
    let pressed = 0;
    for (let u = -bxi(56); u <= bxi(56); u += 1) {
      const x = Math.round(t.x + u * c), yl = Math.round(t.y + u * s);
      if (x < 1 || x >= W - 1) continue;
      // (the ground under its track there: the top of what bears it, under any loose heap)
      const floor = surface(world, x, yl, t, true);
      if (floor < 0 || floor - yl > PRESS_DEEP) continue;
      let n = 0, paint = 0, byte = 0;
      for (let y = Math.max(1, yl - t.art.height); y < floor; y += 1) {
        const id = mat[y * W + x] & ID_MASK;
        if (!CRUSHED[id] && !(LIES[id] && meets(world, t, x, y, mat[y * W + x]) === FLAT)) continue;
        if (!paint) paint = PW.getLayer(world, 'paint', x, y);
        if (!byte && CRUSHED[id]) byte = mat[y * W + x];
        PW.set(world, x, y, M.AIR);
        n += 1;
      }
      if (!n) continue;
      pressed += n;
      // (packed down onto that ground - the part of a cell each column leaves over carried on to the
      // next, packed and thrown out alike: a few cells a column, rounded, were a tenth of a heap)
      const want = n * PACK + (t.packOver || 0), m = Math.floor(want);
      t.packOver = want - m;
      let k = 1;
      for (; k <= m && floor - k > 1 && floor - k >= yl - STEP; k += 1) {
        if (isSupport(mat[(floor - k) * W + x])) break;
        PW.set(world, x, floor - k, M.RUBBLE | (PW.hash2(x, floor - k) & 3) << 6);
        if (paint) PW.setLayer(world, 'paint', x, floor - k, paint);
      }
      // (and the rest, loose as it was, thrown out behind it from over what it packed)
      const over = (m - (k - 1)) / PACK + (t.spillOver || 0), spill = Math.floor(over);
      t.spillOver = over - spill;
      if (spill <= 0 || !particles || !F) continue;
      t.spilled = (t.spilled || 0) + spill;
      let top = floor - k;
      while (top > 1 && top > yl - t.art.height && isSupport(mat[top * W + x])) top -= 1;
      for (let q = 0; q < spill && top - (q & 3) > 1; q += 1) {
        const h = PW.hash2(x * 7 + q, world.tick || 0), y = top - (q & 3);
        particles.spawn(x + 0.5, y + 0.5, back * (SPILL_V + (h & 255) / 255 * SPILL_V), -SPILL_UP - (h >>> 8 & 255) / 255 * SPILL_UP,
          byte || M.DEBRIS | (h >>> 16 & 3) << 6, paint, F.LAND | F.LOOSE, 6);
      }
    }
    if (pressed) t.flattened = (t.flattened || 0) + pressed;
  }
  // ITS TRACKS AT WORK (the user's 12-19, item 50: a continuous track round its road wheels, its
  // grousers grinding the rubble under it, a dust trail and the debris flung back off it). Driving, the
  // track's teeth come up off the ground at its back end round the sprocket or idler there, and what
  // they bite into goes with them: a loose cell at the top of the ground there - debris, loose soil
  // or stone, ash, a heap's packed rubble - is torn off and thrown back and up off the track, and
  // rubble so torn is ground finer: it goes as debris of its own kind. The cell taken is the cell thrown
  // (it lands behind as loose stuff again). And the ground the teeth scuff goes up as dust - the
  // world's dust cells, drifting on the air and settling - in the ground's own colour: thick off loose
  // stuff, thin off rock, roads and paving, none off water; the faster it goes, the more. Only what no
  // one owns: never a building's, a plate's, a tunnel's or a bore's cell. flags=TANK_DUST:0 turns it off.
  if (PW.TANK_DUST === undefined) PW.TANK_DUST = true;
  const DUST_FROM = sc(6);         // cells/s it goes under which its tracks raise nothing
  const DUST_RATE = 420 / (K * K); // grains of dust a second at its top speed over loose ground (an area's: over k^2)
  const FLING_RATE = 14 / K;       // cells a second its tracks tear off loose ground and throw back at its top speed (a line's)
  const FLING_V = sc(30), FLING_UP = sc(26);   // cells/s it throws them back and up (and as much again at random)
  const DUST_UP = sc(30), DUST_BACK = 0.5;     // cells/s its dust is kicked up at, and of its own speed back
  const SCUFF = new Float32Array(64), TORN = new Uint8Array(64);
  for (const id of [M.DEBRIS, M.LOOSE_SOIL, M.LOOSE_STONE, M.ASH, M.SAND]) if (id !== undefined) { SCUFF[id] = 1; TORN[id] = 1; }
  for (const id of [M.GRASS, M.TOPSOIL, M.SOIL, M.CLAY, M.GRAVEL, M.FILL]) if (id !== undefined) SCUFF[id] = 0.6;
  if (M.RUBBLE !== undefined) { SCUFF[M.RUBBLE] = 0.8; TORN[M.RUBBLE] = 1; }
  for (const id of [M.STONE, M.ORE, M.BEDROCK, M.ASPHALT, M.ROADBED, M.CONCRETE, M.RUIN]) if (id !== undefined) SCUFF[id] = 0.2;
  // (a dust grain's colour off the ground's: its palette's shade, paled - dry dust is lighter than the ground)
  const dustOf = (m) => {
    const pal = PW.mat.palettes && PW.mat.palettes[m & ID_MASK];
    if (!pal) return 0;
    const c = pal[((m >>> 6) & 3) * 2] >>> 0, r = c & 255, g = (c >>> 8) & 255, b = (c >>> 16) & 255;
    return PW.abgr(Math.round(r + (220 - r) * 0.35), Math.round(g + (205 - g) * 0.35), Math.round(b + (180 - b) * 0.35), 220);
  };
  function tracks(world, t, dt) {
    const speed = Math.abs(t.v);
    if (PW.TANK_DUST === false || speed < DUST_FROM || t.wet > 0.3) return;
    const particles = world.particles, F = PW.PARTICLE;
    if (!particles || !F) return;
    const { mat, width: W, height: H } = world, back = -Math.sign(t.v), share = Math.min(1, speed / VMAX);
    // (its back end: the bottom of its track's run round the sprocket or idler there, and the top of the
    // ground under it)
    const [ex, ey] = toWorld(t, back * bx(50), 0);
    const x = Math.round(ex);
    if (x < 1 || x >= W - 1) return;
    let y = Math.max(1, Math.round(ey) - 2);
    const deep = Math.min(H - 2, Math.round(ey) + bci(4));
    while (y < deep && (mat[y * W + x] & ID_MASK) === M.AIR) y += 1;
    const m = mat[y * W + x], id = m & ID_MASK;
    if (y >= deep || !SCUFF[id]) return;
    const own = PW.getOwner(world, x, y) || (PW.getFlags(world, x, y) & PW.FLAG.TUNNEL) || (PW.boreAt && PW.boreAt(world, y * W + x));
    const tick = world.tick || 0;
    // (the dust: what the teeth scuff, the ground's own colour)
    const want = DUST_RATE * share * SCUFF[id] * dt + (t.dustOver || 0), n = Math.floor(want);
    t.dustOver = want - n;
    if (n > 0 && M.DUST !== undefined) {
      const rgba = dustOf(m);
      for (let k = 0; k < n; k += 1) {
        const h = PW.hash3(x, tick, k + 17);
        const f = (h & 255) / 255, g = (h >>> 8 & 255) / 255;
        particles.spawn(ex + back * f * bx(6), y - 1 - g * bc(3), back * speed * DUST_BACK * (0.4 + f) + t.v * 0.2 * g, -DUST_UP * (0.5 + g),
          M.DUST | (2 + (h >>> 16 & 1)) << 6, rgba, F.LAND, 0.4 + (h >>> 20 & 255) / 255 * 0.9);
      }
      t.dusted = (t.dusted || 0) + n;
      stats.dust = (stats.dust || 0) + n;
    }
    // (what the teeth tear off: loose stuff no one owns, thrown back off the track - rubble ground finer)
    if (own || !TORN[id]) return;
    const take = FLING_RATE * share * dt + (t.flingOver || 0), q = Math.floor(take);
    t.flingOver = take - q;
    for (let k = 0; k < q; k += 1) {
      let yy = Math.max(1, Math.round(ey) - 2);
      while (yy < deep && (mat[yy * W + x] & ID_MASK) === M.AIR) yy += 1;
      const mm = mat[yy * W + x], ii = mm & ID_MASK;
      if (yy >= deep || !TORN[ii] || PW.getOwner(world, x, yy)) break;
      const paint = PW.getLayer(world, 'paint', x, yy);
      // (packed rubble ground finer by the teeth: debris of the kind its colour says - concrete's by default)
      const byte = ii === M.RUBBLE ? M.DEBRIS | (mm >>> 6 & 3) << 6 : mm;
      PW.set(world, x, yy, M.AIR);
      if (paint) PW.setLayer(world, 'paint', x, yy, 0);
      const h = PW.hash3(x, yy, tick + k);
      particles.spawn(x + 0.5, yy - 0.5, back * (FLING_V * (0.6 + (h & 255) / 255) + speed * 0.3), -FLING_UP * (0.6 + (h >>> 8 & 255) / 255), byte, paint, F.LAND | F.LOOSE, 6);
      t.flung = (t.flung || 0) + 1;
      stats.flung = (stats.flung || 0) + 1;
      if (ii === M.RUBBLE) { t.ground = (t.ground || 0) + 1; stats.groundFine = (stats.groundFine || 0) + 1; }
    }
  }
  // Its blade (the user's, 12-14: tanks push forward and flatten the debris in front of them): driving
  // into loose debris - a heap of rubble, spoil, ash before it - its nose pushes it on ahead as a
  // dozer's blade does and spreads it. What of the heap stands over its blade's edge (PLOW_EDGE over
  // the ground) up to its hull's height, in the columns its nose comes into, is carried on and let fall,
  // loose as it was, over the ground ahead - on the lowest of it first, so it lies level - PLOW_SPREAD
  // on at most (a hull's length), never over its hull's height there nor past a face it would not
  // climb. What is under the edge its tracks press down (see flatten); what can go nowhere ahead - the
  // ground there filled to its hull's height, a wall - stays where it is, for its tracks. Nothing is
  // lost (a cell taken is a cell laid, its colours with it) and only loose stuff is moved - never the
  // ground, a plate, a building; a wreck it rams (see ram). Pushing, it goes slower by what it pushes:
  // a blade full - a heap its hull's height - at PLOW_PACE of its pace, a little litter hardly at all.
  // flags=TANK_PLOW:0 turns the blade off.
  if (PW.TANK_PLOW === undefined) PW.TANK_PLOW = true;
  const PLOW_EDGE = bci(3);       // cells over the ground its blade's edge rides
  const PLOW_W = sci(3);          // columns ahead of its nose its blade takes from in a tick (more than it goes in one)
  const PLOW_SPREAD = bxi(116);   // columns on from its blade it spreads what it pushes over, at most - its hull's length
  const PLOW_PACE = 0.5;          // of its pace it goes with its blade full
  const PLOW_FOR = 0.5;           // s what it pushed weighs on its pace after (its load: cells pushed, fading over this)
  if (PW.TANK_BOW === undefined) PW.TANK_BOW = true;
  // (its blade full: a heap its hull's height over the edge, pushed at PLOW_PACE - its load then)
  const plowFull = (t) => Math.max(1, t.art.height - PLOW_EDGE) * VMAX * PLOW_PACE * PLOW_FOR;
  const TAKE = [], TOPS = new Int32Array(PLOW_SPREAD + 1);
  function plow(world, t) {
    const dir = Math.sign(t.v);
    if (!dir || PW.TANK_PLOW === false) return 0;
    const { mat, width: W, height: H } = world, c = Math.cos(t.angle), s = Math.sin(t.angle);
    // (its nose's column, and its tracks' line there; the top of its hull over that line)
    const nu = dir * bxi(56), nx = Math.round(t.x + nu * c), ny = t.y + nu * s, cap = Math.round(ny) - t.art.height;
    TAKE.length = 0;
    for (let d = 1; d <= PLOW_W; d += 1) {
      const x = nx + dir * d;
      if (x < 1 || x >= W - 1) break;
      const floor = surface(world, x, ny, t, true);
      if (floor < 0 || floor - ny > PRESS_DEEP || ny - floor > STEP) continue;
      // (from the top of it down to the edge: what is over the edge goes, the top first)
      for (let y = Math.max(1, cap); y < floor - PLOW_EDGE; y += 1) {
        const m = mat[y * W + x];
        if (isSupport(m) && meets(world, t, x, y, m) === FLAT) TAKE.push(y * W + x);
      }
    }
    if (!TAKE.length) return 0;
    // (the ground ahead it can spread it over: each column's top, from its hull's top down - on till a
    // face it would not climb, or a column filled to its hull's height)
    let n = 0, prev = Math.round(ny);
    for (let d = 1; d <= PLOW_SPREAD; d += 1) {
      const x = nx + dir * (PLOW_W + d);
      if (x < 1 || x >= W - 1) break;
      let y = Math.max(1, cap);
      while (y < H - 1 && (mat[y * W + x] & ID_MASK) === M.AIR) y += 1;
      if (y <= cap || prev - y > STEP) break;
      TOPS[n++] = y; prev = y;
    }
    let moved = 0;
    const bow = PW.TANK_BOW !== false;
    for (const i of TAKE) {
      // (the lowest top - the nearest of the lowest - takes it)
      let best = -1;
      // (THE BOW WAVE - the user's 12-19, item 50: a berm shoved on before the blade, rolling over its own face as
      // a dozer's does - each cell comes to rest on the nearest column it would lie on, the next on not more than a
      // cell lower, under its hull's height; it rolls on down the berm's face till then. flags=TANK_BOW:0 the
      // lowest of the whole spread at once, a hull's length on)
      if (bow) for (let q = 0; q < n; q += 1) { if (TOPS[q] - 1 <= cap || (q + 1 < n && TOPS[q + 1] > TOPS[q] + 1)) continue; best = q; break; }
      if (best < 0) for (let q = 0; q < n; q += 1) if (TOPS[q] - 1 > cap && (best < 0 || TOPS[q] > TOPS[best])) best = q;
      if (best < 0) break;
      const x = nx + dir * (PLOW_W + 1 + best), y = TOPS[best] - 1, sx = i % W, sy = (i / W) | 0;
      const m = mat[i], paint = PW.getLayer(world, 'paint', sx, sy);
      PW.set(world, sx, sy, M.AIR);
      PW.set(world, x, y, m);
      if (paint) { PW.setLayer(world, 'paint', x, y, paint); PW.setLayer(world, 'paint', sx, sy, 0); }
      if (bow) stats.bow = (stats.bow || 0) + 1;
      TOPS[best] = y;
      moved += 1;
    }
    if (moved) { t.plowed = (t.plowed || 0) + moved; t.plowLoad = (t.plowLoad || 0) + moved; stats.plowed = (stats.plowed || 0) + moved; }
    return moved;
  }
  // A face of loose stuff - a heap of rubble, debris, ash, loose soil or stone - that stops it, too steep
  // to climb or a drop off a heap's crest too deep to nose down, its blade pressing at it brings down to
  // the slope loose stuff lies at: the top of a column over its neighbour by more than a cell a column
  // slides on to that neighbour, a few cells at a time, while it stands there - the face's foot built up
  // into a ramp before it, a crest's edge let down over the drop. A dozer's work, the user's blade (12-14:
  // tanks push forward and flatten the debris in front of them): stopped, it pushed nothing, and the
  // heaps of fallen buildings stood tanks for good - 4 of s3's 12 stops in WGM's audit of the ways, 12-16.
  // Nothing else moves: the ground, a plate, a building, a line, a tunnel. Cells moved, never lost.
  const SLUMP_EVERY = 10;       // ticks between its pushes
  const SLUMP_CELLS = 6;        // cells brought down a push, at most
  const SLUMPS = new Uint8Array(64);
  for (const id of [M.RUBBLE, M.DEBRIS, M.LOOSE_SOIL, M.LOOSE_STONE, M.ASH]) if (id !== undefined) SLUMPS[id] = 1;
  // (and WRECK - a burnt-out hull, ground to it before (N77) - shoved as heavy rubble, a cell of it two of the push's: the user's 12-21
  // ruling (a), board/TANK-DROPS-PLAN-ps.md. Tanks held for good at faces of debris and wreck where towns had been, s7, 12-21)
  // (PW.TANK_RAMP: the blade at a hold - wreck shoved, the slump from its nose, a held tank dozing; flags=TANK_RAMP:0 as before)
  if (PW.TANK_RAMP === undefined) PW.TANK_RAMP = true;
  const SLUMPS_OLD = new Uint8Array(64);
  for (const id of [M.RUBBLE, M.DEBRIS, M.LOOSE_SOIL, M.LOOSE_STONE, M.ASH]) if (id !== undefined) SLUMPS_OLD[id] = 1;
  if (M.WRECK !== undefined) SLUMPS[M.WRECK] = 2;
  const SLUMP_W = sci(16), STOPS = new Int32Array(64), ORDER = new Int32Array(64);
  // (no one's to the blade: no owner, no tunnel - or a line's or network's space, PW.looseFree (W3): a road's roof come down into it)
  const free = (world, x, y) => (PW.looseFree ? PW.looseFree(world, x, y) : !PW.getOwner(world, x, y) && !(PW.getFlags(world, x, y) & PW.FLAG.TUNNEL));
  // (PW.TANK_RAMP: a heap's weathered crust - pw-life turns an old heap's top to topsoil and soil, a cell or two over its rubble - is
  // the heap's to a blade: held at old towns' heaps the blade had met land and stood. Land itself - soil on soil - it leaves be)
  const CRUST = new Uint8Array(64); for (const id of [M.TOPSOIL, M.SOIL, M.GRASS]) if (id !== undefined) CRUST[id] = 1;
  function crust(world, x, y) {
    if (PW.TANK_RAMP === false || !CRUST[PW.get(world, x, y) & ID_MASK]) return false;
    for (let d = 1; d <= 3 && y + d < world.height; d += 1) { const id = PW.get(world, x, y + d) & ID_MASK; if (SLUMPS[id]) return true; if (!CRUST[id]) return false; }
    return false;
  }
  function slumpAt(world, t) {
    const { mat, width: W, height: H } = world, [sx, sy] = t.stopAt;
    const d = Math.sign(sx - t.x) || t.facing || 1;
    // (from its nose on - the brink may lie well back of where the drop was read, its stop a dozen columns out past the edge of a
    // block it stands on: read from there, the edge was never in reach and it stood on top for good, the user's 12-21 report)
    const nose = Math.round(t.x + d * bxi(56) * Math.cos(t.angle)), near = PW.TANK_RAMP === false ? sx : d > 0 ? Math.min(sx, nose) : Math.max(sx, nose);
    const a = Math.max(1, Math.min(near - d * sci(3), sx + d * SLUMP_W)), b = Math.min(W - 2, Math.max(near - d * sci(3), sx + d * SLUMP_W));
    const n = Math.min(STOPS.length, b - a + 1);
    const solid = (i) => { const id = mat[i] & ID_MASK; return PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]; };
    for (let c = 0; c < n; c += 1) {
      const x = a + c;
      let y = Math.max(1, Math.round(sy) - sci(40));
      while (y < H - 1 && y < sy + sci(60) && !solid(y * W + x)) y += 1;
      STOPS[c] = y;
    }
    let moved = 0;
    // (PW.TANK_RAMP: a cell a pass, from the pair with the biggest step first - from the near end its cells all went to the ripples its
    // blade had just stirred, and the step that stopped it, further on, was never reached: s11, board/TANK-RUBBLE-LOOP-PLAN-ps.md)
    const big = PW.TANK_RAMP !== false, step = (c) => Math.abs(STOPS[c] - STOPS[c + 1]);
    for (let pass = 0; pass < SLUMP_CELLS && moved < SLUMP_CELLS; pass += 1) {
      let any = false;
      if (big) { for (let c = 0; c + 1 < n; c += 1) ORDER[c] = c; ORDER.subarray(0, Math.max(0, n - 1)).sort((p, q) => step(q) - step(p) || p - q); }
      for (let k = 0; k + 1 < n && moved < SLUMP_CELLS; k += 1) {
        const c = big ? ORDER[k] : k;
        if (big && step(c) <= 1) break;
        const hi = STOPS[c] < STOPS[c + 1] ? c : c + 1, lo = hi === c ? c + 1 : c;
        if (STOPS[lo] - STOPS[hi] <= 1) continue;
        const hx = a + hi, lx = a + lo, i = STOPS[hi] * W + hx, j = (STOPS[lo] - 1) * W + lx;
        const m = mat[i];
        if (!((PW.TANK_RAMP === false ? SLUMPS_OLD : SLUMPS)[m & ID_MASK] || crust(world, hx, STOPS[hi])) || !free(world, hx, STOPS[hi]) || (PW.boreAt && PW.boreAt(world, i))) continue;
        if ((mat[j] & ID_MASK) !== M.AIR || (PW.getOwner(world, lx, STOPS[lo] - 1) && !free(world, lx, STOPS[lo] - 1)) || (PW.boreAt && PW.boreAt(world, j))) continue;
        const paint = PW.getLayer(world, 'paint', hx, STOPS[hi]);
        PW.set(world, hx, STOPS[hi], M.AIR);
        PW.set(world, lx, STOPS[lo] - 1, m);
        if (paint) { PW.setLayer(world, 'paint', lx, STOPS[lo] - 1, paint); PW.setLayer(world, 'paint', hx, STOPS[hi], 0); }
        STOPS[hi] += 1; STOPS[lo] -= 1; moved += (SLUMPS[m & ID_MASK] || 1); any = true;
        if (big) break;
      }
      if (!any) break;
    }
    if (moved) { t.slumped = (t.slumped || 0) + moved; stats.slumped = (stats.slumped || 0) + moved; }
    return moved;
  }
  // A heap stood up to its hull - a fallen building's debris round it, a face of loose stuff higher than it
  // climbs right at its nose - it DOZES: the loose stuff in the columns just ahead of its blade, from its
  // tracks' line up to the column's top, shoved on ahead and spread over the lowest ground there, as plow
  // spreads what it pushes; it then drives into the gap. slumpAt only lays a heap's slope back: a tank
  // sunk in a town's collapse heaps had every slope at rest round it and a face of 14-22 rows of debris at
  // its nose - s7's east neutral town, 14 tanks of both sides held there from minute 20 (WGM's audit and
  // PS's trace, 12-18: 'too steep' on debris and rubble, nothing slumped in 10 s). Only loose stuff no one
  // owns moves - never the ground, a plate, a building, a line, a tunnel's cell; cells moved, never lost.
  const DOZE_W = sci(4);          // columns ahead of its nose it clears a push
  const DOZE_CELLS = Math.max(8, Math.round(60 / (K * K)));   // cells it shoves a push, at most
  const DOZE_TOPS = new Int32Array(PLOW_SPREAD + 1);
  // (a HELD tank's blade, the retry - board/TANK-RAMP-RETRY-PLAN-ps.md, the user's approval 12-22. The trace, s3: 6-7 held tanks at
  // one town's rubble moved 31,033 cells in 9 minutes and none got free - each dozed on the rubble before it, and where another stood
  // there it was ITS face, dozed back. So, held:
  //   1. DOZE_TRIES pushes that move something to open its way; still shut, its blade is still for RETRY_AFTER s - or till the ground
  //      before it comes down (a blast, a heap settling: its tops there lower by more than a push - less what its own blade let down
  //      there, else its face slumping back at it would start it over and over). Held that long a mech of its side
  //      comes to lift it as before (PW.mechs, its stuckFor);
  //   2. none while another tank - either side's, held or going - stands within a hull's length on from its blade: the one in front
  //      goes first. Driving at a face it dozes as before)
  const DOZE_TRIES = 12, RETRY_AFTER = 30, DOZE_CLEAR = bxi(120);
  // (and DRIVING at a face: LOOP_SECS with no column gained while its blade and the face's slump moved more than LOOP_CELLS - the same
  // cells traded back and forth - it stops working that face for RETRY_AFTER s; its side's computer holds it as any tank stopped there,
  // and the held rules above take it from there. board/TANK-RUBBLE-LOOP-PLAN-ps.md, approved 12-22)
  const LOOP_SECS = 10, LOOP_CELLS = 300;
  function loopWatch(t, dt) {
    const L = t.bladeLoop, cells = (t.dozed || 0) + (t.slumped || 0);
    if (!L || Math.abs(t.x - L.x) >= 1 || L.drive !== t.drive) { t.bladeLoop = { x: t.x, drive: t.drive, secs: 0, cells, wait: 0 }; return false; }
    if (L.wait > 0) { L.wait -= dt; if (L.wait > 0) return true; L.wait = 0; L.secs = 0; L.cells = cells; return false; }
    L.secs += dt;
    if (L.secs < LOOP_SECS) return false;
    if (cells - L.cells > LOOP_CELLS) { L.wait = RETRY_AFTER; stats.bladeLoops = (stats.bladeLoops || 0) + 1; return true; }
    L.secs = 0; L.cells = cells;
    return false;
  }
  // (the sum of the tops over the columns on from its nose - lower ground, a bigger sum)
  function faceSum(world, t, dir) {
    const { mat, width: W, height: H } = world, c = Math.cos(t.angle), s = Math.sin(t.angle), nu = dir * bxi(56);
    const nx = Math.round(t.x + nu * c), ny = Math.round(t.y + nu * s);
    let sum = 0;
    for (let d = 1; d <= DOZE_W + PLOW_SPREAD; d += 1) {
      const x = Math.max(1, Math.min(W - 2, nx + dir * d));
      let y = Math.max(1, ny - sci(80));
      while (y < H - 1 && !isSupport(mat[y * W + x])) y += 1;
      sum += y;
    }
    return sum;
  }
  function tankBefore(world, t, dir) {
    const nose = t.x + dir * bxi(56) * Math.cos(t.angle);
    for (const o of world.tanks || []) {
      if (o === t || o.dead || o.carriedBy) continue;
      const u = (o.x - nose) * dir;
      if (u > -bxi(56) && u < DOZE_CLEAR + bxi(56) && Math.abs(o.y - t.y) < sci(60)) return o;
    }
    return null;
  }
  function heldDoze(world, t) {
    const dir = (t.stopAt ? Math.sign(t.stopAt[0] - t.x) : 0) || t.facing || 1, h = t.dozeHold || (t.dozeHold = { tries: 0, wait: 0, sum: 0, slumped: 0, x: t.x });
    // (moved off where it gave up - a lift, let go and stopped again elsewhere: a new hold)
    if (Math.abs(t.x - h.x) > DOZE_CLEAR) { h.tries = 0; h.wait = 0; h.x = t.x; }
    if (h.wait > 0) {
      if (faceSum(world, t, dir) - h.sum <= DOZE_CELLS + (t.slumped || 0) - h.slumped) { stats.dozeWaits = (stats.dozeWaits || 0) + 1; return 0; }
      h.wait = 0; h.tries = 0; stats.dozeFaceDown = (stats.dozeFaceDown || 0) + 1;
    }
    if (tankBefore(world, t, dir)) { stats.dozeBehind = (stats.dozeBehind || 0) + 1; return 0; }
    const moved = doze(world, t);
    if (!moved) return 0;
    h.tries += 1; h.x = t.x;
    // (its way open after the push: its side's next look lets it go - pw-game's HELD_RELOOK)
    if (!ahead(world, t, dir)) { h.tries = 0; return moved; }
    if (h.tries >= DOZE_TRIES) { h.wait = RETRY_AFTER; h.sum = faceSum(world, t, dir); h.slumped = t.slumped || 0; stats.dozeGaveUp = (stats.dozeGaveUp || 0) + 1; }
    return moved;
  }
  function doze(world, t) {
    const { mat, width: W, height: H } = world;
    // (driving: its way; held at a face - see stepOne - the way to where it stopped)
    const dir = t.drive || (t.stopAt ? Math.sign(t.stopAt[0] - t.x) : 0) || t.facing || 1;
    const c = Math.cos(t.angle), s = Math.sin(t.angle), nu = dir * bxi(56);
    const nx = Math.round(t.x + nu * c), ny = Math.round(t.y + nu * s);
    const loose = (x, y) => {
      const i = y * W + x;
      return ((PW.TANK_RAMP === false ? SLUMPS_OLD : SLUMPS)[mat[i] & ID_MASK] > 0 || crust(world, x, y)) && free(world, x, y) && !(PW.boreAt && PW.boreAt(world, i));
    };
    // (where it goes: the lowest top over the columns on past what it clears, each top found from far up - with PW.TANK_RAMP, at or past
    // the column where it stopped: dropped short of it, on the low ripples before the step, the face's slump brought them straight back
    // to its nose and the step was never touched, board/TANK-RUBBLE-LOOP-PLAN-ps.md)
    const off = PW.TANK_RAMP !== false && t.stopAt ? Math.max(DOZE_W, Math.min(PLOW_SPREAD, (t.stopAt[0] - nx) * dir - 1)) : DOZE_W;
    let n = 0;
    for (let d = 1; d <= PLOW_SPREAD; d += 1) {
      const x = nx + dir * (off + d);
      if (x < 1 || x >= W - 1) break;
      let y = Math.max(1, ny - sci(80));
      while (y < H - 1 && !isSupport(mat[y * W + x])) y += 1;
      DOZE_TOPS[n++] = y;
    }
    if (!n) return 0;
    let moved = 0;
    for (let d = 1; d <= DOZE_W && moved < DOZE_CELLS; d += 1) {
      const x = nx + dir * d;
      if (x < 1 || x >= W - 1) break;
      // (the column's stack over its tracks' line, the top first; a cell of anything else in it - the
      // ground, a building - and the column stands as it is)
      let top = ny - 1;
      while (top > 1 && isSupport(mat[(top - 1) * W + x])) top -= 1;
      let fixed = false;
      for (let y = top; y < ny; y += 1) if (isSupport(mat[y * W + x]) && !loose(x, y)) { fixed = true; break; }
      if (fixed) continue;
      for (let y = top; y < ny && moved < DOZE_CELLS; y += 1) {
        if (!isSupport(mat[y * W + x])) continue;
        let best = -1;
        for (let q = 0; q < n; q += 1) if (DOZE_TOPS[q] > 2 && (best < 0 || DOZE_TOPS[q] > DOZE_TOPS[best])) best = q;
        if (best < 0) break;
        const tx = nx + dir * (off + 1 + best), ty = DOZE_TOPS[best] - 1;
        if ((mat[ty * W + tx] & ID_MASK) !== M.AIR) { DOZE_TOPS[best] = 0; continue; }
        const m = mat[y * W + x], paint = PW.getLayer(world, 'paint', x, y);
        PW.set(world, x, y, M.AIR);
        PW.set(world, tx, ty, m);
        if (paint) { PW.setLayer(world, 'paint', tx, ty, paint); PW.setLayer(world, 'paint', x, y, 0); }
        DOZE_TOPS[best] = ty;
        moved += (SLUMPS[m & ID_MASK] || 1);
      }
    }
    if (moved) { t.dozed = (t.dozed || 0) + moved; stats.dozed = (stats.dozed || 0) + moved; }
    return moved;
  }
  // Troopers in its way as it drives (see pw-troops): its own side's step aside as it passes - out of
  // the picture's plane, as on a road, untouched; the other side's it runs down, by its speed (a tank
  // at a walk hurts a man, one at speed kills him).
  const RUN_DOWN = 6 * K;       // of a trooper's 100, for each cell/s of the tank's speed (a cell/s k times the speed)
  function runOver(world, t) {
    const list = world.troops, U = PW.troops;
    if (!list || !list.length || !U) return;
    const P = poseOf(t);
    for (const u of list) {
      if (u.dead || u.buried || (t.side && u.side === t.side) || Math.abs(u.x - t.x) > bx(70) || u.y < t.y - bc(45) || u.y > t.y + bc(8)) continue;
      // (any of its body against the hull or the tracks: a few points down its middle - lying, along it)
      let hit = false;
      const tall = U.heightOf ? U.heightOf(u) : U.HEIGHT, half = U.halfOf ? U.halfOf(u) : U.HALF;
      const along = half > U.HALF ? [-half, -Math.round(half / 2), 0, Math.round(half / 2), half - 1] : [-half, 0, half - 1];
      for (let k = 0; k < (half > U.HALF ? tall : U.HEIGHT) && !hit; k += half > U.HALF ? sci(2) : sci(4)) for (const ox of along) if (pixel(t, P, u.x + ox, u.y - k)) { hit = true; break; }
      if (!hit) continue;
      U.hurt(world, u, Math.abs(t.v) * RUN_DOWN, 'run over');
      u.vx = t.v; u.vy = -sc(30);
    }
  }
  // How deep it wades: the share of its hull's box under water (t.wet), and the way and speed the
  // water there runs (t.flow, cells/s: pw-sim's moving water, left or right - still water none).
  // Wading, it grips the ground the less, drives slower, and a current pushes it along once the
  // water drags harder than its tracks hold: a tank fords a flood up to its hull's waist, and one
  // caught deep in it is carried off (see stepOne).
  const WATER_MOVING = 0x80, WATER_RIGHT = 0x40;   // (pw-sim's flags on a water cell)
  function wade(world, t) {
    const { mat, width: W, height: H } = world, c = Math.cos(t.angle), sn = Math.sin(t.angle);
    // (dry under its belly, and dry before: no water about it - water reaches it from below)
    if (!t.wet) {
      let any = false;
      for (let u = -bxi(56); u <= bxi(56) && !any; u += bxi(28)) {
        const x = (t.x + u * c + bci(2) * sn) | 0, y = (t.y + u * sn - bci(2) * c) | 0;
        any = x > 0 && y > 0 && x < W && y < H && (mat[y * W + x] & ID_MASK) === M.WATER;
      }
      if (!any) { t.flow = 0; return; }
    }
    let n = 0, wet = 0, flow = 0;
    for (let u = -bxi(56); u <= bxi(56); u += bxi(8)) for (let v = -t.art.height + bci(2); v <= -bci(2); v += bci(4)) {
      const x = (t.x + u * c - v * sn) | 0, y = (t.y + u * sn + v * c) | 0;
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
      n += 1;
      const m = mat[y * W + x];
      if ((m & ID_MASK) !== M.WATER) continue;
      wet += 1;
      if (m & WATER_MOVING) flow += m & WATER_RIGHT ? FLOW : -FLOW;
    }
    t.wet = n ? wet / n : 0;
    t.flow = wet ? flow / wet : 0;
  }
  // ---- THE HULL'S LOAD (D1 - the user's 12-21: debris falls onto a moving tank like a physical object, vibrates while the vehicle
  // moves, and eventually drops off to the ground or as dust; board/VEHICLE-DEBRIS-PLAN-ps.md, approved). A tank is not in the world's
  // grid: what fell on it went through its hull and heaped round it - a column under a collapse sunk in its own heap. Now loose grains
  // no one owns that come down into its hull - the sim's falling grains, read in its hull every tick, and landing particles, met as
  // they fall into it (pw-particles asks hullCatch) - are CAUGHT: out of the world into t.load, a heap on its deck in the hull's own
  // frame, column by column (u), riding and tilting with it. The heap lies at its rest - a grain on a column two over its neighbour's
  // rolls down onto it, and one at a deck's end over another rolls off; driving shakes it (a column's top grain hops a column either
  // way, SHAKE_HOPS a second at full speed), the gun's recoil too; what goes past the deck's ends falls off - thrown with the hull's
  // speed, landing as the ground's; ash, and a share of debris, as dust (DUSTS). Cells moved, never lost but the dust. PW.HULL_LOAD
  // (on by default; flags=HULL_LOAD:0 - as before, what falls passes through)
  if (PW.HULL_LOAD === undefined) PW.HULL_LOAD = true;
  const LOAD_ROWS = bci(9);       // grains a deck column holds at most (about 0.7 m of rubble)
  const CATCH_OVER = 1;           // rows over its deck a grain is taken from
  const BELLY_V = Math.round(bc(-16));   // the hull's belly (v): under it is its running gear and the ground's
  const SHAKE_HOPS = 6;           // hops a second of a column's top grain, driving at VMAX
  const SHAKE_BACK = 0.67;        // the share of those hops back along it, driving (what it carries lags as it goes: off its tail)
  const RECOIL_HOP = 0.6;         // the chance a column's top grain hops as its gun fires
  const SHED_V = sc(30), SHED_UP = sc(20);   // cells/s a grain is thrown out off the deck's end, and up
  const CATCH = new Uint8Array(64), DUSTS = new Float32Array(64);
  for (const id of [M.DEBRIS, M.ASH, M.SAND, M.LOOSE_SOIL, M.LOOSE_STONE, M.GRAVEL]) if (id !== undefined && phase[id] === POWDER) CATCH[id] = 1;
  if (M.ASH !== undefined) DUSTS[M.ASH] = 1;
  DUSTS[M.DEBRIS] = 0.25;
  // (its deck's top row (v) in each column u, the hull's and the turret's on its ring - the turret faced either way: one span of
  // columns for both, so a load keeps its columns as it turns about)
  function deckOf(art, facing) {
    if (!art.decks) {
      const h = art.hull, tu = art.turret, r0 = Math.round(art.ring[0]);
      const u0 = Math.min(h.x0, r0 + tu.x0, r0 - tu.x1 - 1), u1 = Math.max(h.x1, r0 + tu.x1, r0 - tu.x0 - 1), n = u1 - u0 + 1;
      const tops = [1, -1].map((f) => {
        const top = new Float32Array(n).fill(Infinity);
        for (let u = h.x0; u <= h.x1; u += 1) for (let v = h.y0; v <= h.y1; v += 1) if (at(h, u, v)) { top[u - u0] = v; break; }
        for (let x = tu.x0; x <= tu.x1; x += 1) for (let s = tu.y0; s <= tu.y1; s += 1) {
          if (!at(tu, x, s)) continue;
          const k = r0 + (f < 0 ? -x - 1 : x) - u0;
          top[k] = Math.min(top[k], Math.round(art.ring[1]) + s);
          break;
        }
        return top;
      });
      let a = 0, b = n - 1;
      while (a < b && tops[0][a] === Infinity && tops[1][a] === Infinity) a += 1;
      while (b > a && tops[0][b] === Infinity && tops[1][b] === Infinity) b -= 1;
      art.decks = { u0: u0 + a, n: b - a + 1, R: tops[0].slice(a, b + 1), L: tops[1].slice(a, b + 1) };
    }
    return { u0: art.decks.u0, n: art.decks.n, top: facing < 0 ? art.decks.L : art.decks.R };
  }
  const loadOf = (t, D) => t.load || (t.load = { b: Array.from({ length: D.n }, () => []), c: Array.from({ length: D.n }, () => []), n: 0 });
  // (a grain onto deck column i - or the lower of its neighbours, the column full; false: no room)
  function putGrain(L, D, i, byte, colour) {
    let k = i;
    if (L.b[k].length >= LOAD_ROWS) {
      const lh = i > 0 ? L.b[i - 1].length : Infinity, rh = i < D.n - 1 ? L.b[i + 1].length : Infinity;
      k = lh <= rh ? i - 1 : i + 1;
      if (k < 0 || k >= D.n || D.top[k] === Infinity || L.b[k].length >= LOAD_ROWS) return false;
    }
    L.b[k].push(byte); L.c[k].push(colour); L.n += 1;
    return true;
  }
  // (the sim's grains in its hull - over its deck down to its belly - taken onto the deck)
  function catchGrid(world, t) {
    const D = deckOf(t.art, t.facing), L = loadOf(t, D), { mat, width: W, height: H } = world;
    const c = Math.cos(t.angle), s = Math.sin(t.angle);
    for (let i = 0; i < D.n; i += 1) {
      const top = D.top[i];
      if (top === Infinity) continue;
      const u = D.u0 + i + 0.5;
      for (let v = top - CATCH_OVER; v < BELLY_V; v += 1) {
        const x = Math.floor(t.x + u * c - (v + 0.5) * s), y = Math.floor(t.y + u * s + (v + 0.5) * c);
        if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) continue;
        const m = mat[y * W + x];
        if (!CATCH[m & ID_MASK] || PW.getOwner(world, x, y)) continue;
        // (only one FALLING - open under it: a grain lying on the ground the hull's box dips into - its nose up a slope of sand, its
        // tail over a heap - is the ground's, pressed by its tracks (see press), never taken up: taken, the hull ate the ground it drove
        // over, and the world went on another way - a tree came down on a man of the group, pw-group-advance s3)
        if (isSupport(mat[(y + 1) * W + x])) continue;
        const paint = PW.getLayer(world, 'paint', x, y);
        PW.set(world, x, y, M.AIR);
        PW.setLayer(world, 'paint', x, y, 0);
        stats.loadCaught = (stats.loadCaught || 0) + 1;
        // (its deck full there, it rolls off the nearer end: what comes down on a hull never goes through it)
        if (!putGrain(L, D, i, m, paint)) throwGrain(world, t, D, i < D.n / 2 ? 0 : D.n - 1, i < D.n / 2 ? -1 : 1, m, paint, L.b[i].length);
      }
    }
  }
  // (a particle falling at (x, y) into tank t's hull - over its deck, above its belly - caught: pw-particles' hullCatch)
  function catchFalling(world, t, x, y, byte, colour) {
    if (t.dead || PW.HULL_LOAD === false || !CATCH[byte & ID_MASK]) return false;
    const D = deckOf(t.art, t.facing), c = Math.cos(t.angle), s = Math.sin(t.angle), dx = x - t.x, dy = y - t.y;
    const i = Math.floor(dx * c + dy * s) - D.u0, v = dy * c - dx * s;
    if (i < 0 || i >= D.n || D.top[i] === Infinity || v < D.top[i] - CATCH_OVER || v >= BELLY_V) return false;
    const L = loadOf(t, D);
    stats.loadCaught = (stats.loadCaught || 0) + 1;
    if (!putGrain(L, D, i, byte, colour)) throwGrain(world, t, D, i < D.n / 2 ? 0 : D.n - 1, i < D.n / 2 ? -1 : 1, byte, colour, L.b[i].length);
    return true;
  }
  // (one grain off deck column i's top, over its end `side` (-1, 1): thrown with the hull's speed - or up as dust)
  function shedGrain(world, t, L, D, i, side) {
    const byte = L.b[i].pop(), colour = L.c[i].pop();
    L.n -= 1;
    throwGrain(world, t, D, i, side, byte, colour, L.b[i].length);
  }
  function throwGrain(world, t, D, i, side, byte, colour, h0) {
    const particles = world.particles, F = PW.PARTICLE;
    if (!particles) return;
    const h = PW.hash3(t.x | 0, world.tick || 0, i * 8 + h0 + ((stats.loadShed || 0) + (stats.loadDust || 0)) * 64), c = Math.cos(t.angle), s = Math.sin(t.angle);
    const u = D.u0 + (side < 0 ? 0 : D.n) + side * 0.5, v = D.top[i] - 1 - h0;
    const x = t.x + u * c - v * s, y = t.y + u * s + v * c;
    const vx = (t.v || 0) * c + side * SHED_V * (0.5 + (h & 255) / 255), vy = (t.v || 0) * s - SHED_UP * ((h >>> 8 & 255) / 255);
    if ((h >>> 16 & 1023) / 1023 < DUSTS[byte & ID_MASK] && M.DUST !== undefined) {
      particles.spawn(x, y, vx * 0.5, vy - sc(10), M.DUST | (2 + (h >>> 26 & 1)) << 6, 0, F.LAND, 0.6 + (h >>> 20 & 63) / 63);
      stats.loadDust = (stats.loadDust || 0) + 1;
    } else {
      particles.spawn(x, y, vx, vy, byte, colour, F.LAND, 6);
      stats.loadShed = (stats.loadShed || 0) + 1;
    }
  }
  // (the heap at its rest: a column's top grain two over its neighbour's - its deck's top and the hull's tilt counted - rolls down
  // onto it; at a deck's end, over another grain, off. `hop`: besides, each column's top grain hops a column either way at that
  // chance - its tracks' shaking, its gun's recoil)
  function settleLoad(world, t, hop) {
    const L = t.load;
    if (!L || !L.n) return;
    const D = deckOf(t.art, t.facing), tilt = Math.sin(t.angle), tick = world.tick || 0;
    const lvl = (k) => -D.top[k] + L.b[k].length - (D.u0 + k) * tilt;   // (its top's height, rows up, the hull's tilt counted)
    for (let k = 0; k < D.n; k += 1) {
      if (!L.b[k].length) continue;
      const r = hop > 0 ? (PW.hash3(t.x | 0, tick, k) & 1023) / 1023 : 1;
      let to = 0;
      if (r < hop) { const back = -(Math.sign(t.v || 0) || 0); to = back && (PW.hash3(k, tick, 0x5ad) & 1023) / 1023 < SHAKE_BACK ? back : back ? -back : (PW.hash3(k, tick, 0x5ad) & 1) ? 1 : -1; }
      else {
        const lo = k > 0 && D.top[k - 1] !== Infinity ? lvl(k) - lvl(k - 1) : (k === 0 && L.b[k].length > 1 ? 2 : 0);
        const hi = k < D.n - 1 && D.top[k + 1] !== Infinity ? lvl(k) - lvl(k + 1) : (k === D.n - 1 && L.b[k].length > 1 ? 2 : 0);
        if (Math.max(lo, hi) >= 2) to = lo > hi ? -1 : hi > lo ? 1 : (k & 1 ? 1 : -1);
      }
      if (!to) continue;
      const j = k + to;
      if (j < 0 || j >= D.n || D.top[j] === Infinity) { shedGrain(world, t, L, D, k, to); continue; }
      if (L.b[j].length >= LOAD_ROWS) continue;
      L.b[j].push(L.b[k].pop()); L.c[j].push(L.c[k].pop());
    }
  }
  // (D3 - board/VEHICLE-DEBRIS-PLAN-ps.md, the user's yes of 12-24: what it carries WEIGHS - LOAD_TONNES at a full deck on a
  // HULL_TONNES hull, its pace and its turret's turn slowed by that share (real: a 60 t tank under 2 t of rubble, about 3%); and a
  // round striking it, or a blast's wave, jolts its load off - each column's top grain hops at HIT_HOP (by the part struck), a
  // blast by its strength. flags=LOAD_WEIGHT:0 - no weight; flags=LOAD_KNOCK:0 - nothing knocked off)
  if (PW.LOAD_WEIGHT === undefined) PW.LOAD_WEIGHT = true;
  if (PW.LOAD_KNOCK === undefined) PW.LOAD_KNOCK = true;
  const LOAD_TONNES = 2, HULL_TONNES = 60, HIT_HOP = 0.8, BLAST_HOP = 1.5;
  function weighed(t) {
    const L = t.load;
    if (PW.LOAD_WEIGHT === false || !L || !L.n) return 1;
    const D = deckOf(t.art, t.facing), full = LOAD_ROWS * D.n;
    return 1 - (LOAD_TONNES / HULL_TONNES) * Math.min(1, L.n / full);
  }
  function knock(world, t, hop) {
    if (PW.LOAD_KNOCK === false || !(hop > 0) || !t.load || !t.load.n || t.dead) return;
    // (each column's top grain thrown off at that chance, over the nearer end - jolted, not rolled)
    const L = t.load, D = deckOf(t.art, t.facing), tick = world.tick || 0;
    for (let k = 0; k < D.n; k += 1) if (L.b[k].length && (PW.hash3(k, tick, 0x6c1) & 1023) / 1023 < hop) shedGrain(world, t, L, D, k, k < D.n / 2 ? -1 : 1);
    stats.loadKnocked = (stats.loadKnocked || 0) + 1;
  }
  // (each tick: what has come down into its hull caught, the heap shaken by its going and at its rest)
  function stepLoad(world, t, dt) {
    if (PW.HULL_LOAD === false || t.carriedBy) return;
    catchGrid(world, t);
    if (!t.load || !t.load.n) return;
    const speed = Math.abs(t.v || 0);
    settleLoad(world, t, speed > sc(4) ? Math.min(1, SHAKE_HOPS * speed / VMAX * dt) : 0);
  }
  // (all of it off at once - the tank destroyed, or carried off)
  function dropLoad(world, t) {
    const L = t.load;
    if (!L || !L.n) return;
    const D = deckOf(t.art, t.facing);
    for (let k = 0; k < D.n; k += 1) while (L.b[k].length) shedGrain(world, t, L, D, k, k < D.n / 2 ? -1 : 1);
  }
  // ---- D2: the MECHS' and the HELICOPTERS' loads (board/VEHICLE-DEBRIS-PLAN-ps.md D2, the user's yes of 12-24) - the same rule on a
  // plain deck: a span of columns at one row over the unit (its wings' top, its cabin roof), carried upright. What falls into it from
  // the sim is caught (as catchGrid); it lies at its rest, shaken off at the unit's own rate - a mech's walk hard, a helicopter's rotor
  // wash harder still and mostly to dust - and all of it off when the unit dies. pw-mechs and pw-heli give the deck each tick:
  // PW.tanks.carry(world, unit, { x0, x1, top, depth, shake (hops a second), dust (the least share to dust), vx, vy }).
  // flags=LOAD_ALL:0 - mechs and helicopters as before (tanks keep D1)
  if (PW.LOAD_ALL === undefined) PW.LOAD_ALL = true;
  function carry(world, u, deck, dt) {
    if (PW.HULL_LOAD === false || PW.LOAD_ALL === false || u.dead) return;
    const n = Math.max(1, Math.round(deck.x1) - Math.round(deck.x0) + 1);
    let L = u.sload;
    if (!L || L.b.length !== n) { if (L && L.n) dropCarried(world, u); L = u.sload = { b: Array.from({ length: n }, () => []), c: Array.from({ length: n }, () => []), n: 0 }; }
    L.x0 = Math.round(deck.x0); L.top = Math.round(deck.top); L.depth = deck.depth || 0; L.vx = deck.vx || 0; L.vy = deck.vy || 0; L.dust = deck.dust || 0;
    const { mat, width: W, height: H } = world;
    for (let i = 0; i < n; i += 1) {
      const x = L.x0 + i;
      if (x < 1 || x >= W - 1) continue;
      for (let y = L.top - CATCH_OVER - L.b[i].length; y < L.top + (deck.depth || 0); y += 1) {
        if (y < 1 || y >= H - 1) continue;
        const m = mat[y * W + x];
        if (!CATCH[m & ID_MASK] || PW.getOwner(world, x, y) || isSupport(mat[(y + 1) * W + x])) continue;
        const paint = PW.getLayer(world, 'paint', x, y);
        PW.set(world, x, y, M.AIR); PW.setLayer(world, 'paint', x, y, 0);
        stats.loadCaught2 = (stats.loadCaught2 || 0) + 1;
        if (L.b[i].length < LOAD_ROWS) { L.b[i].push(m); L.c[i].push(paint); L.n += 1; } else throwCarried(world, L, i, i < n / 2 ? -1 : 1, m, paint);
      }
    }
    // (blown - a rotor's wash: each column's top grain blown straight off at that rate, not hopped along the deck)
    if (L.n && deck.blow) { const tick = world.tick || 0, p = Math.min(1, deck.blow * dt); for (let k = 0; k < n; k += 1) if (L.b[k].length && (PW.hash3(k, tick, 0x6c3) & 1023) / 1023 < p) { const b = L.b[k].pop(), c = L.c[k].pop(); L.n -= 1; throwCarried(world, L, k, k < n / 2 ? -1 : 1, b, c); } }
    if (L.n) shakeCarried(world, u, Math.min(1, (deck.shake || 0) * dt));
  }
  const MECH_COLS = 30000, HELI_COLS = 40000;
  // (a particle falling at (x, y) into a mech's or helicopter's deck - from a row over its heap there to its depth: caught)
  function catchCarriedAt(world, u, x, y, byte, colour) {
    const L = u.sload;
    if (u.dead || !L || PW.LOAD_ALL === false || !CATCH[byte & ID_MASK]) return false;
    const i = Math.floor(x) - L.x0;
    if (i < 0 || i >= L.b.length || y < L.top - CATCH_OVER - L.b[i].length - 1 || y >= L.top + (L.depth || 0)) return false;
    stats.loadCaught2 = (stats.loadCaught2 || 0) + 1;
    if (L.b[i].length < LOAD_ROWS) { L.b[i].push(byte); L.c[i].push(colour); L.n += 1; } else throwCarried(world, L, i, i < L.b.length / 2 ? -1 : 1, byte, colour);
    return true;
  }
  function shakeCarried(world, u, hop) {
    const L = u.sload, n = L.b.length, tick = world.tick || 0;
    for (let k = 0; k < n; k += 1) {
      if (!L.b[k].length) continue;
      let to = 0;
      if (hop > 0 && (PW.hash3((u.x | 0) + k, tick, 0x3d1) & 1023) / 1023 < hop) to = (PW.hash3(k, tick, 0x77) & 1) ? 1 : -1;
      else {
        const lo = k > 0 ? L.b[k].length - L.b[k - 1].length : (L.b[k].length > 1 ? 2 : 0), hi = k < n - 1 ? L.b[k].length - L.b[k + 1].length : (L.b[k].length > 1 ? 2 : 0);
        if (Math.max(lo, hi) >= 2) to = lo > hi ? -1 : hi > lo ? 1 : (k & 1 ? 1 : -1);
      }
      if (!to) continue;
      const j = k + to;
      if (j < 0 || j >= n) { const b = L.b[k].pop(), c = L.c[k].pop(); L.n -= 1; throwCarried(world, L, k, to, b, c); continue; }
      if (L.b[j].length >= LOAD_ROWS) continue;
      L.b[j].push(L.b[k].pop()); L.c[j].push(L.c[k].pop());
    }
  }
  function throwCarried(world, L, i, side, byte, colour) {
    const particles = world.particles, F = PW.PARTICLE;
    if (!particles) return;
    const h = PW.hash3(L.x0 + i, world.tick || 0, ((stats.loadShed2 || 0) + (stats.loadDust2 || 0)) * 64 + i);
    const x = L.x0 + (side < 0 ? -0.5 : L.b.length + 0.5), y = L.top - 1 - L.b[i].length;
    const vx = L.vx + side * SHED_V * (0.5 + (h & 255) / 255), vy = L.vy - SHED_UP * ((h >>> 8 & 255) / 255);
    if ((h >>> 16 & 1023) / 1023 < Math.max(DUSTS[byte & ID_MASK], L.dust) && M.DUST !== undefined) {
      particles.spawn(x, y, vx * 0.5, vy - sc(10), M.DUST | (2 + (h >>> 26 & 1)) << 6, 0, F.LAND, 0.6 + (h >>> 20 & 63) / 63);
      stats.loadDust2 = (stats.loadDust2 || 0) + 1;
    } else {
      particles.spawn(x, y, vx, vy, byte, colour, F.LAND, 6);
      stats.loadShed2 = (stats.loadShed2 || 0) + 1;
    }
  }
  // (D3 for them too: struck, jolted - hop the chance each column's top grain goes; dead, all of it off)
  function knockCarried(world, u, hop) {
    const L = u.sload;
    if (PW.LOAD_KNOCK === false || !L || !L.n || !(hop > 0)) return;
    const tick = world.tick || 0;
    for (let k = 0; k < L.b.length; k += 1) if (L.b[k].length && (PW.hash3(k, tick, 0x6c2) & 1023) / 1023 < hop) { const b = L.b[k].pop(), c = L.c[k].pop(); L.n -= 1; throwCarried(world, L, k, k < L.b.length / 2 ? -1 : 1, b, c); }
    stats.loadKnocked = (stats.loadKnocked || 0) + 1;
  }
  function dropCarried(world, u) {
    const L = u.sload;
    if (!L || !L.n) return;
    for (let k = 0; k < L.b.length; k += 1) while (L.b[k].length) { const b = L.b[k].pop(), c = L.c[k].pop(); L.n -= 1; throwCarried(world, L, k, k < L.b.length / 2 ? -1 : 1, b, c); }
  }
  // (drawn over the mechs and the helicopters: each grain a cell on its deck, a cell's jiggle as it shakes)
  function drawCarried(renderer) {
    const world = renderer.world || (window.pwApp && window.pwApp.world);
    if (!world || PW.LOAD_ALL === false) return;
    const { ctx, camera } = renderer, z = camera.zoom, cell = Math.max(1, Math.round(z)), pal = PW.mat.palettes, tick = world.tick || 0;
    for (const list of [world.mechs, world.helis]) for (const u of list || []) {
      const L = u.sload;
      if (u.dead || !L || !L.n) continue;
      for (let k = 0; k < L.b.length; k += 1) for (let h = 0; h < L.b[k].length; h += 1) {
        const b = L.b[k][h], p = pal[b & ID_MASK], c = L.c[k][h] || (p ? p[((b >> 6) & 3) * 2 + ((k + h) & 1)] : 0);
        if (!c) continue;
        const j = (PW.hash3(k, h, tick >> 2) & 3) === 0 ? 1 : 0;
        ctx.fillStyle = `rgb(${c & 255},${(c >>> 8) & 255},${(c >>> 16) & 255})`;
        ctx.fillRect(Math.round((L.x0 + k - camera.x) * z), Math.round((L.top - 1 - h - j - camera.y) * z), cell, cell);
      }
    }
  }
  { const before = PW.drawUnitsHook; PW.drawUnitsHook = (renderer) => { if (before) before(renderer); drawCarried(renderer); }; }
  // (its load drawn over it into the tank's picture: px32 the picture from world (x0, y0), a pixel every `skip` cells - jiggling a
  // cell as it drives)
  function drawLoad(t, x0, y0, skip, px32, stride, iw, ih) {
    const L = t.load;
    if (!L || !L.n) return;
    const D = deckOf(t.art, t.facing), c = Math.cos(t.angle), s = Math.sin(t.angle), moving = Math.abs(t.v || 0) > sc(4);
    const pal = PW.mat.palettes, tick = (window.pwApp && window.pwApp.world && window.pwApp.world.tick) || 0;
    for (let k = 0; k < D.n; k += 1) {
      const col = L.b[k];
      for (let h = 0; h < col.length; h += 1) {
        const j = moving ? ((PW.hash3(k, h, tick >> 2) & 3) === 0 ? 1 : 0) : 0;
        const u = D.u0 + k + 0.5, v = D.top[k] - 1 - h + 0.5 - j;
        const i = Math.floor((t.x + u * c - v * s - x0) / skip), r = Math.floor((t.y + u * s + v * c - y0) / skip);
        if (i < 0 || r < 0 || i >= iw || r >= ih) continue;
        const b = col[h], p = pal[b & ID_MASK];
        px32[r * stride + i] = L.c[k][h] || (p ? p[((b >> 6) & 3) * 2 + ((k + h) & 1)] : 0);
      }
    }
  }
  // (pw-particles' question, a falling particle at (x, y): is it into a tank's hull, and caught? world.hullCols - each column a tank
  // stands over, its index + 1 - laid each step)
  function hullCatch(world, x, y, byte, colour) {
    const list = world.tanks, cols = world.hullCols;
    if (!cols) return false;
    const n = cols[x | 0];
    // (D2: a mech's deck - its index + MECH_COLS - or a helicopter's - + HELI_COLS)
    if (n >= HELI_COLS) { const u = (world.helis || [])[n - HELI_COLS]; return !!u && catchCarriedAt(world, u, x, y, byte, colour); }
    if (n >= MECH_COLS) { const u = (world.mechs || [])[n - MECH_COLS]; return !!u && catchCarriedAt(world, u, x, y, byte, colour); }
    return !!list && n > 0 && n <= list.length && catchFalling(world, list[n - 1], x, y, byte, colour);
  }
  function layHullCols(world) {
    const W = world.width, list = world.tanks;
    if (!world.hullCols || world.hullCols.length !== W) world.hullCols = new Uint16Array(W);
    const cols = world.hullCols;
    if (world.hullColsSet) for (const [a, b] of world.hullColsSet) cols.fill(0, a, b + 1);
    const set = world.hullColsSet = [];
    if (PW.HULL_LOAD === false) return;
    // (D2: the mechs' and helicopters' decks, where no tank's is)
    if (PW.LOAD_ALL !== false) for (const [units, base] of [[world.mechs, MECH_COLS], [world.helis, HELI_COLS]]) for (let q = 0; units && q < units.length && q < 9999; q += 1) {
      const u = units[q], L = u.sload;
      if (u.dead || !L) continue;
      const a = Math.max(0, L.x0 - 1), b = Math.min(W - 1, L.x0 + L.b.length);
      cols.fill(base + q, a, b + 1);
      set.push([a, b]);
    }
    if (!list) return;
    for (let q = 0; q < list.length && q < 65535; q += 1) {
      const t = list[q];
      if (t.dead) continue;
      const D = deckOf(t.art, t.facing), a = Math.max(0, Math.floor(t.x + D.u0 - 2)), b = Math.min(W - 1, Math.ceil(t.x + D.u0 + D.n + 2));
      cols.fill(q + 1, a, b + 1);
      set.push([a, b]);
    }
  }
  function step(world, dt) {
    // (the rounds in flight - until the world's loop steps them itself - and the tanks among what
    // they can strike)
    if (PW.shots) { PW.shots.addTarget(target); if (!PW.shots.looped) PW.shots.step(world, dt); }
    // (and the troopers - until the world's loop steps them itself: see pw-troops)
    if (PW.troops && !PW.troops.looped) PW.troops.step(world, dt);
    if (PW.jets && !PW.jets.looped) PW.jets.step(world, dt);
    if (PW.helis && !PW.helis.looped) PW.helis.step(world, dt);   // (the helicopters - H1)
    if (PW.rope) PW.rope.step(world, dt);   // (the ropes - H2: hanging from a helicopter's door or a lip)
    if (PW.defence && !PW.defence.looped) PW.defence.step(world, dt);
    if (PW.mechs && !PW.mechs.looped) PW.mechs.step(world, dt);
    // (and what each does on its own - its orders, its sentry: see pw-units)
    if (PW.units && !PW.units.looped) PW.units.step(world, dt);
    if (world.wrecks && world.wrecks.length) stepWrecks(world, dt);
    const list = world.tanks;
    if (!list) { if ((world.mechs && world.mechs.length) || (world.helis && world.helis.length)) layHullCols(world); return; }   // (D2: the mechs' and helicopters' decks laid with no tank in the world too)
    for (const t of list) if (!t.dead) stepOne(world, t, dt);
    // (what falls into its hull caught, its load shaken - see THE HULL'S LOAD; and the columns over each hull laid for the particles)
    for (const t of list) if (!t.dead) stepLoad(world, t, dt);
    layHullCols(world);
    // (its riders where it has gone: in their seats - PW.troops steps them before the tanks move)
    for (const t of list) if (!t.dead && t.riders) for (const r of t.riders) {
      if (!r || !r.aboard || r.aboard.tank !== t) continue;
      const [x, y] = seatAt(t, r.aboard.seat);
      r.x = x; r.y = Math.round(y); r.fallFrom = r.y; r.facing = t.facing;
    }
    for (const t of list) if (!t.art.warm) { warmFrames(t.art); break; }
    // (the dead are let go: what is left of them is the world's now)
    let w = 0;
    for (let q = 0; q < list.length; q += 1) if (!list[q].dead) list[w++] = list[q];
    list.length = w;
  }
  // A drop from a mech's feet (see stepOne): a fall up to a DROP's height its springs take, as driving
  // off a ledge; faster, its hull takes DROP_HURT of its armour for each cell/s over (a cell/s k times
  // the speed: times k) - let fall three DROPs high, about half its armour
  const DROP_SAFE = Math.sqrt(2 * G * DROP), DROP_HURT = 0.5 * K;
  // Where a mech may set it down (the user's 12-14 lift, see PW.mechs): on its way, `dir`, past what
  // stops it - its stop's column and half its hull on - the nearest ground within `range` it stands on
  // and drives off: its wheels' columns' ground within half a STEP of each other, room for its height
  // over them, no water deeper than it fords. { x, y } - its middle there, and the ground - or null.
  function dropSpot(world, t, dir, range) {
    const { mat, width: W } = world, span = bxi(46), half = bxi(56);
    const from0 = t.stopAt && (t.stopAt[0] - t.x) * dir > 0 ? t.stopAt[0] : Math.round(t.x + dir * half);
    const groundAt = (x) => {
      if (x < 1 || x >= W - 1) return -1;
      const top = Math.max(1, (world.groundTop[x] ?? world.height - 1) - t.art.height * 2);
      return surface(world, x, top, t, true);
    };
    for (let d = half; d <= range; d += 1) {
      const x = Math.round(from0 + dir * d);
      if (x - span < 1 || x + span >= W - 1) break;
      let lo = Infinity, hi = -Infinity, ok = true;
      for (let u = -span; u <= span && ok; u += Math.max(1, Math.round(span / 3))) {
        const y = groundAt(x + u);
        if (y < 0) { ok = false; break; }
        lo = Math.min(lo, y); hi = Math.max(hi, y);
      }
      if (!ok || hi - lo > STEP / 2) continue;
      // (room over it, and no deep water on it)
      for (let u = -half; u <= half && ok; u += 2) for (let up = 1; up <= t.art.height && ok; up += 1) {
        const y = lo - up, xx = x + u;
        if (y < 1 || solidFor(world, t, xx, y, mat[y * W + xx])) ok = false;
      }
      if (!ok) continue;
      let water = 0;
      while (water <= DEEP && lo - water - 1 > 0 && (mat[(lo - water - 1) * W + x] & ID_MASK) === M.WATER) water += 1;
      if (water > DEEP) continue;
      return { x, y: lo };
    }
    return null;
  }
  // (set down out of a mech's feet on its tracks: on its way again - what stopped it forgotten, and a
  // match's tank its side's computer had given up on, holding where it stood, back in its hands)
  function setDown(world, t) {
    t.carriedBy = null; t.falling = false; t.tipping = false; t.vy = 0; t.v = 0;
    t.stuckFor = 0; t.stopAt = null; t.blocked = '';
    settle(world, t, 0);
    if (t.game && t.game.stuck) {
      t.game.stuck = null;
      if (t.game.order && t.game.order.type === 'hold') t.game.order = { type: 'auto' };
      if (PW.units && PW.units.order) PW.units.order(world, t, { type: 'auto' });
    }
    stats.setDown = (stats.setDown || 0) + 1;
  }
  function stepOne(world, t, dt) {
    // (a match's tank: manned - see seatAt)
    if (t.crew === undefined && t.game) t.crew = true;
    if (t.reload > 0) t.reload = Math.max(0, t.reload - dt);
    if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - dt);
    // (carried in a mech's feet - the user's 12-14 lift, see PW.mechs: it goes where the mech takes it,
    // its turret and its gunner at work; let go - the mech gone, or letting it fall - it falls)
    if (t.carriedBy) {
      const m = t.carriedBy;
      if (m.dead || !m.liftJob || m.liftJob.tank !== t || !m.liftJob.carrying) { t.carriedBy = null; t.falling = true; t.fromCarry = true; t.vy = Math.max(0, t.vy || 0); }
      else {
        t.v = 0; t.blocked = ''; t.stuckFor = 0;
        aim(t, dt);
        if (t.crew) gunner(world, t, dt);
        if (t.hp < SMOKES) fume(world, t, dt);
        return;
      }
    }
    // (how long it has been stuck: wanting to go and not going, something stopping it - or given up by
    // its side's computer, holding where it is stopped: what a mech's lift looks for, see PW.mechs)
    if ((t.drive && t.blocked && Math.abs(t.v) < sc(1)) || (t.game && t.game.stuck)) t.stuckFor = (t.stuckFor || 0) + dt;
    if (t.dozeHold && t.dozeHold.wait > 0) { t.dozeHold.wait -= dt; if (t.dozeHold.wait <= 0) { t.dozeHold.wait = 0; t.dozeHold.tries = 0; } }
    else if (Math.abs(t.v) > sc(4)) t.stuckFor = 0;
    // (stopped at a face or a drop of loose stuff, its blade at it brings it down - see slumpAt; driving at it and getting nowhere,
    // it stops a while - see loopWatch)
    let looped = false;
    if (PW.TANK_RAMP !== false && t.drive && t.stopAt && (t.stopAt[2] === 'too steep' || t.stopAt[2] === 'drop') && Math.abs(t.v) < sc(1)) looped = loopWatch(t, dt);
    else if (t.bladeLoop && Math.abs(t.v) > sc(4)) t.bladeLoop = null;
    if (!looped && t.stopAt && (t.stopAt[2] === 'too steep' || t.stopAt[2] === 'drop') && Math.abs(t.v) < sc(1) && PW.TANK_PLOW !== false && ((world.tick || 0) + t.seed) % SLUMP_EVERY === 0) {
      // (a face too steep: what slumps first; nothing to lay back - a heap at rest standing up to its hull -
      // it dozes through it, see doze)
      // (driving at it, or HELD there - its side's computer given up on it: pw-game's advance holds a tank stopped by ground no tank
      // takes and asks again every 25 s, and held, it moved nothing, so the face it held at never changed and it held for good -
      // board/TANK-DROPS-PLAN-ps.md, the user's 12-21 report. A player's own hold, no stuck reason, it still leaves be)
      if (!slumpAt(world, t) && t.stopAt[2] === 'too steep') {
        if (t.drive) doze(world, t);
        else if (PW.TANK_RAMP !== false && t.game && t.game.stuck) heldDoze(world, t);
      }
    }
    if (t.drive) t.rear = -t.drive;
    wade(world, t);
    const grip = 1 - BUOY * t.wet;
    // (its tracks off the ground: it does not drive - but it keeps its way as it falls, and goes on
    // with it when it comes down: at its real size, shorter, a sharp crest leaves it in the air off
    // its top, and with its way taken from it there it stopped dead, to start again from rest. Tipping
    // over a crest or a ledge's edge on one wheel, its track still drives on that wheel - it keeps its
    // way and goes on over as it tips, never stopping dead on every bump: the user's, 2026-11-30)
    if (t.falling) { t.blocked = ''; } else {
      // Driving: on to its top speed either way (less, uphill, and less as it is hurt - its engine
      // smoking, burning - and as it wades), braking to a stop before it goes the other way; and
      // braking in time for what stops it ahead, its nose short of it.
      const lame = t.hp < BURNS ? 0.45 : t.hp < SMOKES ? 0.8 : 1;
      // (pushing a heap on before it: slower by what it pushes - see plow)
      if (t.plowLoad) t.plowLoad = t.plowLoad > 0.01 ? t.plowLoad * Math.max(0, 1 - dt / PLOW_FOR) : 0;
      const plowing = t.plowLoad ? 1 - (1 - PLOW_PACE) * Math.min(1, t.plowLoad / plowFull(t)) : 1;
      const want = t.drive * (t.pace ?? 1) * plowing * VMAX * lame * weighed(t) * Math.max(SLOPE_FLOOR, 1 - CLIMB * Math.max(0, -t.drive * Math.sin(t.angle))) * (1 - WADE_SLOW * t.wet);
      t.blocked = want ? ahead(world, t, Math.sign(want)) : '';
      // (held up by paving or rubble no one owns standing over its way - left in the air when the
      // heap went from under it - its nose nudges it: the ground there is looked at again, and what
      // hangs with nothing under it comes down (see pw-stability). Once a second at most, and once
      // for each place it is held up at: a rock face or a roof it does not move)
      if (t.blocked === 'no room' && t.stopCell && world.stability && (world.tick || 0) - (t.nudgedAt ?? -1e9) > 60) {
        const [sx, sy] = t.stopCell, key = sy * world.width + sx;
        // (whatever no one owns: a wreck lodged in a heap over a pocket the tank stood in - the heap
        // never looked at again, its sag never begun - held it there for good, s11 round 2)
        if (key !== t.nudgedCell && !PW.getOwner(world, sx, sy)) {
          t.nudgedAt = world.tick || 0; t.nudgedCell = key;
          world.stability.disturb(sx - sci(8), sy - sci(8), sx + sci(8), sy + sci(8));
        }
      }
      let goal = want;
      // (a tree in its way with its men under its fall: it waits for them to walk out from under it -
      // HOLD_MOST at most, as for a building (see below): men who cannot walk out of the zone it says,
      // it waits on no longer. Waiting on them for good, five of a base's tanks stood 4 minutes on open
      // grass at s7, 12-14. Its wait counted where it began, and begun again only a hull's length on:
      // counted afresh each time the hold let go a moment, a tank stood over a minute at s11)
      const treeHeld = !!want && treeHold(world, t, Math.sign(want));
      if (treeHeld) {
        if (t.treeAt == null || Math.abs(t.x - t.treeAt) > bx(116)) { t.treeAt = t.x; t.treeFor = 0; }
        t.treeFor += dt;
      }
      if (treeHeld && t.treeFor <= HOLD_MOST) goal = 0;
      // (held up where it is - a roof over it, a face it cannot climb - it pushes nothing over, and says
      // nothing is coming down: on the hangar split a tank stopped under a neutral site's overhang
      // said so every tick, and its men waited out of the way for good)
      // (and it waits on its men HOLD_MOST at most: men held in a zone they cannot walk out of - the
      // way out blocked - it waits on no longer, and goes on, saying it all the same)
      const holds = goal && !(t.blocked && t.room < 1) && buildingHold(world, t, Math.sign(goal));
      t.heldFor = holds ? (t.heldFor || 0) + dt : 0;
      if (holds && t.heldFor <= HOLD_MOST) { goal = 0; t.waiting = 'its men'; } else t.waiting = treeHeld && t.treeFor <= HOLD_MOST ? 'its men, a tree' : null;
      if (t.blocked) {
        const room = Math.max(0, t.room), safe = Math.sqrt(2 * BRAKE * grip * room);
        if (Math.abs(goal) > safe) goal = room < 1 ? 0 : Math.sign(want) * safe;   // (room: whole columns - 1 at any scale)
      }
      if (t.v !== goal) {
        const braking = t.v !== 0 && (Math.sign(goal) !== Math.sign(t.v) || Math.abs(goal) < Math.abs(t.v));
        const a = (braking ? BRAKE : ACCEL) * grip * dt;   // (its tracks drive and brake by what they grip)
        let v = goal > t.v ? Math.min(goal, t.v + a) : Math.max(goal, t.v - a);
        if (braking && Math.sign(v) === -Math.sign(t.v)) v = 0;       // (it stops before it goes the other way)
        t.v = v;
      }
      // (a current pushes it along its tracks, once it pushes harder than they grip)
      if (t.flow && t.wet > 0) {
        const push = WATER_DRAG * t.wet * (t.flow * Math.cos(t.angle) - t.v), hold = GRIP * grip;
        if (Math.abs(push) > hold) {
          t.v += (push - Math.sign(push) * hold) * dt;
          t.swept = (t.swept || 0) + dt;
          // (carried the way it is not driving, it still meets what is in its way there)
          if (t.v && Math.sign(t.v) !== Math.sign(want) && ahead(world, t, Math.sign(t.v), true)) t.v = Math.sign(t.v) * Math.min(Math.abs(t.v), Math.sqrt(2 * BRAKE * grip * Math.max(0, t.room)));
        }
      }
    }
    // (falling through water, borne up and slowed by it)
    if (t.falling && t.wet > 0) t.vy -= (G * BUOY + WATER_DRAG * Math.max(0, t.vy)) * t.wet * dt;
    if (t.falling) {
      t.vy += G * dt;
      t.y += t.vy * dt;
      t.x += t.v * dt;
      // (thrown up by a blast, it meets nothing under it until it comes down again)
      const vy0 = t.vy;
      if (t.vy >= 0) settle(world, t, dt);
      // (dropped from a mech's feet - the mech shot down, or let go of it hurt: it comes down hard, and
      // what its springs do not take its hull does - see DROP_SAFE)
      if (!t.falling && t.fromCarry) { t.fromCarry = false; if (vy0 > DROP_SAFE) hurt(world, t, (vy0 - DROP_SAFE) * DROP_HURT, 'fall'); }
      if (!t.falling && !t.tipping) t.vy = 0;          // (it came down on its tracks, the blow taken by its springs)
      if (t.y > world.height + sci(200)) t.dead = true;
    } else {
      t.x += t.v * dt * Math.cos(t.angle);
      t.travel += t.v * dt;
      settle(world, t, dt);
      // (driving: what it rams is crushed, what it drives over flattened)
      if (Math.abs(t.v) > sc(0.5)) { ram(world, t); plow(world, t); flatten(world, t); tracks(world, t, dt); runOver(world, t); }
    }
    aim(t, dt);
    // (its gunner, on his machine gun - see gunner)
    if (t.crew) gunner(world, t, dt);
    // (a click's round - see click: fired once the turret is round to the mark and the gun laid on
    // it and loaded - or let go, never laid in TRIGGER_FOR)
    if (t.trigger > 0) {
      t.trigger -= dt;
      if (t.laid && t.reload <= 0 && !t.turning) { fire(world, t, t.triggerKind); t.trigger = 0; }
      else if (t.trigger <= 0) t.trigger = 0;
    }
    if (t.hp < SMOKES) fume(world, t, dt);
  }
  // (the gun's reach, in the world's frame, facing `side`: GUN_DOWN below the hull's line to
  // GUN_UP above it - the hull's line rising the way the turret faces by -side x its angle)
  const reach = (t, side) => [-side * t.angle - GUN_DOWN * deg, -side * t.angle + GUN_UP * deg];
  // (its fire control: the gun's elevation that puts the round it has loaded on (x, y) from the
  // muzzle's foot - a round falls as it flies, so a far mark is laid on above the line to it; the
  // flatter of the two arcs that reach it, or the line itself where none does)
  function lay(t, px, py, x, y) {
    const dx = Math.abs(x - px), up = py - y, line = Math.atan2(up, dx);
    const k = PW.shots && PW.shots.KINDS[(t.trigger > 0 && t.triggerKind) || t.ammo];   // (the round about to go: see click)
    if (!k || dx < sc(1)) return line;
    const v = k.speed, g = G, v2 = v * v, root = v2 * v2 - g * (g * dx * dx + 2 * up * v2);
    return root < 0 ? line : Math.atan((v2 - Math.sqrt(root)) / (g * dx));
  }
  // The turret faces its target's side, or the way the tank goes, turning round to it over TURN;
  // the gun is laid on the target (or level ahead), held within its reach of the hull.
  function aim(t, dt) {
    let want = 0, side = t.facing;
    if (t.target) {
      const [px, py] = muzzleBase(t);
      side = t.target.x >= px ? 1 : -1;
      want = lay(t, px, py, t.target.x, t.target.y);
    } else if (t.drive) side = t.drive;
    if (side !== t.facing) {
      t.turning += dt * weighed(t);   // (D3: its load slows its turret's turn as it slows its pace)
      if (t.turning >= TURN) { t.facing = side; t.turning = 0; }
    } else if (t.turning > 0) t.turning = Math.max(0, t.turning - dt);
    // (while it turns, the gun holds its elevation)
    t.laid = false;
    if (side === t.facing && !t.turning) {
      const [lo, hi] = reach(t, side);
      want = Math.max(lo, Math.min(hi, want));
      const d = want - t.elevation, s = SLEW * dt * weighed(t);
      t.elevation += Math.abs(d) <= s ? d : Math.sign(d) * s;
      // (on its mark - or as near as its reach of the hull lets it)
      t.laid = !!t.target && Math.abs(d) <= s;
    }
    // (and never outside its reach of the hull, however the hull moves)
    const [lo, hi] = reach(t, t.facing);
    t.elevation = Math.max(lo, Math.min(hi, t.elevation));
  }
  // (where the turret ring is, in the world: on the hull's roof)
  const ringAt = (t) => toWorld(t, t.art.ring[0], t.art.ring[1]);
  // (how far round the turret is: 1 facing t.facing, -1 turned the other way, 0 square to the eye -
  // seen from the side, its length and the gun's shrink as it turns)
  const turnOf = (t) => Math.cos(Math.PI * t.turning / TURN);
  // (the turret's frame, on the hull: t forward the way it faces, s down across it; `k` how far
  // round it is - its length seen shortened by it)
  function turretFrame(t, k = 1) {
    const c = Math.cos(t.angle), s = Math.sin(t.angle), f = t.facing * k;
    return [f * c, f * s, -s, c];
  }
  function muzzleBase(t, k = 1) {
    const [rx, ry] = ringAt(t), [fx, fy, nx, ny] = turretFrame(t, k), [u, v] = t.art.trunnion;
    return [rx + u * fx + v * nx, ry + u * fy + v * ny];
  }
  // (the muzzle: where a shot leaves, and which way - for the guns to come)
  function muzzle(t) {
    const [px, py] = muzzleBase(t), c = Math.cos(t.elevation), s = Math.sin(t.elevation);
    return { x: px + t.facing * c * t.art.barrel, y: py - s * t.art.barrel, dx: t.facing * c, dy: -s };
  }
  // (orders: drive -1 / 0 / +1; aim at a point, or null for level ahead)
  // (pace: the share of its top speed it keeps to - a group's tank holding to its men, see PW.units)
  function drive(t, dir, pace = 1) { t.drive = Math.sign(dir); t.pace = Math.max(0, Math.min(1, pace)); }
  function aimAt(t, x, y) { t.target = x == null ? null : { x, y }; }

  // ---- Drawing -------------------------------------------------------------------------------------------
  // The running gear in hull-local cells, made each frame: the road wheels where their springs hold
  // them, the sprocket and the idler, the return rollers, and the belt round them all - its links
  // and the wheels' spokes turned by the ground covered.
  // (in the world's cells. Its links - 3 of each 9 cells - stay whole cells at any scale: they move
  // with the ground, never sliding on it)
  const GEAR = { u0: -bxi(60), v0: -bci(20), w: 2 * bxi(60) + 1, h: bci(29) };
  function gearOf(t) {
    const { art } = t, { u0, v0, w, h } = GEAR;
    const px = t.gearPx || (t.gearPx = new Uint32Array(w * h));
    px.fill(0);
    // (u to its cell by floor, so the two ends come out each other's mirror)
    const put = (u, v, c) => { const x = Math.floor(u) - u0, y = Math.round(v) - v0; if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = c; };
    // (the user's 12-17: the wheels turn with the ground covered and the links run round with it -
    // a cell at a time and the spokes' angle as they roll, not the GIF's three-frame step every 3 cells)
    const run = Math.floor(t.travel);
    const R = art.R, [su, sv, sr] = art.sprocket, [iu, iv, ir] = art.idler, { st } = art;
    // (the belt's bottom run: under each road wheel, straight between them, rising to the sprocket
    // and the idler at the ends)
    const n = art.wheels.length;
    const bottomAt = (u) => {
      let a = su, b = sv + sr;
      for (let k = 0; k <= n; k += 1) {
        const c = k < n ? art.wheels[k] : iu, d = k < n ? t.springs[k] : iv + ir;
        if (u <= c) return b + (d - b) * (u - a) / (c - a);
        a = c; b = d;
      }
      return b;
    };
    const topV = -bci(15), link = (s) => (((Math.floor(s) + run) % 9) + 9) % 9 < 3;
    const shadow = rgb(TRACK, 0.55), trackC = rgb(TRACK), trackD = rgb(TRACK, 0.8), linkC = rgb(LINK), linkD = rgb(LINK, 0.8), linkL = rgb(LINK, 1.1);
    for (let u = su; u < iu; u += 1) {
      const b = Math.round(bottomAt(u + 0.5));
      for (let v = topV + 2; v < b - 1; v += 1) put(u, v, shadow);    // (the space inside the belt, in shadow)
      const on = link(u);
      put(u, b, on ? linkD : trackD); put(u, b - 1, on ? linkC : trackC);
      put(u, topV, link(-u) ? linkL : trackC); put(u, topV + 1, trackC);
    }
    // (round the sprocket and the idler)
    for (const [cu, cv, r, back] of [[su, sv, sr, true], [iu, iv, ir, false]]) {
      for (let a = 0; a < 48; a += 1) {
        const ang = a / 48 * Math.PI * 2, ca = Math.cos(ang), sa = Math.sin(ang);
        if (back ? ca > 0.05 : ca < -0.05) continue;
        const c = link(a + Math.floor(t.travel * 48 / (2 * Math.PI * (r + bc(1))))) ? linkD : trackD;
        for (let rr = r + bc(0.5); rr <= r + bc(2); rr += bc(0.75)) put(cu + ca * rr, cv + sa * rr, c);
      }
    }
    const disc = (cu, cv, r, face, spokes) => {
      const lit = rgb(face, 1.1), dim = rgb(face, 0.85), spoke = rgb(face, 0.62), rim = rgb(RUBBER), hubL = rgb(HUB, 1.1), hubD = rgb(HUB, 0.9);
      for (let v = Math.floor(cv - r); v <= Math.ceil(cv + r); v += 1) for (let u = Math.floor(cu - r); u <= Math.ceil(cu + r); u += 1) {
        const du = u + 0.5 - cu, dv = v + 0.5 - cv, d = Math.sqrt(du * du + dv * dv);
        if (d > r) continue;
        let c = d > r - bc(1.2) ? rim : d < bc(1.6) ? (dv < 0 ? hubL : hubD) : dv < 0 ? lit : dim;
        // (three spokes, turned as it rolls: the ground covered over its radius)
        if (spokes && d >= bc(1.6) && d <= r - bc(1.2) && Math.abs(Math.sin((Math.atan2(dv, du) - t.travel / r) * 1.5)) < 0.22) c = spoke;
        put(u, v, c);
      }
    };
    disc(su, sv, sr, st.dark, true);
    disc(iu, iv, ir, st.dark, true);
    for (const [cu, cv, r] of art.rollers) disc(cu, cv, r, st.wheel, false);
    for (let i = 0; i < n; i += 1) disc(art.wheels[i], t.springs[i] - R, R, st.wheel, true);
    return px;
  }
  // ---- The turret, and its turning round (N71, N72; the user's photos of tanks seen head-on) ---------
  // The turret is one solid, drawn as it is seen from the side at every angle it is turned to - its
  // side view the first of them, so what turns is the very turret you saw from the side (N72: the
  // user's screenshots, a side sprite that did not look attached to the turning one). Turning to face
  // the other way it swings round through the eye, as a real one turns to lay its gun: half way it
  // faces us - its gun pointing out of the picture, the muzzle's dark bore ringed, the mantlet in the
  // middle of a turret near as wide as the hull, its front and a side in sight - while the hull and
  // tracks under it stay just as they were. The solid: its plan (its half-width along it - PLAN), its
  // side's profile over that, chamfered across, and its mantlet, its sight, its weapon station and the
  // chains under its bustle where they stand on it; seen at each step of a half turn (TURN_FRAMES of
  // them, made once for each army's turret), painted as its side is (turretColour: its pattern, its
  // smoke dischargers, its bustle's rack), its faces lit as they face: its roof lightest, its side,
  // its front darker, its back darker still.
  const TURN_FRAMES = 24;
  // (its plan: the wedge's plates closing forward of its roof, the bustle a little narrower behind)
  const PLAN = (t) => (t >= 8 ? Math.max(0, 24 - (t - 8) * 0.45) : t <= -27 ? 21 : 24);
  const BORE = PW.abgr(14, 14, 16);
  // (the turret as a solid, cell by cell - t along it, w across it (toward the eye at the start of a
  // turn), s down - 0 nothing, 1 its body, 2 the mantlet, 3 the gunner's sight and the weapon
  // station's housing, 4 the weapon station's gun, 5 the chains under the bustle: made once
  // for each army's turret, a layer (s) at a time - `layers` at most this call: made ahead, a layer a
  // tick. Its grid in the world's cells, each cell the design's at its middle - in today's cells,
  // k of them over, as a sprite's: see sprite)
  const G3 = { t0: -bxi(40), w0: -bxi(27), s0: -bci(18), nt: bxi(81), nw: bxi(55), ns: bci(19) };
  function solidOf(art, layers = G3.ns) {
    if (art.solid3) return art.solid3;
    let b = art.solidBuild;
    const { t0, w0, s0, nt, nw, ns } = G3;
    if (!b) {
      // (its side's profile: which cells of each column are inside its outline, and its top - in
      // the design's cells)
      const inside = new Uint8Array(nt * ns), top = new Float32Array(nt).fill(1);
      if (art.shape) for (let i = 0; i < nt; i += 1) for (let k = 0; k < ns; k += 1) {
        if (!inPoly(art.shape, (t0 + i + 0.5) * KX, (s0 + k + 0.5) * KY)) continue;
        inside[k * nt + i] = 1;
        if (top[i] > 0) top[i] = (s0 + k + 0.5) * KY;
      }
      b = art.solidBuild = { inside, top, grid: new Uint8Array(nt * nw * ns), k: 0 };
    }
    const plan = PLAN;
    for (let n = 0; n < layers && b.k < ns; n += 1, b.k += 1) {
      const k = b.k, s = (s0 + k + 0.5) * KY;
      for (let j = 0; j < nw; j += 1) {
        const w = (w0 + j + 0.5) * KX;
        for (let i = 0; i < nt; i += 1) {
          const t = (t0 + i + 0.5) * KX;
          let v = 0;
          if (t >= 24 && t <= 31 && Math.abs(w) <= 5 && s >= -9 && s <= -3) v = 2;
          else if ((t >= 2 && t <= 8 && w >= 8 && w <= 13 && s >= -12 && s <= -10) || (t >= -14 && t <= -6 && w >= -13 && w <= -7 && s >= -12 && s <= -9.5)) v = 3;
          else if (t >= -6 && t <= 6 && w >= -11 && w <= -9 && s >= -12 && s <= -11.5) v = 4;
          // (the ball-and-chain curtain hung round its bustle's foot: chains a cell apart)
          else if (t >= -40 && t <= -27 && s > -4 && s <= -0.5 && (Math.abs(w) >= 19 || t <= -38) && Math.abs(w) <= 21 && (Math.floor(t) & 1) === 0 && (Math.floor(w) & 1) === 0) v = 5;
          else if (!art.shape) v = (t / 26) ** 2 + (w / 21) ** 2 + (s / 11.5) ** 2 <= 1 ? 1 : 0;
          // (chamfered along its roof's edges: its top rows narrower)
          else if (b.inside[k * nt + i]) v = Math.abs(w) <= plan(t) - Math.max(0, b.top[i] + 3 - s) * 1.3 ? 1 : 0;
          b.grid[(k * nw + j) * nt + i] = v;
        }
      }
    }
    if (b.k < ns) return null;
    art.solidBuild = null;
    art.solidTop = b.top;
    return (art.solid3 = b.grid);
  }
  // (the turret turned by th from the way it faced - 0 its side view - seen from the side: a sprite
  // in the turret's own frame, t along the way it faced, s down)
  function makeTurnFrame(art, th) {
    const { st } = art, c = Math.cos(th), sn = Math.sin(th), grid = solidOf(art), plan = PLAN;
    const solid = (t, w, s) => {
      const i = Math.floor(t) - G3.t0, j = Math.floor(w) - G3.w0, k = Math.floor(s) - G3.s0;
      return i < 0 || j < 0 || k < 0 || i >= G3.nt || j >= G3.nw || k >= G3.ns ? 0 : grid[(k * G3.nw + j) * G3.nt + i];
    };
    // (its frame and its depths in the world's cells; its faces and paint the design's, in today's
    // cells - T, WV, S, the point met k of them over; Ti, Wi, Y the design's cells there)
    const x0 = -bxi(48), x1 = bxi(48), y0 = -bci(18), y1 = 0, w = x1 - x0 + 1, h = y1 - y0 + 1, DR = bx(42);
    // (and how near the eye each of its pixels is - D, out towards the eye - for its gun: see pixel)
    const px = new Uint32Array(w * h), kind = new Uint8Array(w * h), depth = new Float32Array(w * h);
    for (let y = y0; y <= y1; y += 1) {
      const s = y + 0.5;
      for (let x = x0; x <= x1; x += 1) {
        const X = x + 0.5;
        // (along the line of sight from the eye inwards: the first of it met, and which of its faces
        // that is - its roof, a side, its front or its back - by the solid's own shape there)
        for (let D = DR; D >= -DR; D -= 0.5) {
          const t = X * c + D * sn, wv = -X * sn + D * c;
          const ti = Math.floor(t);
          const k = solid(t, wv, s);
          if (!k) continue;
          const T = t * KX, WV = wv * KX, S = s * KY, Ti = Math.floor(T), Wi = Math.floor(WV), Y = des(y);
          let face;
          if (art.shape) {
            const top = art.solidTop[Math.max(0, Math.min(G3.nt - 1, ti - G3.t0))];
            const across = plan(T) - Math.max(0, top + 3 - S) * 1.3;
            face = S <= top + 1 ? 'roof' : Math.abs(WV) >= across - 1.2 ? 'side' : T > 0 ? 'front' : 'back';
          } else {
            // (a dome: the way its surface faces there)
            const nt = Math.abs(T) / 676, nw = Math.abs(WV) / 441, ns = Math.abs(S) / 132;
            face = ns > nt && ns > nw && S < -7 ? 'roof' : nw >= nt ? 'side' : T > 0 ? 'front' : 'back';
          }
          let col;
          if (k === 2) col = rgb(toneAt(st, Wi, Y), 0.8);                    // (the mantlet)
          else if (k === 3) col = rgb(toneAt(st, Ti, Wi), S < -11 ? 1.1 : 0.9);    // (its sight, the weapon station)
          else if (k === 4) col = rgb(IRON);                                  // (the weapon station's gun)
          else if (k === 5) col = rgb(st.dark, (Math.floor(S) & 1) ? 0.62 : 0.85);   // (its chains, ball by ball)
          else if (face === 'roof') col = rgb(toneAt(st, Ti, Wi), 1.16);      // (its roof)
          else {
            // (its side, painted and lit as it always was)
            if (face === 'side') col = art.turretColour(Ti, Y, 1 - (Y + 17) / 18 * 0.18);
            else if (face === 'front') col = rgb(toneAt(st, Wi, Y), 0.86);     // (its front)
            else col = rgb(toneAt(st, Wi, Y), 0.76);                            // (its back)
          }
          px[(y - y0) * w + x - x0] = col; kind[(y - y0) * w + x - x0] = 1; depth[(y - y0) * w + x - x0] = D;
          break;
        }
      }
    }
    // (lit from above: its top edges lighter, its bottom and ends darker - as a sprite is)
    const out = new Uint32Array(px);
    const dim = (col, f) => PW.abgr(Math.min(255, (col & 255) * f), Math.min(255, (col >>> 8 & 255) * f), Math.min(255, (col >>> 16 & 255) * f));
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const q = y * w + x;
      if (!kind[q]) continue;
      if (y === 0 || !kind[q - w]) out[q] = dim(px[q], 1.12);
      else if (y === h - 1 || !kind[q + w]) out[q] = dim(px[q], 0.68);
      else if (x === 0 || x === w - 1 || !kind[q - 1] || !kind[q + 1]) out[q] = dim(px[q], 0.82);
    }
    return { x0, y0, x1, y1, w, h, px: out, depth };
  }
  function turnFrame(art, f) {
    const q = Math.max(0, Math.min(TURN_FRAMES, Math.round(f * TURN_FRAMES)));
    const frames = art.turnFrames || (art.turnFrames = []);
    return frames[q] || (frames[q] = makeTurnFrame(art, Math.PI * q / TURN_FRAMES));
  }
  // (made ahead, a frame a tick, once a tank of an army is out: ready before it first turns)
  function warmFrames(art) {
    if (art.warm) return;
    if (!art.solid3 && !solidOf(art, 4)) return;
    const frames = art.turnFrames || (art.turnFrames = []);
    for (let q = 0; q <= TURN_FRAMES; q += 1) if (!frames[q]) { frames[q] = makeTurnFrame(art, Math.PI * q / TURN_FRAMES); return; }
    art.warm = true;
  }

  // A tank's pose as it is drawn - its turret turned as far round as it is (turnFrame), the gun's
  // line, run back after a round - for its drawing, for what a round strikes of it, and for the wreck
  // it leaves: one look, cell for cell, in all three.
  function poseOf(t) {
    const { art } = t;
    // (the gun seen shortened as the turret turns, by all of it - half way, pointing out at us, its
    // bore ringed, its muzzle end the nearer)
    const k = turnOf(t);
    const [rx, ry] = ringAt(t), [tfx, tfy, tnx, tny] = turretFrame(t, 1), [bx, by] = muzzleBase(t, k);
    const L = art.barrel - (t.recoil > 0 ? KICK * t.recoil / RECOIL : 0), gdx = t.facing * k * Math.cos(t.elevation) * L, gdy = -Math.sin(t.elevation) * L;
    const glen = Math.hypot(gdx, gdy), toward = t.turning > 0 ? Math.sin(Math.PI * t.turning / TURN) * Math.cos(t.elevation) : 0;
    // (the turret's frame turned back: a world offset from the ring to its t, s - det)
    return { c: Math.cos(t.angle), s: Math.sin(t.angle), rx, ry, tfx, tfy, tnx, tny, det: tfx * tny - tfy * tnx, bx, by, L, gdx, gdy, glen,
      gux: glen > 1e-6 ? gdx / glen : 0, guy: glen > 1e-6 ? gdy / glen : 0, gear: null,
      turn: turnFrame(art, t.turning / TURN), turned: t.turning > 0, ring: toward > 0.45, toward, sn: Math.sin(Math.PI * t.turning / TURN) };
  }
  // (the box it takes up in the world: its hull and running gear, turret and gun)
  function boxOf(t, P) {
    let x0 = Math.min(P.bx, P.bx + P.gdx), x1 = Math.max(P.bx, P.bx + P.gdx), y0 = Math.min(P.by, P.by + P.gdy), y1 = Math.max(P.by, P.by + P.gdy);
    // (its hull's and running gear's bounds, and its turret's frame's, a cell out: -61 to 61, -31 to
    // 9 and -49 to 49, -18 to 1 at k = 1)
    const gu0 = GEAR.u0 - 1, gu1 = GEAR.u0 + GEAR.w, gv0 = t.art.hull.y0 - 1, gv1 = GEAR.v0 + GEAR.h, F = P.turn;
    for (const [u, v] of [[gu0, gv0], [gu1, gv0], [gu0, gv1], [gu1, gv1]]) {
      const [wx, wy] = toWorld(t, u, v);
      x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); y0 = Math.min(y0, wy); y1 = Math.max(y1, wy);
    }
    for (const [u, v] of [[F.x0 - 1, F.y0], [F.x1 + 1, F.y0], [F.x0 - 1, F.y1 + 1], [F.x1 + 1, F.y1 + 1]]) {
      const wx = P.rx + u * P.tfx + v * P.tnx, wy = P.ry + u * P.tfy + v * P.tny;
      x0 = Math.min(x0, wx); x1 = Math.max(x1, wx); y0 = Math.min(y0, wy); y1 = Math.max(y1, wy);
    }
    return [x0, y0, x1, y1];
  }
  // The colour of tank t at world point (wx, wy) in pose P (0: none of it there), its part left in
  // PART: the gun, the turret, the hull, the running gear. Where a round struck it, it is scarred.
  const GUN = 1, TURRET = 2, HULL = 3, RUNNING = 4;
  let PART = 0;
  // (the gun at (wx, wy): a tube from the trunnion, thicker at its fume extractor and its muzzle -
  // seen end-on while the turret turns, its muzzle's ring. GUN_D: how near the eye it is there, as
  // the turret's frames measure it: the trunnion t along the turret, and on along the gun)
  let GUN_D = 0;
  function gunAt(t, P, wx, wy) {
    const { art } = t;
    const gx = wx - P.bx, gy = wy - P.by, L = P.L, glen = P.glen;
    // (pointing out at us as it turns: its muzzle's ring, the bore dark in it)
    if (P.ring) {
      const mx = gx - P.gdx, my = gy - P.gdy, m2 = mx * mx + my * my;
      if (m2 <= 10.5 / (KY * KY)) { GUN_D = (art.trunnion[0] + L * Math.cos(t.elevation)) * P.sn; return m2 <= 3.2 / (KY * KY) ? BORE : my < 0 ? art.barrelL : art.barrelD; }
    }
    const along = gx * P.gux + gy * P.guy, across = gx * P.guy - gy * P.gux;
    const f = glen > 1e-6 ? along / glen * L : 0;
    GUN_D = (art.trunnion[0] + Math.max(0, f) * Math.cos(t.elevation)) * P.sn;
    if (along >= -bx(2) && along <= glen) {
      // (and as it comes round towards us, its muzzle end the nearer, the bigger - never thinner
      // than a cell across, however small the scale: half a cell either side at least)
      const near = P.toward > 0 && glen > 1e-6 ? 1 + 0.55 * P.toward * Math.max(0, along / glen) : 1;
      const half = Math.max(0.5, (f > L * 0.4 && f < L * 0.4 + bx(9) ? bc(2.5) : f > L - bx(3) ? bc(2) : bc(1.6)) * near);
      if (across >= -half && across <= half) {
        // (its thermal sleeve: the bands that clamp it, every 13 cells along it - the design's,
        // today's cells: see sprite)
        if (f > bx(8) && f < L - bx(4) && Math.floor(f * KX) % 13 === 0) return art.barrelD;
        return across < -half + bc(1) ? art.barrelL : across > half - bc(1) ? art.barrelD : art.barrelC;
      }
    }
    if (glen < bx(6) && gx * gx + gy * gy <= 6.25 / (KY * KY)) return gx * gx + gy * gy <= 1.5 / (KY * KY) ? art.barrelD : art.barrelC;
    return 0;
  }
  function pixel(t, P, wx, wy) {
    const { art } = t;
    // The turret, on its ring, facing its way, turned as far round as it is; and its gun, coming out
    // of its mantlet - whichever is the nearer the eye there: the gun's root is inside the turret,
    // out of sight, and the turret turned round towards us has the gun in front of it.
    const rdx = wx - P.rx, rdy = wy - P.ry;
    const tt = Math.floor((rdx * P.tny - rdy * P.tnx) / P.det), ts = Math.floor((rdy * P.tfx - rdx * P.tfy) / P.det);
    let col = at(P.turn, tt, ts);
    const gun = gunAt(t, P, wx, wy);
    // (what is chipped off it is not there: see chip)
    if (col && t.holes && !P.turned && t.holes.turret[(ts - P.turn.y0) * P.turn.w + tt - P.turn.x0]) col = 0;
    if (gun && (!col || GUN_D >= P.turn.depth[(ts - P.turn.y0) * P.turn.w + tt - P.turn.x0] - 0.5)) { PART = GUN; return gun; }
    if (col) { PART = TURRET; return t.scars.length && !P.turned ? scarred(t, col, TURRET, tt, ts) : col; }
    // The hull and its running gear, along the ground under it.
    const dx = wx - t.x, dy = wy - t.y;
    const u = Math.floor(dx * P.c + dy * P.s), v = Math.floor(dy * P.c - dx * P.s);
    col = at(art.hull, u, v);
    if (col && t.holes && t.holes.hull[(v - art.hull.y0) * art.hull.w + u - art.hull.x0]) col = 0;
    if (col) { PART = HULL; return t.scars.length ? scarred(t, col, HULL, u, v) : col; }
    const gu = u - GEAR.u0, gv = v - GEAR.v0;
    if (gu >= 0 && gv >= 0 && gu < GEAR.w && gv < GEAR.h) {
      if (!P.gear) P.gear = gearOf(t);
      col = P.gear[gv * GEAR.w + gu];
      if (col) { PART = RUNNING; return col; }
    }
    PART = 0;
    return 0;
  }
  // (a scar where a round struck: the paint burnt off round it, black at its heart - kept in its
  // own part's frame, so it moves and turns with it)
  function scarred(t, col, part, a, b) {
    for (const mark of t.scars) {
      if (mark[0] !== part) continue;
      const d2 = (a - mark[1]) * (a - mark[1]) + (b - mark[2]) * (b - mark[2]), r = mark[3];
      if (d2 > r * r) continue;
      const k = d2 < r * r * 0.3 ? 0.25 : 0.55 + 0.1 * (PW.hash2(a, b) & 3);
      return PW.abgr((col & 255) * k, (col >>> 8 & 255) * k, (col >>> 16 & 255) * k);
    }
    return col;
  }
  let canvas = null, ctx2 = null, image = null, px32 = null;
  function draw(renderer) {
    const world = renderer.world || (window.pwApp && window.pwApp.world) || current;
    const list = world && world.tanks;
    if (!list || !list.length) return;
    const { ctx, camera, view } = renderer;
    const z = camera.zoom, skip = Math.max(1, Math.floor(1 / z));
    const vx0 = camera.x, vy0 = camera.y, vx1 = vx0 + view.width / z, vy1 = vy0 + view.height / z;
    const now = (typeof performance !== 'undefined' ? performance.now() : 0) / 1000;
    for (const t of list) {
      if (t.dead) continue;
      // (drawn as it rides, not as each tick lays it: its hull's pitch and height and its wheels' springs
      // eased toward the ground's lay - see eased; the tank's own pose, its rounds' hits, untouched)
      const was = eased(t, now);
      try {
      const P = poseOf(t);
      let [x0, y0, x1, y1] = boxOf(t, P);
      x0 = Math.max(Math.floor(x0 - bci(4)), Math.floor(vx0)); x1 = Math.min(Math.ceil(x1 + bci(4)), Math.ceil(vx1));
      y0 = Math.max(Math.floor(y0 - bci(4)), Math.floor(vy0)); y1 = Math.min(Math.ceil(y1 + bci(4)), Math.ceil(vy1));
      if (x1 <= x0 || y1 <= y0) continue;
      const iw = Math.ceil((x1 - x0) / skip), ih = Math.ceil((y1 - y0) / skip);
      if (!canvas || canvas.width < iw || canvas.height < ih) {
        const cw = Math.ceil(Math.max(iw, canvas ? canvas.width : 0) / 128) * 128, ch = Math.ceil(Math.max(ih, canvas ? canvas.height : 0) / 128) * 128;
        canvas = document.createElement('canvas');
        canvas.width = cw; canvas.height = ch;
        ctx2 = canvas.getContext('2d'); image = ctx2.createImageData(cw, ch); px32 = new Uint32Array(image.data.buffer);
      }
      const stride = canvas.width;
      for (let j = 0; j < ih; j += 1) {
        const wy = y0 + j * skip + 0.5, row = j * stride;
        px32.fill(0, row, row + iw);
        for (let i = 0; i < iw; i += 1) {
          const col = pixel(t, P, x0 + i * skip + 0.5, wy);
          if (col) px32[row + i] = col;
        }
      }
      drawLoad(t, x0, y0, skip, px32, stride, iw, ih);
      ctx2.putImageData(image, 0, 0, 0, 0, iw, ih);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(canvas, 0, 0, iw, ih, Math.round((x0 - vx0) * z), Math.round((y0 - vy0) * z), Math.round(iw * skip * z), Math.round(ih * skip * z));
      // (its gunner kneeling on its turret's roof - see seatAt; its riders are troopers, drawn with them)
      const A = PW.unitArt;
      if (t.crew && A) {
        const [clip, frame, dir] = gunnerPose(world, t), s = A.sprite('trooper', clip, frame, t.style);
        if (s) {
          const [gx, gy] = gunnerAt(t);
          A.draw(renderer, s, gx, gy, dir);
          if (clip === 'crouchFire' && frame % 2 === 1 && A.flash) A.flash(renderer, s, gx, gy, dir);
        }
      }
      } finally { unease(t, was); }
    }
  }
  // The user's 12-17, the janky motion: on ground of whole cells each tick lays the hull along its wheels
  // anew, and a cell's step under one wheel pitched it a degree or two at once and back - it shook as it
  // drove. Drawn, its pitch, its height and its springs follow the ground's lay eased - a time constant of
  // EASE_PITCH, EASE_Y, EASE_SPRING s, as a hull's mass and its dampers ride it - and snap to it when it
  // is far off (put down, fallen, a new tank). Drawing only: put back after it is drawn (unease).
  const EASE_PITCH = 0.12, EASE_Y = 0.07, EASE_SPRING = 0.05, EASE_SNAP = bc(12);
  function eased(t, now) {
    const was = { angle: t.angle, y: t.y, springs: t.springs };
    let v = t.vis;
    const dt = v ? now - v.at : 0;
    if (!v || !(dt >= 0) || dt > 0.5 || Math.abs(v.y - t.y) > EASE_SNAP || Math.abs(v.angle - t.angle) > 0.6 || t.falling || t.tipping) {
      v = t.vis = { angle: t.angle, y: t.y, springs: Float64Array.from(t.springs), at: now };
      return was;
    }
    const k = (tau) => 1 - Math.exp(-dt / tau);
    v.angle += (t.angle - v.angle) * k(EASE_PITCH);
    v.y += (t.y - v.y) * k(EASE_Y);
    for (let i = 0; i < t.springs.length; i += 1) v.springs[i] += (t.springs[i] - v.springs[i]) * k(EASE_SPRING);
    v.at = now;
    t.angle = v.angle; t.y = v.y; t.springs = v.springs;
    return was;
  }
  function unease(t, was) { t.angle = was.angle; t.y = was.y; t.springs = was.springs; }
  // (drawn with the units, after whatever else draws there)
  const before = PW.drawUnitsHook;
  PW.drawUnitsHook = (renderer) => { if (before) before(renderer); draw(renderer); };

  // ---- Fighting (N77) -------------------------------------------------------------------------------
  // Its gun fires the round it has loaded (PW.shots: an armour-piercing dart, 'ap', or a
  // high-explosive shell, 'he'), laid by its fire control (see lay); it reloads in RELOAD. What it
  // takes - a round striking its own pixels, a blast in reach - comes off its armour: a dart that
  // strikes it takes 60 of its 100 (less on its tracks, little on its gun), a high-explosive shell
  // its hit and its burst, a missile nearly all; a rifle bullet only sparks off it. Hurt, it is
  // chipped away as a building is (see chip), smokes from its engine deck and goes slower; badly
  // hurt it burns. When its armour is gone it is destroyed: its fuel and ammunition go up in a
  // burst of flame and smoke - no blast, only fire (see cookOff) - its turret thrown off its ring,
  // if what killed it went in hard - and what is left of it, burnt black, falls as a wreck: rigid pieces (see
  // pw-fragments) that come to rest as ruin - part of the ground, its shape and its burnt colours
  // still its own, as a building's ruins are - burning a while, its smoke hanging over the place
  // long after; the town's crews clear it in time, as any ruin.
  // (`kind`: the round to fire this once, if not the one it has up - see click)
  // (DANGER CLOSE: a high-explosive shell whose first solid lies within its own burst and a half of the muzzle
  // would go up over the tank and its men - since the bigger shell of the user's 12-19 (turn 301) the burst
  // reaches them: s11's assault group lost 5 men to their own tank's shell bursting on the bank at its muzzle,
  // the debris coming down on them a second on (pw-group-advance). There it fires a dart instead)
  // (and an own tank or man in the line within that reach: it holds its fire - a dart would hurt him too)
  const DANGER = 1.5;
  function dangerClose(world, m, kind, t) {
    const K = PW.shots.KINDS && PW.shots.KINDS[kind];
    const R = K && K.blast ? K.blast[0] * DANGER : sc(30), back = world.backGrid;
    // (an own hull: its own drawn pixels on the line, from the muzzle out - two of a group pulled up on one
    // spot, s11's assault at 4534,825, the second's shell burst in the first's hull at the muzzle)
    const B = bc(8), hull = target.hit(world, { from: t }, m.x - m.dx * B, m.y - m.dy * B, m.x + m.dx * R, m.y + m.dy * R);   // (from a little behind the muzzle: the shell burst 2 cells behind it, in the other's hull)
    if (hull && hull.ref && hull.ref.side === t.side) return 'friend';
    for (const o of world.troops || []) {
      if (o.dead || o.side !== t.side) continue;
      const along = (o.x - m.x) * m.dx + (o.y - bc(6) - m.y) * m.dy;
      if (along < -sc(4) || along > R) continue;
      const off = Math.abs((o.x - m.x) * m.dy - (o.y - bc(6) - m.y) * m.dx);
      if (off <= sc(6)) return 'friend';
    }
    // (and its OWN MEN round where the shell will burst - its target: the bigger shell of turn 301 burst among them. s7 flags-on,
    // the right's gap to minute 20: 79 of its own men killed by blasts, 42 of them its tanks' he bursts (r13) among men fighting at
    // the neutral town #8 - PS's shooter attribution, 12-19. There it fires a dart, its burst a few cells)
    if (K && K.blast && t.target) for (const o of world.troops || []) {
      if (o.dead || o.side !== t.side) continue;
      if (Math.hypot(o.x - t.target.x, o.y - bc(6) - t.target.y) <= R) return 'solid';
    }
    if (!K || !K.blast) return null;
    for (let d = 1; d <= R; d += 1) {
      const x = Math.round(m.x + m.dx * d), y = Math.round(m.y + m.dy * d);
      if (PW.mat.stopsShots[PW.get(world, x, y) & ID_MASK]) return 'solid';
      if (back && PW.mat.stopsShots[PW.get(back, x, y) & ID_MASK]) return 'solid';
    }
    return null;
  }
  function fire(world, t, kind = null) {
    if (!t || t.dead || t.reload > 0 || t.turning || t.falling || !PW.shots) return null;
    const m = muzzle(t);
    let k = kind || t.ammo;
    const close = dangerClose(world, m, k, t);
    if (close === 'friend') { stats.heldForFriends = (stats.heldForFriends || 0) + 1; return null; }
    if (close === 'solid') { k = 'ap'; stats.dangerClose = (stats.dangerClose || 0) + 1; }
    const shot = PW.shots.fire(world, { kind: k, x: m.x, y: m.y, dx: m.dx, dy: m.dy, side: t.side, from: t, spread: 0.002 });
    t.reload = RELOAD; t.recoil = RECOIL;
    if (t.load && t.load.n) settleLoad(world, t, RECOIL_HOP);   // (its recoil shakes its load)
    // (its recoil: the round's momentum, the other way - the hull rocks back on its tracks)
    if (!t.tipping) t.v -= t.facing * Math.cos(t.elevation) * sc(9);
    PW.shots.report(world, m.x, m.y, m.dx, m.dy, 6);
    return shot;
  }
  // (what a round meets of it: its own pixels as drawn - see pixel)
  const target = {
    hit(world, s, x0, y0, x1, y1) {
      const list = world.tanks;
      if (!list || !list.length) return null;
      let best = null;
      const sx = x1 - x0, sy = y1 - y0, len2 = sx * sx + sy * sy;
      for (const t of list) {
        if (t.dead || t === s.from) continue;
        // (near it at all: within its reach - hull, turret and gun - of its middle)
        const mx = t.x + Math.sin(t.angle) * bc(16), my = t.y - Math.cos(t.angle) * bc(16);
        const f0 = len2 ? Math.max(0, Math.min(1, ((mx - x0) * sx + (my - y0) * sy) / len2)) : 0;
        if (Math.hypot(x0 + sx * f0 - mx, y0 + sy * f0 - my) > bx(110)) continue;
        const P = poseOf(t), n = Math.max(1, Math.ceil(Math.sqrt(len2)));
        for (let q = 0; q <= n; q += 1) {
          const f = q / n;
          if (best && f >= best.f) break;
          if (pixel(t, P, x0 + sx * f, y0 + sy * f)) { best = { f, x: x0 + sx * f, y: y0 + sy * f, ref: t, part: PART }; break; }
        }
      }
      return best;
    },
    strike(world, t, s, x, y, part) {
      const share = part === GUN ? 0.25 : part === RUNNING ? 0.6 : 1, dmg = (s.k.damage || 0) * share;
      if (dmg > 0) {
        scar(t, x, y, part, s.k.blast ? bc(5) : bc(3));
        // (a bite out of its plate where it struck, thrown on the way the round went)
        if (part !== GUN && part !== RUNNING) chipAt(world, t, x, y, part, bc(1.2 + Math.sqrt(dmg) * 0.55), s.vx * 0.15, s.vy * 0.15);
      } else if (PW.shots && PW.shots.spark) PW.shots.spark(world, x, y, -s.vx * 0.05, -s.vy * 0.05, 3);
      hurt(world, t, dmg, s.kind);
      knock(world, t, HIT_HOP * share);   // (D3: struck, its load jolted off)
      return true;
    },
  };
  // (where world point (x, y) is in a part's own frame: its turret's - t along it, s down - or its
  // hull's - u along it, v down)
  function partFrame(t, x, y, part) {
    if (part === TURRET || part === GUN) {
      const P = poseOf(t), rdx = x - P.rx, rdy = y - P.ry;
      return [TURRET, (rdx * P.tny - rdy * P.tnx) / P.det, (rdy * P.tfx - rdx * P.tfy) / P.det];
    }
    const dx = x - t.x, dy = y - t.y, c = Math.cos(t.angle), s = Math.sin(t.angle);
    return [HULL, dx * c + dy * s, dy * c - dx * s];
  }
  // (a scar where it was struck, kept in its part's own frame: see scarred)
  function scar(t, x, y, part, r) {
    const [p, a, b] = partFrame(t, x, y, part);
    t.scars.push([p, a, b, r]);
    if (t.scars.length > 10) t.scars.shift();
  }
  // Chipped, as a building's walls are (N77): what strikes it bites its plate away - a ragged hole
  // where a round went in, a bite out of its edge where a blast caught it - and as it is hurt more
  // its edges are chipped away all over, its skirts, fenders and bustle racks first: how much of it
  // is gone shows how near it is to going up. A chip is gone from it - the round, the eye and its
  // wreck all see the hole (see pixel) - and its bits of plate are thrown off as metal debris. (The
  // holes are kept in each part's own frame: its hull's, and its turret's as seen side on - a
  // turret part way round, turning, shows them again when it has turned.)
  const CHIP_EVERY = 4;         // armour's worth of hurt a chip off its edges takes (25 by the time it goes up)
  const METAL_DEBRIS = M.DEBRIS | PW.DEBRIS_KIND.METAL << 6;
  // (a part's sprite and its holes: its hull's, or its turret's side on)
  function partOf(t, part) {
    const s = part === TURRET ? turnFrame(t.art, 0) : t.art.hull;
    const holes = t.holes || (t.holes = { hull: new Uint8Array(t.art.hull.w * t.art.hull.h), turret: new Uint8Array(turnFrame(t.art, 0).w * turnFrame(t.art, 0).h) });
    return [s, part === TURRET ? holes.turret : holes.hull];
  }
  // (the world point of (a, b) in a part's frame - see partFrame)
  function partPoint(t, part, a, b) {
    if (part === TURRET) { const P = poseOf(t); return [P.rx + a * P.tfx + b * P.tnx, P.ry + a * P.tfy + b * P.tny]; }
    return toWorld(t, a, b);
  }
  // (bite a ragged hole of radius r out of a part at (a, b) in its frame, its bits thrown off with
  // (fx, fy) on what flings them out from the hole; the number of its cells gone)
  function chip(world, t, part, a, b, r, fx = 0, fy = 0) {
    const [s, holes] = partOf(t, part), particles = world.particles, F = PW.PARTICLE;
    let n = 0;
    for (let y = Math.floor(b - r - 1); y <= Math.ceil(b + r + 1); y += 1) for (let x = Math.floor(a - r - 1); x <= Math.ceil(a + r + 1); x += 1) {
      if (x < s.x0 || y < s.y0 || x > s.x1 || y > s.y1) continue;
      const k = (y - s.y0) * s.w + (x - s.x0);
      if (!s.px[k] || holes[k]) continue;
      const h = PW.hash3(x + t.seed * 131, y, part), dx = x + 0.5 - a, dy = y + 0.5 - b, d = Math.hypot(dx, dy);
      if (d > r * (0.65 + (h & 15) / 25)) continue;
      holes[k] = 1;
      n += 1;
      if (particles && F && (h >>> 4 & 1) === 0) {
        const [wx, wy] = partPoint(t, part, x + 0.5, y + 0.5), out = sc(30 + (h >>> 5 & 63));
        particles.spawn(wx, wy, fx + (dx / (d || 1)) * out, fy + (dy / (d || 1)) * out - sc(20), METAL_DEBRIS, s.px[k], F.LAND, 6);
      }
    }
    return n;
  }
  // (a chip where world point (x, y) struck a part)
  function chipAt(world, t, x, y, part, r, fx, fy) {
    const [p, a, b] = partFrame(t, x, y, part);
    return chip(world, t, p, a, b, r, fx, fy);
  }
  // (each part's edge cells, as its sprite has them: where it is chipped as it is worn down)
  function edgesOf(s) {
    if (s.edges) return s.edges;
    const e = [];
    for (let y = s.y0; y <= s.y1; y += 1) for (let x = s.x0; x <= s.x1; x += 1) {
      const k = (y - s.y0) * s.w + (x - s.x0);
      if (!s.px[k]) continue;
      if (x === s.x0 || x === s.x1 || y === s.y0 || y === s.y1 || !s.px[k - 1] || !s.px[k + 1] || !s.px[k - s.w] || !s.px[k + s.w]) e.push(x, y);
    }
    return (s.edges = Int32Array.from(e));
  }
  // (worn down to its armour's worth left: a chip off its edges for each CHIP_EVERY of it gone -
  // three of each four off its hull, the fourth off its turret - thrown out from its middle)
  function wear(world, t) {
    const due = Math.floor((ARMOUR - Math.max(0, t.hp)) / CHIP_EVERY);
    while (t.chipped < due) {
      t.chipped += 1;
      const h = PW.hash3(t.seed, t.chipped, 97), part = (h & 3) === 3 ? TURRET : HULL;
      const e = edgesOf(part === TURRET ? turnFrame(t.art, 0) : t.art.hull), j = ((h >>> 2) % (e.length >> 1)) * 2;
      const [wx, wy] = partPoint(t, part, e[j] + 0.5, e[j + 1] + 0.5);
      chip(world, t, part, e[j] + 0.5, e[j + 1] + 0.5, bc(2 + (h >>> 12 & 7) / 3.5), (wx - t.x) * 0.6, -sc(20));
    }
  }
  function hurt(world, t, amount, cause) {
    if (t.dead || !(amount > 0)) return;
    t.hp -= amount;
    t.hurtBy = cause;
    if (t.hp <= 0) destroy(world, t, cause);
    else wear(world, t);
  }
  // Struck by falling debris (N82; see pw-fragments): a piece of a building, a tree, a wreck coming
  // down on it. Only a heavy or a fast one dents its armour - by its momentum against the tank's,
  // over what its plate shrugs off - and bites its plate where it struck; a heavy one shoves it a
  // little along its tracks. What struck it glances off it (pw-fragments' side).
  // (at the game's scale a cell of mass is k^2 as heavy and a cell/s k times the speed: a momentum
  // over k^3, a mass over k^2 - as pw-troops')
  const SHRUG = 60000 / (K * K * K);   // momentum (cells of mass x cells/s) its plate takes without a dent: a
                                // tree coming down on it, a lump of a wall off a roof
  const DENT = 5000 / (K * K * K);     // momentum to each of its armour's points a harder blow takes (a slab of
                                // 600 cells off a storey up takes some 20; one of 2000, 60)
  const TANK_MASS = 6000 / (K * K);    // its mass, in the pieces' cells (a 60 t tank against a cell's 10 kg)
  // (the part of a live tank at world point (x, y), or 0)
  function touches(t, x, y) {
    if (t.dead) return 0;
    pixel(t, poseOf(t), x, y);
    return PART;
  }
  function struck(world, t, x, y, part, mass, vx, vy) {
    const c = Math.cos(t.angle), s = Math.sin(t.angle);
    const rx = vx - t.v * c, ry = vy - t.v * s, blow = mass * Math.hypot(rx, ry);
    t.v += (rx * c + ry * s) * mass / TANK_MASS * 0.5;
    const dmg = Math.min(60, Math.max(0, (blow - SHRUG) / DENT));
    if (dmg <= 0) return 0;
    scar(t, x, y, part, bc(Math.min(6, 2 + dmg * 0.1)));
    if (part === HULL || part === TURRET) chipAt(world, t, x, y, part, bc(1 + Math.sqrt(dmg) * 0.5), rx * 0.1, ry * 0.1);
    hurt(world, t, dmg, 'debris');
    stats.struck = (stats.struck || 0) + 1;
    return dmg;
  }
  // (the blast strength lost between (x0, y0) and (x1, y1): what it passes through, by how much
  // each cell of it takes - PW.mat.blastResist, as pw-explode's own shield; a cell k times as
  // thick at the game's scale takes k times as much, as pw-troops' cover)
  function cover(world, x0, y0, x1, y1) {
    const { mat, width: W, height: H } = world, n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
    let lost = 0;
    for (let q = 1; q < n; q += 1) {
      const x = Math.floor(x0 + (x1 - x0) * q / n), y = Math.floor(y0 + (y1 - y0) * q / n);
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      lost += PW.mat.blastResist[mat[y * W + x] & ID_MASK] * K;
    }
    return lost;
  }
  // A blast (PW.explode) hurts the tanks in its reach - the nearer its hull and the harder, the more,
  // and the less for what cover stands between - and a heavy one close by throws one.
  function blast(world, cx, cy, r, power = 1) {
    const list = world.tanks;
    if (!list || !list.length) return;
    for (const t of list) {
      if (t.dead) continue;
      // (how far from its hull: the blast in the hull's frame, to the nearest of its box)
      const dx = cx - t.x, dy = cy - t.y, c = Math.cos(t.angle), s = Math.sin(t.angle);
      const u = dx * c + dy * s, v = dy * c - dx * s;
      const du = Math.max(0, Math.abs(u) - bx(60)), dv = Math.max(0, v - bc(2), -t.art.height - v);
      const d = Math.hypot(du, dv), reach = r * 1.6 + sc(6);
      if (d >= reach) continue;
      // (the nearest of its hull to the blast - and what stands between, still standing after it:
      // a wall, a bank, a berm takes the blast's strength as it passes, as in the blast itself)
      const cu = Math.max(-bx(58), Math.min(bx(58), u)), cv = Math.max(-t.art.height + bc(12), Math.min(-bc(2), v));
      const sx = t.x + cu * c - cv * s, sy = t.y + cu * s + cv * c;
      const k = power * (1 - d / reach) - cover(world, cx, cy, sx, sy);
      if (k <= 0) continue;
      if (k > 0.9 && !t.falling) {
        t.falling = true; t.tipping = false;
        t.vy = -Math.min(sc(300), sc(220) * (k - 0.7));
        t.v += Math.sign(t.x - cx || 1) * sc(80) * (k - 0.7);
      }
      if (k > 0.3) {
        scar(t, sx, sy, HULL, Math.min(bc(9), bc(2) + r * 0.35));
        chipAt(world, t, sx, sy, HULL, Math.min(bc(6), bc(1) + r * 0.25) * k, (sx - cx) * 2, (sy - cy) * 2);
      }
      hurt(world, t, 55 * k * k + (d < sc(1) ? 15 * power : 0), 'blast');
      knock(world, t, Math.min(1, k * BLAST_HOP));   // (D3: a blast's wave sweeps its load)
    }
  }
  // Destroyed: its ammunition goes up, its turret thrown off or burnt out where it sits, and the
  // rest falls as its wreck.
  const burnt = (c, x, y) => {
    const h = PW.hash2(x, y), k = 0.3 + ((h >>> 3) & 7) / 50;
    // (now and then a fleck of rust and burnt-through paint)
    if ((h & 15) < 3) return PW.abgr(70 + (h >>> 8 & 31), 40 + (h >>> 13 & 15), 26);
    return PW.abgr(Math.min(255, (c & 255) * k + 16), Math.min(255, (c >>> 8 & 255) * k + 14), Math.min(255, (c >>> 16 & 255) * k + 12));
  };
  // ---- Its crew and its riders (the user's 12-13 lake ruling) ----------------------------------------
  // Four men to a tank: its driver inside, its gunner kneeling on its turret's roof - its crew, come
  // with it, the tank's own (not men of the army's count: they are the tank, till it dies) - and two
  // seats on its back deck for riders (PW.troops' aboard): men hopping on to cross water too deep to
  // wade, the tank fording what they cannot, their legs dangling over its side. Destroyed, it throws
  // its riders off and its crew bail out: men of its side on the ground by its wreck, hurt, each alive
  // at CREW_LIVES. (A match's tanks only - t.game: a lab's or a test's hull has no crew.)
  const RIDERS = 2;
  const CREW_LIVES = 0.7;       // the chance each of its crew gets out of it alive
  const RIDER_U = [bx(26), bx(40)];   // a rider's seat back from its middle, along its hull
  // (seat k on its back deck: x, and the row a sitting man's feet hang to - his seat on the hull's
  // roof, his shins over its side: 6 of a standing man's 25 rows from his seat to his soles, as drawn)
  function seatAt(t, k) {
    const drop = PW.troops && PW.troops.HEIGHT ? Math.round(6 * PW.troops.HEIGHT / 25) : 2;
    const [x, y] = toWorld(t, -t.facing * RIDER_U[k % RIDERS], t.art.ring[1]);
    return [x, y + drop];
  }
  // (its gunner: kneeling on its turret's roof, behind its middle)
  const gunnerAt = (t) => toWorld(t, -t.facing * bx(8), t.art.ring[1] - bc(14));
  // Its gunner's machine gun (the user's A, 12-14): about as strong as a rifleman - the rifleman's
  // round, his rate and his belt (pw-troops' MAG, ROF, RELOAD), his reach and his crouched aim - at the
  // enemy's soldiers only, never a tank, a mech or a building: the main gun is for those. He sees as a
  // rifleman does (pw-units): a man crouched or lying unseen till he fires, a man inside a building's
  // walls out of the street's rounds, nothing through solid ground; and he holds his fire where its
  // line would cross a rider on his own back deck. On while manned (t.crew) and not hacked;
  // flags=TANK_GUNNER:0 turns him off.
  if (PW.TANK_GUNNER === undefined) PW.TANK_GUNNER = true;
  const GUN_MAG = 30, GUN_ROF = 0.14, GUN_RELOAD = 2.4;
  const GUN_REACH = sc(420);    // cells he sees and fires to - a rifleman's (pw-units' SIGHT)
  const GUN_LOOK = 10;          // ticks between his looks about him - a rifleman's
  const GUN_SPREAD = 0.01;      // radians, kneeling - a rifleman crouched; each round opens it as his
  const GUN_SEEN = 120;         // ticks a crouched man who fired is seen for (pw-units' GIVES_AWAY)
  const RIDER_CLEAR = sc(3);    // cells his line keeps clear of a rider's body
  const gunMuzzle = (t, dir) => {
    const [gx, gy] = gunnerAt(t);
    return PW.troops && PW.troops.muzzle ? PW.troops.muzzle({ x: gx, y: Math.round(gy), facing: dir, crouch: true }) : { x: gx + dir * sc(4), y: gy - sc(8) };
  };
  // (nothing that hides a man on the line - as pw-units' sight: every LOS_STEP cells)
  const LOS_STEP = sc(2);
  function clearTo(world, x0, y0, x1, y1) {
    const { mat, width: W, height: H } = world, ph = PW.mat.phase, pass = PW.mat.passable;
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / LOS_STEP);
    for (let q = 1; q < n; q += 1) {
      const x = (x0 + (x1 - x0) * q / n) | 0, y = (y0 + (y1 - y0) * q / n) | 0;
      if (x < 0 || y < 0 || x >= W || y >= H) return false;
      const id = mat[y * W + x] & ID_MASK;
      if (ph[id] >= PW.PHASE.POWDER && !pass[id] && id !== M.GLASS && id !== M.PLATFORM) return false;
    }
    return true;
  }
  // (a rider's body within RIDER_CLEAR of the line from (x0, y0) to (x1, y1))
  function riderOnLine(t, x0, y0, x1, y1) {
    const U = PW.troops, dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1;
    for (const r of t.riders || []) {
      if (!r || r.dead || !r.aboard || r.aboard.tank !== t) continue;
      const h = U.heightOf ? U.heightOf(r) : U.HEIGHT;
      for (const py of [r.y - h * 0.2, r.y - h * 0.5, r.y - h * 0.8]) {
        const f = Math.max(0, Math.min(1, ((r.x - x0) * dx + (py - y0) * dy) / L2));
        if (Math.hypot(x0 + dx * f - r.x, y0 + dy * f - py) < RIDER_CLEAR + (U.HALF || 1)) return true;
      }
    }
    return false;
  }
  function gunner(world, t, dt) {
    const g = t.gun || (t.gun = { mag: GUN_MAG, cooldown: 0, reload: 0, firedAt: -1e9, bloom: 0, foe: null, dir: t.facing, lookIn: (t.seed || 0) % GUN_LOOK });
    if (g.cooldown > 0) g.cooldown = Math.max(0, g.cooldown - dt);
    g.bloom = Math.max(0, g.bloom - dt * 2);
    if (g.reload > 0) { g.reload = Math.max(0, g.reload - dt); if (g.reload === 0) g.mag = GUN_MAG; return; }
    if (PW.TANK_GUNNER === false || !t.crew || !t.side || !PW.shots || !PW.troops || (PW.units && PW.units.disabled && PW.units.disabled(world, t))) { g.foe = null; return; }
    const U = PW.troops, now = world.tick || 0;
    // (a look about him now and then: the nearest enemy soldier he sees)
    g.lookIn -= 1;
    if (g.lookIn <= 0) {
      g.lookIn = GUN_LOOK;
      let best = null, bd = Infinity;
      const [gx, gy] = gunnerAt(t), eye = gy - (U.CROUCH || sc(14)) + sc(2);
      for (const u of world.troops || []) {
        if (u.dead || u.buried || !u.side || u.side === t.side || u.inside) continue;
        const d = Math.hypot(u.x - gx, u.y - gy);
        if (d >= bd || d > GUN_REACH) continue;
        if ((u.crouch || u.prone) && now - (u.firedAt ?? -1e9) > GUN_SEEN) continue;
        const p = PW.units && PW.units.body ? PW.units.body(u) : { x: u.x, y: u.y - sc(10) };
        if (!clearTo(world, gx, eye, p.x, p.y)) continue;
        bd = d; best = u;
      }
      g.foe = best;
    }
    const f = g.foe;
    if (!f || f.dead || f.inside) { g.foe = null; return; }
    if (g.cooldown > 0) return;
    const p = PW.units && PW.units.body ? PW.units.body(f) : { x: f.x, y: f.y - sc(10) };
    const dir = Math.sign(p.x - t.x) || g.dir || t.facing, m = gunMuzzle(t, dir);
    if (riderOnLine(t, m.x, m.y, p.x, p.y)) return;
    g.dir = dir; g.aim = { x: p.x, y: p.y };
    PW.shots.fire(world, { kind: 'bullet', x: m.x, y: m.y, dx: p.x - m.x, dy: p.y - m.y, side: t.side, from: t, spread: GUN_SPREAD + g.bloom * 0.05 });
    if (PW.shots.report) PW.shots.report(world, m.x, m.y, dir, 0, 1);
    g.bloom = Math.min(1, g.bloom + 0.22);
    g.mag -= 1; g.cooldown = GUN_ROF; g.firedAt = now;
    stats.gunnerFired = (stats.gunnerFired || 0) + 1;
    if (g.mag <= 0) g.reload = GUN_RELOAD;
  }
  // (how he is drawn: kneeling; firing - his rifle's pose, up or down at what he fires at, its recoil and
  // flash - the way he fires; reloading - as a rifleman does)
  const GUN_AIMED = 90, GUN_RECOIL = 4, GUN_BAND = 0.35;
  function gunnerPose(world, t) {
    const g = t.gun, now = world.tick || 0;
    if (g && g.reload > 0) return ['crouchReload', Math.min(3, Math.floor((1 - g.reload / GUN_RELOAD) * 4)), g.dir];
    const since = g ? now - g.firedAt : 1e9;
    if (g && since >= 0 && since < GUN_AIMED && g.aim) {
      const m = gunMuzzle(t, g.dir), a = Math.atan2(m.y - g.aim.y, Math.abs(g.aim.x - m.x) || 1);
      const band = a > GUN_BAND ? 1 : a < -GUN_BAND ? 2 : 0;
      return ['crouchFire', band * 2 + (since < GUN_RECOIL ? 1 : 0), g.dir];
    }
    return ['crouchIdle', Math.floor(now / 40) % 2, t.facing];
  }
  function bail(world, t) {
    for (const r of t.riders || []) if (r && PW.troops && PW.troops.dismount) PW.troops.dismount(world, r);
    if (!t.crew || !PW.troops || !PW.troops.create) return;
    t.crew = false;
    for (let k = 0; k < 2; k += 1) {
      const h = PW.hash2(t.seed * 13 + k, world.tick || 0);
      if ((h & 1023) / 1024 >= CREW_LIVES) { stats.crewLost = (stats.crewLost || 0) + 1; continue; }
      // (out of its hatches, one each way off it)
      const [x, y] = toWorld(t, (k ? -1 : 1) * bx(30), t.art.ring[1] - bc(4));
      const u = PW.troops.create(world, { x, y: Math.round(y), side: t.side, style: t.style, facing: k ? -t.facing : t.facing });
      if (!u) continue;
      u.hp = 35 + (h >>> 10 & 31); u.onGround = false; u.vy = -sc(40); u.vx = (k ? -1 : 1) * t.facing * sc(20);
      if (t.game) u.game = { side: t.game.side ?? t.side, kind: 'trooper', base: t.game.base, order: { type: 'auto' }, goal: null, born: t.game.born, crew: true };
      stats.bailed = (stats.bailed || 0) + 1;
    }
  }
  let wreckN = 0;
  function destroy(world, t, cause) {
    dropLoad(world, t);
    t.dead = true; t.hp = 0;
    bail(world, t);
    if (held === t) held = null;
    const P = poseOf(t), [bx0, by0, bx1, by1] = boxOf(t, P);
    const { mat, width: W, height: H } = world;
    const hull = { x: [], y: [], c: [] }, top = { x: [], y: [], c: [] };
    // (it went in hard - a dart, a missile, a heavy blast: its turret goes up off its ring)
    const toss = cause === 'ap' || cause === 'missile' || (cause === 'blast' && (PW.hash2(t.x | 0, wreckN) & 1) === 0);
    for (let y = Math.max(1, Math.floor(by0) - bci(2)); y <= Math.min(H - 2, Math.ceil(by1) + bci(2)); y += 1) {
      for (let x = Math.max(1, Math.floor(bx0) - bci(2)); x <= Math.min(W - 2, Math.ceil(bx1) + bci(2)); x += 1) {
        const col = pixel(t, P, x + 0.5, y + 0.5);
        if (!col || !PW.mat.open[mat[y * W + x] & ID_MASK]) continue;
        const into = toss && (PART === GUN || PART === TURRET) ? top : hull;
        into.x.push(x); into.y.push(y); into.c.push(burnt(col, x, y));
      }
    }
    cookOff(world, t, P);
    const data = (l) => {
      const n = l.x.length;
      return { x: Int32Array.from(l.x), y: Int32Array.from(l.y), color: Uint32Array.from(l.c), byte: new Uint8Array(n).fill(M.STEEL), solid: new Uint8Array(n).fill(1) };
    };
    const fr = world.fragments, h = PW.hash3(t.x | 0, t.y | 0, ++wreckN), r1 = (h & 1023) / 1023, r2 = (h >>> 10 & 1023) / 1023;
    if (fr) {
      // (thrown up a few metres by its ammunition going up under it, and off to one side, landing
      // 10 to 20 m away, as a turret blown off its ring does)
      const side = r1 < 0.5 ? -1 : 1;
      if (top.x.length) fr.spawn({ data: data(top), vx: t.v * 0.4 + side * (sc(60) + r2 * sc(60)), vy: -(sc(170) + r2 * sc(90)), omega: side * (2 + r2 * 3), wreck: true });
      if (hull.x.length) fr.spawn({ data: data(hull), vx: t.v * 0.5, vy: Math.min(-sc(30), t.vy || 0), omega: 0, wreck: true });
    }
    // (burning a while, its smoke hanging over the place long after)
    (world.wrecks || (world.wrecks = [])).push({ x: t.x, y: t.y, width: bx(70), left: BURN_OUT, acc: 0, n: 0 });
    if (PW.addSmoulder) PW.addSmoulder(world, t.x, t.y - sc(2), 60, bci(44));
    stats.destroyed += 1;
  }
  // Going up (the user's: no blast, an exothermic burst): its fuel and ammunition burn off in a burst
  // of flame and black smoke out of its hatches and engine deck. Nothing is blown out of the ground
  // round it and nothing near it is thrown or hurt by a blast - only its heat, which sets alight what
  // will burn close by (trees, timber, wood rubble): see pw-heat.
  const COOK_REACH = bc(24);    // cells round its turret ring its burst's heat reaches (about 1.7 m)
  const COOK_HEAT = 760;        // degrees at its heart (wood catches at 380)
  const COOK_FLAMES = Math.max(1, Math.round(320 / (KX * KY)));   // flame pixels in its burst: a ball of fire rolling up off it (an area's: over k^2)
  const COOK_SMOKE = bci(16);   // cells' radius of the black smoke it billows up in, over its turret
  function cookOff(world, t, P) {
    if (world.heatSystem) world.heatSystem.heatDisc(P.rx, P.ry - bc(4), COOK_REACH, COOK_HEAT);
    // (its smoke: thick, in the air over it - the world's own smoke, to rise and drift and thin)
    const { mat, width: W, height: H } = world, sx = P.rx, sy = P.ry - COOK_SMOKE - bc(6);
    for (let y = Math.floor(sy - COOK_SMOKE); y <= sy + COOK_SMOKE; y += 1) for (let x = Math.floor(sx - COOK_SMOKE * 1.3); x <= sx + COOK_SMOKE * 1.3; x += 1) {
      if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1 || (mat[y * W + x] & ID_MASK) !== M.AIR) continue;
      const dx = (x - sx) / 1.3, dy = y - sy, h = PW.hash3(x, y, t.seed);
      if (dx * dx + dy * dy > COOK_SMOKE * COOK_SMOKE * (0.7 + (h & 7) / 20)) continue;
      PW.set(world, x, y, M.SMOKE | (2 + (h >>> 3 & 1)) << 6);
    }
    const particles = world.particles, F = PW.PARTICLE;
    if (!particles || !F) return;
    for (let k = 0; k < COOK_FLAMES; k += 1) {
      const h = PW.hash3(t.seed, k, 53), r1 = (h & 1023) / 1023, r2 = (h >>> 10 & 1023) / 1023, r3 = (h >>> 20 & 1023) / 1023;
      // (out of its turret ring and hatches, and along its engine deck behind)
      const [x, y] = k % 3 ? [P.rx + (r1 - 0.5) * bx(34), P.ry - bc(2) - r3 * bc(6)] : toWorld(t, (r1 - 0.5) * bx(100), t.art.ring[1] - bc(1));
      const a = -Math.PI / 2 + (r2 - 0.5) * 1.6, sp = sc(20) + r3 * r3 * sc(120);
      particles.spawn(x, y, Math.cos(a) * sp * 0.7, Math.sin(a) * sp, 0, PW.abgr(46, 42, 40, 220), F.FIRE, 0.5 + r2 * 1.1);
    }
  }
  // (a wreck's fire: flames out of the top of it, dying down, each leaving a pixel of soot - and its
  // heat, setting alight what will burn against it, a little less as it dies down)
  const WRECK_HEAT_EVERY = 0.5;
  function stepWrecks(world, dt) {
    const list = world.wrecks, particles = world.particles, F = PW.PARTICLE;
    for (let q = list.length - 1; q >= 0; q -= 1) {
      const w = list[q];
      w.left -= dt;
      if (w.left <= 0) { list.splice(q, 1); continue; }
      w.warm = (w.warm || 0) - dt;
      if (w.warm <= 0 && world.heatSystem) {
        w.warm = WRECK_HEAT_EVERY;
        let y = Math.round(w.y) - sci(2);
        while (y > 1 && Math.round(w.y) - y < sci(48) && !PW.mat.open[PW.get(world, Math.round(w.x), y) & ID_MASK]) y -= 1;
        world.heatSystem.heatDisc(w.x, y, bc(14), 400 + 300 * w.left / BURN_OUT);
      }
      if (!particles || !F) continue;
      // (70 flames a second at k = 1 - over k^2, as thick over the same metres)
      w.acc += dt * 70 / (KX * KY) * (w.left / BURN_OUT);
      while (w.acc >= 1) {
        w.acc -= 1; w.n += 1;
        const h = PW.hash3(w.x | 0, w.n, 31), ox = ((h & 1023) / 1023 - 0.5) * w.width, r1 = ((h >>> 10) & 255) / 255;
        const x = Math.round(w.x + ox);
        let y = Math.round(w.y), up = 0;
        while (up < sci(48) && y > 1 && !PW.mat.open[PW.get(world, x, y) & ID_MASK]) { y -= 1; up += 1; }
        if (up >= sci(48)) continue;
        particles.spawn(x + 0.5, y + 0.5, ox * 0.3, -sc(40) - r1 * sc(50), 0, PW.abgr(48, 45, 43, 210), F.FIRE, 0.35 + r1 * 0.6);
      }
    }
  }
  // (hurt: smoke from its engine deck, at its back - grey, then black with flames as it burns)
  let fumeN = 0;
  function fume(world, t, dt) {
    const particles = world.particles, F = PW.PARTICLE;
    if (!particles || !F) return;
    const burning = t.hp < BURNS;
    // (puffs a second - over k^2 at the game's scale, as thick over the same metres)
    t.fumes += dt * (burning ? 40 : 4 + 14 * (1 - t.hp / SMOKES)) / (KX * KY);
    const [ex, ey] = toWorld(t, t.rear * bx(38), t.art.ring[1] - bc(2));
    while (t.fumes >= 1) {
      t.fumes -= 1;
      const h = PW.hash3(t.x | 0, t.y | 0, ++fumeN), jx = ((h & 255) / 255 - 0.5) * bx(14), r1 = ((h >>> 8) & 255) / 255;
      if (burning && (h >>> 16 & 3)) particles.spawn(ex + jx, ey - bc(1), jx * 2, -sc(30) - r1 * sc(40), 0, PW.abgr(52, 49, 47, 200), F.FIRE, 0.35 + r1 * 0.5);
      else {
        const g = burning ? 58 + (h >>> 20 & 15) : 118 + (h >>> 20 & 31);
        particles.spawn(ex + jx, ey - bc(2), jx, -sc(14) - r1 * sc(16), 0, PW.abgr(g, g - 3, g - 6, 200), F.SMOKE | F.THIN, 3 + r1 * 4);
      }
    }
  }
  const stats = { destroyed: 0 };

  // ---- By hand (a toolbar's TANK tool) -------------------------------------------------------------------
  // A click drops a tank on the ground under it - open ground, a road or a bridge, not a roof -
  // each side's in turn, and takes it in hand; with a tank in hand a click lays its gun on that
  // spot, a click on the tank lets it go (its gun back to level ahead), and a shift-click drops
  // another. A / D or the arrow keys drive it left or right, S or the down arrow stops it; F fires
  // its gun, R loads the other round (high-explosive, armour-piercing).
  let held = null, nextStyle = 0;
  function tool(world, x, y, shift = false) {
    const list = world.tanks || [];
    if (held && (held.dead || !list.includes(held))) held = null;
    const hit = list.find((t) => !t.dead && Math.abs(x - t.x) < bx(62) && y > t.y - bc(48) && y < t.y + bc(6));
    if (hit) { if (hit === held) { aimAt(hit, null); held = null; } else held = hit; return held; }
    if (held && !held.dead && !shift) { click(world, x, y, 0); return held; }   // (N102: a click aims and fires)
    // (on the ground under the click, or on top of the ground just under it - not deep inside it)
    const { mat, width: W, height: H } = world, gx = Math.round(x);
    if (gx < sci(64) || gx > W - sci(64)) return null;
    let gy = Math.max(1, Math.min(H - 2, Math.round(y)));
    if (isSupport(mat[gy * W + gx])) {
      while (gy > 1 && isSupport(mat[(gy - 1) * W + gx])) gy -= 1;
      if (Math.round(y) - gy > sci(30)) return null;
    } else {
      while (gy < H - 1 && !isSupport(mat[gy * W + gx])) gy += 1;
      if (gy >= H - 1) return null;
    }
    // (on the ground, a road or a bridge - not on a building's roof)
    const id = mat[gy * W + gx] & ID_MASK;
    if (!(PW.mat.terrain[id] || id === M.ASPHALT || id === M.ROADBED || id === M.BRIDGE) || PW.getOwner(world, gx, gy)) return null;
    // (of the side of the buildings nearest it: it drives through them, and rams the other side's)
    let side = null, best = Infinity;
    for (const b of world.buildings || []) {
      const s = b.faction || b.side, bx = b.body ? (b.body.left + b.body.right) / 2 : b.x;
      if (s && Number.isFinite(bx) && Math.abs(bx - gx) < best) { best = Math.abs(bx - gx); side = s; }
    }
    held = create(world, { style: Object.keys(STYLES)[nextStyle++ % 3], side, x: gx, y: gy, facing: gx < W / 2 ? 1 : -1 });
    return held;
  }
  // (a selection takes a tank in hand - the one the keys drive and a click aims - or, null, lets
  // the one in hand go, its gun back to level ahead)
  function hold(t) {
    if (held && held !== t) { release(); aimAt(held, null); }
    held = t && !t.dead ? t : null;
    return held;
  }
  // The keys (N102, the user's controls - the key layer that hands them on is WGM's): A / D or the
  // arrows drive it while held - let go, it stops; S or Down stops it too; F fires the round it has
  // up, R swaps HE and AP. Each key both ways: pressed (keydown) and let go (keyup).
  let dirs = [];   // (the driving keys held, the last pressed last: it drives the last one's way)
  const keyDir = () => { const d = dirs[dirs.length - 1]; return d === 'L' ? -1 : d === 'R' ? 1 : 0; };
  function release() { if (held && dirs.length) drive(held, 0); dirs = []; }
  function key(event) {
    if (!held || held.dead) return false;
    const k = event.code, up = event.type === 'keyup';
    const dir = k === 'KeyA' || k === 'ArrowLeft' ? 'L' : k === 'KeyD' || k === 'ArrowRight' ? 'R' : null;
    if (dir) {
      dirs = dirs.filter((d) => d !== dir);
      if (!up) dirs.push(dir);
      drive(held, keyDir());
      return true;
    }
    if (up || event.repeat) return false;
    if (k === 'KeyS' || k === 'ArrowDown') { dirs = []; drive(held, 0); }
    else if (k === 'KeyF') fire(current || (window.pwApp && window.pwApp.world), held);
    else if (k === 'KeyR') { held.ammo = held.ammo === 'he' ? 'ap' : 'he'; held.reload = Math.max(held.reload, RELOAD / 2); }
    else return false;
    return true;
  }
  // The mouse (N102): a left click at a spot lays its gun on it and fires the round it has up as
  // soon as the turret is round and the gun laid; a right click is its other fire - the other round
  // (AP with HE up, HE with AP), laid and fired the same way. (True when the one in hand took it.)
  const TRIGGER_FOR = 2.5;      // s a click's round waits to be laid and loaded, at most
  function click(world, x, y, button = 0) {
    const t = held;
    if (!t || t.dead) return false;
    aimAt(t, x, y);
    t.trigger = TRIGGER_FOR + t.reload;   // (still loading: the more it waits)
    t.triggerKind = button === 2 ? (t.ammo === 'he' ? 'ap' : 'he') : null;
    return true;
  }

  PW.tanks = { DOZE_TRIES, RETRY_AFTER, DOZE_CLEAR, LOOP_SECS, LOOP_CELLS, create, step, draw, drive, aimAt, muzzle, settle, ahead, explain, drivable,tool, key, click, release, hold, held: () => held, reach, gatesOf, STYLES: Object.keys(STYLES),
    fire, hurt, blast, target, stats, poseOf, pixel, part: () => PART, PARTS: { GUN, TURRET, HULL, RUNNING }, touches, struck, seatAt, gunnerAt, hullCatch, dropLoad, carry, knockCarried, dropCarried, weighed, RIDERS, DEEP, dropSpot, setDown, DROP_SAFE,
    turretFrame: (style, f) => turnFrame(artOf(style), f), TURN_FRAMES,
    VMAX, ACCEL, GUN_UP, GUN_DOWN, MAX_SLOPE, STEP, STEP_BUILT, SLOPE_FLOOR, DROP, MAX_DESCENT, TRENCH, SPRING_UP, SPRING_DOWN, TURN, RELOAD, ARMOUR, KX, KY, PACK,
    roadTunnels: true,   // (N104: it drives into a road tunnel - no other - and its barricades are its side's to pass or another's to run over)
    treeInWay };         // (N105: whether a plant's record stands in a tank's way - knocked over - or by it)
})();
