// FIVE MOUNTAINS (the user's 12-19, Checklist turn 305: 'two more mountains on each side of the map, a total
// of 5; the space between each mountain roughly the same length; two wider lakes between the middle mountain
// and the two next to it'). On the world as made:
//  1. five mountains: the centre and two a side;
//  2. the gaps between neighbours, foot to foot, are the same length within 15%;
//  3. a wide lake lies in each gap beside the centre - water standing in it, broader than any other lake;
//  4. each neutral town stands in its side's outer gap, between its two mountains, clear of both;
//  5. the four side mountains are crossed over the top (turn 270): no road, cut or drift through them.
// pixel-world.html?mode=game&start=watch&det=1
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const L = pwApp.layout;
if (PW.FIVE_MOUNTAINS === false) return { checks: ['INFO PW.FIVE_MOUNTAINS off: does not apply'] };
const ms = [...L.mountains].sort((a, b) => a.x - b.x);
const centre = ms.find((m) => m.centre);
info(`mountains ${ms.map((m) => `${m.centre ? 'C' : ''}${Math.round(m.x)}±${Math.round(m.half)}`).join(' ')}; five ${JSON.stringify(L.five)}`);
check(ms.length === 5 && !!centre && ms.indexOf(centre) === 2, `1. five mountains, the centre in the middle (${ms.length})`);
// (feet: a side mountain's half; the centre's reach - its foothills - from the layout's own record)
const reach = (m) => (m.centre ? (L.five ? L.five.reach : m.half) : m.half);
const gaps = [];
for (let i = 0; i + 1 < ms.length; i += 1) gaps.push(Math.round((ms[i + 1].x - reach(ms[i + 1])) - (ms[i].x + reach(ms[i]))));
const lo = Math.min(...gaps), hi = Math.max(...gaps);
check(gaps.length === 4 && lo > 0 && hi <= lo * 1.15, `2. the gaps between neighbours, foot to foot, are even (${gaps.join(', ')}; spread ${lo > 0 ? Math.round((hi / lo - 1) * 100) : '-'}%)`);
const wet = (l) => { let n = 0; for (let x = Math.round(l.x - l.half); x <= Math.round(l.x + l.half); x += 4) if ((PW.get(world, x, world.groundTop[x]) & PW.ID_MASK) === PW.M.WATER) n += 1; return n * 4; };
const inGap = (i) => (L.lakes || []).filter((l) => l.x > ms[i].x + reach(ms[i]) && l.x < ms[i + 1].x - reach(ms[i + 1]));
const wide = [inGap(1), inGap(2)].map((ls) => ls.sort((a, b) => b.half - a.half)[0] || null);
const others = (L.lakes || []).filter((l) => !wide.includes(l));
const widest = Math.max(0, ...others.map((l) => l.half));
check(wide.every((l) => l && wet(l) > l.half && l.half > widest), `3. a wide lake in each gap beside the centre, water standing in it, broader than any other (${wide.map((l) => (l ? `${Math.round(l.x)}±${Math.round(l.half)} wet ${wet(l)}` : 'none')).join(' | ')}; the next broadest ${Math.round(widest)})`);
const towns = (L.sites || []).filter((s) => s.kind === 'neutral');
const townOk = towns.filter((s) => [[0, 1], [3, 4]].some(([a, b]) => s.x0 > ms[a].x + reach(ms[a]) && s.x1 < ms[b].x - reach(ms[b])));
check(towns.length === 2 && townOk.length === 2, `4. each neutral town stands in its side's outer gap, clear of both mountains (${towns.map((s) => `${Math.round(s.x0)}..${Math.round(s.x1)}`).join(', ')})`);
const sides = ms.filter((m) => !m.centre);
const roads = (world.roadTunnels || []).filter((t) => sides.some((m) => t.b >= m.x - m.half && t.a <= m.x + m.half));
check(sides.every((m) => m.over) && roads.length === 0, `5. the side mountains are crossed over the top - no road through any (${sides.filter((m) => m.over).length}/4 over, ${roads.length} roads)`);
return { checks };
