// The user's 12-18 ruling on where the factions stand at generation: neutral ground only in the
// CENTRE, and a side only at its own END of the map - no side's base on the centre mountain, whose
// bases (order 4f) are neutral. Asserted on the world as made, before anyone plays: every left/right
// building stands in its side's end zone (PW.endZone), none on the centre mountain; every neutral
// building lies between the two end zones; the centre mountain's outposts are all neutral.
const checks = [];
const { world } = pwApp;
const L = world.layout;
if (!L || !L.sites) {
  checks.push('INFO no site layout on this world: the zones do not apply');
  return { checks };
}
const W = world.width;
const K = (PW.SCALE && PW.SCALE.k) || 1;
const Li = (n) => Math.max(1, Math.round(n / K));
// (the rule's own statement, not read from the code under test: a side's end zone runs from its map
// edge to Li(200) short of the first neutral town on its way in; with no neutral town, its outer third)
const endZone = (side) => {
  const ns = L.sites.filter((s) => s.side === 'neutral');
  if (!ns.length) return side === 'left' ? [0, Math.round(W / 3)] : [Math.round(W * 2 / 3), W];
  return side === 'left' ? [0, Math.min(...ns.map((s) => s.x0)) - Li(200)] : [Math.max(...ns.map((s) => s.x1)) + Li(200), W];
};
const zl = endZone('left'), zr = endZone('right');
checks.push(`INFO end zones: left 0..${zl[1]}, right ${zr[0]}..${W}`);
const owner = (b) => b.faction ?? b.side;
const bs = (world.buildings || []).filter((b) => b && b.body && !b.dismantled);
const centreOf = (b) => (b.body.left + b.body.right) / 2;
const stray = bs.filter((b) => {
  const o = owner(b), c = centreOf(b);
  return (o === 'left' && c > zl[1]) || (o === 'right' && c < zr[0]);
});
checks.push(stray.length
  ? `FAIL ${stray.length} side building(s) outside their end zone: ` + stray.slice(0, 8).map((b) => `#${b.id} ${owner(b)} ${b.type}/${b.variant || ''} @${Math.round(centreOf(b))}`).join(', ')
  : `PASS every side building (${bs.filter((b) => owner(b) === 'left' || owner(b) === 'right').length}) stands in its own end zone`);
const neutralOut = bs.filter((b) => owner(b) === 'neutral' && (centreOf(b) <= zl[1] || centreOf(b) >= zr[0]));
checks.push(neutralOut.length
  ? `FAIL ${neutralOut.length} neutral building(s) in a side's end zone: ` + neutralOut.slice(0, 8).map((b) => `#${b.id} @${Math.round(centreOf(b))}`).join(', ')
  : `PASS every neutral building (${bs.filter((b) => owner(b) === 'neutral').length}) lies in the centre`);
const MM = L.mountains ? L.mountains.find((m) => m.centre) : null;
if (MM) {
  const on = bs.filter((b) => (owner(b) === 'left' || owner(b) === 'right') && b.body.right >= MM.x - MM.half && b.body.left <= MM.x + MM.half);
  checks.push(on.length ? `FAIL ${on.length} side building(s) on the centre mountain` : 'PASS no side building on the centre mountain');
  const posts = (world.outposts || []).filter((p) => p.centre);
  if (L.labyrinth && L.labyrinth.galleries && L.labyrinth.galleries.some((g) => g.top)) {
    checks.push(posts.length ? `PASS ${posts.length} bases on the centre mountain` : 'FAIL no base on the centre mountain (the top level stands)');
  } else checks.push(`INFO no labyrinth top level: ${posts.length} centre bases`);
  const sided = posts.filter((p) => p.side !== 'neutral' || !p.building.neutral);
  checks.push(sided.length ? `FAIL ${sided.length} centre base(s) not neutral: ` + sided.map((p) => `${p.side}@${p.summit}`).join(', ') : 'PASS the centre bases are neutral');
  const unlinked = posts.filter((p) => !p.maze);
  if (posts.length) checks.push(unlinked.length ? `FAIL ${unlinked.length} centre base(s) with no lift into the labyrinth` : 'PASS every centre base has its lift into the labyrinth');
}
return { checks };
