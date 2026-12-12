// Three layers (the user's, 12-11), PS's half, stage 1: pw-structure on the BACK grid (PW.layers' - a
// world-shaped grid over the world by delegation). Run with --params=seed=N&det=1.
// 1. a tower stamped into the back grid with the buildings it rests on - no ground copied with them -
//    stands as it does in the world: every cell the world holds up held, by the MIDDLE's solid under it
//    (the cross-grid support);
// 2. the back's structure judges only the buildings it holds: stepped 300 times beside every other
//    building of the world (their records shared by delegation), it changes none of theirs;
// 3. the world's structure leaves a held building to the back's: told it was struck, it takes no note;
// 4. a blast breaks cells in both grids, each shielded by its own, and the back's structure is told;
// 6. a building's debris lands half in the back grid (resting on the middle's ground) and half in front;
// 7. a blast with fire in it heats the building behind, in the back grid's own heat (its fire run there).
// 5. a round through open air in front strikes the building behind it in the back grid - not the one it
//    was fired from in front of (its pass).
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
if (!PW.layers || !PW.createStructure) { check(false, `PW.layers and pw-structure are in (${!!PW.layers}, ${!!PW.createStructure})`); return { checks }; }
pwApp.stepWorld(60 * 90);
let b = null, best = 0;
for (const q of world.buildings || []) { if (!q || !q.body || q.ruined || q.underConstruction) continue; const h = q.body.bottom - q.body.top; if (h > best) { best = h; b = q; } }
check(!!b, `a standing building to stamp (${b ? `#${b.id} ${b.type}, ${best} rows` : 'none'})`);
if (!b) return { checks };
const back = PW.layers.createBackGrid(world);
const sBack = PW.createStructure(back, { spawn() {} });
const copy = PW.layers.copyBuilding(world, back, b.id, 0);
back.held.add(b.id);
// (and every building it rests on - a town's plate, a neighbour it leans on: in the three layers all of
// them live in the back grid; s7's tower stands partly on its plate, #1)
const W = world.width, others = new Set();
for (let x = copy.x0 - 1; x <= copy.x1 + 1; x += 1) for (let y = copy.yTop - 1; y <= copy.yBot + 1; y += 1) {
  if (PW.getOwner(back, x, y) !== b.id) continue;
  for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1]]) { const o = PW.getOwner(world, x + dx, y + dy); if (o > 0 && o < 50000 && o !== b.id) others.add(o); }
}
for (const o of others) { PW.layers.copyBuilding(world, back, o, 0); back.held.add(o); }
PW.layers.notePopulated(back);
world.backGrid = back;
// 1. (against the world's own judgement of the same building: every cell the world holds up, the back
// grid holds up, and no more comes loose than the world itself leaves unheld - s7's tower has 5 cells
// the world holds up by nothing either, 90 s in)
const rw = world.structure.analyse(b);
const r = sBack.analyse(b);
check(r && rw && r.frame > 0 && r.anchored >= rw.anchored && r.detached <= Math.max(rw.detached, rw.frame - rw.anchored),
  `1. stamped into the back grid with what it rests on (${copy.cells} cells, and ${others.size} building(s) under it: ${[...others].join(', ')}), no ground with them, the tower stands on the middle's ground: ${r ? `${r.anchored} of ${r.frame} frame cells anchored, ${r.detached} detached` : 'no report'} - the world holds ${rw ? `${rw.anchored} of ${rw.frame}` : '?'}`);
// 2.
const snap = () => (world.buildings || []).filter((q) => q && q !== b && !others.has(q.id)).map((q) => `${q.id}:${q.health}:${!!q.ruined}:${q.collapses || 0}`).join('|');
const before = snap();
for (let t = 0; t < 300; t += 1) sBack.step(1.5);
const after = snap();
check(before === after, `2. the back's structure judges only what it holds: 300 steps beside ${(world.buildings || []).length - 1} other buildings, none of theirs changed (${before === after})`);
// 3.
const struck0 = b.struckAt;
world.structure.urgent(b.id);
check(b.struckAt === struck0, `3. the world's structure leaves the held building to the back's: told it was struck, it takes no note (struckAt ${struck0} -> ${b.struckAt})`);
// 4.
const solidIn = (g) => { let n = 0; for (let x = copy.x0; x <= copy.x1; x += 1) for (let y = copy.yTop; y <= copy.yBot; y += 1) if (PW.getOwner(g, x, y) === b.id && PW.mat.phase[g.mat[y * W + x] & 63] === PW.PHASE.SOLID) n += 1; return n; };
const bx = b.body.left + 2, by = b.body.bottom - 6, sc = PW.sc || ((n) => n);
const back0 = solidIn(back), mid0 = solidIn(world), struck1 = b.struckAt, others0 = snap();
PW.explode(world, pwApp.particles, { x: bx, y: by, radius: sc(40), power: 2 });
const back1 = solidIn(back), mid1 = solidIn(world);
check(back1 < back0 && mid1 < mid0 && b.struckAt !== struck1 && snap() === others0,
  `4. a blast in the tower breaks it in both grids - the back grid's copy ${back0} -> ${back1} solid cells, the middle's ${mid0} -> ${mid1} - and the back's structure is told (struckAt ${struck1} -> ${b.struckAt}); no other building's record changed (${snap() === others0})`);
// 5.
if (PW.shots) {
  // (the tower taken out of the middle - moved to the back grid, as the real stamp leaves it: what is in
  // front of it at its place is open air)
  for (let x = copy.x0; x <= copy.x1; x += 1) for (let y = copy.yTop; y <= copy.yBot; y += 1) if (PW.getOwner(world, x, y) === b.id) { PW.set(world, x, y, PW.M.AIR, { quiet: true }); PW.setOwner(world, x, y, 0); }
  const struck = () => PW.shots.stats.struckBack || 0;
  const row = Math.round((b.body.top + b.body.bottom) / 2), from = b.body.left - 40;
  const fly = (x, n = 90) => { PW.shots.fire(world, { kind: 'ap', x, y: row + 0.5, dx: 1, dy: 0, side: 'nobody' }); for (let t = 0; t < n; t += 1) { if (PW.shots.looped) pwApp.stepWorld(1); else { PW.shots.step(world, 1 / 60); } } };
  const s0 = struck(); fly(from); const s1 = struck();
  const inside = b.body.left + 3; fly(inside); const s2 = struck();
  check(s1 > s0 && s2 === s1, `5. a round through open air in front meets the building behind it in the back grid: one fired at the tower strikes it (${s1 - s0} back cells struck); one fired from in front of it - the tower its pass - goes through (${s2 - s1})`);
}
// 6.
if (PW.createParticles && PW.debrisTo) {
  back.particles = PW.createParticles(back);
  const wp = world.particles, landedW0 = wp.stats.landed, landedB0 = back.particles.stats.landed;
  // (the middle's solid ground as it stood before - what stays of it after is ground nothing may have
  // sunk into; loose stuff lying in front comes and goes, layer by layer, and is not counted)
  const ground0 = new Set(); for (let x = copy.x0 - 80; x <= copy.x1 + 80; x += 1) for (let y = 2; y < world.height - 2; y += 1) if (PW.mat.terrain[world.mat[y * W + x] & 63] && PW.mat.phase[world.mat[y * W + x] & 63] === PW.PHASE.SOLID) ground0.add(y * W + x);
  PW.explode(world, wp, { x: b.body.right - 2, y: b.body.top + 20, radius: sc(36), power: 2 });
  for (let t = 0; t < 600; t += 1) { pwApp.stepWorld(1); back.particles.step(1 / 60); }
  const landedB = back.particles.stats.landed - landedB0, landedW = wp.stats.landed - landedW0;
  // (what came to rest in the back grid, none of it the tower's own: on the middle's ground or its own grid's, none fallen out of the map)
  let rest = 0, deep = 0, sunk = 0; const sunkAt = [];
  const solidAt = (g, i) => PW.mat.phase[g.mat[i] & 63] >= PW.PHASE.POWDER && (g.mat[i] & 63) !== PW.M.WATER;
  for (let x = copy.x0 - 80; x <= copy.x1 + 80; x += 1) for (let y = 2; y < world.height - 2; y += 1) { const id = back.mat[y * W + x] & 63; if (id && PW.mat.phase[id] >= PW.PHASE.POWDER && id !== PW.M.WATER && PW.getOwner(back, x, y) === 0) { rest += 1; const j = (y + 1) * W + x; if (!solidAt(back, j) && !solidAt(world, j)) deep += 1; if (ground0.has(y * W + x) && PW.mat.terrain[world.mat[y * W + x] & 63] && PW.mat.phase[world.mat[y * W + x] & 63] === PW.PHASE.SOLID) { sunk += 1; if (sunkAt.length < 4) sunkAt.push(`${x},${y} back ${id} middle ${world.mat[y * W + x] & 63} top ${world.groundTop[x]}`); } } }
  check(landedB > 0 && landedW > 0 && rest > 0 && sunk === 0 && deep <= Math.max(3, rest * 0.15),
    `6. a building's debris lands half behind the street and half on it: ${landedB} pieces came to rest in the back grid, ${landedW} in the middle; ${rest} cells of it lie in the back grid, none sunk into the middle's ground (${sunk}${sunkAt.length ? `: ${sunkAt.join('; ')}` : ''}), lying on what is solid in either grid but for a lump's overhang (${deep} cells, as loose stuff lies still in front)`);
}
// 7.
if (PW.createHeat) {
  back.heatSystem = PW.createHeat(back);
  const hx = Math.round((b.body.left + b.body.right) / 2), hy = b.body.top + 30;
  PW.explode(world, world.particles, { x: hx, y: hy, radius: sc(20), power: 1.5, ignite: 1 });
  const warm = PW.heatAt(back, hx, hy + 2);
  let burnt = 0;
  for (let t = 0; t < 600; t += 1) { pwApp.stepWorld(1); if (back.particles) back.particles.step(1 / 60); back.heatSystem.step(1); burnt = Math.max(burnt, back.heatSystem.stats.burning || 0); }
  const onTower = (back.fireByOwner && back.fireByOwner.get(b.id)) || 0;
  check(warm > PW.AMBIENT + 50,
    `7. a blast with fire in it heats the building behind in the back grid by its own heat (${Math.round(warm)} degrees by the burst), its fire run by the back grid's heat system: up to ${burnt} cells burning there over 10 s, ${onTower} on the tower`);
}
world.backGrid = undefined;
return { checks };
