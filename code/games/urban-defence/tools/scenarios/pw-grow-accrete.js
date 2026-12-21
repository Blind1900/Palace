// THE GROWTH ENGINE, stage 3 (the user's 12-14: a building never erases itself to build its upgraded
// version; board/STAGE3-PLAN-wgm-12-14.md). Capital lab, det, flags GROW_ACCRETE:1 (with the layers): a
// capital seed is dropped and grown, then levelled up by hand. Across the level-up:
//   1. it grew in place by re-targeting (the town's accreted count rose), the same record id;
//   2. it is never ruined while it grows (a site: PS's review);
//   3. no cell it had that the new canvas also wants is ever taken from it (owner kept at every look);
//   4. it finishes whole (health >= 0.9) and its job ends, the old body's unwanted cells taken out.
const { world } = pwLab;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const G = pwLab.growth;
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
let at = sci(1200), spread = 1e9;
for (let x = sci(500); x < world.width - sci(2100); x += sci(60)) {
  let lo = 1e9, hi = -1e9;
  for (let d = 0; d < sci(1600); d += sci(20)) { const g = world.groundTop[x + d]; lo = Math.min(lo, g); hi = Math.max(hi, g); }
  if (hi - lo < spread) { spread = hi - lo; at = x + sci(800); }
}
pwLab.setSpeed(20);
pwLab.drop(at, 'capital', 'modern');
pwLab.stepWorld(60 * 25);
const city = G.cities[0];
info(`GROW_ACCRETE ${!!PW.GROW_ACCRETE}; capital #${city && city.id} level ${city && city.level}, main #${city && city.main && city.main.owner}`);
const id = city && city.main && city.main.owner;
const rec0 = id && world.buildings[id - 1];
check(!!rec0 && !rec0.ruined, `a standing capital main to level up (#${id})`);
if (rec0) {
  const grid = PW.gridOf ? PW.gridOf(world, rec0) : world;
  const own0 = new Set();
  for (let y = rec0.oy; y < rec0.oy + rec0.canvas.height; y += 1) for (let x = rec0.ox; x < rec0.ox + rec0.canvas.width; x += 1) if (PW.getOwner(grid, x, y) === id) own0.add(y * world.width + x);
  const acc0 = city.accreted || 0;
  G._levelUp(city);
  const rec = world.buildings[id - 1];
  check((city.accreted || 0) > acc0 && rec === rec0, `1 - it grows into its next canvas in place: re-targeted (${(city.accreted || 0) - acc0}), the same record #${rec && rec.id}`);
  // the cells it had that the new canvas also wants
  const keep = [];
  const c = rec.canvas;
  for (const i of own0) {
    const x = i % world.width, y = (i / world.width) | 0, lx = x - rec.ox, ly = y - rec.oy;
    if (lx >= 0 && ly >= 0 && lx < c.width && ly < c.height && c.mat[ly * c.width + lx]) keep.push(i);
  }
  let ruinedSeen = false, looks = 0, done = false;
  const lostSet = new Set();
  // (the window: 12 min - the 12-21 size ladder gives a level-up a canvas up to 2.3x the cells, grown at the same pace, so the
  // old 6 min no longer held; the time it took is reported so the pace stays visible)
  let finishedAt = -1;
  for (let s = 0; s < 12 * 60 && !done; s += 5) {
    pwLab.stepWorld(60 * 5);
    if (!done && !world.repair.jobs.has(id)) finishedAt = s + 5;
    looks += 1;
    if (rec.ruined) ruinedSeen = true;
    for (const i of keep) if (PW.getOwner(grid, i % world.width, (i / world.width) | 0) !== id) lostSet.add(i);
    done = !world.repair.jobs.has(id);
  }
  info(`the level-up's build took ${finishedAt < 0 ? 'over 12 min' : finishedAt + ' s'}`);
  info(`${own0.size} cells before, ${keep.length} of them wanted by the new canvas; ${looks} looks; health ${rec.health && rec.health.toFixed(2)}; job ${done ? 'done' : 'still running'}; old-only cells taken out ${world.repair.stats ? world.repair.stats.accreteCleared || 0 : '?'}`);
  check(!ruinedSeen, '2 - never ruined while it grows (a site)');
  check(lostSet.size === 0, `3 - no cell it had that the new canvas also wants is ever taken from it (${lostSet.size} cells lost at some look, of ${keep.length})`);
  check(done && (rec.health || 0) >= 0.9, `4 - it finishes whole (health ${(rec.health || 0).toFixed(2)}, job ${done ? 'done' : 'running'})`);
}
return { checks };
