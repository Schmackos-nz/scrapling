(() => {
  const W = 128, H = 182, SY = 28, SW = 64, SH = 48, FLOOR = 44;
  const KEY = 'scrapling1', META = 'scrapling-meta';
  const cv = document.getElementById('lcd'), cx = cv.getContext('2d');
  const buf = new Uint8Array(W * H), cur = new Float32Array(W * H);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const { fmt, clamp } = Sim;
  let s = null, T = 0, last = 0;
  const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
  const meta = load(META, { graves: [], shell: 0, best: 0, sound: true, help: false });
  const saveMeta = () => { try { localStorage.setItem(META, JSON.stringify(meta)); } catch { } };
  const save = () => { if (s && s.tot.bosses > meta.best) { meta.best = s.tot.bosses; saveMeta(); } if (s) try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { } };

  // ---------- sound
  let ac = null;
  function beep(...n) { // [freq, start, length]
    if (!meta.sound || !ac || document.hidden) return;
    for (const [f, t, l] of n) {
      const o = ac.createOscillator(), g = ac.createGain(), a = ac.currentTime + t;
      o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.035, a); g.gain.setValueAtTime(0.035, a + l * 0.7); g.gain.linearRampToValueAtTime(0, a + l);
      o.connect(g).connect(ac.destination); o.start(a); o.stop(a + l + 0.02);
    }
  }
  const snd = {
    tick: () => beep([1200, 0, .03]), ok: () => beep([1050, 0, .05], [1570, .06, .07]), no: () => beep([260, 0, .12]),
    hit: () => beep([330, 0, .03]), crit: () => beep([880, 0, .03], [1320, .03, .05]), hurt: () => beep([180, 0, .06]),
    win: () => beep([784, 0, .07], [1047, .08, .07], [1319, .16, .12]), level: () => beep([523, 0, .08], [659, .09, .08], [784, .18, .08], [1047, .27, .2]),
    loot: () => beep([1319, 0, .05], [1760, .06, .1]), down: () => beep([392, 0, .15], [330, .16, .15], [262, .32, .3]),
    boss: () => beep([196, 0, .12], [196, .18, .12], [147, .36, .3]), wind: () => beep([1500, 0, .06], [1500, .12, .06]), poo: () => beep([220, 0, .05], [160, .06, .1]),
    call: () => beep([1400, 0, .08], [1400, .16, .08], [1400, .32, .08])
  };
  function wakeAudio() { if (!ac) { const C = window.AudioContext || window.webkitAudioContext; if (C) ac = new C(); } if (ac && ac.state === 'suspended') ac.resume(); }

  // ---------- drawing
  const px = (x, y, t) => { if (x >= 0 && y >= 0 && x < W && y < H) buf[y * W + x] = t; };
  const rect = (x, y, w, h, t) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) px(i, j, t); };
  function text(str, x, y, t = 3) { x = Math.round(x); for (const ch of '' + str) { const g = Art.font[ch.charCodeAt(0) - 32] || Art.font[31]; for (const c of g) { for (let b = 0; b < 8; b++) if (c >> b & 1) px(x, y + b, t); x++; } x++; } return x; }
  const tw = str => { let w = 0; for (const ch of '' + str) w += (Art.font[ch.charCodeAt(0) - 32] || Art.font[31]).length + 1; return w - 1; };
  const ctext = (str, y, t, cxx = W / 2) => text(str, cxx - tw(str) / 2, y, t);
  function tiny(str, x, y, t = 3) { x = Math.round(x); for (const ch of ('' + str).toUpperCase()) { const g = Art.tiny[ch]; if (g) for (let r = 0; r < 5; r++) for (let b = 0; b < 3; b++) if (g[r] >> (2 - b) & 1) px(x + b, y + r, t); x += ch === ' ' ? 3 : 4; } return x; }
  const tinyw = str => { let w = 0; for (const c of '' + str) w += c === ' ' ? 3 : 4; return w - 1; };
  function wrap(str, w) { const out = []; for (const para of str.split('\n')) { let l = ''; for (const word of para.split(' ')) { if (l && tw(l + ' ' + word) > w) { out.push(l); l = word; } else l = l ? l + ' ' + word : word; } out.push(l); } return out; }
  const fine = (sp, x, y, inv) => { for (let j = 0; j < sp.h; j++) for (let i = 0; i < sp.w; i++) { const v = sp.d[j * sp.w + i]; if (v) px(x + i, y + j, inv ? 4 - v : v); } };
  const bar = (x, y, w, h, f) => { rect(x, y, w, h, 3); rect(x + 1, y + 1, w - 2, h - 2, 0); rect(x + 1, y + 1, Math.round((w - 2) * clamp(f, 0, 1)), h - 2, 3); };
  // scene layer: chunky pixels, 64x48
  let shx = 0;
  const S = (x, y, t) => { x = Math.round(x) + shx; y = Math.round(y); if (x < 0 || y < 0 || x >= SW || y >= SH) return; const i = (SY + y * 2) * W + x * 2; buf[i] = buf[i + 1] = buf[i + W] = buf[i + W + 1] = t; };
  const srect = (x, y, w, h, t) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) S(x + i, y + j, t); };
  function spr(sp, x, y, o = {}) {
    x = Math.round(x); y = Math.round(y);
    for (let j = 0; j < sp.h; j++) for (let i = 0; i < sp.w; i++) { const v = sp.d[j * sp.w + (o.flip ? sp.w - 1 - i : i)]; if (v) S(x + i, y + j, o.white ? (v === 1 ? 3 : 1) : o.ghost ? 2 : v); }
  }
  // the pet, standing with its feet on ground line gy, centred on x
  function pet(look, x, gy, o = {}) {
    const P = Art.pets[look.stage] || Art.pets.baby, sp = P.s; x = Math.round(x);
    const sq = o.squash ? 1 : 0, left = x - sp.w / 2, top = Math.round(gy) - sp.h + 1;
    if (o.lie) sp && (gy += 0);
    for (let j = 0; j < sp.h; j++) for (let i = 0; i < sp.w; i++) {
      let v = sp.d[j * sp.w + i]; if (!v) continue;
      if (look.stage !== 'egg' && look.armour != null && v < 3 && j >= P.arm[0] && j <= P.arm[1] && Math.abs(i + .5 - sp.w / 2) < sp.w * 0.31) {
        const k = look.armour; v = k === 0 ? (j < P.arm[0] + 3 ? 2 : v) : k === 1 ? (Math.abs(i + .5 - sp.w / 2) < 1.5 ? 1 : 2) : k === 2 ? ((i + j) % 2 ? 2 : 3) : k === 3 ? (j === P.arm[0] || j === P.arm[1] || i === sp.w / 2 ? 3 : 1) : ((i >> 1) % 2 ? 3 : 2);
      }
      if (o.white) v = v === 1 ? 3 : 1;
      if (j < sp.h - 3 || !sq) S(left + i, top + j + (j < sp.h - 3 ? sq : 0), v); else S(left + i, top + j, v);
    }
    if (look.stage === 'egg') return;
    const ey = top + P.ey + sq, ink = o.white ? 1 : 3, e = o.eye || 'open', es = P.es;
    for (const d of [-1, 1]) {
      const ex = d < 0 ? x - P.ex - (es - 1) : x + P.ex - 1 - (es - 1) + (es - 1);
      const X = d < 0 ? x - P.ex - es + 1 : x + P.ex - 1;
      if (e === 'open') srect(X, ey - (es > 1 ? 0 : 1), es, 2, ink);
      else if (e === 'closed') srect(X - (d < 0 ? 0 : 0), ey + 1, Math.max(2, es), 1, ink);
      else if (e === 'happy') { S(X, ey, ink); S(X + 1, ey, ink); S(X - 1, ey + 1, ink); S(X + 2, ey + 1, ink); }
      else if (e === 'x') { S(X, ey - 1, ink); S(X + 2, ey - 1, ink); S(X + 1, ey, ink); S(X, ey + 1, ink); S(X + 2, ey + 1, ink); }
      else if (e === 'mad') { srect(X, ey, es, 2, ink); S(d < 0 ? X - 1 : X + es, ey - 2, ink); S(d < 0 ? X : X + es - 1, ey - 1, ink); }
    }
    const my = top + P.my + sq, m = o.mouth || 'smile';
    if (m === 'smile') { S(x - 2, my, ink); S(x + 1, my, ink); S(x - 1, my + 1, ink); S(x, my + 1, ink); }
    else if (m === 'open') srect(x - 1, my, 2, 2, ink); else if (m === 'sad') { S(x - 2, my + 1, ink); S(x + 1, my + 1, ink); S(x - 1, my, ink); S(x, my, ink); } else srect(x - 1, my, 2, 1, ink);
    if (look.hat != null) { const h = Art.hat[look.hat]; spr(h, x - Math.floor(h.w / 2), top + P.head + sq - h.h + 1, { white: o.white }); }
    if (look.weapon != null && !o.noWeapon) { const w = Art.weapon[look.weapon]; spr(w, x + P.hand[0] - 2 + (o.swing ? 2 : 0), top + P.hand[1] - w.h + 2 + (o.swing ? 3 : 0), { white: o.white }); }
  }

  // ---------- ui state
  const TOP = ['feed', 'wash', 'nurse', 'play'], BOT = ['bag', 'stats', 'quest', 'more'], ALL = [...TOP, ...BOT];
  let sel = -1, scr = 'main', menu = null, stack = [], game = null, act = null, msg = '', msgT = 0;
  let fx = [], shake = 0, flashP = 0, flashE = 0, lungeP = 0, lungeE = 0, petX = 32, petDir = 1, hop = 0, lootShow = null, winding = 0, superT = 0;
  let replay = null, holdUntil = 0;
  const say = (m, d = 3.5) => { msg = m; msgT = d; document.getElementById('live').textContent = m; };
  const busy = () => !!(game || act || T < holdUntil);
  const float = (x, y, t, big) => fx.push({ x, y, t, big, a: 0 });

  function onEv(e, rep) {
    if (!rep && (replay || scr !== 'main') && ['hitE', 'hitP', 'dodge', 'wind'].includes(e.k)) return;
    const E = rep ? replay.f : s.fight;
    if (e.k === 'hitE') { float(84 + Math.random() * 24, SY + 42, fmt(e.d), e.cr || e.sup); if (!e.burn && !e.thorn) { flashE = .1; lungeP = .22; e.sup ? (snd.crit(), shake = .4, superT = .8) : e.cr ? snd.crit() : snd.hit(); } }
    else if (e.k === 'hitP') { float(14 + Math.random() * 20, SY + 46, fmt(e.d), e.slam); flashP = .1; lungeE = .22; if (e.slam) shake = .4; snd.hurt(); }
    else if (e.k === 'dodge') { float(12, SY + 46, 'MISS', e.slam); lungeE = .22; }
    else if (e.k === 'wind') { winding = 1.5; snd.wind(); say('Big attack! Tap to help dodge!', 1.6); }
    if (rep) return;
    if (e.k === 'meet') { if (!replay) fx = []; lootShow = null; if (e.boss) { snd.boss(); say(`${E.e.n}! Tap to cheer!`, 4); } else say(`${s.name} meets ${/^[AEIOU]/.test(E.e.n) ? 'an' : 'a'} ${E.e.n}`); }
    else if (e.k === 'end') { winding = 0; if (e.r === 'win') { snd.win(); if (e.boss) { say('BOSS BEATEN!', 6); } } else if (e.r === 'flee') say(`${s.name} ran for it`); else { snd.down(); say(`${s.name} is badly hurt!`, 6); } save(); }
    else if (e.k === 'loot') { lootShow = { it: e.it, a: 3 }; snd.loot(); say(`Found ${e.it.n}!`); }
    else if (e.k === 'food') { snd.loot(); say(`Found ${e.f === 'potion' ? 'medicine' : Sim.FOOD[e.f].n.toLowerCase()}!`); }
    else if (e.k === 'level') { snd.level(); if (e.evo) { act = { k: 'evolve', a: 0, d: 3 }; say(`${s.name} evolved!`, 5); } else say(`Level up! Now ${s.lvl}`); }
    else if (e.k === 'hatch') { snd.level(); say(`${s.name} hatched!`, 5); }
    else if (e.k === 'poo') snd.poo(); else if (e.k === 'sick') { snd.call(); say(`${s.name} feels ill`); }
    else if (e.k === 'well') { snd.level(); say(`${s.name} is all better!`); }
    else if (e.k === 'dead') bury();
  }
  function bury() {
    meta.graves.unshift({ n: s.name, l: s.lvl, h: Math.round((s.died - s.born) / 3600000), w: s.why, k: s.tot.kills, b: s.tot.bosses }); meta.graves.length = Math.min(meta.graves.length, 20);
    saveMeta(); snd.down(); scr = 'dead'; menu = null; stack = []; game = null; act = null; replay = null; save();
  }

  // ---------- menus
  const open = (fn, push = true) => { if (push && scr === 'menu') stack.push([menu.fn, menu.cur, menu.off]); const m = fn(); menu = { cur: 0, off: 0, ...m, fn }; menu.cur = Math.max(0, menu.rows.findIndex(r => r.go)); scr = 'menu'; };
  const refresh = () => { const { cur, off, fn } = menu; Object.assign(menu, fn()); menu.cur = Math.min(cur, menu.rows.length - 1); menu.off = off; };
  const back = () => { snd.tick(); if (stack.length) { const [fn, c, o] = stack.pop(); menu = { ...fn(), fn, cur: c, off: o }; menu.cur = Math.min(c, menu.rows.length - 1); } else home(); };
  const home = () => { scr = s.mode === 'dead' ? 'dead' : 'main'; menu = null; stack = []; sel = -1; };
  const R = (l, go, o = {}) => ({ l, go, ...o }), Tx = (str, o = {}) => wrap(str, 118).map(l => ({ l, txt: 1, ...o }));
  const subs = r => r.sub ? wrap(r.sub, r.ic ? 104 : 118) : [];
  const RH = r => r.txt ? 10 : r.sub ? 14 + 10 * subs(r).length : 18;

  // Care needs the pet at home and awake; ask first if it isn't.
  function care(fn, wakeIt = true) {
    if (s.mode === 'egg') return say('Tap the egg to warm it');
    if (Sim.out(s)) return open(() => ({ title: 'Out adventuring', rows: [...Tx(`${s.name} is in the ${Sim.zoneName(s.cur)}. Call it home?`), R('Call it home', () => { Sim.goHome(s); s.mode = 'home'; s.timer = 30; holdUntil = T + 20; home(); fn(); }), R('Leave it to fight', home)] }));
    if (s.mode === 'sleep' && wakeIt) return open(() => ({ title: 'Asleep', rows: [...Tx(`${s.name} is asleep. Waking it early makes it grumpy.`), R('Wake it up', () => { s.mode = 'home'; s.timer = 30; s.mood = Math.max(0, s.mood - 6); s.lights = true; home(); fn(); }), R('Let it sleep', home)] }));
    fn();
  }
  const start = (k, d, x = {}) => { home(); act = { k, a: 0, d, ...x }; };
  const M = {
    feed: () => ({ title: 'Feed', rows: Object.keys(Sim.FOOD).map(k => { const f = Sim.FOOD[k], q = s.larder[k]; return R(f.n, () => { const r = Sim.feed(s, k); if (r === 'full') { snd.no(); home(); say(`${s.name} is full`); } else if (r) { snd.no(); say('Not enough coins'); menu.err = 'Not enough coins'; } else { snd.ok(); start('eat', 2.4, { f: k }); save(); } }, { sub: f.d, right: !f.cost ? 'free' : q ? 'x' + q : '$' + f.cost, ic: Art.food[k], dim: f.cost && !q && s.coins < f.cost }); }) }),
    wash: () => ({ title: 'Wash', rows: [
      R('Bath', () => { home(); game = { k: 'bath', p: 0, bub: [] }; say('Rub to scrub!'); }, { sub: `Clean ${Math.round(s.clean)}%` }),
      R('Change pants', () => { if (!s.soiled) { snd.no(); home(); return say('Those pants are fine'); } s.soiled = false; s.clean = Math.min(100, s.clean + 25); s.mood = Math.min(100, s.mood + 5); snd.ok(); start('change', 2); save(); }, { sub: s.soiled ? 'There was an accident!' : 'No accidents', alert: s.soiled }),
      R('Sweep the floor', () => { if (!s.poops.length) { snd.no(); home(); return say('Already spotless'); } start('sweep', 1.6); snd.ok(); }, { sub: s.poops.length ? `${s.poops.length} to clear. Or tap them` : 'Nothing to clear', alert: s.poops.length > 2 })] }),
    nurse: () => { const st = s.hurt === 1 ? 'Badly hurt! Bandage it now.' : s.hurt === 2 ? `Recovering: ${Math.max(1, Math.ceil(s.heal / 60))} min left` : s.sick ? 'It is ill. Give medicine.' : 'Healthy.'; const wait = Math.ceil((s.bandage - s.t) / 60000);
      return { title: 'Nurse', rows: [...Tx(st + (s.peril > 1 ? ` Danger ${Math.round(s.peril)}%.` : '')),
        R('Bandage', () => { if (s.hurt !== 1 && wait > 0) { snd.no(); menu.err = `Wait ${wait} min`; return; } if (!s.hurt && s.hp >= Sim.stats(s).max * .98) { snd.no(); menu.err = 'Nothing to patch up'; return; } home(); game = { k: 'patch', n: 0, at: 0 }; say('Tap each wound'); }, { sub: s.hurt !== 1 && wait > 0 ? `Ready in ${wait} min` : 'Free. Heals 35%', alert: s.hurt === 1 }),
        R('Medicine', () => { if (!s.sick && !s.hurt && s.hp > Sim.stats(s).max * .9) { snd.no(); menu.err = "Doesn't need it"; return; } if (Sim.medicine(s)) { snd.no(); menu.err = 'Not enough coins'; return; } snd.ok(); start('eat', 2.4, { f: 'potion' }); save(); }, { sub: 'Cures illness, heals 40%', right: s.potions ? 'x' + s.potions : '$' + Sim.POTION, alert: s.sick }),
        s.mode === 'sleep' ? R(s.lights ? 'Lights off' : 'Lights on', () => { s.lights = !s.lights; snd.tick(); home(); }, { sub: 'It sleeps faster in the dark' }) : R('Put to bed', () => { if (s.rest > 85) { snd.no(); menu.err = 'Not sleepy'; return; } s.mode = 'sleep'; s.lights = false; snd.ok(); home(); }, { sub: `Rested ${Math.round(s.rest)}%` })] }; },
    play: () => { const n = s.str + s.agi + s.vit, c = Sim.trainCap(s), go = k => () => { if (s.hurt || s.sick) { snd.no(); menu.err = 'Not well enough'; return; } if (s.rest < 5) { snd.no(); menu.err = 'Too tired'; return; } home(); newGame(k); };
      return { title: 'Play and train', rows: [...Tx(n < c ? `Training ${n} of ${c}. Level up for more.` : 'Fully trained for this level. Play for fun!'),
        R('Smash', go('smash'), { sub: `Strength ${s.str}: hits harder` }), R('Dodge', go('dodge'), { sub: `Agility ${s.agi}: faster, dodges` }), R('Echo', go('echo'), { sub: `Vitality ${s.vit}: more health` }),
        R('Cuddle', () => { if (s.t < s.cuddle) { snd.no(); home(); return say(`${s.name} wriggles free`); } s.cuddle = s.t + 1200000; s.mood = Math.min(100, s.mood + 12); snd.ok(); start('cuddle', 2.4); }, { sub: `Mood ${Math.round(s.mood)}%` })] }; },
    bag: () => ({ title: `Bag  $${fmt(s.coins)}`, rows: [
      ...Sim.SLOTS.map(sl => { const i = s.gear[sl]; return i ? itemRow(i, true) : { l: 'No ' + sl, txt: 1, pad: 1 }; }),
      { l: `Spare ${s.bag.length}/${Sim.BAG}`, txt: 1, head: 1 }, ...s.bag.slice().sort((a, b) => Sim.itemPower(s, b) - Sim.itemPower(s, a)).map(i => itemRow(i)),
      ...(s.bag.length ? [R('Sell all spares', () => { let c = 0; while (s.bag.length) c += Sim.sell(s, s.bag[0].id); snd.loot(); refresh(); menu.err = `Sold for $${c}`; save(); })] : []),
      R('Auto-equip: ' + ['Power', 'Comfort', 'Off'][s.auto], () => { s.auto = (s.auto + 1) % 3; snd.tick(); refresh(); }, { sub: ['Wears the strongest finds', 'Wears the cosiest finds', 'You choose everything'][s.auto] })] }),
    stats: () => { const p = Sim.stats(s), pc = v => Math.round(v * 100) + '%', L = (l, r) => ({ l, right: '' + r, txt: 1 }); const age = (s.t - s.born) / 3600000;
      return { title: s.name, rows: [L(`Level ${s.lvl}`, `${fmt(s.xp)}/${fmt(Sim.next(s.lvl))} xp`), L('Age', age < 48 ? Math.floor(age) + ' hours' : Math.floor(age / 24) + ' days'), L('Power', fmt(Sim.power(s))),
        { l: 'Fighting', txt: 1, head: 1 }, L('Health', `${fmt(s.hp)}/${fmt(p.max)}`), L('Attack', fmt(p.atk)), L('Defence', fmt(p.def)), L('Attack speed', '+' + pc(p.speed)), L('Crit chance', pc(p.crit)), L('Dodge', pc(p.dodge)), ...['multi', 'leech', 'burn', 'thorns'].filter(k => p[k]).map(k => L(Sim.FX[k][1][0].toUpperCase() + Sim.FX[k][1].slice(1), pc(p[k]))),
        { l: 'Wellbeing gear', txt: 1, head: 1 }, ...Object.keys(Sim.CF).map(k => L(Sim.CF[k][0].toUpperCase() + Sim.CF[k].slice(1), pc(Sim.cf(s, k)))),
        { l: 'Record', txt: 1, head: 1 }, L('Fights won', s.tot.kills), L('Bosses beaten', s.tot.bosses), L('Ran away', s.tot.fled), L('Badly hurt', s.tot.downs), L('Items found', s.tot.items)] }; },
    quest: () => { const T0 = s.zone, k = s.kills[T0] || 0, n = Sim.need(T0), rdy = Sim.bossReady(s), away = Sim.out(s), bad = Sim.unfit(s), N = Sim.NERVE[s.nerve];
      return { title: Sim.zoneName(T0), rows: [...Tx(rdy ? `${Sim.ZONES[T0 % 8].b} is waiting!` : `Boss appears after ${n - k} more wins here.`), { bar: k / n, txt: 1, l: '' },
        away ? R('Call it home', () => { Sim.goHome(s); s.mode = 'home'; s.timer = 60; snd.ok(); home(); say(`${s.name} came home`); }) : R('Send it out now', () => { if (s.mode === 'egg') return home(); if (bad) { snd.no(); menu.err = `It ${bad}`; return; } s.mode = 'home'; Sim.sendOut(s); snd.ok(); home(); say('Off it goes!'); }, { sub: bad ? `It ${bad}` : 'It also goes by itself' }),
        ...(rdy ? [R('Fight the boss', () => { if (away || bad || s.mode === 'egg') { snd.no(); menu.err = away ? 'Call it home first' : `It ${bad}`; return; } s.mode = 'home'; Sim.sendOut(s, true); snd.boss(); home(); say('Boss time!'); }, { sub: `Odds right now: ${Math.round(Sim.odds(s, T0, true) * 100)}%`, alert: 1 })] : []),
        R('Nerve: ' + N.n, () => { s.nerve = (s.nerve + 1) % 3; snd.tick(); refresh(); }, { sub: N.d }),
        R('Area: ' + (s.at < 0 ? 'Auto' : Sim.zoneName(s.at)), () => { s.at = s.at >= s.zone ? -1 : s.at + 1; snd.tick(); refresh(); }, { sub: s.at < 0 ? 'Picks the best it can handle' : 'Always goes here' }),
        ...(s.replay ? [R('Replay last boss', () => { const r = s.replay; home(); fx = []; replay = { f: JSON.parse(JSON.stringify(r.f)), look: r.look, acc: 0, end: 0 }; replay.f.cheers = r.cheers.slice(); snd.boss(); }, { sub: `${s.replay.f.e.n}: ${s.replay.end === 'win' ? 'won' : 'lost'}` })] : [])] }; },
    more: () => ({ title: 'More', rows: [R('Journal', () => open(M.log)), R('How to play', () => open(M.help)), R('Sound: ' + (meta.sound ? 'On' : 'Off'), () => { meta.sound = !meta.sound; saveMeta(); snd.ok(); refresh(); }),
      R('Shell: ' + SHELLS[meta.shell].n, () => { do meta.shell = (meta.shell + 1) % SHELLS.length; while (SHELLS[meta.shell].b > meta.best); saveMeta(); shell(); snd.tick(); refresh(); }, { sub: SHELLS.some(x => x.b > meta.best) ? 'Beat bosses for more colours' : 'All colours unlocked' }),
      R('Graveyard', () => open(M.graves)), R('Start over', () => open(() => ({ title: 'Start over?', rows: [...Tx(`${s.name} will leave for good. This can't be undone.`), R(`Keep ${s.name}`, back), R('Say goodbye', () => { home(); naming(); })] })))] }),
    log: () => ({ title: 'Journal', rows: s.log.slice().reverse().flatMap(e => { const d = new Date(e.t); return [{ l: d.toLocaleDateString('en', { weekday: 'short' }) + ' ' + d.getHours() + ':' + ('' + d.getMinutes()).padStart(2, '0'), txt: 1, dim: 1 }, ...Tx(e.m), { l: '', txt: 1 }]; }).concat(s.log.length ? [] : Tx('Nothing yet.')) }),
    graves: () => ({ title: 'Graveyard', rows: meta.graves.length ? meta.graves.flatMap(g => [{ l: g.n, right: 'level ' + g.l, txt: 1 }, ...Tx(`Lived ${g.h}h, won ${g.k} fights and ${g.b} boss${g.b === 1 ? '' : 'es'}. Died of ${g.w}.`, { dim: 1 }), { l: '', txt: 1 }]) : Tx('Empty. Keep it that way.') }),
    help: () => ({ title: 'How to play', rows: Tx('Your pet hatches, then goes out to fight all by itself, even while this page is closed. It finds gear and puts on the best.\n \nYour job is care. Feed it, wash it, change it, sweep up and play. If it is hungry, filthy, tired or sad it stays home.\n \nIf it gets badly hurt, bandage it. A bad injury, illness or an empty belly will kill it in under a day. Death is permanent.\n \nTap it during a fight to cheer. Cheers charge a super hit and help it dodge big boss attacks.\n \nTap the screen, or use the buttons: A next, B choose, C back.') })
  };
  function itemRow(i, worn) { return R(i.n + (i.up ? ' +' + i.up : ''), () => open(() => itemMenu(i.id)), { sub: Sim.RAR[i.r] + (worn ? ', wearing' : ''), ic: iconOf(i), right: worn ? '' : (d => d > 0.05 ? '+' + fmt(d) : '')(Sim.itemPower(s, i) - (s.gear[i.slot] ? Sim.itemPower(s, s.gear[i.slot]) : 0)) }); }
  const iconOf = i => ({ weapon: Art.weapon, hat: Art.hat, armour: Art.armourIcon, charm: Art.charm })[i.slot][i.k];
  function itemMenu(id) {
    const worn = Sim.SLOTS.map(k => s.gear[k]).find(i => i && i.id === id), i = worn || s.bag.find(x => x.id === id); if (!i) return { title: 'Gone', rows: Tx('Sold.') };
    const u = Math.pow(1.13, i.up), L = (l, r) => ({ l, right: r, txt: 1 }), cost = Sim.upCost(i), cmp = s.gear[i.slot];
    return { title: i.n + (i.up ? ' +' + i.up : ''), rows: [{ l: `${Sim.RAR[i.r]} ${i.slot}`, txt: 1, dim: 1 }, ...(i.atk ? [L('Attack', '+' + fmt(i.atk * u))] : []), ...(i.hp ? [L('Health', '+' + fmt(i.hp * u))] : []), ...(i.def ? [L('Defence', '+' + fmt(i.def * u))] : []),
      ...Object.keys(i.fx).map(k => L('+ ' + Sim.FX[k][1], Math.round(i.fx[k] * 100) + '%')), ...Object.keys(i.cf).map(k => L('* ' + Sim.CF[k], Math.round(i.cf[k] * 100) + '%')),
      ...(worn ? [] : [L('Worn now: ' + (cmp ? cmp.n : 'none'), ''), R('Wear it', () => { Sim.equip(s, id); if (s.auto < 2) { s.auto = 2; menu.err = 'Auto-equip is now off'; } const e = menu.err; snd.ok(); refresh(); menu.err = e; save(); })]),
      i.up >= 9 ? L('Fully upgraded', '') : R('Upgrade +13%', () => { if (!Sim.upgrade(s, i)) { snd.no(); menu.err = 'Not enough coins'; return; } snd.level(); refresh(); save(); }, { right: '$' + fmt(cost), dim: s.coins < cost, sub: `You have $${fmt(s.coins)}` }),
      ...(worn ? [] : [R('Sell', () => { Sim.sell(s, id); snd.loot(); back(); save(); }, { right: '$' + Sim.sellVal(i) })])] };
  }
  function choose(i) { sel = i; snd.tick(); const k = ALL[i]; if (['feed', 'wash', 'play'].includes(k)) care(() => open(M[k])); else if (k === 'nurse') care(() => open(M.nurse), false); else open(M[k]); }

  // ---------- mini games
  function newGame(k) {
    snd.ok();
    if (k === 'smash') { game = { k, r: 0, m: 0, v: 1.1, sc: 0, hit: 0 }; say('Stop it in the middle!', 4); }
    if (k === 'dodge') { game = { k, t: 0, x: 2, rocks: [], nx: .8, lives: 3, fruit: 0, hurt: 0 }; say('Tap left or right!', 4); }
    if (k === 'echo') { game = { k, seq: [], i: 0, show: 0, t: 0, lit: -1, litT: 0 }; echoNext(); say('Watch, then repeat', 4); }
  }
  function echoNext() { game.seq.push(Math.floor(Math.random() * 3)); game.i = 0; game.show = 0; game.t = .7; }
  function finish(stat, score) { const g = Sim.train(s, stat, clamp(score, 0, 1)), nm = { str: 'Strength', agi: 'Agility', vit: 'Vitality' }[stat]; game = null; start('cheer', 2.2); say(g ? `${nm} +${g}!` : 'That was fun!', 4); g ? snd.level() : snd.win(); save(); }
  function smashHit() { const g = game; if (g.hit > 0 || g.r >= 5) return; const q = 1 - Math.abs(tri(g.m) - .5) * 2, sc = q > .86 ? 1 : q > .6 ? .5 : 0; g.sc += sc; g.r++; g.hit = .7; g.q = sc; sc ? snd.crit() : snd.no(); if (sc === 1) shake = .25; }
  const tri = m => { m %= 2; return m < 1 ? m : 2 - m; };
  function echoPress(i) { const g = game; if (g.show < g.seq.length) return; g.lit = i; g.litT = .2; beep([[523, 0, .15], [659, 0, .15], [784, 0, .15]][i]); if (g.seq[g.i] !== i) { snd.no(); return finish('vit', (g.seq.length - 1) / 5); } if (++g.i >= g.seq.length) { if (g.seq.length >= 6) return finish('vit', 1); echoNext(); } }
  const spots = () => { const P = Art.pets[Sim.stage(s)].s, y = FLOOR - P.h; return [[-.2, .55], [.22, .35], [-.05, .8], [.3, .7]].map(([a, b]) => [Math.round(32 + a * P.w), Math.round(y + b * P.h)]); };
  function patch() { if (++game.n >= 4) { game = null; Sim.bandage(s); start('cheer', 2); snd.level(); say(s.hurt ? 'Bandaged. Now let it rest' : 'Good as new!', 5); save(); } else snd.ok(); }
  function scrub(d) { const g = game; g.p += d; if (Math.random() < .5) g.bub.push({ x: 20 + Math.random() * 24, y: 38, a: 0 }); if (g.p >= 100) { game = null; s.clean = 100; s.soiled = false; s.mood = Math.min(100, s.mood + 8); start('cheer', 2); say('Squeaky clean!'); snd.level(); save(); } }

  // ---------- scenes
  function ground(T0, off) { srect(0, FLOOR + 1, 64, 1, 3); const p = Art.prop[T0 % 8]; for (let i = 0; i < 4; i++) { const x = ((i * 23 - off) % 92 + 92) % 92 - 14; spr(p, x, i % 2 ? 12 : FLOOR - p.h + 1); } for (let i = 0; i < 9; i++) S(((i * 9 - off * 1.0) % 72 + 72) % 72, FLOOR + 3, 2); }
  function room() {
    const hr = new Date().getHours(), night = hr < 6 || hr >= 19;
    srect(0, FLOOR + 1, 64, 1, 3); for (let i = 0; i < 16; i++) S(i * 4 + (i % 2), FLOOR + 3, 2);
    srect(47, 4, 13, 12, 3); srect(48, 5, 11, 10, night ? 3 : 1);
    if (night) { srect(51, 7, 4, 4, 1); S(51, 7, 3); S(53, 7, 3); S(54, 7, 3); S(54, 8, 3); S(57, 12, 1); S(56, 6, 1); } else { srect(52, 8, 3, 3, 2); for (const [x, y] of [[53, 6], [53, 12], [50, 9], [56, 9]]) S(x, y, 2); }
    srect(53, 5, 1, 10, night ? 2 : 3); srect(47, 9, 13, 1, 3);
    if (s.trophies.length) { srect(3, 12, 36, 1, 3); s.trophies.slice(-6).forEach((t, i) => spr(Art.cup, 4 + i * 6, 7)); }
    spr(Art.bowl, 1, FLOOR - 3);
  }
  function fight(f, look, rep) {
    const e = f.e; ground(e.T, 0);
    const sp = e.boss ? Art.boss[e.T % 8] : Art.foe[Sim.ZONES[e.T % 8].e[e.i]], bob = Math.floor(T * 2) % 2;
    const lp = lungeP > 0 ? Math.sin(lungeP / .22 * Math.PI) * 6 : 0, le = lungeE > 0 ? Math.sin(lungeE / .22 * Math.PI) * 6 : 0;
    const wob = e.wind > 0 ? (Math.floor(T * 16) % 2 ? 1 : -1) + 2 : 0;
    const P = Art.pets[look.stage].s;
    if (f.end !== 'win' || Math.floor(T * 12) % 2) spr(sp, 63 - sp.w - (e.boss ? 0 : 4) - le + wob, FLOOR - sp.h + 1 + (e.boss ? 0 : bob * -1) + (e.boss && bob && !wob ? 1 : 0), { white: flashE > 0 });
    pet(look, 3 + P.w / 2 + lp, FLOOR, { squash: bob && !lp, eye: f.p.hp / f.p.max < .25 ? 'x' : 'mad', mouth: lungeP > 0 ? 'open' : 'flat', swing: lungeP > 0, white: flashP > 0 || superT > 0 && Math.floor(T * 14) % 2 });
    if (f.e.burnT > 0 || f.burnT > 0) for (let i = 0; i < 3; i++) S(48 + i * 4, FLOOR - 4 - (T * 14 + i * 5) % 14, 2);
    // fine overlay: names, bars
    const nm = e.n; tiny(nm, 126 - tinyw(nm), SY + 1); bar(66, SY + 8, 60, 6, e.hp / e.max);
    tiny(rep ? 'REPLAY' : s.name, 2, SY + 1); bar(2, SY + 8, 50, 6, f.p.hp / f.p.max); bar(2, SY + 15, 50, 4, f.rage / 100);
    if (f.rage >= 100) tiny('SUPER!', 2, SY + 21); else if (e.wind > 0 && Math.floor(T * 8) % 2) text('!!', 88, SY + 18);
  }
  const need3 = () => { const a = []; if (s.mode === 'egg') return a; if (s.fed < 25) a.push('feed'); if (s.clean < 25 || s.soiled || s.poops.length > 2) a.push('wash'); if (s.hurt === 1 || s.sick) a.push('nurse'); if (s.mood < 25) a.push('play'); return a; };
  function mood3() { if (s.hurt === 1) return ['x', 'sad']; if (s.sick) return ['closed', 'sad']; if (Math.min(s.fed, s.clean, s.mood) < 20) return ['open', 'sad']; return [Math.floor(T * 2) % 9 === 0 ? 'closed' : 'open', 'smile']; }

  function homeScene(dt) {
    const look = Sim.look(s); room();
    s.poops.forEach((x, i) => { spr(Art.poop, x, FLOOR - 5); const w = Math.floor(T * 3 + i) % 4; S(x + 1 + (w % 2), FLOOR - 8 - (w >> 1), 2); S(x + 5 - (w % 2), FLOOR - 9 - (w >> 1), 2); });
    let [eye, mouth] = mood3(), y = FLOOR, x = petX, sq = Math.floor(T * 2) % 2, white = false;
    if (act) {
      const a = act, p = a.a / a.d; x = 32;
      if (a.k === 'eat') { const f = Art.food[a.f], n = Math.floor(p * 4); mouth = Math.floor(T * 6) % 2 ? 'open' : 'flat'; const c = { ...f, d: f.d.map((v, i) => (i % f.w) > f.w - 1 - n * f.w / 4 ? 0 : v) }; spr(c, 6, FLOOR - f.h + 1); x = 28; }
      else if (a.k === 'evolve') { white = Math.floor(T * 10) % 2; for (let i = 0; i < 12; i++) S(32 + Math.cos(i / 2 + T) * p * 34, 26 + Math.sin(i / 2 + T) * p * 22, 3); eye = 'happy'; }
      else if (a.k === 'sweep') { const bx = 64 - p * 70; srect(bx, 20, 2, 26, 3); srect(bx - 3, 40, 8, 5, 2); s.poops = s.poops.filter(q => q < bx); }
      else if (a.k === 'change') { srect(20, 14, 24, 31, 2); srect(20, 14, 24, 1, 3); srect(20, 14, 1, 31, 3); srect(43, 14, 1, 31, 3); if (Math.floor(T * 6) % 2) S(30, 10, 3); }
      else { eye = 'happy'; mouth = 'smile'; y = FLOOR - Math.abs(Math.sin(T * 8)) * 4; for (let i = 0; i < 3; i++) heart(14 + i * 16, 20 - ((T * 10 + i * 7) % 14)); }
      if (a.k !== 'change') pet(look, x, y, { eye, mouth, squash: sq && y === FLOOR, white, noWeapon: 1 });
      return;
    }
    if (game) return gameScene(look, dt);
    if (s.mode === 'sleep') {
      pet(look, 32, FLOOR, { eye: 'closed', mouth: 'flat', squash: Math.floor(T) % 2, noWeapon: 1 }); srect(14, FLOOR - 4, 36, 5, 2); srect(14, FLOOR - 5, 36, 1, 3);
      if (!s.lights) for (let i = SY * W; i < (SY + SH * 2) * W; i++) buf[i] = 3 - buf[i];
      const z = Math.floor(T * 1.5) % 3; text('Z', 92 + z * 5, SY + 40 - z * 7, s.lights ? 3 : 0); if (z) text('z', 90, SY + 44, s.lights ? 3 : 0); return;
    }
    if (s.hurt) { pet(look, 32, FLOOR, { eye, mouth: 'sad', squash: Math.floor(T) % 2, noWeapon: 1 }); srect(14, FLOOR - 3, 36, 4, 2); srect(14, FLOOR - 4, 36, 1, 3); spr(Art.plaster, 28, FLOOR - 14); if (s.hurt === 1 && Math.floor(T * 3) % 2) text('!', 62, SY + 6); return; }
    // potter about
    const slow = s.sick ? .3 : 1; petX += petDir * dt * 6 * slow * (Math.sin(T * .7) > -.2 ? 1 : 0); if (petX > 48) petDir = -1; if (petX < 20) petDir = 1;
    if (hop > 0) { y -= Math.sin(hop / .5 * Math.PI) * 6; eye = 'happy'; }
    pet(look, petX, y, { eye, mouth, squash: sq && hop <= 0 });
    if (s.soiled || s.clean < 20) for (let i = 0; i < 3; i++) S(petX - 10 + i * 10, FLOOR - 24 + (Math.floor(T * 4) + i) % 3, 3);
    if (s.sick && Math.floor(T * 2) % 2) spr(Art.ghost, 50, 18, { ghost: 1 });
  }
  const heart = (x, y) => { for (const [a, b] of [[0, 0], [1, 0], [3, 0], [4, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [1, 2], [2, 2], [3, 2], [2, 3]]) S(x + a, y + b, 3); };
  function gameScene(look, dt) {
    const g = game;
    if (g.k === 'bath') {
      pet(look, 32, FLOOR - 3, { eye: g.p % 20 > 10 ? 'happy' : 'closed', noWeapon: 1 }); srect(12, FLOOR - 9, 40, 10, 3); srect(13, FLOOR - 8, 38, 8, 1); srect(14, FLOOR - 7, 36, 1, 2);
      g.bub = g.bub.filter(b => (b.a += dt) < 1.4); for (const b of g.bub) { const y = b.y - b.a * 22, x = b.x + Math.sin(b.a * 5) * 2; S(x, y - 1, 3); S(x, y + 1, 3); S(x - 1, y, 3); S(x + 1, y, 3); S(x, y, 1); }
      if (g.p < 70) for (let i = 0; i < 6 - g.p / 14; i++) srect(26 + i * 7 % 13, 24 + i * 5 % 11, 2, 1, 2);
      bar(20, SY + 4, 60, 7, g.p / 100);
    } else if (g.k === 'patch') {
      pet(look, 32, FLOOR, { eye: 'x', mouth: 'sad', noWeapon: 1 });
      spots().forEach(([x, y], i) => { if (i < g.n) spr(Art.plaster, x - 4, y - 3); else if (i > g.n || Math.floor(T * 5) % 2) { S(x - 1, y - 1, 3); S(x + 1, y - 1, 3); S(x, y, 3); S(x - 1, y + 1, 3); S(x + 1, y + 1, 3); if (i === g.n) for (const [a, b] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) S(x + a, y + b, 3); } });
    } else if (g.k === 'smash') {
      g.hit -= dt; if (g.hit <= 0) { if (g.r >= 5) return finish('str', g.sc / 5); g.m += dt * g.v * (1 + g.r * .3); }
      pet(look, 18, FLOOR, { eye: 'mad', mouth: g.hit > .4 ? 'open' : 'flat', swing: g.hit > .4 }); for (let i = 0; i < 5 - g.r; i++) spr(Art.rock, 44 + (i % 2), FLOOR - 6 - i * 6);
      if (g.hit > .3 && g.q) for (let i = 0; i < 8; i++) S(48 + Math.cos(i) * (1 - g.hit) * 20, 30 + Math.sin(i) * (1 - g.hit) * 14, 3);
      rect(8, SY + 4, 74, 11, 3); rect(9, SY + 5, 72, 9, 0); rect(9 + 72 * .3, SY + 5, 29, 9, 2); rect(9 + 72 * .43 | 0, SY + 5, 11, 9, 1); rect(44, SY + 5, 1, 9, 3); rect(8 + Math.round(tri(g.m) * 71), SY + 2, 3, 15, 3);
      if (g.hit > 0) ctext(['Miss', 'Good', 'PERFECT'][g.q * 2], SY + 20, 3, 45);
    } else if (g.k === 'dodge') {
      g.t += dt; g.nx -= dt; g.hurt -= dt; if (g.nx <= 0) { g.nx = Math.max(.32, .85 - g.t * .025); g.rocks.push({ x: Math.random() < .45 ? g.x : Math.floor(Math.random() * 5), y: -6, f: Math.random() < .22 }); }
      const P = Art.pets[look.stage].s, sc = P.h; g.px = g.px == null ? 32 : g.px + (8 + g.x * 12 - g.px) * Math.min(1, dt * 16);
      for (const r of g.rocks) { const o = r.y; r.y += dt * (26 + g.t * 1.4); if (!r.done && r.y > FLOOR - Math.min(sc, 16) && o < FLOOR - 4 && r.x === g.x) { r.done = 1; if (r.f) { g.fruit++; snd.loot(); r.y = 99; } else { g.lives--; g.hurt = .5; shake = .2; snd.hurt(); } } spr(r.f ? Art.food.berry : Art.rock, 4 + r.x * 12, r.y); }
      g.rocks = g.rocks.filter(r => r.y < FLOOR - 4); pet(look, g.px, FLOOR, { eye: g.hurt > 0 ? 'x' : 'open', mouth: 'open', noWeapon: 1, white: g.hurt > .3 });
      for (let i = 0; i < g.lives; i++) heart(1 + i * 6, 1); tiny(Math.max(0, Math.ceil(20 - g.t)) + '', 116, SY + 3);
      if (g.lives <= 0 || g.t >= 20) finish('agi', g.t / 20 * .85 + g.fruit * .06);
    } else if (g.k === 'echo') {
      g.t -= dt; g.litT -= dt; if (g.litT <= 0) g.lit = -1;
      if (g.show < g.seq.length && g.t <= 0) { g.lit = g.seq[g.show]; g.litT = .35; beep([[523, 0, .2], [659, 0, .2], [784, 0, .2]][g.lit]); g.show++; g.t = .55; }
      const mine = g.show >= g.seq.length && g.t <= 0.1; pet(look, 32, FLOOR - 16, { eye: mine ? 'open' : 'closed', mouth: g.lit >= 0 ? 'open' : 'smile', noWeapon: 1 });
      for (let i = 0; i < 3; i++) { const x = 3 + i * 21, on = g.lit === i; srect(x, 30, 16, 14, 3); srect(x + 1, 31, 14, 12, on ? 3 : 1); text('ABC'[i], (x + 6) * 2, SY + 70, on ? 0 : 3); }
      tiny(mine ? 'YOUR TURN' : 'WATCH', 2, SY + 2); tiny('ROUND ' + g.seq.length, 98, SY + 2);
    }
  }

  function hud() {
    const al = need3(), bl = Math.floor(T * 3) % 2;
    ALL.forEach((k, i) => { const x = (i % 4) * 32, y = i < 4 ? 0 : 162, on = sel === i, hot = al.includes(k) && bl; if (on || hot) rect(x + 1, y, 30, 19, 3); fine(Art.icon[k], x + 11, y + 1, on || hot); tiny(k, x + 16 - tinyw(k) / 2, y + 13, on || hot ? 0 : 3); });
    rect(0, 20, W, 1, 3); rect(0, 160, W, 1, 3);
    const z = Sim.out(s) ? Sim.zoneName(s.cur) : s.mode === 'sleep' ? 'Asleep' : s.mode === 'egg' ? 'Egg' : s.hurt ? 'In bed' : 'Home'; tiny('LV' + s.lvl + ' ' + z, 1, 22); const c = '$' + fmt(s.coins); tiny(c, W - 1 - tinyw(c), 22);
    const mx = Sim.stats(s).max, hp = s.fight ? s.fight.p.hp : s.hp; tiny('HP', 1, 127); bar(11, 126, 74, 7, hp / mx); const h = fmt(Math.min(hp, mx)) + '/' + fmt(mx); tiny(h, W - 1 - tinyw(h), 127);
    [['FED', s.fed], ['CLEAN', s.clean], ['MOOD', s.mood], ['REST', s.rest]].forEach(([n, v], i) => { const x = i * 32 + 1, low = v < 25 && bl; tiny(n, x, 136); if (!low) bar(x, 142, 29, 5, v / 100); });
    const m = msgT > 0 ? msg : idle(), over = tw(m) - 124; if (over > 0) text(m, 2 - over * clamp(Math.abs((T * .4) % 2 - 1) * 1.6 - .3, 0, 1), 150); else ctext(m, 150);
  }
  function idle() {
    if (s.mode === 'egg') return 'Tap to keep it warm'; if (s.hurt === 1) return `Danger ${Math.round(s.peril)}%: nurse it!`; if (s.sick) return `${s.name} is ill`; if (s.peril > 0 && s.fed <= 0) return `Starving! Danger ${Math.round(s.peril)}%`;
    if (s.hurt === 2) return `Resting: ${Math.max(1, Math.ceil(s.heal / 60))} min`; if (s.mode === 'fight') return 'Tap to cheer!'; if (s.mode === 'walk') return s.wantBoss ? 'Heading for the boss' : `Exploring`; if (s.mode === 'back') return 'Heading home'; if (s.mode === 'sleep') return 'Zzz';
    if (s.soiled) return 'It needs changing!'; const u = Sim.unfit(s); if (u) return `${s.name} ${u}`; if (s.hp < Sim.stats(s).max * .85) return 'Resting up'; return s.poops.length ? 'Tap the poop to scoop it' : 'Getting ready to go out';
  }
  function menuDraw() {
    const m = menu; let y = 16 - m.off; const inner = H - 16;
    m.rows.forEach((r, i) => {
      const h = RH(r); r.y = y;
      if (y > -30 && y < H) {
        const on = i === m.cur && r.go, c = on ? 0 : r.dim ? 2 : 3; if (on) rect(0, y, W, h - 1, 3);
        if (r.bar != null) { bar(4, y, 120, 8, r.bar); }
        else {
          const ix = r.ic ? 18 : 4; if (r.ic) { if (on) rect(1, y + 1, 16, h - 3, 0); fine(r.ic, 9 - (r.ic.w >> 1), y + Math.max(1, (h - r.ic.h) / 2 | 0)); }
          if (r.head) { rect(0, y + 8, W, 1, 3); }
          let l = r.l; const rt = r.right ? tw(r.right) + 6 : 0; while (l && ix + tw(l) > 124 - rt) l = l.slice(0, -1); text(l, ix, y + (r.txt ? 0 : r.sub ? 3 : 5), c); subs(r).forEach((q, n) => text(q, ix, y + 13 + n * 10, on ? 0 : 2));
          if (r.right) text(r.right, 124 - tw(r.right), y + (r.txt ? 0 : r.sub ? 3 : 5), c); if (r.alert && !on && Math.floor(T * 3) % 2) rect(0, y + 1, 2, h - 3, 3);
        }
      }
      y += h;
    });
    m.max = Math.max(0, y + m.off - H + 4); m.off = clamp(m.off, 0, m.max);
    rect(0, 0, W, 14, 3); rect(0, 14, W, 1, 0); let t = m.err || m.title; while (tw(t) > 106) t = t.slice(0, -1); text(t, 4, 4, 0); text('x', 117, 3, 0);
    if (m.max) { const k = inner / (inner + m.max); rect(127, 16 + Math.round((inner - 2) * (m.off / (m.max + inner))), 1, Math.round(inner * k), 3); }
  }
  function deadDraw() {
    ctext(s.name, 6); ctext(`died of ${s.why}`, 17); srect(0, FLOOR + 1, 64, 1, 3); spr(Art.grave, 24, FLOOR - 12); spr(Art.ghost, 27 + Math.sin(T) * 8, 10 + Math.sin(T * 2) * 2);
    ctext(`Level ${s.lvl}, lived ${Math.round((s.died - s.born) / 3600000)}h`, 128); ctext(`${s.tot.kills} wins, ${s.tot.bosses} boss${s.tot.bosses === 1 ? '' : 'es'}`, 139); rect(24, 154, 80, 20, 3); ctext('New egg', 161, 0);
  }

  // ---------- input
  function btn(i) { // 0 A, 1 B, 2 C
    wakeAudio(); if (!s) return;
    if (scr === 'dead') { if (i === 1) naming(); return; }
    if (scr === 'menu') {
      const m = menu; if (i === 2) return back();
      const gos = m.rows.map((r, j) => r.go ? j : -1).filter(j => j >= 0);
      if (i === 0) { snd.tick(); if (!gos.length) { m.off = m.off >= m.max ? 0 : m.off + 80; return; } const n = gos.indexOf(m.cur); const wrapAt = n === gos.length - 1; m.cur = gos[(n + 1) % gos.length]; const r = m.rows[m.cur], b = r.y + m.off; if (wrapAt) m.off = 0; if (b - m.off + RH(r) > H - 4) m.off = b + RH(r) - H + 4; else if (b - m.off < 16) m.off = b - 16; if (n < 0) m.off = 0; }
      else { const r = m.rows[m.cur]; m.err = ''; if (r && r.go) r.go(); else back(); } return;
    }
    if (replay) { replay = null; fx = []; return; }
    if (game) {
      const g = game; if (g.k === 'echo') return echoPress(i); if (g.k === 'dodge' && i !== 1) { g.x = clamp(g.x + (i ? 1 : -1), 0, 4); return snd.tick(); }
      if (i === 2) { game = null; return snd.tick(); } if (g.k === 'smash') smashHit(); if (g.k === 'bath') { scrub(6); snd.tick(); } if (g.k === 'patch') patch(); return;
    }
    if (i === 0) { sel = (sel + 1) % 8; snd.tick(); } else if (i === 2) { sel = -1; snd.tick(); } else if (sel >= 0) choose(sel); else poke();
  }
  function poke() {
    if (s.mode === 'egg') { s.timer -= 1; shake = .15; return snd.tick(); }
    if (s.mode === 'fight') { if (Sim.cheer(s.fight)) { beep([1600, 0, .025]); float(20 + Math.random() * 16, SY + 38, '*'); } return; }
    if (s.mode === 'home' && !act && !s.hurt) { if (hop <= 0) { hop = .5; beep([1300, 0, .04], [1700, .05, .05]); s.mood = Math.min(100, s.mood + .3); } }
  }
  let drag = null;
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H]; };
  cv.addEventListener('pointerdown', e => {
    wakeAudio(); if (!s) return; const [x, y] = pos(e); try { cv.setPointerCapture(e.pointerId); } catch { } drag = { x, y, y0: y, moved: 0, off: menu ? menu.off : 0, fresh: scr };
    if (scr !== 'main') return;
    if (replay) { replay = null; fx = []; return; }
    if (game) { const g = game, a = x / 2, b = (y - SY) / 2; if (g.k === 'smash') smashHit(); else if (g.k === 'dodge') { g.x = clamp(g.x + (x > W / 2 ? 1 : -1), 0, 4); snd.tick(); } else if (g.k === 'echo') { if (b > 26 && b < 50) echoPress(clamp(Math.floor(a / 21.4), 0, 2)); } else if (g.k === 'patch') { const [u, v] = spots()[g.n]; if (Math.hypot(u - a, v - b) < 8) patch(); } return; }
    if (act) return;
    if (y < 21) return choose(clamp(x / 32 | 0, 0, 3)); if (y > 159) return choose(4 + clamp(x / 32 | 0, 0, 3)); sel = -1;
    if (y >= SY && y < SY + SH * 2) { if (s.mode === 'home') { const a = x / 2, b = (y - SY) / 2, i = s.poops.findIndex(p => a >= p - 3 && a <= p + 9 && b > FLOOR - 13); if (i >= 0) { s.poops.splice(i, 1); s.clean = Math.min(100, s.clean + 2); s.mood = Math.min(100, s.mood + 1); snd.ok(); say(s.poops.length ? `Scooped! ${s.poops.length} left` : 'All clean!'); return save(); } } poke(); }
  });
  cv.addEventListener('pointermove', e => {
    if (!drag || !s) return; const [x, y] = pos(e), d = Math.hypot(x - drag.x, y - drag.y);
    if (game && game.k === 'bath' && y > SY && y < SY + 96) scrub(Math.min(d, 20) * .12);
    drag.moved = Math.max(drag.moved, Math.abs(y - drag.y0)); if (scr === 'menu' && drag.moved > 4) menu.off = clamp(drag.off + drag.y0 - y, 0, menu.max || 0); drag.x = x; drag.y = y;
  });
  const up = e => {
    if (!drag) return; const d = drag; drag = null; if (e.type === 'pointercancel' || d.moved > 4) return; const [x, y] = pos(e);
    if (scr === 'dead') { if (y > 148) naming(); return; }
    if (scr === 'menu' && d.menu !== menu) { if (y < 15) { if (x > 100) back(); return; } const i = menu.rows.findIndex(r => y >= r.y && y < r.y + RH(r)); if (i >= 0 && menu.rows[i].go) { menu.cur = i; menu.err = ''; menu.rows[i].go(); } }
  };
  // A tap that opened a menu must not also press the row that appears under the finger.
  cv.addEventListener('pointerup', e => { if (drag && drag.fresh !== scr) { drag = null; return; } up(e); }); cv.addEventListener('pointercancel', up);
  cv.addEventListener('wheel', e => { if (menu) menu.off = clamp(menu.off + e.deltaY * .2, 0, menu.max || 0); }, { passive: true });
  ['kA', 'kB', 'kC'].forEach((id, i) => document.getElementById(id).addEventListener('click', () => btn(i)));
  addEventListener('keydown', e => { if (document.getElementById('namer').open || e.repeat || e.ctrlKey || e.metaKey) return; const i = { a: 0, ArrowLeft: 0, ArrowDown: 0, b: 1, ' ': 1, Enter: 1, ArrowRight: game && game.k === 'dodge' ? 2 : 0, c: 2, Escape: 2, Backspace: 2 }[e.key]; if (i == null) return; e.preventDefault(); if (document.activeElement) document.activeElement.blur(); btn(i); });

  // ---------- shells
  const SHELLS = [
    { n: 'Tangerine', b: 0, c: ['#e8643c', '#b8421f', '#f58d68', '#ffe9b8', '#c9a766', '#3b160a', '#f3d9b4'] }, { n: 'Mint', b: 0, c: ['#5fc4a4', '#2f8a6e', '#93e0c8', '#fff3f0', '#d6a79c', '#0d3328', '#dbeee2'] },
    { n: 'Grape', b: 1, c: ['#7a55b8', '#523586', '#a383d8', '#ffd95e', '#c39a26', '#24123f', '#e4d9f2'] }, { n: 'Butter', b: 2, c: ['#f2c744', '#bd8f16', '#fbe08a', '#e2503f', '#97281b', '#3d2c00', '#fdf3d0'] },
    { n: 'Bubblegum', b: 4, c: ['#ee7fa8', '#b94a76', '#f9b0ca', '#d3f4ff', '#82b6c8', '#3f0f23', '#fbe3ec'] }, { n: 'Midnight', b: 8, c: ['#2b3350', '#151a2e', '#4b5780', '#8df0c0', '#439a74', '#0a0d18', '#c9cfdf'] }];
  function shell() { if (!SHELLS[meta.shell]) meta.shell = 0; const c = SHELLS[meta.shell].c, st = document.documentElement.style;['shell', 'deep', 'hi', 'key', 'keyd', 'ink', 'page'].forEach((k, i) => st.setProperty('--' + k, c[i])); document.querySelector('meta[name=theme-color]').content = c[0]; }

  // ---------- naming and starting
  const NAMES = ['Biff', 'Mochi', 'Gristle', 'Pudge', 'Nubbin', 'Rascal', 'Turnip', 'Clonk', 'Dumpling', 'Fang', 'Wallop', 'Pickle', 'Bruno', 'Scuff', 'Tater'];
  const dlg = document.getElementById('namer'), nm = document.getElementById('nm'); const rname = () => nm.value = NAMES[Math.floor(Math.random() * NAMES.length)];
  function naming() { rname(); if (!dlg.open) dlg.showModal(); document.getElementById('nmOk').focus(); }
  document.getElementById('nmRand').onclick = rname;
  dlg.addEventListener('cancel', e => { if (!s || s.mode === 'dead') e.preventDefault(); });
  dlg.querySelector('form').addEventListener('submit', () => {
    wakeAudio(); s = Sim.create((nm.value.replace(/[^\x20-\x7e]/g, '').trim() || 'Biff').slice(0, 10), Date.now()); fx = []; act = game = replay = lootShow = null; msgT = 0; home(); save();
    if (!meta.help) { meta.help = true; saveMeta(); open(M.help); } if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => { });
  });

  // ---------- coming back after time away
  function catchUp() {
    const now = Date.now(), gap = now - s.t; if (gap < 5 * 60000 || s.mode === 'dead') { Sim.advance(s, now, false, onEvQuiet); return; }
    game = act = replay = null; fx = [];
    const b = { ...s.tot, lvl: s.lvl, zone: s.zone }, since = s.t; Sim.advance(s, now, false, null); save();
    if (s.mode === 'dead') { bury(); return; }
    const h = gap / 3600000, d = k => s.tot[k] - b[k], L = (l, r) => ({ l, right: '' + r, txt: 1 });
    const rows = [...Tx(`${s.name} got on with things for ${h < 1 ? Math.round(gap / 60000) + ' minutes' : h < 48 ? h.toFixed(h < 10 ? 1 : 0) + ' hours' : Math.round(h / 24) + ' days'}.`), { l: '', txt: 1 }, L('Fights won', d('kills')), L('Bosses beaten', d('bosses')), L('Levels gained', s.lvl - b.lvl), L('Items found', d('items')), L('Coins earned', '$' + fmt(d('coins')))];
    if (d('downs')) rows.push(L('Badly hurt', d('downs')));
    const best = s.log.filter(e => e.t > since && !/Reached/.test(e.m)).slice(-6); if (best.length) rows.push({ l: 'News', txt: 1, head: 1 }, ...best.flatMap(e => Tx('- ' + e.m)));
    const al = need3().map(k => ({ feed: 'It is hungry', wash: s.soiled ? 'It needs changing' : 'It needs cleaning up', nurse: s.sick ? 'It is ill' : 'It is badly hurt', play: 'It is sad' })[k]); if (al.length) rows.push({ l: 'Needs you', txt: 1, head: 1 }, ...al.map(l => ({ l, txt: 1 })));
    rows.push({ l: '', txt: 1 }, R('Say hello', () => { home(); poke(); })); stack = []; open(() => ({ title: 'Welcome back', rows }), false); al.length ? snd.call() : snd.ok();
  }
  const onEvQuiet = e => { if (e.k === 'dead') bury(); };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save();
    else if (s) { const o = load(KEY, null); if (o && o.t > s.t) s = o; if (s.mode === 'dead') scr = 'dead'; else catchUp(); last = 0; }
  });
  addEventListener('pagehide', save); setInterval(() => { if (!document.hidden) save(); }, 10000);

  // ---------- frame
  let k = 1, grid = null;
  function size() {
    const dpr = window.devicePixelRatio || 1, short = innerHeight <= 620, wide = innerWidth >= 600 && !short;
    const shellH = wide ? Math.min(innerHeight * .97, 880) : innerHeight, aw = wide ? shellH * .8 * .7 : innerWidth - 40, ah = shellH - (short ? 100 : wide ? 225 : 165);
    k = Math.max(1, Math.floor(Math.min(aw * dpr / W, ah * dpr / H))); cv.width = W * k; cv.height = H * k; cv.style.width = W * k / dpr + 'px'; cv.style.height = H * k / dpr + 'px';
    grid = null; if (k > 2) { const c = document.createElement('canvas'); c.width = c.height = k; const g = c.getContext('2d'); g.fillStyle = 'rgba(190,204,166,.32)'; g.fillRect(k - 1, 0, 1, k); g.fillRect(0, k - 1, k, 1); grid = cx.createPattern(c, 'repeat'); }
  }
  addEventListener('resize', size);
  const small = document.createElement('canvas'); small.width = W; small.height = H; const sx = small.getContext('2d'), img = sx.createImageData(W, H); const LV = [0, 0, .42, 1];
  function flush(dt) {
    const e = Math.min(1, dt * 26); for (let i = 0; i < cur.length; i++) { const c = cur[i] += (LV[buf[i]] - cur[i]) * e, j = i * 4; img.data[j] = 24; img.data[j + 1] = 34; img.data[j + 2] = 30; img.data[j + 3] = 10 + c * 240; }
    sx.putImageData(img, 0, 0); cx.imageSmoothingEnabled = false; cx.globalAlpha = 1; cx.fillStyle = '#bccaa3'; cx.fillRect(0, 0, cv.width, cv.height);
    cx.globalAlpha = .18; cx.drawImage(small, k * .4, k * .6, cv.width, cv.height); cx.globalAlpha = 1; cx.drawImage(small, 0, 0, cv.width, cv.height); if (grid) { cx.fillStyle = grid; cx.fillRect(0, 0, cv.width, cv.height); }
  }
  function frame(ms) {
    requestAnimationFrame(frame); const dt = last ? Math.min(.1, (ms - last) / 1000) : .016; last = ms; T += dt; buf.fill(0);
    if (!s) { ctext('Scrapling', 60); const i = Math.floor(T * 4) % 2; shx = i; spr(Art.pets.egg.s, 26, 26); shx = 0; return flush(dt); }
    if (Date.now() - s.t > 5 * 60000 && s.mode !== 'dead') catchUp(); else Sim.advance(s, Date.now(), busy(), onEv);
    msgT -= dt; shake -= dt; flashP -= dt; flashE -= dt; lungeP -= dt; lungeE -= dt; hop -= dt; superT -= dt; winding -= dt;
    if (act && (act.a += dt) > act.d) { if (act.k === 'sweep') { s.poops = []; s.mood = Math.min(100, s.mood + 3); save(); } act = null; }
    if (replay) { const f = replay.f; replay.acc += dt; while (replay && replay.acc > Sim.STEP) { replay.acc -= Sim.STEP; Sim.stepFight(f, e => onEv(e, true)); } if (f.end && (replay.end += dt) > 2) { replay = null; fx = []; } }
    if (scr === 'menu') menuDraw(); else if (scr === 'dead') deadDraw();
    else {
      shx = shake > 0 && !calm ? Math.floor(T * 30) % 2 * 2 - 1 : 0; const look = Sim.look(s);
      if (replay) fight(replay.f, replay.look, true);
      else if (s.mode === 'egg') { srect(0, FLOOR + 1, 64, 1, 3); pet({ stage: 'egg' }, 32 + (Math.floor(T * (s.timer < 8 ? 10 : 2)) % 2), FLOOR); for (let i = 0; i < 7; i++) { S(20 + i * 4, FLOOR, 2); S(22 + i * 4, FLOOR - 1, 2); } bar(34, SY + 6, 60, 6, 1 - s.timer / 25); }
      else if (s.mode === 'fight') fight(s.fight, look);
      else if (Sim.out(s) && !act) {
        const mv = s.mode === 'walk' || s.mode === 'back'; if (s.mode === 'back') { ground(s.cur, -T * 24); pet(look, 32, FLOOR - (Math.floor(T * 6) % 2), { eye: s.hurt ? 'x' : 'open', mouth: s.hurt ? 'sad' : 'flat' }); }
        else { ground(s.cur, mv ? T * 18 : 0); const j = mv ? Math.floor(T * 6) % 2 : Math.abs(Math.sin(T * 8)) * 4; pet(look, 3 + Art.pets[look.stage].s.w / 2 + (mv ? 6 : 0), FLOOR - j, { eye: mv ? 'open' : 'happy' }); if (s.mode === 'walk' && s.wantBoss && Math.floor(T * 4) % 2) ctext('WARNING', SY + 30, 3, 88); }
      } else homeScene(dt);
      if (lootShow && scr === 'main' && !replay) { lootShow.a -= dt; const i = iconOf(lootShow.it); if (lootShow.a <= 0) lootShow = null; else { spr(i, 44, 16 + Math.sin(T * 5)); tiny(Sim.RAR[lootShow.it.r], 88, SY + 62); } }
      shx = 0; fx = fx.filter(f => (f.a += dt) < .8); for (const f of fx) { const y = Math.round(f.y - f.a * 26); if (f.big) { const w = tw(f.t); rect(Math.round(f.x) - 2, y - 2, w + 4, 11, 1); text(f.t, f.x, y); } else { rect(Math.round(f.x) - 1, y - 1, tinyw(f.t) + 2, 7, 1); f.t === '*' ? text('*', f.x, y) : tiny(f.t, f.x, y); } }
      hud();
    }
    flush(dt);
  }
  // ---------- go
  shell(); size(); s = load(KEY, null); if (s && s.v !== 1) s = null;
  if (s) { if (s.mode === 'dead') scr = 'dead'; else catchUp(); } else naming();
  window.Scrapling = { get s() { return s; }, set s(v) { s = v; }, get scr() { return scr; }, get game() { return game; }, choose, btn, M, open, home, onEv, newGame };
  requestAnimationFrame(frame);
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => { });
})();
