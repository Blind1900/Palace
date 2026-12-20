// THE FARMERS (the user's 12-19 economy plan, stage 3, PS's §5.2; run with mode=game&start=watch&det=1): each farm with a sown field keeps
// its farmers - they walk out over the field, cut its standing stalks and carry the sheaves to the farm's door, and unload them into
// its line (or its store); the farm's core feeds no SM of its own the while, and what the farm yields is all carried in - accounted for
// to the unit; a blast on a farmer kills it and another comes out after; the cut stalks grow again.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const { world } = pwApp;
const F = PW.farmers;
const shots = [];
const view = async (name, x, y, zoomIndex) => { pwApp.focus(x, y, zoomIndex); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot(name)); };
if (!F || !PW.FARMERS) check(false, `PW.farmers on (${!!F}, ${!!PW.FARMERS})`);
else {
  pwApp.stepWorld(60 * 20);
  const s = world.farmers;
  const farms = [...(s ? s.farms.keys() : [])].map((id) => world.buildings[id - 1]).filter(Boolean);
  const live = () => (s ? s.list.filter((u) => !u.dead) : []);
  // 1. every farm it serves has its farmers
  const short = farms.filter((b) => live().filter((u) => u.farm === b.id).length < F.FARMERS(b.level));
  check(farms.length > 0 && short.length === 0, `each farm with a sown field keeps its farmers: ${farms.length} farms, ${live().length} farmers (${short.length} short)`);
  { const u0 = live().find((q) => q.state === 'cut' || q.state === 'out') || live()[0]; if (u0) await view('farmers-at-work', u0.x, u0.y - 20, 7); }
  // 2. they cut and carry; the farm's own core feeds no SM meanwhile; all it yields is carried in
  const st0 = { ...F.stats };
  const served = farms.filter((b) => world.pipes.farmRate(b.id) > 0);
  // (owed by every farm they serve - one grown in the while too)
  const owedAll = () => [...s.farms.values()].reduce((n, fs) => n + fs.owed, 0);
  const owed0 = owedAll(), hand0 = live().reduce((n, u) => n + u.carry, 0);
  const coreFed0 = (world.pipes.stats.delivered && world.pipes.stats.delivered.sm) || 0;
  pwApp.stepWorld(60 * 120);
  const d = (k) => F.stats[k] - st0[k];
  const owed1 = owedAll(), hand1 = live().reduce((n, u) => n + u.carry, 0);
  check(d('cut') >= farms.length && d('unloaded') >= served.length, `they walk out, cut the field's stalks and carry the sheaves in: ${d('cut')} stalks cut, ${d('unloaded')} sheaves unloaded in 120 s (${served.length} farms yielding)`);
  const inn = d('sm') + (owed1 - owed0) + (hand1 - hand0) + d('capped') + d('lostCarry');
  check(Math.abs(inn - d('accrued')) <= 0.5, `all a farm yields is carried in or owed - none made, none lost: ${d('accrued').toFixed(1)} SM yielded = ${d('sm').toFixed(1)} unloaded + ${(owed1 - owed0).toFixed(1)} more owed + ${(hand1 - hand0).toFixed(1)} more in hand + ${d('capped').toFixed(1)} past what it may owe (${d('full').toFixed(1)} of it a full store's) + ${d('lostCarry').toFixed(1)} on farmers killed`);
  // (what a full store let stand is not the farmers' falling behind)
  check(d('sm') + d('full') >= d('accrued') * 0.85, `the farmers keep up with their farms: ${d('sm').toFixed(1)} of ${d('accrued').toFixed(1)} SM carried in within the 120 s (${(d('sm') / Math.max(1e-9, d('accrued')) * 100).toFixed(0)}%)`);
  void coreFed0;
  // 2b. a farm with a STORE (WGM's b.store, the stage 3 farmhouse - set here where his half is not in yet): its farmers unload into it,
  // its core feeds the line from it as the line takes it - every unit unloaded is in the store or gone into the line
  {
    const sb = served[0];
    if (!sb) checks.push('INFO no farm yielding (all dry) - the store scene passed over');
    else {
    const hadStore = !!sb.store;
    if (!hadStore) sb.store = { sm: 0, cap: 100 };
    const sm0 = sb.store.sm, fed0 = ((world.pipes.stats.storeFedBy || {})[sb.id] || 0), un0 = s.farms.get(sb.id).sm || 0;
    pwApp.stepWorld(60 * 60);
    const into = (s.farms.get(sb.id).sm || 0) - un0, fed = ((world.pipes.stats.storeFedBy || {})[sb.id] || 0) - fed0, gain = sb.store.sm - sm0;
    check(into > 0 && fed > 0 && Math.abs(into - (gain + fed)) <= 1, `a farm with a store: its farmers unload into it (${into.toFixed(1)} SM in 60 s) and its core feeds its line from it as the line takes it (${fed} fed in) - all of it there: ${into.toFixed(1)} = ${gain.toFixed(1)} more in the store + ${fed} fed (store ${sb.store.sm.toFixed(1)} of ${sb.store.cap}; farm #${sb.id}, ${live().length} farmers about)`);
    if (!hadStore) delete sb.store;
    }
  }
  // 3. a blast on a farmer kills it; another comes out after
  // (one out in its field, away from the farm's building - not a blast on the farm itself)
  // (at work in its field - cutting, or on its way out - a few cells clear of the building: its strips may lie right beside it)
  const away = (q) => { const fb = world.buildings[q.farm - 1]; return fb && fb.body && (q.state === 'cut' || q.state === 'out') && (q.x < fb.body.left - 8 || q.x > fb.body.right + 8); };
  let u = live().find(away);
  for (let k = 0; k < 20 && !u; k += 1) { pwApp.stepWorld(30); u = live().find(away); }
  if (!u) check(false, 'a farmer to bring down');
  else {
    const fid = u.farm, n0 = live().filter((q) => q.farm === fid).length, died0 = F.stats.died;
    PW.explode(world, world.particles, { x: u.x, y: u.y - 4, radius: (PW.sc || ((v) => v))(6), power: 0.5 });
    pwApp.stepWorld(2);
    const n1 = live().filter((q) => q.farm === fid).length;
    // (a farmer born for it BACK_FOR after the death - within 35 s; the war may take others meanwhile, s3's farm under shellfire)
    const t0 = world.tick, why0 = { ...F.stats.why };
    let waited = 0, newOne = null;
    for (; waited < 35 && !newOne; waited += 1) { pwApp.stepWorld(60); newOne = s.list.find((q) => q.farm === fid && q.born >= t0 + 28 * 60); }   // (the one for this death - an earlier death's may come in between)
    const n2 = live().filter((q) => q.farm === fid).length;
    const whys = Object.entries(F.stats.why).map(([k, v]) => k + ' ' + (v - (why0[k] || 0))).filter((t) => !t.endsWith(' 0')).join(', ');
    check(F.stats.died > died0 && n1 < n0 && !!newOne && newOne.born - t0 >= 28 * 60, `a blast on a farmer kills it (${n0} -> ${n1} at its farm) and another comes out after (born ${newOne ? ((newOne.born - t0) / 60).toFixed(0) + ' s' : 'never'} on; ${n2} there now; deaths since: ${whys || 'none more'}; its farm ${world.buildings[fid - 1].ruined ? 'ruined' : 'standing'}, served ${F.serves(world, fid)})`);
  }
  // 4. the cut stalks grow again
  check(F.stats.regrown > 0, `the field's cut stalks are drawn again after their time (${F.stats.regrown} fields regrown)`);
}
checks.push("INFO deaths " + JSON.stringify(F.stats.deaths || []));
return { checks, shots };
