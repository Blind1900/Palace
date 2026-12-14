// THE GROWTH ENGINE, stage 3 - PS's stage check (WGM's plan, board/STAGE3-PLAN-wgm-12-14.md): a building
// growing into its next canvas (PW.GROW_ACCRETE: re-targeted, its crews growing the difference, each cell
// asked of PW.stability.wouldHold) stands at every stage of its growth. Capital lab, det, flags
// BACK_GRID:1,GROW_ACCRETE:1: a capital seed dropped and grown, then levelled up by hand; at each quarter
// of the growth (a quarter, a half, three quarters of the new cells laid) its crews are stopped - the work
// gate shut over it - for 10 s, and:
//   1. it stands: of its cells none come down (nothing cut off falls away, nothing crushed, no part of it
//      breaking off), it is not ruined, and its failures are as they were;
//   2. the crews, let go again, go on and it finishes whole.
const { world } = pwLab;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const G = pwLab.growth;
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
if (!PW.GROW_ACCRETE) { check(false, 'the flag GROW_ACCRETE is on (run with flags=BACK_GRID:1,GROW_ACCRETE:1)'); return { checks }; }
// (a flat stretch for the capital, as pw-grow-accrete finds one)
let at = sci(1200), spread = 1e9;
for (let x = sci(500); x < world.width - sci(2100); x += sci(60)) {
  let lo = 1e9, hi = -1e9;
  for (let d = 0; d < sci(1600); d += sci(20)) { const g = world.groundTop[x + d]; lo = Math.min(lo, g); hi = Math.max(hi, g); }
  if (hi - lo < spread) { spread = hi - lo; at = x + sci(800); }
}
pwLab.setSpeed(20);
pwLab.drop(at, 'capital', 'modern');
pwLab.stepWorld(60 * 25);
const city = G.cities[0], id = city && city.main && city.main.owner, rec = id && world.buildings[id - 1];
check(!!rec && !rec.ruined, `a standing capital main to level up (#${id})`);
if (!rec) return { checks };
const grid = PW.gridOf ? PW.gridOf(world, rec) : world, W = world.width;
pwLab.setSpeed(1);
G._levelUp(city);
check(world.buildings[id - 1] === rec && !!rec.accrete, `it grows into its next canvas in place (re-targeted: ${!!rec.accrete})`);
// (the new canvas's cells - what it is to be - and how many of them stand as its own: its growth)
const wanted = [];
{ const c = rec.canvas; for (let ly = 0; ly < c.height; ly += 1) for (let lx = 0; lx < c.width; lx += 1) if (c.mat[ly * c.width + lx]) wanted.push((rec.oy + ly) * W + rec.ox + lx); }
const standing = () => { let n = 0; for (const i of wanted) if (PW.getOwner(grid, i % W, (i / W) | 0) === id) n += 1; return n; };
const owned = () => { let n = 0; for (let y = rec.oy - sci(20); y < rec.oy + rec.canvas.height + sci(10); y += 1) for (let x = rec.ox - sci(20); x < rec.ox + rec.canvas.width + sci(20); x += 1) if (PW.getOwner(grid, x, y) === id) n += 1; return n; };
const n0 = standing(), total = wanted.length;
info(`${total} cells in the new canvas, ${n0} of them standing at the level-up`);
// (the crews stopped: the work gate shut over the building - nothing else of the world held)
const gate0 = PW.workGate, shut = { open: false, why: 'test' };
let held = false;
PW.workGate = function (w, box, b) {
  if (held && box && box.x1 >= rec.body.left && box.x0 <= rec.body.right) return shut;
  return gate0.apply(this, arguments);
};
const S = grid.structure || world.structure;
const results = [];
try {
  for (const q of [0.25, 0.5, 0.75]) {
    const want = n0 + (total - n0) * q;
    let s = 0;
    for (; s < 60 * 120 && standing() < want && world.repair.jobs.has(id); s += 1) pwLab.stepWorld(1);
    const reached = standing();
    held = true;
    // (the crews ask the gate every 30 ticks: let them hear it shut first)
    pwLab.stepWorld(31);
    const c0 = owned(), det0 = (S && S.stats && S.stats.detached) || 0, fail0 = (rec.failures || []).length;
    pwLab.stepWorld(60 * 10);
    const c1 = owned(), det1 = (S && S.stats && S.stats.detached) || 0, fail1 = (rec.failures || []).length;
    held = false;
    results.push({ q, at: (reached - n0) / Math.max(1, total - n0), lost: c0 - c1, detached: det1 - det0, failed: fail1 - fail0, ruined: !!rec.ruined, secs: s / 60 });
  }
} finally { PW.workGate = gate0; }
const say = (r) => `${Math.round(r.q * 100)}% (${Math.round(r.at * 100)}% laid after ${r.secs.toFixed(0)} s): ${r.lost} cells lost in 10 s stopped, ${r.detached} parts cut off, ${r.failed} failures${r.ruined ? ', RUINED' : ''}`;
check(results.length === 3 && results.every((r) => r.lost <= Math.max(2, total * 0.002) && r.detached === 0 && r.failed === 0 && !r.ruined && r.at >= r.q - 0.1),
  `1 - stopped at each quarter of its growth it stands 10 s: ${results.map(say).join('; ')}`);
// 2. (let go: it goes on and finishes)
let done = false;
for (let s = 0; s < 4 * 60 && !done; s += 5) { pwLab.stepWorld(60 * 5); done = !world.repair.jobs.has(id); }
check(done && (rec.health || 0) >= 0.9 && !rec.ruined, `2 - let go again, its crews go on and it finishes whole (health ${(rec.health || 0).toFixed(2)}, job ${done ? 'done' : 'running'})`);
return { checks };
