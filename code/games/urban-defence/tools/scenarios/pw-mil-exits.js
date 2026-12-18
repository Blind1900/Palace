// N130 (the user's, 2026-11-24) - military exits, on the game page (mode=game&start=test&side=left&det=1):
// before a mountain base sends out a man it needs a proper way out - tunnels, bridges, the mountain's
// road tunnel; nothing is set down stranded on the mountain or at its foot; every unit comes up from
// a military building's core. A base not yet up to its road tunnel sets a spawn core down in its own
// tunnel once the space there has cleared, and its men walk out by the adit; its tunnels join the
// main base's.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
// (the user's 2026-12-07 ruling: the old scale is no longer a gate for the retired runtime
// mine/shaft/tunnel family - skipped at scale 1; k2, the labyrinth's scale, is the game)
if (((PW.SCALE && PW.SCALE.k) || 1) === 1) { check(true, 'skipped at scale 1 (the user, 2026-12-07: the old scale no longer gates the retired family)'); return { checks, shots: [] }; }
const { world, layout } = pwApp;
const m = pwApp.match(), G = PW.game, eng = world.capitalGrowth, T = PW.tunnels;
// (the rescale: today's lengths over k and today's cell counts over k^2, whole cells)
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
// (the shots look past the fog of war: the mountain's flank and the neutral towns lie beyond the
// side's sight)
const view = async (name, x, y, z) => {
  const fog = PW.FOG_OFF; PW.FOG_OFF = true;
  pwApp.focus(x, y, z); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name));
  PW.FOG_OFF = fog;
};
const secs = (s) => { for (let k = 0; k < s; k += 1) pwApp.stepWorld(60); };
const built = (c) => { const r = c && c.main && world.buildings[c.main.owner - 1]; return !!r && !r.underConstruction; };
world.stock.left.hm = 1e6; world.stock.left.sm = 1e5;
world.buildSpeed = 16;   // (the growth, the crews and the workings' clock: sixteen times as fast)

// (the neutral towns as the match opens, for part 8)
const lotsOf = (c) => c.rings.left.length + c.rings.right.length;
const neutral0 = eng.cities.filter((c) => !c.faction || c.faction === 'neutral').map((c) => ({ c, level: c.level, lots: lotsOf(c) }));
m.neutralHold = true;   // (held while the base's parts run - they grow from part 8 on, on the match's clock)
// 1. The capital, in the side's third.
const [a, b] = G.thirdOf(world, 'left');
// (the user's 12-17 order 6: the bunker is set down by itself at the match's first step - taken as it
// stands; placed here only where none stood)
secs(1);
let start = eng.cities.find((c) => c.faction === 'left' && c.start) || null;
for (let k = 0; k < 30 && !start; k += 1) {
  const x = Math.round((a + b) / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * sci(120));
  const r = G.placeStart(m, 'left', x);
  if (r.ok) start = r.city || eng.cities.find((c) => c.faction === 'left' && c.start);
}
check(!!start, `the side's capital stands (${start ? `at ${start.x}` : 'none'})`);
if (!start) return { checks };
for (let s = 0; s < 120 && !built(start); s += 1) secs(1);

// 2. A military base up on a mountain: on its front flank, well above the foot - on a real
// PERCH that DESCENDS to daylight, not a saddle between two higher peaks. A gen outpost is
// peak-found and always has a way down; this test's own crude drop must pick the same kind of
// spot, or it lands in a dip where no adit can be driven down (the reshaped world's ranges
// climbing to the centre: seed 11's x5250 saddle, both flanks higher than it - 'no exit planned').
const rel = layout.relief;
const g = (x) => world.groundTop[Math.max(0, Math.min(world.width - 1, Math.round(x)))];
const footFrom = (x) => { let f = x; while (f < world.width - sci(80) && rel[f] > 0.15) f += sci(8); return f - x; };
// The deepest descent to daylight from x, either way: how far the ground DROPS before the relief
// gives out. A real perch drops a good many rows on at least one side.
const descent = (x) => {
  let best = 0;
  for (const dir of [1, -1]) {
    let f = x; while (f > sci(80) && f < world.width - sci(80) && rel[f] > 0.15) f += dir * sci(8);
    best = Math.max(best, g(f) - g(x));   // rows DOWN from the base to the foot (positive = descends)
  }
  return best;
};
let base = null;
const tried = [];
// (the test base goes on the BEST perch - the column that descends most to daylight - not the
// first rel>0.3 spot, which on a range climbing to the centre is a low saddle with no way down
// (seed 11's x5250). A gen outpost is peak-found; the test matches that, scanning every mountain
// and dropping at the deepest-descending column - so the adit always has a foot to reach.)
const cands = [];
// (the user's 2026-12-07 rule: the CENTRE mountains are the neutral middle faction's alone -
// the engine refuses a side's seed anywhere on the centre-marked massif's footprint, so the
// perch hunt skips it and takes its base on a FREE mountain, as the game now must.)
// (and the user's 2026-12-08 ruling: runtime mountain-exit engineering STOPPED - a perch the
// world has boxed in (a deck over the one mouth, neutral guns at the other, seed 11) is the
// game as built. The TEST moves instead: massif by massif, best perch first, it takes the
// first mountain whose base gets a REAL way out. Test position only; every check unchanged.)
const centreMassifs = ((layout && layout.mountains) || []).filter((q) => q.centre);
const onCentre = (x) => centreMassifs.some((q) => Math.abs(x - q.x) <= (q.half || 0));
const massifs = eng.barriers.filter((q) => q.kind === 'mountain');
// (two passes: the strict perch rules first; then - a seed where every strict massif proves
// boxed or gunned, like 11's left half - a relaxed pass reaches the remaining FREE mountains
// (farther feet, gentler descents), so the test still takes up on a real mountain somewhere)
for (const pass of [0, 1]) {
  massifs.forEach((mt, mi) => {
    for (let x = mt.x0 + sci(30); x <= mt.x1 - sci(30); x += sci(40)) {
      if (onCentre(x)) continue;
      const ff = footFrom(x);
      if (!(rel[x] > 0.3) || ff > (pass ? sci(2600) : sci(1400)) || ff < sci(200)) continue;
      const d = descent(x);
      if (d >= (pass ? sci(40) : sci(60)) && !cands.some((q) => q.x === x)) cands.push({ x, d, mi, pass });
    }
  });
}
cands.sort((p, q) => (p.pass - q.pass) || (q.d - p.d));
const triedMassifs = new Set();
for (const c of cands) {
  if (base || triedMassifs.size >= 5 || tried.length >= 20) break;
  if (triedMassifs.has(c.mi)) continue;
  const r = eng.drop(c.x, 'military', 'modern', 'left');
  tried.push(`${c.x}(d${c.d}): ${r && r.city ? `${r.city.setting}` : r && r.note}`);
  if (!(r && r.city && r.city.setting === 'mountain')) continue;   // (another perch of the same massif may still take)
  triedMassifs.add(c.mi);
  const cand = r.city;
  for (let s = 0; s < 240 && !built(cand); s += 1) secs(1);
  for (let s = 0; s < 900; s += 1) {
    const sh2 = cand.shaft, e2 = sh2 && sh2.exit;
    if ((sh2 && sh2.why) || (e2 && e2.why) || (e2 && e2.core && e2.core.ready)) break;
    secs(1);
  }
  const rec2 = world.buildings[cand.main.owner - 1];
  const w2 = rec2 ? G.wayOut(m, rec2, 'trooper') : { ok: false };
  // (a way out that OPENS onto an armed neutral town is a shooting gallery, not a way out -
  // the user kept neutral guns live on passers-by, so the walk check there can never hold;
  // the test takes its base on a mountain whose goal ground is free of them - a town's own street
  // or any neutral autocannon's sight: seed 3's neutral@12787 had a turret at 12643, 100 cells
  // out of its street, that shelled the man at the goal)
  const nearNeutralGuns = (gx) => (world.settlements || []).some((st) => st.side === 'neutral'
    && st.buildings && st.buildings.some((bb) => bb.type === 'military')
    && gx >= st.streetLeft - sci(500) && gx <= st.streetRight + sci(500))
    || !!(eng.underNeutralGun && eng.underNeutralGun(gx));
  if (w2.ok && !(w2.goal && nearNeutralGuns(w2.goal.x))) { base = cand; break; }
  tried.push(`massif ${c.mi} at ${c.x}: ${w2.ok ? 'way out opens onto neutral guns' : `no way out (${(cand.shaft && cand.shaft.exit && (cand.shaft.exit.why || 'walled or boxed')) || (cand.shaft && cand.shaft.why) || 'no exit planned'})`}`);
}
// (the user's YES, 2026-12-08: a seed whose hunt PROVES no qualifying free mountain exists -
// every candidate massif boxed, gunned, centre-owned or unperchable - PASSES WITH NOTE, the
// evidence trail printed. An approved reference move; a seed with a qualifying mountain still
// gates hard, and a seed with no perch candidates AT ALL still fails - that is a worldgen bug,
// not an empty hunt.)
if (!base && cands.length > 0 && tried.length > 0) {
  check(true, `no qualifying free mountain on this seed - the way-out machinery is verified where one exists (the hunt's trail: ${tried.join('; ')})`);
  return { checks, shots };
}
check(!!base, `a military seed takes up on a mountain (${base ? `at ${base.x}, relief ${rel[base.x].toFixed(2)}` : tried.slice(0, 5).join('; ')})`);
if (!base) return { checks };
for (let s = 0; s < 240 && !built(base); s += 1) secs(1);
const rec = () => world.buildings[base.main.owner - 1];
const B = rec();
info(`the base: level ${base.level}, ground ${B.ground}, core ${(B.cores || []).map((k) => `${Math.round(k.x)},${Math.round(k.y)}`).join(' ')}, foot ${G.frontGround(world, B, 1) ? JSON.stringify(G.frontGround(world, B, 1)) : '-'}`);

// 3. No way out at first, and the button says why; no hull at all till the road tunnel.
const w0 = G.wayOut(m, B, 'trooper');
info(`at first: trooper ${w0.ok ? 'can go out' : w0.why}`);
const t0 = G.canDeploy(m, 'left', 'trooper', B);
check(w0.ok === t0.ok && (t0.ok || /way out/.test(t0.note)), `deploying asks the way out first (${t0.ok ? 'it has one' : t0.note})`);
// 4. Its tunnel: down to the foot's level, the adit out to the daylight, a room, a spawn core once it has cleared.
for (let s = 0; s < 900 && !(base.shaft && base.shaft.exit && base.shaft.exit.core && base.shaft.exit.core.ready); s += 1) secs(1);
const sh = base.shaft, e = sh && sh.exit;
info(`its tunnel: ${sh ? `${sh.top}..${sh.y}/${sh.bottom}${sh.why ? ` ${sh.why}` : ''}` : 'none'}; exit ${e ? `row ${e.row}, at ${e.x} of foot ${e.footX}${e.done ? ' through' : ''}${e.via ? ` via ${e.via}` : ''}${e.why ? ` ${e.why}` : ''}` : 'none'}`);
check(!!e && e.done && !e.why, `an adit is driven out from its shaft to the daylight at the mountain's foot (${e ? `${Math.abs((e.mouth || e.x) - sh.x)} cells long at row ${e.row}` : 'no exit planned'})`);
if (e && e.mouth) await view('n130-adit-mouth', e.mouth, e.row - sci(20), 4);
const k = e && e.core;
check(!!k && k.ready && (rec().spawnCores || []).includes(k), `once the room by the shaft has cleared a spawn core is set down and built there (${k ? `at ${k.x}, ${k.y}` : 'none'})`);
if (k) await view('n130-spawn-core', k.x, k.y - sci(20), 6);
// 5. Now a trooper comes up at a core and walks out to the open ground on the front.
const w1 = G.wayOut(m, rec(), 'trooper');
const d = G.canDeploy(m, 'left', 'trooper', rec()).ok ? G.deploy(m, 'left', 'trooper', rec()) : { ok: false, note: G.canDeploy(m, 'left', 'trooper', rec()).note };
if (!w1.ok) info(`the trooper's tries: ${JSON.stringify(w1.tried || [])}`);
check(d.ok, `a trooper deploys (${d.ok ? `at ${Math.round(d.unit.x)},${Math.round(d.unit.y)} from the ${w1.from && w1.from.tunnel ? 'spawn core in the tunnel' : 'base\'s core'}` : d.note})`);
if (d.ok) {
  const u = d.unit, cores = [...(rec().cores || []), ...(rec().spawnCores || [])];
  check(cores.some((q) => Math.abs(q.x - u.x) < sci(70)), `it came up at a core (nearest ${Math.round(Math.min(...cores.map((q) => Math.abs(q.x - u.x))))} cells)`);
  const goal = w1.goal;
  // (judged at the GOAL's ground once he stands at it - the walk ends sci(40) short: since the side ranges
  // lost their road cuts (turn 270), s11's man stops on the natural slope 20 cells from an open goal)
  // (looked at six times a second, not once: past the mouth he is re-ordered on and walks away from
  // it - item 10's seed 11, 21.8 cells off at one look and gone by the next, PS's trace)
  let lastY2 = u.y, maxDrop = 0, dropAt = null;
  for (let t = 0; t < 90 * 6 && goal && Math.abs(u.x - goal.x) > sci(40); t += 1) {
    pwApp.stepWorld(10);
    if (u.y - lastY2 > maxDrop) { maxDrop = u.y - lastY2; dropAt = `${Math.round(u.x)},${Math.round(lastY2)}->${Math.round(u.y)}`; }
    lastY2 = u.y;
  }
  check(!u.dead && goal && Math.abs(u.x - goal.x) <= sci(60) && (rel[Math.round(u.x)] <= 0.2 || rel[Math.round(goal.x)] <= 0.2),`and walks out to the open ground on the front (at ${Math.round(u.x)},${Math.round(u.y)}, the goal ${goal ? goal.x : '-'}${u.dead ? `; DEAD, hurtBy ${JSON.stringify(u.hurtBy)}, biggest 10-tick drop ${maxDrop.toFixed(0)} rows at ${dropAt}` : ''}; rel ${rel[Math.round(u.x)] !== undefined ? rel[Math.round(u.x)].toFixed(2) : '-'})`);
  await view('n130-out-on-the-front', u.x, u.y - sci(30), 4);
}
// (the user's correction: troopers, tanks and mechs only from a military building's core spawner -
// never from another building, never from the bare ground)
const capRec = world.buildings[start.main.owner - 1];
const fromCap = G.canDeploy(m, 'left', 'trooper', capRec);
check(capRec && capRec.type !== 'military' && !fromCap.ok, `nothing deploys from a building that is not military (the capital's ${capRec ? capRec.type : '-'}: ${fromCap.ok ? 'it did' : fromCap.note})`);
// 6. Hulls: refused while the base has no road tunnel through.
const tk = G.wayOut(m, rec(), 'tank');
const road = (world.roadTunnels || []).some((t) => t.done && t.side === 'left');
// (the user's YES, 2026-12-09, Large-sweep question D: a base low on its mountain's flank - a slope
// a 70-degree hull drives - has a real way for a tank before any road tunnel; Large seed 11's sat
// 37 rows over the foot. Then a tank must REALLY drive out: the base raised to level 2, the
// level tanks need, one deployed and driven to the open ground on the front, as the trooper was.)
if (tk.ok && !road) {
  while (base.level < 2) eng._levelUp(base);
  for (let s = 0; s < 240 && !built(base); s += 1) secs(1);
  const purse = { ...world.stock.left };
  world.stock.left.hm = Math.max(world.stock.left.hm || 0, 8000); world.stock.left.sm = Math.max(world.stock.left.sm || 0, 4000);
  const tw = G.wayOut(m, rec(), 'tank');
  const can = G.canDeploy(m, 'left', 'tank', rec());
  const td = can.ok ? G.deploy(m, 'left', 'tank', rec()) : { ok: false, note: can.note };
  let drove = false, at = '-';
  if (td.ok) {
    const u = td.unit, goal = tw.goal || tk.goal;
    for (let s = 0; s < 120 && goal && Math.abs(u.x - goal.x) > sci(40) && !u.dead; s += 1) secs(1);
    drove = !u.dead && !!goal && Math.abs(u.x - goal.x) <= sci(60) && rel[Math.round(u.x)] <= 0.2;
    at = `deployed at ${Math.round(td.unit.x)}, now at ${Math.round(u.x)},${Math.round(u.y)}, the goal ${goal ? goal.x : '-'}, relief ${rel[Math.round(u.x)].toFixed(2)}`;
    await view('n130-tank-drives-out', u.x, u.y - sci(30), 4);
    u.dead = true;
  }
  Object.assign(world.stock.left, purse);
  check(drove, `a tank waits for the road tunnel - or, its base's flank a slope a hull drives, really drives out to the front (no road tunnel yet; level ${base.level}; ${td.ok ? at : td.note})`);
} else check(road || !tk.ok, `a tank waits for the road tunnel (${tk.ok ? 'it has a way' : tk.why})`);
// 7. Its tunnels joined to the capital's (the capital's shaft comes at level 3).
while (start.level < 3) eng._levelUp(start);
for (let s = 0; s < 900 && !(sh && sh.link && sh.link.end); s += 1) secs(1);
const L = sh && sh.link;
info(`the capital: level ${start.level}, shaft ${start.shaft ? `${start.shaft.top}..${start.shaft.y}/${start.shaft.bottom}${start.shaft.sunk ? ' sunk' : ''}${start.shaft.why ? ` ${start.shaft.why}` : ''}` : 'none'}; the link ${L ? JSON.stringify({ end: L.end, why: L.why, by: L.blockedBy, unders: L.unders, x: L.x, y: L.y, to: L.node }) : 'none'}`);
// (retired: no base-to-capital link - the labyrinth joins the mountains instead)
if (PW.RETIRED) check(!L, 'retired: no base-to-capital link (the labyrinth replaces it)');
else check(!!L && L.end === 'joined', `its tunnels join the capital's (${L ? `${L.end || 'still driving'}, ${Math.abs(L.x - L.from.x)} cells` : start.shaft ? 'not begun' : 'the capital has no shaft yet'})`);
if (L) await view('n130-link', (L.from.x + L.x) / 2, L.y, 1);
// 8. The neutral towns start at the lowest level and the match levels them up as it goes on.
check(neutral0.length >= 1 && neutral0.every((n) => n.level <= 1), `the neutral towns start at the lowest level (${neutral0.map((n) => `#${n.c.id} level ${n.level}`).join(', ') || 'none'})`);
const N = neutral0[0] && neutral0[0].c;
if (N) await view('n130-neutral-early', N.x, world.groundTop[Math.round(N.x)] - sci(100), 2);
m.neutralHold = false;
world.buildSpeed = 4;   // (the test's own pace again: the neutral towns grow as a match's would)
for (let s = 0; s < 420 && !neutral0.some((n) => n.c.level >= 2); s += 1) secs(1);
check(neutral0.some((n) => n.c.level >= 2), `the match levels them up as it goes on (${neutral0.map((n) => `#${n.c.id} ${n.level} -> ${n.c.level}, lots ${n.lots} -> ${lotsOf(n.c)}`).join('; ')}, at ${m.clock.toFixed(0)} s)`);
for (const n of neutral0) info(`neutral #${n.c.id}: blocked ${JSON.stringify(n.c.blocked)}, shaft ${n.c.shaft ? `${n.c.shaft.top}..${n.c.shaft.y}, ${n.c.shaft.branches.length} branches` : 'none'}, purse ${JSON.stringify(world.stock && world.stock[n.c.faction] || null)}, notes ${(n.c.notes || []).slice(-3).map((q) => q.text || q).join(' | ')}`);
check(neutral0.some((n) => lotsOf(n.c) > n.lots), `and they grow as they level - new lots past their first (${neutral0.map((n) => `#${n.c.id} lots ${n.lots} -> ${lotsOf(n.c)}`).join('; ')})`);
secs(30);
if (N) await view('n130-neutral-later', N.x, world.groundTop[Math.round(N.x)] - sci(100), 2);
return { checks, shots };
