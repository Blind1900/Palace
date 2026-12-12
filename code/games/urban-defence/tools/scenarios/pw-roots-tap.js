// The root meets its core's tap (the user's, 12-12: no gap between a core and its root; the cargo seen
// going in one side of the node and out the other) - PS's half, on WGM's taps (b.rootPort, P: the tap's
// foot; PW.TAP). Run with --params=seed=N&det=1. Eight minutes in:
// 1. no capital root with a tap laid is stranded: it goes home through the tap where it meets it - one
//    piece to the cell under P - and the tap carries; by today's junction where it has no way up to the
//    foot or the tap leads nowhere. Its side has HM come in;
// 2. a tap that leads nowhere (a lane cell by the root, standing for a tap cut off from its line) is
//    taken and then given up: the junction again;
// 3. a tap laid late, 10-24 cells off the root, with a way to it: the root grows out to the cell under
//    it along that way - every cell of the root joined to it.
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
if (PW.TAP === false) { check(false, 'PW.TAP is on'); return { checks }; }
for (let s = 0; s < 8 * 60; s += 1) pwApp.stepWorld(60);
const R = world.roots, W = world.width, CHECK = PW.growers ? PW.growers.CHECK : 60;
const mainOf = (sys) => world.buildings[sys.city.main.owner - 1];
const near8 = (sys, p) => [[0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1]].some(([dx, dy]) => sys.cells.has((p.y + dy) * W + p.x + dx));
const joinedTo = (sys, start) => {
  const seen = new Set(sys.cells.has(start) ? [start] : []), q = [...seen];
  for (let i = 0; i < q.length; i += 1) for (const d of [1, -1, W, -W, W + 1, W - 1, 1 - W, -1 - W]) { const j = q[i] + d; if (sys.cells.has(j) && !seen.has(j)) { seen.add(j); q.push(j); } }
  return seen.size;
};
// 1.
const tapped = R.systems.filter((s) => s.kind === 'ore' && s.city && !s.city.fallen && s.tee === undefined && s.cells.size && mainOf(s) && mainOf(s).rootPort);
const through = tapped.filter((s) => /^tap:/.test(s.sinkSig || '') && !s.key);
const meets = through.filter((s) => { const p = mainOf(s).rootPort; return near8(s, p) && joinedTo(s, (p.y + 1) * W + p.x) === s.cells.size; });
const byJunction = tapped.filter((s) => s.key && s.port >= 0);
// (through the tap, its gripping tips' cells in the field: what they take has a way home)
const homeless = through.filter((s) => s.tips.some((t) => t.grip && !t.done && PW.conduct.distAt(world, t.y * W + t.x, 'hm') === undefined));
const sides = [...new Set(tapped.map((s) => s.side))];
const cameIn = () => sides.reduce((a, sd) => a + ((((world.conduct && world.conduct.stats.arrivedBy) || {})[sd] || { hm: 0 }).hm), 0);
const in0 = cameIn();
pwApp.stepWorld(60 * 30);
const came = cameIn() - in0;
check(tapped.length > 0 && meets.length === through.length && !homeless.length && through.length + byJunction.length === tapped.length && came > 0,
  `1. no capital root with its tap laid is stranded (${tapped.length}): ${through.length} through the tap, one piece to its foot (${meets.length}), its gripping tips' ore with a way home (${through.length - homeless.length}); ${byJunction.length} by the junction (no way up to the foot ${R.stats.tapNoWay}, taps given up ${R.stats.tapBack}); HM in over 30 s ${came} (${sides.join(', ')})`);
if (!tapped.length) return { checks };
// 2.
const sys = tapped[0], main = mainOf(sys), P0 = main.rootPort;
let Pn = null;
for (const i of sys.cells) {
  const x = i % W, y = ((i / W) | 0) - 1;
  if (Math.hypot(x - P0.x, y - P0.y) < 12 || sys.cells.has(y * W + x) || PW.getOwner(world, x, y) || PW.laneAt(world, x, y)) continue;
  if (PW.conduct.conducts(world, y * W + x, 'hm')) continue;
  Pn = { x, y }; break;
}
if (!Pn) { check(false, '2. a cell by the root for a tap that leads nowhere (none found)'); return { checks }; }
const back0 = R.stats.tapBack;
PW.setLane(world, Pn.x, Pn.y, 1);
main.rootPort = Pn;
pwApp.stepWorld(CHECK * 2);
const tookIt = sys.sinkSig === `tap:${Pn.x},${Pn.y}` && !sys.key;
pwApp.stepWorld(180 + CHECK * 3);
check(tookIt && !!sys.key && sys.port >= 0 && R.stats.tapBack > back0,
  `2. a tap that leads nowhere (P at ${Pn.x},${Pn.y}) is taken (${tookIt}), then given up: the junction to its main's port again (key ${sys.key}, port ${sys.port >= 0 ? `${sys.port % W},${(sys.port / W) | 0}` : sys.port}; given up ${R.stats.tapBack - back0} time(s))`);
PW.setLane(world, Pn.x, Pn.y, 0);
// 3.
const ground = [PW.M.SOIL, PW.M.CLAY, PW.M.GRAVEL, PW.M.STONE, PW.M.TOPSOIL];
let P = null;
for (let r = 10; r <= 24 && !P; r += 2) for (const [dx, dy] of [[r, 6], [-r, 6], [r, 10], [-r, 10]]) {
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
const foot = (P.y + 1) * W + P.x, joined = joinedTo(sys, foot);
check(sys.cells.has(foot) && joined === sys.cells.size && R.stats.relinks > ways0,
  `3. a tap laid late at ${P.x},${P.y}, off the root: the root grows its way out to the cell under it (${sys.cells.has(foot)}) and all its ${sys.cells.size} cells join it (${joined})`);
main.rootPort = P0;
return { checks };
