// The colour language (the user's 12-14 order; board/COLOUR-LANGUAGE-PLAN-wgm.md), behind PW.PALETTE:
//  1. a building's category as seen by the side playing (world.fogSide): its own - pass; the enemy's -
//     shoot; neutral; watching both, each faction's own hue;
//  2. the tint keeps the art's lightness and takes the category's hue (a dark cell stays dark, a light
//     one light; the hue moves to the category's);
// (the pictures - the board's News - show it drawn)
// --page=pixel-world.html --params=det=1&seed=N (on by default since the flip; flags=PALETTE:0 for the old look)
const { world } = pwApp;
const checks = [];
const check = (ok, text) => checks.push(`${ok ? 'PASS' : 'FAIL'} ${text}`);
const info = (t) => checks.push(`INFO ${t}`);
check(PW.PALETTE === true && !!PW.paletteOf && !!PW.paletteTint, `the palette is on and loaded (${PW.PALETTE})`);
const side = (b) => b.faction || b.side || 'neutral';
const bs = (world.buildings || []).filter((b) => b && b.body && !b.plate && b.cores && b.cores.length);
const L = bs.find((b) => side(b) === 'left'), R = bs.find((b) => side(b) === 'right'), N = bs.find((b) => side(b) === 'neutral');
const hueOf = (rgb) => { const [r, g, b] = rgb.map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return -1; const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
// 1.
const f0 = world.fogSide;
world.fogSide = 'left';
const own = PW.paletteOf(world, L), foe = PW.paletteOf(world, R), neu = N ? PW.paletteOf(world, N) : null;
world.fogSide = null;
const wl = PW.paletteOf(world, L), wr = PW.paletteOf(world, R);
world.fogSide = f0;
const blue = (c) => hueOf(c) > 190 && hueOf(c) < 240, red = (c) => hueOf(c) < 15 || hueOf(c) > 345, amber = (c) => hueOf(c) > 35 && hueOf(c) < 60;
check(L && R && blue(own) && red(foe) && (!neu || amber(neu)), `seen by the left: its own building blue (hue ${hueOf(own).toFixed(0)}), the enemy's red (${hueOf(foe).toFixed(0)}), neutral amber (${neu ? hueOf(neu).toFixed(0) : '-'})`);
check(hueOf(wl) !== hueOf(wr) && !blue(wl) && blue(wr), `watching both: each faction its own hue (left ${hueOf(wl).toFixed(0)}, right ${hueOf(wr).toFixed(0)})`);
// 2.
const pack = (r, g, b) => (255 << 24 | b << 16 | g << 8 | r) >>> 0, un = (v) => [v & 255, v >>> 8 & 255, v >>> 16 & 255];
const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
let keepsL = 0, takesH = 0, n = 0;
for (const c of [[40, 40, 44], [120, 116, 108], [200, 60, 50], [180, 190, 200], [90, 140, 60]]) {
  for (const cat of [own, foe]) {
    const t = un(PW.paletteTint(pack(...c), cat));
    n += 1;
    if (Math.abs(lum(t) - lum(c)) <= Math.max(14, lum(c) * 0.2)) keepsL += 1;
    if (hueOf(t) < 0 || Math.abs(((hueOf(t) - hueOf(cat) + 540) % 360) - 180) <= 25) takesH += 1;
  }
}
check(keepsL === n && takesH >= n - 1, `the tint keeps the art's lightness (${keepsL} of ${n}) and takes the category's hue (${takesH} of ${n})`);
// (its cost is the FPS check's - tools/check-beta-game --fps with flags=PALETTE:1 against without, on
// Large - taken before the switch flips; the headless draw calls here time nothing real)
void info;
return { checks };
