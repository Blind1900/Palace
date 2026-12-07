// WGM: the geometry-batch combined shots round for the user (run via check-beta-game,
// --page=pixel-world.html --params=seed=N). Five looks: the world profile with the real land
// line drawn over it, a rim close-up (the sandwich wall), a compact town, a lake-and-pit
// cross-section, and a spire tower's crown. Step-H world (head 5f3de31).
const { world, layout } = pwApp;
const checks = [];
const shots = [];
pwApp.setPaused(true);
const sci = PW.sci || ((n) => n);
const view = async (name, x, y, z) => { pwApp.focus(Math.round(x), Math.round(y), z); for (let t = 0; t < 10; t += 1) await sleep(100); shots.push(await shot(name)); checks.push(`INFO shot ${name} at ${Math.round(x)},${Math.round(y)} z${z}`); };

// 1. World profile with the land line overlaid (as shape-shot draws it).
const midX = world.width / 2;
let midY = 0; for (let x = 0; x < world.width; x += 64) midY += world.groundTop[x]; midY /= Math.ceil(world.width / 64);
pwApp.focus(Math.round(midX), Math.round(midY), 0);
for (let t = 0; t < 10; t += 1) await sleep(100);
{
  const ov = document.createElement('canvas');
  ov.width = innerWidth; ov.height = innerHeight;
  ov.style.cssText = 'position:fixed;left:0;top:0;pointer-events:none;z-index:9999';
  document.body.appendChild(ov);
  const g = ov.getContext('2d');
  const lo = Math.min(...world.groundTop), hi = Math.max(...world.groundTop);
  const yAt = (r) => 150 + (r - lo) / Math.max(1, hi - lo) * 520;
  g.strokeStyle = '#39ff5a'; g.lineWidth = 2; g.beginPath();
  for (let x = 0; x < world.width; x += 12) { const px = 40 + x / world.width * (ov.width - 80); if (x === 0) g.moveTo(px, yAt(world.groundTop[x])); else g.lineTo(px, yAt(world.groundTop[x])); }
  g.stroke();
  shots.push(await shot('batch-1-profile'));
  ov.remove();
}
checks.push('INFO profile done; W ' + world.width + ' mountains ' + (layout.mountains || []).length);

// 2. Rim close-up: the sandwich wall near the left edge.
const rimX = Math.round(world.width * 0.035);
await view('batch-2-rim', rimX, world.groundTop[rimX] - sci(80), 1);

// 3. A compact town: the first base settlement's street middle.
const base = (world.settlements || []).find((s) => s.side === 'left') || world.settlements[0];
const townX = Math.round((base.streetLeft + base.streetRight) / 2);
await view('batch-3-town', townX, world.groundTop[townX] - sci(70), 3);

// 4. Lake-and-pit cross-section: a lake with sinkholes.
const pitLake = (layout.lakes || []).find((l) => (l.sinkholes || []).length) || (layout.lakes || []).find((l) => !l.pond && l.left !== undefined) || (layout.lakes || [])[0];
if (pitLake) {
  const lx = Math.round(pitLake.x), ly = pitLake.level || world.groundTop[lx];
  await view('batch-4-lake-pit', lx, ly + sci(20), 4);
} else checks.push('INFO no lake for cross-section');

// 5. A spire or needle tower's crown (the tallest population building of that variant).
const spire = (world.buildings || []).filter((b) => b && b.type === 'population' && b.canvas && b.canvas.meta
  && ['spire', 'needle', 'crown'].includes(b.canvas.meta.variant)).sort((a, b) => (a.body.top) - (b.body.top))[0]
  || (world.buildings || []).filter((b) => b && b.type === 'population').sort((a, b) => a.body.top - b.body.top)[0];
if (spire) {
  const sx = Math.round((spire.body.left + spire.body.right) / 2);
  await view('batch-5-spire', sx, spire.body.top + sci(60), 4);
  checks.push('INFO spire #' + spire.id + ' ' + (spire.canvas.meta.variant) + ' top ' + spire.body.top + ' ground ' + spire.ground);
} else checks.push('INFO no spire building');

checks.push('PASS ' + shots.length + ' shots');
return { checks, shots: shots.length };
