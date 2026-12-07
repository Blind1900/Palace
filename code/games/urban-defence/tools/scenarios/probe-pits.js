// PS: WGM's sinkholes against the troopers' jump (the user's planned rule): for each pit (lake.sinkholes),
// its width, the water's depth at its lips (the bed either side, the columns a man takes off from), his
// reach from there; and a man sent across its lake, shore to shore, both ways: a route with a jump?
// there? fell in? (?seed= any; at the game's scale the shrunk man, at scale 1 the 25-row one)
const { world, layout } = pwApp;
const notes = [];
pwApp.setPaused(true);
if (!PW.troops) await new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = 'scripts/pw/pw-troops.js'; s.onload = resolve; s.onerror = () => reject(new Error('pw-troops')); document.head.appendChild(s); });
const U = PW.troops, M = PW.M, sci = PW.sci, sc = PW.sc, DT = 1 / 60, W = world.width, Hh = world.height, H = U.HEIGHT;
const { phase, passable } = PW.mat, POWDER = PW.PHASE.POWDER;
const water = (x) => {
  const g = world.groundTop[x];
  for (let y = Math.max(0, g - 120); y < Math.min(Hh, g + 120); y += 1) {
    const id = world.mat[y * W + x] & PW.ID_MASK;
    if (id === M.WATER) { let n = 0; while (y + n < Hh && (world.mat[(y + n) * W + x] & PW.ID_MASK) === M.WATER) n += 1; return { n, top: y }; }
    if (phase[id] >= POWDER && !passable[id]) return { n: 0, top: y };
  }
  return { n: 0, top: -1 };
};
const reachAt = (n) => { const f = 1 - U.WADE_SLOW * n / H; return Math.floor(U.WALK * f * 2 * (sc(64) / Math.sqrt((PW.SCALE && PW.SCALE.unit) || 1)) * f / (PW.GRAVITY || sc(260)) + 0.4); };
notes.push(`SCALE ${JSON.stringify(PW.SCALE)}; trooper ${H} tall, wades to ${Math.floor(U.WADE_TO * H)}, waist ${Math.floor(H / 2)}; reach dry ${reachAt(0)}, at 3/4/5/6 deep ${[3, 4, 5, 6].map(reachAt).join('/')}`);
const lakes = (layout && layout.lakes) || [];
let pits = 0;
for (const l of lakes) for (const s of l.sinkholes || []) {
  pits += 1;
  const w = s.x1 - s.x0 + 1;
  const near = [1, 2, 3, 4].map((d) => water(s.x0 - d).n), far = [1, 2, 3, 4].map((d) => water(s.x1 + d).n);
  const take = Math.max(near[0], far[0]);
  // (the lake's run of water about the pit: its shores)
  let a = s.x0, b = s.x1;
  while (a > 0 && water(a - 1).n) a -= 1;
  while (b < W - 1 && water(b + 1).n) b += 1;
  const runs = [];
  for (const dir of [1, -1]) {
    world.troops = [];
    const from = dir > 0 ? a - sci(30) : b + sci(30), to = dir > 0 ? b + sci(30) : a - sci(30);
    const t = U.create(world, { x: from + 0.5, y: world.groundTop[from] - 1, side: 'left', facing: dir });
    const r = U.goTo(world, t, to, world.groundTop[to] - 1);
    let k = 0, swam = false;
    for (; k < 60 * 60 && t.route; k += 1) { U.step(world, DT); world.tick = (world.tick || 0) + 1; swam = swam || t.swim; }
    const again = U.plan ? U.plan(world, t, { x: to, y: world.groundTop[to] - 1 }) : null;
    const st = `[end: x ${Math.round(t.x - s.x0)} from the pit, y ${Math.round(t.y - water(s.x0 - 2).top)} under the surface, swim ${t.swim}, deep ${(t.deep || 0).toFixed(2)}, onGround ${t.onGround}, lost ${!!t.lost}, arrived ${!!t.arrived}; a new plan: ${again ? `${again.legs.length} legs, reached ${again.reached}, seen ${again.seen}` : 'null'}]`;
    runs.push(`${dir > 0 ? '->' : '<-'} ${r ? (r.reached ? (r.legs.some((q) => q.mode === 'jump') ? 'jump planned' : 'walk planned') : 'NO WAY') : 'no route'}, ${Math.abs(t.x - to - 0.5) < 2 ? `there in ${(k / 60).toFixed(1)} s` : `stopped ${Math.round(t.x - (dir > 0 ? a : b))} from the shore`}${swam ? ', swam (fell in)' : ''} ${st}`);
  }
  notes.push(`pit ${s.x0}..${s.x1} (${w} wide, floor ${s.floor}) in the lake ${a}..${b}: water at its lips near ${near.join(',')} / far ${far.join(',')} -> reach ${reachAt(Math.min(take, Math.floor(U.WADE_TO * H)))} from the deeper lip; across: ${runs.join('; ')}`);
}
notes.push(`pits ${pits}`);
return { checks: notes.map((n) => 'INFO ' + n), shots: [] };
