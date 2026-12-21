// LEVEL-UP SIZE STEPS (the user's 12-21, report 2: the size difference between levels should be dramatic; the ladder
// board/LEVELUP-SIZE-STEPS-PLAN-wgm.md, taken under the standing go). Every kind's canvas at level N is bigger than at
// N-1 in height or width (a visible jump), a level-7 tower still fits under a capital's sky, and the upgrade's price
// rises with the size. pixel-world.html?det=1
const checks = []; const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`); const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp; const T = PW.buildingTypes;
if (PW.SIZE_STEPS === false) { info('PW.SIZE_STEPS off: the old sizes'); return { checks }; }
const build = (kind, level) => { const o = { style: 'modern', level, facing: 1, seed: 7 }; return kind === 'military' ? T.military({ ...o, variant: 'watchtower' }) : T[kind](o); };
for (const kind of ['population', 'farm', 'plant', 'military', 'mine']) {
  if (!T[kind]) { check(false, `a builder for ${kind}`); continue; }
  let prev = null, steps = [], every = true, jump = 0;
  for (let L = 1; L <= 7; L += 1) {
    const c = build(kind, L); const area = c.width * c.ground;
    steps.push(`${c.width}x${c.ground}`);
    if (prev) { const grew = c.ground > prev.ground || c.width > prev.width; every = every && grew; jump = Math.max(jump, area / (prev.width * prev.ground)); }
    prev = c;
  }
  const first = build(kind, 1), top = build(kind, 7);
  check(every, `${kind}: every level bigger than the last (${steps.join(' ')})`);
  // (the two slender steel frames - the mast and the headframe - grow tall, not fat: 1.5x area is a clear jump for them)
  const bar = kind === 'military' || kind === 'mine' ? 1.5 : 1.8;
  check(top.width * top.ground >= first.width * first.ground * bar, `${kind}: level 7 reads as a clear jump over level 1 (area x${(top.width * top.ground / (first.width * first.ground)).toFixed(1)}, bar ${bar})`);
}
// the top tower under the sky: a capital's ground sits around 0.55 of the world's height on the three seeds
const tower = build('population', 7);
check(tower.height <= world.height * 0.45, `a level-7 tower fits under a capital's sky (canvas ${tower.height} rows of a ${world.height}-row world)`);
const G = PW.game;
if (G && G.upgradeCost) { const c = [1, 2, 3, 4, 5, 6, 7].map((L) => G.upgradeCost({ kind: 'capital', level: L })); check(c.every((v, i) => i === 0 || v > c[i - 1]) && c[6] >= c[0] * 4 && c[6] <= c[0] * 6, `the upgrade's price climbs with the footprint, about x5 at level 7 (capital ${c.join(' ')})`); }
return { checks };
