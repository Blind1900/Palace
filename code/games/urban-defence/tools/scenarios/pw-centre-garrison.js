// THE CENTRE FORTRESS'S GARRISON AND THE SECOND OBJECTIVE (the user's 12-22; board/CENTRE-FORT-S2-PLAN-ps.md; PS's S2 on WGM's S1; run
// with mode=game&start=watch&det=1): each centre blockhouse with a living core keeps 4 neutral men at their posts - 2 on its terrace,
// 1 on the bench, 1 in the gallery under it - holding them; one lost is replaced in REFILL s while the fortress is fed, never unfed;
// a computer side of 12+ field units sends a quarter of them at the blockhouses' cores; a blockhouse core laid open is taken at once.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, F = PW.centreFort, A = PW.ai;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
if (!F || !A || !A.garrison) { check(false, `PW.centreFort (${!!F}) and the garrison (${!!(A && A.garrison)})`); return { checks }; }
step(20);
const posts = F.posts(world);
const live = posts.filter((p) => { const b = F.record(world, p); return b && !p.lost && G.livingCore(b, world); });
const menOf = (p) => (p.garrison ? p.garrison.men.filter((u) => !u.dead) : []);
// 1. mustered: four men a living blockhouse, at their posts, and holding them a minute on
const counts = live.map((p) => menOf(p).length);
const offMost = () => Math.max(0, ...live.flatMap((p) => menOf(p).map((u) => Math.abs(u.x - p.garrison.slots[u.game.slot].x))));
step(60);
const off1 = offMost(), halls = live.filter((p) => p.garrison.slots[3] && p.garrison.slots[3].hall).length;
check(live.length >= 2 && counts.every((n) => n === A.GARRISON) && off1 <= A.HOLD_SLACK, `each living centre blockhouse keeps ${A.GARRISON} men at their posts (${counts.join(', ')} at ${live.length} blockhouses; ${halls} with a man in the gallery under it) and holds them: a minute on, none more than ${off1.toFixed(0)} cells off his post`);
{ const p = live[0], u = menOf(p)[0]; if (u) { pwApp.focus(u.x, u.y - 20, 6); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot('centre-garrison')); } }
// 2. one lost: replaced in REFILL s while fed; unfed, not
const p0 = live[0], g0 = p0.garrison;
const kill = (u) => { u.hp = 0; u.dead = true; };
kill(menOf(p0)[0]);
const fedNow = F.fed(world);
step(A.REFILL + 4);
const back = menOf(p0).length;
const fedWas = F.fed;
F.fed = () => false;
kill(menOf(p0)[0]);
step(A.REFILL * 2 + 4);
const unfed = menOf(p0).length;
F.fed = fedWas;
check(fedNow && back === A.GARRISON && unfed === A.GARRISON - 1, `a man lost is replaced in ${A.REFILL} s while the fortress is fed (${back} of ${A.GARRISON} back) and not once it is unfed (${unfed} of ${A.GARRISON}, ${A.REFILL * 2} s on)`);
step(A.REFILL + 4);
// 3. a man pushed off his post walks back to it
{
  const u = menOf(live[1] || p0)[0], s = (live[1] || p0).garrison.slots[u.game.slot];
  u.x = s.x + (s.x > world.width / 2 ? -1 : 1) * A.HOLD_SLACK * 2.5;
  const d0 = Math.abs(u.x - s.x);
  step(20);
  check(!u.dead && Math.abs(u.x - s.x) < d0 * 0.5, `a man drawn off his post (${Math.round(d0)} cells) walks back to it (${Math.round(Math.abs(u.x - s.x))} cells off, 20 s on)`);
}
// 4. the computer's detachment: a side of 20 field units sends a quarter of them at the blockhouses' cores
const ai = m.sides.right && m.sides.right.ai, brain = ai && ai.brain;
if (!brain) check(false, 'the right side is the computer\'s');
else {
  const mx = F.x(world), style = (m.sides.right && m.sides.right.style) || 'modern';
  const extra = [];
  for (let i = 0; i < 20; i += 1) {
    const x = Math.round(mx + PW.sc(1400) + i * PW.sc(12)), u = PW.troops.create(world, { x: x + 0.5, y: world.groundTop[x] - 1, side: 'right', style, facing: -1 });
    if (!u) continue;
    u.game = { side: 'right', kind: 'trooper', base: 0, order: { type: 'auto' }, goal: null, born: m.clock };
    extra.push(u);
  }
  const ids = new Set(posts.map((p) => F.record(world, p).id));
  const sent0 = brain.mountSent || 0;
  brain.mountAt = 0;
  let onIt = 0;
  for (let t = 0; t < 15; t += 1) { step(1); onIt = G.unitsOf(m, 'right').filter((u) => !u.dead && u.game && u.game.order.core && ids.has(u.game.order.core.building)).length; }
  const army = G.unitsOf(m, 'right').filter((u) => !u.dead && u.game && u.kind !== 'jet' && u.kind !== 'defence' && !u.building && !u.mount).length;
  info(`detachment: sent ${(brain.mountSent || 0) - sent0}; extra men's orders ${JSON.stringify(extra.slice(0, 6).map((u) => u.game.order.type + (u.game.order.core ? '@' + u.game.order.core.building : '')))}`);
  check(onIt >= Math.min(12, Math.max(4, Math.round(army * A.MOUNT_SHARE))) - 1 && (brain.mountSent || 0) > sent0, `a computer side of ${army} field units sends a detachment at the blockhouses' cores: ${onIt} on them (a quarter, 4-12), the rest kept on its way`);
  for (const u of extra) u.dead = true;
  step(1);
}
// 5. a blockhouse core laid open is taken at once by the units near it - either side's
{
  const p = live.find((q) => { const b = F.record(world, q); return b && G.livingCore(b, world); });
  const b = p && F.record(world, p), k = b && (b.cores || []).find((q) => !q.dead && !q.lost && !q.orb && !q.standing);
  if (!k || !world.cores || !world.cores.open || !world.cores.open(b, k)) check(false, `a blockhouse core to lay open (${!!k})`);
  else {
    const style = (m.sides.left && m.sides.left.style) || 'modern', men = [];
    for (let i = 0; i < 3; i += 1) { const x = Math.round(k.x - PW.sc(70) - i * PW.sc(10)), u = PW.troops.create(world, { x: x + 0.5, y: world.groundTop[x] - 1, side: 'left', style, facing: 1 }); if (u) { u.game = { side: 'left', kind: 'trooper', base: 0, order: { type: 'auto' }, goal: null, born: m.clock }; men.push(u); } }
    if (PW.vision && PW.vision.grant) { PW.vision.grant(world, 'left', 'neutral', 3); PW.vision.refresh(world, 'left'); }
    const lb = m.sides.left.ai && m.sides.left.ai.brain; if (lb) lb.bareAt = 0;
    let sent = 0; for (let t = 0; t < 6 && !sent; t += 1) { step(1); sent = men.filter((u) => !u.dead && u.game.order.core && u.game.order.core.building === b.id).length; }
    info(`laid open: core ${Math.round(k.x)},${Math.round(k.y)} breach ${k.breach} b.coresOpen ${b.coresOpen}; left sees it ${PW.vision ? PW.vision.sees(world, 'left', k.x, k.y) : '-'}; men at ${men.map((u) => Math.round(u.x) + ',' + Math.round(u.y)).join(' ')}; their orders ${men.map((u) => u.game.order.type).join(',')}; left brain ${!!lb}`);
    check(sent >= 1, `a blockhouse core laid open is taken at once by the men near it: ${sent} of ${men.length} sent at it`);
  }
}
info(`fort ${JSON.stringify(F.state(world)).slice(0, 200)}; garrison men mustered ${m.garrisonMen || 0}`);
return { checks, shots };
