'use strict';
// ROPES (the user's 12-21: troops slide down a helicopter's dangling rope; ground troops climbing ledges use a dangling rope too;
// board/HELICOPTERS-PLAN-ps.md stage H2, approved). One rope physics for both: a chain of points SEG apart (verlet), each pulled
// down by gravity and along by the wind (pw-air's - the weather's and the blasts'), damped, kept out of the world's solid cells; one
// end fixed to its ANCHOR (a lip's stake, or a helicopter's door - moved each tick by what holds it), the other hanging free, its tail
// lying on the ground where it reaches it. A man on it is a load at a point of it (load(rope, s, weight)): the rope bends and swings
// under him. A rope let go of (release) falls and is gone after GONE_AFTER s. Kept as world.ropeSims; drawn as a line through its
// points. Our own code throughout.
(function () {
  const PW = window.PW;
  const { ID_MASK } = PW;
  const sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
  const SEG = Math.max(1.5, sc(4.6));   // cells between points: about 0.5 m at the unit scale's metre
  const ITER = 6;               // constraint passes a tick
  const DAMP = 0.985;           // what is kept of a point's speed a tick
  const WIND_K = 0.9;           // how hard the wind pulls a point to its own speed, a second (a rope is light: it goes with the air)
  const LOAD_PULL = 3.5;        // a man's weight on the rope - gravity times this at his point
  const GONE_AFTER = 4;         // s a released rope lies before it is gone
  const G = () => PW.GRAVITY || sc(260);
  const stats = { made: 0, released: 0 };

  const solidAt = (world, x, y) => {
    const xi = Math.round(x), yi = Math.round(y);
    if (xi < 1 || yi < 1 || xi >= world.width - 1 || yi >= world.height - 1) return yi >= world.height - 1;
    const id = PW.get(world, xi, yi) & ID_MASK;
    return PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id];
  };
  // A rope of length len from (ax, ay), hanging (dirX: the way it falls off a lip, a little out from the face)
  function make(world, spec) {
    const list = world.ropeSims || (world.ropeSims = []);
    const n = Math.max(2, Math.round(spec.len / SEG) + 1);
    const out = spec.out || 0;
    const px = new Float32Array(n), py = new Float32Array(n), ox = new Float32Array(n), oy = new Float32Array(n);
    for (let i = 0; i < n; i += 1) { px[i] = ox[i] = spec.ax + out * Math.min(1, i / 3); py[i] = oy[i] = spec.ay + i * SEG; }
    const r = { n, px, py, ox, oy, ax: spec.ax, ay: spec.ay, held: true, loads: [], gone: false, releasedAt: 0, kind: spec.kind || 'rope', id: (stats.made += 1) };
    list.push(r);
    return r;
  }
  const anchor = (r, x, y) => { r.ax = x; r.ay = y; };
  const release = (world, r) => { if (!r.held) return; r.held = false; r.releasedAt = world.tick || 0; stats.released += 1; };
  // (a point of it at arc length s from the anchor: x, y)
  function at(r, s) {
    const f = Math.max(0, Math.min(r.n - 1, s / SEG)), i = Math.floor(f), k = f - i, j = Math.min(r.n - 1, i + 1);
    return [r.px[i] + (r.px[j] - r.px[i]) * k, r.py[i] + (r.py[j] - r.py[i]) * k];
  }
  const length = (r) => (r.n - 1) * SEG;
  // (the men on it this tick: their weight at their points - set by whoever is on it, cleared each step)
  const load = (r, s, weight = 1) => { r.loads.push([s, weight]); };

  function stepOne(world, r, dt) {
    const g = G(), d2 = dt * dt, { n, px, py, ox, oy } = r;
    const air = world.air;
    const extra = new Float32Array(n);
    for (const [s, w] of r.loads) { const i = Math.max(0, Math.min(n - 1, Math.round(s / SEG))); extra[i] += w * LOAD_PULL; }
    r.loads.length = 0;
    for (let i = 0; i < n; i += 1) {
      if (i === 0 && r.held) continue;
      const vx = (px[i] - ox[i]) * DAMP, vy = (py[i] - oy[i]) * DAMP;
      let axx = 0, ayy = g * (1 + extra[i]);
      if (air && air.wind) {
        const w = air.wind(px[i], py[i]);
        axx += ((w[0] || 0) - vx / dt) * WIND_K; ayy += ((w[1] || 0) - vy / dt) * WIND_K;
      }
      ox[i] = px[i]; oy[i] = py[i];
      px[i] += vx + axx * d2; py[i] += vy + ayy * d2;
    }
    if (r.held) { px[0] = r.ax; py[0] = r.ay; ox[0] = r.ax; oy[0] = r.ay; }
    for (let it = 0; it < ITER; it += 1) {
      for (let i = 0; i + 1 < n; i += 1) {
        const dx = px[i + 1] - px[i], dy = py[i + 1] - py[i], d = Math.hypot(dx, dy) || 1e-6, diff = (d - SEG) / d;
        if (i === 0 && r.held) { px[1] -= dx * diff; py[1] -= dy * diff; }
        else { px[i] += dx * diff * 0.5; py[i] += dy * diff * 0.5; px[i + 1] -= dx * diff * 0.5; py[i + 1] -= dy * diff * 0.5; }
      }
      // (out of the world's solid cells: back up out of the ground, the tail lying on it)
      for (let i = r.held ? 1 : 0; i < n; i += 1) {
        if (!solidAt(world, px[i], py[i])) continue;
        let y = Math.round(py[i]); while (y > 1 && solidAt(world, px[i], y)) y -= 1;
        py[i] = y; ox[i] = px[i] - (px[i] - ox[i]) * 0.3; oy[i] = py[i];
      }
    }
  }
  function step(world, dt) {
    const list = world.ropeSims;
    if (!list || !list.length) return;
    const now = world.tick || 0;
    for (const r of list) {
      if (r.gone) continue;
      stepOne(world, r, dt);
      if (!r.held && now - r.releasedAt > GONE_AFTER * 60) r.gone = true;
    }
    for (let q = list.length - 1; q >= 0; q -= 1) if (list[q].gone) list.splice(q, 1);
  }
  const ROPE = 'rgb(112,84,52)', ROPE_LIT = 'rgb(140,108,70)';
  function draw(renderer) {
    const world = renderer.world || (window.pwApp && window.pwApp.world);
    const list = world && world.ropeSims;
    if (!list || !list.length) return;
    const { ctx, camera } = renderer, z = camera.zoom, w1 = Math.max(1, Math.round(z));
    for (const r of list) {
      for (let i = 0; i + 1 < r.n; i += 1) {
        const x0 = r.px[i], y0 = r.py[i], x1 = r.px[i + 1], y1 = r.py[i + 1], m = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
        ctx.fillStyle = i & 1 ? ROPE : ROPE_LIT;
        for (let k = 0; k < m; k += 1) {
          const x = x0 + (x1 - x0) * k / m, y = y0 + (y1 - y0) * k / m;
          ctx.fillRect(Math.round((x - camera.x) * z), Math.round((y - camera.y) * z), w1, w1);
        }
      }
    }
  }
  const before = PW.drawUnitsHook;
  PW.drawUnitsHook = (renderer) => { draw(renderer); if (before) before(renderer); };
  PW.rope = { make, anchor, release, at, length, load, step, draw, stats, SEG };
})();
