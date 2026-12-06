const { world } = pwApp;
const checks = [];
const L = world.layout || {};
checks.push(`INFO W=${world.width} H=${world.height} baseY=${L.baseY}`);
const v = L.valley;
checks.push(`INFO valley(0)=${v ? Math.round(v(0)) : '-'} valley(64)=${v ? Math.round(v(64)) : '-'} valley(mid)=${v ? Math.round(v(world.width / 2)) : '-'}`);
for (const x of [0, 32, 64, 128, 256, 512, 800, 1075, 1500, 2000, 3000, 7168]) checks.push(`INFO gt[${x}]=${world.groundTop[Math.min(x, world.width - 1)]}`);
checks.push(`INFO sites=${JSON.stringify((L.sites || []).map((s) => [s.kind, s.x0, s.x1, s.level]))}`);
let peak=1e9,px=0;for(let x=Math.round(world.width*0.38);x<world.width*0.62;x+=1)if(world.groundTop[x]<peak){peak=world.groundTop[x];px=x;}
let rim=1e9;for(let x=0;x<300;x+=1)rim=Math.min(rim,world.groundTop[x]);
checks.push(`INFO peak=${peak}@${px} rim=${rim}`);
const cm=(L.mountains||[]).find(m=>m.centre);checks.push(`INFO centreM=${cm?JSON.stringify({x:Math.round(cm.x),half:Math.round(cm.half),height:Math.round(cm.height),peaks:cm.peaks.length}):'none'}`);
checks.push(`INFO massifs=${(L.mountains||[]).filter(m=>!m.centre).length}+centre lakes=${(L.lakes||[]).filter(l=>!l.pond&&!l.river).length}`);
if (cm) checks.push(`INFO apex gt[cm.x=${Math.round(cm.x)}]=${world.groundTop[Math.round(cm.x)]}`);
if (cm && world.surface0) checks.push(`INFO surface0[cm.x]=${Math.round(world.surface0[Math.round(cm.x)])} vs gt=${world.groundTop[Math.round(cm.x)]}`);
checks.push(`INFO lakes=${JSON.stringify((L.lakes||[]).filter(l=>!l.pond&&!l.river).map(l=>({x:Math.round(l.x),pits:(l.sinkholes||[]).length})))}`);
checks.push('PASS probe');
return { checks };
