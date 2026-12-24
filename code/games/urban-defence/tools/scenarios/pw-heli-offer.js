// HELICOPTERS H3 - THE OFFER (the user's 12-22 answers: 180 HM + 30 ENERGY, built in a base's bay in 25 s, beside the base till H5's
// pads; the person's only, the computer buys none till H5; PS, with pw-game's part for WGM's review; run with mode=game&start=watch&det=1):
// bought, its HM taken at the order, it comes out beside the base when the bay has built it, set down on the ground there; the
// computer, rich, buys 2 at most (H5 - it bought none before the user's yes of 12-24).
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
const shots = [];
const { world } = pwApp;
const m = pwApp.match(), G = PW.game, H = PW.helis;
const step = (s) => pwApp.stepWorld(Math.round(s * 60));
if (!G || !H || !G.OFFERS || !G.OFFERS.heli) { check(false, `the HELICOPTER offer (${!!(G && G.OFFERS && G.OFFERS.heli)})`); return { checks }; }
step(150);
// (rich enough, both sides - the computer's too, to show it buys none)
for (const s of ['left', 'right']) { world.stock[s].hm += 4000; world.stock[s].sm += 1000; world.stock[s].energy = (world.stock[s].energy || 0) + 500; }
// (the left the person's - the computer's brain off its bays - its bases at the level a helicopter is built from, their bays empty)
G.takeOver(m, 'left');
for (const b of G.bases(m, 'left')) { b.level = Math.max(b.level || 1, 3); const bay = G.bayOf && G.bayOf(b); if (bay) { bay.queue.length = 0; bay.building = null; } }
const n0 = (world.helis || []).length, hm0 = world.stock.left.hm;
// (room in its army for it: a man or two of its stood down while the population is its cap - s3 at 2.5 min)
for (let k = 0; k < 8 && /population/.test(G.canOffer(m, 'left', 'heli').note || ''); k += 1) { const u = (world.troops || []).find((q) => !q.dead && q.side === 'left'); if (!u) break; u.dead = true; u.hp = 0; }
const can = G.canOffer(m, 'left', 'heli');
info(`can: ${JSON.stringify(can).slice(0, 160)}`);
const r = G.buyOffer(m, 'left', 'heli');
const hm1 = world.stock.left.hm;
let made = null, at = null;
for (let t = 0; t < 60 && !made; t += 1) { step(1); made = (world.helis || []).find((h) => h.side === 'left' && !h.dead); if (made) at = t + 1; }
check(r.ok && hm0 - hm1 >= 180 && !!made, `bought (${r.ok ? r.note || 'ok' : r.note}), its 180 HM taken at the order (${Math.round(hm0)} -> ${Math.round(hm1)}), it comes out ${made ? `${at} s on, at ${Math.round(made.x)},${Math.round(made.y)}` : 'never'}`);
if (made) {
  step(20);
  const base = (world.buildings || []).find((b) => b && b.id === (made.game && made.game.base));
  const off = base && base.body ? Math.min(Math.abs(made.x - base.body.left), Math.abs(made.x - base.body.right), made.x > base.body.left && made.x < base.body.right ? 0 : Infinity) : -1;
  check(made.onGround && !made.dead && off >= 0 && off < PW.sc(800), `beside its base (#${base && base.id}, ${Math.round(off)} cells off its side) on the ground there (${made.onGround}), its game record ${made.game && made.game.kind}`);
  pwApp.focus(made.x, made.y - 30, 6); for (let t = 0; t < 8; t += 1) await sleep(100); shots.push(await shot('heli-bought'));
}
step(180);
const theirs = (world.helis || []).filter((h) => h.side === 'right').length;
// (H5, the user's yes 12-24: the computer buys its own now - HELI_MAX (2) at most, alive and in its bays)
check(theirs <= 2, `the computer, rich, buys its own - 2 at most (${theirs} of its own after 3 min)`);
return { checks, shots };
