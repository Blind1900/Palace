// THE PROMPTED OPTIONS, stage 2 (the user's 12-19; board/PROMPTED-OPTIONS-PLAN-wgm-ps.md): in a match the game bar's SEED and
// BUILD tools are hidden - the side's seeds and defences build themselves - and the deploys are OFFER cards: one a kind or
// group, at its price, lit when affordable; a PIN beside each marks the one the person saves for (its price the builders'
// reserve); the MISSILE card arms an aim on the map, by pointer or by keyboard. Built to board/OFFERS-BAR-A11Y-REQUIREMENTS.md
// (the accessibility review's): cards focusable when unaffordable, states told in text, one status announcer.
// pixel-world.html?mode=game&start=versus&side=left&det=1&towns=1
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match(), G = PW.game;
const canvas = document.getElementById('world-canvas');
const bar = document.getElementById('gm-bar');
const centre = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const press = async (el) => { const c = centre(el); await click(c.x, c.y); await sleep(80); };
// (the bar refreshes every 250 ms: a change in the purse shows within two looks)
const settle = async () => { pwApp.stepWorld(10); await sleep(600); };
const card = (k) => bar.querySelector(`[data-offer="${k}"]`);
const pin = (k) => bar.querySelector(`[data-pin="${k}"]`);
const why = (k) => document.getElementById(`gm-off-why-${k}`);
const dis = (k) => card(k).getAttribute('aria-disabled') === 'true';
const keyOn = (el, code, opts = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { code, key: code, bubbles: true, cancelable: true, ...opts }));
const ptr = (type, wx, wy, opts = {}) => {
  const p = pwApp.toClient(wx, wy);
  canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: p.x, clientY: p.y, pointerId: 1, ...opts }));
};
const units = (kind) => G.unitsOf(m, 'left').filter((u) => !u.dead && !u.building && !u.mount && G.kindOf(u) === kind).length;
pwApp.stepWorld(90);
await settle();

// 1. The bar in a match: the hand tools hidden, no deploy picker, the OFFERS a labelled group of focusable cards with pins.
check(G.offersOn(m), 'the prompted options are on in a match (PW.OFFERS on by default; the test world keeps the hand tools)');
const handTools = [...bar.querySelectorAll('[data-tool^="seed:"], [data-tool="turret"], [data-tool^="art:"]')];
check(handTools.length >= 5 && handTools.every((b) => b.hidden), `the SEED and BUILD tools are hidden (${handTools.filter((b) => b.hidden).length} of ${handTools.length}); SELECT stays`);
check(!!bar.querySelector('[data-tool="select"]') && !bar.querySelector('[data-tool="select"]').hidden, 'SELECT stays on the bar');
check(!bar.querySelector('[data-deploy], [data-deploy-go]'), 'the deploy picker is gone from the match bar');
const grp = bar.querySelector('.offers[role="group"]');
check(!!grp && grp.getAttribute('aria-labelledby') === 'gm-offers-lbl' && !!document.getElementById('gm-offers-lbl'), 'the offers are a group labelled OFFERS');
const cards = [...bar.querySelectorAll('[data-offer]')];
check(cards.length === Object.keys(G.OFFERS).length, `one card an offer (${cards.map((b) => b.dataset.offer).join(', ')})`);
check(cards.every((b) => !b.disabled && b.hasAttribute('aria-disabled') && document.getElementById(b.getAttribute('aria-describedby') || '')),
  'every card stays focusable (aria-disabled, never disabled) and is described by its reason');
check(cards.every((b) => { const p = pin(b.dataset.offer); return p && p.tagName === 'BUTTON' && p.parentElement === b.parentElement && p.getAttribute('aria-pressed') === 'false' && /save for/i.test(p.getAttribute('aria-label') || ''); }),
  'a PIN button beside every card, aria-pressed, named "Save for ..."');
check(cards.every((b) => / HM/.test(b.textContent) && / SM/.test(b.textContent)), 'the price reads with its units (visually hidden)');
const sr = document.getElementById('sr-status');
check(!!sr && sr.getAttribute('role') === 'status', 'one status announcer on the page (#sr-status)');
check(!!PW.notify && typeof PW.notify.announce === 'function', 'PW.notify.announce exists');
check(cards.every((b) => b.getAttribute('aria-pressed') === null || b.dataset.offer === 'lrm'), 'aria-pressed on the MISSILE card alone (the pins carry their own)');

// 2. The TANK card: poor, it is aria-disabled with NEED in its text and the reason in its description; rich, it follows canOffer;
//    pressed, a tank goes out and the price is spent.
for (const b of G.bases(m, 'left')) b.level = Math.max(b.level || 1, 4);
world.stock.left.hm = 0; world.stock.left.sm = 0;
await settle();
check(dis('tank') && /NEED/.test(card('tank').textContent) && /needs/.test(why('tank').textContent), `poor: the TANK card is aria-disabled, NEED shown, the reason read ("${why('tank').textContent}")`);
check(bar.querySelector('[data-tool="select"]').getAttribute('aria-pressed') === 'true', 'SELECT is aria-pressed while it is the tool');
world.stock.left.hm = 3000; world.stock.left.sm = 600;
await settle();
const canT = G.canOffer(m, 'left', 'tank');
check(dis('tank') === !canT.ok && (canT.ok ? !/NEED/.test(card('tank').textContent) : true), `rich: the TANK card follows canOffer (${canT.ok ? 'ready' : canT.note})`);
if (canT.ok) {
  const n0 = units('tank'), hm0 = G.purse(m, 'left').hm;
  await press(card('tank'));
  pwApp.stepWorld(5);
  const spent = hm0 - G.purse(m, 'left').hm;
  // (ECONOMY stage 6: with the vehicle bays on the card ORDERS the tank - its HM now, the bay builds it over BAY_SECS; off, it is out at once)
  const bays = PW.VEHICLE_BAYS !== false && PW.ENERGY !== false && !!G.bayOf;
  if (bays) {
    const building = G.bases(m, 'left').some((b) => b.bay && (b.bay.building || b.bay.queue.length));
    for (let s = 0; s < (G.BAY_SECS.tank || 20) + 10 && units('tank') === n0; s += 1) pwApp.stepWorld(60);
    check(building && units('tank') === n0 + 1 && spent >= G.UNIT_KINDS.tank.hm * 0.8, `pressed: the tank is ordered into a bay (${building}) and comes out built (${n0} -> ${units('tank')}), its HM spent at the order (${spent} of ${G.UNIT_KINDS.tank.hm})`);
  } else check(units('tank') === n0 + 1 && spent >= G.UNIT_KINDS.tank.hm * 0.8, `pressed: a tank is out (${n0} -> ${units('tank')}) and its price spent (${spent} HM of ${G.UNIT_KINDS.tank.hm}, less the income meanwhile)`);   // (the side earns meanwhile)
} else info(`the tank cannot go here (${canT.note}) - the press not tried`);
// (an aria-disabled card pressed does nothing but say why)
const poorKey = Object.keys(G.OFFERS).find((k) => dis(k) && !G.OFFERS[k].missile);
// (the press on a side that truly cannot pay, the world paused round it: the bar's aria-disabled lags the purse by its 250 ms
// refresh - with 3000 HM the ASSAULT card read disabled, lit between the read and the click, and the click BOUGHT it, b32 s7;
// and a frame stepped during the await moves the purse by income or the builder brain's spend, PS's s11 run - 12-19)
{
  const hmKeep = world.stock.left.hm, smKeep = world.stock.left.sm;
  world.stock.left.hm = 0; world.stock.left.sm = 0;
  await settle();
  const poor = Object.keys(G.OFFERS).find((k) => dis(k) && !G.OFFERS[k].missile && !G.canOffer(m, 'left', k).ok);
  pwApp.setPaused(true);
  const hm1 = G.purse(m, 'left').hm;
  if (poor) await press(card(poor));
  check(!!poor && G.purse(m, 'left').hm === hm1, `an aria-disabled card pressed (${poor || 'none poor'}) spends nothing (${hm1} -> ${G.purse(m, 'left').hm} HM)`);
  pwApp.setPaused(false);
  world.stock.left.hm = hmKeep; world.stock.left.sm = smKeep;
  await settle();
}

// 3. The PIN: pressed, the side saves for that offer - aria-pressed, SAVING in its text, the reserve shown and kept by the
//    builders (reserveOf >= its price); pressed again, released.
await press(pin('squad'));
const pS = G.offerPrice(m, 'left', 'squad');
check(m.sides.left.saveFor === 'squad', 'the SQUAD pin sets the side saving for it');
check(pin('squad').getAttribute('aria-pressed') === 'true' && pin('squad').textContent === 'SAVING', 'the pin is aria-pressed and reads SAVING');
check(G.reserveOf(m, 'left') >= pS.hm, `the builders' reserve covers its price (${Math.round(G.reserveOf(m, 'left'))} >= ${pS.hm} HM)`);
const out = bar.querySelector('[data-reserve]');
check(!!out && !out.hidden && /RESERVE/.test(out.textContent) && out.getAttribute('aria-live') === 'off', `the reserve shows, not announced (${out ? out.textContent : 'no output'})`);
await press(pin('squad'));
check(m.sides.left.saveFor === null && pin('squad').getAttribute('aria-pressed') === 'false' && pin('squad').textContent === 'PIN', 'pressed again: the pin is released');
// (a right click on a card is the pin's shortcut)
card('mech').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
await settle();
check(m.sides.left.saveFor === 'mech' && pin('mech').getAttribute('aria-pressed') === 'true', 'a right click on a card pins it (the shortcut)');
await press(pin('mech'));
check(m.sides.left.saveFor === null, 'and its pin releases it');

// 4. The MISSILE card: no launcher, no missile; a launcher set, the card lights at 600 HM + 150 SM; pressed, it ARMS the aim -
//    the canvas focused (tabindex), a reticle shown, the card aria-pressed; Escape stands down (focus back on the card);
//    armed again, the pointer carries the reticle, the arrows move it, Enter fires: the price taken, the cooldown a timer.
const launchers0 = [...(world.mountUnits || new Map()).values()].filter((u) => u && !u.dead && u.type === 'launcher' && u.side === 'left');
info(`launchers of the left at the start: ${launchers0.length}`);
if (!launchers0.length) check(dis('lrm') && /launcher/.test(why('lrm').textContent), `no launcher: the MISSILE card is aria-disabled with the reason ("${why('lrm').textContent}")`);
check(/600/.test(card('lrm').textContent) && /150/.test(card('lrm').textContent), `the MISSILE card prices 600 HM + 150 SM ("${card('lrm').textContent.trim()}")`);
let launcher = G.launcherOf(m, 'left');
let setNote = '';
if (!launcher) {
  // (as pw-artillery-mounts sets one: flat ground open to the sky near the front, in sight, the bases levelled for it)
  const MT = PW.mounts, front = G.frontOf(m, 'left', true), dir = m.sides.left.dir;
  world.stock.left.hm = 6000; world.stock.left.sm = 1000;
  const lo = Math.min(front - dir * PW.sc(1500), front + dir * PW.sc(450)), hi = Math.max(front - dir * PW.sc(1500), front + dir * PW.sc(450));
  const spot = MT.find(world, Math.round(lo), Math.round(hi), { kind: 'launcher', road: true, near: front });
  if (!spot) setNote = 'no flat ground found';
  else {
    const r = G.placeArtillery(m, 'left', 'launcher', spot.x0 + MT.KINDS.launcher.w / 2);
    setNote = r.ok ? 'set' : r.note;
    if (r.ok) { pwApp.stepWorld(30); launcher = G.launcherOf(m, 'left'); if (!launcher) setNote = 'set, but no launcher unit seated'; }
  }
}
check(!!launcher, `a launcher of the left stands (${launcher ? `at ${launcher.x}` : `none: ${setNote}`})`);
if (launcher) {
  world.stock.left.hm = 3000; world.stock.left.sm = 600;
  for (let s = 0; s < 6 && !G.canOffer(m, 'left', 'lrm').ok; s += 1) pwApp.stepWorld(60);
  await settle();
  const canL = G.canOffer(m, 'left', 'lrm');
  check(canL.ok && !dis('lrm'), `with a launcher and the price the MISSILE card lights (${canL.ok ? 'ready' : canL.note})`);
  if (canL.ok) {
    pwApp.focus(launcher.x, (world.groundTop[launcher.x] || 1600) - PW.sc(100), 3);
    await sleep(150);
    await press(card('lrm'));
    const ret = document.getElementById('gm-reticle');
    check(PW.gameUI.tool() === 'lrm', 'pressed: the missile is ARMED (the tool)');
    check(card('lrm').getAttribute('aria-pressed') === 'true' && /ARMED/.test(card('lrm').textContent), 'the card is aria-pressed and reads ARMED');
    check(canvas.getAttribute('tabindex') === '0' && !!canvas.getAttribute('aria-label') && document.activeElement === canvas, 'the canvas is focusable, named, and focused for the keyboard aim');
    check(!!ret && ret.style.display !== 'none', 'a reticle shows on the map');
    shots.push(await shot('offers-missile-armed'));
    // Escape stands down, the focus back on the card
    keyOn(canvas, 'Escape');
    await sleep(50);
    check(PW.gameUI.tool() === 'select' && card('lrm').getAttribute('aria-pressed') === 'false' && ret.style.display === 'none', 'Escape stands the aim down');
    check(document.activeElement === card('lrm'), 'and the focus returns to the MISSILE card');
    // armed again: the pointer carries the reticle; the arrows move it; Enter fires
    await press(card('lrm'));
    const dir = m.sides.left.dir, tx = Math.round(G.frontOf(m, 'left', true) - dir * PW.sc(150)), ty = (world.groundTop[tx] || 1600) - 2;
    ptr('pointermove', tx, ty, { buttons: 0 });
    await sleep(30);
    const r0 = ret.getBoundingClientRect(), want = pwApp.toClient(tx, ty);
    check(Math.abs(r0.left + r0.width / 2 - want.x) < 4 && Math.abs(r0.top + r0.height / 2 - want.y) < 4, `the pointer carries the reticle (${Math.round(r0.left + r0.width / 2)},${Math.round(r0.top + r0.height / 2)} ~ ${Math.round(want.x)},${Math.round(want.y)})`);
    keyOn(canvas, 'ArrowRight'); keyOn(canvas, 'ArrowRight');
    await sleep(30);
    const r1 = ret.getBoundingClientRect();
    check(r1.left > r0.left + 2, `the arrows move the reticle (${Math.round(r0.left)} -> ${Math.round(r1.left)} px)`);
    keyOn(canvas, 'ArrowLeft'); keyOn(canvas, 'ArrowLeft');
    const hm0 = G.purse(m, 'left').hm, sm0 = G.purse(m, 'left').sm, shots0 = (world.shots || []).length;
    keyOn(canvas, 'Enter');
    pwApp.stepWorld(2);
    await settle();
    const fired = hm0 - G.purse(m, 'left').hm >= 590 && sm0 - G.purse(m, 'left').sm >= 140;   // (less a few of income meanwhile)
    const cd = (m.sides.left.offers && m.sides.left.offers.cooldown.lrm) || 0;
    const last = PW.gameUI.lastOffer && PW.gameUI.lastOffer();
    info(`the missile buy answered: ${last ? JSON.stringify({ ok: last.ok, note: last.note, at: last.at }) : 'nothing recorded'}; announcer: "${sr.textContent}"`);
    check(fired, `Enter fires: 600 HM + 150 SM taken (${hm0 - G.purse(m, 'left').hm} HM, ${sm0 - G.purse(m, 'left').sm} SM; shots ${shots0} -> ${(world.shots || []).length})`);
    check(cd > m.clock && dis('lrm') && /\d+s/.test(card('lrm').textContent), `the cooldown runs (${Math.round(cd - m.clock)} s): the card aria-disabled with its timer`);
    const timer = card('lrm').querySelector('[data-state]');
    check(!!timer && timer.getAttribute('role') === 'timer' && timer.getAttribute('aria-live') === 'off', 'the countdown is a timer nobody reads out');
    check(PW.gameUI.tool() === 'select' && ret.style.display === 'none', 'fired, the aim stands down');
    shots.push(await shot('offers-missile-fired'));
  }
}
// 5. Standing down by Escape leaves the pins and cards in place: no rebuild under the keyboard.
const before = card('squad');
PW.gameUI.setTool('select');
check(card('squad') === before, 'a tool change keeps the cards in place (no bar rebuild)');
return { checks, shots };
