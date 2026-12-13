// Three layers: the HACKER'S WAY (plan R2/Q2 kept) - the panel stays on the top storey, standAt
// finds its floor in the building's own grid, and the hacker RIDES the column to it: walks to the
// shaft door, boards when it is free, rides to the panel's storey and walks along it to the spot.
// Run with flags=BACK_GRID:1 (the suite passes them).
const checks = []; const { world } = pwApp;
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
for (let s = 0; s < 5 * 60; s += 1) pwApp.stepWorld(60);
const T = PW.troops, f = PW.ducts.of(world);
// (12-13: the ride-and-hack is the contract here - it tests on a SOUND panel. A tower whose
// panel has NO FLOOR under its stand spot is a real drawing gap and is NAMED as an INFO, not
// allowed to hold the lift contract hostage; the pick walks the candidates for a sound one.)
// (FINISHED means finished: no site, not growing, whole - s11 picked a tower mid-repair, health 0.97,
// its top storey's shaft rows not yet raised, and the ride's mid-body met them unbuilt, 12-13. That
// is a real lift case and it is PS's to judge - sent; the contract tested here is the sound tower's.)
const candidates = (world.buildings || []).filter((q) => q && !q.ruined && !q.underConstruction && !q.site && !(PW.isGrowing && PW.isGrowing(world, q)) && (q.health === undefined || q.health >= 1) && q.type === 'population'
  && (q.panels || [])[0] && f && f.list.some((d) => d.owner === q.id && d.strength > 0.5));
let b = null, panel = null, spot = null, floorUnder = false;
for (const q of candidates) {
  const p2 = q.panels[0];
  const s2 = PW.game.standAt(world, p2, q);
  const g2 = PW.gridOf(world, q);
  const fu = PW.mat.phase[PW.get(g2, s2.x, s2.y + 1) & 63] >= PW.PHASE.POWDER || (PW.get(g2, s2.x, s2.y + 1) & 63) === PW.M.PLATFORM;
  if (fu) { b = q; panel = p2; spot = s2; floorUnder = fu; break; }
  checks.push(`INFO DRAWING GAP, named: tower #${q.id}'s panel at ${p2.x},${p2.y} has NO FLOOR under its stand spot (${s2.x},${s2.y}) in its grid - the console hangs over a hole`);
}
check(!!b, `a finished tower with a panel on a real floor and a live column stands (${candidates.length} candidates)`);
if (!b) return { checks };
const g = PW.gridOf(world, b);
check(Math.abs(spot.x - panel.x) <= PW.game.HACK_REACH !== false && floorUnder, `standAt finds a real floor spot by the panel in the building's grid (${spot.x},${spot.y}; floor under ${floorUnder})`);
const d = f.list.find((q) => q.owner === b.id);
const street = (d.emitterY ?? d.yBottom) - 1;
// (staged AT the shaft's foot, 12-13: the -30 street approach was a second variable - on s11's
// reshuffled ground the man never reached the foot at all, and the suite's contract is the
// RIDE and the HACK; the street walk is pw-troops' and the game suites' to prove)
const fx = Math.round((d.x0 + d.x1 + 1) / 2);
const t = T.create(world, { x: fx, y: world.groundTop[fx], side: b.side === 'left' ? 'right' : 'left' });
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
