// THE LAKES KEPT CROSSABLE (the Checklist's lake decision, 12-22, in W1 of the passages plan; the user's N124 unchanged - troopers
// wade to the chest and never swim): every generated lake's bed is a FORD - a sand skin over a course of bedrock, so a blast stops
// in the rock instead of digging past the wading cap - and a town MENDS its bridge where its crews work, the calm read over the
// columns each end lays next, not the whole span (s11's 1,240-column lake bridge, an army at each end, lay broken from minute 15).
// On the game page, the war held:
//   1. under the biggest lake the bed is bedrock below its skin, column by column (the designed sinkholes aside);
//   2. a heavy blast on its bed in the middle leaves no hole more than a few rows under the start's bed (the sand skin goes, the rock holds);
//   3. a bridge raised over it, cut mid-span, with debris kept moving at its far end: mended (PW.BRIDGE_MEND_LOCAL), and with the
//      flag off, not - the whole span never calm.
// --page=pixel-world.html --params=mode=game&start=watch&det=1&seed=N
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const M = PW.M, L = world.layout || {};
const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));
const CG = world.capitalGrowth;
pwApp.stepWorld(120);
const match = pwApp.match && pwApp.match();
if (match) { for (const s of Object.values(match.sides)) s.controller = 'held'; match.autoClock = 1e9; match.ruleClock = 1e9; }
const standDown = () => { for (const key of ['troops', 'tanks', 'mechs']) for (const u of world[key] || []) if (u.game && !u.dead) { u.dead = true; u.hp = 0; } };
const steps = (s, each) => { for (let t = 0; t < s; t += 1) { standDown(); if (each) each(); pwApp.stepWorld(60); } };
standDown();
const lake = (L.lakes || []).filter((q) => !q.river && Number.isFinite(q.left) && Number.isFinite(q.level)).sort((p, q) => (q.right - q.left) - (p.right - p.left))[0];
if (!lake) return { checks: ['FAIL a generated lake'] };
const x0 = Math.round(lake.left), x1 = Math.round(lake.right), lvl = Math.round(lake.level);
const holes = lake.sinkholes || [];
const nearHole = (x) => holes.some((h) => x >= (h.shelf ? h.shelf.x0 : h.x0) - Li(12) && x <= (h.shelf ? h.shelf.x1 : h.x1) + Li(12));
const bedOf = (x) => { let y = lvl; while (y < world.height - 2 && (PW.get(world, x, y) & 63) === M.WATER) y += 1; return y; };
// 1. the ford
let cols = 0, stone = 0;
const bed0 = new Map();
for (let x = x0 + Li(6); x <= x1 - Li(6); x += 1) {
  const b = bedOf(x); bed0.set(x, b);
  if (b <= lvl || nearHole(x)) continue;
  cols += 1;
  let s = 0; for (let y = b + Li(3); y < b + Li(3) + Li(10); y += 1) if ((PW.get(world, x, y) & 63) === M.BEDROCK) s += 1;
  if (s >= Li(10) * 0.8) stone += 1;
}
check(cols > 0 && stone >= cols * 0.9, `1. the ford: under the lake ${x0}-${x1} (level ${lvl}) the bed is bedrock below its sand skin on ${stone} of ${cols} columns (the sinkholes and their shelves aside)`);
// 2. a blast in it
let bx = Math.round((x0 + x1) / 2); while (nearHole(bx) && bx < x1 - Li(20)) bx += Li(8);
// (ON the bed, a heavy shell's blast: the water over it is no shield here)
// (the way crew held off: the bed alone is judged - the crew would silt the hole within seconds)
const crew = PW.WAY_CREW;
PW.WAY_CREW = false;
PW.explode(world, world.particles, { x: bx + 0.5, y: bed0.get(bx) - 1, radius: PW.sc(24), power: 1.35 });
steps(3);
// (the hole: the deepest the bed lies under the start's anywhere near - read down through water AND air, a fresh crater not yet filled)
const floorOf = (x) => { let y = lvl; while (y < world.height - 2) { const id = PW.get(world, x, y) & 63; if (id !== M.WATER && id !== M.AIR) break; y += 1; } return y; };
let worst = 0, at = bx;
for (let x = bx - Li(40); x <= bx + Li(40); x += 1) { if (!bed0.has(x) || nearHole(x)) continue; const d = floorOf(x) - bed0.get(x); if (d > worst) { worst = d; at = x; } }
PW.WAY_CREW = crew;
check(PW.LAKE_FORD === false || worst <= Li(8), `2. a heavy blast on the bed at x ${bx}: its deepest hole ${worst} rows under the start's bed 3 s on (at ${at}; the ford holds it within ${Li(8)})${PW.LAKE_FORD === false ? ' - the ford off: read, not judged' : ''}`);
// 3. a bridge mended where its crews work
if (!CG || !CG.requestBridge) { check(false, '3. the growth engine\'s requestBridge'); return { checks }; }
let rb = CG.requestBridge('left', bx);
if (!rb.ok) rb = CG.requestBridge('right', bx);
if (!rb.ok || !rb.bridge) { info(`3. no bridge could be raised here (${rb.note}) - the mend is read in the passage audit instead`); return { checks }; }
const br = rb.bridge;
let t = 0; while (t < 400 && !br.built) { steps(5); t += 5; }
if (!br.built) { info(`3. the bridge over ${br.x0}-${br.x1} did not finish in ${t} s (waiting ${br.waiting}) - not judged here`); return { checks }; }
info(`3. a bridge ${br.x0}-${br.x1} raised in ${t} s, deck row ${br.y}`);
const deckRow = (x) => (br.ys && br.ys[x - br.x0] !== undefined ? br.ys[x - br.x0] : br.y);
const held = (x) => { for (let d = 0; d <= 2; d += 1) { const id = PW.get(world, x, deckRow(x) + d) & 63; if (id !== M.AIR && id !== M.WATER) return true; } return false; };
const cut = () => { const m = Math.round((br.x0 + br.x1) / 2); for (let x = m - Li(10); x <= m + Li(10); x += 1) for (let d = -1; d <= (br.rows || 2) + 1; d += 1) if (PW.getFlags(world, x, deckRow(x) + d) & PW.FLAG.BRIDGE) PW.set(world, x, deckRow(x) + d, M.AIR); return m; };
const gap = (m) => { let n = 0; for (let x = m - Li(10); x <= m + Li(10); x += 1) if (!held(x)) n += 1; return n; };
// (debris kept moving at the far west end: the whole span is never calm)
const stir = () => { if (PW.debris && PW.debris.stampBox) PW.debris.stampBox(world, br.x0 - Li(30), deckRow(br.x0) - Li(30), br.x0 + Li(10), deckRow(br.x0) + Li(30)); };
const was = PW.BRIDGE_MEND_LOCAL;
const m = cut(); const g0 = gap(m);
let tm = 0; while (tm < 180 && gap(m) > 0) { steps(5, stir); tm += 5; }
const g1 = gap(m);
PW.BRIDGE_MEND_LOCAL = false;
const m2 = cut(); const h0 = gap(m2);
steps(60, stir);
const h1 = gap(m2);
PW.BRIDGE_MEND_LOCAL = was;
check(g0 > 0 && g1 === 0 && h0 > 0 && h1 > 0, `3. cut mid-span with debris moving at its west end: mended in ${tm} s (${g0} -> ${g1} columns open); the flag off, after 60 s ${h0} -> ${h1} open - the whole span never calm`);
// 4. FIX A (12-24, PW.BRIDGE_CORE_REPLANT): the west mini core killed (its cradle cut to air) and the deck cut again - the dead core is
// replanted on its own within a look while its twin lives, and the mend runs from both ends; the flag off, the dead core stays dead
// (s11's lake bridge lay frozen 20 minutes with a 29% west core and a whole east one)
{
  const W = world.width;
  const coreOf = (dir) => (br.cores || []).find((c) => c.dir === dir);
  const health = (c) => (c && c.cells.length ? c.cells.filter((i) => (world.mat[i] & 63) === M.STEEL).length / c.cells.length : 0);
  const kill = (c) => { for (const i of c.cells) PW.set(world, i % W, Math.floor(i / W), M.AIR); };
  while (!br.built && gap(m2) > 0) steps(5);
  kill(coreOf(-1)); const dead0 = health(coreOf(-1));
  const r0 = br.replanted || 0; const m4 = cut();
  steps(15);
  const w1 = coreOf(-1), live1 = health(w1), r1 = br.replanted || 0, g4 = gap(m4);
  // (the flag off)
  while (!br.built && gap(m4) > 0) steps(5);
  PW.BRIDGE_CORE_REPLANT = false;
  kill(coreOf(-1)); const m5 = cut(); steps(15);
  const live2 = health(coreOf(-1)), r2 = br.replanted || 0, g5 = gap(m5);
  PW.BRIDGE_CORE_REPLANT = undefined;
  check(dead0 < 0.5 && live1 >= 0.5 && r1 > r0 && g4 === 0 && live2 < 0.5 && r2 === r1,
    `4. the west core killed (${Math.round(dead0 * 100)}% steel) and the deck cut: replanted on its own in 15 s (${Math.round(live1 * 100)}% steel, replants ${r0} -> ${r1}), the gap mended (${g4} open); the flag off, killed again: stays dead (${Math.round(live2 * 100)}%, replants ${r2}), the east end mends alone (${g5} open after 15 s)`);
}
// 5. FIX B (12-24, PW.BRIDGE_GATE_DECK): the deck cut with debris kept moving UNDER it - in the water and the bed, Li(24) to Li(60)
// rows below the deck - is mended: the bridge crews' gate box ends under the deck, not 12 rows under the lake's surface; the flag off,
// the general box reads the bed and the cut stays open (s11's east end 'debris' twenty minutes with nobody there)
{
  while (!br.built && gap(m5) > 0) steps(5);
  const stirUnder = (mm) => { if (PW.debris && PW.debris.stampBox) PW.debris.stampBox(world, mm - Li(20), deckRow(mm) + Li(24), mm + Li(20), deckRow(mm) + Li(60)); };
  const m6 = cut(); const u0 = gap(m6);
  let t6 = 0; while (t6 < 60 && gap(m6) > 0) { steps(5, () => stirUnder(m6)); t6 += 5; }
  const u1 = gap(m6);
  while (!br.built && gap(m6) > 0) steps(5);
  PW.BRIDGE_GATE_DECK = false;
  const m7 = cut(); const v0 = gap(m7);
  steps(30, () => stirUnder(m7));
  const v1 = gap(m7);
  PW.BRIDGE_GATE_DECK = undefined;
  check(u0 > 0 && u1 === 0 && v0 > 0 && v1 > 0, `5. cut with debris moving under the deck (the lake bed): mended in ${t6} s (${u0} -> ${u1} open); the flag off, after 30 s ${v0} -> ${v1} open - the general box reads the bed`);
}
// 6. FIX C (12-24, PW.BRIDGE_REDRIVE): two adjacent piers' footing turned to sand and the deck cut over them - a run longer than
// SAG_SPAN - is mended AND the piers re-driven to firm ground: the deck stands 60 s without a snap; the flag off, it sags and snaps
// (the s7 war's loop: a finished deck relaid round and round over a footless span)
{
  while (!br.built) steps(5);
  const legRead = (px) => { for (let y = deckRow(px) + (br.rows || 2); y < world.height - Li(28); y += 1) { const id = PW.get(world, px, y) & 63; if (id === M.PILLAR || id === M.WOOD || id === M.BRIDGE) continue; return { y, holds: !(id === M.AIR || id === M.WATER || PW.mat.phase[id] === PW.PHASE.GAS || id === M.DEBRIS || id === M.RUBBLE || id === M.SAND || id === M.ASH || id === M.LOOSE_SOIL || id === M.LOOSE_STONE) }; } return { y: -1, holds: false }; };
  const piers = (br.piers || []).slice().sort((a, b) => a - b);
  const unfoot = (px) => { let n = 0; for (const lx of [px, px + 1, px + (br.legGap || 0), px + (br.legGap || 0) + 1]) { const r = legRead(lx); if (r.y < 0) continue; for (let y = r.y; y < r.y + Li(8); y += 1) { const id = PW.get(world, lx, y) & 63; if (id !== M.AIR && id !== M.WATER) { PW.set(world, lx, y, M.SAND); n += 1; } } } return n; };
  const cutOver = (a, b) => { let n = 0; for (let x = a - Li(10); x <= b + (br.legGap || 0) + Li(10); x += 1) for (let d = -1; d <= (br.rows || 2) + 1; d += 1) if (PW.getFlags(world, x, deckRow(x) + d) & PW.FLAG.BRIDGE) { PW.set(world, x, deckRow(x) + d, M.AIR); n += 1; } return n; };
  // (snaps read from br.snaps, counted in snapBridge: the dead flag is reset by the mend within half a second and a 1-s sample raced it)
  const watch = (secs) => { const n0 = br.snaps || 0; steps(secs); return (br.snaps || 0) - n0; };
  if (piers.length < 4) check(false, `6. a bridge with four piers or more to unfoot two (${piers.length})`);
  else {
    const i = Math.floor(piers.length / 2), p1 = piers[i], p2 = piers[i + 1];
    const r0 = br.redriven || 0;
    const sanded = unfoot(p1) + unfoot(p2); const cutN = cutOver(p1, p2);
    const snapsOn = watch(90);   // (a sag-snap cycle takes 25-45 s: 90 s with the fix must show none)
    const holdOn = legRead(p1).holds || legRead(p1 + (br.legGap || 0)).holds, holdOn2 = legRead(p2).holds || legRead(p2 + (br.legGap || 0)).holds;
    const r1 = br.redriven || 0;
    // (the flag off: unfooted again, cut again - it snaps)
    while (!br.built) steps(5);
    PW.BRIDGE_REDRIVE = false;
    const sanded2 = unfoot(p1) + unfoot(p2); cutOver(p1, p2);
    // (the flag off: no re-drive, the piers stay unfooted, and the deck SNAPS - the loop the fix ends, counted by br.snaps)
    const snapsOff = watch(150);   // (the loop needs up to two sag-snap cycles to show: 150 s, as the scene)
    const r2 = br.redriven || 0;
    const holdOff = legRead(p1).holds || legRead(p1 + (br.legGap || 0)).holds, holdOff2 = legRead(p2).holds || legRead(p2 + (br.legGap || 0)).holds;
    PW.BRIDGE_REDRIVE = undefined;
    check(sanded > 0 && cutN > 0 && snapsOn === 0 && holdOn && holdOn2 && r1 > r0 && r2 === r1 && !holdOff && !holdOff2 && snapsOff >= 1,
      `6. piers ${p1} and ${p2} on sand (${sanded} cells) and the deck cut (${cutN} cells): re-driven (${r0} -> ${r1}), both hold again (${holdOn}/${holdOn2}), no snap in 90 s (${snapsOn}); the flag off, unfooted again (${sanded2}): no re-drive (${r1} -> ${r2}), the piers stay unfooted (${!holdOff}/${!holdOff2}) and the deck snaps: ${snapsOff} snap(s) in 150 s`);
  }
}
return { checks };
