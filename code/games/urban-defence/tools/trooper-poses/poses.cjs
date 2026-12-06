// PS: the trooper's poses (poses.txt: drawn over the user's standing frame, and from the GIF references
// for the kneel, the crouched walk and prone) - checks each against its height, prints them side by
// side, and with --write=path writes the asset file (run-length frames, as the reference's: [x, y, n,
// colour]).
// A frame drawn in '#' is a silhouette, coloured by pw-unit-art as the user's GIF frames are; one drawn
// in region letters is coloured by its regions: H helmet, F face, J jacket, V vest (the plate carrier),
// T trousers, B boots, R rifle, M magazine, K belt - its runs' colour field the region's number.
// Usage: node poses.cjs <poses.txt> [--write=out.js]
const fs = require('fs');
const [txtPath, ...rest] = process.argv.slice(2);
const args = Object.fromEntries(rest.map((a) => a.replace(/^--/, '').split('=')));
const W = 32, H = 32;
const REGION = { '#': 0, H: 1, F: 2, J: 3, V: 4, T: 5, B: 6, R: 7, M: 8, K: 9 };
const LETTER = Object.fromEntries(Object.entries(REGION).map(([k, v]) => [v, k]));
const at = (g, x, y) => x >= 0 && y >= 0 && x < W && y < H && g[y * W + x] > 0;
// (the recoil: its upper body rocked back a cell - the rows over its belt, or, lying, the columns
// before it; a silhouette frame's: rows 6-17 standing, 22-27 crouched, as they were drawn)
function recoil(f, crouched) {
  const g = f.g, out = new Int8Array(g);
  let ky = -1, kx = W;
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (g[y * W + x] === REGION.K + 1) { if (ky < 0) ky = y; kx = Math.min(kx, x); }
  let y0 = 0, y1 = H - 1, x1 = W - 2;
  if (!f.regions) [y0, y1] = crouched ? [22, 27] : [6, 17];
  else if (f.lying) x1 = kx - 2;   // (its belt where it was: the column before it given up)
  else y1 = ky - 1;
  for (let y = y0; y <= y1; y += 1) {
    for (let x = 0; x <= x1 + 1; x += 1) out[y * W + x] = 0;
    for (let x = x1; x >= 0; x -= 1) if (g[y * W + x] > 0) out[y * W + x + 1] = g[y * W + x];
  }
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
    // (g: each cell's region + 1, 0 for none)
    // (from=clip:N or from=N: that frame, its rows here laid over it - x clearing a cell)
    frame = { g: new Int8Array(W * H).fill(-1), muzzle: opts.muzzle ? opts.muzzle.split(',').map(Number) : null, recoil: opts.recoil !== undefined ? +opts.recoil : null,
      from: opts.from !== undefined ? (opts.from.includes(':') ? opts.from.split(':') : [null, opts.from]) : null, clip: null, lying: 'lying' in opts, regions: false };
    clip.push(frame);
    continue;
  }
  const m = /^(\d\d) ([.#HFJVTBRMKx]+)$/.exec(line);
  if (!m) throw new Error(`bad line: ${line}`);
  const y = +m[1];
  [...m[2]].forEach((c, x) => { if (c === 'x') frame.g[y * W + x] = 0; else if (c !== '.') { frame.g[y * W + x] = REGION[c] + 1; if (c !== '#') frame.regions = true; } });
}
// (each frame made: its source's cells - another frame, or that frame's recoil - and its own over them)
for (const [name, list] of Object.entries(clips)) list.forEach((f) => { f.clip = name; });
const made = new Set();
function make(f) {
  if (made.has(f)) return f;
  made.add(f);
  let base = null;
  if (f.from) {
    const s = clips[f.from[0] || f.clip] && clips[f.from[0] || f.clip][+f.from[1]];
    if (!s) throw new Error(`${f.clip}: no frame ${f.from.join(':')}`);
    make(s); base = new Int8Array(s.g); f.regions = f.regions || s.regions; f.lying = f.lying || s.lying;
  } else if (f.recoil !== null) {
    const s = clips[f.clip][f.recoil];
    make(s); f.regions = s.regions; f.lying = f.lying || s.lying; base = recoil(s, f.clip.startsWith('crouch'));
  }
  const g = base || new Int8Array(W * H);
  for (let i = 0; i < W * H; i += 1) if (f.g[i] >= 0) g[i] = f.g[i];
  f.g = g;
  return f;
}
for (const [name, list] of Object.entries(clips)) for (const f of list) {
  make(f);
  for (let i = 0; i < W * H; i += 1) if (f.regions && f.g[i] === 1) throw new Error(`${name}: '#' in a frame drawn in regions`);
}
// (each frame's rows: all end on row 30; no taller than the standing GIF's 25 rows, a kneel or a
// crouch no taller than its 17 (the crouched body's height in the game), lying no taller than 8)
const MOST = (name) => (/^prone/.test(name) ? (name === 'proneDown' ? 12 : 8) : name !== 'crouch' && /^(crouch|kneel)/.test(name) ? 12 : 25);
let bad = 0;
const rowsOf = (g) => { let y0 = H, y1 = -1; for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (at(g, x, y)) { y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return [y0, y1]; };
for (const [name, list] of Object.entries(clips)) list.forEach((f, i) => {
  const [y0, y1] = rowsOf(f.g), tall = y1 - y0 + 1;
  if (y1 !== 30 || tall > MOST(name)) { bad += 1; console.log(`!! ${name} ${i}: rows ${y0}-${y1} (${tall} tall, at most ${MOST(name)})`); }
});
const only = args.only ? new Set(args.only.split(',')) : null;
for (const [name, list] of Object.entries(clips)) {
  if (only && !only.has(name)) continue;
  const top = Math.min(...list.map((f) => rowsOf(f.g)[0]));
  console.log(`== ${name} (${list.length}) ${list.map((f) => rowsOf(f.g)[1] - rowsOf(f.g)[0] + 1).join('/')} rows`);
  for (let y = top; y < 31; y += 1) console.log(String(y).padStart(2) + ' ' + list.map((f) => Array.from({ length: 30 }, (_, x) => (f.muzzle && f.muzzle[0] === x && f.muzzle[1] === y ? '*' : f.g[y * W + x] ? LETTER[f.g[y * W + x] - 1] : '.')).join('')).join('  '));
}
console.log(bad ? `${bad} frames out of bounds` : 'all frames within their bounds');
if (bad) process.exitCode = 1;
if (args.write) {
  const runs = (f) => {
    const r = [];
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      const v = f.g[y * W + x];
      if (!v || (x > 0 && f.g[y * W + x - 1] === v)) continue;
      let n = 0; while (x + n < W && f.g[y * W + x + n] === v) n += 1;
      r.push([x, y, n, f.regions ? v - 1 : -16777216]);
    }
    return r;
  };
  const out = {};
  for (const [name, list] of Object.entries(clips)) out[name] = { width: W, height: H, frames: list.map((f) => ({ durationMs: 80, runs: runs(f), ...(f.regions ? { regions: 1 } : {}), ...(f.lying ? { lying: 1 } : {}), ...(f.muzzle ? { muzzle: f.muzzle } : {}) })) };
  const head = '// The trooper\'s poses beyond the user\'s GIFs - drawn by PS (tools/trooper-poses: the drawings, and the\n// script that writes this file): over the user\'s own standing frame (idle, firing, reloading, climbing,\n// throwing), and from the user\'s GIF references the kneel, the crouched walk and prone - these in place\n// of the GIF\'s crouch and crouched walk (the user\'s, 2026-12-06). Frames as the reference\'s: [x, y, n,\n// colour] runs - in a frame with regions, the colour field its region (see pw-unit-art); a firing\n// frame\'s muzzle cell for its flash.\n';
  fs.writeFileSync(args.write, `${head}const PIXEL_UNIT_POSES = ${JSON.stringify({ version: 2, id: 'trooper-poses', nativeFacing: -1, clips: out })};\n`);
  console.log(`wrote ${args.write}`);
}
