// Mechs (N90, N101; run with --page=pixel-world.html --params=det=1&seed=N): the user's hopper, drawn
// as the user drew it and moving as the drawings move - standing, it is the user's crouching drawing
// cell for cell; it hops along the ground (up a step, stopped by a wall - it leaps it); a leap and its
// jets carry it up a cliff higher than it leaps; dropped from high up it glides down on its wings
// unhurt - torn to tatters it drops, and lands hurt; between the drawings it goes smoothly, tick by
// tick; it sees a round coming and dodges it on its jets - ankles and under its wing alight - its
// guns firing back the other way, not again straight after, and not one from behind; its cannon
// under its wing, with the user's bullet, and a missile; destroyed - falling apart burning, no blast.
// Over courses laid in the wilds, cleared to the sky; the units and their rounds stepped (the world
// where it matters).
const { world, layout } = pwApp;
const { M } = PW;
// (the game's scale, PW.SCALE: the courses' lengths, speeds and ranges today's over k; the mech's own
// sizes - its hops, its leap, its stride - over PW.SCALE.mech)
const sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n), mci = PW.mci || ((n) => n);
const K = (PW.SCALE && PW.SCALE.k) || 1, KM = (PW.SCALE && PW.SCALE.mech) || 1;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
// (the approved tiers, 12-22: a timing budget is told as INFO PERF and judged in the quiet perf run, not the gate)
const perf = (ok, text, budget) => checks.push(`INFO PERF pw-mechs ${text} (budget ${budget}) ${ok ? 'ok' : 'OVER'}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 6; t += 1) await sleep(80); shots.push(await shot(name)); };
const load = (src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = () => reject(new Error(`${src} did not load`)); document.head.appendChild(s); });
for (const [name, src] of [['troops', 'pw-troops'], ['jets', 'pw-jets'], ['mechs', 'pw-mechs']]) if (!PW[name]) await load(`scripts/pw/${src}.js`);
pwApp.setPaused(true);
const X = PW.mechs, T = PW.tanks, DT = 1 / 60;
const fill = (a, b, c, d, m) => { for (let y = b; y <= d; y += 1) for (let x = a; x <= c; x += 1) { PW.set(world, x, y, m, { quiet: true }); PW.setLayer(world, 'deco', x, y, 0); PW.setLayer(world, 'back', x, y, 0); } };
const used = [];
let relaid = 0;
// (a stretch of the wilds len long: cleared to `sky` cells over its lowest ground, laid flat in stone -
// from a whole cell: at the game's scale the wilds' bounds may fall between cells)
function site(len, sky = sci(700)) {
  // (at ?scale=2 the wilds are a third of today's in metres, and the flat stretches run out before the
  // last courses: then one less flat, its dips filled with the stone laid under it - for the long
  // courses, rougher yet)
  for (const rough of K === 1 ? [sc(80)] : [sc(80), sc(160), sc(400)])
  for (const zone of layout.wilds) for (let x = Math.ceil(zone.x0) + sci(60); x + len < zone.x1 - sci(60); x += sci(40)) {
    if (used.some(([a, b]) => x < b + sci(60) && x + len > a - sci(60))) continue;
    const tops = Array.from({ length: len + 1 }, (_, d) => world.groundTop[x + d]);
    const g = Math.min(...tops);
    if (Math.max(...tops) - g > rough || g - sky < sc(20)) continue;
    used.push([x, x + len, g]);
    fill(x, Math.max(1, g - sky), x + len, g - 1, M.AIR);
    for (let xx = x; xx <= x + len; xx += 1) for (let y = g; y <= tops[xx - x] + sci(3) || y <= g + sci(30); y += 1) PW.set(world, xx, y, M.STONE, { quiet: true });
    return { x0: x, g };
  }
  // (none left - at the game's scale the wilds are the middle mountain's, too few for a course each:
  // a stretch long enough of one done with, laid afresh - all of its course cleared away to `sky` over
  // it, stone 30 deep under it, nothing owned on it - the one used longest ago first. Never at k = 1,
  // where the wilds have room: pw-tank's)
  if (K > 1) for (let n = 0; n < used.length; n += 1) {
    const i = (relaid + n) % used.length, [x, x1, g] = used[i];
    if (x1 - x < len || g - sky < sc(20)) continue;
    relaid = i + 1;
    for (let xx = x; xx <= x1; xx += 1) for (let y = Math.max(1, g - sky); y <= g + sci(30); y += 1) { PW.setOwner(world, xx, y, 0); PW.setFlag(world, xx, y, PW.FLAG.TUNNEL | PW.FLAG.FLORA | PW.FLAG.WOOD | PW.FLAG.CHARRED, false); }
    fill(x, Math.max(1, g - sky), x1, g - 1, M.AIR);
    for (let xx = x; xx <= x1; xx += 1) for (let y = g; y <= g + sci(30); y += 1) PW.set(world, xx, y, M.STONE, { quiet: true });
    PW.rebuildGroundTop(world);
    return { x0: x, g };
  }
  return null;
}
// (units and rounds: the tanks' step steps the mechs and the rounds too)
const run = (secs, each) => { for (let k = 0; k < Math.round(secs / DT); k += 1) { T.step(world, DT); if (each && each(k) === false) break; } };
const fresh = () => { world.mechs = []; world.tanks = []; world.troops = []; world.jets = []; world.shots = []; };
// (the cells of it drawn this tick, about its body point, as the drawing faces - left)
const drawnCells = (m) => { const P = m.P, out = new Set(); for (let y = P.box.y0; y < P.box.y1; y += 1) for (let x = P.box.x0; x < P.box.x1; x += 1) if (X.pixel(m, x + 0.5, y + 0.5)) out.add(`${(x - P.hx) * -m.facing},${y - P.hy}`); return out; };
// (the cells of one of the user's drawings as the game draws it: its own pixels - or, the mech KM times
// smaller, cell (c, r) its pixel at (c KM, r KM), rounded away from 0, or, that one not drawn, a quarter
// of its KM x KM block drawn - the user's drawing cell for cell at that scale; see pw-mechs' shrink)
const asDrawn = (F) => {
  const px = new Set(); for (let i = 0; i < F.n; i += 1) px.add(`${F.xs[i]},${F.ys[i]}`);
  if (KM === 1) return px;
  const rnd = (v) => (v < 0 ? -Math.round(-v) : Math.round(v)), out = new Set();
  const x0 = Math.min(...F.xs), x1 = Math.max(...F.xs), y0 = Math.min(...F.ys), y1 = Math.max(...F.ys);
  for (let r = Math.floor(y0 / KM) - 1; r <= Math.ceil(y1 / KM) + 1; r += 1) for (let c = Math.floor(x0 / KM) - 1; c <= Math.ceil(x1 / KM) + 1; c += 1) {
    const middle = px.has(`${rnd(c * KM)},${rnd(r * KM)}`);
    let n = 0;
    if (!middle) for (let y = Math.floor(r * KM - KM / 2) + 1; y <= Math.ceil(r * KM + KM / 2) - 1; y += 1) for (let x = Math.floor(c * KM - KM / 2) + 1; x <= Math.ceil(c * KM + KM / 2) - 1; x += 1) if (px.has(`${x},${y}`)) n += 1;
    if (middle || n * 4 >= KM * KM) out.add(`${c},${r}`);
  }
  return out;
};

// 1. As drawn: standing, it is the user's idle pose (the idle clip's first frame), cell for cell -
// facing right as left, mirrored - and stays so, where it stands, for as long as it stands.
{
  const S = site(sci(400));
  if (!S) check(false, 'a stretch of the wilds to stand it in');
  else {
    const { x0 } = S;
    fresh();
    const frames = X.frames(), crouch = frames[X.clips().idle[0]];
    const want = asDrawn(crouch);
    const a = X.create(world, { x: x0 + sci(120), side: 'left', facing: -1 }), b = X.create(world, { x: x0 + sci(280), side: 'left', facing: 1, style: 'asian' });
    const same = (m) => { const got = drawnCells(m); let both = 0; for (const k of got) if (want.has(k)) both += 1; return both / (got.size + want.size - both); };
    const ax = a.x, bx = b.x;
    let least = 1;
    run(4, () => { least = Math.min(least, same(a), same(b)); });
    const ja = same(a), jb = same(b);
    await view('mech-as-drawn', x0 + sc(200), a.y - sc(30), 7);
    check(ja === 1 && jb === 1 && least === 1 && a.x === ax && b.x === bx && crouch.n > 400,
      `standing, the hopper is the user's idle pose cell for cell (${want.size} cells; facing left ${(ja * 100).toFixed(1)}% the same, facing right, mirrored, ${(jb * 100).toFixed(1)}%) - and stays so, where it stands, 4 s (${(least * 100).toFixed(1)}% at the least)`);
  }
}

// 2. Hopping: up a 14-cell step, hop after hop; a 60-cell wall stops it - it leaps it, landing beyond.
{
  const S = site(sci(900));
  if (!S) check(false, 'a stretch of the wilds for the hops');
  else {
    const { x0, g } = S;
    // (the step and the wall its body's measures - what it hops up, what it must leap; along the
    // course, the world's)
    const STEP = mci(14), WALL = mci(60), W0 = x0 + sci(560), W1 = W0 + sci(10);
    fill(x0 + sci(300), g - STEP, x0 + sci(900) - 1, g - 1, M.STONE);   // a step up, 14 cells
    fill(W0, g - STEP - WALL, W1, g - STEP - 1, M.STONE);              // a wall on it, 60 tall
    fresh();
    const m = X.create(world, { x: x0 + sci(120), side: 'left', facing: 1, style: 'gothic' });
    X.walk(m, 1);
    let stepped = false, stopAt = null;
    const hops0 = X.stats.hops, seen = new Set();
    run(1);
    await view('mech-hopping', m.x, m.y - sc(30), 6);
    run(6, () => { seen.add(m.an.a); if (m.y <= g - STEP - 1) stepped = true; if (stopAt === null && m.x > x0 + sci(500) && Math.abs(m.vx) < sc(1) && m.onGround) stopAt = m.x; });
    const atWall = m.x, hops = X.stats.hops - hops0;
    X.leap(m);
    let top = m.y;
    run(5, () => { top = Math.min(top, m.y); });
    // (hopping on past the course's end - the wilds' own ground beyond it - it may be coming down off a
    // ledge just then: it lands)
    if (!m.onGround) run(2, () => (m.onGround ? false : undefined));
    await view('mech-leapt', m.x, m.y - sc(40), 5);
    const idle = X.clips().idle;
    // (and on its own, under an order: sent past the wall, it walks into it, stops - and leaps it, as
    // PW.units has it do after 20 ticks stopped)
    let ordered = null;
    if (PW.units && PW.units.order && PW.units.step) {
      fresh();
      const o = X.create(world, { x: x0 + sci(400), y: g - STEP, side: 'left', facing: 1, style: 'gothic' });
      PW.units.order(world, o, { type: 'move', x: W1 + sci(120), y: g - STEP });
      let leapt = false;
      for (let k = 0; k < 60 * 8 && !(o.x > W1 + 1 + X.HALF && o.onGround); k += 1) { T.step(world, DT); PW.units.step(world, DT); if (!o.onGround && o.vy < 0) leapt = true; }
      ordered = { leapt, over: o.x > W1 + 1 + X.HALF, x: o.x };
    }
    check(stepped && hops >= 3 && idle.every((f) => seen.has(f)) && stopAt !== null && atWall < W0 - X.HALF + 2 && m.x > W1 + 1 + X.HALF && m.onGround && m.hp === X.ARMOUR && (!ordered || (ordered.leapt && ordered.over)),
      `a mech hops along (${hops} hops, every one of the idle clip's ${idle.length} drawings in each), up a ${STEP}-cell step (${stepped}); a ${WALL}-cell wall stops it (${stopAt !== null ? `${(W0 - atWall).toFixed(0)} cells off it` : 'not stopped'}) - it leaps it (${(g - STEP - 1 - top).toFixed(0)} cells up) and lands beyond it unhurt (${(m.x - W1 - 1).toFixed(0)} past it, armour ${m.hp.toFixed(0)}); under an order it leaps it on its own (${ordered ? `${ordered.leapt ? 'leapt' : 'no leap'}, ${ordered.over ? 'over' : `stopped at ${(W0 - ordered.x).toFixed(0)} cells off it`}` : 'no orders on this page'})`);
  }
}

// 2b. Wading (the user's rule, 2026-12-06: units are slowed walking through water, the deeper the
// slower): hopping along the floor of a basin of still water to its knees, and one to its hips, it goes
// at its pace on dry ground less WADE_SLOW x the water's depth over its hips - its strides slower, each
// one as long as on dry ground (its feet planted, not sliding). Its drawing is the same.
{
  // (one stretch, in turn dry, to its knees, to its hips - each measured over whole hops: from the start
  // of its first hop to the start of its last, the hop clip's first drawing)
  const L = Math.ceil(X.WALK * 3.5) + sci(60), S = site(L + sci(40));
  if (!S) check(false, `a stretch of the wilds for the wading basin (${L} long)`);
  else {
    const { x0, g } = S, a = x0 + sci(20), b = a + L, first = X.clips().idle[0];
    const course = [0, Math.round(0.3 * X.HIP), Math.round(X.HIP)].map((depth) => {
      fresh();
      fill(a, g, b, g + sci(40), M.STONE);
      if (depth) fill(a, g, b, g + depth - 1, M.WATER);
      const m = X.create(world, { x: a + sci(30) + 0.5, side: 'left', facing: 1, style: 'gothic' });
      X.walk(m, 1);
      run(0.5);
      const starts = [];
      let last = m.an.a, k = 0;
      run(2.5, (tick) => { k = tick; if (m.an.a !== last) { last = m.an.a; if (m.an.a === first) starts.push({ x: m.x, t: tick * DT }); } });
      const hops = starts.length - 1, s0 = starts[0], s1 = starts[starts.length - 1];
      return { depth, hops, speed: hops > 0 ? (s1.x - s0.x) / (s1.t - s0.t) : 0, stride: hops > 0 ? (s1.x - s0.x) / hops : 0, ok: m.onGround && m.hp === X.ARMOUR };
    });
    fresh();
    fill(a, g, b, g + sci(40), M.STONE);
    const ratio = course.map((c) => c.speed / course[0].speed), want = course.map((c) => 1 - X.WADE_SLOW * Math.min(1, c.depth / X.HIP));
    const ok = course.every((c) => c.hops >= 2 && c.ok) && ratio.every((q, i) => Math.abs(q / want[i] - 1) <= 0.1) && course.every((c) => Math.abs(c.stride / course[0].stride - 1) <= 0.05);
    check(ok,
      `wading: hopping on dry ground ${course[0].speed.toFixed(0)} cells/s; in water ${course[1].depth} deep (its knees) ${(ratio[1] * 100).toFixed(0)}% of that, ${course[2].depth} deep (its hips, ${X.HIP.toFixed(1)}) ${(ratio[2] * 100).toFixed(0)}% - wanted ${(want[1] * 100).toFixed(0)}% and ${(want[2] * 100).toFixed(0)}%; a hop ${course.map((c) => c.stride.toFixed(1)).join(' / ')} cells long (${course.map((c) => c.hops).join('/')} hops - its feet planted)`);
  }
}

// 3. Jets: at the foot of a cliff higher than it leaps, a leap and its jets carry it up on to the
// top; its fuel spent, it fills again on the ground.
{
  const S = site(sci(700), sci(900));
  if (!S) check(false, 'a stretch of the wilds for the cliff');
  else {
    const { x0, g } = S;
    const H = mci(300), C0 = x0 + sci(320);   // (higher than it leaps: its body's measure)
    fill(C0, g - H, x0 + sci(700) - 1, g - 1, M.STONE);               // a cliff, 300 cells
    fresh();
    const m = X.create(world, { x: x0 + sci(280), side: 'left', facing: 1, style: 'modern' });
    X.walk(m, 1);
    run(0.3);
    X.leap(m);
    let boosted = false, low = Infinity;
    // (over the top, it stops going on: it comes down on it)
    run(7, () => { if (!boosted && !m.onGround && m.vy > -sc(80)) { X.boost(m); boosted = true; } low = Math.min(low, m.fuel); if (m.y <= g - H + 1 && m.x > C0 + X.HALF + sci(30)) X.walk(m, 0); });
    const onTop = m.onGround && m.y <= g - H - 1 + 2 && m.x > C0 + X.HALF;
    run(3);
    await view('mech-on-cliff', m.x, m.y - sc(40), 4);
    check(onTop && low < 0.3 && m.fuel > low + 1,
      `a leap and its jets carry it up a ${H}-cell cliff, higher than it leaps (${onTop ? 'on top' : `at ${(g - m.y).toFixed(0)} cells up, ${m.onGround ? 'on the ground' : 'in the air'}`}); its fuel spent (${low.toFixed(2)} s left at the least), it fills again on the ground (${m.fuel.toFixed(2)} s)`);
  }
}

// 4. Gliding: dropped from 600 cells it spreads its wings - the glide clip - and comes down slowly,
// landing unhurt; its wings torn to tatters (its armour low) it drops, and lands hurt.
{
  const S = site(sci(500), sci(800));
  if (!S) check(false, 'a stretch of the wilds for the drop');
  else {
    const { x0, g } = S;
    const DROP = sci(600);
    fresh();
    const a = X.create(world, { x: x0 + sci(120), y: g - 1 - DROP, side: 'left' });
    const b = X.create(world, { x: x0 + sci(380), y: g - 1 - DROP, side: 'left' });
    b.hp = X.ARMOUR * X.TATTERS - 10;
    a.onGround = false; b.onGround = false;
    const glide = new Set(X.clips().glide);
    let va = 0, vb = 0, inGlide = 0, ticks = 0, shown = false;
    run(8, (k) => {
      if (!a.onGround) { va = a.vy; ticks += 1; if (glide.has(a.an.a)) inGlide += 1; }
      if (!b.onGround) vb = b.vy;
      if (!shown && k === 90) shown = true;
      if (a.onGround && b.onGround) return false;
    });
    await view('mech-glided', x0 + sc(250), g - sc(40), 4);
    check(a.onGround && a.hp === X.ARMOUR && va < X.FALL_SAFE && inGlide > ticks * 0.6 && b.onGround && b.hp < X.ARMOUR * X.TATTERS - 10 && vb > X.FALL_SAFE,
      `dropped from ${DROP} cells it glides down on its wings (the glide clip ${(inGlide / Math.max(1, ticks) * 100).toFixed(0)}% of its fall), landing at ${va.toFixed(0)} cells/s unhurt (armour ${a.hp.toFixed(0)}); its wings in tatters, another drops, landing at ${vb.toFixed(0)} cells/s, hurt (armour ${(X.ARMOUR * X.TATTERS - 10).toFixed(0)} -> ${b.hp.toFixed(0)})`);
  }
}

// 5. Smoothly: hopping, leaping, gliding down and landing, it goes from drawing to drawing tick by
// tick - many more drawings shown than the user drew, each a short way on from the one before,
// where going straight from one of the user's drawings to the next jumps far.
{
  const S = site(sci(900), sci(700));
  if (!S) check(false, 'a stretch of the wilds for the smoothness');
  else {
    const { x0 } = S;
    fresh();
    const m = X.create(world, { x: x0 + sci(150), side: 'left', facing: 1 });
    // (how far, on the whole, the cells of one drawing are from the nearest of another's)
    const far = (A, B) => {
      if (!A.size || !B.size) return 0;
      const pts = [...B].map((k) => k.split(',').map(Number));
      let sum = 0;
      for (const k of A) { const [x, y] = k.split(',').map(Number); let best = Infinity; for (const [u, v] of pts) { const d = Math.abs(u - x) + Math.abs(v - y); if (d < best) { best = d; if (!d) break; } } sum += best; }
      return sum / A.size;
    };
    const frames = X.frames(), cellsOf = (f) => asDrawn(frames[f]);
    let prev = null, worstTick = 0, shown = new Set(), keys = new Set(), worstKey = 0;
    X.walk(m, 1);
    run(3, (k) => {
      if (k === 60) X.leap(m);
      if (k % 2) return;
      const now = drawnCells(m), sig = [...now].sort().join(';');
      shown.add(sig); keys.add(m.an.a);
      if (prev) worstTick = Math.max(worstTick, far(now, prev), far(prev, now));
      prev = now;
    });
    // (the user's drawings straight one to the next, as the clips go)
    const C = X.clips();
    for (const clip of [C.idle, C.jump, C.glide]) for (let i = 0; i + 1 < clip.length; i += 1) { const A = cellsOf(clip[i]), B = cellsOf(clip[i + 1]); worstKey = Math.max(worstKey, far(A, B), far(B, A)); }
    check(shown.size >= keys.size * 3 && worstTick < worstKey * 0.6,
      `between the user's drawings it goes smoothly: ${shown.size} drawings shown over a hop, a leap and its glide - the user drew ${keys.size} of them - none further from the one two ticks before than ${worstTick.toFixed(1)} cells on the whole, where going straight from one of the user's drawings to the next goes up to ${worstKey.toFixed(1)}`);
  }
}

// 6. Dodging (the user's, 2026-12-05: "mechs can jump boost to glide in the air, and can also boost
// dodge sideways while in the air. Mechs will dodge incoming fire to open up a counter-attack
// opportunity"): an armour-piercing round fired at it from in front, 900 cells off - it sees it and
// leaps it on its jets, alight at its ankles and under its wing, and its guns fire back the other
// way; a second at it in the air it boosts aside from; a third straight after, its dodges spent,
// strikes it; one from behind it does not see. A tank in its reach fires at it: it dodges toward the
// tank and answers with a missile off the top of its dodge.
{
  const S = site(sci(1400));
  if (!S) check(false, 'a stretch of the wilds for the dodging');
  else {
    const { x0, g } = S;
    fresh();
    const m = X.create(world, { x: x0 + sci(300), side: 'left', facing: 1, style: 'asian' });
    run(0.2);
    const at = (u) => [u.x, u.y - X.HEIGHT / 2];
    const shoot = (u, from) => { const [tx, ty] = at(u); return PW.shots.fire(world, { kind: 'ap', x: tx + from, y: ty, dx: -Math.sign(from), dy: 0, side: 'right' }); };
    // (where its jets' flames start, and where its rounds leave from, while it dodges)
    const spawn = world.particles.spawn, flames = [];
    world.particles.spawn = function (x, y, vx, vy, mat, col, flags, ...rest) { if (flags & PW.PARTICLE.GLOW) flames.push([x, y, vx, vy]); return spawn.call(this, x, y, vx, vy, mat, col, flags, ...rest); };
    const d0 = X.stats.dodged, r0 = X.stats.returned, fired0 = PW.shots.stats.fired;
    shoot(m, sc(900));
    let P = null, back = null;
    run(0.5, () => { if (!P && m.jetT > 0) P = { ankles: m.P.ankles.map((a) => a.slice()), jet: m.P.jet.slice(), gun: m.P.gun.slice() }; if (!back) back = (world.shots || []).find((s) => s.from === m) || null; });
    world.particles.spawn = spawn;
    // (its flames about its ankles and its pod: a body measure)
    const near = (pts, [x, y], r) => pts.some(([u, v]) => Math.hypot(u - x, v - y) <= r);
    const fromAnkles = P && P.ankles.every((a) => near(flames, a, mci(4))), fromWing = P && near(flames, P.jet, mci(4));
    const jetsBack = P && flames.filter(([x, y]) => Math.hypot(x - P.jet[0], y - P.jet[1]) <= mci(4)).some(([, , vx]) => Math.sign(vx) === -m.facing);
    const hp1 = m.hp, dodged = X.stats.dodged - d0, airborne = !m.onGround;
    await view('mech-dodging', m.x, m.y - sc(40), 5);
    // (a second at it in the air: its sideways boost - its guns' first burst still going)
    const da0 = X.stats.dashed, ax = m.x;
    shoot(m, sc(900));
    run(0.4);
    const hp2 = m.hp, dashed = X.stats.dashed - da0, aside = Math.abs(m.x - ax);
    // (a third straight after: its jump not ready, its boost in the air spent)
    shoot(m, sc(600));
    run(0.4);
    const hp3 = m.hp;
    run(3);
    // (one from behind - the first mech gone, nothing between)
    world.mechs = []; world.shots = [];
    const b = X.create(world, { x: x0 + sci(1100), side: 'left', facing: 1, style: 'asian' });
    run(0.2);
    shoot(b, -sc(900));
    run(0.5);
    check(dodged === 1 && airborne && hp1 === X.ARMOUR && dashed === 1 && aside > mci(15) && hp2 === X.ARMOUR && hp3 < hp2 && b.hp < X.ARMOUR && X.stats.dodged - d0 === 2 && fromAnkles && fromWing && jetsBack && X.stats.returned - r0 >= 1 && back && Math.sign(back.vx) === 1 && back.look === 'hopper',
      `it sees a round coming at it from in front and leaps it (${dodged} dodge, armour ${hp1.toFixed(0)}) on its jets - flames from its ankles (${fromAnkles}) and from under its wing (${fromWing}), that one blowing back (${jetsBack}) - its guns firing back at the shooter the other way (${X.stats.returned - r0} bursts, ${PW.shots.stats.fired - fired0} rounds); a second at it in the air it boosts aside from (${dashed}, ${aside.toFixed(0)} cells, armour ${hp2.toFixed(0)}); a third straight after strikes it (${(hp2 - hp3).toFixed(0)} off its armour), its dodges spent; one from behind it does not see (${(X.ARMOUR - b.hp).toFixed(0)} off another's)`);
    // (the counter-attack: a tank in its reach fires at it)
    fresh();
    const c = X.create(world, { x: x0 + sci(300), side: 'left', facing: 1, style: 'gothic' });
    const t = T.create(world, { style: 'modern', side: 'right', x: x0 + sci(300) + sc(650), y: g, facing: -1 });
    run(0.3);
    const cx0 = c.x, tank0 = t.hp, c0 = X.stats.countered, m0 = c.missiles;
    PW.shots.fire(world, { kind: 'he', x: t.x - sc(40), y: c.y - X.HEIGHT / 2, dx: -1, dy: 0, side: 'right', from: t });
    let missile = null;
    run(2.5, () => { if (!missile) missile = (world.shots || []).find((s) => s.from === c && s.kind === 'missile') || null; });
    const toward = (c.x - cx0) * Math.sign(t.x - cx0);
    await view('mech-counter-attack', (c.x + t.x) / 2, g - sc(80), 3);
    check(c.hp === X.ARMOUR && toward > mci(10) && X.stats.countered - c0 === 1 && c.missiles === m0 - 1 && missile && missile.target === t && t.hp < tank0,
      `a tank ${sci(650)} cells off fires at it: it dodges toward the tank (${toward.toFixed(0)} cells, armour ${c.hp.toFixed(0)}) and answers - a missile off the top of its dodge (${X.stats.countered - c0}, ${missile ? (missile.target === t ? 'at the tank' : 'at something else') : 'none'}), the tank struck (${(tank0 - t.hp).toFixed(0)} off its armour)`);
    fresh();
  }
}

// 7. Fighting: its cannon under its wing - the user's bullet - strikes a tank 400 cells off, its
// rounds bursting as drawn where they strike; its missile, from under its wing too, strikes another.
{
  const S = site(sci(1400));
  if (!S) check(false, 'a stretch of the wilds for the fighting');
  else {
    const { x0, g } = S;
    fresh();
    const m = X.create(world, { x: x0 + sci(200), side: 'left', facing: 1, style: 'gothic' });
    const a = T.create(world, { style: 'asian', side: 'right', x: x0 + sci(600), y: g, facing: -1 });
    const b = T.create(world, { style: 'modern', side: 'right', x: x0 + sci(1100), y: g, facing: -1 });
    run(0.2);
    m.aim = { x: a.x, y: a.y - sc(14) };
    const gun = m.P.gun.slice(), body = [m.P.hx, m.P.hy];
    X.fire(world, m);
    let first = null, bursts = 0;
    run(1.5, () => { if (!first) first = (world.shots || []).find((s) => s.from === m) || null; bursts = Math.max(bursts, (world.shotHits || []).length); });
    m.aim = { x: b.x, y: b.y - sc(14) };
    const missile = X.launch(world, m);
    run(4);
    await view('mech-fighting', x0 + sc(600), g - sc(80), 2);
    check(a.hp < 100 && b.hp < 100 && X.stats.fired >= 8 && first && first.look === 'hopper' && Math.hypot(first.x0 - gun[0], first.y0 - gun[1]) < mci(3) && gun[1] > body[1] && bursts >= 1 && missile,
      `its cannon, under its wing (${(gun[1] - body[1]).toFixed(0)} cells under its body), fires the user's bullet: a burst strikes a tank ${sci(400)} cells off (${(100 - a.hp).toFixed(0)} off its armour), bursting as drawn where it strikes (${bursts}); its missile strikes another ${sci(900)} off (${(100 - b.hp).toFixed(0)})`);
    fresh();
  }
}

// 7b. By hand (N102, the user's controls): it hops along while D is held and stands in its idle pose
// when it is let go; Space leaps it, and held in the air lights its jets - let go, they go out; a
// left click fires its cannon, a right click a missile from under its wing.
{
  const S = site(sci(900), sci(900));
  if (!S) check(false, 'a stretch of the wilds for the controls');
  else {
    const { x0 } = S;
    fresh();
    const m = X.create(world, { x: x0 + sci(150), side: 'left', facing: 1 });
    X.hold(m);
    run(0.3);
    const mx0 = m.x;
    X.key({ code: 'KeyD', type: 'keydown' });
    run(1.5);
    const hopped = m.x - mx0;
    X.key({ code: 'KeyD', type: 'keyup' });
    run(1);
    const xs = m.x, crouch = X.clips().idle[0];
    run(1);
    const stood = m.walk === 0 && m.x === xs && m.an.a === crouch && m.an.b === crouch;
    X.key({ code: 'Space', type: 'keydown' });
    let lit = false, top = m.y;
    run(1.2, () => { top = Math.min(top, m.y); if (m.boosting) lit = true; });
    // (still held, in the air: its jets)
    run(0.3, () => { if (m.boosting) lit = true; });
    X.key({ code: 'Space', type: 'keyup' });
    const out = !m.boosting;
    run(6);
    const f0 = X.stats.fired, m0 = m.missiles;
    // (a second click while its first burst is still going is not lost: its burst follows - N102)
    X.click(world, m.x + sc(300), m.y - sc(30), 0);
    run(0.3);
    X.click(world, m.x + sc(300), m.y - sc(30), 0);
    run(1.7);
    X.click(world, m.x + sc(600), m.y - sc(30), 2);
    run(0.2);
    const fired = X.stats.fired - f0, missiles = m0 - m.missiles;
    X.hold(null);
    // (its hops and its leap its body's measures)
    check(hopped > mci(100) && stood && m.y - top > mci(100) && lit && out && fired >= 16 && missiles === 1,
      `by hand: it hops along while D is held (${hopped.toFixed(0)} cells in 1.5 s) and stands in its idle pose, still, when it is let go (${stood}); Space leaps it (${(m.y - top).toFixed(0)} cells up) and held lights its jets (${lit}) - let go, they go out (${out}); two left clicks, the second mid-burst, fire two bursts of its cannon (${fired} rounds), a right click a missile (${missiles})`);
    fresh();
  }
}

// 7c. A road tunnel's barricade (N104, the user's): its own side's mech walks through it untouched;
// another side's does not step over it - lower than its stride as it is - but breaks through it,
// slowed. (A jersey block and a hedgehog, a tunnel network's cells, as WGM lays them.)
{
  const S = site(sci(700), sci(200));
  if (!S) check(false, 'a stretch of the wilds for the barricade');
  else {
    const { x0, g } = S, at = x0 + sci(300);
    // (the block and the hedgehog 12 cells high and wide, the hedgehog 14 on from the block's foot; the
    // block's foot 4 rows, its top 2 in from either side)
    const H = sci(12), HOG = sci(14), FOOT = sci(4), IN = sci(2), end = at + HOG + H;
    const bar = { id: 'mech-course', side: 'left', x0: at, x1: end - 1, y0: g - H, y1: g - 1, cells: [] };
    // (each cell once, as WGM lays them - the hedgehog's beams cross on a cell at this scale)
    const put = (x, y, mt) => { if (bar.cells.includes(y * world.width + x)) return; PW.set(world, x, y, mt, { quiet: true }); PW.setOwner(world, x, y, 50990); bar.cells.push(y * world.width + x); };
    for (let h = 0; h < H; h += 1) for (let dx = h < FOOT ? 0 : IN; dx < (h < FOOT ? H : H - IN); dx += 1) put(at + dx, g - 1 - h, M.CONCRETE);
    for (let k = 0; k < H; k += 1) { put(at + HOG + k, g - 1 - k, M.STEEL); put(end - 1 - k, g - 1 - k, M.STEEL); }
    const bars0 = world.barricades;
    world.barricades = [...(bars0 || []), bar];
    const standing = () => bar.cells.filter((i) => { const id = world.mat[i] & 63; return id === M.CONCRETE || id === M.STEEL; }).length;
    const n0 = standing();
    fresh();
    const own = X.create(world, { x: x0 + sci(150) + 0.5, y: g - 1, side: 'left', facing: 1 });
    X.walk(own, 1);
    run(6, () => (own.x > at + sci(120) ? false : undefined));
    const ownPast = own.x > end, n1 = standing();
    fresh();
    const foe = X.create(world, { x: x0 + sci(150) + 0.5, y: g - 1, side: 'right', facing: 1 });
    X.walk(foe, 1);
    let highest = g, slowest = Infinity;
    run(12, (k) => {
      if (foe.x + X.HALF > at && foe.x - X.HALF < end) { highest = Math.min(highest, foe.y); if (k > 30) slowest = Math.min(slowest, Math.abs(foe.vx)); }
      return foe.x > at + sci(120) ? false : undefined;
    });
    const n2 = standing();
    await view('mech-barricade', at + sc(13), g - sc(30), 6);
    world.barricades = bars0;
    fresh();
    // (what it breaks lies where it broke: it may climb the rubble, never the barricade standing)
    // (at most 30% of it left standing: its hedgehog's beams a cell thick - lines, k times fewer cells
    // at the game's scale where the block's are k^2 - are half its cells there)
    check(ownPast && n1 === n0 && foe.x > end && n2 <= n0 * 0.3 && slowest < X.WALK * 0.7,
      `a road tunnel's barricade: its own side's mech walks through it (${ownPast ? 'past it' : 'stopped'}, ${n1} of its ${n0} cells standing); another side's breaks through it rather than stepping over (${n0 - n2} of its cells crushed - over their rubble ${g - 1 - highest} cells up at most - slowed to ${slowest === Infinity ? '-' : slowest.toFixed(0)} cells/s; ${foe.x > end ? 'through' : 'stopped short'})`);
  }
}

// 7d. Finding its way (the user's, 2026-12-06): under an order it finds its own way - over a ledge
// higher than its leap, a leap and its jets lit at the top; under an overhang with room for it, not
// leaping; round what it cannot get over - and, with no way at all, it stands and says so rather than
// leaping at it again and again; its way found again when the ground in it is blown out. In a fight it
// goes round its foe: in its guns' reach and never closer than it means, never standing still, and over
// it to its other side. (Each on its own course; stepped with PW.units as the game steps them.)
if (PW.units && PW.units.order && PW.units.step && X.steer) {
  const S = site(sci(1400), sci(900));
  if (!S) check(false, 'a stretch of the wilds for finding its way');
  else {
    const { x0, g } = S;
    const N = PW.units;
    // (the world's clock run as the game runs it - the units' orders and sight go by it)
    const tick = () => { world.tick = (world.tick || 0) + 1; T.step(world, DT); N.step(world, DT); };
    const go = (u, gx, secs, each) => { N.order(world, u, { type: 'move', x: gx, y: g - 1 }); for (let k = 0; k < secs * 60; k += 1) { tick(); if (each && each(k) === false) return; } };
    const at = (u, gx) => Math.abs(u.x - gx) < sc(25) && u.onGround;
    const leapH = X.reach(X.create(world, { x: x0 + sci(30), side: 'left' }), false), boostH = X.reach(world.mechs[world.mechs.length - 1], true);
    // (a) over: a ledge higher than its leap, lower than its leap and jets
    fresh();
    const L0 = x0 + sci(300), LH = Math.round((leapH + boostH) / 2);
    fill(L0, g - LH, x0 + sci(700), g - 1, M.STONE);
    const a = X.create(world, { x: x0 + sci(120), side: 'left', facing: 1 });
    let lit = false;
    go(a, x0 + sci(500), 10, () => { if (a.boosting) lit = true; if (at(a, x0 + sci(500))) return false; });
    const overOk = at(a, x0 + sci(500)) && a.y <= g - LH && lit;
    fill(L0, g - LH, x0 + sci(700), g - 1, M.AIR);
    // (b) under: an overhang with room for its body under it
    fresh();
    const O0 = x0 + sci(300), O1 = x0 + sci(500), roof = g - X.HEIGHT - sci(6);
    fill(O0, roof - sci(30), O1, roof, M.STONE);
    const b = X.create(world, { x: x0 + sci(120), side: 'left', facing: 1 });
    const leaps0 = X.stats.leapt;
    go(b, x0 + sci(700), 10, () => { if (at(b, x0 + sci(700))) return false; });
    const underOk = at(b, x0 + sci(700)) && X.stats.leapt === leaps0;
    fill(O0, roof - sci(30), O1, roof, M.AIR);
    // (c) no way: a wall higher than its leap and jets from the ground to the sky - it stands and
    // says so, and its leaps at it stop
    fresh();
    const H0 = x0 + sci(400);
    fill(H0, Math.max(1, g - sci(880)), H0 + sci(12), g - 1, M.STONE);
    const c = X.create(world, { x: x0 + sci(120), side: 'left', facing: 1 });
    const cl0 = X.stats.leapt;
    go(c, x0 + sci(700), 12);
    const leapsAtWall = X.stats.leapt - cl0;
    const noWayOk = c.wayless === true && leapsAtWall <= 2 && c.x < H0;
    fill(H0, Math.max(1, g - sci(880)), H0 + sci(12), g - 1, M.AIR);
    // (d) found again: on its way over the flat, the ground ahead of it blown into a pit wider than it
    // steps - its way is found again, and it gets there
    fresh();
    const d = X.create(world, { x: x0 + sci(120), side: 'left', facing: 1 });
    // (looked for again at the blast - within a few ticks, on its feet - not at its next look anyway)
    let plans0 = 0, blown = false, lookedIn = Infinity;
    go(d, x0 + sci(900), 16, (k) => {
      if (k === 30) { plans0 = d.plans || 0; PW.explode(world, world.particles, { x: x0 + sci(400), y: g, radius: sc(40), power: 1 }); blown = true; }
      if (blown && lookedIn === Infinity && (d.plans || 0) > plans0) lookedIn = k - 30;
      if (at(d, x0 + sci(900))) return false;
    });
    const replanOk = blown && lookedIn <= 12 && at(d, x0 + sci(900));
    // (e) round its foe: a tank 380 off, the mech on 'attack' at it - 20 s
    fresh();
    PW.rebuildGroundTop(world);
    const e = X.create(world, { x: x0 + sci(300), side: 'left', facing: 1 });
    const tk = T.create(world, { style: 'modern', side: 'right', x: x0 + sci(300) + sc(380), y: g, facing: -1 });
    tk.hp = 1e6; e.hp = 1e6;
    N.order(world, e, { type: 'attack', x: tk.x, target: tk });
    let near = Infinity, still = 0, stillMost = 0, lastX = e.x, sides = new Set(), flips = 0, lastSide = Math.sign(e.x - tk.x);
    for (let k = 0; k < 60 * 20; k += 1) {
      tick();
      const dist = Math.abs(e.x - tk.x), side = Math.sign(e.x - tk.x);
      if (e.onGround) near = Math.min(near, dist);
      if (Math.abs(e.x - lastX) < 0.05 && e.onGround) { still += 1; stillMost = Math.max(stillMost, still); } else still = 0;
      lastX = e.x;
      if (side && side !== lastSide) { flips += 1; lastSide = side; }
      sides.add(side);
    }
    const circleOk = near > sc(150) && stillMost < 2 * 60 && flips >= 1;
    fresh();
    await view('mech-circling', tk.x, g - sc(60), 3);
    check(overOk && underOk && noWayOk && replanOk && circleOk,
      `finding its way under orders: over a ${LH}-cell ledge (its leap ${leapH.toFixed(0)}, with its jets ${boostH.toFixed(0)}) - ${overOk ? 'up, its jets lit at the top' : `not up (at ${a.x.toFixed(0)},${a.y}, jets ${lit})`}; under an overhang with room for it - ${underOk ? 'walked under' : `not (at ${b.x.toFixed(0)}, ${X.stats.leapt - leaps0} leaps)`}; a wall it cannot get over - ${noWayOk ? `stands and says so (${leapsAtWall} leaps)` : `${c.wayless ? 'wayless' : 'still trying'}, ${leapsAtWall} leaps, at ${c.x.toFixed(0)}`}; the ground ahead blown out - ${replanOk ? `its way found again ${lookedIn} ticks after, there` : `not (looked again ${lookedIn} ticks after, at ${d.x.toFixed(0)})`}; round a tank for 20 s - ${circleOk ? `nearest ${near.toFixed(0)}, never still over ${(stillMost / 60).toFixed(1)} s, over to its other side ${flips} times` : `nearest ${near.toFixed(0)}, still ${(stillMost / 60).toFixed(1)} s, ${flips} side changes`}`);
  }
}

// 8. Destroyed: its armour gone it falls apart where it stands, burning - its wreck's pieces thrown
// down, flames, a wreck's fire left - and no blast: not a cell of the ground round it broken.
{
  const S = site(sci(500));
  if (!S) check(false, 'a stretch of the wilds for the wreck');
  else {
    const { x0, g } = S;
    fresh();
    const m = X.create(world, { x: x0 + sci(250), side: 'left', style: 'modern' });
    run(0.2);
    const solid = () => { let n = 0; for (let y = g - sci(80); y <= g + sci(20); y += 1) for (let x = x0 + sci(170); x <= x0 + sci(330); x += 1) if (!PW.mat.open[PW.get(world, x, y) & PW.ID_MASK]) n += 1; return n; };
    const s0 = solid(), frags0 = world.fragments ? world.fragments.list.length : 0, w0 = (world.wrecks || []).length;
    X.hurt(world, m, X.ARMOUR * 5, 'test');
    const frags = world.fragments ? world.fragments.list.length - frags0 : 0, wrecks = (world.wrecks || []).length - w0;
    for (let k = 0; k < 60; k += 1) pwApp.stepWorld(1);
    await view('mech-wreck', x0 + sc(250), g - sc(40), 4);
    const s1 = solid();
    check(m.dead && frags > 0 && wrecks === 1 && s1 >= s0 && !(world.mechs || []).includes(m),
      `destroyed, it falls apart where it stands (${frags} wreck pieces), its wreck burning (${wrecks}), and no blast: the ground round it whole (${s0} solid cells before, ${s1} after - its wreck's pieces among them)`);
  }
}

// 9. What they cost: four mechs hopping, a tick; and drawing them.
{
  fresh();
  const S = site(sci(1200));
  if (S) {
    const { x0, g } = S;
    for (let k = 0; k < 4; k += 1) X.walk(X.create(world, { x: x0 + sci(150) + k * sci(250), side: 'left', facing: 1, style: ['modern', 'asian', 'gothic'][k % 3] }), 1);
    run(0.5);
    const best = (n, m, work) => { let min = Infinity; for (let b = 0; b < n; b += 1) { const t0 = performance.now(); for (let q = 0; q < m; q += 1) work(); min = Math.min(min, (performance.now() - t0) / m); } return min; };
    const r = { ctx: document.createElement('canvas').getContext('2d'), world, camera: { x: x0, y: g - sc(300), zoom: 2 }, view: { width: 1600, height: 900 } };
    const drawMs = best(5, 8, () => X.draw(r));
    const ms = best(5, 30, () => X.step(world, DT));
    // (the hopper stands 1.25 times as large since 9d6ab74 - its footing looked over that much more: 0.5 ms
    // for four, and a side keeps two at most - N142)
    perf(ms < 0.5 && drawMs < 3, `four mechs cost little: ${ms.toFixed(3)} ms a tick, ${drawMs.toFixed(2)} ms to draw at 2x`, '0.5 ms tick, 3 ms draw');
  } else check(false, 'a stretch of the wilds for the cost');
  fresh();
}
// 10. Its paint (N159): every drawing of it - each frame of its clips, facing either way, in each side's
// palette - is the user's drawing cell for cell, only the colours its own: its plates in its side's paint,
// its tanks' (sand, olive drab, gunmetal grey - the sides told apart by that alone), its legs darker and
// dusted toward its feet, a stripe in the side's dark shade along its pod, one lit lens at its head and
// one amber marker on its back; and (N165) the detail carried all through its wings and legs in every pose.
{
  const S = site(sci(500));
  if (!S) check(false, 'a stretch of the wilds for the paint');
  else {
    fresh();
    const frames = X.frames(), lum = (c) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    const LENS = PW.abgr(...X.LENS) >>> 0, MARKER = PW.abgr(...X.MARKER) >>> 0;
    // (the mech KM times smaller, a cell of it KM of the drawing's pixels across: where its middle is in
    // the drawing - the drawing's parts, its pod and its feet in its rows - and a band of the drawing's
    // rows the cells over any of them, HB of the drawing's pixels either side)
    const HB = (KM - 1) / 2;
    const m = X.create(world, { x: S.x0 + sci(250), side: 'left', facing: -1 });
    let poses = 0, exact = 0, lights = 0, striped = 0, worst = '';
    const detail = { least: Infinity, at: '', parts: 0 };
    const looks = {};
    for (const style of X.STYLES) {
      const sum = { plate: [0, 0, 0, 0], legHi: [0, 0, 0, 0], legLo: [0, 0, 0, 0], stripe: [0, 0, 0, 0] };
      const add = (s, c) => { s[0] += c & 255; s[1] += c >>> 8 & 255; s[2] += c >>> 16 & 255; s[3] += 1; };
      m.style = style;
      frames.forEach((F, i) => {
        for (const facing of [-1, 1]) {
          m.facing = facing; m.an = { a: i, b: i, t: 0, mode: 'idle' };
          const P = X.pose(m);
          const want = asDrawn(F);
          let got = 0, both = 0, lens = 0, marker = 0, band = { s: [0, 0, 0, 0] };
          // (N165: its detail, part by part - of the pairs of its cells side by side or one over the
          // other in its wings, its body, its legs, the share told apart by their colour)
          const part = (dy) => (dy * KM < X.WINGS ? 0 : dy * KM < X.LEGS ? 1 : 2), pairs = [0, 0, 0], apart = [0, 0, 0];
          for (let y = P.box.y0; y < P.box.y1; y += 1) for (let x = P.box.x0; x < P.box.x1; x += 1) {
            const c = X.pixel(m, x + 0.5, y + 0.5);
            if (!c) continue;
            const dx = (x - P.hx) * -facing, dy = y - P.hy, p = part(dy), ux = dx * KM, uy = dy * KM;
            for (const [nx, ny] of [[x + 1, y], [x, y + 1]]) { const n = X.pixel(m, nx + 0.5, ny + 0.5); if (n && part(ny - P.hy) === p) { pairs[p] += 1; if (n !== c) apart[p] += 1; } }
            got += 1; if (want.has(`${dx},${dy}`)) both += 1;
            if (c === LENS) { lens += 1; continue; }
            if (c === MARKER) { marker += 1; continue; }
            if (Math.abs(ux - P.pod[0]) <= 5 + HB && uy >= P.pod[1] - HB && uy <= P.pod[1] + 1 + HB) { add(sum.stripe, c); add(band.s, c); continue; }
            if (uy < X.LEGS) add(sum.plate, c);
            else add(uy > P.foot - X.DUSTED ? sum.legLo : sum.legHi, c);   // (about its feet, dusted; over them)
          }
          poses += 1;
          if (got === want.size && both === want.size) exact += 1; else if (!worst) worst = `${style} ${F.label} facing ${facing}: ${got} drawn, ${both} of ${want.size} the drawing's`;
          if (lens === 1 && marker === 1) lights += 1;
          // (a count of its cells: over KM^2)
          if (band.s[3] >= 3 / (KM * KM)) striped += 1;
          // (its wings and legs as detailed as its body, wherever there is much of them)
          const body = apart[1] / Math.max(1, pairs[1]);
          for (const p of [0, 2]) {
            if (pairs[p] < 60 / (KM * KM)) continue;
            const r = apart[p] / pairs[p] / Math.max(0.01, body);
            if (r < detail.least) detail.least = r, detail.at = `${style} ${F.label} ${p ? 'legs' : 'wings'} ${(apart[p] / pairs[p] * 100).toFixed(0)}% against its body's ${(body * 100).toFixed(0)}%`;
            detail.parts += 1;
          }
        }
      });
      const mean = (s) => [s[0] / s[3], s[1] / s[3], s[2] / s[3]];
      looks[style] = { plate: mean(sum.plate), legHi: mean(sum.legHi), legLo: mean(sum.legLo), stripe: mean(sum.stripe) };
    }
    const L = looks, show = (c) => `rgb(${c.map((v) => v.toFixed(0)).join(',')})`;
    check(exact === poses && poses === frames.length * 2 * X.STYLES.length,
      `every drawing of it is the user's, cell for cell, only its colours chosen: ${exact} of ${poses} poses (${frames.length} frames, facing either way, in ${X.STYLES.length} palettes)${worst ? ` - ${worst}` : ''}`);
    const { modern: sand, asian: olive, gothic: grey } = Object.fromEntries(X.STYLES.map((s) => [s, L[s].plate]));
    check(sand[0] > sand[1] && sand[1] > sand[2] && sand[0] > 110 && olive[1] > olive[0] && olive[1] > olive[2] && grey[2] >= grey[0] && grey[1] >= grey[0]
      && far(sand, olive) > 40 && far(sand, grey) > 40 && far(olive, grey) > 15,
      `each side's mechs in its own paint, its tanks': desert sand ${show(sand)}, olive drab ${show(olive)}, gunmetal grey ${show(grey)} - told apart by it (${far(sand, olive).toFixed(0)}, ${far(sand, grey).toFixed(0)}, ${far(olive, grey).toFixed(0)} apart)`);
    const legs = X.STYLES.every((s) => lum(L[s].legHi) < lum(L[s].plate) * 0.95 && far(L[s].legLo, X.DUST) < far(L[s].legHi, X.DUST) && lum(L[s].stripe) < lum(L[s].plate) * 0.85);
    check(legs && lights === poses && striped === poses,
      `its legs darker than its plates and dusted toward its feet, a dark stripe along its pod in every pose (${striped} of ${poses}), one lit lens and one amber marker in every pose (${lights} of ${poses}): ${X.STYLES.map((s) => `${s} plates ${lum(L[s].plate).toFixed(0)}, legs ${lum(L[s].legHi).toFixed(0)} then ${far(L[s].legLo, X.DUST).toFixed(0)} from dust (${far(L[s].legHi, X.DUST).toFixed(0)} above), stripe ${lum(L[s].stripe).toFixed(0)}`).join('; ')}`);
    // (N159's legs, one dusted shade, were 78% of its body's at the least - their lit and shaded edges.
    // Past the default the drawing is k times coarser: the user approved the look at ?scale=2 on
    // screenshots, 2026-12-04 - its legs 83% of its body's at the least - and that is the bar there)
    check(detail.parts > frames.length * 2 && detail.least >= (K === 1 ? 0.9 : 0.8),
      `its detail carried through its wings and legs in every pose, as much as on its body (N165): ${detail.parts} wings and legs looked at, the least detailed ${(detail.least * 100).toFixed(0)}% of its body's (${detail.at})`);
    // (the three sides' mechs side by side, for the eye)
    fresh();
    X.STYLES.forEach((style, k) => X.create(world, { x: S.x0 + sci(100) + k * sci(140), side: k ? 'right' : 'left', facing: k ? -1 : 1, style }));
    run(0.5);
    await view('mech-paint', S.x0 + sc(240), S.g - sc(40), 7);
  }
}

// 12. It lifts a stuck tank (the user's, 12-14): a tank of its side driven at a face higher than it climbs,
// onto higher ground past it, stands stuck; LIFT_STUCK on, the mech free on its own (its order 'auto')
// goes to it, grips it and flies it over the face on its jets, sets it down on its tracks on the higher
// ground, and the tank drives on. And shot down carrying it, it lets it fall: the tank comes down from
// over the face and takes the fall.
{
  const S = site(sci(900));
  if (!S || !X.liftTank || !T.dropSpot) check(false, 'a stretch of the wilds for the lift, and the lift in');
  else {
    const { x0, g } = S, face = x0 + sci(420), H = sci(50);
    const lay = () => { fill(x0, g - sci(200), x0 + sci(900), g - 1, M.AIR); fill(face, g - H, x0 + sci(900), g - 1, M.STONE); PW.rebuildGroundTop(world); };
    fresh(); lay();
    const t = T.create(world, { style: 'modern', side: 'left', x: x0 + sci(250), y: g, facing: 1 });
    T.drive(t, 1);
    const m = X.create(world, { x: x0 + sci(80), side: 'left', facing: 1, style: 'modern' });
    PW.units.order(world, m, { type: 'auto' });
    let stuckFor = 0, carried = 0, fuelLow = X.FUEL, setAt = null, highest = t.y, blocked = '', pictured = false;
    for (let k = 0; k < 70 * 60; k += 1) {
      run(DT);
      if (t.blocked) blocked = t.blocked;
      stuckFor = Math.max(stuckFor, t.stuckFor || 0);
      if (t.carriedBy) { carried += 1; fuelLow = Math.min(fuelLow, m.fuel); highest = Math.min(highest, t.y); }
      else if (carried && !setAt) setAt = { x: t.x, y: t.y };
      // (a picture of it carrying the tank over the face)
      if (!pictured && t.carriedBy && t.x > face - sci(30)) { pictured = true; await view('mech-lift', face, g - sci(60), 5); }
      if (setAt && t.x > setAt.x + sci(60)) break;
    }
    const onTop = setAt && setAt.x > face + T.KX && Math.abs(setAt.y - (g - H)) < sci(3);
    const drove = setAt && t.x > setAt.x + sci(30) && !t.carriedBy;
    check(stuckFor >= X.LIFT_STUCK && carried > 0 && onTop && drove && fuelLow < X.FUEL && !m.dead,
      `a tank stopped at a face ${H} rows high ('${blocked}', stuck ${stuckFor.toFixed(0)} s) is lifted by a mech of its side: carried ${(carried * DT).toFixed(1)} s on its jets (its fuel down to ${(fuelLow / X.FUEL * 100).toFixed(0)}%), its tracks up to ${(g - highest).toFixed(0)} rows over the ground, set down ${setAt ? `${(setAt.x - face).toFixed(0)} past the face, ${(g - setAt.y).toFixed(0)} rows up` : 'NOWHERE'}${onTop ? ' on the higher ground' : ''}, and it drives on (${setAt ? (t.x - setAt.x).toFixed(0) : '-'} cells on)`);
    // (shot down carrying it)
    fresh(); lay();
    const t2 = T.create(world, { style: 'modern', side: 'left', x: x0 + sci(250), y: g, facing: 1 });
    T.drive(t2, 1);
    run(3);
    const m2 = X.create(world, { x: t2.x - sci(10), side: 'left', facing: 1, style: 'modern' });
    const took = X.liftTank(world, m2, t2);
    let over = false;
    run(30, () => { if (t2.carriedBy && t2.y < g - H) { over = true; return false; } });
    const hp0 = t2.hp, y0 = t2.y;
    X.hurt(world, m2, X.ARMOUR * 2, 'test');
    let landed = false;
    run(6, () => { if (!t2.falling && !t2.carriedBy) { landed = true; return false; } });
    check(took && over && m2.dead && landed && !t2.carriedBy && t2.hp < hp0,
      `shot down carrying it up the face (${over ? 'risen over its top' : 'never got there'}), the mech lets the tank fall from ${(g - y0).toFixed(0)} rows up: it comes down (${landed ? 'landed' : 'still falling'}) and takes the fall (armour ${hp0.toFixed(0)} -> ${t2.hp.toFixed(0)})`);
    await view('mech-lift-dropped', face, g - sci(60), 5);
    fresh();
  }
}

pwApp.setPaused(false);
return { checks, shots: shots.length };
