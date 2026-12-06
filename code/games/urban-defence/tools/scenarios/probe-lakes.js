// PS: the surface lakes' water depth on the generated world - each column's first run of water going
// down from the open air (before any solid), the deepest per lake (layout.lakes), and the whole map's
// water columns by depth; against the trooper's height and his wade/swim rows
const { world, layout } = pwApp;
const notes = [];
pwApp.setPaused(true);
if (!PW.troops) await new Promise((resolve, reject) => { const s = document.createElement('script'); s.src = 'scripts/pw/pw-troops.js'; s.onload = resolve; s.onerror = () => reject(new Error('pw-troops')); document.head.appendChild(s); });
const W = world.width, H = world.height, M = PW.M, { phase, passable } = PW.mat, POWDER = PW.PHASE.POWDER;
const solid = (id) => phase[id] >= POWDER && !passable[id];
const depthAt = (x) => {
  const g = world.groundTop[x];
  for (let y = Math.max(0, g - 120); y < Math.min(H, g + 120); y += 1) {
    const id = world.mat[y * W + x] & PW.ID_MASK;
    if (id === M.WATER) { let n = 0; while (y + n < H && (world.mat[(y + n) * W + x] & PW.ID_MASK) === M.WATER) n += 1; return n; }
    if (solid(id)) return 0;
  }
  return 0;
};
const lakes = (layout && layout.lakes) || [];
notes.push(`scale ${JSON.stringify(PW.SCALE)}; trooper ${PW.troops.HEIGHT} tall; ${lakes.length} lakes; a lake record: ${lakes[0] ? JSON.stringify(lakes[0]).slice(0, 300) : '-'}`);
const depths = new Int32Array(W);
for (let x = 0; x < W; x += 1) depths[x] = depthAt(x);
// (each run of wet columns: its width and deepest)
let x = 0;
const pools = [];
while (x < W) {
  if (!depths[x]) { x += 1; continue; }
  let most = 0, x0 = x;
  while (x < W && depths[x]) { most = Math.max(most, depths[x]); x += 1; }
  pools.push(`${x0}-${x - 1} (${x - x0} wide, deepest ${most})`);
}
notes.push(`surface water runs: ${pools.join('; ')}`);
// (the sinkholes - WGM's lake.sinkholes records, deep by design: a column within one is the legal exception;
// any other column deeper than the trooper wades - his chest, PW.troops.WADE_TO of his height - is a fault)
const pits = [];
for (const l of lakes) for (const s of l.sinkholes || []) pits.push(s);
notes.push(`sinkholes ${pits.length}; a record: ${pits[0] ? JSON.stringify(pits[0]).slice(0, 200) : '-'}`);
const inPit = (x) => pits.some((s) => { const a = s.x0 ?? (s.x - (s.half ?? (s.w ?? s.width ?? 0) / 2)), b = s.x1 ?? (s.x + (s.half ?? (s.w ?? s.width ?? 0) / 2)); return x >= Math.floor(a) - 1 && x <= Math.ceil(b) + 1; });
const chest = PW.troops ? Math.floor((PW.troops.WADE_TO || 0.75) * PW.troops.HEIGHT) : 0;
const over = [];
for (let x = 0; x < W; x += 1) if (depths[x] > chest && !inPit(x)) over.push(`${x}:${depths[x]}`);
notes.push(`columns deeper than his chest (${chest}) outside the sinkholes: ${over.length}${over.length ? ` - ${over.slice(0, 20).join(' ')}` : ''}`);
const hist = new Map();
for (let x = 0; x < W; x += 1) if (depths[x]) hist.set(depths[x], (hist.get(depths[x]) || 0) + 1);
notes.push(`surface water columns by depth (cells x columns): ${[...hist].sort((a, b) => a[0] - b[0]).map(([d, n]) => `${d}x${n}`).join(' ')}`);
return { checks: notes.map((n) => 'INFO ' + n), shots: [] };
