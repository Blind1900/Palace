'use strict';
// Urban Defence pixel world core.
// One cell grid holds terrain, water, debris, roads and structures. One cell is one pixel of the
// trooper reference art (about 7 cm), and every system in the game draws on this same grid.
//
// Layers (all addressed by the same cell coordinates):
//   mat   - full Uint8Array, the physical material of every cell (bits 0-5 id, bits 6-7 variant).
//   paint - sparse per-chunk Uint32 colours (ABGR) for artwork on physical cells (buildings, roads,
//           tunnel linings, bridges). 0 means "use the material palette".
//   back  - sparse per-chunk colours drawn behind empty cells (building interiors, tunnel walls).
//   deco  - sparse per-chunk colours drawn in front of units (trees, grass, lamps, cables, defences).
(function () {
  const PW = window.PW = window.PW || {};

  // ---- Materials ---------------------------------------------------------------------------
  const ID_MASK = 63;
  const M = Object.freeze({
    AIR: 0, GRASS: 1, TOPSOIL: 2, SOIL: 3, CLAY: 4, GRAVEL: 5, STONE: 6, BEDROCK: 7, SAND: 8, ORE: 9,
    WATER: 10, LOOSE_SOIL: 11, LOOSE_STONE: 12, DEBRIS: 13,
    // Debris that came to rest on the ground and compacted into it (keeps its rubble colours).
    RUBBLE: 14,
    CONCRETE: 16, BRICK: 17, STEEL: 18, GLASS: 19, WOOD: 20, TILE: 21, MASONRY: 22, FOUNDATION: 23,
    ASPHALT: 24, ROADBED: 25, LINING: 26, BRIDGE: 27, PILLAR: 28, PIPE: 29, CORE: 30,
    // Stairs and stairwell floors: units stand on them from above but climb up through them.
    PLATFORM: 31,
    // Cover: boulders, stalagmites, barrels, crates, mine cars and sandbags. Units walk past them
    // (they stand at another depth) but they stop bullets, so troops duck behind them.
    COVER_ROCK: 32, COVER_WOOD: 33, COVER_METAL: 34, COVER_SAND: 35,
    // Reinforced concrete lining of a developed tunnel: another side cannot dig through it.
    REINFORCED: 36,
    // Made ground under towns, down to the supply lines: compacted fill (and pipe bedding), buried
    // concrete slabs, and brick courses. Ground like any other, dug and blasted by its hardness.
    FILL: 37, SLAB: 38, COURSE: 39,
    // Gases (variant bits = density 0-3) and the ash left by fire.
    SMOKE: 40, STEAM: 41, DUST: 42, ASH: 43,
    // A piece of a wrecked building that came to rest whole: part of the ground now (it can slide
    // and break loose), keeping the building's colours, until a town's builders clear it for HM.
    RUIN: 44,
    // The burnt-out hulk of a vehicle (N77), come to rest where it fell: part of the ground as a
    // building's ruin is, its own shape and burnt colours kept - but welded armour and steel, so it
    // holds together as it lies; only a blast breaks it, into scrap.
    WRECK: 45,
    // A lattice of thin members - a windmill's tower, a hopper bin's legs, a porch's posts: frame
    // that carries what stands on it (structural), but mostly air, so units walk, drive and leap
    // through it as they do past cover (passable) and rounds go between its members.
    LATTICE: 46,
    // ...and the same of timber - a porch's posts, a coop's legs: it burns as wood does.
    LATTICE_WOOD: 47,
    // A DMG root (the user's, 2026-11-30, PLAY.md 2026-12-02): the dead god machine's metal, grown from
    // a city's main core through the ground to the ore it harvests (pw-roots) - it lies in the ground
    // as a pipe does, black metal, Life crawling white along its casing (drawn: see pw-roots).
    ROOT: 48,
  });
  // Gases sit between air and liquids: anything heavier moves through them as through air.
  const PHASE = Object.freeze({ AIR: 0, GAS: 1, LIQUID: 2, POWDER: 3, SOLID: 4 });
  // Debris variants (bits 6-7 of a DEBRIS cell) pick the rubble palette.
  const DEBRIS_KIND = Object.freeze({ CONCRETE: 0, BRICK: 1, WOOD: 2, METAL: 3 });

  const phase = new Uint8Array(64);
  const structural = new Uint8Array(64);   // part of a building's load path
  const ground = new Uint8Array(64);       // counts as ground for footing
  const skyline = new Uint8Array(64);      // natural ground that ends the open sky (bridges and roof debris don't)
  const hardness = new Float32Array(64);   // 0 = no resistance to blasts, 1 = indestructible
  const breaksTo = new Uint8Array(64);     // cell byte left behind (or flung) when shattered
  const passable = new Uint8Array(64);     // units move through it (air, water, cover)
  const stopsShots = new Uint8Array(64);   // bullets and shells stop in it (glass lets them through)
  const terrain = new Uint8Array(64);      // natural ground and loose heaps: nothing is drawn over it
  const open = new Uint8Array(64);         // air or gas: free space other cells move into
  // Thermal properties. conduct: share of a temperature difference exchanged with a neighbour per
  // heat tick (15 Hz); ignite: °C at which it catches fire (0 = never); burn: seconds of fuel;
  // burnsTo: what is left (0 = keep, scorched); boil: °C at which it turns to steam.
  const conduct = new Float32Array(64).fill(0.06);
  const ignite = new Uint16Array(64), burnTime = new Float32Array(64), burnsTo = new Uint8Array(64);
  const palettes = new Array(64);
  const names = new Array(64).fill('');

  function abgr(r, g, b, a = 255) {
    return ((a & 255) << 24 | (b & 255) << 16 | (g & 255) << 8 | (r & 255)) >>> 0;
  }
  function unpack(color) {
    return [color & 255, color >>> 8 & 255, color >>> 16 & 255, color >>> 24 & 255];
  }
  function define(id, name, props, colors) {
    names[id] = name;
    phase[id] = props.phase ?? PHASE.SOLID;
    structural[id] = props.structural ? 1 : 0;
    ground[id] = props.ground ? 1 : 0;
    hardness[id] = props.hardness ?? 0.3;
    breaksTo[id] = props.breaksTo ?? 0;
    // Eight shades: index = variant * 2 + (hash & 1). Fewer colours repeat.
    const shades = new Uint32Array(8);
    for (let i = 0; i < 8; i += 1) {
      const c = colors[i % colors.length];
      shades[i] = abgr(c[0], c[1], c[2], c[3] ?? 255);
    }
    palettes[id] = shades;
  }
  const debris = (kind) => M.DEBRIS | kind << 6;

  // Natural colours follow the tunnel network lab (grass, soil, wavy brown rock, purple ore, blue water).
  define(M.AIR, 'air', { phase: PHASE.AIR, hardness: 0 }, [[0, 0, 0, 0]]);
  define(M.GRASS, 'grass', { ground: true, hardness: 0.15, breaksTo: M.LOOSE_SOIL },
    [[88, 124, 54], [64, 96, 42], [92, 128, 56], [70, 102, 45], [84, 120, 52], [60, 92, 40], [96, 132, 58], [66, 98, 43]]);
  // (dark humus-rich topsoil, a chernozem, clearly darker than the subsoil under it)
  define(M.TOPSOIL, 'topsoil', { ground: true, hardness: 0.2, breaksTo: M.LOOSE_SOIL },
    [[66, 50, 36], [59, 45, 33], [70, 53, 38], [62, 47, 34], [64, 49, 35], [57, 44, 32], [73, 56, 40], [61, 46, 33]]);
  define(M.SOIL, 'soil', { ground: true, hardness: 0.25, breaksTo: M.LOOSE_SOIL },
    [[92, 72, 48], [88, 69, 46], [95, 74, 50], [86, 67, 45], [93, 73, 49], [89, 70, 47], [97, 76, 51], [85, 66, 44]]);
  define(M.CLAY, 'clay', { ground: true, hardness: 0.35, breaksTo: M.LOOSE_SOIL },
    [[100, 70, 48], [95, 66, 45], [104, 73, 50], [92, 64, 44], [101, 71, 49], [96, 67, 46], [106, 75, 51], [93, 65, 45]]);
  define(M.GRAVEL, 'gravel', { ground: true, hardness: 0.4, breaksTo: M.LOOSE_STONE },
    [[104, 88, 66], [94, 79, 59], [110, 94, 71], [90, 76, 57], [106, 90, 68], [96, 81, 61], [114, 97, 74], [92, 78, 58]]);
  define(M.STONE, 'stone', { ground: true, hardness: 0.7, breaksTo: M.LOOSE_STONE },
    [[86, 76, 64], [82, 72, 61], [90, 80, 67], [78, 69, 58], [87, 77, 65], [83, 73, 62], [92, 82, 69], [79, 70, 59]]);
  define(M.BEDROCK, 'bedrock', { ground: true, hardness: 1 },
    [[42, 37, 33], [38, 34, 30], [46, 41, 36], [36, 32, 29]]);
  define(M.SAND, 'sand', { phase: PHASE.POWDER, ground: true, hardness: 0.1 },
    [[168, 146, 102], [156, 135, 94], [174, 152, 107], [150, 130, 91], [170, 148, 104], [160, 139, 97], [178, 156, 110], [154, 133, 93]]);
  // Ore uses three facet tones per variant; variant 3 holds the bright sparkles.
  define(M.ORE, 'ore', { ground: true, hardness: 0.6, breaksTo: M.LOOSE_STONE },
    [[192, 107, 252], [155, 86, 203], [155, 86, 203], [127, 71, 167], [192, 107, 252], [127, 71, 167], [240, 210, 255], [192, 107, 252]]);
  define(M.WATER, 'water', { phase: PHASE.LIQUID, hardness: 0 },
    [[52, 120, 200], [50, 116, 194], [54, 124, 204], [48, 112, 190]]);
  define(M.LOOSE_SOIL, 'loose soil', { phase: PHASE.POWDER, ground: true, hardness: 0.05 },
    [[110, 86, 58], [100, 78, 53], [116, 90, 61], [96, 75, 50], [112, 88, 59], [104, 81, 55], [120, 94, 63], [98, 76, 51]]);
  define(M.LOOSE_STONE, 'loose stone', { phase: PHASE.POWDER, ground: true, hardness: 0.1 },
    [[114, 104, 92], [100, 91, 80], [124, 113, 100], [94, 86, 76], [118, 108, 95], [106, 96, 85], [128, 117, 103], [97, 89, 78]]);
  // Rubble palettes by variant: concrete, brick, wood, metal/glass.
  define(M.DEBRIS, 'debris', { phase: PHASE.POWDER, ground: true, hardness: 0.05 },
    [[138, 136, 128], [116, 114, 108], [150, 92, 70], [128, 78, 60], [120, 88, 58], [98, 72, 48], [120, 134, 144], [94, 104, 112]]);
  define(M.CONCRETE, 'concrete', { structural: true, hardness: 0.45, breaksTo: debris(DEBRIS_KIND.CONCRETE) },
    [[150, 148, 140], [142, 140, 133], [158, 156, 147], [136, 134, 127]]);
  define(M.BRICK, 'brick', { structural: true, hardness: 0.4, breaksTo: debris(DEBRIS_KIND.BRICK) },
    [[146, 86, 64], [138, 80, 60], [154, 92, 68], [130, 76, 57]]);
  define(M.STEEL, 'steel', { structural: true, hardness: 0.6, breaksTo: debris(DEBRIS_KIND.METAL) },
    [[112, 120, 128], [104, 112, 120], [120, 128, 136], [98, 106, 114]]);
  // (its paint - a building's own - shows wood or steel as drawn; these show only on bare cells)
  define(M.LATTICE, 'lattice', { structural: true, hardness: 0.45, breaksTo: debris(DEBRIS_KIND.METAL) },
    [[104, 108, 114], [96, 100, 106], [112, 116, 122], [90, 94, 100]]);
  define(M.LATTICE_WOOD, 'timber lattice', { structural: true, hardness: 0.25, breaksTo: debris(DEBRIS_KIND.WOOD) },
    [[120, 82, 52], [112, 76, 48], [128, 88, 56], [104, 71, 45]]);
  define(M.GLASS, 'glass', { structural: true, hardness: 0.08, breaksTo: debris(DEBRIS_KIND.METAL) },
    [[96, 138, 160], [88, 128, 150], [104, 148, 170], [82, 120, 142]]);
  define(M.WOOD, 'wood', { structural: true, hardness: 0.25, breaksTo: debris(DEBRIS_KIND.WOOD) },
    [[120, 82, 52], [112, 76, 48], [128, 88, 56], [104, 71, 45]]);
  define(M.TILE, 'roof tile', { structural: true, hardness: 0.3, breaksTo: debris(DEBRIS_KIND.BRICK) },
    [[110, 70, 58], [102, 64, 54], [118, 76, 62], [96, 60, 51]]);
  define(M.MASONRY, 'masonry', { structural: true, hardness: 0.5, breaksTo: debris(DEBRIS_KIND.CONCRETE) },
    [[128, 122, 112], [120, 114, 105], [136, 130, 119], [114, 108, 100]]);
  define(M.FOUNDATION, 'foundation', { structural: true, ground: true, hardness: 0.75, breaksTo: debris(DEBRIS_KIND.CONCRETE) },
    [[104, 102, 96], [98, 96, 90], [110, 108, 101], [94, 92, 87]]);
  define(M.ASPHALT, 'asphalt', { ground: true, hardness: 0.5, breaksTo: M.LOOSE_STONE },
    [[58, 60, 62], [54, 56, 58], [62, 64, 66], [52, 53, 55]]);
  define(M.ROADBED, 'road bed', { ground: true, hardness: 0.45, breaksTo: M.LOOSE_STONE },
    [[104, 96, 84], [98, 90, 79], [110, 101, 88], [94, 86, 76]]);
  define(M.LINING, 'tunnel lining', { ground: true, hardness: 0.6, breaksTo: debris(DEBRIS_KIND.CONCRETE) },
    [[191, 123, 25], [180, 116, 24], [200, 130, 28], [172, 110, 22]]);
  define(M.BRIDGE, 'bridge steel', { structural: true, ground: true, hardness: 0.55, breaksTo: debris(DEBRIS_KIND.METAL) },
    [[96, 104, 112], [90, 98, 106], [102, 110, 118], [86, 93, 100]]);
  define(M.PILLAR, 'pillar', { structural: true, ground: true, hardness: 0.6, breaksTo: debris(DEBRIS_KIND.CONCRETE) },
    [[132, 130, 124], [126, 124, 118], [138, 136, 129], [120, 118, 113]]);
  define(M.PIPE, 'pipe', { ground: true, hardness: 0.5, breaksTo: debris(DEBRIS_KIND.METAL) },
    [[120, 124, 92], [112, 116, 86], [128, 132, 98], [106, 110, 82]]);
  define(M.ROOT, 'root', { ground: true, hardness: 0.5, breaksTo: debris(DEBRIS_KIND.METAL) },
    [[26, 26, 30], [20, 20, 24], [34, 34, 38], [16, 16, 20]]);
  define(M.CORE, 'core', { structural: true, hardness: 0.85, breaksTo: debris(DEBRIS_KIND.METAL) },
    [[255, 164, 20], [236, 148, 16], [255, 186, 60], [222, 136, 14]]);
  define(M.PLATFORM, 'platform', { structural: true, hardness: 0.4, breaksTo: debris(DEBRIS_KIND.CONCRETE) },
    [[120, 116, 108], [112, 108, 101], [128, 124, 115], [106, 102, 96]]);
  define(M.RUBBLE, 'rubble', { ground: true, hardness: 0.15, breaksTo: M.DEBRIS },
    [[124, 122, 115], [104, 102, 97], [135, 83, 63], [115, 70, 54], [108, 79, 52], [88, 65, 43], [108, 120, 130], [85, 94, 101]]);
  // Cover props carry their own paint; the palettes show through only on unpainted (damaged) cells.
  define(M.COVER_ROCK, 'cover rock', { hardness: 0.65, breaksTo: M.LOOSE_STONE },
    [[112, 104, 94], [96, 89, 80], [124, 116, 104], [88, 82, 74]]);
  define(M.COVER_WOOD, 'cover wood', { hardness: 0.25, breaksTo: debris(DEBRIS_KIND.WOOD) },
    [[132, 96, 60], [112, 80, 50], [146, 108, 68], [100, 72, 46]]);
  define(M.COVER_METAL, 'cover metal', { hardness: 0.45, breaksTo: debris(DEBRIS_KIND.METAL) },
    [[96, 84, 72], [80, 70, 60], [110, 98, 84], [72, 64, 56]]);
  define(M.COVER_SAND, 'sandbags', { hardness: 0.5, breaksTo: M.SAND },
    [[176, 158, 112], [150, 134, 94], [196, 178, 130], [140, 124, 88]]);
  define(M.REINFORCED, 'reinforced lining', { ground: true, hardness: 0.85, breaksTo: debris(DEBRIS_KIND.CONCRETE) },
    [[132, 134, 130], [124, 126, 122], [140, 142, 138], [118, 120, 116]]);
  define(M.FILL, 'made ground', { ground: true, hardness: 0.5, breaksTo: M.LOOSE_STONE },
    [[112, 104, 92], [104, 96, 85], [118, 110, 97], [98, 91, 81]]);
  define(M.SLAB, 'buried slab', { ground: true, hardness: 0.65, breaksTo: debris(DEBRIS_KIND.CONCRETE) },
    [[146, 144, 136], [138, 136, 129], [152, 150, 142], [132, 130, 124]]);
  define(M.COURSE, 'brick course', { ground: true, hardness: 0.55, breaksTo: debris(DEBRIS_KIND.BRICK) },
    [[124, 84, 66], [116, 78, 62], [130, 90, 70], [110, 74, 58]]);
  for (const id of [M.GRASS, M.TOPSOIL, M.SOIL, M.CLAY, M.GRAVEL, M.STONE, M.BEDROCK, M.SAND, M.ORE, M.WATER,
    M.LOOSE_SOIL, M.LOOSE_STONE, M.RUBBLE, M.ASPHALT, M.ROADBED, M.LINING, M.PIPE, M.ROOT, M.REINFORCED, M.FILL, M.SLAB, M.COURSE]) skyline[id] = 1;
  for (const id of [M.AIR, M.WATER, M.COVER_ROCK, M.COVER_WOOD, M.COVER_METAL, M.COVER_SAND, M.LATTICE, M.LATTICE_WOOD]) passable[id] = 1;
  // Gases: smoke from fires and blasts, steam from boiling water (it condenses back into water,
  // so water is never lost), dust thrown up by blasts and collapses. Ash is what fire leaves.
  // (smoke is a warm grey lighter than the night sky, so plumes read against it: thin wisps
  // pale, thick billows darker, as in the strike references - N128: its thickest near the war
  // photos' billows at their darkest; dust their khaki)
  define(M.SMOKE, 'smoke', { phase: PHASE.GAS, hardness: 0 },
    [[134, 128, 122], [124, 118, 113], [114, 108, 103], [106, 101, 97], [96, 91, 88], [86, 82, 79], [72, 68, 66], [60, 57, 55]]);
  define(M.STEAM, 'steam', { phase: PHASE.GAS, hardness: 0 }, [[220, 228, 234], [210, 220, 228], [228, 234, 238], [214, 222, 230]]);
  define(M.DUST, 'dust', { phase: PHASE.GAS, hardness: 0 }, [[128, 112, 88], [117, 104, 82], [134, 119, 94], [122, 107, 85]]);
  define(M.ASH, 'ash', { phase: PHASE.POWDER, ground: true, hardness: 0.03 },
    [[96, 94, 90], [82, 80, 77], [108, 106, 101], [74, 72, 70], [100, 98, 93], [88, 86, 82], [70, 68, 66], [92, 90, 86]]);
  skyline[M.ASH] = 1; terrain[M.ASH] = 1;
  define(M.RUIN, 'ruin', { ground: true, hardness: 0.35, breaksTo: M.DEBRIS },
    [[128, 126, 120], [112, 110, 105], [140, 132, 122], [104, 98, 92], [120, 114, 106], [96, 92, 88], [134, 128, 118], [108, 104, 98]]);
  skyline[M.RUIN] = 1; terrain[M.RUIN] = 1;
  define(M.WRECK, 'wreck', { ground: true, hardness: 0.7, breaksTo: debris(DEBRIS_KIND.METAL) },
    [[62, 56, 50], [48, 44, 40], [74, 62, 52], [40, 37, 34], [88, 58, 38], [56, 50, 45], [66, 60, 54], [44, 40, 36]]);
  skyline[M.WRECK] = 1; terrain[M.WRECK] = 1;
  for (const id of [M.SMOKE, M.STEAM, M.DUST]) passable[id] = 1;
  open[M.AIR] = 1; open[M.SMOKE] = 1; open[M.STEAM] = 1; open[M.DUST] = 1;
  // (daylight passes through what is open, and through water)
  const passesLight = new Uint8Array(64);
  for (let id = 0; id < 64; id += 1) passesLight[id] = open[id] || id === M.WATER ? 1 : 0;
  for (let id = 1; id < 64; id += 1) if (names[id] && phase[id] >= PHASE.POWDER && id !== M.GLASS && id !== M.LATTICE && id !== M.LATTICE_WOOD) stopsShots[id] = 1;
  // Thermal table (temperatures in °C, ambient 20).
  const thermal = (ids, props) => { for (const id of ids) {
    if (props.conduct !== undefined) conduct[id] = props.conduct;
    if (props.ignite) { ignite[id] = props.ignite; burnTime[id] = props.burn; burnsTo[id] = props.to ?? 0; }
  } };
  thermal([M.AIR, M.SMOKE, M.STEAM, M.DUST], { conduct: 0.22 });
  thermal([M.WATER], { conduct: 0.14 });
  thermal([M.STEEL, M.BRIDGE, M.PIPE, M.ROOT, M.COVER_METAL, M.CORE, M.WRECK, M.LATTICE], { conduct: 0.24 });
  thermal([M.CONCRETE, M.MASONRY, M.FOUNDATION, M.PILLAR, M.REINFORCED, M.LINING, M.BRICK, M.TILE, M.PLATFORM, M.GLASS], { conduct: 0.08 });
  thermal([M.GRASS], { conduct: 0.05, ignite: 260, burn: 3, to: M.TOPSOIL });
  thermal([M.WOOD, M.LATTICE_WOOD], { conduct: 0.04, ignite: 380, burn: 40, to: M.ASH });
  thermal([M.COVER_WOOD], { conduct: 0.04, ignite: 320, burn: 25, to: M.ASH });
  thermal([M.COVER_SAND], { conduct: 0.04 });
  for (const id of [M.GRASS, M.TOPSOIL, M.SOIL, M.CLAY, M.GRAVEL, M.STONE, M.BEDROCK, M.SAND, M.ORE,
    M.LOOSE_SOIL, M.LOOSE_STONE, M.DEBRIS, M.RUBBLE, M.FILL, M.SLAB, M.COURSE]) terrain[id] = 1;
  thermal([M.SLAB, M.COURSE], { conduct: 0.08 });

  // ---- Element physics (after The Powder Toy's element model; our own code and numbers) ----------
  // weight: what sinks through what (heavier displaces lighter: debris sinks through water, smoke
  //   rises through air). blastResist: blast strength lost per cell of it the blast passes through,
  //   so rock shields what lies behind it and a blast in a mountain chips a small hole where in
  //   soil it blows out a wide crater. cohesion: how many cells ground of it holds out over a void
  //   before it breaks loose (an overhang of soil drops at once; stone spans a cave mouth).
  // advection: how much of the wind's (or a blast wave's) speed a cell of it takes on - smoke and
  //   steam go with the air, dust and ash drift, sand and grit barely stir, solids not at all.
  // shake: how readily vibration (a blast, an avalanche, a collapse, felt from a distance) sets it
  //   moving - dry sand and ash run at the slightest shaking, loose rubble settles, a heap slumps,
  //   bare soil ravels on a steep face, rock and buildings stand (glass cracks).
  // How things move (every moving cell, in the grid or flying, goes by these):
  // slide: the chance a resting grain runs off a slope each tick (dry sand always, building
  //   rubble often, so its heaps are rough). repose: the steepest slope a heap of it stands at,
  //   as [rise, run] in cells - its angle of repose, as measured for the dry stuff: sand 2 in 3
  //   (34 degrees), earth and ash 3 in 4 (37), broken stone 5 in 6 (40), rubble 3 in 4 (37). A
  //   grain on a steeper slope runs off it - in the grid, or landing, or rolling where it lands
  //   (see pw-sim's stepPowder, pw-particles). settlesTo: what loose stuff
  //   resting on natural ground for a while packs down into. buoyancy: how fast a gas rises (cells
  //   per tick, as a chance; below zero it sinks). fade: the chance a gas thins each tick.
  //   Heavier sinks through lighter: grains sink through water unless lighter than it (ash floats),
  //   a gas rises through water and through a heavier gas. Anything with a long way to fall flies
  //   (gravity, drag and the wind, as the table says), and lands back in the grid.
  const weight = new Uint8Array(64), blastResist = new Float32Array(64), cohesion = new Float32Array(64);   // (cohesion a length: over the scale - see PW.SCALE)
  const advection = new Float32Array(64), shake = new Float32Array(64);
  const slide = new Float32Array(64), settlesTo = new Int16Array(64).fill(-1);
  const reposeRise = new Uint8Array(64).fill(1), reposeRun = new Uint8Array(64).fill(1);
  const buoyancy = new Float32Array(64), fade = new Float32Array(64);
  const physics = (ids, props) => { for (const id of ids) {
    if (props.weight !== undefined) weight[id] = props.weight;
    if (props.resist !== undefined) blastResist[id] = props.resist;
    if (props.cohesion !== undefined) cohesion[id] = props.cohesion;
    if (props.advection !== undefined) advection[id] = props.advection;
    if (props.shake !== undefined) shake[id] = props.shake;
    if (props.slide !== undefined) slide[id] = props.slide;
    if (props.repose !== undefined) { reposeRise[id] = props.repose[0]; reposeRun[id] = props.repose[1]; }
    if (props.settlesTo !== undefined) settlesTo[id] = props.settlesTo;
    if (props.buoyancy !== undefined) buoyancy[id] = props.buoyancy;
    if (props.fade !== undefined) fade[id] = props.fade;
  } };
  for (let id = 1; id < 64; id += 1) if (names[id]) physics([id], { weight: phase[id] === PHASE.SOLID ? 100 : 50, resist: 0.03 });
  physics([M.STEAM], { weight: 1, resist: 0 }); physics([M.SMOKE], { weight: 2, resist: 0 }); physics([M.DUST], { weight: 4, resist: 0 });
  physics([M.WATER], { weight: 30, resist: 0.025 });
  physics([M.ASH], { weight: 40, resist: 0.004 });
  physics([M.SAND], { weight: 70, resist: 0.008, cohesion: 0 });
  physics([M.LOOSE_SOIL], { weight: 72, resist: 0.008, cohesion: 0 });
  physics([M.DEBRIS], { weight: 80, resist: 0.01, cohesion: 0 });
  physics([M.LOOSE_STONE], { weight: 85, resist: 0.012, cohesion: 0 });
  physics([M.GRASS, M.TOPSOIL], { resist: 0.012, cohesion: 4 });
  physics([M.SOIL], { resist: 0.012, cohesion: 3 });
  physics([M.CLAY], { resist: 0.02, cohesion: 6 });
  physics([M.GRAVEL], { resist: 0.02, cohesion: 2 });
  physics([M.RUBBLE], { resist: 0.012, cohesion: 2 });
  // (a ruin is the frame of a wrecked building round its open rooms: its slabs still span a room
  // or so, cracked; wider ones sag in and fall)
  physics([M.RUIN], { resist: 0.025, cohesion: 14, shake: 0.12 });
  // (a wreck is armour: it spans what it lies across and does not shake apart)
  physics([M.WRECK], { resist: 0.07, cohesion: 60 });
  physics([M.STONE], { resist: 0.045, cohesion: 16 });
  physics([M.ORE], { resist: 0.05, cohesion: 20 });
  physics([M.BEDROCK], { resist: 1, cohesion: 255 });
  // (a town's ground - compacted fill, buried slabs, brick courses, paving and its road base - is
  // made to carry its weight, and stands a blast nearly as well as rock)
  physics([M.FILL], { resist: 0.035, cohesion: 6 });
  physics([M.COURSE, M.BRICK], { resist: 0.045, cohesion: 10 });
  physics([M.ASPHALT], { resist: 0.045, cohesion: 12 });
  physics([M.ROADBED], { resist: 0.04, cohesion: 8 });
  physics([M.LINING], { resist: 0.05, cohesion: 40 });
  physics([M.REINFORCED], { resist: 0.08, cohesion: 60 });
  physics([M.CONCRETE, M.SLAB], { resist: 0.055, cohesion: 20 });
  physics([M.MASONRY, M.PILLAR], { resist: 0.055 });
  physics([M.FOUNDATION], { resist: 0.06 });
  physics([M.STEEL, M.BRIDGE], { resist: 0.06 });
  physics([M.GLASS], { resist: 0.004 });
  physics([M.WOOD, M.COVER_WOOD, M.LATTICE_WOOD], { resist: 0.015 });
  physics([M.TILE], { resist: 0.02 });
  physics([M.PIPE, M.ROOT, M.PLATFORM], { resist: 0.03 });
  physics([M.CORE], { resist: 0.1 });
  physics([M.COVER_ROCK], { resist: 0.065 }); physics([M.COVER_METAL], { resist: 0.04 }); physics([M.COVER_SAND], { resist: 0.03 });
  physics([M.LATTICE], { resist: 0.04 });
  // Wind and vibration.
  physics([M.AIR], { advection: 1 });
  physics([M.STEAM], { advection: 0.95 }); physics([M.SMOKE], { advection: 0.9 }); physics([M.DUST], { advection: 0.8, shake: 1 });
  physics([M.ASH], { advection: 0.35, shake: 0.9 });
  physics([M.SAND], { advection: 0.06, shake: 0.9 });
  physics([M.LOOSE_SOIL], { advection: 0.04, shake: 0.7 });
  physics([M.LOOSE_STONE], { advection: 0.02, shake: 0.6 });
  physics([M.DEBRIS], { advection: 0.03, shake: 0.5 });
  physics([M.WATER], { advection: 0.05, shake: 0.3 });
  physics([M.RUBBLE], { shake: 0.25 });
  physics([M.GRAVEL], { shake: 0.08 });
  physics([M.GRASS, M.TOPSOIL, M.SOIL], { shake: 0.03 });
  physics([M.CLAY, M.FILL], { shake: 0.01 });
  physics([M.GLASS], { shake: 0.6 });
  // Movement.
  physics([M.SAND], { slide: 1, repose: [2, 3] });
  physics([M.ASH], { slide: 0.8, weight: 20, repose: [3, 4] });   // (light and fluffy: it floats on water)
  physics([M.LOOSE_SOIL], { slide: 0.6, settlesTo: M.SOIL, repose: [3, 4] });
  physics([M.LOOSE_STONE], { slide: 0.45, settlesTo: M.GRAVEL, repose: [5, 6] });
  physics([M.DEBRIS], { slide: 0.7, settlesTo: M.RUBBLE, repose: [3, 4] });
  physics([M.SMOKE], { buoyancy: 0.65, fade: 1 / 150 });
  physics([M.STEAM], { buoyancy: 0.8 });
  // (dust from blasts and collapses hangs in the air a long while, settling slowly)
  physics([M.DUST], { buoyancy: -0.12, fade: 1 / 900 });
  // What a cell weighs by its whole byte, variant and all: what floats and what sinks goes by this.
  // Wood is lighter than water - splinters of it are debris, but where brick and concrete rubble
  // sink, wood floats, as charcoal does; leaves are lighter still, and lie on the surface. (Against
  // water's 30: wood about 0.6 of it, a leaf a third; plants falling whole float by WOOD_WEIGHT.)
  const WOOD_WEIGHT = 18, LEAF_WEIGHT = 10;
  const byteWeight = new Uint8Array(256);
  for (let b = 0; b < 256; b += 1) byteWeight[b] = weight[b & ID_MASK];
  byteWeight[M.DEBRIS | DEBRIS_KIND.WOOD << 6] = WOOD_WEIGHT;
  // (floats[byte]: a loose grain lighter than water - it lies on the surface, a thin skin of
  // flotsam that the light and air of the surface still reach under)
  const floats = new Uint8Array(256);
  for (let b = 0; b < 256; b += 1) floats[b] = phase[b & ID_MASK] === PHASE.POWDER && byteWeight[b] < weight[M.WATER] ? 1 : 0;

  // ---- Hashing and random numbers ------------------------------------------------------------
  function hash2(x, y) {
    let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1);
    h = Math.imul(h ^ h >>> 15, 0x85ebca6b);
    h = Math.imul(h ^ h >>> 13, 0xc2b2ae35);
    return (h ^ h >>> 16) >>> 0;
  }
  function hash3(x, y, z) { return hash2(x ^ Math.imul(z | 0, 0x9e3779b1), y + z | 0); }
  function createRandom(seed) {
    let state = seed >>> 0 || 1;
    const next = () => {
      state = state + 0x6d2b79f5 | 0;
      let t = Math.imul(state ^ state >>> 15, 1 | state);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
    next.range = (min, max) => min + next() * (max - min);
    next.int = (min, max) => Math.floor(min + next() * (max - min + 1));
    next.pick = (list) => list[Math.floor(next() * list.length)];
    next.chance = (p) => next() < p;
    return next;
  }
  // Smooth 1D value noise in [-1, 1] with a seeded lattice.
  function createNoise1D(seed, period) {
    const random = createRandom(seed);
    const size = 1024;
    const lattice = new Float32Array(size);
    for (let i = 0; i < size; i += 1) lattice[i] = random() * 2 - 1;
    return (x) => {
      const p = x / period;
      const i = Math.floor(p);
      const t = p - i;
      const s = t * t * (3 - 2 * t);
      const a = lattice[(i % size + size) % size];
      const b = lattice[((i + 1) % size + size) % size];
      return a + (b - a) * s;
    };
  }
  // Smooth 2D value noise in [-1, 1].
  function createNoise2D(seed, period) {
    const random = createRandom(seed);
    const size = 256;
    const lattice = new Float32Array(size * size);
    for (let i = 0; i < lattice.length; i += 1) lattice[i] = random() * 2 - 1;
    return (x, y) => {
      const px = x / period, py = y / period;
      const ix = Math.floor(px), iy = Math.floor(py);
      const tx = px - ix, ty = py - iy;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const x0 = (ix % size + size) % size, y0 = (iy % size + size) % size;
      const x1 = (x0 + 1) % size, y1 = (y0 + 1) % size;
      const a = lattice[y0 * size + x0], b = lattice[y0 * size + x1];
      const c = lattice[y1 * size + x0], d = lattice[y1 * size + x1];
      const top = a + (b - a) * sx, bottom = c + (d - c) * sx;
      return top + (bottom - top) * sy;
    };
  }

  // ---- World ---------------------------------------------------------------------------------
  const CHUNK_SHIFT = 7;
  const CHUNK = 1 << CHUNK_SHIFT;
  const CHUNK_MASK = CHUNK - 1;
  const CHUNK_CELLS = CHUNK * CHUNK;
  // Render dirty bits per chunk.
  const DIRTY_BASE = 1, DIRTY_DECO = 2;

  function createWorld(width, height) {
    if (width % CHUNK || height % CHUNK) throw new Error('World size must be a multiple of the chunk size');
    const chunksX = width >> CHUNK_SHIFT;
    const chunksY = height >> CHUNK_SHIFT;
    const chunkCount = chunksX * chunksY;
    const world = {
      width, height, chunksX, chunksY, chunkCount,
      mat: new Uint8Array(width * height),
      paint: new Array(chunkCount).fill(null),
      back: new Array(chunkCount).fill(null),
      deco: new Array(chunkCount).fill(null),
      // A supply pipe crossing open space underground (a tunnel, a shaft, a cave), fixed to the
      // wall face: drawn over the bare wall, behind everything standing in front of it.
      pipe: new Array(chunkCount).fill(null),
      // Sparse per-cell data: owning building/infrastructure id, and FLAG bits.
      owner: new Array(chunkCount).fill(null),
      flags: new Array(chunkCount).fill(null),
      // Top-most natural ground cell per column; air above it is open sky.
      groundTop: new Int32Array(width).fill(height),
      chunkDirty: new Uint8Array(chunkCount),
      chunkVersion: new Uint32Array(chunkCount),
      // (the same, counting only changes that are not just air and gas trading places or thinning:
      // smoke and dust drifting through change nothing else in how a chunk is drawn)
      chunkHardVersion: new Uint32Array(chunkCount),
      // Changed cell rectangle per chunk since the last full-resolution redraw (local coords).
      dirtyRect: new Int16Array(chunkCount * 4).fill(-1),
      // Chunks where something opened up or closed off (daylight in caves and hollows round about
      // changes with it), listed once each until the renderer takes them.
      shapeFlag: new Uint8Array(chunkCount),
      shapeChanged: [],
      // Simulation: chunks with moving cells, and the cell rectangle that may still move.
      simActive: new Uint8Array(chunkCount),
      simRect: new Int32Array(chunkCount * 4),
      simIdle: new Uint16Array(chunkCount),
      activeList: [],
      // Temperature (see heatAt): sparse chunks, and the list of chunks holding heat.
      heat: new Array(chunkCount).fill(null),
      heatActive: new Uint8Array(chunkCount),
      heatList: [],
      heatBox: new Int16Array(chunkCount * 4),
      // (the arrays of chunks gone cold, for the next to warm: see heatChunk)
      heatPool: [],
      tick: 0,
    };
    // Everything the systems keep on the world later is on it from the start, empty: its shape is
    // set once. A key first added mid-game - the first blast's smokeBursts and scorches, the first
    // felled tree's floraIndex, the first well - changes the shape every hot function was compiled
    // against, and the browser throws them all away at once: the first blast storm's 20-30 ms ticks
    // (V8's "dependent prototype chain changed", dozens of functions a time). A system that keeps
    // something new on the world adds its key here. (Named stores, one by one: a keyed loop would
    // turn the world into a slow dictionary.)
    world.air = world.bankTakeUp = world.barricades = world.bendTick = world.bends = world.blastLog = world.boreBits = world.bores = world.boreSweep = undefined;
    world.backGrid = world.bridgeWorks = world.buildSpeed = world.buildings = world.bunkers = world.capitalGrowth = world.caveBases = undefined;
    world.clearing = world.colorAt = world.conduct = world.civilians = world.cores = world.craterSize = world.craterX = world.cratersSaturated = world.decoHits = world.defence = world.farmers = undefined;
    world.defenceIssues = world.districts = world.effects = world.emitBubble = world.explosionPhase = world.fallZones = world.fireByOwner = undefined;
    world.flora = world.floraDirty = world.floraFooting = world.floraIndex = world.floraLost = world.floraUnveiling = undefined;
    world.floraYoung = world.fogSide = world.fragments = world.gallery = world.genTimings = world.grenades = world.growers = world.growth = undefined;
    world.heatSystem = world.hits = world.hmDelivered = world.hmStores = world.isBackGrid = world.jets = world.labBlasts = world.layout = undefined;
    world.lifeGame = world.madeGround = world.massifBottom = world.mechs = world.minePlans = world.miners = world.mines = world.miningClaims = undefined;
    world.miningOps = world.miningTrips = world.mountState = world.mountUnits = world.mounts = world.mountsAt = undefined;
    world.mountsSeeded = world.onDamage = world.outposts = world.pads = world.particles = world.pickups = world.pipes = world.plants = undefined;
    world.props = world.random = world.repair = world.roadClock = world.roadKeptAt = world.roadTunnels = world.roots = world.ruins = undefined;
    world.running = world.scorches = world.seedCores = world.settlements = world.shotHits = world.shots = undefined;
    world.smokeBursts = world.smoulders = world.soil = world.stability = world.stirred = world.stock = world.streetProps = undefined;
    world.structure = world.styles = world.surface0 = world.tanks = world.terrainTop = world.troops = world.tunnels = undefined;
    world.vegetationStats = world.vents = world.visionExtra = world.visionGrants = world.visionGrid = world.waterHead = undefined;
    world.wells = world.wind = world.windSeed = world.wrecks = undefined;
    // (the debris map - see PW.debris: the tick debris last moved in each of its tiles, 0 never)
    world.debrisMoved = undefined;
    for (let c = 0; c < chunkCount; c += 1) { clearSimRect(world, c); clearHeatBox(world, c); }
    return world;
  }
  function clearSimRect(world, c) {
    const r = world.simRect;
    r[c * 4] = CHUNK; r[c * 4 + 1] = CHUNK; r[c * 4 + 2] = -1; r[c * 4 + 3] = -1;
  }
  function chunkIndex(world, x, y) { return (y >> CHUNK_SHIFT) * world.chunksX + (x >> CHUNK_SHIFT); }
  function inside(world, x, y) { return x >= 0 && y >= 0 && x < world.width && y < world.height; }

  // (gasOnly: the change was air or gas becoming air or gas - see chunkHardVersion)
  function markDirty(world, x, y, bits = DIRTY_BASE, gasOnly = false) {
    const c = chunkIndex(world, x, y);
    world.chunkDirty[c] |= bits;
    world.chunkVersion[c] += 1;
    if (!gasOnly) world.chunkHardVersion[c] += 1;
    const r = world.dirtyRect, o = c * 4, lx = x & CHUNK_MASK, ly = y & CHUNK_MASK;
    if (r[o] < 0) { r[o] = lx; r[o + 1] = ly; r[o + 2] = lx; r[o + 3] = ly; return; }
    if (lx < r[o]) r[o] = lx; if (ly < r[o + 1]) r[o + 1] = ly;
    if (lx > r[o + 2]) r[o + 2] = lx; if (ly > r[o + 3]) r[o + 3] = ly;
  }
  // Water is shaded by its distance to open air (up to WATER_REACH cells in any direction), so a
  // water change dirties that whole neighbourhood, clipped into each chunk it overlaps.
  const WATER_REACH = 24;
  function markWaterDirty(world, x, y) {
    const x0 = Math.max(0, x - WATER_REACH), x1 = Math.min(world.width - 1, x + WATER_REACH);
    const y0 = Math.max(0, y - WATER_REACH), y1 = Math.min(world.height - 1, y + WATER_REACH);
    for (let cy = y0 >> CHUNK_SHIFT; cy <= y1 >> CHUNK_SHIFT; cy += 1) {
      for (let cx = x0 >> CHUNK_SHIFT; cx <= x1 >> CHUNK_SHIFT; cx += 1) {
        const left = Math.max(x0, cx << CHUNK_SHIFT), right = Math.min(x1, (cx << CHUNK_SHIFT) + CHUNK_MASK);
        const top = Math.max(y0, cy << CHUNK_SHIFT), bottom = Math.min(y1, (cy << CHUNK_SHIFT) + CHUNK_MASK);
        markDirty(world, left, top);
        markDirty(world, right, bottom);
      }
    }
  }
  // Wake the simulation around a cell (its chunk, plus neighbours when on a chunk edge).
  function wake(world, x, y) {
    const lx = x & CHUNK_MASK, ly = y & CHUNK_MASK;
    wakeCell(world, x, y);
    if (lx === 0 && x > 0) wakeCell(world, x - 1, y);
    if (lx === CHUNK_MASK && x < world.width - 1) wakeCell(world, x + 1, y);
    if (ly === 0 && y > 0) wakeCell(world, x, y - 1);
    if (ly === CHUNK_MASK && y < world.height - 1) wakeCell(world, x, y + 1);
  }
  // (THREE LAYERS: the middle's cell (x, y) gave way - wake back grid g there if anything of its lies
  // just over it, that it held up: see set)
  function wakeBehind(g, x, y) {
    if (y < 1) return;
    const W = g.width, m = g.mat, j = (y - 1) * W + x;
    if (phase[m[j] & ID_MASK] >= PHASE.POWDER || (x > 0 && phase[m[j - 1] & ID_MASK] >= PHASE.POWDER) || (x < W - 1 && phase[m[j + 1] & ID_MASK] >= PHASE.POWDER)) wake(g, x, y);
  }
  function wakeCell(world, x, y) {
    const c = chunkIndex(world, x, y);
    const lx = x & CHUNK_MASK, ly = y & CHUNK_MASK;
    const r = world.simRect, o = c * 4;
    if (!world.simActive[c]) { world.simActive[c] = 1; world.activeList.push(c); }
    world.simIdle[c] = 0;
    if (lx - 1 < r[o]) r[o] = Math.max(0, lx - 1);
    if (ly - 1 < r[o + 1]) r[o + 1] = Math.max(0, ly - 1);
    if (lx + 1 > r[o + 2]) r[o + 2] = Math.min(CHUNK_MASK, lx + 1);
    if (ly + 1 > r[o + 3]) r[o + 3] = Math.min(CHUNK_MASK, ly + 1);
  }
  function wakeArea(world, x0, y0, x1, y1) {
    x0 = Math.max(0, x0 | 0); y0 = Math.max(0, y0 | 0);
    x1 = Math.min(world.width - 1, x1 | 0); y1 = Math.min(world.height - 1, y1 | 0);
    if (x1 < x0 || y1 < y0) return;
    for (let cy = y0 >> CHUNK_SHIFT; cy <= y1 >> CHUNK_SHIFT; cy += 1) {
      for (let cx = x0 >> CHUNK_SHIFT; cx <= x1 >> CHUNK_SHIFT; cx += 1) {
        const left = Math.max(x0, cx << CHUNK_SHIFT), right = Math.min(x1, (cx << CHUNK_SHIFT) + CHUNK_MASK);
        const top = Math.max(y0, cy << CHUNK_SHIFT), bottom = Math.min(y1, (cy << CHUNK_SHIFT) + CHUNK_MASK);
        wakeCell(world, left, top);
        wakeCell(world, right, bottom);
      }
    }
  }

  // Loose stuff at rest - rubble, earth, sand - holds where it lies, even in a straight-up stack,
  // until something stirs it: a shake, a gust, grains landing on it or moving about it. Where it was
  // stirred lately (by 16-cell tile, the tick until which it stays stirred) it slides and spreads to
  // its angle of repose; once all has been still there a while it holds again.
  const STIR_SHIFT = 4, STIR = 90;   // (ticks a stir lasts)
  function stir(world, x0, y0, x1, y1, ticks = STIR) {
    const tw = world.width >> STIR_SHIFT, th = world.height >> STIR_SHIFT;
    const stirred = world.stirred || (world.stirred = new Uint32Array(tw * th));
    const until = (world.tick || 0) + ticks;
    const tx0 = Math.max(0, x0 >> STIR_SHIFT), tx1 = Math.min(tw - 1, x1 >> STIR_SHIFT);
    const ty0 = Math.max(0, y0 >> STIR_SHIFT), ty1 = Math.min(th - 1, y1 >> STIR_SHIFT);
    let any = false;
    for (let ty = ty0; ty <= ty1; ty += 1) for (let tx = tx0; tx <= tx1; tx += 1) {
      const k = ty * tw + tx;
      if (stirred[k] < until) { if (stirred[k] < (world.tick || 0)) any = true; stirred[k] = until; }
    }
    // (what lay still there is looked at again)
    if (any) wakeArea(world, tx0 << STIR_SHIFT, ty0 << STIR_SHIFT, ((tx1 + 1) << STIR_SHIFT) - 1, ((ty1 + 1) << STIR_SHIFT) - 1);
  }
  function stirred(world, x, y) {
    const s = world.stirred;
    return !!s && s[(y >> STIR_SHIFT) * (world.width >> STIR_SHIFT) + (x >> STIR_SHIFT)] >= (world.tick || 0);
  }
  function get(world, x, y) {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return M.BEDROCK;
    return world.mat[y * world.width + x];
  }
  function id(world, x, y) { return get(world, x, y) & ID_MASK; }

  // Keep the sky line of column x right after cell (x, y) became material `id`.
  // (THREE LAYERS: a back grid's sky line is the world's - read through it, so what stands behind the
  // street stands under the middle's open sky - and never written from it: a building cell set or
  // broken behind the street, its debris come to rest there, moves no ground line in front)
  function touchGroundTop(world, x, y, id) {
    if (world.isBackGrid === true) return;
    const top = world.groundTop[x];
    if (skyline[id]) { if (y < top) world.groundTop[x] = y; }
    else if (top === y) refreshGroundTop(world, x, y + 1);
    if (world.groundTop[x] !== top) groundTopMoved(world, x, top, world.groundTop[x]);
  }
  // The ground line of column x moved from a to b: open air between went from sky to underground
  // (drawn dark, as a cave) or back, so it is drawn again.
  function groundTopMoved(world, x, a, b) {
    let y0 = Math.min(a, b);
    const y1 = Math.min(world.height - 1, Math.max(a, b));
    while (y0 <= y1) {
      const end = Math.min(y1, y0 | CHUNK_MASK);
      markDirty(world, x, y0); markDirty(world, x, end);
      y0 = end + 1;
    }
  }
  // (cell (x, y) opened up or closed off)
  function shapeChanged(world, x, y) {
    const c = chunkIndex(world, x, y);
    if (!world.shapeFlag[c]) { world.shapeFlag[c] = 1; world.shapeChanged.push(c); }
  }
  // Set a cell's material. Keeps groundTop, render dirtiness and simulation activity in step.
  function set(world, x, y, value, options) {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return;
    const index = y * world.width + x;
    const previous = world.mat[index];
    if (previous === value) return;
    world.mat[index] = value;
    const before = previous & ID_MASK, after = value & ID_MASK;
    if (before !== after) touchGroundTop(world, x, y, after);
    // (THREE LAYERS: a middle cell giving way under what lies behind the street on it - the back
    // grid's rubble - wakes the back grid's sim there: see pw-sim's BACK)
    if (world.backGrid !== undefined && phase[before] >= PHASE.POWDER && phase[after] < PHASE.POWDER && world.isBackGrid !== true) wakeBehind(world.backGrid, x, y);
    if (passesLight[before] !== passesLight[after]) shapeChanged(world, x, y);
    if (!options || !options.keepPaint) clearPaintAt(world, x, y);
    if (before === M.WATER || after === M.WATER) markWaterDirty(world, x, y);
    else markDirty(world, x, y, DIRTY_BASE, phase[before] <= PHASE.GAS && phase[after] <= PHASE.GAS);
    if (!options || !options.quiet) wake(world, x, y);
    else if (before !== after && phase[after] >= PHASE.GAS && phase[after] <= PHASE.POWDER) wake(world, x, y);
    // (a supply line's casing or divider broken - blown, dug, melted: the bore there is no longer
    // shut in, and is open ground's air like any other - see setBore. Not the line's own laying,
    // { lay: true }: a bend or a well carved through its casing is bore still)
    if (before === M.PIPE && after !== M.PIPE && world.boreBits && !(options && options.lay)) {
      const W = world.width;
      setBore(world, index, false);
      if (x > 0) setBore(world, index - 1, false);
      if (x < W - 1) setBore(world, index + 1, false);
      if (y > 0) setBore(world, index - W, false);
      if (y < world.height - 1) setBore(world, index + W, false);
      // (past the default the bore has no dividers - three lanes between its two casings, WGM's pipes
      // at the scale: a lane by neither casing is by no break. A cut through the line - the casing
      // across from this one broken too - opens the bore across it there, every lane: walked from the
      // break across the bore, BORE_LANES cells at most, to a cell neither bore nor casing. Along a
      // riser's bore the walk finds no end so near, and opens nothing more. At k = 1 every lane lies by
      // a casing or a divider, and the cells by the break are all a break opens, as before)
      if (PW.SCALE && PW.SCALE.k > 1) {
        for (const step of [-W, W, -1, 1]) {
          let j = index + step, n = 0;
          while (n < BORE_LANES && j >= 0 && j < world.mat.length && (getFlags(world, j % W, (j / W) | 0) & FLAG.HOLLOW)) { j += step; n += 1; }
          if (n === 0 || n >= BORE_LANES || !(j >= 0 && j < world.mat.length) || (world.mat[j] & ID_MASK) === M.PIPE) continue;
          for (let k = 1; k <= n; k += 1) setBore(world, index + step * k, false);
        }
      }
      openShaft(world, index);
    }
  }
  const BORE_LANES = 4;   // (cells across a bore's lanes, and one: its three at the scale)
  // A well's or a riser's bore - a SHAFT: a column of bore taller than a run's lanes - breached from its
  // side or from under it is open air all through, not a slot by the break: its bore is opened as far
  // as the shaft goes, every cell of it. A run's lanes either side keep their rule - shut but by the
  // break, so what is put in a pit dug onto a line goes no further than the break (pw-bore). Broken from
  // over it - a riser's flange torn off - it keeps today's rule: pw-pipes' capRisers lays the flange
  // again, the lanes under it shut. (Opened by the break only, a breached well 13 wide and 12 deep stood
  // open to the air at its side and shut all through: an invisible wall men and powder met - the pit 28
  // of the right army dug at, s11 round 2 at 1fd9dc1, 13692-13704. The bits only: the lanes' flags, and
  // what conducts in them, are the line's, untouched - WGM's yes, 12-15)
  const SHAFT_MOST = 6000;   // cells of a breached shaft's bore opened at most, a break
  const hollowAt = (world, j) => { const W = world.width; return (getFlags(world, j % W, (j / W) | 0) & FLAG.HOLLOW) !== 0; };
  function shaftAt(world, j) {
    const W = world.width, N = world.mat.length;
    let n = 1;
    for (let k = j - W; k >= 0 && n <= BORE_LANES && hollowAt(world, k); k -= W) n += 1;
    for (let k = j + W; k < N && n <= BORE_LANES && hollowAt(world, k); k += W) n += 1;
    return n > BORE_LANES;
  }
  // The SWEEP: a bore whose casing went by a way that was no break of it - taken up by the line's own
  // laying, by a lot erased under it, written past set - lay open to the air and shut all the same, out in
  // the street: blocks of a well's bore 13 wide and 7 deep with open air over and beside them, and men
  // walled in among them for good, s11 and s7 round 3 at 71316f5 (the 30 left men at 5820,900; the right
  // army under plate #96). A slice of the bits a call, on from where the last left off: a shut cell beside
  // open air that is no bore's (not HOLLOW) is opened, as a break beside it would have - and a shaft's
  // through. A run's lanes: the cell by the open only, as a break's. (The bits only - see setBore.)
  function sweepBores(world, bytes) {
    const bits = world.boreBits;
    if (!bits) return 0;
    const W = world.width, N = world.mat.length, mat = world.mat, n = bits.length;
    let at = world.boreSweep || 0, opened = 0;
    for (let s = 0; s < bytes; s += 1, at += 1) {
      if (at >= n) at = 0;
      const v = bits[at];
      if (!v) continue;
      for (let b = 0; b < 8; b += 1) {
        if (!((v >> b) & 1)) continue;
        const j = (at << 3) + b;
        if (j >= N) break;
        const x = j % W;
        for (const st of [-W, W, -1, 1]) {
          const q = j + st;
          if (q < 0 || q >= N || (st === -1 && x === 0) || (st === 1 && x === W - 1)) continue;
          // (not by a tunnel's air: a bundle fixed through a tunnel's wall face has no casing by design, and
          // which of those bores are open ground is pw-pipes' to say - across a mountain's way, WGM's 12-15.
          // Swept open there, a summit base's core riser crossing its rooms flooded open through the rock)
          if (open[mat[q] & ID_MASK] !== 1 || hollowAt(world, q) || (getFlags(world, q % W, (q / W) | 0) & FLAG.TUNNEL)) continue;
          setBore(world, j, false);
          if (shaftAt(world, j)) openShaft(world, q);
          opened += 1;
          break;
        }
      }
    }
    world.boreSweep = at;
    return opened;
  }
  function openShaft(world, index) {
    const W = world.width, N = world.mat.length, x = index % W;
    // (from a cell of it beside the break, or over it - its floor broken; never under it - its top torn off)
    const start = [];
    for (const s of [-1, 1, -W]) {
      const j = index + s;
      if (j < 0 || j >= N || (s === -1 && x === 0) || (s === 1 && x === W - 1)) continue;
      if (hollowAt(world, j) && shaftAt(world, j)) start.push(j);
    }
    if (!start.length) return;
    const seen = new Set(start), stack = start;
    while (stack.length && seen.size <= SHAFT_MOST) {
      const j = stack.pop(), jx = j % W;
      setBore(world, j, false);
      for (const s of [-W, W, -1, 1]) {
        const q = j + s;
        if (q < 0 || q >= N || (s === -1 && jx === 0) || (s === 1 && jx === W - 1) || seen.has(q) || !hollowAt(world, q) || !shaftAt(world, q)) continue;
        seen.add(q); stack.push(q);
      }
    }
  }
  // Sink column x by one cell between rows yTop and yBottom: everything in rows yTop..yBottom-1
  // moves down a row - its material, colours, back wall, pipe, owner, fittings and flags - into
  // yBottom (the hollow it sinks into, or ground pressed out from under it), and yTop opens. A
  // plant's cells stay where they are (plants are moved whole: see the sag in pw-stability).
  const SINKS = ['paint', 'back', 'pipe', 'owner'];
  function copyCell(layer, c, l, c2, l2, wide) {
    const from = layer[c2], v = from ? from[l2] : 0;
    let to = layer[c];
    if (!to) { if (!v) return; to = layer[c] = wide ? new Uint32Array(CHUNK_CELLS) : new Uint16Array(CHUNK_CELLS); }
    to[l] = v;
  }
  function sinkColumn(world, x, yTop, yBottom) {
    if (yBottom <= yTop) return;
    const { mat, width: W } = world;
    const PLANT = FLAG.FLORA | FLAG.WOOD | FLAG.CHARRED;
    const at = (y) => [chunkIndex(world, x, y), (y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK];
    const plantAt = (c, l) => world.flags[c] && (world.flags[c][l] & PLANT);
    for (let y = yBottom; y > yTop; y -= 1) {
      const [c, l] = at(y), [c2, l2] = at(y - 1);
      mat[y * W + x] = mat[(y - 1) * W + x];
      for (const name of SINKS) {
        // (W3: the owner through PW.setOwner, so what watches owners - WGM's lane guard - sees it move; as before with PW.LOOSE_FREE off)
        if (name === 'owner' && PW.LOOSE_FREE !== false) { const o = getOwner(world, x, y - 1); if (o !== getOwner(world, x, y)) PW.setOwner(world, x, y, o); continue; }
        copyCell(world[name], c, l, c2, l2, name !== 'owner');
      }
      if (!plantAt(c, l) && !plantAt(c2, l2)) { copyCell(world.deco, c, l, c2, l2, true); copyCell(world.flags, c, l, c2, l2, true); }
    }
    const [c, l] = at(yTop);
    mat[yTop * W + x] = M.AIR;
    for (const name of SINKS) if (world[name][c]) { if (name === 'owner' && PW.LOOSE_FREE !== false) { if (world.owner[c][l]) PW.setOwner(world, x, yTop, 0); } else world[name][c][l] = 0; }
    if (!plantAt(c, l)) { if (world.deco[c]) world.deco[c][l] = 0; if (world.flags[c]) world.flags[c][l] = 0; }
    // (a bore sunk with its ground: its bits go down with it, a row)
    if (world.boreBits) {
      for (let y = yBottom; y > yTop; y -= 1) setBore(world, y * W + x, boreAt(world, (y - 1) * W + x));
      setBore(world, yTop * W + x, false);
    }
    const top = world.groundTop[x];
    if (top >= yTop && top <= yBottom) { refreshGroundTop(world, x, top); if (world.groundTop[x] !== top) groundTopMoved(world, x, top, world.groundTop[x]); }
    for (let y0 = yTop; y0 <= yBottom;) {
      const end = Math.min(yBottom, y0 | CHUNK_MASK);
      markDirty(world, x, y0, DIRTY_BASE | DIRTY_DECO); markDirty(world, x, end, DIRTY_BASE | DIRTY_DECO);
      y0 = end + 1;
    }
    shapeChanged(world, x, yTop); shapeChanged(world, x, yBottom);
    wake(world, x, yTop); wake(world, x, yBottom);
  }
  // Swap two cells by flat index (the cell automaton's move). Paint stays put: moving cells
  // (water, powders, gases) are coloured from their material palette. Temperature moves with the
  // material, so hot steam carries its heat as it rises.
  function swapCells(world, i, j) {
    const mat = world.mat, W = world.width;
    const a = mat[i], b = mat[j];
    mat[i] = b; mat[j] = a;
    const xi = i % W, yi = (i / W) | 0, xj = j % W, yj = (j / W) | 0;
    const ai = a & ID_MASK, bi = b & ID_MASK;
    touchGroundTop(world, xi, yi, bi);
    touchGroundTop(world, xj, yj, ai);
    // (a middle cell given way under the back grid's rubble wakes it there - see set)
    if (world.backGrid !== undefined && phase[ai] !== phase[bi] && world.isBackGrid !== true) {
      if (phase[ai] >= PHASE.POWDER && phase[bi] < PHASE.POWDER) wakeBehind(world.backGrid, xi, yi);
      else if (phase[bi] >= PHASE.POWDER && phase[ai] < PHASE.POWDER) wakeBehind(world.backGrid, xj, yj);
    }
    if (passesLight[ai] !== passesLight[bi]) { shapeChanged(world, xi, yi); shapeChanged(world, xj, yj); }
    if (ai === M.WATER || bi === M.WATER) { markWaterDirty(world, xi, yi); markWaterDirty(world, xj, yj); }
    else { const gas = phase[ai] <= PHASE.GAS && phase[bi] <= PHASE.GAS; markDirty(world, xi, yi, DIRTY_BASE, gas); markDirty(world, xj, yj, DIRTY_BASE, gas); }
    // (rubble carries its colours with it as it slides and falls)
    if (phase[ai] === PHASE.POWDER || phase[bi] === PHASE.POWDER) {
      const pi = getLayer(world, 'paint', xi, yi), pj = getLayer(world, 'paint', xj, yj);
      if (pi !== pj) { setLayer(world, 'paint', xi, yi, pj); setLayer(world, 'paint', xj, yj, pi); }
    }
    const ci = chunkIndex(world, xi, yi), cj = chunkIndex(world, xj, yj);
    if (world.heat[ci] || world.heat[cj]) {
      const ta = heatAt(world, xi, yi), tb = heatAt(world, xj, yj);
      if (ta !== tb) { setHeat(world, xi, yi, tb); setHeat(world, xj, yj, ta); }
    }
  }

  // ---- Temperature ------------------------------------------------------------------------------------
  // Sparse per-chunk Float32 temperatures (°C). Chunks without an array are at ambient. Chunks that
  // hold heat are listed in heatList for the heat module to diffuse, cool and drop when cold.
  const AMBIENT = 20;
  // Heat is a property of every pixel and tints it: hot enough, a pixel glows into the heat's
  // colour - a dull red from about GLOW_FROM, through cherry, orange and yellow to white-hot at
  // GLOW_FULL - the more the hotter, its own grain showing through until it is white-hot, and as
  // it cools it goes back to its own colour. (A cell of the grid - see pw-heat's glow - or a
  // flying pixel - see pw-particles.) glowAt(t): the tint at t °C, its strength in the alpha
  // byte; 0 below GLOW_FROM. glowing(c, t): colour c tinted so.
  const GLOW_FROM = 480, GLOW_FULL = 1400;
  // ([°C, r, g, b, strength]: how hot iron and rock look - after the colours smiths go by)
  const GLOW_STOPS = [[480, 110, 14, 0, 0], [560, 150, 24, 0, 0.22], [700, 205, 42, 6, 0.5], [850, 245, 96, 16, 0.7], [1000, 255, 160, 52, 0.82],
    [1200, 255, 222, 140, 0.9], [1400, 255, 248, 228, 0.95]];
  const GLOW_LUT = new Uint32Array(256);
  for (let k = 0; k < 256; k += 1) {
    const t = GLOW_FROM + (GLOW_FULL - GLOW_FROM) * k / 255;
    let s = 1;
    while (s < GLOW_STOPS.length - 1 && GLOW_STOPS[s][0] < t) s += 1;
    const [t0, r0, g0, b0, a0] = GLOW_STOPS[s - 1], [t1, r1, g1, b1, a1] = GLOW_STOPS[s], f = Math.max(0, Math.min(1, (t - t0) / (t1 - t0)));
    const mixc = (u, v) => Math.round(u + (v - u) * f);
    GLOW_LUT[k] = (mixc(a0 * 255, a1 * 255) << 24 | mixc(b0, b1) << 16 | mixc(g0, g1) << 8 | mixc(r0, r1)) >>> 0;
  }
  const GLOW_SCALE = 255 / (GLOW_FULL - GLOW_FROM);
  const glowAt = (t) => (t > GLOW_FROM ? GLOW_LUT[Math.min(255, ((t - GLOW_FROM) * GLOW_SCALE) | 0)] : 0);
  function glowing(c, t) {
    const g = glowAt(t), a = (g >>> 24) / 255;
    if (!a) return c;
    const r = (c & 255) + ((g & 255) - (c & 255)) * a, gg = (c >>> 8 & 255) + ((g >>> 8 & 255) - (c >>> 8 & 255)) * a, b = (c >>> 16 & 255) + ((g >>> 16 & 255) - (c >>> 16 & 255)) * a;
    return ((c >>> 24) << 24 | Math.round(b) << 16 | Math.round(gg) << 8 | Math.round(r)) >>> 0;
  }
  function heatAt(world, x, y) {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return AMBIENT;
    const chunk = world.heat[chunkIndex(world, x, y)];
    return chunk ? chunk[(y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK] : AMBIENT;
  }
  function heatChunk(world, c) {
    let chunk = world.heat[c];
    if (!chunk) {
      const kept = world.heatPool && world.heatPool.pop();
      chunk = world.heat[c] = (kept || new Float32Array(CHUNK_CELLS)).fill(AMBIENT);
    }
    if (!world.heatActive[c]) { world.heatActive[c] = 1; world.heatList.push(c); }
    return chunk;
  }
  // (heatBox: for each chunk, the bounds of the cells set since the heat module last worked it -
  // so it works them wherever they are, and works only them in a chunk that has just warmed)
  function clearHeatBox(world, c) { const B = world.heatBox, k = c << 2; B[k] = CHUNK; B[k + 1] = CHUNK; B[k + 2] = -1; B[k + 3] = -1; }
  function setHeat(world, x, y, t) {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return;
    const c = chunkIndex(world, x, y);
    if (!world.heat[c] && Math.abs(t - AMBIENT) < 0.5) return;
    const lx = x & CHUNK_MASK, ly = y & CHUNK_MASK, B = world.heatBox, k = c << 2;
    heatChunk(world, c)[ly << CHUNK_SHIFT | lx] = t;
    if (lx < B[k]) B[k] = lx;
    if (ly < B[k + 1]) B[k + 1] = ly;
    if (lx > B[k + 2]) B[k + 2] = lx;
    if (ly > B[k + 3]) B[k + 3] = ly;
  }
  function addHeat(world, x, y, dt) { setHeat(world, x, y, heatAt(world, x, y) + dt); }
  function refreshGroundTop(world, x, from = 0) {
    if (world.isBackGrid === true) return;   // (the world's own: see touchGroundTop)
    const { mat, width, height } = world;
    let y = Math.max(0, from);
    for (; y < height; y += 1) if (skyline[mat[y * width + x] & ID_MASK]) break;
    world.groundTop[x] = y;
  }
  function rebuildGroundTop(world) {
    for (let x = 0; x < world.width; x += 1) refreshGroundTop(world, x);
  }

  // ---- Sparse typed data layers (owner ids, flags) ------------------------------------------------
  // RAW marks the inside of a tunnel that is still timbered (undeveloped), DEVELOPED one that has
  // been lined, and FIXTURE back-wall fittings (rails, signs) that development must keep.
  // OVERBREAK marks rock that broke away beyond a raw tunnel's planned profile (filled with concrete
  // when the stretch is developed).
  const FLAG = Object.freeze({ LADDER: 1, ROAD: 2, TUNNEL: 4, NOBUILD: 8, SCORCH: 16, CARVED: 32, BRIDGE: 64, HATCH: 128,
    RAW: 256, FIXTURE: 512, DEVELOPED: 1024, OVERBREAK: 2048,
    // FLORA: a deco cell that is part of a plant (it can burn); CHARRED: burnt, no fuel left.
    // FIELD: tilled farm ground (a surface like ROAD, never on the same cell as one); it yields SM.
    FLORA: 4096, CHARRED: 8192, FIELD: 16384,
    // FITTING: this back-wall cell is something standing in front of the wall face (a timber set,
    // a lamp and its cable): a pipe along the wall passes behind it.
    FITTING: 32768,
    // WOOD: this plant cell is wood (trunk, bough, twig), whatever colour it shows - leaves grow in
    // front of the branches they are on, but the wood is still there behind them.
    WOOD: 65536,
    // PANEL: this back-wall cell is a panel of wall a ruin came down with: it stands only while
    // solid holds it (see pw-stability).
    PANEL: 131072,
    // HOLLOW: this cell is the inside of a supply line's bore (N17F) - carved to open air, with
    // the lane's colour behind it (PW.PIPE_CAVITY, N38). The line's own bookkeeping, set and cleared
    // with the bore by pw-pipes (its take-up and repair): the physics sees only the open cells.
    HOLLOW: 262144,
    // BORE: this cell was drilled out by hand - a trooper's or a miner's dirt tunnel (N5): rough, a
    // secret from the enemy until it joins its side's tunnels (see pw-troops' drill).
    BORE: 524288,
    // VENT: this roof cell is a building's vent (N98): the outlet the inside's gas - its repair
    // crews' dust and fumes - goes out by (pw-repair's b.vents / world.vents; the flow is pw-air's)
    VENT: 1048576,
    // FENCE: this cell is part of a base's perimeter - its T-walls, fence or gate (N89/N155): its own
    // side's units pass it, an enemy's troopers are stopped, tanks drive over it or shoot across.
    FENCE: 2097152,
    // PASS (THREE LAYERS, plan R2a): this back-grid cell of a building is one a man inside it passes -
    // its drawn stairs, an ornament, a prop, a device (WGM's stamp marks them by the canvas's roles):
    // inside, only its walls and slabs bar him (see PW.troops' blocksIn). Bit 24: LANE's two are 22-23.
    PASS: 16777216,
    // LANE: two bits - this cell is a supply line's open lane of a cargo, its kind 1 HM, 2 SM, 3 water
    // (item 15, WGM's: the carved tube, the wall-mounted lane, the sleeve through solid - whatever the
    // cell is made of; written by pw-pipes while the lane is open, cleared where it is broken). Read
    // it with PW.laneAt, write it with PW.setLane - it is a field, not one bit.
    LANE: 12582912 });
  const LANE_SHIFT = 22;
  function laneAt(world, x, y) {
    const chunk = world.flags[chunkIndex(world, x, y)];
    return chunk ? (chunk[(y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK] & FLAG.LANE) >>> LANE_SHIFT : 0;
  }
  function setLane(world, x, y, v) {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return;
    const c = chunkIndex(world, x, y);
    let chunk = world.flags[c];
    if (!chunk) { if (!v) return; chunk = world.flags[c] = new Uint32Array(CHUNK_CELLS); }
    const i = (y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK;
    chunk[i] = (chunk[i] & ~FLAG.LANE) | ((v & 3) << LANE_SHIFT);
  }
  // Does a pipe fixed to the wall show at open cell (x, y)? Over the wall face (a finished
  // tunnel's too, clamped to it), or across a cave's rock; not behind a fitting, a ladder's rails
  // and rungs, a rail or a belt - but between a ladder's rungs, yes.
  const HIDES_PIPE = FLAG.FITTING | FLAG.FIXTURE;
  function pipeShows(world, x, y) {
    return getLayer(world, 'pipe', x, y) !== 0 && !(getLayer(world, 'back', x, y) && (getFlags(world, x, y) & HIDES_PIPE))
      && !getLayer(world, 'deco', x, y);
  }
  function getOwner(world, x, y) {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return 0;
    const chunk = world.owner[chunkIndex(world, x, y)];
    return chunk ? chunk[(y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK] : 0;
  }
  // N104: the mountain road tunnels (WGM's PW.roadTunnels) are the only tunnels a vehicle goes into;
  // the barricades across them (world.barricades: { side, x0, x1, y0, y1, cells }) its own side's
  // units pass, another side's must run over or break. (Which barricade cell (x, y) - of stuff m - is
  // part of: only concrete and steel are; its cells looked up by a set made once a laying.)
  const roadWay = (world, x, y) => !!(PW.roadTunnels && PW.roadTunnels.onRoad && PW.roadTunnels.onRoad(world, x, y));
  const barSets = new WeakMap();
  function barricadeAt(world, x, y, m = null) {
    const list = world.barricades;
    if (!list || !list.length) return null;
    if (m !== null) { const id = m & ID_MASK; if (id !== M.CONCRETE && id !== M.STEEL) return null; }
    const i = y * world.width + x;
    for (const b of list) {
      if (!b.cells || !b.cells.length || x < b.x0 - 2 || x > b.x1 + 2 || y < b.y0 || y > b.y1) continue;
      let s = barSets.get(b.cells);
      if (!s || s.n !== b.cells.length) { s = new Set(b.cells); s.n = b.cells.length; barSets.set(b.cells, s); }
      if (s.has(i)) return b;
    }
    return null;
  }
  // A building is being built (b.growing, set by whatever builds or repairs it) while the work
  // touched it within GROW_HOLD ticks (b.grewAt: see pw-structure) - the work pauses between
  // batches. (pw-structure makes it a construction site, judged by what stands.)
  const GROW_HOLD = 120;
  const isGrowing = (world, b) => !!b && (!!b.growing || (world.tick || 0) - (b.grewAt ?? -1e9) <= GROW_HOLD);
  // Is the cell (x, y) part of a building going up - being built and still far from whole
  // (under GROW_SHIELD of it standing: a ruin rising again, a seed growing, not a whole building
  // having a wound patched)? Such a building shrugs off light blows (see pw-particles' chip and
  // pw-fragments): only something heavy breaks into it.
  const GROW_SHIELD = 0.9;
  function growing(world, x, y) {
    const owner = getOwner(world, x, y);
    if (owner <= 0 || owner >= 50000 || !world.buildings) return false;
    const b = world.buildings[owner - 1];
    return isGrowing(world, b) && (b.health ?? 1) < GROW_SHIELD;
  }
  function setOwner(world, x, y, id) {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return;
    const c = chunkIndex(world, x, y);
    let chunk = world.owner[c];
    if (!chunk) { if (!id) return; chunk = world.owner[c] = new Uint16Array(CHUNK_CELLS); }
    chunk[(y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK] = id;
  }
  function getFlags(world, x, y) {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return 0;
    const chunk = world.flags[chunkIndex(world, x, y)];
    return chunk ? chunk[(y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK] : 0;
  }
  function setFlag(world, x, y, bit, on = true) {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return;
    const c = chunkIndex(world, x, y);
    let chunk = world.flags[c];
    if (!chunk) { if (!on) return; chunk = world.flags[c] = new Uint32Array(CHUNK_CELLS); }
    const i = (y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK;
    chunk[i] = on ? chunk[i] | bit : chunk[i] & ~bit;
    if (bit & FLAG.HOLLOW) setBore(world, y * world.width + x, on);
  }
  // A supply line's bore (FLAG.HOLLOW, N17) is space only smoke and fire pass: water, the powders
  // and every other pixel keep out of it, as out of solid ground, though it is open air (a gas wall,
  // in The Powder Toy's terms - our own code). The physics asks it of a cell many times a tick, so
  // the bore is also kept as one bit a cell (world.boreBits, made with the first bore laid), and
  // PW.boreAt reads that. The bits are the bore shut in: where its casing or a divider is broken
  // (see set) the cells by the break lose their bit - their flag, the line's own bookkeeping, stays
  // till the line lays them again - so a shaft cut through a line, or a crater, is open ground
  // there, while the bore either side of it stays shut.
  function setBore(world, k, on) {
    let bits = world.boreBits;
    if (!bits) { if (!on) return; bits = world.boreBits = new Uint8Array((world.width * world.height + 7) >> 3); }
    if (on) bits[k >> 3] |= 1 << (k & 7); else bits[k >> 3] &= ~(1 << (k & 7));
  }
  function boreAt(world, k) {
    const bits = world.boreBits;
    return bits !== null && bits !== undefined && (bits[k >> 3] >> (k & 7) & 1) === 1;
  }

  // ---- Sparse colour layers -------------------------------------------------------------------
  function layerCell(world, layer, x, y, create) {
    const c = chunkIndex(world, x, y);
    let chunk = world[layer][c];
    if (!chunk) {
      if (!create) return null;
      chunk = world[layer][c] = new Uint32Array(CHUNK_CELLS);
    }
    return chunk;
  }
  function getLayer(world, layer, x, y) {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return 0;
    const chunk = world[layer][chunkIndex(world, x, y)];
    return chunk ? chunk[(y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK] : 0;
  }
  function setLayer(world, layer, x, y, color) {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return;
    const chunk = layerCell(world, layer, x, y, color !== 0);
    if (!chunk) return;
    const index = (y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK;
    if (chunk[index] === color) return;
    chunk[index] = color;
    markDirty(world, x, y, layer === 'deco' ? DIRTY_DECO : DIRTY_BASE);
  }
  function clearPaintAt(world, x, y) {
    const chunk = world.paint[chunkIndex(world, x, y)];
    if (chunk) chunk[(y & CHUNK_MASK) << CHUNK_SHIFT | x & CHUNK_MASK] = 0;
  }

  // ---- Queries --------------------------------------------------------------------------------
  function isSolid(m) { return phase[m & ID_MASK] >= PHASE.POWDER; }
  function isOpen(m) { const p = phase[m & ID_MASK]; return p === PHASE.AIR; }
  // Highest solid ground cell at or below y (for footing). Returns height if none.
  function groundBelow(world, x, y) {
    if (x < 0 || x >= world.width) return world.height;
    const { mat, width, height } = world;
    for (let row = Math.max(0, y | 0); row < height; row += 1) {
      const m = mat[row * width + x] & ID_MASK;
      if (ground[m]) return row;
    }
    return height;
  }
  // First cell at or below y that something could rest on (any solid or powder; water is passed
  // through when `throughWater` is set, so reeds and pipes find the lake bed).
  function supportBelow(world, x, y, throughWater = false) {
    if (x < 0 || x >= world.width) return world.height;
    const { mat, width, height } = world;
    for (let row = Math.max(0, y | 0); row < height; row += 1) {
      const id = mat[row * width + x] & ID_MASK;
      if (phase[id] >= PHASE.POWDER) return row;
      if (id === M.WATER && !throughWater) return row;
    }
    return height;
  }
  // Follow a shot cell by cell from (x0, y0) towards (x1, y1). Returns the first cell that stops
  // it ({ x, y, id }) or null when the line is clear. Cover stops shots even though units walk
  // through it, which is what lets a crouched trooper hide behind a barrel or a boulder.
  function traceShot(world, x0, y0, x1, y1) {
    let x = Math.round(x0), y = Math.round(y0);
    const tx = Math.round(x1), ty = Math.round(y1);
    const dx = Math.abs(tx - x), dy = -Math.abs(ty - y), sx = x < tx ? 1 : -1, sy = y < ty ? 1 : -1;
    let err = dx + dy;
    for (let guard = 0; guard < 65536; guard += 1) {
      const id = get(world, x, y) & ID_MASK;
      if (stopsShots[id]) return { x, y, id };
      if (x === tx && y === ty) return null;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
    return null;
  }

  PW.M = M;
  PW.PHASE = PHASE;
  PW.DEBRIS_KIND = DEBRIS_KIND;
  PW.ID_MASK = ID_MASK;
  PW.mat = { phase, structural, ground, skyline, hardness, breaksTo, passable, stopsShots, terrain, open,
    conduct, ignite, burnTime, burnsTo, palettes, names, weight, blastResist, cohesion, advection, shake,
    slide, reposeRise, reposeRun, settlesTo, buoyancy, fade, passesLight, byteWeight, floats, WOOD_WEIGHT, LEAF_WEIGHT };
  PW.CHUNK = CHUNK;
  PW.CHUNK_SHIFT = CHUNK_SHIFT;
  // The simulation keeps to a few milliseconds a tick (the powder sim, the structure checks, the
  // plants settling): on a slow or busy machine it runs behind, a chunk or a building put off to
  // the next tick, rather than dropping frames - so the same world played twice can come out a
  // little differently. DETERMINISTIC (?det=1, or set by a test) drops those time limits: every
  // tick does all its work, and a world comes out the same on any machine.
  PW.DETERMINISTIC = typeof location !== 'undefined' && /[?&]det=1(&|$)/.test(location.search);
  // The game's scale (the user's, 2026-12-02: linear, 4x smaller in each direction - a cell 4x bigger
  // in metres; mechs 3.3x, keeping their exact silhouette and animations). Agreed with WGM:
  //   k     - every physical length and rate in cells is today's over k: a unit's size, a speed,
  //           gravity, a range, a blast's reach, a step, the land's features (its angles stay);
  //   mech  - a mech's own sizes over this instead (a little larger than the rest);
  //   world - the map's extent only (its width and height in cells - WGM's createWorld and layout):
  //           nothing physical reads it.
  // { 1, 1, 1 } is the game as it was (?scale=1); ?scale=4 works at { 4, 3.3, 5 }. PW.sc(n): today's n at this scale; PW.sci(n): the same in whole cells, never under 1;
  // PW.mci(n): a mech's, in whole cells.
  // (the user's correction, 2026-12-03: "the pixels used are 4x less, and the map is 3.5x smaller, not
  // 5x" - 4x fewer pixels to a unit is 2 to a side: ?scale=2, the map 3.5 as the 5 it replaces, in its
  // width and its height (the user's, 2026-12-03). The mechs at ?scale=2 42 cells tall - about 3.2
  // troopers, a trooper 13 (the user's, 2026-12-04, over the 32 of the root of 3.5 the same day): its
  // 60 over 42, 1.43 to a side - its hangar's hall 50 rows clear, a gate hall's and a road tunnel's 48;
  // at 4 the 3.3 ruled before. ?world= and ?mech= set either
  // for a test). The game is at ?scale=2 unless asked otherwise (the user's, 2026-12-04); ?scale=1 is
  // the game as it was, cell for cell.
  // unit - the moving units' bodies (troopers, tanks, jets and drones - not the mechs, not the static
  // defences) over this too (the user's, 2026-12-06: 1.5 times smaller at ?scale=2 so the map reads larger,
  // their speeds as they were): a body's length today's over k * unit - PW.uc a float, PW.uci whole cells
  // never under 1. Their speeds, ranges and sight stay the world's (over k). At ?scale=1 1, the game as
  // it was; ?unit= sets it for a test.
  // build - a building's drawing over this (the user's, 2026-12-10, item 10: buildings sized to the
  // units, the detail going with the size): k * unit in whole cells, 3 at ?scale=2 - a storey 13 rows, a
  // door 9, as a trooper's. Its sizes and reaches - a floor's span, a part's area, a room's - over it too,
  // PW.bc a float, PW.bci whole cells never under 1. What a vehicle or the world's ground needs of it - a
  // gate's, a hall's, a vault's - is drawn build / k larger and comes out the world's (WGM's keep list).
  // At ?scale=1 1, the game as it was; ?build= sets it for a test.
  const DEFAULT_K = 2;
  {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search) : null;
    const asked = q ? Number(q.get('scale')) : 0, askedWorld = q ? Number(q.get('world')) : 0, askedMech = q ? Number(q.get('mech')) : 0, askedUnit = q ? Number(q.get('unit')) : 0;
    const askedBuild = q ? Number(q.get('build')) : 0;
    const k = asked >= 1 ? asked : DEFAULT_K, WORLD = { 2: 3.5, 4: 5 }, MECH = { 2: 60 / 42, 4: 3.3 }, UNIT = { 2: 1.5 };
    const mech = k === 1 ? 1 : askedMech > 0 ? askedMech : MECH[k] || k * 3.3 / 4;
    const world = k === 1 ? 1 : askedWorld > 0 ? askedWorld : WORLD[k] || k * 5 / 4;
    const unit = askedUnit > 0 ? askedUnit : k === 1 ? 1 : UNIT[k] || 1;
    const build = askedBuild >= 1 ? Math.round(askedBuild) : k === 1 ? 1 : Math.max(k, Math.round(k * unit));
    PW.SCALE = Object.freeze({ k, mech, world, unit, build });
    // (a ground's cohesion is a length - the cells it holds out over a void: k times fewer of the
    // bigger cells; 255, holding over any void, stays)
    if (k > 1) for (let id = 0; id < 64; id += 1) if (cohesion[id] < 255) cohesion[id] /= k;
    PW.sc = (n) => n / k;
    PW.sci = (n) => Math.max(1, Math.round(n / k));
    PW.mci = (n) => Math.max(1, Math.round(n / mech));
    PW.uc = (n) => n / (k * unit);
    PW.uci = (n) => Math.max(1, Math.round(n / (k * unit)));
    PW.bc = (n) => n / build;
    PW.bci = (n) => Math.max(1, Math.round(n / build));
  }
  PW.CHUNK_MASK = CHUNK_MASK;
  PW.CHUNK_CELLS = CHUNK_CELLS;
  PW.WATER_REACH = WATER_REACH;
  PW.DIRTY_BASE = DIRTY_BASE;
  PW.DIRTY_DECO = DIRTY_DECO;
  PW.FLAG = FLAG;
  // LOOSE IS FREE (W3, board/NO-WINNER-PASSAGES-PLAN-ps-wgm.md, the user's approval 12-22; PW.LOOSE_FREE, off = as before). A cell
  // falls into the owner of the cell it lands in (swapCells moves no owner), and a road's bore - its air - is its network's, tunnel-
  // flagged: rubble come down into the labyrinth road lay there as #50002's, and the blade, the slump and the way's mending, all of
  // which leave owned and tunnel cells be, could never move it - s3's left army stood at such a plug, x 9,818-9,842, from minute 20.
  // The owner and the flag there mark the SPACE, not what lies in it. looseFree(world, x, y): the cell is no one's to the blade, the
  // slump, a man's dig and a crew - no owner and no tunnel flag; or, with LOOSE_FREE on, a line's or a network's (50000 on), not a
  // supply line's own bore. What the cell holds - loose or not - is the caller's to ask.
  if (PW.LOOSE_FREE === undefined) PW.LOOSE_FREE = true;
  const LINE_FROM = 50000;
  function looseFree(world, x, y) {
    const o = getOwner(world, x, y);
    if (!o && !(getFlags(world, x, y) & FLAG.TUNNEL)) return true;
    if (PW.LOOSE_FREE === false || (o && o < LINE_FROM)) return false;
    return !boreAt(world, y * world.width + x);
  }
  PW.looseFree = looseFree;
  PW.pipeShows = pipeShows;
  PW.HIDES_PIPE = HIDES_PIPE;
  Object.assign(PW, {
    abgr, unpack, hash2, hash3, createRandom, createNoise1D, createNoise2D,
    createWorld, chunkIndex, inside, markDirty, markWaterDirty, wake, wakeCell, wakeArea, clearSimRect, stir, stirred,
    get, id, set, swapCells, sinkColumn, touchGroundTop, refreshGroundTop, rebuildGroundTop, shapeChanged,
    getLayer, setLayer, layerCell, clearPaintAt, isSolid, isOpen, groundBelow, supportBelow, traceShot,
    getOwner, setOwner, growing, isGrowing, getFlags, setFlag, laneAt, setLane, LANE_SHIFT, boreAt, sweepBores, AMBIENT, heatAt, setHeat, addHeat, heatChunk, clearHeatBox, roadWay, barricadeAt,
    GLOW_FROM, GLOW_FULL, glowAt, glowing,
  });
  // THREE LAYERS (the user's, 12-11: "a building's debris lands 50/50 in the back and middle layers"):
  // the particles a building cell of grid g breaks into at (x, y) - a back grid's own system for half
  // of them, by the hash of the block the cell is in (the same every run), falling and coming to rest
  // behind the street; the world's for the rest, onto the street and the units. The world's cells',
  // and a back grid's with no system of its own yet, the world's.
  // (a block 16 cells across at k = 1, whole cells - a masonry tile's, the most of a building's debris: what
  // breaks off together goes as chunks, its cells touching - see pw-particles' breakage - so a chunk
  // goes one way whole, not every other cell of it each way, as grains)
  // THREE LAYERS (plan R2a, the user's Q-R1; v1's Q6 for the vehicles): the buildings behind the street,
  // a unit in the street - a man, a tank, a mech - passes every BUILT thing left in the middle: a
  // building's cell (owner 1-49999) - a fence, a railing, a yard's wall, a frame tower, a mount, a stub
  // of a ruin - is no wall to it, and no floor (no ramming, no roof to stand on). What is ground stays
  // ground: a town plate's cells (b.plate), a FOUNDATION, and a barricade across a road tunnel (N104 -
  // its own side's way only, as ever). And a base's works in the rock - its shafts' and halls' linings,
  // reinforced or plain: their walls are the mountain's and their tops its deck's (passed, a man jumping a
  // lift's shaft on a mountain base fell into its far wall and stood in it, walled in - s11, both bases).
  // builtOn: on with PW.BACK_GRID (PW.BUILT_PASS, set, says so on its own - the labs');
  // builtPass(world, x, y, m): cell (x, y), holding m, is such a built thing.
  PW.builtOn = () => (PW.BUILT_PASS ?? PW.BACK_GRID) === true;
  // RUBBLE BY ITS SIDE (the user's 12-14): what a ruined building came down as - its ruin, the rubble and
  // the debris round it - is its side's. A unit walks AND shoots through the enemy's (a neutral town's too,
  // for both sides: the recommended answer) as it passes a building of its own; its own side's it walks
  // over, and its rounds stop in it. PW.rubbleSide(world, x, y): the side whose ruin's ground (x, y) lies in
  // - a ruined building's body and RUIN_REACH round it, the way it came down - or null; the ruins looked
  // over once a second, column by column. RUBBLE_OF: the materials of a ruin.
  const RUBBLE_OF = new Uint8Array(64);
  for (const id of [M.RUBBLE, M.DEBRIS, M.RUIN, M.ASH]) if (id !== undefined) RUBBLE_OF[id] = 1;
  PW.RUBBLE_OF = RUBBLE_OF;
  // (the zones kept off the world - by world, as the plates' bands are: a key added to it mid-game breaks
  // the collapse suite's world-shape check, and WGM's palette asks here for every rubble cell it draws)
  const RUIN_ZONES = new WeakMap();
  PW.rubbleSide = (world, x, y) => {
    if (PW.RUBBLE_SIDES === false || !world.buildings) return null;
    const tick = world.tick || 0;
    let z = RUIN_ZONES.get(world);
    if (!z || tick - z.at >= 60 || tick < z.at) {
      const W = world.width, col = z && z.col && z.col.length === W ? z.col.fill(0) : new Int16Array(W), list = [null];
      for (const b of world.buildings) {
        if (!b || !b.ruined || b.dismantled || b.plate || !b.body || list.length >= 32000) continue;
        const h = Math.max(1, (b.ground ?? b.body.bottom) - b.body.top), reach = Math.max(PW.sci ? PW.sci(10) : 10, Math.round(h * 0.5));
        const zone = { side: b.faction || b.side || 'neutral', y0: b.body.top - reach, y1: (b.ground ?? b.body.bottom) + reach };
        list.push(zone);
        // (and on over its HEAP: on past the reach, either way, while the column's top is still rubble or debris, HEAP_MORE at most - the
        // heap spreads past the body's edge, and its rubble flipped from walk-through to solid at the zone's edge column: a man's body
        // straddling it stood half in, half out, buried, under a slab - s3's 24 left men at 4987,895 at the left gap's neutral farm #2,
        // b620375 minute 20, WGM's trace)
        let xl = Math.max(0, b.body.left - reach), xr = Math.min(W - 1, b.body.right + reach);
        const heapTop = (x) => { const gt = world.groundTop ? world.groundTop[x] : -1; return gt >= 0 && RUBBLE_OF[world.mat[gt * W + x] & ID_MASK] === 1; };
        const HEAP_MORE = PW.sci ? PW.sci(120) : 120;
        for (let k = 0; k < HEAP_MORE && xl > 0 && heapTop(xl - 1); k += 1) xl -= 1;
        for (let k = 0; k < HEAP_MORE && xr < W - 1 && heapTop(xr + 1); k += 1) xr += 1;
        for (let cx = xl; cx <= xr; cx += 1) col[cx] = list.length - 1;
      }
      z = { at: tick, col, list };
      RUIN_ZONES.set(world, z);
    }
    if (x < 0 || x >= z.col.length) return null;
    const zone = z.list[z.col[x]];
    return zone && y >= zone.y0 && y <= zone.y1 ? zone.side : null;
  };
  PW.builtPass = (world, x, y, m) => {
    const o = getOwner(world, x, y), id = m & ID_MASK;
    if (!(o > 0 && o < 50000) || id === M.FOUNDATION || id === M.REINFORCED || id === M.LINING) return false;
    const b = world.buildings && world.buildings[o - 1];
    if (b && b.plate) return false;
    // (nor a building's cell at or under the deck top of a live town plate - PW.plates.deckAt, WGM's: its
    // footing through the plate, a vault seat() hangs through the deck. Passed as a built thing, it was a
    // man-sized hole in the deck over every vault: 13 of s3's left army fell through #3's into the
    // gallery's rows at 5732 and stood boxed in its cells at minute 20 with the levy - PS's box, 12-17.
    // Ground to men, tanks and mechs alike; the building's own grid is untouched)
    const deck = PW.plates && PW.plates.deckAt ? PW.plates.deckAt(world, x) : -1;
    if (deck >= 0 && y >= deck) return false;
    // (nor a row of a building with the land's solid hard against it on both sides - its body's edges:
    // the part of it sunk in the land, a vault or a basement under it, or a town buried to its eaves
    // by a slide or the rubble of a battle. Passed - no wall, no floor - each was a shaft the men fell
    // into and could not climb out of: s7's 7 at 5628 in a building's cells 15 rows under the land,
    // s3's 17 at 5731 and 5765 in two buried buildings' columns, the land 15 rows over the deck
    // between them - PS's boxes, 12-17). Its body's own columns only: a cell of its out over the land -
    // a base's wall or gate, a yard's fence - is passed as ever, wherever its body is sunk (pw-fences
    // s3: a mech held at a base's wall in the wilds, the base's bunker sunk in its hill)
    if (b && b.body && x >= b.body.left && x <= b.body.right && sunk(world, b.body.left - 1, y) && sunk(world, b.body.right + 1, y)) return false;
    return !(world.barricades && world.barricades.length && PW.barricadeAt(world, x, y, m));
  };
  // (the land's solid at (x, y) - ground, rubble, a plate, a line's casing: solid, and no building's own)
  const sunk = (world, x, y) => {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return true;
    const id = world.mat[y * world.width + x] & ID_MASK;
    if (phase[id] < PHASE.POWDER || passable[id]) return false;
    const o = getOwner(world, x, y);
    if (!(o > 0 && o < 50000)) return true;
    const q = world.buildings && world.buildings[o - 1];
    return !!(q && q.plate);
  };
  PW.debrisTo = (g, x, y) => {
    if (!g.isBackGrid || !Object.prototype.hasOwnProperty.call(g, 'particles') || !g.particles) return g.particles;
    const b = PW.sci ? PW.sci(16) : 16;
    return (hash2(Math.floor(x / b), Math.floor(y / b)) & 1) ? g.particles : Object.getPrototypeOf(g).particles;
  };

  // ---- The work gate (the user's, 2026-12-08, turns 345-346; Q18) ---------------------------------
  // Building repair, regrowth, seed spread, roots and pipes do not build while debris moves over them,
  // in them, or in their growth's way; they take up again once it has lain still near them CALM
  // seconds. Debris moving: the powders the cell sim moves (rubble, debris, loose earth, sand, ash -
  // never water, smoke or dust; not the clearing carrying it out of a building - housekeeping, see
  // pw-sim's move), a grain or a lump of matter falling (not a crew's work fleck or a vent's dust,
  // which land nothing), a falling piece of a building or a tree (not a plant's limb swaying), and the
  // ground coming down (a sag, a column going over - see pw-stability's moving). The map is the tick it last moved in each
  // tile of TILE cells: world state, stamped by the world step only - an effect never stamps it, so
  // the world is the same with the effects drawn or not.
  const CALM = 5;   // seconds still before work takes up again
  function debrisMap(world) {
    // (a back grid's debris moving is the world's to know: the buildings it lies by are judged there)
    if (world.isBackGrid === true) return debrisMap(Object.getPrototypeOf(world));
    let m = world.debrisMoved;
    if (!m) {
      const k = (PW.SCALE && PW.SCALE.k) || 1, tile = Math.max(1, Math.round(16 / k));
      const shift = Math.round(Math.log2(tile)), tx = (world.width >> shift) + 1, ty = (world.height >> shift) + 1;
      m = world.debrisMoved = { shift, tx, ty, at: new Int32Array(tx * ty) };
    }
    return m;
  }
  // (the boxes of the buildings whose clearing is carrying their debris out this tick - body, two cells
  // round: what moves in them is the clearing's housekeeping - its grains carried, falling back, the
  // loose stuff over them shaken down, a fleck landing - not debris coming down: WGM's find, pw-repair.
  // Made once a tick)
  let carryTick = -1, carryWorld = null;
  const carryBoxes = [];
  function carrying(world) {
    const t = world.tick || 0;
    if (carryTick === t && carryWorld === world) return carryBoxes;
    carryTick = t; carryWorld = world; carryBoxes.length = 0;
    const cl = world.clearing;
    if (cl && cl.size) for (const [id, c] of cl) {
      if (!c || c.phase !== 'carry') continue;
      const b = world.buildings && world.buildings[id - 1];
      if (b && b.body) carryBoxes.push(b.body.left - 2, b.body.top - 2, b.body.right + 2, (b.ground ?? b.body.bottom) + 2);
    }
    return carryBoxes;
  }
  // (debris moved at cell (x, y) this tick)
  function debrisStamp(world, x, y) {
    const cb = world.clearing && world.clearing.size ? carrying(world) : null;
    if (cb) for (let k = 0; k < cb.length; k += 4) if (x >= cb[k] && y >= cb[k + 1] && x <= cb[k + 2] && y <= cb[k + 3]) return;
    const m = world.debrisMoved || debrisMap(world);
    const tx = x >> m.shift, ty = y >> m.shift;
    if (tx >= 0 && ty >= 0 && tx < m.tx && ty < m.ty) m.at[ty * m.tx + tx] = (world.tick || 0) + 1;
  }
  // (and over the box (x0, y0) - (x1, y1): what a falling piece covers)
  function debrisStampBox(world, x0, y0, x1, y1) {
    const m = world.debrisMoved || debrisMap(world), t = (world.tick || 0) + 1;
    const a = Math.max(0, x0 >> m.shift), b = Math.min(m.tx - 1, x1 >> m.shift), c = Math.max(0, y0 >> m.shift), d = Math.min(m.ty - 1, y1 >> m.shift);
    for (let ty = c; ty <= d; ty += 1) for (let tx = a; tx <= b; tx += 1) m.at[ty * m.tx + tx] = t;
  }
  // The tick debris last moved anywhere in the box - -Infinity if never; the ground coming down there
  // - a sag, a column going over - now (pw-stability's moving: not a look of its own pending).
  function debrisLastMoved(world, x0, y0, x1, y1) {
    if (world.stability && world.stability.moving && world.stability.moving(x0, y0, x1, y1)) return world.tick || 0;
    const m = world.debrisMoved;
    if (!m) return -Infinity;
    const a = Math.max(0, x0 >> m.shift), b = Math.min(m.tx - 1, x1 >> m.shift), c = Math.max(0, y0 >> m.shift), d = Math.min(m.ty - 1, y1 >> m.shift);
    let last = 0;
    for (let ty = c; ty <= d; ty += 1) for (let tx = a, i = ty * m.tx + a; tx <= b; tx += 1, i += 1) if (m.at[i] > last) last = m.at[i];
    return last ? last - 1 : -Infinity;
  }
  const debrisCalm = (world, box, secs = CALM) => (world.tick || 0) - debrisLastMoved(world, box.x0, box.y0, box.x1, box.y1) >= secs * 60;
  // Whether work in the box - a building's (b), or a growth front's (no b) - may go on: { open, why }.
  // Shut, why is 'fire' (b is burning - see pw-heat's room fires) or 'debris'. (The answers are shared:
  // never changed by the caller.)
  const GATE_OPEN = Object.freeze({ open: true, why: '' });
  const GATE_DEBRIS = Object.freeze({ open: false, why: 'debris' });
  const GATE_FIRE = Object.freeze({ open: false, why: 'fire' });
  function workGate(world, box, b) {
    if (b && PW.fire && PW.fire.burning && PW.fire.burning(b)) return GATE_FIRE;
    return debrisCalm(world, box) ? GATE_OPEN : GATE_DEBRIS;
  }
  PW.debris = { CALM, get TILE() { return Math.max(1, Math.round(16 / ((PW.SCALE && PW.SCALE.k) || 1))); },
    stamp: debrisStamp, stampBox: debrisStampBox, lastMoved: debrisLastMoved, calm: debrisCalm, map: debrisMap };
  PW.workGate = workGate;

  // ---- The conductor substrate (item 15, the user's 2026-12-10: roots, pipes and highways one system,
  // run by conductivity) ----------------------------------------------------------------------------
  // Cargo - HM, SM, water - is quanta held in conductor cells, one to a cell. A cell conducts a kind
  // by what it is (kindTest: a supply line's open lane of it - pw-pipes'; a root - pw-roots') or as a
  // junction listing it (a core's bed, a riser, a well: cells listed one after another are neighbours
  // there, touching or not - the hop and the climb). Each kind has a field over its conductors: the
  // steps to its nearest taker (sink). A quantum moves, at its kind's speed, to the free conducting
  // neighbour nearest a taker - in a one-wide conductor the only one, a stream; in a wider one
  // side by side with the rest, a wave - the nearest a taker first, so a queue closes up. At a taker
  // it is credited (onArrive) and gone. A cut (dirty) has the field filled again, a few thousand
  // cells a tick; meanwhile it goes on by the old one, into the cut, where it waits. A cell holding
  // one that no longer conducts (blown away, dug out) hands it on to a conducting cell within
  // HAND_REACH, or spills it - water as water, HM and SM counted in stats.spilled. Nothing is gained
  // or lost: stores + inTransit + spilled. It moves in the world's step only (pw-sim's, behind
  // PW.PIPE_WAVE), never with the effects. (Heat is pw-heat's field, as before.)
  // ENERGY (the user's 12-19 economy plan, stage 1, approved: board/ECONOMY-CIVILIAN-PLAN-wgm-ps.md §5.1) - a fourth kind, made
  // by the processing plants out of HM, conducted on the HM lane beside the ore (pw-pipes): it moves at its own pace, and where it
  // meets a quantum of another kind head on in a lane one cell wide the two pass - each into the other's cell (see PASS). A world's
  // conduct takes the fourth kind only with PW.ENERGY on (s.nk): off, three kinds as before, the same to the tick.
  if (PW.ENERGY === undefined) PW.ENERGY = true;
  const CONDUCT_KINDS = ['hm', 'sm', 'water', 'energy'];
  const CONDUCT_SPEED = [15, 26, 42, 60];   // cells/s at k = 1 - pw-pipes' lanes', over k (the world's cells); energy quick
  const ENERGY_K = 3;
  const zeroKinds = () => ({ hm: 0, sm: 0, water: 0, energy: 0 });
  const CONDUCT_MAX = 12000;   // quanta in the world at most (pw-pipes' 1500 a line, eight lines): a source holds back
  const FIELD_BUDGET = 400;    // cells of a field filled a tick, at most, ?det=1 - about the live budget's (a Large trunk's lane in under a second)
  const HELD_LOOK = 30;        // ticks between looks at the cell of one that has not moved
  const HAND_REACH = 2;        // cells round a cell gone that what it held is handed to
  const kindIndex = (kind) => (typeof kind === 'number' ? kind : CONDUCT_KINDS.indexOf(kind));
  // (a kind's field - the steps to a taker by cell - in 16 x 16 tiles where it has any: an Int32 a
  // cell, its fill's number over the steps + 1 (0xffff: looked at, conducts not). Two to a kind, the
  // one in use and the one being filled, swapped as a fill is done; the fill's number tells this
  // fill's cells from an old one's, so nothing is cleared. Read and written many times a tick - a
  // Map's lookups were most of the step's time)
  const TS = 4, TM = 15, NOT = 0xffff;
  class TileField {
    constructor(world) { this.W = world.width; this.tx = (world.width >> TS) + 1; this.t = new Array(this.tx * ((world.height >> TS) + 1)); this.gen = 0; this.size = 0; }
    at(i) { const x = i % this.W, y = (i / this.W) | 0; return [(y >> TS) * this.tx + (x >> TS), (y & TM) << TS | x & TM]; }
    raw(i) { const W = this.W, x = i % W, y = (i / W) | 0, c = this.t[(y >> TS) * this.tx + (x >> TS)]; if (!c) return 0; const v = c[(y & TM) << TS | x & TM]; return (v >>> 16) === this.gen ? v & 0xffff : 0; }
    get(i) { const v = this.raw(i); return v && v !== NOT ? v - 1 : undefined; }
    has(i) { const v = this.raw(i); return v !== 0 && v !== NOT; }
    seen(i) { return this.raw(i) !== 0; }
    put(i, low) {
      const W = this.W, x = i % W, y = (i / W) | 0, k = (y >> TS) * this.tx + (x >> TS);
      const c = this.t[k] || (this.t[k] = new Int32Array(256));
      c[(y & TM) << TS | x & TM] = (this.gen << 16) | low;
    }
    set(i, d) { if (!this.has(i)) this.size += 1; this.put(i, Math.min(NOT - 1, d + 1)); }
    unset(i) { if (this.has(i)) this.size -= 1; this.put(i, 0); }
    no(i) { this.put(i, NOT); }
    // (made over for a new fill: its number the next - every cell of an old fill reads as none)
    renew(gen) { this.gen = gen; this.size = 0; }
    clear() { for (const c of this.t) if (c) c.fill(0); }
  }
  const conductTests = [[], [], [], []];
  // (a test throwing is counted, never stops the step: a cell it throws on conducts nothing)
  let conductThrew = 0;
  function conductState(world) {
    let s = world.conduct;
    if (!s) {
      s = world.conduct = {
        n: 0, cell: new Int32Array(1024), kind: new Uint8Array(1024), side: [], acc: new Float32Array(1024), dist: new Float64Array(1024), seen: new Int32Array(1024), amt: new Float64Array(1024), prev: new Int32Array(1024).fill(-1), wv: new Int32Array(1024).fill(-1), w: new Int32Array(4096).fill(-1), fieldVer: 0,
        nk: PW.ENERGY ? 4 : 3,
        occ: new Map(), junc: new Map(), juncBy: new Map(), sinks: new Map(), job: [null, null, null, null], again: [false, false, false, false],
        groups: new Map(), pools: new Map(), pending: new Map(), fadeCut: false,
        field: [0, 1, 2, 3].map(() => new TileField(world)), spare: [0, 1, 2, 3].map(() => new TileField(world)), fieldGen: 0,
        reached: [new Map(), new Map(), new Map(), new Map()],
        // (toWorld: water spilled as a cell of water - the world's water now, counted there)
        stats: { injected: 0, arrived: 0, moved: 0, handed: 0, held: 0, choked: 0, fills: 0, ms: 0, msMax: 0, spilled: zeroKinds(), spilledBy: {}, toWorld: 0, threw: 0, rounds: 0, switches: 0 },
      };
      for (let k = 0; k < s.nk; k += 1) s.again[k] = true;
    }
    return s;
  }
  function conducts(world, s, i, k) {
    if (s.junc.size) { const j = s.junc.get(i); if (j && (j.mask & (1 << k))) return true; }
    const list = conductTests[k];
    // (one try about them all - a try a test kept the step from being made fast)
    try {
      for (let t = 0; t < list.length; t += 1) if (list[t](world, i)) return true;
    } catch (err) { conductThrew += 1; s.stats.threw = conductThrew; }
    return false;
  }
  // (a cell's neighbours: its eight - a lane's one-row grade step joins its cells corner to corner,
  // WGM's enforceGrade - and a junction's next and last in its list)
  const nbr = new Int32Array(16);
  function neighbours(world, s, i, out = nbr) {
    const W = world.width, x = i % W, last = world.mat.length;
    let n = 0;
    const l = x > 0, r = x < W - 1, u = i >= W, d = i + W < last;
    if (l) out[n++] = i - 1;
    if (r) out[n++] = i + 1;
    if (u) { out[n++] = i - W; if (l) out[n++] = i - W - 1; if (r) out[n++] = i - W + 1; }
    if (d) { out[n++] = i + W; if (l) out[n++] = i + W - 1; if (r) out[n++] = i + W + 1; }
    const j = s.junc.size ? s.junc.get(i) : undefined;
    if (j) for (const t of j.links) if (n < 16) out[n++] = t;
    return n;
  }
  function kindTest(kind, fn) {
    const k = kindIndex(kind), list = conductTests[k];
    list.push(fn);
    return () => { const at = list.indexOf(fn); if (at >= 0) list.splice(at, 1); };
  }
  // (cells listed one after another are neighbours; kinds: a list of them, or one. Under a key - a
  // line's owner id, a root's - so drop(world, key) takes all of that key's away at once)
  function addJunction(s, cells, mask) {
    for (let q = 0; q < cells.length; q += 1) {
      const i = cells[q], j = s.junc.get(i) || { mask: 0, links: [] };
      j.mask |= mask;
      if (q > 0 && !j.links.includes(cells[q - 1])) j.links.push(cells[q - 1]);
      if (q < cells.length - 1 && !j.links.includes(cells[q + 1])) j.links.push(cells[q + 1]);
      s.junc.set(i, j);
    }
  }
  function junction(world, cells, kinds, key = '') {
    const s = conductState(world);
    let mask = 0;
    for (const kd of [].concat(kinds)) mask |= 1 << kindIndex(kd);
    const list = s.juncBy.get(key) || [];
    list.push({ cells: Array.from(cells), mask });
    s.juncBy.set(key, list);
    addJunction(s, cells, mask);
    s.fieldVer += 1;
    if (!s.pending.has(key)) for (let k = 0; k < s.nk; k += 1) if (mask & (1 << k)) s.again[k] = true;
  }
  // (a key dropped and laid again - WGM's rewire, every line a few times a minute - weighed against
  // what it was at the step: the same, nothing to do; takers gone or come, the field mended where
  // they are; its junctions changed, its kinds filled again. Dropped and laid again in a tick, a
  // line no longer fills its kinds' fields over the whole world each time)
  function keyNow(s, key) {
    const sinks = new Map();
    for (const [i, l] of s.sinks) for (const e of l) if (e.key === key) sinks.set(i, (sinks.get(i) || 0) | (1 << e.k));
    const j = s.juncBy.get(key);
    let mask = 0;
    if (j) for (const c of j) mask |= c.mask;
    return { sinks, junc: j ? JSON.stringify(j) : '', mask };
  }
  function settleKeys(world, s) {
    if (!s.pending.size) return;
    const touched = [new Set(), new Set(), new Set(), new Set()];
    for (const [key, was] of s.pending) {
      const now = keyNow(s, key);
      if (now.junc !== was.junc) for (let k = 0; k < s.nk; k += 1) if ((now.mask | was.mask) & (1 << k)) s.again[k] = true;
      for (const l of [was.sinks, now.sinks]) for (const [i, m] of l) for (let k = 0; k < s.nk; k += 1) if (m & (1 << k)) touched[k].add(i);
    }
    s.pending.clear();
    // (each cell the keys had or have a taker at: taking now and not in the field, mended in; in it and
    // taking no more, let go - as reconcile; the same as before, nothing)
    for (let k = 0; k < s.nk; k += 1) {
      const f = s.field[k], less = [], more = [];
      for (const i of touched[k]) { const on = !!sinkOf(s, i, k), d = f.get(i); if (on && d !== 0) more.push(i); else if (!on && d === 0) less.push(i); }
      if (less.length) fieldLess(world, s, k, less);
      if (more.length && !s.again[k]) fieldMore(world, s, k, more);
    }
  }
  // A taker at cell i of `kind`: onArrive(world, side, kind, i) as a quantum reaches it. (A handle to
  // take it away; or drop its key.)
  // Item 22 (the user's, 2026-12-10: each taker takes only its share, the rest passes on, so a cut
  // matters along the whole line): opts { group, share, pool, every } - the takers of a group (a core's
  // two ports, one) take `share` of cargo (by amount) a round, then are no takers till the round starts
  // again; a pool's round starts again as soon as every group of it has its share (an intact line: each
  // taker its share in turn, nothing held back), or after `every` seconds whatever (a cut line: what is
  // past the cut never fills - the takers before it a share an `every`, the sources held back). A
  // group's count outlives its takers dropped and laid again (a line rewired); one with none left goes
  // at its pool's next round. Without opts, a taker as before - always taking.
  function sink(world, i, kind, onArrive, key = '', opts) {
    const s = conductState(world), k = kindIndex(kind), list = s.sinks.get(i) || [];
    const entry = { k, onArrive, key, g: opts && opts.group != null ? groupFor(s, k, opts, world.tick || 0) : null };
    if (entry.g) { entry.g.refs += 1; entry.g.cells.add(i); }
    list.push(entry);
    s.sinks.set(i, list);
    s.fieldVer += 1;
    if (!s.pending.has(key)) s.again[k] = true;
    return () => { const l = s.sinks.get(i); if (!l) return; const at = l.indexOf(entry); if (at >= 0) { l.splice(at, 1); unref(entry, i); } if (!l.length) s.sinks.delete(i); s.again[k] = true; s.fieldVer += 1; };
  }
  const unref = (e, i) => { if (e.g) { e.g.refs -= 1; e.g.cells.delete(i); } };
  const ROUND_EVERY = 20;     // s: a pool's round starts again after this at most, its groups not saying
  function groupFor(s, k, opts, tick) {
    const gk = `${k}:${opts.group}`, pk = `${k}:${opts.pool ?? opts.group}`;
    let p = s.pools.get(pk);
    if (!p) { p = { k, name: opts.pool ?? opts.group, groups: new Set(), startedAt: tick, rounds: 0, every: ROUND_EVERY }; s.pools.set(pk, p); }
    let g = s.groups.get(gk);
    if (!g) { g = { k, name: opts.group, share: Infinity, taken: 0, on: true, refs: 0, pool: p, cells: new Set(), credit: Infinity }; s.groups.set(gk, g); }
    if (g.pool !== p) { g.pool.groups.delete(g); g.pool = p; }
    p.groups.add(g);
    if (opts.share > 0) { g.share = opts.share; g.credit = Math.min(g.credit, g.share); }
    if (opts.every > 0) p.every = opts.every;
    return g;
  }
  // The ROUNDS are the game's (the user's choice, 2026-12-11, after both were measured: rounds 20 s,
  // the supplies income 13-22% under item 15's against 25-30% by rate). Kept behind the switch, to
  // compare - flags=SHARE_ROUNDS:0 - a RATE a taker: each group earns its share over its pool's `every`,
  // a little at a time, into a credit held to one share; it takes while it has credit, stops at none,
  // and takes again once it has earned back RATE_ON of a share. Nobody waits for anybody, but its rates
  // do not follow the supply as rounds do (a round opens as soon as all are served): what the rates
  // together fall short of it backs up at the sources.
  const RATE_ON = 0.25, RATE_EVERY = 6;   // (of a share; ticks between the credits' earning)
  if (PW.SHARE_ROUNDS === undefined) PW.SHARE_ROUNDS = true;
  const rateMode = () => !PW.SHARE_ROUNDS;
  // (a pool's round begun again: every group of it taking from nothing - their takers in the field
  // again at once; those with no takers left gone)
  function reopen(world, s, p, tick) {
    const back = [];
    for (const g of p.groups) {
      if (g.refs <= 0) { p.groups.delete(g); s.groups.delete(`${g.k}:${g.name}`); continue; }
      if (!g.on) for (const i of g.cells) back.push(i);
      g.taken = 0; g.on = true;
    }
    p.rounds += 1; p.startedAt = tick; s.stats.rounds += 1;
    if (back.length) fieldMore(world, s, p.k, back);
  }
  // (a group's cargo taken: full, it stops taking - its takers out of the field at once - and its pool,
  // every group of it full, begins again)
  function took(world, s, g, amount, tick) {
    g.taken += amount;
    if (rateMode()) {
      g.credit -= amount;
      if (g.credit <= 0 && g.on) { g.on = false; s.stats.switches += 1; fieldLess(world, s, g.k, [...g.cells]); }
      return;
    }
    if (g.taken < g.share || !g.on) return;
    g.on = false; s.stats.switches += 1;
    for (const o of g.pool.groups) if (o.on && o.refs > 0) { fieldLess(world, s, g.k, [...g.cells]); return; }
    reopen(world, s, g.pool, tick);
  }
  // (each second: a pool whose round has gone on `every` seconds begins again - or, by rate, every
  // RATE_EVERY ticks each group earns its credit, and one stopped with RATE_ON of a share takes again;
  // a group with no takers left goes)
  function roundsStep(world, s, tick) {
    if (!s.groups.size) return;
    if (rateMode()) {
      if (tick % RATE_EVERY !== 0) return;
      let back = null;
      for (const [gk, g] of s.groups) {
        if (g.refs <= 0) { g.pool.groups.delete(g); s.groups.delete(gk); continue; }
        if (g.share === Infinity) continue;
        g.credit = Math.min(g.share, g.credit + g.share / g.pool.every * RATE_EVERY / 60);
        if (!g.on && g.credit >= g.share * RATE_ON) {
          g.on = true;
          (back || (back = [[], [], [], []]))[g.k].push(...g.cells);
        }
      }
      if (back) for (let k = 0; k < s.nk; k += 1) if (back[k].length) fieldMore(world, s, k, back[k]);
      return;
    }
    if (tick % 60 === 0) for (const p of s.pools.values()) if (tick - p.startedAt >= p.every * 60) reopen(world, s, p, tick);
  }
  // A kind's field mended where its takers changed, not filled again - a group gone full, its cells no
  // takers; a round begun again, takers again: only the cells whose way led to them are worked (a
  // line's taker: the lane up to its neighbours' halfway, and what fed it). Past FIELD_LOCAL cells the
  // kind is filled again as well; a fill under way is mended to the takers as they are when it is done
  // (see reconcile).
  const FIELD_LOCAL = 4000;   // (cells a mend works in a tick, at most - about a millisecond; past it, a fill, budgeted)
  const nbA = new Int32Array(16);
  const refreshAt = (s, f, i) => { const q = s.occ.get(i); if (q !== undefined) { const d = f.get(i); s.dist[q] = d === undefined ? Infinity : d; } };
  // (takers gone: every cell whose steps ran up from them - and up from those, a step a cell - let go;
  // then given its steps again from what is left, nearest first. A cell not let go keeps a way down to
  // a taker still there: had any of its ways gone, it would have been let go)
  // (cut: cells that conduct no more - let go with every cell whose steps ran up from them, the cut
  // cells themselves given none again)
  function fieldLess(world, s, k, cells, cut = null) {
    s.fieldVer += 1;
    const f = s.field[k], gone = new Set(), stack = [];
    if (cut) for (const i of cut) { const d = f.get(i); if (d === undefined || d === 0) continue; f.unset(i); gone.add(i); stack.push(i, d); }
    for (const i of cells) if (f.get(i) === 0 && !sinkOf(s, i, k)) { f.unset(i); gone.add(i); stack.push(i, 0); }
    while (stack.length) {
      const dc = stack.pop(), c = stack.pop(), n = neighbours(world, s, c, nbA);
      for (let t = 0; t < n; t += 1) {
        const m = nbA[t];
        if (f.get(m) !== dc + 1) continue;
        f.unset(m); gone.add(m); stack.push(m, dc + 1);
      }
      if (gone.size > FIELD_LOCAL) { s.again[k] = true; break; }
    }
    const buckets = new Map();
    let lo = Infinity, hi = -1;
    const put = (d, i) => { let b = buckets.get(d); if (!b) buckets.set(d, (b = [])); b.push(i); if (d < lo) lo = d; if (d > hi) hi = d; };
    if (cut) for (const i of cut) gone.delete(i);
    for (const c of gone) {
      let best = Infinity;
      const n = neighbours(world, s, c, nbA);
      for (let t = 0; t < n; t += 1) { const d = f.get(nbA[t]); if (d !== undefined && d + 1 < best) best = d + 1; }
      if (best < Infinity) put(best, c);
    }
    for (let d = lo; d <= hi; d += 1) {
      const b = buckets.get(d);
      if (!b) continue;
      for (const c of b) {
        if (f.get(c) !== undefined) continue;
        f.set(c, d);
        const n = neighbours(world, s, c, nbA);
        for (let t = 0; t < n; t += 1) { const m = nbA[t]; if (gone.has(m) && f.get(m) === undefined) put(d + 1, m); }
      }
    }
    if (cut) for (const i of cut) { gone.add(i); refreshAt(s, f, i); }
    for (const c of gone) refreshAt(s, f, c);
    s.stats.local = (s.stats.local || 0) + gone.size;
  }
  // (a fill done: its takers as they are now, not as they were when it began - those gone full since
  // let go, those opened again since spread out from)
  function reconcile(world, s, k) {
    const f = s.field[k], off = [], on = [];
    for (const [i, l] of s.sinks) {
      let any = false, active = false;
      for (const e of l) if (e.k === k) { any = true; if (!e.g || e.g.on) active = true; }
      if (!any) continue;
      const d = f.get(i);
      if (active && d !== 0) on.push(i); else if (!active && d === 0) off.push(i);
    }
    if (off.length) fieldLess(world, s, k, off);
    // (takers laid since it began - a fill to come takes them in, a millisecond's mend not spent on them)
    if (on.length && !s.again[k]) fieldMore(world, s, k, on);
  }
  // (takers back: their steps spread out from them over every cell they come nearer. grown: cells that
  // conduct now - each its steps from its neighbours', spread the same way)
  function fieldMore(world, s, k, cells, grown = null) {
    s.fieldVer += 1;
    const f = s.field[k], queue = [];
    for (const i of cells) if (sinkOf(s, i, k) && f.get(i) !== 0) { f.set(i, 0); queue.push(i); refreshAt(s, f, i); }
    if (grown) {
      // (looked at before and found no conductor: looked at again)
      for (const i of grown) if (!f.has(i)) f.unset(i);
      for (const i of grown) {
        if (f.has(i) || !conducts(world, s, i, k)) continue;
        let best = Infinity;
        const n = neighbours(world, s, i, nbA);
        for (let t = 0; t < n; t += 1) { const d = f.get(nbA[t]); if (d !== undefined && d + 1 < best) best = d + 1; }
        if (best < Infinity) { f.set(i, best); queue.push(i); refreshAt(s, f, i); }
      }
    }
    for (let h = 0; h < queue.length; h += 1) {
      const c = queue[h], d = f.get(c) + 1, n = neighbours(world, s, c, nbA);
      for (let t = 0; t < n; t += 1) {
        const m = nbA[t], dm = f.get(m);
        if (dm === undefined) {
          if (f.seen(m)) continue;
          if (!conducts(world, s, m, k)) { f.no(m); continue; }
        } else if (dm <= d) continue;
        f.set(m, d); queue.push(m); refreshAt(s, f, m);
      }
      if (queue.length > FIELD_LOCAL) { s.again[k] = true; break; }
    }
    s.stats.local = (s.stats.local || 0) + queue.length;
  }
  function groupInfo(world, kind, name) {
    const s = world.conduct, g = s && s.groups.get(`${kindIndex(kind)}:${name}`);
    return g ? { share: g.share, taken: g.taken, on: g.on, refs: g.refs, pool: g.pool.name, credit: g.credit } : null;
  }
  function poolInfo(world, kind, name) {
    const s = world.conduct, p = s && s.pools.get(`${kindIndex(kind)}:${name}`);
    if (!p) return null;
    let full = 0;
    for (const g of p.groups) if (!g.on) full += 1;
    return { groups: p.groups.size, full, rounds: p.rounds, startedAt: p.startedAt, every: p.every };
  }
  // (every junction and taker under the key gone - the junctions' cells made again from the rest)
  function drop(world, key) {
    const s = conductState(world);
    // (what it was, kept till the step weighs what it is laid again as - see settleKeys)
    if (!s.pending.has(key)) s.pending.set(key, keyNow(s, key));
    s.fieldVer += 1;
    const gone = s.juncBy.get(key);
    if (gone) {
      s.juncBy.delete(key);
      s.junc.clear();
      for (const list of s.juncBy.values()) for (const c of list) addJunction(s, c.cells, c.mask);
    }
    for (const [i, l] of s.sinks) {
      const kept = l.filter((e) => e.key !== key);
      if (kept.length === l.length) continue;
      for (const e of l) if (e.key === key) unref(e, i);
      if (kept.length) s.sinks.set(i, kept); else s.sinks.delete(i);
    }
  }
  // (a taker of the kind at cell i, taking now - a group's while it has not its share)
  const sinkOf = (s, i, k) => { const l = s.sinks.get(i); if (!l) return null; for (const e of l) if (e.k === k && (!e.g || e.g.on)) return e; return null; };
  // (the conductors changed - cut, mended: the fields filled again - of the kinds given, or all. Given
  // the cells that changed, mended where they are instead (item 22 - a line's lanes stamped again, a
  // few cells, filled the three fields over the whole world: a third of the step, WGM's lines full):
  // those that conduct no more let go, with whatever ran up from them; those that conduct now given
  // their steps and spread from. A fill under way or to come: filled again, as before)
  function dirty(world, kinds, cells) {
    const s = conductState(world);
    for (let k = 0; k < s.nk; k += 1) {
      if (kinds != null && ![].concat(kinds).some((kd) => kindIndex(kd) === k)) continue;
      // (an unused root fading - see fading: its far end taken, a fill of its kind on its way. Only the
      // far end of the field - no step of what conducts goes on through it - it is taken out of the field
      // in use at once and the fill goes on: no step of the rest went by it, and the fill finds it gone.
      // Filled again for each, a fading root's kind was filled over and over, the fills of the kinds after
      // it starved of their budget: three seeds' income, SM -26% and water -49%, back to +3% and +2.5%)
      if (s.fadeCut === true && cells && (s.job[k] || s.again[k]) && farEnds(world, s, k, cells)) continue;
      if (!cells || s.job[k] || s.again[k]) { s.again[k] = true; continue; }
      const f = s.field[k], cut = [], grown = [];
      for (const i of cells) {
        const on = !!sinkOf(s, i, k) || conducts(world, s, i, k);
        if (f.has(i)) { if (!on) cut.push(i); } else if (on) grown.push(i);
      }
      if (cut.length) fieldLess(world, s, k, [], cut);
      if (grown.length && !s.again[k]) fieldMore(world, s, k, [], grown);
    }
  }
  // (cells of kind k's field gone that no step of what still conducts goes on through - each its far end:
  // none of its neighbours that conduct further from the takers - taken out of the field in use; false,
  // and nothing taken, if one is not, or a cell came to conduct)
  function farEnds(world, s, k, cells) {
    const f = s.field[k], cut = [];
    for (const i of cells) {
      const on = !!sinkOf(s, i, k) || conducts(world, s, i, k);
      if (!f.has(i)) { if (on) return false; continue; }
      if (on) continue;
      const d = f.get(i), n = neighbours(world, s, i, nbA);
      for (let t = 0; t < n; t += 1) { const j = nbA[t], dj = f.get(j); if (dj !== undefined && dj > d && conducts(world, s, j, k)) return false; }
      cut.push(i);
    }
    if (cut.length) fieldLess(world, s, k, [], cut);
    return true;
  }
  // (an unused root's cells fading - pw-grower's fade: what fn takes up is a far end of its field - see
  // dirty)
  function fading(world, fn) {
    const s = conductState(world);
    s.fadeCut = true;
    try { return fn(); } finally { s.fadeCut = false; }
  }
  // (cells grown on to a conductor of the kind - a root's tip laying on: their steps from the field's
  // at once, not the field filled again; it being filled, it finds them itself)
  function grew(world, cells, kind) {
    const s = conductState(world), k = kindIndex(kind);
    if (s.job[k] || s.again[k] || !cells.length) return;
    s.fieldVer += 1;
    const f = s.field[k];
    for (let round = 0, changed = true; changed && round < 4; round += 1) {
      changed = false;
      for (const i of cells) {
        if (!conducts(world, s, i, k)) continue;
        const was = f.get(i) ?? Infinity, n = neighbours(world, s, i);
        let best = was;
        for (let t = 0; t < n; t += 1) { const d = f.get(nbr[t]); if (d !== undefined && d + 1 < best) best = d + 1; }
        if (best < was) { f.set(i, best); changed = true; }
      }
    }
  }
  function grow(s) {
    const cap = s.cell.length * 2;
    const g = (A, T) => { const b = new T(cap); b.set(A); return b; };
    s.cell = g(s.cell, Int32Array); s.kind = g(s.kind, Uint8Array); s.acc = g(s.acc, Float32Array); s.dist = g(s.dist, Float64Array); s.seen = g(s.seen, Int32Array); s.amt = g(s.amt, Float64Array); s.prev = g(s.prev, Int32Array); s.wv = g(s.wv, Int32Array);
    { const w = new Int32Array(cap * 4).fill(-1); w.set(s.w); s.w = w; }
  }
  function reach(s, k, i, tick) { s.reached[k].set(i, tick); }
  // (a quantum of `amount` - a lane's packet's 1; a root's, the ore cell it took: see pw-roots)
  function inject(world, i, kind, side, amount = 1) {
    const s = conductState(world), k = kindIndex(kind);
    if (s.n >= CONDUCT_MAX) { s.stats.choked += 1; return false; }
    if (s.occ.has(i) || !conducts(world, s, i, k)) return false;
    if (s.n >= s.cell.length) grow(s);
    const q = s.n++;
    s.cell[q] = i; s.kind[q] = k; s.side[q] = side; s.acc[q] = 0; s.seen[q] = world.tick || 0; s.amt[q] = amount; s.prev[q] = -1; s.wv[q] = -1;
    const d = s.field[k].get(i);
    s.dist[q] = d === undefined ? Infinity : d;
    s.occ.set(i, q);
    reach(s, k, i, world.tick || 0);
    s.stats.injected += 1; s.stats.injectedAmt = (s.stats.injectedAmt || 0) + amount;
    return true;
  }
  function removeQ(s, q) {
    s.occ.delete(s.cell[q]);
    const last = --s.n;
    if (q !== last) {
      s.cell[q] = s.cell[last]; s.kind[q] = s.kind[last]; s.side[q] = s.side[last]; s.acc[q] = s.acc[last]; s.dist[q] = s.dist[last]; s.seen[q] = s.seen[last]; s.amt[q] = s.amt[last]; s.prev[q] = s.prev[last]; s.wv[q] = s.wv[last]; s.w.copyWithin(q * 4, last * 4, last * 4 + 4);
      s.occ.set(s.cell[q], q);
    }
    s.side.length = s.n;
  }
  function moveQ(s, q, to, tick) {
    s.occ.delete(s.cell[q]);
    s.prev[q] = s.cell[q];
    s.wv[q] = -1;
    s.cell[q] = to;
    s.occ.set(to, q);
    const d = s.field[s.kind[q]].get(to);
    s.dist[q] = d === undefined ? Infinity : d;
    s.seen[q] = tick;
  }
  function spill(world, s, q) {
    const k = s.kind[q], side = s.side[q], i = s.cell[q], W = world.width;
    if (k === 2) {
      // (water: a cell of it, in the open nearest - as the bore spills today)
      const x0 = i % W, y0 = (i / W) | 0;
      for (let r = 0; r <= 3; r += 1) for (let dy = -r; dy <= r; dy += 1) for (let dx = -r; dx <= r; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = x0 + dx, y = y0 + dy;
        if (x < 1 || y < 1 || x >= W - 1 || y >= world.height - 1) continue;
        if ((world.mat[y * W + x] & ID_MASK) === M.AIR) {
          set(world, x, y, M.WATER);
          s.stats.toWorld += s.amt[q];
          const tw = s.stats.toWorldBy || (s.stats.toWorldBy = {});
          tw[side] = (tw[side] || 0) + s.amt[q];
          removeQ(s, q);
          return;
        }
      }
    }
    s.stats.spilled[CONDUCT_KINDS[k]] += s.amt[q];
    const by = s.stats.spilledBy[side] || (s.stats.spilledBy[side] = zeroKinds());
    by[CONDUCT_KINDS[k]] += s.amt[q];
    removeQ(s, q);
  }
  // (its cell no longer conducts: to a free one of its kind within HAND_REACH - the nearest, by the
  // field's steps if they tie - or spilled)
  function handOff(world, s, q, tick) {
    const k = s.kind[q], i = s.cell[q], W = world.width, x0 = i % W, y0 = (i / W) | 0;
    for (let r = 1; r <= HAND_REACH; r += 1) {
      let best = -1, bestD = Infinity;
      for (let dy = -r; dy <= r; dy += 1) for (let dx = -r; dx <= r; dx += 1) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = x0 + dx, y = y0 + dy;
        if (x < 0 || y < 0 || x >= W || y >= world.height) continue;
        const j = y * W + x;
        if (s.occ.has(j) || !conducts(world, s, j, k)) continue;
        const d = s.field[k].get(j) ?? Infinity;
        if (best < 0 || d < bestD || (d === bestD && j < best)) { best = j; bestD = d; }
      }
      if (best >= 0) { moveQ(s, q, best, tick); s.stats.handed += 1; return true; }
    }
    spill(world, s, q);
    return false;
  }
  // (the fields: each kind's, filled breadth first from its takers over its conductors, FIELD_BUDGET
  // cells a tick; the old one used till the new is done)
  // (live, FIELD_MS of the tick at most, FIELD_LEAST cells at least; ?det=1 - the suites, the storm
  // hash - FIELD_BUDGET cells, the same every run)
  const FIELD_MS = 0.25, FIELD_LEAST = 400;
  // (each tick a different kind fills first - WGM's find 12-15, PS's yes: hm always first, a steady churn
  // of hm fills - roots fading, lanes stamped - took the whole budget tick after tick, and the sm and
  // water fills behind it never landed: a mended sm line's far takers starved (pw-conduct 6c with the
  // stage 3 growth on), the width-by-flow smoke lost 55-60% of its SM and water. Taking turns, each
  // kind LEADS - has the budget first - until its fill is done, then the lead passes to the next kind;
  // a kind with nothing to fill passes it at once. One fill at a time still finishes fast (the turns taken
  // tick by tick, all three crawled together, and the world's churn caught each mid-way: the fields never
  // stood settled), and none waits behind another kind's churn for more than one fill of each)
  function fieldStep(world, s) {
    let budget = PW.DETERMINISTIC ? FIELD_BUDGET : Infinity, done = 0;
    const t0 = PW.DETERMINISTIC ? 0 : performance.now();
    let first = s.fieldLead || 0;
    for (let n = 0; n < s.nk && !s.job[first] && !s.again[first]; n += 1) first = (first + 1) % s.nk;
    s.fieldLead = first;
    for (let turn = 0; turn < s.nk && budget > 0; turn += 1) {
      const k = (first + turn) % s.nk;
      if (!s.job[k] && s.again[k]) {
        s.again[k] = false;
        // (the next fill's number - run out, every tile of every field cleared and begun again)
        s.fieldGen += 1;
        if (s.fieldGen > 0x7ffe) { for (const f of [...s.field, ...s.spare]) { f.clear(); f.renew(0); } s.fieldGen = 1; for (let q = 0; q < s.nk; q += 1) if (q !== k) s.again[q] = true; }
        const dist = s.spare[k], queue = [];
        dist.renew(s.fieldGen);
        for (const i of s.sinks.keys()) if (sinkOf(s, i, k) && !dist.has(i)) { dist.set(i, 0); queue.push(i); }
        s.job[k] = { dist, queue, head: 0 };
      }
      const job = s.job[k];
      if (!job) continue;
      const dist = job.dist;
      while (job.head < job.queue.length && budget > 0) {
        const i = job.queue[job.head++], d = dist.get(i) + 1;
        budget -= 1; done += 1;
        if (!PW.DETERMINISTIC && (done & 63) === 0 && done >= FIELD_LEAST && performance.now() - t0 > FIELD_MS) budget = 0;
        const n = neighbours(world, s, i);
        for (let t = 0; t < n; t += 1) {
          const j = nbr[t];
          // (seen: given its steps, or looked at and found not to conduct - a lane's casing is a
          // neighbour of three of its cells)
          if (dist.seen(j)) continue;
          if (!conducts(world, s, j, k)) { dist.no(j); continue; }
          dist.set(j, d);
          job.queue.push(j);
        }
      }
      if (job.head >= job.queue.length) {
        s.spare[k] = s.field[k];
        s.field[k] = job.dist; s.job[k] = null; s.stats.fills += 1; s.fieldVer += 1;
        // (its fill done, the lead passes on)
        if (k === s.fieldLead) s.fieldLead = (k + 1) % s.nk;
        for (let q = 0; q < s.n; q += 1) if (s.kind[q] === k) { const d = job.dist.get(s.cell[q]); s.dist[q] = d === undefined ? Infinity : d; }
        // (the groups gone full or opened again while it was filled - WGM's find: the fill took its
        // takers as they were when it began - mended into it at once)
        reconcile(world, s, k);
      }
    }
  }
  // (the passing rule's partner for quantum q of kind k at cell here: a neighbour nearer q's taker, held by a quantum q2 of another
  // kind - one of the two energy - for which here is nearer its own taker than where it is; -1 none)
  function passer(world, s, q, k, here, dHere, n, field) {
    for (let t = 0; t < n; t += 1) {
      const j = nbr[t];
      if (j < 0) continue;
      const q2 = s.occ.get(j);
      if (q2 === undefined || s.kind[q2] === k || (k !== ENERGY_K && s.kind[q2] !== ENERGY_K)) continue;
      const d = field.get(j);
      if (d === undefined || d >= dHere) continue;
      const f2 = s.field[s.kind[q2]], dj = f2.get(j), dh = f2.get(here);
      if (dj === undefined || dh === undefined || dh >= dj) continue;
      if (!conducts(world, s, j, k) || !conducts(world, s, here, s.kind[q2])) continue;
      return q2;
    }
    return -1;
  }
  // (q and q2 trade cells: each a step - q2's taken as one of its moves)
  function passQ(s, q, q2, tick) {
    const a = s.cell[q], b = s.cell[q2];
    s.occ.delete(a); s.occ.delete(b);
    s.cell[q] = b; s.cell[q2] = a;
    s.occ.set(b, q); s.occ.set(a, q2);
    s.prev[q] = a; s.prev[q2] = b;
    s.dist[q] = s.field[s.kind[q]].get(b) ?? Infinity; s.dist[q2] = s.field[s.kind[q2]].get(a) ?? Infinity;
    s.seen[q] = tick; s.seen[q2] = tick;
    s.wv[q] = -1; s.wv[q2] = -1;
    if (s.acc[q2] >= 1) s.acc[q2] -= 1;
  }
  let order = new Int32Array(1024), dueD = new Float64Array(1024);
  const CELL_SPAN = 2 ** 26;   // (a world's cells, more than: the sort's key its steps times this, plus its cell - exact below 2^53; none, last)
  function conductStep(world, dt) {
    const s = world.conduct;
    if (!s) return;
    const t0 = performance.now(), tick = world.tick || 0, K = (PW.SCALE && PW.SCALE.k) || 1;
    settleKeys(world, s);
    roundsStep(world, s, tick);
    fieldStep(world, s);
    s.stats.fillMs = performance.now() - t0;
    if (s.n) {
      // (the ones due to move this tick, the nearest a taker first - ties by cell, the same every run)
      if (order.length < s.n) order = new Int32Array(s.cell.length);
      let m = 0;
      for (let q = 0; q < s.n; q += 1) {
        s.acc[q] += CONDUCT_SPEED[s.kind[q]] / K * dt;
        if (s.acc[q] >= 1) order[m++] = q;
        else if (tick - s.seen[q] >= HELD_LOOK) order[m++] = q;   // (its cell looked at now and then)
      }
      // (one number a quantum - its steps, then its cell - sorted as numbers, natively, not by a
      // comparing function: the same order)
      if (dueD.length < m) dueD = new Float64Array(order.length);
      for (let t = 0; t < m; t += 1) { const q = order[t], d = s.dist[q]; dueD[t] = (d < CELL_SPAN ? d : CELL_SPAN) * CELL_SPAN + s.cell[q]; }
      const due = dueD.subarray(0, m).sort();
      for (let u = 0; u < m; u += 1) {
        const at = due[u] % CELL_SPAN;
        let q = s.occ.get(at);
        if (q === undefined) continue;
        const k = s.kind[q];
        // (its own cell asked whether it still conducts now and then - held, or one move in eight - a
        // cell blown away under it found within half a second)
        if ((s.acc[q] < 1 || ((at + tick) & 7) === 0) && !conducts(world, s, at, k)) { if (!handOff(world, s, q, tick)) continue; q = s.occ.get(s.cell[q]) ?? q; }
        // (held last time, and since then neither the field, the takers nor the junctions changed and
        // none of the cells it waits on is free: held again, as looking it over would find - not looked over)
        if (s.wv[q] === s.fieldVer) {
          const b = q * 4;
          let free = false;
          for (let v = 0; v < 4; v += 1) { const c = s.w[b + v]; if (c < 0) break; if (!s.occ.has(c)) { free = true; break; } }
          if (!free) {
            s.seen[q] = tick;
            if (s.acc[q] >= 1) { s.acc[q] = 1; s.stats.held += 1; s.stats.waited = (s.stats.waited || 0) + 1; }
            continue;
          }
        }
        s.wv[q] = -1;
        s.seen[q] = tick;
        while (s.acc[q] >= 1) {
          const here = s.cell[q], e = sinkOf(s, here, k);
          if (e) {
            reach(s, k, here, tick);
            s.stats.arrived += 1;
            const side = s.side[q], amount = s.amt[q];
            s.stats.arrivedAmt = (s.stats.arrivedAmt || 0) + amount;
            { const by = s.stats.arrivedBy || (s.stats.arrivedBy = {}), b = by[side] || (by[side] = zeroKinds()); b[CONDUCT_KINDS[k]] = (b[CONDUCT_KINDS[k]] || 0) + amount; }
            removeQ(s, q);
            if (e.g) took(world, s, e.g, amount, tick);
            try { e.onArrive(world, side, CONDUCT_KINDS[k], here, amount); } catch (err) { conductThrew += 1; s.stats.threw = conductThrew; }
            q = -1;
            break;
          }
          // (the best of its free neighbours by the field - nearest a taker, ties by hash - asked whether it
          // still conducts only when chosen: a cell blown away since the field was filled is passed over)
          // (it keeps on its way (item 22, the rate a taker): where the field would turn it back the way it
          // came - a taker behind it taking again, the field mended - it goes on to the next it may, a
          // step up the field if need be, so what has passed a taker is not drawn back to it but runs on
          // to those further; only at the end of its way, nothing on to go to, does it turn)
          // (its own cell's steps read off the field as it is now - the cached s.dist can lag a mend that did not reach its cell: a
          // quantum holding a 0 where the field now said 1 saw no neighbour nearer than 0, held with nothing to wait on, and never moved -
          // HM parked on the SM and water takers' cells at a capital intake riser's mouth, its own taker free beside it, and the line's
          // water stood behind it back to the pump: WGM's sizes head, s3 at 44 s, pw-pipe-shares, 12-21)
          const field = s.field[k], dLive = field.get(here), dHere = dLive === undefined ? Infinity : dLive, n = neighbours(world, s, here), prev = s.prev[q];
          s.dist[q] = dHere;
          let best = -1, bestD = dHere, cut = false;
          for (let pass = 0; pass < 3; pass += 1) {
            best = -1; bestD = dHere;
            // (ties by hash, worked out only for a tie)
            let bestH = -1, fwd = -1, fwdD = Infinity, fwdH = -1, back = false;
            for (let t = 0; t < n; t += 1) {
              const j = nbr[t];
              if (j < 0) continue;
              const d = field.get(j);
              if (d === undefined || s.occ.has(j)) continue;
              if (j === prev) { if (d < dHere) back = true; continue; }
              if (d < dHere) {
                if (best < 0 || d < bestD) { best = j; bestD = d; bestH = -1; }
                else if (d === bestD) { if (bestH < 0) bestH = hash3(best, tick, 0x5c); const h = hash3(j, tick, 0x5c); if (h < bestH) { best = j; bestH = h; } }
              }
              if (fwd < 0 || d < fwdD) { fwd = j; fwdD = d; fwdH = -1; }
              else if (d === fwdD) { if (fwdH < 0) fwdH = hash3(fwd, tick, 0x5c); const h = hash3(j, tick, 0x5c); if (h < fwdH) { fwd = j; fwdH = h; } }
            }
            if (best < 0 && back) { best = fwd >= 0 ? fwd : prev; bestD = fwd >= 0 ? fwdD : field.get(prev); }
            // (none free nearer its taker: one held by ENERGY coming the other way - or by another kind, it energy - the two pass)
            if (best < 0 && s.nk > ENERGY_K && pass === 0) {
              const swap = passer(world, s, q, k, here, dHere, n, field);
              if (swap >= 0) { passQ(s, q, swap, tick); s.acc[q] -= 1; s.stats.moved += 1; s.stats.passed = (s.stats.passed || 0) + 1; best = -2; break; }
            }
            // (a taker's own cell takes it whatever it is made of - a core's place, a riser's mouth)
            if (best < 0 || sinkOf(s, best, k) || conducts(world, s, best, k)) break;
            for (let t = 0; t < n; t += 1) if (nbr[t] === best) nbr[t] = -1;
            best = -1; cut = true;
          }
          // (held: what it waits on kept - its neighbours nearer a taker than it, every one taken (the way
          // back among them: free, it turns), none passed over as no conductor - so it is not looked over
          // again till one is free or the field, the takers or the junctions change: a stalled lane of
          // thousands looked over every tick was the most of the step, WGM's lines full. Four at most)
          if (best === -2) continue;
          if (best < 0) {
            s.acc[q] = Math.min(s.acc[q], 1); s.stats.held += 1;
            const b = q * 4;
            let c = 0;
            if (!cut) for (let t = 0; t < n && c <= 4; t += 1) { const j = nbr[t], d = field.get(j); if (d !== undefined && d < dHere) { if (c < 4) s.w[b + c] = j; c += 1; } }
            if (cut || c > 4) s.wv[q] = -1;
            else { if (c < 4) s.w[b + c] = -1; s.wv[q] = s.fieldVer; }
            break;
          }
          moveQ(s, q, best, tick);
          s.acc[q] -= 1;
          s.stats.moved += 1;
        }
        if (q >= 0 && s.acc[q] >= 1) s.acc[q] = Math.min(s.acc[q], 1);
      }
    }
    const ms = performance.now() - t0;
    s.stats.ms = ms; if (ms > s.stats.msMax) s.stats.msMax = ms;
  }
  function inTransit(world, kind, box, side) {
    const s = world.conduct;
    if (!s) return 0;
    const k = kind == null ? -1 : kindIndex(kind), W = world.width;
    let n = 0;
    for (let q = 0; q < s.n; q += 1) {
      if (k >= 0 && s.kind[q] !== k) continue;
      if (side !== undefined && s.side[q] !== side) continue;
      if (box) { const i = s.cell[q], x = i % W, y = (i / W) | 0; if (x < box.x0 || x > box.x1 || y < box.y0 || y > box.y1) continue; }
      n += s.amt[q];
    }
    return n;   // (the amount: a lane's quantum 1, a root's its ore cell's)
  }
  // (has a quantum of the kind reached taker i - or been put in at i: the tick it last did, or -1. A
  // line's flowing - its front come to its takers)
  function front(world, i, kind) { const s = world.conduct; if (!s) return -1; const t = s.reached[kindIndex(kind)].get(i); return t === undefined ? -1 : t; }
  function eachQuantum(world, fn) { const s = world.conduct; if (!s) return; for (let q = 0; q < s.n; q += 1) fn(s.cell[q], CONDUCT_KINDS[s.kind[q]], s.side[q], s.amt[q]); }
  // (what is in cell `from` carried to `to` - its amount, side and pace kept - if `to` takes its kind
  // (conducts it, or is a taker of it) and is free: a line's bore taken up and laid again rows off,
  // its cargo laid with it - WGM's carryColumn. False: left where it is, for the step's hand-off)
  function moveQuantum(world, from, to) {
    const s = world.conduct;
    if (!s || from === to) return false;
    const q = s.occ.get(from);
    if (q === undefined || s.occ.has(to)) return false;
    const k = s.kind[q];
    if (!sinkOf(s, to, k) && !conducts(world, s, to, k)) return false;
    moveQ(s, q, to, world.tick || 0);
    s.prev[q] = -1;
    return true;
  }
  function distAt(world, i, kind) { const s = world.conduct; if (!s) return undefined; return s.field[kindIndex(kind)].get(i); }
  function settled(world) { const s = world.conduct; return !s || (s.job.every((j) => !j) && s.again.every((a) => !a)); }
  PW.conduct = {
    KINDS: CONDUCT_KINDS, get SPEED() { return CONDUCT_SPEED.map((v) => v / ((PW.SCALE && PW.SCALE.k) || 1)); }, MAX: CONDUCT_MAX,
    kindTest, junction, sink, drop, inject, dirty, grew, step: conductStep, inTransit, front, each: eachQuantum, distAt, settled, move: moveQuantum,
    group: groupInfo, pool: poolInfo, ROUND_EVERY, RATE_ON, get mode() { return rateMode() ? 'rate' : 'rounds'; },
    conducts: (world, i, kind) => conducts(world, conductState(world), i, kindIndex(kind)),
    fading,
    state: conductState,
  };
  // Item 15's flip (the user's go, 2026-12-10): cargo is conducted along the wires by default - the
  // lanes, the roots and their junctions one system; flags=PIPE_WAVE:0 keeps the old packet mover.
  if (PW.PIPE_WAVE === undefined) PW.PIPE_WAVE = true;
})();
