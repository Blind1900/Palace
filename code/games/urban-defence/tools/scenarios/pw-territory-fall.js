// The user's 12-18 rule (Checklist turn 267): once every core of a territory is gone it can no longer
// regrow - it falls as a capital does (not only capitals now), claims nothing, grows nothing, and nature
// takes its ruins back. pixel-world.html?mode=game&start=test&side=left&det=1
//  1. a farm town just taking root (its building rising, no core yet) does not fall;
//  2. built, its every core destroyed, it falls; the side's capital stands and the match goes on;
//  3. fallen, it grows nothing more;
//  4. a minute on, plants take root on its rubble (unveiled, growing);
//  5. the user's 12-19: the conqueror takes the land - the other side's capital is seeded over its ruins.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, eng = world.capitalGrowth;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
step(1);
const cap = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'left' && c.start);
check(!!cap && m.phase === 'play', `the left's capital stands and the match is on (${cap ? `at ${cap.x}` : 'none'})`);
if (!cap) return { checks };
// a farm town for the left, a little in front of its capital
let farm = null;
const dir = 1;
// (out past the capital's own claim: land a living capital still claims is not the taker's to seed - s11's farm at 3 lots out
// stood in it; the five mountains moved the bases' ground, 12-19)
for (let k = 20; k <= 60 && !farm; k += 1) {
  const x = Math.round(cap.edge.right + dir * k * PW.sc(60));
  // (alone: no other town's edge within sci(600) - land a living town claims is not the taker's to seed, s3's farm 10 beside it)
  if (eng.cities.some((c) => c.edge && x + PW.sci(600) >= c.edge.left && x - PW.sci(600) <= c.edge.right)) continue;
  const r = eng.drop(x, 'farm', m.sides.left.style, 'left', {});
  if (r && r.ok && r.city) farm = r.city;
}
check(!!farm, `a left farm town takes root (${farm ? `at ${farm.x}` : 'none'})`);
if (!farm) return { checks };
const ids = () => new Map(world.buildings.map((b) => [b.id, b]));
step(2);
check(!farm.fallen, `1. just taking root - no living core yet (${G.buildingsOf(farm, ids()).filter((b) => G.livingCore(b, world)).length} living) - it does not fall`);
for (let s = 0; s < 240 && !G.buildingsOf(farm, ids()).some((b) => G.livingCore(b, world)); s += 1) step(1);
const built = G.buildingsOf(farm, ids()).some((b) => G.livingCore(b, world));
check(built, 'the farm town has a living core');
if (!built) return { checks };
step(3);
// raze it: every cell of its buildings and their cores gone, and its ground left a rubble heap
// (the whole TERRITORY: every left town overlapping the farm's ground falls with it - a second farm town grown
// over its edge holds the land otherwise, and no conqueror takes ground a living town holds, s3's farm 10)
const mates = eng.cities.filter((c) => c !== farm && !c.start && c.faction === 'left' && c.edge && c.edge.right >= farm.edge.left - PW.sci(60) && c.edge.left <= farm.edge.right + PW.sci(60));
const bs = [farm, ...mates].flatMap((c) => G.buildingsOf(c, ids()));
for (const c of mates) c.hadCore = true;   // (razed with it: one still taking root falls too, its claim with it)
const L0 = Math.min(...bs.map((b) => b.body.left)), R0 = Math.max(...bs.map((b) => b.body.right));
for (const b of bs) {
  const grids = PW.gridOf && PW.gridOf(world, b) !== world ? [PW.gridOf(world, b), world] : [world];
  for (const g of grids) {
    for (let y = b.body.top - 4; y <= b.ground + 60; y += 1) for (let x = b.body.left - 4; x <= b.body.right + 4; x += 1) {
      const id = PW.get(g, x, y) & PW.ID_MASK;
      if (id === PW.M.CORE || (PW.getOwner(g, x, y) === b.id && y < b.ground)) { PW.set(g, x, y, PW.M.AIR); PW.setOwner(g, x, y, 0); }
    }
    for (const c of b.cores || []) for (let dy = -16; dy <= 16; dy += 1) for (let dx = -16; dx <= 16; dx += 1) {
      if ((PW.get(g, c.x + dx, Math.round(c.y) + dy) & PW.ID_MASK) === PW.M.CORE) PW.set(g, c.x + dx, Math.round(c.y) + dy, PW.M.AIR);
    }
  }
  b.ruined = true;
}
for (let x = L0; x <= R0; x += 1) {
  PW.refreshGroundTop(world, x);
  const g = world.groundTop[x];
  for (let d = 1; d <= PW.sci(3); d += 1) if (PW.mat.open[PW.get(world, x, g - d) & 63]) PW.set(world, x, g - d, PW.M.RUBBLE);
  PW.refreshGroundTop(world, x);
}
// (the takeover's clock held back till nature's check is done - the conqueror's capital clears what grew in its
// lot; its ground stays held for it meanwhile)
PW.TAKEOVER_AFTER = 125;
step(2);
check(farm.fallen === true, `2. its every core destroyed: it falls (fallen ${farm.fallen})`);
check(!cap.fallen && !m.over, 'the capital stands, the match goes on');
check(m.log.some((l) => /will not regrow/.test(l.text)), 'everyone is told it will not regrow');
const lots = () => [farm.main, ...farm.rings.left, ...farm.rings.right].filter(Boolean).length;
const lots0 = lots(), lvl0 = farm.level, before = new Set(world.flora || []);
step(55);
check(lots() === lots0 && farm.level === lvl0, `3. fallen, it grows nothing (lots ${lots0} -> ${lots()}, level ${lvl0} -> ${farm.level})`);
// (by record: plants elsewhere are felled meanwhile, so the list shrinks as well as grows - and every plant that took root
// on the ruins in the minute counts, one a falling heap or a shell took again too: s3's ruins at 2569..2765 rooted 2 still
// standing at the minute's end with the respawn hold's world, 12-19)
const rooted = new Set();
for (let k = 0; k < 60; k += 1) { step(1); for (const r of world.flora || []) if (!before.has(r) && r.anchorX >= farm.edge.left && r.anchorX <= farm.edge.right) rooted.add(r); }
const grown = [...rooted];
// (two or more: a ruin's span of 200 cells grows a bush or two in a minute - s11 rooted 2 with the outer outposts gone, 12-19)
check(grown.length >= 2, `4. nature takes its ruins back: ${grown.length} plants rooted on its ruins ${farm.edge.left}..${farm.edge.right} a minute on (${grown.map((r) => r.type).join(', ')})`);
let taker = null;
for (let k = 0; k < 90 && !taker; k += 1) { step(1); if (farm.takenOver && farm.takenOver.by) taker = eng.cities.find((c) => c.id === farm.takenOver.by); }
const tk = farm.takenOver;
check(!!taker && taker.faction === 'right' && Math.abs(taker.x - farm.x) < PW.sci(400),
  `5. the conqueror takes the land: the RIGHT's capital seeded over its ruins (${taker ? `#${taker.id} ${taker.faction} at ${taker.x}` : `none - ${tk ? tk.gaveUp || tk.why || 'waiting' : 'no takeover'}`})`);
PW.TAKEOVER_AFTER = undefined;
return { checks };
