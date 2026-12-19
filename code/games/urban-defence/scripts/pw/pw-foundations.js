'use strict';
// Slope-adaptive building bases. A building placed on uneven ground keeps the ground as it is
// around it: its floor is set at a level between the high and the low ground, the uphill part is
// cut into the hill behind a retaining wall with steps down a sunken forecourt to the door, and
// the downhill part stands on a structure down to the slope, with a stage beyond the wall and
// steps down to the ground. Each faction builds these its own way:
//   asian  - downhill: a kake-zukuri stage (as at Kiyomizu-dera): a grid of tall timber pillars
//            locked by horizontal nuki tie-beams on stone footings; uphill: an ishigaki wall of big
//            irregular stones, battered in a fan curve (steep at the top, flaring at the foot).
//   gothic - downhill: a vaulted undercroft, an arcade of pointed arches on masonry piers, with
//            stepped buttresses walking down the hill; uphill: a coursed ashlar wall with
//            buttresses and a sloped base course.
//   modern - downhill: slender concrete pilotis under a cantilevered deck, cross-braced in steel
//            when tall; uphill: a board-formed concrete wall with tie-back anchor plates and weep
//            holes, and a steel railing.
// The cores' vaults hang under the floor with it: in the ground, or among a stage's piers.
(function () {
  const PW = window.PW;
  const { M, FLAG, ID_MASK } = PW;
  // (the rescale, PW.SCALE: a length in today's cells at this scale - L(n) a distance, Li(n) in whole
  // cells, never under 1; both n at the default)
  const SCALE_K = (PW.SCALE && PW.SCALE.k) || 1;
  const L = (n) => n / SCALE_K;
  const Li = (n) => (SCALE_K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / SCALE_K)));
  const K = PW.buildingKit;
  const { STYLES, tone, mix } = K;
  const rgb = (c) => PW.abgr(Math.max(0, Math.min(255, c[0])) | 0, Math.max(0, Math.min(255, c[1])) | 0, Math.max(0, Math.min(255, c[2])) | 0);

  const FLAT = Li(3);          // ground within this of the floor counts as level
  const PLINTH = Li(6);        // a gap up to this under the floor is filled with a solid plinth
  const CUT_MAX = Li(64);      // deepest cut into a hill (about 4.5 m of retaining wall)
  const CUT_MAX_HANGAR = Li(96);   // a hangar is dug in deeper to keep its door at grade
  const EMBED = Li(3);         // footings go this far into the ground
  const COURT_MAX = Li(48);    // widest sunken forecourt in front of a retaining wall (about 3.4 m)
  const COURT_MIN = Li(16);    // the narrow area left in front of a wall climbed by a ladder
  const REACH = Li(400);       // how far either side of a lot the natural ground is remembered
  // THE SLOPE SEAT (the user's 12-19, Checklist turn 308: no cliff under a building on a slope - the plan
  // approved turn 316). A building on a sloped site, under the layers, takes no flat plate: its flat floor
  // stands at the TOP of its site, in the back grid, on stilts down to the slope; the middle - the ground
  // men and hulls walk - keeps its natural line under a thin made-ground skin.
  const STILT_MAX = Li(120);   // the tallest stilts a seat stands on; a deeper drop refuses the site
  const STILT_EVERY = Li(10), STILT_W = Li(3), BEAM_H = Li(4), SKIN = Li(2);
  const STYLE = {
    asian: { bias: 0.2, supportMax: Li(170), stage: Li(22), deck: Li(3) },
    gothic: { bias: 0.5, supportMax: Li(130), stage: Li(10), deck: Li(5) },
    modern: { bias: 0.35, supportMax: Li(150), stage: Li(14), deck: Li(4) },
  };
  // Every foundation is the dead machine god's own work (the user's lore: the cores are the
  // DMG's gifts, given to build great, strong cities and armies) - so whatever FORM each style's
  // base takes to meet the terrain (battered walls, stone stages, anchored concrete), its
  // MATERIAL is the one gun-metal plate-and-concrete of the core beds and the gallery between
  // them. The faction's own colours begin above the ground line.
  const C = {
    asian: { post: [86, 90, 98], postLit: [112, 118, 126], postDark: [58, 60, 66], beam: [74, 78, 86], beamLit: [104, 110, 118],
      boards: [96, 100, 106], stone: [[104, 108, 114], [92, 96, 102], [118, 122, 128], [80, 84, 90]], joint: [48, 50, 56], footing: [96, 100, 106] },
    gothic: { stone: [100, 104, 112], stoneLit: [122, 126, 134], stoneDark: [72, 76, 84], joint: [56, 58, 64], vault: [38, 40, 46], rib: [66, 70, 78] },
    modern: { concrete: [108, 112, 118], concreteLit: [132, 136, 142], concreteDark: [84, 88, 94], board: [98, 102, 108],
      anchor: [66, 70, 78], bolt: [150, 156, 164], weep: [42, 44, 48], steel: [96, 102, 110], steelDark: [62, 66, 74], glass: [140, 170, 180] },
  };

  // ---- Cells ----------------------------------------------------------------------------------------
  // The doorway spans of the canvas being placed (world columns and rows): the works never fill
  // an opening - a plinth riding a terrain step rose five rows into a bastion's vehicle gate and
  // four over a population door's sill (PS's survey, 2026-12-06). The sill UNDER an opening's
  // bottom still bears; only the open rows are refused.
  let doorSpans = null;
  function put(world, x, y, mat, color, owner) {
    if (x < 1 || y < 1 || x >= world.width - 1 || y >= world.height - 1) return;
    if (doorSpans) { for (let k = 0; k < doorSpans.length; k += 1) { const d = doorSpans[k]; if (x >= d.x0 && x <= d.x1 && y >= d.top && y <= d.bottom) return; } }
    // N83: never over the supply bundle - its casing and its carved lanes alike. The
    // wall parts around the pipe; the pipe sleeves on through the works.
    const was = PW.get(world, x, y) & ID_MASK;
    if (was === M.PIPE || (PW.getFlags(world, x, y) & PW.FLAG.HOLLOW)) return;
    // (water where the works go is never destroyed: it is lifted to the top of its column, as the
    // crews' restore does - PS's find: a lot by the shore laid its under-structure over 21 cells of
    // the lake on seed 7 at k=2)
    // (shut in under works already laid over it, it goes to the lake's surface beside, nearest first)
    if (was === M.WATER) {
      const cell = PW.get(world, x, y);
      let lifted = false;
      for (let d = 0; d <= Li(96); d += 1) {
        let done = false;
        for (const cx of d ? [x - d, x + d] : [x]) {
          if (cx < 1 || cx >= world.width - 1) continue;
          let top = y;
          if ((PW.get(world, cx, top) & ID_MASK) !== M.WATER && cx !== x) continue;
          while (top > 1 && (PW.get(world, cx, top - 1) & ID_MASK) === M.WATER) top -= 1;
          if ((PW.get(world, cx, top - 1) & ID_MASK) === M.AIR) { PW.set(world, cx, top - 1, cell, { quiet: true }); done = true; break; }
        }
        if (done) { lifted = true; break; }
      }
      // (a pocket shut in all round - no open surface to it within reach: the cell goes up its own
      // column to the first open cell over it, and falls back from there - never lost: pw-fire at k=2
      // seed 7 with the 22-cell storey, 4 cells)
      if (!lifted) {
        for (let up = y - 1; up > 1 && y - up <= Li(400); up -= 1) {
          if ((PW.get(world, x, up) & ID_MASK) === M.AIR) { PW.set(world, x, up, cell, { quiet: true }); break; }
        }
      }
    }
    PW.set(world, x, y, mat, { quiet: true });
    PW.setLayer(world, 'paint', x, y, rgb(color));
    PW.setLayer(world, 'deco', x, y, 0);
    if (owner) PW.setOwner(world, x, y, owner);
  }
  function dig(world, x, y) {
    const id = PW.get(world, x, y) & ID_MASK;
    if (id === M.PIPE || (PW.getFlags(world, x, y) & PW.FLAG.HOLLOW)) return;   // N83: the bundle stands
    if (id !== M.AIR && id !== M.BEDROCK) PW.set(world, x, y, M.AIR, { quiet: true });
    PW.setLayer(world, 'deco', x, y, 0);
  }
  function deco(world, x, y, color, owner) {
    if ((PW.get(world, x, y) & ID_MASK) !== M.AIR) return;
    PW.setLayer(world, 'deco', x, y, rgb(color));
    if (owner) PW.setOwner(world, x, y, owner);
  }
  const ground = (world, x) => world.groundTop[Math.max(0, Math.min(world.width - 1, x))];
  // The LAND a lot is planned on (the user's option A, 2026-12-01: building generation must not
  // raise the land). groundTop counts whatever stands on a column - a neighbour's works, a heap, a
  // bank left by an earlier seat, the capital's terraces - and a lot planned on it was founded up
  // over its neighbours (k=2 seed 7: lots 50 rows apart on level land, stairs and stage piers on
  // the lane). The land is the column's first unowned earth that is not a loose heap (rubble,
  // debris, wreck, slumped soil). (A clamp to the land the world was made with was tried and
  // dropped: suites and the growth itself legitimately raise land - a sculpted hill, a regraded
  // terrace - and the clamp planned lots on the land under them.)
  const PIPE_OWNERS = 60000;   // (pw-pipes' OWNER_BASE: owners from here up are the supply lines)
  const LOOSE_TOP = new Uint8Array(64);
  for (const id of [M.RUBBLE, M.DEBRIS, M.RUIN, M.WRECK, M.LOOSE_SOIL, M.LOOSE_STONE]) if (id !== undefined) LOOSE_TOP[id] = 1;
  function landAt(world, x) {
    x = Math.max(0, Math.min(world.width - 1, x));
    if (PW.NO_LAND_AT) return world.groundTop[x];
    // (a column under another's works reads as the surface record - its basement is not the
    // lot's ground, and reading down through it would sink the floor)
    let y = world.groundTop[x];
    while (y < world.height - 2) {
      if (PW.getOwner(world, x, y)) return world.surface0 ? world.surface0[x] : world.groundTop[x];
      const id = PW.get(world, x, y) & ID_MASK;
      if (PW.mat.phase[id] > PW.PHASE.GAS && !LOOSE_TOP[id]) break;
      y += 1;
    }
    return y;
  }

  // ---- Plan -----------------------------------------------------------------------------------------
  // Where the floor goes for a canvas placed at worldX, and what each side needs. Returns null if
  // the lot is under water or too steep for the style.
  function plan(world, canvas, worldX, style, opts = {}) {
    const s = STYLE[style] || STYLE.modern;
    const x0 = worldX + canvas.body.left, x1 = worldX + canvas.body.right;
    let gMin = Infinity, gMax = -Infinity;
    const rows = [];
    for (let x = x0; x <= x1; x += 1) {
      if ((PW.get(world, x, ground(world, x)) & ID_MASK) === M.WATER) return null;
      const g = landAt(world, x);
      rows.push(g); gMin = Math.min(gMin, g); gMax = Math.max(gMax, g);
    }
    const sorted = rows.slice().sort((a, b) => a - b);
    // The ground as it was before any cutting, for the walls and structures around the lot - the
    // land, as above, not what stands on it.
    const nx0 = Math.max(0, x0 - REACH), nx1 = Math.min(world.width, x1 + REACH + 1), nat = new Int32Array(nx1 - nx0);
    for (let x = nx0; x < nx1; x += 1) nat[x - nx0] = landAt(world, x);
    const natural = (x) => nat[Math.max(0, Math.min(nat.length - 1, x - nx0))];
    // (the ground beside the lot, the lowest of its next few columns: a spike there - a lump a re-seat's
    // backfill left - is not a hillside to wall in; the wall cut against one stood proud over the
    // street beyond it, a step no hull could climb: k=2 seed 7, the lab's lot 9. The old scale (?scale=1)
    // keeps its one column: there the wider call changed which hillsides are walled, and an enemy hull
    // ramming in on seed 3 met "no room" in a house it used to crush through)
    const outside = (side) => {
      if (SCALE_K === 1) return natural(side < 0 ? x0 - 1 : x1 + 1);
      let g = -Infinity;
      for (let d = 1; d <= Li(6); d += 1) g = Math.max(g, natural(side < 0 ? x0 - d : x1 + d));
      return g;
    };
    // A hangar's floor is set at the ground outside its door so vehicles drive out at grade (the
    // building is dug into the hill behind it instead).
    const hangarSide = canvas.hangar ? (canvas.hangar.door.x > (canvas.body.left + canvas.body.right) / 2 ? 1 : -1) : 0;
    let G;
    // (a slope seat: the floor at the site's top, nothing cut - see STILT_MAX)
    if (opts.slopeSeat) {
      if (gMax - gMin > STILT_MAX) return null;
      return { x0, x1, G: gMin, gMin, gMax, style, natural, hangarSide: 0, uphill: [], downhill: [], steep: true, slopeSeat: true };
    }
    if (gMax - gMin <= FLAT * 2) G = sorted[sorted.length >> 1];
    else {
      G = hangarSide ? outside(hangarSide) : Math.round(gMin + s.bias * (gMax - gMin));
      G = Math.min(G, gMin + (hangarSide ? CUT_MAX_HANGAR : CUT_MAX));   // never cut deeper than the wall allows
      G = Math.max(G, gMax - s.supportMax);                              // nor stand taller than the structure allows
    }
    return { x0, x1, G, gMin, gMax, style, natural, hangarSide, uphill: [-1, 1].filter((side) => outside(side) < G - FLAT),
      downhill: [-1, 1].filter((side) => outside(side) > G + FLAT), steep: gMax - gMin > FLAT * 2 };
  }

  // ---- Uphill: cut, forecourt, retaining wall, steps -------------------------------------------------
  // Where the wall on `side` goes and how it is climbed (no cells written). null if no wall is needed.
  function wallLayout(p, side) {
    const { style, G, natural } = p;
    const edge = side < 0 ? p.x0 : p.x1;
    const at = (k) => edge + side * k;
    const H0 = G - natural(at(1));
    if (H0 <= 0) return null;
    const T = style === 'asian' ? Li(8) : Li(6);
    // The wall for a forecourt `court` cells wide: as tall as the hill where it stands (the ground
    // keeps rising behind the court), its face battered back into the hill as it rises, and its
    // top level a little above the highest ground it retains.
    const layout = (court) => {
      const wallX = at(court + 1);
      let H = H0;
      for (let t = 0; t < T; t += 1) H = Math.max(H, G - natural(wallX + side * t));
      const batter = (h) => style === 'asian' ? Math.round(H * 0.32 * (1 - Math.pow(1 - h / H, 2)))
        : style === 'gothic' ? (h < Li(6) ? Li(6) - h : 0) * -1 : 0;
      const faceAt = (h) => wallX + side * batter(Math.max(0, Math.min(H, h)));
      let wallTop = G - H;
      for (let t = 0; t < T; t += 1) wallTop = Math.min(wallTop, natural(faceAt(H) + side * t) - Li(2));
      const Hw = G - wallTop;
      const startX = faceAt(Hw) - side;
      return { court, wallX, H, faceAt, wallTop, Hw, startX, room: Math.abs(startX - edge) - 1 };
    };
    // The forecourt is widened until a 45° flight of steps from the top of the wall fits. Where
    // the hill is too steep for that (widening the court only makes the wall taller) it stays a
    // narrow area and a ladder climbs the wall.
    let L = layout(Math.max(Li(14), Math.min(COURT_MAX, H0 + Li(10))));
    for (let n = 0; n < 8 && L.Hw + Li(4) > L.room && L.court < COURT_MAX; n += 1) {
      L = layout(Math.min(COURT_MAX, L.court + (L.Hw + Li(4) - L.room) + Li(2)));
    }
    if (L.Hw + Li(4) > L.room) L = layout(COURT_MIN);
    const thick = (h) => T + (style === 'asian' ? Math.round((L.H - Math.max(0, h)) * 0.08) : 0);
    // (the far side of the wall top includes an ishigaki wall's tiled cap, one cell past the stones)
    return { ...L, side, edge, at, T, thick, access: L.Hw + Li(4) <= L.room ? 'steps' : 'ladder', far: L.faceAt(L.Hw) + side * (Math.max(thick(L.Hw), T) + 1) };
  }
  function retainingWall(world, p, side, owner) {
    const L = wallLayout(p, side);
    if (!L) return null;
    const { style, G, natural } = p;
    const P = STYLES[style];
    const { edge, at, T, thick, court, wallX, H, faceAt, wallTop, Hw, startX, access } = L;
    // A lake is not spoil: nothing here digs a WATER cell to air and nothing is built over one -
    // the wall and its forecourt stop at the water's edge (a town's retaining wall built into the
    // boiling lake deleted 51 cells of water; PS's steam-conservation trace, 2026-12-07).
    const wet = (x, y) => (PW.get(world, x, y) & 63) === M.WATER;
    const digDry = (w, x, y) => { if (!wet(x, y)) dig(w, x, y); };
    const putDry = (w, x, y, id, color, o) => { if (!wet(x, y)) put(w, x, y, id, color, o); };
    // Cut the forecourt down to the floor: every column in front of the wall's face is opened to
    // the sky (the face leans back into the hill as it rises when battered).
    for (let h = 1; h <= Hw + Li(2); h += 1) {
      const y = G - h, n = Math.abs(faceAt(h) - edge);
      for (let k = 1; k < n; k += 1) if (y >= natural(at(k))) digDry(world, at(k), y);
    }
    for (let k = 1; k <= court + Li(2) + Math.round(H * 0.32); k += 1) {
      for (let y = G - Hw - Li(240); y < G; y += 1) PW.setLayer(world, 'deco', at(k), y, 0);
    }
    // Forecourt paving.
    const pave = PW.settlementTools ? PW.settlementTools.PAVING[style] : null;
    for (let k = 1; k <= court; k += 1) {
      const x = at(k);
      putDry(world, x, G, M.ASPHALT, pave ? tone(pave.paving, ((x * SCALE_K) % 9 === 0) ? 0.85 : 1) : [110, 108, 100], owner);
      if (Li(2) > 1) putDry(world, x, G + 1, M.ROADBED, pave ? pave.base : [80, 76, 70], owner);
    }
    // The wall, from the floor's footing up to its level top (an ishigaki wall is thicker at its
    // foot).
    for (let h = -Li(4); h <= Hw; h += 1) {
      const y = G - h, face = faceAt(h);
      for (let t = 0; t < thick(h); t += 1) {
        const x = face + side * t;
        putDry(world, x, y, M.MASONRY, wallCell(style, x, y, t, h, H, P), owner);
      }
    }
    // Modern: tie-back anchors and weep holes on the face; a railing on top. Gothic: buttresses.
    if (style === 'modern') {
      for (let h = Li(8); h < Hw - Li(4); h += Li(14)) {
        const x = faceAt(h) + side;
        for (let dy = SCALE_K === 1 ? -1 : 0; dy <= (SCALE_K === 1 ? 1 : 0); dy += 1) putDry(world, x, G - h + dy, M.MASONRY, dy === 0 ? C.modern.bolt : C.modern.anchor, owner);
      }
      for (let h = Li(2); h < Math.min(Hw, Li(8)); h += Li(6)) putDry(world, faceAt(h), G - h, M.MASONRY, C.modern.weep, owner);
      for (let k = 0; k < T; k += 1) for (let dy = 1; dy <= Li(9); dy += 1) if (dy === Li(9) || k % Li(4) === 0) deco(world, faceAt(Hw) + side * k, wallTop - dy, C.modern.steel, owner);
    } else if (style === 'gothic') {
      for (let h = 0; h < Hw - Li(6); h += 1) {
        // A buttress on the forecourt side, stepping back as it rises.
        const out = h < Hw * 0.35 ? Li(6) : h < Hw * 0.7 ? Li(4) : Li(2);
        for (let d = 1; d <= out; d += 1) putDry(world, faceAt(h) - side * d, G - h, M.MASONRY, (h % Li(6) === 0) ? C.gothic.joint : d === out ? C.gothic.stoneLit : C.gothic.stone, owner);
      }
    } else {
      // Asian: a tiled cap on the wall.
      for (let k = -1; k <= T; k += 1) { putDry(world, faceAt(Hw) + side * k, wallTop - 1, M.TILE, P.roof, owner); if (SCALE_K === 1) putDry(world, faceAt(Hw) + side * k, wallTop - 2, M.TILE, P.roofLight, owner); }
    }
    // Steps from the top of the wall down the forecourt towards the door (45°, 4-cell steps), or a
    // ladder up the face where the court is too narrow for the flight.
    if (access === 'steps') {
      const ST = Li(4);
      for (let i = 0; wallTop + i * ST < G; i += 1) {
        const surface = wallTop + i * ST;
        for (let j = 0; j < ST; j += 1) {
          const x = startX - side * (i * ST + j);
          for (let y = surface; y < G; y += 1) putDry(world, x, y, M.MASONRY, stepCell(style, y === surface, x, y, P), owner);
        }
      }
    } else if (!PW.BACK_GRID) {
      const rail = style === 'asian' ? C.asian.post : style === 'gothic' ? C.gothic.stoneDark : C.modern.steelDark;
      const rung = style === 'asian' ? C.asian.beamLit : style === 'gothic' ? [96, 92, 100] : C.modern.steel;
      // It leans on the face of a battered ishigaki wall; elsewhere it stands clear of the base course.
      const ladderAt = (h) => (style === 'asian' ? faceAt(h) : faceAt(0));
      for (let y = wallTop - Li(6); y < G; y += 1) for (let d = 1; d <= Li(8); d += 1) {
        const x = ladderAt(G - y) - side * d;
        const isRail = d === 1 || d === Li(8), isRung = (y - wallTop) % Li(6) === 0;
        if (isRail || isRung) { PW.setLayer(world, 'back', x, y, rgb(isRail ? rail : rung)); PW.setFlag(world, x, y, FLAG.FITTING); }
        PW.setFlag(world, x, y, FLAG.LADDER);
        if (owner) PW.setOwner(world, x, y, owner);
      }
    } else {
      // The user's 12-12 rule: no drawn ladders - an open-air lift column rides the wall face
      // instead (the same anti-grav column as every spine; `site: true` so a later stamp's
      // owner sweep leaves it standing). The 45-degree STEPS variant stays: steps are graded
      // ground, like the plates' ramps.
      siteColumn(world, (style === 'asian' ? faceAt(0) : faceAt(0)) - side * Math.round((1 + Li(8)) / 2), wallTop, G, owner);
    }
    return { side, edge, wallX, court, height: Hw, top: wallTop, access, far: L.far,
      ladderAt: access === 'ladder' ? (y) => (style === 'asian' ? faceAt(G - y) : faceAt(0)) - side * Li(4) : null };
  }
  // The user's 12-12 rule: where a drawn access ladder stood, an open-air anti-grav column -
  // the lifts' same device - rides the wall between the high ground and the low. Registered as
  // the owner's SITE duct (d.site = true: a building stamp's owner sweep leaves it standing).
  function siteColumn(world, xc, highRow, lowRow, owner) {
    if (!owner || !PW.ducts || !PW.ducts.add || !PW.layers || lowRow - highRow < Li(10)) return;
    const bg = PW.layers.ensure(world);
    const hw = Li(5);
    const d = PW.ducts.add(bg, {
      x0: xc - hw, x1: xc + hw, yTop: highRow - Li(10), yBottom: lowRow - 1, emitterY: lowRow - 2, owner,
      alive: () => { const b = (world.buildings || [])[owner - 1]; return !b || (!b.ruined && (!PW.game || !PW.game.livingCore || PW.game.livingCore(b, world))); },
    });
    if (d) d.site = true;
    // the emitter plate at the foot, the lift's readable base
    const CYAN = [120, 226, 248], CYAN_DK = [58, 111, 128];
    for (let x = xc - hw; x <= xc + hw; x += 1) {
      PW.setLayer(world, 'back', x, lowRow - 2, rgb(CYAN));
      PW.setLayer(world, 'back', x, lowRow - 1, rgb(CYAN_DK));
    }
    return d;
  }
  function wallCell(style, x, y, t, h, H, P) {
    // (the rescale: the stones, courses and lifts read at today's grain)
    if (SCALE_K !== 1) { x *= SCALE_K; y *= SCALE_K; h *= SCALE_K; H *= SCALE_K; }
    if (style === 'asian') {
      // Big irregular stones (a jittered cell grid) with dark joints.
      const gx = Math.floor((x + (Math.floor(y / 7) & 1) * 4) / 9), gy = Math.floor(y / 7);
      const hh = PW.hash2(gx * 7 + 1, gy * 13 + 3);
      const edgeX = (x + (Math.floor(y / 7) & 1) * 4) % 9 === 0 || (hh & 1 && (x + 3) % 9 === 0);
      if (y % 7 === 0 || edgeX) return C.asian.joint;
      return tone(C.asian.stone[hh % 4], t === 0 ? 1.12 : 1);
    }
    if (style === 'gothic') {
      const course = Math.floor(y / 6);
      if (y % 6 === 0 || (x + (course & 1) * 6) % 12 === 0) return C.gothic.joint;
      if (h < 4) return C.gothic.stoneDark;                       // sloped base course
      return t === 0 ? C.gothic.stoneLit : C.gothic.stone;
    }
    const k = (y % 6 === 0) ? 0.9 : 1;                            // board-formed lifts
    return tone(t === 0 ? C.modern.concreteLit : C.modern.concrete, k);
  }
  function stepCell(style, nose, x, y, P) {
    if (style === 'asian') return nose ? [150, 146, 138] : C.asian.stone[PW.hash2((x * SCALE_K) >> 2, (y * SCALE_K) >> 2) % 4];
    if (style === 'gothic') return nose ? C.gothic.stoneLit : C.gothic.stone;
    return nose ? C.modern.concreteLit : C.modern.concrete;
  }

  // ---- Downhill: deck, stage and the structure under them ----------------------------------------------
  // How the stage on `side` is left (no cells written): down a 1:2 vehicle ramp from a hangar, a
  // flight of steps (4 down per 5 along, 38.7° - under the tanks' 43° limit) where it meets the
  // slope within a short run, a ladder where the hill falls away about as fast as the steps
  // would, or level with the ground.
  const RUN = Li(96);
  // (a step 4 rows up every 5 along - at this scale the same 39-degree flight in finer steps)
  const treadRow = SCALE_K === 1 ? (G, k) => G + 4 * (Math.floor((k - 1) / 5) + 1)
    : (G, k) => G + Math.round((4 / SCALE_K) * (Math.floor((k - 1) / (5 / SCALE_K)) + 1));
  function stagePlan(p, side) {
    const { G, natural } = p;
    const end = (side < 0 ? p.x0 : p.x1) + side * STYLE[p.style].stage;
    const out = (k) => end + side * k;
    if (side === p.hangarSide) {
      let k = 1;
      while (k <= RUN * 2 && G + (k >> 1) < natural(out(k))) k += 1;
      return { side, end, out, access: 'ramp', run: k - 1 };
    }
    if (natural(out(Li(2))) - G < Li(6)) return { side, end, out, access: 'level', run: 0 };
    let n = 1;
    while (n <= RUN && treadRow(G, n) < natural(out(n))) n += 1;
    return n > RUN ? { side, end, out, access: 'ladder', run: Li(8), ladderX: out(Li(5)) } : { side, end, out, access: 'steps', run: n - 1 };
  }
  function underStructure(world, p, owner) {
    const { style, G } = p;
    const S = STYLE[style];
    const P = STYLES[style];
    // Everything here is measured from the ground as it was: the plinth and footings built on it
    // are not terrain, so the live ground line drops below them.
    const ground = (_, x) => p.natural(x);
    // Columns that need the raised deck: inside the body where the ground is low, plus the stage.
    const cols = [];
    for (let x = p.x0; x <= p.x1; x += 1) if (ground(world, x) > G + FLAT) cols.push(x);
    const stages = [];
    for (const side of p.downhill) {
      const edge = side < 0 ? p.x0 : p.x1;
      for (let k = 1; k <= S.stage; k += 1) cols.push(edge + side * k);
      stages.push(stagePlan(p, side));
    }
    if (!cols.length) return null;
    cols.sort((a, b) => a - b);
    const D = S.deck;
    // The plinth carries on under the stage where the ground there is only a little lower.
    for (const x of cols) {
      const g = ground(world, x);
      if (g > G && g <= G + PLINTH) for (let y = G; y < g + (g > G + FLAT ? EMBED : 0); y += 1) put(world, x, y, M.FOUNDATION, [118, 116, 110], owner);
    }
    // The deck.
    for (const x of cols) for (let r = 0; r < D; r += 1) {
      let c;
      if (style === 'asian') c = r === 0 ? ((x * SCALE_K) % 6 === 0 ? tone(C.asian.boards, 0.82) : C.asian.boards) : C.asian.beam;
      else if (style === 'gothic') c = r === 0 ? tone(P.frame, 1.12) : r === D - 1 ? C.gothic.stoneDark : C.gothic.stone;
      else c = r === 0 ? C.modern.concreteLit : r === D - 1 ? C.modern.concreteDark : C.modern.concrete;
      put(world, x, G + r, style === 'asian' ? M.WOOD : style === 'gothic' ? M.MASONRY : M.CONCRETE, c, owner);
    }
    const lo = cols[0], hi = cols[cols.length - 1];
    const span = (x) => ({ top: G + D, bottom: ground(world, x) + EMBED });
    if (style === 'asian') {
      // Round timber pillars (5 cells, about 35 cm) every 22 cells from the outer ends inward on
      // stone footings, locked by nuki tie-beams running through them every 20 rows.
      const posts = [];
      for (let x = hi - Li(2); x >= lo + Li(2); x -= Li(22)) posts.push(x);
      if (!posts.length || posts[posts.length - 1] - lo > Li(11)) posts.push(lo + Li(2));
      for (const px of posts) {
        const { top, bottom } = span(px);
        if (bottom - top < Li(3) || ground(world, px) - G <= PLINTH) continue;
        const shade = [C.asian.postLit, C.asian.post, C.asian.post, C.asian.post, C.asian.postDark];
        // (every column of a pillar goes down into the ground under it: none hangs on a slope)
        const pw2 = Li(2);
        for (let d = -pw2; d <= pw2; d += 1) for (let y = top; y < span(px + d).bottom; y += 1) put(world, px + d, y, M.WOOD, shade[Math.round((d + pw2) * 4 / Math.max(1, 2 * pw2))], owner);
        const gy = ground(world, px);
        for (let dy = -Li(2); dy <= Li(1); dy += 1) for (let d = -Li(4) + Math.max(0, -dy - 1); d <= Li(4) - Math.max(0, -dy - 1); d += 1) {
          put(world, px + d, gy + dy, M.MASONRY, dy < -1 ? tone(C.asian.footing, 1.15) : dy < 0 ? tone(C.asian.footing, 1.05) : C.asian.footing, owner);
        }
      }
      const pl = Math.min(...posts) - Li(2), pr = Math.max(...posts) + Li(2);
      for (let y = G + D + Li(14); y < G + S.supportMax; y += Li(20)) {
        let any = false;
        for (let x = pl; x <= pr; x += 1) {
          if (y + Li(2) >= ground(world, x) - 1) continue;
          any = true;
          put(world, x, y, M.WOOD, C.asian.beamLit, owner);
          if (Li(3) > 1) put(world, x, y + 1, M.WOOD, C.asian.beam, owner);
          if (Li(3) > 2) put(world, x, y + 2, M.WOOD, tone(C.asian.beam, 0.78), owner);
        }
        if (!any) break;
      }
      // Railing along the stage edge (front layer).
      for (const st of stages) {
        const edge = st.side < 0 ? p.x0 : p.x1;
        for (let k = 1; k <= S.stage; k += 1) {
          const x = edge + st.side * k;
          deco(world, x, G - Li(9), P.frame, owner);
          if (k % Li(6) === 0 || k === S.stage) for (let dy = 1; dy < Li(9); dy += 1) deco(world, x, G - dy, tone(P.frame, 0.8), owner);
        }
      }
    } else if (style === 'gothic') {
      // Piers every 30 cells with pointed arches between them; the vault behind is dark stone.
      const piers = [];
      for (let x = hi - Li(3); x >= lo + Li(3); x -= Li(30)) piers.push(x);
      if (piers[piers.length - 1] - lo > Li(12)) piers.push(lo + Li(3));
      piers.sort((a, b) => a - b);
      for (let x = lo; x <= hi; x += 1) {
        const { top, bottom } = span(x);
        const g = ground(world, x);
        for (let y = top; y < g; y += 1) {
          PW.setLayer(world, 'back', x, y, rgb((x - lo) % Li(14) === 0 ? C.gothic.rib : C.gothic.vault));
          PW.setOwner(world, x, y, owner);
        }
        void bottom;
      }
      for (let n = 0; n < piers.length; n += 1) {
        const px = piers[n];
        const { top } = span(px);
        if (ground(world, px) - G > PLINTH) for (let d = -Li(3); d <= Li(2); d += 1) for (let y = top; y < span(px + d).bottom; y += 1) {
          put(world, px + d, y, M.MASONRY, (y % Li(6) === 0) ? C.gothic.joint : d === -Li(3) ? C.gothic.stoneLit : d === Li(2) ? C.gothic.stoneDark : C.gothic.stone, owner);
        }
        // The pointed arch to the next pier (two arcs meeting at the crown, each centred on the
        // far springing point): masonry spandrel above the curve, open below it.
        if (n + 1 < piers.length) {
          const a = px + Li(3), b = piers[n + 1] - Li(4), half = (b - a) / 2, mid = (a + b) / 2;
          const lowest = Math.min(ground(world, a), ground(world, b));
          // Keep at least 32 cells (at this scale) of headroom under the springing so troops walk through.
          const rise = Math.max(Li(4), Math.min(half * 1.732, lowest - top - Li(4) - Li(32)));
          const spring = top + Li(4) + rise;
          for (let x = a; x <= b; x += 1) {
            const d = Math.abs(x - mid) / half;                               // 0 at the crown, 1 at a pier
            const above = half * Math.sqrt(Math.max(0, 4 - (d + 1) * (d + 1)));  // arc height over the springing
            const intrados = Math.round(spring - above * rise / (half * 1.732));
            for (let y = top; y < Math.min(intrados, ground(world, x)); y += 1) {
              put(world, x, y, M.MASONRY, (y % Li(6) === 0) ? C.gothic.joint : y >= intrados - Li(2) ? C.gothic.stoneLit : C.gothic.stone, owner);
            }
          }
        }
      }
      // Stepped buttresses down the slope beyond the outer piers.
      for (const st of stages) {
        const x0 = st.end;
        const { top } = span(x0);
        const g = ground(world, x0);
        for (let y = top; y < g + EMBED; y += 1) {
          const out = Li(3) + Math.floor((y - top) / Li(16)) * Li(3);
          for (let d = 1; d <= out; d += 1) {
            const x = x0 + st.side * d;
            if (y >= ground(world, x) + EMBED) continue;
            put(world, x, y, M.MASONRY, (y - top) % Li(16) === 0 ? C.gothic.stoneLit : (y % Li(6) === 0) ? C.gothic.joint : C.gothic.stone, owner);
          }
        }
      }
    } else {
      // Pilotis every 30 cells, set back from the deck's ends (the deck cantilevers), braced
      // in steel when tall, on footing pads.
      const posts = [];
      for (let x = hi - Li(10); x >= lo + Li(10); x -= Li(30)) posts.push(x);
      if (!posts.length) posts.push(Math.round((lo + hi) / 2));
      for (const px of posts) {
        const { top } = span(px);
        if (ground(world, px) - G <= PLINTH) continue;
        for (let d = -Li(1); d <= Li(2); d += 1) for (let y = top; y < span(px + d).bottom; y += 1) put(world, px + d, y, M.CONCRETE, d === -Li(1) ? C.modern.concreteLit : d === Li(2) ? C.modern.concreteDark : C.modern.concrete, owner);
        const gy = ground(world, px);
        for (let dy = 0; dy < Li(3); dy += 1) for (let d = -Li(4); d <= Li(5); d += 1) put(world, px + d, gy + dy, M.FOUNDATION, [124, 122, 116], owner);
      }
      posts.sort((a, b) => a - b);
      for (let n = 0; n + 1 < posts.length; n += 1) {
        const a = posts[n] + Li(3), b = posts[n + 1] - Li(2);
        const top = G + D + Li(2), bottom = Math.min(ground(world, a), ground(world, b)) - Li(2);
        if (bottom - top < Li(50)) continue;
        for (const [x0, y0, x1, y1] of [[a, top, b, bottom], [a, bottom, b, top]]) {
          const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
          for (let s = 0; s <= steps; s += 1) {
            const x = Math.round(x0 + (x1 - x0) * s / steps), y = Math.round(y0 + (y1 - y0) * s / steps);
            if (y >= ground(world, x)) continue;
            put(world, x, y, M.STEEL, C.modern.steel, owner);
            if (Li(2) > 1) put(world, x, y + 1, M.STEEL, C.modern.steelDark, owner);
          }
        }
      }
      for (const st of stages) {
        const edge = st.side < 0 ? p.x0 : p.x1;
        for (let k = 1; k <= S.stage; k += 1) {
          const x = edge + st.side * k;
          for (let dy = 1; dy <= Li(9); dy += 1) deco(world, x, G - dy, dy === Li(9) ? C.modern.steel : mix(C.modern.glass, [255, 255, 255], ((x + dy) * SCALE_K) % 7 === 0 ? 0.4 : 0), owner);
        }
      }
    }
    // Down from the end of the stage: a flight of steps (treadRow: 38.7°) where it meets the slope within a
    // short run (timber treads on posts, a solid stone perron, concrete treads on columns), or a
    // ladder where the hill falls away about as fast as the steps would.
    const stepMat = style === 'asian' ? M.WOOD : style === 'gothic' ? M.MASONRY : M.CONCRETE;
    for (const st of stages) {
      const { out } = st;
      if (st.access === 'level') continue;
      if (st.access === 'ramp') {
        // Vehicles leave a hangar down a 1:2 ramp (the road grade), paved on a solid embankment
        // faced like the style's retaining walls.
        const pave = PW.settlementTools ? PW.settlementTools.PAVING[style] : null;
        for (let k = 1; k <= st.run; k += 1) {
          const x = out(k), s = G + (k >> 1), g = p.natural(x);
          for (let y = k === 1 ? Math.min(s, G + D - 1) : s; y < g + EMBED; y += 1) {
            const c = y === s ? (pave ? pave.paving : [96, 96, 92]) : y === s + 1 && Li(2) > 1 ? (pave ? pave.base : [80, 76, 70]) : wallCell(style, x, y, 1, y - s, 99, P);
            put(world, x, y, style === 'modern' ? M.CONCRETE : M.MASONRY, c, owner);
          }
        }
        continue;
      }
      if (st.access === 'ladder') {
        if (PW.BACK_GRID) {
          // The user's 12-12 rule: the ladder down the outside of a high site goes - an
          // open-air lift column carries the traffic between the site and the ground below.
          let foot = 0;
          for (let d = 1; d <= Li(8); d += 1) foot = Math.max(foot, p.natural(out(d)));
          siteColumn(world, out(Math.round((1 + Li(8)) / 2)), G, foot, owner);
          continue;
        }
        const rail = style === 'asian' ? C.asian.post : style === 'gothic' ? C.gothic.stoneDark : C.modern.steelDark;
        const rung = style === 'asian' ? C.asian.beamLit : style === 'gothic' ? [96, 92, 100] : C.modern.steel;
        for (let d = 1; d <= Li(8); d += 1) {
          const x = out(d);
          for (let y = G - Li(6); y < p.natural(x); y += 1) {
            const isRail = d === 1 || d === Li(8), isRung = (y - G) % Li(6) === 0;
            if (isRail || isRung) { PW.setLayer(world, 'back', x, y, rgb(isRail ? rail : rung)); PW.setFlag(world, x, y, FLAG.FITTING); }
            PW.setFlag(world, x, y, FLAG.LADDER);
            if (owner) PW.setOwner(world, x, y, owner);
          }
        }
        continue;
      }
      const postEvery = style === 'asian' ? Li(8) : Li(12);
      for (let k = 1; k <= st.run; k += 1) {
        const x = out(k), s = treadRow(G, k), g = p.natural(x);
        // The first tread is tied into the deck; posts (and the last steps) go down to the ground.
        const top = k === 1 ? Math.min(s, G + D - 1) : s;
        const toGround = style === 'gothic' || k % postEvery < Li(2) || g - s <= Li(9);
        const bottom = toGround ? g + EMBED : s + Li(5);
        for (let y = top; y < bottom; y += 1) {
          const post = y >= s + Li(5);
          const c = style === 'asian' ? (y === s ? C.asian.boards : post ? (k % postEvery ? C.asian.postDark : C.asian.post) : C.asian.beam)
            : stepCell(style, y === s, x, y);
          put(world, x, y, stepMat, c, owner);
        }
      }
    }
    // N124 (the user's: units pass poles): the space under the deck - its posts, piers, ties and
    // braces - is the building's to let its own side through, as its gate piers are (record.gates)
    const posts = [];
    for (const x of cols) { const g = ground(world, x); if (g - 1 >= G + D) posts.push({ x, y0: G + D, y1: g - 1 }); }
    return { cols: cols.length, stages, posts };
  }

  // ---- Steep ground -----------------------------------------------------------------------------------
  // How steep the land under [x0, x1] is, as it lies now: its relief (top to bottom) and its grade
  // (the mean rise per column over 16-column runs). Each kind of building needs land gentle enough
  // for it - a farm the gentlest (its yard is worked), houses, cores and mines gentle land - and
  // only military buildings go on mountain tops and sides, on solid foundations.
  const STEEP = {
    farm: { grade: 0.22, relief: L(40) },
    population: { grade: 0.35, relief: L(64) },
    core: { grade: 0.35, relief: L(64) },
    mine: { grade: 0.5, relief: L(90) },
  };
  function lie(world, x0, x1) {
    let lo = Infinity, hi = -Infinity, rise = 0, runs = 0;
    for (let x = x0; x <= x1; x += 1) { const g = ground(world, x); lo = Math.min(lo, g); hi = Math.max(hi, g); }
    const LW = Li(16);
    for (let x = x0; x + LW <= x1; x += Li(4)) { rise += Math.abs(ground(world, x + LW) - ground(world, x)) / LW; runs += 1; }
    return { relief: hi - lo, grade: runs ? rise / runs : 0 };
  }
  // Whether a building of `type` may stand on the land under [x0, x1].
  function allows(world, type, x0, x1) {
    const limit = STEEP[type], l = lie(world, x0, x1);
    return { ok: !limit || (l.grade <= limit.grade && l.relief <= limit.relief), ...l, limit: limit || null };
  }

  // ---- Measure ----------------------------------------------------------------------------------------
  // The columns [left, right] that place() would build on for this canvas at worldX (walls,
  // forecourts, stages, steps, ramps and buttresses), without writing anything. null if the lot
  // can't take the building.
  function measure(world, canvas, worldX, style, opts = {}) {
    const p = plan(world, canvas, worldX, style, opts);
    if (!p) return null;
    // (the CANVAS's own solid extent, not just the body's: a military yard's apron - asphalt
    // over bedding, drawn in the canvas past body.left - stamped 5-7 columns outside the old
    // body-based bound on a mountain foot, and measure() must foresee every column the works
    // take. The scan is cached on the canvas.)
    // (the FOOTPRINT's solid extent - the near-ground band only, so a yard's apron/bedding at the
    // floor counts but a crown ornament overhanging up top does NOT: scanning the whole height
    // caught the asian tower's crown mast and widened a normal tower's claim, respacing the towns)
    if (canvas._solidX === undefined) {
      let a = canvas.width, b = -1;
      const yLo = Math.max(0, canvas.ground - Li(6));
      for (let x = 0; x < canvas.width; x += 1) {
        for (let y = yLo; y <= canvas.ground; y += 1) if (canvas.mat[y * canvas.width + x]) { a = Math.min(a, x); b = Math.max(b, x); break; }
      }
      canvas._solidX = [a, b];
    }
    // The claim foresees an APRON that reaches past the body (a military yard's asphalt+bedding
    // on a mountain foot - pw-slopes). A normal building whose solid extent is its body keeps the
    // old body-based claim, so the towns space as before: the wider claim respaced them and pushed
    // an asian tower's foundation plan G below its floor (pw-base-legs' overhang, PS's diag).
    const apronL = canvas._solidX[0] < canvas.body.left, apronR = canvas._solidX[1] > canvas.body.right;
    let left = apronL ? Math.min(p.x0 - Li(2), worldX + canvas._solidX[0] - Li(8)) : p.x0 - Li(2);
    let right = apronR ? Math.max(p.x1 + Li(2), worldX + canvas._solidX[1] + Li(8)) : p.x1 + Li(2);
    const reach = (side, x) => { if (side < 0) left = Math.min(left, x); else right = Math.max(right, x); };
    // (and how tall a retaining wall each side needs: the town's layout keeps a lot off ground
    // that would need one much taller than the deepest cut)
    const wall = { '-1': 0, 1: 0 };
    for (const side of p.uphill) {
      const L = wallLayout(p, side);
      // (Li(8) of margin, not Li(2): on a mountain foot the built court's paving and its
      // bedding ran 5-7 columns past the old promise at the game scale - the rounding of
      // the batter, the thick foot and the roadbed course each give a cell - and measure()
      // must FORESEE every column the works take; a slightly wide claim only keeps
      // neighbours further off)
      if (L) { reach(side, L.far + side * Li(8)); wall[side] = L.Hw; }
    }
    for (const side of p.downhill) {
      const st = stagePlan(p, side);
      // A gothic stage ends in a buttress stepping out 3 cells for every 16 it falls.
      const buttress = p.style === 'gothic' ? Li(3) + Math.floor((p.natural(st.end) + EMBED - p.G) / Li(16)) * Li(3) : 0;
      // (Li(8) of margin, as the wall side above: the stage's paving and bedding ran 5-6
      // columns past the old Li(2) promise at the game scale on a mountain foot, and
      // measure() must foresee every column - the wide claim only keeps neighbours off)
      reach(side, st.end + side * (Math.max(st.run, buttress) + Li(8)));
    }
    return { plan: p, left, right, wall };
  }

  // ---- Stepped rock foundations (military on mountains) ----------------------------------------------
  // A mountain outpost does not perch on the peak: the summit is cut down to a bench, and under
  // the bench's edges the rock is built up in solid stepped terraces of battered courses, down to
  // the massif on either flank (the mountain-fortress ref). Each terrace is a flat tread a guard
  // can stand on. Returns the span of the works and the treads, or null if the bench would need
  // more build-up than a solid foundation can give.
  const TREAD = Li(13), RISE = Li(14), STEPS_MAX = 7, BUILD_MAX = Li(110);
  const UP_TREAD = Li(10), UP_RISE = Li(12), UP_MAX = 10;
  const TERRACE_C = {
    asian: { fill: [122, 118, 112], face: [104, 100, 96], cap: [146, 142, 132], joint: [62, 60, 58] },
    gothic: { fill: [128, 124, 138], face: [106, 102, 116], cap: [150, 146, 160], joint: [76, 72, 86] },
    modern: { fill: [158, 160, 156], face: [136, 138, 134], cap: [184, 186, 182], joint: [108, 110, 108] },
  };
  function rockTerrace(world, x0, x1, Y, style, owner) {
    const col = TERRACE_C[style] || TERRACE_C.modern;
    const reach = Math.max(STEPS_MAX * TREAD, UP_MAX * UP_TREAD);
    // The ground as it is now, before any cutting (the works are measured against it).
    const nat = [];
    for (let x = x0 - reach; x <= x1 + reach; x += 1) nat[x - (x0 - reach)] = ground(world, x);
    const natural = (x) => nat[Math.max(0, Math.min(nat.length - 1, x - (x0 - reach)))];
    for (let x = x0; x <= x1; x += 1) if (natural(x) - Y > BUILD_MAX) return null;
    // Where the flank falls away, the bench's edge is carried down on stepped terraces of solid
    // fill; where the mountain rises on, the cut is benched instead - a back-wall of steps up to
    // the natural ground, each face short enough to hold (never one sheer cut that sheds).
    const uphill = { '-1': natural(x0 - Li(2)) < Y - FLAT, 1: natural(x1 + Li(2)) < Y - FLAT };
    const target = (x) => {
      const side = x < x0 ? -1 : x > x1 ? 1 : 0;
      if (!side) return Y;
      const out = side < 0 ? x0 - x : x - x1;
      return uphill[side] ? Y - Math.min(UP_MAX, Math.ceil(out / UP_TREAD)) * UP_RISE
        : Y + Math.min(STEPS_MAX, Math.ceil(out / TREAD)) * RISE;
    };
    const edge = { '-1': x0 - 1, 1: x1 + 1 };
    for (const side of [-1, 1]) {
      let x = side < 0 ? x0 : x1;
      const works = (k) => uphill[side] ? target(k) > natural(k) : target(k) < natural(k);
      while (Math.abs(x - (side < 0 ? x0 : x1)) < reach && works(x + side)) x += side;
      // A back-wall that would still be mid-cliff after its last step cannot be benched: no works.
      if (uphill[side] && works(x + side)) return null;
      edge[side] = x;
    }
    const treads = [];
    for (let x = edge[-1]; x <= edge[1]; x += 1) {
      const T = target(x), g = natural(x);
      // Clear plants over the works, cut the rock above the profile...
      for (let y = Math.min(g, T) - Li(240); y < Math.min(g, T); y += 1) PW.setLayer(world, 'deco', x, y, 0);
      for (let y = Math.min(g, T); y < T; y += 1) dig(world, x, y);
      // ...and build the profile up to the rock below it in solid battered courses: coursed fill,
      // a darker outer face on the risers, a lit cap along every tread (a benched back-wall gets
      // the cap alone: its steps are cut rock, not fill).
      // (the courses read at today's grain)
      const course = (y) => { const r = (y - Y) * SCALE_K; return r % 7 === 0 || (x * SCALE_K + (((r / 7) | 0) & 1) * 4) % 11 === 0; };
      const outward = x < x0 ? -1 : 1;
      for (let y = T; y < T + Li(2); y += 1) put(world, x, y, M.FOUNDATION, col.cap, owner);
      for (let y = T + Li(2); y < g + EMBED; y += 1) {
        const riser = target(x + outward) !== T;   // column at a step's outer face
        put(world, x, y, M.FOUNDATION, course(y) ? col.joint : riser ? col.face : col.fill, owner);
      }
      if (T > Y && T < g && target(x + outward) > T) treads.push({ x, y: T, side: outward });
    }
    return { x0: edge[-1], x1: edge[1], treads };
  }

  // ---- Place a building with its base ------------------------------------------------------------------
  // Plans the floor, cuts and builds the base, stamps the canvas at the floor (with its core vaults
  // under it) and returns { stamp, plan }. null if the lot can't take it.
  // The god's work does not stop dead at the lot line: a skirt of its metal runs on just under
  // the turf either side, stepping with the terrain and breaking up into it with distance - the
  // city radiating outward from its cores (the user's roots/circuit rule), and the band's ends
  // smoothed into the land instead of a vertical face.
  function giftSkirt(world, p, owner, ext = null) {
    for (const side of [-1, 1]) {
      const edge = side < 0 ? p.x0 : p.x1;
      for (let d = 1; d <= Li(14); d += 1) {
        const x = edge + side * d;
        if (x < 2 || x >= world.width - 2) break;
        // (never past the works measure() promised: item 10's smaller gothic base's skirt ran a
        // column over it on a mountain foot)
        if (ext && (x < ext.left || x > ext.right)) break;
        const g = ground(world, x);
        if (PW.getFlags(world, x, g) & FLAG.ROAD) break;        // the street's own base takes over
        if (PW.getOwner(world, x, g + Li(2))) break;                // a neighbour's work already there
        // Only bare, natural turf takes the skirt: any style's paving - or its flared road base
        // reaching past the flags - stops it dead.
        const sid = PW.get(world, x, g) & ID_MASK;
        if (![M.GRASS, M.TOPSOIL, M.SOIL, M.CLAY, M.GRAVEL, M.STONE, M.SAND, M.LOOSE_SOIL, M.LOOSE_STONE].includes(sid)) break;
        const dd = d * SCALE_K;   // (today's distance from the edge, for the skirt's thinning)
        const depth = Li(dd < 6 ? 3 : dd < 10 ? 2 : 1);
        for (let k = 0; k < depth; k += 1) {
          const y = g + Li(2) + k;
          // (breaking up with distance - in CLUMPS, never lone speckle cells)
          if ((PW.hash2((x * SCALE_K) >> 2, k) & 7) < (dd > 8 ? 4 : dd > 4 ? 2 : 0)) continue;
          const id = PW.get(world, x, y) & ID_MASK;
          if (!PW.mat.terrain[id] || id === M.ORE || id === M.BEDROCK) continue;
          const c = mix([96, 100, 106], [100, 92, 76], Math.min(1, dd / 14));
          put(world, x, y, M.FOUNDATION, tone(c, (PW.hash2(x, y) & 3) === 0 ? 0.88 : 1), owner);
        }
      }
    }
  }

  // Roots: under every bed a few fingers of the god's metal wander down into the earth, an ink
  // trace inside each, thinning to a black spear point - the circuit rooting the city (the
  // user's rule: the cores radiate everything outward, deeper into natural ground). Never
  // through ore or bedrock; the fingers thread what ground is really there.
  function coreRoots(world, cx, yTop, owner) {
    const lay = (x, y, color) => {
      const id = PW.get(world, x, y) & ID_MASK;
      if (!PW.mat.terrain[id] || id === M.ORE || id === M.BEDROCK) return;
      put(world, x, y, M.FOUNDATION, color, owner);
    };
    for (let r = 0; r < 3; r += 1) {
      let x = cx + [-Li(7), Li(1), Li(8)][r] + (SCALE_K === 1 ? (PW.hash2(cx, r) & 1) : 0);
      const len = Li(12 + (PW.hash2(cx + r * 17, yTop) & 15));
      for (let d = 0; d < len; d += 1) {
        const y = yTop + d;
        if ((PW.hash2(x, y) & 3) === 3) x += (PW.hash2(y, x) & 1) ? 1 : -1;
        const tipD = len - d;
        if (tipD <= Li(2)) { lay(x, y, [8, 8, 10]); continue; }
        lay(x, y, (d * SCALE_K) % 5 === 2 ? [40, 40, 44] : [84, 88, 94]);
        if (tipD > Li(5) && SCALE_K === 1) lay(x + 1, y, (d & 3) === 1 ? [8, 8, 10] : [74, 78, 84]);
      }
    }
  }

  // The deck between a building's beds is a flat layer ABOVE the land, not a slab through it
  // (the user's rule: the metal terrain matches the varying terrain). Where the old ground runs
  // close under the deck, the god-metal embeds a few cells into it; where the land falls away,
  // slender piers carry the deck down to it and the slope shows through underneath. It radiates
  // like everything else: more finished against the beds, earthing with distance.
  function bedUnderbody(world, beds, G, naturalAt, owner) {
    const wall = Li(PW.buildingKit && PW.buildingKit.VAULT ? PW.buildingKit.VAULT.wall : 4);
    const deckBot = G + Li(8);
    const lay = (x, y, color) => {
      const id = PW.get(world, x, y) & ID_MASK;
      if (PW.mat.structural[id] || id === M.ORE || id === M.BEDROCK) return;
      const o = PW.getOwner(world, x, y);
      if (o && o !== owner) return;
      put(world, x, y, M.FOUNDATION, color, owner);
    };
    // Every bed stands on its own solid plinth first: god-metal from the vault's underside down
    // into the ground it was cut into, so no armoured vault ever borders open air below (debris
    // through an under-deck gap must not reach a core's underside).
    for (const bed of beds) {
      const bot = bed.bottom ?? deckBot;
      for (let x = bed.x0 - Li(2); x <= bed.x1 + Li(2); x += 1) {
        const n = Math.max(bot + Li(4), Math.round(naturalAt(x)) + Li(5));
        for (let y = bot + 1; y <= n; y += 1) {
          lay(x, y, mix(tone([96, 100, 106], (PW.hash2((x * SCALE_K) >> 1, (y * SCALE_K) >> 1) & 3) === 0 ? 0.9 : 1), [98, 90, 74], Math.min(1, (y - bot) / L(14))));
        }
      }
    }
    for (let i = 0; i + 1 < beds.length; i += 1) {
      const a = beds[i], b = beds[i + 1];
      const x0 = a.x1 + wall + Li(2), x1 = b.x0 - wall - Li(2);
      if (x1 - x0 < Li(2)) continue;
      const half = Math.max(1, (x1 - x0) / 2);
      for (let x = x0; x <= x1; x += 1) {
        const t = 1 - Math.min(x - x0, x1 - x) / half;
        const n = Math.max(deckBot - Li(4), Math.round(naturalAt(x)));
        const gap = n - deckBot;
        if (gap <= Li(6)) {
          // the land runs close: the deck embeds into it, breaking up with depth (in clumps,
          // never lone speckle cells)
          for (let y = deckBot + 1; y <= n + Li(5); y += 1) {
            if ((PW.hash2((x * SCALE_K) >> 2, (y * SCALE_K) >> 1) & 7) < (y > n + Li(2) ? 3 : 0)) continue;
            lay(x, y, mix(tone([96, 100, 106], (PW.hash2(x, y) & 3) === 0 ? 0.9 : 1), [98, 90, 74], Math.min(1, (1 - t) * 0.45 + (y - deckBot) / L(16))));
          }
        } else if (((x - x0) % Li(18)) < (SCALE_K === 1 ? 2 : 1)) {
          // the land falls away: a slender pier carries the deck down to it, an ink dash in it,
          // a black spear foot driven into the ground
          for (let y = deckBot + 1; y <= n + Li(6); y += 1) {
            lay(x, y, y > n + Li(3) ? [8, 8, 10] : (y - deckBot) % Li(6) === (SCALE_K === 1 ? 3 : 0) ? [40, 40, 44] : [84, 88, 94]);
          }
        }
      }
    }
  }

  // N73: the first stamp lays only the gift - everything from two rows over the floor line
  // down (beds, vaults, the gallery between them) plus every core and grate wherever it
  // stands (repair never rebuilds hearts) - and leaves the body above as blueprint, for
  // repair to raise out of the translator: pillars up the core's top, floors branching
  // outward, walls trailing (the F2 order, the user's build rule).
  function stampGift(world, canvas, worldX, groundY, owner) {
    // Three layers, stage 1 (flags=BACK_GRID): a grown building's cells go to the back grid too,
    // as stampBuilding's do - the middle's terrain is never written. Off, g IS the world.
    const g = PW.BACK_GRID && PW.layers ? PW.layers.ensure(world) : world;
    if (g.isBackGrid && owner) (g.held || (g.held = new Set())).add(owner);   // (PS's one-grid judgement)
    const ox = Math.round(worldX), oy = Math.round(groundY - canvas.ground);
    const { width, height } = canvas;
    const R = PW.buildingKit.ROLE;
    const keep = (i, ly) => ly >= canvas.ground - Li(2) || canvas.role[i] === R.CORE || canvas.role[i] === R.GRATE;
    for (let ly = 0; ly < height; ly += 1) {
      const wy = oy + ly;
      if (wy < 1 || wy >= world.height - 1) continue;
      for (let lx = 0; lx < width; lx += 1) {
        const wx = ox + lx;
        if (wx < 1 || wx >= world.width - 1) continue;
        const i = ly * width + lx;
        if (!keep(i, ly) || (!canvas.mat[i] && !canvas.back[i])) continue;
        if (canvas.mat[i]) {
          PW.set(g, wx, wy, canvas.mat[i], { quiet: true, keepPaint: true });
          PW.setLayer(g, 'paint', wx, wy, canvas.paint[i]);
        } else {
          const current = PW.get(g, wx, wy) & 63;
          if (current !== M.AIR && current !== M.WATER) PW.set(g, wx, wy, M.AIR, { quiet: true });
        }
        if (canvas.back[i]) PW.setLayer(g, 'back', wx, wy, canvas.back[i]);
        if (canvas.deco[i] || canvas.mat[i]) PW.setLayer(g, 'deco', wx, wy, canvas.deco[i]);
        PW.setOwner(g, wx, wy, owner);
      }
    }
    // The gift band's grated spans keep N64's drain flag (the body's get theirs from repair).
    for (const h of canvas.hatches || []) {
      for (let ly = Math.max(0, h.y0); ly <= Math.min(height - 1, h.y1); ly += 1) {
        const wy = oy + ly;
        if (wy < 1 || wy >= world.height - 1) continue;
        for (let lx = h.x0; lx <= h.x1; lx += 1) {
          const wx = ox + lx, i = ly * width + lx;
          if (wx >= 1 && wx < world.width - 1 && canvas.mat[i] && keep(i, ly)) PW.setFlag(g, wx, wy, PW.FLAG.HATCH);
        }
      }
    }
        // (the spine's AIR COLUMN: a grown building registers its duct too - one per owner, the old
    // one taken off first so a re-gift or level-up never stacks them)
    const giftDucts = [canvas.spine, ...(canvas.ducts || [])].filter(Boolean);
    if (giftDucts.length && g.isBackGrid && PW.ducts && PW.ducts.add && owner) {
      const f0 = PW.ducts.of(world); if (f0) for (const d of [...f0.list]) if (d.owner === owner && !d.site) PW.ducts.remove(d);   // (a SITE column - a wall lift - outlives the restamp)
      const alive = () => { const b = (world.buildings || [])[owner - 1]; return !!b && !b.ruined && (!PW.game || !PW.game.livingCore || PW.game.livingCore(b, world)); };
      for (const sp of giftDucts) PW.ducts.add(g, { x0: ox + sp.x0, x1: ox + sp.x1, yTop: oy + sp.yTop, yBottom: oy + sp.yBottom, emitterY: oy + sp.emitterY, owner, alive });
    }
    return { x: ox, y: oy, width, height, canvas };
  }

  // N3 vehicle rule, the PAD RIM: the apron's outward face is a foundation ramp a tank
  // climbs - never a cliff nor an undercut lip. The drives stopped 'too steep' right at
  // the rim, and tower 5's floor edge hung over a dropping street with air beneath it
  // (PS's stopCell diagnostics). Where the land falls away from the pad, a god-metal
  // wedge steps down and out at a tank's grade until it meets the ground.
  function apronRamp(world, p, owner, works, skipSide) {
    const reach = [0, 0];
    for (const side of [-1, 1]) {
      if (side === skipSide) continue;   // (a hangar's runway side carries its own designed ramp)
      const edge = side < 0 ? works[0] : works[1];
      // only a ramp that MEETS the land gets laid - a wedge ending in mid-air over a deep
      // fall leaves a worse cliff than the stage piers it replaced (the slopes suite's
      // 43-cell drop at the stage's foot)
      let meets = false;
      for (let d = 1; d <= Li(26) && !meets; d += 1) {
        const x = edge + side * d;
        if (x < 2 || x >= world.width - 2) break;
        if (p.G + (d >> 1) >= ground(world, x) + 1) meets = true;
      }
      if (!meets) continue;
      for (let d = 1; d <= Li(26); d += 1) {
        const x = edge + side * d;
        if (x < 2 || x >= world.width - 2) break;
        const lineY = p.G + (d >> 1);              // about 26 degrees, down and out
        const g = ground(world, x);
        if (lineY >= g + 1) break;                 // met the land: the ramp is home
        const go = PW.getOwner(world, x, g);
        // a neighbour's works: theirs to keep - but not the supply line: a bundle bared by a bank's
        // take-up (option A) is buried again under the ramp, its own cells left be (k=1 seed 3: the
        // ramp stopped at the bared line and a 23-row drop stood at the works' edge)
        if (go && go !== owner && go < PIPE_OWNERS) break;
        for (let y = lineY; y <= Math.min(world.height - 2, g + Li(2)); y += 1) {
          const id = PW.get(world, x, y) & ID_MASK;
          if (PW.mat.structural[id] || id === M.ORE || id === M.BEDROCK) continue;
          const o = PW.getOwner(world, x, y);
          if (o && o !== owner) continue;
          put(world, x, y, M.FOUNDATION, mix([108, 106, 100], [98, 90, 74], Math.min(1, d * SCALE_K / 22)), owner);
        }
        reach[side < 0 ? 0 : 1] = d;
        PW.refreshGroundTop(world, x);
      }
    }
    return reach;
  }

  // ---- N154 (the user's): the ground floor follows the ground ---------------------------------------
  // Within a budget of half a storey the floor is not one level row: each interior column's floor
  // sits on the natural surface, whose top cells become floor material - the surface is
  // transformed, not flattened. Walls and every storey above stay level at G; only the core
  // vaults' and the spawn pad's beds are levelled (and a hangar's whole floor: its door at grade).
  // The profile is 0 at those bands, eases a cell a column, and clamps to the budget.
  // The floor follows NATURAL ground only. On a heap, on fill, on any made ground the column
  // holds at G - so a re-found on its own wreck gets the flat blueprint and comes down with the
  // heap exactly as N100 wrote it (followed dips were packed to fill each re-seat and the
  // come-down chased its own tail), while a first seat - placed before the made-ground stage -
  // still rides the land.
  const FOLLOW = Li(14);   // the budget: how far the floor may ride above or below G (half a storey is 20)
  // (the land's own solid grounds - not loose heaps, not debris, not fill, not pavings: mat.terrain
  // counts those and a floor laid on them would ride a surface the crews are about to eat)
  const NATURAL = new Uint8Array(64);
  for (const id of [M.GRASS, M.TOPSOIL, M.SOIL, M.CLAY, M.GRAVEL, M.STONE, M.BEDROCK, M.SAND, M.ORE]) NATURAL[id] = 1;
  function floorProfile(world, p, canvas, worldX) {
    const S = PW.buildingKit && PW.buildingKit.S;
    if (!S || PW.NO_FLOOR_FOLLOW) return null;
    // (a mine never follows: its yard stands over its own workings, and a dropped floor line put
    // the suite's probe - and the yard's props - into the drift's open air)
    if (canvas.meta && canvas.meta.type === 'mine') return null;
    const { x0, x1, G } = p;
    const n = x1 - x0 + 1;
    const dy = new Int16Array(n);
    const hold = new Uint8Array(n);   // 1: this column's floor stays at G
    const ROLE = PW.buildingKit.ROLE;
    // (the rescale: the kit's storey is in today's rows - over the canvas's own reduction; at k=2 the
    // whole-storey band reached up over the low wing's roof and walked its turret plate diagonal)
    const ks = canvas.scaled || 1;
    const bandTop = canvas.ground - Math.round(S.FLOOR / ks) + Math.round(S.SLAB / ks);
    const holdSpan = (a, b) => { for (let x = Math.max(x0, a); x <= Math.min(x1, b); x += 1) hold[x - x0] = 1; };
    // walls and frames hold the line (their courses stay level; their feet already run down)
    for (let cx = 0; cx < canvas.width; cx += 1) {
      for (let y = bandTop; y < canvas.ground; y += 1) {
        const r = canvas.role[y * canvas.width + cx];
        if (r === ROLE.WALL || r === ROLE.FRAME || r === ROLE.STAIR || r === ROLE.CORE) { holdSpan(worldX + cx, worldX + cx); break; }
      }
    }
    // the levelled beds: core vaults, the spawn pad, a hangar's floor (the door drives out at grade)
    for (const k of canvas.cores || []) if (k.vault) holdSpan(worldX + k.vault.x0 - Li(2), worldX + k.vault.x1 + Li(2));
    if (canvas.pad) holdSpan(worldX + canvas.pad.x0 - Li(2), worldX + canvas.pad.x1 + Li(2));
    if (canvas.hangar) holdSpan(worldX + canvas.hangar.left, worldX + canvas.hangar.right);
    for (const d of canvas.doors || []) holdSpan(worldX + d.x - Li(3), worldX + d.x + Li(3));
    // N3 holds over N154: a drive-through ground storey (the gate halls' raise - the streets run
    // through them, every friendly hull with them) does not follow AT ALL for now. The tanks'
    // corridor reads the grade at b.ground flat, and a risen floor's cells stood in it as friendly
    // solids a tank will not crush - "no room", the whole town impassable (seed 7, pw-tank and
    // pw-vehicle). Teaching the corridor floorLineAt is PS's side; until that lands, the gate
    // halls stay level and the follow lives on farms, wings, posts and every unraised body.
    const drive = !!(canvas.meta && canvas.meta.hallRaise);
    if (drive) return null;
    const budget = FOLLOW, run = 1;
    let any = false;
    for (let k = 0; k < n; k += 1) {
      if (hold[k]) { dy[k] = 0; continue; }
      const g = p.natural(x0 + k);
      const id = PW.get(world, x0 + k, g) & 63;
      if (!NATURAL[id]) { hold[k] = 1; dy[k] = 0; continue; }   // heap, fill, made ground: hold at G
      dy[k] = Math.max(-budget, Math.min(budget, g - G));
      if (dy[k]) any = true;
    }
    if (!any) return null;
    // eased a step each `run` columns, holds pinned at 0 (both passes, so a band pulls its
    // neighbours in; the step lands on the run's grid so the two passes agree)
    const give = (k) => (k % run === 0 ? 1 : 0);
    for (let k = 1; k < n; k += 1) if (!hold[k]) dy[k] = Math.max(dy[k - 1] - give(k), Math.min(dy[k - 1] + give(k), dy[k]));
    for (let k = n - 2; k >= 0; k -= 1) if (!hold[k]) dy[k] = Math.max(dy[k + 1] - give(k + 1), Math.min(dy[k + 1] + give(k + 1), dy[k]));
    return { x0, dy, at: (x) => (x < x0 || x > x1 ? 0 : dy[x - x0]) };
  }
  // The canvas itself takes the profile, once, as a clone - so the stamp, the crews building the
  // blueprint cell by cell (options.grow), the as-built print and every suite read ONE truth and
  // pw-stamp and pw-repair need no change. Per shifted column the ground-storey band moves by dy:
  // down, the room stretches at its top (the row under the first slab repeats); up, the band's top
  // rows are cropped - the room gets shorter, never the slab overwritten. Furniture, lamps' baked
  // glow and the floor finish ride with their rows.
  function applyFloorFollow(canvas, follow, worldX) {
    const S = PW.buildingKit.S;
    // (the storey and a hall's raise in today's rows - the meta is never reduced - over the canvas's
    // own reduction, as in floorProfile)
    const ks = canvas.scaled || 1;
    const raise = (canvas.meta && canvas.meta.hallRaise) || 0;
    const bandTop = canvas.ground - Math.round((S.FLOOR + raise) / ks) + Math.round(S.SLAB / ks);
    const bandBot = Math.min(canvas.height - 1, canvas.ground + Li(2));   // the floor's own embed rows
    const c = { ...canvas, mat: canvas.mat.slice(), paint: canvas.paint.slice(), back: canvas.back.slice(),
      deco: canvas.deco.slice(), role: canvas.role.slice(),
      // (source: the pristine canvas, kept so a re-found can follow its NEW ground - the heap it
      // sinks with, the land at the end - instead of carrying a dead profile; costs nothing, the
      // growth holds these originals anyway)
      follow: { x0: follow.x0 - worldX, dy: follow.dy, source: canvas } };
    const W = canvas.width;
    for (let cx = 0; cx < W; cx += 1) {
      const d = follow.at(worldX + cx);   // (0 outside the body span and at every held column)
      if (!d) continue;
      const col = (y) => y * W + cx;
      if (d > 0) {
        // the floor drops: band rows walk down from the bottom, the top row's back repeats above
        for (let y = Math.min(canvas.height - 1 - d, bandBot); y >= bandTop; y -= 1) {
          const from = col(y), to = col(y + d);
          c.mat[to] = canvas.mat[from]; c.paint[to] = canvas.paint[from];
          c.back[to] = canvas.back[from]; c.deco[to] = canvas.deco[from]; c.role[to] = canvas.role[from];
        }
        for (let y = bandTop; y < bandTop + d; y += 1) {
          const to = col(y), src = col(bandTop);
          c.mat[to] = 0; c.paint[to] = 0; c.role[to] = 0; c.deco[to] = 0;
          c.back[to] = canvas.back[src] || c.back[to];
        }
      } else {
        // the floor rises: band rows walk up from the top; the band's own top rows are cropped
        for (let y = bandTop - d; y <= bandBot; y += 1) {
          const from = col(y), to = col(y + d);
          c.mat[to] = canvas.mat[from]; c.paint[to] = canvas.paint[from];
          c.back[to] = canvas.back[from]; c.deco[to] = canvas.deco[from]; c.role[to] = canvas.role[from];
        }
        // below the risen floor the column is the land's own: the canvas holds nothing there
        for (let y = bandBot + d + 1; y <= bandBot; y += 1) {
          const to = col(y);
          c.mat[to] = 0; c.paint[to] = 0; c.back[to] = 0; c.deco[to] = 0; c.role[to] = 0;
        }
      }
    }
    return c;
  }
  function place(world, canvas, worldX, options = {}) {
    // (the doorway guard arms inside and always disarms: a stale span must never veto another
    // building's cells)
    try { return placeInner(world, canvas, worldX, options); } finally { doorSpans = null; }
  }
  function placeInner(world, canvas, worldX, options = {}) {
    const style = options.style || (canvas.meta && canvas.meta.style) || 'modern';
    const seat = !!options.slopeSeat;
    const extent = measure(world, canvas, worldX, style, { slopeSeat: seat });
    if (!extent) return null;
    const p = extent.plan;
    const owner = options.owner || 0;
    const { G } = p;
    // (the doorway guard, armed for this placement: a door's open rows over the wall's thickness
    // of columns about its face, mapped to world rows the way the stamp will seat the canvas)
    const doorOy = G - canvas.ground;
    doorSpans = (canvas.doors || []).map((d) => ({ x0: worldX + d.x - 6, x1: worldX + d.x + 6, top: doorOy + d.top, bottom: doorOy + d.bottom }));
    // (and the NEIGHBOURS' doorways: with the compact towns packed tighter, building 13's plinth
    // and bags rose into building 12's door - a neighbour's works are as bound by an opening as
    // the building's own)
    if (world.buildings) for (const b of world.buildings) {
      if (!b || !b.doors || b.dismantled) continue;
      for (const d of b.doors) if (d.x + 8 >= worldX && d.x - 8 <= worldX + canvas.width) doorSpans.push({ x0: d.x - 6, x1: d.x + 6, top: d.top, bottom: d.bottom });
    }
    // N154: the floor's own line per column; the cut, the plinth and the canvas follow it, not G.
    const follow = seat ? null : floorProfile(world, p, canvas, worldX);   // (a seat's floor is flat)
    const lineAt = (x) => G + (follow ? follow.at(x) : 0);
    if (follow) canvas = applyFloorFollow(canvas, follow, worldX);
    // Three layers, stage 1 (flags=BACK_GRID): the footprint CUT goes - buildings never alter the
    // middle's terrain (the user's rule) - and the plinth becomes the FOUNDATION BLOCK in the back
    // grid, standing on the ground instead of in it. Off, both are as they were.
    const layered = !!(PW.BACK_GRID && PW.layers);
    const fg = layered ? PW.layers.ensure(world) : world;
    // Clear plants over the lot, then cut the building's own footprint down to the floor's line -
    // within the follow budget that line IS the surface, and nothing is dug at all.
    for (let x = p.x0 - Li(2); x <= p.x1 + Li(2); x += 1) {
      const L = lineAt(Math.max(p.x0, Math.min(p.x1, x)));
      for (let y = Math.min(ground(world, x), L) - Li(240); y < Math.min(ground(world, x), L); y += 1) PW.setLayer(world, 'deco', x, y, 0);
      if (!layered) for (let y = Math.min(ground(world, x), L); y < L; y += 1) dig(world, x, y);
    }
    // A plinth under the floor wherever the ground is only a little lower (on a level lot too).
    const vaultCols = seat ? (canvas.cores || []).filter((k) => !k.standing && k.vault).map((k) => [worldX + k.vault.x0 - Li(2), worldX + k.vault.x1 + Li(2)]) : [];
    // (a seat's skin: the slope's own top cells become made ground - its line, its height unchanged)
    if (seat && layered) for (let x = p.x0 - Li(4); x <= p.x1 + Li(4); x += 1) {
      const g = ground(world, x);
      for (let y = g; y < g + SKIN; y += 1) {
        const id = PW.get(world, x, y) & ID_MASK;
        if (PW.mat.terrain[id] && id !== M.WATER && !PW.getOwner(world, x, y) && !(PW.getFlags(world, x, y) & (PW.FLAG.ROAD | PW.FLAG.TUNNEL))) { PW.set(world, x, y, M.FILL, { quiet: true }); PW.setLayer(world, 'paint', x, y, rgb([104, 96, 84])); }
      }
    }
    for (let x = p.x0; x <= p.x1; x += 1) {
      const g = p.natural(x), L = lineAt(x);
      if (layered) {
        // (the FOUNDATION BLOCK, whatever the drop: from the floor line down to the ground the
        // building stands on - it replaces the plinth, the under-structure's piers and the deep
        // stage legs; no EMBED, nothing driven into the middle's soil)
        if (g > L) {
          // (a SLOPE SEAT stands on stilts, not a block: a beam under the floor, a leg every STILT_EVERY, the
          // ends, and the core vaults' own columns solid down to the slope - the core's foundation follows it)
          const leg = !seat || x - p.x0 < STILT_W || p.x1 - x < STILT_W || (x - p.x0) % STILT_EVERY < STILT_W
            || vaultCols.some(([a, b]) => x >= a && x <= b);
          for (let y = L; y < g; y += 1) {
            if (!leg && y >= L + BEAM_H) continue;
            PW.set(fg, x, y, M.FOUNDATION, { quiet: true }); PW.setLayer(fg, 'paint', x, y, rgb(seat && y >= L + BEAM_H ? [92, 94, 98] : [118, 116, 110])); if (owner) PW.setOwner(fg, x, y, owner);
          }
          if (owner) (fg.held || (fg.held = new Set())).add(owner);
        }
      } else if (g > L && g <= L + PLINTH) {
        for (let y = L; y < g + (g > L + FLAT ? EMBED : 0); y += 1) put(world, x, y, M.FOUNDATION, [118, 116, 110], owner);
      }
    }
    // (three layers: the walls, the under-structure, the skirt and the ramps are the middle's
    // works for a building - under the flag they go; the block above holds, the hill stands)
    const walls = layered ? [] : p.uphill.map((side) => retainingWall(world, p, side, owner)).filter(Boolean);
    const under = layered ? null : underStructure(world, p, owner);
    if (!layered) giftSkirt(world, p, owner, extent);
    // N3 vehicle rule: the rim ramps - and its reach is part of the WORKS, so the suite's
    // extent relations, re-seat erasure and the apron sigs all see the same span.
    const runwaySide = canvas.runway ? Math.sign(canvas.runway.direction || (canvas.meta && canvas.meta.facing) || 0) : 0;
    const rampReach = layered ? null : apronRamp(world, p, owner, [extent.left, extent.right], runwaySide);
    // (the cores' vaults hang under the floor with it, in the ground or among the stage's piers)
    // N73 (options.grow): cores first - only the gift is stamped; the body stays blueprint.
    const stamp = options.grow ? stampGift(world, canvas, worldX, G, owner)
      : PW.stampBuilding(world, canvas, worldX, G, { owner });
    if (stamp && under && under.posts) stamp.posts = under.posts;   // (N124: see underStructure)
    // Option A: the canvas's street margin beside the body is stamped at the floor's line, and with
    // floors planned on the land that line can stand a row or few over the land beside the body - a
    // paved lid over an open seam, 'no room' to a hull (k=1 seed 7: two rows of asphalt over a one-row
    // gap at 1798). The seam under a margin's paving is bedded down to the ground.
    if (!PW.NO_MARGIN_BED && !layered) bedMargins(world, canvas, worldX, G, owner, p);
    const beds =canvas.cores.filter((k) => !k.standing && k.vault)
      .map((k) => ({ x0: worldX + k.vault.x0, x1: worldX + k.vault.x1, bottom: G + k.vault.bottom - canvas.ground + Li(11) })).sort((u, v) => u.x0 - v.x0);
    if (!layered) bedUnderbody(world, beds, G, p.natural, owner);
    if (!layered) for (const k of canvas.cores) {
      if (k.standing || !k.vault) continue;
      coreRoots(world, worldX + k.x, G + k.vault.bottom - canvas.ground + Li(12), owner);
    }
    const cores = canvas.cores.map((c) => ({ x: worldX + c.x, y: G + c.y - canvas.ground }));
    return { stamp, plan: p, walls, under, cores,
      works: [extent.left - (rampReach ? rampReach[0] : 0), extent.right + (rampReach ? rampReach[1] : 0)], grown: !!options.grow };
  }

  // (see place: what the margin paved, bedded down to the ground - at most a storey's slab deep; a
  // deeper fall beside a body is the apron ramp's)
  function bedMargins(world, canvas, worldX, G, owner, p) {
    const ox = Math.round(worldX), band0 = G - Li(3), DEEP = Li(12);
    for (let wx = ox; wx < ox + canvas.width; wx += 1) {
      if (wx >= p.x0 && wx <= p.x1) continue;
      if (wx < 1 || wx >= world.width - 1) continue;
      // (the paving's first cell from the floor's line up, then down through it to its last: a street
      // slab is laid at and under the line)
      const paved = (y) => PW.getOwner(world, wx, y) === owner && !PW.mat.open[PW.get(world, wx, y) & ID_MASK];
      let low = -1;
      for (let y = band0; y <= G + Li(2) && low < 0; y += 1) if (paved(y)) low = y;
      if (low < 0) continue;
      while (low < world.height - 3 && paved(low + 1)) low += 1;
      let y = low + 1;
      while (y < world.height - 2 && y - low <= DEEP && PW.mat.open[PW.get(world, wx, y) & ID_MASK] && !(PW.getFlags(world, wx, y) & (PW.FLAG.TUNNEL | PW.FLAG.HOLLOW))) y += 1;
      if (y - low > DEEP || y === low + 1) continue;
      for (let yy = low + 1; yy < y; yy += 1) {
        if ((PW.get(world, wx, yy) & ID_MASK) === M.WATER) break;
        put(world, wx, yy, M.FOUNDATION, [118, 116, 110], owner);
      }
      PW.refreshGroundTop(world, wx);
    }
  }

  // N154: a re-found building's blueprint, re-followed on the ground it stands on NOW - the heap it
  // came down onto, the land once the heap is eaten (pw-cores calls this each re-seat). Always from
  // the pristine source, never a clone of a clone; null means "use the canvas as it is".
  function refollow(world, canvas, worldX, G) {
    if (PW.NO_FLOOR_FOLLOW) return null;
    const x0 = worldX + canvas.body.left, x1 = worldX + canvas.body.right;
    const p = { x0, x1, G, natural: (x) => world.groundTop[Math.max(0, Math.min(world.width - 1, x))] };
    const f = floorProfile(world, p, canvas, worldX);
    return f ? applyFloorFollow(canvas, f, worldX) : canvas;
  }
  // N154: the floor's row at column x for a placed building - b.ground plus the follow profile the
  // canvas clone carries. The one lookup every check and system should use instead of b.ground flat.
  function floorLineAt(b, x) {
    const f = b && b.canvas && b.canvas.follow;
    if (!f) return b ? b.ground : 0;
    return b.ground + (f.dy[(x - b.ox) - f.x0] || 0);
  }
  PW.foundations = { plan, measure, place, lie, allows, rockTerrace, coreRoots, bedUnderbody, floorLineAt, refollow, stampGift, siteColumn, STEEP, STYLE, CUT_MAX, CUT_MAX_HANGAR };
})();
