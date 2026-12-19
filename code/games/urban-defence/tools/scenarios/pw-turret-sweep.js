// A turret turning to face the other way sweeps its gun round (the user's 12-19, Checklist turn 307: as a tank's
// turret turns, not a flat sprite's flip): a floor turret on open ground, turned round, its drawn gun's reach
// along the ground from its trunnion looked at each tick - it shortens, comes through near nothing (the barrel
// pointing at the eye) and grows again on the other side, never jumping from full one way to full the other.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const { world, layout } = pwApp;
const sci = PW.sci || ((n) => n);
pwApp.setPaused(true);
pwApp.stepWorld(60);
const D = PW.defence;
let x = -1;
for (const z of layout.wilds) for (let k = Math.ceil(z.x0) + sci(100); x < 0 && k < z.x1 - sci(100); k += sci(40)) { let flat = true; for (let d = -sci(30); d <= sci(30); d += 2) if (Math.abs(world.groundTop[k + d] - world.groundTop[k]) > 1) { flat = false; break; } if (flat) x = k; }
if (x < 0) check(false, 'open flat ground for a turret');
else {
  const g = world.groundTop[x];
  const u = D.create(world, { type: 'turret', x, y: g - 1, side: 'left', facing: 1, normal: [0, -1] });
  u.hold = true;
  const GUN = [PW.abgr(46, 48, 50), PW.abgr(30, 32, 34)];
  // (the drawn gun's reach along the ground from the trunnion: + the way it faced at first, - the other)
  const reach = () => {
    const r = u.ras; if (!r) return NaN;
    let lo = 0, hi = 0;
    for (let j = 0; j < r.h; j += 1) for (let i = 0; i < r.w; i += 1) if (GUN.includes(r.px[j * r.w + i])) { const d = r.x0 + i + 0.5 - u.pivot.x; lo = Math.min(lo, d); hi = Math.max(hi, d); }
    return Math.abs(hi) >= Math.abs(lo) ? hi : lo;
  };
  for (let k = 0; k < 5; k += 1) D.step(world, 1 / 60);
  const f0 = u.headF, r0 = reach();
  u.turnT = D.TURN_HEAD;
  const seen = [r0];
  for (let k = 0; k < Math.ceil(D.TURN_HEAD * 60) + 4; k += 1) { D.step(world, 1 / 60); seen.push(reach()); }
  const full = Math.abs(r0), sign = Math.sign(r0) || 1;
  let maxJump = 0; for (let k = 1; k < seen.length; k += 1) maxJump = Math.max(maxJump, Math.abs(seen[k] - seen[k - 1]));
  const minAbs = Math.min(...seen.map(Math.abs)), end = seen[seen.length - 1];
  check(u.headF === -f0 && Math.sign(end) === -sign && Math.abs(end) >= full * 0.8 && minAbs <= full * 0.35 && maxJump <= full * 0.5,
    `a turret turning round sweeps its gun through the turn: its drawn reach ${full.toFixed(0)} one way, ${seen.map((v) => v.toFixed(0)).filter((v, i) => i % 4 === 0).join(' ')} ... ${end.toFixed(0)} the other (shortest ${minAbs.toFixed(1)}, biggest step a tick ${maxJump.toFixed(1)}); facing ${f0} -> ${u.headF}`);
  pwApp.focus(x, g - sci(20), 7); for (let k = 0; k < 6; k += 1) await sleep(100);
  world.defence = (world.defence || []).filter((q) => q !== u);
}
pwApp.setPaused(false);
return { checks, shots: shots.length };
