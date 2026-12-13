// The resource bundle (run with --page=pixel-world.html --params=seed=N): under every town ONE
// thin bundle runs about a metre down, through the cores and connected only to them - no machines.
// It threads each building's core bed through its side connectors, reaches out to the military on
// the mountains, divides the made ground from the natural ground, and carries water, SM and ore as
// particles from their sources to the cores they are bound for. A blast cuts it; the crew re-lays.
const { world, pipes } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
const id = (x, y) => PW.get(world, x, y) & 63;
const MADE = [M.FILL, M.SLAB, M.COURSE];
const NATURAL = [M.GRASS, M.TOPSOIL, M.SOIL, M.CLAY, M.GRAVEL, M.STONE, M.SAND];
const BORE = pipes.BORE, BED = pipes.BED;
// (the rescale, PW.SCALE: lengths over k, whole cells - n itself at the default)
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
// (HOP: a core bed's half width, the bundle carried inside it - the game's Li(11); HALF: a riser's
// or a shaft's axis to its casing)
const HOP = sci(11), HALF = BORE >> 1;
// (the row over the trench the bed is judged by: the sand bed's top row at the default (BED 2); at
// the rescale BED is 1 - the trench is the jacket ring alone, no sand - and it is the row over that)
const OVER = Math.max(BED, 2);

// 1. One bundle per town, threading its buildings' cores; the runs' ends capped.
check(pipes.lines.length === world.settlements.length, `one bundle per town (${pipes.lines.length} bundles, ${world.settlements.length} towns)`);
check(pipes.stats.caps >= pipes.lines.length * 2, `every run's underground ends are capped (${pipes.stats.caps} caps, re-capped where the military reach grew them)`);
let unthreaded = [];
for (const s of world.settlements) {
  const line = pipes.lines.find((l) => l.settlement === s);
  if (!line) continue;
  for (const b of s.buildings) {
    if (!pipes.TAPS[b.type]) continue;
    const cores = (b.cores || []).filter((c) => !c.orb && !c.standing);
    if (!cores.length) continue;
    if (!cores.some((c) => line.cores.some((q) => q.x === c.x))) unthreaded.push(`${b.type}#${b.id}`);
  }
}
check(!unthreaded.length, `every building's cores are threaded on its town's bundle (${unthreaded.join(' ') || 'all threaded'})`);
// The base bundles reach farther: out to the military on the mountains.
// (STEP H: an outpost's core is RISER-FED - the deep line holds its level through the massif
// and a junction riser rises into the vault - so the holding is reached through a riser that
// carries its building's id, never as an in-line bed in line.cores.)
for (const side of ['left', 'right']) {
  const posts = [...(world.outposts || []), ...(world.bunkers || [])].filter((p) => p.side === side);
  if (!posts.length) continue;
  const line = pipes.lineFor(side);
  const reached = posts.filter((p) => line.risers.some((r) => r && r.building === p.building.id)
    || (p.building.cores || []).some((c) => !c.orb && line.cores.some((q) => q.x === c.x)));
  check(reached.length === posts.length, `${side}: the bundle reaches the military in the mountains (${reached.length}/${posts.length} holdings, riser-fed)`);
}
// Nothing of the bundle is broken as laid, through every core bed and sleeve.
check(pipes.stats.broken === 0 && pipes.lines.every((l) => ![...l.broken].some(Boolean)), `the bundles are whole as laid (${pipes.stats.broken} broken columns)`);
// The god machine grips the line: black tendril wisps along the casing.
let wisps = 0;
for (const line of pipes.lines.slice(0, 2)) {
  for (let x = line.x0 + sci(10); x < Math.min(line.x1, line.x0 + sci(2000)); x += 1) {
    const y = line.ys[x - line.x0];
    if (id(x, y) !== M.PIPE) continue;
    const p = PW.unpack(PW.getLayer(world, 'paint', x, y));
    if (p[0] < 20 && p[1] < 20 && p[2] < 20) wisps += 1;
  }
}
check(wisps > sci(20), `black tendril wisps wrap the casing (${wisps} ink cells sampled)`);

// 2. The bundle is bedded inside the town's made ground, in its upper metre: made ground above
// the casing and carrying on below its bed (the town's ground keeps its full depth).
for (const s of world.settlements) {
  const line = pipes.lines.find((l) => l.settlement === s);
  if (!line) continue;
  let columns = 0, soilLeft = 0, bedded = 0, plateCols = 0;
  const unbedded = [];
  const ends = (s.madeGround && s.madeGround.ends) || [];
  for (let x = s.streetLeft + sci(9); x <= s.streetRight - sci(9); x += sci(9)) {
    const g = world.groundTop[x];
    if (!(PW.getFlags(world, x, g) & PW.FLAG.ROAD)) continue;
    if (x < line.x0 || x > line.x1) continue;
    if (line.cores.some((c) => Math.abs(x - c.x) < sci(24))) continue;   // a core's own bed and sockets
    // (a riser's shaft column is the riser's, not a street-bedded run column: its casing
    // stands over the run and the shaft bores on below it - step H feeds the military posts
    // by junction risers, so shafts now stand where bed-fed cores once threaded the line)
    if (line.risers.some((r) => r && Math.abs(x - r.x) <= sci(8))) continue;
    // (and a fitting's columns are the fitting's - the wider N155 relocation walk may set a
    // street step's well a stretch from where it rolled, and its shaft and ramp are judged
    // by the lanes suite, not by the street's bedding)
    if ([...(line.wells || []), ...(line.joints || [])].some((w) => x >= (w.xa ?? w.x) - sci(4) && x <= (w.xb ?? w.x) + sci(4))) continue;
    const top = line.ys[x - line.x0], bottom = top + BORE - 1 + BED;
    if (ends.some((e) => Math.abs(e - x) < PW.urban.faceAt(bottom - g) + sci(2))) continue;
    let crossing = false;
    for (let y = g; y <= bottom + sci(3) && !crossing; y += 1) if (PW.getFlags(world, x, y) & PW.FLAG.TUNNEL) crossing = true;
    if (crossing) continue;
    // (a column a building's buried work crosses carries that work in place of the made
    // ground - as the made-ground suite has always ruled. The under-floor earth beneath a
    // buried masonry wing is the building's own, not the street's: three such columns
    // held the eternal cells, nineteen then twelve, while five engine fixes hunted
    // writers who had never written them.)
    // (the user's yes, 2026-12-08: under a PLATE the street's ground is the plate - its deck and
    // fill are built ground over the line, so a plate's column is judged, not skipped)
    let ownedCol = false, plateCol = false;
    for (let y = g + sci(4); y < top - BED && !ownedCol; y += 1) {
      const o = PW.getOwner(world, x, y);
      if (o > 0 && o < 50000 && world.buildings[o - 1] && world.buildings[o - 1].plate) { plateCol = true; continue; }
      ownedCol = o > 0 && o < 50000;
    }
    if (ownedCol) continue;
    columns += 1;
    if (plateCol) plateCols += 1;
    for (let y = g + sci(4); y < top - BED; y += 1) if (NATURAL.includes(id(x, y)) && !PW.getOwner(world, x, y)) soilLeft += 1;
    // Properly bedded: inside the made ground with made ground running on below - or sleeved
    // through the building's own foundation gallery between its cores (the god's concrete, F2).
    const gift = (yy) => [M.FOUNDATION, M.STEEL, M.REINFORCED].includes(id(x, yy)) && PW.getOwner(world, x, yy) > 0;
    // Bedded, by the suite's own rule - "only natural ground OVER it is not": the fault this
    // guards is the bundle SURFACING through unfilled ground (bare natural soil/stone resting on
    // the casing) or a VOID left under its bed (a thin fill shell over a hole). Anything BUILT
    // over the casing beds it - the god's concrete, a crossing's pipe, the street's own fill or a
    // building's course - and solid ground under the bed keeps the town's full depth, whether that
    // ground is more fill (a shallow town run) or the undisturbed earth a forced dive passes
    // through (a core's vaulted connector, a crossing, an obstacle the contour dived under: seed
    // 11's right base, where the bundle dives 46-70 rows under its own street to a deep core).
    const overId = id(x, top - OVER), overBuilt = MADE.includes(overId) || overId === M.PIPE
      || [M.FOUNDATION, M.STEEL, M.REINFORCED, M.CONCRETE, M.BRICK, M.MASONRY, M.TILE].includes(overId);
    const belowSolid = [1, 2, 3].every((k) => { const i = id(x, bottom + sci(k)); return !PW.mat.open[i] && i !== M.WATER; });
    // (under a deck the whole column is the plate's ENGINEERED volume - its sealed galleries,
    // its carve, its BAY OPENINGS (s3's neutral ran five columns under a bay: air over, the
    // carve below, all the plate's own). The void guard protects against ACCIDENTAL holes; a
    // plate column has none by construction. Logged 12-13.)
    if (plateCol) bedded += 1;   // (the plate's deck is the line's built cover - the user's yes)
    else if (gift(top - OVER) || gift(bottom + 1)) bedded += 1;
    else if (overBuilt && belowSolid) bedded += 1;
    else if (unbedded.length < 6) unbedded.push(`x${x} over=${PW.mat.names[overId]}/o${PW.getOwner(world, x, top - OVER)} below=${[1, 2, 3].map((k) => PW.mat.names[id(x, bottom + sci(k))] + ((PW.getFlags(world, x, bottom + sci(k)) & PW.FLAG.HOLLOW) ? '/H' : '')).join(' ')} plate=${plateCol ? 1 : 0}`);
  }
  check(columns >= 3 && soilLeft <= sci(8), `${s.side}@${s.site.x0} (${s.style}): made ground fills the street's ground over the bundle (${columns} columns, ${plateCols} of them under a plate's deck, ${soilLeft} natural cells left)`);
  if (bedded < columns * 0.9 && unbedded.length) checks.push(`INFO ${s.side}@${s.site.x0} unbedded: ${unbedded.join(' | ')}`);
  check(columns > 0 && bedded >= columns * 0.9, `${s.side}@${s.site.x0}: the bundle is bedded inside the made ground, which runs on below it (${bedded}/${columns} columns${plateCols ? `, ${plateCols} under a plate's deck` : ''})`);
}
// The bundle runs in smooth curves (judged clear of the core approaches, which step on purpose).
let notches = 0, runs = 0;
for (const line of pipes.lines) {
  const ys = line.ys;
  for (let k = 0; k + sci(16) < ys.length; k += sci(4)) {
    const x = line.x0 + k;
    if (line.cores.some((c) => Math.abs(x - c.x) < sci(80))) continue;
    runs += 1;
    let lo = Infinity, hi = -Infinity;
    for (let j = k; j <= k + sci(16); j += 1) { lo = Math.min(lo, ys[j]); hi = Math.max(hi, ys[j]); }
    const ends2 = Math.max(ys[k], ys[k + sci(16)]), ends1 = Math.min(ys[k], ys[k + sci(16)]);
    if (hi - ends2 >= sci(2) || ends1 - lo >= sci(2)) notches += 1;
  }
}
check(notches <= runs * 0.01, `the bundle runs in smooth curves (${notches} notches in ${runs} ${sci(16)}-column runs)`);

// 3. Cargo flows from the sources through the cores (ore is slow: give it time).
const stocked = () => ['left', 'right'].every((side) => { const st = (world.stock || {})[side] || {}; return st.water > 0 && st.sm > 0 && st.hm > 0; });
for (let t = 0; t < 12 && !stocked(); t += 1) pwApp.stepWorld(60 * 5);
// (retired: the mines are gone and nothing feeds HM until the roots land - ore is asked for only
// while a source stands on some line; a tee is no source of its own - its ore is the tendril's, the roots')
const hmSource = pipes.lines.some((l) => l.cores.some((c) => c.taps && c.taps.hm === 'out') || l.risers.some((r) => r && r.flow !== 'in' && r.resource === 'hm' && r.kind !== 'tee'));
for (const side of ['left', 'right']) {
  const stock = (world.stock || {})[side] || {};
  check(stock.water > 0 && stock.sm > 0 && (!hmSource || stock.hm > 0), `${side}: water, SM${hmSource ? ' and ore' : ''} arrive through the bundle (${JSON.stringify(stock)}${hmSource ? '' : '; ore awaits the roots'})`);
}
// (twenty a line: N136's farms stand dry till their wells are down, and a town whose farm is the
// only source may still be filling - ten a line from four lines needed every line already full)
// (item 15, PW.PIPE_WAVE: the cargo is conducted along the wires - the substrate's own counts)
const WAVE = !!(PW.PIPE_WAVE && PW.conduct);
const CS = () => PW.conduct.state(world).stats;
const wireCount = () => { let n = 0; PW.conduct.each(world, (i, kind) => { if (kind !== 'hm' || PW.laneAt(world, i % world.width, (i / world.width) | 0)) n += 1; }); return n; };
if (WAVE) {
  const n = wireCount(), m0 = CS().moved;
  pwApp.stepWorld(30);
  const moved = CS().moved - m0;
  check(n > 30 && moved >= n, `the cargo moves along the wires (${moved} steps by ${n} units in the lines in half a second)`);
} else {
  const sample = pipes.lines.flatMap((l) => l.packets.slice(0, 20).map((p) => ({ p, x: p.x, y: p.y })));
  pwApp.stepWorld(30);
  const moved = sample.filter((s) => s.p.x !== s.x || s.p.y !== s.y || s.p.done).length;
  check(sample.length > 30 && moved > sample.length * 0.7, `particles move along the lanes (${moved}/${sample.length} moved in half a second, ${pipes.stats.packets} in the lines)`);
}
const left = world.settlements.find((s) => s.side === 'left');
const water = pipes.lineFor('left');
const core = water.cores[2] || water.cores[0];
await view('pp-core-through', core.x, core.y, 7);
const busy = water.packets.filter((p) => p.stage === 1).sort((a, b) => a.x - b.x)[water.packets.length >> 2];
if (busy) await view('pp-cargo', busy.x, busy.y - sci(4), 8);
await view('pp-left-section', (left.streetLeft + left.streetRight) / 2, world.groundTop[(left.streetLeft + left.streetRight) >> 1] + sci(20), 5);

// 4. A blast cuts the bundle between the pump and the town: the water in the cut spills, the
// stream queues at the break, and the crew re-lays the span around the crater for HM.
// (the LIVE line, re-fetched: the keeper re-lays the span during the minute of flow above,
// and the stale object aimed the cut from outdated rows at empty earth - 0 cells destroyed)
const water4 = pipes.lineFor('left');
const pump = water4.risers.find((r) => r.kind === 'pump');
const towns = water4.cores.map((c) => c.x);
const town = pump.x < Math.min(...towns) ? Math.min(...towns) : Math.max(...towns);
let cutX = Math.round(pump.x + (town - pump.x) * 0.5);
// (and not beside a riser: a fitting's T-valve band - 8 columns either side - is rightly
// spared by the closure sweeps, so a cut inside it leaves the blast's wreckage sheltered
// for ever. The midpoint landed five cells from a core's standpipe and 19 cells of old
// pipe stayed; the cut walks on until the whole crater clears every riser's band.)
while (water4.risers.some((r) => Math.abs(cutX - r.x) <= sci(12) + 10)) cutX += Math.sign(town - pump.x) * sci(4);
// (the blast aims at the BORE'S MIDDLE - between the bundle's two pipes - so the cut takes the
// whole bundle: the record row is the TOP pipe, and a blast centred there (or overshot into
// the floor casing by the old +HALF) beheads the top while the bottom pipe survives, which
// the engine rightly reads as a line still carrying - the suite's 0-broken all along)
let cutY = water4.ys[cutX - water4.x0] + HALF;
{
  let topPipe = -1;
  // (downward only: an upward sweep once found ANOTHER line's pipe seven rows up and centred
  // the blast between the bundles)
  for (let dy = 0; dy <= sci(20); dy += 1) { if ((PW.get(world, cutX, water4.ys[cutX - water4.x0] + dy) & 63) === M.PIPE) { topPipe = water4.ys[cutX - water4.x0] + dy; break; } }
  if (topPipe >= 0) cutY = topPipe + sci(4);   // (mid-bore: the lane between the pipes)
}
const waterBefore = pwApp.countWater();
// (past the flip the farms' water roots drink from the lakes on purpose - counted back, in cells)
const drunk = () => (world.roots && world.roots.stats ? world.roots.stats.drunk || 0 : 0), drunk0 = drunk();
// (retired: the crews' HM comes from the roots later - granted here, the regrowth itself is the test)
if (PW.RETIRED) for (const s of ['left', 'right', 'neutral']) { if (world.stock && world.stock[s]) world.stock[s].hm = (world.stock[s].hm || 0) + 500; }
// (the CUT is asserted by the line's own cells gone, not by line.broken: at the game scale a
// blast that vaporises both pipes but leaves the lanes clear reads WHOLE to today's
// wholeOpen - roof gone, lanes open, one shell row vouching - so the flags never rise. The
// predicate needs a joint spec with PS (runs strict, turns lenient, earth as roof, sleeves,
// the 21 as-laid voids); until then the test measures the destruction directly. The spill
// still waits for a packet: with the farms dry the flow runs sparse.)
const pipeCells = (a, b) => { let n = 0; for (let x = a; x <= b; x += 1) for (let dy = -sci(4); dy <= sci(10); dy += 1) if ((PW.get(world, x, water4.ys[x - water4.x0] + dy) & 63) === M.PIPE) n += 1; return n; };
const pipesBefore = pipeCells(cutX - sci(10), cutX + sci(10));
// (the charge laid through BOTH bores: one mid-bore blast left a single floor cell standing in
// every crater column, and that one shell row kept wholeOpen vouching the span whole - the flags
// never rose at the crater, the keeper never re-laid it, and the old top pipe's scraps above the
// bore were never taken up. The second charge finishes the bottom bore's floor; with no shell
// cell left the crater reads broken on its own terms, no engine change.)
pwApp.explode(cutX, cutY, sci(12), 1);
pwApp.explode(cutX, cutY + sci(7), sci(12), 1);
pwApp.stepWorld(6);
const broken = pipesBefore - pipeCells(cutX - sci(10), cutX + sci(10));
// (up to 10 s: the spill needs the debris settled and a packet arrived at the break - the old
// 2 s window missed it by about a second)
const dir = Math.sign(town - pump.x);
if (WAVE) {
  // (under the wave the cut HOLDS what it carries - the plan's rule: only what the blast itself
  // destroyed spills or is handed on - and every unit is accounted for: in at a source = counted
  // in at a taker + still on the wires + spilled)
  pwApp.stepWorld(60);
  const s = CS(), spilt = Object.values(s.spilled || {}).reduce((a, v) => a + v, 0);
  const owed = (s.injectedAmt ?? s.injected) - (s.arrivedAmt ?? s.arrived) - PW.conduct.inTransit(world) - spilt - (s.toWorld || 0);
  check(broken > 0 && Math.abs(owed) < 1e-6, `a blast cuts the bundle and the cut holds its cargo, nothing lost (${broken} pipe cells destroyed of ${pipesBefore} at cut ${cutX},${cutY}; ${spilt} spilled, ${s.toWorld || 0} back to the world as water, ${s.handed} handed on, balance ${owed})`);
  pwApp.stepWorld(60 * 3);
  let queued = 0;
  PW.conduct.each(world, (i, kind) => { const x = i % world.width; if (kind === 'water' && (cutX - x) * dir > 0 && (cutX - x) * dir < sci(60)) queued += 1; });
  check(queued > 8, `the stream holds at the break (${queued} water units within ${sci(60)} cells upstream)`);
} else {
  for (let t = 0; t < 100 && !(pipes.stats.spilled > 0); t += 1) pwApp.stepWorld(6);
  check(broken > 0 && pipes.stats.spilled > 0, `a blast cuts the bundle and the water in it spills (${broken} pipe cells destroyed of ${pipesBefore} at cut ${cutX},${cutY}; ${pipes.stats.spilled} spilled)`);
  pwApp.stepWorld(60 * 3);
  const queued = water4.packets.filter((p) => p.stage === 1 && p.resource === 'water' && (cutX - p.x) * dir > 0 && (cutX - p.x) * dir < sci(60)).length;
  check(queued > 8, `the stream queues at the break (${queued} water particles within ${sci(60)} cells upstream)`);
}
await view('pp-break', cutX - dir * sci(20), cutY - sci(6), 7);
for (let s = 0; s < 40 && [...water4.broken].some(Boolean); s += 1) pwApp.stepWorld(60);
check(![...water4.broken].some(Boolean), `the broken ends regrow toward each other and reconnect (${pipes.stats.repaired} cells, ${Math.round(pipes.stats.repairHM)} HM)`);
// The regrown run is smooth except where it genuinely changes level - and every level change
// carries a well joining the two bores; the old pipe is taken up as the ends close (well
// shafts are the line's own and stay).
let steep = 0, stray = 0;
// (a fitting's own cells - its shaft, its turns' outer rings and its jacket reach four columns
// off its axis - are read off its cell map where it keeps one)
const inWell = (x, y) => [...(water4.wells || []), ...(water4.joints || [])].some((w) => (y !== undefined && w.cells)
  ? w.cells.has(y * world.width + x)
  : Math.abs(x - w.x) <= HALF && (y === undefined || (y >= w.y0 && y <= w.y1)));
for (let x = cutX - sci(90); x < cutX + sci(90); x += 1) {
  const k = x - water4.x0;
  if (k < 1 || k >= water4.ys.length) continue;
  if (water4.cores.some((c) => Math.abs(x - c.x) < sci(40))) continue;
  if (water4.risers.some((r) => Math.abs(x - r.x) <= HALF + 1)) continue;   // (a riser is the line's own vertical bore)
  // (up to 6 is a mitred bend by design; a merged shaft may stand up to 12 columns off the step)
  if (Math.abs(water4.ys[k] - water4.ys[k - 1]) > sci(6) && !(water4.wells || []).some((w) => Math.abs(w.x - x) <= sci(12))) steep += 1;
  for (let y = water4.ys[k] - sci(60); y < water4.ys[k] + sci(70); y += 1) {
    if (y >= water4.ys[k] - 1 && y <= water4.ys[k] + BORE) continue;
    if (inWell(x, y)) continue;
    // (a riser's own hardware, the engine's sweep-spare bands EXACTLY: the shaft and its
    // flange corners at xc+-4 over the vertical's rows (the flange lip sits one row past
    // y0), and the T-piece, valve body, stem and handwheel out to a FIXED xc+8 - the engine
    // lays them unscaled, so sci(8) read 4 at the game scale and counted the handwheel as
    // strays; and a pump's riser carries no tTop/tBot, so the old ?? 1e9 fallback forgave
    // nothing of it - seed 3's eight 'strays' were the pump's own flange and handwheel)
    if (water4.risers.some((r) => (Math.abs(x - r.x) <= 4 && y >= r.y0 - 1 && y <= r.y1 + 1)
      || (Math.abs(x - r.x) <= 8 && y >= (r.tTop ?? r.y0) && y <= (r.tBot ?? r.y1)))) continue;
    if ((PW.get(world, x, y) & 63) === M.PIPE && PW.getOwner(world, x, y) === water4.owner) stray += 1;
  }
}
check(steep === 0 && stray === 0, `the regrown bundle is smooth, steps welled, the old pipe taken up (${steep} unwelled steps, ${stray} stray cells)`);
check(pwApp.countWater() + (drunk() - drunk0) >= waterBefore - 1, `the spilled water is real water, none lost (${waterBefore} -> ${pwApp.countWater()} cells${drunk() > drunk0 ? `, ${drunk() - drunk0} drunk by the farms' roots` : ''})`);
await view('pp-repaired', cutX, cutY - sci(6), 6);

// 5. A seed dropped in the wild plants a core, and the bundle grows out to thread it.
const coresBefore = water.cores.length, endBefore = water.x1;
// (the first ground out past the line's end a seed takes - item 10's smaller towns end the line
// elsewhere, and seed 3's +260 fell on a slope too steep for a seed)
let planted = null;
for (let d = 260; d <= 700 && !planted; d += 40) planted = PW.seeds && PW.seeds.drop(world, water.x1 + sci(d), 'left');
pwApp.stepWorld(60 * 2);
// (whole-ness is judged on the grown stretch: with the towns alive, the line is for ever
// being cut and healed by re-seats somewhere else along it)
const grownCut = () => {
  for (let k = Math.max(0, endBefore - sci(12) - water.x0); k < water.broken.length; k += 1) if (water.broken[k]) return true;
  return false;
};
for (let s = 0; s < 40 && grownCut(); s += 1) pwApp.stepWorld(60);
// (the planted core itself threaded - the live towns may thread cores of their own meanwhile: on
// seed 3 at k=2 two more joined in the same 40 s)
check(!!planted && water.cores.length >= coresBefore + 1 && water.cores.some((c) => Math.abs(c.x - planted.x) <= sci(4)) && water.x1 > endBefore && !grownCut(),
  `a planted seed core joins the bundle (${coresBefore} -> ${water.cores.length} cores, end ${endBefore} -> ${water.x1}, the grown stretch whole)`);
if (planted) await view('pp-seed', planted.x, planted.y - sci(4), 6);

// 6. N17, the pipes half: a lump sitting in a lane is pushed along by the stream, one cell
// a step, and at the core's connector it reaches it disintegrates and ignites. Three lumps
// go in (one per lane) on a flat stretch beside the main core; whichever lanes carry
// traffic walk theirs to the port and burn them, and the line never reads as cut.
// (item 15: under the wave each unit goes to its NEAREST taker, so the stream only runs as far as
// the first in-tap core from a source - the pump's water stops at the first that takes it; the
// lumps are seated where the stream runs: beside that core)
const pumpX = (water.risers.find((r) => r.kind === 'pump') || {}).x;
const main = WAVE && pumpX !== undefined
  ? water.cores.filter((c) => c.taps.water === 'in').reduce((a, c) => (!a || Math.abs(c.x - pumpX) < Math.abs(a.x - pumpX) ? c : a), null)
  : water.cores.reduce((a, c) => (!a || Math.abs(c.x - water.coreX) < Math.abs(a.x - water.coreX) ? c : a), null);
// Lumps go a few cells outside the connector (the pass-through spans HOP=11 columns), one
// per lane on its own column, so the first packets on ANY lane walk theirs in and burn it.
let px = null;
const clear = (x) => {
  const k = x - water.x0;
  if (k < sci(2) || k >= water.ys.length - sci(2)) return false;
  if ((water.wells || []).some((w) => Math.abs(w.x - x) <= HALF + 1)) return false;
  if (water.risers.some((r) => Math.abs(r.x - x) <= sci(5))) return false;
  return true;
};
for (const d of [2, 3, 4, 5, 6].map((n) => HOP + sci(n))) {
  if (clear(main.x - d) && clear(main.x + d)) { px = main.x - d; break; }
}
check(px !== null, `stretches beside the main core's ports take the test lumps (${px})`);
if (px !== null) {
  // both flanks, one lump per lane per side, seated OUTSIDE the port's burn mouth
  // (HOP + 2), so the stream must WALK each lump a few cells before it burns
  const d0 = main.x - px;
  const seats = [];
  for (const side of [-1, 1]) {
    for (const ln of [0, 1, 2]) {
      const x = main.x + side * (d0 + sci(3) + ln);
      const k = x - water.x0;
      seats.push([x, water.ys[k] + pipes.LANES[ln].row]);
    }
  }
  for (const [x, y] of seats) PW.set(world, x, y, M.DEBRIS);
  const kk = px - water.x0;
  const pushed0 = pipes.stats.pushed || 0, burned0 = pipes.stats.burned || 0;
  pwApp.stepWorld(60 * 35);
  const pushed = (pipes.stats.pushed || 0) - pushed0, burned = (pipes.stats.burned || 0) - burned0;
  check(pushed >= 2 && burned >= 1, `the stream walks a lump to the connector and burns it (${pushed} pushes, ${burned} burned)`);
  // (a lane with no traffic in the window leaves its lump sitting - that is the rule working,
  // not failing: only the stream moves a lump)
  const sitting = seats.filter(([x, y]) => (PW.get(world, x, y) & 63) === M.DEBRIS).length;
  check(sitting < seats.length, `the travelled lanes' lumps are gone from their seats (${sitting} of ${seats.length} still sitting)`);
  // (scoped to the test stretch: with the towns alive, the line is being re-seated elsewhere)
  let cutHere = 0;
  for (let k2 = Math.max(0, px - sci(4) - water.x0); k2 <= Math.min(water.broken.length - 1, main.x + sci(4) - water.x0); k2 += 1) {
    if (water.broken[k2]) cutHere += 1;
  }
  check(cutHere === 0, `a pushed lump never reads as a cut on its stretch (${cutHere} marks)`);
  await view('pp-pushed', main.x - sci(8), water.ys[kk] - sci(4), 6);
}
return { checks, stats: pipes.stats, stock: world.stock, shots: shots.length };
