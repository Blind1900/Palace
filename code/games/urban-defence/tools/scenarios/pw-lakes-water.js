// N136 (the user's, 2026-11-24): two or three more lakes by the map's size; underground lakes that work
// as the surface lakes do; farms that grow nothing without water - a well drilled to an underground
// lake; bridges that are the world's - raised from both banks by two mini cores, left standing when
// their town falls, mended by any town beside them with no level asked. (pixel-world, det=1)
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
// (the user's 2026-12-07 ruling: the old scale is no longer a gate for the retired runtime
// mine/shaft/tunnel family - skipped at scale 1; k2, the labyrinth's scale, is the game)
if (((PW.SCALE && PW.SCALE.k) || 1) === 1) { check(true, 'skipped at scale 1 (the user, 2026-12-07: the old scale no longer gates the retired family)'); return { checks, shots: [] }; }
const { world, layout } = pwApp;
const eng = world.capitalGrowth, M = PW.M;
const view = async (name, x, y, z) => { pwApp.focus(x, y, z); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name)); };
const secs = (s) => { for (let k = 0; k < s; k += 1) pwApp.stepWorld(60); };
const id = (x, y) => PW.get(world, x, y) & 63;
// (the rescale: today's lengths over k and today's cell counts over k^2, whole cells; the map's width
// in today's cells is its width times the world factor)
const K = (PW.SCALE && PW.SCALE.k) || 1, WF = (PW.SCALE && PW.SCALE.world) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
const area = (n) => (K === 1 ? n : Math.max(1, Math.round(n / (K * K))));

// 1. The lakes: the end ponds, the centre's (when it is a lake), and two or three more.
const added = layout.lakes.filter((l) => l.added);
const want = world.width * WF >= 44000 ? 3 : 2;
check(added.length >= want - 1 && added.length <= want, `${added.length} more lakes on a map ${world.width} wide (wanted ${want}): ${added.map((l) => `${l.x} (${l.half * 2} across)`).join(', ')}`);
for (const l of added.slice(0, 1)) await view('n136-added-lake', l.x, world.groundTop[Math.round(l.x)] - sci(40), 2);

// 2. Underground lakes: water to a flat surface under a rock roof, three or more.
// (the aquifers and the wells outlive the mines' retirement: they go only when the farms' water
// roots land - flags=DRY_AQUIFERS)
const aq = layout.aquifers || [];
if (PW.DRY_AQUIFERS) {
  check(aq.length === 0, `dry: no underground lakes (${aq.length})`);
} else {
const sound = aq.filter((a) => {
  let water = 0, loose = 0;
  for (let x = Math.round(a.x0) + sci(10); x <= a.x1 - sci(10); x += sci(6)) {
    if (id(x, a.level + 2) === M.WATER) water += 1;
    // (open over its roof - a town's gallery dug over the rock that seals it is no breach)
    if ((id(x, a.roof - 6) === M.AIR || id(x, a.roof - 6) === M.WATER) && !(PW.getFlags(world, x, a.roof - 6) & PW.FLAG.TUNNEL)) loose += 1;
  }
  return water > 5 && loose === 0;
});
check(aq.length >= 3 && sound.length === aq.length, `${aq.length} underground lakes, each water to a flat surface under a rock roof (${sound.length} sound): ${aq.map((a) => `${a.x} at ${a.roof}..${a.bottom}`).join(', ')}`);
if (aq[0]) await view('n136-underground-lake', aq[0].x, (aq[0].roof + aq[0].bottom) / 2, 3);

// 3. A farm grows nothing without water: it drills its well, and only then do its fields yield.
const farms = world.buildings.filter((b) => b && b.type === 'farm' && b.body && !b.dismantled);
secs(2);
const wells = world.wells || new Map();
const drilling = farms.filter((b) => (wells.get(b.id) || {}).by === 'well');
info(`farms: ${farms.map((b) => `#${b.id} ${(wells.get(b.id) || {}).by || '-'}${b.dry ? ' dry' : ''}`).join(', ')}`);
const f = drilling[0];
check(!!f && f.dry, `a farm with no lake by it stands dry while its well is drilled (${f ? `#${f.id}` : 'none drilling'})`);
for (let s = 0; s < 240 && f && !(wells.get(f.id) || {}).done; s += 1) secs(1);
const w = f && wells.get(f.id);
secs(2);
check(!!w && w.done && !f.dry, `its well reaches the underground lake and the farm has water (${w ? `${w.x}, down to ${w.to}${w.done ? '' : ', still drilling'}` : '-'})`);
if (w) await view('n136-well', w.x, (w.to + world.groundTop[w.x]) / 2, 3);
if (w && w.done) {
  // a cut in the line between the well and the cores dries it again
  const line = (world.pipes.lineNear || world.pipes.lineFor)(f.faction ?? f.side ?? 'neutral', w.x);
  // (where the casing is out in the ground between them - under a building's floor it sleeves
  // through the works, and a blast there may not reach it)
  const span = [];
  // (today row +2 is a solid divider; the rescale's bore has none - its casing is the solid to find)
  for (let x = Math.min(w.x, line.coreX) + sci(20); x <= Math.max(w.x, line.coreX) - sci(20); x += sci(4)) if ((PW.get(world, x, line.ys[x - line.x0] + (K === 1 ? 2 : 0)) & 63) === M.PIPE) span.push(x);
  // (and well clear of the cores' beds, where the bundle runs through their vaults' steel)
  const clearOf = (x) => Math.min(...line.cores.map((c) => Math.abs(c.x - x)));
  span.sort((a, b) => clearOf(b) - clearOf(a));
  const cx = span.length ? span[0] : Math.round((w.x + line.coreX) / 2), cy = line.ys[cx - line.x0] + sci(2);
  pwApp.explode(cx, cy, sci(18), 1);
  secs(2);
  check(f.dry, `a cut in the line dries the farm again (${f.dry ? 'dry' : 'still watered'})`);
}
}

// 4. Bridges: raised from both banks by two mini cores; left when their town falls; mended with no level.
const lake = added[0];
if (lake) {
  const bank = Math.round(lake.x - lake.half - sci(360));
  const r = eng.drop(bank, 'capital', 'modern', 'left');
  const city = r && r.city;
  if (city) {
    const water0 = pwApp.countWater();
    // (past the flip the farms' water roots drink from the lakes - PS's: each cell they take is gone
    // from the lake on purpose; what they drank meanwhile is counted back)
    const drunk = () => (world.roots && world.roots.stats ? world.roots.stats.drunk || 0 : 0), drunk0 = drunk();
    while (city.level < 5) eng._levelUp(city);
    // (600 s, was 300 - the growth engine, 12-13: a level no longer re-seats the rings outward, so
    // the town reaches its lake by spreading alone, a little later; the contract is the bridge)
    for (let s = 0; s < 600 && !(world.bridgeWorks || []).some((br) => br.x0 < lake.x && br.x1 > lake.x); s += 1) secs(1);
    const br = (world.bridgeWorks || []).find((q) => q.x0 < lake.x && q.x1 > lake.x);
    check(!!br && br.cores.length === 2, `a town reaching the lake starts a bridge with a mini core on each bank (${br ? `${br.x0}..${br.x1}` : 'none'})`);
    if (br) {
      for (let s = 0; s < 240 && !br.built; s += 1) secs(1);
      check(br.built, `its mini cores lay the deck out from both banks till it stands (${br.laid.filter(Boolean).length}/${br.laid.length} columns)`);
      // (PS's find, 2026-11-25: the old deck write deleted the lake cells it was laid into)
      secs(4);
      check(pwApp.countWater() + (drunk() - drunk0) >= water0 - area(60), `the legs push the lake's water aside, never delete it (${water0} -> ${pwApp.countWater()} water cells${drunk() > drunk0 ? `, ${drunk() - drunk0} drunk by the farms' roots` : ''})`);
      await view('n136-bridge', (br.x0 + br.x1) / 2, br.y - sci(30), 3);
      // the town falls: the bridge stays
      city.fallen = true;
      secs(5);
      check(br.built && !br.broken, 'its town fallen, the bridge still stands');
      // (12-20, the user's "bridges block tanks": a standing bridge is a HULL's way too - PS's drivable crosses it from
      // either bank, through the cradles and up the approach ramps; seed 2's west end stood 8 rows over its shore)
      if (PW.tanks && PW.tanks.drivable) {
        const gt = (x) => world.groundTop[Math.max(0, Math.min(world.width - 1, x))];
        const span = br.x1 - br.x0;
        const west = PW.tanks.drivable(world, br.x0 - sci(80), gt(br.x0 - sci(80)) - 1, 1, span + sci(160), { side: 'left' });
        const east = PW.tanks.drivable(world, br.x1 + sci(80), gt(br.x1 + sci(80)) - 1, -1, span + sci(160), { side: 'right' });
        const why = (r) => r.ok ? 'crosses' : `stops at ${r.stop && r.stop.x},${r.stop && r.stop.y} (${r.stop && r.stop.why})`;
        check(west.ok && east.ok, `a tank crosses the standing bridge from either bank (west ${why(west)}; east ${why(east)})`);
      }
      // blown: broken - and a new seed beside it mends it without the level a bridge asks
      const mid = Math.round((br.x0 + br.x1) / 2);
      // (the deck's row over its middle: a deck between banks of different heights climbs - br.ys, 12-14)
      pwApp.explode(mid, (br.ys ? br.ys[mid - br.x0] : br.y) + 1, sci(18), 1);
      // (watched through the next seconds: a town still stands near it, and its mini cores may
      // already have it mended again by the time a slow look comes round)
      let broke = false;
      for (let t = 0; t < 18 && !broke; t += 1) { pwApp.stepWorld(10); if (br.broken || !br.built) broke = true; }
      check(broke, `a blast breaks it (${broke ? 'broken' : 'still whole'})`);
      // (beside it: the first spot back from the bank that takes a seed - at k=2 on seed 3 the fallen
      // town is pressed against an older capital, so the spots past its edge and on the far bank,
      // beyond the bridge's other end, are tried too)
      let r2 = null;
      for (const x2 of [200, 260, 140, 320, 400, 480].map((d) => bank - sci(d)).concat([60, 120, 200, 300].map((d) => city.edge.left - sci(d)), [60, 120, 200, 300].map((d) => br.x1 + sci(d)))) { r2 = eng.drop(x2, 'capital', 'modern', 'right'); if (r2 && r2.city) break; }
      const c2 = r2 && r2.city;
      for (let s = 0; s < 240 && !br.built; s += 1) secs(1);
      check(!!c2 && c2.level < 5 && br.built, `a new town beside it - level ${c2 ? c2.level : '-'}, under a bridge's level - has its mini cores mend it (${br.built ? 'standing' : 'still broken'})`);
      await view('n136-bridge-mended', mid, br.y - sci(30), 3);
    }
  } else info(`no seed took by the lake (${r && r.note})`);
}
return { checks, shots };
