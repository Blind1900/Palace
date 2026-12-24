// THE WIN PUSH (PW.WIN_PUSH - the Checklist's go 12-23, board/WIN-CLOCK-PUSH-PLAN-ps.md; PS; run with mode=game&start=watch&det=1): a
// computer side whose enemy's field army is SMALL for WIN_HOLD s pushes - every WIN_EVERY s every field unit of it at the enemy's
// starting seat's main core, no muster, no group walk; it ends when the enemy fields an army again (past twice the threshold, near
// its seat) and starts again when that one is gone; with PW.WIN_PUSH = false, none.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match(), G = PW.game;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
const view = async (name, x, y, z) => { pwApp.focus(x, y, z); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name)); };
const sc = PW.sc;
const loose = (u) => !u.dead && u.game && !u.building && !u.mount && u.kind !== 'jet' && u.kind !== 'defence' && !u.inside && !u.riding;
const brain = m.sides.right.ai && m.sides.right.ai.brain;
step(60 * 5);
const cap = (world.capitalGrowth.cities || []).find((c) => c.kind === 'capital' && c.faction === 'left' && c.start && !c.fallen);
if (!brain || !cap) check(false, `the right's computer (${!!brain}) and the left's starting seat (${!!cap})`);
else {
  // (the right's army for the test - kept alive the while: the rule asked is the order, not their surviving)
  const style = m.sides.right.style || 'modern', X = Math.round(cap.x + sc(4000));
  for (let i = 0; i < 10; i += 1) { const x = X + i * sc(6), u = PW.troops.create(world, { x: x + 0.5, y: world.groundTop[x] - 1, side: 'right', style, facing: -1 }); if (u) { u.game = { side: 'right', kind: 'trooper', base: 0, order: { type: 'auto' }, goal: null, born: m.clock }; u.hp = 1e6; } }
  for (let i = 0; i < 2; i += 1) { const x = X + sc(80) + i * sc(40), u = PW.tanks.create(world, { x, side: 'right', style, facing: -1 }); if (u) { u.game = { side: 'right', kind: 'tank', base: 0, order: { type: 'auto' }, goal: null, born: m.clock }; u.hp = 1e6; } }
  // 1. the left's field army put out: within WIN_HOLD + two looks every field unit of the right is on the left seat's main core
  const killLeft = () => { for (const u of G.unitsOf(m, 'left')) if (loose(u)) { u.hp = 0; u.dead = true; } };
  killLeft();
  let on = false;
  for (let s = 0; s < 90 && !on; s += 1) { killLeft(); step(1); on = !!brain.winOn; }
  // (the left kept without an army the while: on s11 it fielded a fresh one by its seat inside 25 s, which rightly ends the push - see 2)
  for (let s = 0; s < 25; s += 1) { killLeft(); step(1); }
  // (counted as the push counts - board/WIN-PUSH-CHECK-MARGIN-ps.md, the Checklist's ride 12-24: the units it leaves out by its own rule -
  // on a lift plan, hacking, breaching - not in it; and a pushing unit AT the seat - within sc(400) of its main building, its core reached,
  // handed back to 'auto' by the siege till the push's next order - on it. WGM's b79 on s3: 26 of 30, 3 such at the seat and 1 on a lift)
  const mb = cap.main && cap.main.placed ? (world.buildings || [])[cap.main.owner - 1] : null;
  const atSeat = (u) => (mb && mb.body ? u.x > mb.body.left - sc(400) && u.x < mb.body.right + sc(400) : Math.abs(u.x - cap.x) <= sc(400));
  // (and a unit come since its last order - bought, out of a bay - is not in it till its next, WIN_EVERY (20 s) on: s7 on 73ef3bda, a
  // squad bought at 352, the push's order at 352, its next at 372 - 21 of 24 at the sample)
  const lastOrder = (brain.winAt || 0) - 20;
  const right = G.unitsOf(m, 'right').filter(loose).filter((u) => !u.liftPlan && u.game.order.type !== 'hack' && !u.game.breach && !((u.game.born ?? -Infinity) >= lastOrder));
  const onSeat = right.filter((u) => u.pushing && ((u.game.order.type === 'attack' && u.game.order.core) || atSeat(u)));
  check(on && onSeat.length >= Math.ceil(right.length * 0.9), `the enemy's army gone, the right PUSHES on its seat: ${onSeat.length} of its ${right.length} field units on the left seat's main core or at the seat (${onSeat.filter((u) => !(u.game.order.type === 'attack' && u.game.order.core)).length} there, their core reached), group walk off (${brain.last})`);
  // 2. the left fields an army again by its seat: the push ends; that one gone, it starts again
  if (on) {
    // (the threshold as the rule counts it: the right's WHOLE army - riders and men in buildings too, pw-ai's winPush since the 12-23 levy
    // fix - and the wave well past twice it: a wave of twice the LOOSE count + 2 (16, against 2 x 8 once the right's whole army reached 38
    // as it built) stood at or under the line and the push held on s3 at d7f29857 - the test's margin, not the rule)
    const whole = G.unitsOf(m, 'right').filter((u) => !u.dead && !u.building && !u.mount && u.kind !== 'defence' && u.kind !== 'jet');
    const most = Math.max(4, Math.round(whole.length * 0.2)), wave = [];
    info(`the right's army: ${right.length} loose, ${whole.length} whole; the threshold ${most}, the wave ${3 * most + 4}`);
    const lx = Math.round(cap.x + sc(200));
    for (let i = 0; i < 3 * most + 4; i += 1) { const x = lx + i * sc(6), u = PW.troops.create(world, { x: x + 0.5, y: world.groundTop[x] - 1, side: 'left', style: m.sides.left.style || 'modern', facing: 1 }); if (u) { u.game = { side: 'left', kind: 'trooper', base: 0, order: { type: 'hold' }, goal: null, born: m.clock }; u.hp = 1e6; wave.push(u); } }
    // (a levy that stands under WIN_HOLD does NOT end it - 15 s on the push is still on - one that stands past it does)
    for (let s = 0; s < 15; s += 1) step(1);
    const brief = !!brain.winOn;
    for (let s = 0; s < 60 && brain.winOn; s += 1) step(1);
    const ended = !brain.winOn;
    for (const u of wave) { u.hp = 0; u.dead = true; }
    let again = false;
    // (or the match won by it meanwhile - its seat taken: the brain looks no more, the clock stops. s11 on WGM's 6c0ea780: the left's
    // army 0, its capital over the ruins at clock 422, the push never "again" - the push had won; the test's margin, not the rule)
    for (let s = 0; s < 90 && !again; s += 1) { killLeft(); step(1); again = !!brain.winOn || (m.over && m.winner === 'right'); }
    check(brief, `a counter-wave by the seat standing under the hold (15 s) does not end the push: on ${brief}`);
    check(ended && again, `a counter-wave of ${wave.length} by the seat ends the push (${ended}); that wave gone, the push starts again (${again}${m.over ? ', the match won by ' + m.winner : ''}) - pushes ${brain.winPushes}`);
  }
  await view('win-push', X - sc(200), world.groundTop[X] - 30, 3);
  // 3. off: PW.WIN_PUSH = false - no push however small the enemy
  PW.WIN_PUSH = false;
  brain.winOn = false; brain.winSmall = null;
  const p0 = brain.winPushes || 0;
  for (let s = 0; s < 60; s += 1) { killLeft(); step(1); }
  check((brain.winPushes || 0) === p0 && !brain.winOn, `with PW.WIN_PUSH off no push (${(brain.winPushes || 0) - p0})`);
  PW.WIN_PUSH = undefined;
}
return { checks, shots };
