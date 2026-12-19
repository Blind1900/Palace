// THE GROWTH ENGINE, guarantee 3 (the user's 12-13 priority; board/ITEM13-GROWTH-ENGINE-PLAN-wgm.md):
// NO CHURN. Towns grow for eight minutes - towers come of age, capitals level up - and
//   1. every lot that stands at the start and at the end stands where it stood (a placed lot never
//      moves: level-ups and ages regrow the building in place on its own plate);
//   2. a plate comes up only with its building gone (no re-seat take-ups);
//   3. the towns still grow: buildings came of age or levelled in the window (the engine is not a
//      freeze).
// Layers on (the runner passes BACK_GRID:1); PW.GROWTH is on with them.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
for (let s = 0; s < 60; s += 1) pwApp.stepWorld(60);
const CG = world.capitalGrowth;
const lotsOf = () => {
  const out = [];
  for (const c of CG.cities || []) {
    if (c.main && c.main.placed) out.push(c.main);
    for (const side of ['left', 'right']) for (const l of (c.rings && c.rings[side]) || []) if (l.placed) out.push(l);
  }
  return out;
};
const levels = (l) => `${l.level}|${l.mil ? 1 : 0}|${l.milBoth ? 1 : 0}|${l.variant || ''}`;
// (where a lot STANDS: its centre and the plate under it - the record's own, or its building's
// onPlate for a town the world was made with. A taller level's canvas may be a little wider round
// the same centre on the same plate: that is growth in place, not a move.)
const plateOf = (l) => l.plate || (world.buildings[l.owner - 1] && world.buildings[l.owner - 1].onPlate) || 0;
const start = new Map();
for (const l of lotsOf()) start.set(l, { x: Math.round(l.x), plate: plateOf(l), owner: l.owner, lv: levels(l) });
const platesBefore = new Set((world.buildings || []).filter((b) => b && b.plate && !b.takenUp).map((b) => b.id));
info(`growth engine ${PW.GROWTH ? 'ON' : 'OFF'}; ${start.size} lots standing at minute 1, ${platesBefore.size} live plates`);
// (the user's 12-14 correction - buildings may widen, the plate EXTENDED outward, never re-laid; the
// ground under and round them never dug or re-graded: every plate cell as it stands now, and the
// unowned ground in the towns' surface band)
const plateCells = new Map();
for (const id of platesBefore) {
  const p = world.buildings[id - 1];
  const top = Math.min(...p.plates.map((d) => d.level)) - PW.plates.P.DECK_T + 1;
  const bot = Math.max(...p.plates.map((d) => d.level)) + PW.plates.P.GALLERY_H + PW.sci(8);
  for (let x = p.works[0]; x <= p.works[1]; x += 1) for (let y = top; y <= bot; y += 1) {
    if (PW.getOwner(world, x, y) === id) plateCells.set(y * world.width + x, [id, PW.get(world, x, y) & 63]);
  }
}
const band = new Map();
const spans = (CG.cities || []).filter((c) => c.edge).map((c) => [Math.max(4, c.edge.left - PW.sci(120)), Math.min(world.width - 5, c.edge.right + PW.sci(120))]);
const BAND = PW.sci(40);
for (const [a, b] of spans) for (let x = a; x <= b; x += 1) {
  const g = world.groundTop[x];
  for (let y = Math.max(3, g - BAND); y <= Math.min(world.height - 4, g + BAND); y += 1) {
    if (PW.getOwner(world, x, y)) continue;
    band.set(y * world.width + x, (PW.get(world, x, y) & 63) === PW.M.AIR ? 0 : 1);
  }
}
for (let s = 0; s < 8 * 60; s += 1) pwApp.stepWorld(60);
let plateLost = 0, plateKept = 0;
const lostAt = [];
for (const [i, [id, m]] of plateCells) {
  const x = i % world.width, y = (i / world.width) | 0, o = PW.getOwner(world, x, y);
  if (o && o !== id) continue;   // (a building seated on the deck owns its own cells there now)
  if (world.buildings[id - 1] && world.buildings[id - 1].takenUp) continue;   // (its building gone: counted below)
  if (o === id && (PW.get(world, x, y) & 63) === m) { plateKept += 1; continue; }
  // (a GAS in a plate's open cell - the crews' dust venting through a gallery, smoke - is passing, not a change: s7 with the
  // lot refund's richer towns, 118 cells of dust in #1's gallery at the minute's end, 12-19)
  const nowId = PW.get(world, x, y) & 63;
  if (o === id && (nowId === 0 || PW.mat.phase[nowId] <= PW.PHASE.GAS) && (m === 0 || PW.mat.phase[m] <= PW.PHASE.GAS)) { plateKept += 1; continue; }
  plateLost += 1;
  if (lostAt.length < 4) lostAt.push(`#${id} ${x},${y} ${m}->${PW.get(world, x, y) & 63}/o${o}`);
}
const fills = new Set();
for (const p of world.buildings || []) if (p && p.plate && p.fills) for (let k = 0; k < p.fills.length; k += 2) fills.add(p.fills[k + 1] * world.width + p.fills[k]);
let dug = 0, filled = 0;
for (const [i, solid] of band) {
  const x = i % world.width, y = (i / world.width) | 0;
  if (PW.getOwner(world, x, y) || fills.has(i)) continue;
  const now = (PW.get(world, x, y) & 63) === PW.M.AIR ? 0 : 1;
  if (solid && !now) dug += 1; else if (!solid && now) filled += 1;
}
const extended = (world.buildings || []).filter((b) => b && b.plate && b.extended).map((b) => `#${b.id}+${b.extended}`);
info(`plates extended for a wider building: ${extended.length} (${extended.slice(0, 8).join(' ')})`);
info(`plate cells kept ${plateKept}, changed ${plateLost}${lostAt.length ? ': ' + lostAt.join('; ') : ''}; surface band (${band.size} unowned cells): dug ${dug}, filled ${filled} (plates' own bank fills excluded)`);
let moved = 0, grew = 0, kept = 0;
const movedList = [];
for (const [l, a] of start) {
  if (!l.placed || l.owner !== a.owner) continue;   // (gone: died or demolished)
  kept += 1;
  if (Math.round(l.x) !== a.x || plateOf(l) !== a.plate) { moved += 1; if (movedList.length < 6) movedList.push(`#${l.owner} x${a.x}->${Math.round(l.x)} plate ${a.plate}->${plateOf(l)}`); }
  if (levels(l) !== a.lv) grew += 1;
}
// plates taken up in the window whose building still stands somewhere (a re-seat's take-up)
let churned = 0;
for (const id of platesBefore) {
  const p = world.buildings[id - 1];
  if (!p || !p.takenUp) continue;
  const standing = lotsOf().some((l) => start.has(l) && start.get(l).plate === id && l.placed && l.owner === start.get(l).owner);
  if (standing) churned += 1;
}
const allTaken = (world.buildings || []).filter((b) => b && b.plate && b.takenUp).length;
const takenInWindow = [...platesBefore].filter((id) => world.buildings[id - 1] && world.buildings[id - 1].takenUp).length;
info(`plates taken up in the window: ${takenInWindow} of ${platesBefore.size}`);
check(moved === 0, `a placed lot never moves (${moved} of ${kept} standing lots moved${movedList.length ? ': ' + movedList.join('; ') : ''})`);
check(churned === 0, `no plate comes up under a standing lot (${churned} re-seat take-ups; ${allTaken} plate records taken up all told)`);
check(grew > 0, `the towns still grow in the window (${grew} lots came of age or levelled in place)`);
// (the user's 12-14 correction. Limits with headroom over seed 7's first run - 0.13% of plate cells,
// 0.13% of the band dug, 0.54% filled, 0 taken up: the band's air filled is mostly debris landing,
// which the physics does, not the building code)
check(plateLost <= Math.max(10, plateKept * 0.005), `plate cells under the buildings unchanged across the level-ups (${plateLost} of ${plateKept + plateLost} changed; at most 0.5%)`);
check(dug <= band.size * 0.005 && filled <= band.size * 0.01, `the ground round the towns not dug or re-graded (dug ${dug}, filled ${filled} of ${band.size}; at most 0.5% / 1%)`);
check(takenInWindow <= 1, `plates taken up in the window stay ~0 (${takenInWindow})`);
return { checks };
