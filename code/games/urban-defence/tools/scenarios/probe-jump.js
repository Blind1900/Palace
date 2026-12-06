// PS: a trooper's jump at the game's scale (shrunk) - running at his pace up to a hole w wide, jumping as
// his front column passes the edge: the widest hole he clears, dry and wading (water 2/4/6 deep over the
// bed, the hole full of water); in water once with today's rule (a full jump) and once with the planned
// one (the jump's speed less the wading share, as his pace). And his free jump on flat dry ground: its
// height and length, standing and running.
const { world } = pwApp;
const notes = [];
pwApp.setPaused(true);
const load = (src) => new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = src; s.onload = resolve; s.onerror = () => reject(new Error(src)); document.head.appendChild(s); });
if (!PW.troops) await load('scripts/pw/pw-troops.js');
const U = PW.troops, M = PW.M, sci = PW.sci, sc = PW.sc, DT = 1 / 60;
const fill = (a, b, c, d, m) => { for (let y = b; y <= d; y += 1) for (let x = a; x <= c; x += 1) PW.set(world, x, y, m, { quiet: true }); };
const X0 = Math.floor(world.width / 2) - sci(300), g = sci(260), X1 = X0 + sci(600);
const half = Math.floor(U.HEIGHT > 0 ? (U.halfOf ? U.halfOf({}) : 0) : 0);
const JUMP = sc(64) / Math.sqrt(PW.SCALE.unit || 1), G = PW.GRAVITY || sc(260);
notes.push(`SCALE ${JSON.stringify(PW.SCALE)}; trooper ${U.HEIGHT} tall, ${2 * U.HALF} wide; jump ${JUMP.toFixed(2)} cells/s up, gravity ${G}; walk ${U.WALK}; in theory ${(JUMP * JUMP / (2 * G)).toFixed(2)} up, ${(2 * JUMP / G).toFixed(3)} s in the air, ${(2 * JUMP / G * U.WALK).toFixed(1)} along at his pace`);
// (a course: stone from row g down; water `depth` over it; a hole w wide from E+1, sci(40) deep, full of
// water if the bed is under water)
function course(depth, w) {
  fill(X0 - sci(20), g - sci(120), X1, g - 1, M.AIR);
  fill(X0 - sci(20), g, X1, g + sci(50), M.STONE);
  if (depth) fill(X0, g - depth, X1 - sci(10), g - 1, M.WATER);
  const E = X0 + sci(200);
  if (w) fill(E + 1, g, E + w, g + sci(40), depth ? M.WATER : M.AIR);
  return E;
}
function jumpOver(depth, w, rule) {
  world.troops = [];
  const E = course(depth, w);
  const t = U.create(world, { x: X0 + sci(100) + 0.5, y: g - 1, side: 'left', facing: 1 });
  U.walk(t, 1);
  let jumped = false, lowest = t.y, top = t.y;
  for (let k = 0; k < 60 * 6; k += 1) {
    if (!jumped && Math.floor(t.x) + U.HALF - 1 >= E + 1) {
      jumped = true;
      const share = Math.min(1, t.deep || 0), f = rule === 'planned' ? 1 - U.WADE_SLOW * share : 1;
      if (t.onGround && !t.swim) { t.vy = -JUMP * f; t.onGround = false; }
    }
    U.step(world, DT);
    lowest = Math.max(lowest, t.y); top = Math.min(top, t.y);
    if (jumped && t.onGround && t.x > E + w + U.HALF + 1) break;
  }
  return { ok: lowest <= g - 1 && t.x > E + w + U.HALF && !t.swim, top: g - 1 - top };
}
for (const [depth, rule] of [[0, 'today'], [2, 'today'], [4, 'today'], [6, 'today'], [2, 'planned'], [4, 'planned'], [6, 'planned']]) {
  let widest = 0, top = 0;
  for (let w = 1; w <= sci(60); w += 1) { const r = jumpOver(depth, w, rule); if (r.ok) { widest = w; top = Math.max(top, r.top); } else if (w > widest + 3) break; }
  notes.push(`${depth ? `wading ${depth} deep (${(depth / U.HEIGHT * 100).toFixed(0)}%), ${rule} rule` : 'dry ground'}: the widest hole cleared ${widest} cells (jumping as his front passes the edge); up ${top} rows at the top`);
}
// (free jumps on flat dry ground: standing, and running at his pace)
for (const run of [false, true]) {
  world.troops = [];
  course(0, 0);
  const t = U.create(world, { x: X0 + sci(100) + 0.5, y: g - 1, side: 'left', facing: 1 });
  if (run) { U.walk(t, 1); for (let k = 0; k < 30; k += 1) U.step(world, DT); }
  const x0 = t.x;
  t.wantUp = 1;
  let top = t.y, k = 0, left = false;
  for (; k < 120; k += 1) { U.step(world, DT); top = Math.min(top, t.y); if (!t.onGround) left = true; if (left && t.onGround) break; }
  notes.push(`free jump ${run ? 'running' : 'standing'}: up ${g - 1 - top} rows, ${(t.x - x0).toFixed(1)} cells along, ${(k + 1)} ticks in the air`);
}
return { checks: notes.map((n) => 'INFO ' + n), shots: [] };
