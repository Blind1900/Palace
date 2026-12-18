// A mech crosses the map (the user's 12-18, Checklist turn 277: mechs jammed by building geometry): a mech of
// each side set down at its side's end and ordered (PW.units.order move) to the other end - towns, plates,
// side ranges, the centre massif's road - gets there within SECS s; where it stood still 10 s or more is
// told, with what bars it ahead.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const { world } = pwApp;
const q = (k, d) => Number((location.search.match(new RegExp(`[?&]${k}=([0-9.]+)`)) || [])[1] ?? d);
const SECS = q('secs', 300), X = PW.mechs, H = X.HEIGHT, HALF = X.HALF, W = world.width;
pwApp.stepWorld(120);
const ownerOf = (x, y) => { const o = PW.getOwner(world, x, y); if (!o) return 'none'; if (o >= 60000) return 'conduit'; const b = world.buildings[o - 1]; return b ? (b.plate ? 'plate' : `${b.type}${b.variant ? '/' + b.variant : ''}`) : `o${o}`; };
const bar = (m) => {
  const dir = m.facing || 1, y = Math.round(m.y);
  for (let d = HALF; d <= HALF + 24; d += 1) {
    const x = Math.round(m.x) + dir * d;
    for (let yy = y - H + 1; yy <= y; yy += 1) {
      const c = PW.get(world, x, yy), id = c & 63;
      if (PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id] && id !== PW.M.PLATFORM && !(PW.builtOn() && PW.builtPass(world, x, yy, c)))
        return `${PW.mat.names[id]}/${ownerOf(x, yy)} [${Object.keys(PW.FLAG).filter((k) => PW.getFlags(world, x, yy) & PW.FLAG[k]).join('+') || '-'}] ${d} cols ahead, ${y - yy} rows up`;
    }
  }
  const x = Math.round(m.x) + dir * (HALF + 6); let g = y; while (g < y + 300 && PW.mat.phase[PW.get(world, x, g + 1) & 63] < PW.PHASE.POWDER) g += 1;
  return `nothing over its body ahead; the ground ahead ${g - y} rows down`;
};
for (const side of ['left', 'right']) {
  const x0 = side === 'left' ? Math.round(W * 0.04) : Math.round(W * 0.96), x1 = side === 'left' ? Math.round(W * 0.96) : Math.round(W * 0.04);
  world.mechs = (world.mechs || []).filter((m) => m.dead === false && false);
  const m = X.create(world, { x: x0, y: world.groundTop[x0] - 1, side, facing: side === 'left' ? 1 : -1 });
  PW.units.order(world, m, { type: 'move', x: x1, y: world.groundTop[x1] - 1 });
  const trail = [], stills = [];
  let lastX = m.x, stillT = 0;
  for (let s = 0; s < SECS && !m.dead; s += 1) {
    pwApp.stepWorld(60);
    if (Math.abs(m.x - lastX) < 8) { stillT += 1; if (stillT === 10) stills.push(`${s}s @${m.x.toFixed(0)},${m.y.toFixed(0)} mode ${m.mode || '-'} order ${m.order && m.order.type}: ${bar(m)}`); } else stillT = 0;
    lastX = m.x;
    if (s % 20 === 0) trail.push(Math.round(m.x));
    if (Math.abs(m.x - x1) < 60) break;
  }
  check(Math.abs(m.x - x1) < 60, `a ${side} mech crosses the map, ${x0} -> ${x1}: at ${Math.round(m.x)}${m.dead ? ', dead' : ''}; every 20 s ${trail.join(' ')}${stills.length ? '; still ' + stills.slice(0, 3).join(' | ') : ''}`);
  world.mechs = [];
}
return { checks };
