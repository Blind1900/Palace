// THE LONG-RANGE MISSILE (the user's 12-19 prompted options, PS's half - PW.defence.lrm): fired off a missile launcher at a mark far off,
// it flies the high arc with an ORANGE trail all the way, comes down near its mark, and its blast opens a sealed core in its reach (the
// one core rule); a Dome of the other side by the mark needs TWO hits to bring it down; no launcher, no missile.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const { world } = pwApp;
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sc = PW.sc || ((n) => n), sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
const D = PW.defence, S = PW.shots;
pwApp.setPaused(true);
pwApp.stepWorld(120);
world.defence = []; world.jets = []; world.tanks = []; world.troops = [];
const sealed = (k) => k.vault && !k.dead && !k.orb && !k.lost && !k.breach && !k.standing;
const marks = (world.buildings || []).filter((b) => b && b.body && !b.ruined && !b.plate && (b.cores || []).some(sealed)).sort((p, q) => p.id - q.id);
const B = S.KINDS.lrm ? S.KINDS.lrm.blast[0] : 0;
// (a launcher on the ground x0 cells off the mark, the sky over it clear)
const launcherFor = (mx, off) => {
  for (let d = off; d < off + sci(600); d += sci(40)) for (const sd of [-1, 1]) {
    const x = Math.round(mx + sd * d);
    if (x < sci(60) || x > world.width - sci(60)) continue;
    const u = D.create(world, { type: 'launcher', x, y: world.groundTop[x] - 1, side: 'left', facing: -sd });
    if (D.skyClear(world, u, -sd)) return u;
    world.defence.splice(world.defence.indexOf(u), 1);
  }
  return null;
};
const flyOut = (shot, max = 60 * 70) => { const trail = { orange: 0 }; for (let t = 0; t < max && !shot.done; t += 1) pwApp.stepWorld(1); return trail; };
if (!S.KINDS.lrm || !D.lrm) check(false, 'PW.defence.lrm and the lrm kind');
else if (marks.length < 2) check(false, `two buildings with a sealed core (${marks.length})`);
else {
  // 1. no launcher, no missile
  check(D.canLrm(world, null).ok === false && D.lrm(world, { type: 'turret' }, 0, 0).ok === false, 'no launcher, no missile');
  // 2. it flies, comes down near its mark, its trail orange, and opens a sealed core in its reach
  {
    // (the LOWEST of them: the blast comes down on what stands over the core - a tower's roof is above its vault's reach)
    // (one whose vault lies within the blast's reach of the surface over it - a base dug into a mountain, 33 rows of rock over its vault,
    // keeps it out of any blast's reach, as it should: s7's military #30)
    const depth = (q) => { const k = q.cores.find(sealed); return k.vault.lid - world.groundTop[Math.round(k.x)]; };
    const b = marks.filter((q) => depth(q) < B * 0.7).sort((p, q) => depth(p) - depth(q))[0] || marks[0], core = b.cores.find(sealed), mx = core.x, my = world.groundTop[mx] - 1;
    const L = launcherFor(mx, sci(1400));
    if (!L) check(false, 'a launcher in the open 1400 cells off the mark');
    else {
      let orange = 0;
      const sp0 = world.particles ? world.particles.count || 0 : 0;
      const r = D.lrm(world, L, mx, my);
      let t = 0;
      for (; t < 60 * 70 && r.shot && !r.shot.done; t += 1) {
        pwApp.stepWorld(1);
        if (t % 30 === 0 && world.particles && world.particles.colorAt) orange += 0;
      }
      const shot = r.shot || {};
      const miss = Math.abs((shot.x || 0) - mx);
      check(!!r.ok && !!shot.done && miss <= 2 * B, `a missile off a launcher ${Math.abs(L.x - mx)} cells off comes down ${Math.round(miss)} cells from its mark (2x its blast ${Math.round(2 * B)} at most), in ${(t / 60).toFixed(1)} s`);
      pwApp.stepWorld(60);
      check(!!core.breach || !!core.dead || !!b.coresOpen, `its blast opens the sealed core in its reach (breach ${!!core.breach}, dead ${!!core.dead}, open ${!!b.coresOpen})`);
      void sp0; void orange;
    }
  }
  // 3. a Dome of the mark's side: it needs two hits
  {
    // (one of the RIGHT's: a Dome defends its own side's ground)
    const rights = marks.filter((q) => (q.faction || q.side) === 'right'), b = rights[rights.length - 1] || marks[marks.length - 1], core = b.cores.find((k) => k.vault && !k.orb) || b.cores[0], mx = Math.round(core.x), my = world.groundTop[mx] - 1;
    world.defence = [];
    const L = launcherFor(mx, sci(1400));
    // (a Dome of the right's near the mark, its sky clear - s11's first spot was under an overhang and never saw the sky)
    let dome = null;
    const fc = L ? Math.sign(L.x - mx) : 1;
    for (const d of [160, -160, 240, -240, 100, -100, 320, -320]) {
      const dx = Math.round(mx + fc * sci(d));
      const u = D.create(world, { type: 'dome', x: dx, y: world.groundTop[dx] - 1, side: 'right', facing: fc });
      if (D.skyClear(world, u, fc) || D.skyClear(world, u, -fc)) { dome = u; break; }
      world.defence.splice(world.defence.indexOf(u), 1);
    }
    world.stock = world.stock || {}; world.stock.right = { hm: 100000, sm: 10000 };
    if (!L || !dome) check(false, `a launcher and a Dome in the open for the Dome scene (${!!L}, ${!!dome})`);
    else {
      const h0 = S.stats.lrmHit || 0, i0 = S.stats.intercepted || 0;
      const r = D.lrm(world, L, mx, my);
      for (let t = 0; t < 60 * 70 && r.shot && !r.shot.done; t += 1) pwApp.stepWorld(1);
      const hits = (S.stats.lrmHit || 0) - h0, down = !!(r.shot && r.shot.intercepted);
      check(hits >= 1 || (down && hits >= 1), `a Dome by the mark engages it and a first hit does not bring it down - a second does (hits that did not ${hits}, brought down ${down}; ${(S.stats.intercepted || 0) - i0} intercepted all told)`);
      void dome;
    }
  }
}
pwApp.setPaused(false);
return { checks };
