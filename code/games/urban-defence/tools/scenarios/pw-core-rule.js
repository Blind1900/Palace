// ONE CORE RULE (the user's 12-19, Checklist turn 300 (3)/(6)): a SEALED core - in its vault, its building over
// it - opens to 4 rounds into its vault or one grenade-or-more blast reaching it, and that blast does not kill it
// too; an OPEN core - breached, or risen over its ruin - dies to ANY hit, a round or a blast. A building that
// falls with its core breached has that core rise over the ruin to be shot (before: its cells stayed in the
// building's grid, rise found nothing, and the ball settled home under the ruin at once), and a building's
// b.coresBackAt (WGM's respawn delay, turn 300 (4)) holds its risen core out till then.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const { world } = pwApp;
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
pwApp.setPaused(true);
pwApp.stepWorld(120);
const sealed = (k) => k.vault && !k.dead && !k.orb && !k.lost && !k.breach && !k.standing;
const picks = (world.buildings || []).filter((b) => b && !b.ruined && !b.plate && b.body && !b.underConstruction && !b.accrete && (b.cores || []).some(sealed))
  .sort((p, q) => p.id - q.id);
// (apart from each other: a blast or a fall at one leaves the next alone)
const used = [];
for (const b of picks) if (used.length < 3 && used.every((u) => Math.abs(u.body.left - b.body.left) > sci(400))) used.push(b);
if (used.length < 3) check(false, `three standing buildings with a sealed core each, apart (${used.length})`);
else {
  const coreOf = (b) => b.coreRule || (b.coreRule = b.cores.find(sealed));
  const cellsOf = (b, core) => {
    const G = PW.gridOf ? PW.gridOf(world, b) : world;
    let n = 0;
    for (const g of new Set([G, world])) for (let dy = -sci(80); dy <= sci(40); dy += 1) for (let dx = -sci(14); dx <= sci(14); dx += 1) if ((PW.get(g, core.x + dx, Math.round(core.y) + dy) & PW.ID_MASK) === PW.M.CORE) n += 1;
    return n;
  };
  const grenade = (core, y) => { PW.explode(world, world.particles, { x: core.x + 0.5, y, radius: PW.sc(10), power: 0.8 }); pwApp.stepWorld(30); };
  // (a building falls: its frame gone - its own cells over its ground taken out of its grid, the vault and the
  // cores left - and pw-structure's own stamp, health 0, a ruin: its cores pw-cores' to lay open)
  const fall = (b) => {
    const G = PW.gridOf ? PW.gridOf(world, b) : world;
    for (let y = b.body.top - sci(4); y < b.ground - sci(2); y += 1) for (let x = b.body.left; x <= b.body.right; x += 1) {
      const m = PW.get(G, x, y) & PW.ID_MASK;
      if (m && m !== PW.M.CORE && PW.getOwner(G, x, y) === b.id) { PW.set(G, x, y, PW.M.AIR); PW.setOwner(G, x, y, 0); }
    }
    b.health = 0; b.ruined = true;
  };
  const S = PW.shots.stats;
  // 1. a grenade at a sealed core's grating opens it and does not kill it; it stays open (its walls whole, a
  //    second on - not sealed again till mended); the next grenade kills it
  {
    const b = used[0], core = coreOf(b), v = core.vault, n0 = cellsOf(b, core);
    let opens = 0;
    for (; opens < 8 && !core.breach; opens += 1) grenade(core, v.lid - 1);
    const after1 = cellsOf(b, core), alive1 = !core.dead && after1 > 0;
    pwApp.stepWorld(60);
    const still = !!core.breach;
    grenade(core, Math.round(core.y));
    pwApp.stepWorld(30);
    const left = cellsOf(b, core);
    check(alive1 && still && left === 0,
      `a grenade at a sealed core's grating opens it (${opens} of them - its group ${core.group || 1}) and leaves it whole (${n0} -> ${after1} core cells); a second on, still open ${still}; the next grenade on the open core kills it (${left} cells left, dead ${!!core.dead})`);
  }
  // 2. a building falls with its core breached: the core rises over the ruin, and one rifle round kills it
  {
    const b = used[1], core = coreOf(b), y0 = Math.round(core.y);
    for (let k = 0; k < 8 && !core.breach; k += 1) grenade(core, core.vault.lid - 1);
    const breached = !!core.breach;
    fall(b);
    let t = 0;
    for (; t < 60 * 20 && !core.dead && !(core.free && Math.round(core.y) <= y0 - sci(12)); t += 1) pwApp.stepWorld(1);
    const risen = y0 - Math.round(core.y), free = !!core.free;
    pwApp.stepWorld(60);
    // (from close by, in the air, from the left, the right and over it in turn till a round REACHES it - the
    // rule, not a line through the street's lamps and trees: a round the deco or ground took is fired again)
    const hit0 = S.coresHit, alive0 = !core.dead && cellsOf(b, core) > 0;
    let fired = 0, reached = 0;
    for (const [ox, oy] of [[-30, -20], [30, -20], [-8, -40], [8, -40]]) {
      if (S.coresHit > hit0) break;
      const ax = core.x, ay = Math.round(core.y), sx = ax + sci(ox), sy = ay + sci(oy), d = Math.hypot(ax - sx, ay - sy);
      const deco0 = S.byDeco || 0, struck0 = S.struck || 0;
      PW.shots.fire(world, { kind: 'bullet', x: sx, y: sy, dx: (ax - sx) / d, dy: (ay - sy) / d, side: 'right', spread: 0 });
      pwApp.stepWorld(30);
      fired += 1;
      if (S.coresHit > hit0 || ((S.byDeco || 0) === deco0 && (S.struck || 0) > struck0)) reached += 1;
    }
    const left = cellsOf(b, core);
    check(breached && alive0 && free && risen >= sci(12) && S.coresHit > hit0 && left === 0 && reached === 1,
      `a building falling with its core breached (${breached}) has the core RISE over the ruin - ${risen} rows in ${t} ticks, free ${free} - and one rifle round kills it (${fired} fired, ${reached} reaching it; ${left} core cells left, dead ${!!core.dead})`);
  }
  // 3. b.coresBackAt holds a risen core out past the ruin's own 30 s: not home before it
  {
    const b = used[2], core = coreOf(b);
    fall(b);
    let t = 0;
    for (; t < 60 * 20 && !core.dead && !core.free; t += 1) pwApp.stepWorld(1);
    const HOLD = 60 * 60, at = world.tick || 0;
    b.coresBackAt = at + HOLD;
    let homeAt = -1;
    for (let k = 0; k < HOLD + 60 * 30 && homeAt < 0 && !core.dead; k += 1) { pwApp.stepWorld(1); if (core.settled) homeAt = (world.tick || 0) - at; }
    check(!!core.free || homeAt >= 0, `a fallen building's core comes out over its ruin (after ${t} ticks, free ${!!core.free}, home ${homeAt < 0 ? 'not yet' : `after ${(homeAt / 60).toFixed(0)} s`})`);
    check(homeAt < 0 || homeAt >= HOLD, `and is not home before its building's b.coresBackAt (${homeAt < 0 ? 'still out' : `home at ${(homeAt / 60).toFixed(1)} s`}, the hold ${HOLD / 60} s)`);
  }
}
// 4. a base's MAIN core - the orb in its core bunker's pit, the street's deck over it: rifle rounds on the deck
//    over the pit open it at the 4th and kill it at the next; a tank's shell opens another, the next kills it
{
  const seats = (world.buildings || []).filter((b) => b && b.type === 'core' && (b.cores || []).some((c) => PW.shots.isMain && PW.shots.isMain(c) && !c.dead));
  if (seats.length < 2 || !PW.shots.isMain) check(false, `two core bunkers with a main core (${seats.length})`);
  else {
    const fire = (kind, c, sx, sy, tx, ty) => { const d = Math.hypot(tx - sx, ty - sy); PW.shots.fire(world, { kind, x: sx, y: sy, dx: (tx - sx) / d, dy: (ty - sy) / d, side: 'right', spread: 0 }); pwApp.stepWorld(30); };
    const mainOf = (b) => b.cores.find((c) => PW.shots.isMain(c));
    const gone = (b, c) => { const G = PW.gridOf ? PW.gridOf(world, b) : world; for (const g of new Set([G, world])) for (let dy = -sci(16); dy <= sci(16); dy += 1) for (let dx = -sci(16); dx <= sci(16); dx += 1) if ((PW.get(g, c.x + dx, Math.round(c.y) + dy) & PW.ID_MASK) === PW.M.CORE && !PW.getOwner(g, c.x + dx, Math.round(c.y) + dy)) return false; return true; };
    // (rifle: from 15 cells off, a man's eye over the street, at the deck over the orb)
    {
      const b = seats[0], c = mainOf(b), tx = c.x, ty = world.groundTop[c.x], sx = c.x + sci(30), sy = world.groundTop[sx] - sci(12);
      let open = -1, dead = -1;
      for (let n = 1; n <= 12 && dead < 0; n += 1) { fire('bullet', c, sx, sy, tx, ty); if (open < 0 && c.breach) open = n; if (open > 0 && (c.dead || gone(b, c))) dead = n; }
      check(open === 4 && dead === 5, `rifle rounds on the street's deck over a main core's pit open it at the 4th (${open < 0 ? 'never' : open}) and kill it at the next (${dead < 0 ? 'never' : dead})`);
    }
    // (tank: he shells at the orb, from 60 off and over: the bunker's roof takes the first - s3/s7/s11 open at 2, dead at 4)
    {
      const b = seats[1], c = mainOf(b), tx = c.x, ty = Math.round(c.y), sx = c.x - sci(120), sy = Math.min(world.groundTop[sx] - sci(16), ty - sci(40));
      let open = -1, dead = -1;
      for (let n = 1; n <= 8 && dead < 0; n += 1) { fire('he', c, sx, sy, tx, ty); if (open < 0 && c.breach) open = n; if (open > 0 && (c.dead || gone(b, c))) dead = n; }
      check(open > 0 && open <= 3 && dead > open && dead <= open + 2, `a tank's shells at a main core - its bunker's roof over it taking the first - open it (shell ${open < 0 ? 'never' : open}, 3 at most) and kill it soon after (shell ${dead < 0 ? 'never' : dead}, 2 more at most)`);
    }
  }
}
// 5. a MOUNTAIN base dug into a side slope, wrecked by blasts along its lower storey (the user's 12-19, turn 304;
//    WGM's item 38 probe): its vaults are cut in the rock and stand, so it never falls to a ruin - laid open as
//    a wreck, its cores burst up through the rock over them (all but bedrock) and stand out over the ground
//    to be shot within 10 s. (Before: they pressed on the soil over their vaults and stayed home under it.)
{
  const relief = (x) => (world.layout && world.layout.relief ? world.layout.relief[Math.round(x)] || 0 : 0);
  const bases = (world.buildings || []).filter((b) => b && b.type === 'military' && !b.ruined && b.body && (b.side === 'left' || b.side === 'right')
    && relief((b.body.left + b.body.right) / 2) > 0.2 && (b.cores || []).some((c) => !c.orb && !c.dead && c.vault));
  if (!bases.length) check(false, 'a side-mountain base with a living core');
  else {
    const notes = [];
    let all = true;
    for (const b of bases.slice(0, 2)) {
      const cs = b.cores.filter((c) => !c.orb && !c.dead && c.vault);
      const y = b.ground - Math.round((b.ground - b.body.top) / 4);
      for (let k = 0; k < 6; k += 1) pwApp.explode(Math.round(b.body.left + (k + 0.5) * (b.body.right - b.body.left) / 6), y, sci(18), 3);
      let t = 0;
      const out = () => cs.every((c) => c.dead || (c.free && Math.round(c.y) < world.groundTop[c.x]));
      for (; t < 60 * 10 && !out(); t += 1) pwApp.stepWorld(1);
      all = all && out();
      notes.push(`#${b.id} ${b.side} health ${(b.health ?? 1).toFixed(2)}${b.ruined ? ' ruined' : ''}: ${cs.map((c) => `${c.dead ? 'dead' : c.free ? 'out' : c.settled ? 'HOME' : 'IN'} ${Math.round(c.y)} (ground ${world.groundTop[c.x]})`).join(', ')} in ${(t / 60).toFixed(1)} s`);
    }
    check(all, `a side-mountain base wrecked by blasts has every living core out over the ground within 10 s (${notes.join('; ')})`);
  }
}
pwApp.setPaused(false);
return { checks };
