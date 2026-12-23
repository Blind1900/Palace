// Rounds and vehicle combat (N77; run with --page=pixel-world.html --params=det=1&seed=N): rounds
// fly under gravity and the air's drag, cell by cell, and strike by hardness - a rifle bullet chips
// concrete and digs into soil but stops in steel, glances off a hard face struck at a slant, splashes
// into water and soon sinks, goes through a pane of glass; a tank's dart bores deep through earth,
// less through concrete, not at all into bedrock; a high-explosive shell bursts where it strikes. A
// tank lays its gun by fire control, fires (recoil, report), and what it hits takes it by its own
// pixels: a dart off a tank's armour, a second destroys it - its turret thrown, its wreck falling and
// coming to rest as wreck, part of the ground, in its own burnt colours, burning and smoking; a missile off a jet steers
// for a tank driving away and kills it; a blast hurts a tank by how near and hard it is, a heavy
// one close throws it; rifle fire only sparks off armour. The courses are laid on stone in the
// wilds, cleared above.
const { world, layout } = pwApp;
const { M } = PW;
// (the game's scale - PW.SCALE: lengths in cells are today's over k, areas over k squared; k = 1 as before)
const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
// (the approved tiers, 12-22: a timing budget is told as INFO PERF and judged in the quiet perf run, not the gate)
const perf = (ok, text, budget) => checks.push(`INFO PERF pw-shots ${text} (budget ${budget}) ${ok ? 'ok' : 'OVER'}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 6; t += 1) await sleep(60); shots.push(await shot(name)); };
const load = (src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = () => reject(new Error(`${src} did not load`)); document.head.appendChild(s); });
if (!PW.tanks) await load('scripts/pw/pw-tank.js');
if (!PW.shots) await load('scripts/pw/pw-shots.js');
pwApp.setPaused(true);
const T = PW.tanks, S = PW.shots, DT = 1 / 60;
// (a tank's own body - smaller at the game's scale (PW.SCALE.unit) and at its real size (the user's,
// 2026-12-06) - PW.tanks' KX of its design's cells a cell along it, KY up it: bx along, bc up; an area of
// it over KX x KY)
const KX = T.KX || K, KY = T.KY || K, bx = (n) => n / KX, bc = (n) => n / KY, bci = (n) => Math.max(1, Math.round(n / KY)), AREA = KX * KY;
S.addTarget(T.target);
const fill = (a, b, c, d, m) => { for (let y = b; y <= d; y += 1) for (let x = a; x <= c; x += 1) { PW.set(world, x, y, m, { quiet: true }); PW.setLayer(world, 'deco', x, y, 0); PW.setLayer(world, 'back', x, y, 0); PW.setOwner(world, x, y, 0); } };
const idAt = (x, y) => PW.get(world, x, y) & 63;
const used = [];
let relaid = 0;
function site(len) {
  // (len in today's cells, at the game's scale)
  len = sci(len);
  // (at the rescale the wilds are shorter in metres - at ?scale=2 a third of today's - and the flat
  // stretches run out before the last courses: then one less flat, its dips filled with the stone laid under it)
  for (const rough of K === 1 ? [sc(60)] : [sc(60), sc(160)])
  for (const zone of layout.wilds) for (let x = Math.round(zone.x0 + sc(60)); x + len < zone.x1 - sc(60); x += sci(40)) {
    if (used.some(([a, b]) => x < b + sc(60) && x + len > a - sc(60))) continue;
    const tops = Array.from({ length: len + 1 }, (_, d) => world.groundTop[x + d]);
    const g = Math.min(...tops);
    if (Math.max(...tops) - g > rough) continue;
    used.push([x, x + len, g]);
    fill(x, g - sci(200), x + len, g - 1, M.AIR);
    // (firm: a block of stone 40 deep under the whole of it - no lake under a crust, no cave)
    for (let xx = x; xx <= x + len; xx += 1) for (let y = g; y <= tops[xx - x] + 3 || y <= g + sci(40); y += 1) PW.set(world, xx, y, M.STONE, { quiet: true });
    return { x0: x, g };
  }
  // (none left even so: a stretch long enough of one done with, laid afresh - cleared above, stone 40
  // deep under it, nothing owned, no tunnel and no plant on it - the one used longest ago first. Never
  // at k = 1, where the wilds have room)
  for (let n = 0; n < used.length; n += 1) {
    const i = (relaid + n) % used.length, [x, x1, g] = used[i];
    if (x1 - x < len) continue;
    relaid = i + 1;
    fill(x, g - sci(200), x + len, g - 1, M.AIR);
    for (let xx = x; xx <= x + len; xx += 1) for (let y = g; y <= g + sci(40); y += 1) { PW.set(world, xx, y, M.STONE, { quiet: true }); PW.setOwner(world, xx, y, 0); }
    for (let xx = x; xx <= x + len; xx += 1) for (let y = g - sci(200); y <= g + sci(40); y += 1) PW.setFlag(world, xx, y, PW.FLAG.TUNNEL | PW.FLAG.FLORA | PW.FLAG.WOOD | PW.FLAG.CHARRED, false);
    const gone = (r) => { const ax = r.anchorX ?? r.x; return ax >= x - sci(3) && ax <= x + len + sci(3); };
    if (world.flora && world.flora.some(gone)) { world.flora = world.flora.filter((r) => !gone(r)); world.floraIndex = null; }
    PW.rebuildGroundTop(world);
    return { x0: x, g };
  }
  return null;
}
// (the rounds flown out: stepped until none is left, at most `secs`)
const fly = (secs = 3) => { for (let k = 0; k < secs / DT && world.shots && world.shots.length; k += 1) S.step(world, DT); };
const run = (secs) => { for (let k = 0; k < Math.round(secs / DT); k += 1) T.step(world, DT); };
const count = (x0, y0, x1, y1, test) => { let n = 0; for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) if (test(x, y)) n += 1; return n; };
const st0 = () => ({ ...S.stats });
const diff = (a) => { const o = {}; for (const k in S.stats) o[k] = S.stats[k] - (a[k] || 0); return o; };

// 1. A rifle bullet, by the hardness of what it strikes: it chips a concrete wall but never gets
// through it, digs a little into a soil bank, and stops dead on a steel plate.
{
  const C = site(400);
  if (!C) check(false, 'a stretch of the wilds for the range');
  else {
    const { x0, g } = C;
    // (at x0 + 200: a concrete wall 12 thick and 20 high, its top 60 up; a soil bank 30 deep and 16
    // high, 36 up; a steel plate 3 thick and 12 high, 16 up - today's cells, at the game's scale)
    const w0 = x0 + sci(200), cw = sci(12), c0 = g - sci(60), c1 = c0 + sci(20) - 1;
    const sw = sci(30), s0 = g - sci(36), s1 = s0 + sci(16) - 1, pw = sci(3), p0 = g - sci(16), p1 = p0 + sci(12) - 1;
    fill(w0, c0, w0 + cw - 1, c1, M.CONCRETE);
    fill(w0, s0, w0 + sw - 1, s1, M.SOIL);
    fill(w0, p0, w0 + pw - 1, p1, M.STEEL);
    const before = st0();
    const lanes = [[g - sci(50), 'concrete'], [g - sci(28), 'soil'], [g - sci(10), 'steel']];
    // (a burst of 40 at a lane; the rounds fired at the wall kept)
    const atWall = [];
    const burst = (y, what) => { for (let k = 0; k < 40; k += 1) { const s = S.fire(world, { kind: 'bullet', x: x0 + sci(40), y: y + sc((k % 5) * 2 - 4), dx: 1, dy: 0 }); if (what === 'concrete') atWall.push(s); } };
    for (const [y, what] of lanes) burst(y, what);
    fly(2);
    const d = diff(before);
    const holes = () => count(w0, c0, w0 + cw - 1, c1, (x, y) => idAt(x, y) === M.AIR);
    let conc = holes();
    let deepest = 0;
    for (let y = s0; y <= s1; y += 1) { let d = 0; while (d < sw && idAt(w0 + d, y) === M.AIR) d += 1; deepest = Math.max(deepest, d); }
    const steel = count(w0, p0, w0 + pw - 1, p1, (x, y) => idAt(x, y) !== M.STEEL);
    // (at the game's scale a round chips out a cell k^2 times today's area one time in k^2 - PW.shots'
    // CHIP - and today's 40 rounds chip out some 0.8 of one: the wall is fired on 40 at a time, up to
    // 40 k^2, till its first cell is knocked out - it takes more than the 40, concrete resists - and
    // none of all those rounds gets through it. Today's 40 are all, as they were)
    let fired = 40, took = conc > 0 ? 40 : 0;
    if (K > 1) while (!conc && fired < 40 * K * K) { burst(lanes[0][0], 'concrete'); fly(2); fired += 40; conc = holes(); if (conc) took = fired; }
    // (rows of the wall gone right through; the rounds fired at it that ended past it)
    const through = count(w0, c0, w0, c1, (x, y) => count(x, y, x + cw - 1, y, (a, b) => idAt(a, b) === M.AIR) === cw);
    const past = atWall.filter((s) => s.x >= w0 + cw).length;
    // (cells knocked out of the wall: an area's, over k squared)
    check(d.fired === 120 && conc > 0 && conc < 120 / (K * K) && through === 0 && (K === 1 || past === 0) && deepest >= sc(2) && deepest < sc(20) && steel === 0 && d.struck >= 100,
      `a rifle bullet strikes by hardness: ${d.fired} fired, ${d.struck} struck - a concrete wall chipped (${conc} cells knocked out, ${through} rows through its ${cw}${K > 1 ? `; ${took ? `its first within ${took} rounds` : `none in ${fired} rounds`}, ${past} of the ${atWall.length} through it` : ''}), a soil bank dug into (${deepest} cells at the deepest), a steel plate untouched (${steel} cells gone); ${d.broke} cells broken out in all`);

    // 2. A dart bores: deep through earth, less through concrete, not at all into bedrock.
    // (blocks 91 long and 11 high at x0 + 240, their tops 60, 40 and 20 up; a lane through the middle of each)
    const b0 = x0 + sci(240), bw = sci(91), bh = sci(11);
    fill(b0, g - sci(60), b0 + bw - 1, g - sci(60) + bh - 1, M.SOIL);
    fill(b0, g - sci(40), b0 + bw - 1, g - sci(40) + bh - 1, M.CONCRETE);
    fill(b0, g - sci(20), b0 + bw - 1, g - sci(20) + bh - 1, M.BEDROCK);
    const depth = (y) => { let d = 0; while (d < bw && idAt(b0 + d, y) === M.AIR) d += 1; return d; };
    for (const y of [g - sci(55), g - sci(35), g - sci(15)]) S.fire(world, { kind: 'ap', x: x0 + sci(215), y, dx: 1, dy: 0 });
    // (the wall and bank in front of it are in the way for the lower lanes: cleared first)
    fill(w0, g - sci(60), b0 - 1, g - sci(5), M.AIR);
    fly(2);
    const [ds, dc, db] = [depth(g - sci(55)), depth(g - sci(35)), depth(g - sci(15))];
    check(ds >= sc(25) && dc >= sc(8) && dc < ds && db === 0,
      `an armour-piercing dart bores by hardness: ${ds} cells into soil, ${dc} into concrete, ${db} into bedrock`);
  }
}

// 3. A bullet glances off a steel plate struck at a slant, flies on into water - a splash - and
// soon sinks there; one through a pane of glass shatters it and goes on.
{
  const C = site(400);
  if (!C) check(false, 'a stretch of the wilds for the glance and the pool');
  else {
    const { x0, g } = C;
    fill(x0 + sci(60), g - sci(3), x0 + sci(200), g - 1, M.STEEL);
    const before = st0();
    const b = S.fire(world, { kind: 'bullet', x: x0 + sc(40), y: g - sc(14), dx: 1, dy: 0.18 });
    fly(1.5);
    const g1 = diff(before), past = b.x > x0 + sc(130);
    fill(x0 + sci(250), g - sci(40), x0 + sci(330), g - 1, M.WATER);
    const before2 = st0();
    const w = S.fire(world, { kind: 'bullet', x: x0 + sc(230), y: g - sc(70), dx: 1, dy: 1 });
    fly(1.5);
    const g2 = diff(before2), sankAt = w.y - (g - sci(40));
    const pane = x0 + sci(360);
    fill(pane, g - sci(30), pane, g - sci(10), M.GLASS);
    const before3 = st0();
    const p = S.fire(world, { kind: 'bullet', x: x0 + sc(340), y: g - sc(20), dx: 1, dy: 0 });
    fly(0.2);
    const g3 = diff(before3);
    check(g1.glanced >= 1 && past && g2.splashed === 1 && g2.sank === 1 && sankAt > 0 && sankAt < sc(30) && g3.glass >= 1 && (p.x > pane + 1 || p.done && p.x > pane + 1),
      `a bullet glances off steel struck at a slant (${g1.glanced} glance, on to ${(b.x - x0).toFixed(0)}); into water it splashes (${g2.splashed}) and sinks ${sankAt.toFixed(0)} cells down; through a pane of glass it goes on (${g3.glass} pane shattered, on to ${(p.x - x0).toFixed(0)})`);
  }
}

// 4. A high-explosive shell bursts where it strikes: the world's own blast, a crater.
{
  const C = site(300);
  if (!C) check(false, 'a stretch of the wilds for the shell');
  else {
    const { x0, g } = C;
    fill(x0 + sci(200), g - sci(30), x0 + sci(260), g - 1, M.SOIL);
    const before = st0();
    S.fire(world, { kind: 'he', x: x0 + sc(30), y: g - sc(15), dx: 1, dy: 0 });
    fly(1);
    const gone = count(x0 + sci(196), g - sci(30), x0 + sci(230), g - 1, (x, y) => idAt(x, y) !== M.SOIL);
    const d = diff(before);
    // (a crater's cells: an area's, over k squared)
    check(d.burst === 1 && gone > 60 / (K * K),`a high-explosive shell bursts where it strikes (${d.burst} burst): a crater of ${gone} cells in the bank`);
  }
}

// 5. The tank duel: a tank lays its gun on another by its fire control and fires - recoil, the
// report - its dart takes 60 of the other's armour (a scar where it struck, a hole bitten out of
// it there and its edges chipped away, the other smoking and slowed); the second destroys it: it
// goes up in a burst of flame and smoke with no blast - the ground round it whole, the tank beside
// it unhurt, only its heat - its turret thrown off, and its wreck falls and comes to rest as wreck,
// burnt black, burning, its smoke hanging over it.
let duel = null;
{
  const C = site(700);
  if (!C) check(false, 'a stretch of the wilds for the duel');
  else {
    const { x0, g } = C;
    world.tanks = [];
    const a = T.create(world, { style: 'modern', side: 'left', x: x0 + sci(100), y: g, facing: 1, ammo: 'ap' });
    const b = T.create(world, { style: 'gothic', side: 'right', x: x0 + sci(520), y: g, facing: -1 });
    // (and one of its side's beside it, past it: out of the line of fire, in reach of a blast)
    const c = T.create(world, { style: 'asian', side: 'right', x: x0 + sci(655), y: g, facing: -1 });
    // (laid on the middle of its hull)
    T.aimAt(a, b.x, b.y - sc(20));
    run(1.5);
    // (its report - flash and smoke - effects, in their own pool: both pools counted)
    const inFlight = () => pwApp.particles.count + (pwApp.particles.effects || 0);
    const v0 = a.v, before = st0(), frags0 = world.fragments ? world.fragments.list.length : 0, p0 = inFlight();
    const r1 = T.fire(world, a);
    const kicked = a.v < v0 && a.recoil > 0 && a.reload > 0, report = inFlight() - p0;
    run(0.4);
    const hp1 = b.hp, scars = b.scars.length, smoking = b.hp < 60;
    const holes = b.holes ? b.holes.hull.reduce((n, v) => n + v, 0) + b.holes.turret.reduce((n, v) => n + v, 0) : 0;
    await view('tank-chipped', b.x, b.y - sc(20), 8);
    const early = T.fire(world, a);   // (still loading: no round)
    // (its second laid on the hull under the other's gun - turned on it, its barrel lay across the first's line on the side-bunkers-off
    // world, s3: the dart struck the gun, a quarter of its damage)
    T.aimAt(a, b.x, b.y - sc(10));
    run(3.2);
    // (the ground round it, as it is before it goes up)
    const ground = () => count(Math.round(b.x) - sci(90), Math.round(b.y) - sci(4), Math.round(b.x) + sci(90), Math.round(b.y) + sci(30), (x, y) => PW.mat.terrain[idAt(x, y)] && idAt(x, y) !== M.WRECK);
    const ground0 = ground();
    // (the flames let fly as it goes up)
    const P = pwApp.particles, spawn0 = P.spawn;
    let fire0 = 0;
    P.spawn = function (...s) { if (s[6] & PW.PARTICLE.FIRE) fire0 += 1; return spawn0.apply(this, s); };
    T.fire(world, a);
    let k = 0;
    while (!b.dead && k < 60) { run(DT); k += 1; }
    P.spawn = spawn0;
    const hot = PW.heatAt(world, Math.round(b.x), Math.round(b.y) - bci(24)), ground1 = ground(), cHp = c.hp;
    // (a third of a second on, the world running: its burst)
    pwApp.stepWorld(20);
    await view('tank-goes-up', b.x, b.y - sc(40), 6);
    const d = diff(before), frags = world.fragments ? world.fragments.list.length - frags0 : 0;
    duel = { x0, g, bx: b.x, by: b.y };
    // (the wreck comes to rest: the world run on)
    pwApp.stepWorld(60 * 8);
    let ruin = 0, sum = 0;
    for (let y = g - sci(90); y <= g + sci(2); y += 1) for (let x = b.x - sc(160); x <= b.x + sc(160); x += 1) {
      if (idAt(x, y) !== M.WRECK) continue;
      ruin += 1;
      const c = PW.getLayer(world, 'paint', x, y);
      sum += ((c & 255) + (c >>> 8 & 255) + (c >>> 16 & 255)) / 3;
    }
    const dark = ruin ? sum / ruin : 255, smoulders = (world.smoulders || []).filter((s) => Math.abs(s.x - duel.bx) < sc(40)).length;
    if (!ruin) console.log(`duel wreck: b at ${b.x.toFixed(0)},${b.y.toFixed(0)} g ${g}; wreck ruins ${(world.ruins || []).filter((r) => r.wreck).map((r) => `${r.x0}..${r.x1},${r.y0}..${r.y1}:${r.cells}`).join(' ')}; wreck pieces ${world.fragments.list.filter((p) => p.wreck).map((p) => `${p.mass.toFixed(0)}@${p.px.toFixed(0)},${p.py.toFixed(0)}`).join(' ')}`);
    // (cells of its plate chipped, cells of wreck: an area of its body's)
    check(r1 && kicked && report >= 20 && !early && hp1 === 40 && scars >= 1 && holes > 150 / AREA && b.chipped === 15 && smoking && b.dead && !world.tanks.includes(b) && d.units >= 2 && frags >= 2 && ruin > 1500 / AREA && dark < 90 && smoulders >= 1,
      `the tank duel: laid by its fire control, the dart fired (recoil ${kicked ? 'and reload' : 'MISSING'}, the report ${report} pixels of flash, smoke and dust; none fired while loading: ${!early}) takes 60 of the other's armour (${hp1} left, ${scars} scar, ${holes} cells of its plate chipped away - a hole where it struck and ${b.chipped} bites off its edges - smoking: ${smoking}); the second destroys it (${b.dead ? 'destroyed' : 'standing'}, ${d.units} hits) - turret and hull thrown as ${frags} pieces, at rest 8 s on - the world running - as ${ruin} cells of wreck, part of the ground, burnt black (mean ${dark.toFixed(0)}), ${smoulders} plume over it`);
    // (its flames: the pixels of a burning area, its body's)
    check(b.dead && ground1 === ground0 && cHp === 100 && fire0 > 120 / AREA && hot > 380,
      `it goes up in a burst of flame and smoke with no blast (${fire0} flames): the ground round it whole (${ground0 - ground1} cells of it gone), the tank beside it, ${(c.x - b.x).toFixed(0)} cells off, unhurt (${cHp}), and only its heat about it - ${hot.toFixed(0)} degrees a metre and a half over its hull, enough to set wood alight`);
    world.tanks.length = 0;
  }
}

// 6. A missile off a jet steers for a tank driving away and kills it; a rifle's fire only sparks
// off a tank's armour.
{
  const C = site(900);
  if (!C) check(false, 'a stretch of the wilds for the missile');
  else {
    const { x0, g } = C;
    world.tanks = [];
    const c = T.create(world, { style: 'asian', side: 'right', x: x0 + sci(500), y: g, facing: 1 });
    T.drive(c, 1);
    const before = st0();
    for (let k = 0; k < 30; k += 1) S.fire(world, { kind: 'bullet', x: x0 + sc(300), y: g - sc(16 + (k % 6)), dx: 1, dy: 0, spread: 0.01 });
    run(0.6);
    const sparked = diff(before), hpRifle = c.hp;
    const m = S.fire(world, { kind: 'missile', x: x0 + sc(100), y: g - sc(180), dx: 1, dy: 0.1, target: c, aimDy: bc(16), vx0: sc(300) });
    let k = 0;
    while (!c.dead && k < 60 * 6) { run(DT); k += 1; }
    check(sparked.units >= 20 && hpRifle === 100 && c.dead && m.done,
      `rifle fire only sparks off a tank's armour (${sparked.units} of 30 struck it, ${hpRifle} of its 100 left); a missile off a jet steers for a tank driving away and destroys it (${c.dead ? `in ${(k / 60).toFixed(1)} s` : `not: ${c.hp} left`})`);
    world.tanks.length = 0;
  }
}

// 7. A blast hurts a tank by how near it is and how hard; a heavy one close by throws it.
{
  const C = site(500);
  if (!C) check(false, 'a stretch of the wilds for the blasts');
  else {
    const { x0, g } = C;
    world.tanks = [];
    const near = T.create(world, { style: 'modern', side: 'left', x: x0 + sci(120), y: g, facing: 1 });
    const far = T.create(world, { style: 'modern', side: 'left', x: x0 + sci(380), y: g, facing: 1 });
    pwApp.explode(x0 + sci(250), g - sc(40), sc(10), 1);
    const hn = near.hp, hf = far.hp;
    const y0 = near.y;
    pwApp.explode(near.x + bx(64), near.y - bc(10), sc(14), 1.25);
    let top = near.y;
    for (let k = 0; k < 40; k += 1) { run(DT); top = Math.min(top, near.y); }
    // (a blast as near, with a wall of rock between - one it cannot break: its cover takes it)
    const nearHurt = 100 - near.hp;
    world.tanks.length = 0;
    const C2 = site(320);
    let walled = null;
    if (C2) {
      const w = T.create(world, { style: 'modern', side: 'left', x: C2.x0 + sci(120), y: C2.g, facing: 1 });
      // (the wall 4 thick, its face 6 short of the blast - two cells at the least: a blast this near
      // takes the face off it, and at the game's scale a cell is the whole of today's 4)
      const bAt = w.x + bx(70), r1 = Math.round(bAt) - Math.max(2, Math.round(bx(6))), r0 = r1 - Math.max(2, sci(4)) + 1;
      fill(r0, C2.g - sci(50), r1, C2.g - 1, M.BEDROCK);
      pwApp.explode(bAt, w.y - bc(10), sc(14), 1.25);
      walled = 100 - w.hp;
    }
    check(hn === 100 && hf === 100 && near.hp < 100 && !near.dead && y0 - top > sc(3) && walled !== null && walled < nearHurt * 0.5,
      `a blast hurts a tank by how near and hard it is (a blast ${sci(250) - sci(120)} cells off: ${100 - hn} and ${100 - hf}); a heavy one close by hurts it (${nearHurt.toFixed(0)}) and throws it (${(y0 - top).toFixed(0)} cells up); behind a wall of rock the like of it hurts it ${walled === null ? '- (no site)' : walled.toFixed(0)}`);
    world.tanks.length = 0;
  }
}

// 8. Fire control: a far mark, the round falling as it flies - the gun laid above the line to it,
// its dart passes within a few cells of it.
{
  const C = site(900);
  if (!C) check(false, 'a stretch of the wilds for the fire control');
  else {
    const { x0, g } = C;
    world.tanks = [];
    const t = T.create(world, { style: 'modern', side: 'left', x: x0 + sci(80), y: g, facing: 1, ammo: 'he' });
    const mark = { x: x0 + sci(860), y: g - sci(120) };
    T.aimAt(t, mark.x, mark.y);
    run(2);
    const s = T.fire(world, t);
    let miss = Infinity;
    for (let k = 0; k < 60 && s && !s.done; k += 1) {
      const px = s.x, py = s.y;
      S.step(world, DT);
      // (the nearest the path this tick came to the mark)
      const sx = s.x - px, sy = s.y - py, l2 = sx * sx + sy * sy, f = l2 ? Math.max(0, Math.min(1, ((mark.x - px) * sx + (mark.y - py) * sy) / l2)) : 0;
      miss = Math.min(miss, Math.hypot(px + sx * f - mark.x, py + sy * f - mark.y));
    }
    const line = Math.atan2(t.y - sc(30) - mark.y, mark.x - t.x);
    check(s && miss < sc(4) && t.elevation > line,
      `fire control lays the gun above the line to a far mark, for the round's fall (${(t.elevation * 57.3).toFixed(2)} deg against ${(line * 57.3).toFixed(2)} to it): it passes ${miss.toFixed(1)} cells from the mark ${sci(860) - sci(80)} cells off`);
    world.tanks.length = 0;
  }
}

// 9. What it costs: 300 rounds in flight a tick, and a round looked for against six tanks.
{
  const C = site(700);
  if (C) {
    const { x0, g } = C;
    world.tanks = [];
    for (let k = 0; k < 6; k += 1) T.create(world, { style: T.STYLES[k % 3], side: 'right', x: x0 + sc(150 + k * 90), y: g, facing: -1 });
    const best = (n, each, work) => { let min = Infinity; for (let b = 0; b < n; b += 1) { const t0 = performance.now(); for (let k = 0; k < each; k += 1) work(); min = Math.min(min, (performance.now() - t0) / each); } return min; };
    const volley = () => { world.shots = []; for (let k = 0; k < 300; k += 1) S.fire(world, { kind: 'bullet', x: x0 + sc(20), y: g - sc(200 - (k % 150)), dx: 1, dy: 0 }); };
    let ms = Infinity;
    for (let b = 0; b < 4; b += 1) { volley(); const t0 = performance.now(); S.step(world, DT); ms = Math.min(ms, performance.now() - t0); }
    const hitMs = best(4, 50, () => T.target.hit(world, { from: null }, x0 + sc(20), g - sc(16), x0 + sc(700), g - sc(16)));
    world.shots = [];
    perf(ms < 2 && hitMs < 0.5, `rounds cost little: 300 in flight ${ms.toFixed(2)} ms a tick; one looked for against six tanks ${hitMs.toFixed(3)} ms`, '2 ms tick, 0.5 ms hit');
    world.tanks.length = 0;
  }
}

// 10. The match's cover rule (N6's hook, PW.game.cover): a side's rounds pass its own buildings
// untouched - a wall of its own between it and the mark is no wall to it; the other side's rounds
// chip that wall as any. (The rule stood in for here: its own wall, a building id of 4321.)
{
  const C = site(400);
  if (!C) check(false, 'a stretch of the wilds for the cover rule');
  else {
    const { x0, g } = C;
    world.tanks = [];
    // (its own wall 12 thick and 40 high at x0 + 200, its top 60 up; a steel plate 3 thick at x0 + 300)
    const w0 = x0 + sci(200), w1 = w0 + sci(12) - 1, t0 = g - sci(60), t1 = t0 + sci(40) - 1, p0 = x0 + sci(300);
    fill(w0, t0, w1, t1, M.CONCRETE);
    for (let y = t0; y <= t1; y += 1) for (let x = w0; x <= w1; x += 1) PW.setOwner(world, x, y, 4321);
    fill(p0, t0, p0 + sci(3) - 1, t1, M.STEEL);
    const game = PW.game || (PW.game = {}), was = game.cover;
    const asked = [];
    game.cover = (shot, owner, x, y) => { asked.push(owner); return shot.side === 'left' && owner === 4321; };
    const holes = () => count(w0, t0, w1, t1, (x, y) => idAt(x, y) !== M.CONCRETE);
    const before = st0();
    for (let k = 0; k < 20; k += 1) S.fire(world, { kind: 'bullet', side: 'left', x: x0 + sc(40), y: g - sc(55 - k * 1.5), dx: 1, dy: 0 });
    fly(2);
    const own = diff(before), ownHoles = holes(), ownAsked = asked.length;
    const mid = st0();
    // (the other side's - k^2 times as many at the game's scale: a round chips out a cell k^2 times
    // the area one time in k^2 there, see PW.shots' bore, so as many cells chipped as today)
    for (let k = 0; k < 20 * K * K; k += 1) S.fire(world, { kind: 'bullet', side: 'right', x: x0 + sc(40), y: g - sc(55 - (k % 20) * 1.5), dx: 1, dy: 0 });
    fly(2);
    const other = diff(mid), otherHoles = holes();
    if (was) game.cover = was; else delete game.cover;
    check(ownHoles === 0 && own.covered >= 20 && own.struck >= 18 && ownAsked >= 20 && otherHoles > 0 && !other.covered && !asked.some((o) => o !== 4321),
      `a side's rounds pass its own wall untouched (${own.covered} cells passed, ${ownHoles} knocked out; ${own.struck} stopped on the steel past it); the other side's chip it (${otherHoles} cells knocked out); the rule asked only of the building's cells (${asked.length} asks)`);
    fill(w0, t0, p0 + sci(3) - 1, t1, M.AIR);
  }
}

// 11. Through trees and ornaments (N117, the user's: some rounds are stopped by trees and an enemy's
// deco, not all passing): rifle rounds fired level through a tree's trunk nearly all stop in it;
// through its crown, some do - not all, not none; through the ornaments of a building of the other
// side most stop, of its own side's none; a cannon round bursts on the trunk; a tank's dart and an
// HE shell fly on through the tree as before.
{
  const C = site(700);
  if (!C || !PW.flora) check(false, 'a stretch of the wilds for the trees');
  else {
    const { x0, g } = C;
    world.tanks = []; world.shots = [];
    // (the plants that stood here before the course was cleared leave their cells' flags: cleared
    // with them, or the new tree's leaves would lie on old wood)
    for (let y = g - sci(200); y < g; y += 1) for (let x = x0; x <= x0 + sci(700); x += 1) PW.setFlag(world, x, y, PW.FLAG.FLORA | PW.FLAG.WOOD | PW.FLAG.CHARRED, false);
    const r = PW.flora.plant(world, 'broadleaf', x0 + sci(300), { row: g, size: 110, seed: 4117 });
    fill(x0 + sci(660), g - sci(200), x0 + sci(670), g - 1, M.STEEL);
    const along = (y) => { let wood = 0, leaf = 0; for (let x = r.x; x < r.x + r.width; x += 1) { const f = PW.getFlags(world, x, y); if (!PW.getLayer(world, 'deco', x, y) || !(f & PW.FLAG.FLORA)) continue; if (f & PW.FLAG.WOOD) wood += 1; else leaf += 1; } return { wood, leaf }; };
    let trunkY = -1, crownY = -1, best = 0;
    for (let y = g - sci(4); y > g - sci(40); y -= 1) { const a = along(y); if (a.wood > best) { best = a.wood; trunkY = y; } }
    // (the crown's row with the most leaves on the line and little wood)
    let mostLeaves = 0;
    // (and little wood in the row under it: fired level from 240 off, a round has fallen some 8 cm by
    // the tree - over half a cell at ?scale=2, into that row - and its boughs there stopped them all)
    for (let y = r.y + sci(2); y < r.y + r.height * 0.6; y += 1) { const a = along(y), under = K === 1 ? 0 : along(y + 1).wood; if (a.wood + under <= sci(2) && a.leaf > mostLeaves) { mostLeaves = a.leaf; crownY = y; } }
    const crownLine = crownY > 0 ? along(crownY) : null;
    const past = r.x + r.width + sci(2);
    const stopsAt = {};
    const volley = (kind, y, side = 'left', n = 100) => {
      const list = [];
      for (let k = 0; k < n; k += 1) list.push(S.fire(world, { kind, side, x: x0 + sci(60), y: y + 0.5, dx: 1, dy: 0 }));
      fly(2);
      world.shots = [];
      const st = list.filter((s) => s.x < past);
      if (st.length) { const xs = st.map((s) => Math.round(s.x - r.x)).sort((a, b) => a - b); stopsAt[`${kind}@${y}`] = `${xs[0]}..${xs[xs.length - 1]} from the tree's left (${r.width} wide)`; }
      return st.length / n;
    };
    const trunk = trunkY > 0 ? volley('bullet', trunkY) : -1, crown = crownY > 0 ? volley('bullet', crownY) : -1;
    const b0 = S.stats.burst || 0;
    // (a cannon round: the first bursts on the trunk - and blows a hole in it the next may go through)
    const cannonStopped = trunkY > 0 ? volley('cannon', trunkY, 'left', 1) : -1, cannonBursts = (S.stats.burst || 0) - b0;
    const apThrough = trunkY > 0 ? 1 - volley('ap', trunkY, 'left', 6) : -1, heThrough = crownY > 0 ? 1 - volley('he', crownY, 'left', 6) : -1;
    // (ornaments over open air - a band 12 cells deep - of a building of the right's side, stood in
    // for by a record of its own)
    const id = world.buildings.length + 1;
    world.buildings.push({ id, faction: 'right', side: 'right', type: 'test-ornaments' });
    // (the band: 12 across at x0 + 480, 20 rows from 60 up)
    const o0 = x0 + sci(480), o1 = o0 + sci(12), d0 = g - sci(60), d1 = d0 + sci(20) - 1;
    for (let y = d0; y <= d1; y += 1) for (let x = o0; x < o1; x += 1) { PW.setFlag(world, x, y, PW.FLAG.FLORA | PW.FLAG.WOOD, false); PW.setLayer(world, 'deco', x, y, PW.abgr(150, 140, 120)); PW.setOwner(world, x, y, id); }
    let ownStop = '';
    const deco = (side) => {
      const list = [];
      for (let k = 0; k < 100; k += 1) list.push(S.fire(world, { kind: 'bullet', side, x: x0 + sci(400), y: d0 + 0.5 + (k % sci(20)), dx: 1, dy: 0 }));
      fly(2); world.shots = [];
      const stopped = list.filter((s) => s.x < o1 + 2);
      if (side === 'right' && stopped.length) { const s = stopped[0], cx = Math.floor(s.x + 1), cy = Math.floor(s.y); ownStop = ` - stopped at ${Math.round(s.x - x0)},${Math.round(g - s.y)} up, by cell ${idAt(cx, cy)} owner ${PW.getOwner(world, cx, cy)} deco ${PW.getLayer(world, 'deco', cx, cy) ? 1 : 0}`; }
      return stopped.length / 100;
    };
    const enemyDeco = deco('left'), ownDeco = deco('right');
    world.buildings.pop();
    for (let y = d0; y <= d1; y += 1) for (let x = o0; x < o1; x += 1) { PW.setLayer(world, 'deco', x, y, 0); PW.setOwner(world, x, y, 0); }
    await view('n117-tree-struck', x0 + sci(300), g - r.height / 2, 4);
    const pct = (v) => `${Math.round(v * 100)}%`;
    check(trunk >= 0.9 && crown >= 0.05 && crown <= 0.75 && enemyDeco >= 0.6 && ownDeco === 0 && cannonStopped === 1 && cannonBursts >= 1 && apThrough === 1 && heThrough === 1,
      `through a tree rifle rounds are stopped by its trunk (${pct(trunk)} of 100, ${best} cells of wood on the line) and some by its crown (${pct(crown)}, ${crownLine ? `${crownLine.leaf} leaves and ${crownLine.wood} of wood on the line` : 'no crown row'}); by an enemy building's ornaments most (${pct(enemyDeco)}), by its own side's none (${pct(ownDeco)}${ownStop}); a cannon round bursts on the trunk (${cannonStopped === 1 ? "it did" : "it went through"}), a tank's dart and an HE shell fly on through (${pct(apThrough)}, ${pct(heThrough)})${crown > 0.75 || trunk < 0.9 ? ` [stops: ${JSON.stringify(stopsAt)}]` : ''}`);
    // 11b. A standing tree may catch a missile or a rocket (the user's, 2026-12-02): rockets fired
    // level through its crown - some burst in it, not all, not none; a jungle tree (r.jungle, the
    // biomes') catches more. (Their bursts are let off harmless here, so the one tree stands for
    // every rocket: each its own roll.)
    {
      // (a tree of its own, fresh - the cannon round above may have felled the first: its cells and
      // the records of every plant that stood here cleared, the records' too - each would be a tree
      // a rocket rolls for - and the same broadleaf planted again)
      for (let y = g - sci(200); y < g; y += 1) for (let x = x0; x <= x0 + sci(650); x += 1) { PW.setFlag(world, x, y, PW.FLAG.FLORA | PW.FLAG.WOOD | PW.FLAG.CHARRED, false); PW.setLayer(world, 'deco', x, y, 0); }
      for (let q = world.flora.length - 1; q >= 0; q -= 1) { const o = world.flora[q]; if (o.x < x0 + sci(700) && o.x + o.width > x0) world.flora.splice(q, 1); }
      world.floraIndex = null;
      const t2 = PW.flora.plant(world, 'broadleaf', x0 + sci(300), { row: g, size: 110, seed: 4117 });
      const leavesAt = (y) => { let leaf = 0, wood = 0; for (let x = t2.x; x < t2.x + t2.width; x += 1) { const f = PW.getFlags(world, x, y); if (!PW.getLayer(world, 'deco', x, y) || !(f & PW.FLAG.FLORA)) continue; if (f & PW.FLAG.WOOD) wood += 1; else leaf += 1; } return { leaf, wood }; };
      let row = -1, most = 0;
      for (let y = t2.y + sci(2); y < t2.y + t2.height * 0.6; y += 1) { const a = leavesAt(y); if (a.wood <= sci(2) && a.leaf > most) { most = a.leaf; row = y; } }
      if (row > 0) {
        const explodeWas = PW.explode;
        PW.explode = () => null;
        // (those that burst in this tree's box - flown a moment, as far as just past it: trees further
        // on, beyond the course, are not this one)
        // (ROLLS of them, each side: the rolls are hashed on the round's number, so a world that fires a
        // few more shots before shifts every one - over 100 the share swung some 7 points either way, and
        // a jungle tree read 14 over the 44 of a plain one, the 0.3 and 0.6 odds a 24 apart: seed 11 at
        // ?scale=2 on the relocated world. 400 halve the swing; the limits as they were)
        const ROLLS = 400;
        const caught = (n = ROLLS) => {
          const list = [];
          // (each as one come from far off, its fuze armed - see pw-shots' ARMED: fired here, a few
          // hundred cells short of the crown, it would fly through unarmed)
          for (let k = 0; k < n; k += 1) { const s = S.fire(world, { kind: 'rocket', side: 'left', x: x0 + sci(60), y: row + 0.5, dx: 1, dy: 0 }); if (s) s.run = 1e9; list.push(s); }
          fly(0.35); world.shots = [];
          return list.filter((s) => s && s.done && s.x >= t2.x - sci(2) && s.x <= t2.x + t2.width + sci(2)).length / n;
        };
        const plain = caught();
        t2.jungle = true;
        const jungle = caught();
        t2.jungle = false;
        PW.explode = explodeWas;
        check(plain >= 0.1 && plain <= 0.5 && jungle >= plain + 0.15,
          `a standing tree catches some of the rockets fired through its crown (${pct(plain)} of ${ROLLS} burst in it, not all, not none); a jungle tree catches more (${pct(jungle)})`);
      } else check(false, 'a crown row for the rockets');
    }
    fill(x0 + sci(660), g - sci(200), x0 + sci(670), g - 1, M.AIR);
  }
}

// 12. The user's enemy cores (2026-11-29; WGM's PW.cores - vaultAt, exposedAt, open, the 24% breach):
// rounds down through a building's floor into a sealed core's vault each chip their share of its
// foundation, and the fourth opens the core; a round into the opened core destroys it, its death blast
// following; a grenade going off at a sealed vault's grating opens it at once, an autocannon round's
// burst there does not. (With PW.ONE_CORE a core is as tough as its group: 4 x group rounds, group
// grenades.) (The world stepped whole: the breach and the death are looked for every 30 ticks.)
if (PW.cores && PW.cores.vaultAt) {
  const sealed = [];
  for (const b of world.buildings || []) {
    if (!b || !b.cores || !b.body || b.ruined || b.underConstruction) continue;
    // (one with room over its grating for the rounds fired down: open from the floor up, either side of its middle and over it -
    // in the grid the building stands in: THREE LAYERS, its cells behind the street, PW.gridOf)
    const G = PW.gridOf ? PW.gridOf(world, b) : world;
    const clear = (core) => [-1, 0, 1].every((d) => { const x = Math.floor(core.x + 0.5 + d * sc(4)); for (let y = core.vault.lid - sci(10); y < core.vault.lid; y += 1) if (!PW.mat.open[PW.get(G, x, y) & PW.ID_MASK]) return false; return true; });
    for (const core of b.cores) if (core.vault && !core.orb && !core.breach && !core.lost && !core.dead && !core.standing && clear(core)) sealed.push({ b, core });
  }
  const tick = (n) => { for (let t = 0; t < n; t += 1) pwApp.stepWorld(1); };
  // (fired down by a man inside the building - s.inside: the round flies on its cells, the floor and
  // the vault's grating under him solid; fired from in front of it in the street it would pass the
  // building it is fired in front of, s.pass)
  const down = (b, x, y) => { const s = S.fire(world, { kind: 'bullet', x, y, dx: 0, dy: 1, inside: b.id }); for (let t = 0; t < 120 && !s.done; t += 1) pwApp.stepWorld(1); return s; };
  const coreLeft = (b, core) => { const G = PW.gridOf ? PW.gridOf(world, b) : world; let n = 0; for (let dy = -sci(8); dy <= sci(8); dy += 1) for (let dx = -sci(8); dx <= sci(8); dx += 1) if ((PW.get(G, core.x + dx, core.y + dy) & PW.ID_MASK) === M.CORE) n += 1; return n; };
  if (sealed.length < 3) check(false, `three standing buildings with sealed cores (${sealed.length})`);
  else {
    // (one core as tough as its group - PW.ONE_CORE, core.group = WGM's N(L): 4 x group rounds open it,
    // a group's share each; a core of no group, 4)
    const { b, core } = sealed[0], v = core.vault, cells = PW.cores.vaultCells(b, core), losses = [], group = core.group || 1, R = 4 * group;
    for (let r = 0; r < R; r += 1) {
      down(b, core.x + 0.5 + (r % 2 ? 1 : -1) * sc(4), v.lid - sci(10));
      losses.push(PW.cores.vaultLoss(PW.gridOf ? PW.gridOf(world, b) : world, b, core));
    }
    tick(40);
    const opened = !!core.breach, exposed = PW.cores.exposedAt(PW.gridOf ? PW.gridOf(world, b) : world, core.x, core.y);
    check(cells > 0 && losses[R - 2] < PW.cores.BREACH && losses[R - 1] >= PW.cores.BREACH && opened && exposed,
      `rounds into a sealed core's vault chip its foundation, a share each - ${losses.map((l) => `${(l * 100).toFixed(0)}%`).join(', ')} of ${cells} cells - and round ${R} (4 x its group, ${group}) opens the core (opened ${opened}, exposed ${exposed})`);
    // (what lies over it in its vault - the plate its ball rests under - chipped through first, a round at a time)
    const hit0 = S.stats.coresHit;
    let rounds = 0;
    for (; rounds < 6 && S.stats.coresHit === hit0; rounds += 1) down(b, core.x + 0.5, v.lid - sci(10));
    tick(40);
    const left = coreLeft(b, core);
    check(S.stats.coresHit > hit0 && left === 0 && core.dead,
      `a round into the opened core destroys it, all of it, its death blast following (${rounds} rounds down its column to reach it, ${left} core cells left, dead ${!!core.dead})`);
    const g = sealed.find((p) => p.b !== b && !p.core.breach), c = sealed.find((p) => p.b !== b && p !== g && !p.core.breach);
    if (!g || !c) check(false, 'two more sealed cores, in other buildings');
    else {
      PW.explode(world, world.particles, { x: c.core.x + 0.5, y: c.core.vault.lid - 1, radius: sc(3.5), power: 0.45 });
      // (a grenade an opening: a core of a group, as many as its group - the last opens it, none before)
      const gg = g.core.group || 1;
      let soon = false;
      for (let n = 1; n <= gg; n += 1) {
        PW.explode(world, world.particles, { x: g.core.x + 0.5, y: g.core.vault.lid - 1, radius: sc(10), power: 0.8 });
        if (n < gg && g.core.breach) soon = true;
      }
      check(!!g.core.breach && !soon && !c.core.breach,
        `a grenade going off at a sealed core's grating opens it - a core of a group of ${gg}, the ${gg === 1 ? 'first' : `${gg}th`}, none before (opened ${!!g.core.breach}, sooner ${soon}); an autocannon round's burst there does not (${!!c.core.breach})`);
    }
  }
}

// (looks: a tank firing, the wreck of the duel burning, a missile's trail)
{
  const C = site(600);
  if (C) {
    const { x0, g } = C;
    world.tanks = [];
    const a = T.create(world, { style: 'modern', side: 'left', x: x0 + sci(120), y: g, facing: 1, ammo: 'he' });
    T.aimAt(a, x0 + sci(560), g - sc(60));
    run(1.5);
    T.fire(world, a);
    for (let k = 0; k < 3; k += 1) { T.step(world, DT); pwApp.particles.step(DT); }
    await view('shots-tank-fires', a.x + sc(120), a.y - sc(30), 7);
    S.fire(world, { kind: 'missile', x: x0 + sc(100), y: g - sc(190), dx: 1, dy: 0.15, target: { x: x0 + sci(520), y: g }, vx0: sc(200) });
    for (let k = 0; k < 40; k += 1) { T.step(world, DT); pwApp.particles.step(DT); }
    await view('shots-missile', x0 + sc(300), g - sc(140), 5);
    world.tanks.length = 0;
    world.shots = [];
  }
  if (duel) await view('shots-wreck', duel.bx, duel.by - sc(20), 7);
}
pwApp.setPaused(false);
return { checks, shots: shots.length };
