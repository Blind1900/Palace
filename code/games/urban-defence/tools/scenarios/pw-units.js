// Units (N5, N7; run with --page=pw-unit-lab.html --ready="window.pwLab && pwLab.ready" --params=det=1&go=0&seed=N):
// the item bar; a drill picked up; drilling - fast through soil, slow through stone, stopped by ore;
// a shaft with its ladder, climbed back out; a bore that reaches the open and its side's tunnels
// taken into them; a man in a secret bore seen only close to; a guard holding its post, and a man
// crouched creeping past it unseen; a turret's arc, and a turret put out of action a while; orders
// to a trooper, a tank and a mech (over a cliff); a trooper at work at a panel; a skirmish in the
// tunnels; a lake not crossed (N124) and a man in it swimming out; a man sent quietly past a guard;
// and what the sentries cost.
const L = pwLab, { world } = L, U = PW.troops, N = PW.units;
// (the game's scale - PW.SCALE: lengths and speeds in cells over k, the lab's course with them; k = 1
// as before)
const sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { L.focus(x, y, zoomIndex); for (let t = 0; t < 6; t += 1) await sleep(80); shots.push(await shot(name)); };
L.setPaused(true);
L.digAll();
const M = L.marks, run = (secs, each) => { for (let k = 0; k < Math.round(secs * 60); k += 1) { L.stepWorld(1); if (each && each(k) === false) break; } };
run(2);
const kill = (...ts) => { for (const t of ts) { t.hp = 0; t.dead = true; t.deadFor = 99; } };
const id = (x, y) => PW.get(world, x, y) & PW.ID_MASK;

// 1. The item bar: its rifle, its grenades, no drill; 1 2 3 take one in hand, F uses it.
{
  const t = U.create(world, { x: M.room.x + 0.5, y: M.room.y, side: 'left' });
  run(0.2);
  const k = (code) => { U.hold(t); U.key({ code, repeat: false }); };
  const noDrill = !U.select(t, 'drill');
  k('Digit2'); const g0 = t.grenades; t.aim = { x: t.x + sc(80), y: t.y - sc(10) }; k('KeyF');
  const threw = g0 - t.grenades;
  k('Digit1'); const m0 = t.mag; k('KeyF');
  run(4);
  const bar = U.items(t).map((i) => `${i.slot} ${i.count}`).join(', ');
  check(noDrill && threw === 1 && t.mag === m0 - 1 && t.slot === 'rifle',
    `the item bar: ${bar}; no drill to take in hand (${noDrill}); 2 then F throws a grenade (${threw}), 1 then F fires a round (${m0} -> ${t.mag})`);
  U.hold(null); kill(t);
}

// 2. A drill lying in a tunnel: a trooper walking over it picks it up.
{
  const DR = PW.pickups.DRILL, x = M.cover.x - sci(60), floor = M.cover.y, top = floor - DR.length + 1, cells = [];
  for (let r = 0; r < DR.length; r += 1) for (let c = 0; c < DR[0].length; c += 1) if (DR[r][c] !== '.') { PW.setLayer(world, 'deco', x + c, top + r, PW.abgr(222, 168, 38)); cells.push((top + r) * world.width + x + c); }
  const p = { kind: 'drill', x, y: top, w: DR[0].length, h: DR.length, facing: 1, cells };
  (world.pickups || (world.pickups = [])).push(p);
  const t = U.create(world, { x: x - sci(40) - 0.5, y: floor, side: 'left' });
  U.goTo(world, t, x + sci(40), floor);
  run(6);
  check(t.drill === 1 && !world.pickups.includes(p) && !PW.getLayer(world, 'deco', x + 4, floor - 1),
    `a trooper walking over a drill lying in a tunnel picks it up (has a drill: ${!!t.drill}; the drill gone from the floor: ${!world.pickups.includes(p)})`);
  kill(t);
}

// 3. Drilling: along through soil (under the right plain) and through stone (under the hill), the
// stone the slower; ore stops it.
const rate = (t, way, secs) => {
  const x0 = t.x, y0 = t.y;
  U.drill(world, t, way);
  run(secs);
  U.stopDrill(t);
  return Math.max(Math.abs(t.x - x0), Math.abs(t.y - y0)) / secs;
};
// (a pocket cut in the ground - 25 across, 30 high, floor at row `floor` - a miner put in it)
const pocket = (x, floor) => {
  for (let y = floor - sci(30) + 1; y <= floor; y += 1) for (let xx = x - sci(12); xx <= x + sci(12); xx += 1) PW.set(world, xx, y, PW.M.AIR, { quiet: true });
  return U.create(world, { x: x + 0.5, y: floor, side: 'left', unit: 'miner' });
};
{
  // (soil: under the right plain; stone: deep under it; ore: a vein across the way, in soil)
  const m = pocket(sci(4600), sci(990)), s = pocket(sci(5200), sci(1330)), o = pocket(sci(5700), sci(990));
  for (let y = sci(950); y <= sci(990); y += 1) for (let x = sci(5720); x <= sci(5724); x += 1) PW.set(world, x, y, PW.M.ORE, { quiet: true });
  run(0.5);
  const soil = rate(m, [1, 0], 3);
  await view('drill-soil', m.x - sc(30), m.y - sc(14), 5);
  const stone = rate(s, [1, 0], 4);
  U.drill(world, o, [1, 0]);
  run(3);
  check(soil > sc(14) && soil < sc(30) && stone > sc(2.5) && stone < sc(7) && !o.drilling && o.drillStopped === 'hard',
    `drilling along: ${soil.toFixed(1)} cells/s through soil (about 1.5 m/s), ${stone.toFixed(1)} through stone (0.3 m/s); a seam of ore stops it (${o.drillStopped || 'still drilling'})`);
  kill(m, s, o);
}

// 4. A shaft: drilled straight down from the plain, its ladder fixed in it as it goes; the trooper
// climbs back out by it.
{
  const px = sci(4900), gy = world.groundTop[px] - 1;
  const t = U.create(world, { x: px + 0.5, y: gy, side: 'left', unit: 'miner' });
  run(0.3);
  const yStart = t.y;
  U.drill(world, t, [0, 1]);
  run(4);
  const why = `${t.drillStopped || (t.drilling ? 'drilling' : 'stopped')}, from ${yStart} (ground ${gy}), dead ${t.dead}`;
  U.stopDrill(t);
  const deep = t.y - gy, ladder = (PW.getFlags(world, px, gy + deep - sci(4)) & PW.FLAG.LADDER) !== 0;
  await view('drill-shaft', px, gy + deep / 2, 4);
  U.goTo(world, t, px + sci(40), gy);
  run(12);
  // (out: on the ground where it stands, off the shaft's mouth - at the scale a cell or two of the
  // spoil thrown up round the mouth may lie under it there)
  const out = Math.floor(t.x), onGround = world.groundTop[out] - 1;
  check(deep > sc(40) && ladder && Math.abs(t.y - gy) < sc(4) + (sc(4) < 4 ? 1 : 0) && Math.abs(t.y - onGround) <= 1 && !t.dead,
    `a shaft drilled straight down ${deep} cells with its ladder fixed in it (${ladder}); the trooper climbs back out by it (${t.y - gy} cells from the surface at the shaft, ${t.y - onGround} from the ground under it at ${out}) [${why}]`);
  kill(t);
}

// 5. A bore from the lab's own tunnels up through the cliff to the open: taken into its side's
// tunnels, lined like the rest - no secret now. One drilled out of the open plain, meeting no
// tunnel, stays a secret.
{
  const ax = sci(4062), t = U.create(world, { x: ax + 0.5, y: M.exit.y, side: 'left', unit: 'miner' });
  run(0.3);
  const joined0 = U.stats.boresJoined || 0;
  U.drill(world, t, [0, -1]);
  run(30, () => !t.drilling ? false : undefined);
  const joined = (U.stats.boresJoined || 0) - joined0;
  // (a cell of the shaft over the tunnel's roof, under the ground it broke out through - the cliff
  // beside it, in the shaft's width, it drills on through)
  const cell = { x: ax, y: M.exit.y - sci(40) }, net = PW.tunnels.netAt(world, cell.x, cell.y), secret = (PW.getFlags(world, cell.x, cell.y) & PW.FLAG.BORE) !== 0;
  run(10);
  await view('bore-joined', ax, M.exit.y - sc(60), 4);
  const plain = (world.bores || []).filter((b) => !b.joined && b.cells.length);
  check(joined === 1 && net === L.net.id && !secret && t.drillStopped === 'open' && plain.length >= 1,
    `a bore drilled up from the lab's tunnels breaks out into the open (${t.drillStopped}) and is taken into its side's tunnels (network ${net}, a secret no longer: ${!secret}); ${plain.length} bores dug from the open plain meeting no tunnel stay secret`);
  kill(t);
}

// 6. A man in a secret bore is seen only close to: a sentry down the bore sees him at 100 cells,
// not at 200.
{
  // (a long bore drilled along through the soil from a pocket under the plain)
  const m = pocket(sci(5000), sci(990)), x0 = m.x;
  U.drill(world, m, [1, 0]);
  run(16);
  U.stopDrill(m);
  const a = U.create(world, { x: x0 + sci(40) + 0.5, y: sci(990), side: 'left', facing: 1 });
  const near = U.create(world, { x: x0 + sci(140) + 0.5, y: sci(990), side: 'right', facing: -1 });
  const far = U.create(world, { x: x0 + sci(260) + 0.5, y: sci(990), side: 'right', facing: -1 });
  kill(m);
  run(0.3);
  const seenNear = N.sees(world, near, a), seenFar = N.sees(world, far, a), inBore = U.inBore(world, a);
  check(inBore && seenNear && !seenFar && far.x < m.x,
    `a man in a secret bore (${inBore}) is seen by a sentry 100 cells off (${seenNear}) but not by one 220 off (${seenFar}) - out in the open, 420 (the bore drilled ${(m.x - x0).toFixed(0)} cells)`);
  kill(a, near, far);
}

// 7. A guard holds its post and fires at the enemy it sees; a man crouched creeps up on it unseen -
// till he fires.
{
  const gx = M.cover.x + sci(40);
  const g = U.create(world, { x: gx + 0.5, y: M.cover.y, side: 'right', unit: 'guard', facing: -1 });
  const walker = U.create(world, { x: gx - sci(240) - 0.5, y: M.cover.y, side: 'left', facing: 1 });
  U.walk(walker, 1);
  run(5);
  const hitWalker = U.HP - walker.hp;
  kill(walker);
  const creep = U.create(world, { x: gx - sci(240) - 0.5, y: M.cover.y, side: 'left', facing: 1 });
  creep.crouch = true; U.walk(creep, 1);
  let seenCreep = false;
  run(8, () => { if (N.sees(world, g, creep)) seenCreep = true; if (creep.x > gx - sc(60)) U.walk(creep, 0); });
  const hpCreep = creep.hp;
  // (at its chest: 17 over the ground under its feet - the row under them)
  creep.aim = { x: g.x, y: g.y + 1 - sc(17) }; U.fire(world, creep);
  run(2);
  const seenAfterFiring = N.sees(world, g, creep);
  await view('guard', gx - sc(100), M.cover.y - sc(10), 4);
  check(g.look === 'guard' && hitWalker > 30 && !seenCreep && hpCreep === U.HP && seenAfterFiring && Math.abs(g.x - gx) < sc(20),
    `a guard (in lavender) holds its post (${Math.abs(g.x - gx).toFixed(0)} cells off it) and fires at a man walking up (${hitWalker.toFixed(0)} of his armour); one crouched creeps up to ${(gx - creep.x).toFixed(0)} cells unseen (${!seenCreep}, unhurt) - till he fires, and is seen (${seenAfterFiring})`);
  kill(g, creep);
}

// 8. A turret on its mount fires at the enemy in its arc - not at one behind it; put out of action
// (a hack), it is silent a while, then fires again.
{
  const tx = sci(4700), ty = world.groundTop[tx] - 1, D = PW.defence;
  const tu = D.create(world, { type: 'turret', x: tx, y: ty, facing: -1, side: 'right' });
  const ahead = U.create(world, { x: tx - sci(260) - 0.5, side: 'left', facing: 1 }), behind = U.create(world, { x: tx + sci(200) + 0.5, side: 'left', facing: -1 });
  run(4);
  const hitAhead = U.HP - ahead.hp, hitBehind = U.HP - behind.hp;
  kill(ahead);
  const next = U.create(world, { x: tx - sci(260) - 0.5, side: 'left', facing: 1 });
  D.disable(tu, 5);
  run(4.5);
  const whileOff = U.HP - next.hp;
  run(4);
  const after = U.HP - next.hp;
  await view('turret', tx - sc(120), ty - sc(20), 4);
  check(hitAhead > 30 && hitBehind === 0 && whileOff === 0 && after > 0,
    `a turret fires at a man in its arc (${hitAhead.toFixed(0)} of his armour) and not at one behind it (${hitBehind}); put out of action for 5 s it is silent (${whileOff}), then fires again (${after.toFixed(0)})`);
  kill(behind, next); tu.dead = true;
}

// 9. Orders: a trooper told to move finds its way; a tank driven to a place stops there; a mech
// told to cross the cliff leaps and boosts up it.
{
  // (on the left plain and over the hill's near cliff)
  const t = U.create(world, { x: M.start.x - sci(60) + 0.5, side: 'left' });
  const tank = PW.tanks.create(world, { style: 'modern', side: 'left', x: sci(200), y: world.groundTop[sci(200)], facing: 1 });
  const mech = PW.mechs.create(world, { x: sci(1250) + 0.5, side: 'left', facing: 1 });
  N.order(world, t, { type: 'move', x: M.room.x, y: M.room.y });
  N.order(world, tank, { type: 'move', x: sci(700) });
  N.order(world, mech, { type: 'move', x: sci(1800) });
  run(60);
  await view('orders-mech', mech.x, mech.y - sc(60), 3);
  check(Math.abs(t.x - M.room.x) < sc(40) && Math.abs(tank.x - sci(700)) < sc(40) && Math.abs(tank.v) < sc(5) && mech.x > sc(1530) && mech.y < sc(700),
    `orders: a trooper told to the room finds its way there (${Math.abs(t.x - M.room.x).toFixed(0)} cells off); a tank driven to a place stops there (${Math.abs(tank.x - sci(700)).toFixed(0)} off); a mech told over the cliff leaps and boosts up it (at ${mech.x.toFixed(0)},${mech.y})`);
  kill(t); tank.dead = true; mech.dead = true;
}

// 10. At work: a trooper at a panel works it until it moves.
{
  const t = U.create(world, { x: M.room.x + 0.5, y: M.room.y, side: 'left' });
  run(0.3);
  U.work(t, { x: t.x + 20, y: t.y - 10 });
  run(2);
  const working = !!t.working && t.working.at > 1.5;
  U.walk(t, 1); run(0.5);
  check(working && !t.working, `a trooper set to work at a panel works it (${working}) until it moves (${!t.working})`);
  kill(t);
}

// 11. A skirmish down the long hallway: four of ours, four of theirs, each fighting on its own -
// it is fought out, fire exchanged, men getting down or behind the bumps.
{
  const { ours, theirs } = L.skirmish(4);
  const fired0 = U.stats.fired;
  let crouched = 0, sawFight = false;
  run(60, (k) => { for (const t of [...ours, ...theirs]) if (!t.dead && t.crouch) crouched += 1; if (!sawFight && U.stats.fired - fired0 > 20) sawFight = true; if (ours.every((t) => t.dead) || theirs.every((t) => t.dead)) return false; });
  await view('skirmish', M.cover.x, M.cover.y - 10, 4);
  const left = ours.filter((t) => !t.dead).length, right = theirs.filter((t) => !t.dead).length;
  check(sawFight && (left === 0 || right === 0 || left + right < 8) && crouched > 0,
    `a skirmish down the hallway is fought out: ${U.stats.fired - fired0} rounds fired, men down behind cover (${crouched} crouched-ticks), ${N.stats.grenades} grenades; ${left} of ours and ${right} of theirs left standing`);
  kill(...ours, ...theirs);
}

// 12. A lake across the way, no dry way round it (N124, the user's: troopers do not swim across
// lakes): a trooper told to the far shore finds no way there and goes to the near shore, the
// nearest it can get on dry feet, and stops there - never in the water; and one thrown into the
// lake swims out of it.
{
  const xa = sci(5760), xb = sci(6060);
  let sL = 0;
  for (let x = xa - sci(5); x <= xb + sci(5); x += 1) sL = Math.max(sL, world.groundTop[x]);
  for (let x = xa; x <= xb; x += 1) {
    const d = Math.min(sc(50), x - xa, xb - x);
    for (let y = world.groundTop[x]; y < sL + d; y += 1) PW.set(world, x, y, y < sL ? PW.M.AIR : PW.M.WATER, { quiet: true });
  }
  PW.rebuildGroundTop(world);
  const t = U.create(world, { x: xa - sci(80) + 0.5, side: 'left' });
  run(0.5);
  const r = U.goTo(world, t, xb + sci(40), world.groundTop[xb + sci(40)] - 1);
  let swam = false, wettest = 0;
  run(20, () => { swam = swam || t.swim; wettest = Math.max(wettest, t.wet); });
  await view('lake-shore', (xa + xb) / 2, sL - sc(20), 5);
  // (thrown in the middle of it and told to the far shore: in the water already, it swims there and
  // walks out)
  const s = U.create(world, { x: (xa + xb) / 2 + 0.5, y: sL + sci(10), side: 'left' });
  run(0.3);
  U.goTo(world, s, xb + sci(40), world.groundTop[xb + sci(40)] - 1);
  let swum = false, out = -1;
  run(40, (k) => { swum = swum || s.swim; if (out < 0 && swum && !s.swim && s.onGround && !(s.wet > 0.3)) out = k; });
  // (it may wade in its shallows - to its thighs - as near as it can get)
  check(r && !r.reached && !swam && wettest < 0.6 && !t.dead && t.x < xa + sc(20) && t.onGround && swum && out >= 0 && !s.dead,
    `a lake 300 across with no way round: told to the far shore, no way is found (${r ? `reached ${r.reached}` : 'no route'}), and the trooper goes to the near shore and stops (${(t.x - xa).toFixed(0)} cells into its shallows, ${(wettest * 100).toFixed(0)}% under at the most, swam ${swam}); one thrown into the middle of it swims (${swum}) and walks out (${out >= 0 ? `in ${(out / 60).toFixed(1)} s` : 'never'})`);
  kill(t, s);
}

// 12b. In hand (N102): a man the person has taken in hand, an enemy in plain sight, does nothing of
// his own - no aim at it, no round fired - his aim where the person puts it; let go, holding his
// post, he fires on it.
{
  const ours = U.create(world, { x: sci(4400) + 0.5, side: 'left', facing: 1, order: { type: 'hold', at: 0 } });
  const theirs = U.create(world, { x: sci(4560) + 0.5, side: 'right', facing: -1 });
  run(0.3);
  U.hold(ours);
  ours.aim = { x: ours.x - sc(200), y: ours.y - sc(40) };
  const mag0 = ours.mag;
  run(3);
  const quiet = ours.mag === mag0 && ours.aim.x === sci(4400) + 0.5 - sc(200);
  U.hold(null);
  run(3);
  const fought = ours.mag < mag0 || ours.reload > 0;
  check(quiet && fought,
    `taken in hand, a man with an enemy in plain sight does nothing of his own - no round fired, his aim where the person put it (${quiet}); let go, holding his post, he fires on it (${fought})`);
  kill(ours, theirs);
}

// 13. Sent quietly: a man told to go past a computer's guard with a quiet order goes crouched all
// the way and fights no one - the guard, facing him, never sees him; the same man sent the same way
// on a plain order fires on the guard.
{
  // (he starts down, out of the guard's sight - crouched where he stands)
  const ours = U.create(world, { x: sci(4400) + 0.5, side: 'left' });
  ours.crouch = true;
  const guard = U.create(world, { x: sci(4620) + 0.5, side: 'right', unit: 'guard', facing: -1, order: { type: 'hold', at: 0 } });
  const mag0 = ours.mag, gx = sci(4800);
  N.order(world, ours, { type: 'move', x: gx, y: world.groundTop[gx] - 1, quiet: true });
  let crouched = 0, walked = 0, seen = false;
  run(50, () => { if (ours.walk) { walked += 1; if (ours.crouch) crouched += 1; } if (guard.foe === ours) seen = true; if (!ours.route && ours.x > gx - sc(10)) return false; });
  const quietOk = ours.mag === mag0 && !ours.dead && Math.abs(ours.x - gx) < sc(10) && walked > 0 && crouched >= walked * 0.95 && !seen;
  const went = Math.abs(ours.x - gx).toFixed(0), share = walked ? (100 * crouched / walked).toFixed(0) : '-', alive = !ours.dead;
  kill(ours);
  // (and on a plain order, the same way: he fights)
  const loud = U.create(world, { x: sci(4400) + 0.5, side: 'left' });
  const mag1 = loud.mag;
  N.order(world, loud, { type: 'move', x: gx, y: world.groundTop[gx] - 1 });
  run(10);
  const fought = loud.mag < mag1 || loud.reload > 0;
  check(quietOk && fought,
    `sent quietly past a guard facing him, a man goes crouched (${share}% of his going), fires no round (${mag0 - ours.mag}) and is never seen (${!seen}), arriving ${went} cells from where he was told, alive (${alive}); on a plain order the same way he fires on the guard (${fought})`);
  kill(loud, guard);
}

// 14. What the sentries cost: forty troopers on their own, a tick.
{
  const crowd = [];
  for (let k = 0; k < 40; k += 1) crowd.push(U.create(world, { x: sci(4400) + k * sci(30) + 0.5, side: k & 1 ? 'left' : 'right', order: { type: 'hold', at: 0 } }));
  run(0.5);
  let ms = Infinity;
  for (let b = 0; b < 5; b += 1) { const t0 = performance.now(); for (let q = 0; q < 20; q += 1) N.step(world, 1 / 60); ms = Math.min(ms, (performance.now() - t0) / 20); }
  check(ms < 1, `forty troopers on their own cost ${ms.toFixed(3)} ms a tick`);
  kill(...crowd);
}
L.setPaused(false);
return { checks, shots: shots.length };
