// THE FARMERS (the user's 12-19 economy plan, stage 3 - PS's half, board/ECONOMY-CIVILIAN-PLAN-wgm-ps.md §5.2; PW.FARMERS, on by default):
// a farm's SM is brought in by its people, seen. Each farm's main building (a farm record with a sown field) keeps FARMERS(level) of
// them: each walks out over its field to the ripest standing stalk, cuts it - the stalk gone from the field till the crop is drawn
// again - and carries the sheaf back to the building's door, and unloads it: into the farm's store (b.store, WGM's stage 3) where it
// has one, else into the supply line at its core (PW.pipes.receive), as the farm's own SM went in before. What a farm yields is what it
// yielded - its field's ripeness, PW.pipes' farmRate - owed as it ripens and carried in by its farmers: with them at work the farm's core
// feeds no SM of its own (pw-pipes' produce), so nothing is counted twice; a farm they do not serve (no field on its record yet - WGM's
// unification) feeds its SM as before. A farmer is a civilian: no gun is laid on it (the user's 12-19 rec 5), but a blast, fire or
// water kills it - another comes out of the building BACK_FOR on, while the farm stands.
(function () {
  const PW = window.PW;
  if (PW.FARMERS === undefined) PW.FARMERS = true;
  const { M, ID_MASK } = PW;
  const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
  const WALK = sc(26);           // cells/s a farmer walks (a man's own pace, the nimble troops' 26)
  const CUT_T = 1.2;             // s a stalk takes to cut
  const UNLOAD_T = 0.8;          // s to unload a sheaf
  const CARRY = 20;              // SM a sheaf carries at most - the line's backlog at a core (what the farm owes, up to it)
  const OWED_MOST = 80;          // SM a farm may owe its line, at most (its farmers gone: what it would have yielded meanwhile, kept)
  const BACK_FOR = 30;           // s before a farmer lost is replaced
  const REGROW = 60;             // s before the cut stalks are drawn again
  const BARRED = 30;             // s a stalk it could not walk to is left alone
  // (rows a farmer climbs up and steps down at once - about a metre up, two down, out of a ditch between a plate's edge and its field
  // (s11's #27, 7-8 rows); more, it turns back)
  const CLIMB_MOST = sci(16), DROP_MOST = sci(30);
  const H = Math.max(6, Math.round(24 / K));   // rows a farmer stands, about a trooper's
  const BURNS = 250;             // heat at its feet that kills it
  const farmers = (level) => 2 + Math.floor((level || 1) / 2);
  const stats = { born: 0, cut: 0, unloaded: 0, sm: 0, died: 0, regrown: 0, accrued: 0, capped: 0, full: 0, lostCarry: 0, why: {} };

  function state(world) {
    let s = world.farmers;
    if (!s) s = world.farmers = { list: [], farms: new Map() };
    return s;
  }
  // (its strips: WGM's b.fields - a grown farm's live strips, the house between them - else its own field; never a composite reading,
  // whose span crosses the house)
  const fieldsOf = (b) => {
    const list = (b.fields && b.fields.length ? b.fields : [b.field, b.lotField]).filter((f) => f && !f.composite && f.stalks && f.stalks.length);
    return list.length ? list : null;
  };
  // (the building's door nearest x)
  const doorOf = (b, mid) => {
    const ds = b.doors || [];
    if (!ds.length) return { x: mid < (b.body.left + b.body.right) / 2 ? b.body.left - 1 : b.body.right + 1 };
    return ds.reduce((a, d) => (Math.abs(d.x - mid) < Math.abs(a.x - mid) ? d : a));
  };
  const ground = (world, x) => world.groundTop[Math.max(0, Math.min(world.width - 1, Math.round(x)))] - 1;
  // (a stalk still standing at x: crop over the field's row there)
  const standing = (world, f, x) => {
    const y = PW.settlementTools ? PW.settlementTools.fieldY(f, x) : f.y;
    return (PW.getFlags(world, x, y - 1) & PW.FLAG.FLORA) !== 0 && !!PW.getLayer(world, 'deco', x, y - 1);
  };
  // Does a farmer of PW.farmers carry farm b's SM? (pw-pipes' produce: then its core feeds none)
  function serves(world, id) {
    if (!PW.FARMERS) return false;
    const s = world.farmers;
    // (served this tick or the last: the supply lines step before the farmers or after them in a tick)
    return !!s && s.farms.has(id) && (world.tick || 0) - s.farms.get(id).tick <= 1;
  }
  function spawn(world, s, b, fs, fl) {
    const d = doorOf(b, (fl[0].x0 + fl[0].x1) / 2), x = d.x + 0.5;
    const u = { born: world.tick || 0, farm: b.id, side: b.faction || b.side || null, x, y: ground(world, x), state: 'out', t: 0, carry: 0, target: -1, dir: 1, dead: false, seed: (stats.born * 977 + b.id * 31) >>> 0 };
    s.list.push(u);
    fs.n += 1;
    stats.born += 1;
    return u;
  }
  // (the ripest standing stalk not another's: the nearest of those the hash prefers - farmers spread over the field)
  // (nor one it found it could not walk to - barred a while: the other strips its own, s7's #27 whose west strip lies over a face)
  function pick(world, s, fl, u, fs) {
    const taken = new Set(s.list.filter((q) => q !== u && !q.dead && q.target >= 0).map((q) => q.target));
    const tick = world.tick || 0;
    let best = -1, bd = Infinity, bf = null;
    for (const f of fl) for (const st of f.stalks) {
      if (taken.has(st.x) || (fs && fs.barred.get(st.x) > tick) || !standing(world, f, st.x)) continue;
      const d = Math.abs(st.x - u.x) + (PW.hash2(st.x, u.seed) % 40);
      if (d < bd) { bd = d; best = st.x; bf = f; }
    }
    u.tf = bf;
    return best;
  }
  // (cut: the stalk's cells taken off the field - drawn again with the crop, see REGROW)
  function cut(world, f, x) {
    const y = PW.settlementTools ? PW.settlementTools.fieldY(f, x) : f.y;
    for (const cx of [x, x + 1]) for (let i = 1; i <= sci(40); i += 1) {
      if (!(PW.getFlags(world, cx, y - i) & PW.FLAG.FLORA)) continue;
      PW.setLayer(world, 'deco', cx, y - i, 0);
      PW.setFlag(world, cx, y - i, PW.FLAG.FLORA | PW.FLAG.FIELD, false);
    }
  }
  function deliver(world, b, amount) {
    if (!(amount > 0)) return 0;
    if (b.store && b.store.cap > 0) {
      const room = Math.max(0, b.store.cap - (b.store.sm || 0)), n = Math.min(room, amount);
      b.store.sm = (b.store.sm || 0) + n;
      b.store.in = (b.store.in || 0) + n;   // (its ledger, pw-pipes')
      return n;
    }
    // (into its line no more than its core takes in now - its backlog's room: past it the line lets it go; what does not go in is kept)
    if (world.pipes && world.pipes.receive) { const n = Math.min(amount, world.pipes.room ? world.pipes.room(b.id, 'sm') : amount); if (n > 0) world.pipes.receive(b.id, 'sm', n); return Math.max(0, n); }
    return 0;
  }
  // (dead: a blast on it this tick, its feet in fire, its head under water)
  function killed(world, u) {
    const t = world.tick || 0;
    // (this tick or the last: a blast between two of its steps)
    for (const e of world.blastLog || []) if (t - e.tick <= 1 && Math.hypot(e.x - u.x, e.y - (u.y - H / 2)) < e.r * 1.1) return 'blast';
    if (PW.heatAt && PW.heatAt(world, Math.round(u.x), Math.round(u.y)) > BURNS) return 'fire';
    if ((PW.get(world, Math.round(u.x), Math.round(u.y - H + 2)) & ID_MASK) === M.WATER) return 'water';
    return null;
  }
  function walk(world, u, to, dt) {
    const d = to - u.x;
    if (Math.abs(d) < 1) { u.x = to; return true; }
    const s = Math.sign(d), nx = u.x + s * Math.min(Math.abs(d), WALK * dt), ny = ground(world, nx);
    if (u.y - ny > CLIMB_MOST || ny - u.y > DROP_MOST) return null;   // (a face it does not walk: given up)
    // (nor ground a fire or a blast has left too hot to stand on: it turns back, as anyone would)
    if (PW.heatAt && PW.heatAt(world, Math.round(nx), Math.round(ny)) > BURNS * 0.7) return null;
    u.x = nx; u.y = ny; u.dir = s;
    return false;
  }
  function step(world, dt) {
    if (!PW.FARMERS) return;
    const s = state(world), tick = world.tick || 0;
    // (the farms they serve, this tick: standing farms with a sown field)
    for (const b of world.buildings || []) {
      if (!b || b.type !== 'farm' || b.plate || !b.body || b.ruined) continue;
      const fl = fieldsOf(b);
      if (!fl) continue;
      let fs = s.farms.get(b.id);
      if (!fs) { fs = { owed: 0, n: 0, lostAt: [], cut: [], barred: new Map(), tick }; s.farms.set(b.id, fs); }
      fs.tick = tick;
      const rate = world.pipes && world.pipes.farmRate ? world.pipes.farmRate(b.id) : 0;
      stats.accrued += rate * dt;
      // (past what it may owe: let go - its store full, the crop standing (full), or its farmers not keeping up (capped))
      if (fs.owed + rate * dt > OWED_MOST) { const over = fs.owed + rate * dt - OWED_MOST; stats.capped += over; if (b.store && b.store.cap > 0 && b.store.sm >= b.store.cap - 1) stats.full += over; }
      fs.owed = Math.min(OWED_MOST, fs.owed + rate * dt);
      // (its farmers: the dead replaced BACK_FOR on)
      const want = farmers(b.level);
      while (fs.lostAt.length && tick - fs.lostAt[0] >= BACK_FOR * 60) { fs.lostAt.shift(); fs.n = Math.max(0, fs.n - 1); }
      while (fs.n < want) spawn(world, s, b, fs, fl);
      // (its cut strips drawn again once the crop has had its time - each strip its own)
      if (fs.cut.length && tick - fs.cut[0].tick >= REGROW * 60 && PW.settlementTools && PW.settlementTools.drawCrop) {
        const due = new Set(fs.cut.filter((c) => tick - c.tick >= REGROW * 60).map((c) => c.f));
        for (const f of due) if (fl.includes(f)) { PW.settlementTools.drawCrop(world, f); stats.regrown += 1; }
        fs.cut = fs.cut.filter((c) => !due.has(c.f));
      }
    }
    // (each farmer's round)
    for (const u of s.list) {
      if (u.dead) continue;
      const b = (world.buildings || [])[u.farm - 1], fs = s.farms.get(u.farm);
      if (!b || b.ruined || !fs || fs.tick !== tick) { u.dead = true; continue; }   // (its farm gone or no longer served)
      const fl = fieldsOf(b);
      const why = killed(world, u);
      if (why) { stats.lostCarry += u.carry; u.carry = 0; u.dead = true; u.why = why; fs.lostAt.push(tick); stats.died += 1; stats.why[why] = (stats.why[why] || 0) + 1; (stats.deaths || (stats.deaths = [])).push({ why, x: Math.round(u.x), y: Math.round(u.y), t: tick, heat: PW.heatAt ? Math.round(PW.heatAt(world, Math.round(u.x), Math.round(u.y))) : 0, state: u.state }); continue; }
      u.y = ground(world, u.x);
      if (u.state === 'out') {
        if (u.target < 0 || !u.tf || !fl.includes(u.tf) || !standing(world, u.tf, u.target)) u.target = pick(world, s, fl, u, fs);
        if (u.target < 0) { u.state = 'back'; continue; }
        const r = walk(world, u, u.target + 0.5, dt);
        // (a face or hot ground on its way: that stalk barred BARRED s, another picked)
        if (r === null) { fs.barred.set(u.target, tick + BARRED * 60); u.target = -1; }
        else if (r) { u.state = 'cut'; u.t = CUT_T; }
      } else if (u.state === 'cut') {
        u.t -= dt;
        if (u.t <= 0) {
          if (u.target >= 0 && u.tf && standing(world, u.tf, u.target)) { cut(world, u.tf, u.target); fs.cut.push({ f: u.tf, tick }); stats.cut += 1; }
          u.carry = Math.min(CARRY, fs.owed); fs.owed -= u.carry;
          u.target = -1; u.state = 'back';
        }
      } else if (u.state === 'back') {
        const r = walk(world, u, doorOf(b, u.x).x + 0.5, dt);
        if (r === null || r) { u.state = 'unload'; u.t = UNLOAD_T; }
      } else if (u.state === 'unload') {
        // (its door too hot to stand at - the farm burning: it waits off a way, out on its field, its sheaf still on its back)
        if (PW.heatAt && PW.heatAt(world, Math.round(u.x), Math.round(u.y)) > BURNS * 0.7) { u.state = 'out'; u.target = -1; continue; }
        u.t -= dt;
        if (u.t <= 0) {
          const n = deliver(world, b, u.carry);
          fs.owed = Math.min(OWED_MOST, fs.owed + (u.carry - n));
          if (n > 0) { stats.unloaded += 1; stats.sm += n; fs.sm = (fs.sm || 0) + n; }
          u.carry = 0; u.state = 'out';
        }
      }
    }
    // (the dead let go of, now and then)
    if ((tick & 63) === 0 && s.list.some((u) => u.dead)) s.list = s.list.filter((u) => !u.dead);
  }
  // Drawn: a small civilian - boots, trousers, a work shirt of its side's tint, a straw hat; a sheaf on its back when it carries one.
  // Behind the units, over the crops (pw-app).
  const SHIRT = { left: [126, 116, 96], right: [104, 112, 124] }, TROUSERS = [70, 64, 56], SKIN = [176, 150, 126], HAT = [196, 172, 108], SHEAF = [214, 186, 92];
  const css = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
  function draw(renderer, world) {
    world = world || (window.pwApp && window.pwApp.world);
    const s = world && world.farmers;
    if (!PW.FARMERS || !s || !s.list.length) return;
    const { ctx, camera, view } = renderer, z = camera.zoom;
    const fog = world.fogSide && PW.vision ? world.fogSide : null;
    const vx0 = camera.x - 4, vx1 = camera.x + view.width / z + 4, vy0 = camera.y - 4, vy1 = camera.y + view.height / z + H + 4;
    const rect = (x, y, w, h, c) => { ctx.fillStyle = css(c); ctx.fillRect(Math.round((x - camera.x) * z), Math.round((y - camera.y) * z), Math.max(1, Math.round(w * z)), Math.max(1, Math.round(h * z))); };
    for (const u of s.list) {
      if (u.dead || u.x < vx0 || u.x > vx1 || u.y < vy0 || u.y > vy1) continue;
      if (fog && u.side !== fog && !PW.vision.sees(world, fog, u.x, u.y - H)) continue;
      const x = Math.round(u.x), y = Math.round(u.y) + 1, w = Math.max(2, Math.round(H / 4));
      const legs = Math.round(H * 0.4), body = Math.round(H * 0.35), head = Math.max(1, H - legs - body - 1);
      const stoop = u.state === 'cut' ? 1 : 0;
      rect(x - (w >> 1), y - legs, w, legs, TROUSERS);
      rect(x - (w >> 1) + stoop * u.dir, y - legs - body, w, body, SHIRT[u.side] || SHIRT.left);
      rect(x - (w >> 1) + stoop * u.dir * 2, y - legs - body - head, w, head, SKIN);
      rect(x - (w >> 1) - 1 + stoop * u.dir * 2, y - legs - body - head - 1, w + 2, 1, HAT);
      if (u.carry > 0) rect(x - u.dir * w, y - legs - body - 1, w, body + 2, SHEAF);
    }
  }
  PW.farmers = { step, draw, serves, stats, FARMERS: farmers };
})();
