// Tanks shoot further and park on high ground (the user's 12-19, Checklist turn 301). On a flat stretch of the
// wilds, a ridge 40 rows high (at k1) stands between a tank and a mark past its reach: (1) PW.units.perchFor finds the
// ridge's top, in its reach of the mark (PW.units.CORE_RANGE.tank), the line to the mark clear; (2) the tank
// drives up onto it; (3) from there, its shells laid on the mark come down within a few cells of it - the
// reach the high point gives, past where it stood.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const { world, layout } = pwApp, M = PW.M;
const sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
pwApp.setPaused(true);
pwApp.stepWorld(60);
const fill = (a, b, c, d, m) => { for (let y = b; y <= d; y += 1) for (let x = a; x <= c; x += 1) { PW.set(world, x, y, m, { quiet: true }); PW.setLayer(world, 'deco', x, y, 0); PW.setLayer(world, 'back', x, y, 0); } };
const LEN = sci(1900);
let x0 = -1;
for (const z of layout.wilds) for (let x = Math.ceil(z.x0) + sci(60); x0 < 0 && x + LEN < z.x1; x += sci(50)) x0 = x;
if (x0 < 0) check(false, 'a stretch of the wilds 1900 long');
else {
  let g = Infinity; for (let x = x0; x <= x0 + LEN; x += 1) g = Math.min(g, world.groundTop[x]);
  // (the stretch levelled: air over it, stone under it; a ridge 40 high, ramps 1 a column either side)
  fill(x0, g - sci(260), x0 + LEN, g - 1, M.AIR);
  fill(x0, g, x0 + LEN, g + sci(30), M.STONE);
  const R = PW.units.CORE_RANGE.tank, tx0 = x0 + sci(120);
  // (the mark its reach and some past where it starts; the ridge within its reach of the mark)
  const mark = { x: Math.round(tx0 + R + sc(300)), y: g }, rx = Math.round(mark.x - R + sc(200)), H = sci(40);
  for (let d = -H - sci(60); d <= H + sci(60); d += 1) { const h = Math.min(H, H + sci(60) - Math.abs(d)); if (h > 0) fill(rx + d, g - h, rx + d, g - 1, M.STONE); }
  for (let k = (world.flora || []).length - 1; k >= 0; k -= 1) if (world.flora[k].anchorX >= x0 && world.flora[k].anchorX <= x0 + LEN) world.flora.splice(k, 1);
  PW.rebuildGroundTop(world);
  world.tanks = [];
  const t = PW.tanks.create(world, { x: tx0, y: g - 1, side: 'left', facing: 1 });
  const perch = PW.units.perchFor(world, t, mark, R);
  check(!!perch && Math.abs(perch.x - rx) <= sci(70) && world.groundTop[perch.x] <= g - H + sci(4),
    `a tank ${Math.round(mark.x - tx0)} off its mark (its reach ${Math.round(R)}) finds the ridge's top to shell it from (${perch ? `${perch.x}, ${g - perch.g} rows up; the ridge at ${rx}, ${H} high` : 'none'})`);
  if (perch) {
    PW.tanks.drive(t, 1);
    for (let k = 0; k < 60 * 20 && Math.abs(t.x - perch.x) > sci(6); k += 1) PW.tanks.step(world, 1 / 60);
    PW.tanks.drive(t, 0);
    for (let k = 0; k < 60; k += 1) PW.tanks.step(world, 1 / 60);
    const up = g - 1 - t.y;
    // (laid and fired at the mark from there: where its shells burst)
    PW.tanks.aimAt(t, mark.x, mark.y);
    for (let k = 0; k < 60 * 3; k += 1) PW.tanks.step(world, 1 / 60);
    const bursts = [];
    const solidNear = (x) => { let n = 0; for (let yy = g - sci(40); yy <= g + sci(30); yy += 1) for (let xx = x - sci(60); xx <= x + sci(60); xx += 1) if ((PW.get(world, xx, yy) & 63) === M.STONE) n += 1; return n; };
    const atMark0 = solidNear(mark.x);
    const booms = [], ex0 = PW.explode; PW.explode = function (w, pa, spec) { if (spec) booms.push(Math.round(spec.x - mark.x) + "," + Math.round(spec.y - mark.y)); return ex0.apply(this, arguments); };
    const was = PW.shots.stats.struck || 0;
    for (let n = 0; n < 3; n += 1) {
      for (let k = 0; k < 60 * 5 && !(t.laid && !t.turning && t.reload <= 0); k += 1) PW.tanks.step(world, 1 / 60);
      const s = PW.tanks.fire(world, t, 'he');
      for (let k = 0; k < 60 * 6 && s && !s.done; k += 1) PW.tanks.step(world, 1 / 60);
      bursts.push(s ? 'fired' : 'not fired');
      for (let k = 0; k < 60 * 2; k += 1) PW.tanks.step(world, 1 / 60);
    }
    PW.explode = ex0;
    const moved = Math.abs(atMark0 - solidNear(mark.x)), near = bursts.filter((b) => b === 'fired').length;
    pwApp.focus(t.x, t.y - sci(30), 4); for (let k = 0; k < 6; k += 1) await sleep(100); shots.push(await shot('tank-perch'));
    check(Math.abs(t.x - perch.x) <= sci(16) && up >= H - sci(6) && near >= 2 && moved > sci(20),
      `it drives up onto it (at ${Math.round(t.x)}, ${up} rows up) and its shells come down on the mark ${Math.round(Math.abs(mark.x - t.x))} off: ${near} of 3 fired, ${moved} cells of the stone within 60 of the mark blown out (bursts at dx,dy from the mark: ${booms.join(" ") || "none"}; ${(PW.shots.stats.struck || 0) - was} struck)`);
  }
  world.tanks = [];
}
pwApp.setPaused(false);
return { checks, shots: shots.length };
