// Three layers (the user's, 12-11), PS's half: the lift's AIR COLUMN (plan R2b) - PW.ducts, one velocity
// box over a spine's shaft in the back grid. Run with --params=seed=N&det=1. A shaft is cut up the
// tallest tower - moved behind the street - from a lid over its ground floor (the emitter) out through
// its roof (the vent), walled either side; its own cell sim and particles run the back grid.
// 1. smoke in the shaft goes up it and out of the vent far faster with the column on than without, and
//    out of the vent into the open it goes in front (the world's air, FRONT);
// 2. light grains in it are carried up, heavy lumps fall through it to the emitter;
// 3. heavy stuff lying over the emitter chokes it: the column fades out within DUCT_FADE and a look,
//    and cleared, comes back;
// 4. a breach in the shaft's wall: the column lifts nothing above it, a jet of dust leaks out of it,
//    and the wall made good, it lifts to the top again;
// 5. its core dead, the column fades out within DUCT_FADE and a look;
// 6. a fire climbs the shaft - from a room by it to the room by it over it - in SHAFT_UP, not the
//    stairs' UP.
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
if (!PW.layers || !PW.ducts || !PW.createSim) { check(false, `PW.layers, PW.ducts and pw-sim are in (${!!PW.layers}, ${!!PW.ducts}, ${!!PW.createSim})`); return { checks }; }
pwApp.stepWorld(60 * 90);
let b = null, best = 0;
for (const q of world.buildings || []) { if (!q || !q.body || q.ruined || q.underConstruction) continue; const h = q.body.bottom - q.body.top; if (h > best) { best = h; b = q; } }
check(!!b, `a standing building to cut a shaft up (${b ? `#${b.id} ${b.type}, ${best} rows` : 'none'})`);
if (!b) return { checks };
const W = world.width, M = PW.M, sci = PW.sci || ((n) => n);
const back = PW.layers.createBackGrid(world);
const copy = PW.layers.copyBuilding(world, back, b.id, 0);
PW.layers.notePopulated(back);
for (let x = copy.x0; x <= copy.x1; x += 1) for (let y = copy.yTop; y <= copy.yBot; y += 1) if (PW.getOwner(world, x, y) === b.id) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setOwner(world, x, y, 0); }
world.backGrid = back;
// (the tower held by the back grid: the world's structure leaves it be - gone from the middle, it
// would judge it fallen)
back.held = new Set([b.id]);
if (!back.particles) back.particles = PW.createParticles(back);
const sim = PW.createSim(back);
// (the shaft: SW cells across at the tower's middle, from its lid - LID rows over its bottom - out
// through its roof; its walls a cell thick either side, its inside with a wall behind it)
const SW = Math.max(3, sci(10)), cx = Math.round((b.body.left + b.body.right) / 2), x0 = cx - (SW >> 1), x1 = x0 + SW - 1;
const yBottom = b.body.bottom - sci(8), yTop = b.body.top - 2, roof = b.body.top;
const WALL = PW.M.CONCRETE, TONE = PW.abgr(90, 96, 104);
for (let y = yTop; y <= yBottom; y += 1) {
  for (let x = x0 - 1; x <= x1 + 1; x += 1) {
    const edge = x === x0 - 1 || x === x1 + 1;
    if (y === yBottom || (edge && y >= roof)) { PW.set(back, x, y, WALL); PW.setOwner(back, x, y, b.id); }
    else if (!edge) { PW.set(back, x, y, M.AIR); if (y >= roof) { PW.setOwner(back, x, y, b.id); PW.setLayer(back, 'back', x, y, TONE); } else { PW.setOwner(back, x, y, 0); PW.setLayer(back, 'back', x, y, 0); } }
  }
}
const inShaft = (y) => y >= roof && y < yBottom;
const step = (n) => { for (let t = 0; t < n; t += 1) { pwApp.stepWorld(1); sim.step(3); back.particles.step(1 / 60); PW.ducts.step(back, 1 / 60); } };
const gasIn = () => { let n = 0; for (let y = roof; y < yBottom; y += 1) for (let x = x0; x <= x1; x += 1) if (PW.mat.phase[back.mat[y * W + x] & 63] === PW.PHASE.GAS) n += 1; return n; };
const fill = () => { let n = 0; for (let y = yBottom - sci(20); y < yBottom; y += 1) for (let x = x0; x <= x1; x += 1) if ((back.mat[y * W + x] & 63) === M.AIR) { PW.set(back, x, y, M.SMOKE | 3 << 6); n += 1; } return n; };
const clearShaft = () => { for (let y = yTop; y < yBottom; y += 1) for (let x = x0; x <= x1; x += 1) if ((back.mat[y * W + x] & 63) !== M.AIR) PW.set(back, x, y, M.AIR, { quiet: true }); };
// 1. (without the column, then with it)
const n0 = fill(); step(120); const left0 = gasIn(); clearShaft();
let alive = true;
const duct = PW.ducts.add(back, { x0, x1, yTop, yBottom, owner: b.id, alive: () => alive });
step(60);
const out0 = sim.stats.outFront || 0;
const n1 = fill(); step(120); const left1 = gasIn(); const out1 = (sim.stats.outFront || 0) - out0;
let above = 0; for (let y = 2; y < yTop; y += 1) for (let x = x0 - 6; x <= x1 + 6; x += 1) if (PW.mat.phase[back.mat[y * W + x] & 63] === PW.PHASE.GAS) above += 1;
check(duct.strength > 0.99 && left1 < n1 * 0.25 && left1 < left0 * 0.5 && out1 > 0 && above <= Math.max(5, n1 * 0.1),
  `1. smoke in the shaft goes up it and out: ${n0} cells let go over the emitter - in the shaft after 2 s without the column ${left0} cells of it (spread as it thins); with it (strength ${duct.strength.toFixed(2)}), of ${n1}, ${left1} - out of the vent into the open in front ${out1} cells, ${above} still behind over the roof, on their way out`);
// 2. (light grains and heavy lumps let go in the shaft, still)
clearShaft();
const P = back.particles, F = PW.PARTICLE, yStart = yBottom - sci(6);
for (let k = 0; k < 12; k += 1) P.spawn(x0 + 0.5 + (k % SW), yStart + 0.5 - (k / SW | 0), 0, 0, M.SAND, 0, F.LAND, 6);
for (let k = 0; k < SW; k += 1) P.spawn(x0 + 0.5 + k, yStart - sci(40) + 0.5, 0, 0, M.LOOSE_STONE, 0, F.LAND, 6);
step(20);
let rising = 0, falling = 0;
P.scan((i) => { if (P.px[i] >= x0 && P.px[i] < x1 + 1 && inShaft(P.py[i] | 0)) { if (P.vy[i] < -PW.ducts.LIFT * 0.3) rising += 1; else if (P.vy[i] > 0) falling += 1; } });
step(90);
let stoneLow = 0, sandLow = 0;
for (let y = yBottom - sci(6); y < yBottom; y += 1) for (let x = x0; x <= x1; x += 1) { const id = back.mat[y * W + x] & 63; if (id === M.LOOSE_STONE) stoneLow += 1; if (id === M.SAND) sandLow += 1; }
check(rising >= 8 && falling >= 1 && stoneLow >= 1 && sandLow === 0,
  `2. light grains in the shaft are carried up it, heavy lumps fall through it: of 12 grains of sand let go over the emitter, ${rising} going up a third of a second on; ${falling} lumps of stone coming down, ${stoneLow} cells of it lying on the emitter 1.8 s on, no sand (${sandLow})`);
// 3.
clearShaft(); step(60);
const s0 = duct.strength;
for (let x = x0; x <= x1; x += 1) { PW.set(back, x, yBottom - 1, M.RUIN); PW.set(back, x, yBottom - 2, M.RUIN); }
step(15 + 90 + 6);
const choked = duct.choked, s1 = duct.strength;
for (let x = x0; x <= x1; x += 1) { PW.set(back, x, yBottom - 1, M.AIR); PW.set(back, x, yBottom - 2, M.AIR); }
step(15 + 30 + 6);
check(s0 > 0.99 && choked && s1 === 0 && duct.strength > 0.99,
  `3. heavy stuff lying over the emitter chokes it: strength ${s0.toFixed(2)} -> ${s1.toFixed(2)} 1.85 s after a slab of ruin came to lie on it (choked ${choked}); cleared, back to ${duct.strength.toFixed(2)} in 0.85 s`);
// 4.
const ym = Math.round((roof + yBottom) / 2);
const holed = []; for (let y = ym - 1; y <= ym + 1; y += 1) { holed.push(y); PW.set(back, x0 - 1, y, M.AIR); }
step(16);
const breachY = duct.breachY, liftTop = duct.liftTop;
let jet = 0; world.particles.scan((i) => { if ((world.particles.flags[i] & F.SMOKE) && Math.abs(world.particles.px[i] - (x0 - 1)) < sci(40) && Math.abs(world.particles.py[i] - ym) < sci(20)) jet += 1; });
const liftOver = PW.ducts.lift(world, x0 + 1, ym - sci(10)), liftUnder = PW.ducts.lift(world, x0 + 1, ym + sci(10));
for (const y of holed) { PW.set(back, x0 - 1, y, WALL); PW.setOwner(back, x0 - 1, y, b.id); }
step(16);
check(breachY === ym + 1 && liftTop === ym + 1 && liftOver === 0 && liftUnder > 0 && jet > 0 && duct.liftTop === yTop,
  `4. a breach in the shaft's wall (3 cells at row ${ym}): found at row ${breachY}, the column lifting up to there only (${liftTop}) - over it ${liftOver.toFixed(0)} cells/s, under it ${liftUnder.toFixed(0)}; a jet of dust leaking out of it (${jet} wisps in front); the wall made good, it lifts to the top again (${duct.liftTop} = ${yTop})`);
// 5.
alive = false;
step(15 + 90 + 6);
const s5 = duct.strength;
alive = true; step(15 + 30 + 6);
check(s5 === 0 && duct.strength > 0.99, `5. its core dead, the column fades out (strength ${s5.toFixed(2)} 1.85 s on); its core alive again, back to ${duct.strength.toFixed(2)}`);
// 6. (a room by the shaft lit low in the tower: the room by it over it catches by the shaft)
if (PW.createHeat) {
  back.heatSystem = PW.createHeat(back);
  const H = back.heatSystem, f = H.rooms.of(b);
  const by = (r) => b.ox + r.bx1 >= x0 - 2 && b.ox + r.bx0 <= x1 + 2;
  let a = -1, up = -1;
  if (f) for (let i = 0; i < f.g.rooms.length && a < 0; i += 1) { const r = f.g.rooms[i]; if (!by(r) || b.oy + r.by1 < roof || b.oy + r.by0 > yBottom) continue; for (const l of r.links) if (l.kind === 'up' && by(f.g.rooms[l.to])) { a = i; up = l.to; break; } }
  if (a < 0) check(false, `6. a room by the shaft with one by it over it (${f ? f.g.rooms.length : 0} rooms, none)`);
  else {
    const R = H.rooms.R;
    H.rooms.light(b, a);
    const t0 = world.tick; let caught = -1;
    for (let t = 0; t < 60 * 40 && caught < 0; t += 1) { step(1); H.step(1); const g = H.rooms.of(b); if (g && g.st[up] >= 1) caught = world.tick - t0; }
    const s = caught / 60, want = R.ENGULF + R.SHAFT_UP;
    check(caught > 0 && s <= want + 2 && s < R.ENGULF + R.UP - 2,
      `6. up the shaft a fire climbs faster than up the stairs: room ${a} by the shaft lit, room ${up} by it over it caught ${s.toFixed(1)} s on (engulfed in ${R.ENGULF} s, up the shaft ${R.SHAFT_UP} s: ${want} s; up the stairs it would be ${R.ENGULF + R.UP} s)`);
  }
}
PW.ducts.remove(duct);
world.backGrid = undefined;
return { checks };
