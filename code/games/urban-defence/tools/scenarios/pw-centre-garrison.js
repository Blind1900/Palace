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
  // (drawn off along ground he can walk: to the end of a stand-in's way out from his post - set by his x alone, on the final summit he
  // stood where no way led back, s11 12-22)
  const away = Math.round(s.x + (s.x > world.width / 2 ? -1 : 1) * A.HOLD_SLACK * 2.5);
  const sti = PW.troops.create(world, { x: s.x + 0.5, y: s.y, side: u.side, style: 'modern', facing: Math.sign(away - s.x) || 1 });
  const way = PW.troops.goTo(world, sti, away, world.groundTop[away] - 1);
  sti.dead = true; { const k = world.troops.indexOf(sti); if (k >= 0) world.troops.splice(k, 1); }
  const end = way && way.legs.length ? way.legs[way.legs.length - 1] : null;
  if (end) { u.x = end.x; u.y = end.y; u.route = null; u.onGround = true; u.fallFrom = end.y; }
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
  // (the fix's item 4: its men wait at the foot till a blockhouse is open or its garrison down - drawn into the detachment, sent there)
  for (let t = 0; t < 15; t += 1) { step(1); onIt = G.unitsOf(m, 'right').filter((u) => !u.dead && u.game && u.game.detached === 'mountain' && ((u.game.order.core && ids.has(u.game.order.core.building)) || u.game.order.type === 'move')).length; }
  const army = G.unitsOf(m, 'right').filter((u) => !u.dead && u.game && u.kind !== 'jet' && u.kind !== 'defence' && !u.building && !u.mount).length;
  info(`detachment: sent ${(brain.mountSent || 0) - sent0}; extra men's orders ${JSON.stringify(extra.slice(0, 6).map((u) => u.game.order.type + (u.game.order.core ? '@' + u.game.order.core.building : '')))}`);
  void sent0;
  check(onIt >= Math.min(12, Math.max(4, Math.round(army * A.MOUNT_SHARE))) - 1, `a computer side of ${army} field units draws a detachment from its units near the massif: ${onIt} sent (a quarter, 4-12) - its men to the foot till a blockhouse is open, the rest kept on their way`);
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
    // (where they SEE the core: on the ground within sc(160) either side, the line from a man's eyes to it clear but for the blockhouse's own
    // cells - 70 cells off on s11's final summit they stood 27 rows under it behind its wall, and saw nothing, 12-22)
    const seesCore = (x) => { const ey = world.groundTop[x] - PW.sc(10), n = Math.ceil(Math.hypot(k.x - x, k.y - ey) / 2); for (let q = 1; q < n; q += 1) { const px = Math.round(x + (k.x - x) * q / n), py = Math.round(ey + (k.y - ey) * q / n), id = PW.get(world, px, py) & PW.ID_MASK; if (PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id] && PW.getOwner(world, px, py) !== b.id) return false; } return true; };
    const spots = [];
    for (let d = PW.sc(40); d <= PW.sc(160) && spots.length < 3; d += PW.sc(10)) for (const s2 of [-1, 1]) { const x = Math.round(k.x + s2 * d); if (spots.length < 3 && x > 2 && x < world.width - 2 && seesCore(x) && !spots.some((q) => Math.abs(q - x) < PW.sc(8))) spots.push(x); }
    for (let i = 0; i < 3; i += 1) { const x = spots[i] ?? Math.round(k.x - PW.sc(70) - i * PW.sc(10)), u = PW.troops.create(world, { x: x + 0.5, y: world.groundTop[x] - 1, side: 'left', style, facing: Math.sign(k.x - x) || 1 }); if (u) { u.game = { side: 'left', kind: 'trooper', base: 0, order: { type: 'auto' }, goal: null, born: m.clock }; men.push(u); } }
    // (the left's eyes on the fortress the whole time it is asked - 30 s: granted for 3 it ran out before the brain's look on s11 without
    // WGM's cut, and the men there saw nothing, 12-22)
    // (and alive the while: under the summit's guns the garrison shot all three before the brain's look on s11 without WGM's cut - the
    // rule asked is the sending, not their surviving the walk, 12-22)
    for (const u of men) u.hp = 1e6;
    if (PW.vision && PW.vision.grant) { PW.vision.grant(world, 'left', 'neutral', 30); PW.vision.refresh(world, 'left'); }
    const lb = m.sides.left.ai && m.sides.left.ai.brain; if (lb) lb.bareAt = 0;
    // (sent at it - counted when the order is given: on the summit the garrison and the other side's guns may kill a man the next moment)
    // (taken by ANY of the left's units near it - the brain sends BARE_MAX (3) at a laid-open core, counting those already on it: without
    // WGM's cut on s11 three others were on it first, and these three got no place, rightly; counted, they were not, 12-22)
    const leftUnits = () => (G.unitsOf(m, 'left') || []).filter((u) => !u.dead && u.game);
    const onIt = (u) => u.game.order && u.game.order.core && u.game.order.core.building === b.id && Math.abs(u.game.order.core.x - k.x) < 2;
    const ever = new Set(); for (let t = 0; t < 6 && !ever.size; t += 1) { step(1); for (const u of leftUnits()) if (onIt(u)) ever.add(u); }
    const sent = ever.size, ofMen = men.filter((u) => ever.has(u)).length;
    info(`laid open: core ${Math.round(k.x)},${Math.round(k.y)} breach ${k.breach} b.coresOpen ${b.coresOpen}; left sees it ${PW.vision ? PW.vision.sees(world, 'left', k.x, k.y) : '-'}; men at ${men.map((u) => Math.round(u.x) + ',' + Math.round(u.y)).join(' ')}; their orders ${men.map((u) => u.game.order.type).join(',')}; left brain ${!!lb}`);
    check(sent >= 1, `a blockhouse core laid open is taken at once by the units near it: ${sent} of the left's on it (${ofMen} of the ${men.length} set by it)`);
  }
}
// 6. the fix's item 2: a detachment's tank does not climb - it takes a firing spot on the plain and its rounds reach a blockhouse
if (brain) {
  const mx = F.x(world), style = (m.sides.right && m.sides.right.style) || 'modern', tanks = [];
  for (let i = 0; i < 2; i += 1) { const x = Math.round(mx + PW.sc(1300) + i * PW.sc(80)), u = PW.tanks.create(world, { x, side: 'right', style, facing: -1 }); if (u) { u.game = { side: 'right', kind: 'tank', base: 0, order: { type: 'auto' }, goal: null, born: m.clock, detached: 'mountain' }; tanks.push(u); } }
  const hp = () => posts.map((p) => { const b = F.record(world, p); return b ? (b.health ?? 1) : 1; });
  const hp0 = hp(), chips0 = (PW.shots.stats.vaultChips || 0) + (PW.shots.stats.coresHit || 0), fired0 = tanks.map((u) => u.firedAt || 0);
  const everOn = new Set();
  for (let t = 0; t < 90; t += 1) { brain.mountAt = 0; step(1); for (const u of tanks) if (!u.dead && (u.game.order.type === 'shell' || u.game.order.type === 'attack')) everOn.add(u); }
  const hp1 = hp(), chips1 = (PW.shots.stats.vaultChips || 0) + (PW.shots.stats.coresHit || 0);
  const onCore = everOn.size, held = tanks.filter((u) => u.game.stuck).length;
  const hurt = hp1.some((v, i) => v < hp0[i] - 0.001) || chips1 > chips0;
  // (SPOT_REACH, the Checklist's 12-23: a tank with no spot its tracks reach from where it stands is not left on the climb - it goes
  // back to the side's strike. On s11 since the town crew (bb6086e) the massif's east side offers the pair no spot both in line and
  // driven to: there the check reads them released, none held on the climb - the fortress still falls to the rest (11.5 min, b995dcd))
  const released = PW.SPOT_REACH !== false ? tanks.filter((u) => !u.dead && !u.game.detached && !u.game.stuck).length : 0;
  const firing = onCore >= 1 && hurt;
  check(tanks.length === 2 && (firing || (released === 2 && held === 0)), `a detachment's tanks take a firing spot they reach and shell the blockhouses - or, none they reach, go back to the strike, not left on the climb (${onCore} of 2 firing from their spot, ${released} released for want of one, ${held} held on the climb; blockhouse health ${hp0.map((v) => v.toFixed(2)).join('/')} -> ${hp1.map((v) => v.toFixed(2)).join('/')}, vault chips and core hits ${chips0} -> ${chips1})`);
  // 7. the fortress taken, its detachment released (PW.FORT_RELEASE - the proof matches on 483f09a, 12-23: the right's army ended the
  // match on the summit, the detachment's last orders kept): every core of every centre blockhouse put out, the brain's next look sends
  // the detached - these two tanks, shelling - back to 'auto', the side's strike on the enemy seat, detached cleared
  if (PW.FORT_RELEASE !== false) {
    // (alive for the look: on s7 and s3 both were shot dead by the summit's guns within the minute before the brain's look - the rule
    // asked is the release, not their surviving, as check 5's men)
    const live = tanks.filter((u) => !u.dead);
    for (const u of live) u.hp = 1e6;
    // (held out every second the check waits: put out once, a core of s3's came back before the brain's look - its repair at work)
    const putOut = () => { for (const p of posts) { const r = F.record(world, p); for (const c of (r && r.cores) || []) c.dead = true; } };
    putOut();
    const taken = F.taken(world);
    // (the brain's next look: it thinks on its own beat, the mountain's turn in it - up to 60 s, as check 6 steps it)
    brain.mountReleased = false;
    const freedNow = () => live.filter((u) => u.game.order.type === 'auto' && !u.game.detached).length;
    for (let s = 0; s < 60 && freedNow() < live.length; s += 1) { putOut(); brain.mountAt = 0; step(1); }
    const freed = freedNow();
    check(taken && live.length > 0 && freed === live.length, `the fortress taken (${taken}), its detachment goes back to the side's strike: ${freed} of the ${live.length} detached tanks on 'auto', detached cleared (the brain released ${brain.mountBack || 0})`);
  }
}
info(`fort ${JSON.stringify(F.state(world)).slice(0, 200)}; garrison men mustered ${m.garrisonMen || 0}`);
return { checks, shots };
