// HELICOPTERS H1 - THE FLIGHT (the user's 12-21, board/HELICOPTERS-PLAN-ps.md; PS; run with det=1): one utility helicopter, side on,
// real ratio - its rotor's pull along a leaning mast, drag on its speed through the air, the wind and the blasts' gusts, its pilot a
// moment late. It holds a hover in still air; in a steady wind it leans into it and holds; a gust tosses it and it comes back; it
// crosses a mountain at its height over the ground ahead; it lands soft; a blast near it hurts it; shot to nothing it goes down and
// blows up where it falls. And it costs little to step.
const { world, layout } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const H = PW.helis, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const run = (secs, each) => { for (let k = 0; k < Math.round(secs * 60); k += 1) { pwApp.stepWorld(1); if (each) each(k); } };
if (!H) { check(false, 'PW.helis'); return { checks }; }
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
    for (let xx = x - span; xx <= x + span && open; xx += 2) for (let y = world.groundTop[xx] - Math.round(H.HUB_UP) - sci(12); y < world.groundTop[xx]; y += 1) { const id = PW.get(world, xx, y) & 63; if (PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]) { open = false; break; } }
    if (!open) continue;
    X = x; found = true; break;
  }
  if (found) break;
}
const gX = world.groundTop[X];
info(`the flat ground at ${X} (ground ${gX})`);
// 1. a hover in still air
const h = H.create(world, { x: X, y: gX - sc(200), side: 'left', facing: 1 });
H.hover(h, X, gX - sc(200));
run(6);
let drift = 0; run(4, () => { drift = Math.max(drift, Math.hypot(h.x - X, h.y - (gX - sc(200)))); });
check(!h.dead && drift < sc(12), `in still air it holds its hover: at most ${drift.toFixed(1)} cells off its point over 4 s (lean ${(h.tilt * 180 / Math.PI).toFixed(1)} deg, pull ${h.coll.toFixed(2)} of its weight)`);
await view('heli-hover', h.x, h.y - sc(30), 6);
// 2. a steady wind: it leans into it and holds
world.windFix = sc(40);
run(8);
let drift2 = 0, lean = 0; run(4, () => { drift2 = Math.max(drift2, Math.abs(h.x - X)); lean += h.tilt; });
lean /= 240;
check(!h.dead && drift2 < sc(30) && lean < -0.02, `in a steady wind of ${sc(40)} cells/s it leans into it and holds: ${(lean * 180 / Math.PI).toFixed(1)} deg into the wind, at most ${drift2.toFixed(1)} cells off its point`);
world.windFix = 0;
run(6);
// 3. a gust: tossed, then caught
const x0 = h.x;
// (a gust a second long, as a real one blows - the air's own, at its rotor)
let tossed = 0; run(1, () => { if (world.air && world.air.gust) world.air.gust(h.x - sc(40), h.y - H.HUB_UP, sc(120), sc(200), 0); tossed = Math.max(tossed, h.x - x0); });
run(1, () => { tossed = Math.max(tossed, h.x - x0); });
run(8);
check(!h.dead && tossed > sc(4) && Math.abs(h.x - X) < sc(15), `a gust tosses it ${tossed.toFixed(1)} cells before its pilot catches it, and it comes back to ${Math.abs(h.x - X).toFixed(1)} cells off its point`);
// 4. a blast near it: hurt by how near, still flying
const hp0 = h.hp;
if (PW.explode) PW.explode(world, world.particles, { x: h.x + sc(60), y: h.y - sc(10), radius: sc(12), power: 0.8 });
run(4);
check(!h.dead && !h.down && h.hp < hp0, `a blast ${sc(60)} cells off hurts it (${hp0} -> ${Math.round(h.hp)}) and it flies on`);
// 5. over a mountain: the highest ground between it and the far side of the world's middle, crossed at its height over the ground
const mid = Math.round(world.width / 2);
let peakX = mid, peakY = world.groundTop[mid];
for (let x = mid - sci(1500); x <= mid + sci(1500); x += 4) if (world.groundTop[x] < peakY) { peakY = world.groundTop[x]; peakX = x; }
const m = H.create(world, { x: peakX - sci(1400), y: world.groundTop[peakX - sci(1400)] - sc(200), side: 'right', facing: 1 });
H.hover(m, m.x, m.y); run(2);
H.flyTo(m, peakX + sci(900));
let clear = Infinity, overPeak = false;
run(40, () => { if (!m.dead) { clear = Math.min(clear, world.groundTop[Math.round(m.x)] - m.y); if (Math.abs(m.x - peakX) < sci(20)) overPeak = true; } });
check(!m.dead && overPeak && clear > sc(40) && Math.abs(m.x - (peakX + sci(900))) < sc(60), `it crosses the middle mountain (its top at ${peakX},${peakY}) at its height over the ground ahead - never under ${clear === Infinity ? '-' : Math.round(clear)} cells over it - and arrives (${Math.round(m.x)})`);
await view('heli-over-the-mountain', m.x, m.y - sc(30), 5);
// 6. it lands soft - on the flat wilds it hovered over; sitting there 5 s it stays down
H.land(h, X);
run(30);
let sat = true; run(5, () => { if (!h.onGround) sat = false; });
check(!h.dead && h.onGround && sat && Math.abs(h.vy) < sc(2), `it lands soft where it is told and sits (on the ground: ${h.onGround}, ${sat ? 'down' : 'lifting'} 5 s on, at ${Math.round(h.x)},${Math.round(h.y)}; ${H.stats.crashed} crashed)`);
// 7. shot down: down spinning, and blown up where it falls - the one over the mountain
H.hurt(world, m, 1000, 'missile');
let fell = false; run(12, () => { if (m.dead) fell = true; });
check(fell && H.stats.shotDown >= 1, `shot to nothing it goes down and blows up where it falls (${fell ? 'wrecked' : 'still up'}; ${H.stats.shotDown} shot down)`);
// 8. its cost: a step of 10 of them in the air
const many = Array.from({ length: 10 }, (_, i) => H.create(world, { x: X + (i - 5) * sci(120), y: gX - sc(260), facing: 1 }));
for (const q of many) H.hover(q, q.x, q.y);
const t0 = performance.now(); for (let k = 0; k < 120; k += 1) H.step(world, 1 / 60); const per = (performance.now() - t0) / 120 / 10;
check(per < 0.05, `it costs little to fly: ${(per * 1000).toFixed(1)} us a helicopter a step (10 in the air)`);
info(`stats ${JSON.stringify(H.stats)}`);
world.helis.length = 0;
world.windFix = undefined;
pwApp.setPaused(false);
return { checks, shots };
