// The user's passage audit (2026-11-29): units walk through every kind of terrain with nothing in
// the way - natural land, population towns, military bases, farms. No building, deco or generated
// land blocks a trooper, a tank or a mech. Blockers that are the DESIGN are told apart and allowed:
// water (bridged elsewhere), an enemy's or a neutral's fence against a foreign TROOPER (tanks run
// fences down, mechs leap them), and a mountain's crest band against troopers (N124). Everything
// else that stops a unit is a finding: classified by what stands at the stop - a building's owned
// cells, deco, or the land's own shape (WGM's half) - or nothing at all (a clear path the unit
// still won't take: the movement side, PS's half). Each unique spot gets a shot.
// (pixel-world, det=1)
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world, layout } = pwApp;
const W = world.width, M = PW.M;
const view = async (name, x, y, z) => { pwApp.focus(x, y, z); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name)); };
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
const id = (x, y) => PW.get(world, x, y) & 63;
const open = (x, y) => PW.mat.phase[id(x, y)] <= PW.PHASE.GAS;

// ---- What stands at a stop: the classification -----------------------------------------------------
const FENCE = PW.FLAG.FENCE || 0;
function classify(u, kind) {
  const x = Math.round(u.x), fy = Math.round(u.y + (kind === 'tank' ? 0 : 1));
  const H = kind === 'tank' ? 36 : kind === 'mech' ? 60 : 25;
  const look = [];
  for (let d = 2; d <= 10; d += 4) {
    const nx = x + Math.sign(u.vx || u.facing || 1) * d;
    // (from the feet up: a cell under the feet never blocks a step, and starting at h = -4
    // the ground under the next column was met first, so the owner check never saw the
    // owned wall above it - barns and farmhouses read as 'unowned structures')
    for (let h = 1; h <= H; h += 2) {
      const y = fy - h, cid = id(nx, y);
      if (open(nx, y)) continue;
      const own = PW.getOwner(world, nx, y);
      const fl = PW.getFlags(world, nx, y);
      if (fl & FENCE) return { who: 'design', what: `fence (owner ${own})` };
      if ((id(nx, fy - 1) === M.WATER) || cid === M.WATER) return { who: 'design', what: 'water' };
      if (fl & PW.FLAG.FLORA) { look.push(`flora@${nx},${y}`); continue; }
      if (own > 0 && own < 50000) return { who: 'WGM', what: `building ${own} ${PW.mat.names[cid]}@${nx},${y}` };
      if (PW.getLayer(world, 'deco', nx, y) && PW.mat.ground[cid] === 0) return { who: 'WGM', what: `deco ${PW.mat.names[cid]}@${nx},${y}` };
      // the land's own shape: a step taller than the unit climbs
      let up = 0; while (up < 60 && !open(nx, fy - 1 - up)) up += 1;
      // (only NATURAL ground at the face is the land's shape: a silo, a farmhouse's side
      // wall or any unowned structure read as a 60-row 'land step' on seed 11)
      if (up > (kind === 'trooper' ? 9 : 24)) {
        const faceIds = [];
        for (let k = 0; k < up; k += 4) {
          const fo = PW.getOwner(world, nx, fy - 1 - k);
          if (fo > 0 && fo < 50000) return { who: 'WGM', what: `building ${fo} ${PW.mat.names[id(nx, fy - 1 - k)]} face ${up}@${nx}` };
          faceIds.push(id(nx, fy - 1 - k));
        }
        const NAT = [M.GRASS, M.TOPSOIL, M.SOIL, M.CLAY, M.GRAVEL, M.STONE, M.SAND, M.BEDROCK, M.ORE, M.FILL];
        const natural = faceIds.filter((f) => NAT.includes(f)).length >= faceIds.length * 0.6;
        return natural ? { who: 'WGM', what: `land step ${up}@${nx}` } : { who: 'WGM', what: `structure ${PW.mat.names[faceIds[Math.min(2, faceIds.length - 1)]]} ${up}@${nx}` };
      }
    }
  }
  // (a HEAP in reach - a collapse's wreck, rubble or loose fall - is neither the terrain's
  // shape nor the unit's legs: the crews' to clear, its own class. Solid but unowned, it
  // otherwise read as 'clear path' and went to the movement side.)
  const dir = Math.sign(u.vx || u.facing || 1);
  const LOOSE = [M.RUBBLE, M.DEBRIS, M.LOOSE_SOIL, M.LOOSE_STONE, M.WRECK].filter((m) => m !== undefined);
  for (let d = 0; d <= 14; d += 2) {
    const nx = x + dir * d;
    for (let h = -6; h <= 12; h += 2) if (LOOSE.includes(id(nx, fy - h))) return { who: 'heap', what: `heap ${PW.mat.names[id(nx, fy - h)]}@${nx},${fy - h}` };
  }
  // (a HOLE ahead - a shaft, a seam, a lot's sunken body - deeper than the unit steps down:
  // the ground the unit would walk onto is missing, the terrain's to fill)
  const DROP = kind === 'trooper' ? 12 : 16;
  for (let d = 2; d <= 14; d += 2) {
    const nx = x + dir * d, fall = world.groundTop[nx] - fy;
    if (fall > DROP) return { who: 'WGM', what: `hole ${fall}@${nx}` };
  }
  // nothing solid found in reach, or only flora: the unit itself won't go
  return { who: 'PS', what: look.length ? `only ${look[0]} near` : 'clear path, unit stuck' };
}

// ---- The live walk ----------------------------------------------------------------------------------
// A unit set down every LEG cells, ordered across its leg; no progress for QUIET s = a stop.
const LEG = 1200, QUIET = 6, SPEEDUP = 3;
async function walkKind(kind, side, x0, x1, label) {
  const dir = Math.sign(x1 - x0) || 1;
  const spots = [];
  for (let sx = x0; dir > 0 ? sx < x1 : sx > x1; sx += dir * LEG) {
    const gx = Math.max(60, Math.min(W - 60, sx));
    const gy = world.groundTop[gx];
    if (id(gx, gy) === M.WATER) continue;   // (legs never start in a lake)
    // (set down where that kind stands, by the units' own rule - ground that bears it, room over it,
    // its body's width clear: PS's PW.units.spawnPoint; a tank's y the top row of what bears it, a
    // man's or a mech's the row its feet are in)
    const p = PW.units.spawnPoint(world, kind, gx, gy - 1);
    if (!p) continue;
    const u = kind === 'tank' ? PW.tanks.create(world, { style: 'modern', side, x: p.x, y: p.y, facing: dir })
      : kind === 'mech' ? (PW.mechs ? PW.mechs.create(world, { x: p.x, y: p.y, side, style: 'modern', facing: dir }) : null)
        : PW.troops.create(world, { x: p.x, y: p.y, side, style: 'modern', facing: dir });
    if (!u) continue;
    u.hp = 1e9;   // (stepWorld steps everything - a neutral turret's kill is not a terrain finding)
    const goal = Math.max(60, Math.min(W - 60, gx + dir * LEG));
    // (ordered as the game orders them - PW.units.order: a tank and a mech head for the goal's column
    // and hold there; a trooper finds his way with the way-finder, which plans a few hundred cells at
    // a time - so he is sent on in steps of TROOP_STEP, the next as he reaches each)
    const TROOP_STEP = 380;
    let sub = goal;
    const send = () => {
      sub = kind === 'trooper' ? (dir > 0 ? Math.min(goal, u.x + TROOP_STEP) : Math.max(goal, u.x - TROOP_STEP)) : goal;
      const sx2 = Math.max(60, Math.min(W - 60, Math.round(sub)));
      PW.units.order(world, u, { type: 'move', x: sx2, y: world.groundTop[sx2] - 1 });
    };
    send();
    let lastX = u.x, still = 0, t = 0;
    const limit = (LEG / 10 + 60) / SPEEDUP;   // generous: a tenth of walking pace
    // (there: within ARRIVE of the goal - a tank or a mech told to move holds once within 20 of it)
    const ARRIVE = 25;
    while (t < limit && !u.dead && (dir > 0 ? u.x < goal - ARRIVE : u.x > goal + ARRIVE)) {
      step(SPEEDUP); t += SPEEDUP;
      if (kind === 'trooper' && (dir > 0 ? u.x >= sub - 25 : u.x <= sub + 25)) send();
      if (Math.abs(u.x - lastX) < 2) { still += SPEEDUP; if (still >= QUIET) break; } else { still = 0; lastX = u.x; }
    }
    const made = dir > 0 ? u.x >= goal - ARRIVE : u.x <= goal + ARRIVE;
    if (!made && !u.dead) {
      const c = classify(u, kind);
      spots.push({ x: Math.round(u.x), y: Math.round(u.y), ...c });
    }
    u.dead = true;
    step(0.5);
  }
  const bad = spots.filter((s) => s.who !== 'design');
  for (const s of bad.slice(0, 4)) await view(`passage-${label}-${kind}-${s.x}`, s.x, s.y - 20, 5);
  const designs = spots.filter((s) => s.who === 'design');
  info(`${label}/${kind}: ${spots.length} stops (${designs.length} by design${designs.length ? ': ' + designs.slice(0, 3).map((s) => s.what).join('; ') : ''})`);
  check(bad.length === 0, `${label}: no building, deco or land blocks a ${kind} (${bad.length} spots${bad.length ? ': ' + bad.slice(0, 5).map((s) => `${s.who} ${s.what} at ${s.x}`).join(' | ') : ''})`);
  return bad;
}

// ---- The course: each side walks its own half, through its towns, bases and farms ------------------
pwApp.setPaused(true);
const mid = W >> 1;
const all = [];
for (const kind of ['trooper', 'tank', 'mech']) {
  all.push(...await walkKind(kind, 'left', 100, mid, 'left-half'));
  all.push(...await walkKind(kind, 'right', W - 100, mid, 'right-half'));
}
// (the towns' own ground, tighter legs: street to street through every settlement)
for (const s of world.settlements || []) {
  // (the walk's run-in stays on dry land inside the map: at the map-edge town the 150-cell
  // run-in started on a lake's pier, and the lake bank read as the town's cliff on all three
  // seeds)
  const dryFrom = (x, dir) => { for (let k = 0; k < 150; k += 6) { const q = x + dir * k; if (q > 60 && q < W - 60 && id(q, world.groundTop[q]) !== M.WATER) return q; } return x; };
  const a = Math.max(80, dryFrom((s.streetLeft ?? 0) - 150, 1)), b = Math.min(W - 80, dryFrom((s.streetRight ?? 0) + 150, -1));
  if (b - a < 200) continue;
  const side = s.side === 'right' ? 'right' : 'left';
  for (const kind of ['trooper', 'tank']) {
    const prev = all.length;
    all.push(...await walkKind(kind, side, a, b, `town@${s.streetLeft}`));
    void prev;
  }
}
info(`total non-design stops ${all.length}: WGM ${all.filter((s) => s.who === 'WGM').length}, heap ${all.filter((s) => s.who === 'heap').length}, PS ${all.filter((s) => s.who === 'PS').length}`);
return { checks, shots };
