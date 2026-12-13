// THE GROWTH ENGINE, guarantee 3 (the user's 12-13 priority; board/ITEM13-GROWTH-ENGINE-PLAN-wgm.md):
// NO CHURN. Towns grow for eight minutes - towers come of age, capitals level up - and
//   1. every lot that stands at the start and at the end stands where it stood (a placed lot never
//      moves: level-ups and ages regrow the building in place on its own plate);
//   2. a plate comes up only with its building gone (no re-seat take-ups);
//   3. the towns still grow: buildings came of age or levelled in the window (the engine is not a
//      freeze).
// Layers on (the runner passes BACK_GRID:1); PW.GROWTH is on with them.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
for (let s = 0; s < 60; s += 1) pwApp.stepWorld(60);
const CG = world.capitalGrowth;
const lotsOf = () => {
  const out = [];
  for (const c of CG.cities || []) {
    if (c.main && c.main.placed) out.push(c.main);
    for (const side of ['left', 'right']) for (const l of (c.rings && c.rings[side]) || []) if (l.placed) out.push(l);
  }
  return out;
};
const levels = (l) => `${l.level}|${l.mil ? 1 : 0}|${l.milBoth ? 1 : 0}|${l.variant || ''}`;
// (where a lot STANDS: its centre and the plate under it - the record's own, or its building's
// onPlate for a town the world was made with. A taller level's canvas may be a little wider round
// the same centre on the same plate: that is growth in place, not a move.)
const plateOf = (l) => l.plate || (world.buildings[l.owner - 1] && world.buildings[l.owner - 1].onPlate) || 0;
const start = new Map();
for (const l of lotsOf()) start.set(l, { x: Math.round(l.x), plate: plateOf(l), owner: l.owner, lv: levels(l) });
const platesBefore = new Set((world.buildings || []).filter((b) => b && b.plate && !b.takenUp).map((b) => b.id));
info(`growth engine ${PW.GROWTH ? 'ON' : 'OFF'}; ${start.size} lots standing at minute 1, ${platesBefore.size} live plates`);
for (let s = 0; s < 8 * 60; s += 1) pwApp.stepWorld(60);
let moved = 0, grew = 0, kept = 0;
const movedList = [];
for (const [l, a] of start) {
  if (!l.placed || l.owner !== a.owner) continue;   // (gone: died or demolished)
  kept += 1;
  if (Math.round(l.x) !== a.x || plateOf(l) !== a.plate) { moved += 1; if (movedList.length < 6) movedList.push(`#${l.owner} x${a.x}->${Math.round(l.x)} plate ${a.plate}->${plateOf(l)}`); }
  if (levels(l) !== a.lv) grew += 1;
}
// plates taken up in the window whose building still stands somewhere (a re-seat's take-up)
let churned = 0;
for (const id of platesBefore) {
  const p = world.buildings[id - 1];
  if (!p || !p.takenUp) continue;
  const standing = lotsOf().some((l) => start.has(l) && start.get(l).plate === id && l.placed && l.owner === start.get(l).owner);
  if (standing) churned += 1;
}
const allTaken = (world.buildings || []).filter((b) => b && b.plate && b.takenUp).length;
check(moved === 0, `a placed lot never moves (${moved} of ${kept} standing lots moved${movedList.length ? ': ' + movedList.join('; ') : ''})`);
check(churned === 0, `no plate comes up under a standing lot (${churned} re-seat take-ups; ${allTaken} plate records taken up all told)`);
check(grew > 0, `the towns still grow in the window (${grew} lots came of age or levelled in place)`);
return { checks };
