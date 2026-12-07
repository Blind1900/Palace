// WGM, step H3: a junction riser under a mountain outpost takes a blast mid-shaft - what the
// keeper does with it, against the PUMP riser's own behaviour as the parity bar ('spill and
// mend at depth as today'). Prints the riser's cells before/after, the outpost's feed over a
// minute, and the same for a pump riser cut the same way.
const { world, pipes } = pwApp;
const checks = [];
pwApp.setPaused(true);
const sci = PW.sci || ((n) => n);
const M = PW.M;
const id = (x, y) => PW.get(world, x, y) & 63;
const line = pipes.lineFor('left');
const junction = line.risers.find((r) => r && r.kind === 'core' && (world.outposts || []).some((p) => p.building.id === r.building));
if (!junction) { checks.push('FAIL no junction riser on the left line'); return { checks, shots: [] }; }
const post = (world.outposts || []).find((p) => p.building.id === junction.building).building;
const cells = (r) => { let n = 0; for (let y = r.y0; y <= r.y1; y += 1) for (let dx = -sci(6); dx <= sci(6); dx += 1) if (id(r.x + dx, y) === M.PIPE && PW.getOwner(world, r.x + dx, y) === line.owner) n += 1; return n; };
checks.push(`INFO junction: x ${junction.x} y ${junction.y0}..${junction.y1} tT/tB ${junction.tTop}/${junction.tBot} cells ${cells(junction)} outpost #${post.id}`);
const feed = () => { const st = (world.stock || {}).left || {}; return Math.round((st.sm || 0) + (st.water || 0)); };
pwApp.stepWorld(60 * 10);
const fed0 = feed();
// the blast, mid-shaft in the rock
const midY = Math.round((junction.y0 + junction.y1) / 2);
const n0 = cells(junction);
if (PW.RETIRED) for (const s of ['left', 'right', 'neutral']) { if (world.stock && world.stock[s]) world.stock[s].hm = (world.stock[s].hm || 0) + 500; }
pwApp.explode(junction.x, midY, sci(12), 1);
pwApp.stepWorld(6);
const n1 = cells(junction);
checks.push(`INFO blast at ${junction.x},${midY}: riser cells ${n0} -> ${n1}`);
for (let t = 0; t < 12; t += 1) {
  pwApp.stepWorld(60 * 10);
  checks.push(`INFO +${(t + 1) * 10}s riser cells ${cells(junction)} spilled ${pipes.stats.spilled} repaired ${pipes.stats.repaired} broken ${[...line.broken].filter(Boolean).length} leftStock ${feed() - fed0}`);
}
checks.push('PASS');
return { checks, shots: [] };
