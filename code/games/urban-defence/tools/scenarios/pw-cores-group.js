// One core as tough as the old group (the user's, 12-11/12-12; the one-core plan, PS's half): a core
// record carrying core.group = N - WGM's N(L), the old group's core count at its level - takes N times
// what opened one core. Run with --params=seed=N&det=1. Sealed vaulted cores of standing buildings, each
// given a group here (WGM's batch puts it on the record):
// 1. rounds down into a group-3 core's vault open it only after about three times the rounds a group-1
//    core takes (4: the 24% read at 6% a round);
// 2. a group-3 core opens to the third grenade at its grating, not the first or second; a shell (power
//    2.4) counts as three;
// 3. a core's own death blast (noBreach) opens no other vault in its reach; the same blast without it
//    does.
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
if (!PW.cores || !PW.cores.vaultAt || !PW.shots) { check(false, 'PW.cores and PW.shots are in'); return { checks }; }
pwApp.stepWorld(60 * 90);
const S = PW.shots, M = PW.M, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const sealed = [];
for (const b of world.buildings || []) {
  if (!b || !b.cores || !b.body || b.ruined || b.underConstruction) continue;
  const clear = (core) => [-1, 0, 1].every((d) => { const x = Math.floor(core.x + 0.5 + d * sc(4)); for (let y = core.vault.lid - sci(10); y < core.vault.lid; y += 1) if (!PW.mat.open[PW.get(world, x, y) & PW.ID_MASK]) return false; return true; });
  for (const core of b.cores) if (core.vault && !core.orb && !core.breach && !core.lost && !core.dead && !core.standing && clear(core)) sealed.push({ b, core });
}
if (sealed.length < 6) { check(false, `six sealed cores with room over their gratings (${sealed.length})`); return { checks }; }
const tick = (n) => { for (let t = 0; t < n; t += 1) pwApp.stepWorld(1); };
const down = (x, y) => { const s = S.fire(world, { kind: 'bullet', x, y, dx: 0, dy: 1 }); for (let t = 0; t < 120 && !s.done; t += 1) pwApp.stepWorld(1); return s; };
// (rounds down into it till it opens - the breach looked for every 30 ticks - at most `most`)
const roundsToOpen = ({ core }, most) => {
  let n = 0;
  for (; n < most && !core.breach; n += 1) { down(core.x + 0.5 + (n % 2 ? 1 : -1) * sc(4), core.vault.lid - sci(10)); tick(31); }
  return core.breach ? n : Infinity;
};
// (how much of a vault's foundation reads gone before a round is fired - pw-cores' rule: a blueprint
// cell in the vault box not standing as the building's own, of its material)
const lostOf = ({ b, core }) => {
  const v = core.vault, c = b.canvas;
  let total = 0, have = 0;
  for (let y = v.lid; y <= v.bottom; y += 1) for (let x = v.x0; x <= v.x1; x += 1) {
    const lx = x - b.ox, ly = y - b.oy;
    if (lx < 0 || ly < 0 || lx >= c.width || ly >= c.height) continue;
    const m = c.mat[ly * c.width + lx] & PW.ID_MASK;
    if (!m || m === M.CORE) continue;
    total += 1;
    if (PW.getOwner(world, x, y) === b.id && (PW.get(world, x, y) & PW.ID_MASK) === m) have += 1;
  }
  return total ? Math.round((1 - have / total) * 1000) / 10 : 0;
};
// 1.
const one = sealed[0], three = sealed[1];
three.core.group = 3;
const lost1 = lostOf(one), lost3 = lostOf(three);
const r1 = roundsToOpen(one, 10), r3 = roundsToOpen(three, 30);
check(r1 >= 3 && r1 <= 5 && r3 >= 3 * r1 - 2 && r3 <= 3 * r1 + 2,
  `1. a group-3 core's vault takes about three times the rounds of a group-1 core's to open: ${r1} rounds for group 1, ${r3} for group 3 (their foundations read ${lost1}% and ${lost3}% gone before the first round; ${PW.cores.BREACH * 100}% opens one)`);
// 2.
const g = sealed[2];
g.core.group = 3;
const nade = () => PW.explode(world, world.particles, { x: g.core.x + 0.5, y: g.core.vault.lid - 1, radius: sc(10), power: 0.8 });
nade(); const after1 = !!g.core.breach;
nade(); const after2 = !!g.core.breach;
nade(); const after3 = !!g.core.breach;
const h = sealed[3];
h.core.group = 3;
PW.explode(world, world.particles, { x: h.core.x + 0.5, y: h.core.vault.lid - 1, radius: sc(10), power: 2.4 });
const shell = !!h.core.breach;
check(!after1 && !after2 && after3 && shell,
  `2. a group-3 core opens to the third grenade at its grating (after the first ${after1}, second ${after2}, third ${after3}); a shell of power 2.4 counts as three (${shell})`);
// 3.
const a = sealed[4], c = sealed[5];
PW.explode(world, world.particles, { x: a.core.x + 0.5, y: a.core.vault.lid - 1, radius: sc(10), power: 1.3, noBreach: true });
const kept = !a.core.breach;
PW.explode(world, world.particles, { x: c.core.x + 0.5, y: c.core.vault.lid - 1, radius: sc(10), power: 1.3 });
const opened = !!c.core.breach;
check(kept && opened, `3. a core's death blast (noBreach) opens no vault in its reach (sealed still: ${kept}); the same blast without it does (${opened})`);
return { checks };
