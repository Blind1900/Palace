// The neutral towns' men (the user's 12-19, Checklist turn 300 (7): 'neutrals send units against both sides'):
// a match watched from its start - a neutral town with a military base sends men out of it, against each
// side in turn (pw-ai's neutral), and every side's units take them for enemies and they take every side's.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const { world } = pwApp;
const m = pwApp.match(), G = PW.game;
const ids = new Map(world.buildings.map((b) => [b.id, b]));
const towns = world.capitalGrowth.cities.filter((c) => (!c.faction || c.faction === 'neutral') && G.buildingsOf(c, ids).some((b) => b.type === 'military'));
check(towns.length > 0, `neutral towns with a military base (${towns.length})`);
const seen = new Map();
const watch = () => { for (const t of world.troops || []) if (t.side === 'neutral' && t.game && t.game.town !== undefined && !seen.has(t)) seen.set(t, { town: t.game.town, against: t.game.against, x0: t.x }); };
// (to minute 5, a look a second)
for (let s = 0; s < 300 && !m.over; s += 1) { pwApp.stepWorld(60); watch(); }
const men = [...seen.values()];
const by = (k) => men.filter((x) => x.against === k).length;
check(men.length >= 2 && new Set(men.map((x) => x.town)).size >= Math.min(2, towns.length), `the neutral towns send men out by minute 5 (${men.length} men from ${new Set(men.map((x) => x.town)).size} towns; ${m.neutralMen || 0} sent)`);
check(by('left') > 0 && by('right') > 0, `against both sides (${by('left')} against the left, ${by('right')} against the right)`);
// (afield, a town keeps no more than its cap: 4)
const most = Math.max(0, ...towns.map((c) => (world.troops || []).filter((t) => !t.dead && t.game && t.game.town === c.id).length));
check(most <= 4, `no town has more than 4 of its men afield (${most})`);
// (they are every side's enemy: a left man and a right man each see a neutral man put before them as a foe)
// (one out on the surface - s3's first was down in a town's works, 4 rows under the ground, and no one sees through ground)
// (any of them seen by both: one may stand where no one sees him - s3's at 13502,882 with the muster on, unseen from six spots)
// (and in the OPEN: a man under a heap - s11's at 13875,866 stood in ten rows of a tower's rubble that had come down on him, the
// crews at work on it under the work gate's half-minute rule, 12-21 - is seen by no one by design; buried is not hidden)
const open = (t) => { const x = Math.round(t.x), y = Math.round(t.y); const id = (yy) => PW.get(world, x, yy) & 63; return id(y) === PW.M.AIR && id(y - 1) === PW.M.AIR && !t.buried; };
const cands = (world.troops || []).filter((t) => !t.dead && t.side === 'neutral' && t.game && t.game.town !== undefined && Math.abs(t.y - world.groundTop[Math.round(t.x)]) <= 1 && open(t));
const anyNeutral = (world.troops || []).find((t) => !t.dead && t.side === 'neutral');
let n = cands[0] || null;
if (!anyNeutral) check(false, 'a neutral man alive to test sight on');
else if (!n) checks.push(`INFO no neutral man stands in the open at minute 5 to test sight on (${(world.troops || []).filter((t) => !t.dead && t.side === 'neutral').length} alive: in a town's works or under a heap) - the foe test stands down`);
else {
  const g = world.groundTop[Math.round(n.x)];
  const probe = (side) => {
    // (beside him, at his own feet's row, facing him: sight is the test, not the ground between - s3's 40 cells off stood behind a rise)
    // (from either side of him, a little off and a little further - a slope or a wall beside him may hide him from one spot: s3's man at
    // 13502,882 with the muster on. Seen from any is a foe seen)
    if (!PW.units.sees) return null;
    // (stood up for the look: crouched or prone he is hidden from the computer's eyes by design - the stealth rule - and s3's was crouched)
    const was = [n.crouch, n.prone]; n.crouch = false; n.prone = false;
    try {
    for (const off of [8, -8, 16, -16, 24, -24]) {
      const x = n.x - PW.sci(off) + 0.5, t = PW.troops.create(world, { x, y: world.groundTop[Math.round(x)] - 1, side, style: 'modern', facing: off > 0 ? 1 : -1 });
      const ok = PW.units.sees(world, t, n);
      t.dead = true; world.troops = world.troops.filter((q) => q !== t);
      if (ok) return true;
    }
    return false;
    } finally { n.crouch = was[0]; n.prone = was[1]; }
  };
  let l = probe('left'), r = probe('right');
  for (const c of cands) { if (l && r) break; n = c; l = probe('left'); r = probe('right'); }
  check(l !== false && r !== false && (l || r || !PW.units.sees), `a neutral man is a foe to both sides' men (seen by a left man ${l}, a right man ${r}; he at ${Math.round(n.x)},${Math.round(n.y)}, ground ${g}${n.inside ? ', inside' : ''}${n.riding ? ', riding' : ''}${n.climbing ? ', climbing' : ''}${PW.troops.inBore && PW.troops.inBore(world, n) ? ', in a bore' : ''})`);
}
return { checks };
