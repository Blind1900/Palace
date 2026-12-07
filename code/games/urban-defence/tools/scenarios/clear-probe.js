// The tower-clearing trap (prepared during PS's matrix; run AFTER its DONE).
// Rebuilds the physics suite's lone tower, pours loose stone on a storey, and prints what the
// clearing's way-out actually sees at the door: owners outside, dist zeros, set-out spots.
const { world, layout } = pwApp;
const checks = [];
const sci = PW.sci || ((n) => n), sc = PW.sc || ((n) => n);
pwApp.setPaused(true);
let x0 = -1;
for (const z of layout.wilds || []) for (let x = z.x0 + sci(100); x0 < 0 && x + sci(800) < z.x1; x += sci(50)) x0 = x;
const lvl = world.groundTop[x0 + sci(400)];
PW.settlementTools.terracePad(world, x0, x0 + sci(800), lvl);
const canvas = PW.buildingTypes.population({ style: 'gothic', level: 1, variant: 'crown', seed: 7, facing: 1 });
const owner = world.buildings.length + 1;
const res = PW.foundations.place(world, canvas, x0 + sci(400) - Math.round((canvas.body.left + canvas.body.right) / 2), { style: 'gothic', owner });
if (!res) { checks.push('FAIL no tower placed'); return { checks }; }
const T = PW.buildingRecord(world, res.stamp, { id: owner, side: 'left', style: 'gothic', type: 'population', variant: 'crown', level: 1, facing: 1, neutral: false, underConstruction: false, works: res.works, base: { G: res.plan.G, walls: res.walls, under: res.under, cores: res.cores }, plant: null });
world.buildings.push(T);
pwApp.stepWorld(120);
checks.push(`INFO tower id=${T.id} body=${T.body.left}..${T.body.right} ground=${T.ground} doors=${JSON.stringify(T.doors)}`);
for (const d of T.doors || []) {
  const dir = d.side || 1;
  let line = `door@${d.x} side=${dir} rows ${d.top}..${d.bottom}; outside:`;
  for (let k = 1; k <= 10; k += 2) {
    const ox = d.x + dir * k;
    line += ` ${ox}:[gt=${world.groundTop[ox]} own@sill=${PW.getOwner(world, ox, d.bottom)} id=${PW.get(world, ox, d.bottom) & 63} ownAbove=${PW.getOwner(world, ox, d.bottom - 2)}]`;
  }
  checks.push(`INFO ${line}`);
}
// pour loose stone on an upper floor and watch 20 s
const f = (T.floors || []).filter((q) => q.y < T.ground - sci(110) && q.y > T.body.top + sci(20))[0];
if (f) {
  const px = Math.round((f.left + f.right) / 2);
  for (let dx = -sci(12); dx <= sci(12); dx += 1) for (let dy = 2; dy <= 4; dy += 1) if ((PW.get(world, px + dx, f.y - dy) & 63) === 0) PW.set(world, px + dx, f.y - dy, PW.M.LOOSE_STONE | (PW.hash2(dx, dy) & 3) << 6);
  const count = () => { let n = 0; for (let x = T.body.left; x <= T.body.right; x += 1) for (let y = T.body.top; y <= T.ground; y += 1) { const id = PW.get(world, x, y) & 63; if (id === PW.M.LOOSE_STONE) n += 1; } return n; };
  checks.push(`INFO poured, inside=${count()} at floor y=${f.y}`);
  for (let t = 0; t < 4; t += 1) { pwApp.stepWorld(300); checks.push(`INFO +${(t + 1) * 5}s inside=${count()} carriedOut=${(PW.simStats && PW.simStats.carriedOut) || (world.simStats && world.simStats.carriedOut) || '?'}`); }
}
checks.push('PASS');
return { checks };
