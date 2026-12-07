const { world } = pwApp;
const checks = [];
pwApp.setPaused(true);
const id = (x, y) => PW.get(world, x, y) & 63;
for (const lot of (world.gallery || []).filter((l) => l.kind === 'military-mountain-foot')) {
  const { plan: p, owner } = lot;
  let ox0 = Infinity, ox1 = -Infinity;
  const cells = [];
  for (let x = p.x0 - 200; x <= p.x1 + 200; x += 1) for (let y = p.G - 600; y < p.G + 150; y += 1) {
    if (PW.getOwner(world, x, y) !== owner) continue;
    const ph = PW.mat.phase[id(x, y)];
    if (!(ph === PW.PHASE.SOLID || ph === PW.PHASE.POWDER)) continue;
    ox0 = Math.min(ox0, x); ox1 = Math.max(ox1, x);
    if (lot.works && (x < lot.works[0] || x > lot.works[1])) cells.push(x + ',' + y + ':' + PW.mat.names[id(x, y)]);
  }
  checks.push('INFO ' + lot.style + ' works ' + JSON.stringify(lot.works) + ' actual ' + ox0 + '..' + ox1 + ' overflow(' + cells.length + '): ' + cells.slice(0, 25).join('; '));
}
checks.push('PASS');
return { checks, shots: [] };
