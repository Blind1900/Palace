// HANG_LIP (the Checklist's 12-24, board/TANK-HANG-LIP-PLAN-ps.md; PS; run with det=1): a tank whose lead wheel already hangs over a
// slot finds the slot's far lip by the trench rule's own test - TRENCH columns on at most, no more than a DROP below the wheel, over the
// slot's floor - and rolls over it on its lips. s7, minute 35 on 90bc22f3: 14 of the right's tanks pitched on neutral capital #109's ruin,
// each lead wheel 15 rows over the far lip of a slot 12 wide filled with debris (pressed down: no ground to it) to a floor 17-18 under
// that lip - read from the floor, 'too steep', all 14 held. Here: a plateau of rubble, a slot of debris, made ground beyond; the tank set
// with its lead wheel over the slot. And a ledge going on down - no far lip over the floor - still stops it. Flag off: held, as before.
const { world, layout } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const T = PW.tanks, DT = 1 / 60;
const sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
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
    for (let xx = x; xx <= x + len; xx += 1) for (let y = g; y <= tops[xx - x] + sci(3) || y <= g + sci(80); y += 1) PW.set(world, xx, y, M.FILL, { quiet: true });
    if (world.flora) { world.flora = world.flora.filter((r) => { const ax = r.anchorX ?? r.x; return ax < x - sci(3) || ax > x + len + sci(3); }); world.floraIndex = null; }
    return { x0: x, g };
  }
  return null;
}
const run = (secs) => pwApp.stepWorld(Math.round(secs / DT));
// (made ground at g; a plateau of rubble sci(30) over it - 15 rows at k2, the heap the tanks stood on - from `mid` back sci(120), with a
// ramp down to g behind; at `mid` a slot sci(24) wide - 12 at k2 - its floor sci(40) under g (20: the far wall 20 rows, over a STEP),
// filled with debris to the plateau's height or left open (`ledge`: no far lip - the ground beyond stays at the floor's depth). The
// tank set with its lead wheel sci(8) over the slot, driving east 20 s: past it, or where and why it stops)
function trial(label, { ledge = false, debris = true } = {}) {
  const len = sci(520), s = site(len);
  if (!s) { check(false, `${label}: a flat run to build on`); return null; }
  const mid = s.x0 + Math.round(len / 2), g = s.g, top = g - sci(30), floor = g + sci(40), w = sci(24);
  fill(mid - sci(120), top, mid - 1, g - 1, M.RUBBLE);
  for (let x = mid - sci(180); x < mid - sci(120); x += 1) { const h = Math.round(g - (x - (mid - sci(180))) * sci(30) / sci(60)); fill(x, h, x, g - 1, M.RUBBLE); }
  fill(mid, g, mid + w - 1, floor, M.AIR);
  if (ledge) fill(mid + w, g, s.x0 + len, floor, M.AIR);
  else if (debris) fill(mid, top + 2, mid + w - 1, floor, M.DEBRIS);
  if (ledge && debris) fill(mid, top + 2, s.x0 + len, floor, M.DEBRIS);
  const t = T.create(world, { x: mid - sci(40), side: 'right', style: 'modern', facing: 1 });
  if (!t) { check(false, `${label}: a tank`); return null; }
  t.x = mid + sci(8) - Math.max(...t.art.wheels); t.y = top - 1; T.settle(world, t, 0);   // (its lead wheel sci(8) over the slot)
  run(0.5);
  const why0 = T.ahead(world, t, 1), stop0 = t.stopAt ? t.stopAt.slice() : null;
  for (let k = 0; k < 20 && t.x < mid + w + sci(60); k += 1) { T.drive(t, 1); run(1); }
  const r = { past: t.x > mid + w + sci(30), x: Math.round(t.x), y: Math.round(t.y), slot: [mid, mid + w - 1], why: t.blocked || (t.stopAt && t.stopAt[2]) || '', why0, stop0, mid, g, top, floor };
  info(`${label}: set with lead wheel over ${mid + sci(8)} (plateau ${top}, slot ${mid}..${mid + w - 1} floor ${floor}, far ground ${ledge ? floor : g}); first look '${why0}'${stop0 ? ' at ' + stop0.join(',') : ''}; after 20 s at ${r.x},${r.y}${r.why ? ' ' + r.why : ''}`);
  return { r, t };
}
const drop = (t) => { const i = (world.tanks || []).indexOf(t); if (i >= 0) world.tanks.splice(i, 1); };
if (!T || !T.ahead) check(false, `PW.tanks.ahead (${!!(T && T.ahead)})`);
else {
  const on = trial('debris slot');
  if (on) {
    check(on.r.why0 === '' || on.r.why0 === undefined, `its lead wheel hanging over a debris-filled slot sci(24) wide, the far lip ${sci(30) + 0} rows under the plateau: its first look ahead is clear ('${on.r.why0}'${on.r.stop0 ? ' at ' + on.r.stop0.join(',') : ''})`);
    check(on.r.past, `it rolls over the slot on its lips and drives on (at ${on.r.x}, the slot ${on.r.slot.join('..')}${on.r.why ? ', stopped: ' + on.r.why : ''})`);
    await view('tank-hang-lip', on.r.slot[0], on.r.g - sci(20), 5);
    drop(on.t);
  }
  const ledge = trial('a ledge going on down', { ledge: true, debris: false });
  if (ledge) { check(!ledge.r.past || ledge.r.y > ledge.r.g + sci(20), `a ledge going on down ${sci(70)} rows - no far lip over the floor - is no slot: it never rolls across it on the plateau's height (at ${ledge.r.x},${ledge.r.y}${ledge.r.why ? ', ' + ledge.r.why : ''})`); drop(ledge.t); }
  PW.TANK_HANG_LIP = false;
  const off = trial('debris slot, flag off');
  // (flag off: the look reads the slot from its floor, 'too steep' at the far wall, as on s7. Here the blade's slump then works the
  // slot's loose debris and lets it on after ~9 s; on s7 the far wall's foot is #109's own ruined cells and the 14 stood 7 minutes -
  // the s7 reread is that half's proof)
  if (off) { check(/steep/.test(off.r.why0 || ''), `with PW.TANK_HANG_LIP off its first look reads the slot from its floor: '${off.r.why0}'${off.r.stop0 ? ' at ' + off.r.stop0.join(',') : ''}, as on s7`); drop(off.t); }
  PW.TANK_HANG_LIP = undefined;
}
pwApp.setPaused(false);
return { checks, shots };
