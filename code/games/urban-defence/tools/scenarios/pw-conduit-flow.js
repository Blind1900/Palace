// One conduit FUNCTIONS as one whole (the user's, 12-11: "like a real-life root works"): root ore, the
// trunk's supplies and its water move through the same conduit cells by the same rule. A tendril branches
// off the trunk at a TEE (the fitting every branch of the pipes has) - no link of its own at a core:
//  1. ore put in at the tendril's tip travels its bore, the tee, the trunk's ore lane, to a taker;
//  2. SM and water from the line's farm and pump travel the trunk's lanes to their takers;
//  3. one substrate and one rule carry all three (PW.conduct), no junction of the tendril's own.
// --page=pixel-world.html --params=det=1&seed=N
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const C = PW.conduct, CD = PW.conduit, P = world.pipes, W = world.width;
check(!!(PW.PIPE_WAVE && C && CD && P.tee), `one conduit on: the wave ${!!PW.PIPE_WAVE}, conduit ${!!CD}, tee ${!!(P && P.tee)}`);
if (!(PW.PIPE_WAVE && C && CD && P.tee)) return { checks };
for (let s = 0; s < 20; s += 1) pwApp.stepWorld(60);
const line = P.lines.find((l) => l.side === 'left' && l.cores.some((c) => c.taps.hm === 'in'));
check(!!line, `a line with ore takers (${line ? `#${line.id} ${line.x0}..${line.x1}` : 'none'})`);
if (!line) return { checks };
// the tee: past the first ore taker, clear of risers and core beds
const taker = line.cores.filter((c) => c.taps.hm === 'in').sort((a, b) => a.x - b.x)[0];
let tx = taker.x + 60;
while (line.risers.some((r) => Math.abs(r.x - tx) < 24) || line.cores.some((c) => Math.abs(c.x - tx) < 30)) tx += 8;
const t = P.tee('left', tx, 'hm', 0);
check(!!t, `a tee off the trunk at ${tx} (${t ? `mouth ${t.mouth % W},${(t.mouth / W) | 0}` : 'none'})`);
if (!t) return { checks };
pwApp.stepWorld(2);
// the tendril: from under the tee's mouth, down and away - stamped like any tendril
const run = CD.run({ kind: 'hm', side: 'left' });
let x = t.cell % W, y = (t.cell / W) | 0, laid = 0;
for (let k = 0; k < 30; k += 1) { if (CD.stampStep(world, run, x, y).cost > 0) laid += 1; y += 1; if (k > 15) x += 1; }
check(laid >= 25, `a tendril of ${laid} steps laid from the tee`);
pwApp.stepWorld(2);
// trace: every cell an hm, sm or water unit stands in, by owner class
const seen = { hm: new Set(), sm: new Set(), water: new Set() };
const trace = () => C.each(world, (i, kind) => { if (seen[kind]) seen[kind].add(i); });
const tip = run.steps[run.steps.length - 1];
const d0 = { ...(P.stats.delivered || {}) };
let put = 0;
for (let t2 = 0; t2 < 60 * 40; t2 += 1) {
  if (t2 % 6 === 0 && put < 40 && C.inject(world, tip, 'hm', 'left')) put += 1;
  pwApp.stepWorld(1);
  if (t2 % 3 === 0) trace();
}
const cls = (set) => { let tend = 0, tee = 0, trunk = 0; for (const i of set) { const o = PW.getOwner(world, i % W, (i / W) | 0); if (o === run.owner) tend += 1; else if (o === line.owner && t.riser && Math.abs(i % W - t.riser.x) <= P.BORE) tee += 1; else if (o === line.owner || PW.laneAt(world, i % W, (i / W) | 0)) trunk += 1; } return { tend, tee, trunk }; };
const h = cls(seen.hm), sm = cls(seen.sm), wa = cls(seen.water);
const got = (k) => ((P.stats.delivered || {})[k] || 0) - (d0[k] || 0);
check(put >= 30 && h.tend > 10 && h.trunk > 10 && got('hm') >= put * 0.8, `ore from the tendril's tip goes through its bore (${h.tend} cells), the tee (${h.tee}) and the trunk's lane (${h.trunk}) to the takers: ${got('hm')} delivered of ${put} put in`);
check(sm.trunk > 10 && got('sm') > 0 && wa.trunk > 10 && got('water') > 0, `the trunk's supplies and water move through the same kind of cells (SM ${sm.trunk}, water ${wa.trunk} cells) and arrive (SM ${got('sm')}, water ${got('water')})`);
// one rule: the tendril has no junction of its own - only the tee, the trunk's own fitting
const own = C.state(world).juncBy;
const tendrilKeys = [...own.keys()].filter((k) => k === run.owner || k === String(run.owner));
check(tendrilKeys.length === 0, `no link of the tendril's own: it joins the trunk only by the tee (${tendrilKeys.length} own junctions)`);
// 4. one die-back rule, trunks too (the user's, 12-11): a line whose every node is gone - its town all
// ruins - dies back, column by column, taken up
if (PW.CONDUIT) {
  const dead = P.lines.filter((l) => l !== line).sort((p, q) => (p.x1 - p.x0) - (q.x1 - q.x0))[0];
  if (dead) {
    const ids = new Set([...dead.cores.map((c) => c.building), ...dead.risers.map((r) => r.building)].filter(Boolean));
    for (const id of ids) { const b = world.buildings[id - 1]; if (b) { b.ruined = true; b.decayed = true; } }
    const n0 = dead.ys.length;
    for (let t3 = 0; t3 < 60 * 30; t3 += 1) pwApp.stepWorld(1);
    let gone = 0; for (let k = 0; k < dead.ys.length; k += 1) if (dead.broken[k]) gone += 1;
    const live = [...ids].filter((id) => PW.conduit.nodeLive(world, id)).length;
    check(gone > n0 * 0.5, `a line whose every node is a ruin dies back (#${dead.id}: ${gone} of ${n0} columns taken up in 30 s; ${live} of ${ids.size} nodes live)`);
  }
}
return { checks };
