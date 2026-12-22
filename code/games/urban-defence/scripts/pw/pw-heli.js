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
  if (PW.HELIS === undefined) PW.HELIS = false;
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
  const DAMAGE = { bullet: 2, cannon: 25, he: 120, ap: 120, missile: 300, rocket: 150, interceptor: 120, patriot: 300, lrm: 400 };
  const WRECKED = { radius: sc(18), power: 1.2, ignite: 0.5 };
  const stats = { created: 0, crashed: 0, shotDown: 0, downwash: 0, roped: 0, ropeDrops: 0 };
  // ---- H2: the cabin and the fast-rope (the user's 12-21: troops dropped in by a dangling rope, sliding down it) ----
  const METRE = uc(13.9);       // cells a metre at the unit scale (the trooper's 1.8 m in 25 design cells)
  const CARRY = 5;              // ground troopers it carries
  const ROPE_MIN = 3 * METRE, ROPE_MAX = 18 * METRE;   // its skids' height over the ground it fast-ropes from (real: 3-18 m)
  const SLIDE = 4 * METRE;      // cells/s a man slides down, braking (real: about 4 m/s)
  const ROPE_GAP = 1;           // s between men on the rope
  const HANDS = uc(20);         // design cells from a man's hands on the rope to his feet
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
        u.y = yy; u.slide = null; u.heli = null; u.onGround = true; u.fallFrom = u.y; stats.roped += 1;
        if (PW.units && PW.units.order) PW.units.order(world, u, { type: 'hold' });
        if (u.game) u.game.order = { type: 'hold' };
      }
    }
    f.sliding = f.sliding.filter((u) => u.slide && !u.dead);
    // (all down: the rope let go, falling from the door; it hovers on)
    if (!f.queue.length && !f.sliding.length) { PW.rope.release(world, f.rope); h.fastRope = null; }
  }
  // (its cabin's men carried with it - for the rounds and the eyes that look for them, where it is)
  function carry(h) { for (const u of h.cabin || []) if (!u.dead) { u.x = h.x; u.y = Math.round(h.y - uc(16)); } }
  const flyTo = (h, x) => { h.mode = 'to'; h.tx = x; };
  // (land: on the flattest ground within LAND_LOOK of where it is told - its rotor's width of it level within half its hub's height,
// or the levellest there is: a pilot does not set down on a slope its blades would strike)
const LAND_LOOK = sc(400);
function land(h, x) {
  const world = current, x0 = Math.round(x ?? h.x);
  let best = x0, bestRise = Infinity;
  if (world) for (let d = 0; d <= LAND_LOOK; d += sci(8)) for (const s of d ? [1, -1] : [1]) {
    const cx = x0 + s * d; let lo = Infinity, hi = -Infinity, wet = false;
    for (let u = -ROTOR / 2; u <= ROTOR / 2; u += sci(4)) { const g = groundAt(world, cx + u); lo = Math.min(lo, g); hi = Math.max(hi, g); if (!solid(world, cx + u, g)) wet = true; }
    if (wet) continue;   // (never on water: a lake's flat face is no ground)
    if (hi - lo < bestRise - 1) { bestRise = hi - lo; best = cx; }
    if (bestRise <= HUB_UP * 0.25) break;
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
  // (the highest ground under its way the next LOOK cells, the way it goes)
  function highAhead(world, h, dir) {
    let hi = groundAt(world, h.x);
    for (let d = 0; d <= LOOK; d += sci(16)) hi = Math.min(hi, groundAt(world, h.x + dir * d));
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
    const g = G(), [wx, wy] = windAt(world, h.x, h.y - HUB_UP);
    let txv = 0, tyv = 0;
    if (h.mode === 'hover') {
      txv = Math.max(-CRUISE, Math.min(CRUISE, (h.tx - h.x) * 0.8));
      tyv = Math.max(-sc(80), Math.min(sc(80), (h.ty - h.y) * 1.0));
    } else if (h.mode === 'to') {
      const dir = Math.sign(h.tx - h.x) || h.facing;
      const want = highAhead(world, h, dir) - CRUISE_H;
      // (slower on while it has far to climb - a pilot does not fly into a mountain's flank at cruise)
      const climb = Math.max(0, h.y - want);
      txv = Math.max(-CRUISE, Math.min(CRUISE, (h.tx - h.x) * 0.6)) * Math.max(0.12, 1 - climb / sc(240));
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
    if (Math.abs(txv) > sc(10)) h.facing = Math.sign(txv);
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
    h.dead = true;
    if (PW.explode) PW.explode(world, world.particles, { x: h.x, y: h.y - uc(20), ...WRECKED });
  }
  function hurt(world, h, amount, cause) {
    if (h.dead || h.down || !(amount > 0)) return;
    h.hp -= amount; h.hurtBy = cause;
    if (h.hp <= 0) { h.hp = 0; h.down = true; h.vx += (Math.random() - 0.5) * sc(30); stats.shotDown += 1; }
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
        if (h.dead || h === s.from) continue;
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
    return Math.abs(u + uc(30)) < LENGTH / 2 - uc(10) && v > uc(8) && v < uc(50) && (u > -uc(40) || v > uc(26));
  }

  function step(world, dt) {
    if (PW.shots && PW.shots.addTarget && !target.added) { PW.shots.addTarget(target); target.added = true; }
    const list = world.helis;
    if (!list || !list.length) return;
    current = world;
    for (const h of list) if (!h.dead) stepOne(world, h, dt);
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

  PW.helis = { create, step, draw, hover, flyTo, land, hurt, blast, target, stats, windAt, board, fastRope, door, CARRY, ROPE_MIN, ROPE_MAX, SLIDE, METRE,
    LENGTH, ROTOR, TALL, HUB_UP, CRUISE, TILT_MAX, TMAX, PILOT_LAG, CRUISE_H };
})();
