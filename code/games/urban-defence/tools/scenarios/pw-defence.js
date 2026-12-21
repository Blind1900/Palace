// Salvos and interceptors (N90; run with --page=pixel-world.html --params=det=1&seed=N): a rocket
// launcher's salvo comes down on the high arc where it was aimed; an Iron Dome battery by a town
// destroys the rockets of a salvo coming down on its side's buildings, and lets one coming down on
// open ground fall; a Patriot battery brings down a jet of the other side. The world runs.
const { world, layout } = pwApp;
const { M } = PW;
// (the game's scale - PW.SCALE: lengths in cells are today's over k; k = 1 as before)
const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 6; t += 1) await sleep(80); shots.push(await shot(name)); };
const load = (src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = () => reject(new Error(`${src} did not load`)); document.head.appendChild(s); });
for (const [name, src] of [['troops', 'pw-troops'], ['jets', 'pw-jets'], ['defence', 'pw-defence']]) if (!PW[name]) await load(`scripts/pw/${src}.js`);
pwApp.setPaused(true);
// (the defences' own rules, not the 12-19 respawn hold: on s11 a core the scenes before laid open stood held out
// over the town, and the Dome scene's lobbed shell came down on it at 2632,534 before the Dome ever fired - WGM)
PW.RESPAWN_DELAY = false;
const D = PW.defence, S = PW.shots;
const fresh = () => { world.defence = []; world.jets = []; world.tanks = []; world.troops = []; };
const steps = (secs, each) => { for (let k = 0; k < Math.round(secs * 60); k += 1) { pwApp.stepWorld(1); if (each) each(k); } };
// (a battery set down at the first of the places xs where the way up over its tubes is open - not
// under a roof, beside a tower or a mast)
const placeClear = (spec, xs) => {
  for (const x of xs) {
    const u = D.create(world, { ...spec, x });
    if (D.skyClear(world, u, 1) || D.skyClear(world, u, -1)) return u;
    world.defence.splice(world.defence.indexOf(u), 1);
  }
  return null;
};
const along = (x0, step, n) => Array.from({ length: n }, (_, k) => x0 + step * k);
// (a launcher in the open at the game's scale: the trees standing over it, within r, cleared - a
// rocket fired through a tree's crown may burst in it, the user's 2026-12-02 rule, and the smaller
// world sets some of these launchers down in a wood. Today's courses, k = 1, are left as they were)
const clearTrees = (x, r = sc(120), always = false) => {
  if (K === 1 && !always) return;
  for (const p of world.flora || []) {
    if (p.kind !== 'tree' || p.felled || p.x >= x + r || p.x + p.width <= x - r) continue;
    for (let y = p.y; y < p.y + p.height; y += 1) for (let xx = p.x; xx < p.x + p.width; xx += 1) {
      if (!(PW.getFlags(world, xx, y) & PW.FLAG.FLORA)) continue;
      PW.setLayer(world, 'deco', xx, y, 0);
      PW.setFlag(world, xx, y, PW.FLAG.FLORA | PW.FLAG.WOOD | PW.FLAG.CHARRED, false);
    }
    p.felled = true;
    world.floraIndex = null;
  }
  // (and left clear: the trees taken out of the world's list, and no place of a lost plant there - else the
  // ground grows them back, in sight now, trees growing in as buildings do (WGM's 9672da5, the user's 12-18):
  // on s11 a crown regrown over the Dome's spot held its fire, and the no-HM Dome never tried at all)
  world.flora = (world.flora || []).filter((p) => !(p.kind === 'tree' && p.felled && p.x < x + r && p.x + p.width > x - r));
  if (world.floraLost) world.floraLost = world.floraLost.filter((l) => l.x < x - r || l.x > x + r);
  world.floraIndex = null;
};

// 1 and 2. A town of one side with a Dome battery beside it; a launcher of the other side 2400 cells
// off. Its first salvo, at the town, goes up on the high arc - and coming down the battery destroys
// its rockets; its second, at open ground between them, the battery lets fall - and it comes down
// where it was aimed.
{
  const sideOf = (b) => b.faction || b.side;
  const town = (world.buildings || []).find((b) => b && b.body && sideOf(b) && b.ground && !b.ruined && b.type === 'population');
  if (!town) check(false, 'a town to defend');
  else {
    fresh();
    const side = sideOf(town), mid = Math.round((town.body.left + town.body.right) / 2);
    // (the launcher 3000 off, the way there is more world)
    const dir = mid < world.width / 2 ? 1 : -1, lx = mid + dir * sci(3000);
    const L = D.create(world, { type: 'launcher', x: lx, side: 'raiders', facing: -dir, style: 'gothic' });
    clearTrees(L.x);
    let B = placeClear({ type: 'dome', side, facing: dir }, along(mid - dir * sci(160), -dir * sci(40), 40));
    // (the salvo's rockets: where each came down, those not destroyed)
    const live = new Set();
    const follow = (fell) => {
      for (const s of world.shots || []) if (s.kind === 'rocket') live.add(s);
      for (const s of live) if (s.done) { live.delete(s); if (!s.intercepted) fell.push(s.x); }
    };
    L.aim = { x: mid, y: town.ground };
    const i0 = S.stats.intercepted || 0, launched0 = D.stats.launched, onTown = [];
    D.fire(world, L);
    let apex = Infinity, k = 0, seen = false;
    for (; k < 16 * 60; k += 1) {
      pwApp.stepWorld(1);
      for (const s of world.shots || []) if (s.kind === 'rocket') apex = Math.min(apex, s.y);
      follow(onTown);
      if (!seen && (S.stats.intercepted || 0) > i0 + 2) { seen = true; await view('dome-intercepting', mid, town.ground - sc(700), 1); }
    }
    const killed = (S.stats.intercepted || 0) - i0, fired = D.stats.launched - launched0;
    // (a Dome set down again if the rockets that got through brought it down - it, or the roof it
    // stood on)
    if (B.dead) B = placeClear({ type: 'dome', side, facing: dir }, along(mid - dir * sci(160), -dir * sci(40), 40));
    // (the second salvo: at open ground between the two - nothing of the town's for 300 cells round
    // it - beyond the launcher's least reach, 1300 cells; or else beyond the launcher)
    const clear = (x) => { for (let d = -sci(300); d <= sci(300); d += sci(50)) if (D.ownGround(world, side, x + d)) return false; return true; };
    let open = lx - dir * sci(1300);
    while (!clear(open) && Math.abs(open - mid) > sc(300)) open -= dir * sci(80);
    if (!clear(open)) open = lx + dir * sci(1400);
    L.aim = { x: open, y: world.groundTop[open] };
    L.ammo = 12; B.ammo = D.TYPES.dome.ammo;
    const ignored0 = D.stats.ignored, launched1 = D.stats.launched, fell = [];
    D.fire(world, L);
    steps(14, () => follow(fell));
    await view('salvo-on-open-ground', open, world.groundTop[open] - sc(60), 3);
    const ignored = D.stats.ignored - ignored0, firedOpen = D.stats.launched - launched1;
    const off = fell.map((x) => Math.abs(x - open)), meanOff = off.reduce((a, b) => a + b, 0) / Math.max(1, off.length);
    const bias = fell.reduce((a, x) => a + (x - open) * Math.sign(open - lx), 0) / Math.max(1, fell.length);
    // (two interceptors to a rocket: a battery's load of 20 meets 10 of a salvo of 12 - the rest get
    // through; each burst destroys its rocket 85 times in 100, so now and then both of a pair miss.
    // With the arc cap - PW.ARC_CAP, the user's 12-21 approval - the salvo tops out about 500 over the town,
    // met head-on far out and the last of it on the towers before its pair: 6 of 12 on s7 (i10ps/dome-miss.js);
    // the Checklist's (a), 12-21: apex over sc(400), 6 destroyed at least. Old: sc(600), 8)
    const capped = PW.ARC_CAP !== false, apexMin = capped ? sc(400) : sc(600), killMin = capped ? 6 : 8;
    check(killed >= killMin && fired <= D.TYPES.dome.ammo && (town.ground - apex) > apexMin && !D.ownGround(world, side, open),
      `a launcher's salvo goes up on its high arc (${(town.ground - apex).toFixed(0)} cells over the town at its highest) and comes down on a town - its Dome battery fires its ${fired} interceptors at it, two to a rocket, and destroys ${killed} of the 12 (${onTown.length} got through, its load spent)`);
    check(ignored >= 10 && firedOpen === 0 && fell.length >= 10 && meanOff < sc(120) && Math.max(...off) < sc(320),
      `a salvo coming down on open ground (${Math.abs(open - mid)} cells out from the town) the battery lets fall - ${ignored} rockets seen and let go, ${firedOpen} interceptors fired - and it comes down where it was aimed (${fell.length} rockets, ${meanOff.toFixed(0)} cells off on average, ${bias.toFixed(0)} long, ${off.length ? Math.max(...off).toFixed(0) : '-'} at most)`);
  }
}

// 3. A Patriot battery brings down a jet of the other side flying at it, 500 cells over the highest
// ground on its way.
{
  fresh();
  const z = layout.wilds[0], P = placeClear({ type: 'patriot', side: 'left' }, along(Math.round(z.x0 + sc(2700)), sci(60), 40));
  if (!P) check(false, 'an open place in the wilds for the Patriot battery');
  else {
    let top = Infinity;
    for (let x = P.x - sci(2200); x <= P.x + sci(2200); x += sci(4)) top = Math.min(top, world.groundTop[Math.max(0, x)]);
    const j = PW.jets.create(world, { x: P.x - sci(2200), y: top - sc(500), facing: 1, side: 'right', style: 'gothic' });
    let downAt = -1;
    steps(10, (k) => { if (j.down && downAt < 0) downAt = k; });
    check(downAt >= 0 && (j.hurtBy === 'blast' || j.hurtBy === 'patriot'),
      `a Patriot battery brings down a drone of the other side flying at it (${downAt >= 0 ? `down at ${(downAt / 60).toFixed(1)} s, by ${j.hurtBy}` : `still up, ${j.hp.toFixed(0)} of its armour left`}; ${P.ammo} missiles left)`);
  }
}

// 3b. By hand (N102, the user's controls): a left click at a spot - a launcher in hand lays its salvo
// on it, a turret fires a burst at it; a right click is not theirs.
{
  fresh();
  // (the shape batch put a LAKE in wilds[0]'s middle - the interchangeable slots - and a turret
  // set on the shore's loose sand rightly falls off its base, N103 working: the course walks
  // the zone for dry SOLID ground first, then levels it, the way pw-fire levels its meadow)
  const zone = layout.wilds[0];
  let x = Math.round((zone.x0 + zone.x1) / 2);
  const dry = (cx) => {
    for (let d = -sci(300); d <= sci(700); d += sci(20)) {
      const q = Math.max(1, Math.min(world.width - 2, cx + d));
      const id = PW.get(world, q, world.groundTop[q]) & 63;
      if (id === M.WATER || id === M.SAND) return false;
    }
    return true;
  };
  for (let probe = 0; probe < 40 && !dry(x); probe += 1) x = Math.round(zone.x0 + sci(400) + (probe + 1) * sci(120));
  if (PW.settlementTools && PW.settlementTools.terracePad) PW.settlementTools.terracePad(world, x - sci(60), x + sci(600), world.groundTop[x]);
  const gy = world.groundTop[x] - 1;
  const L = D.create(world, { type: 'launcher', x, y: gy, side: 'left', facing: 1 });
  const Tu = D.create(world, { type: 'turret', x: x + sci(200), y: world.groundTop[x + sci(200)] - 1, side: 'left', facing: 1 });
  const salvos = D.stats.salvos, fired = [], fireWas = S.fire;
  S.fire = function (w, spec) { if (spec.from === Tu) fired.push(spec); return fireWas.call(this, w, spec); };
  D.hold(L);
  const right = D.click(world, x + sci(1500), gy, 2);
  const left = D.click(world, x + sci(1500), gy, 0);
  D.hold(Tu);
  // (within its gun's swing: a floor turret lays no lower than a little below level)
  const spot = { x: x + sci(500), y: Math.min(world.groundTop[x + sci(500)] - sc(30), Tu.pivot.y - sc(10)) };
  D.click(world, spot.x, spot.y, 0);
  steps(1.5);
  S.fire = fireWas;
  D.hold(null);
  const atSpot = fired.length && fired.every((s) => Math.abs(Math.atan2(s.dy, s.dx) - Math.atan2(spot.y - s.y, spot.x - s.x)) < 0.05);
  check(left && !right && D.stats.salvos === salvos + 1 && fired.length >= 4 && atSpot,
    `by hand: a left click lays a launcher's salvo on the spot (${D.stats.salvos - salvos} salvo), a right click is not its (${!right}); a turret in hand fires a burst at the spot clicked (${fired.length} rounds, ${atSpot ? 'all at it' : 'not at it'})`);
  fresh();
}

// 5. Artillery on its base (N114, the user's: missile launchers and interceptors stand on a base on a
// roof or flat ground, not on wheels; each round costs its side HM, and with none an interceptor
// does not go). A launcher on a steel plate stands on it - nothing of it under the plate's top -
// raises its pod and fires its salvo, its side paying 2 HM a rocket; a side with 9 HM fires 4 of
// its 12; a Dome whose side has no HM fires nothing at a salvo coming down on it, and with HM it
// does, paying for each; the plate cut away under the launcher, it falls off it.
{
  fresh();
  // (a match on this world, for the rounds' price - two sides of the test's own, so no town of the
  // world's spends their stocks)
  const stock0 = world.stock, game0 = PW.game, current0 = PW.game && PW.game.current;
  if (!PW.game) PW.game = {};
  PW.game.current = () => ({ world });
  const A = 'n114a', Z = 'n114z';
  const z = layout.wilds[0], x = Math.round(z.x0 + sc(900)), g = world.groundTop[x];
  // (the plate: 24 either side of it, 6 deep)
  const half = sci(24), top = g - sci(6);
  for (let xx = x - half; xx <= x + half; xx += 1) for (let y = top; y < g; y += 1) PW.set(world, xx, y, M.STEEL, { quiet: true });
  const base = { x0: x - half, x1: x + half, y: top };
  const L = D.create(world, { type: 'launcher', x, y: top, base, side: A, facing: 1, style: 'modern' });
  let low = -1;
  for (let j = 0; j < L.ras.h; j += 1) for (let i = 0; i < L.ras.w; i += 1) if (L.ras.px[j * L.ras.w + i]) low = Math.max(low, L.ras.y0 + j);
  const stands = L.y === top - 1 && low === top - 1;
  world.stock = { [A]: { hm: 100 }, [Z]: { hm: 999 } };
  L.aim = { x: x + sci(1600), y: world.groundTop[x + sci(1600)] };
  const r0 = D.stats.rockets;
  D.fire(world, L);
  let raised = 0;
  steps(5, () => { raised = Math.max(raised, L.el); });
  const fired = D.stats.rockets - r0, paid = 100 - world.stock[A].hm;
  await view('n114-launcher-on-base', x + sc(20), g - sc(50), 5);
  L.ammo = 12; L.reloadT = 0; world.stock[A].hm = 9;
  const r1 = D.stats.rockets;
  D.fire(world, L);
  steps(4);
  const short = D.stats.rockets - r1;
  // (the plate cut away from under the launcher)
  const off0 = D.stats.cameOff || 0;
  for (let xx = x - half; xx <= x + half; xx += 1) for (let y = top; y < g; y += 1) PW.set(world, xx, y, M.AIR, { quiet: true });
  steps(0.5);
  const fell = L.dead && (D.stats.cameOff || 0) > off0;
  // (a Dome - its side's ground, itself on it - and the other side's launcher 2600 off, firing at
  // it: first with HM on its side, then - a Dome set down again if that salvo got through to it -
  // with none)
  // (the rockets of the tests before still in the air - 3b's salvo - that would come down on this
  // course taken out of the sky: on the game's smaller world they come down on it)
  world.shots = (world.shots || []).filter((s) => {
    if (s.kind !== 'rocket' || s.from === L || s.done) return true;
    const at = D.impactOf(world, s);
    return at === null || at < x - sc(200) || at > x + sci(2700) + sc(200);
  });
  const R = D.create(world, { type: 'launcher', x: x + sci(2700), side: Z, facing: -1 });
  clearTrees(R.x);
  // (its spots' sky cleared of trees at every scale: on seed 3 at k = 1 a crown over them had been
  // blown down only by a rocket of a salvo before, burst in it over its launcher - its fuze armed
  // now, the crown stood, and the Dome had nowhere to stand)
  clearTrees(x + sci(560), sci(440), true);
  let B = placeClear({ type: 'dome', side: A, facing: 1 }, along(x + sci(160), sci(40), 20));
  world.stock[A].hm = 400;
  R.aim = { x: B ? B.x : x, y: g };
  const l1 = D.stats.launched;
  D.fire(world, R);
  steps(14);
  const firedPaid = D.stats.launched - l1, paidDome = 400 - world.stock[A].hm;
  world.shots = [];
  // (one set down again clear of the first's crater - the salvo with HM brought it down, and on the side-bunkers-off world s3 a Dome
  // set down on the same spot stood over the crater and came off its base as the next salvo began: further on each try)
  // (always a fresh one: the first may stand still over a crater the salvo dug under it, and come off its base a moment later)
  if (B) { const at = world.defence.indexOf(B); if (at >= 0) world.defence.splice(at, 1); B = null; }
  for (let t = 0; t < 4 && (!B || B.dead); t += 1) { B = placeClear({ type: 'dome', side: A, facing: 1 }, along(x + sci(160) + (t + 1) * sci(300), sci(40), 20)); steps(3); }
  // (the Dome reloaded too, as the launcher is: a Dome that lived through the salvo with HM may have spent all
  // its 20 on it - s11 on the five mountains' world, 20 fired - and with none left it never looks, never tries
  // to pay: the rule under test is the HM, not the magazine)
  if (B && !B.dead) { B.ammo = D.TYPES && D.TYPES.dome ? D.TYPES.dome.ammo : 20; B.reloadT = 0; }
  R.ammo = 12; R.reloadT = 0; world.stock[A].hm = 0;
  R.aim = { x: B ? B.x : x, y: g };
  const l0 = D.stats.launched, n0 = D.stats.noHm || 0;
  D.fire(world, R);
  steps(14);
  const firedBroke = D.stats.launched - l0, refused = (D.stats.noHm || 0) - n0;
  world.shots = [];
  world.stock = stock0;
  if (game0) PW.game.current = current0; else delete PW.game;
  check(stands && raised > 0.8 && fired === 12 && paid === 24 && short === 4,
    `a launcher on a steel plate stands on it, no wheels (its lowest cells ${low === top - 1 ? 'on the plate' : `at ${g - low} over the ground`}); it raises its pod (to ${(raised * 57.3).toFixed(0)} deg) and fires its salvo (${fired} rockets), its side paying ${paid} HM for it; a side with 9 HM fires ${short} of the 12`);
  check(!!B && firedBroke === 0 && refused > 0 && firedPaid >= 2 && paidDome === firedPaid * D.PRICE.interceptor && fell,
    `a Dome whose side has no HM fires no interceptor at a salvo coming down on it (${firedBroke} fired, ${refused} times it had none to pay with); with HM it does (${firedPaid}, ${paidDome} HM paid); the plate cut away under the launcher, it falls off it (${fell})`);
  fresh();
}

// 4. What they cost: two batteries watching a sky full of a salvo coming down on them; and drawing
// three units.
{
  fresh();
  const z = layout.wilds[0], x = Math.round(z.x0 + sc(500)), g = world.groundTop[x];
  const B = D.create(world, { type: 'dome', x, side: 'left' }), P = D.create(world, { type: 'patriot', x: x + sci(300), side: 'left' });
  const L = D.create(world, { type: 'launcher', x: x + sci(2600), side: 'right', facing: -1 });
  clearTrees(L.x);
  L.aim = { x, y: g };
  D.fire(world, L);
  // (the salvo up, and coming down, the batteries holding their fire: the units and rounds stepped,
  // the world not)
  B.hold = P.hold = true;
  for (let k = 0; k < 6 * 60; k += 1) PW.tanks.step(world, 1 / 60);
  B.hold = P.hold = false;
  const best = (n, m, work) => { let min = Infinity; for (let b = 0; b < n; b += 1) { const t0 = performance.now(); for (let q = 0; q < m; q += 1) work(); min = Math.min(min, (performance.now() - t0) / m); } return min; };
  const inFlight = (world.shots || []).filter((s) => s.kind === 'rocket').length;
  let ms = 0;
  { const t0 = performance.now(); for (let q = 0; q < 60; q += 1) D.step(world, 1 / 60); ms = (performance.now() - t0) / 60; }
  const r = { ctx: document.createElement('canvas').getContext('2d'), world, camera: { x: x - sc(200), y: g - sc(300), zoom: 2 }, view: { width: 1600, height: 900 } };
  const drawMs = best(5, 10, () => D.draw(r));
  check(inFlight >= 10 && ms < 0.3 && drawMs < 1, `they cost little: two batteries watching ${inFlight} rockets coming down, ${ms.toFixed(3)} ms a tick; ${drawMs.toFixed(2)} ms to draw the three`);
  world.shots = [];
  fresh();
}
// 5. No range limit and no minimum (the user's, 12-17): a launcher's salvo laid at a mark a few metres
// off, at one the high arc reaches, and at ones far past it comes down at each, within its spread; a
// mech's missile strikes a tank 20 cells off; a Dome by its town takes a shell lobbed at the town from
// afar, and lets one go that strikes before an interceptor could meet it.
{
  fresh();
  const zone = layout.wilds[0];
  let x = Math.round(zone.x0 + sci(300));
  // (level ground from the launcher out past the near marks, the way it fires - the low line's rockets
  // fly a few rows over it)
  const dir = x < world.width / 2 ? 1 : -1;
  if (PW.settlementTools && PW.settlementTools.terracePad) PW.settlementTools.terracePad(world, Math.min(x - dir * sci(60), x + dir * sci(500)), Math.max(x - dir * sci(60), x + dir * sci(500)), world.groundTop[x]);
  const gy = world.groundTop[x] - 1;
  clearTrees(x + dir * sci(200), sc(600), true);
  world.stock = world.stock || {}; const stock0 = world.stock.left; world.stock.left = { hm: 100000, sm: 0 };
  const off = [], at = [sci(6000), sci(1500), sci(300), sci(40)];
  for (const d of at) {
    // (a launcher of its own for each: the nearest mark's blast takes the launcher with it)
    fresh();
    const L = D.create(world, { type: 'launcher', x, y: gy, side: 'left', facing: dir });
    const mx = Math.max(sci(40), Math.min(world.width - sci(40), x + dir * d)), my = world.groundTop[mx] - 1;
    L.ammo = 4; L.reloadT = 0; L.salvo = 0; L.aim = { x: mx, y: my };
    const fired = [], fireWas = S.fire;
    S.fire = function (w, spec) { const s = fireWas.call(this, w, spec); if (spec.from === L) fired.push(s); return s; };
    D.fire(world, L);
    steps(40, () => {});
    S.fire = fireWas;
    const down = fired.filter((s) => s.done).map((s) => s.x);
    const mean = down.length ? down.reduce((a, b) => a + b, 0) / down.length : NaN;
    off.push({ d, n: fired.length, down: down.length, miss: Math.round(Math.abs(mean - mx)) });
    world.shots = [];
  }
  const near = off.every((o) => o.n >= 4 && o.down === o.n && o.miss <= Math.max(sc(60), o.d * 0.06));
  check(near, `a launcher's salvo comes down on its mark near and far - no minimum, no range limit: ${off.map((o) => `${o.d} cells off: ${o.down}/${o.n} down, ${o.miss} from the mark`).join('; ')}`);
  world.stock.left = stock0;
  fresh();
  // (a mech's missile at a tank 20 cells off)
  const mx = x + dir * sci(120), my = world.groundTop[mx] - 1;
  const Mc = PW.mechs && PW.mechs.create(world, { x: mx, y: my, side: 'left', facing: dir });
  const T = PW.tanks && PW.tanks.create(world, { x: mx + dir * sci(20), side: 'right', facing: -dir });
  let struck = false;
  if (Mc && T) {
    for (let k = 0; k < 30; k += 1) pwApp.stepWorld(1);
    const hp0 = T.hp; Mc.aim = { x: T.x, y: T.y - sc(6) };
    const s = PW.mechs.launch(world, Mc);
    for (let k = 0; k < 120 && s && !s.done; k += 1) pwApp.stepWorld(1);
    struck = !!s && s.done && (T.hp < hp0 || T.dead);
  }
  check(struck, `a mech's missile strikes a tank 20 cells off (${struck ? 'struck' : 'missed'})`);
  fresh();
}
{
  // (a Dome by a town: a shell lobbed at the town from 1200 cells off, slow and high - taken; a
  // shell fired flat at it, striking in under half a second - let go. The lob goes up from over its
  // gun's hill: the course's own shell, clear of what stands by it)
  fresh();
  const sideOf = (b) => b.faction || b.side;
  const town = (world.buildings || []).find((b) => b && b.body && sideOf(b) && b.ground && !b.ruined && b.type === 'population');
  if (town) {
    const side = sideOf(town), mid = Math.round((town.body.left + town.body.right) / 2), dir = mid < world.width / 2 ? 1 : -1;
    const B = placeClear({ type: 'dome', side, facing: dir }, along(mid - sci(200), sci(40), 12));
    const g = (x) => world.groundTop[Math.max(0, Math.min(world.width - 1, Math.round(x)))];
    world.stock = world.stock || {}; const st0 = world.stock[side]; world.stock[side] = { hm: 100000, sm: 0 };
    const i0 = S.stats.intercepted || 0;
    // (the lob: the high angle that carries an 'he' shell at v from 1200 cells out onto the town's
    // middle, drag and all - found as pw-defence's laying finds a salvo's)
    // (its launch point in the OPEN - nothing that stops a shell, in the street or behind it (the back grid's buildings), within a
    // few cells: s11 and, with the portal slots, s3 put it inside a town tower's steel in the back grid at 2631,545 - the shell
    // struck it on its first step, done at its launch point, and the Dome never saw it in the air (0 fired). Raised till clear)
    const solidNear = (x, y) => { for (let dy = -sci(6); dy <= sci(6); dy += 1) for (let dx = -sci(6); dx <= sci(6); dx += 1) { const xx = Math.round(x + dx), yy = Math.round(y + dy); if (PW.mat.stopsShots[PW.get(world, xx, yy) & PW.ID_MASK] || (world.backGrid && PW.mat.stopsShots[PW.get(world.backGrid, xx, yy) & PW.ID_MASK])) return true; } return false; };
    // (from 1200 cells out - or, its first steps there striking something over the hill (a crown, a ledge: s11 on the side-bunkers-off
    // world, down at its launch point), 1100, 1300, 1000, 1400 - the first whose shell gets a second into the air)
    let lob = null, l0 = D.stats.launched;
    for (const out of [1200, 1100, 1300, 1000, 1400]) {
      let fy0 = g(mid + dir * sci(out)) - sc(200);
      for (let k = 0; k < 60 && solidNear(mid + dir * sci(out), fy0); k += 1) fy0 -= sci(4);
      const fx = mid + dir * sci(out), fy = fy0, v = sc(700), Gv = PW.GRAVITY || sc(260), HE = S.KINDS.he;
      const landAt = (a) => { let px = fx, py = fy, vx = -dir * Math.cos(a) * v, vy = -Math.sin(a) * v; for (let t = 0; t < 30; t += 1 / 60) { vy += Gv / 60; const kp = 1 - HE.drag / 60; vx *= kp; vy *= kp; px += vx / 60; py += vy / 60; if (vy > 0 && py >= g(mid)) return px; } return px; };
      let lo = 46 * Math.PI / 180, hi = 85 * Math.PI / 180;
      for (let k = 0; k < 30; k += 1) { const m = (lo + hi) / 2; if ((landAt(m) - mid) * -dir > 0) lo = m; else hi = m; }
      const up = (lo + hi) / 2;
      l0 = D.stats.launched;
      lob = S.fire(world, { kind: 'he', x: fx, y: fy, dx: -dir * Math.cos(up), dy: -Math.sin(up), side: 'raiders', speed: v });
      steps(1);
      if (!(lob.done && !lob.intercepted)) break;
    }
    steps(11);
    const lobWas = `lob ${lob.intercepted ? 'intercepted' : lob.done ? 'down' : 'flying'} at ${Math.round(lob.x)},${Math.round(lob.y)}, ${D.stats.launched - l0} fired`;
    const took = (S.stats.intercepted || 0) - i0;
    world.shots = [];
    // (the flat one from 900 cells off: it strikes in under half a second)
    const cx = mid + dir * sci(900), cy = g(cx) - sc(16);
    const flat = S.fire(world, { kind: 'he', x: cx, y: cy, dx: -dir * Math.cos(0.03), dy: Math.sin(0.03), side: 'raiders' });
    const fAt = D.impactAt(world, flat), fOwn = fAt ? D.ownGround(world, side, fAt.x) : null, l1 = D.stats.launched;
    steps(2);
    const flatWas = `flat impact ${fAt ? `${Math.round(fAt.x)} in ${fAt.t.toFixed(2)} s` : 'none'} own ${fOwn}, ${D.stats.launched - l1} fired`;
    // (let go: it struck, nothing was fired at it - judged as it went, or never looked at in time)
    const letGo = flat.done && !flat.intercepted && D.stats.launched === l1 ? 1 : 0;
    world.shots = [];
    world.stock[side] = st0;
    check(!!B && took >= 1 && letGo >= 1, `a Dome takes shells too: a shell lobbed at its town from 1200 cells off destroyed in the air (${took}); one fired flat from close by, striking before an interceptor could meet it, let go (${letGo}) [town #${town.id} ${side} at ${mid}; dome ${B ? `${Math.round(B.x)} ammo ${B.ammo} hold ${!!B.hold}` : 'none'}; ${lobWas}; ${flatWas}]`);
  } else check(false, 'a town for the Dome and the shells');
  fresh();
}
pwApp.setPaused(false);
return { checks, shots: shots.length };
