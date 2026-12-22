// MEN DIG THROUGH LOOSE STUFF (W4, board/NO-WINNER-PASSAGES-PLAN-ps-wgm.md, the user's approval 12-22; run with det=1): a man sent past
// a plug of fallen rubble filling the labyrinth road - the road network's own, as the trace found it on s3 - digs through it at his
// height, slowly, and goes on; out of a pit walled by rubble in a pipe lane's space (s7's) he digs steps up; at a plug of STONE he
// digs nothing. With PW.LOOSE_DIG off, as before: no way through, no way out.
const { world, layout } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const DT = 1 / 60, K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const run = (secs) => pwApp.stepWorld(Math.round(secs / DT));
const solid = (x, y) => { const id = PW.get(world, x, y) & PW.ID_MASK; return PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]; };
const fill = (a, b, c, d, m) => { for (let y = b; y <= d; y += 1) for (let x = a; x <= c; x += 1) { PW.set(world, x, y, m, { quiet: true }); if (m === M.AIR) PW.setLayer(world, 'deco', x, y, 0); } };
// (a man sent to gx; the most he got on, and when he got there)
const send = (side, x, y, gx, gy, secs) => {
  const t = PW.troops.create(world, { x: x + 0.5, y, side, style: 'modern', facing: Math.sign(gx - x) || 1 });
  let at = -1, best = 0;
  for (let s = 0; s < secs; s += 2) {
    // (sent once; again only when he is free - no way-finding of his on, no no-way waiting, no dig: as after he digs out. Sent again
    // every look, a fresh partial way each time, his no-way wait never ran - the dig waits on it, PIT_WAIT)
    if (s === 0 || (!t.pitDig && !t.route && !t.noWay)) PW.troops.goTo(world, t, gx, gy);
    run(2);
    best = Math.max(best, (t.x - x) * Math.sign(gx - x));
    if (at < 0 && (t.x - gx) * Math.sign(gx - x) > -sci(12)) at = s + 2;   // (there, or past it: looked at every 2 s, he walks by in between)
  }
  const out = { at, best: Math.round(best), dead: t.dead, x: Math.round(t.x), y: Math.round(t.y) };
  t.dead = true; const k = world.troops.indexOf(t); if (k >= 0) world.troops.splice(k, 1);
  return out;
};
// (1) and (3): a plug across a bore - a bore cut in the wilds, its space a network's (owner 50099, tunnel-flagged, as the labyrinth
// road's is #50002) but with no tunnel segments behind it, so no tunnel crew comes to dig it out (pw-tunnels' repair comes only after a
// blast - s3's plug came down without one and stood 25 minutes)
const used = [];
function site(len) {
  len = sci(len);
  for (const rough of K === 1 ? [sc(60)] : [sc(60), sc(160), sc(400)])
  for (const zone of layout.wilds) for (let x = Math.ceil(zone.x0) + sci(60); x + len < zone.x1 - sci(60); x += sci(40)) {
    if (used.some(([a, b]) => x < b + sci(60) && x + len > a - sci(60))) continue;
    if ((world.buildings || []).some((bd) => bd.body && x < bd.body.right + sci(60) && x + len > bd.body.left - sci(60))) continue;
    const tops = Array.from({ length: len + 1 }, (_, d) => world.groundTop[x + d]);
    const g = Math.min(...tops);
    if (Math.max(...tops) - g > rough) continue;
    // (no water at the surface there, or under it within a man's depth: a pit dug by a pond filled, and a man in the water digs nothing)
    let wet = false;
    for (let d = -sci(20); d <= len + sci(20) && !wet; d += 2) for (let y = world.groundTop[x + d] - sci(20); y < world.groundTop[x + d] + sci(80) && !wet; y += 2) if ((PW.get(world, x + d, y) & PW.ID_MASK) === M.WATER) wet = true;
    if (wet) continue;
    // (nor in a mountain's span, nor over any dug tunnel: the tunnels' own crew digs a bore's fill back out - the labyrinth road's did)
    // (nor in or by ANY mountain's span: on the head with WGM's passages stack s11's pit fell at 13263, by side range 12834's flank - out of the
    // pit, its man met the range rising beyond the wall's top and no way on to his mark, 12-22)
    if ((layout.mountains || []).some((m) => x + len > m.x - m.half - sci(100) && x < m.x + m.half + sci(100))) continue;
    let dug = false;
    for (let d = -sci(40); d <= len + sci(40) && !dug; d += 3) for (let y = world.groundTop[x + d] - sci(200); y < world.groundTop[x + d] + sci(120) && !dug; y += 3) if (PW.getFlags(world, x + d, y) & PW.FLAG.TUNNEL) dug = true;
    if (dug) continue;
    used.push([x, x + len]);
    fill(x, g - sci(170), x + len, g - 1, M.AIR);
    for (let xx = x; xx <= x + len; xx += 1) for (let y = g; y <= tops[xx - x] + sci(3) || y <= g + sci(3); y += 1) { PW.set(world, xx, y, M.STONE, { quiet: true }); PW.setLayer(world, 'deco', xx, y, 0); }
    if (world.flora) { world.flora = world.flora.filter((r) => { const ax = r.anchorX ?? r.x; return ax < x - sci(3) || ax > x + len + sci(3); }); world.floraIndex = null; }
    return { x0: x, g };
  }
  return null;
}
const NET = 50099, res = {};
for (const [key, on, m] of [['on', true, M.RUBBLE], ['off', false, M.RUBBLE], ['stone', true, M.STONE]]) {
  PW.LOOSE_DIG = on;
  const S = site(500);
  if (!S) { check(false, 'a stretch of the wilds for a bore'); continue; }
  const { x0, g } = S, H = sci(60), px = x0 + sci(240), W24 = 24;
  // (a hill of stone over the stretch, a bore through it H rows tall on the stone floor at g, its space the network's; the plug across it)
  fill(x0, g - H - sci(40), x0 + sci(500), g - 1, M.STONE);
  fill(x0, g - H, x0 + sci(500), g - 1, M.AIR);
  for (let y = g - H; y < g; y += 1) for (let x = x0; x <= x0 + sci(500); x += 1) { PW.setOwner(world, x, y, NET); PW.setFlag(world, x, y, PW.FLAG.TUNNEL, true); }
  fill(px, g - H, px + W24 - 1, g - 1, m);
  PW.rebuildGroundTop(world);
  const sx = px - sci(30), gx = px + W24 + sci(40);
  res[key] = send('left', sx, g - 1, gx, g - 1, 150);
  if (key === 'on') await view('loose-dig-bore', px + W24 / 2, g - H / 2, 6);
}
PW.LOOSE_DIG = true;
checks.push(`INFO dug level ${PW.troops.stats.pitDugLevel || 0} cells, up ${PW.troops.stats.pitDug || 0} in all`);
if (res.on && res.off && res.stone) {
  check(res.on.at > 0, `a man sent past a plug of fallen rubble filling a road's bore (the network's space) digs through it: there at ${res.on.at} s`);
  check(res.off.at < 0, `with PW.LOOSE_DIG off, as before, he does not get through (got ${res.off.best} on, at ${res.off.x},${res.off.y})`);
  check(res.stone.at < 0, `at a plug of STONE there he digs nothing through (got ${res.stone.best} on, at ${res.stone.x},${res.stone.y})`);
}
// (2) a pit walled by rubble in a pipe lane's space
const res2 = {};
for (const on of [true, false]) {
  PW.LOOSE_DIG = on;
  const S = site(400);
  if (!S) { check(false, 'a stretch of the wilds for a pit'); continue; }
  const { x0, g } = S, deep = sci(60);
  // (a pit in a block of stone - sealed, no water or soil seeping in: its floor deep under the land, its east wall rubble in a lane's
  // space - owner 60002 - the rest stone)
  // (the wall as wide as the pit is deep and more: a 45-degree stair cut up it fits in it - a narrower one ends in the stone)
  fill(x0 + sci(80), g, x0 + sci(300), g + deep + sci(6), M.STONE);
  fill(x0 + sci(100), g, x0 + sci(240), g + deep, M.AIR);
  fill(x0 + sci(160), g, x0 + sci(240), g + deep, M.RUBBLE);
  for (let y = g; y <= g + deep; y += 1) for (let x = x0 + sci(160); x <= x0 + sci(240); x += 1) PW.setOwner(world, x, y, 60002);
  PW.rebuildGroundTop(world);
  const sx = x0 + sci(130), gx = x0 + sci(340);
  res2[on] = send('left', sx, g + deep, gx, world.groundTop[gx] - 1, 150);
  if (on) await view('loose-dig-pit', x0 + sci(200), g + deep / 2, 6);
}
PW.LOOSE_DIG = true;
if (res2.true && res2.false) {
  check(res2.true.at > 0, `out of a pit walled by rubble in a pipe lane's space he digs steps up and goes on: there at ${res2.true.at} s (got ${res2.true.best} on, at ${res2.true.x},${res2.true.y})`);
  check(res2.false.at < 0, `with PW.LOOSE_DIG off, as before, he stays in it (at ${res2.false.x},${res2.false.y})`);
}
pwApp.setPaused(false);
return { checks, shots };
