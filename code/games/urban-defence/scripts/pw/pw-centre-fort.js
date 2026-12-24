'use strict';
// THE CENTRE MOUNTAIN'S FORTRESS (the user's 12-22, the Checklist's approval of board/CENTRE-MOUNTAIN-PLAN-wgm.md, stage S1):
// the four neutral blockhouses on the middle massif's summit are a fortress FED by the neutral towns round the middle. While
// some neutral town still has a living core the fortress replenishes: its crest guns are re-seated when lost (pw-mounts), its
// blockhouses are repaired (pw-repair), its garrison is refilled (PS's stage S2). Once every neutral town round the middle
// has fallen - the user's rule: 'once all the neutral territory round the middle mountain is lost, it can no longer replenish
// or rebuild' - nothing is re-seated, refilled or repaired; what stands fights on. When the last blockhouse core dies the
// mountain is TAKEN: the guns go (pw-mounts' crestAlive), the lifts stop (their owner's core), the road is free; the win rule
// is unchanged. Stage S3 (the neutral supply LINE from each town to the massif, PS's pipes) replaces 'fed by standing' with
// 'fed by the line' behind PW.CENTRE_FEED.
//
//   PW.centreFort.fed(world)     true while a neutral town round the middle keeps a living core (always true, flag off)
//   PW.centreFort.taken(world)   true once every centre blockhouse's core is dead (false where a world has none)
//   PW.centreFort.posts(world)   the centre blockhouses (world.outposts, centre and neutral)
//   PW.centreFort.isPost(world, b)
//   PW.centreFort.feeders(world) the neutral towns that feed it (their growth cities)
//   PW.centreFort.state(world)   { fed, taken, alive, posts, feeders, helipads, x } - for PS's commander and the helicopters
//   world.helipads               [{ x0, x1, y, kind: 'drop' | 'pad', side, town, live }] - laid by pw-settlements (the summit
//                                drop zone in S1; the towns' landing pads and the bases' home pads with PS's H5)
//
// PW.CENTRE_FORT (on by default): off, the world is as before - no crest guns, no drop zone, fed() always true, no gating.
(function () {
  const PW = window.PW;
  if (PW.CENTRE_FORT === undefined) PW.CENTRE_FORT = true;
  const on = () => PW.CENTRE_FORT !== false;
  const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));

  const posts = (world) => (world.outposts || []).filter((p) => p && p.centre && p.side === 'neutral' && p.building);
  const massif = (world) => { const lay = world && world.layout; return lay && lay.mountains ? lay.mountains.find((m) => m.centre) || null : null; };
  // (a post's record is read by its id each time: the growth engine replaces a building's record when it is remade or levels)
  const record = (world, p) => (p && p.building && world && world.buildings && world.buildings[p.building.id - 1]) || (p && p.building) || null;
  const living = (world, b) => !!(b && !b.ruined && !b.dismantled && PW.game && PW.game.livingCore && PW.game.livingCore(b, world));

  // (the towns round the middle: the neutral growth cities that are towns - not the roots' junction cities, not a perched seat -
  // standing (not fallen) with a living core in some building of theirs)
  function feeders(world) {
    const eng = world && world.capitalGrowth, G = PW.game;
    if (!eng || !G || !G.buildingsOf) return [];
    let ids = null;
    const out = [];
    for (const c of eng.cities || []) {
      if ((c.faction && c.faction !== 'neutral') || c.fallen || c.kind === 'junction' || c.setting === 'mountain') continue;
      if (c.main && c.main.variant === 'outpost') continue;
      ids = ids || new Map((world.buildings || []).filter(Boolean).map((b) => [b.id, b]));
      if (G.buildingsOf(c, ids).some((b) => living(world, b))) out.push(c);
    }
    return out;
  }
  // (asked every tick by the repair and the mounts: answered once a second)
  const cache = new WeakMap();
  function fed(world) {
    if (!on() || !world) return true;
    const tick = world.tick || 0, c = cache.get(world);
    if (c && tick >= c.at && tick - c.at < 60) return c.fed;
    const v = feeders(world).length > 0;
    cache.set(world, { at: tick, fed: v });
    return v;
  }
  // (a blockhouse whose last core dies while the fortress is UNFED is LOST for good: its city is marked fallen - the 12-18 rule's
  // own machinery, which every regrow path respects - so nothing re-raises it or casts its cores anew (killed unfed in the suite,
  // all four stood whole again within 3 s). Fed, a dead blockhouse is the engine's to rebuild: the fortress replenishes)
  // (a neutral town's landing pad lives while its town stands - a city of the neutral towns whose span meets the pad's town
  // site, not fallen, with a living core: the moment its last core goes the pad is dead, as the town stops feeding the fortress)
  // (the units of a side standing on a pad's ground - the pad with its site, Li(200) either way)
  const unitsOn = (world, h, side) => { let n = 0; const a = Math.min(h.x0, h.site ? h.site.x0 : h.x0) - Li(200), b = Math.max(h.x1, h.site ? h.site.x1 : h.x1) + Li(200); for (const key of ['troops', 'tanks', 'mechs']) for (const u of world[key] || []) if (!u.dead && u.side === side && u.x >= a && u.x <= b) n += 1; return n; };
  // (a live pad is KEPT: once a look the loose ground, grass and debris lying on its asphalt - dirt slumped off the bank the pad is cut
  // into, a blast's rubble - is swept off, SWEEP_MAX cells a look, so the deck stays level and paved for the helicopters (S4, 12-24;
  // s7's left pad had 8 columns under soil and grass by minute 6). Only what lies loose or grows: nothing owned, no unit, no pad cell)
  const SWEEP_MAX = 40;
  const sweepPad = (world, h) => {
    const M = PW.M, P = PW.mat.phase, FL = PW.FLAG;
    const LOOSE = new Set([M.GRASS, M.TOPSOIL, M.SOIL, M.SAND, M.GRAVEL, M.LOOSE_SOIL, M.LOOSE_STONE, M.DEBRIS, M.RUBBLE, M.DUST, M.ASH]);
    const loose = (id) => LOOSE.has(id) || P[id] === PW.PHASE.POWDER;
    let n = 0;
    for (let x = h.x0; x <= h.x1 && n < SWEEP_MAX; x += 1) {
      for (let y = h.y - 1; y >= h.y - 4 && n < SWEEP_MAX; y -= 1) {
        const id = PW.get(world, x, y) & 63;
        if (id === M.AIR) continue;
        const fl = PW.getFlags(world, x, y);
        if (!(loose(id) || (FL.FLORA && (fl & FL.FLORA)) || (FL.WOOD && (fl & FL.WOOD))) || PW.getOwner(world, x, y)) break;
        PW.set(world, x, y, M.AIR); PW.setLayer(world, 'paint', x, y, 0); n += 1;
      }
      if (n && PW.refreshGroundTop) PW.refreshGroundTop(world, x);
    }
    if (n) h.swept = (h.swept || 0) + n;
  };
  function padsLive(world) {
    const pads = (world.helipads || []).filter((h) => h.kind === 'pad' && h.site);
    if (!pads.length) return;
    const eng = world.capitalGrowth, alive = new Set(feeders(world));
    const sweepNow = PW.HOME_PADS !== false && ((world.tick || 0) % 300) === 0;
    for (const h of pads) {
      if (sweepNow && h.live) sweepPad(world, h);
      // (a HOME pad - a side's own, beside its seat: live while the seat stands, S4 12-24)
      if (h.base) { const seat = eng && (eng.cities || []).find((q) => q.id === h.base); h.live = !!seat && !seat.fallen; continue; }
      const c = eng && (eng.cities || []).find((q) => q.edge && (!q.faction || q.faction === 'neutral') && q.kind !== 'junction' && q.edge.left <= h.site.x1 + Li(200) && q.edge.right >= h.site.x0 - Li(200));
      h.town = c ? c.id : null;
      if (c && !c.fallen) { h.side = 'neutral'; h.live = alive.has(c); continue; }
      // (the FORWARD hand-over, plan section 5 and S4: the town fallen, the pad lies dead until a side's units hold its ground - then it is
      // that side's forward pad, live, where its helicopters reload and board a day's march nearer the mountain; lost again when the
      // other side holds the ground, dead when nobody does. PW.HOME_PADS = false: a fallen town's pad stays neutral and dead, as before)
      if (PW.HOME_PADS === false) { h.live = false; continue; }
      const L = unitsOn(world, h, 'left'), R = unitsOn(world, h, 'right');
      const holder = L >= 5 && L > R ? 'left' : R >= 5 && R > L ? 'right' : null;
      if (holder) { h.side = holder; h.live = true; } else { h.live = false; }
    }
  }
  // HOME PADS (S4, 12-24, PW.HOME_PADS): each side's own landing pad, laid once beside its starting seat the moment the seat stands -
  // the flattest stretch past the seat's edges, toward the centre massif first - recorded in world.helipads as kind 'pad' with its
  // side and base (the seat's city id); live while the seat stands. The towns' pads are the forward ones, the drop spot the summit's.
  function homePads(world) {
    if (PW.HOME_PADS === false || !PW.helipadLay) return;
    const eng = world.capitalGrowth; if (!eng || !eng.cities) return;
    for (const side of ['left', 'right']) {
      if ((world.helipads || []).some((h) => h.kind === 'pad' && h.base && h.side === side)) continue;
      const seat = eng.cities.find((q) => q.kind === 'capital' && q.faction === side && q.start && q.edge);
      if (!seat) continue;
      const mid = (seat.edge.left + seat.edge.right) / 2, toward = Math.sign(x(world) - mid) || 1;
      const pad = PW.helipadLay(world, Math.round(seat.edge.left), Math.round(seat.edge.right), toward, { side, base: seat.id, site: { x0: Math.round(seat.edge.left), x1: Math.round(seat.edge.right) } });
      if (pad) pad.live = !seat.fallen;
    }
  }
  function step(world) {
    if (!on() || !world) return;
    homePads(world);
    padsLive(world);
    const tick = world.tick || 0, eng = world.capitalGrowth;
    let isFed = null;
    for (const p of posts(world)) {
      if (p.lost || living(world, record(world, p))) continue;
      if (isFed === null) isFed = fed(world);
      if (isFed) continue;
      p.lost = tick;
      const city = eng && (eng.cities || []).find((c) => c.main && c.main.owner === p.building.id);
      if (city && !city.fallen) { city.fallen = true; city.fallenAt = tick; }
    }
  }
  function taken(world) {
    const ps = posts(world);
    return ps.length > 0 && ps.every((p) => p.lost || !living(world, record(world, p)));
  }
  const isPost = (world, b) => !!b && posts(world).some((p) => p.building === b || p.building.id === b.id);
  const x = (world) => { const m = massif(world); return m ? Math.round(m.x) : -1; };
  function state(world) {
    const ps = posts(world);
    return { on: on(), fed: fed(world), taken: taken(world), alive: ps.filter((p) => living(world, record(world, p))).length, posts: ps.length,
      feeders: feeders(world).map((c) => c.id), helipads: (world && world.helipads) || [], x: x(world) };
  }
  PW.centreFort = { fed, taken, posts, isPost, feeders, state, x, record, step };
})();
