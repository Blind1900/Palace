// ECONOMY stage 6, the WGM half (the plan's §2.6; behind PW.VEHICLE_BAYS on by default): a military building builds its vehicles ONE
// AT A TIME in its bay - the hull's HM at the order, the build drawing ENERGY over its time, a queue three deep, starved of ENERGY it
// stands - and a trooper who walked into the base (PS's civilians, b.troops) costs no HM. With the switch off a vehicle comes out at
// once, as before. pixel-world.html?mode=game&start=versus&side=left&det=1&towns=1&flags=OFFERS:0
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const m = pwApp.match(), G = PW.game;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
const S = world.stock.left;
const tanks = () => (world.tanks || []).filter((u) => !u.dead && u.side === 'left').length;
const mechs = () => (world.mechs || []).filter((u) => !u.dead && u.side === 'left').length;
const troopers = () => (world.troops || []).filter((u) => !u.dead && u.side === 'left').length;
check(PW.VEHICLE_BAYS !== false && PW.ENERGY !== false, 'VEHICLE_BAYS (and ENERGY) on by default');
step(2);
for (const b of G.bases(m, 'left')) b.level = Math.max(b.level || 1, 5);   // (a mech needs level 5)
S.hm = 3000; S.sm = 600; S.energy = 300; S.water = 400;
const K = G.UNIT_KINDS;
// 1. a tank ORDERED: queued, HM paid at once, no tank yet, the bay building it
const t0 = tanks(), hm0 = S.hm, sm0 = S.sm;
const r1 = G.deploy(m, 'left', 'tank');
check(r1.ok && r1.queued, `1. a tank is ordered into a bay (${r1.ok ? (r1.queued ? `queued at base #${r1.bay}, ${r1.ahead} ahead` : 'deployed at once!') : r1.note})`);
check(Math.round(hm0 - S.hm) === K.tank.hm && Math.round(sm0 - S.sm) === 0, `the hull's HM is paid at the order (${Math.round(hm0 - S.hm)} HM), no SM (${Math.round(sm0 - S.sm)})`);
step(1);
const base = world.buildings[(r1.bay || 0) - 1];
const bay = base && base.bay;
check(!!bay && !!bay.building && bay.building.kind === 'tank' && tanks() === t0, `the bay is building it (kind ${bay && bay.building && bay.building.kind}, progress ${bay && bay.building && bay.building.progress.toFixed(2)}); no tank yet (${tanks()})`);
// 2. it comes out after its time, the build having drawn ENERGY = the old SM figure
const e0 = S.energy;
let t = 1;
for (; t < 60 && tanks() === t0; t += 1) step(1);
check(tanks() === t0 + 1 && t >= G.BAY_SECS.tank - 2 && t <= G.BAY_SECS.tank + 6, `2. the tank comes out after about ${G.BAY_SECS.tank} s (${t} s)`);
check(e0 - S.energy >= K.tank.sm * 0.9 - 2, `the build drew about ${K.tank.sm} ENERGY (${(e0 - S.energy).toFixed(1)}; income meanwhile)`);
check(!bay.building, `the bay is free again (${bay.building ? 'still building' : 'empty'})`);
// 3. the queue: three orders queue, a fourth is refused
// (orders pinned to THIS base: the side's other bases have bays of their own)
const rs = [G.deploy(m, 'left', 'tank', base), G.deploy(m, 'left', 'tank', base), G.deploy(m, 'left', 'tank', base)];
step(0.5);
const r4 = G.deploy(m, 'left', 'tank', base);
const depth = (bay.building ? 1 : 0) + bay.queue.length;
info(`orders: ${rs.map((r) => (r.ok ? (r.queued ? 'queued' : 'now') : r.note)).join(', ')}; fourth: ${r4.ok ? 'taken' : r4.note}; depth ${depth}`);
check(rs.every((r) => r.ok && r.queued) && depth === 3, `3. three orders fill the bay's queue (depth ${depth} of ${G.BAY_QUEUE})`);
check(!r4.ok && /full/.test(r4.note), `a fourth is refused (${r4.ok ? 'taken' : r4.note})`);
// 4. starved of ENERGY the build stands; fed, it goes on
S.energy = 0;
const p0 = bay.building ? bay.building.progress : 0;
step(8);
const p1 = bay.building ? bay.building.progress : 1;
check(bay.building && bay.building.stalled && p1 - p0 < 0.05, `4. with no ENERGY the build stands (progress ${p0.toFixed(2)} -> ${p1.toFixed(2)}, stalled ${bay.building && bay.building.stalled})`);
S.energy = 500;
step(8);
const p2 = bay.building ? bay.building.progress : 1;
check(p2 > p1 + 0.2 || !bay.building, `fed again it goes on (progress ${p1.toFixed(2)} -> ${bay.building ? p2.toFixed(2) : 'done'})`);
// 5. a walked-in trooper costs no HM
bay.queue.length = 0;
base.troops.n = 2;
const hm1 = S.hm, tr0 = troopers();
const r5 = G.deploy(m, 'left', 'trooper', base);
check(r5.ok && !r5.queued && troopers() === tr0 + 1 && Math.round(hm1 - S.hm) === 0 && base.troops.n === 1, `5. a trooper who walked in comes out free (${r5.ok ? `HM ${Math.round(hm1 - S.hm)}, slots ${base.troops.n} left` : r5.note})`);
// 6. a group: its men now, its tank into the bay
S.hm = 3000; S.sm = 600; S.energy = 500; bay.queue.length = 0;
const mk0 = tanks(), trA = troopers();
const g = G.deployGroup(m, 'left', 'assault', base);
step(0.5);
check(g.ok && g.queued >= 1 && troopers() > trA && tanks() === mk0, `6. an assault wave: its men out now (${troopers() - trA}), its ${g.queued || 0} vehicle(s) into the bay (tanks still ${tanks()})`);
// 7. the switch off: a mech comes out at once, paid in HM + SM
PW.VEHICLE_BAYS = false;
const mk1 = mechs(), hm2 = S.hm, sm2 = S.sm;
const r7 = G.deploy(m, 'left', 'mech', base);
check(r7.ok && !r7.queued && mechs() === mk1 + 1 && Math.round(hm2 - S.hm) === K.mech.hm && Math.round(sm2 - S.sm) === K.mech.sm, `7. with VEHICLE_BAYS off a mech deploys at once for HM + SM (${r7.ok ? `${Math.round(hm2 - S.hm)} + ${Math.round(sm2 - S.sm)}` : r7.note})`);
PW.VEHICLE_BAYS = undefined;
return { checks };
