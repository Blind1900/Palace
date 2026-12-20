// ECONOMY stage 3, the WGM half (the plan's §2.3; behind PW.FARM_STORE on by default): a farm's main building keeps an SM STORE on
// its record (b.store = { sm, cap }, cap by level, kept across a level-up) for PS's farmers to unload into and the pipes to drain; a
// GROWN farm's strips reach its record (b.fields live, b.field a composite reading for farmYield - no more flat 0.5); a worldgen
// farm's own field stands. pixel-world.html?mode=game&start=test&side=left&det=1
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, eng = world.capitalGrowth;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
check(PW.FARM_STORE !== false, 'FARM_STORE is on by default');
const pre = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'left' && c.start);
if (!pre) G.placeStart(m, 'left', Math.round(world.width * 0.14));
step(2);
const cap = eng.cities.find((c) => c.kind === 'capital' && c.faction === 'left' && c.start);
check(!!cap, 'the left starting capital stands');
if (!cap) return { checks };
// 1. a farm of the left grows (the starter farms, or one seeded here), its main building stands: it has a store with the level's cap
world.stock.left.hm = 3000; world.stock.left.energy = 3000; world.stock.left.sm = 600; world.stock.left.water = 400;
let farm = null;
for (let s = 0; s < 150 && !farm; s += 1) { step(1); farm = eng.cities.find((c) => c.kind === 'farm' && c.faction === 'left' && c.main && c.main.placed && world.buildings[c.main.owner - 1] && !world.buildings[c.main.owner - 1].underConstruction); }
if (!farm) { const dir = cap.x < world.width / 2 ? -1 : 1; const r = eng.drop(cap.edge[dir < 0 ? 'left' : 'right'] + dir * PW.sc(300), 'farm', m.sides.left.style, 'left', {}); info(`a farm seeded by hand: ${r.ok ? 'ok' : r.note}`); for (let s = 0; s < 150 && !farm; s += 1) { step(1); farm = eng.cities.find((c) => c.kind === 'farm' && c.faction === 'left' && c.main && c.main.placed && world.buildings[c.main.owner - 1] && !world.buildings[c.main.owner - 1].underConstruction); } }
check(!!farm, `a farm of the left stands (${farm ? `#${farm.id} at ${farm.x} level ${farm.level}` : 'none in 300 s'})`);
if (!farm) return { checks };
step(3);
let b = world.buildings[farm.main.owner - 1];
const capOf = (lv) => 80 + 20 * Math.min(4, Math.max(0, lv - 1));
// (the cap is the farmhouse DRAWN - its lot's level, two over the city's at a level-up: the canvas's storage capacity)
const drawnCap = (rec) => (rec.storage && rec.storage[0] && rec.storage[0].capacity) || 0;
check(!!b.store && b.store.cap === drawnCap(b) && b.store.cap >= capOf(farm.level) && b.store.sm >= 0, `1. its main building keeps a store (sm ${b.store && b.store.sm}, cap ${b.store && b.store.cap} = the farmhouse's ${drawnCap(b)}, at least the level's ${capOf(farm.level)})`);
const cap0 = b.store.cap;
// 2. the grown farm's strips reach the record: b.fields live, b.field a composite with the strips' columns summed
for (let s = 0; s < 120 && !(farm.fields && farm.fields.some((f) => f.columns > 0)); s += 1) step(1);
step(3);
b = world.buildings[farm.main.owner - 1];
const strips = (farm.fields || []).filter((f) => f.columns > 0);
const cols = strips.reduce((s, f) => s + f.columns, 0);
check(strips.length > 0 && b.fields === farm.fields, `2. the farm's ${strips.length} strips are on its record - the city's live list itself (b.fields ${Array.isArray(b.fields) ? b.fields.length : '-'})`);
// (the composite is re-read every 2 s: a strip sown since - a whole new strip of 28 columns on s7 - may put it up to a fifth behind the live sum)
check(!!b.field && b.field.composite && b.field.columns >= cols * 0.8 && b.field.columns <= cols && b.field.alive <= cols && b.field.growth > 0 && b.field.growth <= 1, `the composite b.field reads them (columns ${b.field && b.field.columns} of ${cols}, alive ${b.field && b.field.alive}, growth ${b.field && b.field.growth && b.field.growth.toFixed(2)})`);
// 3. farmYield reads it now (no flat 0.5): through the pipes' farmRate if PS exposes it, else by the same formula
const yieldOf = (world.pipes && world.pipes.farmRate) ? world.pipes.farmRate(b.id) : null;
if (yieldOf !== null) info(`pipes.farmRate(${b.id}) = ${yieldOf}`); else info('pipes.farmRate not exposed on this head (PS\'s farmers add it); the composite is what farmYield reads');
// 4. the store survives a level-up (the record is re-targeted): sm kept, cap raised
b.store.sm = 37;
// (PS's drain feeds the line from the store meanwhile and its farmers unload into it: the store object keeps a ledger - in, out -
// so the same object across the level-up, and sm = 37 + in - out, is what survival means)
const st0 = b.store, in0 = st0.in || 0, out0 = st0.out || 0;
const lv0 = farm.level;
const up = G.upgrade(m, 'left', farm);
for (let s = 0; s < 90 && up.ok; s += 1) { step(1); const bb = world.buildings[farm.main.owner - 1]; if (bb && !bb.underConstruction && !bb.accrete) break; }
step(3);
b = world.buildings[farm.main.owner - 1];
const expect = 37 + ((b.store && b.store.in) || 0) - in0 - (((b.store && b.store.out) || 0) - out0);
check(up.ok && farm.level === lv0 + 1 && b.store === st0 && Math.abs(b.store.sm - expect) <= 0.01 && b.store.cap === drawnCap(b) && b.store.cap > cap0, `4. the store survives a level-up as the same object (${up.ok ? `level ${lv0} -> ${farm.level}` : up.note}; sm ${b.store && b.store.sm.toFixed(2)} = 37 + ${(((b.store && b.store.in) || 0) - in0).toFixed(2)} in - ${(((b.store && b.store.out) || 0) - out0).toFixed(2)} out; cap ${cap0} -> ${b.store && b.store.cap}, the farmhouse's ${drawnCap(b)})`);
// 5. a worldgen farm's own field stands untouched (towns=0 here: none to test unless adopted)
const wg = world.buildings.find((q) => q && q.type === 'farm' && q.field && !q.field.composite);
info(`worldgen farms with their own field: ${wg ? 'present, untouched' : 'none in this world (start=test)'}`);
return { checks };
