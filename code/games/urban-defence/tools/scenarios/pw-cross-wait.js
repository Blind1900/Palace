// CROSS_WAIT (the Checklist's go 12-24, the lake ruling's ask; PS; run with mode=game&start=watch&det=1): men of the computer's
// WAITING at a lake's bank - noWay, deep water just ahead on their way (LAKE_WAIT stops them on the bank) - ask for a bridge there:
// CROSS_WAIT_MEN of them for CROSS_WAIT_FOR s. s7 on b0239d7e: 27 men stood in the water at 7,000 at minute 30, and no bridge was ever
// asked - the stalled men's ask looks along a route, and they had none. Here: a lake of the world with no bridge over it, five of the
// right's men on its east bank sent across; within 70 s a bridge asked there; flag off, none.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, M = PW.M, sc = PW.sc;
const step = (s, each) => { for (let k = 0; k < s; k += 1) { pwApp.stepWorld(60); if (each && each(k)) return k + 1; } return s; };
step(60 * 2);
const brain = m.sides.right.ai && m.sides.right.ai.brain, eng = world.capitalGrowth;
const wade = Math.floor(PW.troops.WADE_TO * PW.troops.HEIGHT);
const depth = (x) => { let d = 0; for (let y = world.groundTop[x]; y < world.height && (PW.get(world, x, y) & 63) === M.WATER; y += 1) d += 1; return d; };
// (the lakes: the growth engine's WATER barriers - what requestBridge knows - with no bridge work over them, east of the map's third; the
// one furthest east. Not deeper than a man wades in this world at minute 2 (s7's are not), its middle is dug down to wading + 3 under
// its surface - a lake the men must wait at)
const lakes = (eng && eng.barriers || []).filter((b) => b && b.kind === 'water' && b.x1 - b.x0 >= sc(80));
const free = lakes.filter((l) => !(world.bridgeWorks || []).some((w) => w && w.x1 >= l.x0 && w.x0 <= l.x1) && l.x0 > world.width * 0.3);
info(`water barriers: ${lakes.map((l) => Math.round(l.x0) + '..' + Math.round(l.x1)).join(', ')}; with no bridge: ${free.map((l) => Math.round(l.x0) + '..' + Math.round(l.x1)).join(', ')}`);
if (!brain || !eng || !free.length) { check(false, `the right's computer (${!!brain}), the growth engine (${!!eng}) and a bridgeless lake (${free.length})`); return { checks }; }
const Lb = free.sort((p, q) => q.x1 - p.x1)[0], L = { a: Math.round(Lb.x0), b: Math.round(Lb.x1) };
for (let x = L.a + sc(10); x <= L.b - sc(10); x += 1) {
  const top = world.groundTop[x]; let y = top; while (y < world.height - 2 && (PW.get(world, x, y) & 63) === M.WATER) y += 1;
  for (let yy = y; yy < top + wade + 3 && yy < world.height - 2; yy += 1) PW.set(world, x, yy, M.WATER, { quiet: true });
}
info(`the lake ${L.a}..${L.b}: its middle now ${depth(Math.round((L.a + L.b) / 2))} deep (a man wades ${wade})`);
const trial = (label) => {
  const bank = L.b + sc(50), goal = Math.max(20, L.a - sc(500));
  const men = [];
  for (let i = 0; i < 5; i += 1) {
    const x = Math.round(bank + i * sc(8)), u = PW.troops.create(world, { x: x + 0.5, y: world.groundTop[x] - 1, side: 'right', style: m.sides.right.style || 'modern', facing: -1 });
    if (u) { u.hp = 1e6; u.game = { side: 'right', kind: 'trooper', order: { type: 'auto' }, goal: null, born: m.clock }; men.push(u); }
  }
  G.order(m, men, { type: 'attack', x: goal, y: world.groundTop[goal] - 1 });
  const asks0 = brain.waitAsks || 0, works0 = (world.bridgeWorks || []).length;
  const at = step(80, () => (brain.waitAsks || 0) > asks0);
  const over = (world.bridgeWorks || []).slice(works0).some((w) => w && w.x1 >= L.a && w.x0 <= L.b) || (world.bridgeWorks || []).some((w) => w && w.x1 >= L.a && w.x0 <= L.b);
  info(`${label}: the lake ${L.a}..${L.b}; men at ${men.map((u) => Math.round(u.x) + (u.noWay ? '/noWay' : '') + (u.route ? '/route' : '')).join(' ')}; waitAsks ${asks0} -> ${brain.waitAsks || 0} in ${at} s; a bridge over it ${over}; last '${brain.last}'`);
  for (const u of men) { u.dead = true; const i = world.troops.indexOf(u); if (i >= 0) world.troops.splice(i, 1); }
  return { asked: (brain.waitAsks || 0) > asks0, at, over };
};
const on = trial('flag on');
check(on.asked && on.at <= 70 && on.over, `five of the computer's men waiting at a bridgeless lake's bank: a bridge asked there in ${on.at} s (70 at most), a bridge work over it: ${on.over}`);
// flag off: a fresh lake would be needed for a clean read - this one now has its bridge: the ask is read instead
PW.CROSS_WAIT = false;
const asks1 = brain.waitAsks || 0;
step(70);
check((brain.waitAsks || 0) === asks1, `with PW.CROSS_WAIT off no waiting men's ask (${(brain.waitAsks || 0) - asks1})`);
PW.CROSS_WAIT = undefined;
return { checks, shots: [] };
