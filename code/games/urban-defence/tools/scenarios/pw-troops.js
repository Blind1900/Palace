// Troopers against the environment (N88, N90; run with --page=pixel-world.html --params=det=1&seed=N):
// walking, stepping up and down, a wall, a ladder, a low roof crouched under, a long fall, water
// and a current, a blast and cover, burial and digging out, the rifle and a grenade, a falling slab.
// Each on a course laid on stone in the wilds, cleared above; only the troopers (and what they set
// going) are stepped, but for the slab and the grenade, where the world is.
const { world, layout } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
// (the approved tiers, 12-22: a timing budget is told as INFO PERF and judged in the quiet perf run, not the gate)
const perf = (ok, text, budget) => checks.push(`INFO PERF pw-troops ${text} (budget ${budget}) ${ok ? 'ok' : 'OVER'}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 6; t += 1) await sleep(80); shots.push(await shot(name)); };
const load = (src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = () => reject(new Error(`${src} did not load`)); document.head.appendChild(s); });
if (!PW.troops) await load('scripts/pw/pw-troops.js');
pwApp.setPaused(true);
const U = PW.troops, DT = 1 / 60;
// (the game's scale - PW.SCALE: lengths and speeds in cells over k - sc a float, sci whole cells never
// under 1; k = 1 as before)
const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
// (what is sized to a man's body - a step he takes, a roof he crouches under, a heap over his head, where
// a round meets him - over the unit scale too: PW.SCALE.unit, the user's 2026-12-06; at k = 1 as before)
const uc = PW.uc || sc, uci = PW.uci || sci;
const fill = (a, b, c, d, m) => { for (let y = b; y <= d; y += 1) for (let x = a; x <= c; x += 1) { PW.set(world, x, y, m, { quiet: true }); PW.setLayer(world, 'deco', x, y, 0); PW.setLayer(world, 'back', x, y, 0); } };
const used = [];
let relaid = 0;
// (the zones' ends to whole cells: at k > 1 the layout's may fall between two)
function site(len) {
  // (at the rescale the wilds are shorter in metres - at ?scale=2 a third of today's - and the flat
  // stretches run out before the last courses: then one less flat, its dips filled with the stone laid under it)
  for (const rough of K === 1 ? [sc(60)] : [sc(60), sc(160)])
  for (const zone of layout.wilds) for (let x = Math.ceil(zone.x0) + sci(60); x + len < Math.floor(zone.x1) - sci(60); x += sci(40)) {
    if (used.some(([a, b]) => x < b + sci(60) && x + len > a - sci(60))) continue;
    const tops = Array.from({ length: len + 1 }, (_, d) => world.groundTop[x + d]);
    const g = Math.min(...tops);
    if (Math.max(...tops) - g > rough) continue;
    used.push([x, x + len, g]);
    fill(x, g - sci(170), x + len, g - 1, M.AIR);
    for (let xx = x; xx <= x + len; xx += 1) for (let y = g; y <= tops[xx - x] + sci(3) || y <= g + sci(40); y += 1) PW.set(world, xx, y, M.STONE, { quiet: true });
    return { x0: x, g };
  }
  // (none left even so: a stretch long enough of one done with, laid afresh - cleared above, stone 40
  // deep under it, nothing owned, no tunnel and no plant on it - the one used longest ago first. Never
  // at k = 1, where the wilds have room)
  for (let n = 0; n < used.length; n += 1) {
    const i = (relaid + n) % used.length, [x, x1, g] = used[i];
    if (x1 - x < len) continue;
    relaid = i + 1;
    fill(x, g - sci(170), x + len, g - 1, M.AIR);
    for (let xx = x; xx <= x + len; xx += 1) for (let y = g - sci(170); y <= g + sci(40); y += 1) {
      if (y >= g) PW.set(world, xx, y, M.STONE, { quiet: true });
      PW.setOwner(world, xx, y, 0);
      PW.setFlag(world, xx, y, PW.FLAG.TUNNEL | PW.FLAG.FLORA | PW.FLAG.WOOD | PW.FLAG.CHARRED, false);
    }
    const gone = (r) => { const ax = r.anchorX ?? r.x; return ax >= x - sci(3) && ax <= x + len + sci(3); };
    if (world.flora && world.flora.some(gone)) { world.flora = world.flora.filter((r) => !gone(r)); world.floraIndex = null; }
    PW.rebuildGroundTop(world);
    return { x0: x, g };
  }
  return null;
}
const run = (secs, each) => { for (let k = 0; k < Math.round(secs / DT); k += 1) { U.step(world, DT); if (each) each(k); } };
const fresh = () => { world.troops = []; world.grenades = []; };

// 1. Walking: on flat ground to its pace, its feet on the ground every step; up a step a third of
// its height (8 cells) with room for its head; stopped by a wall (12 cells) it cannot step; down a
// 30-degree slope and off a 5-cell ledge without leaving the ground.
{
  const S = site(sci(700));
  if (!S) check(false, 'a stretch of the wilds for the walk');
  else {
    const { x0, g } = S;
    // (the step and the wall the world's, as its step up is - the user's (a), 2026-12-06: 5 at ?scale=2
    // for the smaller man as before; the ledge his, as his step down is)
    fill(x0 + sci(200), g - sci(8), x0 + sci(260), g - 1, M.STONE);                // a step 8 high
    fill(x0 + sci(260), g - uci(5), x0 + sci(300), g - 1, M.STONE);                // ... down 3 onto a ledge 5 high, then off it
    for (let d = 0; d < sci(60); d += 1) fill(x0 + sci(380) + d, g - sci(35) + Math.round(d * Math.tan(30 * Math.PI / 180)), x0 + sci(380) + d, g - 1, M.STONE);
    fill(x0 + sci(340), g - sci(35), x0 + sci(380), g - 1, M.STONE);                // (the top the slope runs down from)
    fill(x0 + sci(330), g - sci(35), x0 + sci(339), g - sci(9), M.STONE);               // (a wall 27 over the ledge's foot, beyond the 12 below)
    fill(x0 + sci(600), g - sci(14), x0 + sci(610), g - 1, M.STONE);               // a wall 14 high (over its step, 11)
    fresh();
    const t = U.create(world, { x: x0 + sci(170) + 0.5, y: g - 1, side: 'left', style: 'modern' });
    U.walk(t, 1);
    let top = 0, airTicks = 0, upStep = false, offLedge = false;
    run(9, () => { top = Math.max(top, Math.abs(t.vx)); if (!t.onGround) airTicks += 1; if (t.x > x0 + sci(205) && t.y === g - sci(8) - 1) upStep = true; if (t.x > x0 + sci(305) && t.x < x0 + sci(320) && t.onGround && t.y === g - 1) offLedge = true; });
    const stoppedAt = t.x;
    // (on to the slope: from its top, down it)
    fresh();
    const s = U.create(world, { x: x0 + sci(350) + 0.5, y: g - sci(35) - 1, side: 'left' });
    U.walk(s, 1);
    let slopeAir = 0;
    run(5, () => { if (!s.onGround) slopeAir += 1; });
    const downSlope = s.y === g - 1 && s.x > x0 + sci(440);
    // (and at the wall 14 high)
    fresh();
    const w = U.create(world, { x: x0 + sci(560) + 0.5, y: g - 1, side: 'left' });
    U.walk(w, 1);
    run(3);
    await view('troop-walk', x0 + sc(260), g - sc(30), 7);
    // (stopped short of a wall: its middle at most its half less a cell from it - 2 at k = 1, 0 at k = 4)
    check(Math.abs(top - U.WALK) < sc(0.5) && upStep && offLedge && airTicks <= 2 && stoppedAt < x0 + sci(330) - (U.HALF - 1) && downSlope && slopeAir <= 2 && w.vx === 0 && w.x < x0 + sci(600) - (U.HALF - 1) && w.y === g - 1,
      `a trooper walks at its pace (${top.toFixed(1)} cells/s, about 3.7 m/s), up a step 8 high (${upStep}) and down off a 5-cell ledge (${offLedge}) without leaving the ground (${airTicks} ticks in the air), stopped by a wall over its step (${(x0 + sci(330) - stoppedAt).toFixed(0)} cells off it); down a 30-degree slope keeping to the ground (${downSlope}, ${slopeAir} ticks in the air); a wall 14 high stops it (${(x0 + sci(600) - w.x).toFixed(0)} cells off it)`);
  }
}

// 2. A ladder up a wall 60 high: W at its foot climbs it, to the top and off onto the top. A roof 20
// over the ground: standing it cannot go under; crouched it goes under.
{
  const S = site(sci(500));
  if (!S) check(false, 'a stretch of the wilds for the ladder');
  else {
    const { x0, g } = S;
    fill(x0 + sci(200), g - sci(60), x0 + sci(400), g - 1, M.STONE);
    for (let y = g - sci(60); y <= g - 1; y += 1) for (let x = x0 + sci(190); x < x0 + sci(200); x += 1) PW.setFlag(world, x, y, PW.FLAG.LADDER);
    fresh();
    const t = U.create(world, { x: x0 + sci(194) + 0.5, y: g - 1, side: 'left' });
    U.key({ code: 'KeyW' });   // (not in hand: ignored)
    U.hold(t);
    U.key({ code: 'KeyW', type: 'keydown' });
    run(6);
    U.key({ code: 'KeyW', type: 'keyup' });
    const climbed = t.y <= g - sci(60) - 1;
    U.key({ code: 'KeyD', type: 'keydown' });
    run(2);
    U.key({ code: 'KeyD', type: 'keyup' });
    const onTop = t.onGround && t.y === g - sci(60) - 1 && t.x > x0 + sci(205);
    // (the low roof: a slab 20 cells over the ground, from x0 + 60 to x0 + 120)
    fill(x0 + sci(60), g - uci(30), x0 + sci(120), g - uci(20), M.STONE);
    fresh();
    const a = U.create(world, { x: x0 + sci(30) + 0.5, y: g - 1, side: 'left' });
    U.walk(a, 1);
    run(3);
    const blocked = a.x < x0 + sci(60) - (U.HALF - 1);
    const b = U.create(world, { x: x0 + sci(30) + 0.5, y: g - 1, side: 'left' });
    U.hold(b);
    U.key({ code: 'KeyS' });   // (stopped: crouch)
    U.walk(b, 1);
    run(11);
    const under = b.x > x0 + sci(125);
    U.hold(null);
    await view('troop-ladder', x0 + sc(195), g - sc(40), 6);
    check(climbed && onTop && blocked && under,
      `up a ladder 60 high it climbs (${climbed ? 'to the top' : `to ${g - t.y} up`}) and steps off onto the top (${onTop}); under a roof 20 high it cannot go standing (${blocked}), crouched it goes under (${under})`);
  }
}

// 3. Falling: off 40 cells it lands unhurt; off 140 it is hurt.
{
  const S = site(sci(300));
  if (!S) check(false, 'a stretch of the wilds for the falls');
  else {
    const { x0, g } = S;
    fill(x0 + sci(50), g - sci(40), x0 + sci(70), g - 1, M.STONE);
    fill(x0 + sci(200), g - sci(140), x0 + sci(220), g - 1, M.STONE);
    fresh();
    const a = U.create(world, { x: x0 + sci(60) + 0.5, y: g - sci(40) - 1 }), b = U.create(world, { x: x0 + sci(210) + 0.5, y: g - sci(140) - 1 });
    U.walk(a, 1); U.walk(b, 1);
    run(4);
    check(a.hp === 100 && a.y === g - 1 && b.hp < 100 && b.y === g - 1,
      `off a 40-cell drop (about 3 m) it lands unhurt (${a.hp.toFixed(0)}); off 140 (10 m) it is hurt (${b.hp.toFixed(0)} left)`);
  }
}

// 4. Water: into a pool 40 deep it swims, its head kept over the surface; in a current it is carried.
{
  const S = site(sci(500));
  if (!S) check(false, 'a stretch of the wilds for the pool');
  else {
    const { x0, g } = S;
    fill(x0 + sci(100), g, x0 + sci(400), g + sci(40), M.AIR);
    fill(x0 + sci(100), g + sci(40) + 1, x0 + sci(400), g + sci(46), M.STONE);
    for (let y = g; y <= g + sci(40); y += 1) for (let x = x0 + sci(100); x <= x0 + sci(250); x += 1) PW.set(world, x, y, M.WATER, { quiet: true });
    for (let y = g; y <= g + sci(40); y += 1) for (let x = x0 + sci(250) + 1; x <= x0 + sci(400); x += 1) PW.set(world, x, y, M.WATER | 0xc0, { quiet: true });
    fresh();
    const a = U.create(world, { x: x0 + sci(130) + 0.5, y: g + sci(20) }), b = U.create(world, { x: x0 + sci(300) + 0.5, y: g + sci(20) });
    run(4);
    // (its head: the second row of its body from the top - at k = 4 its top row, its head the whole of it)
    const head = a.y - U.HEIGHT + sci(2);
    const headUp = !PW.troops.blocks(world, Math.floor(a.x), head) && (PW.get(world, Math.floor(a.x), head) & 63) !== M.WATER;
    check(a.swim && headUp && a.hp === 100 && b.x > x0 + sci(300) + 0.5 + sc(40),
      `in deep water it swims (${a.swim}), its head kept over the surface (${headUp}); a current carries it off (${(b.x - x0 - sci(300) - 0.5).toFixed(0)} cells in 4 s)`);
  }
}

// 4b. Wading (the user's rule, 2026-12-06: units are slowed walking through water, the deeper the
// slower): on the floor of a basin of still water to its ankles, knees, thighs, waist and chest, and one
// over its head, told along it - it walks at its pace less WADE_SLOW x the water's depth over its
// height; over its chest it swims. Crouched in water over its knees, it stands up. And told across a
// pond to its chest at its deepest, it finds the way through it and wades it, slower than dry ground,
// never swimming.
{
  const S = site(sci(1300));
  if (!S) check(false, 'a stretch of the wilds for the wading basins');
  else {
    const { x0, g } = S;
    fresh();
    const H = U.HEIGHT, BW = sci(180), shares = [0.125, 0.25, 0.375, 0.5, 0.75, 1.4];
    const men = shares.map((share, i) => {
      const depth = Math.max(1, Math.floor(share * H)), a = x0 + sci(20) + i * (BW + sci(30));
      fill(a, g, a + BW, g + depth - 1, M.WATER);
      return { share, depth, t: U.create(world, { x: a + sci(20) + 0.5, y: g + depth - 1, side: 'left', facing: 1 }) };
    });
    // (one more in the waist-deep basin, crouched)
    const w = men[3], c = U.create(world, { x: x0 + sci(20) + 3 * (BW + sci(30)) + BW - sci(20) + 0.5, y: g + w.depth - 1, side: 'left', facing: -1 });
    c.crouch = true;
    for (const m of men) U.walk(m.t, 1);
    run(0.5);
    const from = men.map((m) => m.t.x);
    let swam = men.map(() => false);
    run(1.5, () => men.forEach((m, i) => { swam[i] = swam[i] || m.t.swim; }));
    const paces = men.map((m, i) => (m.t.x - from[i]) / 1.5);
    const want = men.map((m) => (m.share > U.WADE_TO ? U.SWIM : U.WALK * (1 - U.WADE_SLOW * m.depth / H)));
    const near = paces.map((p, i) => Math.abs(p / want[i] - 1) <= 0.1);
    const swims = men.map((m, i) => swam[i] === m.share > U.WADE_TO);
    check(near.every(Boolean) && swims.every(Boolean) && !c.crouch && men.every((m) => m.t.hp === 100),
      `wading: in still water ${men.map((m, i) => `${m.depth} deep (${(m.depth / H * 100).toFixed(0)}% of its ${H}) ${paces[i].toFixed(1)} cells/s of ${want[i].toFixed(1)}${swam[i] ? ' swimming' : ''}`).join(', ')} - dry ${U.WALK.toFixed(1)}; crouched in water to its waist it stands up (${!c.crouch})`);
  }
}
{
  const S = site(sci(600));
  if (!S) check(false, 'a stretch of the wilds for the wading pond');
  else {
    const { x0, g } = S;
    fresh();
    // (a pond across the way, its sides shelving a row a column to its chest - WADE_TO of its height -
    // in its middle)
    const CHEST = Math.floor(U.WADE_TO * U.HEIGHT), pa = x0 + sci(200), pb = x0 + sci(400);
    for (let x = pa; x <= pb; x += 1) { const d = Math.min(CHEST, x - pa, pb - x); if (d > 0) fill(x, g, x, g + d - 1, M.WATER); }
    PW.rebuildGroundTop(world);
    const t = U.create(world, { x: x0 + sci(100) + 0.5, y: g - 1, side: 'left', facing: 1 });
    const goal = x0 + sci(500);
    const r = U.goTo(world, t, goal, g - 1);
    let swam = false, deepest = 0, k = 0;
    for (; k < 60 * 30 && Math.abs(t.x - goal - 0.5) > 1; k += 1) { U.step(world, DT); swam = swam || t.swim; deepest = Math.max(deepest, t.deep || 0); }
    const dry = (sci(400) / U.WALK);
    check(r && r.reached && Math.abs(t.x - goal - 0.5) <= 1 && !swam && deepest >= U.WADE_TO - 1 / U.HEIGHT && k / 60 > dry * 1.1 && t.hp === 100,
      `across a pond ${CHEST} deep at its middle (its chest): a way is found (${r ? r.reached : 'no route'}); it wades it (${(deepest * 100).toFixed(0)}% of its height under at the most, swam ${swam}) and gets there in ${(k / 60).toFixed(1)} s - ${dry.toFixed(1)} s on dry ground`);
  }
}

// 4c. Over a gap (the user's sinkholes, 2026-12-06: troopers have to jump them, the planned rule - the
// jump weakens with the water's depth): told across a pit, it finds the way over it with a jump and
// makes it - on dry ground one two-thirds of its reach, and wading to its waist one two-thirds of
// its reach there; one wider than its reach, no way round, is no way: it stops on the near side; with a
// plank over it, it walks the plank. Forty times over a pit its whole reach wide, it misjudges a few
// (one in four at its whole reach) and falls short - into the pit's water, and swims out alive and goes
// on; forty times over one two-thirds of it, never. (Stopped short of a pit it cannot cross, it stands
// at its edge, its back foot on the lip, as at a ledge)
{
  const S = site(sci(700));
  if (!S) check(false, 'a stretch of the wilds for the pits');
  else {
    const { x0, g } = S, H = U.HEIGHT, E = x0 + sci(330);
    // (sure: under MISJUDGE_FROM of its reach - 0.7 since the user's 2026-12-06 nimbler men, the sinkholes as hard)
    const SURE = 0.65;
    const reachAt = (n) => { const f = 1 - U.WADE_SLOW * n / H; return Math.floor(U.WALK * f * 2 * (U.JUMP ?? sc(64) / Math.sqrt((PW.SCALE && PW.SCALE.unit) || 1)) * f / (PW.GRAVITY || sc(260)) + 0.4); };
    const waist = Math.floor(H / 2), dryReach = reachAt(0), wetReach = reachAt(waist);
    // (the course: stone, a basin `depth` deep its sides shelving a row a column, a pit w wide at E, full
    // of water in the basin, a plank over it if asked)
    const lay = (depth, w, plank) => {
      fill(x0, g - sci(150), x0 + sci(700), g - 1, M.AIR);
      fill(x0, g, x0 + sci(700), g + sci(70), M.STONE);
      if (depth) { const a = x0 + sci(200), b = x0 + sci(460); for (let x = a; x <= b; x += 1) { const d = Math.min(depth, x - a + 1, b - x + 1); fill(x, g, x, g + d - 1, M.WATER); } }
      // (deeper than it drops unhurt: a pit, not a dip it climbs down into)
      fill(E + 1, g + depth, E + w, g + sci(60), depth ? M.WATER : M.AIR);
      if (plank) fill(E - sci(20), g - 2, E + w + sci(20), g - 2, M.WOOD);
      PW.rebuildGroundTop(world);
    };
    // (a man told from `from` cells before the pit to as far past it: whether a jump was planned, whether
    // it got there, whether it fell in (under the bed) and got out, alive)
    const cross = (depth, from) => {
      fresh();
      const t = U.create(world, { x: E - from + 0.5, y: g + depth - 1, side: 'left', facing: 1 });
      world.tick = (world.tick || 0) + 13;
      const r = U.goTo(world, t, E + from, g + depth - 1);
      let lowest = -Infinity;
      for (let k = 0; k < 60 * 30 && t.route; k += 1) { U.step(world, DT); world.tick += 1; lowest = Math.max(lowest, t.y); }
      return { planned: !!(r && r.reached), jump: !!(r && r.legs.some((l) => l.mode === 'jump')), there: Math.abs(t.x - E - from - 0.5) < 2, fell: lowest > g + depth, alive: !t.dead && t.hp === 100, x: t.x };
    };
    lay(0, Math.floor(dryReach * SURE));
    const dry = cross(0, sci(120));
    lay(waist, Math.floor(wetReach * SURE));
    const wet = cross(waist, sci(60));
    lay(0, dryReach + 2);
    const wide = cross(0, sci(120));
    lay(0, Math.floor(dryReach * SURE), true);
    const plank = cross(0, sci(120));
    // (forty a pit its whole reach wide, wading; forty one two-thirds of it)
    const many = (w) => {
      lay(waist, w);
      const m0 = U.stats.misjudged || 0, out = { misjudged: 0, fell: 0, there: 0, alive: 0 };
      for (let k = 0; k < 40; k += 1) { const c = cross(waist, sci(40)); out.fell += c.fell ? 1 : 0; out.there += c.there ? 1 : 0; out.alive += c.alive ? 1 : 0; }
      out.misjudged = (U.stats.misjudged || 0) - m0;
      return out;
    };
    const full = many(wetReach), easy = many(Math.floor(wetReach * SURE));
    world.ropes = [];
    const say = (c) => `${c.jump ? 'a jump planned' : c.planned ? 'a way without a jump' : 'no way'}, ${c.there ? 'there' : `stopped ${(c.x - E).toFixed(0)} from the lip`}${c.fell ? ', FELL IN' : ''}`;
    check(dry.jump && dry.there && !dry.fell && wet.jump && wet.there && !wet.fell && !wide.planned && !wide.fell && wide.x - U.HALF < E + 1 && plank.planned && !plank.jump && plank.there
      && full.misjudged >= 4 && full.misjudged <= 16 && full.fell >= full.misjudged && full.alive === 40 && full.there === 40 && easy.misjudged === 0 && easy.fell === 0 && easy.there === 40,
      `over a gap: its reach ${dryReach} cells on dry ground, ${wetReach} wading to its waist (${waist} deep); a dry pit ${Math.floor(dryReach * SURE)} wide: ${say(dry)}; wading, one ${Math.floor(wetReach * SURE)} wide: ${say(wet)}; one ${dryReach + 2} wide: ${say(wide)}; with a plank over it: ${say(plank)}; forty over one ${wetReach} wide (its whole reach) wading: ${full.misjudged} misjudged, ${full.fell} fell in, ${full.there} got there, ${full.alive} alive; forty over one ${Math.floor(wetReach * SURE)} wide: ${easy.misjudged} misjudged, ${easy.fell} fell in, ${easy.there} got there`);
  }
}

// 4d. A scramble (the user's 12-14 ruling, A: men trapped in bombed ground's pits): told on to a block
// whose face is higher than its step and no higher than itself, it finds the way up it - a scramble -
// and makes it unhurt, in about a second more than the walk; up a face two rows higher than itself
// there is no way: it stops at the foot. Out of a pit with such faces both sides, it climbs out. Up
// another side's T-wall as low (FENCE: a base's wall, there to stop him) it never scrambles.
{
  const S = site(sci(500));
  if (!S) check(false, 'a stretch of the wilds for the scramble');
  else {
    const { x0, g } = S, E = x0 + sci(260), H = U.HEIGHT;
    const lay = (hgt, pit, wall) => {
      fill(x0, g - sci(150), x0 + sci(500), g - 1, M.AIR);
      fill(x0, g, x0 + sci(500), g + sci(40), M.STONE);
      for (let x = x0; x <= x0 + sci(500); x += 1) for (let y = g - sci(150); y < g; y += 1) PW.setFlag(world, x, y, PW.FLAG.FENCE, false);
      if (pit) fill(E - sci(30), g, E + sci(30), g + hgt - 1, M.AIR);
      else if (wall) { fill(E, g - hgt, E + sci(8), g - 1, M.CONCRETE); for (let x = E; x <= E + sci(8); x += 1) for (let y = g - hgt; y < g; y += 1) PW.setFlag(world, x, y, PW.FLAG.FENCE, true); }
      else fill(E, g - hgt, x0 + sci(500), g - 1, M.STONE);
      PW.rebuildGroundTop(world);
    };
    const go = (hgt, pit, wall) => {
      lay(hgt, pit, wall);
      fresh();
      const sx = pit ? E : E - sci(60), sy = pit ? g + hgt - 1 : g - 1, tx = pit ? E + sci(80) : E + sci(40), ty = pit || wall ? g - 1 : g - hgt - 1;
      const t = U.create(world, { x: sx + 0.5, y: sy, side: 'left', facing: 1 });
      const n0 = U.stats.scrambles || 0, r = U.goTo(world, t, tx, ty);
      let k = 0;
      for (; k < 60 * 20 && t.route; k += 1) { U.step(world, DT); world.tick = (world.tick || 0) + 1; }
      return { planned: !!(r && r.reached), scramble: !!(r && r.legs.some((l) => l.mode === 'scramble')), there: Math.abs(t.x - tx - 0.5) < 2 && t.y === ty, scrambled: (U.stats.scrambles || 0) - n0, hp: t.hp, secs: k / 60, x: t.x, y: t.y };
    };
    const HELP = U.SCRAMBLE_HELP || H;
    world.ropes = [];
    const up = go(H - 1), helped = go(Math.min(HELP, H + 2)), ropes = (world.ropes || []).length, roped = go(Math.min(HELP, H + 2)), tall = go(HELP + 2), pit = go(H - 1, true), wall = go(H - 1, false, true);
    const say = (c) => `${c.scramble ? 'a scramble planned' : c.planned ? 'a way without one' : 'no way'}, ${c.there ? `there in ${c.secs.toFixed(1)} s` : `stopped at ${(c.x - E).toFixed(0)},${c.y - g}`}, ${c.scrambled} scrambled, ${c.hp} hp`;
    check(up.scramble && up.there && up.hp === 100 && up.scrambled === 1 && helped.scramble && helped.there && helped.hp === 100 && helped.secs > up.secs && ropes === 1 && roped.there && roped.secs < helped.secs && !tall.planned && tall.scrambled === 0 && Math.abs(tall.x - (E - U.HALF)) < 2 && pit.scramble && pit.there && pit.hp === 100 && !wall.scramble && wall.scrambled === 0 && Math.abs(wall.x - (E - U.HALF)) < 2,
      `a scramble: up a block's face ${H - 1} rows high (its step ${U.STEP_UP}, itself ${H}): ${say(up)}; helped up one ${Math.min(HELP, H + 2)} high (the user's 12-18 A, up to ${HELP}): ${say(helped)}, a rope let down (${ropes}) - the next man up it: ${say(roped)}; up one ${HELP + 2} high: ${say(tall)}; out of a pit ${H - 1} deep: ${say(pit)}; at another side's T-wall ${H - 1} high, told past it: ${say(wall)}`);
  }
}

// 5. A blast throws it and hurts it by how near and hard; behind a wall of rock, the same blast
// nothing. Buried under a heap of debris 20 cells over its head, it digs itself out, sideways and
// up, never straight up; under 40 over its head, it dies.
{
  const S = site(sci(700));
  if (!S) check(false, 'a stretch of the wilds for the blast and the heap');
  else {
    const { x0, g } = S;
    fresh();
    const a = U.create(world, { x: x0 + sci(100) + 0.5, y: g - 1 }), b = U.create(world, { x: x0 + sci(200) + 0.5, y: g - 1 });
    fill(x0 + sci(210), g - sci(40), x0 + sci(213), g - 1, M.BEDROCK);
    let thrown = 0;
    pwApp.explode(a.x + sc(15), g - sc(6), sc(8), 0.9);
    pwApp.explode(b.x + sc(15), g - sc(6), sc(8), 0.9);
    run(1.5, () => { thrown = Math.max(thrown, Math.abs(a.x - (x0 + sci(100) + 0.5))); });
    const hurtA = 100 - a.hp, hurtB = 100 - b.hp;
    // (the heaps)
    fresh();
    const c = U.create(world, { x: x0 + sci(400) + 0.5, y: g - 1 }), d = U.create(world, { x: x0 + sci(600) + 0.5, y: g - 1 });
    const heap = (cx, over) => { for (let dx = -sci(60); dx <= sci(60); dx += 1) for (let y = g - 1; y >= g - 1 - (U.HEIGHT + over) + Math.round(Math.abs(dx) * 0.6); y -= 1) PW.set(world, cx + dx, y, M.DEBRIS, { quiet: true }); };
    heap(x0 + sci(400), uci(20)); heap(x0 + sci(600), uci(40));
    let straightUp = 0, px = c.x, py = c.y, wasBuried = false;
    run(15, () => {
      if (c.buried) { wasBuried = true; if (c.y < py && c.x === px) straightUp += 1; }
      px = c.x; py = c.y;
    });
    await view('troop-dug-out', x0 + sc(400), g - sc(30), 6);
    check(thrown > sc(10) && hurtA > 0 && hurtB === 0 && wasBuried && !c.buried && !c.dead && straightUp === 0 && d.dead && d.hurtBy === 'buried',
      `a blast throws a trooper (${thrown.toFixed(0)} cells) and hurts it (${hurtA.toFixed(0)}); behind a wall of rock the like of it nothing (${hurtB.toFixed(0)}); buried under 20 cells of rubble over its head it digs itself out (${c.buried ? 'still buried' : 'out'}, ${straightUp} steps straight up - none), under 40 it dies (${d.dead ? d.hurtBy : 'alive'})`);
  }
}

// 5c. Pinned: shut in what he cannot dig - here a burnt-out hull with men not passing wrecks (see 5d) - a
// man works himself out from under it to the nearest place he stands clear, hurt, in a few seconds; it
// never holds him for good (s11 round 2 at 2b65e41: one entombed in a tank's wreck dug for good).
// 5d. Men pass wrecks (the user's question of 12-14, (A), PW.WRECK_PASS): told past a wreck taller than his
// scramble lying across his way, a man walks round it in the street's depth and gets there unhurt; with
// the rule off, there is no way past it - he stops at its foot.
{
  const S = site(sci(200));
  if (!S) check(false, 'a stretch of the wilds for the pinned man');
  else {
    const { x0, g } = S, X = x0 + sci(100), was = PW.WRECK_PASS;
    PW.WRECK_PASS = false;
    fresh();
    fill(X - sci(16), g - sci(14), X + sci(16), g - 1, M.WRECK);
    const t = U.create(world, { x: X + 0.5, y: g - 1, side: 'left', facing: 1 });
    let k = 0;
    for (; k < 60 * 8 && !(k > 10 && !t.buried); k += 1) { U.step(world, DT); world.tick = (world.tick || 0) + 1; }
    const free = !t.buried && !t.dead && U.clear(world, t.x, t.y, U.HEIGHT);
    check(free && t.hp < 100 && Math.abs(t.x - X) <= sci(40),
      `pinned under a wreck: ${free ? `out from under it in ${(k / 60).toFixed(1)} s, ${(t.x - X).toFixed(0)} cells off, hurt to ${t.hp.toFixed(0)}` : `still ${t.dead ? 'dead' : t.buried ? 'buried' : 'shut in'} after ${(k / 60).toFixed(1)} s`}`);
    fill(X - sci(16), g - sci(14), X + sci(16), g - 1, M.AIR);
    // 5d.
    // (a wreck over his scramble - over his helped one too, the user's 12-18 A: else, the rule off, he climbs it)
    const WH = Math.max(U.HEIGHT + 3, (U.SCRAMBLE_HELP || 0) + 2);
    const past = (pass) => {
      PW.WRECK_PASS = pass;
      fresh();
      fill(X - sci(16), g - WH, X + sci(16), g - 1, M.WRECK);
      const t = U.create(world, { x: X - sci(60) + 0.5, y: g - 1, side: 'left', facing: 1 });
      const r = U.goTo(world, t, X + sci(60), g - 1);
      for (let k = 0; k < 60 * 12 && t.route; k += 1) { U.step(world, DT); world.tick = (world.tick || 0) + 1; }
      fill(X - sci(16), g - WH, X + sci(16), g - 1, M.AIR);
      return { planned: !!(r && r.reached), there: Math.abs(t.x - X - sci(60) - 0.5) < 2, hp: t.hp, x: t.x - X };
    };
    const on = past(true), off = past(false);
    PW.WRECK_PASS = was;
    check(on.planned && on.there && on.hp === 100 && !off.planned && off.x < -sci(14),
      `men pass wrecks: past a wreck ${WH} rows high, ${on.there ? 'there unhurt' : `stopped at ${on.x.toFixed(0)}`} (way ${on.planned}); with the rule off ${off.planned ? 'a way found' : `no way, stopped at ${off.x.toFixed(0)} from its middle`}`);
  }
}

// 6. The rifle: a trooper fires a magazine at another of the other side across open ground, and
// reloads; its rounds kill it. A grenade thrown beside a third goes off on its fuse. A slab off a
// building's storey kills a man it falls on; a lump the size of a brick barely hurts one.
{
  const S = site(sci(700));
  if (!S) check(false, 'a stretch of the wilds for the firefight');
  else {
    const { x0, g } = S;
    fresh();
    const a = U.create(world, { x: x0 + sci(100) + 0.5, y: g - 1, side: 'left', facing: 1 }), b = U.create(world, { x: x0 + sci(300) + 0.5, y: g - 1, side: 'right', facing: -1 });
    a.aim = { x: b.x, y: b.y - sc(14) };
    let fired = 0;
    for (let k = 0; k < 60 * 7; k += 1) { if (U.fire(world, a)) fired += 1; U.step(world, DT); PW.shots.step(world, DT); }
    const reloaded = a.mag > 0 && a.ammo < U.MAG * 4;
    const c = U.create(world, { x: x0 + sci(160) + 0.5, y: g - 1 });
    a.aim = { x: c.x - sc(6), y: c.y };
    const n = world.grenades.length;
    U.throwGrenade(world, a);
    let blown = false;
    for (let k = 0; k < 60 * 4; k += 1) { pwApp.stepWorld(1); if (c.dead || c.hp < 100) blown = true; }
    const thrownOne = a.grenades === U.GRENADES - 1 && n === 0;
    // (the slab and the lump)
    const e = U.create(world, { x: x0 + sci(620) + 0.5, y: g - 1 }), f = U.create(world, { x: x0 + sci(660) + 0.5, y: g - 1 });
    const block = (cx, top, w, h) => { const xs = [], ys = []; for (let y = top; y < top + h; y += 1) for (let x = cx - (w >> 1); x < cx - (w >> 1) + w; x += 1) { xs.push(x); ys.push(y); } const k = xs.length; return { x: Int32Array.from(xs), y: Int32Array.from(ys), color: new Uint32Array(k).fill(PW.abgr(150, 148, 140)), byte: new Uint8Array(k).fill(M.CONCRETE), solid: new Uint8Array(k).fill(1) }; };
    world.fragments.spawn({ data: block(Math.round(e.x), g - sci(120), sci(24), sci(14)), vx: 0, vy: 0 });
    world.fragments.spawn({ data: block(Math.round(f.x), g - sci(60), sci(7), sci(6)), vx: 0, vy: 0 });
    for (let k = 0; k < 60 * 3; k += 1) pwApp.stepWorld(1);
    await view('troop-firefight', x0 + sc(300), g - sc(30), 5);
    check(fired >= 30 && reloaded && b.dead && b.hurtBy === 'bullet' && thrownOne && blown && e.dead && e.hurtBy === 'debris' && !f.dead && f.hp > 50,
      `a trooper fires its rifle (${fired} rounds) and reloads (${a.mag} in the magazine, ${a.ammo} left) - its rounds kill one of the other side 200 cells off (${b.dead ? `killed by ${b.hurtBy}` : `${b.hp.toFixed(0)} left`}); a grenade thrown (${a.grenades} left) goes off beside another (${blown ? 'hurt' : 'untouched'}); a slab off a storey kills a man it falls on (${e.dead ? e.hurtBy : `${e.hp.toFixed(0)} left`}), a lump the size of a brick barely hurts one (${f.hp.toFixed(0)} left)`);
  }
}

// 6b. A tank driving at troopers: one of its own side steps aside as it passes, unhurt; one of
// the other side it runs down.
{
  const S = site(sci(600));
  if (!S || !PW.tanks) check(false, 'a stretch of the wilds for the tank');
  else {
    const { x0, g } = S, T = PW.tanks;
    fresh(); world.tanks = [];
    const tank = T.create(world, { style: 'modern', side: 'left', x: x0 + sci(100), y: g, facing: 1 });
    const own = U.create(world, { x: x0 + sci(260) + 0.5, y: g - 1, side: 'left' }), foe = U.create(world, { x: x0 + sci(400) + 0.5, y: g - 1, side: 'right' });
    T.drive(tank, 1);
    for (let k = 0; k < 60 * 8; k += 1) T.step(world, DT);
    world.tanks.length = 0;
    check(!own.dead && own.hp === 100 && Math.abs(own.x - x0 - sci(260) - 0.5) < sc(1) && foe.dead && foe.hurtBy === 'run over',
      `a tank driving on: a trooper of its own side steps aside, unhurt (${own.dead ? 'killed' : `${own.hp} left, ${(own.x - x0 - sci(260) - 0.5).toFixed(0)} cells on`}); one of the other side it runs down (${foe.dead ? foe.hurtBy : `${foe.hp.toFixed(0)} left`})`);
  }
}

// 6c. By hand (N102, the user's controls): it walks while D is held and stands when it is let go;
// with no key held it stands; Space jumps; a left click fires its rifle at the spot, a right click
// throws a grenade at it.
{
  const S = site(sci(500));
  if (!S) check(false, 'a stretch of the wilds for the controls');
  else {
    const { x0, g } = S;
    fresh();
    const t = U.create(world, { x: x0 + sci(100) + 0.5, y: g - 1, side: 'left', facing: 1 });
    U.hold(t);
    run(0.3);
    const x0t = t.x;
    U.key({ code: 'KeyD', type: 'keydown' });
    run(1);
    const walked = t.x - x0t;
    U.key({ code: 'KeyD', type: 'keyup' });
    run(1);
    const stood = t.walk === 0 && Math.abs(t.vx) < sc(0.5);
    const xIdle = t.x;
    run(1);
    const idle = Math.abs(t.x - xIdle) < sc(0.5);
    let top = t.y;
    U.key({ code: 'Space', type: 'keydown' }); U.key({ code: 'Space', type: 'keyup' });
    run(1, () => { top = Math.min(top, t.y); });
    const jumped = g - 1 - top;
    const mag0 = t.mag, g0 = t.grenades;
    U.click(world, t.x + sc(200), t.y - sc(12), 0);
    run(0.3);
    const fired = mag0 - t.mag;
    U.click(world, t.x + sc(120), t.y - sc(10), 2);
    run(0.3);
    const threw = g0 - t.grenades;
    // (N102: a click is never lost - five at a man's pace, one every 0.1 s, faster than its rifle
    // fires: five rounds; and the hand's tool, clicked with it in hand, fires as well as aims)
    const mag1 = t.mag;
    for (let k = 0; k < 5; k += 1) { U.click(world, t.x + sc(200), t.y - sc(12), 0); run(0.1); }
    run(0.8);
    const quick = mag1 - t.mag, mag2 = t.mag;
    U.tool(world, t.x + sc(200), t.y - sc(12));
    run(0.3);
    const byTool = mag2 - t.mag;
    U.hold(null);
    // (a miner: its left click fires its rifle, though its drill is in hand; its right its drill)
    const mi = U.create(world, { x: x0 + sci(160) + 0.5, y: g - 1, side: 'left', facing: 1, unit: 'miner' });
    U.hold(mi);
    const mm0 = mi.mag;
    U.click(world, mi.x + sc(200), mi.y - sc(12), 0);
    run(0.2);
    const minerFired = mm0 - mi.mag;
    U.click(world, mi.x + sc(200), mi.y - sc(12), 2);
    const minerDrills = !!mi.drilling;
    U.stopDrill(mi);
    U.hold(null);
    // (its jump half a metre: 7 cells at k = 1, about 2 at k = 4 - 1 whole row, as it rises)
    check(walked > sc(12) && stood && idle && jumped >= sc(4) && fired === 1 && threw === 1 && quick === 5 && byTool === 1 && minerFired === 1 && minerDrills,
      `by hand: it walks while D is held (${walked.toFixed(0)} cells in 1 s), stands when it is let go (${stood}), and stays standing with no key held (${idle}); Space jumps it (${jumped} cells up); a left click fires its rifle at the spot (${fired} round), a right click throws a grenade at it (${threw}); five clicks a tenth of a second apart, five rounds (${quick}); a click of the hand's tool fires too (${byTool}); a miner's left click fires its rifle (${minerFired}), its right its drill (${minerDrills})`);
    fresh();
  }
}

// 6e. Its poses (the user's go, 2026-12-05: more of them, its silhouette and size kept): what it is
// doing drawn - its rifle up as it fires, aimed level, up or down as it aims, the round's recoil; its
// reload's four frames through the reload; up a ladder its climbing frames, turning over as it climbs;
// a grenade's throw; landing, its knees giving; standing still, a breath now and then - crouched as
// well. Each pose as tall as the GIF's frame it stands for, and dressed in its faction's kit.
{
  for (let k = 0; k < 40 && !PW.unitArt.hasPoses(); k += 1) await sleep(50);
  const S = site(sci(500));
  if (!S) check(false, 'a stretch of the wilds for the poses');
  else {
    const { x0, g } = S;
    fresh();
    const t = U.create(world, { x: x0 + sci(100) + 0.5, y: g - 1, side: 'left', facing: 1 });
    const seen = new Set();
    const pose = () => U.frameOf(t, world.tick || 0).join(':');
    const tick = (n, each) => { for (let k = 0; k < n; k += 1) { world.tick = (world.tick || 0) + 1; U.step(world, DT); const p = pose(); seen.add(p); if (each) each(p, k); } };
    tick(60);
    const breathes = seen.has('idle:0') && seen.has('idle:1');
    // (firing at the level, over it and under it: the aim and the recoil frames)
    const fires = (ax, ay) => { const got = new Set(); t.aim = { x: ax, y: ay }; t.cooldown = 0; U.fire(world, t); tick(12, (p) => got.add(p)); return [...got].filter((p) => /^(crouchF|f)ire:/.test(p)).join(' '); };
    const level = fires(t.x + sc(200), t.y - sc(17)), up = fires(t.x + sc(100), t.y - sc(160)), down = fires(t.x + sc(100), t.y + sc(80));
    tick(100);
    // (crouched, the same)
    t.crouch = true; tick(5);
    const crouchFire = fires(t.x + sc(200), t.y - sc(11));
    t.crouch = false; tick(100);
    // (a reload: its four frames in turn)
    const order = [];
    t.mag = 5; U.reload(t);
    tick(Math.round(2.5 * 60), (p) => { if (p.startsWith('reload') && order[order.length - 1] !== p) order.push(p); });
    // (a grenade: its two frames, then back)
    const thrown = [];
    t.aim = { x: t.x + sc(120), y: t.y - sc(20) }; U.throwGrenade(world, t);
    tick(30, (p) => { if (thrown[thrown.length - 1] !== p) thrown.push(p); });
    world.grenades = [];
    // (a jump: up in its jump's frames, and landed, its knees giving)
    const jumpSeen = [];
    U.hold(t); U.key({ code: 'Space', type: 'keydown' }); U.key({ code: 'Space', type: 'keyup' });
    tick(90, (p) => { if (jumpSeen[jumpSeen.length - 1] !== p) jumpSeen.push(p); });
    U.hold(null);
    // (up a ladder: its climbing frames, turning over)
    fill(x0 + sci(200), g - sci(60), x0 + sci(300), g - 1, M.STONE);
    for (let y = g - sci(60); y <= g - 1; y += 1) for (let x = x0 + sci(190); x < x0 + sci(200); x += 1) PW.setFlag(world, x, y, PW.FLAG.LADDER);
    fresh();
    const c = U.create(world, { x: x0 + sci(194) + 0.5, y: g - 1, side: 'left', facing: 1 });
    const climbs = new Set();
    U.hold(c); U.key({ code: 'KeyW', type: 'keydown' });
    for (let k = 0; k < 120; k += 1) { world.tick = (world.tick || 0) + 1; U.step(world, DT); const p = U.frameOf(c, world.tick).join(':'); if (p.startsWith('climb')) climbs.add(p); }
    U.key({ code: 'KeyW', type: 'keyup' }); U.hold(null);
    fresh();
    // (down on to its knee and up again: the crouch's two frames between, in turn - then kneeling;
    // at a panel, kneeling at work; dead, the standing frame on its side)
    const kn = U.create(world, { x: x0 + sci(100) + 0.5, y: g - 1, side: 'left', facing: 1 });
    const kneels = [], rises = [];
    const watch = (u, n, into) => { for (let k = 0; k < n; k += 1) { world.tick = (world.tick || 0) + 1; U.step(world, DT); const p = U.frameOf(u, world.tick).join(':'); if (into[into.length - 1] !== p) into.push(p); } };
    watch(kn, 20, []);
    kn.crouch = true; watch(kn, 14, kneels);
    kn.crouch = false; watch(kn, 14, rises);
    kn.working = { at: 0 };
    const work = [U.frameOf(kn, world.tick).join(':')];
    kn.working.at = 0.4; work.push(U.frameOf(kn, world.tick).join(':'));
    kn.working = null; kn.dead = true;
    const lies = U.frameOf(kn, world.tick).join(':');
    fresh();
    // (each pose's height: the standing frame's; kneeling and crouched, the crouched body's - its height
    // in the world, PW.troops.CROUCH, the frames drawn to it; lying, no more than 8 rows at today's scale)
    const A = PW.unitArt, tall = (s) => s.footY - s.top + 1;
    const standT = tall(A.sprite('trooper', 'walk', 0, '')), crouchT = tall(A.sprite('trooper', 'crouchIdle', 0, '')), lowT = Math.ceil(8 / K);
    const wrong = [];
    if (Math.abs(crouchT - U.CROUCH) > 1) wrong.push(`kneeling ${crouchT} rows, the crouched body ${U.CROUCH}`);
    for (const [clip, n, want] of [['idle', 2, standT], ['fire', 6, standT], ['reload', 4, standT], ['climb', 4, standT], ['throw', 2, standT], ['crouchIdle', 2, crouchT], ['crouchFire', 6, crouchT], ['crouchReload', 4, crouchT],
      ['crouchWalk', 4, crouchT], ['kneelWork', 2, crouchT], ['crouch', 4, null], ['proneDown', 3, null], ['prone', 2, -lowT], ['proneFire', 2, -lowT], ['proneCrawl', 4, -lowT]]) {
      for (let f = 0; f < n; f += 1) {
        const h = tall(A.sprite('trooper', clip, f, ''));
        if (want === null ? h > standT : want < 0 ? h > -want : Math.abs(h - want) > 1) wrong.push(`${clip}${f}:${h}`);
      }
      if (A.frameCount(clip) !== n) wrong.push(`${clip} has ${A.frameCount(clip)} frames`);
    }
    const kneelOk = kneels.join(' ').startsWith('crouch:0 crouch:1 crouchIdle') && rises.join(' ').startsWith('crouch:1 crouch:0 idle');
    const workOk = work.join(' ') === 'kneelWork:0 kneelWork:1' && lies === 'walk:0';
    const colours = (style) => { const s = A.sprite('trooper', 'fire', 2, style), d = s.canvas.getContext('2d').getImageData(0, 0, s.width, s.height).data, set = new Set(); for (let i = 0; i < d.length; i += 4) if (d[i + 3]) set.add(`${d[i]},${d[i + 1]},${d[i + 2]}`); return set; };
    const kits = ['asian', 'gothic', 'modern'].map(colours), shared = (a, b) => [...a].filter((x) => b.has(x)).length / Math.min(a.size, b.size);
    const dressed = shared(kits[0], kits[1]) < 0.3 && shared(kits[0], kits[2]) < 0.3 && shared(kits[1], kits[2]) < 0.3;
    const reloads = order.join(' ') === 'reload:0 reload:1 reload:2 reload:3';
    const throws = thrown[0] === 'throw:0' && thrown[1] === 'throw:1' && !thrown[thrown.length - 1].startsWith('throw');
    const jumps = jumpSeen.some((p) => p.startsWith('jump')) && jumpSeen.indexOf('crouch:0') > jumpSeen.findIndex((p) => p.startsWith('jump'));
    check(PW.unitArt.hasPoses() && breathes && level === 'fire:1 fire:0' && up === 'fire:3 fire:2' && down === 'fire:5 fire:4' && crouchFire === 'crouchFire:1 crouchFire:0'
      && reloads && throws && jumps && climbs.size >= 3 && kneelOk && workOk && !wrong.length && dressed,
      `its poses: standing still it breathes (${breathes}); firing level ${level || '-'}, up ${up || '-'}, down ${down || '-'} (aim, then the round's recoil), kneeling ${crouchFire || '-'}; reloading ${order.join(' ') || '-'}; a grenade ${thrown.join(' ')}; a jump ${jumpSeen.join(' ')}; up a ladder ${[...climbs].sort().join(' ')}; down on to its knee ${kneels.join(' ')}, up ${rises.join(' ')}; at a panel ${work.join(' ')}; dead ${lies}; each as tall as it should be - ${standT} rows standing, ${crouchT} kneeling (the crouched body ${U.CROUCH}), lying ${lowT} at most (${wrong.join(' ') || 'all'}); dressed by faction (${dressed})`);
  }
}

// 6f. Prone (the user's go, 2026-12-06): down on to the ground in 0.5 s, firing not till it is down; a
// low, long body - a round at a standing man's chest goes over it, one at its own height hits, and one
// down past its feet' end hits it where a standing man is missed; it crawls at CRAWL, turns round slowly
// and fires only in its narrow arc; a lying man in rising water stands; it crawls under a slot too low
// to crouch in, on its way somewhere; the computer's eyes do not see it lying till it fires, and a bump
// as high as its eyes beside it hides it where a standing man is seen; an enemy tank runs it down, its
// own side's passes it; the computer's man under rifle fire in the open gets down.
{
  for (let k = 0; k < 40 && !PW.unitArt.hasPoses(); k += 1) await sleep(50);
  const S = site(sci(700)), N = PW.units, T = PW.tanks;
  if (!S || !N || !T) check(false, 'a stretch of the wilds, PW.units and PW.tanks for prone');
  else {
    const { x0, g } = S;
    const tick = (n, each) => { for (let k = 0; k < n; k += 1) { world.tick = (world.tick || 0) + 1; U.step(world, DT); if (each && each(k) === false) return; } };
    fresh();
    // (down, and its fire held till it is)
    const t = U.create(world, { x: x0 + sci(150) + 0.5, y: g - 1, side: 'left', facing: 1 });
    tick(5);
    const downed = U.lieDown(world, t);
    t.aim = { x: t.x + sc(300), y: g - sc(4) };
    const firedGoing = !!U.fire(world, t);
    let downAt = -1;
    tick(60, (k) => { if (downAt < 0 && t.prone) downAt = k + 1; });
    // (its body: rounds across it at a standing man's chest, at its own height, and down past its feet'
    // end - and a standing man's, there)
    const s = { kind: 'bullet', from: null };
    const over = U.target.hit(world, s, t.x - sc(60), g - 1 - uc(17), t.x + sc(60), g - 1 - uc(17));
    const low = U.target.hit(world, s, t.x - sc(60), g - 1 - uc(3), t.x + sc(60), g - 1 - uc(3));
    const feet = U.target.hit(world, s, t.x - uci(10), g - 1 - uc(20), t.x - uci(10), g + 1);
    const st = U.create(world, { x: x0 + sci(450) + 0.5, y: g - 1, side: 'left', facing: 1 });
    const stFeet = U.target.hit(world, s, st.x - uci(10), g - 1 - uc(30), st.x - uci(10), g + 1);
    const bodyOk = !over && low && low.ref === t && feet && feet.ref === t && (!stFeet || stFeet.ref !== st);
    world.troops.splice(world.troops.indexOf(st), 1);
    // (its fire: level it fires; aimed steeply up, not)
    t.cooldown = 0; t.aim = { x: t.x + sc(300), y: g - sc(4) };
    const firesLevel = !!U.fire(world, t);
    t.cooldown = 0; t.aim = { x: t.x + sc(100), y: g - sc(100) };
    const firesUp = !!U.fire(world, t);
    t.firedAt = -1e9;
    // (crawling: its pace over 2 s; told the other way, a while turning round before it goes)
    const xa = t.x;
    t.walk = 1; tick(120); const pace = (t.x - xa) / 2;
    t.walk = -1; const xb = t.x; tick(18); const turning = Math.abs(t.x - xb); tick(60); const back = xb - t.x;
    t.walk = 0; tick(5);
    // (a grenade lying: thrown short - its speed for 60% of the reach)
    t.facing = 1; t.aim = { x: t.x + sc(400), y: g - sc(4) };
    const gp = U.throwGrenade(world, t);
    const stand2 = U.create(world, { x: x0 + sci(600) + 0.5, y: g - 1, side: 'left', facing: 1 });
    stand2.aim = { x: stand2.x + sc(400), y: g - sc(4) };
    const gs = U.throwGrenade(world, stand2);
    const reach = gp && gs ? (gp.vx * gp.vx) / (gs.vx * gs.vx) : 0;
    world.grenades = []; world.troops.splice(world.troops.indexOf(stand2), 1);
    // (on a ladder, not down)
    const lad = U.create(world, { x: x0 + sci(300) + 0.5, y: g - 1, side: 'left' });
    lad.climbing = true;
    const notOnLadder = !U.lieDown(world, lad);
    world.troops.splice(world.troops.indexOf(lad), 1);
    // (water rising round it: up)
    fill(Math.floor(t.x) - sci(20), g - uci(5), Math.floor(t.x) + sci(20), g - 1, M.WATER);
    tick(10);
    const upInWater = !t.prone && !(t.proneT > 0);
    fill(Math.floor(t.x) - sci(20), g - uci(5), Math.floor(t.x) + sci(20), g - 1, M.AIR);
    fresh();
    // (under a slot too low to crouch in: a slab sci(9) over the ground, sci(120) long)
    const s0 = x0 + sci(250), s1 = x0 + sci(370);
    fill(s0, g - uci(9) - sci(20), s1, g - uci(9) - 1, M.STONE);
    const c = U.create(world, { x: x0 + sci(120) + 0.5, y: g - 1, side: 'left', facing: 1 });
    const way = U.goTo(world, c, x0 + sci(500), g - 1);
    let lay = false, under = false, maxPassed = c.x;
    tick(60 * 60, () => { if (c.prone) lay = true; if (c.prone && c.x > s0 + sci(20) && c.x < s1 - sci(20)) under = true; maxPassed = Math.max(maxPassed, c.x); if (c.x > x0 + sci(490) && !c.route) return false; });
    const crawled = !!way && lay && under && c.x > x0 + sci(480) && !c.prone;
    fill(s0, g - uci(9) - sci(20), s1, g - uci(9) - 1, M.AIR);
    fresh();
    // (seen: by the computer's eyes, lying, not till it fires; by a player's, over open ground - and
    // with a bump as high as its eyes beside it, not lying, but standing)
    const watch = U.create(world, { x: x0 + sci(550) + 0.5, y: g - 1, side: 'right', facing: -1 });
    const lier = U.create(world, { x: x0 + sci(250) + 0.5, y: g - 1, side: 'left', facing: 1 });
    U.lieDown(world, lier); tick(40);
    const aiSeesLying = N.sees(world, watch, lier, true), playerSeesLying = N.sees(world, watch, lier, false);
    lier.firedAt = world.tick;
    const aiSeesFiring = N.sees(world, watch, lier, true);
    lier.firedAt = -1e9;
    fill(Math.floor(lier.x) + uci(16), g - uci(5), Math.floor(lier.x) + uci(20), g - 1, M.STONE);
    const hiddenLying = !N.sees(world, watch, lier, false);
    U.getUp(world, lier, 'stand'); tick(50);
    const seenStanding = N.sees(world, watch, lier, false);
    fill(Math.floor(lier.x) + uci(16), g - uci(5), Math.floor(lier.x) + uci(20), g - 1, M.AIR);
    const sightOk = !aiSeesLying && playerSeesLying && aiSeesFiring && hiddenLying && !lier.prone && seenStanding;
    fresh();
    // (tanks: an enemy's runs it down lying; its own side's passes it)
    const runDown = (side) => {
      world.tanks = []; fresh();
      const m = U.create(world, { x: x0 + sci(400) + 0.5, y: g - 1, side: 'left', facing: 1 });
      U.lieDown(world, m); tick(40);
      const tk = T.create(world, { style: 'modern', side, x: x0 + sci(200), y: g, facing: 1 });
      T.drive(tk, 1);
      for (let k = 0; k < 60 * 8 && !m.dead && tk.x < x0 + sci(560); k += 1) { world.tick += 1; T.step(world, DT); U.step(world, DT); }
      world.tanks = [];
      return m.dead ? m.hurtBy : `${m.hp.toFixed(0)} left`;
    };
    const byEnemy = runDown('right'), byOwn = runDown('left');
    fresh();
    // (the computer's man under rifle fire in the open, its foe 300 off: down on the ground)
    const ours = U.create(world, { x: x0 + sci(150) + 0.5, y: g - 1, side: 'left', facing: 1 });
    const theirs = U.create(world, { x: x0 + sci(150) + sc(300) + 0.5, y: g - 1, side: 'right', facing: -1 });
    ours.hp = theirs.hp = 1e6;
    N.order(world, ours, { type: 'hold' }); N.order(world, theirs, { type: 'hold' });
    let gotDown = false;
    for (let k = 0; k < 60 * 15 && !gotDown; k += 1) { world.tick += 1; T.step(world, DT); U.step(world, DT); N.step(world, DT); if (ours.prone || ours.proneT > 0) gotDown = true; }
    fresh(); world.shots = [];
    await view('troop-prone', x0 + sc(300), g - sc(20), 6);
    check(downed && !firedGoing && downAt > 0 && Math.abs(downAt - 30) <= 2 && bodyOk && firesLevel && !firesUp
      && pace > U.CRAWL * 0.8 && pace < U.CRAWL * 1.05 && turning < sc(0.5) && back > sc(3) && Math.abs(reach - 0.6) < 0.08 && notOnLadder && upInWater
      && crawled && sightOk && byEnemy === 'run over' && byOwn === '100 left' && gotDown,
      `prone: down in ${downAt} ticks (${downed}), no round while getting down (${!firedGoing}); a round at a standing chest over it (${!over}), at its height hitting it (${!!(low && low.ref === t)}), down past its feet' end hitting it (${!!(feet && feet.ref === t)}) and missing a standing man (${!(stFeet && stFeet.ref === st)}); firing level ${firesLevel}, steeply up ${firesUp}; crawling ${pace.toFixed(1)} cells/s (CRAWL ${U.CRAWL.toFixed(1)}), turning round ${turning.toFixed(1)} cells moved in 0.3 s then ${back.toFixed(1)} back; a grenade thrown ${(reach * 100).toFixed(0)}% as far; not down on a ladder (${notOnLadder}); up in rising water (${upInWater}); under a slot ${uci(9)} high: ${crawled ? 'crawled through' : `not (way ${!!way}, lay ${lay}, under ${under}, got to ${(maxPassed - x0).toFixed(0)}, prone ${c.prone})`}; seen lying by the computer ${aiSeesLying}, by a player ${playerSeesLying}, firing ${aiSeesFiring}, behind a bump ${!hiddenLying} lying and ${seenStanding} standing; an enemy tank: ${byEnemy}, its own side's: ${byOwn}; under fire in the open the computer's man got down (${gotDown})`);
  }
}

// 6b. Poles (N124, the user's: units pass poles): a pier under a raised deck - three columns of steel
// 30 high, its building's PIER spans (as WGM's raised decks list their stilts) - a man of the
// building's side walks through it; a man of the other side is stopped by it.
{
  const S = site(sci(500));
  if (!S || !PW.tanks || !PW.tanks.gatesOf) check(false, 'a stretch of the wilds and the gate spans for the pier');
  else {
    const { x0, g } = S, px = x0 + sci(250), pn = sci(3);
    fill(px, g - sci(30), px + pn - 1, g - 1, M.STEEL);
    const id = world.buildings.length + 1;
    world.buildings.push({ id, faction: 'left', side: 'left', type: 'test-deck', gates: Array.from({ length: pn }, (_, d) => ({ x: px + d, y0: g - sci(30), y1: g - 1 })) });
    fresh();
    const a = U.create(world, { x: x0 + sci(200) + 0.5, y: g - 1, side: 'left', facing: 1 }), z = U.create(world, { x: x0 + sci(200) + 0.5, y: g - 1, side: 'right', facing: 1 });
    U.walk(a, 1); U.walk(z, 1);
    run(3);
    const through = a.x > px + sc(20), stopped = z.x < px && z.x > px - sc(10);
    world.buildings.pop();
    fill(px, g - sci(30), px + pn - 1, g - 1, M.AIR);
    fresh();
    check(through && stopped, `poles: a man of the building's side walks through the pier under its deck (${through ? `${(a.x - px).toFixed(0)} cells past it` : 'stopped'}); a man of the other side is stopped by it (${stopped ? `${(px - z.x).toFixed(0)} cells short` : `at ${(z.x - px).toFixed(0)}`})`);
  }
}

// 6d. Not over a mountain (N124, the user's): a man at the foot of the world's highest mountain,
// told to its far side, finds no way over its crest - its open ground higher than 55% of the
// mountain over the land's level - and never sets foot on it in 25 s; under it, its tunnels would be
// a way (WGM's). A man set down on the crest walks off it when told.
{
  // (of the ranges the crest bars - not a side range crossed over the top, m.over: the user's 12-18, turn 270)
  const L = world.layout, m = L && L.mountains && [...L.mountains].filter((q) => !q.over).sort((a, b) => b.height - a.height)[0];
  if (!m || !Number.isFinite(L.baseY)) check(false, 'a mountain in the world to cross');
  else {
    fresh();
    const top = L.baseY - 0.55 * m.height;
    // (on it: past its edge by more than a stride - the edge it may stand at, as near as it can get)
    const crestAt = (x, y) => world.groundTop[Math.round(x)] < top - sc(4) && Math.abs(y + 1 - world.groundTop[Math.round(x)]) <= sci(3) && Math.abs(x - m.x) <= m.half && !(PW.getFlags(world, Math.round(x), Math.round(y)) & PW.FLAG.TUNNEL);
    // (the feet of its flanks: as far out as its ground is under the band, 60 cells more - walked on
    // over a base's works on it: its lift's shaft, open down into the maze, reads the maze's floor
    // for ground - the summit bases, 12-18 - and the walk stopped at it, on the crest)
    const inPost = (x) => (world.outposts || []).some((p) => (p.footprints || []).some(([a, b]) => x >= a && x <= b));
    let xl = Math.round(m.x), xr = Math.round(m.x);
    while (xl > m.x - m.half && (world.groundTop[xl] < top + sc(80) || inPost(xl))) xl -= 1;
    while (xr < m.x + m.half && (world.groundTop[xr] < top + sc(80) || inPost(xr))) xr += 1;
    xl -= sci(60); xr += sci(60);
    const crestCols = Array.from({ length: xr - xl }, (_, d) => world.groundTop[xl + d] < top).filter(Boolean).length;
    const t = PW.troops.create(world, { x: xl + 0.5, y: world.groundTop[xl] - 1, side: 'left', facing: 1 });
    run(0.3);
    const r = PW.troops.goTo(world, t, xr, world.groundTop[xr] - 1);
    let onIt = 0, high = Infinity;
    run(25, () => { if (crestAt(t.x, t.y)) onIt += 1; high = Math.min(high, world.groundTop[Math.round(t.x)]); });
    // (and one set down on the crest itself, told down to the foot: it walks off it - on its open
    // ground, the nearest to its middle outside a base's works)
    let px = Math.round(m.x);
    for (let d = 0; d < m.half; d += 1) {
      const a = Math.round(m.x) - d, b = Math.round(m.x) + d;
      if (world.groundTop[a] < top && !inPost(a)) { px = a; break; }
      if (world.groundTop[b] < top && !inPost(b)) { px = b; break; }
    }
    const s = PW.troops.create(world, { x: px + 0.5, y: world.groundTop[px] - 1, side: 'left', facing: 1 });
    run(0.3);
    const r2 = PW.troops.goTo(world, s, xr, world.groundTop[xr] - 1);
    run(20);
    check(crestCols > sc(20) && onIt === 0 && !(r && r.reached && !r.legs.some((l) => l.y > world.groundTop[Math.round(l.x)] + sc(20))) && r2 && r2.legs.length > 0 && s.x > px + sc(150),
      `a man at the foot of the highest mountain (${m.height} over the land; its crest band ${crestCols} columns across) told to its far side finds no way over (${r ? (r.reached ? 'a way - under it' : 'none: as near as it can get') : 'no route'}) and never sets foot on its crest in 25 s (${onIt} ticks on it; the highest ground under it ${L.baseY - high} over the land, the band from ${Math.round(L.baseY - top)}); one set down on the crest walks down off it (${(s.x - px).toFixed(0)} cells)`);
    fresh();
  }
}

// 7. What they cost: twenty troopers walking, a tick; and drawing them.
{
  const S = site(sci(600));
  if (S) {
    fresh();
    for (let k = 0; k < 20; k += 1) U.walk(U.create(world, { x: S.x0 + sci(60) + 0.5 + k * sci(24), y: S.g - 1 }), k & 1 ? 1 : -1);
    const best = (n, m, work) => { let min = Infinity; for (let b = 0; b < n; b += 1) { const t0 = performance.now(); for (let k = 0; k < m; k += 1) work(); min = Math.min(min, (performance.now() - t0) / m); } return min; };
    const ms = best(5, 30, () => U.step(world, DT));
    const r = { ctx: document.createElement('canvas').getContext('2d'), world, camera: { x: S.x0, y: S.g - sc(200), zoom: 2 }, view: { width: 1600, height: 900 } };
    const drawMs = best(5, 10, () => U.draw(r));
    perf(ms < 0.5 && drawMs < 2, `twenty troopers cost little: ${ms.toFixed(3)} ms a tick, ${drawMs.toFixed(2)} ms to draw`, '0.5 ms tick, 2 ms draw');
  }
}
// 8. Up a tower whose shaft's top rows are not yet raised (unowned, no back layer - a tower mid-repair):
// the rider the column carries arrives on his storey inside it - never let out of the building mid-ride
// to walk off his storey over the street's air and fall (s11, WGM's trace, 12-13).
{
  const F = PW.ducts && PW.ducts.of ? PW.ducts.of(world) : null;
  const B = F && (world.buildings || []).find((b) => b && !b.ruined && b.type === 'population' && b.floors && b.floors.length > 2 && F.list.some((d) => d.owner === b.id && d.strength > 0.5));
  if (!B) checks.push('INFO no tower with a live column to ride');
  else {
    fresh();
    const d = F.list.find((q) => q.owner === B.id), G = PW.gridOf ? PW.gridOf(world, B) : world;
    const top = B.floors.map((f) => f.y - 1).filter((y) => y > d.liftTop).sort((p, q) => p - q)[0];
    const kept = [];
    for (let y = d.liftTop; y <= top - 2; y += 1) for (let x = d.x0; x <= d.x1; x += 1) { kept.push([x, y, PW.getOwner(G, x, y), PW.getLayer(G, 'back', x, y)]); PW.setOwner(G, x, y, 0); PW.setLayer(G, 'back', x, y, 0); }
    const side = B.faction || B.side;
    const t = U.create(world, { x: (d.x0 + d.x1 + 1) / 2, y: d.emitterY - 1, side: side === 'left' || side === 'right' ? side : 'left', facing: 1 });
    U.rideTo(world, t, B.id, top, d.x1 + sci(6));
    let rode = false, letOut = false;
    for (let k = 0; k < 60 * 20 && !t.dead; k += 1) { U.step(world, DT); if (t.riding) { rode = true; if (!t.inside) letOut = true; } }
    check(rode && !t.dead && !letOut && Math.abs(t.y - top) <= 2 && t.inside === B.id,
      `a rider up a tower whose shaft's top rows are not yet raised arrives on his storey inside it (rode ${rode}; ${t.dead ? 'dead' : 'alive'} at ${t.x.toFixed(1)},${t.y.toFixed(1)} - the stop ${top}; inside ${t.inside}; let out mid-ride ${letOut})`);
    for (const [x, y, o, bk] of kept) { PW.setOwner(G, x, y, o); PW.setLayer(G, 'back', x, y, bk); }
    fresh();
  }
}
// 9. Out of a pit (the user's question of 12-15, A): a man in a pit in soil deeper than he scrambles, sent
// to the ground past it - no way there - digs steps up its face after PIT_WAIT and goes on to where he
// was sent; with PW.PIT_DIG false he stays in it; and in a pit in stone, harder than he digs, he stays.
{
  const S = site(sci(800));
  if (!S || !U.SCRAMBLE_UP) check(false, 'a stretch of the wilds for the pit');
  else {
    const { x0, g } = S, D = Math.round(U.SCRAMBLE_UP * 2.5), p0 = x0 + sci(300), p1 = x0 + sci(400);
    const lay = (m) => { fill(x0, g - sci(170), x0 + sci(800), g - 1, M.AIR); fill(x0 + sci(150), g - D, x0 + sci(650), g - 1, m); fill(p0, g - D, p1, g - 1, M.AIR); PW.rebuildGroundTop(world); };
    // (sent east, past the pit's east face; or west - `west` - past its west face: a man's body is cx - HALF
    // to cx + HALF - 1, so the face he walks at going west is the column past cx - HALF. Read one column
    // short, he walked at the west face for good: s11's right army, round 2 at 1fd9dc1)
    const trial = (m, flag, west = false) => {
      fresh(); lay(m);
      const was = PW.PIT_DIG;
      PW.PIT_DIG = flag;
      const t = U.create(world, { x: (p0 + p1) / 2, y: g - 1, side: 'left', facing: west ? -1 : 1 });
      const gx = west ? x0 + sci(240) : x0 + sci(560), gy = g - D - 1;
      let out = false, k = 0;
      for (; k < 60 * 45 && !(Math.abs(t.x - gx) < sci(8) && t.y <= gy + 1); k += 1) {
        // (sent again now and then, as the computer's hand sends its men)
        if (!t.route && k % 120 === 0) U.goTo(world, t, gx, gy);
        U.step(world, DT);
        if (t.y < g - D + 2) out = true;
      }
      PW.PIT_DIG = was;
      return { t, out, there: Math.abs(t.x - gx) < sci(8) && t.y <= gy + 1, secs: k * DT };
    };
    const d0 = U.stats.pitDug || 0;
    const soil = trial(M.SOIL, true), dug = (U.stats.pitDug || 0) - d0;
    const west = trial(M.SOIL, true, true);
    const off = trial(M.SOIL, false), stone = trial(M.STONE, true);
    check(soil.out && soil.there && dug > 0 && west.out && west.there && !off.out && !stone.out,
      `a man in a pit ${D} deep (he scrambles ${U.SCRAMBLE_UP}), sent past it: in soil he digs ${dug} steps up its face and goes on to where he was sent (${soil.there ? `there in ${soil.secs.toFixed(0)} s` : `not there - at ${Math.round(soil.t.x - x0)},${g - soil.t.y} up`}); sent west, up its west face (${west.there ? `there in ${west.secs.toFixed(0)} s` : `not there - at ${Math.round(west.t.x - x0)},${g - west.t.y} up`}); with PIT_DIG off he stays in it (${off.out ? 'GOT OUT' : 'in it'}); in stone he stays in it (${stone.out ? 'GOT OUT' : 'in it'})`);
    fresh();
  }
}
fresh();
pwApp.setPaused(false);
return { checks, shots: shots.length };
