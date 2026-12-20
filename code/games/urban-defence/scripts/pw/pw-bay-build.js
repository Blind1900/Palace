// THE BAY BUILD, SEEN (the user's 12-19 economy plan, stage 6 - PS's half, board/ECONOMY-CIVILIAN-PLAN-wgm-ps.md §5.5; drawn while
// PW.VEHICLE_BAYS builds): a tank, a mech or a drone ordered into a military building's bay (WGM's b.bay.building = { kind, progress,
// energy, stalled }) rises in it row by row as its ENERGY comes in - its hull drawn solid from the bay's floor up to its progress, the
// rest of it a scaffold's outline - and the welders' sparks fly from the line it has reached; starved of ENERGY it stands, dark, no
// sparks. Done, it comes out as a deploy did (PW.game.spawnUnit, WGM's); nothing here moves a cell or a unit.
(function () {
  const PW = window.PW;
  const K = (PW.SCALE && PW.SCALE.k) || 1;
  const SPARK_EVERY = 4;         // ticks between one spark and the next, while a build goes on
  // (each kind's outline: [x0, x1, y0, y1] boxes as shares of its length across and its height up from the floor - its hull, its turret,
  // its gun; a mech's legs and body; a drone's fuselage and wings)
  const SHAPES = {
    tank: () => [[0, 1, 0, 0.27], [0.04, 0.96, 0.27, 0.68], [0.3, 0.7, 0.68, 1], [0.7, 1.15, 0.82, 0.91]],
    mech: () => [[0.3, 0.42, 0, 0.45], [0.58, 0.7, 0, 0.45], [0.22, 0.78, 0.45, 0.85], [0.34, 0.66, 0.85, 1]],
    jet: () => [[0.05, 0.95, 0.17, 0.57], [0.35, 0.6, 0.57, 0.73], [0.8, 0.95, 0.57, 1]],
  };
  const TALL = { tank: 0.44, mech: 1, jet: 0.3 };   // its height over its length
  const STEEL = { left: [118, 104, 88], right: [92, 104, 118] }, SCAFFOLD = [196, 170, 84], SPARK = [255, 226, 150];
  const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  const stats = { sparks: 0 };
  // (its length in the bay: the bay's width, a little in from either end; a mech stands narrower and taller)
  const lengthIn = (bay, kind) => Math.max(6, (bay.x1 - bay.x0) * (kind === 'mech' ? 0.4 : 0.8));
  const bays = (world) => (world.buildings || []).filter((b) => b && b.bay && b.bay.building && b.body && !b.ruined);
  // The sparks: off the line the hull has reached, while its ENERGY comes in - the particles' own glow, placed by a hash of the tick.
  function step(world) {
    const tick = world.tick || 0;
    if (tick % SPARK_EVERY || !world.particles || !PW.PARTICLE) return;
    for (const b of bays(world)) {
      const w = b.bay.building;
      if (w.stalled || !(w.progress > 0) || w.progress >= 1) continue;
      const L = lengthIn(b.bay, w.kind), Ht = L * (TALL[w.kind] || 0.4), mid = (b.bay.x0 + b.bay.x1) / 2;
      const h = PW.hash2(b.id * 131 + tick, tick >> 2);
      const x = mid - L / 2 + (h % 1000) / 1000 * L, y = b.bay.floor - Ht * w.progress;
      world.particles.spawn(x, y, ((h >> 10) % 60 - 30) * (1 / K), -20 - ((h >> 16) % 30), 0, PW.abgr(SPARK[0], SPARK[1], SPARK[2]), PW.PARTICLE.GLOW, 0.25);
      stats.sparks += 1;
    }
  }
  function draw(renderer, world) {
    world = world || (window.pwApp && window.pwApp.world);
    if (!world) return;
    const { ctx, camera, view } = renderer, z = camera.zoom;
    const vx0 = camera.x, vx1 = camera.x + view.width / z, vy0 = camera.y, vy1 = camera.y + view.height / z;
    const fog = world.fogSide && PW.vision ? world.fogSide : null;
    for (const b of bays(world)) {
      const w = b.bay.building, side = b.faction || b.side;
      if (fog && side !== fog && !PW.vision.sees(world, fog, (b.bay.x0 + b.bay.x1) / 2, b.bay.floor)) continue;
      const L = lengthIn(b.bay, w.kind), Ht = L * (TALL[w.kind] || 0.4), x0 = (b.bay.x0 + b.bay.x1) / 2 - L / 2, floor = b.bay.floor;
      if (x0 + L < vx0 || x0 > vx1 || floor < vy0 || floor - Ht > vy1) continue;
      const line = floor - Ht * Math.max(0, Math.min(1, w.progress || 0));
      const steel = STEEL[side] || STEEL.left;
      for (const [a, c, p, q] of (SHAPES[w.kind] || SHAPES.tank)()) {
        const bx0 = x0 + a * L, bx1 = x0 + c * L, yTop = floor - q * Ht, yBot = floor - p * Ht;
        // (built: solid steel up to the line - dimmer while it stands for want of ENERGY)
        const solidTop = Math.max(yTop, line);
        if (solidTop < yBot) {
          ctx.fillStyle = css(steel, w.stalled ? 0.55 : 1);
          ctx.fillRect(Math.round((bx0 - camera.x) * z), Math.round((solidTop - camera.y) * z), Math.max(1, Math.round((bx1 - bx0) * z)), Math.max(1, Math.round((yBot - solidTop) * z)));
        }
        // (the rest: the scaffold's outline)
        if (yTop < line) {
          ctx.strokeStyle = css(SCAFFOLD, 0.6);
          ctx.lineWidth = Math.max(1, z * 0.5);
          ctx.strokeRect(Math.round((bx0 - camera.x) * z) + 0.5, Math.round((yTop - camera.y) * z) + 0.5, Math.max(1, Math.round((bx1 - bx0) * z)), Math.max(1, Math.round((Math.min(line, yBot) - yTop) * z)));
        }
      }
    }
  }
  PW.bayBuild = { step, draw, lengthIn, stats };
})();
