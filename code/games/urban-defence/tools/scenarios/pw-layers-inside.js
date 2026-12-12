// Three layers (the user's, 12-11), PS's half: a man INSIDE a building (plan R2a) - t.inside, the
// building's id - moves on the back grid's cells; a man in the street passes the buildings behind it.
// Run with --params=seed=N&det=1. The tallest tower is moved behind the street; a man is put on the floor
// of one of its rooms.
// 1. inside, he stands on its slab - where the street has nothing under him;
// 2. a man in the street put there passes through the building and falls to the middle's ground;
// 3. walking on, the man inside is stopped by its walls and stays inside;
// 4. a hole blown through its wall there: he walks out of it, into the middle, and is out (t.inside 0);
// 5. the room on fire: it burns the man inside it, not one in the street in front of it;
// 6. a round fired inside flies in the building: it strikes an enemy inside, passes a man in the street,
//    stops at a wall, and fired at the hole goes out of it into the street;
// 7. a grenade thrown inside bounces about in the building and stays in it;
// 8. a partition stops a man inside; flagged PASS (WGM's stamp's mark for stairs, ornaments, props,
//    devices) he walks through it.
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
if (!PW.layers || !PW.troops || !PW.createHeat) { check(false, `PW.layers, PW.troops and pw-heat are in (${!!PW.layers}, ${!!PW.troops}, ${!!PW.createHeat})`); return { checks }; }
pwApp.stepWorld(60 * 90);
let b = null, best = 0;
for (const q of world.buildings || []) { if (!q || !q.body || q.ruined || q.underConstruction || q.type !== 'population') continue; const h = q.body.bottom - q.body.top; if (h > best) { best = h; b = q; } }
check(!!b, `a standing tower to go inside (${b ? `#${b.id} ${b.type}, ${best} rows` : 'none'})`);
if (!b) return { checks };
const W = world.width, M = PW.M, T = PW.troops, sci = PW.sci || ((n) => n);
const back = PW.layers.createBackGrid(world);
const copy = PW.layers.copyBuilding(world, back, b.id, 0);
PW.layers.notePopulated(back);
for (let x = copy.x0; x <= copy.x1; x += 1) for (let y = copy.yTop; y <= copy.yBot; y += 1) if (PW.getOwner(world, x, y) === b.id) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setOwner(world, x, y, 0); }
world.backGrid = back;
back.held = new Set([b.id]);
const heat = back.heatSystem = PW.createHeat(back);
// (a room up the tower tall enough to stand in, its floor a slab of the building's under it)
const f = heat.rooms.of(b);
let room = -1, fx = 0, fy = 0;
if (f) for (let i = 0; i < f.g.rooms.length && room < 0; i += 1) {
  const r = f.g.rooms[i], x = b.ox + ((r.bx0 + r.bx1) >> 1), y = b.oy + r.by1;
  if (r.by1 - r.by0 < T.HEIGHT + 2 || r.bx1 - r.bx0 < T.HALF * 6 || y > b.body.bottom - sci(30)) continue;
  if (PW.mat.phase[back.mat[(y + 1) * W + x] & 63] !== PW.PHASE.SOLID || PW.getOwner(back, x, y + 1) !== b.id) continue;
  if (PW.mat.phase[world.mat[(y + 1) * W + x] & 63] >= PW.PHASE.POWDER) continue;
  room = i; fx = x; fy = y;
}
if (room < 0) { check(false, `a room up the tower to stand in (${f ? f.g.rooms.length : 0} rooms, none)`); world.backGrid = undefined; return { checks }; }
const r = f.g.rooms[room];
const step = (n, each) => { for (let t = 0; t < n; t += 1) { if (each) each(); pwApp.stepWorld(1); heat.step(1); } };
// 1.
const man = T.create(world, { x: fx + 0.5, y: fy, side: 'west', inside: b.id });
step(120);
check(man.inside === b.id && man.onGround && Math.abs(man.y - fy) <= 1,
  `1. a man inside the tower stands on its slab: room ${room}, floor row ${fy + 1} - after 2 s he is at row ${man.y}, on his feet (${man.onGround}), still inside (${man.inside})`);
// 2.
const street = T.create(world, { x: fx + 0.5, y: fy, side: 'west' });
step(180);
check(street.inside === 0 && street.y > fy + sci(20),
  `2. a man in the street put in the same place passes through the building behind it and falls: from row ${fy} to ${street.y}`);
// 3.
T.walk(man, 1);
step(240);
const wallX = b.ox + r.bx1 + 1;
check(man.inside === b.id && man.x <= wallX + 1 && Math.abs(man.y - fy) <= 2,
  `3. walking on, the man inside is stopped by its walls: at column ${man.x.toFixed(1)}, the room's wall at ${wallX}; at row ${man.y}, still inside (${man.inside})`);
// 4. (a hole blown through the tower's side at his storey: everything from the room out cleared)
for (let x = b.ox + r.bx0 + 1; x <= b.body.right + 3; x += 1) for (let y = fy - T.HEIGHT - 1; y <= fy; y += 1) { PW.set(back, x, y, M.AIR); PW.setOwner(back, x, y, 0); PW.setLayer(back, 'back', x, y, 0); }
for (let x = b.ox + r.bx0 + 1; x <= b.body.right + 3; x += 1) { if (PW.mat.phase[back.mat[(fy + 1) * W + x] & 63] !== PW.PHASE.SOLID) { PW.set(back, x, fy + 1, M.CONCRETE); PW.setOwner(back, x, fy + 1, b.id); } }
T.walk(man, 1);
const out0 = T.stats.steppedOut;
step(300);
check(man.inside === 0 && T.stats.steppedOut > out0 && man.x > b.body.right,
  `4. a hole blown through its wall: he walks out of it into the middle - out (inside ${man.inside}) at column ${man.x.toFixed(1)}, past the tower's side ${b.body.right}, row ${man.y}`);
// 5. (a second room: a man inside it and one in the street held in front of it, the room set alight)
const man2 = T.create(world, { x: fx + 0.5, y: fy, side: 'west', inside: b.id });
let room2 = -1, gx = 0, gy = 0;
for (let i = 0; i < f.g.rooms.length && room2 < 0; i += 1) {
  if (i === room) continue;
  const q = f.g.rooms[i], x = b.ox + ((q.bx0 + q.bx1) >> 1), y = b.oy + q.by1;
  if (q.by1 - q.by0 < T.HEIGHT + 2 || q.bx1 - q.bx0 < T.HALF * 4 || q.by1 >= r.by0 - 2 && q.by0 <= r.by1 + 2) continue;
  if (PW.mat.phase[back.mat[(y + 1) * W + x] & 63] !== PW.PHASE.SOLID) continue;
  room2 = i; gx = x; gy = y;
}
if (room2 < 0) check(false, '5. a second room to set alight (none)');
else {
  man2.x = gx + 0.5; man2.y = gy; man2.vx = 0; man2.vy = 0;
  const front = T.create(world, { x: gx + 0.5, y: gy, side: 'west' });
  heat.rooms.light(b, room2);
  const hp0 = man2.hp, hpF0 = front.hp;
  step(60 * 16, () => { front.x = gx + 0.5; front.y = gy; front.vx = 0; front.vy = 0; man2.walk = 0; });
  const st = heat.rooms.of(b).st[room2];
  check(st >= 2 && man2.hp < hp0 && front.hp === hpF0,
    `5. the room on fire (state ${st}) burns the man inside it (${hp0} -> ${Math.round(man2.hp)}), not the man in the street in front of it (${hpF0} -> ${Math.round(front.hp)})`);
}
// 6. (rounds fired inside: a third room, a man inside at one end firing at an enemy inside at the
// other, a man in the street held between them; then at the room's wall; then out of the holed room)
if (PW.shots) {
  // (its open run along the shooter's chest height, from its left end to the first solid cell - a wall
  // or a partition: rx1 the last open column)
  let room3 = -1, rx0 = 0, rx1 = 0, ry = 0;
  const chest = Math.round(T.HEIGHT * 0.6);
  for (let i = 0; i < f.g.rooms.length && room3 < 0; i += 1) {
    if (i === room || i === room2) continue;
    const q = f.g.rooms[i], y = b.oy + q.by1, x0 = b.ox + q.bx0;
    if (q.by1 - q.by0 < T.HEIGHT + 2 || heat.rooms.of(b).st[i] !== 0) continue;
    if (PW.mat.phase[back.mat[(y + 1) * W + x0 + T.HALF + 2] & 63] !== PW.PHASE.SOLID) continue;
    let x = x0 + T.HALF + 2;
    while (x < b.body.right && PW.mat.phase[back.mat[(y - chest) * W + x] & 63] < PW.PHASE.POWDER) x += 1;
    if (x - x0 < T.HALF * 12) continue;
    room3 = i; rx0 = x0; rx1 = x - 1; ry = y;
  }
  if (room3 < 0) check(false, '6. a third room to fire in (none)');
  else {
    const at = (u, x) => { u.x = x + 0.5; u.y = ry; u.vx = 0; u.vy = 0; u.walk = 0; };
    const shooter = T.create(world, { x: rx0 + T.HALF + 2.5, y: ry, side: 'west', inside: b.id });
    const enemy = T.create(world, { x: rx1 - T.HALF - 1.5, y: ry, side: 'east', inside: b.id });
    const passer = T.create(world, { x: ((rx0 + rx1) >> 1) + 0.5, y: ry, side: 'east' });
    const hold = () => { at(shooter, rx0 + T.HALF + 2); at(enemy, rx1 - T.HALF - 2); at(passer, (rx0 + rx1) >> 1); };
    const fly = (s, n = 90) => { for (let t = 0; t < n && !s.done; t += 1) step(1, hold); };
    const mz = () => ({ x: shooter.x + T.HALF + 1, y: shooter.y - Math.round(T.HEIGHT * 0.6) });
    const e0 = enemy.hp, p0 = passer.hp;
    const s1 = PW.shots.fire(world, { kind: 'bullet', x: mz().x, y: mz().y, dx: 1, dy: 0, side: 'west', from: shooter }); fly(s1);
    const hitEnemy = enemy.hp < e0, passed = passer.hp === p0;
    // (at the wall: the enemy out of the way)
    enemy.dead = true;
    const s2 = PW.shots.fire(world, { kind: 'bullet', x: mz().x, y: mz().y, dx: 1, dy: 0, side: 'west', from: shooter }); fly(s2);
    const wall2 = rx1 + 1, stopped = s2.done && s2.x <= wall2 + sci(3) && s2.inside === b.id;
    // (out of the holed room: fired at the hole from inside)
    const out = T.create(world, { x: fx + 0.5 - T.HALF * 2, y: fy, side: 'west', inside: b.id });
    out.x = b.ox + r.bx0 + T.HALF + 2.5; out.y = fy;
    const s3 = PW.shots.fire(world, { kind: 'bullet', x: out.x + T.HALF + 1, y: fy - Math.round(T.HEIGHT * 0.6), dx: 1, dy: 0, side: 'west', from: out });
    let maxX = s3.x; for (let t = 0; t < 60 && !s3.done; t += 1) { step(1, () => { out.x = b.ox + r.bx0 + T.HALF + 2.5; out.y = fy; out.vx = 0; out.vy = 0; }); maxX = Math.max(maxX, s3.x); }
    check(hitEnemy && passed && stopped && s3.inside === 0 && maxX > b.body.right + sci(10),
      `6. a round fired inside a building flies in it: it struck the enemy inside at the room's far end (${e0} -> ${Math.round(enemy.hp)}), past the man in the street between them (${p0} -> ${Math.round(passer.hp)}); at the room's wall it stopped (done ${s2.done} at column ${s2.x.toFixed(1)}, the wall ${wall2}, still inside ${s2.inside === b.id}); fired at the hole blown in the tower, it went out of it (inside ${s3.inside}) on to column ${maxX.toFixed(0)}, past the tower's side ${b.body.right}`);
    // 7. (a grenade thrown at the room's wall from inside bounces off it and stays in the room)
    const sc = PW.sc || ((n) => n);
    const g = { x: shooter.x + T.HALF + 1, y: shooter.y - T.HEIGHT, vx: sc(150), vy: -sc(20), fuse: 1.5, side: 'west', inside: b.id };
    (world.grenades || (world.grenades = [])).push(g);
    let gmax = g.x, gin = g.inside; for (let t = 0; t < 80 && world.grenades.includes(g); t += 1) { step(1, hold); gmax = Math.max(gmax, g.x); gin = g.inside; }
    check(gin === b.id && gmax < b.body.right && gmax > shooter.x + sci(4),
      `7. a grenade thrown inside a building bounces about in it - off its walls, over a low partition - and stays in it: furthest at column ${gmax.toFixed(1)}, the tower's side ${b.body.right}; inside to the last (${gin === b.id})`);
    // 8. (a partition put up across the room, floor to over his head: it stops a man inside; flagged
    // PASS - as WGM's stamp flags a building's drawn stairs, ornaments, props and devices - he walks on
    // through it)
    if (PW.FLAG.PASS) {
      const px = rx0 + T.HALF * 6;
      for (let y = ry - T.HEIGHT - 2; y <= ry; y += 1) { PW.set(back, px, y, PW.M.BRICK); PW.setOwner(back, px, y, b.id); }
      const walker = T.create(world, { x: rx0 + T.HALF + 2.5, y: ry, side: 'west', inside: b.id });
      T.walk(walker, 1);
      step(120, () => { shooter.x = -1e4; });
      const before = walker.x;
      for (let y = ry - T.HEIGHT - 2; y <= ry; y += 1) PW.setFlag(back, px, y, PW.FLAG.PASS);
      T.walk(walker, 1);
      step(60);
      check(before < px && walker.x > px + T.HALF && walker.inside === b.id,
        `8. inside, a partition stops a man (at column ${before.toFixed(1)}, the partition at ${px}); flagged PASS - as WGM's stamp flags the drawn stairs, ornaments, props and devices - he walks on through it, to ${walker.x.toFixed(1)}, still inside (${walker.inside === b.id})`);
    }
  }
}
world.backGrid = undefined;
return { checks };
