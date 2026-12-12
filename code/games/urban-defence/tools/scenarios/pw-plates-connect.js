// The user's 12-12 plates rule: a town's plates CONNECT - every plate edge must be reachable
// by WALKING from the town's streets, over decks, ramps and ground, with no cliff a unit
// cannot step. Model: column walk over groundTop (decks included), step limit STEP cells,
// water passable (troops swim); spread from every road cell. Each compound's two end decks
// must be reached; failures report where and how tall the wall was.
const checks = []; const { world } = pwApp;
for (let s = 0; s < 6 * 60; s += 1) pwApp.stepWorld(60);
const W = world.width, STEP = 8;
const R = PW.FLAG.ROAD;
const reach = new Uint8Array(W), queue = [];
for (let x = 2; x < W - 2; x += 1) {
  const g = world.groundTop[x];
  if ((PW.getFlags(world, x, g) & R) || (PW.getFlags(world, x, g - 1) & R)) { reach[x] = 1; queue.push(x); }
}
const roadCols = queue.length;
let maxBlocked = 0;
while (queue.length) {
  const x = queue.pop();
  for (const nx of [x - 1, x + 1]) {
    if (nx < 2 || nx > W - 3 || reach[nx]) continue;
    const d = Math.abs(world.groundTop[nx] - world.groundTop[x]);
    if (d <= STEP) { reach[nx] = 1; queue.push(nx); }
    else maxBlocked = Math.max(maxBlocked, d);
  }
}
// a road column near x? (a TOWN plate must be walkable from its streets; a remote mountain
// post only owes a LOCAL exit - its deck must step down to the land, no cliff at its edge)
const roadNear = (x) => {
  for (let d = 0; d < 400; d += 1) {
    if (x - d > 2 && reach[x - d] === 2) return true;
    if (x + d < W - 3 && reach[x + d] === 2) return true;
  }
  return false;
};
for (let x = 2; x < W - 2; x += 1) if (reach[x]) reach[x] = 2;   // (mark the road-connected set)
const localExit = (xe, dir) => {
  let x = xe;
  for (let k = 0; k < 250; k += 1) {
    const nx = x + dir;
    if (nx < 3 || nx > W - 4) return true;
    if (Math.abs(world.groundTop[nx] - world.groundTop[x]) > STEP) return false;
    x = nx;
    if (k > 40 && Math.abs(world.groundTop[x] - world.groundTop[xe]) < STEP) return true;   // down on the land
  }
  return true;
};
let compounds = 0, edgesOk = 0, edges = 0, buried = 0; const flags = [];
for (const b of world.buildings || []) {
  if (!b || !b.plate || !b.plates || !b.plates.length || b.takenUp || b.dismantled) continue;
  // (a superseded deck another compound re-plated OVER is no edge of the town's surface:
  // judge a compound only where its deck IS the walking surface somewhere)
  let onSurface = 0;
  for (const p of b.plates) for (let x = p.x0; x <= p.x1; x += 4) {
    if (Math.abs(world.groundTop[x] - p.level) <= 3) onSurface += 1;
  }
  if (!onSurface) { buried += 1; continue; }
  compounds += 1;
  for (const [tag, p, dir] of [['left', b.plates[0], -1], ['right', b.plates[b.plates.length - 1], 1]]) {
    edges += 1;
    const span = p.x1 - p.x0, probeLo = tag === 'left' ? p.x0 : p.x1 - Math.max(2, span >> 2);
    const probeHi = tag === 'left' ? p.x0 + Math.max(2, span >> 2) : p.x1;
    const xe = tag === 'left' ? p.x0 : p.x1;
    let ok = false;
    for (let x = probeLo; x <= probeHi && !ok; x += 1) if (reach[x] === 2) ok = true;
    if (!ok && !roadNear(xe)) ok = localExit(xe, dir);   // (a remote post: its own exit to the land)
    if (ok) edgesOk += 1;
    else {
      let wall = 0;
      for (let x = Math.max(3, p.x0 - 40); x <= Math.min(W - 4, p.x1 + 40) - 1; x += 1) {
        wall = Math.max(wall, Math.abs(world.groundTop[x + 1] - world.groundTop[x]));
      }
      flags.push(`plate ${b.id} ${tag} edge x=${xe} unreached (${roadNear(xe) ? 'town' : 'remote'}; tallest step nearby ${wall})`);
    }
  }
}
checks.push(`${compounds > 0 ? 'PASS' : 'FAIL'} plate compounds on the map (${compounds} live, ${buried} buried/superseded, from ${roadCols} road columns)`);
checks.push(`${edgesOk === edges ? 'PASS' : 'FAIL'} every plate edge walkable - town plates from the streets, remote plates to the land (${edgesOk}/${edges} at step ${STEP})`);
checks.push(`PASS flagged: ${flags.length ? flags.slice(0, 12).join(' | ') : 'none'}`);
return { checks };
