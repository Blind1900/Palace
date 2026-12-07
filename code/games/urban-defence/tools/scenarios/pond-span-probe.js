const { world, layout } = pwApp;
const checks = [];
pwApp.setPaused(true);
const M = PW.M;
const wet = [];
for (let x = 600; x <= 1300; x += 1) {
  const g = world.groundTop[x];
  for (let y = Math.max(0, g - 4); y < g + 30; y += 1) {
    const id = PW.get(world, x, y) & 63;
    if (id === M.WATER) { wet.push(x); break; }
    if (PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]) break;
  }
}
const runs = [];
let i = 0;
while (i < wet.length) { const s = wet[i]; while (i + 1 < wet.length && wet[i + 1] === wet[i] + 1) i += 1; runs.push(s + '..' + wet[i]); i += 1; }
checks.push('INFO wet columns 600-1300: ' + (runs.join('; ') || 'none'));
const pond = ((layout && layout.lakes) || []).find((l) => l.pond && l.x < 7000);
checks.push('INFO left pond record: ' + JSON.stringify(pond).slice(0, 240));
checks.push('INFO site0: ' + JSON.stringify((layout.sites || [])[0]).slice(0, 200));
checks.push('PASS');
return { checks, shots: [] };
