const { world, layout } = pwApp;
const checks = [];
pwApp.setPaused(true);
for (const l of (layout.lakes || [])) checks.push('INFO lake x ' + Math.round(l.x) + (l.pond ? ' POND' : l.river ? ' river' : '') + ' pumpOwner ' + (l.pumpOwner ?? '-') + ' left/right ' + l.left + '/' + l.right);
for (const b of (world.buildings || []).filter((q) => q && q.type === 'farm')) checks.push('INFO farm #' + b.id + ' ' + (b.side || b.faction) + '@' + Math.round((b.body.left + b.body.right) / 2) + ' pump ' + (b.pump ? 'YES span ' + JSON.stringify(b.pump.span) : 'no'));
const P = world.pipes;
for (const s of ['left', 'right', 'neutral']) { const ln = P && P.lineFor ? P.lineFor(s) : null; checks.push('INFO line ' + s + ': ' + (ln ? 'x ' + ln.x0 + '..' + (ln.x0 + ln.ys.length - 1) + ' risers [' + ln.risers.map((r) => r.kind + '@' + r.x).join(', ') + ']' : 'none')); }
checks.push('PASS');
return { checks, shots: [] };
