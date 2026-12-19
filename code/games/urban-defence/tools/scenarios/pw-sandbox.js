// M2 sandbox physics check (run with --page=pixel-world.html --params=seed=N).
const { world, layout, sim, particles } = pwApp;
const { M } = PW;
// (the game's scale - pw-core's PW.SCALE: lengths in cells are today's over k, sc a float, sci whole
// cells never under 1. k = 1 as before)
const sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
// (N139: the flood's 6 ms sim bound measures the PHYSICS - the deliberately faster build crews
// would ride inside it and dull the canary, so they keep the old pace here; PS's call, 2026-11-29)
PW.NO_FAST_BUILD = true;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 10; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const waterInFlight = () => { let n = 0; for (let i = 0; i < particles.count; i += 1) if (particles.flags[i] & PW.PARTICLE.WATER) n += 1; return n; };
const totalWater = () => pwApp.countWater() + waterInFlight();
const run = (ticks) => pwApp.stepWorld(ticks);

// 1. Tunnel under a lake, breached: floods quickly and conserves water.
// (N133: a map's lakes are its ends' and, some maps, the centre's - the widest there is)
// (of the ordinary kind: not one of the five mountains' WIDE lakes by the centre (l.wide, WGM's batch 16) - there
// the want is the full 50% of the tunnel, but what reaches it in 5 s is the breach's throughput, not the lake's
// water: 26%/22% on s7/s11 through the same shaft. The scene is the breach of an ordinary lake, as before)
const lake = layout.lakes.filter((l) => l.left !== undefined && !l.wide).sort((a, b) => (b.right - b.left) - (a.right - a.left))[0]
  || layout.lakes.filter((l) => l.left !== undefined).sort((a, b) => (b.right - b.left) - (a.right - a.left))[0];
// (its level and shores cells: the map's layout at the scale may give them in parts of one)
const level = Math.round(lake.level), shoreL = Math.round(lake.left), shoreR = Math.round(lake.right);
let deepest = level;
for (let x = shoreL; x <= shoreR; x += 1) deepest = Math.max(deepest, world.groundTop[x]);
// (the deepest point clear of anything built under the lake, like a lake pump's chamber: the
// breach is not cut through a building)
const builtUnder = (x) => { for (let dx = -sci(16); dx <= sci(16); dx += sci(2)) for (let y = level; y < level + sci(420); y += sci(3)) { const o = PW.getOwner(world, x + dx, y); if (o > 0 && o < 50000) return true; } return false; };
let bottomX = lake.x, bottomY = level;
for (let x = shoreL; x <= shoreR; x += 1) {
  if (builtUnder(x)) continue;
  let y = level; while ((PW.get(world, x, y) & 63) === M.WATER) y += 1;
  if (y > bottomY) { bottomY = y; bottomX = x; }
}
const tunnelTop = bottomY + sci(70), tunnelBottom = tunnelTop + sci(40);
const t0 = Math.max(sci(40), bottomX - sci(300)), t1 = Math.min(world.width - sci(40) - 1, bottomX + sci(300));
PW.settlementTools.carveBox(world, t0, tunnelTop, t1, tunnelBottom, 0);
for (let c = 0; c < world.chunkCount; c += 1) if (world.simActive[c]) { /* carving woke nothing that moves yet */ }
const before = totalWater();
// Breach: a shaft from the lake bed into the tunnel (like a crater reaching it). It starts at the bed
// so no water cell is removed by the carving itself.
let bed = bottomY;
for (let x = bottomX - sci(12); x <= bottomX + sci(12); x += 1) { let y = level; while ((PW.get(world, x, y) & 63) === M.WATER) y += 1; bed = Math.max(bed, y); }
for (let y = level; y <= tunnelTop + sci(2); y += 1) for (let x = bottomX - sci(12); x <= bottomX + sci(12); x += 1) {
  const id = PW.get(world, x, y) & 63;
  if (id !== M.WATER && id !== M.AIR) PW.set(world, x, y, M.AIR);
}
for (let y = bed - sci(3); y <= tunnelTop + sci(2); y += 1) for (let x = bottomX - sci(14); x <= bottomX + sci(14); x += 1) PW.wake(world, x, y);
const tunnelCells = (t1 - t0 + 1) * (tunnelBottom - tunnelTop + 1);
const floodFraction = () => {
  let wet = 0;
  for (let y = tunnelTop; y <= tunnelBottom; y += 1) for (let x = t0; x <= t1; x += 1) if ((PW.get(world, x, y) & 63) === M.WATER) wet += 1;
  return wet / tunnelCells;
};
const simStart = pwApp.simTimes.length;
// (the wadeable lakes hold a fraction of the old water - the user's 2026-12-06 cap - so the
// flood is judged against the water that EXISTS: more than half the lake must reach the tunnel
// in the 5 s, up to the old 50%-of-the-tunnel where the lake could ever fill that much. The
// stale 50%-flat read 12% on seed 7 and called healthy physics a leak.)
let lakeWater = 0;
for (let x = shoreL; x <= shoreR; x += 1) { let y = level; while ((PW.get(world, x, y) & 63) === M.WATER) { lakeWater += 1; y += 1; } }
run(300);
const flooded = floodFraction();
const wantFlood = Math.min(0.5, 0.55 * lakeWater / tunnelCells);
check(flooded > wantFlood, `tunnel under the lake floods with the lake's water within 5 s (${(flooded * 100).toFixed(0)}% of the tunnel; the lake's ${lakeWater} cells could fill ${(lakeWater / tunnelCells * 100).toFixed(0)}% at most, wanted > ${(wantFlood * 100).toFixed(0)}%)`);
await view('sb-flood', bottomX, tunnelTop - sci(40), 4);
run(300);
const after = totalWater();
// (a cut bundle spills its water packets as real water: that much gain is the pipes', not a leak)
const spilledNow = world.pipes ? world.pipes.stats.spilled : 0;
check(after >= before && after <= before + spilledNow, `water conserved through the flood (${before} -> ${after}, ${spilledNow} spilled from cut pipes)`);
const times = pwApp.simTimes.slice(-240).sort((a, b) => a - b);
const p95 = times[Math.floor(times.length * 0.95)];
check(p95 < 6, `sim p95 during the flood ${p95.toFixed(2)} ms`);

// 2. Blast into the lake: droplets fly but no water is lost (cut pipes may spill a little more in).
const beforeBlast = totalWater();
const spilledBefore = world.pipes ? world.pipes.stats.spilled : 0;
pwApp.explode(lake.x, level + sci(6), sc(40), 1.1);
run(600);
const spillGain = (world.pipes ? world.pipes.stats.spilled : 0) - spilledBefore;
check(totalWater() >= beforeBlast && totalWater() <= beforeBlast + spillGain, `water conserved through a blast in the lake (${beforeBlast} -> ${totalWater()}, ${spillGain} spilled from cut pipes)`);

// 3. Crater on flat open ground: flat floor and steep walls. The flattest wild stretch is levelled
// first, the way the game terraces a building pad, so the test always has flat ground to blast.
let flatX = null, bestSpread = Infinity;
// (wild ground: clear of the sites, of everything a town has built past them, and of the resource
// bundle - a crater through its casing would terrace the walls being measured)
const built = (x) => (world.settlements || []).some((s) => (s.footprints || []).some(([a, b]) => x > a - sci(150) && x < b + sci(150)));
const piped = (x) => world.pipes && world.pipes.lines.some((l) => x > l.x0 - sci(80) && x < l.x1 + sci(80));
// (N3: the adopted towns are LIVE cities now - they pave and plough outward while the test
// runs, so wild ground must stand clear of their claims with a march margin, not just the
// worldgen footprints)
const citied = (x) => world.capitalGrowth && (world.capitalGrowth.cities || []).some((c) => c.edge && x > c.edge.left - sci(400) && x < c.edge.right + sci(400));
// (and of the road tunnels - the labyrinth's road through the centre massif since 12-13: its
// graded portal apron became the flattest ground on the map and the crater was blasted over the
// bore, the void under it no flat floor; a bore under the pad is no wild ground)
const roaded = (x) => (world.roadTunnels || []).some((t) => x > t.a - sci(300) && x < t.b + sci(300));
for (let x = sci(600); x < world.width - sci(600); x += sci(37)) {
  if (layout.sites.some((s) => x > s.x0 - sci(300) && x < s.x1 + sci(300)) || built(x) || piped(x) || citied(x) || roaded(x)) continue;
  if (layout.lakes.some((l) => Math.abs(x - l.x) < l.half + sci(300))) continue;
  let lo = Infinity, hi = -Infinity;
  for (let d = -sci(120); d <= sci(120); d += sci(10)) { lo = Math.min(lo, world.groundTop[x + d]); hi = Math.max(hi, world.groundTop[x + d]); }
  if (hi - lo < bestSpread) { bestSpread = hi - lo; flatX = x; }
}
if (flatX !== null) {
  PW.settlementTools.terracePad(world, flatX - sci(120), flatX + sci(120), world.groundTop[flatX]);
  run(30);
}

// 4. Debris compaction: on the ground it becomes rubble, on a roof it stays debris. (Before the
// crater is blasted, whose lasting smoke would keep the ground's chunk from ever settling.)
const tower = world.buildings.find((b) => b.type === 'population');
const roofY = tower.body.top - 1;
const roofX = Math.round((tower.body.left + tower.body.right) / 2) - sci(40);
// (the flip: the tower and its roof live in the building's own grid - debris painted into the
// middle has no roof under it there and falls clean through; the wreck is laid in ITS grid)
const TG = PW.gridOf(world, tower);
for (let dy = -sci(5); dy <= sci(5); dy += 1) for (let dx = -sci(5); dx <= sci(5); dx += 1) {
  if (dx * dx + dy * dy > sci(5) * sci(5)) continue;
  const x = roofX + dx, y = roofY - sci(8) + dy;
  if ((PW.get(TG, x, y) & 63) === M.AIR && !PW.getOwner(TG, x, y)) PW.set(TG, x, y, M.DEBRIS, { quiet: true });
}
// (on the level pad where there is one; otherwise on genuinely natural, unclaimed surface -
// under adoption the towns pave and claim outward while the test runs, and debris on a
// street or a city's works is not the "open ground" this check is about)
const natural = (x) => {
  const g = world.groundTop[x];
  if (PW.getOwner(world, x, g) || PW.getOwner(world, x, g - 1)) return false;
  const id = PW.get(world, x, g) & 63;
  return id === M.GRASS || id === M.TOPSOIL || id === M.SOIL || id === M.STONE || id === M.SAND;
};
// (not on the pad just terraced: its cut edges are still settling, and keep the ground round them
// stirring)
let groundX = null;
// (level - on a hillside the heap runs on down it - and away from water: a lake or a stream by it keeps
// its ground stirring, and nothing settles)
const levelAt = (x) => [-20, -10, 10, 20].every((d) => Math.abs(world.groundTop[x + Math.round(sc(d))] - world.groundTop[x]) <= sci(2))
  && !layout.lakes.some((l) => Math.abs(x - l.x) < l.half + sci(200))
  && ![-150, -100, -50, 0, 50, 100, 150].some((d) => { const g = world.groundTop[x + Math.round(sc(d))]; for (let y = g - sci(30); y <= g; y += 1) if ((PW.get(world, x + Math.round(sc(d)), y) & 63) === M.WATER) return true; return false; });
if (groundX === null || !natural(groundX) || !levelAt(groundX)) {
  groundX = null;
  for (let x = sci(600); x < world.width - sci(600) && groundX === null; x += sci(23)) {
    if (built(x) || citied(x)) continue;
    if (layout.lakes.some((l) => Math.abs(x - l.x) < l.half + sci(200))) continue;
    if (flatX !== null && Math.abs(x - flatX) < sci(300)) continue;
    if (natural(x) && natural(x - sci(4)) && natural(x + sci(4)) && levelAt(x)) groundX = x;
  }
  if (groundX === null) groundX = tower.body.right + sci(300);   // (last resort, the old spot)
}
const groundY = world.groundTop[groundX] - sci(10);
pwApp.paint(groundX, groundY, sci(6), M.DEBRIS);
run(60 * 13);
const countIn = (x0, y0, x1, y1, id) => { let n = 0; for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) if ((PW.get(world, x, y) & 63) === id) n += 1; return n; };
const groundRubble = countIn(groundX - sci(20), groundY - sci(10), groundX + sci(20), groundY + sci(20), M.RUBBLE);
const groundDebris = countIn(groundX - sci(20), groundY - sci(10), groundX + sci(20), groundY + sci(20), M.DEBRIS);
// (read in the tower's grid, where the roof and its debris are)
const countG = (g, x0, y0, x1, y1, id) => { let n = 0; for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) if ((PW.get(g, x, y) & 63) === id) n += 1; return n; };
const roofDebris = countG(TG, roofX - sci(30), roofY - sci(30), roofX + sci(30), roofY + sci(2), M.DEBRIS);
const roofRubble = countG(TG, roofX - sci(30), roofY - sci(30), roofX + sci(30), roofY + sci(2), M.RUBBLE);
check(groundRubble > 0 && groundDebris === 0, `ground debris compacted into rubble (${groundRubble} rubble, ${groundDebris} loose${groundDebris ? ` - at ${groundX}, on ${PW.get(world, groundX, world.groundTop[groundX]) & 63}, the ground round it ${[-20, -10, 0, 10, 20].map((d) => world.groundTop[groundX + Math.round(sc(d))] - world.groundTop[groundX]).join("/")}, ${flatX === null ? "no pad" : "pad at " + flatX}` : ""})`);
check(roofDebris > 0 && roofRubble === 0, `roof debris stays loose (${roofDebris} loose, ${roofRubble} rubble)`);
await view('sb-roof-debris', roofX, roofY - sci(20), 6);

// 3 (cont). The crater, blasted into the level pad.
if (flatX !== null) {
  const surface = world.groundTop[flatX];
  const r = sci(48);
  const original = Array.from({ length: 2 * r + 1 }, (_, i) => world.groundTop[flatX - r + i]);
  pwApp.explode(flatX, surface + sci(4), r, 1.2);
  const depth = original.map((top, i) => world.groundTop[flatX - r + i] - top);
  const inner = depth.slice(Math.round(r * 0.4), Math.round(r * 1.6) + 1);
  const floorSpread = Math.max(...inner) - Math.min(...inner);
  check(floorSpread <= sc(6), `crater floor is flat across the inner 60% (spread ${floorSpread} cells, depth ${Math.max(...inner)})`);
  const wall = (side) => {
    // horizontal distance over which depth falls from 80% of the floor to 10%
    const floor = Math.max(...inner);
    let a = null, b = null;
    for (let k = 0; k <= r; k += 1) {
      const d = depth[side > 0 ? r + k : r - k];
      if (a === null && d < floor * 0.8) a = k;
      if (b === null && d < floor * 0.1) b = k;
    }
    return { rise: floor * 0.7, run: Math.max(1, (b ?? r) - (a ?? r)) };
  };
  const left = wall(-1), right = wall(1);
  check(left.rise / left.run >= 2 && right.rise / right.run >= 2,
    `crater walls steeper than 2:1 (left ${(left.rise / left.run).toFixed(1)}, right ${(right.rise / right.run).toFixed(1)})`);
  run(120);
  await view('sb-crater', flatX, surface, 5);
}
pwApp.setPaused(false);
return { checks, shots: shots.length, sim: sim.stats, particles: particles.count };
