// Debris falling into water displaces it (the user's 12-18, Checklist turn 273): rubble and earth coming down
// into a lake push its water aside and up - none of it overwritten, none lost - and the lake's level rises by
// what went in. The widest ordinary lake: its water counted (cells and in the air) and its open surface's level
// across it, away from where the debris goes in; then (1) a shower of debris thrown into it (as a blast throws
// it - particles), (2) a block of loose stone and rubble let fall into it (the cell sim); each time the water
// is all there and the level elsewhere on the lake has risen.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const { world } = pwApp, M = PW.M, F = PW.PARTICLE;
const sci = PW.sci || ((n) => n);
pwApp.setPaused(true);
const span = (l) => [Math.round(l.left ?? l.x - l.half), Math.round(l.right ?? l.x + l.half)];
// (the widest lake of the ordinary kind - not one of the five mountains' WIDE lakes either side of the centre (l.wide,
// WGM's batch 16: 650-1240 cells across): the shower is sized for a lake of a few hundred columns, and spread over
// a thousand its rise is a fraction of a row the far quarters' whole-cell surfaces cannot show (WGM's s7/s3: 0.02 rows). A
// pump's pond only if no other lake will do)
const fit = (world.layout.lakes || []).filter((l) => !l.wide && span(l)[1] - span(l)[0] > sci(200)), byWidth = (a, b) => (span(b)[1] - span(b)[0]) - (span(a)[1] - span(a)[0]);
const lake = fit.filter((l) => !l.pond).sort(byWidth)[0] || fit.sort(byWidth)[0];
if (!lake) check(false, 'a lake wide enough to drop debris into');
else {
  const [a, b] = span(lake), mid = (a + b) >> 1;
  pwApp.stepWorld(300);
  const water = () => pwApp.countWater() + pwApp.particles.airWater();
  // (the open surface: the first water down a column with open air over it - columns with no water at the
  // top, filled by what went in, are no surface)
  const surfaceAt = (x) => { let y = 1; while (y < world.height - 1 && PW.mat.open[PW.get(world, x, y) & 63] && (PW.get(world, x, y) & 63) !== M.WATER) y += 1; return (PW.get(world, x, y) & 63) === M.WATER ? y : -1; };
  // (the level across the lake's far quarters - clear of where the debris goes in)
  const level = () => { let s = 0, n = 0; for (const [x0, x1] of [[a + sci(10), a + ((b - a) >> 2)], [b - ((b - a) >> 2), b - sci(10)]]) for (let x = x0; x <= x1; x += 2) { const y = surfaceAt(x); if (y > 0) { s += y; n += 1; } } return n ? s / n : NaN; };
  const settle = () => pwApp.stepWorld(60 * 15);
  // (what went UNDER the water - below the lake's first surface; what heaps up over it raises no water)
  const DROPPED = new Set([M.DEBRIS, M.RUBBLE, M.LOOSE_STONE]);
  const under = (row) => { let n = 0; for (let x = a; x <= b; x += 1) for (let y = row + 1; y < row + sci(200) && y < world.height - 1; y += 1) if (DROPPED.has(PW.get(world, x, y) & 63)) n += 1; return n; };
  // 1. A shower of debris
  const w0 = water(), l0 = level(), top = surfaceAt(mid), row0 = Math.round(l0), u0 = under(row0);
  const N = Math.max(60, Math.round((b - a) * 0.8));
  for (let k = 0; k < N; k += 1) pwApp.particles.spawn(mid - sci(30) + (k % sci(60)) + 0.5, top - sci(40) - ((k / sci(60)) | 0) * 2 + 0.5, 0, 0, M.DEBRIS | 1 << 6, 0, F.LAND, 8);
  settle();
  const w1 = water(), l1 = level();
  // (cells over the lake's width: the rows its level should rise, at least half of it - the rest heaps up
  // over the water's surface where it lands)
  const u1 = under(row0), want1 = (u1 - u0) / (b - a);
  check(w1 === w0 && u1 > u0 && l0 - l1 >= want1 * 0.5,
    `${N} cells of debris thrown into the lake (${u1 - u0} of them under its surface) push its water up, none lost (water ${w0} -> ${w1}; level ${l0.toFixed(1)} -> ${l1.toFixed(1)}, up ${(l0 - l1).toFixed(2)} rows, ${want1.toFixed(2)} for its volume)`);
  pwApp.focus(mid, top - sci(20), 4); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot('debris-water-shower'));
  // 2. A block of loose stone and rubble let fall in
  const by = top - sci(50), bw = sci(60), bh = sci(16);   // (over where the lake's surface stood: its middle is heaped with the shower now)
  let set = 0;
  for (let y = by - bh; y < by; y += 1) for (let x = mid - (bw >> 1); x < mid + (bw >> 1); x += 1) if ((PW.get(world, x, y) & 63) === M.AIR) { PW.set(world, x, y, (y & 1 ? M.LOOSE_STONE : M.RUBBLE) | 1 << 6); set += 1; }
  PW.stir(world, mid - (bw >> 1) - 1, by - bh - 1, mid + (bw >> 1) + 1, by + 1);
  settle();
  const u2 = under(row0), w2 = water(), l2 = level(), want2 = (u2 - u1) / (b - a);
  check(set > 0 && u2 > u1 && w2 === w1 && l1 - l2 >= want2 * 0.5,
    `a block of ${set} cells of loose stone and rubble let fall into it (${u2 - u1} under its surface) pushes its water aside and up, none lost (water ${w1} -> ${w2}; level ${l1.toFixed(1)} -> ${l2.toFixed(1)}, up ${(l1 - l2).toFixed(2)} rows, ${want2.toFixed(2)} for its volume)`);
  pwApp.focus(mid, top - sci(20), 4); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot('debris-water-block'));
}
pwApp.setPaused(false);
return { checks, shots: shots.length };
