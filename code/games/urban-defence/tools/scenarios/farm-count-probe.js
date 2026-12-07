const { world, layout } = pwApp;
const checks = [];
pwApp.setPaused(true);
const sites = (layout && layout.sites) || [];
checks.push('INFO sites: ' + sites.map((s) => (s.kind || '?') + ' ' + Math.round((s.x0 + s.x1) / 2)).join('; '));
const byType = {};
for (const b of world.buildings || []) { if (b) byType[b.type] = (byType[b.type] || 0) + 1; }
checks.push('INFO buildings by type: ' + JSON.stringify(byType));
const cities = (world.cities || (world.capitals && world.capitals.cities) || []);
checks.push('INFO cities: ' + (cities.map ? cities.map((c) => c.kind + '@' + Math.round(c.x)).join('; ') : 'n/a'));
const farms = (world.buildings || []).filter((b) => b && b.type === 'farm');
checks.push('INFO farms: ' + farms.map((b) => '#' + b.id + ' ' + (b.side || b.faction) + '@' + Math.round((b.body.left + b.body.right) / 2) + ' variant ' + (b.variant || '?')).join('; '));
checks.push('INFO lot skips: ' + ((world._lotSkips || []).join(' | ') || 'none'));
checks.push('PASS');
return { checks, shots: [] };
