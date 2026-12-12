// The user's 12-12 item 1: NO GAPS - every root/conduit END touches a node, a core bed,
// the ground it works, or another conduit cell. The failure this hunts is a run's drawn
// line stopping short with OPEN AIR between it and its node: a dangling end. A tip buried
// in soil or ore is a WORKING tip, not a gap; a cut end over a crater is war, counted
// separately. Cell-level, so it judges every system's runs the same way.
const checks = []; const { world } = pwApp;
for (let s = 0; s < 8 * 60; s += 1) pwApp.stepWorld(60);
const W = world.width, H = world.height;
const cellsOf = new Map();   // runOwner -> [i...]
for (let y = 2; y < H - 2; y += 1) {
  for (let x = 2; x < W - 2; x += 1) {
    const o = PW.getOwner(world, x, y);
    if (o >= 63000) {
      let a = cellsOf.get(o); if (!a) cellsOf.set(o, a = []);
      a.push(y * W + x);
    }
  }
}
let runs = 0, ends = 0, dangling = 0; const flags = [];
const DIRS = [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1];
for (const [o, cells] of cellsOf) {
  if (cells.length < 6) continue;   // (a stub mid-stamp)
  runs += 1;
  const own = new Set(cells);
  for (const i of cells) {
    let same = 0;
    for (const d of DIRS) if (own.has(i + d)) same += 1;
    if (same > 2) continue;   // (an end cell of the drawn line has few same-run neighbours)
    ends += 1;
    let touches = false, air = 0;
    for (const d of DIRS) {
      const j = i + d;
      if (own.has(j)) continue;
      const x = j % W, y = (j / W) | 0;
      const oj = PW.getOwner(world, x, y);
      if (oj && oj !== o) { touches = true; break; }                     // another conduit, a line, a building's bed
      const m = PW.get(world, x, y) & 63;
      if (m !== 0 && m !== PW.M.WATER) { touches = true; break; }        // earth/ore: a working tip
      air += 1;
    }
    if (!touches && air >= 6) {
      dangling += 1;
      if (flags.length < 10) flags.push(`run ${o} end at (${i % W},${(i / W) | 0}) dangles in open air`);
    }
  }
}
checks.push(`${runs > 0 ? 'PASS' : 'FAIL'} conduit runs on the map (${runs}, ${ends} end cells judged)`);
checks.push(`${dangling === 0 ? 'PASS' : 'FAIL'} no conduit end dangles in open air - every end touches a node, a bed, its ground or another conduit (${dangling} dangling)`);
checks.push(`PASS flagged: ${flags.length ? flags.join(' | ') : 'none'}`);
return { checks };
