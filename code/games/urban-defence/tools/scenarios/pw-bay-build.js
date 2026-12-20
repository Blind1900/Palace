// THE BAY BUILD, SEEN, AND THE PEOPLE WHO JOIN (the user's 12-19 economy plan, stage 6 - PS's §5.5; run with
// mode=game&start=versus&side=left&det=1&towns=1&flags=OFFERS:0): a tank ordered into a bay rises in it - its build line climbing
// with its progress, the welders' sparks off it while its ENERGY comes in, none while it stands for want of it - and rolls out done;
// and a civilian with no post to be had walks to a base of its side and goes in, one of its troops.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, BB = PW.bayBuild, C = PW.civilians;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
if (!BB || !G.bayOf) { check(false, `PW.bayBuild (${!!BB}) and the bays (${!!(G && G.bayOf)})`); return { checks }; }
step(2);
const S = world.stock.left;
S.hm = 3000; S.sm = 600; S.energy = 300; S.water = 400;
const tanks = () => (world.tanks || []).filter((u) => !u.dead && u.side === 'left').length;
// 1. a tank ordered: it rises in its bay, the sparks flying off its build line
const t0 = tanks(), r = G.deploy(m, 'left', 'tank');
const base = r.ok && r.queued ? world.buildings[r.bay - 1] : null, bay = base && base.bay;
check(!!bay, `a tank is ordered into a bay (${r.ok ? `base #${r.bay}` : r.note})`);
if (!bay) return { checks, shots };
const sp0 = BB.stats.sparks;
step(1);
let p0 = bay.building ? bay.building.progress : 0;
for (let t = 0; t < 30 && bay.building && bay.building.progress < 0.5; t += 1) step(1);
const w = bay.building;
{ const mid = (bay.x0 + bay.x1) / 2; pwApp.focus(mid, bay.floor - 20, 7); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot('bay-hull-rising')); }
check(!!w && w.progress >= 0.5 && w.progress > p0 && BB.stats.sparks - sp0 >= 20, `it rises in the bay as its ENERGY comes in: progress ${p0.toFixed(2)} -> ${w ? w.progress.toFixed(2) : 'done'}, ${BB.stats.sparks - sp0} sparks off its build line (hull ${BB.lengthIn(bay, 'tank').toFixed(0)} cells long in a bay ${bay.x1 - bay.x0} wide)`);
// 2. starved of ENERGY it stands: no sparks, no rise
if (w) {
  const e = S.energy; S.energy = 0;
  step(1);
  const sp1 = BB.stats.sparks, p1 = w.progress;
  step(3);
  const stood = w.stalled && w.progress === p1 && BB.stats.sparks === sp1;
  S.energy = e;
  check(stood, `starved of ENERGY it stands - no rise (${p1.toFixed(2)} -> ${w.progress.toFixed(2)}), no sparks (${BB.stats.sparks - sp1}), stalled ${w.stalled}`);
}
// 3. done, it rolls out
let t = 0;
for (; t < 40 && tanks() === t0; t += 1) step(1);
check(tanks() === t0 + 1 && !bay.building, `done, it rolls out (${t} s on; ${tanks() - t0} tank out, the bay ${bay.building ? 'still building' : 'empty'})`);
// 4. a civilian with no post to be had walks to a base of its side and goes in: one of its troops
if (!C) check(false, 'PW.civilians to join the bases');
else {
  const e0 = C.stats.enlisted, n0 = G.bases(m, 'left').reduce((n, b) => n + ((b.troops && b.troops.n) || 0), 0);
  let k = 0;
  for (; k < 240 && C.stats.enlisted === e0; k += 1) step(1);
  const n1 = G.bases(m, 'left').reduce((n, b) => n + ((b.troops && b.troops.n) || 0), 0) + G.bases(m, 'right').reduce((n, b) => n + ((b.troops && b.troops.n) || 0), 0) - n0;
  const st = C.stats('left', world), sr = C.stats('right', world);
  check(C.stats.enlisted > e0 && n1 >= 1, `a civilian with no post walks to a base and goes in, one of its troops (${C.stats.enlisted - e0} joined in ${k} s; troops in the bases +${n1}; left ${st.alive} alive, ${st.enlisted} joined - right ${sr.alive}, ${sr.enlisted})`);
}
return { checks, shots };
