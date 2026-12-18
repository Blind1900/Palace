// THE TUNNEL RULE (the user's 12-14): a tunnel grows by ADDING to what is there - it never erases,
// collapses, re-digs or re-lays an existing tunnel or lining, leaves no rubble piles, and does not
// re-grade the land round it. Judged on a forced extension: a road bore through the world's largest
// side mountain, laid box by box as a town's would be (PW.roadTunnels.forMountain, not instant).
//   1. no cell of an existing tunnel is changed (lining cast in place - air to REINFORCED - allowed);
//   2. no rubble piles: debris, rubble and loose ground created in the box stay a handful;
//   3. the land round it is not re-graded: cells cut to air OUTSIDE the new bore (not tunnel-flagged,
//      not owned, not the road's own bed at or under its floor, not its lining) stay few - the open
//      cuts to the sky were 27,750 on seed 7 before the rule.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const M = PW.M, F = PW.FLAG;
pwApp.stepWorld(60);
// (since the user's 12-18 turn 270 no road is bored through a side mountain in the match - they are
// crossed over the top, and the centre's highway is the world's own, bored whole at generation: the
// rule governs no road bore left in the game. It applies again under PW.SIDE_TUNNELS, the old ways)
if (!PW.SIDE_TUNNELS) { checks.push('PASS no road is bored in the match since turn 270 (side mountains crossed over the top) - the rule has no bore to judge; PW.SIDE_TUNNELS brings them back'); return { checks }; }
const mts =((world.layout && world.layout.mountains) || []).filter((m) => !m.centre && m.half > PW.sci(150));
const mt = mts.sort((a, b) => b.half - a.half)[0];
check(!!mt && !!(PW.roadTunnels && PW.roadTunnels.forMountain), `a side mountain to bore through (${mt ? `${Math.round(mt.x - mt.half)}..${Math.round(mt.x + mt.half)}` : 'none'})`);
if (mt) {
  const m0 = Math.round(mt.x - mt.half), m1 = Math.round(mt.x + mt.half);
  let top = Infinity, low = -Infinity;
  for (let x = m0; x <= m1; x += 1) { top = Math.min(top, world.groundTop[x]); low = Math.max(low, world.groundTop[x]); }
  const y0 = Math.max(3, top - PW.sci(20)), y1 = Math.min(world.height - 4, low + PW.sci(140));
  const Wb = m1 - m0 + 1, at = (x, y) => (y - y0) * Wb + (x - m0);
  const before = new Uint8Array(Wb * (y1 - y0 + 1)), tunBefore = new Uint8Array(before.length);
  for (let y = y0; y <= y1; y += 1) for (let x = m0; x <= m1; x += 1) { before[at(x, y)] = PW.get(world, x, y) & 63; tunBefore[at(x, y)] = (PW.getFlags(world, x, y) & F.TUNNEL) ? 1 : 0; }
  const r = PW.roadTunnels.forMountain(world, m0, m1, { side: 'left', style: 'modern', by: 0, from: 'a' });
  check(!!(r && r.ok), `the bore begins (${r ? r.note || 'ok' : 'none'})`);
  if (r && r.ok) {
    for (let s = 0; s < 20 * 60 && !r.tunnel.done; s += 1) pwApp.stepWorld(60);
    for (let s = 0; s < 60; s += 1) pwApp.stepWorld(60);
    const t = r.tunnel;
    check(t.done, `the bore is done (${t.done ? 'portal to portal' : 'not yet'})`);
    const JUNK = new Set([M.DEBRIS, M.RUBBLE, M.LOOSE_SOIL, M.LOOSE_STONE]);
    let oldChanged = 0, lined = 0, junk = 0, cut = 0, filled = 0;
    for (let y = y0; y <= y1; y += 1) for (let x = m0; x <= m1; x += 1) {
      const was = before[at(x, y)], now = PW.get(world, x, y) & 63;
      if (JUNK.has(now) && !JUNK.has(was)) junk += 1;
      if (was === now) continue;
      if (tunBefore[at(x, y)]) { if (was === M.AIR && now === M.REINFORCED) lined += 1; else oldChanged += 1; continue; }
      if ((PW.getFlags(world, x, y) & F.TUNNEL) || PW.getOwner(world, x, y) || now === M.REINFORCED) continue;
      if (x >= t.a && x <= t.b && y >= t.floorAt(x) - 1) continue;   // (the road's own bed and base course)
      if (now === M.AIR) cut += 1; else filled += 1;
    }
    info(`box ${m0}..${m1} x ${y0}..${y1}: old tunnel cells changed ${oldChanged} (+${lined} lined in place); junk created ${junk}; outside the bore cut to air ${cut}, filled ${filled}`);
    check(oldChanged === 0, `1 - no cell of an existing tunnel is changed (${oldChanged}; ${lined} lined in place, allowed)`);
    check(junk <= PW.sci(40), `2 - no rubble piles: debris, rubble and loose ground created stay a handful (${junk})`);
    check(cut <= Math.max(1500, PW.sci(3000)), `3 - the land round it is not cut open: cells cut to air outside the bore stay few (${cut}; 27,750 on seed 7 before the rule)`);
  }
}
return { checks };
