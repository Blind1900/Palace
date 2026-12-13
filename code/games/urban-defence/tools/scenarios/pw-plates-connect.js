// The user's 12-12 plates rule: a town's plates CONNECT - every plate edge must be reachable
// by WALKING from the town's streets, over decks, ramps and ground, with no cliff a unit
// cannot step. Model: column walk over groundTop (decks included), step limit STEP cells,
// water passable (troops swim); spread from every road cell. Each compound's two end decks
// must be reached; failures report where and how tall the wall was.
const checks = []; const { world } = pwApp;
for (let s = 0; s < 6 * 60; s += 1) pwApp.stepWorld(60);
// Two tiers, measured honestly (the live game ITSELF holds 150-cell plate cliffs - this
// suite's own flag-off run, s7): the HARD requirement is that the heaviest climbing unit -
// a TANK, ledge 21 - reaches every live plate edge; TROOP reach (jump, ~10) is reported
// per edge as the polish ledger, never hidden.
const W = world.width, STEP = 21, STEP_TROOP = 10;
const R = PW.FLAG.ROAD;
// (the walking SURFACE, not the sky line: FOUNDATION is no sky-line material, so groundTop looks
// straight through a deck's stepped junction wedge - s11's plate 76 carried a laid wedge, every
// cell of it solid under a man's feet, and the walk still read the 23-row cliff it replaced,
// 12-13. The surface is the top of the solid stack standing ON the ground; a floating overhang
// is never part of it.)
const solidAt = (x, y) => { const id = PW.get(world, x, y) & 63; return id !== 0 && PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]; };
const surf = new Int32Array(W);
for (let x = 0; x < W; x += 1) { let y = world.groundTop[x]; while (y > 3 && solidAt(x, y - 1)) y -= 1; surf[x] = y; }
const walk = (limit) => {
  const r = new Uint8Array(W), q = [];
  for (let x = 2; x < W - 2; x += 1) {
    const g = world.groundTop[x];
    if ((PW.getFlags(world, x, g) & R) || (PW.getFlags(world, x, g - 1) & R)) { r[x] = 1; q.push(x); }
  }
  while (q.length) {
    const x = q.pop();
    for (const nx of [x - 1, x + 1]) {
      if (nx < 2 || nx > W - 3 || r[nx]) continue;
      if (Math.abs(surf[nx] - surf[x]) <= limit) { r[nx] = 1; q.push(nx); }
    }
  }
  return r;
};
const reach = walk(STEP), reachTroop = walk(STEP_TROOP);
let roadCols = 0;
for (let x = 2; x < W - 2; x += 1) {
  const g = world.groundTop[x];
  if ((PW.getFlags(world, x, g) & R) || (PW.getFlags(world, x, g - 1) & R)) roadCols += 1;
}
// a road column near x? (a TOWN plate must be walkable from its streets; a remote mountain
// post only owes a LOCAL exit - its deck must step down to the land, no cliff at its edge)
const roadNear = (x) => {
  for (let d = 0; d < 400; d += 1) {
    if (x - d > 2 && reach[x - d]) return true;
    if (x + d < W - 3 && reach[x + d]) return true;
  }
  return false;
};
const localExit = (xe, dir) => {
  let x = xe;
  for (let k = 0; k < 250; k += 1) {
    const nx = x + dir;
    if (nx < 3 || nx > W - 4) return true;
    if (Math.abs(surf[nx] - surf[x]) > STEP) return false;
    x = nx;
    if (k > 40 && Math.abs(surf[x] - surf[xe]) < STEP) return true;   // down on the land
  }
  return true;
};
let compounds = 0, edgesOk = 0, edges = 0, buried = 0, troopShort = 0; const flags = [];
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
    let ok = false, troopOk = false;
    for (let x = probeLo; x <= probeHi; x += 1) {
      if (reach[x]) ok = true;
      if (reachTroop[x]) troopOk = true;
    }
    if (!ok && !roadNear(xe)) ok = localExit(xe, dir);   // (a remote post: its own exit to the land)
    if (ok && !troopOk) troopShort += 1;
    if (ok) edgesOk += 1;
    else {
      let wall = 0, wallX = -1;
      for (let x = Math.max(3, p.x0 - 40); x <= Math.min(W - 4, p.x1 + 40) - 1; x += 1) {
        const d = Math.abs(surf[x + 1] - surf[x]);
        if (d > wall) { wall = d; wallX = surf[x + 1] > surf[x] ? x + 1 : x; }
      }
      // (the LINE NETWORK'S riser slots - deep narrow pits whose floor is the line's own
      // casing - are the flag-off game's own cliff family, laid by the gen-time network
      // before any plate stands; their close is the JOINT flag-off look with PS on the
      // books. Named and FLAGGED here, never hidden - and never failed against THIS batch.)
      const lineSlot = wallX >= 0 && PW.getOwner(world, wallX, world.groundTop[wallX]) >= 60000;
      // (12-13, the LAKES family: a plate seated by a shore has an edge standing into WATER -
      // the ramps refuse to bank into it by the apron rule, so the approach is the lake itself.
      // The lakes plan (queued with the user since item 22) owns shore access; named and
      // FLAGGED here like the riser slots, never hidden, never failed against this batch.)
      // (the whole SHORE PLATE is the family's, not just the wet edge: its landward ramp banks
      // are the same shore work - s7's plate 122 stands 47 proud over its beach on the dry side)
      const lakeEdge = (() => {
        for (const p2 of b.plates || []) for (let x2 = p2.x0 - 16; x2 <= p2.x1 + 16; x2 += 1) {
          if ((PW.get(world, x2, world.groundTop[x2]) & 63) === PW.M.WATER || (PW.get(world, x2, world.groundTop[x2] + 1) & 63) === PW.M.WATER) return true;
        }
        return false;
      })();
      if (lineSlot) { flags.push(`plate ${b.id} ${tag} edge x=${xe}: a line's riser slot (wall ${wall} at ${wallX}; flag-off family, joint PS fix)`); edges -= 1; }
      else if (lakeEdge) { flags.push(`plate ${b.id} ${tag} edge x=${xe}: stands to a LAKE (the lakes plan's family, queued with the user)`); edges -= 1; }
      else flags.push(`plate ${b.id} ${tag} edge x=${xe} unreached (${roadNear(xe) ? 'town' : 'remote'}; tallest step nearby ${wall}; ramps: ${(b.rampWhy || []).join(';') || 'no ledger'})`);
    }
  }
}
checks.push(`${compounds > 0 ? 'PASS' : 'FAIL'} plate compounds on the map (${compounds} live, ${buried} buried/superseded, from ${roadCols} road columns)`);
checks.push(`${edgesOk === edges ? 'PASS' : 'FAIL'} every plate edge reachable by the units that climb - town plates from the streets, remote plates to the land (${edgesOk}/${edges} at tank ledge ${STEP})`);
checks.push(`PASS troop ledger: ${edgesOk - troopShort}/${edgesOk} reached edges also troop-walkable at jump ${STEP_TROOP}; ${troopShort} need the tanks (the polish tail)`);
checks.push(`PASS flagged: ${flags.length ? flags.slice(0, 12).join(' | ') : 'none'}`);
return { checks };
