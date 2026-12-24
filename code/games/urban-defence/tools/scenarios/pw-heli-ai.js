// HELICOPTERS H5 - THE COMPUTER'S USE (the user's 12-21, board/HELICOPTERS-PLAN-ps.md 6, approved; built on the user's yes of 12-24;
// PS; run with mode=game&start=watch&det=1): a computer side's helicopter is flown by its brain on its own order ('air', not the field
// army's): its rockets on an enemy tank by its army's front; its pods spent, home to its base and filled again; men of its own by it
// and an enemy core lying open - taken aboard, flown there, set down and sent at the core; with PW.HELI_AI off, left be.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, H = PW.helis, sc = PW.sc;
const step = (s, each) => { for (let k = 0; k < s; k += 1) { pwApp.stepWorld(60); if (each && each(k)) return k + 1; } return s; };
const view = async (name, x, y, z) => { pwApp.focus(x, y, z); for (let k = 0; k < 6; k += 1) await sleep(100); shots.push(await shot(name)); };
step(60 * 4);
const brain = m.sides.right.ai && m.sides.right.ai.brain;
if (!H || !brain) { check(false, `PW.helis (${!!H}) and the right's brain (${!!brain})`); return { checks, shots }; }
const style = m.sides.right.style || 'modern';
// (the right's army body: its forward field units' median, as the brain reads it - here, its front)
const front = G.frontOf(m, 'right', true);
const mk = (x, y) => { const h = H.create(world, { x, y, side: 'right', style, facing: -1 }); h.hp = 1e6; h.game = { side: 'right', kind: 'heli', order: { type: 'auto' }, goal: null, born: m.clock }; return h; };
const gy = (x) => world.groundTop[Math.max(0, Math.min(world.width - 1, Math.round(x)))];
// 1. an enemy tank by its army's front: its rockets on it
const hx = Math.round(front + sc(400)), h = mk(hx, gy(hx) - sc(260));
const tx = Math.round(front - sc(300)), t = PW.tanks.create(world, { x: tx, side: 'left', style: m.sides.left.style || 'modern', facing: 1 });
if (t) { t.hp = 1e6; t.game = { side: 'left', kind: 'tank', order: { type: 'hold' }, goal: null, born: m.clock }; }
const r0 = H.stats.rockets || 0;
const took = step(40, () => h.game.order.type === 'air' && (brain.heliStrikes || 0) > 0 && (H.stats.rockets || 0) > r0);
check(h.game.order.type === 'air' && (brain.heliStrikes || 0) > 0 && (H.stats.rockets || 0) > r0, `a helicopter of the computer's, an enemy tank by its army's front: flown on its own order ('${h.game.order.type}', task ${h.game.order.task}, ${brain.heliStrikes || 0} strikes ordered), its rockets fired (${(H.stats.rockets || 0) - r0}) in ${took} s`);
await view('heli-ai-strike', (h.x + tx) / 2, gy(tx) - sc(150), 3);
// 2. its pods spent: home, set down, filled again
h.rockets = 0;
const home = step(300, () => h.onGround && h.rockets >= H.ROCKETS);
check(h.rockets >= H.ROCKETS && h.onGround, `its pods spent: home to its base, set down and filled again (${h.rockets} of ${H.ROCKETS}, ${home} s; task ${h.game.order.task}; ${brain.heliHome || 0} times home)`);
if (t) { t.dead = true; const i = world.tanks.indexOf(t); if (i >= 0) world.tanks.splice(i, 1); }
// 3. a lift: an enemy core lying open, men of its own by it - aboard, flown there, set down, sent at the core
const cand = (world.buildings || []).filter((b) => b && b.body && !b.ruined && G.ownerOf(b) === 'left' && (b.cores || []).some((k) => !k.dead && !k.lost)).sort((a, b) => Math.abs(a.body.left - h.x) - Math.abs(b.body.left - h.x));
const B = cand[0], K = B && B.cores.find((k) => !k.dead && !k.lost);
if (!B) check(false, 'an enemy building with a live core to lay open');
else {
  K.free = true;
  // (the helicopter and the men set down within its lift's reach of the core - HELI_REACH - on the core's far side from the left's seat:
  // from its own base on s3 the left's cores lie 13,000 off, out of reach, and it took the men to the centre fortress's pad instead)
  { PW.HELI_AI = false;   /* (the brain's hands off it while the test sets it down there - else it took it up again on an errand of its own: rockets on armour by it) */ h.rockets = H.ROCKETS; h.game.order.task = null;   /* (its pods full and its errand done before it is moved: seen empty set down away from home, it went home first) */
    const lx = Math.round(K.x + PW.sc(6000)); h.x = lx; h.y = gy(lx) - PW.sc(240); h.vx = 0; h.vy = 0; h.tilt = 0; h.onGround = false; H.land(h, lx); for (let k = 0; k < 60 && !h.onGround; k += 1) step(1); h.rockets = H.ROCKETS; }   // (its pods full: the rockets it fired on the way over are not this part's - empty, it would go home first)   // (set in the air over it and let down: set on the ground, its blades in the slope, it crashed)
  const men = [];
  for (let i = 0; i < 5; i += 1) { const x = Math.round(h.x + sc(60) + i * sc(10)), u = PW.troops.create(world, { x: x + 0.5, y: gy(x) - 1, side: 'right', style, facing: -1 }); if (u) { u.game = { side: 'right', kind: 'trooper', order: { type: 'gather' }, goal: null, born: m.clock, adopted: true }; u.hp = 1e6; men.push(u); } }   // (gathered by it - as at a rally, standing: a man on 'auto' walks off on the advance before its look)
  PW.HELI_AI = undefined;
  info(`the open core: #${B.id} ${B.kind || B.type} at ${Math.round(K.x)}; the helicopter at ${Math.round(h.x)}, ${men.length} men by it`);
  let boarded = 0;
  const d0 = brain.heliDrops || 0;
  const s3 = step(240, () => { for (const u of men) if (!u.dead && u.game.order.type === 'auto' && !boarded) { u.game.order = { type: 'gather' }; u.route = null; u.walk = 0; }   /* (stood at the rally till it comes - a wave let go walks them off) */ boarded = Math.max(boarded, (h.cabin || []).length); return (brain.heliDrops || 0) > d0 && men.every((u) => u.dead || !u.heliLift); });
  const sent = men.filter((u) => !u.dead && u.game.order.type === 'attack' && u.game.order.core);
  const near = sent.filter((u) => Math.abs(u.x - u.game.order.core.x) < sc(600));
  info(`the lift: ${brain.last}; the men at ${men.map((u) => Math.round(u.x)).join(',')}, their orders ${men.map((u) => u.game.order.type + (u.game.order.core ? '#' + u.game.order.core.building : '')).join(',')}`);
  check(boarded >= 3 && (brain.heliDrops || 0) > d0 && sent.length >= 3, `an enemy core lying open, ${men.length} men of its own by it: ${boarded} aboard, flown there and set down in ${s3} s; ${near.length} within 600 of the core they are sent at, ${sent.length} sent at an open core`);
  await view('heli-ai-lift', K.x, gy(K.x) - sc(120), 3);
  K.free = false;
  for (const u of men) { u.dead = true; const i = world.troops.indexOf(u); if (i >= 0) world.troops.splice(i, 1); }
}
// 4. PW.HELI_AI off: a fresh one is left be
PW.HELI_AI = false;
const h2 = mk(Math.round(front + sc(600)), gy(front + sc(600)) - sc(200));
step(15);
check(h2.game.order.type === 'auto', `with PW.HELI_AI off the computer leaves its helicopter be ('${h2.game.order.type}')`);
PW.HELI_AI = undefined;
for (const u of [h, h2]) { const i = world.helis.indexOf(u); if (i >= 0) world.helis.splice(i, 1); }
return { checks, shots };
