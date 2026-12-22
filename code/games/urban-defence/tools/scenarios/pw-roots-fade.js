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
// (what the driver FADES, cell by cell - its unstamp, why 'faded' - told from what other works take: a
// building's pipe laid again over the node cell is no decay)
const fadedSet = new Set(), fadedAt = new Map(), lastCarry = new Map();   // (when each cell faded; the last tick cargo was seen in it)
for (const g of (world.growers && world.growers.list) || []) { const un = g.unstamp; if (typeof un === 'function') g.unstamp = (i, why) => { if (why === 'faded') { fadedSet.add(i); fadedAt.set(i, world.tick); } return un(i, why); }; }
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
const gt0 = Int32Array.from(world.groundTop);   // (the ground line before any fade - check 4)
// 3. (nothing fades before FADE_IDLE: stepped to just short of it)
// (check 2 judges B's way by its USE - a cell of the tree's way to B that faded FADE_IDLE after the last cargo seen in it is a
// way B's ore no longer takes, not B's way: s3 from 4806e86, nine cells at P's foot idle 154-205 s, B's ore going home by another
// arm of the same length, its tip gripping on and reached from the core - PS, 12-20. Sampled every 10 ticks)
// (what carries B's ore home is in use whatever the tree from the node says - the conductor's way and
// the tree's may be two of the same length: a cell cargo passed through is not a spent branch's)
const carried = new Set();
// (B's tip ended - cut off from its node - looked at the moment it is seen: was the cut the fading's? Its
// tip reached from the cells by the core now, and with the faded cells given back. Cut only without them:
// the decay cut it. The five mountains' towns lay their pipes and conduit runs anew over a tendril's trunk
// by its core - s7/s3/s11, a run's bore and the core building's pipe through the node cell - which cuts it
// too: no decay)
const reachB = (useF) => { const ti = B.y * W + B.x, seen = new Set([ti]), q = [ti]; while (q.length) { const c = q.pop(); if (sys.cells.has(c) && byCore(c)) return true; for (const [dx, dy] of [[0, 1], [1, 1], [-1, 1], [1, 0], [-1, 0], [0, -1], [1, -1], [-1, -1]]) { const j = c + dy * W + dx; if (!seen.has(j) && (sys.cells.has(j) || (useF && fadedSet.has(j)))) { seen.add(j); q.push(j); } } } return false; };
let cutB = null;
const stepCarrying = (n) => { for (let t = 0; t < n; t += 10) { pwApp.stepWorld(Math.min(10, n - t)); if (B.done && !cutB) cutB = { at: world.tick - t0, now: reachB(false), back: reachB(true), faded: [...wayB].filter((i) => fadedSet.has(i)).length, root: fadedSet.has(root) }; const occ = world.conduct && world.conduct.occ; if (occ) for (const i of occ.keys()) if (sys.cells.has(i)) { carried.add(i); lastCarry.set(i, world.tick); } } };
stepCarrying(FADE_IDLE - 60 * 5);
// (gone by FADING - the decay's own unstamp: a cell another system took over is 'lost', not faded - on the side-bunkers-off
// world 48 cells of s7's live trunk went under gravel laid over it at 5188-5195, 960-967, none of them faded, 12-19)
const inUse = only.filter((i) => used0.has(i)), early = inUse.filter((i) => !sys.cells.has(i) && fadedSet.has(i)).length, earlyOld = only.length - inUse.length;
const earlyLost = inUse.filter((i) => !sys.cells.has(i) && !fadedSet.has(i)).length;
// 1. (then FADE_IDLE, and the branch's length at FADE_RATE, and a margin)
const need = Math.ceil(only.length / FADE_RATE * 60) + 60 * 20;
stepCarrying(60 * 5 + need);
const spent = only.filter((i) => !carried.has(i));
const spentA = onlyA.filter((i) => !carried.has(i));
const gone = spent.filter((i) => !sys.cells.has(i)).length, goneA = spentA.filter((i) => !sys.cells.has(i)).length;
// (what faded of it while B was live: once B's tip is ended its way is a spent branch, and fades as one)
const standB = [...wayB].filter((i) => sys.cells.has(i)).length, fadedB = [...wayB].filter((i) => fadedSet.has(i) && lastCarry.has(i) && fadedAt.get(i) - lastCarry.get(i) < FADE_IDLE).length, fadedIdle = [...wayB].filter((i) => fadedSet.has(i)).length, rootFaded = cutB ? cutB.root : fadedSet.has(root);
const takenB = [...wayB].filter((i) => !sys.cells.has(i) && !fadedSet.has(i));
// (B's tip gripping on - or let go of a body with no ore left in it: the five mountains' towns hold smaller
// bodies, and some 7 minutes of B's tip and the new ones its city sprouts can mine one out - s11's, s3's. A tip
// that let go of a body with ore still in it, or was ended, fails)
let oreB = 0;
if (nB.box) for (let y = nB.box.y0; y <= nB.box.y1; y += 1) for (let x = nB.box.x0; x <= nB.box.x1; x += 1) if ((PW.get(world, x, y) & 63) === PW.M.ORE) oreB += 1;
const byDecay = !!cutB && !cutB.now && cutB.back;
const holds = (!B.done && (!!B.grip || oreB === 0)) || (B.done && !!cutB && !byDecay);
const what = (i) => `${i % W},${(i / W) | 0} ${PW.mat.names[PW.get(world, i % W, (i / W) | 0) & 63]}/o${PW.getOwner(world, i % W, (i / W) | 0)}`;
check(inUse.length > 0 && early === 0, `3. nothing of what was in use faded before FADE_IDLE (${FADE_IDLE / 60} s): ${early} of the ${inUse.length} cells on the ways of its tips faded at ${((FADE_IDLE - 300) / 60).toFixed(0)} s (${earlyLost} taken over by other works meanwhile) (of its ${earlyOld} cells unused already, by tips done before, some went sooner)`);
check(gone >= spent.length * 0.9 && goneA === spentA.length,
  `1. the spent branches faded back to the way to the body still mined: ${gone} of their ${spent.length} cells gone (${only.length - spent.length} more carried B's ore home) ${((world.tick - t0) / 60).toFixed(0)} s after the rest ran dry - all ${goneA} of the ${spentA.length} of the branch to A's body (FADE_RATE ${FADE_RATE} cells/s; the driver faded ${world.growers.stats.faded - faded0} cells in the world)`);
if (takenB.length) checks.push(`INFO 2. of the way to B's body ${takenB.length} cells were taken by other works, not faded: ${takenB.slice(0, 6).map(what).join('; ')}${takenB.length > 6 ? ' ...' : ''}`);
check(fadedB === 0 && !rootFaded && holds,
  `2. the way to the body still mined stands - none of its ${wayB.size} cells faded while B's ore went through it (${fadedB} faded within ${FADE_IDLE / 60} s of cargo; ${fadedIdle - fadedB} faded idle longer - B's ore going home another way; ${standB} stand), its tip gripping on (${!!B.grip && !B.done}${B.grip ? '' : `; let go of its body with ${oreB} ore cells left in it, done ${!!B.done}`}${cutB ? `; cut off at ${(cutB.at / 60).toFixed(0)} s - reached from its core then ${cutB.now}, with the faded cells back ${cutB.back}: ${byDecay ? 'the DECAY cut it' : 'not the decay'}` : ''}), the node cell not faded (${!rootFaded}; standing ${sys.cells.has(root)})`);
// 4. NO SLOT (12-19, PMS's seeds 3 and 7 on 3edae32): a faded run becomes earth again, never air - over every column a cell faded
// in, the ground line is where it was (a root's vertical run came out as a 10-wide, 50-70-row slot through the road: the fill
// read every cell as above a groundTop that had fallen to the run's foot), and no faded cell lies as AIR with earth both sides
const cols = new Set([...fadedSet].map((i) => i % W));
// (a run laid ALONG the surface fades to air and the ground line falls its rows - up to 10 down a slope face on s7 - the rule, no scar; a SLOT is a man's height and more, 50-70 on 3edae32)
// (and a slot is the FADE's: the ground fell down to the faded run - its top faded cell at or over the new ground line. A town's
// street graded over a run that faded far below is the town's cut, not the fade's: s7 under the bottom cut, #82's lane graded
// 17510-17520 down 18 rows to its ground at 606 over a run faded at 698, gradeLane, 12-22)
const topFaded = new Map();
for (const i of fadedSet) { const x = i % W, y = (i / W) | 0; if (!topFaded.has(x) || y < topFaded.get(x)) topFaded.set(x, y); }
const fell = [...cols].filter((x) => world.groundTop[x] - gt0[x] > 16);
const slots = fell.filter((x) => topFaded.get(x) <= world.groundTop[x]).map((x) => `${x}:${gt0[x]}>${world.groundTop[x]}`);
const otherCuts = fell.filter((x) => topFaded.get(x) > world.groundTop[x]);
if (otherCuts.length) checks.push(`INFO 4. ${otherCuts.length} faded column(s) fell for other works, the run far below the new ground: ${otherCuts.slice(0, 6).map((x) => `${x}:${gt0[x]}>${world.groundTop[x]} run at ${topFaded.get(x)}`).join(' ')}`);
const earth = (x, y) => PW.mat.terrain[PW.get(world, x, y) & 63] && !PW.getOwner(world, x, y);
// (a faded cell a live work has taken since - a new run's hollow bore laid through it, its owner on the air - is that work's: s11
// under the bottom cut, 5050-5051,939-940 air/o63005, 12-22)
const airInEarth = [...fadedSet].filter((i) => { const x = i % W, y = (i / W) | 0; return (PW.get(world, x, y) & 63) === PW.M.AIR && !PW.getOwner(world, x, y) && earth(x - 1, y) && earth(x + 1, y); });
check(slots.length === 0 && airInEarth.length === 0, `4. no slot: the ground line over the ${cols.size} faded columns holds (${slots.length} dropped${slots.length ? `: ${slots.slice(0, 6).join(' ')}` : ''}) and no faded cell is air between earth (${airInEarth.length}${airInEarth.length ? `: ${airInEarth.slice(0, 4).map(what).join('; ')}` : ''})`);
PW.ROOT_DECAY = was;
if (sys.shotFocus) { pwApp.focus(sys.shotFocus[0], sys.shotFocus[1], 4); for (let q = 0; q < 8; q += 1) await sleep(100); shots.push(await shot('root-fade-after')); }
return { checks, shots };
