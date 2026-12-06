// PS: where the renderer draws air as a dark cave in and under the towns - open air (or gas) under the ground line
// with no back wall behind it (pw-render's voidAt) - clustered, with what is round each cluster; zoomed shots of the biggest.
const { world } = pwApp;
const { M } = PW;
const W = world.width, H = world.height, gt = world.groundTop, ID = PW.ID_MASK || 63;
pwApp.setPaused(true);
const shots = [], notes = [];
const view = async (name, x, y, z) => { pwApp.focus(x, y, z); for (let t = 0; t < 8; t += 1) await sleep(80); shots.push(await shot(name)); };
const k = (PW.SCALE && PW.SCALE.k) || 1;
const cities = ((world.capitalGrowth && world.capitalGrowth.cities) || []).filter((c) => !c.fallen);
// (town columns: every building's body and works, padded)
const town = new Uint8Array(W);
for (const b of world.buildings || []) { if (!b || !b.body) continue; const a = Math.max(0, (b.works ? b.works[0] : b.body.left) - 20), z = Math.min(W - 1, (b.works ? b.works[1] : b.body.right) + 20); for (let x = a; x <= z; x += 1) town[x] = 1; }
const isVoid = (x, y) => { const id = world.mat[y * W + x] & ID; return (id === M.AIR || id === M.SMOKE || id === M.STEAM || id === M.DUST) && y >= gt[x] && !PW.getLayer(world, 'back', x, y); };
const seen = new Uint8Array(W * H), clusters = [];
for (let x = 1; x < W - 1; x += 1) {
  if (!town[x]) continue;
  for (let y = gt[x]; y < Math.min(H - 1, gt[x] + 400); y += 1) {
    const i = y * W + x;
    if (seen[i] || !isVoid(x, y)) continue;
    const st = [i]; seen[i] = 1; let n = 0, x0 = x, x1 = x, y0 = y, y1 = y; const above = new Map();
    while (st.length && n < 20000) {
      const j = st.pop(); n += 1; const cx = j % W, cy = (j / W) | 0;
      x0 = Math.min(x0, cx); x1 = Math.max(x1, cx); y0 = Math.min(y0, cy); y1 = Math.max(y1, cy);
      for (const d of [1, -1, W, -W]) { const q = j + d, qx = q % W, qy = (q / W) | 0; if (q < 0 || q >= W * H || seen[q]) continue; if (isVoid(qx, qy)) { seen[q] = 1; st.push(q); } else if (d === -W) { const id = world.mat[q] & ID, o = PW.getOwner(world, qx, qy); const key = (PW.mat.names[id] || id) + (o ? '#' + o : ''); above.set(key, (above.get(key) || 0) + 1); } }
    }
    clusters.push({ n, x0, x1, y0, y1, above: [...above].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([a, c]) => a + 'x' + c).join(' '), gt: gt[x0], depth: y0 - gt[x0] });
  }
}
clusters.sort((a, b) => b.n - a.n);
notes.push(`k ${k}: ${clusters.length} dark-air pockets in town columns, ${clusters.reduce((s, c) => s + c.n, 0)} cells; cities ${cities.map((c) => Math.round(c.x)).join(',')}`);
for (const c of clusters.slice(0, 12)) notes.push(`pocket ${c.n} cells x ${c.x0}..${c.x1} y ${c.y0}..${c.y1} (groundTop there ${c.gt}); roofed by ${c.above}`);
for (const [i, c] of clusters.slice(0, 4).entries()) await view(`void${i}-k${k}-${c.x0}`, (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, 6);
return { checks: notes.map((n) => 'INFO ' + n), shots: shots.length };
