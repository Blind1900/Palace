// Heat, fire, gases and regrowth (run with --page=pixel-world.html --params=seed=N).
const { world, layout, heat, life, sim } = pwApp;
const { M, FLAG } = PW;
// (the game's scale - pw-core's PW.SCALE: lengths and speeds in cells are today's over k, sc a float,
// sci whole cells never under 1; a count of cells over an area over k^2. k = 1 as before)
const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
// (the approved tiers, 12-22: a timing budget is told as INFO PERF and judged in the quiet perf run, not the gate)
const perf = (ok, text, budget) => checks.push(`INFO PERF pw-fire ${text} (budget ${budget}) ${ok ? 'ok' : 'OVER'}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const W = world.width;
const top = (x) => PW.get(world, x, world.groundTop[x]) & 63;
const count = (x0, y0, x1, y1, ids) => { let n = 0; for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) if (ids.includes(PW.get(world, x, y) & 63)) n += 1; return n; };

// 1. A meadow fire. Find the longest gentle run of grass away from settlements (and their
// fields, pumps and defence lines) and water.
const worked = (x) => (world.settlements || []).some((s) => (s.footprints || []).some(([a, b]) => x > a - sci(60) && x < b + sci(60)));
// The flattest open wild stretch is cleared of trees (or the fire climbs a tree instead of running
// along), levelled, grassed over and sown with an even meadow, the way the crater test levels its
// ground: the test does not hang on where the map happens to leave open grassland.
let best = null;
for (let x = sci(600); x < W - sci(600); x += sci(13)) {
  if (layout.sites.some((s) => x > s.x0 - sci(200) && x < s.x1 + sci(200)) || layout.lakes.some((l) => x > (l.left ?? l.x - l.half) - sci(100) && x < (l.right ?? l.x + l.half) + sci(100))) continue;
  let lo = Infinity, hi = -Infinity, clear = true;
  for (let d = -sci(110); d <= sci(110); d += sci(5)) {
    if (worked(x + d) || (PW.get(world, x + d, world.groundTop[x + d]) & 63) === M.WATER) { clear = false; break; }
    lo = Math.min(lo, world.groundTop[x + d]); hi = Math.max(hi, world.groundTop[x + d]);
  }
  // (and nothing standing on it: a boulder of cover rock is no ground line - seed 3 at ?scale=2 put
  // the torch to one lying on the grass, and lit nothing)
  for (let d = -sci(110); d <= sci(110) && clear; d += 1) if ((PW.get(world, x + d, world.groundTop[x + d] - 1) & 63) !== M.AIR) clear = false;
  if (clear && (!best || hi - lo < best.spread)) best = { x: x - sci(80), n: 2 * sci(80) + 1, spread: hi - lo };
}
for (const r of (world.flora || []).filter((t) => t.kind === 'tree' && t.x < best.x + best.n + sci(40) && t.x + t.width > best.x - sci(40))) PW.flora.fell(world, null, r);
world.flora = (world.flora || []).filter((t) => !t.felled);
PW.settlementTools.terracePad(world, best.x, best.x + best.n - 1, world.groundTop[best.x + (best.n >> 1)]);
for (let x = best.x; x < best.x + best.n; x += 1) {
  const g = world.groundTop[x];
  PW.set(world, x, g, M.GRASS | (PW.hash2(x, g) & 3) << 6, { quiet: true });
  PW.setLayer(world, 'paint', x, g, 0);
  PW.flora.tuft(world, x, g, 2 + (PW.hash2(x, 77) % 3));   // (a wild meadow's 2-4 cells)
}
// Firebreaks of bare earth either side of it (the map's valley floors can run on as grassland for
// a long way): the fire stops where its grass runs out.
for (const [a, b] of [[best.x - sci(70), best.x - sci(30)], [best.x + best.n + sci(30), best.x + best.n + sci(70)]]) {
  for (let x = a; x <= b; x += 1) {
    const g = world.groundTop[x];
    if ((PW.get(world, x, g) & 63) === M.GRASS) PW.set(world, x, g, M.SOIL | (PW.hash2(x, g) & 3) << 6, { quiet: true });
    for (let y = g - 1; y > g - sci(8); y -= 1) if (PW.getFlags(world, x, y) & FLAG.FLORA) { PW.setLayer(world, 'deco', x, y, 0); PW.setFlag(world, x, y, FLAG.FLORA, false); }
  }
}
const fx = best.x + (best.n >> 1), fy = world.groundTop[fx];
const grassBefore = []; for (let x = fx - sci(300); x <= fx + sci(300); x += 1) grassBefore.push(top(x) === M.GRASS);
// (the torch 2 cells across at least: at k = 4 its sc(5), a cell and a quarter, met a cell or two of
// the grass's tufts, and lit none)
heat.heatDisc(fx, fy - sci(2), Math.max(sc(5), 2), 900);
let maxBurning = 0, maxSmoke = 0, heatMs = 0, smokeSample = 0;
const heatTimes = [];
for (let s = 1; s <= 40; s += 1) {
  pwApp.stepWorld(30);
  maxBurning = Math.max(maxBurning, heat.stats.burning);
  heatMs = Math.max(heatMs, heat.stats.ms);
  heatTimes.push(heat.stats.ms);
  if (s % 4 === 0) { smokeSample = count(fx - sci(300), fy - sci(260), fx + sci(300), fy, [M.SMOKE]); maxSmoke = Math.max(maxSmoke, smokeSample); }
  if (s === 6) await view('fire-meadow', fx, fy - sci(40), 5);
  if (s === 6) await view('fire-meadow-close', fx, fy - sci(20), 7);
}
let burnt = 0, left = fx, right = fx;
for (let x = fx - sci(300); x <= fx + sci(300); x += 1) {
  if (grassBefore[x - fx + sci(300)] && top(x) !== M.GRASS) { burnt += 1; left = Math.min(left, x); right = Math.max(right, x); }
}
// (cells burning, smoke: an area's cells, k^2 fewer; columns burnt, a length; the wind's cells a
// second over k, so its metres a second as the HUD reads them)
check(maxBurning > 10 / (K * K), `a torch at the grass lights a fire (${maxBurning} cells burning at most)`);
check(burnt >= sc(20), `the fire spreads along the meadow (${burnt} columns burnt, from ${left - fx} to +${right - fx}, wind ${(world.wind * K / 14).toFixed(1)} m/s)`);
check(maxSmoke > 100 / (K * K), `burning gives off smoke that rises above the fire (${maxSmoke} smoke cells at most)`);
heatTimes.sort((a, b) => a - b);
const heatP95 = heatTimes[Math.floor(heatTimes.length * 0.95)];
perf(heatP95 < 3, `heat and fire step (p95 ${heatP95.toFixed(2)} ms, max ${heatMs.toFixed(2)} ms)`, '3 ms p95');
let scorched = 0; for (let x = left; x <= right; x += 1) if (PW.getFlags(world, x, world.groundTop[x]) & FLAG.SCORCH) scorched += 1;
check(scorched > burnt * 0.5, `burnt grass leaves scorched soil (${scorched} scorched columns)`);
await view('fire-after', fx, fy - sci(40), 5);
// Let it burn out (it stops where the grass runs out or the fire dies down).
for (let s = 0; s < 120 && heat.stats.burning > 0; s += 1) pwApp.stepWorld(60);
check(heat.stats.burning === 0, `the fire burns out (${heat.stats.burning} cells still burning)`);
pwApp.stepWorld(60 * 30);
const smokeLeft = count(fx - sci(400), fy - sci(600), fx + sci(400), fy, [M.SMOKE]);
// (a few faint wisps may linger: smoke is meant to hang about; strikes keep theirs going on purpose)
check(smokeLeft < 150 / (K * K), `the smoke thins away once the fire is out (${smokeLeft} cells left)`);


// 2. Boiling water: steam rises, cools and condenses; no water is lost.
// (N133: a centre lake where the map has one, else an end's)
const lake = layout.lakes.filter((l) => !l.pond && l.left !== undefined)[0] || layout.lakes.filter((l) => l.left !== undefined)[0];
// (its level a row of cells: the map's layout at the scale may give it in parts of one)
const lx = Math.round(lake.x), ly = Math.round(lake.level);
// (the world's water whole: its cells, the drops in flight, and what the farms' water roots drank
// meanwhile - into their side's stock, not lost; past the flip they drink from the lakes the while)
const drunk = () => (world.roots && world.roots.stats && world.roots.stats.drunk) || 0;
// (and, under PW.PIPE_WAVE - item 15 - less what the wires let out into the world as water cells:
// a lane's water the pumps metered in, not the lake's - WGM's find, seed 11)
const fromWires = () => (world.conduct && world.conduct.stats.toWorld) || 0;
const allWater = () => pwApp.countWater() + pwApp.particles.airWater() + drunk() - fromWires();
const waterBefore = allWater();
for (let k = 0; k < 20; k += 1) { heat.heatDisc(lx, ly + sci(3), sc(10), 900); pwApp.stepWorld(3); }
const steam = count(lx - sci(120), ly - sci(300), lx + sci(120), ly + sci(20), [M.STEAM]);
check(steam > 20 / (K * K), `heated lake water boils into steam (${steam} steam cells)`);
await view('fire-steam', lx, ly - sci(30), 5);
pwApp.stepWorld(60 * 20);
const steamLeft = count(lx - sci(400), ly - sci(800), lx + sci(400), ly + sci(20), [M.STEAM]);
const waterAfter = allWater();
check(steamLeft < steam * 0.2 && waterAfter === waterBefore, `steam condenses back into water, none lost (${steam} -> ${steamLeft} steam; water ${waterBefore} -> ${waterAfter}, ${drunk()} drunk by the farms' roots in all)`);

// 3. Gases never block water: rain falls through a smoke cloud.
const sx = fx + sci(500), sy = world.groundTop[sx] - sci(60);
for (let y = sy - sci(10); y <= sy + sci(10); y += 1) for (let x = sx - sci(10); x <= sx + sci(10); x += 1) if ((PW.get(world, x, y) & 63) === M.AIR) PW.set(world, x, y, M.SMOKE | 3 << 6);
pwApp.paint(sx, sy - sci(30), sci(4), M.WATER);
pwApp.stepWorld(120);
const stuck = count(sx - sci(14), sy - sci(34), sx + sci(14), sy + sci(10), [M.WATER]);
check(stuck === 0, `water falls through a smoke cloud (${stuck} water cells held up in it)`);

// 4. Life: the burn scar greens over again.
heat.stats.burning = 0;
life.advance(60 * 300);   // five minutes of the slow lane
let green = 0; for (let x = left; x <= right; x += 1) if (top(x) === M.GRASS) green += 1;
check(green > (right - left + 1) * 0.6, `after five minutes the burn scar has grown back (${green} of ${right - left + 1} columns green)`);
await view('fire-regrown', fx, fy - sci(40), 5);
// (N82: what is big in regrowth - a seedling coming up, a young plant drawn again bigger - waits
// until it is out of the player's sight: the scar in view is in sight, ground far off is not)
const seen = (x) => life.inSight(x - sci(10), fy - sci(50), x + sci(10), fy - sci(30));
check(PW.DETERMINISTIC || (seen(fx) && !seen(fx + sci(6010))),
  `big regrowth waits out of sight: the scar the camera looks at is in sight (${seen(fx)}), ground ${sci(6000)} cells off is not (${seen(fx + sci(6010))})`);
const fields = world.buildings.filter((b) => b.field);
check(fields.every((b) => b.field.growth >= 0.95), `fields have grown to ripe wheat (${fields.map((b) => b.field.growth.toFixed(2)).join(', ')})`);
check(world.heatList.length < 6, `cold chunks drop their heat arrays (${world.heatList.length} chunks still hold heat)`);

// 5. Room fires (the user's, 2026-12-08, Q17): a building's rooms burn - hits light them (two
// missiles, three tank shells; one missile, two shells do not), a lit room is engulfed in 6 s, its
// floor follows, the fire goes up a storey, smoke pours out, men caught in it are burnt and get out,
// water puts it out - and a block on fire costs at most a millisecond more to step and to draw.
{
  // (THREE LAYERS: the buildings stand in the back grid, and their rooms burn in its heat - its own
  // heat system, pw-layers' - not the street's: lit there, a room's fire never went on)
  const HS = (world.backGrid && world.backGrid.heatSystem) || heat, RO = HS.rooms;
  // (the towns held still the while, as pw-physics holds them: growing on, a town re-seated the tower
  // the fire was in, a new building on new ground - ?scale=2 seeds 3 and 11; and the capital's own
  // growth: item 10's seed 3, its ring come of age re-seated the burning tower 80 cells on, its
  // fire gone with the old one - see pw-capital-growth's ageLots)
  const held = [world.repair, world.growth, world.capitalGrowth].filter((s) => s && s.step).map((s) => [s, s.step]);
  for (const [s] of held) s.step = () => {};
  if (pwApp.setDevelopSpeed) pwApp.setDevelopSpeed(0);
  const towers = world.buildings.filter((b) => b && b.type === 'population' && !b.ruined && !b.underConstruction && RO.of(b) && RO.of(b).g.rooms.some((r) => r.storey >= 1))
    .sort((a, b) => (a.ground - a.body.top) - (b.ground - b.body.top));
  const A = towers[towers.length - 1];
  check(!!A, `a tower with rooms over its ground floor to set on fire (${towers.length} towers)`);
  if (A) {
    const f = () => RO.of(A), G = f().g;
    // (the block - the six buildings nearest it - and what stepping and drawing cost before any of it burns)
    const block = world.buildings.filter((b) => b && b.body && !b.ruined && RO.of(b)).sort((a, b) => Math.abs(a.body.left - A.body.left) - Math.abs(b.body.left - A.body.left)).slice(0, 6);
    const bx0 = Math.min(...block.map((b) => b.body.left)), bx1 = Math.max(...block.map((b) => b.body.right));
    pwApp.focus(Math.round((bx0 + bx1) / 2), Math.round(A.body.top + sci(60)), 2);
    for (let k = 0; k < 4; k += 1) await sleep(80);
    // (the fire's own: less the conductors' step - item 15's, under PW.PIPE_WAVE: the lines' cargo moving
    // and their fields filled as the burning town's lines change, timed apart and judged by pw-conduct)
    const conductMs = () => (world.conduct && world.conduct.stats.ms) || 0;
    // (the draw sampled every fourth tick, as frames drawn one after another - a sixtieth of a second apart, as
    // the game draws them: pw-heat walks the flames once a flame frame (12 a second) and lays them each frame
    // since 12-19; sampled four frames apart, every sample walked them anew)
    const measure = () => { const s = [], d = []; for (let k = 0; k < 600; k += 1) { const t0 = performance.now(); pwApp.stepWorld(1); s.push(performance.now() - t0 - conductMs()); if (k % 4 === 0) { const t1 = performance.now(), ft = k / 4 / 60; heat.draw(pwApp.renderer, ft); if (HS !== heat) HS.draw(pwApp.renderer, ft); d.push(performance.now() - t1); } } return { s, d }; };
    const mean = (a) => a.reduce((t, v) => t + v, 0) / a.length;
    const before = measure();
    const ground = Math.min(...G.rooms.filter((r) => r.storey >= 0).map((r) => r.storey));
    const floor0 = G.rooms.map((r, i) => i).filter((i) => G.rooms[i].storey === ground).sort((a, b) => G.rooms[b].cells - G.rooms[a].cells);
    const i0 = floor0[0], r0 = G.rooms[i0];
    const mid = (r) => [A.ox + ((r.bx0 + r.bx1) >> 1), A.oy + ((r.by0 + r.by1) >> 1)];
    const [cx, cy] = mid(r0);
    // (points: a missile's half, a tank shell's 0.35 - through PW.explode, as the weapons burst)
    RO.hit(cx, cy, sc(32), 0.5);
    const oneMissile = f().st[i0];
    RO.hit(cx, cy, sc(32), 0.5);
    const twoMissiles = f().st[i0];
    check(oneMissile === 0 && twoMissiles === 1 && PW.fire.burning(A), `one missile's worth leaves a room unlit (state ${oneMissile}), a second lights it (state ${twoMissiles}; burning ${PW.fire.burning(A)})`);
    const T = { engulf: -1, floor: -1, up: -1 };
    const upRooms = G.rooms.map((r, i) => i).filter((i) => G.rooms[i].storey === r0.storey + 1);
    const smoulders0 = (world.smoulders || []).length;
    let maxSmoke = 0, men = null, wet = null;
    const smokeNear = () => count(A.body.left - sci(80), A.body.top - sci(160), A.body.right + sci(80), A.ground, [M.SMOKE]);
    for (let s = 1; s <= 40; s += 1) {
      pwApp.stepWorld(60);
      const st = f().st;
      if (T.engulf < 0 && st[i0] === 2) T.engulf = s;
      if (T.floor < 0 && floor0.every((i) => st[i] >= 2)) T.floor = s;
      if (T.up < 0 && upRooms.some((i) => st[i] >= 1)) T.up = s;
      if (s % 4 === 0) maxSmoke = Math.max(maxSmoke, smokeNear());
      if (s === 14) {
        // (two men put on the burning floor, well inside it)
        let fa = -1, fb = -1;
        for (let q = 0; q < r0.runs.length; q += 3) if (r0.runs[q] === r0.by1 && r0.runs[q + 2] - r0.runs[q + 1] > fb - fa) { fa = r0.runs[q + 1]; fb = r0.runs[q + 2]; }
        men = [0.3, 0.7].map((u) => PW.troops.create(world, { x: A.ox + fa + Math.round((fb - fa) * u) + 0.5, y: A.oy + r0.by1, side: 'left', style: 'modern', facing: 1, inside: HS !== heat ? A.id : 0 }));
        men.hp0 = men.map((m) => m.hp); men.x0 = men.map((m) => m.x);
      }
      // (where each is 3 s on: still in an engulfed room of the tower, or out of it)
      const inFire = (m) => { const lx = Math.round(m.x) - A.ox, ly = Math.round(m.y) - 1 - A.oy, j = lx >= 0 && ly >= 0 && lx < G.w && ly < G.h ? G.map[ly * G.w + lx] : 0; return !!j && f().st[j - 1] === 2; };
      if (s === 17 && men) men.after = men.map((m) => ({ hp: m.hp, x: m.x, dead: !!m.dead, inFire: inFire(m) }));
      if (s === 18) await view('fire-room-engulfed', cx, cy - sci(30), 4);
    }
    check(T.engulf >= 11 && T.engulf <= 14, `a lit room is engulfed in about 12 s (${T.engulf} s)`);
    check(T.floor > 0 && T.floor <= 34, `its whole floor is alight in time - the next rooms 8 s after it is engulfed, each engulfed 12 s on (${T.floor} s, ${floor0.length} rooms)`);
    check(T.up > 0 && T.up <= 35, `the fire goes up a storey, 20 s after the room under it is engulfed (${T.up} s)`);
    check(maxSmoke > 60 / (K * K) && (world.smoulders || []).length > smoulders0, `it pours out smoke - its smoke in the air round it (${maxSmoke} cells) and a plume over it (${(world.smoulders || []).length - smoulders0} more smouldering)`);
    if (men && men.after) {
      const a = men.after;
      // (burnt while in it - 20 hp a second, as long as they are in it: a small room's men are out in a
      // moment, a few hp down, the Large world's seed 3; one still in it 3 s on has burnt all that while
      // - a room whose only ways out are its stairs: told out, a man walks to its nearer end, and where
      // that is a wall he stays at it, seeds 7 and 11 - and, out of it, they stay out)
      const burntWhile = (m, k) => m.hp < men.hp0[k] && (!m.inFire || men.hp0[k] - m.hp >= 50);
      check(a.every(burntWhile) && a.some((m) => !m.inFire),
        `men on an engulfed floor are burnt while on it and get out where they can (${a.map((m) => m.hp.toFixed(0)).join(', ')} of ${men.hp0.join(', ')} hp, ${a.filter((m) => !m.inFire).length} of ${a.length} out of the fire 3 s on; moved ${a.map((m, k) => (m.x - men.x0[k]).toFixed(0)).join(', ')})`);
    }
    // (tank shells through PW.explode, into a building not yet burning - one burning, a room of it
    // catches at half the points: two do not light a room, a third does)
    // (one standing now - its record as it is now: item 10's buildings, drawn smaller, seed 7's next
    // to A was ruined by the missiles that lit A, and a site going up stood in its place)
    const standing = (b) => b && b.body && !b.ruined && !b.site && RO.of(b);
    const B2 = world.buildings.filter((b) => standing(b) && b.id !== A.id && b.type === 'population' && !PW.fire.burning(b) && RO.of(b).g.rooms.length)
      .sort((p, q) => Math.abs(p.body.left - A.body.left) - Math.abs(q.body.left - A.body.left))[0];
    const G2 = B2 && RO.of(B2).g, f2 = () => RO.of(B2);
    const i2 = G2 ? G2.rooms.map((r, i) => i).sort((a, b) => G2.rooms[b].cells - G2.rooms[a].cells)[0] : undefined;
    if (i2 !== undefined) {
      const mid2 = (r) => [B2.ox + ((r.bx0 + r.bx1) >> 1), B2.oy + ((r.by0 + r.by1) >> 1)];
      const [hx, hy] = mid2(G2.rooms[i2]);
      const shell = () => PW.explode(world, pwApp.particles, { x: hx, y: hy, radius: sc(3), power: 0.2, ignite: 0.35 });
      shell(); shell();
      const two = f2().st[i2];
      shell();
      const three = f2().st[i2];
      check(two === 0 && three === 1, `tank shells bursting in a room of a building not burning: two leave it unlit (state ${two}), a third lights it (state ${three})`);
      // (water over a tenth of its floor puts it out)
      const ri = G2.rooms[i2];
      // (in the grid the building stands in - THREE LAYERS: water in the street in front of it is not on its floor)
      const G2w = PW.gridOf ? PW.gridOf(world, B2) : world;
      for (let q = 0; q < ri.runs.length; q += 3) if (ri.runs[q] >= ri.by1 - Math.max(1, sci(2))) for (let x = ri.runs[q + 1]; x <= ri.runs[q + 2]; x += 1) if ((PW.get(G2w, B2.ox + x, B2.oy + ri.runs[q]) & 63) === M.AIR) PW.set(G2w, B2.ox + x, B2.oy + ri.runs[q], M.WATER);
      pwApp.stepWorld(150);
      wet = f2().st[i2];
      check(wet === 0, `water on its floor puts a burning room out (state ${wet})`);
    }
    // (the user's, 2026-12-09: a military building resists fire - twice the points to light a room of
    // it, three missiles not, four; a farm catches easily - one missile lights its barn; its crops
    // catch at 150 degrees, not a plant's 250)
    const bigRoom = (b) => { const g = RO.of(b).g; return g.rooms.map((r, i) => i).sort((a, c) => g.rooms[c].cells - g.rooms[a].cells)[0]; };
    const roomMid = (b, i) => { const r = RO.of(b).g.rooms[i]; return [b.ox + ((r.bx0 + r.bx1) >> 1), b.oy + ((r.by0 + r.by1) >> 1)]; };
    const MB = world.buildings.find((b) => b && b.type === 'military' && !b.ruined && RO.of(b) && RO.of(b).g.rooms.length && !PW.fire.burning(b));
    if (MB) {
      const im = bigRoom(MB), [mx, my] = roomMid(MB, im);
      for (let k = 0; k < 3; k += 1) RO.hit(mx, my, sc(32), 0.5);
      const three = RO.of(MB).st[im];
      RO.hit(mx, my, sc(32), 0.5);
      check(three === 0 && RO.of(MB).st[im] === 1, `a military building resists fire: three missiles' worth leave its room unlit (state ${three}), a fourth lights it (state ${RO.of(MB).st[im]}; #${MB.id} ${MB.variant})`);
    } else checks.push('INFO no military building with rooms to light');
    const FB = world.buildings.find((b) => b && b.type === 'farm' && !b.ruined && RO.of(b) && RO.of(b).g.rooms.length && !PW.fire.burning(b));
    if (FB) {
      const ib = bigRoom(FB), [bx, by] = roomMid(FB, ib);
      RO.hit(bx, by, sc(32), 0.5);
      check(RO.of(FB).st[ib] === 1, `a farm catches fire easily: one missile's worth lights its room (state ${RO.of(FB).st[ib]}; #${FB.id} ${FB.variant})`);
    } else checks.push('INFO no farm with rooms to light');
    let crop = null;
    // (a crop away from anything burning or warm - the farm lit just now, and what catches from it,
    // warms its field: item 10's seed 11 after the tree cap, the crop 35 cells off its farm read 340
    // before it caught)
    const burnAt = [];
    for (const i of heat.burning.keys()) burnAt.push(i % W);
    const burningNear = (x) => world.buildings.some((b) => b && b.body && PW.fire.burning(b) && x > b.body.left - sci(300) && x < b.body.right + sci(300))
      || burnAt.some((bx) => Math.abs(bx - x) < sci(120));
    const ambient = PW.heatAt(world, -1, -1);
    // (in the open: a field a road's bed was laid over keeps its plants' marks under the fill - the
    // natural surface groundTop reads under a road's made ground, 12-18 - and s7's first crop was one,
    // at 5563,905 in the bed's own cells, that no fire reaches)
    for (let x = 4; x < W - 4 && !crop; x += 3) {
      const g = world.groundTop[x];
      if (!(PW.getFlags(world, x, g) & FLAG.FIELD) || burningNear(x)) continue;
      for (let y = g - 1; y > g - sci(12) && !crop; y -= 1) if ((PW.getFlags(world, x, y) & FLAG.FLORA) && PW.getLayer(world, 'deco', x, y) && PW.mat.open[PW.get(world, x, y) & 63] && PW.heatAt(world, x, y) <= ambient + 5) crop = [x, y];
    }
    if (crop) {
      // (warmed as a fire by it warms it - a patch of air round it, not the one cell, which the air
      // round it cools in a heat tick)
      // (a patch of air round it warmed - to 260 where the warmth is laid, the air at the crop under the
      // 250 a plant takes once the heat pass has worked it, about 195: as a burning barn's doorway
      // warms the wheat by it - and the hottest it reads, kept)
      // (the first of the warmed patch's crops to catch is what is judged - catching is a roll each heat
      // pass, so the one in the middle may lose a few in a row and be lit by its burning neighbours,
      // hotter than the warmth laid: seed 7 at the labyrinth head, the same crop, the same 211, lost its
      // first fifteen rolls)
      const R = Math.max(sc(10), 5);
      const patchLit = () => { for (let dy = -R; dy <= R; dy += 1) for (let dx = -R; dx <= R; dx += 1) { const j = (crop[1] + dy) * W + crop[0] + dx; if (heat.burning.has(j) && cropAtT(crop[0] + dx, crop[1] + dy)) return [crop[0] + dx, crop[1] + dy]; } return null; };
      const cropAtT = (x, y) => { if (!(PW.getFlags(world, x, y) & FLAG.FLORA)) return false; for (let d = 1; d <= sci(12); d += 1) { if (PW.mat.open[PW.get(world, x, y + d) & 63]) continue; return (PW.getFlags(world, x, y + d) & FLAG.FIELD) !== 0; } return false; };
      let hottest = 0, lit = null;
      // (the roll window 60 → 200 heat passes: at the 211 a warmed crop reads, catching is a few-per-cent roll a pass - seed 7's
      // lost fifteen in a row, seed 11's on the size ladder (its first crop at 5461,909 once the farms widened) lost sixty - and the
      // assertion is that it CATCHES under 260, not how soon; 200 passes make a miss one in ten thousand, 12-22)
      for (let k = 0; k < 200 && !(lit = patchLit()); k += 1) { heat.heatDisc(crop[0] + 0.5, crop[1] + 0.5, R, 260); pwApp.stepWorld(1); if (!(lit = patchLit())) hottest = Math.max(hottest, PW.heatAt(world, crop[0], crop[1])); else break; }
      check(hottest < 260 && !!lit,
        `a field's crop catches in air under a plant's 250 degrees (${hottest.toFixed(0)} at the most as read after the heat pass, at ${crop}; ${lit ? `the patch's first alight at ${lit}` : 'none of its crops alight'})`);
    } else checks.push('INFO no field crop to light');
    await view('fire-room-tower', (A.body.left + A.body.right) / 2, A.body.top + sci(60), 3);
    // (a block on fire: every room of the six buildings nearest it lit at once, then engulfed - what
    // it costs to step the world and to draw the fire, against the same with none alight)
    pwApp.focus(Math.round((bx0 + bx1) / 2), Math.round(A.body.top + sci(60)), 2);
    for (let k = 0; k < 4; k += 1) await sleep(80);
    // (against the same with none alight - the scene's start: the tower this scene set burning put out and let settle first - burnt past
    // WEAKEN_AFTER by now, on the stage-1 world s3 it came down in the measuring window (health 0.31), and what was measured was its
    // collapse, pw-collapse's own bench, not a block's fire. What the scenes since left drifting about is counted with the block: the stricter)
    { const fA = RO.of(A); if (fA) for (let i = 0; i < fA.st.length; i += 1) fA.st[i] = 0; }
    const backBusy = () => { const g = world.backGrid; return !!g && ((g.particles && g.particles.count > 40) || (g.fragments && g.fragments.list && g.fragments.list.length > 0)); };
    for (let k = 0; k < 20 && (k < 3 || backBusy()); k += 1) pwApp.stepWorld(60);
    for (const b of block) { const g = RO.of(b); for (let i = 0; i < g.st.length; i += 1) RO.light(b, i); }
    pwApp.stepWorld(60 * 7);
    const after = measure();
    const dS = mean(after.s) - mean(before.s), dD = mean(after.d) - mean(before.d);
    // (the game's scale's budget - a burning block at ?scale=2; at scale 1, four times the cells to a
    // building and its smoke, the cost is told, not judged: scale 1 is the informational one)
    const costLine = `a block on fire (${block.length} buildings, ${HS.stats.roomsEngulfed} rooms engulfed) costs at most 1 ms a tick more to step (+${dS.toFixed(2)} ms) and 1 ms more to draw (+${dD.toFixed(2)} ms)`;
    if (K > 1) perf(dS <= 1 && dD <= 1, costLine, '1 ms step, 1 ms draw'); else checks.push(`INFO ${costLine} - scale 1, told only`);
    await view('fire-room-block', (bx0 + bx1) / 2, A.body.top + sci(60), 2);
  }
  for (const [s, step] of held) s.step = step;
  if (pwApp.setDevelopSpeed) pwApp.setDevelopSpeed(1);
}
pwApp.setPaused(false);
// 6. A burnt tree chars the ground under it (the user's 12-18, Checklist turn 274: the grass under a burnt
// tree stayed green): a tree on open ground, away from towns, water and the meadow, its crown set alight -
// once it has burnt, the ground's top under most of its crown is scorched black (FLAG.SCORCH).
{
  const clearOf = (x0, x1) => !layout.sites.some((s) => x1 > s.x0 - sci(200) && x0 < s.x1 + sci(200)) && !layout.lakes.some((l) => x1 > (l.left ?? l.x - l.half) - sci(100) && x0 < (l.right ?? l.x + l.half) + sci(100)) && Math.abs((x0 + x1) / 2 - fx) > sci(500);
  const tree = (world.flora || []).filter((t) => t.kind === 'tree' && !t.fallen && !t.felled && t.width >= sci(10) && clearOf(t.x, t.x + t.width)).sort((a, b) => b.width - a.width)[0];
  if (!tree) checks.push('INFO no standing tree on open ground to burn');
  else {
    const cols = [];
    for (let x = tree.x; x < tree.x + tree.width; x += 1) cols.push(x);
    const scorched = () => cols.filter((x) => { for (let y = world.groundTop[x] - 1; y <= world.groundTop[x] + 1; y += 1) if (PW.getFlags(world, x, y) & FLAG.SCORCH) return true; return false; }).length;
    const s0 = scorched();
    await view('fire-tree-before', tree.anchorX, tree.y + (tree.height >> 1), 5);
    for (let k = 0; k < 6; k += 1) { heat.heatDisc(tree.anchorX, tree.y + (tree.height >> 2), Math.max(sc(10), 4), 900); pwApp.stepWorld(30); }
    const inCrown = () => { let n = 0; for (const i of heat.burning.keys()) { const x = i % W; if (x >= tree.x - sci(20) && x < tree.x + tree.width + sci(20)) n += 1; } return n; };
    for (let s = 0; s < 90 && inCrown() > 0; s += 1) pwApp.stepWorld(60);
    const s1 = scorched();
    await view('fire-tree-after', tree.anchorX, tree.y + (tree.height >> 1), 5);
    // (what still burns round it put out - the later parts want the woods as they were)
    for (const i of [...heat.burning.keys()]) heat.extinguish(i, i % W, (i / W) | 0);
    check(s1 - s0 >= cols.length * 0.5, `a burnt tree chars the ground under its crown (${s0} -> ${s1} of its ${cols.length} columns scorched; tree at ${tree.anchorX})`);
  }
}

return { checks, shots: shots.length, fire: { at: fx, meadow: best.n }, stats: heat.stats, life: life.stats };
