'use strict';
// Troopers (N88, N90): ground units against the environment - the user's trooper GIFs (see
// pw-unit-art) at their real size, 25 cells at k = 1 (about 1.8 m), in the world's cells:
// - they walk over the ground cell by cell, stepping up what is no more than about a third of their
//   height (a kerb, a stair, a rubble lip) where there is room for their head, sticking to the
//   ground going down a slope or off a small ledge rather than flying off it; a wall stops them.
//   A ladder they climb; a stair or a grating (a platform) they stand on from above and go up
//   through; crouched, they are shorter - under a low roof, behind cover (sandbags, rocks, crates:
//   cells a round stops in but a man walks past);
// - in water they wade, and deep in it swim, their head kept above it, carried along by a current;
//   held under it they drown;
// - a blast throws them by how near and hard it is - less for what cover stands between - and a
//   hard landing hurts, as a long fall does;
// - what falls on them strikes them (a falling piece of a building, a tree); a slide or a heap that
//   comes down over them buries them: they dig themselves out - sideways and up, at most as steep
//   as a stair's diagonal, never straight up (the user's) - unless more than their own height of it
//   lies over them, and that kills them;
// - each carries a rifle (a magazine of 30 rounds, PW.shots' bullet), three grenades and, later,
//   a drill. A round strikes them by their body; they die of what kills a man.
// Every trooper can be taken in hand (the user's: every unit can be controlled): A / D walk, W jumps
// (or climbs a ladder), S stops - then crouches, or climbs down; a left click aims at the spot and
// fires there, a right click throws a grenade there (N102); F uses what it has in hand at the spot
// last clicked, G throws a grenade, R reloads; a click on one takes it in hand.
// The rules are Terraria's and Powder Toy's foundations as the user asked us to study them, for
// behaviour only - our own code throughout.
(function () {
  const PW = window.PW;
  const { M, ID_MASK } = PW;
  const { phase, passable, hardness, blastResist } = PW.mat;
  const POWDER = PW.PHASE.POWDER;
  // (the game's scale - pw-core's PW.SCALE: every length and rate in cells is today's over k, sc a
  // float, sci whole cells never under 1; k = 1 as before)
  const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
  // (a man's body - its height, breadth, steps, jump, where its head and hands are - over the unit scale
  // too: PW.SCALE.unit, the user's 2026-12-06 - smaller against the world at ?scale=2, its speeds the world's)
  const UNIT = (PW.SCALE && PW.SCALE.unit) || 1, uc = PW.uc || sc, uci = PW.uci || sci;

  const HEIGHT = uci(25);       // cells: a trooper standing (the GIF's height at k = 1)
  const CROUCH = uci(12);       // ... crouched, down low on one knee (the user's, 2026-12-06: shorter, the body as drawn - 17 before)
  const HALF = uci(3);          // cells either side of its middle its body takes (6 across at k = 1: its shoulders)
  // (prone - the user's go, 2026-12-06: lying along the ground, 7 rows high at k = 1 as drawn, its body
  // PRONE_HALF either side of its middle - about 1.8 m in all, its head the way it faces - over a bump
  // of PRONE_BUMP under it out past its middle: a man lying along the ground lies over its bumps)
  const PRONE = uci(7);
  const PRONE_HALF = uci(12);
  const PRONE_BUMP = uci(3);
  // (N110, the user's: twice the pace it had - walking, crouched and climbing alike - and as quick
  // to it and to a stop. And the user's, 2026-12-06: a bit more agile and nimble - a fifth again,
  // walking, crouched, climbing and swimming, quicker off the mark and to a stop; crawling as slow;
  // still under a tank's top speed, so the tanks lead their men)
  const WALK = sc(52);          // cells/s (about 3.7 m/s: a quick run in kit)
  const CROUCH_WALK = sc(24);
  const CRAWL = sc(8);          // cells/s crawling, lying (about 0.6 m/s)
  const CLIMB = sc(34);         // cells/s up or down a ladder
  const SWIM = sc(11);
  // (wading - the user's rule, 2026-12-06: slowed walking through water, the deeper the slower: of its
  // pace it loses WADE_SLOW x the water's depth over its height standing (t.deep); it wades to its chest,
  // WADE_TO of its height, and swims deeper; crouched or lying in water over its knees, KNEE_DEEP, it
  // stands up in it)
  const WADE_SLOW = 0.7, WADE_TO = 0.75, KNEE_DEEP = 0.3;
  // (over a gap - the user's sinkholes, 2026-12-06 - it jumps, as far as its jump carries it from where
  // it stands: the water it stands in weakens its jump as its pace, WADE_SLOW x its depth (the user's
  // rule, the planned one). A jump over more than MISJUDGE_FROM of its reach falls short now and then,
  // MISJUDGE_MOST of them at its whole reach - SHORT of its way and height; and a way round no longer
  // than JUMP_RISK more it takes instead - see plan)
  // (misjudged from 0.7 of its reach - the user's, 2026-12-06, with the longer jump: the sinkholes kept
  // as hard as they were)
  const MISJUDGE_FROM = 0.7, MISJUDGE_MOST = 0.25, SHORT = 0.8;
  const ACCEL = sc(400), BRAKE = sc(540), AIR_ACCEL = sc(60);   // cells/s^2
  const RIDE = sc(39);          // the column carries a rider one storey a second (13 rows at the game scale)
  const RIDE_X = sc(30);        // ... and centres him over the shaft as he boards
  const DOOR_NEAR = sc(24), DOOR_REPLAN = 120;   // cells off a lift's door he walks straight at; ticks between looks for the way there
  const DOOR_GIVEUP = 30 * 60;  // ticks no nearer a lift's door before he gives it up
  const JUMP = sc(73) / Math.sqrt(UNIT);   // cells/s up: a 0.75 m jump (a body's: its height over the unit scale too)
  // (the world's, not the body's - the user's (a), 2026-12-06, so every rise the land and the
  // buildings were made for stays walkable to the smaller man - and a knee-high step more, nimble)
  const STEP_UP = sci(11);      // cells it steps straight up, room for its head over it
  const STEP_DOWN = uci(6);     // cells it steps down without leaving the ground
  const CRAWL_UP = uci(3), CRAWL_DOWN = uci(4);   // ... crawling
  const MAX_FALL = sc(320);     // cells/s
  const FALL_SAFE = sc(150);    // cells/s it lands at unhurt (a fall of about 4 m)
  const FALL_HURT = 0.9 * K;    // armour... of its 100, lost for each cell/s over that
  const HP = 100;
  const BREATH = 20;            // s it holds its breath under water
  const DIG_EVERY = 0.12 * K;   // s a cell's step of digging takes
  const DIG_HARD = 0.5;         // what it can dig through with its hands and its rifle butt
  const MAG = 30, ROF = 0.14, RELOAD = 2.4;   // a magazine, s between rounds, s to reload
  const PULLS = 3, PULL_WAIT = RELOAD + 0.3;  // rounds clicked for kept, and how long, till it can fire (N102)
  const THROW_POSE = 0.3;       // s it is drawn throwing (see frameOf)
  const PRONE_DOWN = 0.5, PRONE_UP = 0.6, PRONE_TURN = 0.4;   // s getting down on to the ground, up from it, turning round lying
  const PRONE_SPREAD = 0.005;   // its rounds' spread lying (0.01 crouched, 0.025 standing)
  const PRONE_AIM_UP = 20 * Math.PI / 180, PRONE_AIM_DOWN = 10 * Math.PI / 180;   // how far over level and under it aims lying
  const PRONE_THROW = 0.6;      // of its throw's reach, lying
  const GRENADES = 3, FUSE = 2.6, THROW = sc(150);  // grenades, s on the fuse, cells/s thrown
  const CORPSE = 15;            // s a dead trooper lies there before it is gone
  // (a cannon round on a man: 45 of his 100, two hits kill, with PW.CANNON_CAP on - ON by default since the user's 12-21 'sure' (the
  // highway placement measured first, then the winner reruns: armies through the neutral towns and onto the bases); flags=CANNON_CAP:0
  // turns it off - 90, one hit kills, as before 0741833)
  if (PW.CANNON_CAP === undefined) PW.CANNON_CAP = true;
  const DAMAGE = { bullet: 34, ap: 200, he: 160, cannon: 90, missile: 200, hrocket: 160 };   // of its 100, by what strikes it

  const G = () => PW.GRAVITY || sc(260);
  const stats = { created: 0, killed: 0, buried: 0, dugOut: 0, thrown: 0, fired: 0, hurtFalling: 0, steppedOut: 0 };
  let current = null, seq = 0;

  // ---- The cells ---------------------------------------------------------------------------------
  // (what bars a trooper's body: solid ground and structure, a heap of powder - not air, gas,
  // water, cover, a platform; a platform bears it from above, see bears)
  // (N104: a barricade across a road tunnel bars another side's men - its own side's, the side of the
  // man moving or finding his way, go through it)
  let passing = null;
  // (a solid cell the side passing goes through, as its own: a barricade of its across a road tunnel
  // (N104); the PIER spans of its own side's buildings (N124, the user's: units pass poles - the piers
  // and stilts under them; N89: a base's fences and T-walls, its watch tower's foot) as the vehicle
  // lanes have them, `spans` the column's - see PW.tanks.gatesOf)
  function ownWay(world, x, y, m, spans) {
    const id = m & ID_MASK;
    if ((id === M.CONCRETE || id === M.STEEL) && world.barricades && world.barricades.length) { const b = PW.barricadeAt(world, x, y, m); if (b && b.side === passing) return true; }
    if (spans) for (let k = 0; k < spans.length; k += 5) if (spans[k + 3] === PIER && spans[k + 2] === passing && y >= spans[k] && y <= spans[k + 1]) return true;
    return false;
  }
  const spansAt = (world, x) => (passing && PW.tanks && PW.tanks.gatesOf ? PW.tanks.gatesOf(world).get(x) : null);
  // THREE LAYERS (the user's, 12-11; plan R2a): a man INSIDE a building - t.inside, its id: in by its
  // lift, out by it or a hole blown in its wall - moves on the back grid's cells, the building's: its
  // walls and slabs bar him, and under its ground floor the middle's ground, rubble lying there too -
  // and a town plate's deck: the middle's engineered ground (the user's 12-12), what a building with
  // none of its own floor under its ground storey stands on (one core: its one vault, no gallery
  // between vaults - men put on that storey fell through the deck to its base course, WGM's seed 7);
  // no water reaches him in there (`inside`: the back grid, the man moving's - set for each man in
  // the step, as `passing` is)
  let inside = null;
  // (its stairs, ornaments, props and devices - flagged PASS by WGM's stamp - he passes: only its walls
  // and slabs bar him, glass till it is shot)
  const blocksIn = (g, x, y) => {
    const i = y * g.width + x, id = g.mat[i] & ID_MASK;
    if (phase[id] >= POWDER && !passable[id] && id !== M.PLATFORM && !(PW.getFlags(g, x, y) & PW.FLAG.PASS)) return true;
    const U = Object.getPrototypeOf(g), u = U.mat[i] & ID_MASK;
    if (!(phase[u] >= POWDER) || passable[u]) return false;
    if (PW.mat.terrain[u] === 1) return true;
    const o = PW.getOwner(U, x, y), p = o > 0 && o < 50000 && U.buildings ? U.buildings[o - 1] : null;
    return !!(p && p.plate);
  };
  // THREE LAYERS (plan R2a, the user's Q-R1): the buildings behind the street, a man in the street
  // passes every BUILT thing left in the middle as he passes them - a fence, a railing, a yard's wall,
  // a frame tower, a turret's mount, a crate; the ground, rubble lying on it, the foundations and town
  // plates (his footing) and another side's barricade still bar him - see PW.builtPass
  const galleryAir = (world, x, y) => {
    if (!(PW.getFlags(world, x, y) & PW.FLAG.HOLLOW)) return false;
    const o = PW.getOwner(world, x, y), b = o > 0 && o < 50000 && world.buildings ? world.buildings[o - 1] : null;
    return !!(b && b.plate);
  };
  const bandOf = (world, x, y) => (PW.plates && PW.plates.bandAt ? PW.plates.bandAt(world, x, y) : null);
  const blocks = (world, x, y) => {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return true;
    if (inside !== null) return blocksIn(inside, x, y);
    const m = world.mat[y * world.width + x], id = m & ID_MASK;
    // (a supply line's bore, shut - open air, but space only smoke and fire pass, as to every pixel (see
    // PW.boreAt): no way for a man either - his way-finding took the bore's open air for a way and led
    // him into it at a break in its casing, a dead end: 26 of the right army stood at one such mouth, no
    // way on, s7 at minute 20, 12-14. Where a blast breaks the casing the cells by the break are open
    // ground, as they are to the pixels)
    // (and a town plate's GALLERY - the sealed run of its lanes and roots under the deck, HOLLOW-flagged
    // air the plate owns: no way for a man, as a shut bore is none. Men walk the deck; a building's
    // cells, no wall and no floor to them, open the deck above every vault that hangs through it into
    // the gallery, and the third such way in after the overlaps and the head-wall holes held 112 of
    // s3's left army there at minute 20 with the levy - WGM's first-in trace, 12-17. Rounds and the
    // powders are not men: untouched. The bore bits can't say it: the sweep clears them there, the
    // gallery having no casing)
    // (the band by the live plates' geometry too - PW.plates.bandAt, WGM's: gallery air whatever owns it)
    if (!(phase[id] >= POWDER && !passable[id] && id !== M.PLATFORM)) return PW.boreAt(world, y * world.width + x) || galleryAir(world, x, y) || bandOf(world, x, y) === 'gallery';
    // (a building's cells at or under a live plate's deck top are its footing, not passed - see PW.builtPass)
    // (a burnt-out hull in the street he walks round, in the street's depth - see WRECK_PASS)
    if (id === M.WRECK && PW.WRECK_PASS !== false) return false;
    // (THE ARMY AT THE LAKES: a bridge's LEGS - its piles and their braces, FLAG.BRIDGE - he passes, as he passes poles (N124): in the
    // street's depth they stand in the water, and boxed between two of them under the deck, s3's 137 had no way out along the bed)
    if ((id === M.PILLAR || id === M.WOOD) && PW.LAKE_WAIT !== false && (PW.getFlags(world, x, y) & PW.FLAG.BRIDGE)) return false;
    // (the enemy's ruin - a ruined building of the other side's, or a neutral town's, its rubble and debris
    // - he walks through as he does a building of his own; his own side's he walks over: PW.rubbleSide)
    if (passing && PW.RUBBLE_OF && PW.RUBBLE_OF[id]) { const rs = PW.rubbleSide(world, x, y); if (rs && rs !== passing) return false; }
    if (passing && ownWay(world, x, y, m, spansAt(world, x))) return false;
    // (but a base's T-wall or fence - N89: its own side's men pass it by its gate spans, above; the
    // enemy's it stops - the layers' contract, 12-12: "the T-wall holds them")
    if (PW.builtOn() && PW.builtPass(world, x, y, m) && !(PW.getFlags(world, x, y) & PW.FLAG.FENCE)) return false;
    return true;
  };
  const PIER = 0;               // (a gate span's kind: a pier's cells - PW.tanks' gatesOf)
  // (... nor does he climb it: no step up onto another side's barricade - rows y0 to y1 under his
  // body at x - he must blow it apart)
  function barricadeIn(world, x, y0, y1) {
    if (!world.barricades || !world.barricades.length) return false;
    const cx = Math.floor(x);
    for (let y = Math.max(0, y0); y <= y1; y += 1) for (let xx = cx - HALF; xx < cx + HALF; xx += 1) {
      const m = PW.get(world, xx, y), id = m & ID_MASK;
      if (id !== M.CONCRETE && id !== M.STEEL) continue;
      const b = PW.barricadeAt(world, xx, y, m);
      if (b && b.side !== passing) return true;
    }
    return false;
  }
  const isWater = (world, x, y) => inside === null && x >= 0 && y >= 0 && x < world.width && y < world.height && (world.mat[y * world.width + x] & ID_MASK) === M.WATER;
  // (a building's stairs and ladders, left in the middle, are passed as the rest of it - see blocks)
  // (inside, the drawn stairs and ladders - PASS - are never walked, never climbed: the lift is the way up)
  // (but a RUIN's: no wall and no floor to him, a ladder on its cells is the one way to climb in it - the
  // plates' ruinLadders, laid from a line's riser down into the well between them, all on a fallen
  // building's cells: 55 men stood in such a well all match, s7 at 2e80379, WGM's ask 12-16)
  const ruinAt = (world, x, y) => { const o = PW.getOwner(world, x, y), b = o > 0 && o < 50000 && world.buildings ? world.buildings[o - 1] : null; return !!(b && b.ruined && !b.plate); };
  const builtWay = (world, x, y) => (inside === null ? PW.builtOn() && PW.builtPass(world, x, y, world.mat[y * world.width + x]) && !ruinAt(world, x, y) : (PW.getFlags(inside, x, y) & PW.FLAG.PASS) !== 0);
  const isPlatform = (world, x, y) => { const g = inside || world; return x >= 0 && y >= 0 && x < g.width && y < g.height && (g.mat[y * g.width + x] & ID_MASK) === M.PLATFORM && !builtWay(world, x, y); };
  const ladderAt = (world, x, y) => (PW.getFlags(inside || world, x, y) & PW.FLAG.LADDER) !== 0 && !builtWay(world, x, y);
  // (its body at x, its feet on row y, h tall: clear of what bars it - lying, half PRONE_HALF, its body
  // along the ground either side of its middle too, over a bump of PRONE_BUMP)
  function clear(world, x, y, h, half = HALF) {
    const cx = Math.floor(x);
    for (let yy = y - h + 1; yy <= y; yy += 1) for (let xx = cx - HALF; xx < cx + HALF; xx += 1) if (blocks(world, xx, yy)) return false;
    if (half > HALF) for (let xx = cx - half; xx < cx + half; xx += 1) {
      if (xx >= cx - HALF && xx < cx + HALF) continue;
      for (let yy = y - h + 1; yy <= y - PRONE_BUMP; yy += 1) if (blocks(world, xx, yy)) return false;
    }
    return true;
  }
  // (does the ground bear it under its feet on row y - a platform too, unless it is dropping through,
  // and a ladder's top rung, where it steps off onto what the ladder goes up to; lying, anywhere under
  // its body)
  function bears(world, t, x, y) {
    const cx = Math.floor(x), half = halfOf(t);
    for (let xx = cx - half; xx < cx + half; xx += 1) {
      if (blocks(world, xx, y + 1)) return true;
      if (!t.dropping && isPlatform(world, xx, y + 1)) return true;
      // (and the top of a ladder under any of it - a foot on its top rung: at the units' smaller size,
      // the user's 2026-12-06, a ladder narrower than its shaft left a gap to the floor beside it that
      // no narrower body could stand across, under its middle alone)
      if (!t.dropping && ladderAt(world, xx, y + 1) && !ladderAt(world, xx, y)) return true;
    }
    return false;
  }
  const heightOf = (t) => (t.prone ? PRONE : t.crouch ? CROUCH : HEIGHT);
  const halfOf = (t) => (t.prone ? PRONE_HALF : HALF);

  // ---- A trooper -----------------------------------------------------------------------------------
  // spec: { x, y (its feet's row; the ground under it if left out), side, style (its faction's
  // dress), facing, unit ('trooper', 'guard' - in lavender, holding its post - or 'miner' - in its
  // hi-vis kit, a drill in hand, no grenades), post (a guard's: where it stands) }
  const UNITS = { trooper: { look: 'trooper', grenades: GRENADES, drill: 0 }, guard: { look: 'guard', grenades: GRENADES, drill: 0 }, miner: { look: 'miner', grenades: 0, drill: 1 } };
  function create(world, spec) {
    const x = spec.x, gy = spec.y ?? groundUnder(world, Math.round(x), 0), U = UNITS[spec.unit] || UNITS.trooper;
    const t = { kind: 'trooper', unit: UNITS[spec.unit] ? spec.unit : 'trooper', look: U.look, x, y: gy, vx: 0, vy: 0, facing: spec.facing || 1, side: spec.side || null, style: spec.style || '',
      hp: HP, dead: false, deadFor: 0, onGround: true, crouch: false, prone: false, proneT: 0, proneTo: null, turnT: 0, climbing: false, dropping: false, swim: false, wet: 0, deep: 0, flow: 0,
      breath: BREATH, buried: false, digDir: 0, digT: 0, walk: 0, wantUp: 0, travel: 0, lift: 0, inside: spec.inside || 0, riding: null, rideTo: 0,
      mag: MAG, ammo: MAG * 4, reload: 0, cooldown: 0, grenades: U.grenades, drill: U.drill, slot: U.drill ? 'drill' : 'rifle', drilling: null, drillT: 0,
      post: spec.post || (spec.unit === 'guard' ? { x, y: gy } : null), working: null,
      // (its orders - see PW.units: a guard holds its post, firing at what comes into its sights)
      order: spec.order || (spec.unit === 'guard' ? { type: 'hold', at: 0 } : null),
      aim: null, hurtBy: '', fallFrom: gy, seed: ++seq,
      // (its aim's bloom and flash from its first round on - see fire: on it from the start, so a
      // trooper's shape is set once - a key added at its first shot threw away what was compiled
      // against it, see pw-core's createWorld)
      bloom: 0, flash: 0 };
    (world.troops || (world.troops = [])).push(t);
    current = world;
    stats.created += 1;
    return t;
  }
  // (the row its feet stand on in column x: just over the ground under row `from`)
  function groundUnder(world, x, from) {
    for (let y = Math.max(0, from); y < world.height - 1; y += 1) if (blocks(world, x, y + 1) || isPlatform(world, x, y + 1)) return y;
    return world.height - 2;
  }

  // ---- Moving ----------------------------------------------------------------------------------------
  // ---- Out from under a building coming down (the user's, 2026-12-04: "soldiers should be aware
  // that a nearby building is going to fall on top of them and will move out of the way") ----------
  // A building about to come down - a tank waiting to push it over (see pw-tank's buildingHold), its
  // frame giving way (pw-structure) - is said to be falling: world.fallZones, where it may come down,
  // out from its body as far as it is tall either way, and down as far. A man in one walks out past
  // its nearer end and, out of it, does not walk back in while it is coming down; then he goes on his
  // way (his route is kept). A man in hand goes where he is told.
  const FALL_PAD = sci(10);     // cells: out of a falling building's reach, a man keeps this far off its edge
  const FALL_SAY = 30;          // ticks a warning holds (said again each tick it is still coming down)
  function fallZone(b) {
    const ground = b.ground ?? b.body.bottom, tall = Math.max(sci(20), ground - b.body.top);
    // (down as far as it is tall too: pushed over onto lower ground beside it, it lands there - the
    // ground beside a site on the hangar split 21 rows under its floor, five men there stepping in and
    // out of a zone 20 deep for good)
    return { x0: b.body.left - tall, x1: b.body.right + tall, y0: b.body.top - sci(20), y1: ground + tall };
  }
  function warn(world, b, ticks = FALL_SAY) {
    if (!b || !b.body) return;
    warnZone(world, b.id, fallZone(b), ticks);
  }
  // (any zone said to be coming down - a tree a tank is about to knock over, see pw-tank's treeHold:
  // `by` names it, `z` is where it comes down)
  function warnZone(world, by, z, ticks = FALL_SAY) {
    if (world.isBackGrid === true) world = Object.getPrototypeOf(world);   // (said from behind the street: the world's)
    const zones = world.fallZones || (world.fallZones = []), until = (world.tick || 0) + ticks;
    const q = zones.find((o) => o.by === by);
    if (q) { Object.assign(q, z); q.until = Math.max(q.until, until); } else zones.push({ by, until, ...z });
  }
  // THREE LAYERS: a man inside a building (t.inside) who has walked out of it - by a hole blown in its
  // wall, into a cell of the back grid no building owns with no wall behind it - or whose building is
  // gone (fallen, no longer behind the street) is out in the middle again, where he stands or falls
  function stepOut(world, g, t) {
    const b = (world.buildings || [])[t.inside - 1];
    const x = Math.floor(t.x), y = t.y - (heightOf(t) >> 1);
    // (none of the building where he is - but not while its column carries him: a tower mid-repair, its
    // shaft's top rows not yet raised, let a rider out of it mid-ride, and he walked off his storey in the
    // street's grid, over air, and fell to his death - s11, WGM's trace. Off the column, the rule holds)
    if (!b || b.id !== t.inside || b.ruined || !(g.held && g.held.has(b.id))
      || (!t.riding && PW.getOwner(g, x, y) === 0 && !PW.getLayer(g, 'back', x, y))) { t.inside = 0; t.onGround = false; stats.steppedOut += 1; }
  }
  function dodgeFall(world, t) {
    const zones = world.fallZones;
    if (!zones || !zones.length || t === held || t.climbing || t.drilling) { t.dodging = false; return; }
    const now = world.tick || 0;
    const live = (z) => !(z.inside && t.inside !== z.inside) && z.until >= now && t.y >= z.y0 && t.y <= z.y1;
    // (in one: out past the nearer end of all the zones round him together - lying, up on his feet first;
    // getting down, up again. Asked of every zone before any 'not back in': in one zone and just out of
    // another beside it, he stood still inside the first for good - s11 round 2 at 2b65e41, 46 men. A
    // zone only to keep out of - a tree's: its tank waits for the men in it to walk on out - is not fled
    // through: fleeing to its nearer end, men ran on under the falling tree, seed 3 at ?scale=2)
    let x0 = Infinity, x1 = -Infinity;
    for (const z of zones) if (live(z) && !z.keepOut && t.x >= z.x0 && t.x <= z.x1) { x0 = Math.min(x0, z.x0); x1 = Math.max(x1, z.x1); }
    if (x0 <= x1) {
      for (let grew = true; grew;) {
        grew = false;
        for (const z of zones) if (live(z) && !z.keepOut && z.x1 >= x0 && z.x0 <= x1 && (z.x0 < x0 || z.x1 > x1)) { x0 = Math.min(x0, z.x0); x1 = Math.max(x1, z.x1); grew = true; }
      }
      if (t.prone && !(t.proneT > 0)) getUp(world, t, 'stand');
      else if (t.proneT > 0 && t.proneTo === 'prone') t.proneTo = 'stand';
      else if (!t.prone) t.crouch = false;
      t.walk = t.x - x0 < x1 - t.x ? -1 : 1; t.dodging = true; return;
    }
    for (const z of zones) {
      if (!live(z)) continue;
      // (just out of it: not back in)
      if ((t.walk > 0 && t.x < z.x0 && t.x >= z.x0 - FALL_PAD) || (t.walk < 0 && t.x > z.x1 && t.x <= z.x1 + FALL_PAD)) { t.walk = 0; t.dodging = true; return; }
    }
    // (out of it: with a way to go he goes on along it (see follow); with none, he stops where he got
    // out to - he walked on the way he fled 264 cells, 13 s, his way done as he fled: the hangar split,
    // ?scale=2 seed 3)
    if (t.dodging && !t.route) t.walk = 0;
    t.dodging = false;
  }
  // THE LIFT'S RIDER (the user's 12-11 revision, plan R2b): no car - the spine's air column
  // carries ONE trooper. Stand at a door on the shaft and press jump to board (the column claims
  // him); each jump is a storey up, each crouch a storey down; between presses he hovers at the
  // floor; walking off at a storey steps him out onto it (t.inside stays); riding to the bottom
  // stop and crouching again sets him on the street (t.inside 0). The column failing - choked,
  // breached below him, the core dead - lets him go, and gravity has him: today's fall and damage.
  function ductAt(world, t) {
    // (by COLUMN, not by shaft row: a man boards from the street, and where the foundation block
    // bridges a dip the street lies rows BELOW the duct's bottom - the find() window would miss
    // him. His column names the duct; the vertical window runs from the vent down to a storey
    // under the emitter, the anti-grav reach.)
    const f = PW.ducts && PW.ducts.of ? PW.ducts.of(world) : null;
    if (!f) return null;
    const k = f.col[Math.max(0, Math.min(world.width - 1, Math.floor(t.x)))];
    if (!k) return null;
    const d = f.list[k - 1];
    const street = (d.emitterY ?? d.yBottom) - 1;
    return t.y >= d.liftTop - uci(6) && t.y - street <= uci(32) ? d : null;
  }
  function rideStops(world, d) {
    // (a lift that says its own stops - the labyrinth's road lifts, order 4g, WGM's: the road's floor and
    // the maze leg's, street first then up - stops there)
    if (d.stops && d.stops.length) return d.stops;
    const b = (world.buildings || [])[d.owner - 1];
    const street = (d.emitterY ?? d.yBottom) - 1;
    const stops = [street];
    if (b && b.floors) for (const f of b.floors) if (f.y - 1 > d.liftTop && street - (f.y - 1) > uci(4)) stops.push(f.y - 1);
    stops.sort((p, q) => q - p);   // (the street first, then up)
    // (two floors a hair apart - a raised hall's - read as one stop)
    return stops.filter((y, i) => i === 0 || stops[i - 1] - y > uci(4));
  }
  function boardLift(world, t) {
    const d = ductAt(world, t);
    if (!d || d.strength < 0.5 || (d.rider && d.rider !== t && !d.rider.dead)) return false;
    if (Math.floor(t.x) < d.x0 - 1 || Math.floor(t.x) > d.x1 + 1) return false;
    const stops = rideStops(world, d);
    if (!stops.length) return false;
    // (the street door takes the ground as it lies: where the foundation block bridges a dip, the
    // real ground lies rows BELOW the emitter - the anti-grav column reaches down and takes a man
    // standing under it, up to a storey below. A STOREY door stays tight.)
    const at = stops.findIndex((y, i) => (i === 0 ? t.y - y > -uci(6) && t.y - y <= uci(32) : Math.abs(y - t.y) <= uci(6)));
    if (at < 0 || !t.onGround) return false;       // (not at a door: no boarding mid-air)
    t.riding = d; d.rider = t;
    t.rideTo = stops[Math.min(at + 1, stops.length - 1)];
    t.inside = d.tunnel ? 0 : d.owner; t.climbing = false; t.crouch = false; t.prone = false;
    stats.rode = (stats.rode || 0) + 1;
    return true;
  }
  // (a man on his way to ride it, falling in the shaft: the column, live and free, takes him where he is)
  function catchLift(world, t, d) {
    if (d.strength < 0.5 || (d.rider && d.rider !== t && !d.rider.dead)) return false;
    if (Math.floor(t.x) < d.x0 || Math.floor(t.x) > d.x1) return false;
    const street = (d.emitterY ?? d.yBottom) - 1;
    if (t.y < d.liftTop - uci(6) || t.y - street > uci(32) || !rideStops(world, d).length) return false;
    t.riding = d; d.rider = t;
    t.vy = 0; t.vx = 0; t.fallFrom = t.y;
    t.inside = d.tunnel ? 0 : d.owner; t.climbing = false; t.crouch = false; t.prone = false;
    stats.rode = (stats.rode || 0) + 1; stats.caught = (stats.caught || 0) + 1;
    return true;
  }
  function leaveLift(t, toStreet) {
    const d = t.riding;
    if (d && d.rider === t) d.rider = null;
    t.riding = null;
    if (toStreet) t.inside = 0;
  }
  function rideStep(world, t, dt) {
    const d = t.riding;
    const stops = rideStops(world, d);
    if (d.strength < 0.5 || !stops.length) { leaveLift(t, false); t.onGround = false; return; }   // (the column fails: gravity has him)
    t.vx = 0; t.vy = 0; t.onGround = true; t.fallFrom = t.y;
    const cx = (d.x0 + d.x1 + 1) / 2;
    if (Math.abs(t.y - t.rideTo) > 0.5) {
      // (centred over the emitter only while MOVING - at a hover the walk must win, or the pull
      // pinned a man mid-shaft for ever, 15 cells/s in against his 12 out)
      t.x += Math.max(-RIDE_X * dt, Math.min(RIDE_X * dt, cx - t.x));
      t.y += Math.max(-RIDE * dt, Math.min(RIDE * dt, t.rideTo - t.y));
      return;
    }
    t.y = t.rideTo;
    // hovering at a stop: walking carries him along it, the column still holding him - the shaft's
    // own columns have no slab (the spine cleared them), so he is let go only once he is PAST the
    // shaft's edge, onto the storey's floor (at the bottom stop, onto the street)
    if (t.walk) {
      t.x += t.walk * CROUCH_WALK * dt;
      if (Math.floor(t.x) < d.x0 - 1 || Math.floor(t.x) > d.x1 + 1) leaveLift(t, t.y >= stops[0] - 0.5 || opensOut(world, t));
    }
  }
  // (a storey that opens onto the middle's own ground - a mountain base's deck - with none of the
  // building's floor under him: he steps out into the street there. Kept inside, he stood on nothing of
  // the building's, fell through the deck into its shaft's lining and stood in it walled in: s11's left
  // base, every guard caught by its lift mid-jump)
  function opensOut(world, t) {
    const g = inside;
    if (!g) return true;
    const cx = Math.floor(t.x), y = Math.round(t.y) + 1, W = world.width, under = Object.getPrototypeOf(g).mat;
    let mid = false;
    for (let x = cx - HALF; x < cx + HALF; x += 1) {
      const i = y * W + x, id = g.mat[i] & ID_MASK, m = under[i] & ID_MASK;
      if (phase[id] >= POWDER && !passable[id] && !(PW.getFlags(g, x, y) & PW.FLAG.PASS)) return false;
      if (phase[m] >= POWDER && !passable[m]) mid = true;
    }
    return mid;
  }
  // rideTo: the AI's way onto the column (the hacker's, plan R2: ride to the panel's storey).
  // The plan walks him to the shaft's street door, boards when the column is free, rides to the
  // stop nearest targetY, steps off toward thenX and walks there along the storey. The claim rule
  // holds for him as for anyone: a busy column keeps him waiting at the door.
  function rideTo(world, t, buildingId, targetY, thenX) {
    t.liftPlan = { owner: buildingId, targetY, thenX: thenX ?? null, phase: 'door' };
    t.route = null;
  }
  // A man inside a building sent off his storey - an order, the match's advance - rides its lift down to
  // the street and steps off it on the side his way lies, a body's width past the shaft; there the
  // street's way-finding has him again. (Planned in the street's grid from a storey, he had no way, ever:
  // guards come back to a hacked base on its panel's storey, sent on by the advance, stood there for
  // good - 30 men, round 2 s7 at 1fd9dc1, minute 25.) Riding or on the lift's way already, left be; on
  // his own storey, the building's, sent along it, as before. No live column: no way out (noWay).
  function outByLift(world, t, x, y) {
    if (t.riding || t.liftPlan) return;
    const b = (world.buildings || [])[t.inside - 1];
    if (b && b.body && x >= b.body.left && x <= b.body.right && Math.abs(y - t.y) <= uci(6)) return;
    const d = ductOf(world, t.inside);
    if (!d || d.strength < 0.5) { if (!t.noWay) t.noWay = { for: 0 }; t.noWay.goalX = x; return; }
    const side = Math.sign(x - (d.x0 + d.x1 + 1) / 2) || t.facing || 1;
    const street = rideStops(world, d)[0];
    rideTo(world, t, t.inside, street, side > 0 ? d.x1 + 2 + HALF * 2 : d.x0 - 2 - HALF * 2);
    t.noWay = null;
    stats.outByLift = (stats.outByLift || 0) + 1;
  }
  function ductOf(world, owner) {
    const f = PW.ducts && PW.ducts.of ? PW.ducts.of(world) : null;
    return f ? f.list.find((d) => d.owner === owner) || null : null;
  }
  function liftStep(world, t, dt) {
    const plan = t.liftPlan, d = ductOf(world, plan.owner);
    if (!d || d.strength < 0.3) { if (!t.riding) { t.liftPlan = null; t.walk = 0; } return; }   // (a dead column: the plan ends on the street)
    const cx = (d.x0 + d.x1 + 1) / 2;
    if (plan.phase === 'door') {
      if (t.riding) { plan.phase = 'ride'; return; }
      const toStop = () => { plan.phase = 'ride'; const stops = rideStops(world, d); t.rideTo = stops.reduce((b2, y) => (Math.abs(y - plan.targetY) < Math.abs(b2 - plan.targetY) ? y : b2), stops[0]); };
      // (at the shaft's edge, on its street or one of its storeys: he boards there - not first walked to
      // the shaft's middle, off the storey's floor into the shaft. Fallen into it all the same, the column,
      // free, catches him: s11's guards came to a military base's lift along its deck, a hundred rows
      // over its street door, walked on into the shaft and fell its height, every one, 12-13)
      const edge = Math.floor(t.x) >= d.x0 - 1 && Math.floor(t.x) <= d.x1 + 1;
      // (no nearer the door for DOOR_GIVEUP, away from its edge - walled off from it, no way found: the
      // plan ends where he stands. Kept, eight guards walked into one wall all match, s3, round 2)
      const now = world.tick || 0, far = Math.abs(t.x - cx);
      if (edge || plan.near === undefined || far < plan.near - 2) { plan.near = far; plan.nearAt = now; }
      else if (now - plan.nearAt > DOOR_GIVEUP) { t.liftPlan = null; t.walk = 0; t.route = null; stats.gaveUp = (stats.gaveUp || 0) + 1; return; }
      if (edge && boardLift(world, t)) { t.walk = 0; t.route = null; toStop(); return; }
      if (edge && !t.onGround && catchLift(world, t, d)) { t.walk = 0; t.route = null; toStop(); return; }
      // (the column another's: he waits at its edge, never walking into the shaft under its rider)
      if (edge && d.rider && d.rider !== t && !d.rider.dead) { t.walk = 0; t.route = null; return; }
      // (far from the door: the way there found over the land, as any walk goes - its route followed,
      // looked for again now and then while it has none. Walked at in a beeline from wherever he was
      // sent, a man stuck at the first wall or ledge between: the playtest's 0 rides, 12-13)
      if (Math.abs(t.x - cx) > DOOR_NEAR) {
        const tick = world.tick || 0;
        if (!t.route && tick - (plan.routedAt ?? -Infinity) >= DOOR_REPLAN) {
          plan.routedAt = tick;
          goTo(world, t, Math.round(cx), (d.emitterY ?? d.yBottom) - 1);
        }
        if (!t.route) t.walk = Math.sign(cx - t.x);   // (no way found: on toward it, as before)
        return;
      }
      t.route = null;
      if (Math.abs(t.x - cx) > 1.5) { t.walk = Math.sign(cx - t.x); return; }
      t.walk = 0;
      if (boardLift(world, t)) toStop();
      return;   // (claimed by another: he waits at the door)
    }
    if (plan.phase === 'ride') {
      if (!t.riding) { plan.phase = 'walk'; return; }   // (stepped off or let go)
      const stops = rideStops(world, d);
      const want = stops.reduce((b2, y) => (Math.abs(y - plan.targetY) < Math.abs(b2 - plan.targetY) ? y : b2), stops[0]);
      if (t.rideTo !== want) t.rideTo = want;
      if (Math.abs(t.y - want) <= 0.5) plan.phase = 'walk';   // (STILL riding: the column carries him along the stop and lets go past the shaft's edge - rideStep's rule)
      return;
    }
    if (plan.phase === 'walk') {
      if (plan.thenX === null || (!t.riding && Math.abs(t.x - plan.thenX) <= 2)) { t.walk = 0; t.liftPlan = null; return; }
      t.walk = Math.sign(plan.thenX - t.x) || 1;
    }
  }
  function rideKey(world, t, dir) {
    const d = t.riding;
    const stops = rideStops(world, d);
    const at = stops.reduce((best, y, i) => (Math.abs(y - t.rideTo) < Math.abs(stops[best] - t.rideTo) ? i : best), 0);
    if (dir < 0 && at === 0) { leaveLift(t, true); return; }   // (crouch at the street stop: step off)
    t.rideTo = stops[Math.max(0, Math.min(stops.length - 1, at + dir))];
  }

  function stepOne(world, t, dt) {
    if (t.dead) { t.deadFor += dt; return; }
    if (t.reload > 0) { t.reload -= dt; if (t.reload <= 0) { const n = Math.min(MAG - t.mag, t.ammo); t.mag += n; t.ammo -= n; } }
    if (t.throwT > 0) t.throwT -= dt;
    if (t.cooldown > 0) t.cooldown -= dt;
    proneStep(world, t, dt);
    // (rounds clicked for, still to go - see click)
    if (t.pull > 0) { t.pullT -= dt; if (fire(world, t)) t.pull -= 1; else if (t.pullT <= 0) t.pull = 0; }
    // (an order's way asked for while the tick's planning was spent: looked for now, first of all - aboard, buried or not, as the order
    // itself would have - see PLAN_TICK_CELLS)
    if (t.planWant && !t.route) { const w = t.planWant; t.planWant = null; goTo(world, t, w.x, w.y, { defer: true }); }
    if (t.heli) return;   // (in a helicopter's cabin or on its rope: PW.helis carries him - H2)
    if (t.aboard) { aboardStep(world, t, dt); return; }
    if (t.hopFor) { waitRide(world, t); if (t.aboard) return; }
    wade(world, t);
    if (t.buried || buriedNow(world, t)) { dig(world, t, dt); return; }
    // FEET IN THE SOLID: a floor laid or a heap come down round his legs, not over his head (buriedNow wants half his body or his head):
    // he stands up out of it on to the nearest place within his height he fits and is borne; none - worked out as from a pocket. An
    // army's men stood in a rebuilt building's steel and a heap's rubble for the rest of the match, every 'auto' re-order a fresh way
    // from a place they could not leave and the pocket's count never reached (s7's 119 at 14117,888, s3's 42 at 5296,880 - the 45-min
    // winner rerun on ae81f02, 12-21)
    // (a second of it running - not the moment a man passes his own side's fence or pier, which his walk lets him through)
    t.feetT = !t.riding && !t.inside && !t.climbing && feetIn(world, t) ? (t.feetT || 0) + dt : 0;
    if (t.feetT >= FEET_FOR) {
      t.feetT = 0;
      const cx = Math.floor(t.x), y0 = Math.round(t.y), h = heightOf(t);
      let up = -1;
      for (let k = 1; k <= h && up < 0; k += 1) if (clear(world, t.x, y0 - k, h) && bears(world, t, t.x, y0 - k)) up = y0 - k;
      if (up >= 0) { t.y = up; t.vy = 0; t.onGround = true; t.fallFrom = up; stats.feetFreed = (stats.feetFreed || 0) + 1; }
      else { t.pitFails = POCKET_TRIES; if (pocketed(world, t)) stats.feetPocketed = (stats.feetPocketed || 0) + 1; }
      if (cx !== Math.floor(t.x) || up >= 0) t.route = t.route && { ...t.route, lastX: t.x, lastY: t.y, idle: 0 };
    }
    // (no way to where he is sent, in a pit: he digs steps out - see PIT_DIG)
    if (t.pitDig && (t.route || t.swim || t.climbing)) t.pitDig = null;
    if (t.pitDig) { if (pitDigStep(world, t, dt)) return; }
    else if (t.noWay && !t.route) {
      t.noWay.for += dt;
      // (THE ARMY AT THE LAKES, item 2: in the water with no way - out of it first, to the nearer bank - see lakeOutStep)
      if (PW.LAKE_WAIT !== false && !t.inside && !t.riding && (t.lakeOut || ((t.deep || 0) > 0 && t.noWay.for >= LAKE_OUT_WAIT))) lakeOutStep(world, t, dt);
      else if (t.noWay.for >= PIT_WAIT && PW.PIT_DIG !== false && t.onGround && !t.swim && !t.inside && !t.riding && !t.drilling && !t.scramble) startPitDig(world, t);
    }
    if (t.route) follow(world, t, dt);
    dodgeFall(world, t);
    if (t.working) workStep(world, t, dt);
    if (t.drilling) drillStep(world, t, dt);
    if (!t.drill && world.pickups && world.pickups.length) pickUp(world, t);
    const h = heightOf(t), half = halfOf(t), g = G();
    // (lying, getting down or up, or turning round lying: no climbing, no jumping, no going along)
    const low = t.prone || t.proneT > 0, busy = t.proneT > 0 || t.turnT > 0;
    if (low) t.wantUp = 0;
    // (the jump key held, in hand: up a ladder it stands at, or off the ground again as it lands)
    if (t.liftPlan) liftStep(world, t, dt);
    if (t.riding) { rideStep(world, t, dt); return; }
    if (t.scramble) { scrambleStep(world, t, dt); return; }
    if (t.upHeld && t === held && !t.climbing && !low) t.wantUp = 1;
    // On a ladder: up or down it as it is told, gravity held off; off its top or foot it stands.
    const onLadder = ladderAt(world, Math.floor(t.x), t.y - uci(4)) || ladderAt(world, Math.floor(t.x), t.y + 1);
    if (t.wantUp && onLadder && !low) t.climbing = true;
    if (t.climbing && !onLadder) t.climbing = false;
    if (t.climbing) {
      t.vx = 0; t.vy = 0;
      const cx = Math.floor(t.x);
      t.lift = (t.lift || 0) + t.wantUp * CLIMB * dt;
      while (Math.abs(t.lift) >= 1) {
        const s = Math.sign(t.lift);
        // (up a rung while there is ladder at its feet - at its top it stands on the top rung - and
        // room for its head; down a rung while there is ladder under it, to the ground at its foot)
        if (s > 0 && (!ladderAt(world, cx, t.y) || !clear(world, t.x, t.y - 1, h))) { t.lift = 0; t.climbing = ladderAt(world, cx, t.y); if (!t.climbing) t.wantUp = 0; break; }
        if (s < 0 && (!ladderAt(world, cx, t.y + 1) || !clear(world, t.x, t.y + 1, h))) { t.lift = 0; t.climbing = false; t.wantUp = 0; break; }
        t.y -= s; t.lift -= s; t.fallFrom = t.y;
      }
      t.onGround = bears(world, t, t.x, t.y);
      return;
    }
    // Walking: on to its pace (slower crouched, wading, swimming), braking to a stop; in the air it steers
    // a little. A current carries it.
    // (lying, told the other way: it turns round first - PRONE_TURN, no going along meanwhile)
    if (t.prone && t.walk && t.walk !== t.facing && !busy) t.turnT = PRONE_TURN;
    const pace = t.swim ? SWIM : (t.prone ? CRAWL : t.crouch ? CROUCH_WALK : WALK) * (1 - WADE_SLOW * (t.deep || 0)), want = busy || (t.prone && t.walk !== t.facing) ? 0 : t.walk * pace;
    // (swimming and not swimming anywhere, it drifts)
    if (!(t.swim && !t.walk)) {
      const a = (t.onGround || t.swim ? (want === 0 || Math.sign(want) !== Math.sign(t.vx) ? BRAKE : ACCEL) : AIR_ACCEL) * dt;
      t.vx = want > t.vx ? Math.min(want, t.vx + a) : Math.max(want, t.vx - a);
    }
    if (t.wet > 0 && t.flow) t.vx += (t.flow - t.vx) * Math.min(1, 2 * t.wet * dt);
    if (t.walk && !low) t.facing = t.walk;
    // Across, a cell at a time: stepping up a step it can, its head clear over it; a wall stops it.
    // (lying, its whole body along the ground clear; a lower step up)
    let dx = t.vx * dt;
    t.travel += Math.abs(dx);
    const stepUp = low ? CRAWL_UP : STEP_UP;
    while (Math.abs(dx) > 1e-9) {
      const s = Math.sign(dx), d = Math.abs(dx) >= 1 ? s : dx, nx = t.x + d;
      if (Math.floor(nx) === Math.floor(t.x) || clear(world, nx, t.y, h, half)) { t.x = nx; dx -= d; continue; }
      let up = 0;
      if (t.onGround || t.swim) for (let k = 1; k <= stepUp; k += 1) if (clear(world, nx, t.y - k, h, half)) { up = k; break; }
      if (up && barricadeIn(world, nx, t.y - up + 1, t.y)) up = 0;
      if (up) { t.x = nx; t.y -= up; t.stepped = (t.stepped || 0) + up; dx -= d; continue; }
      t.vx = 0; break;
    }
    // (sand and rubble come down round its feet - a pond's bank settling under the water - lift it on to
    // them, a row a tick, as a step up would: sunk a row in them, not buried, a man could neither stand
    // nor walk out of the pond's edge, and crouched there in water over his head he drowned - the
    // assault group at ?scale=2 seed 3)
    if (t.onGround && !t.buried && !t.climbing && !t.drilling && !clear(world, t.x, t.y, 1, half) && clear(world, t.x, t.y - 1, h, half)) t.y -= 1;
    // Up and down: a jump; falling, or held up by the water; landing - hurt by a hard landing.
    // (its jump the weaker, the deeper the water it stands in - as its pace; and a misjudged one SHORT -
    // see jumpOff)
    if (t.wantUp && t.onGround && !t.swim) {
      const f = (1 - WADE_SLOW * (t.deep || 0)) * (t.jumpShort || 1);
      t.vy = -JUMP * f; t.vx *= t.jumpShort || 1; t.jumpShort = 1; t.onGround = false;
    }
    t.wantUp = 0;
    if (t.swim) {
      // (its head kept over the surface: it rises when under, sinks a little when out - the row
      // under its head, sci(2) + 1, the 3rd from its top at k = 1: at k = 4 sci(3) is its top row,
      // its head itself, and its head went under every time it bobbed)
      const headWet = isWater(world, Math.floor(t.x), t.y - h + uci(2) + 1);
      t.vy += (headWet ? -g * 0.6 : g * 0.25) * dt;
      t.vy *= Math.max(0, 1 - 3 * dt);
      t.vy = Math.max(-sc(40), Math.min(sc(40), t.vy));
    } else if (!t.onGround || t.vy < 0) t.vy = Math.min(MAX_FALL, t.vy + g * dt);
    // (its feet's row stays a whole cell: what it moves by is kept until it makes a cell)
    t.accY = (t.accY || 0) + t.vy * dt;
    while (Math.abs(t.accY) >= 1) {
      const s = Math.sign(t.accY);
      if (s > 0 && bears(world, t, t.x, t.y)) { land(world, t); t.accY = 0; break; }
      if (!clear(world, t.x, t.y + s, h, half)) { if (s < 0) t.vy = 0; else land(world, t); t.accY = 0; break; }
      t.y += s; t.accY -= s;
    }
    const wasGround = t.onGround;
    // (going up - a jump not yet a cell off the ground - it is not standing on it)
    t.onGround = t.vy >= 0 && bears(world, t, t.x, t.y);
    // (off a small ledge or down a slope: it keeps to the ground, a step down, not a jump into the air)
    if (!t.onGround && wasGround && t.vy >= 0 && !t.swim) {
      for (let k = 1; k <= (low ? CRAWL_DOWN : STEP_DOWN); k += 1) {
        if (!clear(world, t.x, t.y + k, h, half)) break;
        if (bears(world, t, t.x, t.y + k)) { t.y += k; t.onGround = true; t.vy = 0; break; }
      }
      // (12-13, THE CAREFUL DESCENT - the user's second-round order: the mil-exits man died of a
      // dozen small hops down a mountain face, no one of which was a fall. A walker at a drop too
      // deep to step keeps his feet ON THE FACE and scrambles down it - a cell at a time, counted
      // grounded, never airborne, never hurt - while solid rock stands beside his column to hold.
      // A true overhang - no face within reach - still falls exactly as it always did.)
      if (!t.onGround) {
        const facePx = Math.ceil(halfOf(t)) + 1;
        const face = (yy) => {
          for (const dxs of [-1, 1]) {
            const fx = Math.round(t.x) + dxs * facePx;
            const id2 = PW.get(world, Math.max(1, Math.min(world.width - 2, fx)), yy) & 63;
            if (id2 && PW.mat.phase[id2] >= PW.PHASE.POWDER && !PW.mat.passable[id2]) return true;
          }
          return false;
        };
        for (let k = 1; k <= STEP_DOWN && !t.onGround; k += 1) {
          if (!clear(world, t.x, t.y + 1, h, half)) break;
          if (!face(t.y + 1)) break;
          t.y += 1;
          if (bears(world, t, t.x, t.y)) { t.onGround = true; t.vy = 0; }
        }
        // (still on the face at the tick's end: he counts grounded there ONLY if the way down
        // stays open - the next tick's step re-enters this rule and the scramble carries on;
        // his fallFrom rides along, so any fall from here is only the remaining drop. A face
        // whose descent is BLOCKED below - a bulge, a ledge lip - is no perch: he lets go and
        // falls the short rest, as the s7 man who hung at rel 0.95 for a minute taught, 12-13.)
        if (!t.onGround && face(t.y + 1) && clear(world, t.x, t.y + 1, h, half)) { t.onGround = true; t.vy = 0; t.accY = 0; t.fallFrom = t.y; }
      }
    }
    // (come down on to the ground this tick with less than a cell left to fall - land never called
    // in the loop above: at k > 1 a long fall moves about a cell a tick, and a fall of 10 m left a
    // man unhurt nine times in ten; at k = 1, four cells a tick, about one hard landing in five was
    // missed the same way)
    if (t.onGround && !wasGround && t.vy > 0) land(world, t);
    if (t.onGround) { if (t.vy > 0) t.vy = 0; t.accY = 0; t.fallFrom = t.y; t.dropping = false; }
  }
  function land(world, t) {
    if (t.vy > FALL_SAFE) { hurt(world, t, (t.vy - FALL_SAFE) * FALL_HURT, 'fall'); stats.hurtFalling += 1; }
    t.vy = 0; t.onGround = true;
  }
  // ---- Prone (the user's go, 2026-12-06) ----------------------------------------------------------------
  // Down on to the ground - PRONE_DOWN, kneeling as it goes - and up from it - PRONE_UP, lying as it
  // rises, to its knee or its feet; neither in the air, on a ladder, in the water nor drilling, and
  // down only where its body lies clear along the ground, up only with room to kneel. Lying it crawls
  // (CRAWL), turns round slowly (PRONE_TURN), fires steadier in a narrow arc and throws short (see
  // fire, throwGrenade); it is a low, long body (heightOf, halfOf). Water rising round it stands it up.
  function canLie(world, t) { return !t.dead && t.onGround && !t.swim && !t.climbing && !t.drilling && !t.buried && t.wet < 0.2 && clear(world, t.x, t.y, PRONE, PRONE_HALF); }
  function lieDown(world, t) {
    if (!t || t.prone || t.proneT > 0 || !canLie(world, t)) return false;
    t.proneT = PRONE_DOWN; t.proneTo = 'prone'; t.crouch = true; t.working = null; stopDrill(t);
    stats.proned = (stats.proned || 0) + 1;
    return true;
  }
  function getUp(world, t, to = 'crouch') {
    if (!t || t.dead || !t.prone || t.proneT > 0 || !clear(world, t.x, t.y, CROUCH)) return false;
    t.proneT = PRONE_UP; t.proneTo = to === 'stand' && clear(world, t.x, t.y, HEIGHT) ? 'stand' : 'crouch'; t.turnT = 0;
    return true;
  }
  function proneStep(world, t, dt) {
    if (t.turnT > 0) { t.turnT -= dt; if (t.turnT <= 0) { t.turnT = 0; t.facing = -t.facing; } }
    if ((t.prone || t.proneT > 0) && t.wet > 0.3) { t.prone = false; t.proneT = 0; t.proneTo = null; t.turnT = 0; t.crouch = false; return; }
    if (!(t.proneT > 0)) return;
    t.proneT -= dt; t.vx = 0;
    if (t.proneT > 0) return;
    t.proneT = 0;
    if (t.proneTo === 'prone') { t.prone = true; t.crouch = false; } else { t.prone = false; t.crouch = t.proneTo !== 'stand'; }
    t.proneTo = null; t.proneAt = world.tick || 0;
  }
  // Aboard a tank (the user's 12-13 lake ruling - see PW.tanks' seats): sat on its back deck, carried
  // with it, its legs dangling over its side - no way of its own, no firing. Off it (dismount): the tank
  // gone, or across the water it got on for - on dry ground past the far shore it waits at (t.hopFor),
  // its way on - or the tank stood still RIDE_IDLE (stopped short of water too deep for it, holding),
  // or RIDE_MOST in all. Waiting for a ride (t.hopFor, set by the computer: see PW.ai's cross), on any
  // tank of its side going its way that comes by with a seat free.
  const RIDE_IDLE = 8, RIDE_MOST = 90;    // s
  const HOP_REACH = HALF + sci(30);       // cells from a tank's middle a man waiting gets on it from
  function board(world, t, tank, seat) {
    if (!t || t.dead || t.aboard || !tank || tank.dead || !PW.tanks || !PW.tanks.seatAt) return false;
    const R = tank.riders || (tank.riders = new Array(PW.tanks.RIDERS || 2).fill(null));
    const k = seat ?? R.indexOf(null);
    if (k < 0 || k >= R.length || R[k]) return false;
    R[k] = t;
    t.aboard = { tank, seat: k, at: world.tick || 0, still: 0, lastX: tank.x, past: t.hopFor ? t.hopFor.past : null, dir: t.hopFor ? t.hopFor.dir : tank.facing };
    t.hopFor = null; t.route = null; t.walk = 0; t.vx = 0; t.vy = 0; t.crouch = false; t.prone = false; t.proneT = 0; t.climbing = false; t.scramble = null; t.liftPlan = null;
    stats.boarded = (stats.boarded || 0) + 1;
    return true;
  }
  function dismount(world, t) {
    const a = t.aboard;
    if (!a) return;
    t.aboard = null;
    if (a.tank && a.tank.riders) { const i = a.tank.riders.indexOf(t); if (i >= 0) a.tank.riders[i] = null; }
    // (off over its side: a hop down from where it sat, to the ground)
    t.onGround = false; t.vy = -JUMP * 0.3; t.vx = 0; t.accY = 0; t.fallFrom = t.y;
    for (let k = 0; k < sci(30) && !clear(world, t.x, t.y, HEIGHT, HALF); k += 1) t.y -= 1;
    stats.dismounted = (stats.dismounted || 0) + 1;
  }
  function aboardStep(world, t, dt) {
    const a = t.aboard, k = a.tank;
    if (!k || k.dead || !(world.tanks || []).includes(k)) { dismount(world, t); return; }
    const secs = ((world.tick || 0) - a.at) / 60;
    a.still = Math.abs(k.x - a.lastX) < sc(0.5) * dt * 60 ? a.still + dt : 0;
    a.lastX = k.x;
    const [x, y] = PW.tanks.seatAt(k, a.seat);
    t.x = x; t.y = Math.round(y); t.vx = 0; t.vy = 0; t.accY = 0; t.onGround = true; t.fallFrom = t.y; t.facing = k.facing;
    t.walk = 0; t.route = null; t.swim = false; t.deep = 0; t.wet = 0;
    // (across: the tank on dry ground past the far shore, going its way)
    const across = a.past !== null && (k.x - a.past) * a.dir > sci(20) && !(k.wet > 0);
    if (across || a.still > RIDE_IDLE || secs > RIDE_MOST) dismount(world, t);
  }
  function waitRide(world, t) {
    const w = t.hopFor;
    if ((world.tick || 0) > w.until) { t.hopFor = null; return; }
    w.n = (w.n || 0) + 1;
    if (w.n % 6) return;
    for (const k of world.tanks || []) {
      if (k.dead || k.side !== t.side || k.facing !== w.dir || Math.abs(k.x - t.x) > HOP_REACH || Math.abs(k.y - t.y) > sci(24)) continue;
      if (board(world, t, k)) return;
    }
  }
  // A scramble (see SCRAMBLE_UP): up the face at SCRAMBLE_RATE, a row at a time while there is room
  // over its head; at the top, over the lip on to it - its body's width in a quarter of SCRAMBLE_TIME -
  // and it stands there. Its way blocked on it (something come down over it, a man in the way), or
  // three times as long as it should take, it lets go - and falls, or stands, where it is.
  // A ROPE on a face (the user's 12-19, with answer A): the first man helped up a face higher than he scrambles
  // makes it fast at the top and lets it down - drawn, a line from the lip to the foot - and the men after him
  // go up it at a scramble's own pace; ROPE_LIFE s, or till the lip it hangs from is gone. world.ropes:
  // { x, top, foot, dir, until } - x its column (the face's), top the row a man stands on over it.
  const ROPE_LIFE = 180;
  const ropeAt = (world, x, top) => (world.ropes || []).find((r) => Math.abs(r.x - x) <= HALF + 1 && Math.abs(r.top - top) <= 2 && (world.tick || 0) < r.until);
  function ropesStep(world) {
    const list = world.ropes;
    if (!list || !list.length || (world.tick || 0) % 60 !== 0) return;
    const now = world.tick || 0;
    world.ropes = list.filter((r) => now < r.until && blocks(world, r.x, r.top + 1));
    // (a rope gone - its time out, its lip blown away: its hanging line let go, to fall - H2)
    for (const r of list) if (r.sim && !world.ropes.includes(r) && PW.rope) PW.rope.release(world, r.sim);
  }
  function scrambleStep(world, t, dt) {
    const s = t.scramble, w = s.leg, h = heightOf(t), half = halfOf(t);
    t.vx = 0; t.vy = 0; t.accY = 0; s.t += dt;
    const faceX = Math.floor(w.fx) + w.dir * HALF;
    const done = (made) => {
      t.scramble = null; if (made) w.done = true; t.onGround = bears(world, t, t.x, t.y); t.fallFrom = t.y;
      // (up a face over his own height, no rope there yet: he lets one down for the men after him)
      if (made && (w.k || 0) > SCRAMBLE_UP && !ropeAt(world, faceX, w.y)) {
        const rp = { x: faceX, top: w.y, foot: s.y0, dir: w.dir, until: (world.tick || 0) + ROPE_LIFE * 60 };
        // (H2, the user's 12-21: a DANGLING rope - made fast at the lip, hanging down the face, swaying in the wind, bending under the
        // men on it: PW.rope's - see pw-rope)
        if (PW.rope) rp.sim = PW.rope.make(world, { ax: faceX - w.dir, ay: w.y, len: s.y0 - w.y + uci(6), out: -w.dir * 0.5, kind: 'ledge' });
        (world.ropes || (world.ropes = [])).push(rp);
        stats.ropes = (stats.ropes || 0) + 1;
      }
    };
    if (s.y0 === undefined) s.y0 = t.y;
    const helped = (w.k || 0) > SCRAMBLE_UP && !ropeAt(world, faceX, w.y);
    // (a man going up a rope: his weight on it where he is - it bends under him)
    { const rp = !helped && (w.k || 0) > SCRAMBLE_UP ? ropeAt(world, faceX, w.y) : null; if (rp && rp.sim && PW.rope && t.y > w.y) PW.rope.load(rp.sim, Math.max(0, t.y - heightOf(t) * 0.6 - w.y), 1); }
    if (t.dead || s.t > 3 * SCRAMBLE_TIME * (helped ? 3 : 1)) { done(false); return; }
    if (t.y > w.y) {
      s.lift += SCRAMBLE_RATE * (helped ? 0.5 : 1) * dt;
      while (s.lift >= 1 && t.y > w.y) {
        if (!clear(world, t.x, t.y - 1, h, half)) { done(false); return; }
        t.y -= 1; s.lift -= 1;
      }
    } else {
      const dx = w.x + 0.5 - t.x;
      if (Math.abs(dx) < 0.8) { done(true); return; }
      const nx = t.x + Math.sign(dx) * Math.min(Math.abs(dx), 2 * HALF / (0.25 * SCRAMBLE_TIME) * dt);
      if (!clear(world, nx, t.y, h, half)) { done(false); return; }
      t.x = nx; t.facing = w.dir;
    }
    t.onGround = false; t.fallFrom = t.y;
  }
  // In water: how much of it is under (t.wet), how deep the water is against its height standing
  // (t.deep), and the way the water there runs (t.flow); deeper than its chest it swims; crouched in it
  // over its knees it stands up; its head under, it holds its breath, and drowns.
  const FLOW = sc(60);
  function wade(world, t) {
    const h = heightOf(t), x = Math.floor(t.x);
    let wet = 0, flow = 0, deep = 0;
    for (let y = t.y - h + 1; y <= t.y; y += 1) {
      if (!isWater(world, x, y)) continue;
      wet += 1;
      const m = world.mat[y * world.width + x];
      if (m & 0x80) flow += m & 0x40 ? FLOW : -FLOW;
    }
    // (the water's depth over its feet, up its column to its height standing at most)
    for (let y = t.y; deep < HEIGHT && isWater(world, x, y); y -= 1) deep += 1;
    t.wet = wet / h;
    t.deep = deep / HEIGHT;
    t.flow = wet ? flow / wet : 0;
    // (swimming, it swims on till its feet find the bottom: afloat, its head over the surface, the water
    // is about its chest - no wading in mid-lake)
    t.swim = t.deep > WADE_TO || (t.swim && deep > 0 && !t.onGround);
    if (t.crouch && !t.prone && !(t.proneT > 0) && t.deep > KNEE_DEEP && clear(world, t.x, t.y, HEIGHT)) t.crouch = false;
    if (isWater(world, x, t.y - h + uci(2))) {
      t.breath -= 1 / 60;
      if (t.breath <= 0) hurt(world, t, 30 / 60, 'drowned');
    } else t.breath = Math.min(BREATH, t.breath + 3 / 60);
  }

  // ---- Buried -----------------------------------------------------------------------------------------
  // A heap come down over it - a slide, a building's rubble - buries it: more than half its body, or
  // its head, in it. More than its own height of it over its head kills it; otherwise it digs its
  // way out, a cell's step at a time, sideways and up - the side with less over it - never steeper
  // than a stair's diagonal, never straight up; what it digs it throws back behind it.
  // (more than half the row his feet stand on is solid - see stepOne's FEET IN THE SOLID)
  function feetIn(world, t) {
    const cx = Math.floor(t.x), y = Math.round(t.y), half = halfOf(t);
    let n = 0;
    for (let x = cx - half; x < cx + half; x += 1) if (blocks(world, x, y)) n += 1;
    return n * 2 > half * 2;
  }
  function buriedNow(world, t) {
    const h = heightOf(t), cx = Math.floor(t.x);
    let n = 0, all = 0, head = 0;
    for (let y = t.y - h + 1; y <= t.y; y += 1) for (let x = cx - HALF; x < cx + HALF; x += 1) {
      all += 1;
      if (blocks(world, x, y)) { n += 1; if (y <= t.y - h + uci(3)) head += 1; }
    }
    if (n * 2 < all && head * 2 < HALF * 2 * uci(3)) return false;
    // (how much lies over its head)
    let over = 0;
    for (let y = t.y - h; y > 0 && over <= HEIGHT && blocks(world, cx, y); y -= 1) over += 1;
    t.buried = true; t.digT = 0;
    // (buried lying: it digs its way out kneeling)
    if (t.prone || t.proneT > 0) { t.prone = false; t.proneT = 0; t.proneTo = null; t.turnT = 0; t.crouch = true; }
    stats.buried += 1;
    if (over > HEIGHT) { hurt(world, t, HP * 2, 'buried'); return true; }
    // (dig out towards the side with the less over it)
    const depthAt = (x) => { let k = 0; for (let y = t.y - h; y > 0 && k < sci(60) && blocks(world, x, y); y -= 1) k += 1; return k; };
    t.digDir = depthAt(cx - sci(12)) <= depthAt(cx + sci(12)) ? -1 : 1;
    return true;
  }
  // (a man WORKED OUT of a pocket or from under what pinned him is hurt by it, never killed: a wounded man at 6-10 of his 100,
  // pulled out, died of the pulling - 'buried' - 67 of s11's left at 4000-5000 on the mountain at 4235,612, the 45-min rerun with
  // the cap on, 12-21 (i10ps/burial-watch.js). At most down to 1)
  const rescueHurt = (t, amount) => Math.max(0, Math.min(amount, (t.hp ?? HP) - 1));
  function dig(world, t, dt) {
    if (t.dead) return;
    t.vx = 0; t.vy = 0;
    const h = heightOf(t), cx = Math.floor(t.x);
    // (out: its body clear, and open air over its head - not a hollow it has dug in the heap)
    let open = clear(world, t.x, t.y, h);
    for (let x = cx - uci(2); x < cx + uci(2) && open; x += 1) if (blocks(world, x, t.y - h)) open = false;
    if (open) { t.buried = false; stats.dugOut += 1; t.onGround = bears(world, t, t.x, t.y); return; }
    t.breath -= dt;
    if (t.breath <= 0) { hurt(world, t, 30 * dt, 'buried'); if (t.dead) return; }
    t.digT += dt;
    if (t.digT < DIG_EVERY) return;
    t.digT = 0;
    // (a step diagonally up its way - or, that too hard to dig, straight along it; then the other way)
    for (const [ddx, ddy] of [[t.digDir, -1], [t.digDir, 0], [-t.digDir, -1], [-t.digDir, 0]]) {
      const nx = t.x + ddx, ny = t.y + ddy;
      if (!diggable(world, nx, ny, h)) continue;
      carve(world, t, nx, ny, h, ddx);
      t.x = nx; t.y = ny;
      if (ddx !== t.digDir) t.digDir = ddx;
      t.digStuck = 0;
      return;
    }
    // (shut in what he cannot dig - a burnt-out hull, a ruin's block come down over him, harder than his
    // hands: he works himself out from under it to the nearest place he stands clear, hurt, as a man
    // pinned under a wreck is pulled out; with none near, it has crushed him. Entombed in a tank's wreck
    // on a base's plate, a man dug for good, his air never running out: s11 round 2 at 2b65e41)
    t.digStuck = (t.digStuck || 0) + DIG_EVERY;
    if (t.digStuck < PINNED_FOR) return;
    t.digStuck = 0;
    for (let d = 1; d <= PINNED_REACH; d += 1) for (const [ox, oy] of [[-d, 0], [d, 0], [0, -d], [-d, -d], [d, -d], [-d, d], [d, d], [0, d]]) {
      const nx = Math.floor(t.x) + ox + 0.5, ny = t.y + oy;
      if (!clear(world, nx, ny, h) || !bears(world, t, nx, ny)) continue;
      t.x = nx; t.y = ny; t.buried = false; t.onGround = true; t.fallFrom = ny;
      stats.unpinned = (stats.unpinned || 0) + 1;
      hurt(world, t, rescueHurt(t, HP * 0.25), 'buried');
      return;
    }
    hurt(world, t, HP * 2, 'buried');
  }
  // Digging out of a pit (the user's question of 12-15, A - taken under the standing orders, vetoable:
  // PW.PIT_DIG = false): a man with no way to where he is sent - his way-finding finds him none, or none
  // a step from where he stands - PIT_WAIT running, at the foot of a pit's face higher than he scrambles,
  // digs steps up it with his hands and his rifle butt, as he digs out when buried: a cell's step
  // diagonally up the face every DIG_EVERY, what is no harder than DIG_HARD (soft ground, rubble, not
  // stone), never a line, a building's or a plate's; the steps he cuts stay - the men after him walk up
  // them. Out on the ground at the top, he goes on his way. (Round 2 at 12-14: men trapped for good in
  // pits blasts left deeper than they scramble - 20 of s3's left army in two of them at minute 20.)
  if (PW.PIT_DIG === undefined) PW.PIT_DIG = true;
  const PIT_WAIT = 10;          // s with no way before he digs
  const PIT_REACH = sci(40);    // cells either side he looks for the face to dig up
  const PIT_MOST = 4 * HEIGHT;  // rows he digs up at most
  const PIT_AGAIN = 30;         // s before he tries again where he could not dig
  const PIT_WALK = 5;           // s walking at the face no nearer it before the dig is given up
  // (W4, board/NO-WINNER-PASSAGES-PLAN-ps-wgm.md, the user's approval 12-22 - PW.LOOSE_DIG, off = as before: the trace found men held
  // for the rest of the match by LOOSE stuff they could not dig - s3's left army at a plug of fallen rubble filling the labyrinth road,
  // the road network's own (#50002); s7's left army in a blasted pit whose rubble lay in a pipe lane's space (#60002, #60003). So:
  //   - loose stuff - rubble, debris, loose soil and stone, ash, sand - lying in a line's or a network's space is his to dig as any
  //     other rubble is (PW.looseFree); a line's casing, stone, a plate, a building standing stay not his;
  //   - and where the step up is barred - a bore's roof over a plug that fills it - he digs on LEVEL at his own height, a cell a
  //     DIG_EVERY as before, LEVEL_MOST at most)
  if (PW.LOOSE_DIG === undefined) PW.LOOSE_DIG = true;
  const LEVEL_MOST = sci(160);
  // (what is LOOSE: rubble - a settled heap, SOLID by phase - debris, loose soil and stone, ash, sand; as a tank's blade has it)
  const LOOSE_OF = new Uint8Array(64);
  for (const id of [M.RUBBLE, M.DEBRIS, M.LOOSE_SOIL, M.LOOSE_STONE, M.ASH, M.SAND]) if (id !== undefined) LOOSE_OF[id] = 1;
  // (and up a pit's wall of loose stuff, LOOSE_MOST rows: a blasted pit by s7's side range was 75-100 rows deep, PIT_MOST about 50 at k2)
  const LOOSE_MOST = 8 * HEIGHT;
  // (the face he would dig up, `dir` of him: the first column within PIT_REACH whose ground stands over
  // his feet - higher than he scrambles: a face to dig; no higher, he walks out that way: none)
  function pitFace(world, t, dir) {
    const cx = Math.floor(t.x);
    for (let d = HALF; d <= PIT_REACH; d += 1) {
      const x = cx + dir * d;
      if (!blocks(world, x, t.y) && !blocks(world, x, t.y - 1)) continue;
      // (its top, and the row he would stand in on it - one over: his rise, as the scramble reckons it)
      let top = t.y;
      while (top > t.y - SCRAMBLE_HELP - 2 && blocks(world, x, top - 1)) top -= 1;
      return t.y - (top - 1) > SCRAMBLE_HELP ? d : 0;
    }
    return 0;
  }
  // THE ARMY AT THE LAKES (PW.LAKE_WAIT, on - the Checklist's go 12-24, board/ARMY-AT-THE-LAKES-PLAN-ps.md): s3 on b0239d7e, 137 of the
  // right's men walked out on a main bridge's half-laid deck, dropped off its end into the gap and stood on the lake bed under the deck,
  // noWay, to the end of the match. (1) An unfinished bridge's deck is no ground to his planner (see plan's readSeg): his way ends on the
  // bank, as the lake ruling has him wait for a bridge. (2) A man IN the water with no way - fallen in, or set down there - wades to the
  // nearer bank, crouched where a deck over him leaves no room standing, and up out of it; then plans again. flags=LAKE_WAIT:0 - as before
  if (PW.LAKE_WAIT === undefined) PW.LAKE_WAIT = true;
  const LAKE_OUT_WAIT = 2;      // s in the water with no way before he makes for a bank
  const LAKE_LOOK = sci(1600);  // cells either way he looks for dry ground
  const LAKE_OUT_FOR = 120;     // s he keeps at it at most
  function bankOf(world, t) {
    const y = Math.round(t.y), W = world.width;
    for (let d = HALF * 2; d <= LAKE_LOOK; d += 1) for (const s of [-1, 1]) {
      const x = Math.floor(t.x) + s * d;
      if (x < 2 || x > W - 3) continue;
      const gy = world.groundTop[x];
      if (gy > 0 && (PW.get(world, x, gy) & ID_MASK) !== M.WATER && (PW.get(world, x, gy - 1) & ID_MASK) !== M.WATER && gy <= y + HEIGHT) return { x: x + s * HALF * 2, dir: s };
    }
    return null;
  }
  function lakeOutStep(world, t, dt) {
    if (!t.lakeOut) {
      const b = bankOf(world, t);
      if (!b) { t.noWay.for = 0; return; }
      t.lakeOut = { x: b.x, dir: b.dir, for: 0, goalX: t.noWay.goalX };
      stats.lakeEscapes = (stats.lakeEscapes || 0) + 1;
    }
    const o = t.lakeOut;
    o.for += dt;
    const dry = !((t.deep || 0) > 0) && t.onGround;
    if (dry || o.for > LAKE_OUT_FOR || (t.x - o.x) * o.dir > 0) {
      t.lakeOut = null; t.crouch = false; t.walk = 0;
      if (dry) { stats.lakeOut = (stats.lakeOut || 0) + 1; t.noWay = null; if (Number.isFinite(o.goalX)) { const gx = Math.max(2, Math.min(world.width - 3, Math.round(o.goalX))); goTo(world, t, gx, world.groundTop[gx] - 1); } }
      else if (t.noWay) t.noWay.for = 0;
      return;
    }
    t.walk = o.dir; t.facing = o.dir;
    t.crouch = !clear(world, t.x + o.dir * HALF, t.y, HEIGHT);   // (under a low deck: crouched)
  }
  function startPitDig(world, t) {
    const goal = t.noWay.goalX ?? t.x, first = Math.sign(goal - t.x) || t.facing || 1;
    for (const dir of [first, -first]) {
      const d = pitFace(world, t, dir);
      if (!d) continue;
      t.pitDig = { dir, rows: 0, t: 0 };
      t.facing = dir; t.crouch = false;
      stats.pitDigs = (stats.pitDigs || 0) + 1;
      return true;
    }
    t.noWay.for = -PIT_AGAIN;
    pocketed(world, t);
    return false;
  }
  function pitDigStep(world, t, dt) {
    // (the column his body steps into next: his body is cx - HALF to cx + HALF - 1, so to the left the
    // one past cx - HALF - his own leftmost column read as the face's, never barred, and a man digging
    // west walked at the face for good, 28 of the right army on s11, round 2 at 1fd9dc1)
    const P = t.pitDig, h = heightOf(t), dir = P.dir, lead = Math.floor(t.x) + (dir > 0 ? HALF : -HALF - 1);
    // (to the face's foot first, on his feet - and no nearer it for PIT_WALK, it is given up)
    let atFace = false;
    for (let k = 0; k < h && !atFace; k += 1) if (blocks(world, lead, t.y - k)) atFace = true;
    if (!atFace && P.rows === 0) {
      if (P.x === undefined || Math.abs(t.x - P.x) > 0.5) { P.x = t.x; P.w = 0; }
      else if ((P.w += dt) > PIT_WALK) { t.pitDig = null; t.walk = 0; if (t.noWay) t.noWay.for = -PIT_AGAIN; stats.pitDigsStopped = (stats.pitDigsStopped || 0) + 1; return false; }
      t.walk = dir; return false;
    }
    t.walk = 0; t.vx = 0;
    // (out: the ground ahead at his feet's level open over his height and bearing him - the top)
    if (P.rows + (P.flat || 0) > 0 && !atFace && bears(world, t, t.x + dir, t.y)) { t.pitDig = null; t.noWay = null; stats.pitDugOut = (stats.pitDugOut || 0) + 1; return false; }
    P.t += dt;
    if (P.t < DIG_EVERY) return true;
    P.t = 0;
    const nx = t.x + dir, ny = t.y - 1;
    // (nothing of a building's or a plate's: what anyone owns is not his to dig - but what is broken: rubble
    // and debris, whoever's, and any cell of a ruin. A ruin's rubble walled men in for good, owned by the
    // fallen building: 25 right men in a pocket of a military command's rubble, 18 left men at a farmhouse's,
    // s7 round 3 at 71316f5. A line's casing and the plates' decks stay his not to dig)
    const broken = (xx, yy) => {
      const o = PW.getOwner(world, xx, yy);
      if (!(o > 0)) return true;
      const id = world.mat[yy * world.width + xx] & ID_MASK;
      if (o >= 50000) return PW.LOOSE_DIG !== false && LOOSE_OF[id] === 1 && !!PW.looseFree && PW.looseFree(world, xx, yy);
      if (id === M.RUBBLE || id === M.DEBRIS) return true;
      const b = world.buildings ? world.buildings[o - 1] : null;
      return !b || (!!b.ruined && !b.plate);
    };
    const ownedAt = (x, y) => { for (let yy = y - h + 1; yy <= y; yy += 1) for (let xx = Math.floor(x) - HALF; xx < Math.floor(x) + HALF; xx += 1) if (blocks(world, xx, yy) && !broken(xx, yy)) return true; return false; };
    const owned = ownedAt(nx, ny);
    // (W4: nothing left in his step to dig - off the face, no ground ahead to bear him - the dig is done: his walking takes him on. Kept
    // at it, he dug the open air and fell back each step, a dig that never ended - s3, pw-loose-dig's pit)
    if (PW.LOOSE_DIG !== false && !atFace) { let any = false; for (let yy = ny - h + 1; yy <= ny && !any; yy += 1) for (let xx = Math.floor(nx) - HALF; xx < Math.floor(nx) + HALF; xx += 1) if (blocks(world, xx, yy)) { any = true; break; } if (!any) { t.pitDig = null; t.noWay = null; stats.pitDigAir = (stats.pitDigAir || 0) + 1; return false; } }
    // (all loose, every cell he has cut and this one - he digs on up past PIT_MOST, to LOOSE_MOST)
    const most = PW.LOOSE_DIG !== false && !P.hard ? LOOSE_MOST : PIT_MOST;
    // (W4: the step up barred - he digs on level at his height; and in a bore - a tunnel's floor under him - level FIRST: a plug
    // across a road is dug through, not climbed to its roof and dug along under it)
    const inBore = PW.LOOSE_DIG !== false && P.rows === 0 && (PW.getFlags(world, Math.floor(t.x), t.y - 1) & PW.FLAG.TUNNEL) !== 0;
    if (PW.LOOSE_DIG !== false && (inBore || P.rows >= most || owned || !diggable(world, nx, ny, h)) && (P.flat || 0) < LEVEL_MOST && !ownedAt(nx, t.y) && diggable(world, nx, t.y, h)) {
      carve(world, t, nx, t.y, h, dir);
      t.x = nx; t.onGround = true; t.vy = 0; t.fallFrom = t.y;
      P.flat = (P.flat || 0) + 1;
      stats.pitDugLevel = (stats.pitDugLevel || 0) + 1;
      return true;
    }
    if (P.rows >= most || owned || !diggable(world, nx, ny, h)) { t.pitDig = null; if (t.noWay) t.noWay.for = -PIT_AGAIN; stats.pitDigsStopped = (stats.pitDigsStopped || 0) + 1; pocketed(world, t); return false; }
    if (!P.hard) for (let yy = ny - h + 1; yy <= ny && !P.hard; yy += 1) for (let xx = Math.floor(nx) - HALF; xx < Math.floor(nx) + HALF; xx += 1) { const id = world.mat[yy * world.width + xx] & ID_MASK; if (blocks(world, xx, yy) && !LOOSE_OF[id]) { P.hard = true; break; } }
    carve(world, t, nx, ny, h, dir);
    t.x = nx; t.y = ny; t.onGround = true; t.vy = 0; t.fallFrom = ny;
    P.rows += 1;
    stats.pitDug = (stats.pitDug || 0) + 1;
    return true;
  }
  // SHUT IN A POCKET: a man with no way out whose dig out of it fails POCKET_TRIES times running - the pocket
  // walled by what he may not dig (a line's casing, a ruin's steel and concrete, stone) - works himself out
  // to the nearest place within POCKET_REACH where he stands clear under open sky, as a man pinned under a
  // wreck is pulled out (see dig), a little hurt. 45-min round on the five-mountain world (dc08c0b), 12-19:
  // 77 left men in two cells of a ruined population building's steel ringed by its town's pipes, 15 rows
  // under the street (s11, minute 44); 71 right men in one cell inside a battle heap (s7 flags on, 37.5) -
  // every one 'no way', his dig refused or given up, for the rest of the match.
  const FEET_FOR = 1;           // s his feet stand in the solid before he stands up out of it (see stepOne)
  const POCKET_TRIES = 2, POCKET_REACH = sci(90), POCKET_SKY = 2 * HEIGHT;
  function pocketed(world, t) {
    t.pitFails = (t.pitFails || 0) + 1;
    if (t.pitFails < POCKET_TRIES) return false;
    const h = heightOf(t), cx = Math.floor(t.x);
    const sky = (x, y) => { for (let yy = y - h; yy > y - h - POCKET_SKY; yy -= 1) if (blocks(world, x, yy)) return false; return true; };
    // (every cell of each ring round him in turn, nearest ring first, its top row first: a few rays missed the
    // street's open edge 35 cells off and 12 up - s3's 114 left men under made ground in a ruined farm's band,
    // ps-pt18 at minute 45)
    const fits = (x, y) => y >= 2 && y < world.height - 2 && blocks(world, x, y + 1) && sky(x, y) && clear(world, x + 0.5, y, h) && bears(world, t, x + 0.5, y);
    for (let d = 1; d <= POCKET_REACH; d += 1) {
      for (let oy = -d; oy <= d; oy += 1) {
        const edge = Math.abs(oy) === d;
        for (let ox = -d; ox <= d; ox += edge ? 1 : 2 * d) {
          const nx = cx + ox, ny = t.y + oy;
          if (!fits(nx, ny)) continue;
          t.x = nx + 0.5; t.y = ny; t.onGround = true; t.fallFrom = ny; t.pitDig = null; t.noWay = null; t.route = null; t.pitFails = 0;
          hurt(world, t, rescueHurt(t, HP * 0.1), 'buried');
          stats.pocketFreed = (stats.pocketFreed || 0) + 1;
          return true;
        }
      }
    }
    t.pitFails = 0;
    return false;
  }
  const PINNED_FOR = 2;         // s shut in what he cannot dig before he works himself out from under it
  const PINNED_REACH = sci(40); // cells from where he was pinned he finds himself room, at most
  function diggable(world, x, y, h) {
    const cx = Math.floor(x);
    for (let yy = y - h + 1; yy <= y; yy += 1) for (let xx = cx - HALF; xx < cx + HALF; xx += 1) {
      if (xx < 1 || yy < 1 || xx >= world.width - 1 || yy >= world.height - 1) return false;
      if (blocks(world, xx, yy) && (hardness[world.mat[yy * world.width + xx] & ID_MASK] > DIG_HARD || lineAt(world, xx, yy, world.mat[yy * world.width + xx] & ID_MASK))) return false;
    }
    return true;
  }
  function carve(world, t, x, y, h, dir) {
    const cx = Math.floor(x), particles = world.particles, F = PW.PARTICLE;
    for (let yy = y - h + 1; yy <= y; yy += 1) for (let xx = cx - HALF; xx < cx + HALF; xx += 1) {
      if (!blocks(world, xx, yy)) continue;
      const m = world.mat[yy * world.width + xx];
      PW.set(world, xx, yy, M.AIR);
      // (thrown back behind it, a little up, to fall where it came from)
      if (particles && F && (PW.hash3(xx, yy, t.seed) & 3) === 0) particles.spawn(xx + 0.5, yy + 0.5, -dir * sc(30 + (PW.hash2(xx, yy) & 31)), -sc(20), m & 0xff, 0, F.LAND, 4);
    }
  }

  // ---- Finding the way ------------------------------------------------------------------------------------
  // Told to go somewhere, a trooper finds its way there by the same rules it moves by: over the
  // ground and along tunnels, stepping up and down their stairs and slopes, crouching under a low
  // roof, up and down ladders, off a ledge no higher than it drops unhurt, swimming across open water
  // when there is no dry way round - never through water over its head (a flooded tunnel is no way:
  // the user's design). The places it can stand - each column,
  // each floor in it - are searched outward from where it is, the nearest by its going first (a
  // cell's walk; crouched, more; a rung's climb), to the place under where it was told; then it goes
  // the way, a leg at a time - a walk, a climb - and if it is held up, looks for the way again.
  const PLAN_MARGIN = sci(160); // cells round both ends of the way the search looks over
  const PLAN_NODES = Math.round(300000 / (K * K));   // places it looks at, at most (an area: over k squared)
  const PLAN_SEG = 64;          // rows of a column the planner reads at a time, as its search comes near them (see plan)
  // (the cells all the ways planned in one tick read, at most, before the next asked waits for a tick with room - see goTo; the first
  // of a tick is planned whatever it costs. A plan reads about 17 ns a cell: some 6 ms a tick. Only an ORDER's way waits - goTo asked
  // with { defer }, as PW.units' order asks it; every other way is planned when asked, its cells counted all the same)
  const PLAN_TICK_CELLS = 350000;
  const PLAN_PENDING = Object.freeze({ pending: true });
  // (the tick's count starts over as the men's step begins - see step - not on world.tick: a suite stepping the men in its own
  // loop never moves it, and pw-tank's group, ordered at once, waited for good)
  let planCells = 0, planTickCells = 0;
  const SAFE_DROP = sci(40);    // cells it drops off a ledge unhurt (see FALL_SAFE)
  const FREE_CAP = sci(40);
  const SWIM_COST = 4;          // a cell's going in water deeper than its chest, against a walked one's 1
  const CREST = 0.55;           // of a mountain's height over the land's level: its open ground higher is no way (N124)
  const PLAN = { n: 0, free: null, foot: null, cost: null, prev: null, how: null, cols: 0, run: null, own: null, spans: null };
  const HOW = { WALK: 1, CROUCH: 2, UP: 3, DOWN: 4, PRONE: 5, JUMP: 6, SCRAMBLE: 7 };
  const JUMP_RISK = sci(20);    // cells' going a jump costs besides its width: a way round no longer, it takes
  // A scramble (the user's 12-14 ruling, A: men trapped in bombed ground's pits, round 2): standing at the
  // foot of a face it cannot step up, no higher than itself, it pulls itself up it and over its top - in
  // about SCRAMBLE_TIME, and the planner takes it as the going it could walk meanwhile. Taller faces
  // still want a ladder or a tunnel.
  // MEN PASS WRECKS (the user's question of 12-14, (A) - taken under the standing orders, vetoable: set
  // PW.WRECK_PASS = false): a burnt-out hull lying in a street - 11 rows at k2, over a man's height and
  // his scramble - he walks round in the street's depth, as he passes his own side's buildings; its
  // armour still stops rounds (PW.shots), so crouched behind it he is covered; tanks still shove it
  // (PW.tanks). A wreck was a wall to men: one in a street held a left army's men at s11's base plate
  if (PW.WRECK_PASS === undefined) PW.WRECK_PASS = true;
  const SCRAMBLE_UP = HEIGHT;   // rows of face it pulls itself up, at most: its own height (8 at k = 2, about 1.8 m)
  const SCRAMBLE_TIME = 1;      // s up its own height and over
  const SCRAMBLE_RATE = SCRAMBLE_UP / (0.75 * SCRAMBLE_TIME);   // rows/s it pulls itself up (the rest of the second over the top)
  // (and HELPED up - the user's 12-18 answer A, the Checklist: a battle's crater faces in stone, steep by design,
  // stood men for good a row over their scramble - a face up to SCRAMBLE_HELP, half as high again as itself,
  // with no other way, its mates giving it a leg up: at half the pace, the planner reckoning it three times
  // the going - a way round no longer taken it)
  const SCRAMBLE_HELP = Math.round(1.5 * SCRAMBLE_UP);
  // (crawling: a cell's going as the time it takes against walking's; and getting down to crawl and up
  // again, in walked cells, once, where it gets down)
  const CRAWL_COST = WALK / CRAWL, PRONE_COST = (PRONE_DOWN + PRONE_UP) * WALK;
  function plan(world, from, to) {
    const { mat, width: W, height: H } = world;
    const sx = Math.floor(from.x), sy = Math.round(from.y), gx = Math.floor(to.x);
    let gy = Math.round(to.y);
    // (told to a place on a high mountain's crest - no way, see CREST - it makes for the mountain's
    // tunnels under it: the box goes down to the land's level and past it, where they run)
    const L = world.layout, crestTop = (x) => {
      if (!L || !L.mountains || !Number.isFinite(L.baseY)) return Infinity;
      let top = Infinity;
      for (const m of L.mountains) if (!m.over && x >= m.x - m.half && x <= m.x + m.half) top = Math.min(top, L.baseY - CREST * m.height);
      return top;
    };
    const underCrest = Number.isFinite(crestTop(gx)) && world.groundTop[gx] < crestTop(gx);
    const x0 = Math.max(HALF + 1, Math.min(sx, gx) - PLAN_MARGIN), x1 = Math.min(W - HALF - 2, Math.max(sx, gx) + PLAN_MARGIN);
    const y0 = Math.max(FREE_CAP + 2, Math.min(sy, gy) - PLAN_MARGIN * 2);
    const y1 = Math.min(H - 3, Math.max(sy, gy, underCrest ? Math.round(L.baseY) : 0) + PLAN_MARGIN * 2);
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, n = bw * bh;
    // (cost in doubles: the heap's are, and a float's rounding would make a place look already done)
    if (PLAN.n < n) { PLAN.n = n; PLAN.free = new Uint8Array(n); PLAN.foot = new Uint8Array(n); PLAN.cost = new Float64Array(n); PLAN.prev = new Int32Array(n); PLAN.how = new Uint8Array(n); }
    const { free, foot, cost, prev, how } = PLAN;
    // (each cell of the box: how many cells are open straight up from it - itself too; and what it
    // is underfoot - something that bears a foot (1), a ladder (2), water (4))
    const LADDER = PW.FLAG.LADDER;
    // (what bars the side finding its way - not its own barricades, its own buildings' piers and fences,
    // as walking it goes through them: see blocks)
    const barricades = !!(world.barricades && world.barricades.length);
    // (read row by row, as the world lies in memory: down a column, each cell was a world's width
    // from the last, a fetch from memory a cell - the box was most of a plan's work, a third of a
    // match suite's time (pw-mil-exits' profile). Each column's open run, its spans and whether its
    // side goes through anything there kept a column each; the ladder flags read a chunk at a time.
    // The same box, cell for cell)
    // (#8, PS's 12-20 trace: the box read whole was the plan's cost - 22 ns a cell, a box up to 1.2 million cells for a search of 2300
    // places, 35-90 ms, the match step's spikes. Now a box is read in SEGMENTS - PLAN_SEG rows of one column - the first time the search
    // comes within reach of one: within PLAN_REACH columns of a place it looks from, PLAN_UP rows over it and PLAN_DOWN under. Each cell
    // as before, the same values cell for cell - a segment's open run read from FREE_CAP rows over it, as far as the run is counted - only
    // the segments it never comes near left unread)
    const SEGS = Math.ceil(bh / PLAN_SEG);
    if (PLAN.cols < bw) { PLAN.cols = bw; PLAN.span = new Array(bw); PLAN.spanAt = new Uint8Array(bw); }
    if ((PLAN.segN || 0) < bw * SEGS) { PLAN.segN = bw * SEGS; PLAN.segReady = new Uint8Array(bw * SEGS); }
    if ((PLAN.rowsN || 0) < SEGS) { PLAN.rowsN = SEGS; PLAN.segLo = new Int32Array(SEGS); PLAN.segHi = new Int32Array(SEGS); }
    const { span: colSpan, spanAt: colSpanAt, segReady, segLo, segHi } = PLAN;
    colSpanAt.fill(0, 0, bw); segReady.fill(0, 0, bw * SEGS); segLo.fill(1, 0, SEGS); segHi.fill(0, 0, SEGS);
    const flagChunks = world.flags, chunksX = world.chunksX, SH = PW.CHUNK_SHIFT, MASK = PW.CHUNK_MASK;
    // (and what it passes in the street as it walks - a built thing left in the middle, no wall to it and
    // no floor, a base's T-wall or fence not: see blocks. Planned as solid, a way could land on a built
    // top the man then fell through. Natural ground is never built: the owner looked up for the rest only)
    const built = PW.builtOn(), terrain = PW.mat.terrain, FENCE = PW.FLAG.FENCE, passWreck = PW.WRECK_PASS !== false;
    const RUBBLE_OF = PW.RUBBLE_OF, rubbleNot = (w, x, y) => { const rs = PW.rubbleSide(w, x, y); return !!rs && rs !== passing; };
    // (a supply line's shut bore, open air, bars him as solid does and bears him over it - see blocks
    // and bears. Planned as open, his way led west through a riser's bore he could not enter: 68 of
    // the right army stood at one riser all match, round 2 s3 at 1fd9dc1, 13668,899)
    const bores = world.boreBits || null;
    const legPass = PW.LAKE_WAIT !== false, BRIDGE_F = PW.FLAG.BRIDGE;   // (a bridge's legs passed - see blocks)
    // (THE ARMY AT THE LAKES, item 1: an UNFINISHED bridge's deck - its bridge record not built - is no ground (never stood on; still a
    // roof over what is under it): his way ends on the bank.
    // A man standing on such a deck already keeps it between him and its nearer end, to walk back off it)
    const unbuilt = PW.LAKE_WAIT !== false ? (world.bridgeWorks || []).filter((w) => w && !w.built && w.x1 >= x0 && w.x0 <= x1) : [];
    const deckCut = (x) => {
      for (const w of unbuilt) {
        if (x < w.x0 || x > w.x1) continue;
        if (sx >= w.x0 && sx <= w.x1 && Math.abs(sy - (w.y ?? sy)) <= HEIGHT) { const near = sx - w.x0 <= w.x1 - sx ? w.x0 : w.x1; if ((x - near) * (x - sx) <= 0) return false; }
        return true;
      }
      return false;
    };
    // (one segment of a column: its rows' open run - counted from FREE_CAP rows over it, the most a run is counted - and what each is underfoot)
    const readSeg = (c, s) => {
      const x = x0 + c;
      if (!colSpanAt[c]) { colSpanAt[c] = 1; colSpan[c] = spansAt(world, x); }
      const span = colSpan[c], mine = passing && (span || barricades), cut = unbuilt.length > 0 && deckCut(x);
      const ya = y0 + s * PLAN_SEG, yb = Math.min(y1, ya + PLAN_SEG - 1);
      let run = 0, ck = -1, chunk = null;
      for (let y = Math.max(y0 - FREE_CAP, ya - FREE_CAP); y <= yb; y += 1) {
        const row = y * W, m = mat[row + x], id = m & ID_MASK;
        const k = (y >> SH) * chunksX + (x >> SH);
        if (k !== ck) { ck = k; chunk = flagChunks[k]; }
        const fl = chunk ? chunk[((y & MASK) << SH) | x & MASK] : 0;
        const hard = phase[id] >= POWDER && !passable[id] && id !== M.PLATFORM;
        const solid = hard ? !(id === M.WRECK && passWreck) && !(mine && ownWay(world, x, y, m, span))
          && !(legPass && (id === M.PILLAR || id === M.WOOD) && (fl & BRIDGE_F))
          && !(built && terrain[id] !== 1 && !(fl & FENCE) && PW.builtPass(world, x, y, m))
          // (the enemy's or a neutral town's ruin he walks through, as blocks() lets him: read as ground here,
          // his way led over its rubble, he sank into it and stood in its hollows for good - s7's 100 right men
          // 'route, not moving' and 59 'no route' in a neutral town's fallen block at 14101,887, ps-pt18)
          && !(passing && RUBBLE_OF && RUBBLE_OF[id] && rubbleNot(world, x, y))
          : bores !== null && (bores[(row + x) >> 3] >> ((row + x) & 7) & 1) === 1;
        run = solid ? 0 : Math.min(FREE_CAP, run + 1);
        if (y < ya) continue;
        const i = (y - y0) * bw + c;
        free[i] = run;
        foot[i] = ((solid && !(cut && id === M.BRIDGE)) || id === M.PLATFORM ? 1 : 0) | (fl & LADDER ? 2 : 0) | (id === M.WATER ? 4 : 0);
      }
      segReady[s * bw + c] = 1;
      stats.planSegs = (stats.planSegs || 0) + 1; planCells += yb - Math.max(y0 - FREE_CAP, ya - FREE_CAP) + 1;
    };
    // (what a place's look reaches: its body, its room to lie, a scramble's top over it, the furthest jump and its landing, a drop
    // under it. Per segment row the stretch of columns read about the start is kept, so most looks cost a compare a row)
    const g = G(), jumpMost = Math.ceil(WALK * (JUMP + Math.sqrt(JUMP * JUMP + 2 * g * (SAFE_DROP + STEP_DOWN))) / g) + 2;
    const PLAN_REACH = Math.max(PRONE_HALF, 2 * HALF) + jumpMost + 3 * HALF + 4;
    const PLAN_UP = HEIGHT + SCRAMBLE_HELP + 4, PLAN_DOWN = 2 * SAFE_DROP + 2 * STEP_DOWN + 4;
    const readArea = (x, ya, yb) => {
      const lo = Math.max(0, x - PLAN_REACH - x0), hi = Math.min(bw - 1, x + PLAN_REACH - x0);
      const sa = Math.max(0, Math.floor((ya - y0) / PLAN_SEG)), sb = Math.min(SEGS - 1, Math.floor((yb - y0) / PLAN_SEG));
      for (let s = sa; s <= sb; s += 1) {
        if (lo >= segLo[s] && hi <= segHi[s]) continue;
        const base = s * bw;
        for (let c = lo; c <= hi; c += 1) if (!segReady[base + c]) readSeg(c, s);
        if (segLo[s] > segHi[s]) { segLo[s] = lo; segHi[s] = hi; } else if (lo <= segHi[s] + 1 && hi >= segLo[s] - 1) { segLo[s] = Math.min(segLo[s], lo); segHi[s] = Math.max(segHi[s], hi); }
      }
    };
    const readNear = (x, y) => readArea(x, y - PLAN_UP, y + PLAN_DOWN);
    readNear(sx, sy);
    // (about where it was told, the whole height: the goal looked for down from there, and under a crest to the box's floor)
    readArea(gx, y0, y1);
    const at = (x, y) => (y - y0) * bw + (x - x0);
    const inBox = (x, y) => x - HALF >= x0 && x + HALF - 1 <= x1 && y - HEIGHT >= y0 && y + 1 <= y1;
    const room = (x, y) => { let m = FREE_CAP; for (let xx = x - HALF, i = at(x - HALF, y); xx < x + HALF; xx += 1, i += 1) if (free[i] < m) m = free[i]; return m; };
    // In water it wades no deeper than its chest (N124, the user's: troopers do not swim across a
    // lake - a flooded tunnel is no way either, the user's design): where there is no dry way, the
    // nearest dry place is where it goes. Only a man in the water already - fallen in, washed in -
    // swims, his head kept over the surface (see move), to get out of it.
    // (its head out of the water standing there; and where it floats - its neck at the surface,
    // its head over it - water bears it)
    // (the neck the row under the head's: sci(3) + 1, not sci(4) - at k = 4 both would round to the
    // same row, and nothing would float)
    // (wading - the user's rule, 2026-12-06: slowed in water, never stopped by it - to its chest,
    // WADE_TO of its height: the rows of water it stands in at most; deeper, it would swim)
    const WADE = Math.floor(WADE_TO * HEIGHT);
    const headOut = (x, y) => !(foot[at(x, y - HEIGHT + uci(3))] & 4);
    const floatAt = (x, y) => (foot[at(x, y - HEIGHT + uci(3) + 1)] & 4) !== 0 && headOut(x, y);
    // (water there deeper than n rows; deeper than its chest - swimming)
    const deeper = (x, y, n) => (foot[at(x, y - n)] & 4) !== 0;
    const wet = (x, y) => deeper(x, y, WADE);
    const inWater = inBox(sx, sy) && wet(sx, sy);
    // (a cell's going wading, against a dry one's 1: the time it takes at its pace there - see move)
    const KNEE = Math.floor(KNEE_DEEP * HEIGHT), LIE_WET = Math.floor(0.2 * PRONE);
    const wading = (x, y) => {
      if (!(foot[at(x, y)] & 4)) return 1;
      let n = 1;
      while (n < WADE && (foot[at(x, y - n)] & 4)) n += 1;
      return 1 / (1 - WADE_SLOW * n / HEIGHT);
    };
    // (a ladder's top under any of its body bears it, as a foot on its top rung - see bears)
    const bearsAt = (x, y) => {
      for (let xx = x - HALF, i = at(x - HALF, y + 1); xx < x + HALF; xx += 1, i += 1) if ((foot[i] & 1) || ((foot[i] & 2) !== 0 && (foot[i - bw] & 2) === 0)) return true;
      return inWater && floatAt(x, y);
    };
    // (a landing on a ladder: floor - a platform, a grating, solid - under his feet in the shaft, the ladder going on under it)
    const landing = (x, y) => { for (let xx = x - HALF, i = at(x - HALF, y + 1); xx < x + HALF; xx += 1, i += 1) if (foot[i] & 1) return true; return false; };
    // Nor over a mountain (N124, the user's): the open ground of a high mountain's crest - higher over
    // the land's level than CREST of the mountain's height - is no way; under it its tunnels are, and
    // its buildings, and its lower flanks. (A man up there already - set down, blown up - walks off it.)
    const crest = new Uint8Array(bw);
    if (L && L.mountains && Number.isFinite(L.baseY)) {
      for (const m of L.mountains) {
        // (a side range crossed OVER THE TOP - the user's 12-18, turn 270: no tunnels in the side mountains,
        // a graded way over them, WGM's gen marking it m.over - bars no one: only the centre massif's crest)
        if (m.over) continue;
        const top = L.baseY - CREST * m.height;
        for (let x = Math.max(x0, Math.floor(m.x - m.half)); x <= Math.min(x1, Math.ceil(m.x + m.half)); x += 1) if (world.groundTop[x] < top) crest[x - x0] = 1;
      }
    }
    // (on it: anywhere over the ground there, or a little into it - standing on a slope, a man's feet
    // are on the ground beside his column; not in a tunnel)
    const onCrest = (x, y) => crest[x - x0] === 1 && y < world.groundTop[x] + sci(8) && !(PW.getFlags(world, x, y) & PW.FLAG.TUNNEL);
    const upThere = inBox(sx, sy) && onCrest(sx, sy);
    // (room to lie there: its middle PRONE high, and along the ground either side of it, over a bump of
    // PRONE_BUMP - as clear has it; not in the water)
    const lieRoom = (x, y) => {
      if (x - PRONE_HALF < x0 || x + PRONE_HALF - 1 > x1 || y - PRONE_BUMP < y0 || room(x, y) < PRONE || deeper(x, y, LIE_WET)) return false;
      for (let xx = x - PRONE_HALF, i = at(x - PRONE_HALF, y - PRONE_BUMP); xx < x + PRONE_HALF; xx += 1, i += 1) if ((xx < x - HALF || xx >= x + HALF) && free[i] < PRONE - PRONE_BUMP) return false;
      return true;
    };
    // (how tall it can stand there, 0 not at all - lying, where there is no room to crouch; wet - in
    // the water already - only standing, its head out of the water)
    const standH = (x, y) => {
      const r = room(x, y), h = r >= HEIGHT ? HEIGHT : r >= CROUCH ? CROUCH : r >= PRONE && lieRoom(x, y) ? PRONE : 0;
      if (!h || (!upThere && onCrest(x, y))) return 0;
      // (crouched or lying, not in water over its knees: it stands up in it - see wade)
      if (h < HEIGHT && deeper(x, y, KNEE)) return 0;
      return !wet(x, y) || (inWater && h === HEIGHT && headOut(x, y)) ? h : 0;
    };
    // (where it ends up let go at (x, y), h tall: on what bears it, or a drop no deeper than it takes unhurt)
    const landAt = (x, y, h) => {
      for (let k = 0; k <= SAFE_DROP; k += 1) {
        if (!inBox(x, y + k) || (k && room(x, y + k) < h)) return -1;
        if (bearsAt(x, y + k)) return y + k;
      }
      return -1;
    };
    if (!inBox(sx, sy)) return null;
    // (the place under where it was told: the first it can stand on going down from there)
    let goal = -1;
    // (at k > 1 it still looks +-3 columns either side, as at k = 1 - wider against its narrower body)
    for (let dy = -sci(12); dy <= sci(90) && goal < 0; dy += 1) for (const dx of [0, -1, 1, -2, 2, -3, 3]) {
      const x = gx + dx, y = gy + dy;
      if (inBox(x, y) && bearsAt(x, y) && standH(x, y)) { goal = at(x, y); break; }
    }
    // (on the crest: the first tunnel floor under it, going down - and the nearest it gets, should
    // there be no way into it, is measured from there)
    if (goal < 0 && underCrest) {
      for (let y = world.groundTop[gx] + sci(8); y < y1 && goal < 0; y += 1) for (const dx of [0, -1, 1, -2, 2, -3, 3]) {
        const x = gx + dx;
        if (inBox(x, y) && (PW.getFlags(world, x, y) & PW.FLAG.TUNNEL) && bearsAt(x, y) && standH(x, y)) { goal = at(x, y); gy = y; break; }
      }
    }
    cost.fill(Infinity, 0, n); how.fill(0, 0, n);
    const start = at(sx, sy);
    cost[start] = 0; prev[start] = -1;
    // (the open places, cheapest first: a binary heap of [cost, place])
    const heapC = [], heapI = [];
    const push = (c, i) => { let k = heapC.length; heapC.push(c); heapI.push(i); while (k) { const p = (k - 1) >> 1; if (heapC[p] <= c) break; heapC[k] = heapC[p]; heapI[k] = heapI[p]; k = p; } heapC[k] = c; heapI[k] = i; };
    const pop = () => {
      const top = heapI[0], c = heapC.pop(), i = heapI.pop(), m = heapC.length;
      if (m) { let k = 0; for (;;) { let s = 2 * k + 1; if (s >= m) break; if (s + 1 < m && heapC[s + 1] < heapC[s]) s += 1; if (heapC[s] >= c) break; heapC[k] = heapC[s]; heapI[k] = heapI[s]; k = s; } heapC[k] = c; heapI[k] = i; }
      return top;
    };
    const relax = (from, i, c, kind) => { if (c < cost[i]) { cost[i] = c; prev[i] = from; how[i] = kind; push(c, i); return true; } return false; };
    // Over a gap (the user's sinkholes, 2026-12-06): standing with its front over the last of the ground
    // - a hole ahead, nothing under it within a step down - it jumps to the far lip, ground again near its
    // level, no further than its reach from there (its run-up's pace and its jump, both less the water it
    // stands in - see move), the room over the gap for its body; it lands standing, its body past the
    // lip. (lip: the last column of the ground it takes off from; w: the gap's width in columns)
    // Up a face (see SCRAMBLE_UP): the face beside it higher than its step, its top - the lowest it can
    // stand on, its body's width in past the face, its body's room over it - no higher than itself; room
    // over its head where it stands to rise its height and that much more. (x: where it stands at the
    // foot; to: where it stands on the top)
    const scrambles = new Map();
    // (never up another side's wall: a base's T-wall or fence - FENCE, N89 - or a barricade, there to stop
    // him, lower than a man as they are; his own side's he passes as before. Scrambling, the enemy's men
    // went over a base's T-wall: pw-fences, WGM's gate 12-14)
    const walled = (x, y, dir, k) => {
      const fx = dir > 0 ? x + HALF : x - HALF - 1, bars = !!(world.barricades && world.barricades.length);
      for (let yy = y; yy > y - k; yy -= 1) {
        if (PW.getFlags(world, fx, yy) & PW.FLAG.FENCE) return true;
        if (bars && PW.barricadeAt(world, fx, yy, mat[yy * W + fx])) return true;
      }
      return false;
    };
    const scrambleFrom = (x, y, dir) => {
      if (!inBox(x + dir, y) || room(x + dir, y) >= HEIGHT) return null;
      for (let k = STEP_UP + 1; k <= SCRAMBLE_HELP; k += 1) {
        const ty = y - k, tx = x + dir * 2 * HALF;
        if (!inBox(tx, ty) || room(x, y) < HEIGHT + k) return null;
        let fits = bearsAt(tx, ty);
        for (let s = 1; s <= 2 * HALF && fits; s += 1) if (room(x + dir * s, ty) < HEIGHT) fits = false;
        if (fits) return walled(x, y, dir, k) ? null : { x: tx, y: ty, dir, fx: x, k };
      }
      return null;
    };
    const jumps = new Map();
    const jumpFrom = (x, y, dir) => {
      const lip = dir > 0 ? x + HALF - 1 : x - HALF, gap = lip + dir;
      if (!inBox(gap, y) || !(foot[at(lip, y + 1)] & 1)) return null;
      for (let k = 1; k <= STEP_DOWN + 1 && y + k <= y1; k += 1) if (foot[at(gap, y + k)] & 1) return null;
      let n = 0;
      while (n < WADE && (foot[at(x, y - n)] & 4)) n += 1;
      // (its reach landing `up` rows over where it takes off - lower, the further: how far it goes by the
      // time its arc comes down to that height; none higher than its arc)
      const f = 1 - WADE_SLOW * n / HEIGHT, vx = WALK * f, vy = JUMP * f, g = G();
      const reachTo = (up) => { const d = vy * vy - 2 * g * up; return d < 0 ? -1 : Math.floor(vx * (vy + Math.sqrt(d)) / g + 0.4); };
      const reach = reachTo(-STEP_DOWN);
      for (let c = gap, w = 0; w <= reach; c += dir, w += 1) {
        if (!inBox(c, y)) return null;
        let ly = -1;
        for (let yy = y - 1; yy <= y + STEP_DOWN && yy + 1 <= y1; yy += 1) if (foot[at(c, yy + 1)] & 1) { ly = yy; break; }
        // (over the gap, the room for its body; the far lip may stand a little higher than it takes off)
        if (ly < 0) { if (free[at(c, y)] < HEIGHT) return null; continue; }
        const span = reachTo(y - ly);
        if (w === 0 || w > span || free[at(c, ly)] < HEIGHT) return null;
        const jx = dir > 0 ? c + HALF : c - HALF + 1;
        if (!inBox(jx, ly)) return null;
        const land = landAt(jx, ly, HEIGHT);
        if (land < 0 || Math.abs(land - y) > STEP_DOWN || standH(jx, land) !== HEIGHT) return null;
        return { x: jx, y: land, dir, lip, w, reach: span };
      }
      return null;
    };
    push(0, start);
    // (the nearest it can get, should there be no way there - on dry feet, or if there is no dry place
    // it can get to, its ankles wet: it is not left wading. Dry first: a way ending at water too deep
    // to wade ends on its shore, not knee-deep in its shallows - there it waits for the bridge, the
    // planner's way over when it stands; waiting in the shallows, the men of s3's left army were walled
    // in by the bridge raised over them, a pier driven down at their backs, round 2 at 8b0fcd7)
    const tierOf = (x, y) => !(foot[at(x, y)] & 4) ? 0 : deeper(x, y, KNEE) ? 2 : 1;
    let best = start, bestD = Math.hypot(sx - gx, sy - gy), bestT = inBox(sx, sy) ? tierOf(sx, sy) : 0, seen = 0;
    while (heapC.length && seen < PLAN_NODES) {
      const c0 = heapC[0], i = pop();
      if (c0 > cost[i]) continue;
      seen += 1;
      if (i === goal) { best = i; break; }
      readNear(x0 + i % bw, y0 + ((i / bw) | 0));
      const x = x0 + i % bw, y = y0 + ((i / bw) | 0);
      const d = Math.hypot(x - gx, y - gy), tier = tierOf(x, y);
      if (tier < 2 && (tier < bestT || (tier === bestT && d < bestD))) { bestD = d; bestT = tier; best = i; }
      const hNow = standH(x, y) || CROUCH;
      // Along: a cell each way - standing if there is room, else crouched, else lying; up a step its
      // legs take (crawling, a lower one); then down to what bears it.
      for (const dir of [-1, 1]) {
        const nx = x + dir;
        if (!inBox(nx, y)) continue;
        let y2 = -1, h = 0;
        for (const hh of [HEIGHT, CROUCH, PRONE]) {
          const fits = (xx, yy) => (hh === PRONE ? lieRoom(xx, yy) : room(xx, yy) >= hh);
          if (fits(nx, y)) { y2 = y; h = hh; break; }
          for (let k = 1; k <= (hh === PRONE ? CRAWL_UP : STEP_UP); k += 1) if (inBox(nx, y - k) && fits(nx, y - k)) { y2 = y - k; h = hh; break; }
          if (y2 >= 0) break;
        }
        if (y2 < 0) continue;
        const land = landAt(nx, y2, h);
        if (land < 0 || !standH(nx, land)) continue;
        const lying = h === PRONE || hNow === PRONE, crouched = !lying && (h < HEIGHT || hNow < HEIGHT);
        const getDown = h === PRONE && hNow !== PRONE ? PRONE_COST : 0;
        relax(i, at(nx, land), c0 + (lying ? CRAWL_COST : crouched ? 2.2 : wet(nx, land) ? SWIM_COST : wading(nx, land)) + getDown + (land - y2 > STEP_DOWN ? sc(2) : 0), lying ? HOW.PRONE : crouched ? HOW.CROUCH : HOW.WALK);
      }
      // Over a gap, standing (see jumpFrom): its going the jump's width, and JUMP_RISK more.
      if (hNow === HEIGHT && !wet(x, y)) for (const dir of [-1, 1]) {
        const j = jumpFrom(x, y, dir);
        if (j && relax(i, at(j.x, j.y), c0 + j.w + 2 * HALF + JUMP_RISK, HOW.JUMP)) jumps.set(at(j.x, j.y), j);
      }
      // Up a face no higher than itself, standing: its going the cells it could walk in the time it takes.
      if (hNow === HEIGHT && !wet(x, y)) for (const dir of [-1, 1]) {
        const s = scrambleFrom(x, y, dir);
        if (s && relax(i, at(s.x, s.y), c0 + 2 * HALF + WALK * SCRAMBLE_TIME * (s.k > SCRAMBLE_UP && !ropeAt(world, s.fx + s.dir * HALF, s.y) ? 3 : 1), HOW.SCRAMBLE)) scrambles.set(at(s.x, s.y), s);
      }
      // Up a ladder from its foot, to where it stands at its top; down one, to what bears it at its
      // foot (not lying: there is room on a ladder to crouch at least).
      const xi = at(x, y);
      if (hNow >= CROUCH && (foot[xi] & 2)) {
        let y2 = y;
        // (and off it at a LANDING on the way - a floor across the shaft at a side passage's height, the ladder going on
        // through it: a base's gallery meeting its shaft mid-height, WGM's s11 outer base at 15030,587, had no way in
        // or out but the adit - the ladder had only its top and its foot)
        // (a shaft taller than the rows read about where it is looked from: each row the climb reaches read first - #8's segments)
        while ((readNear(x, y2 - 1), foot[at(x, y2)] & 2) && inBox(x, y2 - 1) && room(x, y2 - 1) >= hNow) { y2 -= 1; if (y2 < y && (foot[at(x, y2)] & 2) && (foot[at(x, y2 - 1)] & 2) && landing(x, y2) && standH(x, y2)) relax(i, at(x, y2), c0 + (y - y2) * 1.6, HOW.UP); }
        if (y2 < y && bearsAt(x, y2) && standH(x, y2)) relax(i, at(x, y2), c0 + (y - y2) * 1.6, HOW.UP);
      }
      if (hNow >= CROUCH && (foot[at(x, y + 1)] & 2)) {
        let y2 = y;
        while (inBox(x, y2 + 1) && (readNear(x, y2 + 1), foot[at(x, y2 + 1)] & 2) && room(x, y2 + 1) >= hNow) { y2 += 1; if ((foot[at(x, y2 + 1)] & 2) && landing(x, y2) && standH(x, y2)) relax(i, at(x, y2), c0 + (y2 - y) * 1.6, HOW.DOWN); }
        const land = y2 > y ? landAt(x, y2, hNow) : -1;
        if (land > y && standH(x, land)) relax(i, at(x, land), c0 + (land - y) * 1.6, HOW.DOWN);
      }
    }
    if (best === start) return { legs: [], reached: goal === start, seen, area: n };
    // The way back from where it gets to, then forward as legs: each run of walking one way (standing
    // or crouched) one leg, each climb one.
    const steps = [];
    for (let i = best; i !== start; i = prev[i]) steps.push(i);
    steps.reverse();
    const legs = [];
    let px = sx;
    for (const i of steps) {
      const x = x0 + i % bw, y = y0 + ((i / bw) | 0), k = how[i];
      if (k === HOW.UP || k === HOW.DOWN) legs.push({ mode: k === HOW.UP ? 'up' : 'down', x, y });
      else if (k === HOW.JUMP) { const j = jumps.get(i); legs.push({ mode: 'jump', x, y, dir: j.dir, lip: j.lip, w: j.w, reach: j.reach }); }
      else if (k === HOW.SCRAMBLE) { const s = scrambles.get(i); legs.push({ mode: 'scramble', x, y, dir: s.dir, fx: s.fx, k: s.k }); }
      else {
        const dir = Math.sign(x - px), prone = k === HOW.PRONE, crouch = prone || k === HOW.CROUCH, last = legs[legs.length - 1];
        if (last && last.mode === 'walk' && last.dir === dir && last.crouch === crouch && !!last.prone === prone) { last.x = x; last.y = y; } else legs.push({ mode: 'walk', x, y, dir, crouch, ...(prone ? { prone } : {}) });
      }
      px = x;
    }
    return { legs, reached: best === goal, seen, area: n };
  }
  // (sent on its way: the way found, or null when there is none)
  function goTo(world, t, x, y, opts) {
    if (!t || t.dead) return null;
    // (digging out of a pit: on with that till he is out - see PIT_DIG)
    if (t.pitDig) return null;
    // (inside a building - up a storey of it, the back grid's - the street's way-finding does not see
    // where he stands: sent anywhere off his storey, he goes out by its lift - see outByLift)
    if (t.inside && PW.BACK_GRID) { outByLift(world, t, x, y); return null; }
    // (the tick's planning spent: this man's way waits for a tick with room, his order kept - a pending answer, not 'no way'; he looks
    // for it himself in his step. A match's look re-ordering its army planned some 50 ways in one tick, 160-250 ms - the step's spikes,
    // #8, PS's 12-20 trace. Counted in cells read, not milliseconds: every run of a seed the same. Only asked so - an order's { defer }:
    // a way looked for anywhere else is wanted now - followed at once, a fall's way out, a suite's - and the gate's pw-troops pit,
    // pw-tank's group and pw-civilians' walkers went wrong waiting)
    if (opts && opts.defer && planTickCells >= PLAN_TICK_CELLS) { t.planWant = { x, y }; t.route = null; stats.planDeferred = (stats.planDeferred || 0) + 1; return PLAN_PENDING; }
    t.planWant = null;
    // (THE ARMY AT THE LAKES: standing on an UNFINISHED bridge's deck - no ground to his planner - he is sent back off it to its nearer
    // bank first: the furthest he could get toward a goal over the lake was where he stood, and there he stood. On the bank he plans again)
    if (PW.LAKE_WAIT !== false && t.onGround && (PW.get(world, Math.floor(t.x), Math.round(t.y) + 1) & ID_MASK) === M.BRIDGE) {
      const w = (world.bridgeWorks || []).find((b) => b && !b.built && t.x >= b.x0 && t.x <= b.x1);
      if (w) { const end = t.x - w.x0 <= w.x1 - t.x ? w.x0 - HALF * 4 : w.x1 + HALF * 4; if (Math.sign(end - t.x) !== Math.sign(x - t.x) || Math.abs(x - t.x) > Math.abs(end - t.x)) { x = Math.max(2, Math.min(world.width - 3, Math.round(end))); y = world.groundTop[x] - 1; stats.offDeck = (stats.offDeck || 0) + 1; } }
    }
    planCells = 0;
    // (the side whose way it is - and back to what it was after: in a man's step it is his own side, and set to null here the rest of
    // his step read a neutral town's rubble as solid. #8's deferred way, asked first thing in the step, made that every man with an order
    // waiting: inside a neutral ruin's heap the burial check saw its rubble over his head and killed him outright - s3's right army at
    // ruined b60, 6 to 653 deaths a match with the history, 12-21)
    const passWas = passing;
    passing = t.side || null;
    const p = plan(world, t, { x, y });
    passing = passWas;
    planTickCells += planCells;
    if (p) { stats.planArea = (stats.planArea || 0) + (p.area || 0); stats.planSeen = (stats.planSeen || 0) + (p.seen || 0); stats.plans = (stats.plans || 0) + 1; }
    // (no way there - none at all, or none past a step from where he stands: kept, for PIT_DIG)
    const none = !p || (!p.reached && (!p.legs.length || Math.abs(p.legs[p.legs.length - 1].x - t.x) < HALF * 3));
    if (none) { if (!t.noWay) t.noWay = { for: 0 }; t.noWay.goalX = x; } else t.noWay = null;
    if (!p) { t.route = null; return null; }
    t.route = { legs: p.legs, at: 0, goal: { x, y }, reached: p.reached, lastX: t.x, lastY: t.y, idle: 0, tries: 0, climbed: false };
    if (!t.goalWas || Math.abs(t.goalWas.x - x) > sc(40) || Math.abs(t.goalWas.y - y) > sc(40)) { t.goalWas = { x, y }; t.bestToGoal = undefined; }
    t.lost = false;
    return t.route;
  }
  // (off a lip: how far short of its reach, and the roll on misjudging it - see MISJUDGE_FROM; the same
  // for the same man at the same tick)
  const RUN_UP = Math.ceil(WALK * WALK / (2 * ACCEL)) + 1;   // cells back it takes to run at a lip from
  function jumpOff(world, t, w) {
    const ratio = w.w / Math.max(1, w.reach);
    const p = ratio > MISJUDGE_FROM ? MISJUDGE_MOST * Math.min(1, (ratio - MISJUDGE_FROM) / (1 - MISJUDGE_FROM)) : 0;
    t.jumpShort = (PW.hash3(t.seed, world.tick || 0, 0x6a) & 1023) / 1024 < p ? SHORT : 1;
    t.wantUp = 1;
    stats.jumps = (stats.jumps || 0) + 1;
    if (t.jumpShort < 1) stats.misjudged = (stats.misjudged || 0) + 1;
  }
  const REPLAN_IDLE = 2;        // s held up on a leg before it looks for the way again...
  const REPLAN_TRIES = 3;       // ...this many times, before it gives up
  function follow(world, t, dt) {
    const r = t.route, w = r.legs[r.at];
    if (!w) { t.route = null; t.walk = 0; t.wantUp = 0; t.arrived = true; return; }
    // (held up: no headway for a while - it looks for the way again from where it is; not while it
    // waits out a building coming down - see dodgeFall)
    // (his escape count clears only on HEADWAY - nearer his goal than he has been - not on any stir: a man re-trying a jump he cannot
    // make, back where he jumped from each time, moves every 2 s and was never counted held up - 56 of s7's right army at a stripped
    // shaft by their base, b620375 minute 20, WGM's trace)
    const toGoal = Math.abs(t.x - r.goal.x) + Math.abs(t.y - r.goal.y);
    if (t.bestToGoal === undefined || toGoal < t.bestToGoal - sc(4)) { t.bestToGoal = toGoal; t.pitFails = 0; }
    if (Math.abs(t.x - r.lastX) + Math.abs(t.y - r.lastY) > sc(1.5) || t.dodging) { r.lastX = t.x; r.lastY = t.y; r.idle = 0; }
    else if ((r.idle += dt) > REPLAN_IDLE) {
      const tries = r.tries + 1;
      // (held up for good on a way he was given - wedged in a heap's crack his way-finding reads as a walk, s7's
      // 43 right men at 14352,924 on wgm-b17 at minute 44, every one pressing on a walk leg, not moving: twice so,
      // he works himself out as from a pocket - see pocketed)
      if (tries > REPLAN_TRIES || !goTo(world, t, r.goal.x, r.goal.y)) { t.route = null; t.walk = 0; t.lost = true; pocketed(world, t); return; }
      if (t.route) t.route.tries = tries;
      return;
    }
    const cx = Math.floor(t.x);
    if (w.mode === 'walk') {
      // (a way to crawl: down on to the ground first; off it, up again - to its knee going quietly or
      // on a crouched leg, else to its feet)
      // (no room to yet - its leg done a little short of its end, the low roof's edge still over it, or
      // no room along the ground to lie: on that way a little more, crawling or crouched, till there is)
      if (w.prone && !t.prone) { if (t.proneT > 0 || lieDown(world, t)) t.walk = 0; else { t.crouch = true; t.walk = w.dir; } return; }
      if (!w.prone && (t.prone || t.proneT > 0)) {
        if (t.proneT > 0 || getUp(world, t, w.crouch || t.sneak ? 'crouch' : 'stand')) t.walk = 0; else t.walk = w.dir || t.facing;
        return;
      }
      // (its end reached: near its column - and in it, if its end is a step up or down from where he is,
      // the step taken only as he crosses into it - or past it. Done 0.8 short of a step up's column, a man
      // shut in a pocket of a fallen building's rubble was given his next leg on along the heap's top
      // from the pocket's floor six rows under it, and walked into its wall for good: 26 men at 5412,908,
      // s3 round 3 at 851a276, 12-15)
      const reached = (dx) => (Math.abs(dx) < 0.8 && (Math.floor(t.x) === w.x || Math.abs(t.y - w.y) <= 1)) || Math.sign(dx) !== w.dir;
      if (t.prone) { const dx = w.x + 0.5 - t.x; if (reached(dx)) { r.at += 1; if (!r.legs[r.at]) t.walk = 0; return; } t.walk = w.dir; return; }
      // (going quietly - see PW.units' order - it keeps crouched)
      if (w.crouch || (t.sneak && !(t.deep > KNEE_DEEP))) t.crouch = true;
      else if (t.crouch && clear(world, t.x, t.y, HEIGHT)) t.crouch = false;
      const dx = w.x + 0.5 - t.x;
      if (reached(dx)) { r.at += 1; if (!r.legs[r.at]) t.walk = 0; return; }
      // (its last leg: braking in time to stop at its end, not past it - at the nimbler pace it ran on
      // its stop's length past where it was told, off a lip it was to stand at the edge of)
      if (!r.legs[r.at + 1] && t.vx * w.dir > 0 && Math.abs(dx) <= (t.vx * t.vx) / (2 * BRAKE) + 0.3) { t.walk = 0; return; }
      t.walk = w.dir;
      return;
    }
    if (w.mode === 'jump') {
      // (over a gap: to its lip at its pace, standing; off it as its front passes the lip - first a
      // run-up, back a little and on, if it gets there too slow to make it; through the air to the far
      // side, and on. Fallen short into it, it looks for the way again from there - out of it)
      if (t.crouch && clear(world, t.x, t.y, HEIGHT)) t.crouch = false;
      const front = cx + (w.dir > 0 ? HALF - 1 : -HALF), past = w.dir > 0 ? front > w.lip : front < w.lip;
      if (!w.off) {
        if (w.back) { if ((w.lip - front) * w.dir >= RUN_UP) w.back = false; else { t.walk = -w.dir; return; } }
        if (past && t.onGround && !t.swim) {
          if (Math.abs(t.vx) < 0.85 * WALK * (1 - WADE_SLOW * (t.deep || 0)) || Math.sign(t.vx) !== w.dir) { w.back = true; t.walk = -w.dir; return; }
          w.off = true;
          jumpOff(world, t, w);
        }
        t.walk = w.dir;
        return;
      }
      if (t.swim || (t.onGround && t.y > w.y + STEP_DOWN + 1)) {
        stats.fellShort = (stats.fellShort || 0) + 1;
        if (!goTo(world, t, r.goal.x, r.goal.y)) { t.route = null; t.walk = 0; t.lost = true; }
        return;
      }
      const dx = w.x + 0.5 - t.x;
      if (t.onGround && (Math.abs(dx) < 0.8 || Math.sign(dx) !== w.dir)) { r.at += 1; if (!r.legs[r.at]) t.walk = 0; return; }
      t.walk = w.dir;
      return;
    }
    if (w.mode === 'scramble') {
      // (to the face's foot, then up it and over - see scrambleStep - and on)
      if (t.scramble) { t.walk = 0; return; }
      if (w.done) { r.at += 1; return; }
      const dx = w.fx + 0.5 - t.x;
      if (Math.abs(dx) > 0.8) { t.walk = Math.sign(dx); return; }
      t.walk = 0;
      if (!t.onGround || t.swim) return;
      t.vx = 0; t.crouch = false;
      t.scramble = { leg: w, lift: 0, t: 0 };
      stats.scrambles = (stats.scrambles || 0) + 1;
      return;
    }
    // (a climb: to the ladder, on to it, up or down it to its end)
    const up = w.mode === 'up';
    // (off at a landing on the way: his leg ends there, not at the ladder's end - he steps off on to it)
    if (t.climbing && (up ? t.y <= w.y : t.y >= w.y) && bears(world, t, t.x, t.y)) { t.climbing = false; t.wantUp = 0; t.lift = 0; r.climbed = false; r.at += 1; return; }
    if (t.climbing) { t.walk = 0; t.wantUp = up ? 1 : -1; r.climbed = true; return; }
    if (r.climbed) { r.climbed = false; r.at += 1; return; }
    const on = up ? ladderAt(world, cx, t.y) : ladderAt(world, cx, t.y + 1);
    if (on && t.onGround) { t.walk = 0; t.vx = 0; t.climbing = true; t.wantUp = up ? 1 : -1; t.crouch = false; return; }
    // (in the air over its head - come off a ledge above it at his pace: he drops on to its top rung, his
    // way on held, not carried on past it into the cut it goes down - the side roads' east cuts, the
    // ladder's head 7 to 10 rows under the slope's lip and a shelf a few cells wide: the first man out ran
    // off the lip at 26 cells/s, over the ladder, and fell the cut's depth - WGM's pw-mil-exits s7/s3/s11, 12-15)
    if (!up && !t.onGround && !t.swim && Math.abs(t.x - (w.x + 0.5)) <= HALF + 1) {
      const lx = Math.floor(w.x + 0.5);
      let below = false;
      for (let k = 1; k <= SAFE_DROP && !below; k += 1) { if (blocks(world, lx, t.y + k)) break; below = ladderAt(world, lx, t.y + k); }
      if (below) {
        const nx = t.x + Math.max(-0.5, Math.min(0.5, w.x + 0.5 - t.x));
        t.walk = 0; t.vx = 0;
        if (clear(world, nx, t.y, heightOf(t))) t.x = nx;
        return;
      }
    }
    t.walk = Math.sign(w.x + 0.5 - t.x) || 1;
  }
  // ---- The drill: hand-drilled dirt tunnels (N5) -----------------------------------------------------------
  // A trooper with a drill (a miner, or one who picked one up in the tunnels) drills its own way, any
  // of eight ways, through what the drill cuts - fast through soil and sand, slowly through stone, not
  // at all through bedrock, ore (the miners' seams), a core's bed or another side's lining - and
  // walks on into what it drilled: along or slanting, a bore it stands up in (DRILL_H); straight down
  // or up, a shaft as wide as a ladder, the ladder fixed in it as it goes. What it drills is a rough
  // dirt tunnel, its spoil thrown back behind it, a secret from the enemy (FLAG.BORE: they see a man
  // in it only close to - see PW.units); once it reaches the open - the surface, a cave - and its
  // side's tunnels both, it is taken into them, and lined in its turn like the rest.
  const DRILL_H = sci(28);      // cells: a bore a man walks upright in
  // (a shaft: a ladder's width - pw-settlements' ladder, 12 at k = 1 - and a cell either side; at
  // k = 4 a cell of k = 1 is under half a cell, none: the ladder fills the shaft - a cell's gap
  // beside it was a hole a man's body, 2 cells across, dropped into stepping off the ladder's top)
  const SHAFT_EDGE = Math.round(sc(1));
  const SHAFT_W = sci(12) + 2 * SHAFT_EDGE;
  const DRILL_FAST = sc(50.7), DRILL_K = 3.52;   // cells/s along, by what it cuts: about 21 (at k = 1) through soil (1.5 m/s), 4.3 through stone (0.3 m/s)
  const BORE_TONES = [[46, 37, 29], [38, 31, 24], [54, 43, 33]];
  const DIRS8 = [[1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0], [-1, 1], [0, 1], [1, 1]];
  // (nor a supply line: its casing, or the bore inside it - step H, the user's 2026-12-06: the deep
  // lines and their risers run through the rock a man drills, and a drill would cut them. What a
  // tunnel's dig crosses it keeps as its wall's conduit - see pw-tunnels' N37 - a drill stops at it)
  const lineAt = (world, x, y, id) => id === M.PIPE || (PW.getFlags(world, x, y) & (PW.FLAG.HOLLOW || 0)) !== 0;
  function cuts(world, t, x, y) {
    const id = world.mat[y * world.width + x] & ID_MASK;
    if (id === M.BEDROCK || id === M.CORE || id === M.ORE || id === M.FOUNDATION || lineAt(world, x, y, id)) return false;
    if (id === M.REINFORCED || id === M.LINING) {
      const net = PW.tunnels && PW.tunnels.networkOfOwner(world, PW.getOwner(world, x, y));
      return !!net && net.side === t.side;
    }
    return true;
  }
  // (which way of the eight it aims: at the spot clicked, or on ahead)
  function drillWay(t) {
    if (!t.aim) return [t.facing, 0];
    const a = Math.atan2(-(t.aim.y - (t.y - heightOf(t) / 2)), t.aim.x - t.x), k = ((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8;
    return DIRS8[k];
  }
  // F with the drill in hand: drill on the way it aims - or, drilling, stop.
  function drill(world, t, way) {
    if (!t || t.dead || !t.drill || t.prone || t.proneT > 0) return false;
    if (t.drilling && !way) { stopDrill(t); return false; }
    const [dx, dy] = way || drillWay(t);
    t.drilling = { dx, dy, bore: newBore(world, t) };
    t.route = null; t.drillT = 0;
    if (dx) t.facing = dx;
    stats.drilling = (stats.drilling || 0) + 1;
    return true;
  }
  function stopDrill(t) {
    if (!t.drilling) return;
    const b = t.drilling.bore;
    t.drilling = null; t.walk = 0; t.wantUp = 0;
    // (a bore that joined its side's tunnels while it was drilled is taken into them now it is done:
    // not before - their lining would be cast across the face it is still cutting)
    if (b && b.joined && !b.taken && current) takeIn(current, b);
  }
  function newBore(world, t) {
    const b = { side: t.side, cells: [], net: null, open: false, joined: false };
    (world.bores || (world.bores = [])).push(b);
    return b;
  }
  // The cells it must cut to go on a step: the bore's face.
  function face(world, t, d) {
    const cx = Math.floor(t.x), out = [];
    if (d.dx) {
      const nx = cx + d.dx, ny = t.y + d.dy;
      for (let y = ny - DRILL_H + 1; y <= ny; y += 1) for (let x = nx - HALF; x < nx + HALF; x += 1) if (blocks(world, x, y)) out.push(x, y);
    } else {
      // (down: the first row from its head down with anything in it to cut - a lip of the ground it
      // stands half on, the row under it, or, that cut, the next it is still dropping onto; up:
      // the first over its head. Nothing near enough, and it has drilled out into the open)
      const band = (row) => { for (let x = cx - (SHAFT_W >> 1); x < cx - (SHAFT_W >> 1) + SHAFT_W; x += 1) if (blocks(world, x, row)) out.push(x, row); return out.length > 0; };
      if (d.dy > 0) for (let row = t.y - heightOf(t) + 1; row < t.y + 1 + DRILL_H && row < world.height - 1 && !band(row); row += 1);
      else for (let row = t.y - heightOf(t); row > t.y - heightOf(t) - DRILL_H && row > 1 && !band(row); row -= 1);
    }
    return out;
  }
  function drillStep(world, t, dt) {
    const d = t.drilling;
    if (t.dead || t.buried || t.swim) { stopDrill(t); return; }
    // (up a shaft the drill in its hands cuts over its head: still climbing to the top of what it has
    // cut, it neither cuts on nor takes the shaft over it for the open)
    const climbing = !d.dx && d.dy < 0 && d.top !== undefined && t.y - heightOf(t) > d.top + uci(2);
    const f = climbing ? [] : face(world, t, d);
    // (what it cannot cut ends the drilling there; a shaft that has broken out into the open, too)
    for (let k = 0; k < f.length; k += 2) if (!cuts(world, t, f[k], f[k + 1])) { stopDrill(t); t.drillStopped = 'hard'; return; }
    if (!d.dx && !f.length && !climbing) { stopDrill(t); t.drillStopped = 'open'; return; }
    // (the drill cuts at its own pace, not the man's: what it cut while he stepped on into the last of
    // it counts - up to a cut's worth)
    if (f.length) {
      let h = 0;
      for (let k = 0; k < f.length; k += 2) h += hardness[world.mat[f[k + 1] * world.width + f[k]] & ID_MASK];
      h /= f.length / 2;
      d.period = 1 / (DRILL_FAST * Math.exp(-DRILL_K * h));
      t.drillT += dt;
      if (t.drillT >= d.period) { t.drillT -= d.period; carveBore(world, t, d, f); }
    } else t.drillT = Math.min(t.drillT + dt, d.period || 0);
    // (on into what it has drilled: walking along or slanting; up the shaft's ladder - going down,
    // it stands on the bottom of the shaft, and sinks with it)
    if (d.dx) { t.walk = d.dx; t.crouch = false; }
    else { t.walk = 0; t.vx = 0; if (d.dy < 0 && ladderAt(world, Math.floor(t.x), t.y)) { t.climbing = true; t.wantUp = 1; } }
  }
  function carveBore(world, t, d, f) {
    const particles = world.particles, F = PW.PARTICLE, b = d.bore, FLAGS = PW.FLAG.BORE | PW.FLAG.CARVED;
    for (let k = 0; k < f.length; k += 2) {
      const x = f[k], y = f[k + 1], m = world.mat[y * world.width + x];
      PW.set(world, x, y, M.AIR);
      PW.setLayer(world, 'deco', x, y, 0);
      PW.setFlag(world, x, y, FLAGS);
      const c = BORE_TONES[PW.hash3(x >> 1, y >> 1, 41) % 3];
      PW.setLayer(world, 'back', x, y, PW.abgr(c[0], c[1], c[2]));
      b.cells.push(y * world.width + x);
      // (its spoil thrown back behind it - or, sinking a shaft, hauled up out of it: thrown, it would
      // fall back in under its feet)
      if (particles && F && !(d.dy > 0 && !d.dx) && (PW.hash3(x, y, t.seed) & 7) === 0) particles.spawn(x + 0.5, y + 0.5, -(d.dx || t.facing) * sc(30 + (PW.hash2(x, y) & 31)), -sc(15), (PW.mat.breaksTo[m & ID_MASK] || m) & 0xff, 0, F.LAND, 4);
    }
    // (a shaft: the ladder fixed in it, as it goes - from its feet to the row it cut)
    if (!d.dx && d.dy < 0) d.top = Math.min(d.top ?? Infinity, f[1]);
    if (!d.dx && PW.settlementTools) {
      const cx = Math.floor(t.x), row = f[1];
      PW.settlementTools.ladder(world, cx - (SHAFT_W >> 1) + SHAFT_EDGE, Math.min(row, t.y), Math.max(row, t.y));
      if (d.dy > 0) t.climbing = false;
    }
    stats.drilled = (stats.drilled || 0) + f.length / 2;
    joinBore(world, b, f);
  }
  // (has the bore reached the open - the surface or a cave - and its side's tunnels? Then it is
  // theirs: taken into the network it meets, its cells to be lined in their turn - no secret now)
  function joinBore(world, b, f) {
    if (!PW.tunnels || b.joined) return;
    const W = world.width, T = PW.tunnels.state(world);
    for (let k = 0; k < f.length; k += 2) {
      const x = f[k], y = f[k + 1];
      for (const [ox, oy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + ox, ny = y + oy;
        if (nx < 1 || ny < 1 || nx >= W - 1 || ny >= world.height - 1) continue;
        const net = PW.tunnels.netAt(world, nx, ny);
        if (net) { const n = T.networks[net - 1]; if (n && n.side === b.side) b.net = n; continue; }
        if (!PW.mat.open[world.mat[ny * W + nx] & ID_MASK] || (PW.getFlags(world, nx, ny) & PW.FLAG.BORE)) continue;
        // (open air out of the ground - the sky over the surface - or a cave's)
        b.open = true;
      }
    }
    if (!b.net || !b.open) return;
    b.joined = true;
    stats.boresJoined = (stats.boresJoined || 0) + 1;
  }
  function takeIn(world, b) {
    b.taken = true;
    const W = world.width;
    // (one segment for the whole bore: a cell of it, carved already, claimed as a box)
    const i0 = b.cells[0], seg = PW.tunnels.digBox(world, b.net, i0 % W, (i0 / W) | 0, i0 % W, (i0 / W) | 0, { kind: 'drift' }).segment;
    for (const i of b.cells) {
      const x = i % W, y = (i / W) | 0;
      PW.setFlag(world, x, y, PW.FLAG.BORE, false);
      if (seg && PW.mat.open[world.mat[i] & ID_MASK]) PW.tunnels.claimCell(world, b.net, seg, x, y);
    }
    stats.boresTaken = (stats.boresTaken || 0) + 1;
  }
  // (in a hand-drilled dirt tunnel its side has not taken in yet: a secret)
  const inBore = (world, t) => (PW.getFlags(world, Math.floor(t.x), t.y - uci(4)) & PW.FLAG.BORE) !== 0;

  // ---- Picking up, the item bar -----------------------------------------------------------------------------
  // A trooper walking over a drill lying in the tunnels picks it up. Its items: its rifle, its
  // grenades, its drill (if it has one); keys 1 2 3 take one in hand, F uses it.
  function pickUp(world, t) {
    for (const p of world.pickups) {
      if (p.kind !== 'drill' || t.y < p.y || t.y > p.y + p.h + sci(2) || t.x < p.x - HALF || t.x > p.x + p.w + HALF) continue;
      if (PW.pickups && !PW.pickups.present(world, p)) continue;
      if (PW.pickups) PW.pickups.take(world, p);
      t.drill = 1;
      stats.pickedUp = (stats.pickedUp || 0) + 1;
      return true;
    }
    return false;
  }
  const SLOTS = ['rifle', 'grenade', 'drill'];
  function items(t) {
    return [{ slot: 'rifle', have: true, count: `${t.mag}/${t.ammo}`, busy: t.reload > 0 },
      { slot: 'grenade', have: t.grenades > 0, count: `${t.grenades}` },
      { slot: 'drill', have: !!t.drill, count: t.drilling ? 'ON' : t.drill ? '' : '-' }];
  }
  function select(t, slot) { if (slot === 'drill' && !t.drill) return false; if (slot === 'grenade' && t.grenades <= 0) return false; t.slot = slot; return true; }
  function use(world, t) {
    if (t.slot === 'grenade') return throwGrenade(world, t);
    if (t.slot === 'drill') return drill(world, t);
    return fire(world, t);
  }

  // ---- At work: a trooper working a panel (WGM's hack clock runs while it does) -----------------------------
  function work(t, panel) {
    if (!t || t.dead || t.buried || t.prone || t.proneT > 0) return false;
    t.working = { panel, at: 0 };
    t.route = null; t.walk = 0; stopDrill(t);
    if (panel && Number.isFinite(panel.x)) t.facing = Math.sign(panel.x - t.x) || t.facing;
    return true;
  }
  function workStep(world, t, dt) {
    // (it stops working when it moves - told to, or thrown - or is taken in hand to walk)
    if (t.walk || t.route || t.climbing || !t.onGround || Math.abs(t.vx) > sc(4)) { t.working = null; return; }
    t.working.at += dt;
  }

  // (under cover of the ground: its head under the surface over it - in a tunnel, a cave, a cellar)
  const underground = (world, t) => t.y - heightOf(t) > world.groundTop[Math.max(0, Math.min(world.width - 1, Math.floor(t.x)))] + sci(4);

  // ---- Struck, hurt, killed ----------------------------------------------------------------------------
  function hurt(world, t, amount, cause) {
    if (t.dead || !(amount > 0)) return;
    t.hp -= amount;
    t.hurtBy = cause;
    t.working = null;
    t.hitAt = world.tick || 0;
    if (t.hp <= 0) { t.hp = 0; t.dead = true; t.deadFor = 0; t.climbing = false; stats.killed += 1; if (held === t) held = null; if (t.riding) leaveLift(t, false); }
  }
  // A blast (PW.explode) throws the troopers in its reach - by how near and hard, less for the cover
  // between - and hurts them: one close to it is killed.
  function blast(world, cx, cy, r, power = 1) {
    const list = world.troops;
    if (!list || !list.length) return;
    for (const t of list) {
      if (t.dead) continue;
      const h = heightOf(t), half = halfOf(t), mx = Math.max(t.x - half, Math.min(t.x + half, cx)), my = Math.max(t.y - h + 1, Math.min(t.y, cy));
      const d = Math.hypot(mx - cx, my - cy), reach = r * 2 + sc(10);
      if (d >= reach) continue;
      const k = power * (1 - d / reach) - cover(world, cx, cy, mx, my);
      if (k <= 0) continue;
      const ux = (t.x - cx) / (Math.hypot(t.x - cx, t.y - h / 2 - cy) || 1);
      t.vx += ux * sc(260) * k; t.vy = Math.min(t.vy, -sc(140) * k);
      t.onGround = false; t.climbing = false; t.buried = false;
      stats.thrown += 1;
      hurt(world, t, 140 * k * k, 'blast');
    }
  }
  // (the blast strength lost between two points: what it passes through - see PW.tanks; a cell's
  // resistance times k, a cell k times as thick)
  function cover(world, x0, y0, x1, y1) {
    const { mat, width: W, height: H } = world, n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
    let lost = 0;
    for (let q = 1; q < n; q += 1) {
      const x = Math.floor(x0 + (x1 - x0) * q / n), y = Math.floor(y0 + (y1 - y0) * q / n);
      if (x >= 0 && y >= 0 && x < W && y < H) lost += blastResist[mat[y * W + x] & ID_MASK] * K;
    }
    return lost;
  }
  // (its body at world point (x, y): for what falls on it - see pw-fragments' glance)
  function touches(t, x, y) {
    if (t.dead) return 0;
    const h = heightOf(t), half = halfOf(t);
    return x >= t.x - half && x < t.x + half && y >= t.y - h + 1 && y < t.y + 1 ? 1 : 0;
  }
  // (struck by a falling piece: mass x speed into it, over what a man shrugs off - a lump off a
  // wall knocks him down, a slab kills him; mass an area of cells and speed a rate, both over k:
  // the blow over k cubed)
  const SHRUG = 4000 / (K * K * K), DENT = 300 / (K * K * K);
  // (its speed into him: his own taken off it - a felled crown a tank was shoving along at a jog
  // caught up a man jogging ahead of it the same way, and its whole speed killed him, the hangar
  // split at ?scale=1 seed 3)
  function struck(world, t, x, y, part, mass, vx, vy) {
    const rvx = vx - (t.vx || 0), rvy = vy - (t.vy || 0);
    const blow = mass * Math.hypot(rvx, rvy);
    t.vx += rvx * Math.min(1, mass / (400 / (K * K))) * 0.5;
    const dmg = Math.max(0, (blow - SHRUG) / DENT);
    if (dmg > 0) hurt(world, t, dmg, 'debris');
    return dmg;
  }
  // What a round meets of them: their bodies, crouched shorter, lying low and long (PW.shots' targets).
  const target = {
    hit(world, s, x0, y0, x1, y1) {
      const list = world.troops;
      if (!list || !list.length) return null;
      let best = null;
      for (const t of list) {
        // (nor a man of the shooter's side: a side's rounds pass its own men as they pass its own buildings
        // (the cover rule) - the user's 12-16, recommended answer: 19% of the rounds that struck men, s7 to
        // minute 20 at 2e80379, were a man's own side's, fired past him at the neutral guns and the enemy.
        // A blast still hurts all in it)
        if (t.dead || t === s.from || (s.side && t.side && s.side === t.side)) continue;
        // (THREE LAYERS: a round inside a building meets the men inside it, one in the street the men
        // in the street - see PW.shots' insideHit)
        if ((t.inside || 0) !== (s.inside || 0)) continue;
        const h = heightOf(t), half = halfOf(t);
        // (where the round's path this tick crosses its body's box: the slab test - at least a cell
        // across, as HALF is 1 at k = 4; at k = 1 the box as before)
        let f0 = 0, f1 = 1;
        for (const [p0, d, lo, hi] of [[x0, x1 - x0, Math.min(t.x - half + 1, t.x - 0.5), Math.max(t.x + half - 1, t.x + 0.5)], [y0, y1 - y0, t.y - h + 1, t.y + 1]]) {
          if (Math.abs(d) < 1e-9) { if (p0 < lo || p0 > hi) { f0 = 2; break; } continue; }
          let a = (lo - p0) / d, b = (hi - p0) / d;
          if (a > b) [a, b] = [b, a];
          f0 = Math.max(f0, a); f1 = Math.min(f1, b);
          if (f0 > f1) break;
        }
        if (f0 > f1 || f0 > 1) continue;
        if (!best || f0 < best.f) best = { f: f0, x: x0 + (x1 - x0) * f0, y: y0 + (y1 - y0) * f0, ref: t, part: 1 };
      }
      return best;
    },
    strike(world, t, s, x, y) {
      hurt(world, t, s.kind === 'cannon' && PW.CANNON_CAP ? 45 : DAMAGE[s.kind] ?? 34, s.kind);
      // (a little blood-dark spray, no more)
      const particles = world.particles, F = PW.PARTICLE;
      if (particles && F) for (let k = 0; k < 3; k += 1) particles.spawn(x, y, s.vx * 0.02 + (k - 1) * sc(10), -sc(10) - k * sc(6), 0, PW.abgr(96, 28, 24, 220), F.SMOKE | F.THIN, 0.4);
      return true;
    },
  };

  // ---- Firing -----------------------------------------------------------------------------------------
  // (its rifle's muzzle: at its chest, out in front of it - 17 cells over the ground it stands on,
  // 8 crouched (11 before the shorter crouch), at k = 1: a height, over k. Counted down from its top row in whole cells, at k = 4
  // it was most of a cell too high, and its rounds went over a bump as high as a man crouched
  // behind it, into him)
  // (lying: out past its head, 4 cells over the ground)
  function muzzle(t) {
    if (t.prone) return { x: t.x + t.facing * (PRONE_HALF + uci(2)), y: t.y + 1 - uc(4) };
    return { x: t.x + t.facing * (HALF + uci(3)), y: t.y + 1 - (t.crouch ? uc(8) : uc(17)) };
  }
  // (lying, what it can aim at: from PRONE_AIM_DOWN under level to PRONE_AIM_UP over it, its way -
  // over that it must kneel or stand; behind it, turn round)
  function inArc(t, x, y) {
    if (!t.prone) return true;
    const m = muzzle(t), dx = x - m.x;
    if (Math.sign(dx) && Math.sign(dx) !== t.facing) return false;
    const a = Math.atan2(m.y - y, Math.abs(dx) || 1);
    return a <= PRONE_AIM_UP && a >= -PRONE_AIM_DOWN;
  }
  function fire(world, t) {
    if (!t || t.dead || t.buried || t.climbing || t.scramble || t.aboard || t.reload > 0 || t.cooldown > 0 || t.proneT > 0 || t.turnT > 0 || !PW.shots) return null;
    if (t.mag <= 0) { reload(t); return null; }
    // (lying: aimed behind it, it turns round to it first - a round clicked for meanwhile kept, see click)
    if (t.prone && t.aim && !inArc(t, t.aim.x, t.aim.y)) { if (Math.sign(t.aim.x - t.x) === -t.facing) t.turnT = PRONE_TURN; return null; }
    const m = muzzle(t);
    let dx = t.facing, dy = 0;
    if (t.aim) { dx = t.aim.x - m.x; dy = t.aim.y - m.y; if (Math.sign(dx) && Math.sign(dx) !== t.facing) t.facing = Math.sign(dx); }
    // (the crosshair's bloom: each round opens it a little more, closing again as the gun settles - and flashes it)
    const bloom = t.bloom || 0;
    const shot = PW.shots.fire(world, { kind: 'bullet', x: m.x, y: m.y, dx, dy, side: t.side, from: t, spread: (t.prone ? PRONE_SPREAD : t.crouch ? 0.01 : 0.025) + bloom * 0.05 });
    t.bloom = Math.min(1, bloom + 0.22); t.flash = 1;
    t.mag -= 1; t.cooldown = ROF; t.firedAt = world.tick || 0;
    stats.fired += 1;
    if (PW.shots.report) PW.shots.report(world, m.x, m.y, Math.sign(dx) || t.facing, 0, 1);
    if (t.mag <= 0) reload(t);
    return shot;
  }
  function reload(t) { if (t.reload <= 0 && t.ammo > 0 && t.mag < MAG) t.reload = RELOAD; }
  // A grenade: thrown in an arc at the spot (or ahead), it bounces and rolls, and goes off on its fuse.
  function throwGrenade(world, t) {
    if (!t || t.dead || t.buried || t.grenades <= 0 || t.proneT > 0 || t.turnT > 0) return null;
    const m = muzzle(t), aim = t.aim || { x: t.x + t.facing * sc(120), y: t.y - sc(40) };
    // (lobbed at 45 degrees as hard as it takes to land there - from shoulder height, over the
    // ground it is thrown along - as hard as an arm throws at most; lying, PRONE_THROW of that)
    const most = t.prone ? THROW * Math.sqrt(PRONE_THROW) : THROW;
    const dx = aim.x - m.x, a = -Math.PI / 4, sp = Math.min(most, Math.sqrt(Math.max(sc(8), Math.abs(dx) - 0.6 * (aim.y - m.y)) * G()));
    const g = { x: m.x, y: m.y - uc(2), vx: Math.sign(dx || t.facing) * sp * Math.cos(a), vy: sp * Math.sin(a), fuse: FUSE, side: t.side, inside: t.inside || 0 };
    t.grenades -= 1; t.throwT = THROW_POSE;
    (world.grenades || (world.grenades = [])).push(g);
    return g;
  }
  function stepGrenades(world, dt) {
    const list = world.grenades;
    for (let q = list.length - 1; q >= 0; q -= 1) {
      const g = list[q];
      g.fuse -= dt;
      // (ignite: a fifth of what sets a room on fire - five grenades in a room light it; Q17)
      if (g.fuse <= 0) { list.splice(q, 1); if (PW.explode) PW.explode(world, world.particles, { x: g.x, y: g.y - 1, radius: sc(10), power: 0.8, ignite: 0.2 }); continue; }
      g.vy += G() * dt;
      // (thrown inside a building, it bounces off its walls and slabs till it is out of it by a hole -
      // see inside)
      inside = g.inside && world.backGrid ? world.backGrid : null;
      if (inside !== null && PW.getOwner(inside, Math.floor(g.x), Math.floor(g.y)) === 0 && !PW.getLayer(inside, 'back', Math.floor(g.x), Math.floor(g.y))) { g.inside = 0; inside = null; }
      const nx = g.x + g.vx * dt, ny = g.y + g.vy * dt;
      if (blocks(world, Math.floor(nx), Math.floor(g.y))) g.vx *= -0.4; else g.x = nx;
      // (it bounces low and rolls to a stop on the ground)
      if (blocks(world, Math.floor(g.x), Math.floor(ny))) { g.vy *= -0.3; g.vx *= 0.5; if (Math.abs(g.vy) < sc(20)) { g.vy = 0; g.vx *= Math.max(0, 1 - 8 * dt); } } else g.y = ny;
      inside = null;
    }
  }

  // ---- The step ------------------------------------------------------------------------------------------
  function step(world, dt) {
    if (PW.shots && PW.shots.addTarget && !target.added) { PW.shots.addTarget(target); target.added = true; }
    const list = world.troops;
    planTickCells = 0;   // (a new tick's planning - see PLAN_TICK_CELLS)
    // (warnings of buildings no longer coming down let go - see warn)
    if (world.fallZones && world.fallZones.length) world.fallZones = world.fallZones.filter((z) => z.until >= (world.tick || 0));
    ropesStep(world);
    if (list && list.length) {
      current = world;
      for (const t of list) {
        passing = t.side || null;
        inside = t.inside && world.backGrid ? world.backGrid : null;
        stepOne(world, t, dt);
        if (inside !== null) stepOut(world, inside, t);
        inside = null;
        // (the crosshair's bloom settles and its flash fades - see the mouse aim in pw-app)
        if (t.bloom) t.bloom = Math.max(0, t.bloom - dt * 0.9);
        if (t.flash) t.flash = Math.max(0, t.flash - dt * 6);
      }
      passing = null;
      for (let q = list.length - 1; q >= 0; q -= 1) if (list[q].dead && list[q].deadFor > CORPSE) list.splice(q, 1);
    }
    if (world.grenades && world.grenades.length) stepGrenades(world, dt);
  }

  // ---- Drawn -----------------------------------------------------------------------------------------------
  // The GIF's clips: walking and jumping; and PS's poses past them (the user's go, 2026-12-05 -
  // pw-unit-art's poses), crouched down on one knee and walking crouched as the user's GIF references
  // have it (the user's, 2026-12-06: in place of the GIF's own crouch) - going down on to its knee and
  // up from it, working at a panel kneeling; standing or kneeling still, a breath now and then;
  // its rifle up, aimed as it fires - level, up or down, the way it aims - its upper body rocked back
  // by each round; the rifle tipped for its reload, its magazine out and in, its handle worked; up a
  // ladder, its rifle slung, hand over hand; an arm over its head for a grenade; landing, its knees
  // giving. A dead one lies on its side. (Drawing only - what it does is the same.)
  const AIMED_FOR = 90;         // ticks it is drawn with its rifle up after a round
  const RECOIL_FOR = 4;         // ticks of each round's recoil
  const LANDING_FOR = 9;        // ticks its knees give, landed
  const KNEEL_FOR = 8;          // ticks going down on to its knee, or up from it
  const BREATHING = 54;         // ticks a breath, standing still
  const AIM_BAND = 0.35;        // radians off level its aim is drawn up or down past
  const drawn = new WeakMap();  // (what the drawing keeps of a man: when it last saw him off the ground)
  function frameOf(t, now) {
    const A = PW.unitArt;
    // (dead: the standing frame, drawn on its side - lying, as it lay)
    if (t.dead || t.buried) return t.prone ? ['prone', 0] : ['walk', 0];
    // (at a panel: down on one knee at it, working - its hands busy, the frame turning over)
    if (t.working) return ['kneelWork', Math.floor(t.working.at * 3) % A.frameCount('kneelWork')];
    // (aboard a tank: sat on its back deck, its legs over its side)
    if (t.aboard) return ['sit', 0];
    // (on a helicopter's rope: hand over hand, as up a face)
    if (t.slide) return ['climb', Math.floor((t.slide.s || 0) / 3) % Math.max(1, A.frameCount('climb'))];
    const d = drawn.get(t) || (drawn.set(t, { airAt: -1e9, crouch: t.crouch, crouchAt: -1e9 }), drawn.get(t));
    // (to its knee or off it - not up from the ground to its knee, the drop's frames that)
    if (d.crouch !== t.crouch) { d.crouch = t.crouch; d.crouchAt = t.proneT > 0 || now - (t.proneAt ?? -1e9) <= 2 ? -1e9 : now; }
    // (prone: getting down - the drop's frames in turn - and up, them the other way; lying, reloading,
    // firing, crawling, or at the ready with a breath)
    if (t.proneT > 0) {
      const n = A.frameCount('proneDown'), f = t.proneTo === 'prone' ? 1 - t.proneT / PRONE_DOWN : t.proneT / PRONE_UP;
      return ['proneDown', Math.max(0, Math.min(n - 1, Math.floor(f * n)))];
    }
    if (t.prone) {
      if (t.reload > 0) return ['proneReload', Math.min(A.frameCount('proneReload') - 1, Math.floor((1 - t.reload / RELOAD) * A.frameCount('proneReload')))];
      const since = now - (t.firedAt ?? -1e9);
      if (since >= 0 && since < AIMED_FOR && !(t.turnT > 0)) return ['proneFire', since < RECOIL_FOR ? 1 : 0];
      if (Math.abs(t.vx) > sc(1)) return ['proneCrawl', Math.floor(t.travel / uc(3)) % A.frameCount('proneCrawl')];
      return ['prone', Math.floor((now + (t.seed || 0) * 7) / BREATHING) % 2];
    }
    if (t.climbing || t.scramble) return ['climb', Math.floor(Math.max(0, t.y) / uci(3)) % A.frameCount('climb')];
    if (!t.onGround && !t.swim) { d.airAt = now; return ['jump', Math.min(A.frameCount('jump') - 1, Math.max(0, Math.floor((t.vy + JUMP) / (2 * JUMP) * A.frameCount('jump'))))]; }
    if (t.throwT > 0) return ['throw', t.throwT > THROW_POSE / 2 ? 0 : 1];
    if (t.reload > 0 && !t.swim) return [t.crouch ? 'crouchReload' : 'reload', Math.min(3, Math.floor((1 - t.reload / RELOAD) * 4))];
    const moving = Math.abs(t.vx) > sc(2);
    const since = now - (t.firedAt ?? -1e9);
    if (!moving && !t.swim && since >= 0 && since < AIMED_FOR) {
      // (its aim: from its muzzle to what it aims at - drawn level, up or down)
      const m = muzzle(t), a = t.aim ? Math.atan2(m.y - t.aim.y, Math.abs(t.aim.x - m.x) || 1) : 0;
      const band = a > AIM_BAND ? 1 : a < -AIM_BAND ? 2 : 0;
      return [t.crouch ? 'crouchFire' : 'fire', band * 2 + (since < RECOIL_FOR ? 1 : 0)];
    }
    if (!moving && now - d.airAt < LANDING_FOR) return ['crouch', 0];
    // (going down on to its knee, or up from it: the crouch's first two frames, down - or up - in turn)
    const since2 = now - d.crouchAt;
    if (!moving && since2 >= 0 && since2 < KNEEL_FOR) { const k = since2 < KNEEL_FOR / 2 ? 0 : 1; return ['crouch', t.crouch ? k : 1 - k]; }
    if (!moving) return [t.crouch ? 'crouchIdle' : 'idle', Math.floor((now + (t.seed || 0) * 7) / BREATHING) % 2];
    const clip = t.crouch ? 'crouchWalk' : 'walk';
    return [clip, Math.floor(t.travel / uc(5)) % A.frameCount(clip)];
  }
  function draw(renderer) {
    const world = renderer.world || current;
    const A = PW.unitArt;
    if (!world || !A) return;
    const list = world.troops;
    // (the ropes let down faces - see ropeAt: a line a cell wide from the lip to the foot, a stake at its top;
    // and one being let down - a man going up a face over his height with none there - from his hand)
    if (world.ropes && world.ropes.length) {
      const { ctx, camera } = renderer, z = camera.zoom, w1 = Math.max(1, Math.round(z));
      ctx.fillStyle = 'rgb(112,84,52)';
      for (const r of world.ropes) {
        if (!r.sim) ctx.fillRect(Math.round((r.x - r.dir - camera.x) * z), Math.round((r.top + 1 - camera.y) * z), w1, Math.max(1, Math.round((r.foot - r.top) * z)));
        ctx.fillRect(Math.round((r.x + r.dir - camera.x) * z), Math.round((r.top - uci(2) - camera.y) * z), Math.max(1, Math.round(z)), Math.max(1, Math.round((uci(2) + 1) * z)));
        ctx.fillRect(Math.round((Math.min(r.x - r.dir, r.x + r.dir) - camera.x) * z), Math.round((r.top - camera.y) * z), Math.round(3 * z), w1);
      }
    }
    if (list && list.length) {
      const { ctx, camera } = renderer, z = camera.zoom;
      const now = world.tick || 0;
      ctx.fillStyle = 'rgb(112,84,52)';
      for (const t of list) {
        const s = t.scramble;
        if (!s || t.dead || !s.leg || (s.leg.k || 0) <= SCRAMBLE_UP) continue;
        const fx = Math.floor(s.leg.fx) + s.leg.dir * HALF;
        if (ropeAt(world, fx, s.leg.y)) continue;
        ctx.fillRect(Math.round((fx - s.leg.dir - camera.x) * z), Math.round((t.y - heightOf(t) + uci(4) - camera.y) * z), Math.max(1, Math.round(z)), Math.max(1, Math.round((s.y0 - t.y + heightOf(t) - uci(4)) * z)));
      }
      for (const t of list) {
        if (t.buried && !t.dead) continue;
        if (t.heli && !t.slide && !t.dead) continue;   // (in a helicopter's cabin: out of sight)
        const [clip, frame] = frameOf(t, now), s = A.sprite(t.look || 'trooper', clip, frame, t.style);
        if (!s) continue;
        // (the sprite is drawn a GIF pixel a cell - right at k = 1; at k > 1 pw-unit-art is to
        // downsample it, the dead one's drawImage below too)
        if (!t.dead) {
          A.draw(renderer, s, t.x, t.y, t.facing);
          // (a round's flash at its muzzle, the recoil's tick)
          if ((clip === 'fire' || clip === 'crouchFire') && frame % 2 === 1 && A.flash) A.flash(renderer, s, t.x, t.y, t.facing);
          if (t.drilling || t.working) busy(renderer, t);
          continue;
        }
        // (dead: on its side, fading at the end - killed lying, as it lay)
        ctx.save();
        ctx.globalAlpha = t.deadFor > CORPSE - 3 ? Math.max(0, (CORPSE - t.deadFor) / 3) : 1;
        if (s.lying) { A.draw(renderer, s, t.x, t.y, t.facing); ctx.restore(); continue; }
        ctx.imageSmoothingEnabled = false;
        ctx.translate(Math.round((t.x - camera.x) * z), Math.round((t.y + 1 - camera.y) * z));
        ctx.rotate(-t.facing * Math.PI / 2);
        ctx.drawImage(s.canvas, -s.footX * z, -s.footY * z, s.width * z, s.height * z);
        ctx.restore();
      }
    }
    const gl = world.grenades;
    if (gl && gl.length) {
      const { ctx, camera } = renderer, z = camera.zoom;
      ctx.fillStyle = 'rgb(46,52,40)';
      for (const g of gl) ctx.fillRect(Math.round((g.x - uci(2) / 2 - camera.x) * z), Math.round((g.y - uci(2) / 2 - camera.y) * z), Math.max(1, uci(2) * z), Math.max(1, uci(2) * z));
    }
    if (held && !held.dead && (world.troops || []).includes(held)) itemBar(renderer, held);
  }
  // (busy hands: the drill's bit at the face it cuts, flickering grit; at a panel, its screen's light)
  function busy(renderer, t) {
    const { ctx, camera } = renderer, z = camera.zoom, flick = (PW.hash2(Math.floor(performance.now() / 70), t.seed) & 3);
    const px = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(Math.round((x - camera.x) * z), Math.round((y - camera.y) * z), Math.max(1, Math.round(w * z)), Math.max(1, Math.round(h * z))); };
    const hy = t.y - heightOf(t) + uci(11);
    if (t.drilling) {
      const d = t.drilling, bx = t.x + (d.dx ? d.dx * (HALF + 1) : 0), by = d.dx ? hy : d.dy > 0 ? t.y - uci(6) : t.y - heightOf(t) - 1;
      px(bx - 1, by - 1, uci(3), uci(2), 'rgb(222,168,38)');   // (its yellow body)
      px(bx + (d.dx || 0) * uci(3), by + (d.dx ? 0 : d.dy * uci(3)), 1, 1, 'rgb(190,196,204)');   // (the bit)
      if (flick) px(bx + (d.dx || 0) * uci(4) + (flick - 2), by + (d.dx ? flick - 2 : d.dy * uci(4)), 1, 1, 'rgb(150,124,90)');   // (grit)
    } else {
      px(t.x + t.facing * (HALF + 1), hy + uci(3), uci(2), uci(2), flick & 1 ? 'rgb(120,220,180)' : 'rgb(70,150,120)');
    }
  }
  // The item bar of the trooper in hand, at the foot of the view: its rifle (rounds in it and
  // carried), its grenades, its drill - the one in hand marked; pixels on the world's grid.
  const ICONS = {
    rifle: ['.......g....', 'GGGGGGGGGGGG', '.GGg.G......', '.G..........'],
    grenade: ['.gg.', 'GGGG', 'GgGG', '.GG.'],
    drill: ['.gGG........', 'G..GyyyyM...', 'G..GYYYYMssT', 'GGGGDDDDM...', '..GG........'],
  };
  const ICON_COLORS = { G: '#3a4030', g: '#5c6448', Y: '#dea826', y: '#f6ce62', D: '#a8761a', M: '#3e4046', s: '#bec4cc', T: '#747880' };
  function itemBar(renderer, t) {
    const { ctx, view } = renderer, dpr = view.dpr || 1, s = Math.max(2, Math.round(3 * dpr)), slotW = 18 * s, gap = 3 * s;
    const list = items(t), x0 = Math.round(view.width / 2 - (list.length * slotW + (list.length - 1) * gap) / 2), y0 = Math.round(view.height - slotW - 14 * s);
    ctx.save();
    ctx.font = `${Math.round(5 * s)}px Ithaca, Consolas, monospace`;
    ctx.textAlign = 'center';
    list.forEach((it, k) => {
      const x = x0 + k * (slotW + gap), on = t.slot === it.slot;
      ctx.fillStyle = on ? 'rgba(60,90,64,0.92)' : 'rgba(10,18,14,0.85)'; ctx.fillRect(x, y0, slotW, slotW);
      ctx.fillStyle = on ? '#c8b040' : '#3c5a40';
      ctx.fillRect(x, y0, slotW, s); ctx.fillRect(x, y0 + slotW - s, slotW, s); ctx.fillRect(x, y0, s, slotW); ctx.fillRect(x + slotW - s, y0, s, slotW);
      const icon = ICONS[it.slot], iw = icon[0].length, ih = icon.length, ix = x + Math.round((slotW - iw * s) / 2), iy = y0 + Math.round((slotW - ih * s) / 2) - s;
      ctx.globalAlpha = it.have ? 1 : 0.3;
      for (let r = 0; r < ih; r += 1) for (let c = 0; c < iw; c += 1) { const ch = icon[r][c]; if (ch === '.') continue; ctx.fillStyle = ICON_COLORS[ch]; ctx.fillRect(ix + c * s, iy + r * s, s, s); }
      ctx.globalAlpha = 1;
      ctx.fillStyle = it.busy ? '#ffc8b8' : '#e8f0d8';
      ctx.fillText(`${k + 1} ${it.count}`, x + slotW / 2, y0 + slotW + 6 * s);
    });
    ctx.restore();
  }
  const before = PW.drawUnitsHook;
  PW.drawUnitsHook = (renderer) => { if (before) before(renderer); draw(renderer); };

  // ---- By hand -------------------------------------------------------------------------------------------
  // A click on a trooper takes it in hand (again: lets it go); with one in hand, a click is where it
  // aims and throws; a click elsewhere drops a trooper on the ground under it (shift: another).
  let held = null, dropN = 0;
  const STYLES = ['modern', 'asian', 'gothic'];
  function tool(world, x, y, shift = false) {
    const list = world.troops || [];
    if (held && (held.dead || !list.includes(held))) held = null;
    const hit = list.find((t) => !t.dead && Math.abs(x - t.x) <= halfOf(t) + sc(2) && y >= t.y - heightOf(t) && y <= t.y + sc(2));
    if (hit) { held = hit === held ? null : hit; return held; }
    if (held && !shift) { click(world, x, y, 0); return held; }
    const gx = Math.round(x);
    if (gx < sci(8) || gx > world.width - sci(8)) return null;
    let gy = Math.max(1, Math.round(y));
    if (blocks(world, gx, gy)) { while (gy > 1 && blocks(world, gx, gy)) gy -= 1; } else gy = groundUnder(world, gx, gy);
    if (!clear(world, gx, gy, HEIGHT)) return null;
    let side = null, best = Infinity;
    for (const b of world.buildings || []) {
      const s = b.faction || b.side, bx = b.body ? (b.body.left + b.body.right) / 2 : b.x;
      if (s && Number.isFinite(bx) && Math.abs(bx - gx) < best) { best = Math.abs(bx - gx); side = s; }
    }
    held = create(world, { x: gx + 0.5, y: gy, side, style: STYLES[dropN++ % 3], facing: gx < world.width / 2 ? 1 : -1 });
    return held;
  }
  function hold(t) {
    if (held && held !== t) { release(); held.pull = 0; }
    held = t && !t.dead && t.kind === 'trooper' ? t : null;
    return held;
  }
  // The keys (N102, the user's controls - the key layer that hands them on is WGM's): A / D or the
  // arrows walk it while held - let go, it stands; Space, W or Up jumps (on a ladder, up it while
  // held); S or Down crouches or stands again (on a ladder, down it while held; crouched on a
  // platform, drops through); 1 2 3 take its rifle, a grenade, its drill in hand, F uses what it has
  // in hand, G throws a grenade, R reloads. Each key both ways: pressed (keydown) and let go (keyup).
  const LEFT = ['KeyA', 'ArrowLeft'], RIGHT = ['KeyD', 'ArrowRight'], UP = ['Space', 'KeyW', 'ArrowUp'], DOWN = ['KeyS', 'ArrowDown'], PRONE_KEY = ['KeyZ'];
  let dirs = [];   // (the walking keys held, the last pressed last: it walks the last one's way)
  const dirOf = () => { const d = dirs[dirs.length - 1]; return d === 'L' ? -1 : d === 'R' ? 1 : 0; };
  // (the keys all let go - the one in hand changed, the window lost the keys: it stands)
  function release() {
    if (held && dirs.length) held.walk = 0;
    if (held) { held.upHeld = false; if (held.climbing) held.wantUp = 0; }
    dirs = [];
  }
  function key(event) {
    if (!held || held.dead) return false;
    const t = held, world = current || (window.pwApp && window.pwApp.world), k = event.code, up = event.type === 'keyup';
    const dir = LEFT.includes(k) ? 'L' : RIGHT.includes(k) ? 'R' : null;
    if (dir) {
      dirs = dirs.filter((d) => d !== dir);
      // (taken in hand, it does as it is told, not where it was going)
      if (!up) { dirs.push(dir); t.route = null; stopDrill(t); t.climbing = false; t.wantUp = 0; }
      t.walk = dirOf();
      return true;
    }
    // (Z: down on to the ground, or up from it to its knee - the user's, 2026-12-06; lying, the jump key
    // stands it up, the crouch key to its knee)
    if (PRONE_KEY.includes(k)) {
      if (up || event.repeat) return true;
      t.route = null;
      if (t.prone) getUp(world, t, 'crouch'); else lieDown(world, t);
      return true;
    }
    if (UP.includes(k)) {
      if (up) { t.upHeld = false; if (t.climbing && t.wantUp > 0) t.wantUp = 0; return true; }
      if (t.prone || t.proneT > 0) { if (!event.repeat) { t.route = null; getUp(world, t, 'stand'); } return true; }
      if (!event.repeat && t.riding) { rideKey(world, t, 1); return true; }
      if (!event.repeat && PW.BACK_GRID && boardLift(world, t)) return true;
      if (!event.repeat) { t.route = null; stopDrill(t); t.upHeld = true; t.wantUp = 1; }
      return true;
    }
    if (DOWN.includes(k)) {
      if (up) { if (t.climbing && t.wantUp < 0) t.wantUp = 0; return true; }
      if (event.repeat) return true;
      t.route = null; stopDrill(t);
      if (t.riding) { rideKey(world, t, -1); return true; }
      if (t.prone || t.proneT > 0) { getUp(world, t, 'crouch'); return true; }
      // (on a ladder, down it; crouched on a platform, drop through; else crouch - or stand again)
      if (t.climbing || ladderAt(world, Math.floor(t.x), t.y + 1)) { t.climbing = true; t.wantUp = -1; }
      else if (t.crouch && isPlatform(world, Math.floor(t.x), t.y + 1)) t.dropping = true;
      else t.crouch = !t.crouch && clear(world, t.x, t.y, CROUCH) ? true : !clear(world, t.x, t.y, HEIGHT);
      return true;
    }
    if (up || event.repeat) return false;
    // (1 2 3: its rifle, a grenade, its drill in hand; F uses what it has in hand)
    if (k === 'Digit1' || k === 'Digit2' || k === 'Digit3') { select(t, SLOTS[+k[5] - 1]); return true; }
    if (k === 'KeyF') use(world, t);
    else if (k === 'KeyG') throwGrenade(world, t);
    else if (k === 'KeyR') reload(t);
    else return false;
    return true;
  }
  // The mouse (N102): a left click at a spot fires what it has in hand at it - its rifle, a grenade,
  // its drill the way of it; a right click is its other fire, a grenade thrown at it. (True when the
  // one in hand took it.)
  // (the user's, N102: a left click aims at the spot and fires there - its rifle, whatever it has in
  // hand; a right click is its other fire - a grenade, or, with none, its drill. A click while the
  // rifle is not ready - between rounds, loading, up a ladder - is not lost: its rounds go as soon as
  // it is, up to PULLS of them, within PULL_WAIT)
  function click(world, x, y, button = 0) {
    const t = held;
    if (!t || t.dead) return false;
    t.aim = { x, y };
    if (button === 2) { if (t.grenades > 0) throwGrenade(world, t); else if (t.drill) drill(world, t); return true; }
    t.pull = Math.min(PULLS, (t.pull || 0) + 1); t.pullT = PULL_WAIT;
    if (fire(world, t)) t.pull -= 1;
    return true;
  }
  // (driving it by code, as the keys do: walk -1 / 0 / +1)
  function walk(t, dir) { t.route = null; stopDrill(t); t.walk = Math.sign(dir); if (dir) { t.climbing = false; t.wantUp = 0; } }

  PW.troops = { create, step, draw, frameOf, walk, goTo, plan, underground, inBore, fire, throwGrenade, reload, drill, stopDrill, items, select, use, work, hurt, blast, touches, struck, target, tool, key, click, release, hold, held: () => held, stats, warn, warnZone, fallZone,
    clear, blocks, rideTo, HEIGHT, CROUCH, HALF, WALK, JUMP, STEP_UP, STEP_DOWN, FALL_SAFE, SAFE_DROP, HP, MAG, GRENADES, DIG_HARD, DRILL_H, SHAFT_W, UNITS,
    lieDown, getUp, canLie, inArc, muzzle, heightOf, halfOf, PRONE, PRONE_HALF, CRAWL, PRONE_DOWN, PRONE_UP, PRONE_TURN, PRONE_SPREAD, PRONE_AIM_UP, PRONE_AIM_DOWN,
    SWIM, WADE_SLOW, WADE_TO, KNEE_DEEP, board, dismount, SCRAMBLE_UP, SCRAMBLE_HELP };
})();
