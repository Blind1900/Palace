// Tanks (N10, N71, N72; run with --page=pixel-world.html --params=det=1&seed=N): a tank in two
// parts - its tracks lying on the ground under them wheel by wheel, the hull tilted along them and
// the same both ways round; its turret on the hull, tilting with it, and its gun laid within its
// reach of the hull - and driven: to its top speed in 1.5 s, over bumps, up a slope it can climb,
// stopped by one it can't, by a wall, a roof over it and a drop; going the other way (only the
// turret turns); its gun on targets ahead, high, low and behind; tipping into a hole blown under
// it; driving through its own side's buildings, ramming an enemy's (in the world's towns too) and
// flattening loose debris. The courses are laid on stone in the wilds, cleared above; only the
// tanks are stepped (but for the towns', where the world is).
const { world, layout } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
// (the approved tiers, 12-22: a timing budget is told as INFO PERF and judged in the quiet perf run, not the gate)
const perf = (ok, text, budget) => checks.push(`INFO PERF pw-tank ${text} (budget ${budget}) ${ok ? 'ok' : 'OVER'}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
if (!PW.tanks) {
  await new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'scripts/pw/pw-tank.js'; s.onload = resolve; s.onerror = () => reject(new Error('pw-tank.js did not load'));
    document.head.appendChild(s);
  });
}
pwApp.setPaused(true);
const T = PW.tanks, DT = 1 / 60, deg = Math.PI / 180;
// (the game's scale - pw-core's PW.SCALE: every length and speed in cells today's over k, sc a float,
// sci whole cells never under 1; a count of cells over an area over k^2. The numbers in the comments
// and the checks' words are k = 1's)
const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
// (the tank's own body - its hull, its turret, its nose, its wheels' springs - over the unit scale too:
// PW.SCALE.unit, the user's 2026-12-06; at k = 1 as before. Openings it goes through, the world's)
// (at its real size - the user's, 2026-12-06 - its design drawn KX of its cells a cell along it, KY up
// it: bx along, bc up and for the rest, as PW.tanks has them)
const KB = K * ((PW.SCALE && PW.SCALE.unit) || 1), KX = T.KX || KB, KY = T.KY || KB;
const bc = (n) => n / KY, bci = (n) => Math.max(1, Math.round(n / KY)), bx = (n) => n / KX, bxi = (n) => Math.max(1, Math.round(n / KX));
const fill = (a, b, c, d, m) => { for (let y = b; y <= d; y += 1) for (let x = a; x <= c; x += 1) { PW.set(world, x, y, m, { quiet: true }); if (m === M.AIR) PW.setLayer(world, 'deco', x, y, 0); } };
// (a course: a stretch of the wilds made flat stone at g, cleared 170 cells above; len in today's cells)
const used = [];
let relaid = 0, lastGiven = null;
function site(len) {
  len = sci(len);
  const lay = (x, g, tops) => {
    fill(x, g - sci(170), x + len, g - 1, M.AIR);
    // (down to the ground as it was: the ground line moves up with the stone laid)
    for (let xx = x; xx <= x + len; xx += 1) for (let y = g; y <= tops[xx - x] + sci(3) || y <= g + sci(3); y += 1) { PW.set(world, xx, y, M.STONE, { quiet: true }); PW.setLayer(world, 'deco', xx, y, 0); }
    // (and the plants that stood there gone - their records, the marks they left on their cells -
    // or one would come down later, taking the course's stone it still counts its own with it)
    const gone = (r) => { const ax = r.anchorX ?? r.x; return ax >= x - sci(3) && ax <= x + len + sci(3); };
    if (world.flora && world.flora.some(gone)) { world.flora = world.flora.filter((r) => !gone(r)); world.floraIndex = null; }
    for (let xx = x; xx <= x + len; xx += 1) for (let y = g - sci(170); y <= tops[xx - x] + sci(3) || y <= g + sci(3); y += 1) PW.setFlag(world, xx, y, PW.FLAG.FLORA | PW.FLAG.WOOD | PW.FLAG.CHARRED, false);
    lastGiven = x;
    return { x0: x, g };
  };
  // (from a whole column: at the game's scale a stretch's ends may fall between columns)
  // (at ?scale=2 the wilds are a third of today's in metres, and the flat stretches run out before the
  // last courses: then one less flat, its dips filled with the stone laid under it - then rougher yet)
  for (const rough of K === 1 ? [sc(60)] : [sc(60), sc(160), sc(400)])
  for (const zone of layout.wilds) for (let x = Math.ceil(zone.x0) + sci(60); x + len < zone.x1 - sci(60); x += sci(40)) {
    if (used.some(([a, b]) => x < b + sci(60) && x + len > a - sci(60))) continue;
    // (clear of buildings - an outpost, a bunker in the wilds: the cells cleared and laid over one are
    // still its own, and a tank stands on no building's)
    if ((world.buildings || []).some((bd) => bd.body && x < bd.body.right + sci(60) && x + len > bd.body.left - sci(60))) continue;
    const tops = Array.from({ length: len + 1 }, (_, d) => world.groundTop[x + d]);
    const g = Math.min(...tops);
    if (Math.max(...tops) - g > rough) continue;
    used.push([x, x + len, g]);
    return lay(x, g, tops);
  }
  // (none left - at the game's scale the wilds are the middle mountain's, too few for a course each:
  // a stretch long enough of one done with, laid afresh as the bumps' courses are - all of its course
  // cleared away, stone 60 deep under it, nothing owned on it - the one used longest ago first, never
  // the first stretch: the costs' tank is put on it last. Never at k = 1, where the wilds have room)
  // (not the stretch just handed out, while there is another: two asked for together - the road
  // tunnel's and the barricades' - would be one, the tunnel's blocks laid over the barricades' road)
  for (const avoid of [lastGiven, null])
  for (let n = 1; n < used.length; n += 1) {
    const i = 1 + (relaid + n - 1) % (used.length - 1), [x, x1, g] = used[i];
    if (x1 - x < len || x === avoid) continue;
    relaid = i; len = x1 - x;
    // (and no tunnel: the road tunnel's course marks its cells so - a tank on it after would stop at it)
    for (let xx = x; xx <= x + len; xx += 1) for (let y = g - sci(170); y <= g + sci(60); y += 1) { PW.setOwner(world, xx, y, 0); PW.setFlag(world, xx, y, PW.FLAG.TUNNEL, false); }
    const S = lay(x, g, new Array(len + 1).fill(g + sci(60)));
    PW.rebuildGroundTop(world);
    return S;
  }
  return null;
}
const run = (t, secs, each) => { for (let k = 0; k < Math.round(secs / DT); k += 1) { T.step(world, DT); if (each) each(k); } };
// (the ground's top in column x, from above y)
const groundAt = (x, y) => { for (let yy = Math.round(y) - sci(30); yy < world.height; yy += 1) { const m = PW.get(world, x, yy) & 63; if (PW.mat.phase[m] >= PW.PHASE.POWDER && !PW.mat.passable[m]) return yy; } return -1; };
// (every wheel the tank stands on sits on the ground - its rim on it, not in it nor over it - and
// its hull is clear of the ground; the worst miss in cells - held to the ground's whole cells' slack,
// as pw-tank's wheel contact is, not scaled)
// (seated.why: which wheel or point of the hull, and what ground it found)
function seated(t) {
  let worst = 0;
  const R = t.art.R, n = t.art.wheels.length, fx = Math.cos(t.angle), fy = Math.sin(t.angle), nx = -Math.sin(t.angle), ny = Math.cos(t.angle);
  const why = (what, x, y) => { const gy = groundAt(x, y); seated.why = `${what} at ${x},${Math.round(y)} over ${PW.get(world, x, gy) & 63} at ${gy}`; };
  for (let i = 0; i < n; i += 1) {
    if (!t.contact[i]) continue;
    const u = t.art.wheels[i], v = t.springs[i], wx = t.x + u * fx + v * nx, wy = t.y + u * fy + v * ny;
    let rim = Infinity;
    // (the columns about its hub as pw-tank looks at them: the hub at its spring's rest - a sprung wheel's
    // hub moves a hair across as the hull tilts, and over half a cell boundary it took another column)
    const hub = Math.round(t.x + u * fx);
    for (let d = -bci(4); d <= bci(4); d += 1) rim = Math.min(rim, groundAt(hub + d, wy) + R - Math.sqrt(R * R - d * d));
    if (Math.abs(rim - wy) > worst) { worst = Math.abs(rim - wy); why(`wheel ${i}`, Math.round(wx), wy); }
  }
  for (const u of [-56, -30, 0, 30, 56].map(bx)) {
    const wx = t.x + u * fx - bc(16) * nx, wy = t.y + u * fy - bc(16) * ny;
    if (wy - groundAt(Math.round(wx), wy) > worst) { worst = wy - groundAt(Math.round(wx), wy); why(`hull ${u}`, Math.round(wx), wy); }
  }
  return worst;
}
// (its nose: from its middle to the front edge of its hull as drawn - its last drawn column and the
// cell it fills)
const noseOf = (t) => { const h = t.art.hull; let hi = -Infinity; for (let y = 0; y < h.h; y += 1) for (let x = 0; x < h.w; x += 1) if (h.px[y * h.w + x]) hi = Math.max(hi, x); return h.x0 + hi + 1; };
// (the tank drawn alone at 1:1 onto a clear canvas: the box its pixels take up, their colours)
function picture(t) {
  const c = document.createElement('canvas'); c.width = 360; c.height = 200;
  const ctx = c.getContext('2d');
  const r = { ctx, world: { tanks: [t] }, camera: { x: Math.round(t.x) - 180, y: Math.round(t.y) - 150, zoom: 1 }, view: { width: 360, height: 200 } };
  T.draw(r);
  const d = ctx.getImageData(0, 0, 360, 200).data;
  let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1, n = 0, sr = 0, sg = 0, sb = 0, cross = 0, star = 0;
  for (let y = 0; y < 200; y += 1) for (let x = 0; x < 360; x += 1) {
    const k = (y * 360 + x) * 4;
    if (!d[k + 3]) continue;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    if (d[k] > 210 && d[k + 1] > 210 && d[k + 2] > 200) cross += 1;
    if (d[k] > 180 && d[k + 1] < 70) star += 1;
  }
  // (the paint: the hull's and the turret's pixels - over its running gear, the lower half of it;
  // not its markings nor the near-grey of its fittings. N128 dulled the paint to the war photos',
  // as grey as its tracks are, so its colour is told by where it is)
  for (let y = y0; y < y0 + (y1 - y0) * 0.5; y += 1) for (let x = x0; x <= x1; x += 1) {
    const k = (y * 360 + x) * 4;
    if (!d[k + 3] || (d[k] > 210 && d[k + 1] > 210 && d[k + 2] > 200) || (d[k] > 180 && d[k + 1] < 70)) continue;
    if (Math.max(d[k], d[k + 1], d[k + 2]) - Math.min(d[k], d[k + 1], d[k + 2]) >= 5) { n += 1; sr += d[k]; sg += d[k + 1]; sb += d[k + 2]; }
  }
  // (its outline: which pixels of its box are drawn - the same design, the same outline)
  let mask = '';
  for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) mask += d[(y * 360 + x) * 4 + 3] ? 1 : 0;
  return { w: x1 - x0 + 1, h: y1 - y0 + 1, n, r: sr / n, g: sg / n, b: sb / n, cross, star, mask };
}

// 1. The three sides' tanks on flat ground: their size and build (the GIF's long low tank) - the one
// design for every army (N158), told apart by its colours alone - all their wheels on the ground and
// the hull level.
const A = site(640);
if (!A) check(false, 'a flat stretch of the wilds for the tanks\' courses');
else {
  const looks = {};
  T.STYLES.forEach((style, k) => {
    const t = T.create(world, { style, x: A.x0 + sci(110) + k * sci(200), y: A.g, facing: 1 });
    looks[style] = { tank: t, pic: picture(t) };
  });
  const sizes = T.STYLES.map((s) => `${s} ${looks[s].pic.w}x${looks[s].pic.h}`).join(', ');
  const ratios = T.STYLES.map((s) => looks[s].pic.w / looks[s].pic.h);
  const tall = T.STYLES.map((s) => looks[s].tank.art.height);
  // (its real size against a man - the user's, 2026-12-06: a soldier 1.8 m, a main battle tank's hull
  // about 7.5 m long and 2.4 m to its turret roof - 4.17 and 1.33 of him: at scale 1 a hull 104 long and
  // a roof 33 high against his 25; at the game's scale each a whole cell, his too, within 8%)
  const man = (PW.uci || sci)(25);
  const hullLong = T.STYLES.map((s) => { const h = looks[s].tank.art.hull; let lo = Infinity, hi = -Infinity; for (let y = 0; y < h.h; y += 1) for (let x = 0; x < h.w; x += 1) if (h.px[y * h.w + x]) { lo = Math.min(lo, x); hi = Math.max(hi, x); } return hi - lo + 1; });
  const asLong = hullLong.map((l) => l / man), asTall = tall.map((h) => h / man);
  check(T.STYLES.every((s) => looks[s].pic.w >= bx(140) && looks[s].pic.w <= bx(175) && looks[s].pic.h >= bc(30) && looks[s].pic.h <= looks[s].tank.art.height + bci(2))
    && tall.every((h) => h === bci(35)) && T.STYLES.every((s) => looks[s].pic.h <= sci(36) + 1) && ratios.every((q) => q > 3.6 && q < 5.2)
    && asLong.every((q) => Math.abs(q / (7.5 / 1.8) - 1) <= 0.08) && asTall.every((q) => Math.abs(q / (2.4 / 1.8) - 1) <= 0.08),
    `a tank is a main battle tank's real size against a man ${man} cells tall (1.8 m) - its hull ${hullLong.join(' / ')} cells long, ${asLong.map((q) => q.toFixed(2)).join(' / ')} of him (7.5 m: 4.17), ${tall.join(' / ')} to its turret roof, ${asTall.map((q) => q.toFixed(2)).join(' / ')} of him (2.4 m: 1.33); its long gun reaching 3 m past its nose, its sight and weapon station low on it - under a gate hall's 36 clear (${ratios.map((q) => q.toFixed(2)).join(' / ')} long to tall, as a real one with its gun; ${sizes} cells)`);
  const { modern, asian, gothic } = Object.fromEntries(T.STYLES.map((s) => [s, looks[s].pic]));
  // (N158: the one design - the same outline, pixel for pixel - each army in its own palette, and no
  // marking but its colours)
  const same = T.STYLES.every((s) => looks[s].pic.mask === modern.mask);
  const apart = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);
  check(same && modern.r > modern.g && modern.g > modern.b && modern.r > 110 && asian.g > asian.r && asian.g > asian.b && gothic.b >= gothic.r && gothic.g >= gothic.r
    && apart(modern, asian) > 40 && apart(modern, gothic) > 40 && apart(asian, gothic) > 20 && modern.cross + asian.cross + gothic.cross === 0 && modern.star + asian.star + gothic.star === 0,
    `every army's tank is the one design (${same ? 'the same outline, pixel for pixel' : 'outlines differ'}), told apart by its own palette alone: desert sand (${modern.r | 0},${modern.g | 0},${modern.b | 0}), olive drab (${asian.r | 0},${asian.g | 0},${asian.b | 0}), gunmetal grey (${gothic.r | 0},${gothic.g | 0},${gothic.b | 0}); no star or cross (${modern.star + asian.star + gothic.star}, ${modern.cross + asian.cross + gothic.cross} pixels)`);
  const flat = T.STYLES.map((s) => looks[s].tank);
  check(flat.every((t) => Math.abs(t.angle) < 0.01 && t.contact.every((c) => c === 1) && t.springs.every((s) => Math.abs(s) < 0.6) && seated(t) <= 1.5),
    `on flat ground every wheel is on it and the hull lies level (${flat.map((t) => `${t.style}: ${t.contact.reduce((a, b) => a + b, 0)}/${t.contact.length} wheels down, ${(t.angle / deg).toFixed(1)} deg`).join('; ')})`);
  // (the hull the same both ways round: each cell of it and its mirror both there or both not)
  const unlike = flat.map((t) => { const h = t.art.hull; let n = 0; for (let v = h.y0; v <= h.y1; v += 1) for (let u = h.x0; u <= h.x1; u += 1) if (!!h.px[(v - h.y0) * h.w + (u - h.x0)] !== !!(-u - 1 >= h.x0 && h.px[(v - h.y0) * h.w + (-u - 1 - h.x0)])) n += 1; return n; });
  check(unlike.every((n) => n === 0), `the hull is the same at both ends, so only the turret turns when it goes the other way (${unlike.join(' / ')} cells unlike their mirror)`);
  // (the gun: level ahead, then on a target high, low and behind)
  const t = looks.gothic.tank;
  const laid = (x, y, secs) => { T.aimAt(t, x, y); run(t, secs); return T.muzzle(t); };
  const up = laid(t.x + sc(60), t.y - sc(400), 2), upDeg = Math.atan2(-up.dy, up.dx) / deg;
  const low = laid(t.x + sc(300), t.y + sc(60), 2), lowDeg = Math.atan2(-low.dy, low.dx) / deg;
  const mid = laid(t.x + sc(400), t.y - sc(100), 2), m0 = T.muzzle(t), want = Math.atan2(m0.y - (t.y - sc(100)), (t.x + sc(400)) - m0.x) / deg;
  const midDeg = Math.atan2(-mid.dy, mid.dx) / deg;
  await view('tank-styles', A.x0 + sci(320), A.g - sci(40), 5);
  // (a target behind: the turret turns round to it - seen half way round - and the hull stays put)
  const x00 = t.x, a00 = t.angle;
  T.aimAt(t, t.x - sc(500), t.y - sc(150));
  let ticks = 0;
  while (t.turning < T.TURN / 2 && ticks < 120) { T.step(world, DT); ticks += 1; }
  const halfWay = t.turning >= T.TURN / 2 * 0.9;
  // (half way round it faces us, as the user's photos of tanks seen head-on: the turret from its
  // front - as wide as it is, the same either side of its gun - the gun pointing out at us, its
  // muzzle's bore a dark ring at its end; the hull under it as it was)
  const P = T.poseOf(t), bore = T.pixel(t, P, P.bx + P.gdx, P.by + P.gdy);
  const boreDark = !!bore && (bore & 255) < 40 && (bore >>> 8 & 255) < 40 && (bore >>> 16 & 255) < 40;
  let left = Infinity, right = -Infinity;
  for (let x = Math.floor(P.rx) - sci(70); x <= P.rx + sci(70); x += 1) if (T.pixel(t, P, x + 0.5, P.ry - bc(4)) && T.part() === T.PARTS.TURRET) { left = Math.min(left, x); right = Math.max(right, x); }
  const across = right - left + 1, offCentre = (left + right + 1) / 2 - P.rx;
  check(halfWay && boreDark && across >= bx(34) && Math.abs(offCentre) <= bx(3),
    `half way round, the turret faces us as in the photos of tanks head-on: its front ${across} cells across, centred on its ring (${offCentre.toFixed(1)} off), the gun pointing out at us with its bore a dark ring at its muzzle (${boreDark ? 'dark' : 'not there'}) - only the head turned, the hull as it was`);
  await view('tank-turret-turning', t.x, t.y - sc(30), 7);
  run(t, 2.2);
  const back = T.muzzle(t), backDeg = Math.atan2(-back.dy, -back.dx) / deg;
  check(Math.abs(upDeg - T.GUN_UP) < 1 && Math.abs(lowDeg + T.GUN_DOWN) < 1 && Math.abs(midDeg - want) < 2 && halfWay && t.facing === -1 && t.x === x00 && t.angle === a00 && back.dx < 0 && backDeg > 5,
    `the gun is laid on its target - up to ${T.GUN_UP} deg and down to ${T.GUN_DOWN} below the hull's line (a target nearly overhead: ${upDeg.toFixed(1)} deg, one below: ${lowDeg.toFixed(1)}, one in reach: ${midDeg.toFixed(1)} for ${want.toFixed(1)}); a target behind, the turret turns round to it (${halfWay ? `half way at ${(ticks * DT).toFixed(2)} s` : 'never seen turning'}) and the hull stays as it was (turret facing ${t.facing < 0 ? 'left' : 'right'}, hull ${t.x === x00 && t.angle === a00 ? 'unmoved' : 'moved'}, gun at ${backDeg.toFixed(1)} deg)`);
  await view('tank-turret-behind', t.x - sc(40), t.y - sc(60), 7);
  T.aimAt(t, null);
  world.tanks.length = 0;
}

// 2. Driving: from rest to its top speed in 1.5 s; over bumps, every wheel finding the ground on its
// spring; up a slope it climbs (the hull along it, the turret tilting with it, the gun within its
// reach of the hull); stopped by a wall, a slope too steep, a roof over it (a tunnel), a drop; going
// the other way - only the turret turns - and down the slope nose-down.
const B = site(1100);
if (!B) check(false, 'a second stretch of the wilds for the driving course');
else {
  const { x0, g } = B;
  // (two bumps, a 20-degree ramp up 50 cells, a plateau, a wall)
  fill(x0 + sci(300), g - bci(4), x0 + sci(318), g - 1, M.STONE);
  fill(x0 + sci(370), g - bci(3), x0 + sci(374), g - 1, M.STONE);
  const rampAt = x0 + sci(480), rise = sci(50), run20 = Math.round(rise / Math.tan(20 * deg));
  for (let d = 0; d <= run20; d += 1) fill(rampAt + d, g - Math.round(d * Math.tan(20 * deg)), rampAt + d, g - 1, M.STONE);
  fill(rampAt + run20, g - rise, x0 + sci(1100), g - 1, M.STONE);
  // (a wall higher than it steps up - 2026-11-30: a step of 35 it climbs)
  const wallAt = rampAt + run20 + sci(230);
  fill(wallAt, g - rise - T.STEP - sci(15), wallAt + sci(15), g - rise - 1, M.STONE);
  const t = T.create(world, { style: 'modern', x: x0 + sci(140), y: g, facing: 1 });
  T.drive(t, 1);
  let v075 = 0, v15 = 0, worst = 0, worstAt = 0, bumpSprings = 0, onRamp = null;
  run(t, 1.5, (k) => {
    if (k === 44) v075 = t.v;
    if (k === 89) v15 = t.v;
  });
  check(Math.abs(v075 - T.VMAX / 2) < T.VMAX * 0.05 && Math.abs(v15 - T.VMAX) < sc(0.01),
    `it gathers speed to its top speed in 1.5 s (${v075.toFixed(1)} cells/s at 0.75 s, ${v15.toFixed(1)} at 1.5 s, of ${T.VMAX}: about ${Math.round(T.VMAX / ((PW.troops && PW.troops.HEIGHT) || sci(25)) * 1.8 * 3.6)} km/h against the 1.8 m soldier)`);
  const travel0 = t.travel;
  // (the gun's elevation over the hull's line, the way the turret faces: never outside its reach)
  let along = 0, px = t.x, py = t.y, ticks = 0, relLo = Infinity, relHi = -Infinity;
  const rel = () => { const r = (t.elevation + t.facing * t.angle) / deg; relLo = Math.min(relLo, r); relHi = Math.max(relHi, r); };
  const go = () => {
    T.step(world, DT); ticks += 1;
    const sNow = seated(t);
    if (sNow > worst) {
      worstAt = Math.round(t.x - x0);
      // (what lies under it there)
      if (sNow > 2) worstAt += ` - ${seated.why}, the ground at ${g}, the hull at ${t.x.toFixed(0)},${t.y.toFixed(1)} angle ${(t.angle / deg).toFixed(1)} springs ${t.springs.map((s) => s.toFixed(1)).join('/')} contact ${t.contact.map(Number).join('')}`;
    }
    worst = Math.max(worst, sNow);
    along += Math.hypot(t.x - px, t.y - py); px = t.x; py = t.y;
    if (t.x > x0 + sci(300) - sci(60) && t.x < x0 + sci(374) + sci(60)) bumpSprings = Math.max(bumpSprings, Math.max(...t.springs) - Math.min(...t.springs));
    rel();
  };
  while (ticks < 14 * 60 && t.x < x0 + sci(309)) go();
  await view('tank-bump', t.x, t.y - sc(20), 7);
  while (ticks < 14 * 60 && t.x < rampAt + run20 / 2) go();
  onRamp = { angle: t.angle / deg, elevation: t.elevation / deg, v: t.v };
  await view('tank-ramp', t.x, t.y - sc(30), 6);
  while (ticks < 14 * 60) go();
  check(Math.abs(t.travel - travel0 - along) < along * 0.05 && bumpSprings > bc(2.5) && worst <= 2,
    `over the bumps each road wheel rides up on its spring and the track wraps them as they lie (the wheels ${bumpSprings.toFixed(1)} cells apart at most), every wheel on the ground the whole way (the worst ${worst.toFixed(1)} cells off it, ${worstAt} along the course), the links moving with the ground covered (${(t.travel - travel0).toFixed(0)} cells run, ${along.toFixed(0)} driven)`);
  check(onRamp && Math.abs(onRamp.angle + 20) < 2.5 && Math.abs(onRamp.elevation - Math.max(0, -onRamp.angle - T.GUN_DOWN)) < 1.5 && onRamp.v < T.VMAX * 0.85 && onRamp.v > T.VMAX * 0.7,
    `up a 20-degree slope it slows (${onRamp ? onRamp.v.toFixed(0) : '-'} cells/s), the hull lies along it (${onRamp ? onRamp.angle.toFixed(1) : '-'} deg) with the turret on it, and the gun, laid level ahead, is held within its reach of the hull: ${T.GUN_DOWN} deg below its line (${onRamp ? onRamp.elevation.toFixed(1) : '-'} deg above the horizontal)`);
  check(t.v === 0 && t.blocked === 'too steep' && t.x + noseOf(t) <= wallAt && t.x + noseOf(t) > wallAt - bx(30) && Math.abs(t.y - (g - rise)) < sc(2),
    `a wall stops it short of its nose (stopped ${(wallAt - t.x - noseOf(t)).toFixed(0)} cells from it: ${t.blocked || 'not stopped'})`);
  // (the other way: straight off, the hull as it was, the turret turning to face the way it goes;
  // then down the slope, nose-down)
  const a0 = t.angle;
  T.drive(t, -1);
  let moved = -1, turned = -1, k = 0;
  while (k < 4 * 60 && t.x > rampAt + run20 + sci(70)) { T.step(world, DT); rel(); if (moved < 0 && t.v < 0) moved = k; if (turned < 0 && t.facing === -1) turned = k; k += 1; }
  const plateau = { v: t.v, angle: t.angle };
  check(moved >= 0 && moved <= 2 && turned > 0 && Math.abs(turned * DT - T.TURN) < 0.05 && Math.abs(plateau.v + T.VMAX) < sc(0.5) && Math.abs(plateau.angle - a0) < 1e-6,
    `to go the other way it just drives off the other way (moving at once, ${Math.abs(plateau.v).toFixed(0)} cells/s soon after), its hull the same both ways and never turned round, while its turret turns to face the way it goes (${(turned * DT).toFixed(2)} s)`);
  k = 0;
  while (k < 8 * 60 && t.x > rampAt + run20 / 2) { T.step(world, DT); rel(); k += 1; }
  const down = { angle: t.angle / deg, elevation: t.elevation / deg, v: t.v };
  await view('tank-downhill', t.x, t.y - sc(30), 6);
  check(Math.abs(down.angle + 20) < 2.5 && t.facing === -1 && Math.abs(down.elevation) < 1 && Math.abs(down.v + T.VMAX) < sc(1) && relLo >= -T.GUN_DOWN - 0.01 && relHi <= T.GUN_UP + 0.01,
    `down the slope nose-down at full speed (${Math.abs(down.v).toFixed(0)} cells/s), the turret on the hull, the gun laid level ahead within its reach (${down.elevation.toFixed(1)} deg); the gun never once outside its reach of the hull on the whole course (${relLo.toFixed(1)} to ${relHi.toFixed(1)} deg over its line), so it never dips into the hull nor the turret off it`);
  T.drive(t, 0);
  run(t, 1);
  world.tanks.length = 0;
  // A slope too steep, a roof over it, a drop, each on its own course.
  const C = site(900);
  if (!C) check(false, 'a third stretch of the wilds for the stops');
  else {
    const { x0: c0, g: cg } = C;
    // (ten degrees past what it climbs: 70 when it climbed 60, 80 since - the user's, 2026-12-07)
    const steepAt = c0 + sci(250), STEEP = T.MAX_SLOPE + 10;
    for (let d = 0; d <= sci(60); d += 1) fill(steepAt + d, cg - Math.min(sci(160), Math.round(d * Math.tan(STEEP * deg))), steepAt + d, cg - 1, M.STONE);
    const a = T.create(world, { style: 'asian', x: c0 + sci(120), y: cg, facing: 1 });
    // (a roof 26 cells over the ground: a tunnel's height for troopers, not for a tank - the rock over
    // it thicker than a tank climbs, a roof: a slab of it no thicker, its top in a tank's climb, is a
    // hump it rides over - see 11)
    const roofAt = c0 + sci(520);
    fill(roofAt, cg - bci(26) - T.STEP - sci(4), roofAt + sci(80), cg - bci(26), M.STONE);
    const b = T.create(world, { style: 'gothic', x: c0 + sci(380), y: cg, facing: 1 });
    // (a drop deeper than it drives off: 40 cells when its DROP was 35, ten more than its DROP since -
    // the user's, 2026-12-07)
    const dropAt = c0 + sci(760), DEEP = Math.max(sci(40), T.DROP + sci(10));
    fill(dropAt, cg, c0 + sci(900), cg + DEEP, M.AIR);
    const c = T.create(world, { style: 'modern', x: c0 + sci(630), y: cg, facing: 1 });
    for (const t2 of [a, b, c]) T.drive(t2, 1);
    run(a, 6);
    const short = (t2, at) => at - t2.x - noseOf(t2);
    check(a.blocked === 'too steep' && b.blocked === 'no room' && c.blocked === 'drop' && [a, b, c].every((t2) => t2.v === 0 && !t2.falling)
      && [short(a, steepAt), short(b, roofAt), short(c, dropAt)].every((d) => d >= 0 && d < sc(12)),
      `it brakes and stops short of a slope steeper than it climbs (${STEEP} deg: ${a.blocked || 'went on'}, its nose ${short(a, steepAt).toFixed(0)} cells off), a roof 26 cells up - a tunnel's (${b.blocked || 'went on'}, ${short(b, roofAt).toFixed(0)} off) and a ${DEEP}-cell drop (${c.blocked || 'went on'}, ${short(c, dropAt).toFixed(0)} off)`);
    // 3. The ground blown away from under its front half: it tips over the edge, nose down, and
    // comes to rest on the floor of the hole, its wheels on the ground.
    for (const t2 of [a, b]) T.drive(t2, 0);
    T.drive(c, 0);
    fill(Math.round(c.x) - bxi(10), cg, c0 + sci(900), cg + bci(40), M.AIR);
    fill(Math.round(c.x) - bxi(10), cg + bci(40) + 1, c0 + sci(900), cg + bci(44), M.STONE);
    let tipped = 0;
    run(c, 4, () => { tipped = Math.max(tipped, c.angle); });
    const n = c.art.wheels.length, u = c.art.wheels[n - 1], frontY = c.y + u * Math.sin(c.angle) + c.springs[n - 1] * Math.cos(c.angle);
    await view('tank-tipped', c.x, cg + sc(10), 6);
    check(tipped > 15 * deg && !c.falling && Math.abs(frontY - (cg + bci(40) + 1)) < bc(3) && seated(c) <= 2,
      `with the ground blown away from under its front it tips over the edge nose down (to ${(tipped / deg).toFixed(0)} deg) and comes to rest across it, its front wheels on the floor of the hole 40 cells down (${(frontY - cg).toFixed(1)} down, the floor ${bci(40) + 1}; ${c.falling ? 'still falling' : 'resting'}; seated within ${seated(c).toFixed(1)}: ${seated.why})`);
    world.tanks.length = 0;
  }
}

// 4b. Steep ground (N72; the user's limit, 70 degrees since 2026-12-07 - 60 since 2026-11-30, 43 before):
// it climbs a mountainside two degrees short of it, crawling, and a flight of stairs no steeper - steps 6
// cells high and 4 deep, 56 degrees along their nosings - each to the top, and drives on; and it stops
// short of a mountainside four degrees past it and of a flight of stairs of 76 (steps 8 high and 2 deep):
// its tracks would lie steeper than it climbs.
{
  const E = site(1100);
  if (!E) check(false, 'a stretch of the wilds for the climbs');
  else {
    const { x0, g } = E;
    // (a mountainside of 58 degrees up 90 cells, and a flight of 10 steps 6 high and 4 deep beyond it)
    const A = T.MAX_SLOPE - 2;
    const hillAt = x0 + sci(220), hill = sci(90), runUp = Math.round(hill / Math.tan(A * deg));
    for (let d = 0; d <= runUp; d += 1) fill(hillAt + d, g - Math.round(d * Math.tan(A * deg)), hillAt + d, g - 1, M.STONE);
    fill(hillAt + runUp, g - hill, hillAt + runUp + sci(160), g - 1, M.STONE);
    const stairsAt = hillAt + runUp + sci(160);
    // (each step's nosing where today's would be, to the nearest cell: at the game's scale steps of a
    // cell or two high, the flight as steep along its nosings)
    for (let k = 0; k < 10; k += 1) fill(stairsAt + Math.round(sc(k * 4)), g - hill - Math.round(sc((k + 1) * 6)), x0 + sci(1100), g - hill - Math.round(sc(k * 6)) - 1, M.CONCRETE);
    const t = T.create(world, { style: 'modern', x: x0 + sci(100), y: g, facing: 1 });
    T.drive(t, 1);
    let slowest = Infinity, onHill = null, ticks = 0;
    while (ticks < 20 * 60 && t.x < hillAt + runUp + sci(80)) {
      T.step(world, DT); ticks += 1;
      // (on the mountainside: its middle over the slope - the whole of it: at 68 degrees a slope 90 high
      // runs 36 along, shorter than the hull, and 20 in from each end left nothing between)
      if (t.x > hillAt && t.x < hillAt + runUp) { slowest = Math.min(slowest, Math.abs(t.v)); if (!onHill && t.angle < -(A - 4) * deg) onHill = { angle: t.angle / deg, v: t.v }; }
    }
    const upHill = t.y < g - hill + sc(3) && !t.falling, hillSecs = ticks * DT;
    if (onHill) await view('tank-mountainside', hillAt + runUp / 2, g - hill / 2, 6);
    while (ticks < 40 * 60 && t.x < stairsAt + sci(40) + sci(80)) { T.step(world, DT); ticks += 1; }
    const upStairs = t.y < g - hill - sci(60) + sc(3) && !t.falling;
    await view('tank-stairs', stairsAt + sci(20), g - hill - sci(40), 6);
    check(upHill && upStairs && onHill && onHill.angle > -T.MAX_SLOPE - 1.5 && slowest < T.VMAX * 0.55,
      `it climbs ground as steep as its ${T.MAX_SLOPE} degrees: a mountainside of ${A}, crawling up it (${onHill ? `the hull at ${onHill.angle.toFixed(0)} deg, ${slowest.toFixed(0)} cells/s at the slowest` : 'never on it'}; at the top: ${upHill ? `yes, in ${hillSecs.toFixed(1)} s` : `no - ${t.blocked}`}), and a flight of stairs 6 cells high and 4 deep, 56 along its nosings, to the top (${upStairs ? 'yes' : `no - ${t.blocked}, at ${(t.y - (g - hill)).toFixed(0)}`})`);
    world.tanks.length = 0;
  }
  const F = site(900);
  if (!F) check(false, 'a stretch of the wilds for the climbs too steep');
  else {
    const { x0, g } = F;
    // (a mountainside four degrees past its limit up 60 cells, and beyond it a flight of 10 steps 8 high
    // and 2 deep - 76 degrees: one of 6 and 3, 63, it climbs since 2026-12-07)
    const B = T.MAX_SLOPE + 4;
    const hillAt = x0 + sci(250), hill = sci(60), run47 = Math.round(hill / Math.tan(B * deg));
    for (let d = 0; d <= run47; d += 1) fill(hillAt + d, g - Math.round(d * Math.tan(B * deg)), hillAt + d, g - 1, M.STONE);
    fill(hillAt + run47, g - hill, x0 + sci(400), g - 1, M.STONE);
    const stairsAt = x0 + sci(640);
    for (let k = 0; k < 10; k += 1) fill(stairsAt + Math.round(sc(k * 2)), g - Math.round(sc((k + 1) * 8)), x0 + sci(900), g - Math.round(sc(k * 8)) - 1, M.CONCRETE);
    const a = T.create(world, { style: 'gothic', x: x0 + sci(120), y: g, facing: 1 });
    const b = T.create(world, { style: 'asian', x: x0 + sci(500), y: g, facing: 1 });
    for (const t2 of [a, b]) T.drive(t2, 1);
    run(a, 6);
    const short = (t2, at) => at - t2.x - noseOf(t2);
    await view('tank-too-steep', stairsAt - sci(60), g - sci(40), 6);
    check([a, b].every((t2) => t2.blocked === 'too steep' && t2.v === 0 && !t2.falling && Math.abs(t2.angle) < 3 * deg) && [short(a, hillAt), short(b, stairsAt)].every((d) => d >= -sc(2) && d < sc(16)),
      `steeper than ${T.MAX_SLOPE} degrees it stops at the foot: a mountainside of ${B} (${a.blocked || 'went on'}, its nose ${short(a, hillAt).toFixed(0)} cells off it, the hull at ${(a.angle / deg).toFixed(0)} deg) and a flight of stairs of 76 - 8 high, 2 deep (${b.blocked || 'went on'}, ${short(b, stairsAt).toFixed(0)} off, at ${(b.angle / deg).toFixed(0)} deg)`);
    world.tanks.length = 0;
  }
}

// 4b2. More versatile (the user's, 2026-11-30: over bumps, up steeper ground - short of a cliff):
// each on a course of its own, driven at full drive - a step up of 30 cells, and one of 40 it stops
// at; a ledge of 30 it drives off, nose down onto the ground below, and one of 45 it stops at the
// brink of; a boulder 14 high and a sharp crest of 40 at 50 degrees, over which it never stops (it
// keeps its way as it tips over); a trench 20 wide and 50 deep it rolls over on its lips.
{
  // (one stretch, laid afresh for each course: the wilds have room for so many)
  const V = site(800);
  // (len and from in today's cells, as site's)
  const course = (len, lay, from) => {
    const S = V;
    if (!S) return null;
    len = sci(len); from = sci(from);
    fill(S.x0, S.g - sci(170), S.x0 + len, S.g - 1, M.AIR);
    fill(S.x0, S.g, S.x0 + len, S.g + sci(60), M.STONE);
    lay(S.x0, S.g);
    PW.rebuildGroundTop(world);
    const t = T.create(world, { style: 'modern', x: S.x0 + from, y: world.groundTop[S.x0 + from], facing: 1 });
    T.drive(t, 1);
    let k = 0, slowest = Infinity, up = false, lastX = t.x, still = 0, slowAt = '';
    for (; k < 60 * 30 && t.x < S.x0 + len - sci(90) && still < 180; k += 1) {
      T.step(world, DT);
      if (t.v > T.VMAX * 0.9) up = true;
      if (up && !t.blocked && t.v < slowest) { slowest = t.v; slowAt = `${Math.round(t.x - S.x0)} in, ${(t.angle / deg).toFixed(0)} deg, ${t.tipping ? 'tipping' : t.falling ? 'falling' : 'on its wheels'}, contact ${t.contact ? t.contact.join('') : ''}`; }
      if (Math.abs(t.x - lastX) < sc(0.05)) still += 1; else still = 0;
      lastX = t.x;
    }
    const out = { t, S, over: t.x >= S.x0 + len - sci(90), slowest, slowAt, secs: k * DT };
    world.tanks.splice(world.tanks.indexOf(t), 1);
    return out;
  };
  const say = (r) => (r ? `${r.over ? 'over' : `stopped ${Math.round(r.t.x - r.S.x0)} in, '${r.t.blocked || (r.t.tipping ? 'tipping' : r.t.falling ? 'falling' : '')}'`} in ${r.secs.toFixed(1)} s` : 'no site');
  const step30 = course(800, (x0, g) => fill(x0 + sci(300), g - sci(30), x0 + sci(800), g - 1, M.STONE), 120);
  const step40 = course(800, (x0, g) => fill(x0 + sci(300), g - sci(40), x0 + sci(800), g - 1, M.STONE), 120);
  check(step30 && step30.over && step40 && !step40.over && step40.t.blocked === 'too steep',
    `it climbs a step up to ${T.STEP} cells: one of 30 (${say(step30)}), not one of 40 (${say(step40)})`);
  const ledge30 = course(800, (x0, g) => fill(x0, g - sci(30), x0 + sci(400), g - 1, M.STONE), 200);
  const ledge45 = course(800, (x0, g) => fill(x0, g - sci(45), x0 + sci(400), g - 1, M.STONE), 200);
  check(ledge30 && ledge30.over && !ledge30.t.falling && ledge45 && !ledge45.over && ledge45.t.blocked === 'drop',
    `it drives off a ledge up to ${T.DROP} cells, nose down onto the ground below: one of 30 (${say(ledge30)}), and stops at the brink of one of 45 (${say(ledge45)})`);
  const boulder = course(800, (x0, g) => fill(x0 + sci(380), g - sci(14), x0 + sci(400), g - 1, M.STONE), 120);
  const crest = course(800, (x0, g) => { for (let d = -sci(60); d <= sci(60); d += 1) { const h = Math.round(sc(40) - Math.abs(d) * Math.tan(50 * deg)); if (h > 0) fill(x0 + sci(420) + d, g - h, x0 + sci(420) + d, g - 1, M.STONE); } }, 120);
  check(boulder && boulder.over && boulder.slowest > T.VMAX * 0.4 && crest && crest.over && crest.slowest > sc(5),
    `over bumps it keeps its way: a boulder 14 high (${say(boulder)}, ${boulder ? boulder.slowest.toFixed(0) : '-'} cells/s at the slowest once up to speed), a sharp crest 40 high at 50 degrees (${say(crest)}, ${crest ? `${crest.slowest.toFixed(0)} (${crest.slowAt})` : '-'} at the slowest - never stopping dead as it tips over it)`);
  const trench = course(800, (x0, g) => fill(x0 + sci(400), g, x0 + sci(400) + sci(20) - 1, g + sci(50) - 1, M.AIR), 120);
  check(trench && trench.over && !trench.t.falling,
    `it rolls over a trench up to ${T.TRENCH} cells across on its lips: one 20 wide and 50 deep (${say(trench)})`);
  if (trench) await view('tank-trench', trench.S.x0 + sci(410), trench.S.g - sci(20), 6);
  world.tanks.length = 0;
}

// 4c. In water (N82): wading, it drives slower and grips the ground the less - its weight borne
// off its tracks by the water; still water only slows it, a current pushes it: a flood up to its
// hull's waist it stands against, one over its turret carries it off. (Each in a basin of its own:
// still water 24 deep, a flood 10 deep, a flood 50 deep - its water on the move to the right.)
{
  const basin = (depth, moving) => {
    const S = site(420);
    if (!S) return null;
    const { x0, g } = S, a = x0 + sci(80), b = x0 + sci(380);
    depth = bci(depth);   // (as deep against its hull: the unit scale's)
    fill(a - sci(8), g - sci(60), a - 1, g + depth + sci(6), M.STONE);
    fill(b + 1, g - sci(60), b + sci(8), g + depth + sci(6), M.STONE);
    fill(a, g + depth, b, g + depth + sci(6), M.STONE);
    fill(a, g - sci(60), b, g + depth - 1, M.AIR);
    for (let y = g; y < g + depth; y += 1) for (let x = a; x <= b; x += 1) PW.set(world, x, y, M.WATER | (moving ? 0xc0 : 0), { quiet: true });
    return { x: (a + b) / 2, floor: g + depth };
  };
  const still = basin(24, false), shallow = basin(10, true), deep = basin(50, true);
  if (!still || !shallow || !deep) check(false, 'stretches of the wilds for the basins');
  else {
    world.tanks.length = 0;
    const s = T.create(world, { style: 'modern', x: still.x - sc(60), y: still.floor, facing: 1 });
    const h = T.create(world, { style: 'asian', x: shallow.x, y: shallow.floor, facing: 1 });
    const d = T.create(world, { style: 'gothic', x: deep.x - sc(60), y: deep.floor, facing: 1 });
    T.drive(s, 1);
    const h0 = h.x, d0 = d.x;
    let top = 0;
    run(s, 2, () => { top = Math.max(top, s.v); });
    check(s.wet > 0.4 && top < T.VMAX * 0.7 && top > T.VMAX * 0.35 && Math.abs(h.x - h0) < sc(1) && h.wet > 0.1 && h.wet < 0.5 && d.wet > 0.9 && d.x - d0 > sc(25) && !d.falling,
      `in water: wading in still water ${(s.wet * 100).toFixed(0)}% under, it drives at ${top.toFixed(0)} cells/s of its ${T.VMAX}; in a flood to its hull's waist (${(h.wet * 100).toFixed(0)}% under) it stands (${(h.x - h0).toFixed(1)} cells moved); in one over its turret (${(d.wet * 100).toFixed(0)}% under) it is carried off ${(d.x - d0).toFixed(0)} cells in 2 s`);
    world.tanks.length = 0;
  }
}

// 4d. Struck by what falls on it (N82): a slab of concrete 30 by 20 dropped on it from 160 cells up
// dents its armour and bites its plate; a lump of 8 by 6 only knocks on it; each glances off it and
// comes to rest beside it, not on it nor in it. (The world run: the pieces are pw-fragments'.)
{
  const S = site(500);
  if (!S) check(false, 'a stretch of the wilds for the falling slab');
  else {
    const { x0, g } = S;
    world.tanks.length = 0;
    const a = T.create(world, { style: 'modern', x: x0 + sci(150), y: g, facing: 1 });
    const b = T.create(world, { style: 'asian', x: x0 + sci(350), y: g, facing: 1 });
    const block = (cx, top, w, h) => {
      const xs = [], ys = [];
      for (let y = top; y < top + h; y += 1) for (let x = cx - (w >> 1); x < cx - (w >> 1) + w; x += 1) { xs.push(x); ys.push(y); }
      const n = xs.length;
      return { x: Int32Array.from(xs), y: Int32Array.from(ys), color: new Uint32Array(n).fill(PW.abgr(150, 148, 140)), byte: new Uint8Array(n).fill(M.CONCRETE), solid: new Uint8Array(n).fill(1) };
    };
    world.fragments.spawn({ data: block(Math.round(a.x) + sci(10), g - sci(160), sci(30), sci(20)), vx: 0, vy: 0 });
    world.fragments.spawn({ data: block(Math.round(b.x), g - sci(160), sci(8), sci(6)), vx: 0, vy: 0 });
    pwApp.stepWorld(60 * 6);
    await view('tank-struck', a.x + sc(40), g - sci(30), 6);
    // (what lies over its deck, inside its hull's box, come to rest)
    const lying = new Map();
    const over = (t) => { let n = 0; for (let y = Math.round(t.y) - bci(30); y < t.y - bci(2); y += 1) for (let x = Math.round(t.x) - bxi(55); x <= t.x + bxi(55); x += 1) { const m = PW.get(world, x, y) & 63; if (PW.mat.phase[m] >= PW.PHASE.POWDER) { n += 1; lying.set(m, (lying.get(m) || 0) + 1); } } return n; };
    // (and no piece still lying on it)
    const onIt = (t) => world.fragments.list.filter((p) => {
      const c = Math.cos(p.angle), s = Math.sin(p.angle), cx = p.px + p.gx * c - p.gy * s, cy = p.py + p.gx * s + p.gy * c;
      return Math.abs(cx - t.x) < sc(60) && cy > t.y - sc(50) && cy < t.y;
    }).length;
    // (the cells left lying a count over an area: over k^2)
    const oa = over(a) + onIt(a) * 100, ob = over(b) + onIt(b) * 100;
    check(a.hp < 100 && a.hp > 40 && a.chipped > 0 && b.hp === 100 && !a.falling && oa < 30 / (K * K) && ob < 10 / (K * K),
      `struck by what falls on it: a slab of concrete 30 by 20 off 160 cells up dents its armour (${(100 - a.hp).toFixed(0)} of it) and chips it; a lump of 8 by 6 only knocks (${(100 - b.hp).toFixed(0)}); both glance off it and come to rest off it (${onIt(a) + onIt(b)} pieces still on them, ${over(a)} and ${over(b)} cells left lying in their hulls' boxes${ob >= 10 / (K * K) ? ` - materials ${[...lying].map(([m, n]) => `${m}:${n}`).join(' ')}, at ${S.x0}, the hulls at ${(a.y - g).toFixed(1)} and ${(b.y - g).toFixed(1)} from the ground, b's angle ${(b.angle / deg).toFixed(1)}, ground under b ${[-50, -25, 0, 25, 50].map((u) => groundAt(Math.round(b.x) + Math.round(sc(u)), g - sci(20)) - g).join('/')}` : ''})`);
    world.tanks.length = 0;
  }
}

// 5. Its own side's buildings it drives right through; an enemy's it rams (N3, N72). A hall of a
// record of the test's own (the left side's: a slab over piers, a flight of stairs, a solid wall in
// it): a tank of the left drives right through all of it - piers, stairs, wall - and none of it is
// touched; with a pier's cells rubble (no longer the building's), even it stops at that. A tank of
// the right rams through it all, crushing what its hull meets.
{
  const G = site(700);
  if (!G) check(false, 'a stretch of the wilds for the hall');
  else {
    // (the hall 36 clear: a cell over the most it steps up, so a pier is a wall to it at any scale -
    // at the game's, 36 and 35 come to the same whole cells; its slab 4 thick over that)
    const { x0, g } = G, hx = x0 + sci(330), clear = T.STEP + 1, roof = clear + sci(4), piers = [hx - sci(40), hx - sci(39), hx - sci(38), hx + sci(38), hx + sci(39), hx + sci(40), hx, hx + 1];
    const rec = { id: world.buildings.length + 1, type: 'test-hall', faction: 'left', side: 'left', ground: g, body: { left: hx - sci(60), right: hx + sci(60), top: g - roof, bottom: g - 1 }, gates: piers.map((x) => ({ x, y0: g - clear, y1: g - 1 })) };
    world.buildings.push(rec);
    const own = (x, y, m) => { PW.set(world, x, y, m, { quiet: true }); PW.setOwner(world, x, y, rec.id); };
    for (let x = hx - sci(60); x <= hx + sci(60); x += 1) for (let y = g - roof; y < g - clear; y += 1) own(x, y, M.CONCRETE);   // (the slab over it)
    for (const x of piers) for (let y = g - clear; y <= g - 1; y += 1) own(x, y, M.STEEL);
    for (let d = 0; d < sci(24); d += 1) own(hx + sci(8) + d, g - 1 - d, M.PLATFORM);   // (a flight of stairs in it)
    for (let x = hx - sci(20); x <= hx - sci(14); x += 1) for (let y = g - clear; y <= g - 1; y += 1) own(x, y, M.CONCRETE);   // (a solid wall across it)
    const owned = () => { let n = 0; for (let y = g - roof; y < g; y += 1) for (let x = hx - sci(60); x <= hx + sci(60); x += 1) if (PW.getOwner(world, x, y) === rec.id && PW.mat.phase[PW.get(world, x, y) & 63] >= PW.PHASE.POWDER) n += 1; return n; };
    // (what it crushes tells the building - kept from the structure here: the record is the test's)
    const damage0 = world.onDamage; let told = 0;
    world.onDamage = () => { told += 1; };
    const n0 = owned();
    const friend = T.create(world, { style: 'modern', side: 'left', x: x0 + sci(120), y: g, facing: 1 });
    T.drive(friend, 1);
    run(friend, 9);
    const through = friend.x > hx + sci(120) && !friend.falling, n1 = owned();
    world.tanks.length = 0;
    // (a pier fallen - its cells rubble, no longer the building's: even its own side meets it, never
    // through it. A STEP over the floor and three cells wide, it is a hump narrower than the hull no
    // higher than its ledge - the user's, 12-14: it rides up over it, its tracks on its top; it stopped
    // at it before)
    for (let x = hx + sci(38); x <= hx + sci(40); x += 1) for (let y = g - clear; y <= g - 1; y += 1) PW.setOwner(world, x, y, 0);
    const again = T.create(world, { style: 'modern', side: 'left', x: x0 + sci(120), y: g, facing: 1 });
    T.drive(again, 1);
    let rose = 0;
    run(again, 9, () => { if (Math.abs(again.x - (hx + sci(39))) < bx(60)) rose = Math.max(rose, g - again.y); });
    const short = (hx + sci(38)) - (again.x + noseOf(again)), at = again.stopAt ? again.stopAt[0] - hx : null;
    const met = again.v === 0 && short >= 0 && short < sc(12) ? 'stopped at it' : rose >= clear / 2 && again.x > hx + sci(60) ? 'over it' : '';
    world.tanks.length = 0;
    for (let x = hx + sci(38); x <= hx + sci(40); x += 1) for (let y = g - clear; y <= g - 1; y += 1) PW.setOwner(world, x, y, rec.id);
    const n2 = owned();
    const foe = T.create(world, { style: 'gothic', side: 'right', x: x0 + sci(120), y: g, facing: 1 });
    T.drive(foe, 1);
    let slowest = Infinity;
    run(foe, 14, () => { if (foe.x > hx - sci(50) && foe.x < hx + sci(40)) slowest = Math.min(slowest, Math.abs(foe.v)); });
    await view('tank-rams-hall', hx, g - sci(30), 6);
    // (the cells crushed a count over an area: over k^2)
    const crushed = n2 - owned();
    // (THE LAYERS' CONTRACT, 12-12 - the flag-off RAM RETIRES with the user's rule: EVERY
    // hull passes EVERY built thing, its own side's and the enemy's, touching none of it;
    // nothing is crushed, the buildings stand; a pier fallen to RUBBLE is met even by its own
    // side's tank, never passed through - since 12-14 ridden over as a hump, see above. Logged as
    // a retired contract with the flip.)
    // (the user's 12-14 answer, "recommended": a hump is pitched over only up to its NORMAL CLIMB, a STEP
    // - old 21 / new 17 - and the fallen pier stands over that: it is met and stopped at, the 12-12 line
    // again, with the humps on or off)
    check(through && n1 === n0 && met === 'stopped at it' && crushed === 0 && foe.x > hx + sci(60) && n2 === owned(),
      `every hull passes the hall untouched - its own side's (${through ? `out the far side, ${(friend.x - hx).toFixed(0)} past its middle` : `stopped at ${(friend.x - hx).toFixed(0)}: ${friend.blocked}`}; ${n0 - n1} cells of it gone) and the enemy's (${crushed} cells crushed, out at ${(foe.x - hx).toFixed(0)} past its middle - the flag-off ram is retired, 12-12); a pier fallen to rubble even it meets, never passing through it: ${met === 'over it' ? `it rides up over it, a hump (rising ${rose.toFixed(0)} rows on it)` : met === 'stopped at it' ? `stopped at it ('${again.blocked}', ${short.toFixed(0)} cells off)` : `NEITHER: ${again.blocked || 'not stopped'}, ${short.toFixed(0)} cells off, rising ${rose.toFixed(0)}`}`);
    world.tanks.length = 0;
    world.onDamage = damage0;
    for (let x = hx - sci(60); x <= hx + sci(60); x += 1) for (let y = g - roof; y <= g - 1; y += 1) PW.setOwner(world, x, y, 0);
    world.buildings.splice(world.buildings.indexOf(rec), 1);
  }
}

// 5b. Loose debris it drives over is flattened under its tracks: a heap of rubble 20 cells high in
// its way is pressed into a hard layer of rubble PACK as deep, and it drives on - none of the heap
// lost: what is not packed under it is thrown out behind it, loose (it had kept a third: in a match
// about two cells of every five the tanks pressed were gone, WGM's trace of s3's right town). (Its
// tracks alone: the blade off - see 9)
{
  const D = site(500);
  if (!D) check(false, 'a stretch of the wilds for the heap');
  else {
    const { x0, g } = D, hx = x0 + sci(260);
    let heap = 0;
    for (let x = hx - sci(40); x <= hx + sci(40); x += 1) for (let y = g - sci(20) + Math.round(Math.abs(x - hx) / 2); y < g; y += 1) { PW.set(world, x, y, M.DEBRIS, { quiet: true }); heap += 1; }
    const t = T.create(world, { style: 'asian', x: x0 + sci(110), y: g, facing: 1 });
    T.drive(t, 1);
    const plow0 = PW.TANK_PLOW;
    PW.TANK_PLOW = false;
    run(t, 8);
    // (and what its tracks tore off at their back end and threw back - the user's 12-19, item 50: in the
    // air yet, only the tank stepped - loose again too: counted in the heap kept, its landing pw-tank-dust's)
    const past = t.x - hx, spilled = t.spilled || 0, flung = t.flung || 0;
    let rubble = 0, top = g;
    for (let x = x0; x <= x0 + sci(500); x += 1) for (let y = g - sci(60); y < g; y += 1) {
      const id = PW.get(world, x, y) & 63;
      if (id === M.RUBBLE) { rubble += 1; if (x >= hx - sci(40) && x <= hx + sci(40)) top = Math.min(top, y); }
    }
    const kept = rubble / T.PACK + spilled + flung;
    // (and what it threw out behind it landed there, loose: the world stepped on a while, the tank
    // stopped - at least that much debris lies behind it; more may have come down on the course from
    // elsewhere while the world stepped, ?scale=2 seed 3: 33 cells, the tank having thrown none)
    T.drive(t, 0);
    pwApp.stepWorld(60 * 4);
    let landed = 0;
    for (let x = hx - sci(160); x <= hx + sci(40); x += 1) for (let y = g - sci(60); y < g; y += 1) if ((PW.get(world, x, y) & 63) === M.DEBRIS) landed += 1;
    // (cells of rubble, and pressed, counts over an area: over k^2)
    check(past > sci(120) && rubble > heap * T.PACK * 0.5 && Math.abs(kept - heap) <= 2 && landed >= spilled * 0.8 && g - top <= Math.ceil(sci(20) * T.PACK) + sci(2) && t.flattened > 300 / (K * K),
      `loose debris it drives over is flattened: a heap 20 cells high in its way pressed into a layer of rubble ${g - top} cells thick (${rubble} cells of it), and it drives on (${past.toFixed(0)} past it); none of it lost - the ${heap} cells of the heap are ${kept.toFixed(1)} loose again (${rubble} packed ${T.PACK} to one, ${spilled} thrown out behind it and ${flung} flung off its tracks, loose, ${landed} cells of debris lying behind it 4 s on; ${t.flattened} cells pressed)`);
    world.tanks.length = 0;
    PW.TANK_PLOW = plow0;
  }
}
// 5c. Road tunnels and their barricades (N104, the user's: a mountain road tunnel takes vehicles, a
// miners' tunnel only men; the boring side's units pass its barricades, an enemy's must run them
// over or blow them apart). A tank drives into a road tunnel and through it, and stops at the mouth
// of a miners' tunnel; across the road, its own side's barricade it drives through untouched and
// at its pace, another side's it runs over, slowed; a man of the barricade's side walks through
// it, one of the other side is stopped by it. (The road tunnel's record is laid as WGM's are: its
// way from a to b, over its floor - see PW.roadTunnels.onRoad.)
{
  if (!PW.troops) await new Promise((resolve) => { const s = document.createElement('script'); s.src = 'scripts/pw/pw-troops.js'; s.onload = s.onerror = resolve; document.head.appendChild(s); });
  const R = site(900), B = site(900);
  if (!R || !B) check(false, 'stretches of the wilds for the road tunnel and the barricades');
  else {
    const stub = !PW.roadTunnels;
    if (stub) PW.roadTunnels = { onRoad: (w, x, y) => (w.roadTunnels || []).find((r) => x >= r.a && x <= r.b && y <= r.floorAt(x) && y > r.floorAt(x) - sci(96)) || null };
    const roads0 = world.roadTunnels, bars0 = world.barricades;
    // (two tunnels 70 high through blocks of stone 200 long: the first a road tunnel, the second a miners')
    const { x0, g } = R;
    for (const at of [x0 + sci(250), x0 + sci(650)]) {
      fill(at, g - sci(110), at + sci(200), g - 1, M.STONE);
      fill(at, g - sci(70), at + sci(200), g - 1, M.AIR);
      for (let x = at; x <= at + sci(200); x += 1) for (let y = g - sci(70); y < g; y += 1) PW.setFlag(world, x, y, PW.FLAG.TUNNEL);
    }
    world.roadTunnels = [...(roads0 || []), { id: 'n104-course', a: x0 + sci(250), b: x0 + sci(450), floorAt: () => g, side: null, done: true, portals: [], barricades: [] }];
    const t = T.create(world, { style: 'modern', x: x0 + sci(120), y: g, facing: 1, side: 'left' });
    T.drive(t, 1);
    let inRoad = false;
    run(t, 16, () => { if (t.x > x0 + sci(300) && t.x < x0 + sci(400)) inRoad = true; });
    const short = x0 + sci(650) - t.x - noseOf(t);
    if (inRoad) await view('tank-road-tunnel', x0 + sci(500), g - sci(50), 4);
    world.tanks.length = 0;
    // (two barricades across the road - a jersey block and a steel hedgehog each, a tunnel network's
    // cells: the left side's, then the right side's)
    const { x0: b0, g: bg } = B, bars = [];
    for (const [at, side] of [[b0 + sci(300), 'left'], [b0 + sci(600), 'right']]) {
      const bar = { id: `n104-${side}`, side, x0: at, x1: at + sci(25), y0: bg - sci(12), y1: bg - 1, cells: [] };
      const put = (x, y, m) => { PW.set(world, x, y, m, { quiet: true }); PW.setOwner(world, x, y, 50990); bar.cells.push(y * world.width + x); };
      for (let h = 0; h < sci(12); h += 1) for (let dx = h < sci(4) ? 0 : sci(2); dx < (h < sci(4) ? sci(12) : sci(10)); dx += 1) put(at + dx, bg - 1 - h, M.CONCRETE);
      for (let k = 0; k < sci(12); k += 1) { put(at + sci(14) + k, bg - 1 - k, M.STEEL); put(at + sci(25) - k, bg - 1 - k, M.STEEL); }
      bars.push(bar);
    }
    world.barricades = [...(bars0 || []), ...bars];
    const standing = (bar) => bar.cells.filter((i) => { const id = world.mat[i] & 63; return id === M.CONCRETE || id === M.STEEL; }).length;
    const n0 = bars.map(standing);
    const u = T.create(world, { style: 'asian', x: b0 + sci(120), y: bg, facing: 1, side: 'left' });
    T.drive(u, 1);
    let throughOwn = Infinity, ramming = Infinity;
    run(u, 18, () => {
      if (u.x + sc(58) > b0 + sci(300) && u.x - sc(58) < b0 + sci(326)) throughOwn = Math.min(throughOwn, Math.abs(u.v));
      if (u.x + sc(58) > b0 + sci(600) && u.x - sc(58) < b0 + sci(626)) ramming = Math.min(ramming, Math.abs(u.v));
    });
    const n1 = bars.map(standing);
    await view('tank-barricades', b0 + sci(600), bg - sci(20), 5);
    world.tanks.length = 0;
    // (men: one of each side walking at the left side's barricade, still standing)
    const U = PW.troops;
    let manOwn = null, manOther = null;
    if (U) {
      const k0 = world.troops ? world.troops.length : 0;
      const a = U.create(world, { x: b0 + sci(250) + 0.5, y: bg - 1, side: 'left' }), z = U.create(world, { x: b0 + sci(250) + 0.5, y: bg - 1, side: 'right' });
      U.walk(a, 1); U.walk(z, 1);
      for (let k = 0; k < 4 * 60; k += 1) U.step(world, DT);
      manOwn = a.x - (b0 + sci(326)); manOther = b0 + sci(300) - z.x;
      world.troops.splice(k0);
    }
    world.roadTunnels = roads0; world.barricades = bars0;
    if (stub) delete PW.roadTunnels;
    check(inRoad && t.x > x0 + sci(450) && t.blocked === 'tunnel' && short >= 0 && short < sc(16),
      `a tank drives into a road tunnel and through it (${inRoad ? `out past its far portal by ${(t.x - x0 - sci(450)).toFixed(0)} cells` : 'never in it'}) and stops at the mouth of a miners' tunnel (${t.blocked || 'went on'}, its nose ${short.toFixed(0)} cells off)`);
    check(n1[0] === n0[0] && throughOwn > T.VMAX * 0.95 && n1[1] < n0[1] * 0.2 && ramming < T.VMAX * 0.6 && u.x > b0 + sci(700),
      `across the road its own side's barricade it drives through untouched (${n1[0]} of its ${n0[0]} cells standing, ${throughOwn.toFixed(0)} cells/s at the slowest); another side's it runs over (${n0[1] - n1[1]} of its ${n0[1]} cells crushed, slowed to ${ramming.toFixed(0)} cells/s, on ${(u.x - b0 - sci(626)).toFixed(0)} past it)`);
    check(U && manOwn > 0 && manOther >= 0 && manOther < sc(8),
      `a man of the barricade's side walks through it (${manOwn === null ? 'no troops' : `${manOwn.toFixed(0)} cells past it`}); one of the other side is stopped by it (${manOther === null ? '-' : `${manOther.toFixed(0)} cells short`})`);
  }
}

// 5d. Through a wood (N105, the user's): a tank drives through a stand of eight trees and goes by
// most of them - they stand untouched - knocking over only those in its way, and keeps its pace.
{
  const W8 = site(880);
  if (!W8 || !PW.flora) check(false, 'a stretch of the wilds for the wood');
  else {
    // (eight trees 70 apart - a falling one mostly clear of the next - set along until just two stand in a tank's way - one in
    // five does, each tree its own; a plant's size today's cells at any scale - pw-gen-vegetation's)
    const { x0, g } = W8, kinds = ['broadleaf', 'conifer', 'birch'];
    let trees = [];
    for (let shift = 0; shift < sci(40); shift += 1) {
      const want = Array.from({ length: 8 }, (_, k) => ({ anchorX: x0 + sci(230) + k * sci(70) + shift, row: g }));
      if (want.filter(T.treeInWay).length === 2) { trees = want.map((w, k) => PW.flora.plant(world, kinds[k % 3], w.anchorX, { row: g, size: 96 + (k % 3) * 12, seed: 977 + k * 31 })); break; }
    }
    // (a tree's own cells, by the mask it was drawn with - its crown overlaps its neighbours' boxes)
    const cellsOf = (r) => {
      let n = 0;
      for (let sy = 0; sy < r.height; sy += 1) for (let sx = 0; sx < r.width; sx += 1) {
        const k = sy * r.width + sx;
        if (r.mask && (r.mask[k >> 3] >> (k & 7) & 1) && PW.getLayer(world, 'deco', r.x + sx, r.y + sy) && (PW.getFlags(world, r.x + sx, r.y + sy) & PW.FLAG.FLORA)) n += 1;
      }
      return n;
    };
    const n0 = trees.map(cellsOf);
    const t = T.create(world, { style: 'modern', x: x0 + sci(110), y: g, facing: 1 });
    T.drive(t, 1);
    let slowest = Infinity;
    // (the world stepped, not the tanks alone: a tree it strikes comes down by the plants' own step)
    // (and its pace through it - the wood's stretch over the ticks it took: over a trunk brought down
    // across its way, steep, it slows a moment - s3 with the side ranges' roads, a trunk at 40 degrees took
    // it to 21 cells/s, and through the stretch it kept its pace - so the slowest is judged loosely, the
    // pace through it as the rule's)
    let inAt = -1, outAt = -1;
    for (let k = 0; k < 18 * 60; k += 1) { pwApp.stepWorld(1); if (t.x > x0 + sci(280) && t.x < x0 + sci(760)) { slowest = Math.min(slowest, Math.abs(t.v)); if (inAt < 0) inAt = k; } else if (inAt >= 0 && outAt < 0 && t.x >= x0 + sci(760)) outAt = k; }
    const pace = inAt >= 0 && outAt > inAt ? (sci(760) - sci(280)) / ((outAt - inAt) / 60) : 0;
    const n1 = trees.map(cellsOf);
    // (knocked over: its trunk snapped or the whole of it down; standing: neither, and the most of it
    // there still - a neighbour coming down past it may take a few of its twigs)
    const inWay = trees.map(T.treeInWay), hit = trees.map((r, k) => !!r.felled || n1[k] < n0[k] * 0.5);
    const standing = hit.filter((h, k) => !h && n1[k] >= n0[k] * 0.75).length, knocked = hit.filter(Boolean).length;
    // (every one in its way down; any other down only by a neighbour falling on it - a tree coming
    // down can bring down the next - and most standing)
    const asRuled = inWay.every((w, k) => !w || hit[k]) && standing >= trees.length - 3;
    await view('n105-tank-through-wood', x0 + sci(560), g - sci(80), 3);
    // (over the trunks it brought down it slows a little, pressing them flat)
    check(trees.length === 8 && t.x > x0 + sci(820) && knocked >= 2 && knocked <= 3 && asRuled && pace > T.VMAX * 0.8 && slowest > T.VMAX * 0.45,
      `through a wood of ${trees.length} trees a tank goes by most of them - ${standing} stand untouched - and knocks over those in its way (${inWay.filter(Boolean).length}; ${knocked} down in all, a neighbour or so brought down by one falling) (${asRuled ? 'as ruled' : `not as ruled: ${trees.map((r, k) => `${inWay[k] ? 'W' : '-'}${r.rammed ? 'r' : ''}${r.felled ? 'f' : ''}${Math.round(100 * n1[k] / Math.max(1, n0[k]))}`).join(' ')}`}), at its pace (${pace.toFixed(0)} cells/s through the wood; ${slowest === Infinity ? '-' : slowest.toFixed(0)} cells/s at the slowest of its ${T.VMAX})`);
    world.tanks.length = 0;
  }
}

// 5f. Over bumpy ground (N107, the user's two screenshots): a grassy bank at the foot of a hill - a
// steep face 20 cells high, then a slope of 30 degrees up 60 more - it climbs; a pond in a dip - its
// banks of 25 degrees, 30 cells deep, water 26 deep in it - it drives down into it, through it and
// out up the far bank. Neither stops it.
{
  const A = site(900);
  if (!A) check(false, 'a stretch of the wilds for the bank');
  else {
    const { x0, g } = A;
    const bankAt = x0 + sci(300), face = sci(20), runFace = sci(7), rise = sci(60), run30 = Math.round(rise / Math.tan(30 * deg));
    for (let d = 0; d <= runFace; d += 1) fill(bankAt + d, g - Math.round(face * d / runFace), bankAt + d, g - 1, M.SOIL);
    for (let d = 0; d <= run30; d += 1) fill(bankAt + runFace + d, g - face - Math.round(d * Math.tan(30 * deg)), bankAt + runFace + d, g - 1, M.SOIL);
    fill(bankAt + runFace + run30, g - face - rise, x0 + sci(900), g - 1, M.SOIL);
    const top = g - face - rise, t = T.create(world, { style: 'modern', x: x0 + sci(150), y: g, facing: 1 });
    T.drive(t, 1);
    let k = 0, stop = '';
    for (; k < 60 * 20 && t.x < bankAt + runFace + run30 + sci(120); k += 1) { T.step(world, DT); if (t.blocked && !stop) stop = t.blocked; }
    const over = Math.abs(t.y - top) < sc(3) && !t.falling && t.x > bankAt + runFace + run30 + sci(100);
    await view('tank-bank', bankAt + sci(60), g - sci(50), 6);
    check(over && !stop, `up a bank like the user's: a face ${face} cells high (${Math.round(Math.atan(face / runFace) / deg)} degrees), then a slope of 30 up ${rise} more - it climbs it all (${over ? `on top in ${(k / 60).toFixed(1)} s` : `no - at ${(g - t.y).toFixed(0)} up`}${stop ? `, stopped by '${stop}'` : ''})`);
    world.tanks.length = 0;
  }
  const P = site(1000);
  if (!P) check(false, 'a stretch of the wilds for the pond');
  else {
    const { x0, g } = P;
    // (the dip: banks of 25 degrees down 30, a floor 80 wide; water to 4 under its rim)
    const at = x0 + sci(320), deep = sci(30), side = Math.round(deep / Math.tan(25 * deg)), floor = sci(80), x1 = at + 2 * side + floor;
    const depthAt = (x) => (x < at || x > x1 ? 0 : x < at + side ? Math.round((x - at) * Math.tan(25 * deg)) : x > at + side + floor ? Math.round((x1 - x) * Math.tan(25 * deg)) : deep);
    for (let x = at; x <= x1; x += 1) { const d = depthAt(x); fill(x, g, x, g + d - 1, M.AIR); fill(x, g + d, x, g + d + sci(4), M.SOIL); }
    for (let x = at; x <= x1; x += 1) for (let y = g + sci(4); y < g + depthAt(x); y += 1) PW.set(world, x, y, M.WATER, { quiet: true });
    const t = T.create(world, { style: 'asian', x: x0 + sci(150), y: g, facing: 1 });
    T.drive(t, 1);
    let k = 0, stop = '', wettest = 0;
    for (; k < 60 * 30 && t.x < x1 + sci(160); k += 1) { T.step(world, DT); wettest = Math.max(wettest, t.wet || 0); if (t.blocked && !stop) stop = t.blocked; }
    await view('tank-pond', at + side + floor / 2, g + sci(10), 5);
    check(t.x >= x1 + sci(160) && !t.falling && Math.abs(t.y - g) < sc(3) && !stop && wettest > 0.2,
      `through a pond in a dip like the user's: banks of 25 degrees, ${deep} cells deep, water ${deep - sci(4)} deep in it - it drives down in, through (${(wettest * 100).toFixed(0)}% under at the most) and out up the far bank (${t.x >= x1 + sci(160) ? `out in ${(k / 60).toFixed(1)} s` : `no - at ${(t.x - at).toFixed(0)} along, ${(t.y - g).toFixed(0)} down`}${stop ? `, stopped by '${stop}'` : ''})`);
    world.tanks.length = 0;
  }
}

// 5g. A group comes up together and keeps together (N142, the user's: 6 troops and 2 tanks spawn at
// once): each at its own place round the point, none overlapping, all on the floor; sent on, the
// tanks wait for their men, the group never strung out past its tank's patience.
{
  if (!PW.troops) await new Promise((resolve) => { const s = document.createElement('script'); s.src = 'scripts/pw/pw-troops.js'; s.onload = s.onerror = resolve; document.head.appendChild(s); });
  const S = site(900);
  if (!S || !PW.units || !PW.units.spawnGroup) check(false, 'a stretch of the wilds for the group, and PW.units.spawnGroup');
  else {
    const { x0, g } = S;
    world.tanks.length = 0; world.troops = [];
    const kinds = ['trooper', 'trooper', 'trooper', 'tank', 'trooper', 'trooper', 'tank', 'trooper'];
    const at = PW.units.spawnGroup(world, 'left', kinds, x0 + sci(250), g - 1);
    const half = (k) => (k === 'tank' ? sci(56) : PW.troops.HALF);
    const apart = !!at && at.every((p, i) => at.every((q, j) => i === j || Math.abs(p.x - q.x) >= half(p.kind) + half(q.kind) + sci(4)));
    const onFloor = !!at && at.every((p) => Math.abs((p.kind === 'tank' ? p.y : p.y + 1) - g) <= 1);
    let lagMax = 0, arrived = false;
    if (at) {
      const units = at.map((p) => (p.kind === 'tank' ? T.create(world, { style: 'modern', x: p.x, y: p.y, facing: 1, side: 'left' }) : PW.troops.create(world, { x: p.x + 0.5, y: p.y, side: 'left', facing: 1 })));
      for (const u of units) { u.group = 'test-group'; PW.units.order(world, u, { type: 'move', x: x0 + sci(850), y: g - 1 }); }
      const tanks = units.filter((u) => u.kind === 'tank'), men = units.filter((u) => u.kind === 'trooper');
      run(tanks[0], 40, () => {
        const back = Math.min(...men.map((m) => m.x));
        lagMax = Math.max(lagMax, ...tanks.map((t) => t.x - back));
      });
      arrived = units.every((u) => u.x > x0 + sci(760));
    }
    check(at && at.length === kinds.length && apart && onFloor && lagMax <= sc(360) && arrived,
      `a group of 6 troops and 2 tanks comes up at once round its point (${at ? `${at.length} places, ${apart ? 'none overlapping' : 'overlapping'}, ${onFloor ? 'all on the floor' : 'not all on the floor'}` : 'no room'}); sent on, it keeps together - the tanks at most ${lagMax.toFixed(0)} cells ahead of the hindmost man - and all of it arrives (${arrived})`);
    world.tanks.length = 0; world.troops = [];
  }
}

// 5h. An attack on a core (N145, WGM's computer player): told to attack a building's core, a tank
// goes in range and shells it there, the building over it first; the core gone, the order is done
// and it is on its own again.
{
  const b = (world.buildings || []).find((q) => q.body && (q.cores || []).some((c) => !c.dead && !c.lost && !c.standing) && (q.health === undefined || q.health >= 1));
  if (!b) check(false, 'a building with a core to attack');
  else {
    const core = b.cores.find((c) => !c.dead && !c.lost && !c.standing);
    world.tanks.length = 0;
    // (a tank off to its side, 500 cells out, on the ground - the side away from the world's end)
    const left = b.body.left - sci(500) > sci(300), tx = Math.round(left ? b.body.left - sci(500) : b.body.right + sci(500));
    const t = T.create(world, { style: 'gothic', x: tx, y: world.groundTop[tx], facing: left ? 1 : -1, side: 'raider' });
    const at0 = PW.units.stats.atCore || 0;
    PW.units.order(world, t, { type: 'attack', core: { building: b, x: core.x, y: core.y } });
    run(t, 12);
    const fired = (PW.units.stats.atCore || 0) - at0;
    const before = t.order && t.order.type;
    // (the core gone - as when its building falls and it is blown apart)
    const was = core.dead;
    core.dead = true;
    run(t, 1);
    const done = t.order && t.order.type === 'auto' && t.orderDone && t.orderDone.done;
    core.dead = was;
    check(fired >= 2 && before === 'attack' && done,
      `told to attack a building's core, a tank goes in range and shells it (${fired} rounds at it in 12 s, its order ${before}${fired < 2 ? ` - the tank from ${tx} to ${t.x.toFixed(0)},${t.y.toFixed(0)} '${t.blocked}', the core at ${core.x},${Math.round(core.y)}, the building ${b.body.left}-${b.body.right} ground ${b.ground} top ${b.body.top} open ${!!b.coresOpen}, gun ${(t.elevation / deg).toFixed(1)} hull ${(t.angle / deg).toFixed(1)} reload ${t.reload.toFixed(1)}` : ''}); the core gone, its order is done and it is on its own again (${done ? 'done' : `still ${t.order && t.order.type}`})`);
    world.tanks.length = 0;
  }
}

// 5e. Where a unit comes up (N131, the user's rule: troopers, mechs and tanks only at a military
// building's core spawner - WGM's N130 hands its point on): a base's hall cut into the rock, its core
// spawner's point in it. PW.units.spawnPoint, asked for a tank, a mech and a man there, gives the
// hall's floor - not the ground's top over the rock - and each made there stands in the hall; asked
// where there is only solid rock round the point, it gives nothing, and the deploy is refused.
{
  if (!PW.units) await new Promise((resolve) => { const s = document.createElement('script'); s.src = 'scripts/pw/pw-units.js'; s.onload = s.onerror = resolve; document.head.appendChild(s); });
  for (const [m, src] of [['troops', 'pw-troops'], ['mechs', 'pw-mechs']]) if (!PW[m]) await new Promise((resolve) => { const s = document.createElement('script'); s.src = `scripts/pw/${src}.js`; s.onload = s.onerror = resolve; document.head.appendChild(s); });
  const R = site(700);
  if (!R || !PW.units || !PW.units.spawnPoint) check(false, 'a stretch of the wilds and PW.units.spawnPoint for the spawn');
  else {
    const { x0, g } = R, mx = x0 + sci(350);
    // (a mountain 500 wide and 240 high, a hall 200 wide in its foot as high as a base's gate hall -
    // the kit's HALL: room for the mech, 42 cells at ?scale=2, the user's 2026-12-04)
    const HALL_H = sci((PW.buildingKit && PW.buildingKit.S.HALL) || 96);
    for (let x = x0 + sci(100); x <= x0 + sci(600); x += 1) { const h = Math.round(sc(240) * (1 - Math.abs(x - mx) / sci(250))); fill(x, g - h, x, g - 1, M.STONE); }
    fill(mx - sci(100), g - HALL_H, mx + sci(100), g - 1, M.AIR);
    let top = 0; while (top < g && !(PW.mat.phase[PW.get(world, mx, top) & 63] >= PW.PHASE.POWDER)) top += 1;
    const spT = PW.units.spawnPoint(world, 'tank', mx, g - sci(30)), spM = PW.units.spawnPoint(world, 'mech', mx, g - sci(30)), spR = PW.units.spawnPoint(world, 'trooper', mx, g - sci(30));
    const rock = PW.units.spawnPoint(world, 'tank', mx, g - sci(150));
    const t = spT && T.create(world, { style: 'modern', x: spT.x, y: spT.y, facing: 1 });
    if (t) run(t, 1);
    const mm = spM && PW.mechs && PW.mechs.create(world, { x: spM.x + 0.5, y: spM.y, side: 'left', facing: 1 });
    const tr = spR && PW.troops && PW.troops.create(world, { x: spR.x + 0.5, y: spR.y, side: 'left', facing: 1 });
    const inRoom = (y) => y > g - HALL_H && y <= g;
    await view('n131-spawn-in-the-mountain', mx, g - sci(90), 4);
    check(spT && spT.y === g && t && inRoom(t.y) && !t.falling && spM && spM.y === g - 1 && mm && inRoom(mm.y) && spR && spR.y === g - 1 && tr && inRoom(tr.y) && rock === null && top < g - sci(200),
      `where a unit comes up - at its core spawner, in a base's hall cut into the rock (the ground's top ${g - top} cells over the hall's floor): a tank, a mech and a man are given the hall's floor (${spT ? g - spT.y : '-'}, ${spM ? g - 1 - spM.y : '-'}, ${spR ? g - 1 - spR.y : '-'} off it) and stand in the hall (${t ? g - Math.round(t.y) : '-'} / ${mm ? g - 1 - Math.round(mm.y) : '-'} / ${tr ? g - 1 - Math.round(tr.y) : '-'}), never on the rock over it; with only solid rock round the point, nothing - the deploy refused (${rock ? `${rock.x},${rock.y}` : 'none'})`);
    world.tanks.length = 0;
    if (world.mechs) world.mechs.length = 0;
    if (world.troops) world.troops.length = 0;
  }
}

// 4. What it costs: one tank's tick, and drawing it.
{
  const D = used.length ? used[0] : null;
  if (D) {
    // (by hand: a click on a building's roof drops nothing; a click drops one on the ground under
    // it, D drives it right, a click lays its gun)
    const house = world.buildings.find((b) => b.body && b.body.right - b.body.left > sci(40));
    const onRoof = house ? T.tool(world, Math.round((house.body.left + house.body.right) / 2), house.body.top - sci(10)) : null;
    const hx = D[0] + sci(320), hg = world.groundTop[hx];
    const h = T.tool(world, hx, hg - sci(150));
    const placed = !!h && Math.abs(h.y - hg) < 1 && T.held() === h;
    T.key({ code: 'KeyD' });
    run(h, 2.5);
    const drove = placed && h.facing === 1 && h.x > hx + sc(20);
    T.tool(world, h.x + sc(300), h.y - sc(140));
    run(h, 1.5);
    const laid = placed && h.target && h.elevation > 15 * deg, shot = placed && h.reload > 0;
    T.key({ code: 'KeyS' });
    check(house && !onRoof && placed && drove && laid && shot, `by hand: a click on a roof drops nothing (${!house ? 'no building' : onRoof ? 'a tank on the roof' : 'nothing'}), a click drops a tank on the ground under it (${placed ? 'on it' : 'not placed'}), D drives it off (${drove ? `${(h.x - hx).toFixed(0)} cells in 2.5 s` : 'did not'}), a click lays its gun on the spot (${laid ? `${(h.elevation / deg).toFixed(0)} deg up` : 'not laid'}) and fires (N102: ${shot ? 'loading the next' : 'not fired'})`);
    // (selected some other way - N78's selection - a tank is the one in hand: the keys drive it;
    // let go, the one in hand's gun goes back to level ahead and the keys drive none)
    const other = T.create(world, { style: 'asian', x: h.x + sc(260), y: world.groundTop[Math.round(h.x + sc(260))], facing: -1 });
    const took = T.hold(other) === other && T.held() === other && h.target === null;
    const keyed = T.key({ code: 'KeyA' }) && other.drive === -1 && h.drive === 0;
    T.aimAt(other, other.x - sc(300), other.y - sc(100));
    const let_go = T.hold(null) === null && T.held() === null && other.target === null && T.key({ code: 'KeyD' }) === false;
    check(took && keyed && let_go, `a tank selected by another hand (PW.tanks.hold) is the one in hand - the one before it let go, its gun level (${took}), the keys drive it (${keyed}) - and let go, its gun goes level and the keys drive none (${let_go})`);
    // (N102, the user's controls: it drives while D is held and stops when it is let go; a left
    // click lays its gun on the spot and fires the round it has up, a right click the other round)
    world.tanks = world.tanks.filter((q) => q === h);
    T.hold(h);
    T.aimAt(h, null);
    // (back where it was dropped, on the ground its drive off crossed: the hold tried on open ground -
    // quicker since 2026-12-07, its drive off took it to a ledge's brink, ?scale=1 seed 3)
    h.x = hx; h.v = 0; h.angle = 0; T.settle(world, h, 0);
    const hx0 = h.x;
    T.key({ code: 'KeyD', type: 'keydown' });
    run(h, 1.5);
    const went = h.x - hx0;
    T.key({ code: 'KeyD', type: 'keyup' });
    run(h, 2);
    const stopped = h.drive === 0 && Math.abs(h.v) < sc(1);
    const kinds = [], fireWas = PW.shots.fire;
    PW.shots.fire = function (w, spec) { if (spec.from === h) kinds.push(spec.kind); return fireWas.call(this, w, spec); };
    const up = h.ammo, theOther = up === 'he' ? 'ap' : 'he';
    T.click(world, h.x + sc(420), h.y - sc(60), 0);
    run(h, 2.5);
    T.click(world, h.x + sc(420), h.y - sc(60), 2);
    run(h, 4.5);
    PW.shots.fire = fireWas;
    T.hold(null);
    check(went > sc(20) && stopped && kinds.length === 2 && kinds[0] === up && kinds[1] === theOther && h.ammo === up,
      `by hand: it drives while D is held (${went.toFixed(0)} cells in 1.5 s) and stops when it is let go (${stopped}); a left click lays its gun and fires the round it has up (${kinds[0] || 'none'}), a right click the other round (${kinds[1] || 'none'}), its own still up (${h.ammo})`);
    world.tanks.length = 0;
    const t = T.create(world, { style: 'modern', x: D[0] + sci(120), y: world.groundTop[D[0] + sci(120)], facing: 1 });
    T.drive(t, 1);
    // (the best of a few batches: what it costs, not what else the machine is doing)
    const best = (batches, each, work) => { let min = Infinity; for (let b = 0; b < batches; b += 1) { const t0 = performance.now(); for (let k = 0; k < each; k += 1) work(); min = Math.min(min, (performance.now() - t0) / each); } return min; };
    const stepMs = best(6, 40, () => T.step(world, DT));
    T.aimAt(t, t.x + sc(300), t.y - sc(120));
    run(t, 1);
    const ms = {};
    for (const zoom of [1, 2, 4]) {
      const r = { ctx: document.createElement('canvas').getContext('2d'), world, camera: { x: t.x - 400 / zoom, y: t.y - 225 / zoom, zoom }, view: { width: 800, height: 450 } };
      for (let k = 0; k < 10; k += 1) T.draw(r);
      ms[zoom] = best(5, 12, () => T.draw(r));
    }
    perf(stepMs < 0.15 && ms[2] < 1.5, `a tank costs little: ${stepMs.toFixed(3)} ms a tick, ${ms[1].toFixed(2)} / ${ms[2].toFixed(2)} / ${ms[4].toFixed(2)} ms to draw at 1x / 2x / 4x`, '0.15 ms tick, 1.5 ms draw at 2x');
    world.tanks.length = 0;
  }
}
// 6. In the world's own towns (N72): a tank of a building's side drives through it, untouched; an
// enemy's tank rams a farm and shoves it over the way it drives; one ramming a tower smashes its
// ground floor and the tower stands. (Each from a causeway laid level at the building's grade, from
// whichever side of it no other building stands on.)
{
  const RUN = sci(140);
  // (which way it can be come at: the stretch beside it with no other's body in it)
  // (a foundation plate - Q14 - is the ground under the towers, no building in the run's way: its
  // body spans its whole compound, and taken for one every approach was barred, '0 towers' with
  // PW.PLATES on, s7)
  const approach = (b) => {
    for (const dir of [1, -1]) {
      const a = dir > 0 ? b.body.left - RUN : b.body.right + 1, z = a + RUN - 1;
      if (!world.buildings.some((o) => o && o !== b && !o.plate && o.body && o.body.right >= a && o.body.left <= z)) return { dir, a, z };
    }
    return null;
  };
  // (the hill and the works set into it there - a cut's retaining wall, its steps, a neighbour's
  // berm - cleared down to its grade: ground to a tank, they would stand in its way as the hill would)
  const causeway = (b, { a, z }) => {
    const gr = b.ground;
    for (let x = a; x <= z; x += 1) {
      for (let y = gr - sci(60); y < gr; y += 1) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setOwner(world, x, y, 0); PW.setLayer(world, 'deco', x, y, 0); }
      for (let y = gr; y <= gr + sci(6); y += 1) { PW.set(world, x, y, M.STONE, { quiet: true }); PW.setOwner(world, x, y, 0); }
    }
  };
  const frame = (b) => { let n = 0; for (let y = b.body.top; y < b.ground; y += 2) for (let x = b.body.left; x <= b.body.right; x += 2) if (PW.getOwner(world, x, y) === b.id) n += 1; return n; };
  const sideOf = (b) => b.faction || b.side;
  // (finished: not a site going up again - a causeway laid over a site's cells is a blow to it, and a
  // site struck lets go of what it put up ahead of its supports (N99): k=1 seed 3 on the hangar split,
  // a tower re-founded at t304 still growing at t1440 dropped its 215-up storey as the friend came)
  const whole = (b) => b && b.body && !b.ruined && !b.underConstruction && !b.site && sideOf(b) && b.ground && approach(b);
  // (the tallest last: a house a tank may shove over as it does a farm - a tower it can't)
  const towers = world.buildings.filter((b) => whole(b) && b.type === 'population').sort((a, b) => (a.ground - a.body.top) - (b.ground - b.body.top));
  const farm = world.buildings.find((b) => whole(b) && b.type === 'farm');
  // (driving at b from its open side until its nose is out through the far wall, or for secs)
  const through = (b, t) => (t.facing > 0 ? t.x + sc(58) > b.body.right : t.x - sc(58) < b.body.left);
  const drive = (b, side, secs, each) => {
    world.tanks.length = 0;
    const ap = approach(b);
    causeway(b, ap);
    const t = T.create(world, { style: 'modern', side, x: ap.dir > 0 ? ap.a + sci(60) : ap.z - sci(60), y: b.ground, facing: ap.dir });
    T.drive(t, ap.dir);
    for (let k = 0; k < secs * 60 && !through(b, t); k += 1) { pwApp.stepWorld(1); if (each) each(t); }
    return t;
  };
  // (one tower will do - its own side through it first, then another's ramming it: the world has 4 sites now)
  if (towers.length < 1 || !farm) check(false, `towers and a farm to drive at (${towers.length} towers, ${farm ? 1 : 0} farm)`);
  else {
    // (through its own side's tower)
    const own = towers[0], f0 = frame(own);
    const friend = drive(own, sideOf(own), 12);
    const passed = through(own, friend), f1 = frame(own);
    // (ramming an enemy's farm: shoved over the way it drives - its pieces let go a moment after it
    // fails going the tank's way, all told: their weight's speed along it in the second after - one
    // landing on the tank slides back off it, as off a car's roof: see pw-fragments' glance)
    const fails0 = (farm.failures || []).length;
    let shoved = null, dir = 0;
    const watch = (t) => {
      dir = t.facing;
      if (!shoved && (farm.failures || []).length > fails0) shoved = { reason: farm.failures[fails0], vx: 0, mean: 0, ticks: 0 };
      if (!shoved || shoved.ticks++ > 60) return;
      let m = 0, mv = 0;
      for (const p of (world.fragments ? world.fragments.list : [])) if (p.owner === farm.id) { shoved.vx = Math.max(shoved.vx, p.vx * dir); m += p.mass; mv += p.mass * p.vx * dir; }
      // (the most they go the tank's way, all told: shoved over that way they do, a farm falling back on
      // the tank never; what they do after - the wreck sliding back down a plate's ramp it landed on,
      // the Large world with plates, ?scale=2 seed 7 - is not the shove. The user's question H)
      if (m && mv / m > shoved.mean) shoved.mean = mv / m;
    };
    const raider = drive(farm, 'raiders', 10, watch);
    for (let k = 0; k < 60 * 3; k += 1) { pwApp.stepWorld(1); watch(raider); }
    await view('tank-shoves-farm', (farm.body.left + farm.body.right) / 2, farm.ground - sci(60), 5);
    // (ramming an enemy's tower: its ground floor smashed, the tower standing)
    const tower = towers[towers.length - 1], tf0 = (tower.failures || []).length;
    const rammer = drive(tower, 'raiders', 14);
    pwApp.stepWorld(60 * 2);
    const towerFell = (tower.failures || []).slice(tf0).includes('swept');
    const how = towerFell ? (tower.failed || []).filter((f) => f.reason === 'swept').pop() : null;
    world.tanks.length = 0;
    // (none of the tower's cells crushed by it - though the town may build on while it drives; the
    // cells it smashes a count over an area: over k^2)
    // (THE LAYERS' CONTRACT, 12-12: in the towns too, every hull passes every building its
    // own way - no farm is shoved, no ground floor smashed, every tower stands. The flag-off
    // ram-and-shove retires with the user's rule, logged with the flip.)
    check(passed && !friend.rammed && f1 >= f0 && !shoved && !(rammer.rammed > 0) && !towerFell,
      `in the world's towns: a tank of a tower's side drives right through it (${passed ? 'its nose out through the far wall' : `stopped short: ${friend.blocked}`}, ${friend.rammed || 0} of its cells crushed); an enemy's rams a farm and shoves it over the way it drives (${shoved ? `${shoved.reason}, its pieces going ${shoved.mean.toFixed(0)} cells/s the tank's way all told at the most, the fastest ${shoved.vx.toFixed(0)}` : 'it stood'}); one ramming a tower (${tower.ground - tower.body.top} cells tall) smashes ${rammer.rammed || 0} cells of its ground floor and the tower stands (${towerFell ? `it went over: pushed ${how && how.push} against ${how && how.holds}, ${how && tower.ground - how.y} up, ${how && how.load} over it` : 'standing'})`);
  }
}
// 7. Riders (the user's 12-13 lake ruling): a man waiting for a ride (hopFor) at a pond deeper than he
// wades, not deeper than a tank fords, gets on a tank of his side going his way as it comes by, sits on
// its back deck carried with it - his seat on its roof, his feet hanging under it - across, and gets off
// on dry ground past the far shore, unhurt, never in the water; a man aboard a tank that is destroyed is
// thrown off it alive; a match's tank's crew bail out of it, each alive or lost (two in all).
{
  const D = site(800), U = PW.troops;
  if (!D || !U || !U.board) check(false, 'a stretch of the wilds for the riders, and the riders in');
  else {
    const { x0, g } = D, A = x0 + sci(320), B = x0 + sci(480), DEPTH = U.HEIGHT + 4;
    for (let x = A; x <= B; x += 1) { const d = Math.min(DEPTH, x - A + 1, B - x + 1); for (let y = g; y < g + d; y += 1) PW.set(world, x, y, M.WATER, { quiet: true }); }
    PW.rebuildGroundTop(world);
    world.troops = [];
    const m = U.create(world, { x: A - sci(24) + 0.5, y: g - 1, side: 'left', facing: 1 });
    m.hopFor = { past: B, dir: 1, until: (world.tick || 0) + 60 * 60 };
    const t = T.create(world, { style: 'modern', x: x0 + sci(110), y: g, facing: 1, side: 'left' });
    t.game = { side: 'left', base: 0, born: 0 };
    T.drive(t, 1);
    let rode = false, sat = true, wet = false;
    run(t, 14, () => {
      if (m.aboard) { rode = true; const [sx, sy] = T.seatAt(t, m.aboard.seat); if (Math.abs(m.x - sx) > 1 || m.y !== Math.round(sy)) sat = false; }
      else if (m.swim || (m.deep || 0) > 0.05) wet = true;
    });
    const across = !m.aboard && m.x > B && m.onGround && !m.dead && m.hp === 100;
    // (a second man on its deck, and the tank destroyed under him; its crew out of it)
    const m2 = U.create(world, { x: t.x + 0.5, y: g - 1, side: 'left', facing: 1 });
    const on2 = U.board(world, m2, t);
    const b0 = T.stats.bailed || 0, l0 = T.stats.crewLost || 0;
    T.hurt(world, t, 10000, 'ap');
    run(t, 3);
    const out = (T.stats.bailed || 0) - b0, lost = (T.stats.crewLost || 0) - l0;
    const crew = world.troops.filter((u) => u.game && u.game.crew && !u.dead).length;
    check(rode && sat && !wet && across && on2 && !m2.aboard && !m2.dead && out + lost === 2 && crew === out,
      `riders: a man waiting at a pond ${DEPTH} deep (he wades ${Math.floor(U.WADE_TO * U.HEIGHT)}, a tank fords ${T.DEEP}) ${rode ? 'got on a tank going his way' : 'never got on'}${rode ? `, sat in his seat all the way (${sat})` : ''}, ${wet ? 'WAS IN THE WATER' : 'never in the water'}, and ${across ? `got off past the far shore, ${(m.x - B).toFixed(0)} cells on, unhurt` : `ended at ${(m.x - B).toFixed(0)} from the far shore, aboard ${!!m.aboard}, hp ${m.hp}`}; a man aboard (${on2}) a tank destroyed under him: thrown off (${!m2.aboard}), alive (${!m2.dead}); its crew: ${out} bailed out, ${lost} lost`);
    world.tanks.length = 0; world.troops = [];
  }
}
// 8. Wrecks never stack (WGM's s7 probe, 12-14: hulls shot up at a choke stood on each other in towers
// 25-52 rows tall on its plates' edges): a tank destroyed on top of another's wreck does not stand on it
// - its wreck crumples off as metal debris round the one under it; destroyed on bare ground, it lies
// there as a wreck, as before.
{
  const D = site(500);
  if (!D || !world.fragments) check(false, 'a stretch of the wilds for the wrecks');
  else {
    const { x0, g } = D, mid = x0 + sci(250), H0 = sci(12);
    const count = (y0, y1) => { let w = 0, d = 0; for (let x = x0; x <= x0 + sci(500); x += 1) for (let y = y0; y < y1; y += 1) { const id = PW.get(world, x, y) & 63; if (id === M.WRECK) w += 1; if (id === M.DEBRIS) d += 1; } return { w, d }; };
    // (an old wreck: a block of hull the width of a tank, H0 high, on the course)
    for (let x = mid - sci(50); x <= mid + sci(50); x += 1) for (let y = g - H0; y < g; y += 1) PW.set(world, x, y, M.WRECK, { quiet: true });
    PW.rebuildGroundTop(world);
    const before = count(g - sci(80), g - H0);
    const t = T.create(world, { style: 'modern', x: mid, y: g - H0, facing: 1 });
    T.hurt(world, t, 10000, 'blast');
    pwApp.stepWorld(60 * 8);
    const onTop = count(g - sci(80), g - H0), spilled = (world.fragments.stats.wrecksSpilled || 0);
    // (and one destroyed on bare ground lies as a wreck)
    const t2 = T.create(world, { style: 'modern', x: x0 + sci(60), y: g, facing: 1 });
    T.hurt(world, t2, 10000, 'blast');
    pwApp.stepWorld(60 * 8);
    let lone = 0;
    for (let x = x0; x <= x0 + sci(140); x += 1) for (let y = g - sci(30); y < g; y += 1) if ((PW.get(world, x, y) & 63) === M.WRECK) lone += 1;
    // (and three stood on one another - a group's tanks at one spot - destroyed in the one tick; and one
    // destroyed pitched steeply, as on a hump's face, its hull on end: no column of wreck taller than a
    // lying hull's and its turret's - what stood over that spilled as debris. Towers of wreck 16-27 rows
    // tall stood on s7's left town plates at minute 10-20, 12-15)
    const tallest = (xa, xb) => { let best = 0; for (let x = xa; x <= xb; x += 1) { let run = 0; for (let y = g - sci(80); y < g; y += 1) { if ((PW.get(world, x, y) & 63) === M.WRECK) { run += 1; best = Math.max(best, run); } else run = 0; } } return best; };
    const oneTall = tallest(x0, x0 + sci(140)), trimmed0 = world.fragments.stats.wrecksTrimmed || 0;
    const xs = x0 + sci(300), three = [0, 1, 2].map(() => T.create(world, { style: 'modern', x: xs, y: g, facing: 1 }));
    for (const tt of three) T.hurt(world, tt, 10000, 'blast');
    pwApp.stepWorld(60 * 8);
    const stackTall = tallest(xs - sci(80), xs + sci(80));
    const xe = x0 + sci(440), onEnd = T.create(world, { style: 'modern', x: xe, y: g, facing: 1 });
    onEnd.angle = -1.3;
    T.hurt(world, onEnd, 10000, 'blast');
    pwApp.stepWorld(60 * 8);
    const endTall = tallest(xe - sci(60), xe + sci(60)), trimmed = (world.fragments.stats.wrecksTrimmed || 0) - trimmed0;
    // (crumpled off: what of it stays on the old wreck no more than a twentieth of what one lying on bare ground
    // keeps - a handful of cells, not a hull. Under sci(10) flat it was a coin's toss of the debris: 6 left on
    // s7's five-mountain world with the one core rule, its wreck 300 cells and more - PS, 12-19)
    check(spilled >= 1 && onTop.w - before.w <= Math.max(sci(10), lone * 0.05) && lone > 50 / (K * K) && stackTall <= oneTall + sci(8) && endTall <= oneTall + sci(8),
      `wrecks never stack: a tank destroyed on another's wreck ${H0} rows high left ${onTop.w - before.w} cells of wreck on it (it crumpled off: ${spilled} spilled, ${onTop.d - before.d} cells of debris lying over the old one's height); one destroyed on bare ground lies as a wreck (${lone} cells, ${oneTall} rows tall); three stood on one another destroyed together leave wreck ${stackTall} rows tall at most; one destroyed on end, ${endTall} (${trimmed} cells spilled off the tops)`);
    world.tanks.length = 0;
  }
}
// 9. Its blade (the user's, 12-14: tanks push forward and flatten the debris in front of them): the
// same heap in its way, the blade on - its nose pushes the heap on ahead and spreads it, going at half
// its pace as it pushes, and it drives on past where the heap stood; there it leaves a layer no more than
// a few cells deep; none of the heap lost - what it pushed lies loose ahead of it, the rest packed or
// thrown out behind (every cell of debris and rubble on the course counted, the world stepped on 4 s
// after it stops); and only loose stuff moved - the stone of the course is as it was.
{
  const D = site(800);
  if (!D) check(false, 'a stretch of the wilds for the heap to push');
  else {
    const { x0, g } = D, hx = x0 + sci(260), x1 = x0 + sci(800);
    let heap = 0;
    for (let x = hx - sci(40); x <= hx + sci(40); x += 1) for (let y = g - sci(20) + Math.round(Math.abs(x - hx) / 2); y < g; y += 1) { PW.set(world, x, y, M.DEBRIS, { quiet: true }); heap += 1; }
    const count = () => { let d = 0, r = 0, s = 0; for (let x = x0; x <= x1; x += 1) for (let y = g - sci(80); y < g + sci(6); y += 1) { const id = PW.get(world, x, y) & 63; if (id === M.DEBRIS) d += 1; else if (id === M.RUBBLE) r += 1; else if (id === M.STONE && y >= g) s += 1; } return { d, r, s }; };
    const c0 = count();
    if (PW.tanks) await view('tank-plow-before', hx, g - sci(30), 6);
    const t = T.create(world, { style: 'asian', x: x0 + sci(110), y: g, facing: 1 });
    T.drive(t, 1);
    let pushing = 0, slowest = Infinity, top = 0, shotMid = false;
    for (let k = 0; k < 20 * 60; k += 1) {
      run(t, DT);
      // (the bow wave - the user's 12-19, item 50: what the blade takes rolls on ahead a moment in the air
      // and lands to be pushed again - the particles stepped with the tank, as the world steps them)
      if (world.particles) world.particles.step(DT);
      if (t.plowLoad > 0 && t.x < hx + sci(40)) { pushing += 1; slowest = Math.min(slowest, Math.abs(t.v)); }
      if (t.x > hx + sci(40) + sci(140)) T.drive(t, 0);
      // (and a picture of it pushing: its middle at the heap's foot)
      if (!shotMid && t.x >= hx - sci(40)) { shotMid = true; await view('tank-plow-pushing', hx, g - sci(30), 6); }
    }
    const past = t.x - (hx + sci(40));
    // (where the heap stood: how deep what is left there lies)
    for (let x = hx - sci(40); x <= hx + sci(40); x += 1) for (let y = g - sci(30); y < g; y += 1) { const id = PW.get(world, x, y) & 63; if (id === M.DEBRIS || id === M.RUBBLE) { top = Math.max(top, g - y); break; } }
    // (all of it: what lies on the course - pushed on, packed - and what its tracks threw out behind it,
    // in the air yet: only the tanks were stepped. Then the world stepped on, that it lands - more may
    // come down on the course from elsewhere then, as in 5b - and lies loose behind it)
    // (the particles stepped with it, what it threw out behind and rolled on ahead has landed: all on the course)
    const c1 = count(), all0 = c0.d + c0.r, all1 = c1.d + c1.r;
    pwApp.stepWorld(60 * 4);
    await view('tank-plow-after', hx + sci(120), g - sci(30), 6);
    check(past > sci(100) && pushing > 0 && slowest < T.VMAX * 0.8 && top <= sci(6) && Math.abs(all1 - all0) <= Math.max(2, all0 * 0.01) && c1.s === c0.s && (t.plowed || 0) > 100 / (K * K),
      `its blade pushes the heap on and spreads it: a heap 20 cells high (${heap} cells) - ${t.plowed || 0} cells pushed on ahead, at ${Number.isFinite(slowest) ? (slowest / T.VMAX * 100).toFixed(0) : '-'}% of its top speed at the slowest pushing; it drove on ${past.toFixed(0)} past where the heap stood, leaving a layer ${top} cells deep there; none of it lost: ${all0} cells of debris and rubble on the course before, ${all1} after (${c1.d} loose, ${c1.r} packed, ${t.spilled || 0} thrown out behind it); the course's stone ${c1.s === c0.s ? 'untouched' : `CHANGED ${c0.s} -> ${c1.s}`}`);
    world.tanks.length = 0;
  }
}

// 10. Its gunner fires (the user's A, 12-14): kneeling on its turret, a manned tank's gunner fires his
// machine gun - a rifleman's round, rate and reach - at an enemy soldier in sight and brings him down;
// never at a man of his own side, an enemy tank, a crouched man who has not fired, nor through a rider
// on his own back deck (an enemy behind it, past the riders: they come to no harm); flags=TANK_GUNNER:0
// - PW.TANK_GUNNER false - and he fires none.
{
  const D = site(800), U = PW.troops;
  if (!D || !U || !U.board || !T.gunnerAt) check(false, 'a stretch of the wilds for the gunner, and the gunner in');
  else {
    const { x0, g } = D, at = x0 + sci(300), S = T.stats;
    const fired = () => S.gunnerFired || 0;
    const tank = () => { const t = T.create(world, { style: 'modern', x: at, y: g, facing: 1, side: 'left' }); t.game = { side: 'left', base: 0, born: 0 }; return t; };
    const man = (dx, side, spec = {}) => { const m = U.create(world, { x: at + dx + 0.5, y: g - 1, side, facing: dx > 0 ? -1 : 1 }); Object.assign(m, spec); return m; };
    const trial = (lay, secs = 6) => { world.tanks.length = 0; world.troops = []; const t = tank(), r = lay(t) || {}, f0 = fired(); run(t, secs); r.t = t; r.fired = fired() - f0; return r; };
    // (an enemy rifleman 250 cells ahead, standing in the open)
    const foe = trial(() => ({ m: man(sci(250), 'right') }));
    // (one of his own there; an enemy crouched there who has not fired; an enemy tank there; and the enemy rifleman with the gunner off)
    const own = trial(() => ({ m: man(sci(250), 'left') }));
    const hid = trial(() => ({ m: man(sci(250), 'right', { crouch: true }) }));
    const armour = trial(() => { const e = T.create(world, { style: 'asian', x: at + sci(300), y: g, facing: -1, side: 'right' }); return { e }; });
    PW.TANK_GUNNER = false;
    const off = trial(() => ({ m: man(sci(250), 'right') }));
    PW.TANK_GUNNER = true;
    // (two riders on its back deck, an enemy 250 cells behind it - past them)
    const back = trial((t) => { const r1 = man(-sci(10), 'left'), r2 = man(-sci(20), 'left'); const on = U.board(world, r1, t) && U.board(world, r2, t); return { m: man(-sci(250), 'right'), riders: [r1, r2], on }; }, 6);
    const ridersOk = back.on && back.riders.every((r) => !r.dead && r.hp === 100);
    check(foe.fired > 0 && (foe.m.dead || foe.m.hp < 100) && own.fired === 0 && own.m.hp === 100 && hid.fired === 0 && armour.fired === 0 && off.fired === 0 && off.m.hp === 100 && ridersOk,
      `its gunner fires: at an enemy rifleman 250 cells ahead ${foe.fired} rounds in 6 s (he is ${foe.m.dead ? 'dead' : `at ${foe.m.hp.toFixed(0)}`}); at a man of his own side ${own.fired}; at an enemy crouched who has not fired ${hid.fired}; at an enemy tank ${armour.fired}; turned off (TANK_GUNNER false) ${off.fired}; an enemy behind it past two riders on its deck: ${back.fired} rounds, the riders ${ridersOk ? 'unhurt' : `HURT: ${back.riders.map((r) => (r.dead ? 'dead' : r.hp.toFixed(0))).join(', ')} (aboard ${back.on})`}, the enemy ${back.m.dead ? 'dead' : `at ${back.m.hp.toFixed(0)}`}`);
    // (the picture: the gunner firing at a rifleman ahead)
    {
      world.tanks.length = 0; world.troops = [];
      const t = tank(); man(sci(250), 'right');
      // (at his first round)
      const f0 = fired();
      for (let q = 0; q < 6 * 60 && fired() === f0; q += 1) run(t, DT);
      await view('tank-gunner', at + sci(125), g - sci(40), 4);
    }
    world.tanks.length = 0; world.troops = [];
  }
}
// 11. Humps (the user's, 12-14, from their screenshot): what stands over a pocket in its way lower than
// its hull, its top no higher than it climbs, it rides over - as round 2's tanks met them, each of
// which stood a column of them 'no room' for minutes: a crust of a road's bed a row over the ground, a
// tuft of grass left hanging 5 rows up, a lump of rubble over a hollow, a pipe's casing bared (a ring,
// hollow), a plate's deck over a cavity blown under it 8 rows high. (A hump narrower than its hull is
// pitched over up to its normal climb only - the user's 12-14 answer, old 21 / new 17 - so the stub of
// wall a row short of a DROP high, 10 wide, is a face now: see faces.) Each on
// a course of its own, driven at full drive: it goes over every one; and a road's bed hanging over the
// ground past a dip, too high to ride onto from the dip's floor, too low to pass under, it breaks. With
// flags=TANK_HUMPS:0 - PW.TANK_HUMPS false - each is a roof over the pocket again, 'no room', the stub
// a face, 'too steep'.
// A stub higher than a DROP, and one as high but wider than its hull, stay faces: 'too steep' either way.
{
  const V = site(800);
  if (!V) check(false, 'a stretch of the wilds for the humps');
  else {
    const hx = V.x0 + sci(420), g = V.g;
    const course = (lay) => {
      fill(V.x0, g - sci(170), V.x0 + sci(800), g - 1, M.AIR);
      fill(V.x0, g, V.x0 + sci(800), g + sci(60), M.STONE);
      lay();
      PW.rebuildGroundTop(world);
      const t = T.create(world, { style: 'modern', x: V.x0 + sci(120), y: g, facing: 1 });
      T.drive(t, 1);
      let k = 0, still = 0, lastX = t.x, why = '';
      for (; k < 60 * 20 && t.x < V.x0 + sci(700) && still < 120; k += 1) {
        T.step(world, DT);
        if (t.blocked) why = t.blocked;
        still = Math.abs(t.x - lastX) < sc(0.05) ? still + 1 : 0;
        lastX = t.x;
      }
      const r = { over: t.x >= V.x0 + sci(700), why: t.blocked || why, at: Math.round(t.x - hx), secs: k * DT };
      world.tanks.length = 0;
      return r;
    };
    // (rows over the ground in whole cells at any scale: a pocket of `gap` rows under `thick` rows of it)
    const R = M.RUBBLE, ROAD = M.ROADBED ?? M.ASPHALT, slab = (x0, x1, gap, thick, m) => fill(x0, g - gap - thick, x1, g - gap - 1, m);
    const cases = {
      // (its crust two rows thick, a row of pocket under it)
      'a road bed\'s crust a row over the ground': () => slab(hx - sci(30), hx + sci(30), 1, Math.max(2, bci(6)), ROAD),
      'a tuft of grass 5 rows up': () => slab(hx, hx + 1, Math.max(4, bci(14)), 1, M.GRASS),
      // (a slab of rubble on a stub of it, the hollow under it open towards the tank)
      'a lump of rubble over a hollow': () => { slab(hx - sci(24), hx + sci(24), Math.max(3, bci(10)), Math.max(1, bci(4)), R); slab(hx + sci(20), hx + sci(24), 0, Math.max(3, bci(10)), R); },
      // (a pipe's casing - top and bottom, its far end shut - its open end towards the tank)
      'a pipe\'s casing bared': () => { slab(hx - sci(20), hx + sci(20), 0, Math.max(5, bci(16)), M.STONE); slab(hx - sci(20), hx + sci(18), 1, Math.max(3, bci(10)), M.AIR); },
      // (a deck over a cavity 8 rows high, the ground on at its height past it - thicker than a crust
      // it breaks, as a plate's deck is: see pw-tank's breaks)
      'a plate\'s deck over a cavity': () => { slab(hx - sci(60), hx + sci(60), Math.max(8, bci(26)), bci(8) + 1, M.CONCRETE); slab(hx + sci(60) + 1, hx + sci(120), 0, Math.max(8, bci(26)) + bci(8) + 1, M.STONE); },
      // (the narrow stub a row short of a DROP high is a FACE now: the user's 12-14 answer lowered the
      // pitch limit to its normal climb, old 21 / new 17 - see faces)
      // (a road's bed hanging 9 rows over the ground past a dip 12 deep - from the dip's floor its top
      // higher than it climbs, under it too little room: its hull breaks it)
      'a road\'s bed hanging over the ground past a dip': () => { fill(hx - sci(60), g, hx - 1, g + 11, M.AIR); slab(hx - sci(10), hx + sci(60), 9, 2, ROAD); },
    };
    // (what each is with the humps off: a roof - or a face)
    const offWhy = (n) => (n.startsWith('a stub') ? 'too steep' : 'no room');
    const faces = {
      'a stub of wall a row short of a DROP high, 10 wide - over its climb (the user\'s 17)': () => slab(hx, hx + sci(20), 0, T.DROP - 1, M.STONE),
      'a stub higher than a DROP': () => slab(hx, hx + sci(20), 0, T.DROP + 3, M.STONE),
      'a stub a DROP high, wider than its hull': () => slab(hx, hx + sci(120), 0, T.DROP - 1, M.STONE),
    };
    const on = {}, off = {};
    for (const [name, lay] of Object.entries(cases)) on[name] = course(lay);
    const h0 = PW.TANK_HUMPS;
    PW.TANK_HUMPS = false;
    for (const [name, lay] of Object.entries(cases)) off[name] = course(lay);
    PW.TANK_HUMPS = h0;
    const walls = {};
    for (const [name, lay] of Object.entries(faces)) walls[name] = course(lay);
    const say = (r) => (r.over ? `over in ${r.secs.toFixed(1)} s` : `stopped '${r.why}' ${r.at} from it`);
    check(Object.values(on).every((r) => r.over) && Object.entries(off).every(([n, r]) => !r.over && r.why === offWhy(n)) && Object.values(walls).every((r) => !r.over && r.why === 'too steep'),
      `humps it rides over: ${Object.keys(cases).map((n) => `${n} - ${say(on[n])} (TANK_HUMPS off: ${say(off[n])})`).join('; ')}; faces it stops at: ${Object.keys(faces).map((n) => `${n} - ${say(walls[n])}`).join('; ')}`);
    // (pictures: going up over the pipe's casing, and over the stub of wall - pitched on it)
    for (const [name, shot, at] of [['a pipe\'s casing bared', 'tank-hump-pipe', -sci(10)]]) {
      course(cases[name]);
      const t = T.create(world, { style: 'modern', x: V.x0 + sci(120), y: g, facing: 1 });
      T.drive(t, 1);
      for (let k = 0; k < 60 * 20 && t.x < hx + at; k += 1) T.step(world, DT);
      await view(shot, hx, g - sci(30), 6);
      world.tanks.length = 0;
    }
  }
}
pwApp.setPaused(false);
return { checks, shots: shots.length };
