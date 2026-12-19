// A felled tree lies as a litter, not a wall (the user's 12-18, Checklist turn 273: trees pushed over left so
// much debris it blocked units). (1) The biggest standing trees on open ground, each felled as a tank's push
// fells it (PW.flora.fell, from its side): what it leaves over the ground's old line stands no higher than a
// man steps (PW.troops.STEP_UP) anywhere, and its splinters are few. (2) A tank driven at another tree from 150
// cells off drives on past it - over it, if it pushed it down.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const { world, layout } = pwApp, M = PW.M;
const sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
pwApp.setPaused(true);
pwApp.stepWorld(120);
// (its span - twice its height either way - clear of every site by SITE_GAP and of the lakes: the five mountains'
// world (WGM's batch 16) packs the towns into the gaps between each side's two mountains, and s11 kept one big tree
// on open, flat ground with sci(200) to every site; its span itself clear of them, sci(60) keeps their works off it)
const SITE_GAP = sci(60);
const clearOf = (x0, x1) => !layout.sites.some((s) => x1 > s.x0 - SITE_GAP && x0 < s.x1 + SITE_GAP) && !layout.lakes.some((l) => x1 > (l.left ?? l.x - l.half) - sci(100) && x0 < (l.right ?? l.x + l.half) + sci(100));
const flat = (x0, x1) => { let lo = Infinity, hi = -Infinity; for (let x = x0; x <= x1; x += 1) { lo = Math.min(lo, world.groundTop[x]); hi = Math.max(hi, world.groundTop[x]); } return hi - lo <= sci(12); };
const trees = (world.flora || []).filter((t) => t.kind === 'tree' && !t.fallen && !t.felled && t.height >= sci(60) && clearOf(t.x - t.height * 2, t.x + t.width + t.height * 2) && flat(t.anchorX - t.height * 2, t.anchorX + t.height * 2))
  .sort((a, b) => b.height - a.height);
if (trees.length < 2) check(false, `two big trees on open, flat ground to fell (${trees.length})`);
else {
  // 1. Felled from its west, as a tank pushing it east
  const T = trees.slice(0, Math.min(3, trees.length - 1)), rows = [];
  // (the tank's tree: one clear of the others by twice its height each way)
  const t2 = trees.slice(T.length).find((q) => T.every((p) => Math.abs(p.anchorX - q.anchorX) > 2 * (p.height + q.height))) || trees[T.length];
  let worst = 0, all = 0;
  for (const t of T) {
    const x0 = t.anchorX - Math.round(t.height * 2), x1 = t.anchorX + Math.round(t.height * 2);
    const ground = []; for (let x = x0; x <= x1; x += 1) ground.push(world.groundTop[x]);
    const P = PW.flora.fell(world, world.particles, t, { x: t.anchorX - sci(30), y: t.row, power: 0 });
    pwApp.stepWorld(60 * 12);
    PW.rebuildGroundTop && PW.rebuildGroundTop(world);
    let high = 0, cells = 0;
    for (let x = x0; x <= x1; x += 1) {
      const g0 = ground[x - x0];
      let n = 0; for (let y = g0 - 1; y > g0 - sci(80); y -= 1) { const id = PW.get(world, x, y) & 63; if (PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]) n += 1; else break; }
      high = Math.max(high, n);
      for (let y = g0 - 1; y > g0 - sci(80); y -= 1) { const id = PW.get(world, x, y) & 63; if (id === M.DEBRIS || id === M.RUBBLE) cells += 1; }
    }
    worst = Math.max(worst, high); all += cells;
    rows.push(`tree ${t.anchorX} (${t.height} tall, ${P} cells): highest litter ${high} rows, ${cells} cells of it`);
  }
  pwApp.focus(T[0].anchorX + (T[0].height >> 1), T[0].row - sci(20), 5); for (let k = 0; k < 6; k += 1) await sleep(100); shots.push(await shot('tree-fell-litter'));
  check(worst <= PW.troops.STEP_UP, `a felled tree lies as a litter a man steps over - ${rows.join('; ')} (a man steps ${PW.troops.STEP_UP})`);
  // 2. A tank at a tree
  const tx = t2.anchorX - sci(150);
  const tank = PW.tanks.create(world, { x: tx, y: world.groundTop[tx] - 1, side: 'left', facing: 1 });
  PW.tanks.drive(tank, 1);
  for (let k = 0; k < 60 * 25 && tank.x < t2.anchorX + sci(80) && !tank.dead; k += 1) PW.tanks.step(world, 1 / 60);
  // (a tree it goes by - one the plants' rule leaves standing beside its way - is passed untouched: past it either way)
  check(!tank.dead && tank.x >= t2.anchorX + sci(80), `a tank driven at a tree (${t2.height} tall at ${t2.anchorX}) drives on past it, over what it pushed down (rammed ${!!t2.rammed}, felled ${!!t2.felled}; the tank at ${tank.x.toFixed(0)}, ${(tank.x - t2.anchorX).toFixed(0)} past it${tank.blocked ? `, held '${tank.blocked}'` : ''}${tank.waiting ? `, waiting for ${tank.waiting}` : ''}${tank.stopAt ? `, stop ${tank.stopAt.map((v) => (typeof v === 'number' ? Math.round(v) : v))}` : ''})`);
  pwApp.focus(t2.anchorX, t2.row - sci(20), 5); for (let k = 0; k < 6; k += 1) await sleep(100); shots.push(await shot('tree-fell-tank'));
  world.tanks = (world.tanks || []).filter((u) => u !== tank);
}
pwApp.setPaused(false);
return { checks, shots: shots.length };
