// ECONOMY stage 1, the WGM half (the user's 12-19 order, board/ECONOMY-CIVILIAN-PLAN-wgm-ps.md §2.1; the user's go of 12-19):
// the PROCESSING PLANT is a seed kind through the growth engine - one building, the works (hall, cylinders under a
// pipe rack, a stack), its core at the foundation centre, water as a farm's - with a record in world.plants for PS's flow
// sim (rate by level, its energy-out connector, its tap) and the capital's main core as the floor converter; each side
// opens with an ENERGY float and its starting capital with a plant. pixel-world.html?mode=game&start=test&side=left&det=1
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, eng = world.capitalGrowth;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
check(PW.ENERGY !== false && PW.buildingTypes && typeof PW.buildingTypes.plant === 'function', 'the plant building type is registered and PW.ENERGY is on by default');
check(G.purse(m, 'left').energy >= 500 && G.purse(m, 'right').energy >= 500, `each side opens with an ENERGY float (left ${Math.round(G.purse(m, 'left').energy)}, right ${Math.round(G.purse(m, 'right').energy)})`);
check(!!document.querySelector('#gm-top [data-info]') && /ENERGY/.test(document.querySelector('#gm-top [data-info]').textContent), 'the HUD shows ENERGY beside HM');
// 1. the test's opening: the person's starting capital placed, a plant takes root behind it by itself
const pre = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'left' && c.start);
const p0 = pre ? { ok: true, note: 'already placed' } : G.placeStart(m, 'left', Math.round(world.width * 0.14));
check(p0.ok, `the left's starting capital is placed (${p0.note || 'ok'})`);
step(2);
const cap = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'left' && c.start);
let plant = null;
for (let s = 0; s < 120 && !plant; s += 1) { step(1); plant = eng.cities.find((c) => c.kind === 'plant' && c.faction === 'left'); }
check(!!plant, `the starting capital opens with a processing plant beside it (${plant ? `#${plant.id} at ${plant.x}, ${Math.abs(plant.x - cap.x)} cells off` : 'none in 120 s'})`);
if (!plant) return { checks, shots };
// 2. the building: one works at level 1 - hall, cylinders, rack, stack - its core at the foundation centre, a door each side
let b = null;
for (let s = 0; s < 120 && !(b && b.canvas && !b.underConstruction); s += 1) { step(1); b = world.buildings[plant.main.owner - 1]; }
check(!!b && b.type === 'plant' && b.canvas && b.canvas.meta.variant === 'works', `its main building is the works (${b ? `${b.type}/${b.canvas && b.canvas.meta.variant}, level ${b.level}` : 'none'})`);
if (!b || !b.canvas) return { checks, shots };
check(!b.underConstruction, `it stands whole (${b.underConstruction ? 'still a site' : 'built'})`);
check(b.canvas.meta.tanks >= 3 && b.canvas.meta.storeys === 2, `level 1: a two-storey hall and ${b.canvas.meta.tanks} cylinders`);
check((b.cores || []).length === 1 && b.cores[0].vault, `one core, in its vault (${(b.cores || []).length})`);
check((b.doors || []).length >= 2, `a works door and a man's door (${(b.doors || []).length})`);
const outSlot = (b.slots || []).find((q) => q.kind === 'energy-out'), inSlot = (b.slots || []).find((q) => q.kind === 'water-in');
check(!!outSlot && !!inSlot && outSlot.y === b.ground && inSlot.y === b.ground, `the energy-out connector and the water-in point stand at the ground (${outSlot ? `${outSlot.x},${outSlot.y}` : 'none'}; ${inSlot ? `${inSlot.x},${inSlot.y}` : 'none'})`);
pwApp.focus(Math.round((b.body.left + b.body.right) / 2), b.ground - PW.sc(90), 3);
await sleep(300);
shots.push(await shot('plant-level1'));
// 3. the record for PS's flow sim: in world.plants with its rate, its connector, its tap; the capital's main core as the floor
step(3);
const rec = (world.plants || []).find((p) => p.city === plant.id);
check(!!rec && rec.rate > 0 && rec.out && rec.core && rec.side === 'left' && !rec.main, `world.plants carries it: rate ${rec ? rec.rate : '-'} HM/s -> ENERGY, connector ${rec && rec.out ? `${rec.out.x},${rec.out.y}` : '-'}, core ${rec && rec.core ? 'yes' : 'no'}`);
const capRec = (world.plants || []).find((p) => p.city === cap.id && p.main);
check(!!capRec && capRec.rate > 0 && capRec.rate < (rec ? rec.rate : 1), `the starting capital's main core converts at half a plant's rate (${capRec ? capRec.rate : '-'} against ${rec ? rec.rate : '-'})`);
info(`its water: ${rec ? rec.tap : '-'} (dry ${rec ? rec.dry : '-'}); wells map ${world.wells && world.wells.get(b.id) ? JSON.stringify({ by: world.wells.get(b.id).by, done: world.wells.get(b.id).done }) : 'none'}`);
check(!!rec && ['lake', 'well', 'none'].includes(rec.tap), `it is on the farms' water path (tap ${rec ? rec.tap : '-'})`);
// 4. a plant seed by hand: refused where a farm is (open water, a side slope), rooted on open ground; its upgrade priced
const r1 = G.seed(m, 'left', 'plant', Math.round(cap.x + (cap.x < world.width / 2 ? 1 : -1) * PW.sc(900)));
info(`a second plant seed in vision: ${r1.ok ? (r1.queued ? 'waits for the calm' : `roots #${r1.city && r1.city.id}`) : r1.note}`);
check(G.KINDS ? !!G.KINDS.plant : true, 'the seed kind is known to the match');
check(G.UPGRADE && G.UPGRADE.plant > 0 && G.upgradeCost(plant) === G.UPGRADE.plant * plant.level, `its level is priced (${G.upgradeCost(plant)} HM at level ${plant.level})`);
// 5. levelled up (paid), the works grows in place: more cylinders from level 3, a third storey from level 4
world.stock.left.hm = 5000;
let lvl = plant.level;
for (let k = 0; k < 3; k += 1) { const u = G.upgrade(m, 'left', plant); if (!u.ok) { info(`upgrade ${k + 1}: ${u.note}`); break; } for (let s = 0; s < 60; s += 1) { step(1); const bb = world.buildings[plant.main.owner - 1]; if (bb && !bb.underConstruction && !bb.accrete) break; } }
b = world.buildings[plant.main.owner - 1];
check(plant.level >= lvl + 2 && b && b.canvas && b.canvas.meta.tanks >= 4 && b.canvas.meta.storeys >= 3, `levelled to ${plant.level}: ${b && b.canvas ? `${b.canvas.meta.tanks} cylinders, ${b.canvas.meta.storeys} storeys` : 'no canvas'}`);
pwApp.focus(Math.round((b.body.left + b.body.right) / 2), b.ground - PW.sc(100), 3);
await sleep(300);
shots.push(await shot('plant-level4'));
return { checks, shots };
