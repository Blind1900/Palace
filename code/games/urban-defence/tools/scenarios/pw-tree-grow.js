// TREES GROW AS BUILDINGS DO (the user's 12-18, Checklist turn 273: 'tree generation should grow like
// buildings instead of suddenly appearing'). pixel-world.html?det=1
//  1. a tree planted to grow (PW.flora.plant ... { unveil, grow: 60 }) is not there at once: a sliver at 1 s;
//  2. it comes up over time, never losing a cell, and stands whole within its minute (and not long before);
//  3. its wood first - the trunk from the foot, boughs, branches - and only then its leaves;
//  4. a lost tree's place is taken by one at its FULL size growing in where anyone may watch (pw-life's
//     regrowth: no seedling drawn again bigger out of sight), paced as in 1-2.
const checks = [];
const shots = [];
const view = async (name, vx, vy, z) => { pwApp.focus(vx, vy, z); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name)); };
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => Math.max(1, Math.round(n / K));
const F = PW.FLAG;
pwApp.stepWorld(60);
// (flat open ground away from towns and other plants)
const W = world.width, gT = world.groundTop;
const clear = (x) => {
  if ((world.buildings || []).some((b) => b && b.body && x + sci(200) >= b.body.left && x - sci(200) <= b.body.right)) return false;
  if ((world.settlements || []).some((st) => x + sci(200) >= (st.streetLeft ?? st.x0 ?? 0) && x - sci(200) <= (st.streetRight ?? st.x1 ?? -1))) return false;
  for (let d = -sci(60); d <= sci(60); d += 2) { const g = gT[x + d]; if (Math.abs(g - gT[x]) > 2 || (PW.getOwner(world, x + d, g - 2) | 0)) return false; }
  for (let y = gT[x] - sci(200); y < gT[x]; y += 3) for (let d = -sci(50); d <= sci(50); d += 5) if (PW.getFlags(world, x + d, y) & F.FLORA || (PW.get(world, x + d, y) & PW.ID_MASK) !== PW.M.AIR) return false;
  return true;
};
let x = -1;
for (let t = Math.round(W * 0.08); t < W * 0.92 && x < 0; t += sci(37)) if (clear(t)) x = t;
if (x < 0) { check(false, 'found flat open ground to plant on'); return { checks, shots }; }
// (the TOWNS held still while it grows: the test is the tree's, and a town growing onto its spot takes it as a building takes a tree's
// ground - s11 under the bottom cut, the left capital placed a lot over it at 57 s and cleared its plants, placeLot's clearPlants)
const CGT = world.capitalGrowth, cgStep = CGT && CGT.step;
if (CGT && cgStep) CGT.step = () => {};
const r = PW.flora.plant(world, 'broadleaf', x, { size: 140, seed: 4242, unveil: true, grow: 60 });
const cells = () => { let n = 0, wood = 0; for (let y = r.y; y < r.y + r.height; y += 1) for (let xx = r.x; xx < r.x + r.width; xx += 1) { const f = PW.getFlags(world, xx, y); if (f & F.FLORA) { n += 1; if (f & F.WOOD) wood += 1; } } return [n, wood]; };
const total = r.unveil ? r.unveil.n : 0;
const woodAll = r.unveil ? r.unveil.wood.reduce((a, b) => a + b, 0) : 0;
const series = [];
let woodFirst = true;
pwApp.stepWorld(60);
series.push(cells());
for (let s = 0; s < 8; s += 1) {
  pwApp.stepWorld(600);
  const c = cells();
  // (leaves showing while wood is still to come: the order broken)
  if (c[0] > c[1] && c[1] < woodAll * 0.97) woodFirst = false;
  series.push(c);
  if (s === 0 || s === 2 || s === 4 || s === 6) await view(`tree-grow-${(s + 1) * 10}s`, x, gT[x] - sci(60), 5);
}
info(`broadleaf 140 at ${x}: ${total} cells (${woodAll} wood); drawn at 1 s then every 10 s: ${series.map((c) => `${c[0]}/${c[1]}w`).join(' ')}`);
check(total > 50 && series[0][0] <= total * 0.05, `1. not there at once: ${series[0][0]} of ${total} cells at 1 s`);
const rising = series.every((c, i) => i === 0 || c[0] >= series[i - 1][0]);
const at40 = series[4][0], at70 = series[7][0];
check(rising && at40 < total * 0.85 && at70 >= total * 0.95, `2. it comes up over its minute, never losing a cell: ${at40} of ${total} at 41 s, ${at70} at 71 s`);
check(woodFirst && series.some((c) => c[1] > 0 && c[0] === c[1]), `3. the wood first - trunk, boughs, branches - then the leaves`);
// 4. a lost tree's place taken
// (a grown tree out in the country with flat, grassed, unplanted ground beside it - the lost one's place)
const flatAt = (q) => { for (let d = -sci(12); d <= sci(12); d += 1) if (Math.abs(gT[q + d] - gT[q]) > 2) return false; return (PW.get(world, q, gT[q]) & PW.ID_MASK) === PW.M.GRASS; };
const freeAt = (q) => !(world.flora || []).some((p) => Math.abs(p.anchorX - q) < sci(40));
let parent = null, lx = -1;
for (const p of world.flora || []) {
  if (p.kind !== 'tree' || p === r || p.felled || p.unveil || !(p.size > 80) || p.anchorX < W * 0.1 || p.anchorX > W * 0.9 || Math.abs(p.anchorX - x) < sci(400)) continue;
  for (const d of [sci(70), -sci(70), sci(110), -sci(110)]) if (flatAt(p.anchorX + d) && freeAt(p.anchorX + d)) { parent = p; lx = p.anchorX + d; break; }
  if (parent) break;
}
if (!parent || PW.TREE_GROW === false) { info('4. no grown tree with free flat grass beside it to seed from - does not apply'); return { checks, shots }; }
const before = new Set(world.flora);
(world.floraLost || (world.floraLost = [])).push({ x: lx, type: parent.type, size: parent.size, look: parent.look || null, at: (world.tick || 0) - 60 * 45 });
let kid = null;
for (let s = 0; s < 12 && !kid; s += 1) { pwApp.stepWorld(300); kid = (world.flora || []).find((p) => !before.has(p) && Math.abs(p.anchorX - lx) < sci(40)); }
if (!kid) { info(`4. the lost place at ${lx} was not taken in a minute (ground/grass there) - does not apply`); return { checks, shots }; }
const seenAt = (world.tick || 0);
const k0 = (() => { let n = 0; for (let y = kid.y; y < kid.y + kid.height; y += 1) for (let xx = kid.x; xx < kid.x + kid.width; xx += 1) if (PW.getFlags(world, xx, y) & F.FLORA) n += 1; return n; })();
info(`4. lost ${parent.type} ${Math.round(parent.size)} at ${lx}: taken by ${kid.type} size ${Math.round(kid.size)} (${kid.unveil ? kid.unveil.n : '-'} cells, ${k0} drawn when first seen, tick ${seenAt}); pace ${kid.unveil && kid.unveil.pace ? kid.unveil.pace.toFixed(2) : '-'}/tick`);
check(!!kid.unveil && kid.unveil.pace > 0 && kid.size >= parent.size * 0.75 && !kid.grow, `4. a lost tree's place is taken at full size, growing in paced - no seedling stepped up out of sight`);
if (CGT && cgStep) CGT.step = cgStep;
return { checks, shots };
