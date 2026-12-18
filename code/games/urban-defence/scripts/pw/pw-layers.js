'use strict';
// THREE LAYERS, step 0: the PROTOTYPE (the user's GO, 12-11; plan §R7/R8 - measure before building).
// A world-shaped BACK GRID over the world by delegation (PS's review §6): it owns every CELL array
// and every piece of chunk bookkeeping - mat, paint/back/deco/pipe, owner, flags, HEAT (own and
// empty, never the world's object: a delegated array is the world's own, and a write to it lands
// in the world silently - PS's caution), versions, dirty rects, sim and heat lists. Everything
// else (tick, buildings, groundTop, particles...) is the world's by delegation, so a module handed
// `back` in place of `world` runs unchanged, its writes stay on the back, and a tower in the back
// STANDS ON the middle's ground (the user's rule: back.groundTop IS the world's).
//
// The prototype draws the back grid as its own pass behind the units: one cached canvas per
// populated chunk, redrawn when that chunk's own version moves. (The real build folds the back
// wall into the base raster's wallBehind so a hill still hides a building behind it; the pass
// here measures the cost shape - one extra drawImage per populated visible chunk.)
// THE DEFAULT since 12-12 (the user's ruling, after a day of live play on the flag): the
// THREE LAYERS ARE THE GAME - everywhere, game, labs and tests. flags=BACK_GRID:0 remains
// as the manual emergency switch only; nothing gates on the off side any more.
(() => {
  const PW = window.PW;
  if (PW.BACK_GRID === undefined) PW.BACK_GRID = true;
  // THE COLOUR LANGUAGE (the user's 12-14 order, queued for the flip 12-17): ON by default - buildings
  // in their category's hue as seen by the side playing (own blue, enemy red with a bright top edge,
  // neutral amber), rubble by its side, a warm rim on every top a man stands on. Drawing only: no cell,
  // no mark moves. NOT A SETTING (the user's 12-19 ruling): the game always shows it - no menu, key or
  // option turns it off; flags=PALETTE:0 stays a DEV-only URL switch for side-by-side shots. Its final
  // colours belong to the deferred visual rework (board/COLOUR-LANGUAGE-PLAN-wgm.md, 'true to the three
  // aesthetics and the rework palette'); no palette work before then.
  if (PW.PALETTE === undefined) PW.PALETTE = true;
  // THE GROWTH ENGINE (item 13, the user's 12-13 priority): towns grow without churning their
  // ground - a placed lot never moves, level-ups regrow the building in place on its plate. ON
  // with the layers (the user's ruling: build and test with the layers on); flags=GROWTH:0 is
  // the emergency switch.
  if (PW.GROWTH === undefined) PW.GROWTH = !!PW.BACK_GRID;
  // STAGE 3 ON with the engine (the user's 12-14: a building never erases itself to build its upgraded
  // version - it grows into its next canvas cell by cell, its record, plate and cores kept;
  // board/STAGE3-PLAN-wgm-12-14.md). Flip gate x3 green at 371dc8c; flags=GROW_ACCRETE:0 is the
  // emergency switch.
  if (PW.GROW_ACCRETE === undefined) PW.GROW_ACCRETE = !!PW.GROWTH;
  // WIDTH BY FLOW ON (the user's 12-12: roots and lines thicken with what flows through them; the
  // user's 12-15 ruling: on, with total HM within ~10% of today's - one named harvest setting,
  // PW.FLOW_HARVEST, 1.0 = today's, raise it for a richer economy). PS's smoke on the flip head,
  // FLOW_WIDTH 0 -> 1 at minutes 10/20, s7/s3/s11: HM within +2.6%, ore 0.5%, SM/water within 6%.
  // 2d's tee roots stay behind PW.FLOW_TEES (off). flags=FLOW_WIDTH:0 is the emergency switch.
  if (PW.FLOW_WIDTH === undefined) PW.FLOW_WIDTH = true;
  // (ON with the flag since 12-12: group B closed the ownership gap, and PS's eyeball found no
  // false condemnation - a peaceful flag-on world ruins 14/9/6 by minute 5 against today's 19/5/1,
  // real collapses both; flags=BACK_GRID_STRUCTURE:0 holds it off for an A/B)
  if (PW.BACK_GRID_STRUCTURE === undefined) PW.BACK_GRID_STRUCTURE = true;
  const CHUNK = 128, SHIFT = 7;
  // The world's one back grid, kept HERE and not on the world: world.backGrid would be a new key
  // on the fixed world shape (pw-core's V8 rule), and that list is PS's to amend. gridFor reads,
  // ensure makes on first use - so the 21 MB is never allocated while the flag is off.
  const grids = new WeakMap();
  const gridFor = (world) => grids.get(world) || null;
  // (world.backGrid is a declared key now - PS added it to createWorld's fixed shape - so the
  // world carries its grid for PS's systems; the WeakMap stays as the maker's own book)
  const ensure = (world) => grids.get(world) || (() => { const g = createBackGrid(world); grids.set(world, g); world.backGrid = g; return g; })();
  function createBackGrid(world) {
    const n = world.chunkCount;
    const back = Object.create(world);
    back.isBackGrid = true;
    // the cell arrays, all its own
    back.mat = new Uint8Array(world.width * world.height);
    back.paint = new Array(n).fill(null);
    back.back = new Array(n).fill(null);
    back.deco = new Array(n).fill(null);
    back.pipe = new Array(n).fill(null);
    back.owner = new Array(n).fill(null);
    back.flags = new Array(n).fill(null);
    back.heat = new Array(n).fill(null);   // (own and EMPTY - never the world's: see above)
    back.heatActive = new Uint8Array(n);
    back.heatList = [];
    back.heatBox = new Int16Array(n * 4);
    back.heatPool = [];
    // the chunk bookkeeping, all its own
    back.chunkDirty = new Uint8Array(n);
    back.chunkVersion = new Uint32Array(n);
    back.chunkHardVersion = new Uint32Array(n);
    back.dirtyRect = new Int16Array(n * 4).fill(-1);
    back.shapeFlag = new Uint8Array(n);
    back.shapeChanged = [];
    back.simActive = new Uint8Array(n);
    back.simRect = new Int32Array(n * 4);
    back.simIdle = new Uint16Array(n);
    back.activeList = [];
    // module state of its own tenants: shadowed, so nothing shares the world's by accident
    back.structure = back.stability = back.heatSystem = back.fragments = undefined;
    // (12-13, REVERTED the same night: the back grid shares the world's unit lists through the
    // prototype ON PURPOSE - PS's tenants filter by t.inside themselves (the fire burns only
    // `t.inside === b.id` on a behind floor). A blanket empty shadow here blinded the fire to
    // the men ON an engulfed floor - pw-fire red on every seed. The match-start deploy killer
    // was never a through-the-layer strike but the falling turret heads, fixed in pw-defence;
    // if a back piece is ever seen striking a street unit through the layer, the fix is an
    // inside filter in fragments' glance - PS's pattern, PS's file - not an empty list.)
    // its own particles (PS's debris 50/50: debrisTo sends half a broken building's pieces here,
    // resting on the back's solids or the middle's ground), its own heat (PS's fire on the back
    // grid; the smoke goes to the world's, FRONT), and its own falling pieces (PS's back-grid
    // fragments: a back tower falls in its own grid onto the middle's ground)
    back.particles = PW.createParticles ? PW.createParticles(back) : undefined;
    back.heatSystem = PW.createHeat ? PW.createHeat(back) : undefined;
    back.fragments = PW.createFragments && back.particles ? PW.createFragments(back, back.particles) : undefined;
    // its own cell sim and stability (PS's: back powders settle on middle solids; ruins and
    // panels count the middle as support; its ruins list is its own)
    back.sim = PW.createSim ? PW.createSim(back) : undefined;
    back.stability = PW.createStability && back.particles ? PW.createStability(back, back.particles) : undefined;
    for (let c = 0; c < n; c += 1) { const r = back.simRect; r[c * 4] = CHUNK; r[c * 4 + 1] = CHUNK; r[c * 4 + 2] = -1; r[c * 4 + 3] = -1; const h = back.heatBox; h[c * 4] = CHUNK; h[c * 4 + 1] = CHUNK; h[c * 4 + 2] = -1; h[c * 4 + 3] = -1; }
    return back;
  }
  // What the grid holds and costs: the dense arrays always, the chunk layers as allocated.
  function measure(back) {
    const n = back.chunkCount;
    let fixed = back.mat.byteLength + back.chunkDirty.byteLength + back.chunkVersion.byteLength + back.chunkHardVersion.byteLength
      + back.dirtyRect.byteLength + back.shapeFlag.byteLength + back.simActive.byteLength + back.simRect.byteLength
      + back.simIdle.byteLength + back.heatActive.byteLength + back.heatBox.byteLength;
    let chunks = 0, used = 0;
    for (const name of ['paint', 'back', 'deco', 'pipe', 'owner', 'flags', 'heat']) {
      const a = back[name];
      for (let c = 0; c < n; c += 1) if (a[c]) { chunks += 1; used += a[c].byteLength; }
    }
    return { fixedBytes: fixed, chunkBytes: used, chunkArrays: chunks, totalMB: (fixed + used) / 1048576 };
  }
  // The prototype's stamp: copy one standing building out of the world into the back grid, cell by
  // cell (mat, paint, back wall, deco, owner, flags), at an x offset - the generator stays untouched.
  function copyBuilding(world, back, id, dx = 0) {
    const W = world.width, b = (world.buildings || [])[id - 1];
    if (!b) return null;
    const x0 = (b.body ? b.body.left : b.left) - 4, x1 = (b.body ? b.body.right : b.right) + 4;
    let yTop = world.height, yBot = 0, cells = 0;
    for (let x = x0; x <= x1; x += 1) for (let y = 2; y < world.height - 2; y += 1) {
      if (PW.getOwner(world, x, y) !== id) continue;
      if (y < yTop) yTop = y; if (y > yBot) yBot = y;
      const tx = x + dx;
      back.mat[y * W + tx] = world.mat[y * W + x];
      PW.setOwner(back, tx, y, id);
      // (HOLLOW masked out: setFlag's HOLLOW path calls setBore, and back.bores is DELEGATED - the
      // write would land in the world's bore set; buildings have no bore anyway)
      const fl = PW.getFlags(world, x, y) & ~PW.FLAG.HOLLOW; if (fl) PW.setFlag(back, tx, y, fl);
      for (const layer of ['paint', 'back', 'deco']) {
        const v = PW.getLayer(world, layer, x, y);
        if (v) PW.setLayer(back, layer, tx, y, v);
      }
      cells += 1;
    }
    return { id, cells, x0: x0 + dx, x1: x1 + dx, yTop, yBot };
  }
  // The draw pass: one canvas a populated chunk, paint first, else the material in flat grey,
  // else clear; redrawn only when the chunk's own version moves. The DEFENCES' cells - the
  // turret, launcher and interceptor plates and mounts, the user's 12-12 CORRECTION: only
  // these, never whole military buildings - raster onto a SECOND canvas drawn in FRONT of
  // the units, split by each building's device boxes; the boxes re-read with the populated
  // scan, and the cache dropped when their count moves.
  const cache = new Map();   // c -> { version, canvas, front }
  const DEFENCE_KINDS = new Set(['turret', 'launcher', 'interceptor']);
  let defBoxes = new Map();   // building id -> [{x0,x1,y0,y1}...]
  function refreshDefences(back) {
    const next = new Map();
    let count = 0;
    const K2 = (PW.SCALE && PW.SCALE.K) || 2;
    const m = Math.max(2, Math.round(6 / K2));
    for (const b of back.buildings || []) {
      if (!b || !b.devices || !b.devices.length) continue;
      const boxes = [];
      for (const d of b.devices) {
        if (!d || !d.base || !DEFENCE_KINDS.has(d.kind)) continue;
        boxes.push({ x0: d.base.x0 - 2, x1: d.base.x1 + 2, y0: d.base.y - m, y1: d.base.y + m });
      }
      if (boxes.length) { next.set(b.id, boxes); count += boxes.length; }
    }
    let old = 0; for (const a of defBoxes.values()) old += a.length;
    if (count !== old) cache.clear();
    defBoxes = next;
  }
  // ---- COLOUR LANGUAGE (the user's 12-14 order; board/COLOUR-LANGUAGE-PLAN-wgm.md), behind PW.PALETTE:
  // a building's cells keep their art's light and shade and take its category's hue, as seen by the
  // side playing (world.fogSide): its own blue (it and its rounds pass them), the enemy's red (its rounds
  // hit them), neutral amber; watching both sides, each faction's own hue.
  const PAL = { own: [96, 150, 214], enemy: [226, 58, 40], neutral: [214, 176, 48], left: [222, 132, 64], right: [84, 146, 222] };
  const PAL_A = 0.78;
  function paletteOf(world, b) {
    const s = (b && (b.faction || b.side)) || 'neutral', v = world.fogSide || null;
    if (!v) return s === 'left' ? PAL.left : s === 'right' ? PAL.right : PAL.neutral;
    return s === v ? PAL.own : s === 'neutral' ? PAL.neutral : PAL.enemy;
  }
  // (the hue and saturation of rgb at the packed colour's own lightness, mixed in by a)
  function paletteTint(v, rgb, a = PAL_A) {
    const r = v & 255, g = v >>> 8 & 255, bl = v >>> 16 & 255;
    const L = 0.3 * r + 0.59 * g + 0.11 * bl, k = L / Math.max(1, 0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2]);
    const tr = Math.min(255, rgb[0] * k), tg = Math.min(255, rgb[1] * k), tb = Math.min(255, rgb[2] * k);
    return ((v >>> 24) << 24 | Math.round(bl + (tb - bl) * a) << 16 | Math.round(g + (tg - g) * a) << 8 | Math.round(r + (tr - r) * a)) >>> 0;
  }
  PW.paletteTint = paletteTint;
  PW.paletteOf = paletteOf;
  let paletteSig = '';
  function drawChunk(back, c) {
    // (the palette switched, or the side looking changed: every chunk drawn again)
    const sig = PW.PALETTE ? `on:${back.fogSide || ''}` : '';
    if (sig !== paletteSig) { paletteSig = sig; cache.clear(); }
    const e = cache.get(c);
    if (e && e.version === back.chunkVersion[c]) return e;
    const canvas = (e && e.canvas) || new OffscreenCanvas(CHUNK, CHUNK);
    const ctx = canvas.getContext('2d');
    const img = ctx.createImageData(CHUNK, CHUNK);
    const px = new Uint32Array(img.data.buffer);
    let fimg = null, fpx = null;
    const W = back.width, cx0 = (c % back.chunksX) << SHIFT, cy0 = ((c / back.chunksX) | 0) << SHIFT;
    const paint = back.paint[c], wall = back.back[c], own = back.owner[c];
    for (let ly = 0; ly < CHUNK; ly += 1) {
      const row = (cy0 + ly) * W + cx0, lrow = ly << SHIFT;
      for (let lx = 0; lx < CHUNK; lx += 1) {
        const p = paint ? paint[lrow + lx] : 0;
        let v = p;
        if (!v) {
          // (an open cell shows the building's own back wall - the room's backdrop, as wallBehind does)
          const w = wall ? wall[lrow + lx] : 0;
          if (w) v = w;
          else { const m = back.mat[row + lx] & 63; v = m ? PW.abgr(96, 100, 108) : 0; }
        }
        if (!v) continue;
        const o = own ? own[lrow + lx] : 0;
        if (PW.PALETTE && o && o < 60000) {
          const bb = back.buildings && back.buildings[o - 1];
          if (bb && !bb.plate) {
            const cat = paletteOf(back, bb);
            v = paletteTint(v, cat);
            // (an enemy building's top edge - the cell over it not its own - bright: shoot here)
            if (cat === PAL.enemy && (ly === 0 || own[lrow - CHUNK + lx] !== o)) v = PW.abgr(Math.round((v & 255) * 0.3 + 255 * 0.7), Math.round((v >>> 8 & 255) * 0.3 + 92 * 0.7), Math.round((v >>> 16 & 255) * 0.3 + 70 * 0.7));
          }
        }
        let front = false;
        if (o) {
          const boxes = defBoxes.get(o);
          if (boxes) {
            const wx = cx0 + lx, wy = cy0 + ly;
            for (const bb of boxes) if (wx >= bb.x0 && wx <= bb.x1 && wy >= bb.y0 && wy <= bb.y1) { front = true; break; }
          }
        }
        if (front) {
          if (!fpx) { fimg = new ImageData(CHUNK, CHUNK); fpx = new Uint32Array(fimg.data.buffer); }
          fpx[lrow + lx] = v;
        } else px[lrow + lx] = v;
      }
    }
    ctx.putImageData(img, 0, 0);
    let front = e && e.front || null;
    if (fimg) {
      front = front || new OffscreenCanvas(CHUNK, CHUNK);
      front.getContext('2d').putImageData(fimg, 0, 0);
    } else front = null;
    const entry = { version: back.chunkVersion[c], canvas, front };
    cache.set(c, entry);
    return entry;
  }
  const populated = new Set();
  let scanAt = 0;
  function draw(back, renderer) {
    if (!PW.BACK_GRID || !back) return;
    // (the populated set re-read once a second: a null-check over the chunk arrays is trivial,
    // and a building stamped mid-game shows up without anyone remembering to tell the pass)
    if ((back.tick || 0) >= scanAt) { notePopulated(back); refreshDefences(back); scanAt = (back.tick || 0) + 60; }
    const ctx = renderer.ctx, cam = renderer.camera, z = cam.zoom;
    ctx.imageSmoothingEnabled = false;
    for (const c of populated) {
      const cx0 = (c % back.chunksX) << SHIFT, cy0 = ((c / back.chunksX) | 0) << SHIFT;
      const d = renderer.worldToDevice(cx0, cy0);
      if (d.x > ctx.canvas.width || d.y > ctx.canvas.height || d.x + CHUNK * z < 0 || d.y + CHUNK * z < 0) continue;
      ctx.drawImage(drawChunk(back, c).canvas, Math.round(d.x), Math.round(d.y), Math.round(CHUNK * z), Math.round(CHUNK * z));
    }
    if (back.particles) back.particles.draw(renderer);   // (the back's own debris, behind the units too)
    if (back.fragments && back.fragments.draw) back.fragments.draw(renderer);   // (its falling pieces)
    if (back.heatSystem && back.heatSystem.draw) back.heatSystem.draw(renderer);   // (the back's fire glow)
  }
  // The FRONT pass (the user's 12-12 item 3, as CORRECTED): the DEFENCES - turret, launcher
  // and interceptor plates and mounts - drawn OVER the units; the buildings themselves stay
  // behind. The same chunk entries, their defence canvases only, after the unit hook has run.
  function drawFront(back, renderer) {
    if (!PW.BACK_GRID || !back) return;
    const ctx = renderer.ctx, cam = renderer.camera, z = cam.zoom;
    ctx.imageSmoothingEnabled = false;
    for (const c of populated) {
      const e = cache.get(c);
      if (!e || !e.front) continue;
      const cx0 = (c % back.chunksX) << SHIFT, cy0 = ((c / back.chunksX) | 0) << SHIFT;
      const d = renderer.worldToDevice(cx0, cy0);
      if (d.x > ctx.canvas.width || d.y > ctx.canvas.height || d.x + CHUNK * z < 0 || d.y + CHUNK * z < 0) continue;
      ctx.drawImage(e.front, Math.round(d.x), Math.round(d.y), Math.round(CHUNK * z), Math.round(CHUNK * z));
    }
  }
  // The back's own systems, stepped once a tick by the pages right after the world's, at the
  // world's own cadences (particles DT, heat 1, structure 1.5 - pw-app's).
  function step(back, dt) {
    if (!back) return;
    // (PS's order: sim, ducts, particles, fragments, stability, structure, heat)
    if (back.sim) back.sim.step(3);
    if (PW.ducts && PW.ducts.step) PW.ducts.step(Object.getPrototypeOf(back), dt);   // (the air columns, after the back sim - PS's R2b)
    if (back.particles) back.particles.step(dt);
    if (back.fragments) back.fragments.step(dt);
    if (back.stability) back.stability.step();
    // (structure runs on the back's OWN fragments - the world's read and clear the WORLD's arrays,
    // so a back tower's pieces would come out of the middle's cells (PS). BEHIND ITS OWN SUB-FLAG:
    // while plates and foundations are still middle-side, a stamped tower's lower courses are
    // building-owned MIDDLE cells, which hold nothing cross-grid - the sweep would read its frame
    // unheld and ruin the SHARED record. BACK_GRID_STRUCTURE comes on when group B closes that gap.)
    if (PW.BACK_GRID_STRUCTURE) {
      if (!back.structure && PW.createStructure && back.fragments) back.structure = PW.createStructure(back, back.fragments);
      if (back.structure) back.structure.step(1.5);
    }
    if (back.heatSystem) back.heatSystem.step(1);
  }
  function notePopulated(back) {
    populated.clear();
    for (let c = 0; c < back.chunkCount; c += 1) if (back.owner[c] || back.paint[c]) populated.add(c);
  }
  // The one resolver every system uses: a building's cells live in the grid it was stamped in.
  PW.gridOf = (world, b) => (PW.BACK_GRID && world && world.backGrid && world.backGrid.held && b && world.backGrid.held.has(b.id) ? world.backGrid : world);
  // (the suites' window on the split: does this cell raster FRONT - a defence mount - or stay
  // with its building in the back? The same box test the draw pass uses.)
  function frontAt(back, x, y) {
    if (!defBoxes.size) refreshDefences(back);
    const o = PW.getOwner(back, x, y);
    if (!o) return false;
    const boxes = defBoxes.get(o);
    if (!boxes) return false;
    for (const bb of boxes) if (x >= bb.x0 && x <= bb.x1 && y >= bb.y0 && y <= bb.y1) return true;
    return false;
  }
  PW.layers = { createBackGrid, gridFor, ensure, measure, copyBuilding, draw, drawFront, frontAt, step, notePopulated, _cache: cache, populated };
})();
