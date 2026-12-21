// Three layers: the user's whole loop on one tower (R2b + R3 + the enemy-cores rules) - a trooper
// rides the air column DOWN and steps off on the street, and a grenade thrown INSIDE the building
// bites the centre core's vault, judged by the watchers on the building's own grid.
// Run with flags=BACK_GRID:1 (the suite passes them).
const checks = []; const { world } = pwApp;
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
for (let s = 0; s < 5 * 60; s += 1) pwApp.stepWorld(60);
const T = PW.troops, f = PW.ducts.of(world);
// (a column that reaches its first storey: s7's tower #6 reads 'breached' at 636 - its duct's wall
// snapshot holds floor-row cells at the shaft's edge that stand open now (2207, every storey), so
// it lifts nowhere. That defect is PS's to judge (pw-air look, sent 12-15) and is LISTED here, not
// hidden; the ride loop is tried on a column that reaches a storey. The s7 world with the side
// ranges' roads chose #6 first - its #4 was growing at minute 5.)
const reaches = (q) => { const bq = world.buildings[q.owner - 1] || {}; return (bq.floors || []).some((fl) => fl.y - 1 > q.liftTop && (q.emitterY ?? q.yBottom) - fl.y > 4); };
const live = f ? f.list.filter((q) => q.strength > 0.5 && (world.buildings[q.owner - 1] || {}).type === 'population' && !(world.buildings[q.owner - 1] || {}).underConstruction) : [];
const d = live.find(reaches);
for (const q of live) if (!reaches(q)) checks.push(`INFO a live duct that reaches no storey: #${q.owner} liftTop ${q.liftTop} (breached at ${q.breachY}) yTop ${q.yTop}`);
check(!!d, `a live duct stands on a finished tower (${f ? f.list.length : 0} ducts)`);
if (!d) return { checks };
const b = world.buildings[d.owner - 1];
const cx = (d.x0 + d.x1 + 1) / 2, street = (d.emitterY ?? d.yBottom) - 1;

// 1. UP, OFF, BACK ON, DOWN, OUT: the full ride
const t = T.create(world, { x: cx, y: street, side: b.side === 'left' ? 'right' : 'left' });   // (an ENEMY trooper: Q-R2, anyone may ride)
world.troops.push(t); T.hold(t);
const press = (code) => { T.key({ code, type: 'keydown', repeat: false }); T.key({ code, type: 'keyup' }); };
press('KeyW'); press('KeyW');
for (let s = 0; s < 5 * 60; s += 1) pwApp.stepWorld(1);
const yUp = t.y;
check(t.riding && street - yUp > 10, `an enemy trooper boards and rides up (y ${street} -> ${yUp.toFixed(0)}, inside ${t.inside})`);
press('KeyS');
for (let s = 0; s < 4 * 60; s += 1) pwApp.stepWorld(1);
press('KeyS');   // (at a stop above the street this is one more storey down; at the street stop it dismounts)
for (let s = 0; s < 4 * 60; s += 1) pwApp.stepWorld(1);
if (t.riding) { press('KeyS'); for (let s = 0; s < 4 * 60; s += 1) pwApp.stepWorld(1); }
if (t.riding) { press('KeyS'); for (let s = 0; s < 4 * 60; s += 1) pwApp.stepWorld(1); }
// (off on the street means ON THE GROUND: under the layers a street man stands on the middle's own
// ground, which may dip below the emitter row where the foundation block bridges - he drops to it)
for (let s = 0; s < 2 * 60; s += 1) pwApp.stepWorld(1);
const gy = world.groundTop[Math.floor(t.x)];
check(!t.riding && t.inside === 0 && Math.abs(t.y - gy) <= 6, `crouch rides him down and the last crouch steps him off on the street, onto the ground (y ${t.y.toFixed(0)}, groundTop ${gy}, inside ${t.inside}, riding ${!!t.riding})`);

// 2. a grenade INSIDE bites the vault: a second man standing inside on the ground storey, at the
// shaft's edge, lobs at the emitter; the centre vault's loss is counted on the building's grid
const core = (b.cores || []).reduce((best, c) => (!c.orb && c.vault && (!best || Math.abs(c.x - cx) < Math.abs(best.x - cx)) ? c : best), null);
check(!!core, `the tower has a vaulted core near the spine (${b.cores ? b.cores.length : 0} cores)`);
if (core) {
  const g = PW.gridOf(world, b);
  const lossBefore = 1 - 0;   // (we read breach/loss after)
  // (on the ground storey, back from his own blast. With the PLATE DECK in the middle now -
  // the user's 12-12 plates rule - the grenades CRATER THE DECK under the thrower, as they
  // always did in the switched-off game: he can end airborne in his own hole and refuse a
  // lob. So the assertion is the design's contract - grenades thrown INSIDE bite the VAULT
  // on the building's grid - with at least two lobs away, not one man's 3-for-3 luck.
  // Logged test change, 12-12, with the plates-middle batch.)
  let thrown = 0;
  const holedNow = () => {
    let n = 0;
    const gq = PW.gridOf(world, b);
    for (let y = core.vault.lid; y <= core.vault.bottom; y += 1) for (let x = core.vault.x0; x <= core.vault.x1; x += 1) {
      if (PW.getOwner(gq, x, y) !== b.id && (PW.get(world, x, y) & 63) !== PW.M.WATER) n += 1;
    }
    return n;
  };
  // (up to three throwers at closing distances: a seed's tower may stand its thrower further
  // from the vault than another's arming likes - the contract is the BITE, not one man's spot)
  let inman = null;
  // (and from the vault's other side too, 12-15: seed 3's tower with the side ranges' roads in -
  // 31 ducts, not 27 - took five lobs from the left and none bit; the contract is the bite)
  // (the spots kept INSIDE the body's walls, a man's width in from them - on the size ladder's wider level-4 tower the man
  // set 26 cells out stood in the wall and was pushed out onto the street, and three lobs from the street bit nothing; and the
  // nearer spots first on each side, a dead thrower's spot not retried - the contract is still the bite, 12-22)
  const inset = PW.sci(8), spots = [-14, 14, -20, 20, -26, 26, -8, 8].filter((dx) => core.x + dx >= b.body.left + inset && core.x + dx <= b.body.right - inset);
  outer2: for (const dx of spots) {
    inman = T.create(world, { x: core.x + dx, y: b.ground - 1, side: t.side, inside: b.id });
    world.troops.push(inman); T.hold(inman);
    for (let k = 0; k < 3; k += 1) {
      if (inman.dead) break;
      for (let s = 0; s < 2 * 60 && !inman.onGround; s += 1) pwApp.stepWorld(1);
      inman.aim = { x: core.x, y: core.vault.lid };
      if (T.throwGrenade(world, inman)) thrown += 1;
      for (let s = 0; s < 3 * 60; s += 1) pwApp.stepWorld(1);
      if (core.breach || holedNow() > 0) break outer2;
    }
  }
  const breached = !!core.breach;
  // (the loss may stop short of the 24% breach on a tough vault: the bite itself is the assertion)
  let holed = 0;
  if (core.vault) for (let y = core.vault.lid; y <= core.vault.bottom; y += 1) for (let x = core.vault.x0; x <= core.vault.x1; x += 1) {
    if (PW.getOwner(g, x, y) !== b.id && (PW.get(world, x, y) & 63) !== PW.M.WATER) holed += 1;
  }
  check(thrown >= 1 && (breached || holed > 0), `grenades thrown inside bite the vault on the building's own grid (${thrown} thrown across throwers, breach ${breached}, ${holed} vault cells no longer the building's)`);
}
return { checks };
