// WARZONES (the user's 12-13; design accepted 12-14): land the war has scarred - scorched, ash, or heaped
// with debris - takes no population building and no farm until nature has grown back over it; military
// seeds build there, and a winner's capital over the ruins is exempt. On an open spot a capital seed
// would take:
//   1. scorched, a capital and a farm seed are refused (the reason given), a military seed is not,
//      and a capital over the ruins (overRuins) is not;
//   2. nature heals it: pw-life's lane fades the scorch and the seed takes again - the time measured;
//   3. a debris heap over WAR_SHARE of the look refuses it; a few stray grains do not;
//   4. the heap weathers into the land and the seed takes again - the time measured.
// Layers on (the runner passes BACK_GRID:1).
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const CG = world.capitalGrowth, M = PW.M, W = world.width;
const sci = PW.sci;
pwApp.stepWorld(60);
// an open spot: a capital seed takes, with nothing standing within a wide berth
let X = -1;
for (let x = sci(1200); x < W - sci(1200) && X < 0; x += sci(40)) {
  const r = CG.canDrop(x, 'capital', 'modern', 'left');
  if (!r.ok || r.waiting) continue;
  let clear = true;
  for (let d = -sci(200); d <= sci(200) && clear; d += 1) if (PW.getOwner(world, x + d, world.groundTop[x + d])) clear = false;
  if (clear) X = x;
}
check(X > 0, `an open spot a capital seed takes (x ${X})`);
if (X > 0) {
  const span = sci(110);
  // (healed: no warzone in the test's wide look NOR in the seed's own - its body and a lot gap, a
  // narrower look where a heap's share reads higher)
  const clean = () => !CG.warzone(X - span, X + span) && !CG.canDrop(X, 'capital', 'modern', 'left').war;
  const surfaceCells = (fn) => { for (let x = X - span; x <= X + span; x += 1) { const g = world.groundTop[x]; for (let d = 0; d < sci(4); d += 1) fn(x, g + d); } };
  // 0. a small scar - a handful of scorched columns - is no warzone (the user's 12-14: scorch counts
  // like debris, by its share of the look)
  for (let x = X - sci(4); x <= X + sci(4); x += 1) { const g = world.groundTop[x]; for (let d = 0; d < 2; d += 1) PW.setFlag(world, x, g + d, PW.FLAG.SCORCH); }
  check(!CG.warzone(X - span, X + span), 'a small scorch scar is no warzone');
  // (and a few stray grains of debris, on the same fresh land - after a heal, what is left of the
  // scorch under the share is counted with them)
  for (let x = X - span; x <= X + span; x += sci(30)) { const g = world.groundTop[x]; if ((PW.get(world, x, g - 1) & 63) === M.AIR) PW.set(world, x, g - 1, M.DEBRIS, { quiet: true }); }
  check(!CG.warzone(X - span, X + span), 'a few stray grains of debris are no warzone');
  // 1. scorched, as a missile salvo leaves it
  surfaceCells((x, y) => { if (!PW.getOwner(world, x, y) && PW.mat.terrain[PW.get(world, x, y) & 63]) PW.setFlag(world, x, y, PW.FLAG.SCORCH); });
  const cap = CG.canDrop(X, 'capital', 'modern', 'left'), farm = CG.canDrop(X, 'farm', 'modern', 'left');
  const mil = CG.canDrop(X, 'military', 'modern', 'left'), ruins = CG.canDrop(X, 'capital', 'modern', 'left', { overRuins: 99 });
  check(!cap.ok && cap.war && /warzone/.test(cap.note) && !farm.ok && farm.war, `scorched land refuses a capital and a farm seed, with the reason ("${cap.note}")`);
  check(mil.ok, `a military seed builds on it (${mil.note || 'ok'})`);
  check(ruins.ok || !ruins.war, `a capital raised over the ruins is exempt (${ruins.ok ? 'ok' : ruins.note})`);
  // 2. nature heals it
  let healed = -1;
  for (let s = 1; s <= 15 * 60 && healed < 0; s += 1) {
    pwApp.stepWorld(60);
    if (s % 10 === 0 && clean()) healed = s;
  }
  info(`scorch healed (no warzone by share in the wide look nor the seed's own) after ${healed < 0 ? '>15 min' : (healed / 60).toFixed(1) + ' min'}`);
  check(healed > 0, `nature grows back over scorched land within 15 game minutes (${healed < 0 ? 'not yet' : (healed / 60).toFixed(1) + ' min'})`);
  // 3. a debris heap
  const heap = (rows) => { for (let x = X - sci(30); x <= X + sci(30); x += 1) { const g = world.groundTop[x]; for (let d = 1; d <= rows; d += 1) if ((PW.get(world, x, g - d) & 63) === M.AIR) PW.set(world, x, g - d, M.RUBBLE, { quiet: true }); PW.refreshGroundTop(world, x); } };
  heap(sci(6));
  const h = CG.canDrop(X, 'capital', 'modern', 'left');
  check(!h.ok && h.war, `a rubble heap refuses a capital seed (${h.note})`);
  // 4. the heap weathers into the land
  let weathered = -1;
  for (let s = 1; s <= 20 * 60 && weathered < 0; s += 1) {
    pwApp.stepWorld(60);
    if (s % 10 === 0 && clean()) weathered = s;
  }
  info(`rubble heap weathered into the land after ${weathered < 0 ? '>20 min' : (weathered / 60).toFixed(1) + ' min'}`);
  check(weathered > 0, `the rubble heap weathers into the land within 20 game minutes (${weathered < 0 ? 'not yet' : (weathered / 60).toFixed(1) + ' min'})`);
  // (only the warzone verdict: in twenty minutes a town may have grown over the spot and claimed it)
  const after = CG.canDrop(X, 'capital', 'modern', 'left');
  check(!after.war, `the healed land is no warzone any more (${after.ok ? 'a capital seed takes' : after.note})`);
}
return { checks };
