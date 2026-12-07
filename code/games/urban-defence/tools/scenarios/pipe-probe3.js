// WGM: why the suite's blast-cut never spills with the farms watered - after the blast, per
// crater column: does any shell row stand, and WHICH clause vouches (own pipe cell, the pipe
// LAYER, a fixture, a span); the line's broken flags and stats.spilled over 30 s; the packets
// that sail THROUGH the cut (abstract traffic continuing = the flags never rose).
const { world } = pwApp;
const checks = [];
const sci = PW.sci || ((n) => n);
const M = PW.M;
pwApp.setPaused(true);
const pipes = world.pipes;
pwApp.stepWorld(3600);   // a minute of flow, as the suite runs before the cut
const water = pipes.lineFor('left');
const pump = water.risers.find((r) => r && r.kind === 'pump');
const towns = water.cores.map((c) => c.x);
const town = pump.x < Math.min(...towns) ? Math.min(...towns) : Math.max(...towns);
let cutX = Math.round(pump.x + (town - pump.x) * 0.5);
while (water.risers.some((r) => Math.abs(cutX - r.x) <= sci(12) + 10)) cutX += Math.sign(town - pump.x) * sci(4);
let cutY = water.ys[cutX - water.x0] + sci(8);
for (let dy = 0; dy <= sci(20); dy += 1) { if ((PW.get(world, cutX, water.ys[cutX - water.x0] + dy) & 63) === M.PIPE) { cutY = water.ys[cutX - water.x0] + dy + sci(4); break; } }
checks.push(`INFO pump=${pump.x} town=${town} cut=${cutX},${cutY} sideStock=${JSON.stringify((world.stock || {}).left || {}).slice(0, 120)}`);
for (const s of ['left','right','neutral']) { if (world.stock && world.stock[s]) world.stock[s].hm = (world.stock[s].hm || 0) + 500; }
pwApp.explode(cutX, cutY, sci(12), 1);
pwApp.explode(cutX, cutY + sci(7), sci(12), 1);
pwApp.stepWorld(6);
const BORE = pipes.BORE || sci(7);
const colSay = (x) => {
  const y0 = water.ys[x - water.x0];
  let own = 0, layer = 0, fix = 0, span = 0, laneBlock = 0;
  for (let r = -1; r <= BORE; r += 1) {
    const y = y0 + r;
    const id = PW.get(world, x, y) & 63;
    if (id === M.PIPE && PW.getOwner(world, x, y) === water.owner) own += 1;
    if (PW.getLayer && PW.getLayer(world, 'pipe', x, y)) layer += 1;
    if (PW.getFlags && (PW.getFlags(world, x, y) & (PW.FLAG ? PW.FLAG.FIXTURE : 0))) fix += 1;
  }
  return `x${x}: own ${own} layer ${layer} fixture ${fix}`;
};
const flags = () => { let n = 0, lo = 1e9, hi = -1; for (let k = 0; k < water.broken.length; k += 1) if (water.broken[k]) { n += 1; lo = Math.min(lo, water.x0 + k); hi = Math.max(hi, water.x0 + k); } return n ? `${n} (${lo}..${hi})` : '0'; };
checks.push(`INFO post-blast flags=${flags()} spilled=${pipes.stats.spilled}`);
for (const x of [cutX - sci(8), cutX - sci(4), cutX, cutX + sci(4), cutX + sci(8)]) checks.push(`INFO ${colSay(x)}`);
for (let t = 0; t < 10; t += 1) {
  pwApp.stepWorld(180);   // 3 s a step, 30 s in all
  const thru = water.packets.filter((p) => p.stage === 1 && Math.abs(p.x - cutX) <= sci(6)).length;
  const up = water.packets.filter((p) => p.stage === 1 && p.resource === 'water' && (cutX - p.x) * Math.sign(town - pump.x) > 0 && (cutX - p.x) * Math.sign(town - pump.x) < sci(60)).length;
  checks.push(`INFO t=${(t + 1) * 3}s flags=${flags()} spilled=${pipes.stats.spilled} inCut=${thru} upstream=${up} packets=${water.packets.length}`);
}

// regrow settles, then the suite's own stray scan, with coordinates
for (let s = 0; s < 40 && [...water.broken].some(Boolean); s += 1) pwApp.stepWorld(60);
const HALF = sci(4), BORE2 = pipes.BORE || sci(7);
const inWell = (x, y) => [...(water.wells || []), ...(water.joints || [])].some((w) => (w.cells ? w.cells.has(y * world.width + x) : Math.abs(x - w.x) <= HALF && y >= w.y0 && y <= w.y1));
const strays = [];
for (let x = cutX - sci(90); x < cutX + sci(90); x += 1) {
  const k = x - water.x0;
  if (k < 1 || k >= water.ys.length) continue;
  if (water.cores.some((c) => Math.abs(x - c.x) < sci(40))) continue;
  if (water.risers.some((r) => Math.abs(x - r.x) <= HALF + 1)) continue;
  for (let y = water.ys[k] - sci(60); y < water.ys[k] + sci(70); y += 1) {
    if (y >= water.ys[k] - 1 && y <= water.ys[k] + BORE2) continue;
    if (inWell(x, y)) continue;
    if (water.risers.some((r) => Math.abs(x - r.x) <= sci(8) && y >= (r.tTop ?? 1e9) && y <= (r.tBot ?? -1))) continue;
    if ((PW.get(world, x, y) & 63) === M.PIPE && PW.getOwner(world, x, y) === water.owner) strays.push(x + ',' + y + ' (bore y ' + water.ys[k] + ', dy ' + (y - water.ys[k]) + ')');
  }
}
checks.push('INFO strays at closure: ' + strays.length + ' - ' + (strays.join('; ') || 'none').slice(0, 300));
pwApp.stepWorld(60 * 12);
const strays2 = [];
for (let x = cutX - sci(90); x < cutX + sci(90); x += 1) {
  const k = x - water.x0;
  if (k < 1 || k >= water.ys.length) continue;
  if (water.cores.some((c) => Math.abs(x - c.x) < sci(40))) continue;
  if (water.risers.some((r) => Math.abs(x - r.x) <= HALF + 1)) continue;
  for (let y = water.ys[k] - sci(60); y < water.ys[k] + sci(70); y += 1) {
    if (y >= water.ys[k] - 1 && y <= water.ys[k] + BORE2) continue;
    if (inWell(x, y)) continue;
    if (water.risers.some((r) => Math.abs(x - r.x) <= sci(8) && y >= (r.tTop ?? 1e9) && y <= (r.tBot ?? -1))) continue;
    if ((PW.get(world, x, y) & 63) === M.PIPE && PW.getOwner(world, x, y) === water.owner) strays2.push(x + ',' + y);
  }
}
checks.push('INFO BORE=' + pipes.BORE + ' sci7=' + sci(7) + ' owner=' + water.owner + ' strayOwner=' + PW.getOwner(world, 1222, 667) + ' strayId=' + (PW.get(world, 1222, 667) & 63) + ' PIPE=' + M.PIPE + ' ysAt1222=' + water.ys[1222 - water.x0]);
checks.push('INFO fittings near cut: ' + [...(water.wells || []), ...(water.joints || [])].filter((w) => Math.abs(w.x - cutX) < 60).map((w) => (w.kind || 'w') + ' x' + w.x + ' box ' + w.xa + '..' + w.xb + ',' + w.y0 + '..' + w.y1 + ' cells ' + (w.cells ? w.cells.size : '-')).join('; '));
checks.push('INFO strays 12 s later: ' + strays2.length + ' - ' + (strays2.join('; ') || 'none').slice(0, 300));
const live = pipes.lineFor('left');
checks.push('INFO live line: same object ' + (live === water) + ' owner ' + live.owner + ' ysAt1222 ' + live.ys[1222 - live.x0] + ' (snapshot said ' + water.ys[1222 - water.x0] + ')');
checks.push('INFO risers near cut: ' + water.risers.filter((q) => Math.abs(q.x - cutX) <= 20).map((q) => (q.kind || '?') + ' x' + q.x + ' y ' + q.y0 + '..' + q.y1 + ' t ' + q.tTop + '..' + q.tBot).join('; '));
checks.push('INFO all risers: ' + water.risers.map((q) => (q.kind || '?') + '@' + q.x).join(', '));
checks.push('INFO sweeps: ' + ((pipes.stats._sw || []).join('; ') || 'NONE'));
checks.push('INFO sweep decisions at cut cells: ' + ((pipes.stats._swc || []).join('; ') || 'NONE').slice(0, 1400));
checks.push('PASS');
return { checks, shots: [] };
