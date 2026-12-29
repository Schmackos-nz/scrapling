// Gibberish voices. A creature's look decides how it sounds, so families sound alike. No DOM: works on any audio context.
const Voice = (() => {
  // the two loudest resonances of each vowel, in Hz for a grown voice
  const VOW = { a: [800, 1300], e: [500, 1900], i: [320, 2300], o: [500, 900], u: [350, 780], y: [430, 1500] };
  // consonants: [noise pitch, noise length, noise level, how it starts]
  const CON = { p: [900, .02, .5], b: [500, .015, .3], t: [3600, .02, .5], d: [2600, .015, .3], k: [1900, .025, .5], g: [1300, .018, .3], s: [5600, .06, .3], f: [4200, .05, .2], h: [1500, .05, .22], m: [0, .05, 0, 'hum'], n: [0, .045, 0, 'hum'], w: [0, .06, 0, 'u'], y: [0, .06, 0, 'i'], l: [0, .04, 0, 'y'], r: [0, .05, 0, 'o'], '': [0, 0, 0] };
  const STYLE = {
    plain: { word: 'Chatty', c: 'bdgmnl', v: 'aeouy' }, chirp: { word: 'Chirpy', c: 'pty', v: 'iie', up: 1.7, short: .7, wave: 'triangle', hi: 1.3 }, purr: { word: 'Purring', c: 'mnrw', v: 'yaio', arc: 1.3, mod: [24, .35], slide: 'i' },
    yap: { word: 'Yappy', c: 'wbrh', v: 'aou', down: .7, short: .8, gap: 1.5 }, growl: { word: 'Growly', c: 'grdk', v: 'aoo', mod: [31, .7], hi: .82 }, buzz: { word: 'Buzzy', c: 'zbn'.replace('z', 's'), v: 'eiu', mod: [62, .85], wave: 'square' },
    bubble: { word: 'Bubbly', c: 'blwp', v: 'ouu', vib: [13, .13], up: 1.35 }, hoot: { word: 'Hooting', c: 'hw', v: 'uuo', wave: 'triangle', arc: 1.12, long: 1.25 }, mumble: { word: 'Mumbling', c: 'mmnb', v: 'uoy', dull: 1, hi: .92 },
    squeak: { word: 'Squeaky', c: 'pfny', v: 'iiea', short: .75, up: 1.25, hi: 1.35 }, rasp: { word: 'Raspy', c: 'khsr', v: 'aey', noise: .3, mod: [43, .4] }
  };
  // Which body feature shapes the voice. Faces win, then ears, then tails.
  const styleOf = l => l.face === 2 ? 'chirp' : l.face === 3 ? 'rasp' : [, 'mumble', 'purr', 'squeak', 'yap', 'growl', 'buzz', 'bubble', , 'yap', 'hoot'][l.ears || 0] || [, 'squeak', 'purr', 'yap', 'growl', 'rasp', 'mumble', 'bubble'][l.tail || 0] || 'plain';
  function profile(l) {
    const st = styleOf(l), q = STYLE[st]; let h = 7; for (const k of ['fur', 'trim', 'mark', 'ears', 'tail', 'build', 'eyes', 'iris', 'face', 'top']) h = (h * 31 + (l[k] || 0) + 1) >>> 0;
    const r = () => { h = (h * 1664525 + 1013904223) >>> 0; return h / 4294967296; }; r(); r();
    const young = { baby: 2.3, child: 1.75, teen: 1.35 }[l.stage] || 1, size = ({ brute: .9, dasher: 1.15, bulwark: .78, grub: .85 }[l.stage] || 1) * [1, .9, 1.1, .92, 1.12, .84][l.build || 0], pitch = 165 * young * size * (l.sex === 'f' ? 1.3 : 1) * (q.hi || 1) * (.92 + r() * .16) * (l.old ? .92 : 1);
    const pace = (.85 + r() * .4) * ({ baby: .85, grub: .85, bulwark: .88, dasher: 1.15 }[l.stage] || 1) * (l.old ? .8 : 1), one = a => a[Math.floor(r() * a.length)], words = []; for (let i = 0; i < 6; i++) words.push(Array.from({ length: 1 + Math.floor(r() * 2.6) }, () => [one(q.c), one(q.v)]));
    const tone = pitch > 430 ? 'very high' : pitch > 290 ? 'high' : pitch > 185 ? 'medium' : pitch > 135 ? 'low' : 'very deep';
    return { style: st, q, pitch, pace, tract: Math.pow(young, .55) * Math.pow(size, .5) * (l.sex === 'f' ? 1.08 : 1), words, old: !!l.old, lilt: .6 + r() * .8, about: `${q.word}, ${tone}${pace > 1.12 ? ', quick' : pace < .85 ? ', slow' : ''}` };
  }
  const noises = new WeakMap();
  function hiss(ac) { let b = noises.get(ac); if (!b) { b = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; noises.set(ac, b); } return b; }
  // A puff of filtered noise, used for consonants and for sound effects.
  function puff(ac, out, a, len, freq, vol, o = {}) {
    const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); n.buffer = hiss(ac); n.loop = true; f.type = o.type || 'bandpass'; f.Q.value = o.q || 1.2; f.frequency.setValueAtTime(freq, a); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, a + len);
    g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(vol, a + Math.min(len * .3, o.soft || .005)); g.gain.exponentialRampToValueAtTime(.0005, a + len); n.connect(f).connect(g).connect(out); n.start(a, Math.random() * .8); n.stop(a + len + .02);
  }
  // One syllable: a buzz shaped by two resonances. Pitch goes f0 > peak > f1.
  function syl(ac, out, v, a, len, f0, peak, f1, con, vow, vol, rough = 0) {
    const q = v.q, C = (CON[con] || CON['']).slice(), F = VOW[vow] || VOW.a, tr = v.tract, o = ac.createOscillator(), env = ac.createGain(), b1 = ac.createBiquadFilter(), b2 = ac.createBiquadFilter(), g2 = ac.createGain(), lp = ac.createBiquadFilter(), g3 = ac.createGain(), end = a + len; C[1] = Math.min(C[1], len * .35);
    if (C[2]) puff(ac, out, a, C[1] + .015, C[0], vol * C[2]);
    const on = a + (C[2] ? C[1] * .6 : 0), from = C[3] && VOW[C[3]] || (q.slide ? VOW[q.slide] : F), glide = C[3] ? C[1] + .03 : q.slide ? len * .5 : .01;
    o.type = q.wave || 'sawtooth'; o.frequency.setValueAtTime(f0, on); o.frequency.linearRampToValueAtTime(peak, on + len * .4); o.frequency.linearRampToValueAtTime(Math.max(40, f1), end);
    b1.type = b2.type = 'bandpass'; b1.Q.value = 3.5; b2.Q.value = 6; [[b1, 0], [b2, 1]].forEach(([b, i]) => { b.frequency.setValueAtTime(from[i] * tr, on); b.frequency.linearRampToValueAtTime(F[i] * tr, on + glide); });
    g2.gain.value = q.dull ? .2 : .7; lp.type = 'lowpass'; lp.frequency.value = Math.max(600, peak * 2); g3.gain.value = q.wave === 'triangle' ? .8 : .28;
    env.gain.setValueAtTime(0, on); if (C[3] === 'hum') { env.gain.linearRampToValueAtTime(vol * .35, on + .01); env.gain.setValueAtTime(vol * .35, on + C[1]); env.gain.linearRampToValueAtTime(vol, on + C[1] + .02); } else env.gain.linearRampToValueAtTime(vol, on + .015);
    env.gain.setValueAtTime(vol * .9, Math.min(end - .012, Math.max(on + C[1] + .025, end - len * .4))); env.gain.linearRampToValueAtTime(0, end);
    o.connect(b1).connect(env); o.connect(b2).connect(g2).connect(env); o.connect(lp).connect(g3).connect(env); let last = env; const stops = [o];
    const lfo = (hz, depth, param) => { const m = ac.createOscillator(), g = ac.createGain(); m.frequency.value = hz; g.gain.value = depth; m.connect(g).connect(param); m.start(a); stops.push(m); };
    const mod = rough ? [34, Math.max(rough, q.mod ? q.mod[1] : 0)] : q.mod; if (mod) { const g = ac.createGain(); g.gain.value = 1 - mod[1] / 2; lfo(mod[0], mod[1] / 2, g.gain); env.connect(g); last = g; }
    if (q.vib) lfo(q.vib[0], peak * q.vib[1], o.frequency); if (v.old) lfo(6.5, peak * .045, o.frequency);
    if (q.noise || rough) puff(ac, out, on, len, F[1] * tr, vol * (q.noise || rough * .3), { soft: .03 });
    last.connect(out); o.start(on); for (const x of stops) x.stop(end + .02);
  }
  // how a mood is spoken: words, speed, pitch, how much the pitch moves, where it ends, loudness
  const MOOD = {
    chat: [[2, 3], 1, 1, .16, .92, 1], ask: [[1, 3], 1, 1.05, .16, 1.45, 1], happy: [[1, 3], 1.15, 1.18, .3, 1.2, 1], sad: [[1, 2], .62, .86, .1, .68, .8], angry: [[2, 3], 1.3, .9, .28, .8, 1.25, .6], flirt: [[1, 2], .72, 1.08, .26, 1.3, .85], tired: [[1, 1], .55, .8, .1, .6, .7]
  };
  const pick = a => a[Math.floor(Math.random() * a.length)], TAU = .17;
  // Says something. Returns how long it takes in seconds.
  function babble(ac, out, v, mood = 'chat', o = {}) {
    const t0 = ac.currentTime + .02 + (o.at || 0), P = v.pitch, q = v.q, V = (q.wave === 'triangle' ? .17 : .38) * (o.vol || 1), L = TAU / v.pace * (q.short || 1) * (q.long || 1); let t = t0;
    const one = (len, a, b, c, con, vow, vol = 1, rough = 0) => { syl(ac, out, v, t, len, P * a, P * b, P * c, con, vow, V * vol, rough); t += len; };
    switch (mood) {
      case 'cheer': one(L * 1.1, 1, 1.25, 1.2, 'y', 'a', 1.1); one(L * 2.1, 1.3, 1.75, 1.35, pick(['h', 'p', 'y']), pick(['e', 'i', 'a']), 1.2); break;
      case 'call': { const [c, vo] = v.words[0][0]; one(L * 1.2, 1.1, 1.3, 1.1, c, vo, 1.1); t += .04; one(L * 2.4, 1.2, 1.65, 1.5, c, vo, 1.2); break; } // their own two-note "over here!"
      case 'giggle': for (let i = 0, n = 4 + Math.floor(Math.random() * 3); i < n; i++) { one(.075, 1.5 - i * .05, 1.7 - i * .06, 1.3 - i * .04, 'h', pick(q.v), .8 - i * .06); t += .035; } break;
      case 'yelp': one(.13, 1.7, 2.1, 1.1, 'y', 'a', 1); break;
      case 'grunt': one(.1, .95, 1.05, .75, 'h', 'y', .8, .3); break;
      case 'gasp': puff(ac, out, t, .16, 1400 * v.tract, V * .5, { to: 2600 * v.tract, soft: .1 }); t += .17; one(.16, 1.3, 1.7, 1.6, '', 'o', .9); break;
      case 'yum': one(.2, 1, 1.15, .95, 'm', 'u', .7); t += .04; one(.34, 1.05, 1.4, .9, 'm', 'y', .8); break;
      case 'strain': one(.55, .9, 1.2, 1.15, 'n', 'i', .5, .4); t += .08; one(.3, 1.2, 1.1, .7, 'h', 'a', .5); break;
      case 'cry': for (let i = 0; i < 3; i++) { one(.42 - i * .04, 1.15, 1.45, .9, 'w', 'a', .9); t += .1; } break;
      case 'coo': one(.22, 1, 1.25, 1.1, 'g', 'u', .8); one(.2, 1.1, 1.4, 1.3, 'g', 'a', .8); break;
      case 'yawn': one(1, .9, 1.35, .6, 'h', 'a', .6); break;
      case 'snore': puff(ac, out, t, .9, 260 * v.tract, V * .5, { to: 520 * v.tract, soft: .5, q: 3 }); t += 1.15; puff(ac, out, t, .7, 900 * v.tract, V * .16, { to: 420, soft: .25 }); t += .7; break;
      case 'sing': for (const [at, len, hz, vow] of o.notes) { let f = hz; while (f < P * .8) f *= 2; while (f > P * 2.2) f /= 2; syl(ac, out, { ...v, q: { ...q, vib: [5.5, .012], mod: q.mod && [q.mod[0], q.mod[1] * .4] } }, t0 + at, len, f, f, f, pick(['l', 'd', 'n']), vow, V); t = Math.max(t, t0 + at + len); } break;
      default: {
        const M = MOOD[mood] || MOOD.chat, n = M[0][0] + Math.floor(Math.random() * (M[0][1] - M[0][0] + 1)), parts = Array.from({ length: n }, () => pick(v.words)), total = parts.reduce((x, w) => x + w.length, 0); let k = 0;
        for (const w of parts) { for (const [c, vo] of w) { k++; const d = k / total, base = M[2] * (1 + (Math.random() - .5) * 2 * M[3] * v.lilt) * (d === 1 ? 1 : 1 + (1 - d) * .08), last = k === total, len = L / M[1] * (.8 + Math.random() * .4) * (last ? 1.55 : 1); one(len, base, base * (q.arc || 1) * (q.up ? 1.08 : 1), base * (last ? M[4] : 1) * (q.up || 1) * (q.down || 1), c, vo, M[5], M[6] || 0); } t += .05 * (q.gap || 1) / M[1]; }
      }
    }
    return t - t0 + .02;
  }
  return { profile, babble, puff, STYLE };
})();
if (typeof module !== 'undefined') module.exports = Voice;
