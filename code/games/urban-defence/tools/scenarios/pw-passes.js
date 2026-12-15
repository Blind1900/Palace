// The passes (PS's ask, 12-15): every high mountain off the centre - open ground over its crest line,
// no man's way (N124) - has a troops-only drift through it under that line, a daylight mouth on each
// flank; a man's plan from outside one mouth to outside the other reaches, both ways.
// --page=pixel-world.html --params=mode=game&start=versus&side=left&det=1&towns=1&seed=N
const { world } = pwApp;
const out = [];
pwApp.stepWorld(120);
const L = world.layout;
if (!L || !L.mountains || !Number.isFinite(L.baseY)) return { checks: ['FAIL no layout mountains'] };
const k = (PW.SCALE && PW.SCALE.k) || 1;
const passes = L.passes || [];
const reach = (fx, tx) => {
  let top = world.groundTop[fx];
  for (let x = fx - 3; x <= fx + 3; x += 1) top = Math.min(top, world.groundTop[x]);
  const t = PW.troops.create(world, { x: fx + 0.5, y: top - 1, side: 'left', style: 'modern', facing: Math.sign(tx - fx) });
  const plan = PW.troops.goTo(world, t, tx, world.groundTop[tx] - 1);
  t.dead = true; const i = world.troops.indexOf(t); if (i >= 0) world.troops.splice(i, 1);
  return !!(plan && plan.reached);
};
let high = 0, missing = 0, under = 0, through = 0;
for (const m of L.mountains) {
  if (m.centre) continue;
  const crest = L.baseY - 0.55 * m.height;
  const p = passes.find((q) => Number.isFinite(q.a) && q.a < m.x + m.half && q.b > m.x - m.half && q.floor >= crest);
  const rec = passes.find((q) => q.x === Math.round(m.x));
  if (!p && !(rec && rec.tried && rec.tried.length)) continue;   // (no crest over the line at gen: walked over)
  high += 1;
  if (!p) { missing += 1; out.push(`m ${Math.round(m.x)} crest ${Math.round(crest)}: NO PASS (${rec.tried.join('; ')})`); continue; }
  if (p.floor > crest) under += 1;
  const fa = Math.round(p.a - 120 / k), fb = Math.round(p.b + 120 / k);
  const we = reach(fa, fb), ew = reach(fb, fa);
  if (we && ew) through += 1;
  out.push(`m ${Math.round(m.x)} crest ${Math.round(crest)}: pass ${p.a}..${p.b} floor ${p.floor}; W->E ${we ? 'reached' : 'NOT'}, E->W ${ew ? 'reached' : 'NOT'}`);
}
return {
  checks: [
    `${high > 0 ? 'PASS' : 'FAIL'} the world has high mountains off the centre to pass (${high})`,
    `${missing === 0 ? 'PASS' : 'FAIL'} every one has a pass (${high - missing}/${high})`,
    `${under === high - missing ? 'PASS' : 'FAIL'} every pass's floor lies under its crest line (${under}/${high - missing})`,
    `${through === high - missing ? 'PASS' : 'FAIL'} a man's plan crosses every pass both ways (${through}/${high - missing})`,
    ...out.map((t) => `INFO ${t}`),
  ],
};
