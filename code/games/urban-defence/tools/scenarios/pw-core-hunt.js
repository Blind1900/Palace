// CORE HUNTING (the user's 12-19, Checklist turn 300, item 30: 'units focus on enemy building cores until none is left that can
// rebuild'; PS; run with mode=game&start=watch&det=1): the computer's free MEN and MECHS by a territory of the foe's that still has a
// living core - not its capital: a farm town, a military one, a plant - are sent at that territory's nearest core, as its tanks are;
// and those further off than its siege reach keep on at the capital (the push for the win is not drawn off).
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, eng = world.capitalGrowth;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
step(150);
const ai = m.sides.right && m.sides.right.ai, brain = ai && ai.brain;
if (!brain) { check(false, 'the right side is the computer\'s'); return { checks }; }
// (a left territory other than its capital, a building of it with a living core)
const ids = new Map((world.buildings || []).filter(Boolean).map((b) => [b.id, b]));
// (the men set down on the territory's far side from the left's capitals, just inside the siege's reach of its core and out of it from
// every capital core - by a capital the siege sends them at the capital's cores first, as it should. NEAR = pw-ai's SIEGE_NEAR)
const NEAR = PW.sc(1200);
const capX = [];
for (const c of eng.cities) if (c.faction === 'left' && c.kind === 'capital' && !c.fallen) for (const b of G.buildingsOf(c, ids)) if (b && b.cores) for (const k of b.cores) if (!k.dead && !k.lost) capX.push(k.x);
let target = null, at = null;
for (const c of eng.cities) {
  if (c.faction !== 'left' || c.fallen || c.kind === 'capital') continue;
  for (const b of G.buildingsOf(c, ids)) {
    if (!b || !b.body || !G.livingCore(b, world)) continue;
    const k = (b.cores || []).find((q) => !q.dead && !q.lost);
    if (!k) continue;
    // (on the east of it only: the right comes from the east, and the hunt takes what lies before a man on his way to the foe, not
    // what he has passed - the user's ruling 12-21, front then capital)
    for (const dir of [1]) {
      const x = k.x + dir * (NEAR - PW.sc(60));
      if (x < 50 || x > world.width - 50 || !capX.every((cx) => Math.abs(cx - x) > NEAR + PW.sc(60))) continue;
      target = { c, b, k }; at = x; break;
    }
    if (target) break;
  }
  if (target) break;
}
check(!!target, `a territory of the left's other than its capital, with a living core (${target ? `${target.c.kind} #${target.c.id}, building #${target.b.id} core at ${target.k.x},${target.k.y}` : 'none'}; the men set down at ${at === null ? '-' : Math.round(at)}, out of every capital core's reach)`);
if (!target) return { checks };
// (three of the right's men set down by it, inside the siege's reach and out of the core's own fight, on 'auto' - free)
const style = (m.sides.right && m.sides.right.style) || 'modern';
const near = [], far = [];
const put = (x, list) => {
  const gx = Math.round(x), y = world.groundTop[gx] - 1;
  const u = PW.troops.create(world, { x: gx + 0.5, y, side: 'right', style, facing: -1 });
  if (!u) return;
  u.game = { side: 'right', kind: 'trooper', base: 0, order: { type: 'auto' }, goal: null, born: m.clock };
  // (alive the while: the rule asked is the hunt - sent, and going at the core - not their outliving the town's guns. Under WGM's bottom cut
  // s11's military town #12 stood with its defences over the spot, and the one man sent lay dead at 390 cells the whole 15 s, 12-22)
  u.hp = 1e6;
  list.push(u);
};
for (let i = 0; i < 3; i += 1) put(at + Math.sign(target.k.x - at) * PW.sc(i * 10), near);
info(`the men set down at ${near.map((u) => Math.round(u.x)).join(', ')}`);
// (the right has seen the territory - as an army going by it would: the hunt takes only what its side knows, pw-ai's known. The
// left's sight lent it a moment, a hack's grant, its memory brought up to date)
if (PW.vision && PW.vision.grant) { PW.vision.grant(world, 'right', 'left', 3); PW.vision.refresh(world, 'right'); }
step(1);
info(`the right knows the territory's building: ${!PW.vision || PW.vision.seenAt(world, 'right', (target.b.body.left + target.b.body.right) / 2, target.b.ground - 2)}`);
const hunts0 = brain.manHunts || 0;
brain.siegeAt = 0;
let sentAt = null;
for (let t = 0; t < 20 && !near.some((u) => u.game.order.core); t += 1) { step(1); if (near.some((u) => u.game.order.core)) sentAt = t + 1; }
const onIt = near.filter((u) => u.game.order.core && u.game.order.core.building && ids.get(u.game.order.core.building) && eng.cities.find((c) => c.faction === 'left' && G.buildingsOf(c, ids).includes(ids.get(u.game.order.core.building))));
const toTarget = near.filter((u) => u.game.order.core && u.game.order.core.building === target.b.id);
check(onIt.length >= 1 && (brain.manHunts || 0) > hunts0, `free men by an enemy territory are sent at its cores (${onIt.length} of ${near.length} on a left core${sentAt ? `, ${sentAt} s on` : ''}; ${toTarget.length} on building #${target.b.id}; the brain's man hunts ${hunts0} -> ${brain.manHunts || 0})`);
// (and they go: nearer the core each was sent at, 15 s on)
const goal = onIt.map((u) => u.game.order.core.x);
// (and nothing of the left's in their way the while: a man of the hunt fights a foe close by before he goes on to its core, as he should -
// under WGM's bottom cut a left trooper stood between them and the core on s7 and they fought him there, and went back from him to cover.
// The rule asked is the hunt; the left's field units between them and the core taken off for the 15 s, 12-22)
{ const lo = Math.min(...onIt.map((u) => u.x), ...goal) - PW.sc(60), hi = Math.max(...onIt.map((u) => u.x), ...goal) + PW.sc(60); for (const list of ['troops', 'tanks', 'mechs']) world[list] = (world[list] || []).filter((q) => q.dead || q.side !== 'left' || q.x < lo || q.x > hi); }
const d0 = onIt.map((u, i) => Math.abs(u.x - goal[i]));
// (the nearest each comes in the 15 s, read every second: a blast's throw - s11, a man walking at it at 26 cells/s thrown 640 back in 3 s, and
// walking at it again - is not his going; read once at the end it was, 12-22)
const d1 = d0.slice();
for (let q = 0; q < 15; q += 1) { step(1); onIt.forEach((u, i) => { d1[i] = Math.min(d1[i], Math.abs(u.x - goal[i])); }); }
check(onIt.length > 0 && d1.some((d, i) => d < d0[i] - PW.sc(10)), `and they go at it (${d0.map((d) => Math.round(d)).join('/')} -> nearest ${d1.map((d) => Math.round(d)).join('/')} cells off its core in 15 s)`);
return { checks };
