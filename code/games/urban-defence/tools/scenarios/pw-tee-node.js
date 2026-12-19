// Width by flow, the TEE-NODE (PS's 2d; the contract of 12-15): pipes.teeNode(side, x) lays a routing node
// on its side's trunk where an ore body has no sprouting node in sense -
//  1. a junction record, ONE small core (group 1) of real CORE cells in its tee's hardware band, laid as the
//     line's work (no building's cells written, the trunk's lanes still conducting there);
//  2. its root port the cell over the tee's mouth: the tendril's first step, under the mouth, is open bore
//     of the hm lane;
//  3. asked again near it: the same record; far off on the trunk: another;
//  4. a node by the live-core rule (PW.conduit.nodeLive), and never a city's: no city counts it;
//  5. a minute of the world after - nothing breaks, the node stands; its core blown, it is a node no more.
// --page=pixel-world.html --params=det=1&seed=N
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const P = world.pipes, W = world.width;
check(!!(P && P.teeNode), `pipes.teeNode is there (${!!(P && P.teeNode)})`);
if (!P || !P.teeNode) return { checks };
pwApp.stepWorld(600);
// (a spot on the left trunk well away from its cores and risers: tried along it till a tee fits)
// (the rescale, PW.SCALE: lengths over k - the trunk no longer runs out to mid-map outposts since the
// user's 12-18 ruling, only along its home town, and k1 margins left no spot on it)
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.max(1, Math.round(n / K)));
const line = P.lines.find((l) => l.side === 'left');
let node = null, tried = 0;
for (let x = line.x0 + sci(300); x < line.x1 - sci(300) && !node; x += sci(97)) {
  if (line.cores.some((c) => Math.abs(c.x - x) < sci(120)) || line.risers.some((r) => Math.abs(r.x - x) < sci(80))) continue;
  tried += 1;
  node = P.teeNode('left', x);
}
check(!!node, `a tee-node laid on the left trunk (${node ? `#${node.id} at ${node.nodeX}` : `none in ${tried} spots`})`);
if (!node) return { checks };
const core = node.cores[0];
let coreCells = 0, built = 0;
for (let y = core.y - 4; y <= core.y + 4; y += 1) for (let x = core.x - 4; x <= core.x + 4; x += 1) {
  if ((PW.get(world, x, y) & 63) === PW.M.CORE) coreCells += 1;
  if (PW.getOwner(world, x, y) === node.id) built += 1;
}
check(node.junction && node.type === 'junction' && node.cores.length === 1 && core.group === 1 && coreCells >= 5 && built === 0,
  `1. a junction record with one small core of ${coreCells} CORE cells, group ${core.group}, laid as the line's work (${built} cells written as its own)`);
const p = node.rootPort, mouth = p.y * W + p.x;
// (the tendril's first step under the mouth: a step of a run laid there, bore to bore with the tee)
const run = PW.conduit.run({ kind: 'hm', side: 'left' }), st = PW.conduit.stampStep(world, run, p.x, p.y + 1);
const joined = st.cost > 0 && PW.conduct.conducts(world, mouth, 'hm') && PW.conduct.conducts(world, (p.y + 1) * W + p.x, 'hm');
if (st.cost > 0) PW.conduit.removeStep(world, run, 0);
check(!!p && joined, `2. its root port ${p ? `${p.x},${p.y}` : '-'}: the tee's mouth conducts hm, and a tendril's first step laid under it joins it bore to bore (${joined})`);
const again = P.teeNode('left', node.nodeX + sci(20));
let other = null;
for (let x = node.nodeX + sci(900); x < line.x1 - sci(300) && !other; x += sci(97)) {
  if (line.cores.some((c) => Math.abs(c.x - x) < sci(120)) || line.risers.some((r) => Math.abs(r.x - x) < sci(80))) continue;
  other = P.teeNode('left', x);
}
check(again === node && (!other || other !== node), `3. asked again ${sci(20)} cells off: the same node (${again === node}); far off: another (${other ? '#' + other.id : 'no room there - skipped'})`);
const cities = (world.capitalGrowth && world.capitalGrowth.cities) || [];
const inCity = cities.some((c) => [c.main, ...(c.rings ? [...c.rings.left, ...c.rings.right] : [])].some((l) => l && l.owner === node.id));
check(PW.conduit.nodeLive(world, node.id) && !inCity, `4. a live node by the core rule (${PW.conduit.nodeLive(world, node.id)}), no city's (${!inCity})`);
pwApp.stepWorld(3600);
const live1 = PW.conduit.nodeLive(world, node.id);
for (let y = core.y - 4; y <= core.y + 4; y += 1) for (let x = core.x - 4; x <= core.x + 4; x += 1) if ((PW.get(world, x, y) & 63) === PW.M.CORE) PW.set(world, x, y, PW.M.DEBRIS);
check(live1 && !PW.conduit.nodeLive(world, node.id), `5. a minute on it stands (${live1}); its core blown, it is a node no more (${!PW.conduit.nodeLive(world, node.id)})`);
// 6. cut off from every live node of its side - its trunk broken both sides of its tee - it is no node, and
// decays in 30-60 s (PS's ask, 12-15: the user's rule, a conduit joined to no live core dies back)
if (other) {
  const ln = P.lines.find((l) => l.owner === other.onLine), k = Math.round((other.body.left + other.body.right) / 2) - ln.x0;
  const live0 = PW.conduit.nodeLive(world, other.id);
  const cut = [k - sci(60), k + sci(60)].filter((q) => q >= 0 && q < ln.ys.length);
  for (const q of cut) ln.broken[q] = 1;
  // (read within the line's own watch - a few seconds, not one look at two: the five mountains' shorter trunk
  // read it a beat later, 12-19)
  let cutNow = false;
  for (let s = 0; s < 10 && !cutNow; s += 1) { for (const q of cut) ln.broken[q] = 1; pwApp.stepWorld(60); cutNow = !!other.cutOff && !PW.conduit.nodeLive(world, other.id); }
  for (let s = 0; s < 70 && !other.ruined; s += 1) { for (const q of cut) ln.broken[q] = 1; pwApp.stepWorld(60); }
  check(live0 && cutNow && other.ruined && (P.stats.teeNodesDecayed || 0) >= 1,
    `6. cut off from every live node of its side it is no node at once (${cutNow}), and decays within a minute (${other.ruined ? 'ruined' : 'still standing'})`);
} else info('6. no second node on this seed - the cut-off check skipped');
info(`tee-nodes laid: ${P.stats.teeNodes || 0}`);
return { checks };
