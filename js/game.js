(() => {
  // The screen is 128 wide and as tall as the window needs (182 at least). All extra height goes to the scene:
  // scenes are drawn in a 64x48 stage; OY rows are added above it and the rest below. HZ is where wall meets floor.
  const W = 128, SY = 16, SW = 64, FLOOR = 44;
  let H = 182, D = 0, SH = 48, OY = 0, HZ = FLOOR + 1, SB = SY, FRONT = 0;
  const KEY = 'scrapling1', META = 'scrapling-meta';
  const cv = document.getElementById('lcd'), cx = cv.getContext('2d'), small = document.createElement('canvas'), sx = small.getContext('2d');
  let img;
  // Two layers: buf/mask for fine print, sc for the chunky scene. Each holds a tone, an ink and a light level.
  let buf, bufC, bufS, mask, cur, cur3, sc, scC, scS;
  function layout(h) {
    H = Math.max(182, h); D = H - 182; const more = (D + 12) >> 1; SH = 48 + more; OY = Math.round(more * .7); FRONT = more - OY; HZ = FLOOR + 1 - Math.round(more * .25); SB = SY + OY * 2;
    const n = W * H, m = SW * SH; buf = new Uint8Array(n); bufC = new Uint8Array(n); bufS = new Float32Array(n); mask = new Uint8Array(n); cur = new Float32Array(n); cur3 = new Float32Array(n * 3); sc = new Uint8Array(m); scC = new Uint8Array(m); scS = new Float32Array(m);
    small.width = W; small.height = H; img = sx.createImageData(W, H);
  }
  const { id: INK, by: BY } = Ink;
  let ci = 0, ps = 0, scene = null, night = false, wave = null;
  const era = () => s ? Math.min(s.view == null ? 9 : s.view, s.seen) : 0;
  const inked = (n, fn) => { const o = ci; ci = typeof n === 'string' ? INK[n] : n; const v = fn(); ci = o; return v; };
  // Menus, bars and text take their colours from the place on screen. Tones: 0 and 1 paper, 2 middle, 3 ink; row 4 dims
  // coloured fills at night. Tones above 3 are coloured fills: the middle tone of ink (tone - 4).
  const GREY = [[188, 202, 163], [188, 202, 163], [122, 134, 109], [32, 43, 37], [255, 255, 255]], ui = GREY.map(c => [c[0], c[1], c[2]]);
  let uiPlace = Ink.bg.house[0], uiRoom = null, uiDark = false, uiTurn = 0;
  const hue = (n, t) => era() ? 4 + (typeof n === 'string' ? INK[n] : n) : t;
  function tintUi(dt) {
    const E = wave && wave.r < 60 ? wave.from : era(); if (scene) { uiPlace = uiRoom || scene; uiDark = night; } // menus keep the colours of the place behind them
    const { top, bot, floor } = uiPlace, air = [0, 1, 2].map(n => top[n] * .6 + bot[n] * .4), glow = (air[0] + air[1] + air[2]) / 3, lift = glow < 212 ? (212 - glow) / (255 - glow) : 0; let moved = false;
    for (let n = 0; n < 3; n++) {
      const dim = uiDark ? [.62, .66, .84][n] : 1, paper = (air[n] + (255 - air[n]) * lift) * dim, dark = floor[n] * (uiDark ? .16 : .24) + 6, want = [paper, paper, dark + (paper - dark) * (uiDark ? .22 : .28), dark, 255 * dim];
      for (let t = 0; t < 5; t++) {
        const w = E === 0 ? GREY[t][n] : E === 1 ? (want[t] + GREY[t][n]) / 2 : want[t], gap = w - ui[t][n];
        if (gap !== 0) { ui[t][n] = Math.abs(gap) < .5 ? w : ui[t][n] + gap * Math.min(1, dt * 7); moved = true; }
      }
    }
    if (moved) uiTurn++;
  }
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { fmt, clamp } = Sim;
  let s = null, T = 0, last = 0;
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
  const meta = load(META, { graves: [], best: 0, sound: true, help: false });
  const saveMeta = () => { try { localStorage.setItem(META, JSON.stringify(meta)); } catch { } };
  const save = () => { if (s && s.tot.bosses > meta.best) { meta.best = s.tot.bosses; saveMeta(); } if (s) try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { } };

  // ---------- sound
  let ac = null, bus = null, woke = 0;
  const live = () => meta.sound && ac && !document.hidden && (ac.state === 'running' || performance.now() - woke < 400); // nothing piles up while audio is asleep
  // noise bursts: [pitch, start, length, loudness, glide to]
  const air = (...n) => { if (live()) for (const [f, t, l, v, to] of n) Voice.puff(ac, bus, ac.currentTime + t, l, f, v, { to, soft: l * .25 }); };
  // smooth notes: [from, start, length, loudness, to, shape]
  const note = (...n) => { if (live()) for (const [f, t, l, v, to, type] of n) { const o = ac.createOscillator(), g = ac.createGain(), a = ac.currentTime + t; o.type = type || 'sine'; o.frequency.setValueAtTime(f, a); if (to) o.frequency.exponentialRampToValueAtTime(to, a + l); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v, a + .006); g.gain.exponentialRampToValueAtTime(.0006, a + l); o.connect(g).connect(bus); o.start(a); o.stop(a + l + .02); } };
  function beep(...n) { // [freq, start, length]
    if (!live()) return;
    for (const [f, t, l] of n) {
      const o = ac.createOscillator(), g = ac.createGain(), a = ac.currentTime + t;
      o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.035, a); g.gain.setValueAtTime(0.035, a + l * 0.7); g.gain.linearRampToValueAtTime(0, a + l);
      o.connect(g).connect(ac.destination); o.start(a); o.stop(a + l + 0.02);
    }
  }
  const snd = {
    bell: () => note([294, 0, 2.2, .13], [588, 0, 1.6, .06], [705, 0, 1.1, .045], [882, 0, .8, .03]),
    tick: () => beep([1200, 0, .03]), ok: () => beep([1050, 0, .05], [1570, .06, .07]), no: () => beep([260, 0, .12]),
    hit: () => beep([330, 0, .03]), crit: () => beep([880, 0, .03], [1320, .03, .05]), hurt: () => beep([180, 0, .06]),
    win: () => beep([784, 0, .07], [1047, .08, .07], [1319, .16, .12]), level: () => beep([523, 0, .08], [659, .09, .08], [784, .18, .08], [1047, .27, .2]),
    loot: () => beep([1319, 0, .05], [1760, .06, .1]), down: () => beep([392, 0, .15], [330, .16, .15], [262, .32, .3]),
    flush: () => beep([700, 0, .06], [560, .07, .06], [420, .14, .07], [300, .22, .1], [240, .33, .14]), zap: () => beep([1900, 0, .03], [900, .03, .03], [2200, .06, .04]), boss: () => beep([196, 0, .12], [196, .18, .12], [147, .36, .3]), wind: () => beep([1500, 0, .06], [1500, .12, .06]), poo: () => beep([220, 0, .05], [160, .06, .1]),
    call: () => beep([1400, 0, .08], [1400, .16, .08], [1400, .32, .08]),
    // weapons, by kind: stick, fork, sword, axe, mallet, spear, wand, pistol, shotgun, machine gun
    weapon: (k, big) => { const v = big ? 1.5 : 1; [() => air([1800, 0, .05, .12 * v, 700]), () => { air([3000, 0, .05, .1 * v]); note([1500, .02, .12, .05 * v, 1300]); }, () => { air([900, 0, .16, .16 * v, 5200]); note([2300, .08, .3, .05 * v, 2100], [3450, .08, .22, .03 * v]); }, () => { air([700, 0, .22, .14 * v, 1800], [500, .1, .1, .2 * v]); note([190, .1, .12, .16 * v, 90]); }, () => { note([130, 0, .32, .34 * v, 42]); air([300, 0, .22, .3 * v, 90]); }, () => air([2600, 0, .08, .12 * v, 900], [2400, .09, .08, .1 * v, 800], [2200, .18, .08, .1 * v, 700]), () => note([600, 0, .22, .07 * v, 2400, 'triangle'], [1800, .1, .26, .05 * v, 500, 'triangle']),
      () => { air([2600, 0, .13, .34 * v, 260]); note([240, 0, .1, .22 * v, 60]); }, () => { air([1100, 0, .36, .42 * v, 110], [2600, .34, .04, .12], [1700, .44, .05, .13]); note([120, 0, .28, .34 * v, 36]); }, () => { for (let i = 0; i < 6; i++) { air([2300 - i * 60, i * .06, .055, .24 * v, 400]); note([190, i * .06, .05, .15 * v, 70]); } }][k](); },
    fist: () => { air([700, 0, .06, .2, 250]); note([170, 0, .08, .16, 80]); }, dodge: () => air([1200, 0, .13, .1, 3600]), block: () => { note([900, 0, .2, .08, 820, 'triangle'], [1370, 0, .16, .05]); air([2500, 0, .04, .12]); }, dizzy: () => note([1300, 0, .1, .06, 1700], [1500, .11, .1, .06, 1950], [1250, .22, .14, .06, 1650]),
    step: () => air([420 + Math.random() * 160, 0, .035, .045]), door: () => { air([300, 0, .07, .16]); note([240, .02, .1, .07, 170]); }, coin: () => note([1976, 0, .08, .07], [2637, .07, .26, .07]), open: () => note([520, 0, .06, .05, 780]), close: () => note([700, 0, .06, .045, 460]),
    knock: () => { for (const t of [0, .16, .32]) { note([170, t, .07, .22, 110]); air([500, t, .03, .14]); } }, smash: () => { air([2600, 0, .3, .28, 6000], [900, .02, .2, .24, 300]); for (let i = 0; i < 6; i++) note([2200 + Math.random() * 2500, .05 + i * .05, .15, .04]); }, drag: () => air([260, 0, .28, .12, 180]),
    munch: () => air([1500, 0, .05, .13, 700], [1100, .08, .045, .1, 600]), swish: () => air([2200, 0, .22, .1, 4200]), boing: () => note([240, 0, .22, .12, 520], [520, .1, .14, .05, 380]), bubble: () => { const f = 420 + Math.random() * 500; note([f, 0, .07, .07, f * 1.9]); }, scrub: () => air([3200, 0, .07, .05, 4600]),
    splash: () => { air([1600, 0, .4, .22, 500], [3800, .02, .25, .1, 1500]); for (let i = 0; i < 4; i++) { const f = 500 + Math.random() * 700; note([f, .12 + i * .07, .06, .05, f * 1.7]); } }, splosh: () => { air([900, 0, .22, .09, 500]); note([480, .05, .07, .05, 900]); }, cast: () => { air([1000, 0, .18, .1, 3000]); note([700, .38, .09, .08, 340]); }, bite: () => note([380, 0, .07, .12, 700], [380, .12, .07, .12, 760]), reel: () => { for (let i = 0; i < 9; i++) air([3400, i * .05, .014, .1]); },
    rattle: () => air([900, 0, .04, .16], [1200, .08, .04, .12], [850, .16, .05, .16]), chest: () => { note([150, 0, .35, .07, 260, 'sawtooth']); [0, 1, 2, 3, 4, 5].forEach(i => note([[1047, 1319, 1568, 2093, 2637, 3136][i], .34 + i * .06, .3, .06])); }, rustle: () => air([4200, 0, .09, .07, 2800], [3500, .1, .1, .07, 5000]), pop: () => note([500, 0, .06, .1, 1100]),
    bird: () => { const f = 2300 + Math.random() * 900; for (let i = 0; i < 3; i++) note([f, i * .13, .08, .035, f * (i % 2 ? .8 : 1.3)]); }, drip: () => note([1500, 0, .09, .08, 2300], [1500, .2, .09, .03, 2300], [1500, .4, .09, .012, 2300]), echo: () => note([320, 0, .3, .07, 250], [320, .28, .3, .035, 250], [320, .56, .3, .015, 250]), found: () => note([880, 0, .1, .07], [1175, .1, .1, .07], [1760, .2, .3, .07]),
    clothes: () => air([2600, 0, .1, .08, 1500], [1800, .14, .12, .08, 3000]), heal: () => note([660, 0, .16, .07, 880], [990, .14, .3, .07, 1320]), sparkle: () => [0, 1, 2, 3, 4].forEach(i => note([1400 + Math.random() * 1800, i * .06, .22, .035])), sweet: () => [523, 659, 784, 1047, 1319].forEach((f, i) => note([f, i * .13, .7, .06])), crack: () => air([3000, 0, .03, .2], [2500, .09, .03, .2], [3400, .2, .06, .22]), evolve: () => note([220, 0, 1.4, .07, 1760, 'triangle'], [330, 0, 1.4, .05, 2640])
  };
  // ---------- voices. talk remembers who is speaking and until when, so mouths move along.
  const talk = new Map(); let chatT = 3, turn = 0;
  function speak(lk, mood, o = {}) {
    if (!lk || lk.stage === 'egg' || meta.voice === false || !live() || (tune && mood !== 'sing')) return 0; const at = o.at || 0, now = [...talk.values()].filter(q => q[1] > T);
    if (now.length > 3 || (talk.get(lk.pid) || [0, 0])[1] > T + at) return 0; const d = Voice.babble(ac, o.out || bus, Voice.profile(lk), mood, o); talk.set(lk.pid, [T + at, T + at + d]); return d;
  }
  const sayAs = (p, mood, o) => p ? speak(Sim.look(p, s), mood, o) : 0, any = a => a[Math.floor(Math.random() * a.length)];
  const everyoneSays = (mood, vol = .8) => { if (s) Sim.folks(s).filter(p => p.hurt !== 1).slice(0, 4).forEach((p, i) => sayAs(p, mood, { at: i * .12 + Math.random() * .08, vol: vol * (i ? .6 : 1) })); };
  // The music box: an original tune, 32 beats at 120 a minute, on plucked bells with a soft bass.
  let tune = null;
  const MEL = [76, 79, 84, 79, 81, 79, 76, 72, 74, 77, 81, 77, 79, 76, 74, 0, 76, 79, 84, 86, 88, 86, 84, 79, 81, 84, 83, 79, 84, 0, 84, 0], OFF = [0, 77, 0, 83, 0, 77, 0, 74, 0, 79, 0, 79, 0, 77, 72, 71, 0, 77, 0, 84, 0, 88, 0, 81, 0, 83, 81, 83, 0, 79, 88, 0], BASS = [48, 53, 50, 55, 48, 52, 53, 48];
  function stopTune() { if (!tune) return; const g = tune; tune = null; g.gain.cancelScheduledValues(ac.currentTime); g.gain.setTargetAtTime(0, ac.currentTime, .03); setTimeout(() => g.disconnect(), 250); }
  function playTune() {
    stopTune(); if (!meta.sound || !ac || document.hidden) return; const out = tune = ac.createGain(), t0 = ac.currentTime + .05; out.gain.value = .16; out.connect(ac.destination);
    const pluck = (m, t, v, len, type = 'sine') => { if (!m) return; const f = 440 * 2 ** ((m - 69) / 12); for (const [mul, vol, d] of type === 'sine' ? [[1, 1, len], [3.01, .25, len * .35], [5.4, .08, .12]] : [[1, 1, len]]) { const o = ac.createOscillator(), g = ac.createGain(), a = t0 + t; o.type = type; o.frequency.value = f * mul; g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(v * vol, a + .004); g.gain.exponentialRampToValueAtTime(.0008, a + d); o.connect(g).connect(out); o.start(a); o.stop(a + d + .03); } };
    for (let b = 0; b < 32; b++) { const t = b * .5, root = BASS[b >> 2]; pluck(MEL[b], t, .5, 1.1); pluck(OFF[b], t + .25, .34, .7); if (b % 2 === 0) pluck(root, t, .5, .5, 'triangle'); else { pluck(root + 12, t, .22, .25, 'triangle'); pluck(root + (root === 50 || root === 52 ? 15 : 16), t, .2, .25, 'triangle'); pluck(root + 19, t, .2, .25, 'triangle'); } }
    pluck(84, 16, .5, 1.5); pluck(76, 16, .3, 1.5); pluck(48, 16, .5, 1, 'triangle');
    const hz = m => 440 * 2 ** ((m - 69) / 12), crew = Sim.folks(s).slice(0, 3), sing = ac.createGain(); sing.gain.value = 3.2; sing.connect(out); talk.clear(); // they take turns, two bars each
    crew.forEach((p, i) => { const notes = []; for (let b = 0; b < 32; b++) if (MEL[b] && ((b >> 3) % crew.length === i || b >= 24)) notes.push([b * .5 + .03, .4, hz(MEL[b] - 12), 'aoiu'[b % 4]]); if (notes.length) speak(Sim.look(p, s), 'sing', { notes, out: sing, vol: i ? .7 : .9 }); });
  }
  function wakeAudio() {
    if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (C) { ac = new C(); bus = ac.createDynamicsCompressor(); bus.threshold.value = -16; bus.ratio.value = 6; bus.connect(ac.destination); } }
    if (ac && ac.state !== 'running') { woke = performance.now(); ac.resume(); }
  }

  // ---------- drawing
  const px = (x, y, t) => { if (x >= 0 && y >= 0 && x < W && y < H) { const i = y * W + x; buf[i] = t; bufC[i] = ci; bufS[i] = ps; mask[i] = 1; } };
  const rect = (x, y, w, h, t) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) px(i, j, t); };
  function text(str, x, y, t = 3) { x = Math.round(x); for (const ch of '' + str) { const g = Art.font[ch.charCodeAt(0) - 32] || Art.font[31]; for (const c of g) { for (let b = 0; b < 8; b++) if (c >> b & 1) px(x, y + b, t); x++; } x++; } return x; }
  const tw = str => { let w = 0; for (const ch of '' + str) w += (Art.font[ch.charCodeAt(0) - 32] || Art.font[31]).length + 1; return w - 1; };
  const ctext = (str, y, t, cxx = W / 2) => text(str, cxx - tw(str) / 2, y, t);
  function tiny(str, x, y, t = 3) { x = Math.round(x); for (const ch of ('' + str).toUpperCase()) { const g = Art.tiny[ch]; if (g) for (let r = 0; r < 5; r++) for (let b = 0; b < 3; b++) if (g[r] >> (2 - b) & 1) px(x + b, y + r, t); x += ch === ' ' ? 3 : 4; } return x; }
  const tinyw = str => { let w = 0; for (const c of '' + str) w += c === ' ' ? 3 : 4; return w - 1; };
  function wrap(str, w) { const out = []; for (const para of str.split('\n')) { let l = ''; for (const word of para.split(' ')) { if (l && tw(l + ' ' + word) > w) { out.push(l); l = word; } else l = l ? l + ' ' + word : word; } out.push(l); } return out; }
  const fine = (sp, x, y, inv) => { for (let j = 0; j < sp.h; j++) for (let i = 0; i < sp.w; i++) { const v = sp.d[j * sp.w + i]; if (v) px(x + i, y + j, v === 1 && ci ? hue(ci, inv ? 3 : 1) : inv ? 4 - v : v); } };
  const bar = (x, y, w, h, f, ink) => { rect(x, y, w, h, 3); rect(x + 1, y + 1, w - 2, h - 2, 0); rect(x + 1, y + 1, Math.round((w - 2) * clamp(f, 0, 1)), h - 2, hue(ink || 'sGreen', 3)); };
  // scene layer: chunky pixels, 64x48
  let shx = 0;
  let ox = 0; // camera shift while drawing the house
  let tf = null; // bends whatever is drawn while it is set
  const S = (x, y, t) => { if (tf) [x, y] = tf(x, y); x = Math.round(x) + shx + ox; y = Math.round(y) + OY; if (x < 0 || y < 0 || x >= SW || y >= SH) return; const i = y * SW + x; sc[i] = t; scC[i] = ci; scS[i] = ps; };
  const srect = (x, y, w, h, t) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) S(x + i, y + j, t); };
  const lit = (i, j, w, h) => .2 - .34 * j / h - .16 * i / w;
  function spr(sp, x, y, o = {}) {
    x = Math.round(x); y = Math.round(y); const old = ci; if (o.c != null) ci = typeof o.c === 'string' ? INK[o.c] : o.c;
    for (let j = 0; j < sp.h; j++) for (let i = 0; i < sp.w; i++) { const v = sp.d[j * sp.w + (o.flip ? sp.w - 1 - i : i)]; if (v) { ps = lit(i, j, sp.w, sp.h); S(x + i, y + j, o.white ? (v === 1 ? 3 : 1) : o.ghost ? 2 : v); } }
    ci = old; ps = 0;
  }
  const shadow = (x, y, w) => { if (era() >= 3) inked('stone', () => srect(x - w / 2 + 1, y, w - 2, 1, 2)); };
  // The body for a look: original ears or a bald head, then widened, slimmed, stretched or squashed to the build.
  const frames = new Map();
  function bodyOf(look) {
    const st = Art.pets[look.stage] ? look.stage : 'baby', P = Art.pets[st], b = look.build || 0; if (st === 'egg' || (!look.ears && !b)) return P;
    const key = st + (look.ears ? 1 : 0) + b; if (frames.has(key)) return frames.get(key);
    const small = st === 'baby', kid = small || st === 'child', dw = [0, small ? 1 : 2, -1, 0, 0, small ? 1 : 2][b], dh = small ? 0 : [0, 0, 0, kid ? 1 : 2, kid ? -1 : -2, -1][b], hw = P.s.w / 2, at = P.arm[0] + 1;
    let rows = []; for (let j = 0; j < P.s.h; j++) rows.push([...P.s.d.slice(j * P.s.w, j * P.s.w + hw)]); if (look.ears) for (const [j, t] of Art.bald[st]) rows[j] = t.slice();
    rows = rows.map(q => dw > 0 ? [...q, ...Array(dw).fill(q[hw - 1])] : q.slice(0, hw + dw)); if (dh > 0) rows.splice(at, 0, ...Array(dh).fill(0).map(() => rows[at].slice())); else if (dh < 0) rows.splice(at, -dh);
    const w = (hw + dw) * 2, d = new Uint8Array(w * rows.length); rows.forEach((q, j) => { d.set(q, j * w); d.set(q.slice().reverse(), j * w + hw + dw); });
    const R1 = { ...P, s: { w, h: rows.length, d }, dw, hand: [P.hand[0] + dw, P.hand[1] + (P.hand[1] > at ? dh : 0)], arm: [P.arm[0], P.arm[1] + dh] }; frames.set(key, R1); return R1;
  }
  // Which pixels a marking covers. i, j from the sprite's corner, ax = distance from its middle.
  function marked(m, i, j, ax, sp, P, cx0) {
    switch (m) {
      case 1: return (i * 7 + j * 13) % 23 < 3; case 2: return ax > sp.w * .24 && j % 4 === 1; case 3: return j > P.ey - 3 && j < P.ey + 3 && ax < P.ex + 2; case 4: return j > sp.h * .72;
      case 5: return ((i - cx0) / (sp.w * .24)) ** 2 + ((j - sp.h * .72) / (sp.h * .22)) ** 2 < 1; case 6: return i < cx0; case 7: return ax < 1.6 && j < P.my - 1; case 8: return Math.sin(i * .8 + 1) + Math.sin(j * .62 + i * .25) > .85;
      case 9: return j > P.my && (j - P.my) % 5 < 2; case 10: return Math.hypot(i - cx0 - P.ex, j - P.ey - .5) < 3.3; case 11: return j < P.head + 2 || j > sp.h - 5; default: return false;
    }
  }
  // the pet, standing with its feet on ground line gy, centred on x
  function pet(look, x, gy, o = {}) {
    const P = bodyOf(look), sp = P.s; x = Math.round(x);
    const sq = o.squash ? 1 : 0, left = x - sp.w / 2, top = Math.round(gy) - sp.h + 1;
    const fur = INK['fur' + (look.fur || 0)], old = ci, E = era(), cx0 = sp.w / 2 - .5; if (!o.noShadow) shadow(x, gy > FLOOR ? gy + 1 : gy > FLOOR - 6 && !OY ? FLOOR + 1 : gy + 1, sp.w);
    const egg = look.stage === 'egg', trim = look.trim == null ? fur : INK['fur' + look.trim], two = trim !== fur, small = look.stage === 'baby' || look.stage === 'child', at = Art.at[look.stage], ear = !egg && Art.ears[look.ears || 0];
    // ears, tails and crests: + in their art is the second colour
    const part = (q, px0, py0, flip, main) => { for (let j = 0; j < q.h; j++) for (let i = 0; i < q.w; i++) { const v = q.d[j * q.w + (flip ? q.w - 1 - i : i)]; if (!v) continue; ci = main != null ? main : v === 2 ? trim : fur; ps = lit(i, j, q.w, q.h) * .6; S(px0 + i, py0 + j, o.white ? (v === 1 ? 3 : 1) : v === 2 && two ? 1 : v); } };
    const setEars = () => { const q = ear[small ? 1 : 0], ink1 = ear[3] ? INK[ear[3]] : null, dw = P.dw || 0; for (const d of [0, 1]) { const w = q.w, c = ear[2] ? at[2] + dw + (small ? 0 : 1) : at[0] + (dw > 0 ? 1 : 0), y0 = ear[2] ? top + at[3] + sq - 1 - (look.ears === 7 ? 1 : 0) : top + at[1] + sq - q.h + 1; part(q, d ? x + c - (w >> 1) : x - c - w + (w >> 1), y0, d, ink1); } };
    if (!egg && look.tail) { const q = Art.tail[look.tail], wag = Math.floor(T * 3 + (look.fur || 0)) % 4 === 0 ? 1 : 0; part(q, Math.round(left) + (small ? 3 : 4) - q.w + (P.pad || 0), top + sp.h - q.h - (small ? 1 : 2) - wag, 0); }
    if (ear && !ear[2]) setEars();
    for (let j = 0; j < sp.h; j++) for (let i = 0; i < sp.w; i++) {
      let v = sp.d[j * sp.w + i]; if (!v) continue; ci = fur; ps = lit(i, j, sp.w, sp.h);
      if (egg) { if (v === 2 && two) { ci = trim; v = 1; } }
      else if (E >= 3 && v < 3 && look.mark && marked(look.mark, i, j, Math.abs(i - cx0), sp, P, cx0)) { if (two) ci = trim; else v = 2; } // inherited markings
      if (look.stage !== 'egg' && look.armour != null && v < 3 && j >= P.arm[0] && j <= P.arm[1] && Math.abs(i + .5 - sp.w / 2) < sp.w * 0.31) {
        const k = look.armour; ci = BY.armour[k]; v = k === 0 ? (j < P.arm[0] + 3 ? 2 : v) : k === 1 ? (Math.abs(i + .5 - sp.w / 2) < 1.5 ? 1 : 2) : k === 2 ? ((i + j) % 2 ? 2 : 3) : k === 3 ? (j === P.arm[0] || j === P.arm[1] || i === sp.w / 2 ? 3 : 1) : ((i >> 1) % 2 ? 3 : 2);
      }
      if (o.white) v = v === 1 ? 3 : 1;
      if (j < sp.h - 3 || !sq) S(left + i, top + j + (j < sp.h - 3 ? sq : 0), v); else S(left + i, top + j, v);
    }
    if (E >= 4 && look.fur === 19 && !o.white && !egg) inked('shine', () => { for (let i = 0; i < 6; i++) if (Math.floor(T * 2 + i * 1.7) % 3) { const a = 2 + (i * 5) % (sp.w - 4), b = P.my + 2 + (i * 7) % Math.max(1, sp.h - P.my - 4); if (sp.d[b * sp.w + a] === 1) S(left + a, top + b, 1); } });
    if (ear && ear[2]) setEars();
    ci = 0; ps = 0;
    if (egg) { ci = old; return; }
    const ey = top + P.ey + sq, ink = o.white ? 1 : 3, e = o.eye || 'open', kind = look.eyes || 0, es = kind === 2 ? 1 : P.es, face = o.mouth === 'none' ? 0 : look.face || 0;
    const pex = P.ex + (kind === 4 && !small ? 1 : kind === 5 && P.ex > 2 ? -1 : 0);
    if (face === 1) { ci = two ? trim : fur; for (let b = -1; b <= 3; b++) for (let a = -4; a < 4; a++) if (((a + .5) / 4) ** 2 + ((b - 1) / 2.4) ** 2 < 1) S(x + a, top + P.my + sq + b, o.white ? 3 : two ? 1 : 2); ci = 0; }
    for (const d of [-1, 1]) {
      const ex = d < 0 ? x - pex - (es - 1) : x + pex - 1 - (es - 1) + (es - 1);
      const X = d < 0 ? x - pex - es + 1 : x + pex - 1;
      if (e === 'open') {
        const tall = kind === 1 ? 3 : 2, y0 = ey - (es > 1 && kind !== 1 ? 0 : 1), iris = E >= 2 && !o.white && look.iris ? ['', 'blue', 'green', 'red', 'purple', 'gold'][look.iris] : '';
        srect(X, y0, es, tall, ink); if (iris) inked(iris, () => srect(X, y0 + tall - 1, es, 1, 2)); if (E >= 3 && es > 1 && !o.white) inked('shine', () => S(X, y0, 1));
        if (kind === 3) { ci = fur; srect(X, y0, es, 1, o.white ? 3 : 2); ci = 0; srect(X - 1, y0 - 1, es + 2, 1, ink); }
      }
      else if (e === 'closed') srect(X - (d < 0 ? 0 : 0), ey + 1, Math.max(2, es), 1, ink);
      else if (e === 'happy') { S(X, ey, ink); S(X + 1, ey, ink); S(X - 1, ey + 1, ink); S(X + 2, ey + 1, ink); }
      else if (e === 'x') { S(X, ey - 1, ink); S(X + 2, ey - 1, ink); S(X + 1, ey, ink); S(X, ey + 1, ink); S(X + 2, ey + 1, ink); }
      else if (e === 'mad') { srect(X, ey, es, 2, ink); S(d < 0 ? X - 1 : X + es, ey - 2, ink); S(d < 0 ? X : X + es - 1, ey - 1, ink); }
    }
    if (look.mask && !o.white) { srect(x - pex - es - 1, ey - 2, (pex + es) * 2 + 2, 5, 3); for (const d of [-1, 1]) if (e !== 'closed') srect(d < 0 ? x - pex - es + 1 : x + pex - 1, e === 'x' ? ey : ey - 1, 2, e === 'x' ? 1 : 2, 1); }
    if (look.sex === 'f' && (e === 'open' || e === 'closed')) for (const d of [-1, 1]) S(d < 0 ? x - pex - es : x + pex - 1 + es, ey - 1 + (e === 'closed' ? 1 : 0), ink); // lashes
    if (E >= 2 && !o.white && e !== 'none') inked('blush', () => { S(x - pex - es, ey + 2, 1); S(x + pex + es - 1, ey + 2, 1); });
    if (look.old && e !== 'none') inked('white', () => { srect(x - pex - es, ey - 2, es + 1, 1, 2); srect(x + pex - 1, ey - 2, es + 1, 1, 2); if (look.sex === 'm') { srect(x - 3, top + P.my + sq + 2, 6, 2, 2); srect(x - 2, top + P.my + sq + 4, 4, 1, 2); } });
    const says = talk.get(look.pid), my = top + P.my + sq, m = says && T > says[0] && T < says[1] && o.mouth !== 'none' && Math.floor(T * 11) % 2 ? 'open' : o.mouth || 'smile';
    if (m === 'none') { } else if (m === 'smile') { S(x - 2, my, ink); S(x + 1, my, ink); S(x - 1, my + 1, ink); S(x, my + 1, ink); }
    else if (m === 'open') srect(x - 1, my, 2, 2, ink); else if (m === 'sad') { S(x - 2, my + 1, ink); S(x + 1, my + 1, ink); S(x - 1, my, ink); S(x, my, ink); } else srect(x - 1, my, 2, 1, ink);
    if (face && !o.white) {
      if (face === 2) inked('gold', () => { const open1 = m === 'open' ? 1 : 0; srect(x - 2, my - 1, 4, 1, 3); srect(x - 2, my, 4, 1, 1); srect(x - 1, my + 1 + open1, 2, 1, 2); S(x - 3, my, 3); S(x + 2, my, 3); S(x - 2, my + 1, 3); S(x + 1, my + 1, 3); srect(x - 1, my + 2 + open1, 2, 1, 3); });
      else if (face === 3) inked('white', () => { S(x - 2, my + 1, 1); S(x + 1, my + 1, 1); if (!small) { S(x - 2, my + 2, 1); S(x + 1, my + 2, 1); } });
      else if (face === 4) for (const d of [-1, 1]) for (const [a, b] of [[0, 0], [1, 0], [2, -1], [0, 2], [1, 2], [2, 3]]) S(d < 0 ? x - pex - 2 - a : x + pex + 1 + a, my + b - 1, 3);
      else if (face === 5) { ci = fur; for (const d of [-1, 1]) for (const [a, b] of [[0, 0], [2, 0], [1, 1]]) S(d < 0 ? x - pex - 1 - a : x + pex + a, my - 1 + b, 3); ci = 0; }
      else if (face === 6) inked('pink', () => { srect(x - 1, my - 2, 2, 1, 3); S(x - 1, my - 1, 2); S(x, my - 1, 2); });
      else if (face === 7) inked('white', () => srect(x - 1, my + (m === 'open' ? 0 : 2), 2, small ? 1 : 2, 1));
    }
    if (look.top && look.hat == null) { const q = Art.top[look.top]; part(q, x - (q.w >> 1), top + P.head + sq - q.h + (look.top === 6 ? 3 : 1), 0, look.top === 5 ? INK.green : trim); ci = 0; ps = 0; }
    if (look.hat != null) { const h = Art.hat[look.hat]; spr(h, x - Math.floor(h.w / 2), top + P.head + sq - h.h + 1, { white: o.white, c: BY.hat[look.hat] }); }
    if (look.cap && look.hat == null || look.cap && !o.white) { const y = top + P.head + sq; inked(look.cap, () => { srect(x - 6, y - 4, 12, 4, 3); srect(x - 5, y - 3, 10, 3, 2); srect(x - 4, y - 5, 8, 1, 3); srect(x - 7, y, 14, 1, 3); }); if (look.badge) inked('gold', () => { srect(x - 1, y - 3, 2, 2, 1); S(x + 3, top + P.my + sq + 5, 1); }); }
    if (look.sex === 'f' && !look.cap) inked('pink', () => { const bx = Math.round(left + sp.w * .2), by = top + P.head + sq - 1; for (const [a, b, t] of [[0, 0, 3], [1, 0, 2], [3, 0, 2], [4, 0, 3], [0, 1, 3], [1, 1, 2], [2, 1, 3], [3, 1, 2], [4, 1, 3], [0, 2, 3], [1, 2, 3], [3, 2, 3], [4, 2, 3]]) S(bx + a - 1, by + b, t); });
    if (look.weapon != null && !o.noWeapon) { const w = Art.weapon[look.weapon]; spr(w, x + P.hand[0] - 2 + (o.swing ? 2 : 0), top + P.hand[1] - w.h + 2 + (o.swing ? 3 : 0), { white: o.white, c: BY.weapon[look.weapon] }); }
    ci = old;
  }

  // ---------- weapon moves
  // Big weapons for attacks, as shapes: a runs along the weapon from the grip, b across it. Each returns [ink, tone] or nothing.
  const W1 = ['wood', 1], W2 = ['wood', 2], M1 = ['metal', 1], M2 = ['metal', 2], G1 = ['gold', 1], G2 = ['gold', 2];
  const BIG = [
    { L: 23, B: 6, f: (a, b) => a > -3 && a < 20 && Math.abs(b) < 1.8 + (a > 14 ? .7 : 0) ? (b < 0 ? W1 : W2) : a > 11 && a < 17 && b < 0 && b > -5.5 + Math.abs(a - 14) ? ['green', 1] : 0 },
    { L: 29, B: 8, f: (a, b) => { const q = Math.abs(b); return a > -4 && a < 17 && q < 1.4 ? W1 : a >= 16 && a < 19.5 && q < 6.6 ? M2 : a >= 19 && a < 29 - (q > 2 ? 0 : -1) && (q < 1.4 || (q > 4 && q < 6.6)) ? M1 : 0; } },
    { L: 37, B: 8, f: (a, b) => { const q = Math.abs(b), w = 4.2 * Math.min(1, (37 - a) / 8); return a > -8 && a < -5 && q < 2 ? G1 : a >= -5 && a < 0 && q < 1.4 ? W2 : a >= 0 && a < 3 && q < 7.5 ? (b < 0 ? G1 : G2) : a >= 3 && a < 37 && q < w ? (q < .8 && a < 28 ? M2 : b < 0 ? ['white', 1] : M1) : 0; } },
    { L: 23, B: 13, f: (a, b) => { const q = Math.abs(b); return a > -5 && a < 23 && q < 1.5 ? W1 : q >= 1.5 && q < 11.5 - Math.abs(a - 14) * .25 && Math.abs(a - 14) < 2.6 + q * .5 ? (q > 8.5 ? ['white', 1] : b < 0 ? M1 : M2) : 0; } },
    { L: 31, B: 14, f: (a, b) => { const q = Math.abs(b); return a > -4 && a < 18 && q < 1.7 ? W2 : a >= 17 && a < 31 && q < 13 ? (q > 10 ? M1 : q > 8.8 ? G2 : a > 26 || b < -4 ? W1 : W2) : 0; } },
    { L: 35, B: 5, f: (a, b) => { const q = Math.abs(b); return a > -9 && a < 24 && q < 1.3 ? W1 : a >= 22 && a < 24.5 && q < 3.4 ? ['red', 2] : a >= 24 && a < 35 && q < (35 - a) * .42 ? (b < 0 ? ['white', 1] : M1) : 0; } },
    { L: 22, B: 8, f: (a, b) => { const x = a - 16, d = Math.hypot(x, b), g = Math.atan2(b, x); return a > -4 && a < 12 && Math.abs(b) < 1.4 ? ['purple', 2] : d < 4.4 + 2.2 * Math.cos(g * 5) ? (d < 2.6 ? ['shine', 1] : G1) : 0; } },
    // guns: the barrel runs along a at b = -4, the grip hangs down
    { L: 18, B: 7, f: (a, b) => a > -4 && a < 18 && b > -6.5 && b < -1.5 ? (b < -4.2 ? M1 : a > 13 && b > -3.4 ? 0 : M2) : a > -4 && a < 1.6 && b >= -1.5 && b < 6.5 ? W2 : a >= 1.6 && a < 6.5 && b >= -1.5 && b < 2.4 && (b > 1.2 || a > 5.2) ? M2 : 0 },
    { L: 35, B: 7, f: (a, b) => a > 5 && a < 35 && b > -6 && b < -2.6 ? (b < -4.4 ? M1 : M2) : a > 13 && a < 24 && b >= -2.6 && b < 1 ? (Math.floor(a) % 3 ? W1 : W2) : a > 0 && a <= 7 && b > -6 && b < .4 ? M2 : a > -10 && a <= 0 && b > -5 - a * .1 && b < 1 - a * .45 ? (b < -1 ? W1 : W2) : 0 },
    { L: 33, B: 10, f: (a, b) => a > -1 && a < 17 && b > -7 && b < 0 ? (b < -4.5 ? M1 : a > 3 && a < 13 && b < -2.5 && Math.floor(a) % 3 === 0 ? W2 : M2) : a >= 17 && a < 33 && Math.abs(b + 4) < (a > 29 ? 2.3 : 1.4) ? (b < -4 ? M1 : M2) : a > 7 + b * .25 && a < 12 + b * .25 && b >= 0 && b < 10 ? G2 : a > -1 && a < 3 && b >= 0 && b < 6 ? W2 : a > -10 && a <= -1 && b > -6 && b < -1 - a * .3 ? W1 : 0 }];
  // Draws one with its grip at x, y (or the point `mid` along it), turned to an angle: 0 points at the foe, up is positive.
  function blade(k, x, y, ang, sc, white, mid = 0) {
    const G = BIG[k], C = Math.cos(ang), N = Math.sin(ang), R = Math.ceil(Math.hypot(Math.max(G.L - mid, mid + 9), G.B) * sc) + 2, st = 1 / sc;
    for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) {
      const a = (dx * C - dy * N) / sc + mid, b = (dx * N + dy * C) / sc; if (a < -10 || a > G.L + 2 || b > G.B + 2 || b < -G.B - 2) continue;
      const v = G.f(a, b); if (v) { ci = white ? INK.shine : INK[v[0]]; ps = .12 - b * .02; S(x + dx, y + dy, v[1]); }
      else if (G.f(a - st, b) || G.f(a + st, b) || G.f(a, b - st) || G.f(a, b + st)) { ci = 0; ps = 0; S(x + dx, y + dy, 3); }
    }
    ps = 0; ci = 0;
  }
  const TRAIL = ['white', 'green', 'blue', 'purple', 'gold'];
  function arc(x, y, r0, r1, a0, a1, ink) { // the smear a blade leaves behind, thinning out towards a0
    const w = a1 - a0, R = Math.ceil(r1); if (Math.abs(w) < .05) return;
    inked(ink, () => { for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const d = Math.hypot(dx, dy); if (d < r0 || d > r1) continue; let g = Math.atan2(-dy, dx); while (g < Math.min(a0, a1)) g += 6.2832; const q = (g - a0) / w; if (q < 0 || q > 1) continue; const edge = (d - r0) / (r1 - r0); if (edge < 1 - q) continue; if (q > .7 || (Math.round(x + dx) + Math.round(y + dy)) % 2) S(x + dx, y + dy, q > .8 ? 1 : 2); } });
  }
  const burst = (x, y, r, n, ink) => inked(ink, () => { for (let i = 0; i < n; i++) { const a = i / n * 6.283 + .3; for (let d = r * .5; d < r; d++) S(x + Math.cos(a) * d, y + Math.sin(a) * d, 2); } });
  function bolt(x0, y0, x1, y1, ink, seed) { inked(ink, () => { let px0 = x0, py0 = y0; for (let i = 1; i <= 7; i++) { const j = i === 7 ? 0 : (Math.sin(seed * 13 + i * 7.3 + Math.floor(T * 24)) * 5), nx = x0 + (x1 - x0) * i / 7 + j, ny = y0 + (y1 - y0) * i / 7 + j * .4, n = Math.max(2, Math.hypot(nx - px0, ny - py0)); for (let d = 0; d <= n; d++) { const X = px0 + (nx - px0) * d / n, Y = py0 + (ny - py0) * d / n; S(X - 1, Y, 2); S(X, Y, 1); S(X + 1, Y, 2); } px0 = nx; py0 = ny; } }); }
  const ease = v => v * v * (3 - 2 * v);
  // u runs 0-1 through an attack; the hit lands at .5. Each kind of weapon has its own move, bigger on crits and with rarity.
  function strike(lk, u, hx, hy, fx0, fy0, o) {
    const k = lk.weapon, big = (1 + (lk.wr || 0) * .12) * (o.sup ? 1.5 : o.cr ? 1.25 : 1) * (o.ally ? .72 : 1), ink = o.sup ? 'gold' : TRAIL[lk.wr || 0], hit = u >= .5, p = hit ? (u - .5) * 2 : u * 2, wind = ease(p);
    if (k === 0) { const a = Math.sin(u * 19) * .9 + .3; arc(hx, hy, 9, 22 * big, a - Math.cos(u * 19) * .9, a, ink); blade(k, hx + 5 * Math.sin(u * 3.14), hy, a, .95 * big); if (hit) for (let i = 0; i < 4; i++) burst(fx0 - 6 + i * 5, fy0 - 6 + (i * 7) % 13, 5 * (1 - p) + 1, 5, ink); }
    else if (k === 1) { const far = hit ? (1 - p) : -wind * .35, x = hx + (hit ? 10 : 46) * far, s1 = 1.05 * big; blade(k, x, hy, .05, s1); if (hit) { inked(ink, () => { for (let i = -3; i <= 3; i++) srect(x - 8 + (i * i) % 5, hy + i * 3, 22 * (1 - p), 1, 2); }); burst(fx0 - 4, hy, 10 * (1 - p * .5), 9, ink); } }
    else if (k === 2) { // the great sword: over the shoulder, then all the way down
      const a = hit ? .1 - ease(Math.min(1, p * 1.6)) * 1.0 : 2.5 - (p > .72 ? ease((p - .72) / .28) * 2.4 : 0), s1 = (hit ? 1.1 : .7 + .4 * wind) * big, L = 36 * s1; if (u > .38 && p < .95) arc(hx, hy, L * .45, L, hit ? 2.4 - p * 2.6 : 2.5, a, ink); blade(k, hx, hy, a, s1); if (hit && p < .5) { burst(fx0, fy0, 16 * p + 6, 12, ink); inked('shine', () => { for (let i = -14; i < 14; i++) { S(fx0 + i, fy0 - i, 1); S(fx0 + i + 1, fy0 - i, 2); } }); } }
    else if (k === 3) { // the axe flies out, spins through the foe and comes back
      const q = hit ? 1 - p : ease(p), x = hx + (fx0 - hx) * q, y = hy + (fy0 - hy) * q - Math.sin(q * 3.14) * 12 * (hit ? -.5 : 1), a = -T * 26; for (let i = 3; i > 0; i--) { const g = ((a + i * 2.1) % 6.2832) - 6.2832; arc(x, y, 9 * big, 15 * big, g + 1.3, g, ink); } blade(k, x, y, a, 1 * big, false, 12); if (hit && p < .5) burst(fx0, fy0, 14 - p * 12, 10, ink); }
    else if (k === 4) { // leaps up with a mallet the size of a house
      const s1 = (.75 + .4 * (hit ? 1 : wind)) * big, a = hit ? -.15 : 1.3 + wind * .9 - (p > .8 ? (p - .8) * 11 : 0); blade(k, hx, hy, a, s1); if (hit) { const w = p * 34; inked(ink, () => { for (const d of [-1, 1]) for (let j = 0; j < 9 * (1 - p); j++) { S(fx0 + d * w, FLOOR - j, 2); S(fx0 + d * (w - 2), FLOOR - j * .6, 2); } }); inked('stone', () => { for (let i = 0; i < 9; i++) srect(fx0 - 18 + i * 4.5, FLOOR - Math.sin(p * 3.14) * (6 + (i * 5) % 11), 2, 2, 2); }); burst(fx0, fy0, 12 * (1 - p), 8, ink); } }
    else if (k === 5) { // hurls the spear up; a volley comes down
      if (!hit) { const y = hy - ease(p) * (60 + OY); blade(k, hx + p * 8, y, 1.35, .95 * big); inked(ink, () => { for (let i = 0; i < 6; i++) S(hx + p * 8, y + 4 + i * 2, 2); }); if (p > .55) for (let i = 0; i < 4; i++) blade(k, fx0 - 14 + i * 8, fy0 - 14 - (1 - p) * (110 + i * 14), -1.57, .75 * big); }
      else { for (let i = 0; i < 4; i++) blade(k, fx0 - 14 + i * 8, fy0 - 14 + (i % 2) * 4, -1.57, .75 * big, p > .6); burst(fx0, fy0 + 6, 14 * p + 3, 10, ink); } }
    else if (k === 6) { // charges a star, then lets go
      const wa = .9 - (hit ? .7 : 0), wx = hx + Math.cos(wa) * 17 * big, wy = hy - Math.sin(wa) * 17 * big; blade(k, hx, hy, wa, big); const n = (hit ? 1 - p : wind) * 6 * big; inked(ink === 'white' ? 'purple' : ink, () => { for (let y = -n; y <= n; y++) for (let x = -n; x <= n; x++) if (x * x + y * y <= n * n) S(wx + x, wy + y, x * x + y * y < n * n * .4 ? 1 : 2); });
      if (!hit) inked('shine', () => { for (let i = 0; i < 9; i++) { const a = i * .7 + T * 5, d = (1 - p) * 18 + 3; S(wx + Math.cos(a) * d, wy + Math.sin(a) * d, 2); } });
      else { const h = 6 * (1 - p) * big; for (let x = wx; x < 64; x++) { const y = wy + (fy0 - wy) * Math.min(1, (x - wx) / Math.max(1, fx0 - wx)) + Math.sin(x * .5 - T * 40) * 1.5; inked(ink === 'white' ? 'purple' : ink, () => { for (let j = -h; j <= h; j++) S(x, y + j, Math.abs(j) < h * .45 ? 1 : 2); }); } bolt(wx, wy, fx0, fy0, 'gold', 1); bolt(wx, wy, fx0 + 5, fy0 + 7, 'ice', 2); } }
    else gun(k, u, hx, hy, fx0, fy0, big, ink);
  }
  // Pistol, shotgun, machine gun: aim, fire so the bullets land at .5, then recoil. Spent shells hop away behind.
  function gun(k, u, hx, hy, fx0, fy0, big, ink) {
    const G = BIG[k], s1 = [.72, .58, .6][k - 7] * big, many = k === 9, t0 = many ? .16 : .4, on = u >= t0, q = on ? (u - t0) / (1 - t0) : 0, round = Math.floor(q * 9), beat = many ? q * 9 % 1 : q, kick = on ? (many ? (q < .85 ? 1 - beat : 0) * .5 : Math.max(0, 1 - q * 1.5)) : 0;
    const up = on ? 0 : (1 - ease(u / t0)) * -.9, aim = Math.atan2(hy - 4 * s1 - fy0, Math.max(8, fx0 - hx)) * .6, a = up + aim + kick * [.55, .75, .12][k - 7], x = hx - kick * [3, 7, 3][k - 7], y = hy, C = Math.cos(a), N = Math.sin(a), mx = x + G.L * s1 * C - 4 * s1 * N, my = y - G.L * s1 * N - 4 * s1 * C;
    blade(k, x, y, a, s1);
    if (!on) { if (u > .2) { const n = Math.floor(T * 20) % 2; inked('red', () => { S(fx0 - 4, fy0, 2); S(fx0 + 4, fy0, 2); S(fx0, fy0 - 4, 2); S(fx0, fy0 + 4, 2); if (n) S(fx0, fy0, 1); }); } return; }
    const fire = many ? q < .85 && beat < .55 : q < .2, n = [6, 11, 5][k - 7] * big;
    if (fire) { inked('gold', () => { for (let i = -2; i <= 2; i++) { const w = a + i * .5, l = n * (i ? .6 : 1.2); for (let d = 0; d < l; d++) S(mx + Math.cos(w) * d, my - Math.sin(w) * d, d < l * .5 ? 1 : 2); } }); inked('shine', () => srect(mx - 1, my - 1, 3, 3, 1)); }
    const shot = (tx, ty, v, len) => { if (v < 0 || v > 1) return; for (let i = 0; i < len; i++) { const w = Math.max(0, v - i * .035); inked(i < 2 ? 'shine' : ink === 'white' ? 'gold' : ink, () => S(mx + (tx - mx) * w, my + (ty - my) * w, i < 2 ? 1 : 2)); } };
    if (k === 7) { shot(fx0, fy0, q / .17, 9); if (q > .16) burst(fx0, fy0, 13 * (1 - q) + 2, 9, ink); }
    else if (k === 8) { for (let i = -3; i <= 3; i++) { const ty = fy0 + i * 4; shot(fx0 + Math.abs(i), ty, q / .17, 5); if (q > .16 && q < .8) burst(fx0 + (i * 5) % 7, ty, 7 * (1 - q) + 1, 6, i % 2 ? 'orange' : ink); } }
    else if (q < .95) { for (let i = 0; i < 3; i++) shot(fx0, fy0 + ((round + i) * 5) % 13 - 6, (beat + i) / 3, 6); if (u >= .4) burst(fx0 - 3 + (round * 3) % 7, fy0 + (round * 5) % 13 - 6, 4 + beat * 4, 6, round % 2 ? 'orange' : ink); }
    const shells = many ? Math.min(6, round + 1) : 1; inked(k === 8 ? 'red' : 'gold', () => { for (let i = 0; i < shells; i++) { const v = many ? q * 9 - (round - i) : q * 4 - (k === 8 ? 1.6 : 0); if (v < 0 || v > 3) continue; const X = x + 5 - v * 7 - i % 2 * 2, Y = y - 8 * s1 - v * 9 + v * v * 6; S(X, Y, 1); S(X + 1, Y, 2); } });
    inked('stone', () => { for (let i = 0; i < 4; i++) if (q > .15 && q < .9) S(mx + Math.sin(i * 2 + q * 5) * 3, my - q * 14 - i * 2, i % 2 ? 1 : 2); });
  }

  // ---------- ui state
  // Four buttons along the bottom and a small menu in the top corner. The five bars open their own kind of care.
  const ALL = ['care', 'family', 'quest', 'shop', 'more'], BW = W / 4, CW = W / 5, colX = i => Math.round((i % 5) * CW);
  const He = p => p.sex === 'm' ? 'He' : 'She', his = p => p.sex === 'm' ? 'his' : 'her', him = p => p.sex === 'm' ? 'him' : 'her';
  let who = 0, askSex = false; const person = () => Sim.folks(s).find(p => p.pid === who) || s;
  let xpT = 0, sel = -1, scr = 'main', menu = null, stack = [], game = null, act = null, msg = '', msgT = 0;
  let fx = [], shake = 0, flashP = [0, 0, 0, 0], flashE = 0, lungeP = [0, 0, 0, 0], hitInfo = [{}, {}, {}, {}], zapT = 0, stunT = 0, lungeE = 0, hop = 0, lootShow = null, winding = 0, superT = 0, sweetT = 0;
  let replay = null, holdUntil = 0, reelQ = [], reelN = 0, reelAfter = null;
  const TALE = { grow: 'Growing up', pal: 'A new friend', row: 'A falling out', peace: 'Friends again', pass: 'A sad goodbye', visit: 'Friends came round', crush: 'In love', mate: 'Moving in', leave: 'Leaving home', egg: 'A new egg', hurt: 'A close call', sick: 'Feeling ill', born: 'A baby!', item: 'A great find', boss: 'Boss fight', rob: 'Robbers!', door: 'At the door', law: 'The police' };
  // Plays moments one after another; a tap skips to the next, and a tap on the top strip stops.
  function playReel(list, after) { reelQ = list.slice(); reelN = list.length; reelAfter = after || null; game = act = null; nextReel(); }
  function nextReel() {
    fx = []; lootShow = null; msgT = 0; stopTalk(); const r = reelQ.shift(); if (!r) { replay = null; const a = reelAfter; reelAfter = null; reelN = 0; home(); if (a) a(); return; }
    menu = null; stack = []; scr = 'main'; replay = r.f ? { f: JSON.parse(JSON.stringify(r.f)), look: r.look, acc: 0, end: 0, r, v: clamp((r.len || 10) / 9, 1, 5) } : { vig: r, a: 0, d: 4.5, r }; if (r.f) { replay.f.cheers = (r.cheers || []).slice(); snd.boss(); } else ({ pass: snd.down, row: snd.no, sick: snd.call, hurt: snd.down, law: snd.wind, door: snd.door, born: snd.crack, item: snd.loot, grow: snd.level }[r.k] || snd.win)();
  }
  const stopTalk = () => talk.clear(), endReplay = () => { if (reelN) nextReel(); else { replay = null; fx = []; } }, killReel = () => { reelQ = []; reelN = 0; reelAfter = null; replay = null; };
  const LUNGE = .38;
  const say = (m, d = 3.5) => { msg = m; msgT = d; document.getElementById('live').textContent = m; };
  const busy = () => !!(game || act || T < holdUntil || menu && menu.fn === M.door);
  const float = (x, y, t, big) => fx.push({ x, y, t, big, a: 0 });

  function onEv(e, rep) {
    if (rep && !replay) return; if (!rep && (replay || scr !== 'main') && ['hitE', 'hitP', 'dodge', 'wind', 'stun', 'block', 'save'].includes(e.k)) return;
    const E = rep ? replay.f : s.fight;
    if (e.k === 'hitE') { float(84 + Math.random() * 24, SB + 42, fmt(e.d), e.cr || e.sup); if (e.zap) { zapT = .3; flashE = .1; snd.zap(); } else if (!e.burn && !e.thorn) { flashE = .1; lungeP[e.who || 0] = LUNGE; hitInfo[e.who || 0] = e; const bw = (e.who ? E.al[e.who - 1].look : rep ? replay.look : Sim.look(s, s)).weapon; if (bw === 4 || bw === 8 || (bw === 2 && e.cr)) shake = Math.max(shake, .2); e.sup ? (snd.crit(), shake = .4, superT = .8) : e.cr ? snd.crit() : 0; bw == null ? snd.fist() : snd.weapon(bw, e.cr || e.sup); const lk = e.who ? E.al[e.who - 1].look : rep ? replay.look : Sim.look(s, s); if (e.sup && E.cheers.length) speak(lk, 'cheer'); } }
    else if (e.k === 'hitP') { float(8 + Math.random() * 14 + (e.who || 0) * 9, SB + 46, fmt(e.d), e.slam); flashP[e.who || 0] = .1; if (e.ko && e.who) say(`${E.al[e.who - 1].name} is down!`); lungeE = .22; if (e.slam) shake = .4; snd.hurt(); const q = e.who ? E.al[e.who - 1] : E.p, m = q.max * .3; if (e.slam || (q.hp < m && q.hp + e.d >= m)) speak(e.who ? q.look : rep ? replay.look : Sim.look(s, s), 'yelp'); }
    else if (e.k === 'stun') { stunT = .9; snd.dizzy(); } else if (e.k === 'block') { float(12, SB + 40, 'BLOCK'); snd.block(); } else if (e.k === 'save') { float(8, SB + 34, 'SAVED!', 1); snd.level(); }
    else if (e.k === 'dodge') { float(12, SB + 46, 'MISS', e.slam); lungeE = .22; snd.dodge(); }
    else if (e.k === 'wind') { winding = 1.5; snd.wind(); say('Big attack! Tap to help dodge!', 1.6); }
    if (rep) return;
    if (e.k === 'meet') { if (!replay) fx = []; lootShow = null; if (e.boss) { snd.boss(); say(`${E.e.n}! Tap to cheer!`, 4); } else if (E.e.rob) say('Robbers in the house! Tap to cheer!', 5); else if (E.e.riv) say(`${s.name} fights ${E.e.n}!`); else if (E.e.mim) say('A mimic! Tap to cheer!'); else say(`${s.name} meets ${/^[AEIOU]/.test(E.e.n) ? 'an' : 'a'} ${E.e.n}`); }
    else if (e.k === 'end') { winding = 0; if (e.r === 'win') { snd.win(); if (e.boss) everyoneSays('cheer', 1); if (e.boss) { say('BOSS BEATEN!', 6); } } else if (e.r === 'flee') { sayAs(s, 'yelp'); say(`${s.name} ran for it`); } else { snd.down(); sayAs(s, 'sad', { at: .5 }); say('Badly beaten!', 6); } save(); }
    else if (e.k === 'loot') { lootShow = { it: e.it, a: 3 }; snd.loot(); if (e.it.r >= 3) sayAs(s, 'cheer', { at: .3 }); say(`Found ${e.it.n}!`); }
    else if (e.k === 'food') { snd.loot(); say(`Found ${e.f === 'potion' ? 'medicine' : Sim.FOOD[e.f].n.toLowerCase()}!`); }
    else if (e.k === 'level') { const p = e.p || s; if (e.evo) { snd.evolve(); sayAs(p, 'cheer', { at: 1.6 }); act = { k: 'evolve', a: 0, d: 3, pid: p.pid }; const w = wander.get(p.pid); if (w) { look2 = Math.floor(w.x / 64); lookT = 3.5; } say(p.lvl === Sim.GROWN ? `${p.name} is all grown up!` : `${p.name} evolved!`, 5); } else if (p === s) { snd.level(); if (s.lvl % 5 === 0) sayAs(s, 'cheer', { at: .4 }); say(`Level up! Now ${s.lvl}`); } }
    else if (e.k === 'spark') { game = null; chatT = 1.6; turn = 0; e.how === 'hate' ? snd.wind() : snd.open(); say(e.how === 'hate' ? `Uh oh. It's ${e.p.name}!` : `${s.name} bumps into someone...`, 6); }
    else if (e.k === 'do') { if (!replay) fx = []; say(`${DOING[e.d]}`, 4); }
    else if (e.k === 'did') { snd.loot(); say(e.t, 4.5); }
    else if (e.k === 'mimic') { snd.boss(); shake = .3; sayAs(s, 'gasp'); say('It has teeth!'); }
    else if (e.k === 'met') { e.how === 'hate' ? snd.no() : snd.ok(); say(e.t, 5); }
    else if (e.k === 'door') { const c = e.d.k === 'police'; snd.knock(); look2 = 0; lookT = 12; speak(e.d.p.look, c ? 'chat' : 'call', { at: .7 }); say(c ? 'It is the police! Tap to answer' : 'Knock knock! Tap to answer', 7); save(); }
    else if (e.k === 'left') { if (scr === 'main' && !replay) { snd.door(); say(e.t, 5); } save(); }
    else if (e.k === 'rob') { if (!dlg.open) { killReel(); home(); } game = act = null; snd.smash(); shake = .5; sayAs(s, 'gasp', { at: .2 }); save(); }
    else if (e.k === 'robbed') { say(e.won ? 'You beat them! Now, about the bodies...' : `They got away with $${fmt(e.c)}!`, 8); look2 = 0; lookT = 8; save(); }
    else if (e.k === 'visit') { snd.door(); snd.open(); home(); chatIn = 14; for (const p of guests()) wander.set(p.pid, { x: 4, tx: 22 + Math.random() * 30, wait: 2 }); showRoom(0); guests().slice(0, 2).forEach((p, i) => sayAs(p, 'cheer', { at: .4 + i * .7 })); say(e.self ? `${e.who[0]} dropped by to cheer ${him(s)} up!` : `${e.who.length > 1 ? 'The gang is' : e.who[0] + ' is'} here!`, 6); save(); }
    else if (e.k === 'bye') { snd.door(); if (s.mode === 'home') say('That was fun! Bye bye!', 5); save(); }
    else if (e.k === 'lostpal') { snd.down(); say(`Old friend ${e.p.name} died`, 7); save(); }
    else if (e.k === 'crush') { snd.win(); sayAs(s, 'flirt', { at: .5 }); say(e.pal ? `${s.name} loves old friend ${e.p.name}!` : `${s.name} fancies ${e.p.name}!`, 6); save(); }
    else if (e.k === 'dated') { snd.win(); say(e.love >= 100 ? 'True love!' : `Lovely date! Love ${Math.round(e.love)}%`, 6); save(); }
    else if (e.k === 'mate') { snd.level(); start('cheer', 4); everyoneSays('cheer'); say(`${e.p.name} moved in!`, 6); save(); }
    else if (e.k === 'egg') { snd.level(); if (!game && s.mode === 'home') start('cheer', 3); say('A new egg! It hatches in an hour', 6); save(); }
    else if (e.k === 'born') { snd.crack(); sayAs(e.p, 'cry', { at: .5 }); say(`${e.p.name} hatched. It's a ${e.p.sex === 'm' ? 'boy' : 'girl'}!${Sim.after(e.p) < 0 ? '' : ` Takes after ${e.p.kin.n[Sim.after(e.p)]}`}`, 8); save(); }
    else if (e.k === 'old') sayAs(e.p, 'tired'), say(`${e.p.name} is getting old`, 6);
    else if (e.k === 'wake') { if (e.sweet || game && game.k === 'dream') { game = null; snd.level(); if (scr === 'main') start('cheer', 3), sayAs(s, 'cheer', { at: .3 }); say('Fully rested! What a dream!', 5); save(); } }
    else if (e.k === 'pants') say('Changed into spare pants'); else if (e.k === 'robot') { snd.swish(); say('The robot swept up'); }
    else if (e.k === 'pass') { snd.down(); killReel(); game = act = null; fx = []; syncGraves(); home(); open(() => ({ title: 'Goodbye, ' + e.was.name, rows: [...Tx(`${e.was.name} died ${Sim.how(e.was.why)}.`), { l: '', txt: 1 }, ...(e.head ? Tx(`${s.name} now leads the family and keeps the house, the coins and all the gear.`) : Tx('The family will miss them. Their gear has been handed on.')), { l: '', txt: 1 }, ...Tx(s.mode === 'home' && !s.hurt ? 'It is time to say goodbye.' : 'There will be a funeral once everyone is home and up.', { dim: 1 }), { l: '', txt: 1 }, R('Carry on', home)] })); save(); }
    else if (e.k === 'hatch') { snd.crack(); sayAs(s, 'cry', { at: .5 }); say(`${s.name} hatched!`, 5); }
    else if (e.k === 'poo') { const w = wander.get(e.p.pid); if (w && s.mode === 'home') s.poops[s.poops.length - 1] = Math.round(clamp(w.x - 4, 2, Sim.rooms(s) * 64 - 10)); snd.poo(); say(`${e.p.name} made a mess!`); }
    else if (e.k === 'flush') { if (s.mode === 'home') { snd.flush(); say(`${e.p.name} feels much better`); } } else if (e.k === 'sick') { snd.call(); say(`${s.name} feels ill`); }
    else if (e.k === 'well') { snd.heal(); sayAs(s, 'happy', { at: .3 }); say(`${s.name} is all better!`); }
    else if (e.k === 'dead') bury();
  }
  function syncGraves() { for (const g of s.past.slice(s.gv || 0)) meta.graves.unshift(g); s.gv = s.past.length; meta.graves.length = Math.min(meta.graves.length, 30); saveMeta(); }
  function bury() {
    syncGraves(); snd.down(); scr = 'dead'; menu = null; stack = []; game = null; act = null; killReel(); save();
  }

  // ---------- background noise: who talks when, and the sounds of whatever is going on
  const CUES = { chest: [[.25, 'rattle'], [.38, 'rattle'], [.5, 'rattle'], [.62, 'chest', 'gasp']], forage: [[.12, 'rustle'], [.3, 'pop'], [.38, 'munch'], [.5, 'pop'], [.58, 'munch'], [.7, 'pop'], [.85, 'rustle']], fish: [[.08, 'cast'], [.35, 'splosh'], [.72, 'bite'], [.76, 'reel'], [.82, 'splash', 'cheer']], swim: [[.02, 0, 'cheer'], [.12, 'splash'], [.3, 'splosh'], [.45, 'splosh'], [.6, 'splash'], [.75, 'splosh'], [.9, 'splosh']], sights: [[.08, 'bird'], [.3, 'sparkle', 'gasp'], [.5, 'bird'], [.7, 'bird']], bugs: [[.1, 'swish'], [.28, 'swish'], [.46, 'swish'], [.64, 'swish'], [.85, 'found']], picnic: [[.12, 'munch'], [.3, 'munch'], [.58, 'munch'], [.72, 'munch']], explore: [[.5, 'echo'], [.58, 'drip'], [.68, 'drip'], [.8, 'found']] };
  // Calling for you: soon after something starts to be needed, then only now and then. Also when left alone for a few minutes.
  let cueFor = null, cueAt = 0, beatT = 0, lastMode = '', calling = null, callT = 4, asked = '', touched = 0, spoke = null;
  const once = (key, fn) => { if (spoke !== key) { spoke = key; fn(); } };
  function callOut(p, icon) { const w = wander.get(p.pid), near = s.hurt || !w || Math.abs(w.x - cam - 32) < 34, d = sayAs(p, icon === 'nurse' || icon === 'feel' ? 'sad' : 'call', { vol: near ? 1.1 : .5 }); calling = { pid: p.pid, icon, end: T + Math.max(3, d + 2) }; return 1; }
  function ambience(dt) {
    if (scr !== 'main' || replay || !live()) return; const team = Sim.party(s), mode = game ? 'game' : act ? 'act' : s.mode;
    if (s.mode !== lastMode) { if (lastMode && (s.mode === 'home' && lastMode === 'back' || s.mode === 'walk' && lastMode === 'home')) snd.door(); if (s.mode === 'sleep' && lastMode === 'home') sayAs(s, 'yawn'); if (s.mode === 'walk' && lastMode === 'home' && s.wantBoss) everyoneSays('cheer'); lastMode = s.mode; }
    chatT -= dt; beatT -= dt; const beat = (every, fn) => { if (beatT <= 0) { beatT = every; fn(); } };
    if (mode === 'game') { if (game.k === 'bath') beat(.28, () => { if (Math.random() < .5) snd.bubble(); }); return; }
    if (mode === 'act') {
      if (act.k === 'eat') { beat(.42, snd.munch); if (act.a > 1.5) once(act, () => sayAs(s, act.f === 'potion' ? 'sad' : 'yum')); } else if (act.k === 'sweep') beat(.32, snd.swish); else if (act.k === 'change') beat(.5, snd.clothes);
      else if (act.k === 'ball') { beat(.95, snd.boing); once(act, () => sayAs(any(Sim.folks(s)), 'cheer')); } else if (act.k === 'haul') beat(.45, snd.drag); else if (act.k === 'fix') { if (act.f === 'pillow') beat(.62, snd.swish); once(act, () => { const p = act.pal ? (Sim.palOf(s, act.pal) || {}).p : Sim.byId(s, act.pid) || s; sayAs(p, { talk: 'sad', tea: 'yum', pillow: 'angry', candle: 'sad', pep: 'happy', help: 'happy' }[act.f] || 'giggle', { at: .3 }); }); } else if (act.k === 'cuddle') once(act, () => sayAs(s, 'giggle')); return;
    }
    if (mode === 'do') {
      const D = s.doing, u = 1 - s.timer / D.d; if (cueFor !== D) { cueFor = D; cueAt = u; } for (const [at, fx1, mood] of CUES[D.k]) if (at > cueAt && at <= u) { if (fx1) snd[fx1](); if (mood) sayAs(any(team), mood, { at: .1 }); } cueAt = u; return;
    }
    if (mode === 'walk' || mode === 'back') { beat(.33, snd.step); return; }
    if (mode === 'meet' && turn < 2 && chatT <= 0) { // one line each
      const k = s.meetK; chatT = sayAs(turn++ % 2 ? s.meet : s, k === 'hate' ? 'angry' : k === 'friend' ? 'happy' : 'flirt') + .5; return;
    }
    if (mode === 'date') { once('date' + s.dateT, () => { const d = sayAs(s, 'flirt', { at: 1 }); sayAs(s.crush.p, 'giggle', { at: d + 1.6 }); }); return; }
    if (mode === 'sleep') { if (chatT <= 0) { chatT = 25 + Math.random() * 25; sayAs(s, 'snore', { vol: .5 }); } return; }
    if (mode === 'egg') { if (s.timer < 8 && chatT <= 0) { chatT = 1.6; snd.rattle(); } return; }
    if (mode === 'home') {
      callT -= dt; const al = need3(), top1 = ['nurse', 'feed', 'wash', 'bed', 'play', 'feel'].find(k => al.includes(k)) || ''; if (top1 && top1 !== asked) callT = Math.min(callT, 2); asked = top1;
      if (callT > 0) return; const F = Sim.folks(s), kid = F.filter(p => p.lvl < 11 && !p.hurt);
      if (top1) { if (top1 === 'feel') { const q = F.filter(upset).sort((a, b) => b.em[Sim.worst(b)] - a.em[Sim.worst(a)])[0]; callT = 240 + Math.random() * 120; if (q) { callOut(q, 'feel'); say(`${q.name} feels ${Sim.FEEL[Sim.worst(q)][0].toLowerCase()}`, 5); } return; } const p = top1 === 'nurse' ? F.find(q => q.hurt === 1) || s : top1 === 'wash' && s.soiled ? Sim.byId(s, s.soiler) || s : kid.length && Math.random() < .5 ? any(kid) : s; callT = callOut(p, top1) ? 75 + Math.random() * 45 : 5; }
      else if (T - touched > 180) { callT = callOut(kid.length ? any(kid) : any(F), 'care') ? 200 + Math.random() * 100 : 5; }
      else callT = 5;
    }
  }
  // ---------- family moments: about once per visit home, two of them walk up to each other and talk
  let chat = null, chatIn = 20, homeWas = '';
  function plan(a, b, hello) {
    if (guests().some(g => g === a || g === b)) return any([[a, b, ['happy', 'giggle', 'giggle'], 'heart', `${a.name} makes ${b.name} laugh`], [a, b, ['chat', 'giggle', 'happy'], 'heart', `${a.name} and ${b.name} swap stories`]]);
    const kid = a.lvl < b.lvl ? a : b, old = kid === a ? b : a, couple = (a === s && b === s.mate) || (b === s && a === s.mate), raised = Sim.mine(a, b) || Sim.mine(b, a);
    if (hello) return [a, b, ['cheer', 'happy'], 'heart', `${a.name} welcomes ${b.name} home!`];
    if (couple) return [a, b, ['flirt', 'giggle', 'flirt'], 'heart', `${a.name} and ${b.name} are being sweet`];
    if (raised && kid.lvl < 20) return any([[kid, old, ['ask', 'happy', 'giggle'], 'heart', `${kid.name} has a question for ${old.name}`], [old, kid, ['happy', 'giggle', 'happy'], 'heart', `${old.name} tells ${kid.name} a story`]]);
    if (!raised && Math.random() < .3 + ((a.em.angry || 0) + (b.em.angry || 0) + (a.em.jealous || 0) + (b.em.jealous || 0)) / 250) return [a, b, ['angry', 'angry', 'angry'], 'cross', `${a.name} and ${b.name} are squabbling!`];
    return any([[a, b, ['chat', 'giggle', 'giggle'], 'heart', `${a.name} tells ${b.name} a secret`], [a, b, ['happy', 'ask', 'happy'], 'heart', `${a.name} and ${b.name} catch up`]]);
  }
  function talkFamily(dt) {
    if (s.mode !== homeWas) { if (s.mode === 'home' && homeWas === 'back') chatIn = 4 + Math.random() * 22; if (homeWas === 'home') chat = null; homeWas = s.mode; }
    if (s.mode !== 'home' || act || game || replay || scr !== 'main' || s.hurt || s.sick) { if (chat && s.mode === 'home' && scr === 'main') chat = null; return; }
    if (!chat) {
      if ((chatIn -= dt) > 0) return; chatIn = 6; const ok = here().filter(p => !p.hurt && !p.going && wander.has(p.pid)); if (ok.length < 2 || need3().some(k => k !== 'feel') || (calling && T < calling.end)) return;
      const x = p => wander.get(p.pid).x, seen = ok.filter(p => Math.abs(x(p) - cam - 32) < 34), gs = guests(), one = gs.length && ok.includes(gs[0]) && Math.random() < .7 ? any(gs.filter(g => ok.includes(g))) : any(seen.length ? seen : [s]), two = ok.filter(p => p !== one && !(gs.includes(one) && gs.includes(p))).sort((p, q) => Math.abs(x(p) - x(one)) - Math.abs(x(q) - x(one)))[Math.random() < .7 ? 0 : Math.floor(Math.random() * (ok.length - 1))];
      const went = Sim.party(s), stay = ok.filter(p => !went.includes(p)), hello = !s.visit && s.timer > 30 && stay.length && ok.includes(s) && Math.random() < .4, [a, b, lines, sign, t] = hello ? plan(any(stay), s, 1) : plan(one, two), room1 = Math.floor(clamp(x(b), 0, Sim.rooms(s) * 64 - 1) / 64) * 64;
      chat = { a, b, lines, sign, t, at: clamp(x(b), room1 + 21, room1 + 43), i: 0, next: 0, wait: 0, met: false };
      for (const p of Sim.folks(s)) if (p !== a && p !== b && !p.going) { const w = wander.get(p.pid); if (w && Math.abs(w.x - chat.at) < 34) { w.tx = room1 >= 64 && w.x < chat.at || room1 + 64 >= Sim.rooms(s) * 64 ? room1 - 14 - Math.random() * 20 : room1 + 78 + Math.random() * 20; w.wait = 6; } } // give them some space
      if (T - touched > 6) { look2 = room1 / 64; lookT = 12; } return;
    }
    const q = chat, A = wander.get(q.a.pid), B = wander.get(q.b.pid); if (!A || !B || q.a.going || q.b.going || !here().includes(q.a) || !here().includes(q.b) || (q.wait += dt) > 26) { chat = null; chatIn = 45; return; }
    if (!q.met) { if (Math.abs(A.x - A.tx) < 1 && Math.abs(B.x - B.tx) < 1 && q.wait > .2) { q.met = true; say(q.t, 5); } return; }
    if ((q.next -= dt) > 0) return;
    if (q.i < q.lines.length) { const who = q.i % 2 ? q.b : q.a; q.now = who.pid; q.next = (sayAs(who, q.lines[q.i++]) || .8) + .35; }
    else { if (q.sign === 'heart') s.mood = Math.min(100, s.mood + 2); Sim.chatted(s, q.a, q.b, q.sign !== 'heart'); chat = null; chatIn = s.visit ? 30 : 60 + Math.random() * 60; lookT = Math.min(lookT, 1.5); }
  }
  const chatting = p => chat && (chat.a.pid === p.pid || chat.b.pid === p.pid);
  // ---------- menus
  const open = (fn, push = true) => { if (push && scr === 'menu') stack.push([menu.fn, menu.cur, menu.off]); const m = fn(); menu = { cur: 0, off: 0, ...m, fn }; menu.cur = Math.max(0, menu.rows.findIndex(r => r.go)); scr = 'menu'; };
  const refresh = () => { const { cur, off, fn } = menu; Object.assign(menu, fn()); menu.cur = Math.min(cur, menu.rows.length - 1); menu.off = off; };
  const back = () => { snd.close(); if (stack.length) { const [fn, c, o] = stack.pop(); menu = { ...fn(), fn, cur: c, off: o }; menu.cur = Math.min(c, menu.rows.length - 1); } else home(); };
  const home = () => { scr = s.mode === 'dead' ? 'dead' : 'main'; menu = null; stack = []; sel = -1; };
  const R = (l, go, o = {}) => ({ l, go, ...o }), Tx = (str, o = {}) => wrap(str, 118).map(l => ({ l, txt: 1, ...o }));
  const subs = r => r.sub ? wrap(r.sub, r.ic ? 104 : 118) : [];
  const RH = r => r.txt ? 10 : r.sub ? 14 + 10 * subs(r).length : 18;

  // Care needs the pet at home and awake; ask first if it isn't.
  function care(fn, wakeIt = true) {
    if (s.mode === 'egg') return say('Tap the egg to warm it');
    if (Sim.out(s)) return open(() => ({ title: 'Out adventuring', rows: [...Tx(`${s.name} is ${s.mode === 'date' ? 'on a date' : s.mode === 'meet' ? 'meeting someone' : 'in the ' + Sim.zoneName(s.cur)}. ${s.mode === 'date' ? 'The date will be cut short. ' : ''}Call ${him(s)} home?`), R('Call home', () => { Sim.goHome(s); s.mode = 'home'; s.timer = 30; holdUntil = T + 20; home(); fn(); }), R('Leave ' + him(s) + ' to it', home)] }));
    if (s.mode === 'sleep' && wakeIt) return open(() => ({ title: 'Asleep', rows: [...Tx(`${s.name} is asleep. Waking ${him(s)} early makes ${him(s)} grumpy.`), R('Wake up', () => { s.mode = 'home'; s.timer = 30; s.mood = Math.max(0, s.mood - 6); Sim.feel(s, 'angry', 18, 'Woken up too early'); s.lights = true; home(); fn(); }), R('Let ' + him(s) + ' sleep', home)] }));
    fn();
  }
  const taleRow = after => r => R(TALE[r.k] || 'A moment', () => playReel([r], after), { sub: r.m, right: r.f ? 'fight' : '' });
  const start = (k, d, x = {}) => { home(); if (k !== 'sweep') lookT = 0; act = { k, a: 0, d, ...x }; };
  const M = {
    feed: () => ({ title: 'Feed', rows: Object.keys(Sim.FOOD).map(k => { const f = Sim.FOOD[k], q = s.larder[k]; return R(f.n, () => { const r = Sim.feed(s, k); if (r === 'full') { snd.no(); home(); say(`${s.name} is full`); } else if (r) { snd.no(); say('Not enough coins'); menu.err = 'Not enough coins'; } else { snd.ok(); start('eat', 2.4, { f: k }); save(); } }, { sub: f.d, right: !f.cost ? 'free' : q ? 'x' + q : '$' + f.cost, ic: Art.food[k], ink: BY.food[k], dim: f.cost && !q && s.coins < f.cost }); }) }),
    // Everything a pet needs in one list. Urgent jobs come first, and jobs that don't need doing aren't listed.
    care: () => {
      const F = Sim.folks(s), al = need3(), hurt = F.some(p => p.hurt || p.hp < Sim.stats(p, null, s).max * .95) || s.sick, to = (l, k, sub, wakes = true) => R(l, () => care(() => open(M[k]), wakes), { sub, alert: al.includes(k) }), pct = v => Math.round(v) + '%';
      const heal = to('Heal', 'nurse', s.sick ? 'Someone is ill' : F.some(p => p.hurt === 1) ? 'Someone is badly hurt!' : 'Bandage or medicine', false);
      return { title: 'Care', rows: [...(hurt && al.includes('nurse') ? [heal] : []), to('Feed', 'feed', 'Fed ' + pct(s.fed)), to('Clean', 'wash', `Clean ${pct(s.clean)}, toilet ${pct(s.loo)}`), to('Play', 'play', 'Fun ' + pct(s.mood)), to('Feelings', 'feel', 'Happy ' + pct(Sim.joyAll(s)), false), to('Bed', 'bed', s.mode === 'sleep' ? 'Asleep' : 'Rested ' + pct(s.rest), false), ...(hurt && !al.includes('nurse') ? [heal] : [])] }; },
    // Whoever is at the door. The visit waits while this is open.
    door: () => {
      const d = s.door; if (!d) return { title: 'The door', rows: Tx('Nobody there.') }; const n = d.p.name, act1 = (l, a, sub, right) => R(l, () => { const t = Sim.answer(s, a, onEv); if (t === 'poor' || t === 'The larder is empty') { snd.no(); menu.err = t === 'poor' ? 'Not enough coins' : t; return; } a === 'no' ? snd.tick() : snd.coin(); if (s.door) { refresh(); menu.err = t; return; } home(); say(t, 6); if (d.k === 'mail') open(() => M.letter(d.l)); save(); }, { sub, right });
      if (d.k === 'police') { const q = d.qs[d.i]; return { title: `Question ${d.i + 1} of 3`, rows: [...(d.i ? Tx(d.last ? 'Hmm. That adds up.' : 'Is that so? Interesting...', { dim: 1 }) : Tx(`Officer ${n} is asking about the robbery. Help ${s.name} out: the truth works best.`, { dim: 1 })), { l: '', txt: 1 }, ...Tx(q.q), { l: '', txt: 1 }, ...q.a.map((t, i) => R(t, () => { const v = Sim.reply(s, i); if (!v) { s.door.last ? snd.ok() : snd.no(); refresh(); return; } v.clear ? snd.win() : snd.down(); home(); start(v.clear ? 'cheer' : 'fix', 3, { f: 'pep', pid: s.pid }); say(v.t, 7); save(); }))] }; }
      if (d.k === 'seller') { const w = { gear: ['"Finest quality! Barely used!"', d.it && d.it.n], box: ['"Nobody knows what is inside!"', 'Mystery box'], snacks: ['"Everything fresh this week!"', 'Food hamper'], book: ['"Knowledge is power!"', 'Encyclopedia'] }[d.o]; return { title: `${n} is selling`, rows: [...Tx(w[0], { dim: 1 }), { l: '', txt: 1 }, act1(w[1], 'buy', { gear: d.it ? brief(d.it) : '', box: 'Treasure or rubbish', snacks: 'Five lots of food', book: 'Everyone gets experience' }[d.o], '$' + fmt(d.c)), ...(d.tried ? [] : [act1('Haggle', 'haggle', 'Might get cheaper, might storm off')]), act1('No thanks', 'no')] }; }
      if (d.k === 'courier') return { title: 'A parcel', rows: [...Tx(`"Parcel for ${d.to}!"`), { l: '', txt: 1 }, ...(d.wrong ? [act1('Send it on', 'send', 'It is not yours'), act1('Keep it', 'keep', 'Nobody would know...')] : [act1('Sign for it', 'ok', 'What could it be?')])] };
      if (d.k === 'mail') return { title: 'The post', rows: [...Tx(`${n} has a letter from ${d.l.from}.`), act1('Read it', 'ok')] };
      if (d.k === 'neighbour') return { title: `${n} next door`, rows: [...Tx('"So sorry to bother you. My larder is empty. Could you spare a bite?"'), { l: '', txt: 1 }, act1('Share some food', 'give', `You have ${Object.values(s.larder).reduce((a, b) => a + b, 0)} meals`), act1('Sorry, no', 'no')] };
      return { title: 'A good cause', rows: [...Tx(`"Coins for ${['homeless snails', 'retired monsters', 'a new village pond'][n.length % 3]}?"`), { l: '', txt: 1 }, act1('Give', 'give', 'Everyone will feel proud', '$' + fmt(d.c)), act1('Not today', 'no')] };
    },
    letter: l => ({ title: l.from, rows: [...Tx(`"${l.m}"`), { l: '', txt: 1 }, ...(s.post.includes(l) ? l.k === 'bill' ? [['Pay it', 1, '$' + fmt(l.c)], ['Ignore it', 0, '']] : [['Lovely!', 0, '']] : []).map(([n, p, right]) => R(n, () => { const t = Sim.readLetter(s, l, p); if (t === 'poor') { snd.no(); menu.err = 'Not enough coins'; return; } p || !l.c || l.k === 'bill' ? snd.ok() : snd.coin(); home(); say(t, 5); save(); }, { right }))] }),
    post: () => ({ title: 'Post', rows: s.post.length ? s.post.map(l => R(l.from, () => open(() => M.letter(l)), { sub: l.k === 'bill' ? 'A bill' : 'A letter' })) : Tx('No letters waiting.') }),
    bodies: () => ({ title: 'Clear up', rows: s.bodies.length ? [...Tx(`${s.bodies.length} robber${s.bodies.length > 1 ? 's' : ''} on the floor. The police may come asking.`), { l: '', txt: 1 }, ...Object.keys(Sim.HIDE).map(k => R(Sim.HIDE[k][0], () => { const l = s.bodies.map(b => b.l); Sim.clearUp(s, k); snd.ok(); start('haul', 4.5, { l, how: k, cop: { ...l[0], mask: 0, cap: 'blue', badge: 1, armour: 1, fur: 4 } }); say({ bury: 'Heave! Out to the garden', bins: 'Nobody saw that. Right?', phone: 'Thank you, officer!' }[k], 5); save(); }, { sub: Sim.HIDE[k][1] }))] : Tx('All clear.') }),
    reel: () => ({ title: 'Moments', rows: s.reel.length ? [R('Watch them all', () => playReel(s.reel, () => open(M.reel))), ...s.reel.slice().reverse().map(taleRow(() => open(M.reel)))] : Tx('Nothing noteworthy yet.') }),
    // Overall happiness, what is behind it, and who needs a kind word.
    feel: () => { const F = Sim.folks(s), j = Sim.joyAll(s), low = [['fed', 'Hungry'], ['clean', 'Grubby'], ['mood', 'Bored'], ['rest', 'Tired']].filter(([k]) => s[k] < 40).map(q => q[1]), no = Sim.canHost(s);
      return { title: `Happiness ${Math.round(j)}%`, rows: [{ bar: j / 100, ink: 'sPink', txt: 1, l: '' }, { l: '', txt: 1 }, ...Tx((j >= 75 ? 'Learning fast!' : j >= 45 ? 'Doing all right.' : 'Learning slowly.') + (low.length ? ' ' + low.join(', ') + '.' : ''), { dim: 1 }),
        ...F.map(p => { const w = Sim.worst(p), b = Sim.best(p), show = w && p.em[w] >= 12 ? w : b; return R(p.name, () => open(() => M.heart(p.pid)), { sub: show ? Sim.FEEL[show][0] : 'Content', right: Math.round(Sim.joy(s, p)) + '%', alert: upset(p) }); }),
        s.friends.length ? R('Invite friends', () => open(M.invite), { sub: no || 'Cures loneliness' }) : { l: 'No friends yet', txt: 1, pad: 1, dim: 1 }] }; },
    heart: pid => { const p = Sim.byId(s, pid); if (!p || p.egg) return { title: 'Gone', rows: Tx('No longer here.') }; const E = [...Sim.BAD, ...Sim.GOOD].filter(k => p.em[k] >= 3).sort((a, b) => p.em[b] - p.em[a]), tr = Sim.TRAITS[p.trait];
      const need = Sim.fixes(p), go = k => { const f = Sim.FIX[k], w = Sim.coolFor(s, p, k); return R(f[0], () => care(() => { if (!Sim.fix(s, p, k)) { open(() => M.heart(pid)); snd.no(); menu.err = `Again in ${w} min`; return; } snd.ok(); start('fix', k === 'candle' ? 4.5 : 3.5, { f: k, pid }); say({ talk: `${p.name} feels heard`, tea: 'Ahh. Much better', pillow: 'Take that!', candle: 'Never forgotten', special: `Just you and ${p.name}`, pep: `${p.name} stands taller`, hug: 'Squeeze!' }[k], 4); save(); }), { sub: w ? `Again in ${w} min` : f[1], dim: w > 0 }); };
      return { title: `${p.name}: ${Math.round(Sim.joy(s, p))}%`, rows: [...Tx(`${tr[0]}. ${tr[1]}.`, { dim: 1 }), { l: '', txt: 1 }, ...(E.length ? E.flatMap(k => [{ l: Sim.FEEL[k][0], right: Math.round(p.em[k]) + '%', txt: 1 }, ...(p.why2[k] ? Tx(p.why2[k], { dim: 1 }) : [])]) : Tx('Nothing on ' + his(p) + ' mind.')), { l: 'What would help', txt: 1, head: 1 }, ...need.filter(k => k !== 'talk').map(go), ...((p.em.lonely || 0) >= 12 && s.friends.length ? [R('Invite friends', () => open(M.invite), { sub: Sim.canHost(s) || 'The best cure for loneliness' })] : []), go('talk')] }; },
    invite: () => ({ title: `Invite  $${fmt(s.coins)}`, rows: [...Tx(Sim.canHost(s) || `Who's coming: ${Sim.pals(s).sort((a, b) => b.bond - a.bond).slice(0, 3).map(f => f.p.name).join(', ')}`, { dim: 1 }), ...Object.keys(Sim.PARTY).map(k => { const q = Sim.PARTY[k]; return R(q[0], () => { const e = Sim.invite(s, k, onEv); if (e) { snd.no(); menu.err = e; } }, { sub: q[2], right: q[1] ? '$' + q[1] : 'free', dim: s.coins < q[1] || !!Sim.canHost(s) }); })] }),
    friends: () => ({ title: s.gang || 'Friends', rows: s.friends.length ? [...s.friends.slice().sort((a, b) => b.bond - a.bond).map(f => R(f.p.name, () => open(() => M.friend(f.p.pid)), { sub: Sim.closeness(f), right: Math.round(f.bond) + '%', alert: !!f.sore })), R('Invite friends', () => open(M.invite), { sub: Sim.canHost(s) || 'Have them round' }),
      R('Ask a favour', () => open(M.favour), { sub: s.t < s.helpT ? `In ${Math.ceil((s.helpT - s.t) / 60000)} min` : 'Good friends help out' }), ...Tx('Friends join in out there too. Friendship fades if you never see each other.', { dim: 1 })] : Tx(`${s.name} has no friends yet. ${s.lvl < 3 ? 'That starts at level 3, out exploring.' : 'Send ' + him(s) + ' out to meet some!'}`) }),
    friend: pid => { const f = Sim.palOf(s, pid); if (!f) return { title: 'Gone', rows: Tx('Not in the group any more.') }; const p = f.p, tr = Sim.TRAITS[p.trait], love = Sim.canMeet(s) && p.sex !== s.sex && f.bond >= 60;
      return { title: p.name + (p.sex === 'm' ? ' (boy)' : ' (girl)'), rows: [...Tx(`${Sim.closeness(f)}. Level ${p.lvl}. ${tr[0]}.`), { bar: f.bond / 100, ink: 'sPink', txt: 1, l: '' }, { l: '', txt: 1 }, ...(love ? Tx('Could this be more than friendship? Perhaps, one day.', { dim: 1 }) : []),
        ...(f.sore ? [R('Say sorry', () => { Sim.makeUp(s, f); snd.win(); refresh(); menu.err = 'Friends again!'; save(); }, { sub: 'Put things right', alert: true })] : []), R('Say something', () => { if (!sayAs(p, f.sore ? 'angry' : any(['happy', 'giggle', 'chat']))) menu.err = meta.sound && meta.voice !== false ? 'Still talking' : 'Sound is off'; }, { sub: Voice.profile(Sim.look(p, s)).about })] }; },
    favour: () => { const f = Sim.pals(s).sort((a, b) => b.bond - a.bond)[0]; return { title: 'Ask a favour', rows: f ? [...Tx(`${f.p.name} is your closest friend.`, { dim: 1 }), ...Object.keys(Sim.FAVOUR).map(k => R(Sim.FAVOUR[k][0], () => care(() => { const e = Sim.favour(s, f, k); if (e) { open(M.favour); snd.no(); menu.err = e; return; } snd.level(); start('fix', 3.5, { f: 'help', pid: s.pid, pal: f.p.pid }); say(`Thank you, ${f.p.name}!`, 5); save(); }, false), { sub: Sim.FAVOUR[k][1] }))] : Tx('Nobody to ask just now.') }; },
    wash: () => ({ title: 'Clean', rows: [
      ...(s.bodies.length ? [R('Clear up the bodies', () => open(M.bodies), { sub: 'Before someone sees!', alert: true })] : []),
      R('Bath', () => { home(); game = { k: 'bath', p: 0, bub: [] }; msgT = 0; }, { sub: `Clean ${Math.round(s.clean)}%` + (s.own.soap ? `. Fancy soap x${s.own.soap}` : s.fresh > s.t ? '. Still fresh' : '') }),
      ...(s.soiled ? [R('Change pants', () => { s.soiled = false; s.clean = Math.min(100, s.clean + 25); s.mood = Math.min(100, s.mood + 5); snd.ok(); start('change', 2); save(); }, { sub: 'There was an accident!', alert: true })] : []),
      R('Potty break', () => { const n = Sim.potty(s); if (!n) { snd.no(); menu.err = 'Nobody needs to go'; return; } snd.ok(); home(); look2 = 2; lookT = 5 + n * 6; say(n > 1 ? 'Everyone to the toilet!' : 'Off to the toilet!'); save(); }, { sub: `Toilet ${Math.round(s.loo)}%. ${Sim.grown(s) ? 'Little ones need reminding' : 'Go now and avoid a mess'}`, alert: Sim.folks(s).some(p => !Sim.grown(p) && p.loo < 25) }),
      ...(s.poops.length ? [R('Sweep the floor', () => { start('sweep', 1.6); snd.ok(); }, { sub: `${s.poops.length} to clear. Or tap them`, alert: s.poops.length > 2 })] : [])] }),
    nurse: () => { const F = Sim.folks(s), bad = F.filter(p => p.hurt === 1), rec = F.filter(p => p.hurt === 2), now = Sim.needsNurse(s), st = bad.length ? bad.map(p => p.crit ? `${p.name} is CRITICAL: ${p.crit} more round${p.crit > 1 ? 's' : ''} of nursing needed.` : `${p.name} is badly hurt! Bandage now.`).join(' ') : s.sick ? `${s.name} is ill. Give medicine.` : rec.length ? rec.map(p => `${p.name} is recovering: ${Math.max(1, Math.ceil(p.heal / 60))} min left.`).join(' ') : F.length > 1 ? 'Everyone is healthy.' : 'Healthy.', low = F.some(p => p.hp < Sim.stats(p, null, s).max * .95); const wait = Math.ceil((s.bandage - s.t) / 60000);
      return { title: 'Heal', rows: [...Tx(st + (s.peril > 1 ? ` Danger ${Math.round(s.peril)}%.` : '')),
        R('Bandage', () => { if (!now && wait > 0) { snd.no(); menu.err = `Wait ${wait} min`; return; } if (!bad.length && !rec.length && !low) { snd.no(); menu.err = 'Nothing to patch up'; return; } home(); { const q = [s, ...others()].find(p => p.hurt === 1) || s, w = wander.get(q.pid); if (!inBed()) { if (w) cam = Math.floor(w.x / 64) * 64; settle(); place(q, cam + 32); } game = { k: 'patch', n: 0, at: 0, pid: q.pid }; } say('Tap each wound'); }, { sub: !now && wait > 0 ? `Ready in ${wait} min` : bad.length ? 'Free' : 'Free. Heals 35%', alert: now }),
        R('Medicine', () => { if (!s.sick && !bad.length && !rec.length && !low) { snd.no(); menu.err = 'Not needed'; return; } if (Sim.medicine(s)) { snd.no(); menu.err = 'Not enough coins'; return; } snd.ok(); start('eat', 2.4, { f: 'potion' }); save(); }, { sub: 'Cures illness, heals 40%', right: s.potions ? 'x' + s.potions : '$' + Sim.POTION, alert: s.sick }),
      ] }; },
    bed: () => ({ title: 'Bed', rows: [...Tx(`Rested ${Math.round(s.rest)}%.`), { bar: s.rest / 100, ink: 'sPurple', txt: 1, l: '' }, { l: '', txt: 1 },
      ...(s.mode === 'sleep' ? [s.sweet ? { l: 'Sweet dreams: x50!', txt: 1 } : R('Guard the dream', () => { home(); newGame('dream'); }, { sub: 'Clear bad energy: rest up to 50x faster' }), R(s.lights ? 'Lights off' : 'Lights on', () => { s.lights = !s.lights; snd.tick(); home(); }, { sub: 'Sleep is faster in the dark' }), R('Wake up', () => { s.mode = 'home'; s.timer = 30; s.lights = true; snd.ok(); home(); })]
        : [R('Put to bed', () => { if (s.rest > 95) { snd.no(); menu.err = 'Not sleepy'; return; } s.mode = 'sleep'; s.lights = false; snd.ok(); home(); say('Night night!'); }, { sub: `Full rest takes ${Math.max(1, Math.round((100 - s.rest) / (70 * (s.own.bed ? 1.4 : 1)) * 60))} min` })]),
      ...Tx(`${s.name} also goes to bed without help when nearly worn out.`, { dim: 1 })] }),
    play: () => { const n = s.str + s.agi + s.vit, c = Sim.trainCap(s), go = k => () => { if (s.hurt || s.sick) { snd.no(); menu.err = 'Not well enough'; return; } if (s.rest < 5) { snd.no(); menu.err = 'Too tired'; return; } home(); newGame(k); };
      return { title: 'Play and train', rows: [...Tx(n < c ? `Training ${n} of ${c}. Level up for more.` : 'Fully trained for this level. Play for fun!'),
        R('Smash', go('smash'), { sub: `Strength ${s.str}: hits harder` }), R('Dodge', go('dodge'), { sub: `Agility ${s.agi}: faster, dodges` }), R('Echo', go('echo'), { sub: `Vitality ${s.vit}: more health` }),
        ...(s.own.music ? [R('Dance', () => { if (s.hurt) { snd.no(); menu.err = 'Not well enough'; return; } const fresh = !(s.t < s.danceT); if (fresh) { s.danceT = s.t + 40 * 60000; s.mood = Math.min(100, s.mood + 22); Sim.feelAll(s, 'angry', -20); Sim.feelAll(s, 'worry', -10); } start('dance', 17.5); playTune(); say('Dance time!'); save(); }, { sub: s.t < s.danceT ? 'Just for fun for now' : 'To the music box! Lots of fun' })] : []),
        ...(s.own.ball ? [R('Play catch', () => { if (s.hurt) { snd.no(); menu.err = 'Not well enough'; return; } if (s.t < s.toyT) { snd.no(); menu.err = `Again in ${Math.ceil((s.toyT - s.t) / 60000)} min`; return; } s.toyT = s.t + 40 * 60000; s.mood = Math.min(100, s.mood + 22); Sim.feelAll(s, 'jealous', -20); snd.win(); start('ball', 4); say('Wheee!'); save(); }, { sub: 'Toy time! Lots of fun' })] : []),
        R('Cuddle', () => { if (s.t < s.cuddle) { snd.no(); home(); return say(`${s.name} wriggles free`); } s.cuddle = s.t + 1200000; s.mood = Math.min(100, s.mood + 12); Sim.feelAll(s, 'loved', 20, 'A big cuddle'); Sim.feelAll(s, 'lonely', -10); snd.ok(); start('cuddle', 2.4); }, { sub: 'Makes everyone feel loved' })] }; },
    bag: () => { const p = person(), F = Sim.folks(s); return { title: `Gear  $${fmt(s.coins)}`, rows: [
      ...(F.length > 1 ? [R('Dressing: ' + p.name, () => { who = F[(F.indexOf(p) + 1) % F.length].pid; snd.tick(); refresh(); }, { sub: 'Choose to switch' })] : []),
      ...Sim.SLOTS.map(sl => { const i = p.gear[sl]; return i ? itemRow(i, true) : { l: 'No ' + sl, txt: 1, pad: 1 }; }),
      { l: `Spare ${s.bag.length}/${Sim.BAG}`, txt: 1, head: 1 }, ...s.bag.slice().sort((a, b) => Sim.itemPower(p, b, s) - Sim.itemPower(p, a, s)).map(i => itemRow(i)),
      ...(s.bag.length ? [R('Sell all spares', () => { let c = 0; while (s.bag.length) c += Sim.sell(s, s.bag[0].id); snd.coin(); refresh(); menu.err = `Sold for $${c}`; save(); })] : []),
      R('Auto-equip: ' + ['Power', 'Comfort', 'Off'][s.auto], () => { s.auto = (s.auto + 1) % 3; snd.tick(); refresh(); }, { sub: ['Everyone wears the strongest', 'Everyone wears the cosiest', 'You choose everything'][s.auto] })] }; },
    shop: () => { const h = Sim.HOUSES[s.house + 1], go = (n, g, t) => R(n, () => open(() => M.aisle(g, n)), { sub: t });
      return { title: `Shop  $${fmt(s.coins)}`, rows: [go('Food', 'food', 'Stock the larder, medicine'), go('Cleaning', 'clean', 'Soap, spare pants, a robot'), go('Toys', 'toys', 'Keep everyone happy'), go('Furniture', 'home', 'Better sleep, slower hunger'), R('Gear', () => open(M.rack), { sub: 'New stock every 4 hours' }), go('Gifts', 'love', 'For a special someone'),
        h ? R(h.n, () => { if (Sim.buyHouse(s)) { snd.no(); menu.err = 'Not enough coins'; return; } snd.level(); home(); start('cheer', 4); say(`Welcome to your new ${h.n.toLowerCase()}!`, 6); save(); }, { sub: `Bigger house: room for ${h.room}, cleaner and happier`, right: '$' + fmt(h.cost), ic: Art.goods.house, ink: BY.goods.house, dim: s.coins < h.cost }) : { l: 'You own the manor!', txt: 1 }] }; },
    aisle: (g, n) => { const buy = (k, name, d, cost, have, ic, ink, one) => R(name, () => { const e = Sim.buy(s, k); if (e) { snd.no(); menu.err = e === 'owned' ? 'Already yours' : 'Not enough coins'; return; } snd.coin(); refresh(); menu.err = 'Bought!'; save(); }, { sub: d + (!one && have ? `. Have ${have}` : ''), right: one && have ? 'yours' : '$' + cost, ic, ink, dim: s.coins < cost && !(one && have) });
      return { title: `${n}  $${fmt(s.coins)}`, rows: g === 'food' ? [...Object.keys(Sim.FOOD).filter(k => Sim.FOOD[k].cost).map(k => { const f = Sim.FOOD[k]; return buy(k, f.n, f.d, f.cost, s.larder[k], Art.food[k], BY.food[k]); }), buy('potion', 'Medicine', 'Cures illness, heals 40%', Sim.POTION, s.potions, Art.food.potion, BY.food.potion)]
        : Object.keys(Sim.GOODS).filter(k => Sim.GOODS[k].g === g).map(k => { const q = Sim.GOODS[k]; return buy(k, q.n, q.d, q.cost, s.own[k], Art.goods[k], BY.goods[k], q.one); }) }; },
    rack: () => { const it = Sim.rack(s), m = Math.max(1, Math.ceil((s.shop.t - s.t) / 60000)); return { title: `Gear  $${fmt(s.coins)}`, rows: [...it.map(i => { const p = Sim.folks(s).map(p => [Sim.itemPower(p, i, s) - (p.gear[i.slot] ? Sim.itemPower(p, p.gear[i.slot], s) : 0), p]).sort((a, b) => b[0] - a[0])[0], c = Sim.price(i);
        return R(i.n, () => open(() => rackItem(i.id)), { sub: brief(i) + (p[0] > .05 ? `. +${fmt(p[0])} for ${p[1].name}` : ''), right: '$' + fmt(c), ic: iconOf(i), ink: inkOf(i), dim: s.coins < c }); }),
      ...Tx(`New stock in ${m < 60 ? m + ' min' : Math.ceil(m / 60) + 'h'}.`, { dim: 1 })] }; },
    family: () => { const c = s.crush, wait = Math.ceil((s.dateT - s.t) / 60000), rows = [];
      const row = p => p.egg ? R(p.name + "'s egg", () => open(() => M.one(p.pid)), { sub: `Hatches in ${Math.max(1, Math.ceil((p.egg - s.t) / 60000))} min` }) : R(p.name, () => open(() => M.one(p.pid)), { sub: `${p === s ? 'Head of house' : p === s.mate ? 'Partner' : Sim.mine(s, p) ? (p.sex === 'm' ? 'Son' : 'Daughter') : 'Relative'}, level ${p.lvl}${p.crit ? ', critical' : p.hurt ? ', hurt' : Sim.elder(s, p) ? ', old' : ''}`, alert: p.hurt === 1 });
      if (s.mode !== 'egg') rows.push(R('Gear and bag', () => { who = s.pid; open(M.bag); }, { sub: `${s.bag.length} spare item${s.bag.length === 1 ? '' : 's'}` }));
      if (s.mode !== 'egg') rows.push(R(s.gang || 'Friends', () => open(M.friends), { sub: s.friends.length ? `${s.friends.length} friend${s.friends.length > 1 ? 's' : ''}` : 'Nobody yet', alert: s.friends.some(f => f.sore) }));
      rows.push(...Sim.everyone(s).map(row), { l: `Home: ${Sim.everyone(s).length} of ${Sim.HOUSES[s.house].room} places`, txt: 1, dim: 1 });
      if (c) rows.push({ l: 'Love', txt: 1, head: 1 }, ...Tx(`${c.p.name}: ${Math.round(c.love)}%`), { bar: c.love / 100, ink: 'sPink', txt: 1, l: '' }, R('Go on a date', () => { const bad = Sim.unfit(s); if (s.mode !== 'home') { menu.err = s.mode === 'sleep' ? 'Asleep' : 'Out already'; return snd.no(); } if (wait > 0) { menu.err = `Wait ${wait} min`; return snd.no(); } if (bad) { menu.err = `${He(s)} ${bad}`; return snd.no(); } Sim.goDate(s); snd.win(); home(); say('Off on a date!'); }, { sub: (wait > 0 ? `Next in ${wait} min` : 'Ready') + (s.own.flowers ? `. Flowers x${s.own.flowers}` : '. Flowers help') }));
      else if (!s.mate) rows.push(...Tx(s.mode === 'egg' ? '' : !Sim.grown(s) ? `${s.name} can find love once grown up, at level ${Sim.GROWN}.` : Sim.canMeet(s) ? `${s.name} may meet someone special while out. It takes time.` : '', { dim: 1 }));
      else if (Sim.room(s) < 1) rows.push(...Tx('No room for another egg. Get a bigger house, or wait for a grown child to move out.', { dim: 1 }));
      else if (Sim.canEgg(s)) rows.push(...Tx(`An egg may come in about ${Math.max(1, Math.ceil(s.eggT / 3600))}h if everyone is fed and happy.`, { dim: 1 }));
      return { title: 'Family', rows }; },
    one: pid => { const p = Sim.byId(s, pid); if (!p) return { title: 'Gone', rows: Tx('No longer here.') };
      const rows = [], left = (p.life * 1000 - (s.t - p.born)) / 86400000; if (!p.egg) rows.push(R('Feelings', () => open(() => M.heart(pid)), { sub: `Happy ${Math.round(Sim.joy(s, p))}%. ${Sim.TRAITS[p.trait][0]}`, alert: upset(p) }), R('Stats', () => open(() => M.stats(pid))), R('Looks', () => open(() => M.looks(pid)), { sub: (a => a < 0 ? (p.kin ? 'A mix of both parents' : '') : 'Takes after ' + p.kin.n[a])(Sim.after(p)) }), R('Say something', () => { if (!sayAs(p, any(['chat', 'happy', 'ask', 'giggle']))) menu.err = meta.sound && meta.voice !== false ? 'Still talking' : 'Sound is off'; }, { sub: Voice.profile(Sim.look(p, s)).about }), R('Gear', () => { who = pid; open(M.bag); }));
      if (!p.egg) rows.push(...Tx(left < 1 ? `${He(p)} is very old. Days are numbered.` : `${He(p)} has about ${Math.ceil(left)} days left to live.`, { dim: 1 }));
      if (p !== s && !p.egg) rows.push(R('Comes along: ' + (p.out ? 'Yes' : 'No'), () => { p.out = !p.out; snd.tick(); refresh(); }, { sub: p.lvl < 5 ? 'From level 5' : p === s.mate ? 'Fights at your side' : 'Two youngsters at most' }));
      if (p !== s && p !== s.mate && !p.egg) { const h = !s.mate && Sim.heirOf(s) === p || s.heir === pid; rows.push(R('Heir: ' + (h ? 'Yes' : 'No'), () => { s.heir = s.heir === pid ? 0 : pid; if (s.heir) { Sim.feel(p, 'proud', 30, 'Chosen as heir'); for (const k of s.kids) if (k !== p && !k.egg) Sim.feel(k, 'jealous', 25, `${p.name} was chosen as heir`); } snd.tick(); refresh(); }, { sub: 'Next in line. Never moves out alone' })); }
      if (!p.egg) rows.push({ l: 'Toilet', right: Math.round(p.loo) + '%', txt: 1 }); rows.push(R('Rename', () => naming(p)));
      if (s.kids.includes(p) && !p.egg && Sim.grown(p)) rows.push(R('Move out', () => open(() => ({ title: 'Move out?', rows: [...Tx(`${p.name} will leave for good, and send you some coins. It makes room at home.`), R('Stay', back), R('Wave goodbye', () => { const v = Sim.leave(s, p); snd.win(); home(); say(`${p.name} left you $${fmt(v)}`, 6); save(); })] })), { sub: 'Makes room for a new egg' }));
      return { title: p.name + (p.sex === 'm' ? ' (boy)' : ' (girl)'), rows }; },
    looks: pid => { const p = Sim.byId(s, pid) || s, g = Sim.shown(p), K = p.kin, NAME = { fur: 'Fur', trim: 'Second colour', mark: 'Pattern', ears: 'Ears', tail: 'Tail', build: 'Build', eyes: 'Eyes', iris: 'Eye colour', face: 'Face', top: 'Crest' };
      return { title: p.name, rows: Sim.GENES.flatMap(k => [{ l: NAME[k], right: k === 'trim' && g.trim === g.fur ? 'None' : Sim.LOOKS[k][g[k]], txt: 1 }, ...(K ? Tx((x => x === 2 ? 'All ' + his(p) + ' own' : x > 2 ? `From ${K.n[x - 3]}'s side of the family` : 'From ' + K.n[x])(K.src[k]), { dim: 1 }) : [])]).concat(K ? [] : Tx('Babies take after both parents, and sometimes one more than the other.', { dim: 1 })) }; },
    stats: pid => { const q = Sim.byId(s, pid) || s, p = Sim.stats(q, null, s), pc = v => Math.round(v * 100) + '%', L = (l, r) => ({ l, right: '' + r, txt: 1 }); const age = (s.t - q.born) / 3600000;
      return { title: q.name, rows: [L(`Level ${q.lvl}`, `${fmt(q.xp)}/${fmt(Sim.next(q.lvl))} xp`), L('Age', age < 48 ? Math.floor(age) + ' hours' : Math.floor(age / 24) + ' days'), L('Generation', q.gen), L('Power', fmt(Sim.power(q, null, s))),
        { l: 'Fighting', txt: 1, head: 1 }, L('Health', `${fmt(q.hp)}/${fmt(p.max)}`), L('Damage', fmt(p.atk)), L('Armour', fmt(p.def)), L('Atk speed', (p.speed < 0 ? '' : '+') + pc(p.speed)), L('Crit chance', pc(p.crit)), L('Dodge', pc(p.dodge)), ...['multi', 'leech', 'burn', 'thorns'].filter(k => p[k]).map(k => L(Sim.FX[k][1], pc(p[k]))), ...Object.keys(Sim.UNI).filter(k => p[k]).flatMap(k => [{ l: '* ' + Sim.UNI[k][0], txt: 1 }, ...Tx(Sim.UNI[k][1](p[k]), { dim: 1 })]),
        { l: 'Training', txt: 1, head: 1 }, L('Strength', q.str), L('Agility', q.agi), L('Vitality', q.vit), L('Fights won', q.kc),
        { l: 'Home comforts', txt: 1, head: 1 }, ...Object.keys(Sim.CF).map(k => L(Sim.CF[k][0].toUpperCase() + Sim.CF[k].slice(1), pc(Sim.cf(s, k)))),
        { l: 'Family record', txt: 1, head: 1 }, L('Fights won', s.tot.kills), L('Adventures', s.tot.did), L('Bosses beaten', s.tot.bosses), L('Ran away', s.tot.fled), L('Badly hurt', s.tot.downs), L('Items found', s.tot.items)] }; },
    quest: () => { const T0 = s.zone, k = s.kills[T0] || 0, n = Sim.need(T0), rdy = Sim.bossReady(s), away = Sim.out(s), bad = Sim.unfit(s), N = Sim.NERVE[s.nerve];
      return { title: Sim.zoneName(T0), rows: [...Tx(rdy ? `${Sim.ZONES[T0 % 8].b} is waiting!` : `About ${n - k} more wins to find the boss. Exploring helps too.`), { bar: k / n, txt: 1, l: '' },
        away ? R('Call home', () => { Sim.goHome(s); s.mode = 'home'; s.timer = 60; snd.ok(); home(); say(`${s.name} came home`); }) : R('Send out now', () => { if (s.mode === 'egg') return home(); if (bad) { snd.no(); menu.err = `${s.name} ${bad}`; return; } s.mode = 'home'; Sim.sendOut(s); snd.ok(); home(); say('Off it goes!'); }, { sub: bad ? `${s.name} ${bad}` : He(s) + ' also goes alone' }),
        ...(rdy ? [R('Fight the boss', () => { if (away || bad || s.mode === 'egg') { snd.no(); menu.err = away ? 'Call home first' : `${s.name} ${bad}`; return; } s.mode = 'home'; Sim.sendOut(s, true); snd.boss(); home(); say('Boss time!'); }, { sub: `Odds right now: ${Math.round(Sim.odds(s, T0, true) * 100)}%`, alert: 1 })] : []),
        R('Nerve: ' + N.n, () => { s.nerve = (s.nerve + 1) % 3; snd.tick(); refresh(); }, { sub: N.d }),
        R('Area: ' + (s.at < 0 ? 'Auto' : Sim.zoneName(s.at)), () => { s.at = s.at >= s.zone ? -1 : s.at + 1; snd.tick(); refresh(); }, { sub: s.at < 0 ? 'Picks the best to handle' : 'Always goes here' }),
        ...(s.replay ? [R('Replay last boss', () => { const r = s.replay; home(); fx = []; replay = { f: JSON.parse(JSON.stringify(r.f)), look: r.look, acc: 0, end: 0 }; replay.f.cheers = r.cheers.slice(); snd.boss(); }, { sub: `${s.replay.f.e.n}: ${s.replay.end === 'win' ? 'won' : 'lost'}` })] : [])] }; },
    more: () => ({ title: 'Menu', rows: [...(s.post.length ? [R('Post', () => open(M.post), { sub: `${s.post.length} to read`, alert: true })] : []), R('Moments', () => open(M.reel), { sub: 'Watch what happened' }), R('Journal', () => open(M.log)), R('How to play', () => open(M.help)), R('Sound: ' + (meta.sound ? 'On' : 'Off'), () => { meta.sound = !meta.sound; saveMeta(); snd.ok(); refresh(); }), ...(meta.sound ? [R('Voices: ' + (meta.voice === false ? 'Off' : 'On'), () => { meta.voice = meta.voice === false; saveMeta(); snd.tick(); sayAs(s, 'happy'); refresh(); })] : []),
      ...(s.seen ? [R('Screen: ' + Sim.ERA[era()].n, () => { const n = (era() + 1) % (s.seen + 1); s.view = n === s.seen ? null : n; snd.tick(); refresh(); }, { sub: s.seen < 4 ? 'More looks to discover' : 'Every look discovered' })] : [{ l: 'Screen: Grey', txt: 1 }, ...Tx('Perhaps there is more to see out there...', { dim: 1 })]),
      R('Graveyard', () => open(M.graves)), R('Start over', () => open(() => ({ title: 'Start over?', rows: [...Tx(`${s.name}${Sim.everyone(s).length > 1 ? ' and the whole family' : ''} will leave for good, with everything you own. This can't be undone.`), R('Keep playing', back), R('Say goodbye', () => { home(); naming(); })] })))] }),
    log: () => ({ title: 'Journal', rows: s.log.slice().reverse().flatMap(e => { const d = new Date(e.t); return [{ l: d.toLocaleDateString('en', { weekday: 'short' }) + ' ' + d.getHours() + ':' + ('' + d.getMinutes()).padStart(2, '0'), txt: 1, dim: 1 }, ...Tx(e.m), { l: '', txt: 1 }]; }).concat(s.log.length ? [] : Tx('Nothing yet.')) }),
    graves: () => ({ title: 'Graveyard', rows: meta.graves.length ? meta.graves.flatMap(g => [{ l: g.n, right: 'level ' + g.l, txt: 1 }, ...Tx(`${g.gen ? 'Generation ' + g.gen + '. ' : ''}Lived ${g.h < 48 ? g.h + ' hours' : Math.round(g.h / 24) + ' days'}, won ${g.k} fights. Died ${Sim.how(g.w)}.`, { dim: 1 }), { l: '', txt: 1 }]) : Tx('Empty. Keep it that way.') }),
    help: () => ({ title: 'How to play', rows: Tx('Your pet hatches, then goes out by itself, even while this page is closed: fighting, fishing, foraging, swimming, hunting for chests and more. All of it earns experience, and so does the passing of time. Finds are put on if they are better.\n \nYour job is CARE: feed, clean, heal, play and put to bed. A hungry, filthy, tired or sad pet stays home. Tap a bar to jump straight to it, or tap the level to see experience. Everyone wanders the house; tap < or > to look in other rooms, or tap somebody to hear them talk. \n \nHAPPINESS: the smiley shows how happy the family is overall. Happy scraplings learn faster. It depends on food, rest, fun, washing, friends and feelings. Tap it to see who feels what, why, and what would help: tea for worries, a pillow fight for anger, friends for loneliness.\n \nFRIENDS: from level 3 your pet makes friends out there, and a little gang forms. Find them under FAMILY. Invite them round, ask favours, say sorry after a row. Once grown up, a close friend may turn into something more.\n \n\n \nCALLERS: every few hours somebody knocks: sellers, couriers, the post, neighbours. Tap the door to answer. Very rarely, robbers break in. Cheer your family on, clear up afterwards, and remember what really happened: the police will ask.\n \nMissed something? The welcome back screen, and Moments in the corner menu, can play it again.\n \nAt home they stop to talk to each other now and then. If one calls out, the bubble shows what is wanted. Voices follow looks, so families sound alike.\n \nLOO: grown-ups find the toilet by themselves. Anyone under level 20 may go wherever they are, and you clean up. Use CARE, Clean, Potty break to beat them to it.\n \nREST: your pet falls asleep when nearly worn out, or you can put it to bed early. Tap a sleeping pet to guard its dream: pop the bad energy, and let the good things drift in. Fill the bar and the dream turns sweet: rest is 50 times faster until fully rested.\n \nBadly hurt? Use CARE, Heal. Injury, illness or an empty belly will kill in under a day. A deadly blow in battle has an even chance of being survived in critical condition, which takes three rounds of nursing.\n \nTap during a fight to cheer. Cheers charge a super hit and help dodge big boss attacks.\n \nFAMILY: strangers turn up now and then. Some become rivals, some friends. A grown pet (level 20) may flirt, and in time fall in love. After enough dates they move in together, fight side by side and have eggs. Babies inherit their looks from both parents, some more from one than the other. Children join in from level 5.\n \nPets live 9 to 12 days. When one dies, the partner and then the children take over and keep everything. If nobody is left, you start again.\n \nFAMILY also holds the gear. Spend coins in the SHOP. A bigger house holds more children.\n \nBeat bosses and grow your family, and the world on screen will gain colour.\n \nOn a keyboard: A next, B choose, C back.') })
  };
  function itemRow(i, worn) { const p = person(); return R(i.n + (i.up ? ' +' + i.up : ''), () => open(() => itemMenu(i.id)), { sub: brief(i), ic: iconOf(i), ink: inkOf(i), right: worn ? '' : (d => d > 0.05 ? '+' + fmt(d) : '')(Sim.itemPower(p, i, s) - (p.gear[i.slot] ? Sim.itemPower(p, p.gear[i.slot], s) : 0)) }); }
  const iconOf = i => ({ weapon: Art.weapon, hat: Art.hat, armour: Art.armourIcon, charm: Art.charm })[i.slot][i.k];
  const inkOf = i => BY[i.slot][i.k];
  const pc = v => Math.round(v * 1000) / 10 + '%', sgn = v => (v > 0 ? '+' : '') + pc(v);
  // The two or three numbers that matter most for a slot.
  function brief(i) { const v = Sim.sheet(i), x = v.fx; return i.slot === 'weapon' ? `${fmt(v.atk)} damage, ${sgn(Math.round((x.speed || 0) * 100) / 100)} speed, ${Math.round((x.leech || 0) * 100)}% steal` : i.slot === 'armour' ? `${fmt(v.def)} armour, ${Math.round((x.dodge || 0) * 100)}% dodge` : i.slot === 'hat' ? `${fmt(v.hp)} health, ${Math.round((x.crit || 0) * 100)}% crit` : `${fmt(v.hp)} health, ${fmt(v.atk)} damage`; }
  // Every stat on the card, with the change against what is worn now in brackets.
  function card(i, cmp) {
    const a = Sim.sheet(i), b = cmp ? Sim.sheet(cmp) : { atk: 0, hp: 0, def: 0, fx: {} }, rows = [], L = (l, right) => rows.push({ l, right, txt: 1 }), show = cmp && cmp !== i;
    for (const [k, n] of [['atk', 'Damage'], ['def', 'Armour'], ['hp', 'Health']]) if (a[k] || (show && b[k])) { const d = a[k] - b[k]; L(n, fmt(a[k]) + (show && fmt(Math.abs(d)) !== '0' ? ` (${d > 0 ? '+' : '-'}${fmt(Math.abs(d))})` : '')); }
    const p = v => Math.round(v * 100), basics = i.slot === 'weapon' ? ['speed', 'leech'] : i.slot === 'armour' ? ['dodge'] : [];
    for (const k in Sim.FX) if (k !== 'block' && k !== 'regen' || !Sim.UNI[a.uni] || a.uni !== k) { const x = a.fx[k] || 0, y = b.fx[k] || 0; if (x || basics.includes(k) || (show && y && !Sim.UNI[k])) { const f = k === 'regen' ? v => (v * 100).toFixed(1) : p; L(Sim.FX[k][1], f(x) + '%' + (show && f(x) !== f(y) ? ` (${x > y ? '+' : ''}${k === 'regen' ? ((x - y) * 100).toFixed(1) : p(x) - p(y)})` : '')); } }
    const U = Sim.UNI[a.uni]; rows.push({ l: '* ' + U[0], txt: 1 }, ...Tx(U[1](a.fx[a.uni]), { dim: 1 })); return rows;
  }
  const gainOf = (p, i) => Sim.itemPower(p, i, s) - (p.gear[i.slot] ? Sim.itemPower(p, p.gear[i.slot], s) : 0);
  function rackItem(id) {
    const i = Sim.rack(s).find(x => x.id === id); if (!i) return { title: 'Sold', rows: Tx('Already bought.') };
    const best = Sim.folks(s).map(p => [gainOf(p, i), p]).sort((a, b) => b[0] - a[0])[0], cost = Sim.price(i);
    return { title: i.n, rows: [{ l: `${Sim.RAR[i.r]} ${i.slot}`, txt: 1, dim: 1 }, ...card(i, best[1].gear[i.slot]), ...Tx(best[0] > .05 ? `BETTER for ${best[1].name}: +${fmt(best[0])} power` : 'No upgrade for anyone'),
      R('Buy', () => { if (Sim.buyGear(s, id)) { snd.no(); menu.err = 'Not enough coins'; return; } snd.coin(); back(); menu.err = 'Bought!'; save(); }, { right: '$' + fmt(cost), dim: s.coins < cost, sub: `You have $${fmt(s.coins)}` })] };
  }
  function itemMenu(id) {
    const me = person(), worn = Sim.folks(s).flatMap(p => Sim.SLOTS.map(k => p.gear[k])).find(i => i && i.id === id), i = worn || s.bag.find(x => x.id === id); if (!i) return { title: 'Gone', rows: Tx('Sold.') };
    const L = (l, r) => ({ l, right: r, txt: 1 }), cost = Sim.upCost(i), cmp = me.gear[i.slot];
    return { title: i.n + (i.up ? ' +' + i.up : ''), rows: [{ l: `${Sim.RAR[i.r]} ${i.slot}`, txt: 1, dim: 1 }, ...card(i, worn ? null : cmp), ...Object.keys(i.cf).map(k => L(Sim.CF[k][0].toUpperCase() + Sim.CF[k].slice(1), Math.round(i.cf[k] * 100) + '%')),
      ...(worn ? [] : (g => Tx(g > .05 ? `BETTER for ${me.name}: +${fmt(g)} power` : g < -.05 ? `Worse for ${me.name}: -${fmt(-g)} power` : `About the same for ${me.name}`))(gainOf(me, i))),
      ...(worn ? [] : [{ l: 'Now: ' + (cmp ? cmp.n : 'nothing'), txt: 1, dim: 1 }, R(Sim.folks(s).length > 1 ? `${me.name} wears it` : 'Wear it', () => { Sim.equip(s, id, me); if (s.auto < 2) { s.auto = 2; menu.err = 'Auto-equip is now off'; } const e = menu.err; snd.ok(); refresh(); menu.err = e; save(); })]),
      i.up >= 9 ? L('Fully upgraded', '') : R('Upgrade +13%', () => { if (!Sim.upgrade(s, i)) { snd.no(); menu.err = 'Not enough coins'; return; } snd.level(); refresh(); save(); }, { right: '$' + fmt(cost), dim: s.coins < cost, sub: `You have $${fmt(s.coins)}` }),
      ...(worn ? [] : [R('Sell', () => { Sim.sell(s, id); snd.coin(); back(); save(); }, { right: '$' + Sim.sellVal(i) })])] };
  }
  function show(k) { snd.open(); game = null; if (['feed', 'wash', 'play'].includes(k)) care(() => open(M[k])); else if (k === 'care' || k === 'bed') care(() => open(M[k]), false); else open(M[k]); }
  function choose(i) { sel = i; show(ALL[i]); }

  // ---------- mini games
  function newGame(k) {
    snd.ok(); if (!inBed()) settle();
    if (k === 'smash') { game = { k, r: 0, m: 0, v: 1.1, sc: 0, hit: 0 }; say('Stop it in the middle!', 4); }
    if (k === 'dodge') { game = { k, t: 0, x: 2, rocks: [], nx: .8, lives: 3, fruit: 0, hurt: 0 }; say('Tap left or right!', 4); }
    if (k === 'dream' && s.sweet) return say('Shh! Sweet dreams already', 2);
    if (k === 'dream') { game = { k, bad: Math.random() < .5, it: [], nx: .4, pop: [], hit: 0, cd: 0 }; msgT = 0; }
    if (k === 'echo') { game = { k, seq: [], i: 0, show: 0, t: 0, lit: -1, litT: 0 }; echoNext(); say('Watch, then repeat', 4); }
  }
  function echoNext() { game.seq.push(Math.floor(Math.random() * 3)); game.i = 0; game.show = 0; game.t = .7; }
  function finish(stat, score) { const g = Sim.train(s, stat, clamp(score, 0, 1)), nm = { str: 'Strength', agi: 'Agility', vit: 'Vitality' }[stat]; game = null; start('cheer', 2.2); say(g ? `${nm} +${g}!` : 'That was fun!', 4); g ? snd.level() : snd.win(); save(); }
  function smashHit() { const g = game; if (g.hit > 0 || g.r >= 5) return; const q = 1 - Math.abs(tri(g.m) - .5) * 2, sc = q > .86 ? 1 : q > .6 ? .5 : 0; g.sc += sc; g.r++; g.hit = .7; g.q = sc; sc ? snd.crit() : snd.no(); if (sc === 1) shake = .25; }
  const tri = m => { m %= 2; return m < 1 ? m : 2 - m; };
  function echoPress(i) { const g = game; if (g.show < g.seq.length) return; g.lit = i; g.litT = .2; beep([[523, 0, .15], [659, 0, .15], [784, 0, .15]][i]); if (g.seq[g.i] !== i) { snd.no(); return finish('vit', (g.seq.length - 1) / 5); } if (++g.i >= g.seq.length) { if (g.seq.length >= 6) return finish('vit', 1); echoNext(); } }
  const spots = () => { const P = bodyOf(Sim.look(Sim.byId(s, game.pid) || s, s)).s, y = FLOOR - P.h; return [[-.2, .55], [.22, .35], [-.05, .8], [.3, .7]].map(([a, b]) => [Math.round(32 + a * P.w), Math.round(y + b * P.h)]); };
  function patch() { if (++game.n >= 4) { game = null; Sim.bandage(s); start('cheer', 2); snd.level(); say(Sim.folks(s).some(p => p.crit) ? 'Holding on. Nurse again in 10 min' : Sim.folks(s).some(p => p.hurt) ? 'Bandaged. Now rest up' : 'Good as new!', 5); save(); } else snd.ok(); }
  function scrub(d) { const g = game; g.p += d; if (Math.random() < .3) snd.scrub(); if (Math.random() < .5) g.bub.push({ x: 20 + Math.random() * 24, y: 38, a: 0 }); }
  function bathDone() { game = null; const soap = Sim.bathe(s); start('cheer', 2); say(soap ? 'Squeaky clean, and it will last!' : 'Squeaky clean!'); snd.level(); save(); }
  // Dreams: pop the nasties before they reach the sleeper, let the good things drift in.
  function dreamPop(o) {
    const g = game; g.it = g.it.filter(x => x !== o); g.pop.push({ x: o.x, y: o.y, a: 0 });
    if (o.bad) { Sim.soothe(s, 9); snd.crit(); } else { Sim.soothe(s, -10); snd.no(); say('Leave the good ones!', 1.5); }
  }
  const dreamNear = (x, y, r) => { let b = null, d = r; for (const o of game.it) { const q = Math.hypot(o.x - x, o.y - y) - (o.bad ? 2 : 0); if (q < d) { d = q; b = o; } } return b; };
  const HINT = { dream: 'Tap the bad energy!', bath: 'Rub or tap to scrub!', patch: 'Tap each wound', smash: 'Stop it in the middle!', dodge: 'Tap left or right!', echo: 'Watch, then repeat' };

  // ---------- scenes
  const setScene = (kind, i) => { scene = Ink.bg[kind][i]; uiRoom = null; };
  function hills(ink, off, h, amp) { if (era() < 2) return; inked(ink, () => { for (let x = 0; x < SW; x++) { const u = x + off, y = Math.round(HZ - 1 - h - Math.sin(u * .09) * amp - Math.sin(u * .21 + 2) * amp * .45); for (let j = y; j < HZ; j++) { ps = .16 - (j - y) * .012; S(x, j, 1); } } ps = 0; }); }
  const line = () => srect(0, HZ, 64, 1, 3);
  // Things that drift past once the screen can show them: petals, snow, embers, sparks.
  function drift(z) { if (era() < 4) return; const up = z === 6 || z === 7, c = ['pink', 'gold', 'ice', 'purple', 'orange', 'shine', 'gold', 'shine'][z]; inked(c, () => { for (let i = 0; i < 12; i++) { const v = 3 + i % 4, y = (T * v * 1.6 + i * 17) % SH; S((i * 29 + Math.sin(T + i) * 5 + (up ? 0 : T * 2)) % 64, (up ? SH - 1 - y : y) - OY, i % 3 ? 1 : 2); } }); }
  function ground(T0, off) {
    const z = T0 % 8; setScene('zone', z); hills('hill' + z, off * .35, 12, 5);
    line(); const p = Art.prop[z]; for (let i = 0; i < 4; i++) { const x = ((i * 23 - off) % 92 + 92) % 92 - 14; spr(p, x, i % 2 ? 12 - (OY >> 1) : HZ - p.h, { c: BY.prop[z] }); } inked(BY.prop[z], () => { for (let y = FLOOR + 3, n = 0; y > HZ; y -= 5, n++) for (let i = 0; i < 9; i++) S(((i * 9 + n * 4 - off) % 72 + 72) % 72, y, 2); for (let y = FLOOR + 8; y < SH - OY; y += 5) for (let i = 0; i < 6; i++) S(((i * 13 + y * 3 - off * 1.3) % 78 + 78) % 78, y, 2); }); drift(z);
  }
  // ---------- the house: rooms in a row, 64 wide each, with the camera on whoever leads the family
  const ROOMS = ['Living room', 'Kitchen', 'Bathroom', 'Bedroom', 'Garden', 'Playroom'], LOO = 2 * 64 + 47;
  let cam = 0, look2 = 0, lookT = 0;
  const bedroom = () => s.house ? 3 : 0, viewRoom = () => clamp(Math.round(cam / 64), 0, Sim.rooms(s) - 1);
  function drawRoom(n) {
    const hr = new Date().getHours(), dark = hr < 6 || hr >= 19, h = s.house, E = era(), wall = n ? 'room' + n : 'living' + h, W0 = -OY, dim = n === 4 && dark;
    inked(dim ? 'nightsky' : wall, () => { for (let y = W0; y < HZ; y++) for (let x = 0; x < SW; x++) { ps = E >= 3 ? .06 - (y + OY) / (HZ + OY) * .1 : 0; const pat = E >= 2 && (n === 0 ? h === 0 ? y > HZ - 15 : h === 1 ? (x % 8 === 3 && (y + 80) % 8 === 3) || y > HZ - 11 : h === 2 ? x % 6 < 2 : (x + y + 160) % 8 === 0 || (x - y + 160) % 8 === 0 : n === 1 ? y > HZ - 13 : n === 2 ? x % 8 === 0 || (y + 160) % 8 === 0 : n === 3 ? (x + (y >> 3) * 4 + 80) % 8 === 2 && (y + 80) % 8 < 2 : n === 4 ? false : ((x >> 3) + ((y + 160) >> 3)) % 2 === 0); S(x, y, pat ? 2 : 1); } ps = 0; });
    inked(n ? 'floor' + n : 'boards' + h, () => { for (let y = HZ; y < SH - OY; y++) { ps = E >= 3 ? .08 - (y - HZ) * .012 : 0; srect(0, y, 64, 1, 1); } ps = 0; });
    if (n === 4) { hills('hill0', 20, 9, 4); if (dark) inked('gold', () => { for (let i = 0; i < 16; i++) S((i * 37) % 64, (i * 11) % (20 + OY) - OY, 2); }); }
    srect(0, HZ, 64, 1, 3);
    inked(n === 4 ? 'green' : n === 2 ? 'ice' : 'wood', () => { for (let y = HZ + 2, q = 0; y < SH - OY; y += 4, q++) for (let i = 0; i < 16; i++) S((i * 4 + (i % 2) + q * 2) % 64, y, 2); });
    if (n) inked('wood', () => srect(0, W0, 1, HZ + OY, n === 4 ? 2 : 3)); // the doorway's edge
    const base = OY, up = Math.round(OY * .4); OY -= up; // things on the wall hang a little higher in a tall room
    const win = x => { inked('wood', () => srect(x, 4, 13, 12, 3)); inked(dark ? 'blue' : 'ice', () => srect(x + 1, 5, 11, 10, dark ? 3 : 1)); inked('gold', () => { if (dark) { srect(x + 4, 7, 4, 4, 1); S(x + 4, 7, 3); S(x + 6, 7, 3); S(x + 7, 7, 3); S(x + 7, 8, 3); S(x + 10, 12, 1); } else { srect(x + 5, 8, 3, 3, 2); for (const [a, b] of [[6, 6], [6, 12], [3, 9], [9, 9]]) S(x + a, b, 2); } }); inked('wood', () => { srect(x + 6, 5, 1, 10, dark ? 2 : 3); srect(x, 9, 13, 1, 3); }); if (h) inked(['', 'green', 'blue', 'pink'][h], () => { srect(x - 2, 3, 2, 15, 2); srect(x + 13, 3, 2, 15, 2); srect(x - 3, 2, 19, 1, 3); }); };
    if (n === 0) {
      win(47); if (h === 2) inked('gold', () => { srect(41, -OY, 1, OY + 21, 3); srect(39, 21, 5, 3, 1); srect(39, 21, 5, 1, 2); });
      if (h >= 3) inked('gold', () => { srect(21, -OY, 1, OY + 2, 3); srect(15, 2, 13, 1, 3); for (const x of [15, 21, 27]) { S(x, 1, 2); S(x, 3, 2); } });
      if (s.trophies.length) { inked('wood', () => srect(3, 12, 36, 1, 3)); s.trophies.slice(-6).forEach((t, i) => spr(Art.cup, 4 + i * 6, 7, { c: 'gold' })); }
      if (s.own.music) { spr(Art.goods.music, 28, 17, { c: BY.goods.music }); inked('wood', () => srect(27, 25, 14, 1, 3)); }
    } else if (n === 1) { win(8); inked('wood', () => { srect(36, 5, 24, 1, 3); srect(36, 14, 24, 1, 3); }); ['berry', 'cake', 'stew'].forEach((k, i) => { const p = Art.food[k]; spr(p, 37 + i * 8, 14 - p.h, { c: BY.food[k] }); }); }
    else if (n === 2) { inked('ice', () => { srect(8, 3, 14, 14, 3); srect(9, 4, 12, 12, 1); for (let i = 0; i < 5; i++) S(12 + i, 12 - i, 2); }); inked('pink', () => { srect(31, 10, 8, 1, 3); srect(32, 11, 6, 9, 2); }); }
    else if (n === 3) { win(44); inked('gold', () => { srect(6, 5, 12, 9, 3); srect(7, 6, 10, 7, 1); }); inked('red', () => { for (const [a, b] of [[10, 8], [11, 8], [13, 8], [14, 8], [10, 9], [11, 9], [12, 9], [13, 9], [14, 9], [11, 10], [12, 10], [13, 10], [12, 11]]) S(a, b, 2); }); }
    else if (n === 4 && !dark) inked('gold', () => { for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (x * x + y * y < 18) S(52 + x, 4 + y, 1); });
    else if (n === 5) for (let i = 0; i < 6; i++) inked(['red', 'gold', 'blue'][i % 3], () => { for (let j = 0; j < 5; j++) srect(4 + i * 10 + (j >> 1), 3 + j, 7 - (j >> 1) * 2, 1, 2); });
    OY = base;
    if (n === 0) {
      if (h >= 1) inked(['', 'green', 'blue', 'pink'][h], () => { const q = 2 + Math.round(FRONT * .5); srect(12, FLOOR + 2 - (FRONT >> 2), 40, q, 2); if (FRONT) srect(14, FLOOR + 3 - (FRONT >> 2), 36, q - 2, 1); });
      if (s.own.telly) spr(Art.goods.telly, 51, HZ - 11, { c: BY.goods.telly }); if (s.own.ball && !(act && act.k === 'ball')) spr(Art.goods.ball, 6, HZ - 5, { c: BY.goods.ball });
    } else if (n === 1) { if (s.own.fridge) spr(Art.goods.fridge, 3, HZ - 14, { c: BY.goods.fridge }); else spr(Art.bowl, 3, HZ - 4, { c: 'red' }); spr(Art.furn.stove, 44, HZ - 10, { c: 'metal' }); spr(Art.furn.pot, 46, HZ - 15, { c: 'red' }); if (T % 2 < 1) S(49, HZ - 17, 2); spr(Art.furn.table, 18, HZ - 7, { c: 'wood' }); }
    else if (n === 2) { if (!(game && game.k === 'bath')) spr(Art.furn.tub, 4, HZ - 10, { c: 'ice' }); spr(Art.furn.toilet, LOO % 64 - 7, HZ - 12, { c: 'white' }); inked('blue', () => srect(28, FLOOR + 2, 14, 2, 2)); }
    else if (n === 3) { if (s.mode !== 'sleep' && !s.hurt) spr(Art.furn.bed, 6, HZ - 8, { c: s.own.bed ? 'purple' : 'blue' }); inked('gold', () => { srect(50, HZ - 5, 8, 6, 3); srect(51, HZ - 4, 6, 4, 1); srect(53, HZ - 9, 1, 4, 3); srect(51, HZ - 13, 5, 4, dark ? 1 : 2); }); }
    else if (n === 4) { inked('wood', () => { for (let x = 1; x < 64; x += 5) srect(x, HZ - 8, 3, 8, 2); srect(0, HZ - 6, 64, 1, 3); }); inked('wood', () => srect(13, HZ - 12, 3, 13, 3)); spr(Art.furn.tree, 6, HZ - 23, { c: 'green' }); for (let i = 0; i < 6; i++) { const x = 28 + i * 6, y = HZ + 1; inked('green', () => srect(x + 1, y - 2, 1, 3, 3)); inked(['pink', 'gold', 'red'][i % 3], () => srect(x, y - 4, 3, 2, 2)); } }
    else if (n === 5) { spr(Art.furn.piano, 36, HZ - 9, { c: 'purple' }); inked('red', () => { srect(6, HZ - 5, 6, 6, 3); srect(7, HZ - 4, 4, 4, 1); }); inked('blue', () => { srect(12, HZ - 5, 6, 6, 3); srect(13, HZ - 4, 4, 4, 1); }); inked('gold', () => { srect(9, HZ - 10, 6, 6, 3); srect(10, HZ - 9, 4, 4, 1); }); }
  }
  // Draws whatever part of the house the camera can see, then leaves the shift set for things living in it.
  function house() {
    setScene('house', s.house); const near = viewRoom(); if (near > 0) uiRoom = Ink.bg.room[near - 1]; const a = Math.floor(cam / 64); for (const n of [a, a + 1]) if (n >= 0 && n < Sim.rooms(s) && n * 64 - cam < 64) { ox = Math.round(n * 64 - cam); drawRoom(n); }
    ox = -Math.round(cam);
    if (s.own.robot) { const x = s.poops.length ? s.poops[0] + 8 + Math.sin(T) * 6 : 42; spr(Art.goods.robot, x, FLOOR - 9, { c: BY.goods.robot }); }
  }
  function room() { ox = 0; cam = viewRoom() * 64; house(); ox = 0; } // one still room, for eggs, games and special moments
  function showRoom(n) { cam = n * 64; lookT = 0; const w = wander.get(s.pid); if (w) { w.x = w.tx = n * 64 + 32; w.wait = 2; } }
  // Whoever a scene shows somewhere is still standing there when it ends.
  function place(p, x) { const w = wander.get(p.pid); if (w) { w.x = w.tx = x; w.wait = 1.5; } else wander.set(p.pid, { x, tx: x, wait: 1.5 }); }
  function settle() { const n = viewRoom(); cam = n * 64; lookT = 0; place(s, cam + 32); }
  const inBed = () => s.mode === 'sleep' || s.hurt > 0;
  const blanket = (x, w) => inked(s.own.bed ? 'purple' : 'blue', () => { srect(x - w / 2, FLOOR - 4, w, 5, 2); srect(x - w / 2, FLOOR - 5, w, 1, 3); });
  // These happen wherever everybody already is, with no change of scene. In bed, so do meals and cuddles.
  const inPlace = () => !!act && (['cheer', 'sweep', 'change', 'evolve'].includes(act.k) || act.k === 'eat' && (act.f === 'potion' || inBed()) || act.k === 'cuddle' && inBed());
  const glad = () => !!act && (act.k === 'cheer' || act.k === 'cuddle'), jump = p => act && act.k === 'cheer' && !p.hurt ? Math.abs(Math.sin(T * 8 + p.pid)) * 4 : 0;
  const glow = p => !!act && act.k === 'evolve' && act.pid === p.pid && Math.floor(T * 10) % 2 === 1, chew = () => Math.floor(T * 6) % 2 ? 'open' : 'flat';
  const gladHearts = () => { for (let i = 0; i < 3; i++) heart(14 + i * 16, 20 - ((T * 10 + i * 7) % 14)); };
  const ring = (x, p) => { for (let i = 0; i < 12; i++) S(x + Math.cos(i / 2 + T) * p * 34, 26 + Math.sin(i / 2 + T) * p * 22, 3); };
  // What an in-place moment adds on top of the scene. x is where the pet is on the screen.
  function onTop(look, x) {
    const p = act.a / act.d; ox = 0;
    if (glad()) gladHearts();
    else if (act.k === 'eat') { const f = Art.food[act.f], n = Math.floor(p * 4), b = bodyOf(look).s, left = x - b.w / 2 - f.w - 1; spr({ ...f, d: f.d.map((v, i) => (i % f.w) > f.w - 1 - n * f.w / 4 ? 0 : v) }, left < 1 ? x + b.w / 2 + 1 : left, FLOOR - Math.round(b.h * .4) - f.h, { c: BY.food[act.f] }); }
    else if (act.k === 'sweep') { const bx = 64 - p * 70; srect(bx, 20, 2, 26, 3); srect(bx - 3, 40, 8, 5, 2); s.poops = s.poops.filter(q => q < cam + bx || q >= cam + 64); }
    else if (act.k === 'change') { const l = Math.round(x) - 12; srect(l, 14, 24, 31, 2); srect(l, 14, 24, 1, 3); srect(l, 14, 1, 31, 3); srect(l + 23, 14, 1, 31, 3); if (Math.floor(T * 6) % 2) S(l + 10, 10, 3); }
    else if (act.k === 'evolve') { const w = wander.get(act.pid); ring(w && !inBed() ? w.x - cam : 32, p); }
  }
  // Growing up while out and about happens right there on the path.
  function growOut() {
    const who = Sim.byId(s, act.pid) || s; ground(s.cur, 0); Sim.party(s).filter(p => p !== who).slice(0, 3).forEach((p, i) => pet(Sim.look(p, s), [54, 10, 46][i], FLOOR, { eye: 'happy', squash: Math.floor(T * 2 + i) % 2 }));
    ring(32, act.a / act.d); pet(Sim.look(who, s), 32, FLOOR, { eye: 'happy', white: glow(who) });
  }
  // Everyone else in the house, drawn behind (mate, then the big ones) or in front (little ones).
  const lying = (lk, x, y) => { const P = bodyOf(lk).s; x = Math.round(x); tf = (X, Y) => [x + (y - Y) - P.h / 2, y - P.w / 2 + (X - x) + 2]; pet(lk, x, y, { eye: 'x', mouth: 'flat', noWeapon: 1, noShadow: 1 }); tf = null; };
  const others = () => Sim.everyone(s).filter(p => p !== s);
  const guests = () => s.visit && s.mode === 'home' ? s.visit.ids.map(i => Sim.palOf(s, i)).filter(Boolean).map(f => f.p) : [], here = () => [...Sim.folks(s), ...guests()], anyId = i => here().find(p => p.pid === i);
  const faceOf = p => { const w = Sim.worst(p), v = w ? p.em[w] : 0; return v < 50 ? (Sim.joy(s, p) < 25 ? ['open', 'sad'] : null) : w === 'angry' || w === 'jealous' ? ['mad', 'flat'] : w === 'grief' ? ['closed', 'sad'] : ['open', 'sad']; }; // feelings show on the face
  const wander = new Map(), everyoneAt = p => { const i = Sim.folks(s).indexOf(p); return i < 0 ? 1 + p.pid % 7 : i % 8; };
  // Everybody potters around the whole house: walk somewhere, look about, move on. Nature's call comes first.
  function walkTo(p, dt, slow = 1) {
    const end = Sim.rooms(s) * 64; let w = wander.get(p.pid); if (!w) { const x = 20 + (p.pid * 29) % 40; wander.set(p.pid, w = { x, tx: x, wait: Math.random() * 3 }); }
    if (p.going > 0) { // one at a time: the first in line sits, the rest queue beside the tub and their turn waits
      const at = Sim.folks(s).filter(q => q.going > 0).sort((a, b) => a.pid - b.pid).indexOf(p); w.tx = LOO - at * 13; w.wait = 0;
      if (at) p.going = Math.max(p.going, 8); else if (Math.abs(w.x - LOO) < 1.5) p.going = Math.min(p.going, 4); else p.going = Math.max(p.going, 5);
    }
    else if (chatting(p)) { const left = chat.side || (chat.side = (wander.get(chat.a.pid) || w).x <= (wander.get(chat.b.pid) || w).x ? chat.a.pid : chat.b.pid); w.tx = chat.at + (left === p.pid ? -10 : 10); w.wait = 1; }
    const d = w.tx - w.x, v = (p.going > 0 ? 26 : p.lvl < 5 ? 9 : 14) * slow * dt; w.moving = slow > 0 && Math.abs(d) > .5;
    if (w.moving) w.x += Math.sign(d) * Math.min(Math.abs(d), v);
    else if ((w.wait -= dt) <= 0) { const here = Math.floor(w.x / 64), n = Math.random() < .45 ? here : clamp(here + (Math.random() < .5 ? -1 : 1) * (Math.random() < .3 ? 2 : 1), 0, Sim.rooms(s) - 1); w.tx = clamp(n * 64 + 11 + Math.random() * 42, 11, end - 11); w.wait = 1.5 + Math.random() * 4; }
    return w.x;
  }
  const seated = p => p.going > 0 && Math.abs((wander.get(p.pid) || { x: 0 }).x - LOO) < 1.5;
  const DEEP = [0, -.7, .5, -.35, .75, .2, -.55, .6], depth = p => { const d = DEEP[everyoneAt(p)]; return FLOOR + Math.round(d * (d > 0 ? FRONT : FLOOR + 1 - HZ)); };
  const pooY = x => FLOOR + Math.round(((x * 7) % 10) / 10 * FRONT * .8);
  function crowd(xs, o, who = s) {
    Sim.folks(s).filter(p => p !== who).slice(0, xs.length).forEach((p, i) => {
      place(p, cam + xs[i]); const h = p.hurt; pet(Sim.look(p, s), xs[i], FLOOR - (o.jump && !h ? Math.abs(Math.sin(T * 8 + i + 1)) * 4 : 0), { squash: !o.jump && Math.floor(T * 2 + i) % 2, noWeapon: 1, white: glow(p), ...o, ...(h ? { eye: h === 1 ? 'x' : 'open', mouth: 'sad' } : {}) });
      if (h) spr(Art.plaster, xs[i] - 4, FLOOR - 9, { c: 'bone' });
    });
  }
  // One dancer. Four moves of a bar each: side steps, spins, jumps, then a low shimmy that ends in a pose.
  function dancer(look, x, gy, beat, i) {
    const b = beat % 16, bar = b >> 2, f = b % 1, side = (Math.floor(b) + i) % 2 ? 1 : -1, hopU = Math.sin(f * Math.PI); let dx = 0, dy = 0, sx = 1, sy = 1, lean = 0, eye = 'happy', mouth = 'smile';
    if (bar === 0) { const e = Math.sin((b + i) * Math.PI / 1); dx = Math.sin((b / 2 + i) * Math.PI) * 6; lean = e * 4; dy = hopU * 2; sy = 1 - (1 - hopU) * .08; }
    else if (bar === 1) { sx = Math.cos(b * Math.PI * (i % 2 ? -1 : 1)); dy = Math.abs(Math.sin(b * Math.PI / 2)) * 4; if (sx < 0) eye = mouth = 'none'; sx = Math.sign(sx || 1) * Math.max(.22, Math.abs(sx)); }
    else if (bar === 2) { dy = hopU * 10; lean = side * 5 * hopU; sy = f < .12 || f > .9 ? .82 : 1; mouth = 'open'; }
    else { const q = Math.min(1, (b - 12) / 3); if (b < 15) { sy = .72 + .1 * Math.sin(b * Math.PI * 4); lean = Math.sin(b * Math.PI * 4 + i) * 3; eye = 'closed'; dx = Math.sin(b * Math.PI) * 3 * q; } else { lean = (i % 2 ? -1 : 1) * 5; dy = 3 * hopU; mouth = 'open'; } }
    if (era() >= 3) shadow(x + dx, gy + 1, bodyOf(look).s.w * (1 - dy * .03));
    const h = bodyOf(look).s.h; tf = (X, Y) => { const up = gy - Y; return [x + dx + (X - x) * sx + lean * Math.max(0, up) / h, gy - up * sy - dy]; };
    pet(look, x, gy, { eye, mouth, noWeapon: 1, noShadow: 1 }); tf = null;
  }
  function danceScene(look, a) {
    const beat = Math.min(31.9, a * 2), cols = ['pink', 'gold', 'ice', 'green', 'purple', 'orange'], n = Math.floor(beat);
    if (era() >= 2) for (let i = 0; i < 2; i++) { const top = 14 + i * 36, to = 32 + Math.sin(beat * .8 + i * 3) * 22; inked(cols[(n + i * 2) % 6], () => { for (let y = -OY; y <= FLOOR; y++) { const q = (y + OY) / (FLOOR + OY), c = top + (to - top) * q, w = 1 + q * 9; for (let x = c - w; x < c + w; x++) if ((Math.round(x) + y) % 2) S(x, y, 1); } }); }
    for (let y = HZ + 2, r1 = 0; y < SH - OY; y += 4, r1++) for (let x = 0; x < 8; x++) if ((x + r1 + n) % 2) inked(cols[(x + r1 * 2 + n) % 6], () => srect(x * 8, y, 7, 3, 2));
    const crew = [[s, 32, FLOOR], ...[...others().filter(p => !p.egg && !p.hurt), ...guests()].slice(0, 5).map((p, i) => [p, [51, 13, 44, 22, 57][i], FLOOR + Math.round([-.5, -.5, .8, .8, .3][i] * (i < 2 ? FLOOR + 1 - HZ : FRONT))])].sort((p, q) => p[2] - q[2]);
    crew.forEach(([p, x, y]) => { place(p, x); dancer(p === s ? look : Sim.look(p, s), x, y, beat, p === s ? 0 : p.pid); });
    spr(Art.goods.music, 2, HZ - 9 - (beat % 1 < .3 ? 1 : 0), { c: BY.goods.music });
    for (let i = 0; i < 5; i++) { const q = (beat * .22 + i / 5) % 1, x = 8 + q * 46 + Math.sin(q * 9 + i) * 4, y = HZ - 12 - q * (24 + OY * .7); inked(cols[i], () => { srect(x + 2, y - 5, 1, 5, 3); srect(x, y - 1, 3, 2, era() ? 2 : 3); S(x + 3, y - 4, 3); }); }
  }
  // The funeral. Everyone walks up to the graveyard, lowers the coffin, lays flowers, watches the spirit leave and walks home.
  function startFuneral() {
    const last = s.mode === 'dead', kin = last ? [] : [s, ...others().filter(p => !p.egg && p.hurt !== 1)], crew = [...kin, ...Sim.pals(s).map(f => f.p)].slice(0, 6);
    act = { k: 'funeral', a: 0, d: 14, l: s.rites.slice(), crew, cue: 0, say: '' }; fx = []; lootShow = null; lookT = 0; if (!last) snd.door();
  }
  function endFuneral() {
    act = null; Sim.mourned(s); msgT = 0; save(); if (s.mode === 'dead') return;
    cam = lookT = 0; snd.door(); [...Sim.folks(s), ...guests()].forEach((p, i) => { place(p, 6 + i * 3); const w = wander.get(p.pid); w.tx = 20 + (i * 17) % 34; }); // back in through the front door
  }
  function funeral() {
    const a = act.a, L = act.l, n = L.length, crew = act.crew, names = n > 1 && scr === 'dead' ? 'dear ones' : L.map(q => q.n).join(' and '), one = L[0], C = [[.2, 'bell', `Goodbye, ${names}`], [1.9, 'bell'], [3.2, 'drag', n > 1 ? 'Together to the end' : `${one.h < 48 ? one.h + ' hours' : Math.round(one.h / 24) + ' days'}, ${one.k} win${one.k === 1 ? '' : 's'}`], [5, 'rustle'], [6.2, 'rustle', crew.length ? 'Everyone lays flowers' : 'The wind brings flowers'], [7.4, 'rustle'], [9, 'sweet', `Rest well, ${names}`], [12, 'bell']];
    while (act.cue < C.length && a >= C[act.cue][0]) { const c = C[act.cue++]; snd[c[1]](); if (c[2]) { act.say = c[2]; if (scr === 'main') say(c[2], 5); } if (act.cue === 4 && crew.length) sayAs(crew[0], 'sad', { at: .4 }); }
    ox = 0; night = false; setScene('zone', 3); hills('hill3', 5, 12, 5); line();
    const old = s.past.slice(0, Math.max(0, s.past.length - n)).slice(-4); old.forEach((p, i) => spr(Art.grave, [-3, 51, 7, 41][i], HZ - 15 + (i >> 1), { c: 'stone', ghost: 1 }));
    const at = i => 32 + Math.round((i - (n - 1) / 2) * 17), walk = Math.min(1, a / 3), gone = Math.max(0, a - 12) / 2, up = clamp((a - 9) / 3, 0, 1), top = FLOOR + 2;
    const mourner = (p, i) => {
      const to = [n > 1 ? 7 : 13, n > 1 ? 57 : 51, 2, 62, 23, 41][i], y = i > 3 ? HZ + 1 : FLOOR + (i > 1 ? -1 : 0), x = to - (1 - walk) * (to + 14 + i * 5) - gone * (to + 20), go = walk < 1 || gone > 0, right = i % 2 && !go || gone > 0, lk = Sim.look(p, s);
      (right ? mirror : pet)(lk, x, y - (go ? Math.floor(T * 6 + i) % 2 : 0), { noWeapon: 1, eye: go || up > 0 ? 'open' : 'closed', mouth: up > .3 ? 'smile' : 'sad', squash: !go && Math.floor(T * 1.5 + i) % 2 });
      if (!go && up === 0) inked('blue', () => S(x + (i % 2 ? -4 : 4), y - bodyOf(lk).s.h * .55 + (T * 9 + i * 4) % 9, 2));
    };
    crew.forEach((p, i) => { if (i > 3) mourner(p, i); });
    L.forEach((q, i) => {
      const x = at(i); spr(Art.grave, x - 8, HZ - 12, { c: 'stone' }); if (a < 6) inked('wood', () => srect(x - 8, top, 16, 1, 3)); // the open grave
      const drop = clamp((a - 3) / 2, 0, 1), cx = crew.length ? x - (1 - walk) * (x + 24) : x, y0 = Math.round(top - 13 + drop * 13);
      if (drop < 1) inked('wood', () => { for (let j = 0; j < 7; j++) if (y0 + j < top) { srect(cx - 7, y0 + j, 14, 1, j === 0 || j === 6 ? 3 : 2); S(cx - 7, y0 + j, 3); S(cx + 6, y0 + j, 3); } }), inked('gold', () => { if (y0 + 3 < top) { srect(cx - 2, y0 + 3, 4, 1, 1); if (y0 + 2 < top) S(cx - 1, y0 + 2, 1); } });
      const m = clamp(a - 5, 0, 1) * 3; inked('wood', () => { for (let j = 0; j < Math.round(m); j++) srect(x - 8 + j * 2, top - j, 16 - j * 4, 1, 2); });
      for (let f = 0; f < 4; f++) if (a > 6.2 + f * .7) { const X = x - 6 + f * 4, Y = top - 3 - f % 2 - Math.max(0, 1 - (a - 6.2 - f * .7) * 3) * 8; inked('green', () => S(X, Y + 2, 3)); inked(['pink', 'gold', 'red', 'white'][f], () => { srect(X - 1, Y, 3, 1, 2); S(X, Y - 1, 2); S(X, Y + 1, 2); S(X, Y, 1); }); }
    });
    crew.forEach((p, i) => { if (i < 4) mourner(p, i); });
    if (up > 0 && up < 1) L.forEach((q, i) => { // you can see it is them, with a halo, on their way up
      const x = at(i) + Math.round(Math.sin(T * 2 + i) * 2), y = Math.round(HZ - 12 - up * (34 + OY)), h = bodyOf(q.l).s.h; tf = (X, Y) => (Math.round(X) + Math.round(Y)) % 2 ? [X, Y] : [-99, -99]; pet(q.l, x, y, { eye: 'happy', mouth: 'smile', noWeapon: 1, noShadow: 1 }); tf = null;
      inked('gold', () => { srect(x - 3, y - h - 4, 6, 1, 2); srect(x - 3, y - h - 2, 6, 1, 2); S(x - 4, y - h - 3, 2); S(x + 3, y - h - 3, 2); for (let k = 0; k < 6; k++) heart2(x + Math.cos(k * 1.05 + T) * 14, y - h / 2 + Math.sin(k * 1.05 + T) * 14); });
    });
  }
  function dateScene() {
    const c = s.mode === 'meet' ? null : s.crush, p = s.mode === 'meet' ? s.meet : c.p, v = c ? c.n % 4 : 0, k = s.mode === 'meet' ? 1 - s.timer / 12 : 1 - s.timer / 120;
    let ya = 0, yb = 0; setScene('date', v); night = false;
    if (v === 0) { hills('hill0', 9, 12, 5); line(); spr(Art.prop[0], 3, FLOOR - 3, { c: 'green' }); if (c) { inked('red', () => { for (let i = 0; i < 24; i++) S(20 + i, FLOOR + 1 + i % 2, 2); }); spr(Art.food.cake, 27, FLOOR - 7, { c: 'pink' }); } drift(0); }
    else if (v === 1) { line(); inked('wood', () => { srect(24, FLOOR - 8, 16, 2, 3); srect(31, FLOOR - 6, 2, 7, 3); }); spr(Art.food.stew, 27, FLOOR - 15, { c: 'red' }); inked('gold', () => { srect(31, -OY, 1, OY + 6, 3); srect(28, 6, 7, 3, 1); srect(28, 6, 7, 1, 3); }); }
    else if (v === 2) { line(); ya = Math.abs(Math.sin(T * 5)) * 4; yb = Math.abs(Math.cos(T * 5)) * 4; for (let i = 0; i < 8; i++) inked(['gold', 'pink', 'ice', 'green'][(i + Math.floor(T * 3)) % 4], () => srect(i * 8, FLOOR + 2, 7, 2, 2)); for (let i = 0; i < 3; i++) { const y = 20 - (T * 8 + i * 8) % 20; srect(14 + i * 17, y, 1, 5, 3); srect(12 + i * 17, y + 4, 2, 2, 3); } }
    else { inked('gold', () => { for (let i = 0; i < 18; i++) if (Math.floor(T * 2 + i * 1.7) % 5) S((i * 37) % 64, (i * 23) % (24 + OY) - OY, 2); }); spr(Art.goods.house, 50, 3, { c: 'purple' }); inked('gold', () => { srect(50, 3, 13, 12, 0); for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) if (x * x + y * y < 27) S(56 + x, 8 + y, (x === -2 && y === 1) || (x === 2 && y === -2) ? 2 : 1); }); line(); }
    const ax = s.mode === 'meet' ? Math.min(15, -6 + k * 60) : 14, bx = 64 - ax;
    pet(Sim.look(s, s), ax, FLOOR - ya, { eye: Math.floor(T) % 4 ? 'happy' : 'open', mouth: 'smile', noWeapon: 1, squash: Math.floor(T * 2) % 2 }); pet(Sim.look(p, s), bx, FLOOR - yb, { eye: Math.floor(T + 2) % 4 ? 'happy' : 'open', mouth: 'smile', noWeapon: 1, squash: Math.floor(T * 2 + 1) % 2 });
    if (s.gift && c) spr(Art.goods.flowers, 27, v === 1 ? 14 : 22, { c: 'pink' });
    if (k > .35 || c) for (let i = 0; i < 2; i++) heart(24 + i * 10 + Math.sin(T * 3 + i) * 2, 18 - (T * 6 + i * 8) % 16);
    tiny(s.name, 2, SY + 1, v === 3 && era() ? 1 : 3); const n = p.name; tiny(n, 126 - tinyw(n), SY + 1, v === 3 && era() ? 1 : 3);
  }
  const mirror = (lk, x, y, o) => { x = Math.round(x); tf = (X, Y) => [2 * x - X, Y]; pet(lk, x, y, o); tf = null; }; // faces left
  // ---------- out and about: everything that isn't fighting
  const DOING = { forage: 'Foraging for food', explore: 'Exploring a cave', chest: 'A treasure chest!', fish: 'Gone fishing', swim: 'Having a swim', sights: 'Enjoying the view', bugs: 'Chasing butterflies', picnic: 'Having a picnic' };
  function doScene(look) {
    const k = s.doing.k, a = s.doing.d - s.timer + clamp((Date.now() - s.t) / 1000, 0, .1), u = clamp(a / s.doing.d, 0, 1), pal = s.pal && Sim.palOf(s, s.pal), pack = [...(pal ? [pal.p] : []), ...Sim.party(s).slice(1)].slice(0, 3), walk = Math.floor(T * 6) % 2, idleO = i => ({ noWeapon: 1, squash: Math.floor(T * 1.5 + i * .4) % 2 });
    const gang = (xs, o = idleO, y = i => FLOOR + [-6, 3, -3][i]) => pack.forEach((p, i) => pet(Sim.look(p, s), xs[i], y(i), o(i))), z = s.cur % 8, bottom = SH - OY;
    const water = (x0, y0, x1 = 64) => { inked('blue', () => { for (let y = y0; y < bottom; y++) for (let x = Math.round(x0 - (y - y0) * .35); x < x1; x++) S(x, y, (x + Math.floor(T * 3) + y * 3) % 11 < 3 && (y - y0) % 3 === 1 ? 1 : 2); }); inked('white', () => { for (let x = x0; x < x1; x++) if ((x + Math.floor(T * 2)) % 5 < 3) S(x, y0, 1); }); };
    if (k === 'sights') {
      setScene('date', 1); hills('hill0', 40, 20, 8); hills('hill1', 10, 9, 5); line();
      if (era()) ['red', 'orange', 'gold', 'green', 'blue', 'purple'].forEach((c, i) => inked(c, () => { for (let q = 0; q < 90; q++) { const g = Math.PI * q / 90; if (q / 90 < u * 2) S(38 - Math.cos(g) * (27 - i), HZ - 10 - Math.sin(g) * (27 - i), 2); } }));
      else inked('gold', () => { for (let y = -7; y <= 7; y++) for (let x = -7; x <= 7; x++) if (x * x + y * y < 50) S(44 + x, 8 + y + u * 8, 1); });
      for (let i = 0; i < 2; i++) { const x = (T * 5 + i * 40) % 80 - 8, y = 4 + i * 7, w = Math.floor(T * 5 + i) % 2; S(x, y, 3); S(x - 1, y - w, 3); S(x + 1, y - w, 3); S(x - 2, y - w * 2, 3); S(x + 2, y - w * 2, 3); }
      gang([48, 30, 57], i => ({ ...idleO(i), eye: 'happy' })); pet(look, 15, FLOOR, { ...idleO(0), eye: 'happy', mouth: u > .3 ? 'open' : 'smile' }); return;
    }
    if (k === 'swim') {
      setScene('zone', z); hills('hill' + z, 0, 12, 5); drift(z); inked('gold', () => { for (let y = -5; y <= 5; y++) for (let x = -5; x <= 5; x++) if (x * x + y * y < 27) S(54 + x, 2 + y, 1); });
      const top = HZ - 2, sw = (i, sp, o) => 32 + Math.sin(T * sp + i * 2) * o, dip = i => Math.sin(T * 3 + i) * 1.5 + 6; if (u > .12) { water(0, top); gang([sw(1, .6, 22), sw(2, .5, 20), sw(3, .7, 24)], i => ({ noWeapon: 1, eye: 'happy', mouth: 'open', noShadow: 1 }), i => FLOOR + dip(i) - 4 + i * 2); pet(look, sw(0, .8, 18), FLOOR + dip(0) + 2, { noWeapon: 1, eye: 'happy', mouth: 'open', noShadow: 1 }); water(0, FLOOR - 1); }
      else { water(0, top); pet(look, 10 + u * 200, FLOOR - Math.sin(u / .12 * Math.PI) * 18, { noWeapon: 1, eye: 'happy', mouth: 'open', noShadow: 1 }); water(0, FLOOR - 1); }
      inked('white', () => { for (let i = 0; i < 9; i++) { const q = (T * 1.3 + i / 9) % 1; S(sw(0, .8, 18) + (i - 4) * 3, FLOOR - 2 - Math.sin(q * Math.PI) * (4 + i % 3 * 3), 1); } }); return;
    }
    ground(s.cur, k === 'explore' && u < .3 ? T * 18 : 0);
    if (k === 'chest') {
      const o = u > .62, near = Math.min(1, u / .25), x = 14 + near * 12, j = u > .25 && !o ? Math.sin(T * 30) * (Math.floor(T * 2) % 2) : 0;
      if (o && era()) inked('gold', () => { for (let i = 0; i < 9; i++) { const g = Math.PI * (i + .5) / 9; for (let d = 9; d < 9 + (u - .62) * 60; d++) if ((d + Math.floor(T * 14)) % 3) S(50 + Math.cos(g) * d, FLOOR - 8 - Math.sin(g) * d, 1); } });
      const sp = o ? Art.wild.open : Art.wild.chest; spr(sp, 42 + j, FLOOR - sp.h + 1, { c: 'wood' }); if (o) inked('gold', () => { for (let i = 0; i < 6; i++) { const q = (u - .62) * 5 + i * .13, h = Math.sin(Math.min(1, q % 1) * Math.PI) * 14; srect(43 + i * 2.6, FLOOR - 9 - h, 2, 2, 2); } });
      gang([8, 5, 16]); pet(look, x, FLOOR - (near < 1 ? walk : o ? Math.abs(Math.sin(T * 9)) * 4 : 0), { eye: o ? 'happy' : 'open', mouth: o ? 'open' : 'smile', noWeapon: 1, squash: j ? 1 : 0 });
    } else if (k === 'forage') {
      spr(Art.wild.bush, 42 + (Math.floor(T * 7) % 6 === 0 ? 1 : 0), FLOOR - 8, { c: 'green' }); inked('red', () => { for (const [x, y, n] of [[46, -4, .3], [52, -6, .5], [56, -3, .7], [49, -2, .85]]) if (u < n) srect(x, FLOOR + y, 2, 2, 2); else if (u < n + .1) { const q = (u - n) * 10; srect(x + (30 - x) * q, FLOOR + y - Math.sin(q * Math.PI) * 14, 2, 2, 2); } });
      const chew = [.4, .6, .8, .95].some(n => u > n && u < n + .07); gang([10, 6, 17]); pet(look, 28, FLOOR, { noWeapon: 1, squash: Math.floor(T * 3) % 2, mouth: chew && walk ? 'open' : 'smile', eye: chew ? 'happy' : 'open' });
    } else if (k === 'fish') {
      water(36, HZ + 1); gang([7, 5, 20]); const bite = u > .72 && u < .82, land = u >= .82, P = bodyOf(look), hx = 18 + P.hand[0] - P.s.w * 0, hy = FLOOR - P.s.h + 1 + P.hand[1], tx = 42, ty = hy - (land ? 18 : 11) + (bite ? 4 : 0), bx = 50, by = HZ + 6 + (bite ? 2 + Math.sin(T * 30) : Math.sin(T * 2.5));
      pet(look, 18, FLOOR, { noWeapon: 1, eye: land ? 'happy' : bite ? 'mad' : Math.floor(T / 2) % 3 ? 'open' : 'closed', mouth: bite || land ? 'open' : 'smile', squash: bite });
      const stroke = (x0, y0, x1, y1, t) => { const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1; for (let i = 0; i <= n; i++) S(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, t); }, rx = 24;
      inked('wood', () => { stroke(rx, FLOOR - 6, tx, ty, 3); stroke(rx, FLOOR - 7, tx - 1, ty - 1, 2); });
      if (!land) { stroke(tx, ty, bx, by - 2, 3); inked('red', () => srect(bx - 1, by - 2, 3, 2, 2)); inked('white', () => srect(bx - 1, by, 3, 1, 1)); if (bite) text('!', bx * 2 - 2, SB + (by - 14) * 2); }
      else { const q = clamp((u - .82) / .12, 0, 1), fx1 = bx + (tx - bx) * q, fy = by - Math.sin(q * Math.PI / 2) * (by - ty - 6); stroke(tx, ty, fx1 + 2, fy, 3); spr(Art.wild.fish, fx1 - 3, fy + (walk ? 1 : 0), { c: 'orange' }); inked('white', () => { for (let i = 0; i < 6; i++) S(bx + (i - 3) * 2 * (1 + q), by - Math.sin(Math.min(1, q + i * .05) * Math.PI) * 9, 1); }); }
    } else if (k === 'bugs') {
      const jump = Math.max(0, Math.sin(a * 2.6)), x = 22 + Math.sin(a * 1.3) * 10; for (let i = 0; i < 4; i++) { const bx = 36 + Math.sin(T * (.9 + i * .2) + i * 2) * 24, by = 14 + Math.cos(T * 1.4 + i * 1.7) * 8; if (i === 0 && u > .85) continue; spr(Art.wild.fly, bx, by + (Math.floor(T * 8 + i) % 2), { c: ['blue', 'pink', 'gold', 'purple'][i], flip: Math.floor(T * 8 + i) % 2 }); }
      gang([8, 54, 45], i => ({ noWeapon: 1, eye: 'happy', mouth: 'open' }), i => FLOOR + [-6, 2, -3][i] - Math.abs(Math.sin(T * 4 + i)) * 5); pet(look, x, FLOOR - jump * 12, { noWeapon: 1, eye: 'happy', mouth: 'open' });
      const nx = x + 10, ny = FLOOR - 14 - jump * 14; inked('wood', () => { for (let i = 0; i < 9; i++) S(nx - i * .4, ny + i + 4, 3); }); inked('white', () => { for (let g = 0; g < 14; g++) S(nx + Math.cos(g * .45) * 4, ny + Math.sin(g * .45) * 3, 3); srect(nx - 2, ny - 1, 5, 3, 1); });
    } else if (k === 'picnic') {
      inked('red', () => { for (let y = 0; y < 5; y++) for (let x = 0; x < 40; x++) S(12 + x - y, FLOOR + 1 + y, ((x >> 2) + (y >> 1)) % 2 ? 2 : 1); }); gang([54, 40, 6], i => ({ noWeapon: 1, eye: 'happy', mouth: Math.floor(T * 3 + i) % 2 ? 'open' : 'smile' }), i => FLOOR + [-2, -8, -5][i]);
      spr(Art.food.cake, 30, FLOOR - 5, { c: 'pink' }); if (u < .7) spr(Art.food.berry, 40, FLOOR - 3, { c: 'red' }); pet(look, 18, FLOOR, { noWeapon: 1, eye: Math.floor(T * 3) % 2 ? 'happy' : 'closed', mouth: walk ? 'open' : 'smile' }); if (u > .6) heart(17 + Math.sin(T * 2) * 3, FLOOR - 30 - (T * 5) % 8);
    } else if (k === 'explore') {
      const cv = u < .3 ? 0 : 1, q = clamp((u - .3) / .2, 0, 1), inside = u > .5 && u < .8, back = clamp((u - .8) / .2, 0, 1);
      if (cv) { inked('stone', () => { for (let y = -24; y <= 0; y++) for (let x = -20; x <= 20; x++) { const d = Math.hypot(x / 20, y / 24); if (d < 1) S(50 + x, FLOOR + 1 + y, d < .7 ? 3 : (x * 3 + y * 5) % 7 < 2 ? 3 : 2); } }); if (inside) for (let i = 0; i < 2; i++) if (Math.floor(T * 2 + i) % 5) inked('gold', () => { srect(43 + i * 9, FLOOR - 8 - i * 3, 2, 2, 1); srect(47 + i * 9, FLOOR - 8 - i * 3, 2, 2, 1); }); }
      if (!inside) { const x = !cv ? 24 : u < .5 ? 24 + q * 24 : 46 - back * 22; gang([x - 14, x - 20, x - 10], i => ({ noWeapon: 1 }), i => FLOOR + [-6, 2, -3][i] - (Math.floor(T * 6 + i) % 2)); pet(look, x, FLOOR - (back === 1 ? 0 : walk), { noWeapon: 1, eye: back ? 'happy' : 'open', mouth: back ? 'open' : 'smile' }); inked('gold', () => { srect(x + 9, FLOOR - 11, 3, 4, 1); S(x + 10, FLOOR - 13 - walk, 2); }); if (era()) inked('gold', () => { for (let i = 0; i < 12; i++) S(x + 10 + Math.cos(i * .52 + T) * 7, FLOOR - 9 + Math.sin(i * .52 + T) * 7, 1); }); }
    }
  }
  // Running into someone: a rival, a friend or a flirt. Love keeps its own scene.
  function metScene() {
    const p = s.meet, h = s.meetK, k = 1 - s.timer / 12, hate = h === 'hate', near = Math.min(hate ? 21 : 16, -8 + k * 70), shk = hate && k > .45 ? (Math.floor(T * 14) % 2 ? 1 : 0) : 0; ground(s.cur, 0);
    const o = i => hate ? { eye: 'mad', mouth: k > .45 && Math.floor(T * 3 + i) % 2 ? 'open' : 'flat', noWeapon: k < .7 } : { eye: Math.floor(T + i * 2) % 4 ? 'happy' : 'open', mouth: Math.floor(T * 3 + i) % 3 && k > .4 ? 'smile' : 'open', noWeapon: 1, squash: Math.floor(T * 2 + i) % 2 }, hop1 = k < .35 ? Math.floor(T * 6) % 2 : 0;
    pet(Sim.look(s, s), near + shk, FLOOR - hop1, o(0)); mirror(Sim.look(p, s), 64 - near - shk, FLOOR - hop1, o(1));
    if (k > .4) {
      if (hate) { inked('red', () => { for (const x of [near + 6, 64 - near - 6]) { const y = FLOOR - 30 - Math.floor(T * 4) % 2; for (const [a, b] of [[-2, -1], [-1, -1], [1, -1], [2, -1], [-2, 1], [-1, 1], [1, 1], [2, 1], [-1, -2], [1, -2], [-1, 2], [1, 2]]) S(x + a, y + b, 2); } }); if (era() && Math.floor(T * 5) % 2) bolt(near + 7, FLOOR - 14, 57 - near, FLOOR - 14, 'gold', 3); }
      else if (h === 'flirt') { heart(30 + Math.sin(T * 3) * 3, FLOOR - 26 - (T * 5) % 10); if (Math.floor(T) % 2) inked('pink', () => { srect(near + 3, FLOOR - 9, 2, 1, 2); srect(59 - near, FLOOR - 9, 2, 1, 2); }); }
      else { const who1 = Math.floor(T / 1.5) % 2, x = who1 ? 36 : 14, y = FLOOR - 36; inked('white', () => { srect(x, y, 15, 8, 3); srect(x + 1, y + 1, 13, 6, 1); srect(x + (who1 ? 11 : 3), y + 8, 2, 2, 3); }); for (let i = 0; i < 3; i++) if (Math.floor(T * 4) % 4 > i) srect(x + 3 + i * 4, y + 3, 2, 2, 3); }
    }
    tiny(s.name, 2, SY + 1); tiny(p.name, 126 - tinyw(p.name), SY + 1);
  }
  const heart2 = (x, y) => { S(x, y - 1, 2); S(x, y + 1, 2); S(x - 1, y, 2); S(x + 1, y, 2); S(x, y, 1); }; // a little star
  function fight(f, look, rep) {
    const e = f.e; if (e.rob) { const keep = cam; cam = 0; house(); cam = keep; ox = 0; } else ground(e.T, 0);
    const sp = e.riv ? bodyOf(e.riv).s : e.mim ? Art.wild.mimic : e.boss ? Art.boss[e.T % 8] : Art.foe[Sim.ZONES[e.T % 8].e[e.i]], bob = Math.floor(T * 2) % 2;
    const al = f.al || [], lag = rep ? replay.acc : clamp((Date.now() - s.t) / 1000, 0, .1), ready = q => f.end || q.hp <= 0 || q.shy ? 9 : Math.max(0, q.cd - lag), wu = q => Math.min(.4, .5 / (1 + q.speed)),
      prog = (q, i) => lungeP[i] > 0 && lungeP[i] < LUNGE ? 1 - lungeP[i] / LUNGE * .5 : ready(q) < wu(q) ? (1 - ready(q) / wu(q)) * .499 : -1,
      jab = i => lungeP[i] > 0 ? Math.sin(lungeP[i] / LUNGE * Math.PI) * 5 : 0, moves = [], le = lungeE > 0 ? Math.sin(lungeE / .22 * Math.PI) * 6 : 0;
    const wob = e.wind > 0 ? (Math.floor(T * 16) % 2 ? 1 : -1) + 2 : 0;
    const P = bodyOf(look).s;
    if (e.gang) e.gang.slice(1).forEach((l, i) => { const n = e.gang.length, up = e.hp / e.max > (i + 1) / n; if (up) mirror(l, 55 - i * 5, FLOOR - 9 - i * 5, { squash: Math.floor(T * 2 + i) % 2, eye: 'mad', mouth: Math.floor(T * 3 + i) % 3 ? 'flat' : 'open' }); else if (f.end !== 'win') lying(l, 53 - i * 8, FLOOR + 3); });
    if (e.riv) { if (f.end !== 'win' || Math.floor(T * 12) % 2) mirror(e.riv, 60 - sp.w / 2 - le, FLOOR - (le ? 2 : 0), { squash: !bob, eye: f.end === 'win' ? 'x' : 'mad', mouth: le ? 'open' : 'flat', white: flashE > 0 }); }
    else if (f.end !== 'win' || Math.floor(T * 12) % 2) spr(sp, 63 - sp.w - (e.boss ? 0 : 4) - le + wob, FLOOR - sp.h + 1 + (e.boss ? 0 : bob * -1) + (e.boss && bob && !wob ? 1 : 0), { white: flashE > 0, c: e.mim ? 'wood' : e.boss ? BY.boss[e.T % 8] : BY.foe[Sim.ZONES[e.T % 8].e[e.i]] });
    const tx = 63 - sp.w / 2 - (e.boss ? 0 : 4), ty = FLOOR - sp.h / 2;
    const one = (q, lk, i, x, y) => { const u = lk.weapon == null ? -1 : prog(q, i), L = bodyOf(lk); if (u >= 0 && lk.weapon === 4) y -= Math.sin(Math.min(1, u * 1.9) * Math.PI) * 14; if (u >= 0) moves.push(() => strike(lk, u, x + jab(i) + L.hand[0] - 2, y - L.s.h + 1 + L.hand[1], tx, ty, { ...(u >= .5 ? hitInfo[i] : {}), ally: i > 0 }));
      pet(lk, x + jab(i), y, { squash: (bob + i) % 2 && !jab(i), eye: q.hp <= 0 || q.shy ? 'x' : q.hp / q.max < .25 ? 'x' : 'mad', mouth: q.hp <= 0 ? 'sad' : lungeP[i] > 0 ? 'open' : 'flat', noWeapon: q.hp <= 0 || u >= 0, white: flashP[i] > 0 || superT > 0 && Math.floor(T * 14) % 2 }); };
    // the family crowds in behind the leader, clear of the foe
    if (al[2]) one(al[2], al[2].look, 3, 17, FLOOR - 13);
    if (al[0]) one(al[0], al[0].look, 1, 6, FLOOR - 7);
    one(f.p, look, 0, al.length ? 20 : 3 + P.w / 2, FLOOR);
    if (al[1]) one(al[1], al[1].look, 2, 6, FLOOR + 2);
    moves.reverse().forEach(m => m());
    if (zapT > 0) { bolt(tx - 4, -OY, tx, ty, 'gold', 5); burst(tx, ty, 9, 8, 'gold'); }
    if (stunT > 0 && !f.end) inked('gold', () => { for (let i = 0; i < 3; i++) { const a = T * 7 + i * 2.1; heart2(tx + Math.cos(a) * 9, FLOOR - sp.h - 2 + Math.sin(a) * 2); } });
    if (f.e.burnT > 0 || f.burnT > 0) inked('orange', () => { for (let i = 0; i < 3; i++) S(48 + i * 4, FLOOR - 4 - (T * 14 + i * 5) % 14, 2); });
    // fine overlay: names, bars
    const nm = e.n; tiny(nm, 126 - tinyw(nm), SY + 1); bar(66, SY + 8, 60, 6, e.hp / e.max, 'sRed');
    tiny(rep ? replay.look.name || 'REPLAY' : s.name, 2, SY + 1); bar(2, SY + 8, 50, 6, f.p.hp / f.p.max); bar(2, SY + 15, 50, 4, f.rage / 100, 'sGold'); al.forEach((q, i) => bar(2 + i * 17, SY + 20, 16, 4, q.hp / q.max));
    if (f.rage >= 100) tiny('SUPER!', 54, SY + 15); else if (e.wind > 0 && Math.floor(T * 8) % 2) text('!!', 88, SY + 18);
  }
  const need3 = () => { const a = []; if (s.mode === 'egg') return a; if (s.fed < 25) a.push('feed'); if (s.clean < 25 || s.soiled || s.poops.length > 2 || s.bodies.length) a.push('wash'); if (s.sick || Sim.needsNurse(s)) a.push('nurse'); if (s.rest < 15 && s.mode === 'home') a.push('bed'); if (s.mood < 25) a.push('play'); if (Sim.folks(s).some(upset)) a.push('feel'); return a; }, upset = p => { const w = Sim.worst(p); return w && p.em[w] >= 50 && !(s.visit && w === 'lonely'); };
  function mood3() { if (s.hurt === 1) return ['x', 'sad']; if (s.sick) return ['closed', 'sad']; if (Math.min(s.fed, s.clean, s.mood) < 20) return ['open', 'sad']; const fc = faceOf(s); if (fc) return fc; return [Math.floor(T * 2) % 9 === 0 ? 'closed' : 'open', 'smile']; }

  function homeScene(dt) {
    if (act && act.k === 'funeral') return funeral();
    const look = Sim.look(s, s), live = inPlace(), bed = inBed(), still = act && !live || game || bed;
    if (still) {
      const m = act && !live ? { eat: 1, dance: 0, ball: s.house > 1 ? 4 : 0, haul: 0 }[act.k] : game && game.k === 'bath' ? 2 : undefined, n = m !== undefined ? m : bed ? bedroom() : viewRoom(), w = wander.get(s.pid);
      if (viewRoom() !== n || cam % 64) showRoom(n); if (!w || Math.floor(w.x / 64) !== n) place(s, n * 64 + 32); room(); ox = -cam;
    } else {
      const at = clamp(Math.floor(walkTo(s, dt, live ? 0 : s.sick ? .4 : 1) / 64), 0, Sim.rooms(s) - 1), to = ((lookT -= dt) > 0 ? look2 : at) * 64; cam += (to - cam) * Math.min(1, dt * 5); if (Math.abs(to - cam) < .6) cam = to; house();
    }
    others().filter(p => p.egg).forEach((p, i) => pet(Sim.look(p, s), 9 + i * 13 + (Math.floor(T * 2 + i) % 6 === 0 ? 1 : 0), FLOOR));
    s.poops.forEach((x, i) => { const FLOOR = pooY(x); spr(Art.poop, x, FLOOR - 5, { c: 'poo' }); const w = Math.floor(T * 3 + i) % 4; S(x + 1 + (w % 2), FLOOR - 8 - (w >> 1), 2); S(x + 5 - (w % 2), FLOOR - 9 - (w >> 1), 2); }); if (still) ox = 0;
    let [eye, mouth] = mood3(), y = FLOOR, x = 32, sq = Math.floor(T * 2) % 2;
    if (act && !live) {
      if (act.k === 'dance') return danceScene(look, act.a);
      const a = act, p = a.a / a.d, who = a.pid && Sim.byId(s, a.pid) || s, lk = who === s ? look : Sim.look(who, s); x = 32;
      if (['eat', 'cuddle', 'ball'].includes(a.k) && others().length) { crowd([53, 45, 57, 40, 50], a.k === 'eat' ? { eye: 'open', mouth: Math.floor(T * 6 + 1) % 2 ? 'open' : 'flat' } : { eye: 'happy', jump: 1 }); x = a.k === 'eat' ? 28 : 24; }
      if (a.k === 'eat') { const f = Art.food[a.f], n = Math.floor(p * 4); mouth = Math.floor(T * 6) % 2 ? 'open' : 'flat'; const c = { ...f, d: f.d.map((v, i) => (i % f.w) > f.w - 1 - n * f.w / 4 ? 0 : v) }; spr(c, 6, FLOOR - f.h + 1, { c: BY.food[a.f] }); x = 28; }
      else if (a.k === 'ball') { eye = 'happy'; mouth = 'open'; spr(Art.goods.ball, 32 + Math.sin(T * 3) * 24 - 5, 26 - Math.abs(Math.cos(T * 3)) * 20, { c: 'red' }); }
      else if (a.k === 'haul') { const x0 = 44 - p * 62; for (const [i, l] of a.l.entries()) lying(l, x0 + 20 + i * 15, FLOOR + 2 - i); const by = s.hurt && others().find(q => !q.egg && !q.hurt && q.lvl >= 5) || s; pet(Sim.look(by, s), x0, FLOOR - Math.floor(T * 6) % 2, { eye: 'closed', mouth: 'flat', noWeapon: 1 }); if (a.how === 'phone') pet(a.cop, x0 + 24 + a.l.length * 15, FLOOR - 2 - Math.floor(T * 6 + 1) % 2, { eye: 'open', mouth: 'flat', noWeapon: 1 }); return; }
      else if (a.k === 'fix') { fixScene(a, who, lk, p); if (bed) blanket(who === s ? 17 : 47, 30); return; }
      else { eye = 'happy'; mouth = 'smile'; y = FLOOR - Math.abs(Math.sin(T * 8)) * 4; gladHearts(); }
      place(who, cam + x); pet(lk, x, y, { eye, mouth, squash: sq && y === FLOOR, noWeapon: 1 });
      return;
    }
    if (game) return gameScene(look, dt);
    if (s.mode === 'sleep') {
      const o = others().filter(p => !p.egg), sl = { eye: 'closed', mouth: 'flat', noWeapon: 1 }, wd = o.length ? 56 : 36;
      if (glad()) sl.mouth = 'smile'; else if (act && act.k === 'eat') sl.mouth = chew(); // still fast asleep, but it shows
      const tuck = (p, x, y, q) => { place(p, cam + x); pet(p === s ? look : Sim.look(p, s), x, y - jump(p) / 2, { ...sl, white: glow(p), squash: Math.floor(T + q) % 2 }); }, sx1 = o.length ? 19 : 32;
      if (o[0]) tuck(o[0], 45, FLOOR, .5); tuck(s, sx1, FLOOR, 0); o.slice(1, 5).forEach((p, i) => tuck(p, 32 + [0, -20, 20, -8][i], FLOOR + 2, i * .3));
      blanket(32, wd); if (live) onTop(look, sx1);
      night = !s.lights; if (s.sweet) for (let i = 0; i < 3; i++) heart(8 + i * 22, 26 - (T * 7 + i * 9) % 24);
      const z = Math.floor(T * 1.5) % 3; text('Z', 104 + z * 5, SB + 24 - z * 7, s.lights ? 3 : 0); if (z) text('z', 100, SB + 28, s.lights ? 3 : 0); return;
    }
    if (s.hurt) { // in bed, with the family gathered round; good news has them hopping beside it
      const ok = glad(), eat = live && act.k === 'eat'; pet(look, 32, FLOOR - (act && act.k === 'cheer' ? Math.abs(Math.sin(T * 8)) * 2 : 0), { eye: ok ? 'happy' : eat ? 'open' : eye, mouth: ok ? 'smile' : eat ? chew() : 'sad', white: glow(s), squash: !ok && Math.floor(T) % 2, noWeapon: 1 });
      blanket(32, 36); spr(Art.plaster, 28, FLOOR - 14, { c: 'bone' }); crowd([56, 8, 50], ok ? { eye: 'happy', mouth: 'smile', jump: act.k === 'cheer' } : { mouth: eat ? 'smile' : 'sad' }); if (live) onTop(look, 32); if (s.hurt === 1 && !live && Math.floor(T * 3) % 2) text('!', 62, SB + 6); return;
    }
    if (s.door) { const lk = s.door.p.look; inked('wood', () => { srect(1, FLOOR - 33, 19, 34, 3); srect(3, FLOOR - 31, 15, 32, 1); }); inked('ice', () => srect(3, FLOOR - 31, 15, 30, 1)); pet(lk, 10, FLOOR, { eye: Math.floor(T * 1.3) % 5 ? 'open' : 'closed', mouth: 'smile', noWeapon: 1, squash: Math.floor(T * 2) % 2 }); const g = { seller: Art.icon.bag, courier: Art.icon.bag }[s.door.k]; if (g) spr(Art.charm[2], 15, FLOOR - 6, { c: 'wood' }); if (Math.floor(T * 2) % 2) text('!', 20 - ox * 2, SB + FLOOR * 2 - 82); }
    // potter about
    const slow = s.sick ? .3 : 1, petX = wander.get(s.pid).x, gait = (p, y) => { const w = wander.get(p.pid); return y - (w && w.moving ? Math.floor(T * 7 + p.pid) % 2 : 0); }, sit = p => { const f = p === s ? FLOOR : depth(p); return seated(p) ? HZ - 1 : f; }, rest = [...others().filter(p => !p.egg), ...guests()], draw = p => { const fc = faceOf(p) || ['open', 'smile']; const h = p.hurt, x = walkTo(p, dt, live || h && !p.going ? 0 : 1), joy = glad() && !h && !seated(p); pet(Sim.look(p, s), x, gait(p, sit(p)) - (joy ? jump(p) : 0) - (hop > 0 ? Math.sin(hop / .5 * Math.PI) * 4 : 0), { eye: h === 1 ? 'x' : seated(p) ? 'closed' : hop > 0 || joy ? 'happy' : (Math.floor(T * 2) + p.pid * 3) % 11 ? fc[0] : 'closed', mouth: h ? 'sad' : hop > 0 || joy ? 'smile' : fc[1], white: glow(p), squash: !joy && Math.floor(T * 2 + p.pid) % 2, noWeapon: 1 }); if (h) spr(Art.plaster, x - 4, depth(p) - 9, { c: 'bone' }); };
    rest.sort((a, b) => depth(a) - depth(b)); const front = p => FRONT ? depth(p) > FLOOR : p.lvl < 5; rest.filter(p => !front(p)).forEach(draw);
    if (hop > 0) { y -= Math.sin(hop / .5 * Math.PI) * 6; eye = 'happy'; }
    y = gait(s, y - FLOOR + sit(s)); if (seated(s)) { eye = 'closed'; mouth = 'flat'; } else if (glad()) { eye = 'happy'; mouth = 'smile'; y -= jump(s); } else if (live && act.k === 'eat') mouth = chew();
    pet(look, petX, y, { eye, mouth, white: glow(s), squash: sq && hop <= 0 && !glad(), noWeapon: seated(s) });
    for (const p of Sim.folks(s)) if (seated(p)) for (let i = 0; i < 2; i++) S(LOO + 9 + i * 3, HZ - 14 - (T * 6 + i * 4) % 9, 2);
    rest.filter(front).forEach(draw); s.bodies.forEach((b, i) => lying(b.l, b.x + 4, FLOOR + Math.round(FRONT * .6) + i % 2)); // sprawled right at the front
    if (s.soiled || s.clean < 20) for (let i = 0; i < 3; i++) S(petX - 10 + i * 10, FLOOR - 24 + (Math.floor(T * 4) + i) % 3, 3);
    if (s.sick && Math.floor(T * 2) % 2) spr(Art.ghost, 50 - ox, 18, { ghost: 1 });
    if (chat && chat.met) { // hearts, or crossness, over whoever is talking
      const w = wander.get(chat.now), p = anyId(chat.now); if (w && p) { const y = (p === s ? FLOOR : depth(p)) - bodyOf(Sim.look(p, s)).s.h - 7; if (chat.sign === 'heart') heart(w.x - 2 + Math.sin(T * 3) * 2, y - (T * 5) % 6); else inked('red', () => { const X = w.x, Y = y - Math.floor(T * 5) % 2; for (const [a, b] of [[-2, -1], [-1, -1], [1, -1], [2, -1], [-2, 1], [-1, 1], [1, 1], [2, 1], [-1, -2], [1, -2], [-1, 2], [1, 2]]) S(X + a, Y + b, 2); }); }
    }
    if (calling && T < calling.end) { const w = wander.get(calling.pid), p = Sim.byId(s, calling.pid); if (w && p) { const X = Math.round((w.x - cam) * 2), Y = SB + (p === s ? FLOOR : depth(p)) * 2 - bodyOf(Sim.look(p, s)).s.h * 2 - 26 - Math.floor(T * 4) % 2; if (X > -8 && X < 136) { const x0 = clamp(X - 9, 1, 108); rect(x0, Y, 19, 17, 3); rect(x0 + 1, Y + 1, 17, 15, 0); rect(clamp(X, 4, 122), Y + 17, 3, 2, 3); fine(Art.icon[calling.icon], x0 + 4, Y + 3); } } }
    ox = 0; if (live) onTop(look, petX - cam); const v = viewRoom(), last = Sim.rooms(s) - 1, blink = Math.floor(T * 2) % 2; // peek next door
    if (v > 0) { text('<', 2, SB + 30); if (blink && s.poops.some(x => x < v * 64)) text('!', 9, SB + 30); } if (v < last) { text('>', 121, SB + 30); if (blink && s.poops.some(x => x >= (v + 1) * 64)) text('!', 116, SB + 30); }
  }
  // Acts out one remembered moment: who was there, where, and what it felt like.
  function tale(r, u) {
    const [a, b, c1, d1] = r.l, k = r.k, out = ['pal', 'row', 'peace', 'item', 'hurt', 'boss'].includes(k), bob = i => Math.floor(T * 2 + i) % 2, come = Math.min(1, u * 4), o = i => ({ noWeapon: 1, eye: 'happy', mouth: 'smile', squash: bob(i) });
    if (k === 'crush') { setScene('date', 0); hills('hill0', 9, 12, 5); line(); } else if (out) ground(r.z || 0, 0); else { const keep = cam; cam = 0; house(); cam = keep; ox = 0; }
    const up = (n = 2) => { for (let i = 0; i < n; i++) heart(24 + i * 10 + Math.sin(T * 3 + i) * 2, FLOOR - 30 - (T * 6 + i * 8) % 14); }, stars = (x, y) => { for (let i = 0; i < 7; i++) inked('gold', () => heart2(x + Math.cos(i * .9 + T * 2) * 15, y + Math.sin(i * .9 + T * 2) * 15)); };
    if (k === 'grow') { const w = u < .45 && Math.floor(T * 10) % 2; pet(a, 32, FLOOR - (u > .5 ? Math.abs(Math.sin(T * 7)) * 5 : 0), { ...o(0), white: w }); stars(32, FLOOR - 15); }
    else if (k === 'pass') { spr(Art.grave, 27, HZ - 14, { c: 'stone' }); spr(Art.ghost, 28, HZ - 22 - u * 26, { ghost: 1 }); const sad = { noWeapon: 1, eye: 'closed', mouth: 'sad' }; if (a) pet(a, 12, FLOOR, { ...sad, squash: bob(0) }); if (b) mirror(b, 52, FLOOR, { ...sad, squash: bob(1) }); if (c1) pet(c1, 32, FLOOR + 2, { ...sad, squash: bob(2) }); inked('blue', () => { for (const x of [16, 48]) S(x, FLOOR - 14 + (T * 12) % 12, 2); }); }
    else if (k === 'sick' || k === 'hurt') { pet(a, 32, FLOOR, { noWeapon: 1, eye: k === 'hurt' ? 'x' : 'closed', mouth: 'sad', squash: bob(0) }); if (k === 'hurt') spr(Art.plaster, 28, FLOOR - 14, { c: 'bone' }); else spr(Art.ghost, 44, FLOOR - 34 + Math.sin(T * 2) * 3, { ghost: 1 }); }
    else if (k === 'item') { pet(a, 32, FLOOR - Math.abs(Math.sin(T * 7)) * 4, { ...o(0), mouth: 'open' }); if (r.it) { stars(32, FLOOR - 36); spr(iconOf(r.it), 27, FLOOR - 42 + Math.sin(T * 4) * 2, { c: inkOf(r.it) }); } }
    else if (k === 'boss') { const won = !/ lost to /.test(r.m); pet(a, 32, FLOOR - (won ? Math.abs(Math.sin(T * 7)) * 5 : 0), won ? { ...o(0), noWeapon: 0, mouth: 'open' } : { eye: 'x', mouth: 'sad', noWeapon: 1 }); if (won) { stars(32, FLOOR - 34); spr(Art.cup, 30, FLOOR - 38, { c: 'gold' }); } }
    else if (k === 'row') { const s1 = Math.floor(T * 14) % 2; pet(a, 18 + s1, FLOOR, { noWeapon: 1, eye: 'mad', mouth: bob(0) ? 'open' : 'flat' }); mirror(b, 46 - s1, FLOOR, { noWeapon: 1, eye: 'mad', mouth: bob(1) ? 'open' : 'flat' }); inked('red', () => { for (const [i, j] of [[-3, -3], [-2, -2], [-1, -1], [0, 0], [1, 1], [2, 2], [3, 3], [3, -3], [2, -2], [1, -1], [-1, 1], [-2, 2], [-3, 3]]) srect(31 + i, FLOOR - 34 + j, 2, 1, 2); }); }
    else if (k === 'egg') { pet(a, 14, FLOOR, o(0)); if (b) mirror(b, 50, FLOOR, o(1)); pet({ stage: 'egg', fur: a.fur, trim: b ? b.fur : a.fur }, 32 + (Math.floor(T * 6) % 4 ? 0 : 1), FLOOR); up(); }
    else if (k === 'born') { const kid = b || a; if (b) { pet(a, 13, FLOOR, o(0)); if (c1) mirror(c1, 51, FLOOR, o(1)); } if (u < .35) pet({ stage: 'egg', fur: kid.fur, trim: kid.trim }, 32 + Math.floor(T * 12) % 2, FLOOR); else { pet({ ...kid, stage: 'baby', weapon: null, hat: null, armour: null }, 32, FLOOR - Math.abs(Math.sin(T * 7)) * 4, { ...o(2), mouth: 'open' }); up(); } }
    else if (k === 'leave') { pet(a, 14, FLOOR, { ...o(0), eye: 'open' }); if (b) pet(b, 32 + u * 42, FLOOR - Math.floor(T * 6) % 2, { noWeapon: 1, eye: 'happy' }); heart(20, FLOOR - 32 - (T * 5) % 8); }
    else if (k === 'law' || k === 'door' || k === 'rob') { const bad = /Fined|gave up|got away/.test(r.m); pet(a, 44, FLOOR, bad ? { noWeapon: 1, eye: 'open', mouth: 'sad', squash: bob(0) } : o(0)); if (b) pet(b, -8 + come * 24, FLOOR, { noWeapon: 1, eye: 'open', mouth: Math.floor(T * 4) % 2 ? 'open' : 'smile', squash: bob(1) }); if (k === 'law' && Math.floor(T * 4) % 2) inked(Math.floor(T * 4) % 4 > 1 ? 'red' : 'blue', () => srect(0, -OY, 64, 2, 2)); }
    else { pet(a, -8 + come * 25, FLOOR, o(0)); if (b) mirror(b, 72 - come * 25, FLOOR, o(1)); if (c1) mirror(c1, 58, FLOOR - 8, o(2)); if (d1) pet(d1, 32, FLOOR + 3, o(3)); if (u > .3 && k !== 'visit') up(k === 'mate' || k === 'crush' ? 3 : 1); }
  }
  function fixScene(a, who, lk, p) {
    const f = a.f, pal = a.pal && Sim.palOf(s, a.pal), other = pal ? pal.p : who !== s ? s : s.mate || others().find(q => !q.egg), B = other && Sim.look(other, s), two = !!B, x1 = two ? 17 : 32, x2 = 47, bob = Math.floor(T * 2) % 2, o = { noWeapon: 1, eye: 'happy', mouth: 'smile', squash: bob };
    place(who, cam + x1); if (two) place(other, cam + x2);
    if (f === 'pillow') {
      const u = (T * 1.6) % 2, back1 = u > 1, q = back1 ? 2 - u : u, hit = q > .85 && two; pet(lk, x1, FLOOR, { ...o, eye: q < .15 ? 'closed' : 'mad', mouth: 'open' }); if (two) mirror(B, x2, FLOOR, { ...o, eye: hit ? 'closed' : 'happy', mouth: 'open' });
      inked('white', () => { const x = x1 + 7 + q * (two ? x2 - x1 - 16 : 18), y = FLOOR - 14 - Math.sin(q * 3.14) * 14; srect(x - 1, y - 1, 11, 8, 3); srect(x, y, 9, 6, 1); for (let i = 0; i < 9; i++) { const t = (T * .5 + i / 9) % 1; S(8 + (i * 23) % 50 + Math.sin(T * 3 + i) * 2, FLOOR - 34 + t * 34, 2); } }); return;
    }
    if (f === 'candle') { spr(Art.grave, 27, HZ - 14, { c: 'stone' }); const e = { noWeapon: 1, eye: 'closed', mouth: 'flat', squash: bob }; pet(lk, 13, FLOOR, e); if (two) mirror(B, 51, FLOOR, e); inked('bone', () => srect(31, FLOOR - 7, 3, 8, 1)); inked('gold', () => { srect(31, FLOOR - 11 - bob, 3, 3 + bob, 2); S(32, FLOOR - 13 - bob, 2); for (let i = 0; i < 10; i++) S(32 + Math.cos(i * .63 + T) * 9, FLOOR - 10 + Math.sin(i * .63 + T) * 8, 1); }); return; }
    const near = f === 'hug' ? 6 * Math.min(1, p * 4) : 0; pet(lk, x1 + near, FLOOR, { ...o, eye: f === 'talk' && p < .5 ? 'open' : 'happy', mouth: f === 'talk' && Math.floor(T * 5) % 3 === 0 ? 'open' : f === 'tea' && p > .5 ? 'open' : 'smile' }); if (two) mirror(B, x2 - near, FLOOR, o);
    if (f === 'tea') for (const x of two ? [27, 33] : [42]) { inked('white', () => { srect(x, FLOOR - 9, 5, 5, 3); srect(x + 1, FLOOR - 8, 3, 3, 1); S(x + (x > 30 ? 5 : -1), FLOOR - 7, 3); }); for (let i = 0; i < 3; i++) S(x + 2 + Math.sin(T * 3 + i) * 1.2, FLOOR - 11 - (T * 5 + i * 3) % 9, 2); }
    else if (f === 'pep') for (let i = 0; i < 6; i++) inked('gold', () => heart2(x1 + Math.cos(i * 1.05 + T * 2) * 14, FLOOR - 15 + Math.sin(i * 1.05 + T * 2) * 14));
    else if (f === 'help') { spr(Art.food.stew, 28, FLOOR - 7, { c: 'red' }); heart(30, FLOOR - 26 - (T * 5) % 8); }
    else for (let i = 0; i < 2; i++) heart(26 + i * 8 + Math.sin(T * 3 + i) * 2, FLOOR - 28 - (T * 6 + i * 8) % 14);
  }
  function peek(d) { look2 = clamp(viewRoom() + d, 0, Sim.rooms(s) - 1); lookT = 9; snd.tick(); }
  const heart = (x, y) => inked('red', () => { for (const [a, b] of [[0, 0], [1, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [1, 2], [2, 2], [3, 2], [2, 3]]) S(x + a, y + b, era() ? 2 : 3); });
  // The pop-up when a dream turns sweet: it springs open with hearts circling it.
  function sweetPop() {
    const a = 4 - sweetT, g = calm ? 1 : Math.min(1, a * 4), w = Math.round(84 * g), h = Math.round(30 * g), x = 64 - (w >> 1), y = SB + 46 - (h >> 1);
    for (let i = 0; i < 10; i++) { const q = i / 10 * Math.PI * 2 + (calm ? 0 : a * .9), p = 1 + (calm ? 0 : Math.sin(a * 5 + i) * .06); heart(30 + Math.cos(q) * 27 * g * p, 21 + Math.sin(q) * 16 * g * p); }
    rect(x, y, w, h, 3); rect(x + 1, y + 1, w - 2, h - 2, 0); if (g === 1) { ctext('Sweet Dreams', y + 6); const t = 'REST X50'; tiny(t, 64 - tinyw(t) / 2, y + 19); }
  }
  function gameScene(look, dt) {
    const g = game; text('x', 119, SY + 2);
    if (g.k === 'bath') {
      g.p += dt * 3; if (g.p >= 100) return bathDone(); // it soaks clean slowly even if nobody scrubs
      const o = others().filter(p => !p.egg), ey = i => ({ eye: (g.p + i * 7) % 20 > 10 ? 'happy' : 'closed', noWeapon: 1 }), wd = o.length ? 56 : 40; o.slice(0, 3).forEach((p, i) => place(p, cam + [45, 32, 54][i])); if (o[0]) pet(Sim.look(o[0], s), 45, FLOOR - 3, ey(1)); pet(look, o.length ? 19 : 32, FLOOR - 3, ey(0)); o.slice(1, 3).forEach((p, i) => pet(Sim.look(p, s), 32 + i * 22, FLOOR - 1, ey(2 + i)));
      inked('ice', () => { srect(32 - wd / 2, FLOOR - 9, wd, 10, 3); srect(33 - wd / 2, FLOOR - 8, wd - 2, 8, 1); srect(34 - wd / 2, FLOOR - 7, wd - 4, 1, 2); });
      g.bub = g.bub.filter(b => (b.a += dt) < 1.4); ci = INK.ice; for (const b of g.bub) { const y = b.y - b.a * 22, x = b.x + Math.sin(b.a * 5) * 2; S(x, y - 1, 3); S(x, y + 1, 3); S(x - 1, y, 3); S(x + 1, y, 3); S(x, y, 1); } ci = 0;
      if (g.p < 70) for (let i = 0; i < 6 - g.p / 14; i++) srect(26 + i * 7 % 13, 24 + i * 5 % 11, 2, 1, 2);
      bar(20, SY + 4, 60, 7, g.p / 100, 'sBlue');
    } else if (g.k === 'dream') {
      if (s.mode !== 'sleep') { game = null; return; }
      if (s.sweet) { game = null; sweetT = 4; snd.sweet(); sayAs(s, 'flirt', { at: .5, vol: .6 }); msgT = 0; save(); return; }
      if (g.bad && s.dream >= 55) { g.bad = false; snd.win(); say('Now a good dream!', 2.5); } else if (!g.bad && s.dream < 5 && g.hit > 0) { g.bad = true; snd.wind(); say('It turned into a bad dream!', 2.5); }
      sc.fill(0); setScene(g.bad ? 'zone' : 'date', g.bad ? 6 : 2); // the room fades away
      inked(g.bad ? 'red' : 'gold', () => { for (let i = 0; i < 14; i++) if (Math.floor(T * 2 + i * 1.7) % 5) S((i * 37) % 64, 8 - OY + (i * 23) % (26 + OY), 2); });
      inked(g.bad ? 'hill6' : 'white', () => { for (let x = 0; x < SW; x++) { const y = Math.round(38 - Math.abs(Math.sin(x * .16 + 1)) * 5); srect(x, y, 1, SH - OY - y, 1); S(x, y, 2); } });
      g.hit -= dt; g.cd -= dt; g.nx -= dt;
      if (g.nx <= 0) { g.nx = (g.bad ? .85 : 1.15) + Math.random() * .4; const a = Math.PI * (1 + Math.random()), bad = Math.random() < .75; g.it.push({ bad, x: 32 + Math.cos(a) * 38, y: 31 + Math.sin(a) * (26 + Math.min(12, OY * .5)), v: 7 + Math.random() * 5, p: Math.random() * 6, kind: Math.floor(Math.random() * 2) }); }
      pet(look, 32, FLOOR, { eye: 'closed', mouth: g.hit > 0 ? 'sad' : s.dream >= 55 ? 'smile' : 'flat', squash: Math.floor(T) % 2, noWeapon: 1, white: g.hit > .3 });
      inked(s.own.bed ? 'purple' : 'blue', () => { srect(14, FLOOR - 4, 36, 5, 2); srect(14, FLOOR - 5, 36, 1, 3); });
      for (const o of g.it) {
        const dx = 32 - o.x, dy = 31 - o.y, d = Math.hypot(dx, dy); o.x += dx / d * o.v * dt; o.y += dy / d * o.v * dt; const wx = o.x + Math.sin(T * 4 + o.p), wy = o.y + Math.cos(T * 3 + o.p);
        if (o.bad) spr(Art.nasty, wx - 6, wy - 5, { c: 'purple' }); else if (o.kind === 0) spr(Art.sheep, wx - 6, wy - 4, { c: 'white', flip: dx < 0 }); else heart(wx - 2, wy - 2);
        if (d < 10) { o.gone = 1; if (o.bad) { Sim.soothe(s, -15); g.hit = .5; shake = .25; snd.hurt(); } else { Sim.soothe(s, 6); snd.loot(); } }
      }
      g.it = g.it.filter(o => !o.gone);
      g.pop = g.pop.filter(q => (q.a += dt) < .35); inked('gold', () => { for (const q of g.pop) for (let i = 0; i < 8; i++) S(q.x + Math.cos(i * .785) * q.a * 26, q.y + Math.sin(i * .785) * q.a * 26, 2); });
      bar(2, SY + 3, 62, 7, s.dream / 100, 'sPurple'); tiny('REST X' + Sim.dreamX(s).toFixed(0), 68, SY + 4);
    } else if (g.k === 'patch') {
      const who = Sim.byId(s, g.pid) || s, zz = s.mode === 'sleep'; pet(Sim.look(who, s), 32, FLOOR, { eye: who.hurt === 1 ? 'x' : zz ? 'closed' : 'open', mouth: who.hurt ? 'sad' : 'flat', noWeapon: 1 });
      crowd([56, 8, 50], zz ? { eye: 'closed', mouth: 'flat' } : { mouth: who.hurt ? 'sad' : 'smile' }, who); if (inBed()) blanket(32, 36);
      spots().forEach(([x, y], i) => { if (i < g.n) spr(Art.plaster, x - 4, y - 3, { c: 'bone' }); else if (i > g.n || Math.floor(T * 5) % 2) { S(x - 1, y - 1, 3); S(x + 1, y - 1, 3); S(x, y, 3); S(x - 1, y + 1, 3); S(x + 1, y + 1, 3); if (i === g.n) for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) S(x + a, y + b, 3); } });
    } else if (g.k === 'smash') {
      g.hit -= dt; if (g.hit <= 0) { if (g.r >= 5) return finish('str', g.sc / 5); g.m += dt * g.v * (1 + g.r * .3); }
      pet(look, 18, FLOOR, { eye: 'mad', mouth: g.hit > .4 ? 'open' : 'flat', swing: g.hit > .4 }); for (let i = 0; i < 5 - g.r; i++) spr(Art.rock, 44 + (i % 2), FLOOR - 6 - i * 6, { c: 'stone' });
      if (g.hit > .3 && g.q) for (let i = 0; i < 8; i++) S(48 + Math.cos(i) * (1 - g.hit) * 20, 30 + Math.sin(i) * (1 - g.hit) * 14, 3);
      rect(8, SY + 4, 74, 11, 3); rect(9, SY + 5, 72, 9, 0); inked('sGold', () => rect(Math.round(9 + 72 * .3), SY + 5, 29, 9, 2)); inked('sGreen', () => rect(9 + 72 * .43 | 0, SY + 5, 11, 9, 1)); rect(44, SY + 5, 1, 9, 3); rect(8 + Math.round(tri(g.m) * 71), SY + 2, 3, 15, 3);
      if (g.hit > 0) ctext(['Miss', 'Good', 'PERFECT'][g.q * 2], SY + 20, 3, 45);
    } else if (g.k === 'dodge') {
      g.t += dt; g.nx -= dt; g.hurt -= dt; if (g.nx <= 0) { g.nx = Math.max(.32, .85 - g.t * .025); g.rocks.push({ x: Math.random() < .45 ? g.x : Math.floor(Math.random() * 5), y: -6, f: Math.random() < .22 }); }
      const P = bodyOf(look).s, sc = P.h; g.px = g.px == null ? 32 : g.px + (8 + g.x * 12 - g.px) * Math.min(1, dt * 16);
      for (const r of g.rocks) { const o = r.y; r.y += dt * (26 + g.t * 1.4); if (!r.done && r.y > FLOOR - Math.min(sc, 16) && o < FLOOR - 4 && r.x === g.x) { r.done = 1; if (r.f) { g.fruit++; snd.loot(); r.y = 99; } else { g.lives--; g.hurt = .5; shake = .2; snd.hurt(); } } spr(r.f ? Art.food.berry : Art.rock, 4 + r.x * 12, r.y, { c: r.f ? 'red' : 'stone' }); }
      g.rocks = g.rocks.filter(r => r.y < FLOOR - 4); pet(look, g.px, FLOOR, { eye: g.hurt > 0 ? 'x' : 'open', mouth: 'open', noWeapon: 1, white: g.hurt > .3 });
      for (let i = 0; i < g.lives; i++) heart(1 + i * 6, 1); tiny(Math.max(0, Math.ceil(20 - g.t)) + '', 106, SY + 3);
      if (g.lives <= 0 || g.t >= 20) finish('agi', g.t / 20 * .85 + g.fruit * .06);
    } else if (g.k === 'echo') {
      g.t -= dt; g.litT -= dt; if (g.litT <= 0) g.lit = -1;
      if (g.show < g.seq.length && g.t <= 0) { g.lit = g.seq[g.show]; g.litT = .35; beep([[523, 0, .2], [659, 0, .2], [784, 0, .2]][g.lit]); g.show++; g.t = .55; }
      const mine = g.show >= g.seq.length && g.t <= 0.1; pet(look, 32, FLOOR - 16, { eye: mine ? 'open' : 'closed', mouth: g.lit >= 0 ? 'open' : 'smile', noWeapon: 1 });
      for (let i = 0; i < 3; i++) { const x = 3 + i * 21, on = g.lit === i; inked(['red', 'gold', 'blue'][i], () => { srect(x, 30, 16, 14, 3); srect(x + 1, 31, 14, 12, on ? 3 : 1); }); text('ABC'[i], (x + 6) * 2, SB + 70, on ? 0 : 3); }
      tiny(mine ? 'YOUR TURN' : 'WATCH', 2, SY + 2); tiny('ROUND ' + g.seq.length, 82, SY + 2);
    }
  }

  function hud() {
    const al = need3(), bl = Math.floor(T * 3) % 2;
    ALL.slice(0, 4).forEach((k, i) => { const x = i * BW, y = 162 + D, inv = sel === i || (k === 'care' && al.length && bl); if (inv) rect(x + 1, y, BW - 2, 20, 3); inked(BY.icon[k], () => fine(Art.icon[k], x + 11, y + 1, inv)); tiny(k, x + 16 - tinyw(k) / 2, y + 14, inv ? 0 : 3); });
    { const on = sel === 4; if (on) rect(W - 15, 0, 15, 14, 3); for (let i = 0; i < 3; i++) rect(W - 12, 3 + i * 3, 9, 2, on ? 0 : 3); rect(W - 16, 0, 1, 14, 3); }
    rect(0, 14, W, 1, 3); rect(0, 160 + D, W, 1, 3);
    const z = act && act.k === 'funeral' ? 'Graveyard' : s.mode === 'date' ? 'On a date' : s.mode === 'meet' ? (s.meetK === 'hate' ? 'Trouble' : 'Hello there') : s.fight && s.fight.e.rob ? 'Break-in!' : Sim.out(s) ? Sim.zoneName(s.cur) : s.mode === 'sleep' ? 'Asleep' : s.mode === 'egg' ? 'Egg' : s.hurt ? 'In bed' : ROOMS[viewRoom()]; tiny(replay && reelN ? `REPLAY ${reelN - reelQ.length} OF ${reelN}` : 'LV' + s.lvl + ' ' + z, 2, 5); const c = '$' + fmt(s.coins); tiny(c, W - 19 - tinyw(c), 5);
    const mx = Sim.stats(s).max, hp = s.fight ? s.fight.p.hp : s.hp; tiny('HP', 1, 127 + D); bar(11, 126 + D, 34, 7, hp / mx, hp / mx < .3 ? 'sRed' : 'sGreen'); const h = fmt(Math.min(hp, mx)); tiny(h, 63 - tinyw(h), 127 + D);
    { const j = Sim.joyAll(s), t = Math.round(j) + '%', x = 68, y = 125 + D; for (const [a, b] of [[2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [1, 1], [7, 1], [0, 2], [8, 2], [0, 3], [8, 3], [0, 4], [8, 4], [0, 5], [8, 5], [0, 6], [8, 6], [1, 7], [7, 7], [2, 8], [3, 8], [4, 8], [5, 8], [6, 8], [2, 3], [6, 3], ...(j >= 60 ? [[2, 5], [3, 6], [4, 6], [5, 6], [6, 5]] : j >= 35 ? [[3, 6], [4, 6], [5, 6]] : [[2, 6], [3, 5], [4, 5], [5, 5], [6, 6]])]) px(x + a, y + b, 3); bar(80, 126 + D, 29, 7, j / 100, 'sPink'); tiny(t, W - 1 - tinyw(t), 127 + D); }
    [['FED', s.fed, 'sOrange'], ['CLEAN', s.clean, 'sBlue'], ['FUN', s.mood, 'sPink'], ['REST', s.rest, 'sPurple'], ['LOO', s.loo, 'sGold']].forEach(([n, v, c], i) => { const x = colX(i) + 1, low = v < 25 && bl; tiny(n, x, 136 + D); if (!low) bar(x, 142 + D, 23, 5, v / 100, c); });
    const m = replay && replay.r ? replay.r.m : msgT > 0 ? msg : idle(), over = tw(m) - 124; if (over > 0) text(m, 2 - over * clamp(Math.abs((T * .4) % 2 - 1) * 1.6 - .3, 0, 1), 150 + D); else ctext(m, 150 + D);
  }
  function idle() {
    if (game) return HINT[game.k]; if (s.mode === 'egg') return 'Tap to keep it warm'; if (s.mode === 'date') return `On a date with ${s.crush.p.name}`; if (s.mode === 'meet') return s.meetK === 'hate' ? `${s.name} can't stand ${s.meet.name}` : s.meetK === 'flirt' ? `Flirting with ${s.meet.name}` : s.meetK === 'friend' ? `Chatting with ${s.meet.name}` : `${s.name} meets ${s.meet.name}...`; const mt = Sim.folks(s).find(p => p !== s && p.hurt === 1); if (mt && s.hurt !== 1) return `${mt.name} is ${mt.crit ? 'critical' : 'hurt'}: nurse ${him(mt)}!`; if (s.crit && !Sim.needsNurse(s)) return `Critical! Nurse again in ${Math.max(1, Math.ceil((s.bandage - s.t) / 60000))} min`; if (s.hurt === 1) return `Danger ${Math.round(s.peril)}%: nurse ${him(s)}!`; if (s.sick) return `${s.name} is ill`; if (s.peril > 0 && s.fed <= 0) return `Starving! Danger ${Math.round(s.peril)}%`;
    if (s.hurt === 2) return `Resting: ${Math.max(1, Math.ceil(s.heal / 60))} min`; if (s.mode === 'fight') return 'Tap to cheer!'; if (s.mode === 'walk') return s.wantBoss ? 'Heading for the boss' : `Exploring`; if (s.mode === 'do') return DOING[s.doing.k]; if (s.mode === 'back') return 'Heading home'; if (s.mode === 'sleep') return s.sweet ? 'Sweet dreams: rest x50' : 'Tap to guard the dream';
    if (s.door && !s.hurt) return s.door.k === 'police' ? 'The police want a word: tap!' : 'Someone is at the door: tap!'; if (s.bodies.length) return 'Bodies on the floor! Tap to clear up'; if (s.visit) return 'Friends are visiting!'; if (s.soiled) return `${(Sim.byId(s, s.soiler) || s).name} needs changing!`; if (s.going > 0) return `${s.name} ${seated(s) ? 'is on the toilet' : 'needs the toilet'}`; const u = Sim.unfit(s); if (u) return `${s.name} ${u}`; if (s.hp < Sim.stats(s).max * .85) return 'Resting up'; if (s.poops.length) { const n = Math.floor(s.poops[0] / 64); return s.poops.some(x => Math.floor(x / 64) === viewRoom()) ? 'Tap the mess to scoop it' : `Mess in the ${ROOMS[n].toLowerCase()}!`; } { const q = Sim.folks(s).find(upset); if (q) return `${q.name} feels ${Sim.FEEL[Sim.worst(q)][0].toLowerCase()}`; } return 'Getting ready to go out';
  }
  // Tap the level: everyone's experience for a few seconds.
  function xpDraw() {
    const F = Sim.folks(s).slice(0, 8), h = F.length * 13 + 5; rect(0, SY, W, h, 3); rect(1, SY, W - 2, h - 1, 0);
    F.forEach((p, i) => { const y = SY + 3 + i * 13, n = Sim.next(p.lvl), full = p.lvl >= Sim.capOf(s, p) && p.xp >= n - 1, t = full ? 'Max until older' : `${fmt(p.xp)}/${fmt(n)} XP`; tiny(`LV${p.lvl} ${p.name}`, 4, y); tiny(t, 124 - tinyw(t), y); bar(4, y + 6, 120, 5, full ? 1 : p.xp / n, 'sBlue'); });
  }
  function menuDraw() {
    const m = menu; let y = 16 - m.off; const inner = H - 16;
    m.rows.forEach((r, i) => {
      const h = RH(r); r.y = y;
      if (y > -30 && y < H) {
        const on = i === m.cur && r.go, c = on ? 0 : r.dim ? 2 : 3; if (on) rect(0, y, W, h - 1, 3);
        if (r.bar != null) { bar(4, y, 120, 8, r.bar, r.ink); }
        else {
          const ix = r.ic ? 18 : 4; if (r.ic) { if (on) rect(1, y + 1, 16, h - 3, 0); inked(r.ink || 0, () => fine(r.ic, 9 - (r.ic.w >> 1), y + Math.max(1, (h - r.ic.h) / 2 | 0))); }
          if (r.head) { rect(0, y + 8, W, 1, 3); }
          let l = r.l; const rt = r.right ? tw(r.right) + 6 : 0; while (l && ix + tw(l) > 124 - rt) l = l.slice(0, -1); text(l, ix, y + (r.txt ? 0 : r.sub ? 3 : 5), c); subs(r).forEach((q, n) => text(q, ix, y + 13 + n * 10, on ? 0 : 2));
          if (r.right) text(r.right, 124 - tw(r.right), y + (r.txt ? 0 : r.sub ? 3 : 5), c); if (r.alert && !on && Math.floor(T * 3) % 2) rect(0, y + 1, 2, h - 3, 3);
        }
      }
      y += h;
    });
    m.max = Math.max(0, y + m.off - H + 4); m.off = clamp(m.off, 0, m.max);
    inked('accent', () => rect(0, 0, W, 14, 3)); rect(0, 14, W, 1, 0); let t = m.err || m.title; while (tw(t) > 106) t = t.slice(0, -1); text(t, 4, 4, 0); text('x', 117, 3, 0);
    if (m.max) { const k = inner / (inner + m.max); rect(127, 16 + Math.round((inner - 2) * (m.off / (m.max + inner))), 1, Math.round(inner * k), 3); }
  }
  function deadDraw() {
    if (s.rites.length && !act) startFuneral(); if (act && act.k === 'funeral') { funeral(); ctext(act.say, 134 + D); return; }
    setScene('zone', 3); hills('hill3', 5, 12, 5); ctext(s.name, 6); ctext(`died ${Sim.how(s.why || 'old age')}`, 17); line(); (s.past || []).slice(0, -1).slice(-4).forEach((p, i) => spr(Art.grave, [2, 46, 12, 36][i], FLOOR - 16, { c: 'stone', ghost: 1 })); spr(Art.grave, 24, FLOOR - 12, { c: 'stone' }); spr(Art.ghost, 27 + Math.sin(T) * 8, 10 + Math.sin(T * 2) * 2);
    ctext(s.past && s.past.length > 1 ? `Generation${s.gen > 1 ? 's' : ''}: ${s.gen}, lives: ${s.past.length}` : `Level ${s.lvl}, lived ${Math.round((s.died - s.born) / 3600000)}h`, 128 + D); ctext(`${s.tot.kills} wins, ${s.tot.bosses} boss${s.tot.bosses === 1 ? '' : 'es'}`, 139 + D); rect(24, 154 + D, 80, 20, 3); ctext('New egg', 161 + D, 0);
  }

  // ---------- input
  function btn(i) { // 0 A, 1 B, 2 C
    wakeAudio(); if (!s) return;
    if (scr === 'dead') { if (i === 1) { if (!act) naming(); else if (act.a > 1) endFuneral(); } return; }
    if (scr === 'menu') {
      const m = menu; if (i === 2) return back();
      const gos = m.rows.map((r, j) => r.go ? j : -1).filter(j => j >= 0);
      if (i === 0) { snd.tick(); if (!gos.length) { m.off = m.off >= m.max ? 0 : m.off + 80; return; } const n = gos.indexOf(m.cur); const wrapAt = n === gos.length - 1; m.cur = gos[(n + 1) % gos.length]; const r = m.rows[m.cur], b = r.y + m.off; if (wrapAt) m.off = 0; if (b - m.off + RH(r) > H - 4) m.off = b + RH(r) - H + 4; else if (b - m.off < 16) m.off = b - 16; if (n < 0) m.off = 0; }
      else { const r = m.rows[m.cur]; m.err = ''; if (r && r.go) r.go(); else back(); } return;
    }
    if (replay) { if (i === 2) reelQ = []; endReplay(); return; }
    if (game) {
      const g = game; if (g.k === 'echo') return echoPress(i); if (g.k === 'dodge' && i !== 1) { g.x = clamp(g.x + (i ? 1 : -1), 0, 4); return snd.tick(); }
      if (i === 2) { game = null; return snd.tick(); } if (g.k === 'smash') smashHit(); if (g.k === 'bath') { scrub(6); snd.tick(); } if (g.k === 'patch') patch(); if (g.k === 'dream' && i === 1 && g.cd <= 0) { g.cd = .35; const o = dreamNear(32, 31, 28); if (o) dreamPop(o); } return;
    }
    if (i === 0) { sel = (sel + 1) % ALL.length; snd.tick(); } else if (i === 2) { sel = -1; snd.tick(); } else if (sel >= 0) choose(sel); else poke();
  }
  function poke(px0) {
    if (s.mode === 'sleep') return newGame('dream');
    if (s.mode === 'egg') { s.timer -= 1; shake = .15; return snd.tick(); }
    if (s.mode === 'fight') { if (Sim.cheer(s.fight)) { beep([1600, 0, .025]); float(20 + Math.random() * 16, SB + 38, '*'); } return; }
    if (s.mode === 'home' && !act && !s.hurt) { if (hop <= 0) { hop = .5; const at = p => { const w = wander.get(p.pid); return w ? Math.abs(w.x - (px0 == null ? wander.get(s.pid).x : px0)) : 99; }, p = here().sort((a, b) => at(a) - at(b))[0]; if (!sayAs(p, p.hurt || s.sick ? 'sad' : p.lvl < 5 ? any(['coo', 'giggle']) : any(['happy', 'giggle', 'ask', 'chat']))) beep([1300, 0, .04], [1700, .05, .05]); calling = null; s.mood = Math.min(100, s.mood + .3); } }
  }
  let drag = null, rub = null;
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
  cv.addEventListener('pointerdown', e => {
    wakeAudio(); touched = T; if (!s) return; const [x, y] = pos(e); try { cv.setPointerCapture(e.pointerId); } catch { } rub = [x, y]; drag = { x, y, y0: y, moved: 0, off: menu ? menu.off : 0, fresh: scr };
    if (scr !== 'main') return;
    if (replay) { if (y < SY) reelQ = []; endReplay(); return; }
    if (game && (y < SY || y > 159 + D || (x > 112 && y < SY + 14 && y >= SY))) { game = null; msgT = 0; snd.tick(); if (y <= 159 + D) return; }
    if (game) { const g = game, a = x / 2, b = (y - SB) / 2; if (g.k === 'bath') { scrub(5); snd.tick(); } else if (g.k === 'dream') { const o = dreamNear(a, b, 8); if (o) dreamPop(o); } else if (g.k === 'smash') smashHit(); else if (g.k === 'dodge') { g.x = clamp(g.x + (x > W / 2 ? 1 : -1), 0, 4); snd.tick(); } else if (g.k === 'echo') { if (b > 26 && b < 50) echoPress(clamp(Math.floor(a / 21.4), 0, 2)); } else if (g.k === 'patch') { const [u, v] = spots()[g.n]; if (Math.hypot(u - a, v - b) < 8) patch(); } return; }
    if (act) { if (act.k === 'dance' && act.a > .5) act = null; else if (act.k === 'funeral' && act.a > 1) endFuneral(); return; }
    if (xpT > 0) { xpT = 0; if (y < SY + 4 && x < 72) return snd.tick(); } else if (y < SY + 4 && x < 72 && s.mode !== 'egg') { xpT = 6; return snd.tick(); }
    if (y > 159 + D) return choose(clamp(x / BW | 0, 0, 3)); if (y < SY + 4 && x > W - 22) return choose(4); sel = -1;
    if (y >= 122 + D && y < 134 + D && x > 64) return show('feel');
    if (y >= 134 + D && y < 149 + D) return show(['feed', 'wash', 'play', 'bed', 'wash'][clamp(x / CW | 0, 0, 4)]);
    if (y >= SY && y < SY + SH * 2) { if (s.mode === 'home') { if (!s.hurt && (x < 13 || x > 114) && y > SB + 12 && y < SB + 56 && (x < 13 ? viewRoom() > 0 : viewRoom() < Sim.rooms(s) - 1)) return peek(x < 13 ? -1 : 1); const a = x / 2 + cam, b = (y - SB) / 2, near = s.bodies.some(p => Math.abs(p.x + 4 - a) < 12 && b > FLOOR - 8) && !s.hurt; if (s.door && !s.hurt && a < 24) return open(M.door); if (near) return open(M.bodies); const i = s.poops.findIndex(p => a >= p - 3 && a <= p + 9 && b > pooY(p) - 13 && b < pooY(p) + 5); if (i >= 0) { s.poops.splice(i, 1); s.clean = Math.min(100, s.clean + 2); s.mood = Math.min(100, s.mood + 1); snd.ok(); say(s.poops.length ? `Scooped! ${s.poops.length} left` : 'All clean!'); return save(); } } poke(x / 2 + cam); }
  });
  cv.addEventListener('pointermove', e => {
    if (!s) return; const [x, y] = pos(e), d = rub ? Math.hypot(x - rub[0], y - rub[1]) : 0; rub = [x, y];
    if (game && game.k === 'bath' && y > SY && y < SY + SH * 2) scrub(Math.min(d, 20) * .16); // rubbing works with or without the button held
    if (!drag) return;
    drag.moved = Math.max(drag.moved, Math.abs(y - drag.y0)); if (scr === 'menu' && drag.moved > 4) menu.off = clamp(drag.off + drag.y0 - y, 0, menu.max || 0); drag.x = x; drag.y = y;
  });
  const up = e => {
    if (!drag) return; const d = drag; drag = null; if (e.type === 'pointercancel' || d.moved > 4) return; const [x, y] = pos(e);
    if (scr === 'dead') { if (act) { if (act.a > 1) endFuneral(); } else if (y > 148 + D) naming(); return; }
    if (scr === 'menu' && d.menu !== menu) { if (y < 15) { if (x > 100) back(); return; } const i = menu.rows.findIndex(r => y >= r.y && y < r.y + RH(r)); if (i >= 0 && menu.rows[i].go) { menu.cur = i; menu.err = ''; menu.rows[i].go(); } }
  };
  // A tap that opened a menu must not also press the row that appears under the finger.
  cv.addEventListener('pointerup', e => { if (drag && drag.fresh !== scr) { drag = null; return; } up(e); }); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { if (menu) menu.off = clamp(menu.off + e.deltaY * .2, 0, menu.max || 0); }, { passive: true });
  addEventListener('keydown', e => { if (document.getElementById('namer').open || e.repeat || e.ctrlKey || e.metaKey) return; const i = { a: 0, ArrowLeft: 0, ArrowDown: 0, b: 1, ' ': 1, Enter: 1, ArrowRight: game && game.k === 'dodge' ? 2 : 0, c: 2, Escape: 2, Backspace: 2 }[e.key]; if (i == null) return; e.preventDefault(); if (document.activeElement) document.activeElement.blur(); btn(i); });

  // ---------- naming and starting
  const dlg = document.getElementById('namer'), nm = document.getElementById('nm'), sexBox = document.getElementById('nmSex'); let renaming = null;
  const pickedSex = () => dlg.querySelector('input[name=sex]:checked').value, rname = () => { const a = Sim.NAMES[renaming ? renaming.sex : pickedSex()]; nm.value = a[Math.floor(Math.random() * a.length)]; };
  sexBox.addEventListener('change', () => rname());
  function naming(p) { renaming = p || null; sexBox.hidden = !!p; document.getElementById('nmLabel').textContent = p ? 'New name' : 'Name your egg'; document.getElementById('nmOk').textContent = p ? 'Save' : 'Start'; if (p) nm.value = p.name; else { dlg.querySelectorAll('input[name=sex]')[Math.random() < .5 ? 0 : 1].checked = true; rname(); } if (!dlg.open) dlg.showModal(); document.getElementById('nmOk').focus(); }
  document.getElementById('nmRand').onclick = rname;
  dlg.addEventListener('cancel', e => { if (!renaming && (!s || s.mode === 'dead')) e.preventDefault(); });
  dlg.querySelector('form').addEventListener('submit', () => {
    wakeAudio(); const name = nm.value.replace(/[^\x20-\x7e]/g, '').trim().slice(0, 10);
    if (renaming) { if (name) renaming.name = name; renaming = null; save(); if (menu) refresh(); return; }
    s = Sim.create(name || 'Biff', Date.now(), pickedSex()); wander.clear(); chat = null; cam = lookT = 0; askSex = false; who = 0; wave = null; fx = []; killReel(); act = game = lootShow = null; msgT = 0; home(); save();
    if (!meta.help) { meta.help = true; saveMeta(); open(M.help); } if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
  });

  // ---------- coming back after time away
  function catchUp() {
    const now = Date.now(), gap = now - s.t; if (gap < 5 * 60000 || s.mode === 'dead') { Sim.advance(s, now, false, onEvQuiet); return; }
    killReel(); game = act = null; fx = [];
    const b = { ...s.tot, lvl: s.lvl, pid: s.pid }, since = s.t, was = s.name; Sim.advance(s, now, false, null); save();
    if (s.mode === 'dead') { bury(); return; } syncGraves();
    const h = gap / 3600000, d = k => s.tot[k] - b[k], L = (l, r) => ({ l, right: '' + r, txt: 1 });
    const rows = [...Tx(`${was} got on with things for ${h < 1 ? Math.round(gap / 60000) + ' minutes' : h < 48 ? h.toFixed(h < 10 ? 1 : 0) + ' hours' : Math.round(h / 24) + ' days'}.`), { l: '', txt: 1 }, L('Fights won', d('kills')), L('Other adventures', d('did')), L('Bosses beaten', d('bosses')), ...(s.pid === b.pid ? [L('Levels gained', s.lvl - b.lvl)] : []), L('Items found', d('items')), L('Coins earned', '$' + fmt(d('coins')))];
    if (d('downs')) rows.push(L('Badly hurt', d('downs')));
    const tales = s.reel.filter(r => r.t > since), again = () => open(() => ({ title: 'Welcome back', rows }), false);
    if (tales.length) rows.push({ l: 'What happened', txt: 1, head: 1 }, ...(tales.length > 1 ? [R('Watch it all', () => playReel(tales, again), { sub: `${tales.length} moments` })] : []), ...tales.map(taleRow(again)));
    if (s.post.length) rows.push(R('Post', () => open(M.post), { sub: `${s.post.length} to read` }));
    const al = need3().map(k => ({ feed: 'Everyone is hungry', wash: s.bodies.length ? 'There are bodies on the floor!' : s.soiled ? `${s.name} needs changing` : 'Time for a wash', nurse: s.sick ? `${s.name} is ill` : `${(Sim.folks(s).find(p => p.hurt === 1) || s).name} is badly hurt`, play: `${s.name} is bored`, feel: (q => q ? `${q.name} feels ${Sim.FEEL[Sim.worst(q)][0].toLowerCase()}` : '')(Sim.folks(s).find(upset)), bed: `${s.name} is worn out` })[k]); if (al.length) rows.push({ l: 'Needs you', txt: 1, head: 1 }, ...al.flatMap(l => Tx(l)));
    rows.push({ l: '', txt: 1 }, R('Say hello', () => { home(); poke(); })); stack = []; open(() => ({ title: 'Welcome back', rows }), false); al.length ? snd.call() : snd.ok();
  }
  const onEvQuiet = e => { if (e.k === 'dead') bury(); };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { stopTune(); save(); }
    else if (s) { const o = load(KEY, null); if (o && o.t > s.t) s = Sim.migrate(o); if (s.mode === 'dead') scr = 'dead'; else catchUp(); last = 0; }
  });
  addEventListener('pagehide', save); setInterval(() => { if (!document.hidden) save(); }, 10000);

  // ---------- frame
  let k = 1, grid = null;
  function size() {
    // Always fill the height. Narrow windows also fill the width; wide ones centre the screen.
    const dpr = window.devicePixelRatio || 1, box = document.getElementById('screen').getBoundingClientRect(), pw = box.width * dpr, ph = box.height * dpr, slim = pw / W < ph / 182;
    k = Math.max(1, Math.floor(slim ? pw / W : ph / 182)); const z = slim && dpr >= 2 ? pw / (W * k) : 1; // sharp screens hide a tiny stretch to the very edge
    const h = Math.max(182, Math.floor(ph / (k * z))); if (h !== H || !buf) layout(h);
    cv.width = W * k; cv.height = H * k; cv.style.width = W * k * z / dpr + 'px'; cv.style.height = H * k * z / dpr + 'px';
    grid = null; if (k > 2) { const c = document.createElement('canvas'); c.width = c.height = k; const g = c.getContext('2d'); g.fillStyle = 'rgba(190,204,166,.32)'; g.fillRect(k - 1, 0, 1, k); g.fillRect(0, k - 1, k, 1); grid = cx.createPattern(c, 'repeat'); }
  }
  addEventListener('resize', size);
  const LV = [0, 0, .42, 1]; let dressed = -1;
  // the page around the game wears the same colours
  function dress() { if (dressed === uiTurn) return; dressed = uiTurn; const css = c => `rgb(${c.map(Math.round)})`, d = document.documentElement.style; d.setProperty('--lcd', css(ui[0])); d.setProperty('--ink', css(ui[3])); document.querySelector('meta[name=theme-color]').content = css(ui[0]); }
  const lcd = GREY, rgb = [0, 0, 0];
  const code = (x, y) => { x = x < 0 ? 0 : x > 63 ? 63 : x; y = y < 0 ? 0 : y >= SH ? SH - 1 : y; const i = y * SW + x, t = sc[i]; return t ? t | scC[i] << 2 : 0; };
  // Scale2x: rounds off the corners of chunky pixels, so the same sprites gain finer edges.
  function finer(cx0, cy0, rx, by) { const P = code(cx0, cy0), h = code(cx0 + (rx ? 1 : -1), cy0), H2 = code(cx0 + (rx ? -1 : 1), cy0), v = code(cx0, cy0 + (by ? 1 : -1)), V2 = code(cx0, cy0 + (by ? -1 : 1)); return h === v && h !== V2 && v !== H2 && h !== P ? clamp(cy0 + (by ? 1 : -1), 0, SH - 1) * SW + cx0 : cy0 * SW + cx0; }
  const inScene = y => scene && y >= SY && y < SY + SH * 2;
  function colour(E, x, y) {
    const i = y * W + x, on = inScene(y) && !mask[i]; let t = 0, k = 0, sh = 0;
    if (on) { let q = ((y - SY) >> 1) * SW + (x >> 1); if (E >= 3) q = finer(x >> 1, (y - SY) >> 1, x & 1, (y - SY) & 1); t = sc[q]; k = scC[q]; sh = scS[q]; } else t = buf[i];
    if (!on) { const c = ui[t > 3 ? 4 : t], q = (t - 4) * 9 + 3; for (let n = 0; n < 3; n++) { rgb[n] = t > 3 ? Ink.pal[q + n] * c[n] / 255 : c[n]; if (t > 3 && E < 2) rgb[n] = (rgb[n] + ui[2][n]) / 2; } return; }
    if (E === 0) { const c = lcd[night && on ? 3 - t : t]; rgb[0] = c[0]; rgb[1] = c[1]; rgb[2] = c[2]; return; }
    if (t === 0) { const v = (y - SY) / ((HZ + OY) * 2), a = scene.top, b = scene.bot, m = E >= 3 ? v : .6; if (v >= 1) { const g = E >= 3 ? 1.08 - (y - SY - (HZ + OY) * 2) * .008 : 1; for (let n = 0; n < 3; n++) rgb[n] = scene.floor[n] * g; } else for (let n = 0; n < 3; n++) rgb[n] = a[n] + (b[n] - a[n]) * m; }
    else { const p = k * 9 + (t - 1) * 3, g = E >= 3 && t < 3 ? 1 + sh : 1; for (let n = 0; n < 3; n++) rgb[n] = Math.min(255, Ink.pal[p + n] * g); }
    if (night && on) { rgb[0] *= .36; rgb[1] *= .4; rgb[2] *= .62; }
    if (E === 1) { const c = lcd[night && on ? 3 - t : t]; for (let n = 0; n < 3; n++) rgb[n] = rgb[n] * .5 + c[n] * .5; }
  }
  function flush(dt) {
    dress(); const E = era(); if (E || wave) return flushColour(dt, E);
    if (scene) for (let y = 0; y < SH * 2; y++) for (let x = 0; x < W; x++) { const i = (y + SY) * W + x; if (!mask[i]) { const t = sc[(y >> 1) * SW + (x >> 1)]; buf[i] = night ? 3 - t : t; } }
    const e = Math.min(1, dt * 26); for (let i = 0; i < cur.length; i++) { const c = cur[i] += (LV[buf[i]] - cur[i]) * e, j = i * 4; img.data[j] = 24; img.data[j + 1] = 34; img.data[j + 2] = 30; img.data[j + 3] = 10 + c * 240; }
    sx.putImageData(img, 0, 0); cx.imageSmoothingEnabled = false; cx.globalAlpha = 1; cx.fillStyle = '#bccaa3'; cx.fillRect(0, 0, cv.width, cv.height);
    cx.globalAlpha = .18; cx.drawImage(small, k * .4, k * .6, cv.width, cv.height); cx.globalAlpha = 1; cx.drawImage(small, 0, 0, cv.width, cv.height); if (grid) { cx.fillStyle = grid; cx.fillRect(0, 0, cv.width, cv.height); }
  }
  function flushColour(dt, E) {
    const e = Math.min(1, dt * (E < 2 ? 26 : 60)), w = wave; if (w && (w.r += dt * 75) > 175) wave = null;
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) {
      let edge = false; if (w) { const d = Math.hypot(x - 64, y - 90); edge = inScene(y) && !mask[i] && Math.abs(d - w.r) < 2.5; colour(d < w.r ? w.to : w.from, x, y); } else colour(E, x, y);
      const a = i * 3, j = i * 4; for (let n = 0; n < 3; n++) { cur3[a + n] += (rgb[n] - cur3[a + n]) * e; img.data[j + n] = edge ? 255 : cur3[a + n]; } img.data[j + 3] = 255;
    }
    sx.putImageData(img, 0, 0); cx.imageSmoothingEnabled = false; cx.globalAlpha = 1; cx.drawImage(small, 0, 0, cv.width, cv.height);
    if (grid && E < 3) { cx.fillStyle = grid; cx.globalAlpha = E < 2 ? .7 : .3; cx.fillRect(0, 0, cv.width, cv.height); cx.globalAlpha = 1; }
  }
  function frame(ms) {
    requestAnimationFrame(frame); const dt = last ? Math.min(.1, (ms - last) / 1000) : .016; last = ms; T += dt; buf.fill(0); mask.fill(0); sc.fill(0); scene = null; night = false; ci = 0; ps = 0; ox = 0; tf = null;
    if (!s) { ctext('Scrapling', 60); const i = Math.floor(T * 4) % 2; setScene('house', 0); shx = i; spr(Art.pets.egg.s, 26, 26); shx = 0; tintUi(dt); return flush(dt); }
    if (Date.now() - s.t > 5 * 60000 && s.mode !== 'dead') catchUp(); else Sim.advance(s, Date.now(), busy(), onEv);
    msgT -= dt; shake -= dt; for (let i = 0; i < 4; i++) { flashP[i] -= dt; lungeP[i] -= dt; } flashE -= dt; lungeE -= dt; hop -= dt; superT -= dt; zapT -= dt; stunT -= dt; sweetT -= dt; winding -= dt;
    if (tune && !(act && act.k === 'dance')) { stopTune(); talk.clear(); } if (!s.t || s.mode === 'dead') chat = null; else talkFamily(dt); ambience(dt);
    if (act && (act.a += dt) > act.d) { if (act.k === 'funeral') endFuneral(); else { if (act.k === 'sweep') { s.poops = []; s.mood = Math.min(100, s.mood + 3); save(); } if (act.k === 'eat' && act.f === 'potion') { act = { k: 'cheer', a: 0, d: 2 }; if (!s.hurt) sayAs(s, 'happy'); } else act = null; } }
    if (replay && replay.vig) { if ((replay.a += dt) > replay.d) endReplay(); }
    else if (replay) { const f = replay.f; replay.acc += dt * (replay.v || 1); while (replay && replay.acc > Sim.STEP) { replay.acc -= Sim.STEP; Sim.stepFight(f, e => onEv(e, true)); } if (f.end && (replay.end += dt) > 2) endReplay(); }
    if (scr === 'main' && !game && !act && !replay && !dlg.open) {
      if (askSex) { askSex = false; const set = x => () => { s.sex = x; snd.ok(); home(); save(); }; open(() => ({ title: 'Boy or girl?', rows: [...Tx(`Is ${s.name} a boy or a girl?`), R('Girl', set('f')), R('Boy', set('m'))] })); }
      else if (!wave && s.seen < s.era) { wave = { from: era(), to: s.seen + 1, r: 0 }; s.seen++; s.view = null; snd.level(); say(`Discovered: ${Sim.ERA[s.seen].n}!`, 7); save(); }
      else if (s.rites.length && s.mode === 'home' && !inBed() && !s.door && !s.bodies.length) startFuneral();
    }
    if (scr === 'menu') menuDraw(); else if (scr === 'dead') deadDraw();
    else {
      shx = shake > 0 && !calm ? Math.floor(T * 30) % 2 * 2 - 1 : 0; const look = Sim.look(s, s), cut = act && act.k !== 'cheer';
      if (replay && replay.vig) tale(replay.vig, replay.a / replay.d); else if (replay) fight(replay.f, replay.look, true);
      else if (s.mode === 'egg') { showRoom(0); room(); pet({ stage: 'egg', fur: s.fur, trim: s.dna.trim }, 32 + (Math.floor(T * (s.timer < 8 ? 10 : 2)) % 2), FLOOR); inked('gold', () => { for (let i = 0; i < 7; i++) { S(20 + i * 4, FLOOR, 2); S(22 + i * 4, FLOOR - 1, 2); } }); bar(34, SB + 32, 60, 6, 1 - s.timer / (s.gen > 1 ? 60 : 25), 'sGold'); }
      else if (act && act.k === 'evolve' && Sim.out(s)) growOut();
      else if (s.mode === 'fight') fight(s.fight, look);
      else if (s.mode === 'do' && !cut) doScene(look);
      else if (s.mode === 'meet' && s.meetK !== 'love' && !cut) metScene();
      else if ((s.mode === 'date' || s.mode === 'meet') && !cut) dateScene();
      else if (Sim.out(s) && !cut) {
        const mv = s.mode === 'walk' || s.mode === 'back', pack = Sim.party(s).slice(1), hd = pack.length ? 40 : 3 + bodyOf(look).s.w / 2 + (mv ? 6 : 0);
        const trail = (sg, o) => pack.forEach((p, i) => pet(Sim.look(p, s), 32 + sg * [10, 20, 27][i] - (sg < 0 ? 2 : 0), FLOOR - (mv ? Math.floor(T * 6 + i + 1) % 2 : Math.abs(Math.sin(T * 8 + i + 1)) * 4), o));
        if (s.mode === 'back') { ground(s.cur, -T * 24); trail(1, {}); pet(look, pack.length ? 20 : 32, FLOOR - (Math.floor(T * 6) % 2), { eye: s.hurt ? 'x' : 'open', mouth: s.hurt ? 'sad' : 'flat' }); }
        else { ground(s.cur, mv ? T * 18 : 0); trail(-1, { eye: mv ? 'open' : 'happy' }); const j = mv ? Math.floor(T * 6) % 2 : Math.abs(Math.sin(T * 8)) * 4; pet(look, hd, FLOOR - j, { eye: mv ? 'open' : 'happy' }); if (s.mode === 'walk' && s.wantBoss && Math.floor(T * 4) % 2) ctext('WARNING', SB + 30, 3, 88); }
      } else homeScene(dt);
      if (act && act.k === 'cheer' && Sim.out(s) && !replay) { ox = 0; gladHearts(); }
      if (sweetT > 0 && s.mode === 'sleep' && !game) { night = false; sweetPop(); }
      if (lootShow && scr === 'main' && !replay) { lootShow.a -= dt; const i = iconOf(lootShow.it); if (lootShow.a <= 0) lootShow = null; else { spr(i, 44, 16 + Math.sin(T * 5), { c: inkOf(lootShow.it) }); tiny(Sim.RAR[lootShow.it.r], 88, SB + 62); } }
      shx = 0; fx = fx.filter(f => (f.a += dt) < .8); for (const f of fx) { const y = Math.round(f.y - f.a * 26); if (f.big) { const w = tw(f.t); rect(Math.round(f.x) - 2, y - 2, w + 4, 11, 1); text(f.t, f.x, y); } else { rect(Math.round(f.x) - 1, y - 1, tinyw(f.t) + 2, 7, 1); f.t === '*' ? text('*', f.x, y) : tiny(f.t, f.x, y); } }
      hud(); if (xpT > 0 && !game && s.mode !== 'egg') { xpT -= dt; xpDraw(); }
    }
    tintUi(dt); flush(dt);
  }
  // ---------- go
  size(); s = load(KEY, null); if (s && s.v !== 1) s = null; if (s) { askSex = !s.sex && s.mode !== 'dead'; if (!s.sex) s.sex = 'f'; Sim.migrate(s); }
  if (s) { if (s.mode === 'dead') scr = 'dead'; else catchUp(); } else naming();
  window.Scrapling = { ui, get cam() { return cam; }, talk, snd, speak, get chat() { return chat; }, playReel, get replay() { return replay; }, get calling2() { return s.door; }, set chatIn(v) { chatIn = v; }, get calling() { return calling; }, set touched(v) { touched = v; }, set callT(v) { callT = v; }, get ac() { return ac; }, get bus() { return bus; }, get xpT() { return xpT; }, wander, showRoom, show, get menu() { return menu; }, get tune() { return tune; }, get act() { return act; }, get s() { return s; }, set s(v) { s = v; }, get scr() { return scr; }, get game() { return game; }, choose, btn, M, open, home, onEv, newGame };
  requestAnimationFrame(frame);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
})();
