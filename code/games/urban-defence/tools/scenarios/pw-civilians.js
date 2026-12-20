// THE CIVILIANS (the user's 12-19 economy plan, stage 4, PS's §5.3; run with mode=game&start=watch&det=1): every civilian has a home
// of its side (a population building) and a post (a plant or a farm of its side) or none to be had; they are seen walking between
// them, on the ground, shift after shift; THE POPULATION RULE holds both ways - its side's SM production over EAT_HEAD caps them: the
// cap lowered, the newest walk out and are gone; raised, more come; a blast kills one walking; a fight near sends one home at a run;
// 300 a side cost little.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const C = PW.civilians;
const shots = [];
const sideOf = (b) => b && (b.faction || b.side);
if (!C || !PW.CIVILIANS) check(false, `PW.civilians on (${!!C}, ${!!PW.CIVILIANS})`);
else {
  pwApp.stepWorld(60 * 240);
  const s = world.civilians;
  const live = () => s.list.filter((u) => !u.dead);
  // 1. a home of its side, a post of its side (or none to be had)
  // (one leaving - its home gone and none of its side with room - has a home no more: not counted)
  const bad = live().filter((u) => u.state !== 'leave').filter((u) => {
    const h = world.buildings[u.home - 1], p = u.post ? world.buildings[u.post - 1] : null;
    return !h || h.type !== 'population' || sideOf(h) !== u.side || (p && (sideOf(p) !== u.side || (p.type !== 'plant' && p.type !== 'farm')));
  });
  const posted = live().filter((u) => u.post).length;
  check(live().length >= 10 && bad.length === 0 && posted >= live().length * 0.4, `every civilian has a home of its side and a post of its side, or none to be had: ${live().length} civilians, ${posted} posted, ${bad.length} wrong`);
  // 2. seen walking between them, on the ground - never in the solid - shift after shift
  const walkers = new Set(), sh0 = C.stats.shifts;
  let inSolid = 0, samples = 0, mostOut = 0;
  for (let k = 0; k < 120; k += 1) {
    pwApp.stepWorld(60);
    let out = 0;
    for (const u of live()) {
      if (u.state !== 'walk') continue;
      out += 1; walkers.add(u.id); samples += 1;
      const w = u.route && u.route.legs[u.route.at];
      if (w && w.mode === 'walk' && PW.troops.blocks(world, Math.floor(u.x), Math.round(u.y))) inSolid += 1;
    }
    mostOut = Math.max(mostOut, out);
  }
  check(walkers.size >= 10 && C.stats.shifts - sh0 >= 5 && inSolid === 0, `they are seen walking to work and home: ${walkers.size} walked in 120 s, ${C.stats.shifts - sh0} shifts done, at most ${mostOut} out at once of ${live().length}; on the ground - ${inSolid} of ${samples} seen in the solid`);
  { const u = live().find((q) => q.state === 'walk'); if (u) { pwApp.focus(u.x, u.y - 20, 7); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot('civilians-walking')); } }
  // 3. THE POPULATION RULE both ways: its cap lowered (a head eating so much its SM keeps half of them) the newest walk out and are gone, down to it; raised again, more come
  const side = ['left', 'right'].sort((a, b) => C.count(world, b) - C.count(world, a))[0];
  const eat = C.knobs.EAT_HEAD, n0 = C.count(world, side), left0 = C.stats.left;
  // (the cap read as it is - the side's farms ripen on meanwhile; down to it is within its 10% and one)
  const near = (n) => n <= C.cap(world, side) + Math.max(1, Math.round(C.cap(world, side) * 0.1));
  const cap0 = C.cap(world, side), eatLow = (s.rates[side] || 0) / Math.max(1, Math.floor(n0 / 2));
  C.knobs.EAT_HEAD = eatLow;
  pwApp.stepWorld(60 * 2);
  const capLow = C.cap(world, side);
  let n1 = n0, t1 = 0;
  for (; t1 < 150 && !near(n1); t1 += 1) { pwApp.stepWorld(60); n1 = C.count(world, side); }
  const capEnd = C.cap(world, side), gone = C.stats.left - left0, down = near(n1);
  C.knobs.EAT_HEAD = eat;
  pwApp.stepWorld(60 * 2);
  const capHigh = C.cap(world, side);
  let n2 = n1;
  for (let k = 0; k < 120 && n2 < Math.min(capHigh, n0) - 1; k += 1) { pwApp.stepWorld(60); n2 = C.count(world, side); }
  check(capLow < n0 && down && gone > 0 && n2 >= Math.min(capHigh, n0) - 1, `its SM production caps them both ways (${side}): ${n0} at cap ${cap0}; a head eating ${eatLow.toFixed(1)} a minute - cap ${capLow}: ${n1} left ${t1} s on, cap ${capEnd} then (${gone} walked out and gone); back - cap ${capHigh}: ${n2} again`);
  // 4. a blast on one walking kills it
  let u = live().find((q) => q.state === 'walk');
  for (let k = 0; k < 60 && !u; k += 1) { pwApp.stepWorld(30); u = live().find((q) => q.state === 'walk'); }
  if (!u) check(false, 'a civilian walking to bring down');
  else {
    const d0 = C.stats.died;
    PW.explode(world, world.particles, { x: u.x, y: u.y - 4, radius: PW.sc(6), power: 0.5 });
    pwApp.stepWorld(2);
    check(u.dead && u.why === 'blast' && C.stats.died > d0, `a blast on one walking kills it (${u.dead ? u.why : 'alive'}; ${C.stats.died - d0} killed)`);
  }
  // 5. a fight near sends one home at a run - a blast off to its side, out of harm's way (the war's own may take it on its way:
  // another then, three at most)
  const tries = [];
  let ok5 = false;
  for (let a = 0; a < 3 && !ok5; a += 1) {
    let v = null;
    for (let k = 0; k < 120 && !v; k += 1) { v = live().find((q) => q.state === 'walk' && q.route && q.route.to === 'post' && !q.flee); if (!v) pwApp.stepWorld(30); }
    if (!v) { tries.push('none on its way to work'); break; }
    const f0 = C.stats.fled, toHome = v.home;
    PW.explode(world, world.particles, { x: v.x + v.dir * PW.sc(60), y: v.y - PW.sc(30), radius: PW.sc(3), power: 0.3 });
    pwApp.stepWorld(2);
    const ran = C.stats.fled > f0 && v.flee && v.route && v.route.to === 'home';
    let home = false, t = 0;
    for (; t < 90 && !home && !v.dead; t += 1) { pwApp.stepWorld(60); home = v.state === 'home' && v.home === toHome; }
    tries.push(`${ran ? 'turned' : 'went on'}, ${home ? `home ${t} s on` : v.dead ? `killed: ${v.why}` : 'not home in 90 s'}`);
    ok5 = ran && home;
    if (!ran) break;
  }
  check(ok5, `a fight near sends one on its way to work home at a run (${tries.join('; ')})`);
  // 5b. what WGM's economy() and lights read, and PMS measures: the census, the rule's inputs, who is inside a building
  {
    const sd = side, c = C.count(world, sd, {}), st = C.stats(sd, world);
    const h = s.homes.find((b) => C.inside(world, b.id).home > 0);
    const ins = h ? C.inside(world, h.id) : null;
    check(c.alive === C.count(world, sd) && c.alive === c.home + c.work + c.walking + live().filter((u) => u.side === sd && u.state !== 'home' && u.state !== 'work' && u.state !== 'walk' && u.state !== 'leave').length
      && st.capNow === C.cap(world, sd) && st.smPerMin > 0 && st.eatHead === C.knobs.EAT_HEAD && st.alive === c.alive && st.spawned >= st.alive && st.left >= 0 && !!ins,
    `the census and the rule's inputs read out (${sd}): ${JSON.stringify(c)}; stats ${JSON.stringify({ ...st, smPerMin: Math.round(st.smPerMin) })}; home #${h && h.id} has ${JSON.stringify(ins)} inside`);
    // (a home's chimney smokes while anyone is home - WGM's b.chimney, set here on its roof where his half is not in yet)
    if (h) {
      const had = h.chimney, c0 = { x: Math.round((h.body.left + h.body.right) / 2), y: h.body.top };
      h.chimney = c0;
      const p0 = C.stats.puffs || 0;
      let smoke = 0;
      for (let k = 0; k < 6; k += 1) { pwApp.stepWorld(45); for (let dy = 1; dy <= 12; dy += 1) for (let dx = -3; dx <= 3; dx += 1) if ((PW.get(world, c0.x + dx, c0.y - dy) & PW.ID_MASK) === PW.M.SMOKE) smoke += 1; }
      const puffs = (C.stats.puffs || 0) - p0, inNow = C.inside(world, h.id).home;
      if (had) h.chimney = had; else delete h.chimney;
      check(puffs > 0 && smoke > 0, `a home's chimney smokes while anyone is home: ${puffs} puffs in 4.5 s, ${smoke} smoke cells seen over it (${inNow} home)`);
    }
  }
  // 6. 300 a side cost little - each sent to a post it has a way to, its shift soon
  const routesFrom = new Map();
  for (const [k, r] of s.routes) if (r.reached) { const [a, b] = k.split('>').map(Number); if (world.buildings[a - 1] && world.buildings[a - 1].type === 'population') routesFrom.set(a, b); }
  let made = 0;
  for (const sd of ['left', 'right']) {
    const homes = s.homes.filter((b) => sideOf(b) === sd && routesFrom.has(b.id));
    for (let i = 0; homes.length && i < 300 - C.count(world, sd); i += 1) {
      const h = homes[i % homes.length], q = C.create(world, sd, h);
      C.assign(world, q, world.buildings[routesFrom.get(h.id) - 1]);
      q.t = (i % 15) + 0.5;
      made += 1;
    }
  }
  const ms0 = C.stats.msSum, st0 = C.stats.steps;
  let most = 0;
  for (let k = 0; k < 18; k += 1) { pwApp.stepWorld(60); most = Math.max(most, C.count(world, null, 'walking')); }
  const per = (C.stats.msSum - ms0) / Math.max(1, C.stats.steps - st0);
  check(per <= 0.5 && most >= 60, `300 a side cost little: ${per.toFixed(3)} ms a tick with ${C.count(world, 'left')} + ${C.count(world, 'right')} civilians (${made} put in), ${most} walking at the most`);
}
return { checks, shots };
