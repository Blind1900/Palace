// ECONOMY stage 4, the WGM half (the plan's §2.4; behind PW.CIVILIANS on by default): the records carry what PS's civilians need -
// HOME SLOTS on population buildings (6 a level) with the door to come to, WORK POSTS on plants and farms (2 + level/2), a CHIMNEY
// on a population roof; the windows are lit by who is home (PS's inside count); the census reads PS's counts when they exist.
// pixel-world.html?mode=game&start=test&side=left&det=1
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, eng = world.capitalGrowth;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
check(PW.CIVILIANS !== false, 'CIVILIANS is on by default');
const pre = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'left' && c.start);
if (!pre) G.placeStart(m, 'left', Math.round(world.width * 0.14));
world.stock.left.hm = 3000; world.stock.left.energy = 3000; world.stock.left.sm = 600; world.stock.left.water = 400;
step(2);
const cap = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'left' && c.start);
check(!!cap, 'the left starting capital stands');
if (!cap) return { checks };
// 1. a population building of the capital standing: home slots = 6 x level, each with a door, inside the body; a chimney on its roof
let tower = null;
for (let s = 0; s < 150 && !tower; s += 1) { step(1); tower = world.buildings.find((b) => b && b.canvas && b.type === 'population' && (b.faction ?? b.side) === 'left' && !b.underConstruction && !b.ruined && b.homes && b.homes.length); }
check(!!tower, `a population building of the left with home slots (${tower ? `#${tower.id} level ${tower.level}, ${tower.homes.length} slots` : 'none in 150 s'})`);
if (!tower) return { checks };
const inBody = (p) => p.x >= tower.body.left && p.x <= tower.body.right && p.y >= tower.body.top && p.y <= tower.ground;
check(tower.homes.length === 6 * Math.max(1, tower.level || 1), `1. home slots = 6 a level (${tower.homes.length} at level ${tower.level})`);
check(tower.homes.every((h) => inBody(h) && h.door && Number.isFinite(h.door.x) && h.taken === false), `every slot stands inside the body with a door to come to (door ${tower.homes[0].door.x},${tower.homes[0].door.y})`);
check(!!tower.chimney && tower.chimney.y === tower.body.top && tower.chimney.x >= tower.body.left && tower.chimney.x <= tower.body.right, `a chimney on its roof (${tower.chimney && `${tower.chimney.x},${tower.chimney.y}`})`);
// 2. a plant's and a farm's work posts
const plantB = world.buildings.find((b) => b && b.canvas && b.type === 'plant' && (b.faction ?? b.side) === 'left' && b.posts && b.posts.length);
const plantC = plantB && eng.cities.find((c) => c.kind === 'plant' && c.main && c.main.owner === plantB.id);
check(!!plantB && !!plantC && plantB.posts.length === 6 * Math.max(1, plantC.level) && plantB.posts.every((p) => p.door && p.y === plantB.ground - 1), `2. the plant's work posts, as many as a tower's homes a level (${plantB ? `${plantB.posts.length} at level ${plantC && plantC.level}` : 'no plant with posts'})`);
let farmB = null;
for (let s = 0; s < 120 && !farmB; s += 1) { step(1); farmB = world.buildings.find((b) => b && b.canvas && b.type === 'farm' && (b.faction ?? b.side) === 'left' && b.posts && b.posts.length); }
check(!!farmB && farmB.posts.length >= 2, `the farm's work posts (${farmB ? farmB.posts.length : 'no farm with posts in 120 s'})`);
// 3. the windows lit by who is home - PS's PW.civilians.inside stood in for here; the census from its counts
const hadCiv = PW.civilians;
let home = 0;
PW.civilians = { inside: (w, id) => ({ home: id === tower.id ? home : 0, work: 0 }), count: (w, side, form) => (form ? { total: side === 'left' ? 42 : 0, alive: side === 'left' ? 42 : 0, employed: side === 'left' ? 30 : 0, work: side === 'left' ? 17 : 0, home: 25, walking: 0 } : (side === 'left' ? 42 : 0)) };
const g = PW.gridOf ? PW.gridOf(world, tower) : world;
const glass = []; for (let y = tower.body.top; y < tower.ground; y += 1) for (let x = tower.body.left; x <= tower.body.right; x += 1) if ((PW.get(g, x, y) & 63) === PW.M.GLASS && PW.getOwner(g, x, y) === tower.id) glass.push([x, y]);
const paint = () => glass.map(([x, y]) => PW.getLayer ? PW.getLayer(g, 'paint', x, y) : 0);
tower.litAt = -1e9; home = 3; step(2.2);
const litPaint = paint();
tower.litAt = -1e9; home = 0; step(2.2);
const darkPaint = paint();
const changed = litPaint.filter((v, i) => v !== darkPaint[i]).length;
check(glass.length > 0 && changed >= glass.length * 0.5, `3. the windows are repainted by who is home (${changed} of ${glass.length} glass cells change between lit and dark)`);
check(tower.lit === false, `the record remembers its state (lit ${tower.lit})`);
step(2.2);
check(G.purse(m, 'left').pop === 42 && G.purse(m, 'left').workers === 30, `4. the census reads PS's counts: POP ${G.purse(m, 'left').pop} (42 alive), WORKERS ${G.purse(m, 'left').workers} (30 employed, fed)`);
PW.civilians = hadCiv;
return { checks };
