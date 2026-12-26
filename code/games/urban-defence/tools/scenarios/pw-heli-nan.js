// THE SEED-3 HANG (PS's hang read 12-25, the Checklist's word for the fix; run with det=1): a helicopter of the computer's on a strike
// was given its mark as { unit } with no x of its own; the tank it was on died, its stand-off read an undefined x, its pilot's sums went
// NaN and the helicopter with them (seed 3, 95affee4, tick 58,900), and a scorch job laid at its NaN place never ended its row walk -
// the match hung at 16:22. Now:
//   1. a helicopter on an { attack, target: { unit } } order whose tank dies stays finite and hovers where it is (the attack ended);
//   2. a helicopter whose state is put to NaN is set back to its last finite one (PW.helis.stats.nanReset);
//   4. a man who dies aboard leaves the cabin (PW.helis.stats.deadAboard);
//   3. a blast at NaN is refused (PW.explodeStats.nanRefused): no scorch job, no smoke burst, and the world steps on.
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
pwApp.setPaused(true);
const H = PW.helis, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const run = (secs) => { for (let k = 0; k < Math.round(secs * 60); k += 1) pwApp.stepWorld(1); };
if (!H || !H.command || !PW.explodeStats) { check(false, `PW.helis.command ${!!(H && H.command)} and PW.explodeStats ${!!PW.explodeStats}`); return { checks }; }
// (a long flat run of open ground in the world's left half, as pw-heli-rockets finds it)
const L = Math.round(sc(1400));
let X = 0, best = Infinity;
for (let x = sci(200); x + L < world.width / 2; x += sci(40)) {
  if ((world.buildings || []).some((b) => b && b.body && x + L > b.body.left && x < b.body.right)) continue;
  let lo = Infinity, hi = -Infinity; for (let xx = x; xx <= x + L; xx += sci(10)) { lo = Math.min(lo, world.groundTop[xx]); hi = Math.max(hi, world.groundTop[xx]); }
  if (hi - lo < best) { best = hi - lo; X = x; }
}
const gAt = (x) => world.groundTop[Math.round(x)];
const fin = (h) => [h.x, h.y, h.vx, h.vy, h.tilt, h.coll].every(Number.isFinite);
// 1. the strike's mark, its tank dying
const hx = X + sc(200), h = H.create(world, { x: hx, y: gAt(hx) - sc(220), side: 'right', facing: 1 }); h.hp = 1e6; H.hover(h, hx, gAt(hx) - sc(220));
run(1);
const tx = X + sc(700), t = PW.tanks.create(world, { x: tx, side: 'left', style: 'modern', facing: -1 }); if (t) t.hp = 1e6;
H.command(world, h, { type: 'attack', target: { unit: t } });
info(`its mark: ${JSON.stringify({ x: h.mark && h.mark.x, target: !!(h.mark && h.mark.target) })} (the tank at ${t ? Math.round(t.x) : '-'})`);
run(3);
const lost0 = H.stats.markLost || 0, mode0 = h.mode;
if (t) { t.dead = true; t.hp = 0; }
let bad = 0; for (let k = 0; k < 6 * 60; k += 1) { pwApp.stepWorld(1); if (!fin(h)) bad += 1; }
check(t && mode0 === 'attack' && bad === 0 && fin(h) && h.mode !== 'attack' && (H.stats.markLost || 0) > lost0,
  `1. on an attack order { target: { unit } }, its tank dead: it stays finite (${bad} ticks not) and ends the attack - mode '${mode0}' -> '${h.mode}', at ${Math.round(h.x)},${Math.round(h.y)}; marks lost ${(H.stats.markLost || 0) - lost0}; its mark's x was ${h.mark ? h.mark.x : 'cleared'}`);
// 2. its state put to NaN: set back
const r0 = H.stats.nanReset || 0, at = { x: h.x, y: h.y };
h.x = NaN; h.vx = NaN; h.tilt = NaN;
run(0.5);
check(fin(h) && (H.stats.nanReset || 0) > r0 && Math.abs(h.x - at.x) < sc(200), `2. its state put to NaN, it is set back to its last finite one (${(H.stats.nanReset || 0) - r0} resets; at ${Math.round(h.x)},${Math.round(h.y)}, was ${Math.round(at.x)},${Math.round(at.y)})`);
// 3. a blast at NaN refused; the world steps on
const n0 = PW.explodeStats.nanRefused || 0, sj = (world.scorches || []).length, sb = (world.smokeBursts || []).length;
PW.explode(world, world.particles, { x: NaN, y: NaN, radius: sc(20), power: 1 });
const sj1 = (world.scorches || []).length, sb1 = (world.smokeBursts || []).length;
const a = performance.now(); run(1); const ms = performance.now() - a;
check((PW.explodeStats.nanRefused || 0) > n0 && sj1 === sj && sb1 === sb && ms < 20000, `3. a blast at NaN is refused (${(PW.explodeStats.nanRefused || 0) - n0} refused; scorch jobs ${sj} -> ${sj1}, smoke bursts ${sb} -> ${sb1}); the world steps on (1 s in ${Math.round(ms)} ms)`);
const i = world.helis.indexOf(h); if (i >= 0) world.helis.splice(i, 1);
if (t) { const j = world.tanks.indexOf(t); if (j >= 0) world.tanks.splice(j, 1); }
// 4. (PS's read (c), 12-25: a man who dies aboard leaves the cabin - kept, it read full and the helicopter never lifted again)
{
  const hx4 = X + sc(500), h4 = H.create(world, { x: hx4, y: gAt(hx4) - sc(200), side: 'right', facing: 1 }); h4.hp = 1e6; H.hover(h4, hx4, gAt(hx4) - sc(200));
  const men4 = [];
  for (let k = 0; k < 3; k += 1) { const u = PW.troops.create(world, { x: hx4 + 0.5, y: gAt(hx4) - 1, side: 'right', facing: 1 }); if (u && H.board(h4, u)) men4.push(u); }
  run(0.5);
  const d0 = H.stats.deadAboard || 0, had = (h4.cabin || []).length;
  if (men4[0]) { men4[0].hp = 0; men4[0].dead = true; }
  run(0.5);
  check(had === 3 && (h4.cabin || []).length === 2 && (H.stats.deadAboard || 0) - d0 === 1 && (h4.cabin || []).every((u) => !u.dead),
    `4. a man who dies aboard leaves the cabin: ${had} aboard, one killed, ${(h4.cabin || []).length} left aboard, all living (deadAboard ${(H.stats.deadAboard || 0) - d0})`);
  for (const u of men4) { u.dead = true; const j = world.troops.indexOf(u); if (j >= 0) world.troops.splice(j, 1); }
  const i4 = world.helis.indexOf(h4); if (i4 >= 0) world.helis.splice(i4, 1);
}
pwApp.setPaused(false);
return { checks, shots: [] };
