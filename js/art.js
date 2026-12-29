// All pixel art. Characters: . clear, o light fill, + mid tone, # dark.
// "half" sprites are drawn as the left half and mirrored.
const Art = (() => {
  const val = { '.': 0, o: 1, '+': 2, '#': 3 };
  const mk = rows => { const w = Math.max(...rows.map(r => r.length)), h = rows.length, d = new Uint8Array(w * h); rows.forEach((r, y) => { for (let x = 0; x < r.length; x++) d[y * w + x] = val[r[x]] || 0; }); return { w, h, d }; };
  const full = s => mk(s.trim().split(/\s+/));
  const half = s => mk(s.trim().split(/\s+/).map(r => r + [...r].reverse().join('')));

  // eyes: ex = distance from centre, ey, es = size. head = hat baseline. hand = weapon grip. arm = armour rows.
  const pets = {
    egg: { s: half(`....### ..##ooo .#ooooo .#oo+oo #oo+++o #ooo+oo #oooooo #+ooooo #++oooo #+ooo++ .#ooo++ .#ooooo ..##ooo ....###`) },
    baby: { s: half(`.....#. ....### ..##ooo .#ooooo .#ooooo #oooooo #oooooo #oooooo #oooooo .#oooo+ .#ooo++ ..#####`), ex: 3, ey: 6, es: 1, my: 8, head: 3, hand: [6, 9], arm: [9, 10] },
    child: { s: half(`..##.... .#oo#... .#ooo### ..#ooooo .#oooooo .#oooooo .#oooooo .#oooooo #ooooooo #ooooooo .#oooooo .#ooooo+ .#oooo++ ..#oo+++ ..#oo### ...##...`), ex: 3, ey: 6, es: 2, my: 9, head: 4, hand: [7, 11], arm: [11, 13] },
    teen: { s: half(`..#....... .#o#...... .#oo#.#### ..#oo#oooo ...#oooooo ..#ooooooo ..#ooooooo ..#ooooooo ..#ooooooo ...#oooooo ...##ooooo ..#oo##### .#ooo#oooo #ooo#ooooo #oo##ooooo .##.#oooo+ ....#ooo++ ....#oo+++ ...#ooo### ...#####..`), ex: 3, ey: 6, es: 2, my: 9, head: 4, hand: [8, 14], arm: [12, 16] },
    brute: { s: half(`.##......... #oo#........ #ooo#..##### .#ooo##ooooo ..##oooooooo ...#oooooooo ...#ooo##### ...#oooooooo ...#oooooooo ...#oooooooo ...#o#oooooo ...##o#ooooo ..#o#o###### .#ooo##ooooo #oooo#oooooo #ooooo#ooooo #oooo##oooo+ #ooo#.#ooo++ .#oo#.#oo+++ ..##..#ooooo .....#oooo## .....#ooo#.. .....#####..`), ex: 3, ey: 7, es: 2, my: 10, head: 4, hand: [10, 17], arm: [13, 18] },
    dasher: { s: half(`...##....... ..#oo#...... ..#oo#...... ..#o+o#..... ..#o++#..... ...#o+#..... ...#oo###### ....#ooooooo ...#oooooooo ...#oooooooo ...#oooooooo ...#oooooooo ....#ooooooo .....##ooooo ......###### ...##.#ooooo ..#oo##ooooo ..#ooo#oooo+ ...##.#ooo++ ......#oo+++ .....#ooo### .....#oo#... ....#oo#.... ....####....`), ex: 4, ey: 9, es: 2, my: 12, head: 8, hand: [9, 17], arm: [15, 18] },
    bulwark: { s: half(`........#### .....###oooo ....#ooooooo ...#oooooooo ...#oooooooo ...#oooooooo ...#oooooooo ....#ooooooo ..###o###### .#+++#oooooo #++++#oooooo #+++#ooooooo #++++#oooooo #oo++#oooooo #ooo+#oooooo #ooo#ooooooo .##+#oooooo+ .#++#ooooo++ .#+++#ooo+++ ..#++######+ ...#ooo#..## ...#ooo#.... ...#####....`), ex: 4, ey: 4, es: 2, my: 7, head: 2, hand: [10, 15], arm: [9, 17] },
    grub: { s: half(`.........#.. ........#### ......##oooo ....##oooooo ...#oooooooo ..#ooooooooo ..#ooooooooo ..#ooooooooo .#oooooooooo .#oooooooooo .#ooooo##### #ooooooooooo #oo+oooooooo #o+++ooooooo #oo+oooooooo #oooooooooo+ #oooooooo+++ .#ooooo+++++ ..##########`), ex: 4, ey: 6, es: 2, my: 9, head: 4, hand: [11, 14], arm: [12, 16] }
  };
  // The same heads without the original ears, as [row, left half], for creatures with other ears.
  const bald = {
    baby: [[0, '.......']], child: [[0, '........'], [1, '........'], [2, '....####'], [3, '..##oooo']], teen: [[0, '..........'], [1, '..........'], [2, '......####'], [3, '....##oooo'], [4, '...#oooooo']],
    brute: [[0, '............'], [1, '............'], [2, '.......#####'], [3, '.....##ooooo'], [4, '....#ooooooo']], dasher: [...[0, 1, 2, 3, 4, 5].map(i => [i, '............']), [6, '......######'], [7, '....##oooooo']], bulwark: [], grub: [[0, '............']]
  };
  for (const k in bald) bald[k] = bald[k].map(([i, t]) => [i, [...t].map(q => val[q])]);
  // Where things attach: up = ears on top (distance from centre, row), side = ears at the sides, both from the sprite's top.
  const at = { baby: [4, 3, 6, 5], child: [4, 4, 7, 5], teen: [5, 5, 8, 6], brute: [6, 5, 9, 6], dasher: [5, 9, 9, 10], bulwark: [5, 3, 9, 4], grub: [6, 4, 10, 6] };
  // Left ears; the right one is mirrored. [grown, small, at the side?, ink]. + is the second colour.
  const ears = [null,
    [full(`.###. #ooo# #o+o# #o+o# #ooo# .###.`), full(`.##. #oo# #o+# #oo#`)],
    [full(`#..... ##.... #o#... #+o#.. #++o#. #++oo# #oooo#`), full(`#... ##.. #o#. #+o# #oo#`)],
    [full(`.##. #oo# #+o# #+o# #+o# #+o# #+o# #oo# #oo#`), full(`.#. #o# #+# #+# #o# #o#`)],
    [full(`.####. #oooo# #oooo# #ooo+# #oo++# #oo++# #o++#. .###..`), full(`.### #oo# #o+# #o+# .##.`), 1],
    [full(`#..... #o#... #oo#.. .#oo#. .#ooo# ..#oo#`), full(`#... #o#. .#o# .#o#`), 0, 'bone'],
    [full(`.##... #++#.. #++#.. .##... ..#... ..#... ...#.. ...#..`), full(`##.. ##.. ..#. ..#.`)],
    [full(`#..#.. ##.##. .##++# ###++# .##++# ##.##. #..#..`), full(`#.#. .#+# ##+# .#+# #.#.`), 1],
    null,
    [full(`..###. .#ooo# #ooo#. #oo#.. #o+#.. #o+#.. #o++#. #o++#. .###..`), full(`.## #o# #+# #+# #+# .#.`), 1],
    [full(`#..... ##.... #+#... #+o#.. .#oo#. .#ooo#`), full(`#... #+#. #oo# .#oo`)]];
  // Tails, poking out on the left; the right end is hidden behind the body.
  const tail = [null, full(`..##... .#++#.. #++++#. #++++#. .#++#.. ..##...`), full(`.##.... #++#... #oo#... #oo#... .#oo#.. ..#oo## ...#ooo ....###`), full(`..##.... .#++#... #++++#.. #++++#.. #oooo#.. #ooooo## .#oooooo ..#oooo# ...####.`), full(`#....... ##...... #o#.#... #oo#+#.. .#oo#+#. ..#oooo# ...#oooo ....####`), full(`..#..... .###.... #####... ..#..... ..#..... ..##.... ...##... ....####`), full(`.###... #...#.. #.#.#.. #.##... .#...## ..###.#`), full(`##...... #+#..... #++#.##. .#++#oo# .#++oooo #++#oo## #+#.##.. ##......`)];
  const top = [null, half(`...# .#.# #o#o .#oo ..##`), half(`..# .#+ #++ #++ #++ ###`), full(`..###. .#...# .#.##. ..#... ..##..`), half(`....# #..#o ##.#o #o##o #####`), full(`.##...##. #oo#.#oo# #ooo#ooo# .###o###. ....#.... ....#....`), half(`..#### .#oooo #ooooo #oo#oo #o#.#o .#...#`)];
  const weapon = [
    full(`......## .....#+# ....#+#. ....##.. ...##... ..##.... .##..... ##......`),
    full(`...#.#.# ...#.#.# ...##### ....##.. ...##... ..##.... .##..... ##......`),
    full(`.......## ......#o# .....#o#. ....#o#.. #..#o#... .##o#.... ..##..... .#+.#.... ##.......`),
    full(`...####.. ..#oo+## .#oo+#+# .#++##+. ..##.##. ....##... ...##.... ..##..... .##......`),
    full(`....####. ...#oo++# ...#oo++# ....####+ .....##.. ....##... ...##.... ..##..... .##......`),
    full(`........### .......#oo# ......#oo#. .......##.. ......##... .....##.... ....##..... ...##...... ..##....... .##........`),
    full(`.....#.. ...#.#.# ....#o#. ..##o+o# ....#o#. ...#.#.# ..##.#.. .##.....`)];
  const hat = [
    half(`..#### .#ooo+ .#ooo+ .#oo++ ######`),
    half(`...### ..#ooo .#oo++ .#ooo+ ######`),
    half(`#..... ##.... #o#... .#o### ..#o++ ..####`),
    half(`.....# ....#o ....#o ...#oo ...#+o ..#+oo ######`),
    full(`...##... .##oo##. #oo##oo# .##oo##. ...##... ....#... ....#...`),
    half(`#....# ##..## #o##oo #ooooo #+oo+o ######`)];
  const armourIcon = [
    half(`#..... .#..## ..##oo .#oooo .#oo++ ..#ooo ...###`), half(`.##... #oo#.. #ooo## ##oooo .#oooo .#oooo .#oooo .#####`),
    half(`.##... #++#.. #+o+## ##+o+o .#o+o+ .#+o+o .#o+o+ .#####`), half(`###... #oo### #ooooo ##oo## .#ooo# .#oooo ..#ooo ...###`),
    half(`..#### .#oo++ .#ooo+ #oooo+ #ooo++ #oo+++ #ooo++ ######`)];
  const charm = [
    half(`....# ...#o ..#oo ..#oo ..#o+ .#oo+ ##### ....#`), half(`..## .#oo #ooo #oo# .### ...# ...#`), half(`.##.. #o### .#ooo .#o#o .#oo# ..### .#oo+ .#o++ ..###`),
    half(`..### .#ooo #oooo #o### #oooo .#+++ ..###`), half(`...## ..#.. ##### #oooo ##### #++++ #++++ #####`), half(`...## ..#.. .#### ..#o+ ..#++ ..#++ .####`)];
  const food = {
    gruel: half(`.+..+ ..+.. ##### #oooo #oooo .#+++ ..###`), berry: half(`....# ..##. .#oo# #oooo #oo++ .#++# ..##.`),
    meat: full(`...####.. ..#oo++#. .#oo+++#. .#o++++#. .#+++++#. ..#+++#.. ##.###... #o#...... .##......`),
    cake: half(`....# ....# ..### .#ooo ##+++ #oooo #++++ #####`), stew: half(`.+..+ ..+.. ##### #+++# #oooo #oooo .####`), potion: half(`..## ...# ...# ..#o .#oo #+++ #+++ .###`)
  };
  const poop = full(`...#... ..#o#.. .#ooo#. .##+##. #oooo+# #######`);
  const cup = full(`##### #oo+# .#+#. ..#.. .###.`);
  const bowl = half(`##### #oooo .#+++ ..###`);

  const foe = {
    Slug: full(`.#..#........... .#..#........... .#..#........... ..###........... .#ooo#...####... .##o#o###oooo##. .#oooo#oooo++oo# ..#oooooooooo++# ..##ooo+++++++# ................`),
    Beetle: half(`..#..... ...#..## ....#### ....#### ..###### #.#oo+o# .##oo+o# ..#oooo# ###+oo+# ..#oooo# .##oo+o# #..#ooo# ....####`),
    Worm: half(`....#### ...#oooo ..#oo#oo ..#ooooo ..#oo### ...#oooo ...##### ...#oooo ..#ooooo ..###### .#oooooo #ooooo++ #+++++++ ########`),
    Blowfly: half(`.####... #ooo+#.. #oo+oo## .#o+o#oo ..##o##o ....#### ...#++++ ...##### ..#.#+++ ....#### ...#.#.. ..#..#..`),
    Bat: half(`#....... ##....#. #o#..##. #oo###o# #ooo#ooo #oooo#oo #oo#oooo #o#.#ooo ##..#o## #....#oo ......##`),
    Ooze: half(`......## ....##oo ...#oooo ..#ooooo ..#oo##o .#ooo##o .#oooooo .#oooo## #ooooooo #o++oooo #++++o++ ########`),
    Skull: half(`...##### ..#ooooo .#oooooo #ooooooo #oo###oo #o####oo #oo###oo .#oooo## ..#ooooo ..#o#o#o ..#o#o#o ...#####`),
    Wisp: half(`.....### ...##ooo ..#ooooo .#oooooo .#o##ooo .#o##ooo .#oooo## .#oooo## .#oooooo .#oooooo .#oo+ooo .#o#+#o+ ..#..#.#`),
    Cog: half(`.....### .##..#oo #oo##ooo #ooooooo .#oooooo .#oo##oo ##oo##oo #ooooooo #ooooo## ##oooooo .#oooooo #ooooooo #o+##ooo .##..#++ .....###`),
    'Tin Man': half(`.......# ......## ...##### ...#oooo ...#o##o ...#oooo ...#o### ...##### .##ooooo #o#oo+++ #o#oo+oo ##.#oooo ...##### ...#o#.. ..###...`),
    Snowlump: half(`...##### ...##### .####### ...#oooo ...#o#oo ...#oooo ...#oo## #..##ooo .##ooooo ..#oooo# ..#ooooo ..#oooo# ..#++ooo ...#####`),
    Icicle: half(`..###### ..#ooooo ..#ooooo ..#o##oo ...#o#oo ...#oooo ...#oo## ....#ooo ....#o+o .....#o+ .....#o+ ......#+ ......#+ .......#`),
    Imp: half(`.#...... .##..... .#o#.### ..#o#ooo ...#oooo ...#o#oo #..#o##o ##..#ooo #o##o### #oo##ooo .##.#oo+ ....#o++ ....#o## ...###..`),
    Candle: half(`.......# ......#o .....#oo .....#o+ .....#o+ ......## ...##### ...#oooo ...#o##o ...#oooo ...#oo## ...#oooo .###o+++ .#ooo+++ ..######`),
    Glitch: full(`..####..####.... ..#oo#..#oo##... ....#oooooo#.... .####oooooo####. .#oo##oo##oooo#. ...#o##oo##o#... ...#oooooooo#... #####o####o##### #oooooooooooo#.. ..#o+o+o+o+##... ....####..####.. .####......####.`),
    Watcher: half(`..#..#.. ...#.### ....#ooo ..##oooo .#oooo## #ooooo## #oooo### #oooo### .#oooo## ..##oooo ....#ooo ...#.### ..#..#..`)
  };

  // Bosses are painted from shapes: fill, outline once, then add detail.
  function paint(w, h, fn) {
    const d = new Uint8Array(w * h);
    const set = (x, y, t) => { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h) d[y * w + x] = t; };
    const g = {
      ell(cx, cy, rx, ry, t = 1) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (((x + .5 - cx) / rx) ** 2 + ((y + .5 - cy) / ry) ** 2 <= 1) set(x, y, t); return g; },
      rect(x, y, a, b, t = 1) { for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) set(x + i, y + j, t); return g; },
      poly(p, t = 1) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [xi, yi] = p[i], [xj, yj] = p[j], X = x + .5, Y = y + .5; if ((yi > Y) !== (yj > Y) && X < (xj - xi) * (Y - yi) / (yj - yi) + xi) c = !c; } if (c) set(x, y, t); } return g; },
      line(x0, y0, x1, y1, t = 3) { const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1; for (let i = 0; i <= n; i++) set(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, t); return g; },
      dots(t, ...p) { p.forEach(([x, y]) => set(x, y, t)); return g; },
      mirror() { for (let y = 0; y < h; y++) for (let x = 0; x < w / 2; x++) d[y * w + w - 1 - x] = d[y * w + x]; return g; },
      outline() { const c = d.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (!c[y * w + x]) { const n = (i, j) => i >= 0 && j >= 0 && i < w && j < h && c[j * w + i]; if (n(x - 1, y) || n(x + 1, y) || n(x, y - 1) || n(x, y + 1)) d[y * w + x] = 3; } else if (!x || !y || x === w - 1 || y === h - 1) d[y * w + x] = 3; return g; }
    };
    fn(g); return { w, h, d };
  }
  const boss = [
    paint(32, 28, g => g.ell(16, 19, 14, 8).ell(8, 9, 4, 4).ell(24, 9, 4, 4).ell(16, 14, 11, 6).ell(5, 25, 4, 2).ell(27, 25, 4, 2).poly([[11, 7], [11, 1], [14, 4], [16, 0], [18, 4], [21, 1], [21, 7]], 1).outline().rect(12, 5, 8, 1, 2).rect(7, 8, 3, 3, 3).rect(22, 8, 3, 3, 3).line(6, 16, 10, 18).line(10, 18, 22, 18).line(22, 18, 26, 16).ell(16, 23, 7, 3, 2).dots(2, [5, 20], [26, 20], [4, 18], [27, 18], [13, 13], [18, 13])),
    paint(32, 32, g => g.ell(17, 23, 11, 8).ell(12, 13, 9, 7).ell(8, 5, 4, 4).ell(20, 6, 4, 4).poly([[8, 12], [0, 17], [8, 19]]).ell(10, 30, 4, 2).ell(22, 30, 4, 2).outline().ell(8, 5, 2, 2, 2).ell(20, 6, 2, 2, 2).rect(1, 16, 2, 2, 3).rect(7, 11, 2, 3, 3).rect(14, 11, 3, 3, 3).line(5, 18, 13, 18).rect(6, 19, 2, 2, 3).line(27, 25, 31, 20).line(31, 20, 29, 14).line(18, 20, 18, 26, 2).ell(18, 24, 6, 5, 2).line(0, 13, 4, 15, 2).rect(13, 19, 8, 2, 3)),
    paint(32, 30, g => g.ell(16, 15, 12, 11).poly([[5, 20], [1, 29], [5, 28], [9, 23]]).poly([[27, 20], [31, 29], [27, 28], [23, 23]]).poly([[13, 23], [12, 29], [19, 29], [18, 23]]).poly([[7, 8], [1, 2], [10, 5]]).poly([[25, 8], [31, 2], [22, 5]]).outline().ell(15, 15, 8, 7, 2).ell(15, 15, 7, 6, 1).ell(14, 15, 4, 5, 3).rect(12, 12, 2, 2, 1).line(24, 10, 27, 12, 2).line(24, 19, 26, 17, 2)),
    paint(32, 32, g => g.poly([[9, 6], [23, 6], [21, 0], [12, 1]]).rect(4, 6, 24, 2).ell(16, 13, 7, 6).rect(1, 19, 30, 3).poly([[10, 18], [22, 18], [25, 30], [7, 30]]).outline().rect(10, 5, 13, 1, 3).poly([[11, 11], [15, 13], [11, 14]], 3).poly([[21, 11], [17, 13], [21, 14]], 3).line(11, 16, 21, 16).dots(3, [12, 15], [14, 17], [16, 15], [18, 17], [20, 15]).line(1, 22, 0, 26).line(3, 22, 4, 26).line(30, 22, 31, 26).line(28, 22, 27, 26).rect(12, 21, 4, 4, 2).line(18, 24, 21, 27, 2).line(9, 29, 23, 29, 2)),
    paint(32, 32, g => g.ell(16, 18, 12, 11).rect(4, 15, 24, 10).rect(12, 2, 8, 7).rect(10, 1, 12, 2).rect(0, 14, 4, 8).rect(28, 14, 4, 8).rect(7, 28, 5, 3).rect(20, 28, 5, 3).outline().rect(8, 18, 16, 8, 3).ell(16, 27, 6, 6, 2).rect(9, 23, 14, 2, 1).rect(10, 19, 2, 4, 1).rect(14, 19, 2, 4, 1).rect(18, 19, 2, 4, 1).ell(11, 13, 2.6, 2.6, 3).ell(21, 13, 2.6, 2.6, 3).dots(1, [11, 12], [21, 12]).line(8, 9, 13, 11).line(23, 9, 18, 11).rect(12, 5, 8, 1, 2)),
    paint(32, 32, g => g.ell(16, 20, 11, 11).ell(16, 9, 8, 8).ell(4, 19, 4, 8).ell(28, 19, 4, 8).ell(10, 30, 5, 2).ell(22, 30, 5, 2).poly([[9, 5], [6, 0], [12, 3]]).poly([[23, 5], [26, 0], [20, 3]]).outline().ell(16, 10, 5, 4, 2).rect(12, 8, 2, 3, 3).rect(18, 8, 2, 3, 3).rect(13, 13, 6, 2, 3).dots(1, [13, 13], [18, 13]).line(10, 19, 12, 22, 2).line(20, 19, 22, 22, 2).line(15, 21, 17, 24, 2).line(11, 26, 13, 28, 2).line(20, 26, 22, 28, 2).line(2, 23, 3, 26).line(29, 23, 28, 26)),
    paint(32, 32, g => g.poly([[18, 12], [31, 1], [31, 20], [24, 24]], 1).ell(19, 23, 10, 8).poly([[12, 20], [6, 12], [12, 8], [20, 18]]).ell(8, 9, 7, 5).poly([[8, 5], [13, 0], [13, 6]]).ell(13, 30, 4, 2).ell(24, 30, 4, 2).outline().line(18, 13, 30, 3).line(20, 14, 30, 11, 2).line(22, 17, 30, 18, 2).rect(6, 7, 2, 2, 3).line(1, 11, 9, 12).dots(3, [3, 12], [5, 12], [7, 13], [2, 7]).ell(16, 25, 5, 4, 2).line(12, 23, 20, 23, 1).line(12, 26, 20, 26, 1)),
    paint(32, 32, g => { g.rect(6, 4, 20, 20, 3).rect(2, 8, 4, 8, 3).rect(26, 10, 4, 10, 3).rect(8, 24, 5, 6, 3).rect(18, 24, 6, 7, 3).rect(10, 1, 6, 3, 3).rect(0, 20, 4, 3, 2).rect(28, 2, 3, 3, 2).rect(24, 27, 5, 3, 2).rect(10, 9, 4, 5, 1).rect(18, 9, 4, 5, 1).rect(12, 11, 2, 2, 3).rect(18, 11, 2, 2, 3).rect(10, 18, 12, 2, 1).rect(12, 17, 2, 1, 1).rect(18, 20, 2, 1, 1).rect(6, 15, 3, 1, 2).rect(23, 6, 3, 2, 2); })];

  const prop = [
    full(`.+...+.. ..+.+..+ +.+.+.+. .+++++..`), full(`....++.... ..+++.++.. .++.+++++. ++++++.+++`), full(`+++++.++++ +++++.++++ .......... ++.+++++.+ ++.+++++.+`),
    full(`..++++.. .++..++. ++.++.++ ++....++ ++.++.++ ++....++ ++++++++`), full(`+++....... +.+..+++++ +.++++...+ +....+.+++ ++++++.+..`), full(`++++++++ .++.+++. .++..+.. ..+..+.. ..+.....`),
    full(`...+.... ..++..+. .+++.++. .+.++++. ++..+.++ +++..+++`), full(`++..+.+. ..+++..+ +.+..++. .++.+.++ +..+++..`)];

  const icon = {
    care: full(`..##...##.. .#oo#.#oo#. #oooo#oooo# #ooooooooo# #ooooooooo# #ooooooooo# .#ooooooo#. ..#ooooo#.. ...#ooo#... ....#o#.... .....#.....`),
    feed: full(`#.#.#..##.. #.#.#.#oo#. #.#.#.#oo#. #####.#oo#. .###..#oo#. ..#....##.. ..#....##.. ..#....##.. ..#....##.. ..#....##.. ..#....##..`),
    wash: full(`....#...... ...#o#...#. ..#ooo#.#o# ..#ooo#..#. .#ooooo#... #ooooooo#.. #o+ooooo#.# #o++oooo#.. .#o+++o#... ..#####.... ...........`),
    nurse: full(`...#####... ...#...#... ########### #ooooooooo# #oooo#oooo# #oooo#oooo# #oo#####oo# #oooo#oooo# #oooo#oooo# #ooooooooo# ###########`),
    play: full(`........... ..##...##.. .#oo###oo#. #oo#ooooo+# #o###oo#oo# #oo#oooo#o# #ooooooooo# #ooo###ooo# #oo#...#oo# .##.....##. ...........`),
    bag: full(`....###.... ...#...#... ..#######.. .#ooooooo#. #ooooooooo# #oo#####oo# #oo#ooo#oo# #oo#####oo# #ooooooooo# .#+++++++#. ..#######..`),
    stats: full(`.........## ........### ........##. .....#..##. .....#..##. ..#..#..##. ..#..#..##. ..#..#..##. #.#..#..##. #.#..#..##. ###########`),
    quest: full(`##.......## .##.....##. ..##...##.. ...##.##... ....###.... ....###.... ...##.##... #.##...##.# ###.....### .##.....##. #.##...##.#`),
    more: full(`.#########. #ooooooooo# #o#######o# #ooooooooo# #o#####ooo# #ooooooooo# #o#######o# #ooooooooo# #o####oooo# #ooooooooo# .#########.`),
    feel: full(`...#####... .##ooooo##. .#ooooooo#. #oo##o##oo# #oo##o##oo# #ooooooooo# #ooooooooo# #ooo###ooo# .#o#ooo#o#. .##ooooo##. ...#####...`),
    bed: full(`........... #.......... #.......... #.###...... ##ooo#####. ##ooo#++++# #########++# #ooooooooo# ########### #.........# #.........#`),
    shop: full(`########### #o#+#o#+#o# #o#+#o#+#o# .#.#.#.#.#. .#ooooooo#. .#o###o##o# .#o#+#o##o# .#o#+#oooo# .#o#+#oooo# .########## ...........`),
    family: full(`..##....... .#oo#..##.. .#oo#.#oo#. ..##..#oo#. .#oo#..##.. #oooo##oo#. #oooo#oooo# #oo##.#ooo# .#o#oo#oo#. .#o#oo#oo#. .##.##.##..`)
  };
  const goods = {
    soap: full(`.......o#.. ...####.... ..#oooo##.. .#ooooo++#. #oo##oo++#. #ooooo+++#. .#++++++#.. ..######...`),
    pants: half(`##### #oooo #++++ #oooo #ooo# #oo#. ###..`),
    robot: half(`.....# ....## ..#### .#oooo #oo#oo #oo#oo #ooooo #+++++ ###### .##.##`),
    ball: half(`..### .#ooo #oo++ #o+++ #oo++ #oooo .#+oo ..###`),
    music: half(`....## ....#o ...### .##### .#oooo .#o+oo .#oooo ######`),
    telly: full(`..#.....#.. ...#...#... ....#.#.... ########### #ooooooo#o# #o++oooo### #o+ooooo#o# #ooooooo### #ooooooo#o# ########### ..##...##..`),
    bed: full(`........... #.......... #.###...... ##ooo#####. ##ooo#++++# #########++# #ooooooooo# ########### #.........#`),
    fridge: full(`######### #ooooooo# #ooooo#o# #ooooo#o# #ooooooo# ######### #ooooo#o# #ooooo#o# #ooooo#o# #ooooooo# #o+++++o# #ooooooo# ######### .##...##.`),
    flowers: full(`..##..##.. .#oo##oo#. .#o+oo+o#. ..#oooo#.. ..##++##.. ...####... ....##.... ..#.##.#.. ...####... ....##....`),
    house: half(`.....# ....#o ...#oo ..#ooo .#oooo ###### .#oooo .#oo## .#oo#+ .#oo#+ .#####`)
  };
  const furn = {
    toilet: full(`######........ #oooo#........ #ooo+#........ #oooo#........ ######........ .#oo#........ .#oo########. .#oooooooooo# .############ ..#oooooooo#. ..#ooooooo#.. ...#ooooo#... ...#oooo+#... ...########..`),
    tub: full(`..##................... .#..#.................. .#..................... .#..................... ####################### #ooooooooooooooooooooo# .#ooooooooooooooooooo#. .#ooooooooooooooooo++#. .#oooooooooooooooo+++#. ..#################### ...##.............##...`),
    stove: full(`################ #oo##oooooo##oo# ################ #ooooooooooooo+# #o##########oo+# #o#++++++++#oo+# #o#++++++++#oo+# #o##########oo+# #ooooooooooooo+# ################`),
    pot: full(`..#..... .#####.. #ooooo## #oooo+#. .#####..`),
    table: full(`################## #oooooooooooooooo# ################## .#+#..........#+#. .#+#..........#+#. .#+#..........#+#. .#+#..........#+#. .###..........###.`),
    bed: full(`####........................#### #oo#........................#oo# #oo#######..................#oo# #oo#ooooo###################oo# #oo#ooooo#++++++++++++++++++#oo# #oo#######++++++++++++++++++#oo# #oo#++++++++++++++++++++++++#oo# ################################ ##............................##`),
    tree: full(`......#####...... ....##ooooo##.... ...#oooooooooo#.. ..#ooo+ooooooo#.. .#oooooooo+oooo#. .#oo+oooooooooo#. #ooooooo+oooo+oo# #oooooooooooooo+# .#oo+ooooo+ooo+#. ..##ooooooooo+#.. ....##o++++##.... ......#####......`),
    piano: full(`#################### #++++++++++++++++++# #++++++++++++++++++# #################### #o#o##o#o#o##o#o#o#o #oooooooooooooooooo# #################### .##..............##. .##..............##. .##..............##.`)
  };
  const wild = {
    chest: full(`.##############. #oooooo##oooooo# #oooooo##oooooo# ################ #++++++##++++++# #ooooo#oo#ooooo# #oooooo##oooooo# #oooooooooooooo# #oooooooooooooo# ################`),
    open: full(`.##############. #++++++++++++++# #++++++++++++++# #++++++++++++++# ################ #.o.oo.oo.oo.o.# ################ #oooooo##oooooo# #ooooo#oo#ooooo# #oooooo##oooooo# #oooooooooooooo# #oooooooooooooo# ################`),
    mimic: full(`..################.. .#oooooooooooooooo#. #ooo###oooooo###ooo# #ooo#.#oooooo#.#ooo# #ooo###oooooo###ooo# #oooooooooooooooooo# #################### #.#.##.#.##.#.##.#.# ##################.# #++++++++++++++++++# #++++++++++++++++++# #.#.##.#.##.#.##.#.# #################### #oooooooo##oooooooo# #oooooooo##oooooooo# #oooooooooooooooooo# .##################.`),
    fish: full(`..#####...# .#ooooo#.## #o#ooooo##o #ooooooo+oo .#ooo++#.## ..#####...#`),
    fly: full(`##.#.## #o#.#o# #oo#oo# .##o##. #oo#oo# .##.##.`),
    bush: full(`.....######....... ...##oooooo##..... ..#ooooooo+oo###.. .#oo+oooooooooooo# #ooooooo+oooo+ooo# #oo+oooooooooooo+# #oooooo+ooo+ooooo# .#++oooooooo+++##. ..##############..`)
  };
  const nasty = half(`#..... ##..## .#####  .##### ##oo## ###o## ###### ##o#o# .##o#o ..#### .#..#.`);
  const sheep = full(`...####.... ..#oooo##.. .#ooooooo## .#oooooo#### #ooooooo#o## #ooooooo#### .#oooooo##. ..######... ..#.#.#....`);
  const grave = half(`.....### ...##ooo ..#ooooo .#oooo## .#oooo## .#oo#### .#oooo## .#oooo## .#oooo## .#oooooo .#oooo++ .#ooo+++ ########`);
  const ghost = half(`...### ..#ooo .#oooo .#o#oo .#o#oo .#oooo .#ooo# .#oooo .#oooo .#o#oo ..#.##`);
  const rock = half(`..### .#ooo #oooo #oo+o #o+++ .#+++ ..###`);
  const plaster = full(`.###..... #oo##.... #ooooo##. .##o++oo# ...##oo#. .....##..`);

  // 5x7 font as column bytes, 0x20-0x7E
  const F = '0000000000 00005F0000 0007000700 147F147F14 242A7F2A12 2313086462 3649562050 0008070300 001C224100 0041221C00 2A1C7F1C2A 08083E0808 0080703000 0808080808 0000606000 2010080402 3E5149453E 00427F4000 7249494946 2141494D33 1814127F10 2745454539 3C4A494931 4121110907 3649494936 464949291E 0000140000 0040340000 0008142241 1414141414 0041221408 0201590906 3E415D594E 7C1211127C 7F49494936 3E41414122 7F4141413E 7F49494941 7F09090901 3E41415173 7F0808087F 00417F4100 2040413F01 7F08142241 7F40404040 7F021C027F 7F0408107F 3E4141413E 7F09090906 3E4151215E 7F09192946 2649494932 03017F0103 3F4040403F 1F2040201F 3F4038403F 6314081463 0304780403 6159494D43 007F414141 0204081020 004141417F 0402010204 4040404040 0003070800 2054547840 7F28444438 3844444428 384444287F 3854545418 00087E0902 18A4A49C78 7F08040478 00447D4000 2040403D00 7F10284400 00417F4000 7C04780478 7C08040478 3844444438 FC18242418 18242418FC 7C08040408 4854545424 04043F4424 3C4040207C 1C2040201C 3C4030403C 4428102844 4C9090907C 4464544C44 0008364100 0000770000 0041360800 0201020402'.split(' ');
  const font = F.map((h, i) => { let c = h.match(/../g).map(x => parseInt(x, 16)); if (i === 0) return [0, 0, 0]; while (c.length > 1 && !c[0]) c.shift(); while (c.length > 1 && !c[c.length - 1]) c.pop(); return c; });
  const tinySrc = 'A25755 B65656 C34443 D65556 E74647 F74644 G34553 H55755 I72227 J11152 K55655 L44447 M57755 N65555 O25552 P65644 Q25563 R65655 S34216 T72222 U55557 V55552 W55775 X55255 Y55222 Z71247 075557 126227 271747 371717 455711 574717 647757 771122 875757 975717 .00002 :02020 /11244 %51245 +02720 -00700 !22202 ?71202 \'22000 $36236 ,00024';
  const tiny = {}; tinySrc.split(' ').forEach(s => { tiny[s[0]] = [...s.slice(1)].map(Number); });
  return { bald, at, ears, tail, top, pets, weapon, hat, armourIcon, charm, food, poop, cup, bowl, wild, furn, nasty, sheep, goods, foe, boss, prop, icon, grave, ghost, rock, plaster, font, tiny };
})();
if (typeof module !== 'undefined') module.exports = Art;
