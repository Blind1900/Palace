// The root meets its core's tap (the user's, 12-12: no gap between a core and its root; the cargo seen
// going in one side of the node and out the other) - PS's half, on WGM's taps (b.rootPort, P: the tap's
// foot; PW.TAP). Run with --params=seed=N&det=1. Eight minutes in:
// 1. no capital root with a tap laid is stranded: it goes home through the tap where it meets it - one
//    piece with its body (its largest piece: a line laid through its neck may leave a few cells by the
//    core's place apart) to the cell under P, its gripping tips in it - and the tap carries; by today's
//    junction where it has no way up to the foot or the tap leads nowhere. Its side has HM come in;
// 2. a tap that leads nowhere is given up: the junction again. A root going home through its tap, the
//    tap cut off from its line - its crossing of the trunk (WGM's junction span) dropped; none crossing,
//    a lane cell by a root going home by the junction, made its tap: taken, then given up;
// 3. a tap laid late, 10-30 cells off the root, with a way to it: the root grows out to the cell under
//    it along that way - its body joined to it.
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
if (PW.TAP === false) { check(false, 'PW.TAP is on'); return { checks }; }
for (let s = 0; s < 8 * 60; s += 1) pwApp.stepWorld(60);
const R = world.roots, W = world.width, CHECK = PW.growers ? PW.growers.CHECK : 60;
const mainOf = (sys) => world.buildings[sys.city.main.owner - 1];
const D8 = [[0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1]];
const pieceOf = (sys, start) => {
  const seen = new Set(sys.cells.has(start) ? [start] : []), q = [...seen];
  for (let i = 0; i < q.length; i += 1) for (const [dx, dy] of D8) { const j = q[i] + dy * W + dx; if (sys.cells.has(j) && !seen.has(j)) { seen.add(j); q.push(j); } }
  return seen;
};
// (its body: its largest piece)
const bodyOf = (sys) => { let best = new Set(); const left = new Set(sys.cells); for (const i of sys.cells) { if (!left.has(i)) continue; const p = pieceOf(sys, i); for (const j of p) left.delete(j); if (p.size > best.size) best = p; } return best; };
// (the piece by P that is its body, or null)
const footBody = (sys, p) => { const body = bodyOf(sys); return D8.some(([dx, dy]) => body.has((p.y + dy) * W + p.x + dx)) ? body : null; };
// 1.
const tapped = R.systems.filter((s) => s.kind === 'ore' && s.city && !s.city.fallen && s.tee === undefined && s.cells.size && mainOf(s) && mainOf(s).rootPort);
const through = tapped.filter((s) => /^tap:/.test(s.sinkSig || '') && !s.key);
const meets = through.filter((s) => { const body = footBody(s, mainOf(s).rootPort); return body && s.tips.every((t) => !t.grip || t.done || body.has(t.y * W + t.x)); });
const byJunction = tapped.filter((s) => s.key && s.port >= 0);
const sides = [...new Set(tapped.map((s) => s.side))];
const cameIn = () => sides.reduce((a, sd) => a + ((((world.conduct && world.conduct.stats.arrivedBy) || {})[sd] || { hm: 0 }).hm), 0);
const in0 = cameIn();
pwApp.stepWorld(60 * 30);
const came = cameIn() - in0;
check(tapped.length > 0 && meets.length === through.length && through.length + byJunction.length === tapped.length && came > 0,
  `1. no capital root with its tap laid is stranded (${tapped.length}): ${through.length} through the tap, its body and its gripping tips one piece with its foot (${meets.length}); ${byJunction.length} by the junction (no way up to the foot ${R.stats.tapNoWay}, taps given up ${R.stats.tapBack}); HM in over 30 s ${came} (${sides.join(', ')})`);
if (!tapped.length) return { checks };
// 2.
// (not giving a tap up just now: TAP_BACK after one, none is taken)
const C2 = PW.conduct.state(world), now = (s) => !(s.tapBack > world.tick);
const cut = through.find((s) => now(s) && C2.juncBy.has(`tap:${mainOf(s).id}`));
const sys = cut || byJunction.find(now);
if (!sys) { check(false, `2. a root to cut off from its tap (none of ${through.length} through a crossing tap, ${byJunction.length} by the junction)`); return { checks }; }
const main = mainOf(sys), P0 = main.rootPort, back0 = R.stats.tapBack;
let Pn = null, tookIt = true, how;
if (cut) {
  PW.conduct.drop(world, `tap:${main.id}`);
  how = `its tap at ${P0.x},${P0.y} cut off at its crossing of the trunk`;
} else {
  for (const i of sys.cells) {
    const x = i % W, y = ((i / W) | 0) - 1;
    if (Math.hypot(x - P0.x, y - P0.y) < 12 || sys.cells.has(y * W + x) || PW.getOwner(world, x, y) || PW.laneAt(world, x, y)) continue;
    if (PW.conduct.conducts(world, y * W + x, 'hm')) continue;
    Pn = { x, y }; break;
  }
  if (!Pn) { check(false, '2. a cell by the root for a tap that leads nowhere (none found)'); return { checks }; }
  PW.setLane(world, Pn.x, Pn.y, 1);
  main.rootPort = Pn;
  pwApp.stepWorld(CHECK * 2);
  tookIt = sys.sinkSig === `tap:${Pn.x},${Pn.y}` && !sys.key;
  how = `a lane cell by it at ${Pn.x},${Pn.y}, made its tap`;
}
pwApp.stepWorld(180 + CHECK * 4);
check(tookIt && !!sys.key && sys.port >= 0 && R.stats.tapBack > back0,
  `2. a tap that leads nowhere - ${how} - is taken (${tookIt}), then given up: the junction to its main's port again (key ${sys.key}, port ${sys.port >= 0 ? `${sys.port % W},${(sys.port / W) | 0}` : sys.port}; given up ${R.stats.tapBack - back0} time(s))`);
if (Pn) PW.setLane(world, Pn.x, Pn.y, 0);
// 3.
// (made ground too: a town's plate fill is ground a tap is laid in - s11 under the bottom cut, main #10's root starts at 5086,901 in
// 166 cells of made ground, one of soil, and no place was found; WGM, 12-22)
const ground = [PW.M.SOIL, PW.M.CLAY, PW.M.GRAVEL, PW.M.STONE, PW.M.TOPSOIL, PW.M.FILL];
let P = null;
for (let r = 10; r <= 30 && !P; r += 2) for (const [dx, dy] of [[r, 6], [-r, 6], [r, 12], [-r, 12], [r, 20], [-r, 20], [r, 30], [-r, 30]]) {
  const x = sys.ox + dx, y = sys.oy + dy;
  if (!ground.includes(PW.get(world, x, y) & PW.ID_MASK) || PW.getOwner(world, x, y)) continue;
  let clear = true;
  for (let a = -3; a <= 3 && clear; a += 1) for (let b = -3; b <= 3; b += 1) if (sys.cells.has((y + a) * W + x + b)) { clear = false; break; }
  if (clear) { P = { x, y: y - 1 }; break; }
}
if (!P) { check(false, '3. a place for a late tap off the root (none found)'); return { checks }; }
const ways0 = R.stats.relinks;
main.rootPort = P;
pwApp.stepWorld(CHECK * 2 + 60 * 20);
const foot = (P.y + 1) * W + P.x, joined = pieceOf(sys, foot).size, body = bodyOf(sys).size;
check(sys.cells.has(foot) && joined === body && R.stats.relinks > ways0,
  `3. a tap laid late at ${P.x},${P.y}, off the root: the root grows its way out to the cell under it (${sys.cells.has(foot)}) and its body - ${body} of its ${sys.cells.size} cells - is one piece with it (${joined})`);
main.rootPort = P0;
return { checks };
