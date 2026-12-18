// A road tunnel's bed, cratered by a blast, is laid back by the tunnel crews (pw-tunnels survey kind 3) -
// before, the repair restored the bore's profile as air and cast lining round the crater, and the road
// kept a lined hole every hull stopped at ('tunnel': s7's left army, 21 tanks in the side road at 7351
// from minute 20 of the 12-18 rounds, WGM's reach trace). The bed under the road's line is never dug as
// rubble either.
const { world } = pwApp;
const checks = [];
const t = (world.roadTunnels || []).find((q) => q.done && q.main) || (world.roadTunnels || []).find((q) => q.done);
if (!t || !PW.tunnels || !PW.tunnels.damaged) {
  checks.push('INFO no finished road tunnel on this world: does not apply');
  return { checks };
}
const x0 = t.main ? t.main[0] : t.a, x1 = t.main ? t.main[1] : t.b;
const X = Math.round((x0 + x1) / 2), f = t.floorAt(X);
for (let x = X - 3; x <= X + 3; x += 1) for (let y = t.floorAt(x) - 1; y <= t.floorAt(x) + 3; y += 1) PW.set(world, x, y, PW.M.AIR);
const hole = () => { let n = 0; for (let x = X - 3; x <= X + 3; x += 1) if (PW.mat.open[PW.get(world, x, t.floorAt(x)) & 63]) n += 1; return n; };
const before = hole();
PW.tunnels.damaged(world, X - 4, f - 4, X + 4, f + 4);
for (let s = 0; s < 180; s += 1) pwApp.stepWorld(60);
const after = hole();
let dug = 0;
for (let x = x0; x <= x1; x += 2) if (PW.mat.open[PW.get(world, x, t.floorAt(x)) & 63]) dug += 1;
checks.push(`${before === 7 && after === 0 ? 'PASS' : 'FAIL'} road #${t.id}${t.plain ? ' (plain)' : ''}: a crater through its bed at ${X} (${before} of 7 floor cells open) is laid back by the crews in 3 min (${after} open after)`);
checks.push(`${dug === 0 ? 'PASS' : 'FAIL'} its bed stands along the whole bore ${x0}..${x1} (${dug} open floor cells sampled)`);
return { checks };
