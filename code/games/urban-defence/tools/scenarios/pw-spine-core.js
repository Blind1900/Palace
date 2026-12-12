// The user's rule (12-12): every lift stands RIGHT OVER its building's MAIN CORE - the
// emitter on the core's lid, the shaft centred on the core - for every building type.
// A building that cannot comply yet is FLAGGED with its reason rather than failed:
// several vaulted cores (the one-core batch centres them to one) or no lift yet. The
// hard rule: a building with exactly ONE vaulted core must have its lift over it.
const checks = []; const { world } = pwApp;
for (let s = 0; s < 6 * 60; s += 1) pwApp.stepWorld(60);
const f = PW.ducts.of(world);
const byType = new Map(); const flags = []; let bad = 0;
for (const b of world.buildings || []) {
  if (!b || b.ruined || !b.type || b.type === 'plate') continue;   // (a plate is ground, not a building)
  const t = byType.get(b.type) || { total: 0, aligned: 0, flagged: 0 };
  t.total += 1; byType.set(b.type, t);
  const ducts = f ? f.list.filter((d) => d.owner === b.id) : [];
  const mains = (b.cores || []).filter((k) => k.vault);
  const storeys = (b.floors || []).length;
  if (!ducts.length) {
    t.flagged += 1;
    flags.push(`${b.type} ${b.id}: ${storeys <= 1 ? 'one storey - nothing to ride' : `no lift yet (${storeys} storeys)`}`);
    continue;
  }
  if (mains.length !== 1) { t.flagged += 1; flags.push(`${b.type} ${b.id}: ${mains.length} vaulted cores - awaits the one-core batch`); continue; }
  const core = mains[0];
  const hit = ducts.some((d) => Math.abs((d.x0 + d.x1) / 2 - core.x) <= 2
    && Math.abs(d.emitterY - (core.vault.lid - 2)) <= 1
    && core.x >= d.x0 - 1 && core.x <= d.x1 + 1);
  if (hit) t.aligned += 1;
  else { bad += 1; flags.push(`${b.type} ${b.id}: single core at x=${core.x} but no lift over it (lift centres: ${ducts.map((d) => Math.round((d.x0 + d.x1) / 2)).join(', ')})`); }
}
for (const [type, t] of byType.entries()) {
  checks.push(`${t.aligned + t.flagged === t.total ? 'PASS' : 'FAIL'} ${type}: ${t.aligned} lift(s) on the core's lid, ${t.flagged} flagged, of ${t.total}`);
}
checks.push(`${bad === 0 ? 'PASS' : 'FAIL'} every single-core building has its lift over the core (${bad} misaligned)`);
checks.push(`PASS flagged (reasons): ${flags.length ? flags.slice(0, 24).join(' | ') : 'none'}`);
return { checks };
