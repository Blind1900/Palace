// ECONOMY stage 2 (the user's 12-19 approval; board/ECONOMY-CIVILIAN-PLAN-wgm-ps.md §2.2; behind PW.ENERGY_PRICES on by default):
// a POPULATION, MILITARY or FARM city's growth - its lots, its levels, the crews raising them - is paid in ENERGY (1 for 1 HM of
// the old price); the processing PLANT stays on HM. Short of ENERGY a town grows nothing new, but nothing standing decays.
// pixel-world.html?mode=game&start=test&side=left&det=1
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, eng = world.capitalGrowth;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
const S = world.stock.left;
check(PW.ENERGY !== false && PW.ENERGY_PRICES !== false, 'ENERGY and ENERGY prices are on by default');
const pre = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'left' && c.start);
if (!pre) G.placeStart(m, 'left', Math.round(world.width * 0.14));
step(2);
const cap = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'left' && c.start);
check(!!cap, 'the left starting capital stands');
if (!cap) return { checks };
const lots = (c) => [c.main, ...c.rings.left, ...c.rings.right].filter((l) => l && l.placed).length;
const standing = () => world.buildings.filter((b) => b && b.canvas && !b.ruined && !b.dismantled && (b.faction ?? b.side) === 'left').length;
// 1. starved of ENERGY, rich in HM: the capital appends no lot in 60 s (blocked 'upkeep'), and HM is not spent on them
S.energy = 0; S.hm = 5000; S.sm = 600; S.water = 400;
eng.manual = true;   // (a match: levels are bought by hand - the appends and the crews are what ENERGY pays here)
const lots0 = lots(cap), hm0 = S.hm, stand0 = standing();
// (STARVED the whole minute: held at 0 each second - the side's own plant makes ENERGY meanwhile, some 0.7 a second, and set to 0 once
// the stock was back over a lot's price by 55 s on s7 with S2's garrison shifting the world's timing: the capital bought a lot, rightly)
for (let s = 0; s < 60; s += 1) { S.energy = 0; step(1); }
check(lots(cap) === lots0, `1. with 0 ENERGY and ${hm0} HM the capital appends no lot in 60 s (${lots0} -> ${lots(cap)}; blocked ${cap.blocked.left || '-'} / ${cap.blocked.right || '-'})`);
check(S.hm >= hm0 - 60, `and its HM is not spent on growth (${hm0} -> ${Math.round(S.hm)})`);
check(standing() >= stand0, `2. nothing standing decays for want of ENERGY (${stand0} -> ${standing()} buildings)`);
// 3. given ENERGY, it grows - and pays in ENERGY
S.energy = 600;
const e0 = S.energy;
let grew = false, paid = 0;
// (what it pays is read in the second the lot is bought: its plant makes ENERGY all the while, some 0.7 a second, and read 10 s on, the
// stock had nearly made the price back - 600 -> 593 on s7 with S2's timing)
for (let s = 0; s < 120 && !grew; s += 1) { const eb = S.energy; step(1); if (lots(cap) > lots0) { grew = true; paid = eb - S.energy; } }
check(grew, `3. with 600 ENERGY the capital appends a lot (${lots0} -> ${lots(cap)} in ${grew ? 'under 120 s' : '120 s: none'})`);
check(paid > 5, `and pays for it in ENERGY (${Math.round(paid)} in the second it is bought; ${e0} -> ${Math.round(S.energy)})`);
// 4. the PLANT stays on HM: its level is bought with HM, not ENERGY (the lab's own level-up path)
const plant = eng.cities.find((c) => c.kind === 'plant' && c.faction === 'left');
if (plant) {
  for (let s = 0; s < 90 && !(world.buildings[plant.main.owner - 1] && !world.buildings[plant.main.owner - 1].underConstruction); s += 1) step(1);
  S.energy = 0; S.hm = 5000;
  const lv0 = plant.level, hmP = S.hm;
  const up = G.upgrade(m, 'left', plant);
  check(up.ok && plant.level === lv0 + 1 && S.hm < hmP && S.energy === 0, `4. the plant's level is bought on HM alone (${up.ok ? `level ${lv0} -> ${plant.level}` : up.note}, HM ${hmP} -> ${Math.round(S.hm)}, ENERGY ${Math.round(S.energy)})`);
} else info('4. no plant of the left to test (the opening plant did not root here)');
// 5. the crews: a damaged population building's repair draws ENERGY, not HM
// (a tower past its free first build - a newborn's whole body is paid by its lot and draws no stock)
const tower = world.buildings.find((b) => b && b.canvas && b.type === 'population' && (b.faction ?? b.side) === 'left' && !b.underConstruction && !b.buildFree && !b.ruined && b.body);
if (tower) {
  const g = PW.gridOf ? PW.gridOf(world, tower) : world;
  let cut = 0;
  for (let y = tower.body.top + 4; y < tower.body.top + 24 && cut < 400; y += 1) for (let x = tower.body.left + 6; x <= tower.body.right - 6; x += 1) { if (PW.getOwner(g, x, y) === tower.id && (PW.get(g, x, y) & 63) !== PW.M.CORE) { PW.set(g, x, y, PW.M.AIR); cut += 1; } }
  if (world.repair && world.repair.notify) world.repair.notify(tower.id);
  S.energy = 300; S.hm = 300;
  const e1 = S.energy, h1 = S.hm, drawn0 = world.repair.stats.energyFromStock || 0;
  let drawn = 0;
  for (let t = 0; t < 120 && drawn <= 0; t += 1) { step(1); drawn = (world.repair.stats.energyFromStock || 0) - drawn0; }
  const job = world.repair.jobs && world.repair.jobs.get(tower.id);
  info(`the mend: job ${job ? `waiting ${job.waiting || '-'} pool ${job.pool == null ? '-' : job.pool.toFixed(1)} heap ${Math.round(job.heapCredit || 0)}` : 'none'}; buildFree ${tower.buildFree}`);
  check(cut > 0 && drawn > 0 && S.energy < e1 && S.hm >= h1 - 5, `5. the crews mend a tower (${cut} cells cut) drawing ENERGY (${drawn} units; ENERGY ${e1} -> ${Math.round(S.energy)}, HM ${h1} -> ${Math.round(S.hm)})`);
} else info('5. no standing population building of the left to wound');
// 6. ENERGY:0 / ENERGY_PRICES:0: the old HM path (read by the switches alone - the flags are the suite runner's)
info(`switches: ENERGY ${PW.ENERGY} ENERGY_PRICES ${PW.ENERGY_PRICES}`);
return { checks };
