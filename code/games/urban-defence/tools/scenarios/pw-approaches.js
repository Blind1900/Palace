// THE APPROACHES (the user's 12-25 via the Checklist, PW.PAD_APPROACHES): from each end of every settlement's pad - the neutral towns'
// and the two starting bases' - the ground out to the open land stands under armour's grade: no 20-column stretch steeper than 0.58
// rows a column (gradeLane's limit) and no single step over 2 rows, until the land is met or water (the ford's shore). Seeds 7, 3, 11.
// --params=mode=game&start=watch&det=1&seed=N
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp; const M = PW.M; const gt = world.groundTop;
const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));
const LIMIT = 0.58, WIN = 20, STEP = 2, REACH = Li(1200);
const walk = (edgeX, dir) => {
  let worst = 0, worstAt = edgeX, step = 0, stepAt = edgeX, end = edgeX, why = 'reach';
  for (let d = 1; d <= REACH; d += 1) {
    const x = edgeX + dir * d; if (x < 2 || x > world.width - 3) { why = 'edge'; break; }
    if ((PW.get(world, x, gt[x]) & 63) === M.WATER) { why = 'water'; end = x; break; }
    const s1 = Math.abs(gt[x] - gt[x - dir]); if (s1 > step) { step = s1; stepAt = x; }
    if (d >= WIN) { const g = Math.abs(gt[x] - gt[x - dir * WIN]) / WIN; if (g > worst) { worst = g; worstAt = x; } }
    end = x;
    if (d > 40 && Math.abs(gt[x] - gt[x - dir * 30]) <= 6) { why = 'land'; break; }   // (the land met: 30 near-flat columns past the pad's own ramp)
  }
  return { worst: Math.round(worst * 100) / 100, worstAt, step, stepAt, end, why };
};
// (the pads to walk from: the towns built as settlements, and - in a game world without home towns - each side's SITE, the seat its
// starting capital drops on; its approaches were cut at generation from the site's two ends)
const towns = (world.settlements || []).filter((s) => s && Number.isFinite(s.streetLeft) && Number.isFinite(s.streetRight));
const sites = ((world.layout && world.layout.sites) || []).filter((s) => s.side !== 'neutral' && !towns.some((t) => t.side === s.side));
const sets = towns.concat(sites.map((s) => ({ side: s.side, seat: true, x0: s.x0, x1: s.x1 })));
check(sets.length >= 4 && sets.some((s) => s.side === 'left') && sets.some((s) => s.side === 'right'), `1. pads to walk from: both sides' seats and the towns (${sets.length}: ${sets.map((s) => s.side + (s.seat ? '-seat' : '')).join(',')})`);
const bad = [], lines = [];
for (const s of sets) {
  const L = s.seat ? s.x0 : s.buildings && s.buildings.length ? Math.min(...s.buildings.map((b) => b.left ?? b.x0 ?? s.streetLeft)) - Li(50) : s.streetLeft - Li(50);
  const R = s.seat ? s.x1 : s.buildings && s.buildings.length ? Math.max(...s.buildings.map((b) => b.right ?? b.x1 ?? s.streetRight)) + Li(50) : s.streetRight + Li(50);
  for (const [edge, dir] of [[Math.round(L), -1], [Math.round(R), 1]]) {
    const w = walk(edge, dir);
    lines.push(`${s.side} ${dir < 0 ? 'W' : 'E'} from ${edge}: worst ${w.worst}/col at ${w.worstAt}, step ${w.step} at ${w.stepAt}, to ${w.end} (${w.why})`);
    if (w.worst > LIMIT || w.step > STEP) bad.push(`${s.side} ${dir < 0 ? 'W' : 'E'} ${w.worst}/col@${w.worstAt} step ${w.step}@${w.stepAt}`);
  }
}
info(`approaches: ${lines.join(' | ')}`);
// (the land BEYOND each seat's inner approach, out to the first water or the middle - the s11 question: a bank between the seat's plateau and
// its lake stood at 1:1.3 well past the site's end; the approach stops where it meets the land, so the bank is reported here, not judged)
const beyond = [];
for (const s of sets.filter((q) => q.seat)) {
  const dir = s.side === 'left' ? 1 : -1, from = dir > 0 ? s.x1 : s.x0; let worst = 0, worstAt = from, end = from, why = 'reach';
  for (let d = 1; d <= Li(5000); d += 1) {
    const x = from + dir * d; if (x < 2 || x > world.width - 3) { why = 'edge'; break; }
    if ((PW.get(world, x, gt[x]) & 63) === M.WATER) { why = 'water'; end = x; break; }
    if (d >= WIN) { const g = Math.abs(gt[x] - gt[x - dir * WIN]) / WIN; if (g > worst) { worst = g; worstAt = x; } }
    end = x;
  }
  beyond.push(`${s.side} from ${from} inward: worst ${Math.round(worst * 100) / 100}/col at ${worstAt} (ground ${gt[worstAt - dir * WIN]}->${gt[worstAt]}), to ${end} (${why})`);
}
info(`beyond the seats: ${beyond.join(' | ')}`);
// 3. THE SEAT CUT: where water lies within the approach's reach of a seat's inner end, the ground between stands under the grade too
// (the bank cut back from the shore at 1:2.2); a seat with no water within reach is reported, not judged.
const cuts = [], cutBad = [];
for (const s of sets.filter((q) => q.seat)) {
  const dir = s.side === 'left' ? 1 : -1, from = dir > 0 ? s.x1 : s.x0; let shore = 0;
  for (let d = 1; d <= REACH; d += 1) { const x = from + dir * d; if (x < 2 || x > world.width - 3) break; if ((PW.get(world, x, gt[x]) & 63) === M.WATER) { shore = x; break; } }
  if (!shore) { cuts.push(`${s.side}: no water within ${REACH} of ${from}`); continue; }
  let worst = 0, worstAt = from, step = 0, stepAt = from;
  for (let x = from + dir; x !== shore; x += dir) {
    const s1 = Math.abs(gt[x] - gt[x - dir]); if (s1 > step) { step = s1; stepAt = x; }
    if (Math.abs(x - from) >= WIN) { const g = Math.abs(gt[x] - gt[x - dir * WIN]) / WIN; if (g > worst) { worst = g; worstAt = x; } }
  }
  cuts.push(`${s.side}: shore at ${shore} (water row ${gt[shore]}), worst ${Math.round(worst * 100) / 100}/col at ${worstAt}, step ${step} at ${stepAt}`);
  if (worst > LIMIT || step > STEP) cutBad.push(`${s.side} ${Math.round(worst * 100) / 100}/col@${worstAt} step ${step}@${stepAt}`);
}
check(cutBad.length === 0, `3. the seat cut: from each seat's inner end to water within reach the ground stands under the grade (${cuts.join(' | ')})`);
check(bad.length === 0, `2. every pad's two approaches stand under armour's grade (${LIMIT}/col over ${WIN} columns, steps <= ${STEP}) out to the land or the water (${bad.length ? bad.join('; ') : 'all ' + sets.length * 2 + ' clear'})`);
return { checks };
