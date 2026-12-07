const { world, layout } = pwApp;
const checks = [];
pwApp.setPaused(true);
let prof = '';
for (let x = 4950; x <= 5300; x += 25) {
  const g = world.groundTop[x];
  const id = PW.get(world, x, g) & 63;
  prof += x + ':' + g + '/' + id + ' ';
}
checks.push('INFO profile x:groundTop/surfaceId = ' + prof);
checks.push('INFO M.ROAD=' + PW.M.ROAD + ' ASPHALT=' + PW.M.ASPHALT + ' GRASS=' + PW.M.GRASS + ' SAND=' + PW.M.SAND + ' STONE=' + PW.M.STONE + ' SOIL=' + PW.M.SOIL);
const owners = new Set();
for (let x = 5050; x <= 5200; x += 5) { const o = PW.getOwner(world, x, world.groundTop[x]); if (o) owners.add(o); }
checks.push('INFO surface owners near: ' + [...owners].join(','));
checks.push('PASS');
return { checks, shots: [] };
