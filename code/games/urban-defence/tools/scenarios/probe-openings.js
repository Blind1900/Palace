// PS: the openings in WGM's compact buildings against the units, measured on the generated world - every
// building's doors (their clear height, cell by cell through the wall: open, not solid), its storeys' clear
// height (floor to the ceiling over it, under the middle of each floor), its stairs' rise per step; and
// the trooper's sizes at k1 and after the 1.5x shrink at k2.
const { world } = pwApp;
const notes = [];
pwApp.setPaused(true);
const { phase, passable } = PW.mat, POWDER = PW.PHASE.POWDER, M = PW.M;
const solid = (x, y) => { const id = PW.get(world, x, y) & PW.ID_MASK; return phase[id] >= POWDER && !passable[id] && id !== M.PLATFORM; };
const list = world.buildings || [];
const sample = list.find((b) => b && (b.doors || (b.canvas && b.canvas.doors)));
notes.push(`buildings ${list.length}; a record's keys: ${sample ? Object.keys(sample).slice(0, 40).join(',') : 'none with doors'}`);
const doorsOf = (b) => (b.doors || (b.canvas && b.canvas.doors) || []);
// (a door's clear rows: from its bottom up, open in its column - and the wall's thickness either side)
let nDoors = 0, minH = Infinity, minAt = '', heights = new Map(), blocked = 0;
for (const b of list) {
  if (!b) continue;
  for (const d of doorsOf(b)) {
    if (!Number.isFinite(d.x) || !Number.isFinite(d.top) || !Number.isFinite(d.bottom)) continue;
    nDoors += 1;
    // (a sill step of up to 2 rows is allowed - WGM's 2026-12-06: openings keep a sill of at most 2: the
    // clear height counted from the first open row over it)
    let base = d.bottom;
    while (base > d.bottom - 2 && solid(d.x, base)) base -= 1;
    let h = 0;
    for (let y = base; y >= d.top - 2 && !solid(d.x, y); y -= 1) h += 1;
    if (h === 0) blocked += 1;
    heights.set(h, (heights.get(h) || 0) + 1);
    if (h > 0 && h < minH) { minH = h; minAt = `${b.kind || b.type || '?'} ${b.id} at ${d.x},${d.bottom}`; }
  }
}
notes.push(`doors ${nDoors}: clear height (cells, open in the door's column from its sill) ${[...heights].sort((a, b) => a[0] - b[0]).map(([h, n]) => `${h}x${n}`).join(' ')}; lowest open ${minH} (${minAt}); shut or filled ${blocked}`);
// (storeys: each floor record's clear height over it - open rows over its middle up to the next solid)
let nFloors = 0, clears = new Map();
for (const b of list) {
  const fl = b && (b.floors || (b.canvas && b.canvas.floors)) || [];
  for (const f of fl) {
    const x = Math.round(((f.x0 ?? f.left ?? f.x) + (f.x1 ?? f.right ?? f.x)) / 2), y = f.y ?? f.top ?? f.row;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    let h = 0;
    for (let yy = y - 1; yy > 0 && !solid(x, yy) && h < 200; yy -= 1) h += 1;
    nFloors += 1; clears.set(h, (clears.get(h) || 0) + 1);
  }
}
notes.push(`floors ${nFloors}: clear over them ${[...clears].sort((a, b) => a[0] - b[0]).slice(0, 12).map(([h, n]) => `${h}x${n}`).join(' ')}`);
const K = PW.SCALE.k, sci = PW.sci;
notes.push(`scale ${JSON.stringify(PW.SCALE)}; trooper today ${PW.troops ? PW.troops.HEIGHT : '?'} tall; after the 1.5x shrink at k2: ${Math.max(1, Math.round(25 / (K * 1.5)))} standing, ${Math.max(1, Math.round(12 / (K * 1.5)))} crouched, ${Math.max(1, Math.round(7 / (K * 1.5)))} lying, jump about ${(Math.pow(PW.sc(64) / Math.sqrt(1.5), 2) / (2 * PW.sc(260))).toFixed(1)}`);
return { checks: notes.map((n) => 'INFO ' + n), shots: [] };
