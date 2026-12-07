// PS: the farms on the generated world, as pw-pipes runs it - each farm: its well record, dry or not, its
// water roots (watered?), the nearest lake's water; at the start and after 60 s of the world; and the sides'
// stock (water, SM)
const { world, layout } = pwApp;
const notes = [];
const farms = () => (world.buildings || []).filter((b) => b && b.type === 'farm');
const lakeWater = () => { let n = 0; const W = world.width; for (const l of (layout && layout.lakes) || []) { const x0 = Math.max(1, Math.round((l.left ?? l.x - l.half) - 5)), x1 = Math.min(W - 2, Math.round((l.right ?? l.x + l.half) + 5)); for (let x = x0; x <= x1; x += 1) { let y = world.groundTop[x]; while (y < world.height && (world.mat[y * W + x] & PW.ID_MASK) === PW.M.WATER) { n += 1; y += 1; } } } return n; };
const say = (when) => {
  const rows = farms().map((b) => {
    const well = world.wells && world.wells.get ? world.wells.get(b.id) : null;
    const sys = world.roots && world.roots.systems ? world.roots.systems.find((q) => q.farm === b) : null;
    return `#${b.id} ${b.side || b.faction} at ${Math.round(((b.body && b.body.left) + (b.body && b.body.right)) / 2)}: well ${well ? JSON.stringify(well).slice(0, 80) : '-'}, dry ${b.dry}, roots ${sys ? `${sys.cells ? sys.cells.size : '?'} cells, tips gripping ${sys.tips ? sys.tips.filter((t) => t.grip).length : '?'}` : 'none'}, watered ${PW.roots && PW.roots.watered ? PW.roots.watered(world, b.id) : '?'}`;
  });
  notes.push(`${when}: lakes' water ${lakeWater()}; stock ${JSON.stringify(world.stock || {}).slice(0, 200)}; roots stats ${world.roots && world.roots.stats ? JSON.stringify({ drunk: world.roots.stats.drunk, metered: world.roots.stats.metered, watered: world.roots.stats.watered, farms: world.roots.stats.farms }) : '-'}`);
  for (const r of rows) notes.push(`  ${r}`);
};
notes.push('lakes: ' + (((layout&&layout.lakes)||[]).map((l)=>(l.pond?'pond':l.river?'river':'lake')+' x '+Math.round(l.x)+' half '+Math.round(l.half||0)+' depth '+(l.depth??'-')).join('; ')));
say('start');
for (let t = 0; t < 12; t += 1) pwApp.stepWorld(60 * 5);
say('after 60 s');
return { checks: notes.map((n) => 'INFO ' + n), shots: [] };
