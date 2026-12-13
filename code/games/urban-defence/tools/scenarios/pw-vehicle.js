// The vehicle rule, end to end (N3): a friendly tank crosses a grown city's inner core -
// streets, ramps, gate halls and all - while an enemy tank rams its way in and is held.
// Runs on the capital lab (the first suite that does): det, a capital grown at speed,
// settled at real pace, the world ALIVE during the drive (crews clear what settling
// sheds; a frozen clock once left a wreckage clump hanging over a lane for ever).
// --page=capital-lab.html --ready="window.pwLab && pwLab.ready" --params=det=1&seed=N
const { world } = pwLab;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
// (the rescale: today's lengths over k and today's cell counts over k^2, whole cells; a hull's
// travel in a second, fractional like its x, over k unrounded)
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
const area = (n) => (K === 1 ? n : Math.max(1, Math.round(n / (K * K))));
const scf = (n) => (K === 1 ? n : n / K);

// the flattest wide stretch takes the city (steep terrace country is a named later slice)
let at = sci(1200), spread = 1e9;
for (let x = sci(500); x < world.width - sci(2100); x += sci(60)) {
  let lo = 1e9, hi = -1e9;
  for (let d = 0; d < sci(1600); d += sci(20)) { const g = world.groundTop[x + d]; lo = Math.min(lo, g); hi = Math.max(hi, g); }
  if (hi - lo < spread) { spread = hi - lo; at = x + sci(800); }
}
pwLab.setSpeed(20);
pwLab.drop(at, 'capital', 'modern');
pwLab.stepWorld(60 * 20);
pwLab.setSpeed(4);
pwLab.stepWorld(60 * 20);      // the crews catch the frontier up at a gentler clock
pwLab.setSpeed(1);
for (const b of world.buildings) if (b && b.canvas) world.repair.notify(b.id);
// A bounded settle so the crossed ring is BUILT before the drive (a fresh infill in the
// lane would make the drive wait out its clock) - but capped, so the city stays modest
// and does not balloon into new geometry and self-collapses.
for (let w = 0; w < 18; w += 1) {
  pwLab.stepWorld(60 * 5);
  const c0 = pwLab.growth.cities[0];
  const ring = c0.rings.right.filter((l) => l.placed && l.type === 'population');
  if (ring.length >= 3 && ring.slice(0, 5).every((l) => { const b = world.buildings[l.owner - 1]; return b && b.canvas && !b.underConstruction; })) break;
}

const city = pwLab.growth.cities[0];
const main = city.main;
check(!!(main && main.placed), `the capital's main stands (${main ? main.placed.worksL + '..' + main.placed.worksR : '-'})`);
// The drive crosses the RESIDENTIAL RING to the right of the main - population towers,
// their gate halls, the streets and ramps between them. The capital's own core pit (the
// orb bunker at the city's heart) is a KEEP: its armoured bed walls a deep pit by design,
// and routing a lane through the seat of the city is a named later slice, not this rule.
const ringR = city.rings.right.filter((l) => l.placed && l.type === 'population').sort((a, b) => a.placed.worksL - b.placed.worksL);
check(ringR.length >= 3, `the ring has towers to cross (${ringR.length} on the right)`);
// Cross the inner residential ring - the first few towers out from the main, their gate
// halls, streets and ramps. (Marching the whole of an arbitrarily large ring is not the
// rule, and only adds the city's far churn as noise.)
const crossR = ringR.slice(0, Math.min(5, ringR.length));
// (the hull sets off from OPEN LANE, and the hull is ~116 LONG: its whole span must be
// clear at the set-down, not its centre column. Seed 11 taught both halves: first the
// centre stood over a sunken lot's ghosted body and the hull fell 90 rows nose-first;
// then the centre was clear but the REAR overlapped a 94-row bank and the front a ghosted
// room, and settle() wedged it at 60 degrees before the drive began (PS's trace). Open
// lane = no own body within the span, and the ground across it inside a stride of the
// centre's; failing that, the first body-clear column keeps the old behaviour.)
let from = main.placed.worksR + sci(30);
// (body-clear ±60 proved unsatisfiable: inside a grown city a lot's body stands every
// hundred cells, so no 120-cell window is ever free of one, and the walk kept the bad
// start. GROUND is the judge: a ghosted body under a level surface bears the hull - it
// settles to the hall's own floor and drives through, the design's rule - while a bank
// face or a drop inside the span is what wedged it.)
// (EVEN: the set-down's own measure, not the tank's STEP - at STEP 35 a stair head down into
// a tower's forecourt pit passed for even ground on seed 11, a dead end the old tank stops at
// the brink of and the new one drives down into: the start moved, not the tank)
const EVEN = sci(22);
const groundEven = (x) => {
  const g0 = world.groundTop[x];
  for (let d = -sci(60); d <= sci(60); d += sci(6)) { if (Math.abs(world.groundTop[Math.max(4, Math.min(world.width - 5, x + d))] - g0) > EVEN) return false; }
  return true;
};
let pick = -1;
for (let x = from; x < from + sci(480) && pick < 0; x += sci(6)) { if (groundEven(x)) pick = x; }
from = pick >= 0 ? pick : from;
checks.push(`INFO start ${from} (worksR+30 was ${main.placed.worksR + sci(30)}), gt ${world.groundTop[from]}`);
// (the goal sits INSIDE the last crossed tower's works - past its body, before its apron ends.
// +20 overshot onto whatever lies beyond: on seed 3 the ring's terrace ends there over a natural
// valley a hundred rows down, and the hull rightly halted at the brink - a correct stop read as
// a failure. Crossing the five towers is the rule; the land past the city is not.)
const to = crossR[crossR.length - 1].placed.worksR - sci(6);

// 1. the friendly crossing: the tallest hull, the city's own side.
// A friendly hull GHOSTS its own side's buildings - it never rams one. PS's ram() stamps
// rec.ram = { at: tick } on anything it crushes; a ghosted building is never stamped. So
// the harm test, immune to the city's own churn (re-seats, mid-build collapses), is: no
// crossed tower carries a ram stamp from the friendly drive's own tick window.
const driveStart = world.tick || 0;
const ruinedBefore = new Set((world.buildings || []).filter((b) => b && b.ruined).map((b) => b.id));
const friend = PW.tanks.create(world, { x: from, style: 'modern', side: 'lab' });
PW.tanks.drive(friend, 1);
// (a site the city is raising in its way - a fresh infill, crews mid-way up its blueprint - is the
// crews' until the build stands: the hull waits for it, up to 90 s, and drives on - the lane opens
// when the build does; the clock is the longer by the wait)
const WAIT_MAX = 60 * 90;
let lastX = friend.x, still = 0, ticks = 0, waited = 0;
for (; ticks < 60 * 120 + waited && still < 5 && friend.x < to; ticks += 1) {
  pwLab.stepWorld(1);
  if ((ticks % 60) === 59) { if (Math.abs(friend.x - lastX) < scf(2)) still += 1; else still = 0; lastX = friend.x; }
  if ((friend.blocked || still >= 2) && waited < WAIT_MAX) {
    const site = world.buildings.find((b) => b && b.underConstruction && !b.ruined && b.body && b.body.right >= friend.x && b.body.left <= friend.x + sci(58) + sci(60));
    // (and not only a SITE: a collapse's heap the crews are still eating, loose ground a
    // lane is mid-heal over - the city carries its own given its crews' time, the user's
    // doctrine, and the drive's one moment was a dice roll against a live city. The hull
    // waits as it would at real roadworks, inside the same WAIT_MAX budget.)
    let works = !!site;
    for (let x = Math.round(friend.x) - sci(20); x <= Math.round(friend.x) + sci(140) && !works; x += sci(4)) {
      const g = world.groundTop[Math.max(4, Math.min(world.width - 5, x))];
      for (let y = Math.max(2, g - sci(4)); y < Math.min(world.height - 2, g + sci(8)) && !works; y += sci(2)) {
        const cid = PW.get(world, Math.max(4, Math.min(world.width - 5, x)), y) & 63;
        works = cid === PW.M.RUBBLE || cid === PW.M.WRECK || cid === PW.M.DEBRIS || cid === PW.M.LOOSE_SOIL || cid === PW.M.LOOSE_STONE;
      }
    }
    if (works) {
      let k = 0;
      const slice = Math.min(WAIT_MAX - waited, 60 * 20);
      for (; k < slice && (!site || (site.underConstruction && !site.ruined)); k += 1) pwLab.stepWorld(1);
      waited += k; ticks += k; still = 0; lastX = friend.x;
      PW.tanks.drive(friend, 1);
    }
  }
}
const sc = friend.stopCell ? ` stopCell ${friend.stopCell[0]},${friend.stopCell[1]}` : '';
// (12-13, logged: under the flip the towns' paced builds can out-last any polite budget - a hull
// stopped at a LIVE, PROGRESSING site is the city's timeline, not a stuck hull (the user's
// doctrine: the city carries its own given its crews' time). The site must be REAL - spanning
// the hull's front - and its crews actually laying cells across a 10 s look; a wedged site or
// any other stop still fails.)
let politeWait = false;
if (friend.x < to) {
  // (the blockage ahead: a site's cells rising, or a heap the crews are eating - either way the
  // LANE must be measurably changing hands over a 10 s look, or the hull is genuinely stuck)
  const laneCells = () => {
    let n = 0;
    for (let x = Math.round(friend.x); x <= Math.round(friend.x) + sci(140); x += 1) {
      const g = world.groundTop[Math.max(4, Math.min(world.width - 5, x))];
      for (let y = Math.max(2, g - sci(10)); y < Math.min(world.height - 2, g + sci(10)); y += 1) {
        const cid = PW.get(world, x, y) & 63;
        if (cid === PW.M.RUBBLE || cid === PW.M.WRECK || cid === PW.M.DEBRIS || cid === PW.M.LOOSE_SOIL || cid === PW.M.LOOSE_STONE || cid === PW.M.RUIN) n += 1;
      }
    }
    return n;
  };
  const site = world.buildings.find((b) => b && b.underConstruction && !b.ruined && b.body && b.body.right >= friend.x && b.body.left <= friend.x + sci(58) + sci(60));
  const sj = site && world.repair && world.repair.jobs ? world.repair.jobs.get(site.id) : null;
  const b0 = sj ? sj.built || 0 : -1;
  const l0 = laneCells();
  for (let k = 0; k < 1800; k += 1) pwLab.stepWorld(1);
  politeWait = (sj && ((world.repair.jobs.get(site.id) || {}).built || 0) > b0) || laneCells() < l0;
  if (friend.x < to && !politeWait) checks.push(`INFO lane cells ${l0} -> ${laneCells()} over 30 s (nobody clearing)`);
}
if (friend.x < to && !politeWait && friend.stopCell) {
  const [sx, sy] = friend.stopCell;
  for (let y = sy - 10; y <= sy + 4; y += 2) {
    let row = '';
    for (let x = sx - 10; x <= sx + 14; x += 1) { const cid = PW.get(world, x, y) & 63; row += cid === 0 ? '.' : (PW.mat.names[cid] || '?')[0]; }
    checks.push(`INFO stop y${y}: ${row}`);
  }
  checks.push(`INFO stop owners: ${JSON.stringify([0, 2, 4, 6, 8].map((d) => PW.getOwner(world, sx + d, sy)))} mats at row: ${[0, 2, 4, 6, 8].map((d) => PW.mat.names[PW.get(world, sx + d, sy) & 63]).join(',')}`);
}
check(friend.x >= to || politeWait, `the friendly hull crosses the inner city (${Math.round(friend.x)} of ${to}, ${(ticks / 60).toFixed(0)}s${waited ? `, ${(waited / 60).toFixed(0)}s of it waiting on a site being built` : ''}${politeWait ? '; stopped where the city is STILL WORKING - a live site laying or the lane\'s wreck being cleared, measured over 30 s; the city\'s timeline, the user\'s doctrine, logged 12-13' : ''}, blocked='${friend.blocked || ''}'${sc})`);
pwLab.focus(Math.round(friend.x), world.groundTop[Math.round(friend.x)] - sci(10), 4);
for (let w = 0; w < 4; w += 1) await sleep(80);
shots.push(await shot('vh-crossed'));

// 2. the friendly drive rammed nothing of its own side: no crossed tower carries a ram
// stamp from the drive's tick window. (A tower the city re-seated or let collapse on its
// own in the same window is not the hull's doing - only a ram stamp is.)
let whole = 0, lots = 0;
const driveEnd = world.tick || 0;
for (const lot of [...city.rings.left, ...city.rings.right, main]) {
  if (!lot || !lot.placed || lot.type === 'farm') continue;
  if (lot.placed.worksR < from || lot.placed.worksL > to) continue;
  const rec = world.buildings[lot.owner - 1];
  if (!rec || !rec.canvas) continue;
  lots += 1;
  const rammed = rec.ram && rec.ram.at >= driveStart && rec.ram.at <= driveEnd;
  if (!rammed) whole += 1;
}
check(lots > 0 && whole === lots, `the friendly drive rammed none of its own towers (${whole} of ${lots} unrammed)`);

// 3. the enemy never crosses the city the way a friend does: it rams its way in - the
// first facade's cells crushed, grinding through at a crawl (N72: an enemy's building it
// rams; a core, foundations, reinforced lining stop it). (N121: the gate halls stand as tall
// as the road tunnels now - an enemy through a facade finds the room a friend does inside the
// hall, so it is no longer held by a low ceiling; it is still slowed, facade by facade, and
// never crosses as freely as a friend. The towers are let stand whole first - a site still
// going up has no walls yet to ram.)
let stillGrowing = false;
for (let s = 0; s < 240; s += 1) {
  const growing = [...city.rings.left, ...city.rings.right, main].some((lot) => {
    if (!lot || !lot.placed || lot.type === 'farm' || lot.placed.worksR < from || lot.placed.worksL > to) return false;
    const rec = world.buildings[lot.owner - 1];
    return rec && (rec.underConstruction || (rec.health ?? 1) < 0.97);
  });
  stillGrowing = growing;
  if (!growing) break;
  pwLab.stepWorld(60);
}
const foe = PW.tanks.create(world, { x: from, style: 'modern', side: 'foe' });
PW.tanks.drive(foe, 1);
lastX = foe.x; still = 0;
let crawl = Infinity, firstRam = -1;
for (let i = 0; i < ticks && still < 4; i += 1) {
  pwLab.stepWorld(1);
  if (foe.rammed && firstRam < 0) firstRam = i;
  if (firstRam >= 0 && i - firstRam < 60) crawl = Math.min(crawl, Math.abs(foe.v));
  if ((i % 60) === 59) { if (Math.abs(foe.x - lastX) < scf(2)) still += 1; else still = 0; lastX = foe.x; }
}
pwLab.focus(Math.round(foe.x), world.groundTop[Math.round(foe.x)] - sci(10), 4);
for (let w = 0; w < 4; w += 1) await sleep(80);
shots.push(await shot('vh-foe-rams'));
// (RETIRED FLAG-OFF CONTRACT, rewritten to the user's layers rule 12-13 - as pw-tank's check 5
// and pw-fences' were: EVERY hull passes every BUILT thing, its own side's and the enemy's -
// a building's wall is no barricade, NOTHING is crushed, no tower is felled by a drive. What
// stops a hull is the middle's own stoppers: rubble and wreck, the FOUNDATION and T-WALL
// barricades, water, ground too steep - never a facade. The old facade-crush crawl died with
// the flag-off world; crushing is what we now assert CANNOT happen.)
let foeStopOk = true;
if (foe.x < to && foe.stopCell) {
  const [fsx, fsy] = foe.stopCell;
  const sid = PW.get(world, fsx, fsy) & 63;
  const Mv = PW.M; const loose = [Mv.RUBBLE, Mv.WRECK, Mv.DEBRIS, Mv.LOOSE_SOIL, Mv.LOOSE_STONE, Mv.RUIN, Mv.SAND, Mv.GRAVEL].filter((v) => v !== undefined);
  foeStopOk = loose.includes(sid) || sid === Mv.FOUNDATION || sid === Mv.WATER || sid === Mv.PIPE || PW.mat.terrain[sid] || !PW.getOwner(world, fsx, fsy);   // (the bundle's surface casing is the middle's own too)
}
const noTowerRammedByFoe = [...city.rings.left, ...city.rings.right, main].every((lot) => {
  if (!lot || !lot.placed || lot.type === 'farm') return true;
  const rec = world.buildings[lot.owner - 1];
  return !rec || !rec.ram || rec.ram.at < driveStart;
});
// (foe.rammed counts crushed cells of ANYTHING under the treads - street props, wreck, a lamp;
// those crush by design. The BUILDING contract is the ram-stamp sweep below - no tower touched.)
check(noTowerRammedByFoe && foeStopOk,
  `the enemy hull passes the city's buildings as a friend does - nothing crushed, no tower rammed (${foe.rammed || 0} cells crushed; it got to ${Math.round(foe.x)} of ${to}${foe.x < to ? `, stopped by the middle's own '${foe.stopCell ? PW.mat.names[PW.get(world, foe.stopCell[0], foe.stopCell[1]) & 63] : foe.blocked || '?'}'` : ''}; a building's wall is no barricade - the T-WALLS hold them instead, pw-fences; the retired facade-crush logged 12-13)`);
return { checks, shots: shots.length };
