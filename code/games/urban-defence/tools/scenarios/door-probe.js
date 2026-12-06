const { world } = pwApp;
const checks = [];
for (const y of [884, 886, 889, 892, 894, 896, 898]) checks.push(`INFO 9518,${y}: id=${PW.get(world, 9518, y) & 63} owner=${PW.getOwner(world, 9518, y)}`);
const near = (world.props && world.props.list ? world.props.list : world.propList || []).filter ? [] : [];
checks.push(`INFO props api: ${Object.keys(PW.props || {}).join(',')}`);
const b = world.buildings[11];
checks.push(`INFO b12 doors=${JSON.stringify(b && b.doors)} ground=${b && b.ground} oy=${b && b.oy}`);
checks.push('PASS');
return { checks };
