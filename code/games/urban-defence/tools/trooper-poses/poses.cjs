// PS: the trooper's new poses (poses.txt: drawn over the user's standing and crouched frames) -
// checks each against the user's silhouette (its height kept: 25 rows standing, the crouch's 9), prints
// them side by side, and with --write=path writes the asset file (run-length frames, as the
// reference's: [x, y, n, colour]).
// Usage: node poses.cjs <poses.txt> [--write=out.js]
const fs = require('fs');
const [txtPath, ...rest] = process.argv.slice(2);
const args = Object.fromEntries(rest.map((a) => a.replace(/^--/, '').split('=')));
const W = 32, H = 32;
const at = (g, x, y) => x >= 0 && y >= 0 && x < W && y < H && g[y * W + x] === 1;
// (its upper body rocked back a cell by the recoil: standing rows 6-17, crouched 22-27)
function recoil(g, crouched) {
  const out = new Uint8Array(g), [y0, y1] = crouched ? [22, 27] : [6, 17];
  for (let y = y0; y <= y1; y += 1) { for (let x = 0; x < W; x += 1) out[y * W + x] = 0; for (let x = 0; x < W - 1; x += 1) if (at(g, x, y)) out[y * W + x + 1] = 1; }
  return out;
}
const clips = {};
let clip = null, frame = null;
for (const raw of fs.readFileSync(txtPath, 'utf8').split(/\r?\n/)) {
  const line = raw.trimEnd();
  if (!line || line.startsWith('#')) continue;
  if (line.startsWith('@clip ')) { clip = clips[line.slice(6).trim()] = []; continue; }
  if (line.startsWith('@frame')) {
    const opts = Object.fromEntries(line.slice(6).trim().split(/\s+/).filter(Boolean).map((o) => o.split('=')));
    frame = { g: new Uint8Array(W * H), muzzle: opts.muzzle ? opts.muzzle.split(',').map(Number) : null, recoil: opts.recoil !== undefined ? +opts.recoil : null };
    clip.push(frame);
    continue;
  }
  const m = /^(\d\d) ([.#]+)$/.exec(line);
  if (!m) throw new Error(`bad line: ${line}`);
  const y = +m[1];
  [...m[2]].forEach((c, x) => { if (c === '#') frame.g[y * W + x] = 1; });
}
for (const [name, list] of Object.entries(clips)) for (const f of list) if (f.recoil !== null) f.g = recoil(list[f.recoil].g, name.startsWith('crouch'));
// (each frame's rows: standing ones end on row 30 and are no taller than 25 rows; crouched ones 9)
let bad = 0;
for (const [name, list] of Object.entries(clips)) list.forEach((f, i) => {
  let y0 = H, y1 = -1;
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (at(f.g, x, y)) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const tall = y1 - y0 + 1, most = name.startsWith('crouch') ? 9 : 25;
  if (y1 !== 30 || tall > most) { bad += 1; console.log(`!! ${name} ${i}: rows ${y0}-${y1} (${tall} tall, at most ${most})`); }
});
for (const [name, list] of Object.entries(clips)) {
  const top = name.startsWith('crouch') ? 20 : 4;
  console.log(`== ${name} (${list.length})`);
  for (let y = top; y < 31; y += 1) console.log(String(y).padStart(2) + ' ' + list.map((f) => Array.from({ length: 26 }, (_, x) => (f.muzzle && f.muzzle[0] === x && f.muzzle[1] === y ? '*' : at(f.g, x, y) ? '#' : '.')).join('')).join('  '));
}
console.log(bad ? `${bad} frames out of the silhouette's bounds` : 'all frames within the silhouette\'s bounds');
if (args.write) {
  const runs = (g) => { const r = []; for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (at(g, x, y) && !at(g, x - 1, y)) { let n = 0; while (at(g, x + n, y)) n += 1; r.push([x, y, n, -16777216]); } return r; };
  const out = {};
  for (const [name, list] of Object.entries(clips)) out[name] = { width: W, height: H, frames: list.map((f) => ({ durationMs: 80, runs: runs(f.g), ...(f.muzzle ? { muzzle: f.muzzle } : {}) })) };
  const head = '// The trooper\'s poses beyond the user\'s GIFs - idle breathing, firing (level, up, down, and the\n// recoil), reloading, climbing, throwing - drawn by PS over the user\'s own standing and crouched frames\n// (the same silhouette and size; see pw-unit-art). Frames as the reference\'s: [x, y, n, colour] runs;\n// a firing frame\'s muzzle cell for its flash.\n';
  fs.writeFileSync(args.write, `${head}const PIXEL_UNIT_POSES = ${JSON.stringify({ version: 1, id: 'trooper-poses', nativeFacing: -1, clips: out })};\n`);
  console.log(`wrote ${args.write}`);
}
