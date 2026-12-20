// N115 (the user's, 2026-11-23) - the gameplay test, on the game page (mode=game&start=test&side=left&
// det=1): the sides' home towns are not built; each side places its own starting capital in its own
// third of the map - a capital whose main building is the core bunker - and the clock starts when both
// stand; later capitals from seeds have the capital building for their main; everything builds four
// times as fast; the left side's units and military buildings face right, the right side's left.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, eng = world.capitalGrowth;
const canvas = document.getElementById('world-canvas');
const ptr = (type, wx, wy, opts = {}) => {
  const p = pwApp.toClient(wx, wy);
  canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: p.x, clientY: p.y, pointerId: 1, ...opts }));
};
const clickAt = (wx, wy) => { ptr('pointermove', wx, wy, { buttons: 0 }); ptr('pointerdown', wx, wy, { button: 0, buttons: 1 }); ptr('pointerup', wx, wy, { button: 0, buttons: 0 }); };
const view = async (name, x, y, z) => { pwApp.focus(x, y, z); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name)); };
const secs = (s) => { for (let k = 0; k < s; k += 1) pwApp.stepWorld(60); };
// (the rescale: today's cells over k, whole cells)
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));

// 1. The test's world: no home towns, the match waiting for its capitals, building four times as fast.
const homes = (world.settlements || []).filter((s) => s.side === 'left' || s.side === 'right');
check(m.test && homes.length === 0 && (world.settlements || []).length > 0, `no home towns are built, the neutral towns are (${homes.length} home, ${(world.settlements || []).length} neutral)`);
// (the user's 12-17 order 6: every side's capital BUNKER is set down BY ITSELF, the person's too, at the
// BACK of its land - toward its map edge; no click. The preview and the click of N120 went with it.)
check(m.phase === 'placing' && world.buildSpeed === 4, `the match opens placing the capitals, building at x${world.buildSpeed}`);
const hmBefore = G.purse(m, 'left').hm, smBefore = G.purse(m, 'left').sm;
secs(1);
const start = eng.cities.find((c) => c.faction === 'left' && c.start) || null;
const ai = eng.cities.find((c) => c.faction === 'right' && c.start);
const [a, b] = G.thirdOf(world, 'left'), [ra, rb] = G.thirdOf(world, 'right');
check(!!start && m.sides.left.placed && start.x >= a && start.x <= b, `the person's starting capital is set down by itself in its own third (${start ? `at ${start.x}, third ${a}..${b}` : 'none'})`);
check(!!ai && m.sides.right.placed && ai.x >= ra && ai.x <= rb, `so is the computer's (${ai ? `at ${ai.x}, third ${ra}..${rb}` : 'none'})`);
const siteOf = (side) => ((world.layout && world.layout.sites) || []).find((q) => q.side === side);
const backHalf = (c, side) => { const st = siteOf(side); if (!st || !c) return false; const mid = (st.x0 + st.x1) / 2; return side === 'left' ? c.x <= mid : c.x >= mid; };
check(backHalf(start, 'left') && backHalf(ai, 'right'), `each stands in the back half of its home site, toward its map edge (left ${start ? start.x : '-'}, right ${ai ? ai.x : '-'})`);
if (!start) return { checks, shots };
check(G.purse(m, 'left').hm >= hmBefore && G.purse(m, 'left').sm >= smBefore, `the first seed is free (HM ${hmBefore} -> ${G.purse(m, 'left').hm})`);
const mainB = world.buildings[start.main.owner - 1] || world.buildings.find((q) => q && q.id === start.main.owner);
const bunker = start.main.type === 'core' && (start.main.placed ? true : false);
check(bunker, `its main building is the core bunker (main ${start.main.type}${mainB && mainB.canvas ? `, canvas ${mainB.canvas.meta.type}` : ''})`);
check(!G.placeStart(m, 'left', Math.round(world.width / 2)).ok, `no second starting capital (${G.placeStart(m, 'left', Math.round(world.width / 2)).note})`);
secs(1);
check(m.phase === 'play' && m.clock > 0, `both capitals placed, the match is on (clock ${m.clock.toFixed(1)})`);

// 3. Four times as fast: the city's actions and its works' clock in a minute.
const acts0 = start.actions, t0 = PW.tunnels.state(world).time, c0 = m.clock;
secs(30);
const acts = start.actions - acts0, dT = PW.tunnels.state(world).time - t0, dc = m.clock - c0;
check(acts >= 20 && Math.abs(dT / dc - 4) < 0.3, `everything builds four times as fast: ${acts} growth actions in ${dc.toFixed(0)} s (about ${Math.round(dc / 3.2)} at x1), the workings' clock at x${(dT / dc).toFixed(2)}`);
secs(60);
// (the crews raise the bunker from its orb, as they raise any building from its cores)
const mb = world.buildings[start.main.owner - 1];
check(!!mb && (mb.health ?? 1) > 0.9, `the core bunker is built (health ${mb ? (mb.health ?? 1).toFixed(2) : '-'}${mb && mb.underConstruction ? ', still a site' : ''})`);
const rings = start.rings.left.length + start.rings.right.length;
check(rings >= 2, `the starting capital grows its rings round the bunker (${rings} lots)`);
// (N120: its farms grow from it too)
for (let s = 0; s < 40 && !eng.cities.some((c) => c.kind === 'farm' && c.fromStart === start.id); s += 1) secs(1);
const farm = eng.cities.find((c) => c.kind === 'farm' && c.fromStart === start.id);
check(!!farm && farm.faction === 'left', `a farm takes root beside it, of its own (${farm ? `farm ${farm.id} at ${farm.x}` : 'none yet'})`);
// (N120: its growth replaces the trees in its way - none left standing in a lot it built)
// (N120 refined, 2026-11-28, WGM's ruling - the rule's word is "stands": a standing tree's wood
// anywhere in the lot fails; a tree the growth felled, lying as a log (its record fallen), fails
// only inside the building proper - through a wall, on a room's floor - and lying on the works or
// the apron beside it is ground clutter, not a tree left standing)
const recAt = (x, y, fallen) => (world.flora || []).some((r) => !!r.fallen === fallen && x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
let trees = 0, logs = 0;
for (const lot of [start.main, ...start.rings.left, ...start.rings.right]) {
  const p = lot && lot.placed;
  if (!p) continue;
  const rec = lot.owner ? world.buildings[lot.owner - 1] || world.buildings.find((q) => q && q.id === lot.owner) : null;
  for (let y = p.y0; y <= p.y1; y += sci(2)) for (let x = p.x0; x <= p.x1; x += sci(2)) {
    // (a tree's or a bush's wood - the grass's little tufts that come back over bare ground are not trees)
    const fl = PW.getFlags(world, x, y);
    if (!((fl & PW.FLAG.FLORA) && (fl & PW.FLAG.WOOD) && PW.getLayer(world, 'deco', x, y))) continue;
    const inBody = !!rec && !!rec.body && x >= rec.body.left && x <= rec.body.right && y < rec.ground;
    if (recAt(x, y, false) || !recAt(x, y, true) || inBody) trees += 1; else logs += 1;
  }
}
check(trees === 0, `no tree stands inside a lot it built (${trees} plant cells showing${logs ? `; ${logs} of a felled log lying on its works, outside the building` : ''})`);
await view('n115-starting-capital', start.x, world.groundTop[start.x] - sci(120), 2);
// N129 (the user's clarification): the starting base has its tunnel from the start of the game - a
// shaft growing straight down from the centre bottom of its core bunker, at level 1.
for (let s = 0; s < 60 && !PW.RETIRED && !(start.shaft && start.shaft.y - start.shaft.top > sci(60)); s += 1) secs(1);
const ss = start.shaft, bunkerRec = world.buildings[start.main.owner - 1];
const bk = bunkerRec && bunkerRec.cores && (bunkerRec.cores.find((k) => k.vault) || bunkerRec.cores[0]);
const bcx = bk && Math.round(bk.vault ? (bk.vault.x0 + bk.vault.x1) / 2 : bk.x);
// (retired past the flip, the user's pick a: the labyrinth replaces it)
if (PW.RETIRED) check(!ss, `retired: the starting base digs no tunnel (${ss ? 'one' : 'none'})`);
else check(!!ss && start.level === 1 && Math.abs(ss.x - bcx) <= 1 && PW.getOwner(world, ss.x, ss.top - 1) === start.main.owner && ss.y - ss.top > sci(60),
  `the starting base's tunnel grows from the centre bottom of its core bunker from the start (level ${start.level}, ${ss ? `x ${ss.x} under the core at ${bcx}, ${ss.y - ss.top} rows down by ${m.clock.toFixed(0)} s` : 'no tunnel'})`);
if (ss) await view('n129-start-tunnel', ss.x, (ss.top + ss.y) / 2, 3);

// 4. A later capital from a seed has the capital building for its main.
world.stock.left.hm = 4000; world.stock.left.sm = 600;
const dir = m.sides.left.dir;
let later = null;
for (let k = 0; k < 10 && !later; k += 1) {
  const x = Math.round(start.edge.right + sci(400) + k * sci(140));
  const r = G.seed(m, 'left', 'capital', x);
  if (r.ok) later = r.city;
}
if (later) check(later.main.type === 'population' && !later.start, `a later capital's main is the capital building (${later.main.type})`);
else info('no ground for a later capital in sight');

// 5. The left side's military faces right, the right side's left - wherever it stands.
const notes = { left: [], right: [] };
const milFor = (side, from) => {
  // (out past its capital towards the enemy first, then back the other way past it)
  const cap = side === 'left' ? (later || start) : ai;
  const away = [side === 'left' ? 1 : -1, side === 'left' ? -1 : 1];
  for (const d of away) for (let k = 0; k < 26; k += 1) {
    const edge = d > 0 ? Math.max(cap.edge.right, cap.capEdge.right) : Math.min(cap.edge.left, cap.capEdge.left);
    const x = Math.round((d === away[0] ? from : edge) + d * sci(260 + k * 110));
    const r = G.seed(m, side, 'military', x);
    // (a FRESH MILITARY base on the land - not a gen outpost adopted, and NOT an existing
    // CAPITAL: a seed over open water or too-steep ground has G.seed hand back the nearest
    // standing city, which can be the start capital (PS's bisect: with the physics-butterfly
    // extent the walk reached water at 3599 / steep at 3654 and adopted capital city 1 at
    // 4330) - and a capital is no military base, so the deploy rightly says 'needs a level 1
    // base'. Require kind military, non-outpost; the deploy below reads a base with a gate.)
    if (r.ok && r.city && r.city.kind === 'military' && !(r.city.main && r.city.main.variant === 'outpost')) return r.city;
    if (notes[side].length < 8) notes[side].push(`${x}: ${r.ok ? `adopted ${r.city && r.city.kind}` : r.note}`);
  }
  return null;
};
world.stock.right.hm = 4000; world.stock.right.sm = 600;
const lm = milFor('left', later ? later.edge.right : start.edge.right), rm = milFor('right', ai.edge.left);
// (its main grows at the match's pace - N122's two minutes for a military seed, four times as fast
// here: given up to a minute to stand)
secs(20);
// (the deploy below reads the SEEDED city's own main, not a gen outpost or its mountain
// garrison: a perched building - past the retirement - waits on the tunnels for its way out
// ('no path down from the mountain', rightly), and bases()[0] handed the outpost back first
// on the re-rolled world, then the variant filter picked its bunker)
const deployable = () => {
  const rec = lm && lm.main && lm.main.owner ? world.buildings[lm.main.owner - 1] : null;
  return rec && !rec.underConstruction && (rec.health === undefined || rec.health >= 1) ? rec : null;
};
for (let s = 0; s < 40 && lm && !deployable(); s += 1) secs(1);
const facings = (side) => world.buildings.filter((q) => q && q.type === 'military' && (q.faction ?? q.side) === side && q.canvas)
  .map((q) => q.canvas.meta.facing);
const lf = facings('left'), rf = facings('right');
info(`military seeds: left ${lm ? lm.id : `- (${notes.left.slice(0, 4).join('; ')})`}, right ${rm ? rm.id : `- (${notes.right.slice(0, 4).join('; ')})`}`);
check(lf.length > 0 && lf.every((f) => f === 1), `the left side's military buildings face right (${lf.join(' ') || 'none'})`);
// (the side bunkers off, 12-19: the test's right side may have no military building yet at this look - none is no fault)
check(rf.every((f) => f === -1), `the right side's military buildings face left (${rf.join(' ') || 'none yet'})`);
if (lm) {
  const b0 = deployable() || G.bases(m, 'left')[0];
  if (!b0) info(`no standing left base: ${world.buildings.filter((q) => q && q.type === 'military' && (q.faction ?? q.side) === 'left').map((q) => `#${q.id} health ${(q.health ?? 1).toFixed(2)}${q.underConstruction ? ' site' : ''}${q.coresOpen ? ' cores open' : ''}${q.dismantled ? ' gone' : ''}${q.canvas && q.canvas.meta && q.canvas.meta.post ? ' post' : ''}`).join(', ') || 'none'}; city ${lm.id} level ${lm.level}, notes ${(lm.notes || []).slice(-3).map((q) => q.text || q).join(' | ')}`);
  const d = b0 ? G.deploy(m, 'left', 'trooper', b0) : { ok: false, note: 'no base' };
  check(d.ok && d.unit.facing === 1, `a unit of the left side faces right (${d.ok ? d.unit.facing : d.note})`);
  // N4 (the user's design doc): a hurt man by his side's base is patched up; one far from any of his
  // side's buildings - out on the centre's barrier - is not.
  if (d.ok) {
    const man = d.unit, mid = Math.round(world.width / 2);
    const lone = PW.troops.create(world, { x: mid + 0.5, side: 'left', facing: 1 });
    man.hp = 40; lone.hp = 40;
    secs(2);
    check(!man.dead && man.hp >= 48, `a hurt man by his side's base is patched up (40 -> ${Math.round(man.hp)} in 2 s)`);
    check(lone.dead || lone.hp <= 40, `a hurt man far from his side's buildings is not (40 -> ${Math.round(lone.hp)})`);
    lone.dead = true;
  }
  if (lm.main && lm.main.placed) await view('n115-left-base-faces-right', lm.x, world.groundTop[lm.x] - sci(80), 3);
  // N89 (the user's): the base spreads over smaller buildings round its main - a watchtower, a
  // barracks, a bunker - and fences and T-walls across the ways in, that stop men and not hulls
  // (a base of its own on open ground towards the map's end: the one above stands hemmed in by the
  // later capital's lots)
  let bm = null;
  const why2 = [];
  // (at the rescale the map is a quarter shorter in metres than its towns: the left third is all
  // town, so the search runs on to the open land before the centre's mountain)
  const reachOut = K > 1 ? 0.47 : 1 / 3, tries = K > 1 ? 40 : 10;
  for (const dir2 of [-1, 1]) for (let k = 0; k < tries && !bm; k += 1) {
    const edge = dir2 < 0 ? Math.min(start.edge.left, start.capEdge.left) : Math.max(start.edge.right, start.capEdge.right, later ? later.edge.right : 0);
    const x = Math.round(edge + dir2 * sci(260 + k * 140));
    // (and, at the rescale, clear of the towns either side - room for its posts)
    const hemmed = K > 1 && (world.capitalGrowth.cities.some((c) => x > c.edge.left - sci(400) && x < c.edge.right + sci(400))
      || (pwApp.layout.lakes || []).some((l) => l.left !== undefined && x > l.left - sci(500) && x < l.right + sci(500)));
    let r = hemmed ? { ok: false, note: 'among the towns' } : x > sci(200) && x < world.width * reachOut ? G.seed(m, 'left', 'military', x) : { ok: false, note: 'off its third' };
    // (at k=2 the towns fill the left third right up to the edge of the side's sight - the open land
    // past it is in the fog: the base is dropped there straight into the growth, the seeding rules
    // being pw-game's to test, the base's spread this one's)
    if (K > 1 && !r.ok && /vision/.test(r.note || '')) { const d = eng.drop(x, 'military', world.styles.left, 'left'); if (d && d.city) r = { ok: true, city: d.city }; }
    if (r.ok) bm = r.city; else if (why2.length < 6) why2.push(`${x}: ${r.note}`);
  }
  if (!bm) info(`no open ground for a base of its own (${why2.join('; ')})`);
  const base2 = bm || lm;
  // (its own tower - a split base's 'mast', the user's 2026-12-02 - stands apart but is no post)
  const postsOf = () => [...base2.rings.left, ...base2.rings.right].filter((l) => l.variant !== 'mast');
  for (let s = 0; s < 90 && postsOf().length < 2; s += 1) secs(1);
  const posts = postsOf().map((l) => l.variant);
  if (!posts.length) info(`the base: level ${base2.level}, ${base2.actions} actions, blocked ${JSON.stringify(base2.blocked)}, edges ${Math.round(base2.edge.left)}..${Math.round(base2.edge.right)}, last notes ${(base2.notes || []).slice(-3).map((n) => n.text || n).join(' | ')}`);
  check(posts.length >= 1 && posts.every((v) => ['watchtower', 'barracks', 'bunker'].includes(v)), `the base grows smaller buildings round its main (${posts.join(', ') || 'none yet'})`);
  const fences = Object.values(base2.fences || {}).filter(Boolean);
  const H = fences.length ? fences[0].cells.filter((c) => c[0] === fences[0].x).length : 0;
  check(fences.length >= 1 && H > sci(9) && H < sci(15), `fences and T-walls stand across its ways in, ${H} high - over a man's step, under a hull's (${fences.map((f) => `${f.wall ? 'T-wall' : 'fence'} at ${f.x}`).join(', ') || 'none'})`);
  const mainRec = world.buildings[base2.main.owner - 1];
  check(!!mainRec && (mainRec.gates || []).some((g) => g.fence), 'they are the base\'s own gate piers - its men pass them, another side\'s are stopped');
  await view('n89-spread-base', base2.x, world.groundTop[base2.x] - sci(100), 2);
}
return { checks, shots };
