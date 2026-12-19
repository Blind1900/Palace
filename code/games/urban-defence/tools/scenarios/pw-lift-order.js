// The player's lift order (the user's 12-14: mechs pick up stuck tanks - PS's pw-mechs liftTank, WGM's
// click): one mech in hand, a right-click on its own side's tank - the mech takes the lift job, its order
// 'lift'. --page=pixel-world.html --params=mode=game&start=versus&side=left&det=1&towns=1&seed=N
const { world } = pwApp;
const out = [];
pwApp.stepWorld(120);
const C = PW.gameUI && PW.gameUI.command ? PW.gameUI.command() : null;
if (!C) return { checks: ['FAIL no command module'] };
// (on open plain - no mountain within the lift's reach either way: the mech carries the tank over the highest
// ground between it and where it sets it down, and over a mountain that is more than its jets hold. Since the
// five mountains, 12-19, a fifth of the way across is a side mountain's foot: the lift was taken and given up
// at once as too far (pw-mechs' liftsTooFar), the ground to set it on over the mountain)
const relief = (x) => (world.layout && world.layout.relief ? world.layout.relief[Math.max(0, Math.min(world.width - 1, x))] || 0 : 0);
const plain = (x) => { for (let d = -PW.sci(1000); d <= PW.sci(1000); d += PW.sci(10)) if (relief(x + d) >= 0.15) return false; return true; };
let x = Math.round(world.width * 0.2);
for (let k = 0; k < 400 && !plain(x); k += 1) x += PW.sci(20);
const g = world.groundTop[x];
const mech = PW.mechs.create(world, { x: x - 60, y: g - 1, side: 'left', style: 'modern', facing: 1 });
const tank = PW.tanks.create(world, { x: x + 40, y: g, side: 'left', style: 'modern', facing: 1 });
if (!mech.kind) mech.kind = 'mech';
C.sel = [mech];
const hit = C.unitAt(tank.x, tank.y - 4);
out.push(`unitAt over the tank: ${hit === tank ? 'the tank' : hit ? hit.kind : 'nothing'}; mech kind ${mech.kind}, tank kind ${tank.kind}`);
const n = C.command({ x: tank.x, y: tank.y - 4 });
for (let k = 0; k < 60; k += 1) pwApp.stepWorld(1);
out.push(`ordered ${n}; mech order ${JSON.stringify(mech.order && { type: mech.order.type })}; liftJob ${mech.liftJob ? JSON.stringify({ tank: mech.liftJob.tank === tank, stage: mech.liftJob.stage || mech.liftJob.phase }) : 'none'}`);
return { checks: [`${mech.liftJob ? 'PASS' : 'FAIL'} a right-click on its own tank with one mech in hand gives the mech the lift job`, ...out.map((t) => `INFO ${t}`)] };
