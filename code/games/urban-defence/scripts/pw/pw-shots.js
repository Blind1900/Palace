'use strict';
// Rounds in flight (N77): every shot fired in the world - a trooper's rifle bullet, a tank's shell,
// a mech's cannon round, a missile off a jet's rail or a launcher - is a body moving through it:
// launched from its muzzle at its speed, slowed by the air, pulled down by gravity (a missile
// flying on its motor and steering for its mark until its fuel is spent), and followed cell by
// cell along its path each tick, so nothing it passes is skipped however fast it goes. It strikes
// the first thing in its way:
//   - a unit (tanks now; troopers, mechs and jets as they come - see addTarget), by the unit's own
//     pixels, not a box round it;
//   - the world's cells. Smoke and dust it passes; glass it goes through, shattering the pane;
//     water slows it hard and soon stops it, a splash where it goes in. Anything else it strikes
//     by the cell's hardness: a round that hits a cell with more than the cell can take breaks it
//     out - thrown on ahead of it as debris, in the cell's colours - and goes on, the slower; one
//     with less stops there (sparks off steel and stone, a puff of dust off earth), or glances off
//     a hard face it meets at a slant. A bullet chips soil, brick and plaster and stops in steel;
//     an armour-piercing dart bores through metres of earth or a wall's thickness of concrete;
//     bedrock and a core's god-metal stop anything, and a building going up shrugs off all but a
//     blast.
//   - an explosive round (a tank's HE shell, a cannon round, a missile) bursts where it strikes,
//     in the last open cell before it: PW.explode, the world's own blast.
// Speeds are the game's - a quarter to a sixth of the real - so a round is seen crossing the
// screen; a cell is 7 cm. Our own code throughout.
(function () {
  const PW = window.PW;
  const { M, ID_MASK } = PW;
  const FENCE = PW.FLAG.FENCE || 0;   // (N89: a base's fences and T-walls - WGM's flag)
  const { hardness, breaksTo, phase, open } = PW.mat;
  // (the game's scale - pw-core's PW.SCALE: every length and rate in cells is today's over k, sc a
  // float, sci whole cells never under 1; k = 1 as before. The numbers in the comments are k = 1's)
  const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);

  // The rounds (speed: cells/s at the muzzle; drag: of its speed lost a second to the air; punch:
  // what it breaks through, in cells' hardness - see bore; blast: [radius, power] where it bursts;
  // damage: what a direct hit does to a vehicle's armour - see the vehicles; tracer: its streak's
  // colour and length in cells; life: seconds it flies at most; ignite: its burst's share of what sets
  // a room on fire - two missiles, three tank shells - see pw-heat's room fires, the user's Q17).
  const KINDS = {
    // a rifle round (5.56 / 7.62 mm)
    bullet: { speed: sc(2400), drag: 0.35, punch: 0.33, damage: 0, tracer: [255, 232, 160], len: sc(9), life: 2, brush: true },
    // a tank's armour-piercing fin-stabilised dart (APFSDS): very fast, flat, boring through
    // (punch 9 -> 12: more of a building taken by each - the user's 12-19, turn 300)
    ap: { speed: sc(5200), drag: 0.02, punch: 12, damage: 60, tracer: [255, 222, 150], len: sc(30), life: 5 },
    // a tank's high-explosive shell
    // (bigger - the user's, 12-13: tank shells and launchers' rockets blow bigger, to even out the
    // heaps of debris that building and battle leave: radius 18, power 1.0 - 9 and 0.9 before. Three
    // at the crest of a heap 15 rows high and 57 wide leave it 7 high if loose debris, 8 if packed
    // rubble; they left it 11 and 10-11. ?scale=2, seed 7, i10ps/pt-blastheap.js)
    // (bigger again, and further - the user's 12-19, turn 301: tanks shoot further, their shells blow bigger:
    // radius 18 -> 26, power 1.0 -> 1.15; its flight a second longer for the reach)
    he: { speed: sc(4000), drag: 0.04, blast: [sc(26), 1.15], ignite: 0.35, damage: 22, tracer: [255, 196, 120], len: sc(24), life: 7 },
    // a mech's (or a turret's) autocannon round: a small high-explosive one
    // (bigger - the user's 12-19, turn 300: mechs' rounds take more of a building: radius 3.5 -> 5, power 0.45 -> 0.6)
    cannon: { speed: sc(3000), drag: 0.1, blast: [sc(5), 0.6], ignite: 0.08, damage: 4, tracer: [255, 210, 140], len: sc(14), life: 4, brush: true },
    // (N142, the user's: missiles' and rockets' blasts medium - 32 cells, the medium blast)
    // a missile: thrown off its rail at `launch`, then flown on its motor (thrust, for burn seconds)
    // up to its speed, turning for its mark at up to `turn` rad/s; it leaves a trail of smoke. (Its fins
    // 5 rad/s - 3.2 before the user's guidance, 2026-12-06: flying its collision course a jet's missile
    // dived on a tank driving away 190 cells off and 90 under it too late at 3.2, and passed over it)
    missile: { speed: sc(1500), launch: sc(340), thrust: sc(2600), burn: 4, turn: 5, drag: 0.05, blast: [sc(32), 1.3], ignite: 0.5, damage: 45, len: sc(7), life: 12, missile: true },
    // a launcher's artillery rocket (a salvo's - Grad, MLRS): off its tube at its speed, flying
    // straight on its motor a moment, then on a high arc, unguided, to burst where it comes down
    // (bigger - the user's, 12-13, as the tank's shell: radius 44, power 1.2 - 32 and 1.1 before, the
    // medium blast. Three at the crest of that heap leave it 3 high if loose, 4 if packed; they left
    // it 4 and 6)
    // (and bigger again - the user's 12-19, turn 301: radius 44 -> 56, power 1.2 -> 1.35)
    rocket: { speed: sc(1100), launch: sc(1100), thrust: 0, burn: 0.8, turn: 0, drag: 0.004, blast: [sc(56), 1.35], ignite: 0.4, damage: 40, len: sc(6), life: 30, missile: true },
    // a helicopter's 70 mm rocket from its pods (H4 - board/HELICOPTERS-PLAN-ps.md 4): off its tube fast, its motor a moment holding it
    // flat, unguided, a little scatter, a burst well under an artillery rocket's - close fire on a tank, a gun, men in the open
    hrocket: { speed: sc(1900), launch: sc(1500), thrust: sc(2400), burn: 0.6, turn: 0, drag: 0.01, blast: [sc(14), 0.9], ignite: 0.3, damage: 30, len: sc(5), life: 6, missile: true },
    // THE LONG-RANGE MISSILE (the user's 12-19 prompted options: an offer, fired only from a missile launcher - PW.defence.lrm): a launcher's
    // rocket's high arc, slower and further, a blast about twice a tank shell's that opens every sealed core in its reach (the one core
    // rule) - and tough: it takes HITS interceptor bursts to bring down. All along its path an ORANGE trail of light and smoke, both sides see
    lrm: { speed: sc(1300), launch: sc(1300), thrust: 0, burn: 1.2, turn: 0, drag: 0.003, blast: [sc(52), 1.6], ignite: 0.6, damage: 120, len: sc(10), life: 60, missile: true, hits: 2, orange: true, pierce: true },
    // interceptors (N90, the user's Iron Dome and Patriot): fast, turning hard for the threat they
    // were launched at - led, where it will be - and bursting beside it on their proximity fuse,
    // destroying it more often than not (kill: the share of their bursts that do). Each climbs off its
    // launcher as it was laid for `climb` seconds before it pitches over for its mark - clear of the
    // towers round a town's battery, as a vertical launch is
    interceptor: { speed: sc(2000), launch: sc(500), thrust: sc(5000), burn: 4, turn: 7, drag: 0.02, blast: [sc(5), 0.5], damage: 20, len: sc(6), life: 8, missile: true, prox: sc(16), kill: 0.85, climb: 0.45 },
    patriot: { speed: sc(2400), launch: sc(400), thrust: sc(4000), burn: 6, turn: 4.5, drag: 0.01, blast: [sc(9), 0.9], damage: 100, len: sc(9), life: 12, missile: true, prox: sc(22), kill: 0.85, climb: 0.45 },
  };
  // (water's drag is a share kept per cell: a cell k times longer keeps it k times over - 0.8 ** 1 is
  // 0.8 exactly)
  const WATER_DRAG = 0.8 ** K;  // of a round's speed kept per cell of water it goes through
  const SINKS = sc(260);        // cells/s: slower than this in water, it has stopped
  const GLANCE = 0.3;           // a hard face struck at a slant shallower than this (sine) glances a round off
  const GLANCE_KEEP = 0.55;     // of its speed a glancing round keeps
  const GLASS_KEEP = 0.9;       // ... and one through a pane of glass
  const BREAK_COST = 0.02;      // punch a broken cell costs beyond its hardness
  const CHIP = 1 / (K * K);     // chance a round stopped in a cell breaks it out, past k = 1 (an area's: see bore)

  const stats = { fired: 0, flying: 0, struck: 0, units: 0, broke: 0, glanced: 0, splashed: 0, glass: 0, burst: 0, sank: 0, gone: 0, coresHit: 0, vaultChips: 0 };
  // (deterministic: no two rounds fly quite alike, the same in every run)
  let seq = 0;
  const rnd = () => (PW.hash3(seq++, 0x5107, 0x2c3) & 0xffff) / 65536;
  const F = () => PW.PARTICLE;
  const G = () => PW.GRAVITY || sc(260);

  // ---- Who can be hit ---------------------------------------------------------------------------
  // A target: { hit(world, shot, x0, y0, x1, y1) -> { f, x, y, ref, part } | null - the first of its
  // units the round's path this tick strikes, f the share of the way along it; strike(world, ref,
  // shot, x, y, part) -> true when the round stops there }.
  const targets = [];
  function addTarget(t) { if (t && !targets.includes(t)) targets.push(t); }
  if (PW.tanks && PW.tanks.target) addTarget(PW.tanks.target);

  // ---- Firing -------------------------------------------------------------------------------------
  // spec: { kind, x, y (the muzzle), dx, dy (which way: need not be a unit), side, from (the unit
  // firing: never struck by its own round), target (a missile's mark: anything with x, y - read
  // each tick, so a moving mark is followed - and aimDy, how far above its y to aim), spread
  // (radians: the round leaves within half of it either side), vx0, vy0 (the firer's own way) }
  function fire(world, spec) {
    const kind = KINDS[spec.kind] ? spec.kind : 'bullet', k = KINDS[kind];
    let dx = spec.dx ?? 1, dy = spec.dy ?? 0;
    const d = Math.hypot(dx, dy) || 1;
    dx /= d; dy /= d;
    if (spec.spread) {
      const a = (rnd() - 0.5) * spec.spread, c = Math.cos(a), s = Math.sin(a);
      [dx, dy] = [dx * c - dy * s, dx * s + dy * c];
    }
    const speed = spec.speed ?? (k.missile ? k.launch : k.speed);
    const shot = { kind, k, x: spec.x, y: spec.y, vx: dx * speed + (spec.vx0 || 0), vy: dy * speed + (spec.vy0 || 0),
      e: k.punch || 0, side: spec.side || null, from: spec.from || null, target: spec.target || null, aimDy: spec.aimDy || 0,
      age: 0, fuel: k.burn || 0, run: 0, wet: false, done: false, n: seq, id: stats.fired, look: spec.look || null, x0: spec.x, y0: spec.y,
      tier: Math.max(1, spec.tier | 0 || 1),
      // (its top speed on its motor: its kind's, or what it was fired at if more - a launcher's rocket
      // laid past the high arc's reach, the user's no-range-limit of 12-17)
      top: Math.max(k.speed || 0, spec.speed || 0),
      // (THREE LAYERS: the building whose back-grid cell stands where it is fired from - the one the
      // shooter stands in front of, or in: its rounds pass it - the plan's pass rule, PS's half)
      pass: passAt(world, spec.x, spec.y),
      // (and fired by a man inside a building - its id: the round flies on the back grid's cells, its
      // walls and slabs stop it, till it goes out of it by a window or a hole - see insideHit)
      inside: spec.inside ?? ((spec.from && spec.from.inside) || 0) };
    (world.shots || (world.shots = [])).push(shot);
    stats.fired += 1;
    return shot;
  }

  const passAt = (world, x, y) => { const g = world.backGrid; if (!g) return 0; const o = PW.getOwner(g, Math.floor(x), Math.floor(y)); return o > 0 && o < 50000 ? o : 0; };
  // ---- Flight -------------------------------------------------------------------------------------
  let stepping = null;
  function step(world, dt) {
    // (the bursts of drawn rounds where they struck: see draw)
    if (world.shotHits && world.shotHits.length) { for (const h of world.shotHits) h.age += dt; while (world.shotHits.length && world.shotHits[0].age > HIT_FOR) world.shotHits.shift(); }
    const list = world.shots;
    if (!list || !list.length) { stats.flying = 0; return; }
    stepping = world;
    let w = 0;
    for (let q = 0; q < list.length; q += 1) {
      const s = list[q];
      if (!s.done) {
        const gone = stats.gone;
        fly(world, s, dt);
        // (a round drawn as the user drew it bursts as drawn where it struck - not gone off the world)
        if (s.done && s.look && stats.gone === gone) {
          const sp = Math.hypot(s.vx, s.vy) || 1;
          (world.shotHits || (world.shotHits = [])).push({ x: s.x, y: s.y, ux: s.vx / sp, uy: s.vy / sp, look: s.look, age: 0 });
          if (world.shotHits.length > 96) world.shotHits.shift();
        }
      }
      if (!s.done) list[w++] = s;
    }
    list.length = w;
    stats.flying = w;
    stepping = null;
  }
  function fly(world, s, dt) {
    const { k } = s;
    s.age += dt;
    if (s.age > k.life) { s.done = true; stats.gone += 1; if (k.blast && k.missile) burst(world, s, s.x, s.y); return; }
    if (k.missile) steer(world, s, dt);
    // (the long-range missile's trail all its way, its motor long out: the orange light and smoke both sides see)
    if (k.orange && s.fuel <= 0) trail(world, s, dt);
    s.vy += G() * dt;
    const keep = 1 - k.drag * dt;
    s.vx *= keep; s.vy *= keep;
    const x1 = s.x + s.vx * dt, y1 = s.y + s.vy * dt;
    s.px = s.x; s.py = s.y;
    if (travel(world, s, x1, y1) && !s.done) { s.x = x1; s.y = y1; }
    s.run += Math.hypot(s.x - s.px, s.y - s.py);
    if (s.y > world.height + sc(20) || s.x < -sc(200) || s.x > world.width + sc(200)) { s.done = true; stats.gone += 1; }
    // (an interceptor's proximity fuse: passing close enough to what it was launched at - the nearest
    // it came all this tick, the two closing faster than a tick's step - it bursts, and, a round of
    // the fuse's share, destroys it)
    if (!s.done && k.prox && s.target && !s.target.done && !s.target.dead) {
      const t = s.target, [tvx, tvy] = velOf(t);
      const rx = s.x - t.x, ry = s.y - (t.y - (s.aimDy || 0)), dx = (s.vx - tvx) * dt, dy = (s.vy - tvy) * dt;
      // (r: where it is from its mark now; it was r - d a tick ago)
      const u = Math.max(0, Math.min(1, ((rx - dx) * -dx + (ry - dy) * -dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(rx - dx + dx * u, ry - dy + dy * u) < k.prox) {
        burst(world, s, s.x, s.y);
        if (t.k && (PW.hash3(s.n, 0x1e, 0x77) & 1023) / 1023 < k.kill) { t.hitsTaken = (t.hitsTaken || 0) + 1; if (t.hitsTaken >= (t.k.hits || 1)) intercepted(world, t); else stats.lrmHit = (stats.lrmHit || 0) + 1; }
      }
    }
    // (what it was launched at gone - destroyed by another - it destroys itself up in the sky: at
    // once if it is well up, else once it is; its motor out and its mark getting further off - it
    // missed - the same)
    if (!s.done && k.prox) {
      const t = s.target, gone = !t || t.done || t.dead;
      if (gone) {
        const xi = Math.max(0, Math.min(world.width - 1, Math.floor(s.x)));
        if (!(s.fuel > 0) || s.y < world.groundTop[xi] - SELF_DESTRUCT) burst(world, s, s.x, s.y);
      } else if (!(s.fuel > 0)) {
        const d = Math.hypot(s.x - t.x, s.y - t.y);
        if (d > s.dPrev) burst(world, s, s.x, s.y);
        else s.dPrev = d;
      }
    }
  }
  const SELF_DESTRUCT = sc(150);  // cells over the ground an interceptor that has lost its mark must be to burst
  // (the way and speed of a mark: a round in flight, a jet, a tank driving, a trooper running)
  function velOf(t) {
    if (t.k) return [t.vx, t.vy];
    if (t.kind === 'jet' && PW.jets) { const h = PW.jets.heading(t); return [Math.cos(h) * t.v, -Math.sin(h) * t.v]; }
    if (Number.isFinite(t.vx)) return [t.vx, t.vy || 0];
    if (Number.isFinite(t.v)) return [t.v * Math.cos(t.angle || 0), 0];
    return [0, 0];
  }
  // (where a guided round steers for: its mark - led, where the mark will be when it gets there at
  // its own speed, the meeting worked out; a round falling free, its fall too)
  function aimOf(s) {
    const t = s.target;
    let tx = t.x, ty = t.y - (s.aimDy || 0);
    const [tvx, tvy] = velOf(t);
    if (tvx || tvy) {
      // (tau: when the two meet - |D + V tau| = S tau, S its own speed)
      const Dx = tx - s.x, Dy = ty - s.y, S = Math.max(sc(300), Math.hypot(s.vx, s.vy), s.fuel > 0 ? s.k.speed * 0.8 : 0);
      const a = tvx * tvx + tvy * tvy - S * S, b = 2 * (Dx * tvx + Dy * tvy), c = Dx * Dx + Dy * Dy;
      let tau = a < -1e-6 ? (-b - Math.sqrt(Math.max(0, b * b - 4 * a * c))) / (2 * a) : Math.sqrt(c) / S;
      tau = Math.max(0, Math.min(3, tau));
      tx += tvx * tau; ty += tvy * tau;
      if (t.k && !(t.fuel > 0)) ty += 0.5 * G() * tau * tau;
    }
    return [tx, ty];
  }
  // A threat in flight destroyed by an interceptor's burst: its warhead goes up in the sky, and what
  // is left of it falls, burning.
  function intercepted(world, t) {
    if (t.done) return;
    t.done = true; t.intercepted = true;
    stats.intercepted = (stats.intercepted || 0) + 1;
    if (PW.explode) PW.explode(world, world.particles, { x: t.x, y: t.y, radius: sc(5), power: 0.5 });
    const particles = world.particles, fl = F();
    if (particles) for (let k = 0; k < 8; k += 1) particles.spawn(t.x, t.y, t.vx * 0.2 + (rnd() - 0.5) * sc(120), t.vy * 0.2 - rnd() * sc(60), M.DEBRIS | PW.DEBRIS_KIND.METAL << 6, 0, fl.LAND, 6);
  }
  // Its guidance (the user's, 2026-12-06: guided missiles fly a collision course and strike what they
  // steer for - proportional navigation): it turns PN times as fast as the line from it to its mark
  // turns, so that line stops turning and the two meet; and besides, by PN_BEAR a second of how far its
  // nose is off the meeting point (aimOf) - which a line not yet turning says nothing of, its nose
  // pointed away off its rail, and which on a collision course is nothing. No faster than its fins
  // turn it. (It flew straight at the meeting point before: too fast to turn in at the end, it passed
  // over a small mark - over the tank at its real size, 1.5x smaller, and burst on the ground beyond)
  const PN = 4, PN_BEAR = 1.2;
  const wrap = (d) => { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
  function guide(s, a, dt) {
    const t = s.target, los = Math.atan2(t.y - (s.aimDy || 0) - s.y, t.x - s.x);
    const rate = s.los === undefined ? 0 : wrap(los - s.los) / dt;
    s.los = los;
    const [tx, ty] = aimOf(s), off = wrap(Math.atan2(ty - s.y, tx - s.x) - a);
    const turn = (PN * rate + PN_BEAR * off) * dt;
    return a + Math.max(-s.k.turn * dt, Math.min(s.k.turn * dt, turn));
  }
  // A missile on its motor: turning for its mark, speeding up to its speed, its smoke trailing.
  function steer(world, s, dt) {
    const { k } = s;
    if (s.fuel <= 0) {
      // (its motor burnt out, an interceptor still steers on its fins for what it was launched at -
      // turning its way, no faster)
      if (k.prox && s.target && !s.target.done && !s.target.dead) {
        const sp = Math.hypot(s.vx, s.vy), a = guide(s, Math.atan2(s.vy, s.vx), dt);
        s.vx = Math.cos(a) * sp; s.vy = Math.sin(a) * sp;
      }
      return;
    }
    s.fuel -= dt;
    const sp = Math.hypot(s.vx, s.vy);
    let a = Math.atan2(s.vy, s.vx);
    // (it clears its rail - an interceptor its launcher's surroundings - before it turns; an
    // interceptor whose mark is gone flies on straight)
    if (s.target && s.age > (k.climb || 0.2) && !(k.prox && (s.target.done || s.target.dead))) a = guide(s, a, dt);
    // (its motor holds it up against gravity as it flies: what gravity takes, the motor gives)
    const v = Math.min(s.top || k.speed, sp + k.thrust * dt);
    s.vx = Math.cos(a) * v; s.vy = Math.sin(a) * v - G() * dt;
    trail(world, s, dt);
  }
  // (the smoke it leaves all along the way it flew this tick - a ribbon of smoke pixels, rising and
  // drifting on the wind, thinning - and the flame at its tail)
  const TRAIL_TONES = [[200, 197, 192], [176, 172, 167], [150, 146, 141]];
  const TRAIL_ORANGE = [[255, 150, 60], [236, 118, 46], [190, 110, 70]];   // (the long-range missile's - see KINDS.lrm)
  // (kept at k: one smoke pixel - a cell - to so many cells of its path, the ribbon as dense in cells)
  const TRAIL_EVERY = 1.6;      // cells of its path to each pixel of its smoke
  const MISSILE_LEN = sci(6), FLAME_LEN = sci(2);   // cells: a missile's body drawn, and its flame behind it
  function trail(world, s, dt) {
    const particles = world.particles;
    if (!particles) return;
    const sp = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / sp, uy = s.vy / sp, fl = F();
    const big = s.k.orange ? 2 : 1;   // (the long-range missile's trail twice as dense and wide, and lit - seen across the map; three times cost the frame rate)
    const run = sp * dt, n = Math.min(40 * big, Math.ceil(run * big / TRAIL_EVERY));
    const tones = s.k.orange ? TRAIL_ORANGE : TRAIL_TONES;
    if (s.k.orange) for (let q = 0; q < 2; q += 1) particles.spawn(s.x - ux * (MISSILE_LEN + run * q / 2), s.y - uy * (MISSILE_LEN + run * q / 2), (rnd() - 0.5) * sc(6), -sc(2), 0, PW.abgr(255, 160, 70), fl.GLOW, 0.9 + rnd() * 0.6, 0, 900);
    for (let q = 0; q < n; q += 1) {
      const back = MISSILE_LEN + run * q / n, t = tones[Math.floor(rnd() * 3)], w = (rnd() - 0.5) * sc(2.2) * big;
      particles.spawn(s.x - ux * back - uy * w, s.y - uy * back + ux * w, (rnd() - 0.5) * sc(10), -sc(3) - rnd() * sc(6), 0,
        PW.abgr(t[0], t[1], t[2], 200), fl.SMOKE | fl.THIN, 2.5 + rnd() * 3);
    }
    particles.spawn(s.x - ux * sc(4), s.y - uy * sc(4), -ux * sc(60), -uy * sc(60), 0, PW.abgr(255, 214, 120), fl.GLOW, 0.06, 0, 1100);
  }

  // Its path this tick, (s.x, s.y) to (x1, y1), cell by cell - each cell it enters, in order, and
  // the share of the way along it is - against the units on it, and the world's cells. (True when
  // it went all the way; where it stopped or glanced off, it is left there.)
  function travel(world, s, x1, y1) {
    const x0 = s.x, y0 = s.y;
    const { mat, width: W, height: H } = world, back = world.backGrid || null;
    // (a round inside a building meets only the men inside it - no vehicle, nothing in the street: see
    // PW.troops' target)
    const within = s.inside && back !== null;
    let unit = null;
    for (const t of targets) {
      if (within && !(PW.troops && t === PW.troops.target)) continue;
      const h = t.hit(world, s, x0, y0, x1, y1);
      if (h && (!unit || h.f < unit.f)) { unit = h; unit.by = t; }
    }
    let cx = Math.floor(x0), cy = Math.floor(y0), lx = cx, ly = cy;
    const dx = x1 - x0, dy = y1 - y0, sx = dx > 0 ? 1 : -1, sy = dy > 0 ? 1 : -1;
    const tdx = dx ? Math.abs(1 / dx) : Infinity, tdy = dy ? Math.abs(1 / dy) : Infinity;
    let tx = dx ? (dx > 0 ? cx + 1 - x0 : x0 - cx) * tdx : Infinity, ty = dy ? (dy > 0 ? cy + 1 - y0 : y0 - cy) * tdy : Infinity;
    for (let guard = 0; guard < 4096; guard += 1) {
      let f;
      if (tx < ty) { if (tx > 1) break; f = tx; cx += sx; tx += tdx; } else { if (ty > 1) break; f = ty; cy += sy; ty += tdy; }
      if (unit && unit.f <= f) { strikeUnit(world, s, unit); return false; }
      if (cx < 1 || cx >= W - 1 || cy >= H - 1) { s.done = true; stats.gone += 1; return false; }
      if (cy < 0) { lx = cx; ly = cy; continue; }            // (over the top of the world: open sky)
      // (inside a building: its cells, till it goes out of it - then a round in the street, from here)
      if (s.inside && back !== null) {
        const how = insideHit(world, back, s, cx, cy, lx, ly);
        if (how === 'end') return false;
        if (how === 'held') { s.x = lx + 0.5; s.y = ly + 0.5; return false; }
        if (how === 'on') { lx = cx; ly = cy; continue; }
        s.inside = 0;
      }
      const i = cy * W + cx, id = mat[i] & ID_MASK;
      if (open[id]) {
        // (N117: a rifle round or a cannon round through a tree, or an enemy's ornament - see brush)
        if (s.k.brush && brush(world, s, cx, cy, lx, ly)) return false;
        // (and a missile or a rocket into a standing tree - see treeCatch)
        if (s.k.missile && !s.k.prox && treeCatch(world, s, cx, cy, lx, ly)) return false;
        // (THREE LAYERS: open in front - the building behind, in the back grid, if it is one it may hit)
        if (back) {
          const how = backHit(world, back, s, cx, cy, lx, ly);
          if (how === 'end') return false;
          if (how === 'held') { s.x = lx + 0.5; s.y = ly + 0.5; return false; }
        }
        lx = cx; ly = cy; continue;
      }
      if (id === M.WATER) {
        if (!s.wet) { s.wet = true; splash(world, s, cx, cy); if (s.k.blast) { burst(world, s, lx + 0.5, ly + 0.5); return false; } }
        s.vx *= WATER_DRAG; s.vy *= WATER_DRAG;
        if (Math.hypot(s.vx, s.vy) < SINKS) { s.done = true; s.x = cx + 0.5; s.y = cy + 0.5; stats.sank += 1; return false; }
        lx = cx; ly = cy;
        continue;
      }
      // (a match's rule - see PW.game.cover: a building's own side's rounds pass it untouched, as
      // if they went by it at another depth - nothing broken, bored, glanced off or burst)
      if (PW.game && PW.game.cover && PW.mat.phase[id] === PW.PHASE.SOLID) {
        const owner = PW.getOwner(world, cx, cy);
        if (owner > 0 && owner < 50000 && PW.game.cover(s, owner, cx, cy) === true) { stats.covered = (stats.covered || 0) + 1; lx = cx; ly = cy; continue; }
      }
      if (id === M.GLASS) { shatter(world, s, cx, cy); lx = cx; ly = cy; continue; }
      // (N89, the user's: a base's chain-link fence - its steel flagged FENCE - is mesh, rounds go
      // through it; its concrete T-walls stop them)
      if (id === M.STEEL && FENCE && (PW.getFlags(world, cx, cy) & FENCE)) { lx = cx; ly = cy; continue; }
      // (the user's 12-14: a round goes through the enemy's ruin - its rubble and debris - as by a building of
      // its own side's; its own side's ruin stops it: PW.rubbleSide)
      if (s.side && PW.RUBBLE_OF && PW.RUBBLE_OF[id]) { const rs = PW.rubbleSide(world, cx, cy); if (rs && rs !== s.side) { lx = cx; ly = cy; continue; } }
      if (!PW.mat.stopsShots[id]) { lx = cx; ly = cy; continue; }
      if (s.k.pierce) { const o2 = PW.getOwner(world, cx, cy), b2 = o2 > 0 && o2 < 50000 && world.buildings ? world.buildings[o2 - 1] : null; if (b2 && !b2.plate) { lx = cx; ly = cy; continue; } }
      stats.struck += 1;
      if (s.k.blast) { burst(world, s, lx + 0.5, ly + 0.5); return false; }
      const how = bore(world, s, cx, cy, id);
      if (how === 'on') { lx = cx; ly = cy; continue; }
      // (glanced off - it goes on from here next tick - or stopped in it)
      if (how !== 'glance') s.done = true;
      s.x = lx + 0.5; s.y = ly + 0.5;
      return false;
    }
    // (a unit struck past the last cell it crossed)
    if (unit) { strikeUnit(world, s, unit); return false; }
    return true;
  }

  // THREE LAYERS (the user's, 12-11; PS's half): a round crossing open air in front meets what stands
  // behind it in the BACK grid - the buildings. Its own side's pass it (PW.game.cover, as they always
  // did), and so does the building it was fired from in front of (s.pass); any other it strikes by the
  // same rules as a cell in front - glass shattered, mesh passed, the rest bored, glanced off or stopped
  // in, an explosive round bursting in the last open cell. 'on': it goes on; 'held': stopped or glanced
  // (on from its last open cell next tick); 'end': done (burst). Nothing there: 'on'.
  function backHit(world, back, s, x, y, lx, ly) {
    const id = back.mat[y * world.width + x] & ID_MASK;
    if (open[id] || id === M.WATER) return 'on';
    const owner = PW.getOwner(back, x, y);
    if (!(owner > 0 && owner < 50000) || owner === s.pass) return 'on';
    // (a PIERCING warhead - the long-range missile's - goes down through a building to burst on what it stands on, by its core: burst
    // on the roof, a tower's vault lay out of its blast's reach, and the missile the user asked to break stalemates opened none)
    if (s.k.pierce && !(world.buildings && world.buildings[owner - 1] && world.buildings[owner - 1].plate)) return 'on';
    if (PW.game && PW.game.cover && PW.game.cover(s, owner, x, y) === true) { stats.covered = (stats.covered || 0) + 1; return 'on'; }
    if (id === M.GLASS) { shatter(back, s, x, y); return 'on'; }
    if (id === M.STEEL && FENCE && (PW.getFlags(back, x, y) & FENCE)) return 'on';
    if (!PW.mat.stopsShots[id]) return 'on';
    stats.struck += 1; stats.struckBack = (stats.struckBack || 0) + 1;
    if (s.k.blast) { burst(world, s, lx + 0.5, ly + 0.5); return 'end'; }
    const how = bore(back, s, x, y, id);
    if (how === 'on') return 'on';
    if (how !== 'glance') s.done = true;
    return 'held';
  }
  // A round fired inside a building (s.inside) flies on the back grid's cells: what is solid there - its
  // walls, its slabs, a neighbour it bores on into - by the same rules as a cell in front, its own
  // side's passing it (PW.game.cover); open there, the middle's ground under the building stops it as
  // ground does. Into a cell of the back grid no building owns with no wall behind it - out of a broken
  // window or a hole - it is out: 'out', and goes on as a round in the street from that cell.
  function insideHit(world, back, s, x, y, lx, ly) {
    const i = y * world.width + x, id = back.mat[i] & ID_MASK;
    if (open[id]) {
      if (PW.getOwner(back, x, y) === 0 && !PW.getLayer(back, 'back', x, y)) return 'out';
      // (inside its own core's vault, sunk under the floor: the matter there is the building's, and the
      // ground in front of it - the plate it is laid in, the street's grid - is none of the round's way
      // down to its walls, floor and core. Stopped by it, the vault's grating took two rounds and no
      // more: the flip's s7, 13% of a vault, never opened)
      if (inVault(world, s.inside, x, y)) return 'on';
      const mid = world.mat[i] & ID_MASK;
      if (!PW.mat.terrain[mid] || !PW.mat.stopsShots[mid]) return 'on';
      stats.struck += 1;
      if (s.k.blast) { burst(world, s, lx + 0.5, ly + 0.5); return 'end'; }
      const how = bore(world, s, x, y, mid);
      if (how === 'on') return 'on';
      if (how !== 'glance') s.done = true;
      return 'held';
    }
    const owner = PW.getOwner(back, x, y);
    if (owner > 0 && owner < 50000 && PW.game && PW.game.cover && PW.game.cover(s, owner, x, y) === true) { stats.covered = (stats.covered || 0) + 1; return 'on'; }
    if (id === M.GLASS) { shatter(back, s, x, y); return 'on'; }
    if (id === M.STEEL && FENCE && (PW.getFlags(back, x, y) & FENCE)) return 'on';
    if (!PW.mat.stopsShots[id]) return 'on';
    stats.struck += 1; stats.struckInside = (stats.struckInside || 0) + 1;
    if (s.k.blast) { burst(world, s, lx + 0.5, ly + 0.5); return 'end'; }
    const how = bore(back, s, x, y, id);
    if (how === 'on') return 'on';
    if (how !== 'glance') s.done = true;
    return 'held';
  }
  // (a cell in the vault box - lid to bottom - of a core of building `id`)
  function inVault(world, id, x, y) {
    const b = id > 0 && world.buildings ? world.buildings[id - 1] : null;
    if (!b || !b.cores) return false;
    for (const core of b.cores) { const v = core.vault; if (v && x >= v.x0 && x <= v.x1 && y >= v.lid && y <= v.bottom) return true; }
    return false;
  }
  // A kinetic round meets a cell: it breaks it out and goes on, glances off it, or stops in it.
  function bore(world, s, x, y, id) {
    const h = hardness[id], particles = world.particles, fl = F();
    const sp = Math.hypot(s.vx, s.vy) || 1;
    // (the user's enemy cores, 2026-11-29 - the calls are WGM's PW.cores: a core out in the open dies
    // to any hit - see coreHit; a round into a sealed core's vault - its walls, floor and grating -
    // chips its share of it - see chipVault)
    if (PW.cores && PW.cores.vaultAt) {
      const vault = PW.cores.vaultAt(world, x, y);
      if (id === M.CORE && openCore(world, x, y, vault)) { coreHit(world, s, x, y); return 'stop'; }
      if (vault) { chipVault(world, s, x, y, vault); return 'stop'; }
      // (a base's MAIN core in its bunker's pit, sealed: its pit is its vault - see chipPit)
      const pit = pitAt(world, x, y);
      if (pit) { chipPit(world, s, x, y, pit); return 'stop'; }
      // (the user's 12-14 ruling, B: a round on the street's deck right over a sealed vault - the plate
      // laid over it, the vault sunk under the building behind the street - chips the vault as one into
      // it does: a man in the street rifles a sealed core open again, 3-4 rounds through its foundation)
      const back = world.backGrid;
      if (back && world.isBackGrid !== true) for (let yy = y + 1; yy <= y + DECK_OVER; yy += 1) {
        const under = PW.cores.vaultAt(back, x, yy);
        // (and over a main core's pit - the street's deck laid over the core bunker's pit: the same)
        const pit = !under && pitAt(back, x, yy, true);
        const core = under ? under.core : pit ? pit.core : null;
        if (!core) continue;
        // (an OPEN core under the deck - its vault breached, its pit opened - dies to the round, as an open
        // core does to any hit: the one rule. The deck stopped it whole, and a main core opened under the
        // street by four rounds was never killed by the fifth: PS's pitshots probe, 12-19)
        if (core.breach) {
          if (killCore(s, core, [back, world])) { stats.deckKills = (stats.deckKills || 0) + 1; return 'stop'; }
          break;
        }
        if (pit) chipPit(back, s, x, yy, pit);
        else chipVault(back, s, x, yy, under);
        stats.deckChips = (stats.deckChips || 0) + 1;
        return 'stop';
      }
    }
    // (bedrock and the god's metal take anything; a building going up shrugs off all but a blast)
    const proof = h >= 0.95 || id === M.CORE || (PW.growing && PW.growing(world, x, y));
    // (what a cell costs it is by its length: a cell k times longer, k times the cost - the same
    // metres bored at any scale. A round without the punch left for the whole of the cell stops in
    // it, breaking it out - at k = 1 always; at the game's scale, a cell k^2 times the area, one time
    // in k^2 (CHIP): the same area chipped out a round, not a 28 cm cell each time)
    const cost = (h + BREAK_COST) * K;
    if (!proof && s.e >= h * (0.6 + rnd() * 0.8) && !(K > 1 && s.e < cost && rnd() >= CHIP)) {
      breakOut(world, s, x, y, id, 0.12);
      const e0 = s.e;
      s.e -= cost;
      const keep = Math.sqrt(Math.max(0, s.e) / e0);
      s.vx *= keep; s.vy *= keep;
      // (a dart's hole is ragged: now and then the cell beside its path goes too)
      if (s.e > 2 && rnd() < 0.5) {
        const ox = Math.round(-s.vy / sp), oy = Math.round(s.vx / sp), side = rnd() < 0.5 ? 1 : -1;
        const bx = x + ox * side, by = y + oy * side, bid = PW.get(world, bx, by) & ID_MASK;
        if (PW.mat.stopsShots[bid] && hardness[bid] < 0.95 && bid !== M.CORE && hardness[bid] < s.e) breakOut(world, s, bx, by, bid, 0.08);
      }
      return s.e > 0 ? 'on' : 'stop';
    }
    // (a hard face struck at a slant: it glances off, the slower)
    const [nx, ny] = normal(world, x, y);
    const into = -(s.vx * nx + s.vy * ny) / sp;
    if (h >= 0.4 && (nx || ny) && into > 0 && into < GLANCE) {
      const d = s.vx * nx + s.vy * ny;
      s.vx = (s.vx - 2 * d * nx) * GLANCE_KEEP; s.vy = (s.vy - 2 * d * ny) * GLANCE_KEEP;
      s.e *= 0.5;
      stats.glanced += 1;
      if (particles) sparks(particles, x + 0.5, y + 0.5, s.vx * 0.2, s.vy * 0.2, 2);
      return 'glance';
    }
    // Stopped: sparks off what is hard, a puff of dust off what is not.
    if (particles) {
      if (h >= 0.4) sparks(particles, x + 0.5 - s.vx / sp, y + 0.5 - s.vy / sp, -s.vx * 0.06, -s.vy * 0.06, s.kind === 'bullet' ? 3 : 8);
      puff(particles, x + 0.5 - s.vx / sp, y + 0.5 - s.vy / sp, -s.vx / sp, -s.vy / sp, s.kind === 'bullet' ? 3 : 10, id);
    }
    return 'stop';
  }
  // A core out in the open - its vault breached or its building a ruin: unowned core matter, no planted
  // seed's (PW.cores.exposedAt) - struck by any round is destroyed: all of it there, joined to the
  // cell struck (CORE_MAX cells at most - an area's, over k^2), goes, and its death blast follows
  // (pw-cores' deathWatch, the core's cells gone from round its middle).
  const CORE_MAX = 4000 / (K * K);
  // (core matter of a core out in the open: unowned and no seed's - or still its building's, in a
  // vault breached open: what of the ball the breach left the building's is the same ball)
  const openCore = (world, x, y, vault = PW.cores.vaultAt(world, x, y)) => (vault ? !!vault.core.breach : PW.cores.exposedAt(world, x, y));
  // (a standing building's core breached open: its matter is all the core matter in its place - its
  // vault box and pw-cores' column over and under its middle, together (WGM's: core matter lies only
  // there) - the ball and what of it stands over the plate it lies on, the plate between them)
  const CORE_UP = sci(17), CORE_DOWN = sci(11), CORE_SIDE = sci(13);
  // (a core grown with its building's level - the one-core plan: its own half and streak on its record,
  // WGM's - is taken at its size, never under today's: the ball and its streaks all go to the hit that
  // kills it)
  const placeOf = (core) => {
    const v = core.vault, h = core.half, st = core.streak || 0;
    const side = h != null ? Math.max(CORE_SIDE, Math.ceil(h + st)) : CORE_SIDE, up = h != null ? Math.max(CORE_UP, Math.ceil(h + st)) : CORE_UP, down = h != null ? Math.max(CORE_DOWN, Math.ceil(h)) : CORE_DOWN;
    return { x0: Math.min(v.x0, core.x - side), x1: Math.max(v.x1, core.x + side), y0: Math.min(v.lid, core.y - up), y1: Math.max(v.bottom, core.y + down) };
  };
  function breachedAt(world, x, y) {
    for (const b of world.buildings || []) {
      if (!b || !b.cores || !b.body || x < b.body.left - CORE_SIDE || x > b.body.right + CORE_SIDE) continue;
      for (const core of b.cores) {
        if (!core.vault || !core.breach) continue;
        const p = placeOf(core);
        if (x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1) return core;
      }
    }
    return null;
  }
  function coreHit(world, s, x, y) {
    const { width: W } = world, seen = new Set([y * W + x]), todo = [x, y];
    let n = 0;
    const core = breachedAt(world, x, y);
    if (core) {
      const p = placeOf(core);
      for (let yy = p.y0; yy <= p.y1; yy += 1) {
        for (let xx = p.x0; xx <= p.x1; xx += 1) if ((PW.get(world, xx, yy) & ID_MASK) === M.CORE) { PW.set(world, xx, yy, M.AIR); n += 1; }
      }
      todo.length = 0;
    }
    // (a ruin's core, risen into the open: the ball the struck cell is of, cell to cell)
    while (todo.length && n < CORE_MAX) {
      const cy = todo.pop(), cx = todo.pop();
      PW.set(world, cx, cy, M.AIR);
      n += 1;
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
        const nx = cx + dx, ny = cy + dy, j = ny * W + nx;
        if ((dx || dy) && !seen.has(j) && (PW.get(world, nx, ny) & ID_MASK) === M.CORE && openCore(world, nx, ny)) { seen.add(j); todo.push(nx, ny); }
      }
    }
    if (world.particles) sparks(world.particles, x + 0.5, y + 0.5, -s.vx * 0.06, -s.vy * 0.06, 8);
    stats.coresHit += 1;
  }
  // ONE RULE for every core (the user's 12-19, turn 300 (3)/(6)): a SEALED core - in its vault, its
  // building over it - is opened by 4 rounds into its vault (chipVault) or one blast of a grenade's power
  // or more reaching the vault (pw-explode's breachVaults); an OPEN core - its vault breached, or risen
  // over its ruin - dies to ANY hit: a round on its ball (coreHit) or a blast whose reach takes in a cell
  // of it - this. (pw-explode breaks no core cell, so a shell bursting on an open core left it whole: a
  // he, cannon or grenade burst breached it and never killed it, PS's corehits probe 12-19.) The blast
  // that opens a sealed core does not kill it too - pw-explode calls this before it breaches.
  const NO_DRIFT = { vx: 0, vy: 0 };
  function blastCores(world, cx, cy, r) {
    let n = 0;
    for (const b of world.buildings || []) {
      if (!b || !b.cores || !b.body || cx + r + CORE_SIDE < b.body.left || cx - r - CORE_SIDE > b.body.right) continue;
      const grids = [world];
      const g = PW.gridOf ? PW.gridOf(world, b) : world;
      if (g !== world) grids.unshift(g);
      for (const core of b.cores) {
        if (core.dead || core.lost) continue;
        const main = isMain(core);
        if (!main && (core.orb || !core.vault)) continue;
        const p = main ? pitOf(core) : placeOf(core);
        const x0 = Math.max(p.x0, Math.floor(cx - r)), x1 = Math.min(p.x1, Math.ceil(cx + r));
        const y0 = Math.max(p.y0, Math.floor(cy - r)), y1 = Math.min(p.y1, Math.ceil(cy + r));
        if (x0 > x1 || y0 > y1) continue;
        let hit = null;
        for (const G of grids) {
          for (let y = y0; y <= y1 && !hit; y += 1) for (let x = x0; x <= x1; x += 1) {
            if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > r * r) continue;
            if ((PW.get(G, x, y) & ID_MASK) === M.CORE && openCore(G, x, y)) { hit = [G, x, y]; break; }
          }
          if (hit) break;
        }
        if (!hit) continue;
        coreHit(hit[0], NO_DRIFT, hit[1], hit[2]);
        stats.coresBlasted = (stats.coresBlasted || 0) + 1;
        n += 1;
      }
    }
    return n;
  }
  // A round into a sealed core's vault (PW.cores.vaultAt: { b, core, cells }) breaks out CORE_CHIP of
  // its foundation - the blueprint's cells there still standing as the building's own, the nearest
  // the hit first - and stops in it: 4 rounds through the foundation, and the core opens at
  // PW.cores.BREACH (the user's: "3-4 rounds to break through the foundation"; WGM's breachWatch).
  const CORE_CHIP = 0.06;
  const DECK_OVER = sci(24);    // rows under a street cell struck a vault's lid may lie for the round to chip it (B, 12-14)
  // (one core as tough as the old group of core.group cores - WGM's N(L), the one-core plan: a round
  // chips a group's share of what it chipped of one, so 4 x group rounds open it; the fraction carried
  // on to the next round on the core, core.chipped. Rounded up, as one core's is: n rounds have broken
  // out n shares rounded up - the carry a cell ahead, never short - so the 4 x group-th reaches BREACH,
  // not one round later (a floor left 117 cells at 28 of 28.08 after 12). A core with no group - every
  // core with PW.ONE_CORE off - as before)
  function chipVault(world, s, x, y, { b, core, cells }) {
    const v = core.vault, c = b.canvas, group = core.group || 1;
    let want;
    if (group > 1) { const owed = (core.chipped || 0) + CORE_CHIP * cells / group; want = Math.max(0, Math.ceil(owed - 1e-9)); core.chipped = owed - want; }
    else want = Math.ceil(CORE_CHIP * cells);
    if (!v || !c || (!want && group <= 1)) return;
    // (a round of a group's share under a cell: it sparks off the vault, nothing broken out yet)
    if (!want) { if (world.particles) sparks(world.particles, x + 0.5, y + 0.5, -s.vx * 0.06, -s.vy * 0.06, 3); stats.vaultChips += 1; return; }
    const near = [];
    for (let yy = v.lid; yy <= v.bottom; yy += 1) for (let xx = v.x0; xx <= v.x1; xx += 1) {
      const lx = xx - b.ox, ly = yy - b.oy;
      if (lx < 0 || ly < 0 || lx >= c.width || ly >= c.height) continue;
      const m = c.mat[ly * c.width + lx] & ID_MASK;
      if (!m || m === M.CORE || PW.getOwner(world, xx, yy) !== b.id || (PW.get(world, xx, yy) & ID_MASK) !== m) continue;
      near.push([(xx - x) * (xx - x) + (yy - y) * (yy - y), xx, yy, m]);
    }
    near.sort((p, q) => p[0] - q[0]);
    for (let k = 0; k < want && k < near.length; k += 1) breakOut(world, s, near[k][1], near[k][2], near[k][3], 0.12);
    if (world.particles) sparks(world.particles, x + 0.5, y + 0.5, -s.vx * 0.06, -s.vy * 0.06, 3);
    stats.vaultChips += 1;
  }
  // THE MAIN CORE under the one rule (the user's 12-19: the win is the enemy's MAIN BUNKER CORE destroyed,
  // turn 307): a base's main core - the orb in its bunker's pit (pw-building-military) - has no vault; its PIT
  // is its vault. A round striking the orb or the bunker's own cells round it in the pit (pitOf) chips it,
  // and the 4 x group-th opens it - its cells no more the bunker's - as a vault's 4th round opens a core;
  // a blast of a grenade's power or more reaching it opens it at once (pw-explode's breachVaults). Open,
  // it dies to any hit (coreHit, blastCores). (Before: a round on the orb was stopped by it whole - core
  // matter is proof - and bullets and darts never hurt a main core: PS's maincore probe, 12-19: 20 rounds
  // of each, 136 of 136 cells left.) A pump's small orb is no main core.
  // (the pit: the clamp arms' reach either side - pw-building-military's 34 - and over the orb to its rim)
  const PIT_SIDE = sci(34), PIT_UP = sci(12), PIT_DOWN = sci(2), ORB_R = sci(14);
  const isMain = (core) => !!core.orb && core.kind === 'main' && !core.small;
  const pitOf = (core) => {
    const r = Math.ceil(core.radius || ORB_R), y = Math.round(core.y), w = Math.max(r + sci(6), PIT_SIDE);
    return { x0: core.x - w, x1: core.x + w, y0: y - r - PIT_UP, y1: y + r + PIT_DOWN };
  };
  // (the sealed main core whose pit the cell of building `owner` struck lies in - or, `open`, an opened one too)
  function pitAt(world, x, y, open = false) {
    const owner = PW.getOwner(world, x, y);
    const b = owner > 0 && owner < 50000 && world.buildings ? world.buildings[owner - 1] : null;
    if (!b || b.id !== owner || !b.cores) return null;
    for (const core of b.cores) {
      if (!isMain(core) || core.dead || core.lost || (core.breach && !open)) continue;
      const p = pitOf(core);
      if (x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1) return { b, core };
    }
    return null;
  }
  // (an open core struck through what lies over it: the first of its cells in the open, in any of the grids)
  function killCore(s, core, grids) {
    const p = isMain(core) ? pitOf(core) : core.vault ? placeOf(core) : null;
    if (!p) return false;
    for (const g of grids) for (let y = p.y0; y <= p.y1; y += 1) for (let x = p.x0; x <= p.x1; x += 1) {
      if ((PW.get(g, x, y) & ID_MASK) === M.CORE && openCore(g, x, y)) { coreHit(g, s, x, y); return true; }
    }
    return false;
  }
  const PIT_ROUNDS = 4;
  function chipPit(world, s, x, y, { b, core }) {
    if (world.particles) sparks(world.particles, x + 0.5, y + 0.5, -s.vx * 0.06, -s.vy * 0.06, 3);
    chipPitBy(world, b, core);
  }
  // (a round's count on a sealed main core - a round struck, or a small burst reaching it: pw-explode)
  function chipPitBy(world, b, core) {
    if (core.breach || core.dead) return;
    core.chipped = (core.chipped || 0) + 1;
    stats.pitChips = (stats.pitChips || 0) + 1;
    if (core.chipped >= PIT_ROUNDS * (core.group || 1)) openPit(world, b, core);
  }
  // (opened: its cells no more the bunker's - core matter in the open, any hit kills it)
  function openPit(world, b, core) {
    if (!isMain(core) || core.breach || core.dead || core.lost) return false;
    core.breach = (world.tick || 0) || 1;
    const G = PW.gridOf ? PW.gridOf(world, b) : world, p = pitOf(core);
    for (const g of new Set([G, world])) for (let yy = p.y0; yy <= p.y1; yy += 1) for (let xx = p.x0; xx <= p.x1; xx += 1) {
      if ((PW.get(g, xx, yy) & ID_MASK) === M.CORE && PW.getOwner(g, xx, yy) === b.id) PW.setOwner(g, xx, yy, 0);
    }
    stats.pitsOpened = (stats.pitsOpened || 0) + 1;
    if (world.onDamage) world.onDamage(b.id);
    return true;
  }
  // (a cell broken out by a round: thrown on ahead as debris - in its own colours - the building it
  // was part of told it is hurt)
  function breakOut(world, s, x, y, id, share) {
    // (a building's cell in the back grid breaks half behind the street, half on it: PW.debrisTo)
    const particles = PW.debrisTo ? PW.debrisTo(world, x, y) : world.particles;
    const owner = PW.getOwner(world, x, y), paint = PW.getLayer(world, 'paint', x, y);
    PW.set(world, x, y, M.AIR);
    PW.clearPaintAt(world, x, y);
    if (particles) particles.spawn(x + 0.5, y + 0.5, s.vx * share + (rnd() - 0.5) * sc(50), s.vy * share - sc(20) - rnd() * sc(30), breaksTo[id] || M.DEBRIS, paint || 0, F().LAND, 5, owner);
    stats.broke += 1;
    if (owner > 0 && owner < 50000 && world.onDamage) world.onDamage(owner, 1, x, y);
    // (a blow: what the round cut loose of it comes down - see PW structure's urgent)
    if (owner > 0 && owner < 50000 && world.structure && world.structure.urgent) world.structure.urgent(owner);
  }
  // (which way a struck cell's face looks: out through its open neighbours)
  function normal(world, x, y) {
    const { mat, width: W } = world;
    let nx = 0, ny = 0;
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      if (!dx && !dy) continue;
      const id = mat[(y + dy) * W + x + dx] & ID_MASK;
      if (open[id] || id === M.WATER) { nx += dx; ny += dy; }
    }
    const d = Math.hypot(nx, ny);
    return d ? [nx / d, ny / d] : [0, 0];
  }
  // ---- Through trees and ornaments (N117, the user's: some rounds are stopped by trees, and by an
  // enemy's deco, instead of all passing through) ---------------------------------------------------
  // A tree is drawn on open air, so a round used to pass it untouched. Now, a rifle round or a cannon
  // round (brush) crossing one:
  //   - its wood - trunk, boughs - takes its punch, WOOD_COST a cell: some 35 cm of trunk stops a
  //     rifle round, a bough slows it; a cannon round bursts on a trunk (WOOD_BURST cells of wood);
  //   - each of its leaves is a LEAF_STOP chance of stopping it - a leaf does little to a round, a
  //     crown's depth of them some, its boughs the rest (their wood, as the trunk's);
  //   - stopped, a chip of bark or a leaf knocked off flies.
  // An ornament, a railing, an awning of a building of another side (deco over open air) is a
  // DECO_STOP chance a cell, chipped now and then; its own side's rounds pass it, as they pass the
  // building (see PW.game.cover). Street furniture of no side, and tank shells, missiles and rockets,
  // pass as before. (Which round is stopped is its own, the same every run.)
  // (by the cell, k = 1's; at k a cell is k times longer: k times the wood's cost, the wood's cells to
  // a burst over k, and a stopping chance per cell that keeps the chance per metre - k = 1's own
  // number exactly at k = 1, as 1 - (1 - p) is not always p)
  const WOOD_COST_BASE = 0.07, LEAF_STOP_BASE = 0.004, DECO_STOP_BASE = 0.2;
  const WOOD_COST = WOOD_COST_BASE * K, WOOD_BURST = sci(3);
  const LEAF_STOP = K === 1 ? LEAF_STOP_BASE : 1 - (1 - LEAF_STOP_BASE) ** K;
  const DECO_STOP = K === 1 ? DECO_STOP_BASE : 1 - (1 - DECO_STOP_BASE) ** K;
  // (the chance the leaf or ornament cell that stopped a round is knocked off: a cell k^2 times the
  // area at the game's scale, k^2 times less likely - the same area of it knocked off a round)
  const KNOCK_OFF = 0.5 / (K * K);
  // (each round its own: by its number among all fired - two fired alike still fare apart)
  const chance = (s, x, y, salt) => (PW.hash3(s.id * 7 + salt, x, y) & 0xffff) / 65536;
  function brush(world, s, x, y, lx, ly) {
    const f = PW.getFlags(world, x, y), fl = PW.FLAG, owner = PW.getOwner(world, x, y);
    let stop = false, burstNow = false;
    // (a piercing warhead comes down through leaves, branches and ornaments to its mark: a tree over the target burst it 12 rows up)
    if (s.k.pierce) return false;
    // (a plant's cell: flagged one and nobody's - a building's ornament stamped where a plant once
    // stood is the building's)
    if ((f & fl.FLORA) && !(owner > 0 && owner < 50000)) {
      if (!PW.getLayer(world, 'deco', x, y)) return false;
      if (f & fl.WOOD) {
        s.wood = (s.wood || 0) + 1;
        if (s.k.blast) burstNow = s.wood >= WOOD_BURST;
        else { s.e -= WOOD_COST; stop = s.e <= 0; }
      } else if (chance(s, x, y, 1) < LEAF_STOP) { if (s.k.blast) burstNow = true; else stop = true; }
      if (!stop && !burstNow) return false;
      stats.byTrees = (stats.byTrees || 0) + 1;
    } else {
      const deco = PW.getLayer(world, 'deco', x, y);
      if (!deco) return false;
      const b = owner > 0 && owner < 50000 && world.buildings ? world.buildings[owner - 1] : null;
      if (!b) return false;
      const side = b.faction || b.side;
      if (side && s.side && side === s.side) return false;
      if (chance(s, x, y, 2) >= DECO_STOP) return false;
      if (s.k.blast) burstNow = true; else stop = true;
      stats.byDeco = (stats.byDeco || 0) + 1;
    }
    stats.struck += 1;
    if (burstNow) { burst(world, s, lx + 0.5, ly + 0.5); return true; }
    // (a chip of what stopped it, flying back; a leaf or an ornament's cell now and then knocked off)
    const particles = world.particles, colour = PW.getLayer(world, 'deco', x, y);
    if (particles && colour) particles.spawn(x + 0.5, y + 0.5, -s.vx * 0.02 + (rnd() - 0.5) * sc(50), -sc(20) - rnd() * sc(40), 0, colour, (f & fl.WOOD) ? 0 : F().LEAF, (f & fl.WOOD) ? 0.6 : 1.5);
    if (!(f & fl.WOOD) && chance(s, x, y, 3) < KNOCK_OFF) PW.setLayer(world, 'deco', x, y, 0);
    s.done = true; s.x = lx + 0.5; s.y = ly + 0.5;
    return true;
  }
  // A standing tree may catch a missile or a rocket flying into it (the user's, 2026-12-02): it
  // bursts there, among the boughs, instead of reaching the ground - TREE_CATCH a tree, rolled once
  // for each tree it flies into (its own roll, the same every run); a jungle tree, taller and
  // denser (r.jungle: the biomes' - see PW.flora), JUNGLE_CATCH. Interceptors, laid for a threat in
  // the air, fly on (prox); rifle and cannon rounds go by brush, as before.
  const TREE_CATCH = 0.3, JUNGLE_CATCH = 0.6;
  // (its fuze armed only ARMED cells out from its tube - a length, over k: a launcher set down under a
  // tree fires up through its crown, and a rocket of its salvo caught there burst over it, on it -
  // k = 1 seed 7, the launcher's own rocket 14 cells behind it; and higher up a tall crown, 210 cells
  // over the tubes - seed 11, at 150 cells out: a tall tree's height, and more)
  const ARMED = sc(300);
  function treeCatch(world, s, x, y, lx, ly) {
    const f = PW.getFlags(world, x, y), owner = PW.getOwner(world, x, y);
    if (!(f & PW.FLAG.FLORA) || (owner > 0 && owner < 50000) || !PW.getLayer(world, 'deco', x, y)) return false;
    const r = PW.flora && PW.flora.recordAt ? PW.flora.recordAt(world, x, y) : null;
    if (!r || r.kind !== 'tree' || s.treeTried === r) return false;
    s.treeTried = r;
    // (not yet armed - the crown it was fired up through, or one as near: it flies on through that tree)
    if (s.run < ARMED) return false;
    if (chance(s, r.x, r.y, 4) >= (r.jungle ? JUNGLE_CATCH : TREE_CATCH)) return false;
    stats.byTrees = (stats.byTrees || 0) + 1;
    stats.treeCaught = (stats.treeCaught || 0) + 1;
    stats.struck += 1;
    burst(world, s, lx + 0.5, ly + 0.5);
    return true;
  }
  function shatter(world, s, x, y) {
    const particles = world.particles;
    const paint = PW.getLayer(world, 'paint', x, y), owner = PW.getOwner(world, x, y);
    PW.set(world, x, y, M.AIR);
    PW.clearPaintAt(world, x, y);
    if (particles) for (let n = 0; n < 2; n += 1) particles.spawn(x + 0.5, y + 0.5, s.vx * 0.05 + (rnd() - 0.5) * sc(60), s.vy * 0.05 - rnd() * sc(30), breaksTo[M.GLASS] || M.DEBRIS, paint || 0, F().LAND, 4, owner);
    s.vx *= GLASS_KEEP; s.vy *= GLASS_KEEP;
    stats.glass += 1;
    if (owner > 0 && owner < 50000 && world.onDamage) world.onDamage(owner, 1, x, y);
  }
  function splash(world, s, x, y) {
    stats.splashed += 1;
    const particles = world.particles;
    if (!particles) return;
    const big = s.k.blast ? 10 : s.kind === 'bullet' ? 3 : 7;
    for (let n = 0; n < big; n += 1) particles.spawn(x + 0.5 + (rnd() - 0.5) * sc(2), y - 0.5, (rnd() - 0.5) * sc(40) + s.vx * 0.02, -sc(60) - rnd() * sc(90) * (big / 5), M.WATER, 0, F().WATER, 4);
  }
  // (the user's: missile blasts get larger at later city levels - each level past the first adds a quarter
  // to both the blast's reach and its power)
  const tierScale = (tier) => 1 + 0.25 * (Math.max(1, tier | 0) - 1);
  function burst(world, s, x, y) {
    s.done = true; s.x = x; s.y = y;
    stats.burst += 1;
    const [base, basePower] = s.k.blast;
    // (a missile's burst grows with the city that fired it: its level - see tierScale)
    const grow = s.k.missile && !s.k.prox ? tierScale(s.tier) : 1;
    const radius = base * grow, power = basePower * grow;
    if (PW.explode) PW.explode(world, world.particles, { x, y, radius, power, ignite: s.k.ignite || 0 });
  }
  // A round strikes a unit: the unit takes it (see its target); an explosive one bursts on it.
  function strikeUnit(world, s, u) {
    stats.units += 1;
    const stops = u.by.strike(world, u.ref, s, u.x, u.y, u.part);
    if (s.k.blast) {
      const sp = Math.hypot(s.vx, s.vy) || 1;
      burst(world, s, u.x - s.vx / sp * 1.5, u.y - s.vy / sp * 1.5);
      return;
    }
    if (stops !== false) { s.done = true; s.x = u.x; s.y = u.y; }
  }

  // ---- What it throws -------------------------------------------------------------------------------
  // (sparks: white-hot to orange, short, bouncing back off what was struck)
  const SPARK_TONES = [[255, 250, 220], [255, 222, 120], [255, 170, 60]];
  function sparks(particles, x, y, vx, vy, n) {
    for (let k = 0; k < n; k += 1) {
      const t = SPARK_TONES[k % 3], a = rnd() * Math.PI * 2, sp = sc(60) + rnd() * sc(160);
      particles.spawn(x, y, vx + Math.cos(a) * sp, vy + Math.sin(a) * sp - sc(30), 0, PW.abgr(t[0], t[1], t[2]), F().GLOW, 0.08 + rnd() * 0.22, 0, 1200);
    }
  }
  // (a puff of what it struck: dust off earth, grit off stone and brick - out of the face)
  const DUST_TONES = [[136, 121, 95], [117, 104, 82], [100, 88, 71]], GRIT_TONES = [[150, 145, 139], [126, 121, 116], [104, 100, 96]];
  function puff(particles, x, y, nx, ny, n, id) {
    const tones = PW.mat.terrain[id] ? DUST_TONES : GRIT_TONES;
    for (let k = 0; k < n; k += 1) {
      const t = tones[k % 3], sp = sc(20) + rnd() * sc(50);
      particles.spawn(x, y, nx * sp + (rnd() - 0.5) * sc(30), ny * sp - sc(10) - rnd() * sc(15), 0, PW.abgr(t[0], t[1], t[2], 170), F().SMOKE | F().THIN, 0.6 + rnd() * 0.9);
    }
  }
  // A gun's report at its muzzle: the flash, the smoke blown out ahead of it and, near the ground,
  // the dust its blast kicks up (`size`: 1 a rifle, about 6 a tank's gun - the same at any scale: its
  // counts by it, its reach in cells L, over k).
  const MUZZLE_GUST = sc(40), MUZZLE_GUST_R = sc(14);   // cells/s and cells (times the root of its size) of a big gun's blast wind
  function report(world, x, y, dx, dy, size = 1) {
    const particles = world.particles;
    if (!particles) return;
    const fl = F(), d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d, L = sc(size);
    for (let k = 0, n = Math.round(2 + size * 3); k < n; k += 1) {
      const t = SPARK_TONES[k % 3], a = (rnd() - 0.5) * 0.9, sp = (sc(40) + rnd() * sc(90)) * Math.sqrt(size);
      const c = Math.cos(a), s = Math.sin(a), vx = (ux * c - uy * s) * sp, vy = (ux * s + uy * c) * sp;
      particles.spawn(x + ux * rnd() * L, y + uy * rnd() * L, vx, vy, 0, PW.abgr(t[0], t[1], t[2]), fl.GLOW, 0.04 + rnd() * 0.06 * Math.sqrt(size), 0, 1300);
    }
    for (let k = 0, n = Math.round(size * size * 2); k < n; k += 1) {
      const t = GRIT_TONES[k % 3], sp = (sc(20) + rnd() * sc(70)) * Math.sqrt(size), a = (rnd() - 0.5) * 1.4;
      const c = Math.cos(a), s = Math.sin(a);
      particles.spawn(x + ux * L * rnd() * 2, y + uy * L * rnd() * 2, (ux * c - uy * s) * sp, (ux * s + uy * c) * sp - sc(6), 0,
        PW.abgr(t[0], t[1], t[2], 200), fl.SMOKE | fl.THIN, 1.5 + rnd() * 2 * Math.sqrt(size));
    }
    // (a big gun's muzzle blast drives the air before it on the way it fired - the user's 12-19, item 50:
    // the dust, smoke and light debris in it go with it - the air's own gust, as a falling building's)
    if (size >= 3 && world.air && world.air.gust) {
      const v = MUZZLE_GUST * Math.sqrt(size);
      world.air.gust(x + ux * L * 2, y + uy * L * 2, MUZZLE_GUST_R * Math.sqrt(size), ux * v, uy * v);
    }
    // (the ground under a big gun's muzzle: dust blown off it to both sides)
    if (size >= 3) {
      const { width: W, groundTop } = world, gx = Math.max(0, Math.min(W - 1, Math.round(x)));
      const g = groundTop[gx];
      if (g - y < L * 5 && g >= y) {
        const tones = PW.mat.terrain[PW.get(world, gx, g) & ID_MASK] ? DUST_TONES : GRIT_TONES;
        for (let k = 0, n = Math.round(size * 4); k < n; k += 1) {
          const t = tones[k % 3], side = k & 1 ? 1 : -1;
          particles.spawn(x + side * rnd() * L * 2, g - 1 - rnd() * sc(3), side * (sc(40) + rnd() * sc(90)), -sc(10) - rnd() * sc(25), 0, PW.abgr(t[0], t[1], t[2], 180), fl.SMOKE | fl.THIN, 1.5 + rnd() * 2);
        }
      }
    }
  }

  // ---- Drawing ------------------------------------------------------------------------------------
  // A round in flight is drawn as its tracer: a streak back along its path from where it is, bright
  // at its head, over what it has flown this frame and the last (never back past its muzzle); a
  // missile as its body, its flame bright at its tail while its motor burns.
  // A round with a look of its own - the hopper's cannon's, the user's Bullet.gif - is drawn as drawn:
  // its head and its trail growing behind it as it flies (the drawing's first frames, by how far it
  // has flown), turned the way it flies; where it strikes, the drawing's burst plays out.
  const HIT_FOR = 0.48;
  let looks = null;
  function lookOf(name) {
    if (!looks) {
      looks = {};
      const B = PW.mechs && PW.mechs.bullet && PW.mechs.bullet();
      if (B) {
        const frames = B.frames.map((b64) => {
          const bin = atob(b64), cells = [];
          for (let i = 0; i + 2 < bin.length; i += 3) { const c = B.colours[bin.charCodeAt(i + 2)]; cells.push([bin.charCodeAt(i), bin.charCodeAt(i + 1), `rgb(${c[0]},${c[1]},${c[2]})`]); }
          return cells;
        });
        // (in flight: about its head - its leftmost cell, as it flies left; struck: about where it struck)
        const [, hy] = B.head, firstHit = frames.findIndex((f, i) => i > 0 && f.length && Math.min(...f.map((q) => q[0])) === 0 && i >= 7) + 1;
        const fly = frames.slice(0, firstHit).map((f) => { const hx = Math.min(...f.map((q) => q[0])); return { len: Math.max(...f.map((q) => q[0])) - hx, cells: f.map(([x, y, c]) => [x - hx, y - hy, c]) }; });
        const burst = frames.slice(firstHit).map((f) => f.map(([x, y, c]) => [x, y - hy, c]));
        looks.hopper = { fly, burst };
      }
    }
    return looks[name] || null;
  }
  // (cells of a drawing facing left, about (0, 0), laid at (x, y) going (ux, uy))
  function drawn(ctx, cells, x, y, ux, uy, cell) {
    for (const [dx, dy, col] of cells) {
      ctx.fillStyle = col;
      ctx.beginPath(); cell(x - ux * dx + uy * dy, y - uy * dx - ux * dy); ctx.fill();
    }
  }
  function draw(renderer, world) {
    world = world || renderer.world || (window.pwApp && window.pwApp.world);
    const list = world && world.shots, hits = world && world.shotHits;
    if ((!list || !list.length) && (!hits || !hits.length)) return;
    const { ctx, camera, view } = renderer, z = camera.zoom, size = Math.max(1, Math.round(z));
    const vx0 = camera.x - 40, vy0 = camera.y - 40, vx1 = camera.x + view.width / z + 40, vy1 = camera.y + view.height / z + 40;
    const cell = (x, y) => ctx.rect(Math.round((Math.floor(x) - camera.x) * z), Math.round((Math.floor(y) - camera.y) * z), size, size);
    for (const h of hits || []) {
      const L = lookOf(h.look);
      if (!L || h.x < vx0 || h.x > vx1 || h.y < vy0 || h.y > vy1) continue;
      const f = L.burst[Math.min(L.burst.length - 1, Math.floor(h.age / HIT_FOR * L.burst.length))];
      if (f) drawn(ctx, f, h.x, h.y, h.ux, h.uy, cell);
    }
    for (const s of list || []) {
      if (s.done || s.x < vx0 || s.x > vx1 || s.y < vy0 || s.y > vy1) continue;
      const sp = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / sp, uy = s.vy / sp;
      const L = s.look && lookOf(s.look);
      if (L) {
        let f = L.fly[0];
        for (const q of L.fly) if (q.len <= s.run + 1) f = q;
        drawn(ctx, f.cells, s.x, s.y, ux, uy, cell);
        continue;
      }
      if (s.k.missile) {
        ctx.fillStyle = 'rgb(84,88,86)';
        ctx.beginPath();
        for (let q = 0; q < MISSILE_LEN; q += 1) cell(s.x - ux * q, s.y - uy * q);
        ctx.fill();
        ctx.fillStyle = 'rgb(200,204,198)';
        ctx.beginPath(); cell(s.x, s.y); ctx.fill();
        // (its flame: the cells behind its body - 6.5 and 7.5 back at k = 1)
        if (s.fuel > 0) {
          ctx.fillStyle = 'rgb(255,230,150)'; ctx.beginPath();
          for (let q = 0; q < FLAME_LEN; q += 1) { const back = MISSILE_LEN + 0.5 + q; cell(s.x - ux * back, s.y - uy * back); }
          ctx.fill();
        }
        continue;
      }
      const [r, g, b] = s.k.tracer, len = Math.min(s.k.len, s.run + 1, Math.max(sc(3), sp / 60 * 2));
      for (let q = 0, n = Math.ceil(len); q < n; q += 1) {
        const a = 1 - q / n;
        ctx.fillStyle = `rgba(${r},${g},${b},${(0.25 + 0.75 * a).toFixed(2)})`;
        ctx.beginPath(); cell(s.x - ux * q, s.y - uy * q); ctx.fill();
      }
    }
  }

  // The world's loop steps the rounds (PW.shots.step each tick); until it does, the tanks' step does
  // (see pw-tank) - `looped` set by a loop that steps them itself.
  PW.shots = { fire, step, draw, report, addTarget, targets, stats, KINDS, blastCores, openPit, chipPitBy, pitOf, isMain, looped: false, get stepping() { return stepping; },
    spark: (world, x, y, vx, vy, n) => { if (world.particles) sparks(world.particles, x, y, vx, vy, n); } };
})();
