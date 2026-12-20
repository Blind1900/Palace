// One core as tough as the old group (the user's, 12-11/12-12; the one-core plan, PS's half): a core
// record carrying core.group = N - WGM's N(L), the old group's core count at its level - takes N times
// what opened one core. Run with --params=seed=N&det=1. Sealed vaulted cores of standing buildings, each
// given a group here (WGM's batch puts it on the record):
// 1. rounds down into a group-3 core's vault open it only after about three times the rounds a group-1
//    core takes (4: the 24% read at 6% a round) - fired in the STREET, down on to the deck right over the
//    vault (the user's 12-14 ruling, B: a round on the deck over a sealed vault chips it);
// 2. a group-3 core opens to the third grenade at its grating, not the first or second; a shell (power
//    2.4) counts as three;
// 3. a core's own death blast (noBreach) opens no other vault in its reach; the same blast without it
//    does.
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
if (!PW.cores || !PW.cores.vaultAt || !PW.cores.vaultLoss || !PW.shots) { check(false, 'PW.cores and PW.shots are in'); return { checks }; }
pwApp.stepWorld(60 * 90);
const S = PW.shots, M = PW.M, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
// (how much of a vault's foundation reads gone before a round is fired, %: pw-cores' own rule, its tap's
// channel through the bed the building's works - WGM's vaultLoss)
const lostOf = ({ b, core }) => Math.round(PW.cores.vaultLoss(PW.gridOf ? PW.gridOf(world, b) : world, b, core) * 1000) / 10;
// (sealed cores, their foundations whole: one hurt already - a stray shell, debris - opens the sooner,
// as it should, and is no measure of the rule)
const sealed = [];
for (const b of world.buildings || []) {
  if (!b || !b.cores || !b.body || b.ruined || b.underConstruction) continue;
  // (THREE LAYERS: the vault lies in the building's grid, sunk under its floor, the street's plate in
  // front of it - the rounds are a man's in the street, down on to the deck over the vault (the user's
  // B): the street open over the deck there, the vault's lid a deck's depth under its top, no more)
  const clear = (core) => [-1, 0, 1].every((d) => { const x = Math.floor(core.x + 0.5 + d * sc(4)), top = world.groundTop[x]; if (!(top <= core.vault.lid && core.vault.lid - top <= sci(20))) return false; for (let y = top - sci(8); y < top; y += 1) if (!PW.mat.open[PW.get(world, x, y) & PW.ID_MASK]) return false; return true; });
  for (const core of b.cores) if (core.vault && !core.orb && !core.breach && !core.lost && !core.dead && !core.standing && clear(core) && lostOf({ b, core }) === 0) sealed.push({ b, core });
}
if (sealed.length < 6) { check(false, `six sealed cores, whole, with room over their gratings (${sealed.length})`); return { checks }; }
const tick = (n) => { for (let t = 0; t < n; t += 1) pwApp.stepWorld(1); };
// (fired in the street, from over the deck at x down on to it: PW.shots chips the sealed vault under it -
// the user's B; fired inside the building it went in through its floor, as before the ruling)
const down = (b, x) => { const s = S.fire(world, { kind: 'bullet', x, y: world.groundTop[Math.floor(x)] - sci(6), dx: 0, dy: 1 }); for (let t = 0; t < 120 && !s.done; t += 1) pwApp.stepWorld(1); return s; };
// (rounds down into it till it opens - the breach looked for every 30 ticks - at most `most`)
const roundsToOpen = ({ b, core }, most) => {
  let n = 0;
  for (; n < most && !core.breach; n += 1) { down(b, core.x + 0.5 + (n % 2 ? 1 : -1) * sc(4)); tick(31); }
  return core.breach ? n : Infinity;
};
// 1.
// (each core's group set here for the rule being looked at - with PW.ONE_CORE every core carries its
// level's own, WGM's N(L))
// (the group-3 core: the first of the rest whose deck the rounds can open at all - on the side-bunkers-off world s3 the second
// sealed core's deck took 30 rounds without its vault opening, its rounds going on down the hole they made; the rule is the
// three-times, not that deck)
const one = sealed[0];
one.core.group = 1;
const lost1 = lostOf(one), r1 = roundsToOpen(one, 10);
let three = null, lost3 = 0, r3 = Infinity, tried = 0;
for (const cand of sealed.slice(6).concat(sealed.slice(1, 2))) {
  if (tried >= 3) break;
  tried += 1; cand.core.group = 3; lost3 = lostOf(cand);
  r3 = roundsToOpen(cand, 30); three = cand;
  if (r3 !== Infinity) break;
}
check(r1 >= 3 && r1 <= 5 && r3 >= 3 * r1 - 2 && r3 <= 3 * r1 + 2,
  `1. a group-3 core's vault takes about three times the rounds of a group-1 core's to open: ${r1} rounds for group 1, ${r3} for group 3 (their foundations read ${lost1}% and ${lost3}% gone before the first round; ${tried} group-3 core${tried > 1 ? 's' : ''} tried; ${PW.cores.BREACH * 100}% opens one)`);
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
// (cores of a group of one: one blast of a shell's power is an opening, and opens - see 2 for a group's)
a.core.group = 1; c.core.group = 1;
PW.explode(world, world.particles, { x: a.core.x + 0.5, y: a.core.vault.lid - 1, radius: sc(10), power: 1.3, noBreach: true });
const kept = !a.core.breach;
PW.explode(world, world.particles, { x: c.core.x + 0.5, y: c.core.vault.lid - 1, radius: sc(10), power: 1.3 });
const opened = !!c.core.breach;
check(kept && opened, `3. a core's death blast (noBreach) opens no vault in its reach (sealed still: ${kept}); the same blast without it does (${opened})`);
return { checks };
