// THE BUILDER BRAIN (the user's 12-19 prompted options: seeds and defences build themselves for the person's side too - WGM's
// auto-builder runs PW.ai.create(match, side, { builder: true, reserve })): it plants seeds and sets defences, sends no unit, buys no
// level; and it never spends below its reserve.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const { world } = pwApp;
const m = pwApp.match(), G = PW.game;
// (the left's own computer stood down: only the builder acts for it)
m.sides.left.controller = 'held'; m.sides.left.ai = null;
const run = (reserveHm, secs) => {
  world.stock.left.hm = 3000; world.stock.left.sm = 600;
  const units0 = G.unitsOf(m, 'left').filter((u) => !u.building && !u.mount).length;
  const b = PW.ai.create(m, 'left', { builder: true, reserve: () => reserveHm });
  let least = Infinity;
  for (let s = 0; s < secs * 4; s += 1) { b.step(0.25); pwApp.stepWorld(15); least = Math.min(least, G.purse(m, 'left').hm); }
  const units = G.unitsOf(m, 'left').filter((u) => !u.building && !u.mount && !u.dead).length;
  return { seeds: b.brain.seeds || 0, turrets: b.brain.turrets || 0, artillery: b.brain.artillery || 0, units: units - units0, least, hm: G.purse(m, 'left').hm };
};
pwApp.stepWorld(60 * 20);
const a = run(0, 150);
check(a.seeds + a.turrets + a.artillery >= 1, `the builder plants seeds and sets defences by itself (seeds ${a.seeds}, turrets ${a.turrets}, artillery ${a.artillery} in 150 s)`);
check(a.units <= 0, `and sends no unit of its own (${a.units} more in the field)`);
const b = run(2900, 90);
// (what its income adds over the reserve it may spend - never the reserve itself)
check(b.least >= 2900, `with a reserve of 2900 of its 3000 HM it never spends below it (seeds ${b.seeds}, turrets ${b.turrets}, artillery ${b.artillery}; its purse at least ${Math.round(b.least)})`);
return { checks };
