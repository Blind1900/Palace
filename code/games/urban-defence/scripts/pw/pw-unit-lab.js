'use strict';
// N92: the tunnel and traversal lab. A hill between two plains with a course of tunnels under it,
// dug before your eyes from a portal on the left to an exit on the right - narrow hallways, a room
// (longer, its floor dipping to its middle, its roof higher: the user's room shape), low bumps of
// sandbags along a hallway's floor (cover for a man crouched behind them: the user's design), a
// crawl under a low roof, a ladder shaft down to a lower level, a slope, a natural cave the tunnel
// breaks into, a ladder shaft up, stairs out - and, off the lower level, a flooded sump with a room
// beyond it that no trooper will take (a flooded tunnel is no way). The tunnels are lined (developed)
// as they would be in the world, at the lab's speed. A squad of troopers is sent through the course
// as soon as it is dug, each finding its own way (PW.troops.goTo); click GO to send them anywhere.
// Until the world's own tunnel generation lays rooms and hallways this way (WGM's), the course is
// laid here; the traversal is the troopers' own.
(function () {
  const PW = window.PW;
  const { M } = PW;
  const params = new URL(window.location.href).searchParams;
  const canvas = document.getElementById('world-canvas');
  const status = document.getElementById('world-status');
  const toolbar = document.getElementById('world-tools');
  const seed = Number(params.get('seed')) || 7;
  for (const f of (params.get('flags') || '').split(',')) {
    if (!f) continue;
    const [name, v] = f.split(':');
    PW[name] = v === undefined ? true : v !== '0';
  }
  // (the game's scale - pw-core's PW.SCALE: the lab's land and course, every length in cells, today's
  // over k - sc a float, sci whole cells never under 1; the world's size up to whole chunks. k = 1 as
  // before)
  const sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n), uci = PW.uci || sci;
  const chunked = (n) => Math.ceil(sci(n) / (1 << PW.CHUNK_SHIFT)) << PW.CHUNK_SHIFT;

  const world = PW.createWorld(chunked(6144), chunked(2048));
  world.random = PW.createRandom(seed + 31);
  world.effects = [];
  world.buildings = [];
  world.settlements = [];

  // ---- The land: a plain, a broad hill, a plain; a cave in the hill -------------------------------------
  // (the hill's flanks are cliffs no man climbs: the way across is under it - a mech leaps them)
  const CONTROLS = [[0, 900], [1500, 900], [1520, 640], [2300, 610], [3300, 625], [4050, 640], [4070, 900], [6143, 900]].map(([x, y]) => [sc(x), sc(y)]);
  function surfaceAt(x) {
    let a = CONTROLS[0], b = CONTROLS[CONTROLS.length - 1];
    for (let i = 1; i < CONTROLS.length; i += 1) if (CONTROLS[i][0] >= x) { a = CONTROLS[i - 1]; b = CONTROLS[i]; break; }
    const t = b[0] === a[0] ? 0 : (x - a[0]) / (b[0] - a[0]);
    return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t);
  }
  const CAVE = { x: sci(3350), y: sci(1085), a: sci(200), b: sci(65) };
  function labTerrain() {
    const { mat, width: W, height: H } = world;
    for (let x = 0; x < W; x += 1) {
      const s = Math.round(surfaceAt(x) + ((PW.hash2(x >> 2, seed) & 7) - 3.5) * sc(0.4));
      for (let y = 0; y < H; y += 1) {
        let id;
        if (y < s) id = M.AIR;
        else if (y >= H - sci(26)) id = M.BEDROCK;
        else if (y < s + sci(3)) id = M.GRASS;
        else if (y < s + sci(16)) id = M.TOPSOIL;
        else if (y < s + sci(240)) id = M.SOIL;
        else id = M.STONE;
        mat[y * W + x] = id | (PW.hash2(x >> 3, y >> 3) & 3) << 6;
      }
    }
    // (the cave: a rough-walled hollow, as the ground left it)
    for (let y = CAVE.y - CAVE.b - sci(6); y <= CAVE.y + CAVE.b + sci(6); y += 1) for (let x = CAVE.x - CAVE.a - sci(8); x <= CAVE.x + CAVE.a + sci(8); x += 1) {
      const ang = Math.atan2((y - CAVE.y) / CAVE.b, (x - CAVE.x) / CAVE.a), rough = 1 + 0.04 * Math.sin(ang * 7 + seed) + 0.025 * Math.sin(ang * 13 + 2 * seed);
      const d = ((x - CAVE.x) / CAVE.a) ** 2 + ((y - CAVE.y) / CAVE.b) ** 2;
      if (d < rough * rough) mat[y * W + x] = M.AIR;
    }
  }
  const timings = {};
  let t0 = performance.now();
  labTerrain();
  PW.rebuildGroundTop(world);
  world.surface0 = Int32Array.from(world.groundTop);
  timings.terrain = performance.now() - t0;
  world.activeList.length = 0;
  world.simActive.fill(0);
  for (let c = 0; c < world.chunkCount; c += 1) PW.clearSimRect(world, c);

  const renderer = PW.createRenderer(canvas, world, { seed });
  world.colorAt = renderer.colorAt;
  renderer.refreshOverview(Infinity);
  world.windSeed = seed;
  const sim = PW.createSim(world);
  const particles = PW.createParticles(world);
  const heat = world.heatSystem = PW.createHeat(world);
  world.particles = particles;
  const fragments = world.fragments = PW.createFragments ? PW.createFragments(world, particles) : null;
  const stability = world.stability = PW.createStability ? PW.createStability(world, particles) : null;
  const air = world.air = PW.createAir ? PW.createAir(world, particles) : null;

  // ---- The course: every dig in order, a strip at a time ---------------------------------------------------
  // (y: the row a trooper's feet stand on - the last open row over the floor; a hallway is 32 rows)
  // (at the scale: every place and length over k, in whole cells - a row over a level's floor its
  // level over k, less 1; the stairs' 2 rows in 3 an angle, as they were)
  const HALL = sci(32);
  const PLAIN = sci(900) - 1, A = sci(1000) - 1, B = sci(1160) - 1, B2 = sci(1120) - 1;
  const net = PW.tunnels.createNetwork(world, { side: 'left', style: params.get('style') || 'modern', x: sci(1500), y: PLAIN, use: 'military' });
  const steps = [], marks = {};
  const box = (x0, y0, x1, y1, kind = 'drift') => steps.push({ box: [x0, y0, x1, y1, kind] });
  const mark = (name, x, y) => { marks[name] = { x, y }; };
  // (a hallway from x0 to x1, h tall, in strips - at the hill's face, a column at a time from the
  // surface down: the sky is not dug)
  const STRIP = sci(8);
  const hall = (x0, x1, floor, h = HALL) => {
    for (let x = x0; x <= x1; x += STRIP) {
      const xe = Math.min(x1, x + STRIP - 1), top = floor - h + 1;
      let open = false;
      for (let q = x; q <= xe; q += 1) if (world.groundTop[q] > top) open = true;
      if (!open) { box(x, top, xe, floor); continue; }
      for (let q = x; q <= xe; q += 1) { const tq = Math.max(top, world.groundTop[q]); if (tq <= floor) box(q, tq, q, floor); }
    }
  };
  // (stairs: from the top (x, y), two rows down for every three along, `dir`-ward, down to toY; dug
  // going down - or, `up`, the other way, from their foot)
  const stairs = (x, y, toY, dir, up = false) => {
    const out = [];
    while (y < toY) {
      const step = Math.min(2, toY - y), nx = x + dir * 3;
      out.push({ box: [Math.min(x, nx), y + step - HALL + 1, Math.max(x, nx), y + step, 'incline'] });
      x = nx; y += step;
    }
    if (up) out.reverse();
    steps.push(...out);
    return x;
  };
  // (a strip-by-strip floor: f(x) the floor row at x, h(x) how tall)
  const shaped = (x0, x1, f, h, w = sci(4)) => { for (let x = x0; x <= x1; x += w) { const xe = Math.min(x1, x + w - 1); let fl = -Infinity, hh = 0; for (let q = x; q <= xe; q += 1) { fl = Math.max(fl, f(q)); hh = Math.max(hh, h(q)); } box(x, fl - hh + 1, xe, fl, 'room'); } };
  // 1. The portal: an adit into the foot of the hill's cliff, then stairs down inside the hill.
  mark('start', sci(1000), PLAIN);
  hall(sci(1490), sci(1560), PLAIN);
  const down = stairs(sci(1560), PLAIN, A, 1);
  // 2. A hallway, then a room - longer, its floor dipping to its middle, its roof higher.
  hall(down, sci(1760), A);
  const dip = (x) => Math.round(sc(12) * Math.sin(Math.PI * (x - sci(1760)) / sc(250)));
  shaped(sci(1760), sci(2010), (x) => A + dip(x), (x) => sci(60) + dip(x));
  mark('room', sci(1885), A + sci(12));
  // 3. A hallway with bumps of sandbags along its floor: cover for a man crouched behind them.
  hall(sci(2010), sci(2300), A);
  for (const x of [2080, 2160, 2240]) steps.push({ cover: [sci(x), A] });
  mark('cover', sci(2160), A);
  // 4. A crawl under a low roof: a man crouched (12) gets through, standing (25) does not. (Man-sized:
  // over the unit's scale, as the men are - the user's, 2026-12-06; 14 rows as dug, its roof rough a few
  // rows over that - at the game's scale a 21-row crawl dug 8 to 10 clear, room for the smaller man to
  // stand)
  hall(sci(2300), sci(2420), A, uci(14));
  mark('crawl', sci(2360), A);
  // 5. A hallway to a ladder shaft down to the lower level.
  // (a shaft 16 across, its ladder 2 in from its near wall - lengths from the wall, so at k > 1 the
  // ladder still meets the far wall: no gap beside it a man's narrower body would fall into; and for a
  // man narrower than 2 cells either side - the units 1.5x smaller, the user's 2026-12-06 - against
  // the near wall: 2 in, he could not step on to it from the hall's end without falling past it)
  hall(sci(2420), sci(2551), A);
  box(sci(2552), A - HALL + 1, sci(2552) + sci(16) - 1, B, 'shaft');
  steps.push({ ladder: [sci(2552) + (uci(3) >= 2 ? sci(2) : 0), A + 1, B] });
  mark('shaftDown', sci(2560), A);
  // 6. The lower level: off to the left, a flooded sump with a room beyond it (no way through);
  // to the right, a hallway, a slope up, a short hallway into the cave.
  hall(sci(2500), sci(2551), B);
  const sumpF = (x) => B + Math.round(sc(40) * Math.sin(Math.PI * (sci(2500) - x) / sc(120)));
  shaped(sci(2380), sci(2499), sumpF, () => HALL);
  hall(sci(2300), sci(2379), B, sci(40));
  steps.push({ water: [sci(2380), sci(2499), B + 1, sumpF] });
  mark('beyondSump', sci(2330), B);
  hall(sci(2568), sci(2900), B);
  shaped(sci(2900), sci(3099), (x) => B - Math.round(sc(40) * (x - sci(2900)) / sc(200)), () => HALL);
  hall(sci(3100), sci(3192), B2);
  mark('cave', CAVE.x, CAVE.y + CAVE.b);
  // 7. Out of the cave's far side, a hallway to a ladder shaft up to the first level.
  hall(sci(3508), sci(3699), B2);
  box(sci(3700), A - HALL + 1, sci(3700) + sci(16) - 1, B2, 'shaft');
  steps.push({ ladder: [sci(3700) + sci(2), A + 1, B2] });
  mark('shaftUp', sci(3708), B2);
  // 8. A hallway, stairs up inside the hill, and an adit out through the foot of its far cliff.
  hall(sci(3716), sci(3840), A);
  stairs(sci(3990), PLAIN, A, -1, true);
  hall(sci(3990), sci(4100), PLAIN);
  mark('exit', sci(4500), PLAIN);
  let dug = 0, digClock = 0;
  const DIG_RATE = 40;          // strips a second (at x1), as the miners go
  function digNext() {
    const s = steps[dug++];
    if (s.box) { const [x0, y0, x1, y1, kind] = s.box; PW.tunnels.digBox(world, net, x0, y0, x1, y1, { kind }); }
    else if (s.cover) {
      // (sandbags: 6 across, 16 high - a man crouched behind them is hidden; standing, his chest
      // shows over them. Man-sized: over the unit's scale, as the men are - the user's, 2026-12-06)
      const [x, floor] = s.cover;
      for (let y = floor - uci(16) + 1; y <= floor; y += 1) for (let dx = -uci(3); dx < uci(3); dx += 1) {
        const c = ((x + dx + (y >> 1)) % 6 === 0 || y % 3 === 0) ? PW.abgr(150, 132, 92) : PW.abgr(176, 156, 112);
        PW.set(world, x + dx, y, M.COVER_SAND);
        PW.setLayer(world, 'paint', x + dx, y, c);
      }
    } else if (s.ladder) { const [x, y0, y1] = s.ladder; PW.settlementTools.ladder(world, x, y0, y1); }
    else if (s.water) {
      const [x0, x1, yTop, f] = s.water;
      for (let x = x0; x <= x1; x += 1) for (let y = yTop; y <= f(x); y += 1) if ((PW.get(world, x, y) & PW.ID_MASK) === M.AIR) PW.set(world, x, y, M.WATER);
    }
    if (dug === steps.length) onDug();
  }

  // ---- The squad ---------------------------------------------------------------------------------------------
  const squad = [];
  for (let k = 0; k < 4; k += 1) squad.push(PW.troops.create(world, { x: marks.start.x - k * sci(14) + 0.5, side: 'left', style: ['modern', 'asian', 'gothic', 'modern'][k], facing: 1 }));
  let sentAt = -1;
  function send(x, y, who = squad) {
    let n = 0;
    for (const t of who) if (!t.dead && PW.troops.goTo(world, t, x, y)) n += 1;
    return n;
  }
  function onDug() {
    timings.dug = world.tick || 0;
    // (drills left lying in the tunnels, for a trooper to pick up - as the world's are)
    if (PW.pickups) PW.pickups.placeDrills(world, PW.createRandom(seed + 727));
    if (params.get('go') !== '0') { sentAt = world.tick || 0; send(marks.exit.x, marks.exit.y); toExit = true; }
  }
  // (sent to the far plain as soon as the course is dug, a man who found no way all through - the
  // last of it still being lined behind the miners, at ?scale=2 seed 3 its way out over the up-shaft
  // shut for a while - and stopped as near as he got, is sent again each second till he gets there:
  // the lab's orders, as a player's would be. Sent anywhere else, by hand, he is left be)
  let toExit = false, labTick = 0;
  function sendOn() {
    if (!toExit || (labTick += 1) % 60 !== 0) return;
    for (const t of squad) if (!t.dead && !t.route && t.arrived && Math.abs(t.x - marks.exit.x) > sci(30)) send(marks.exit.x, marks.exit.y, [t]);
  }
  // A skirmish: a squad of ours and one of theirs meet down the long hallway, each fighting on its
  // own (PW.units' sentry): spotting, firing, getting down behind the bumps, a grenade round a corner.
  // (theirs come from the crawl's end; ours from the room)
  function skirmish(n = 4) {
    const made = { ours: [], theirs: [] };
    for (let k = 0; k < n; k += 1) {
      const a = PW.troops.create(world, { x: marks.cover.x - sci(120) - k * sci(12) + 0.5, y: marks.cover.y, side: 'left', style: 'modern', facing: 1, order: { type: 'auto', at: 0 } });
      const b = PW.troops.create(world, { x: marks.cover.x + sci(110) + k * sci(12) + 0.5, y: marks.cover.y, side: 'right', style: 'gothic', facing: -1, order: { type: 'auto', at: 0 } });
      made.ours.push(a); made.theirs.push(b);
    }
    return made;
  }

  // ---- Tools -------------------------------------------------------------------------------------------------------
  let tool = 'go', speed = 16, paused = PW.DETERMINISTIC, showRoutes = true;
  function explode(x, y, radius, power = 1) { return PW.explode(world, particles, { x, y, radius, power }); }
  if (toolbar) toolbar.addEventListener('click', (event) => {
    const b = event.target.closest('button');
    if (!b) return;
    if (b.dataset.tool) { tool = b.dataset.tool; toolbar.querySelectorAll('[data-tool]').forEach((o) => o.classList.toggle('on', o === b)); }
    if (b.dataset.speed !== undefined) { speed = Number(b.dataset.speed); toolbar.querySelectorAll('[data-speed]').forEach((o) => o.classList.toggle('on', o === b)); }
    const a = b.dataset.action;
    if (a === 'pause') { paused = !paused; b.classList.toggle('on', paused); }
    if (a === 'step') stepWorld(1);
    if (a === 'routes') { showRoutes = !showRoutes; b.classList.toggle('on', showRoutes); }
    if (a === 'reset') window.location.reload();
    if (a === 'send') { send(marks.exit.x, marks.exit.y); toExit = true; }
    if (a === 'skirmish') { skirmish(); renderer.focus(marks.cover.x, marks.cover.y - 10, 4); }
  });
  // (N102, the user's controls, as the game's: P pauses; the trooper in hand walks while A / D or the
  // arrows are held, jumps on Space, W or Up - its keys both ways, pressed and let go - and fires on
  // a left click, its other fire on a right click)
  window.addEventListener('keydown', (event) => {
    if (event.target.closest?.('input, textarea, select')) return;
    if (event.code === 'KeyP' && !event.repeat) { event.preventDefault(); paused = !paused; const b = toolbar && toolbar.querySelector('[data-action="pause"]'); if (b) b.classList.toggle('on', paused); return; }
    if (PW.troops.key(event)) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => { if (!event.target.closest?.('input, textarea, select') && PW.troops.key(event)) event.preventDefault(); });
  window.addEventListener('blur', () => PW.troops.release());
  const drag = { active: false, pan: false, x: 0, y: 0, at: null };
  const toWorld = (event) => { const r = canvas.getBoundingClientRect(); return renderer.screenToWorld(event.clientX - r.left, event.clientY - r.top); };
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  canvas.addEventListener('pointerdown', (event) => {
    // (a trooper in hand: a click on another takes that one in hand - or lets this one go; any other
    // left click is its fire, a right click its other fire)
    const inHand = PW.troops.held();
    if (inHand && tool !== 'pan' && (event.button === 0 || event.button === 2)) {
      const p = toWorld(event);
      const on = (world.troops || []).some((t) => !t.dead && Math.abs(p.x - t.x) <= PW.troops.HALF + sc(2) && p.y >= t.y - PW.troops.HEIGHT && p.y <= t.y + sc(2));
      if (event.button === 0 && on) PW.troops.tool(world, p.x, p.y, false);
      else PW.troops.click(world, p.x, p.y, event.button);
      return;
    }
    drag.active = true; drag.x = event.clientX; drag.y = event.clientY;
    drag.pan = event.button !== 0 || tool === 'pan';
    canvas.setPointerCapture(event.pointerId);
    if (drag.pan) return;
    const p = toWorld(event);
    drag.at = p;
    if (tool === 'go') {
      toExit = false;
      const n = send(p.x, p.y);
      if (PW.notify) PW.notify.flash(n ? `${n} troopers on their way` : 'No way there', n ? 'good' : 'bad', 2);
    } else if (tool === 'troop') PW.troops.tool(world, p.x, p.y, event.shiftKey);
    // (a sentry of theirs: holding where it stands, firing at ours it sees - see PW.units)
    else if (tool === 'enemy') { const t = PW.troops.tool(world, p.x, p.y, true); if (t) { t.side = 'right'; t.facing = -1; t.style = 'gothic'; PW.troops.hold(null); PW.units.order(world, t, { type: 'hold' }); } }
    else if (tool === 'miner') { const t = PW.troops.tool(world, p.x, p.y, true); if (t) { t.unit = 'miner'; t.look = 'miner'; t.drill = 1; t.grenades = 0; t.slot = 'drill'; t.side = 'left'; } }
    else if (tool === 'water') { const r = sci(10); for (let y = Math.round(p.y) - r; y <= Math.round(p.y) + r; y += 1) for (let x = Math.round(p.x) - r; x <= Math.round(p.x) + r; x += 1) if ((PW.get(world, x, y) & PW.ID_MASK) === M.AIR) PW.set(world, x, y, M.WATER); }
    else if (tool === 'blast') explode(p.x, p.y, sc(12), 0.9);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!drag.active) return;
    if (drag.pan) renderer.panByDevice((event.clientX - drag.x) * renderer.view.dpr, (event.clientY - drag.y) * renderer.view.dpr);
    drag.x = event.clientX; drag.y = event.clientY;
  });
  const release = (event) => {
    if (drag.active && !drag.pan && tool === 'dig' && drag.at) {
      const p = toWorld(event), a = drag.at;
      PW.tunnels.digBox(world, net, Math.min(a.x, p.x), Math.min(a.y, p.y), Math.max(a.x, p.x), Math.max(a.y, p.y));
    }
    drag.active = false;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', () => { drag.active = false; });
  canvas.addEventListener('wheel', (event) => {
    event.preventDefault();
    const r = canvas.getBoundingClientRect();
    renderer.setZoomIndex(renderer.camera.zoomIndex + (event.deltaY < 0 ? 1 : -1), (event.clientX - r.left) * renderer.view.dpr, (event.clientY - r.top) * renderer.view.dpr);
  }, { passive: false });
  new ResizeObserver(() => renderer.resize(canvas.clientWidth, canvas.clientHeight)).observe(canvas);

  // ---- Loop ---------------------------------------------------------------------------------------------------------
  const DT = 1 / 60;
  function stepWorld(n) {
    for (let k = 0; k < n; k += 1) {
      // (the miners, at the lab's speed)
      if (dug < steps.length) { digClock += DT * speed * DIG_RATE / 16; while (digClock >= 1 && dug < steps.length) { digClock -= 1; digNext(); } }
      PW.tunnels.step(world, DT * speed);
      sim.step(3);
      particles.step(DT);
      heat.step(1);
      if (fragments) fragments.step(DT);
      PW.tanks.step(world, DT);   // (the units and their rounds step inside it - see pw-tank)
      sendOn();
      if (stability) stability.step();
      if (air) air.step();
      if (PW.stepSmokeBursts) PW.stepSmokeBursts(world, DT);
      if (PW.stepSmoulders) PW.stepSmoulders(world, DT);
    }
  }
  // (the way each trooper is going: dots along its legs)
  function drawRoutes() {
    const { ctx, camera } = renderer, z = camera.zoom;
    ctx.fillStyle = 'rgba(232,214,120,0.85)';
    for (const t of world.troops || []) {
      if (!t.route || t.dead) continue;
      let px = t.x, py = t.y - 2;
      for (let q = t.route.at; q < t.route.legs.length; q += 1) {
        const l = t.route.legs[q], qx = l.x + 0.5, qy = l.y - 2, len = Math.hypot(qx - px, qy - py), n = Math.ceil(len / 8);
        for (let s = 0; s <= n; s += 1) { const x = px + (qx - px) * s / Math.max(1, n), y = py + (qy - py) * s / Math.max(1, n); ctx.fillRect(Math.round((x - camera.x) * z) - 1, Math.round((y - camera.y) * z) - 1, 2, 2); }
        px = qx; py = qy;
      }
    }
  }
  let frames = 0, fpsClock = performance.now(), fps = 0, last = performance.now(), accumulator = 0;
  function frame(now) {
    accumulator = Math.min(accumulator + (now - last) / 1000, DT * 3);
    last = now;
    if (!paused) {
      const t = performance.now();
      while (accumulator >= DT) { stepWorld(1); accumulator -= DT; if (performance.now() - t > 12) { accumulator = 0; break; } }
    }
    renderer.beginFrame();
    renderer.drawSky();
    renderer.drawBase();
    if (fragments) fragments.draw(renderer);
    renderer.drawDeco();
    heat.draw(renderer, now / 1000);
    particles.draw(renderer);
    if (PW.drawUnitsHook) PW.drawUnitsHook(renderer);
    if (showRoutes) drawRoutes();
    PW.drawEffects(world, renderer, (now - (frame.prev || now)) / 1000);
    frame.prev = now;
    frames += 1;
    if (now - fpsClock >= 500) {
      fps = frames * 1000 / (now - fpsClock); frames = 0; fpsClock = now;
      const ours = (world.troops || []).filter((t) => t.side === 'left' && !t.dead);
      status.textContent = `TUNNEL LAB seed ${seed} | ${fps.toFixed(0)} fps | x${speed}${paused ? ' (paused)' : ''} | dug ${dug}/${steps.length}`
        + (net.cells ? ` | lined ${Math.round(100 * net.developed / net.cells)}%` : '')
        + ` | troopers ${ours.length}, under cover ${ours.filter((t) => PW.troops.underground(world, t)).length}, on their way ${ours.filter((t) => t.route).length}, arrived ${ours.filter((t) => t.arrived && !t.route).length}`;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  renderer.focus(marks.start.x + sc(400), sc(880), 2);

  window.pwLab = { world, renderer, sim, particles, seed, timings, ready: true, net, steps, marks, squad, CAVE,
    stepWorld, explode, send, skirmish, sentAt: () => sentAt, dug: () => dug, digAll: () => { while (dug < steps.length) digNext(); },
    setSpeed: (k) => { speed = k; }, setPaused: (v) => { paused = v; }, focus: (x, y, zoomIndex) => renderer.focus(x, y, zoomIndex) };
})();
