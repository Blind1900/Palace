'use strict';
// HELICOPTERS, stage H1 - the flight (the user's 12-21: helicopters drop troops by rope, carry five, fire from above, close
// rockets, flares, realistic wind; board/HELICOPTERS-PLAN-ps.md, approved with every recommendation: real ratio, stages H1-H5).
// H1 is the machine in the air: a utility helicopter after the UH-60 - 19.8 m long, a 16.4 m rotor, 5.1 m tall - at the unit scale
// against the 25-cell trooper, side on. It flies as a real one does: its ROTOR's thrust along its mast, the mast tilted by the
// cyclic (TILT_MAX either way - tilting it is how it goes sideways), the collective setting how hard the rotor pulls; gravity; drag
// on its speed THROUGH THE AIR - so the wind (the weather's, stronger with height, and every blast's gust: pw-air) carries it until
// its pilot leans into it; and the ground's cushion under a low rotor (GROUND_EFFECT). Its PILOT holds a point or flies to one at a
// height over the ground ahead, its hands a moment behind what it sees (PILOT_LAG): a gust tosses it before it is caught. Its
// rotor's downwash blows what lies loose under it. A rotor or a hull that meets the ground hard is a crash; shot to nothing it goes
// down spinning and burning and blows up where it falls. Behind PW.HELIS (off till H3 brings it into the game); the lab and the
// suite make them by hand. Kept as PW.helis, the list world.helis. Our own code throughout.
(function () {
  const PW = window.PW;
  const { ID_MASK } = PW;
  // (on with H3 - the user's 12-22 answer 4: bought as an offer, the player's side only till H5)
  if (PW.HELIS === undefined) PW.HELIS = true;
  const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
  // (its body over the unit scale, as the troopers' and the drone's: PW.SCALE.unit; its speeds and heights the world's)
  const KU = K * ((PW.SCALE && PW.SCALE.unit) || 1), uc = (n) => n / KU;
  // ---- The machine, real ratio (the trooper 1.8 m = 25 design cells: 13.9 cells a metre at k = 1) ----
  const LENGTH = uc(275), ROTOR = uc(228), TALL = uc(71);   // 19.8 m nose to tail, the rotor's 16.4 m, 5.1 m to the hub
  const HUB_UP = uc(64);        // design cells from its skids to the rotor's hub
  // ---- Its flight ----
  const G = () => PW.GRAVITY || sc(260);
  const TMAX = 1.7;             // its rotor's pull at full collective, times its weight
  const TILT_MAX = 25 * Math.PI / 180, TILT_RATE = 1.4;   // rad its mast leans at most; rad/s it leans
  const COLL_RATE = 1.6;        // its collective's change a second, in weights
  const CRUISE = sc(170);       // cells/s at full lean in still air (its drag set by it: a lean's pull balances the drag there)
  const DRAG = G() * Math.tan(TILT_MAX) / (CRUISE * CRUISE);
  const GROUND_EFFECT = 0.1;    // its pull's gain with its rotor on the ground, falling to none a rotor's width up
  const PILOT_LAG = 0.5;        // s its pilot's hands are behind what it does
  const CRUISE_H = sc(220), LOOK = sc(900);   // cells it keeps over the highest ground ahead, and how far ahead it looks
  const ARRIVE = sc(30);        // cells from its mark it is there
  const CRASH_V = sc(60);       // cells/s into the ground that wrecks it
  const HP = 300;
  const DAMAGE = { bullet: 2, cannon: 25, he: 120, ap: 120, missile: 300, rocket: 150, interceptor: 120, patriot: 300, lrm: 400, hrocket: 100 };
  const WRECKED = { radius: sc(18), power: 1.2, ignite: 0.5 };
  const stats = { created: 0, crashed: 0, shotDown: 0, downwash: 0, roped: 0, ropeDrops: 0, nanReset: 0, markLost: 0 };
  // ---- H2: the cabin and the fast-rope (the user's 12-21: troops dropped in by a dangling rope, sliding down it) ----
  const METRE = uc(13.9);       // cells a metre at the unit scale (the trooper's 1.8 m in 25 design cells)
  const CARRY = 5;              // ground troopers it carries
  const ROPE_MIN = 3 * METRE, ROPE_MAX = 18 * METRE;   // its skids' height over the ground it fast-ropes from (real: 3-18 m)
  const SLIDE = 4 * METRE;      // cells/s a man slides down, braking (real: about 4 m/s)
  const ROPE_GAP = 1;           // s between men on the rope
  const HANDS = uc(20);         // design cells from a man's hands on the rope to his feet
  // ---- H3: boarding from the ground, unloading, the door gunners, the attack hover (board/HELICOPTERS-H3-PLAN-ps.md) ----
  const BOARD_REACH = uc(40);   // cells from its door a man on the ground climbs in from
  const BOARD_EVERY = 1;        // s a man takes to climb in, or step out
  const DOOR_GUNS = 2;          // men firing out of its door at once
  const GUN_REACH = sc(420);    // a trooper's reach (pw-units SIGHT.trooper)
  const ATTACK_AT = 0.7;        // the share of its gunners' reach it hovers off its mark, broadside
  const ATTACK_OVER = sc(70);   // and this high over the ground there, at the least
  const ATTACK_UP = sc(240);    // cells it climbs over that at most for its gunners' line to its mark
  // ---- H4: its rocket pods and its flares (board/HELICOPTERS-PLAN-ps.md 4 and 5, approved with its recommendations) ----
  // Two pods of 7 unguided 70 mm rockets (an M260's), fired in pairs at what it has in front of it - a tank, a mech, a gun, men in the
  // open - within ROCKET_REACH, its nose pitched down on it; filled again only set down by a military building of its own side.
  const POD_ROCKETS = 7, ROCKETS = 2 * POD_ROCKETS;
  const ROCKET_REACH = sc(900);   // cells to its mark at most (close fire: a tank sees sc(1400), a man sc(420))
  const PAIR_EVERY = 1.2;       // s between its pairs
  const ROCKET_SPREAD = 0.035;  // rad a rocket leaves its tube within, either side
  const DIVE_MAX = 55 * Math.PI / 180, CLIMB_MAX = 8 * Math.PI / 180;   // its line to the mark: at most this far under the level, or over it
  const REARM_NEAR = sc(1300), REARM_SECS = 20;   // set down this near a military building of its own: its pods full again in this (land()'s widest look, 3 x LAND_LOOK, and a little: told to set down by its base, it lands where the ground lets it)
  // Flares, on their own: a guided round coming for IT and FLARE_WARN s or less from it - FLARE_PAIRS pairs, FLARE_GAP apart, then
  // FLARE_WAIT before the next; FLARES in all. A flare: a hot, bright pellet thrown out sideways and down at FLARE_SPEED, slowed by the
  // air, burning FLARE_BURN s as it falls, its smoke on the wind. Each round on it rolls once a salvo: FLARE_DECOY of them take a flare
  // for it (the plan's answer (a): every guided round, for play) - and burst on it, or lose it.
  const FLARES = 30, FLARE_PAIRS = 3, FLARE_GAP = 0.25, FLARE_WAIT = 4, FLARE_WARN = 2, FLARE_BURN = 4, FLARE_DECOY = 0.6;
  const FLARE_SPEED = 30 * uc(13.9);   // 30 m/s
  const FLARE_DRAG = 1.6;       // of its speed lost a second to the air
  const HELI_SHAKE = 20, HELI_BLOW = 3, HELI_DUST = 0.8;   // (HELI_BLOW: each column's top grain blown off this often a second)   // (D2: its rotor's wash sheds its load - hops a second; at least this share as dust)
  let current = null;

  // ---- Made ----
  function create(world, spec = {}) {
    const list = world.helis || (world.helis = []);
    const x = spec.x ?? world.width / 2;
    const gy = world.groundTop[Math.max(0, Math.min(world.width - 1, Math.round(x)))];
    const h = {
      kind: 'heli', id: (stats.created += 1), side: spec.side || null, style: spec.style || 'modern',
      x, y: spec.y ?? gy - 1, vx: 0, vy: 0, tilt: 0, coll: spec.y !== undefined && spec.y < gy - 2 ? 1 : 0, facing: spec.facing || 1,
      hp: HP, down: false, dead: false, spin: 0, rotorPhase: 0,
      // (the pilot: 'hover' at (tx, ty), 'to' (tx) at its height over the ground, or 'land' at tx; his commands a moment late)
      mode: spec.y !== undefined && spec.y < gy - 2 ? 'hover' : 'land', tx: x, ty: spec.y ?? gy - 1, cmdTilt: 0, cmdColl: spec.y !== undefined && spec.y < gy - 2 ? 1 : 0,
      onGround: !(spec.y !== undefined && spec.y < gy - 2),
      rockets: ROCKETS, rocketAt: 0, flares: FLARES, flareAt: 0, flareQ: 0, flareNext: 0, rearmT: 0,
    };
    list.push(h);
    return h;
  }
  const hover = (h, x, y) => { h.mode = 'hover'; h.tx = x; h.ty = y; };
  // (its cabin's door, a little off the cabin's middle, at the cabin floor: where its rope hangs from)
  function door(h) {
    const c = Math.cos(h.tilt), s = Math.sin(h.tilt), bu = uc(30) * h.facing, bv = -uc(14);
    return [h.x + bu * c - bv * s, h.y + bu * s + bv * c];
  }
  // (a man aboard: in its cabin, carried, out of the fight - as many as CARRY)
  function board(h, u) {
    const cabin = h.cabin || (h.cabin = []);
    if (!u || u.dead || u.heli || cabin.length >= CARRY) return false;
    cabin.push(u); u.heli = h; u.route = null; u.walk = 0; u.vx = 0; u.vy = 0;
    return true;
  }
  // (its men down a rope from its door, one a ROPE_GAP apart: it holds its hover over the spot meanwhile; between ROPE_MIN and ROPE_MAX
  // over the ground only - false, too high or too low, or nobody aboard)
  function fastRope(h) {
    const world = current;
    if (!world || h.down || h.fastRope || !h.cabin || !h.cabin.length || !PW.rope) return false;
    const [dx, dy] = door(h), g = groundAt(world, dx), over = g - h.y;
    if (over < ROPE_MIN || over > ROPE_MAX) return false;
    hover(h, h.x, h.y);
    const rope = PW.rope.make(world, { ax: dx, ay: dy, len: g - dy + 3 * METRE, kind: 'heli' });
    h.fastRope = { rope, queue: h.cabin.splice(0), sliding: [], nextAt: (world.tick || 0) + 30 };
    stats.ropeDrops += 1;
    return true;
  }
  const standsAt = (world, x, y) => solid(world, x, y + 1);
  function ropeStep(world, h, dt) {
    const f = h.fastRope, now = world.tick || 0, [dx, dy] = door(h);
    PW.rope.anchor(f.rope, dx, dy);
    if (f.queue.length && now >= f.nextAt) { const u = f.queue.shift(); if (!u.dead) { u.slide = { s: 0 }; f.sliding.push(u); } f.nextAt = now + ROPE_GAP * 60; }
    for (const u of f.sliding) {
      if (u.dead || !u.slide) continue;
      u.slide.s += SLIDE * dt;
      const [x, y] = PW.rope.at(f.rope, u.slide.s), feet = y + HANDS;
      u.x = x; u.y = Math.round(feet); u.facing = h.facing;
      PW.rope.load(f.rope, u.slide.s, 1);
      // (his feet on the ground, or at the rope's end: he lets go, and is a man on the ground again)
      if (standsAt(world, u.x, u.y) || u.slide.s >= PW.rope.length(f.rope) - METRE) {
        let yy = Math.round(feet); while (yy > 1 && solid(world, u.x, yy)) yy -= 1;
        while (yy < world.height - 2 && !solid(world, u.x, yy + 1)) yy += 1;
        u.y = yy;
        // (where a man stands - his body's room clear over it: let go against a bunker's wall, he steps clear of it - PW.units' spawn point)
        { const q = PW.units && PW.units.spawnPoint ? PW.units.spawnPoint(world, 'trooper', Math.round(u.x), u.y) : null; if (q) { u.x = q.x + 0.5; u.y = q.y; } }
        u.slide = null; u.heli = null; u.onGround = true; u.fallFrom = u.y; stats.roped += 1;
        if (PW.units && PW.units.order) PW.units.order(world, u, { type: 'hold' });
        if (u.game) u.game.order = { type: 'hold' };
      }
    }
    f.sliding = f.sliding.filter((u) => u.slide && !u.dead);
    // (all down: the rope let go, falling from the door; it hovers on)
    if (!f.queue.length && !f.sliding.length) { PW.rope.release(world, f.rope); h.fastRope = null; }
  }
  // (its cabin's men carried with it - for the rounds and the eyes that look for them, where it is; the door gunners at its door)
  function carry(h) {
    // (a man who died aboard - shot through the cabin, a blast's wave - leaves it: kept, the cabin read full and the helicopter flew
    // home "with 5 aboard" and never lifted again - PS's read (c), s7, 12-25; stats.deadAboard)
    if (h.cabin && h.cabin.some((u) => u.dead)) { const n = h.cabin.length; h.cabin = h.cabin.filter((u) => !u.dead); stats.deadAboard = (stats.deadAboard || 0) + n - h.cabin.length; }
    const [dx, dy] = door(h), guns = new Set(h.doorMen || []);
    for (const u of h.cabin || []) if (!u.dead) { if (guns.has(u)) { u.x = dx; u.y = Math.round(dy); } else { u.x = h.x; u.y = Math.round(h.y - uc(16)); } }
  }
  // (its door gunners: the first DOOR_GUNS of its cabin, at its door, firing their own rifles at the nearest foe in their reach they see
  // from there - its mark first - while it is in the air; landed, or nobody aboard, none)
  const foeOf = (h, u) => u && !u.dead && u.side && u.side !== h.side && !u.heli && !u.inside;
  function doorGuns(world, h, dt) {
    const cabin = (h.cabin || []).filter((u) => !u.dead);
    h.doorMen = h.onGround || h.down || !PW.troops ? [] : cabin.slice(0, DOOR_GUNS);
    if (!h.doorMen.length) return;
    const [dx, dy] = door(h), m = h.mark;
    let foe = m && m.target && foeOf(h, m.target) ? m.target : null;
    if (!foe) {
      let bd = GUN_REACH;
      for (const list of [world.troops, world.tanks, world.mechs, world.defence]) for (const u of list || []) {
        if (!foeOf(h, u)) continue;
        const d = Math.hypot(u.x - dx, u.y - dy);
        if (d < bd) { bd = d; foe = u; }
      }
    }
    for (const u of h.doorMen) {
      u.facing = Math.sign((foe ? foe.x : h.x + h.facing) - dx) || h.facing;
      if (!foe || Math.hypot(foe.x - dx, foe.y - dy) > GUN_REACH) continue;
      if (PW.units && PW.units.sees && !PW.units.sees(world, u, foe)) continue;
      u.aim = { x: foe.x, y: foe.y - uc(12) };
      if (PW.troops.fire(world, u)) stats.doorRounds = (stats.doorRounds || 0) + 1;
    }
  }
  // (H4: what its rockets go for - its mark's unit if a tank, a mech, a gun or a man in the open; else the nearest tank, mech or gun of
  // the enemy's in front of it within ROCKET_REACH; men only as its mark)
  const ROCKET_ON = { tank: true, mech: true, defence: true };
  const bodyOf = (u) => (PW.units && PW.units.body ? PW.units.body(u) : { x: u.x, y: u.y - sc(10) });
  function rocketMark(world, h, px, py) {
    const m = h.mark && h.mark.target;
    if (m && foeOf(h, m) && (ROCKET_ON[m.kind] || (m.kind === 'trooper' && !m.inside)) && lineFor(world, h, px, py, m)) return m;
    let best = null, bd = ROCKET_REACH;
    for (const list of [world.tanks, world.mechs, world.defence]) for (const u of list || []) {
      if (!foeOf(h, u)) continue;
      const p = bodyOf(u), d = Math.hypot(p.x - px, p.y - py);
      if (d < bd && lineFor(world, h, px, py, u)) { bd = d; best = u; }
    }
    return best;
  }
  // (its line to u: in front of it, within ROCKET_REACH, no steeper down than DIVE_MAX nor up than CLIMB_MAX, nothing solid on the way)
  function lineFor(world, h, px, py, u) {
    const p = bodyOf(u), dx = p.x - px, dy = p.y - py, d = Math.hypot(dx, dy);
    if (d > ROCKET_REACH || d < sc(40) || Math.sign(dx) !== h.facing) return false;
    const fall = Math.atan2(dy, Math.abs(dx));
    if (fall > DIVE_MAX || -fall > CLIMB_MAX) return false;
    for (let q = sci(6); q < d - sc(12); q += sci(4)) if (solid(world, px + dx * q / d, py + dy * q / d)) return false;
    return true;
  }
  // (its pods: a pair every PAIR_EVERY at its mark, led for its way; empty, filled again set down by its own side's military building -
  // or a helipad of its side's (H5, WGM's) - in REARM_SECS)
  function pod(h) {
    const c = Math.cos(h.tilt), s = Math.sin(h.tilt), bu = uc(8) * h.facing, bv = -uc(10);
    return [h.x + bu * c - bv * s, h.y + bu * s + bv * c];
  }
  function pods(world, h, dt) {
    h.rocketAt = Math.max(0, (h.rocketAt || 0) - dt);
    if (h.onGround) {
      if (h.rockets < ROCKETS || h.flares < FLARES) {
        const own = (world.buildings || []).some((b) => b && b.body && !b.ruined && b.type === 'military' && (b.faction || b.side) === h.side && h.x > b.body.left - REARM_NEAR && h.x < b.body.right + REARM_NEAR)
          || (world.helipads || []).some((p) => p && p.side === h.side && p.live !== false && h.x > p.x0 - REARM_NEAR && h.x < p.x1 + REARM_NEAR);
        h.rearmT = own ? (h.rearmT || 0) + dt : 0;
        if (h.rearmT >= REARM_SECS) { h.rockets = ROCKETS; h.flares = FLARES; h.rearmT = 0; stats.rearmed = (stats.rearmed || 0) + 1; }
      }
      return;
    }
    if (h.rockets <= 0 || h.rocketAt > 0 || !PW.shots) return;
    const [px, py] = pod(h), u = rocketMark(world, h, px, py);
    if (!u) return;
    const p = bodyOf(u), vx = Number.isFinite(u.vx) ? u.vx : (u.v || 0) * Math.cos(u.angle || 0);
    const tau = Math.hypot(p.x - px, p.y - py) / KINDS_HROCKET_SPEED();
    const tx = p.x + vx * tau, ty = p.y;
    for (let k = 0; k < 2 && h.rockets > 0; k += 1) {
      const oy = py + (k ? sci(3) : 0);
      PW.shots.fire(world, { kind: 'hrocket', x: px, y: oy, dx: tx - px, dy: ty - oy, side: h.side, from: h, spread: ROCKET_SPREAD, vx0: h.vx, vy0: h.vy });
      h.rockets -= 1; stats.rockets = (stats.rockets || 0) + 1;
    }
    if (PW.shots.report) PW.shots.report(world, px, py, h.facing, 0, 2);
    h.rocketAt = PAIR_EVERY;
  }
  const KINDS_HROCKET_SPEED = () => (PW.shots && PW.shots.KINDS.hrocket ? PW.shots.KINDS.hrocket.speed : sc(1900));
  // (its flares: a guided round coming for it FLARE_WARN s off or less - a salvo, FLARE_PAIRS pairs FLARE_GAP apart, then FLARE_WAIT;
  // each round on it rolls once a salvo, FLARE_DECOY of them turned on a flare)
  function flareWatch(world, h, dt) {
    h.flareCool = Math.max(0, (h.flareCool || 0) - dt);
    if (h.flareQ > 0) {
      h.flareAt -= dt;
      if (h.flareAt > 0) return;
      const tail = toWorldOf(h, -uc(60), uc(20)), made = [];
      for (const side of [-1, 1]) {
        if (h.flares <= 0) break;
        const f = { flare: true, side: h.side, x: tail[0], y: tail[1], vx: h.vx + side * FLARE_SPEED * 0.7, vy: h.vy + FLARE_SPEED * 0.7, life: FLARE_BURN, dead: false };
        (world.flares || (world.flares = [])).push(f); made.push(f); h.flares -= 1; stats.flares = (stats.flares || 0) + 1;
      }
      if (h.flareQ === FLARE_PAIRS && made.length) for (const s of world.shots || []) {
        if (s.done || s.target !== h) continue;
        const roll = (PW.hash3(s.id | 0, h.id | 0, world.tick | 0) & 1023) / 1023;
        if (roll < FLARE_DECOY) { s.target = made[(s.id | 0) % made.length]; s.los = undefined; stats.decoyed = (stats.decoyed || 0) + 1; }
      }
      h.flareQ -= 1; h.flareAt = FLARE_GAP;
      return;
    }
    if (h.flares <= 0 || h.flareCool > 0 || (world.tick % 4) !== 0) return;
    for (const s of world.shots || []) {
      if (s.done || s.target !== h || !s.k || !s.k.missile || !(s.k.turn > 0)) continue;
      const rx = h.x - s.x, ry = h.y - uc(30) - s.y, d = Math.hypot(rx, ry) || 1;
      const closing = ((s.vx - h.vx) * rx + (s.vy - h.vy) * ry) / d;
      if (d / Math.max(closing, sc(200)) > FLARE_WARN) continue;
      h.flareQ = FLARE_PAIRS; h.flareAt = 0; h.flareCool = FLARE_PAIRS * FLARE_GAP + FLARE_WAIT; stats.flareSalvos = (stats.flareSalvos || 0) + 1;
      return;
    }
  }
  function toWorldOf(h, u, v) {
    const c = Math.cos(h.tilt), s = Math.sin(h.tilt), bu = u * h.facing, bv = -v;
    return [h.x + bu * c - bv * s, h.y + bu * s + bv * c];
  }
  // (the flares in the air: slowed by it, falling, burning white-hot with their smoke on the wind; on the ground they lie and burn out)
  const FLARE_TONE = [255, 244, 214], FLARE_SMOKE = [214, 210, 204];
  function flaresStep(world, dt) {
    const list = world.flares;
    if (!list || !list.length) return;
    const g = G(), particles = world.particles, fl = PW.PARTICLE;
    for (const f of list) {
      if (f.dead) continue;
      f.life -= dt;
      if (f.life <= 0) { f.dead = true; continue; }
      const keep = Math.max(0, 1 - FLARE_DRAG * dt);
      f.vx *= keep; f.vy = f.vy * keep + g * 0.5 * dt;
      const nx = f.x + f.vx * dt, ny = f.y + f.vy * dt;
      if (solid(world, nx, ny)) { f.vx = 0; f.vy = 0; } else { f.x = nx; f.y = ny; }
      if (particles && fl) {
        particles.spawn(f.x, f.y, 0, 0, 0, PW.abgr(FLARE_TONE[0], FLARE_TONE[1], FLARE_TONE[2]), fl.GLOW, 0.06, 0, 1500);
        if ((world.tick & 1) === 0) particles.spawn(f.x, f.y, 0, -sc(6), 0, PW.abgr(FLARE_SMOKE[0], FLARE_SMOKE[1], FLARE_SMOKE[2], 170), fl.SMOKE | fl.THIN, 1.6);
      }
    }
    for (let q = list.length - 1; q >= 0; q -= 1) if (list[q].dead) list.splice(q, 1);
  }
  // (men to pick up: it lands by them; each walks to its door and climbs in, one a BOARD_EVERY; full, or none left to come, done)
  function pickUp(h, men) {
    const world = current;
    h.pickUp = { men: men.filter((u) => u && !u.dead && !u.heli && u.side === h.side && u.kind === 'trooper'), at: 0 };
    if (!h.pickUp.men.length) { h.pickUp = null; return false; }
    const mx = h.pickUp.men.reduce((a, u) => a + u.x, 0) / h.pickUp.men.length;
    // (down by them already: it stays where it is; else it sets down by them)
    if (!(h.onGround && Math.abs(mx - h.x) < sc(80))) land(h, mx);
    void world;
    return true;
  }
  function pickUpStep(world, h, dt) {
    const p = h.pickUp, cabin = h.cabin || (h.cabin = []);
    p.men = p.men.filter((u) => !u.dead && !u.heli);
    if (!p.men.length || cabin.length >= CARRY) { h.pickUp = null; return; }
    if (!h.onGround) return;
    const [dx] = door(h);
    for (const u of p.men) if (!u.route && Math.abs(u.x - dx) > BOARD_REACH * 0.5 && PW.troops && PW.troops.goTo) PW.troops.goTo(world, u, Math.round(dx), Math.round(h.y));
    p.at -= dt;
    if (p.at > 0) return;
    const u = p.men.find((q) => Math.abs(q.x - dx) <= BOARD_REACH && Math.abs(q.y - h.y) <= BOARD_REACH);
    if (u && board(h, u)) { p.at = BOARD_EVERY; stats.boarded = (stats.boarded || 0) + 1; }
  }
  // (landed: its men step out of its door one a BOARD_EVERY, beside it; in the air over the ground: down the rope)
  function unload(h) {
    if (!h.cabin || !h.cabin.length) return false;
    if (h.onGround) { h.unloading = { at: 0, n: 0 }; return true; }
    return fastRope(h);
  }
  function unloadStep(world, h, dt) {
    const u0 = h.unloading;
    if (!h.onGround || !h.cabin || !h.cabin.length) { h.unloading = null; return; }
    u0.at -= dt;
    if (u0.at > 0) return;
    const u = h.cabin.shift(), [dx] = door(h);
    u.heli = null;
    let x = Math.round(dx + h.facing * (u0.n % 3) * sci(8) - h.facing * Math.floor(u0.n / 3) * sci(8)), y = Math.round(h.y);
    while (y > 1 && solid(world, x, y)) y -= 1;
    while (y < world.height - 2 && !solid(world, x, y + 1)) y += 1;
    { const q = PW.units && PW.units.spawnPoint ? PW.units.spawnPoint(world, 'trooper', x, y) : null; if (q) { x = q.x; y = q.y; } }
    u.x = x + 0.5; u.y = y; u.onGround = true; u.fallFrom = y;
    if (PW.units && PW.units.order) PW.units.order(world, u, { type: 'hold' });
    if (u.game) u.game.order = { type: 'hold' };
    u0.n += 1; u0.at = BOARD_EVERY; stats.unloaded = (stats.unloaded || 0) + 1;
  }
  // (its orders - PW.units.order's: move - fly there and hover; hold - hover here (or sit, landed); attack - its mark, broadside, its
  // door gunners on it; auto - hover where it is; and its own: land, pickUp (men), unload)
  function command(world, h, o) {
    current = current || world;
    if (!h || h.dead || h.down || !o) return false;
    if (o.type !== 'attack') h.mark = null;
    if (o.type === 'move' && Number.isFinite(o.x)) { flyTo(h, o.x); return true; }
    if (o.type === 'attack') { h.mark = { target: o.target && o.target.unit && typeof o.target.unit === 'object' ? o.target.unit : o.target && o.target.side && Number.isFinite(o.target.x) ? o.target : null,   /* (pw-command gives { x, y, unit }; a test or the computer the unit itself) */ x: Number.isFinite(o.x) ? o.x : o.target && Number.isFinite(o.target.x) ? o.target.x : o.target && o.target.unit && Number.isFinite(o.target.unit.x) ? o.target.unit.x : h.x }; h.mode = 'attack'; return true; }
    if (o.type === 'land') { land(h, Number.isFinite(o.x) ? o.x : h.x); return true; }
    if (o.type === 'pickUp') return pickUp(h, o.units || []);
    if (o.type === 'unload') return unload(h);
    if ((o.type === 'hold' || o.type === 'auto') && !h.onGround && h.mode !== 'land') { hover(h, h.x, h.y); return true; }
    return true;
  }
  // (the player's keys on the one selected: R down the rope here, L land here, U unload here)
  // (H4: once a press - in a match a key reaches both paths, pw-app's by event.key and pw-ui's by event.code, and the second
  // acted again: the same key on the same helicopter in the same tick is the one press, taken once; the next tick's is a new one)
  function key(world, h, k) {
    const c = String(k || '').toLowerCase(), tick = world && Number.isFinite(world.tick) ? world.tick : -1;
    if (h && h.lastKey && h.lastKey.c === c && h.lastKey.tick === tick) return true;
    if (h) h.lastKey = { c, tick };
    if (c === 'r') return fastRope(h);
    if (c === 'l') { land(h, h.x); return true; }
    if (c === 'u') return unload(h);
    return false;
  }
  const flyTo = (h, x) => { h.mode = 'to'; h.tx = x; };
  // (land: on the flattest ground within LAND_LOOK of where it is told - its rotor's width of it level within half its hub's height,
// or the levellest there is: a pilot does not set down on a slope its blades would strike)
const LAND_LOOK = sc(400), LAND_RISE = HUB_UP * 0.3, LAND_MARGIN = sc(16);   // (cells of room past its blades' tips, either side)
function land(h, x) {
  const world = current, x0 = Math.round(x ?? h.x);
  // (the nearest spot its blades have room on - its disc's width level within LAND_RISE, dry, nothing over it - out to LAND_LOOK,
  // then three times as far; none, the levellest found: there it hovers low and lets its men down the rope - see unload)
  let best = x0, bestRise = Infinity;
  if (world) search: for (const reach of [LAND_LOOK, LAND_LOOK * 3]) {
    for (let d = 0; d <= reach; d += sci(8)) for (const s of d ? [1, -1] : [1]) {
      const cx = x0 + s * d; let lo = Infinity, hi = -Infinity, wet = false;
      for (let u = -ROTOR / 2 - LAND_MARGIN; u <= ROTOR / 2 + LAND_MARGIN; u += sci(4)) { const g = topAt(world, cx + u); lo = Math.min(lo, g); hi = Math.max(hi, g); if (!solid(world, cx + u, groundAt(world, cx + u)) || g < groundAt(world, cx + u) - 1) wet = true; }
      if (wet) continue;   // (never on water - a lake's flat face is no ground - nor under anything)
      if (hi - lo < bestRise) { bestRise = hi - lo; best = cx; }
      if (bestRise <= LAND_RISE) break search;
    }
  }
  h.mode = 'land'; h.tx = best;
}

  // (the wind at its rotor: the weather's and the blasts', cells/s - pw-air's)
  function windAt(world, x, y) {
    if (world.air && world.air.wind) { const w = world.air.wind(x, y); return [w[0] || 0, w[1] || 0]; }
    const top = world.groundTop[Math.max(0, Math.min(world.width - 1, x | 0))];
    return [y < top ? (world.wind || 0) : 0, 0];
  }
  const groundAt = (world, x) => world.groundTop[Math.max(0, Math.min(world.width - 1, Math.round(x)))];
  // (what stands highest at column x - the ground, or anything solid over it: the ground's top reads through the buildings, which
  // stand behind the street for the men but are walls and roofs to a rotor, and through an overhang, a road tunnel's lining over its
  // mouth - a blockhouse's foundations on the summit, s11; a portal's lining over where it had landed, s3. Read up from the ground
  // TOP_LOOK, kept a second a column)
  const TOP_LOOK = sc(400);
  const tops = new WeakMap();
  function topAt(world, x) {
    const xi = Math.max(0, Math.min(world.width - 1, Math.round(x)));
    let c = tops.get(world);
    if (!c) { c = { at: new Int32Array(world.width).fill(-1e9), top: new Int32Array(world.width) }; tops.set(world, c); }
    const now = world.tick || 0;
    if (now - c.at[xi] < 60) return c.top[xi];
    const g = world.groundTop[xi];
    let y = g;
    for (let yy = g - 1; yy > Math.max(1, g - TOP_LOOK); yy -= 1) if (solid(world, xi, yy)) y = yy;
    c.at[xi] = now; c.top[xi] = y;
    return y;
  }
  // (the highest ground under its way the next LOOK cells, the way it goes)
  function highAhead(world, h, dir) {
    let hi = topAt(world, h.x);
    for (let d = 0; d <= LOOK; d += sci(16)) hi = Math.min(hi, topAt(world, h.x + dir * d));
    return hi;
  }
  const solid = (world, x, y) => {
    const xi = Math.round(x), yi = Math.round(y);
    if (xi < 1 || yi < 1 || xi >= world.width - 1 || yi >= world.height - 1) return yi >= world.height - 1;
    const id = PW.get(world, xi, yi) & ID_MASK;
    return PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id];
  };

  // ---- The pilot: the lean and the pull that take it where he wants it, a moment late ----
  function pilot(world, h, dt) {
    // (set down where he meant to: the collective down to idle, the mast upright - it sits)
    if (h.mode === 'land' && h.onGround && Math.abs(h.tx - h.x) < ARRIVE) { const k = Math.min(1, dt / PILOT_LAG); h.cmdTilt += (0 - h.cmdTilt) * k; h.cmdColl += (0.5 - h.cmdColl) * k; return; }
    // (its mark's unit gone - dead, or its place no number - the attack ends: it hovers where it is. The computer's strike gave a mark with
    // no x of its own ({ unit }), and when the tank it was on died the stand-off read an undefined x - its pilot's sums went NaN and the
    // helicopter with them: seed 3 at 16:21.7, the match hung at 16:22 - PS's hang read, 12-25)
    if (h.mode === 'attack' && (!h.mark || (h.mark.target && (h.mark.target.dead || !Number.isFinite(h.mark.target.x))) || (!h.mark.target && !Number.isFinite(h.mark.x)))) {
      h.mark = null; hover(h, h.x, h.y); stats.markLost += 1;
    }
    const g = G(), [wx, wy] = windAt(world, h.x, h.y - HUB_UP);
    let txv = 0, tyv = 0;
    if (h.mode === 'hover') {
      txv = Math.max(-CRUISE, Math.min(CRUISE, (h.tx - h.x) * 0.8));
      // (a hover some way off: there over the ground between, as a flight is - only over its point down to its height)
      const far = Math.abs(h.tx - h.x) > sc(60), ty = far ? Math.min(h.ty, highAhead(world, h, Math.sign(h.tx - h.x) || h.facing) - CRUISE_H * 0.5) : h.ty;
      tyv = Math.max(-sc(80), Math.min(sc(80), (ty - h.y) * 1.0));
      // (up first, on after: off the ground in a pit or a valley, its blades clear the walls round it before it goes - s3's take-off
      // under a portal's lining)
      if (far) txv *= Math.max(0.05, 1 - Math.max(0, h.y - ty) / sc(60));
    } else if (h.mode === 'attack') {
      // (broadside to its mark, ATTACK_AT of its gunners' reach off it on the side it comes from, ATTACK_OVER over the ground there at
      // the least and over the ground between: its door gunners' shot)
      const m = h.mark, mx = m.target && !m.target.dead ? m.target.x : m.x;
      // (in closer, too, while the line is shut - to half its gunners' reach: over a rim the mark below it comes into view nearer)
      const side = Math.sign(h.x - mx) || -h.facing, sx = mx + side * GUN_REACH * (ATTACK_AT - 0.35 * (h.attackIn || 0));
      let hi = groundAt(world, sx); for (let x = Math.min(sx, mx); x <= Math.max(sx, mx); x += sci(16)) hi = Math.min(hi, groundAt(world, x));
      // (and higher while its gunners' line to the mark is shut - a rim between them, a tree's crown, the ground falling away under the mark: up till it
      // opens, ATTACK_UP at most)
      const [ddx, ddy] = door(h), tx = mx, ty = (m.target && !m.target.dead ? m.target.y : groundAt(world, mx)) - uc(12);
      let shut = false;
      for (let k = 1, n = Math.ceil(Math.hypot(tx - ddx, ty - ddy) / sci(4)); k < n && !shut; k += 1) { const x = ddx + (tx - ddx) * k / n, y = ddy + (ty - ddy) * k / n; if (solid(world, x, y) || (PW.getFlags(world, Math.round(x), Math.round(y)) & PW.FLAG.FLORA)) shut = true; }   // (a tree's crown too: the rounds stop in it)
      h.attackUp = Math.max(0, Math.min(ATTACK_UP, (h.attackUp || 0) + (shut ? sc(20) : -sc(5)) * dt));
      h.attackIn = Math.max(0, Math.min(1, (h.attackIn || 0) + (shut ? 0.15 : -0.03) * dt));
      const want = Math.min(groundAt(world, sx) - ATTACK_OVER, hi - sc(30)) - h.attackUp;
      txv = Math.max(-CRUISE, Math.min(CRUISE, (sx - h.x) * 0.6));
      tyv = Math.max(-sc(90), Math.min(sc(90), (want - h.y) * 0.9));
    } else if (h.mode === 'to') {
      const dir = Math.sign(h.tx - h.x) || h.facing;
      const want = highAhead(world, h, dir) - CRUISE_H;
      // (slower on while it has far to climb - a pilot does not fly into a mountain's flank at cruise)
      const climb = Math.max(0, h.y - want);
      txv = Math.max(-CRUISE, Math.min(CRUISE, (h.tx - h.x) * 0.6)) * Math.max(Math.max(0, groundAt(world, h.x) - h.y) < ROTOR ? 0.05 : 0.12, 1 - climb / sc(240));
      tyv = Math.max(-sc(90), Math.min(sc(90), (want - h.y) * 0.9));
      if (Math.abs(h.tx - h.x) < ARRIVE) hover(h, h.tx, h.y);
    } else {
      // (land: over its spot first, then down, slowing to a touch)
      // (never lower than its blades clear: the highest ground under its rotor's disc, its hub's height under that)
      let hi = Infinity; for (let u = -ROTOR / 2; u <= ROTOR / 2; u += sci(4)) hi = Math.min(hi, groundAt(world, h.x + u));
      const gy = Math.min(groundAt(world, h.tx) + 1, hi + HUB_UP - sci(8));   // (the ground itself its mark: it sinks till its skids touch)
      txv = Math.max(-CRUISE * 0.5, Math.min(CRUISE * 0.5, (h.tx - h.x) * 0.8));
      const over = Math.abs(h.tx - h.x) < ARRIVE;
      tyv = over ? (gy - h.y > 0 ? Math.min(sc(40), Math.max(sc(6), (gy - h.y) * 0.6)) : (gy - h.y) * 1.2) : Math.max(-sc(60), Math.min(sc(60), (Math.min(gy, highAhead(world, h, Math.sign(h.tx - h.x) || h.facing)) - CRUISE_H * 0.5 - h.y)));
    }
    // (whatever it is doing, never down onto its blades: the rotor's disc a few rows lower read cell by cell - anything solid there,
    // a bank's grass the ground's top missed, and it sinks no further)
    if (tyv > 0) {
      const yy = h.y + Math.max(sci(6), Math.max(0, h.vy) * PILOT_LAG * 1.5 + tyv * 0.4) - HUB_UP;   // (as far down as it will sink before his hands catch it)
      for (let u = -ROTOR / 2; u <= ROTOR / 2; u += sci(3)) if (solid(world, h.x + u, yy)) { tyv = Math.min(tyv, -sc(4)); break; }
    }
    // (a wall within its blades' sweep over its hub - in a pit, beside a bank - straight up and no other way till it is clear: s3, s11,
    // taking off from a hollow under a portal)
    { let wall = Infinity; for (let u = -ROTOR / 2 - sc(6); u <= ROTOR / 2 + sc(6); u += sci(4)) wall = Math.min(wall, topAt(world, h.x + u));
      if (wall < h.y - HUB_UP + sc(10)) { txv = 0; tyv = Math.min(tyv, -sc(30)); } }
    // (the pull it needs: to bring its velocity to the wanted in a second - against gravity and the drag of the air going by)
    const rvx = h.vx - wx, rvy = h.vy - wy, rv = Math.hypot(rvx, rvy);
    const ax = (txv - h.vx) * 1.2 + DRAG * rv * rvx, ay = (tyv - h.vy) * 1.2 + DRAG * rv * rvy - g;
    // (and the ground's cushion under a low rotor felt and allowed for: not allowed for, it held him up 15 rows over his spot)
    const cushion = 1 + GROUND_EFFECT * Math.max(0, 1 - Math.max(0, groundAt(world, h.x) - h.y) / ROTOR);
    const pull = Math.hypot(ax, ay) / g / cushion;
    // (low over the ground he leans little - a blade tip leaned down a rotor's width from the ground meets it: s11, landing)
    const low = Math.max(0.2, Math.min(1, Math.max(0, groundAt(world, h.x) - h.y) / ROTOR));
    const tilt = Math.max(-TILT_MAX * low, Math.min(TILT_MAX * low, Math.atan2(ax, -ay)));
    // (his hands: what he would do, a moment later)
    const k = Math.min(1, dt / PILOT_LAG);
    h.cmdTilt += (tilt - h.cmdTilt) * k;
    h.cmdColl += (Math.min(TMAX, pull) - h.cmdColl) * k;
    if (Math.abs(txv) > sc(10) && h.mode !== 'attack') h.facing = Math.sign(txv);
    if (h.mode === 'attack') { const m = h.mark, mx = m.target && !m.target.dead ? m.target.x : m.x; h.facing = Math.sign(mx - h.x) || h.facing; }
  }

  // ---- Its flight a tick ----
  function stepOne(world, h, dt) {
    const g = G();
    if (h.down) {
      // (going down: no pull, spinning, burning; where it meets the ground it blows up)
      h.spin += dt * 9;
      h.vy += g * dt; h.vx *= 1 - 0.3 * dt;
      h.x += h.vx * dt; h.y += h.vy * dt;
      if (world.particles && PW.PARTICLE && (world.tick & 1) === 0) world.particles.spawn(h.x, h.y - uc(30), (Math.random() - 0.5) * sc(20), -sc(20), 0, PW.abgr(52, 49, 47, 210), PW.PARTICLE.SMOKE | PW.PARTICLE.THIN, 3);
      // (its men go with it: aboard, lost; on its rope, let go where they are)
      for (const u of h.cabin || []) if (!u.dead) { u.hp = 0; u.dead = true; }
      if (h.fastRope) { for (const u of h.fastRope.sliding) { u.slide = null; u.heli = null; } for (const u of h.fastRope.queue) { u.hp = 0; u.dead = true; } PW.rope.release(world, h.fastRope.rope); h.fastRope = null; }
      if (solid(world, h.x, h.y + 1) || h.y >= world.height - 2) wreck(world, h);
      return;
    }
    pilot(world, h, dt);
    if (h.fastRope) ropeStep(world, h, dt);
    carry(h);
    if (h.pickUp) pickUpStep(world, h, dt);
    if (h.unloading) unloadStep(world, h, dt);
    doorGuns(world, h, dt);
    pods(world, h, dt);   // (H4: its rockets - and, set down by its own, filled again)
    flareWatch(world, h, dt);   // (H4: its flares)
    // (D2: its load - what falls on its cabin roof, shed at once by its rotor's wash, most of it as dust - PW.tanks.carry)
    if (PW.tanks && PW.tanks.carry) PW.tanks.carry(world, h, { x0: h.x - uc(40), x1: h.x + uc(40), top: h.y - uc(54), depth: uc(8), shake: HELI_SHAKE, blow: HELI_BLOW, dust: HELI_DUST, vx: h.vx, vy: h.vy }, dt);
    // (its controls move only so fast)
    h.tilt += Math.max(-TILT_RATE * dt, Math.min(TILT_RATE * dt, h.cmdTilt - h.tilt));
    h.coll += Math.max(-COLL_RATE * dt, Math.min(COLL_RATE * dt, h.cmdColl - h.coll));
    // (set down and told to stay: it sits on its skids, its rotor turning at idle, till it is told to go)
    if (h.onGround && h.mode === 'land' && Math.abs(h.tx - h.x) < ARRIVE) { h.vx = 0; h.vy = 0; h.rotorPhase = (h.rotorPhase + dt * 12) % (Math.PI * 2); return; }
    // (the ground's cushion under its rotor)
    const gy = groundAt(world, h.x), hgt = Math.max(0, gy - h.y);
    const cushion = 1 + GROUND_EFFECT * Math.max(0, 1 - hgt / ROTOR);
    const T = h.coll * g * cushion;
    const [wx, wy] = windAt(world, h.x, h.y - HUB_UP);
    const rvx = h.vx - wx, rvy = h.vy - wy, rv = Math.hypot(rvx, rvy);
    h.vx += (T * Math.sin(h.tilt) - DRAG * rv * rvx) * dt;
    h.vy += (g - T * Math.cos(h.tilt) - DRAG * rv * rvy) * dt;
    const nx = h.x + h.vx * dt, ny = h.y + h.vy * dt;
    // (its skids on the ground: it stands there; down hard, it is wrecked)
    if (solid(world, nx, ny + 1) && h.vy >= 0) {
      if (h.vy > CRASH_V) { stats.crashed += 1; h.hp = 0; h.down = true; wreck(world, h); return; }
      h.vy = 0; h.vx *= 0.5; h.onGround = true;
      let y = Math.round(ny); while (y > 1 && solid(world, nx, y)) y -= 1;
      h.x = nx; h.y = y;
    } else { h.x = nx; h.y = ny; h.onGround = false; }
    // (its rotor or its body into a face: the blades strike - wrecked)
    const c = Math.cos(h.tilt), s = Math.sin(h.tilt), half = ROTOR / 2;
    for (let u = -half; u <= half; u += sci(6)) {
      const rx = h.x + u * c + HUB_UP * s, ry = h.y - HUB_UP * c + u * s;
      if (solid(world, rx, ry)) { stats.crashed += 1; stats.rotorStrikes = (stats.rotorStrikes || 0) + 1; h.hp = 0; h.down = true; h.strike = 'rotor'; return; }
    }
    // (its rotor's downwash: low over the ground, the air under it driven out and down - what lies loose there blown about)
    if (hgt < ROTOR * 1.5 && world.air && world.air.gust && (world.tick % 6) === 0) {
      const k = 1 - hgt / (ROTOR * 1.5);
      world.air.gust(h.x, gy - sci(4), ROTOR * 0.6, 0, sc(120) * k);
      stats.downwash += 1;
    }
    h.rotorPhase = (h.rotorPhase + dt * 30) % (Math.PI * 2);
  }
  function wreck(world, h) {
    if (h.dead) return;
    if (PW.tanks && PW.tanks.dropCarried) PW.tanks.dropCarried(world, h);
    h.dead = true;
    if (PW.explode) PW.explode(world, world.particles, { x: h.x, y: h.y - uc(20), ...WRECKED });
  }
  function hurt(world, h, amount, cause) {
    if (h.dead || h.down || !(amount > 0)) return;
    h.hp -= amount; h.hurtBy = cause;
    if (PW.tanks && PW.tanks.knockCarried) PW.tanks.knockCarried(world, h, 0.8);   // (D3: struck, its load jolted off)
    // (its tumble's kick from its own seed, not Math.random: a det match came out two ways - the wreck's random fall in pw-heli-carry part 6
    // landed or not by part 7's helicopter, whose L key then set down or hovered, red 1 run in 4 on s7 with det=1, before H4 and after)
    if (h.hp <= 0) { h.hp = 0; h.down = true; h.vx += (PW.createRandom(PW.hash2(h.id | 0, world.tick | 0))() - 0.5) * sc(30); stats.shotDown += 1; }
  }
  // (a blast near it: its wave hurts it by how near, and the air it throws carries it - see pw-air)
  function blast(world, cx, cy, r, power = 1) {
    for (const h of world.helis || []) {
      if (h.dead) continue;
      const d = Math.max(0, Math.hypot(h.x - cx, h.y - HUB_UP / 2 - cy) - LENGTH / 4), reach = r * 2 + sc(20);
      if (d < reach) hurt(world, h, 120 * power * (1 - d / reach), 'blast');
    }
  }
  // (what a round meets of it: its body's box, turned with its lean)
  const target = {
    hit(world, s, x0, y0, x1, y1) {
      const list = world.helis;
      if (!list || !list.length) return null;
      let best = null;
      const sx = x1 - x0, sy = y1 - y0, n = Math.max(1, Math.ceil(Math.hypot(sx, sy) / 2));
      for (const h of list) {
        // (not by its own: its door gunners' rounds leave through its door, past its own skin)
        if (h.dead || h === s.from || (s.from && s.from.heli === h)) continue;
        for (let q = 0; q <= n; q += 1) {
          const f = q / n;
          if (best && f >= best.f) break;
          if (bodyAt(h, x0 + sx * f, y0 + sy * f)) { best = { f, x: x0 + sx * f, y: y0 + sy * f, ref: h, part: 1 }; break; }
        }
      }
      return best;
    },
    strike(world, h, s) { hurt(world, h, DAMAGE[s.kind] ?? 3, s.kind); return true; },
  };
  // (world point (x, y) in its body - its frame: u along it the way it faces, v up from its skids)
  function toBody(h, x, y) {
    const c = Math.cos(h.tilt), s = Math.sin(h.tilt), dx = x - h.x, dy = y - h.y;
    return [(dx * c + dy * s) * h.facing, -(dy * c - dx * s)];
  }
  function bodyAt(h, x, y) {
    const [u, v] = toBody(h, x, y);
    // (its open door with a gunner in it: a round there meets him, not the hull - see the door gunners)
    if (h.doorMen && h.doorMen.length && u > uc(10) && u < uc(52) && v > uc(14) && v < uc(46)) return false;
    return Math.abs(u + uc(30)) < LENGTH / 2 - uc(10) && v > uc(8) && v < uc(50) && (u > -uc(40) || v > uc(26));
  }

  function step(world, dt) {
    if (PW.shots && PW.shots.addTarget && !target.added) { PW.shots.addTarget(target); target.added = true; }
    flaresStep(world, dt);   // (H4: the flares in the air outlive what threw them)
    const list = world.helis;
    if (!list || !list.length) return;
    current = world;
    for (const h of list) {
      if (h.dead) continue;
      stepOne(world, h, dt);
      // (a guard: its state gone NaN or infinite by any way is set back to its last finite one, counted - stats.nanReset; one that never had
      // a finite one goes)
      const ok = Number.isFinite(h.x) && Number.isFinite(h.y) && Number.isFinite(h.vx) && Number.isFinite(h.vy) && Number.isFinite(h.tilt) && Number.isFinite(h.coll);
      if (ok) h.lastOk = { x: h.x, y: h.y, vx: h.vx, vy: h.vy, tilt: h.tilt, coll: h.coll, cmdTilt: Number.isFinite(h.cmdTilt) ? h.cmdTilt : h.tilt, cmdColl: Number.isFinite(h.cmdColl) ? h.cmdColl : h.coll };
      else { stats.nanReset += 1; if (h.lastOk) { Object.assign(h, h.lastOk); h.vx = 0; h.vy = 0; } else h.dead = true; }
    }
    for (let q = list.length - 1; q >= 0; q -= 1) if (list[q].dead) list.splice(q, 1);
  }

  // ---- Drawn: side on, in its side's paint - the cabin and its door, the cockpit's glass, the tail boom up to its fin, the tail
  // rotor a blur, the main rotor a flickering line over its hub, the skids under it; leaning as it leans ----
  const STYLES = { modern: [96, 104, 82], asian: [88, 98, 104], gothic: [84, 90, 98] };
  const GLASS = [70, 92, 108], DARK = [34, 36, 38], BLADE = [40, 40, 42];
  const rgbS = (c, k = 1) => `rgb(${Math.min(255, c[0] * k) | 0},${Math.min(255, c[1] * k) | 0},${Math.min(255, c[2] * k) | 0})`;
  // (its shape in design cells, u along it (nose +), v up from its skids: what colour at (u, v), or null)
  function art(h, u, v) {
    const base = STYLES[h.style] || STYLES.modern;
    // cabin and cockpit: a rounded box from the tail's root to the nose
    if (u > -40 && u < 112 && v > 14 && v < 54) {
      const nose = u > 80 ? (u - 80) / 32 : 0, topV = 54 - nose * nose * 22, botV = 14 + nose * nose * 14;
      if (v < topV && v > botV) {
        if (u > 74 && v > 34 && v < topV - 3) return GLASS;                 // the cockpit's glass
        if (u > 10 && u < 52 && v > 20 && v < 46) return u === 11 || u === 51 ? DARK : [base[0] * 0.85, base[1] * 0.85, base[2] * 0.85];   // the cabin door
        return v > topV - 4 ? [base[0] * 1.15, base[1] * 1.15, base[2] * 1.15] : base;
      }
    }
    if (u > -40 && u < 60 && v >= 54 && v < 62) return DARK;              // the engines' hump
    if (u >= -2 && u <= 2 && v >= 62 && v <= 66) return DARK;             // the mast
    if (u <= -40 && u > -158 && v > 34 && v < 46 - (u + 40) * -0.02) return base;   // the tail boom
    if (u <= -150 && u > -166 && v > 34 && v < 72) return base;           // the fin
    if (v >= 0 && v <= 3 && u > -20 && u < 90) return DARK;               // the skids
    if ((u === -6 || u === 60) && v > 3 && v <= 14) return DARK;           // their struts
    return null;
  }
  function draw(renderer) {
    const world = renderer.world || current;
    const list = world && world.helis;
    if (!list || !list.length) return;
    const { ctx, camera } = renderer;
    const z = camera.zoom, cell = Math.max(1, Math.round(z));
    const now = (typeof performance !== 'undefined' ? performance.now() : 0) / 1000;
    for (const h of list) {
      if (h.dead) continue;
      const c = Math.cos(h.tilt + h.spin), s = Math.sin(h.tilt + h.spin), f = h.facing;
      const put = (u, v, col) => {
        // (design cells to the world, over the unit scale)
        const bu = uc(u) * f, bv = -uc(v);
        const wx = h.x + bu * c - bv * s, wy = h.y + bu * s + bv * c;
        ctx.fillStyle = typeof col === 'string' ? col : rgbS(col);
        ctx.fillRect(Math.round((wx - camera.x) * z), Math.round((wy - camera.y) * z), cell, cell);
      };
      const stepD = Math.max(1, Math.round(KU / Math.max(1, z)));
      for (let v = -2; v <= 74; v += stepD) for (let u = -168; u <= 114; u += stepD) { const col = art(h, u, v); if (col) put(u, v, col); }
      // (the main rotor: a flickering line through its hub, as long as its disc; the tail rotor a blurred disc)
      const blink = (Math.floor(now * 24) & 1) ? 0.6 : 1;
      for (let u = -114; u <= 114; u += stepD) put(u, 67, rgbS(BLADE, blink + (Math.abs(u) > 100 ? 0.3 : 0)));
      for (let a = 0; a < 6; a += 1) { const t = now * 40 + a; put(-158 + Math.cos(t) * 9, 52 + Math.sin(t) * 9, BLADE); }
    }
  }
  const before = PW.drawUnitsHook;
  PW.drawUnitsHook = (renderer) => { if (before) before(renderer); draw(renderer); };

  PW.helis = { create, step, draw, hover, flyTo, land, hurt, blast, target, stats, windAt, board, fastRope, door, command, key, pickUp, unload, CARRY, ROPE_MIN, ROPE_MAX, SLIDE, METRE, GUN_REACH, DOOR_GUNS,
    LENGTH, ROTOR, TALL, HUB_UP, CRUISE, TILT_MAX, TMAX, PILOT_LAG, CRUISE_H, ROCKETS, ROCKET_REACH, FLARES, FLARE_DECOY, FLARE_WARN, REARM_SECS };
})();
