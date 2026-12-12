// Three layers: the HACKER'S WAY (plan R2/Q2 kept) - the panel stays on the top storey, standAt
// finds its floor in the building's own grid, and the hacker RIDES the column to it: walks to the
// shaft door, boards when it is free, rides to the panel's storey and walks along it to the spot.
// Run with flags=BACK_GRID:1 (the suite passes them).
const checks = []; const { world } = pwApp;
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
for (let s = 0; s < 5 * 60; s += 1) pwApp.stepWorld(60);
const T = PW.troops, f = PW.ducts.of(world);
const b = (world.buildings || []).find((q) => q && !q.ruined && !q.underConstruction && q.type === 'population'
  && (q.panels || [])[0] && f && f.list.some((d) => d.owner === q.id && d.strength > 0.5));
check(!!b, `a finished tower with a panel and a live column stands (${(world.buildings || []).filter((q) => q && q.panels && q.panels[0]).length} panelled buildings)`);
if (!b) return { checks };
const panel = b.panels[0];
const spot = PW.game.standAt(world, panel, b);
const g = PW.gridOf(world, b);
const floorUnder = PW.mat.phase[PW.get(g, spot.x, spot.y + 1) & 63] >= PW.PHASE.POWDER || (PW.get(g, spot.x, spot.y + 1) & 63) === PW.M.PLATFORM;
check(Math.abs(spot.x - panel.x) <= PW.game.HACK_REACH !== false && floorUnder, `standAt finds a real floor spot by the panel in the building's grid (${spot.x},${spot.y}; floor under ${floorUnder})`);
const d = f.list.find((q) => q.owner === b.id);
const street = (d.emitterY ?? d.yBottom) - 1;
const t = T.create(world, { x: (d.x0 + d.x1 + 1) / 2 - 30, y: world.groundTop[Math.round((d.x0 + d.x1 + 1) / 2 - 30)], side: b.side === 'left' ? 'right' : 'left' });
world.troops.push(t);
T.rideTo(world, t, b.id, spot.y, spot.x);
let boarded = false, arrived = 0;
for (let s = 0; s < 60 * 60 && !arrived; s += 1) {
  pwApp.stepWorld(1);
  if (t.riding) boarded = true;
  if (!t.liftPlan && boarded && Math.abs(t.x - spot.x) <= 3 && Math.abs(t.y - spot.y) <= 3) arrived = s;
}
check(boarded, `the hacker boarded the column (riding seen ${boarded})`);
check(arrived > 0 && t.inside === b.id, `he rides to the panel's storey and walks to the spot (${arrived ? (arrived / 60).toFixed(1) + ' s' : 'never'}; at ${t.x.toFixed(0)},${t.y.toFixed(0)} vs ${spot.x},${spot.y}; inside ${t.inside})`);
check(Math.abs(t.x - panel.x) <= (PW.game.HACK_REACH || 7) && Math.abs(t.y - (panel.y - 1)) <= 3, `he stands within hack reach of the panel (|dx| ${Math.abs(t.x - panel.x).toFixed(0)})`);
return { checks };
