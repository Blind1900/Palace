// N38 part 4 probe (run with --page=pixel-world.html "--params=det=1&seed=7&flags=PIPE_CAVITY"):
// with PW.PIPE_CAVITY on, the bore is REAL space - casing and dividers solid M.PIPE, each lane
// row carved to air with the lane's ribbed colour as its back wall - and everything the pipes
// do (lay, carry, break, spill, regrow, take up) works on the real tube. Off (the default) the
// world is byte-identical to before; this scenario guards the ON half until the physics track
// flips its side (pw-heat's hollowAt, pw-particles' gasOpen PIPE case and intoMouths) and the
// flag goes on for good. Not in run-pw-suites' list yet: run it by hand, and add it at the flip.
const { world, pipes } = pwApp;
const { M, FLAG } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
const id = (x, y) => PW.get(world, x, y) & 63;
const BORE = pipes.BORE;
// (the rescale, PW.SCALE: lengths over k, whole cells - n itself at the default)
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
// (the bore's lane rows - 1, 3, 5 at the default - and its divider rows: the rows between two
// lanes, 2 and 4 at the default; the rescaled bore has none. HALF: a fitting's axis to its casing.)
const ROWS = pipes.LANES.map((l) => l.row);
const DIVIDERS = [];
for (let r = 1; r < BORE - 1; r += 1) if (!ROWS.includes(r)) DIVIDERS.push(r);
const HALF = BORE >> 1;

check(PW.PIPE_CAVITY === true, 'PW.PIPE_CAVITY is on (the flags= hook took)');

// 1. The straight in-ground run is a real tube: lanes open on their back-wall colour, marked
// HOLLOW under the line's owner, between solid casing and dividers.
const line = pipes.lines.reduce((a, b) => (b.x1 - b.x0 > a.x1 - a.x0 ? b : a), pipes.lines[0]);
const clearOf = (x) => !line.cores.some((c) => Math.abs(x - c.x) < sci(44))
  && !line.risers.some((r) => Math.abs(x - r.x) < sci(12))
  && !(line.wells || []).some((w) => Math.abs(w.x - x) < sci(12));
let sampled = 0, carved = 0, firstGood = 0;
for (let x = line.x0 + sci(8); x <= line.x1 - sci(8); x += sci(3)) {
  if (!clearOf(x)) continue;
  const top = line.ys[x - line.x0];
  // (an open-space span or a sleeve is drawn, not cells: judge only columns cased in the ground)
  if (id(x, top) !== M.PIPE || id(x, top + BORE - 1) !== M.PIPE) continue;
  sampled += 1;
  let ok = DIVIDERS.every((r) => id(x, top + r) === M.PIPE);
  for (const r of ROWS) {
    const y = top + r;
    ok = ok && id(x, y) === M.AIR && !!PW.getLayer(world, 'back', x, y)
      && (PW.getFlags(world, x, y) & FLAG.HOLLOW) !== 0 && PW.getOwner(world, x, y) === line.owner;
  }
  if (ok && !firstGood) firstGood = x;
  carved += ok ? 1 : 0;
}
check(sampled > sci(200) && carved >= sampled * 0.98,
  `the in-ground bore is a real tube: open lanes on their back colour between solid casing and dividers (${carved}/${sampled} columns)`);
check(pipes.stats.broken === 0 && pipes.lines.every((l) => ![...l.broken].some(Boolean)),
  `the carved bundles read whole as laid (${pipes.stats.broken} broken columns)`);
if (firstGood) await view('pc-bore', firstGood, line.ys[firstGood - line.x0] + HALF, 8);

// 2. Cargo still flows the carved tube into the cores' stock (ore is slow: give it time).
// (past the retirement HM never crosses the tube at all - it is the roots', harvested from
// ore and handed home - so a pipes test reads the TUBE's own cargo: water and SM. The left
// capital's ore sits minutes away on the reshaped world and its hm held 0 through the whole
// window, failing a check about a path hm does not use.)
const stocked = () => ['left', 'right'].every((side) => { const st = (world.stock || {})[side] || {}; return st.water > 0 && st.sm > 0 && (PW.RETIRED ? true : st.hm > 0); });
for (let t = 0; t < 12 && !stocked(); t += 1) pwApp.stepWorld(60 * 5);
check(stocked(), `cargo crosses the carved tube into stock (${JSON.stringify(world.stock)})`);

// 3. A blast cuts the carved bundle; the regrowth closes the real tube and takes up every stray.
const water = pipes.lines.find((l) => l.risers.some((r) => r.kind === 'pump')) || line;
const pump = water.risers.find((r) => r.kind === 'pump') || { x: water.x0 + sci(60) };
const town = water.coreX;
const dir0 = Math.sign(town - pump.x) || 1;
let cutX = 0;
for (let d = 0; d < Math.abs(town - pump.x) - sci(240) && !cutX; d += 1) {
  const x = pump.x + dir0 * (sci(140) + d);
  const k = x - water.x0;
  if (k < sci(8) || k >= water.ys.length - sci(8)) break;
  if (!water.cores.some((c) => Math.abs(x - c.x) < sci(60)) && !water.risers.some((r) => Math.abs(x - r.x) < sci(60))
    && !(water.wells || []).some((w) => Math.abs(w.x - x) < sci(30)) && id(x, water.ys[k]) === M.PIPE) cutX = x;
}
check(cutX > 0, `a straight cased stretch to cut (${cutX})`);
const air = () => (pwApp.particles && pwApp.particles.airWater ? pwApp.particles.airWater() : 0);
// (and what the farms' water roots drank meanwhile - into their side's stock, not lost: past the
// aquifers' retirement they drink from the lakes the while - PS's)
const drunk = () => (world.roots && world.roots.stats && world.roots.stats.drunk) || 0;
const before = pwApp.countWater() + air() + drunk();
// (retired: the crews' HM comes from the roots later - granted here as pw-pipes grants it,
// the regrowth itself is the test; the left side's ore sits minutes away and its hm held 0,
// so the mend could never pay and the tube never closed)
if (PW.RETIRED) for (const s of ['left', 'right', 'neutral']) { if (world.stock && world.stock[s]) world.stock[s].hm = (world.stock[s].hm || 0) + 500; }
// (the charge is laid through BOTH bores, as pw-pipes' cut does: a single mid-bore blast
// leaves one floor cell standing per crater column, and at the game scale wholeOpen reads a
// vaporised bundle with clear lanes as whole - no flags rise, 0 broken, the known blind spot.
// With no shell cell left the crater reads broken on wholeOpen's own terms, no engine change.)
const cutY = water.ys[cutX - water.x0] + HALF;
pwApp.explode(cutX, cutY, sci(12), 1);
pwApp.explode(cutX, cutY + BORE, sci(12), 1);
pwApp.stepWorld(60);
const broken = [...water.broken].filter(Boolean).length;
check(broken > 0, `a blast cuts the carved bundle (${broken} columns)`);
pwApp.stepWorld(60 * 2);
if (PW.PIPE_WAVE && PW.conduct) {
  // (item 15: under the wave the cut holds what it carries - only what the blast destroyed spills
  // or is handed on - and every unit is accounted for: in = counted in + on the wires + spilled)
  const s = PW.conduct.state(world).stats, spilt = Object.values(s.spilled || {}).reduce((a, v) => a + v, 0);
  const owed = (s.injectedAmt ?? s.injected) - (s.arrivedAmt ?? s.arrived) - PW.conduct.inTransit(world) - spilt - (s.toWorld || 0);
  check(Math.abs(owed) < 1e-6, `the cut holds the cargo in the span, nothing lost (${spilt} spilled, ${s.toWorld || 0} back to the world as water, ${s.handed} handed on, balance ${owed})`);
} else check(pipes.stats.spilled > 0, `the cut spills the cargo in the span (${pipes.stats.spilled} spilled)`);
await view('pc-break', cutX, cutY - sci(4), 7);
for (let s = 0; s < 40 && [...water.broken].some(Boolean); s += 1) pwApp.stepWorld(60);
check(![...water.broken].some(Boolean), `the broken ends regrow and the real tube closes (${pipes.stats.repaired} cells)`);
// (the tidy comb runs ten seconds after the last column heals: let it, then look for leavings)
pwApp.stepWorld(60 * 11);
let strayCarve = 0, strayPipe = 0;
for (let x = cutX - sci(90); x <= cutX + sci(90); x += 1) {
  const k = x - water.x0;
  if (k < 1 || k >= water.ys.length) continue;
  if (water.cores.some((c) => Math.abs(x - c.x) < sci(40))) continue;
  if (water.risers.some((r) => Math.abs(x - r.x) <= sci(8))) continue;
  for (let y = water.ys[k] - sci(60); y < water.ys[k] + sci(70); y += 1) {
    if (y >= water.ys[k] - 1 && y <= water.ys[k] + BORE) continue;
    // (a fitting's own cells - its shaft, its turns' outer rings, its jacket four columns off its
    // axis - are read off its cell map where it keeps one)
    if ([...(water.wells || []), ...(water.joints || [])].some((w) => (w.cells ? w.cells.has(y * world.width + x)
      : Math.abs(x - w.x) <= HALF && y >= w.y0 && y <= w.y1))) continue;
    if (PW.getOwner(world, x, y) !== water.owner) continue;
    if (id(x, y) === M.PIPE) strayPipe += 1;
    else if (PW.getFlags(world, x, y) & FLAG.HOLLOW) strayCarve += 1;
  }
}
check(strayPipe === 0 && strayCarve === 0,
  `the old tube is taken up whole - no stray casing, no stray carved voids (${strayPipe} pipe, ${strayCarve} carved)`);
const after = pwApp.countWater() + air() + drunk();
check(after >= before - 2, `no water lost through the cut and the mend (${before} -> ${after} cells, spills may add)`);
await view('pc-repaired', cutX, cutY - sci(4), 7);
return { checks, stats: pipes.stats, stock: world.stock, shots: shots.length };
