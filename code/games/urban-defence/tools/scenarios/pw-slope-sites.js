// BUILDINGS ON SLOPES KEEP THE WAY (the user's 12-18, Checklist turn 275: 'buildings on top of mountains
// create inaccessible terrain for units to pass by - when buildings generate over sloped terrain keep the
// original land shape so units can cross'). Ten minutes into a match, every building standing where the land
// as generated (surface0) was a slope - a mean grade over GRADE under its body and a little round it - off
// the centre massif (crossed through it, by its highway and maze):
//  1. none stands on a side mountain's slope (turn 270: those ranges are crossed over the top);
//  2. a man's plan crosses past each site, from REACH before it to REACH after it, both ways;
//  3. a tank (PS's drivable) drives past each site both ways.
// --page=pixel-world.html --params=mode=game&start=watch&det=1
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => Math.max(1, Math.round(n / K));
for (let s = 0; s < 60; s += 1) pwApp.stepWorld(600);
const L = world.layout, W = world.width;
const s0 = world.surface0 || world.groundTop;
const GRADE = 0.35, REACH = sci(400), HOPS = 6, MAX_SITES = 14;
const centre = (L.mountains || []).find((m) => m.centre);
const inCentre = (x) => centre && Math.abs(x - centre.x) <= centre.half;
const sides = (L.mountains || []).filter((m) => m.over);
const grade = (x0, x1) => { let r = 0, n = 0; for (let x = x0; x + 8 <= x1; x += 4) { r += Math.abs(s0[x + 8] - s0[x]) / 8; n += 1; } return n ? r / n : 0; };
const onSideSlope = (x0, x1) => sides.some((m) => {
  const m0 = Math.round(m.x - m.half), m1 = Math.round(m.x + m.half);
  if (x1 < m0 || x0 > m1) return false;
  for (let x = Math.max(x0, m0); x <= Math.min(x1, m1); x += 2) if (s0[x] < Math.min(s0[m0], s0[m1]) - sci(32)) return true;
  return false;
});
const blds = (world.buildings || []).filter((b) => b && b.body && !b.ruined && !b.dismantled && !b.takenUp && !b.plate && b.body.right > b.body.left && b.body.left > REACH && b.body.right < W - REACH);
const sites = [];
for (const b of blds) {
  const x0 = b.body.left - sci(20), x1 = b.body.right + sci(20);
  if (inCentre(x0) || inCentre(x1)) continue;
  const g = grade(x0, x1);
  if (g < GRADE) continue;
  if (sites.some((s) => Math.abs(s.x - (x0 + x1) / 2) < REACH / 2)) continue;   // (one site a stretch: neighbours share the way)
  sites.push({ b, x: Math.round((x0 + x1) / 2), x0, x1, g });
}
// (a MILITARY base may dig into a side slope - the user's answer A, 12-19; towns, farms and capitals not)
const onSide = sites.filter((s) => onSideSlope(s.x0, s.x1) && s.b.type !== 'military' && s.b.kind !== 'military');
check(onSide.length === 0, `1. no town, farm or capital building stands on a side mountain's slope (${onSide.map((s) => `#${s.b.id} ${s.b.type || s.b.kind}@${s.x}`).join(' ') || 'none'})`);
// (the site's own side walks it: a side passes its own buildings, not the enemy's - the user's lane rule B;
// a neutral town is crossed by both, read as the left's)
const sideOf = (b) => { const st = (world.settlements || []).find((q) => q.buildings && q.buildings.includes(b)); const s = (st && st.side) || b.faction || b.side; return s === 'right' ? 'right' : 'left'; };
const reach = (fx, tx, side) => {
  let x = fx + 0.5, y = world.groundTop[fx] - 1;
  for (let h = 0; h < HOPS; h += 1) {
    const t = PW.troops.create(world, { x, y, side, style: 'modern', facing: Math.sign(tx - x) });
    const plan = PW.troops.goTo(world, t, tx, world.groundTop[tx] - 1);
    t.dead = true; const i = world.troops.indexOf(t); if (i >= 0) world.troops.splice(i, 1);
    if (plan && plan.reached) return true;
    const end = plan && plan.legs && plan.legs.length ? plan.legs[plan.legs.length - 1] : null;
    if (!end || Math.abs(tx - end.x) >= Math.abs(tx - x) - 4) return false;
    x = end.x + 0.5; y = end.y;
  }
  return false;
};
const tested = sites.slice(0, MAX_SITES);
let men = 0, tanks = 0;
const lines = [];
for (const s of tested) {
  const a = Math.max(8, s.x0 - REACH), b = Math.min(W - 9, s.x1 + REACH);
  const side = sideOf(s.b);
  const we = reach(a, b, side), ew = reach(b, a, side);
  if (we && ew) men += 1;
  const tw = PW.tanks.drivable(world, a, world.groundTop[a], 1, b - a, { side }), te = PW.tanks.drivable(world, b, world.groundTop[b], -1, b - a, { side });
  if (tw.ok && te.ok) tanks += 1;
  const why = (r) => (r.ok ? 'past' : `${r.stop.why} at ${r.stop.x},${r.stop.y}`);
  lines.push(`#${s.b.id} ${side[0]} ${s.b.kind || s.b.type || ''} ${s.b.body.left}..${s.b.body.right} grade ${s.g.toFixed(2)}: man ${we ? 'E' : '-'}${ew ? 'W' : '-'}, tank E ${why(tw)}, W ${why(te)}`);
}
info(`slope sites ${sites.length} (tested ${tested.length}): ${lines.join(' | ')}`);
// 4. THE SLOPE SEAT (the user's 12-19, turns 308/316): a lot seated on a slope stands on stilts in the back,
// no flat plate - under its body the walk is the land's own line within OFF_MAX rows, and no face there over a
// hull's ledge that the land as generated did not have
const OFF_MAX = sci(16), LEDGE = sci(21), HEAD = sci(24);
const seats = [];
for (const c of (world.capitalGrowth && world.capitalGrowth.cities) || []) for (const l of [c.main, ...c.rings.left, ...c.rings.right]) {
  const b = l && l.placed && l.seat && l.seatLine ? world.buildings[l.owner - 1] : null;
  if (b && b.body && !b.ruined && !b.dismantled) seats.push({ b, c, line: l.seatLine });
}
// (the WALK at x: the first solid near the land's line with a man's height open over it - the building's
// own conduit through its body, high over the slope, is a roof over the walk, not the walk)
const walkAt = (x, near) => {
  let open = 0;
  for (let y = near - sci(60); y <= near + sci(60); y += 1) {
    if (PW.mat.open[PW.get(world, x, y) & 63]) { open += 1; continue; }
    if (open >= HEAD) return y;
    open = 0;
  }
  return near + sci(60);
};
const seatBad = [];
let seatOff = 0;
for (const { b, c, line } of seats) {
  let off = 0, face = 0, at = 0, prev = null;
  for (let i = 0; i < line.ys.length; i += 1) {
    const x = line.x0 + i, w = walkAt(x, line.ys[i]);
    off = Math.max(off, Math.abs(w - line.ys[i]));
    if (prev !== null) { const st = Math.abs(w - prev) - Math.abs(line.ys[i] - line.ys[i - 1]); if (st > face) { face = st; at = x; } }
    prev = w;
  }
  seatOff = Math.max(seatOff, off);
  if (off > OFF_MAX || face > LEDGE) seatBad.push(`#${b.id} ${c.kind} ${b.body.left}..${b.body.right} off ${off} face +${face}@${at}`);
}
check(seats.length > 0 && seatBad.length === 0, `4. every slope seat (${seats.length}) keeps the walk the land had under it when seated: within ${OFF_MAX} rows (worst ${seatOff}), no new face over ${LEDGE}${seatBad.length ? ': ' + seatBad.join('; ') : ''}`);
// (seated on stilts: its floor at the site's top, its legs in the back grid)
const legless = seats.filter(({ b }) => { const g = PW.gridOf ? PW.gridOf(world, b) : world; let n = 0; for (let x = b.body.left; x <= b.body.right; x += 1) if ((PW.get(g, x, b.ground + 1) & 63) === PW.M.FOUNDATION && PW.getOwner(g, x, b.ground + 1) === b.id) n += 1; return n === 0 && world.groundTop[b.body.left] > b.ground + 2 && world.groundTop[b.body.right] > b.ground + 2; });
check(legless.length === 0, `4b. no seat stands over the slope without its stilts (${legless.map(({ b }) => `#${b.id}`).join(' ') || 'none'})`);
check(men === tested.length, `2. a man's plan crosses past every building site on a slope, both ways (${men}/${tested.length})`);
check(tanks === tested.length, `3. a tank drives past every building site on a slope, both ways (${tanks}/${tested.length})`);
return { checks };
