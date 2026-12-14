// Item 13's growth engine - PS's half (the 12-11 review, §3): PW.stability.wouldHold(world, x, y, owner), the
// building steering's support test - would a frame cell grown at (x, y) for building `owner` stand by the
// collapse's own rules. Run with --params=seed=N&det=1 (the layers on: buildings in the back grid).
// 1. as it stands: its own standing frame holds; a cell in the open air over its roof does not; another's
//    cell, or ground, is no place to grow into;
// 2. a tower taken down to its core and grown again cell by cell, lowest first, each cell only where
//    wouldHold says: all of it grows back - the test never shuts a real blueprint out - and at every
//    quarter of it all of what stands is joined to what holds it (no part loose to fall); grown whole,
//    it stands 10 s;
// 3. a span: a floor run out over open air from its roof's edge is let go no further than a floor of it
//    spans;
// 4. what it costs: an ask, on average.
const { world } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = PW.sci || ((n) => n);
const WH = PW.stability && PW.stability.wouldHold;
check(typeof WH === 'function', `PW.stability.wouldHold is in (${typeof WH})`);
if (typeof WH !== 'function') return { checks };
pwApp.setPaused(true);
for (let k = 0; k < 60; k += 1) pwApp.stepWorld(1);
const W = world.width;
// (a standing tower, whole, in its grid, with a structure there)
const B = (world.buildings || []).filter((b) => b && !b.ruined && !b.plate && b.type === 'population' && b.body && b.canvas && !b.underConstruction && !b.site
  && (b.health === undefined || b.health >= 1) && b.body.right - b.body.left > sci(20)).sort((p, q) => (q.ground - q.body.top) - (p.ground - p.body.top))[0];
if (!B) { check(false, 'a standing tower to grow'); return { checks }; }
const G = PW.gridOf ? PW.gridOf(world, B) : world;
const S = Object.prototype.hasOwnProperty.call(G, 'structure') ? G.structure : world.structure;
check(!!(S && S.wouldHold), `the tower's grid has its structure (#${B.id} ${B.variant || ''}, ${G === world ? 'the world' : 'the back grid'})`);
if (!S || !S.wouldHold) return { checks };
S.blueprintOf(B);
const own = (x, y) => PW.getOwner(G, x, y) === B.id;
const isFrame = (x, y) => own(x, y) && (PW.mat.structural[PW.get(G, x, y) & 63] || PW.mat.ground[PW.get(G, x, y) & 63] || !!PW.getLayer(G, 'back', x, y));
// 1. As it stands.
{
  const mx = Math.round((B.body.left + B.body.right) / 2);
  let fx = -1, fy = -1;
  for (let y = B.ground - 1; y > B.body.top && fx < 0; y -= 1) for (let x = B.body.left; x <= B.body.right; x += 1) if (isFrame(x, y) && (PW.mat.phase[PW.get(G, x, y) & 63] === PW.PHASE.SOLID)) { fx = x; fy = y; break; }
  const standing = fx >= 0 && WH(world, fx, fy, B.id);
  // (a cell in the open air over its roof: none of its cells within a few of it - a spire's side is no open air)
  let skyY = B.body.top - sci(30);
  const nearOwn = (x, y) => { for (let dy = -3; dy <= 3; dy += 1) for (let dx = -3; dx <= 3; dx += 1) if (PW.getOwner(G, x + dx, y + dy) === B.id) return true; return false; };
  while (skyY > 10 && nearOwn(mx, skyY)) skyY -= 4;
  const sky = WH(world, mx, skyY, B.id);
  let other = null;
  for (const q of world.buildings || []) if (q && q.id !== B.id && !q.plate && q.body && PW.gridOf(world, q) === G) { for (let x = q.body.left; x <= q.body.right && !other; x += 1) if (PW.getOwner(G, x, q.ground - 2) === q.id) other = [x, q.ground - 2]; if (other) break; }
  const theirs = other ? WH(world, other[0], other[1], B.id) : false;
  check(standing && !sky && !theirs, `as it stands: its own standing frame holds (${standing}); a cell in the open air over its roof does not (${sky}); another's cell is no place to grow into (${theirs}${other ? '' : ', none found'})`);
}
// 2. Taken down to its core and grown again.
{
  // (all of it: its canvas, its works - a balcony, an annex out past its body - and what is under its floor)
  const A = { x0: Math.min(B.body.left, B.ox, (B.works || [B.body.left])[0]) - sci(6), x1: Math.max(B.body.right, B.ox + B.canvas.width, (B.works || [0, B.body.right])[1]) + sci(6),
    y0: Math.min(B.body.top, B.oy) - sci(6), y1: B.ground + sci(40) };
  const target = [];
  for (let y = A.y0; y <= A.y1; y += 1) for (let x = A.x0; x <= A.x1; x += 1) {
    if (!own(x, y)) continue;
    const m = PW.get(G, x, y), id = m & 63, back = PW.getLayer(G, 'back', x, y);
    if (id === M.CORE || id === M.FOUNDATION) continue;   // (its seed: the core in its bed, the foundation it stands on)
    if (!(PW.mat.phase[id] === PW.PHASE.SOLID || back)) continue;
    target.push({ x, y, m, back, paint: PW.getLayer(G, 'paint', x, y), deco: PW.getLayer(G, 'deco', x, y), flags: PW.getFlags(G, x, y) });
  }
  for (const c of target) { PW.set(G, c.x, c.y, M.AIR, { quiet: true }); PW.setLayer(G, 'back', c.x, c.y, 0); PW.setLayer(G, 'paint', c.x, c.y, 0); PW.setLayer(G, 'deco', c.x, c.y, 0); PW.setOwner(G, c.x, c.y, 0); }
  const was = { underConstruction: B.underConstruction, site: B.site, grewAt: B.grewAt };
  B.underConstruction = true; B.site = true;
  S.forgetHold(B.id);
  {
    // (what is left of it, taken down: its seed - by material, and where)
    const left = new Map();
    for (let y = A.y0; y <= A.y1; y += 1) for (let x = A.x0; x <= A.x1; x += 1) if (own(x, y)) { const id = PW.get(G, x, y) & 63, e = left.get(id) || { n: 0, x0: x, x1: x, y0: y, y1: y }; e.n += 1; e.x0 = Math.min(e.x0, x); e.x1 = Math.max(e.x1, x); e.y0 = Math.min(e.y0, y); e.y1 = Math.max(e.y1, y); left.set(id, e); }
    info(`taken down to: ${[...left.entries()].map(([id, e]) => `mat ${id} x${e.n} (${e.x0}..${e.x1}, ${e.y0}..${e.y1})`).join('; ')}`);
  }
  // (grown lowest first, each round every cell it would hold, BATCH at most - the steering's bearing order)
  target.sort((p, q) => q.y - p.y || p.x - q.x);
  const placed = new Uint8Array(target.length);
  let n = 0, rounds = 0, loose = [], asks = 0, askMs = 0, next = 0.25;
  const BATCH = Math.max(40, Math.round(1200 / (K * K)));
  for (;;) {
    let got = 0;
    for (let k = 0; k < target.length && got < BATCH; k += 1) {
      if (placed[k]) continue;
      const c = target[k];
      const t0 = performance.now();
      const ok = WH(world, c.x, c.y, B.id);
      askMs += performance.now() - t0; asks += 1;
      if (!ok) continue;
      PW.set(G, c.x, c.y, c.m, { quiet: true }); PW.setOwner(G, c.x, c.y, B.id);
      if (c.back) PW.setLayer(G, 'back', c.x, c.y, c.back);
      if (c.paint) PW.setLayer(G, 'paint', c.x, c.y, c.paint);
      if (c.deco) PW.setLayer(G, 'deco', c.x, c.y, c.deco);
      placed[k] = 1; got += 1; n += 1;
    }
    rounds += 1;
    B.grewAt = world.tick || 0;
    // (at every quarter: all of what stands joined to what holds it - anchor's count, as the collapse reads it)
    while (n >= target.length * next && next <= 1) {
      const r = S.analyse(B);
      if (r && r.anchored < r.frame) loose.push(`${Math.round(next * 100)}%: ${r.frame - r.anchored} of ${r.frame} loose`);
      next += 0.25;
    }
    if (!got || n >= target.length) break;
  }
  const left = target.length - n;
  check(left <= Math.max(2, target.length * 0.002), `a tower taken down to its core grows back cell by cell where wouldHold says - all of it: ${n} of ${target.length} cells in ${rounds} rounds${left ? `, ${left} never let grow (e.g. ${target.filter((c, k) => !placed[k]).slice(0, 4).map((c) => `${c.x},${c.y}`).join(' ')})` : ''}`);
  check(!loose.length, `at every quarter of its growth all of what stands is joined to what holds it - no part loose to fall (${loose.length ? loose.join('; ') : 'none loose'})`);
  // (what never grew put back, so the rest of the suite and the world go on with a whole tower)
  for (let k = 0; k < target.length; k += 1) if (!placed[k]) { const c = target[k]; PW.set(G, c.x, c.y, c.m, { quiet: true }); PW.setOwner(G, c.x, c.y, B.id); if (c.back) PW.setLayer(G, 'back', c.x, c.y, c.back); if (c.paint) PW.setLayer(G, 'paint', c.x, c.y, c.paint); }
  Object.assign(B, was);
  S.forgetHold(B.id);
  const h0 = B.health;
  for (let k = 0; k < 600; k += 1) pwApp.stepWorld(1);
  const r = S.analyse(B);
  check(!B.ruined && r && !r.failed && r.anchored === r.frame, `grown whole, it stands 10 s (health ${h0 ?? 1} -> ${(B.health ?? 1).toFixed(2)}; ${r ? `${r.frame} frame, ${r.anchored} joined${r.failed ? `, failed: ${r.failed.reason}` : ''}` : 'not looked at'})`);
  info(`asks: ${asks}, ${(1000 * askMs / Math.max(1, asks)).toFixed(1)} us each on average`);
  check(askMs / Math.max(1, asks) < 0.05, `what it costs: an ask is ${(1000 * askMs / Math.max(1, asks)).toFixed(1)} us on average (under 50)`);
}
// 3. A span: a floor run out over open air from its roof's edge.
{
  let ry = -1, rx = -1;
  for (let y = B.body.top; y < B.ground && ry < 0; y += 1) for (let x = B.body.right; x >= B.body.left; x -= 1) if (isFrame(x, y) && PW.mat.phase[PW.get(G, x, y) & 63] === PW.PHASE.SOLID) { ry = y; rx = x; break; }
  const laid = [];
  if (ry >= 0) {
    for (let x = rx + 1; x < rx + sci(200); x += 1) {
      const id = PW.get(G, x, ry) & 63;
      if (PW.getOwner(G, x, ry) || PW.mat.phase[id] >= PW.PHASE.POWDER || (PW.get(G, x, ry + 1) & 63) !== M.AIR) break;
      if (!WH(world, x, ry, B.id)) break;
      PW.set(G, x, ry, M.CONCRETE, { quiet: true }); PW.setOwner(G, x, ry, B.id); laid.push(x);
    }
  }
  const bp = B.blueprint, r = ry - B.oy;
  const reach = Math.max(Math.round(60 / ((PW.SCALE && PW.SCALE.build) || K)), bp && r >= 0 && r < bp.maxGap.length ? Math.ceil(bp.maxGap[r] / 2) + Math.round(12 / ((PW.SCALE && PW.SCALE.build) || K)) : 0);
  for (const x of laid) { PW.set(G, x, ry, M.AIR, { quiet: true }); PW.setOwner(G, x, ry, 0); }
  S.forgetHold(B.id);
  check(ry >= 0 && laid.length >= 1 && laid.length <= reach + 1, `a floor run out over open air from its roof's edge is let go no further than a floor of it spans (${laid.length} cells out from ${rx},${ry}; its span ${reach})`);
}
pwApp.setPaused(false);
return { checks };
