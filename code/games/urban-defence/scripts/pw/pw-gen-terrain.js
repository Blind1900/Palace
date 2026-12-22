'use strict';
// Terrain generation for the pixel world: a wide map with five settlement sites (left base, three
// neutral towns, right base), mountains and lakes between them, soil strata, ore nodes and caves.
(function () {
  const PW = window.PW;
  const { M } = PW;

  const smooth = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  // A site's relief over its level. A neutral site: a tilt of up to 80 cells across it and a swell
  // of 10-26 cells every 600-1000 (slopes up to about 1:3). A base: gentler (a tilt of up to 36 and
  // a swell of 5-13), and the same for both bases measured from the rear, so the two sides are
  // mirror images and neither starts on better ground. Drawn from hashes, so the rest of the
  // layout's random sequence is unchanged.
  function siteRelief(site, x) {
    const base = site.kind !== 'neutral';
    const h = (k) => (PW.hash2(base ? 0x0ba5e : site.x0, k) & 1023) / 1023;
    const span = site.x1 - site.x0;
    const along = base && site.side === 'right' ? site.x1 - x : x - site.x0;
    const tilt = (h(1) * 2 - 1) * (base ? 36 : 80), amp = base ? 5 + h(2) * 8 : 10 + h(2) * 16;
    const period = 600 + h(3) * 400, phase = h(4) * Math.PI * 2;
    return tilt * (smooth(along / span) - 0.5) + amp * Math.sin(along / period * Math.PI * 2 + phase);
  }

  function planLayout(world, random, seed = 1) {
    const W = world.width;
    // (the rescale: a map cut down by its world factor is shorter in metres than its height in
    // today's rows - the land's line at 0.44 would put the tallest peaks off the top. Past the
    // default it sits low enough for the centre mountain's full height (1300) under its 260 of sky,
    // the rest of the height going underground: the bottom trim, folded in)
    // (the world-shape batch, the user's numbers of 2026-12-06. The generator works on the
    // k-times grid in old-cell units and is reduced after - see pw-app's terrain stage - so the
    // numbers here are old cells: the flat floor sits 520 rows over the world's bottom on this
    // grid, 260 at the game scale after the reduce; the same shape stands at either scale,
    // scale 1 exactly double the game's rows)
    // (the bottom cut, 12-22: the rows taken off the bottom come off the ground under the base line, which keeps its row from
    // the top - PW.BOTTOM_CUT_ROWS is at the game scale, this grid is k times it)
    const baseY = world.height - 520 + (PW.BOTTOM_CUT_ROWS || 0) * ((PW.SCALE && PW.SCALE.k) || 1);
    // (the margin clears the shape's rim band - the outer 7.5% a side - so the end capitals
    // stand on the mid slope, not cut into the edge walls: a site terrace inside the band cut
    // the wall off and the grade pass combed the rim down from its plateau)
    const baseWidth = 2600, neutralWidth = 1500, margin = Math.max(420, Math.round(W * 0.062) + 150);
    // (a pond strip reserved between the rim margin and each end base: the pond's bowl floods
    // ASYMMETRICALLY - its rim side is the valley wall, so the water runs inboard, ~500 cells
    // past the carve - and with the base starting at the margin the pond stood ON the site's
    // rear corner. plan() reads water at ground and refuses the lot, so each base silently
    // lost its rear farm - basePlan's barn, the five-farm floor of pw-fields)
    const POND_STRIP = 900;
    const wild = (W - 2 * (margin + POND_STRIP) - 2 * baseWidth - 3 * neutralWidth) / 4;
    const sites = [];
    let cursor = margin + POND_STRIP;
    const push = (kind, width, side) => {
      const jitter = kind === 'base' ? 0 : Math.round(random.range(-0.12, 0.12) * wild);
      sites.push({ kind, side, x0: cursor + jitter, x1: cursor + jitter + width,
        level: baseY + Math.round(random.range(-50, 50)) });
      cursor += width + wild;
    };
    push('base', baseWidth, 'left');
    push('neutral', neutralWidth, 'neutral');
    push('neutral', neutralWidth, 'neutral');
    push('neutral', neutralWidth, 'neutral');
    push('base', baseWidth, 'right');
    sites[0].level = sites[4].level = baseY;
    const wilds = [];
    for (let i = 0; i < sites.length - 1; i += 1) wilds.push({ x0: sites[i].x1, x1: sites[i + 1].x0 });
    // Each wild zone is laid out as a run of landforms across it, after the nature refs: ranges of
    // pyramid peaks with foothills at their feet; valley floors between them (flat ground for
    // towns and farms); lakes; and broad river flats, where a braided river runs in shallow
    // channels between gravel bars. Every zone has a range, a valley floor and water; a wide zone
    // holds more. Mountains take the zone's ends beside the sites now and then, so a town may
    // look out over a mountain wall or over open country.
    const mountains = [], lakes = [], pockets = [];
    const roll = (a, b) => (PW.hash2(a, b) & 1023) / 1023;
    const SHARE = { range: 1.7, peak: 0.95, valley: 1.15, lake: 0.85, river: 1.2 };
    // A massif: a pyramid peak on a broad base (straight flanks of about 34-41 degrees), spurs on
    // its flanks, and low rounded foothills easing it into the flat at its feet.
    const massif = (center, room) => {
      // (mountains 69% larger, the user's 2026-12-05 ruling in its accepted form: the growth is
      // mostly bulk and width - height about a fifth more, held under the sky cap - the peaks
      // taking more of the lower sky, the headroom now sci(300))
      const height = Math.min(random.range(560, 1050) * 1.2 * Math.min(1, 0.45 + room / 2600), baseY - 300);
      const half = Math.min(room * 0.72, height * random.range(1.5, 1.95));
      const peaks = [{ x: center, height, left: half * random.range(0.85, 1.1), right: half * random.range(0.85, 1.1),
        shape: random.range(1.0, 1.22), kind: 'pyramid' }];
      for (let s = random.int(0, 2); s > 0; s -= 1) {
        const side = random() < 0.5 ? -1 : 1, spread = half * random.range(0.34, 0.5);
        peaks.push({ x: center + side * half * random.range(0.3, 0.55), height: height * random.range(0.42, 0.7),
          left: spread, right: spread, shape: random.range(1.0, 1.2), kind: 'pyramid' });
      }
      for (const side of [-1, 1]) {
        if (random() < 0.25) continue;
        const spread = half * random.range(0.3, 0.45);
        peaks.push({ x: center + side * half * random.range(0.78, 0.98), height: height * random.range(0.1, 0.2),
          left: spread, right: spread, shape: random.range(1.2, 1.6), kind: 'hill' });
      }
      mountains.push({ x: center, half: half * 1.12, height, peaks, seed: random.int(1, 1e9),
        mesa: random() < 0.12 ? random.range(0.78, 0.9) : 0 });
    };
    wilds.forEach((zone, index) => {
      const width = zone.x1 - zone.x0;
      const picked = ['range', 'valley', random() < 0.55 ? 'lake' : 'river'];
      for (let room = width - 3600; room > 1200; room -= 1600) picked.push(random.pick(['range', 'peak', 'valley', 'lake', 'river']));
      // Dry land in a shuffled row, each water in a gap of its own between (never two side by side).
      const shuffle = (list) => { for (let i = list.length - 1; i > 0; i -= 1) { const j = Math.floor(random() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; };
      const dry = shuffle(picked.filter((p) => p !== 'lake' && p !== 'river'));
      const wet = picked.filter((p) => p === 'lake' || p === 'river');
      const gaps = shuffle(Array.from({ length: dry.length + 1 }, (_, k) => k)).slice(0, wet.length).sort((a, b) => b - a);
      const parts = dry.slice();
      gaps.forEach((gap, k) => parts.splice(gap, 0, wet[k]));
      const total = parts.reduce((sum, part) => sum + SHARE[part], 0);
      let at = zone.x0;
      parts.forEach((part) => {
        const share = width * SHARE[part] / total, from = at, mid = from + share / 2;
        at += share;
        if (part === 'valley') {
          const w = share * 0.82;
          pockets.push({ kind: 'valley', x0: Math.round(mid - w / 2), x1: Math.round(mid + w / 2), shoulder: 150 });
        } else if (part === 'lake') {
          // (its bowl and shore stay within its share of the zone, and well clear of the sites)
          const x = mid + random.range(-0.08, 0.08) * share;
          const room = Math.min(x - from, from + share - x, x - zone.x0 - 300, zone.x1 - 300 - x) / 1.3;
          lakes.push({ x, half: Math.max(160, Math.min(room, random.range(320, 600))), depth: random.range(60, 90) });   // (the BOWL cuts deep - a cut shallower than the land's own roughness left seed 7 with no basin at all, the shore walk stopping at the first poking column; the WATER stays wadeable: the fill's silt clamp holds it to the user's cap)
        } else if (part === 'river') {
          // A broad flat valley floor with a braided river across its middle: shallow channels
          // parting and rejoining round gravel bars.
          const w = share * 0.84;
          pockets.push({ kind: 'river', x0: Math.round(mid - w / 2), x1: Math.round(mid + w / 2), shoulder: 170 });
          const n = random.int(3, 5), span = w * 0.55;
          for (let k = 0; k < n; k += 1) {
            lakes.push({ x: mid - span / 2 + span * (k + 0.5) / n + random.range(-0.2, 0.2) * span / n,
              // (channels past the k1 man's 18-row chest too: a river reads the same at either
              // scale - the bridges are the crossing, PS's router walks troopers round)
              half: random.range(0.22, 0.34) * span / n, depth: random.range(19, 26), river: true });
          }
        } else {
          // (more mountains with the map, the user's 2026-12-06 revision: a range's share
          // raises its count - a large map's wilds carry six to eight free massifs in all)
          const count = part === 'peak' ? 1 : Math.max(2, Math.round(share / 1800) + (share > 2600 ? random.int(0, 1) : 0));
          for (let k = 0; k < count; k += 1) massif(from + share * (k + 0.5) / count + random.range(-0.08, 0.08) * share / count, share / count);
        }
      });
    });
    // N124 (the user's, 2026-11-23): the map's ends are open country - no mountain stands within
    // FLAT_END of either end (each side has that much flat land to found its capital and spread
    // before the first range), and the centre is the map's great barrier: in place of the middle
    // town, a larger mountain than any other or a wide lake. Laid after the zones have spent their
    // draws (the shapes are drawn from hashes), so the rest of the world is laid as it was.
    // (the world-shape batch, 2026-12-06: the free mountains keep to the flat centre - the
    // middle 45% - the way the user's sketch lays them; the mid slopes and the rim walls carry
    // towns and the edge cliffs, never a massif)
    const FLAT_END = 0.275;
    const flatL = W * FLAT_END, flatR = W * (1 - FLAT_END);
    // N133 (the user's, 2026-11-24): a land for ground troops - one or two high mountains on the
    // whole map, every other range worn down to rolling hills; no lakes but the one near each end
    // and, if it is the centre's, the great lake; most rises and falls gradual, every slope one a
    // tank can climb (the profile's grade limit, below).
    const centreSite = sites[2], wing = Math.round((wilds[1].x1 - wilds[1].x0) * 0.3);
    const c0 = centreSite.x0 - wing, c1 = centreSite.x1 + wing, cx = Math.round((centreSite.x0 + centreSite.x1) / 2);
    const crest = (k) => (PW.hash2(seed * 31 + 0xce17e, k) & 1023) / 1023;
    // (the user's answer, 2026-11-25: the centre is always the great mountain, with lakes round it -
    // never a lake in its place; the lakes at its feet are N136's, below)
    const centreMountain = PW.CENTRE_LAKE ? crest(1) < 0.6 : true;
    const hills = [];
    // (the high ones kept, when the centre is a lake: the tallest range on each side of it)
    const keep = new Set();
    // (the user's revision, 2026-12-06 evening: MORE true mountains - N133's "ranges worn to
    // hills" relaxes by map size. Each side of the centre keeps its best ranges standing;
    // the rest still wear down to the rolling hills N133 wanted.)
    // (the user's sign-off, 2026-12-06 night: FOUR high mountains in total at most, the
    // centre included - so the free massifs cap at THREE on the standard and large maps
    // (two kept a side, trimmed to the three tallest), two on a small. A large map fills
    // up to the cap from either side when the zones' rolls leave one short.)
    const PER_SIDE = W >= 26000 ? 2 : 1;
    const FREE_CAP = W >= 26000 ? 3 : 2;
    const TARGET = W >= 34000 ? FREE_CAP : 0;
    const qualifies = (m) => m.x - m.half >= flatL && m.x + m.half <= flatR && (m.x + m.half < c0 || m.x - m.half > c1);
    for (const half of [-1, 1]) {
      const best = mountains.filter((m) => (m.x - cx) * half > 0 && qualifies(m)).sort((p, q) => q.height - p.height);
      for (const m of best.slice(0, centreMountain ? PER_SIDE : Math.max(1, PER_SIDE))) keep.add(m);
    }
    if (TARGET) for (const m of mountains.filter((m) => !keep.has(m) && qualifies(m)).sort((p, q) => q.height - p.height)) {
      if (keep.size >= TARGET) break;
      keep.add(m);
    }
    if (keep.size > FREE_CAP) {
      for (const m of [...keep].sort((p, q) => p.height - q.height).slice(0, keep.size - FREE_CAP)) keep.delete(m);
    }
    // Relocation (the user's 2026-12-07 rulings, morning + afternoon). EVERY seed kept under the
    // free cap - the user's afternoon word: "on any map that falls short" - moves its tallest
    // rejected ranges into the flat band. A short seed has no empty slot (measured: the flat band
    // is sites + valleys/rivers + lakes' reaches + the kept ranges end to end), so the move is
    // the user's own "a slot holds either": the new range takes a valley/river pocket's ground
    // (the pocket clipped from under it below), and a LAKE's ground too - approved in the
    // afternoon - which needs no code of its own: the lakes re-roll AFTER the mountains stand and
    // dodge them, shrinking or yielding a reach the new range occupies. Never a site, the centre
    // or a kept range. Out of ground before the cap: the seed stays short, honestly - at the game
    // scale seed 3 holds 3 of 4 because the remaining flat band has no range-sized gap between
    // the SITES, which no lake trade can open.
    if (keep.size < FREE_CAP) {
      for (const m of mountains.filter((mm) => !keep.has(mm)).sort((p, q) => q.height - p.height)) {
        if (keep.size >= FREE_CAP) break;
        // The range's TRUE footprint: its peaks' spreads reach past `half` (the main cone to
        // ~1.1x, the foothills to ~1.4x). Site clearance and the pocket clip below must use this
        // reach, not `half` - clipped at half+100 the valley's shoulder cut INTO the apron and
        // the cut face read 44-48 degrees, past the tank's 43 (pw-settlements' whole-land rule).
        const reachL = m.x - Math.min(...m.peaks.map((pk) => pk.x - pk.left));
        const reachR = Math.max(...m.peaks.map((pk) => pk.x + pk.right)) - m.x;
        const fits = (x) => {
          if (x - reachL - 100 < flatL || x + reachR + 100 > flatR) return false;
          if (x + reachR + 100 > c0 && x - reachL - 100 < c1) return false;
          for (const k of keep) if (Math.abs(x - k.x) < k.half + m.half + 200) return false;
          for (const s of sites) if (x + reachR + 100 > s.x0 && x - reachL - 100 < s.x1) return false;
          return true;
        };
        let tx = null;
        if (fits(m.x)) tx = m.x;
        else for (let d = 200; d <= flatR - flatL && tx === null; d += 200) for (const dir of [-1, 1]) {
          const x = Math.round(m.x + dir * d);
          if (fits(x)) { tx = x; break; }
        }
        if (tx === null) continue;
        const dx = tx - m.x; m.x = tx; for (const pk of m.peaks) pk.x += dx;
        m.relocated = 1; m.reachL = reachL; m.reachR = reachR;
        keep.add(m);
      }
    }
    for (let i = mountains.length - 1; i >= 0; i -= 1) {
      const m = mountains[i], a = m.x - m.half, b = m.x + m.half;
      if (keep.has(m)) continue;
      mountains.splice(i, 1);
      if (a < flatL || b > flatR) {
        // (where it stood, a valley floor: flat ground, not a hole in the relief)
        pockets.push({ kind: 'valley', x0: Math.round(Math.max(a, sites[0].x1 + 200)), x1: Math.round(Math.min(b, sites[4].x0 - 200)), shoulder: 150 });
      } else if (b < c0 || a > c1) {
        // a range worn down to a long rolling hill
        const k = i * 7 + 3, h = 80 + crest(k) * 120, half = Math.max(m.half * 1.25, h * 4.5);
        hills.push({ x: m.x, half, height: h, peaks: [{ x: m.x, height: h, left: half, right: half, shape: 1.15 + crest(k + 1) * 0.3, kind: 'hill' }],
          seed: m.seed, mesa: 0 });
      }
    }
    // FIVE MOUNTAINS (the user's 12-19, Checklist turn 305: 'two more mountains on each side of the map,
    // a total of 5; the space between each mountain roughly the same length; two wider lakes between the
    // middle mountain and the two next to it'). The free massifs' rolls give way to a laid row: the
    // centre, then on each side an INNER mountain one gap out from its feet and an OUTER one a gap past
    // that - every gap foot to foot the same, G. The neutral town stands in the outer gap (G is solved
    // from where the towns already stand, so they keep their ground) and the wide lake fills the inner
    // gap. The side mountains are crossed over the top (turn 270). PW.FIVE_MOUNTAINS = false: the rolls.
    let five = null;
    if (centreMountain && PW.FIVE_MOUNTAINS !== false) {
      const cHalf = (c1 - c0) / 2, cReach = cHalf * 1.26;   // (the centre's feet: its foothills reach 1.26 of its half)
      const townW = Math.max(sites[1].x1 - sites[1].x0, sites[3].x1 - sites[3].x0);
      // (the row is laid from the centre's feet out to the open country before each base - the outer
      // mountain's foot 1400 past the base's end - and the gaps are its equal shares)
      const room = Math.min((cx - cReach) - (sites[0].x1 + 1400), (sites[4].x0 - 1400) - (cx + cReach));
      for (const hs of [800, 640, 520]) {
        const G = (room - 4 * hs) / 2;
        if (G < townW + 400) continue;   // (the town fits its gap with room either side)
        const inner = cReach + G + hs, outer = cReach + 2 * G + 3 * hs;
        five = { gap: Math.round(G), half: hs, reach: Math.round(cReach), xs: [-1, 1].flatMap((d) => [cx + d * inner, cx + d * outer].map(Math.round)) };
        // (each neutral town moves into its OUTER gap's middle, between its side's two mountains)
        for (const [i, d] of [[1, -1], [3, 1]]) {
          const mid = cx + d * (cReach + 1.5 * G + 2 * hs), w = sites[i].x1 - sites[i].x0;
          sites[i].x0 = Math.round(mid - w / 2); sites[i].x1 = sites[i].x0 + w;
        }
        wilds[0].x1 = sites[1].x0; wilds[1].x0 = sites[1].x1; wilds[2].x1 = sites[3].x0; wilds[3].x0 = sites[3].x1;
        break;
      }
      if (five) {
        mountains.length = 0;
        for (const x of five.xs) {
          const height = Math.min(random.range(800, 1000), baseY - 300), hs = five.half;
          const peaks = [{ x, height, left: hs, right: hs, shape: random.range(1.0, 1.15), kind: 'pyramid' }];
          for (let s = random.int(0, 2); s > 0; s -= 1) {
            const side = random() < 0.5 ? -1 : 1, spread = hs * random.range(0.3, 0.42);
            peaks.push({ x: x + side * hs * random.range(0.25, 0.5), height: height * random.range(0.42, 0.66), left: spread, right: spread, shape: random.range(1.0, 1.2), kind: 'pyramid' });
          }
          mountains.push({ x, half: hs, height, peaks, seed: random.int(1, 1e9), mesa: 0, relocated: 1, reachL: hs, reachR: hs, five: true });
        }
        // (no worn-down hill under a mountain or in a lake's gap)
        for (let i = hills.length - 1; i >= 0; i -= 1) {
          const h = hills[i];
          if (Math.abs(h.x - cx) < cReach + 2 * five.gap + 4 * five.half) hills.splice(i, 1);
        }
      }
    }
    // The relocation's trade, settled after the cull (so a straddler's valley laid above is caught
    // too): the ground under a relocated range is a mountain's now - the valley/river pockets there
    // give it up, clipped to what stands clear (slivers under 300 dropped). The clip stands off by
    // the range's REACH plus the pocket's shoulder easing, so the valley floor's climb back to
    // grade never cuts into the apron.
    for (const m of mountains) {
      if (!m.relocated) continue;
      const a = Math.round(m.x - (m.reachL || m.half) - 200), b = Math.round(m.x + (m.reachR || m.half) + 200);
      for (let i = pockets.length - 1; i >= 0; i -= 1) {
        const p = pockets[i];
        if (p.x1 <= a || p.x0 >= b) continue;
        const leftW = a - p.x0, rightW = p.x1 - b;
        if (leftW >= 300 && rightW >= 300) { pockets.push({ ...p, x0: b }); p.x1 = a; }
        else if (leftW >= 300) p.x1 = a;
        else if (rightW >= 300) p.x0 = b;
        else pockets.splice(i, 1);
      }
    }
    for (let i = lakes.length - 1; i >= 0; i -= 1) lakes.splice(i, 1);
    for (let i = pockets.length - 1; i >= 0; i -= 1) {
      if (pockets[i].x1 > c0 && pockets[i].x0 < c1) pockets.splice(i, 1);
      else if (pockets[i].kind === 'river') pockets[i].kind = 'valley';
    }
    let centre;
    if (centreMountain) {
      const tallest = 1000;
      // (the user's final wall ruling, 2026-12-06 late: the side walls and the centre peak read
      // as NEAR-EQUAL summits - option (i), walls kept at full height. The peak's design row is
      // set at the walls' line less half the seeds' measured wear (0-45 rows), so the realized
      // summit lands roughly level with the walls on every seed, a little over or a little
      // under: design row 168 against wall tops at 185-189, realized 168-213 measured wear-in.)
      const height = baseY - 336, half = (c1 - c0) / 2;
      // (the main cone is laid at a slope the grade comb passes - a shape over 1 steepens the
      // tip past 38 degrees and the comb shaved the summit by a different cut each seed, leaving
      // the rim walls above the peak; straight flanks wide enough hold the designed row)
      const peaks = [{ x: cx, height, left: Math.max(half * 0.86, height / 0.72), right: Math.max(half * 0.86, height / 0.72), shape: 1.0, kind: 'pyramid' }];
      for (const side of [-1, 1]) {
        peaks.push({ x: cx + side * half * (0.32 + crest(6 + side) * 0.18), height: height * (0.5 + crest(8 + side) * 0.18),
          left: half * 0.42, right: half * 0.42, shape: 1.1, kind: 'pyramid' });
        peaks.push({ x: cx + side * half * 0.9, height: height * 0.14, left: half * 0.36, right: half * 0.36, shape: 1.4, kind: 'hill' });
      }
      mountains.push({ x: cx, half: half * 1.08, height, peaks, seed: (seed * 7919 + 0xce17e) % 1000000000, mesa: 0, centre: true });
      centre = { kind: 'mountain', x: cx, half, height };
    } else {
      const half = Math.min((c1 - c0) / 2 - 120, 900 + crest(2) * 300);
      lakes.push({ x: cx, half, depth: 90, centre: true });   // (a real basin; the silt clamp keeps the water at the cap, its breadth the barrier)
      centre = { kind: 'lake', x: cx, half };
    }
    sites.splice(2, 1);
    wilds.splice(1, 2, { x0: wilds[1].x0, x1: wilds[2].x1 });
    // A pond beside each base for its farms, on the outer side - but never INSIDE the rim band:
    // the shape's margin pushed the old offset onto the 45-degree wall, where a pond's bowl cut
    // into the cliff holds no basin at all (seed 7's left pond at 502: left = right, zero wet
    // columns, and the base's PUMP vanished with it - pw-pipes' missing riser).
    const RIMB = Math.round(W * 0.062) + 260;
    // (600 old cells off the site edge: near enough that the farms' wells read the pond as
    // theirs from the start - LAKE_REACH, the fix for PS's three-dry-farms probe; the offset
    // rode margin*0.5 before and the rim margin's five-fold growth had carried the ponds
    // ~1000 cells out of reach. NOT nearer than 600: the pond kept its old 180-cell half
    // while the sites shrank 3.5-fold, and at 170 it sat fat across the base's outer flank,
    // where the fields march and the second farm's outbuilding goes - each base lost a farm
    // and pw-fields' five-farm floor broke)
    // (depth 90, the zone lakes' deep-bowl cure: the strip lies on the valley's rising slope,
    // and a 48-deep bowl there left a zero-width basin - the water ran off the downhill lip,
    // the ponds read dry, no pump could site and the bases' water never flowed. The silt
    // clamp still caps the real depth at wading)
    lakes.push({ x: Math.max(sites[0].x0 - 500, RIMB), half: 180, depth: 90, pond: true });
    lakes.push({ x: Math.min(sites[sites.length - 1].x1 + 500, W - RIMB), half: 180, depth: 90, pond: true });
    // N136 (the user's, 2026-11-24): two or three more lakes by the map's size, in the open country
    // between the bases and the neutral towns (and on a large map one more in the middle reach): each
    // 300-700 across, clear of the mountains and the hills' crests (drawn from hashes - the layout's
    // random sequence is unchanged). Crossed by the bridges the towns build as they level (pw-capital-growth).
    {
      // (the user's answer, 2026-11-25: two of them lie round the great mountain, one at each of its
      // feet; a large map's third out in the open country of the first reach)
      // (counts grow with the map so density holds, the user's option A of 2026-12-05: the
      // widened map - 28672 on this grid at the game scale - carries three; the labs' and the
      // old narrow maps keep two)
      const extra = W >= 26000 ? 3 : 2;
      const span = centre.half + 200;
      // (where its foot is crowded by a hill, a smaller lake, then one a little further out - seed 11's
      // feet each had a hill on them, and neither lake was laid)
      const reaches = [{ x0: centre.x - span - 1500, x1: centre.x - span, out: -1 }, { x0: centre.x + span, x1: centre.x + span + 1500, out: 1 }];
      if (extra > 2) reaches.push(wilds[0]);
      const clear = (x, half) => mountains.every((m) => Math.abs(x - m.x) > m.half + half + 160)
        && hills.every((hl) => Math.abs(x - hl.x) > hl.half * 0.6 + half)
        && lakes.every((l) => Math.abs(x - l.x) > l.half + half + 400)
        && sites.every((s) => x + half + 200 < s.x0 || x - half - 200 > s.x1);
      // (FIVE MOUNTAINS: the two at the centre's feet are the user's WIDE lakes, each filling its inner gap -
      // the gap's middle, its breadth over a third of the gap, between the centre and its inner neighbour)
      if (five) {
        for (const d of [-1, 1]) {
          const x = Math.round(cx + d * (five.reach + five.gap / 2)), half = Math.round(five.gap * 0.4);   // (its rims - 1.25 of its half - on the two mountains' feet: a narrower bowl left a strip of low valley outside its rim, and the water read perched over it, s3)
          lakes.push({ x, half, depth: Math.round(70 + crest(50 + d) * 15), added: true, wide: true });
        }
        reaches.splice(0, 2);
      }
      reaches.forEach((r0, k) => {
        const want = Math.round(150 + crest(40 + k) * 200), depth = Math.round(55 + crest(50 + k) * 15);
        const tries = [];
        for (const more of r0.out ? [0, 900] : [0]) for (let half = want; half >= 120; half = half > 120 && half - 40 < 120 ? 120 : half - 40) {
          tries.push({ r: r0.out < 0 ? { x0: r0.x0 - more, x1: r0.x1 } : { x0: r0.x0, x1: r0.x1 + more }, half });
          if (half === 120) break;
        }
        for (const { r, half } of tries) {
          let laid = false;
          for (let t = 0; t < 24 && !laid; t += 1) {
            const x = Math.round(r.x0 + (r.x1 - r.x0) * (0.5 + (t % 2 ? -1 : 1) * Math.ceil(t / 2) * 0.04));
            if (x - half < r.x0 + 100 || x + half > r.x1 - 100 || !clear(x, half)) continue;
            lakes.push({ x, half, depth: Math.round(depth * Math.min(1, 0.4 + half / want * 0.6)), added: true });
            laid = true;
          }
          if (laid) break;
        }
      });
      // (the user's 2026-12-06 ruling: mountains and lakes spawn INTERCHANGEABLY - a slot with
      // room holds either, and no lake is squeezed out by a kept range. A reach its mountain
      // took hands its lake on to the next free stretch of wild, trying each in turn.)
      let laidCount = lakes.filter((l) => l.added).length;
      for (let w = 0; w < wilds.length && laidCount < extra; w += 1) {
        const zone = wilds[w];
        for (let half = 350; half >= 120 && laidCount < extra; half -= 60) {
          for (let t = 0; t < 24; t += 1) {
            const x = Math.round(zone.x0 + (zone.x1 - zone.x0) * (0.5 + (t % 2 ? -1 : 1) * Math.ceil(t / 2) * 0.04));
            if (x - half < zone.x0 + 150 || x + half > zone.x1 - 150 || !clear(x, half)) continue;
            lakes.push({ x, half, depth: Math.round(55 + crest(60 + w) * 15), added: true });
            laidCount += 1; break;
          }
        }
      }
    }
    // Pockets of flat land in the wild, good ground for a city, a farm or both: the valley floors
    // above, and on a broad mountain now and then a bench, a flat shelf partway up one flank.
    // (drawn from hashes, so the layout's random sequence is unchanged)
    mountains.forEach((m, index) => {
      if (m.half < 380 || m.height < 450 || m.mesa || roll(index, 7) < 0.4) return;
      const side = roll(index, 8) < 0.5 ? -1 : 1, mid = m.x + side * m.half * (0.45 + roll(index, 9) * 0.15), width = Math.min(320, m.half * (0.5 + roll(index, 10) * 0.2));
      pockets.push({ kind: 'bench', x0: Math.round(mid - width / 2), x1: Math.round(mid + width / 2), shoulder: 90 });
    });
    // (a pocket keeps clear of every lake's shore - a river flat of all but its own channels - and
    // of the sites)
    for (const p of pockets) {
      const wet = lakes.filter((l) => !(p.kind === 'river' && l.river && l.x > p.x0 && l.x < p.x1));
      for (const [a, b] of [...wet.map((l) => [l.x - l.half * 1.25 - 40, l.x + l.half * 1.25 + 40]), ...sites.map((s) => [s.x0, s.x1])]) {
        if (b < p.x0 || a > p.x1) continue;
        if ((a + b) / 2 < (p.x0 + p.x1) / 2) p.x0 = Math.ceil(b); else p.x1 = Math.floor(a);
      }
    }
    for (let i = pockets.length - 1; i >= 0; i -= 1) if (pockets[i].x1 - pockets[i].x0 < 200) pockets.splice(i, 1);
    // (FIVE MOUNTAINS: the open country at each end now runs to the outer mountain's foot)
    const fe = five ? [Math.round(cx - five.reach - 2 * five.gap - 4 * five.half), Math.round(cx + five.reach + 2 * five.gap + 4 * five.half)] : [Math.round(flatL), Math.round(flatR)];
    if (five) delete five.xs;
    return { baseY, sites, wilds, mountains, hills, lakes, pockets, centre, flatEnd: fe, five };
  }

  // Surface height (row of the first ground cell) for every column.
  const GRADE_MARGIN = 5;   // degrees under the tanks' climb the slopes are laid at (see surfaceProfile)
  // (the land's OWN steepest grade, fixed: it was read from PW.tanks.MAX_SLOPE, so raising what a
  // tank climbs would have regraded every mountain to match - the tank's limit reshaping the land.
  // 43 is the value the 11-24 ruling laid the mountains at; a change here is a change to the land.)
  const LAND_SLOPE = 43;
  function surfaceProfile(world, layout, seed) {
    const W = world.width;
    const surface = new Float32Array(W);
    const hills = [PW.createNoise1D(seed + 11, 2400), PW.createNoise1D(seed + 12, 900),
      PW.createNoise1D(seed + 13, 260), PW.createNoise1D(seed + 14, 70), PW.createNoise1D(seed + 15, 22)];
    const ridge = PW.createNoise1D(seed + 21, 140);
    const ridgeFine = PW.createNoise1D(seed + 22, 36);
    const crags = PW.createNoise1D(seed + 23, 26), bands = PW.createNoise1D(seed + 24, 300);
    const raw = new Float32Array(W);
    // How far up its mountain each column stands (0 at the foot, 1 at the summit): bare rock and
    // boulders gather near the tops (see fillStrata and the vegetation's rocks).
    const relief = layout.relief = new Float32Array(W);
    // How much mountain stands over each column: the massif's body runs from the surface down to
    // the ground the mountain was raised on (its foot line). The rock in that body is one rock
    // mass, not country strata (the renderer draws it as such).
    const liftSum = new Float32Array(W);
    // (two peaks meet in a rounded saddle, not a notch: a smooth maximum, its rounding shrinking
    // to nothing towards their feet)
    const smax = (a, b) => {
      const k = Math.min(70, 0.5 * Math.min(a, b));
      if (k <= 0) return Math.max(a, b);
      const h = Math.max(k - Math.abs(a - b), 0) / k;
      return Math.max(a, b) + h * h * k / 4;
    };
    // N133 (the user's, 2026-11-24): the map is a valley - its two ends stand higher than its centre,
    // the land falling gently all the way in from either end - and the country rolls more: long
    // swells and hills all through, more height to them, never a full mountain and never a slope a
    // man or a hull balks at (the grade limit below holds every column to LAND_GRADE off the
    // mountains). The sites' levels follow the valley down.
    // The world's shape (the user's pick of 2026-12-06, from their sketch): a long flat floor
    // through the middle 45% of the map, carrying the centre mountain and the lakes; a steady
    // slope over the next 20% a side; and a steep edge wall over the outer 7.5%, the rim topping
    // out sci(1332) rows - 666 at the game scale - over the floor. The rim band is cliff country
    // (see gradeAt and the hills' damping): the walls stand instead of being combed down to
    // rolling-country grade.
    // (the user's revision, 2026-12-06 evening: the edges steeper and higher, the map
    // sandwiched between two mountains - the mid slope hands over at 300 game rows, and the
    // rim wall climbs another 410 over the outer 6% a side, its top at game row 182, the
    // centre peak keeping row 150 and the crown. The wall's flank averages ~45 degrees:
    // cliff country under the valley-wall rule, exempt from the grade comb below.)
    const MID_RISE = 600, RIM_RISE = 820;   // (old-grid rows: 300 and 410 at the game scale)
    const RIM_FROM = 0.88;                  // (the wall takes the outer 6% a side)
    const valley = layout.valley = (x) => {
      const u = Math.abs(2 * x / (W - 1) - 1);
      if (u <= 0.45) return 0;
      if (u <= RIM_FROM) { const t = (u - 0.45) / (RIM_FROM - 0.45); return MID_RISE * t * t * (3 - 2 * t); }
      return MID_RISE + RIM_RISE * Math.pow((u - RIM_FROM) / (1 - RIM_FROM), 1.45);
    };
    // (how deep into the rim band a column stands: 0 off it, 1 at the map's edge)
    const rimT = (x) => { const u = Math.abs(2 * x / (W - 1) - 1); return u <= RIM_FROM ? 0 : (u - RIM_FROM) / (1 - RIM_FROM); };
    layout.rimT = rimT;
    if (!layout.valleyLevels) { layout.valleyLevels = true; for (const site of layout.sites) site.level = Math.round(site.level - valley((site.x0 + site.x1) / 2)); }
    for (let x = 0; x < W; x += 1) {
      // (N133: the land's own rise and fall gradual - the short swells and the fine roughness
      // that made steps a man or a hull balks at stay small; the long swells carry the height)
      // (over the rim band the rolling hills fade out - cliffs don't roll, and no swell may eat
      // the sci(300) of air the rim tops are promised)
      const rimDamp = 1 - 0.9 * smooth(rimT(x));
      let y = layout.baseY - valley(x)
        - (hills[0](x) * 190 + hills[1](x) * 130 + hills[2](x) * 28 + hills[3](x) * 5 + hills[4](x) * 1) * rimDamp;
      for (const m of layout.mountains) {
        let lift = 0;
        for (const peak of m.peaks) {
          const spread = x < peak.x ? peak.left : peak.right;
          const t = Math.abs(x - peak.x) / spread;
          if (t >= 1) continue;
          // A pyramid's flanks run straight (a little concave towards the foot); a foothill is
          // rounded.
          const f = peak.kind === 'pyramid' ? Math.pow(1 - t, peak.shape) : Math.pow(1 - smooth(t), peak.shape);
          lift = smax(lift, peak.height * f);
        }
        if (!lift) continue;
        // Mesas are cut flat near the top.
        if (m.mesa) lift = Math.min(lift, m.height * m.mesa + (lift - m.height * m.mesa) * 0.08);
        // Cliff bands on the upper flanks: the harder beds stand out as ledges over steep risers.
        const band = 34 + 12 * (bands(m.seed) + 1);
        const q = lift / band, terraced = band * (Math.floor(q) + Math.pow(q - Math.floor(q), 2.2));
        // (the centre peak holds its summit: terracing and roughness fade out over its top fifth,
        // so the realized peak lands at the user's row - the wear once left the rim walls above
        // it on two of three seeds - while its flanks keep the full treatment)
        const summitHold = m.centre ? smooth(Math.min(1, Math.max(0, (lift / m.height - 0.82) / 0.1))) : 0;
        lift += (terraced - lift) * 0.5 * smooth((lift / m.height - 0.3) / 0.3) * (1 - summitHold);
        // Rough, multi-scale edges; crags (sharp-crested knobs) more the higher up.
        const c = 1 - Math.abs(crags(x + m.seed));
        const rough = 1 + (ridge(x + m.seed) * 0.1 + ridgeFine(x - m.seed) * 0.04 + hills[4](x * 3 + m.seed) * 0.012
          + c * c * c * 0.05 * smooth(lift / m.height / 0.6)) * (1 - summitHold);
        y -= lift * rough;
        liftSum[x] += lift * rough;
        relief[x] = Math.max(relief[x], Math.min(1, lift / m.height));
      }
      // (N133: the ranges worn down to hills - long, rounded, country ground all through)
      for (const hl of layout.hills || []) {
        const t = Math.abs(x - hl.x) / hl.half;
        if (t < 1) y -= hl.height * Math.pow(1 - smooth(t), hl.peaks[0].shape);
      }
      // (the old edge-hill rise is folded into the shape's rim: the valley() above carries it)
      raw[x] = y;
    }
    // A pocket of flat land lies at the land's own height: a valley floor at the mean of the
    // ground over it, a bench at the height of the flank it is cut into. Its shoulders blend into
    // the land around over `shoulder` columns.
    for (const p of layout.pockets || []) {
      if (p.kind === 'valley') { let sum = 0; for (let x = p.x0; x <= p.x1; x += 1) sum += raw[x]; p.level = Math.round(sum / (p.x1 - p.x0 + 1)); }
      else p.level = Math.round(raw[(p.x0 + p.x1) >> 1]);
    }
    for (let x = 0; x < W; x += 1) {
      let y = raw[x];
      // Settlement sites are eased towards their level with smooth shoulders: bases flat, neutral
      // towns keeping a rolling relief their buildings are set into.
      for (const site of layout.sites) {
        const inside = Math.min(x - site.x0, site.x1 - x);
        const blend = smooth((inside + 260) / 260);
        if (blend > 0) { y = y + (site.level + hills[4](x) * 0.6 + siteRelief(site, x) - y) * blend; liftSum[x] *= 1 - blend; }
      }
      // (a pocket beside a site keeps its own level over the site's shoulder)
      for (const p of layout.pockets || []) {
        const blend = smooth((Math.min(x - p.x0, p.x1 - x) + p.shoulder) / p.shoulder);
        if (blend > 0) { y += (p.level + hills[4](x) * 0.6 - y) * blend; liftSum[x] *= 1 - blend; }
      }
      surface[x] = y;
    }
    // N133 (the user's): every slope one a tank can climb - the ground never rises or falls more
    // than GRADE a column, the crests worn down to it - and off the mountains the land no steeper
    // than LAND_GRADE (24 degrees: rolling country)
    // (the checklist, 2026-11-24: the mountains' sides to the tanks' own climb limit - what a man can
    // climb a tank can - PW.tanks.MAX_SLOPE. Laid at GRADE_MARGIN under it: the cells are whole rows,
    // and the rounding of a graded line adds up to a row in any stretch - laid at the limit less one
    // degree it measured 45 over eight columns, past what a tank climbs)
    const TANK_SLOPE = LAND_SLOPE;
    const GRADE = Math.tan((TANK_SLOPE - GRADE_MARGIN) * Math.PI / 180), LAND_GRADE = 0.45;
    // (the rim band grades as mountain country - its average flank is ~32 degrees, legal under
    // the valley-wall rule at the map's outer edges; rolling-country grade would comb the walls
    // flat, which is what buried the first mock's rim)
    // (the rim walls are cliff country - the user's "sandwiched between two mountains": their
    // flanks run ~45 degrees average, past what the mountain comb allows, legal at the map's
    // outer edges under the valley-wall rule. Tanks don't climb out of the world by design.)
    const CLIFF_GRADE = Math.tan(60 * Math.PI / 180);
    const gradeAt = (x) => (rimT(x) > 0 ? CLIFF_GRADE : relief[x] > 0.02 ? GRADE : LAND_GRADE);
    for (let x = 1; x < W; x += 1) { const g = gradeAt(x); if (surface[x] < surface[x - 1] - g) surface[x] = surface[x - 1] - g; }
    for (let x = W - 2; x >= 0; x -= 1) { const g = gradeAt(x); if (surface[x] < surface[x + 1] - g) surface[x] = surface[x + 1] - g; }
    for (let x = 0; x < W; x += 1) {
      let y = surface[x];
      for (const lake of layout.lakes) {
        const t = Math.abs(x - lake.x) / lake.half;
        if (t >= 1.25) continue;
        const bowl = t < 1 ? lake.depth * (1 - t * t) * (1 - 0.15 * t) : 0;
        // Raise a lip just outside the bowl so the water has a shore.
        const lip = t > 0.85 && t < 1.25 ? Math.sin((t - 0.85) / 0.4 * Math.PI) * 10 : 0;
        y += bowl - lip;
      }
      surface[x] = y;
    }
    // ...and PROVED to hold water while the surface is still clay: the fill's shore walk is
    // run here, on the carved profile, exactly as fillLakes will run it. A slot can roll onto
    // a steady downhill slope (seed 7's standard map, mid-map) where a fixed-depth bowl pours
    // straight over its downhill lip - zero-width basin, a dry record, no pump site, and a
    // farm reading 'by lake' off water that is not there. If the walk comes back narrower
    // than half the bowl, the bed is cut deeper by a step and walked again; a slot that still
    // holds nothing after three cuts gives its lake up - the wild keeps its valley, and no
    // dry record misleads a consumer.
    for (let i = layout.lakes.length - 1; i >= 0; i -= 1) {
      const lake = layout.lakes[i];
      const a = Math.max(1, Math.floor(lake.x - lake.half * 1.25)), b = Math.min(W - 2, Math.ceil(lake.x + lake.half * 1.25));
      let ok = false;
      // (the user's two WIDE lakes by the centre - turn 305 - are never given up: their gap tilts with the
      // valley, and they are cut deeper, round by round, till they hold)
      for (let round = 0; round < (lake.wide ? 9 : 4) && !ok; round += 1) {
        let rimL = Infinity, rimR = Infinity;
        for (let x = a; x < lake.x; x += 1) rimL = Math.min(rimL, surface[x]);
        for (let x = Math.ceil(lake.x); x <= b; x += 1) rimR = Math.min(rimR, surface[x]);
        const level = Math.round(Math.max(rimL, rimR)) + 4;
        let sL = Math.round(lake.x), sR = sL;
        while (sL > a && Math.round(surface[sL - 1]) > level) sL -= 1;
        while (sR < b && Math.round(surface[sR + 1]) > level) sR += 1;
        // (the user's 2026-12-07 evening find: a pond carved at a shelf's lip held its water
        // PERCHED - the waterline ~60 rows over the country past its rim, the rim a sheer dirt
        // face no grade could ever touch, since the waterline itself kept it wet-exempt, and
        // the supply lane crossed it in open air. A lake may not hold water more than a bank's
        // rise above the land beyond either rim: the perched side's lip is shaved, the water
        // re-levels down with the land, and a slot that cannot hold an unperched lake gives
        // its lake up like any other failure - the wild keeps its valley.)
        const outerHighAt = (o0, o1) => { let m = Infinity; for (let x = Math.max(1, o0); x <= Math.min(W - 2, o1); x += 4) m = Math.min(m, surface[x]); return m; };
        const oL = outerHighAt(a - 200, a), oR = outerHighAt(b, b + 200);
        let perched = 0;
        if (oL !== Infinity && oL - level > 24) perched |= 1;
        if (oR !== Infinity && oR - level > 24) perched |= 2;
        if (sR - sL >= lake.half * 0.5 && !perched) { ok = true; break; }
        if (perched) for (const side of [1, 2]) {
          if (!(perched & side)) continue;
          const outer = side === 1 ? oL : oR;
          const x0 = side === 1 ? a : Math.round(lake.x + lake.half * 0.6);
          const x1 = side === 1 ? Math.round(lake.x - lake.half * 0.6) : b;
          for (let x = Math.max(1, x0); x <= Math.min(W - 2, x1); x += 1) surface[x] = Math.max(surface[x], outer - 8);
        }
        if (sR - sL < lake.half * 0.5) for (let x = a; x <= b; x += 1) {
          const t = Math.abs(x - lake.x) / lake.half;
          if (t < 1) surface[x] += 30 * (1 - t * t);
        }
      }
      if (!ok) layout.lakes.splice(i, 1);
    }
    // The massif foot line: below it the ground is country strata again. (Lakes may carve into a
    // massif's flank; their bowls stay inside the rock mass, so the foot line ignores them.)
    const massifBottom = layout.massifBottom = new Int32Array(W);
    for (let x = 0; x < W; x += 1) massifBottom[x] = Math.round(surface[x] + (liftSum[x] > 24 ? liftSum[x] : 0));
    return surface;
  }

  // Smooth low-resolution field in [0, 1] sampled with bilinear interpolation (16-cell lattice).
  function createField(world, seed, period) {
    const cols = (world.width >> 4) + 2, rows = (world.height >> 4) + 2;
    const field = new Float32Array(cols * rows);
    const noise = PW.createNoise2D(seed, period);
    const fine = PW.createNoise2D(seed + 1, period / 3);
    for (let y = 0; y < rows; y += 1) {
      for (let x = 0; x < cols; x += 1) {
        field[y * cols + x] = Math.max(0, Math.min(1, 0.5 + noise(x, y) * 0.42 + fine(x, y) * 0.2));
      }
    }
    const rowValues = new Float32Array(cols);
    let cachedRow = -1;
    // (N8: each column's lattice cell and smoothed weight worked out once, not per sample - the
    // strata fill samples every cell of the map; the same numbers, so the same world)
    const colIndex = new Int32Array(world.width), colWeight = new Float64Array(world.width);
    for (let x = 0; x < world.width; x += 1) {
      const fx = x / 16, ix = fx | 0, t = fx - ix;
      colIndex[x] = ix; colWeight[x] = t * t * (3 - 2 * t);
    }
    return {
      // Prepare interpolation along a row, then sample(x) is cheap.
      row(y) {
        if (y === cachedRow) return;
        cachedRow = y;
        const fy = y / 16, iy = Math.min(rows - 2, fy | 0), t = fy - iy, s = t * t * (3 - 2 * t);
        const a = iy * cols, b = a + cols;
        for (let i = 0; i < cols; i += 1) rowValues[i] = field[a + i] + (field[b + i] - field[a + i]) * s;
      },
      sample(x) {
        const ix = colIndex[x];
        return rowValues[ix] + (rowValues[ix + 1] - rowValues[ix]) * colWeight[x];
      },
    };
  }

  // Subsoil country: brown earth, pale yellow loess or red laterite in broad belts across the map,
  // each blending into the next over a few hundred columns. Kept as each column's tint of the
  // subsoil's colours (r g b in 1/256) and its loess and laterite shares.
  const LOESS = [1.3, 1.3, 1.24], LATERITE = [1.2, 0.88, 0.84];
  function soilProvinces(world, seed, layout) {
    const W = world.width, belt = PW.createNoise1D(seed + 51, 2200);
    const tint = new Uint16Array(W * 3), loess = new Float32Array(W), laterite = new Float32Array(W);
    const relief = (layout && layout.relief) || null;
    for (let x = 0; x < W; x += 1) {
      const v = belt(x);
      // The belts are lowland soils: they fade off a mountain's flanks (the thin soil up there is
      // plain weathered rock earth, never a red or yellow stripe across the massif).
      const lowland = relief ? 1 - smooth((relief[x] - 0.08) / 0.3) : 1;
      loess[x] = smooth((v - 0.18) / 0.3) * lowland;
      laterite[x] = smooth((-v - 0.18) / 0.3) * lowland;
      for (let c = 0; c < 3; c += 1) tint[x * 3 + c] = Math.round(256 * (1 + (LOESS[c] - 1) * loess[x] + (LATERITE[c] - 1) * laterite[x]));
    }
    return { tint, loess, laterite };
  }

  function fillStrata(world, layout, surface, seed) {
    const { width: W, height: H, mat } = world;
    const { laterite } = world.soil;
    const variants = createField(world, seed + 31, 6);
    const lenses = createField(world, seed + 35, 4);
    const topsoilNoise = PW.createNoise1D(seed + 41, 90);
    const soilNoise = PW.createNoise1D(seed + 42, 420);
    const soilFine = PW.createNoise1D(seed + 43, 60);
    const stoneNoise = PW.createNoise1D(seed + 44, 700);
    const stoneFine = PW.createNoise1D(seed + 46, 45);
    const bedrockNoise = PW.createNoise1D(seed + 45, 50);
    const outcrops = PW.createNoise1D(seed + 47, 160), turf = PW.createNoise1D(seed + 48, 26);
    const foot = PW.createNoise1D(seed + 49, 18);
    const top = new Int32Array(W);
    const soilEnd = new Int32Array(W), stoneStart = new Int32Array(W), grassEnd = new Int32Array(W),
      topsoilEnd = new Int32Array(W), bedrockStart = new Int32Array(W), ragged = new Float32Array(W), keeps = new Float32Array(W);
    // The topsoil's foot is not a clean line: it waves, and tongues of dark topsoil reach down into
    // the subsoil along old root and worm channels, leaning a little, narrowing to a point (one
    // every 22 columns or so, two in three places). Now and then a krotovina, an old burrow filled
    // with topsoil, sits in the subsoil below. Under red laterite the boundary is sharper (short
    // tongues); on thin soil there are fewer and shorter ones.
    const TONGUE = 22, BURROW = 76;
    const tongueAt = (x, y) => {
      const cell = (x / TONGUE) | 0, h = PW.hash2(cell, seed ^ 0x70e);
      if (h % 3 === 0) return false;
      const c = Math.min(W - 1, cell * TONGUE + 6 + (h >>> 4) % 10);
      const depth = (5 + (h >>> 8) % 11) * keeps[c] * (1 - 0.65 * laterite[c]);
      const t = (y - topsoilEnd[c]) / depth;
      if (!(t >= 0 && t < 1)) return false;
      const w = 1.5 + ((h >>> 12) % 5) * 0.6, lean = (((h >>> 16) % 9) - 4) * 0.12;
      return Math.abs(x - c - lean * (y - topsoilEnd[c])) < w * Math.pow(1 - t, 0.7) + 0.3;
    };
    const burrowAt = (x, y) => {
      const cell = (x / BURROW) | 0, h = PW.hash2(cell, seed ^ 0xb0e);
      if (h % 3) return false;
      const c = Math.min(W - 1, cell * BURROW + 12 + (h >>> 4) % 50);
      if (keeps[c] < 0.6) return false;
      const dx = (x - c) / (2 + (h >>> 10) % 3), dy = (y - topsoilEnd[c] - 8 - (h >>> 14) % 22) / (1.6 + ((h >>> 20) % 3) * 0.5);
      return dx * dx + dy * dy < 1;
    };
    // The lie of the land: steepness averaged over 40 columns either way. Soil and rock follow it,
    // not every step of the surface, so a cliff does not drag a seam of soil and stone down
    // through the ground under it: the soil mantle thins smoothly towards steep ground until bare
    // rock crops out on the faces, and stays deep on the flats.
    const LIE = 40, lie = new Float32Array(W), climb = new Float64Array(W + 1);
    for (let x = 0; x < W; x += 1) climb[x + 1] = climb[x] + Math.abs(surface[Math.min(W - 1, x + 1)] - surface[x]);
    for (let x = 0; x < W; x += 1) {
      const a = Math.max(0, x - LIE), b = Math.min(W - 1, x + LIE);
      lie[x] = (climb[b + 1] - climb[a]) / (b - a + 1);
    }
    for (let x = 0; x < W; x += 1) {
      const surfaceRow = Math.max(4, Math.min(H - 60, Math.round(surface[x])));
      top[x] = surfaceRow;
      const slope = Math.abs(surface[Math.min(W - 1, x + 3)] - surface[Math.max(0, x - 3)]) / 6;
      const altitude = layout.baseY - surfaceRow;   // positive above the base line
      // How much of a full soil profile the ground here keeps: all of it on flats, little on steep
      // or high ground, and here and there less (rock outcrops on a slope).
      // (forest still roots on a 45° mountainside; the soil only gives out on cliffs and summits)
      let keep = Math.min(1, Math.max(0.05, 1.3 - lie[x] * 0.6));
      keep *= 1 - Math.min(0.6, Math.max(0, altitude - 380) / 800);
      // (the upper third of a mountain is bare rock)
      if (layout.relief) keep = Math.max(0.03, keep * (1 - 0.92 * smooth((layout.relief[x] - 0.6) / 0.25)));
      if (lie[x] > 0.7) keep *= Math.min(1, Math.max(0.2, 0.9 + outcrops(x) * 0.5));
      keeps[x] = keep;
      const topsoil = Math.max(0, Math.round((14 + topsoilNoise(x) * 7 + foot(x) * 2.2) * keep));
      // Grass needs soil to root in and ground not too steep (it thins out on steep slopes).
      // (on a steep slope the turf breaks into patches with bare soil between, never column by column)
      const bare = slope > 1.4 && turf(x) < (slope - 1.4) * 4 - 0.5;
      const grass = topsoil < 2 || slope > 1.7 || altitude > 600 || bare ? 0 : 3 + (PW.hash2(x, 7) & 1);
      // (where almost nothing holds, nothing does: bare rock)
      const soil = keep < 0.12 ? 0 : Math.round((150 + soilNoise(x) * 70 + soilFine(x) * 16) * keep);
      grassEnd[x] = surfaceRow + grass;
      topsoilEnd[x] = grassEnd[x] + topsoil;
      soilEnd[x] = topsoilEnd[x] + soil;
      stoneStart[x] = soilEnd[x] + Math.round((110 + stoneNoise(x) * 90 + stoneFine(x) * 18) * keep);
      ragged[x] = 0.15 + 0.85 * keep;     // the soil-rock boundary's raggedness, less where it is shallow
      bedrockStart[x] = H - 26 - Math.round((bedrockNoise(x) + 1) * 8);
    }
    // Fill row by row so the smooth fields interpolate along rows.
    let firstRow = H;
    for (let x = 0; x < W; x += 1) firstRow = Math.min(firstRow, top[x]);
    for (let y = firstRow; y < H; y += 1) {
      variants.row(y);
      lenses.row(y);
      const rowOffset = y * W;
      for (let x = 0; x < W; x += 1) {
        if (y < top[x]) continue;
        let id;
        if (y >= bedrockStart[x]) id = M.BEDROCK;
        else if (y < grassEnd[x]) id = M.GRASS;
        else if (y < topsoilEnd[x]) id = M.TOPSOIL;
        else if (y < soilEnd[x]) id = y < topsoilEnd[x] + 40 && (tongueAt(x, y) || burrowAt(x, y)) ? M.TOPSOIL : M.SOIL;
        else {
          // Soil gives way to stone through clay and gravel lenses with a ragged boundary.
          const lens = lenses.sample(x);
          const edge = Math.max(soilEnd[x], stoneStart[x] + Math.round((lens - 0.5) * 120 * ragged[x]));
          if (y >= edge) id = lens > 0.86 ? M.GRAVEL : M.STONE;
          else id = lens < 0.2 ? M.CLAY : lens > 0.84 ? M.GRAVEL : M.SOIL;
        }
        // Variant: smooth patches with a hashed dither at the patch edges.
        const v = variants.sample(x) * 4 + ((PW.hash2(x, y) & 255) / 255 - 0.5) * 0.6;
        const variant = v < 1 ? 0 : v < 2 ? 1 : v < 3 ? 2 : 3;
        mat[rowOffset + x] = id | variant << 6;
      }
    }
    return top;
  }

  // Scree: rock falls off a bare rock wall and piles up at its foot at the angle of repose (about 32°),
  // banked against the lower part of the face and spreading out over the ground below, as under
  // the walls of a mountain valley. Only in the wild land, never on a settlement site. Updates the
  // surface and top rows; returns the scree aprons.
  const REPOSE = 0.62;
  function scree(world, layout, surface, top, seed) {
    const { mat, width: W, height: H } = world;
    const grain = PW.createNoise1D(seed + 61, 9);
    const wild = (x) => layout.sites.every((s) => x < s.x0 - 320 || x > s.x1 + 320);
    // (scree never runs into a lake: it stops at the shore)
    const wet = (x) => layout.lakes.some((l) => Math.abs(x - l.x) < l.half * 1.1);
    // Faces are found on the land as it was, so an apron's own toe is never taken for a cliff.
    const land = Float32Array.from(surface);
    const steep = (x) => (land[Math.min(W - 1, x + 3)] - land[Math.max(0, x - 3)]) / 6;
    const aprons = [];
    for (const dir of [1, -1]) {
      // A face falling away towards `dir`: a run of columns steeper than about 55°.
      for (let x = 4; x < W - 4; x += 1) {
        const fx = dir > 0 ? x : W - 1 - x;
        // (a bare rock wall: steeper than about 60°, where no soil holds)
        if (steep(fx) * dir < 1.8) continue;
        let foot = fx;
        while (foot > 3 && foot < W - 4 && steep(foot + dir) * dir >= 1.8) foot += dir;
        const head = fx, drop = land[foot] - land[head];
        x += Math.abs(foot - fx);
        if (drop < 60 || !wild(head) || !wild(foot) || wet(foot)) continue;
        // The apron: banked against the face up to its crest, its surface falling away at the
        // angle of repose, and thinning out to nothing at its toe (as much rock as the face shed).
        const rise = Math.min(drop * 0.3, 60), reach = Math.min(140, rise / REPOSE * 1.6);
        const crest = land[foot] - rise;
        let filled = 0;
        for (let k = -Math.abs(foot - head); k < reach; k += 1) {
          const cx = foot + dir * k;
          if (cx < 2 || cx > W - 3 || !wild(cx) || wet(cx)) break;
          const cap = k <= 0 ? Infinity : rise * Math.pow(1 - k / reach, 1.6);
          if (cap < 1) break;
          const apron = Math.max(crest + k * REPOSE + grain(cx) * 2.5, surface[cx] - cap);
          if (apron >= surface[cx] - 0.5) continue;
          const from = Math.max(4, Math.round(apron)), to = Math.round(surface[cx]);
          for (let y = from; y < to && y < H - 40; y += 1) {
            // Coarse rock under a skin of finer gravel; the odd block of stone in it.
            const block = (PW.hash2(cx >> 2, y >> 2) & 15) === 0;
            mat[y * W + cx] = (block ? M.STONE : M.GRAVEL) | (PW.hash2(cx, y) & 3) << 6;
          }
          // (the turf it buried is old topsoil now)
          for (let y = to; y < to + 5 && y < H - 40; y += 1) if ((mat[y * W + cx] & 63) === M.GRASS) mat[y * W + cx] = M.TOPSOIL | (mat[y * W + cx] & 0xc0);
          surface[cx] = from; top[cx] = from;
          filled += 1;
        }
        if (filled) aprons.push({ x0: Math.min(foot, foot + dir * filled), x1: Math.max(foot, foot + dir * filled), dir });
      }
    }
    return aprons;
  }

  // N133: what the scree and the talus banked up is held to the land's grade as well - any crest
  // left steeper than a tank climbs is cut back to it (lakes' bowls and shores aside)
  function gradeCut(world, layout, surface, top) {
    const { mat, width: W } = world, G = Math.tan((LAND_SLOPE - GRADE_MARGIN) * Math.PI / 180);
    // (an added lake's banks are land, graded like the rest - left alone, seed 11's had a seven-row
    // step a tank could not climb out of the shallows by)
    // (the user's 2026-12-07 evening find: the old span-radius exemption - half x 1.3 - also
    // spared a lake's DRY OUTER BANK, and nothing ever graded it. Wet is now what actually holds
    // water: a column with WATER at its surface, dilated a few columns so the waterline's own
    // edge is never undercut; the carved bowl keeps its depth, dry banks grade like all land.)
    const wetCol = new Uint8Array(W);
    for (let x = 0; x < W; x += 1) {
      const g = Math.max(1, Math.round(surface[x]));
      for (let y = Math.max(0, g - 2); y < Math.min(world.height - 1, g + 6); y += 1) {
        if ((mat[y * W + x] & 63) === M.WATER) { wetCol[x] = 1; break; }
      }
    }
    const MARGIN = Math.max(1, Math.round(8 / ((PW.SCALE && PW.SCALE.k) || 1)));
    const wetNear = new Uint8Array(W);
    for (let x = 0; x < W; x += 1) if (wetCol[x]) for (let k = Math.max(0, x - MARGIN); k <= Math.min(W - 1, x + MARGIN); k += 1) wetNear[k] = 1;
    const wet = (x) => !!wetNear[x];
    const lim = Float32Array.from(surface);
    for (let x = 1; x < W; x += 1) if (!wet(x) && lim[x] < lim[x - 1] - G) lim[x] = lim[x - 1] - G;
    for (let x = W - 2; x >= 0; x -= 1) if (!wet(x) && lim[x] < lim[x + 1] - G) lim[x] = lim[x + 1] - G;
    for (let x = 0; x < W; x += 1) {
      const to = Math.round(lim[x]);
      if (to <= Math.round(surface[x])) continue;
      for (let y = Math.max(0, Math.round(surface[x])); y < to; y += 1) mat[y * W + x] = M.AIR;
      surface[x] = to; top[x] = to;
    }
  }
  // Talus: at the foot of every mountain, where its flank meets the flat, the rock it has shed
  // lies banked against the slope and spreads out over the ground below - coarse gravel with
  // blocks of stone in it, thickest at the break of slope and thinning out to nothing at its toe
  // (the mountains are rocky at their bases as well as at their tops). Returns the aprons.
  function talus(world, layout, surface, top, seed) {
    const { mat, width: W, height: H } = world;
    const grain = PW.createNoise1D(seed + 63, 11);
    const wild = (x) => layout.sites.every((s) => x < s.x0 - 320 || x > s.x1 + 320);
    const wet = (x) => layout.lakes.some((l) => Math.abs(x - l.x) < l.half * 1.15);
    const pocket = (x) => (layout.pockets || []).some((p) => x > p.x0 + 60 && x < p.x1 - 60);
    const slope = (x) => Math.abs(surface[Math.min(W - 1, x + 6)] - surface[Math.max(0, x - 6)]) / 12;
    const aprons = [];
    for (const m of layout.mountains) for (const peak of m.peaks) {
      if (peak.kind !== 'pyramid' || peak.height < 250) continue;
      for (const side of [-1, 1]) {
        const spread = side < 0 ? peak.left : peak.right;
        // The break of slope: the first column past the middle of the flank where the ground
        // flattens out.
        let foot = -1;
        for (let k = Math.round(spread * 0.55); k < spread * 1.35; k += 2) {
          const x = Math.round(peak.x + side * k);
          if (x < 8 || x > W - 9) break;
          if (slope(x) < 0.32) { foot = x; break; }
        }
        if (foot < 0 || !wild(foot) || wet(foot)) continue;
        const up = Math.min(70, spread * 0.12), out = Math.min(200, spread * 0.26);
        const thick = Math.max(10, Math.min(34, peak.height * 0.04));
        let x0 = foot, x1 = foot;
        for (let k = -Math.round(up); k <= out; k += 1) {
          const cx = foot + side * k;
          if (cx < 2 || cx > W - 3 || !wild(cx) || wet(cx) || pocket(cx)) continue;
          // (the base clamped at 0: k runs from -Math.round(up), and with a fractional `up` the
          // rounding overshoots it - pow(negative, 1.2) is NaN, and that NaN landed in surface[],
          // where it broke gradeCut's clamp chain (every NaN compare is false) and left the banked
          // step beside it standing past the land's 43 - seed 3's relocated range read 48)
          const t = k < 0 ? Math.pow(Math.max(0, 1 + k / up), 1.2) : Math.pow(Math.max(0, 1 - k / out), 1.6);
          const h = Math.round(thick * t * (0.85 + 0.3 * (grain(cx) * 0.5 + 0.5)));
          if (h < 1) continue;
          const to = Math.round(surface[cx]), from = Math.max(4, to - h);
          for (let y = from; y < to && y < H - 40; y += 1) {
            const block = (PW.hash2(cx >> 2, y >> 2) & 7) === 0;
            mat[y * W + cx] = (block ? M.STONE : M.GRAVEL) | (PW.hash2(cx, y) & 3) << 6;
          }
          for (let y = to; y < to + 5 && y < H - 40; y += 1) if ((mat[y * W + cx] & 63) === M.GRASS) mat[y * W + cx] = M.TOPSOIL | (mat[y * W + cx] & 0xc0);
          surface[cx] = from; top[cx] = from;
          x0 = Math.min(x0, cx); x1 = Math.max(x1, cx);
        }
        if (x1 > x0) aprons.push({ x0, x1, foot, dir: side });
      }
    }
    return aprons;
  }

  // Stamp an irregular blob of material (lenses, pockets, ore).
  function blob(world, cx, cy, radius, random, paint, squash = 0.6) {
    const lobes = Array.from({ length: 4 + random.int(0, 3) }, () => ({
      x: cx + random.range(-0.6, 0.6) * radius, y: cy + random.range(-0.4, 0.4) * radius * squash,
      r: radius * random.range(0.45, 0.85) }));
    const x0 = Math.floor(cx - radius * 1.6), x1 = Math.ceil(cx + radius * 1.6);
    const y0 = Math.floor(cy - radius * 1.2), y1 = Math.ceil(cy + radius * 1.2);
    for (let y = Math.max(0, y0); y <= Math.min(world.height - 1, y1); y += 1) {
      for (let x = Math.max(0, x0); x <= Math.min(world.width - 1, x1); x += 1) {
        let inside = 0;
        for (const lobe of lobes) {
          const d = Math.hypot(x - lobe.x, (y - lobe.y) / squash) / lobe.r;
          if (d < 1) inside = Math.max(inside, 1 - d);
        }
        if (inside > 0) paint(x, y, inside);
      }
    }
  }

  function addLenses(world, layout, top, random) {
    const { mat, width: W } = world;
    // Clay lenses and gravel pockets in the soil, stone outcrops deeper down.
    for (let i = 0, n = Math.round(240 * W / 16384); i < n; i += 1) {
      const x = random.int(60, W - 60);
      const depth = random.range(60, 900);
      const y = top[x] + depth;
      const kind = depth < 260 ? (random() < 0.6 ? M.CLAY : M.GRAVEL) : random() < 0.5 ? M.SOIL : M.CLAY;
      blob(world, x, y, random.range(14, 46), random, (px, py) => {
        // (lenses are features of the lying strata: none in the body of a massif)
        if (layout.massifBottom && py < layout.massifBottom[px]) return;
        const index = py * W + px;
        const id = mat[index] & 63;
        if (id === M.SOIL || id === M.STONE || id === M.CLAY || id === M.GRAVEL) mat[index] = kind | mat[index] & 0xc0;
      }, random.range(0.35, 0.6));
    }
  }

  // ---- HM ore veins ---------------------------------------------------------------------------------
  // Ore forms veins, not blobs: a jagged seam that runs at a slant for tens to hundreds of cells,
  // kinking along its strike, pinching and swelling, tapering to points, with thinner veinlets
  // splitting off it and a pale quartz selvage along its walls (amethyst-style colour zoning: pale
  // walls, lavender crystal, a deep purple core). Deposits sit in depth bands and grow with depth:
  // thin stringers under the surface, veins below them, wide lodes deeper still, and mother lodes
  // near the bedrock whose swells open into crystal-lined geodes.
  // Everything is crystal, never a blob. Ore cell variants: 0 pale selvage (quartz/chalcedony), 1 a
  // crystal's lit face, 2 its shadowed face, 3 a bright crystal tip. Seams show comb texture
  // (crystals growing from both walls to meet at a suture down the middle); lumps are faceted.
  // Besides seams, a deposit takes one of several natural forms (weights per band):
  //   geode    - an angular rock shell lined with crystal points growing into an open hollow,
  //   cluster  - broken, faceted lumps of ore gathered together (as boulders in a breccia),
  //   spray    - a starburst of long pointed crystal prisms radiating from one seed,
  //   lens     - a stratabound lens lying along the rock layers, pinching and swelling,
  //   breccia  - a steep chimney of broken, angular host rock cemented by ore, each fragment
  //              rimmed with pale selvage (crustiform banding).
  const ORE_TIERS = [
    { tier: 'stringer', depth: [300, 620], count: 12, spacing: 240, length: [50, 90], thick: [3, 6], generations: 1, stockwork: 0, geodes: 0,
      forms: { seam: 0.45, cluster: 0.3, spray: 0.25 } },
    { tier: 'vein', depth: [620, 1100], count: 10, spacing: 300, length: [90, 160], thick: [5, 10], generations: 2, stockwork: 3, geodes: 0.25,
      forms: { seam: 0.4, lens: 0.2, cluster: 0.15, geode: 0.15, spray: 0.1 } },
    { tier: 'lode', depth: [1100, 1650], count: 7, spacing: 380, length: [150, 250], thick: [9, 15], generations: 2, stockwork: 6, geodes: 0.6,
      forms: { seam: 0.3, breccia: 0.25, geode: 0.2, spray: 0.15, lens: 0.1 } },
    { tier: 'mother lode', depth: [1650, 2000], count: 3, spacing: 600, length: [220, 340], thick: [14, 22], generations: 3, stockwork: 10, geodes: 1,
      forms: { seam: 0.35, breccia: 0.3, geode: 0.25, spray: 0.1 } },
  ];
  const MIN_ORE = 20;
  function pickForm(spec, random) {
    if (!spec.forms) return 'seam';
    let roll = random(), last = 'seam';
    for (const [form, weight] of Object.entries(spec.forms)) { last = form; if ((roll -= weight) < 0) return form; }
    return last;
  }
  // A broken, angular outline round a centre: a polygon of `n` corners at jittered radii, with
  // straight edges between them. at(angle) gives the radius, facet(angle) the edge it falls on.
  function outline(random, R, n = random.int(5, 8)) {
    const phase = random.range(0, Math.PI * 2);
    const radii = Array.from({ length: n }, () => R * random.range(0.68, 1.1));
    const corner = (i) => { const a = phase + i / n * Math.PI * 2, r = radii[i % n]; return [Math.cos(a) * r, Math.sin(a) * r]; };
    const facet = (a) => Math.floor(((a - phase) / (Math.PI * 2) % 1 + 1) % 1 * n);
    const at = (a) => {
      const i = facet(a), p0 = corner(i), p1 = corner(i + 1);
      const ex = p1[0] - p0[0], ey = p1[1] - p0[1], dx = Math.cos(a), dy = Math.sin(a);
      const den = dx * ey - dy * ex;
      return Math.abs(den) < 1e-6 ? radii[i] : (p0[0] * ey - p0[1] * ex) / den;
    };
    // Outward normal of each edge, for lighting its facet.
    const normal = (i) => { const p0 = corner(i), p1 = corner(i + 1), ex = p1[0] - p0[0], ey = p1[1] - p0[1], l = Math.hypot(ex, ey) || 1; return [ey / l, -ex / l]; };
    return { at, facet, normal, n, max: R * 1.1 };
  }
  // Light falls from the upper left: how lit a face with outward normal (nx, ny) is (-1..1).
  const litBy = (nx, ny) => -(nx + ny) * Math.SQRT1_2;
  // A seam from (x, y) heading `angle` (radians, y down): its centre points with half-widths.
  // Each centre point also carries how far along its seam it is (s) and the seam's heading (a), for
  // the comb-texture crystals across it.
  function seam(random, x, y, angle, length, half0, generations, out) {
    const swell = PW.createNoise1D(random.int(1, 1e9), Math.max(5, length / 6));
    const rough = PW.createNoise1D(random.int(1, 1e9), 2.5);
    let a = angle, kink = random.int(5, 16);
    const splits = generations > 0 ? random.int(1, 2) + (length > 90 ? 1 : 0) : 0;
    const splitAt = Array.from({ length: splits }, () => random.int(Math.round(length * 0.15), Math.round(length * 0.8)));
    const s0 = random.range(0, 100);
    for (let s = 0; s < length; s += 1) {
      if ((kink -= 1) <= 0) { a = angle + random.range(-0.5, 0.5); kink = random.int(5, 16); }
      x += Math.cos(a); y += Math.sin(a);
      const t = s / length;
      const half = half0 * Math.pow(1 - t, 0.6) * (0.55 + 0.6 * (swell(s) * 0.5 + 0.5)) * (1 + rough(s) * 0.12);
      out.push({ x, y, half: Math.max(0.5, half), s: s0 + s, a });
      if (splitAt.includes(s)) {
        const side = random() < 0.5 ? 1 : -1;
        seam(random, x, y, a + side * random.range(0.35, 1.1), length * random.range(0.3, 0.6), Math.max(0.7, half * random.range(0.35, 0.6)), generations - 1, out);
      }
    }
  }
  // N125 (the user's, 2026-11-23): every deposit is the silhouette of a beast - a koi, a hawk, a
  // wolf, a bull or an eel - carved in the crystal and lit as a body in the round, its edges
  // broken and its sides terraced like cut stone, so that it reads as ore until it is looked at
  // closely. A beast is tapered capsules [x0, y0, r0, x1, y1, r1] on a body one long, facing +x,
  // y down, centred on the deposit; and an eye.
  const BEASTS = {
    koi: { eye: [0.3, -0.03], parts: [
      [-0.25, 0, 0.12, 0.18, 0, 0.16], [0.18, 0, 0.15, 0.36, 0.01, 0.09], [-0.25, 0, 0.11, -0.38, 0, 0.045],
      [-0.38, 0, 0.04, -0.5, -0.14, 0.06], [-0.38, 0, 0.04, -0.5, 0.13, 0.06], [-0.1, -0.13, 0.045, 0.12, -0.17, 0.025],
      [0.14, 0.1, 0.03, 0.05, 0.22, 0.045], [0.36, 0.03, 0.016, 0.45, 0.1, 0.01]] },
    hawk: { eye: [0.21, -0.03], parts: [
      [-0.14, 0.02, 0.07, 0.14, 0, 0.08], [0.14, -0.01, 0.065, 0.24, 0, 0.045], [0.24, 0, 0.03, 0.29, 0.045, 0.012],
      [-0.03, -0.04, 0.07, -0.26, -0.36, 0.035], [-0.26, -0.36, 0.035, -0.4, -0.42, 0.015],
      [0.04, -0.04, 0.065, 0.12, -0.42, 0.035], [0.12, -0.42, 0.035, 0.1, -0.5, 0.012],
      [-0.14, 0.03, 0.05, -0.36, 0.08, 0.085], [0.0, 0.08, 0.025, 0.05, 0.18, 0.015], [0.06, 0.08, 0.025, 0.12, 0.18, 0.015]] },
    wolf: { eye: [0.29, -0.11], parts: [
      [-0.24, 0, 0.1, 0.14, -0.02, 0.12], [0.14, -0.03, 0.09, 0.27, -0.1, 0.07], [0.27, -0.1, 0.05, 0.4, -0.06, 0.028],
      [0.25, -0.15, 0.03, 0.26, -0.24, 0.008], [0.21, -0.14, 0.03, 0.2, -0.22, 0.008],
      [0.12, 0.08, 0.04, 0.15, 0.3, 0.028], [0.05, 0.08, 0.04, 0.01, 0.3, 0.028],
      [-0.19, 0.06, 0.05, -0.24, 0.3, 0.028], [-0.12, 0.07, 0.04, -0.09, 0.3, 0.028], [-0.26, -0.03, 0.05, -0.46, 0.12, 0.045]] },
    bull: { eye: [0.27, 0.05], parts: [
      [-0.26, 0, 0.16, 0.12, -0.02, 0.19], [0.04, -0.13, 0.11, 0.1, -0.12, 0.1], [0.17, 0.02, 0.1, 0.32, 0.11, 0.07],
      [0.24, -0.05, 0.028, 0.36, -0.15, 0.012], [0.21, -0.05, 0.026, 0.19, -0.17, 0.01],
      [0.1, 0.12, 0.05, 0.12, 0.3, 0.04], [0.0, 0.12, 0.05, -0.02, 0.3, 0.04],
      [-0.2, 0.1, 0.06, -0.22, 0.3, 0.04], [-0.12, 0.1, 0.05, -0.1, 0.3, 0.04], [-0.3, -0.05, 0.022, -0.37, 0.17, 0.014]] },
    eel: { eye: [0.42, -0.02], parts: (() => {
      const out = [], at = (u) => [0.46 - u * 0.94, 0.11 * Math.sin(u * Math.PI * 2.6)], r = (u) => 0.055 * (1 - u * 0.8);
      for (let k = 0; k < 16; k += 1) { const a = at(k / 16), b = at((k + 1) / 16); out.push([a[0], a[1], r(k / 16), b[0], b[1], r((k + 1) / 16)]); }
      out.push([0.1, -0.06, 0.02, -0.3, -0.04, 0.012]);   // the fin along its back
      return out;
    })() },
  };
  const BEAST_KINDS = ['koi', 'hawk', 'wolf', 'bull', 'eel'];
  // The beast a deposit at (cx, cy) takes, its size by the ore the deposit was to hold (a beast
  // as big as the seam was long would hold ten times the ore): its field over its box. Drawn
  // from hashes, so the random sequence that lays the world is unchanged.
  function beastOf(world, cx, cy, length, thick, pad) {
    const h = (k) => (PW.hash2(Math.round(cx) * 7 + k, Math.round(cy) * 13 - k) & 4095) / 4095;
    const kind = BEAST_KINDS[Math.floor(h(1) * BEAST_KINDS.length) % BEAST_KINDS.length], B = BEASTS[kind];
    const L = Math.max(26, 2 * Math.sqrt(length * thick * 0.7));
    const flip = h(2) < 0.5 ? -1 : 1, rot = (h(3) - 0.5) * 1.1, c = Math.cos(rot), s = Math.sin(rot);
    const to = (u, v) => { const x = u * flip * L, y = v * L; return [cx + x * c - y * s, cy + x * s + y * c]; };
    const parts = B.parts.map(([u0, v0, r0, u1, v1, r1]) => { const a = to(u0, v0), b = to(u1, v1); return [a[0], a[1], r0 * L, b[0], b[1], r1 * L]; });
    // (veinlets run off it into the rock, as off any lode - the outline is not an animal's alone)
    const body = parts.length;
    for (let v = 0, n = 3 + Math.floor(h(9) * 4); v < n; v += 1) {
      const p = parts[Math.floor(h(10 + v) * body) % body], t = h(20 + v);
      const ax = p[0] + (p[3] - p[0]) * t, ay = p[1] + (p[4] - p[1]) * t, a = h(30 + v) * Math.PI * 2, len = L * (0.12 + h(40 + v) * 0.22);
      parts.push([ax, ay, 1.3, ax + Math.cos(a) * len, ay + Math.sin(a) * len, 0.45]);
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of parts) {
      x0 = Math.min(x0, p[0] - p[2], p[3] - p[5]); x1 = Math.max(x1, p[0] + p[2], p[3] + p[5]);
      y0 = Math.min(y0, p[1] - p[2], p[4] - p[5]); y1 = Math.max(y1, p[1] + p[2], p[4] + p[5]);
    }
    x0 = Math.max(1, Math.floor(x0) - pad); y0 = Math.max(1, Math.floor(y0) - pad);
    x1 = Math.min(world.width - 2, Math.ceil(x1) + pad); y1 = Math.min(world.height - 2, Math.ceil(y1) + pad);
    const w = x1 - x0 + 1, hgt = y1 - y0 + 1;
    const depth = new Float32Array(w * hgt).fill(-9);
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
      const px = x + 0.5, py = y + 0.5;
      let d = -9;
      for (const [ax, ay, ra, bx, by, rb] of parts) {
        const ex = bx - ax, ey = by - ay, ll = ex * ex + ey * ey || 1;
        const t = Math.max(0, Math.min(1, ((px - ax) * ex + (py - ay) * ey) / ll));
        const dd = ra + (rb - ra) * t - Math.hypot(px - ax - ex * t, py - ay - ey * t);
        if (dd > d) d = dd;
      }
      // (broken, crystalline edges: the outline is chipped, never a smooth curve)
      if (d > -2 && d < 2) d += ((PW.hash2(x, y) & 7) - 3.5) * 0.16;
      depth[(y - y0) * w + (x - x0)] = d;
    }
    // Lit as a body in the round from the upper left, and grown of crystal: its skin is a mosaic
    // of facets a few cells across, each tilted its own way off the body's curve (lit, shaded, a
    // bright edge where it catches the light) - from afar a lump of ore, close up a beast in the
    // stone. A pale rim, and the eye a pale glint.
    const art = new Int8Array(w * hgt).fill(-1);
    const [ex, ey] = to(B.eye[0], B.eye[1]);
    const facet = (x, y) => {
      const fx = x + ((PW.hash2(y >> 2, 91) & 3) - 1.5), fy = y + ((PW.hash2(x >> 2, 37) & 3) - 1.5);
      return PW.hash2(Math.floor(fx / 4), Math.floor(fy / 4));
    };
    for (let y = y0 + 1; y < y1; y += 1) for (let x = x0 + 1; x < x1; x += 1) {
      const k = (y - y0) * w + (x - x0), d = depth[k];
      if (d < 0) continue;
      const gx = depth[k + 1] - depth[k - 1], gy = depth[k + w] - depth[k - w], g = Math.hypot(gx, gy);
      const f = facet(x, y), tilt = ((f & 7) - 3.5) * 0.16;
      const lit = (g > 0.05 ? (gx + gy) * Math.SQRT1_2 / g : 0) * Math.min(1, g) + tilt;
      const edge = facet(x - 1, y) !== f || facet(x, y - 1) !== f;
      art[k] = d < 0.9 ? 0
        : Math.hypot(x + 0.5 - ex, y + 0.5 - ey) < Math.max(0.8, L * 0.012) ? 0
          : edge ? (lit > 0.15 ? 3 : 2)
            : lit > 0.1 ? 1 : 2;
    }
    return { kind, box: { x0, y0, x1, y1 }, w, h: hgt, depth, art, L };
  }
  function oreVein(world, cx, cy, spec, random) {
    const { mat, width: W, height: H } = world;
    const form = spec.form || pickForm(spec, random);
    const length = random.range(spec.length[0], spec.length[1]);
    const thick = random.range(spec.thick[0], spec.thick[1]);
    // Strike: 15-65 degrees from horizontal, falling either way.
    const angle = random.range(0.26, 1.13) * (random() < 0.5 ? 1 : -1);
    const points = [];     // circles along seams: { x, y, half, s (along), a (heading) }
    const lumps = [];      // faceted lumps: { x, y, o (outline), aspect, rot }
    const clasts = [];     // host rock fragments inside a breccia
    const prisms = [];     // crystal prisms: { x, y (base), a (axis), len, half }
    const shells = [];     // geodes: { x, y, o (outer outline), inner, teeth, tooth }
    const hollows = [];    // where seam geodes may open: { x, y, half }
    const rnd = (a, b) => random.range(a, b);
    if (form === 'seam') {
      seam(random, cx, cy, angle, length / 2, thick / 2, spec.generations, points);
      seam(random, cx, cy, angle + Math.PI, length / 2, thick / 2, spec.generations, points);
      // Stockwork: short veinlets criss-crossing the rock beside the main seam.
      for (let k = 0; k < spec.stockwork; k += 1) {
        const along = rnd(-0.4, 0.4) * length;
        const off = rnd(-1, 1) * thick * 2.2;
        seam(random, cx + Math.cos(angle) * along - Math.sin(angle) * off, cy + Math.sin(angle) * along + Math.cos(angle) * off,
          rnd(0, Math.PI * 2), rnd(8, 26), rnd(0.6, 1.3), 0, points);
      }
      hollows.push(...points);
    } else if (form === 'lens') {
      // Nearly level with the strata, long and thin, no branches.
      const a = rnd(-0.12, 0.12);
      seam(random, cx, cy, a, length * 0.65, thick * 0.34, 0, points);
      seam(random, cx, cy, a + Math.PI, length * 0.65, thick * 0.34, 0, points);
      hollows.push(...points);
    } else if (form === 'geode') {
      // An angular shell; crystal teeth about three cells apart point in to the open hollow.
      const R = thick * rnd(1.0, 1.4), inner = R * rnd(0.5, 0.62);
      const teeth = Math.max(7, Math.round(Math.PI * 2 * inner / 3.4));
      shells.push({ x: cx, y: cy, o: outline(random, R, random.int(6, 9)), inner, teeth, tooth: inner * rnd(0.38, 0.5), phase: rnd(0, 1) });
    } else if (form === 'cluster') {
      const spread = thick * rnd(1.8, 2.8);
      for (let k = random.int(4, 9); k > 0; k -= 1) {
        const a = rnd(0, Math.PI * 2), dist = spread * Math.sqrt(random());
        lumps.push({ x: cx + Math.cos(a) * dist, y: cy + Math.sin(a) * dist * 0.7, o: outline(random, thick * rnd(0.3, 0.62), random.int(4, 7)), aspect: rnd(0.75, 1.3), rot: rnd(0, Math.PI) });
      }
    } else if (form === 'spray') {
      // Long pointed prisms fanning out from one seed, like a stibnite or quartz spray.
      const main = rnd(0, Math.PI * 2), fan = rnd(1.6, Math.PI * 2), n = random.int(7, 14);
      for (let k = 0; k < n; k += 1) {
        const a = main + (k / (n - 1) - 0.5) * fan + rnd(-0.12, 0.12);
        prisms.push({ x: cx, y: cy, a, len: thick * rnd(1.3, 2.8), half: rnd(1.1, Math.max(1.3, Math.min(2.6, thick * 0.3))) });
      }
    } else {
      // Breccia pipe: a steep chimney with jagged, straight-sided walls, full of broken host rock.
      const a = Math.PI / 2 + rnd(-0.35, 0.35), half = thick * rnd(0.8, 1.1), L = length * 0.45;
      const knots = Array.from({ length: Math.ceil(L / 6) + 2 }, () => rnd(0.7, 1.12));
      const wall = (s) => { const u = (s + L / 2) / 6, i = Math.floor(u), t = u - i; return knots[i] * (1 - t) + knots[i + 1] * t; };
      for (let s = -L / 2; s <= L / 2; s += 1) {
        const taper = 1 - Math.pow(Math.abs(s) / (L / 2), 3);
        points.push({ x: cx + Math.cos(a) * s, y: cy + Math.sin(a) * s, half: Math.max(1, half * taper * wall(s)), s: s + L, a });
      }
      const count = Math.round(L * half / 34);
      for (let k = 0; k < count; k += 1) {
        const p = points[random.int(0, points.length - 1)];
        const r = rnd(1.6, Math.max(1.8, Math.min(6, p.half * 0.55)));
        const off = rnd(0, Math.max(0, p.half - r - 1)), oa = rnd(0, Math.PI * 2);
        clasts.push({ x: p.x + Math.cos(oa) * off, y: p.y + Math.sin(oa) * off, o: outline(random, r), aspect: rnd(0.7, 1.3), rot: rnd(0, Math.PI) });
      }
    }
    // Depth into the ore body for every cell (positive inside), and the size of the part each cell
    // belongs to (for the colour zoning).
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const grow = (x, y, r) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); y0 = Math.min(y0, y - r); y1 = Math.max(y1, y + r); };
    for (const p of points) grow(p.x, p.y, p.half);
    for (const l of lumps) grow(l.x, l.y, l.o.max * Math.max(l.aspect, 1 / l.aspect));
    for (const q of prisms) grow(q.x + Math.cos(q.a) * q.len / 2, q.y + Math.sin(q.a) * q.len / 2, q.len / 2 + q.half);
    for (const g of shells) grow(g.x, g.y, g.o.max);
    const pad = 4;
    x0 = Math.max(1, Math.floor(x0) - pad); y0 = Math.max(1, Math.floor(y0) - pad);
    x1 = Math.min(W - 2, Math.ceil(x1) + pad); y1 = Math.min(H - 2, Math.ceil(y1) + pad);
    let w = x1 - x0 + 1, h = y1 - y0 + 1;
    // (a vein asked for below the world's floor or off its edge has an empty box: there is no
    // vein - the caller sinks a sump instead. k1 seed 11's headframe sat deep enough after the
    // clearway's re-seats that its stringer landed past the bottom: 'Invalid typed array length')
    if (w <= 0 || h <= 0) return null;
    let depth = new Float32Array(w * h).fill(-9);
    const width = new Float32Array(w * h);   // half-width of the part each cell belongs to
    let near = new Int32Array(w * h).fill(-1);   // the seam point a cell belongs to
    // Variant decided by a part's own crystal geometry (-1: by comb texture; HOLLOW: open space).
    const HOLLOW = -2;
    let art = new Int8Array(w * h).fill(-1);
    const each = (cx0, cy0, r, fn) => {
      for (let y = Math.max(y0, Math.floor(cy0 - r)); y <= Math.min(y1, cy0 + r); y += 1) {
        for (let x = Math.max(x0, Math.floor(cx0 - r)); x <= Math.min(x1, cx0 + r); x += 1) fn(x, y, (y - y0) * w + (x - x0));
      }
    };
    points.forEach((p, index) => each(p.x, p.y, Math.ceil(p.half + 3), (x, y, k) => {
      const d = p.half - Math.hypot(x + 0.5 - p.x, y + 0.5 - p.y);
      if (d > depth[k]) { depth[k] = d; width[k] = p.half; near[k] = index; art[k] = -1; }
    }));
    // An outlined lump: distance inside its (rotated, stretched) outline, and the facet it is on.
    const local = (l, x, y) => {
      const dx = x + 0.5 - l.x, dy = y + 0.5 - l.y, c = Math.cos(l.rot), s = Math.sin(l.rot);
      return [(dx * c + dy * s) / l.aspect, (-dx * s + dy * c) * l.aspect];
    };
    const inside = (l, x, y) => { const [u, v] = local(l, x, y); return l.o.at(Math.atan2(v, u)) - Math.hypot(u, v); };
    for (const l of lumps) each(l.x, l.y, Math.ceil(l.o.max * Math.max(l.aspect, 1 / l.aspect) + 3), (x, y, k) => {
      const [u, v] = local(l, x, y), a = Math.atan2(v, u), d = l.o.at(a) - Math.hypot(u, v);
      if (d <= depth[k]) return;
      depth[k] = d; width[k] = l.o.max * 0.7;
      // Facets lit from the upper left, a pale rim, dark ridges where facets meet.
      const i = l.o.facet(a), [nx, ny] = l.o.normal(i), c = Math.cos(l.rot), s = Math.sin(l.rot);
      const lit = litBy(nx * c - ny * s, nx * s + ny * c);
      const ridge = l.o.facet(a + 0.9 / Math.max(1, Math.hypot(u, v))) !== i;
      art[k] = d < 0.9 ? 0 : ridge ? 2 : lit > 0.3 ? ((PW.hash2(x, y) % 9) === 0 ? 3 : 1) : lit < -0.25 ? 2 : (x + y) % 2 ? 1 : 2;
    });
    // Prisms: square-shouldered crystals that end in a point; one long face lit, the other in
    // shadow, the point bright.
    for (const q of prisms) {
      const ax = Math.cos(q.a), ay = Math.sin(q.a), point = q.half * 1.8;
      each(q.x + ax * q.len / 2, q.y + ay * q.len / 2, Math.ceil(q.len / 2 + q.half + 2), (x, y, k) => {
        const dx = x + 0.5 - q.x, dy = y + 0.5 - q.y, t = dx * ax + dy * ay, n = -dx * ay + dy * ax;
        if (t < -0.5 || t > q.len) return;
        const half = t > q.len - point ? q.half * (q.len - t) / point : q.half;
        const d = half - Math.abs(n);
        if (d <= depth[k] || d < 0) return;
        depth[k] = d; width[k] = q.half;
        const face = n < 0 ? [ay, -ax] : [-ay, ax];
        art[k] = t > q.len - point * 0.6 ? 3 : litBy(face[0], face[1]) > 0 ? 1 : 2;
      });
    }
    // Geodes: a pale shell, a dark band of crystal bases, then teeth pointing into the hollow.
    for (const g of shells) each(g.x, g.y, Math.ceil(g.o.max + 2), (x, y, k) => {
      const dx = x + 0.5 - g.x, dy = y + 0.5 - g.y, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      const d = g.o.at(a) - r;
      if (d < 0 || d <= depth[k]) return;
      depth[k] = d; width[k] = g.o.max;
      const u = ((a / (Math.PI * 2) * g.teeth + g.phase) % 1 + 1) % 1;
      const reach = g.inner - g.tooth * (1 - Math.abs(2 * u - 1));   // the hollow's edge, toothed
      if (r < reach) { art[k] = HOLLOW; return; }
      const tx = -Math.sin(a), ty = Math.cos(a), side = u < 0.5 ? -1 : 1;
      const lit = litBy(tx * side, ty * side) > 0;
      art[k] = d < 1.4 ? 0 : d < 2.4 ? 2 : r < reach + 1.2 && Math.abs(u - 0.5) < 0.22 ? 3 : lit ? 1 : 2;
    });
    const stamp = (l, field) => each(l.x, l.y, Math.ceil(l.o.max * Math.max(l.aspect, 1 / l.aspect) + 3), (x, y, k) => {
      const d = inside(l, x, y);
      if (d > field[k]) field[k] = d;
    });
    let rubble = clasts.length ? new Float32Array(w * h).fill(-9) : null;
    for (const c of clasts) stamp(c, rubble);
    // Comb texture across a seam: crystals 3.2 cells wide grow from both walls (interlocking) to a
    // suture down the middle; each is lit on one side and shaded on the other, with dark lines
    // between them and bright points at the suture.
    const comb = (k, x, y) => {
      const p = points[near[k]], d = depth[k], half = width[k];
      if (d < Math.min(1.1, half * 0.32)) return 0;
      const ca = Math.cos(p.a), sa = Math.sin(p.a), dx = x + 0.5 - p.x, dy = y + 0.5 - p.y;
      const along = p.s + dx * ca + dy * sa, side = -dx * sa + dy * ca >= 0 ? 1 : -1;
      // (crystals of uneven width: the boundaries wander a little)
      const wobble = 0.9 * Math.sin(along * 0.37 + side * 2.1) + 0.5 * Math.sin(along * 1.13 + side);
      const u = (((along + wobble + (side > 0 ? 1.6 : 0)) / 3.2) % 1 + 1) % 1;
      if (u < 0.1) return 2;
      if (half > 1.8 && d > half - 1.1 && Math.abs(u - 0.5) < 0.2) return 3;
      const lit = litBy(ca * (u < 0.5 ? -1 : 1), sa * (u < 0.5 ? -1 : 1)) > 0;
      return lit ? 1 : 2;
    };
    // Geodes: hollows in the widest swells, lined with crystal points.
    const geodes = [];
    if (spec.geodes > 0) {
      const wide = hollows.filter((p) => p.half >= 4.5).sort((a, b) => b.half - a.half);
      for (const p of wide) {
        if (geodes.length >= Math.ceil(spec.geodes * 3) || random() > spec.geodes) continue;
        if (geodes.some((g) => Math.hypot(g.x - p.x, g.y - p.y) < 30)) continue;
        const r = Math.min(p.half - 1.8, random.range(2.6, 6.5));
        geodes.push({ x: p.x, y: p.y, r, o: outline(random, r, random.int(5, 7)), teeth: Math.max(6, Math.round(r * 1.9)) });
      }
    }
    // A deposit that would hold almost no ore (it fell in a cave) is not laid at all.
    let would = 0;
    for (let y = y0; y <= y1; y += 1) for (let x = x0; x <= x1; x += 1) {
      const k = (y - y0) * w + (x - x0), id = mat[y * W + x] & 63;
      if (depth[k] >= 0 && art[k] !== HOLLOW && !(rubble && rubble[k] >= 0) && id !== M.BEDROCK && id !== M.AIR && id !== M.WATER) would += 1;
    }
    if (would < MIN_ORE) return null;
    // N125: the body laid is a beast's (the form above has spent its draws, so all round it the
    // world is laid as it always was); its geodes and rock fragments go with the form
    let beast = PW.ORE_BEASTS === false ? null : beastOf(world, cx, cy, length, thick, pad);
    if (beast) {
      // (a beast that would lie mostly in a cave's air keeps the form it was drawn as)
      let n = 0;
      const bx = beast.box;
      for (let y = bx.y0; y <= bx.y1 && n < MIN_ORE; y += 1) for (let x = bx.x0; x <= bx.x1; x += 1) {
        const k = (y - bx.y0) * beast.w + (x - bx.x0), id = mat[y * W + x] & 63;
        if (beast.depth[k] >= 0 && id !== M.BEDROCK && id !== M.AIR && id !== M.WATER) n += 1;
      }
      if (n < MIN_ORE) beast = null;
    }
    if (beast) {
      ({ x0, y0, x1, y1 } = beast.box);
      w = beast.w; h = beast.h; depth = beast.depth; art = beast.art;
      near = new Int32Array(w * h).fill(-1); rubble = null; geodes.length = 0;
    }
    let cells = 0;
    for (let y = y0; y <= y1; y += 1) {
      for (let x = x0; x <= x1; x += 1) {
        const k = (y - y0) * w + (x - x0), d = depth[k];
        if (d < -2.5) continue;
        const index = y * W + x;
        const id = mat[index] & 63;
        if (id === M.BEDROCK || id === M.AIR || id === M.WATER) continue;
        if (d < 0) {
          // Altered host rock: the vein sits in a hard seam even inside soft layers.
          if (id === M.SOIL || id === M.CLAY || id === M.GRAVEL || id === M.TOPSOIL) mat[index] = M.STONE | (mat[index] & 0xc0);
          continue;
        }
        // A breccia's fragments are broken host rock, each rimmed with pale selvage; a geode's
        // middle is open.
        const fragment = rubble ? rubble[k] : -9;
        if (fragment >= 0) { mat[index] = M.STONE | (PW.hash2(x >> 1, y >> 1) & 3) << 6; continue; }
        if (art[k] === HOLLOW) { mat[index] = M.AIR; continue; }
        let variant = art[k] >= 0 ? art[k] : near[k] >= 0 ? comb(k, x, y) : 1;
        if (fragment > -1.2) variant = 0;
        mat[index] = M.ORE | variant << 6;
        cells += 1;
      }
    }
    for (const g of geodes) {
      for (let y = Math.floor(g.y - g.r - 3); y <= g.y + g.r + 3; y += 1) {
        for (let x = Math.floor(g.x - g.r - 3); x <= g.x + g.r + 3; x += 1) {
          const dx = x + 0.5 - g.x, dy = y + 0.5 - g.y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
          const index = y * W + x;
          if ((mat[index] & 63) !== M.ORE) continue;
          // An angular hollow whose wall bristles with crystal points (sharp triangular teeth).
          const u = ((a / (Math.PI * 2) * g.teeth) % 1 + 1) % 1, edge = g.o.at(a);
          const teeth = 1.8 * (1 - Math.abs(2 * u - 1));
          if (d < edge - teeth) { mat[index] = M.AIR; cells -= 1; } else if (d < edge + 1.2) mat[index] = M.ORE | (Math.abs(u - 0.5) < 0.25 ? 3 : u < 0.5 ? 1 : 2) << 6;
        }
      }
    }
    const seamLike = !beast && (form === 'seam' || form === 'lens');
    return { x: Math.round(cx), y: Math.round(cy), radius: seamLike ? Math.round(thick / 2) : Math.round(Math.max(x1 - x0, y1 - y0) / 2 - pad),
      length: Math.round(beast ? beast.L : length), angle, form: beast ? beast.kind : form, shape: form, beast: !!beast,
      tier: spec.tier, amount: cells, geodes: geodes.length, box: { x0, y0, x1, y1 } };
  }

  function placeOreNodes(world, layout, top, random) {
    const W = world.width;
    const nodes = [];
    const tooClose = (x, y, gap) => nodes.some((n) => Math.hypot(n.x - x, n.y - y) < gap);
    const SCW = (PW.SCALE && PW.SCALE.world) || 1;
    const cutOn = SCW > 1 && (PW.BOTTOM_CUT_ROWS || 0) > 0;   // (the bottom cut: the ore keeps its cover and stays in the world - see the bands below)
    // Starter veins below each base core: a solid vein the starter workings reach.
    for (const site of [layout.sites[0], layout.sites[layout.sites.length - 1]]) {
      const coreX = site.side === 'left' ? site.x0 + 260 : site.x1 - 260;
      const nodeX = coreX + (site.side === 'left' ? 220 : -220);
      // (under the cut the starter vein would lie under the world's bottom: held 130 old rows over it, the same draw)
      let startY = top[Math.round(coreX)] + random.range(480, 560);
      if (cutOn) startY = Math.min(startY, world.height - 130);
      const node = oreVein(world, nodeX, startY,
        { tier: 'starter', length: [110, 150], thick: [12, 16], generations: 2, stockwork: 4, geodes: 0 }, random);
      if (node) { node.starter = site.side; nodes.push(node); }
    }
    // Depth bands, deepest (largest) first so they get their room.
    // (the rescale: the bottom trim leaves the land's line far less ground under it than the bands'
    // 2000 rows - past k=1 they are drawn in, in proportion, into the depth there is, so every
    // band still lies under the flats and the mother lodes are not left to the mountains alone)
    const deep = SCW > 1 ? Math.min(1, (world.height - 90 - layout.baseY) / 2000) : 1;
    // (the bottom cut, 12-22: drawn in by that proportion into 132 rows instead of 260, the stringers came out 13-27 game rows under the
    // surface and a mine's drift had 16 rows of roof - the miners died buried (PS's trace). Under the cut the bands are remapped
    // instead: from a floor of COVER old rows under the surface (60 game rows of roof over any vein a mine drives to) down to the
    // same bottom margin, every tier keeping its order. The flag off, the old proportion and the same draws: the node list unchanged)
    const COVER = 120, span = Math.max(0, world.height - 90 - layout.baseY - COVER);
    const depthAt = (d) => (cutOn ? COVER + (d - 300) * span / 1700 : d * deep);
    for (const spec of ORE_TIERS.slice().reverse()) {
      let placed = 0;
      // (as many to the column as on the first, narrower map)
      const count = Math.round(spec.count * W / 16384);
      for (let attempt = 0; placed < count && attempt < 4000; attempt += 1) {
        const x = random.range(200, W - 200);
        const y = top[Math.round(x)] + random.range(depthAt(spec.depth[0]), depthAt(spec.depth[1]));
        if (y > world.height - 90 || tooClose(x, y, spec.spacing)) continue;
        const node = oreVein(world, x, y, spec, random);
        if (!node) continue;
        nodes.push(node);
        placed += 1;
      }
    }
    // (the user's, 2026-11-24: no black dots round the ore - the shadow tendrils once painted on the
    // host rock round every deposit are gone; the beast stands clean in its stone)
    return nodes;
  }

  function carveCaves(world, layout, top, random) {
    const { mat, width: W } = world;
    const caves = [];
    // Caves run anywhere deep enough: well below lake beds, and below the depth of the base
    // workings under settlements (so a starter mine never opens into one).
    const avoid = (x, y) => {
      const depth = y - top[Math.round(x)];
      return layout.sites.some((site) => x > site.x0 - 200 && x < site.x1 + 200 && depth < (site.kind === 'base' ? 760 : 560))
        || layout.lakes.some((lake) => !lake.added && Math.abs(x - lake.x) < lake.half + 100 && depth < 520);
    };
    // (N136's added lakes are kept out of the caves after them, not by turning the caves aside:
    // judged in the walk, they spent the world's random draws differently and every cave, vein and
    // tree on the map moved - and with them each suite's spots)
    const sealAdded = () => {
      for (const lake of layout.lakes) {
        if (!lake.added) continue;
        for (let x = Math.max(1, Math.round(lake.x - lake.half - 100)); x <= Math.min(W - 2, Math.round(lake.x + lake.half + 100)); x += 1) {
          for (let y = top[x] + 1; y < top[x] + 520 && y < world.height - 2; y += 1) {
            const i = y * W + x;
            if ((mat[i] & 63) === M.AIR || (mat[i] & 63) === M.WATER) mat[i] = M.STONE | ((PW.hash2(x, y) & 3) << 6);
          }
        }
      }
    };
    for (let i = 0, n = Math.round(16 * W / 16384); i < n; i += 1) {
      let x = random.range(400, W - 400);
      let y = top[Math.round(x)] + random.range(420, 1500);
      if (avoid(x, y)) continue;
      let angle = random.range(-0.4, 0.4) + (random() < 0.5 ? 0 : Math.PI);
      const length = random.int(400, 1300);
      const cave = { points: [] };
      for (let step = 0; step < length; step += 6) {
        angle += random.range(-0.25, 0.25);
        angle = Math.max(-0.7, Math.min(0.7, ((angle + Math.PI) % (2 * Math.PI)) - Math.PI));
        x += Math.cos(angle) * 6 * (random() < 0.5 ? 1 : 1);
        y += Math.sin(angle) * 3;
        if (x < 200 || x > W - 200 || avoid(x, y)) break;
        y = Math.max(top[Math.round(x)] + 320, Math.min(world.height - 140, y));
        const radius = 11 + 8 * Math.sin(step * 0.021) + random.range(0, 5);
        cave.points.push({ x, y, r: radius });
        for (let py = Math.floor(y - radius); py <= y + radius; py += 1) {
          for (let px = Math.floor(x - radius * 1.4); px <= x + radius * 1.4; px += 1) {
            if (Math.hypot((px - x) / 1.4, py - y) > radius) continue;
            const index = py * W + px;
            const id = mat[index] & 63;
            if (id !== M.BEDROCK && id !== M.ORE) mat[index] = M.AIR;
          }
        }
      }
      if (!cave.points.length) continue;
      cave.chambers = carveChambers(world, cave, top, random);
      caves.push(cave);
    }
    sealAdded();
    return caves;
  }
  // Breakdown chambers along a cave: a domed hall whose floor sits a little below the passage
  // floor, strewn with fallen rock, and sometimes a pool in the bottom of the bowl (kept below
  // the passage so it cannot drain out).
  function carveChambers(world, cave, top, random) {
    const { mat, width: W, height: H } = world;
    const chambers = [];
    const count = cave.points.length > 120 ? random.int(1, 2) : cave.points.length > 60 ? 1 : 0;
    for (let n = 0; n < count; n += 1) {
      const p = cave.points[random.int(Math.floor(cave.points.length * 0.2), Math.floor(cave.points.length * 0.8))];
      const halfW = random.range(55, 130), halfH = random.range(30, 66);
      const passageFloor = p.y + p.r;
      // The hall's floor bowl sits a little below the passage floor (bottom = cy + 0.8 halfH).
      const cx = p.x, cy = passageFloor - halfH * 0.64;
      if (cy - halfH < top[Math.round(cx)] + 220 || cy + halfH > H - 120) continue;
      if (chambers.some((c) => Math.abs(c.x - cx) < c.halfW + halfW)) continue;
      const outline = PW.createNoise1D(random.int(1, 1e9), 0.6);
      const x0 = Math.floor(cx - halfW * 1.15), x1 = Math.ceil(cx + halfW * 1.15);
      const y0 = Math.floor(cy - halfH * 1.15), y1 = Math.ceil(cy + halfH * 1.15);
      for (let y = y0; y <= y1; y += 1) {
        for (let x = x0; x <= x1; x += 1) {
          const dx = (x - cx) / halfW, dy = (y - cy) / halfH;
          const angle = Math.atan2(dy, dx);
          // Domed roof, flatter floor, ragged outline.
          const squash = dy > 0 ? 1.25 : 1;
          if (Math.hypot(dx, dy * squash) > 1 + outline(angle * 6) * 0.1) continue;
          const index = y * W + x;
          if ((mat[index] & 63) !== M.BEDROCK) mat[index] = M.AIR;
        }
      }
      const bottom = Math.round(cy + halfH / 1.25);
      // A pool in the bottom of the bowl, its surface below the passage floor.
      let pool = null;
      if (random() < 0.55) {
        const level = Math.max(Math.round(passageFloor) + 2, bottom - random.int(5, 12));
        let cells = 0;
        for (let y = level; y <= bottom + 2; y += 1) for (let x = x0; x <= x1; x += 1) {
          const index = y * W + x;
          if ((mat[index] & 63) !== M.AIR) continue;
          // Only fill air that has rock (or water) under it all the way down: the bowl.
          let below = y + 1;
          while (below <= bottom + 4 && (mat[below * W + x] & 63) === M.AIR) below += 1;
          if (below > bottom + 4) continue;
          mat[index] = M.WATER;
          cells += 1;
        }
        if (cells) pool = { level, cells };
      }
      // Breakdown: fallen rock heaped on the floor in mounds (loose stone settles like scree).
      for (let k = 0; k < random.int(2, 5); k += 1) {
        const mx = cx + random.range(-0.7, 0.7) * halfW, mr = random.range(6, 18);
        for (let x = Math.floor(mx - mr * 1.6); x <= mx + mr * 1.6; x += 1) {
          let y = Math.round(cy);
          while (y < H - 2 && (mat[(y + 1) * W + x] & 63) === M.AIR) y += 1;
          if ((mat[(y + 1) * W + x] & 63) === M.WATER) continue;
          const h = Math.round(mr * 0.5 * Math.max(0, 1 - Math.abs(x - mx) / (mr * 1.6)) * (0.8 + (PW.hash2(x, k) & 7) / 20));
          for (let t = 0; t < h; t += 1) if ((mat[(y - t) * W + x] & 63) === M.AIR) mat[(y - t) * W + x] = M.LOOSE_STONE | (PW.hash2(x, y - t) & 3) << 6;
        }
      }
      chambers.push({ x: Math.round(cx), y: Math.round(cy), halfW: Math.round(halfW), halfH: Math.round(halfH), pool });
    }
    return chambers;
  }

  // WATER POCKETS (the user's 12-19 economy order, stage 5; behind PW.WATER_POCKETS on by default): the SIDE mountains hold sealed
  // (carved on the FINAL world, after the reduce - a gen stage of pw-app's, as the labyrinth: a gen-grid carve lost its cells and its
  // coordinates to the reduce)
  // pockets of water in their rock - an ellipse of WATER deep in the massif, rock all round it, clear of every lake by the plan's
  // sci(30) and of anything already hollow - that a tunnel, a drift or a shaft breaking into one lets loose (the water sim does the
  // rest). The centre mountain holds the labyrinth and gets none.
  function carvePockets(world, layout, top, random) {
    const out = [], W = world.width, H = world.height;
    const Li = (n) => Math.max(1, Math.round(n / ((PW.SCALE && PW.SCALE.k) || 1)));   // (lengths in today's cells over k, as the plan writes them)
    const solid = (x, y) => { if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) return false; const id = PW.get(world, x, y) & 63; return PW.mat.terrain[id] && id !== M.ORE && id !== M.BEDROCK && id !== M.WATER && !(PW.getFlags(world, x, y) & (PW.FLAG.TUNNEL | PW.FLAG.HOLLOW)); };
    const nearLake = (x0, x1) => (layout.lakes || []).some((l) => x1 + Li(30) >= l.x - l.half && x0 - Li(30) <= l.x + l.half);
    for (const m of layout.mountains || []) {
      if (m.centre || !(m.height >= Li(300))) continue;
      // (12-21, the user's REACH item 1 - seed 7's right army stuck for the match: a pocket of 3033 cells sat in the flank mass
      // 40 rows ABOVE the east foot, under the over-the-top way; a root bore drained it, the emptied cavity's roof fell in and the
      // flank above turned loose and sank 35 rows in five seconds - a 27-row stone step across the crossing. An over-the-top
      // mountain carries the armies' way on its whole back, so its pockets are SMALL (about 660 cells at most: a breach sinks the
      // way by a dip a tank climbs, not a cliff), ONE a mountain, under a flank's foot BELOW the lower foot's level - never in
      // the mass that carries the crest band)
      const over = !!m.over;
      const want = over ? 1 : m.half > Li(700) ? 2 : 1;
      const footL = top[Math.max(2, Math.round(m.x - m.half))], footR = top[Math.min(W - 3, Math.round(m.x + m.half))], footLevel = Math.max(footL, footR);
      let made = 0;
      for (let tries = 0; tries < 10 && made < want; tries += 1) {
        const side = random.range(0, 1) < 0.5 ? -1 : 1;
        const cx = Math.round(over ? m.x + side * random.range(0.35, 0.6) * m.half : m.x + random.range(-0.45, 0.45) * m.half);
        const rx = Math.round(over ? random.range(Li(36), Li(60)) : random.range(Li(50), Li(120))), ry = Math.round(over ? random.range(Li(8), Li(14)) : random.range(Li(24), Li(50)));
        if (cx - rx < Li(60) || cx + rx > W - Li(60)) continue;
        const cy = Math.round(over ? Math.max(top[cx] + Li(150), footLevel + Li(20) + ry) + random.range(0, Li(60)) : top[cx] + random.range(Li(150), Li(380)));
        if (cy + ry + Li(14) >= H - Li(120) || nearLake(cx - rx, cx + rx)) continue;
        // (rock all round the ellipse and its margin; no other pocket overlapping)
        const margin = Li(12);
        let ok = !out.some((p) => Math.abs(p.x - cx) < p.rx + rx + Li(40));
        for (let y = cy - ry - margin; ok && y <= cy + ry + margin; y += 1) for (let x = cx - rx - margin; x <= cx + rx + margin; x += 1) {
          if (!solid(x, y)) { ok = false; break; }
        }
        if (!ok) continue;
        let cells = 0;
        for (let y = cy - ry; y <= cy + ry; y += 1) for (let x = cx - rx; x <= cx + rx; x += 1) {
          const u = (x - cx) / rx, v = (y - cy) / ry;
          if (u * u + v * v > 1) continue;
          PW.set(world, x, y, M.WATER, { quiet: true });
          PW.setLayer(world, 'paint', x, y, 0);
          cells += 1;
        }
        out.push({ x: cx, y: cy, rx, ry, cells, mountain: m.x });
        made += 1;
      }
    }
    return out;
  }
  function fillLakes(world, layout, surface) {
    const { mat, width: W } = world;
    for (const lake of layout.lakes) {
      const left = Math.max(1, Math.floor(lake.x - lake.half * 1.25));
      const right = Math.min(W - 2, Math.ceil(lake.x + lake.half * 1.25));
      // Water level sits a few cells below the lower of the two rims.
      let rimLeft = Infinity, rimRight = Infinity;
      for (let x = left; x < lake.x; x += 1) rimLeft = Math.min(rimLeft, surface[x]);
      for (let x = Math.ceil(lake.x); x <= right; x += 1) rimRight = Math.min(rimRight, surface[x]);
      const level = Math.round(Math.max(rimLeft, rimRight)) + 4;
      lake.level = level;
      // Only the basin connected to the centre holds water; stop at the first shore column each way.
      let shoreLeft = Math.round(lake.x), shoreRight = Math.round(lake.x);
      while (shoreLeft > left && Math.round(surface[shoreLeft - 1]) > level) shoreLeft -= 1;
      while (shoreRight < right && Math.round(surface[shoreRight + 1]) > level) shoreRight += 1;
      lake.left = shoreLeft;
      lake.right = shoreRight;
      // (the record's x is re-centred on the WATER once the shores are known: a lake on sloped
      // ground fills asymmetrically, and the cut-centre x drifted to a shore - PS's drops landed
      // on the dry bank, and any consumer reading x as the middle (pumps, risers, the pits'
      // walk) inherited the same lean)
      lake.x = (shoreLeft + shoreRight) / 2;
      // (and the record's DEPTH tells the water's truth, not the bowl's cut: the silt clamp
      // raised the bed, and a consumer rising to the recorded depth - a farm's water tip - sat
      // buried in metres of silt under the real floor, never gripping; the farms read dry and
      // no SM moved, with or without the metering)

      // (the wading cap is a GUARANTEE, not a design intention: a lake lying on a natural dip
      // stood deeper than its bowl's cut - PS measured seed 3's centre at 17 cells against a
      // designed 15 - so the bed is raised in the lake's own silt wherever the water would
      // stand deeper than WADE rows under its level. Rivers keep their channels: bridged
      // pockets, and the router walks troopers round over-waist water.)
      const WADE = 11;  // old-grid rows: the user's 'about 6 cells' cap with an engineering row in hand - the reduce and the probe round, and a 7 would read no-way at PS's hard chest limit of 6
      lake.depth = Math.min(lake.depth, WADE);   // (the record tells the water's truth - see the note at the shores)
      for (let x = shoreLeft; x <= shoreRight; x += 1) {
        const ground = Math.round(surface[x]);
        if (ground <= level) continue;
        const bed = lake.river ? ground : Math.min(ground, level + WADE);
        for (let y = level; y < bed; y += 1) mat[y * W + x] = M.WATER;   // calm water: no momentum bits
        // Lake beds are sand and silt rather than grass (the raised bed is the silt itself).
        for (let y = bed; y < ground + 6; y += 1) {
          const index = y * W + x;
          const id = mat[index] & 63;
          if (y < ground || id === M.GRASS || id === M.TOPSOIL) mat[index] = M.SAND | (PW.hash2(x, y) & 3) << 6;
        }
        // THE FORD (the Checklist's lake decision under the standing go, 12-22; W1 of the passages plan): the bed under the water is
        // held at the wading cap and CRATER-PROOF - a skin of sand over a course of BEDROCK, so a blast in the lake throws up the
        // sand and stops in the rock instead of digging past the cap (measured, s7, four heavy blasts at one spot: a hole 6 rows
        // under the start's bed on bedrock, 13-20 on stone - hardness 0.7, cut nearly as fast as sand - or sand). By minute 20 s3's lake had
        // 10-11-row holes and pits 30 rows down in its sand. In a world seen side-on the whole lake is the crossing, so the whole
        // bed is the ford. The sinkholes below are cut after, through it (their pits and shelves are clay, as designed); the way
        // crew (pw-way-crew) silts what a blast still opens. PW.LAKE_FORD = false: the bed as before, sand down.
        if (PW.LAKE_FORD !== false && !lake.river) {
          const SKIN = 4, FORD = 12;   // old-grid rows: 2 of sand, then 6 of bedrock, at the game scale
          for (let y = bed + SKIN; y < bed + SKIN + FORD && y < world.height - 2; y += 1) {
            const index = y * W + x, id = mat[index] & 63;
            if (id === M.WATER || id === M.AIR || id === M.BEDROCK) continue;
            mat[index] = M.BEDROCK | (PW.hash2(x, y) & 3) << 6;
          }
        }
      }
      // Sinkholes round the lake's centre (the user's, 2026-12-06 late): narrow pits in the bed
      // a wading trooper must JUMP - over-waist water inside, so falling in means swimming up.
      // Sized to clear with a jump: width 14 old-grid cells PROVISIONAL until PS sends the jump
      // span; recorded on the lake for PS's router and the suites. Not in ponds or rivers.
      if (!lake.pond && !lake.river && shoreRight - shoreLeft > 120) {
        // (sized to PS's measured jumps, 2026-12-06: a wading man's jump weakens with the water,
        // so a pit sits where the bed about it is WAIST or less - 8 old rows, jump 4 cells there
        // under PS's planned rule - and spans 6-8 old (3-4 cells at the game scale, 75-100% of
        // that reach): he must TRY, the user's word. The pit itself drops past the chest, so a
        // short jump means swimming out. Tanks bridge it (TRENCH 15), mechs hop.)
        // (PS's live-jump trial, 2026-12-06: a pit whose two lips differ by ONE row is one-way -
        // from waist-deep water the arc tops out at 1.1 cells, so a landing a row up is out of
        // reach. Each pit is therefore cut into a LEVEL SHELF: the bed carved to exactly waist
        // depth - 8 old rows, 4 cells at the game scale - across the pit and 10 old rows of arm
        // each side (take-off, landing and the run-up), silt filled up or cut down to the line.
        // Both lips then read the same, both directions jump, and every lake wide enough gets
        // its pits by construction.)
        lake.sinkholes = [];
        const n = 1 + (PW.hash2(Math.round(lake.x), 0x51e) & 1);
        const WAIST = 8, ARM = 10;
        // (PAIR-ALIGNED to the reduce, PS's joined-tree find: an odd-aligned pit smears its
        // edge pair at the reduce - a gap of 5 cells past the man's 4-reach, or a lip column
        // one row deeper reading "5,4,4,4" - so the pit's span starts and ends on even
        // columns: it reduces to exactly w/2 cells of gap with pure-shelf lips both sides)
        for (let k = 0; k < n; k += 1) {
          const side = k % 2 ? -1 : 1;
          const w = 6 + (PW.hash2(Math.round(lake.x), 9 + k) & 2), pit = level + WADE + 24;
          const half = (w >> 1) + ARM;
          const sx = Math.round(lake.x) + side * (20 + half + (PW.hash2(Math.round(lake.x), 13 + k) % 20));
          if (sx - half <= shoreLeft + 8 || sx + half >= shoreRight - 8) continue;
          // (BOTH edges on pair boundaries: evening the centre left a 6-wide pit starting on an
          // odd column, and its left lip smeared a row deep at the reduce - PS's "5,4,4,4" on
          // every two-pit lake. The span's START is evened instead: px0 even, px1 odd, every
          // reduce pair wholly pit or wholly shelf, both lips clean at either width.)
          let px0 = sx - (w >> 1); px0 += px0 & 1;
          const px1 = px0 + w - 1;
          // (the pit, its shelf and a further arm each side are cut in CLAY - the user's 12-13 ruling,
          // firmer ground: in sand - a powder - PS's s3 trace saw a 3-4 wide pit slump by minute 19
          // into a funnel some 10 wide, past any jump, and the sand that ran in lifted the lake a row
          // over the wade cap. Clay stands: the pit's walls are clay from the shelf down past its
          // floor, and the lake's sand bed beyond the arms is clay too, so none pours onto the shelf)
          const CLAY = (x, y) => M.CLAY | (PW.hash2(x, y) & 3) << 6;
          for (let x = px0 - 2 * ARM; x <= px1 + 2 * ARM; x += 1) {
            const ground = Math.round(surface[x]);
            if (ground <= level) continue;
            if (x < px0 - ARM || x > px1 + ARM) {
              for (let y = level; y < pit + 4; y += 1) if ((mat[y * W + x] & 63) === M.SAND) mat[y * W + x] = CLAY(x, y);
              continue;
            }
            const inPit = x >= px0 && x <= px1;
            const target = inPit ? pit : level + WAIST;
            for (let y = level; y < target; y += 1) mat[y * W + x] = M.WATER;
            for (let y = target; y < Math.max(ground, pit) + 4; y += 1) mat[y * W + x] = CLAY(x, y);
          }
          // (w rides along for the reduce: an inclusive end on an odd column - px1 always is -
          // rounds UP at round(x1/k), and every 8-wide pit RECORDED as 5 against a real water
          // gap of 4; PS's probe and the jump router read the record. reduceTerrain re-derives
          // the ends from the evened start and the scaled width.)
          lake.sinkholes.push({ x0: px0, x1: px1, w, floor: pit, shelf: { x0: px0 - ARM, x1: px1 + ARM, bed: level + WAIST } });
        }
      }
      // Sandy shore just above the waterline.
      for (let x = Math.max(1, shoreLeft - 40); x <= Math.min(W - 2, shoreRight + 40); x += 1) {
        const ground = Math.round(surface[x]);
        if (ground > level || ground < level - 14) continue;
        for (let y = ground; y < ground + 4; y += 1) mat[y * W + x] = M.SAND | (PW.hash2(x, y) & 3) << 6;
      }
    }
  }

  // N136 (the user's, 2026-11-24): underground lakes - water-filled caverns 200-600 rows under the
  // land, three to six by the map's size, spread so every stretch of land a farm can grow on has one
  // within a well's reach (one under each side's starting third among them). They work as the lakes
  // on the surface do: real still water, asleep until something breaks in, and a farm's well meters
  // what it draws without moving a cell (the lake pump's rule). Laid as PS asked: a flat water
  // surface with an air gap under the roof, the floor and walls solid rock (no loose grains to wake),
  // plain water, kept clear of the caves and the ore. (Hashes only: the world's random sequence is
  // unchanged.)
  function carveAquifers(world, layout, top, seed) {
    const { mat, width: W, height: H } = world;
    // (the bottom cut, 12-22: the lakes were laid 200-600 rows under the land in 520 rows of ground under the base line; with
    // the cut there are fewer, so their depths scale with the ground that is left - the same lakes, nearer the surface)
    const dScale = Math.min(1, Math.max(0.3, (H - layout.baseY) / 520));
    const h = (k) => (PW.hash2(seed * 131 + 0xa9f, k) & 1023) / 1023;
    // (one under each settlement site, a third of the way from its middle towards the map's middle -
    // under the side's supply line, which a well is sunk from, and clear of the shaft the core sinks
    // straight down at the site's middle (N129): laid at the middle they stood in the shaft's way,
    // laid past the site the line did not reach them - then the rest evenly over the open land
    // between, the farthest from any so far first)
    const wants = (layout.sites || []).map((s) => {
      const mid = (s.x0 + s.x1) / 2, inward = mid < W / 2 ? 1 : -1;
      return Math.round(mid + inward * (s.x1 - s.x0) * 0.3);
    });
    for (let more = (W < 30000 ? 3 : W < 44000 ? 4 : 6) - wants.length; more > 0; more -= 1) {
      let best = null, bestD = -1;
      for (let x = Math.round(W * 0.1); x <= W * 0.9; x += 200) {
        const d = Math.min(...wants.map((w) => Math.abs(w - x)));
        if (d > bestD) { bestD = d; best = x; }
      }
      if (best === null) break;
      wants.push(best);
    }
    const n = wants.length;
    const out = [];
    for (let i = 0; i < n; i += 1) {
      const want = wants[i];
      for (let t = 0; t < 9; t += 1) {
        const cx = Math.round(want + (t % 2 ? -1 : 1) * Math.ceil(t / 2) * 260 + (h(i * 7) - 0.5) * 300);
        const half = Math.round(150 + h(i * 7 + 1) * 150), tall = Math.round((40 + h(i * 7 + 2) * 80) * Math.max(0.5, dScale));
        if (cx - half - 10 < 40 || cx + half + 10 > W - 40) continue;
        const surfaceY = top[cx];
        let roof = Math.round(surfaceY + (200 + h(i * 7 + 3) * (400 - tall)) * dScale);
        // (a draw too deep for the floor is lifted onto it, never dropped - a farm's well wants one in reach; only one that
        // would then sit within 100 rows of the land is given up)
        if (roof + tall > H - 80) { if (dScale >= 1) continue; roof = H - 80 - tall; }
        const bottom = roof + tall;
        if (roof < surfaceY + Math.round(100 * dScale)) continue;
        // (clear of the caves, the ore, and a lake's bowl over it)
        let ok = true;
        for (let y = roof - 12; y <= bottom + 12 && ok; y += 3) for (let x = cx - half - 12; x <= cx + half + 12 && ok; x += 3) {
          const id = mat[y * W + x] & 63;
          if (id === M.AIR || id === M.WATER || id === M.ORE) ok = false;
        }
        if (!ok || (layout.nodes || []).some((nd) => nd.box && nd.box.x1 > cx - half - 30 && nd.box.x0 < cx + half + 30 && nd.box.y1 > roof - 30 && nd.box.y0 < bottom + 30)) continue;
        const midY = (roof + bottom) / 2, ry = tall / 2;
        const gap = Math.max(4, Math.round(tall * 0.2)), level = roof + gap;
        // the rock round it first (a shell of stone), then the hollow, then the water to a flat surface
        for (let y = roof - 4; y <= bottom + 4; y += 1) for (let x = cx - half - 4; x <= cx + half + 4; x += 1) {
          const q = ((x - cx) / (half + 4)) ** 2 + ((y - midY) / (ry + 4)) ** 2;
          if (q > 1) continue;
          const inside = ((x - cx) / half) ** 2 + ((y - midY) / ry) ** 2 <= 1;
          mat[y * W + x] = inside ? (y >= level ? M.WATER : M.AIR) : (M.STONE | (PW.hash2(x, y) & 3) << 6);
        }
        out.push({ x: cx, x0: cx - half, x1: cx + half, roof, bottom, level, top: roof });
        break;
      }
    }
    return out;
  }

  function generateTerrain(world, seed) {
    const random = PW.createRandom(seed);
    // Stage timings, for the performance pass (step L).
    const times = world.genTimings = {};
    let t0 = performance.now();
    const mark = (name) => { const t1 = performance.now(); times[name] = Math.round(t1 - t0); t0 = t1; };
    const layout = planLayout(world, random, seed);
    const surface = surfaceProfile(world, layout, seed);
    mark('profile');
    world.soil = soilProvinces(world, seed, layout);
    const top = fillStrata(world, layout, surface, seed);
    mark('strata');
    layout.scree = scree(world, layout, surface, top, seed);
    layout.talus = talus(world, layout, surface, top, seed);
    gradeCut(world, layout, surface, top);
    addLenses(world, layout, top, random);
    mark('scree');
    // Caves first: veins then run through the rock around them and show in the cave walls.
    layout.caves = PW.RETIRED ? [] : carveCaves(world, layout, top, random);   // (the retirement: the labyrinth replaces them)
    mark('caves');
    layout.nodes = placeOreNodes(world, layout, top, random);
    mark('ore');
    // (the retirement keeps the aquifers for now: the farms' wells still drill to them - PS's water
    // roots come after the ore roots, and the aquifers retire only then; flags=DRY_AQUIFERS forces it)
    layout.aquifers = PW.DRY_AQUIFERS ? [] : carveAquifers(world, layout, top, seed);
    fillLakes(world, layout, surface);
    layout.surface = surface;
    // Depth shading is measured from a broadly smoothed ground line, so mountains keep the bright
    // near-surface tones instead of showing a darker copy of their outline inside.
    const shadeLine = new Int32Array(world.width);
    const radius = 320;
    let sum = 0;
    for (let x = -radius; x <= radius; x += 1) sum += top[Math.max(0, Math.min(world.width - 1, x))];
    for (let x = 0; x < world.width; x += 1) {
      shadeLine[x] = Math.max(top[x], Math.round(sum / (radius * 2 + 1)));
      sum += top[Math.min(world.width - 1, x + radius + 1)] - top[Math.max(0, x - radius)];
    }
    world.surface0 = shadeLine;
    world.terrainTop = top;
    world.massifBottom = layout.massifBottom;
    world.layout = layout;
    PW.rebuildGroundTop(world);
    return layout;
  }

  // ---- The rescale (the user's, 2026-12-02): a cell k times bigger in metres --------------------------
  // The land is generated at today's detail on a working grid k times the final map each way, then
  // reduced: each k-by-k block becomes one cell. Solid where at least half the block is (the surface
  // keeps its line), ore where a vein crosses it (a vein never drops out under a cell), water where
  // the open part is mostly water, else air (a cave keeps its passage); the cell kept is a real one
  // from the block, so its tint variant comes with it; a grassed surface stays grassed. The layout
  // the later stages read is scaled with it: its coordinates and sizes over k, its per-column lines
  // sampled. At k = 1 none of this runs - today's generator, cell for cell.
  const LEN_KEYS = new Set(['x', 'y', 'x0', 'x1', 'y0', 'y1', 'cx', 'cy', 'half', 'height', 'depth', 'radius', 'r', 'left', 'right',
    'width', 'w', 'h', 'top', 'bottom', 'level', 'baseY', 'shoulder', 'length', 'thick', 'halfW', 'halfH', 'flatEnd', 'foot', 'roof', 'gap', 'reach']);
  const AREA_KEYS = new Set(['amount', 'cells']);
  // (a span's ends are columns and rows: whole cells - a suite read groundTop at 2137.75)
  const EDGE_KEYS = new Set(['x0', 'x1', 'y0', 'y1', 'left', 'right', 'top', 'bottom', 'roof', 'level', 'foot']);
  const ROW_LINES = new Set(['surface', 'massifBottom']);
  function scaleLayout(value, k, bigW, key, unknown) {
    if (typeof value === 'number') {
      if (LEN_KEYS.has(key)) return EDGE_KEYS.has(key) ? Math.round(value / k) : value / k;
      if (AREA_KEYS.has(key)) return value / (k * k);
      if (unknown && key && !/^(seed|shape|mesa|angle|n|tier|kind|max|count|lift|crest|share|amp|i|id|dir|geodes)$/.test(key)) unknown.add(key);
      return value;
    }
    if (ArrayBuffer.isView(value) || Array.isArray(value)) {
      if (value.length === bigW) {
        // (a per-column line: sampled at each final column's middle; a row line over k too)
        const W = Math.round(bigW / k), out = new value.constructor(W);
        for (let x = 0; x < W; x += 1) {
          const v = value[Math.min(bigW - 1, x * k + (k >> 1))];
          out[x] = ROW_LINES.has(key) ? (ArrayBuffer.isView(out) && !(out instanceof Float32Array || out instanceof Float64Array) ? Math.round(v / k) : v / k) : v;
        }
        return out;
      }
      if (ArrayBuffer.isView(value)) return value;
      return value.map((v) => scaleLayout(v, k, bigW, key, unknown));
    }
    if (value && typeof value === 'object') {
      const out = {};
      for (const [kk, v] of Object.entries(value)) out[kk] = typeof v === 'function' ? v : scaleLayout(v, k, bigW, kk, unknown);
      return out;
    }
    return value;
  }
  function reduceTerrain(big, world, k, layout) {
    const W = world.width, H = world.height, BW = big.width, bm = big.mat, m = world.mat;
    const phase = PW.mat.phase, P = PW.PHASE, half = (k * k) / 2, oreMin = (k * k) / 8;
    const tally = new Uint16Array(64), first = new Int32Array(64);
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      tally.fill(0);
      let solid = 0, liquid = 0, open = 0;
      for (let dy = 0; dy < k; dy += 1) for (let dx = 0; dx < k; dx += 1) {
        const i = (y * k + dy) * BW + x * k + dx, id = bm[i] & 63;
        if (tally[id] === 0) first[id] = i;
        tally[id] += 1;
        const ph = phase[id];
        if (ph >= P.POWDER) solid += 1; else if (ph === P.LIQUID) liquid += 1; else open += 1;
      }
      let pick = M.AIR;
      if (solid >= half) {
        if (tally[M.ORE] >= oreMin) pick = M.ORE;
        else { let best = -1; for (let id = 1; id < 64; id += 1) if (tally[id] > best && phase[id] >= P.POWDER) { best = tally[id]; pick = id; } }
      } else if (liquid >= open) {
        let best = -1; for (let id = 1; id < 64; id += 1) if (tally[id] > best && phase[id] === P.LIQUID) { best = tally[id]; pick = id; }
      }
      m[y * W + x] = pick === M.AIR ? 0 : bm[first[pick]];
    }
    // (a grassed surface stays grassed: the block's turf is a band thinner than the block)
    PW.rebuildGroundTop(world);
    for (let x = 0; x < W; x += 1) {
      const g = world.groundTop[x], id = m[g * W + x] & 63;
      if (g >= H - 1 || (id !== M.TOPSOIL && id !== M.SOIL)) continue;
      for (let dx = 0; dx < k; dx += 1) {
        const bx = x * k + dx, bg = big.groundTop[bx];
        if (bg < big.height && (bm[bg * BW + bx] & 63) === M.GRASS) { m[g * W + x] = M.GRASS; break; }
      }
    }
    const unknown = new Set();
    const scaled = scaleLayout(layout, k, BW, '', unknown);
    if (unknown.size && typeof console !== 'undefined') console.warn(`reduceTerrain: layout numbers left unscaled: ${[...unknown].join(', ')}`);
    // (the pits' inclusive ends, re-derived: round(x1/k) on the span's always-odd end rounded
    // UP, and every 8-wide pit's record read 5 columns against a real water gap of 4 - PS's
    // probe-pits, 10 of 13 "over the user's 3-4". The evened x0 reduces exactly; the end is
    // start + width - 1, the shelf's likewise with its arms.)
    for (const lake of scaled.lakes || []) for (const s of lake.sinkholes || []) {
      if (!s.w) continue;
      s.x1 = s.x0 + Math.round(s.w) - 1;
      if (s.shelf) s.shelf.x1 = s.shelf.x0 + Math.round(s.w) + Math.round(20 / k) - 1;
    }
    world.layout = scaled;
    world.massifBottom = scaled.massifBottom;
    const line = (a) => { const out = new Int32Array(W); for (let x = 0; x < W; x += 1) out[x] = Math.round(a[Math.min(BW - 1, x * k + (k >> 1))] / k); return out; };
    world.surface0 = line(big.surface0);
    world.terrainTop = line(big.terrainTop);
    if (big.soil) {
      const s = big.soil, tint = new Uint16Array(W * 3), loess = new Float32Array(W), laterite = new Float32Array(W);
      for (let x = 0; x < W; x += 1) {
        const bx = Math.min(BW - 1, x * k + (k >> 1));
        loess[x] = s.loess[bx]; laterite[x] = s.laterite[bx];
        for (let c = 0; c < 3; c += 1) tint[x * 3 + c] = s.tint[bx * 3 + c];
      }
      world.soil = { tint, loess, laterite };
    }
    world.genTimings = big.genTimings;
    PW.rebuildGroundTop(world);
    return scaled;
  }

  // ---- The labyrinth (the user's 2026-12-02): the miners' maze bored through the middle mountain
  // at game start, in place of all runtime digging (PW.RETIRED - carveCaves and the military road
  // boring both retired pointing here). Troops-only drifts, N104: no road laid, so the armies'
  // vehicles still wait for a city's own level-3 bore and the great barrier keeps its meaning.
  // The shape: a through gallery under both feet, part-galleries higher in the rock where the
  // cover allows, stepped ramps between the levels (a walkable grade), adits piercing each flank,
  // and dead-end stubs for the maze's blind turns - all deterministic from the world's seed.
  // Carved AFTER the k-reduction on the final world (a gen-grid carve would lose the tunnel
  // layers and flags in the reduce), as a neutral pw-tunnels network: the drifts carry the real
  // raw-bore look (timber sets, overbreak) and develop like any dug tunnel.
  // An UPHILL road mouth's entry bank, inside the bore (the labyrinth's road, 12-13 - and the side
  // ranges' roads, 12-15): where the approach stands over the road's floor, the road's own first
  // stretch is banked up to the lip at the road's grade. Returns what each end found. (`ends`: the
  // ends that open on the land - a road joined onto another's portal banks only its free one)
  function bankRoadMouths(world, t, Li, ends = ['a', 'b']) {
    const banks = [];
    for (const end of ends) {
      const px = end === 'a' ? t.a : t.b, inward = end === 'a' ? 1 : -1;
      const floor = t.floorAt(px);
      let ground = 0;
      for (let j = 2; j <= Li(40); j += 2) ground += world.groundTop[Math.max(4, Math.min(world.width - 5, px - inward * j))];
      ground = Math.round(ground / Math.floor(Li(40) / 2));
      banks.push({ end, px, floor, ground });
      if (ground >= floor - Li(10)) continue;   // flush or downhill: the lip already walks
      const GRADE_B = 0.45;
      const len = Math.ceil((floor - ground) / GRADE_B);
      for (let i = 0; i <= len; i += 1) {
        const x = px + inward * i;
        if (x < 8 || x > world.width - 9) break;
        const topY = Math.min(floor, Math.round(ground + i * GRADE_B));
        for (let y = topY; y <= floor; y += 1) {
          const id = PW.get(world, x, y) & 63;
          const o = PW.getOwner(world, x, y);
          if ((o > 0 && o < 50000) || id === M.PIPE) continue;   // works and the bundle keep their cells
          if (id !== 0 && PW.mat.phase[id] > PW.PHASE.GAS) continue;
          PW.set(world, x, y, M.FOUNDATION, { quiet: true });
          PW.setFlag(world, x, y, PW.FLAG.TUNNEL, false);
        }
      }
    }
    return banks;
  }

  // Miners' LADDERWAYS at a road's cut-to-bore transitions (the labyrinth's, 12-02 plan; the side
  // ranges' roads, 12-15): where the road runs in its open cut, the flank over it is an island over
  // a sheer face - s7's summit base at 7553 had no way down to its front, the cut at 7817 a 120-row
  // wall. At each end's cut a ladder joins the rim to the trench floor: troops climb it, hulls cannot
  // (N104 by nature). Returns the ladders laid.
  function roadLadders(world, t, Li, wide = false, approach = wide) {
    const ladders = [];
    for (const end of ['a', 'b']) {
      const dirIn = end === 'a' ? 1 : -1, px = end === 'a' ? t.a : t.b;
      let last = null;
      for (let x = px; x >= t.a && x <= t.b; x += dirIn) {
        if (Math.abs(world.groundTop[x] - t.floorAt(x)) <= Li(10)) last = x;
        else if (last !== null && Math.abs(x - last) > Li(20)) break;
      }
      if (last === null) continue;
      const floorL = t.floorAt(last);
      let benchTop = null;
      for (let k = 1; k <= Li(16); k += 1) {
        const g2 = world.groundTop[Math.max(8, Math.min(world.width - 9, last + dirIn * k))];
        if (g2 < floorL - Li(30)) { benchTop = g2; break; }
      }
      if (benchTop === null) continue;   // no wall worth a ladder
      // (`wide`: the side roads' ladders are two columns, the cut's own and the next one out over
      // the trench - a man on a ladder spans his column and the one west of it, and at a west-facing
      // wall that was the rock: s7's ladder at 7816 held no one, 12-15. The labyrinth keeps its one.)
      for (const lx of wide ? [last, last - dirIn] : [last]) {
        for (let y = Math.max(8, benchTop); y <= floorL - 1; y += 1) {
          const id = PW.get(world, lx, y) & PW.ID_MASK;
          if (id !== M.AIR && PW.mat.phase[id] > PW.PHASE.GAS) PW.set(world, lx, y, M.AIR, { quiet: true });
          PW.setFlag(world, lx, y, PW.FLAG.LADDER, true);
        }
      }
      // (its APPROACH, the side roads': the bench over the ladder's head graded back to a gentle
      // slope - a short level stretch at the head, then half a row a column up the flank - cut only,
      // never filled. s7's west cut at 7816 rose ten rows in four columns off the rim: the man who came
      // down the flank at a run left the lip in the air, flew past the ladder and fell to the road; a
      // notch cut level there only made the lip a drop. On a gentle grade he reaches the head on his
      // feet and takes the ladder.)
      if (approach) {
        const RUNIN = Li(6), SPAN = Li(40);
        for (let k = 1; k <= SPAN; k += 1) {
          const x = Math.max(8, Math.min(world.width - 9, last + dirIn * k));
          const line = benchTop - Math.max(0, Math.round((k - RUNIN) * 0.5));
          if (world.groundTop[x] >= line) continue;   // the flank is already under the grade here
          for (let y = Math.max(8, line - Li(60)); y < line; y += 1) {
            const id = PW.get(world, x, y) & PW.ID_MASK;
            const o = PW.getOwner(world, x, y);
            if ((o > 0 && o < 50000) || id === M.PIPE || id === M.AIR || PW.mat.phase[id] <= PW.PHASE.GAS) continue;
            PW.set(world, x, y, M.AIR, { quiet: true });
            PW.setLayer(world, 'deco', x, y, 0);
          }
        }
        for (let k = -1; k <= SPAN; k += 1) PW.refreshGroundTop(world, Math.max(8, Math.min(world.width - 9, last + dirIn * k)));
      }
      ladders.push({ x: last, top: benchTop, foot: floorL });
    }
    return ladders;
  }

  function carveLabyrinth(world, layout, seed) {
    const mtn = layout && layout.mountains ? layout.mountains.find((m) => m.centre) : null;
    if (!mtn || !PW.tunnels || !PW.tunnels.createNetwork) return null;
    const K = (PW.SCALE && PW.SCALE.k) || 1;
    const Li = (n) => Math.max(1, Math.round(n / K));
    const rng = PW.createRandom((seed | 0) + 1733);
    const surf = world.groundTop.slice();   // (the surface as it stands - digging moves groundTop)
    const mx0 = Math.max(8, Math.round(mtn.x - mtn.half)), mx1 = Math.min(world.width - 9, Math.round(mtn.x + mtn.half));
    const footY = Math.max(surf[mx0], surf[mx1]);
    const H = Li(30);                         // a drift's rows: a trooper and head room
    const RUN = Li(16), RISE = Li(7);         // a ramp's step: grade under one in two, each rise under a trooper's step
    const net = PW.tunnels.createNetwork(world, { side: 'neutral', style: 'modern', use: 'mine', x: mx0, y: footY });
    const wet = (ax, ay, bx, by) => {
      for (let y = Math.max(4, ay - 2); y <= Math.min(world.height - 5, by + 2); y += 2) {
        for (let x = Math.max(4, ax - 2); x <= Math.min(world.width - 5, bx + 2); x += 2) {
          if ((PW.get(world, x, y) & PW.ID_MASK) === M.WATER) return true;
        }
      }
      return false;
    };
    const dig = (ax, ay, bx, by) => {
      if (ax < 8 || bx > world.width - 9 || ay < 8 || by > world.height - 9) return false;
      if (wet(ax, ay, bx, by)) return false;   // (an aquifer met is left walled: the arm dies there)
      const r = PW.tunnels.digBox(world, net, ax, ay, bx, by, { kind: 'drift' });
      return r && r.ok ? (r.segment || true) : false;   // (its segment, for a ramp's smoothed roof)
    };
    // (the user's 12-17 order 4h: a ramp's ROOF runs SMOOTH up its slope - each step's crown climbs to
    // the next one's roof (PW.tunnels.slopeCrown), so the roof is one slope rather than a stair of
    // boxes; the floor keeps its small steps, under a trooper's stride. Never within a few rows of the
    // surface.)
    const smoothRoof = (seg, dir) => {
      if (!seg || seg === true || !PW.tunnels.slopeCrown) return;
      PW.tunnels.slopeCrown(world, net, seg, dir, RISE, RUN, (x, y) => y >= 8 && y > surf[x] + Li(4));
    };
    const galleries = [];
    const gallery = (ax, bx, floor, h = H) => {
      if (bx - ax < Li(120)) return null;
      if (!dig(ax, floor - h, bx, floor)) return null;
      const g = { x0: ax, x1: bx, floor, roof: floor - h };
      galleries.push(g);
      return g;
    };
    // (the user's 12-17 order 4e: LARGE MILITARY ROOMS in the maze - a hall on a leg, carved as the
    // military networks' rooms are (carveTunnel): its middle at full height, its shoulders lower, so
    // the roof steps down to its walls; typed for the room art. Only under real cover - the hall's
    // roof is lowered to keep Li(14) of rock under the flank, and dropped below a trooper's room.
    // No guns: the maze is no one's, and a turret in it would hold the raiders' way it exists for.)
    // A miners' LADDERWAY from an upper floor down to a lower: a shaft, every open cell of it a
    // ladder, its top rung in the upper floor's own row - a man walking that floor stands across the
    // mouth on it (pw-troops' top-rung footing), and climbs it down to the lower floor.
    const ladderways = [], lifts = [];
    const ladderway = (x, upper, lower) => {
      const hw = Li(4);
      if (x - hw < 8 || x + hw > world.width - 9 || lower - upper < Li(10)) return false;
      if (wet(x - hw, upper + 1, x + hw, lower)) return false;
      const r = PW.tunnels.digBox(world, net, x - hw, upper + 1, x + hw, lower, { kind: 'shaft' });
      if (!r || !r.ok) return false;
      // (drawn as the settlements' tunnel ladders are: two rails and a rung every Li(6), fixtures the
      // development paints around)
      const RAIL = PW.abgr(150, 112, 62), RUNG = PW.abgr(214, 178, 112), rl = x - Li(3), rr = x + Li(3);
      for (let xx = x - hw; xx <= x + hw; xx += 1) {
        for (let y = upper + 1; y <= lower; y += 1) {
          if ((PW.get(world, xx, y) & PW.ID_MASK) !== M.AIR) continue;
          PW.setFlag(world, xx, y, PW.FLAG.LADDER, true);
          const rail = xx === rl || xx === rr, rung = xx > rl && xx < rr && y % Li(6) === 0;
          if (rail || rung) { PW.setLayer(world, 'back', xx, y, rail ? RAIL : RUNG); PW.setFlag(world, xx, y, PW.FLAG.FIXTURE); }
        }
      }
      return true;
    };
    const halls = [];
    const HALL_TYPES = ['vault', 'hangar'];
    const hall = (g, cx, w, h, type) => {
      const x0 = Math.max(g.x0 + Li(10), cx - (w >> 1)), x1 = Math.min(g.x1 - Li(10), cx + (w >> 1));
      if (x1 - x0 < Li(50)) return null;
      let cover = Infinity;
      for (let x = x0; x <= x1; x += 1) cover = Math.min(cover, g.floor - surf[x] - Li(14));
      h = Math.min(h, cover);
      if (h < Li(70)) return null;
      const shoulder = Math.min(Li(40), Math.round((x1 - x0) * 0.18)), low = Math.max(Li(50), Math.round(h * 0.72));
      const span = { x0, x1, top: g.floor - h, floor: g.floor + 1, kind: 'room', type };
      const boxes = [[x0, g.floor - low, x0 + shoulder, g.floor], [x0 + shoulder, g.floor - h, x1 - shoulder, g.floor], [x1 - shoulder, g.floor - low, x1, g.floor]];
      let made = 0;
      for (const [bx0, by0, bx1, by1] of boxes) {
        if (wet(bx0, by0, bx1, by1)) continue;
        const r = PW.tunnels.digBox(world, net, bx0, by0, bx1, by1, { kind: 'room' });
        if (r && r.ok) { r.segment.type = type; r.segment.span = span; span.top = Math.min(span.top, r.segment.y0); made += 1; }
      }
      if (!made) return null;
      const rec = { x0, x1, floor: g.floor, top: span.top, type };
      halls.push(rec);
      return rec;
    };
    // A stepped climb from a gallery floor: up and along until yTo (a higher gallery's floor) or,
    // with yTo null, until it breaks the flank's own surface (an adit). Returns where it ended.
    const climb = (xStart, yFrom, yTo, dir, maxSteps) => {
      let y = yFrom, cx = xStart, made = 0;
      for (let i = 0; i < (maxSteps || 400); i += 1) {
        const ax = Math.min(cx, cx + dir * RUN), bx = Math.max(cx, cx + dir * RUN);
        const seg = dig(ax, y - H, bx, y);
        if (!seg) return made ? { x: cx, y } : null;
        made += 1;
        cx += dir * RUN;
        if (yTo === null && y <= surf[Math.max(8, Math.min(world.width - 9, cx))] + Li(4)) return { x: cx, y, out: true };
        if (yTo !== null && y <= yTo) return { x: cx, y };
        smoothRoof(seg, dir);   // (a step follows: its crown sloped up to it)
        y -= RISE;
      }
      return { x: cx, y };
    };
    // The labyrinth's own road first (the user's 2026-12-02 plan default and the 12-04 clearance
    // ruling - 'the labyrinth 48 at k=2'): ONE armour-sized way through, a real road tunnel,
    // neutral and unbarricaded like the old match passes - mountainRoad's retirement note points
    // here ('the labyrinth's roads instead'). The trooper maze is carved around it, and the
    // drifts cross the road seamlessly (N104). A city's own spread reaching the mountain later
    // finds and takes this one (forMountain's 'have').
    let road = null;
    if (PW.roadTunnels && PW.roadTunnels.forMountain) {
      const r = PW.roadTunnels.forMountain(world, mx0, mx1, { side: 'neutral', style: 'modern', instant: true, flatRun: 16, flatGive: 10, maxLen: 4200 });
      road = r && r.ok ? { id: r.tunnel.id, a: r.tunnel.a, b: r.tunnel.b } : { why: (r && r.note) || 'not built' };
      // An UPHILL mouth gets an entry bank INSIDE the bore (12-13, measured: the b portal's
      // approach stood 25 rows over the road floor - a lip no man or hull steps, and the whole
      // crossing hung on it. The apron rightly refuses to trench the approach down; so the
      // road's own first stretch is banked UP to the lip instead, at the road's grade).
      if (road && road.id) {
        const t = (world.roadTunnels || []).find((q) => q.id === road.id);
        road.banks = t ? bankRoadMouths(world, t, Li) : [];
      }
    }
    // THE MAZE. With the road through, every drift stays ABOVE the road's crown line - the deep
    // halves of the first cut crossed the road's sloping 96-row band and were swallowed into the
    // bore, and the b mouth's bed with them (12-13, measured: the crossing hung on a 26-row lip).
    // The road is the deep through-way; the maze is the raiders' way over it, the user's sketch:
    // winding galleries at two heights, ramps between, adits out the mid-flank over the buried
    // road, blind stubs. Without a road (a seed whose centre refuses one), the old deep layout
    // stands in: a half under each foot joined mid-mountain, adits out the feet.
    const t2 = road && road.id ? (world.roadTunnels || []).find((q) => q.id === road.id) : null;
    const levels = [];
    const ramps = [];
    const adits = [];
    if (t2) {
      // THE SWITCHBACK (12-13, third cut): a ramp meeting a gallery MID-SPAN leaves a
      // bore-height step at both junctions - it exits through the lower one's roof and
      // enters through the upper one's floor; no fill shape walks both ways. So the maze
      // is a POLYLINE: legs alternating between two heights, every ramp joining at a leg's
      // END (floors continuous by construction), both outer ends at the LOW height with
      // adits out the flank under the crest bar. Winding, blind-stubbed, one true way.
      const ROAD_CLEAR = (PW.roadTunnels && PW.roadTunnels.CLEAR) || 96;   // pw-road-tunnels' CLEAR: the open rows over the road
      const crownA = t2.floorAt(t2.a) - ROAD_CLEAR, crownB = t2.floorAt(t2.b) - ROAD_CLEAR;
      const fLow = Math.min(crownA, crownB) - Li(30), fHigh = fLow - Li(170);
      let ax = -1, bx = -1;
      for (let x = mx0; x <= mx1; x += 4) {
        if (surf[x] <= fLow - Li(100)) { if (ax < 0) ax = x; bx = x; }
      }
      const rampDX = Math.ceil((fLow - fHigh) / RISE) * RUN;
      const legsN = 5;
      const legW = ax >= 0 ? Math.floor((bx - ax - Li(40) - (legsN - 1) * rampDX) / legsN) : 0;
      if (legW >= Li(80)) {
        let cx2 = ax + Li(20);
        for (let leg = 0; leg < legsN; leg += 1) {
          const f = leg % 2 ? fHigh : fLow;
          // (4e: the legs' roofs at varying heights - each leg its own, a trooper's room and up)
          const g = gallery(cx2, cx2 + legW, f, H + rng.int(0, Li(16)));
          if (g) {
            levels.push(g);
            const w = Math.max(Li(100), Math.min(Li(260), Math.round(legW * rng.range(0.45, 0.75))));
            const cx = Math.round(cx2 + legW * rng.range(0.4, 0.6));
            hall(g, cx, w, rng.int(Li(110), Li(170)), HALL_TYPES[leg % HALL_TYPES.length]);
          }
          if (leg < legsN - 1) {
            // the bend: the climb always rises FROM the low end - eastward when this leg is
            // the low one, westward from the next low leg's start when this one is high
            if (f === fLow) climb(cx2 + legW, fLow, fHigh, 1);
            else climb(cx2 + legW + rampDX, fLow, fHigh, -1);
            ramps.push({ from: cx2 + legW, dir: 1, x1: cx2 + legW + rampDX });
          }
          cx2 += legW + rampDX;
        }
        // adits from the polyline's two low ends, out the flank under the crest bar
        if (levels.length) {
          const first = levels[0], lastLow = levels[levels.length - 1];
          const eW = climb(first.x0 + Li(10), first.floor, null, -1);
          if (eW && eW.out) adits.push({ mouth: eW.x, dir: -1, level: 0 });
          const eE = climb(lastLow.x1 - Li(10), lastLow.floor, null, 1);
          if (eE && eE.out) adits.push({ mouth: eE.x, dir: 1, level: 0 });
        }
        // THE TOP LEVEL (the user's 12-17 drawing, orders 4e/4f): a gallery under the summit over
        // the high legs - where the four summit bases' lifts come down into the maze - with its own
        // hall, joined to each high leg's hall under it by a miners' LADDERWAY (the 12-02 plan's
        // 'trooper-sized, ladders'). Li(220) over the high legs: the tallest hall leaves rock under it.
        const fTop = fHigh - Li(220);
        let tx0 = -1, tx1 = -1;
        for (let x = ax; x <= bx; x += 4) if (surf[x] <= fTop - Li(100)) { if (tx0 < 0) tx0 = x; tx1 = x; }
        const top = tx0 >= 0 && tx1 - tx0 >= Li(200) ? gallery(tx0 + Li(10), tx1 - Li(10), fTop, H + rng.int(0, Li(16))) : null;
        if (top) {
          top.top = true;
          const w = Math.max(Li(100), Math.min(Li(260), Math.round((top.x1 - top.x0) * rng.range(0.25, 0.4))));
          hall(top, Math.round((top.x0 + top.x1) / 2 + (top.x1 - top.x0) * rng.range(-0.12, 0.12)), w, rng.int(Li(110), Li(170)), 'vault');
          for (const g of levels) {
            if (g.floor !== fHigh) continue;
            const h = halls.find((q) => q.floor === g.floor && q.x0 >= g.x0 && q.x1 <= g.x1);
            const x = h ? Math.round((h.x0 + h.x1) / 2) : Math.round((g.x0 + g.x1) / 2);
            if (x < top.x0 + Li(12) || x > top.x1 - Li(12)) continue;
            if (ladderway(x, top.floor, g.floor)) ladderways.push({ x, top: top.floor, foot: g.floor });
          }
        }
        // THE ROAD'S LIFTS (order 4g, the drawing's two flank shafts and the short one in the middle):
        // a shaft from each outer low leg and the middle one down through the road bore's crown to its
        // floor, clear of the halls. Each carries a lift column, owned by a summit base (pw-settlements
        // centreBases sets it when the bases stand), and a miners' ladder: a man walking the leg crosses
        // its mouth on the top rung, never into a sixty-row drop, and an army climbs it.
        // (the drawing: the two at the FLANKS tall, from the road up to the outer HIGH legs' rooms - the
        // top level a ladderway on from their halls - and the one under the maze's middle SHORT, from the
        // road to the middle low leg. None runs on through a floor that is walked: a man stands across a
        // ladderway's mouth on its top rung only, and a shaft through a leg's floor has ladder over it.)
        const clearOf = (c, floors) => halls.every((q) => !floors.includes(q.floor) || c < q.x0 - Li(16) || c > q.x1 + Li(16))
          && ladderways.every((q) => Math.abs(q.x - c) >= Li(26)) && lifts.every((q) => q.why || Math.abs(q.x - c) >= Li(26));
        const sink = (g, fracs, up) => {
          let x = null;
          // (clear of the leg's hall first; else up into the hall itself - its floor takes the top rung)
          for (const floors of [up ? [g.floor, up.floor] : [g.floor], []]) {
            for (const f of fracs) {
              const c = Math.round(g.x0 + (g.x1 - g.x0) * f);
              if (up && (c < up.x0 + Li(16) || c > up.x1 - Li(16))) continue;
              if (clearOf(c, floors)) { x = c; break; }
            }
            if (x !== null) break;
          }
          if (x === null) { lifts.push({ why: 'no room clear of the halls', leg: g.x0 }); return; }
          const roadFloor = t2.floorAt(x);
          if (!(roadFloor - ROAD_CLEAR > g.floor + Li(4))) { lifts.push({ why: 'no rock over the road', x }); return; }
          const head = up ? up.floor : g.floor;
          if (ladderway(x, head, roadFloor - 1)) lifts.push({ x, top: head, foot: roadFloor - 1, stops: up ? [roadFloor - 1, g.floor, head] : [roadFloor - 1, head] });
          else lifts.push({ why: 'shaft refused', x, roadFloor });
        };
        const highs = levels.filter((g) => g.floor === fHigh), lows = levels.filter((g) => g.floor === fLow);
        if (highs.length) {
          sink(highs[0], [0.15, 0.3, 0.08, 0.5, 0.7, 0.85], null);
          if (highs.length > 1) sink(highs[highs.length - 1], [0.85, 0.7, 0.92, 0.5, 0.3, 0.15], null);
        }
        if (lows.length >= 3) sink(lows[lows.length >> 1], [0.12, 0.88, 0.2, 0.8, 0.07, 0.93, 0.5], null);
      }
    } else {
      // The deep fallback: a half under each foot, joined mid-mountain, adits out the feet.
      const yL = surf[mx0] + Li(50), yR = surf[mx1] + Li(50);
      const mid = Math.round((mx0 + mx1) / 2);
      const AL = gallery(mx0 - Li(30), mid + Li(60), yL);
      const AR = gallery(mid - Li(60), mx1 + Li(30), yR);
      if (!AL || !AR) return null;
      if (yL !== yR) climb(mid, Math.max(yL, yR), Math.min(yL, yR), yL < yR ? -1 : 1);
      const shallowA = yL <= yR ? AL : AR;
      levels.push(shallowA);
      let floor = shallowA.floor;
      for (let lvl = 0; lvl < 2; lvl += 1) {
        floor -= Li(170);
        let ax = -1, bx = -1;
        for (let x = mx0; x <= mx1; x += 4) {
          if (surf[x] <= floor - Li(100)) { if (ax < 0) ax = x; bx = x; }
        }
        const g = ax >= 0 ? gallery(ax + Li(20), bx - Li(20), floor) : null;
        if (g) levels.push(g);
      }
      const aL = climb(mx0 + Li(80), yL, null, -1);
      if (aL && aL.out) adits.push({ mouth: aL.x, dir: -1 });
      const aR = climb(mx1 - Li(80), yR, null, 1);
      if (aR && aR.out) adits.push({ mouth: aR.x, dir: 1 });
    }
    // Ramps between stacked galleries - the DEEP FALLBACK's only (the switchback's bends are
    // its own ramps, end-joined; a mid-span ramp cuts whichever floor it crosses).
    for (let i = 1; !t2 && i < levels.length; i += 1) {
      const lo = levels[i - 1].floor > levels[i].floor ? levels[i - 1] : levels[i];
      const hi = lo === levels[i] ? levels[i - 1] : levels[i];
      const n = i === 1 ? 3 : 2;
      const rx0 = Math.max(lo.x0, hi.x0) + Li(20), rx1 = Math.min(lo.x1, hi.x1) - Li(20);
      if (rx1 <= rx0) continue;
      for (let k = 0; k < n; k += 1) {
        const t = (k + 0.5) / n + rng.range(-0.12, 0.12);
        const x = Math.round(rx0 + Math.max(0.05, Math.min(0.95, t)) * (rx1 - rx0));
        const dir = rng.int(0, 1) ? 1 : -1;
        const end = climb(x, lo.floor, hi.floor, dir);
        if (end) {
          ramps.push({ from: x, dir, x1: end.x });
          // The junction LANDING: where the climb's cut runs on below the higher gallery's own
          // floor inside its span, the trough is filled back to the floor line - without it the
          // junction cut the gallery into islands behind 17-row steps no walker takes (12-13).
          // The depth cap leaves the ramp's own throat open; only the shallow merged trough fills.
          // (a merged column reads air at floor+1 - the throat below rock there reads d=0 and is
          // left be; the cap only guards a genuine shaft. The landing is GRADED along the
          // climb's own direction - a flat fill walled the arriving ramp off behind a 21-row
          // side, 12-13: the line starts at the trough's floor where the merge begins and
          // rises at the ramp's grade to the gallery's own floor.)
          const jx0 = Math.max(hi.x0, Math.min(x, end.x)), jx1 = Math.min(hi.x1, Math.max(x, end.x));
          let line = null;
          for (let s2 = 0; s2 <= jx1 - jx0; s2 += 1) {
            const xx = dir > 0 ? jx0 + s2 : jx1 - s2;
            let d = 0;
            while (d < Li(44) && (PW.get(world, xx, hi.floor + 1 + d) & PW.ID_MASK) === M.AIR) d += 1;
            if (d === 0 || d >= Li(44)) { line = null; continue; }
            const trough = hi.floor + d;
            line = line === null ? trough : Math.max(hi.floor, Math.min(trough, line - RISE / RUN));
            for (let y = Math.round(line) + 1; y <= trough; y += 1) {
              PW.set(world, xx, y, M.STONE, { quiet: true });
              PW.setFlag(world, xx, y, PW.FLAG.TUNNEL, false);
            }
          }
        }
      }
    }
    // Blind turns: short climbs off random galleries that die in the rock.
    let stubs = 0;
    for (let k = 0; k < 5 && levels.length; k += 1) {
      const g = levels[rng.int(0, levels.length - 1)];
      const x = Math.round(g.x0 + rng.range(0.1, 0.9) * (g.x1 - g.x0));
      if (climb(x, g.floor, g.floor - Li(170), rng.int(0, 1) ? 1 : -1, rng.int(3, 8))) stubs += 1;
    }
    // Miners' LADDERWAYS (the 12-02 plan's own word: 'trooper-sized, ladders'): where the road
    // runs in its open cut, the flank over it is an island - the maze's west approach ended on
    // a 113-row overlook of the trench. At each cut-to-bore transition a ladder joins the rim
    // to the trench floor: troops climb it, hulls cannot (N104 by nature).
    // (two columns wide, as the side roads' are: at a west-facing wall a man on a one-column ladder spans the
    // rock beside it and the ladder holds no one - s3's east maze adit sat over the highway's portal with its
    // only way down there, turn 302's test; no approach cut - it would bite the portal's face)
    const ladders = t2 ? roadLadders(world, t2, Li, true, false) : [];
    return (layout.labyrinth = { net: net.id, road, galleries, halls, ladderways, lifts, ramps, adits, stubs, ladders });
  }

  // ---- The passes (PS's ask, 12-15): a high mountain OFF the centre has open ground over its
  // crest line no man walks (N124, pw-troops' CREST) - and seed 7's range at 7583 had no tunnel
  // mouth under that line on either flank, its men stood at the line all match. So each one gets
  // a pass: a neutral road through at the land's level where one plans (see THE ROAD below), else
  // ONE troops-only drift through it, its floor under the crest line, a daylight mouth on each flank.
  // Carved with the labyrinth on the final world, deterministic; another floor is tried where
  // the first meets water or finds no foot. A range already crossed by a pass under its own crest
  // line is done.
  // (its floor HALFWAY down from the crest line to the land's level, first: a base seated on the
  // summit later digs its deck rooms just under its top - on seed 11 a pass 8 rows under the line
  // had its floor eaten by them and men dropped into the room - and the shaft it sinks crosses a
  // deep pass as a gap a man jumps, the base's own works left whole)
  const PASS_CREST = 0.55;   // pw-troops' CREST: the crest line's share of a mountain's height
  const PASS_DEPTHS = [0.5, 0.35, 0.65, 0.2, 0.8, 0.1, 0];   // of the way from the crest line down to the land's level
  function carvePasses(world, layout) {
    if (!layout || !layout.mountains || !Number.isFinite(layout.baseY) || !PW.tunnels || !PW.tunnels.createNetwork) return null;
    const K = (PW.SCALE && PW.SCALE.k) || 1;
    const Li = (n) => Math.max(1, Math.round(n / K));
    const W = world.width, gT = world.groundTop;
    const H = Li(30);          // a drift's rows: a trooper and head room (the labyrinth's)
    const SILL = Li(4);        // the flank may stand this far over the floor at a mouth: a step
    const REACH = Li(1600);    // how far out from the summit a flank's foot is looked for
    const wet = (ax, ay, bx, by) => {
      for (let y = Math.max(4, ay - 2); y <= Math.min(world.height - 5, by + 2); y += 2) {
        for (let x = Math.max(4, ax - 2); x <= Math.min(W - 5, bx + 2); x += 2) {
          if ((PW.get(world, x, y) & PW.ID_MASK) === M.WATER) return true;
        }
      }
      return false;
    };
    // (the labyrinth's own ground - its road's portals and approaches, its adits, its galleries -
    // is never cut by a DRIFT: seed 11's range at 7950 runs on into the massif, and a pass through
    // to a foot there broke the maze's way across. A side range that only comes down inside it
    // takes a shallower floor - its saddle - or none. A side ROAD keeps off every road's bore,
    // the labyrinth's among them - pw-labyrinth watches the maze.)
    const lab = layout.labyrinth, MM = layout.mountains.find((q) => q.centre);
    let c0 = Infinity, c1 = -Infinity;
    if (lab) {
      const rt = lab.road && lab.road.id ? (world.roadTunnels || []).find((t) => t.id === lab.road.id) : null;
      if (rt) { c0 = Math.min(c0, rt.a - Li(120)); c1 = Math.max(c1, rt.b + Li(120)); }
      for (const q of lab.galleries || []) { c0 = Math.min(c0, q.x0); c1 = Math.max(c1, q.x1); }
      for (const q of lab.adits || []) { c0 = Math.min(c0, q.mouth - Li(80)); c1 = Math.max(c1, q.mouth + Li(80)); }
    }
    if (!(c1 > c0) && MM) { c0 = MM.x - MM.half; c1 = MM.x + MM.half; }
    // A road from a range's free foot to another road's portal: its floor line meets the floor
    // walked just inside that portal (its entry bank's top, where it has one); plan()'s own tests.
    const joinPlan = (m0, m1, t, opts) => {
      const RT = PW.roadTunnels, mid = (m0 + m1) / 2;
      const atA = t.a >= mid;   // (the other road's a portal on this range's far side, east)
      if (!atA && t.b > mid) return { why: 'the road runs under the range' };
      const px = atA ? t.a : t.b, inward = atA ? 1 : -1, cx = px + inward * Li(2);
      let walk = t.floorAt(px);
      for (let y = t.floorAt(px) - RT.CLEAR + 2; y <= t.floorAt(px); y += 1) {
        const id = PW.get(world, cx, y) & PW.ID_MASK;
        if (id !== M.AIR && PW.mat.phase[id] > PW.PHASE.GAS) { walk = y; break; }
      }
      const free = atA ? RT.footOf(world, m0, -1, opts.flatRun, opts.flatGive) : RT.footOf(world, m1, 1, opts.flatRun, opts.flatGive);
      if (free === null) return { why: 'no flat ground at the free foot' };
      const a = atA ? free : px + 1, b = atA ? px - 1 : free;
      if (b - a < Li(40)) return { why: 'no room' };
      if (b - a > (opts.maxLen || RT.MAX_LEN)) return { why: `too long (${b - a})` };
      const ya = atA ? gT[a] : walk, yb = atA ? walk : gT[b];
      if (Math.abs(yb - ya) > (b - a) * RT.GRADE) return { why: 'too steep between the feet' };
      const floorAt = (x) => Math.round(ya + (yb - ya) * (x - a) / (b - a));
      for (let x = a; x <= b; x += 2) {
        const f = floorAt(x);
        if (gT[x] - f > 200) return { why: 'a chasm under the line' };   // (pw-road-tunnels' MAX_FILL)
        for (let y = f - RT.CLEAR; y <= f; y += 3) if ((PW.get(world, x, y) & PW.ID_MASK) === M.WATER) return { why: 'water over the line' };
      }
      return { a, b, ya, yb, floorAt, end: atA ? 'b' : 'a' };
    };
    const passes = [];
    for (const m of layout.mountains) {
      if (m.centre) continue;   // (the labyrinth's)
      const m0 = Math.max(8, Math.round(m.x - m.half)), m1 = Math.min(W - 9, Math.round(m.x + m.half));
      const crest = layout.baseY - PASS_CREST * m.height;
      // OVER THE TOP (the user's 12-18, Checklist turn 270: 'remove highway tunnels from non-center
      // mountains - units will have to travel over them instead'): a side range gets no road, no cut, no
      // drift, no portal. Its own surface is the way - the land's flanks climb no more than a row a
      // column (all nine side ranges of s7/s3/s11 measured: a 16-column grade of 0.81 at the steepest,
      // inside the hulls' climb), and m.over spares it pw-troops' crest bar (N124 - PS's). The old
      // passes come back with PW.SIDE_TUNNELS.
      if (!PW.SIDE_TUNNELS) { m.over = true; passes.push({ x: Math.round(m.x), crest: Math.round(crest), over: true }); continue; }
      let top = -1, cx0 = -1, cx1 = -1;
      for (let x = m0; x <= m1; x += 1) {
        if (gT[x] >= crest) continue;
        if (top < 0 || gT[x] < gT[top]) top = x;
        if (cx0 < 0) cx0 = x;
        cx1 = x;
      }
      if (top < 0) continue;   // nothing over the line: walked over
      // (a way through counts only if it runs under the WHOLE crest: seed 3's labyrinth road began
      // 8 columns inside the range at 7534 - east of its summit, no way over it at all)
      const under = (a, b) => a <= cx0 && b >= cx1;
      if (passes.some((p) => Number.isFinite(p.a) && under(p.a, p.b) && p.floor >= crest)) continue;
      const rec = { x: Math.round(m.x), crest: Math.round(crest), tried: [] };
      // THE ROAD first (12-15, measured): a drift's mouth on a flank is a face its own height in the
      // land's surface - pw-traverse's trooper and tank both stopped at all four on seed 7, and the
      // hulls drove over these ranges before. A land-level road through, the labyrinth's kind
      // (N104: anyone drives or walks it, neutral and unbarricaded), keeps every way open; the
      // drift below is the fallback where no road plans.
      if (PW.roadTunnels && PW.roadTunnels.plan && PW.roadTunnels.build) {
        // (plain: a side range's way through is a land-level cut, no highway dressing - the user's 12-17 4i)
        const opts = { side: 'neutral', style: 'modern', instant: true, flatRun: 16, flatGive: 10, maxLen: 4200, plain: true };
        const roadRec = (t) => Object.assign(rec, { road: t.id, a: t.a, b: t.b, floor: Math.max(t.floorAt(t.a), t.floorAt(t.b)), net: t.net });
        const have = (world.roadTunnels || []).find((t) => under(t.a, t.b));
        if (have) { passes.push(roadRec(have)); continue; }
        let p = PW.roadTunnels.plan(world, m0, m1, opts);
        // (never into another road's bore - the labyrinth's, or a range's next door)
        let clash = p && p.a !== undefined ? (world.roadTunnels || []).find((t) => p.a <= t.b + Li(4) && p.b >= t.a - Li(4)) : null;
        // (a range whose foot on one side IS another road's portal - seed 3's 7534 and seed 11's 7950
        // stand at the massif's west portal: their flats there are the road's own, found inside its
        // bore - is bored from its free foot TO that portal, the two bores one way through)
        let joined = null;
        if (clash) {
          const j = joinPlan(m0, m1, clash, opts);
          if (j && j.a !== undefined) { p = j; joined = j.end; clash = null; } else rec.tried.push(`join: ${(j && j.why) || 'none'}`);
        }
        if (p && p.a !== undefined && !clash && under(p.a, p.b)) {
          const t = PW.roadTunnels.build(world, p, opts);
          if (t) {
            bankRoadMouths(world, t, Li, joined ? [joined === 'a' ? 'b' : 'a'] : ['a', 'b']);
            if (joined) rec.joins = joined;
            // (its open cuts' ladderways too: without them a summit base's men had no way down -
            // s7's left and right sides deployed no one, the cut's wall 120 rows under the flank)
            rec.ladders = roadLadders(world, t, Li, true);
            passes.push(roadRec(t));
            continue;
          }
          rec.tried.push('road: not built');
        } else rec.tried.push(`road: ${p && p.a !== undefined ? `${clash ? 'meets a road' : 'not under the crest'} at ${p.a}..${p.b}` : (p && p.why) || 'no way through'}`);
      }
      for (const depth of PASS_DEPTHS) {
        const floor = Math.round(crest + Math.max(Li(16), depth * (layout.baseY - crest)));
        if (floor >= layout.baseY) continue;
        // the feet: from the summit out each way to where the flank is down to the floor
        let a = top, b = top;
        while (a > top - REACH && a > 9 && gT[a] < floor - SILL) a -= 1;
        while (b < top + REACH && b < W - 10 && gT[b] < floor - SILL) b += 1;
        if (gT[a] < floor - SILL || gT[b] < floor - SILL) { rec.tried.push(`${floor}: no foot`); continue; }
        if (b >= c0 && a <= c1) { rec.tried.push(`${floor}: the labyrinth's`); continue; }
        if (wet(a, floor - H, b, floor)) { rec.tried.push(`${floor}: wet`); continue; }
        const net = PW.tunnels.createNetwork(world, { side: 'neutral', style: 'modern', use: 'mine', x: a, y: floor });
        const r = PW.tunnels.digBox(world, net, a, floor - H, b, floor, { kind: 'drift' });
        if (!(r && r.ok)) { rec.tried.push(`${floor}: ${r && r.blocked ? 'blocked' : 'not dug'}`); continue; }
        // (the floor made good: open ground under it - a cave's roof, a void - bridged in stone)
        for (let x = a; x <= b; x += 1) {
          for (let y = floor + 1; y <= floor + Li(3); y += 1) {
            if ((PW.get(world, x, y) & PW.ID_MASK) !== M.AIR) continue;
            PW.set(world, x, y, M.STONE, { quiet: true });
            PW.setFlag(world, x, y, PW.FLAG.TUNNEL, false);
          }
        }
        Object.assign(rec, { a, b, floor, net: net.id });
        break;
      }
      passes.push(rec);
    }
    return (layout.passes = passes);
  }

  PW.generateTerrain = generateTerrain;
  PW.carvePockets = (world, layout, seed) => carvePockets(world, layout, world.groundTop, PW.createRandom(seed + 9191));
  PW.reduceTerrain = reduceTerrain;
  // (the passes ride the labyrinth's stage: the same world, the same moment - pw-app's call)
  PW.carveLabyrinth = (world, layout, seed) => {
    const lab = carveLabyrinth(world, layout, seed);
    if (!PW.NO_PASSES) carvePasses(world, layout);
    return lab;
  };
  PW.carvePasses = carvePasses;
  PW.terrainBlob = blob;
  // A stringer vein of ore at (x, y), for workings that found none within reach.
  PW.oreStringer = (world, x, y, random) => oreVein(world, x, y, ORE_TIERS[0], random);
})();
