// THE CIVILIANS (the user's 12-19 economy plan, stage 4 - PS's half, board/ECONOMY-CIVILIAN-PLAN-wgm-ps.md §5.3; PW.CIVILIANS, on by
// default): the people of a side, seen. Each lives in a population building of its side (its HOME - WGM's b.homes, else H(level) =
// POP_PER_LEVEL x level slots, today's POP) and works at a plant or a farm of its side (its POST - WGM's b.posts, else as many as a
// home of its level): it walks from its home's door to its post's door, works its shift inside, walks home, is home its while - a shift cycle with its
// phase its own, so the streets carry a few, never a crowd. Inside a building it is not drawn (WGM's lit windows and chimney show it:
// inside()). Its way is the troop planner's (PW.troops.plan), planned once a home-post pair and kept; followed leg by leg - walking
// over the ground, up and down ladders, over a gap. THE POPULATION RULE (the user's 12-19): a side's SM production - what its farms
// yield a minute (pw-pipes' farmRate), eased - over SM a head eats a minute (EAT_HEAD) is how many it keeps: under it, one more
// comes to a home with room every SPAWN_S; over it a while, the newest at home walk out of the door and are gone. A
// civilian: no gun is laid on it (the user's rec 5), but a blast, fire, water or a fall of debris kills it; a fight near sends it
// home at a run; its home gone, it finds another of its side with room, or leaves. With no post to be had, it walks to a base of its
// side with room (PW.game's stage 6, WGM's b.troops = { n, cap }) and goes in, one of its troops: b.troops.n + 1, one less of the people
// - the homes fill again by the rule.
(function () {
  const PW = window.PW;
  if (PW.CIVILIANS === undefined) PW.CIVILIANS = true;
  const { M, ID_MASK } = PW;
  const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n), uci = PW.uci || sci;
  const WALK = sc(26);           // cells/s a civilian walks (a man's own pace, the farmers')
  const RUN = sc(48);            // ... running home from a fight
  const CLIMB = sc(30);          // ... up or down a ladder
  const WORK_S = 90;             // s a shift at its post
  const HOME_S = 60;             // s at home between shifts
  const SPAWN_S = 2;             // s between one coming to a side's homes and the next (and one leaving)
  const LEAVE_S = 4;             // s one leaving walks off before it is gone
  const knobs = { EAT_HEAD: 2 };  // EAT_HEAD: SM a head eats a minute - the cap's divisor (a balance knob, live: PMS measures)
  const EASE_S = 60;             // s the side's production is eased over for its cap
  const OVER_S = 20;             // s a side stays over its cap before its newest start to leave
  const PLAN_GAP = 6;            // ticks between one way planned and the next (a plan is a few ms)
  const POP_PER_LEVEL = 6;       // home slots a level, where WGM's b.homes are not in (pw-capital-growth's POP_PER_LEVEL)
  const ROUTE_LIFE = 120;        // s a planned way is kept
  const UNREACH_S = 60;          // s a pair with no way between is let be
  const STRANDED_S = 60;         // s one cut off from its way waits, and is gone
  const FLEE_R = sc(120);        // a blast this near a walking civilian sends it home
  const BURNS = 250;             // heat at its feet that kills it
  const CLIMB_MOST = sci(16), DROP_MOST = sci(30);   // rows it steps up and down at once following the ground (the farmers')
  const H = Math.max(6, Math.round(24 / K));   // rows a civilian stands, about a trooper's
  const HALF = uci(3);
  const homesOf = (b) => (b.homes && b.homes.length) || POP_PER_LEVEL * Math.max(1, b.level || 1);
  // (a place at work for each that lives in a home: POP_PER_LEVEL a level too, where WGM's b.posts are not in)
  const postsOf = (b) => (b.posts && b.posts.length) || POP_PER_LEVEL * Math.max(1, b.level || 1);
  const CHIMNEY_EVERY = 45;      // ticks between one puff of a home's chimney and the next, while anyone is home (WGM's b.chimney)
  // (the population rule's inputs for a side - PMS measures the cap against the side's SM production: stats(side) - and the counts
  // over all, stats.born etc.)
  const stats = Object.assign(function (side, world) {
    world = world || (window.pwApp && window.pwApp.world);
    const s = world && world.civilians, by = (s && s.bySide[side]) || {};
    return { capNow: cap(world, side), smPerMin: (s && s.rates[side]) || 0, eatHead: knobs.EAT_HEAD, alive: count(world, side), spawned: by.spawned || 0, left: by.left || 0, enlisted: by.enlisted || 0 };
  }, { born: 0, left: 0, died: 0, stranded: 0, shifts: 0, plans: 0, unreached: 0, cut: 0, fled: 0, rehomed: 0, enlisted: 0, why: {}, ms: 0, msSum: 0, steps: 0 });

  function state(world) {
    let s = world.civilians;
    if (!s) s = world.civilians = { list: [], routes: new Map(), queue: [], homes: [], posts: [], seen: -1, caps: {}, rates: {}, bySide: {}, spawnAt: {}, next: 1 };
    return s;
  }
  const sideOf = (b) => b.faction || b.side || null;
  // (a building of its side that stands: a level-up under way keeps its people - a site begun from nothing has none yet)
  const standing = (b) => !!b && !!b.body && !b.ruined && !b.dismantled && !b.neutral && (!b.underConstruction || (b.level || 1) > 1);
  // (its door nearest x, and the cell before it a man stands on: WGM's slot doors (b.homes / b.posts { door: {x, y} }) as they
  // are; else the record's doors - out from the face, a body's breadth clear of it)
  function doorAt(b, x) {
    const mid = (b.body.left + b.body.right) / 2;
    const slots = (b.homes && b.homes.length ? b.homes : b.posts && b.posts.length ? b.posts : []).filter((q) => q && q.door);
    if (slots.length) {
      const d = slots.reduce((a, q) => (Math.abs(q.door.x - x) < Math.abs(a.door.x - x) ? q : a)).door;
      return { x: d.x, y: d.y, side: d.x < mid ? -1 : 1 };
    }
    const ds = b.doors || [];
    const d = ds.length ? ds.reduce((a, q) => (Math.abs(q.x - x) < Math.abs(a.x - x) ? q : a)) : null;
    const side = d ? (d.side || (d.x < mid ? -1 : 1)) : (x < mid ? -1 : 1);
    const dx = d ? d.x : (side < 0 ? b.body.left : b.body.right);
    return { x: dx + side * (HALF + 1), y: d && d.bottom !== undefined ? d.bottom : b.ground - 1, side };
  }
  const blocks = (world, x, y) => (PW.troops && PW.troops.blocks ? PW.troops.blocks(world, x, y) : (PW.get(world, x, y) & ID_MASK) !== M.AIR);
  const bears = (world, x, y) => blocks(world, x, y + 1) || (PW.get(world, x, y + 1) & ID_MASK) === M.PLATFORM;
  const stands = (world, cx, y) => !blocks(world, cx, y) && !blocks(world, cx, y - Math.floor(H / 2)) && !blocks(world, cx, y - H + 1) && bears(world, cx, y);
  // (the row its feet are on at x, nearest y0: up a step or down one - none, its way cut)
  function feet(world, x, y0) {
    const cx = Math.floor(x), y = Math.round(y0);
    for (let k = 0; k <= DROP_MOST; k += 1) {
      if (stands(world, cx, y + k)) return y + k;
      if (k && k <= CLIMB_MOST && stands(world, cx, y - k)) return y - k;
    }
    return null;
  }

  // The homes and posts, kept a while: standing population buildings (homes), plants and farms (posts), by side.
  function survey(world, s) {
    const tick = world.tick || 0;
    if (s.seen >= 0 && tick - s.seen < 30) return;
    s.seen = tick;
    s.homes = []; s.posts = []; s.bases = [];
    for (const b of world.buildings || []) {
      if (!standing(b) || !sideOf(b)) continue;
      if (b.type === 'population' && !b.mil) s.homes.push(b);
      else if (b.type === 'plant' || b.type === 'farm') s.posts.push(b);
      else if (b.type === 'military' && b.troops) s.bases.push(b);
    }
  }
  const live = (s) => s.list.filter((u) => !u.dead);
  // The side's SM production a minute: what its farms yield (pw-pipes' farmRate - their fields' ripeness, SM a second), whether
  // the lines take it in now or it waits in a store; eased over EASE_S, a field cut or a farm lost felt over a minute, not at once.
  function production(world, s, side, dt) {
    const fr = world.pipes && world.pipes.farmRate;
    let raw = 0;
    if (fr) for (const b of s.posts) if (b.type === 'farm' && sideOf(b) === side) raw += fr(b.id) * 60;
    const was = s.rates[side];
    return was === undefined ? raw : was + (raw - was) * Math.min(1, dt / EASE_S);
  }
  function cap(world, side) {
    const s = world.civilians;
    return s && s.caps[side] !== undefined ? s.caps[side] : 0;
  }
  // (how many of a side are alive - or in one state: 'home', 'work', 'walking'; given an object, all at once - total (= alive),
  // employed (those with a post), home, work, walking - WGM's
  // economy() reads POP and WORKERS off it)
  function count(world, side, st) {
    const s = world.civilians;
    const mine = s ? s.list.filter((u) => !u.dead && (!side || u.side === side)) : [];
    const walking = (u) => u.state === 'walk' || u.state === 'leave';
    if (st && typeof st === 'object') return { total: mine.length, alive: mine.length, employed: mine.filter((u) => u.post).length, home: mine.filter((u) => u.state === 'home').length, work: mine.filter((u) => u.state === 'work').length, walking: mine.filter(walking).length };
    return st ? mine.filter((u) => (st === 'walking' ? walking(u) : u.state === st)).length : mine.length;
  }
  // (who is inside building id: at home in it, at work in it - WGM's lights and chimney read it)
  function inside(world, id) {
    const s = world.civilians, out = { home: 0, work: 0 };
    if (!s) return out;
    for (const u of s.list) if (!u.dead) { if (u.state === 'home' && u.home === id) out.home += 1; else if (u.state === 'work' && u.post === id) out.work += 1; }
    return out;
  }

  function create(world, side, home) {
    const s = state(world), d = doorAt(home, (home.body.left + home.body.right) / 2), tick = world.tick || 0;
    const seed = (stats.born * 2654435761 + home.id * 977) >>> 0;
    const u = { id: s.next++, side, home: home.id, post: 0, x: d.x + 0.5, y: d.y, state: 'home', t: (seed % 1000) / 1000 * HOME_S, born: tick, seed, dir: -d.side, dead: false, route: null, flee: false };
    s.list.push(u);
    stats.born += 1;
    const by = s.bySide[side] || (s.bySide[side] = {});
    by.spawned = (by.spawned || 0) + 1;
    return u;
  }
  // (its post: the nearest of its side's plants and farms with a free place, the way there not known to be shut)
  function assign(world, u, post) {
    const s = state(world), home = world.buildings[u.home - 1];
    if (post !== undefined) { u.post = post ? post.id : 0; return u.post; }
    if (!home) { u.post = 0; return 0; }
    const tick = world.tick || 0, hx = (home.body.left + home.body.right) / 2;
    const taken = new Map();
    for (const q of s.list) if (!q.dead && q.post) taken.set(q.post, (taken.get(q.post) || 0) + 1);
    let best = null, bd = Infinity;
    for (const p of s.posts) {
      if (sideOf(p) !== u.side || (taken.get(p.id) || 0) >= postsOf(p)) continue;
      const r = s.routes.get(`${home.id}>${p.id}`);
      if (r && !r.reached && tick - r.tick < UNREACH_S * 60) continue;
      const d = Math.abs((p.body.left + p.body.right) / 2 - hx);
      if (d < bd) { bd = d; best = p; }
    }
    u.post = best ? best.id : 0;
    return u.post;
  }

  // Its way from a to b (building records): the pair's kept way, else asked for - planned at the tick's turn (one a tick).
  function routeOf(world, s, a, b) {
    const key = `${a.id}>${b.id}`, r = s.routes.get(key), tick = world.tick || 0;
    if (r && tick - r.tick < (r.reached ? ROUTE_LIFE : UNREACH_S) * 60) return r;
    if (!s.queue.includes(key)) s.queue.push(key);
    return null;
  }
  function planOne(world, s) {
    const key = s.queue.shift();
    if (!key) return;
    const [ai, bi] = key.split('>').map(Number), a = world.buildings[ai - 1], b = world.buildings[bi - 1];
    if (!standing(a) || !standing(b)) return;
    const from = doorAt(a, (b.body.left + b.body.right) / 2), to = doorAt(b, (a.body.left + a.body.right) / 2);
    const fy = feet(world, from.x, from.y), ty = feet(world, to.x, to.y);
    let p = null;
    if (fy !== null && ty !== null && PW.troops && PW.troops.plan) p = PW.troops.plan(world, { x: from.x, y: fy }, { x: to.x, y: ty });
    stats.plans += 1;
    const reached = !!(p && p.reached);
    if (!reached) stats.unreached += 1;
    const last = p && p.legs.length ? p.legs[p.legs.length - 1] : null;
    s.routes.set(key, { legs: reached ? p.legs : [], reached, near: reached || !last ? null : { x: last.x, y: last.y }, planned: !!p, tick: world.tick || 0, from: { x: from.x, y: fy === null ? from.y : fy }, to: { x: to.x, y: ty === null ? to.y : ty } });
  }
  // (out of a door onto its way)
  function setOff(u, r, to) {
    u.route = { legs: r.legs, at: 0, to, start: r.from };
    u.x = r.from.x + 0.5; u.y = r.from.y; u.state = 'walk'; u.stuck = 0;
  }
  // (back the way it came, home: each leg begun walked back to where it began, up for down)
  function turnBack(u) {
    const ls = u.route.legs, back = [];
    for (let i = Math.min(u.route.at, ls.length - 1); i >= 0; i -= 1) {
      const to = i > 0 ? ls[i - 1] : u.route.start, m = ls[i].mode;
      back.push({ mode: m === 'up' ? 'down' : m === 'down' ? 'up' : m === 'walk' ? 'walk' : 'jump', x: Math.floor(to.x), y: to.y });
    }
    u.route = { legs: back, at: 0, to: 'home', start: { x: u.x, y: u.y } };
  }
  // (a base of its side to join: the nearest with room for one more - its troops and those on their way to it under its cap - and a
  // way to it not known to be shut)
  function baseFor(world, s, u, home) {
    const tick = world.tick || 0, hx = (home.body.left + home.body.right) / 2;
    let best = null, bd = Infinity;
    for (const b of s.bases) {
      if (sideOf(b) !== u.side || !b.troops) continue;
      const going = s.list.filter((q) => !q.dead && q.state === 'walk' && q.base === b.id && q.route && q.route.to === 'base').length;
      if (b.troops.n + going >= b.troops.cap) continue;
      const r = s.routes.get(`${home.id}>${b.id}`);
      if (r && !r.reached && tick - r.tick < UNREACH_S * 60) continue;
      const d = Math.abs((b.body.left + b.body.right) / 2 - hx);
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  // One step along its way: walking over the ground (up a step, down one), up or down a ladder, over a gap. Done: true; its way cut: null.
  function follow(world, u, dt) {
    const r = u.route, w = r.legs[r.at];
    if (!w) return true;
    const sp = (u.flee ? RUN : WALK) * dt, tx = w.x + 0.5;
    if (w.mode === 'walk') {
      const d = tx - u.x;
      if (Math.abs(d) <= sp) { u.x = tx; const fy = feet(world, u.x, u.y); u.y = fy === null ? w.y : fy; r.at += 1; return !r.legs[r.at]; }
      const nx = u.x + Math.sign(d) * sp, fy = feet(world, nx, u.y);
      if (fy === null) return null;
      u.x = nx; u.y = fy; u.dir = Math.sign(d);
      return false;
    }
    if (w.mode === 'up' || w.mode === 'down') {
      u.x = tx;
      const d = w.y - u.y, c = CLIMB * dt;
      if (Math.abs(d) <= c) { u.y = w.y; r.at += 1; return !r.legs[r.at]; }
      u.y += Math.sign(d) * c;
      return false;
    }
    // (a jump or a scramble: across to its end, straight)
    const dx = tx - u.x, dy = w.y - u.y, len = Math.hypot(dx, dy);
    if (len <= sp) { u.x = tx; u.y = w.y; r.at += 1; return !r.legs[r.at]; }
    u.x += dx / len * sp; u.y += dy / len * sp; if (dx) u.dir = Math.sign(dx);
    return false;
  }
  // (dead: a blast on it this tick or the last, its feet in fire, its head under water, debris come down over it)
  function killed(world, u) {
    const t = world.tick || 0;
    for (const e of world.blastLog || []) if (t - e.tick <= 1 && Math.hypot(e.x - u.x, e.y - (u.y - H / 2)) < e.r * 1.1) return 'blast';
    const x = Math.round(u.x), y = Math.round(u.y);
    if (PW.heatAt && PW.heatAt(world, x, y) > BURNS) return 'fire';
    if ((PW.get(world, x, y - H + 2) & ID_MASK) === M.WATER) return 'water';
    if (u.route && u.route.legs[u.route.at] && u.route.legs[u.route.at].mode === 'walk' && blocks(world, x, y - Math.floor(H / 2)) && blocks(world, x, y - H + 1)) return 'buried';
    return null;
  }
  function die(s, u, why) {
    u.dead = true; u.why = why; stats.died += 1; stats.why[why] = (stats.why[why] || 0) + 1;
  }
  // (a fight near: a blast within FLEE_R this last second)
  const fightNear = (world, u) => (world.blastLog || []).some((e) => (world.tick || 0) - e.tick <= 60 && Math.hypot(e.x - u.x, e.y - u.y) < FLEE_R);

  function step(world, dt) {
    if (!PW.CIVILIANS) return;
    const t0 = performance.now();
    const s = state(world), tick = world.tick || 0;
    survey(world, s);
    // (a way asked for, at its turn)
    if (tick - (s.plannedAt || -PLAN_GAP) >= PLAN_GAP && s.queue.length) { s.plannedAt = tick; planOne(world, s); }
    // THE POPULATION RULE: each side's cap from its SM production; under it one comes to a home with room, over it a while one goes
    const sides = new Set([...s.homes.map(sideOf), ...s.list.filter((u) => !u.dead).map((u) => u.side)]);
    for (const side of sides) {
      s.rates[side] = production(world, s, side, dt);
      const slots = s.homes.filter((b) => sideOf(b) === side).reduce((n, b) => n + homesOf(b), 0);
      s.caps[side] = Math.min(slots, Math.floor(s.rates[side] / knobs.EAT_HEAD));
      const mine = s.list.filter((u) => !u.dead && u.side === side && u.state !== 'leave');
      const over = mine.length > s.caps[side] + Math.max(1, Math.round(s.caps[side] * 0.1));
      s.overFor = s.overFor || {};
      s.overFor[side] = over ? (s.overFor[side] || 0) + dt : 0;
      if (tick < (s.spawnAt[side] || 0)) continue;
      if (mine.length < s.caps[side]) {
        // (to the home least full)
        const held = new Map();
        for (const u of mine) held.set(u.home, (held.get(u.home) || 0) + 1);
        let best = null, bf = 1;
        for (const b of s.homes) if (sideOf(b) === side) { const f = (held.get(b.id) || 0) / homesOf(b); if (f < bf) { bf = f; best = b; } }
        if (best) { const u = create(world, side, best); assign(world, u); }
        s.spawnAt[side] = tick + SPAWN_S * 60;
      } else if (s.overFor[side] > OVER_S) {
        // (the newest at home walks out of its door and is gone)
        const u = mine.filter((q) => q.state === 'home').sort((a, b) => b.born - a.born)[0];
        if (u) {
          const hb = world.buildings[u.home - 1], d = hb && hb.body ? doorAt(hb, u.x) : null;
          if (d) { u.x = d.x + 0.5; u.y = feet(world, u.x, d.y) ?? d.y; u.dir = d.side; }
          u.state = 'leave'; u.t = LEAVE_S; u.route = null;
        }
        s.spawnAt[side] = tick + SPAWN_S * 60;
      }
    }
    // Each one's round
    for (const u of s.list) {
      if (u.dead) continue;
      const home = world.buildings[u.home - 1], post = u.post ? world.buildings[u.post - 1] : null;
      // (its home gone: another of its side with room, or it leaves)
      if (!standing(home) && u.state !== 'leave') {
        const held = new Map();
        for (const q of s.list) if (!q.dead && q !== u) held.set(q.home, (held.get(q.home) || 0) + 1);
        const nh = s.homes.filter((b) => sideOf(b) === u.side && (held.get(b.id) || 0) < homesOf(b)).sort((a, b) => Math.abs(a.body.left - u.x) - Math.abs(b.body.left - u.x))[0];
        if (nh) { const was = u.home; u.home = nh.id; stats.rehomed += 1; if (u.state === 'home' || u.state === 'work') { u.state = 'home'; u.t = 0; } void was; }
        else { u.state = 'leave'; u.t = LEAVE_S; u.route = null; }
        continue;
      }
      if (u.post && !standing(post)) { if (u.state === 'work') { u.state = 'home'; u.t = 0; } u.post = 0; }
      if (u.state === 'home') {
        u.t -= dt;
        if (u.t > 0) continue;
        if (!u.post && (tick + u.id) % 600 === 0) assign(world, u);
        if (!u.post) {
          // (no post to be had: to a base of its side with room, to join its troops - PW.game's stage 6, b.troops)
          if ((tick + u.id) % 60 !== 0) continue;
          const base = baseFor(world, s, u, home);
          if (!base) continue;
          const r = routeOf(world, s, home, base);
          if (!r || !r.reached) continue;
          setOff(u, r, 'base'); u.base = base.id;
          continue;
        }
        const r = routeOf(world, s, home, world.buildings[u.post - 1]);
        if (!r) continue;
        if (!r.reached) { u.post = 0; u.t = HOME_S; continue; }
        setOff(u, r, 'post');
      } else if (u.state === 'work') {
        u.t -= dt;
        if (u.t > 0) continue;
        const r = routeOf(world, s, post, home);
        if (!r) continue;
        // (no way home from its post: it stays at its work, and asks again its shift's length on)
        if (!r.reached) { u.t = WORK_S; continue; }
        setOff(u, r, 'home');
        stats.shifts += 1;
      } else if (u.state === 'walk') {
        const why = killed(world, u);
        if (why) { die(s, u, why); continue; }
        // (a fight near: home at a run)
        if (!u.flee && (u.route.to === 'post' || u.route.to === 'base') && fightNear(world, u)) { u.flee = true; stats.fled += 1; turnBack(u); }
        const r = follow(world, u, dt);
        if (r === null) {
          // (debris come down round its legs, not over its head - see killed: it climbs on to the heap, the nearest it stands on in
          // its column within its height; none - the heap over it - buried. It waited IN the rubble, cut off, for STRANDED_S: the gate's
          // pw-civilians s7 at ps-plancap, one 38 s at 3112,778 in a fallen block's rubble on its way to a base)
          const cx = Math.floor(u.x), cy = Math.round(u.y);
          if (blocks(world, cx, cy)) {
            let up = -1;
            for (let k = 1; k < H && up < 0; k += 1) if (stands(world, cx, cy - k)) up = cy - k;
            if (up < 0) { die(s, u, 'buried'); continue; }
            u.y = up;
          }
          // (its way cut: it waits a while for it, asking for its way from where it is; long cut off, it is gone)
          u.stuck = (u.stuck || 0) + dt;
          if (u.stuck === dt) stats.cut += 1;
          if (u.stuck > STRANDED_S) { u.dead = true; u.why = 'stranded'; stats.stranded += 1; }
          continue;
        }
        u.stuck = 0;
        if (r) {
          if (u.route.to === 'base') {
            // (at the base's door: in it goes, one of its troops - out of the people; the base full meanwhile, home the way it came)
            const b = world.buildings[u.base - 1];
            if (standing(b) && b.troops && b.troops.n < b.troops.cap) {
              b.troops.n += 1; u.dead = true; u.why = 'enlisted'; stats.enlisted += 1;
              const by = s.bySide[u.side] || (s.bySide[u.side] = {}); by.enlisted = (by.enlisted || 0) + 1;
            } else turnBack(u);
            continue;
          }
          if (u.route.to === 'post' && post) { u.state = 'work'; u.t = WORK_S; }
          else { u.state = 'home'; u.t = HOME_S; u.flee = false; }
          u.route = null;
        }
      } else if (u.state === 'leave') {
        u.t -= dt;
        const nx = u.x + u.dir * WALK * dt, fy = feet(world, nx, u.y);
        if (fy !== null) { u.x = nx; u.y = fy; }
        if (u.t <= 0) { u.dead = true; u.why = 'left'; stats.left += 1; const by = s.bySide[u.side] || (s.bySide[u.side] = {}); by.left = (by.left || 0) + 1; }
      }
    }
    // (a home's chimney while anyone is home: a thin puff of smoke at WGM's b.chimney, the first open cell over it - the fire's smoke)
    if (tick % CHIMNEY_EVERY === 0) {
      const home = new Set();
      for (const u of s.list) if (!u.dead && u.state === 'home') home.add(u.home);
      for (const b of s.homes) {
        const c = b.chimney;
        if (!c || !home.has(b.id)) continue;
        for (let k = 1; k <= 3; k += 1) {
          const id = PW.get(world, c.x, c.y - k) & ID_MASK;
          if (id === M.AIR) { PW.set(world, c.x, c.y - k, M.SMOKE | (2 + (PW.hash2(c.x, tick) & 1)) << 6, { quiet: true }); stats.puffs = (stats.puffs || 0) + 1; break; }
          if (id !== M.SMOKE) break;
        }
      }
    }
    // (the gone let go of, now and then; old ways forgotten)
    if ((tick & 63) === 0) {
      if (s.list.some((u) => u.dead)) s.list = s.list.filter((u) => !u.dead);
      for (const [k, r] of s.routes) if (tick - r.tick > ROUTE_LIFE * 60 * 2) s.routes.delete(k);
    }
    { const ms = performance.now() - t0; stats.ms = stats.ms * 0.95 + ms * 0.05; stats.msSum += ms; stats.steps += 1; }
  }

  // Drawn while out of doors: a small civilian - shoes, trousers, a coat of its own colour (warm on the left's side, cool on the
  // right's), bare head, dark hair. Behind the units, over the crops (pw-app).
  const COATS = { left: [[120, 96, 78], [138, 120, 92], [104, 88, 72], [150, 128, 104]], right: [[86, 98, 116], [104, 110, 120], [78, 92, 102], [118, 124, 132]] };
  const TROUSERS = [[64, 60, 58], [76, 70, 60], [58, 62, 70]], SKIN = [176, 150, 126], HAIR = [58, 46, 38];
  const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  function draw(renderer, world) {
    world = world || (window.pwApp && window.pwApp.world);
    const s = world && world.civilians;
    if (!PW.CIVILIANS || !s || !s.list.length) return;
    const { ctx, camera, view } = renderer, z = camera.zoom;
    const fog = world.fogSide && PW.vision ? world.fogSide : null;
    const vx0 = camera.x - 4, vx1 = camera.x + view.width / z + 4, vy0 = camera.y - 4, vy1 = camera.y + view.height / z + H + 4;
    const rect = (x, y, w, h, c) => { ctx.fillStyle = css(c); ctx.fillRect(Math.round((x - camera.x) * z), Math.round((y - camera.y) * z), Math.max(1, Math.round(w * z)), Math.max(1, Math.round(h * z))); };
    for (const u of s.list) {
      if (u.dead || (u.state !== 'walk' && u.state !== 'leave')) continue;
      if (u.x < vx0 || u.x > vx1 || u.y < vy0 || u.y > vy1) continue;
      if (fog && u.side !== fog && !PW.vision.sees(world, fog, u.x, u.y - H)) continue;
      const x = Math.round(u.x), y = Math.round(u.y) + 1, w = Math.max(2, Math.round(H / 4));
      const legs = Math.round(H * 0.42), body = Math.round(H * 0.36), head = Math.max(1, H - legs - body);
      const coat = (COATS[u.side] || COATS.left)[u.seed % 4], tr = TROUSERS[(u.seed >>> 3) % 3];
      // (its stride: the legs apart every other step)
      const stride = ((Math.floor(u.x / Math.max(1, w)) & 1) === 1) ? 1 : 0;
      rect(x - (w >> 1) - stride, y - legs, w + stride * 2, legs, tr);
      rect(x - (w >> 1), y - legs - body, w, body, coat);
      rect(x - (w >> 1), y - legs - body - head, w, head, SKIN);
      rect(x - (w >> 1), y - legs - body - head, w, 1, HAIR);
    }
  }
  PW.civilians = { step, draw, create, assign, count, cap, inside, stats, HOMES: homesOf, POSTS: postsOf, knobs };
})();
