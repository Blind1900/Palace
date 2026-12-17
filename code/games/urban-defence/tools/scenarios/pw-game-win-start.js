// The user's 12-17 win rule (pixel-world.html?mode=game&start=test&side=left&det=1): a side is beaten
// when its STARTING capital falls - at once, while it still holds other capitals. Each side's bunker is
// set down by itself at the match's start (order 6); the right is given a second capital, then its
// starting one is razed by hand (pw-game-win's way: every cell of its buildings and its cores gone).
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, eng = world.capitalGrowth;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
step(1);
const first = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'right' && c.start);
check(!!first && m.sides.right.placed && m.phase === 'play', `the right's starting capital stands and the match is on (${first ? `at ${first.x}` : 'none'})`);
if (!first) return { checks };
// (a second right capital, well clear of the first, inside the right's third)
const [ra, rb] = G.thirdOf(world, 'right');
let second = null;
for (let k = 1; k <= 30 && !second; k += 1) {
  for (const s of [-1, 1]) {
    const x = first.x + s * k * Math.round(PW.sc(220));
    if (x < ra || x > rb || second) continue;
    const r = eng.drop(x, 'capital', m.sides.right.style, 'right', {});
    if (r && r.ok && r.city && r.city !== first) second = r.city;
  }
}
check(!!second, `a second right capital takes root (${second ? `at ${second.x}` : 'none'})`);
if (!second) return { checks };
step(5);
const ids = () => new Map(world.buildings.map((b) => [b.id, b]));
check(G.buildingsOf(second, ids()).some((b) => G.livingCore(b, world)), 'the second capital has a living core');
check(!m.over, 'with both standing the match goes on');
const raze = (b) => {
  const grids = PW.gridOf && PW.gridOf(world, b) !== world ? [PW.gridOf(world, b), world] : [world];
  for (const g of grids) {
    for (let y = b.body.top - 4; y <= b.ground + 60; y += 1) for (let x = b.body.left - 4; x <= b.body.right + 4; x += 1) {
      const id = PW.get(g, x, y) & PW.ID_MASK;
      if (id === PW.M.CORE || (PW.getOwner(g, x, y) === b.id && y < b.ground)) { PW.set(g, x, y, PW.M.AIR); PW.setOwner(g, x, y, 0); }
    }
    for (const c of b.cores || []) for (let dy = -16; dy <= 16; dy += 1) for (let dx = -16; dx <= 16; dx += 1) {
      if ((PW.get(g, c.x + dx, Math.round(c.y) + dy) & PW.ID_MASK) === PW.M.CORE) PW.set(g, c.x + dx, Math.round(c.y) + dy, PW.M.AIR);
    }
  }
  b.ruined = true;
};
for (const b of G.buildingsOf(first, ids())) raze(b);
step(2);
if (!first.fallen) info(`still alive: ${G.buildingsOf(first, ids()).filter((b) => G.livingCore(b, world)).map((b) => `${b.type}#${b.id}`).join(' ')}`);
check(first.fallen === true, 'every core of the starting capital destroyed: it falls');
check(!second.fallen && G.buildingsOf(second, ids()).some((b) => G.livingCore(b, world)), 'the right still holds its second capital');
check(m.over && m.winner === 'left', `the right is beaten at once - its first capital fallen: LEFT WINS (over ${m.over}, winner ${m.winner})`);
check(!!m.reason && /first capital/.test(m.reason), `the end says why ("${m.reason}")`);
check(m.log.some((l) => /has fallen/.test(l.text)), 'everyone is told the capital has fallen');
return { checks };
