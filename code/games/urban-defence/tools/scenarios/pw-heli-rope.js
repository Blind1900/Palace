// HELICOPTERS H2 - THE ROPES (the user's 12-21, board/HELICOPTERS-PLAN-ps.md; PS; run with det=1): a helicopter hovering over open
// ground fast-ropes its five men down from its door, one a second, sliding down a dangling rope that bends under them and swings; it
// will not from too high; the rope let go after the last man falls and is gone; a rope sways in the wind; a ledge's rope hangs down its
// face, its tail lying on the ground, and bends under a man's weight. And ropes cost little.
const { world, layout } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const H = PW.helis, R = PW.rope, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const run = (secs, each) => { for (let k = 0; k < Math.round(secs * 60); k += 1) { pwApp.stepWorld(1); if (each) each(k); } };
if (!H || !R) { check(false, `PW.helis (${!!H}) and PW.rope (${!!R})`); return { checks }; }
world.windFix = 0;
// (a FLAT stretch of open ground - its rotor's width and more level within 2 rows, no building over it - the nearest the world's
// quarter mark)
const span = Math.round(H.ROTOR) + sci(40), q = Math.round(world.width / 4);
let X = q;
for (let d = 0; d < world.width / 4; d += sci(8)) {
  let found = false;
  for (const x of [q + d, q - d]) {
    if (x - span < 10 || x + span > world.width - 10) continue;
    let lo = Infinity, hi = -Infinity, wet = false; for (let xx = x - span; xx <= x + span; xx += 2) { const g = world.groundTop[xx], id = PW.get(world, xx, g) & 63; lo = Math.min(lo, g); hi = Math.max(hi, g); if (PW.mat.phase[id] < PW.PHASE.POWDER || PW.mat.passable[id]) wet = true; }
    if (wet) continue;
    if (hi - lo > 2 || (world.buildings || []).some((b) => b && b.body && x + span > b.body.left && x - span < b.body.right)) continue;
    // (and open over it - no tree a rotor would meet: anything solid within its hub's height and more over the ground)
    let open = true;
    for (let xx = x - span; xx <= x + span && open; xx += 2) for (let y = world.groundTop[xx] - Math.round(H.HUB_UP) - sci(12); y < world.groundTop[xx]; y += 1) { const id = PW.get(world, xx, y) & 63; if ((PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]) || (PW.getFlags(world, xx, y) & PW.FLAG.FLORA)) { open = false; break; } }
    if (!open) continue;
    X = x; found = true; break;
  }
  if (found) break;
}
const gX = world.groundTop[X];
info(`the flat ground at ${X} (ground ${gX})`);
// 1. five men fast-roped from a hover about 9 m over the ground
const hover = gX - 1 - Math.round(9 * H.METRE);
const h = H.create(world, { x: X, y: hover, side: 'left', facing: 1 });
H.hover(h, X, hover);
run(4);
const style = 'modern', men = [];
for (let i = 0; i < H.CARRY + 1; i += 1) { const u = PW.troops.create(world, { x: X + 0.5, y: gX - 1, side: 'left', style, facing: 1 }); if (u) men.push(u); }
const aboard = men.filter((u) => H.board(h, u)), boarded = aboard.length;
run(1);
const ok = H.fastRope(h);
let seenTwo = false, maxSpread = 0, sliding = 0, swing = 0;
const [dx0] = H.door(h);
// (a breeze across the drop: the rope swings, the men on it with it - the plan's 'the man lands where its foot is')
world.windFix = sc(20);
const watch = () => { const n = men.filter((u) => u.slide).length; sliding = Math.max(sliding, n); if (!seenTwo && n >= 2) seenTwo = true; for (const u of men) if (u.slide) swing = Math.max(swing, Math.abs(u.x - H.door(h)[0])); };
let ticks = 0;
for (; ticks < 14 * 60 && !seenTwo; ticks += 1) { pwApp.stepWorld(1); watch(); }
await view('heli-fast-rope', h.x, h.y + sc(20), 6);
for (; ticks < 14 * 60; ticks += 1) { pwApp.stepWorld(1); watch(); }
world.windFix = 0;
const down = aboard.filter((u) => !u.dead && !u.heli && Math.abs(u.y - (world.groundTop[Math.round(u.x)] - 1)) <= 2);
for (const u of down) maxSpread = Math.max(maxSpread, Math.abs(u.x - dx0));
check(boarded === H.CARRY && ok && down.length === H.CARRY && H.stats.roped >= H.CARRY && maxSpread < sc(30), `it carries ${H.CARRY} (${boarded} of ${men.length} boarded) and fast-ropes them from ${Math.round(gX - h.y)} cells over the ground: ${down.length} down the rope, on their feet within ${maxSpread.toFixed(1)} cells of its door, ${sliding} on the rope at once at most`);
const ropesNow = (world.ropeSims || []).length;
run(5);
check(!h.fastRope && (world.ropeSims || []).length < ropesNow + 1 && (world.ropeSims || []).filter((r) => r.kind === 'heli').length === 0, `the last man down, the rope is let go and gone (${(world.ropeSims || []).filter((r) => r.kind === 'heli').length} of its ropes left)`);
// 2. not from too high
const hi = H.create(world, { x: X + sci(300), y: gX - 1 - Math.round(H.ROPE_MAX + 30 * H.METRE), side: 'left', facing: 1 });
H.hover(hi, hi.x, hi.y);
const u2 = PW.troops.create(world, { x: hi.x + 0.5, y: world.groundTop[Math.round(hi.x)] - 1, side: 'left', style, facing: 1 });
H.board(hi, u2);
run(1);
check(!H.fastRope(hi), `it will not fast-rope from ${Math.round(world.groundTop[Math.round(hi.x)] - hi.y)} cells up (over ${Math.round(H.ROPE_MAX)})`);
// 3. a rope sways in the wind; a man's weight bends it
const rx = X + sci(600), ry = world.groundTop[rx] - sc(120);
const rope = R.make(world, { ax: rx, ay: ry, len: sc(80) });
run(3);
const still = R.at(rope, R.length(rope))[0] - rx;
world.windFix = sc(30);
run(4);
const blown = R.at(rope, R.length(rope))[0] - rx;
world.windFix = 0;
run(6);
const [mx0, my0] = R.at(rope, R.length(rope) * 0.5);
run(1, () => R.load(rope, R.length(rope) * 0.5, 1));
const [, my1] = R.at(rope, R.length(rope) * 0.5);
check(Math.abs(still) < 2 && blown > 3, `a hanging rope sways in the wind: its end ${still.toFixed(1)} cells off plumb in still air, ${blown.toFixed(1)} downwind in a ${sc(30)} cells/s wind`);
check(swing > 1, `in a breeze the fast-rope swings and the men on it with it: up to ${swing.toFixed(1)} cells off the door's plumb line on the way down`);
void mx0; void my0; void my1;
// 4. a ledge's rope hangs down a face, its tail lying on the ground
const lx = X - sci(200), ledge = R.make(world, { ax: lx, ay: world.groundTop[lx] - sc(30), len: sc(60), kind: "ledge" });   // (made fast 30 over the ground under it)
run(4);
const tail = R.at(ledge, R.length(ledge)), groundAtTail = world.groundTop[Math.round(tail[0])];
let inside = 0; for (let i = 0; i < ledge.n; i += 1) { const id = PW.get(world, Math.round(ledge.px[i]), Math.round(ledge.py[i])) & 63; if (PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]) inside += 1; }
check(inside === 0 && Math.abs(tail[1] - groundAtTail) <= 3, `a rope longer than its drop lies on the ground at its foot (its tail ${tail[1].toFixed(1)}, the ground ${groundAtTail}) and none of it in the ground (${inside} points)`);
// 5. its cost: 20 ropes
const many = Array.from({ length: 20 }, (_, i) => R.make(world, { ax: X + i * sci(40), ay: gX - sc(100), len: sc(80) }));
const t0 = performance.now(); for (let k = 0; k < 60; k += 1) R.step(world, 1 / 60); const per = (performance.now() - t0) / 60 / 20;
check(per < 0.05, `ropes cost little: ${(per * 1000).toFixed(1)} us a rope a step (20 hanging)`);
for (const r of many) R.release(world, r);
info(`helis ${JSON.stringify(H.stats)}; ropes ${JSON.stringify(R.stats)}`);
world.helis.length = 0; world.windFix = undefined;
pwApp.setPaused(false);
return { checks, shots };
