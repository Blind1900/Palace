// N6 - the match on the game page (pixel-world.html?mode=game). Two runs in the suite list:
//   pw-game       start=versus&side=left: the person against the computer, from a shared link;
//   pw-game-menu  no start: the menu - COMPUTER vs COMPUTER picked and started by real clicks -
//                 then the person takes a chair and hands it back.
// What it guards: the match runs with its HUD and game bar (the sandbox tools put away), both sides
// start with their purse, the person's seed goes in by real clicks only where the side can see,
// and the computer grows its side by the same rule.
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const shots = [];
// (the rescale, PW.SCALE: lengths in cells over k; k = 1 as before)
const K = (PW.SCALE && PW.SCALE.k) || 1;
const sci = (n) => (K === 1 ? n : Math.sign(n) * Math.max(1, Math.round(Math.abs(n) / K)));
const centre = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const press = async (selector) => {
  const el = document.querySelector(selector);
  if (!el) return false;
  const p = centre(el);
  await click(p.x, p.y);
  await sleep(60);
  return true;
};

// ---- The menu run: pick COMPUTER vs COMPUTER and start it -------------------------------------------
const viaMenu = !window.pwApp;
if (viaMenu) {
  check(!!document.getElementById('gm-menu'), 'the game page opens on the match menu');
  // (N118: the start screen's START first, then the mode menu)
  await press('#gm-menu [data-act="enter"]');
  // (the accessibility pass, 12-19: the options are radios in labelled groups - the picked one the group's Tab stop, aria-checked
  // telling its state - and the arrows move the pick within a group)
  const groups = [...document.querySelectorAll('#gm-menu [role="radiogroup"]')];
  check(groups.length >= 4 && groups.every((g) => g.getAttribute('aria-labelledby') && document.getElementById(g.getAttribute('aria-labelledby'))), `the menu's options are ${groups.length} labelled radiogroups`);
  const modeOn = document.querySelector('#gm-menu [data-mode].on');
  check(!!modeOn && modeOn.getAttribute('aria-checked') === 'true' && modeOn.getAttribute('tabindex') === '0' && [...document.querySelectorAll('#gm-menu [data-mode]:not(.on)')].every((r) => r.getAttribute('aria-checked') === 'false' && r.getAttribute('tabindex') === '-1'), `the picked mode (${modeOn && modeOn.dataset.mode}) is aria-checked and its group's one Tab stop`);
  if (modeOn) { modeOn.focus(); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', code: 'ArrowDown', bubbles: true, cancelable: true })); await sleep(40); }
  const modeNow = document.querySelector('#gm-menu [data-mode].on');
  check(!!modeNow && modeNow !== modeOn && document.activeElement === modeNow && modeNow.getAttribute('aria-checked') === 'true', `ArrowDown moves the pick to the next mode (${modeNow && modeNow.dataset.mode}) and the focus with it`);
  await press('#gm-menu [data-mode="watch"]');
  await press('#gm-menu [data-act="start"]');
  for (let t = 0; t < 600 && !(window.pwApp && window.pwApp.ready); t += 1) await sleep(100);
  check(!!(window.pwApp && window.pwApp.ready), 'START makes the world behind the loading screen and the match begins');
  if (!window.pwApp) return { checks };
}

const { world } = pwApp;
const m = pwApp.match();
const G = PW.game;
check(!!m, 'a match is running');
check(!!document.getElementById('gm-top') && !!document.getElementById('gm-bar'), 'the HUD and the game bar are up');
check(document.getElementById('world-tools').style.display === 'none' && !document.getElementById('gm-menu'),
  'the sandbox tools and the menu are put away');
check(G.purse(m, 'left').hm >= 500 && G.purse(m, 'right').hm >= 500 && G.purse(m, 'left').sm >= 300,
  `both sides start with their purse (HM ${Math.round(G.purse(m, 'left').hm)} / ${Math.round(G.purse(m, 'right').hm)})`);

if (m.mode === 'versus') {
  check(m.human === 'left' && m.sides.left.controller === 'human' && m.sides.right.controller === 'ai' && !!m.sides.right.ai,
    'the person plays left, the computer right');
  // A seed beyond the side's sight is refused, by a real click with the tool in hand.
  const cities = () => world.capitalGrowth.cities.length;
  const before = cities();
  await press('#gm-bar [data-tool="seed:farm"]');
  check(PW.gameUI.tool() === 'seed:farm', 'SEED FARM is in hand');
  const far = m.sides.right.home - sci(400);
  pwApp.focus(far, world.groundTop[far] - sci(60), 3);
  await sleep(150);
  const fp = pwApp.toClient(far, world.groundTop[far] - sci(4));
  await click(fp.x, fp.y);
  await sleep(60);
  check(cities() === before && !PW.vision.sees(world, 'left', far), 'a seed beyond the side\'s vision is refused');
  // ...and one cast past the front, where it can see, is planted.
  const front = G.frontOf(m, 'left');
  let planted = 0, at = 0;
  for (let k = 0; k < 14 && !planted; k += 1) {
    const x = front + sci(180) + k * sci(70);
    if (!PW.vision.sees(world, 'left', x)) continue;
    if (PW.gameUI.tool() !== 'seed:farm') await press('#gm-bar [data-tool="seed:farm"]');
    pwApp.focus(x, world.groundTop[x] - sci(60), 3);
    await sleep(120);
    const p = pwApp.toClient(x, world.groundTop[x] - sci(4));
    await click(p.x, p.y);
    await sleep(60);
    if (cities() > before) { planted = 1; at = x; }
  }
  const city = world.capitalGrowth.cities[world.capitalGrowth.cities.length - 1];
  check(planted === 1 && city.faction === 'left' && city.kind === 'farm' && city.style === m.sides.left.style,
    `the person's farm seed is planted by real clicks in their vision, in their style (at ${at})`);
  pwApp.stepWorld(60 * 4);
  shots.push(await shot('pw-game-versus'));
  // Deploy by real clicks on the game bar; select the squad with a Shift+drag box; send it with a
  // right click. (The box and the right click go in as pointer events on the canvas - the harness's
  // real mouse has no Shift or right button - through the same handlers a mouse would reach.)
  const troops0 = G.unitsOf(m, 'left').filter((u) => u.kind === 'trooper').length;
  // (N126, the user's: the kinds are options - TROOPER picked - and the one DEPLOY button sends them)
  await press('#gm-bar [data-deploy="trooper"]');
  const picked = document.querySelector('#gm-bar [data-deploy="trooper"]').classList.contains('on');
  const goBtn = document.querySelector('#gm-bar [data-deploy-go]');
  check(picked && !!goBtn && goBtn.classList.contains('lit') && G.unitsOf(m, 'left').filter((u) => u.kind === 'trooper').length === troops0,
    `TROOPER is an option - picked, nothing deployed yet - and the DEPLOY button lights for it (${goBtn ? goBtn.className : 'no button'})`);
  for (let k = 0; k < 3; k += 1) await press('#gm-bar [data-deploy-go]');
  const squad = G.unitsOf(m, 'left').filter((u) => u.kind === 'trooper');
  check(squad.length - troops0 === 3, `three real clicks on DEPLOY deploy three troopers (${squad.length - troops0})`);
  const lead = squad[squad.length - 1];
  pwApp.focus(lead.x, lead.y - sci(30), 4);
  await sleep(200);
  const canvas = document.getElementById('world-canvas');
  const fire = (type, wx, wy, opts = {}) => {
    const p = pwApp.toClient(wx, wy);
    canvas.dispatchEvent(new PointerEvent(type, { bubbles: true, clientX: p.x, clientY: p.y, pointerId: 1, ...opts }));
  };
  const xs = squad.slice(-3).map((u) => u.x);
  fire('pointerdown', Math.min(...xs) - sci(30), lead.y - sci(40), { button: 0, buttons: 1, shiftKey: true });
  fire('pointermove', Math.max(...xs) + sci(30), lead.y + sci(6), { button: 0, buttons: 1, shiftKey: true });
  fire('pointerup', Math.max(...xs) + sci(30), lead.y + sci(6), { button: 0, buttons: 0, shiftKey: true });
  const sel = PW.gameUI.command().sel;
  check(sel.length >= 3 && squad.slice(-3).every((u) => sel.includes(u)), `a Shift+drag box selects the squad (${sel.length})`);
  const goal = Math.round(lead.x + sci(160) * m.sides.left.dir);
  fire('pointerdown', goal, world.groundTop[goal] - sci(4), { button: 2, buttons: 2 });
  fire('pointerup', goal, world.groundTop[goal] - sci(4), { button: 2, buttons: 0 });
  // (40 not over k: the men's spots are spread by pw-game.js's SPREAD, 14 cells, not rescaled yet)
  check(squad.slice(-3).every((u) => u.game.order.type === 'move' && Math.abs(u.game.order.x - goal) < 40),
    `a right click sends the squad there (${squad.slice(-3).map((u) => u.game.order.type).join(', ')})`);
  pwApp.stepWorld(60 * 8);
  check(squad.slice(-3).some((u) => Math.abs(u.x - goal) < Math.abs(xs[0] - goal) - sci(20)), 'and it goes');
  await press('#gm-bar [data-tool="select"]');
  document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
  window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', bubbles: true }));
  check(PW.gameUI.command().sel.length === 0, 'Esc lets the selection go');
  shots.push(await shot('pw-game-squad'));
  // The computer grows its side too, by the same rule.
  pwApp.stepWorld(60 * 150);
  const ai = m.sides.right.ai.brain;
  const theirs = world.capitalGrowth.cities.filter((c) => c.faction === 'right' && c.id > 5);
  check(ai.seeds >= 1 && theirs.length >= 1, `the computer plants its own seeds (${ai.seeds} planted, last: ${ai.last})`);
  check(theirs.every((c) => PW.vision.sees(world, 'right', c.x)), 'and only where its side can see');
  check(m.clock > 150, `the match clock runs (${m.clock.toFixed(0)} s)`);
} else {
  check(m.mode === 'watch' && !m.human && m.sides.left.ai && m.sides.right.ai, 'COMPUTER vs COMPUTER: the computer plays both sides');
  pwApp.stepWorld(60 * 30);
  await sleep(300);
  // Take the left chair, then hand it back - real clicks on the top bar.
  await press('#gm-top [data-act="play"][data-side="left"]');
  check(m.human === 'left' && m.sides.left.controller === 'human' && !m.sides.left.ai && m.sides.right.controller === 'ai',
    'PLAY LEFT: the person takes the left side; the computer keeps the right');
  await sleep(300);
  check(!document.querySelector('#gm-bar [data-tool="seed:capital"]').disabled, 'the seed tools are open to the person now');
  shots.push(await shot('pw-game-took-left'));
  await press('#gm-top [data-act="handback"]');
  check(!m.human && m.sides.left.controller === 'ai' && !!m.sides.left.ai, 'HAND BACK: the computer plays the left side again');
  pwApp.stepWorld(60 * 120);
  const seeds = m.sides.left.ai.brain.seeds + m.sides.right.ai.brain.seeds;
  check(seeds >= 1, `both computer players keep growing (${seeds} seeds)`);
}
return { checks, shots: shots.length, log: m.log.slice(-8).map((l) => l.text) };
