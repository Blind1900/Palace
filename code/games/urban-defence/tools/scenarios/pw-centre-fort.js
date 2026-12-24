// THE CENTRE MOUNTAIN'S FORTRESS, stage S1 (the user's 12-22; board/CENTRE-MOUNTAIN-PLAN-wgm.md), on the game page in a watch
// match (mode=game&start=watch&det=1): four neutral blockhouses on the summit; neutral crest guns on shelves outside the outer
// pair, facing outward; a flat DROP ZONE between the inner pair, behind every gun's cone, recorded in world.helipads; the
// road's lifts owned by the blockhouses; the fortress FED while a neutral town round the middle keeps a living core - a crest
// gun lost is re-seated while fed and stays lost unfed; the mountain TAKEN once every blockhouse core is gone, said once.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match();
const G = PW.game, CF = PW.centreFort, lay = world.layout || {};
const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
const view = async (name, x, y, z) => { pwApp.focus(x, y, z); for (let t = 0; t < 6; t += 1) await sleep(100); shots.push(await shot(name)); };
if (!CF || PW.CENTRE_FORT === false) { check(false, `PW.centreFort on (${!!CF}, ${PW.CENTRE_FORT})`); return { checks, shots }; }
const MM = (lay.mountains || []).find((q) => q.centre);
if (!MM) { check(false, 'a centre massif'); return { checks, shots }; }
step(5);
// 1. the blockhouses
const posts = CF.posts(world);
check(posts.length === 4, `1. four neutral blockhouses on the summit (${posts.length}: ${posts.map((p) => `#${p.building.id}@${p.summit}${p.inner ? 'i' : 'o'}`).join(' ')})`);
const inner = posts.filter((p) => p.inner);
const sx = inner.length === 2 ? Math.round((inner[0].summit + inner[1].summit) / 2) : Math.round(MM.x);
// 2. the crest guns
const crest = (world.mounts || []).filter((q) => q.at === 'crest');
check(crest.length >= 4, `2. crest guns on the shelves outside the outer pair (${crest.length})`);
check(crest.length > 0 && crest.every((q) => q.side === 'neutral' && Math.sign(q.x - sx) === q.facing),
  `each neutral and facing outward, away from the summit (${crest.map((q) => `${Math.round(q.x)}:${q.facing > 0 ? '>' : '<'}`).join(' ')})`);
// 3. the drop zone
const pad = (world.helipads || []).find((h) => h.kind === 'drop');
check(!!pad && pad.x1 - pad.x0 + 1 >= Li(230), `3. the drop zone between the inner pair (${pad ? `${pad.x0}-${pad.x1}, ${pad.x1 - pad.x0 + 1} wide at row ${pad.y}` : 'none'})`);
if (pad) {
  let lo = Infinity, hi = -Infinity;
  for (let x = pad.x0; x <= pad.x1; x += 1) { const g = world.groundTop[x]; lo = Math.min(lo, g); hi = Math.max(hi, g); }
  check(hi - lo <= 1, `level (${hi - lo} rows of give, top row ${lo})`);
  check(crest.length > 0 && crest.every((q) => (pad.x0 - q.x) * q.facing < 0 && (pad.x1 - q.x) * q.facing < 0), 'behind every crest gun (outside its cone)');
  const lift = ((lay.labyrinth && lay.labyrinth.lifts) || []).find((L) => !L.why && L.x >= pad.x0 && L.x <= pad.x1);
  info(`the maze's middle lift ${lift ? `comes up through the pad at x${lift.x}` : 'does not reach the pad'}`);
}
// 3b. the towns' landing pads (plan section 5): one past each neutral town on the massif's side, level, paved, live
const tpads = (world.helipads || []).filter((h) => h.kind === 'pad' && !h.base);   // (the towns' pads; the sides' home pads carry a base - 3c)
const nTowns = (world.settlements || []).filter((q) => q.side === 'neutral').length;
check(tpads.length === nTowns && tpads.every((h) => h.x1 - h.x0 + 1 >= Li(190)), `3b. a landing pad past each neutral town (${tpads.length} of ${nTowns}: ${tpads.map((h) => `${h.x0}-${h.x1}@${h.y}`).join(' ')})`);
check(tpads.every((h) => { let lo = Infinity, hi = -Infinity; for (let x = h.x0; x <= h.x1; x += 1) { const g = world.groundTop[x]; lo = Math.min(lo, g); hi = Math.max(hi, g); } return hi - lo <= 1 && (PW.get(world, h.x0 + 5, h.y) & 63) === PW.M.ASPHALT; }), 'each level and paved');
step(2);
check(tpads.length > 0 && tpads.every((h) => h.live && h.town), `each live with its town standing (${tpads.map((h) => `town ${h.town} live ${h.live}`).join('; ')})`);
if (tpads[0]) await view('centre-fort-townpad', Math.round((tpads[0].x0 + tpads[0].x1) / 2), tpads[0].y - Li(20), 4);
// 3c. the sides' HOME pads (S4, 12-24): one beside each seat, laid once the seat stands, level and paved like the towns', live by the seat
const eng3 = world.capitalGrowth;
const hpads = (world.helipads || []).filter((h) => h.kind === 'pad' && h.base);
const seats = ['left', 'right'].map((side) => (eng3 && eng3.cities || []).find((q) => q.kind === 'capital' && q.faction === side && q.start)).filter(Boolean);
const padProfile = (h) => { let lo = Infinity, hi = -Infinity; const tally = {}; for (let x = h.x0; x <= h.x1; x += 1) { const g = world.groundTop[x]; lo = Math.min(lo, g); hi = Math.max(hi, g); const id = PW.get(world, x, g) & 63; const n = PW.mat.names[id] || String(id); tally[n] = (tally[n] || 0) + 1; } return { lo, hi, tally }; };
const flat = (h) => { const p = padProfile(h); return p.hi - p.lo <= 1 && (PW.get(world, h.x0 + 5, h.y) & 63) === PW.M.ASPHALT; };
check(seats.length === 2 && hpads.length === 2 && ['left', 'right'].every((s) => hpads.some((h) => h.side === s)) && hpads.every(flat) && hpads.every((h) => h.live),
  `3c. a home pad beside each side's seat, level and paved, live (${hpads.map((h) => `${h.side} ${h.x0}-${h.x1}@${h.y} base ${h.base} live ${h.live} ground ${padProfile(h).lo}-${padProfile(h).hi} top ${Object.entries(padProfile(h).tally).map(([k, v]) => k + " " + v).join("/")} at x0+5,y ${PW.mat.names[PW.get(world, h.x0 + 5, h.y) & 63]}`).join('; ') || 'none'}; seats ${seats.length})`);
if (hpads[0]) await view('centre-fort-homepad', Math.round((hpads[0].x0 + hpads[0].x1) / 2), hpads[0].y - Li(20), 4);
// 3e. PS's H5 spawn wish (12-24): a helicopter built by a side with a live home pad comes out ON the pad, at its middle, on the ground;
// the flag off, beside the base as before
{
  const lp = hpads.find((h) => h.side === 'left');
  const can = G.canDeploy(m, 'left', 'heli');
  const base = can.ok && can.from && can.from[0] ? can.from[0] : (world.buildings || []).find((b) => b && b.body && !b.ruined && !b.dismantled && b.type === 'military' && !b.underConstruction);
  if (!lp || !base || !PW.helis) check(false, `3e. a left home pad (${!!lp}), a left base (${!!base}) and PW.helis (${!!PW.helis}) to spawn from`);
  else {
    const mid = Math.round((lp.x0 + lp.x1) / 2);
    const r1 = G.spawnUnit(m, 'left', 'heli', base);
    const u1 = r1.ok ? r1.unit : null;
    const onPad = !!u1 && Math.abs(u1.x - mid) <= Li(8) && u1.x >= lp.x0 && u1.x <= lp.x1;
    if (u1) { u1.dead = true; const i = (world.helis || []).indexOf(u1); if (i >= 0) world.helis.splice(i, 1); }
    PW.HOME_PADS = false;
    const r2 = G.spawnUnit(m, 'left', 'heli', base);
    const u2 = r2.ok ? r2.unit : null;
    const beside = !!u2 && (u2.x < lp.x0 || u2.x > lp.x1);
    if (u2) { u2.dead = true; const i = (world.helis || []).indexOf(u2); if (i >= 0) world.helis.splice(i, 1); }
    PW.HOME_PADS = undefined;
    check(onPad && beside, `3e. a left helicopter spawned with the home pad live comes out on the pad at x ${u1 ? Math.round(u1.x) : '-'} (pad ${lp.x0}-${lp.x1}, middle ${mid}); the flag off, beside the base at x ${u2 ? Math.round(u2.x) : '-'} (base ${base.body.left}-${base.body.right}${can.ok ? '' : ', no bay could take it - spawned direct'})`);
  }
}
// 3d. the FORWARD hand-over (plan section 5): the town fallen, its pad lies dead; six right men on its ground make it the right's live
// forward pad; the town standing again, it is neutral and live by its core
if (tpads[0] && tpads[0].town) {
  const tp = tpads[0], tc = (eng3.cities || []).find((q) => q.id === tp.town);
  tc.fallen = true; step(2);
  const dead = !tp.live && tp.side === 'neutral';
  const men = []; for (let i = 0; i < 6; i += 1) { const x = tp.x0 + Li(20) + i * Li(8); const u = PW.troops.create(world, { x: x + 0.5, y: world.groundTop[x] - 1, side: 'right', style: 'modern', facing: 1 }); if (u) men.push(u); }
  for (let s = 0; s < 3; s += 1) { for (const u of men) { u.hp = Math.max(u.hp || 0, 1e6); u.dead = false; u.order = { type: 'hold' }; } step(1); }
  const taken = tp.side === 'right' && tp.live;
  for (const u of men) { u.dead = true; const i = world.troops.indexOf(u); if (i >= 0) world.troops.splice(i, 1); }
  tc.fallen = false; step(2);
  const back = tp.side === 'neutral' && tp.live;
  check(dead && taken && back, `3d. town ${tp.town}'s pad: fallen town -> dead and nobody's (${dead}); six right men on its ground -> the right's live forward pad (${taken}); the town standing again -> neutral and live (${back})`);
}
// 4. the lifts
const lifts = (lay.labyrinth && lay.labyrinth.lifts) || [];
const owned = lifts.filter((L) => !L.why && L.owner);
check(owned.length >= Math.min(2, lifts.filter((L) => !L.why).length), `4. the road's lifts owned by the blockhouses (${owned.length} of ${lifts.length})`);
await view('centre-fort-summit', sx, world.groundTop[sx] + Li(120), 3);
await view('centre-fort-pad', sx, world.groundTop[sx] + Li(40), 5);
// 5. fed, and a gun re-seated while fed
check(CF.fed(world) === true, `5. the fortress is FED at the start (${CF.feeders(world).length} neutral towns round the middle)`);
const keys = new Set(crest.map((q) => `m${q.id}`));
const seatedUnits = () => (world.defence || []).filter((u) => !u.dead && keys.has(u.mount));
for (let t = 0; t < 120 && seatedUnits().length < crest.length; t += 1) step(1);
const seated = seatedUnits();
check(seated.length >= 1, `6. crest turrets seated on their bases (${seated.length} of ${crest.length})`);
if (seated.length) {
  const u = seated[0], key = u.mount;
  u.dead = true; u.hp = 0;
  for (let t = 0; t < 45 && !(world.defence || []).some((q) => !q.dead && q.mount === key); t += 1) step(1);
  check((world.defence || []).some((q) => !q.dead && q.mount === key), `a crest gun lost while FED is re-seated within 45 s (${key})`);
}
// 7. unfed: the towns' cores gone
const ids = new Map((world.buildings || []).filter(Boolean).map((b) => [b.id, b]));
// (a town killed as pw-territory-fall kills one: its cores dead, its buildings ruined)
const kill = (b) => {
  const grids = [world]; if (PW.gridOf) { const g = PW.gridOf(world, b); if (g && g !== world) grids.push(g); }
  for (const g of grids) for (const c of b.cores || []) for (let dy = -16; dy <= 16; dy += 1) for (let dx = -16; dx <= 16; dx += 1) {
    if ((PW.get(g, c.x + dx, Math.round(c.y) + dy) & PW.ID_MASK) === PW.M.CORE) PW.set(g, c.x + dx, Math.round(c.y) + dy, PW.M.AIR);
  }
  for (const c of b.cores || []) { c.dead = true; }
  b.ruined = true;
};
for (const c of CF.feeders(world)) for (const b of G.buildingsOf(c, ids)) kill(b);
step(3);
check(CF.fed(world) === false, `7. both towns ruined: the fortress is UNFED (feeders ${CF.feeders(world).length})`);
check(tpads.every((h) => !h.live), `and their landing pads are dead (${tpads.map((h) => h.live).join(' ')})`);
const alive = seatedUnits();
if (alive.length) {
  const u = alive[0], key = u.mount;
  u.dead = true; u.hp = 0;
  step(70);
  check(!(world.defence || []).some((q) => !q.dead && q.mount === key), `a crest gun lost UNFED stays lost after 70 s (${key})`);
}
check(CF.taken(world) === false, `not taken while the blockhouses' cores live (${CF.state(world).alive} alive)`);
// 8. taken
for (const p of posts) kill(CF.record(world, p));
step(3);
info(`after the kill: ${posts.map((p) => { const r = CF.record(world, p); return `#${p.building.id} rec#${r && r.id} ruined ${r && r.ruined} cores ${(r && r.cores || []).length} dead ${(r && r.cores || []).filter((c) => c.dead).length} living ${!!(r && !r.ruined && G.livingCore(r, world))}`; }).join('; ')}; state ${JSON.stringify(CF.state(world)).replace(/"/g, '')}`);
check(CF.taken(world) === true, '8. every blockhouse core gone: the mountain is TAKEN');
check(!!world.centreTaken, 'and said once (world.centreTaken set by the sweep)');
check(seatedUnits().length === 0, `the crest guns silent (${seatedUnits().length} alive)`);
info(`state ${JSON.stringify(CF.state(world)).replace(/"/g, '')}`);
return { checks, shots };
