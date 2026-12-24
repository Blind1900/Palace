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
  // (SAMPLED AT THE PUSH'S OWN ORDER - the Checklist's 12-24, after three margin fixes to this count in one day: the push re-orders every
  // WIN_EVERY (20 s), and a count read between its orders met units that came or were handed back since - a squad bought on its tick, men
  // at the seat back on 'auto' after their core. Now the check waits for the push's next order and reads at once: of the right's field
  // units that were there when it gave it - those its rule leaves out (a lift plan, hacking, breaching) aside - 90% on the seat's core)
  const w0 = brain.winAt;
  for (let t = 0; t < 60 * 30 && brain.winAt === w0; t += 1) { killLeft(); pwApp.stepWorld(1); }
  const orderAt = m.clock - 1 / 60;
  const right = G.unitsOf(m, 'right').filter(loose).filter((u) => !u.liftPlan && u.game.order.type !== 'hack' && !u.game.breach && !((u.game.born ?? -Infinity) >= orderAt));
  const onSeat = right.filter((u) => u.pushing && u.game.order.type === 'attack' && u.game.order.core);
  check(on && brain.winAt !== w0 && onSeat.length >= Math.ceil(right.length * 0.9), `the enemy's army gone, the right PUSHES on its seat: at its order (clock ${Math.round(m.clock)}) ${onSeat.length} of its ${right.length} field units sent at the left seat's main core, group walk off (${brain.last})`);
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
