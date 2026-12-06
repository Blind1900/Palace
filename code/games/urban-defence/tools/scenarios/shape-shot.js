// World-shape profile shot (run via check-beta-game with --page=pixel-world.html
// --params=det=1&seed=7&shape=a|b|c): one zoomed-out look at the whole land line.
const { world } = pwApp;
const checks = [];
const shots = [];
pwApp.setPaused(true);
// The whole map in view: the widest zoom the app offers, centred on the middle of the land.
const midX = world.width / 2;
let midY = 0;
for (let x = 0; x < world.width; x += 64) midY += world.groundTop[x];
midY /= Math.ceil(world.width / 64);
const name = `world-shape-${new URL(window.location.href).searchParams.get('shape') || 'before'}`;
pwApp.focus(midX, Math.round(midY), 0);
for (let t = 0; t < 10; t += 1) await sleep(100);
// The land line drawn over the view, the way the user sketched theirs: the real groundTop data,
// full width, height true to the rows (the far-zoom render compresses relief, the line does not).
{
  const ov = document.createElement('canvas');
  ov.width = innerWidth; ov.height = innerHeight;
  ov.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:9999';
  document.body.appendChild(ov);
  const g = ov.getContext('2d');
  const lo = Math.min(...world.groundTop), hi = Math.max(...world.groundTop);
  const yAt = (r) => 180 + (r - lo) / Math.max(1, hi - lo) * 500;
  g.strokeStyle = '#39ff5a'; g.lineWidth = 3; g.beginPath();
  for (let x = 0; x < world.width; x += 16) {
    const px = 40 + x / world.width * (ov.width - 80);
    if (x === 0) g.moveTo(px, yAt(world.groundTop[x])); else g.lineTo(px, yAt(world.groundTop[x]));
  }
  g.stroke();
  g.fillStyle = '#39ff5a'; g.font = '16px monospace';
  g.fillText(`${name}  land line, true rows: high ${lo}, low ${hi}, relief ${hi - lo} rows`, 40, 160);
  for (let t = 0; t < 4; t += 1) await sleep(100);
  shots.push(await shot(`${name}-profile`));
  ov.remove();
}
// A quarter-map look from the left end, to show the end's rise against the middle.
pwApp.focus(world.width * 0.14, world.groundTop[Math.round(world.width * 0.14)] - 100, 1);
for (let t = 0; t < 8; t += 1) await sleep(100);
shots.push(await shot(`${name}-end`));
// The rim itself: the outer edge, where the steep band stands.
pwApp.focus(world.width * 0.035, world.groundTop[Math.round(world.width * 0.035)] - 60, 1);
for (let t = 0; t < 8; t += 1) await sleep(100);
shots.push(await shot(`${name}-rim`));
checks.push(`PASS shape shot taken (ends ${world.groundTop[64]} / centre ${world.groundTop[Math.round(midX)]} / rows)`);
return { checks, shots: shots.length };
