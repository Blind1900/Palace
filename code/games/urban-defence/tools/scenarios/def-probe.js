const { world, layout } = pwApp;
const checks = [];
const D = PW.defence, S = PW.shots;
const sc = PW.sc || ((n) => n), sci = PW.sci || ((n) => n);
pwApp.setPaused(true);
const zone = layout.wilds[0], x = Math.round((zone.x0 + zone.x1) / 2);
if (PW.settlementTools && PW.settlementTools.terracePad) PW.settlementTools.terracePad(world, x - sci(60), x + sci(600), world.groundTop[x]);
const Tu = D.create(world, { type: 'turret', x: x + sci(200), y: world.groundTop[x + sci(200)] - 1, side: 'left', facing: 1 });
const fired = [], fireWas = S.fire;
S.fire = function (w, spec) { if (spec.from === Tu) fired.push({ x: spec.x, y: spec.y }); return fireWas.call(this, w, spec); };
Tu._d = Tu.dead; Object.defineProperty(Tu, 'dead', { get() { return this._d; }, set(v) { this._d = v; if (v) this._k = (new Error('x')).stack.split(String.fromCharCode(10)).slice(1, 5).join(' | ') + ' @tick ' + world.tick; } });
D.hold(Tu);
const spot = { x: x + sci(500), y: Math.min(world.groundTop[x + sci(500)] - sc(30), Tu.pivot.y - sc(10)) };
const ok = D.click(world, spot.x, spot.y, 0);
for (let t = 0; t < 9; t += 1) {
  if (t < 3) { let row = `tick${t} cells@885:`; for (let sx = 3205; sx <= 3215; sx += 2) { const id = PW.get(world, sx, 885) & 63; row += ` ${sx}:${id}/p${PW.mat.phase[id]}`; } checks.push(`INFO ${row}`); }
  pwApp.stepWorld(t < 3 ? 3 : 10);
  checks.push(`INFO t=${((t + 1) / 6).toFixed(2)}s fired=${fired.length} burst=${Tu.burst} burstT=${(Tu.burstT ?? 0).toFixed(2)} turnT=${(Tu.turnT ?? 0).toFixed(2)} manualT=${(Tu.manualT ?? 0).toFixed(2)} handB=${Tu.handBurst} foe=${Tu.foe ? 'spot' : 'null'} dead=${Tu.dead} hp=${Tu.hp} ammo=${Tu.ammo} e=${(Tu.e ?? 0).toFixed(3)}`);
}
S.fire = fireWas; D.hold(null);
checks.push(`INFO click=${ok} spot=${spot.x},${spot.y} pivot=${Math.round(Tu.pivot.x)},${Math.round(Tu.pivot.y)} gt(spot)=${world.groundTop[spot.x]}`);
checks.push(`INFO u.x=${Tu.x} u.y=${Tu.y} face=${Tu.face} N=${JSON.stringify(Tu.N)} base=${JSON.stringify(Tu.base)}`);
for (let s = -5; s <= 5; s += 2) { const sx = Math.round(Tu.x + s), sy = Math.round(Tu.y); checks.push(`INFO cell ${sx},${sy}: id=${PW.get(world, sx, sy) & 63} below=${PW.get(world, sx, sy + 1) & 63}`); }
checks.push(`INFO id45=${(PW.mat.name && PW.mat.name[45]) || '?'} id10=${(PW.mat.name && PW.mat.name[10]) || '?'} phase45=${PW.mat.phase[45]} SOLID=${PW.PHASE.SOLID} ground45=${PW.mat.ground ? PW.mat.ground[45] : '?'}`);
checks.push(`INFO killer: ${Tu._k || 'none'}`);
checks.push('PASS');
return { checks };
