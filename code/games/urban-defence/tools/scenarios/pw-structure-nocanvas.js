// A BUILDING WITH NO CANVAS (PS's fix 12-25, the Checklist's word; run with det=1): a tee junction of the roots' and pipes' - FLOW_TEES -
// is a building record with canvas null and no body of cells. With FLOW_TEES on, pw-structure's areaOf read its canvas.width and threw:
// the test-fix batch's s7/s3/s11 pages stopped, confirmed with flags=FLOW_TEES:0. Now:
//   1. a junction-like record set among the buildings and told to the structure (notify), the world stepped 5 s: nothing throws, the
//      record is skipped (stats.noCanvas counted), and the structure still analyses the real buildings round it;
//   2. as WGM's pw-pipes lays one: { type: 'junction', junction: true, canvas: null, cores: [] }, with a body and without.
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const S = world.structure;
if (!S || !S.stats) { check(false, `world.structure with its stats (${!!S})`); return { checks }; }
pwApp.setPaused(true);
const run = (secs) => { for (let k = 0; k < Math.round(secs * 60); k += 1) pwApp.stepWorld(1); };
const real = (world.buildings || []).find((b) => b && b.canvas && b.body && !b.ruined);
const x = real ? real.body.left : Math.round(world.width / 2);
const add = (rec) => { const id = world.buildings.length + 1; rec.id = id; world.buildings[id - 1] = rec; return rec; };
const withBody = add({ type: 'junction', junction: true, side: 'left', faction: 'left', level: 1, cores: [], canvas: null, plate: false, nodeX: x, body: { left: x, right: x + 2, top: world.groundTop[x] - 4, bottom: world.groundTop[x] }, ground: world.groundTop[x], oy: world.groundTop[x] - 4, health: 0.5 });
const noBody = add({ type: 'junction', junction: true, side: 'right', faction: 'right', level: 1, cores: [], canvas: null, plate: false, nodeX: x + 40 });
const n0 = S.stats.noCanvas || 0, a0 = S.stats.analysed || 0;
let threw = null;
try {
  if (S.notify) { S.notify(withBody.id); S.notify(noBody.id); if (real) S.notify(real.id); }
  run(5);
} catch (e) { threw = String(e && e.message || e); }
check(!threw && (S.stats.noCanvas || 0) > n0, `a junction with no canvas (one with a body, one without), told to the structure, 5 s: ${threw ? 'THREW: ' + threw : 'nothing thrown'}; skipped ${(S.stats.noCanvas || 0) - n0} times`);
check(!threw && (!real || (S.stats.analysed || 0) > a0), `the real buildings round it still analysed (${(S.stats.analysed || 0) - a0} analyses${real ? ', #' + real.id + ' told' : ', none to tell'})`);
world.buildings[noBody.id - 1] = undefined; world.buildings[withBody.id - 1] = undefined;
while (world.buildings.length && world.buildings[world.buildings.length - 1] === undefined) world.buildings.length -= 1;
pwApp.setPaused(false);
return { checks, shots: [] };
