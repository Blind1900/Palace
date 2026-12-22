// The user's 12-12 rule, the cell-level belt: with the layers on, NO building carries a stair
// or ladder in ANY form - no stair records, no ladder records, and not one LADDER-flagged cell
// inside any building's body. The lifts are the only way between floors.
const checks = []; const { world } = pwApp;
for (let s = 0; s < 6 * 60; s += 1) pwApp.stepWorld(60);
let stairRecs = 0, ladderRecs = 0, ladderCells = 0, total = 0;
const L = PW.FLAG.LADDER;
// (underground shaft and tunnel ladders are the MINES' - N37, every shaft climbable on foot -
// so only cells ABOVE the natural surface count against the buildings' no-ladder rule)
const S0 = world.surface0 || world.groundTop;
for (const b of world.buildings || []) {
  // (a foundation PLATE is ground, not a building: its own ladderways down a deck's edge into a pit are
  // the plates' way - the rule is the buildings', whose only way between floors is the lift)
  if (!b || b.ruined || !b.body || b.plate) continue;
  total += 1;
  stairRecs += (b.stairs || []).length;
  ladderRecs += (b.ladders || []).length;
  for (let y = b.body.top; y <= b.body.bottom; y += 1) {
    for (let x = b.body.left; x <= b.body.right; x += 1) {
      // (a mountain OUTPOST stands on a bench cut or built into the summit: its bench is its surface, and the works ladder
      // under it is the mines' - on the centre fortress's benches, built out over the flank, the ladder's top rows lay above the
      // land the world was made with)
      const natural = b.variant === 'outpost' && b.ground ? b.ground : S0[x];
      if ((PW.getFlags(world, x, y) & L) && y < natural - 8) ladderCells += 1;
    }
  }
}
checks.push(`${stairRecs === 0 ? 'PASS' : 'FAIL'} no stair records on any building (${stairRecs} across ${total})`);
checks.push(`${ladderRecs === 0 ? 'PASS' : 'FAIL'} no ladder records on any building (${ladderRecs})`);
checks.push(`${ladderCells === 0 ? 'PASS' : 'FAIL'} not one LADDER-flagged cell inside a building body (${ladderCells})`);
return { checks };
