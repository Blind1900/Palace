// Runs the pixel-world scenario suites in parallel and prints one line per suite as each finishes,
// then a summary. Suites with timing budgets run alone at the end (parallel runs would skew them).
// A suite whose page never got ready is retried once; each suite is capped at --limit seconds.
//
// Usage (from code/games/urban-defence, with Node or ELECTRON_RUN_AS_NODE=1 Code.exe):
//   node tools/run-pw-suites.cjs [--jobs=2] [--seed=7] [--only=pw-fire,pw-pipes] [--limit=240] [--scale=4]
'use strict';
const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');

const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')));
const jobs = Number(args.jobs || 2), seed = String(args.seed || 7), limit = Number(args.limit || 240);
// (det=1: the physics suites run deterministic - no time-sliced work, the world stepped only by
// the test - so they come out the same on a loaded machine; see PW.DETERMINISTIC)
const SUITES = [
  { name: 'pw-grounding', params: 'det=1' }, { name: 'pw-settlements' }, { name: 'pw-tunnels' }, { name: 'pw-mining', params: 'det=1' },
  { name: 'pw-pipes' }, { name: 'pw-made-ground' }, { name: 'pw-physics', params: 'det=1', limit: 420 }, { name: 'pw-limbs', params: 'det=1' }, { name: 'pw-piers', params: 'det=1' }, { name: 'pw-fences', params: 'det=1' }, { name: 'pw-ore' }, { name: 'pw-fields' }, { name: 'pw-styles' }, { name: 'pw-palette', params: 'det=1' }, { name: 'pw-sandbox' }, { name: 'pw-views' }, { name: 'pw-repair', params: 'det=1' },
  { name: 'pw-slopes', params: 'gallery=slopes' }, { name: 'pw-mirror', params: 'gallery=mirror' }, { name: 'pw-pipe-cavity', params: 'det=1' }, { name: 'pw-tank', params: 'det=1' }, { name: 'pw-bore', params: 'det=1' }, { name: 'pw-core-life', params: 'det=1' }, { name: 'pw-shots', params: 'det=1' }, { name: 'pw-troops', params: 'det=1' }, { name: 'pw-jets', params: 'det=1' }, { name: 'pw-defence', params: 'det=1' }, { name: 'pw-mechs', params: 'det=1' },
  // pw-core-attached (N80) joins once the underbody-ownership slice closes its six catalogued cuts
  { name: 'pw-pipe-flow', params: 'det=1' },       // N81: bends swept, no level change blocks the flow
  { name: 'pw-pipe-shares', params: 'det=1' },     // item 22: every taker takes its share, the rest runs on; a cut costs income
  { name: 'pw-conduit', params: 'det=1' },         // one conduit: a tendril's stamp - bore, casing ring, ore as casing, cut, die-back
  { name: 'pw-conduit-width', params: 'det=1' },
  { name: 'pw-tee-node', params: 'det=1' },        // width by flow 2d (WGM's half): pipes.teeNode - a routing node on the trunk, one small core in its tee's hardware band, root port at the tee's mouth   // width by flow (WGM's half): run.widen / lanesOf, a step laid wide, die-back of wide steps, pipes.portsOf
  { name: 'pw-conduit-flow', params: 'det=1' },    // one conduit works as one whole: root ore, SM and water through the same cells by one rule, a tendril joined by a tee
  { name: 'pw-pipe-lanes', params: 'det=1' },      // N83/N84: every lane unbroken end to end; the casing's jacket
  { name: 'pw-refound', params: 'det=1' },         // N86/N87: 50 clear, down at the rise's pace, the bed re-laid at the surface
  { name: 'pw-heap-rebuild', params: 'det=1' },    // N100: no work till the wreck rests; the heap eaten two to one, the tower down with it
  { name: 'pw-work-gate', params: 'det=1' },       // Q18: crews, a cut line and a seed wait while debris moves, and work on once it is still
  // (12-12, the user's flip: the four synthetic-transition harnesses - layers-structure/air-column/
  // inside/street - RETIRED with the layers-off baselines; they copied buildings out of a MIDDLE world
  // that no longer exists. Their live assertions continue in lift-breach, hack, spine-core, no-stairs,
  // layer-rules, plates-connect and the whole suite body, which now runs all-on.)
  // (12-12, the flip, with it: pw-base-legs RETIRED - it blew the deep STAGE LEGS and read basePrint
  // records, and the foundation-plates design replaced BOTH: place() lays a solid FOUNDATION block
  // from the floor line to the ground, no piers, nothing driven into the middle's soil (pw-foundations,
  // the Q14 plates) - there are no legs left to blow. Standing-on-the-block and the walk-up live in
  // pw-slopes and the plates checks; base-destruction-fells-the-tower continues in the collapse
  // family and the cores' foundation rules.)
  { name: 'pw-layers-lift-breach', params: 'det=1&flags=BACK_GRID:1' },   // three layers (WGM): the whole loop - an enemy rides the column up and down, and a grenade thrown inside bites the vault on the building's grid
  { name: 'pw-roots-fade', params: 'det=1&flags=ROOT_DECAY:1' },   // the user's 12-12: spent branches fade to earth (PS driver + WGM naturalFill)
  { name: 'pw-layers-hack', params: 'det=1&flags=BACK_GRID:1' },   // three layers (WGM): the hacker rides the column to the top-storey panel (standAt in the building's grid)
  { name: 'pw-spine-core', params: 'det=1&flags=BACK_GRID:1' },   // the user's 12-12: every lift stands over its building's MAIN CORE, emitter on the lid; what cannot comply yet is flagged with its reason
  { name: 'pw-no-stairs', params: 'det=1&flags=BACK_GRID:1' },   // the user's 12-12 belt: no stair records, no ladder records, not one LADDER cell in any building body
  { name: 'pw-plates-connect', params: 'det=1&flags=BACK_GRID:1' },
  { name: 'pw-growth-churn', params: 'det=1&flags=BACK_GRID:1' },
  { name: 'pw-grow-accrete', page: 'capital-lab.html', ready: 'window.pwLab && pwLab.ready', params: 'det=1&flags=BACK_GRID:1,GROW_ACCRETE:1', limit: 600 },   // growth engine stage 3 (the user's 12-14): a level-up grows the building into its next canvas, never erases it
  { name: 'pw-grow-stand', page: 'capital-lab.html', ready: 'window.pwLab && pwLab.ready', params: 'det=1&flags=BACK_GRID:1,GROW_ACCRETE:1', limit: 600 },   // stage 3, PS's stage check: a building growing into its next canvas, its crews stopped at each quarter, stands 10 s
  { name: 'pw-tunnel-rule', params: 'det=1&flags=BACK_GRID:1', limit: 600 },   // the user's 12-14 tunnel rule: a forced road bore adds, never re-digs or cuts the land open
  { name: 'pw-warzones', params: 'det=1&flags=BACK_GRID:1', limit: 600 },   // the user's 12-13 warzones: no pop/farm seed on scarred land till nature grows back; military and the winner's capital exempt   // the growth engine (12-13, item 13): a placed lot never moves, no re-seat take-ups, towns still grow   // the user's 12-12: a town's plates connect - every plate edge walkable from the streets
  { name: 'pw-capital-pit', params: 'det=1&flags=BACK_GRID:1' },   // W2 of the passages plan (12-22): no capital planted in a blasted pit - two storeys under the made ground line
  { name: 'pw-conduit-ends', params: 'det=1' },   // the user's 12-12 item 1: no conduit end dangles in open air - every end meets a node, a bed, its ground or another conduit
  { name: 'pw-layer-rules', params: 'det=1&flags=BACK_GRID:1' },   // the user's 12-12 layer rules per type: defences front, military/pop/farmhouse back, crops middle
  { name: 'pw-debris-water', params: 'det=1' },   // the user's 12-18 turn 273: debris falling into a lake pushes its water aside and up, none lost, the level rising (PS)
  { name: 'pw-mech-cross', params: 'det=1', limit: 600 },   // the user's 12-18 turn 277: a mech of each side crosses the map end to end (PS)
  { name: 'pw-tree-fell', params: 'det=1' },   // the user's 12-18 turn 273: a felled tree lies as a litter a man steps over; a tank drives past a tree (PS)
  { name: 'pw-tank-perch', params: 'det=1' },   // the user's 12-19 turn 301: a tank finds high ground in its (longer) reach of its mark, drives up and shells it from there (PS)
  { name: 'pw-turret-sweep', params: 'det=1' },   // the user's 12-19 turn 307: a turret turning round sweeps its gun through the turn, as a tank's (PS)
  { name: 'pw-core-rule', params: 'det=1&flags=BUNKERS:1' },   // (its check 5 wants a side-mountain base cut into the rock: the step-C bunkers, off by default since 12-19)
  { name: 'pw-energy-lane', params: 'det=1' },   // (its floor check reads what the converter MADE, PS's c9c3067 - the prices pin is gone)   // the user's 12-19 economy plan, stage 1 (PS): ENERGY on the HM lane - ore and energy pass head on; a plant turns what arrives into energy, into the stock
  { name: 'pw-farmers', params: 'mode=game&start=watch&det=1' },   // the user's 12-19 economy plan, stage 3 (PS): farmers cut and carry the farm's SM in - all of it accounted for; a blast kills one, another comes; the stalks regrow   // the user's 12-19 economy plan, stage 1 (PS): ENERGY on the HM lane - ore and energy pass head on; a plant turns what arrives into energy, into the stock
  { name: 'pw-civilians', params: 'mode=game&start=watch&det=1' },   // the user's 12-19 economy plan, stage 4 (PS): the people - homes, posts, seen walking; their SM production caps them both ways; a blast kills, a fight sends home; 300 a side cost little
  { name: 'pw-miners', params: 'mode=game&start=test&side=left&det=1' },   // the user's 12-19 economy plan, stage 5 (PS): miners ride the cage down, drill the face into the vein, the ore down the hose to the machine and up into the line; floods send them up, the pump clears it on ENERGY
  { name: 'pw-bay-build', params: 'mode=game&start=versus&side=left&det=1&towns=1&flags=OFFERS:0' },   // the user's 12-19 economy plan, stage 6 (PS): the hull rises in its bay with the welders' sparks, stands without ENERGY, rolls out; the unposted civilians join the bases
  { name: 'pw-heli-flight', params: 'det=1' },
  { name: 'pw-heli-rope', params: 'det=1' },   
  { name: 'pw-heli-carry', params: 'det=1', limit: 420 },
  { name: 'pw-heli-rockets', params: 'det=1' },   // the user's 12-21 / 12-24 yes, H4 (PS): rockets in pairs at a tank in front, none behind or at a lone man; pods refilled at a pad; flares against guided missiles, some decoyed
  { name: 'pw-heli-nan', params: 'det=1' },   // PS's seed-3 hang fix 12-25: a strike's mark whose tank dies ends the attack, the helicopter finite; a NaN helicopter set back; a blast at NaN refused
  { name: 'pw-structure-nocanvas', params: 'det=1' },   // PS's fix 12-25: a building with no canvas (a tee junction, FLOW_TEES) is skipped by the structure, counted - it threw at areaOf and stopped the match
  { name: 'pw-load-all', params: 'det=1' },   // the user's 12-21 / 12-24 yes, D2+D3 (PS): debris on mechs (stays standing, shaken off walking) and helicopters (shed at once, mostly dust); a loaded tank a little slower; a hit jolts the load off; off with PW.LOAD_ALL = false
  { name: 'pw-heli-ai', params: 'mode=game&start=watch&det=1', limit: 600 },   // the user's 12-21 / 12-24 yes, H5 (PS): the computer flies its helicopters - rockets on armour at its front, home to fill its pods, lifts men to an open core; off with PW.HELI_AI = false
  { name: 'pw-heli-offer', params: 'mode=game&start=watch&det=1' },   // the user's 12-22, H3: the HELICOPTER offer - bought, built in the bay, out beside the base; the computer buys none   // the user's 12-21, helicopters H3: board 5, fly and unload, rope onto a summit, door fire, a round into the door, lost with it, the keys   // the user's 12-21, helicopters H2: fast-roping five men down a dangling rope; ledge ropes that hang and sway   // the user's 12-21, helicopters H1: the flight - hover, wind, gust, blast, mountain, landing, shot down
  { name: 'pw-tank-ramp', params: 'det=1' },   // the user's 12-21 report: a held tank works its blade - a drop's lip let down into a ramp, a face dozed, wreck shoved
  { name: 'pw-loose-free', params: 'det=1' },   // the user's 12-22, W3 (board/NO-WINNER-PASSAGES-PLAN-ps-wgm.md): rubble in a road's bore is no one's to the blade; a blast's piece carries off only its own building's owners
  { name: 'pw-loose-dig', params: 'det=1', limit: 600 },   // the user's 12-22, W4 (board/NO-WINNER-PASSAGES-PLAN-ps-wgm.md): men dig through a loose plug filling a road's bore, and up a pit wall of rubble in a lane's space; never stone
  { name: 'pw-hull-load', params: 'det=1' },   // the user's 12-21, D1: debris caught on a tank's deck, shaken off driving, to the ground or as dust
  { name: 'pw-tank-dust', params: 'det=1' },   // the user's 12-19, item 50: its tracks at work - dust trail, debris flung back, rubble ground finer, the blade's berm; muzzle blast and dodge wash wind (PS)
  { name: 'pw-demolition', params: 'mode=game&start=watch&det=1' },   // the user's 12-19 order 4: charges on a defenceless territory's cores (PS)
  { name: 'pw-missile', params: 'det=1' },   // the user's 12-19 prompted options: the long-range missile off a launcher - lands on its mark, opens a core, two hits to bring down (PS)
  { name: 'pw-ai-builder', params: 'mode=game&start=watch&det=1' },
  { name: 'pw-ai-offers', params: 'mode=game&start=watch&det=1' },   // the user's 12-19 prompted options: the computer buys off the cards, and fires the missile on a stalemate (PS)
  { name: 'pw-offers', params: 'mode=game&start=versus&side=left&det=1&towns=1' },
  { name: 'pw-plant', params: 'mode=game&start=test&side=left&det=1' },
  { name: 'pw-energy-prices', params: 'mode=game&start=test&side=left&det=1' },
  { name: 'pw-farm-store', params: 'mode=game&start=test&side=left&det=1' },
  { name: 'pw-forecourt', params: 'det=1&flags=BACK_GRID:1' },
  { name: 'pw-homes', params: 'mode=game&start=test&side=left&det=1' },
  { name: 'pw-mineshaft', params: 'mode=game&start=test&side=left&det=1' },
  { name: 'pw-vehicle-bay', params: 'mode=game&start=versus&side=left&det=1&towns=1&flags=OFFERS:0' },   // economy stage 6 (WGM): vehicles built one at a time in a base's bay on HM + ENERGY; walked-in troopers free   // economy stage 5 (WGM): the mine kind - headframe, shaft with its lift, drifts to the ore, the machine, world.mines
  { name: 'pw-water-pocket', params: 'det=1' },   // economy stage 5 (WGM): sealed water pockets in the side mountains' rock, clear of lakes and hollows   // economy stage 4 (WGM): home slots, work posts, chimney and lit windows on the records for PS's civilians; the census from their counts   // PS's 12-19 finding: a wounded building's crews clear the street-grid heap over its footprint and forecourt (WGM)   // economy stage 3 (WGM): the farm's SM store on its record, the grown farm's strips reaching it (b.fields, composite b.field)   // economy stage 2 (WGM): pop/military/farm growth and crews paid in ENERGY, the plant in HM; nothing standing decays for want of it   // the user's 12-19 economy, stage 1: the processing plant kind, its water, world.plants, the ENERGY float (WGM; PS's conversion rides its half)   // the user's 12-19 prompted options, stage 2: the OFFERS cards, the pin, the MISSILE's aim by pointer and keyboard (WGM; to the a11y review's requirements)   // the user's 12-19 prompted options: the builder brain - seeds and defences, no units, never under its reserve (PS)
  { name: 'pw-core-respawn', params: 'mode=game&start=watch&det=1' },   // the user's 12-19 turn 300 (4): laid open, a building's cores stay out 60 s (a city's main 120 s) - WGM's   // the user's 12-19 turn 300 (3)/(6): one core rule - sealed opens to rounds/a blast, open dies to any hit; a shelled-down core rises; the respawn hold (PS)
  { name: 'pw-neutral-men', params: 'mode=game&start=watch&det=1', limit: 420 },   // the user's 12-19 turn 300 (7): the neutral towns send men against both sides (PS)
  { name: 'pw-bare-cores', params: 'mode=game&start=watch&det=1' },   // the user's 12-21 report: exposed cores first, either way, by the computer's units and the person's free ones
  { name: 'pw-centre-garrison', params: 'mode=game&start=watch&det=1' },   // the user's 12-22, the centre mountain S2: the fortress's garrison, the commander's detachment
  { name: 'pw-core-hunt', params: 'mode=game&start=watch&det=1' },   // the user's 12-19 turn 300, item 30: free men and mechs by an enemy territory with a living core are sent at its cores, as its tanks are (PS)
  { name: 'pw-cores-group', params: 'det=1' },   // one core per building (PS): a core as tough as its old group - scaled rounds/grenades, noBreach death blasts
  { name: 'pw-root-joins', params: 'mode=game&start=watch&det=1', limit: 480 },   // the user's 12-22: the roots seamlessly connect - each root's conduit laid on to its line, no hop through the ground
  { name: 'pw-roots-tap', params: 'det=1' },   // the user's 12-12 item 1 (PS half): with b.rootPort the root's origin meets the tap's foot and the junction hop is dropped
  { name: 'pw-tap', params: 'det=1' },   // the user's 12-12 item 1 (WGM half): the TAP laid through the bed's sockets - P a live lane cell, 4-connected to the line, the root's casing meeting it
  // (pw-collapse studies the wreck itself: its beds stay where they were - N87's re-founding
  // packs the heap into the new footing, and pw-refound tests that)
  { name: 'pw-fire', alone: true, params: 'det=1' }, { name: 'pw-collapse', alone: true, params: 'det=1&flags=REFOUND_BEDS:0' },
  { name: 'pw-conduct', alone: true, params: 'det=1' },   // item 15: PS's conductor substrate - stream, wave, junction, cut, spill, its cost

  // the first capital-lab suite: the vehicle rule end to end (N3) - heavy, so it runs alone
  { name: 'pw-vehicle', alone: true, page: 'capital-lab.html', ready: 'window.pwLab && pwLab.ready', params: 'det=1' },
  // N92: the tunnel and traversal lab - a squad finds its way through a course dug as it watches
  { name: 'pw-unit-lab', page: 'pw-unit-lab.html', ready: 'window.pwLab && pwLab.ready', params: 'det=1' },
  // the DMG roots of the capitals (the mines' heirs): grown from a capital's main core to the ore, harvested, cut, regrown
  { name: 'pw-roots', page: 'capital-lab.html', ready: 'window.pwLab && pwLab.ready', params: 'roots=1&det=1' },
  // (towns=1: the world made with its home towns and the match played from them - the match suites'
  // fixtures. N120's own opening - no territory, the first seed placed - is the game's, and is
  // pw-game-test's, pw-first-seed's and the menu runs')
  // N6: the match on the game page - against the computer from a link, and from the menu watching
  // the computer play itself (the person takes a chair and hands it back)
  { name: 'pw-game', params: 'mode=game&start=versus&side=left&det=1&towns=1&flags=OFFERS:0' },
  { name: 'pw-game-menu', scenario: 'pw-game', ready: "!!document.getElementById('gm-menu')", params: 'mode=game&det=1' },
  // N6: the rules - deploying, hacking, cover - and the ruins and the win
  { name: 'pw-game-rules', alone: true, limit: 420, params: 'mode=game&start=versus&side=left&det=1&towns=1' },
  { name: 'pw-game-win', params: 'mode=game&start=versus&side=left&det=1&towns=1' },
  { name: 'pw-plate-grow', params: 'mode=game&start=watch&det=1&flags=PLATE_GROW:1' },   // the user's 12-18: a plate grows out of its building's core, then the building rises (behind PW.PLATE_GROW)
  { name: 'pw-tree-grow', params: 'det=1' },   // the user's 12-18 turn 273: trees grow in as buildings do - trunk, boughs, leaves - in sight, at full size
  { name: 'pw-territory-fall', params: 'mode=game&start=test&side=left&det=1' },   // the user's 12-18: a territory with every core gone falls, grows nothing, and nature takes its ruins back
  { name: 'pw-game-win-start', params: 'mode=game&start=test&side=left&det=1' },   // the user's 12-17 win rule: the starting capital decides
  // N102: the unit in hand - stands unless its keys are held, jumps, fires where the mouse is
  { name: 'pw-game-hand', params: 'mode=game&start=versus&side=left&det=1&towns=1&flags=OFFERS:0' },
  { name: 'pw-lift-order', params: 'mode=game&start=versus&side=left&det=1&towns=1' },   // the player's lift (the user's 12-14): one mech in hand, a right-click on its own tank - the lift job
  // N103: turrets on their bases - on the roofs, the land and the tunnel rooms; set down by a click
  { name: 'pw-turret-mounts', params: 'mode=game&start=versus&side=left&det=1&towns=1&test=1&flags=OFFERS:0' },
  // N111: the spawn pad in every hangar floor over the base's armoured core; units come up on it
  { name: 'pw-spawn-pad', params: 'mode=game&start=versus&side=left&det=1&towns=1&flags=OFFERS:0' },
  // (bays off for its scene: it tests the groups getting out and on, not the bay building their tanks one at a time - with
  // the bays (stage 6) the assault group came up 6 men and no tank at the count, its two tanks still in the queue, 12-20)
  { name: 'pw-tank-breach', params: 'mode=game&start=watch&det=1' },   // the Checklist's 12-24 (PS): a computer tank held at a standing neutral building in its way shells it down; never its own, never with a hand-played unit inside; off with PW.TANK_BREACH = false
  { name: 'pw-cross-wait', params: 'mode=game&start=watch&det=1', limit: 420 },   // the Checklist's 12-24 (PS): the computer's men waiting at a bridgeless lake's bank ask for a bridge there (4 for 60 s); off with PW.CROSS_WAIT = false
  { name: 'pw-lake-wait', params: 'det=1' },   // the Checklist's 12-24 (PS): a man waits on the bank of a lake whose bridge is half laid, never on its deck nor in the water; set in the water under the deck he gets out; the bridge built, he crosses; off with PW.LAKE_WAIT = false
  { name: 'pw-tank-hang-lip', params: 'det=1' },   // the Checklist's 12-24 (PS): a tank whose lead wheel hangs over a slot finds its far lip by the trench rule's test (s7: 14 tanks on #109's ruin over a debris slot); a ledge going on down still stops it; off with PW.TANK_HANG_LIP = false
  { name: 'pw-tank-trench', params: 'det=1' },   // the Checklist's 12-23 (PS): a narrow hole in any ground is bridged by a tank's tracks (s7 town 2's 3-wide slot over a building's platform held 24 tanks); a wide one still ground; off with PW.TANK_TRENCH = false
  { name: 'pw-win-push', params: 'mode=game&start=watch&det=1' },   // the Checklist's 12-23 (PS): the enemy's army gone or small, a computer side pushes every field unit on the enemy seat's main core; a counter-wave ends it; off with PW.WIN_PUSH = false
  { name: 'pw-standoff', params: 'mode=game&start=watch&det=1' },   // the Checklist's 12-23 (PS): a computer army held at the enemy's line past STANDOFF_FOR surges on to the enemy seat as one; once a STANDOFF_AGAIN; off with PW.STANDOFF_BREAK = false
  { name: 'pw-group-advance', params: 'mode=game&start=versus&side=left&det=1&towns=1&flags=VEHICLE_BAYS:0' },
  // N116: levels bought by hand, units priced in HM and SM, HM to rush a tunnel's works
  { name: 'pw-game-upgrade', params: 'mode=game&start=versus&side=left&det=1&towns=1&flags=OFFERS:0' },
  // N115: the gameplay test - each side places its starting capital, four times the build speed
  { name: 'pw-game-test', limit: 320, params: 'mode=game&start=test&side=left&det=1' },   // (156 s alone on the combined stack, over 230 under the matrix's load - measured plus margin)
  // The labyrinth (12-02, carved 12-13): the miners' maze through the middle mountain at game
  // start - its road through, adits out of both flanks, a route across on the AI's own graph
  { name: 'pw-labyrinth', params: 'mode=game&start=versus&side=left&det=1&towns=1' },
  { name: 'pw-highway-pass', params: 'mode=game&start=watch&det=1', limit: 540 },   // the user's 12-19 item 45 / 12-21: the highways passable for men with real risk; guns inside the bore
  { name: 'pw-size-steps', params: 'det=1' },   // the user's 12-21 report 2: level-up size steps - every level a clear jump, the top under the sky, the price with it
  { name: 'pw-road-bed-repair', params: 'mode=game&start=watch&det=1' },   // a blast's crater in a road tunnel's bed is laid back by the crews (WGM's reach trace 12-18)
  { name: 'pw-tunnel-mouths', params: 'det=1' },   // the user's 12-19 turn 302: every mountain tunnel mouth flush with its slope, faced, walked into
  { name: 'pw-centre-fort', params: 'mode=game&start=watch&det=1', limit: 400 },
  { name: 'pw-approaches', params: 'mode=game&start=watch&det=1' },   // the user's 12-25: every pad's two approaches at the tank's grade, the seats' flanks included   // the centre mountain's fortress, S1 (WGM): four blockhouses, crest guns facing out, the drop zone behind them, fed by the towns, taken when the last core dies
  { name: 'pw-way-crew', params: 'mode=game&start=watch&det=1', limit: 600 },   // W1 of the passages plan (12-22): the neutral way crew lays scars and pits on the side ranges back to grade and puts the lakes back as they began - not in a battle
  { name: 'pw-lake-ford', params: 'mode=game&start=watch&det=1', limit: 900 },   // the Checklist's lake decision (12-22): every lake's bed a FORD over bedrock; a town mends its bridge where its crews work
  { name: 'pw-town-crew', params: 'mode=game&start=watch&det=1', limit: 600 },   // the town crew (12-23): the way crew keeps the neutral towns' streets - war rubble and ruins' slabs cleared, nothing standing moved
  { name: 'pw-five-mountains', params: 'mode=game&start=watch&det=1' },   // the user's 12-19 turn 305: five mountains evenly spaced, two wide lakes by the centre, towns in the outer gaps
  { name: 'pw-gen-zones', params: 'mode=game&start=watch&det=1&towns=1' },   // the user's 12-18 ruling: neutral only in the centre, each side at its own end
  { name: 'pw-passes', params: 'mode=game&start=versus&side=left&det=1&towns=1' },   // the user's 12-18 turn 270: every side mountain crossed OVER THE TOP - no road, cut or drift; a man and a tank cross both ways
  { name: 'pw-would-hold', params: 'det=1' },     // item 13 (PS): the growth steering's support test - a tower grown back cell by cell stands at every stage
  { name: 'pw-traverse', params: 'det=1' },        // N133: a tank's and a man's walk along the whole land
  { name: 'pw-tunnel-audit', limit: 420, params: 'det=1' },   // N144: no road through a hill; every road tunnel a whole bore
  { name: 'pw-mil-exits', limit: 700, params: 'mode=game&start=test&side=left&det=1' },   // N130: ways out, spawn cores, the link (560 s measured on the combined stack, 0 fails - the delta from the old 322 s baseline is a queued perf hunt, not a hang)
  // Q15 (the user's, 2026-12-08): troops pass every military building standing upright -
  // a continuous route of >= 8-row gaps (k2) or the building's own gate spans; born green
  // with the clearway pass, no reference moved
  { name: 'pw-mil-passage', params: 'det=1' },
  // N114: missile launchers and interceptors on planted bases, out under the sky
  { name: 'pw-artillery-mounts', params: 'mode=game&start=versus&side=left&det=1&towns=1&flags=OFFERS:0' },
  // N118: the start screen and the game-mode menu, by real clicks and keys
  { name: 'pw-start-menu', ready: "!!document.getElementById('gm-menu')", params: 'mode=game&det=1' },
  // the user's: the computer player is all three - builds, fortifies, rushes - and fights hands-on
  { name: 'pw-ai-adaptive', params: 'mode=game&start=versus&side=left&det=1&towns=1' },
  // N123: black where never seen, grey and held where seen before, circles cut only by mountains; the view on the unit
  { name: 'pw-vision', params: 'mode=game&start=versus&side=left&det=1&towns=1' },
  // N129: a city's tunnel - a shaft down from under its core at level 3, then out sideways to the ore
  { name: 'pw-core-shaft', limit: 480, params: 'det=1' },
  // N136: two or three more lakes, underground lakes, a farm's well, bridges raised and mended by their mini cores
  { name: 'pw-lakes-water', limit: 480, params: 'det=1' },
  // N161: no branch pipe joins the main near a core or over one - it runs along to a clear column
  { name: 'pw-pipe-tees', limit: 420, params: 'det=1' },
  // N162: one pipe design - a branch one lane in its resource's colour, the main's lanes open where they are used
  { name: 'pw-pipe-highway', params: 'det=1' },
  // N155 + N163: every main base a watch tower on a winged base; its perimeter, its tunnel, the garage, the rig
  { name: 'pw-mil-base', limit: 420, params: 'det=1' },
  // N8: the game is the main page, opened from disk as a downloaded copy is; the old beta still loads
  { name: 'pw-main-page', page: 'index.html', file: true, alone: true, ready: "!!document.getElementById('gm-menu')" },
  // (the old beta makes its world from Math.random: seeded, the same world each run - unseeded it
  // now and then found no dry ground for a building and threw)
  { name: 'pw-beta-legacy', page: 'beta-legacy.html', mathSeed: true },
  // N97: a sloped tower and its military wing, and the wing and its neighbour, meet with no gap
  // (N139: the join is judged on buildings standing whole - the rest-wait for a late collapse can
  // take a few minutes of stepped time on the fast clock)
  { name: 'pw-mil-join', alone: true, limit: 720, page: 'capital-lab.html', ready: 'window.pwLab && pwLab.ready', params: 'det=1' },   // (509 s alone on the combined stack - 560 left 8% and timed out under load)
  // N104: a road through the mountain - portals on the flats, tall enough for the army, barricaded
  { name: 'pw-road-tunnel', alone: true, limit: 420, page: 'capital-lab.html', ready: 'window.pwLab && pwLab.ready', params: 'det=1' },
  { name: 'pw-road-tunnel-base', page: 'capital-lab.html', ready: 'window.pwLab && pwLab.ready', params: 'det=1' },
  // N88: halls and rooms - hallways opening through door frames into rooms of every size
  { name: 'pw-tunnel-rooms', params: 'det=1' },
  // N5: the item bar, drills and dirt tunnels, guards, turrets, orders, the sentry, a skirmish
  { name: 'pw-units', page: 'pw-unit-lab.html', ready: 'window.pwLab && pwLab.ready', params: 'det=1&go=0' },
  // N99: roofs come down with their buildings - the works hold up only what they put up
  { name: 'pw-roofs', params: 'det=1' },
  // N100: rubble out on the land weathers into dirt - not on streets, rebuilt lots or the pipes
  { name: 'pw-weather', params: 'det=1' },
  // N103: the turret - on the ground and on a wall, firing on its own; its base gone, it falls
  { name: 'pw-turrets', params: 'det=1' },
].filter((s) => !args.only || args.only.split(',').includes(s.name));
const root = path.resolve(__dirname, '..');
const out = path.join(os.tmpdir(), 'claude-scratch', 'shots');

function run(suite, attempt = 1) {
  return new Promise((resolve) => {
    const started = Date.now();
    // (--scale=N: every suite at that scale - none given, the game's default, scale 2 (the user's,
    // 2026-12-04); --scale=1 the old scale, the identity gate's.
    // --flags=RETIRED passes engine switches through to every suite the same way.)
    const params = (suite.params ? `${suite.params}&seed=${seed}` : `seed=${seed}`) + (args.scale ? `&scale=${args.scale}` : '') + (args.flags ? `&flags=${args.flags}` : '');
    const cap = suite.limit || limit;   // (a long match suite may take more than the usual cap)
    const child = spawn(process.execPath, [path.join(__dirname, 'check-beta-game.cjs'), `--page=${suite.page || 'pixel-world.html'}`, `--params=${params}`,
      ...(suite.ready ? [`--ready=${suite.ready}`] : []), ...(suite.file ? ['--file'] : []), ...(suite.mathSeed ? [`--seed=${seed}`] : []),
      '--wait=300', '--size=1600x900', `--timeout=${(cap - 10) * 1000}`, `--out=${out}`, `--scenario=tools/scenarios/${suite.scenario || suite.name}.js`],
    { cwd: root, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    let text = '';
    child.stdout.on('data', (d) => { text += d; });
    child.stderr.on('data', (d) => { text += d; });
    const timer = setTimeout(() => { text += '\nRESULT: TIMEOUT'; child.kill(); }, cap * 1000);
    child.on('close', async () => {
      clearTimeout(timer);
      const result = (text.match(/RESULT: .*/) || ['RESULT: no result'])[0];
      const fails = text.split('\n').filter((l) => /^\s+"FAIL /.test(l)).map((l) => l.trim().replace(/^"|",?$/g, ''));
      const error = (text.match(/"error": "([^"]{0,200})/) || [])[1];
      if (/ready=false/.test(result) && attempt === 1) { resolve(await run(suite, 2)); return; }
      const line = `${suite.name.padEnd(15)} ${result.replace('RESULT: ', '')}  (${Math.round((Date.now() - started) / 1000)} s${attempt > 1 ? ', retried' : ''})`;
      console.log(line);
      for (const f of fails) console.log(`    ${f}`);
      // (a suite's timing budgets report as 'INFO PERF ...' - judged in the quiet perf run, not the gate: the approved tiers, 12-22)
      for (const p of text.split('\n').filter((l) => /^\s+"INFO PERF /.test(l))) console.log(`    ${p.trim().replace(/^"|",?$/g, '')}`);
      if (error) console.log(`    error: ${error}`);
      resolve({ suite: suite.name, spec: suite, ok: /^RESULT: PASS/.test(result), line, result, fails, error, started, ended: Date.now() });
    });
  });
}

// The user's load-taint rule (2026-12-01): a TIMING red - a timeout, or failed checks that are all
// about time - whose window was loaded (load-log.cjs: a heavy program running, or CPU over its limit
// in enough samples) is rerun once after the matrix. It passes, and the red is cleared; it fails again
// in a quiet window, and it stands; it fails again in a loaded window, and it is UNPROVEN - reported,
// never counted as a pass. A logic red stands whatever the load: rerunning a non-deterministic suite
// could hide a real flicker. No limit changes either way. (--no-load-log runs without the sampler.)
const loadLog = require('./load-log.cjs');
// (milliseconds or a budget mark a timing check; a bare 's' does not - pw-vehicle's logic check
// reports its drive's seconds, '15s', and a det logic red was rerun as if it were timing. A seconds-
// only timing red, if one ever appears, stands: the strict side.)
const timingRed = (r) => /TIMEOUT/.test(r.result || '') || /timeout/i.test(r.error || '')
  || (r.fails.length > 0 && r.fails.every((f) => /\bms\b|budget/.test(f)));

// The user's (2026-12-01): every suite runs on the performance cores. On a hybrid CPU (this
// i7-13700K: 8 P-cores with their hyperthreads are logical 0-15, 8 E-cores are 16-23) Windows may
// park a background headless Edge on the E-cores and clock it down while total CPU reads low - the
// '2x slow state'. The runner pins ITSELF before it spawns anything, so every child - check-beta-
// game, its Edge, the sampler - inherits the mask (PS's A/B: all nine Edge processes read 0xFFFF).
// Pass/fail and limits are unchanged. Intel hybrids number their P-cores first: the P threads are
// 2 x (logical - cores); a CPU that is not hybrid gives all its logical CPUs, so nothing changes.
// (--no-pin runs unpinned.)
function pinToPerformanceCores() {
  if (process.platform !== 'win32' || process.argv.includes('--no-pin')) return 'unpinned';
  const ps = '$c=Get-CimInstance Win32_Processor | Select-Object -First 1; $l=[int]$c.NumberOfLogicalProcessors; $k=[int]$c.NumberOfCores; $p=2*($l-$k);'
    + ` if ($p -le 0 -or $p -ge $l) { 'all '+$l } else { (Get-Process -Id ${process.pid}).ProcessorAffinity=[IntPtr][int64]([math]::Pow(2,$p)-1);`
    + ` '0x{0:X} of {1}' -f [int64](Get-Process -Id ${process.pid}).ProcessorAffinity, $l }`;
  try { return `pinned ${execFileSync('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true, encoding: 'utf8' }).trim()}`; } catch (e) { return 'unpinned (the pin failed)'; }
}

(async () => {
  const t0 = Date.now();
  const pin = pinToPerformanceCores();
  console.log(`cores: ${pin}`);
  const useLoad = !process.argv.includes('--no-load-log');
  const loadFile = path.join(os.tmpdir(), 'claude-scratch', `load-s${seed}-${t0}.jsonl`);
  // (the folder made first: missing, the sampler's first append throws, it dies silently, and every
  // window would read tainted for want of samples)
  if (useLoad) fs.mkdirSync(path.dirname(loadFile), { recursive: true });
  // (the affinity goes in the load log too, as its first line - the sampler's rows follow)
  if (useLoad) fs.writeFileSync(loadFile, JSON.stringify({ t: t0, pin }) + '\n');
  const sampler = useLoad ? spawn(process.execPath, [path.join(__dirname, 'load-log.cjs'), `--out=${loadFile}`, '--every=5'],
    { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'ignore' }) : null;
  const queue = SUITES.filter((s) => !s.alone);
  const results = [];
  await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
    while (queue.length) results.push(await run(queue.shift()));
  }));
  for (const s of SUITES.filter((x) => x.alone)) results.push(await run(s));
  const tainted = [];
  if (useLoad) {
    for (const r of results.filter((q) => !q.ok && timingRed(q))) {
      const t = loadLog.taintedWindows(loadFile, r.started, r.ended);
      if (!t.tainted) continue;
      console.log(`\n${r.suite}: load-tainted (${t.why}) - rerun once`);
      const again = await run(r.spec);
      const t2 = loadLog.taintedWindows(loadFile, again.started, again.ended);
      r.ok = again.ok;
      r.taint = again.ok ? `cleared on rerun (first run: ${t.why})` : t2.tainted ? `UNPROVEN - the rerun was loaded too (${t2.why})` : 'failed again in a quiet window';
      r.unproven = !again.ok && t2.tainted;
      tainted.push(r);
    }
  }
  if (sampler) sampler.kill();
  const failed = results.filter((r) => !r.ok);
  const unproven = failed.filter((r) => r.unproven);
  console.log(`\n${results.length - failed.length}/${results.length} suites pass in ${Math.round((Date.now() - t0) / 1000)} s` +
    (failed.length ? ` - failing: ${failed.map((r) => r.suite + (r.unproven ? ' (unproven)' : '')).join(', ')}` : ''));
  if (tainted.length) {
    console.log('load-tainted reds:');
    for (const r of tainted) console.log(`    ${r.suite}: ${r.taint}`);
  }
  if (unproven.length) console.log(`${unproven.length} unproven: rerun them on a quiet machine before calling this green`);
  // (a failing run exits non-zero - it exited 0 whatever failed, and every wrapper had to grep
  // the summary line to know)
  process.exitCode = failed.length ? 1 : 0;
})();
