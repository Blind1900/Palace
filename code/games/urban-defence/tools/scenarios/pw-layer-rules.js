// The user's 12-12 layer rules, asserted per type: military DEFENCES (turret, launcher and
// interceptor mounts) raster FRONT-most; military BUILDINGS (bases, hangars, watch towers,
// bunkers, outposts) live in the BACK layer like population buildings; the FARMHOUSE is a
// back-layer building; the farm FIELDS' crops are MIDDLE (FIELD-flagged deco, drawn before
// the units). Run with flags=BACK_GRID:1.
const checks = []; const { world } = pwApp;
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
for (let s = 0; s < 6 * 60; s += 1) pwApp.stepWorld(60);
const bg = PW.layers.gridFor(world);
check(!!bg, 'the back grid stands');
if (!bg) return { checks };
const L = PW.layers;
const sample = (b) => {
  let owned = 0, front = 0;
  for (let y = b.body.top; y <= b.body.bottom; y += 2) {
    for (let x = b.body.left; x <= b.body.right; x += 2) {
      if (PW.getOwner(bg, x, y) !== b.id) continue;
      owned += 1;
      if (L.frontAt(bg, x, y)) front += 1;
    }
  }
  return { owned, front };
};
const perType = new Map();
for (const b of world.buildings || []) {
  if (!b || b.ruined || !b.body || !b.type || b.plate) continue;
  if (!['population', 'military', 'farm'].includes(b.type)) continue;
  const s = sample(b);
  if (!s.owned) continue;   // (not a back-grid resident - a plate or a gift not yet copied)
  const t = perType.get(b.type) || { n: 0, owned: 0, front: 0, withDev: 0, devFront: 0 };
  t.n += 1; t.owned += s.owned; t.front += s.front;
  const dev = (b.devices || []).filter((d) => d && d.base && ['turret', 'launcher', 'interceptor'].includes(d.kind));
  if (dev.length) {
    t.withDev += 1;
    let hit = 0;
    for (const d of dev) if (L.frontAt(bg, Math.round((d.base.x0 + d.base.x1) / 2), d.base.y + 1)) hit += 1;
    if (hit) t.devFront += 1;
  }
  perType.set(b.type, t);
}
for (const type of ['population', 'military', 'farm']) {
  const t = perType.get(type);
  if (!t) { check(true, `${type}: none standing in the back grid this world`); continue; }
  const share = t.front / Math.max(1, t.owned);
  // a building's BODY stays back: only its defence mounts may raster front (a sliver of cells)
  check(share < 0.05, `${type} buildings live in the BACK layer (${t.front}/${t.owned} sampled cells front - the mounts' sliver only)`);
  if (type === 'military') check(t.withDev === 0 || t.devFront > 0,
    `military DEFENCES raster FRONT (${t.devFront}/${t.withDev} armed buildings with a front mount)`);
}
// the fields: crops are FIELD-flagged deco - the middle pass - and the farmhouse is back
let crop = 0, cropField = 0;
for (const b of world.buildings || []) {
  if (!b || !b.field || !b.field.stalks) continue;
  for (const st of b.field.stalks.slice(0, 20)) {
    for (let i = 1; i <= st.h; i += 1) {
      const y = world.groundTop[st.x] - i;
      if (PW.getLayer(world, 'deco', st.x, y)) {
        crop += 1;
        if (PW.getFlags(world, st.x, y) & PW.FLAG.FIELD) cropField += 1;
      }
    }
  }
}
check(crop > 0 && cropField / Math.max(1, crop) > 0.9,
  `farm FIELDS are MIDDLE-layer: crop deco carries the FIELD flag (${cropField}/${crop} cells)`);
return { checks };
