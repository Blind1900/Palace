// Unused roots fade (the user's, 12-12: "unused roots should decay away and become regular earthly
// terrain") - PS's half: the growers' driver fades what of a tendril has gone unused (PW.ROOT_DECAY).
// Run with --params=seed=N&det=1. Four minutes into the game, a capital's tendril gripping two ore bodies
// has every body but one run dry, and every tip but the one on it done (found nothing more); then:
// 1. the branches to the spent bodies - their tips done, nothing near them to serve - fade back to the
//    way to the body still mined, after FADE_IDLE, FADE_RATE cells a second;
// 2. the way to the body still being mined stands, its tip gripping on, and the tendril's node cell;
// 3. nothing of what was in use fades before FADE_IDLE.
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const was = PW.ROOT_DECAY;
PW.ROOT_DECAY = true;
if (!PW.growers || !PW.CONDUIT) { check(false, `the growers' driver and the conduit are in (${!!PW.growers}, ${!!PW.CONDUIT})`); PW.ROOT_DECAY = was; return { checks }; }
pwApp.stepWorld(60 * 240);
const W = world.width, R = world.roots, FADE_IDLE = PW.growers.FADE_IDLE, FADE_RATE = PW.growers.FADE_RATE;
// (a tendril with two tips gripping two bodies; the one with less left to run dry - of all the capitals'
// tendrils, the one with the fewest tips to come (its city's level: the new tips it sprouts go to B's body
// too, the only one left, and drain it), then the most left in B's body: B's body must outlast the test -
// s7's left capital, its root growing at last on the tap branch, sprouted tips enough to drain its 390 in it)
let sys = null, A = null, B = null, best = null;
for (const s of (R && R.systems) || []) {
  if (s.kind !== 'ore' || !s.grower) continue;
  const grip = s.tips.filter((t) => t.grip && !t.done && !t.grip.lake);
  for (const a of grip) for (const b of grip) {
    if (a === b || a.grip === b.grip) continue;
    const score = [(s.city && s.city.level) || 1, -(b.grip.rootLeft ?? 0)];
    if (!best || score[0] < best[0] || (score[0] === best[0] && score[1] < best[1])) { best = score; sys = s; A = a; B = b; }
  }
}
check(!!sys, `a capital's tendril gripping two ore bodies at minute 4 (${sys ? `${sys.cells.size} cells, ${sys.tips.length} tips` : 'none'})`);
if (!sys) { PW.ROOT_DECAY = was; return { checks }; }
// (WGM: the user's before/after pictures - the tendril whole, then the spent arms faded to earth)
const shots = [];
{ let sx = 0, sy = 0, n = 0; for (const i of sys.cells) { sx += i % W; sy += (i / W) | 0; n += 1; }
  pwApp.focus(sx / n, sy / n, 4); for (let q = 0; q < 8; q += 1) await sleep(100); shots.push(await shot('root-fade-before'));
  sys.shotFocus = [sx / n, sy / n]; }
// (its steps from the node cell, breadth first: the way from each tip home)
const [ox, oy] = [sys.ox, sys.oy];
let root = -1, rd = Infinity;
for (const i of sys.cells) { const d = Math.hypot(i % W - ox, ((i / W) | 0) - oy); if (d < rd) { rd = d; root = i; } }
const up = new Map([[root, -1]]), order = [root];
for (let q = 0; q < order.length; q += 1) for (const [dx, dy] of [[0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1]]) { const j = order[q] + dy * W + dx; if (sys.cells.has(j) && !up.has(j)) { up.set(j, order[q]); order.push(j); } }
const way = (t) => { const out = new Set(); let i = t.y * W + t.x; while (i !== undefined && i >= 0 && !out.has(i)) { out.add(i); i = up.get(i); } return out; };
// (every body but B's run dry - nothing else left to grow to: a tip whose body runs dry goes on to the
// next it senses, its branch in use still - and every tip but B done, its body found empty: what runs
// dry and finds nothing more. What of the tendril is not B's way, nor by B's body, is then unused)
const nB = B.grip, NEARB = PW.sci ? PW.sci(16) : 16;
for (const n of (world.layout && world.layout.nodes) || []) if (n !== nB) n.rootLeft = 0;
// (what was in use till now - the ways of its live tips: none of it fades before FADE_IDLE from now; a
// branch left unused before, by a tip done earlier, may fade sooner)
const used0 = new Set(); for (const t of sys.tips) if (!t.done) for (const i of way(t)) used0.add(i);
for (const t of sys.tips) if (t !== B) { t.grip = null; t.done = true; }
const byB = (i) => nB.box && i % W >= nB.box.x0 - NEARB && i % W <= nB.box.x1 + NEARB && ((i / W) | 0) >= nB.box.y0 - NEARB && ((i / W) | 0) <= nB.box.y1 + NEARB;
// (and what joins it to its core - its root cells by the core, where its takers are - stands always)
const ANCH = PW.sc ? PW.sc(80) : 80, byCore = (i) => Math.hypot(i % W - ox, ((i / W) | 0) - oy) <= ANCH;
const wayA = way(A), wayB = way(B), only = [...sys.cells].filter((i) => !wayB.has(i) && !byB(i) && !byCore(i));
const onlyA = [...wayA].filter((i) => !wayB.has(i) && !byB(i) && !byCore(i));
const t0 = world.tick, faded0 = world.growers.stats.faded;
// 3. (nothing fades before FADE_IDLE: stepped to just short of it)
// (what carries B's ore home is in use whatever the tree from the node says - the conductor's way and
// the tree's may be two of the same length: a cell cargo passed through is not a spent branch's)
const carried = new Set();
const stepCarrying = (n) => { for (let t = 0; t < n; t += 30) { pwApp.stepWorld(Math.min(30, n - t)); const occ = world.conduct && world.conduct.occ; if (occ) for (const i of occ.keys()) if (sys.cells.has(i)) carried.add(i); } };
stepCarrying(FADE_IDLE - 60 * 5);
const inUse = only.filter((i) => used0.has(i)), early = inUse.filter((i) => !sys.cells.has(i)).length, earlyOld = only.length - inUse.length;
// 1. (then FADE_IDLE, and the branch's length at FADE_RATE, and a margin)
const need = Math.ceil(only.length / FADE_RATE * 60) + 60 * 20;
stepCarrying(60 * 5 + need);
const spent = only.filter((i) => !carried.has(i));
const spentA = onlyA.filter((i) => !carried.has(i));
const gone = spent.filter((i) => !sys.cells.has(i)).length, goneA = spentA.filter((i) => !sys.cells.has(i)).length;
const standB = [...wayB].filter((i) => sys.cells.has(i)).length;
check(inUse.length > 0 && early === 0, `3. nothing of what was in use faded before FADE_IDLE (${FADE_IDLE / 60} s): ${early} of the ${inUse.length} cells on the ways of its tips gone at ${((FADE_IDLE - 300) / 60).toFixed(0)} s (of its ${earlyOld} cells unused already, by tips done before, some went sooner)`);
check(gone >= spent.length * 0.9 && goneA === spentA.length,
  `1. the spent branches faded back to the way to the body still mined: ${gone} of their ${spent.length} cells gone (${only.length - spent.length} more carried B's ore home) ${((world.tick - t0) / 60).toFixed(0)} s after the rest ran dry - all ${goneA} of the ${spentA.length} of the branch to A's body (FADE_RATE ${FADE_RATE} cells/s; the driver faded ${world.growers.stats.faded - faded0} cells in the world)`);
check(standB === wayB.size && sys.cells.has(root) && B.grip && !B.done,
  `2. the way to the body still mined stands - ${standB} of its ${wayB.size} cells - its tip gripping on (${!!B.grip && !B.done}), the node cell too (${sys.cells.has(root)})`);
PW.ROOT_DECAY = was;
if (sys.shotFocus) { pwApp.focus(sys.shotFocus[0], sys.shotFocus[1], 4); for (let q = 0; q < 8; q += 1) await sleep(100); shots.push(await shot('root-fade-after')); }
return { checks, shots };
