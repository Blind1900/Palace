const { world } = pwApp;
const checks = [];
const b16 = (world.buildings || []).find((b) => b && b.id === 16) || (world.buildings || [])[16];
for (const b of (world.buildings || [])) {
  if (!b || !b.body) continue;
  if (b.body.left <= 12087 && b.body.right >= 12060) checks.push(`INFO bld id=${b.id} type=${b.type} kind=${b.kind || ''} body=${b.body.left}..${b.body.right} ground=${b.ground} top=${b.body.top ?? '-'} owner?`);
}
const names = PW.mat && PW.mat.name;
for (const [px, py] of [[12063, 712], [12063, 722], [12074, 712], [12085, 722], [2274, 704]]) {
  const id = PW.get(world, px, py) & 63;
  checks.push(`INFO cell ${px},${py}: id=${id} owner=${PW.getOwner(world, px, py)} back=${PW.getLayer(world, 'back', px, py) ? 1 : 0} gt=${world.groundTop[px]}`);
}
checks.push('PASS');
return { checks };
