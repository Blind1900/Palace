// The user's (2026-11-23): one computer player that is all three - it builds, fortifies or rushes as its
// situation turns - and takes its own units in hand in a fight. On the game page, you against it
// (mode=game&start=versus&side=left&det=1): the computer holds the right. Each situation is set up
// for it and its answer read off its brain and its units.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, ai = m.sides.right.ai, b = ai.brain;
const secs = (s) => { for (let k = 0; k < s; k += 1) pwApp.stepWorld(60); };
const ground = (x) => world.groundTop[Math.round(x)];
// (the rescale: today's cells over k, whole cells)
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
const dirR = m.sides.right.dir;   // (-1: the right side faces left)
const front = () => G.frontOf(m, 'right', true);
const clear = (side) => { for (const list of ['troops', 'tanks', 'mechs']) for (const u of world[list] || []) if (u.side === side && !u.building) u.dead = true; };
world.stock.right.hm = 8000; world.stock.right.sm = 2000;

// 1. A quiet field: it builds.
secs(4);
check(b.posture === 'build', `a quiet field: it builds (posture ${b.posture})`);

// 2. The enemy at its door: it fortifies - and sends what it has at them, sets defences.
const fx = Math.round(front() - dirR * sci(160));   // (in its own ground, past its front)
// (its own field army stood down first, and its purse short while they come: with the offers on (the user's 12-19), at 8000 HM it
// bought an assault wave and a squad a second off the cards before its next look, outweighed the raiders and rushed - 'power 8
// near, its own 20+', s7 12-19; the posture at the door is what is read here)
clear('right');
world.stock.right.hm = 400;
const raiders = [];
for (let k = 0; k < 3; k += 1) raiders.push(PW.tanks.create(world, { style: 'modern', side: 'left', x: fx + k * sci(40) * dirR, facing: dirR }));
// (feet at ground(x) - 1, all four creates: ground(x) is the top SOLID cell, so a man spawned
// there stands one row inside the ground - tolerated at 13 rows, but PS's shrunk 8-row man
// with a 2-cell head read BURIED on a slope and dug instead of throwing his grenade)
for (let k = 0; k < 6; k += 1) raiders.push(PW.troops.create(world, { x: fx + 0.5 + k * sci(14) * dirR, y: ground(fx + k * sci(14) * dirR) - 1, side: 'left', style: 'modern', facing: dirR }));
// (sturdy for the look - the posture is what is read: on the side-bunkers-off world s11 the right's guns at its front cut all nine
// down before its next look at the field, 'power 0 near')
for (const r of raiders) { r.hp = 1e6; if (r.hpMax !== undefined) r.hpMax = 1e6; }
const def0 = (b.defends || 0), tur0 = (b.turrets || 0) + (b.artillery || 0);
for (let s = 0; s < 20 && b.posture !== 'fortify'; s += 1) secs(1);
check(b.posture === 'fortify', `the enemy at its door (${b.sized ? `power ${b.sized.near} near, its own ${b.sized.mine}` : '-'}): it fortifies (posture ${b.posture})`);
// (and mortal again once it is read - left sturdy, they took the right's base itself on s3, and it had none to deploy from after)
for (const r of raiders) { const full = r.kind === 'tank' || r.art ? ((PW.tanks && PW.tanks.ARMOUR) || 100) : ((PW.troops && PW.troops.HP) || 100); r.hp = full; if (r.hpMax !== undefined) r.hpMax = full; }
world.stock.right.hm = 8000;
secs(15);
check((b.defends || 0) > def0 || (b.turrets || 0) + (b.artillery || 0) > tur0,
  `fortifying, it answers - its men sent at them (${(b.defends || 0) - def0}) or defences set (${(b.turrets || 0) + (b.artillery || 0) - tur0})`);
await (async () => { pwApp.focus(fx, ground(fx) - 60, 3); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot('ai-fortify')); })();

// 3. Its hands in the fight: a grenade into a knot of men, a missile at armour, focus on the weakest,
// the badly hurt falling back.
clear('left'); clear('right'); secs(1);
// (out in front of its town, on open level ground with the knot's: a hangar's forecourt cut beside it
// - k=1 seed 3 with the split bases - left its man 100 rows down, out of sight of the knot)
const levelHere = (x) => {
  let lo = Infinity, hi = -Infinity;
  // (the window runs BOTH ways: the knot stands at x - dirR*(110..134) and the mech part's
  // tank at x + dirR*260, and the old one-sided range scanned only the tank's way - on the
  // re-rolled world hx sat at a cliff's foot with the knot 120 rows up on its top: no
  // sight, no throw, 'none' focused)
  for (let d = -sci(150); d <= sci(150); d += sci(4)) {
    const xx = Math.round(x + d * -dirR), g = ground(xx);
    if (PW.getOwner(world, xx, g)) return false;
    lo = Math.min(lo, g); hi = Math.max(hi, g);
  }
  return hi - lo <= sci(12);
};
let hx = Math.round(front() + dirR * sci(260));
for (let k = 0; k < 40 && !levelHere(hx); k += 1) hx += dirR * sci(20);
// (its town's own guns held here too, as for the part after: with the ground layer on, Large seed 3,
// the right town's turrets reached the knot - one man down, the other two blasted in onto him, too
// near for a grenade)
for (const u of world.defence || []) if (!u.dead && u.side === 'right' && Math.abs(u.x - hx) < sci(900) && PW.units && PW.units.disable) PW.units.disable(u, 20);
const mine = PW.troops.create(world, { x: hx + 0.5, y: ground(hx) - 1, side: 'right', style: 'modern', facing: -dirR });
mine.game = { side: 'right', kind: 'trooper', order: { type: 'auto' }, goal: null, born: m.clock };
const knot = [0, 1, 2].map((k) => PW.troops.create(world, { x: hx - dirR * sci(110 + k * 12) + 0.5, y: ground(hx - dirR * sci(110 + k * 12)) - 1, side: 'left', style: 'modern', facing: dirR }));
// (the knot holds where it is set: left to themselves the men closed on him, and on Large seed 3,
// the commander's first look 1.5 s after, they stood 11-17 cells off - inside a grenade's
// nearest throw, no knot to throw at)
G.order(m, knot, { type: 'hold' });
mine.hp = 1e6;   // (and he stands their fire till the commander has looked, as they stand his)
knot[1].hp = (PW.troops.HP || 100) * 0.2;   // (the weakest)
// (the other two stand the few seconds: on some worlds its town's turrets reach them first)
knot[0].hp = knot[2].hp = 1e6;
const g0 = mine.grenades, gr0 = b.grenades || 0;
for (let s = 0; s < 8 && (b.grenades || 0) === gr0; s += 1) secs(1);
check((b.grenades || 0) > gr0 && mine.grenades < g0, `a trooper of its own throws a grenade into a knot of three (${g0} -> ${mine.grenades})`);
check(mine.game.focus === knot[1] || knot[1].dead, `it focuses the weakest in reach (${mine.game.focus ? (mine.game.focus === knot[1] ? 'the weak one' : 'another') : 'none'}${knot[1].dead ? ', down' : ''})`);
clear('left'); clear('right'); secs(1);
if (PW.mechs) {
  // (the tank on the mech's way, ahead of it: a mech on 'auto' strides off toward the enemy's side at
  // once, and set behind it - toward its own town - the tank was out of its reach before the commander's
  // next look; ?scale=1 seed 3 with the storey, the mech 480 cells off after one second)
  // (the missile is the mech's COUNTER to a round coming at it - it dodges the round and looses a missile at the armour
  // that fired - so the tank must fire and the mech must stand: both are made unkillable for the look. And the SPOT may
  // fail the look through no fault of the reflex: on the size ladder's re-laid town (seed 3, the gate 37 cells over) the
  // mech's dodge carried it 300 cells west off a drop and it never came back to fire; a second and a third placing further
  // along the way are tried before the reflex is judged - the contract is the reflex, not one spot's ground, 12-22)
  let mech = null, tank = null, m0 = 0, mi0 = b.missiles || 0, fired = false;
  for (const off of [260, 460, 660]) {
    if (mech) { mech.dead = true; } if (tank) { tank.dead = true; }
    mech = PW.mechs.create(world, { x: hx, side: 'right', style: 'modern', facing: -dirR });
    mech.game = { side: 'right', kind: 'mech', order: { type: 'auto' }, goal: null, born: m.clock };
    mech.hp = 1e6;
    tank = PW.tanks.create(world, { style: 'modern', side: 'left', x: hx + dirR * sci(off), facing: -dirR });
    tank.hp = 1e6;   // (it must stand till the mech has looked: its town's turrets reach it on some worlds)
    m0 = mech.missiles; mi0 = b.missiles || 0;
    for (let s = 0; s < 8 && (b.missiles || 0) === mi0; s += 1) secs(1);
    fired = (b.missiles || 0) > mi0 && mech.missiles < m0;
    checks.push(`INFO mech placed with the tank ${off} ahead: ${fired ? 'a missile loosed' : 'no missile in 8 s'} (mech at ${Math.round(mech.x)},${Math.round(mech.y)}${mech.dead ? ' dead' : ''}, ${Math.round(Math.abs(mech.x - tank.x))} from the tank)`);
    if (fired) break;
  }
  check(fired, `a mech of its own looses a missile at a tank (${m0} -> ${mech.missiles})`);
  tank.dead = true; mech.dead = true;
}
// (its town's own guns held, as a hack holds them: N155's watch-tower base stands its hall turret at
// the town's front, and its rounds at the man finished the hurt tank behind him first - seed 3)
for (const u of world.defence || []) if (!u.dead && u.side === 'right' && Math.abs(u.x - hx) < sci(900) && PW.units && PW.units.disable) PW.units.disable(u, 10);
// (and nothing of the part before still in the air: at k=2 on seed 11 the mech's missile, loosed at
// the tank just set dead, was still over hx and struck the new one before its commander looked - PS's)
for (const s of world.shots || []) s.done = true;
const hurt = PW.tanks.create(world, { style: 'modern', side: 'right', x: hx, facing: -dirR });
hurt.game = { side: 'right', kind: 'tank', order: { type: 'auto' }, goal: null, born: m.clock };
hurt.hp = (PW.tanks.ARMOUR || 100) * 0.26;   // (under the commander's 0.3 - and a hit or two from gone)
// (a tank to face it: a man in reach went down to its gun before the fight was looked at)
// (a man to face it, who stands the 4 s - and whose rifle does not finish the hurt tank first)
// (the foe stands LEVEL with the hurt tank so the commander reads it at its own height - on PS's
// unit-fix world a left town's farm banked soil ~100 rows up under the old fixed -200 spot (11525),
// setting the foe 117 rows above the tank, and the fallback never fired. Walk in from -200 toward
// the tank to the first unowned spot level with it (sci(12), as levelHere), capped at sci(140) off
// so its rifle does not finish the 0.26-armour tank first - PS's known-good distance.)
let foX = hx - dirR * sci(200);
for (let k = 0; k < 3 && (PW.getOwner(world, Math.round(foX), ground(Math.round(foX))) || Math.abs(ground(Math.round(foX)) - ground(hx)) > sci(12)); k += 1) foX += dirR * sci(20);
const foeT = PW.troops.create(world, { x: Math.round(foX) + 0.5, y: ground(Math.round(foX)) - 1, side: 'left', style: 'modern', facing: dirR });
foeT.hp = 1e6;
// (looked at as the commander looks - every look or two - until it has fallen back, 4 s at most:
// hurt that badly, a hit or two more ends it)
for (let k = 0; k < 24 && !hurt.game.fallback && !hurt.dead; k += 1) pwApp.stepWorld(10);
// (fallen back, it waits with the gathered for the next wave - which may already have gone, its
// order 'auto' again: the falling back is the proof)
check(!!hurt.game.fallback, `a badly hurt tank falls back to go with the next wave (${hurt.game.fallback ? 'falling back' : 'stays'}, ${hurt.game.order.type}; hurt ${hurt.dead ? 'dead' : `hp ${Math.round(hurt.hp)} at ${Math.round(hurt.x)},${Math.round(hurt.y)}`}, foe ${foeT.dead ? 'dead' : `at ${Math.round(foeT.x)},${Math.round(foeT.y)}${PW.vision.sees(world, 'right', foeT.x) ? ' seen' : ' unseen'}`})`);
hurt.dead = true; foeT.dead = true;

// 4. It outguns what it sees: it rushes - small waves early.
// (the field cleared of the fights above, and room left in its army for the waves it sends)
clear('left'); clear('right'); secs(1);
// (and the bases' spawn pads cleared of the fights' wrecks: a deploy comes up only where there is
// room on its core's pad - N130 with PS's spawnPoint - and the hurt tank above died on one)
for (const side of ['left', 'right']) for (const q of G.bases(m, side)) {
  if (!q.pad) continue;
  for (let y = q.pad.y - sci(70); y < q.pad.y; y += 1) for (let x = q.pad.x0 - sci(10); x <= q.pad.x1 + sci(10); x += 1) {
    const id = PW.get(world, x, y) & 63;
    if (id === PW.M.WRECK || id === PW.M.DEBRIS || id === PW.M.SMOKE) PW.set(world, x, y, PW.M.AIR);
  }
}
const waves0 = b.waves;
// (deployed as its own arming would: gathered at the rally for the next wave - men only where the vehicle bays are in (WGM's stage
// 6): a tank is built in its base's bay 20 s on, one at a time, and the bays the fights above ordered into are full - as many as
// the muster's wave (pw-ai's MUSTER_N, 12) and a couple over, the tanks' share made up in men)
const refused = [];
const kindAt = (k) => (G.BAY_SECS || k % 3 ? 'trooper' : 'tank');
for (let k = 0; k < (G.BAY_SECS ? 14 : 10); k += 1) {
  const d = G.deploy(m, 'right', kindAt(k));
  if (d.ok && d.unit && d.unit.game) d.unit.game.order = { type: 'gather' };
  else if (!d.ok) refused.push(`${kindAt(k)}: ${d.note}`);
}
if (refused.length) {
  const rb = G.bases(m, 'right')[0], at = rb && G.exitOf(m, rb, 'trooper');
  const col = [];
  if (at) for (let y = at.y - 26; y <= at.y + 2; y += 2) col.push(PW.mat.names[PW.get(world, at.x, y) & 63]);
  info(`deploys refused: ${refused.slice(0, 3).join('; ')}${refused.length > 3 ? ` (+${refused.length - 3})` : ''}; at the exit ${at ? `${at.x},${at.y}${at.pad ? ' (pad)' : ''}: ${col.join(' ')}` : 'none'}`);
}
for (let s = 0; s < 30 && !(b.posture === 'rush' && b.waves > waves0); s += 1) secs(1);
check(b.posture === 'rush', `with ${b.sized ? b.sized.mine : '?'} power to the enemy's ${b.sized ? b.sized.theirs : '?'} in sight: it rushes (posture ${b.posture})`);
check(b.waves > waves0, `rushing, it sends a wave out (${b.waves - waves0}; last: ${b.last})`);
info(`postures it took: ${b.shifts} shifts; units it took in hand ${b.handled || 0} times`);
return { checks, shots };
