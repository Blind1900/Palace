// THE MINERS (the user's 12-19 economy plan, stage 5, PS's §5.4; run with mode=game&start=test&side=left&det=1): a mine standing with
// its shaft sunk and a face in its drifts (WGM's world.mines) keeps its miners; they ride the cage down the shaft, walk the drift to
// the face and drill - the ore out cell by cell into the mine's own tunnel network, the vein's count down; what they win runs down
// the hose to the machine and up into the line - accounted to the unit; a shift ends and they come up; water broken into a drift sends
// them up, and the machine pumps it out on ENERGY; a blast kills one and another comes down after.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, eng = world.capitalGrowth;
const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
const MN = PW.miners;
if (!MN || !PW.MINERS) { check(false, `PW.miners on (${!!MN}, ${!!PW.MINERS})`); return { checks }; }
// (a mine of the left, over ore deep enough for a shaft - WGM's pw-mineshaft's own way to one)
const pre = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'left' && c.start);
if (!pre) G.placeStart(m, 'left', Math.round(world.width * 0.14));
world.stock.left.hm = 5000; world.stock.left.energy = 3000; world.stock.left.sm = 600; world.stock.left.water = 400;
step(2);
const cap = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'left' && c.start);
const nodes = (world.layout && world.layout.nodes) || [];
const ur = PW.BOTTOM_CUT_ROWS ? (world.height - world.layout.baseY) / (world.height - world.layout.baseY + PW.BOTTOM_CUT_ROWS) : 1;   // (the bottom cut: the mine's depths scale with the ground left)
const deep = nodes.filter((n) => (n.amount || 0) >= 40 && n.y >= world.groundTop[n.x] + Li(220) * ur && n.y <= world.height - Li(150) * ur && cap && Math.abs(n.x - cap.x) < Li(2600));
deep.sort((a, b) => Math.abs(a.x - cap.x) - Math.abs(b.x - cap.x));
let city = null;
for (const n of deep.slice(0, 6)) {
  for (const d of [0, Li(80), -Li(80), Li(160), -Li(160)]) { const r = eng.drop(n.x + d, 'mine', m.sides.left.style, 'left', {}); if (r && r.ok && r.city) { city = r.city; break; } }
  if (city) break;
}
// (its headframe up, its shaft sunk, a drift at a face)
let rec = null;
for (let t = 0; t < 400 && !(rec && rec.machine && rec.drifts.some((d) => d.face)); t += 1) { step(1); rec = city && (world.mines || []).find((q) => q.city === city.id); }
check(!!rec && !!rec.machine && rec.drifts.some((d) => d.face), `a mine of the left stands with its shaft sunk and a face in a drift (${rec ? `#${rec.id}, ${rec.drifts.filter((d) => d.face).length} of ${rec.drifts.length} drifts at a face, machine ${rec.machine ? `${rec.machine.x},${rec.machine.y}` : 'none'}` : city ? `city #${city.id}, no record yet` : 'no mine took root'})`);
if (!rec || !rec.machine || !rec.drifts.some((d) => d.face)) return { checks, shots };
const s = world.miners;
const mineOf = () => (world.mines || []).find((q) => q.city === city.id);
const mine = (u) => u.mine === rec.id && !u.dead;
// 1. its miners ride down the shaft and reach the face
const st0 = { ...MN.stats }, b = world.buildings[rec.building - 1];
const ms = () => s.mines.get(rec.id);
// (its veins worked out - every front spent: a mine with nothing left to drill stands idle, no man down it - the bottom cut's s7, its
// one smaller vein spent before the water scene. Said so; the scene needs a working mine, and s3 and s11 have one)
const workedOut = () => { const f = ms() && ms().fronts; return !!f && f.size > 0 && [...f.values()].every((q) => q.spent); };
let deepest = 0, atFace = 0, rode = false;
const ore0 = rec.drifts.filter((d) => d.face).reduce((n, d) => n + (d.face.node ? d.face.node.amount : 0), 0);
for (let t = 0; t < 90 && !(MN.stats.ore - st0.ore >= 10); t += 1) {
  step(1);
  for (const u of s.list) {
    if (!mine(u)) continue;
    if (u.state === 'down' && Math.abs(u.x - (rec.shaft.x + 0.5)) < 1) rode = true;
    deepest = Math.max(deepest, u.y - rec.head.y);
    if (u.state === 'drill') atFace += 1;
  }
}
const mm = s.list.filter(mine);
check(mm.length >= MN.MINERS(rec, b) && rode && deepest > Li(100) * ur, `its miners ride the cage down the shaft: ${mm.length} of ${MN.MINERS(rec, b)} (lift ${rec.shaft.lift}), down to ${Math.round(deepest)} rows under the head`);
{ const u = s.list.find((q) => mine(q) && q.state === 'drill') || s.list.find(mine); if (u) { pwApp.focus(u.x, u.y - 20, 7); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot('miners-at-the-face')); } }
// 2. they drill the face: ore out into the mine's network, the vein's count down
const ore1 = rec.drifts.filter((d) => d.face).reduce((n, d) => n + (d.face.node ? d.face.node.amount : 0), 0);
const net = PW.tunnels.state(world).networks[(eng.cities.find((c) => c.id === city.id).shaft.net) - 1];
check(MN.stats.ore - st0.ore >= 10 && ore0 - ore1 >= MN.stats.ore - st0.ore - 1 && atFace > 0 && !!net, `they drill the face: ${MN.stats.ore - st0.ore} ore and ${MN.stats.rock - st0.rock} rock cells out into the mine's network (${net ? `net #${net.id} ${net.use}, ${net.cells} cells` : 'none'}), the vein down ${ore0 - ore1}`);
// 3. what they win goes down the hose to the machine and up into the line - accounted to the unit
const won0 = (ms().won || 0), lifted0 = (ms().lifted || 0), hop0 = ms().hopper;
const hmIn0 = world.stock.left.hm;
step(40);
const won = (ms().won || 0) - won0, lifted = (ms().lifted || 0) - lifted0, hop = ms().hopper - hop0;
check(won > 0 && lifted > 0 && Math.abs(won - (lifted + hop)) <= 0.01, `what they win runs to the machine and up into the line: ${won} HM won = ${lifted} lifted + ${hop.toFixed(1)} more in the hopper; the left's stock ${Math.round(hmIn0)} -> ${Math.round(world.stock.left.hm)}`);
// 4. a shift's end: they come up, rest at the head, go down again
const sh0 = MN.stats.shifts;
let up = false;
for (let t = 0; t < 200 && !(MN.stats.shifts > sh0 && up); t += 1) { step(1); if (s.list.some((u) => mine(u) && u.state === 'up')) up = true; }
check(MN.stats.shifts > sh0 && up, `a shift ends: they come up the shaft and rest at the head (${MN.stats.shifts - sh0} shifts done)`);
// 5. water broken into a drift: up they go; the machine pumps it out on ENERGY; down again
let wetDone = false;
{
  for (let t = 0; t < 120 && !s.list.some((u) => mine(u) && (u.state === 'drill' || u.state === 'in')); t += 1) step(1);
  const u = s.list.find((q) => mine(q) && (q.state === 'drill' || q.state === 'in'));
  if (!u && workedOut()) checks.push('INFO the mine vein is worked out - no miner down it to flood');
  else if (!u) check(false, 'a miner in a drift, to flood');
  else {
    const fl0 = MN.stats.floods, p0 = MN.stats.pumped, pe0 = MN.stats.pumpEnergy;
    // (a pocket's water let in between him and the shaft: a pool on his drift's floor, the first open stretch from him toward the shaft)
    // (ON his drift's way - the pool where the mine's own reading of it sees water: the first point of the way from him back toward
    // the cage. Found by the first open stretch along his row toward the shaft, it could land past the shaft, off the way - the bottom
    // cut's shallower mine, s7 - and nothing flooded)
    const way = ((ms().ways || [])[u.di]) || u.way || [];
    let wi = way.length - 1; while (wi > 0 && Math.hypot(way[wi].x - u.x, way[wi].y - u.y) > Li(6)) wi -= 1;
    const wp = way[Math.max(0, Math.min(way.length - 1, wi - 1))] || { x: Math.floor(u.x), y: Math.round(u.y) };
    const x0 = Math.round(wp.x), fy = Math.round(wp.y);
    let poured = 0;
    for (let x = x0 - Li(4); x <= x0 + Li(4); x += 1) for (let y = fy - Li(3); y <= fy; y += 1) if (PW.mat.open[PW.get(world, x, y) & 63] === 1 && (PW.get(world, x, y) & 63) !== PW.M.WATER) { PW.set(world, x, y, PW.M.WATER); poured += 1; }
    let ran = false, dry = false, t = 0;
    for (; t < 90 && !(ran && dry); t += 1) {
      step(1);
      if (MN.stats.floods > fl0) ran = true;
      const ww = ms().wet || [];
      dry = ran && ww.every((w) => !w);
    }
    const pumped = MN.stats.pumped - p0;
    wetDone = ran && dry && pumped > 0;
    check(wetDone && MN.stats.pumpEnergy > pe0, `water let into the drift (${poured} cells): the miners go up (${MN.stats.floods - fl0} sent up) and the machine pumps it out on ENERGY - ${pumped} cells for ${(MN.stats.pumpEnergy - pe0).toFixed(2)} ENERGY, dry ${dry ? `${t} s on` : 'not in 90 s'}`);
  }
}
// 6. a blast on one down there kills him; another comes down after
{
  let u = s.list.find((q) => mine(q) && q.state !== 'rest');
  for (let t = 0; t < 120 && !u; t += 1) { step(1); u = s.list.find((q) => mine(q) && q.state !== 'rest'); }
  if (!u && workedOut()) checks.push('INFO the mine vein is worked out - no miner down it to bring down');
  else if (!u) check(false, 'a miner down the mine, to bring down');
  else {
    const d0 = MN.stats.died, t0 = world.tick;
    PW.explode(world, world.particles, { x: u.x, y: u.y - 4, radius: PW.sc(5), power: 0.4 });
    step(0.05);
    let fresh = null;
    for (let k = 0; k < 40 && !fresh; k += 1) { step(1); fresh = s.list.find((q) => q.mine === rec.id && q.born >= t0 + 28 * 60); }
    check(u.dead && MN.stats.died > d0 && !!fresh, `a blast on one down there kills him (${u.dead ? u.why : 'alive'}) and another comes down after (${fresh ? `${Math.round((fresh.born - t0) / 60)} s on` : 'none in 40 s'})`);
  }
}
info(`miners: ${JSON.stringify({ ...MN.stats, deaths: (MN.stats.deaths || []).length })}`);
return { checks, shots };
