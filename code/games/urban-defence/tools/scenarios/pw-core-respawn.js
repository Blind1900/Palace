// THE RESPAWN DELAY (the user's 12-19, Checklist turn 300 (4)): a building whose cores are laid open - shot
// open, wrecked, ruined - or one of whose cores dies keeps them out of their vaults a while, to be shot:
//  1. a town's building falls: its core comes out over the ruin and b.coresBackAt is set 60 s on (RESPAWN_RING);
//     it is not home before then;
//  2. a city's MAIN falls: 120 s (RESPAWN_MAIN);
//  3. PW.RESPAWN_DELAY = false: no hold is set.
// --page=pixel-world.html --params=mode=game&start=watch&det=1
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
pwApp.stepWorld(120);
const CG = world.capitalGrowth;
const sealed = (k) => k.vault && !k.dead && !k.orb && !k.lost && !k.breach && !k.standing;
const mains = new Set((CG.cities || []).filter((c) => c.main && c.main.owner).map((c) => c.main.owner));
const standing = (b) => b && !b.ruined && !b.plate && b.body && !b.underConstruction && !b.accrete && (b.cores || []).some(sealed);
// (a building falls: its frame over its ground taken out of its grid, the vault and the cores left - pw-cores lays a ruin open)
const fall = (b) => {
  const G = PW.gridOf ? PW.gridOf(world, b) : world;
  for (let y = b.body.top - sci(4); y < b.ground - sci(2); y += 1) for (let x = b.body.left; x <= b.body.right; x += 1) {
    const m = PW.get(G, x, y) & PW.ID_MASK;
    if (m && m !== PW.M.CORE && PW.getOwner(G, x, y) === b.id) { PW.set(G, x, y, PW.M.AIR); PW.setOwner(G, x, y, 0); }
  }
  b.health = 0; b.ruined = true;
};
const opened = (b) => {
  const at = world.tick || 0;
  fall(b);
  let t = 0;
  for (; t < 60 * 5 && !b.coresBackAt; t += 1) pwApp.stepWorld(1);
  return { held: b.coresBackAt ? (b.coresBackAt - at) / 60 : -1, at };
};
const notHome = (b, until) => {
  const core = b.cores.find((k) => !k.orb && !k.standing && !k.dead);
  let homeAt = -1;
  for (let k = 0; (world.tick || 0) < until + 60 && homeAt < 0 && core && !core.dead; k += 1) { pwApp.stepWorld(10); if (core.settled) homeAt = world.tick || 0; }
  return { core, homeAt };
};
// 1. a ring building
{
  const b = (world.buildings || []).filter((q) => standing(q) && !mains.has(q.id)).sort((p, q) => p.id - q.id)[0];
  if (!b) check(false, 'a standing town building with a sealed core');
  else {
    const { held, at } = opened(b);
    check(Math.abs(held - 60) <= 1, `1. a town building falls (#${b.id} ${b.type}): its cores held out ${held.toFixed(1)} s (60)`);
    const { core, homeAt } = notHome(b, b.coresBackAt || at);
    check(!!core && (homeAt < 0 || homeAt >= b.coresBackAt), `   and its core is not home before then (${!core ? 'no core' : homeAt < 0 ? 'still out' : `home at ${((homeAt - at) / 60).toFixed(1)} s`})`);
  }
}
// 2. a city's main
{
  const b = (world.buildings || []).filter((q) => standing(q) && mains.has(q.id)).sort((p, q) => p.id - q.id)[0];
  if (!b) check(false, `a standing city main with a sealed core (${mains.size} mains)`);
  else {
    const { held } = opened(b);
    check(Math.abs(held - 120) <= 1, `2. a city's main falls (#${b.id} ${b.type}): its cores held out ${held.toFixed(1)} s (120)`);
  }
}
// 3. switched off
{
  PW.RESPAWN_DELAY = false;
  const b = (world.buildings || []).filter((q) => standing(q) && !mains.has(q.id) && !q.coresBackAt).sort((p, q) => q.id - p.id)[0];
  if (!b) info('3. no second town building to fall');
  else {
    fall(b);
    pwApp.stepWorld(120);
    check(!b.coresBackAt, `3. PW.RESPAWN_DELAY = false: a falling building gets no hold (#${b.id}: ${b.coresBackAt || 'none'})`);
  }
  PW.RESPAWN_DELAY = undefined;
}
return { checks };
