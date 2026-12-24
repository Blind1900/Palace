// THE BREACH (PW.TANK_BREACH - the Checklist's go 12-24, board/TANK-BREACH-NEUTRAL-PLAN-ps.md; PS; run with mode=game&start=watch&det=1):
// a COMPUTER side's tank held BREACH_WAIT s at a standing NEUTRAL building in its way shells it on its support spot (and stops when it is
// ruined, or after BREACH_FOR s); never its own side's building, never with a hand-played unit inside, never with the flag off.
// The test: a right (computer) tank set just east of a standing neutral building, ordered to attack a point far west through it.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, T = PW.tanks, sci = PW.sci;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
const view = async (name, x, y, z) => { pwApp.focus(x, y, z); for (let k = 0; k < 6; k += 1) await sleep(100); shots.push(await shot(name)); };
step(60);
const brain = m.sides.right.ai && m.sides.right.ai.brain;
const posts = new Set(); if (PW.centreFort && PW.centreFort.posts) for (const p of PW.centreFort.posts(world)) { const r = PW.centreFort.record(world, p); if (r) posts.add(r.id); }
// (a standing neutral building, not a plate nor a fortress post, its body at least a tank's climb on to a building over the ground east of it)
const cands = (world.buildings || []).filter((b) => b && b.body && !b.plate && !b.ruined && (b.faction || b.side) === 'neutral' && !posts.has(b.id) && b.body.right + sci(80) < world.width - 10)
  .filter((b) => world.groundTop[b.body.right + sci(30)] - b.body.top > sci(30)).sort((a, b) => ((b.kind === 'capital') - (a.kind === 'capital')) || ((b.body.bottom - b.body.top) - (a.body.bottom - a.body.top)));   // (capitals and the tallest first: a farm's low body a tank drove over, s7)
let B = cands[0];
// (one trial: a fresh tank east of B, attacking through it; until the brain gives it 'shell' on B or `secs` pass)
// (the HOLD is set by the test - the face that stops a tank is terrain's business (pw-tank, the crews); what is tested here is the brain's
// answer to a tank held at a neutral building: each second the tank is put back where it stood, blocked 'too steep' with its stop on the
// building's near wall - as s7's 16 tanks stood at #109 - and the brain must give it 'shell' on the building's support spot)
const trial = (secs) => {
  const x = B.body.right + sci(30), t = T.create(world, { x, side: 'right', style: m.sides.right.style || 'modern', facing: -1 });
  if (!t) return null;
  t.game = { side: 'right', kind: 'tank', base: 0, order: { type: 'auto' }, goal: null, born: m.clock }; t.hp = 1e6;
  G.order(m, [t], { type: 'attack', x: Math.max(10, B.body.left - sci(600)), y: world.groundTop[Math.max(10, B.body.left - sci(600))] - 1 });
  let shelled = false, held = '', at = null;
  const hold = () => { t.x = x + 0.5; t.v = 0; t.blocked = 'too steep'; t.stopAt = [B.body.right + 1, world.groundTop[B.body.right + 2], 'too steep']; t.game.stuck = 'too steep'; };
  for (let s = 0; s < secs && !shelled; s += 1) { if (!t.game.breach) hold(); step(1); held = held || t.blocked || ''; shelled = !!(t.game.breach && t.game.breach.b === B.id); if (shelled) at = s + 1; }
  info(`trial: tank from ${x} at ${Math.round(t.x)},${Math.round(t.y)} blocked '${t.blocked || ''}' stopAt ${t.stopAt ? t.stopAt.join(',') : '-'} order ${t.game.order.type} unit ${t.order ? t.order.type : '-'} heldAt ${t.heldAt} breach ${JSON.stringify(t.game.breach)} building #${B.id} ${B.body.left}..${B.body.right}`);
  return { t, shelled, held, at };
};
const drop = (t) => { const i = world.tanks.indexOf(t); if (i >= 0) world.tanks.splice(i, 1); };
if (!brain || !B) check(false, `the right's computer (${!!brain}) and a standing neutral building to block a tank (${!!B})`);
else {
  info(`the building: #${B.id} ${B.kind || B.type} body ${B.body.left}..${B.body.right} rows ${B.body.top}..${B.body.bottom}; health ${B.health ?? 1}`);
  // 1. held at it BREACH_WAIT s, the tank shells it on its support spot
  const h0 = B.health ?? 1, r1 = trial(60);
  check(r1 && r1.shelled, `a computer tank held at a standing neutral building in its way ('${r1 && r1.held}') shells it after the wait: ${r1 && r1.shelled ? 'at ' + r1.at + ' s' : 'no'}`);
  // 2. its shells tell on the building in 60 s more (health down, or ruined)
  const sh0 = (PW.units.stats && PW.units.stats.shelled) || 0, hits0 = (PW.shots.stats.coresHit || 0) + (PW.shots.stats.vaultChips || 0);
  if (r1 && r1.shelled) { step(60); info(`over the 60 s: shells fired ${((PW.units.stats && PW.units.stats.shelled) || 0) - sh0}; the order ${JSON.stringify(r1.t.game.order)}; tank at ${Math.round(r1.t.x)},${Math.round(r1.t.y)} gun ${JSON.stringify(r1.t.gun && { a: r1.t.gunAngle, laid: r1.t.laid })} reload ${r1.t.reload}; building cells hit? health ${B.health}`); check(B.ruined || (B.health ?? 1) < h0 - 0.01, `its shells bring the building down: health ${h0.toFixed(2)} -> ${(B.health ?? 1).toFixed(2)}${B.ruined ? ', RUINED' : ''}`); }
  if (r1) drop(r1.t);
  await view('tank-breach', B.body.right, world.groundTop[B.body.right] - 30, 4);
  // (brought down by check 2 - a smaller building, as on s3 with the left town laid round its home pad (WGM's 12-24): checks 3-5 on the
  // next standing candidate, never skipped - they read 5 of 11 checks on b84/b85, the rest silently passed over)
  if (B.ruined) { const next = cands.find((c) => c !== B && !c.ruined); if (next) { info(`#${B.id} ruined by check 2: checks 3-5 on #${next.id} ${next.kind || next.type} body ${next.body.left}..${next.body.right}`); B = next; } }
  check(!B.ruined, `a standing neutral building left for checks 3-5 (#${B.id})`);
  // 3. a hand-played unit inside: never shelled
  if (!B.ruined) {
    const was = m.human; m.human = 'left';
    const man = PW.troops.create(world, { x: (B.body.left + B.body.right) / 2 + 0.5, y: B.ground - 1, side: 'left', style: 'modern', facing: 1 });
    if (man) { man.inside = B.id; man.game = { side: 'left', kind: 'trooper', base: 0, order: { type: 'hold' }, goal: null, born: m.clock }; man.hp = 1e6; }
    if (brain.breachBar) delete brain.breachBar[B.id];
    const r3 = trial(40);
    check(r3 && !r3.shelled, `with a hand-played man inside it, never shelled (${r3 && r3.shelled ? 'shelled' : 'held, no fire'})`);
    if (r3) drop(r3.t); if (man) { man.dead = true; const i = world.troops.indexOf(man); if (i >= 0) world.troops.splice(i, 1); } m.human = was;
  }
  // 4. its own side's building: never shelled
  if (!B.ruined) {
    const fac = B.faction; B.faction = 'right'; if (brain.breachBar) delete brain.breachBar[B.id];
    const r4 = trial(40);
    check(r4 && !r4.shelled, `its own side's building in its way: never shelled (${r4 && r4.shelled ? 'shelled' : 'held, no fire'})`);
    if (r4) drop(r4.t); B.faction = fac;
  }
  // 5. flag off: no breach
  if (!B.ruined) {
    PW.TANK_BREACH = false; if (brain.breachBar) delete brain.breachBar[B.id];
    const r5 = trial(40);
    check(r5 && !r5.shelled, `with PW.TANK_BREACH off: no breach (${r5 && r5.shelled ? 'shelled' : 'held'})`);
    if (r5) drop(r5.t); PW.TANK_BREACH = undefined;
  }
}
return { checks, shots };
