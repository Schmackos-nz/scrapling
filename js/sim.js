// Scrapling simulation. No DOM here: the same code runs live, during catch-up after
// hours away, and in the Node balance test (test/balance.js).
const Sim = (() => {
  const H = 3600, G = 1.7, EG = 2.3, STEP = 0.1;
  const SLOTS = ['weapon', 'hat', 'armour', 'charm'];
  const RAR = ['Common', 'Fine', 'Rare', 'Epic', 'Relic'];
  const RMUL = [1, 1.35, 1.8, 2.5, 3.6];
  const NERVE = [
    { n: 'Careful', flee: 0.45, boss: 9, loot: 0.85, d: 'Runs early. Bosses only when you say.' },
    { n: 'Steady', flee: 0.25, boss: 0.65, loot: 1, d: 'Takes on a boss at 65% odds.' },
    { n: 'Reckless', flee: 0.08, boss: 0.35, loot: 1.4, d: 'More loot. More injuries.' }];
  const ZONES = [
    { n: 'Back Garden', e: ['Slug', 'Beetle'], b: 'Old King Toad' },
    { n: 'Compost Heap', e: ['Worm', 'Blowfly'], b: 'The Rat Baron' },
    { n: 'Dry Well', e: ['Bat', 'Ooze'], b: 'Eye in the Well' },
    { n: 'Bone Orchard', e: ['Skull', 'Wisp'], b: 'Scarecrow Jack' },
    { n: 'Rust Works', e: ['Cog', 'Tin Man'], b: 'Mad Boiler' },
    { n: 'Frost Attic', e: ['Snowlump', 'Icicle'], b: 'Attic Yeti' },
    { n: 'Ember Cellar', e: ['Imp', 'Candle'], b: 'Cellar Dragon' },
    { n: 'The Static', e: ['Glitch', 'Watcher'], b: 'Dead Pixel' }];
  const BASES = {
    weapon: ['Stick', 'Fork', 'Sword', 'Axe', 'Mallet', 'Spear', 'Wand'],
    hat: ['Saucepan', 'Cap', 'Horns', 'Wizard Hat', 'Flower', 'Crown'],
    armour: ['Bib', 'Vest', 'Mail', 'Plate', 'Cloak'],
    charm: ['Bell', 'Toadstool', 'Teddy', 'Soap', 'Lunchbox', 'Lantern']
  };
  const ADJ = [['Bent', 'Old', 'Soggy', 'Spare'], ['Tidy', 'Sturdy', 'Shiny'], ['Savage', 'Silver', 'Lucky'], ['Royal', 'Thunder', 'Wyrm'], ['Relic']];
  // One relic per boss: always strong, always with a fixed quirk.
  const RELICS = [
    { slot: 'hat', k: 5, n: "Toad's Crown", fx: { leech: 0.12 }, cf: { mood: 0.4 } },
    { slot: 'weapon', k: 1, n: "Baron's Fork", fx: { multi: 0.35 }, cf: { fed: 0.4 } },
    { slot: 'charm', k: 5, n: 'Well Light', fx: { crit: 0.25 }, cf: { rest: 0.4 } },
    { slot: 'weapon', k: 3, n: "Jack's Reaper", fx: { leech: 0.2 }, cf: { mend: 0.6 } },
    { slot: 'armour', k: 3, n: 'Boilerplate', fx: { thorns: 0.6 }, cf: { clean: 0.45 } },
    { slot: 'armour', k: 4, n: 'Yeti Cloak', fx: { dodge: 0.15 }, cf: { rest: 0.4, mood: 0.3 } },
    { slot: 'weapon', k: 2, n: 'Dragon Tooth', fx: { burn: 0.6, crit: 0.15 }, cf: { mend: 0.4 } },
    { slot: 'hat', k: 3, n: 'Hat of Nothing', fx: { multi: 0.3, speed: 0.25 }, cf: { fed: 0.35, clean: 0.35 } }];
  const FX = { crit: [0.08, 'crit chance'], leech: [0.05, 'life steal'], speed: [0.1, 'attack speed'], thorns: [0.2, 'thorns'], burn: [0.18, 'burn'], multi: [0.1, 'double hit'], dodge: [0.05, 'dodge'] };
  const CF = { fed: 'slower hunger', clean: 'stays cleaner', mood: 'stays happier', rest: 'more stamina', mend: 'faster healing', tidy: 'less poop' };
  const FOOD = {
    gruel: { n: 'Gruel', fed: 30, mood: -4, d: 'Free. Tastes free.' },
    berry: { n: 'Berries', fed: 22, mood: 6, cost: 8, d: 'A happy snack' },
    meat: { n: 'Roast', fed: 50, mood: 6, cost: 20, buff: 1, d: '+20% attack for 1h' },
    cake: { n: 'Cake', fed: 25, mood: 25, cost: 25, d: 'Big mood boost' },
    stew: { n: 'Stew', fed: 65, mood: 8, heal: 0.4, cost: 35, d: 'Also heals 40%' }
  };
  const POTION = 40, BAG = 12, MAXPOO = 8;

  const rnd = Math.random, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const fmt = n => n < 1000 ? '' + Math.round(n) : n < 1e4 ? (n / 1e3).toFixed(1) + 'K' : n < 1e6 ? Math.round(n / 1e3) + 'K' : (n / 1e6).toFixed(1) + 'M';

  function create(name, now) {
    return {
      v: 1, name, born: now, t: now, mode: 'egg', timer: 25,
      fed: 60, clean: 90, mood: 70, rest: 100, hp: 40, lvl: 1, xp: 0, str: 0, agi: 0, vit: 0,
      sick: false, hurt: 0, heal: 0, peril: 0, why: '', soiled: false, poops: [], pooT: 0.5 * H,
      coins: 20, larder: { berry: 2, meat: 1, cake: 1, stew: 0 }, potions: 1,
      bag: [], gear: { weapon: null, hat: null, armour: null, charm: null }, nid: 1,
      zone: 0, at: -1, cur: 0, kills: {}, left: 0, fight: null, wantBoss: false,
      nerve: 1, auto: 0, lights: true, buff: 0, form: '', slob: 0, awake: 0,
      cuddle: 0, bandage: 0, trophies: [], replay: null, loot: null,
      tot: { kills: 0, bosses: 0, fled: 0, downs: 0, coins: 0, items: 0, sold: 0 }, log: []
    };
  }
  const note = (s, m) => { s.log.push({ t: s.t, m }); if (s.log.length > 60) s.log.shift(); };

  // ---- stats
  const cf = (s, k) => { let v = 0; for (const sl of SLOTS) { const i = s.gear[sl]; if (i && i.cf[k]) v += i.cf[k]; } return Math.min(0.75, v); };
  const upm = i => Math.pow(1.13, i.up);
  function stats(s, gear) {
    gear = gear || s.gear;
    let atk = 5, hp = 40, def = 2;
    const fx = { crit: 0.05, leech: 0, speed: 0, thorns: 0, burn: 0, multi: 0, dodge: 0.03 };
    for (const sl of SLOTS) {
      const i = gear[sl]; if (!i) continue;
      const u = upm(i); atk += i.atk * u; hp += i.hp * u; def += i.def * u;
      for (const k in i.fx) fx[k] += i.fx[k];
    }
    const L = 1 + 0.05 * (s.lvl - 1);
    atk *= L * (1 + 0.025 * s.str); hp *= L * (1 + 0.03 * s.vit); def *= L;
    if (s.buff > s.t) atk *= 1.2;
    if (s.mood >= 80) atk *= 1.15; else if (s.mood < 30) atk *= 0.8;
    fx.speed += 0.012 * s.agi; fx.dodge = Math.min(0.5, fx.dodge + 0.006 * s.agi); fx.crit = Math.min(0.8, fx.crit);
    return { atk, max: hp, def, ...fx };
  }
  function power(s, gear) {
    const p = stats(s, gear);
    const off = p.atk * (1 + p.speed) * (1 + p.crit) * (1 + p.multi) * (1 + p.burn * 0.8);
    const dfn = (p.max + p.def * 9) * (1 + p.leech * 3) * (1 + p.thorns * 0.25) / (1 - p.dodge);
    return Math.sqrt(off * dfn);
  }
  const comfort = i => { let c = 0; for (const k in i.cf) c += i.cf[k]; return Math.round(c * 100); };
  const itemPower = (s, i) => power(s, { ...s.gear, [i.slot]: i }) - power(s, { ...s.gear, [i.slot]: null });
  const next = l => Math.round(16 * Math.pow(1.24, l - 1));
  const stage = s => s.mode === 'egg' ? 'egg' : s.lvl < 5 ? 'baby' : s.lvl < 11 ? 'child' : s.lvl < 20 ? 'teen' : (s.form || 'brute');

  // ---- items
  function makeItem(s, T, r) {
    const slot = pick(SLOTS), k = Math.floor(rnd() * BASES[slot].length), m = Math.pow(G, T) * RMUL[r] * (0.9 + rnd() * 0.2);
    const it = { id: s.nid++, slot, k, T, r, up: 0, n: pick(ADJ[r]) + ' ' + BASES[slot][k], fx: {}, cf: {} };
    base(it, m);
    const add = (o, keys, v) => { const c = keys.filter(x => !(x in o)); if (c.length) { const x = pick(c); o[x] = Math.round(v(x) * 100) / 100; } };
    for (let i = 0; i < r + (slot === 'charm' ? 1 : 0); i++) add(it.fx, Object.keys(FX), x => FX[x][0] * (0.8 + rnd() * 0.5) * (1 + r * 0.15));
    for (let i = 0; i < 1 + (r > 1) + (r > 3); i++) add(it.cf, Object.keys(CF), () => (0.1 + rnd() * 0.08) * (1 + r * 0.35));
    return it;
  }
  function base(it, m) {
    const b = { weapon: [4.5, 0, 0], hat: [0, 16, 0.7], armour: [0, 11, 1.7], charm: [1.2, 8, 0.4] }[it.slot];
    it.atk = b[0] * m; it.hp = b[1] * m; it.def = b[2] * m;
  }
  function relic(s, T) {
    const R = RELICS[T % 8];
    const it = { id: s.nid++, slot: R.slot, k: R.k, T, r: 4, up: 0, n: R.n, fx: { ...R.fx }, cf: { ...R.cf } };
    base(it, Math.pow(G, T) * RMUL[4]); return it;
  }
  const sellVal = i => Math.round(3 * (i.T + 1) * Math.pow(i.r + 1, 1.3) * (1 + i.up * 0.5));
  const upCost = i => Math.round(12 * (i.T + 1) * (i.r + 1) * Math.pow(1.5, i.up));
  const rollRar = b => { const x = rnd() * 100; return x < 0.7 * b ? 4 : x < 4 * b ? 3 : x < 14 * b ? 2 : x < 40 * b ? 1 : 0; };
  function gain(s, it, ev) {
    s.tot.items++; s.loot = { t: s.t, r: it.r, slot: it.slot, n: it.n };
    if (it.r >= 2) note(s, `Found ${it.n} (${RAR[it.r]})`);
    ev && ev({ k: 'loot', it });
    s.bag.push(it);
    if (s.auto < 2) {
      const old = s.gear[it.slot];
      const better = !old || (s.auto === 0 ? itemPower(s, it) > itemPower(s, old) : comfort(it) > comfort(old) || (comfort(it) === comfort(old) && itemPower(s, it) > itemPower(s, old)));
      if (better) equip(s, it.id);
    }
    while (s.bag.length > BAG) sell(s, s.bag.reduce((a, b) => itemPower(s, b) < itemPower(s, a) ? b : a).id);
  }
  function equip(s, id) {
    const i = s.bag.findIndex(x => x.id === id); if (i < 0) return;
    const it = s.bag.splice(i, 1)[0], old = s.gear[it.slot];
    const f = s.hp / stats(s).max;
    s.gear[it.slot] = it; if (old) s.bag.push(old);
    s.hp = Math.min(1, f) * stats(s).max;
  }
  function sell(s, id) {
    const i = s.bag.findIndex(x => x.id === id); if (i < 0) return 0;
    const v = sellVal(s.bag[i]); s.bag.splice(i, 1); s.coins += v; s.tot.coins += v; s.tot.sold++; return v;
  }
  function upgrade(s, it) { const c = upCost(it); if (s.coins < c || it.up >= 9) return false; s.coins -= c; it.up++; return true; }

  // ---- fights. Everything a fight needs lives in f, so one can be replayed from a snapshot.
  function enemy(T, boss, elite) {
    const z = ZONES[T % 8], i = rnd() < 0.5 ? 0 : 1, m = Math.pow(EG, T);
    return {
      T, boss: !!boss, elite: !!elite, i, n: boss ? z.b : (elite ? 'Big ' : '') + z.e[i],
      max: 24 * m * (boss ? 9 : elite ? 2.2 : 1), atk: 5.2 * m * (boss ? 1.75 : elite ? 1.35 : 1), every: boss ? 1.9 : 1.6
    };
  }
  function makeFight(s, e) {
    const p = stats(s);
    return { p: { ...p, hp: Math.min(s.hp, p.max), cd: 0.8 }, e: { ...e, hp: e.max, cd: 1.3, n8: 0, wind: 0 }, tick: 0, rng: Math.floor(rnd() * 1e9), rage: 0, cheers: [], cheerT: -9, burnT: 0, flee: e.boss ? 0 : NERVE[s.nerve].flee, end: '' };
  }
  function stepFight(f, ev) {
    if (f.end) return;
    f.tick++; const t = f.tick * STEP, p = f.p, e = f.e, R = mulberry(f.rng + f.tick * 7919);
    if (f.cheers.includes(f.tick)) { f.rage = Math.min(100, f.rage + 5); f.cheerT = t; }
    const hitE = (d, o) => { e.hp -= d; ev && ev({ k: 'hitE', d, ...o }); };
    if (f.burnT > 0) { f.burnT -= STEP; if (f.tick % 5 === 0) hitE(p.atk * p.burn * 0.35, { burn: 1 }); }
    p.cd -= STEP; e.cd -= STEP;
    if (p.cd <= 0) {
      p.cd += 1.25 / (1 + p.speed);
      const sup = f.rage >= 100; if (sup) f.rage = 0;
      const n = R() < p.multi ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const cr = R() < p.crit, d = p.atk * (0.85 + R() * 0.3) * (cr ? 2 : 1) * (sup ? 3 : 1);
        hitE(d, { cr, sup, second: i }); p.hp = Math.min(p.max, p.hp + d * p.leech * 0.5);
      }
      if (p.burn) f.burnT = 2.5;
      if (!sup) f.rage = Math.min(100, f.rage + 6);
    }
    if (e.hp > 0) {
      let slam = false, strike = false;
      if (e.wind > 0) { e.wind -= STEP; if (e.wind <= 0) { slam = strike = true; e.cd = e.every; } }
      else if (e.cd <= 0) {
        e.n8++;
        if (e.boss && e.n8 % 4 === 0) { e.wind = 1.5; ev && ev({ k: 'wind' }); }
        else { strike = true; e.cd += e.every; }
      }
      if (strike) {
        const dodge = p.dodge + (slam && t - f.cheerT < 1.2 ? 0.45 : 0);
        if (R() < dodge) ev && ev({ k: 'dodge', slam });
        else {
          const a = e.atk * (0.85 + R() * 0.3) * (slam ? 2.4 : 1) * (t > 45 ? 1 + (t - 45) * 0.08 : 1), d = a * a / (a + p.def);
          p.hp -= d; f.rage = Math.min(100, f.rage + 8); ev && ev({ k: 'hitP', d, slam });
          if (p.thorns) hitE(d * p.thorns, { thorn: 1 });
        }
      }
    }
    if (e.hp <= 0) f.end = 'win';
    else if (p.hp <= 0) { p.hp = 0; f.end = 'down'; }
    else if (p.hp / p.max < f.flee && e.hp / e.max > 0.12) f.end = 'flee';
  }
  const cheer = f => { if (f.end || f.tick - (f.cheers[f.cheers.length - 1] || -9) < 3) return false; f.cheers.push(f.tick + 1); return true; };
  function odds(s, T, boss, full) {
    let w = 0; const n = 14, hp = s.hp; if (full) s.hp = stats(s).max;
    for (let i = 0; i < n; i++) { const f = makeFight(s, enemy(T, boss)); while (!f.end) stepFight(f); if (f.end === 'win') w++; }
    s.hp = hp; return w / n;
  }

  const need = T => 30 + 130 * T;
  const bossReady = s => (s.kills[s.zone] || 0) >= need(s.zone);
  const zoneName = T => ZONES[T % 8].n + (T >= 8 ? ' ' + 'I'.repeat(1 + Math.floor(T / 8)) : '');

  function unfit(s) {
    if (s.hurt) return 'is badly hurt'; if (s.sick) return 'is sick';
    if (s.fed < 12) return 'is too hungry'; if (s.rest < 12) return 'is too tired';
    if (s.clean < 8) return 'feels too grubby'; if (s.mood < 10) return 'is too sad'; return '';
  }
  function sendOut(s, boss) {
    if (boss) { s.cur = s.zone; s.wantBoss = true; s.left = 1; }
    else {
      s.wantBoss = false; s.left = 6;
      if (s.at >= 0) s.cur = Math.min(s.at, s.zone);
      else { s.cur = s.zone; while (s.cur > 0 && odds(s, s.cur, false, true) < 0.85) s.cur--; }
      if (s.cur === s.zone && bossReady(s) && NERVE[s.nerve].boss < 1 && odds(s, s.zone, true) >= NERVE[s.nerve].boss) { s.wantBoss = true; s.left = 1; }
    }
    s.mode = 'walk'; s.timer = 4;
  }
  function goHome(s) { s.mode = 'back'; s.timer = 3; s.fight = null; s.snap = null; s.wantBoss = false; }
  const out = s => ['walk', 'fight', 'won', 'back'].includes(s.mode);

  function xp(s, n, ev) {
    s.xp += n;
    while (s.xp >= next(s.lvl)) {
      s.xp -= next(s.lvl); const a = stage(s), f = s.hp / stats(s).max; s.lvl++;
      if (s.lvl === 20) s.form = s.slob / Math.max(1, s.awake) > 0.3 ? 'grub' : s.agi > s.str && s.agi >= s.vit ? 'dasher' : s.vit > s.str ? 'bulwark' : 'brute';
      s.hp = Math.max(f, 0.8) * stats(s).max;
      const b = stage(s); ev && ev({ k: 'level', evo: a !== b });
      if (a !== b) note(s, `${s.name} evolved! (level ${s.lvl})`); else if (s.lvl % 5 === 0) note(s, `Reached level ${s.lvl}`);
    }
  }
  function endFight(s, ev) {
    const f = s.fight, e = f.e; s.hp = Math.max(0, f.p.hp);
    if (e.boss && s.snap) { s.replay = { ...s.snap, cheers: f.cheers, end: f.end, t: s.t }; s.snap = null; }
    s.rest = Math.max(0, s.rest - 0.35); s.clean = Math.max(0, s.clean - 0.12);
    ev && ev({ k: 'end', r: f.end, boss: e.boss });
    if (f.end === 'win') {
      const L = NERVE[s.nerve].loot;
      s.tot.kills++; s.mood = Math.min(100, s.mood + (e.boss ? 25 : 0.25)); s.kills[e.T] = (s.kills[e.T] || 0) + 1;
      const c = Math.round((1 + rnd() * 2) * (1 + e.T * 0.6) * (e.boss ? 25 : e.elite ? 4 : 1)); s.coins += c; s.tot.coins += c;
      xp(s, 4 * Math.pow(1.45, e.T) * (e.boss ? 15 : e.elite ? 3 : 1), ev);
      if (e.boss) {
        s.tot.bosses++; s.trophies.push(e.T); note(s, `Beat ${e.n}!`);
        gain(s, rnd() < 0.5 ? relic(s, e.T) : makeItem(s, e.T, 2 + (rnd() < 0.35)), ev); s.potions++;
        s.zone++; note(s, `Found the way to ${zoneName(s.zone)}`);
      } else if (rnd() < (e.elite ? 0.55 : 0.09) * L) gain(s, makeItem(s, e.T, Math.max(e.elite ? 1 : 0, rollRar(e.elite ? 1.6 : 1))), ev);
      if (rnd() < 0.025 * L) { const k = pick(['berry', 'berry', 'meat', 'cake', 'stew']); s.larder[k]++; ev && ev({ k: 'food', f: k }); }
      if (rnd() < 0.008 * L) { s.potions++; ev && ev({ k: 'food', f: 'potion' }); }
      s.mode = 'won'; s.timer = e.boss ? 6 : 2;
    } else if (f.end === 'flee') { s.tot.fled++; s.mood = Math.max(0, s.mood - 1); goHome(s); }
    else {
      s.tot.downs++; s.hurt = 1; s.heal = 0; s.mood = Math.max(0, s.mood - 20); note(s, `Badly hurt by ${e.n}. Needs nursing!`);
      if (e.boss) s.kills[e.T] = Math.floor(need(e.T) * 0.6);
      goHome(s);
    }
    s.fight = null;
  }

  // ---- the world
  function step(s, dt, busy, ev) {
    s.t += dt * 1000;
    if (s.mode === 'dead') return;
    if (s.mode === 'egg') { s.timer -= dt; if (s.timer <= 0) { s.mode = 'home'; s.timer = 40; s.hp = stats(s).max; note(s, `${s.name} hatched`); ev && ev({ k: 'hatch' }); } return; }
    const away = out(s), asleep = s.mode === 'sleep', h = dt / H, slow = asleep ? 0.4 : 1;
    s.fed = Math.max(0, s.fed - h * 11 * slow * (away ? 1.15 : 1) * (1 - cf(s, 'fed')));
    s.clean = Math.max(0, s.clean - h * (9 * slow + s.poops.length * 1.5) * (s.soiled ? 2.5 : 1) * (1 - cf(s, 'clean')));
    s.mood = Math.max(0, s.mood - h * (8 * slow + (s.fed <= 0) * 8 + (s.clean < 20) * 5 + s.sick * 5) * (1 - cf(s, 'mood')));
    if (asleep) s.rest = Math.min(100, s.rest + h * (s.lights ? 45 : 70)); else s.rest = Math.max(0, s.rest - h * (away ? 9 : 6) * (1 - cf(s, 'rest')));
    if (!asleep) { s.awake += dt; if (Math.min(s.fed, s.clean, s.mood) < 15) s.slob += dt; }
    // nature calls
    s.pooT -= dt * slow * (s.fed > 0 ? 1 : 0.3) * (1 - cf(s, 'tidy'));
    if (s.pooT <= 0) {
      s.pooT = (1.6 + rnd() * 1.4) * H;
      if (s.mode === 'home' && s.poops.length < MAXPOO) { s.poops.push(4 + Math.floor(rnd() * 48)); ev && ev({ k: 'poo' }); }
      else s.soiled = true;
    }
    if (!s.sick && rnd() < h * (s.poops.length * 0.012 + (s.clean < 15 ? 0.09 : 0) + (s.soiled ? 0.02 : 0))) { s.sick = true; note(s, `${s.name} fell ill`); ev && ev({ k: 'sick' }); }
    // danger of dying: starving 20h, untreated injury 16h, sickness 24h
    let d = 0, w = '', m = 1 - cf(s, 'mend') * 0.5;
    if (s.sick) { d += 100 / 24; w = 'illness'; } if (s.fed <= 0) { d += 100 / 20; w = 'hunger'; } if (s.hurt === 1) { d += 100 / 16; w = 'its wounds'; }
    if (d) { s.peril += Math.min(d, 100 / 13) * m * h; s.why = w; if (s.peril >= 100) return die(s, ev); } else s.peril = Math.max(0, s.peril - h * 20);
    // healing
    const max = stats(s).max, mend = 1 + cf(s, 'mend');
    if (s.hurt === 2 && !away) { s.heal -= dt * mend; if (s.heal <= 0) { s.hurt = 0; note(s, `${s.name} is back on its feet`); ev && ev({ k: 'well' }); } }
    if (!away && s.hurt !== 1 && !s.sick && s.fed > 0) s.hp = Math.min(max, s.hp + max * dt / (s.hurt ? 2400 : s.lvl < 5 ? 100 : 330) * mend);
    if (s.hp > max) s.hp = max;

    if (s.mode === 'fight') { stepFight(s.fight, ev); if (s.fight.end) endFight(s, ev); return; }
    s.timer -= dt; if (s.timer > 0 && !asleep) return;
    if (asleep) { if (s.rest >= 99.5) { s.mode = 'home'; s.timer = 20; s.lights = true; ev && ev({ k: 'wake' }); } }
    else if (s.mode === 'walk') {
      const boss = s.wantBoss, e = enemy(s.cur, boss, !boss && rnd() < 0.08);
      s.fight = makeFight(s, e); s.mode = 'fight'; s.left--;
      if (boss) s.snap = { f: JSON.parse(JSON.stringify(s.fight)), look: look(s) };
      ev && ev({ k: 'meet', boss });
    } else if (s.mode === 'won') {
      if (s.left > 0 && !unfit(s) && s.hp / max > NERVE[s.nerve].flee + 0.15) { s.mode = 'walk'; s.timer = 4; } else goHome(s);
    } else if (s.mode === 'back') { s.mode = 'home'; s.timer = s.lvl < 5 ? 25 : 60; }
    else if (s.mode === 'home') {
      if (busy) return;
      if (s.rest < 14 && !s.sick) { s.mode = 'sleep'; return; }
      if (!unfit(s) && s.hp / max > 0.85) sendOut(s); else s.timer = 5;
    }
  }
  const look = s => ({ stage: stage(s), weapon: s.gear.weapon && s.gear.weapon.k, hat: s.gear.hat && s.gear.hat.k, armour: s.gear.armour && s.gear.armour.k });
  function die(s, ev) { s.mode = 'dead'; s.fight = null; s.died = s.t; note(s, `${s.name} died of ${s.why}`); ev && ev({ k: 'dead' }); }
  function advance(s, now, busy, ev) {
    if (now < s.t) { if (s.t - now > 5000) s.t = now; return; }   // clock moved backwards
    const big = now - s.t > 60000; let guard = 4e6;
    while (guard-- && s.mode !== 'dead') {
      const dt = s.mode === 'fight' || !big ? STEP : 1;
      if (s.t + dt * 1000 > now) break;
      step(s, dt, busy, ev);
    }
    if (s.mode === 'dead') s.t = Math.max(s.t, now);
  }

  // ---- care
  function feed(s, k) {
    const f = FOOD[k];
    if (s.fed > 92) return 'full';
    if (f.cost) { if (s.larder[k] > 0) s.larder[k]--; else if (s.coins >= f.cost) s.coins -= f.cost; else return 'poor'; }
    s.fed = Math.min(100, s.fed + f.fed); s.mood = clamp(s.mood + f.mood, 0, 100);
    if (f.buff) s.buff = s.t + H * 1000;
    if (f.heal && s.hurt !== 1) s.hp = Math.min(stats(s).max, s.hp + stats(s).max * f.heal);
    if (s.hurt === 2) s.heal -= 400;
    return '';
  }
  function bandage(s) {
    const mx = stats(s).max;
    if (s.hurt === 1) { s.hurt = 2; s.heal = 1500; s.peril = Math.max(0, s.peril - 50); s.hp = Math.max(s.hp, mx * 0.2); }
    else { s.hp = Math.min(mx, s.hp + mx * 0.35); if (s.hurt === 2) s.heal -= 300; }
    s.bandage = s.t + 600000; s.mood = Math.min(100, s.mood + 3);
  }
  function medicine(s) {
    if (s.potions > 0) s.potions--; else if (s.coins >= POTION) s.coins -= POTION; else return 'poor';
    s.sick = false; if (s.hurt) { s.hurt = 2; s.heal = Math.min(s.heal || 1500, 1500) - 1000; }
    s.peril = Math.max(0, s.peril - 40); s.hp = Math.min(stats(s).max, s.hp + stats(s).max * 0.4); s.mood = Math.max(0, s.mood - 3); return '';
  }
  const trainCap = s => 3 + s.lvl * 2;
  function train(s, stat, score) { // score 0..1
    s.mood = Math.min(100, s.mood + 8 + 17 * score); s.rest = Math.max(0, s.rest - 4);
    const g = Math.min(Math.round(score * 3), Math.max(0, trainCap(s) - (s.str + s.agi + s.vit)));
    s[stat] += g; return g;
  }
  return { H, STEP, SLOTS, RAR, NERVE, ZONES, FX, CF, FOOD, POTION, BAG, create, note, stats, power, comfort, itemPower, next, stage, makeItem, relic, sellVal, upCost, gain, equip, sell, upgrade, enemy, makeFight, stepFight, cheer, odds, need, bossReady, zoneName, unfit, sendOut, goHome, out, look, step, advance, feed, bandage, medicine, train, trainCap, fmt, clamp, cf, xp };
})();
if (typeof module !== 'undefined') module.exports = Sim;
