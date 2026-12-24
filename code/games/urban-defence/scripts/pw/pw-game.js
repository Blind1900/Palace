'use strict';
// The match (N6): two sides, left and right, each holding its capital at its end of the map, and
// the neutral towns between. The game is destruction and building over the ruins: a side is beaten
// when none of its capitals has a living core, and the winner is the side that beats it and raises
// a capital of its own over its ruins. No capture (the user's, 2026-11-22).
// Each side is played by a person or by the computer (PW.ai) - a person against the computer, or
// the computer against itself while the person watches and may take either side's chair at any
// moment and hand it back. The computer plays by the person's rules: the same seeds, deployments
// and orders, and only what its side can see.
// This module holds the match's state and its rules; the menu, the HUD and the game bar are
// PW.gameUI's, the computer players PW.ai's.
(function () {
  const PW = window.PW;
  const SCALE_K = (PW.SCALE && PW.SCALE.k) || 1;
  const Li = (n) => (SCALE_K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / SCALE_K)));
  const SIDES = ['left', 'right'];
  const other = (side) => (side === 'left' ? 'right' : 'left');
  // (ECONOMY stage 1, the user's 12-19: the PROCESSING PLANT - HM and water in, ENERGY out - behind PW.ENERGY, on by default)
  const KINDS = { capital: 'capital', farm: 'farm', military: 'military', plant: 'plant', mine: 'mine' };   // (stage 5: the mine)
  const energyOn = () => PW.ENERGY !== false;
  const START = { hm: 500, sm: 300, pop: 10, energy: 500 };   // each side's purse at the start (the user's design doc; the ENERGY float = the HM opening, the plan's §0)

  // Whose a building is: worldgen's records carry the side, the growth engine's the faction.
  const ownerOf = (b) => (b && (b.faction ?? b.side)) || null;

  function create(world, opts = {}) {
    const mode = opts.mode === 'watch' ? 'watch' : 'versus';
    const human = mode === 'versus' ? (opts.human === 'right' ? 'right' : 'left') : null;
    // (N120, the user's: a side starts with no territory - no home town; the match opens with each
    // side placing its first seed, the core bunker, and the clock starts when both stand. N115's
    // gameplay test is the same opening at four times the build speed. A world made with its home
    // towns - towns=1, the suites' fixtures - plays from them as before.)
    const test = !!opts.test;
    const placing = SIDES.some((side) => !(world.settlements || []).some((s) => s.side === side));
    const match = { world, app: opts.app || null, mode, human, seed: opts.seed || 0, clock: 0,
      over: false, winner: null, reason: '', view: human || 'both', log: [], sides: {}, test, phase: placing ? 'placing' : 'play' };
    for (const side of SIDES) {
      const home = (world.settlements || []).find((s) => s.side === side);
      const site = ((world.layout && world.layout.sites) || []).find((s) => s.side === side);
      match.sides[side] = {
        side, style: home ? home.style : (world.styles && world.styles[side]) || 'modern',
        // (where its capital stands, and which way the enemy lies - in the test, its empty home pad
        // till its capital is placed)
        home: home ? Math.round((home.streetLeft + home.streetRight) / 2) : site ? Math.round((site.x0 + site.x1) / 2)
          : (side === 'left' ? Li(2000) : world.width - Li(2000)),
        dir: side === 'left' ? 1 : -1,
        controller: side === human ? 'human' : 'ai',
        ai: null,
        placed: !placing,
      };
      const stock = world.stock || (world.stock = {});
      const purse = stock[side] || (stock[side] = { sm: 0, hm: 0, water: 0 });
      purse.hm = (purse.hm || 0) + START.hm;
      purse.sm = (purse.sm || 0) + START.sm;
      if (energyOn()) purse.energy = (purse.energy || 0) + START.energy;
      // (the towns' first count comes a little into the match: till then, the design doc's POP)
      if (!purse.pop) { purse.pop = START.pop; purse.workers = START.pop; }
    }
    // N116 (the user's): no city levels by itself in a match - its side buys each level (upgrade);
    // N115: and each side's military faces the enemy's end
    if (world.capitalGrowth) { world.capitalGrowth.manual = true; world.capitalGrowth.factionFacing = true; }
    for (const side of SIDES) brainsFor(match, side);
    if (placing) world.visionExtra = SIDES.map((side) => { const [x0, x1] = thirdOf(world, side); return { side, x0, x1, start: true }; });
    // (N130: the neutral towns open the match at their lowest level - see neutrals)
    const eng = world.capitalGrowth;
    for (const c of (eng && eng.cities) || []) if ((!c.faction || c.faction === 'neutral') && c.firstLevel) c.level = c.firstLevel;
    current = match;
    // N103/N114: every turret, launcher and interceptor base that stands takes its piece now, in the
    // match's hands (one already seated, silent, before the match - freed)
    if (PW.mounts) {
      for (const u of world.defence || []) if (u.mount && !u.dead) { u.hold = false; adopt(u); }
      PW.mounts.relay(world);   // (a plate the passes just dug through is laid again by it)
      PW.mounts.sweep(world, { armed: true });
    }
    alert(match, null, placing ? (human ? `Your capital bunker is set down at the back of the ${human} third; farms and homes grow behind it, your military in front.` : 'Each side\'s capital bunker is set down at the back of its land.')
      : mode === 'watch' ? 'The computer plays both sides. Take either chair from the top bar.'
      : `You hold the ${human} capital. Destroy the enemy, then raise your capital over their ruins.`, '');
    return match;
  }

  // ---- N115: the starting capitals ------------------------------------------------------------------
  // In the gameplay test each side chooses where its capital starts, in its own third of the map:
  // a capital seed whose main is the core bunker. The match's clock starts when both stand.
  const thirdOf = (world, side) => (side === 'left' ? [Li(200), Math.round(world.width / 3)] : [Math.round(world.width * 2 / 3), world.width - Li(200)]);
  function placeStart(match, side, x) {
    const st = match.sides[side];
    if (match.phase !== 'placing' || !st || st.placed) return { ok: false, note: 'no starting capital to place' };
    const r = seed(match, side, 'capital', Math.round(x), { start: true });
    if (!r.ok) return r;
    st.placed = true;
    st.home = r.city.x;
    st.capital = r.city.id;
    alert(match, null, `${side.toUpperCase()} places its starting capital`, side === match.human ? 'good' : '', x);
    return r;
  }
  // (the user's 12-17 order 6: the capital BUNKER is set down by itself for every side, the player's too,
  // FARTHER BACK - toward its map edge: from the outer quarter of its home site, stepping inward a lot at
  // a time, then outward, till a spot takes it. Its back - the edge side - is the farms' and the people's,
  // its front - the middle's side - the military's: see pw-capital-growth's militariseDrop and pw-ai's grow)
  const BACK_SHARE = 0.25;
  function backOf(match, side) {
    const world = match.world, st = match.sides[side];
    const site = ((world.layout && world.layout.sites) || []).find((s) => s.side === side);
    if (!site) return st.home;
    const w = site.x1 - site.x0;
    return Math.round(st.dir > 0 ? site.x0 + w * BACK_SHARE : site.x1 - w * BACK_SHARE);
  }
  function placeAi(match, side) {
    const st = match.sides[side], from = backOf(match, side);
    for (let k = 0; k < 24; k += 1) {
      // (inward - toward the middle - first, then out toward the edge)
      const x = from + (k % 2 ? st.dir : -st.dir) * Math.ceil(k / 2) * Li(110);
      if (placeStart(match, side, x).ok) return true;
    }
    return false;
  }
  function placing(match) {
    const world = match.world;
    // (each side sees its own third while it chooses - given at create)
    for (const side of SIDES) if (!match.sides[side].placed) placeAi(match, side);
    if (SIDES.every((side) => match.sides[side].placed)) {
      world.visionExtra = (world.visionExtra || []).filter((g) => !g.start);
      match.phase = 'play';
      alert(match, null, match.human ? `Both capitals stand. Destroy the enemy, then raise your capital over their ruins.` : 'Both capitals stand: the match begins.', 'good');
    }
  }

  // The military buildings' defences come alive for the match: every turret, launcher and interceptor
  // a building carries stands on its plate (N103, N114) and is seated by the mounts sweep - below in
  // create, and as plates rise - each knowing its building, dying with it. (The wheeled batteries
  // once set down beside a building are gone: the user's, N114 - artillery is not a vehicle.)

  // (No passes: the match once bored a road through every mountain between the capitals as it
  // opened. The user's rule now: a seed never makes a tunnel at once - a city builds its road through
  // a mountain at level 3 (pw-capital-growth), and an army crosses a mountain only by such a tunnel.)

  // ---- The rules, looked at once a second ----------------------------------------------------------
  const HACK_TIME = 15;        // s at a panel (the user's design doc)
  const HACK_REACH = Li(14);       // cells either side of the panel a hacker may stand
  const SILENCE = 45;          // s a hacked base's defences stay silent
  const SILENCED = 0.6;        // ...this share of them (at least one)
  const COOLDOWN = 120;        // s before the same base can be hacked again
  const SIGHT_FOR = 60;        // s a hacked population building shares its side's sight
  const MANUAL_IDLE = 4;       // s a unit the person let go of waits before going its own way again
  const GUARDS = 2;            // guards a base sends out as its defences come back
  const RAISED = 0.25;         // how far up the seat of a capital over the ruins must stand to win

  const byId = (match) => {
    const map = new Map();
    for (const b of match.world.buildings || []) if (b) map.set(b.id, b);
    return map;
  };
  // A core lives while any of its cells does, where it is now (risen, floating or home): the cores'
  // own death watch passes over a standing one, so the cells are read here.
  function livingCore(b, world) {
    // (the user's, 2026-11-29: a building cut off from its city's main by the bundle is decaying - it
    // no longer counts towards the win; pw-cores' cutWatch)
    if (b.cutOff || b.decayed) return false;
    return (b.cores || []).some((c) => {
      if (c.dead || c.lost) return false;
      if (!world) return true;
      const g = PW.gridOf ? PW.gridOf(world, b) : world;   // (three layers: core cells live in the building's grid)
      for (let dy = -Li(4); dy <= Li(4); dy += 1) for (let dx = -Li(4); dx <= Li(4); dx += 1) {
        if ((PW.get(g, c.x + dx, Math.round(c.y) + dy) & PW.ID_MASK) === PW.M.CORE) return true;
        if (g !== world && (PW.get(world, c.x + dx, Math.round(c.y) + dy) & PW.ID_MASK) === PW.M.CORE) return true;   // (a risen core is a unit in the MIDDLE)
      }
      return false;
    });
  }
  // (a seat's MAIN core - the orb in its core bunker's pit - destroyed: dead, lost, or not a cell of it left
  // round its place. A seat with no main core is never 'down' by this)
  function mainDown(b, world) {
    const mains = (b.cores || []).filter((c) => c.orb && c.kind === 'main' && !c.small);
    if (!mains.length) return false;
    return mains.every((c) => {
      if (c.dead || c.lost) return true;
      const g = PW.gridOf ? PW.gridOf(world, b) : world;
      for (let dy = -Li(8); dy <= Li(8); dy += 1) for (let dx = -Li(8); dx <= Li(8); dx += 1) {
        if ((PW.get(g, c.x + dx, Math.round(c.y) + dy) & PW.ID_MASK) === PW.M.CORE) return false;
        if (g !== world && (PW.get(world, c.x + dx, Math.round(c.y) + dy) & PW.ID_MASK) === PW.M.CORE) return false;
      }
      return true;
    });
  }
  // A city's buildings: its seat and every lot placed round it.
  function buildingsOf(city, ids) {
    const out = [];
    const add = (id) => { const b = ids.get(id); if (b) out.push(b); };
    if (city.main) add(city.main.owner);
    for (const s of ['left', 'right']) for (const lot of (city.rings && city.rings[s]) || []) add(lot.owner);
    return out;
  }

  function rules(match) {
    const world = match.world, ids = byId(match);
    // Defences die with their building.
    for (const u of world.defence || []) {
      if (u.dead || !u.building) continue;
      const b = ids.get(u.building);
      if (!b || b.ruined || b.coresOpen) PW.defence.hurt(world, u, 999, 'ruined');
    }
    // The person let go of a unit: after a moment it goes its own way again (the design doc).
    for (const side of SIDES) for (const u of unitsOf(match, side)) {
      if (u.game && u.game.order.type === 'manual' && match.clock - u.game.manualAt > MANUAL_IDLE) {
        const held = [PW.troops, PW.tanks, PW.mechs, PW.jets].some((m) => m && m.held && m.held() === u);
        if (!held) u.game.order = { type: 'auto' }; else if (u.walk === 0 && !u.drive) u.game.manualAt = match.clock - MANUAL_IDLE + 1;
      }
    }
    hacks(match, ids);
    recover(match);
    ruins(match, ids);
    heal(match);
  }

  // ---- Healing (N4, the user's design doc): a man passing his side's housing is patched up, and
  // every unit on the ground by its side's standing military base - its posts' medics and fitters
  // too. Under fire or not: the reach is the building's walls and a short way round them.
  const HEAL_MAN = 5;          // hp a second for a trooper (of his 100)
  const HEAL_HULL = 2;         // a second for a tank's or mech's armour (of 100), at a base only
  const HEAL_REACH = Li(40);       // cells beyond a building's walls
  const HP_FULL = 100;         // (troopers, tanks and mechs all start at 100)
  function heal(match) {
    const world = match.world, at = { left: [], right: [] };
    for (const b of world.buildings || []) {
      const side = ownerOf(b);
      if (at[side] && (b.type === 'military' || b.type === 'population') && standing(b)) at[side].push(b);
    }
    for (const list of ['troops', 'tanks', 'mechs']) {
      const man = list === 'troops';
      for (const u of world[list] || []) {
        // (a unit's own full - a mech's 300 since the user's x3, 12-18: u.hpMax - healed back to it in
        // the time a 100 takes, the fitters' rate scaled by it; PS's ask)
        const full = u.hpMax || HP_FULL;
        if (u.dead || !at[u.side] || !(u.hp < full)) continue;
        const by = at[u.side].find((b) => (man || b.type === 'military')
          && u.x >= b.body.left - HEAL_REACH && u.x <= b.body.right + HEAL_REACH
          && u.y >= b.body.top - HEAL_REACH && u.y <= b.body.bottom + HEAL_REACH);
        if (!by) continue;
        u.hp = Math.min(full, u.hp + (man ? HEAL_MAN : HEAL_HULL * full / HP_FULL));
        u.healedAt = match.clock;
      }
    }
  }

  // ---- The capitals' levy: each standing capital pays its side HM by its level, a second at a
  // time - the war's purse beside what the mines bring in (they alone fielded a trooper or two a
  // minute: a match would last an afternoon)
  const LEVY = 0.5;            // HM a second per level of a standing capital
  function levy(match) {
    const eng = match.world.capitalGrowth;
    if (!eng) return;
    for (const c of eng.cities) {
      if (c.kind !== 'capital' || c.fallen || !match.sides[c.faction]) continue;
      const purse = match.world.stock[c.faction];
      if (purse) purse.hm = (purse.hm || 0) + LEVY * (c.level || 1);
    }
  }

  // ---- Hacking (the user's: military - its defences go silent for a while; population - its
  // side's sight is yours for a while). A trooper the person controls, or one sent to hack, standing
  // at the panel on the top floor for 15 s; leaving or dying breaks it off.
  function hacks(match, ids) {
    const world = match.world;
    for (const t of world.troops || []) {
      const g = t.game;
      if (!g || t.dead) { if (g) g.hack = null; continue; }
      const hacking = g.order.type === 'hack' || g.order.type === 'manual';
      const at = hacking ? panelAt(match, t, ids) : null;
      if (!at) {
        if (g.hack && g.hack.progress > 0) alert(match, t.side, 'Hack broken off', 'bad', t.x);
        g.hack = null;
        continue;
      }
      if (!g.hack || g.hack.b !== at.b.id) {
        g.hack = { b: at.b.id, progress: 0 };
        alert(match, ownerOf(at.b), `Your ${at.b.type === 'military' ? 'base' : 'tower'} is being hacked!`, 'bad', t.x);
        if (PW.troops.work) PW.troops.work(t, at.panel);
      }
      g.hack.progress += 1;
      if (g.hack.progress < HACK_TIME) continue;
      g.hack = null;
      g.order = { type: 'auto' };
      hacked(match, at.b, t.side);
    }
  }
  // Where a man stands to work a panel: on its floor, in front of the console, clear of the walls and
  // pillars round it (a console can sit behind a pillar's edge) - the nearest such spot to its middle.
  function standAt(world, p, b) {
    // (three layers: the panel and its floor live in the building's grid)
    const g = b && PW.gridOf ? PW.gridOf(world, b) : world;
    const { mat, width: W } = g, solid = (x, y) => {
      const id = mat[y * W + x] & PW.ID_MASK;
      return PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id] && id !== PW.M.PLATFORM;
    };
    const fits = (x) => {
      for (let xx = x - Li(3); xx <= x + Li(3); xx += 1) {
        if (!solid(xx, p.y) && (mat[p.y * W + xx] & PW.ID_MASK) !== PW.M.PLATFORM) return false;   // (the floor under it)
        for (let y = p.y - Li(26); y < p.y; y += 1) if (solid(xx, y)) return false;                      // (room for it)
      }
      return true;
    };
    for (let d = 0; d <= HACK_REACH - Li(2); d += 1) for (const s of [1, -1]) if (fits(p.x + s * d)) return { x: p.x + s * d, y: p.y - 1 };
    return { x: p.x, y: p.y - 1 };
  }
  // The enemy panel this trooper stands at, if any (a base off its cooldown, a tower standing).
  function panelAt(match, t, ids) {
    for (const b of match.world.buildings || []) {
      if (!b || !standing(b) || !(b.panels || []).length) continue;
      const owner = ownerOf(b);
      if (owner === t.side || (b.type !== 'military' && b.type !== 'population')) continue;
      if (t.x < b.body.left - Li(20) || t.x > b.body.right + Li(20)) continue;
      if (b.type === 'military' && (b.hackedUntil || 0) > match.clock) continue;
      for (const p of b.panels) if (Math.abs(t.x - p.x) <= HACK_REACH && t.y >= p.y - Li(6) && t.y <= p.y + Li(34)) return { b, panel: p };
    }
    return null;
  }
  function hacked(match, b, by) {
    const world = match.world, owner = ownerOf(b);
    if (b.type === 'military') {
      // (its batteries and turrets, and any battery standing in its compound)
      const near = (world.defence || []).filter((u) => !u.dead && u.side === owner
        && (u.building === b.id || (u.x > b.body.left - Li(300) && u.x < b.body.right + Li(300))));
      const n = Math.max(1, Math.ceil(near.length * SILENCED));
      for (const u of near.slice(0, n)) silence(match, u, SILENCE);
      b.hackedUntil = match.clock + SILENCE + COOLDOWN;
      b.recoverAt = match.clock + SILENCE;
      alert(match, by, `Base hacked: ${Math.min(n, near.length)} of its defences silent for ${SILENCE} s`, 'good', b.body.left);
      alert(match, owner, `A base was hacked: its defences are down for ${SILENCE} s`, 'bad', b.body.left);
    } else {
      if (PW.vision) PW.vision.grant(world, by, owner, SIGHT_FOR);
      alert(match, by, `Tower hacked: you see what the ${owner} side sees for ${SIGHT_FOR} s`, 'good', b.body.left);
      alert(match, owner, 'A tower was hacked: the enemy sees what you see', 'bad', b.body.left);
    }
  }
  // (silent: PS's disable when it is in, else the battery holds its fire until then)
  function silence(match, u, seconds) {
    if (PW.units && PW.units.disable) PW.units.disable(u, seconds);
    else { u.hold = true; u.silentUntil = match.clock + seconds; }
  }
  // A hacked base's defences come back; it sends out its guards.
  function recover(match) {
    const world = match.world;
    for (const u of world.defence || []) if (u.silentUntil && match.clock >= u.silentUntil) { u.hold = false; u.silentUntil = 0; }
    for (const b of world.buildings || []) {
      if (!b || !b.recoverAt || match.clock < b.recoverAt) continue;
      b.recoverAt = 0;
      const side = ownerOf(b);
      if (b.type !== 'military' || !standing(b) || !match.sides[side] || !PW.troops) continue;
      // (three layers, plan R1: the recovered base's guards appear INSIDE, on the panel's storey
      // at the drawn posts, and fight along it; without posts there, the street exit as before)
      if (PW.BACK_GRID && (b.panels || [])[0] && (b.slots || []).some((s) => s.storey === b.panels[0].storey)) {
        const ps2 = b.slots.filter((s) => s.storey === b.panels[0].storey);
        for (let i = 0; i < GUARDS && i < ps2.length; i += 1) {
          const sl = ps2[i];
          const g = PW.troops.create(world, { x: sl.x + 0.5, y: sl.y - 1, side, style: match.sides[side].style, facing: match.sides[side].dir,
            unit: 'guard', post: { x: sl.x, y: sl.y - 1 }, inside: b.id });
          if (g) g.game = { side, kind: 'trooper', base: b.id, order: { type: 'hold' }, goal: null, born: match.clock, guard: true };
        }
        continue;
      }
      const at = exitOf(match, b, 'guard');
      if (!at) continue;   // (N130: guards too come up from its core - a base without one sends none)
      for (let i = 0; i < GUARDS; i += 1) {
        // (PS's guards: the lavender men, holding their post by the base - each up at the core's
        // exit, where spawnPoint finds a man room, or not at all)
        const p = PW.units && PW.units.spawnPoint ? PW.units.spawnPoint(world, 'trooper', at.x + i * Li(8), at.y) : { x: at.x + i * Li(8), y: at.y - 1 };
        if (!p) continue;
        const g = PW.troops.create(world, { x: p.x + 0.5, y: p.y, side, style: match.sides[side].style, facing: match.sides[side].dir,
          unit: 'guard', post: { x: p.x, y: p.y } });
        if (g) g.game = { side, kind: 'trooper', base: b.id, order: { type: 'hold' }, goal: null, born: match.clock, guard: true };
      }
      alert(match, side, 'The base\'s defences are back - guards sent out', '', b.body.left);
    }
  }

  // ---- Ruins and the win ----------------------------------------------------------------------------
  // A city falls when not one core of any of its buildings lives: it claims no ground and grows no
  // more, and its ruins are open to anyone's seed. A side is beaten when its STARTING capital falls
  // (the user's 12-17 rule); in a world made with home towns - no starting capital - when all its
  // capitals have fallen and a capital the other planted over their ruins stands.
  function ruins(match, ids) {
    const world = match.world, eng = world.capitalGrowth;
    if (!eng) return;
    for (const c of eng.cities) {
      if (c.fallen) continue;
      const bs = buildingsOf(c, ids);
      if (c.kind === 'capital') {
        // (THE USER'S 12-19 TEST GOAL, Checklist turn 307: 'one side has to destroy the other's MAIN BUNKER
        // CORE' - a capital falls when the main core in its seat's pit is destroyed, whatever else of it still
        // lives; or, as before, when no core of it lives)
        const seat = c.main && c.main.placed && ids.get(c.main.owner);
        if ((seat && mainDown(seat, world)) || (bs.length && !bs.some((b) => livingCore(b, world)))) {
          c.fallen = true;
          c.fallenAt = match.clock;
          alert(match, null, `${(c.faction || 'neutral').toUpperCase()} capital ${c.id} has fallen`, c.faction === match.human ? 'bad' : 'good', c.x);
        }
        continue;
      }
      // (the user's 12-18, turn 267: ANY territory - a farm town, a military one, a neutral town - whose
      // every core is gone can no longer regrow: it falls as a capital does, claims nothing, grows nothing,
      // and nature takes its ruins back (pw-capital-growth overgrow). Only once it has HAD a living core:
      // a town just taking root, its buildings still rising, has none yet and is not a ruin.)
      if (bs.some((b) => livingCore(b, world))) { c.hadCore = true; continue; }
      if (c.hadCore && bs.length) {
        c.fallen = true;
        c.fallenAt = match.clock;
        alert(match, null, `${(c.faction || 'neutral').toUpperCase()} ${c.kind || 'town'} ${c.id} has fallen - its last core is gone, it will not regrow`, c.faction === match.human ? 'bad' : '', c.x);
      }
    }
    for (const side of SIDES) {
      const foe = other(side);
      // THE USER'S 12-17 WIN RULE: a side is beaten when its STARTING capital falls - at once, whatever
      // other capitals it still holds (the winner may then raise its own over the ruins, N6/N8's half).
      // Every forward capital it planted counted before, and a side planting one every third seed was
      // never beaten in thirty minutes on any seed - the starting one is the farthest back of all.
      // (A world made with its home towns has no starting capital: there all its capitals still count.)
      const first = eng.cities.find((c) => c.kind === 'capital' && c.faction === foe && c.start);
      if (first && first.fallen) {
        match.over = true;
        match.winner = side;
        match.reason = `The ${foe} side's first capital has fallen: the ${side} side wins.`;
        alert(match, null, match.reason, side === match.human ? 'good' : 'bad');
        return;
      }
      if (first) continue;
      const theirs = eng.cities.filter((c) => c.kind === 'capital' && c.faction === foe);
      if (!theirs.length || theirs.some((c) => !c.fallen)) continue;
      // (a capital of ours over their ruins, its seat raised: pillars and floors up - a quarter of it)
      const raised = eng.cities.find((c) => {
        if (c.kind !== 'capital' || c.faction !== side || c.fallen || !theirs.some((f) => f.id === c.overRuins)) return false;
        const seat = c.main && c.main.placed && ids.get(c.main.owner);
        return !!seat && !seat.ruined && (seat.health || 0) >= RAISED && livingCore(seat, world);
      });
      if (!raised) continue;
      match.over = true;
      match.winner = side;
      match.reason = `The ${foe} side is destroyed, and the ${side} capital rises over their ruins.`;
      alert(match, null, match.reason, 'good');
      return;
    }
  }
  // (a fallen capital of the enemy's whose ruins lie under x)
  function ruinsAt(match, side, x) {
    const eng = match.world.capitalGrowth;
    if (!eng) return null;
    return eng.cities.find((c) => c.fallen && c.kind === 'capital' && c.faction === other(side)
      && x >= c.edge.left - Li(60) && x <= c.edge.right + Li(60)) || null;
  }

  // A line for the HUD's alert list (side null: everyone's).
  function alert(match, side, text, tone = '', x = null) {
    match.log.push({ t: match.clock, side, text, tone, x });
    if (match.log.length > 40) match.log.shift();
  }

  // ---- N130 (the user's, 2026-11-24): the neutral towns grow through the match ------------------------
  // They start at the lowest level (the world lays them at their first) and, with no side to buy their
  // levels, the match raises them itself - one level every NEUTRAL_EVERY seconds, staggered town by
  // town, to the top their kind allows - and each level-up does what any city's does: its lots and
  // streets, a bridge over water in its way, its road through a mountain, its tunnel down from its core.
  // A town that has fallen grows no more.
  const NEUTRAL_FIRST = 120, NEUTRAL_EVERY = 150;
  function neutrals(match) {
    const eng = match.world.capitalGrowth;
    if (!eng || !eng.upgrade || match.neutralHold) return;   // (neutralHold: a suite's pause on them)
    for (const c of eng.cities) {
      if ((c.faction && c.faction !== 'neutral') || c.fallen) continue;
      if (c.neutralAt === undefined) {
        // (the match opens it at its lowest level - the level of the buildings it stands with)
        if (c.firstLevel) c.level = c.firstLevel;
        c.neutralAt = match.clock + NEUTRAL_FIRST + (c.id * 47) % 90;
      }
      c.neutralGrows = true;
      if (match.clock < c.neutralAt) continue;
      const r = eng.upgrade(c);
      // (refused for now - a fresh blast near, its main still building - it tries again soon)
      c.neutralAt = match.clock + (r.ok ? NEUTRAL_EVERY : 20);
      if (r.ok) alert(match, null, `A neutral town grows to level ${r.level}`, '', c.x);
    }
  }
  function step(match, dt) {
    if (match.over) return;
    if (match.phase === 'placing') { placing(match); return; }   // (N115: the clock waits for both capitals)
    match.clock += dt;
    for (const side of SIDES) {
      const s = match.sides[side];
      if (s.controller === 'ai' && s.ai) s.ai.step(dt);
      else if (s.builder) s.builder.step(dt);   // (PROMPTED OPTIONS: the person's side builds itself)
    }
    match.autoClock = (match.autoClock || 0) - dt;
    if (match.autoClock <= 0) { match.autoClock = AUTO_EVERY; advance(match); }
    stepBays(match, dt);   // (ECONOMY stage 6: the vehicle bays build what was ordered)
    match.ruleClock = (match.ruleClock || 0) - dt;
    if (match.ruleClock <= 0) { match.ruleClock = 1; rules(match); levy(match); neutrals(match); if (PW.ai && PW.ai.neutral) PW.ai.neutral(match); }
    if (!PW.units || !PW.units.order) {
      for (const list of ['tanks', 'mechs']) for (const u of match.world[list] || []) if (u.game && u.game.goal != null) towards(u);
    }
  }

  // ---- Who plays which side ------------------------------------------------------------------------
  // (watching: the person takes a side's chair - the computer steps aside for it - or hands it back)
  // PROMPTED OPTIONS (the user's 12-19, approved; board/PROMPTED-OPTIONS-PLAN-wgm-ps.md): the person picks OFFERS
  // and upgrades only - the side's seeds and defences build themselves, by PS's BUILDER brain (pw-ai: rebuild,
  // grow and fortify, never a unit), spending only above the side's RESERVE: OFFERS_RESERVE of its HM, or the
  // price of the offer the person has pinned to save for. The computer's full brain honours the same reserve.
  // PW.OFFERS = false: the old way (the SEED/BUILD tools by hand); the test world (start=test) keeps the tools.
  const OFFERS_RESERVE = 0.4;
  const offersOn = (match) => PW.OFFERS !== false && !match.test;
  const pinnedOf = (match, side) => { const st = match.sides[side]; return st && st.saveFor && OFFERS[st.saveFor] ? offerPrice(match, side, st.saveFor).hm : 0; };
  function reserveOf(match, side) {
    return Math.max(Math.round((purse(match, side).hm || 0) * OFFERS_RESERVE), pinnedOf(match, side));
  }
  // (the brains a side's chair calls for: the computer's full brain in its chair; the person's builder when the
  // offers are on; neither for a person building by hand)
  function brainsFor(match, side) {
    const st = match.sides[side];
    if (!PW.ai) { st.ai = null; st.builder = null; return; }
    const reserve = () => reserveOf(match, side);
    // (the computer's full brain keeps back only what it is SAVING for - its own pin, when PS's picking saves for the
    // missile: with the person's 40% on top of its KEEP_HM 300 it never planted a seed, pw-game/pw-game-menu 12-19)
    if (st.controller === 'ai') { st.ai = PW.ai.create(match, side, offersOn(match) ? { reserve: () => pinnedOf(match, side) } : {}); st.builder = null; }
    else { st.ai = null; st.builder = offersOn(match) ? PW.ai.create(match, side, { builder: true, reserve }) : null; }
  }
  function takeOver(match, side) {
    for (const s of SIDES) {
      const st = match.sides[s];
      if (s === side) { st.controller = 'human'; brainsFor(match, s); } else if (st.controller !== 'ai') { st.controller = 'ai'; brainsFor(match, s); }
    }
    match.human = side;
    match.view = side;
    alert(match, null, `You took the ${side} side's chair.`, 'good');
  }
  function handBack(match) {
    if (match.mode !== 'watch' || !match.human) return;
    const st = match.sides[match.human];
    st.controller = 'ai';
    brainsFor(match, match.human);
    alert(match, null, `The computer plays the ${match.human} side again.`, '');
    match.human = null;
    match.view = 'both';
  }

  // ---- What a side has -----------------------------------------------------------------------------
  function purse(match, side) {
    const st = match.world.stock && match.world.stock[side];
    return { hm: st ? st.hm || 0 : 0, sm: st ? st.sm || 0 : 0, water: st ? st.water || 0 : 0, energy: st ? st.energy || 0 : 0, slots: st ? st.slots : undefined,
      pop: st ? st.pop || 0 : 0, workers: st ? st.workers || 0 : 0 };
  }
  // How far a side's own ground runs towards the enemy: the front edge of its cities and buildings
  // (towns: its cities only - not the posts out on the mountains).
  function frontOf(match, side, towns = false) {
    const world = match.world, dir = match.sides[side].dir;
    let front = match.sides[side].home;
    const reach = (x) => { if ((x - front) * dir > 0) front = x; };
    // (the user's 12-07 option a, taken as the logged default: a garrison PERCHED on a mountain -
    // an adopted outpost, a mountain seat - watches the land past the front but does not CARRY it.
    // frontOf is the forward edge of the side's OPEN ground: its towns and its groundside bases.
    // On the k1 world a perched garrison dragged frontOf ~15000 cells up a free massif, and
    // everything keyed to the front - the plant band, a player's seed preview, the AI's read of
    // the enemy line - pointed into the fog past a ridge nobody held: the massif's far slope cut
    // the garrison's own sight 220 cells out.)
    const perched = [];
    for (const c of (world.capitalGrowth && world.capitalGrowth.cities) || []) {
      if (c.faction !== side || c.fallen) continue;
      if (c.setting === 'mountain' || (c.main && c.main.variant === 'outpost')) { perched.push(c); continue; }
      reach(dir > 0 ? c.edge.right : c.edge.left);
    }
    if (towns) return front;
    // (the gen's mountain outposts and bunkers, handed to a side at the match's start, are the
    // same watchposts standing alone - k1 seed 7's front was two garrison buildings at 19926 and
    // 20258 belonging to no city, 13500 cells past the capital's edge)
    const watch = [];
    for (const o of [...(world.outposts || []), ...(world.bunkers || [])]) for (const f of o.footprints || []) watch.push(f);
    for (const b of world.buildings || []) {
      if (!b || !b.body || ownerOf(b) !== side) continue;
      if (perched.some((c) => c.edge && b.body.right >= c.edge.left && b.body.left <= c.edge.right)) continue;
      if (watch.some((f) => b.body.right >= f[0] && b.body.left <= f[1])) continue;
      reach(dir > 0 ? b.body.right : b.body.left);
    }
    return front;
  }

  // ---- The army ------------------------------------------------------------------------------------
  // What a side's military buildings deploy, by the building's level (the user's design doc): what
  // it costs, and how much of the side's POP it takes up while it lives - a side fields no more
  // than its population. Jets roll out from a runway; mechs only from the top bases, two at most.
  // N116 (the user's): every unit costs HM and SM both - the men lean on the soft materials (kit,
  // rations), the machines on the hard.
  // (N114, the user's: the rockets, the Iron Dome and the Patriot are no longer deployed - they are
  // stationary artillery set on a base: ARTILLERY, below)
  // THE OFFERS (the plan's table, board/PROMPTED-OPTIONS-PLAN-wgm-ps.md): what a side may buy when it can pay. The unit
  // offers are the deploys and groups that exist, at their own prices (deploy charges them); the MISSILE is the one offer
  // priced here - it needs a live LAUNCHER of the side (PS's PW.defence.canLrm/lrm) and runs its own cooldown. Prices and
  // cooldowns are tuned after PMS measures them (the user's 12-19).
  const OFFERS = {
    squad: { label: 'SQUAD', deploy: 'group:squad' },
    tank: { label: 'TANK', deploy: 'tank' },
    drone: { label: 'DRONE', deploy: 'jet' },
    assault: { label: 'ASSAULT WAVE', deploy: 'group:assault', cooldown: 60 },
    mech: { label: 'MECH', deploy: 'mech' },
    heli: { label: 'HELICOPTER', deploy: 'heli' },   // (H3 - the person's only: the computer's brain buys none till H5)
    lrm: { label: 'MISSILE', missile: true, hm: 600, sm: 150, cooldown: 120 },
  };
  const offerState = (match, side) => (match.sides[side].offers || (match.sides[side].offers = { cooldown: {} }));
  // (an offer's price: the missile's own, a group's sum, a kind's)
  function offerPrice(match, side, key) {
    const O = OFFERS[key];
    if (!O) return { hm: 0, sm: 0 };
    if (O.missile) return { hm: O.hm, sm: O.sm };
    if (O.deploy.startsWith('group:')) { const p = groupPlan(match, side, O.deploy.slice(6)); return p ? { hm: p.hm, sm: p.sm } : { hm: 0, sm: 0 }; }
    const K = UNIT_KINDS[O.deploy]; return { hm: K.hm, sm: K.sm || 0 };
  }
  // (the side's live launcher nearest the enemy: the one its missile leaves from)
  function launcherOf(match, side) {
    const dir = match.sides[side].dir, list = [...((match.world.mountUnits || new Map()).values())].filter((u) => u && !u.dead && u.type === 'launcher' && u.side === side);
    return list.sort((a, b) => (b.x - a.x) * dir)[0] || null;
  }
  function canOffer(match, side, key) {
    const O = OFFERS[key];
    if (!O) return { ok: false, note: 'no such offer' };
    if (match.over) return { ok: false, note: 'the match is over' };
    const st = offerState(match, side), wait = (st.cooldown[key] || 0) - match.clock;
    if (wait > 0) return { ok: false, note: `${O.label.toLowerCase()} ready in ${Math.ceil(wait)} s`, wait };
    const price = offerPrice(match, side, key), p = purse(match, side);
    const shortHm = Math.max(0, price.hm - (p.hm || 0)), shortSm = Math.max(0, price.sm - (p.sm || 0));
    if (shortHm || shortSm) return { ok: false, note: `needs ${shortHm ? shortHm + ' HM' : ''}${shortHm && shortSm ? ' and ' : ''}${shortSm ? shortSm + ' SM' : ''} more`, short: true, price };
    if (O.missile) {
      const l = launcherOf(match, side);
      if (!l) return { ok: false, note: 'no launcher: build a rocket launcher first' };
      const c = PW.defence && PW.defence.canLrm ? PW.defence.canLrm(match.world, l) : { ok: false, note: 'no missiles yet' };
      return c.ok ? { ok: true, launcher: l, price } : c;
    }
    const can = O.deploy.startsWith('group:') ? canDeployGroup(match, side, O.deploy.slice(6)) : canDeploy(match, side, O.deploy);
    return can.ok ? { ok: true, price } : can;
  }
  // (buy: the unit offers go out by the deploys (which take their price); the missile is charged here and fired at the
  // aim, the price given back if the launcher refuses)
  function buyOffer(match, side, key, aim = null) {
    const O = OFFERS[key], can = canOffer(match, side, key);
    if (!can.ok) return can;
    const st = offerState(match, side);
    if (O.missile) {
      if (!aim || !Number.isFinite(aim.x) || !Number.isFinite(aim.y)) return { ok: false, note: 'aim first: pick a spot on the map' };
      if (!seen(match, side, Math.round(aim.x))) return { ok: false, note: 'out of sight: aim at ground your side has seen' };
      // (the side's STOCK itself - purse() is a reading of it; the suite pw-offers caught the copy charged, 12-19)
      const p = match.world.stock[side];
      p.hm -= O.hm; p.sm -= O.sm;
      const r = PW.defence.lrm(match.world, can.launcher, Math.round(aim.x), Math.round(aim.y));
      if (!r.ok) { p.hm += O.hm; p.sm += O.sm; return r; }
      st.cooldown[key] = match.clock + (O.cooldown || 0);
      alert(match, side, 'MISSILE launched', '', can.launcher.x);
      return { ok: true, shot: r.shot };
    }
    const r = O.deploy.startsWith('group:') ? deployGroup(match, side, O.deploy.slice(6)) : deploy(match, side, O.deploy);
    if (r.ok && O.cooldown) st.cooldown[key] = match.clock + O.cooldown;
    return r;
  }
  // (the pin: the offer the person is saving for - its price is the side's reserve; the same key again unpins)
  function pinOffer(match, side, key) {
    const st = match.sides[side];
    st.saveFor = st.saveFor === key || !OFFERS[key] ? null : key;
    return st.saveFor;
  }
  const seen = (match, side, x) => !PW.vision || PW.vision.sees(match.world, side, x);
  const UNIT_KINDS = {
    trooper: { label: 'TROOPER', hm: 10, sm: 10, pop: 1, level: 1, list: 'troops' },
    tank: { label: 'TANK', hm: 80, sm: 20, pop: 3, level: 2, list: 'tanks' },
    // (N111: the jets give way to PS's avenger drones - kind 'jet' and world.jets kept, the drone's name shown)
    jet: { label: 'DRONE', hm: 140, sm: 20, pop: 2, level: 3, list: 'jets', runway: true },
    mech: { label: 'MECH', hm: 240, sm: 40, pop: 4, level: 5, list: 'mechs', most: 2 },
    // (H3, PS's helicopters - the user's 12-22 answers: 180 HM + 30 ENERGY, built in a base's bay in 25 s; added by PS for WGM's review)
    heli: { label: 'HELICOPTER', hm: 180, sm: 30, pop: 3, level: 3, list: 'helis' },
  };
  const UNIT_LISTS = ['troops', 'tanks', 'mechs', 'jets', 'helis', 'defence'];
  const AUTO_EVERY = 3;        // s between looks for where the units on their own should head
  const LEG = Li(320);             // cells a unit on its own goes at a time when it sees nothing to go for
  const IMPASSABLE = { 'too steep': 1, drop: 1, 'deep water': 1 };   // (PS's tank stop reasons no leg gets past)
  const HELD_RELOOK = 25;   // s: a held tank's look at the ground ahead again (PS's ask, 12-16)
  const ROUTE_STALL = 5;    // looks (AUTO_EVERY s each): a man with a route but no gain toward the front this long is stalled (W, 12-22; PW.ROUTE_STALL = false: off)
  const SPREAD = Li(14);           // cells between the men of a group sent to one spot

  const standing = (b) => b && b.body && !b.coresOpen && !b.dismantled && (b.health ?? 1) > 0.25;
  // A side's military buildings that stand, and what each may deploy.
  function bases(match, side) {
    // (N89: a base's smaller buildings - its watchtower, barracks, bunker - are garrisons, not bases)
    return (match.world.buildings || []).filter((b) => b.type === 'military' && ownerOf(b) === side && standing(b) && !(b.canvas && b.canvas.meta && b.canvas.meta.post));
  }
  // What kind of unit a list entry is (the lists hold several: the batteries' types).
  const kindOf = (u) => (u.kind === 'trooper' ? 'trooper' : u.kind === 'mech' ? 'mech' : u.kind === 'jet' ? 'jet'
    : u.kind === 'defence' ? u.type : u.art ? 'tank' : u.kind);
  function unitsOf(match, side) {
    const out = [];
    for (const list of UNIT_LISTS) for (const u of match.world[list] || []) if (!u.dead && u.side === side) out.push(u);
    return out;
  }
  // The POP a side's living army takes up (a building's own defences are the building's, not the
  // army's; a turret on its base is a work, not a man - N103).
  function fielded(match, side) {
    let pop = 0;
    for (const u of unitsOf(match, side)) if (!u.building && !u.mount) pop += (UNIT_KINDS[kindOf(u)] || { pop: 1 }).pop;
    return pop;
  }
  // How big an army the side's people stand behind: its population - and while its towers are
  // being raised anew at a level-up (their people out of the count till they stand) most of the
  // most it has had, so a growing city does not ground its army.
  function armyCap(match, side) {
    const p = purse(match, side), st = match.sides[side];
    // (the army on the HOME SLOTS - the plan's first cut; the living civilians feed POP for food and water, not the army, until PMS measures)
    const base = Number.isFinite(p.slots) ? p.slots : p.pop;
    st.popPeak = Math.max(st.popPeak || 0, base);
    return Math.max(8, base, Math.round(st.popPeak * 0.8)) + (PW.ARMY_LEVY ? (st.levied || 0) : 0);
  }
  // ---- B, the army LEVY (the 12-16 balance question, PS's split; behind PW.ARMY_LEVY till the user's go) ----
  // Surplus HM raises the army past the population: each raise costs ARMY_RAISE.hm and adds
  // ARMY_RAISE.slots to the side's army cap for good - bought, not a cap floating with the purse, which
  // would strand units as the money went - at most the side's population in raised slots (twice its
  // people at the most). The same rule for a player and the computer. (Named apart from the capitals'
  // income levy above.)
  // (ON BY DEFAULT - the user's choice A, 12-19, with the muster, after one confirming round: old off / new on. PW.ARMY_LEVY = false for the
  // army held at its population)
  if (PW.ARMY_LEVY === undefined) PW.ARMY_LEVY = true;
  const ARMY_RAISE = { hm: 300, slots: 2 };
  function canRaiseArmy(match, side) {
    if (!PW.ARMY_LEVY) return { ok: false, note: 'no levies' };
    if (match.over) return { ok: false, note: 'the match is over' };
    const st = match.sides[side], p = purse(match, side);
    if ((st.levied || 0) + ARMY_RAISE.slots > Math.max(ARMY_RAISE.slots, p.pop)) return { ok: false, note: 'levied as many as its people' };
    if (p.hm < ARMY_RAISE.hm) return { ok: false, note: `needs ${ARMY_RAISE.hm} HM` };
    return { ok: true, cost: ARMY_RAISE.hm, slots: ARMY_RAISE.slots };
  }
  function raiseArmy(match, side) {
    const can = canRaiseArmy(match, side);
    if (!can.ok) return can;
    match.world.stock[side].hm -= can.cost;
    const st = match.sides[side];
    st.levied = (st.levied || 0) + can.slots;
    return { ok: true, levied: st.levied, cap: armyCap(match, side) };
  }
  // Whether this side may deploy this kind (from this base, or from any of its bases), and why not.
  function canDeploy(match, side, kind, b = null) {
    const K = UNIT_KINDS[kind];
    if (!K) return { ok: false, note: `no such unit: ${kind}` };
    if (match.over) return { ok: false, note: 'the match is over' };
    const from = b ? [b] : bases(match, side);
    // (N130, the user's: troopers, tanks and mechs come only from a military building's core spawner -
    // no other building, never the bare ground; a drone is the one exception, off its runway)
    const leveled = from.filter((q) => q && q.type === 'military' && standing(q) && ownerOf(q) === side && (q.level || 1) >= K.level);
    if (!leveled.length) return { ok: false, note: b ? `needs a level ${K.level} base` : `no base of level ${K.level}` };
    // (H3: a helicopter needs no way out - it lifts off beside the base; PS's, for WGM's review)
    const able = kind === 'heli' ? leveled : leveled.filter((q) => wayOut(match, q, kind).ok);
    if (!able.length) return { ok: false, note: wayOut(match, leveled[0], kind).why };
    const p = purse(match, side);
    // (ECONOMY stage 6: a trooper who walked into the base - PS's civilians, b.troops - is already there and costs nothing; a
    // VEHICLE is ordered into the base's bay: its HM at the order, its build in ENERGY, one at a time, BAY_QUEUE deep)
    const walked = kind === 'trooper' && able.some((q) => q.troops && q.troops.n > 0);
    const bayed = baysOn() && VEHICLE[kind];
    if (bayed) { const free = able.filter((q) => bayDepth(q) < BAY_QUEUE); if (!free.length) return { ok: false, note: 'the bay is full: wait for a build' }; }
    if (!walked && p.hm < K.hm) return { ok: false, note: `needs ${K.hm} HM` };
    if (!walked && !bayed && p.sm < (K.sm || 0)) return { ok: false, note: `needs ${K.sm} SM` };
    if (fielded(match, side) + queuedPop(match, side) + K.pop > armyCap(match, side)) return { ok: false, note: 'the army is as big as the population' };
    if (K.most && unitsOf(match, side).filter((u) => kindOf(u) === kind).length >= K.most) return { ok: false, note: `${K.most} at most` };
    // (a drone off a pad once PS's drones lift off one, else off a runway)
    // (N126, PS's: a drone goes up off the side's missile launcher where it has one - takeOff finds it)
    const launcher = !!(PW.jets && PW.jets.launchFrom) && (match.world.defence || []).some((u) => !u.dead && u.type === 'launcher' && (u.placedBy || u.side) === side);
    if (K.runway && !launcher && !(padJets() && able.some((q) => q.pad)) && !runwayOf(match, side)) return { ok: false, note: padJets() ? 'no spawn pad' : 'no runway or launcher' };
    return { ok: true, from: able };
  }
  function runwayOf(match, side) {
    const s = (match.world.settlements || []).find((q) => q.side === side && q.runway);
    return s ? s.runway : null;
  }
  // N111: the kinds that come up on a base's spawn pad - the batteries are set down outside, and
  // the drones (PS's N106, replacing the jets) once they lift off a pad instead of a runway.
  const padJets = () => !!(PW.jets && PW.jets.padLaunch);
  const onPad = (kind) => kind === 'trooper' || kind === 'tank' || kind === 'mech' || (kind === 'jet' && padJets());
  // Where a unit leaves its base: up on the spawn pad in its hangar floor (N111), else the ground
  // door (a trooper) or the hangar's apron, else the open ground just past the building on the
  // enemy's side.
  // (a NEUTRAL town's base has no side entry - reading its .dir froze a live match at 3:59,
  // an uncaught TypeError in the frame loop via neutralRaids (the checklist's find). Its
  // units head for the map's middle, where whoever provoked it lives.)
  const sideDir = (match, b) => {
    const sd = match.sides[ownerOf(b)];
    return sd ? sd.dir : (b.x < match.world.width / 2 ? 1 : -1);
  };
  function exitOf(match, b, kind) {
    const world = match.world, dir = sideDir(match, b);
    // (a town's base sends its units out at the town's gate - the end of its street towards the
    // enemy - not into the lanes between its towers: from the pad it is their first leg)
    const town = (world.settlements || []).find((s) => (s.buildings || []).includes(b));
    let gate = null;
    if (town && kind !== 'guard') {
      const x = Math.round(dir > 0 ? town.streetRight + Li(60) : town.streetLeft - Li(60));
      if (x > Li(40) && x < world.width - Li(40)) gate = x;
    }
    if (b.pad && onPad(kind)) return { x: Math.round((b.pad.x0 + b.pad.x1) / 2), y: b.pad.y, pad: b.pad, gate };
    // N130 (the user's, 2026-11-24): every unit comes up from a military building's core - on the
    // floor over it, where a base has no pad - and heads out by the town's gate where it has one. A
    // base without a living core sends no one; nothing comes up beside a wall or at a door.
    const core = (b.cores || []).find((k) => k.vault && !k.dead) || (b.cores || []).find((k) => !k.dead);
    if (!core) return null;
    return { x: Math.round(core.x), y: b.ground, core, gate };
  }
  // A spawn core a mountain base set down in its tunnel (N130: before its road is bored, its men
  // come up there and walk out by the tunnel's mouth). Troopers only.
  const tunnelCore = (b) => (b.spawnCores || []).find((k) => k.ready && !k.dead) || null;
  // ---- N130: the way out ---------------------------------------------------------------------------
  // A base sends out no one until a unit of the kind could get from where it comes up to open ground
  // on the front: off the mountain, on the land's own surface. Troopers by PS's way-finding (ladders,
  // stairs, drifts and shafts, the base's own tunnels); hulls along a floor they can drive - a road
  // tunnel, a bridge, ground no steeper than they climb - with the headroom they need. Nothing is
  // set down stranded on a mountain or at its foot. Worked out per kind and kept until the tunnels,
  // the road tunnels or the base change.
  const OFF_MOUNTAIN = 0.15;
  const relief = (world, x) => { const L = world.layout; return L && L.relief ? L.relief[Math.max(0, Math.min(world.width - 1, Math.round(x)))] || 0 : 0; };
  const perchedAt = (world, b) => perched(world, b) || relief(world, (b.body.left + b.body.right) / 2) > 0.2;
  // Open ground on the front: past the mountain the base stands on (or in), a little way out.
  function frontGround(world, b, dir) {
    let x = Math.round((b.body.left + b.body.right) / 2);
    while (x > Li(60) && x < world.width - Li(60) && relief(world, x) > OFF_MOUNTAIN) x += dir * Li(8);
    x += dir * Li(40);
    if (x < Li(60) || x > world.width - Li(60)) return null;
    return { x, y: world.groundTop[x] - 1 };
  }
  const solidAt = (world, x, y) => {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return true;
    const id = world.mat[y * world.width + x] & 63;
    return PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id];
  };
  // A hull's drive along the floor from (x, floor y) towards dir until it stands on the open ground
  // at goal.x: each column's floor within its climb of the last, its height clear over it.
  function driveable(world, kind, x, y, dir, goal, passBuilt = false) {
    // (`passBuilt`: a standing building's cells are no wall - every unit passes them, the 12-05 rule -
    // for the drive out of a town's own base. They are no wall, but they ARE floor: a hull stands on a
    // street's deck as on the ground - read as air, the drive fell through s11's plate deck into its
    // bundle and called it 'no headroom')
    const sol = (xx, yy) => {
      if (!solidAt(world, xx, yy)) return false;
      if (!passBuilt) return true;
      const o = PW.getOwner(world, xx, yy);
      return !(o > 0 && o < 60000);
    };
    const S = { ...((PW.units && PW.units.SPAWN && PW.units.SPAWN[kind]) || { height: Li(36), step: Li(15) }) };
    if (kind === 'mech' && PW.mechs) { S.height = PW.mechs.HEIGHT; S.step = PW.mechs.STEP_UP; }   // (as PS's spawnPoint reads it)
    // (a tank no steeper than it climbs; a man or a mech up a step a stride)
    const climb = kind === 'tank' ? Math.tan(((PW.tanks && PW.tanks.MAX_SLOPE) || 43) * Math.PI / 180) * Li(4) + Li(2) : S.step;
    let fy = Math.round(y);
    while (fy < world.height - 2 && !solidAt(world, x, fy)) fy += 1;   // (the floor under the exit)
    for (let cx = x, n = 0; n < 3000; n += 1) {
      if ((cx - goal.x) * dir >= 0) return Math.abs(fy - (goal.y + 1)) < Li(30);
      const nx = cx + dir * Li(4);
      let best = null;   // (the floor nearest this one's level, within a climb up or a short drop)
      for (let k = 0; k <= Math.ceil(climb) + Li(6) && best === null; k += 1) {
        for (const f of [fy - k, fy + k]) {
          if (best !== null || f - fy > climb + Li(6) || fy - f > climb) continue;
          if (solidAt(world, nx, f) && !sol(nx, f - 1)) best = f;
        }
      }
      if (best === null) { driveable.stop = { x: nx, y: fy, why: 'no floor' }; return false; }
      for (let h = 1; h <= S.height; h += Li(3)) if (sol(nx, best - h)) { driveable.stop = { x: nx, y: best, why: 'no headroom' }; return false; }
      cx = nx; fy = best;
    }
    return false;
  }
  // A trooper's way (PS's way-finding): to the goal, or at least out onto the open ground before it.
  function walkable(world, p, goal) {
    // (along a floor - the flank, an adit - first: cheap, and good for a long way; else the full
    // way-finding with its ladders and shafts, near enough for it to look over)
    if (driveable(world, 'trooper', p.x, p.y + 1, Math.sign(goal.x - p.x) || 1, goal)) return true;
    if (!PW.troops || !PW.troops.plan || Math.abs(goal.x - p.x) > Li(1600)) return false;
    const r = PW.troops.plan(world, { x: p.x, y: p.y }, goal);
    if (!r) return false;
    if (r.reached) return true;
    const end = r.legs[r.legs.length - 1];
    return !!end && relief(world, end.x) <= OFF_MOUNTAIN && Math.abs(end.y - world.groundTop[Math.round(end.x)]) < Li(20);
  }
  // (the way-finding alone: reached, or ended on open ground off the mountain - see walkable)
  function planned(world, p, goal) {
    if (!PW.troops || !PW.troops.plan || Math.abs(goal.x - p.x) > Li(1600)) return false;
    const r = PW.troops.plan(world, { x: p.x, y: p.y }, goal);
    if (!r) return false;
    if (r.reached) return true;
    const end = r.legs[r.legs.length - 1];
    return !!end && relief(world, end.x) <= OFF_MOUNTAIN && Math.abs(end.y - world.groundTop[Math.round(end.x)]) < Li(20);
  }
  function waysSig(match) {
    const world = match.world, T = PW.tunnels ? PW.tunnels.state(world) : null;
    return `${T ? T.segments.length : 0}|${(world.roadTunnels || []).filter((t) => t.done).length}|${Math.floor((world.tick || 0) / 1800)}`;
  }
  // Can a unit of this kind get out from this base? { ok, from: the exit it comes up at, goal, why }
  function wayOut(match, b, kind) {
    const world = match.world, sig = waysSig(match);
    const kept = b.ways && b.ways.sig === sig ? b.ways : (b.ways = { sig });
    if (kept[kind]) return kept[kind];
    const dir = sideDir(match, b);
    let r;
    const at = exitOf(match, b, kind);
    if (!at) r = { ok: false, why: 'no living core to deploy from' };
    else if (kind === 'jet' || (kind === 'trooper' && !perchedAt(world, b))) r = { ok: true, from: at };   // (a base on the land: its gate is the way)
    else if (!perchedAt(world, b)) {
      // (a land base's HULLS drive out first, a good way toward the front: PS's s7 trace, 12-15 - base #85
      // at 15540 stood on a terrace whose edge at 15486 had only a men's ladderway, and every tank it
      // sent out held at the drop for good, 31 of the right's 51 strikers. Its buildings pass, as all units
      // pass them; a cliff or a sheer drop does not.)
      // (judged from the land just outside its works on the front side - its hangar and pads are its
      // own way out - on along the ground three hundred cells)
      const ex = Math.max(Li(60), Math.min(world.width - Li(60), (dir > 0 ? b.body.right : b.body.left) + dir * Li(10)));
      const gx = Math.max(Li(60), Math.min(world.width - Li(60), ex + dir * Li(300)));
      const p = { x: ex, y: world.groundTop[ex] - 1 };
      driveable.stop = null;
      // (a TANK by pw-tank's own rules - PS's PW.tanks.drivable, read only, ahead()'s faces, drops,
      // humps and trenches: s7's base #69 at 16060 passed this walk, and its tanks stopped at the
      // brink at 16008; a mech and a tank without it keep the walk)
      const TD = kind === 'tank' && PW.tanks && PW.tanks.drivable ? PW.tanks.drivable(world, p.x, p.y, dir, Li(300), { side: ownerOf(b), style: b.style }) : null;
      if (TD ? TD.ok : driveable(world, kind, p.x, p.y + 1, dir, { x: gx, y: world.groundTop[gx] - 1 }, true)) r = { ok: true, from: at };
      else r = { ok: false, why: 'no way out yet: the road tunnel is still to come', tried: [{ from: { x: p.x, y: p.y }, stop: TD ? TD.stop : driveable.stop }] };
    }
    else {
      const goal = frontGround(world, b, dir);
      const exits = [at];
      // (a tunnel spawn core is tried FIRST: N130's own way out - the men come up there and walk out by
      // the adit. The summit's floor-walk ignores the crest rule, so with a road under the range it
      // read 'a way' where the man's own plan had none - s11's base sent him to stand on its deck, 12-15)
      if (kind === 'trooper' && tunnelCore(b)) { const k = tunnelCore(b); exits.unshift({ x: k.x, y: k.y, core: k, tunnel: true }); }
      r = { ok: false, why: kind === 'trooper' ? 'no way out yet: no path down from the mountain' : 'no way out yet: the road tunnel is still to come' };
      for (const e of exits) {
        // (a tunnel spawn core's way out is its adit's DAYLIGHT MOUTH, not the front: a downhill
        // adit reaches daylight the other way, and the man joins the battle over open ground from
        // there - N130. Other exits aim at the front ground as before.)
        const egoal = (e.tunnel && e.core && e.core.mouth !== undefined)
          ? { x: Math.max(Li(60), Math.min(world.width - Li(60), e.core.mouth + (e.core.outDir || dir) * Li(40))), y: world.groundTop[Math.max(0, Math.min(world.width - 1, e.core.mouth + (e.core.outDir || dir) * Li(40)))] - 1 }
          : goal;
        if (!egoal) continue;
        const p = PW.units && PW.units.spawnPoint ? PW.units.spawnPoint(world, kind, e.x, e.y) : { x: e.x, y: e.y - 1 };
        if (!p) continue;
        driveable.stop = null;
        // (a TUNNEL spawn core's way is the man's own way-finding's, not the floor-walk's: the floor-walk passed
        // along the drifts where his plan had none, and every man the base sent up there stood in one cell 211
        // rows under the mountain - s7's left outer base at 4288,788, 23 men by minute 25, PS's trace 12-19)
        const reached = kind === 'trooper' ? (e.tunnel ? planned(world, p, egoal) : walkable(world, p, egoal)) : driveable(world, kind, p.x, p.y + 1, dir, egoal);
        if (reached) { r = { ok: true, from: e, goal: egoal }; break; }
        (r.tried = r.tried || []).push({ from: { x: p.x, y: p.y }, stop: driveable.stop });   // (where each try stopped: for the suites)
      }
      if (!r.ok && kind !== 'trooper' && wayOut(match, b, 'trooper').ok) r.why = `${UNIT_KINDS[kind].label.toLowerCase()}s need the road tunnel; troopers can go by the tunnels`;
    }
    kept[kind] = r;
    return r;
  }
  // (a mountain outpost or bunker: a base, but a long climb down - the army leaves from the towns)
  const perched = (world, b) => [...(world.outposts || []), ...(world.bunkers || [])].some((o) => o.building === b);
  // Deploy one unit of this kind from this base (or from the base nearest the front that can - a
  // town's before a mountain post's).
  // ---- ECONOMY stage 6 (the user's 12-19 approval, the plan's §2.6; behind PW.VEHICLE_BAYS on by default, with PW.ENERGY) ----
  // Every military building has ONE vehicle bay (its spawn pad, else its ground floor). A tank, a mech or a drone is ORDERED into it:
  // the hull's HM is paid at the order, the build draws ENERGY - the kind's old SM figure, the first cut - over BAY_SECS, one vehicle
  // at a time, BAY_QUEUE deep; starved of ENERGY the build stands still. Done, the vehicle comes out exactly as a deploy did (PS's
  // sparks and the hull growing are drawn from b.bay.building meanwhile). TROOP SLOTS: PS's civilians who walk into a base become its
  // troopers - b.troops = { n, cap } - and a trooper deployed from such a base costs no HM.
  const VEHICLE = { tank: true, mech: true, jet: true, heli: true };
  const BAY_SECS = { tank: 20, mech: 30, jet: 15, heli: 25 }, BAY_QUEUE = 3, TROOP_SLOTS = 4;
  const baysOn = () => PW.ENERGY !== false && PW.VEHICLE_BAYS !== false;
  const bayEnergy = (kind) => (PW.BAY_ENERGY && PW.BAY_ENERGY[kind]) ?? (UNIT_KINDS[kind].sm || 0);
  function bayOf(b) {
    if (!b.bay) b.bay = { x0: b.pad ? b.pad.x0 : b.body.left + Li(6), x1: b.pad ? b.pad.x1 : b.body.right - Li(6), floor: b.pad ? b.pad.y : b.ground, queue: [], building: null, built: 0 };
    if (!b.troops) b.troops = { n: 0, cap: TROOP_SLOTS * Math.max(1, b.level || 1) };
    else b.troops.cap = TROOP_SLOTS * Math.max(1, b.level || 1);
    return b.bay;
  }
  const bayDepth = (b) => { const bay = bayOf(b); return bay.queue.length + (bay.building ? 1 : 0); };   // (what the bay holds: the one building and the ones waiting)
  const queuedPop = (match, side) => bases(match, side).reduce((n, b) => n + (b.bay ? (b.bay.building ? UNIT_KINDS[b.bay.building.kind].pop : 0) + b.bay.queue.reduce((m, o) => m + UNIT_KINDS[o.kind].pop, 0) : 0), 0);
  function stepBays(match, dt) {
    if (!baysOn()) return;
    const world = match.world;
    for (const side of SIDES) {
      const stock = world.stock[side];
      for (const b of bases(match, side)) {
        const bay = bayOf(b);
        if (!bay.building && bay.queue.length) { const o = bay.queue.shift(); bay.building = { kind: o.kind, progress: 0, started: match.clock, energy: { need: bayEnergy(o.kind), got: 0 }, order: o }; }
        const w = bay.building;
        if (!w) continue;
        const secs = BAY_SECS[w.kind] || 20, share = w.energy.need / secs * dt;
        if (w.energy.got < w.energy.need) {
          if (!stock || (stock.energy || 0) < share) { w.stalled = true; continue; }   // (no ENERGY: the build stands)
          stock.energy -= share; w.energy.got += share;
        }
        w.stalled = false;
        w.progress = Math.min(1, w.progress + dt / secs);
        if (w.progress < 1) continue;
        // (built: out it comes, as a deploy did; no room at the core - it waits a second and tries again)
        if (match.clock < (w.retryAt || 0)) continue;
        const r = spawnUnit(match, side, w.kind, b, { group: w.order.group });
        if (!r.ok) { w.retryAt = match.clock + 1; continue; }
        bay.building = null; bay.built += 1;
        alert(match, side, `${UNIT_KINDS[w.kind].label} built`, '', Math.round((bay.x0 + bay.x1) / 2));
      }
    }
  }
  // (an order into a base's bay: the hull's HM now; the build's ENERGY as it goes)
  function orderVehicle(match, side, kind, base, group) {
    const K = UNIT_KINDS[kind], bay = bayOf(base);
    match.world.stock[side].hm -= K.hm;
    bay.queue.push({ kind, at: match.clock, group });
    alert(match, side, `${K.label} ordered: the bay builds it (${BAY_SECS[kind] || 20} s, ${bayEnergy(kind)} ENERGY)`, '', Math.round((bay.x0 + bay.x1) / 2));
    return { ok: true, queued: true, bay: base.id, ahead: bay.queue.length - 1 + (bay.building ? 1 : 0), note: `${K.label.toLowerCase()} ordered: the bay builds it` };
  }
  function deploy(match, side, kind, b = null) {
    const world = match.world, can = canDeploy(match, side, kind, b);
    if (!can.ok) return can;
    const K = UNIT_KINDS[kind], st = match.sides[side], dir = st.dir;
    const low = can.from.filter((q) => !perched(world, q));
    const pool = low.length ? low : can.from;
    // (N111: a base with a spawn pad first - where there is one, every unit comes up on it)
    const padded = onPad(kind) ? pool.filter((q) => q.pad) : [];
    const base = (padded.length ? padded : pool).sort((p, q) => ((q.body.left + q.body.right) - (p.body.left + p.body.right)) * dir)[0];
    if (baysOn() && VEHICLE[kind]) {
      const free = (padded.length ? padded : pool).filter((q) => bayDepth(q) < BAY_QUEUE).sort((p, q) => bayDepth(p) - bayDepth(q));
      return orderVehicle(match, side, kind, free[0] || base);
    }
    const r = spawnUnit(match, side, kind, base, {});
    if (!r.ok) return r;
    // (a walked-in trooper is already paid for; the rest pay as ever)
    if (kind === 'trooper' && base.troops && base.troops.n > 0) base.troops.n -= 1;
    else { world.stock[side].hm -= K.hm; world.stock[side].sm -= K.sm || 0; }
    alert(match, side, `${K.label} deployed`, '', r.at.x);
    return { ok: true, unit: r.unit };
  }
  // (the unit itself, set down at the base's way out - a deploy's body, charged by its caller)
  function spawnUnit(match, side, kind, base, opts = {}) {
    const world = match.world, K = UNIT_KINDS[kind], st = match.sides[side], style = st.style, dir = st.dir;
    // (N130: it comes up at the core its way out starts from - the base's own, or the spawn core in
    // its tunnel - and makes first for the open ground at the way's end)
    const way = wayOut(match, base, kind);
    const at = way.from ? { ...way.from } : exitOf(match, base, kind);
    if (!at) return { ok: false, note: 'no living core to deploy from' };
    if (way.goal) at.gate = way.goal.x;
    // (N131/N130, with PS: every kind, on a pad or not - the room it needs round the core's exit:
    // headroom, ground that bears it, a tank's no steeper than it climbs - or nothing is placed.
    // spawnPoint gives a tank's floor row and the others' feet; kept here as the floor row, as a
    // pad's deck row is, so the feet below come out one over the floor for every kind)
    // (a drone that still takes off from a runway - till PS's pad launch is on - leaves no core)
    if (PW.units && PW.units.spawnPoint && !(kind === 'jet' && !at.pad) && kind !== 'heli') {
      let p = PW.units.spawnPoint(world, kind, at.x, at.y);
      // (a pad is the core's lift the whole of its deck: rubble at its middle, the deck's ends)
      if (!p && at.pad) for (const f of [0.2, 0.8, 0.05, 0.95]) { p = PW.units.spawnPoint(world, kind, Math.round(at.pad.x0 + (at.pad.x1 - at.pad.x0) * f), at.y); if (p) break; }
      if (!p) return { ok: false, note: 'no room at the core' };
      at.x = p.x; at.y = kind === 'tank' ? p.y : p.y + 1;
    }
    // (on the pad: a man's, a mech's or a drone's feet on its deck, a tank's wheels; elsewhere
    // each on the floor at the exit)
    const placed = !!(at.pad || at.core);
    const feet = placed ? at.y - 1 : at.y;
    let u = null;
    if (kind === 'trooper' && PW.troops) u = PW.troops.create(world, { x: at.x + 0.5, y: feet, side, style, facing: dir });
    else if (kind === 'tank' && PW.tanks) u = PW.tanks.create(world, { x: at.x, y: placed ? at.y : undefined, side, style, facing: dir });
    else if (kind === 'mech' && PW.mechs) u = PW.mechs.create(world, { x: at.x, y: placed ? feet : undefined, side, style, facing: dir });
    else if (kind === 'jet' && PW.jets) {
      u = at.pad ? PW.jets.create(world, { x: at.x, y: feet, side, style, facing: dir, pad: at.pad })
        : PW.jets.takeOff(world, runwayOf(match, side), style, side);
    }
    // (H3: a helicopter comes out beside its base, on the ground on its enemy-ward side - H5's pads to come; it sets down on the flattest
    // ground there - PW.helis' land)
    else if (kind === 'heli' && PW.helis) {
      // (S4, 12-24 - PS's H5 wish: a side with a live HOME pad (pw-centre-fort's homePads: kind 'pad', base = the seat's id, live by
      // the seat) takes its new helicopter out ON the pad, at its middle, on the ground - where H5 fills its pods. No pad: beside
      // the base, as before. PW.HOME_PADS = false: as before)
      const home = PW.HOME_PADS !== false ? (world.helipads || []).find((h) => h && h.kind === 'pad' && h.base && h.side === side && h.live !== false) : null;
      const hx = home ? Math.round((home.x0 + home.x1) / 2) : Math.round(dir > 0 ? base.body.right + PW.helis.LENGTH * 0.7 : base.body.left - PW.helis.LENGTH * 0.7);
      u = PW.helis.create(world, { x: hx, y: world.groundTop[Math.max(0, Math.min(world.width - 1, hx))] - PW.helis.ROTOR, side, style, facing: dir });
      if (u) { PW.helis.land(u, hx); if (home) u.onPad = true; }
    }
    if (!u) return { ok: false, note: `${kind}: no room to deploy` };
    if (opts.group) u.group = opts.group;
    // (each goes its own way at the next look - one up on a town base's pad by way of the town's gate)
    const via = placed && at.gate !== null && at.gate !== undefined && kind !== 'jet' && kind !== 'heli' ? at.gate : undefined;
    u.game = { side, kind, base: base.id, order: { type: 'auto' }, goal: null, born: match.clock, via, viaFor: way.goal ? 150 : 45 };
    if (via !== undefined) carry(world, u, { type: 'move', x: via });
    else match.autoClock = Math.min(match.autoClock || 0, 0.1);
    if (at.pad) padLift(match, at.pad, at.x);
    void K;
    return { ok: true, unit: u, at };
  }
  // (N111: the lift brings it up - white flecks off the core's vault below, the pad's marker
  // lights flashing down its length)
  function padLift(match, pad, x) {
    const P = match.world.particles, F = PW.PARTICLE;
    if (!P || !F) return;
    const t = Math.round(match.clock * 60);
    for (let k = 0; k < 28; k += 1) {
      const h = PW.hash2(k * 31 + x, t);
      P.spawn(x + ((h & 31) - 16) / SCALE_K + 0.5, pad.y - 1, (((h >>> 5 & 63) - 32) * 0.8) / SCALE_K, (-50 - (h >>> 11 & 63)) / SCALE_K, 0, PW.abgr(238, 242, 246), F.GLOW, 0.3 + (h >>> 17 & 7) * 0.05);
    }
    for (let lx = pad.x0 + Li(6); lx <= pad.x1 - Li(6); lx += Li(12)) P.spawn(lx + 0.5, pad.y - 1, 0, -10 / SCALE_K, 0, PW.abgr(118, 214, 232), F.GLOW, 0.5);
  }

  // ---- N142 (the user's): group deploys -------------------------------------------------------------
  // A whole group in one press - the user's three: 3 troops; 5 troops and a tank; 6 troops and 2
  // tanks - paid as one summed cost, up together round the core's exit (PS's spawnGroup: every
  // place real, none overlapping) and off at once as one body. Every unit of a call shares one group
  // key, and a tank keeps to its men on the way (PS's group walk). (The user's answer, 2026-11-27:
  // mechs deploy one at a time - no mech group; the single MECH option stays.)
  const GROUPS = {
    squad: { label: 'SQUAD', kinds: () => Array(3).fill('trooper') },
    patrol: { label: 'PATROL', kinds: () => ['tank', ...Array(5).fill('trooper')] },
    assault: { label: 'ASSAULT', kinds: () => ['tank', 'tank', ...Array(6).fill('trooper')] },
  };
  function groupPlan(match, side, key) {
    const g = GROUPS[key];
    if (!g) return null;
    const kinds = g.kinds(match, side);
    const plan = { key, label: g.label, kinds, hm: 0, sm: 0, pop: 0, level: 1 };
    for (const k of kinds) { const K = UNIT_KINDS[k]; plan.hm += K.hm; plan.sm += K.sm || 0; plan.pop += K.pop; plan.level = Math.max(plan.level, K.level); }
    return plan;
  }
  function canDeployGroup(match, side, key, b = null) {
    const plan = groupPlan(match, side, key);
    if (!plan) return { ok: false, note: `no such group: ${key}` };
    if (match.over) return { ok: false, note: 'the match is over' };
    if (!plan.kinds.length) return { ok: false, note: `the mechs are all afield (${UNIT_KINDS.mech.most || 2} at most)` };
    const kinds = [...new Set(plan.kinds)];
    const from = (b ? [b] : bases(match, side)).filter((q) => q && q.type === 'military' && standing(q) && ownerOf(q) === side
      && (q.level || 1) >= plan.level && kinds.every((k) => wayOut(match, q, k).ok));
    if (!from.length) {
      const any = (b ? [b] : bases(match, side)).filter((q) => q && q.type === 'military' && standing(q) && ownerOf(q) === side && (q.level || 1) >= plan.level);
      return { ok: false, note: any.length ? kinds.map((k) => wayOut(match, any[0], k)).find((w) => !w.ok).why : `no base of level ${plan.level}` };
    }
    const p = purse(match, side);
    if (p.hm < plan.hm) return { ok: false, note: `needs ${plan.hm} HM` };
    if (p.sm < plan.sm) return { ok: false, note: `needs ${plan.sm} SM` };
    if (fielded(match, side) + plan.pop > armyCap(match, side)) return { ok: false, note: 'the army is as big as the population' };
    const mechWant = plan.kinds.filter((k) => k === 'mech').length;
    if (mechWant && unitsOf(match, side).filter((u) => kindOf(u) === 'mech').length + mechWant > (UNIT_KINDS.mech.most || 2)) {
      return { ok: false, note: `${UNIT_KINDS.mech.most || 2} mechs at most` };
    }
    return { ok: true, from, plan };
  }
  let groupSeq = 0;
  function deployGroup(match, side, key, b = null) {
    const world = match.world, can = canDeployGroup(match, side, key, b);
    if (!can.ok) return can;
    const plan = can.plan, st = match.sides[side], style = st.style, dir = st.dir;
    const low = can.from.filter((q) => !perched(world, q));
    const pool = low.length ? low : can.from;
    const padded = pool.filter((q) => q.pad);
    const base = (padded.length ? padded : pool).sort((p2, q) => ((q.body.left + q.body.right) - (p2.body.left + p2.body.right)) * dir)[0];
    // (the group leaves by the strictest kind's way: a tank's if it has one, else a mech's, else the men's)
    const lead = plan.kinds.includes('tank') ? 'tank' : plan.kinds.includes('mech') ? 'mech' : 'trooper';
    const way = wayOut(match, base, lead);
    const at = way.from ? { ...way.from } : exitOf(match, base, lead);
    if (!at) return { ok: false, note: 'no living core to deploy from' };
    // (ECONOMY stage 6: the group's VEHICLES are ordered into the base's bay - the men come out now, the tanks follow built)
    const bayed = baysOn() ? plan.kinds.filter((k) => VEHICLE[k]) : [];
    const nowKinds = baysOn() ? plan.kinds.filter((k) => !VEHICLE[k]) : plan.kinds;
    const spots = nowKinds.length ? (PW.units && PW.units.spawnGroup ? PW.units.spawnGroup(world, side, nowKinds, at.x, at.y) : null) : [];
    if (!spots) return { ok: false, note: 'no room at the core for the whole group' };
    // (spawnGroup's y is the spawnPoint's own: a tank's floor row, the others' feet)
    const group = `g${side === 'left' ? 'L' : 'R'}-${groupSeq += 1}-${Math.round(match.clock)}`;
    const placed = !!(at.pad || at.core);
    const via = placed && way.goal ? way.goal.x : undefined;
    const units = [];
    for (const s of spots) {
      let u = null;
      if (s.kind === 'trooper' && PW.troops) u = PW.troops.create(world, { x: s.x + 0.5, y: s.y, side, style, facing: dir });
      else if (s.kind === 'tank' && PW.tanks) u = PW.tanks.create(world, { x: s.x, y: placed ? s.y : undefined, side, style, facing: dir });
      else if (s.kind === 'mech' && PW.mechs) u = PW.mechs.create(world, { x: s.x, y: placed ? s.y : undefined, side, style, facing: dir });
      if (!u) continue;
      u.group = group;
      world.stock[side].hm -= UNIT_KINDS[s.kind].hm;
      world.stock[side].sm -= UNIT_KINDS[s.kind].sm || 0;
      u.game = { side, kind: s.kind, base: base.id, order: { type: 'auto' }, goal: null, born: match.clock, via, viaFor: way.goal ? 150 : 45 };
      // (off at once: through the gate where the way out runs by one, else straight to its own way)
      if (via !== undefined) carry(world, u, { type: 'move', x: via });
      if (at.pad) padLift(match, at.pad, s.x);
      units.push(u);
    }
    if (!units.length && !bayed.length) return { ok: false, note: `${plan.label.toLowerCase()}: no room to deploy` };
    for (const k of bayed) { if (bayDepth(base) < BAY_QUEUE) orderVehicle(match, side, k, base, group); }
    if (via === undefined && units.length) match.autoClock = Math.min(match.autoClock || 0, 0.1);
    alert(match, side, `${plan.label} deployed${bayed.length ? ` - its ${bayed.length} vehicle${bayed.length > 1 ? 's' : ''} building` : ''}`, '', at.x);
    return { ok: true, units, group, queued: bayed.length };
  }

  // ---- Turrets (N103) -------------------------------------------------------------------------------
  // A turret is set down on any flat ground the side can see - on the land, or on a tunnel room's
  // floor: a base laid there (PW.mounts) and the turret seated on it. It costs HM, and a side keeps
  // as many as its military bases' levels allow; it is a work, not a man - it takes no POP.
  const TURRET = { label: 'TURRET', hm: 60, per: 3 };
  const turretsOf = (match, side) => (match.world.mounts || []).filter((m) => m.placedBy === side && !m.spent && (m.kind || 'turret') === 'turret').length;
  const turretCap = (match, side) => Math.max(2, TURRET.per * bases(match, side).reduce((n, b) => n + (b.level || 1), 0));
  function canTurret(match, side) {
    if (match.over) return { ok: false, note: 'the match is over' };
    if (!bases(match, side).length) return { ok: false, note: 'needs a military base' };
    if (purse(match, side).hm < TURRET.hm) return { ok: false, note: `needs ${TURRET.hm} HM` };
    const cap = turretCap(match, side);
    if (turretsOf(match, side) >= cap) return { ok: false, note: `${cap} at most: more bases, more turrets` };
    // (the 12-16 defence-side cap, (a) - behind PW.TURRET_CAP till the user's go: every live turret of
    // the side counts, the ones it set down and its bases' own alike; at the cap, no more)
    if (PW.TURRET_CAP > 0 && PW.mounts && PW.mounts.turretsAlive && PW.mounts.turretsAlive(match.world, side) >= PW.TURRET_CAP) return { ok: false, note: `${PW.TURRET_CAP} turrets at most` };
    return { ok: true };
  }
  function placeTurret(match, side, x, y) {
    const can = canTurret(match, side);
    if (!can.ok) return can;
    const world = match.world, M = PW.mounts;
    if (!M) return { ok: false, note: 'no turret bases' };
    x = Math.round(x);
    if (x < Li(60) || x > world.width - Li(60)) return { ok: false, note: 'off the map' };
    if (PW.vision && !PW.vision.sees(world, side, x)) return { ok: false, note: 'beyond your vision' };
    const st = match.sides[side], info = { near: x, side, style: st.style, facing: st.dir, road: true };
    // (clicked under the ground - in a tunnel's room: its floor; else the land there)
    const under = Number.isFinite(y) && y > world.groundTop[x] + Li(8);
    const m = under ? M.place(world, x - Li(80), x + Li(80), { ...info, room: true, top: Math.round(y) - Li(12), bottom: Math.round(y) + Li(70), at: 'room' })
      : M.place(world, x - Li(80), x + Li(80), { ...info, at: 'land' });
    if (!m) return { ok: false, note: 'no flat ground there' };
    m.placedBy = side;
    world.stock[side].hm -= TURRET.hm;
    M.sweep(world, { armed: true });
    alert(match, side, 'TURRET set on its base', '', m.x);
    return { ok: true, mount: m };
  }
  // ---- Upgrades and rushes (N116) -------------------------------------------------------------------
  // No city levels by itself in a match (the user's): the side picks which to raise and pays HM for
  // it, by the city's kind and the level it rises from; its spread and its towers coming of age then
  // follow on their own up to that level. HM also rushes one of the side's tunnel networks: its
  // next four minutes of growth in one (PW.tunnels.rush).
  const UPGRADE = { capital: 120, military: 80, farm: 60, plant: 90, mine: 80 };
  const RUSH = { hm: 50 };
  // (12-21, the size ladder: the price grows with the building's footprint - linear in it, the user's ruling, about x5 at level 7
  // where the old curve was x7; PW.SIZE_STEPS = false: the old rise, linear in the level)
  const upgradeCost = (city) => Math.round((UPGRADE[city.kind] || 100) * (PW.SIZE_STEPS !== false && PW.buildingKit && PW.buildingKit.STEP ? PW.buildingKit.STEP.cost(city.level) : city.level));
  // (the side's city whose ground x is in - or any side's, with side null)
  function cityAt(match, x, side = null) {
    const eng = match.world.capitalGrowth;
    if (!eng) return null;
    let best = null;
    for (const c of eng.cities) {
      if (c.fallen || (side && c.faction !== side)) continue;
      const l = Math.min(c.edge.left, c.capEdge.left) - Li(30), r = Math.max(c.edge.right, c.capEdge.right) + Li(30);
      if (x < l || x > r) continue;
      const d = Math.abs(x - c.x);
      if (!best || d < best.d) best = { c, d };
    }
    return best ? best.c : null;
  }
  function canUpgrade(match, side, city) {
    const eng = match.world.capitalGrowth;
    if (match.over) return { ok: false, note: 'the match is over' };
    if (!eng || !city) return { ok: false, note: 'no city of yours there' };
    if (city.faction !== side) return { ok: false, note: 'not your city' };
    if (city.level >= eng.topLevel(city)) return { ok: false, note: `level ${city.level} is its top` };
    // (N122, the user's "both": its building takes its kind's time to grow whole, and it may be
    // raised again while it grows - each raise starts that time over)
    const cost = upgradeCost(city);
    if (purse(match, side).hm < cost) return { ok: false, note: `needs ${cost} HM`, cost };
    return { ok: true, cost };
  }
  function upgrade(match, side, at) {
    const city = typeof at === 'object' ? at : cityAt(match, at, side);
    const can = canUpgrade(match, side, city);
    if (!can.ok) return can;
    const r = match.world.capitalGrowth.upgrade(city);
    if (!r.ok) return r;
    match.world.stock[side].hm -= can.cost;
    alert(match, side, `${city.kind.toUpperCase()} ${city.id} raised to level ${city.level}`, 'good', city.x);
    return { ok: true, city, level: city.level, cost: can.cost };
  }
  // (the side's tunnel network at (x, y), and its rush)
  function tunnelAt(match, side, x, y) {
    const T = PW.tunnels;
    if (!T) return null;
    for (const [dx, dy] of [[0, 0], [0, -Li(6)], [0, Li(6)], [-Li(6), 0], [Li(6), 0]]) {
      const net = T.networkAt(match.world, Math.round(x + dx), Math.round(y + dy));
      if (net && net.side === side) return net;
    }
    return null;
  }
  function rushTunnel(match, side, x, y) {
    if (match.over) return { ok: false, note: 'the match is over' };
    const net = tunnelAt(match, side, x, y);
    if (!net) return { ok: false, note: 'no tunnel of yours there' };
    if (purse(match, side).hm < RUSH.hm) return { ok: false, note: `needs ${RUSH.hm} HM` };
    if (net.rushUntil > PW.tunnels.state(match.world).time) return { ok: false, note: 'already rushed' };
    const r = PW.tunnels.rush(match.world, net);
    match.world.stock[side].hm -= RUSH.hm;
    alert(match, side, 'Tunnel works rushed', 'good', x);
    return { ok: true, net, ...r };
  }

  // ---- Missile artillery (N114) ----------------------------------------------------------------------
  // The user's: rockets, Iron Dome and Patriot follow the turret - stationary artillery set on a base,
  // built on any flat roof or flat ground the side can see, out under the sky (never in a tunnel's room
  // or under a roof). Each costs HM and SM, needs a military base of its level, and takes no POP; a
  // side keeps one a level of its military bases, all three together. PS's launcher or interceptor
  // is seated on the base by the mounts sweep and fires as PS's does.
  const ARTILLERY = {
    launcher: { label: 'ROCKETS', hm: 70, sm: 15, level: 2, kind: 'launcher' },
    dome: { label: 'IRON DOME', hm: 90, sm: 15, level: 3, kind: 'interceptor' },
    patriot: { label: 'PATRIOT', hm: 120, sm: 20, level: 4, kind: 'interceptor' },
  };
  const artilleryOf = (match, side) => (match.world.mounts || []).filter((m) => m.placedBy === side && !m.spent && m.kind !== 'turret').length;
  const artilleryCap = (match, side) => Math.max(1, bases(match, side).reduce((n, b) => n + (b.level || 1), 0));
  function canArtillery(match, side, type) {
    const A = ARTILLERY[type];
    if (!A) return { ok: false, note: `no such artillery: ${type}` };
    if (match.over) return { ok: false, note: 'the match is over' };
    if (!bases(match, side).some((b) => (b.level || 1) >= A.level)) return { ok: false, note: `needs a level ${A.level} base` };
    const p = purse(match, side);
    if (p.hm < A.hm) return { ok: false, note: `needs ${A.hm} HM` };
    if (p.sm < A.sm) return { ok: false, note: `needs ${A.sm} SM` };
    const cap = artilleryCap(match, side);
    if (artilleryOf(match, side) >= cap) return { ok: false, note: `${cap} at most: more base levels, more artillery` };
    return { ok: true };
  }
  function placeArtillery(match, side, type, x) {
    const can = canArtillery(match, side, type);
    if (!can.ok) return can;
    const world = match.world, M = PW.mounts, A = ARTILLERY[type];
    if (!M) return { ok: false, note: 'no artillery bases' };
    x = Math.round(x);
    if (x < Li(60) || x > world.width - Li(60)) return { ok: false, note: 'off the map' };
    if (PW.vision && !PW.vision.sees(world, side, x)) return { ok: false, note: 'beyond your vision' };
    const st = match.sides[side];
    const m = M.place(world, x - Li(90), x + Li(90), { kind: A.kind, type, near: x, side, style: st.style, facing: st.dir, road: true, at: 'land' });
    if (!m) return { ok: false, note: 'no flat ground open to the sky there' };
    m.placedBy = side;
    world.stock[side].hm -= A.hm;
    world.stock[side].sm -= A.sm;
    M.sweep(world, { armed: true });
    alert(match, side, `${A.label} set on its base`, '', m.x);
    return { ok: true, mount: m };
  }

  // (a turret seated by the mounts sweep joins the match: its side's, holding where it stands)
  function adopt(u) {
    const match = current;
    if (!match || !u) return;
    u.game = { side: u.side, kind: u.type || 'turret', base: u.building || 0, order: { type: 'hold' }, goal: null, born: match.clock };
    if (PW.units && PW.units.order) PW.units.order(match.world, u, { type: 'hold' });
  }

  // Orders: move to a spot, attack a spot or a target, hold where it stands, or 'auto' - on its own
  // (head for the enemy, and fight what it meets). PS's PW.units.order carries each out by the
  // unit's kind; until it is in, troopers walk their route and tanks drive.
  function order(match, units, ord) {
    const world = match.world;
    units = units.filter((u) => u && !u.dead);
    units.forEach((u, i) => {
      const off = (i - (units.length - 1) / 2) * SPREAD;
      const o = { ...ord };
      if (o.x !== undefined && o.type !== 'hold') o.x = Math.round(o.x + off);
      if (!u.game) u.game = { side: u.side, kind: kindOf(u), order: o, goal: null, born: match.clock };
      u.game.order = o;
      carry(world, u, o);
    });
    return units.length;
  }
  function carry(world, u, o) {
    if (o.type === 'manual') return;
    // (a hacker sneaks to the panel's floor, high in the building - crouched, never firing, unseen
    // by the computer's eyes: PS's quiet move; any other spot is on the ground there)
    // (three layers: the hacker RIDES the column to the panel's storey - the stairs are drawn,
    // never walked, and the building is not in the middle for a route to find)
    if (PW.BACK_GRID && o.type === 'hack' && u.game && u.game.kind === 'trooper' && o.target && o.target.building && PW.troops && PW.troops.rideTo) {
      const hb = o.target.building.id ? o.target.building : (world.buildings || [])[o.target.building - 1];
      if (hb) { PW.troops.rideTo(world, u, hb.id, o.y - 1, o.x); return; }
    }
    if (PW.units && PW.units.order) {
      const q = o.type === 'hack' ? { type: 'move', x: o.x, y: o.y - 1, quiet: true } : o.type === 'gather' ? { ...o, type: 'move' } : { ...o };
      if (Number.isFinite(q.x) && !Number.isFinite(q.y)) {
        const cx = Math.max(0, Math.min(world.width - 1, Math.round(q.x)));
        q.y = world.groundTop[cx];
        // (over water a BRIDGE's deck is where a man stands: groundTop reads the lake's surface under
        // it, and a move to s3's 3717 went to the water under the deck at 810 - its men stood at the
        // shore by the pier, noWay, PS's trace 12-16)
        if ((PW.get(world, cx, q.y) & 63) === PW.M.WATER && PW.FLAG.BRIDGE) {
          for (let y = Math.max(4, q.y - Li(240)); y < q.y; y += 1) if (PW.getFlags(world, cx, y) & PW.FLAG.BRIDGE && (PW.get(world, cx, y) & 63) !== PW.M.AIR) { q.y = y; break; }
        }
        // (over a finished ROAD TUNNEL's bore - real rock over its crown - the mark is the road's floor: the
        // mountain's top over it is no place to send an army. s7/s3's left armies at minute 22 were sent to
        // 12030,661 - the east side range's summit over road 3's bore - climbed it, and stood on a shelled face
        // at 11975 for the rest of the match, the bore under them clear; PS's army trace 12-18)
        else if (PW.roadTunnels && PW.roadTunnels.CLEAR) {
          const rt = (world.roadTunnels || []).find((t) => t.done && cx >= t.a && cx <= t.b);
          if (rt) { const f = rt.floorAt(cx); if (f - PW.roadTunnels.CLEAR - q.y > Li(40)) q.y = f - 1; }
        }
      }
      PW.units.order(world, u, q);
      return;
    }
    const kind = u.game.kind;
    const gx = o.x === undefined ? null : Math.max(Li(8), Math.min(world.width - Li(8), o.x));
    if (o.type === 'hold') {
      if (kind === 'trooper') { u.route = null; u.walk = 0; }
      u.game.goal = null;
      if (kind === 'tank' && PW.tanks) PW.tanks.drive(u, 0);
      return;
    }
    if (gx === null) return;
    if (kind === 'trooper' && PW.troops) PW.troops.goTo(world, u, gx, o.type === 'hack' ? o.y - 1 : world.groundTop[gx]);
    else if (kind === 'tank' || kind === 'mech') u.game.goal = gx;
    if (o.type === 'attack' && o.target) u.aim = { x: o.target.x, y: o.target.y };
  }
  // (a tank or a mech goes for its goal and stops there - until PS's orders take over)
  function towards(u) {
    if (u.dead) return;
    const d = u.game.goal - u.x, mech = u.game.kind === 'mech';
    const go = (dir) => (mech ? PW.mechs.walk(u, dir) : PW.tanks.drive(u, dir));
    if (Math.abs(d) < Li(30)) { go(0); u.game.goal = null; return; }
    if ((mech ? u.walk : u.drive) !== Math.sign(d)) go(Math.sign(d));
  }
  // The first dry ground at or past x going dir (a lake's far shore), within reach.
  function dryAhead(world, x, dir) {
    const wet = (gx) => (PW.get(world, gx, world.groundTop[gx]) & PW.ID_MASK) === PW.M.WATER;
    let gx = Math.max(Li(8), Math.min(world.width - Li(8), x));
    for (let k = 0; k < 300 && wet(gx); k += 1) gx = Math.max(Li(8), Math.min(world.width - Li(8), gx + dir * Li(10)));
    return wet(gx) ? x : gx + dir * Li(30);
  }
  // ---- THE MOUNTAIN CROSSING (12-13, the user's second round; PS's stall trace) ------------------
  // Neither army ever crossed the central massif: advance() asks for plan()-sized stretches at the
  // front, and the miners' maze's mouths and deep passages lie outside any such box - so nobody
  // crossed, nobody saw an enemy panel, nobody hacked, nobody won. The maze IS the way across for
  // TROOPS (the user's labyrinth design; miners' tunnels are troops-only, N104). It becomes a
  // GRAPH - segments as nodes, touching rects as edges, surface-breaking segments as MOUTHS - and
  // an auto trooper whose way lies over the massif walks it by WAYPOINTS: near mouth, junctions,
  // far mouth, each leg short enough for PW.troops' own way-finding (PS hardens the legs).
  // (the maze is carved as TUNNEL-FLAGGED CELLS by the generation, not as pw-tunnels segments -
  // so the graph is a coarse NAV GRID over the massif's box, built once per match: a sample is
  // open where it is passable AND either tunnel-flagged nearby (a passage) or above the ground
  // (the open approach to a mouth); mouths are where the two kinds meet)
  // The graph is FLOOR-WALK (12-13's probe: a cell grid routed between passage layers with
  // vertical hops no man makes - the walker flapped at the mouth junction for minutes): a node
  // is a FLOOR SPOT - a column's open surface under N124's crest bar (pw-troops' rule, CREST
  // 0.55 of the mountain's height over baseY: approaches and lower flanks a way, the open crest
  // not), or a tunnel floor with a man's head room over it - and an edge joins neighbouring
  // columns' spots no more than a troop's step apart. A route over it is walkable by
  // construction; it funnels into the labyrinth's road and drifts because those are the only
  // floors that cross.
  function mazeGraph(match) {
    const world = match.world;
    // (rebuilt every couple of minutes: the first minutes' settling STAIRS the cut's sheer
    // walls into ways and the odd ledge out of one - a graph from the opening tick lies, 12-13)
    if (match.maze && (match.clock || 0) - (match.mazeStamp || 0) < 120) return match.maze;
    match.mazeStamp = match.clock || 0;
    const L = world.layout, MM = L && L.mountains ? L.mountains.find((q) => q.centre) : null;
    if (!MM) return (match.maze = { ok: false, x0: 0, x1: 0 });
    const G2 = Math.max(2, Li(8));
    // (the box spans the carved labyrinth itself when there is one - an adit chasing a deep
    // valley floor can surface well past the massif's own feet, 12-13)
    const lab = world.layout.labyrinth;
    let lx0 = MM.x - MM.half - Li(200), lx1 = MM.x + MM.half + Li(200);
    if (lab) {
      for (const q of lab.galleries) { lx0 = Math.min(lx0, q.x0 - Li(40)); lx1 = Math.max(lx1, q.x1 + Li(40)); }
      for (const q of lab.adits) { lx0 = Math.min(lx0, q.mouth - Li(80)); lx1 = Math.max(lx1, q.mouth + Li(80)); }
    }
    const bx0 = Math.max(4, Math.round(lx0)), bx1 = Math.min(world.width - 5, Math.round(lx1));
    let botMost = 0;
    for (let x = bx0; x <= bx1; x += G2) botMost = Math.max(botMost, world.groundTop[x]);
    const yDeep = Math.min(world.height - 5, botMost + Li(400));
    const crestTop = Number.isFinite(L.baseY) && MM.height ? L.baseY - 0.55 * MM.height : -Infinity;
    const HEAD = Li(20);   // head room a spot must offer a man
    const tunnelNear = (x, y) => {
      for (let dy = -G2; dy <= G2; dy += 2) for (let dx = -G2; dx <= G2; dx += 2) {
        if (PW.getFlags(world, Math.max(2, Math.min(world.width - 3, x + dx)), Math.max(2, Math.min(world.height - 3, y + dy))) & PW.FLAG.TUNNEL) return true;
      }
      return false;
    };
    const passableAt = (x, y) => { const id = PW.get(world, x, y) & 63; return id === 0 || PW.mat.phase[id] <= PW.PHASE.GAS || PW.mat.passable[id]; };
    const nCols = Math.floor((bx1 - bx0) / G2) + 1;
    const cols = new Array(nCols);
    const kinds = new Array(nCols);   // per spot: 1 a tunnel floor, 2 the open ground
    // (the open ground's floor is the TOP of what a man stands on - land, made ground, a plate's deck,
    // a road's bed and aprons - not groundTop, which reads natural ground only: s3's road apron laid
    // foundation 7 rows over it at 10601-10637, the spot sat inside the foundation, the next column's
    // real floor 7 rows off, the edge refused, and no route crossed the massif (pw-labyrinth s3 with the
    // road at the units' size, 12-17). A standing building's cells are no floor: passed through.)
    const B0 = world.buildings || [];
    const floorTop = (x, gt) => {
      for (let y = Math.max(4, gt - Li(120)); y < gt; y += 1) {
        if (passableAt(x, y)) continue;
        const o = PW.getOwner(world, x, y), b = o > 0 && o < 50000 ? B0[o - 1] : null;
        if (b && !b.plate) continue;
        return y;
      }
      return gt;
    };
    // (a ladder's TOP RUNG is floor to a man - pw-troops' footing: ladder under his feet, none where
    // he stands - so a gallery's floor runs on over a ladderway's mouth, as he walks it; order 4f/4g)
    const LADDER = PW.FLAG.LADDER;
    const topRung = (x, y) => (PW.getFlags(world, x, y) & LADDER) !== 0 && !(PW.getFlags(world, x, y - 1) & LADDER);
    for (let c = 0; c < nCols; c += 1) {
      const x = bx0 + c * G2, gt = floorTop(bx0 + c * G2, world.groundTop[bx0 + c * G2]);
      const list = [], kind = [];
      if (gt >= crestTop) { list.push(gt - 1); kind.push(2); }   // standing on the open ground
      // (a shaft open from above down onto a tunnel's floor - a summit base's lift into the maze's top
      // level, 4f: the first floor down IS the tunnel's, and the gallery runs on under the shaft)
      else if (tunnelNear(x, gt - 1)) { list.push(gt - 1); kind.push(1); }
      let run = 0;
      for (let y = gt + 1; y <= yDeep; y += 1) {
        if (passableAt(x, y)) {
          if (run >= HEAD && topRung(x, y) && tunnelNear(x, y - 1)) { list.push(y - 1); kind.push(1); run = 0; continue; }
          run += 1; continue;
        }
        if (run >= HEAD && tunnelNear(x, y - 1)) { list.push(y - 1); kind.push(1); }   // a tunnel floor (the lowest open row)
        run = 0;
      }
      cols[c] = list; kinds[c] = kind;
    }
    const off = new Int32Array(nCols + 1);
    for (let c = 0; c < nCols; c += 1) off[c + 1] = off[c] + cols[c].length;
    // Edges, validated CELL BY CELL at a troop's step (a 24-row wall hiding inside one column
    // gap read as 'walkable' at gap tolerance - the west adit's descent froze the walker for
    // six minutes, 12-13): an edge stands only if the floor can be followed column by column,
    // each step no more than Li(11). The smooth ways - the road's graded line, drift floors,
    // gentle flanks - keep their edges; sheer faces lose theirs.
    const STEP1 = Li(11);
    const floorNear = (x, yPrev) => {
      for (let d = 0; d <= STEP1; d += 1) {
        for (const y of d ? [yPrev - d, yPrev + d] : [yPrev]) {
          if (y < 4 || y > world.height - 5) continue;
          if (passableAt(x, y) && (!passableAt(x, y + 1) || topRung(x, y + 1))) return y;
        }
      }
      return -1;
    };
    const walkable = (x1, y1, x2, y2) => {
      let y = y1;
      for (let x = x1 + 1; x <= x2; x += 1) {
        y = floorNear(x, y);
        if (y < 0) return false;
      }
      return Math.abs(y - y2) <= STEP1;
    };
    const adj = new Array(off[nCols]);
    for (let c = 0; c < nCols; c += 1) {
      for (let k = 0; k < cols[c].length; k += 1) {
        const i = off[c] + k, list = [];
        if (c + 1 < nCols) {
          for (let k2 = 0; k2 < cols[c + 1].length; k2 += 1) {
            if (Math.abs(cols[c + 1][k2] - cols[c][k]) <= G2 * STEP1 && walkable(bx0 + c * G2, cols[c][k], bx0 + (c + 1) * G2, cols[c + 1][k2])) list.push(off[c + 1] + k2);
          }
        }
        adj[i] = list;
      }
    }
    for (let i = 0; i < adj.length; i += 1) for (const j of adj[i]) adj[j].push(i);   // both ways
    // The labyrinth's ladderways join their rim and foot spots (a climb, not a walk - the
    // cell-walk validation rightly refuses the wall, the ladder is the way up it).
    // (the road's ladders give their rim and foot as SOLID rows - a man stands a row over each; the
    // maze's ladderways and its road lifts' ladders, 4e-4g, give the rows men stand on)
    if (lab) {
      const climbs = [...(lab.ladders || []).map((ld) => ({ x: ld.x, top: ld.top - 1, foot: ld.foot - 1 })),
        ...(lab.ladderways || []), ...(lab.lifts || []).filter((q) => !q.why)];
      for (const ld of climbs) {
        const c0 = Math.round((ld.x - bx0) / G2);
        let footSpot = -1, topSpot = -1;
        for (let dc = -2; dc <= 2; dc += 1) {
          const cc = c0 + dc;
          if (cc < 0 || cc >= nCols) continue;
          for (let k = 0; k < cols[cc].length; k += 1) {
            const y = cols[cc][k], i = off[cc] + k;
            if (footSpot < 0 && Math.abs(y - ld.foot) <= Li(10)) footSpot = i;
            if (topSpot < 0 && Math.abs(y - ld.top) <= Li(10)) topSpot = i;
          }
        }
        if (footSpot >= 0 && topSpot >= 0 && footSpot !== topSpot) { adj[footSpot].push(topSpot); adj[topSpot].push(footSpot); }
      }
    }
    const kindOf = new Uint8Array(off[nCols]);
    for (let c = 0; c < nCols; c += 1) for (let k = 0; k < kinds[c].length; k += 1) kindOf[off[c] + k] = kinds[c][k];
    return (match.maze = { ok: true, x0: MM.x - MM.half, x1: MM.x + MM.half, bx0, G2, nCols, cols, off, adj, kindOf, n: off[nCols] });
  }
  function mazeRoute(match, fromX, toX, fromY, toY) {
    const world = match.world;
    const g = mazeGraph(match);
    if (!g.ok || !g.n) return null;
    const { bx0, G2, nCols, cols, off, adj, kindOf } = g;
    const spotNear = (x, y) => {
      const c0 = Math.max(0, Math.min(nCols - 1, Math.round((x - bx0) / G2)));
      const want = y !== undefined ? y : world.groundTop[Math.max(4, Math.min(world.width - 5, Math.round(x)))] - 1;
      for (let r = 0; r < nCols; r += 1) {
        for (const c of r === 0 ? [c0] : [c0 - r, c0 + r]) {
          if (c < 0 || c >= nCols || !cols[c].length) continue;
          let best = 0;
          for (let k = 1; k < cols[c].length; k += 1) if (Math.abs(cols[c][k] - want) < Math.abs(cols[c][best] - want)) best = k;
          return off[c] + best;
        }
      }
      return -1;
    };
    const a = spotNear(fromX, fromY), b = spotNear(toX, toY);
    if (a < 0 || b < 0 || a === b) return null;
    const colOf = (i) => { let lo = 0, hi = nCols - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (off[mid] <= i) lo = mid; else hi = mid - 1; } return lo; };
    // Dial's buckets: a step onto a tunnel floor costs 1, onto the open ground 2 - the routes
    // take the bore and the drifts (the user's tunnel cover) and walk the sky only to reach
    // a mouth or the goal.
    const prev = new Int32Array(g.n).fill(-2);
    const dist = new Int32Array(g.n).fill(-1);
    prev[a] = -1; dist[a] = 0;
    const buckets = [[a]];
    for (let d = 0; d < buckets.length; d += 1) {
      const bucket = buckets[d];
      if (!bucket) continue;
      for (let bi = 0; bi < bucket.length; bi += 1) {
        const i = bucket[bi];
        if (dist[i] !== d) continue;
        if (i === b) { d = buckets.length; break; }
        for (const j of adj[i]) {
          const nd = d + kindOf[j];
          if (dist[j] !== -1 && dist[j] <= nd) continue;
          dist[j] = nd; prev[j] = i;
          (buckets[nd] || (buckets[nd] = [])).push(j);
        }
      }
    }
    if (prev[b] === -2) return null;
    const spots = [];
    for (let i = b; i !== -1; i = prev[i]) spots.unshift(i);
    // waypoints along the walk, each ON its floor - thinned ADAPTIVELY: a new mark every
    // ~Li(60) of way OR every Li(16) of rise and fall, so a steep leg (the west adit's
    // 114-row descent, 12-13) is asked in steps a walker takes, never in one bite
    const wps = [];
    let lx = -1e9, ly = -1e9;
    for (let k = 0; k < spots.length; k += 1) {
      const i = spots[k], c = colOf(i), x = bx0 + c * G2, y = cols[c][i - off[c]];
      if (k === spots.length - 1 || Math.abs(x - lx) >= Li(60) || Math.abs(y - ly) >= Li(16)) { wps.push({ x, y }); lx = x; ly = y; }
    }
    if (wps.length > 1) wps.shift();   // (the first mark is where the walker already stands)
    return wps.length ? wps : null;
  }
  // The units on their own ('auto'): every few seconds each heads for the nearest thing of the
  // enemy's its side can see ahead of it - a unit, then a building - or else the enemy's front.
  function advance(match) {
    const world = match.world;
    for (const side of SIDES) {
      const foe = other(side), dir = match.sides[side].dir;
      // (H3: a helicopter waits for its orders - the person's to give; PS's, for WGM's review)
      const units = unitsOf(match, side).filter((u) => u.game && u.game.order.type === 'auto' && u.game.kind !== 'jet' && u.kind !== 'defence' && u.kind !== 'heli');
      if (!units.length) continue;
      const seen = (x) => !PW.vision || PW.vision.sees(world, side, x);
      const targets = [];
      for (const u of unitsOf(match, foe)) if (seen(u.x)) targets.push({ x: u.x, y: u.y, unit: u });
      // (an advancing army takes the FOE's buildings for targets, not a neutral town's: PS's fronts, 12-14 -
      // on all three seeds both armies parked from minute 5 at the neutral towns between their bases and
      // the middle, shooting neutral buildings their rifles barely scratch while the town mended them,
      // and no unit ever crossed the middle. They pass through a neutral town now; what of it fights
      // back - its guns, its units - pw-ai's fight() still takes on. PS's recommendation, taken under the
      // standing orders; PW.ADVANCE_NEUTRAL restores the old way)
      // (and a building target the army has stood at a minute without taking any health off is let be
      // for three: a target that never falls held the whole front - match.staleTargets)
      const stale = match.staleTargets || (match.staleTargets = new Map());
      for (const b of world.buildings || []) {
        const o = ownerOf(b);
        if (b.junction || !standing(b) || (o !== foe && !(o === 'neutral' && PW.ADVANCE_NEUTRAL))) continue;   // (a tee-node is no target: WIDTH BY FLOW, PS (c))
        const s = stale.get(b.id);
        if (s && match.clock < (s.skip || 0)) continue;
        const bx = (b.body.left + b.body.right) / 2;
        if (seen(bx)) targets.push({ x: bx, y: b.ground, building: b });
      }
      const chosen = new Set();
      const front = frontOf(match, foe);
      // (an enemy UNIT is a target for this unit only on its own level or in its own sight: the side's
      // sight is by surface column, and a column deep in a road tunnel took the enemy standing on the
      // mountain 185 rows over it for its nearest target and stood under it for good - s7 at ps-slump,
      // the left's 8 tanks and 2 mechs in the right's mountain road at 12305-12319 from minute 14 to 30,
      // their target a right mech up on the surface at 12312,716 through the rock, PS's front trace 12-16)
      const UNIT_BAND = Li(60);
      const canTarget = (u, t) => !t.unit || Math.abs(t.y - u.y) <= UNIT_BAND || !PW.units || !PW.units.sees || PW.units.sees(world, u, t.unit, false);
      for (const u of units) {
        let best = null;
        for (const t of targets) {
          const ahead = (t.x - u.x) * dir;
          if (ahead < -Li(200)) continue;
          if (!canTarget(u, t)) continue;
          const d = Math.abs(t.x - u.x) + (t.building ? Li(400) : 0);
          if (!best || d < best.d) best = { d, t };
        }
        // (nothing seen: on towards the enemy's front a stretch at a time - a route across the whole
        // map at once is more than a man's way-finding should be asked; one that has stood still
        // since the last look tries a shorter stretch)
        const g = u.game;
        // (one the computer has taken in hand for a fight - a target to focus, a fall back - is left
        // to it till then: PW.ai)
        if ((g.handUntil || 0) > match.clock) continue;
        // (N111: one up on a town base's pad makes for the town's gate first - there, or given
        // time, it goes its own way)
        if (g.via !== undefined) {
          // (and one with no route to it at all, 10 s on, is the advance's from here: held on a way he cannot
          // walk, he stood till viaFor ran out - PS's s7 trace, stalls 0, no route, via the gate 4709)
          if (Math.abs(u.x - g.via) < Li(40) || match.clock - g.born > (g.viaFor || 45) || (!u.route && match.clock - g.born > 10)) delete g.via;
          else continue;
        }
        // (a tank stopped by ground no tank takes - too steep, a drop, deep water - holds there and
        // fights from where it stands; it has no way round)
        // (and LOOKS AGAIN every 25 s: the ground ahead changes - a heap settles, other hulls plow it.
        // PS's s7 trace, 12-16: 27 of 29 tanks held for good, one of them with the way open again by
        // pw-tank's own ahead(). Open now: the hold is let go and the advance picks it up.)
        if (u.kind === 'tank' && g.stuck && PW.tanks && PW.tanks.ahead && match.clock - (g.stuckLook || 0) >= HELD_RELOOK) {
          g.stuckLook = match.clock;
          if (!PW.tanks.ahead(world, u, dir)) { g.stuck = null; u.stopAt = null; g.heading = undefined; }
        }
        if (u.kind === 'tank' && u.stopAt && IMPASSABLE[u.stopAt[2]] && (u.stopAt[0] - u.x) * dir >= -Li(40)) {
          if (!g.stuck) { g.stuck = u.stopAt[2]; g.stuckLook = match.clock; carry(world, u, { type: 'hold' }); }
          continue;
        }
        // (and a man WITH a route that gains nothing toward the front for ROUTE_STALL looks is stalled too: one
        // whose route kept him walking - a hop to a pool's edge and back, 70 times on s3, PS's passage trace
        // 12-22 - was never re-legged, as only a man with no route counted. Gain is read against a mark moved
        // on each time he is Li(8) further on, so pacing back and forth is no gain)
        if (g.markX === undefined || (u.x - g.markX) * dir >= Li(8)) { g.markX = u.x; g.noGain = 0; } else g.noGain = (g.noGain || 0) + 1;
        const stalled = g.lastX !== undefined && ((Math.abs(u.x - g.lastX) < Li(8) && !u.route) || (PW.ROUTE_STALL !== false && g.noGain >= ROUTE_STALL));
        if (stalled && g.noGain >= ROUTE_STALL) g.noGain = 0;   // (re-legged: the next ROUTE_STALL looks are his new leg's)
        g.stalls = stalled ? (g.stalls || 0) + 1 : 0;
        g.lastX = u.x;
        const leg = LEG / (1 + Math.min(3, g.stalls));
        // (a STRIKE - pw-ai's siege, PS's hook of 12-15: a unit sent at a known enemy core, g.strike =
        // { building, x, y }, makes for it by the same stage legs and the maze crossing as any advancing
        // unit, its mark the core, not what it sees nor the front; within SIEGE_NEAR siege() turns it to
        // the attack on the core, and clears it when the core is gone)
        const sb = g.strike && g.strike.building ? (g.strike.building.id ? g.strike.building : (world.buildings || [])[g.strike.building - 1]) : null;
        const strike = sb && standing(sb) && Number.isFinite(g.strike.x) ? g.strike : null;
        if (strike) best = null;
        const sdir = strike ? (Math.sign(strike.x - u.x) || dir) : dir;
        if (best && best.t.building) chosen.add(best.t.building);
        let x = strike ? (Math.abs(strike.x - u.x) > leg + Li(300) ? u.x + sdir * leg : strike.x)
          : best ? best.t.x - dir * (best.t.building ? Li(160) : Li(90))
            : (front - u.x) * dir > leg + Li(300) ? u.x + dir * leg : front - dir * Li(300);
        // (THE CROSSING: a trooper whose way lies over the central massif walks the miners'
        // maze by waypoints - mouth, junctions, far mouth; a leg that makes no progress for
        // 45 s lets the path go and the normal hand resumes)
        if (u.kind === 'trooper') {   // (the PHYSICAL kind: a squad's or patrol's man is a walker too - game.kind kept the whole deployment out of the maze)
          const mg = mazeGraph(match);
          // (the test reads the trooper's ULTIMATE mark, not the clamped leg: with nothing seen
          // across the mountain the legs stay short of it forever and the army piles at the foot -
          // the first playtest's stall. The enemy's front is strategic knowledge, not vision.)
          const goalX = strike ? strike.x : best ? x : front - dir * Li(300);
          // (a man ALREADY on the massif - at a mouth, milling on the apron - counts too: the
          // test is 'the goal lies beyond the far edge', not 'I stand clear of both edges')
          // (and only within reach of the massif: a man thousands of cells off in his own town
          // carried a path whose first mark was the mouth, and the no-progress bar fired on him
          // where a town pen held him - PS's leg count, 12-13. The plain hand walks him there.)
          const near = u.x > mg.x0 - Li(1600) && u.x < mg.x1 + Li(1600);
          const across = near && mg.x1 > mg.x0 && ((u.x < mg.x1 && goalX > mg.x1) || (u.x > mg.x0 && goalX < mg.x0));
          if ((across && (g.mazeBar || 0) <= match.clock) || (g.mazePath && g.mazePath.length)) {
            if (!g.mazePath || !g.mazePath.length) { g.mazePath = mazeRoute(match, u.x, goalX, u.y); g.mazeAt = match.clock; g.mazeX = u.x; }
            if (g.mazePath && g.mazePath.length) {
              // (every waypoint already in reach pops - the look comes once a second and a man
              // idling at a reached mark bounced in and out of a narrow radius for minutes. The
              // y reach is TIGHT, one step-mark's worth: wide, the pop swallowed a descent's
              // gradual marks whole and left the walker staring down the full drop, 12-13)
              while (g.mazePath.length && Math.abs(u.x - g.mazePath[0].x) < Li(60) && Math.abs(u.y - g.mazePath[0].y) < Li(20)) { g.mazePath.shift(); g.mazeAt = match.clock; g.mazeX = u.x; }
              const wp = g.mazePath[0];
              if (!wp) { g.mazePath = null; }
              else if (Math.abs(u.x - (g.mazeX ?? u.x)) < Li(8) && match.clock - (g.mazeAt || 0) > 45) {
                // (let go AND barred a while: a re-path from the same stuck spot is the same stall again - unless the
                // ground has changed under the graph: a crater face blown since its last build left an edge the man
                // cannot walk, and 285 of the right's men re-pathed onto it 238 times at s3's 11035,592, PS's 45-min
                // run 12-19. So a stall REBUILDS the graph at its next look (once in 20 s at most), and the bar is
                // short - his next path is on the ground as it stands.)
                g.mazePath = null; g.mazeBar = match.clock + 30;
                if (match.clock - (match.mazeStamp || 0) >= 20) match.mazeStamp = -Infinity;
              }
              else {
                if (Math.abs(u.x - (g.mazeX ?? u.x)) >= Li(8)) { g.mazeAt = match.clock; g.mazeX = u.x; }
                carry(world, u, { type: 'move', x: wp.x, y: wp.y });
                g.order = { type: 'auto' };
                continue;
              }
            } else g.mazePath = null;
          }
        }
        if (stalled && best) x = u.x + dir * leg;   // (no way to the target from here: closer first)
        // (a leg ending in a lake goes on to its far shore: men swim across, nobody stands on water)
        x = dryAhead(world, Math.round(x), sdir);
        // (THE ROAD CROSSING, as the maze's: a trooper's leg marked over a ROAD TUNNEL's covered bore -
        // a side range the crest rule (N124) shuts over the top - takes him to the bore's ENTRY portal on
        // his side first, even back down from a flank he climbed; once on the road's way, the legs go on
        // through it, carry() marking them on its floor. s7/s3's left armies stood at the east range's
        // crest from minute 20, the bore under them clear; PS's army trace 12-18)
        if (u.kind === 'trooper' && !best && PW.roadTunnels && PW.roadWay && !PW.roadWay(world, Math.round(u.x), Math.round(u.y))) {
          const rt = (world.roadTunnels || []).find((t) => t.done && x >= t.a && x <= t.b && t.floorAt(x) - PW.roadTunnels.CLEAR - world.groundTop[x] > Li(40));
          if (rt) {
            const px = sdir > 0 ? rt.a + Li(4) : rt.b - Li(4);
            carry(world, u, { type: 'move', x: px, y: rt.floorAt(px) - 1 });
            g.heading = px; g.order = { type: 'auto' };
            continue;
          }
        }
        if (!stalled && g.heading !== undefined && Math.abs(g.heading - x) < Li(60) && Math.abs(u.x - g.heading) > Li(80)) continue;   // (on its way)
        g.heading = x;
        // (a unit it goes for as its target; a building as a place to take under fire)
        carry(world, u, best && best.t.unit ? { type: 'attack', x: Math.round(x), target: best.t.unit }
          // (a building's stand-off place is the ground AT that place - its own ground rows away was
          // read there before: s3's men at 4172 sent to 4232 under the bridge deck at the water, the
          // target's ground 15 rows below the deck - PS's jam trace, 12-15)
          : best ? { type: 'attack', x: Math.round(x), y: world.groundTop[Math.max(0, Math.min(world.width - 1, Math.round(x)))] - 1 } : { type: 'move', x: Math.round(x) });
        g.order = { type: 'auto' };
      }
      // (the stale-target clock: from when the army first makes for a building; reset whenever it takes
      // health off it; a minute with none and it is let be for three)
      for (const b of chosen) {
        let s = stale.get(b.id);
        const h = b.health ?? 1;
        if (!s || s.since === null) { stale.set(b.id, s = { since: match.clock, h, skip: s ? s.skip : 0 }); continue; }
        if (h < s.h - 0.02) { s.h = h; s.since = match.clock; continue; }
        if (match.clock - s.since > STALE_AFTER) { s.skip = match.clock + STALE_SKIP; s.since = null; s.h = h; }
      }
    }
  }
  const STALE_AFTER = 60, STALE_SKIP = 180;   // (seconds: a building target with no health off it, and how long it is let be)

  // ---- Cover (the user's rule): a side's own buildings never stop its rounds - so an enemy's
  // building gives a unit no cover from that enemy - while a friendly building in the way takes the
  // hit for the unit behind it, until there is little left of it. PS's rounds ask this as they enter
  // a building's cell (PW.shots: never for earth, tunnel lining, blasts or debris); true lets the
  // round through untouched, anything else is the physics as it was.
  let current = null;
  const ownerIds = { world: null, n: -1, map: null };
  function cover(shot, owner, x, y) {
    const world = current && current.world;
    if (!world || !shot || !shot.side || !owner) return false;
    if (ownerIds.world !== world || ownerIds.n !== world.buildings.length) {
      ownerIds.world = world; ownerIds.n = world.buildings.length; ownerIds.map = new Map();
      for (const b of world.buildings) if (b) ownerIds.map.set(b.id, b);
    }
    const b = ownerIds.map.get(owner);
    return !!b && ownerOf(b) === shot.side;
  }

  // ---- Seeds ---------------------------------------------------------------------------------------
  // A side casts a seed where it can see open, gentle ground: a capital, a farm or a military base
  // grows from it by the growth rules (PW.capitalGrowth), in the side's style, threaded onto its
  // bundle. The same rule for a person and the computer.
  // (the match's own rules for a seed at x - before the engine's: the opening, sight, the standing
  // towns and the mountain posts)
  function seedRules(match, side, kind, x, opts = {}) {
    const world = match.world, eng = world.capitalGrowth;
    if (match.over) return { ok: false, note: 'the match is over' };
    if (!eng) return { ok: false, note: 'no growth engine' };
    if (!KINDS[kind]) return { ok: false, note: `no such seed: ${kind}` };
    if (match.phase === 'placing' && !opts.start) return { ok: false, note: 'place your starting capital first' };
    if (opts.start) {
      const [a, b] = thirdOf(world, side);
      if (x < a || x > b) return { ok: false, note: `your capital starts in the ${side} third of the map` };
    } else if (PW.vision && !PW.vision.sees(world, side, x)) return { ok: false, note: 'beyond your vision' };
    // (the standing towns not yet in the engine, and the mountain outposts and bunkers, hold their
    // ground - the engine knows its own cities' claims)
    for (const s of world.settlements || []) {
      if (!s.adopted && x > s.streetLeft - Li(220) && x < s.streetRight + Li(220)) return { ok: false, note: 'claimed by a standing town' };
    }
    for (const o of [...(world.outposts || []), ...(world.bunkers || [])]) {
      for (const f of o.footprints || []) if (x > f[0] - Li(90) && x < f[1] + Li(90)) return { ok: false, note: 'claimed by the military' };
    }
    return { ok: true };
  }
  // N120/N112 (the user's): where a seed in hand would go - green where it can, red where it can't -
  // and, where it can, the building that would stand there (the core bunker for the first).
  function seedPreview(match, side, kind, x, opts = {}) {
    x = Math.round(x);
    const rules = seedRules(match, side, kind, x, opts);
    if (!rules.ok) return { ...rules, x };
    // (a capital raised over the enemy's ruins - the win - is no warzone seed: see canDrop)
    const fallen = kind === 'capital' ? ruinsAt(match, side, x) : null;
    return { ...match.world.capitalGrowth.canDrop(x, kind, match.sides[side].style, side, { ...opts, overRuins: fallen ? fallen.id : undefined }), x };
  }
  // (opts.start - N115/N120: a side's starting capital, placed before it can see anything)
  function seed(match, side, kind, x, opts = {}) {
    const world = match.world, eng = world.capitalGrowth;
    x = Math.round(x);
    const rules = seedRules(match, side, kind, x, opts);
    if (!rules.ok) return rules;
    const fallen = ruinsAt(match, side, x);
    // (a seed that waits for the dust - Q18 - is told of when it takes root, over the ruins or not)
    const onRoot = (city) => {
      if (fallen) alert(match, null, `${side.toUpperCase()} builds over the ruins of capital ${fallen.id}`, side === match.human ? 'good' : 'bad', x);
      else alert(match, side, `${side}: ${kind} seed takes root`, 'good', x);
      void city;
    };
    const r = eng.drop(x, kind, match.sides[side].style, side, { start: !!opts.start, overRuins: fallen ? fallen.id : undefined, onRoot });
    if (r.ok && opts.start) return { ok: true, note: 'starting capital placed', city: r.city };
    if (r.ok && fallen && r.city) {
      r.city.overRuins = fallen.id;   // (the win's half: a capital of ours over their ruins)
      alert(match, null, `${side.toUpperCase()} builds over the ruins of capital ${fallen.id}`, side === match.human ? 'good' : 'bad', x);
    } else if (r.ok) alert(match, side, r.queued ? `${side}: ${kind} seed waits for the dust to settle` : `${side}: ${kind} seed planted`, 'good', x);
    return r.ok ? { ok: true, note: r.queued ? `${kind} waiting: debris` : `${kind} planted`, city: r.city, queued: !!r.queued } : { ok: false, note: r.note || 'refused' };
  }

  PW.game = { create, step, alert, takeOver, handBack, bayOf, BAY_SECS, BAY_QUEUE, spawnUnit, purse, frontOf, seed, ownerOf, other, SIDES, mazeGraph, mazeRoute, OFFERS, offerPrice, canOffer, buyOffer, pinOffer, launcherOf, offersOn, reserveOf,
    UNIT_KINDS, bases, unitsOf, kindOf, fielded, armyCap, ARMY_RAISE, canRaiseArmy, raiseArmy, canDeploy, deploy, order, standing, ruinsAt, buildingsOf, livingCore,
    GROUPS, groupPlan, canDeployGroup, deployGroup,   // N142: whole groups in one press
    HACK_TIME, HACK_REACH, rules, cover, standAt, TURRET, canTurret, placeTurret, turretCap, adopt, current: () => current,
    UPGRADE, RUSH, upgradeCost, cityAt, canUpgrade, upgrade, tunnelAt, rushTunnel, placeStart, thirdOf, seedPreview,
    ARTILLERY, canArtillery, placeArtillery, artilleryCap,
    exitOf, wayOut, frontGround };   // N130
})();
