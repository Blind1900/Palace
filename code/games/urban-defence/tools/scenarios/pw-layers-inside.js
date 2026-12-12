// Three layers (the user's, 12-11), PS's half: a man INSIDE a building (plan R2a) - t.inside, the
// building's id - moves on the back grid's cells; a man in the street passes the buildings behind it.
// Run with --params=seed=N&det=1. The tallest tower is moved behind the street; a man is put on the floor
// of one of its rooms.
// 1. inside, he stands on its slab - where the street has nothing under him;
// 2. a man in the street put there passes through the building and falls to the middle's ground;
// 3. walking on, the man inside is stopped by its walls and stays inside;
// 4. a hole blown through its wall there: he walks out of it, into the middle, and is out (t.inside 0);
// 5. the room on fire: it burns the man inside it, not one in the street in front of it.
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
world.backGrid = undefined;
return { checks };
