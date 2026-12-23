// THE STANDOFF BREAK (PW.STANDOFF_BREAK - the Checklist's go 12-23, board/WINNER-FORT-RELEASE-STANDOFF-PLAN-ps.md fix 2; PS; run with
// mode=game&start=watch&det=1): the proof round on b995dcd ended with the armies holding at each other's line - s3 a troop front and a
// tank front 223 apart for 15 minutes on open ground. A computer side whose army's body has not moved on by STALE_GAIN in STANDOFF_FOR s,
// the enemy's body facing it within FACE, SURGES: every field unit of it within SURGE_NEAR of its body ordered at once to attack on
// toward the enemy's starting seat, for SURGE_FOR s, then back to 'auto'; and not again for STANDOFF_AGAIN s.
// The test: both armies set down facing each other on a flat stretch of open ground; the right's mark aged past STANDOFF_FOR.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match(), G = PW.game;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
const view = async (name, x, y, z) => { pwApp.focus(x, y, z); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name)); };
step(60);
const W = world.width, sc = PW.sc;
// (a flat dry stretch: the ground within sc(16) over sc(1400) round it, no water on it - looked for out from a third of the map)
let X = null;
for (let x = Math.round(W * 0.3); x < W * 0.7 && X === null; x += sc(50)) {
  let lo = Infinity, hi = -Infinity, wet = false;
  for (let u = x - sc(700); u <= x + sc(700); u += sc(10)) { const g = world.groundTop[u]; lo = Math.min(lo, g); hi = Math.max(hi, g); if ((PW.get(world, u, g - 1) & 63) === PW.M.WATER) wet = true; }
  if (!wet && hi - lo <= sc(16)) X = x;
}
const brain = m.sides.right.ai && m.sides.right.ai.brain;
if (X === null || !brain) check(false, `a flat stretch to set the armies on (${X}) and the right's computer (${!!brain})`);
else {
  // (alive the while - the rule asked is the order, not their surviving the fight: at 100 s on, s7, all 10 were dead)
  // (each side's army for the test: 8 men and 2 tanks of its own made there - a minute in, neither side has fielded its army yet - and
  // every field unit it has set down beside them: the left's at X - sc(200).., the right's at X + sc(150)..)
  for (const side of ['left', 'right']) {
    const st = m.sides[side], style = st.style || 'modern', base = side === 'left' ? X - sc(200) : X + sc(150);
    for (let i = 0; i < 8; i += 1) { const x = Math.round(base + i * sc(5)), u = PW.troops.create(world, { x: x + 0.5, y: world.groundTop[x] - 1, side, style, facing: st.dir }); if (u) { u.game = { side, kind: 'trooper', base: 0, order: { type: 'auto' }, goal: null, born: m.clock }; u.hp = 1e6; } }
    for (let i = 0; i < 2; i += 1) { const x = Math.round(base + sc(60) + i * sc(40)), u = PW.tanks.create(world, { x, side, style, facing: st.dir }); if (u) { u.game = { side, kind: 'tank', base: 0, order: { type: 'auto' }, goal: null, born: m.clock }; u.hp = 1e6; } }
  }
  // (every field unit of both sides set down there: the left's at X - sc(200)..X - sc(150), the right's at X + sc(150)..X + sc(200))
  const field = (u) => !u.dead && u.game && !u.building && !u.mount && u.kind !== 'jet' && u.kind !== 'defence' && !u.inside && !u.riding;
  const put = (u, x) => { u.x = x + 0.5; u.y = world.groundTop[x] - 1; u.vx = 0; u.vy = 0; u.route = null; u.onGround = true; u.fallFrom = u.y; };
  for (const side of ['left', 'right']) {
    const us = G.unitsOf(m, side).filter(field), base = side === 'left' ? X - sc(200) : X + sc(150);
    us.forEach((u, i) => put(u, Math.round(base + (i % 10) * sc(5))));
    G.order(m, us, { type: 'hold' }); G.order(m, us, { type: 'auto' });
  }
  const right = G.unitsOf(m, 'right').filter(field);
  info(`set down at ${X}: left ${G.unitsOf(m, 'left').filter(field).length}, right ${right.length} field units`);
  // 1. the mark aged past STANDOFF_FOR with the right's body where it stands: its next look surges
  const s0 = brain.surges || 0;
  let surged = null;
  for (let t = 0; t < 20 && surged === null; t += 1) {
    const xs = right.filter((u) => !u.dead).map((u) => u.x).sort((a, b) => a - b);
    brain.standMark = { x: xs.length ? xs[xs.length >> 1] : X, at: m.clock - 1000 }; brain.surgeAt = 0;
    step(1);
    if ((brain.surges || 0) > s0) surged = right.filter((u) => !u.dead && u.game.surge > 0 && u.game.order.type === 'attack');
  }
  check(surged !== null && surged.length >= Math.max(1, Math.floor(right.filter((u) => !u.dead).length * 0.5)), `held facing the enemy past the standoff time, the right SURGES: ${surged ? surged.length : 0} of its ${right.filter((u) => !u.dead).length} field units ordered on to the enemy seat at once (${brain.last})`);
  // 2. not again within STANDOFF_AGAIN s, and the surge's units back on 'auto' after SURGE_FOR s
  if (surged) {
    const s1 = brain.surges;
    brain.standMark = { x: X, at: m.clock - 1000 };
    step(100);
    const back = surged.filter((u) => !u.dead && u.game.order.type === 'auto').length, alive = surged.filter((u) => !u.dead).length;
    check(brain.surges === s1 && back === alive, `one surge a STANDOFF_AGAIN: no second within it (${brain.surges - s1} more); its units back on 'auto' after the surge (${back} of ${alive})`);
  }
  await view('standoff-surge', X, world.groundTop[X] - 30, 4);
  // 3. off: PW.STANDOFF_BREAK = false - no surge however long the hold
  PW.STANDOFF_BREAK = false;
  const s2 = brain.surges || 0; brain.standMark = { x: X, at: m.clock - 1000 }; brain.surgeAt = 0;
  step(10);
  check((brain.surges || 0) === s2, `with PW.STANDOFF_BREAK off no surge (${(brain.surges || 0) - s2})`);
  PW.STANDOFF_BREAK = undefined;
}
return { checks, shots };
