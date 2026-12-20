// The labyrinth (the user's 2026-12-02): the miners' maze bored through the middle mountain at
// game start, with its own neutral road through (the 12-04 clearance ruling). This suite asserts
// the carve is REAL on a retired world with a centre mountain: the road bored portal to portal,
// adits out of both flanks, a through-route end to end on the match's own maze graph (the same
// one the AI walks), every gallery joined to the way, and no water standing in the drifts.
const checks = [];
const { world } = pwApp;
const m = pwApp.match && pwApp.match();
const K = (PW.SCALE && PW.SCALE.k) || 1;
const Li = (n) => Math.max(1, Math.round(n / K));
const MM = world.layout && world.layout.mountains ? world.layout.mountains.find((q) => q.centre) : null;
const lab = world.layout ? world.layout.labyrinth : null;
if (!PW.RETIRED || !MM) {
  checks.push('INFO no retired centre mountain on this world: the labyrinth does not apply');
  return { checks };
}
checks.push(lab ? 'PASS the labyrinth is carved' : 'FAIL no labyrinth on a retired centre-mountain world');
if (!lab) return { checks };
checks.push('INFO ' + lab.galleries.length + ' galleries ' + lab.galleries.map((q) => q.x0 + '..' + q.x1 + '@' + q.floor).join(' ') + '; ramps ' + lab.ramps.length + '; stubs ' + lab.stubs);
// The road: bored through and done, portals outside the feet.
const road = (world.roadTunnels || []).find((t) => lab.road && t.id === lab.road.id);
checks.push(lab.road && lab.road.id && road && road.done ? 'PASS the road is through (' + road.a + '..' + road.b + ')' : 'FAIL the road: ' + JSON.stringify(lab.road));
// (12-19, the user's item 37 - tunnel entrances: a FRAMED FLUSH portal, nothing of it standing proud of the face. For each
// portal: the columns outside the face, from the crown band down to the road, hold no tunnel-owned concrete and no back-layer
// fixture paint (the old arch hood and the stepped wing walls stood there in open air); a covered way joined to a doorway is let be)
{
  const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));
  const T = PW.tunnels && PW.tunnels.state ? PW.tunnels.state(world) : null;
  let proud = 0, where = [];
  for (const t of world.roadTunnels || []) {
    if (t.joined) continue;
    const net = T ? T.networks.find((n) => n.building === t.building || (n.root && n.root.x >= t.a && n.root.x <= t.b)) : null, owner = net ? net.owner : -1;
    for (const p of t.portals || []) {
      const out = p.end === 'a' ? -1 : 1;
      for (let k = 1; k <= Li(40); k += 1) for (let y = p.top - Li(24); y < p.floor; y += 1) {
        const x = p.x + out * k; if (x < 2 || x >= world.width - 2) continue;
        const id = PW.get(world, x, y) & 63, o = PW.getOwner(world, x, y), fl = PW.getFlags(world, x, y);
        const concrete = id === PW.M.REINFORCED && (o === owner || o >= 60000) && y < world.groundTop[x];
        const fixture = PW.mat.open[id] && (fl & PW.FLAG.FIXTURE) && PW.getLayer(world, 'back', x, y) && y < world.groundTop[x];
        if (concrete || fixture) { proud += 1; if (where.length < 3) where.push(`${x},${y} ${concrete ? 'concrete' : 'fixture'}`); }
      }
    }
  }
  checks.push(((world.roadTunnels || []).length === 0 || proud === 0 ? 'PASS' : 'FAIL') + ' nothing of a portal stands proud of its face (' + proud + ' cells out in the open' + (where.length ? ': ' + where.join(', ') : '') + ')');
}
// Adits: both flanks pierced.
checks.push(lab.adits.length >= 2 ? 'PASS adits out of both flanks (' + lab.adits.map((q) => q.mouth).join(', ') + ')' : 'FAIL adits: ' + JSON.stringify(lab.adits));
// The through-route, on the same graph the AI walks (needs a match for mazeGraph's cache).
if (m && PW.game.mazeRoute) {
  const from = Math.round(MM.x - MM.half - Li(300)), to = Math.round(MM.x + MM.half + Li(300));
  const r1 = PW.game.mazeRoute(m, from, to), r2 = PW.game.mazeRoute(m, to, from);
  checks.push(r1 && r1.length ? 'PASS a route across, west to east (' + r1.length + ' waypoints)' : 'FAIL no route west to east');
  checks.push(r2 && r2.length ? 'PASS a route across, east to west (' + r2.length + ' waypoints)' : 'FAIL no route east to west');
  // Every gallery joined: some waypoint-reachable node sits in its span, or a route reaches it.
  const g = PW.game.mazeGraph(m);
  if (g.ok && g.n) {
    for (const gal of lab.galleries) {
      const midX = Math.round((gal.x0 + gal.x1) / 2);
      const r = PW.game.mazeRoute(m, from, midX, undefined, gal.floor - 2);
      const reached = r && r.length && Math.abs(r[r.length - 1].x - midX) < Li(120) && Math.abs(r[r.length - 1].y - gal.floor) < Li(40);
      checks.push((reached ? 'PASS' : 'FAIL') + ' gallery ' + gal.x0 + '..' + gal.x1 + '@' + gal.floor + ' joined to the way' + (reached ? '' : ' (route ' + (r ? 'ends at ' + r[r.length - 1].x : 'NONE') + ')'));
    }
  }
}
// No water standing in the drifts (an aquifer should have walled the arm, not flooded it).
let wet = 0, wetAt = '';
for (const gal of lab.galleries) {
  for (let x = gal.x0; x <= gal.x1; x += 2) {
    for (let y = gal.floor - Li(30); y <= gal.floor; y += 2) {
      if (!(PW.getFlags(world, x, y) & PW.FLAG.TUNNEL)) continue;
      if ((PW.get(world, x, y) & PW.ID_MASK) === PW.M.WATER) { wet += 1; if (!wetAt) wetAt = x + ',' + y; }
    }
  }
}
checks.push(wet === 0 ? 'PASS the drifts stand dry' : 'FAIL ' + wet + ' water cells in the drifts (first at ' + wetAt + ')');
// Troops-only (N104): the drifts bear no road way - a tank is stopped at their lip by pw-tank's
// own rule; the road tunnel is the armour's way. (Spot check: no ROAD flag on gallery floors.)
let roadFlagged = 0;
for (const gal of lab.galleries) {
  for (let x = gal.x0 + Li(40); x <= gal.x1 - Li(40); x += 8) {
    if (road && x >= road.a && x <= road.b && Math.abs(gal.floor - road.floorAt(x)) < Li(100)) continue;   // (the road's own crossing)
    if (PW.getFlags(world, x, gal.floor) & PW.FLAG.ROAD) roadFlagged += 1;
  }
}
checks.push(roadFlagged === 0 ? 'PASS the drifts are troops-only (no road way laid in them)' : 'FAIL ' + roadFlagged + ' gallery floor cells carry a road way');
return { checks };
