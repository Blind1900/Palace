// PS for WGM: the low storeys and shut doors in the compact world - each floor whose clear height over its
// middle is under a standing man's (sci(25)) but over 0 (roofs/attics by design): its building id, type,
// storey index, the floor record, the column measured, the clear rows and what closes it over (its
// material, the row); and each door with no open row from its sill: the building, the door record and the
// cells up its column from the sill
const { world } = pwApp;
const notes = [];
pwApp.setPaused(true);
const { phase, passable } = PW.mat, POWDER = PW.PHASE.POWDER, M = PW.M, NAME = PW.materialNames || PW.M_NAMES || null;
const idAt = (x, y) => PW.get(world, x, y) & PW.ID_MASK;
const name = (id) => (NAME && NAME[id]) || Object.keys(M).find((k) => M[k] === id) || String(id);
const solid = (x, y) => { const id = idAt(x, y); return phase[id] >= POWDER && !passable[id] && id !== M.PLATFORM; };
const sci = PW.sci, MAN = sci(25);
for (const b of world.buildings || []) {
  if (!b) continue;
  const fl = b.floors || [];
  fl.forEach((f, i) => {
    const x0 = f.x0 ?? f.left ?? f.x, x1 = f.x1 ?? f.right ?? f.x, x = Math.round((x0 + x1) / 2), y = f.y ?? f.top ?? f.row;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    let h = 0;
    for (let yy = y - 1; yy > 0 && !solid(x, yy) && h < 200; yy -= 1) h += 1;
    if (h > 0 && h < MAN) {
      // (the clear height across the floor's width, every 4 columns: is it low all along or only here)
      const across = [];
      for (let xx = Math.round(x0); xx <= Math.round(x1); xx += Math.max(1, Math.round((x1 - x0) / 12))) { let c = 0; for (let yy = y - 1; yy > 0 && !solid(xx, yy) && c < 200; yy -= 1) c += 1; across.push(c); }
      notes.push(`LOW FLOOR building ${b.id} (${b.type}${b.variant ? '/' + b.variant : ''}, ${b.side || ''}, style ${b.style || ''}, level ${b.level ?? ''}) storey ${i} of ${fl.length}: record ${JSON.stringify(f).slice(0, 200)}; measured at x ${x}, floor row ${y}: clear ${h} (man ${MAN}); closed over at row ${y - 1 - h} by ${name(idAt(x, y - 1 - h))}; clear across its width ${across.join(',')}; storeys' rows ${fl.map((g) => g.y ?? g.top ?? g.row).join(',')}`);
    }
  });
  for (const d of b.doors || []) {
    if (!Number.isFinite(d.x) || !Number.isFinite(d.bottom)) continue;
    if (solid(d.x, d.bottom)) {
      const col = [];
      for (let y = d.bottom + 2; y >= (d.top ?? d.bottom - sci(28)) - 2; y -= 1) col.push(`${y}:${name(idAt(d.x, y))}`);
      const side = [-2, -1, 1, 2].map((o) => `${d.x + o}:${solid(d.x + o, d.bottom) ? 'solid ' + name(idAt(d.x + o, d.bottom)) : 'open'}`);
      notes.push(`SHUT DOOR building ${b.id} (${b.type}${b.variant ? '/' + b.variant : ''}, ${b.side || ''}, style ${b.style || ''}) door ${JSON.stringify(d).slice(0, 200)}; ground top there ${world.groundTop[d.x]}; up its column ${col.join(' ')}; beside its sill ${side.join(' ')}`);
    }
  }
}
notes.push(`scale ${PW.SCALE.k}: done`);
return { checks: notes.map((n) => 'INFO ' + n), shots: [] };
