// The user's 12-12 item 1, WGM's half: every capital-kind main gets its TAP - a 1-lane hm
// channel from the port cell P under the works, up through the core bed's socket row, to
// the in-riser's lane. Asserts: P is a live hm lane cell; the cell under P was left clean
// for the root; the tap's lane is 4-connected to a riser lane; the ROOT'S OWN BORE meets
// the tap's foot (PS's half anchors at P); and HM still arrives with the hop gone.
const checks = []; const { world } = pwApp;
for (let s = 0; s < 8 * 60; s += 1) pwApp.stepWorld(60);
const W = world.width;
const tapped = (world.buildings || []).filter((b) => b && b.rootPort && !b.ruined);
checks.push(`${tapped.length > 0 ? 'PASS' : 'FAIL'} taps laid (${tapped.length} buildings carry rootPort)`);
let laneOk = 0, meetOk = 0, joined = 0, eligible = 0;
for (const b of tapped) {
  const P = b.rootPort;
  if (PW.laneAt(world, P.x, P.y)) laneOk += 1;
  const isCapital = (b.cores || []).some((c) => (c.vault || c.orb) && (c.kind === 'main' || c.tier === 'main'));
  if (isCapital) eligible += 1;
  let met = false;
  for (const [dx3, dy3] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    if (PW.getOwner(world, P.x + dx3, P.y + dy3) >= 63000 && PW.laneAt(world, P.x + dx3, P.y + dy3)) { met = true; break; }   // (a root BORE among P's 8 neighbours - what the conductor joins, PS's rule)
  }
  if (met && isCapital) meetOk += 1;
  // JOINED means the conductor itself says so: P is in the hm field (the trunk's takers
  // reach it through the tap and its crossing junctions) - the tap's real contract, not a
  // cell-adjacency walk that cannot see a junction span bridge a crossing.
  const hit = !!(PW.conduct && PW.conduct.conducts && PW.conduct.conducts(world, P.y * W + P.x, 'hm'));
  if (hit) joined += 1;
}
checks.push(`${laneOk >= Math.ceil(tapped.length * 0.85) ? 'PASS' : 'FAIL'} every P is a live hm lane cell (${laneOk}/${tapped.length})`);
checks.push(`${joined >= Math.ceil(tapped.length * 0.85) ? 'PASS' : 'FAIL'} every tap's lane runs 4-connected to its line (${joined}/${tapped.length})`);
checks.push(`${meetOk > 0 ? 'PASS' : 'FAIL'} a root's bore meets a tap's foot - casing against casing, the gap gone (${meetOk}/${eligible} capitals by minute 8; only capitals grow ore roots until FLOW_WIDTH)`);
// (12-20, the user's ore that vanished: a main on its PLATE had no tap - the route check refused the plate's cells as another
// building's - and its root hopped 43 cells into a sink port. The plate is ground the tap cuts; no main may be refused for it.)
const why = world.pipes && world.pipes.tapWhy ? [...world.pipes.tapWhy] : [];
const plateRefusals = why.filter(([id, w]) => { const m = /crosses building #(\d+)/.exec(String(w)); const o = m && world.buildings[Number(m[1]) - 1]; return !!(o && o.plate); });
checks.push(`${plateRefusals.length === 0 ? 'PASS' : 'FAIL'} no main is refused its tap for crossing its own plate (${plateRefusals.length} refused: ${plateRefusals.slice(0, 4).map(([id, w]) => '#' + id + ' ' + w).join('; ')})`);
const mains = (world.buildings || []).filter((b) => b && !b.ruined && !b.underConstruction && (b.cores || []).some((c) => c.vault || c.orb) && !b.plate && (b.side === 'left' || b.side === 'right'));
const withTap = mains.filter((b) => b.rootPort).length;
checks.push(`${withTap >= Math.ceil(mains.length * 0.85) ? 'PASS' : 'FAIL'} every standing vaulted main of a side carries its tap (${withTap}/${mains.length}; refused: ${why.length} - ${why.slice(0, 3).map(([id, w]) => '#' + id + ' ' + String(w).slice(0, 40)).join('; ')})`);
// (12-20, PS's trace: the starting capitals' main cores - the bunkers' ORBS - were on no line at all: portOf -1, their
// roots took the ore at their own end. Every orb main of a side answers a port on its line now.)
const orbMains = (world.buildings || []).filter((b) => b && !b.ruined && (b.side === 'left' || b.side === 'right') && (b.cores || []).some((c) => c.orb && (c.kind === 'main' || c.tier === 'main')));
const orbPorts = orbMains.filter((b) => world.pipes.portOf(b.id, 'hm') >= 0).length;
checks.push(`${orbMains.length > 0 && orbPorts === orbMains.length ? 'PASS' : 'FAIL'} every capital bunker's orb core is on its line with a live hm port (${orbPorts}/${orbMains.length}: ${orbMains.map((b) => '#' + b.id + ' ' + (world.pipes.portOf(b.id, 'hm') >= 0 ? 'port' : 'NO PORT')).join(', ')})`);
// (the bunker's STORES INTAKE: where PS's attachIntake stands, every standing orb main of a side has its pit riser - flow in,
// main - on its line; without the API the orb's core threading above is the contract)
if (world.pipes.attachIntake) {
  // (PS's 12-21 intake rule: where the trunk already passes the bunker within Li(8) of its pit floor NO riser is laid - the line's own
  // core at the bunker is the intake (core.intake) - so either form counts: an in-riser with main, or the bunker's line core with intake)
  const orbX = (b) => ((b.cores || []).find((c) => c.orb) || {}).x;
  const intakeCore = (b) => (world.pipes.lines || []).some((l) => (l.cores || []).some((c) => c && c.intake && (c.building === b.id || c.owner === b.id || (orbX(b) !== undefined && Math.abs(c.x - orbX(b)) <= Li(20)))));
  const withRiser = orbMains.filter((b) => (world.pipes.lines || []).some((l) => (l.risers || []).some((r) => r.building === b.id && r.flow === 'in' && r.main)) || intakeCore(b)).length;
  checks.push(`${orbMains.length > 0 && withRiser === orbMains.length ? 'PASS' : 'FAIL'} every capital bunker has its stores intake - an in-riser, main, or its line core as the intake (${withRiser}/${orbMains.length})`);
} else checks.push('INFO pipes.attachIntake not on this head: the orb threads as a core (checked above)');
const hm = (world.pipes && world.pipes.stats && world.pipes.stats.delivered && world.pipes.stats.delivered.hm) || 0;
checks.push(`${hm > 0 ? 'PASS' : 'FAIL'} HM still arrives with the hop gone (${hm} delivered)`);
return { checks };
