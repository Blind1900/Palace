// THE ARMY AT THE LAKES (PW.LAKE_WAIT - the Checklist's go 12-24, board/ARMY-AT-THE-LAKES-PLAN-ps.md; PS; run with det=1): s3 on
// b0239d7e - 137 of the right's men walked out on a main bridge's half-laid deck over the lake east of centre, dropped off its end into
// the gap and stood on the lake bed under the deck for the rest of the match, noWay. Here a lake in made ground - its bed a few rows
// under its surface, a deck over it on piers laid from both banks with a gap at its middle, its bridge record not built - and:
//   1. a man sent across from the west bank: he stops on the bank, never on the deck's end, never in the water;
//   2. a man set on the lake bed under the deck, sent anywhere: he wades out (crouched where he must) to a bank and up out of the water;
//   3. the gap laid and the bridge built: he crosses;
//   4. PW.LAKE_WAIT off: as before - he walks out on the deck.
const { world, layout } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const T = PW.troops, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const run = (secs, each) => { for (let k = 0; k < Math.round(secs * 60); k += 1) { pwApp.stepWorld(1); if (each && each(k)) return; } };
const set = (x, y, m) => { PW.set(world, x, y, m, { quiet: true }); PW.setLayer(world, 'deco', x, y, 0); };
// (a long level run, cleared: the levellest sci(1700) in the world's left half)
const L = sci(1700);
let X = 0, best = Infinity;
for (let x = sci(200); x + L < world.width / 2; x += sci(40)) {
  if ((world.buildings || []).some((b) => b && b.body && x + L > b.body.left && x < b.body.right)) continue;
  let lo = Infinity, hi = -Infinity; for (let xx = x; xx <= x + L; xx += sci(10)) { lo = Math.min(lo, world.groundTop[xx]); hi = Math.max(hi, world.groundTop[xx]); }
  if (hi - lo < best) { best = hi - lo; X = x; }
}
const g = Math.min(...Array.from({ length: L + 1 }, (_, d) => world.groundTop[X + d]));
for (let x = X; x <= X + L; x += 1) { for (let y = g - sci(200); y < g; y += 1) set(x, y, M.AIR); for (let y = g; y <= g + sci(40); y += 1) set(x, y, M.FILL); }
if (world.flora) { world.flora = world.flora.filter((r) => { const ax = r.anchorX ?? r.x; return ax < X - sci(5) || ax > X + L + sci(5); }); world.floraIndex = null; }
// (the lake: A..B, its surface at g, its bed DEEP rows under it - deeper than a man wades: a bridge or nothing - sand - its banks sheer; the deck at g - OVER,
// two rows, from A - EDGE to B + EDGE, a gap GAP wide at its middle; piers every PIER from the deck to the bed)
const A = X + sci(500), B = X + sci(1200), DEEP = sci(16), OVER = sci(16), EDGE = sci(20), GAP = sci(60), PIER = sci(120), mid = Math.round((A + B) / 2);
for (let x = A - DEEP * 3; x <= B + DEEP * 3; x += 1) {
  const d = x >= A && x <= B ? DEEP : 0;   // (its banks sheer, DEEP rows from the bed - as s3's: the bed 888, the bank top 883)
  if (!d) continue;
  for (let y = g; y < g + d; y += 1) set(x, y, M.WATER);
  for (let y = g + d; y <= g + d + sci(4); y += 1) set(x, y, M.SAND);
}
const deckY = g - OVER, x0 = A - EDGE, x1 = B + EDGE;
const layDeck = (from, to) => { for (let x = from; x <= to; x += 1) for (let y = deckY; y <= deckY + 1; y += 1) { set(x, y, M.BRIDGE); PW.setFlag(world, x, y, PW.FLAG.BRIDGE, true); } };
layDeck(x0, mid - GAP / 2 - 1); layDeck(mid + GAP / 2, x1);
for (let x = A + PIER / 2; x < B; x += PIER) for (let y = deckY + 2; y < g + DEEP; y += 1) for (const px of [x, x + 1]) { set(px, y, M.PILLAR); PW.setFlag(world, px, y, PW.FLAG.BRIDGE, true); }   // (its legs, flagged as WGM's are)
const br = { x0, x1, y: deckY, ys: new Int32Array(x1 - x0 + 1).fill(deckY), rows: 2, strong: true, piers: [], legGap: 0, sag: 0, laid: new Uint8Array(x1 - x0 + 1).fill(1), built: false, cores: [], test: true };
for (let x = mid - GAP / 2; x < mid + GAP / 2; x += 1) br.laid[x - x0] = 0;
(world.bridgeWorks || (world.bridgeWorks = [])).push(br);
for (let x = X; x <= X + L; x += 1) PW.refreshGroundTop(world, x);
info(`the lake ${A}..${B}, surface ${g}, bed ${g + DEEP}; the deck ${x0}..${x1} at ${deckY}, its gap ${mid - GAP / 2}..${mid + GAP / 2 - 1}; bridge built ${br.built}`);
const man = (x, y) => { const gx = Math.round(x), u = T.create(world, { x: gx + 0.5, y: y ?? world.groundTop[gx] - 1, side: 'right', style: 'modern', facing: 1 }); if (u) { u.hp = 1e6; u.game = { side: 'right', kind: 'trooper', order: { type: 'move' }, goal: null, born: 0 }; } return u; };
const drop = (u) => { if (!u) return; u.dead = true; const i = world.troops.indexOf(u); if (i >= 0) world.troops.splice(i, 1); };
const wet = (u) => { let d = 0; for (let y = Math.round(u.y); y > u.y - sci(20); y -= 1) if ((PW.get(world, Math.round(u.x), y) & 63) === M.WATER) d += 1; return d; };
const far = X + L - sci(40);
const where = (u) => `${Math.round(u.x)},${Math.round(u.y)}${wet(u) ? ' in water ' + wet(u) : ''}${u.noWay ? ' noWay' : ''}${u.route ? ' route ' + u.route.legs.length : ''}`;
// 1. from the west bank across: he stops on the bank
{
  const u = man(A - sci(160));
  T.goTo(world, u, far, world.groundTop[far] - 1);
  let worst = 0, onDeck = false;
  run(45, () => { worst = Math.max(worst, wet(u)); if (u.y <= deckY - 1 && u.x > x0 && u.x < x1) onDeck = true; });
  info(`1: ${where(u)}; deepest water ${worst}; on the deck ${onDeck}`);
  check(!onDeck && worst === 0 && u.x < A, `sent across a lake whose bridge is half laid, he waits on the bank (${where(u)}), never on the deck nor in the water`);
  await view('lake-wait-bank', A, g - sci(30), 5);
  drop(u);
}
// 2. set on the bed under the deck: he gets out
{
  const sx = mid - GAP / 2 - sci(80), u = man(sx, g + DEEP - 1);
  run(1);
  T.goTo(world, u, far, world.groundTop[far] - 1);
  let out = -1;
  run(120, (k) => { if (out < 0 && (u.x < A || u.x > B) && !(u.deep > 0) && u.onGround) { out = k; return true; } if (k % 600 === 599 && !u.route && !u.lakeOut) T.goTo(world, u, far, world.groundTop[far] - 1); });   // (re-ordered every 10 s, as his side's advance does)
  info(`2: ${where(u)}; out after ${out < 0 ? '-' : (out / 60).toFixed(1) + ' s'}; escapes ${T.stats.lakeEscapes || 0}`);
  check(out >= 0, `set on the lake bed under the deck, noWay, he wades out to a bank and up out of the water (${out < 0 ? 'not out in 90 s' : (out / 60).toFixed(1) + ' s'}, at ${where(u)})`);
  drop(u);
}
// 3. the gap laid, the bridge built: he crosses
{
  layDeck(mid - GAP / 2, mid + GAP / 2 - 1); br.laid.fill(1); br.built = true;
  for (let x = x0; x <= x1; x += 1) PW.refreshGroundTop(world, x);
  const u = man(A - sci(160));
  T.goTo(world, u, far, world.groundTop[far] - 1);
  run(60, () => u.x > B + sci(40));
  check(u.x > B, `the bridge built, he crosses it (${where(u)})`);
  drop(u);
  // (the gap again, for 4)
  for (let x = mid - GAP / 2; x < mid + GAP / 2; x += 1) { for (let y = deckY; y <= deckY + 1; y += 1) set(x, y, M.AIR); br.laid[x - x0] = 0; }
  br.built = false;
  for (let x = x0; x <= x1; x += 1) PW.refreshGroundTop(world, x);
}
// 4. flag off: he walks out on the half deck, as on s3
{
  PW.LAKE_WAIT = false;
  const u = man(A - sci(160));
  T.goTo(world, u, far, world.groundTop[far] - 1);
  let onDeck = false;
  run(45, () => { if (u.y <= deckY - 1 && u.x > A && u.x < x1) onDeck = true; });
  check(onDeck, `with PW.LAKE_WAIT off he walks out on the half-laid deck, as on s3 (${where(u)})`);
  drop(u);
  PW.LAKE_WAIT = undefined;
}
world.bridgeWorks = world.bridgeWorks.filter((w) => !w.test);
pwApp.setPaused(false);
return { checks, shots };
