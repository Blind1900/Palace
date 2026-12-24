'use strict';
// The computer player (N6): one per side the person is not playing. It plays the way a person does -
// through the same calls the game bar makes (PW.game's seeds, deployments and orders) and on what
// its own side can see, never more - and at a person's pace: it looks the field over every second
// or two and does one thing at a time.
// What it does, as the match goes:
//   - grows: casts seeds out from its front towards the enemy - farms, capitals and military bases
//     in turn - when its HM runs above what it keeps back;
//   - arms: deploys from its bases while its HM and population allow - troopers mostly, tanks and
//     batteries as its bases' levels open them - and gathers them at a rally point short of its front;
//   - attacks: once enough are gathered it lets the wave go on its own way (PW.game's 'auto': for the
//     enemy's nearest units and buildings it can see);
//   - hacks: now and then sends a trooper to the panel of an enemy base or tower it can see;
//   - rebuilds: when an enemy capital has fallen, casts its own capital over the ruins.
(function () {
  const PW = window.PW;

  const THINK = [1.0, 2.2];     // s between looks at the field (a person's pace)
  const SEED_EVERY = [24, 40];  // s between seeds while it can afford them
  const KEEP_HM = 300;          // HM it keeps back for war and repair
  const CLAIM_PAD = PW.sc(120);       // cells past a town's built edge its claim refuses a seed (the engine's CLAIM and a seed's half-width, and some)
  const TOWN_PAD = PW.sc(240);        // the same for a standing town not yet in the engine (PW.game's seed rules: 220)
  const SEED_ORDER = ['farm', 'capital', 'military'];
  const BACK_TRIES = 4;         // spots behind its starting capital a farm seed is tried at first (see grow)
  const DEPLOY_EVERY = [3, 6];  // s between deployments
  const ARM_KEEP = 120;         // HM it keeps back from the army once it has a few units
  const DEAR = 100;             // HM a unit or a piece of artillery costs that is kept to KEEP_HM back (see arm)
  const LEVY_RICH = 1500;       // HM it keeps past a levy's price before it levies (see arm)
  const RICH_EVERY = 1;         // s between deployments while it is rich, with PW.ARMY_LEVY (see arm)
  const BOMBARD_EVERY = [18, 30]; // s between its launchers' and jets' strikes
  const SALVO_SAFE = PW.sc(240);       // cells round its mark a salvo is held off for its own men there
  // (THE MUSTER on by default - PS with WGM 12-19, after its flagged round: s3's left sieged 65 and 21 times where it had 0 and 1, and it
  // hurt no run. PW.MUSTER = false: the old rally at the home gate and waves of 4-12)
  if (PW.MUSTER === undefined) PW.MUSTER = true;
  const MUSTER_N = 12, MUSTER_WAIT = 60;   // the muster's wave and its longest wait, s (PW.MUSTER)
  // THE COMPUTER'S OFFERS (the user's 12-19 prompted options, approved - board/PROMPTED-OPTIONS-PLAN-wgm-ps.md; PW.game.offersOn): its
  // units bought off PW.game's OFFERS as the person's are - an assault wave whenever it can, else the mix, a man's or a tank's place in
  // it a squad or a tank by what the enemy fields - and THE STALEMATE RULE: its army's body (the median x of the forward quarter of its
  // field units, not a forerunner) not on by STALE_GAIN in STALE_FOR s, it saves for the MISSILE (pinned: its reserve) and fires it at
  // the enemy's nearest seen standing core, a main bunker's first
  const STALE_FOR = 180, STALE_GAIN = PW.sc(300);
  // THE STANDOFF BREAK (PW.STANDOFF_BREAK, on - board/WINNER-FORT-RELEASE-STANDOFF-PLAN-ps.md fix 2, the Checklist's go 12-23): the proof
  // round on b995dcd ended with each army HOLDING at the other's line - s3 a troop front and a tank front 223 apart for 15 minutes on
  // open ground the game's legs cross both ways, s11 both sides' tanks 13 apart in the lake. A STANDOFF: its body (as the stalemate's)
  // not on by STALE_GAIN in STANDOFF_FOR s with the enemy's body facing it within FACE. It breaks by a SURGE: every field unit within
  // SURGE_NEAR of its body ordered at once to attack on toward the enemy's starting seat - the line goes as one, not a man at a time
  // into the other's fire - for SURGE_FOR s, then back to 'auto' (its sieges and core hunts take 'auto' units); again after
  // STANDOFF_AGAIN s while it holds. The missile rule stays as it is.
  const STANDOFF_FOR = 180, FACE = PW.sc(1600), SURGE_NEAR = PW.sc(1200), SURGE_FOR = 90, STANDOFF_AGAIN = 240;
  // THE WIN PUSH (PW.WIN_PUSH, on - board/WIN-CLOCK-PUSH-PLAN-ps.md, the Checklist's go 12-23; the match-length rule: won by 40 min,
  // 15-25 on average): on s3 in the proof round the left's army was gone by minute 45 and the right's front tank still 983 short of its
  // seat, closing 1,785 -> 983 in the last five minutes - the side that had won the field still mustering, walking in groups, sieging
  // cores on the way, its detachments off at the mountain. The enemy's field army SMALL for WIN_HOLD s - at most WIN_FOE_MAX (WIN_FOE_SHARE
  // of this side's field units, WIN_FOE_LEAST at least) - a computer side PUSHES:
  // every WIN_EVERY s every field unit of it at the enemy's starting seat's main core; no muster, no group walk, no sieges, hunts, mountain
  // or standoff - the seat only (a core laid open on the way still taken: bare); the missile's pin let go, one it can pay for fired. Ends
  // when the enemy's field army grows past twice the threshold. The person's side plays its own army: nothing of this for it.
  const WIN_FOE_SHARE = 0.2, WIN_FOE_LEAST = 4, WIN_HOLD = 30, WIN_EVERY = 20;
  // THE BREACH (PW.TANK_BREACH, on - board/TANK-BREACH-NEUTRAL-PLAN-ps.md, the Checklist's go 12-24): s7, town 2 on 7ca73695 - the right's 16 tanks
  // held 'too steep' at 14,357 by standing neutral capital #109, its steel and core vault across the road 10-11 rows over it, past a
  // tank's climb on to a building (STEP_BUILT): no crew grades a standing building, men pass it, tanks waited for good. A COMPUTER side's
  // tank HELD ('too steep' / 'no room') BREACH_WAIT s at a face of a standing NEUTRAL building's cells - not a plate, not ruined, not a
  // centre-fortress blockhouse, never a side's own nor the enemy's (the sieges' and core rules'), never with a hand-played unit in it -
  // SHELLS it on its support spot (pw-units' supportSpot: its lowest storey's near-side support) till it is ruined, then drives over the
  // heap; BREACH_FOR s at most, then let go and the building struck off BREACH_AGAIN s
  const BREACH_WAIT = 20, BREACH_FOR = 120, BREACH_AGAIN = 300;
  // (it backs off first to BREACH_BACK from the support it shells: held at the wall its gun could not be laid on it - the suite, s7: 12 cells
  // off, the order given, not one round fired in 60 s)
  const BREACH_BACK = PW.sc(160);
  const TANK_SHARE = [0.15, 0.5];   // its tanks' share of its men and tanks (a squad 3 men) against an enemy all armour .. all men
  const WAVE = 6;               // gathered units that make a wave
  const HACK_EVERY = [70, 110]; // s between hack attempts
  const GUARD_EVERY = [20, 35]; // s between looks at its towers' guard posts
  const GUARD_NEAR = PW.sc(1600);     // cells a trooper is sent to a guard post from at most
  const GUARD_FIRST = 45;       // s into the match before its first post
  const SIEGE_EVERY = [8, 14];  // s between looks at the enemy capitals' cores in its sight (N145)
  const SIEGE_NEAR = PW.sc(1200);     // cells a free unit is sent at a core from at most
  // THE FRONT CLEARED, THEN THE CAPITAL (the user's 12-21 ruling, first priority: 'units automatically destroy every enemy building and
  // core in front of them until that territory cannot rebuild, and keep going until they reach the opposing side's main capital
  // bunker'): a core is a unit's to go for - the siege's, the tanks' hunt, the men's and mechs' - only AHEAD of it, on its side's way
  // to the foe, FRONT_BACK behind at most; what it has passed is not turned back for, and with nothing ahead within reach the strike
  // takes it on to the starting capital. Before: the nearest core of any territory it knew, either way - s11's last push at 45 min,
  // 5-12 tanks on the left's b100/b126/b129/b130 round about, 3-9 on the start capital (i10ps/endgame.js)
  const FRONT_BACK = PW.sc(200);
  // EXPOSED CORES FIRST (the user's 12-21 live report: 'units are still ignoring exposed enemy cores. They should be prioritized to be
  // destroyed before they progress forward. Units will go out of their way to destroy enemy cores the most efficient way given their
  // circumstances'): a core out in the open - its ball freed over its ruin (pw-cores' free: any hit kills it) or its vault laid open,
  // first; then a ruin's, an orb in its open pit, a standing core column - is taken before the walk goes on, either way of it, by the nearest BARE_MAX of the side's units within BARE_NEAR: free ones, and
  // ones sent at a sealed core further off than it. Looked at every BARE_EVERY s, not the siege's 8-14: a freed ball floats a few
  // seconds and goes home. Before: only the siege's look, nearest-first among every core, and only ahead of the unit (5d3a73a)
  const BARE_EVERY = 2;         // s between looks for exposed cores
  const BARE_NEAR = PW.sc(1200);       // cells a unit is sent at an exposed core from at most, either way
  const BARE_MAX = 3;           // units sent at one exposed core (any hit kills a freed ball)
  // THE CENTRE MOUNTAIN, THE SECOND OBJECTIVE (the user's 12-22; board/CENTRE-FORT-S2-PLAN-ps.md, approved with its four answers): once
  // a computer side holds MOUNT_FROM field units, MOUNT_SHARE of them (MOUNT_MIN-MOUNT_MAX), the free ones nearest the massif, are a
  // DETACHMENT at the fortress's blockhouse cores (WGM's PW.centreFort, S1) till it is taken; the main army keeps its strike at the
  // starting capital. Not on a person's side: the player decides
  const MOUNT_FROM = 12, MOUNT_SHARE = 0.25, MOUNT_MIN = 4, MOUNT_MAX = 12;
  // (the fix, board/CENTRE-FORT-S2-FIX-PLAN-ps.md, the user's approval 12-22 - the trace: 302 sent, 99 dead on the PLAIN on the march,
  // the rest shot on the flank by the garrison, the tanks held at the foot with no line to a blockhouse, no core scratched):
  //   1. drawn only from units within MOUNT_NEAR of the massif - no march across the map through the enemy's army;
  //   2. its TANKS do not climb: each takes a firing spot on the plain on its side - its gun's line to the nearest blockhouse open,
  //      within its core reach - and shells the blockhouse from there till its vault is laid open;
  //   3. its side's LAUNCHERS lay a salvo on the nearest standing blockhouse every MOUNT_SALVO s while the detachment is on it;
  //   4. its MEN wait at the massif's foot on their side till a blockhouse's vault is open or its garrison is down to MEN_GO - then go
  const MOUNT_NEAR = PW.sc(2000), MOUNT_SALVO = 60, MEN_GO = 1;
  const NO_SPOT_FOR = 180;   // (SPOT_REACH: a tank released for want of a spot it reaches is not drawn to the mountain again this long)
  const SIEGE_MAX = 10;         // units sent at one core at a time
  const SIEGE_STALL = 30;       // s a unit on a core may get no nearer it before it is let go (see siege)
  const SIEGE_GAIN = PW.sc(16);        // cells nearer that count as getting nearer
  const SIEGE_REACH = PW.sc(220);      // cells off its core within which a unit is at it, not on its way
  const SIEGE_BAR = 90;         // s a unit let go is not sent at that building again
  const CROSS_WAIT_MEN = 4, CROSS_WAIT_FOR = 60, CROSS_WAIT_NEAR = PW.sc(160);   // (CROSS_WAIT: men waiting at one water, s, cells off it)
  if (PW.CROSS_WAIT === undefined) PW.CROSS_WAIT = true;
  const CROSS_EVERY = [6, 10];  // s between looks at its men's ways meeting deep water (the user's 12-13 lake ruling)
  const CROSS_LOOK = PW.sc(600);       // cells ahead of a man on his way it looks for water too deep to wade
  const CROSS_RETRY = 45;       // s before it asks again where a bridge was refused it (its war chest short)
  const UPGRADE_EVERY = [30, 55]; // s between looks at which city to raise (N116)
  const UPGRADE_FIRST = 60;     // s into the match before its first look
  // The adaptive mind: how it weighs a field, and how it fights
  const POSTURE_EVERY = 8;      // s between its looks at how the field stands
  const POWER = { trooper: 1, tank: 4, mech: 8, jet: 3 };   // a unit's weight in a fight, a trooper's the unit
  const DOOR = PW.sc(700);             // cells past its front the enemy is at its door
  const WAVE_RUSH = 4;          // a rushing wave
  const REACH = PW.sc(420);            // cells round a unit of its own an enemy is in the fight
  const RETREAT = 0.3;          // the share of its armour under which a unit falls back
  const FOCUS_LOOK = 8;         // s a man in hand may stand not firing before he is let go to his own way
  const SKIP_FOR = 20;          // s the target he could not reach is not given him again
  // (its first launcher early: N114's artillery is placed on its bases, a work of the defence)
  const MIX = ['trooper', 'trooper', 'launcher', 'trooper', 'tank', 'trooper', 'trooper', 'trooper', 'tank', 'dome', 'trooper', 'mech', 'jet', 'patriot', 'heli'];
  // (H5 - ITS HELICOPTERS: board/HELICOPTERS-PLAN-ps.md 6, the user's yes 12-24. Bought in its mix, HELI_MAX at once; flown by air(). flags=HELI_AI:0 - none bought, none flown)
  if (PW.HELI_AI === undefined) PW.HELI_AI = true;
  const HELI_MAX = 2;           // its helicopters at once
  const HELI_LOOK = 3;          // s between its looks at each
  const HELI_HURT = 0.4;        // of its armour: under it, home
  const HELI_LIFT = PW.sc(500), HELI_LIFT_MIN = 3;   // cells its own men stand off it to be taken aboard; the fewest worth a lift
  const HELI_REACH = PW.sc(7000);   // cells to an open enemy core it lifts men to at most
  const HELI_FIELD = PW.sc(3000);   // cells of its army's body the enemy's armour it rockets lies within
  const HELI_FLARES_SAFE = 6;   // flares it needs to go into an enemy Patriot's reach
  const HELI_HOME_NEAR = PW.sc(1300);   // cells off its home it fills its pods within (PW.helis' REARM_NEAR - land()'s widest look: set down further, the flattest it found there, it rose and set down in the same place again, round and round)
  const HELI_BOARD_FOR = 60;    // s a man given to a lift may take to board before he is let go
  const HELI_BACK = PW.sc(300), HELI_THERE = PW.sc(60), HELI_DOWN = PW.sc(240);   // (cells off its drop it begins to let down)   // cells behind its army's body it waits; cells off a mark it is there

  // (opts.builder - the user's 12-19 prompted options, WGM's auto-builder for the PERSON's side: a brain that only builds - seeds,
  // the capital over enemy ruins, turrets and artillery - and nothing else: no fight, attack, arm, siege, guard, hack, bombard or
  // upgrade (the person's). opts.reserve() - HM never spent below it, by either brain: the person's saving for an offer)
  function create(match, side, opts = {}) {
    const reserve = typeof opts.reserve === 'function' ? opts.reserve : () => 0;
    const afford = (hm) => G.purse(match, side).hm - hm >= reserve();
    const G = PW.game, world = match.world;
    // (its own dice, from the match's seed and its side: the same match plays the same way)
    const random = PW.createRandom((match.seed || 1) * 7 + (side === 'left' ? 11 : 23));
    const between = ([a, b]) => a + random() * (b - a);
    const brain = { side, think: between(THINK), seedAt: between(SEED_EVERY), seedN: 0, seeds: 0, tried: 0, last: '',
      deployAt: 4 + random() * 4, mixN: 0, deployed: 0, waves: 0, hackAt: between(HACK_EVERY), hacks: 0, rebuilt: 0, doing: '',
      bombardAt: between(BOMBARD_EVERY) };
    const dir = () => match.sides[side].dir;

    // Grow: a seed out past its front, a little further each try, in the kind whose turn it is.
    function grow() {
      if (match.clock < brain.seedAt) return false;
      const purse = G.purse(match, side);
      if (purse.hm < KEEP_HM || !afford(KEEP_HM)) { brain.seedAt = match.clock + 6; return false; }
      // (out from its towns' front - a military seed may go on to the posts' ground, the others not)
      const kind = SEED_ORDER[brain.seedN % SEED_ORDER.length];
      const front = G.frontOf(match, side, kind !== 'military');
      // (a few spots out from the front - the first the rules take; a person tries a few too)
      // (and from a lake's far shore, if a lake lies before its front: every spot on its water, the left
      // of s7 planted 3 seeds in a match - 981 tried, each 'open water' - and its army stood at the
      // population its three towns gave it, while the right planted 13, 851a276 and d3d78c9)
      const took = (x) => {
        brain.seeds += 1;
        brain.last = `${kind} at ${Math.round(x)}`;
        brain.seedN += 1;
        // (rushing, it seeds at half the pace)
        brain.seedAt = match.clock + between(SEED_EVERY) * (brain.posture === 'rush' ? 2 : 1);
        return true;
      };
      // (a FARM behind its starting capital - between it and its own end of the map - and the military
      // out in front: the user's 12-17 order 6, the bunker set back with farms and homes behind it, WGM's
      // capital growth. Tried there first, out from its back edge towards the map's end; then the front)
      const home = kind === 'farm' ? world.capitalGrowth.cities.find((c) => c.kind === 'capital' && c.faction === side && c.start && !c.fallen) : null;
      if (home) {
        const back = dir() > 0 ? home.edge.left : home.edge.right;
        for (let k = 0; k < BACK_TRIES; k += 1) {
          const x = back - dir() * PW.sc(160 + k * 110 + random() * 80);
          if (x < PW.sc(120) || x > world.width - PW.sc(120)) break;
          brain.tried += 1;
          const r = G.seed(match, side, kind, x);
          if (r.ok) return took(x);
          brain.last = `${kind}: ${r.note}`;
        }
      }
      let from = front;
      const near = front + dir() * PW.sc(160);
      if (wetNear(near)) {
        let x = near;
        for (let n = 0; n < 160 && wetNear(x) && x > 1 && x < world.width - 2; n += 1) x += dir() * PW.sc(20);
        if (!wetNear(x)) from = x - dir() * PW.sc(120);
      }
      // (and on past a town not its own standing before it - its claim, a neutral town's most: s7's left
      // tried 180 spots in front of the neutral town at 5659-6014 from minute 10 to 20, each 'claimed by
      // capital 1' or, a military seed pressed into that town's gaps, 'the works would not fit', and
      // planted 3 - its town stood at 21 buildings while the right's grew to 42 and raised 16 roof guns.
      // PS's growth trace, 12-16)
      const pastTown = (x) => {
        for (const c of world.capitalGrowth.cities) {
          if (!c.fallen && c.faction !== side && x > c.edge.left - CLAIM_PAD && x < c.edge.right + CLAIM_PAD) return dir() > 0 ? c.edge.right : c.edge.left;
        }
        for (const s of world.settlements || []) {
          if (!s.adopted && x > s.streetLeft - TOWN_PAD && x < s.streetRight + TOWN_PAD) return (dir() > 0 ? s.streetRight : s.streetLeft) + dir() * (TOWN_PAD - CLAIM_PAD);
        }
        return null;
      };
      for (let k = 0, jumps = 0; k < 6; k += 1) {
        const x = from + dir() * PW.sc(160 + k * 110 + random() * 80);
        const edge = jumps < 3 ? pastTown(x) : null;
        if (edge !== null) { from = edge + dir() * (CLAIM_PAD - PW.sc(160)); jumps += 1; k = -1; continue; }
        brain.tried += 1;
        const r = G.seed(match, side, kind, x);
        if (r.ok) return took(x);
        brain.last = `${kind}: ${r.note}`;
      }
      // (nowhere would take it: another kind next time, a little later)
      brain.seedN += 1;
      brain.seedAt = match.clock + 8;
      return false;
    }

    // Rebuild over the ruins: an enemy capital fallen within sight - its own capital goes there.
    function rebuild() {
      if (!afford(KEEP_HM)) return false;
      const eng = world.capitalGrowth;
      const fallen = eng.cities.filter((c) => c.fallen && c.kind === 'capital' && c.faction === G.other(side));
      for (const f of fallen) {
        if (eng.cities.some((c) => c.overRuins === f.id && c.faction === side && !c.fallen)) continue;
        for (let k = 0; k < 8; k += 1) {
          const x = Math.round((f.edge.left + f.edge.right) / 2 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * PW.sc(90));
          const r = G.seed(match, side, 'capital', x);
          if (r.ok) { brain.rebuilt += 1; brain.last = `capital over the ruins at ${x}`; return true; }
          brain.last = `ruins: ${r.note}`;
        }
      }
      return false;
    }

    // Upgrade (N116: no city levels by itself in a match): every so often it buys a level for the
    // city that holds it back most - a capital when its army is at its population, a farm when its
    // soft materials run low, else a military base (the highest, for the units it opens), then the
    // cheapest - keeping back what its growth needs (a level bought in the first seconds left it too
    // poor ever to plant a seed again: the matrix's catch) - and not before its first minute.
    function upgrade() {
      const eng = world.capitalGrowth;
      if (!eng.manual || match.clock < (brain.upgradeAt ?? UPGRADE_FIRST)) return false;
      brain.upgradeAt = match.clock + between(UPGRADE_EVERY);
      const mine = eng.cities.filter((c) => c.faction === side && !c.fallen && c.level < eng.topLevel(c));
      if (!mine.length) return false;
      const p = G.purse(match, side);
      // (of its cities of a kind, one that can rise now - N122: not one still growing from its last)
      const pick = (kind) => mine.filter((c) => c.kind === kind && G.canUpgrade(match, side, c).ok)
        .sort((a, b) => (kind === 'military' ? b.level - a.level : a.level - b.level))[0];
      const order = [];
      // (its posture first: fortifying or rushing, its military; building, what holds it back)
      if (brain.posture === 'fortify' || brain.posture === 'rush') order.push('military');
      if (G.fielded(match, side) + 3 > G.armyCap(match, side)) order.push('capital');
      if (p.sm < 120) order.push('farm');
      if (brain.posture !== 'rush') order.push('military', 'capital', 'farm');
      // (N139 exposed: a rushing commander with no military city burned its 30-55 s cadence on
      // empty picks for whole matches - each look armed the clock and bought nothing. Rushing,
      // it still raises its capital when the military has nothing to raise.)
      else order.push('capital');
      for (const kind of order) {
        const c = pick(kind);
        if (!c) continue;
        const can = G.canUpgrade(match, side, c);
        if (!can.ok || p.hm < can.cost + KEEP_HM || !afford(can.cost)) continue;
        const r = G.upgrade(match, side, c);
        if (r.ok) { brain.upgrades = (brain.upgrades || 0) + 1; brain.last = `${c.kind} ${c.id} to level ${c.level}`; return true; }
        brain.last = `upgrade ${c.kind} ${c.id}: ${r.note}`;
      }
      return false;
    }

    // The offers (PW.game.offersOn - the computer's side buys off the same cards as the person's)
    const offering = () => !!(G.offersOn && G.buyOffer && G.offersOn(match));
    const bought = (key) => { const o = brain.bought || (brain.bought = {}); o[key] = (o[key] || 0) + 1; brain.last = `offer: ${key}`; };
    // (fresh units to the rally point, a group as one)
    const gather = (units) => {
      const list = units.filter((u) => u && !u.dead && u.game);
      if (!list.length) return;
      G.order(match, list, { type: 'move', x: rally(list[0]) });
      for (const u of list) { u.game.order = { type: 'gather' }; u.game.adopted = true; }
    };
    // (the bays' vehicles - PW.game's stage 6, WGM's: a tank or a mech ordered comes out of its base's bay later, on 'auto' - gathered
    // when it does, as a deploy's unit was gathered at once; a wave let go is 'auto' too, but was gathered before it went: adopted)
    function adopt() {
      const fresh = G.unitsOf(match, side).filter((u) => u.game && !u.game.adopted && u.game.order && u.game.order.type === 'auto' && (u.game.kind === 'tank' || u.game.kind === 'mech'));
      if (fresh.length) { gather(fresh); brain.adopted = (brain.adopted || 0) + fresh.length; }
    }
    // (a man's place or a tank's: its tanks' share of its men and tanks kept to the enemy's men's share of what it fields in its sight -
    // a tank's shells in a knot of men; against armour, squads - cheap, many, spread, with a grenade and a charge)
    function versus() {
      let men = 0, armour = 0, mine = 0, tanks = 0;
      for (const u of G.unitsOf(match, G.other(side))) {
        if (!field(u) || u.kind === 'jet' || (PW.vision && !PW.vision.sees(world, side, u.x))) continue;
        if (u.kind === 'trooper') men += 1; else armour += powerOf(u);
      }
      for (const u of G.unitsOf(match, side)) if (field(u)) { if (u.kind === 'trooper') mine += 1; else if (u.kind === 'tank') tanks += 1; }
      const share = men + armour ? men / (men + armour) : 0.5;
      const want = TANK_SHARE[0] + (TANK_SHARE[1] - TANK_SHARE[0]) * share;
      return tanks / Math.max(1, tanks + mine / 3) < want ? 'tank' : 'squad';
    }
    // (its army's body: the median x of the forward quarter of its field units - one forerunner is not the army)
    function body() {
      const xs = G.unitsOf(match, side).filter((u) => field(u) && u.kind !== 'jet').map((u) => u.x * dir()).sort((a, b) => b - a);
      if (!xs.length) return null;
      const q = xs.slice(0, Math.ceil(xs.length / 4));
      return q[Math.floor(q.length / 2)] * dir();
    }
    // (H5 - ITS HELICOPTERS, see HELI_MAX: each looked at every HELI_LOOK s, on its own order 'air' - never 'auto', so the sieges, the
    // core hunts and the advance pass it over - and given the first of: home, to fill its pods (hurt, or its rockets spent); a LIFT -
    // men of its own by it, an enemy core lying open or the centre fortress not yet taken: aboard, flown there, down; its ROCKETS on the
    // enemy's armour by its army's front - not into an enemy Patriot's reach with its flares low; else over its army's body)
    function air() {
      if (!PW.helis || PW.HELI_AI === false) return;
      const foe = G.other(side), now = match.clock;
      // (its men given to a lift: aboard, marked so; out of it again - set down, or its helicopter lost under them, or never boarded in
      // HELI_BOARD_FOR s - each on to its business: the open core it was lifted to, or its own way)
      const waiting = new Set();
      for (const h of G.unitsOf(match, side)) if (h.kind === 'heli' && h.pickUp) for (const u of h.pickUp.men) waiting.add(u);
      for (const u of G.unitsOf(match, side)) {
        const lo = u.heliLift;   // (kept on the man: set down, pw-heli gives him 'hold')
        if (!lo || u.kind === 'heli' || u.dead) continue;
        if (u.heli || u.slide) { lo.aboard = true; continue; }
        if (!lo.aboard && waiting.has(u) && now - lo.at < HELI_BOARD_FOR) continue;
        u.heliLift = null;
        if (lo.core && lo.aboard) G.order(match, [u], { type: 'attack', core: lo.core }); else G.order(match, [u], { type: 'auto' });
        if (lo.aboard) brain.heliMenOut = (brain.heliMenOut || 0) + 1;
      }
      for (const h of G.unitsOf(match, side)) {
        if (h.kind !== 'heli' || h.dead || h.down) continue;
        const g = h.game || (h.game = { side, kind: 'heli', order: { type: 'air' }, goal: null, born: now });
        if (g.order.type !== 'air') g.order = { type: 'air', task: null };
        const o = g.order;
        o.hp0 = o.hp0 || h.hp;
        // (its men all set down: the lift done - see the men's own release above)
        if (o.men && o.men.length && !(h.cabin && h.cabin.length) && !h.fastRope) { o.men = null; o.core = null; o.task = null; brain.heliDrops = (brain.heliDrops || 0) + 1; }
        if (now < (o.next || 0)) continue;
        o.next = now + HELI_LOOK;
        const cmd = (c) => PW.units.order(world, h, c);
        const cabin = (h.cabin || []).filter((u) => !u.dead).length;
        // (a lift on its way: flown there, then down - by its door on the ground, or the rope where it cannot set down)
        if (o.task === 'lift' && cabin) {
          // (over it - HELI_DOWN of it: let down there, once - set down, its men out of its door; or, low over ground it cannot set down
          // on, down the rope)
          if (!o.down && Math.abs(h.x - o.dropX) > HELI_DOWN) { if (h.mode !== 'to' || Math.abs((h.tx || 0) - o.dropX) > 2) cmd({ type: 'move', x: o.dropX }); }
          else if (!o.down) { o.down = true; cmd({ type: 'land', x: o.dropX }); }
          else if (!h.fastRope && !h.unloading) PW.helis.unload(h);
          continue;
        }
        if (o.task === 'board') {
          if (cabin >= PW.helis.CARRY || (!h.pickUp && cabin)) { o.task = 'lift'; o.men = h.cabin.slice(); cmd({ type: 'move', x: o.dropX }); }
          else if (!h.pickUp) o.task = null;
          continue;
        }
        // (home: hurt, or its pods empty - set down by its base till they are full)
        const home = homeOf(h);
        if (home !== null && (h.hp < o.hp0 * HELI_HURT || h.rockets <= 0 || o.task === 'home')) {
          if (o.task !== 'home') { o.task = 'home'; cmd({ type: 'land', x: home }); brain.heliHome = (brain.heliHome || 0) + 1; }
          else if (h.onGround && h.rockets >= PW.helis.ROCKETS) o.task = null;
          else if ((!h.onGround && h.mode !== 'land') || (h.onGround && Math.abs(h.x - home) > HELI_HOME_NEAR)) cmd({ type: 'land', x: home });   // (set down away from it: up and home again)
          if (o.task === 'home') continue;
        }
        // (a lift: men of its own by it on the ground, and somewhere to take them)
        if (h.onGround && !cabin) {
          const drop = liftTarget(h);
          const men = drop && G.unitsOf(match, side).filter((u) => u.kind === 'trooper' && !u.dead && u.game && !u.inside && !u.riding && !u.heli && (u.game.order.type === 'auto' || u.game.order.type === 'gather') && Math.abs(u.x - h.x) < HELI_LIFT)
            .sort((a, b) => Math.abs(a.x - h.x) - Math.abs(b.x - h.x)).slice(0, PW.helis.CARRY);
          if (drop && men.length >= HELI_LIFT_MIN) {
            o.task = 'board'; o.dropX = drop.x; o.core = drop.core || null; o.down = false;
            for (const u of men) { u.game.order = { type: 'air' }; u.heliLift = { core: o.core, at: now, aboard: false }; }   // (theirs for now: the helicopter's)
            cmd({ type: 'pickUp', units: men }); brain.heliLifts = (brain.heliLifts || 0) + 1; brain.last = `helicopter lift: ${men.length} to ${drop.x}`;
            continue;
          }
        }
        // (its rockets on the enemy's armour by its army's front)
        if (h.rockets > 0) {
          const fx = body() ?? h.x;
          let best = null, bd = HELI_FIELD;
          for (const list of [world.tanks, world.mechs, world.defence]) for (const u of list || []) {
            if (u.dead || u.side !== foe || u.inside || (u.kind === 'defence' && u.type === 'patriot')) continue;
            const d = Math.abs(u.x - fx);
            const d2 = Math.min(d, Math.abs(u.x - h.x));   // (by its army's front, or by itself)
            if (d2 >= bd || (h.flares < HELI_FLARES_SAFE && underPatriot(u.x, u.y))) continue;
            bd = d2; best = u;
          }
          if (best) {
            if (o.target !== best || o.task !== 'attack') { o.task = 'attack'; o.target = best; cmd({ type: 'attack', target: { unit: best } }); brain.heliStrikes = (brain.heliStrikes || 0) + 1; }
            continue;
          }
        }
        // (nothing for it: over its army's body, a little behind it)
        o.task = 'over'; o.target = null;
        const bx = body();
        if (bx !== null && (h.mode !== 'to' || Math.abs((h.tx || 0) - (bx - dir() * HELI_BACK)) > HELI_THERE)) cmd({ type: 'move', x: Math.round(bx - dir() * HELI_BACK) });
      }
    }
    // (where it fills its pods: a helipad of its side's - WGM's, world.helipads kind 'base' - else its military building nearest it)
    function homeOf(h) {
      let best = null, bd = Infinity;
      for (const p of world.helipads || []) if (p && p.side === side && p.live !== false) { const x = (p.x0 + p.x1) / 2, d = Math.abs(x - h.x); if (d < bd) { bd = d; best = x; } }
      if (best !== null) return Math.round(best);
      for (const b of world.buildings || []) {
        if (!b || !b.body || b.ruined || b.type !== 'military' || G.ownerOf(b) !== side) continue;
        const x = (b.body.left + b.body.right) / 2, d = Math.abs(x - h.x);
        if (d < bd) { bd = d; best = x - dir() * ((b.body.right - b.body.left) / 2 + PW.helis.ROTOR); }
      }
      return best === null ? null : Math.round(best);
    }
    // (where a lift goes: the nearest enemy core lying open, else the centre fortress's drop pad while it is not taken)
    function liftTarget(h) {
      const foe = G.other(side);
      let best = null, bd = HELI_REACH;
      for (const b of world.buildings || []) {
        if (!b || !b.body || b.ruined || G.ownerOf(b) !== foe) continue;
        for (const k of b.cores || []) {
          if (k.dead || k.lost || !(k.free || k.breach || b.coresOpen)) continue;
          const d = Math.abs(k.x - h.x);
          if (d < bd) { bd = d; best = { x: Math.round(k.x - dir() * PW.sc(80)), core: { building: b.id, x: k.x, y: k.y } }; }
        }
      }
      if (best) return best;
      const st = PW.centreFort && PW.centreFort.state ? PW.centreFort.state(world) : null;
      if (st && st.posts && !st.taken && st.alive) {
        const pad = (world.helipads || []).find((p) => p && p.kind === 'drop' && p.live !== false);
        if (pad) return { x: Math.round((pad.x0 + pad.x1) / 2), core: null };
      }
      return null;
    }
    const underPatriot = (x, y) => (world.defence || []).some((d) => !d.dead && d.type === 'patriot' && d.side === G.other(side) && Math.hypot(d.x - x, d.y - y) < ((PW.defence && PW.defence.TYPES && PW.defence.TYPES.patriot.range) || PW.sc(4500)));
    // (THE BREACH - see BREACH_WAIT: each of its tanks held at a standing neutral building shells it down, or lets it go)
    function breach() {
      if (PW.TANK_BREACH === false) return false;
      const B = world.buildings || [], now = match.clock;
      const bar = brain.breachBar || (brain.breachBar = {});
      const posts = new Set(); if (PW.centreFort && PW.centreFort.posts) for (const p of PW.centreFort.posts(world)) { const r = PW.centreFort.record(world, p); if (r) posts.add(r.id); }
      // (a hand-played unit in it: the person's side's men inside it - never shelled while one is)
      const handIn = (b) => !!match.human && G.unitsOf(match, match.human).some((u) => !u.dead && u.inside === b.id);
      const neutralAt = (t) => {
        // (where it stopped - its stop's column on, or, the stop read anew each step, the ground ahead of its nose to sci(40) on: s7's tanks
        // stood with the building's footing a few columns past their lead wheel)
        const d = t.stopAt ? (Math.sign(t.stopAt[0] - t.x) || t.facing || 1) : (t.facing || 1);
        const sx = t.stopAt ? t.stopAt[0] : t.x + d * PW.sci(10), sy = t.stopAt ? t.stopAt[1] : t.y, span = t.stopAt ? 4 : PW.sci(30);
        for (let k = 0; k <= span; k += 1) for (let y = Math.round(sy) - PW.sci(24); y <= Math.round(sy) + 2; y += 1) {
          const o = PW.getOwner(world, Math.round(sx) + d * k, y), b = o > 0 && o < 50000 ? B[o - 1] : null;
          if (b && b.body && !b.plate && !b.ruined && !b.dismantled && !b.takenUp && (b.faction || b.side) === 'neutral' && !posts.has(b.id)) return b;
        }
        return null;
      };
      let n = 0;
      for (const u of G.unitsOf(match, side)) {
        if (u.dead || u.kind !== 'tank' || !u.game) continue;
        const br = u.game.breach;
        if (br) {
          const b = B[br.b - 1];
          // (backed off to its spot, or held on the way: now it shells)
          if (b && !b.ruined && br.stage === 'back' && (Math.abs(u.x - br.fx) <= PW.sc(20) || u.blocked || now - br.at > 20)) { br.stage = 'fire'; G.order(match, [u], { type: 'shell', x: br.sx, y: br.sy }); }
          if (!b || b.ruined || b.dismantled || now >= br.until || handIn(b)) {
            if (b && !b.ruined && !b.dismantled) bar[br.b] = now + BREACH_AGAIN;
            u.game.breach = null; u.heldAt = null;
            if (u.game.order.type === 'shell' || br.stage === 'back') G.order(match, [u], { type: 'auto' });
          }
          continue;
        }
        const held = u.blocked === 'too steep' || u.blocked === 'no room' || u.game.stuck === 'too steep' || u.game.stuck === 'no room';
        if (!held || !(u.game.order.type === 'auto' || u.game.order.type === 'attack')) { u.heldAt = null; continue; }
        if (u.heldAt == null) { u.heldAt = now; continue; }
        if (now - u.heldAt < BREACH_WAIT) continue;
        const b = neutralAt(u);
        if (!b || now < (bar[b.id] || 0) || handIn(b)) continue;
        const s = PW.units.supportSpot ? PW.units.supportSpot(b, u.x) : { x: (b.body.left + b.body.right) / 2, y: b.ground - 4 };
        const away = Math.sign(u.x - s.x) || 1, fx = Math.round(s.x + away * BREACH_BACK);
        u.game.breach = { b: b.id, until: now + BREACH_FOR, sx: Math.round(s.x), sy: Math.round(s.y), fx, at: now, stage: Math.abs(u.x - fx) > PW.sc(20) ? 'back' : 'fire' };
        if (u.game.breach.stage === 'back') G.order(match, [u], { type: 'move', x: fx, y: world.groundTop[Math.max(0, Math.min(world.width - 1, fx))] - 1 });
        else G.order(match, [u], { type: 'shell', x: Math.round(s.x), y: Math.round(s.y) });
        if (!(brain.breached || (brain.breached = new Set())).has(b.id)) { brain.breached.add(b.id); brain.breaches = (brain.breaches || 0) + 1; }
        brain.breachShots = (brain.breachShots || 0) + 1; n += 1;
        brain.last = `breach: #${b.id} (neutral ${b.kind || b.type}) in its tanks' way, shelled`;
      }
      return n > 0;
    }
    // (THE WIN PUSH - see WIN_HOLD: on, off, and the push itself at its beat)
    function winPush() {
      if (PW.WIN_PUSH === false) return false;
      const foe = G.other(side), cap = (world.capitalGrowth && world.capitalGrowth.cities || []).find((c) => c.kind === 'capital' && c.faction === foe && c.start && !c.fallen);
      if (!cap) return false;
      // (the ARMIES counted whole - riders on their tanks too, men in a building: the stall read on 3467adc, s3, had the push ended by
      // the left's levy of 43 against a threshold counted on the right's loose men only, its riders left out; the ORDERS go to the loose ones)
      const loose = (u) => field(u) && u.kind !== 'jet' && !u.inside && !u.riding;
      const army = (s) => G.unitsOf(match, s).filter((u) => field(u) && u.kind !== 'jet');
      const mine = army(side).filter(loose), theirs = army(foe), mineAll = army(side);
      const most = Math.max(WIN_FOE_LEAST, Math.round(mineAll.length * WIN_FOE_SHARE));
      // (by its COUNT only: "none of it by its seat" read an army out fighting in the field as gone - in pw-standoff's test world, two armies
      // facing at mid-map at minute 2, the right pushed on a seat the left's whole army was away from; so in any match where both armies meet)
      const small = theirs.length <= most;
      if (brain.winOn) {
        // (it ends only when the enemy's army has stood over twice the threshold for WIN_HOLD s - the start's own hold - not on one levy)
        if (theirs.length > 2 * most) { if (brain.winBig == null) brain.winBig = match.clock; if (match.clock - brain.winBig >= WIN_HOLD) { endPush(); return false; } } else brain.winBig = null;
      } else {
        if (!small || mine.length < WIN_FOE_LEAST) { brain.winSmall = null; return false; }
        if (brain.winSmall == null) brain.winSmall = match.clock;
        if (match.clock - brain.winSmall < WIN_HOLD) return false;
        brain.winOn = true; brain.winAt = 0; brain.winPushes = (brain.winPushes || 0) + 1;
      }
      if (match.clock >= (brain.winAt || 0)) {
        brain.winAt = match.clock + WIN_EVERY;
        // (the seat's main core: its main building's living core, else the capital's place)
        const b = cap.main && cap.main.placed ? (world.buildings || [])[cap.main.owner - 1] : null;
        const k = b && (b.cores || []).find((c) => !c.dead && !c.lost);
        const go = mine.filter((u) => u.game && !u.liftPlan && u.game.order.type !== 'hack' && !u.game.breach);   // (a tank breaching a neutral building in its way keeps at it - see BREACH_WAIT)
        for (const u of go) { u.game.detached = null; u.game.surge = 0; u.pushing = true; }
        if (k) G.order(match, go, { type: 'attack', core: { building: b.id, x: k.x, y: k.y } });
        else G.order(match, go, { type: 'attack', x: Math.round(cap.x), y: world.groundTop[Math.round(cap.x)] - 1 });
        // (its missile: the pin let go - the stalemate's path fires one it can pay for at a main core in its sight)
        brain.stale = true;
        brain.last = `win push: ${go.length} at the seat (${theirs.length} of the enemy afield, ${most} at most)`;
      }
      return true;
    }
    function endPush() {
      brain.winOn = false; brain.winSmall = null; brain.winBig = null;
      for (const u of G.unitsOf(match, side)) if (u.pushing) { u.pushing = false; if (u.game && u.game.order.type === 'attack') u.game.order = { type: 'auto' }; }
      brain.last = 'win push ended: the enemy has an army again';
    }
    // (the enemy's body, read as its own: the median x of the forward quarter of its field units, forward its way)
    function foeBody() {
      const foe = G.other(side), fd = match.sides[foe] ? match.sides[foe].dir : -dir();
      const xs = G.unitsOf(match, foe).filter((u) => field(u) && u.kind !== 'jet').map((u) => u.x * fd).sort((a, b) => b - a);
      if (!xs.length) return null;
      const q = xs.slice(0, Math.ceil(xs.length / 4));
      return q[Math.floor(q.length / 2)] * fd;
    }
    // (THE STANDOFF - see STANDOFF_FOR: its own mark, kept whether or not the offers are on)
    function standoff() {
      if (PW.STANDOFF_BREAK === false) return false;
      // (a surge done: its units back to 'auto')
      for (const u of G.unitsOf(match, side)) if (u.game && u.game.surge && match.clock >= u.game.surge) { u.game.surge = 0; if (!u.dead && u.game.order.type === 'attack' && !u.game.order.core) G.order(match, [u], { type: 'auto' }); }
      const x = body(), mk = brain.standMark;
      if (x === null) return false;
      if (!mk || (x - mk.x) * dir() >= STALE_GAIN) { brain.standMark = { x, at: match.clock }; return false; }
      if (match.clock - mk.at < STANDOFF_FOR || match.clock < (brain.surgeAt || 0)) return false;
      const fx = foeBody();
      if (fx === null || Math.abs(fx - x) > FACE) return false;
      const foe = G.other(side), cap = (world.capitalGrowth && world.capitalGrowth.cities || []).find((c) => c.kind === 'capital' && c.faction === foe && c.start);
      const tx = cap ? Math.round(cap.x) : Math.round(fx + dir() * PW.sc(2000));
      const go = G.unitsOf(match, side).filter((u) => field(u) && u.kind !== 'jet' && u.game && !u.inside && !u.riding && !u.liftPlan && !u.game.order.core && u.game.order.type !== 'hack' && Math.abs(u.x - x) <= SURGE_NEAR);
      if (!go.length) return false;
      G.order(match, go, { type: 'attack', x: tx, y: world.groundTop[Math.max(0, Math.min(world.width - 1, tx))] - 1 });
      for (const u of go) u.game.surge = match.clock + SURGE_FOR;
      brain.surgeAt = match.clock + STANDOFF_AGAIN; brain.standMark = { x, at: match.clock };
      brain.surges = (brain.surges || 0) + 1; brain.surged = (brain.surged || 0) + go.length;
      brain.last = `standoff: surge of ${go.length} at ${Math.round(x)} (the enemy's body at ${Math.round(fx)})`;
      return true;
    }
    // (stalled: the body not on by STALE_GAIN since its mark, STALE_FOR s - its army dead or gone home counts the time on)
    function stalled() {
      const x = body(), m = brain.staleMark;
      if (x !== null && (!m || (x - m.x) * dir() >= STALE_GAIN)) brain.staleMark = { x, at: match.clock };
      return !!brain.staleMark && match.clock - brain.staleMark.at >= STALE_FOR;
    }
    // (the missile's mark: the enemy's nearest standing core in its sight - nearest its launcher - a main bunker's first)
    function missileMark() {
      const foe = G.other(side), L = G.launcherOf(match, side), from = L ? L.x : G.frontOf(match, side, true);
      let main = null, near = null;
      for (const b of world.buildings || []) {
        if (!b || !b.body || G.ownerOf(b) !== foe) continue;
        for (const k of b.cores || []) {
          if (k.dead || k.lost || (PW.vision && !PW.vision.sees(world, side, k.x))) continue;
          const d = Math.abs(k.x - from), t = { b, k, d };
          if (PW.shots.isMain(k)) { if (!main || d < main.d) main = t; } else if (!near || d < near.d) near = t;
        }
      }
      const t = main || near;
      if (!t) return null;
      const x = Math.max(0, Math.min(world.width - 1, Math.round(t.k.x)));
      return { x, y: world.groundTop[x] - 1, b: t.b, k: t.k };
    }
    // Strike: stalled, the missile - bought when it can pay, saved for (its pin: its reserve) when it cannot; a launcher set first if
    // it has none. Not stalled, the pin let go.
    const pin = (on) => { if ((match.sides[side].saveFor === 'lrm') !== on) G.pinOffer(match, side, 'lrm'); };
    function strike() {
      if (!offering()) return false;
      if (!brain.stale) { pin(false); return false; }
      const mark = missileMark();
      if (!mark) { pin(false); return false; }
      if (!G.launcherOf(match, side)) {
        pin(false);
        return G.canArtillery(match, side, 'launcher').ok && afford(G.ARTILLERY.launcher.hm) && placeArtillery('launcher');
      }
      const can = G.canOffer(match, side, 'lrm');
      if (!can.ok) { pin(!!can.short); return false; }
      const r = G.buyOffer(match, side, 'lrm', { x: mark.x, y: mark.y });
      if (!r.ok) { brain.last = `missile: ${r.note}`; return false; }
      pin(false);
      // (its own count - brain.strikes is the siege's men sent on a strike)
      brain.missilesFired = (brain.missilesFired || 0) + 1;
      brain.struck = { x: mark.x, building: mark.b.id, main: PW.shots.isMain(mark.k), at: match.clock };
      // (the clock on the stalemate started again: the missile has its time to tell)
      brain.staleMark = { x: body() ?? (brain.staleMark ? brain.staleMark.x : mark.x), at: match.clock };
      brain.stale = false;
      brain.last = `missile at ${mark.x} (#${mark.b.id})`;
      return true;
    }

    // Arm: one deployment at a time, the next kind in its mix it can field (a kind it cannot yet -
    // its bases too low, no runway - is passed over).
    function arm() {
      if (match.clock < brain.deployAt) return false;
      // (rich, it deploys at RICH_EVERY: one unit every 3-6 s was all it ever spent - some 300 a side a
      // match - and its HM piled to 5-18 thousand by minute 30 even with its army raised, s7/s3/s11 with
      // PW.ARMY_LEVY at 0620b40; behind the same switch)
      brain.deployAt = match.clock + (PW.ARMY_LEVY && G.purse(match, side).hm >= LEVY_RICH ? RICH_EVERY : between(DEPLOY_EVERY));
      // (a small army is built whatever it costs; past that it keeps HM back for its growth)
      const army = G.unitsOf(match, side).filter((u) => !u.building && !u.mount).length;
      const keep = Math.max(army < 6 ? 20 : ARM_KEEP, reserve());
      // (but its dear kit - a drone, a mech, its artillery: DEAR HM or more - keeps back what a seed costs,
      // KEEP_HM, but fortifying. A side whose men could not get out of their base set a launcher and sent
      // drone after drone off it at 140 HM, its purse under KEEP_HM all match: it never seeded - WGM's
      // pw-game-menu s7 in the roads world, 12-15)
      const keepFor = (hm) => (hm >= DEAR && brain.posture !== 'fortify' ? Math.max(keep, KEEP_HM) : keep);
      // (N103: now and then a turret on its base at its front, where the enemy will come - once it
      // has a few men out; fortifying, at once and twice as often)
      const fortify = brain.posture === 'fortify';
      if ((army >= 4 || fortify) && match.clock >= (brain.turretAt || 0) && G.canTurret && G.canTurret(match, side).ok
        && G.purse(match, side).hm >= G.TURRET.hm + keep) {
        brain.turretAt = match.clock + (50 + random() * 40) / (fortify ? 2 : 1);
        const front = G.frontOf(match, side, true);
        for (let k = 0; k < 5; k += 1) {
          const r = G.placeTurret(match, side, front + dir() * PW.sc(40 + k * 70 + random() * 30));
          if (r.ok) { brain.turrets = (brain.turrets || 0) + 1; brain.last = `turret at ${r.mount.x}`; return true; }
          brain.last = `turret: ${r.note}`;
        }
      }
      // (its army at its population and its purse rich: a levy first - more of the army for good, bought
      // with HM (PW.game's raiseArmy, the user's option B of 12-16, behind PW.ARMY_LEVY): its HM lay unspent all
      // match, 3 to 25 thousand at minute 30, its army held at its population, and its waves were too few
      // to take a capital - s7/s3/s11 at 2e80379)
      if (PW.ARMY_LEVY && G.canRaiseArmy && G.raiseArmy && G.fielded(match, side) + 1 > G.armyCap(match, side)
        && G.purse(match, side).hm >= LEVY_RICH + ((G.ARMY_RAISE && G.ARMY_RAISE.hm) || 0) && afford((G.ARMY_RAISE && G.ARMY_RAISE.hm) || 0) && G.canRaiseArmy(match, side).ok) {
        const r = G.raiseArmy(match, side);
        if (r && r.ok) { brain.levies = (brain.levies || 0) + 1; brain.last = `levy: army ${G.armyCap(match, side)}`; return true; }
      }
      // (fortifying, its artillery first; rushing, none - men, tanks, mechs and drones)
      const mix = fortify ? MIX.filter((k) => G.ARTILLERY[k]).concat(MIX.filter((k) => !G.ARTILLERY[k]))
        : brain.posture === 'rush' ? MIX.filter((k) => !G.ARTILLERY[k]) : MIX;
      // (the offers: an assault wave whenever it can pay for it over its keep - its cooldown paces it; the muster sends it whole)
      if (offering()) {
        const P = G.offerPrice(match, side, 'assault');
        if (G.purse(match, side).hm >= P.hm + keepFor(P.hm) && G.canOffer(match, side, 'assault').ok) {
          const r = G.buyOffer(match, side, 'assault');
          if (r.ok) { brain.deployed += r.units.length; bought('assault'); gather(r.units); return true; }
        }
      }
      for (let k = 0; k < mix.length; k += 1) {
        let kind = mix[(brain.mixN + k) % mix.length];
        // (offering: a man's or a tank's place goes to a squad or a tank by what the enemy fields - the drone and the mech are their own)
        if (offering() && (kind === 'trooper' || kind === 'tank')) {
          kind = versus();
          if (kind === 'squad') {
            const P = G.offerPrice(match, side, 'squad');
            if (G.purse(match, side).hm < P.hm + keepFor(P.hm) || !G.canOffer(match, side, 'squad').ok) continue;
            const r = G.buyOffer(match, side, 'squad');
            if (!r.ok) continue;
            brain.mixN = (brain.mixN + k + 1) % mix.length;
            brain.deployed += r.units.length; bought('squad'); gather(r.units);
            return true;
          }
        }
        // (N114: the rockets and the interceptors are set on bases behind its front, not deployed)
        if (G.ARTILLERY[kind]) {
          const A = G.ARTILLERY[kind];
          if (G.purse(match, side).hm < A.hm + keepFor(A.hm) || !G.canArtillery(match, side, kind).ok) continue;
          if (!placeArtillery(kind)) continue;
          brain.mixN = (brain.mixN + k + 1) % mix.length;
          return true;
        }
        const K = G.UNIT_KINDS[kind];
        if (G.purse(match, side).hm < K.hm + keepFor(K.hm)) continue;
        const can = G.canDeploy(match, side, kind);
        if (!can.ok) continue;
        // (a base whose last hulls all stand held where the ground stopped them is passed over for
        // that kind - not HM poured into the jam - till one of them goes on, or dies: s3's left sent
        // tank after tank from #57 and #85, and they stood in its town by the dozen, 697ca50)
        let from = null;
        if (kind === 'tank') {
          const open = (can.from || []).filter((b) => !jammed(b, kind));
          if (!open.length) { brain.jammedSkips = (brain.jammedSkips || 0) + 1; continue; }
          if (open.length < (can.from || []).length) from = open.sort((p, q) => ((q.body.left + q.body.right) - (p.body.left + p.body.right)) * dir())[0];
        }
        // (offering: bought as the person buys it - the tank, drone and mech offers are these deploys, no cooldown of their own; a
        // tank from a chosen base past a jam by the deploy itself)
        // (H5: its helicopters HELI_MAX at once - those built and those in its bays' queues)
        if (kind === 'heli' && (PW.HELI_AI === false || !PW.helis || G.unitsOf(match, side).filter((u) => u.kind === 'heli' && !u.dead).length + (world.buildings || []).reduce((n, b) => n + (b && b.bay && G.ownerOf(b) === side ? (b.bay.building && b.bay.building.kind === 'heli' ? 1 : 0) + b.bay.queue.filter((q) => q.kind === 'heli').length : 0), 0) >= HELI_MAX)) continue;
        const key = { tank: 'tank', jet: 'drone', mech: 'mech', heli: 'heli' }[kind];
        const r = from ? G.deploy(match, side, kind, from) : offering() && key ? G.buyOffer(match, side, key) : G.deploy(match, side, kind);
        if (!r.ok) continue;
        brain.mixN = (brain.mixN + k + 1) % mix.length;
        brain.deployed += 1;
        if (offering() && key) bought(key);
        // (fresh units gather at the rally point; a drone flies its own way)
        if (kind !== 'jet' && kind !== 'heli') gather([r.unit]);
        return true;
      }
      return false;
    }
    // The builder's defences (opts.builder): a turret at its front now and then, and its artillery - the rockets and the interceptors -
    // set on its bases, as the full brain's arm sets them, over the reserve
    function fortifyBuild() {
      if (match.clock < (brain.buildAt || 0)) return false;
      brain.buildAt = match.clock + 8 + random() * 6;
      if (match.clock >= (brain.turretAt || 0) && G.canTurret && G.canTurret(match, side).ok && afford(G.TURRET.hm)) {
        brain.turretAt = match.clock + 50 + random() * 40;
        const front = G.frontOf(match, side, true);
        for (let k = 0; k < 5; k += 1) {
          const r = G.placeTurret(match, side, front + dir() * PW.sc(40 + k * 70 + random() * 30));
          if (r.ok) { brain.turrets = (brain.turrets || 0) + 1; brain.last = `turret at ${r.mount.x}`; return true; }
        }
      }
      for (const kind of Object.keys(G.ARTILLERY || {})) {
        const A = G.ARTILLERY[kind];
        if (!afford(A.hm) || !G.canArtillery(match, side, kind).ok) continue;
        if (placeArtillery(kind)) return true;
      }
      return false;
    }
    // (its last JAM_LAST units of a kind from base b, alive, all held by the ground - PW.game's advance,
    // g.stuck - the base is jammed for that kind)
    const JAM_LAST = 3;
    function jammed(b, kind) {
      const mine = G.unitsOf(match, side).filter((u) => !u.dead && u.kind === kind && u.game && u.game.base === b.id).sort((p, q) => (q.game.born || 0) - (p.game.born || 0)).slice(0, JAM_LAST);
      return mine.length >= JAM_LAST && mine.every((u) => u.game.stuck);
    }
    // (a launcher a little behind its front, in reach of what the enemy holds; an interceptor further
    // back, over its own ground - and where its town has built that ground up, out just ahead of the
    // front, in its sight)
    function placeArtillery(type) {
      const front = G.frontOf(match, side, true), back = type === 'launcher' ? 120 : 360;
      const spots = Array.from({ length: 10 }, (_, k) => front - dir() * PW.sc(back + k * 120 + random() * 40))
        .concat(Array.from({ length: 5 }, (_, k) => front + dir() * PW.sc(60 + k * 90)));
      for (const x of spots) {
        const r = G.placeArtillery(match, side, type, x);
        if (r.ok) { brain.artillery = (brain.artillery || 0) + 1; brain.last = `${type} at ${r.mount.x}`; return true; }
        brain.last = brain.lastArt = `${type}: ${r.note}`;
        if (!/no flat ground|beyond your vision|off the map/.test(r.note || '')) return false;   // (money, levels, the cap: no spot will do)
      }
      return artilleryFallback(type);
    }
    // (THE FALL-BACK - the Checklist's 12-23 order, board/FOLLOWUP-ai-launcher-window-ps.md: none of those spots open, its whole own
    // ground behind the front, nearest the front first, window to window with no gap (each try looks ART_STEP either side of its
    // x) to its own end of the map. A launcher has no range limit (the user's 12-17), so one far back still fires. On S2's s3 world
    // the right's 15 spots, 1,200 behind its front to 420 ahead, held no flat ground open to the sky, and it set no launcher - no
    // artillery, no missile - till its front moved. Looked for at most once every ART_AGAIN s a kind: each try is a mounts search)
    const ART_STEP = PW.sci(90) * 2, ART_AGAIN = 30;   // (pw-game's placeArtillery looks Li(90) either side of its x)
    function artilleryFallback(type) {
      if (PW.ART_FALLBACK === false) return false;   // (flags=ART_FALLBACK:0, the A/B's off)
      const now = match.clock || 0;
      brain.artTried = brain.artTried || {};
      if (now - (brain.artTried[type] ?? -Infinity) < ART_AGAIN) return false;
      brain.artTried[type] = now;
      const W = match.world.width, front = G.frontOf(match, side, true);
      for (let x = front - dir() * PW.sc(120); x > PW.sci(60) && x < W - PW.sci(60); x -= dir() * ART_STEP) {
        const r = G.placeArtillery(match, side, type, x);
        if (r.ok) { brain.artillery = (brain.artillery || 0) + 1; brain.artFar = (brain.artFar || 0) + 1; brain.last = `${type} at ${r.mount.x} (fall-back)`; return true; }
        if (!/no flat ground|beyond your vision/.test(r.note || '')) { brain.last = brain.lastArt = `${type}: ${r.note}`; return false; }
      }
      brain.last = brain.lastArt = `${type}: no flat ground open to the sky on its own ground`;
      return false;
    }
    // (the rally point: out past the home town's gate - not the far mountain posts; and for a unit
    // just come out, never back behind where it came out - a base on a mountain between its town and
    // the front sent its men back down the far side, over a crest no man walks up again (N124), and
    // they stood at its foot all match: s3, s11)
    // (THE MUSTER - PW.MUSTER, a trial behind a flag, PS with WGM 12-19: the rally moved forward to the side's own ground just short of the
    // neutral town in its gap, out of its guns' reach (MUSTER_OFF short of its near edge) - its waves walked there from home a few at a
    // time and died in the gap before they got anywhere: 327 of the right's ~400 men by minute 30 on s7, PS's death bins)
    const MUSTER_OFF = PW.sc(700);
    function musterX(gate) {
      const eng = world.capitalGrowth; if (!eng) return null;
      let best = null;
      for (const c of eng.cities) {
        if ((c.faction && c.faction !== 'neutral') || c.fallen) continue;
        const near = dir() > 0 ? (c.edge ? c.edge.left : c.x) : (c.edge ? c.edge.right : c.x);
        if ((near - gate) * dir() <= 0) continue;
        if (best === null || (near - gate) * dir() < (best - gate) * dir()) best = near;
      }
      return best === null ? null : Math.round(best - dir() * MUSTER_OFF);
    }
    const rally = (u) => {
      const home = (world.settlements || []).find((s) => s.side === side);
      const gate = home ? (dir() > 0 ? home.streetRight : home.streetLeft) : match.sides[side].home;
      let x = Math.round(gate + dir() * PW.sc(260));
      const mx = PW.MUSTER ? musterX(gate) : null;
      if (mx !== null && (mx - x) * dir() > 0) x = mx;
      return dry(u ? (dir() > 0 ? Math.max(x, Math.round(u.x + PW.sc(260))) : Math.min(x, Math.round(u.x - PW.sc(260)))) : x, u ? u.x : gate);
    };
    // (and on dry ground: a point on a lake back to its near shore, not behind `least` - where the unit
    // came out, or the gate; else on to its far one. Put mid-lake, s3's left men walked down to the
    // shore by a bridge's pier, stood there with no way to the water's middle, and never gathered -
    // in every s3 match, WGM's trace, 12-15)
    const wet = (x) => (PW.get(world, x, world.groundTop[x]) & PW.ID_MASK) === PW.M.WATER;
    const wetNear = (x) => [-PW.sc(40), 0, PW.sc(40)].some((d) => wet(Math.max(1, Math.min(world.width - 2, Math.round(x + d)))));
    const dry = (x, least) => {
      const W = world.width, at = (v) => Math.max(1, Math.min(W - 2, Math.round(v)));
      if (!wet(at(x))) return x;
      for (let gx = at(x); (gx - least) * dir() > 0; gx = at(gx - dir() * PW.sc(10))) if (!wet(gx)) return at(gx - dir() * PW.sc(30));
      for (let gx = at(x), k = 0; k < 300; k += 1, gx = at(gx + dir() * PW.sc(10))) if (!wet(gx)) return at(gx + dir() * PW.sc(30));
      return x;
    };

    // Attack: a gathered wave big enough goes its own way.
    function attack() {
      const gathered = G.unitsOf(match, side).filter((u) => u.game && u.game.order.type === 'gather');
      // (rushing: small waves early and often; building: one that grows with each it has sent)
      // (PW.WAVE_MIN, a trial behind a flag - PS, 12-19: no wave under it, whatever the posture: the rush's waves of 4 died in the
      // gaps before they got anywhere, a trickle that never arrived in strength to siege)
      let want = Math.max(brain.posture === 'rush' ? WAVE_RUSH : WAVE + Math.min(6, brain.waves), PW.WAVE_MIN | 0);
      // (the muster: it goes when MUSTER_N are there, or MUSTER_WAIT s after the first came - no trickle holds the match; a side that
      // has lost a capital at half that, not holding its men back)
      if (PW.MUSTER && !brain.winOn) {   // (no muster while it pushes - see WIN_HOLD)
        const lost = (world.capitalGrowth ? world.capitalGrowth.cities : []).some((c) => c.kind === 'capital' && c.faction === side && c.fallen);
        want = lost ? Math.ceil(MUSTER_N / 2) : MUSTER_N;
        if (!gathered.length) brain.musterSince = null; else if (brain.musterSince == null) brain.musterSince = match.clock;
        if (gathered.length && match.clock - brain.musterSince >= MUSTER_WAIT) want = 1;
      }
      if (gathered.length < want) return false;
      brain.musterSince = null;
      G.order(match, gathered, { type: 'auto' });
      brain.waves += 1;
      brain.last = `wave ${brain.waves}: ${gathered.length} units`;
      return true;
    }

    // Bombard: what fights at range - the launchers' salvos on high arcs, the jets' strikes - goes for
    // the nearest enemy building it can see, over whatever lake or mountain stops the men.
    // (its own men within SALVO_SAFE of x: no salvo there)
    const ownNear = (x) => G.unitsOf(match, side).some((u) => !u.dead && u.kind !== 'jet' && u.kind !== 'defence' && Math.abs(u.x - x) < SALVO_SAFE);
    function bombard() {
      if (match.clock < brain.bombardAt) return false;
      brain.bombardAt = match.clock + between(BOMBARD_EVERY);
      const foe = G.other(side);
      // (N114: a launcher stands on its base now - its own placed ones and its buildings' fire too)
      const shooters = G.unitsOf(match, side).filter((u) => u.kind === 'jet' || (u.kind === 'defence' && u.type === 'launcher' && !u.hold));
      if (!shooters.length) return false;
      let fired = 0;
      for (const u of shooters) {
        let best = null;
        for (const b of world.buildings || []) {
          // (the enemy's - never a neutral town now, nor where its own men stand: the neutral towns lie at
          // each side's front, and its salvos fell on its own men going through them - 32 of the left's and
          // 68 of the right's killed by blasts with no enemy within 800 cells, s7 at 2e80379; the advance has
          // passed through neutral towns since 12-14)
          const owner = G.ownerOf(b);
          if (!G.standing(b) || owner !== foe) continue;
          const bx = (b.body.left + b.body.right) / 2;
          if (ownNear(bx)) continue;
          if (PW.vision && !PW.vision.sees(world, side, bx)) continue;
          const d = Math.abs(bx - u.x);
          // (no reach for a launcher's salvo - the user's, 12-17: no range limit; pw-defence lays it)
          // (a spot on it of its own each salvo, not one hole - the user's 12-14 - on its supports: its lowest
          // storey on the launcher's side, to bring it DOWN - the user's 12-18, PW.units' supportSpot; and laid
          // closer on one it sees now than on one it only knows)
          if (!best || d < best.d) { const r = random(), q = random(), s = PW.units.supportSpot(b, u.x, r, q); best = { d, x: s.x, y: s.y, spread: PW.vision && PW.vision.sees(world, side, bx) ? 0.5 : 1.5 }; }
        }
        if (!best) continue;
        G.order(match, [u], { type: 'attack', x: Math.round(best.x), y: Math.round(best.y), spread: best.spread });
        fired += 1;
      }
      if (fired) brain.last = `bombard: ${fired} firing`;
      return fired > 0;
    }

    // Hack: a trooper (not one already busy at a panel) sent to the nearest enemy panel it can see.
    function hack() {
      if (match.clock < brain.hackAt) return false;
      brain.hackAt = match.clock + between(HACK_EVERY);
      const foe = G.other(side);
      const troops = G.unitsOf(match, side).filter((u) => u.kind === 'trooper' && u.game && u.game.order.type !== 'hack' && u.game.order.type !== 'air' && !u.heli);   // (H5: never a man its helicopter has)
      if (!troops.length) return false;
      let best = null;
      for (const b of world.buildings || []) {
        if (!G.standing(b) || G.ownerOf(b) !== foe || !(b.panels || []).length) continue;
        if (b.type !== 'military' && b.type !== 'population') continue;
        if (b.type === 'military' && (b.hackedUntil || 0) > match.clock) continue;
        const p = b.panels[0];
        if (PW.vision && !PW.vision.sees(world, side, p.x)) continue;
        for (const t of troops) {
          const d = Math.abs(t.x - p.x);
          if (!best || d < best.d) best = { d, t, b, p };
        }
      }
      if (!best) return false;
      const spot = G.standAt(world, best.p, best.b);
      G.order(match, [best.t], { type: 'hack', x: spot.x, y: spot.y + 1, target: { building: best.b, x: best.p.x, y: best.p.y } });
      brain.hacks += 1;
      brain.last = `hacker sent to ${best.b.type} ${best.b.id}`;
      return true;
    }

    // Guard (the user's, 12-13: the computer boards its lifts - one rider a column - climbs to the panel
    // and guards it): a trooper of its own up the lift of its towers nearest the enemy, to stand by the
    // panel there against the enemy's hackers - a few posts, more as its army grows. A post left empty -
    // its guard dead, or taken off it - is filled at a later look. A free act, as raising a city is,
    // beside the one thing a look: in the chain it would starve as upgrade did (N139).
    function guard() {
      if (match.clock < GUARD_FIRST || match.clock < (brain.guardAt || 0)) return false;
      brain.guardAt = match.clock + between(GUARD_EVERY);
      const posts = brain.posts || (brain.posts = new Map());
      for (const [id, u] of posts) {
        const o = u && !u.dead && u.game ? u.game.order : null;
        if (!o || o.type !== 'guard') { posts.delete(id); continue; }
        // (its tower down or set down afresh - a level-up's new record, posted again under its new id -
        // or its ride over short of the post, the column dead: let go to his own way. Kept, eight guards
        // stood at one tower's foot all match, s11, round 2)
        const b = o.target && o.target.building, live = b && G.standing(b) && world.buildings[b.id - 1] === b;
        const there = Math.abs(u.y - (o.y - 1)) <= PW.sc(6) && Math.abs(u.x - o.x) <= PW.sc(12);
        if (!live || (!u.liftPlan && !u.riding && !there)) { u.game.order = { type: 'auto' }; posts.delete(id); brain.unposted = (brain.unposted || 0) + 1; }
      }
      const army = G.unitsOf(match, side).filter((u) => u.kind === 'trooper' && u.game);
      if (posts.size >= 2 + Math.floor(army.length / 15)) return false;
      const free = army.filter((u) => (u.game.order.type === 'auto' || u.game.order.type === 'gather') && !u.inside && !u.liftPlan && !u.riding);
      if (!free.length) return false;
      const ducts = PW.ducts && PW.ducts.of ? PW.ducts.of(world) : null;
      if (!ducts || !ducts.list.length) return false;
      // (its towers with a panel and a live lift, the nearest the enemy first)
      const foeX = G.frontOf(match, G.other(side), true);
      const towers = (world.buildings || []).filter((b) => b && !posts.has(b.id) && G.standing(b) && G.ownerOf(b) === side && (b.panels || []).length
        && (b.type === 'military' || b.type === 'population') && ducts.list.some((d) => d.owner === b.id && d.strength >= 0.5))
        .sort((p, q) => Math.abs(p.panels[0].x - foeX) - Math.abs(q.panels[0].x - foeX));
      for (const b of towers) {
        const p = b.panels[0];
        let best = null;
        for (const t of free) { const d = Math.abs(t.x - p.x); if (d <= GUARD_NEAR && (!best || d < best.d)) best = { d, t }; }
        if (!best) continue;
        const spot = G.standAt(world, p, b);
        G.order(match, [best.t], { type: 'guard', x: spot.x, y: spot.y + 1, target: { building: b, x: p.x, y: p.y } });
        if (PW.troops && PW.troops.rideTo && !best.t.liftPlan) PW.troops.rideTo(world, best.t, b.id, spot.y, spot.x);
        posts.set(b.id, best.t);
        brain.guards = (brain.guards || 0) + 1;
        brain.last = `guard posted in ${b.type} ${b.id}`;
        return true;
      }
      return false;
    }

    // Siege (N145, the computer's half: its main aim the enemy's cores): every so often the living cores of
    // the enemy's capitals in its sight, the nearest its army first - its free units near one (its own
    // way, not in the hand, not on a lift) are sent at it: they shell the building over it open, then the
    // core, till it is gone (PW.units' attack on a core), and are on their own way again. A capital falls
    // when none of its buildings' cores lives - the win (N6/N8). Never sent, the armies fought round the
    // enemy's towns for fifty minutes and no capital fell: s11, round 2.
    // (x on its side's way to the foe from u, FRONT_BACK behind at most - see FRONT_BACK)
    const ahead = (u, x) => (x - u.x) * dir() >= -FRONT_BACK;
    // (the foe's cores out in the open, in its sight now - see BARE_EVERY - each sent its nearest BARE_MAX)
    function bare() {
      if (match.clock < (brain.bareAt || 0)) return false;
      brain.bareAt = match.clock + BARE_EVERY;
      const foe = G.other(side), open = [];
      for (const b of world.buildings || []) {
        // (and the centre fortress's blockhouses - neutral, every side's to take: the plan's answer 2, the massif only)
        const fort = !!b && (b.faction || b.side) === 'neutral' && PW.centreFort && PW.CENTRE_FORT !== false && PW.centreFort.isPost(world, b);
        if (!b || !b.body || !b.cores || b.plate || ((b.faction || b.side) !== foe && !fort)) continue;
        for (const k of b.cores) {
          if (k.dead || k.lost || (PW.vision && !PW.vision.sees(world, side, k.x, k.y))) continue;
          // (out in the open: a freed ball or a vault laid open - any hit kills it - first; then a ruin's, an orb in its open pit, a
          // standing core column)
          const rank = k.free || k.breach || b.coresOpen ? 0 : b.ruined || k.orb || k.standing ? 1 : -1;
          if (rank >= 0) open.push({ b, k, rank });
        }
      }
      if (!open.length) return false;
      const army = G.unitsOf(match, side).filter((u) => !u.dead && u.game && u.kind !== 'jet' && u.kind !== 'defence' && !u.building && !u.mount && !u.inside && !u.riding && !u.liftPlan);
      // (done with its core - PW.units has it on its own way again - as the siege lets it go; on the person's side only those this sent, the person's own orders the person's)
      for (const u of army) if ((!opts.builder || u.game.order.bare) && u.game.order.type === 'attack' && u.game.order.core && (!u.order || u.order.type !== 'attack' || u.orderDone)) { u.game.order = { type: 'auto' }; u.orderDone = null; }
      const at = (u, b, k) => u.game.order.core && u.game.order.core.building === b.id && Math.abs(u.game.order.core.x - k.x) < 2;
      const onBare = (u) => open.some(({ b, k }) => at(u, b, k));
      const dist = (u, k) => Math.hypot(u.x - k.x, u.y - k.y);
      // (free, or - the computer's own - on a sealed core further off than this one)
      const can = army.filter((u) => u.game.order.type === 'auto' || (!opts.builder && u.game.order.type === 'attack' && u.game.order.core && !onBare(u)));
      const farOn = (u) => (u.game.order.core ? Math.hypot(u.x - u.game.order.core.x, u.y - u.game.order.core.y) : Infinity);
      const nearest = (k) => can.reduce((d, u) => Math.min(d, dist(u, k)), Infinity);
      open.sort((p, q) => p.rank - q.rank || nearest(p.k) - nearest(q.k));
      let sent = 0;
      for (const { b, k } of open) {
        const on = army.filter((u) => at(u, b, k)).length;
        const pick = can.filter((u) => Math.abs(u.x - k.x) <= BARE_NEAR && dist(u, k) < farOn(u) && !(u.game.coreBar && u.game.coreBar.building === b.id && match.clock < u.game.coreBar.until))
          .sort((p, q) => dist(p, k) - dist(q, k)).slice(0, Math.max(0, BARE_MAX - on));
        if (!pick.length) continue;
        G.order(match, pick, { type: 'attack', core: { building: b.id, x: k.x, y: k.y }, bare: true });
        for (const u of pick) can.splice(can.indexOf(u), 1);
        sent += pick.length;
      }
      brain.bareSent = (brain.bareSent || 0) + sent;
      return sent > 0;
    }
    // (the detachment at the centre fortress - see MOUNT_FROM)
    function mountain() {
      const F = PW.centreFort;
      if (!F || PW.CENTRE_FORT === false || match.clock < (brain.mountAt || 0)) return false;
      brain.mountAt = match.clock + between(SIEGE_EVERY);
      if (F.taken(world)) { if (!brain.mountReleased && PW.FORT_RELEASE !== false) releaseMountain(F); return false; }   // (flags=FORT_RELEASE:0 the old way)
      const forts = [];
      for (const p of F.posts(world)) {
        const b = F.record(world, p);
        if (!b || p.lost || !b.cores || !G.livingCore(b, world)) continue;
        // (its core laid open first, if one of its cores is - else its first living one)
        const k = b.cores.find((c) => !c.dead && !c.lost && (c.free || c.breach)) || b.cores.find((c) => !c.dead && !c.lost);
        if (!k) continue;
        const open = !!(k.free || k.breach || b.coresOpen), men = p.garrison ? p.garrison.men.filter((u) => !u.dead).length : 0;
        forts.push({ p, b, k, open, ready: open || men <= MEN_GO });
      }
      if (!forts.length) return false;
      const mx = F.x(world), d = dir();
      const army = G.unitsOf(match, side).filter((u) => !u.dead && u.game && u.kind !== 'jet' && u.kind !== 'defence' && !u.building && !u.mount);
      if (army.length < MOUNT_FROM) return false;
      const want = Math.max(MOUNT_MIN, Math.min(MOUNT_MAX, Math.round(army.length * MOUNT_SHARE)));
      // (the massif's foot on its side: the first column out from the middle where the ground is down to the plain's)
      const plain = world.groundTop[Math.max(0, Math.min(world.width - 1, Math.round(mx - d * PW.sc(1800))))];
      let footX = mx; for (let x = mx; Math.abs(x - mx) < PW.sc(1800); x -= d * PW.sci(8)) { footX = x; if (world.groundTop[x] >= plain - PW.sc(30)) break; }
      const near = (u) => Math.abs(u.x - mx) <= MOUNT_NEAR;
      const mine = army.filter((u) => u.game.detached === 'mountain');
      const free = army.filter((u) => u.game.order.type === 'auto' && !(match.clock < (u.game.noSpot || 0)) && !u.game.order.core && !u.inside && !u.riding && !u.liftPlan && !u.game.detached && near(u))
        .sort((p, q) => Math.abs(p.x - mx) - Math.abs(q.x - mx)).slice(0, Math.max(0, want - mine.filter((u) => !u.dead).length));
      for (const u of free) u.game.detached = 'mountain';
      let sent = 0;
      for (const u of mine.concat(free)) {
        if (u.dead) continue;
        const f = forts.reduce((a, q) => (Math.abs(q.k.x - u.x) < Math.abs(a.k.x - u.x) ? q : a));
        if (u.kind === 'tank') {
          // (2: a firing spot on the plain - the line from its gun to the blockhouse open but for the blockhouse itself)
          const reach = PW.SPOT_REACH !== false;
          const spot = reach ? reachSpot(f, u) : fireSpot(f, u, footX);
          // (SPOT_REACH: no spot this tank's tracks reach from where it stands - it is not left on the climb: back to the side's strike)
          if (spot === null) { if (reach && !f.open) { u.game.detached = null; u.game.noSpot = match.clock + NO_SPOT_FOR;   /* (not drawn back to the mountain for NO_SPOT_FOR s: on s11 one pair was released and re-drawn 70 times in 90 s) */ G.order(match, [u], { type: 'auto' }); brain.spotLost = (brain.spotLost || 0) + 1; } continue; }
          // (open: at its core, as any; shut: to its spot, then at what it sees of the blockhouse)
          if (f.open) { if (!(u.game.order.core && u.game.order.core.building === f.b.id)) { G.order(match, [u], { type: 'attack', core: { building: f.b.id, x: f.k.x, y: f.k.y } }); sent += 1; } continue; }
          // (a spot its tracks do not take it to after all - stopped short, 'no room', a tunnel's mouth (s3, s11) - is struck off, and the
          // next one out looked for)
          if (Math.abs(u.x - spot.x) > PW.sc(30) && u.game.order.type === 'move' && (u.stuckFor || 0) > 6) { (brain.badSpots || (brain.badSpots = [])).push(spot.x); if (brain.fireSpots) brain.fireSpots.delete(`${f.b.id}`); u.game.spot = null; continue; }
          if (Math.abs(u.x - spot.x) > PW.sc(30)) { if (!(u.game.order.type === 'move' && Math.abs(u.game.order.x - spot.x) < 2)) G.order(match, [u], { type: 'move', x: spot.x, y: world.groundTop[spot.x] }); }
          // (there: it SHELLS the blockhouse - PW.units' 'shell', holding and firing at the point; an 'attack' on a point fired only at a foe
          // in sight, and none was from the spot on WGM's cut, s7 - 12-22)
          else if (!(u.game.order.type === 'shell' && Math.abs((u.game.order.x || 0) - spot.aim.x) < 2)) { G.order(match, [u], { type: 'shell', x: spot.aim.x, y: spot.aim.y }); sent += 1; }
          continue;
        }
        // (4: the men and mechs wait at the foot till a blockhouse is ready for them)
        const ready = forts.filter((q) => q.ready);
        if (!ready.length) {
          if (Math.abs(u.x - footX) > PW.sc(60) && !(u.game.order.type === 'move' && Math.abs(u.game.order.x - footX) < PW.sc(20))) G.order(match, [u], { type: 'move', x: footX, y: world.groundTop[footX] });
          continue;
        }
        const g = ready.reduce((a, q) => (Math.abs(q.k.x - u.x) < Math.abs(a.k.x - u.x) ? q : a));
        if (!(u.game.order.core && u.game.order.core.building === g.b.id)) { G.order(match, [u], { type: 'attack', core: { building: g.b.id, x: g.k.x, y: g.k.y } }); sent += 1; }
      }
      // (3: the launchers' salvo on the nearest standing blockhouse, once a MOUNT_SALVO)
      if (mine.length && match.clock >= (brain.mountSalvoAt || 0)) {
        brain.mountSalvoAt = match.clock + MOUNT_SALVO;
        const launchers = G.unitsOf(match, side).filter((u) => u.kind === 'defence' && u.type === 'launcher' && !u.hold && !u.dead);
        for (const L of launchers) {
          const f = forts.reduce((a, q) => (Math.abs(q.k.x - L.x) < Math.abs(a.k.x - L.x) ? q : a));
          const s = PW.units.supportSpot ? PW.units.supportSpot(f.b, L.x, random(), random()) : { x: f.k.x, y: f.k.y };
          G.order(match, [L], { type: 'attack', x: Math.round(s.x), y: Math.round(s.y), spread: 0.6 });
          brain.mountSalvos = (brain.mountSalvos || 0) + 1;
        }
      }
      brain.mountSent = (brain.mountSent || 0) + sent;
      return sent > 0;
    }
    // (THE FORTRESS TAKEN, ITS DETACHMENT RELEASED - the proof matches on 483f09a, 12-23: on s7 and s3 the right's army ended the match on
    // the summit, 82 men at ruined blockhouse #15 / 195 at x 9,761, its push on the left's seat stalled 2,700-2,900 short from the minute
    // the fortress fell. Taken, mountain() looked no further, and what it had sent kept its last order: the tanks SHELLING the ruin from
    // their spots, the men and mechs MOVED to the massif's foot to wait, all still detached. Now, once taken, every unit of the side
    // detached to it, or with an order on a fortress building, goes back to 'auto' - the side's own strike on the enemy's seat. Once)
    function releaseMountain(F) {
      brain.mountReleased = true;
      const posts = new Set();
      for (const p of F.posts(world)) { const b = F.record(world, p); if (b) posts.add(b.id); }
      const onPost = (o) => !!o && ((o.core && posts.has(o.core.building)) || (o.target && o.target.building && posts.has(o.target.building.id || o.target.building)));
      const back = G.unitsOf(match, side).filter((u) => !u.dead && u.game && (u.game.detached === 'mountain' || onPost(u.game.order)));
      for (const u of back) u.game.detached = null;
      if (back.length) G.order(match, back, { type: 'auto' });
      brain.mountBack = back.length;
    }
    // (a tank's firing spot at a blockhouse: on the plain on its side, within its core reach, from which a round from its gun - a hull's
    // height over the ground - meets the blockhouse itself first: its top, its corners, its middle. Its core sits behind the summit's
    // shoulder from every spot on the plain (s7's trace); its walls and roof do not - brought down, its vault lies open. Kept a while)
    // (SPOT_REACH - board/FORT-TANK-SPOT-REACH-PLAN-ps.md, the Checklist's 12-23: S2's spot was ONE a blockhouse for every tank, its
    // reach tried from the massif's FOOT, looked for outward from the blockhouse - the highest up the flank first; on s11 with the town
    // crew the two tanks stuck on the climb at 10,191 under it, their struck spots creeping a sc(40) at a time. Now each tank's own:
    // from where it stands if its gun has a line there; else of the spots with a line, the NEAREST IT, taken only where PW.tanks.drivable
    // says its tracks get there from where it stands; kept 60 s; none - null, and it goes back to the strike)
    function lineFrom(f, x) {
      const B = f.b.body, gy = world.groundTop[x] - PW.sc(16);
      const aims = [[B.left, B.top + PW.sc(4)], [(B.left + B.right) / 2, B.top + PW.sc(4)], [B.right, B.top + PW.sc(4)], [(B.left + B.right) / 2, (B.top + (f.b.ground || B.bottom)) / 2]];
      for (const [ax, ay] of aims) {
        const n = Math.ceil(Math.hypot(ax - x, ay - gy) / PW.sci(3));
        let hit = null;
        for (let k = 1; k <= n && hit === null; k += 1) {
          const px = Math.round(x + (ax - x) * k / n), py = Math.round(gy + (ay - gy) * k / n), id = PW.get(world, px, py) & PW.ID_MASK;
          if (PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]) hit = PW.getOwner(world, px, py);
        }
        if (hit === null || hit === f.b.id) return { x: Math.round(ax), y: Math.round(ay) };
      }
      return null;
    }
    function reachSpot(f, u) {
      const c = u.game.spot;
      if (c && c.b === f.b.id && match.clock - c.at < 60) return c.spot;
      const R = (PW.units.CORE_RANGE && PW.units.CORE_RANGE.tank) || PW.sc(1100), d = dir(), W = world.width, B = f.b.body, mid = (B.left + B.right) / 2;
      const struck = (x) => (brain.badSpots || []).some((bx) => Math.abs(bx - x) < PW.sc(40));
      const ux = Math.round(u.x);
      let spot = null;
      if (Math.abs(ux - mid) <= R * 0.95 && !struck(ux)) { const aim = lineFrom(f, ux); if (aim) spot = { x: ux, aim }; }
      if (!spot) {
        const cand = [];
        for (let r = PW.sc(200); r <= R * 0.95; r += PW.sc(20)) { const x = Math.round(mid - d * r); if (x < 4 || x > W - 4) break; if (!struck(x)) cand.push(x); }
        cand.sort((p, q) => Math.abs(p - ux) - Math.abs(q - ux));
        const style = (match.sides[side] && match.sides[side].style) || 'modern';
        let tried = 0;
        for (const x of cand) {
          const aim = lineFrom(f, x);
          if (!aim) continue;
          if (Math.abs(x - ux) >= PW.sc(20) && PW.tanks && PW.tanks.drivable) {
            if ((tried += 1) > 8) break;   // (each is a drive simulated: 8 at most a look)
            if (!PW.tanks.drivable(world, u.x, u.y, Math.sign(x - ux), Math.abs(x - ux), { side, style }).ok) continue;
          }
          spot = { x, aim }; break;
        }
      }
      u.game.spot = { b: f.b.id, at: match.clock, spot };
      return spot;
    }
    function fireSpot(f, u, footX) {
      const key = `${f.b.id}`, c = (brain.fireSpots || (brain.fireSpots = new Map())).get(key);
      if (c && match.clock - c.at < 60) return c.spot;
      const R = (PW.units.CORE_RANGE && PW.units.CORE_RANGE.tank) || PW.sc(1100), d = dir(), W = world.width, B = f.b.body;
      const aims = [[B.left, B.top + PW.sc(4)], [(B.left + B.right) / 2, B.top + PW.sc(4)], [B.right, B.top + PW.sc(4)], [(B.left + B.right) / 2, (B.top + (f.b.ground || B.bottom)) / 2]];
      let spot = null;
      // (where its tracks take it from the massif's foot on its side - up the flank as far as it drives (PW.tanks.drivable, its own
      // climb rules), not where it stops 'no room' (s3); from the plain beyond the foot the summit is out of its reach on every seed)
      const drives = (x) => !PW.tanks || !PW.tanks.drivable || Math.abs(x - footX) < PW.sc(20) || PW.tanks.drivable(world, footX, world.groundTop[footX], Math.sign(x - footX), Math.abs(x - footX), { side, style: (match.sides[side] && match.sides[side].style) || 'modern' }).ok;
      for (let r = PW.sc(200); r <= R * 0.95 && spot === null; r += PW.sc(20)) {
        const x = Math.round((B.left + B.right) / 2 - d * r);
        if (x < 4 || x > W - 4) break;
        const gy = world.groundTop[x] - PW.sc(16);
        for (const [ax, ay] of aims) {
          const n = Math.ceil(Math.hypot(ax - x, ay - gy) / PW.sci(3));
          let hit = null;
          for (let k = 1; k <= n && hit === null; k += 1) {
            const px = Math.round(x + (ax - x) * k / n), py = Math.round(gy + (ay - gy) * k / n), id = PW.get(world, px, py) & PW.ID_MASK;
            if (PW.mat.phase[id] >= PW.PHASE.POWDER && !PW.mat.passable[id]) hit = PW.getOwner(world, px, py);
          }
          if ((hit === null || hit === f.b.id) && !(brain.badSpots || []).some((bx) => Math.abs(bx - x) < PW.sc(40)) && drives(x)) { spot = { x, aim: { x: Math.round(ax), y: Math.round(ay) } }; break; }
        }
      }
      brain.fireSpots.set(key, { at: match.clock, spot });
      return spot;
    }
    function siege() {
      if (match.clock < (brain.siegeAt || 0)) return false;
      brain.siegeAt = match.clock + between(SIEGE_EVERY);
      const army = G.unitsOf(match, side).filter((u) => !u.dead && u.game && u.kind !== 'jet' && u.kind !== 'defence' && !u.building && !u.mount);
      // (done with its core - PW.units has it on its own way again - it is the brain's to send on)
      for (const u of army) if (u.game.order.type === 'attack' && u.game.order.core && (!u.order || u.order.type !== 'attack' || u.orderDone)) { u.game.order = { type: 'auto' }; u.orderDone = null; }
      // (and one on a core getting no nearer it - SIEGE_STALL s without closing SIEGE_GAIN on it, short of
      // its reach still: a tank under a drop it cannot drive, a man with no way. Let go, and not sent at
      // that building again SIEGE_BAR s, its place on the core free for another: s3 with the levy and the
      // cap, the right's 18 tanks on the left capital's cores stood at 7313, 459 cells off, from minute 18
      // to 30, and held every place - PS's siege trace, 12-17)
      for (const u of army) {
        const o = u.game.order, c = o.type === 'attack' ? o.core : null;
        if (!c) { u.game.siegeLook = null; continue; }
        const d = Math.hypot(c.x - u.x, c.y - u.y), L = u.game.siegeLook;
        if (!L || L.building !== c.building || L.x !== c.x) { u.game.siegeLook = { building: c.building, x: c.x, d, at: match.clock }; continue; }
        if (d < L.d - SIEGE_GAIN) { L.d = d; L.at = match.clock; continue; }
        if (d > SIEGE_REACH && match.clock - L.at >= SIEGE_STALL) {
          u.game.coreBar = { building: c.building, until: match.clock + SIEGE_BAR };
          // (as PW.units lets one go whose core is gone - atCore)
          u.game.order = { type: 'auto' }; u.game.siegeLook = null; u.game.heading = undefined;
          u.order = { type: 'auto', at: world.tick || 0 };
          if (u.kind === 'tank' && PW.tanks) PW.tanks.drive(u, 0);
          if (u.kind === 'mech' && PW.mechs) PW.mechs.walk(u, 0);
          brain.siegeStalls = (brain.siegeStalls || 0) + 1;
        }
      }
      const eng = world.capitalGrowth, foe = G.other(side);
      const ids = new Map((world.buildings || []).filter(Boolean).map((b) => [b.id, b]));
      const seen = (x) => !PW.vision || PW.vision.sees(world, side, x);
      // (and one it has seen ONCE - a capital's building in the grey of its fog: it knows where that
      // stands, as a person does. On seen-now cores only, s3's left capital at 6837 lay with a core
      // breached open from minute 22 to 30, 2-17 right men within SIEGE_NEAR of it, and none went: the
      // town's own walls kept it out of their sight - PS's siege trace, 12-17)
      const known = (b) => {
        if (!PW.vision || !PW.vision.seenAt) return true;
        const bx = (b.body.left + b.body.right) / 2;
        return PW.vision.seenAt(world, side, bx, b.body.top) || PW.vision.seenAt(world, side, bx, b.ground - 2);
      };
      // (the foe's STARTING capital decides the match - the user's 12-17 ruling (b): beaten when it falls -
      // and it is known from the first: its home, where it began. Its buildings are the strike's mark;
      // another capital's only while it has none standing)
      const cores = [], aims = [], firsts = [];
      for (const c of eng.cities) {
        if (c.kind !== 'capital' || c.faction !== foe || c.fallen) continue;
        for (const b of G.buildingsOf(c, ids)) {
          // (a RUIN with a core alive in it too - its capital stands while any core of its lives (pw-game's
          // ruins), and a ruin's core rises over its rubble to be shot, the user's 12-18: passed over, a
          // capital brought down to its ruins was never taken)
          if (!b || !b.body || !G.livingCore(b, world)) continue;
          const once = c.start || known(b);
          for (const k of b.cores || []) if (!k.dead && !k.lost && (once || seen(k.x))) cores.push({ b, k });
          if (once) (c.start ? firsts : aims).push(b);
        }
      }
      if (firsts.length) aims.splice(0, aims.length, ...firsts);
      // (its men on a STRIKE at a building no core of which lives now are on their own way again)
      for (const u of army) {
        const s = u.game.strike, sb = s && s.building ? ids.get(s.building) : null;
        if (s && (!sb || !G.livingCore(sb, world))) u.game.strike = null;
      }
      if (!cores.length) return false;
      // (one in its hands for a fight is free for a core too - the siege outranks the focus: at an enemy
      // capital there is always a fight, and the hand's 4 s, renewed each look, kept every man near the
      // cores out of the siege - s3 with the levy and the cap, the right's 180-229 units by the left's
      // capital at 6837 from minute 27 and 0-1 on its cores. pw-units' atCore still fights a foe close by
      // first. PS's siege trace, 12-17)
      const free = army.filter((u) => u.game.order.type === 'auto' && !u.inside && !u.riding && !u.liftPlan);
      let sent = 0;
      // (the cores nearest its free units first)
      const near = (k) => free.reduce((d, u) => Math.min(d, Math.abs(u.x - k.x)), Infinity);
      cores.sort((p, q) => near(p.k) - near(q.k));
      for (const { b, k } of cores) {
        const on = army.filter((u) => u.game.order.core && u.game.order.core.building === b.id && Math.abs(u.game.order.core.x - k.x) < 2).length;
        const pick = free.filter((u) => !u.game.order.core && Math.abs(u.x - k.x) <= SIEGE_NEAR && ahead(u, k.x) && !(u.game.coreBar && u.game.coreBar.building === b.id && match.clock < u.game.coreBar.until)).sort((p, q) => Math.abs(p.x - k.x) - Math.abs(q.x - k.x)).slice(0, Math.max(0, SIEGE_MAX - on));
        if (!pick.length) continue;
        G.order(match, pick, { type: 'attack', core: { building: b.id, x: k.x, y: k.y } });
        sent += pick.length;
        for (const u of pick) free.splice(free.indexOf(u), 1);
        if (!free.length) break;
      }
      // (TANKS HUNT what still has power - the user's 12-19, order 4: 'tanks hunt buildings still powered by cores, wipe the territory, then
      // move on'. A free tank, not sent at a capital's core above, is sent at the nearest building of ANY enemy territory it knows with a
      // living core - a farm town, a military one, a forward capital - SIEGE_MAX to a core; that territory done, the next nearest)
      const hunt = [];
      for (const c of eng.cities) {
        if (c.faction !== foe || c.fallen) continue;
        for (const b of G.buildingsOf(c, ids)) {
          if (!b || !b.body || !G.livingCore(b, world) || !known(b)) continue;
          for (const k of b.cores || []) if (!k.dead && !k.lost) hunt.push({ b, k });
        }
      }
      if (hunt.length) for (const u of free.filter((q) => q.kind === 'tank' && !q.game.order.core)) {
        const before = hunt.filter((q) => ahead(u, q.k.x));
        if (!before.length) continue;
        const t = before.reduce((a2, q) => (Math.abs(q.k.x - u.x) < Math.abs(a2.k.x - u.x) ? q : a2));
        const on = army.filter((q) => q.game.order.core && q.game.order.core.building === t.b.id && Math.abs(q.game.order.core.x - t.k.x) < 2).length;
        if (on >= SIEGE_MAX || (u.game.coreBar && u.game.coreBar.building === t.b.id && match.clock < u.game.coreBar.until)) continue;
        G.order(match, [u], { type: 'attack', core: { building: t.b.id, x: t.k.x, y: t.k.y } });
        free.splice(free.indexOf(u), 1);
        sent += 1; brain.hunts = (brain.hunts || 0) + 1;
      }
      // (and its free MEN and MECHS by a territory of the foe's with a living core - a farm town, a military one, a plant, a mine - are
      // sent at its nearest core too, SIEGE_MAX to a core, as the siege sends them at a capital's: the user's 12-19 turn 300, item 30,
      // 'core hunting - units focus on enemy building cores until none is left that can rebuild'. Only within SIEGE_NEAR: those further
      // off keep the strike at the capital, so the push for the win is not drawn off)
      if (hunt.length) for (const u of free.filter((q) => (q.kind === 'trooper' || q.kind === 'mech') && !q.game.order.core)) {
        let t = null, td = Infinity;
        for (const q of hunt) {
          const d = Math.abs(q.k.x - u.x);
          if (d > SIEGE_NEAR || d >= td || !ahead(u, q.k.x) || (u.game.coreBar && u.game.coreBar.building === q.b.id && match.clock < u.game.coreBar.until)) continue;
          if (army.filter((o) => o.game.order.core && o.game.order.core.building === q.b.id && Math.abs(o.game.order.core.x - q.k.x) < 2).length >= SIEGE_MAX) continue;
          t = q; td = d;
        }
        if (!t) continue;
        G.order(match, [u], { type: 'attack', core: { building: t.b.id, x: t.k.x, y: t.k.y } });
        free.splice(free.indexOf(u), 1);
        sent += 1; brain.manHunts = (brain.manHunts || 0) + 1;
      }
      // (the rest of its free men, beyond SIEGE_NEAR of every core it knows, go on a STRIKE at the nearest
      // building of a capital it knows with a core alive - pw-game's advance makes for it by stage legs
      // and the maze crossing, as for the front; within SIEGE_NEAR the siege above sends them at its cores.
      // Advancing on what they saw, the armies stood for whole matches round towns they never got into:
      // s7's left at 12000-14152 from minute 10 to 21 in the right's mountain road, 0 sieges - WGM's sight
      // trace and PS's, 12-17)
      let struck = 0;
      if (aims.length) for (const u of free) {
        if (cores.some(({ k }) => Math.abs(u.x - k.x) <= SIEGE_NEAR)) continue;
        const b = aims.reduce((a, q) => (Math.abs((q.body.left + q.body.right) / 2 - u.x) < Math.abs((a.body.left + a.body.right) / 2 - u.x) ? q : a));
        const bx = Math.round((b.body.left + b.body.right) / 2);
        if (u.game.strike && u.game.strike.building === b.id) continue;
        u.game.strike = { building: b.id, x: bx, y: b.ground };
        struck += 1;
      }
      if (struck) brain.strikes = (brain.strikes || 0) + struck;
      if (sent) { brain.sieges = (brain.sieges || 0) + sent; brain.last = `siege: ${sent} sent at cores`; }
      return sent > 0;
    }

    // Crossing (the user's 12-13 lake ruling, the computer's half): where its men's way meets water too
    // deep to wade - a lake, a pond on the way out of its base - with no bridge over it, it asks for one
    // there (PW.capitalGrowth's requestBridge: raised from both banks by the nearest of its towns in
    // reach, paid from its purse). Its men wait on the shore meanwhile (PW.troops' plan: a way that ends
    // short ends on dry feet) and cross when it stands - a built deck is ground to the planner. Once a
    // water; again after CROSS_RETRY where it was refused (the war chest short, no town near yet). Never
    // asked, the left army stood at the lake by its base all match: round 2, all three seeds.
    // (the first column ahead of x towards `to`, CROSS_LOOK at most, with water over its bed deeper than
    // a man wades; null if none - the ground's top over water is the water's surface: down from it)
    function deepWater(x, to, wade) {
      const step = Math.sign(to - x) || 1, n = Math.min(CROSS_LOOK, Math.abs(to - x));
      const { mat, width: W, height: H } = world, top = world.groundTop;
      for (let k = 0; k <= n; k += 2) {
        const c = Math.round(x) + step * k;
        if (c < 1 || c >= W - 1) break;
        let d = 0;
        for (let y = top[c]; y < H && (mat[y * W + c] & PW.ID_MASK) === PW.M.WATER; y += 1) d += 1;
        if (d > wade) return c;
      }
      return null;
    }
    // (the water's far shore from its column w towards `to`: the first column on again with water no
    // deeper than a man wades - and the deepest of it on the way; null if none within CROSS_LOOK more)
    function farShore(w, to, wade) {
      const step = Math.sign(to - w) || 1, { mat, width: W, height: H } = world, top = world.groundTop;
      let deepest = 0;
      for (let k = 0; k <= CROSS_LOOK; k += 2) {
        const c = w + step * k;
        if (c < 1 || c >= W - 1) return null;
        let d = 0;
        for (let y = top[c]; y < H && (mat[y * W + c] & PW.ID_MASK) === PW.M.WATER; y += 1) d += 1;
        if (d <= wade) return { x: c, deepest };
        deepest = Math.max(deepest, d);
      }
      return null;
    }
    function cross() {
      if (match.clock < (brain.crossAt || 0)) return false;
      brain.crossAt = match.clock + between(CROSS_EVERY);
      const eng = world.capitalGrowth;
      if (!eng || !eng.requestBridge || !PW.troops) return false;
      const asks = brain.bridgeAsks || (brain.bridgeAsks = new Map()), wade = Math.floor(PW.troops.WADE_TO * PW.troops.HEIGHT);
      const looked = new Set();
      let asked = 0;
      for (const u of G.unitsOf(match, side)) {
        const g = u.game;
        if (u.dead || u.kind !== 'trooper' || !g || g.order.type !== 'auto' || (g.stalls || 0) < 2 || g.heading === undefined) continue;
        const w = deepWater(u.x, g.heading, wade);
        if (w === null) continue;
        // (and till a bridge stands over it, a ride: on a tank of its side going its way - one fords
        // water a man cannot (PW.tanks.DEEP), its back deck two men's - off it on the far shore; see
        // PW.troops' hopFor)
        const far = farShore(w, g.heading, wade);
        if (far && !(eng.bridgesBuilt && eng.bridgesBuilt().some((b) => b.x0 <= Math.min(w, far.x) && b.x1 >= Math.max(w, far.x)))) {
          if (far.deepest <= ((PW.tanks && PW.tanks.DEEP) || 0) && !u.aboard) u.hopFor = { past: far.x, dir: Math.sign(g.heading - u.x) || 1, until: (world.tick || 0) + 60 * 60 };
        }
        // (one ask for one water: the men stalled at it ask once between them)
        const key = Math.round(w / PW.sc(80));
        if (looked.has(key)) continue;
        looked.add(key);
        const was = asks.get(key);
        if (was && (was.ok || match.clock < was.at + CROSS_RETRY)) continue;
        const r = eng.requestBridge(side, w);
        asks.set(key, { at: match.clock, ok: r.ok, note: r.note });
        brain.last = `bridge at ${w}: ${r.note}`;
        if (r.ok) { brain.bridges = (brain.bridges || 0) + 1; asked += 1; }
      }
      // (CROSS_WAIT, the Checklist's 12-24: the men WAITING at a lake's bank ask too - noWay, deep water within CROSS_WAIT_NEAR of them
      // on the way to their goal. They have no route to look along, so the stalled men's ask above never saw them: s7 at 7,000 on
      // b0239d7e, 27 men in the water there at minute 30 and no bridge ever asked; with LAKE_WAIT they wait dry on the bank. CROSS_WAIT_MEN
      // of them at one water for CROSS_WAIT_FOR s - one ask, as above. flags=CROSS_WAIT:0 - the stalled men's ask only)
      if (PW.CROSS_WAIT !== false) {
        const wait = new Map(), since = brain.crossWait || (brain.crossWait = new Map());
        for (const u of G.unitsOf(match, side)) {
          // (waiting: noWay, or standing with no route where the last one ended short - LAKE_WAIT's way ends on the bank, reached false -
          // its goal the noWay's, or its order's point, or the advance's heading)
          if (u.dead || u.kind !== 'trooper' || !u.game || u.inside || u.riding || u.heli || (u.route && !u.noWay)) continue;
          const gx = u.noWay && Number.isFinite(u.noWay.goalX) ? u.noWay.goalX : Number.isFinite(u.game.order.x) ? u.game.order.x : u.game.heading;
          if (!Number.isFinite(gx) || Math.abs(gx - u.x) < CROSS_WAIT_NEAR) continue;
          const w = deepWater(u.x, gx, wade);
          if (w === null || Math.abs(w - u.x) > CROSS_WAIT_NEAR) continue;
          const key = Math.round(w / PW.sc(80)), e = wait.get(key) || { w, n: 0 };
          e.n += 1; wait.set(key, e);
        }
        for (const key of [...since.keys()]) if (!wait.has(key) || wait.get(key).n < CROSS_WAIT_MEN) since.delete(key);
        for (const [key, e] of wait) {
          if (e.n < CROSS_WAIT_MEN) continue;
          if (!since.has(key)) since.set(key, match.clock);
          if (match.clock - since.get(key) < CROSS_WAIT_FOR || looked.has(key)) continue;
          looked.add(key);
          const was = asks.get(key);
          if (was && (was.ok || match.clock < was.at + CROSS_RETRY)) continue;
          if (eng.bridgesBuilt && eng.bridgesBuilt().some((b) => b.x0 <= e.w && b.x1 >= e.w)) continue;
          const r = eng.requestBridge(side, e.w);
          asks.set(key, { at: match.clock, ok: r.ok, note: r.note });
          brain.last = `bridge at ${e.w} for ${e.n} waiting: ${r.note}`;
          brain.waitAsks = (brain.waitAsks || 0) + 1;
          if (r.ok) { brain.bridges = (brain.bridges || 0) + 1; asked += 1; }
        }
      }
      return asked > 0;
    }

    // ---- The adaptive mind (the user's, 2026-11-23) ----------------------------------------------------
    // One computer player that is all three - it rushes, builds or fortifies as its situation turns -
    // and takes its own units in hand in a fight. Every POSTURE_EVERY s it sizes the field up: its army
    // against what it sees of the enemy's, and what of the enemy's stands at its own door.
    //   fortify - pressed at its door: no waves out, turrets and artillery set sooner, its gathered men
    //             sent at the enemy in its ground, its military raised first;
    //   rush    - it outguns what it sees: small early waves, men and tanks, few seeds;
    //   build   - neither: seeds and levels, the army gathered for a big wave.
    const powerOf = (u) => POWER[G.kindOf(u)] || 1;
    const field = (u) => !u.dead && !u.building && !u.mount && u.kind !== 'defence' && u.kind !== 'heli';   // (H5: a helicopter is flown by air(), never the field army's orders)
    function sizeUp() {
      const foe = G.other(side), front = G.frontOf(match, side, true);
      const mine = G.unitsOf(match, side).filter(field);
      const theirs = G.unitsOf(match, foe).filter((u) => field(u) && (!PW.vision || PW.vision.sees(world, side, u.x)));
      const sum = (list) => list.reduce((s, u) => s + powerOf(u), 0);
      // (at its door: in its ground, or within DOOR of its front)
      const near = theirs.filter((u) => (u.x - front) * dir() < DOOR);
      return { mine: sum(mine), theirs: sum(theirs), near: sum(near), nearUnits: near };
    }
    function posture() {
      if (match.clock < (brain.postureAt || 0)) return;
      brain.postureAt = match.clock + POSTURE_EVERY;
      const s = sizeUp();
      brain.sized = s;
      const p = s.near > Math.max(3, s.mine * 0.8) ? 'fortify' : s.mine >= Math.max(8, s.theirs * 1.5) ? 'rush' : 'build';
      if (p !== brain.posture) { brain.posture = p; brain.shifts = (brain.shifts || 0) + 1; brain.last = `posture: ${p}`; }
    }
    // Fortify: its gathered men and its own-way units go for the enemy in its ground.
    function defend() {
      if (brain.posture !== 'fortify' || !brain.sized || !brain.sized.nearUnits.length) return false;
      const ours = G.unitsOf(match, side).filter((u) => field(u) && u.game && (u.game.order.type === 'gather' || u.game.order.type === 'auto'));
      if (!ours.length || match.clock < (brain.defendAt || 0)) return false;
      brain.defendAt = match.clock + 6;
      const target = brain.sized.nearUnits.reduce((a, b) => ((a.x - b.x) * dir() > 0 ? a : b));   // (the deepest in)
      G.order(match, ours, { type: 'attack', x: Math.round(target.x), target });
      for (const u of ours) u.game.order = { type: 'auto' };
      brain.defends = (brain.defends || 0) + 1;
      brain.last = `defend: ${ours.length} at ${Math.round(target.x)}`;
      return true;
    }
    // In a fight it takes its units in hand: each focuses the weakest enemy in its reach; a trooper
    // throws a grenade into a knot of men, a mech looses a missile at armour; one badly hurt falls back
    // to the rally to go with the next wave. (Held: the match's own way-finding leaves it be a while.)
    const hpShare = (u) => (u.hp ?? 1) / ((u.kind === 'trooper' ? PW.troops && PW.troops.HP : u.kind === 'mech' ? PW.mechs && PW.mechs.ARMOUR : PW.tanks && PW.tanks.ARMOUR) || 100);
    const PASS_GAIN = PW.sc(30), PASS_BLOCKED = 12;   // (cells toward the front, s without them: a neutral gun in reach is then in its way - see fight)
    function fight() {
      const foe = G.other(side);
      const enemies = G.unitsOf(match, foe).filter((u) => !u.dead && u.kind !== 'jet' && (!PW.vision || PW.vision.sees(world, side, u.x)));
      // (and a NEUTRAL town's gun in its sight - it fires on any side's men going by (the user's 12-08):
      // the neutral towns stand at each side's front, and their guns made 37% of the round hits on men,
      // s7 to minute 20 at 2e80379, while none was ever sent at them)
      for (const d of world.defence || []) if (!d.dead && d.side === 'neutral' && (!PW.vision || PW.vision.sees(world, side, d.x))) enemies.push(d);
      if (!enemies.length) return 0;
      let acted = 0;
      for (const u of G.unitsOf(match, side)) {
        if (!field(u) || u.kind === 'jet' || !u.game) continue;
        const o = u.game.order.type;
        // (THE PERSON'S ORDERS HOLD: the brain's own orders reset themselves to 'auto' the
        // moment they are given - 'defend' and the focus below - so any PERSISTENT explicit
        // order on a unit is the player's (or a test's) by construction, and the hand must
        // not stomp it. Under the flip's hotter wars the old hack/manual-only skip let the
        // focus re-aim a player's attack and retreat a player's move - 12-12.)
        if (o !== 'auto' && o !== 'gather') continue;
        const g = u.game;
        // (a man in hand getting nowhere - not firing, not moved since its last focus: its target out of
        // his reach, across a pit or up a plate, his way to it not found. Let go to his own way - the
        // match's advance - a while, that target not taken again till then. Re-focused on it every few
        // seconds, he stood there for minutes, held off advance by the hand: s11's town belt, 16 of 24
        // stuck men 'auto, no goal, no route, not walking' by WGM's analyzer, 12-13)
        if (u.kind === 'trooper' && g.focus && !u.foeInSight && g.focusX !== undefined && Math.abs(u.x - g.focusX) < PW.sc(8) && match.clock - (g.focusAt || 0) >= FOCUS_LOOK) {
          g.skip = g.focus; g.skipUntil = match.clock + SKIP_FOR; g.focus = null; g.handUntil = 0; g.focusX = undefined;
          brain.letGo = (brain.letGo || 0) + 1;
          continue;
        }
        // (THE NEUTRAL TOWNS PASSED, the user's 12-21 approval of (ii): on its way it goes by a neutral town's guns - its march goes on,
        // it returns fire on the move - and is sent at one only when that gun BLOCKS its way: no headway of PASS_GAIN toward the
        // front in PASS_BLOCKED s with it in reach. Fought every time, the neutral towns between the bases and the middle were the
        // armies' worst wall: 124-437 dead a side a match in their bands, s3/s7/s11 on e3711b6 (i10ps/pt-round2dm.js))
        if (g.wayX === undefined || (u.x - g.wayX) * dir() >= PASS_GAIN) { g.wayX = u.x; g.wayAt = match.clock; }
        const blocked = match.clock - (g.wayAt ?? match.clock) >= PASS_BLOCKED;
        const near = enemies.filter((e) => (blocked || !(e.side === 'neutral' && e.kind === 'defence')) && Math.abs(e.x - u.x) < REACH && Math.abs(e.y - u.y) < PW.sc(220) && !(e === g.skip && match.clock < (g.skipUntil || 0)));
        if (!near.length) continue;
        // (badly hurt: back to the rally, with the next wave after)
        if (hpShare(u) < RETREAT && u.kind !== 'trooper' || hpShare(u) < RETREAT * 0.8) {
          if (!g.fallback) { g.fallback = true; G.order(match, [u], { type: 'move', x: rally() }); u.game.order = { type: 'gather' }; g.handUntil = match.clock + 20; acted += 1; brain.retreats = (brain.retreats || 0) + 1; }
          continue;
        }
        // (its abilities, a while apart)
        if (match.clock >= (g.abilityAt || 0)) {
          if (u.kind === 'trooper' && (u.grenades || 0) > 0 && PW.troops && PW.troops.throwGrenade) {
            const minArm = u.inside ? PW.sc(60) : PW.sc(40);   // (indoors the blast comes home: a longer arm)
            const knot = near.filter((e) => e.kind === 'trooper' && Math.abs(e.x - u.x) > minArm && Math.abs(e.x - u.x) < PW.sc(180));
            if (knot.length >= 2) {
              u.aim = { x: knot.reduce((s, e) => s + e.x, 0) / knot.length, y: knot[0].y - PW.sc(12) };
              PW.troops.throwGrenade(world, u);
              g.abilityAt = match.clock + 6; acted += 1; brain.grenades = (brain.grenades || 0) + 1;
            }
          } else if (u.kind === 'mech' && (u.missiles || 0) > 0 && PW.mechs && PW.mechs.launch) {
            const armour = near.find((e) => e.kind === 'tank' || e.kind === 'mech' || (!e.kind && e.art));
            if (armour) {
              u.aim = { x: armour.x, y: armour.y - PW.sc(20) };
              PW.mechs.launch(world, u);
              g.abilityAt = match.clock + 5; acted += 1; brain.missiles = (brain.missiles || 0) + 1;
            }
          }
        }
        // (focus: the weakest in reach)
        const weakest = near.reduce((a, b) => (hpShare(b) < hpShare(a) ? b : a));
        if (g.focus !== weakest || match.clock >= (g.handUntil || 0)) {
          G.order(match, [u], { type: 'attack', x: Math.round(weakest.x), target: weakest });
          u.game.order = { type: o === 'gather' ? 'gather' : 'auto' };
          if (g.focus !== weakest || g.focusX === undefined || Math.abs(u.x - g.focusX) >= PW.sc(8)) { g.focusX = u.x; g.focusAt = match.clock; }
          g.focus = weakest; g.handUntil = match.clock + 4; acted += 1;
        }
      }
      if (acted) brain.handled = (brain.handled || 0) + acted;
      return acted;
    }

    function step(dt) {
      brain.think -= dt;
      if (brain.think > 0) return;
      brain.think = between(THINK);
      if (!world.capitalGrowth) return;
      // (the person's side too: its free units - 'auto', never one the person ordered - take the foe's exposed cores: see BARE_EVERY)
      if (opts.builder) { bare(); for (const act of [rebuild, grow, fortifyBuild]) if (act()) { brain.doing = act.name; break; } return; }
      posture();
      if (offering()) brain.stale = stalled();
      fight();   // (its hands in the fight - every look, beside the one thing it does)
      adopt();   // (and the vehicles its bays have built since, to the rally)
      breach();   // (its tanks held at a standing neutral building in their way shell it down - see BREACH_WAIT)
      air();   // (its helicopters - see HELI_MAX)
      // (one thing a look, the most pressing first - in the order its posture puts them)
      // (N139 exposed: with 11-second builds arm and attack have something to do at EVERY look,
      // and the one-thing-a-look chain starved upgrade for whole matches - a commander sitting on
      // a full war chest never raised a city. Rich, it raises as a free action beside the look;
      // upgrade()'s own 30-55 s cadence still paces the buys.)
      if (G.purse(match, side).hm >= KEEP_HM * 4) upgrade();
      // (the enemy's army gone or small: the seat only - see WIN_HOLD)
      if (winPush()) { bare(); for (const act of [rebuild, strike, arm, upgrade]) if (act()) { brain.doing = act.name; break; } return; }
      guard();
      bare();   // (the foe's exposed cores before all - see BARE_EVERY)
      siege();
      mountain();   // (the second objective - see MOUNT_FROM)
      standoff();   // (a line held at the enemy's line breaks by a surge - see STANDOFF_FOR)
      cross();
      // (the stalemate's missile next to rebuilding, in every posture)
      const order = brain.posture === 'fortify' ? [rebuild, strike, defend, bombard, arm, upgrade, hack]
        : brain.posture === 'rush' ? [rebuild, strike, attack, bombard, arm, hack, upgrade, grow]
          // (arming before the next seed: it keeps its own pace - DEPLOY_EVERY - and a side
          // seeding every look never armed at all)
          : [rebuild, strike, attack, bombard, hack, upgrade, arm, grow];
      for (const act of order) if (act()) { brain.doing = act.name; break; }
    }
    return { side, brain, step };
  }

  // ---- The neutral towns' men (the user's 12-19, Checklist turn 300 (7): 'neutrals send units against both
  // sides') ------------------------------------------------------------------------------------------------
  // A neutral town with a military base standing - a living core in it - sends a man out from its pad every
  // NEUTRAL_EVERY seconds from NEUTRAL_FIRST on (each town on its own beat), NEUTRAL_CAP of its own afield at
  // most, against each side in turn: at that side's building nearest the town, fighting whatever of either
  // side he meets on the way (a neutral man is every side's enemy, and every side's his - pw-units' sight).
  // Paid for by no one; a town fallen or its base down sends no more. PS's numbers, under the standing orders.
  const NEUTRAL_FIRST = 120, NEUTRAL_EVERY = 45, NEUTRAL_CAP = 4;
  // THE FORTRESS'S GARRISON (the user's 12-22, the centre mountain; board/CENTRE-FORT-S2-PLAN-ps.md): each centre blockhouse with a
  // living core keeps GARRISON neutral men at their POSTS - two on its terrace outside its door, one on the summit bench toward the
  // middle, one in the maze's top gallery under it (WGM's post records: summit, half, dir, maze). They HOLD: a man off his post by
  // more than HOLD_SLACK walks back. Mustered at once; a man lost is replaced, one every REFILL s, only while the fortress is FED (a
  // neutral town round the middle keeps a living core - WGM's PW.centreFort.fed). Its core dead, no more come; those left fight on
  const GARRISON = 4, REFILL = 45, HOLD_SLACK = PW.sc(40);
  function slotsOf(world, p) {
    const W = world.width, at = (x) => { const xx = Math.max(2, Math.min(W - 3, Math.round(x))); return { x: xx, y: world.groundTop[xx] - 1 }; };
    const dir = p.dir || 1, half = p.half || PW.sc(40), out = [];
    out.push(at(p.summit + dir * (half + PW.sc(14))), at(p.summit + dir * (half + PW.sc(34))));
    out.push(at(p.summit - dir * (half + PW.sc(14))));
    if (p.maze && Number.isFinite(p.maze.floor)) out.push({ x: Math.round(p.maze.x + dir * PW.sc(16)), y: p.maze.floor - 1, hall: true });
    else out.push(at(p.summit - dir * (half + PW.sc(30))));
    return out;
  }
  function garrison(match) {
    const F = PW.centreFort, world = match.world, G = PW.game;
    if (!F || PW.CENTRE_FORT === false || !G || !G.livingCore || !world || match.neutralHold) return;
    let fed = null;
    for (const p of F.posts(world)) {
      const b = F.record(world, p);
      const g = p.garrison || (p.garrison = { men: [], slots: slotsOf(world, p), mustered: false, refillAt: 0 });
      g.men = g.men.filter((u) => u && !u.dead);
      // (each man at his post: back to it if pushed or drawn off)
      for (const u of g.men) {
        const s = g.slots[u.game.slot], o = u.game.order;
        if (!s) continue;
        const off = Math.abs(u.x - s.x);
        if (o.type === 'move' && off <= PW.sci(6)) { u.game.order = { type: 'hold' }; PW.units.order(world, u, { type: 'hold' }); }
        else if (o.type !== 'move' && off > HOLD_SLACK) { u.game.order = { type: 'move', x: s.x }; PW.units.order(world, u, { type: 'move', x: s.x, y: s.y }); g.returns = (g.returns || 0) + 1; }
      }
      if (!b || p.lost || !G.livingCore(b, world)) continue;
      const missing = g.slots.map((s, i) => i).filter((i) => !g.men.some((u) => u.game.slot === i)).slice(0, GARRISON);
      if (!missing.length) { g.refillAt = 0; continue; }
      if (g.mustered) {
        if (fed === null) fed = F.fed(world);
        if (!fed) continue;
        if (!g.refillAt) { g.refillAt = match.clock + REFILL; continue; }
        if (match.clock < g.refillAt) continue;
      }
      for (const i of g.mustered ? missing.slice(0, 1) : missing) {
        const s = g.slots[i], q = PW.units.spawnPoint ? PW.units.spawnPoint(world, 'trooper', s.x, s.y) : s;
        if (!q) continue;
        const u = PW.troops.create(world, { x: q.x + 0.5, y: q.y, side: 'neutral', style: (world.styles && world.styles.neutral) || 'modern', facing: i < 2 ? p.dir || 1 : -(p.dir || 1) });
        if (!u) continue;
        u.game = { side: 'neutral', kind: 'trooper', garrison: b.id, slot: i, order: { type: 'hold' }, born: match.clock, guard: true };
        PW.units.order(world, u, { type: 'hold' });
        g.men.push(u);
        match.garrisonMen = (match.garrisonMen || 0) + 1;
      }
      g.mustered = true; g.refillAt = 0;
    }
  }
  function neutral(match) {
    garrison(match);
    const G = PW.game, world = match.world, eng = world.capitalGrowth;
    if (!eng || !G || !PW.troops || !PW.units || match.neutralHold) return;
    let ids = null;
    for (const c of eng.cities) {
      if ((c.faction && c.faction !== 'neutral') || c.fallen) continue;
      if (c.menAt === undefined) c.menAt = match.clock + NEUTRAL_FIRST + (c.id * 29) % 40;
      if (match.clock < c.menAt) continue;
      c.menAt = match.clock + NEUTRAL_EVERY;
      const afield = (world.troops || []).filter((t) => !t.dead && t.game && t.game.town === c.id).length;
      if (afield >= NEUTRAL_CAP) continue;
      ids = ids || new Map(world.buildings.map((b) => [b.id, b]));
      const base = G.buildingsOf(c, ids).find((b) => b.type === 'military' && !b.ruined && G.livingCore(b, world));
      if (!base) continue;
      // (each side in turn - at its building nearest the town; a side with none standing, the other)
      const near = (side) => (world.buildings || []).filter((b) => b && b.body && !b.ruined && !b.plate && (b.faction ?? b.side) === side)
        .reduce((best, b) => (!best || Math.abs(b.x - c.x) < Math.abs(best.x - c.x) ? b : best), null);
      // (its first man against the side nearer it - the town in a side's gap faces that side's army first - then each in turn: every
      // town starting on the left, two towns' first men went both at the left, and with the muster's later war none had turned to the
      // right by minute 5 - pw-neutral-men s7)
      if (c.menTurn === undefined) { const nl = near('left'), nr = near('right'); c.menTurn = nl && nr && Math.abs(nl.x - c.x) <= Math.abs(nr.x - c.x) ? 'right' : 'left'; }
      let side = c.menTurn === 'left' ? 'right' : 'left', goal = near(side);
      if (!goal) { side = side === 'left' ? 'right' : 'left'; goal = near(side); }
      if (!goal) continue;
      c.menTurn = side;
      // (up on the base's pad, else over its core - as a side's own come up)
      const core = (base.cores || []).find((k) => !k.dead && k.vault) || (base.cores || []).find((k) => !k.dead);
      const at = base.pad ? { x: Math.round((base.pad.x0 + base.pad.x1) / 2), y: base.pad.y } : core ? { x: Math.round(core.x), y: base.ground } : null;
      const p = at && PW.units.spawnPoint ? PW.units.spawnPoint(world, 'trooper', at.x, at.y) : at;
      if (!p) continue;
      const dir = Math.sign(goal.x - p.x) || 1;
      const u = PW.troops.create(world, { x: p.x + 0.5, y: p.y, side: 'neutral', style: (world.styles && world.styles.neutral) || 'modern', facing: dir });
      if (!u) continue;
      const gx = Math.round((goal.body.left + goal.body.right) / 2);
      u.game = { side: 'neutral', kind: 'trooper', town: c.id, against: side, base: base.id, order: { type: 'attack', x: gx }, born: match.clock };
      PW.units.order(world, u, { type: 'attack', x: gx, y: goal.ground - PW.sci(8) });
      match.neutralMen = (match.neutralMen || 0) + 1;
    }
  }

  PW.ai = { create, neutral, garrison, GARRISON, REFILL, HOLD_SLACK, MOUNT_FROM, MOUNT_SHARE };
})();
