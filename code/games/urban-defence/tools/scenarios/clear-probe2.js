// WGM: the pw-physics check-10 clearing loop, on the suite's OWN tower construction (its
// level() pad at the stretch's lowest ground, foundations.place, buildingRecord) - what the
// door sill sits at against the outside grade, where the set-out lands, and the cycle:
// carried out, slid back in, carried out again... watched for a minute.
const { world, layout } = pwApp;
const checks = [];
const sci = PW.sci || ((n) => n);
const id = (x, y) => PW.get(world, x, y) & 63;
const M = PW.M;
pwApp.setPaused(true);
// the suite's level(): the stretch cut to its lowest ground, soil over stone
const level = (x0, x1) => {
  let g = Infinity;
  const tops = [];
  for (let x = x0; x <= x1; x += 1) { tops.push(world.groundTop[x]); g = Math.min(g, world.groundTop[x]); }
  for (let x = x0; x <= x1; x += 1) {
    for (let y = Math.max(1, g - sci(700)); y < g; y += 1) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setLayer(world, 'deco', x, y, 0); PW.setLayer(world, 'back', x, y, 0); }
    for (let y = g; y <= Math.max(tops[x - x0], g + sci(30) - 1); y += 1) {
      if (y >= g + sci(30) && !PW.mat.open[id(x, y)]) continue;
      PW.set(world, x, y, y < g + sci(4) ? M.SOIL : M.STONE, { quiet: true });
      PW.setLayer(world, 'deco', x, y, 0); PW.setLayer(world, 'back', x, y, 0);
    }
  }
  PW.rebuildGroundTop(world);
  PW.wakeArea(world, x0, g - sci(700), x1, g + sci(200));
  return g;
};
let x0 = -1;
for (const z of layout.wilds || []) for (let x = z.x0 + sci(100); x0 < 0 && x + sci(800) < z.x1; x += sci(50)) x0 = x;
level(x0, x0 + sci(800));
for (let k = (world.flora || []).length - 1; k >= 0; k -= 1) if (world.flora[k].anchorX >= x0 - sci(10) && world.flora[k].anchorX <= x0 + sci(810)) world.flora.splice(k, 1);
const canvas = PW.buildingTypes.population({ style: 'gothic', level: 1, variant: 'crown', seed: 7, facing: 1 });
const owner = world.buildings.length + 1;
const res = PW.foundations.place(world, canvas, x0 + sci(400) - Math.round((canvas.body.left + canvas.body.right) / 2), { style: 'gothic', owner });
if (!res) { checks.push('FAIL no place'); return { checks, shots: [] }; }
const T = PW.buildingRecord(world, res.stamp, { id: owner, side: 'left', style: 'gothic', type: 'population', variant: 'crown', level: 1, facing: 1,
  neutral: false, underConstruction: false, works: res.works, base: { G: res.plan.G, walls: res.walls, under: res.under, cores: res.cores }, plant: null });
world.buildings.push(T);
pwApp.stepWorld(120);
const doorSay = (d) => {
  let out = 'door@' + d.x + ' side ' + d.side + ' sill(bottom) ' + d.bottom + ';';
  for (let i = 1; i <= 14; i += 2) { const x = d.x + d.side * i; out += ' ' + x + ':gt' + world.groundTop[x]; }
  return out;
};
for (const d of T.doors || []) checks.push('INFO ' + doorSay(d));
for (const d of T.doors || []) {
  let o = 'owners door@' + d.x + ':';
  for (let i = 0; i <= 10; i += 1) { const x = d.x + d.side * i; o += ' ' + x + '[sill ' + PW.getOwner(world, x, d.bottom) + ' above ' + PW.getOwner(world, x, d.bottom - 2) + ' id ' + (PW.get(world, x, d.bottom) & 63) + ']'; }
  checks.push('INFO ' + o);
}
checks.push('INFO G ' + res.plan.G + ' ground ' + T.ground + ' body ' + T.body.left + '..' + T.body.right);
// the suite's storey-floor hunt and pour
let fx = -1, fy = -1;
for (let y = Math.max(T.body.top + sci(20), T.ground - sci(200)); y < T.ground - sci(110) && fx < 0; y += 1) {
  let run = 0;
  for (let x = T.body.left + sci(2); x < T.body.right - sci(2); x += 1) {
    const ok = PW.getOwner(world, x, y) === T.id && PW.mat.open[id(x, y)] && PW.getOwner(world, x, y + 1) === T.id && !PW.mat.open[id(x, y + 1)] && id(x, y + 1) !== M.PLATFORM;
    run = ok ? run + 1 : 0;
    if (run >= sci(24)) { fx = x - sci(24) + 1; fy = y; break; }
  }
}
if (fx < 0) { checks.push('FAIL no storey floor'); return { checks, shots: [] }; }
let poured = 0;
for (let y = fy; y > fy - sci(6); y -= 1) for (let x = fx; x < fx + sci(24); x += 1) if (PW.mat.open[id(x, y)]) { PW.set(world, x, y, y > fy - sci(3) ? M.LOOSE_STONE : M.SAND, { quiet: false }); poured += 1; }
pwApp.structure.notify(T.id);
{
  const hs = (T.canvas.hatches || []);
  checks.push('INFO canvas hatches: ' + JSON.stringify(hs));
  for (const hh of hs) {
    for (let cy = hh.y0 - 6; cy <= hh.y1 + 2; cy += 1) {
      let line = '';
      for (let cx = hh.x0 - 2; cx <= hh.x1 + 2; cx += 1) {
        const wx = T.ox + cx, wy = T.oy + cy;
        const iid = PW.get(world, wx, wy) & 63;
        const fl = PW.getFlags(world, wx, wy) & (PW.FLAG.HATCH || 0);
        line += fl ? 'H' : iid === 0 ? '.' : PW.mat.structural[iid] ? '#' : '+';
      }
      checks.push('INFO roof y' + (T.oy + cy) + ' ' + line);
    }
  }
}
checks.push('INFO poured ' + poured + ' at ' + fx + ',' + fy);
const loose = (k) => k === M.LOOSE_STONE || k === M.SAND;
const inside = () => { let n = 0; for (let y = T.body.top; y <= T.ground; y += 1) for (let x = T.body.left; x <= T.body.right; x += 1) if (loose(id(x, y)) && PW.getOwner(world, x, y) === T.id) n += 1; return n; };
const nearDoors = () => {
  let s = '';
  for (const d of T.doors || []) {
    let n = 0, prof = '';
    for (let i = 1; i <= 16; i += 1) { const x = d.x + d.side * i; let c = 0; for (let y = world.groundTop[x] - 1; y > world.groundTop[x] - sci(20); y -= 1) { if (loose(id(x, y))) c += 1; else break; } n += c; if (i <= 8) prof += c + ','; }
    s += ' door@' + d.x + ': ' + n + ' loose outside, pile ' + prof + ' gtAtLip ' + world.groundTop[d.x + d.side] + ' sill ' + d.bottom + ';';
  }
  return s;
};
const S = pwApp.structure && pwApp.structure.stats;
for (let t = 0; t < 6; t += 1) {
  pwApp.stepWorld(60 * 10);
  checks.push('INFO +' + ((t + 1) * 10) + 's inside=' + inside() + ' setOut=' + ((pwApp.sim.stats && pwApp.sim.stats.carriedOut) || '?') + nearDoors());
}
{
  const c = (world.clearing && world.clearing.get(T.id)) || T.clear;
  if (!c) checks.push('INFO no clear object');
  else {
    checks.push('INFO clear: phase ' + c.phase + ' found ' + (c.found ? c.found.length : '-') + ' queue ' + c.qn + ' box ' + c.x0 + ',' + c.y0 + ' ' + c.w + 'x' + c.h);
    const F = 0x3fffffff;
    const rows = [];
    for (let yy = 0; yy < c.h; yy += 1) {
      let fin = 0, inf = 0, grate = 0;
      for (let xx = 0; xx < c.w; xx += 1) { const d = c.dist[yy * c.w + xx]; if (d >= 0 && d < F) fin += 1; else if (d === F) inf += 1; if (c.grates[yy * c.w + xx]) grate += 1; }
      if (fin || inf || grate) rows.push((c.y0 + yy) + ':' + fin + '/' + inf + (grate ? '/g' + grate : ''));
    }
    checks.push('INFO dist rows (y:finite/unreached' + String.fromCharCode(47) + 'grates): ' + rows.join(' '));
    let heapDist = [];
    for (const i of (c.found || [])) { const x = i % world.width, y = (i / world.width) | 0; const k = (y - c.y0) * c.w + (x - c.x0); heapDist.push(c.dist[k] === F ? 'INF' : c.dist[k]); }
    {
  const F = 0x3fffffff;
  for (let y = 696; y <= 726; y += 1) {
    let line = '';
    for (let x = c.x0; x < c.x0 + c.w; x += 1) {
      const k = (y - c.y0) * c.w + (x - c.x0);
      const d = c.dist[k];
      if (c.heap[k]) line += '*';
      else if (c.grates[k]) line += 'G';
      else if (d >= 0 && d < F) line += 'o';
      else if (d === F) line += '.';
      else line += '#';
    }
    checks.push('INFO y' + y + ' ' + line);
  }
}
for (let y = 700; y <= 726; y += 1) {
  let line = '';
  for (let x = c.x0; x < c.x0 + c.w; x += 1) { const g = c.grates[(y - c.y0) * c.w + (x - c.x0)]; line += g ? String(g) : '.'; }
  checks.push('INFO k' + y + ' ' + line);
}
checks.push('INFO found dists: ' + heapDist.slice(0, 40).join(','));
  }
}
checks.push('PASS');
return { checks, shots: [] };
