// EXPOSED CORES FIRST (the user's 12-21 live report: 'units are still ignoring exposed enemy cores. They should be prioritized to be
// destroyed before they progress forward. Units will go out of their way to destroy enemy cores the most efficient way given their
// circumstances'; PS; run with mode=game&start=watch&det=1): a left core laid open (its vault breached - any hit kills it).
//   1. the computer's men by it - BEHIND them on their way to the foe, so the front-first rule (5d3a73a) passes it by - are sent at it
//      all the same, the nearest few, within seconds;
//   2. a PERSON's side - its chair taken: its brain only builds, and before this its men never went for a core at all - its free men
//      by it are sent at it too; one the person ordered elsewhere is left to the person.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const m = pwApp.match(), G = PW.game;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
step(150);
const ids = new Map((world.buildings || []).filter(Boolean).map((b) => [b.id, b]));
const breached = (b, k) => !!(k.breach || b.coresOpen);
// (a left building, not a capital's, a living core in a vault, laid open now - as rounds and grenades lay one open)
let target = null;
for (const b of world.buildings || []) {
  if (!b || !b.body || b.plate || (b.faction || b.side) !== 'left' || b.ruined || !b.cores) continue;
  const k = b.cores.find((q) => !q.dead && !q.lost && !q.orb && !q.standing);
  if (!k || !world.cores || !world.cores.open || !world.cores.open(b, k)) continue;
  target = { b, k }; break;
}
check(!!target && breached(target.b, target.k), `a left core laid open (${target ? `building #${target.b.id} ${target.b.type}, core at ${Math.round(target.k.x)},${Math.round(target.k.y)}` : 'none'})`);
if (!target) return { checks };
const { b, k } = target;
const style = (side) => (m.sides[side] && m.sides[side].style) || 'modern';
const put = (side, x, order = { type: 'auto' }) => {
  const gx = Math.round(x), y = world.groundTop[gx] - 1;
  const u = PW.troops.create(world, { x: gx + 0.5, y, side, style: style(side), facing: side === 'left' ? 1 : -1 });
  if (!u) return null;
  u.game = { side, kind: 'trooper', base: 0, order, goal: null, born: m.clock };
  return u;
};
const onIt = (u) => u && !u.dead && u.game.order.type === 'attack' && u.game.order.core && u.game.order.core.building === b.id;
const sees = () => { if (PW.vision && PW.vision.grant) { PW.vision.grant(world, 'right', 'left', 3); PW.vision.refresh(world, 'right'); } };
// 1. the computer's: three men a little WEST of it - behind them, the right going west
{
  const men = [0, 1, 2].map((i) => put('right', k.x - PW.sc(260) - PW.sc(i * 12))).filter(Boolean);
  sees();
  let at = null;
  for (let t = 0; t < 12 && at === null; t += 1) { step(1); if (men.some(onIt)) at = t + 1; }
  check(men.filter(onIt).length >= 1, `the computer's men with it behind them (${PW.sc(260)} cells west of it) are sent at it: ${men.filter(onIt).length} of ${men.length}${at ? `, ${at} s on` : ''}`);
  for (const u of men) u.dead = true;
  step(1);
}
// 2. the person's side: the right's chair taken - its free men by it are sent at it; the one the person ordered keeps the order
{
  G.takeOver(m, 'right');
  const ahead = [0, 1].map((i) => put('right', k.x + PW.sc(220) + PW.sc(i * 12))).filter(Boolean);
  const mine = put('right', k.x + PW.sc(240), { type: 'move', x: k.x + PW.sc(900) });
  sees();
  let at = null;
  for (let t = 0; t < 12 && at === null; t += 1) { step(1); if (ahead.some(onIt)) at = t + 1; }
  check(ahead.filter(onIt).length >= 1, `the person's free men by it are sent at it too: ${ahead.filter(onIt).length} of ${ahead.length}${at ? `, ${at} s on` : ''} (the person's side - before, its men never went for a core)`);
  check(mine && mine.game.order.type === 'move', `and the man the person ordered elsewhere keeps the person's order (${mine ? mine.game.order.type : '-'})`);
}
return { checks };
