const { world } = pwApp;
const checks = [];
const sci = PW.sci || ((n) => n);
pwApp.setPaused(true);
const pipes = world.pipes;
const water = pipes.lineFor('left');
checks.push(`INFO lineFor(left): x0=${water.x0} x1=${water.x0 + water.ys.length - 1} risers=${water.risers.map((r) => r && r.kind).join(',')} cores=${water.cores.length}`);
const pump = water.risers.find((r) => r && r.kind === 'pump');
checks.push(`INFO pump=${pump ? pump.x : 'NONE'}`);
if (pump) {
  const towns = water.cores.map((c) => c.x);
  const town = pump.x < Math.min(...towns) ? Math.min(...towns) : Math.max(...towns);
  const cutX = Math.round(pump.x + (town - pump.x) * 0.5);
  const rec = water.ys[cutX - water.x0];
  checks.push(`INFO town=${town} cutX=${cutX} recY=${rec} gt=${world.groundTop[cutX]}`);
  let col = 'col ids:';
  for (let y = rec - 10; y <= rec + 14; y += 2) col += ` ${y}:${PW.get(world, cutX, y) & 63}`;
  checks.push(`INFO ${col}`);
  let pipeCols = 0, firstPipe = -1;
  for (let x = cutX - 200; x <= cutX + 200; x += 1) for (let y = rec - 20; y <= rec + 30; y += 1) if ((PW.get(world, x, y) & 63) === 29) { pipeCols += 1; if (firstPipe < 0) firstPipe = x; break; }
  checks.push(`INFO pipe columns within +-200 of cutX: ${pipeCols}, first at ${firstPipe}`);
}
{ pwApp.stepWorld(3600); const water2 = pipes.lineFor('left'); const pump2 = water2.risers.find((r) => r && r.kind === 'pump'); const towns2 = water2.cores.map((c) => c.x); const town2 = pump2.x < Math.min(...towns2) ? Math.min(...towns2) : Math.max(...towns2); const cx2 = Math.round(pump2.x + (town2 - pump2.x) * 0.5); const ry2 = water2.ys[cx2 - water2.x0]; let col2 = 'after60s col:'; for (let y = ry2 - 8; y <= ry2 + 12; y += 2) col2 += ` ${y}:${PW.get(world, cx2, y) & 63}`; checks.push(`INFO cx2=${cx2} ry2=${ry2} ${col2}`); pwApp.explode(cx2, ry2 + 2, (PW.sci||(n=>n))(12), 1); pwApp.stepWorld(6); let col3 = 'postblast col:'; for (let y = ry2 - 8; y <= ry2 + 12; y += 2) col3 += ` ${y}:${PW.get(world, cx2, y) & 63}`; checks.push(`INFO ${col3}`);
checks.push(`INFO after blast2: broken=${[...water2.broken].filter(Boolean).length} spilled=${pipes.stats.spilled}`); }
checks.push('PASS');
return { checks };
