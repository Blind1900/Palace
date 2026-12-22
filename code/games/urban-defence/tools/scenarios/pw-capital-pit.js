// NO CAPITAL IN A BLASTED PIT (W2 of the passages plan, approved 12-22): a capital other than a side's starting one is not planted
// where the war has dug the land out - the ground over its site lying, by its median column, more than two storeys under the line
// the world was made with (s7's forward-capital site at x 3,948 changed hands nine times in 45 minutes, each fall deepening the pit
// its men could not climb out of - PS's passage trace). On an open spot a capital seed would take:
//   1. the land as made: pitAt false, the seed takes;
//   2. a pit dug there two and a half storeys deep: pitAt true, a capital refused with the reason, over the ruins too (a takeover's
//      overRuins drop), while a military seed is not refused for it;
//   3. a pit one storey deep (a crater, a cellar): not a pit by the rule, the seed takes;
//   4. a starting capital is never refused for it;
//   5. PW.PIT_RULE = false: the rule off.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const { world } = pwApp;
const CG = world.capitalGrowth, M = PW.M, W = world.width;
const sci = PW.sci;
pwApp.stepWorld(60);
if (!CG || !CG.pitAt || !world.terrainTop) return { checks: [`FAIL the growth engine's pitAt and the world's made ground line are in (${!!(CG && CG.pitAt)}, ${!!world.terrainTop})`] };
// an open spot: a capital seed takes, with nothing standing within a wide berth
let X = -1;
for (let x = sci(1200); x < W - sci(1200) && X < 0; x += sci(40)) {
  const r = CG.canDrop(x, 'capital', 'modern', 'left');
  if (!r.ok || r.waiting) continue;
  let clear = true;
  for (let d = -sci(200); d <= sci(200) && clear; d += 1) if (PW.getOwner(world, x + d, world.groundTop[x + d])) clear = false;
  if (clear) X = x;
}
if (X < 0) return { checks: ['FAIL an open spot where a capital seed takes'] };
const before = CG.canDrop(X, 'capital', 'modern', 'left');
check(!CG.pitAt(X) && before.ok, `1. the land as made at x ${X}: not a pit, a capital seed takes (${before.ok} ${before.note || ''})`);
// dig: every cell from the ground line down to `depth` under the made line, over the site and a margin
const dig = (depth) => {
  for (let x = X - sci(160); x <= X + sci(160); x += 1) {
    const to = world.terrainTop[x] + depth;
    for (let y = world.groundTop[x]; y <= to; y += 1) { PW.set(world, x, y, M.AIR); PW.setOwner(world, x, y, 0); }
  }
};
const deep = sci(76), storey = sci(38);
dig(Math.round(storey * 2.5));
const pit = CG.canDrop(X, 'capital', 'modern', 'left'), ruins = CG.canDrop(X, 'capital', 'modern', 'left', { overRuins: true, takeover: true });
const mil = CG.canDrop(X, 'military', 'modern', 'left');
check(CG.pitAt(X) && !pit.ok && /pit/.test(pit.note || '') && !ruins.ok && /pit/.test(ruins.note || ''),
  `2. a pit dug ${Math.round(storey * 2.5)} rows deep (the rule: over ${deep}): pitAt ${CG.pitAt(X)}; a capital refused (${pit.note}), over the ruins too (${ruins.note})`);
check(!/pit/.test(mil.note || ''), `   a military seed is not refused for the pit (${mil.ok} ${mil.note || ''})`);
const start = CG.canDrop(X, 'capital', 'modern', 'left', { start: true });
check(!/pit/.test(start.note || ''), `4. a starting capital is not refused for it (${start.ok} ${start.note || ''})`);
const was = PW.PIT_RULE;
PW.PIT_RULE = false;
const off = CG.canDrop(X, 'capital', 'modern', 'left');
PW.PIT_RULE = was;
check(!/pit/.test(off.note || ''), `5. PW.PIT_RULE off: the capital is not refused for the pit (${off.ok} ${off.note || ''})`);
// fill it back to one storey under the made line: a crater, not a pit
for (let x = X - sci(160); x <= X + sci(160); x += 1) for (let y = world.terrainTop[x] + storey; y < world.height - 2 && (PW.get(world, x, y) & 63) === M.AIR; y += 1) PW.set(world, x, y, M.SOIL);
const shallow = CG.canDrop(X, 'capital', 'modern', 'left');
check(!CG.pitAt(X) && !/pit/.test(shallow.note || ''), `3. filled back to ${storey} rows under the made line (one storey): not a pit (${shallow.ok} ${shallow.note || ''})`);
return { checks };
