// Three layers (the user's, 12-11; plan R2a, Q-R1), PS's half: with the buildings behind the street, a man
// in the street passes every built thing left in the middle - and still stands on the ground and the town
// plates, the urbanised ground under the buildings. On with PW.BACK_GRID; this lab turns it on by itself
// (PW.BUILT_PASS) and off again. Run with --params=seed=N&det=1.
// 1. a man on a tower's roof stands on it with the rule off; with it on, it is no footing - he falls
//    through it (its inside is reached by its lift, not from the street);
// 2. with it on, a man on a town plate stands on it.
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
if (!PW.troops) { check(false, 'PW.troops is in'); return { checks }; }
pwApp.stepWorld(60 * 90);
const T = PW.troops, W = world.width, sci = PW.sci || ((n) => n);
const was = PW.BUILT_PASS;
// (a tower standing in the middle - not a plate - and a column of its roof with open air over it)
let b = null, rx = -1, roof = -1;
for (const q of world.buildings || []) {
  if (!q || !q.body || q.ruined || q.underConstruction || q.plate || q.type !== 'population' || q.body.bottom - q.body.top < sci(60)) continue;
  for (let x = Math.round((q.body.left + q.body.right) / 2) - sci(6); x <= Math.round((q.body.left + q.body.right) / 2) + sci(6) && rx < 0; x += 1) {
    for (let y = q.body.top - sci(10); y < q.body.bottom; y += 1) {
      if (PW.mat.phase[world.mat[y * W + x] & 63] < PW.PHASE.POWDER) continue;
      if (PW.getOwner(world, x, y) === q.id && PW.getOwner(world, x, y - 1) === 0) { rx = x; roof = y; }
      break;
    }
  }
  if (rx >= 0) { b = q; break; }
}
check(!!b, `a tower standing in the middle with an open roof (${b ? `#${b.id} ${b.type}, its roof at ${rx},${roof}` : 'none'})`);
if (!b) return { checks };
const standAt = (on, secs) => {
  PW.BUILT_PASS = on;
  const t = T.create(world, { x: rx + 0.5, y: roof - 1, side: 'west' });
  for (let k = 0; k < 60 * secs; k += 1) pwApp.stepWorld(1);
  t.dead = true; t.deadFor = 1e9;
  return t;
};
const off = standAt(false, 1), on = standAt(true, 3);
check(Math.abs(off.y - (roof - 1)) <= 1 && on.y > roof + sci(30),
  `1. a man on the roof of tower #${b.id} (row ${roof}): with the rule off he stands on it, at row ${off.y}; with it on it is no footing - he falls through it, to row ${on.y}`);
// 2.
let p = null; for (const q of world.buildings || []) if (q && q.plate && q.body) { p = q; break; }
if (!p) check(true, '2. (no town plate on this seed to stand on)');
else {
  let px = -1, top = -1;
  for (let x = p.body.left + sci(4); x <= p.body.right - sci(4) && px < 0; x += 1) {
    for (let y = 2; y < world.height - 2; y += 1) { if (PW.getOwner(world, x, y) !== p.id) continue; if (PW.mat.phase[world.mat[(y - 1) * W + x] & 63] < PW.PHASE.POWDER && PW.getOwner(world, x, y - 1) === 0) { px = x; top = y; } break; }
  }
  if (px < 0) check(true, `2. (plate #${p.id} has no open top to stand on)`);
  else {
    PW.BUILT_PASS = true;
    const t = T.create(world, { x: px + 0.5, y: top - 1, side: 'west' });
    for (let k = 0; k < 60; k += 1) pwApp.stepWorld(1);
    check(Math.abs(t.y - (top - 1)) <= 1 && t.onGround, `2. with the rule on, a man on town plate #${p.id} stands on it: put at row ${top - 1}, a second on at row ${t.y}, on his feet (${t.onGround})`);
    t.dead = true; t.deadFor = 1e9;
  }
}
// 3-4. (vehicles - v1's Q6: a tank and a mech, another side's, driven and walked at a building standing
// in the middle - a tower of the town, ground level before it: with the rule on they go through it and
// it is not touched - no ramming; the rule off, a tank rams it)
if (PW.tanks && PW.mechs) {
  const cellsOf = (q) => { let n = 0; for (let x = q.body.left - 2; x <= q.body.right + 2; x += 1) for (let y = q.body.top; y <= (q.ground ?? q.body.bottom); y += 1) if (PW.getOwner(world, x, y) === q.id && PW.mat.phase[world.mat[y * W + x] & 63] === PW.PHASE.SOLID) n += 1; return n; };
  let v = null;
  for (const q of world.buildings || []) {
    if (!q || !q.body || q.ruined || q.underConstruction || q.plate || q === b || q.body.bottom - q.body.top < sci(40)) continue;
    const gx = q.body.left - sci(90), g0 = world.groundTop[gx], g1 = world.groundTop[q.body.left - sci(10)];
    if (gx < 10 || Math.abs(g0 - g1) > sci(12)) continue;
    v = q; break;
  }
  if (!v) check(true, '3. (no building with level ground before it for a tank)');
  else {
    const mid = (v.body.left + v.body.right) / 2, vside = v.faction || v.side, foe = vside === 'east' ? 'west' : 'east';
    const remove = (list, u) => { const k = list.indexOf(u); if (k >= 0) list.splice(k, 1); };
    // (the rule on: a tank, then a mech)
    PW.BUILT_PASS = true;
    const c0 = cellsOf(v);
    const tank = PW.tanks.create(world, { style: 'modern', side: foe, x: v.body.left - sci(90), facing: 1 });
    PW.tanks.drive(tank, 1);
    let tMax = tank.x; for (let k = 0; k < 60 * 10 && tank.x < v.body.right + sci(10); k += 1) { pwApp.stepWorld(1); tMax = Math.max(tMax, tank.x); }
    const c1 = cellsOf(v); remove(world.tanks, tank);
    const mech = PW.mechs.create(world, { x: v.body.left - sci(60), side: foe, style: 'modern', facing: 1 });
    PW.mechs.walk(mech, 1);
    let mMax = mech.x; for (let k = 0; k < 60 * 10 && mech.x < v.body.right + sci(10); k += 1) { pwApp.stepWorld(1); mMax = Math.max(mMax, mech.x); }
    const c2 = cellsOf(v); remove(world.mechs, mech);
    // (the rule off: a tank rams it)
    PW.BUILT_PASS = false;
    const tank2 = PW.tanks.create(world, { style: 'modern', side: foe, x: v.body.left - sci(90), facing: 1 });
    PW.tanks.drive(tank2, 1);
    for (let k = 0; k < 60 * 6; k += 1) pwApp.stepWorld(1);
    const c3 = cellsOf(v), t2 = tank2.x; remove(world.tanks, tank2);
    check(tMax > mid && c1 === c0 && (c3 < c2 || t2 < mid),
      `3. a tank of another side driven at building #${v.id} (${v.type}, ${v.body.left}-${v.body.right}): with the rule on it drives through it - on to column ${tMax.toFixed(0)}, past its middle ${mid.toFixed(0)} - and the building is not touched (${c0} -> ${c1} solid cells); with the rule off it rams it (${c2} -> ${c3} cells, at column ${t2.toFixed(0)})`);
    check(mMax > mid && c2 === c1,
      `4. a mech of another side walked at it with the rule on walks through it - on to column ${mMax.toFixed(0)} - and the building is not touched (${c1} -> ${c2} solid cells)`);
  }
}
PW.BUILT_PASS = was;
return { checks };
