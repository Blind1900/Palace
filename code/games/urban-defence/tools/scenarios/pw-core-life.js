// A core's white energy is the world's own Game of Life (D15; run with --page=pixel-world.html
// --params=det=1&seed=N): pw-life's Life - its rule B3/S23, its physics, its look - living on the
// core's disc, sparked from its heart, most at the poles; it keeps alive at rest, smothers where
// rubble fills its disc, dies in a dead core, and is blown and shaken by a blast. The world held
// still; the cores and the Life stepped by hand as the app steps them.
const { world, cores, life } = pwApp;
const { M } = PW;
const CL = PW.coreLife;
// (the game's scale - pw-core's PW.SCALE: lengths in cells are today's over k, sc a float, sci whole
// cells never under 1; a count of cells over an area over k^2. k = 1 as before. The disc goes with
// the core's body - PW.coreLife's IN, OUT)
const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
pwApp.setPaused(true);
const W = world.width;
// (past k = 1 a core's Life lives on a grid of its own at today's grain - pw-life's coreFine, dx and dy
// in its own cells from its centre - so its patterns and the disc's offsets are today's there; at k = 1
// that grid is the world's)
const F = life.coreFine;
const at = F ? (core, dx, dy) => F.at(core, dx, dy) : (core, dx, dy) => life.at(Math.round(core.x) + dx, Math.round(core.y) + dy);
const cells = (core) => { const out = []; for (let dy = -11; dy <= 11; dy += 1) for (let dx = -11; dx <= 11; dx += 1) if (at(core, dx, dy)) out.push(`${dx},${dy}`); return out.sort().join(' '); };
const tickWith = (n, ...list) => { for (let t = 0; t < n; t += 1) { for (const c of list) CL.step(world, c, c.vigor ?? 1); life.step(); } };
// (a core of the test's own in the open air: a disc of sky over the wilds)
const zone = pwApp.layout.wilds[0];
const fx = Math.round((zone.x0 + zone.x1) / 2), fy = world.groundTop[fx] - sci(60);
const sky = () => { for (let y = fy - sci(14); y <= fy + sci(14); y += 1) for (let x = fx - sci(14); x <= fx + sci(14); x += 1) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setLayer(world, 'deco', x, y, 0); } life.clear(fx - sci(14), fy - sci(14), fx + sci(14), fy + sci(14)); };
sky();

// 1. The rule is the world's Life's own: a blinker blinks, a block stands - and a blinker at the
// rim dies there, never born past it.
{
  const fake = { x: fx, y: fy };
  CL.step(world, fake, 1);
  const put = F ? (dx, dy) => F.put(fake, dx, dy) : (dx, dy) => life.put(fx + dx, fy + dy, life.WHITE);
  const gen = () => (F ? F.generation(fake) : life.generation());
  [[5, -1], [5, 0], [5, 1]].forEach(([dx, dy]) => put(dx, dy));
  [[-6, -1], [-5, -1], [-6, 0], [-5, 0]].forEach(([dx, dy]) => put(dx, dy));
  [[-1, -8], [0, -8], [1, -8]].forEach(([dx, dy]) => put(dx, dy));
  const white = F ? at(fake, 5, 0) === 1 : (at(fake, 5, 0) & 3) === life.WHITE;
  gen();
  const one = cells(fake);
  gen();
  const two = cells(fake);
  check(white && one === '-5,-1 -5,0 -6,-1 -6,0 0,-7 0,-8 4,0 5,0 6,0' && two === '-5,-1 -5,0 -6,-1 -6,0 5,-1 5,0 5,1',
    `the core's energy is the world's Life itself (pw-life's generation, its white cells): on the ring a blinker blinks and a block stands (${one} | ${two}); the blinker at the rim is never born past it and dies there`);
  life.clear(fx - sci(14), fy - sci(14), fx + sci(14), fy + sci(14));
}

// 2. While its building is being built or mended it keeps alive, sparked from the heart, most at
// the poles; once the building stands done, the flicker goes (N143, the user's).
const live = [];
for (const b of world.buildings || []) for (const c of b.cores || []) if (!c.standing && !c.dead) live.push(c);
for (const s of world.seedCores || []) if (!s.building && !s.dead) live.push(s);
const core = live[0];
const home = (world.buildings || []).find((b) => (b.cores || []).includes(core));
const was = home && { growing: home.growing, grewAt: home.grewAt, site: home.site, siteWanted: home.siteWanted };
// (its building being mended - and the next few cores' too, the poles read over them all: one core's
// sparks run lucky or not - over seed 7's fifty at ?scale=2 the poles' share of the births ran 1.01 to
// 4.7 of the equator's, its median 2.45, the first core (a barn's) 1.10)
const sample = live.slice(0, 8), homes = sample.map((c) => (world.buildings || []).find((b) => (b.cores || []).includes(c)));
const wasAll = homes.map((h) => h && { growing: h.growing, grewAt: h.grewAt, site: h.site, siteWanted: h.siteWanted });
for (const h of homes) if (h) h.growing = true;
{
  let gens = 0, alive = 0, g0 = life.stats.generations || 0;
  const polar = sample.map(() => 0), equator = sample.map(() => 0), prev = sample.map(() => new Set());
  for (let t = 0; t < 60 * 12; t += 1) {
    cores.step(); life.step();
    if ((life.stats.generations || 0) === g0) continue;
    g0 = life.stats.generations;
    gens += 1;
    sample.forEach((c, q) => {
      const now = new Set();
      for (let dy = -9; dy <= 9; dy += 1) for (let dx = -9; dx <= 9; dx += 1) if (at(c, dx, dy)) now.add(dy * 64 + dx);
      if (q === 0 && now.size) alive += 1;
      for (const k of now) if (!prev[q].has(k)) { const dy = Math.round(k / 64), dx = k - dy * 64; if (Math.abs(dy) > Math.abs(dx)) polar[q] += 1; else equator[q] += 1; }
      prev[q] = now;
    });
  }
  // (the others' buildings as they were: the first's goes on to its flicker going, below)
  homes.forEach((h, q) => { if (h && h !== home) Object.assign(h, wasAll[q]); });
  // (most at the poles: a fifth more there at least, over the cores read; the births on each one's own
  // grid, today's grain)
  const P = polar.reduce((a, b) => a + b, 0), E = equator.reduce((a, b) => a + b, 0);
  check(core && gens >= 85 && alive >= gens * 0.85 && P > E * 1.2 && polar[0] + equator[0] > gens * 2,
    `while its building is being mended a core's Life keeps going in its own body, stepped by the cores as the game steps them - ${gens} generations in 12 s, alive in ${alive} of them, ${polar[0] + equator[0]} births - sparked from its heart, most at the poles (over ${sample.length} cores being mended ${P} births polar, ${E} round their equators; the first ${polar[0]} and ${equator[0]})`);
  // (its building done: the flicker goes)
  if (home) { home.growing = false; home.grewAt = -1e9; home.site = false; home.siteWanted = false; }
  const pop0 = life.coreCells(core);
  let gone = -1, back = 0;
  for (let t = 0; t < 60 * 2 && gone < 0; t += 1) { cores.step(); life.step(); if (life.coreCells(core) === 0) gone = t; }
  for (let t = 0; t < 60 * 3; t += 1) { cores.step(); life.step(); back = Math.max(back, life.coreCells(core)); }
  check(!home || (pop0 > 0 && gone >= 0 && back === 0),
    `once its building stands done the flicker goes (${pop0} live cells on its disc, none ${gone >= 0 ? `${(gone / 60).toFixed(2)} s` : 'never'} after; ${back} come back in 3 s)`);
  if (home) Object.assign(home, was);
}

// 3. Rubble filling its disc smothers it there; 4. a dead core's Life dies.
{
  sky();
  const fake = { x: fx, y: fy, vigor: 1 };
  for (let y = fy - sci(12); y <= fy + sci(12); y += 1) for (let x = fx - sci(12); x < fx; x += 1) PW.set(world, x, y, M.SAND, { quiet: true });
  tickWith(60 * 4, fake);
  let left = 0, right = 0;
  // (under the sand: its cells whose world cell is left of the core's - past k = 1, left of the middle
  // of the core's own world cell)
  const under = F ? -(K >> 1) : 0;
  for (let dy = -9; dy <= 9; dy += 1) for (let dx = -9; dx <= 9; dx += 1) if (at(fake, dx, dy)) { if (dx < under) left += 1; else right += 1; }
  for (let y = fy - sci(12); y <= fy + sci(12); y += 1) for (let x = fx - sci(12); x < fx; x += 1) PW.set(world, x, y, M.AIR, { quiet: true });
  const before = life.coreCells(fake);
  fake.vigor = 0;
  tickWith(20, fake);
  const after = life.coreCells(fake);
  check(left === 0 && right > 0 && after === 0,
    `rubble filling half a core's disc smothers its Life there (${left} live cells under the sand, ${right} in the open half); a dead core's disc is no home - its Life dies (${before} -> ${after} live cells by the next generation)`);
}

// 5. A blast blows its cells away and shakes it: PW.explode tells the core Life.
{
  sky();
  const fake = { x: fx, y: fy, vigor: 1 };
  tickWith(60 * 2, fake);
  let told = 0;
  const blast0 = CL.blast;
  CL.blast = (...a) => { told += 1; return blast0(...a); };
  // (a block on the side it will strike)
  [[6, 0], [7, 0], [6, 1], [7, 1]].forEach(([dx, dy]) => (F ? F.put(fake, dx, dy) : life.put(fx + sci(dx), fy + Math.round(sc(dy)), life.WHITE)));
  const pop0 = life.coreCells(fake);
  const side = () => { let n = 0; for (let dy = -9; dy <= 9; dy += 1) for (let dx = 5; dx <= 9; dx += 1) if (at(fake, dx, dy)) n += 1; return n; };
  const near0 = side();
  pwApp.explode(fx + sci(12), fy, sc(5), 0.9);
  CL.blast = blast0;
  const near = side();
  const e = life.coreEntry(fake), shock = e ? e.shock : 0, gen0 = life.stats.generations || 0;
  const pop1 = life.coreCells(fake);
  let t = 0;
  while ((life.stats.generations || 0) === gen0 && t < 20) { tickWith(1, fake); t += 1; }
  check(told === 1 && near0 >= 4 && near === 0 && shock > 0.3 && e.stirred > 0,
    `a blast blows a core's Life away as it blows any (${pop0} live cells before, ${pop1} after: ${near0} -> ${near} on the side it struck) and shakes it - struck at ${shock.toFixed(2)}, a burst of sparks thrown in (${life.coreCells(fake)} live the next generation), stirred for a while (${e && e.stirred} generations)`);
  sky();
}

// 6. Its look is the LIFE tool's: the white cells drawn by the world's Life, its white.
{
  const fake = { x: fx, y: fy, vigor: 1 };
  tickWith(60, fake);
  let lx = 0, ly = 0;
  // (its cell's place in the world: past k = 1, its own cell's - a k-th of a world cell, drawn so)
  const [cfx, cfy] = F ? F.centre(fake) : [0, 0], inset = F ? Math.max(0, Math.round(8 / K) >> 1) : 3;
  for (let dy = -9; dy <= 9 && !lx; dy += 1) for (let dx = -9; dx <= 9; dx += 1) if (at(fake, dx, dy)) { lx = F ? (cfx + dx) / K : fx + dx; ly = F ? (cfy + dy) / K : fy + dy; break; }
  const cv = document.createElement('canvas'); cv.width = 200; cv.height = 200;
  const r = { ctx: cv.getContext('2d'), camera: { x: fx - sci(12), y: fy - sci(12), zoom: 8 }, view: { width: 200, height: 200 } };
  life.draw(r);
  CL.draw(r, fake);
  const px = r.ctx.getImageData(Math.round((lx - r.camera.x) * 8) + inset, Math.round((ly - r.camera.y) * 8) + inset, 1, 1).data;
  const ref = document.createElement('canvas').getContext('2d');
  // (and a cell the LIFE tool paints in the open sky by it, out of the core's reach - not before a
  // backdrop, where the world's white has no room)
  let tx = 0, ty = 0;
  for (const [dx, dy] of [[-13, 13], [13, 13], [-13, -13], [13, -13], [0, -13], [0, 13]].map(([a, c]) => [Math.round(sc(a)), Math.round(sc(c))])) { life.put(fx + dx, fy + dy, life.WHITE); if (life.at(fx + dx, fy + dy)) { tx = fx + dx; ty = fy + dy; break; } }
  const r2 = { ctx: ref, camera: { x: tx - 1, y: ty - 1, zoom: 8 }, view: { width: 24, height: 24 } };
  life.draw(r2);
  const tool = ref.getImageData(11, 11, 1, 1).data;
  check(lx && tx && px[0] === tool[0] && px[1] === tool[1] && px[2] === tool[2] && px[3] === 255,
    `a core's live cell looks as the LIFE tool's white looks, drawn by the world's Life (rgb ${px[0]},${px[1]},${px[2]} on the core, ${tool[0]},${tool[1]},${tool[2]} painted by the tool)`);
  life.clear(fx - sci(40), fy - sci(14), fx + sci(14), fy + sci(14));
}

// 7. What it costs: a core's tick, and the sparks of every core a generation.
{
  const best = (n, each, work) => { let min = Infinity; for (let b = 0; b < n; b += 1) { const t0 = performance.now(); for (let k = 0; k < each; k += 1) work(); min = Math.min(min, (performance.now() - t0) / each); } return min; };
  for (const c of live) CL.step(world, c, 1);
  const stepMs = best(5, 400, () => CL.step(world, core, 1));
  const sparkMs = best(5, 20, () => life.coreSparks());
  check(stepMs < 0.01 && sparkMs < 0.5, `a core's Life costs little: ${(stepMs * 1000).toFixed(1)} us a core a tick, ${sparkMs.toFixed(3)} ms a generation to spark all ${life.cores} cores`);
}

// (a look: the world running, the cores' Life in the world's Life)
{
  pwApp.setPaused(false);
  pwApp.focus(core.x, core.y, 9);
  for (let t = 0; t < 12; t += 1) await sleep(100);
  shots.push(await shot('core-life'));
}
pwApp.setPaused(false);
return { checks, shots: shots.length };
