// THE MINERS (the user's 12-19 economy plan, stage 5 - PS's half, board/ECONOMY-CIVILIAN-PLAN-wgm-ps.md §5.4; PW.MINERS, on by
// default): a mine's ore is won by its people, seen. Each mine standing with its shaft sunk (WGM's world.mines: the headframe, the
// shaft and its lift, the drifts and their FACES, the MACHINE at the shaft's foot) keeps its miners - b.posts on its headframe, else
// 2 + level/2. A miner rides the cage down the shaft to his drift's row, walks the drift - the way it was driven, its branch's path
// (WGM's) - out to the face, and drills: the face's exposed ore, cell by cell (its HM by the ore's kind, pw-mining's HM_PER over the
// scale), and where none is in reach the rock ahead of him toward the face's ore, a man's height, a stair at most - each cell opened
// into the mine's own tunnel network (PW.tunnels.claimCell), the drift driven on into the vein, he after it. What he wins goes back
// along the hose at his back - his ROOT PIPE, laid along the drift to the machine - and the machine lifts it up the shaft into the
// supply line at the head's core (pw-pipes receive, no more than the line takes in now; the rest waits in its hopper, and while the
// hopper is full the drill waits too). A shift down there (WORK_S), then back along the drift and up, a rest at the head (REST_S),
// down again. WATER: a drift a pocket has broken into floods - a miner backs off up the shaft and waits at the head till it is dry;
// the machine PUMPS it out to the surface (the side's water), paying ENERGY a cell. A civilian: no gun is laid on him, but a blast,
// fire, the water over his head or a fall of the roof kill him - another comes down BACK_FOR on, while the mine stands.
(function () {
  const PW = window.PW;
  if (PW.MINERS === undefined) PW.MINERS = true;
  const { M, ID_MASK } = PW;
  const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
  const WALK = sc(22);           // cells/s a miner walks (a laden man in a drift)
  const RIDE = sc(39);           // ... the cage, up and down the shaft (the building lifts' pace, pw-troops RIDE)
  const CLIMB = sc(30);          // ... the ladder, where the shaft has no lift
  const DRILL_T = 0.55 * K * K;  // s a cell of ore takes to drill (pw-mining's DRILL_TIME - a cell over the scale is K x K of them)
  const ROCK_T = 0.6 * K;         // s a column of rock a man's height takes, driving the drift on toward the ore (a cell wide over the scale)
  const ROCK_COLS = sci(48);     // columns driven through rock with no ore met, and the face is spent
  const REACH = sci(14);         // cells about a miner he drills ore to
  const HM_PER = [1, 2, 3, 3].map((h) => h * K * K);   // HM a cell of ore, by its kind (selvage, crystal, core, points), over the scale
  const HOPPER = 120;            // HM the machine holds for the line, at most
  const WORK_S = 120;            // s a shift down the mine
  const REST_S = 30;             // s at the head between shifts
  const BACK_FOR = 30;           // s before a miner lost is replaced
  const PUMP = 12;               // water cells a second the machine pumps out
  const PUMP_ENERGY = 0.05;      // ENERGY a cell pumped (the plant's float)
  const BURNS = 250;
  const H = Math.max(6, Math.round(24 / K));   // rows a miner stands, about a trooper's
  const HALF = Math.max(1, Math.round(3 / K));
  const miners = (m, b) => (b && b.posts && b.posts.length) || 2 + Math.floor((m.level || 1) / 2);
  const stats = { born: 0, drilled: 0, ore: 0, rock: 0, hm: 0, delivered: 0, waited: 0, pumped: 0, pumpEnergy: 0, floods: 0, spent: 0, died: 0, shifts: 0, why: {}, deaths: [] };

  function state(world) {
    let s = world.miners;
    if (!s) s = world.miners = { list: [], mines: new Map() };
    return s;
  }
  const blocks = (world, x, y) => (PW.troops && PW.troops.blocks ? PW.troops.blocks(world, x, y) : (PW.get(world, x, y) & ID_MASK) !== M.AIR);
  const bears = (world, x, y) => blocks(world, x, y + 1) || (PW.get(world, x, y + 1) & ID_MASK) === M.PLATFORM || (PW.getFlags(world, x, y + 1) & PW.FLAG.LADDER) !== 0;
  const stands = (world, cx, y) => !blocks(world, cx, y) && !blocks(world, cx, y - Math.floor(H / 2)) && !blocks(world, cx, y - H + 1) && bears(world, cx, y);
  const isWater = (world, x, y) => (PW.get(world, x, y) & ID_MASK) === M.WATER;
  const cityOf = (world, m) => { const eng = world.capitalGrowth; return eng && eng.cities ? eng.cities.find((c) => c.id === m.city) : null; };
  // (the mine's network - the drilled cells join it - and the segment nearest a cell)
  function netOf(world, m) {
    const city = cityOf(world, m), id = city && city.shaft && city.shaft.net;
    return id ? PW.tunnels.state(world).networks[id - 1] || null : null;
  }
  function segOf(world, net, x, y) {
    let best = null, bd = Infinity;
    for (const g of PW.tunnels.state(world).segments) {
      if (g.net !== net.id) continue;
      const d = Math.max(0, g.x0 - x, x - g.x1) + Math.max(0, g.y0 - y, y - g.y1);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }
  // A drift's way, from the cage to its face: the shaft at the drift's first row, then its branch's path as it was driven (WGM's,
  // a floor point a step), then the cells its miners have opened since (the front's own).
  function wayOf(world, m, d, f) {
    const city = cityOf(world, m), br = city && city.shaft && city.shaft.branches && city.shaft.branches[m.drifts.indexOf(d)];
    const pts = [];
    if (br && br.path && br.path.length >= 2) {
      pts.push({ x: m.shaft.x, y: br.path[1] });
      for (let i = 0; i + 1 < br.path.length; i += 2) pts.push({ x: br.path[i], y: br.path[i + 1] });
    } else pts.push({ x: m.shaft.x, y: d.face.floor }, { x: d.face.at, y: d.face.floor });
    if (f) for (const p of f.ext) pts.push(p);
    return pts;
  }
  // (a cell a drill may open: the mountain's own - terrain, never bedrock or water - or the mine's own lining, cast over its face as
  // its drifts develop; never a building's, nor anyone else's lining)
  const LINED = new Set([M.LINING, M.REINFORCED]);
  function drillable(world, x, y, owner) {
    const id = PW.get(world, x, y) & ID_MASK, o = PW.getOwner(world, x, y);
    if (LINED.has(id)) return !!owner && o === owner;
    return PW.mat.terrain[id] === 1 && id !== M.BEDROCK && id !== M.WATER && !o;
  }
  const exposed = (world, x, y) => { const o = (cx, cy) => PW.mat.open[PW.get(world, cx, cy) & ID_MASK] === 1; return o(x - 1, y) || o(x + 1, y) || o(x, y - 1) || o(x, y + 1); };
  function open(world, net, x, y) {
    const seg = segOf(world, net, x, y);
    if (!seg || !PW.tunnels.claimCell(world, net, seg, x, y)) { if (PW.get(world, x, y) & ID_MASK) PW.set(world, x, y, M.AIR, { quiet: true }); }
    stats.drilled += 1;
    const F = PW.PARTICLE;
    if (world.particles && F) world.particles.spawn(x + 0.5, y + 0.5, (x & 1 ? -1 : 1) * 25, -18, 0, PW.abgr(255, 226, 150), F.GLOW, 0.15);
  }
  // One cell of the face out: the nearest exposed ore about him (its HM); else the rock in the column ahead of him toward the face's
  // ore - its whole column a man's height, a row up or down a column at most (0); null: nothing in his reach to drill.
  function drill(world, u, f, net) {
    const fx = Math.floor(u.x), fl = Math.round(u.y), dir = f.dir;
    let best = null, bd = Infinity;
    for (let y = fl - 2 * H; y <= fl + 1; y += 1) for (let k = -2; k <= REACH; k += 1) {
      const x = fx + dir * k, c = PW.get(world, x, y);
      if ((c & ID_MASK) !== M.ORE || !exposed(world, x, y)) continue;
      const o = PW.getOwner(world, x, y);
      if (o && o !== net.owner) continue;
      const d = Math.abs(k) + Math.abs(y - (fl - H / 2)) * 0.7;
      if (d < bd) { bd = d; best = { x, y, v: (c >> 6) & 3 }; }
    }
    if (best) {
      open(world, net, best.x, best.y);
      stats.ore += 1;
      if (f.node && f.node.amount > 0) f.node.amount -= 1;
      return HM_PER[best.v] || HM_PER[0];
    }
    // (toward the face's ore - its row, a row a column at most)
    const ty = f.ty, rise = ty < fl - H ? -1 : ty > fl ? 1 : 0;
    const x = fx + dir * (HALF + 1);
    let n = 0;
    for (let y = fl - H + 1 + rise; y <= fl + rise; y += 1) if (drillable(world, x, y, net.owner)) { open(world, net, x, y); n += 1; }
    if (n) { stats.rock += n; return 0; }
    return null;
  }
  // (on into what he has opened: a step along, up or down a row or two - the front's way grows by it)
  function advance(world, u, f) {
    const nx = Math.floor(u.x) + f.dir;
    for (const dy of [0, -1, 1, -2, 2]) {
      const y = Math.round(u.y) + dy;
      if (!stands(world, nx, y) || blocks(world, nx + f.dir * HALF, y - Math.floor(H / 2))) continue;
      u.x = nx + 0.5; u.y = y;
      f.ext.push({ x: nx, y });
      return true;
    }
    return false;
  }
  // (dead: a blast on him, fire at his feet, water over his head, the roof come down on him in the drift - shut in a second)
  function killed(world, u, dt) {
    const t = world.tick || 0;
    for (const e of world.blastLog || []) if (t - e.tick <= 1 && Math.hypot(e.x - u.x, e.y - (u.y - H / 2)) < e.r * 1.1) return 'blast';
    const x = Math.round(u.x), y = Math.round(u.y);
    if (PW.heatAt && PW.heatAt(world, x, y) > BURNS) return 'fire';
    if (isWater(world, x, y - H + 2)) return 'water';
    const inDrift = u.state === 'drill';
    // (shut in by what came down - not by the ORE of the face he stands in: a drift driven through a vein keeps its ore in place (the
    // tunnels' keepOre), and a man at work in it stands with ore about him - the bottom cut's s3, six men 'buried' at one face, each
    // in his first second there. What came down on him is anything else)
    const shuts = (cx, cy) => blocks(world, cx, cy) && (PW.get(world, cx, cy) & ID_MASK) !== M.ORE;
    u.shut = inDrift && shuts(x, y - Math.floor(H / 2)) && shuts(x, y - H + 1) ? (u.shut || 0) + dt : 0;
    return u.shut > 1 ? 'buried' : null;
  }
  // (each cell of a drift's way, a man's height over its floor: along each leg between its points - a drive's step apart - its floor
  // row drawn between them; fn(x, y) true stops it)
  function alongWay(way, fn) {
    for (let i = 0; i < way.length; i += 1) {
      const a = way[i], b = way[i + 1] || a, x0 = Math.min(a.x, b.x) - 2, x1 = Math.max(a.x, b.x) + 2;
      for (let x = x0; x <= x1; x += 1) {
        const t = b.x === a.x ? 0 : Math.max(0, Math.min(1, (x - a.x) / (b.x - a.x))), fy = Math.round(a.y + (b.y - a.y) * t);
        for (let y = fy + 1; y >= fy - H; y -= 1) if (fn(x, y)) return true;
      }
    }
    return false;
  }
  // (water on a drift's way - where it is, or null)
  function wetOn(world, way) {
    let at = null;
    alongWay(way, (x, y) => { if (isWater(world, x, y)) { at = { x, y }; return true; } return false; });
    return at;
  }
  // The machine's pump: the water on its drifts' ways out to the surface, ENERGY a cell; PUMP a second at most.
  function pump(world, m, ms, dt) {
    ms.pumpDue = Math.min(1 + PUMP * dt, (ms.pumpDue || 0) + PUMP * dt);   // (no stroke saved up while it stood idle)
    if (ms.pumpDue < 1 || !ms.ways) return;
    const stock = (world.stock || {})[m.side];
    for (const way of ms.ways) {
      if (!way || ms.pumpDue < 1) continue;
      alongWay(way, (x, y) => {
        if (!isWater(world, x, y)) return false;
        if (!stock || (stock.energy || 0) < PUMP_ENERGY) return true;
        PW.set(world, x, y, M.AIR, { quiet: true });
        stock.energy -= PUMP_ENERGY; stock.water = (stock.water || 0) + 1;
        stats.pumped += 1; stats.pumpEnergy += PUMP_ENERGY; ms.pumpDue -= 1;
        return ms.pumpDue < 1;
      });
    }
  }
  function spawn(world, s, m, ms) {
    const u = { born: world.tick || 0, mine: m.id, side: m.side, x: m.head.x + 0.5, y: m.head.y - 1, state: 'rest', t: (stats.born * 7 % 10) / 10 * REST_S, drift: ms.next++, pi: 0, dir: 1, dead: false, why: null, seed: (stats.born * 977 + m.id * 31) >>> 0 };
    s.list.push(u);
    ms.n += 1;
    stats.born += 1;
    return u;
  }
  // (down or up the shaft to row ty: the cage where it has one, the ladder else - arrived: true)
  function ride(u, m, ty, dt) {
    u.x = m.shaft.x + 0.5;
    const v = (m.shaft.lift ? RIDE : CLIMB) * dt, d = ty - u.y;
    if (Math.abs(d) <= v) { u.y = ty; return true; }
    u.y += Math.sign(d) * v;
    return false;
  }
  // (along a way toward its point i - arrived at it: true)
  function toward(u, p, dt) {
    const dx = p.x + 0.5 - u.x, dy = p.y - u.y, len = Math.hypot(dx, dy), v = WALK * dt;
    if (dx) u.dir = Math.sign(dx);
    if (len <= v) { u.x = p.x + 0.5; u.y = p.y; return true; }
    u.x += dx / len * v; u.y += dy / len * v;
    return false;
  }

  function step(world, dt) {
    if (!PW.MINERS) return;
    const s = state(world), tick = world.tick || 0;
    const mines = (world.mines || []).filter((m) => m && m.shaft && m.shaft.sunk && m.machine && m.drifts.some((d) => d.face));
    for (const m of mines) {
      const b = (world.buildings || [])[m.building - 1];
      if (!b || b.ruined) continue;
      let ms = s.mines.get(m.id);
      if (!ms) { ms = { hopper: 0, n: 0, lostAt: [], next: 0, fronts: new Map(), tick }; s.mines.set(m.id, ms); }
      ms.tick = tick; ms.m = m;
      const want = miners(m, b);
      while (ms.lostAt.length && tick - ms.lostAt[0] >= BACK_FOR * 60) { ms.lostAt.shift(); ms.n = Math.max(0, ms.n - 1); }
      while (ms.n < want) spawn(world, s, m, ms);
      // (each face's front: its way on from where the drift met the ore, its target the ore it met)
      m.drifts.forEach((d, i) => {
        if (!d.face || ms.fronts.has(i)) return;
        ms.fronts.set(i, { dir: Math.sign(d.face.x - d.face.at) || Math.sign((d.face.node || d.node).x - m.shaft.x) || 1, ty: d.face.y, node: d.face.node || d.node, ext: [], rockCols: 0, spent: false });
      });
      // (the machine: the hopper's HM up the shaft into the line at the head's core - no more than it takes in now)
      if (ms.hopper >= 1 && world.pipes && world.pipes.receive) {
        const room = world.pipes.room ? world.pipes.room(m.building, 'hm') : Infinity;
        const n = Math.min(Math.floor(ms.hopper), room);
        if (n > 0) { world.pipes.receive(m.building, 'hm', n); ms.hopper -= n; stats.delivered += n; ms.lifted = (ms.lifted || 0) + n; ms.liftAt = tick; }
      }
      // (its drifts' ways and whether they are wet, now and then; the pump at them)
      if (tick % 30 === 0) {
        ms.ways = m.drifts.map((d, i) => (d.face ? wayOf(world, m, d, ms.fronts.get(i)) : null));
        ms.wet = ms.ways.map((w) => (w ? wetOn(world, w) : null));
      }
      if ((tick & 3) === 0) pump(world, m, ms, dt * 4);
    }
    // Each miner's round
    for (const u of s.list) {
      if (u.dead) continue;
      const ms = s.mines.get(u.mine), m = ms && ms.m;
      if (!m || ms.tick !== tick) { u.dead = true; continue; }   // (his mine gone or no longer worked)
      const live = m.drifts.map((d, i) => i).filter((i) => m.drifts[i].face && !ms.fronts.get(i).spent);
      const di = live.length ? live[u.drift % live.length] : -1, d = di >= 0 ? m.drifts[di] : null, f = d ? ms.fronts.get(di) : null;
      const why = u.state === 'rest' ? null : killed(world, u, dt);
      if (why) {
        u.dead = true; u.why = why; ms.lostAt.push(tick); stats.died += 1; stats.why[why] = (stats.why[why] || 0) + 1;
        stats.deaths.push({ why, x: Math.round(u.x), y: Math.round(u.y), t: tick, state: u.state });
        continue;
      }
      // (water on his drift's way - its way out cut, or coming to him: back he goes and up, and waits at the head till it is dry)
      // (on his way out already, he waits at the head all the same)
      if (!u.flooded && (u.state === 'in' || u.state === 'drill' || u.state === 'back') && ms.wet && ms.wet[u.di]) {
        if (u.state !== 'back') u.state = 'back';
        u.flooded = true; stats.floods += 1;
      }
      if (u.state === 'rest') {
        u.t -= dt;
        if (u.t > 0) continue;
        if (!d || (u.flooded && ms.wet && ms.wet[di])) { u.t = 5; continue; }
        u.flooded = false; u.di = di; u.way = wayOf(world, m, d, f); u.pi = 0;
        u.x = m.head.x + 0.5; u.y = m.head.y - 1; u.state = 'down'; u.t = WORK_S;
      } else if (u.state === 'down') {
        if (ride(u, m, u.way[0].y, dt)) u.state = 'in';
      } else if (u.state === 'in') {
        // (along the drift's way to its end - the face)
        u.t -= dt;
        if (u.pi >= u.way.length) { u.state = 'drill'; u.dt = 0; continue; }
        if (toward(u, u.way[u.pi], dt)) u.pi += 1;
      } else if (u.state === 'drill') {
        u.t -= dt;
        const fr = ms.fronts.get(u.di);
        if (u.t <= 0 || !fr || fr.spent) { u.state = 'back'; continue; }
        u.dir = fr.dir;
        u.dt -= dt;
        if (u.dt > 0) continue;
        const net = netOf(world, m);
        if (!net) { u.state = 'back'; continue; }
        // (the machine's hopper full - the line not taking it in: the drill waits, no ore cut for nothing)
        if (ms.hopper + HM_PER[3] > HOPPER) { u.dt = DRILL_T; stats.waited += 1; continue; }
        // (on into what is open ahead first - the front's way is his; past the vein's far side, or too long in barren rock: spent)
        const box = fr.node && fr.node.box, past = box ? (fr.dir > 0 ? u.x > box.x1 + REACH : u.x < box.x0 - REACH) : false;
        // (barren rock is rock OUTSIDE the vein's box: inside it the ore lies in stringers between rock, and counted there, the front
        // was spent in the vein's middle with 42 of its ore left - the bottom cut's s7, its smaller vein - and the mine stood idle)
        const inBox = box && u.x >= box.x0 && u.x <= box.x1;
        if (past || (fr.rockCols > ROCK_COLS && !inBox)) { fr.spent = true; stats.spent += 1; u.state = 'back'; continue; }
        const hm = drill(world, u, fr, net);
        if (hm === null) {
          if (advance(world, u, fr)) { fr.rockCols += 1; u.dt = 0; continue; }
          fr.spent = true; stats.spent += 1; u.state = 'back'; continue;
        }
        if (hm > 0) { fr.rockCols = 0; u.dt = DRILL_T; stats.hm += hm; ms.hopper += hm; ms.won = (ms.won || 0) + hm; } else u.dt = ROCK_T;
      } else if (u.state === 'back') {
        // (back along his way to the cage, and up)
        const way = u.way || [];
        if (u.pi >= way.length) u.pi = way.length - 1;
        if (u.pi < 0 || !way.length) { u.state = 'up'; continue; }
        if (toward(u, way[u.pi], dt)) u.pi -= 1;
      } else if (u.state === 'up') {
        if (ride(u, m, m.head.y - 1, dt)) { u.state = 'rest'; u.t = REST_S; stats.shifts += 1; }
      }
    }
    if ((tick & 63) === 0 && s.list.some((u) => u.dead)) s.list = s.list.filter((u) => !u.dead);
  }

  // Drawn: a miner - boots, dark overalls with a bright band, a lamp-lit helmet, the drill at his front; at work, the hose at his back
  // laid along his drift to the machine, the ore running down it; the machine's lift going up the shaft while it lifts.
  const OVERALL = { left: [92, 70, 56], right: [56, 66, 84] }, BAND = [214, 196, 96], HELMET = [222, 176, 44], BOOTS = [40, 36, 34], LAMP = [255, 244, 190], DRILL = [130, 134, 140], HOSE = [34, 34, 38], ORE = [150, 86, 200];
  const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  function draw(renderer, world) {
    world = world || (window.pwApp && window.pwApp.world);
    const s = world && world.miners;
    if (!PW.MINERS || !s || !s.list.length) return;
    const { ctx, camera, view } = renderer, z = camera.zoom, tick = world.tick || 0;
    const fog = world.fogSide && PW.vision ? world.fogSide : null;
    const vx0 = camera.x - 4, vx1 = camera.x + view.width / z + 4, vy0 = camera.y - 4, vy1 = camera.y + view.height / z + H + 4;
    const rect = (x, y, w, h, c) => { ctx.fillStyle = css(c); ctx.fillRect(Math.round((x - camera.x) * z), Math.round((y - camera.y) * z), Math.max(1, Math.round(w * z)), Math.max(1, Math.round(h * z))); };
    for (const u of s.list) {
      if (u.dead || u.state === 'rest') continue;
      if (fog && u.side !== fog && !PW.vision.sees(world, fog, u.x, u.y - H)) continue;
      const x = Math.round(u.x), y = Math.round(u.y) + 1, w = Math.max(2, Math.round(H / 4));
      // (the hose: along his way from his back to the cage's foot - the machine - the ore running down it while he drills)
      if (u.state === 'drill' && u.way) {
        const hy = -Math.round(H * 0.35), pts = [...u.way.slice(0, Math.max(1, u.pi)).map((p) => ({ x: p.x, y: p.y + 1 })), { x, y }];
        for (let i = 0; i + 1 < pts.length; i += 1) {
          const a = pts[i], q = pts[i + 1], x0 = Math.min(a.x, q.x), x1 = Math.max(a.x, q.x);
          if (x1 < vx0 || x0 > vx1) continue;
          rect(x0, Math.min(a.y, q.y) + hy, Math.max(1, x1 - x0), Math.max(1, Math.abs(a.y - q.y)), HOSE);
        }
        const run = Math.abs(x - u.way[0].x);
        for (let k = (tick >> 1) % 8; k < run; k += 8) { const hx = x - u.dir * k; if (hx >= vx0 && hx <= vx1) rect(hx, y + hy, 1, 1, ORE); }
      }
      if (u.x < vx0 || u.x > vx1 || u.y < vy0 || u.y > vy1) continue;
      const legs = Math.round(H * 0.4), body = Math.round(H * 0.38), head = Math.max(1, H - legs - body), cloth = OVERALL[u.side] || OVERALL.left;
      rect(x - (w >> 1), y - 1, w, 1, BOOTS);
      rect(x - (w >> 1), y - legs - body, w, legs + body - 1, cloth);
      rect(x - (w >> 1), y - legs - Math.round(body / 2), w, 1, BAND);
      rect(x - (w >> 1), y - legs - body - head, w, head, HELMET);
      rect(x + (u.dir > 0 ? (w >> 1) : -(w >> 1) - 1), y - legs - body - head + 1, 1, 1, LAMP);
      if (u.state === 'drill') rect(u.dir > 0 ? x + (w >> 1) : x - (w >> 1) - Math.max(2, w), y - legs - Math.round(body / 2) - 1, Math.max(2, w), 2, DRILL);
    }
    // (the machine's lift: the ore going up the shaft while it lifts)
    for (const ms of s.mines.values()) {
      const m = ms.m;
      if (!m || !m.shaft || tick - (ms.liftAt || -1e9) > 60) continue;
      const x = m.shaft.x + 1;
      if (x < vx0 || x > vx1) continue;
      for (let yy = m.shaft.bottom - ((tick * 2) % 12); yy > m.head.y; yy -= 12) if (yy >= vy0 && yy <= vy1) rect(x, yy, 1, 2, ORE);
    }
  }
  PW.miners = { step, draw, stats, MINERS: miners, HM_PER };
})();
