const { world, layout } = pwApp;
const checks = [];
const eng = world.capitalGrowth;
const sci = PW.sci || ((n) => n);
const secs = (s) => { for (let k = 0; k < s; k += 1) pwApp.stepWorld(60); };
const rel = layout.relief;
const Li = (n) => sci(n);
const footFrom = (x) => { let f = x; while (f < world.width - sci(80) && rel[f] > 0.15) f += sci(8); return f - x; };
let base = null; const tried = [];
for (const mt of eng.barriers.filter((q) => q.kind === 'mountain')) {
  for (let x = mt.x0 + sci(30); x <= mt.x1 - sci(30) && !base && tried.length < 60; x += sci(40)) {
    if (!(rel[x] > 0.3) || footFrom(x) > sci(1400) || footFrom(x) < sci(200)) continue;
    const r = eng.drop(x, 'military', 'modern', 'left');
    tried.push(x + ':' + (r && r.city ? r.city.setting : (r && r.note)));
    if (r && r.city && r.city.setting === 'mountain') base = r.city;
  }
  if (base) break;
}
checks.push('INFO mountains ' + eng.barriers.filter((q) => q.kind === 'mountain').map((m) => m.x0 + '..' + m.x1).join(','));
checks.push('INFO base ' + (base ? 'at ' + base.x + ' rel ' + rel[base.x].toFixed(2) : 'NONE; tried ' + tried.slice(0, 8).join('; ')));
if (base) {
  for (let s = 0; s < 240 && !(base.main && world.buildings[base.main.owner - 1] && !world.buildings[base.main.owner - 1].underConstruction); s += 1) secs(1);
  for (let s = 0; s < 120 && !base.shaft; s += 1) secs(1);
  const sh = base.shaft;
  if (!sh) { checks.push('INFO no shaft after wait'); } else {
    const dir = (base.faction === 'right' ? -1 : 1);
    let x = sh.x; while (x > sci(80) && x < world.width - sci(80) && rel[x] > 0.15) x += dir * sci(8);
    const row = world.groundTop[x] - 1;
    checks.push('INFO shaft x ' + sh.x + ' top ' + sh.top + ' bottom ' + sh.bottom + ' dir ' + dir + ' footX ' + x + ' footRow ' + row + ' row-top ' + (row - sh.top) + ' (need >=' + sci(60) + ') H-160 ' + (world.height - sci(160)) + ' exit ' + (sh.exit ? JSON.stringify(sh.exit).slice(0,120) : 'null'));
    // the other direction, for comparison
    let x2 = sh.x; while (x2 > sci(80) && x2 < world.width - sci(80) && rel[x2] > 0.15) x2 -= dir * sci(8);
    checks.push('INFO other-dir footX ' + x2 + ' footRow ' + (world.groundTop[x2] - 1) + ' row-top ' + (world.groundTop[x2] - 1 - sh.top));
  }
}
checks.push('PASS');
return { checks, shots: [] };
