// DEBRIS ON VEHICLES D2 + D3 (the user's 12-21, board/VEHICLE-DEBRIS-PLAN-ps.md; built on the user's yes of 12-24; PS; run with det=1):
// D2 - debris coming down on a MECH stays on it standing, and its walk shakes it off; on a HELICOPTER's roof it is shed at once by the
// rotor's wash, most of it as dust. D3 - a TANK under a full load drives a little slower (about 3%), and a round striking it jolts its
// load off. Flags off (LOAD_ALL, LOAD_WEIGHT): as before.
const { world } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const T = PW.tanks, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const run = (secs) => pwApp.stepWorld(Math.round(secs * 60));
if (!T || !T.carry || !PW.mechs || !PW.helis) { check(false, `PW.tanks.carry (D2) ${!!(T && T.carry)}, mechs ${!!PW.mechs}, helis ${!!PW.helis}`); return { checks }; }
// (the levellest open run of sc(1600) in the world's left half, cleared over it)
const L = Math.round(sc(1600));
let X = 0, best = Infinity;
for (let x = sci(200); x + L < world.width / 2; x += sci(40)) {
  if ((world.buildings || []).some((b) => b && b.body && x + L > b.body.left && x < b.body.right)) continue;
  let lo = Infinity, hi = -Infinity; for (let xx = x; xx <= x + L; xx += sci(10)) { lo = Math.min(lo, world.groundTop[xx]); hi = Math.max(hi, world.groundTop[xx]); }
  if (hi - lo < best) { best = hi - lo; X = x; }
}
const g = Math.min(...Array.from({ length: L + 1 }, (_, d) => world.groundTop[X + d]));
for (let x = X; x <= X + L; x += 1) { for (let y = g - sci(300); y < g; y += 1) PW.set(world, x, y, M.AIR, { quiet: true }); for (let y = g; y <= g + sci(30); y += 1) PW.set(world, x, y, M.FILL, { quiet: true }); }
if (world.flora) { world.flora = world.flora.filter((r) => { const ax = r.anchorX ?? r.x; return ax < X - sci(5) || ax > X + L + sci(5); }); world.floraIndex = null; }
info(`the run at ${X}..${X + L}, ground ${g}`);
// (a shower of debris: a block w wide, rows deep, its foot `over` rows over row y, around x)
const shower = (x, y, w, rows, over) => { for (let yy = y - over - rows; yy < y - over; yy += 1) for (let xx = Math.round(x - w / 2); xx <= Math.round(x + w / 2); xx += 1) if ((PW.get(world, xx, yy) & 63) === M.AIR) PW.set(world, xx, yy, M.DEBRIS); };
const n = (u) => (u.sload ? u.sload.n : 0);
// 1. D2: a mech standing - debris on it stays
const mx = X + sc(200), m = PW.mechs.create(world, { x: mx, y: g - 1, side: 'left', facing: 1 });
m.hp = m.hpMax = 1e6; run(2);
shower(m.x, m.sload.top, sc(20), sci(6), sci(30));
run(4);
const m1 = n(m); run(6); const m2 = n(m);
check(m1 >= 10 && m2 >= m1 * 0.8, `debris on a standing mech is caught and stays: ${m1} grains, ${m2} after 6 s more`);
await view('load-mech', m.x, m.y - sc(40), 6);
// 2. its walk shakes it off
if (PW.units && PW.units.order) PW.units.order(world, m, { type: 'move', x: m.x + sc(700) }); else m.walk = 1;
run(12);
const m3 = n(m);
check(m3 <= m2 * 0.5, `walking, it shakes it off: ${m2} -> ${m3} in 12 s`);
// 3. a helicopter on the ground, its rotor turning: what lands on its roof is shed at once, mostly as dust
const hx = X + sc(1100), h = PW.helis.create(world, { x: hx, side: 'left', facing: 1 }); h.hp = 1e6; run(2);
const d0 = T.stats.loadDust2 || 0, s0 = T.stats.loadShed2 || 0, c0 = T.stats.loadCaught2 || 0;
shower(h.x, h.sload.top, sc(40), sci(6), sci(30));
run(5);
const caughtH = (T.stats.loadCaught2 || 0) - c0, dustH = (T.stats.loadDust2 || 0) - d0, shedH = (T.stats.loadShed2 || 0) - s0;
check(caughtH >= 10 && n(h) <= caughtH * 0.2 && dustH > shedH, `on a helicopter's roof: ${caughtH} caught, ${n(h)} left after 5 s, ${dustH} gone as dust and ${shedH} to the ground`);
// 4. D3: a tank under a load drives a little slower - the same start, its load the same, the weight on and off
const tx = X + sc(300), t = T.create(world, { x: tx, side: 'left', style: 'modern', facing: 1 }); t.hp = 1e6; run(1);
for (let k = 0; k < 6; k += 1) { shower(t.x, t.y - sc(30), sc(40), sci(6), sci(30)); run(2); }
run(4);
const A = X + sc(700);
const keep = t.load ? { b: t.load.b.map((c) => c.slice()), c: t.load.c.map((c) => c.slice()), n: t.load.n } : null;
const pace = () => { t.x = A; t.v = 0; t.angle = 0; T.settle(world, t, 0); if (keep) t.load = { b: keep.b.map((c) => c.slice()), c: keep.c.map((c) => c.slice()), n: keep.n }; const x0 = t.x; for (let k = 0; k < 5; k += 1) { T.drive(t, 1); run(1); } const d = t.x - x0; T.drive(t, 0); t.v = 0; return d; };
const w = T.weighed(t), pOn = pace();
PW.LOAD_WEIGHT = false; const pOff = pace(); PW.LOAD_WEIGHT = undefined;
const ratio = pOn / pOff;
check(keep && keep.n >= 40 && w < 1 && w > 0.96 && ratio < 0.999 && ratio > 0.95, `a tank under ${keep ? keep.n : 0} grains: its pace x${w.toFixed(3)}; it covers ${(ratio * 100).toFixed(1)}% of the ground it does with the weight off (${Math.round(pOn)} vs ${Math.round(pOff)} in 5 s)`);
// 5. D3: a round striking it jolts its load off
t.x = tx; t.v = 0; T.settle(world, t, 0);
for (let k = 0; k < 4; k += 1) { shower(t.x, t.y - sc(30), sc(40), sci(6), sci(30)); run(2); }
run(5);
const before = t.load ? t.load.n : 0, k0 = T.stats.loadKnocked || 0;
const s = PW.shots.fire(world, { kind: 'ap', x: t.x - sc(300), y: t.y - sc(14), dx: 1, dy: 0, side: 'right' });
run(0.3);
const after = t.load ? t.load.n : 0;
check((T.stats.loadKnocked || 0) > k0 && after < before, `a round striking it jolts its load: ${before} -> ${after} grains (${s.done ? 'struck' : 'in flight'})`);
// 6. flags off: a standing mech catches nothing; no weight
PW.LOAD_ALL = false;
const m6 = PW.mechs.create(world, { x: X + sc(1400), y: g - 1, side: 'left', facing: -1 }); m6.hp = 1e6; run(2);
shower(m6.x, m6.y - sc(80), sc(20), sci(6), sci(30)); run(4);
check(n(m6) === 0, `with PW.LOAD_ALL off a mech carries nothing (${n(m6)})`);
PW.LOAD_ALL = undefined;
pwApp.setPaused(false);
return { checks, shots };
