// THE ROOT LAID TO ITS LINE (the user's 'have the pipes/roots seamlessly connect'; PS; run with mode=game&start=watch&det=1): at minute 10 (or the first
// even minute to 20 a root hops) of
// a match, every ore root joined to its side's line by a hop (sys.port) has its conduit laid on to the line - a cell of it touching the
// line's casing by its line cell - not a jump through the ground between (5-19 cells of soil and made ground before, s7, 5c87d22).
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const { world } = pwApp; const W = world.width; const M = PW.M;
pwApp.stepWorld(60 * 60 * 10);
const R = world.roots;
// (no root hopping yet - all on their taps, or none grown that far: on to minute 20, two minutes at a time)
const hopping = () => ((R && R.systems) || []).some((s) => s.kind === 'ore' && s.port >= 0 && s.cells && s.cells.size);
let minute = 10;
while (!hopping() && minute < 20) { pwApp.stepWorld(60 * 60 * 2); minute += 2; }
const rows = [];
let n = 0, touching = 0, first = null;
for (const s of (R && R.systems) || []) {
  if (s.kind !== 'ore' || !(s.port >= 0) || !s.cells || !s.cells.size) continue;
  n += 1;
  const px = s.port % W, py = (s.port / W) | 0, own = s.run && s.run.owner;
  const isCasing = (x, y) => (PW.get(world, x, y) & 63) === M.PIPE && PW.getOwner(world, x, y) >= 60000 && PW.getOwner(world, x, y) !== own;
  // (a line BLASTED at its line cell - no casing left within 3 of it, only the line's own air and debris (owner 60000+): s7 on WGM's
  // lake head, right@16051 at 16023,712 - has no casing to meet; there the root met its line when it touches the line's own cells)
  let blasted = true;
  for (let dy = -3; dy <= 3 && blasted; dy += 1) for (let dx = -3; dx <= 3 && blasted; dx += 1) if (isCasing(px + dx, py + dy)) blasted = false;
  const casing = (x, y) => isCasing(x, y) || (blasted && PW.getOwner(world, x, y) >= 60000 && PW.getOwner(world, x, y) !== own);
  let touch = false;
  for (const i of s.cells) {
    const cx = i % W, cy = (i / W) | 0;
    if (Math.max(Math.abs(cx - px), Math.abs(cy - py)) > 14) continue;
    for (let dy = -1; dy <= 1 && !touch; dy += 1) for (let dx = -1; dx <= 1 && !touch; dx += 1) if ((dx || dy) && !s.cells.has((cy + dy) * W + cx + dx) && casing(cx + dx, cy + dy)) touch = true;
    if (touch) break;
  }
  if (touch) touching += 1; else if (!first) first = [px, py];
  rows.push(`${s.side}@${s.ox} ${touch ? 'meets its line' : 'short of it'} (line cell ${px},${py})`);
}
const at = first || (() => { const s = ((R && R.systems) || []).find((q) => q.kind === 'ore' && q.port >= 0); return s ? [s.port % W, (s.port / W) | 0] : null; })();
if (at) { pwApp.focus(at[0], at[1], 7); for (let q = 0; q < 8; q += 1) await sleep(100); shots.push(await shot('root-meets-line')); }
// (a seed where no root hops by minute 20 - every one on its tap, s3 - has nothing of this to show: said so)
if (!n) checks.push(`INFO no ore root hops to its line by minute ${minute} on this seed - every one joined by its tap`);
else check(touching === n, `at minute ${minute} every ore root hopping to its line has its conduit laid on to the line's casing: ${touching} of ${n} - ${rows.join('; ')}`);
return { checks, shots };
