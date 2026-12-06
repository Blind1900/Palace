const { world } = pwApp;
const checks = [];
const sci = PW.sci || ((n) => n);
pwApp.setPaused(true);
const pipes = world.pipes;
const water = pipes.lines.find((l) => l.resource === 'water') || pipes.lines[0];
checks.push(`INFO lines=${pipes.lines.length} resources=${pipes.lines.map((l) => l.resource || 'mixed').join(',')}`);
const pump = water.risers.find((r) => r.kind === 'pump');
checks.push(`INFO pump=${pump ? JSON.stringify({ x: pump.x, kind: pump.kind }) : 'NONE'} risers=${water.risers.length} cores=${water.cores.length}`);
if (pump) {
  const towns = water.cores.map((c) => c.x);
  const town = pump.x < Math.min(...towns) ? Math.min(...towns) : Math.max(...towns);
  const cutX = Math.round(pump.x + (town - pump.x) * 0.5);
  const cutY = water.ys[cutX - water.x0];
  checks.push(`INFO cut spot ${cutX},${cutY}: id=${PW.get(world, cutX, cutY) & 63} owner=${PW.getOwner(world, cutX, cutY)} gt=${world.groundTop[cutX]} depth=${cutY - world.groundTop[cutX]}`);
  pwApp.explode(cutX, cutY + 2, sci(12), 1);
  pwApp.stepWorld(60);
  checks.push(`INFO after blast: broken=${[...water.broken].filter(Boolean).length} spilled=${pipes.stats.spilled} cells at cut: ${[0, 1, 2, 3].map((d) => PW.get(world, cutX, cutY + d) & 63).join(',')}`);
}
const farms = (world.buildings || []).filter((b) => b && b.type === 'farm');
checks.push(`INFO farms=${farms.length}: ${farms.slice(0, 4).map((b) => `id${b.id}@${b.body && b.body.left} dry=${b.dry} field=${!!b.field}${b.field ? ' growth=' + (b.field.growth || 0).toFixed(2) : ''}`).join(' | ')}`);
checks.push(`INFO wells=${world.wells ? [...world.wells.entries()].slice(0, 4).map(([id, w]) => `${id}:${w.by}`).join(',') : 'none'}`);
checks.push('PASS');
return { checks };
