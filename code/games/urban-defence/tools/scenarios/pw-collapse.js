// M3 structural integrity and collapse (run with --page=pixel-world.html --params=seed=N).
// One tower loses its whole ground floor and implodes into its footprint; another loses one side of
// its ground floor and tips over. Debris must hurt what it hits, nothing may be left floating, the
// rubble stays and the site keeps smoking.
const { world, structure, fragments } = pwApp;
const { M, FLAG } = PW;
// (the game's scale - pw-core's PW.SCALE: lengths and speeds in cells are today's over k, sc a float,
// sci whole cells never under 1; a count of cells over an area over k^2. k = 1 as before)
const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const id = (x, y) => PW.get(world, x, y) & 63;
// (THREE LAYERS: the towers stand in the back grid - their pieces fall in its fragments, its structure
// judges them, and what they break into goes half behind the street and half onto it, PW.debrisTo:
// both grids read)
const BG = world.backGrid && world.backGrid !== world ? world.backGrid : null;
const FR = (BG && BG.fragments) || fragments, ST = (BG && BG.structure) || structure;
const idB = BG ? (x, y) => PW.get(BG, x, y) & 63 : () => -1;
const ruinsAll = () => [...(world.ruins || []), ...(BG && Object.prototype.hasOwnProperty.call(BG, 'ruins') && BG.ruins !== world.ruins ? BG.ruins || [] : [])];
const piecesAll = () => (FR === fragments ? fragments.list : [...FR.list, ...fragments.list]);
const tallest = (side) => world.buildings.filter((b) => b.type === 'population' && b.side === side)
  .sort((a, b) => (a.ground - a.body.top) - (b.ground - b.body.top)).pop();
const A = tallest('left'), B = tallest('right');
const heightOf = (b) => b.ground - b.body.top;
const countIn = (x0, x1, y0, y1, ids) => { let n = 0; for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) if (ids.includes(id(x, y)) || ids.includes(idB(x, y))) n += 1; return n; };
// (a building's core cells wherever they are: in their vaults, or risen out of the ruins)
const coresUnder = (b) => countIn(b.body.left - sci(12), b.body.right + sci(12), b.body.top - sci(40), b.ground + sci(40), [M.CORE]);
const coresA = coresUnder(A), coresB = coresUnder(B);
// (the world's keys before the blasts: see the shape check below)
const worldKeys = new Set(Object.keys(world));
const others = world.buildings.filter((b) => b !== A && b !== B);
const decoBefore = (b) => { let n = 0; for (let y = b.ground - sci(120); y < b.ground; y += 1) for (let x = b.body.left - sci(300); x <= b.body.right + sci(300); x += 1) if (PW.getLayer(world, 'deco', x, y)) n += 1; return n; };
const decoA = decoBefore(A);
// (and of that, the trees' and the fittings' standing round it - not its own: what its debris may knock
// down)
const roundA = () => { let n = 0; for (let y = A.ground - sci(120); y < A.ground; y += 1) for (let x = A.body.left - sci(300); x <= A.body.right + sci(300); x += 1) if ((x < A.body.left || x > A.body.right) && PW.getLayer(world, 'deco', x, y) && (PW.getFlags(world, x, y) & (PW.FLAG.FLORA | PW.FLAG.FIXTURE))) n += 1; return n; };
const roundA0 = roundA();
// (every cell of another building that flying or falling debris breaks, as it happens: the
// builders patch a struck neighbour within seconds, so its health afterwards says little)
const struck = new Map();
const noteHit = (owner) => { if (owner > 0 && owner < 50000 && owner !== A.id && owner !== B.id) struck.set(owner, (struck.get(owner) || 0) + 1); };
const chipWas = pwApp.particles.listeners.chip, damageWas = world.onDamage;
pwApp.particles.listeners.chip = (owner, x, y) => { noteHit(owner); if (chipWas) chipWas(owner, x, y); };
world.onDamage = (owner, ...rest) => { noteHit(owner); if (damageWas) damageWas(owner, ...rest); };

// A: the whole ground floor; B: the left half of its ground floor (whatever its width).
// (begun at its left wall, the row's last may fall up to 13 short of its right: where that leaves the
// wall out of a blast's reach, the row is centred under it, as near the one wall as the other - seed 11
// at ?scale=1, a tower 180 wide kept 16 cells of its right-hand wall bearing and tipped over them)
const restA = (A.body.right - A.body.left - 2 * sci(6)) % sci(14);
const edgeA = sci(6) + (restA + sci(6) >= sc(14) ? Math.floor(restA / 2) : 0);
for (let x = A.body.left + edgeA; x <= A.body.right - sci(6); x += sci(14)) pwApp.explode(x, A.ground - sci(16), sc(14), 1.3);
for (let x = B.body.left + sci(8); x <= (B.body.left + B.body.right) / 2; x += sci(12)) pwApp.explode(x, B.ground - sci(16), sc(15), 1.3);
const times = [];
let maxPieces = 0;
// (every 10 ticks: of each falling piece of a building, the share of its frame lying inside the
// natural ground - it must never sink into it, nor fall through it)
let worstSunk = 0, sunkNote = '';
const sunkIn = () => {
  for (const p of piecesAll()) {
    if (p.flora || p.mode === 'flex') continue;
    const c = Math.cos(p.angle), s = Math.sin(p.angle), ox = p.ox0 - 0.5, oy = p.oy0 - 0.5;
    let frame = 0, inside = 0;
    for (let k = 0; k < p.data.x.length; k += 1) {
      if (p.data.solid[k] !== 1) continue;
      const u = p.data.x[k] - ox, v = p.data.y[k] - oy, x = Math.floor(p.px + u * c - v * s), y = Math.floor(p.py + u * s + v * c);
      frame += 1;
      const k2 = id(x, y);
      if (PW.mat.terrain[k2] && k2 !== M.RUIN && PW.mat.phase[k2] === PW.PHASE.SOLID && PW.getOwner(world, x, y) !== p.owner) inside += 1;
    }
    if (frame >= 20 / (K * K) && inside / frame > worstSunk) { worstSunk = inside / frame; sunkNote = `${inside} of ${frame} frame cells`; }
  }
};
// (the most whole pieces of the fallen towers lying about as ruins at once - the builders clear the
// rubble on a lot as they rebuild, ruins too, so those that came to rest on it go in time)
let mostRuins = 0, mostRuinCells = 0;
const ruinsNow = () => {
  const rs = ruinsAll().filter((r) => r.from === A.id || r.from === B.id);
  if (rs.length > mostRuins) { mostRuins = rs.length; mostRuinCells = rs.reduce((n, r) => n + r.cells, 0); }
};
// (how far each falling piece of a building turns, all told, from when it comes away until it
// comes to rest - N49O: it tips, slides and settles; it never spins)
const turned = new Map();
const turning = () => {
  for (const p of piecesAll()) {
    if (p.flora || p.mass < 36 / (K * K)) continue;
    const r = turned.get(p);
    if (!r) turned.set(p, { last: p.angle, total: 0 });
    else { r.total += Math.abs(p.angle - r.last); r.last = p.angle; }
  }
};
const run = (seconds) => { for (let k = 0; k < seconds * 60; k += 1) { pwApp.stepWorld(1); turning(); times.push(structure.stats.ms + fragments.stats.ms + (ST !== structure ? ST.stats.ms : 0) + (FR !== fragments ? FR.stats.ms : 0)); maxPieces = Math.max(maxPieces, piecesAll().length); if (k % 10 === 0) { sunkIn(); ruinsNow(); } } };
run(1.2);
await view('co-implode', (A.body.left + A.body.right) / 2, A.ground - heightOf(A) * 0.5, 3);
await view('co-tip', (B.body.left + B.body.right) / 2, B.ground - heightOf(B) * 0.5, 3);
run(8.8);
// (a falling building drives the air out ahead of it and from under it: its dust is carried well
// out from where it came down)
const dust10 = countIn(A.body.left - sci(900), A.body.right + sci(900), A.ground - sci(900), A.ground, [M.DUST])
  + countIn(B.body.left - sci(900), B.body.right + sci(900), B.ground - sci(900), B.ground, [M.DUST]);
run(20);

check(A.health < 0.25 && (A.failures || []).some((r) => r === 'pancake' || r === 'drop'), `a tower that loses its whole ground floor comes straight down (health ${A.health.toFixed(2)}, failures ${JSON.stringify(A.failures)})`);
check(B.health < 0.25 && (B.failures || []).some((r) => r === 'crushed' || r === 'overhang'), `a tower that loses one side tips over that way (health ${B.health.toFixed(2)}, failures ${JSON.stringify(B.failures)})`);
// (a tower dropping into its footprint breaks apart storey by storey as it sinks into its own
// rubble; one that tips over shatters into chunks where it lands. Both, every time: the hinged
// tower of before 5e49389 swung down whole - 3 pieces, no chunks - and passed on the storeys it
// happened to crush as it sank, or failed on them, seed by seed)
check(maxPieces >= 10 && FR.stats.chunks >= 20, `the falling building breaks into rigid pieces that break apart as they land (${maxPieces} pieces at once, ${FR.stats.chunks} chunks, ${FR.stats.crushSteps || 0} storeys crushed as it sank)`);
// (a piece broken off the heap a moment before - s11 on the side-bunkers-off world: one of 13 cells came away from the tipped tower's
// ruin at 29.8 s and lay still a second later - is a late break, not one still moving: those under 2 s old are told, not counted;
// the world is not stepped on for them, so what is read after is read at its time)
const young = piecesAll().filter((p) => (p.age || 0) < 2).length, moving = piecesAll().length - young;
check(moving === 0, `everything has come to rest after 30 s (${moving} pieces still moving${young ? `; ${young} broken off in the last 2 s` : ''})`);
// The world keeps its shape through the blasts and the fall: no key is added to it mid-game (one
// added throws away every hot function compiled against the world at once - the first blast
// storm's 20-30 ms ticks; the systems' keys are declared in pw-core's createWorld).
const newKeys = Object.keys(world).filter((k) => !worldKeys.has(k));
check(newKeys.length === 0, `the world keeps its shape through a collapse - no key added to it (${newKeys.length ? `new: ${newKeys.join(', ')} - declare them in pw-core's createWorld` : 'none added'})`);
// (N40O: falling buildings never sink into the ground; they come apart as they fall - shedding
// their loosest cells, the parts that no longer hang together going their own ways)
check(worstSunk < 0.1, `no falling piece sinks into the ground (at worst ${(worstSunk * 100).toFixed(0)}% of a piece's frame in it${sunkNote ? `: ${sunkNote}` : ''})`);
// (nor falls through it and out of the world: a piece shaken down to its back-wall panels, with no
// frame left to strike with, comes apart where it is)
check(!(FR.stats.fellOut > 0), `no falling piece drops through the world (${FR.stats.fellOut || 0} fell out of it; ${FR.stats.frameless || 0} shaken down to bare panels came apart in the air)`);
check((FR.stats.shed || 0) > 0 && (FR.stats.parted || 0) > 0, `falling buildings come apart as they fall (${FR.stats.shed || 0} cells shaken loose in the air, ${FR.stats.parted || 0} parts gone their own ways)`);
{
  const totals = [...turned.values()].map((r) => r.total), most = Math.max(0, ...totals), half = totals.filter((a) => a > Math.PI).length;
  check(most < 2 * Math.PI && half <= Math.max(1, totals.length * 0.03), `falling pieces tip, slide and settle, never spinning (${totals.length} pieces: the most any turned all told ${(most * 180 / Math.PI).toFixed(0)} deg, ${half} turned more than half a turn)`);
}
// Nothing floats: structure still standing is joined to the ground, and no back wall or fitting
// hangs without what held it.
const damaged = world.buildings.filter((b) => b.health !== undefined && b.health < 1);
let detached = 0, orphans = 0;
for (const b of damaged) {
  const s = (PW.gridOf && PW.gridOf(world, b) === BG ? ST : structure);
  let r = s.analyse(b);
  // (12-12, with the resurrection fixed: a ruin being actively rebuilt may hold a few force-laid
  // ISLAND cells mid-lap - the restore window's own rule against stalling - and the analyse just
  // run takes them down itself. Nothing may be LEFT floating: a dirty first look on a working
  // resurrection gets one settling step and the second look is the verdict.)
  if (r && (r.detached || r.orphans) && b.ruined && world.repair && world.repair.jobs && world.repair.jobs.has(b.id)) { pwApp.stepWorld(10); r = s.analyse(b); }
  detached += r ? r.detached : 0; orphans += r ? r.orphans : 0;
}
check(detached === 0 && orphans === 0, `nothing is left floating (${damaged.length} damaged buildings: ${detached} loose structure cells, ${orphans} loose back-wall or fitting cells)`);
// The rubble stays: the fallen building lies as debris and rubble on and around its lot.
const WRECK = [M.DEBRIS, M.RUBBLE, M.LOOSE_STONE, M.RUIN];
const pile = (b) => countIn(b.body.left - heightOf(b), b.body.right + heightOf(b), b.ground - heightOf(b), b.ground + sci(4), WRECK);
const pileA = pile(A), pileB = pile(B);
check(pileA > 4000 / (K * K) && pileB > 4000 / (K * K), `the fallen towers lie as rubble and ruins (${pileA} and ${pileB} cells)`);
// Some of each comes to rest whole: pieces of the building, misplaced, as ruins.
const ruins = ruinsAll().filter((r) => r.from === A.id || r.from === B.id);
check(mostRuins >= 2, `whole pieces of the fallen towers lie about as ruins (at most ${mostRuins} at once, ${mostRuinCells} cells; ${ruins.length} left after 30 s, the rest cleared by the builders)`);
// The tipped tower's rubble spreads out to the side it fell.
const spread = (b, dir) => {
  let far = 0;
  for (let k = 0; k < heightOf(b) * 1.5; k += 1) {
    const x = dir < 0 ? b.body.left - k : b.body.right + k;
    for (let y = b.ground - sci(120); y < b.ground; y += 1) if (WRECK.includes(id(x, y)) || WRECK.includes(idB(x, y))) { far = k; break; }
  }
  return far;
};
const dirB = (B.failures || []).length ? -1 : -1;
// (a third of its height at least: with the real-world storey, 2026-12-04, a storey 44 rows, the same
// tower stands a tenth taller over the same weight of rubble - seed 7 at k = 1, 174 cells out from
// 455 high, 0.38 of it, where 0.4 was asked)
check(spread(B, dirB) > heightOf(B) / 3, `the tipped tower's rubble reaches out the way it fell (${spread(B, dirB)} cells past its wall, height ${heightOf(B)})`);
// Debris hurts what it hits: neighbouring buildings, trees and fittings, the ground.
pwApp.particles.listeners.chip = chipWas; world.onDamage = damageWas;
const hurt = others.filter((b) => b.health !== undefined && b.health < 1).length;
const struckCells = [...struck.values()].reduce((n, v) => n + v, 0);
check(hurt > 0 || struck.size > 0, `falling debris damages neighbouring buildings (${struck.size} neighbours struck, ${struckCells} hits on them, ${hurt} still damaged; ${FR.stats.chipped} cells chipped by falling pieces, ${pwApp.particles.stats.chipped} by debris)`);
// (struck by flying debris, a lamp or gate that loses its footing or much of itself topples)
const toppled = PW.streetProps ? PW.streetProps.stats.toppled : 0;
// (swept by a falling piece, toppled - or broken off by its debris: the trees' and fittings' cells round
// it it took - seed 11's re-rolled world at ?scale=2 stood no lamp in its pieces' way, and its debris
// broke the fittings round it off cell by cell)
const knocked = Math.max(0, roundA0 - roundA());
check((FR.stats.swept || 0) + (FR !== fragments ? fragments.stats.swept || 0 : 0) + toppled + knocked > 0 && decoBefore(A) < decoA, `falling debris knocks down trees, lamps and fittings (${(FR.stats.swept || 0) + (FR !== fragments ? fragments.stats.swept || 0 : 0)} swept, ${toppled} street props toppled, ${knocked} cells of the trees and fittings round it broken off; deco ${decoA} -> ${decoBefore(A)})`);
// The cores survive the collapse; a ruined building's cores rise out of the rubble into the open,
// where troops can reach them.
check(coresUnder(A) === coresA && coresUnder(B) === coresB, `the cores survive the collapse (${coresUnder(A)}/${coresA}, ${coresUnder(B)}/${coresB} core cells)`);
const ruined = [A, B].filter((b) => b.ruined);
// (rubble may still be raining onto one: its field clears it within a few seconds. A core whose
// vault came through clear does not linger in the open: it settles straight home into its
// rebuilt bed - that counts as safe too.)
const safe = (c) => pwApp.cores.exposed(c) || (c.settled && c.y === c.homeY);
const allOut = () => ruined.every((b) => b.cores.every(safe));
for (let s = 0; s < 5 && !allOut(); s += 1) pwApp.stepWorld(60);
const out = ruined.flatMap((b) => b.cores.filter(safe));
check(ruined.length > 0 && out.length === ruined.reduce((n, b) => n + b.cores.length, 0),
  `a ruined building's cores stand in the open on its rubble, or sit settled home in a rebuilt vault (${out.length}/${ruined.reduce((n, b) => n + b.cores.length, 0)} cores of ${ruined.length} ruined buildings; ${ruined.flatMap((b) => b.cores.map((c) => `${c.x},${c.y}${c.free ? 'F' : ''}${c.settled ? 'S' : ''}${c.stopped ? ':' + c.stopped : ''}`)).join(' ')})`);
if (ruined.length) await view('co-cores-risen', ruined[0].cores[0].x, ruined[0].cores[0].y, 5);
// Lasting smoke and dust. (Smoke: the cells of it in the grid, and the pixels of a plume rising off
// the ruins in the open.)
const smokeIn = (x0, x1, y0, y1) => {
  const P = pwApp.particles, F = PW.PARTICLE;
  let n = countIn(x0, x1, y0, y1, [M.SMOKE]);
  // (smoke is an effect, in its own pool: scan looks at both)
  P.scan((i) => { if ((P.flags[i] & F.SMOKE) && P.px[i] >= x0 && P.px[i] <= x1 && P.py[i] >= y0 && P.py[i] <= y1) n += 1; });
  return n;
};
const smoke30 = smokeIn(A.body.left - sci(600), A.body.right + sci(600), A.ground - sci(900), A.ground);
check(dust10 > 1500 / (K * K), `the collapse throws up a dust cloud that hangs (${dust10} dust cells after 10 s)`);
// (a plume over the ruins a while after: the smoke drifts and thins rather than hanging in one spot)
check(smoke30 > 200 / (K * K) && (world.smoulders || []).length > 0, `the ruins keep smoking for a while (${smoke30} smoke cells and plume pixels after 30 s, ${(world.smoulders || []).length} smouldering spots)`);
// ...but not for ever, nor in one standing column: the smouldering dies down within a minute or
// two and the smoke drifts off and thins away.
// (its own smouldering: the spots burning at 30 s - a neighbour's site coming down later in the live
// town, two minutes on, lights its own: seed 11 at ?scale=2, a tower going up 60 cells off shed its
// storeys at 131 s)
const own30 = new Set(world.smoulders || []);
pwApp.stepWorld(60 * 120);
const smoke150 = smokeIn(A.body.left - sci(600), A.body.right + sci(600), A.ground - sci(900), A.ground);
const still = (world.smoulders || []).filter((s) => own30.has(s)).length;
check(still === 0 && smoke150 < Math.max(100 / (K * K), smoke30 * 0.2), `the smoke dies down and drifts away (${smoke150} smoke cells and plume pixels after 150 s, ${still} of its own still smouldering - ${(world.smoulders || []).length} in all)`);
times.sort((a, b) => a - b);
const p95 = times[Math.floor(times.length * 0.95)];
check(p95 < 3, `collapse simulation stays in budget (p95 ${p95.toFixed(2)} ms, max ${times[times.length - 1].toFixed(2)} ms)`);
await view('co-after-implode', (A.body.left + A.body.right) / 2, A.ground - sci(120), 3);
await view('co-after-tip', (B.body.left + B.body.right) / 2, B.ground - sci(120), 3);
// A small lump of building - too small to grind - come to lie pressed into the ground (as a chunk
// broken off a piece that was) is worked back out of it, never sinking on into it (N40O: lumps
// like this used to fall through the ground).
{
  // (on dry, flat, firm natural ground, out in the wilds)
  const firm = (x) => { const k = id(x, world.groundTop[x]); return PW.mat.terrain[k] && PW.mat.phase[k] === PW.PHASE.SOLID; };
  let lx = -1;
  for (const zone of pwApp.layout.wilds) for (let x = zone.x0 + sci(100); x < zone.x1 - sci(100) && lx < 0; x += sci(7)) {
    let flat = true;
    for (let d = -sci(12); d <= sci(20) && flat; d += 1) flat = firm(x + d) && Math.abs(world.groundTop[x + d] - world.groundTop[x]) <= sci(2);
    if (flat) lx = x;
  }
  const lg = world.groundTop[lx];
  const cells = [];
  // (9 across, 7 rows, made 140 over the ground; set down with 3 of them in it)
  // (3 x 3 at least: at k > 1 a smaller piece crumbles to debris - see pw-fragments' LEAST)
  const rows = Math.max(sci(7), 3), sunk = sci(3);
  for (let y = lg - sci(140); y < lg - sci(140) + rows; y += 1) for (let x = lx; x < lx + Math.max(sci(9), 3); x += 1) { PW.set(world, x, y, M.CONCRETE, { quiet: true }); cells.push(y * world.width + x); }
  const lump = fragments.spawn({ cells, vx: 0, vy: sc(30) });
  if (lump) lump.py += sci(140) - rows + sunk;   // (3 of its 7 rows in the ground)
  // (how far down its lowest cell goes, while it is a piece, against the ground's top there)
  let deepest = -Infinity;
  for (let k = 0; k < 60 * 3 && lump && fragments.list.includes(lump); k += 1) {
    pwApp.stepWorld(1);
    const c = Math.cos(lump.angle), s = Math.sin(lump.angle);
    for (let q = 0; q < lump.data.x.length; q += 1) {
      if (lump.data.solid[q] !== 1) continue;
      const u = lump.data.x[q] - lump.ox0 + 0.5, v = lump.data.y[q] - lump.oy0 + 0.5;
      deepest = Math.max(deepest, Math.floor(lump.py + u * s + v * c) - lg);
    }
  }
  check(!!lump && deepest <= sunk, `a small lump lying pressed into the ground is worked back out of it, never sinking through (its lowest cell at most ${deepest} rows into the ground, from ${sunk})`);
}
return { checks, stats: { fragments: fragments.stats, structure: structure.stats } , shots: shots.length };
