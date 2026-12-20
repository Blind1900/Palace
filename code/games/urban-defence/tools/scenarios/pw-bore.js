// A supply line's bore (N17; run with --page=pixel-world.html --params=det=1&seed=N): open air
// inside the casing that only smoke and fire pass. A stretch of a line is dug open from above, as a
// blast would leave it, and water, sand, thrown debris, steam and dust are put into the pit: none of
// it goes along the bore past the break. Smoke and flame put in the bore travel along it; water in
// a bore leaves it into open space, never along it; a lump of debris caught in it stays put (it
// cannot flow along) until it is burnt off at a core (PW.boreBurn - the cargo pushes it there: see
// pw-pipes); a shaft cut down through a line is open ground there. No water is lost.
const { world, pipes, particles } = pwApp;
const { M, FLAG } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
// (the physics alone: the lines' own work - the cargo that pushes a lump along to a core, burns it
// there, mends a cut - is held still while this runs; pw-pipes has its own scenario for that)
const pipesStep = pipes.step;
pipes.step = () => {};
const W = world.width;
const id = (x, y) => PW.get(world, x, y) & 63;
const hollow = (x, y) => (PW.getFlags(world, x, y) & FLAG.HOLLOW) !== 0;
const sealed = (x, y) => PW.boreAt(world, y * W + x);
const waterAll = () => { const F = particles.F; let n = pwApp.countWater(); for (let i = 0; i < particles.count; i += 1) if (particles.flags[i] & F.WATER) n += 1; return n; };
const gasOrOpen = (k) => PW.mat.phase[k] <= PW.PHASE.GAS;
// (the rescale, PW.SCALE: lengths over k, whole cells - n itself at the default; area: a 2-D region's
// cell count. ROWS: the bore's lane rows - 1, 3, 5 at the default, 1, 2, 3 in the rescaled bore)
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
const area = (n) => (K === 1 ? n : Math.max(1, Math.round(n / (K * K))));
const ROWS = pipes.LANES.map((l) => l.row);
const TOP = ROWS[0], MID = ROWS[1];   // (the top lane; the middle lane a lump is caught in)

// 1. The bore's bits are its flags where it is shut in: never a bit without the flag, and only where
// its casing has been broken through - a building's footings laid over a well, say - a flag
// without the bit.
let flagged = 0, bits = 0, stray = 0;
for (const line of pipes.lines) for (let k = 0; k < line.ys.length; k += sci(5)) {
  const x = line.x0 + k;
  for (let y = line.ys[k]; y < line.ys[k] + pipes.BORE; y += 1) {
    const f = hollow(x, y), b = sealed(x, y);
    flagged += f ? 1 : 0; bits += b ? 1 : 0; stray += b && !f ? 1 : 0;
  }
}
check(flagged > sci(300) && stray === 0 && bits >= flagged * 0.97, `the bore is kept as one bit a cell where it is shut in (${bits} of ${flagged} flagged cells sampled; ${stray} bits without the flag)`);

// A flat, whole stretch of a line, 120 columns, a good way under the ground.
let at = null;
for (const line of pipes.lines) {
  // (clear of the line's ends by a pit's reach - since the user's 12-18 ruling a side's line no longer
  // runs out to mid-map outposts, and the old 200/300 ends left no stretch on s7's)
  for (let k = sci(80); k < line.ys.length - sci(140) && !at; k += sci(7)) {
    const x = line.x0 + k, y = line.ys[k];
    let flat = true;
    // (and ground over it to dig the pit in - THREE LAYERS: under a building the street's grid in front of it
    // is open air, a pit there no pit: its water ran off sideways, the flip's s7)
    // (and SOLID ground - not a lake's sand bed under its water: s3's world with the side ranges'
    // roads chose a stretch at 3547 under a pond, the cut filled with its sand, 12-15)
    const solidAt = (xx, yy) => PW.mat.phase[id(xx, yy)] === PW.PHASE.SOLID;
    const ground = (xx) => solidAt(xx, y - sci(34)) && solidAt(xx, y - sci(17)) && solidAt(xx, y - sci(6));
    for (let d = 0; d < sci(120) && flat; d += 1) flat = line.ys[k + d] === y && !line.broken[k + d] && sealed(x + d, y + TOP) && sealed(x + d, y + MID) && id(x + d, y) === M.PIPE && ground(x + d);
    if (flat && y > world.groundTop[x + sci(40)] + sci(10)) at = { line, x, y };
  }
  if (at) break;
}
// (since the user's 12-18 ruling a side's line runs only along its own town - no out-run to mid-map
// outposts - and under a town's plates and buildings there is no open ground over it to dig a pit in:
// on such a world the pit test does not apply; seed 11's line still holds a stretch)
if (!at) checks.push('INFO no flat, whole stretch of a supply line under open ground on this world: the pit test does not apply');
else {
  const { x, y } = at;   // y: the casing's top row; the lanes at y+1, y+3, y+5 (y+1, y+2, y+3 rescaled)
  const p0 = x + sci(30), p1 = x + sci(49);        // the pit
  const c0 = x + sci(95), c1 = x + sci(99);        // the shaft (last)
  const lumpX = x + sci(70);
  // (what is in the line's bore along the stretch, not at a break: anything but gas and its steel)
  const along = () => {
    const n = {};
    for (let yy = y; yy < y + pipes.BORE; yy += 1) for (let xx = x; xx < x + sci(120); xx += 1) {
      if (!hollow(xx, yy) || (xx >= p0 - 1 && xx <= p1 + 1) || (xx >= c0 - 1 && xx <= c1 + 1) || (xx === lumpX && yy === y + MID)) continue;
      const k = id(xx, yy);
      if (!gasOrOpen(k) && k !== M.PIPE) { const name = PW.mat.names[k]; n[name] = (n[name] || 0) + 1; }
    }
    return n;
  };
  // 2. The pit: from the surface down through the top casing over 20 columns - the top lane open
  // to it there, as a blast leaves a line - and into it water, sand, steam, dust and thrown debris.
  for (let xx = p0; xx <= p1; xx += 1) for (let yy = world.groundTop[xx] - 1; yy <= y; yy += 1) if (!hollow(xx, yy)) PW.set(world, xx, yy, M.AIR);
  for (let xx = p0 + 1; xx < p1; xx += 1) {
    for (let yy = y - sci(24); yy < y - sci(12); yy += 1) PW.set(world, xx, yy, M.WATER);
    for (let yy = y - sci(32); yy < y - sci(26); yy += 1) PW.set(world, xx, yy, M.SAND);
  }
  // (the water in the world now; steam put in may condense back to water as it cools)
  const water0 = waterAll();
  let steam = 0;
  for (let xx = p0 + sci(2); xx < p1 - sci(1); xx += sci(3)) { PW.set(world, xx, y - 2, M.STEAM | 3 << 6); PW.set(world, xx + 1, y - 1, M.DUST | 3 << 6); steam += 1; }
  for (let k = 0; k < 40; k += 1) particles.spawn(p0 + sci(1) + (k % sci(18)), y - sci(44), (k % 7 - 3) * 12 / K, 60 / K, M.DEBRIS, 0, particles.F.LAND, 6);
  pwApp.stepWorld(60 * 6);
  const kept = along();
  const pitWater = (() => { let n = 0; for (let yy = y - sci(40); yy <= y + 1; yy += 1) for (let xx = p0; xx <= p1; xx += 1) if (id(xx, yy) === M.WATER) n += 1; return n; })();
  check(Object.keys(kept).length === 0 && pitWater > area(100),
    `water, sand, thrown debris, steam and dust put into a pit dug onto a supply line go no further than the break: none of it runs along the bore beyond it (in the bore along the stretch after 6 s: ${JSON.stringify(kept)}; ${pitWater} water standing in the pit)`);
  await view('bore-pit', (p0 + p1) / 2, y - sci(10), 7);

  // 3. Smoke and flame go along it: put in its top lane to the side of the pit, they spread along it.
  const s0 = x + sci(2), s1 = x + sci(13);
  for (let xx = s0; xx <= s1; xx += 1) PW.set(world, xx, y + TOP, M.SMOKE | 3 << 6);
  for (let k = 0; k < 6; k += 1) particles.spawn(x + sci(6) + k * 0.5, y + TOP + 0.5, 40 / K, 0, 0, PW.abgr(180, 90, 40, 200), particles.F.FIRE, 1.2);
  let flameFar = -Infinity, smokeFar = 0;
  for (let t = 0; t < 60 * 8; t += 1) {
    pwApp.stepWorld(1);
    const F = particles.F;
    // (flames are effects, in their own pool: scan looks at both)
    particles.scan((i) => { if ((particles.flags[i] & F.FIRE) && particles.py[i] >= y + TOP && particles.py[i] < y + TOP + 1) flameFar = Math.max(flameFar, particles.px[i]); });
    // (how far along the lane, either way, beyond where it was put)
    for (let xx = x - sci(20); xx <= p0; xx += 1) if (id(xx, y + TOP) === M.SMOKE) smokeFar = Math.max(smokeFar, xx > s1 ? xx - s1 : xx < s0 ? s0 - xx : 0);
  }
  check(smokeFar >= sci(6) && flameFar - (x + sci(6)) >= sci(3),
    `smoke and flame pass the bore: smoke put in its top lane spreads along it (${s1 - s0 + 1} cells put in, the furthest ${smokeFar} cells beyond them), a flame thrown along the lane runs it (${Number.isFinite(flameFar) ? (flameFar - (x + sci(6))).toFixed(0) : '-'} cells on)`);

  // 4. Water already in a bore (as the cargo spills it at a cut) leaves it into the open space beside
  // it, never along it; sand coming down onto it lies on it. (A strip of bore of the test's own,
  // out in the open air - room cleared round it - not a line's: the line's bookkeeping is left
  // alone.) And a lump of debris caught in the line's bore does not move along it.
  // (the strip is the test's own apparatus, its cells counted in the water sums: placed by the
  // scale, sized as ever)
  // (clear of every building's works: inside them its crews lay their own cells back over the strip -
  // with the hangar split seed 7's core bunker reached over it, and the sand put on it was built over)
  const inWorks = (a) => (world.buildings || []).some((b) => b && b.body && !b.ruined && a + 26 >= Math.min(b.body.left, (b.works || [b.body.left])[0]) - 4 && a - 3 <= Math.max(b.body.right, (b.works || [0, b.body.right])[1]) + 4);
  let sx0 = x - sci(70);
  for (let k = 0; k < 40 && inWorks(sx0); k += 1) sx0 -= sci(20);
  const sy = world.groundTop[sx0] - sci(40);
  for (let yy = sy - 10; yy <= sy + 10; yy += 1) for (let xx = sx0 - 3; xx < sx0 + 23; xx += 1) { PW.set(world, xx, yy, M.AIR); PW.setLayer(world, 'deco', xx, yy, 0); }
  for (let xx = sx0; xx < sx0 + 20; xx += 1) PW.setFlag(world, xx, sy, FLAG.HOLLOW);
  for (let xx = sx0 + 1; xx < sx0 + 5; xx += 1) PW.set(world, xx, sy, M.WATER);
  for (let xx = sx0 + 9; xx < sx0 + 12; xx += 1) PW.set(world, xx, sy - 4, M.SAND);
  PW.set(world, lumpX, y + MID, M.DEBRIS);
  pwApp.stepWorld(60 * 4);
  let spilled = 0, sandIn = 0, sandOn = 0;
  for (let xx = sx0; xx < sx0 + 20; xx += 1) { const k = id(xx, sy); if (k === M.WATER) spilled += 1; if (k === M.SAND) sandIn += 1; if (id(xx, sy - 1) === M.SAND) sandOn += 1; }
  for (let xx = sx0; xx < sx0 + 20; xx += 1) PW.setFlag(world, xx, sy, FLAG.HOLLOW, false);
  check(spilled === 0 && sandIn === 0 && sandOn > 0 && id(lumpX, y + MID) === M.DEBRIS && id(lumpX - 1, y + MID) === M.AIR && id(lumpX + 1, y + MID) === M.AIR,
    `water in a bore leaves it into the open space under it (${spilled} of 4 left in it after 4 s); sand coming down onto a bore lies on it (${sandOn} grains on it, ${sandIn} in it); a lump of debris caught in a line's bore stays where it is (${PW.mat.names[id(lumpX, y + MID)]} at its place)`);
  // 5. ...until it is burnt off at a core.
  const hot0 = PW.heatAt(world, lumpX, y + MID);
  const burnt = PW.boreBurn(world, lumpX, y + MID);
  const hot1 = PW.heatAt(world, lumpX, y + MID);
  let flames = 0;
  { const F = particles.F; particles.scan((i) => { if ((particles.flags[i] & F.FIRE) && Math.abs(particles.px[i] - lumpX) < 3 && Math.abs(particles.py[i] - (y + MID)) < 3) flames += 1; }); }
  check(burnt && id(lumpX, y + MID) !== M.DEBRIS && hot1 > hot0 + 300 && flames > 0 && !PW.boreBurn(world, lumpX, y),
    `debris pushed to a core comes apart and catches (PW.boreBurn): the lump is gone in ${flames} flame pixels, its cell ${PW.mat.names[id(lumpX, y + MID)]} at ${hot1.toFixed(0)} C; the casing is never burnt`);
  pwApp.stepWorld(60 * 3);
  const water1 = waterAll();
  // (4 cells put in the test's own bore on top; the steam's water back, or some of it)
  check(water1 >= water0 + 4 - 1 && water1 <= water0 + 4 + steam + 1, `no water lost or made (${water0} + 4 put in -> ${water1}, ${steam} steam cells that may have condensed)`);
  await view('bore-after', (p0 + p1) / 2, y - sci(10), 7);

  // 6. A shaft cut down through the line (as a crater or a dig leaves it): its casing and dividers
  // broken, the bore there is open ground's air - water poured in runs down through the cut - while
  // the bore beside the cut stays shut to it.
  for (let xx = c0; xx <= c1; xx += 1) for (let yy = world.groundTop[xx] - 1; yy <= y + pipes.BORE + sci(3); yy += 1) if (id(xx, yy) !== M.AIR) PW.set(world, xx, yy, M.AIR);
  for (let xx = c0; xx <= c1; xx += 1) for (let yy = y - sci(14); yy < y - sci(6); yy += 1) PW.set(world, xx, yy, M.WATER);
  pwApp.stepWorld(60 * 2);
  let through = 0, beside = 0;
  for (let xx = c0; xx <= c1; xx += 1) for (let yy = y + 1; yy <= y + pipes.BORE + sci(3); yy += 1) if (id(xx, yy) === M.WATER) through += 1;
  for (const xx of [c0 - sci(2), c0 - sci(3), c1 + sci(2), c1 + sci(3)]) for (let yy = y + 1; yy < y + pipes.BORE - 1; yy += 1) if (id(xx, yy) === M.WATER) beside += 1;
  check(through > area(15) && beside === 0, `a shaft cut down through a line is open ground there: water poured in runs down through the cut (${through} cells of it in the cut and under the line), the bore beside the cut stays shut to it (${beside} in it)`);

  // 7. A well or a riser - its bore a SHAFT, a column taller than a run's lanes - breached from its side
  // is open air all through (opened by the break only, a breached well stood open at its side and shut
  // all through: the pit 28 men dug at, s11 round 2); its flange torn off over it, it is opened by the
  // break only, as a run is - pw-pipes' capRisers lays the flange again. (A shaft of the test's own, out
  // in the open air, clear of every building's works: the line's bookkeeping is left alone.)
  {
    const SW = 6, SH = 14;
    let wx = sx0 - sci(60);
    for (let k = 0; k < 40 && inWorks(wx); k += 1) wx -= sci(20);
    const wy = world.groundTop[wx] - sci(60);
    const clear = () => { for (let yy = wy - 2; yy <= wy + SH + 3; yy += 1) for (let xx = wx - 2; xx <= wx + SW + 3; xx += 1) { PW.set(world, xx, yy, M.AIR, { lay: true }); PW.setFlag(world, xx, yy, FLAG.HOLLOW, false); } };
    // (its casing round it - flange, walls, floor - its bore inside, flagged and shut)
    const lay = () => {
      clear();
      for (let yy = wy; yy <= wy + SH + 1; yy += 1) for (let xx = wx; xx <= wx + SW + 1; xx += 1) {
        if (yy === wy || yy === wy + SH + 1 || xx === wx || xx === wx + SW + 1) PW.set(world, xx, yy, M.PIPE); else PW.setFlag(world, xx, yy, FLAG.HOLLOW);
      }
    };
    const shut = () => { let n = 0; for (let yy = wy + 1; yy <= wy + SH; yy += 1) for (let xx = wx + 1; xx <= wx + SW; xx += 1) if (sealed(xx, yy)) n += 1; return n; };
    lay();
    const whole = shut();
    PW.set(world, wx + SW + 1, wy + (SH >> 1), M.AIR);   // (its wall broken)
    const side = shut();
    lay();
    PW.set(world, wx + (SW >> 1), wy, M.AIR);            // (its flange broken, over it)
    const top = shut();
    clear();
    check(whole === SW * SH && side === 0 && top >= SW * SH - 2,
      `a well's or a riser's bore breached from its side is open air all through (${side} of ${whole} cells still shut); its flange broken over it, the break opens it there only (${SW * SH - top} of ${SW * SH} opened)`);
  }
}
// 8. A salvo on a buried line (s7's left road, 12-19: a launcher's rockets stacked on it dug a crater through it, and its
// blown cells hung over the crater as the line's own air for the rest of the match, every crew and fill leaving them be):
// the blasts let go of every cell of the line they open - none of it the line's air after - and sand poured into the
// crater falls on past where the line ran.
{
  // (out in the wilds, clear of every building and every line)
  let x0 = null;
  const clearAt = (x) => !(world.buildings || []).some((b) => b && b.body && x > b.body.left - sci(150) && x < b.body.right + sci(150))
    && ![...Array(41).keys()].some((q) => { const xx = x - sci(80) + Math.round(q * sci(160) / 40), g = world.groundTop[xx]; for (let y = g - sci(10); y < g + sci(80); y += 1) if (PW.getOwner(world, xx, y) >= 60000) return true; return false; });
  for (const z of pwApp.layout.wilds || []) { for (let x = Math.ceil(z.x0) + sci(200); x < z.x1 - sci(200) && x0 === null; x += sci(40)) if (clearAt(x)) x0 = x; if (x0 !== null) break; }
  if (x0 === null) checks.push('INFO no stretch of the wilds clear of buildings and lines for the salvo on a line');
  else {
  const LO = 60099, BW = 30, g0 = world.groundTop[x0], by = g0 + sci(24);
  for (let x = x0 - BW; x <= x0 + BW; x += 1) for (let r = 0; r < 5; r += 1) {
    const y = by + r;
    if (r === 0 || r === 4) PW.set(world, x, y, M.PIPE); else { PW.set(world, x, y, M.AIR, { lay: true }); PW.setFlag(world, x, y, FLAG.HOLLOW, true); }
    PW.setOwner(world, x, y, LO);
  }
  const R0 = (PW.sc || ((n) => n))(56);   // (a launcher's rocket's blast, PW.shots' rocket)
  // (each rocket into the crater the last one left, on its floor - as a salvo stacks them)
  // (the salvo stacked without saturation - check 9's - so it reaches the line under it and digs past it: the release is what is judged)
  const sat0 = PW.CRATER_SATURATE; PW.CRATER_SATURATE = false;
  for (let k = 0; k < 4; k += 1) PW.explode(world, world.particles, { x: x0 + 0.5, y: world.groundTop[x0], radius: R0, power: 1.35 });
  PW.CRATER_SATURATE = sat0;
  let ghost = 0, kept = 0;
  for (let x = x0 - Math.round(R0 * 0.4); x <= x0 + Math.round(R0 * 0.4); x += 1) for (let y = by; y < by + 5; y += 1) {
    if (PW.getOwner(world, x, y) !== LO) continue;
    if ((PW.get(world, x, y) & 63) === M.AIR) ghost += 1; else kept += 1;
  }
  // (sand poured over its middle, the world stepped: on down past the line's rows)
  const sy = by - sci(6);   // (over the line's rows, in the crater - open to the sky from there down)
  let poured = 0;
  for (let y = sy - 4; y <= sy; y += 1) for (let x = x0 - 2; x <= x0 + 2; x += 1) if ((PW.get(world, x, y) & 63) === M.AIR) { PW.set(world, x, y, M.SAND); poured += 1; }
  for (let k = 0; k < 240; k += 1) pwApp.stepWorld(1);
  let below = 0;
  for (let x = x0 - sci(30); x <= x0 + sci(30); x += 1) for (let y = by + 5; y < by + sci(160); y += 1) if ((PW.get(world, x, y) & 63) === M.SAND) below += 1;
  const floor = world.groundTop[x0];
  check(ghost === 0 && (floor > by + 4 ? below > 0 : true),
    `a salvo on a buried line lets go of the cells it opens: ${ghost} of the line's cells left as its air in the crater (${kept} of its cells whole there); the crater's floor ${floor - by} rows under where it ran - sand poured in over its rows (${poured} cells) lies ${below} cells past them`);
  }
}
// 9. CRATER SATURATION (the user's 12-19: a salvo's digging under a road capped at about ten rows past its first crater):
// fifteen rockets, each into the crater the last left, dig no deeper than one rocket's crater and SAT_DEPTH - not a shaft.
{
  const sc9 = PW.sc || ((n) => n), R9 = sc9(56);
  let x9 = null;
  const clear9 = (x) => !(world.buildings || []).some((b) => b && b.body && x > b.body.left - sci(200) && x < b.body.right + sci(200))
    && ![...Array(21).keys()].some((q) => { const xx = x - sci(80) + q * sci(8), g = world.groundTop[xx]; for (let y = g - sci(10); y < g + sci(80); y += 1) if (PW.getOwner(world, xx, y)) return true; return false; });
  for (const z of pwApp.layout.wilds || []) { for (let x = Math.floor(z.x1) - sci(200); x > z.x0 + sci(200) && x9 === null; x -= sci(40)) if (clear9(x)) x9 = x; if (x9 !== null) break; }
  if (x9 === null) checks.push('INFO no stretch of the wilds clear for the salvo stack');
  else {
    const g9 = world.groundTop[x9], t9 = world.tick;
    for (let k = 0; k < 15; k += 1) { PW.explode(world, world.particles, { x: x9 + 0.5, y: world.groundTop[x9], radius: R9, power: 1.35 }); world.tick = t9 + k * 6; }
    world.tick = t9 + 90;
    let deep = 0; for (let d = -3; d <= 3; d += 1) { let y = g9 - sci(20); while (y < world.height - 1 && PW.mat.phase[PW.get(world, x9 + d, y) & 63] <= PW.PHASE.GAS) y += 1; deep = Math.max(deep, y - g9); }
    const most = Math.ceil(R9 * 0.55 + sc9(20)) + 3;
    check(PW.CRATER_SATURATE === false || deep <= most, `fifteen rockets stacked on one spot dig ${deep} rows down - one rocket's crater and the salvo's ten rows at most (${most})`);
  }
}
pipes.step = pipesStep;
pwApp.setPaused(false);
return { checks, shots: shots.length };
