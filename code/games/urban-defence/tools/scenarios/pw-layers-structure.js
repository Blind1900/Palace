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
// 8. a building behind the street cut through by a blast falls in the back grid: its top a falling piece
//    of the back grid's own (pw-fragments made for the grid), coming down through its stump onto the
//    middle's ground and lying there as ruin and rubble, the middle never altered by it - its solid
//    cells and its sky line as they were; its rubble settled by the back grid's own sim, and its ruin
//    looked after by the back grid's own stability, both holding on what is solid in either grid.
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
// 8. (a fresh back grid: another building, whole, moved behind the street as the real stamp leaves it)
if (PW.createFragments) {
  let b2 = null, h2 = 0, cut = 0;
  for (const q of world.buildings || []) {
    if (!q || !q.body || q.ruined || q.underConstruction || q === b || others.has(q.id)) continue;
    const h = q.body.bottom - q.body.top;
    if (h <= h2 || h < sc(60)) continue;
    // (cut 40% of the way down from its top - above its core: what is over a core is held by it)
    const yc = Math.round(q.body.top + h * 0.4);
    let coreOver = false;
    for (let x = q.body.left; x <= q.body.right && !coreOver; x += 1) for (let y = q.body.top; y < yc; y += 1) if (PW.getOwner(world, x, y) === q.id && (world.mat[y * W + x] & 63) === PW.M.CORE) { coreOver = true; break; }
    if (coreOver) continue;
    b2 = q; h2 = h; cut = yc;
  }
  if (!b2) check(false, '8. a second standing building, taller than a few storeys, to drop in the back grid (none)');
  else {
    const back2 = PW.layers.createBackGrid(world);
    const copy2 = PW.layers.copyBuilding(world, back2, b2.id, 0);
    const held2 = new Set([b2.id]);
    for (let x = copy2.x0 - 1; x <= copy2.x1 + 1; x += 1) for (let y = copy2.yTop - 1; y <= copy2.yBot + 1; y += 1) {
      if (PW.getOwner(back2, x, y) !== b2.id) continue;
      for (const [dx, dy] of [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1]]) { const o = PW.getOwner(world, x + dx, y + dy); if (o > 0 && o < 50000 && o !== b2.id && o !== b.id) held2.add(o); }
    }
    for (const o of held2) if (o !== b2.id) PW.layers.copyBuilding(world, back2, o, 0);
    PW.layers.notePopulated(back2);
    for (let x = copy2.x0; x <= copy2.x1; x += 1) for (let y = copy2.yTop; y <= copy2.yBot; y += 1) if (PW.getOwner(world, x, y) === b2.id) { PW.set(world, x, y, PW.M.AIR, { quiet: true }); PW.setOwner(world, x, y, 0); }
    world.backGrid = back2;
    if (!back2.particles) back2.particles = PW.createParticles(back2);
    back2.fragments = PW.createFragments(back2, back2.particles);
    // (its own cell sim and stability: its rubble settles, its ruins' loose bits come down)
    const sim2 = PW.createSim(back2);
    back2.stability = PW.createStability(back2, back2.particles);
    const s2 = PW.createStructure(back2, back2.fragments);
    for (const o of held2) back2.held.add(o);
    // (the middle as it stands before: its solid ground, and its sky line over the building's span)
    const X0 = copy2.x0 - 120, X1 = copy2.x1 + 120;
    const ground2 = []; for (let x = X0; x <= X1; x += 1) for (let y = 2; y < world.height - 2; y += 1) { const id = world.mat[y * W + x] & 63; if (PW.mat.terrain[id] && PW.mat.phase[id] === PW.PHASE.SOLID) ground2.push(y * W + x); }
    // (the frame cut through, a band of rows across it - as a blast through its storeys leaves it)
    const band = PW.sci ? PW.sci(6) : 6;
    for (let x = copy2.x0; x <= copy2.x1; x += 1) for (let y = cut; y < cut + band; y += 1) if (PW.getOwner(back2, x, y) === b2.id) { PW.set(back2, x, y, PW.M.AIR); PW.setLayer(back2, 'back', x, y, 0); }
    const fallen0 = (() => { let n = 0; for (let x = copy2.x0; x <= copy2.x1; x += 1) for (let y = copy2.yTop; y < cut; y += 1) if (PW.getOwner(back2, x, y) === b2.id && PW.mat.phase[back2.mat[y * W + x] & 63] === PW.PHASE.SOLID) n += 1; return n; })();
    // (told as the game tells of damage - world.onDamage, the world's structure: a building held behind
    // the street is passed on to the back grid's)
    if (world.onDamage) world.onDamage(b2.id, band * (copy2.x1 - copy2.x0), (copy2.x0 + copy2.x1) >> 1, cut); else s2.notify(b2.id, true);
    s2.urgent(b2.id);
    // (what the back grid's structure and pieces set in the middle, watched: a solid cell of it opened
    // is the middle altered - dust put in its air is not)
    let inWorld = 0, most = 0, opened = 0;
    const set0 = PW.set;
    const watch = (g, x, y, v, o) => { if (g === world && PW.mat.phase[world.mat[y * W + x] & 63] >= PW.PHASE.POWDER && PW.mat.phase[v & 63] < PW.PHASE.POWDER) opened += 1; return set0(g, x, y, v, o); };
    for (let t = 0; t < 60 * 20; t += 1) {
      pwApp.stepWorld(1);
      PW.set = watch; try { sim2.step(3); back2.particles.step(1 / 60); back2.fragments.step(1 / 60); back2.stability.step(); s2.step(1.5); } finally { PW.set = set0; }
      for (const p of (world.fragments && world.fragments.list) || []) if (p.owner === b2.id) inWorld += 1;
      most = Math.max(most, back2.fragments.list.length);
    }
    const fs = back2.fragments.stats, falling = back2.fragments.list.filter((p) => p.owner === b2.id).length;
    // (what lies in the back grid after - its ruin and rubble, the building's no more - and on what:
    // none of it in the middle's solid ground as it stood, and still stands - loose stuff in front
    // comes and goes over it, layer by layer, and is not counted)
    // (a ruin's bits left over open air - what they lay on crushed from under them by the pieces after -
    // are counted apart: bringing them down is a stability's work, as the world's does its own ruins -
    // the back grid has none yet)
    let lying = 0, inGround = 0, hanging = 0, ruins = 0, ruinOver = 0;
    const solidIn = (g, j) => PW.mat.phase[g.mat[j] & 63] >= PW.PHASE.POWDER;
    const groundSet = new Set(ground2), groundNow = (i) => { const id = world.mat[i] & 63; return PW.mat.terrain[id] && PW.mat.phase[id] === PW.PHASE.SOLID; };
    for (let x = X0; x <= X1; x += 1) for (let y = 2; y < world.height - 2; y += 1) {
      const i = y * W + x, id = back2.mat[i] & 63;
      if (!id || PW.mat.phase[id] < PW.PHASE.POWDER || PW.getOwner(back2, x, y) !== 0) continue;
      const ruin = id === PW.M.RUIN;
      lying += 1; if (ruin) ruins += 1;
      if (groundSet.has(i) && groundNow(i)) inGround += 1;
      else if (!solidIn(back2, i + W) && !solidIn(world, i + W)) { if (ruin) ruinOver += 1; else hanging += 1; }
    }
    const lost = opened;
    // (and every clump of ruin held, as a stability holds a ruin's: a cell of it on something, or
    // solid beside or over it, in either grid - a bit left over open air touching nothing comes down)
    let clumps = 0, loose = 0, looseCells = 0;
    {
      const RUIN = PW.M.RUIN, seen = new Set(), ph = (g, i) => PW.mat.phase[g.mat[i] & 63];
      const solidBy = (i) => ((back2.mat[i] & 63) !== RUIN && ph(back2, i) === PW.PHASE.SOLID) || ph(world, i) === PW.PHASE.SOLID;
      const under = (i) => ((back2.mat[i] & 63) !== RUIN && ph(back2, i) >= PW.PHASE.POWDER) || ph(world, i) >= PW.PHASE.POWDER;
      for (let x = X0; x <= X1; x += 1) for (let y = 2; y < world.height - 2; y += 1) {
        const i0 = y * W + x;
        if ((back2.mat[i0] & 63) !== RUIN || seen.has(i0)) continue;
        const clump = [i0]; seen.add(i0); let held = false;
        for (let q = 0; q < clump.length; q += 1) {
          const i = clump[q];
          if (!held && (under(i + W) || solidBy(i - 1) || solidBy(i + 1) || solidBy(i - W))) held = true;
          for (const d of [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1]) { const j = i + d; if ((back2.mat[j] & 63) === RUIN && !seen.has(j)) { seen.add(j); clump.push(j); } }
        }
        clumps += 1; if (!held) { loose += 1; looseCells += clump.length; }
      }
    }
    // (the middle's sky line over the span: as its own cells give it - set by nothing behind the street)
    let skyOff = 0; const skyAt = [];
    for (let x = X0; x <= X1; x += 1) { const was = world.groundTop[x]; PW.refreshGroundTop(world, x); if (world.groundTop[x] !== was) { skyOff += 1; if (skyAt.length < 3) skyAt.push(`${x}: ${was} -> ${world.groundTop[x]}`); } }
    check((fs.spawned || 0) > 0 && inWorld === 0 && falling === 0 && lying > 0 && inGround === 0 && hanging <= Math.max(3, (lying - ruins) * 0.03) && loose === 0 && lost === 0 && skyOff === 0,
      `8. a building behind the street cut through falls in the back grid: #${b2.id} ${b2.type} (${h2} rows), cut ${band} rows at ${cut} - its back structure found ${s2.stats.detached} part(s) cut loose (${fallen0} solid frame cells over the cut) and let them fall as ${fs.spawned || 0} piece(s) of the back grid's own (${inWorld} piece-ticks in the world's), up to ${most} falling, ${falling} still falling after 20 s (${fs.crushed || 0} cells of its stump crushed, ${fs.dust || 0} grains of dust put in front); ${lying} cells of ruin and rubble lie in the back grid, none in the middle's solid ground (${inGround}), its rubble settled by its own sim on what is solid in either grid (${hanging} of ${lying - ruins} cells over open air), every clump of its ruin held as the world's stability holds one (${loose} of ${clumps} loose, ${looseCells} cells - its stability brought ${back2.stability.stats.ruinsLoosened || 0} cells of ruin down; ${ruinOver} of the ${ruins} lying loose on the ground reach out over open air, held at a cell); the back grid opened no solid cell of the middle (${lost}) and the middle's sky line is its own (${skyOff} columns off${skyAt.length ? `: ${skyAt.join('; ')}` : ''})`);
    world.backGrid = undefined;
  }
}
return { checks };
