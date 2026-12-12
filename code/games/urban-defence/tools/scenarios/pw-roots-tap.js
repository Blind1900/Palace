// The root meets its core's tap (the user's, 12-12: no gap between a core and its root; the cargo seen
// going in one side of the node and out the other) - PS's half: a building with a tap (WGM's b.rootPort,
// P: the tap's foot) roots from under P, and its root's ore goes home through the tap by conduction - no
// junction hop. Run with --params=seed=N&det=1. Two minutes in, a capital's main is given a root port
// just over where its root leaves (WGM's tap will be laid there - the conduction up it is WGM's lab):
// 1. its root's origin is the cell under P;
// 2. its junction hop to the trunk is dropped (no key of its own: its takers are the trunk's, up the tap);
// 3. the port taken away again, it goes back to today's way - the junction to its main's port;
// 4. a tap laid late, off where the root leaves: the root grows to the cell under it and joins it.
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
pwApp.stepWorld(60 * 120);
const R = world.roots, W = world.width;
const sys = R && R.systems.find((s) => s.kind === 'ore' && s.port >= 0 && s.key);
check(!!sys, `a capital's ore root joined to its main's port by today's junction (${sys ? `key ${sys.key}, port ${sys.port % W},${(sys.port / W) | 0}` : 'none'})`);
if (!sys) return { checks };
const main = world.buildings[sys.city.main.owner - 1];
const [ox0, oy0] = [sys.ox, sys.oy];
const juncs = () => (world.conduct && world.conduct.juncBy && world.conduct.juncBy.get(sys.key)) || null;
const j0 = !!juncs();
main.rootPort = { x: ox0, y: oy0 - 1 };
pwApp.stepWorld(PW.growers ? PW.growers.CHECK * 2 : 120);
check(sys.ox === ox0 && sys.oy === oy0, `1. its origin is the cell under its root port (${main.rootPort.x},${main.rootPort.y}): origin ${sys.ox},${sys.oy}`);
check(j0 && !sys.key && sys.port === -1 && /^tap:/.test(sys.sinkSig), `2. its junction hop is dropped (it had one: ${j0}; key now ${sys.key}, port ${sys.port}, takers '${sys.sinkSig}')`);
main.rootPort = undefined;
pwApp.stepWorld(PW.growers ? PW.growers.CHECK * 2 : 120);
check(!!sys.key && sys.port >= 0 && !!juncs(), `3. its root port taken away, today's junction again (key ${sys.key}, port ${sys.port >= 0 ? `${sys.port % W},${(sys.port / W) | 0}` : sys.port})`);
// 4. (WGM's finding, 12-12: a tap laid after its root formed, its P off where the root leaves) a root
// port 10-24 cells to the side of the root's start, plain ground under it and no root near: the root
// grows a cell under P and links it back - every cell of the root joined to the cell under P
const ground = [PW.M.SOIL, PW.M.CLAY, PW.M.GRAVEL, PW.M.STONE, PW.M.TOPSOIL];
let P = null;
for (let r = 10; r <= 24 && !P; r += 2) for (const [dx, dy] of [[r, 0], [-r, 0], [r, 3], [-r, 3]]) {
  const x = sys.ox + dx, y = sys.oy + dy;
  if (!ground.includes(PW.get(world, x, y) & PW.ID_MASK)) continue;
  let clear = true;
  for (let a = -3; a <= 3 && clear; a += 1) for (let b = -3; b <= 3; b += 1) if (sys.cells.has((y + a) * W + x + b)) { clear = false; break; }
  if (clear) { P = { x, y: y - 1 }; break; }
}
if (!P) { check(false, '4. a place for a late tap off the root (none found)'); return { checks }; }
main.rootPort = P;
pwApp.stepWorld((PW.growers ? PW.growers.CHECK * 2 : 120) + 60 * 20);
const foot = (P.y + 1) * W + P.x, seen = new Set(sys.cells.has(foot) ? [foot] : []), q = [...seen];
for (let i = 0; i < q.length; i += 1) for (const d of [1, -1, W, -W, W + 1, W - 1, 1 - W, -1 - W]) { const j = q[i] + d; if (sys.cells.has(j) && !seen.has(j)) { seen.add(j); q.push(j); } }
check(sys.cells.has(foot) && seen.size === sys.cells.size,
  `4. a tap laid late at ${P.x},${P.y}, off the root: the root has the cell under it (${sys.cells.has(foot)}) and all its ${sys.cells.size} cells join it (${seen.size})`);
return { checks };
