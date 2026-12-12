// The root meets its core's tap (the user's, 12-12: no gap between a core and its root; the cargo seen
// going in one side of the node and out the other) - PS's half: a building with a tap (WGM's b.rootPort,
// P: the tap's foot) roots from under P, and its root's ore goes home through the tap by conduction - no
// junction hop. Run with --params=seed=N&det=1. Two minutes in, a capital's main is given a root port
// just over where its root leaves (WGM's tap will be laid there - the conduction up it is WGM's lab):
// 1. its root's origin is the cell under P;
// 2. its junction hop to the trunk is dropped (no key of its own: its takers are the trunk's, up the tap);
// 3. the port taken away again, it goes back to today's way - the junction to its main's port.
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
return { checks };
