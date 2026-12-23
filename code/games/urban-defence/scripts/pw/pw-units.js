'use strict';
// Units, all kinds together (N5, N7): what each sees, what each does on its own, and the one call
// that orders any of them (WGM's selection and orders - pw-command - and the computer opponent - pw-ai -
// play through it, as a player does):
//   PW.units.order(world, unit, { type: 'move' | 'attack' | 'hold' | 'auto', x, y, target })
// - move: there - a trooper finds its way (PW.troops.goTo), a tank drives, a mech strides, leaping
//   and boosting over what stops it, a jet flies over it; engaging what it meets on the way;
// - attack: the target (a unit), or the place: it goes until it has it in its sights, and fires;
//   a core ({ core: { building, x, y } } - N145): it goes in range and fires at it till it is gone;
// - hold: it stays where it is, and fires at what comes into its sights;
// - auto: the sentry - it fires at the nearest enemy it sees; a trooper under fire gets down behind
//   what covers it, and throws a grenade at one it saw go round a corner.
// Sight is each unit's own: what is in its arc (the way it faces, and close round it whatever the
// way), within its reach, with nothing solid between its eyes and the enemy - glass is no bar. The
// computer's units never see a trooper crouched (the design doc's stealth - a man may crawl up on a
// defence to hack it), and see one in a hand-drilled dirt tunnel its side has not taken in only
// close to (PW.troops.inBore). Every unit can be put out of action a while (a hack: disable).
// Our own code throughout.
(function () {
  const PW = window.PW;
  const { ID_MASK } = PW;
  const { phase, passable } = PW.mat;
  const POWDER = PW.PHASE.POWDER;
  // (the game's scale - pw-core's PW.SCALE: every length and speed in cells is today's over k, sc a
  // float, sci whole cells never under 1; a mech's own sizes over SCALE.mech, mci. k = 1 as before:
  // every reach is as many metres, every time as many ticks)
  const sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n), mc = (n) => n / ((PW.SCALE && PW.SCALE.mech) || 1), mci = PW.mci || ((n) => n);
  // (a moving unit's body - a man's, a tank's - over the unit scale too: PW.SCALE.unit, the user's 2026-12-06)
  const uc = PW.uc || sc;

  // reach (cells), the arc it sees in (radians either side of the way it faces), how close round it
  // it sees whatever the way, and how often (ticks) it looks
  const SIGHT = {
    trooper: { reach: sc(420), arc: 1.3, near: sc(40), every: 10 },
    tank: { reach: sc(1400), arc: 1.4, near: sc(80), every: 12 },   // (900 before the user's 12-19, turn 301: tanks shoot further)
    mech: { reach: sc(700), arc: 1.4, near: sc(60), every: 10 },
    jet: { reach: sc(1400), arc: 0.9, near: sc(120), every: 8 },
    turret: { reach: sc(720), arc: 1.31, near: sc(30), every: 10 },   // (an autocannon on its mount, its sensor head: N103)
  };
  const BORE_SEEN = sc(120);    // cells: a man in a secret dirt tunnel is seen no further off than this
  const REMEMBER = 3 * 60;      // ticks it keeps after an enemy it saw (where it went round a corner)
  const COVER_LOOK = sci(40);   // cells either side a trooper under fire looks for cover to get behind
  const GRENADE_FROM = sc(50), GRENADE_TO = sc(140), GRENADE_EVERY = 300;
  const LOS_STEP = sc(2);       // (the line of sight looked along every LOS_STEP cells)
  const GIVES_AWAY = 120;       // ticks a crouched trooper that fired is seen for
  const stats = { looks: 0, spotted: 0, engaged: 0, grenades: 0, toCover: 0 };

  const opaque = (world, x, y) => {
    if (x < 0 || y < 0 || x >= world.width || y >= world.height) return true;
    const id = world.mat[(y | 0) * world.width + (x | 0)] & ID_MASK;
    return phase[id] >= POWDER && !passable[id] && id !== PW.M.GLASS && id !== PW.M.PLATFORM;
  };
  // (nothing solid on the line from (x0, y0) to (x1, y1): every second cell along it)
  function clearLine(world, x0, y0, x1, y1) {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / LOS_STEP);
    for (let q = 1; q < n; q += 1) if (opaque(world, x0 + (x1 - x0) * q / n, y0 + (y1 - y0) * q / n)) return false;
    return true;
  }

  // ---- What there is --------------------------------------------------------------------------------------
  const LISTS = ['troops', 'tanks', 'mechs', 'jets', 'defence'];
  function* all(world) { for (const k of LISTS) for (const u of world[k] || []) if (!u.dead) yield u; }
  const kindOf = (u) => (u.kind === 'defence' ? (u.type === 'turret' ? 'turret' : 'battery') : u.kind);
  // (a unit's eyes, and the middle of its body - where it is aimed at)
  // (offsets in cells: a trooper's, a tank's, a turret's over k; a mech's over SCALE.mech)
  // (a tank's: its sight and its middle at its real size - the user's, 2026-12-06: 33 high to its roof,
  // 35 before - see PW.tanks)
  const EYE = { man: uc(2), manUp: uc(4), tank: uc(30 * 33 / 35), mech: mc(14), mechLift: mc(30), mechUp: mc(2), turret: sc(4), battery: sc(30) };
  // (a man's middle: 7 crouched (11 before the user's shorter crouch, 2026-12-06) and 17 cells over the ground he stands on at k = 1, a height, over k - less
  // the row his feet are in. Counted from that row, at k = 4 it was most of a cell high, and a man
  // crouched behind a bump as high as him was shot over it)
  // (lying - prone, the user's go 2026-12-06: its middle 4 cells over the ground; its eyes at its head,
  // out along its body the way it faces, 5 over it - a bump that high hides what is beyond from it)
  const MID = { crouched: uc(7) - 1, man: uc(17) - 1, prone: uc(4) - 1, tank: uc(14 * 33 / 35), turret: sc(4), battery: sc(16) };
  const PRONE_EYE = uc(5) - 1, PRONE_HEAD = 0.75;
  function eyes(u) {
    switch (u.kind) {
      case 'trooper':
        if (u.prone) return { x: u.x + u.facing * PW.troops.PRONE_HALF * PRONE_HEAD, y: u.y - PRONE_EYE };
        return { x: u.x + u.facing * EYE.man, y: u.y - (u.crouch ? PW.troops.CROUCH : PW.troops.HEIGHT) + EYE.manUp };
      case 'tank': return { x: u.x, y: u.y - EYE.tank };
      case 'mech': return { x: u.x + u.facing * EYE.mech, y: u.y - (u.lift ?? EYE.mechLift) - EYE.mechUp };   // (its head, forward of its body)
      case 'jet': return { x: u.x, y: u.y };
      // (a turret's: its sensor, on its head - see PW.defence's turrets, which keep it as u.eye)
      default: return u.type === 'turret' && u.eye ? u.eye : { x: u.x, y: u.y - (u.type === 'turret' ? EYE.turret : EYE.battery) };
    }
  }
  function body(u) {
    switch (u.kind) {
      case 'trooper': return { x: u.x, y: u.y - (u.prone ? MID.prone : u.crouch ? MID.crouched : MID.man) };
      case 'tank': return { x: u.x, y: u.y - MID.tank };
      case 'mech': return { x: u.x, y: u.y - (u.lift ?? EYE.mechLift) };
      case 'jet': return { x: u.x, y: u.y };
      default: return u.type === 'turret' && u.pivot ? u.pivot : { x: u.x, y: u.y - (u.type === 'turret' ? MID.turret : MID.battery) };
    }
  }
  const facingOf = (u) => (u.kind === 'defence' ? u.facing : u.facing || 1);
  // Does a see b?
  function sees(world, a, b, ai = true) {
    if (a === b || b.dead || a.dead || !b.side || b.side === a.side) return false;
    const S = SIGHT[kindOf(a)] || SIGHT.trooper, e = eyes(a), p = body(b);
    const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy);
    if (d > S.reach) return false;
    // (the stealth of the crouched and the prone - till it fires, and gives itself away - and of the
    // secret tunnel: against the computer's eyes)
    if (ai && b.kind === 'trooper' && (b.crouch || b.prone) && (world.tick || 0) - (b.firedAt ?? -1e9) > GIVES_AWAY) return false;
    if (b.kind === 'trooper' && d > BORE_SEEN && PW.troops.inBore(world, b)) return false;
    // (in its arc: the way it faces - both ways for one that faces neither - or close round it)
    const f = facingOf(a);
    if (d > S.near && f) {
      const ang = Math.atan2(-dy, dx * f);
      if (Math.abs(ang) > S.arc) return false;
    }
    return clearLine(world, e.x, e.y, p.x, p.y);
  }
  // (the nearest enemy u sees)
  function spot(world, u) {
    let best = null, bd = Infinity;
    for (const b of all(world)) {
      if (!b.side || b.side === u.side || b.kind === 'defence' && u.kind === 'jet') continue;
      const d = Math.hypot(b.x - u.x, b.y - u.y);
      if (d >= bd || !sees(world, u, b)) continue;
      bd = d; best = b;
    }
    stats.looks += 1;
    return best;
  }

  // ---- Orders --------------------------------------------------------------------------------------------
  function order(world, u, o) {
    if (!u || u.dead || !o) return false;
    // (an attack on a core - N145: { type: 'attack', core: { building, x, y } } - is an attack on its place)
    if (o.type === 'attack' && o.core) o = { ...o, x: o.core.x, y: o.core.y };
    u.order = { ...o, at: world.tick || 0 };
    if (u.kind === 'trooper') {
      PW.troops.stopDrill(u);
      // (told to go quietly: crouched all the way, and it fights no one - a man crouched is not
      // seen by the computer's eyes till he fires, and he does not)
      u.sneak = !!o.quiet;
      if (o.type === 'move') return !!PW.troops.goTo(world, u, o.x, o.y, { defer: true });   // (an army ordered at once: see PW.troops' PLAN_TICK_CELLS)
      if (o.type === 'hold') { u.route = null; u.walk = 0; }
      if (o.type === 'attack' && !o.target && Number.isFinite(o.x)) headFor(world, u, o.x, o.y, true);
      return true;
    }
    // (a helicopter - H3: PW.helis carries out its orders, its own besides - land, pickUp, unload)
    if (u.kind === 'heli') return PW.helis ? PW.helis.command(world, u, o) : false;
    if (u.kind === 'tank' && (o.type === 'hold' || o.type === 'auto')) PW.tanks.drive(u, 0);
    if (u.kind === 'mech' && (o.type === 'hold' || o.type === 'auto')) PW.mechs.walk(u, 0);
    // (a mech told to lift a stuck tank of its side - the user's 12-14: see PW.mechs' liftTank. A lift
    // it is on it sees through - till the tank is set down, or it gives up on getting to it - whatever
    // else it is told meanwhile, the computer's way-finding orders among them: see mech below)
    if (u.kind === 'mech' && PW.mechs.liftTank && o.type === 'lift' && o.tank) return PW.mechs.liftTank(world, u, o.tank);
    // (a launcher told to attack a place lays its salvo on it; the batteries fight on their own)
    if (u.kind === 'defence' && u.type === 'launcher' && o.type === 'attack' && PW.defence) {
      const p = o.target && !o.target.dead ? o.target : o;
      if (Number.isFinite(p.x)) { u.aim = { x: p.x, y: Number.isFinite(p.y) ? p.y : world.groundTop[Math.round(p.x)], spread: o.spread ?? 1 }; PW.defence.fire(world, u); }
    }
    return true;
  }
  // A hack, or anything else that puts it out of action a while: it does nothing till then.
  let current = null;
  function disable(u, seconds) {
    if (!u) return false;
    const now = (current && current.tick) || 0;
    u.disabledUntil = Math.max(u.disabledUntil || 0, now + Math.round(seconds * 60));
    if (u.kind === 'tank') { u.drive = 0; u.target = null; }
    if (u.kind === 'trooper') { u.walk = 0; u.route = null; }
    if (u.kind === 'mech') { u.walk = 0; u.burst = 0; }
    if (u.kind === 'defence') u.salvo = 0;
    return true;
  }
  const disabled = (world, u) => (u.disabledUntil || 0) > (world.tick || 0);

  // ---- On its own: the sentry, and carrying out its order -------------------------------------------------
  // (a unit taken in hand - N102: it does only what the person's keys and clicks tell it, no looking
  // about, no firing of its own, its aim where the mouse is)
  const inHand = (u) => (u.kind === 'trooper' && PW.troops && PW.troops.held() === u) || (u.kind === 'tank' && PW.tanks && PW.tanks.held() === u)
    || (u.kind === 'mech' && PW.mechs && PW.mechs.held() === u) || (u.kind === 'jet' && PW.jets && PW.jets.held() === u);
  function think(world, u, dt) {
    const o = u.order;
    if (!o || disabled(world, u) || inHand(u)) return;
    const S = SIGHT[kindOf(u)] || SIGHT.trooper;
    // (a look about it now and then - each in its own tick, so they do not all look at once)
    u.lookIn = (u.lookIn ?? ((u.seed || 0) % S.every)) - 1;
    if (u.lookIn <= 0) {
      u.lookIn = S.every;
      const wanted = o.type === 'attack' && o.target && !o.target.dead ? o.target : null;
      const seen = wanted && sees(world, u, wanted) ? wanted : spot(world, u);
      if (seen) { u.foe = seen; u.foeAt = world.tick || 0; u.foeSeen = { x: seen.x, y: seen.y }; stats.spotted += 1; }
      else if (u.foe && (world.tick || 0) - (u.foeAt || 0) > REMEMBER) u.foe = null;
      u.foeInSight = !!seen;
    }
    if (o.type === 'attack' && o.core && u.kind !== 'jet' && atCore(world, u, o)) return;
    if (u.kind === 'trooper') trooper(world, u, o);
    else if (u.kind === 'tank') tank(world, u, o);
    else if (u.kind === 'mech') mech(world, u, o);
    else if (u.kind === 'jet') jet(world, u, o);
  }
  // ---- An attack on a core (N145, WGM's computer player: its main aim the enemy's main core) -----------------
  // The unit goes in range of the core's place and, stopped there, fires at it while it stands - into
  // the building over it till that is broken open, then at the core itself. An enemy close by it fights
  // first. The core gone - its record dead or lost, no core left round its place (as PW.game's
  // livingCore: the win rule's) - the order is done ({ ...order, done: true } kept as u.orderDone) and
  // it is on its own again. (True while the order has it.)
  const CORE_RANGE = { trooper: sc(300), mech: sc(350), tank: sc(1100) };   // (a tank's 700 before the user's 12-19, turn 301)
  const CORE_RANGE_ELSE = sc(300);
  // (a tank's high point - see atCore: looked over from PERCH_LOOK short of its reach, PERCH_GAIN rows over its
  // own ground at least, a tank's eyes there with a clear line to the mark; reached within PERCH_AT)
  const PERCH_LOOK = sc(300), PERCH_GAIN = sci(12), PERCH_AT = sc(10), PERCH_OFF = sc(60), PERCH_NEAR = sc(200), PERCH_STEP = sci(6);
  const PERCH_FLAT = sci(24), PERCH_TILT = sci(2);   // (columns either side level within PERCH_TILT rows: room for its hull)
  function perchFor(world, u, p, R) {
    const dir = Math.sign(p.x - u.x) || 1, here = world.groundTop[Math.round(u.x)];
    let best = null;
    // (from a little back the way it came on towards the mark, short of it; in its reach of it - see below)
    const from = Math.round(u.x - dir * sc(80)), to = Math.round(p.x - dir * sc(60));
    for (let x = from; dir > 0 ? x <= Math.max(from, to) : x >= Math.min(from, to); x += dir * PERCH_STEP) {
      if (x < 2 || x > world.width - 3) continue;
      const g = world.groundTop[x];
      // (off the mark by PERCH_NEAR at least: a high point by the mark - its town's own street over the vault -
      // is no place to shell it from, the gun never laid so far under the hull)
      if (here - g < PERCH_GAIN || Math.abs(p.x - x) > R || Math.abs(p.x - x) < PERCH_NEAR) continue;
      // (level under its hull there - on a slope the hull's pitch holds the gun off a mark under it)
      let level = true;
      for (let k = -PERCH_FLAT; k <= PERCH_FLAT && level; k += 2) if (Math.abs(world.groundTop[Math.max(0, Math.min(world.width - 1, x + k))] - g) > PERCH_TILT) level = false;
      if (!level) continue;
      if (!PW.tanks.drivable || !PW.tanks.drivable(world, u.x, u.y, Math.sign(x - u.x) || dir, Math.abs(x - u.x), { side: u.side, style: u.style }).ok) continue;
      if (!clearLine(world, x, g - sc(26), p.x, p.y)) continue;
      if (!best || g < best.g) best = { x, g };
    }
    if (best) stats.perched = (stats.perched || 0) + 1;
    return best;
  }
  // ---- DEMOLITION CHARGES (the user's 12-19, order 4: 'ground troops plant demolition charges on enemy cores once no defences remain in
  // that territory') --------------------------------------------------------------------------------------------------------
  // A territory - the city the building is of - has no defences left when none of its side's guns (world.defence) or mounts stand within
  // its edges, nor any of its side's men. A man sent at a sealed core there walks to the deck over it and plants a CHARGE; CHARGE_FUSE s
  // later it goes off - a blast of a grenade's power and more at the vault (the one core rule: it OPENS the core), and CHARGE_SECOND s on
  // a second, smaller burst at the ball itself (open, any hit kills it). One charge a core at a time; a man plants once each CHARGE_EVERY.
  const CHARGE_AT = sc(14), CHARGE_EVERY = 900, CHARGE_FUSE = 600, CHARGE_SECOND = 60;
  const CHARGE_BLAST = [sc(12), 1.2], CHARGE_KILL = [sc(6), 0.9];
  function cityOf(world, b) {
    const eng = world.capitalGrowth, G = PW.game;
    if (!eng || !G || !G.buildingsOf) return null;
    const ids = new Map((world.buildings || []).filter(Boolean).map((q) => [q.id, q]));
    return eng.cities.find((c) => G.buildingsOf(c, ids).includes(b)) || null;
  }
  function defenceless(world, b) {
    const c = cityOf(world, b);
    const side = (c && c.faction) || b.faction || b.side;
    const x0 = c && c.edge ? c.edge.left : b.body.left - sc(400), x1 = c && c.edge ? c.edge.right : b.body.right + sc(400);
    const inside = (x) => x >= x0 && x <= x1;
    for (const d of world.defence || []) if (!d.dead && d.side === side && inside(d.x)) return false;
    for (const mnt of world.mounts || []) if (!mnt.spent && !mnt.dead && (mnt.side || mnt.placedBy) === side && inside(mnt.x)) return false;
    for (const k of ['troops', 'tanks', 'mechs']) for (const q of world[k] || []) if (!q.dead && q.side === side && inside(q.x)) return false;
    return true;
  }
  const chargeAt = (world, core) => (world.charges || []).some((ch) => ch.core === core && !ch.done);
  function plant(world, u, b, core, x, deck) {
    const ch = { core, b, x, y: deck - 1, side: u.side, at: (world.tick || 0) + CHARGE_FUSE, by: u };
    (world.charges || (world.charges = [])).push(ch);
    stats.charges = (stats.charges || 0) + 1;
    return ch;
  }
  function chargesStep(world) {
    const list = world.charges;
    if (!list || !list.length) return;
    const tick = world.tick || 0;
    for (const ch of list) {
      if (ch.done) continue;
      if (!ch.blown && tick >= ch.at) {
        ch.blown = tick;
        PW.explode(world, world.particles, { x: ch.x + 0.5, y: ch.y, radius: CHARGE_BLAST[0], power: CHARGE_BLAST[1] });
        stats.chargesBlown = (stats.chargesBlown || 0) + 1;
      } else if (ch.blown && tick >= ch.blown + CHARGE_SECOND) {
        const k = ch.core;
        if (k && !k.dead && !k.lost) PW.explode(world, world.particles, { x: Math.round(k.x) + 0.5, y: Math.round(k.y), radius: CHARGE_KILL[0], power: CHARGE_KILL[1] });
        ch.done = true;
      }
    }
    world.charges = list.filter((ch) => !ch.done);
  }
  const CORE_CLOSE = sc(160);   // cells: an enemy this near in its sights is fought first
  // (a core's record is the one within CORE_AT_X, CORE_AT_Y of its place; a core cell looked for
  // CORE_LOOK round it - lengths, over k. A gun laid within its error and LAID cells at the target -
  // LAID_NEAR cells off at least - fires)
  const CORE_AT_X = sc(8), CORE_AT_Y = sc(16), CORE_LOOK = sci(4), LAID = sc(6), LAID_NEAR = sc(60);
  const UNLAID = 120;           // ticks in range, loaded, its gun not laid on it, before a tank closes in (its turret's turn and more)
  const SHUT_R = sc(200);       // cells: the range a sealed core's deck is fired on from at most (see atCore)
  // WHERE A BUILDING FALLS FROM (the user's 12-18: units bring buildings DOWN - its supports, its lower
  // storeys): its lowest storey over the ground, on the side the shooter comes from - a row of a storey
  // that has lost its supports gives way, and all over it comes down as one, hinged down to the side that
  // went (pw-structure). supportSpot(b, fromX, r1, r2): { x, y } - r1 across the near side (FALL_SIDE of
  // the body from its edge in), r2 up the storey (FALL_UP of it), both in [0, 1)
  const FALL_SIDE = [0.05, 0.4], FALL_UP = [0.25, 0.75];
  function supportSpot(b, fromX, r1 = 0.5, r2 = 0.5) {
    const L = b.body.left, R = b.body.right, w = Math.max(1, R - L), g = b.ground;
    const up = (b.floors || []).map((f) => f.y).filter((y) => y <= g + 1).sort((p, q) => q - p);
    const floor = up.length ? up[0] : g;
    const ceil = up.length > 1 ? up[1] : Math.max(b.body.top, floor - Math.max(sci(6), (floor - b.body.top) / 3));
    const across = w * (FALL_SIDE[0] + (FALL_SIDE[1] - FALL_SIDE[0]) * r1);
    const x = fromX < (L + R) / 2 ? L + across : R - across;
    return { x, y: floor - Math.max(1, floor - ceil) * (FALL_UP[0] + (FALL_UP[1] - FALL_UP[0]) * r2) };
  }
  // (each unit's own spot on it, kept: from its own number - the units' order taken, det - so a side's
  // fire spreads over the near side's supports, and each man's stays on his)
  let spotSeq = 0;
  const spotOf = (u, b) => {
    if (u.spotSeed === undefined) u.spotSeed = spotSeq++;
    const h = PW.hash3(u.spotSeed, b.id | 0, 7);
    return supportSpot(b, u.x, (h & 255) / 256, (h >> 8 & 255) / 256);
  };
  // A trooper's way to a place a long way off - a core, a foe across the world - is looked for a stage
  // at a time: the way to a place STAGE cells on towards it, on the ground's top there, looked for as
  // the last is walked (the search's box spans the whole way: across the world, it was millions of
  // cells a look). Each trooper looks on a tick of its own, once in 60, and, no way found, WAIT ticks
  // on (now: told to, looked for at once).
  const STAGE = sc(600), WAIT = 240;
  let phases = 0;
  function headFor(world, t, x, y, now = false) {
    const tick = world.tick || 0;
    if (t.planPhase === undefined) t.planPhase = (phases++ * 13) % 60;
    if (!now && ((tick + t.planPhase) % 60 !== 0 || t.planWait > tick)) return;
    const ahead = Math.abs(x - t.x) > STAGE;
    const sx = ahead ? Math.max(1, Math.min(world.width - 2, Math.round(t.x + Math.sign(x - t.x) * STAGE))) : x;
    if (!PW.troops.goTo(world, t, sx, ahead ? world.groundTop[sx] : y, now ? { defer: true } : undefined)) t.planWait = tick + WAIT;
  }
  // (the core's own record: the one in its column - a core moves only up and down, rising over its ruin
  // and going home again (pw-cores) - the nearest in row of those; the order's place is kept on it, so
  // the hunt follows a risen core (the user's 12-19, turn 304). Matched within CORE_AT_Y of the place the
  // order was given at, a core risen past it read 'gone' and the order was done before a round)
  function recOf(world, core) {
    const b = core.building && typeof core.building === 'object' ? core.building : (world.buildings || [])[(core.building | 0) - 1];
    const x = Math.round(core.x), y = Math.round(core.y);
    let rec = null;
    for (const c of (b && b.cores) || []) {
      if (Math.abs(c.x - x) > CORE_AT_X) continue;
      if (!rec || Math.abs(c.x - x) < Math.abs(rec.x - x) || (Math.abs(c.x - x) === Math.abs(rec.x - x) && Math.abs(c.y - y) < Math.abs(rec.y - y))) rec = c;
    }
    if (rec && !rec.dead && !rec.lost) { core.x = rec.x; core.y = rec.y; }
    return { b, rec };
  }
  function coreGone(world, core) {
    const { b, rec } = recOf(world, core);
    const x = Math.round(core.x), y = Math.round(core.y);
    if (rec && (rec.dead || rec.lost)) return true;
    // (the layers are the game: a living core's cells sit in ITS BUILDING'S GRID, and a freed
    // ball stands in the middle - read both, as livingCore does; the middle-only read called
    // every layered core 'gone' and the attack order completed before a single round)
    const g = b && PW.gridOf ? PW.gridOf(world, b) : world;
    for (let dy = -CORE_LOOK; dy <= CORE_LOOK; dy += 1) for (let dx = -CORE_LOOK; dx <= CORE_LOOK; dx += 1) {
      if ((PW.get(g, x + dx, y + dy) & ID_MASK) === PW.M.CORE) return false;
      if (g !== world && (PW.get(world, x + dx, y + dy) & ID_MASK) === PW.M.CORE) return false;
    }
    return true;
  }
  function atCore(world, u, o) {
    if (coreGone(world, o.core)) {
      u.orderDone = { ...o, done: true, doneAt: world.tick || 0 };
      u.order = { type: 'auto', at: world.tick || 0 };
      if (u.kind === 'tank') PW.tanks.drive(u, 0);
      if (u.kind === 'mech') PW.mechs.walk(u, 0);
      stats.coresDown = (stats.coresDown || 0) + 1;
      return true;
    }
    const f = u.foe;
    if (u.foeInSight && f && !f.dead && Math.hypot(f.x - u.x, f.y - u.y) < CORE_CLOSE) return false;
    // (what it fires at: the core once it lies open - its building ruined or laid open, or its own vault
    // breached - and while it is sealed, the street's deck right over its vault: a round there chips
    // the vault as one into it does, 3-4 through its foundation open it (the user's 12-14 ruling B,
    // pw-shots). Fired at the building over it, low on it, the rounds took its wall and never the vault:
    // s3 to minute 31 with the levy and the cap, the right's men on the left's capital at 6837 - 0
    // chips, no core down - PS's siege trace, 12-17. Closer for it, SHUT_R: the round comes down
    // steeper on to the deck, on the vault's few columns)
    const { b, rec } = recOf(world, o.core);
    const cx = Math.round(o.core.x);
    const shut = b && b.body && !b.coresOpen && !(rec && rec.breach);
    // (the building over it standing: it is BROUGHT DOWN - every kind fires on its supports, its lowest
    // storey on the near side - the user's 12-18; down, its core is gone after through the ruin)
    // (a base's MAIN core - the orb in its bunker's pit, the street's deck over it - is not brought down
    // first: the bunker stands open over its pit, and rounds on the deck over the pit open it and, open,
    // kill it - pw-shots' one core rule, the user's 12-19 test goal: the enemy's main bunker core)
    const main = !!(rec && PW.shots.isMain && PW.shots.isMain(rec));
    const standing = shut && !b.ruined && !main;
    const deck = cx > 0 && cx < world.width ? world.groundTop[cx] + 1 : b ? b.ground : o.core.y;
    // (a TANK's gun lays no lower than GUN_DOWN under its hull's line - the deck by the vault it could not
    // take from close by, and fired none: WGM's s11 pw-tank, batch9's gate - so a tank shells a ruin's
    // sealed core at the core itself, from its own range: its shell's burst breaks the vault open)
    const deckAim = (shut || main) && !standing && u.kind !== 'tank';
    const p = standing ? spotOf(u, b) : deckAim ? { x: o.core.x, y: Math.min(deck, o.core.y) } : { x: o.core.x, y: o.core.y };
    const e = eyes(u), dx = p.x - e.x, R = deckAim ? Math.min(SHUT_R, CORE_RANGE[u.kind] || CORE_RANGE_ELSE) : CORE_RANGE[u.kind] || CORE_RANGE_ELSE;
    const far = Math.abs(dx) > R || Math.hypot(dx, p.y - e.y) > R * 1.4;
    if (u.kind === 'trooper') {
      const U = PW.troops;
      // (DEMOLITION - the user's 12-19, order 4: a sealed core of a territory with no defences left - no gun, mount or own man of its
      // side standing in it - is not shot at: the man walks up to the deck over it and plants a CHARGE there; see charges)
      if ((shut || (main && !(rec && rec.breach))) && b && defenceless(world, b)) {
        const dxc = o.core.x - u.x;
        if (Math.abs(dxc) > CHARGE_AT) { if (!u.route) headFor(world, u, o.core.x, deck - 1); return true; }
        u.walk = 0; u.route = null;
        if (!chargeAt(world, rec || o.core) && (world.tick || 0) >= (u.chargeAt || 0)) {
          plant(world, u, b, rec || o.core, Math.round(o.core.x), deck);
          u.chargeAt = (world.tick || 0) + CHARGE_EVERY;
        }
        return true;
      }
      if (far) { if (!u.route) headFor(world, u, p.x, p.y); return true; }
      u.walk = 0; u.route = null;
      u.aim = { x: p.x, y: p.y };
      if (u.slot !== 'rifle') u.slot = 'rifle';
      if (U.fire(world, u)) stats.atCore = (stats.atCore || 0) + 1;
      return true;
    }
    if (u.kind === 'tank') {
      const T = PW.tanks;
      // (HIGH GROUND - the user's 12-19, turn 301: a tank parks on a high point in its reach of the mark, the
      // line to it clear, to shell it from as far as it reaches: looked for once as it comes within
      // PERCH_LOOK of its reach - the highest column, PERCH_GAIN over where it is, between it and its reach's
      // end - and driven to; there, it fires)
      if (u.perch && u.perch.for !== o.core) u.perch = null;
      if (!u.perch && Math.abs(dx) < R + PERCH_LOOK) u.perch = Object.assign(perchFor(world, u, p, R) || { none: true }, { for: o.core });
      if (u.perch && !u.perch.none) {
        const px = u.perch.x - u.x;
        // (there once, it stays: a hull's braking leaves it a few cells off, and it is not driven to and fro
        // about the point - only knocked well off it, it goes back)
        if (Math.abs(px) <= PERCH_AT) u.perch.there = true;
        if (Math.abs(px) > (u.perch.there ? PERCH_OFF : PERCH_AT)) { u.perch.there = false; u.unlaid = 0; T.drive(u, Math.sign(px)); return true; }
      } else if (far) { u.unlaid = 0; T.drive(u, Math.sign(dx) || 1); return true; }
      T.aimAt(u, p.x, p.y);
      if (u.reload > 0) { T.drive(u, 0); return true; }
      const m = T.muzzle(u), want = Math.atan2(p.y - m.y, p.x - m.x), have = Math.atan2(m.dy, m.dx);
      let dd = Math.abs(want - have);
      if (dd > Math.PI) dd = 2 * Math.PI - dd;
      if (dd < 0.04 + LAID / Math.max(LAID_NEAR, Math.hypot(p.x - m.x, p.y - m.y))) {
        u.unlaid = 0;
        T.drive(u, 0);
        if (T.fire(world, u)) stats.atCore = (stats.atCore || 0) + 1;
        return true;
      }
      // (its gun not to be laid on it from here, UNLAID on - more under it than the gun dips below the
      // hull's line: the tank on a hill over the town, item 10's lower buildings, seed 7's farm 38 rows
      // under it 281 cells off - it closes in, down to it, till it is)
      u.unlaid = (u.unlaid || 0) + 1;
      // (a high point it cannot lay from given up - it closes in as before, not back and forth to it)
      if (u.unlaid > UNLAID && u.perch && !u.perch.none) u.perch = { none: true, for: o.core };
      T.drive(u, u.unlaid > UNLAID ? (Math.sign(dx) || 1) : 0);
      return true;
    }
    if (u.kind === 'mech') {
      const X = PW.mechs;
      if (far) { mech(world, u, { type: 'move', x: p.x }); if (u.order && u.order.type === 'hold') u.order = o; return true; }
      X.walk(u, 0);
      u.aim = { x: p.x, y: p.y };
      if (u.burst === 0 && (world.tick % 45) === 0 && X.fire(world, u)) stats.atCore = (stats.atCore || 0) + 1;
      return true;
    }
    return false;
  }
  // (lengths and speeds at the scale, over k: a guard this far off its post goes back; a grenade at
  // one no more than THROW_RISE above or below, aimed THROW_UP over where it was; cover's far side
  // COVER_PAST past the man's half, reached within COVER_THERE; a tank or a mech there within
  // THERE - a mech finds its own way there: see PW.mechs' steer)
  const OFF_POST = sc(30), THROW_RISE = sc(40), THROW_UP = sc(4), COVER_STEP = sci(2), COVER_PAST = uc(4), COVER_THERE = sc(2);
  const THERE = sc(20), STRIKE_MOVED = sc(4);
  // (prone - the user's go, 2026-12-06: under rifle fire in the open - its foe PRONE_FROM off or more, no
  // cover near, no tank within TANK_NEAR, not where a building may come down, its foe in its arc lying -
  // it gets down on the ground rather than crouching; a tank coming near, or its foe out of its arc, it
  // gets up to its knee; its fight over, PRONE_HOLD after it was last hit, to its feet)
  const PRONE_FROM = sc(200), TANK_NEAR = sc(300), PRONE_HOLD = 300;
  const tankNear = (world, t) => (world.tanks || []).some((k) => !k.dead && Math.abs(k.x - t.x) < TANK_NEAR && Math.abs(k.y - t.y) < sc(60));
  function proneOk(world, t, f) {
    if (t.hurtBy !== 'bullet' || Math.hypot(f.x - t.x, f.y - t.y) < PRONE_FROM || tankNear(world, t)) return false;
    const now = world.tick || 0;
    for (const z of world.fallZones || []) if (z.until >= now && t.x >= z.x0 && t.x <= z.x1 && t.y >= z.y0 && t.y <= z.y1) return false;
    const p = body(f);
    return PW.troops.inArc({ ...t, prone: true, facing: Math.sign(p.x - t.x) || t.facing }, p.x, p.y);
  }
  function trooper(world, t, o) {
    const U = PW.troops, f = t.foe;
    if (t.sneak) { if (!t.crouch && !t.prone && !t.swim && !(t.deep > U.KNEE_DEEP)) t.crouch = U.clear(world, t.x, t.y, U.CROUCH); return; }
    // (a guard keeps to its post: thrown off it, it goes back)
    if (t.unit === 'guard' && t.post && !t.route && !f && Math.abs(t.x - t.post.x) > OFF_POST && (world.tick % 120) === 0) U.goTo(world, t, t.post.x, t.post.y);
    if (o.type === 'attack' && o.target && !o.target.dead && !t.foeInSight && !t.route) headFor(world, t, o.target.x, o.target.y);
    if (t.toCover && !t.route) t.toCover = false;
    if (!f || f.dead) {
      t.foe = null;
      if (t.prone && !t.route && (world.tick || 0) - (t.hitAt ?? -1e9) > PRONE_HOLD) U.getUp(world, t, 'stand');
      return;
    }
    if (t.foeInSight) {
      // (it stops to fire - and, under fire, gets down; behind cover if there is some near, lying in
      // the open)
      if (o.type !== 'move' && !t.toCover) { t.walk = 0; t.route = null; }
      const under = (world.tick || 0) - (t.hitAt ?? -1e9) < 120;
      const p = body(f);
      if (t.prone && !(t.proneT > 0) && (tankNear(world, t) || !U.inArc({ ...t, facing: Math.sign(p.x - t.x) || t.facing }, p.x, p.y))) U.getUp(world, t, 'crouch');
      if (under && !t.crouch && !t.prone && !(t.proneT > 0) && !t.route) {
        if (!coverNear(world, t, f) && !(proneOk(world, t, f) && U.lieDown(world, t))) t.crouch = U.clear(world, t.x, t.y, U.CROUCH);
      }
      t.aim = { x: p.x, y: p.y };
      if (t.slot !== 'rifle') t.slot = 'rifle';
      if (!t.toCover && U.fire(world, t)) stats.engaged += 1;
    } else if (t.grenades > 0 && t.foeSeen && (world.tick || 0) - (t.foeAt || 0) < REMEMBER && !t.route) {
      // (seen a moment ago, gone round a corner or down behind something: a grenade after it)
      const d = Math.abs(t.foeSeen.x - t.x), ready = (world.tick || 0) - (t.threwAt ?? -1e9) > GRENADE_EVERY;
      // (INDOORS a grenade bounces off the room's walls and kills at close quarters - its own
      // thrower first, the lift-breach lab's lesson. Inside, the AI keeps half again the arm.)
      const from = t.inside ? GRENADE_FROM * 1.5 : GRENADE_FROM;
      if (ready && d > from && d < GRENADE_TO && Math.abs(t.foeSeen.y - t.y) < THROW_RISE) {
        t.aim = { x: t.foeSeen.x, y: t.foeSeen.y - THROW_UP };
        if (U.throwGrenade(world, t)) { t.threwAt = world.tick || 0; stats.grenades += 1; }
      }
    }
  }
  // (cover near it, between it and the threat: a bump of sandbags, rocks, a crate - get behind it,
  // crouched; true when it is on its way)
  function coverNear(world, t, f) {
    const dir = Math.sign(f.x - t.x) || 1, U = PW.troops;
    for (let d = 0; d <= COVER_LOOK; d += COVER_STEP) for (const s of [1, -1]) {
      const x = Math.round(t.x + s * d), y = t.y;
      const id = world.mat[y * world.width + x] & ID_MASK;
      if (!(id === PW.M.COVER_SAND || id === PW.M.COVER_ROCK || id === PW.M.COVER_WOOD || id === PW.M.COVER_METAL)) continue;
      // (stand on its far side from the threat)
      const at = x - dir * (U.HALF + COVER_PAST);
      if (Math.abs(at - t.x) < COVER_THERE) { t.crouch = true; return true; }
      if (U.goTo(world, t, at, y)) { t.crouch = true; t.toCover = true; stats.toCover += 1; return true; }
    }
    return false;
  }
  function tank(world, t, o) {
    const T = PW.tanks, f = t.foe;
    // (SHELL - the centre mountain S2's, board/CENTRE-FORT-S2-FIX-PLAN-ps.md, the Checklist's go 12-22: it holds where it stands, lays its
    // gun on the point and fires when laid and loaded - a blockhouse shelled from a firing spot below it. An 'attack' on a point drives at
    // it and fires only at a foe in sight: from the spot no man of the garrison was in sight on WGM's cut, and no round left the gun)
    if (o.type === 'shell' && Number.isFinite(o.x) && Number.isFinite(o.y)) {
      T.drive(t, 0);
      T.aimAt(t, o.x, o.y);
      if (t.reload > 0) return;
      const m = T.muzzle(t), want = Math.atan2(o.y - m.y, o.x - m.x), have = Math.atan2(m.dy, m.dx);
      let dd = Math.abs(want - have);
      if (dd > Math.PI) dd = 2 * Math.PI - dd;
      if (dd < 0.04 + LAID / Math.max(LAID_NEAR, Math.hypot(o.x - m.x, o.y - m.y)) && T.fire(world, t)) stats.shelled = (stats.shelled || 0) + 1;
      return;
    }
    if (o.type === 'move' || (o.type === 'attack' && !t.foeInSight)) {
      const gx = o.type === 'attack' && o.target && !o.target.dead ? o.target.x : o.x;
      const dir = Number.isFinite(gx) ? (Math.abs(gx - t.x) < THERE ? 0 : Math.sign(gx - t.x)) : 0;
      // (its group's men well behind it: it waits for them - N142; half as far ahead, it keeps to their
      // walk and a tenth over, leading them, not off to the lag and stood there - the user's, 2026-12-07,
      // with the tanks half again as quick as the men. And one of its men just ahead of it, in its way:
      // it keeps to that pace going by him, never runs him down at its own - quicker since 2026-12-07,
      // a group's tanks caught a man up 28 cells/s over his walk, and debris they were shoving along
      // killed him, ?scale=1 seed 3, pw-group-advance)
      if (Number.isFinite(gx)) {
        const waits = waitsForGroup(world, t, dir);
        T.drive(t, waits ? 0 : dir, !waits && ((t.groupLag || 0) > GROUP_LAG / 2 || t.groupNear) ? GROUP_PACE * PW.troops.WALK / T.VMAX : 1);
      }
      if (o.type === 'move' && Math.abs(gx - t.x) < THERE) t.order = { type: 'hold', at: world.tick || 0 };
    }
    if (!f || f.dead || !t.foeInSight) { if (!f || f.dead) t.foe = null; return; }
    if (o.type === 'attack') T.drive(t, 0);
    const p = body(f);
    T.aimAt(t, p.x, p.y);
    // (it fires once its gun is laid on it)
    if (t.reload > 0) return;
    const m = T.muzzle(t), want = Math.atan2(p.y - m.y, p.x - m.x), have = Math.atan2(m.dy, m.dx);
    let dd = Math.abs(want - have);
    if (dd > Math.PI) dd = 2 * Math.PI - dd;
    if (dd < 0.04 + LAID / Math.max(LAID_NEAR, Math.hypot(p.x - m.x, p.y - m.y)) && T.fire(world, t)) stats.engaged += 1;
  }
  function mech(world, m, o) {
    const X = PW.mechs, f = m.foe;
    // (fighting: a foe in sight, or one it saw a moment ago - out of its sight as it went round it -
    // it goes round, never still: see PW.mechs' circle. Not a jet's: that it shoots at where it stands)
    const fighting = f && !f.dead && f.kind !== 'jet' && o.type !== 'hold' && o.type !== 'move';
    // (lifting a stuck tank of its side - the user's 12-14 - or, free of a fight on its own, looking for
    // one to lift: see PW.mechs. Its guns fire at what it sees all the while)
    // (and on its way on its own - the match's advance gives it its legs as moves: a mech of the computer's
    // advancing looked for no tank to lift, and held tanks stood all match, 27 of 29 at minute 20, s7 at
    // d3d78c9; a move a player gave it it keeps to)
    const ownWay = o.type === 'move' && !!(m.game && m.game.order && m.game.order.type === 'auto');
    if (X.seekLift && (m.liftJob || (!fighting && o.type !== 'hold' && (o.type !== 'move' || ownWay) && X.seekLift(world, m)))) {
      if (m.foeInSight && f && !f.dead) m.aim = body(f);
      return;
    }
    if (o.type === 'move' || (o.type === 'attack' && !fighting)) {
      const tgt = o.type === 'attack' && o.target && !o.target.dead ? o.target : null;
      const gx = tgt ? tgt.x : o.x, gy = tgt ? tgt.y : o.y;
      if (Number.isFinite(gx)) {
        // (there once on its feet there - not as it flies over it, gliding on past)
        const dir = Math.abs(gx - m.x) < THERE && m.onGround ? 0 : Math.sign(gx - m.x);
        // (its group's men well behind it: it waits for them - N142)
        const waits = waitsForGroup(world, m, dir);
        // (on its way: its own way found over the ground, over, under or round what is in it, and
        // found again as the ground changes - the user's, 2026-12-06; see PW.mechs' steer)
        if (!dir || waits) X.walk(m, 0);
        else X.steer(world, m, gx, Number.isFinite(gy) ? gy : world.groundTop[Math.max(0, Math.min(world.width - 1, Math.round(gx)))]);
        if (o.type === 'move' && !dir) m.order = { type: 'hold', at: world.tick || 0 };
      }
    } else if (fighting) X.circle(world, m, f);
    if (!f || f.dead || !m.foeInSight) { if (!f || f.dead) m.foe = null; return; }
    const p = body(f);
    m.aim = { x: p.x, y: p.y };
    if (m.burst === 0 && (world.tick % 45) === 0 && X.fire(world, m)) stats.engaged += 1;
    // (a missile at armour)
    if ((f.kind === 'tank' || f.kind === 'mech') && m.missiles > 0 && (world.tick % 240) === 0) X.launch(world, m);
  }
  // (N126, the user's: a drone has no guns. Sent to attack - a unit, a building's spot, a place - it
  // dives into it, its warhead going off there; told to move, it circles over the place; to hold,
  // over where it is; left to itself, it roams)
  function jet(world, j, o) {
    const J = PW.jets;
    if (j.down || j.pod || j.boost > 0) return;
    if (o.type === 'attack') {
      const p = o.target && !o.target.dead ? body(o.target)
        : Number.isFinite(o.x) ? { x: o.x, y: Number.isFinite(o.y) ? o.y : world.groundTop[Math.max(0, Math.min(world.width - 1, Math.round(o.x)))] } : null;
      if (p && (!j.strike || Math.hypot(j.strike.x - p.x, j.strike.y - p.y) > STRIKE_MOVED)) J.strike(world, j, p);
      return;
    }
    if (o.type === 'move' && Number.isFinite(o.x)) { if (!j.loiter || j.loiter.x !== o.x) J.loiter(world, j, { x: o.x }); return; }
    if (o.type === 'hold') { if (!j.loiter) J.loiter(world, j, { x: j.x }); return; }
    if (j.loiter) J.loiter(world, j, null);
  }
  function step(world, dt) {
    current = world;
    chargesStep(world);
    for (const k of ['troops', 'tanks', 'mechs', 'jets']) for (const u of world[k] || []) if (!u.dead && u.order) think(world, u, dt);
  }

  // ---- Where a unit comes up (N131, the user's rule: troopers, mechs and tanks come up only at a
  // military building's core spawner - WGM's N130 gives its point; drones alone are launched, from a
  // missile launcher, N126) ---------------------------------------------------------------------------
  // The nearest place to (x, y) - the core spawner's way out: its hall's floor, a pad, a room cut in
  // the rock round a base's core - where a unit of `kind` stands: ground under it that bears it - no
  // further below (x, y) than DROP_TO, nor further over it than a step - room over it for its height,
  // its body's width clear, and for a tank the ground under its tracks no steeper than
  // PW.tanks.MAX_SLOPE. Looked for column by column out to REACH either side, the nearest first; null
  // where there is none (the deploy is then refused) - never the ground's top in that column, the
  // rock over a base cut into it. { x, y } as that kind's create takes them: a tank's y the top row
  // of what bears it, a man's, a mech's or a drone's the row its feet are in.
  // (at the scale: whole cells, a man's, a tank's, a drone's over k, a mech's over SCALE.mech; the
  // reach, the drop, and the strides the ground is looked at by, over k)
  const SPAWN = {
    trooper: { half: sci(3), height: sci(25), step: sci(9) },
    mech: { half: mci(15), height: mci(60), step: mci(22) },
    tank: { half: sci(56), height: sci(36), step: sci(15) },
    jet: { half: sci(12), height: sci(20), step: sci(9) },
  };
  const SPAWN_REACH = sci(60), DROP_TO = sci(40), SPAWN_STEP = sci(2), CLEAR_HALF = sci(6), TRACK_STEP = sci(4), ROOM_STEP = sci(3), EDGE = sci(2);
  function spawnPoint(world, kind, x, y) {
    const K = { ...(SPAWN[kind] || SPAWN.trooper) }, W = world.width, H = world.height;
    const blocks = (xx, yy) => xx < 0 || yy < 0 || xx >= W || yy >= H || (phase[world.mat[yy * W + xx] & ID_MASK] >= POWDER && !passable[world.mat[yy * W + xx] & ID_MASK]);
    if (kind === 'mech' && PW.mechs) { K.half = PW.mechs.HALF; K.height = PW.mechs.HEIGHT; K.step = PW.mechs.STEP_UP; }
    if (kind === 'tank' && PW.tanks) K.step = PW.tanks.STEP;
    // (the top of what bears a body in column cx near row y: the ground the point is in, if no more
    // than a step deep in it, or the first under it within DROP_TO)
    const floorAt = (cx, from) => {
      let yy = Math.round(from);
      if (blocks(cx, yy)) { let up = 0; while (up <= K.step && blocks(cx, yy - 1)) { yy -= 1; up += 1; } return up > K.step ? -1 : yy; }
      for (let d = 0; d <= DROP_TO; d += 1) if (blocks(cx, yy + d + 1)) return yy + d + 1;
      return -1;
    };
    const fits = (cx, f) => {
      // (room for its height over it, its width clear)
      for (let yy = f - K.height; yy < f; yy += 1) for (let xx = cx - Math.min(K.half, CLEAR_HALF); xx <= cx + Math.min(K.half, CLEAR_HALF); xx += 1) if (blocks(xx, yy)) return false;
      if (kind !== 'tank') { for (let xx = cx - K.half; xx <= cx + K.half; xx += 1) if (floorAt(xx, f - 1) < 0) return false; return true; }
      // (a tank: the ground under its tracks, end to end, bearing it - no steeper than it climbs, no
      // gap it would tip into)
      const tanMax = Math.tan((PW.tanks ? PW.tanks.MAX_SLOPE : 43) * Math.PI / 180);
      let lo = f, hi = f;
      for (let u = -K.half; u <= K.half; u += TRACK_STEP) {
        const g = floorAt(cx + u, f - 1);
        if (g < 0) return false;
        lo = Math.min(lo, g); hi = Math.max(hi, g);
        for (let yy = g - K.height; yy < g; yy += ROOM_STEP) if (blocks(cx + u, yy)) return false;
      }
      return (hi - lo) <= K.step || (hi - lo) / (2 * K.half) <= tanMax;
    };
    for (let d = 0; d <= SPAWN_REACH; d += SPAWN_STEP) for (const s of d ? [-1, 1] : [1]) {
      const cx = Math.round(x) + s * d;
      if (cx < K.half + EDGE || cx > W - K.half - EDGE - 1) continue;
      const f = floorAt(cx, y);
      if (f < 0 || !fits(cx, f)) continue;
      return { x: cx, y: kind === 'tank' ? f : f - 1 };
    }
    return null;
  }

  // ---- A group come up together (N142, the user's: troops deployed in groups that spawn at once -
  // 3 troops; 5 troops and a tank; 6 troops and 2 tanks; 1-2 mechs) ----------------------------------------
  // Where each of a group comes up round (x, y), a core spawner's point: each at its own spawnPoint,
  // the biggest first, none overlapping another - [{ kind, x, y }] in the order given, or null where
  // one of them has no room. (The game makes them, and marks each with the group's key: u.group.)
  const GROUP_GAP = sci(10);    // cells between two of a group, side by side
  const GROUP_ROWS = sc(40);    // (one this much higher or lower stands clear of it, on another floor)
  const halfOf = (kind) => (kind === 'tank' ? SPAWN.tank.half : kind === 'mech' ? (PW.mechs ? PW.mechs.HALF : SPAWN.mech.half) : SPAWN.trooper.half);
  function spawnGroup(world, side, kinds, x, y, dir = side === 'right' ? -1 : 1) {
    const order = kinds.map((kind, k) => ({ kind, k })).sort((a, b) => halfOf(b.kind) - halfOf(a.kind));
    const placed = [], out = new Array(kinds.length);
    for (const { kind, k } of order) {
      const h = halfOf(kind);
      let got = null;
      // (out from the point the way the group goes, a body's width at a time - behind it only where
      // there is no room ahead: a group of eight stood its last men behind its hangar's back wall,
      // in a pocket with no way out, and its tanks waited for them for ever)
      for (let n = 0; n < 48 && !got; n += 1) {
        const off = (n < 24 ? n : 23 - n) * dir * (2 * h + GROUP_GAP);
        const p = spawnPoint(world, kind, x + off, y);
        if (p && placed.every((q) => Math.abs(q.x - p.x) >= h + q.h + GROUP_GAP || Math.abs(q.y - p.y) > GROUP_ROWS)) got = p;
      }
      if (!got) return null;
      placed.push({ x: got.x, y: got.y, h });
      out[k] = { kind, x: got.x, y: got.y };
    }
    return out;
  }
  // (a group on the move keeps together: its tank or mech waits while its men are more than
  // GROUP_LAG behind it the way it goes, till they are within GROUP_CLOSE - but not for a man who has
  // not got on for GROUP_STUCK ticks: one who cannot come holds the whole group, and those behind it)
  const GROUP_LAG = sc(300), GROUP_CLOSE = sc(150), GROUP_STUCK = 600, GOT_ON = sc(8);   // (lengths over k; ticks)
  const GROUP_PACE = 1.1;       // (of its men's walk, a group's tank half its lag ahead of them keeps to - see tank)
  const GROUP_NEAR = sc(120);   // (a man of its group this far ahead of it, about its level, is in its way - see tank)
  let groupsAt = -1, groups = new Map();
  function groupOf(world, u) {
    if (!u.group) return null;
    if (groupsAt !== (world.tick || 0)) {
      groupsAt = world.tick || 0; groups = new Map();
      for (const list of [world.troops, world.tanks, world.mechs]) for (const v of list || []) if (v.group && !v.dead) { const g = groups.get(v.group); if (g) g.push(v); else groups.set(v.group, [v]); }
    }
    return groups.get(u.group) || null;
  }
  function waitsForGroup(world, u, dir) {
    const g = groupOf(world, u);
    // (its side PUSHING on the seat - pw-ai's WIN_PUSH: the enemy's army gone or small - it drives at its own speed, no waiting for its men)
    if (!g || !dir || u.pushing) return false;
    let lag = 0, near = false;
    const now = world.tick || 0;
    for (const v of g) {
      if (v === u || v.kind !== 'trooper') continue;
      // (one of its men just ahead of it, in its way: see tank)
      const on = (v.x - u.x) * dir;
      if (on >= 0 && on <= GROUP_NEAR && Math.abs(v.y - u.y) < GROUP_NEAR / 2) near = true;
      // (where each man last got on from, and when)
      if (!v.groupMoved || Math.abs(v.x - v.groupMoved.x) > GOT_ON) v.groupMoved = { x: v.x, at: now };
      if (now - v.groupMoved.at > GROUP_STUCK) continue;
      lag = Math.max(lag, (u.x - v.x) * dir);
    }
    if (lag > GROUP_LAG) u.waiting = true; else if (lag < GROUP_CLOSE) u.waiting = false;
    u.groupLag = lag; u.groupNear = near;
    return !!u.waiting;
  }

  PW.units = { all, order, disable, disabled, sees, spot, supportSpot, perchFor, CORE_RANGE, step, eyes, body, stats, SIGHT, BORE_SEEN, spawnPoint, SPAWN, spawnGroup };
})();
