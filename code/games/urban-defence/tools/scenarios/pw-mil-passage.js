// Q15 (the user's, 2026-12-08): troops pass every MILITARY building STANDING UPRIGHT.
// PS's rule set at k2 (read from pw-troops on d52bf84): a man stands where 8 rows are clear
// over his feet; every solid blocks him today EXCEPT his own side's registered PIER/GATE spans
// (gatesOf), which he passes at full height. The user's bar: the route tests NINE clear rows
// (standing plus the look margin, one hard rule). So, per military building: a continuous
// route must cross the body where every column either carries an air gap of >= 9 rows
// containing its floor's walking row, or lies in one of the building's own gate spans.
// No crouch-height room may be the route. (The 12-05 troop pass-through is queue 12, PS's.)
const { world } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const view = async (name, x, y, z) => { pwApp.focus(x, y, z); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
// The user's bar (2026-12-08): the route tests NINE clear rows at k2 - standing (8, PS's
// trooper height; nimble changes speeds only) plus the look margin, as one hard rule.
// At the old scale the trooper is 25 rows, so the same bar reads 26 there.
const H_STAND = K === 1 ? 26 : 9;
const H_LOOK = H_STAND;   // (the look margin is IN the bar now - no separate note tier)
// (the user's YES, 2026-12-09, Large-sweep question C: the walking row may sit up to one step-up
// over the floor line - a man steps a one-row masonry course without a thought; Large seed 3's
// fortress #10 had one at 5835 with 29 clear rows over it. The standing bar is unchanged.)
const STEP = (PW.troops && PW.troops.STEP_UP) || (K === 1 ? 11 : 6);

const gas = (id) => (PW.mat.phase ? PW.mat.phase[id] <= PW.PHASE.GAS : id === 0);
const gapsAt = (x, y0, y1) => {
  const out = [];
  let top = null;
  for (let y = y0; y <= y1 + 1; y += 1) {
    const g = y <= y1 && gas(PW.get(world, x, y) & 63);
    if (g && top === null) top = y;
    else if (!g && top !== null) { out.push([top, y - 1, y - top]); top = null; }
  }
  return out;
};

let total = 0, failed = 0, lookNotes = 0;
for (const rec of world.buildings) {
  if (!rec || rec.type !== 'military' || !rec.body || rec.dismantled) continue;
  total += 1;
  const L = rec.body.left, R = rec.body.right;
  const gateCols = new Set((rec.gates || []).map((q) => q.x));
  const tag = `#${rec.id} ${rec.variant || '?'} L${rec.level || 1} [${L}..${R}]`;
  // The route is the GROUND FLOOR'S OWN LINE (streets run through the ground floors; a man
  // walks the floor, never an attic): a column passes when a gap of >= H_STAND rows CONTAINS
  // its floor line's walking row - or its ground line's, under a platform's open undercroft.
  let stuckAt = null, lowAt = null, stepAt = null, stepRows = 0;
  for (let x = L; x <= R; x += 1) {
    if (gateCols.has(x)) continue;   // the own side passes a gate span at full height
    const fl = PW.foundations.floorLineAt ? PW.foundations.floorLineAt(rec, x) : rec.ground;
    PW.refreshGroundTop(world, x);
    const gt = world.groundTop[x];
    const y0 = Math.min(fl, gt) - sci(60), y1 = Math.max(fl, gt) + sci(4);
    const gaps = gapsAt(x, Math.max(3, y0), Math.min(world.height - 3, y1));
    const walkRows = [fl - 1, gt - 1];
    let fits = gaps.filter((g) => g[2] >= H_STAND && walkRows.some((r) => g[0] <= r && r <= g[1]));
    if (!fits.length) {
      // (a step up onto a course over the floor line: the gap's floor within one step-up of it)
      fits = gaps.filter((g) => g[2] >= H_STAND && g[1] < fl - 1 && g[1] >= fl - 1 - STEP);
      if (fits.length) {
        const up = fl - 1 - Math.max(...fits.map((g) => g[1]));
        if (up > stepRows) { stepRows = up; stepAt = x; }
      }
    }
    if (!fits.length) {
      if (stuckAt === null) {
        stuckAt = x;
        info(`${tag} stuck detail at ${x}: fl=${fl} g=${gt} gaps=${JSON.stringify(gaps.slice(0, 6))}`);
      }
      continue;
    }
    const g = fits.reduce((p, q) => (q[2] > p[2] ? q : p));
    if (g[2] < H_LOOK && lowAt === null) lowAt = x;
  }
  if (stuckAt !== null) {
    failed += 1;
    check(false, `${tag}: no standing route - stuck at ${stuckAt} (no >= ${H_STAND}-row gap chains there, and no gate span covers it)`);
    await view(`mil-passage-stuck-${rec.id}`, stuckAt, world.groundTop[stuckAt] - sci(16), 5);
  } else {
    check(true, `${tag}: a standing route crosses (gates cover ${[...gateCols].filter((x) => x >= L && x <= R).length} columns${stepAt !== null ? `; a step of ${stepRows} row${stepRows > 1 ? 's' : ''} up over the floor line at ${stepAt}, within the man's ${STEP}-row step-up` : ''})`);
    if (lowAt !== null) { lookNotes += 1; info(`${tag}: LOOK note - clearance of exactly ${H_STAND} at ${lowAt} (PS's < ${H_LOOK} flag)`); }
  }
}
check(total > 0, `military buildings audited (${total}, ${failed} without a standing route, ${lookNotes} look notes)`);
return { checks, shots };
