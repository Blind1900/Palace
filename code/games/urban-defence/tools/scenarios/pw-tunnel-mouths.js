// TUNNEL ENTRANCES (the user's 12-19, Checklist turn 302: 'fix the entrances to mountain tunnels - right now
// they are sticking out of the side; give them a proper entrance detail'). On the world as made:
//  1. no tunnel cell stands in the open sky over a column's ground - a bore ends at the slope, flush with it,
//     never a lined box standing out of a flank;
//  2. each highway portal has its concrete face over the mouth (the face dug away by its own bore left a
//     bare tube under an earth face);
//  3. a man walks in at every maze adit's mouth and every highway portal, from the open ground outside.
// pixel-world.html?det=1
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const L = pwApp.layout, W = world.width;
const K = (PW.SCALE && PW.SCALE.k) || 1, sci = (n) => Math.max(1, Math.round(n / K));
const T = PW.FLAG.TUNNEL;
let sky = 0; const where = [];
const posts = (world.outposts || []).filter((p) => p && p.terrace && p.benchY);
const benchAt = (x) => { let y = Infinity; for (const p of posts) if (x >= p.terrace.x0 && x <= p.terrace.x1) y = Math.min(y, p.benchY); return y; };
const S = L.surface || world.surface0 || world.groundTop;
for (const m of L.mountains || []) {
  const x0 = Math.max(2, Math.round(m.x - m.half * 1.4)), x1 = Math.min(W - 3, Math.round(m.x + m.half * 1.4));
  for (let x = x0; x <= x1; x += 1) {
    // (over the land's OWN line as generated - a cut or a shaft opens below it; only a box claimed in the sky stands over it)
    // (a mountain OUTPOST's bench is the land line over its terrace: the centre fortress's benches are built out over the flank,
    // and the works dug under such a bench lie above the line the world was made with)
    const g = Math.min(Math.round(S[x]), benchAt(x));
    for (let y = Math.max(2, g - sci(120)); y < g - 1; y += 1) if ((PW.getFlags(world, x, y) & T) && PW.getLayer(world, 'back', x, y)) { sky += 1; if (where.length < 6) where.push(`${x},${y}`); }
  }
}
check(sky === 0, `1. no tunnel cell stands in the open sky over the ground - every bore ends flush with its slope (${sky}${where.length ? ` at ${where.join(' ')}` : ''})`);
const road = (world.roadTunnels || [])[0];
const faces = road ? road.portals.map((p) => { let n = 0; for (let k = 0; k < sci(10); k += 1) for (let y = p.top - sci(20); y < p.top; y += 1) if ((PW.get(world, p.x + (p.end === 'a' ? 1 : -1) * k, y) & PW.ID_MASK) === PW.M.REINFORCED) n += 1; return n; }) : [];
check(!!road && faces.length === 2 && faces.every((n) => n > 0), `2. each highway portal has its concrete face over the mouth (${faces.join(', ') || 'no road'} cells)`);
const reach = (fx, tx, ty) => {
  const t = PW.troops.create(world, { x: fx + 0.5, y: world.groundTop[fx] - 1, side: 'left', style: 'modern', facing: Math.sign(tx - fx) });
  const p = PW.troops.goTo(world, t, tx, ty);
  t.dead = true; const i = world.troops.indexOf(t); if (i >= 0) world.troops.splice(i, 1);
  return !!(p && p.reached);
};
const mouths = [];
for (const a of (L.labyrinth && L.labyrinth.adits) || []) mouths.push({ kind: 'adit', x: a.mouth, dir: a.dir });
if (road) for (const p of road.portals) mouths.push({ kind: 'portal', x: p.x, dir: p.end === 'a' ? -1 : 1, floor: p.floor });
const res = mouths.map((m) => {
  const out = Math.round(m.x + m.dir * sci(120)), inn = Math.round(m.x - m.dir * sci(30));
  // (inside: the first open floor under the mouth's own row a man stands on - the tunnel's)
  let iy = m.floor ? m.floor - 1 : null;
  if (iy === null) { for (let y = world.groundTop[inn] - sci(80); y < world.groundTop[inn] + sci(80); y += 1) if ((PW.getFlags(world, inn, y) & T) && !(PW.getFlags(world, inn, y + 1) & T) && (PW.get(world, inn, y + 1) & PW.ID_MASK) !== PW.M.AIR) { iy = y; break; } }
  return { ...m, ok: iy !== null && reach(out, inn, iy) };
});
info(`mouths ${res.map((m) => `${m.kind}@${m.x} ${m.ok ? 'walked in' : 'NOT'}`).join(' | ')}`);
check(res.length > 0 && res.every((m) => m.ok), `3. a man walks in at every adit and portal from the ground outside (${res.filter((m) => m.ok).length}/${res.length})`);
return { checks };
