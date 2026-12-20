// THE FORECOURT (PS's 12-19 finding on s7's base #91; behind PW.CLEAR_FORECOURT on by default): a building held in its own grid,
// wounded, has its crews take the loose rubble lying in the STREET grid over its footprint and forecourt (Li(24) either side) as
// heap credit; a heap beyond the forecourt stays; with the switch off the footprint's heap stays too. pixel-world.html?det=1&flags=BACK_GRID:1
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const M = PW.M;
const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
pwApp.stepWorld(60 * 20);
const held = world.backGrid && world.backGrid.held;
const b = (world.buildings || []).find((q) => q && q.canvas && q.body && q.ground && held && held.has(q.id) && !q.ruined && !q.underConstruction && !q.plate && (q.type === 'military' || q.type === 'population') && q.body.right - q.body.left > Li(60));
check(!!b, `a standing building held in its own grid (${b ? `#${b.id} ${b.type} ${b.body.left}..${b.body.right} ground ${b.ground}` : 'none'})`);
if (!b) return { checks };
const FC = Li(24);
// (rubble dropped in the world grid: a bed of it on the footprint and forecourt from the ground up, and a heap beyond)
const drop = (x0, x1, rows) => { let n = 0; for (let x = x0; x <= x1; x += 1) for (let y = b.ground - 1; y >= b.ground - rows; y -= 1) { if ((PW.get(world, x, y) & 63) === M.AIR && !PW.getOwner(world, x, y)) { PW.set(world, x, y, M.RUBBLE, { quiet: true }); n += 1; } } return n; };
// (counted over the span at ANY depth: a heap beyond the plate's deck slides down the land as it lies)
const count = (x0, x1) => { let n = 0; for (let x = x0; x <= x1; x += 1) for (let y = b.ground - 80; y <= b.ground + 120; y += 1) { const id = PW.get(world, x, y) & 63; if ((id === M.RUBBLE || id === M.DEBRIS) && !PW.getOwner(world, x, y)) n += 1; } return n; };
const ROWS = Li(16);
// (on OPEN ground, clear of every building's fence and forecourt - in a town a heap beyond this one's fence lies inside the next
// one's - what the crews leave to the blades)
const clearOf = (x0, x1) => !(world.buildings || []).some((q) => q && q.body && !q.plate && q.body.right + Li(130) >= x0 && q.body.left - Li(130) <= x1);
let farL = -1;
for (let d = Li(140); d < Li(3000) && farL < 0; d += Li(20)) for (const dir of [1, -1]) { const x0 = (dir > 0 ? b.body.right : b.body.left) + dir * d, x1 = x0 + Li(30); if (x0 > 40 && x1 < world.width - 40 && clearOf(Math.min(x0, x1), Math.max(x0, x1))) { farL = Math.min(x0, x1); break; } }
const farR = farL + Li(30);
info(`open ground for the far heap: ${farL >= 0 ? `${farL}..${farR}` : 'none within 1500 cells'}`);
// (the far heap laid on the land's own surface there)
const dropLand = (x0, x1, rows) => { let n = 0; for (let x = x0; x <= x1; x += 1) { const g0 = world.groundTop[x]; for (let y = g0 - 1; y >= g0 - rows; y -= 1) if ((PW.get(world, x, y) & 63) === M.AIR && !PW.getOwner(world, x, y)) { PW.set(world, x, y, M.RUBBLE, { quiet: true }); n += 1; } } return n; };
const onFoot = drop(b.body.left, b.body.right + FC, ROWS), far = farL >= 0 ? dropLand(farL, farR, ROWS) : 0;
info(`dropped ${onFoot} rubble cells over the footprint + forecourt, ${far} beyond it`);
// (the building WHOLE - no wound, no job: the forecourt sweep must call its crews out by itself)
const g = PW.gridOf ? PW.gridOf(world, b) : world.backGrid;
if (world.stock && world.stock[b.side]) world.stock[b.side].hm = Math.max(world.stock[b.side].hm || 0, 500);
const fc0 = (world.repair.stats.forecourt || 0) + (world.repair.stats.eaten || 0);
let t = 0;
for (; t < 120 && count(b.body.left, b.body.right + FC) > onFoot * 0.2; t += 1) step(1);
const left = count(b.body.left, b.body.right + FC), farLeft = farL >= 0 ? count(farL - Li(20), farR + Li(20)) : 0, took = (world.repair.stats.forecourt || 0) + (world.repair.stats.eaten || 0) - fc0;
check(onFoot > 50 && left <= onFoot * 0.2, `1. the crews clear the footprint and forecourt heap (${onFoot} -> ${left} rubble cells in ${t} s; ${took} taken as heap credit)`);
check(took > 0 && (world.repair.stats.forecourtCalls || 0) > 0, `the sweep called its crews out (calls ${world.repair.stats.forecourtCalls || 0}) and the heap's cells are taken as the crews' credit (+${took} eaten/forecourt)`);
if (farL >= 0) check(far > 20 && farLeft >= far * 0.7, `2. a heap on open ground stays for the blades (${far} -> ${farLeft} at ${farL}..${farR})`); else info('2. no open ground within reach for the far heap');
// 3. the switch off: a fresh bed on the footprint stays
PW.CLEAR_FORECOURT = false;
const again = drop(b.body.left, b.body.right + FC, ROWS);
step(40);
const stay = count(b.body.left, b.body.right + FC);
check(again > 50 && stay >= again * 0.7, `3. with PW.CLEAR_FORECOURT off the footprint's heap stays (${again} -> ${stay})`);
PW.CLEAR_FORECOURT = undefined;
return { checks };
