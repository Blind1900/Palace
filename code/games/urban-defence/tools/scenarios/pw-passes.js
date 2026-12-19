// OVER THE TOP (the user's 12-18, Checklist turn 270: 'remove highway tunnels from non-center mountains -
// units will have to travel over them instead'). Every mountain off the centre:
//  1. is marked crossed over the top (m.over: pw-troops' crest bar spares it - N124 is the centre's alone);
//  2. has no road through it - no bore, no cut, no portal - and no troops' drift pass;
//  3. a man's plan crosses it over the top, from out past one foot to out past the other, both ways;
//  4. a tank drives over it, both ways (PS's drivable: the hull's own climb, descent and step).
// (before 12-18 this suite asked the opposite - a troops' pass under every crest line, PS's ask of 12-15)
// --page=pixel-world.html --params=mode=game&start=versus&side=left&det=1&towns=1&seed=N
const { world } = pwApp;
const out = [];
pwApp.stepWorld(120);
const L = world.layout;
if (!L || !L.mountains || !Number.isFinite(L.baseY)) return { checks: ['FAIL no layout mountains'] };
if (PW.SIDE_TUNNELS) return { checks: ['INFO PW.SIDE_TUNNELS: the old passes - does not apply'] };
const k = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => Math.max(1, Math.round(n / k));
const sides = L.mountains.filter((m) => !m.centre);
const span = (m) => [Math.max(8, Math.round(m.x - m.half)), Math.min(world.width - 9, Math.round(m.x + m.half))];
const centre = L.mountains.find((m) => m.centre);
const inCentre = (t) => centre && t.a <= centre.x + centre.half && t.b >= centre.x - centre.half;
// (a range is longer than one plan's search reaches - a thousand columns and 300 rows of climb: the plan
// then ends at its nearest place to the goal, and the man plans again from there, as he does walking it.
// So: up to HOPS plans, each from where the last one's way ends, each to get on)
const HOPS = 6;
let stopAt = '';   // (where the last failed plan ended, for the line below)
const reach = (fx, tx, side = 'left') => {
  let top = world.groundTop[fx];
  for (let x = fx - 3; x <= fx + 3; x += 1) top = Math.min(top, world.groundTop[x]);
  let x = fx + 0.5, y = top - 1;
  for (let h = 0; h < HOPS; h += 1) {
    const t = PW.troops.create(world, { x, y, side, style: 'modern', facing: Math.sign(tx - x) });
    const plan = PW.troops.goTo(world, t, tx, world.groundTop[tx] - 1);
    t.dead = true; const i = world.troops.indexOf(t); if (i >= 0) world.troops.splice(i, 1);
    if (plan && plan.reached) return true;
    const end = plan && plan.legs && plan.legs.length ? plan.legs[plan.legs.length - 1] : null;
    if (!end || Math.abs(tx - end.x) >= Math.abs(tx - x) - 4) { { const sx = Math.round(x); stopAt = ` stuck at ${sx},${Math.round(y)} (ground ${[-12, -6, 0, 6, 12, 18, 24].map((d) => world.groundTop[sx + d]).join("/")}; ${(world.buildings || []).filter((b) => b && b.body && b.body.left - 30 <= sx && b.body.right + 30 >= sx).map((b) => `#${b.id} ${b.plate ? "plate" : b.type} ${b.body.left}..${b.body.right}`).join(" ")})`; } return false; }   // (no way on)
    x = end.x + 0.5; y = end.y;
  }
  return false;
};
let marked = 0, clean = 0, men = 0, tanks = 0;
// (every man's plan first, on the land as made: the tank drives below step the world a minute and more each, the
// war goes on meanwhile, and a crater's face blown at a mountain's foot by then is the war's, not the ground's -
// s3's 14079 with the slope seats, a fresh rubble-lipped bowl, 12-19)
const sideOf = (m0, m1) => { const post = (world.outposts || []).find((p) => p.building && p.building.body && p.building.body.right >= m0 && p.building.body.left <= m1); return post && post.side !== 'neutral' ? post.side : 'left'; };
const walks = new Map();
for (const m of sides) {
  const [m0, m1] = span(m);
  const fa = Math.max(8, Math.round(m0 - 120 / k)), fb = Math.min(world.width - 9, Math.round(m1 + 120 / k));
  stopAt = '';
  const we = reach(fa, fb, sideOf(m0, m1)), ew = reach(fb, fa, sideOf(m0, m1));
  walks.set(m, { we, ew, stop: stopAt });
}
// (and the WAR held off while the hulls drive - both computers, the advance, the levy and the deploys stopped, the armies
// in the field stood down: the ground is judged, not the war. Eight drives step the world 6-12 minutes; a base wrecked next
// to s11's right range by then, its open cores' bursts, moved the ground the tank stopped on - PS's bisect, 12-19, agreed)
const match = pwApp.match && pwApp.match();
const held = match ? { ctl: Object.fromEntries(Object.entries(match.sides).map(([s, v]) => [s, v.controller])), auto: match.autoClock, rule: match.ruleClock } : null;
if (match) {
  for (const s of Object.values(match.sides)) s.controller = 'held';
  match.autoClock = 1e9; match.ruleClock = 1e9;
  for (const list of ['troops', 'tanks', 'mechs']) for (const u of world[list] || []) if (u.game && !u.dead) { u.dead = true; u.hp = 0; }
}
for (const m of sides) {
  const [m0, m1] = span(m);
  if (m.over) marked += 1;
  const roads = (world.roadTunnels || []).filter((t) => t.b >= m0 && t.a <= m1 && !inCentre(t));
  const drifts = (L.passes || []).filter((p) => Number.isFinite(p.a) && p.b >= m0 && p.a <= m1);
  if (!roads.length && !drifts.length) clean += 1;
  const fa = Math.max(8, Math.round(m0 - 120 / k)), fb = Math.min(world.width - 9, Math.round(m1 + 120 / k));
  // (walked and driven by the side whose base stands on the mountain, if one does - its guns hold their fire; its works pass its own
  // side; another side's men and hulls must break them, which is the war, not the ground)
  const post = (world.outposts || []).find((p) => p.building && p.building.body && p.building.body.right >= m0 && p.building.body.left <= m1);
  const tside = post && post.side !== 'neutral' ? post.side : 'left';
  const { we, ew, stop: stopAt } = walks.get(m);
  if (we && ew) men += 1;
  // (a REAL tank driven over it, not drivable's look-ahead model: with the five mountains a side's base dug
  // into a summit, drivable's strides read its buried rooms as the ground and stopped 'tunnel' where a hull
  // drives straight over - s7's 4366 and 14965, s3's 4108, 12-19)
  const drive = (from, to) => {
    const t = PW.tanks.create(world, { x: from, y: world.groundTop[from] - 1, side: tside, style: 'modern', facing: Math.sign(to - from) });
    if (world.tanks && !world.tanks.includes(t)) world.tanks.push(t);
    let best = Math.abs(to - t.x), still = 0, end = null;
    for (let s = 0; s < 90 && !end; s += 1) {
      PW.tanks.drive(t, Math.sign(to - t.x));
      // (the ground is judged, not the war: kept whole under fire, a second at a time)
      for (let q = 0; q < 6; q += 1) { t.hp = Math.max(t.hp, 1e6); pwApp.stepWorld(10); }
      const d = Math.abs(to - t.x);
      if (d < sci(20)) end = { ok: true };
      else if (t.dead) end = { ok: false, stop: { why: 'died', x: Math.round(t.x), y: Math.round(t.y) } };
      else if (d < best - 4) { best = d; still = 0; } else if ((still += 1) >= 10) end = { ok: false, stop: { why: t.blocked || 'held 10 s', x: Math.round(t.x), y: Math.round(t.y) } };
    }
    t.dead = true; const i = world.tanks ? world.tanks.indexOf(t) : -1; if (i >= 0) world.tanks.splice(i, 1);
    return end || { ok: false, stop: { why: 'out of time', x: 0, y: 0 } };
  };
  let tw = null, te = null;
  if (PW.tanks && PW.tanks.create) {
    tw = drive(fa, fb); te = drive(fb, fa);
    if (tw.ok && te.ok) tanks += 1;
  }
  const near = (sx) => ` (ground ${[-12, -6, 0, 6, 12].map((d) => world.groundTop[sx + d]).join('/')}; ${(world.buildings || []).filter((b) => b && b.body && b.body.left - 30 <= sx && b.body.right + 30 >= sx).map((b) => `#${b.id} ${b.plate ? 'plate' : b.type} ${b.body.left}..${b.body.right}`).join(' ')})`;
const why = (r) => (!r ? 'n/a' : r.ok ? 'over' : `stopped ${r.stop.why} at ${r.stop.x},${r.stop.y}${near(r.stop.x)}`);
  out.push(`m ${Math.round(m.x)} [${m0},${m1}] h ${Math.round(m.height)}: ${roads.length} road(s)${roads.map((t) => ` #${t.id} ${t.a}..${t.b}`).join('')}, ${drifts.length} drift(s); man W->E ${we ? 'reached' : 'NOT'}, E->W ${ew ? 'reached' : 'NOT'}${we && ew ? '' : stopAt}; tank W->E ${why(tw)}, E->W ${why(te)}`);
}
if (match && held) { for (const [s, c] of Object.entries(held.ctl)) match.sides[s].controller = c; match.autoClock = held.auto; match.ruleClock = held.rule; }
const n = sides.length;
return {
  checks: [
    `${n > 0 ? 'PASS' : 'FAIL'} the world has mountains off the centre (${n})`,
    `${marked === n ? 'PASS' : 'FAIL'} every one is crossed over the top - m.over, no crest bar (${marked}/${n})`,
    `${clean === n ? 'PASS' : 'FAIL'} no road, cut, portal or drift through any of them (${clean}/${n})`,
    `${men === n ? 'PASS' : 'FAIL'} a man's plan crosses every one over the top both ways (${men}/${n})`,
    `${tanks === n ? 'PASS' : 'FAIL'} a tank drives over every one both ways (${tanks}/${n})`,
    ...out.map((t) => `INFO ${t}`),
  ],
};
