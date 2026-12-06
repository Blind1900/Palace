'use strict';
// Unit art from the user's trooper GIFs (assets/unit-reference.js), drawn 1:1: one GIF pixel is
// one world cell, so a standing trooper is 25 cells (about 1.8 m). The GIFs are silhouettes; each
// frame is coloured by body region (helmet, face, jacket, trousers, boots, and the rifle held
// forward) and shaded with the world's light from the upper left. Faces stay a flat, featureless
// tone. Looks: trooper, guard (the same art in lavender), miner (hard hat with headlamp, hi-vis
// jacket with a reflective stripe, a pneumatic drill in place of the rifle).
// Each faction dresses its troopers like a real army of its region:
//   asian  - green digital woodland camouflage (single-cell pixels), a green helmet with goggles
//            pushed up on it, black boots and rifle, a red patch on the chest,
//   gothic - khaki pixel camouflage in two-cell blocks of olive and brown, a dark charcoal helmet,
//            a coyote plate carrier over the chest, dark boots, a wooden-stocked rifle,
//   modern - tan multi-terrain camouflage in soft three-cell blotches, a coyote helmet with a night
//            sight mount, a ranger-green plate carrier, tan boots, a black rifle.
// Guards stay lavender whatever the faction; miners keep their hi-vis kit over faction trousers.
(function () {
  const PW = window.PW;

  // (N128, the user's war-zone look: the colours of the war photos - kit dull, dark and low in
  // colour; the 22% less colour over all is pw-look's, at draw time)
  const DRESS = {
    asian: { helmet: [56, 70, 47], boots: [30, 28, 26], tool: [30, 30, 32], goggles: [28, 30, 34], gogglesLit: [110, 124, 132], patch: [200, 42, 34], mag: [50, 52, 56],
      camo: { base: [68, 83, 56], spots: [[42, 54, 36], [97, 94, 72], [71, 61, 45], [90, 105, 69]], cell: 1, density: 0.55 } },
    gothic: { helmet: [41, 42, 44], boots: [31, 26, 23], tool: [48, 37, 28], vest: [88, 77, 60], vestDark: [68, 58, 45], mag: [66, 62, 56],
      camo: { base: [93, 90, 74], spots: [[68, 72, 53], [73, 62, 48], [52, 54, 41]], cell: 2, density: 0.55 } },
    modern: { helmet: [105, 97, 78], boots: [123, 107, 83], tool: [30, 30, 32], vest: [66, 70, 54], vestDark: [51, 54, 42], mount: [34, 34, 36], mag: [118, 104, 80],
      camo: { base: [110, 104, 85], spots: [[78, 82, 61], [83, 71, 56], [133, 128, 108]], blob: 3, density: 0.5 } },
  };
  // Camouflage colour at GIF cell (x, y): digital pixels, pixel blocks, or soft blotches.
  function camoAt(camo, x, y) {
    let h;
    if (camo.blob) {
      const jog = PW.hash2(Math.floor(y / camo.blob), 41) % camo.blob;   // blotch edges don't line up
      h = PW.hash2(Math.floor((x + jog) / camo.blob) * 5 + 1, Math.floor(y / camo.blob) * 7 + 3);
    } else h = PW.hash2(Math.floor(x / camo.cell) * 3 + 1, Math.floor(y / camo.cell) * 5 + 2);
    if ((h & 255) / 255 >= camo.density) return camo.base;
    return camo.spots[(h >>> 8) % camo.spots.length];
  }

  const LOOKS = {
    trooper: { helmet: [51, 57, 43], face: [168, 128, 100], jacket: [64, 71, 53], trousers: [48, 52, 41], boots: [38, 34, 30], tool: [50, 52, 56] },
    guard: { helmet: [150, 104, 168], face: [176, 134, 106], jacket: [214, 152, 232], trousers: [168, 116, 186], boots: [52, 40, 58], tool: [60, 56, 66] },
    miner: { helmet: [232, 184, 40], face: [170, 130, 102], jacket: [212, 108, 38], trousers: [50, 58, 82], boots: [36, 32, 28], tool: [104, 108, 116],
      stripe: [226, 228, 214], lamp: [255, 248, 206], brim: [196, 150, 30] },
  };
  const clamp = (v) => v < 0 ? 0 : v > 255 ? 255 : v | 0;
  const tone = (c, k) => [clamp(c[0] * k), clamp(c[1] * k), clamp(c[2] * k)];

  function frameMask(clip, frame) {
    const w = clip.width, h = clip.height;
    const mask = new Uint8Array(w * h);
    for (const [x, y, n] of frame.runs) for (let i = 0; i < n; i += 1) mask[y * w + x + i] = 1;
    return mask;
  }
  // (a pose's head: the run on its top row - the longest, a raised hand's or a grenade's beside it
  // not - and down from it the runs touching the one over them, five rows: the cells coloured helmet
  // and face, the rest of those rows its arms, its rifle, a grenade)
  function headOf(on, w, y0) {
    const head = new Set();
    const runsOf = (y) => { const r = []; for (let x = 0; x < w; x += 1) if (on(x, y) && !on(x - 1, y)) { let n = 0; while (on(x + n, y)) n += 1; r.push([x, x + n - 1]); } return r; };
    let prev = runsOf(y0).sort((a, b) => (b[1] - b[0]) - (a[1] - a[0])).slice(0, 1);
    for (let y = y0; y <= y0 + 4 && prev.length; y += 1) {
      const rows = y === y0 ? prev : runsOf(y).filter(([a, b]) => prev.some(([c, d]) => a <= d + 1 && b >= c - 1));
      for (const [a, b] of rows) for (let x = a; x <= b; x += 1) head.add(y * w + x);
      prev = rows;
    }
    return head;
  }
  // Colour one silhouette frame. Returns { canvas, footX, footY, top, width, height } in GIF cells
  // (native facing: left). A pose of PS's (pose: true) has its head found as its own (headOf) - its
  // arms, rifle and grenade beside and over it not coloured as a helmet - and its rifle wherever it
  // is turned; and its muzzle's cell, for its flash.
  function bake(clip, frame, lookName, style = '', pose = false) {
    if (frame.regions) return bakeRegions(clip, frame, lookName, style);
    const D = lookName === 'trooper' ? DRESS[style] : null;
    const L = { ...LOOKS[lookName], ...(D ? { helmet: D.helmet, boots: D.boots, tool: D.tool } : {}) };
    if (lookName === 'miner' && DRESS[style]) L.trousers = DRESS[style].camo.base.map((v) => v * 0.8);
    const w = clip.width, h = clip.height;
    const mask = frameMask(clip, frame);
    const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x] === 1;
    let x0 = w, y0 = h, x1 = -1, y1 = -1;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) if (mask[y * w + x]) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    const tall = y1 - y0 + 1;
    // The body column: where the legs and hips are (the rifle reaches out in front of it).
    let bx0 = w, bx1 = -1;
    for (let y = Math.max(y0, y1 - Math.round(tall * 0.45)); y <= y1 - 3; y += 1) {
      for (let x = 0; x < w; x += 1) if (on(x, y)) { if (x < bx0) bx0 = x; if (x > bx1) bx1 = x; }
    }
    if (bx1 < 0) { bx0 = x0; bx1 = x1; }
    // The head: the top rows; its front edge marks where the face is.
    let headFront = w;
    for (let y = y0; y <= y0 + 4; y += 1) for (let x = 0; x < w; x += 1) if (on(x, y)) { headFront = Math.min(headFront, x); break; }
    const hips = y0 + Math.round(tall * 0.5);
    const head = pose ? headOf(on, w, y0) : null;
    if (head) { headFront = w; for (const i of head) if (Math.floor(i / w) <= y0 + 4) headFront = Math.min(headFront, i % w); }
    // (its rifle: left of its legs, from under its head to a little under its hips - a pose's turned
    // down further; its kit, the trooper's: a belt at its waist, pouches over it, soles under its boots)
    const toolTo = pose ? hips + Math.max(2, Math.round(tall * 0.16)) : hips + 2;
    // (its kit in its own faction's colours - a plate carrier's, or its camouflage's - and a faction's magazines: steel, or coyote polymer)
    const kitBase = D ? (D.vest || D.camo.base) : L.jacket;
    const pixels = new Uint32Array(w * h);
    for (let y = y0; y <= y1; y += 1) {
      for (let x = 0; x < w; x += 1) {
        if (!on(x, y)) continue;
        const ry = y - y0, inHead = head ? head.has(y * w + x) : ry <= 4;
        let c;
        if (inHead && ry <= 2) c = L.helmet;
        else if (inHead) c = x <= headFront + 3 ? L.face : L.helmet;
        else if (y >= y1 - 1) c = L.boots;
        else if (x < bx0 - 1 && (head || y > y0 + 4) && y < toolTo) c = L.tool;
        else if (y < hips) c = L.jacket;
        else c = L.trousers;
        if (L.stripe && c === L.jacket && y === y0 + 9) c = L.stripe;
        const kit = lookName !== 'miner' && x >= bx0 && x <= bx1;
        if (kit && c === L.jacket && y === hips - 1) c = tone(kitBase, 0.62);                                    // belt
        else if (kit && c === L.jacket && y === hips - 2 && (x - bx0) % 2 === 1) c = tone(kitBase, 0.78);          // pouches
        if (c === L.boots && y === y1) c = tone(L.boots, 0.62);                                                    // soles
        if (D) {
          const cloth = c === L.jacket || c === L.trousers;
          if (cloth) c = camoAt(D.camo, x, y);
          // A plate carrier over the chest, between the hips and the shoulders.
          if (D.vest && cloth && y >= y0 + 6 && y < hips && x >= bx0 && x <= bx1) c = y === y0 + 6 || x === bx1 ? D.vestDark : D.vest;
          if (D.goggles && ry === 1 && x <= headFront + 2) c = x === headFront ? D.gogglesLit : D.goggles;   // goggles up on the helmet
          if (D.mount && ry === 0 && x === headFront + 1) c = D.mount;                                     // night sight mount
          if (D.patch && cloth && y === y0 + 7 && x === bx0 + 1) c = D.patch;
        }
        // (and the magazine under its rifle: the rifle's cell with none of it under, rifle over it -
        // a lighter steel)
        if (c === L.tool && on(x, y - 1) && on(x, y - 2) && !on(x, y + 1) && y > y0 + 6) c = D && D.mag ? D.mag : tone(L.tool, 1.45);
        // Light from the upper left, shade on the lower right; thin parts stay mid-tone.
        const lit = !on(x - 1, y) || !on(x, y - 1), dark = !on(x + 1, y) || !on(x, y + 1);
        const k = lit && !dark ? 1.2 : dark && !lit ? 0.72 : 1;
        // (the helmet's top edge caught by the light)
        c = c === L.face ? c : tone(c, c === L.helmet && !on(x, y - 1) ? 1.35 : k);
        pixels[y * w + x] = PW.abgr(c[0], c[1], c[2]);
      }
    }
    if (L.lamp) {
      // Hard-hat brim jutting forward, and the headlamp on the front of the hat.
      for (let x = 0; x < w; x += 1) if (on(x, y0 + 2)) { pixels[(y0 + 2) * w + x - 1] = PW.abgr(...L.brim); break; }
      for (let x = 0; x < w; x += 1) if (on(x, y0 + 1)) { pixels[(y0 + 1) * w + x] = PW.abgr(...L.lamp); break; }
    }
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const image = new ImageData(new Uint8ClampedArray(pixels.buffer), w, h);
    canvas.getContext('2d').putImageData(image, 0, 0);
    // The lamp cell (for the light cone), in native-facing coordinates.
    let lamp = null;
    if (L.lamp) for (let x = 0; x < w; x += 1) if (on(x, y0 + 1)) { lamp = { x, y: y0 + 1 }; break; }
    const muzzle = frame.muzzle ? { x: frame.muzzle[0], y: frame.muzzle[1] } : null;
    const full = { canvas, footX: Math.round((bx0 + bx1) / 2), footY: y1, top: y0, width: w, height: h, lamp, muzzle };
    const K = artScale();
    return K > 1 ? shrink(full, pixels, w, h, K) : full;
  }
  // A frame drawn in regions (PS's, from the user's GIF references - the kneel, the crouched walk,
  // prone): each cell coloured as its region (its runs' colour field: 1 helmet, 2 face, 3 jacket, 4
  // vest, 5 trousers, 6 boots, 7 rifle, 8 magazine, 9 belt), dressed and lit as the GIF frames are -
  // nothing guessed from its outline, which a man down on one knee or lying along the ground does not
  // share with one standing. Its foot is the middle of its belt: kneeling, walking crouched or lying,
  // its body over the same column as standing.
  const RG = { H: 1, F: 2, J: 3, V: 4, T: 5, B: 6, R: 7, M: 8, K: 9 };
  function bakeRegions(clip, frame, lookName, style) {
    const D = lookName === 'trooper' ? DRESS[style] : null;
    const L = { ...LOOKS[lookName], ...(D ? { helmet: D.helmet, boots: D.boots, tool: D.tool } : {}) };
    if (lookName === 'miner' && DRESS[style]) L.trousers = DRESS[style].camo.base.map((v) => v * 0.8);
    const w = clip.width, h = clip.height, reg = new Uint8Array(w * h);
    for (const [x, y, n, r] of frame.runs) for (let i = 0; i < n; i += 1) reg[y * w + x + i] = r;
    const on = (x, y) => x >= 0 && y >= 0 && x < w && y < h && reg[y * w + x] > 0;
    const regAt = (x, y) => (on(x, y) ? reg[y * w + x] : 0);
    let x0 = w, x1 = -1, y0 = h, y1 = -1, kx0 = w, kx1 = -1, hy = h, vy = h;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const r = reg[y * w + x];
      if (!r) continue;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      if (r === RG.K) { kx0 = Math.min(kx0, x); kx1 = Math.max(kx1, x); }
      if (r === RG.H) hy = Math.min(hy, y);
      if (r === RG.V) vy = Math.min(vy, y);
    }
    // (the helmet's front on a row of it - its first cell; and the chest's on the vest's first row)
    const front = (y, r) => { for (let x = 0; x < w; x += 1) if (regAt(x, y) === r) return x; return -1; };
    const g1 = front(hy + 1, RG.H), g0 = front(hy, RG.H), chest = front(vy, RG.V);
    const kitBase = D ? (D.vest || D.camo.base) : L.jacket;
    const pixels = new Uint32Array(w * h);
    for (let y = y0; y <= y1; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const r = regAt(x, y);
        if (!r) continue;
        let c;
        if (r === RG.H) c = L.helmet;
        else if (r === RG.F) c = L.face;
        else if (r === RG.J || r === RG.V) c = D ? camoAt(D.camo, x, y) : L.jacket;
        else if (r === RG.T) c = D ? camoAt(D.camo, x, y) : L.trousers;
        else if (r === RG.B) c = on(x, y + 1) ? L.boots : tone(L.boots, 0.62);                    // (its soles)
        else if (r === RG.R) c = L.tool;
        else if (r === RG.M) c = D && D.mag ? D.mag : tone(L.tool, 1.45);
        else c = tone(kitBase, 0.62);                                                                 // (its belt)
        if (r === RG.V && D && D.vest) c = regAt(x + 1, y) !== RG.V || regAt(x, y - 1) !== RG.V ? D.vestDark : D.vest;
        if (L.stripe && (r === RG.V || r === RG.J) && y === vy) c = L.stripe;
        if (D) {
          if (D.goggles && r === RG.H && y === hy + 1 && x <= g1 + 1) c = x === g1 ? D.gogglesLit : D.goggles;   // goggles up on the helmet
          if (D.mount && r === RG.H && y === hy && x === g0) c = D.mount;                                        // night sight mount
          if (D.patch && r === RG.V && y === vy + 1 && x === chest + 1) c = D.patch;
        }
        // Light from the upper left, shade on the lower right; thin parts stay mid-tone; the face flat,
        // the helmet's top edge caught by the light.
        const lit = !on(x - 1, y) || !on(x, y - 1), dark = !on(x + 1, y) || !on(x, y + 1);
        const k = lit && !dark ? 1.2 : dark && !lit ? 0.72 : 1;
        c = r === RG.F ? c : tone(c, r === RG.H && !on(x, y - 1) ? 1.35 : k);
        pixels[y * w + x] = PW.abgr(c[0], c[1], c[2]);
      }
    }
    let lamp = null;
    if (L.lamp && g1 >= 0) {
      // (a miner's: the hard hat's brim jutting forward, its headlamp on the front of it)
      if (g1 > 0 && !on(g1 - 1, hy + 2)) pixels[(hy + 2) * w + g1 - 1] = PW.abgr(...L.brim);
      pixels[(hy + 1) * w + g1] = PW.abgr(...L.lamp);
      lamp = { x: g1, y: hy + 1 };
    }
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pixels.buffer), w, h), 0, 0);
    const muzzle = frame.muzzle ? { x: frame.muzzle[0], y: frame.muzzle[1] } : null;
    const footX = kx1 >= 0 ? Math.round((kx0 + kx1) / 2) : Math.round((x0 + x1) / 2);
    const full = { canvas, footX, footY: y1, top: y0, width: w, height: h, lamp, muzzle, lying: !!frame.lying };
    const K = artScale();
    return K > 1 ? shrink(full, pixels, w, h, K) : full;
  }
  // (a unit's frame k times smaller at the game's scale - and the unit scale's more: PW.SCALE.unit, the
  // user's 2026-12-06, 1.5 at ?scale=2 - 3 times in all there; a whole number of the art's pixels a cell)
  const artScale = () => Math.max(1, Math.round(((PW.SCALE && PW.SCALE.k) || 1) * ((PW.SCALE && PW.SCALE.unit) || 1)));
  // At the game's scale (pw-core's PW.SCALE: k cells of today a cell) a frame is drawn k times smaller:
  // each k x k block of the GIF's cells one cell, coloured as most of the block's body is - the
  // body's cells counted by their colour, the most of them taking it; a block a quarter body or more
  // is body, so a limb or the rifle's barrel a cell or two thin is kept. The feet stay on the bottom
  // row, the figure's middle over the same column.
  function shrink(s, pixels, w, h, K) {
    // (the blocks laid so the foot's row is the last of its block, and its column the middle of one)
    const ox = ((Math.floor(K / 2) - s.footX) % K + K) % K, oy = (K - (s.footY + 1) % K) % K;
    const sw = Math.ceil((w + ox) / K), sh = Math.ceil((h + oy) / K);
    const out = new Uint32Array(sw * sh);
    const counts = new Map();
    for (let by = 0; by < sh; by += 1) for (let bx = 0; bx < sw; bx += 1) {
      counts.clear();
      let body = 0, best = 0, colour = 0;
      for (let dy = 0; dy < K; dy += 1) for (let dx = 0; dx < K; dx += 1) {
        const x = bx * K + dx - ox, y = by * K + dy - oy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const c = pixels[y * w + x];
        if (!(c >>> 24)) continue;
        body += 1;
        const n = (counts.get(c) || 0) + 1;
        counts.set(c, n);
        if (n > best) { best = n; colour = c; }
      }
      if (body * 4 >= K * K) out[by * sw + bx] = colour;
    }
    const canvas = document.createElement('canvas');
    canvas.width = sw; canvas.height = sh;
    canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(out.buffer), sw, sh), 0, 0);
    const at = (v, o) => Math.floor((v + o) / K);
    return { canvas, footX: at(s.footX, ox), footY: at(s.footY, oy), top: at(s.top, oy), width: sw, height: sh,
      lamp: s.lamp ? { x: at(s.lamp.x, ox), y: at(s.lamp.y, oy) } : null, muzzle: s.muzzle ? { x: at(s.muzzle.x, ox), y: at(s.muzzle.y, oy) } : null, lying: !!s.lying };
  }

  // assets/unit-reference.js declares a top-level const (not a window property).
  // eslint-disable-next-line no-undef
  const reference = () => (typeof PIXEL_UNIT_REFERENCE !== 'undefined' ? PIXEL_UNIT_REFERENCE : null);
  // The trooper's poses past the user's GIFs (assets/unit-poses.js: idle, fire, reload, climb, throw
  // standing; the kneel - crouch, crouchIdle, crouchFire, crouchReload, kneelWork - and the crouched
  // walk, crouchWalk, from the user's GIF references, in place of the GIF's own crouch and crouched walk
  // (the user's, 2026-12-06); prone - proneDown, prone, proneFire, proneCrawl), loaded beside the
  // page's scripts once; till they are in, each is drawn as the GIF frame it was before them
  // (POSE_BEFORE, the GIF's own clips). Drawing only - nothing the world does turns on them.
  // eslint-disable-next-line no-undef
  const poses = () => (typeof PIXEL_UNIT_POSES !== 'undefined' ? PIXEL_UNIT_POSES : null);
  if (!poses() && typeof document !== 'undefined') {
    const el = document.createElement('script');
    el.src = 'assets/unit-poses.js';
    document.head.appendChild(el);
  }
  const POSE_BEFORE = { idle: ['walk', 0], crouchIdle: ['crouch', 3], fire: ['walk', 0], crouchFire: ['crouch', 3], reload: ['walk', 0], crouchReload: ['crouch', 3], climb: ['walk', null], throw: ['walk', 0],
    kneelWork: ['crouch', 3], proneDown: ['crouch', null], prone: ['crouch', 3], proneFire: ['crouch', 3], proneCrawl: ['crouchWalk', null], proneReload: ['crouch', 3] };
  const cache = new Map();
  // style: the faction ('asian' | 'gothic' | 'modern'), or '' for the plain olive trooper.
  function sprite(lookName, clipName, frameIndex, style = '') {
    const REF = reference();
    if (!REF) return null;
    const P = poses();
    // (a pose of PS's first - the kneel and the crouched walk in place of the GIF's - then the GIF's)
    let name = clipName, clip = null, pose = false;
    if (P && P.clips[clipName]) { clip = P.clips[clipName]; pose = true; }
    else if (REF.clips[clipName]) clip = REF.clips[clipName];
    else if (POSE_BEFORE[clipName]) { const [c, f] = POSE_BEFORE[clipName]; name = c; clip = REF.clips[c]; if (f !== null) frameIndex = f; }
    if (!clip) { name = 'walk'; clip = REF.clips.walk; }
    const index = ((frameIndex % clip.frames.length) + clip.frames.length) % clip.frames.length;
    const key = `${lookName}|${pose ? '+' : ''}${name}|${index}|${style}`;
    let s = cache.get(key);
    if (!s) { s = bake(clip, clip.frames[index], lookName, style, pose); cache.set(key, s); }
    return s;
  }
  function frameCount(clipName) {
    const REF = reference(), P = poses();
    if (!REF) return 1;
    const clip = (P && P.clips[clipName]) || REF.clips[clipName] || (POSE_BEFORE[clipName] && REF.clips[POSE_BEFORE[clipName][0]]) || REF.clips.walk;
    return clip.frames.length;
  }
  const hasPoses = () => !!poses();

  // Draw a unit with its feet on world cell (x, y), facing -1 (left, the GIF's own facing) or +1.
  function draw(renderer, s, x, y, facing) {
    const { ctx, camera } = renderer;
    const z = camera.zoom;
    const left = facing < 0 ? Math.round(x) - s.footX : Math.round(x) + s.footX - s.width + 1;
    const top = Math.round(y) - s.footY;
    const sx = Math.round((left - camera.x) * z), sy = Math.round((top - camera.y) * z);
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    if (facing > 0) {
      ctx.translate(sx + s.width * z, sy);
      ctx.scale(-1, 1);
      ctx.drawImage(s.canvas, 0, 0, s.width * z, s.height * z);
    } else {
      ctx.drawImage(s.canvas, sx, sy, s.width * z, s.height * z);
    }
    ctx.restore();
  }
  // Headlamp beam: a narrow cone of warm light in front of a miner, cell by cell.
  function lampCone(renderer, s, x, y, facing, length = PW.sci ? PW.sci(46) : 46, tilt = 0.18) {
    if (!s.lamp) return;
    const { ctx, camera } = renderer;
    const z = camera.zoom, size = Math.max(1, Math.round(z));
    const lx = facing < 0 ? Math.round(x) - s.footX + s.lamp.x : Math.round(x) + s.footX - s.lamp.x;
    const ly = Math.round(y) - s.footY + s.lamp.y;
    ctx.beginPath();
    for (let d = 2; d <= length; d += 1) {
      const half = Math.floor(d * 0.22);
      const cy = ly + Math.round(d * tilt);
      for (let o = -half; o <= half; o += 1) {
        if (((d + o) & 1) && d > length * 0.6) continue;    // dithers out towards the end
        ctx.rect(Math.round((lx + facing * d - camera.x) * z), Math.round((cy + o - camera.y) * z), size, size);
      }
    }
    ctx.fillStyle = 'rgba(255,236,170,0.10)';
    ctx.fill();
  }

  // A shot's flash at the muzzle of a firing frame - two cells, the second past it, warm white and
  // amber (at the game's scale a cell of the world's, the same as the frame's own).
  function flash(renderer, s, x, y, facing) {
    if (!s.muzzle) return;
    const { ctx, camera } = renderer, z = camera.zoom, size = Math.max(1, Math.round(z));
    const mx = facing < 0 ? Math.round(x) - s.footX + s.muzzle.x : Math.round(x) + s.footX - s.muzzle.x;
    const my = Math.round(y) - s.footY + s.muzzle.y;
    ctx.fillStyle = 'rgb(255,244,200)';
    ctx.fillRect(Math.round((mx - camera.x) * z), Math.round((my - camera.y) * z), size, size);
    ctx.fillStyle = 'rgba(255,176,64,0.8)';
    ctx.fillRect(Math.round((mx + facing - camera.x) * z), Math.round((my - camera.y) * z), size, size);
  }

  PW.unitArt = { LOOKS, DRESS, sprite, frameCount, draw, lampCone, bake, flash, hasPoses };
})();
