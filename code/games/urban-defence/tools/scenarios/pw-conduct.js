// Item 15 (the user's, 2026-12-10: roots, pipes and highways one system, run by conductivity) - PS's
// conductor substrate, PW.conduct, on conductors of its own (cells the suite says conduct, up in the
// open sky, apart from the world's lines and roots - its quanta of a side of their own, SIDE, told
// apart from the world's, which carry on beside them). Run with --params=seed=N&det=1.
// 1. a stream: a one-wide conductor carries a quantum to its taker at its kind's speed, and a flow of
//    them in the order they went in;
// 2. a wave: a five-wide conductor carries a batch side by side - its front more than a cell deep -
//    and all of it arrives;
// 3. a junction's hop joins two conductors that do not touch;
// 4. two takers: a quantum goes to the nearer;
// 5. a cut holds what is behind it, a mend lets it on - nothing gained or lost all the while; told by
//    their cells, mended where they are - the field a fill would give;
// 6. a cell gone under a quantum hands it to a conducting neighbour, or spills it (water as water);
// 7. what it costs: three long lanes carrying - with the world's own - cut and mended, at most half a
//    millisecond a tick on average.
const { world } = pwApp;
const { M } = PW;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
// (the approved tiers, 12-22: a timing budget is told as INFO PERF and judged in the quiet perf run, not the gate)
const perf = (ok, text, budget) => checks.push(`INFO PERF pw-conduct ${text} (budget ${budget}) ${ok ? 'ok' : 'OVER'}`);
const info = (t) => checks.push(`INFO ${t}`);
const K = (PW.SCALE && PW.SCALE.k) || 1;
const C = PW.conduct;
check(!!C && !!C.step, `the conductor substrate is in (PW.conduct ${!!C})`);
if (!C) return { checks };
const W = world.width;
const wave0 = PW.PIPE_WAVE;
PW.PIPE_WAVE = true;
const SIDE = 'pw-conduct';
const at = (x, y) => y * W + x;
const SP = C.SPEED;   // cells/s by kind at the scale: hm, sm, water
const sets = { hm: new Set(), sm: new Set(), water: new Set() };
const offs = ['hm', 'sm', 'water'].map((k) => C.kindTest(k, (w, i) => sets[k].has(i)));
const line = (kind, x0, x1, y) => { const cells = []; for (let x = x0; x <= x1; x += 1) { sets[kind].add(at(x, y)); cells.push(at(x, y)); } return cells; };
const band = (kind, x0, x1, y0, y1) => { for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) sets[kind].add(at(x, y)); };
const step = (n) => { for (let t = 0; t < n; t += 1) pwApp.stepWorld(1); };
// (till the fields stand filled - 600 ticks at most: the world's own lines laid and re-laid meanwhile -
// WGM's taps, a population main's every half minute or so, each its three kinds; new buildings, live
// nodes from their founding - may keep a fill going past two seconds, and a mend told by its cells under
// a fill is left to that fill)
const settle = () => { for (let t = 0; t < 600 && !C.settled(world); t += 1) pwApp.stepWorld(1); };
const arrivals = [];
const taker = (key) => (w, side, kind, i, amount) => arrivals.push({ key, side, kind, i, tick: world.tick, amount });
// (what the suite put in, against what came out at its takers, is held, was spilled)
let putIn = 0;
const inj = (i, kind, amount = 1) => { const ok = C.inject(world, i, kind, SIDE, amount); if (ok) putIn += amount; return ok; };
const mine = (fn) => C.each(world, (i, k, side) => { if (side === SIDE) fn(i, k); });
const whole = () => {
  const s = world.conduct.stats, sp = s.spilledBy[SIDE] || { hm: 0, sm: 0, water: 0 };
  const out = arrivals.reduce((t, a) => t + (a.amount || 0), 0), held = C.inTransit(world, null, null, SIDE), spilled = sp.hm + sp.sm + sp.water + ((s.toWorldBy || {})[SIDE] || 0);
  return putIn === out + held + spilled;
};
// (the sky over the middle of the map: open air, nothing of the world's there)
const Y = Math.max(20, Math.round(40 / K)), X = Math.round(W * 0.3);

// 1. A stream.
{
  const L = 300, kind = 'sm', y = Y;
  line(kind, X, X + L - 1, y);
  C.sink(world, at(X + L - 1, y), kind, taker('stream'), 'test');
  settle();
  const t0 = world.tick;
  inj(at(X, y), kind);
  for (let t = 0; t < 60 * 60 && !arrivals.some((a) => a.key === 'stream'); t += 1) pwApp.stepWorld(1);
  const first = arrivals.find((a) => a.key === 'stream'), secs = first ? (first.tick - t0) / 60 : -1, want = (L - 1) / SP[1];
  check(first && Math.abs(secs - want) <= want * 0.1 + 0.2, `a stream: one-wide, a quantum reaches its taker ${L - 1} cells on at its kind's speed (${secs.toFixed(1)} s, ${want.toFixed(1)} s at ${SP[1].toFixed(1)} cells/s)`);
  // (a flow: one put in every tick it will take one, 10 s - each its number, as its amount - they come
  // out in the order they went in, as fast as the lane carries)
  const n0 = arrivals.length;
  let tag = 1;
  for (let t = 0; t < 600; t += 1) { if (inj(at(X, y), kind, tag)) tag += 1; pwApp.stepWorld(1); }
  for (let t = 0; t < 60 * 40 && arrivals.filter((a) => a.key === 'stream').length - 1 < tag - 1; t += 1) pwApp.stepWorld(1);
  const got = arrivals.slice(n0).filter((a) => a.key === 'stream').map((a) => a.amount), inOrder = got.every((v, k) => k === 0 || v > got[k - 1]);
  check(got.length === tag - 1 && inOrder && got.length >= SP[1] * 10 * 0.8, `and a flow of them in the order they went in (${got.length} of ${tag - 1} arrived, in order ${inOrder}; ${(got.length / 10).toFixed(1)} a second put in against the lane's ${SP[1].toFixed(1)})`);
}
// 2. A wave.
{
  const kind = 'hm', y0 = Y + 10, L = 200, Wd = 5;
  band(kind, X, X + L - 1, y0, y0 + Wd - 1);
  for (let y = y0; y < y0 + Wd; y += 1) C.sink(world, at(X + L - 1, y), kind, taker('wave'), 'test');
  settle();
  let put = 0;
  for (let x = X; x < X + 10; x += 1) for (let y = y0; y < y0 + Wd; y += 1) if (inj(at(x, y), kind)) put += 1;
  let wide = 0;
  for (let t = 0; t < 60 * 60 && arrivals.filter((a) => a.key === 'wave').length < put; t += 1) {
    pwApp.stepWorld(1);
    // (its front: the rows the suite's quanta in its leading three columns take)
    let lead = -1; mine((i, k) => { if (k === kind) lead = Math.max(lead, i % W); });
    const rows = new Set(); mine((i, k) => { if (k === kind && i % W >= lead - 2) rows.add((i / W) | 0); });
    wide = Math.max(wide, rows.size);
  }
  const n = arrivals.filter((a) => a.key === 'wave').length;
  check(n === put && wide >= 3, `a wave: five wide, a batch of ${put} goes side by side - its front ${wide} rows deep at most - and all of it arrives (${n})`);
}
// 3. A junction's hop.
{
  const kind = 'water', y = Y + 20;
  const a = line(kind, X, X + 49, y), b = line(kind, X + 80, X + 129, y);
  C.junction(world, [a[a.length - 1], b[0]], kind, 'test');
  C.sink(world, b[b.length - 1], kind, taker('hop'), 'test');
  settle();
  inj(a[0], kind);
  for (let t = 0; t < 60 * 20 && !arrivals.some((x) => x.key === 'hop'); t += 1) pwApp.stepWorld(1);
  check(arrivals.some((x) => x.key === 'hop'), `a junction joins two conductors that do not touch: a quantum hops the 30-cell gap and arrives (${arrivals.some((x) => x.key === 'hop')})`);
}
// 4. Two takers.
{
  const kind = 'sm', y = Y + 26, L = 200;
  line(kind, X, X + L - 1, y);
  C.sink(world, at(X, y), kind, taker('left'), 'test');
  C.sink(world, at(X + L - 1, y), kind, taker('right'), 'test');
  settle();
  inj(at(X + 50, y), kind);
  inj(at(X + 150, y), kind);
  step(60 * 15);
  const l = arrivals.filter((x) => x.key === 'left').length, r = arrivals.filter((x) => x.key === 'right').length;
  check(l === 1 && r === 1, `two takers: each quantum goes to the nearer (${l} left from a quarter of the way, ${r} right from three quarters)`);
}
// 5. A cut and a mend.
{
  const kind = 'hm', y = Y + 32, L = 160, cut = at(X + 80, y);
  line(kind, X, X + L - 1, y);
  C.sink(world, at(X + L - 1, y), kind, taker('cut'), 'test');
  settle();
  let whileOk = true;
  const count = () => arrivals.filter((x) => x.key === 'cut').length;
  const feed = (n) => { for (let t = 0; t < n; t += 1) { inj(at(X, y), kind); pwApp.stepWorld(1); if (!whole()) whileOk = false; } };
  feed(60 * 30);
  const before = count();
  sets[kind].delete(cut); C.dirty(world, kind);
  feed(60 * 20);
  const mid = count();
  feed(60 * 10);
  const stopped = count() - mid;
  let behind = 0; mine((i, k) => { if (k === kind && (i / W | 0) === y && i % W < X + 80) behind += 1; });
  sets[kind].add(cut); C.dirty(world, kind);
  feed(60 * 30);
  const after = count() - mid - stopped;
  check(before > 0 && stopped === 0 && behind > 60 && after > 0 && whileOk, `a cut holds what is behind it - ${behind} quanta waiting there, none arriving in 10 s (${stopped}) - and a mend lets them on (${after} arrived in 30 s; ${before} before the cut); nothing gained or lost all the while (${whileOk})`);
}
// 5b. A cut and a mend told by their cells (dirty with the cells - a line's lanes stamped again): the
// field mended where they are, not filled again, is the field a fill gives - a line with a way round
// its middle, cut on the straight (what is behind the cut goes round) and mended.
{
  const kind = 'sm', y = Y + 40, L = 160, X5 = X + 400, cut = at(X5 + 80, y);
  line(kind, X5, X5 + L - 1, y); line(kind, X5 + 40, X5 + 120, y + 3);
  for (let r = 1; r <= 2; r += 1) { sets[kind].add(at(X5 + 40, y + r)); sets[kind].add(at(X5 + 120, y + r)); }
  C.sink(world, at(X5 + L - 1, y), kind, () => {}, 'test');
  C.dirty(world, kind);
  settle();
  const mine5 = [...sets[kind]].filter((i) => Math.abs(((i / W) | 0) - y) <= 3 && i % W >= X5 && i % W < X5 + L);
  const snap = () => mine5.map((i) => C.distAt(world, i, kind));
  const same = (a, b) => a.filter((d, j) => d === b[j]).length;
  const mendBy = (fn) => {
    settle();
    const s = world.conduct.stats, f0 = s.fills, l0 = s.local || 0;
    fn();
    const local = (s.local || 0) - l0, filled = s.fills - f0, mended = snap();
    C.dirty(world, kind); settle();
    return { mended, local, filled, fill: snap() };
  };
  const a = mendBy(() => { sets[kind].delete(cut); C.dirty(world, kind, [cut]); });
  const round = C.distAt(world, at(X5 + 60, y), kind);
  const b = mendBy(() => { sets[kind].add(cut); C.dirty(world, kind, [cut]); });
  check(a.filled === 0 && a.local > 0 && same(a.mended, a.fill) === mine5.length && round === 141 && b.filled === 0 && b.local > 0 && same(b.mended, b.fill) === mine5.length,
    `a cut and a mend told by their cells: mended where they are (cut ${a.local} cells worked, mend ${b.local}; fills ${a.filled}, ${b.filled}) - the same field as a fill gives (cut ${same(a.mended, a.fill)}, mend ${same(b.mended, b.fill)} of ${mine5.length} cells); behind the cut, the way round (${round} steps from 20 short of the middle, 141 round against 99 straight)`);
}
// 6. A cell gone under a quantum: handed on, or spilled.
{
  // (a band with no taker: what is in it waits where it is - its cell then blown away under it)
  const y = Y + 40, kind = 'sm';
  band(kind, X, X + 20, y, y + 2);
  settle();
  inj(at(X + 5, y + 1), kind);
  sets[kind].delete(at(X + 5, y + 1));
  const h0 = world.conduct.stats.handed;
  step(40);
  const handed = world.conduct.stats.handed - h0;
  // (one wide: nothing within reach - spilled; water as a cell of water)
  const y2 = Y + 46;
  line('water', X, X + 40, y2);
  line('sm', X + 60, X + 100, y2);
  settle();
  inj(at(X + 20, y2), 'water'); inj(at(X + 80, y2), 'sm');
  for (let d = -2; d <= 2; d += 1) { sets.water.delete(at(X + 20 + d, y2)); sets.sm.delete(at(X + 80 + d, y2)); }
  const by = () => world.conduct.stats.spilledBy[SIDE] || { sm: 0 }, sm0 = by().sm, w0 = (world.conduct.stats.toWorldBy || {})[SIDE] || 0;
  // (the water let go into the world: the world's water - its cells and its drops in flight - the more
  // by it, less what else the wires let out meanwhile; as it falls from the sky it may be either)
  const worldWater = () => pwApp.countWater() + pwApp.particles.airWater() - (world.conduct.stats.toWorld - ((world.conduct.stats.toWorldBy || {})[SIDE] || 0));
  const ww0 = worldWater();
  step(16);
  const w1 = ((world.conduct.stats.toWorldBy || {})[SIDE] || 0) - w0, wet = worldWater() - ww0;
  check(handed >= 1 && by().sm - sm0 === 1 && w1 === 1 && wet === 1 && whole(), `a cell gone under a quantum: handed to a conducting neighbour (${handed}); with none in reach spilled - SM counted (${by().sm - sm0}), water let go into the world as water (${w1}; the world's water ${wet >= 0 ? '+' : ''}${wet}); nothing gained or lost (${whole()})`);
}
// 6b. A bore laid again rows off (WGM's carryColumn): move carries what is in a cell to a free conducting
// one, its amount and side kept; not to a cell that does not conduct, nor to one taken.
{
  const y = Y + 52, kind = 'water';
  line(kind, X, X + 10, y); line(kind, X, X + 10, y + 12);
  settle();
  inj(at(X + 3, y), kind, 5); inj(at(X + 6, y + 12), kind, 1);
  const okMove = C.move(world, at(X + 3, y), at(X + 3, y + 12));
  const toRock = C.move(world, at(X + 3, y + 12), at(X + 3, y + 6));
  const toTaken = C.move(world, at(X + 3, y + 12), at(X + 6, y + 12));
  let found = null; mine((i, k) => { if (i === at(X + 3, y + 12)) found = i; });
  let amt = 0; C.each(world, (i, k, side, amount) => { if (i === at(X + 3, y + 12) && side === SIDE) amt = amount; });
  check(okMove && !toRock && !toTaken && found !== null && amt === 5 && whole(), `move carries a cell's cargo to a free conducting cell 12 rows off, its amount kept (${okMove}, ${amt}), and not into a cell that does not conduct (${toRock}) nor one taken (${toTaken}); nothing gained or lost (${whole()})`);
}
// 6d. The rate a taker, kept behind the switch (flags=SHARE_ROUNDS:0 - the rounds are the game's, the
// user's choice 2026-12-11). Three takers along a line, each earning a share of 20 over 6 s; the
// source putting in a little under what they earn together. An intact line: every taker fed, the far
// one too, the source never held back for long, all that went in coming out; a cut past the first:
// it takes only its rate, those past the cut only what was past it then, the source refused; mended,
// every taker takes again.
const rounds0 = PW.SHARE_ROUNDS;
PW.SHARE_ROUNDS = false;
{
  const kind = 'sm', y = Y + 90, L = 300, every = 6, share = 20, rate = share / every;
  line(kind, X, X + L - 1, y);
  [X + 100, X + 200, X + L - 1].forEach((x, j) => C.sink(world, at(x, y), kind, taker(`rate${j}`), 'test', { group: `r${j}`, share, pool: 'rateline', every }));
  settle();
  const got = (j) => arrivals.filter((a) => a.key === `rate${j}`).length;
  // (one put in every 7 ticks - 8.6 a second against the takers' 10 together)
  const feed = (n, gap = 7) => { let refused = 0, tried = 0; for (let t = 0; t < n; t += 1) { if (t % gap === 0) { tried += 1; if (!inj(at(X, y), kind)) refused += 1; } pwApp.stepWorld(1); } return { refused, tried }; };
  // (a minute in: the line full, the near takers' banked shares - a taker starts with one - spent)
  feed(60 * 60);
  const g0 = [0, 1, 2].map(got), sw0 = world.conduct.stats.switches;
  const f1 = feed(60 * 20);
  const g1 = [0, 1, 2].map((j) => got(j) - g0[j]), out = (g1[0] + g1[1] + g1[2]) / 20, sw = world.conduct.stats.switches - sw0;
  check(C.mode === 'rate' && g1.every((n) => n > 0) && g1[2] >= 10 && f1.refused <= f1.tried * 0.05 && out >= (60 / 7) * 0.9,
    `shares by rate (behind the switch): three takers, ${share} each over ${every} s - an intact line feeds every one (${g1.join(', ')} in 20 s, the far one too), the source held back ${f1.refused} of ${f1.tried} times, ${out.toFixed(1)} a second coming out of ${(60 / 7).toFixed(1)} put in; ${sw} switches`);
  const cut = at(X + 150, y);
  sets[kind].delete(cut); C.dirty(world, kind);
  let stranded = 0; mine((i, k) => { if (k === kind && ((i / W) | 0) === y && i % W >= X + 150) stranded += 1; });
  const c0 = [0, 1, 2].map(got);
  const fc = feed(60 * 18, 1);
  const c1 = [0, 1, 2].map((j) => got(j) - c0[j]);
  check(c1[1] + c1[2] <= stranded && c1[0] <= rate * 18 + share && c1[0] >= rate * 18 * 0.7 && fc.refused > fc.tried * 0.5 && whole(),
    `cut past the first: it takes only its rate (${c1[0]} in 18 s, ${(rate * 18).toFixed(0)} earned), those past it only what was past the cut then (${c1[1] + c1[2]} of ${stranded}), the source refused (${fc.refused} of ${fc.tried}); nothing gained or lost (${whole()})`);
  sets[kind].add(cut); C.dirty(world, kind);
  feed(60 * 20);
  const m0 = [0, 1, 2].map(got);
  feed(60 * 10);
  const m1 = [0, 1, 2].map((j) => got(j) - m0[j]);
  check(m1.every((n) => n > 0) && whole(), `mended, every taker takes again (${m1.join(', ')} in 10 s); nothing gained or lost (${whole()})`);
}
// 6c. The rounds (PW.SHARE_ROUNDS - the game's): three takers along a line, a group each in one
// pool, a share of 10 a round. An intact line: each takes its share in turn, the rounds following one
// another, the line carrying as fast as it does with no shares; a cut past the first: it fills and
// the round stalls, those past the cut take nothing, the source is refused, and the first takes a
// share more each `every`; mended, the rounds go on.
PW.SHARE_ROUNDS = true;
{
  const kind = 'sm', y = Y + 80, L = 300, every = 6, share = 10;
  line(kind, X, X + L - 1, y);
  const at3 = [X + 100, X + 200, X + L - 1];
  at3.forEach((x, j) => C.sink(world, at(x, y), kind, taker(`share${j}`), 'test', { group: `t${j}`, share, pool: 'line', every }));
  settle();
  const got = (j) => arrivals.filter((a) => a.key === `share${j}`).length;
  const feed = (n) => { let refused = 0; for (let t = 0; t < n; t += 1) { if (!inj(at(X, y), kind)) refused += 1; pwApp.stepWorld(1); } return refused; };
  feed(60 * 25);
  const g0 = [0, 1, 2].map(got), r0 = C.pool(world, kind, 'line').rounds;
  feed(60 * 20);
  const g1 = [0, 1, 2].map((j) => got(j) - g0[j]), r1 = C.pool(world, kind, 'line').rounds - r0, rate = (g1[0] + g1[1] + g1[2]) / 20;
  const even = Math.max(...g1) - Math.min(...g1) <= share;
  check(g1.every((n) => n > 0) && even && r1 >= 3 && rate >= SP[1] * 0.85,
    `shares (item 22): three takers along a line, ${share} a round each - an intact line gives each its share in turn (${g1.join(', ')} in 20 s), ${r1} rounds, carrying ${rate.toFixed(1)} a second against the lane's ${SP[1].toFixed(1)}`);
  // (cut between the first taker and the second: what was past the cut then is taken there as the
  // rounds open - it walks home - then nothing more)
  const cut = at(X + 150, y);
  sets[kind].delete(cut); C.dirty(world, kind);
  // (the one on the cut cell itself handed on to either side of it - counted as past it)
  let stranded = 0; mine((i, k) => { if (k === kind && ((i / W) | 0) === y && i % W >= X + 150) stranded += 1; });
  const s0 = [1, 2].map(got);
  feed(60 * every * 3);
  const drained = got(1) - s0[0] + got(2) - s0[1];
  const c0 = [0, 1, 2].map(got);
  const refused = feed(60 * every * 3);
  const c1 = [0, 1, 2].map((j) => got(j) - c0[j]);
  // (what was past the cut taken a share a round by each taker there - as long as it lasts; nothing
  // new comes through the cut)
  const past = drained + c1[1] + c1[2];
  check(past <= stranded && c1[0] > 0 && c1[0] <= share * 4 && refused > 60 * every * 3 * 0.8 && whole(),
    `a cut past the first: those past it take only what was past the cut then (${past} of ${stranded} in ${every * 6} s: ${drained}, then ${c1[1] + c1[2]}), the first a share or so an ${every} s round (${c1[0]} in ${every * 3} s), the source refused (${refused} of ${60 * every * 3} ticks); nothing gained or lost (${whole()})`);
  sets[kind].add(cut); C.dirty(world, kind);
  feed(60 * 25);
  const m0 = [0, 1, 2].map(got);
  feed(60 * 10);
  const m1 = [0, 1, 2].map((j) => got(j) - m0[j]);
  check(m1.every((n) => n > 0) && whole(), `mended, every taker takes again (${m1.join(', ')} in 10 s); nothing gained or lost (${whole()})`);
}
PW.SHARE_ROUNDS = rounds0;
check(C.mode === (rounds0 ? 'rounds' : 'rate'), `the rounds are the game's: the share rule as the page has it - ${C.mode} (flags=SHARE_ROUNDS:0, the rate)`);
// 7. What it costs - the plan's budget: the world's own lines and roots carrying under PW.PIPE_WAVE,
// a lane of a line with cargo in it cut and mended every 10 s (told by its cell, as a line's stamp
// tells them - 5b), at most half a millisecond a tick on average. (With no lines of the world's
// carrying - pw-pipes' side not in - three lanes of its own 6000 cells long, fed every tick, stand
// in for them.)
{
  C.drop(world, 'test');
  for (const k of ['hm', 'sm', 'water']) sets[k].clear();
  C.dirty(world);
  step(600);
  let lane = -1, laneKind = '';
  C.each(world, (i, k, side) => { if (lane < 0 && side !== SIDE && PW.laneAt(world, i % W, (i / W) | 0)) { lane = i; laneKind = k; } });
  const own = lane < 0;
  const L = Math.min(6000, W - 2 * Math.round(W * 0.1)), x0 = Math.round(W * 0.1), ys = [Y, Y + 3, Y + 6];
  if (own) { ['hm', 'sm', 'water'].forEach((k, j) => { line(k, x0, x0 + L - 1, ys[j]); C.sink(world, at(x0 + L - 1, ys[j]), k, () => {}, 'bench'); }); settle(); }
  const lx = lane % W, ly = (lane / W) | 0, lv = lane >= 0 ? PW.laneAt(world, lx, ly) : 0;
  const times = [], fills = [];
  for (let t = 0; t < 60 * 40; t += 1) {
    if (own) ['hm', 'sm', 'water'].forEach((k, j) => inj(at(x0, ys[j]), k));
    if (t > 0 && t % 600 === 0) {
      if (own) { const j = (t / 600) % 3, k = ['hm', 'sm', 'water'][j]; sets[k].delete(at(x0 + (L >> 1), ys[j])); C.dirty(world, k, [at(x0 + (L >> 1), ys[j])]); } else { PW.setLane(world, lx, ly, 0); C.dirty(world, laneKind, [lane]); }
    }
    if (t % 600 === 300) {
      if (own) { for (let j = 0; j < 3; j += 1) { const k = ['hm', 'sm', 'water'][j]; sets[k].add(at(x0 + (L >> 1), ys[j])); C.dirty(world, k, [at(x0 + (L >> 1), ys[j])]); } } else { PW.setLane(world, lx, ly, lv); C.dirty(world, laneKind, [lane]); }
    }
    pwApp.stepWorld(1);
    if (t >= 600) { times.push(world.conduct.stats.ms); fills.push(world.conduct.stats.fillMs || 0); }
  }
  const fillMean = fills.reduce((a, b) => a + b, 0) / fills.length;
  times.sort((a, b) => a - b);
  const mean = times.reduce((a, b) => a + b, 0) / times.length, p95 = times[Math.floor(times.length * 0.95)];
  const what = own ? `three lanes of its own ${L} cells long carrying ${C.inTransit(world, null, null, SIDE)}, fed every tick, one cut and mended each 10 s, beside the world's roots`
    : `the world's own lines and roots carrying (${C.inTransit(world)} in transit), a lane of a line - ${laneKind} at ${lx},${ly} - cut and mended each 10 s`;
  const line2 = `what it costs: ${what} - ${mean.toFixed(3)} ms a tick on average (${fillMean.toFixed(3)} of it filling fields), ${p95.toFixed(3)} at the 95th, ${world.conduct.stats.msMax.toFixed(2)} at most (${world.conduct.stats.fills} fields filled)`;
  if (K > 1) perf(mean <= 0.5 && p95 <= 1, line2, '0.5 ms mean, 1 ms p95'); else info(`${line2} - scale 1, told only`);
}
// 8. Heat (the user's rule: a wire is a line of conducting pixels inside heat-resistant ones): a bore
// - air - in its casing and jacket of M.PIPE, in a block of rock, its end held hot 3 s. Under
// PW.PIPE_WAVE the casing insulates: the rock beside it, near the hot end, stays cooler than with the
// casing steel as before, and the heat goes further along the bore than into the rock beside it.
{
  // (the block held where it is built, up in the sky: the ground's settling let be the while - a block
  // left hanging there came down in the second run, seed 7, 2026-12-11, and the casing with it)
  const stab = pwApp.stability, stabStep = stab && stab.step;
  if (stab) stab.step = () => {};
  // (and the towns held still: its rock up in the sky is ground to them - seed 11 at WGM's item 22
  // head laid a plate, a road and a core on it, 20 s into its first run)
  const held = [world.repair, world.growth, world.capitalGrowth].filter((q) => q && q.step).map((q) => [q, q.step]);
  for (const [q] of held) q.step = () => {};
  // (its site: open sky, nothing of the world's within 12 cells of it and the ground well under it -
  // the first place along from X: seed 11's X stood a building and a road up to its rows, at WGM's
  // item 22 head, and the block was built into them)
  const L = 80, PAD = 12;
  const openAt = (x, y) => (PW.get(world, x, y) & 63) === M.AIR;
  let x0 = -1, y0 = Y + 60;
  for (let xs = X; x0 < 0 && xs + L + PAD < W - 1; xs += 40) {
    let ok = true;
    for (let x = xs - PAD; ok && x < xs + L + PAD; x += 1) {
      if (world.groundTop[x] < y0 + 12 + 60) { ok = false; break; }
      for (let y = y0 - PAD; y <= y0 + 12 + PAD; y += 1) if (!openAt(x, y)) { ok = false; break; }
    }
    if (ok) x0 = xs;
  }
  check(x0 >= 0, `a site for the heat check in open sky (at ${x0},${y0})`);
  if (x0 >= 0) {
  const heat = pwApp.heat, cy = y0 + 6;
  const build = () => {
    for (let y = y0; y <= y0 + 12; y += 1) for (let x = x0; x < x0 + L; x += 1) {
      const row = y - y0, id = row === 6 ? M.AIR : row >= 4 && row <= 8 ? M.PIPE : M.STONE;
      PW.set(world, x, y, id, { quiet: true });
      PW.setHeat(world, x, y, PW.AMBIENT);
    }
  };
  const run = (wave) => {
    PW.PIPE_WAVE = wave;
    build();
    for (let t = 0; t < 60 * 20; t += 1) { heat.heatDisc(x0 + 2, cy, 2, 900); pwApp.stepWorld(1); }
    const at = (x, y) => PW.heatAt(world, x, y);
    return { lane: at(x0 + 10, cy), beside: at(x0 + 3, y0 + 2), rockAlong: at(x0 + 10, y0 + 2),
      probe: [4, 6, 10, 16].map((d) => `${d}: bore ${at(x0 + d, cy).toFixed(0)} casing ${at(x0 + d, y0 + 4).toFixed(0)} rock ${at(x0 + d, y0 + 2).toFixed(0)}`).join('; ') };
  };
  const off = run(false), on = run(true);
  info(`heat along a bore held at 900 at its end 20 s - steel casing: ${off.probe}; insulated: ${on.probe}`);
  PW.PIPE_WAVE = true;
  for (let y = y0; y <= y0 + 12; y += 1) for (let x = x0; x < x0 + L; x += 1) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setHeat(world, x, y, PW.AMBIENT); }
  const A = PW.AMBIENT, rise = (v) => v - A;
  check(rise(on.beside) < rise(off.beside) * 0.6 && rise(on.lane) > rise(on.rockAlong),
    `heat: a bore's casing insulates under the conducting system - the rock beside it near the hot end ${on.beside.toFixed(0)} degrees against ${off.beside.toFixed(0)} with the casing steel; the heat goes along the bore (${on.lane.toFixed(0)} 10 cells on) further than into the rock beside it (${on.rockAlong.toFixed(0)})`);
  // (and a fire against a casing: how long its outer cell takes to melt (1350), insulated against
  // steel - told, the change logged: an insulating casing takes the heat in the slower)
  const meltIn = (wave) => {
    PW.PIPE_WAVE = wave;
    build();
    for (let t = 0; t < 60 * 30; t += 1) {
      heat.heatDisc(x0 + 40, y0 + 2, 1, 1600);   // (the fire in the rock against the jacket: what it gives the casing goes through its face)
      pwApp.stepWorld(1);
      // (melted: run as slag, metal debris - not the cell made over by the world's own upkeep)
      if ((PW.get(world, x0 + 40, y0 + 4) & 63) === M.DEBRIS) return (t + 1) / 60;
    }
    return -1;
  };
  const mOff = meltIn(false), mOn = meltIn(true);
  for (let y = y0; y <= y0 + 12; y += 1) for (let x = x0; x < x0 + L; x += 1) { PW.set(world, x, y, M.AIR, { quiet: true }); PW.setHeat(world, x, y, PW.AMBIENT); }
  info(`a fire at 1600 degrees against a casing melts its outer cell in ${mOff < 0 ? 'over 30' : mOff.toFixed(1)} s with the casing steel, ${mOn < 0 ? 'over 30' : mOn.toFixed(1)} s insulated`);
  PW.PIPE_WAVE = true;
  }
  if (stab) stab.step = stabStep;
  for (const [q, step] of held) q.step = step;
}
// (the world as it was - its own conductors left be)
C.drop(world, 'bench');
for (const off of offs) off();
C.dirty(world);
PW.PIPE_WAVE = wave0;
return { checks };
