// Felled trees' limbs (run with --page=pixel-world.html --params=det=1&seed=N): the world's own
// trees, felled a stand at a time by small blasts at their feet - conifers first, then broadleaves,
// the trees with limbs to bend - come down bending their limbs where they strike and snapping
// branches off, and every falling piece of them is one body of wood all the while. A limb bent
// away from the plant takes all that grows out of it - a twig that struck before it, a stouter
// knot beyond it - and wood of it cut off from its joint by a snapped branch is joined again to
// what is left of it (pw-fragments limbAt, relimb): none of it is ever left in the air beside the
// plant, riding on with it.
const { world, fragments } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const W = world.width;
// (the fires the blasts start, put out after each stand - let burn, they ran on through the woods)
const putOut = () => {
  const H = pwApp.heat;
  if (!H || !H.burning) return;
  for (const i of [...H.burning.keys()]) H.extinguish(i, i % W, (i / W) | 0);
  const ambient = PW.heatAt(world, -1, -1);
  for (const c of world.heatList || []) if (world.heat[c]) world.heat[c].fill(ambient);
};
// (the separate bodies of wood in a piece, as it stands in its grid now - corners join)
const partsOf = (p) => {
  const { grid, gw, gh, data } = p, seen = new Uint8Array(gw * gh);
  let n = 0;
  for (let g0 = 0; g0 < grid.length; g0 += 1) {
    if (!grid[g0] || data.solid[grid[g0] - 1] !== 1 || seen[g0]) continue;
    n += 1; seen[g0] = 1;
    for (const queue = [g0]; queue.length;) {
      const g = queue.pop(), u = g % gw, v = (g / gw) | 0;
      for (let dv = -1; dv <= 1; dv += 1) for (let du = -1; du <= 1; du += 1) {
        const nu = u + du, nv = v + dv, j = nv * gw + nu;
        if (nu >= 0 && nv >= 0 && nu < gw && nv < gh && grid[j] && data.solid[grid[j] - 1] === 1 && !seen[j]) { seen[j] = 1; queue.push(j); }
      }
    }
  }
  return n;
};
const LIMBED = { conifer: 0, broadleaf: 1 };
// (a conifer, then a broadleaf, in turn, then the rest: the world's mix changes with it - item 10's
// seed 7, its smaller towns, grew conifers enough to fill the five stands, and next to no limbs bent)
const standing = () => {
  const all = (world.flora || []).filter((t) => t.kind === 'tree' && !t.fallen && t.size > 90 && t.type !== 'deadTree');
  const of = (ty) => all.filter((t) => t.type === ty), c = of('conifer'), b = of('broadleaf'), out = [];
  for (let i = 0; i < Math.max(c.length, b.length); i += 1) { if (c[i]) out.push(c[i]); if (b[i]) out.push(b[i]); }
  return out.concat(all.filter((t) => LIMBED[t.type] === undefined));
};
const stats0 = { ...fragments.stats };
const felled = new Set(), bad = new Set();
let pieces = 0, worst = 1, worstNote = '', shotTaken = false;
for (let round = 0; round < 5; round += 1) {
  const stand = [];
  for (const r of standing()) {
    if (felled.has(r)) continue;
    if (stand.every((q) => Math.abs(q.anchorX - r.anchorX) > 400)) stand.push(r);
    if (stand.length >= 8) break;
  }
  if (!stand.length) break;
  for (const r of stand) { felled.add(r); pwApp.explode(r.anchorX + 6, r.row - 2, 9, 1.0); }
  const seen = new Set();
  for (let t = 0; t < 60 * 10; t += 1) {
    pwApp.stepWorld(1);
    if (!shotTaken && t === 40) { shotTaken = true; await view('limbs-falling', stand[0].anchorX, stand[0].row - 80, 4); }
    for (const p of fragments.list) {
      if (!p.flora || p.mode === 'flex') continue;
      if (!seen.has(p)) { seen.add(p); pieces += 1; }
      const n = partsOf(p);
      if (n > 1 && !bad.has(p)) bad.add(p);
      if (n > worst) { worst = n; worstNote = `: a ${p.data.x.length}-cell piece, ${(p.limbs || []).length} limbs, ${p.age.toFixed(2)} s after it broke loose`; }
    }
  }
  putOut();
  for (let s = 0; s < 4 && fragments.list.length; s += 1) pwApp.stepWorld(60);
}
const more = (key) => (fragments.stats[key] || 0) - (stats0[key] || 0);
check(felled.size >= 16 && bad.size === 0, `each falling piece of a felled tree is one body of wood (${felled.size} of the world's trees felled, ${pieces} falling pieces; ${bad.size} in parts, at most ${worst} parts of wood in one${worstNote})`);
check(more('limbs') >= 10 && more('limbBends') > 0 && more('brokeOff') > 0, `their limbs bend where they strike, and branches snap off and fall by themselves (${more('limbs')} limbs bent ${more('limbBends')} times; ${more('brokeOff')} of ${more('snapped')} snapped branches fell on by themselves)`);
return { checks, shots: shots.length };
