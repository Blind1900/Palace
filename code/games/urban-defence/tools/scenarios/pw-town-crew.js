// THE TOWN CREW (PW.TOWN_CREW, 12-23: board/TOWN-CREW-PLAN-wgm.md): the way crew keeps each neutral town's streets as the town first had
// them - the war's rubble, and the slabs of ruined buildings and plates, cleared at a crew's pace - and never touches what stands. On the
// game page, the war held:
//   1. every neutral town has a kept span;
//   2. what it may take: a standing building's own cell no; a standing plate's deck no; a line's cell no; rubble lying in the town yes;
//      a RUINED building's slab yes (the building marked ruined for the check, then restored);
//   3. a rubble rise piled in a street, outside any building, is laid back to the street's line;
//   4. nothing is laid back with men of both sides at the spot;
//   5. PW.TOWN_CREW = false: the rise stays.
// --page=pixel-world.html --params=mode=game&start=watch&det=1&seed=N
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const M = PW.M, W = world.width;
const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));
const C = PW.wayCrew;
if (!C || !C.townWays || !C.townTake) return { checks: ['FAIL PW.wayCrew.townWays / townTake'] };
pwApp.stepWorld(120);
const match = pwApp.match && pwApp.match();
if (match) { for (const s of Object.values(match.sides)) s.controller = 'held'; match.autoClock = 1e9; match.ruleClock = 1e9; }
// (the TOWNS held still, as pw-tree-grow does: a living town's growth regrades its own ground, and a rise piled in it came down with the
// crew off - the test is the crew's)
const CGT = world.capitalGrowth, cgStep = CGT && CGT.step;
if (CGT && cgStep) CGT.step = () => {};
const standDown = () => { for (const key of ['troops', 'tanks', 'mechs']) for (const u of world[key] || []) if (u.game && !u.dead) { u.dead = true; u.hp = 0; } };
const steps = (s) => { for (let t = 0; t < s; t += 1) { standDown(); pwApp.stepWorld(60); } };
standDown(); steps(2);
// 1.
const ways = C.townWays(world);
const towns = (world.capitalGrowth.cities || []).filter((c) => (!c.faction || c.faction === 'neutral') && c.edge);
check(towns.length > 0 && ways.length === towns.length, `1. every neutral town has a kept span (${ways.length} of ${towns.length}: ${ways.map((w) => `${w.x0}..${w.x1}`).join(' ')})`);
// 2. the rules, on real cells of the first town
const town = towns[0], gt = world.groundTop;
const ids = new Map((world.buildings || []).filter(Boolean).map((b) => [b.id, b]));
const inTown = (b) => b && b.body && b.body.right >= town.edge.left && b.body.left <= town.edge.right;
// (a building's cells as they lie on the WORLD grid - its foundation and slab there; its body is the layers' (BACK_GRID))
const cellOf0 = (b) => { for (let y = Math.max(b.body.bottom, b.ground || 0) + 8; y >= b.body.top; y -= 1) for (let x = b.body.left; x <= b.body.right; x += 1) if (PW.getOwner(world, x, y) === b.id && (PW.get(world, x, y) & 63) !== M.CORE && (PW.get(world, x, y) & 63) !== M.AIR) return [x, y]; return null; };
const cellOf = (b) => cellOf0(b);
const home = [...ids.values()].find((b) => inTown(b) && !b.plate && !b.ruined && cellOf(b));
const plate = [...ids.values()].find((b) => inTown(b) && b.plate && !b.ruined);
const hc = home && cellOf(home), pc = plate && [Math.round((plate.body.left + plate.body.right) / 2), plate.body.top];
let lineCell = null;
for (let x = town.edge.left; x <= town.edge.right && !lineCell; x += 3) for (let y = gt[x]; y < gt[x] + Li(40); y += 1) if (PW.getOwner(world, x, y) >= 60000) { lineCell = [x, y]; break; }
const r = {
  home: hc ? C.townTake(world, hc[0], hc[1]) : null,
  plate: pc && PW.getOwner(world, pc[0], pc[1]) === plate.id ? C.townTake(world, pc[0], pc[1]) : null,
  line: lineCell ? C.townTake(world, lineCell[0], lineCell[1]) : null,
};
// (rubble set on open ground in the town: loose junk the crew may take)
let rx = -1; for (let x = town.edge.left; x <= town.edge.right && rx < 0; x += 1) if (!PW.getOwner(world, x, gt[x] - 1) && (PW.get(world, x, gt[x] - 1) & 63) === M.AIR && ![...ids.values()].some((b) => b && b.body && !b.plate && x >= b.body.left && x <= b.body.right)) rx = x;
const ry = rx >= 0 ? gt[rx] - 1 : 0;   // (read before the set: the ground line rises onto the rubble)
if (rx >= 0) PW.set(world, rx, ry, M.RUBBLE);
r.rubble = rx >= 0 ? C.townTake(world, rx, ry) : null;
if (rx >= 0) PW.set(world, rx, ry, M.AIR);
// (a building's body lies on the layers (BACK_GRID), never on the world grid the crew works: the ruin check is made on a plate's deck,
// which does lie there - the plate marked ruined, then restored)
if (plate && pc && PW.getOwner(world, pc[0], pc[1]) === plate.id) { const was = plate.ruined; plate.ruined = true; r.ruined = C.townTake(world, pc[0], pc[1]); plate.ruined = was; }
check(r.home !== true && r.plate === false && r.line !== true && r.rubble === true && r.ruined === true,
  `2. what it may take: a standing home's own world cell ${r.home === null ? '- (none on the world grid)' : r.home}, a standing plate's deck ${r.plate}, a line's cell ${r.line}, rubble lying in the town ${r.rubble}, the plate's deck when it is ruined ${r.ruined}`);
// 3. a rubble rise in a street, clear of buildings
// (off the streets: a town's lane keeper regrades its own streets, as it should)
const free = (x) => !(world.buildings || []).some((b) => b && b.body && !b.plate && x >= b.body.left - Li(8) && x <= b.body.right + Li(8)) && !PW.getOwner(world, x, gt[x]) && !(PW.getFlags(world, x, gt[x] - 1) & PW.FLAG.ROAD) && !(PW.getFlags(world, x, gt[x]) & PW.FLAG.ROAD) && (PW.get(world, x, gt[x]) & 63) !== M.ASPHALT && (PW.get(world, x, gt[x] - 1) & 63) === M.AIR;   // (and open air over it: a town's sandbag line lies there, over the ground line)
const way = ways[0];
let sx = -1;
for (const w2 of ways) for (let x = w2.x0 + Li(20); x < w2.x1 - Li(40) && sx < 0; x += Li(4)) { let ok = true; for (let d = -Li(16); d <= Li(24) && ok; d += 1) if (!free(x + d) || Math.abs(gt[x + d] - gt[x]) > 3) ok = false; if (ok) sx = x; }
const worst = (a, b) => { const w = Li(8), base = Math.ceil(w * C.GRADE) + 1; let e = 0; for (let x = a; x + w <= b; x += 1) e = Math.max(e, Math.abs(gt[x + w] - gt[x]) - base); return e; };
// (a rise of SOIL - the ground's own, which no heap physics slumps by itself: rubble piled 16 high came halfway down unaided)
const pile = (x0) => { for (let x = x0; x < x0 + Li(6); x += 1) { const g = gt[x]; for (let y = g - Li(30); y < g; y += 1) PW.set(world, x, y, M.SOIL); } PW.refreshGroundTop && [...Array(Li(6)).keys()].forEach((k) => PW.refreshGroundTop(world, x0 + k)); };
if (sx < 0) check(false, '3. a flat street clear of buildings in the town');
else {
  pile(sx);
  const e0 = worst(sx - Li(16), sx + Li(24));
  let t = 0; while (t < 120 && worst(sx - Li(16), sx + Li(24)) > 0) { steps(1); t += 1; }
  check(e0 > 0 && worst(sx - Li(16), sx + Li(24)) <= 0, `3. a rubble rise piled in a street at x ${sx} (${e0} rows over the grade) laid back in ${t} s`);
  // 4. a battle at it
  const sx2 = sx + Li(12);
  pile(sx2);
  const b0 = worst(sx2 - Li(16), sx2 + Li(24));
  const tw = ways.find((w) => sx2 >= w.x0 && sx2 <= w.x1), g0 = (tw && tw.graded) || 0;
  const men = ['left', 'right'].map((side, i) => PW.troops.create(world, { x: sx2 + (i ? Li(30) : -Li(30)), y: gt[sx2] - 1, side, style: 'modern', facing: 1 }));
  for (let k = 0; k < 15; k += 1) { for (const u of men) { u.hp = Math.max(u.hp || 0, 1e6); u.dead = false; u.order = { type: 'hold' }; } pwApp.stepWorld(60); }
  const b1 = worst(sx2 - Li(16), sx2 + Li(24));
  for (const u of men) { u.dead = true; const i = world.troops.indexOf(u); if (i >= 0) world.troops.splice(i, 1); }
  // (judged by the crew's own moves in this town: a 15-row pillar of soil may settle by itself - s11 - which is the ground's, not the crew's)
  const g1 = (tw && tw.graded) || 0;
  check(b0 > 0 && g1 === g0, `4. with men of both sides at it the crew moves nothing in the town for 15 s (${g1 - g0} cells moved; the rise ${b0} -> ${b1} rows over)`);
  steps(60);
  // 5. the flag off
  const was = PW.TOWN_CREW; PW.TOWN_CREW = false;
  pile(sx);
  const f0 = worst(sx - Li(16), sx + Li(24)); steps(20); const f1 = worst(sx - Li(16), sx + Li(24));
  PW.TOWN_CREW = was;
  check(f0 > 0 && f1 >= f0 - 1, `5. PW.TOWN_CREW off: a rise stays (${f0} -> ${f1} rows over in 20 s)`);
}
info(`crew ${JSON.stringify(world.wayCrew && world.wayCrew.stats).replace(/"/g, '')}`);
if (CGT && cgStep) CGT.step = cgStep;
return { checks };
