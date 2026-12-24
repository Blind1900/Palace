// HELICOPTERS H4 - ROCKETS AND FLARES (the user's 12-21, board/HELICOPTERS-PLAN-ps.md 4 and 5, approved with its recommendations; built
// on the user's yes of 12-24; PS; run with det=1): a helicopter in the air fires its rockets in pairs at an enemy tank in front of it in
// reach, and the tank is hurt; none at one behind it, none at a lone man it was not sent at; its pods empty, none; set down by a pad of
// its side's, its pods filled again; a guided missile coming for it - a salvo of flares, and of eight such missiles some, not all, are
// turned on a flare; with no flares left, none.
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
pwApp.setPaused(true);
const H = PW.helis, sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
const run = (secs, each) => { for (let k = 0; k < Math.round(secs * 60); k += 1) { pwApp.stepWorld(1); if (each) each(k); } };
if (!H || !H.ROCKETS) { check(false, `PW.helis with its rockets (H4): ${!!H} ${H && H.ROCKETS}`); return { checks }; }
// (a long flat run of open ground: its levellest stretch of sc(1400) in the world's left half)
const L = Math.round(sc(1400));
let X = 0, best = Infinity;
for (let x = sci(200); x + L < world.width / 2; x += sci(40)) {
  let lo = Infinity, hi = -Infinity; for (let xx = x; xx <= x + L; xx += sci(10)) { lo = Math.min(lo, world.groundTop[xx]); hi = Math.max(hi, world.groundTop[xx]); }
  if ((world.buildings || []).some((b) => b && b.body && x + L > b.body.left && x < b.body.right)) continue;
  if (hi - lo < best) { best = hi - lo; X = x; }
}
const gAt = (x) => world.groundTop[Math.round(x)];
info(`the run at ${X}..${X + L}, its ground within ${best} rows`);
const style = 'modern';
const tank = (x, side = 'right', facing = -1) => { const t = PW.tanks.create(world, { x: Math.round(x), side, style, facing }); if (t) { t.game = { side, kind: 'tank', order: { type: 'hold' } }; t.hp = 1e6; } return t; };
const drop = (list, u) => { const i = (world[list] || []).indexOf(u); if (i >= 0) world[list].splice(i, 1); };
const heli = (x, facing = 1) => { const h = H.create(world, { x, y: gAt(x) - sc(200), side: 'left', facing }); h.hp = 1e6; H.hover(h, x, gAt(x) - sc(200)); return h; };
// 1. a tank in front, in reach: pairs of rockets, the tank hurt
const hx = X + sc(150), h = heli(hx, 1);
run(1);
const t1 = tank(hx + sc(500));
const r0 = H.stats.rockets || 0, hp0 = t1 ? t1.hp : 0;
run(8);
const fired1 = (H.stats.rockets || 0) - r0;
check(t1 && fired1 >= 2 && fired1 % 2 === 0 && t1.hp < hp0, `an enemy tank ${Math.round(sc(500))} cells in front of it: ${fired1} rockets in pairs, the tank hurt ${Math.round(hp0 - (t1 ? t1.hp : 0))}`);
await view('heli-rockets', hx + sc(250), gAt(hx) - sc(120), 4);
if (t1) drop('tanks', t1);
// 2. one behind it: none
h.rockets = H.ROCKETS; run(3);
const t2 = tank(hx - sc(450));
const r2 = H.stats.rockets || 0; run(6);
check((H.stats.rockets || 0) === r2, `a tank behind it: no rockets (${(H.stats.rockets || 0) - r2})`);
if (t2) drop('tanks', t2);
// 3. a lone man in front, not its mark: no rockets (its door guns are for men)
const mx = Math.round(hx + sc(400)), man = PW.troops.create(world, { x: mx + 0.5, y: gAt(mx) - 1, side: 'right', style, facing: -1 });
if (man) { man.game = { side: 'right', kind: 'trooper', order: { type: 'hold' } }; man.hp = 1e6; }
const r3 = H.stats.rockets || 0; run(5);
check((H.stats.rockets || 0) === r3, `a lone enemy man in front of it, not its mark: no rockets (${(H.stats.rockets || 0) - r3})`);
if (man) { man.dead = true; drop('troops', man); }
// 4. pods empty: none; set down by a pad of its side's, filled again in REARM_SECS
h.rockets = 0;
const t4 = tank(hx + sc(500));
const r4 = H.stats.rockets || 0; run(5);
check((H.stats.rockets || 0) === r4, `its pods empty: no rockets (${(H.stats.rockets || 0) - r4})`);
if (t4) drop('tanks', t4);
(world.helipads || (world.helipads = [])).push({ x0: hx - sc(60), x1: hx + sc(60), y: gAt(hx), kind: 'base', side: 'left', live: true, test: true });
H.land(h, hx);
let landedAt = null; run(H.REARM_SECS + 25, (k) => { if (landedAt === null && h.onGround) landedAt = k; });
check(h.rockets === H.ROCKETS, `set down by a pad of its side's: its pods full again (${h.rockets} of ${H.ROCKETS}, landed after ${landedAt === null ? '-' : (landedAt / 60).toFixed(1)} s)`);
world.helipads = world.helipads.filter((p) => !p.test);
// 5. guided missiles coming for it: a salvo of flares each; of eight, some turned on a flare, not all
H.hover(h, hx, gAt(hx) - sc(260)); run(12);
let salvos0 = H.stats.flareSalvos || 0, flares0 = h.flares, decoyed = 0, hitOrNear = 0;
for (let n = 0; n < 8; n += 1) {
  const sx = hx + sc(1500), sy = gAt(hx) - sc(300);
  const s = PW.shots.fire(world, { kind: 'missile', x: sx, y: sy, dx: -1, dy: 0, side: 'right', target: h, aimDy: sc(30) });
  let turned = false;
  run(6, () => { if (s.target && s.target.flare) turned = true; });
  if (turned) decoyed += 1; else hitOrNear += 1;
  run(H.FLARE_WARN + 4);
}
const salvos = (H.stats.flareSalvos || 0) - salvos0;
check(salvos === Math.floor(flares0 / 6) && h.flares === flares0 % 6, `eight guided missiles at it: a salvo of 6 flares for each till its ${flares0} are spent - ${salvos} salvos, ${h.flares} left`);
check(decoyed >= 2 && decoyed <= 7, `some turned on a flare, not all: ${decoyed} of 8 (FLARE_DECOY ${H.FLARE_DECOY})`);
await view('heli-flares', hx, gAt(hx) - sc(260), 4);
// 6. no flares left: no salvo
h.flares = 0; const s6 = H.stats.flareSalvos || 0;
PW.shots.fire(world, { kind: 'missile', x: hx + sc(1500), y: gAt(hx) - sc(300), dx: -1, dy: 0, side: 'right', target: h, aimDy: sc(30) });
run(6);
check((H.stats.flareSalvos || 0) === s6, `no flares left: no salvo (${(H.stats.flareSalvos || 0) - s6})`);
drop('helis', h);
pwApp.setPaused(false);
return { checks, shots };
