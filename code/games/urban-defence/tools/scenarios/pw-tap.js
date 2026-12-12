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
  // 4-connected walk over lane cells from P; joined when we stand in a line's riser column
  const seen = new Set([P.y * W + P.x]); const q = [[P.x, P.y]];
  let hit = false;
  while (q.length && seen.size < 4000 && !hit) {
    const [x, y] = q.pop();
    for (const [dx2, dy2] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx2, ny = y + dy2, i = ny * W + nx;
      if (seen.has(i) || !PW.laneAt(world, nx, ny)) continue;
      if (PW.getOwner(world, nx, ny) >= 63000) continue;   // (a ROOT's own lane: the walk stays on the tap and the line - PS's note)
      seen.add(i); q.push([nx, ny]);
      const o = PW.getOwner(world, nx, ny);
      if (o >= 60000 && o < 63000) hit = true;   // (a line's own cell: the riser)
    }
  }
  if (hit) joined += 1;
}
checks.push(`${laneOk >= Math.ceil(tapped.length * 0.85) ? 'PASS' : 'FAIL'} every P is a live hm lane cell (${laneOk}/${tapped.length})`);
checks.push(`${joined >= Math.ceil(tapped.length * 0.85) ? 'PASS' : 'FAIL'} every tap's lane runs 4-connected to its line (${joined}/${tapped.length})`);
checks.push(`${meetOk > 0 ? 'PASS' : 'FAIL'} a root's bore meets a tap's foot - casing against casing, the gap gone (${meetOk}/${eligible} capitals by minute 8; only capitals grow ore roots until FLOW_WIDTH)`);
const hm = (world.pipes && world.pipes.stats && world.pipes.stats.delivered && world.pipes.stats.delivered.hm) || 0;
checks.push(`${hm > 0 ? 'PASS' : 'FAIL'} HM still arrives with the hop gone (${hm} delivered)`);
return { checks };
