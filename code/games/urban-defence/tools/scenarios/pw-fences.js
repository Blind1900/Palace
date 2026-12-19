// N89 (the user's: a base's fences and T-walls stop the enemy's troopers, never the base's own troopers,
// tanks or mechs; tanks drive over them or shoot across them) - PS's units half. pixel-world, det=1: a
// military seed dropped on open ground grows its base (eight times as fast); its barriers - a T-wall
// block, concrete three cells thick, and a run of chain-link, steel a cell thick, FENCE_H high, flagged
// FENCE, the main building's own and its gate spans, as its perimeter is laid (WGM's N155) - are laid
// across a stretch of the wilds levelled flat (the base's own perimeter stands where the ground lets
// it, at the lip of its plateau as often as not, a bank under it no man or hull climbs):
// - its own trooper goes through its T-wall; the enemy's is stopped at it;
// - its own tank drives through it, leaving it whole; the enemy's runs it down - and the base's
//   buildings are not pushed by it, as by a wall of theirs it drove into;
// - a round goes through its chain-link; one at its T-wall stops there;
// - its own mech walks through a wall of its base too tall to hop; the enemy's, walking, is stopped.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world, layout } = pwApp;
const eng = world.capitalGrowth, M = PW.M, FENCE = PW.FLAG.FENCE || 0;
const view = async (name, x, y, z) => { pwApp.focus(x, y, z); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name)); };
const id = (x, y) => PW.get(world, x, y) & 63;
// (the game's scale, PW.SCALE: lengths today's over k - the barriers' height WGM's Li(13); their
// thickness, three cells and one, as WGM lays them at any scale; places on the map over its extent)
const sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n), W = (PW.SCALE && PW.SCALE.world) || 1;
const DT = 1 / 60, FENCE_H = sci(13);
world.buildSpeed = 8;
if (world.stock && world.stock.left) { world.stock.left.hm = 1e6; world.stock.left.sm = 1e5; }
const secs = (s) => { for (let k = 0; k < s; k += 1) pwApp.stepWorld(60); };
let base = null;
// (on OPEN ground: off every mountain's span, on past the left's outer one if need be - with the five mountains the
// old 24 tries all fell on its flank and lake, s3, and since hangars keep off flanks over 0.7 none took - WGM 12-19)
const onMountain = (x) => (layout.mountains || []).some((m) => Math.abs(x - m.x) <= m.half + 60 / W);
// (the old spots first, as they were; then the rest of the open ground, the HIGHEST first - the barriers' stretch below
// is wanted at or under the base's grade, and a base dropped in the low gap by the wide lake left none: s3)
const spots = [];
for (let k = 0; k < 120; k += 1) { const x = Math.round(layout.sites[0].x1 + 1400 / W + k * 160 / W); if (x < world.width - 200 / W && !onMountain(x)) spots.push(x); }
const first = spots.filter((x) => x <= Math.round(layout.sites[0].x1 + 1400 / W + 23 * 160 / W));
const rest = spots.filter((x) => !first.includes(x)).sort((a, b) => world.groundTop[a] - world.groundTop[b]);
for (const x of [...first, ...rest]) {
  if (base || !eng) break;
  const r = eng.drop(x, 'military', 'modern', 'left');
  if (r && r.city && r.city.setting !== 'mountain') base = r.city;
}
const built = (c) => { const r = world.buildings[c.main.owner - 1]; return r && !r.underConstruction; };
if (!base || !FENCE) check(false, `a military seed taking on open ground, and FLAG.FENCE (${!!base}, ${FENCE})`);
else {
  for (let s = 0; s < 150 && !built(base); s += 1) secs(1);
  // (no level-ups while the barriers are tried - the fixture's own: a level-up's growth job counts
  // the T-wall this test lays as a walled doorway of the base's, and the site never closes. Seed 7
  // with the side ranges' passes (12-15) levelled the base 2 -> 6 in its first half minute, its main
  // a site for good and its own trooper stopped at the wall. MIL_TOP is 6: no level past it.)
  base.level = Math.max(base.level, 6);
  secs(5);
  // (its main building's record as it stands now - eight times as fast the base levels up while it is
  // looked at, and a level-up sets its main down afresh, a new record in its place: the test's T-wall
  // laid on the old one's gates was no gate of the base's - seed 11 at ?scale=2, its own men stopped at it)
  let rec = world.buildings[base.main.owner - 1];
  const live = () => (rec = world.buildings[base.main.owner - 1] || rec);
  const real = Object.values(base.fences || {}).filter(Boolean);
  info(`base ${rec.id} (${rec.faction || rec.side}) at ${base.x}; its perimeter: ${real.map((f) => `${f.wall ? 'T-wall' : 'gate'} at ${f.x}`).join(', ') || 'none yet'}`);
  // (a stretch of the wilds 700 wide, away from the base: cleared over its highest ground, stone under -
  // from a whole cell: at the game's scale the wilds' bounds may fall between cells)
  let x0 = -1;
  const LEN = sci(700);
  // (on the plains, off any mountain - its relief low the stretch's length - and no higher than the base's
  // grade: a barrier standing over its building's grade is the THREE LAYERS' (R2a: every tank drives
  // through every built thing in the middle, any side's), and the N89 rule tried here is the one for the
  // base's barriers at and under it. Since the five mountains, 12-19, the first stretch the wilds gave was
  // on the side mountain at 4508, 130 rows over the base's grade: the enemy's hull drove through the wall
  // untouched, 0 of 21 crushed)
  const relief = (x) => (layout.relief ? layout.relief[Math.max(0, Math.min(world.width - 1, x))] || 0 : 0);
  // (the WHOLE barrier under the grade - its top row too: pw-tank meets() passes a building's cells over its ground (y < b.ground)
  // as R2a's; a stretch level with the grade, s3's 831 = 831 with the five mountains, stood the wall's 13 rows over it)
  const plain = (x) => { for (let d = 0; d <= sci(700); d += sci(10)) if (relief(x + d) >= 0.15 || world.groundTop[x + d] < rec.ground + FENCE_H + 2) return false; return true; };
  for (const z of layout.wilds) for (let x = Math.ceil(z.x0) + sci(100); x0 < 0 && x + sci(800) < z.x1; x += sci(50)) if (Math.abs(x + sci(350) - base.x) > sc(2500) && plain(x)) x0 = x;
  if (x0 < 0) check(false, 'a stretch of the wilds for the barriers');
  else {
    let g = Infinity;
    const tops = [];
    for (let x = x0; x <= x0 + LEN; x += 1) { tops.push(world.groundTop[x]); g = Math.min(g, world.groundTop[x]); }
    for (let x = x0; x <= x0 + LEN; x += 1) {
      for (let y = g - sci(200); y < g; y += 1) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setLayer(world, 'deco', x, y, 0); PW.setLayer(world, 'back', x, y, 0); }
      for (let y = g; y <= Math.max(tops[x - x0], g + sci(30)); y += 1) if (y < g + sci(30) || PW.mat.open[id(x, y)]) { PW.set(world, x, y, M.STONE, { quiet: true }); PW.setLayer(world, 'deco', x, y, 0); }
    }
    for (let k = (world.flora || []).length - 1; k >= 0; k -= 1) if (world.flora[k].anchorX >= x0 - sci(10) && world.flora[k].anchorX <= x0 + LEN + sci(10)) world.flora.splice(k, 1);
    PW.rebuildGroundTop(world);
    const bx = x0 + sci(350);
    info(`the stretch at ${x0}..${x0 + LEN}, ground ${g}; the base's main #${rec.id} grade ${rec.ground}, relief at the base ${layout.relief ? (layout.relief[Math.round(base.x)] || 0).toFixed(2) : '-'}`);
    // (the base's barrier across it, at bx: a T-wall block or a run of chain-link - laid afresh)
    let laid = [];
    const lay = (wall) => {
      for (const [x, y] of laid) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setFlag(world, x, y, FENCE, false); PW.setOwner(world, x, y, 0); }
      rec.gates = (rec.gates || []).filter((q) => q.fence !== 'n89-test');
      live();
      laid = [];
      for (let k = 0; k < (wall ? 3 : 1); k += 1) {
        const x = bx + k;
        for (let y = g - FENCE_H; y < g; y += 1) {
          PW.set(world, x, y, wall ? M.CONCRETE : M.STEEL, { quiet: true });
          PW.setFlag(world, x, y, FENCE, true);
          PW.setOwner(world, x, y, rec.id);
          laid.push([x, y]);
        }
        rec.gates.push({ x, y0: g - FENCE_H, y1: g - 1, fence: 'n89-test' });
      }
      PW.wakeArea(world, bx - sci(10), g - sci(30), bx + sci(10), g + sci(2));
      secs(1);   // (the units' gate spans - see PW.tanks.gatesOf - kept a second)
      // (set down afresh meanwhile: the barrier the new record's, and its spans a second again)
      const was = rec;
      if (live() !== was) {
        rec.gates = [...(rec.gates || []), ...(was.gates || []).filter((q) => q.fence === 'n89-test')];
        for (const [x, y] of laid) PW.setOwner(world, x, y, rec.id);
        secs(1);
      }
    };
    const whole = () => laid.filter(([x, y]) => (PW.getFlags(world, x, y) & FENCE) && PW.mat.structural[id(x, y)]).length;
    // 1. Troopers: its own goes through its T-wall, the enemy's is stopped at it.
    lay(true);
    await view('n89-twall', bx, g - sc(20), 7);
    const U = PW.troops;
    // (and set down afresh while the view was taken - the base grows on as the page draws; with the
    // work gate its level-ups land later, seed 3 in the view's moment: the barrier carried over again,
    // and the walk waits for the new main to stand - a site's spans are no way through yet; 60 s at most)
    const keep = () => {
      const was = rec;
      for (let s2 = 0; s2 < 60 && live() && rec.underConstruction; s2 += 1) secs(1);
      if (live() === was) return;
      rec.gates = [...(rec.gates || []), ...(was.gates || []).filter((q) => q.fence === 'n89-test')];
      for (const [x, y] of laid) PW.setOwner(world, x, y, rec.id);
      secs(1);
    };
    const walk = (side) => {
      keep();
      world.troops = [];
      const t = U.create(world, { x: bx + sci(80) + 0.5, y: g - 1, side });
      if (!U.goTo(world, t, bx - sci(80), g - 1)) t.walk = -1;
      for (let k = 0; k < 60 * 6; k += 1) U.step(world, DT);
      const x = t.x; world.troops = [];
      return x;
    };
    const ownX = walk('left'), foeX = walk('right');
    check(ownX < bx - sci(40) && foeX > bx + 2,
      `its own trooper goes through its T-wall (${Math.round(bx - ownX)} cells past it); the enemy's is stopped at it (${Math.round(foeX - bx - 3)} cells short of it)`);
    // 2. Tanks: its own drives through it, the wall whole; the enemy's runs it down, the base unpushed.
    const T = PW.tanks;
    const drive = (side) => {
      world.tanks = [];
      const t = T.create(world, { style: 'modern', side, x: bx + sci(160), y: g, facing: -1 });
      T.drive(t, -1);
      for (let k = 0; k < 60 * 7; k += 1) T.step(world, DT);
      const x = t.x; world.tanks = [];
      return x;
    };
    const before = whole(), health0 = rec.health ?? 1, failed0 = (rec.failed || []).length;
    const ownT = drive('left'), afterOwn = whole();
    const foeT = drive('right'), afterFoe = whole();
    secs(3);
    check(ownT < bx - sci(60) && afterOwn === before,
      `its own tank drives through its T-wall (${Math.round(bx - ownT)} cells past it), the wall left whole (${afterOwn} of ${before} cells)`);
    check(foeT < bx - sci(60) && afterFoe < before * 0.5 && (rec.failed || []).length === failed0 && (rec.health ?? 1) >= health0 - 0.01,
      `the enemy's tank runs it down (${before - afterFoe} of ${before} cells crushed, ${Math.round(bx - foeT)} cells past it) - the base's buildings not pushed by it (health ${(rec.health ?? 1).toFixed(2)}, ${(rec.failed || []).length - failed0} given way)`);
    await view('n89-twall-run-down', bx, g - sc(20), 6);
    // 3. Rounds: through its chain-link; at its T-wall, stopped.
    const shoot = () => {
      world.shots = [];
      const s = PW.shots.fire(world, { kind: 'bullet', x: bx + sci(60) + 0.5, y: g - FENCE_H / 2, dx: -1, dy: 0, side: 'right', spread: 0 });
      let far = s.x;
      for (let k = 0; k < 90 && !s.done; k += 1) { PW.shots.step(world, DT); far = s.x; }
      world.shots = [];
      return far;
    };
    lay(false);
    const through = shoot();
    lay(true);
    const stopped = shoot();
    check(through < bx - sci(20) && stopped > bx - 2,
      `a round goes through its chain-link (${Math.round(bx - through)} cells past it); one at its T-wall stops there (${Math.round(stopped - bx)} cells from it)`);
    // 4. Mechs: its own walks through a wall of its base too tall to hop (the watch tower's foot, say -
    // its gate span 40 rows up); the enemy's, walking, is stopped at it.
    for (const [x, y] of laid) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setFlag(world, x, y, FENCE, false); PW.setOwner(world, x, y, 0); }
    rec.gates = (rec.gates || []).filter((q) => q.fence !== 'n89-test');
    live();
    laid = [];
    const TALL = sci(40);
    for (let k = 0; k < 3; k += 1) {
      for (let y = g - TALL; y < g; y += 1) { PW.set(world, bx + k, y, M.CONCRETE, { quiet: true }); PW.setOwner(world, bx + k, y, rec.id); laid.push([bx + k, y]); }
      rec.gates.push({ x: bx + k, y0: g - TALL, y1: g - 1, fence: 'n89-test' });
    }
    secs(1);
    const X = PW.mechs;
    const stride = (side) => {
      world.mechs = [];
      const m = X.create(world, { x: bx + sci(120), y: g - 1, side, facing: -1 });
      X.walk(m, -1);
      for (let k = 0; k < 60 * 6; k += 1) PW.tanks.step(world, DT);
      const x = m.x; world.mechs = [];
      return x;
    };
    const ownM = stride('left'), foeM = stride('right');
    // (THE LAYERS' CONTRACT, 12-12: a BUILDING's wall is no barricade - every mech passes it,
    // its own side's and the enemy's; the T-WALL checks above keep the enemy-barricade hold.
    // The flag-off enemy-stops-at-the-wall retires with the user's rule, logged with the flip.)
    check(ownM < bx - sci(30) && foeM < bx - sci(30),
      `every mech walks through the base's wall too tall to hop - its own (${Math.round(bx - ownM)} cells past it) and the enemy's (${Math.round(bx - foeM)} past; a building's wall is no barricade - the T-wall holds them instead, 12-12)`);
    for (const [x, y] of laid) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setOwner(world, x, y, 0); }
    rec.gates = (rec.gates || []).filter((q) => q.fence !== 'n89-test');
  }
}
return { checks, shots: shots.length };
