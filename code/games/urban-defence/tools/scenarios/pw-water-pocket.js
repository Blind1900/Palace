// WATER POCKETS (the user's 12-19 economy order, stage 5; behind PW.WATER_POCKETS on by default): the SIDE mountains hold sealed
// pockets of water deep in their rock - an ellipse of WATER with rock all round it, clear of every lake by sci(30) and of anything
// hollow, none in the centre mountain (the labyrinth's). pixel-world.html?det=1
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));
const L = world.layout, pockets = (L && L.pockets) || [];
const tall = (L.mountains || []).filter((mt) => !mt.centre && mt.height >= Li(300));
check(PW.WATER_POCKETS !== false, 'WATER_POCKETS is on by default');
info(`side mountains tall enough: ${tall.length} (${tall.map((mt) => `x${Math.round(mt.x)} h${Math.round(mt.height)}`).join(', ')}); pockets: ${pockets.length} (${pockets.map((p) => `x${p.x} y${p.y} ${p.rx}x${p.ry} ${p.cells} cells in mountain ${Math.round(p.mountain)}`).join('; ')})`);
check(tall.length === 0 || pockets.length >= 1, `1. the side mountains hold water pockets (${pockets.length} in ${tall.length} tall side mountains)`);
let sealed = 0, water = 0, offLake = 0, underground = 0;
const open = (id) => PW.mat.phase[id] <= PW.PHASE.GAS;
for (const p of pockets) {
  let inWater = 0, inCells = 0, leak = 0;
  for (let y = p.y - p.ry - 1; y <= p.y + p.ry + 1; y += 1) for (let x = p.x - p.rx - 1; x <= p.x + p.rx + 1; x += 1) {
    const u = (x - p.x) / p.rx, v = (y - p.y) / p.ry, id = PW.get(world, x, y) & 63;
    if (u * u + v * v <= 1) { inCells += 1; if (id === PW.M.WATER) inWater += 1; } else if (open(id) || (PW.getFlags(world, x, y) & (PW.FLAG.TUNNEL | PW.FLAG.HOLLOW))) leak += 1;
  }
  // (the ring just outside the ellipse: rock, or water of the pocket's own rounding - never air or a hollow)
  if (leak === 0) sealed += 1;
  if (inWater >= inCells * 0.95) water += 1;
  if (!(L.lakes || []).some((l) => p.x + p.rx + Li(30) >= l.x - l.half && p.x - p.rx - Li(30) <= l.x + l.half)) offLake += 1;
  if (p.y - p.ry > world.groundTop[p.x] + Li(100)) underground += 1;
}
check(pockets.length === 0 || water === pockets.length, `2. every pocket is water through (${water} of ${pockets.length})`);
check(pockets.length === 0 || sealed === pockets.length, `3. every pocket is sealed in rock - no air or hollow touches it (${sealed} of ${pockets.length})`);
check(pockets.length === 0 || offLake === pockets.length, `4. every pocket keeps sci(30) from the lakes (${offLake} of ${pockets.length})`);
check(pockets.length === 0 || underground === pockets.length, `5. every pocket lies deep under the mountain's surface (${underground} of ${pockets.length})`);
check(!pockets.some((p) => (L.mountains || []).some((mt) => mt.centre && Math.abs(p.x - mt.x) <= mt.half)), '6. none in the centre mountain');
// 7. still sealed after a minute of the world running (nothing leaks of itself)
pwApp.stepWorld(60 * 60);
let still = 0;
for (const p of pockets) { let inWater = 0, inCells = 0; for (let y = p.y - p.ry; y <= p.y + p.ry; y += 1) for (let x = p.x - p.rx; x <= p.x + p.rx; x += 1) { const u = (x - p.x) / p.rx, v = (y - p.y) / p.ry; if (u * u + v * v <= 1) { inCells += 1; if ((PW.get(world, x, y) & 63) === PW.M.WATER) inWater += 1; } } if (inWater >= inCells * 0.9) still += 1; }
check(pockets.length === 0 || still === pockets.length, `7. a minute on, every pocket still holds its water (${still} of ${pockets.length})`);
return { checks };
