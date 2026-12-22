// ECONOMY stage 5, the WGM half (the plan's §2.5; behind PW.MINESHAFTS on by default): the MINE is a seed kind - its headframe stands,
// a straight shaft goes down from the cage's mouth (the ladder beside it), an elevator duct runs down it, a landing room at the foot
// holds the MACHINE, and crude drifts are driven out to the nearest ore until they reach a FACE for PS's miners; world.mines carries
// it all. pixel-world.html?mode=game&start=test&side=left&det=1
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, eng = world.capitalGrowth;
const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
check(PW.MINESHAFTS !== false && (!G.KINDS || G.KINDS.mine === 'mine'), 'MINESHAFTS is on by default and the mine is a seed kind');
const pre = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'left' && c.start);
if (!pre) G.placeStart(m, 'left', Math.round(world.width * 0.14));
world.stock.left.hm = 5000; world.stock.left.energy = 3000; world.stock.left.sm = 600; world.stock.left.water = 400;
step(2);
const cap = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'left' && c.start);
check(!!cap, 'the left starting capital stands');
if (!cap) return { checks, shots };
// 1. an ore node in reach of the capital's ground, deep enough for a shaft; a mine seeded over it takes root
const nodes = (world.layout && world.layout.nodes) || [];
const ur = PW.BOTTOM_CUT_ROWS ? (world.height - world.layout.baseY) / (world.height - world.layout.baseY + PW.BOTTOM_CUT_ROWS) : 1;   // (the bottom cut: the mine's depths scale with the ground left)
const deep = nodes.filter((n) => (n.amount || 0) >= 40 && n.y >= world.groundTop[n.x] + Li(220) * ur && n.y <= world.height - Li(150) * ur && Math.abs(n.x - cap.x) < Li(2600));
deep.sort((a, b) => Math.abs(a.x - cap.x) - Math.abs(b.x - cap.x));
info(`ore nodes in reach: ${deep.length} (nearest ${deep[0] ? `x${deep[0].x} y${deep[0].y} amount ${deep[0].amount}` : 'none'})`);
let mine = null, note = '';
for (const n of deep.slice(0, 6)) {
  for (const d of [0, Li(80), -Li(80), Li(160), -Li(160)]) {
    const r = eng.drop(n.x + d, 'mine', m.sides.left.style, 'left', {});
    if (r && r.ok && r.city) { mine = r.city; break; }
    note = r && r.note || 'no answer';
  }
  if (mine) break;
}
check(!!mine, `a mine seed takes root near ore (${mine ? `#${mine.id} at ${mine.x}` : `none: ${note}`})`);
if (!mine) return { checks, shots };
let b = null;
for (let s = 0; s < 120 && !(b && b.canvas && !b.underConstruction); s += 1) { step(1); b = world.buildings[mine.main.owner - 1]; }
check(!!b && b.type === 'mine' && b.canvas && b.canvas.meta.type === 'mine' && !b.underConstruction, `2. its headframe stands (${b ? `#${b.id} ${b.type}, ${b.underConstruction ? 'a site' : 'built'}` : 'no record'})`);
if (!b || !b.canvas) return { checks, shots };
check(!!b.canvas.shaft && (b.cores || []).length === 1, `with the cage's mouth at ${b.canvas.shaft && b.ox + b.canvas.shaft.x} and one core`);
// 3. the shaft: dug straight down from the mouth, sunk within the window, the ladder beside it, its network a MINE's
let s = null;
for (let t = 0; t < 240 && !(s && s.sunk); t += 1) { step(1); s = mine.shaft; }
check(!!s && s.x === b.ox + b.canvas.shaft.x && s.top === b.ground, `3. the shaft goes down from the mouth (${s ? `x${s.x} from ${s.top}` : 'no shaft'})`);
check(!!s && s.sunk, `it is sunk in the window (${s ? `${s.y - s.top} rows to ${s.bottom}${s.done ? `, done: ${s.why}` : ''}` : '-'})`);
if (s) {
  const net = PW.tunnels.state(world).networks[s.net - 1];
  check(!!net && net.use === 'mine', `its network is a mine's (use ${net && net.use})`);
  let open = 0, rows = 0;
  // (a vein the shaft passes through is kept as ore in its column by design - digBox keepOre - and counts as the shaft's own)
  for (let y = s.top + Li(8); y < s.bottom; y += 1) { rows += 1; const id = PW.get(world, s.x, y) & 63; if ((id === PW.M.AIR && (PW.getFlags(world, s.x, y) & PW.FLAG.TUNNEL)) || id === PW.M.ORE) open += 1; }
  check(rows > 0 && open >= rows * 0.9, `the shaft's column is open tunnel from the mouth to the foot (${open} of ${rows} rows)`);
  let ladder = 0; for (let y = s.top + Li(8); y < s.bottom; y += 1) if (PW.getFlags(world, s.x - Li(2), y) & PW.FLAG.LADDER) ladder += 1;
  check(ladder >= rows * 0.5, `a ladder runs beside it (${ladder} of ${rows} rows)`);
  // 4. the elevator duct down the shaft and the machine at the foot
  check(s.lift === true && !!mine.machine && mine.machine.x === s.x && mine.machine.y === s.bottom, `4. the elevator duct is set (${s.lift}) and the MACHINE stands at the foot (${mine.machine && `${mine.machine.x},${mine.machine.y}`})`);
  const bg = world.backGrid, ducts = bg && PW.ducts && PW.ducts.list ? PW.ducts.list(bg) : (bg && bg.ducts) || [];
  const duct = Array.isArray(ducts) ? ducts.find((d) => d && d.owner === b.id && s.x >= d.x0 && s.x <= d.x1) : null;
  info(`ducts of the headframe: ${duct ? `one at ${duct.x0}..${duct.x1}, ${duct.yTop}..${duct.yBottom}` : `none found by list (${Array.isArray(ducts) ? ducts.length : 'no list'})`}`);
  // 5. drifts driven out to the ore: at least one branch, and within the window one reaches a face
  for (let t = 0; t < 300 && !s.branches.some((d) => d.face); t += 1) step(1);
  const faced = s.branches.filter((d) => d.face);
  check(s.branches.length >= 1, `5. drifts set out toward the ore (${s.branches.length}: ${s.branches.map((d) => `${d.end || 'driving'} toward x${d.node.x}`).join(', ')})`);
  check(faced.length >= 1, `one reaches a FACE for the miners (${faced.length}: ${faced.map((d) => `face ${d.face.x},${d.face.y} floor ${d.face.floor}`).join('; ')})`);
  if (faced[0]) { pwApp.focus(faced[0].face.at, faced[0].face.floor - Li(20), 4); await sleep(300); shots.push(await shot('mineshaft-face')); }
  pwApp.focus(s.x, s.top + Math.round((s.bottom - s.top) / 2), 2); await sleep(300); shots.push(await shot('mineshaft-shaft'));
  // 5b. CRUDE WORKINGS: the mine's shaft and drifts are left raw rock - no reinforced lining of its network's anywhere round them
  { let lined = 0, raw = 0; for (let y = s.top; y <= s.bottom + Li(40); y += 1) for (let x = s.x - Li(60); x <= s.x + Li(60); x += 1) { const id = PW.get(world, x, y) & 63; if (id === PW.M.REINFORCED && PW.getOwner(world, x, y) === net.owner) lined += 1; if ((PW.getFlags(world, x, y) & PW.FLAG.TUNNEL) && PW.getFlags(world, x, y) & PW.FLAG.RAW) raw += 1; }
    check(lined === 0, `5b. crude workings: no reinforced lining of the mine's round its shaft (${lined} cells; ${raw} still raw)`); }
  // 6. the record for PS's miners
  step(3);
  const rec = (world.mines || []).find((q) => q.city === mine.id);
  check(!!rec && rec.machine && rec.shaft && rec.shaft.sunk && rec.drifts.length === s.branches.length && rec.core && rec.posts && rec.posts.length >= 2, `6. world.mines carries it: machine ${rec && rec.machine && `${rec.machine.x},${rec.machine.y}`}, ${rec && rec.drifts.length} drifts, ${rec && rec.posts.length} posts, core ${rec && !!rec.core}`);
}
return { checks, shots };
