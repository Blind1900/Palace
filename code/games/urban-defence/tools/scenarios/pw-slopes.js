// Slope-adaptive bases (run with --page=pixel-world.html --params=gallery=slopes): every style's
// buildings on a gentle rise, a steep hillside and the foot of a mountain.
const { world } = pwApp;
const { M, FLAG } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const settle = async (ms = 1200) => { for (let t = 0; t < ms; t += 100) await sleep(100); };
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); await settle(); shots.push(await shot(name)); };

// (the rescale: today's cells over k, whole cells - n itself at the default)
const sci = ((n) => { const k = (PW.SCALE && PW.SCALE.k) || 1; return k === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / k)); });
// (a rise no higher than today's n: whole cells, rounded up - a 35 cm step is 2 rows of 28 cm)
const upTo = (n) => Math.ceil(n / ((PW.SCALE && PW.SCALE.k) || 1));
// (a step is walkable when the TROOPER steps it: the user ruled the shrunk man keeps the
// world step-up, sci(9) = 5 at the game scale - PS b89be6c - so the builders 4-5 cell
// rises pass; upTo(5) read 3 at the game scale and failed every compact wall stair)
const stepOk = (PW.troops && PW.troops.STEP_UP) || upTo(5);
const placed = world.gallery || [];
check(placed.length === 9, `9 lots placed (got ${placed.length})`);
// (the layers are the game, 12-12: a gallery lot stands in the BUILDING GRID - reads go there)
const BG = (PW.layers && PW.layers.gridFor(world)) || world;
const id = (x, y) => PW.get(BG, x, y) & 63;
const solid = (x, y) => { const p = PW.mat.phase[id(x, y)]; return p === PW.PHASE.SOLID || p === PW.PHASE.POWDER; };
const report = [];
for (const lot of placed) {
  const { plan: p, owner } = lot;
  const G = p.G;
  const name = `${lot.style}/${lot.kind}`;
  const own = (x, y) => PW.getOwner(BG, x, y) === owner;
  // Extent of everything the lot built.
  let ox0 = Infinity, ox1 = -Infinity, oy0 = Infinity;
  for (let x = p.x0 - sci(260); x <= p.x1 + sci(260); x += 1) for (let y = Math.min(lot.y, G - sci(420)) - 4; y < G + sci(260); y += 1) {
    if (own(x, y)) { ox0 = Math.min(ox0, x); ox1 = Math.max(ox1, x); oy0 = Math.min(oy0, y); }
  }
  // Nothing floats (the layers are the game, 12-12): every owned solid joins undisturbed
  // ground - in the BUILDING grid or the MIDDLE under it, the same cross-grid footing the
  // game structure stands lots on. Two DESIGNED exceptions stand apart by purpose and are
  // uncounted but still conduct the flood: the SPINE (posts with entry gaps - the lift, not
  // the mason) and the HANGAR VAULT ROOF band (it rides its arc above the wall top; the
  // game structure judges that binding).
  const N8 = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  const X0 = ox0 - 2, Y0 = oy0 - 2, w = ox1 - ox0 + 5, h = G + sci(260) + 2 - Y0;
  const spans = [lot.canvas && lot.canvas.spine, ...((lot.canvas && lot.canvas.ducts) || [])].filter(Boolean)
    .map((sp) => ({ x0: lot.x + sp.x0 - 2, x1: lot.x + sp.x1 + 2, y0: lot.y + sp.yTop, y1: lot.y + sp.yBottom }));
  if (lot.canvas && lot.canvas.hangar) {
    const hg = lot.canvas.hangar;
    spans.push({ x0: lot.x + hg.left - 4, x1: lot.x + hg.right + 4, y0: lot.y + hg.top - 12, y1: lot.y + hg.top + 8 });
  }
  const inSpan = (x, y) => spans.some((sp) => x >= sp.x0 && x <= sp.x1 && y >= sp.y0 && y <= sp.y1);
  const seen = new Uint8Array(w * h);
  const queue = [];
  let total = 0, reached = 0;
  for (let y = Y0 + 1; y < Y0 + h - 1; y += 1) for (let x = X0 + 1; x < X0 + w - 1; x += 1) {
    if (!own(x, y) || !solid(x, y)) continue;
    if (!inSpan(x, y)) total += 1;
    const touches = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => (!own(x + dx, y + dy) && PW.mat.ground[id(x + dx, y + dy)])
      || PW.mat.ground[PW.get(world, x + dx, y + dy) & 63]);
    if (touches) { seen[(y - Y0) * w + (x - X0)] = 1; queue.push(x, y); if (!inSpan(x, y)) reached += 1; }
  }
  for (let q = 0; q < queue.length; q += 2) {
    const x = queue[q], y = queue[q + 1];
    for (const [dx, dy] of N8) {
      const nx = x + dx, ny = y + dy;
      if (nx <= X0 || ny <= Y0 || nx >= X0 + w - 1 || ny >= Y0 + h - 1) continue;
      const k = (ny - Y0) * w + (nx - X0);
      if (seen[k] || !own(nx, ny) || !solid(nx, ny)) continue;
      seen[k] = 1; queue.push(nx, ny);
      if (!inSpan(nx, ny)) reached += 1;
    }
  }
  const floating = total - reached;
  let fx0 = Infinity, fx1 = -Infinity, fy0 = Infinity, fy1 = -Infinity;
  const fmat = {};
  if (floating > 0) for (let y = Y0 + 1; y < Y0 + h - 1; y += 1) for (let x = X0 + 1; x < X0 + w - 1; x += 1) {
    if (!own(x, y) || !solid(x, y) || inSpan(x, y) || seen[(y - Y0) * w + (x - X0)]) continue;
    fx0 = Math.min(fx0, x); fx1 = Math.max(fx1, x); fy0 = Math.min(fy0, y); fy1 = Math.max(fy1, y);
    const n = PW.mat.names[id(x, y)]; fmat[n] = (fmat[n] || 0) + 1;
  }
  if (floating > 0) {
    for (let y = fy0 - 3; y <= fy1 + 3; y += 1) {
      let row = '';
      for (let x = fx0 - 8; x <= fx1 + 8; x += 1) row += !solid(x, y) ? '.' : own(x, y) ? (inSpan(x, y) ? 'S' : seen[(y - Y0) * w + (x - X0)] ? '#' : 'F') : 'o';
      checks.push('INFO ' + name + ' float y' + (y - G) + ': ' + row);
    }
  }
  check(floating <= 0, name + ': nothing floats (' + floating + ' of ' + total + ' cells unsupported' +
    (floating > 0 ? ' at x ' + (fx0 - p.x0) + '..' + (fx1 - p.x0) + ' y ' + (fy0 - G) + '..' + (fy1 - G) + ' from the floor: ' + JSON.stringify(fmat) + ')' : ')'));
  // The hill is cut back out of the building and its forecourts - N154: down to the FLOOR'S OWN
  // LINE, not to one level row. Within the follow budget the ground floor rides the surface
  // (lot.canvas.follow), and the ground under each column's floor is the land's own to keep.
  const F = lot.canvas && lot.canvas.follow;
  const Fdy = F && F.dy;
  const lineAt = (x) => G + (Fdy ? (Fdy[(x - lot.x) - F.x0] || 0) : 0);
  let inside = 0;
  for (let x = p.x0; x <= p.x1; x += 1) for (let y = lot.y; y < lineAt(x); y += 1) if (!own(x, y) && PW.mat.ground[id(x, y)]) inside += 1;
  check(inside === 0, `${name}: no ground left inside the building above its floor line (${inside} cells)`);
  // N154: where the floor follows, its surface is the building's own solid laid ON the land -
  // the floor cell at the line, never more than a cell of step between neighbours, the shift
  // inside the budget. (What lies UNDER the floor is the gift skirt's business, not this check's:
  // the foundations are the god's gift and own their cells.)
  if (F) {
    let rides = 0, cols = 0, badStep = 0, over = 0;
    for (let x = p.x0 + 1; x <= p.x1; x += 1) {
      const d = F.dy[(x - lot.x) - F.x0] || 0, dPrev = F.dy[(x - 1 - lot.x) - F.x0] || 0;
      if (Math.abs(d - dPrev) > 1) badStep += 1;
      if (Math.abs(d) > sci(14)) over += 1;
      if (!d) continue;
      cols += 1;
      const L = G + d;
      if (own(x, L) && solid(x, L)) rides += 1;
    }
    if (cols) {
      check(rides >= cols * 0.9, `${name}: the floor rides the ground where it follows (${rides} of ${cols} shifted columns carry their floor cell)`);
      check(badStep === 0 && over === 0, `${name}: the follow steps a cell a column inside the budget (${badStep} jumps, ${over} over)`);
    }
  }
  for (const wall of lot.walls) {
    let left = 0;
    for (let k = 1; k <= wall.court; k += 1) {
      const x = wall.edge + wall.side * k;
      for (let y = wall.top - sci(12); y < G; y += 1) if (!own(x, y) && PW.mat.ground[id(x, y)]) left += 1;
    }
    check(left === 0, `${name}: forecourt ${wall.side < 0 ? 'left' : 'right'} open to the sky (${left} cells of hill left)`);
    // A way up the wall: steps no higher than 5 cells from the floor to the ground behind the
    // wall, or a ladder all the way up.
    if (wall.access === 'steps') {
      let worst = 0, last = G;
      for (let k = 1; ; k += 1) {
        const x = wall.edge + wall.side * k;
        if ((x - wall.far) * wall.side > sci(4)) break;
        let top = wall.top - sci(30);
        while (top < G && !solid(x, top)) top += 1;
        worst = Math.max(worst, Math.abs(top - last));
        last = top;
      }
      check(worst <= stepOk, `${name}: steps from the floor over the ${wall.height}-cell wall (largest rise ${worst})`);
    } else {
      let rungs = 0;
      for (let y = wall.top; y < G; y += 1) if (PW.getFlags(world, wall.ladderAt(y), y) & FLAG.LADDER) rungs += 1;
      check(rungs === G - wall.top, `${name}: ladder up the ${wall.height}-cell wall (${rungs}/${G - wall.top} rows)`);
    }
  }
  // A way down from each stage to the ground below it.
  for (const st of (lot.under ? lot.under.stages : [])) {
    if (st.access === 'steps' || st.access === 'ramp') {
      let worst = 0, last = G;
      for (let k = 0; k <= st.run + sci(6); k += 1) {
        const x = st.end + st.side * k;
        let top = G - sci(10);
        while (top < G + sci(400) && !solid(x, top)) top += 1;
        worst = Math.max(worst, Math.abs(top - last));
        last = top;
      }
      if (st.access === 'ramp') check(worst <= sci(2), `${name}: vehicle ramp down from the hangar (${st.run} cells, largest drop ${worst})`);
      else check(worst <= stepOk, `${name}: steps down from the stage (${st.run} cells, largest drop ${worst})`);
    } else if (st.access === 'ladder') {
      const g = world.groundTop[st.ladderX];
      let rungs = 0;
      for (let y = G; y < g; y += 1) if (PW.getFlags(world, st.ladderX, y) & FLAG.LADDER) rungs += 1;
      check(rungs === g - G, `${name}: ladder down from the stage (${rungs}/${g - G} rows)`);
    }
  }
  // A hangar's door opens at grade or onto a ramp.
  if (p.hangarSide) {
    const outside = world.surface0[p.hangarSide < 0 ? p.x0 - 1 : p.x1 + 1];
    const ramp = lot.under && lot.under.stages.some((st) => st.side === p.hangarSide && st.access === 'ramp');
    check(ramp || Math.abs(outside - G) <= sci(3), `${name}: hangar door at grade (${outside - G} cells) or on a ramp (${ramp})`);
  }
  // The cores sit in their vaults under the floor, under a grating flush with it.
  const vaulted = lot.cores.filter((c) => c.y > G);
  const ok = vaulted.filter((c) => id(c.x, c.y) === M.CORE && id(c.x, G) === M.PLATFORM);
  check(ok.length === vaulted.length && vaulted.length > 0, `${name}: cores in their vaults under the floor (${ok.length}/${vaulted.length})`);
  // measure() foresaw every column the works took.
  check(lot.works && lot.works[0] <= ox0 && lot.works[1] >= ox1, `${name}: measured extent ${lot.works} covers the works ${ox0}..${ox1}`);
  // The ground beyond the works is as it was.
  let changed = 0;
  for (const x of [...Array(sci(60)).keys()].flatMap((k) => [ox0 - 1 - k, ox1 + 1 + k])) if (world.groundTop[x] !== world.surface0[x]) changed += 1;
  check(changed === 0, `${name}: ground beyond the works untouched (${changed} columns changed)`);
  report.push(`${name} G ${G} span ${p.gMax - p.gMin} walls ${lot.walls.map((w) => `${w.height}/${w.court}/${w.access}`).join(',') || '-'} ` +
    `stages ${lot.under ? lot.under.stages.map((s) => s.access).join(',') : '-'} works ${ox0}..${ox1}`);
}

// Screenshots: each lot, then a wider view of each style's band.
for (const lot of placed) {
  await view(`slope-${lot.style}-${lot.kind}`, (lot.plan.x0 + lot.plan.x1) / 2, lot.plan.G - 60, 5);
  // Close-ups of the retaining wall and the structure under the raised part.
  for (const wall of lot.walls) await view(`slope-${lot.style}-${lot.kind}-wall`, wall.edge + wall.side * (wall.court / 2 + 6), lot.plan.G - wall.height / 2, 6);
  for (const st of (lot.under ? lot.under.stages : [])) await view(`slope-${lot.style}-${lot.kind}-under`, st.end - st.side * 50, lot.plan.G + 40, 6);
}
for (const style of ['asian', 'gothic', 'modern']) {
  const lots = placed.filter((l) => l.style === style);
  if (lots.length) await view(`slope-${style}-band`, (lots[0].plan.x0 + lots[lots.length - 1].plan.x1) / 2, lots[1].plan.G - 120, 3);
}
return { checks, report, shots: shots.length };
