// HELICOPTERS H3 - CARRY, BOARD, FIRE FROM THE DOOR (the user's 12-21, board/HELICOPTERS-H3-PLAN-ps.md; PS; run with det=1): five men
// board a landed helicopter (a sixth refused); it flies them over the middle mountain and they step out; it fast-ropes them onto a
// roof; its door gunners kill a man from a broadside hover; a round into its door hits the man there; shot down with men aboard,
// they are lost. All through PW.units.order, as the player orders it.
const { world, layout } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const H = PW.helis, R = PW.rope, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const run = (secs, each) => { for (let k = 0; k < Math.round(secs * 60); k += 1) { pwApp.stepWorld(1); if (each) each(k); } };
if (!H || !R) { check(false, `PW.helis (${!!H}) and PW.rope (${!!R})`); return { checks }; }
// (a FLAT stretch of open ground - its rotor's width and more level within 2 rows, no building over it - the nearest the world's
// quarter mark)
const span = Math.round(H.ROTOR) + sci(40), q = Math.round(world.width / 4);
let X = q;
for (let d = 0; d < world.width / 4; d += sci(8)) {
  let found = false;
  for (const x of [q + d, q - d]) {
    if (x - span < 10 || x + span > world.width - 10) continue;
    let lo = Infinity, hi = -Infinity, wet = false; for (let xx = x - span; xx <= x + span; xx += 2) { const g = world.groundTop[xx], id = PW.get(world, xx, g) & 63; lo = Math.min(lo, g); hi = Math.max(hi, g); if (PW.mat.phase[id] < PW.PHASE.POWDER || PW.mat.passable[id]) wet = true; }
    if (wet) continue;
    if (hi - lo > 2 || (world.buildings || []).some((b) => b && b.body && x + span > b.body.left && x - span < b.body.right)) continue;
    // (and open over it - no tree a rotor would meet: anything solid within its hub's height and more over the ground)
    let open = true;
    for (let xx = x - span; xx <= x + span && open; xx += 2) for (let y = world.groundTop[xx] - Math.round(H.HUB_UP) - sci(12); y < world.groundTop[xx]; y += 1) { const id = PW.get(world, xx, y) & 63; if (PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]) { open = false; break; } }
    if (!open) continue;
    X = x; found = true; break;
  }
  if (found) break;
}
const gX = world.groundTop[X];
info(`the flat ground at ${X} (ground ${gX})`);
// (the flat ground's open check counts the plants' cells too)
const U = PW.units, style = 'modern';
const man = (x, side = 'left') => { const gx = Math.round(x), u = PW.troops.create(world, { x: gx + 0.5, y: world.groundTop[gx] - 1, side, style, facing: 1 }); if (u) u.game = { side, kind: 'trooper', order: { type: 'hold' } }; return u; };
// 1. landed by six men: picked up, five board, the sixth refused
const h = H.create(world, { x: X, side: 'left', facing: 1 });
run(1);
const men = Array.from({ length: 6 }, (_, i) => man(X + sci(60) + i * sci(8))).filter(Boolean);
U.order(world, h, { type: 'pickUp', units: men });
run(20);
const aboard = (h.cabin || []).length;
check(aboard === H.CARRY && men.filter((u) => !u.heli).length === men.length - H.CARRY, `landed by ${men.length} men, ordered to pick them up: ${aboard} climb in at its door, the ${men.length - aboard === 1 ? 'sixth' : 'rest'} refused (${H.CARRY} it carries)`);
// 2. flown over the middle mountain and set down: they step out on their feet
const far = Math.round(world.width / 2 + sci(900));
U.order(world, h, { type: 'move', x: far });
let crossed = false; run(110, () => { if (Math.abs(h.x - world.width / 2) < sci(200)) crossed = true; });
U.order(world, h, { type: 'land', x: h.x });
for (let k = 0; k < 60 && !(h.onGround && Math.abs(h.tx - h.x) < sc(15)); k += 1) run(1);
run(1);
U.order(world, h, { type: 'unload' });
run(8);
const out = men.filter((u) => !u.dead && !u.heli && Math.abs(u.x - h.x) < sc(60) && Math.abs(u.y - (world.groundTop[Math.round(u.x)] - 1)) <= 2);
check(!h.dead && crossed && h.onGround && out.length === aboard, `flown over the middle mountain (${crossed ? 'crossed' : 'not crossed'}) to ${Math.round(h.x)} and landed, its men step out of its door on their feet: ${out.length} of ${aboard}`);
await view('heli-unload', h.x, h.y - sc(20), 6);
// 3. where it cannot land - a mountain's top, its blades no room to set down - down the rope onto it
{
  const mid = Math.round(world.width / 2);
  let px = mid; for (let x = mid - sci(1500); x <= mid + sci(1500); x += 4) if (world.groundTop[x] < world.groundTop[px]) px = x;
  // (the centre fortress S1, WGM's: the summit's DROP ZONE between the blockhouses is where a rope goes down - with the fortress
  // the highest column is the bench under a blockhouse, and the men came down inside it; WGM's edit to PS's test, flagged to PS)
  const dz = (world.helipads || []).find((q) => q.kind === 'drop');
  if (dz) px = Math.round((dz.x0 + dz.x1) / 2);
  U.order(world, h, { type: 'pickUp', units: out });
  run(15);
  const roped = (h.cabin || []).slice();
  H.hover(h, px - Math.round(H.door(h)[0] - h.x), world.groundTop[px] - 1 - Math.round(8 * H.METRE));
  run(40);
  U.order(world, h, { type: 'unload' });
  run(14);
  // (on their feet - on whatever bears them there: the summit's rock, or the blockhouse's roof over it)
  const bears = (x, y) => { const id = PW.get(world, Math.round(x), Math.round(y)) & 63; return PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]; };
  const onTop = roped.filter((u) => !u.dead && !u.heli && bears(u.x, u.y + 1) && !bears(u.x, u.y) && Math.abs(u.x - px) < sc(120));   // (on the top, or just down its flank where the rope's foot swung)
  check(roped.length > 0 && onTop.length === roped.length, `over the middle mountain's top (${px}, ${world.groundTop[px]}) it fast-ropes its ${roped.length} men onto it: ${onTop.length} standing there`);
  await view('heli-rope-summit', h.x, h.y + sc(20), 6);
}
// 4. its door gunners kill a man from a broadside hover
const gx0 = X - sci(600), g = H.create(world, { x: gx0, y: Math.min(...[0, 20, 40, 60, 80].flatMap((d) => [world.groundTop[gx0 - d], world.groundTop[gx0 + d]])) - sc(150), side: 'left', facing: 1 });   // (150 over the highest ground under its blades)
H.hover(g, g.x, g.y);
g.rockets = 0;   // (H4: its pods empty - its rockets go for a man it is sent at too, and killed him first on s3; this part is its door gunners')
const gm = Array.from({ length: 3 }, (_, i) => man(X - sci(600) + i * 2));
run(1);
for (const u of gm) H.board(g, u);
const foe = man(X + sci(300), 'right');
U.order(world, g, { type: 'attack', target: foe });
let broad = 0; const ss0 = { ...PW.shots.stats }; run(30, () => { if (!foe.dead) broad = Math.abs(g.x - foe.x); });
info(`door fire: foe hp ${Math.round(foe.hp)} prone ${foe.prone} crouch ${foe.crouch}; shots units ${PW.shots.stats.units - ss0.units} struck ${PW.shots.stats.struck - ss0.struck} gone ${PW.shots.stats.gone - ss0.gone}; g at ${Math.round(g.x)},${Math.round(g.y)} ground ${world.groundTop[Math.round(g.x)]}, foe at ${Math.round(foe.x)},${Math.round(foe.y)}`);
check(foe.dead && (H.stats.doorRounds || 0) > 0 && broad > H.GUN_REACH * 0.25 && broad < H.GUN_REACH, `told to attack a man, it hovers broadside ${Math.round(broad)} cells off him and its door gunners kill him (${H.stats.doorRounds || 0} rounds from the door)`);
await view('heli-door-fire', g.x, g.y - sc(20), 6);
// 5. a round into its door hits the man there, not the hull
U.order(world, g, { type: 'hold' });
run(2);
const [ddx, ddy] = H.door(g), gunner = (g.doorMen || [])[0], hp0 = gunner ? gunner.hp : 0, gh0 = g.hp;
// (from under it, up into its open door - in the side view a round from ahead or behind meets its nose or tail first)
if (gunner) PW.shots.fire(world, { kind: 'bullet', x: ddx, y: ddy + sc(60), dx: 0, dy: -1, side: 'right' });
run(1);
check(!!gunner && (gunner.hp < hp0 || gunner.dead) && g.hp === gh0, `a round from under it up into its open door hits the man in it (${hp0} -> ${gunner ? Math.round(gunner.hp) : '-'}), not the hull (${gh0} -> ${Math.round(g.hp)})`);
// 6. shot down with men aboard: they are lost
const inside = (g.cabin || []).filter((u) => !u.dead);
H.hurt(world, g, 1000, 'missile');
run(10);
check(inside.length > 0 && inside.every((u) => u.dead), `shot down with ${inside.length} men aboard, they are lost with it (${inside.filter((u) => u.dead).length} of ${inside.length})`);
// 7. the player's keys on the one selected: U to unload landed, R to fast-rope from a hover, L to land
{
  const k = H.create(world, { x: X + sci(900), side: 'left', facing: 1 });
  run(1);
  const km = Array.from({ length: 2 }, (_, i) => man(X + sci(900) + i * 2));
  for (const u of km) H.board(k, u);
  const uOk = H.key(world, k, 'u');
  // (H4: in a match the one press reaches both key paths, pw-app's and pw-ui's, in the same tick - taken once: the unload under way is not begun again)
  const began = k.unloading, again = H.key(world, k, 'u');
  check(uOk && began && again && k.unloading === began, `a key pressed once acts once: the same key on it in the same tick is the one press (unload begun once, not restarted: ${k.unloading === began})`);
  run(4);
  const stepped = km.filter((u) => !u.heli).length;
  for (const u of km) H.board(k, u);
  U.order(world, k, { type: 'hold' });
  H.hover(k, k.x, world.groundTop[Math.round(k.x)] - 1 - Math.round(8 * H.METRE));
  run(10);
  const rOk = H.key(world, k, 'r');
  run(8);
  const roped = km.filter((u) => !u.heli && !u.dead).length;
  const lOk = H.key(world, k, 'l');
  run(20);
  check(uOk && stepped === 2 && rOk && roped === 2 && lOk && k.onGround, `the player's keys on it: U unloads it landed (${stepped} out), R fast-ropes from a hover (${roped} down), L lands it (${k.onGround ? 'down' : 'up'})`);
}
info(`helis ${JSON.stringify(H.stats)}`);
world.helis.length = 0; world.windFix = undefined;
pwApp.setPaused(false);
return { checks, shots };
