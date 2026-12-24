// TANK_TRENCH (the Checklist's 12-23, board/TANK-JAM-TOWN2-PLAN-ps.md; PS; run with det=1): a NARROW hole in ANY ground - no wider than
// HOLE_W, its far side back at the near one's height - is bridged: the tank's tracks span it, it never noses down into it. s7, town 2:
// a slot 3 wide and 14 deep across the road over a neutral capital's platform, shallower than a STEP so the trench rule never took it,
// held all 24 of the right's tanks 107-842 s - the climb out on to the building's platform (STEP_BUILT) refused. A WIDE hole of the
// same depth is still ground: driven down into, its far wall on to a building's cells still refused. Flag off: loose stuff only.
const { world, layout } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const T = PW.tanks, DT = 1 / 60;
const K = (PW.SCALE && PW.SCALE.k) || 1, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const fill = (a, b, c, d, m) => { for (let y = b; y <= d; y += 1) for (let x = a; x <= c; x += 1) { PW.set(world, x, y, m, { quiet: true }); PW.setLayer(world, 'deco', x, y, 0); } };
const used = [];
function site(len) {
  for (const rough of [sc(60), sc(160), sc(400)])
  for (const zone of layout.wilds) for (let x = Math.ceil(zone.x0) + sci(60); x + len < zone.x1 - sci(60); x += sci(40)) {
    if (used.some(([a, b]) => x < b + sci(60) && x + len > a - sci(60))) continue;
    if ((world.buildings || []).some((bd) => bd.body && x < bd.body.right + sci(60) && x + len > bd.body.left - sci(60))) continue;
    const tops = Array.from({ length: len + 1 }, (_, d) => world.groundTop[x + d]);
    const g = Math.min(...tops);
    if (Math.max(...tops) - g > rough) continue;
    used.push([x, x + len]);
    fill(x, g - sci(170), x + len, g - 1, M.AIR);
    for (let xx = x; xx <= x + len; xx += 1) for (let y = g; y <= tops[xx - x] + sci(3) || y <= g + sci(40); y += 1) PW.set(world, xx, y, M.FILL, { quiet: true });   // (made ground well under the slot's floor: on s3 loose soil 3 rows down made the slot a LOOSE hole, bridged by the old rule)
    if (world.flora) { world.flora = world.flora.filter((r) => { const ax = r.anchorX ?? r.x; return ax < x - sci(3) || ax > x + len + sci(3); }); world.floraIndex = null; }
    return { x0: x, g };
  }
  return null;
}
const run = (secs) => pwApp.stepWorld(Math.round(secs / DT));
// (a standing building record of nobody's side to own the far lip's cells - its platform, as #83's on s7)
const owner = (world.buildings || []).findIndex((b) => b && !b.plate && b.body && !b.ruined) + 1;
// (a run of flat made ground, a slot of width w and depth sci(28) (14 at k2) at its middle, the far lip's top 4 rows owned by that building;
// a tank set short of it driving across: how far it gets in 20 s and why it stops)
function trial(w, label) {
  const len = sci(420), s = site(len);
  if (!s) { check(false, `${label}: a flat run to set the slot in`); return null; }
  const mid = s.x0 + Math.round(len / 2), deep = sci(28);
  fill(mid, s.g, mid + w - 1, s.g + deep - 1, M.AIR);
  for (let x = mid + w; x < mid + w + sci(40); x += 1) for (let y = s.g; y < s.g + 4; y += 1) PW.setOwner(world, x, y, owner);
  const t = T.create(world, { x: mid - sci(90), side: 'left', style: 'modern', facing: 1 });
  if (!t) { check(false, `${label}: a tank`); return null; }
  T.drive(t, 1);
  for (let k = 0; k < 20 && t.x < mid + w + sci(60); k += 1) { T.drive(t, 1); run(1); }
  const r = { past: t.x > mid + w + sci(20), x: Math.round(t.x), slot: [mid, mid + w - 1], why: t.blocked || (t.stopAt && t.stopAt[2]) || '' };
  { const i = (world.tanks || []).indexOf(t); if (i >= 0) world.tanks.splice(i, 1); }
  return r;
}
if (!T || !owner) check(false, `PW.tanks (${!!T}) and a building record to own the lip (${owner})`);
else {
  const nar = trial(sci(6), 'narrow');
  if (nar) check(nar.past, `a slot ${sci(6)} wide and ${sci(28)} deep in made ground, its far lip a building's cells: the tank's tracks span it and it drives on (at ${nar.x}, the slot ${nar.slot.join('..')}${nar.why ? ', stopped: ' + nar.why : ''})`);
  const wide = trial(sci(60), 'wide');
  if (wide) check(!wide.past && /steep/.test(wide.why), `a slot ${sci(60)} wide of the same depth is ground: driven down into, the climb on to the building's cells beyond refused '${wide.why}' (at ${wide.x}, the slot ${wide.slot.join('..')})`);
  PW.TANK_TRENCH = false;
  const off = trial(sci(6), 'narrow, flag off');
  check(off && !off.past, `with PW.TANK_TRENCH off the narrow slot holds it as before (at ${off && off.x}${off && off.why ? ', ' + off.why : ''})`);
  PW.TANK_TRENCH = undefined;
}
pwApp.setPaused(false);
return { checks, shots };
