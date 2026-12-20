// ENERGY ON THE HM LANE (the user's 12-19 economy plan, stage 1, PS's §5.1; run with det=1): the conductor carries a fourth kind,
// ENERGY. 1. In a lane one cell wide, ore going one way and energy the other PASS each other - every quantum of both reaches its
// taker, none lost. 2. A processing plant's core on a supply line takes HM and water in, turns what ARRIVES into ENERGY fed out at its
// connector, and the takers on the line take it into their side's stock - every ENERGY made accounted for (arrived, in transit,
// spilled).
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const { world, pipes } = pwApp;
const C = PW.conduct, W = world.width;
pwApp.stepWorld(60 * 10);   // (the lines laid and wired, the conductor at work)
pwApp.setPaused(true);
if (!PW.ENERGY || !C || !world.conduct || world.conduct.nk !== 4) check(false, `ENERGY on, its fourth kind in the conductor (${!!PW.ENERGY}, nk ${world.conduct && world.conduct.nk})`);
else {
  // 1. a strip of 40 cells in the open sky, one cell wide - both kinds conducted - ore put in at its west end for a taker at its east
  // end, energy at its east end for a taker at its west
  {
    const N = 40, x0 = Math.round(W / 2) - 20, y = 20, cells = Array.from({ length: N }, (_, k) => y * W + x0 + k);
    C.junction(world, cells, ['hm', 'energy'], 'pw-energy-lane');
    const got = { hm: 0, energy: 0 };
    C.sink(world, cells[N - 1], 'hm', (w, side, kind) => { got[kind] += 1; }, 'pw-energy-lane');
    C.sink(world, cells[0], 'energy', (w, side, kind) => { got[kind] += 1; }, 'pw-energy-lane');
    const p0 = world.conduct.stats.passed || 0;
    let put = { hm: 0, energy: 0 };
    for (let t = 0; t < 60 * 30; t += 1) {
      if (t % 20 === 0 && put.hm < 12 && C.inject(world, cells[0], 'hm', 'left')) put.hm += 1;
      if (t % 20 === 10 && put.energy < 12 && C.inject(world, cells[N - 1], 'energy', 'left')) put.energy += 1;
      C.step(world, 1 / 60);
      world.tick = (world.tick || 0) + 1;
    }
    const passed = (world.conduct.stats.passed || 0) - p0;
    check(put.hm === 12 && put.energy === 12 && got.hm === 12 && got.energy === 12 && passed > 0,
      `ore and energy head on in a lane one cell wide pass each other: ore ${got.hm} of ${put.hm} reached its taker, energy ${got.energy} of ${put.energy} (${passed} passings)`);
    C.drop(world, 'pw-energy-lane');
  }
  // 2. a plant's core on a supply line: HM and water in, ENERGY out, into the takers' stock
  {
    const lines = typeof pipes.lines === 'function' ? pipes.lines() : pipes.lines;
    // (a side's line with a building core on it taking HM - turned into a plant for the scene - and another core taking energy)
    let pick = null;
    for (const line of lines || []) {
      const takers = line.cores.filter((c) => c.building && c.taps && c.taps.hm === 'in');
      const others = line.cores.filter((c) => c.taps && c.taps.energy === 'in');
      if (takers.length && others.length > 1) { pick = { line, core: takers[0] }; break; }
    }
    if (!pick) check(false, 'a supply line with a core to make a plant of and others to take its energy');
    else {
      const { line, core } = pick, side = line.side;
      // (its store primed - the line's ore runs elsewhere this early - and more HM and water put in upstream at another core of the line, for it to take)
      core.taps = { ...pipes.TAPS.plant }; core.store = { hm: 30, water: 10 }; core.made = 0;
      // (the nearest other core of the line past its own bed - the ore goes some 7 cells a second)
      const up = line.cores.filter((c) => c !== core && c.building && Math.abs(c.x - core.x) > 40).sort((p, q) => Math.abs(p.x - core.x) - Math.abs(q.x - core.x))[0];
      let hmIn = 0; const ar = pipes.stats.byTaker || {};
      line.rewireQ = true;
      // (made a plant mid-match - a real one is wired as one from the first: its kinds' fields filled afresh once it is rewired)
      pwApp.setPaused(false); pwApp.stepWorld(2); pwApp.setPaused(true);
      C.dirty(world, ['hm', 'water', 'energy']);
      world.stock = world.stock || {}; world.stock[side] = world.stock[side] || { hm: 0, sm: 0, water: 0 };
      const e0 = world.stock[side].energy || 0, s = world.conduct.stats;
      const arr0 = (s.arrivedBy && s.arrivedBy[side] && s.arrivedBy[side].energy) || 0, sp0 = s.spilled.energy || 0;
      pwApp.setPaused(false);
      const st0 = 30 + 10;
      for (let k = 0; k < 90; k += 1) { if (up && k % 3 === 0) { pipes.receive(up.building, 'hm', 6); pipes.receive(up.building, 'water', 3); } pwApp.stepWorld(60); }
      hmIn = core.made + core.store.hm - 30;
      pwApp.setPaused(true);
      const made = core.made, arrived = ((s.arrivedBy && s.arrivedBy[side] && s.arrivedBy[side].energy) || 0) - arr0;
      const transit = C.inTransit(world, 'energy', null, side), spilled = (s.spilled.energy || 0) - sp0;
      const stockE = (world.stock[side].energy || 0) - e0;
      check(hmIn > 0, `HM put in upstream reaches the plant's core and is taken into its store, not the purse (${hmIn.toFixed(0)} taken)`);
      check(made > 0 && stockE > 0, `a plant's core turns the HM and water that reach it into ENERGY - ${made} made in 90 s (its store: ${core.store.hm.toFixed(1)} HM, ${core.store.water.toFixed(1)} water; ${core.idle || 'working'}) - and the line's takers take it into the ${side}'s stock (+${stockE.toFixed(0)})`);
      check(Math.abs(made - (arrived + transit + spilled)) <= 1, `every ENERGY made accounted for: ${made} made = ${arrived} arrived + ${transit} in transit + ${spilled} spilled`);
      // 3. its world.plants entry (WGM's): a tap of its own waters it - no water from the line needed - at its rate; and the capital's
      // floor converter (main: true) turns the side's own HM into ENERGY in its stock at its rate
      const keep = world.plants;
      world.plants = [{ id: 1, building: core.building, side, rate: 2, tap: 'well', dry: false, main: false, posts: [] }, { id: 2, side, rate: 0.75, main: true, posts: [] }];
      core.store.hm = 20; core.store.water = 0;
      const m0 = core.made, h0 = world.stock[side].hm = 500, st0Floor = pipes.stats.energyFloor || 0;
      pwApp.setPaused(false);
      for (let k = 0; k < 10; k += 1) pwApp.stepWorld(60);
      pwApp.setPaused(true);
      const m1 = core.made - m0;
      check(m1 >= 17 && m1 <= 21, `a plant watered by its own well makes ENERGY at its rate with no water from the line: ${m1} in 10 s at 2 a second (its store's HM 20)`);
      // (what it MADE, read off its own count - 10 s at 0.75 a second: the stock's ENERGY is also what the side spends, its towns paying in
      // ENERGY since the economy's stage 2)
      const fl0 = st0Floor, fl = (pipes.stats.energyFloor || 0) - fl0;
      check(Math.abs(fl - 7.5) <= 0.2, `the capital's floor converter turns the side's HM into ENERGY at its rate: ${fl.toFixed(1)} made in 10 s at 0.75 a second (HM ${h0} -> ${world.stock[side].hm.toFixed(1)} with the side's income and spending meanwhile)`);
      world.plants = keep;
    }
  }
}
pwApp.setPaused(false);
return { checks };
