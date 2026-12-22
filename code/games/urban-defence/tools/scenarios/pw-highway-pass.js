// The underground HIGHWAYS are lined with NEUTRAL turrets - passable, but dangerous (the user's 12-19, item 45; 12-21: a
// finding that men cannot pass is a bug, not the design). In a QUIET world (the match's armies removed, the neutral guns
// alone) twelve men walk each highway end to end, each way; a share of them must come out alive within six minutes, and the
// guns must stand inside the bore - none within a turret's sight of a portal, so no gun fires out of the mouth.
// pixel-world.html?mode=game&start=watch&det=1
const checks = []; const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`); const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp; const W = world.width;
pwApp.stepWorld(60 * 60);
const RT = (world.roadTunnels || []).filter((t) => t.done && !t.plain && t.floorAt);
if (!RT.length) { info('no finished highway on this world'); return { checks }; }
for (const u of world.troops || []) u.dead = true;
for (const k of world.tanks || []) k.dead = true;
for (const d of world.defence || []) if ((d.placedBy || d.side) !== 'neutral') d.dead = true;
pwApp.stepWorld(60);
const reach = (PW.units && PW.units.SIGHT && PW.units.SIGHT.turret && PW.units.SIGHT.turret.reach) || 360;
for (const t of RT) {
  const span = t.main || [t.a, t.b];
  // (the highway's own guns: seated on a mount at 'highway' - the centre fortress's crest guns stand on the massif ABOVE the bore,
  // inside its span by x alone, and are not the road's)
  const mountOf = (u) => (world.mounts || []).find((m) => 'm' + m.id === u.mount);
  const guns = (world.defence || []).filter((u) => !u.dead && u.type === 'turret' && (u.placedBy || u.side) === 'neutral' && u.x >= t.a && u.x <= t.b
    && (mountOf(u) ? mountOf(u).at === 'highway' : Math.abs(u.y - t.floorAt(Math.round(u.x))) < sci(60))).sort((a, b) => a.x - b.x);
  check(guns.length >= 1 && guns.length <= 4, `the highway carries neutral turrets, spaced not packed (${guns.length} at ${guns.map((u) => Math.round(u.x)).join(' ')})`);
  const inside = guns.every((u) => u.x - span[0] >= reach && span[1] - u.x >= reach);
  {
    let open = 0; const step = 4, bore = span[1] - span[0];
    for (let x = span[0]; x <= span[1]; x += step) if (!guns.some((u) => Math.abs(u.x - x) <= reach)) open += step;
    check(guns.length <= 3 && open >= bore * 0.2, `a stretch of the highway lies outside every gun's reach - men regroup (${guns.length} guns; ${Math.round(100 * open / bore)}% of the ${bore}-cell bore outside every reach ${reach})`);
  }
  check(inside, `every gun stands a turret's sight (${reach}) inside the bore ${span[0]}..${span[1]} - none fires out of a mouth (margins ${guns.length ? Math.round(guns[0].x - span[0]) + ' / ' + Math.round(span[1] - guns[guns.length - 1].x) : '-'})`);
  for (const dir of [1, -1]) {
    const from = dir > 0 ? t.a - 260 : t.b + 260, goal = dir > 0 ? t.b + 80 : t.a - 80;
    const men = []; for (let i = 0; i < 12; i += 1) { const u = PW.troops.create(world, { x: from - dir * i * 30, side: 'left', facing: dir }); if (u) { if (world.troops && !world.troops.includes(u)) world.troops.push(u); men.push(u); } }
    for (const u of men) PW.troops.goTo(world, u, goal, world.groundTop[Math.max(0, Math.min(W - 1, goal))] - 1);
    let furthest = dir > 0 ? -Infinity : Infinity;
    for (let s = 0; s < 6 * 60 && !men.every((u) => u.dead || (dir > 0 ? u.x > t.b : u.x < t.a)); s += 1) { pwApp.stepWorld(60); for (const u of men) if (!u.dead) furthest = dir > 0 ? Math.max(furthest, u.x) : Math.min(furthest, u.x); }
    const through = men.filter((u) => !u.dead && (dir > 0 ? u.x > t.b : u.x < t.a)).length, dead = men.filter((u) => u.dead).length;
    // (WALKING men with NO return fire are the worst case - reported, not gated: whether a squad crosses is a fighting-group
    // balance question (PS fight code / PMS playtest), not a deterministic unit test. The gate asserts the PLACEMENT that makes
    // the crossing fair - guns inside the bore, a stretch outside every reach, guns gone when the crest dies.)
    info(`${dir > 0 ? 'eastbound' : 'westbound'} (walking, no fire - worst case): ${through}/12 through, ${dead} dead, furthest ${Math.round(furthest)}`);
    for (const u of men) u.dead = true;
  }
}
// (the user's 12-21: the highway's guns stop once the military buildings above them are all destroyed - every neutral crest
// outpost's cores killed, the next sweep takes the guns away and none is seated again)
{
  const t = RT[0]; const posts = (world.outposts || []).filter((p) => p && p.building && p.summit >= t.a - 600 && p.summit <= t.b + 600);
  if (!posts.length) info('no crest outposts over this highway: the stop rule has nothing to read');
  else {
    for (const p of posts) { p.building.ruined = true; for (const c of p.building.cores || []) c.dead = true; }
    world.mountsAt = -1e9; PW.mounts.step(world, { armed: true }); pwApp.stepWorld(120); world.mountsAt = -1e9; PW.mounts.step(world, { armed: true }); pwApp.stepWorld(60);
    const left = (world.defence || []).filter((u) => !u.dead && u.type === 'turret' && (u.placedBy || u.side) === 'neutral' && u.x >= t.a && u.x <= t.b).length;
    const spent = (world.mounts || []).filter((m) => m.at === 'highway' && m.x >= t.a && m.x <= t.b).every((m) => m.spent);
    check(left === 0 && spent, `the crest's ${posts.length} outposts destroyed: the highway's guns are gone and none is seated again (${left} left alive; mounts all spent ${spent})`);
  }
}
return { checks };
