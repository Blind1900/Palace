// DEMOLITION CHARGES (the user's 12-19, order 4: 'ground troops plant demolition charges on enemy cores once no defences remain in that
// territory'): a man sent at a sealed core of a territory with no guns, mounts or men of its side left in it walks to the deck over it,
// plants a charge, and it opens the core and kills it; with a gun of that side still standing there he plants none (he fires on it).
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const { world } = pwApp;
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
pwApp.setPaused(true);
pwApp.stepWorld(60 * 60);   // (a minute in: both sides' capitals and farms stand)
const eng = world.capitalGrowth, G = PW.game;
const ids = new Map(world.buildings.map((b) => [b.id, b]));
const sealed = (k) => k.vault && !k.dead && !k.orb && !k.lost && !k.breach && !k.standing;
// (a territory of the right's - its buildings with a sealed core; two, apart, one for each scene)
const picks = [];
for (const c of eng.cities) {
  if (c.faction !== 'right' || c.fallen) continue;
  for (const b of G.buildingsOf(c, ids)) if (b && b.body && !b.ruined && !b.plate && (b.cores || []).some(sealed) && picks.every((p) => p.c !== c)) picks.push({ c, b, k: b.cores.find(sealed) });
}
if (picks.length < 2) check(false, `two territories of the right's with a sealed core (${picks.length})`);
else {
  const clear = (c) => {
    // (its defences taken away - the guns and mounts of its side in its edges, and its side's men there)
    const inside = (x) => x >= c.edge.left && x <= c.edge.right;
    for (const d of world.defence || []) if (d.side === 'right' && inside(d.x)) d.dead = true;
    for (const mnt of world.mounts || []) if ((mnt.side || mnt.placedBy) === 'right' && inside(mnt.x)) mnt.spent = true;
    for (const l of ['troops', 'tanks', 'mechs']) for (const q of world[l] || []) if (q.side === 'right' && inside(q.x)) q.dead = true;
  };
  const send = ({ b, k }) => {
    const x = Math.round(k.x - sci(120));
    const t = PW.troops.create(world, { x: x + 0.5, y: world.groundTop[x] - 1, side: 'left', style: 'modern', facing: 1 });
    PW.units.order(world, t, { type: 'attack', core: { building: b.id, x: k.x, y: k.y } });
    return t;
  };
  // 1. no defences left: a charge planted, the core opened and killed
  {
    const P = picks[0];
    clear(P.c);
    const s0 = PW.units.stats.charges || 0, t = send(P);
    let planted = -1, dead = -1;
    for (let s = 0; s < 90 && dead < 0; s += 1) {
      for (const l of ['troops', 'tanks', 'mechs']) for (const q of world[l] || []) if (q.side === 'right' && q.x >= P.c.edge.left && q.x <= P.c.edge.right) q.dead = true;
      pwApp.stepWorld(60);
      if (planted < 0 && (PW.units.stats.charges || 0) > s0) planted = s;
      if (P.k.dead || P.k.lost) dead = s;
    }
    check(planted >= 0 && dead >= 0, `a man sent at a sealed core of a territory with no defences left plants a charge (at ${planted < 0 ? 'never' : planted + ' s'}) and it destroys the core (at ${dead < 0 ? 'never' : dead + ' s'}; ${Math.round(t.x)},${Math.round(t.y)})`);
  }
  // 2. a gun of its side still standing in it: no charge
  {
    const P = picks[1];
    clear(P.c);
    const gx = Math.round((P.c.edge.left + P.c.edge.right) / 2);
    const gun = PW.defence.create(world, { type: 'turret', x: gx, y: world.groundTop[gx] - 1, side: 'right', facing: -1, normal: [0, -1] });
    gun.hold = true;
    // (and standing all the while - the rule asked is 'no charge while a gun stands': on the stage-1 world s3 the second territory is the
    // right's small plant city, the gun by its core, and the man shot it down first - then rightly planted)
    gun.hp = 1e6; if (gun.hpMax !== undefined) gun.hpMax = 1e6;
    const s0 = PW.units.stats.charges || 0;
    send(P);
    for (let s = 0; s < 30; s += 1) pwApp.stepWorld(60);
    check((PW.units.stats.charges || 0) === s0, `with a gun of its side still standing in the territory, no charge is planted (${(PW.units.stats.charges || 0) - s0})`);
    world.defence = (world.defence || []).filter((q) => q !== gun);
  }
}
pwApp.setPaused(false);
return { checks };
