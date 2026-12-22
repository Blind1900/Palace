// THE COMPUTER'S OFFERS (the user's 12-19 prompted options, PS's half - pw-ai with PW.game.offersOn): the computer buys its units off the
// same cards as the person - an assault wave among them when it is rich - and on a STALEMATE (its army's body not on by Li(300) in 3 min)
// it saves for the MISSILE (the pin: its reserve) while it cannot pay, then fires it at the enemy's nearest seen standing core, a main
// bunker's first, and lets the pin go.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const { world } = pwApp;
const m = pwApp.match(), G = PW.game;
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
const side = 'right', foe = 'left', st = m.sides[side];
pwApp.stepWorld(60 * 20);
const ai = st.ai;
if (!G.offersOn || !G.offersOn(m) || !ai) check(false, `offers on and the right's computer in its chair (${!!(G.offersOn && G.offersOn(m))}, ${!!ai})`);
else {
  const eng = world.capitalGrowth;
  // (a base of level 2 of the right's: the assault's tanks and the launcher want it)
  const base = eng.cities.filter((c) => c.faction === side && c.kind === 'military' && !c.fallen).sort((p, q) => (p.x - q.x) * st.dir)[0];
  world.stock[side].hm = 20000; world.stock[side].sm = 5000;
  if (base && (base.level || 1) < 2) G.upgrade(m, side, base);
  // 1. rich, it buys off the cards: an assault wave among them
  {
    world.stock[side].hm = 6000; world.stock[side].sm = 3000;
    const b0 = { ...(ai.brain.bought || {}) };
    const d = (k) => ((ai.brain.bought || {})[k] || 0) - (b0[k] || 0), others = () => d('squad') + d('tank') + d('drone') + d('mech');
    for (let s = 0; s < 150 && !(d('assault') >= 1 && others() >= 1); s += 1) pwApp.stepWorld(60);
    const b1 = ai.brain.bought || {};
    check(d('assault') >= 1, `rich, the computer buys an ASSAULT WAVE off its card (assault ${d('assault')}, squad ${d('squad')}, tank ${d('tank')}, drone ${d('drone')}, mech ${d('mech')}; its base level ${base ? base.level : 'none'})`);
    check(others() >= 1, `and its other units off the cards too (${JSON.stringify(b1)})`);
  }
  // 2. a stalemate: it saves for the missile while it cannot pay - pinned, its reserve the missile's price
  {
    // (a launcher of its own: the missile leaves from one)
    if (!G.launcherOf(m, side)) {
      world.stock[side].hm = 5000; world.stock[side].sm = 2000;
      const front = G.frontOf(m, side, true);
      // (looked for every sci(40) - 20 cells at k2: at sci(160) the tries stepped over the one flat patch by the right's base on s3 when its
      // front stood 124 cells off the usual - S2's centre fort shifting the world, 12-22)
      // (and wide: from 400 on ahead of the front to 4000 behind it - in S2's s3 world no flat ground open to the sky lay anywhere 240-2440
      // behind the right's front; the check is the missile's, the launcher only its means)
      for (let k = 0; k <= 110 && !G.launcherOf(m, side); k += 1) G.placeArtillery(m, side, 'launcher', front - st.dir * sci(-400 + k * 40));
    }
    // (the left's ground in its sight - its eyes there as a scout's)
    PW.vision.grant(world, side, foe, 600);
    pwApp.stepWorld(30);
    world.stock[side].hm = 200; world.stock[side].sm = 1000;
    // (forced: its body's mark far past anywhere it can reach, 200 s ago)
    ai.brain.staleMark = { x: st.dir > 0 ? world.width * 2 : -world.width, at: m.clock - 200 };
    const strikes0 = ai.brain.missilesFired || 0;
    let pinned = false, least = Infinity, reserve = 0;
    for (let s = 0; s < 12; s += 1) {
      pwApp.stepWorld(60);
      world.stock[side].hm = Math.min(world.stock[side].hm, 200);   // (short all the while)
      if (st.saveFor === 'lrm') { pinned = true; reserve = Math.max(reserve, G.reserveOf(m, side)); }
    }
    check(!!G.launcherOf(m, side) && pinned && reserve >= G.offerPrice(m, side, 'lrm').hm && (ai.brain.missilesFired || 0) === strikes0,
      `stalled and short, it pins the MISSILE: its reserve ${reserve} (the price ${G.offerPrice(m, side, 'lrm').hm}), none fired (launcher ${!!G.launcherOf(m, side)}, stale ${ai.brain.stale}, ${ai.brain.last})`);
    // 3. it can pay: it fires at the enemy's nearest seen standing core, a main bunker's first, and lets the pin go
    const mainSeen = (world.buildings || []).some((b) => b && b.body && G.ownerOf(b) === foe && (b.cores || []).some((k) => !k.dead && !k.lost && PW.shots.isMain(k) && PW.vision.sees(world, side, k.x)));
    world.stock[side].hm = 2000; world.stock[side].sm = 1000;
    for (let s = 0; s < 20 && (ai.brain.missilesFired || 0) === strikes0; s += 1) pwApp.stepWorld(60);
    const hit = ai.brain.struck || {}, tb = (world.buildings || []).find((b) => b && b.id === hit.building);
    const wait = ((st.offers && st.offers.cooldown && st.offers.cooldown.lrm) || 0) - m.clock;
    check((ai.brain.missilesFired || 0) > strikes0 && wait > 0 && st.saveFor !== 'lrm',
      `it can pay: the missile fired (${(ai.brain.missilesFired || 0) - strikes0}), its cooldown running (${Math.round(wait)} s), the pin let go (${st.saveFor || 'none'})`);
    check(!!tb && G.ownerOf(tb) === foe && (!mainSeen || hit.main),
      `at a standing core of the enemy's (#${hit.building} ${tb ? G.ownerOf(tb) : '?'} at ${hit.x}), its main bunker's when in sight (main seen ${mainSeen}, aimed at a main ${!!hit.main})`);
  }
}
return { checks };
