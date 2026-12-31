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
    weapon: ['Stick', 'Fork', 'Sword', 'Axe', 'Mallet', 'Spear', 'Wand', 'Pistol', 'Shotgun', 'Machine Gun'],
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
  // Rolled stats: [size, name]. Which ones an item can roll depends on its slot.
  const FX = { speed: [0.1, 'Atk speed'], leech: [0.04, 'Life steal'], crit: [0.08, 'Crit chance'], multi: [0.1, 'Double hit'], burn: [0.18, 'Burn'], dodge: [0.05, 'Dodge'], thorns: [0.2, 'Thorns'], block: [0.06, 'Block'], regen: [0.003, 'Healing'] };
  const POOL = { weapon: ['speed', 'leech', 'crit', 'multi', 'burn'], armour: ['dodge', 'thorns', 'block', 'regen'], hat: ['crit', 'speed', 'dodge', 'thorns'], charm: ['speed', 'leech', 'crit', 'multi', 'burn', 'dodge', 'thorns'] };
  // Unique powers, each tied to a particular kind of item.
  const pct = v => Math.round(v * 100) + '%';
  const UNI = {
    edge: ['Razor edge', v => `Crits hit ${pct(v)} harder`], exec: ['Executioner', v => `+${pct(v)} damage to weakened foes`], stun: ['Dizzy blow', v => `${pct(v)} chance to stun`],
    opener: ['First strike', v => `Opening hit deals +${pct(v)}`], zap: ['Lightning', v => `${pct(v)} chance to zap as well`], feast: ['Feast', v => `Heals ${pct(v)} after a win`], luck: ['Lucky', v => `+${pct(v)} chance of loot`],
    block: ['Block', v => `${pct(v)} chance to shrug off most of a hit`], guard: ['Bulwark', v => `Big boss attacks hurt ${pct(v)} less`], counter: ['Riposte', v => `Dodging hits back for ${pct(v)}`], rage: ['Hot temper', v => `Super hit charges ${pct(v)} faster`],
    regen: ['Bloom', v => `Heals ${(v * 100).toFixed(1)}% a second in fights`], greed: ['Greedy', v => `+${pct(v)} coins from fights`], save: ['Guardian', () => 'Survives one deadly hit per fight']
  };
  // What every item of a kind has, whatever its rarity: [multiplier on its main stat, basics, unique power, its size].
  const KIND = {
    weapon: [[0.9, { speed: 0.2, leech: 0.01 }, 'luck', 0.15], [0.95, { speed: 0.1, leech: 0.03 }, 'feast', 0.08], [1.08, { speed: -0.05, leech: 0.02, crit: 0.08 }, 'edge', 0.3], [1.12, { speed: -0.1, leech: 0.03 }, 'exec', 0.35], [1.3, { speed: -0.22, leech: 0.01 }, 'stun', 0.15], [1, { speed: 0.05, leech: 0.02 }, 'opener', 1.5], [0.85, { speed: 0.08, leech: 0.04 }, 'zap', 0.2], [0.95, { speed: 0.1, leech: 0.015, crit: 0.05 }, 'opener', 1], [1.26, { speed: -0.2, leech: 0.025 }, 'stun', 0.14], [0.8, { speed: 0.3, leech: 0.015 }, 'rage', 0.3]],
    armour: [[0.9, { dodge: 0.04 }, 'regen', 0.004], [1, { dodge: 0.05 }, 'rage', 0.25], [1.15, { dodge: 0.02 }, 'block', 0.12], [1.35, { dodge: 0.01 }, 'guard', 0.3], [0.85, { dodge: 0.08 }, 'counter', 0.8]],
    hat: [[1.1, { crit: 0.01 }, 'guard', 0.15], [1, { crit: 0.03 }, 'luck', 0.12], [1, { crit: 0.02, thorns: 0.1 }, 'rage', 0.3], [0.9, { crit: 0.03 }, 'zap', 0.1], [1, { crit: 0.02 }, 'regen', 0.003], [1, { crit: 0.04 }, 'greed', 0.25]],
    charm: [[1, { leech: 0.01 }, 'stun', 0.06], [1, { burn: 0.1 }, 'feast', 0.06], [1, {}, 'save', 1], [1, { dodge: 0.03 }, 'counter', 0.4], [1.1, { leech: 0.01 }, 'feast', 0.1], [1, { crit: 0.04 }, 'greed', 0.15]]
  };
  const MAIN = { weapon: 'atk', armour: 'def', hat: 'hp', charm: 'hp' };
  const CF = { fed: 'slower hunger', clean: 'stays cleaner', mood: 'stays happier', rest: 'more stamina', mend: 'faster healing', tidy: 'less poop' };
  const FOOD = {
    gruel: { n: 'Gruel', fed: 30, mood: -4, d: 'Free. Tastes free.' },
    berry: { n: 'Berries', fed: 22, mood: 6, cost: 8, d: 'A happy snack' },
    meat: { n: 'Roast', fed: 50, mood: 6, cost: 20, buff: 1, d: '+20% attack for 1h' },
    cake: { n: 'Cake', fed: 25, mood: 25, cost: 25, d: 'Big mood boost' },
    stew: { n: 'Stew', fed: 65, mood: 8, heal: 0.4, cost: 35, d: 'Also heals 40%' }
  };
  const POTION = 40, BAG = 12, MAXPOO = 8;
  // The store. one = bought once and kept for good (cf = household comfort it adds).
  const GOODS = {
    soap: { g: 'clean', n: 'Fancy soap', cost: 25, d: 'Next bath keeps everyone clean for 8h' },
    pants: { g: 'clean', n: 'Spare pants', cost: 15, d: 'Changed at once after an accident' },
    robot: { g: 'clean', n: 'Sweeper robot', cost: 900, one: 1, d: 'Clears a poop every 40 min' },
    ball: { g: 'toys', n: 'Bouncy ball', cost: 80, one: 1, cf: { mood: 0.1 }, d: 'Stays happier. Play catch!' },
    music: { g: 'toys', n: 'Music box', cost: 350, one: 1, cf: { mood: 0.12 }, d: 'Stays happier. Put it on and dance!' },
    telly: { g: 'toys', n: 'Telly', cost: 1500, one: 1, cf: { mood: 0.18 }, d: 'Stays much happier' },
    bed: { g: 'home', n: 'Feather bed', cost: 500, one: 1, cf: { rest: 0.15 }, d: 'Sleeps 40% faster' },
    fridge: { g: 'home', n: 'Fridge', cost: 1000, one: 1, cf: { fed: 0.18 }, d: 'Everyone gets hungry slower' },
    flowers: { g: 'love', n: 'Flowers', cost: 40, d: 'Used on the next date: more love' }
  };
  const HOUSES = [{ n: 'Cosy nook', room: 3, cost: 0 }, { n: 'Cottage', room: 4, cost: 800 }, { n: 'Townhouse', room: 6, cost: 5000 }, { n: 'Manor', room: 8, cost: 20000 }];
  const NAMES = { m: ['Biff', 'Gristle', 'Rascal', 'Turnip', 'Clonk', 'Bruno', 'Scuff', 'Tater', 'Mungo', 'Otis', 'Boris', 'Chip', 'Digby', 'Rufus', 'Wallop', 'Barnaby'], f: ['Mochi', 'Pudge', 'Nubbin', 'Dumpling', 'Pickle', 'Dot', 'Maple', 'Olive', 'Poppy', 'Tilly', 'Bramble', 'Fern', 'Hazel', 'Juno', 'Peaches', 'Mabel'] };
  const GROWN = 20;
  // Every look a creature can have. The first of each is the original plain one. Order matters: saves store the index.
  const LOOKS = {
    fur: ['Cream', 'Orange', 'Pink', 'Mint', 'Sky', 'Lilac', 'Lemon', 'Cocoa', 'Ash', 'Snow', 'Coal', 'Coral', 'Teal', 'Lime', 'Navy', 'Plum', 'Sand', 'Cherry', 'Golden', 'Starry'],
    trim: null, // second colour, named like fur
    mark: ['Plain', 'Speckles', 'Side stripes', 'Mask', 'Socks', 'Belly', 'Two-tone', 'Blaze', 'Patches', 'Bands', 'Eye patch', 'Dipped'],
    ears: ['Perky', 'Round', 'Cat', 'Bunny', 'Floppy', 'Horns', 'Antennae', 'Gills', 'None', 'Lop', 'Tufts'],
    tail: ['None', 'Puff', 'Cat', 'Bushy', 'Dragon', 'Imp', 'Curly', 'Fish'],
    build: ['Average', 'Chubby', 'Slim', 'Tall', 'Short', 'Stocky'],
    eyes: ['Normal', 'Big', 'Dots', 'Sleepy', 'Wide-set', 'Close-set'],
    iris: ['Dark', 'Blue', 'Green', 'Red', 'Purple', 'Gold'],
    face: ['Plain', 'Muzzle', 'Beak', 'Fangs', 'Whiskers', 'Freckles', 'Button nose', 'Buck teeth'],
    top: ['Smooth', 'Tuft', 'Mohawk', 'Curl', 'Spikes', 'Sprout', 'Fringe']
  };
  LOOKS.trim = LOOKS.fur; const GENES = Object.keys(LOOKS);
  // What makes each creature itself. The head of the house keeps these on the save itself; everyone else is one of these objects.
  const P = ['pid', 'name', 'sex', 'born', 'life', 'lvl', 'xp', 'str', 'agi', 'vit', 'inh', 'gear', 'hp', 'hurt', 'heal', 'wound', 'form', 'slob', 'awake', 'gen', 'kc', 'fur', 'mark', 'pa', 'out', 'old', 'egg', 'crit', 'loo', 'going', 'dna', 'hid', 'kin', 'em', 'why2', 'trait'];

  const rnd = Math.random, clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const mulberry = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const fmt = n => n < 1000 ? '' + Math.round(n) : n < 1e4 ? (n / 1e3).toFixed(1) + 'K' : n < 1e6 ? Math.round(n / 1e3) + 'K' : (n / 1e6).toFixed(1) + 'M';

  // ---- looks and genes. fur and mark sit on the creature itself, the rest in p.dna. p.hid holds genes carried unseen.
  const RARE = 2, wild = k => k === 'fur' ? (rnd() < 0.03 ? LOOKS.fur.length - 1 - Math.floor(rnd() * RARE) : Math.floor(rnd() * (LOOKS.fur.length - RARE))) : Math.floor(rnd() * LOOKS[k].length);
  function genes() { const g = {}; for (const k of GENES) g[k] = wild(k === 'trim' ? 'fur' : k); if (rnd() < 0.4) g.trim = g.fur; return g; }
  const shown = p => ({ ...p.dna, fur: p.fur, mark: p.mark });
  const dress = (p, g) => { const { fur, mark, ...rest } = g; p.fur = fur; p.mark = mark; p.dna = rest; };
  const plain = fur => ({ trim: fur, ears: 0, tail: 0, build: 0, eyes: 0, iris: 0, face: 0, top: 0 });
  // Each gene comes from one parent. Some babies are an even mix, others lean strongly towards one side.
  // A parent sometimes passes on a gene it carries unseen, and now and then something brand new turns up.
  function inherit(a, b) {
    const lean = rnd() < 0.35 ? 0.5 : rnd() < 0.5 ? 0.82 : 0.18, A = shown(a), B = shown(b), g = {}, hid = {}, src = {};
    for (const k of GENES) {
      const i = rnd() < lean ? 0 : 1, me = [a, b][i], x = rnd();
      if (x < 0.05) { g[k] = wild(k === 'trim' ? 'fur' : k); src[k] = 2; } else if (x < 0.17 && me.hid) { g[k] = me.hid[k]; src[k] = i + 3; } else { g[k] = [A, B][i][k]; src[k] = i; }
      hid[k] = rnd() < 0.5 ? [B, A][i][k] : (([b, a][i].hid || [B, A][i])[k]);
    }
    if (src.fur < 2 && g.trim === g.fur && A.fur !== B.fur && rnd() < 0.5) { g.trim = [B, A][src.fur].fur; src.trim = 1 - src.fur; } // both parents' colours on one coat
    return { g, hid, lean, kin: { n: [a.name, b.name], src } };
  }
  // Which parent a child resembles most: 0, 1, or -1 for an even mix.
  function after(p) { if (!p.kin) return -1; const v = Object.values(p.kin.src).map(x => x > 2 ? x - 3 : x), a = v.filter(x => x === 0).length, b = v.filter(x => x === 1).length; return a >= b * 1.8 ? 0 : b >= a * 1.8 ? 1 : -1; }

  const lifespan = () => (9 + rnd() * 3) * 24 * H;
  function create(name, now, sex) {
    const { fur, mark, ...dna } = genes();
    return migrate({ fur, mark, dna, hid: genes(),
      v: 1, name, born: now, t: now, mode: 'egg', timer: 25,
      fed: 60, clean: 90, mood: 70, rest: 100, hp: 40, lvl: 1, xp: 0, str: 0, agi: 0, vit: 0,
      sick: false, hurt: 0, heal: 0, peril: 0, why: '', soiled: false, poops: [], pooT: 0.5 * H,
      coins: 20, larder: { berry: 2, meat: 1, cake: 1, stew: 0 }, potions: 1,
      bag: [], gear: { weapon: null, hat: null, armour: null, charm: null }, nid: 1,
      zone: 0, at: -1, cur: 0, kills: {}, left: 0, fight: null, wantBoss: false,
      nerve: 1, auto: 0, lights: true, buff: 0, form: '', slob: 0, awake: 0,
      cuddle: 0, bandage: 0, trophies: [], replay: null, loot: null,
      tot: { kills: 0, bosses: 0, fled: 0, downs: 0, coins: 0, items: 0, sold: 0 }, log: [], sex: sex || pick(['m', 'f'])
    });
  }
  // Fills in anything an older save lacks.
  function migrate(s) {
    const d = { pid: 1, npid: 2, life: lifespan(), inh: 0, wound: 0, gen: 1, kc: s.tot.kills, fur: wild('fur'), mark: 0, kin: null, pa: [], out: true, old: false, egg: 0, crit: 0, loo: 80, going: 0,
      mate: null, kids: [], crush: null, meet: null, dateT: 0, eggT: 0, heir: 0, past: [], rites: [], own: {}, house: 0, fresh: 0, toyT: 0, danceT: 0, robT: 0, dream: 0, sweet: false, shop: null, era: 0, seen: 0, friends: [], gang: '', visit: null, visT: 0, helpT: 0, pal: 0, cool: {}, joy: 70, reel: [], door: null, doorT: s.t + H * 1000, robT: s.t + (3 + rnd() * 6) * 24 * H * 1000, law: null, bodies: [], post: [], gone: [], began: s.born, doing: null, passT: 0, strT: 0, meetK: 'love', flirts: 0, flame: null, rival: null };
    for (const k in d) if (s[k] === undefined) s[k] = d[k];
    s.tot.did = s.tot.did || 0;
    // Partner, children and sweetheart need the newer fields too, not only the head of the house.
    for (const p of [s, s.mate, ...s.kids, s.crush && s.crush.p, s.meet, s.flame, s.rival, ...s.friends.map(q => q.p)]) if (p) { if (!p.em) p.em = {}; if (!p.why2) p.why2 = {}; if (!Number.isFinite(p.trait)) p.trait = Math.floor(rnd() * TRAITS.length); if (!Number.isFinite(p.loo)) p.loo = 80; if (!Number.isFinite(p.going)) p.going = 0; if (!Number.isFinite(p.crit)) p.crit = 0; if (!p.dna) p.dna = plain(p.fur); if (!p.hid) p.hid = genes(); } // older creatures keep their looks but carry new genes
    return s;
  }
  const fullname = (s, sex) => { const used = [s, s.mate, ...s.kids, ...s.past.slice(-6).map(p => ({ name: p.n }))].filter(Boolean).map(p => p.name), f = NAMES[sex].filter(n => !used.includes(n)); return pick(f.length ? f : NAMES[sex]); };
  function person(s, o) {
    const sex = o.sex || pick(['m', 'f']), { fur, mark, ...dna } = genes();
    return { pid: s.npid++, name: fullname(s, sex), sex, born: s.t, life: lifespan(), lvl: 1, xp: 0, str: 0, agi: 0, vit: 0, inh: 0, gear: { weapon: null, hat: null, armour: null, charm: null }, hp: 40, hurt: 0, heal: 0, wound: 0, form: '', slob: 0, awake: 0, gen: 1, kc: 0, fur, mark, dna, hid: genes(), kin: null, pa: [], out: true, old: false, egg: 0, crit: 0, loo: 80, going: 0, em: {}, why2: {}, trait: Math.floor(rnd() * TRAITS.length), ...o };
  }
  const everyone = s => s.mate ? [s, s.mate, ...s.kids] : s.kids.length ? [s, ...s.kids] : [s];
  const folks = s => everyone(s).filter(p => !p.egg);
  const grown = p => p.lvl >= GROWN;
  const elder = (s, p) => s.t - p.born > p.life * 800;
  const byId = (s, id) => everyone(s).find(p => p.pid === id);
  const mine = (s, p) => p.pa.includes(s.pid);
  // Who goes out: the head, the mate and up to two youngsters who are big enough.
  const party = s => { const ok = p => p.out && !p.egg && !p.hurt && !p.going && p.lvl >= 5 && p.hp > stats(p, null, s).max * 0.5; return [s, ...(s.mate && ok(s.mate) ? [s.mate] : []), ...s.kids.filter(ok).slice(0, 2)]; };
  const note = (s, m) => { s.log.push({ t: s.t, m }); if (s.log.length > 60) s.log.shift(); };

  // Noteworthy moments, kept so they can be watched again. w = how much it matters; the least important go first.
  // ppl are the creatures in the scene; x can hold a fight snapshot (f, look, cheers, len) or an item.
  function mark(s, k, w, m, ppl, x) {
    s.reel.push({ t: s.t, k, w, m, l: ppl.filter(Boolean).slice(0, 4).map(p => p.stage ? p : look(p, s)), z: s.cur, ...x });
    const fs = s.reel.filter(q => q.f); if (fs.length > 4) { const q = fs.reduce((a, b) => b.w - b.t / 2e7 < a.w - a.t / 2e7 ? a : b); delete q.f; delete q.cheers; }
    if (s.reel.length > 18) { const v = q => q.w - (s.t - q.t) / (6 * H * 1000); s.reel.splice(s.reel.indexOf(s.reel.reduce((a, b) => v(b) < v(a) ? b : a)), 1); } // old news matters less
  }

  // ---- stats
  // Household comfort: all of the head's gear, a third of everyone else's, plus furniture and the house.
  const gcf = (p, k) => { let v = 0; for (const sl of SLOTS) { const i = p.gear[sl]; if (i && i.cf[k]) v += i.cf[k]; } return v; };
  function cf(s, k) {
    let v = gcf(s, k); if (s.mate) v += gcf(s.mate, k) / 3; for (const p of s.kids) v += gcf(p, k) / 3;
    for (const g in s.own) { const G = GOODS[g]; if (s.own[g] && G.cf && G.cf[k]) v += G.cf[k]; }
    if (k === 'mood' || k === 'clean') v += s.house * 0.06;
    return Math.min(0.75, v);
  }
  // An item's full card: damage, armour, health and every bonus, with upgrades counted in.
  const cards = new WeakMap();
  function sheet(i) {
    const c = cards.get(i); if (c && c.up === i.up) return c.v;
    const [m, basic, uni, size] = KIND[i.slot][i.k], u = upm(i), g = 1 + 0.2 * i.r, v = { atk: i.atk * u, hp: i.hp * u, def: i.def * u, fx: { ...i.fx } }; v[MAIN[i.slot]] *= m;
    for (const k in basic) v.fx[k] = (v.fx[k] || 0) + (basic[k] > 0 ? basic[k] * g : basic[k]);
    v.fx[uni] = (v.fx[uni] || 0) + (uni === 'save' ? 1 : size * g); v.uni = uni;
    cards.set(i, { up: i.up, v }); return v;
  }
  const upm = i => Math.pow(1.13, i.up);
  function stats(s, gear, h) { // h: the household, when s is not its head
    h = h || s;
    gear = gear || s.gear;
    let atk = 5, hp = 40, def = 2;
    const fx = { crit: 0.05, leech: 0, speed: 0, thorns: 0, burn: 0, multi: 0, dodge: 0.03, edge: 0, exec: 0, stun: 0, opener: 0, zap: 0, feast: 0, luck: 0, block: 0, guard: 0, counter: 0, rage: 0, regen: 0, greed: 0, save: 0 };
    for (const sl of SLOTS) {
      const i = gear[sl]; if (!i) continue;
      const u = sheet(i); atk += u.atk; hp += u.hp; def += u.def;
      for (const k in u.fx) fx[k] += u.fx[k];
    }
    const L = 1 + 0.05 * (s.lvl - 1);
    atk *= L * (1 + 0.025 * s.str); hp *= L * (1 + 0.03 * s.vit); def *= L;
    if (h.buff > h.t) atk *= 1.2;
    if (h.mood >= 80) atk *= 1.15; else if (h.mood < 30) atk *= 0.8;
    fx.speed += 0.012 * s.agi; fx.dodge = Math.min(0.5, fx.dodge + 0.006 * s.agi); fx.crit = Math.min(0.8, fx.crit); fx.speed = Math.max(-0.4, fx.speed); fx.block = Math.min(0.5, fx.block); fx.stun = Math.min(0.4, fx.stun); fx.guard = Math.min(0.7, fx.guard);
    return { atk, max: hp, def, ...fx };
  }
  function power(s, gear, h) {
    const p = stats(s, gear, h);
    const off = p.atk * (1 + p.speed) * (1 + p.crit) * (1 + p.multi) * (1 + p.burn * 0.8) * (1 + p.crit * p.edge) * (1 + p.exec * 0.35) * (1 + p.zap * 1.2) * (1 + p.opener * 0.08) * (1 + p.rage * 0.08);
    const dfn = (p.max + p.def * 9) * (1 + p.leech * 3) * (1 + p.thorns * 0.25) / (1 - p.dodge) * (1 + p.stun * 0.7) * (1 + p.block * 0.7) * (1 + p.guard * 0.15) * (1 + p.regen * 15) * (1 + p.counter * p.dodge) * (p.save ? 1.12 : 1) * (1 + p.feast * 0.3) * (1 + p.luck * 0.1) * (1 + p.greed * 0.1);
    return Math.sqrt(off * dfn);
  }
  const comfort = i => { let c = 0; for (const k in i.cf) c += i.cf[k]; return Math.round(c * 100); };
  const itemPower = (s, i, h) => power(s, { ...s.gear, [i.slot]: i }, h) - power(s, { ...s.gear, [i.slot]: null }, h);
  const next = l => Math.round(16 * Math.pow(1.24, l - 1));
  const stage = s => s.mode === 'egg' || s.egg ? 'egg' : s.lvl < 5 ? 'baby' : s.lvl < 11 ? 'child' : s.lvl < 20 ? 'teen' : (s.form || 'brute');

  // ---- items
  function makeItem(s, T, r, sl) {
    const slot = sl || pick(SLOTS), k = Math.floor(rnd() * BASES[slot].length), m = Math.pow(G, T) * RMUL[r] * (0.9 + rnd() * 0.2);
    const it = { id: s.nid++, slot, k, T, r, up: 0, n: pick(ADJ[r]) + ' ' + BASES[slot][k], fx: {}, cf: {} };
    base(it, m);
    const add = (o, keys, v) => { const c = keys.filter(x => !(x in o)); if (c.length) { const x = pick(c); o[x] = Math.round(v(x) * 1000) / 1000; } };
    for (let i = 0; i < r + (slot === 'charm' ? 1 : 0); i++) add(it.fx, POOL[slot], x => FX[x][0] * (0.8 + rnd() * 0.5) * (1 + r * 0.15));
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
    if (it.r >= 3) feelAll(s, 'excited', 25, `Found ${it.n}`); if (it.r >= 3) mark(s, 'item', it.r, `Found ${it.n}`, [s], { it: { slot: it.slot, k: it.k, r: it.r } }); if (it.r >= 2) note(s, `Found ${it.n} (${RAR[it.r]})`);
    ev && ev({ k: 'loot', it });
    stash(s, it);
  }
  const better = (s, p, it) => { const old = p.gear[it.slot]; if (!old) return true; const a = itemPower(p, it, s), b = itemPower(p, old, s), d = comfort(it) - comfort(old); return s.auto === 1 ? d > 0 || (d === 0 && a > b) : a > b; };
  // A find goes to whoever it helps, head first; what they take off is offered down the line, then the bag.
  function stash(s, it) {
    if (s.auto < 2) for (const p of folks(s)) if (better(s, p, it)) { const old = wear(s, p, it); return old && stash(s, old); }
    s.bag.push(it);
    while (s.bag.length > BAG) sell(s, s.bag.reduce((a, b) => itemPower(s, b) < itemPower(s, a) ? b : a).id);
  }
  function outfit(s) { if (s.auto < 2) for (const it of s.bag.splice(0)) stash(s, it); }
  function wear(s, p, it) { const f = p.hp / stats(p, null, s).max, old = p.gear[it.slot]; p.gear[it.slot] = it; p.hp = Math.min(1, f) * stats(p, null, s).max; return old; }
  function equip(s, id, p) {
    const i = s.bag.findIndex(x => x.id === id); if (i < 0) return;
    const old = wear(s, p || s, s.bag.splice(i, 1)[0]); if (old) s.bag.push(old);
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
  function makeFight(s, e, full) {
    const tm = party(s), pw = tm.length > 1 ? power(s) : 1, n = tm.slice(1).reduce((a, p) => a + Math.min(1, power(p, null, s) / pw), 0), mk = (p, i) => { const q = stats(p, null, s); return { ...q, hp: full ? q.max : Math.min(p.hp, q.max), cd: 0.8 + i * 0.35 }; };
    e = { ...e, max: e.max * (1 + 0.5 * n), atk: e.atk * (1 + 0.25 * n) }; // foes bring more to a family fight
    return { p: mk(s, 0), al: tm.slice(1).map((p, i) => ({ ...mk(p, i + 1), pid: p.pid, name: p.name, kid: !grown(p), look: look(p, s) })), e: { ...e, hp: e.max, cd: 1.3, n8: 0, wind: 0 }, tick: 0, rng: Math.floor(rnd() * 1e9), rage: 0, cheers: [], cheerT: -9, burnT: 0, bd: 0, flee: e.boss ? 0 : NERVE[s.nerve].flee, end: '' };
  }
  function stepFight(f, ev) {
    if (f.end) return;
    f.tick++; const t = f.tick * STEP, e = f.e, R = mulberry(f.rng + f.tick * 7919), team = f.al && f.al.length ? [f.p, ...f.al] : [f.p];
    if (f.cheers.includes(f.tick)) { f.rage = Math.min(100, f.rage + 5); f.cheerT = t; }
    const hitE = (d, o) => { e.hp -= d; ev && ev({ k: 'hitE', d, ...o }); };
    if (f.burnT > 0) { f.burnT -= STEP; if (f.tick % 5 === 0) hitE((f.bd || f.p.atk * f.p.burn) * 0.35, { burn: 1 }); }
    e.cd -= STEP;
    team.forEach((p, who) => {
      if (p.hp <= 0 || p.shy) return;
      if (p.regen) p.hp = Math.min(p.max, p.hp + p.max * p.regen * STEP);
      p.cd -= STEP; if (p.cd > 0) return;
      p.cd += 1.25 / (1 + p.speed);
      const sup = f.rage >= 100; if (sup) f.rage = 0;
      const n = R() < p.multi ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const cr = R() < p.crit, d = p.atk * (0.85 + R() * 0.3) * (cr ? 2 * (1 + (p.edge || 0)) : 1) * (sup ? 3 : 1) * (p.opener && !p.hits ? 1 + p.opener : 1) * (p.exec && e.hp < e.max * 0.35 ? 1 + p.exec : 1);
        p.hits = 1;
        hitE(d, { cr, sup, second: i, who }); p.hp = Math.min(p.max, p.hp + d * p.leech * 0.5);
      }
      if (p.zap && R() < p.zap) hitE(p.atk * 1.2, { zap: 1, who });
      if (p.stun && R() < p.stun && !(e.wind > 0)) { e.cd = Math.max(e.cd, 0) + 0.9; ev && ev({ k: 'stun' }); }
      if (p.burn) { f.burnT = 2.5; f.bd = p.atk * p.burn; }
      if (!sup) f.rage = Math.min(100, f.rage + (who ? 2 : 6) * (1 + (p.rage || 0)));
    });
    if (e.hp > 0) {
      let slam = false, strike = false;
      if (e.wind > 0) { e.wind -= STEP; if (e.wind <= 0) { slam = strike = true; e.cd = e.every; } }
      else if (e.cd <= 0) {
        e.n8++;
        if (e.boss && e.n8 % 4 === 0) { e.wind = 1.5; ev && ev({ k: 'wind' }); }
        else { strike = true; e.cd += e.every; }
      }
      if (strike) {
        const up = team.filter(p => p.hp > 0 && !p.shy && !p.kid), p = up.length > 1 ? up[Math.floor(R() * up.length)] : up[0], who = team.indexOf(p);
        const dodge = p.dodge + (slam && t - f.cheerT < 1.2 ? 0.45 : 0);
        if (R() < dodge) { ev && ev({ k: 'dodge', slam, who }); if (p.counter) hitE(p.atk * p.counter, { zap: 1, who }); }
        else {
          const a = e.atk * (0.85 + R() * 0.3) * (slam ? 2.4 : 1) * (t > 45 ? 1 + (t - 45) * 0.08 : 1); let d = a * a / (a + p.def);
          if (slam && p.guard) d *= 1 - p.guard;
          if (p.block && R() < p.block) { d *= 0.35; ev && ev({ k: 'block', who }); }
          if (p.save && d >= p.hp) { p.save = 0; d = Math.max(0, p.hp - p.max * 0.15); p.hp = Math.max(p.hp, p.max * 0.15); ev && ev({ k: 'save', who }); }
          if (who && !slam) d = Math.min(d, p.max * 0.35);
          p.hp = Math.max(0, p.hp - d); f.rage = Math.min(100, f.rage + 8); ev && ev({ k: 'hitP', d, slam, who, ko: p.hp <= 0 });
          if (who && p.hp > 0 && p.hp < p.max * 0.36) p.shy = true; // a weakened relative steps back; only a boss slam can floor one. Children are shielded.
          if (p.thorns) hitE(d * p.thorns, { thorn: 1 });
        }
      }
    }
    const down = team.every(p => p.hp <= 0 || p.shy || p.kid);
    if (e.hp <= 0) f.end = 'win';
    else if (down) f.end = 'down';
    else if (e.hp / e.max > 0.12 && !e.boss && f.p.hp / f.p.max < f.flee) f.end = 'flee'; // the family carries a fallen leader home
  }
  const cheer = f => { if (f.end || f.tick - (f.cheers[f.cheers.length - 1] || -9) < 3) return false; f.cheers.push(f.tick + 1); return true; };
  function odds(s, T, boss, full) {
    let w = 0; const n = 14;
    for (let i = 0; i < n; i++) { const f = makeFight(s, enemy(T, boss), full); while (!f.end) stepFight(f); if (f.end === 'win') w++; }
    return w / n;
  }

  const need = T => 30 + 130 * T;
  const bossReady = s => (s.kills[s.zone] || 0) >= need(s.zone);
  const zoneName = T => ZONES[T % 8].n + (T >= 8 ? ' ' + 'I'.repeat(1 + Math.floor(T / 8)) : '');

  function unfit(s) {
    if (s.hurt) return 'is badly hurt'; if (s.sick) return 'is sick';
    if (s.fed < 12) return 'is too hungry'; if (s.rest < 12) return 'is too tired';
    if (s.clean < 8) return 'feels too grubby'; if (s.mood < 10) return 'is too bored'; return '';
  }
  function sendOut(s, boss) {
    if (!boss && s.crush && s.t >= s.dateT) return goDate(s);
    if (boss) { s.cur = s.zone; s.wantBoss = true; s.left = 1; }
    else {
      s.wantBoss = false; s.left = 8;
      if (s.at >= 0) s.cur = Math.min(s.at, s.zone);
      else { s.cur = s.zone; while (s.cur > 0 && odds(s, s.cur, false, true) < 0.85) s.cur--; }
      if (s.cur === s.zone && bossReady(s) && NERVE[s.nerve].boss < 1 && odds(s, s.zone, true) >= NERVE[s.nerve].boss) { s.wantBoss = true; s.left = 1; }
    }
    s.mode = 'walk'; s.timer = 4;
  }
  function goHome(s) { s.mode = 'back'; s.timer = 3; s.fight = null; s.snap = null; s.wantBoss = false; s.doing = null; s.pal = 0; }
  const out = s => ['walk', 'do', 'fight', 'won', 'back', 'meet', 'date'].includes(s.mode);

  // Youngsters can only grow as fast as their age allows.
  const capOf = (s, p) => { if (p === s || p === s.mate) return 999; const h = (s.t - p.born) / 3600000; return h < 6 ? 4 : h < 18 ? 10 : h < 36 ? 19 : 999; };
  function xp(s, n, ev, p) {
    p = p || s; p.xp += n * (0.85 + 0.003 * joy(s, p)); // happy creatures learn faster
    while (p.xp >= next(p.lvl)) {
      if (p.lvl >= capOf(s, p)) { p.xp = next(p.lvl) - 1; return; }
      p.xp -= next(p.lvl); const a = stage(p), f = p.hp / stats(p, null, s).max; p.lvl++;
      if (p.lvl === GROWN) p.form = p.slob / Math.max(1, p.awake) > 0.3 ? 'grub' : p.agi > p.str && p.agi >= p.vit ? 'dasher' : p.vit > p.str ? 'bulwark' : 'brute';
      p.hp = Math.max(f, 0.8) * stats(p, null, s).max;
      const b = stage(p); feel(p, 'proud', a !== b ? 40 : 3, a !== b ? 'Growing up' : 'Reached level ' + p.lvl); ev && ev({ k: 'level', evo: a !== b, p });
      if (a !== b) mark(s, 'grow', p.lvl === GROWN ? 7 : 4, `${p.name} ${p.lvl === GROWN ? 'is all grown up' : 'evolved'}!`, [p]); if (a !== b) note(s, `${p.name} ${p.lvl === GROWN ? 'is all grown up' : 'evolved'}! (level ${p.lvl})`); else if (p === s && p.lvl % 5 === 0) note(s, `${p.name} reached level ${p.lvl}`);
    }
  }

  // ---- feelings. Each creature carries its own, 0 to 100, in p.em; p.why2 remembers what caused them.
  // [name, good or bad, fades per hour]
  const FEEL = {
    lonely: ['Lonely', 0, 0], worry: ['Worried', 0, 6], grief: ['Grieving', 0, 1.5], angry: ['Angry', 0, 4], jealous: ['Jealous', 0, 3], shame: ['Embarrassed', 0, 5],
    proud: ['Proud', 1, 9], loved: ['Loved', 1, 6], excited: ['Excited', 1, 11]
  };
  const BAD = Object.keys(FEEL).filter(k => !FEEL[k][1]), GOOD = Object.keys(FEEL).filter(k => FEEL[k][1]);
  // Personalities change how strongly things are felt. Saves store the index: only add to the end.
  const TRAITS = [
    ['Cheerful', 'Shakes off most bad feelings', { lonely: 0.75, worry: 0.7, grief: 0.8, angry: 0.7, jealous: 0.7, shame: 0.7 }], ['Shy', 'Happy alone, but easily embarrassed', { lonely: 0.5, shame: 1.6 }], ['Sociable', 'Needs company and makes friends fast', { lonely: 1.5, bond: 1.4 }],
    ['Hot-headed', 'Quick to anger, quick to feel proud', { angry: 1.8, proud: 1.3 }], ['Worrier', 'Frets about everyone', { worry: 1.7, loved: 1.3 }], ['Tough', 'Hides fear and sadness well', { worry: 0.5, grief: 0.6 }], ['Softie', 'Feels love and loss deeply', { grief: 1.5, loved: 1.6 }],
    ['Show-off', 'Lives for praise, hates to look silly', { proud: 1.7, shame: 1.6 }], ['Clingy', 'Wants you all to itself', { jealous: 1.9, lonely: 1.3, loved: 1.4 }], ['Easygoing', 'Hardly ever cross or jealous', { angry: 0.3, jealous: 0.3 }]
  ];
  const tmul = (p, k) => (TRAITS[p.trait] || TRAITS[0])[2][k] || 1;
  function feel(p, k, n, why) { const v = p.em[k] || 0; p.em[k] = clamp(v + (n > 0 ? n * tmul(p, k) : n), 0, 100); if (n > 0 && why && (n >= 8 || !v)) p.why2[k] = why; if (p.em[k] <= 0 || n < 0 && p.em[k] < 1) { delete p.em[k]; delete p.why2[k]; } }
  const feelAll = (s, k, n, why, not) => { for (const p of folks(s)) if (p !== not) feel(p, k, n, why); };
  const worst = p => BAD.reduce((a, k) => (p.em[k] || 0) > (a ? p.em[a] : 0) ? k : a, ''); // the strongest bad feeling, if any
  const best = p => GOOD.reduce((a, k) => (p.em[k] || 0) > (a ? p.em[a] : 0) ? k : a, '');
  // Overall happiness: the four needs, friends, and everything that is felt.
  const WEIGH = { lonely: 0.3, worry: 0.28, grief: 0.4, angry: 0.28, jealous: 0.25, shame: 0.22, proud: 0.12, loved: 0.18, excited: 0.12 };
  const circle = s => s.friends.reduce((a, f) => a + (f.sore ? 0 : f.bond), 0) / 100; // how much friendship there is, 0 to 5
  function joy(s, p) {
    let v = 4 + s.fed * 0.17 + s.clean * 0.1 + s.mood * 0.32 + s.rest * 0.11 + Math.min(10, circle(s) * 5) - (p.hurt ? 15 : 0) - (s.sick ? 8 : 0), up = 0;
    for (const k in p.em) if (FEEL[k][1]) up += p.em[k] * WEIGH[k]; else v -= p.em[k] * WEIGH[k]; return clamp(v + Math.min(18, up), 0, 100); // good feelings help, but can't make up for everything
  }
  const joyAll = s => { const F = folks(s); return F.length ? F.reduce((a, p) => a + joy(s, p), 0) / F.length : 70; };
  // Runs about once a minute: feelings fade, and needs and company stir up new ones.
  function stir(s, h, ev) {
    const F = folks(s), hurt = F.find(p => p.hurt === 1), company = (F.length - 1) * 0.6 + circle(s), trouble = hurt ? `${hurt.name} is badly hurt` : s.sick ? `${s.name} is ill` : s.fed < 15 ? 'There is hardly any food' : '';
    for (const p of F) {
      for (const k in p.em) feel(p, k, -FEEL[k][2] * h);
      if (p.lvl >= 3) feel(p, 'lonely', 7 * h / (1 + company * 0.8), s.friends.length ? 'Misses seeing friends' : 'Has no friends yet');
      if (trouble) feel(p, 'worry', 16 * h, trouble); if (s.soiled && p.pid === s.soiler) feel(p, 'shame', 10 * h, 'Had an accident');
    }
    for (const f of s.friends.slice()) {
      f.bond = Math.max(5, f.bond - h * 0.5);
      if (s.t - f.p.born > f.p.life * 1000) { s.friends = s.friends.filter(q => q !== f); feel(s, 'grief', 20 + f.bond * 0.3, `Old friend ${f.p.name} died`); note(s, `Old friend ${f.p.name} died of old age`); mark(s, 'pass', 7, `Old friend ${f.p.name} died`, [s]); ev && ev({ k: 'lostpal', p: f.p }); }
    }
    if (F.length > 1 && rnd() < h * 0.25) { // family life goes on while nobody is watching
      const a = pick(F), b = pick(F.filter(p => p !== a)), heat = (a.em.angry || 0) + (b.em.angry || 0) + (a.em.jealous || 0) + (b.em.jealous || 0); chatted(s, a, b, rnd() < 0.25 + heat / 300);
    }
    const kids = F.filter(p => s.kids.includes(p) && !grown(p)); if (kids.length > 1 && rnd() < h * 0.12) { const a = pick(kids), b = pick(kids.filter(p => p !== a)); feel(a, 'jealous', 35, `${b.name} gets more attention`); }
    s.joy = joyAll(s);
    if (s.bodies.length) { for (const p of F) feel(p, 'worry', 30 * h, 'Bodies on the floor!'); s.clean = Math.max(0, s.clean - 12 * h); }
    // a good friend sometimes notices that somebody is lonely, and just turns up
    if (s.mode === 'home' && !s.visit && s.t >= s.visT && (s.em.lonely || 0) > 40 && rnd() < h * 0.6 && canHost(s) === '' && pals(s).some(f => f.bond >= 40)) invite(s, 'hang', ev, 1);
  }
  // Ways to put feelings right. [name, what it does, feeling it treats, how much, minutes before it can be done again]
  const FIX = {
    talk: ['Heart to heart', 'Eases the strongest feeling', '', 30, 30], tea: ['A cup of tea', 'Calms worries', 'worry', 45, 60], pillow: ['Pillow fight', 'Gets the anger out', 'angry', 50, 60],
    candle: ['Light a candle', 'Remember them together', 'grief', 30, 180], special: ['Time for just us', 'Nobody else allowed', 'jealous', 55, 60], pep: ['Pep talk', 'It could happen to anyone', 'shame', 50, 60], hug: ['Big hug', 'You are not alone', 'lonely', 25, 40]
  };
  const coolFor = (s, p, k) => Math.max(0, Math.ceil(((s.cool[k + p.pid] || 0) - s.t) / 60000));
  const fixes = p => Object.keys(FIX).filter(k => k === 'talk' || (p.em[FIX[k][2]] || 0) >= 12);
  function fix(s, p, k) { // true if it helped
    if (coolFor(s, p, k)) return false; const F = FIX[k], w = F[2] || worst(p);
    for (const c in s.cool) if (s.cool[c] < s.t) delete s.cool[c]; s.cool[k + p.pid] = s.t + F[4] * 60000;
    if (k === 'candle') feelAll(s, 'grief', -F[3]); else if (w) feel(p, w, -F[3]);
    feel(p, 'loved', k === 'talk' || k === 'special' || k === 'hug' ? 25 : 10, 'You were there for ' + (p.sex === 'm' ? 'him' : 'her')); if (k === 'pep') feel(p, 'proud', 15, 'You believe in ' + (p.sex === 'm' ? 'him' : 'her')); s.mood = Math.min(100, s.mood + (k === 'pillow' ? 8 : 3)); return true;
  }
  // Two of the family had a talk at home, or friends did.
  function chatted(s, a, b, cross) { for (const [p, q] of [[a, b], [b, a]]) if (byId(s, p.pid)) { if (cross) feel(p, 'angry', 24, `Squabbled with ${q.name}`); else { feel(p, 'lonely', -12); feel(p, 'loved', 8, `A nice talk with ${q.name}`); const w = worst(p); if (w) feel(p, w, -5); } } }

  // ---- friends. s.friends = [{ p, bond 0-100, sore }]. A little gang that forms early and grows up together.
  const GANG = [['Puddle', 'Mud', 'Moon', 'Biscuit', 'Thunder', 'Turnip', 'Sock', 'Pickle', 'Comet', 'Bramble'], ['Pals', 'Gang', 'Club', 'Crew', 'Rascals', 'Bunch']], MAXPAL = 5;
  const pals = s => s.friends.filter(f => !f.sore), palOf = (s, pid) => s.friends.find(f => f.p.pid === pid);
  const closeness = f => f.sore ? 'Not speaking' : f.bond >= 75 ? 'Best friend' : f.bond >= 45 ? 'Good friend' : f.bond >= 20 ? 'Friend' : 'New friend';
  function bond(s, f, n) { f.bond = clamp(f.bond + (n > 0 ? n * tmul(s, 'bond') : n), 0, 100); }
  function befriend(s, p) {
    if (palOf(s, p.pid)) return; if (s.friends.length >= MAXPAL) s.friends.splice(s.friends.indexOf(s.friends.reduce((a, b) => b.bond < a.bond ? b : a)), 1);
    s.friends.push({ p, bond: 20 * tmul(s, 'bond'), sore: 0 }); note(s, `${s.name} made friends with ${p.name}`); mark(s, 'pal', 5, `${s.name} made friends with ${p.name}`, [s, p]);
    if (s.friends.length === 2 && !s.gang) { s.gang = `The ${pick(GANG[0])} ${pick(GANG[1])}`; note(s, `${s.name} and friends are now ${s.gang}!`); }
  }
  // Friends grow up alongside you.
  function growPal(s, p) { const l = Math.max(p.lvl, s.lvl - 2); if (l !== p.lvl) { p.lvl = l; const c = Math.floor(trainCap(p) / 3 * 0.6); p.str = p.agi = p.vit = c; p.hp = stats(p, null, s).max; } }
  function fallOut(s, f) { f.sore = 1; bond(s, f, -10); feel(s, 'angry', 30, `Fell out with ${f.p.name}`); note(s, `${s.name} fell out with ${f.p.name}`); mark(s, 'row', 5, `${s.name} fell out with ${f.p.name}`, [s, f.p]); }
  function makeUp(s, f) { f.sore = 0; bond(s, f, 12); feel(s, 'angry', -40); feel(s, 'loved', 20, `Made up with ${f.p.name}`); s.mood = Math.min(100, s.mood + 8); note(s, `${s.name} and ${f.p.name} made up`); mark(s, 'peace', 4, `${s.name} and ${f.p.name} made up`, [s, f.p]); }
  // Having friends round. [name, cost, what it does, extra needs it helps]
  const PARTY = { hang: ['Hang out', 0, 'Cures loneliness'], games: ['Games night', 15, 'Lots of fun, cools tempers', { mood: 30 }], feast: ['Dinner party', 40, 'Feeds everyone too', { fed: 45, mood: 12 }], sleep: ['Cosy film night', 20, 'Restful, calms worries', { rest: 25, mood: 15 }] };
  const canHost = s => !pals(s).length ? 'No friends to invite yet' : s.mode !== 'home' ? (s.mode === 'sleep' ? 'Asleep' : 'Nobody is home') : s.hurt || s.sick ? 'Not well enough' : s.visit ? 'Friends are already here' : s.bodies.length ? 'Not with bodies on the floor!' : s.door ? 'Someone is at the door' : s.t < s.visT ? `Friends are busy for ${Math.ceil((s.visT - s.t) / 60000)} min` : '';
  function invite(s, k, ev, self) {
    const no = canHost(s), c = PARTY[k][1]; if (no) return no; if (s.coins < c) return 'Not enough coins'; s.coins -= c;
    const g = pals(s).sort((a, b) => b.bond - a.bond).slice(0, self ? 1 : 3); g.forEach(f => growPal(s, f.p)); s.visit = { k, end: s.t + 150000, ids: g.map(f => f.p.pid) }; s.visT = s.t + 120 * 60000; ev && ev({ k: 'visit', who: g.map(f => f.p.name), self }); return '';
  }
  function endVisit(s, ev) {
    const v = s.visit, g = v.ids.map(i => palOf(s, i)).filter(Boolean), full = s.t >= v.end; s.visit = null; if (!full || !g.length) return;
    for (const f of g) bond(s, f, 12); const X = PARTY[v.k][3] || {}, nm = g.length > 1 ? 'friends' : g[0].p.name; for (const k in X) s[k] = Math.min(100, s[k] + X[k]); s.mood = Math.min(100, s.mood + 10);
    for (const p of folks(s)) { feel(p, 'lonely', p === s ? -70 : -45); feel(p, 'excited', 25, `Had ${nm} round`); feel(p, 'grief', -8); if (v.k === 'games') feel(p, 'angry', -40); if (v.k === 'sleep') feel(p, 'worry', -40); xp(s, gx(s.cur) * 1.5, ev, p); }
    note(s, `${s.name} had ${g.map(f => f.p.name).join(', ')} round`); mark(s, 'visit', 3, `${g.map(f => f.p.name).join(', ')} came round`, [s, ...g.map(f => f.p)]); if (v.k !== 'hang' && rnd() < 0.4) s.clean = Math.max(0, s.clean - 12); ev && ev({ k: 'bye' });
  }
  // A good friend can help out when things go wrong. It costs a little friendship.
  const FAVOUR = { food: ['Bring some dinner', 'Feeds everyone'], tidy: ['Help clean up', 'Washes and sweeps'], nurse: ['Help with nursing', 'One round of bandages, right away'], listen: ['Lend an ear', 'Eases worry, grief and anger'] };
  function favour(s, f, k) {
    if (f.sore) return 'Not speaking to you'; if (f.bond < 30) return 'Not close enough yet'; if (s.t < s.helpT) return `Ask again in ${Math.ceil((s.helpT - s.t) / 60000)} min`;
    if (k === 'food') { if (s.fed > 85) return 'Nobody is hungry'; s.fed = Math.min(100, s.fed + 45); } else if (k === 'tidy') { if (s.clean > 85 && !s.poops.length && !s.soiled) return 'Already spotless'; s.poops = []; s.soiled = false; s.clean = Math.min(100, s.clean + 45); }
    else if (k === 'nurse') { if (!folks(s).some(p => p.hurt)) return 'Nobody is hurt'; const b = s.bandage; bandage(s); s.bandage = Math.max(b, s.t); } else { if (!folks(s).some(worst)) return 'Everyone feels fine'; for (const q of ['worry', 'grief', 'angry']) feelAll(s, q, -25); }
    s.helpT = s.t + 180 * 60000; bond(s, f, -8); feelAll(s, 'loved', 12, `${f.p.name} came to help`); return '';
  }

  // ---- love and family
  const future = s => s.kids.some(k => k.egg || !elder(s, k)); // somebody young is left to carry on
  const canMeet = s => grown(s) && !s.mate && !s.crush && (!elder(s, s) || !future(s));
  const canEgg = s => s.mate && (!elder(s, s) && !elder(s, s.mate) || !future(s));
  const room = s => HOUSES[s.house].room - everyone(s).length;
  // Strangers turn up every few hours. Rivals and friends come at any age; romance needs a grown, single pet,
  // starts with flirting, and only turns into love after a few of those.
  function stranger(s, ev) {
    const single = canMeet(s), last = single && elder(s, s), x = rnd(), few = s.friends.length < 3, foe = !s.friends.length ? 0 : few ? 0.15 : single ? 0.28 : 0.4; let k = x < foe ? 'hate' : x < (single ? foe + (few ? 0.45 : 0.27) : 1) ? 'friend' : 'flirt';
    // Love can grow out of a close friendship: a slow, rare thing, and only once both are grown.
    const dear = single && pals(s).filter(f => f.bond >= 60 && f.p.sex !== s.sex && !elder(s, f.p)).sort((a, b) => b.bond - a.bond)[0], fond = dear && rnd() < 0.5;
    if (fond && k === 'friend' && rnd() < 0.3) k = 'flirt';
    if (last && rnd() < 0.6) k = 'love'; else if (k === 'flirt' && s.flirts > 0 && rnd() < 0.05 + 0.1 * s.flirts) k = 'love';
    const sw = k === 'flirt' || k === 'love', old = sw ? s.flame : k === 'hate' ? s.rival : null, know = k === 'friend' && s.friends.length && (s.friends.length >= MAXPAL || rnd() > (few ? 0.6 : 0.2)), p = know ? pick(s.friends).p : sw && fond ? dear.p : old && rnd() < 0.6 ? old : newcomer(s, !sw);
    if (palOf(s, p.pid)) growPal(s, p); else if (k === 'friend') p.born = s.born - rnd() * 12 * H * 1000;
    if (sw) s.flame = p; if (k === 'hate') s.rival = p;
    s.strT = s.t + (last ? 0.5 : 1.5 + rnd() * 2.5) * H * 1000; s.meet = p; s.meetK = k; s.mode = 'meet'; s.timer = 12; ev && ev({ k: 'spark', p, how: k });
  }
  function endMeet(s, ev) {
    const p = s.meet, k = s.meetK, say = t => ev && ev({ k: 'met', how: k, p, t }), all = n => { for (const q of folks(s)) xp(s, gx(s.cur) * n, ev, q); }; s.meet = null;
    const f = palOf(s, p.pid);
    if (k === 'love') { s.crush = { p, love: f ? 35 : 10, n: 0 }; feel(s, 'excited', 50, `Fell for ${p.name}`); mark(s, 'crush', 8, `${s.name} fell for ${f ? 'old friend ' : ''}${p.name}`, [s, p]); if (f) { s.friends = s.friends.filter(q => q !== f); s.flame = null; s.flirts = 0; s.dateT = s.t + 15 * 60000; note(s, `${s.name} fell in love with old friend ${p.name}!`); ev && ev({ k: 'crush', p, pal: 1 }); return goHome(s); } s.flame = null; s.flirts = 0; s.dateT = s.t + 15 * 60000; note(s, `${s.name} met ${p.name}. Sparks flew!`); ev && ev({ k: 'crush', p }); return goHome(s); }
    if (k === 'hate') {
      if (rnd() < 0.75) { note(s, `${s.name} picked a fight with ${p.name}`); return startFight(s, { ...enemy(s.cur, false, true), n: p.name, riv: look(p, s) }, ev); }
      all(0.5); s.mood = Math.max(0, s.mood - 3); if (rnd() < 0.3) { s.rival = null; befriend(s, p); feel(s, 'angry', -20); say(`${s.name} and ${p.name} made peace. Friends!`); } else { feel(s, 'angry', 12, `${p.name} was rude`); say(`${p.name} stormed off!`); }
    } else if (k === 'friend') {
      all(1.5); s.mood = Math.min(100, s.mood + 8); feel(s, 'lonely', -22); const g = rnd();
      if (!f) { befriend(s, p); say(`${s.name} and ${p.name} are friends now!`); return onward(s); }
      if (f.sore) { if (rnd() < 0.5) { makeUp(s, f); say(`${s.name} and ${p.name} made up!`); } else say(`${p.name} is still upset`); return onward(s); }
      if (rnd() < ((s.em.angry || 0) > 50 ? 0.25 : 0.06)) { fallOut(s, f); say(`${s.name} fell out with ${p.name}!`); return onward(s); }
      bond(s, f, 10); if (rnd() < 0.6 && s.left > 0 && !unfit(s)) { s.pal = p.pid; say(`${p.name} comes along!`); return startDo(s, ev, pick(['fish', 'swim', 'sights', 'bugs', 'picnic', 'explore', 'forage'])); }
      if (g < 0.35) { s.larder.cake++; say(`${p.name} shared a cake!`); } else if (g < 0.6) { const n = Math.round(gx(s.cur)) + 3; s.coins += n; s.tot.coins += n; say(`${p.name} gave you $${fmt(n)}!`); } else say(`A nice chat with ${p.name}`);
    } else {
      s.flirts++; all(1.5);
      if (rnd() < 0.3) { s.mood = Math.max(0, s.mood - 3); feel(s, 'shame', 22, `${p.name} wasn't impressed`); say(`${p.name} wasn't impressed`); } else { s.mood = Math.min(100, s.mood + 10); feel(s, 'excited', 25, `${p.name} winked`); if (f) bond(s, f, 6); note(s, `${s.name} flirted with ${p.name}`); say(`${p.name} winked at ${s.name}!`); }
    }
    onward(s);
  }
  // ---- things to do out there besides fighting. Food goes to the larder: feeding stays the owner's job.
  // Each is [chance, seconds, experience in fights' worth]
  const DO = { forage: [16, 14, 1.4], explore: [18, 16, 1.9], chest: [9, 12, 1.4], fish: [15, 18, 1.8], swim: [12, 15, 1.4], sights: [11, 14, 1.4], bugs: [10, 13, 1.4], picnic: [9, 14, 1.1] };
  const gx = T => 4 * Math.pow(1.45, T);
  function startDo(s, ev, k) {
    if (!k) { let x = rnd() * 100; for (k in DO) if ((x -= DO[k][0]) < 0) break; }
    s.doing = { k, d: DO[k][1] }; s.mode = 'do'; s.timer = DO[k][1]; s.left--; ev && ev({ k: 'do', d: k });
  }
  function endDo(s, ev) {
    const k = s.doing.k, T = s.cur, luck = rnd(), cheer = n => { s.mood = Math.min(100, s.mood + n); }, food = (f, n = 1) => { s.larder[f] += n; }; let t = '';
    s.doing = null; const buddy = s.pal && palOf(s, s.pal); s.pal = 0;
    if (buddy) { bond(s, buddy, 8); for (const p of party(s)) { feel(p, 'lonely', -14); feel(p, 'excited', 15, `A day out with ${buddy.p.name}`); } } if (k === 'sights') for (const p of party(s)) feel(p, 'worry', -15); if (k === 'swim' || k === 'bugs') for (const p of party(s)) feel(p, 'angry', -15);
    if (k === 'chest' && luck < 0.15) { ev && ev({ k: 'mimic' }); return startFight(s, { ...enemy(T, false, true), n: 'Mimic', mim: 1 }, ev); }
    s.tot.did++;
    if (k === 'chest') { const n = Math.round((4 + rnd() * 6) * (1 + T * 0.6)); s.coins += n; s.tot.coins += n; t = `$${fmt(n)} in the chest!`; if (luck > 0.7) gain(s, makeItem(s, T, rollRar(1.2)), ev); }
    else if (k === 'forage') { cheer(1); if (luck < 0.3) { food('berry'); t = 'Found some berries!'; } else if (luck < 0.33) { s.potions++; t = 'Found healing herbs!'; } else t = pick(['A tasty mushroom!', 'Munched some leaves', 'A pocket full of nuts']); }
    else if (k === 'fish') { if (luck < 0.25) { food('meat'); t = 'A big one! That is dinner'; } else if (luck < 0.35) { t = 'Caught an old boot'; } else t = pick(['A tiddler. Put it back', 'A shiny little fish!', 'It got away!']); cheer(1); }
    else if (k === 'swim') { s.clean = Math.min(100, s.clean + 4); cheer(2); t = 'Splish splash! Fresh and clean'; }
    else if (k === 'sights') { cheer(4); t = 'What a view!'; }
    else if (k === 'bugs') { cheer(2); t = pick(['Caught a butterfly!', 'So close!', 'A rare blue one!']); }
    else if (k === 'picnic') { cheer(2); for (const p of party(s)) { const m = stats(p, null, s).max; p.hp = Math.min(m, p.hp + m * 0.15); } t = 'A lovely picnic. Feeling better'; }
    else if (T === s.zone && !bossReady(s)) { s.kills[T] = (s.kills[T] || 0) + 4; t = 'Found tracks! The boss is closer'; }
    else t = pick(['Mapped a secret path', 'Found an odd old statue', 'Nothing but echoes']);
    const team = party(s); for (const p of folks(s)) xp(s, gx(T) * DO[k][2] * (team.includes(p) ? 1 : 0.4), ev, p);
    ev && ev({ k: 'did', d: k, t }); onward(s);
  }
  function startFight(s, e, ev) {
    s.fight = makeFight(s, e); s.mode = 'fight'; if (e.boss || e.rob) s.snap = { f: JSON.parse(JSON.stringify(s.fight)), look: look(s, s) };
    ev && ev({ k: 'meet', boss: e.boss });
  }
  // What next: carry on, or turn back when tired, hurt, needing the toilet or done for the day.
  function onward(s) { if (s.left > 0 && !(grown(s) && s.loo <= 5) && !unfit(s) && s.hp / stats(s).max > NERVE[s.nerve].flee + 0.15) { s.mode = 'walk'; s.timer = 4; } else goHome(s); }
  function newcomer(s, any) {
    const T = Math.max(0, s.zone - 2), lvl = any && !grown(s) ? s.lvl : Math.max(GROWN, s.lvl - Math.floor(rnd() * 4)), g = {}; for (const sl of SLOTS) g[sl] = makeItem(s, T, rnd() < 0.4 ? 1 : 0, sl);
    const p = person(s, { sex: any ? pick(['m', 'f']) : s.sex === 'm' ? 'f' : 'm', lvl, gear: g, gen: s.gen, form: pick(['brute', 'dasher', 'bulwark']), born: s.t - rnd() * 24 * H * 1000 });
    const c = Math.floor(trainCap(p) / 3 * 0.6); p.str = p.agi = p.vit = c; p.hp = stats(p, null, s).max; return p;
  }
  function goDate(s) { s.mode = 'date'; s.timer = 120; s.dateT = s.t + 75 * 60000; s.fight = null; s.wantBoss = false; s.gift = s.own.flowers > 0; if (s.gift) s.own.flowers--; }
  function endDate(s, ev) {
    const c = s.crush, g = 14 + rnd() * 8 + (s.mood > 70 ? 6 : 0) + (s.gift ? 14 : 0); c.love = Math.min(100, c.love + g); c.n++; s.mood = Math.min(100, s.mood + 20); feel(s, 'loved', 40, `A date with ${c.p.name}`); feel(s, 'lonely', -40);
    ev && ev({ k: 'dated', love: c.love });
    if (c.love >= 100) {
      s.mate = c.p; s.crush = null; s.eggT = 4 * H; note(s, `${s.mate.name} moved in with ${s.name}!`); mark(s, 'mate', 9, `${s.mate.name} moved in with ${s.name}`, [s, s.mate]); feel(s, 'loved', 70, `${s.mate.name} moved in`); feel(s.mate, 'loved', 70, `Moved in with ${s.name}`); makeRoom(s); outfit(s); ev && ev({ k: 'mate', p: s.mate });
    } else if (c.n === 1) note(s, `${s.name} had a first date with ${c.p.name}`);
    goHome(s);
  }
  function leave(s, p) { // a grown child or sibling sets up on their own
    const v = Math.round(40 * Math.pow(1.35, s.zone)); s.kids = s.kids.filter(k => k !== p); s.coins += v; note(s, `${p.name} moved out and left you $${fmt(v)}`); mark(s, 'leave', 6, `${p.name} moved out and left you $${fmt(v)}`, [s, p]); s.gone.push(p.name); if (s.gone.length > 4) s.gone.shift();
    for (const sl of SLOTS) if (p.gear[sl]) stash(s, p.gear[sl]); return v;
  }
  function makeRoom(s) { if (s.kids.some(k => mine(s, k))) return; while (room(s) < 1) { const k = s.kids.filter(k => !k.egg && grown(k)).sort((a, b) => a.born - b.born)[0]; if (!k) return; leave(s, k); } }
  // With an egg due and no space, the oldest child past half its life moves out. Never the chosen heir.
  function flyNest(s) { const k = s.kids.filter(k => !k.egg && grown(k) && k.pid !== s.heir && s.t - k.born > k.life * 500).sort((a, b) => a.born - b.born)[0]; if (k) leave(s, k); }
  function layEgg(s, ev) {
    const a = s, b = s.mate, q = inherit(a, b), av = k => Math.round((a[k] * q.lean + b[k] * (1 - q.lean)) * 0.4), o = { str: av('str'), agi: av('agi'), vit: av('vit') };
    const k = person(s, { ...o, inh: o.str + o.agi + o.vit, egg: s.t + H * 1000, gen: Math.max(a.gen, b.gen) + 1, hid: q.hid, kin: q.kin, pa: [a.pid, b.pid], trait: rnd() < 0.5 ? pick([a, b]).trait : Math.floor(rnd() * TRAITS.length) }); dress(k, q.g);
    s.kids.push(k); s.eggT = 12 * H; note(s, `${s.name} and ${b.name} have an egg!`); mark(s, 'egg', 5, `${s.name} and ${b.name} have an egg!`, [s, b]); ev && ev({ k: 'egg' });
  }
  const CRIT = 3; // rounds of nursing a critical pet needs before it can start to recover
  const needsNurse = s => folks(s).some(p => p.hurt === 1 && (!p.crit || p.crit === CRIT || s.t >= s.bandage));
  const heirOf = s => s.mate || s.kids.find(k => k.pid === s.heir && !k.egg) || s.kids.filter(k => !k.egg && grown(k)).sort((a, b) => b.born - a.born)[0] || s.kids.filter(k => !k.egg).sort((a, b) => a.born - b.born)[0] || s.kids[0]; // youngest grown child, else the biggest little one
  // Returns true if the fall was fatal. A deadly blow (grown-ups only) is a coin toss: die, or escape in critical condition.
  // The last of the line always escapes.
  function knock(s, p, e) {
    s.tot.downs++; const kid = s.kids.includes(p) && !grown(p); p.hp = 0;
    if (!kid && rnd() < (elder(s, p) ? 0.12 : 0.03)) {
      if (folks(s).length > 1 && rnd() < 0.5) return true;
      p.hurt = 1; p.heal = 0; p.wound = 0; p.crit = CRIT; feelAll(s, 'worry', 30, `Nearly lost ${p.name}`); mark(s, 'hurt', 8, `${p.name} nearly died fighting ${e.n}`, [p]); note(s, `${p.name} barely escaped ${e.n}. Critical! Needs lots of nursing`); return false;
    }
    p.hurt = kid ? 2 : 1; p.heal = kid ? 1500 : 0; p.wound = 0; note(s, kid ? `${p.name} got knocked about by ${e.n}` : `${p.name} was badly hurt by ${e.n}. Needs nursing!`); return false;
  }
  function endFight(s, ev) {
    const f = s.fight, e = f.e, team = [s], fell = []; s.hp = Math.max(0, f.p.hp); if (s.hp <= 0) fell.push(s);
    for (const a of f.al || []) { const p = byId(s, a.pid); if (!p) continue; team.push(p); p.hp = Math.max(0, a.hp); if (p.hp <= 0) fell.push(p); }
    if (s.snap) {
      if (e.boss) s.replay = { ...s.snap, cheers: f.cheers, end: f.end, t: s.t };
      const won = f.end === 'win'; mark(s, e.rob ? 'rob' : 'boss', e.rob ? 9.5 : won ? 6 : 7, e.rob ? (won ? `${s.name} fought off ${e.rob > 1 ? e.rob + ' robbers' : 'a robber'}!` : 'Robbers broke in and got away') : `${s.name} ${won ? 'beat' : 'lost to'} ${e.n}`, [s], { ...s.snap, cheers: f.cheers, len: f.tick * STEP }); s.snap = null;
    }
    s.rest = Math.max(0, s.rest - 0.35); s.clean = Math.max(0, s.clean - 0.12);
    ev && ev({ k: 'end', r: f.end, boss: e.boss });
    if (e.boss && f.end === 'win') for (const p of folks(s)) feel(p, 'proud', team.includes(p) ? 55 : 25, `Beat ${e.n}`);
    if (f.end === 'flee' && !e.riv) feel(s, 'shame', 10, `Ran away from ${e.n}`); if (f.end === 'down') for (const p of team) { feel(p, 'worry', 20, `Beaten by ${e.n}`); feel(p, 'shame', 12, `Lost to ${e.n}`); }
    if (e.riv) feel(s, f.end === 'win' ? 'proud' : 'angry', 25, `${f.end === 'win' ? 'Beat' : 'Lost to'} ${e.n}`);
    if (f.end === 'win') {
      const L = NERVE[s.nerve].loot * (1 + (f.p.luck || 0));
      for (const p of team) { const q = p === s ? f.p : (f.al || []).find(a => a.pid === p.pid); if (q && q.feast && p.hp > 0) p.hp = Math.min(q.max, p.hp + q.max * q.feast); }
      s.tot.kills++; s.mood = Math.min(100, s.mood + (e.boss ? 25 : 0.25)); s.kills[e.T] = (s.kills[e.T] || 0) + 1;
      const c = Math.round((1 + rnd() * 2) * (1 + e.T * 0.6) * (e.boss ? 25 : e.elite ? 4 : 1) * (1 + (f.p.greed || 0))); s.coins += c; s.tot.coins += c;
      const got = gx(e.T) * (e.boss ? 15 : e.elite ? 3 : 1);
      for (const p of folks(s)) { const with_ = team.includes(p); if (with_) p.kc++; xp(s, with_ ? got : got * 0.4, ev, p); }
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
      s.mood = Math.max(0, s.mood - 20);
      if (e.boss) s.kills[e.T] = Math.floor(need(e.T) * 0.6);
      goHome(s);
    }
    s.fight = null; if (e.rob) return endRob(s, f, fell, ev);
    if (e.riv) { // a scrap between scraplings bruises pride more than bones
      for (const p of fell) p.hp = stats(p, null, s).max * 0.15; note(s, `${s.name} ${f.end === 'win' ? 'won a scrap with' : f.end === 'flee' ? 'ran from' : 'lost a scrap with'} ${e.n}`); return;
    }
    const lost = fell.filter(p => knock(s, p, e)); if (fell.length && s.mode !== 'back') goHome(s);
    for (const p of lost) if (folks(s).length > 1) dieP(s, p, 'battle', ev); else { p.hurt = 1; p.heal = 0; p.crit = CRIT; }
  }

  // Rooms in a row: living room, kitchen, bathroom, then a bedroom, garden and playroom as the house grows.
  const rooms = s => 3 + s.house;
  const potty = s => { let n = 0; for (const p of folks(s)) if (p.loo < 95 && !p.going) { p.going = 30; n++; } return n; };

  // ---- somebody at the door. Every few hours while the family is at home. Unanswered callers sort themselves out.
  const caller = (s, x) => { const p = person(s, { lvl: 24, form: pick(['brute', 'dasher', 'bulwark']) }), l = look(p, s); return { name: p.name, look: { ...l, ...x } }; };
  const CALL = { mail: [32, 'red'], seller: [26, 'purple'], courier: [20, 'wood'], neighbour: [12, null], charity: [10, 'green'] };
  const treat = (s, big) => { const x = rnd(); return x < 0.3 ? { it: makeItem(s, Math.max(0, s.zone - 1), big ? 2 : 1) } : x < 0.65 ? { c: Math.round((15 + rnd() * 25) * (1 + s.zone * 0.4) * (big ? 2 : 1)) } : x < 0.9 ? { f: pick(['cake', 'stew', 'meat']) } : { potion: 1 }; };
  function give(s, g, ev) { // hands over a present and says what it was
    if (g.it) { gain(s, g.it, ev); return g.it.n; } if (g.c) { s.coins += g.c; s.tot.coins += g.c; return '$' + fmt(g.c); } if (g.f) { s.larder[g.f]++; return FOOD[g.f].n.toLowerCase(); } s.potions++; return 'some medicine';
  }
  function letter(s) {
    const L = [{ k: 'card', from: pick(['Auntie Prune', 'Grandpa Moss', 'Cousin Fig']), m: pick(['The beach is lovely. I ate all the sand.', 'It rained frogs here. Delicious!', 'Thinking of you. Wear a scarf.']) }, { k: 'bill', from: 'The water board', c: Math.round(12 * (s.house + 1) * (1 + s.zone * 0.15)), m: 'Too many baths. Please pay up.' }];
    const p = pals(s); if (p.length) { const f = pick(p); for (let i = 0; i < 2; i++) L.push({ k: 'pal', from: f.p.name, pid: f.p.pid, m: pick(['Remember that huge fish? Come out again soon!', 'I drew you. It looks like a potato. Sorry.', 'You are my favourite. Do not tell the others.']) }); }
    if (s.gone.length) L.push({ k: 'kin', from: pick(s.gone), c: Math.round(20 * (1 + s.zone * 0.4)), m: 'My new home is great. I miss your cooking. Here is a little something.' });
    if (s.crush) L.push({ k: 'love', from: s.crush.p.name, m: 'I think about you all day. Even when I am eating.' });
    if (s.tot.bosses >= 3) L.push({ k: 'fan', from: 'A small fan', m: `I want to be just like ${s.name} when I grow up!` });
    if (rnd() < 0.12) L.push({ k: 'prize', from: 'The grand raffle', c: Math.round(150 * (1 + s.zone * 0.5)), m: 'You have won a prize! No, really!' });
    return pick(L);
  }
  // Reading a letter. pay only matters for bills.
  function readLetter(s, l, pay) {
    s.post = s.post.filter(q => q !== l); const f = l.pid && palOf(s, l.pid);
    if (l.k === 'bill') { if (pay) { if (s.coins < l.c) return 'poor'; s.coins -= l.c; return 'Bill paid'; } feel(s, 'worry', 20, 'An unpaid bill'); return 'Straight in the bin'; }
    if (l.k === 'pal') { if (f) bond(s, f, 6); feel(s, 'lonely', -15); feel(s, 'loved', 12, `A letter from ${l.from}`); return `${l.from} is a good friend`; }
    if (l.k === 'love') { if (s.crush) s.crush.love = Math.min(99, s.crush.love + 6); feel(s, 'loved', 25, `A letter from ${l.from}`); return `${s.name} is blushing`; }
    if (l.k === 'fan') { feel(s, 'proud', 30, 'Fan mail!'); return `${s.name} feels famous`; }
    if (l.c) { s.coins += l.c; s.tot.coins += l.c; feel(s, l.k === 'kin' ? 'loved' : 'excited', 30, `A letter from ${l.from}`); return `$${fmt(l.c)} was inside!`; }
    s.mood = Math.min(100, s.mood + 8); return 'How sweet';
  }
  function ring(s, ev, k) {
    if (!k) { let x = rnd() * 100; for (k in CALL) if ((x -= CALL[k][0]) < 0) break; }
    const d = { k, p: caller(s, { cap: CALL[k][1] }), end: s.t + 150000 }, z = 1 + s.zone * 0.4;
    if (k === 'seller') { d.o = pick(['gear', 'box', 'snacks', 'book']); if (d.o === 'gear') { d.it = makeItem(s, s.zone, rnd() < 0.3 ? 3 : 2); d.c = Math.round(sellVal(d.it) * 4.5); } else d.c = Math.round({ box: 40, snacks: 38, book: 45 }[d.o] * z); }
    else if (k === 'courier') { d.wrong = rnd() < 0.35; d.got = treat(s, d.wrong); d.to = d.wrong ? pick(NAMES[pick(['m', 'f'])]) + ' next door' : s.name; } else if (k === 'mail') d.l = letter(s); else if (k === 'charity') d.c = Math.round(15 * z);
    s.door = d; s.doorT = s.t + (4 + rnd() * 5) * H * 1000; ev && ev({ k: 'door', d });
  }
  const shut = s => { const d = s.door; s.door = null; if (s.mode === 'home') s.timer = Math.max(s.timer, 12); return d; };
  // What you decide at the door. Returns what happened.
  function answer(s, a, ev) {
    const d = s.door, n = d.p.name; let t = '';
    if (d.k === 'seller') {
      if (a === 'haggle') { d.tried = 1; if (rnd() < 0.5) { d.c = Math.round(d.c * 0.7); d.end += 60000; return 'Oh, all right. Cheaper then!'; } shut(s); return `${n} left in a huff`; }
      if (a !== 'buy') { shut(s); return 'No thank you!'; } if (s.coins < d.c) return 'poor'; s.coins -= d.c; shut(s);
      if (d.o === 'gear') { gain(s, d.it, ev); t = `Bought ${d.it.n}`; } else if (d.o === 'snacks') { for (const f of ['berry', 'berry', 'cake', 'meat', 'stew']) s.larder[f]++; t = 'A hamper full of food!'; } else if (d.o === 'book') { for (const p of folks(s)) xp(s, next(p.lvl) * 0.25, ev, p); t = 'Everyone learned a lot!'; }
      else if (rnd() < 0.5) t = `Inside: ${give(s, treat(s, 1), ev)}!`; else { feel(s, 'angry', 25, `${n} sold you a box of socks`); t = 'Just a box of old socks!'; }
    } else if (d.k === 'courier') {
      shut(s); if (!d.wrong) t = `A parcel! ${give(s, d.got, ev)}`; else if (a === 'keep') { t = `You kept it: ${give(s, d.got, ev)}`; feel(s, 'shame', 35, "Opened someone else's parcel"); } else { feel(s, 'proud', 25, 'Did the right thing'); s.post.push({ k: 'kin', from: d.to, c: Math.round(18 * (1 + s.zone * 0.4)), m: 'You sent on my parcel. How kind! Please take this.' }); t = 'Sent to the right house'; }
    } else if (d.k === 'mail') { shut(s); s.post.push(d.l); t = 'You have post!'; }
    else if (d.k === 'neighbour') { if (a === 'give') { if (!s.larder.berry && !s.larder.cake && !s.larder.meat && !s.larder.stew) return 'The larder is empty'; s.larder[['berry', 'meat', 'stew', 'cake'].find(f => s.larder[f] > 0)]--; feel(s, 'proud', 15, 'Helped a neighbour'); feel(s, 'lonely', -20); s.post.push({ k: 'kin', from: n + ' next door', c: Math.round(12 * (1 + s.zone * 0.4)), m: 'Thank you for the food. You saved my dinner!' }); t = `${n} is so grateful!`; } else t = `${n} went away hungry`; shut(s); }
    else if (d.k === 'charity') { if (a === 'give') { if (s.coins < d.c) return 'poor'; s.coins -= d.c; feelAll(s, 'proud', 25, 'Gave to a good cause'); t = 'Every little helps. Bless you!'; } else t = 'Maybe next time'; shut(s); }
    mark(s, 'door', 2, t, [s, d.p.look]); return t;
  }
  function doorEnd(s, ev) {
    const d = shut(s), k = d.k; let t = '';
    if (k === 'police') { const L = s.law; if (!L) return; if (++L.tries < 4) { L.t = s.t + 4 * L.tries * H * 1000; t = 'The police called. They will be back'; } else { const c = Math.round(s.coins * 0.08); s.coins -= c; s.law = null; t = `The police gave up waiting. Fined $${fmt(c)}`; } note(s, t); if (L.tries !== 2 && L.tries !== 3) mark(s, 'law', 6, t, [s, d.p.look]); }
    else if (k === 'courier' && !d.wrong) { t = `A parcel came: ${give(s, d.got, ev)}`; note(s, t); mark(s, 'door', 2.5, t, [s, d.p.look]); }
    else if (k === 'mail') { s.post.push(d.l); if (s.post.length > 6) s.post.shift(); t = `A letter came from ${d.l.from}`; mark(s, 'door', 2, t, [s, d.p.look]); } else t = `${d.p.name} gave up and left`;
    ev && ev({ k: 'left', t });
  }
  // ---- robbers. Very rare: once or twice in a lifetime. They are fought in the living room, and then somebody has to tidy up.
  function rob(s, ev) {
    const n = 1 + Math.floor(rnd() * 3), T = s.zone + (n > 2 ? 1 : 0), g = Array.from({ length: n }, () => ({ ...caller(s, { mask: 1, cap: 'metal' }).look, weapon: pick([1, 4, 7]), armour: 1, hat: null, sex: 'm' })), e = enemy(T, false, true);
    s.robT = s.t + (5 + rnd() * 6) * 24 * H * 1000; s.lights = true; s.door = null; s.visit = null; s.wantBoss = false; s.left = 0; const w = s.gear.weapon;
    s.law = { t: s.t + (1 + rnd() * 2) * H * 1000, n, w: w ? BASES.weapon[w.k] : 'Bare paws', sus: 0, hid: 'On the floor', tries: 0, lost: 0 };
    ev && ev({ k: 'rob', n }); startFight(s, { ...e, max: e.max * (0.8 + 0.35 * n), n: n > 1 ? `${n} robbers` : 'Robber', riv: g[0], gang: g, rob: n }, ev); s.fight.flee = 0;
  }
  function endRob(s, f, fell, ev) {
    const won = f.end === 'win', e = f.e, L = s.law; s.mode = 'home'; s.timer = 90;
    for (const p of fell) { p.hp = stats(p, null, s).max * 0.2; p.hurt = 2; p.heal = 2400; p.wound = 0; }
    if (won) { s.bodies = e.gang.map((l, i) => ({ x: 14 + i * 17, l })); feelAll(s, 'proud', 30, 'Defended the house'); feelAll(s, 'worry', 25, 'Robbers broke in'); note(s, `${s.name} fought off ${e.rob > 1 ? e.rob + ' robbers' : 'a robber'} at home!`); }
    else { const c = Math.round(s.coins * 0.25); s.coins -= c; L.lost = c; L.hid = 'They got away'; const it = s.bag.length && s.bag.splice(Math.floor(rnd() * s.bag.length), 1)[0]; feelAll(s, 'worry', 55, 'Robbers broke in'); note(s, `Robbers broke in and took $${fmt(c)}${it ? ' and ' + it.n : ''}`); }
    ev && ev({ k: 'robbed', won, c: L.lost });
  }
  const HIDE = { bury: ['Bury them out back', 'Hard work. Looks a bit guilty', 'In the garden', 1], bins: ['Put them in the bins', 'Quick. Looks very guilty', 'In the bins', 2], phone: ['Phone the police', 'The honest way. They come soon', 'You took them away', -9] };
  function clearUp(s, k) {
    const h = HIDE[k], n = s.bodies.length; if (!n) return; s.bodies = []; s.clean = Math.max(5, s.clean - (k === 'bury' ? 15 : 8)); if (k !== 'phone') feel(s, 'shame', 15, 'Has something to hide'); feelAll(s, 'worry', -10);
    if (s.law) { s.law.hid = h[2]; s.law.sus = Math.max(0, s.law.sus + h[3]); if (k === 'phone') s.law.t = Math.min(s.law.t, s.t + 5 * 60000); }
    note(s, k === 'phone' ? 'The police took the robbers away' : k === 'bury' ? 'Buried the robbers in the garden' : 'Put the robbers out with the rubbish');
  }
  // Police questions. The truth is always the right answer; give your pet away and there is a fine.
  function police(s, ev) {
    const L = s.law, mix = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }, Q = (q, right, ...no) => { const a = mix([right, ...no]); return { q, a, r: a.indexOf(right) }; };
    if (s.bodies.length) { s.bodies = []; L.sus = 1; }
    const ws = mix(['Bare paws', ...BASES.weapon].filter(x => x !== L.w)), two = mix([1, 2, 3, 4].filter(x => x !== L.n)), one = Q('How many robbers were there?', '' + L.n, '' + two[0], '' + two[1]), arm = Q(`What did ${s.name} fight with?`, L.w, ws[0], ws[1]);
    const more = mix([Q('Who started it?', 'They broke in', 'We did', 'It was a party'), Q('Where are they now?', L.hid, 'What robbers?', 'At the shops'), Q(`Why is ${s.name} shaking?`, 'It was scary', 'Too much cake', 'Guilty secrets')]);
    s.door = { k: 'police', p: caller(s, { cap: 'blue', badge: 1 }), end: s.t + 240000, qs: mix([rnd() < 0.5 ? one : arm, ...more.slice(0, 2)]), i: 0, ok: 0 }; ev && ev({ k: 'door', d: s.door });
  }
  function reply(s, i) { // returns null while there are more questions
    const d = s.door, L = s.law || { sus: 0, lost: 0 }, right = d.qs[d.i].r === i; if (right) d.ok++; d.last = right; d.i++; d.end += 60000; if (d.i < d.qs.length) return null;
    shut(s); s.law = null; const clear = d.ok === 3 || d.ok === 2 && L.sus < 2; let t;
    if (clear) { feelAll(s, 'worry', -50); feelAll(s, 'proud', 30, 'Cleared by the police'); const c = L.lost ? Math.round(L.lost * (d.ok === 3 ? 0.8 : 0.5)) : d.ok === 3 ? Math.round(40 * (1 + s.zone * 0.5)) : 0; s.coins += c; t = L.lost ? `They found $${fmt(c)} of your money!` : c ? `Case closed. $${fmt(c)} reward!` : 'Case closed. Free to go!'; }
    else { const c = Math.round(s.coins * (d.ok === 2 ? 0.05 : 0.12)); s.coins -= c; feelAll(s, 'worry', 25, 'In trouble with the police'); feel(s, 'shame', 30, 'In trouble with the police'); t = `Very suspicious. Fined $${fmt(c)}`; }
    note(s, 'Police: ' + t); mark(s, 'law', 7, t, [s, d.p.look]); return { t, clear };
  }

  // ---- the world
  // The clock runs millions of steps when catching up, so comfort is re-added once a game minute and
  // top health only when level, gear, training or mood could have changed it.
  const cfs = new WeakMap(), maxes = new WeakMap();
  function cfq(s, k) { let c = cfs.get(s); if (!c || s.t >= c.t || s.t < c.t - 60000) cfs.set(s, c = { t: s.t + 60000, v: {} }); return k in c.v ? c.v[k] : c.v[k] = cf(s, k); }
  function maxq(p, s) { const g = p.gear, c = maxes.get(p), u = SLOTS.reduce((a, k) => a + (g[k] ? g[k].up : 0), p.vit * 100); if (c && c.l === p.lvl && c.u === u && c.a === g.weapon && c.b === g.hat && c.c === g.armour && c.d === g.charm) return c.m; const m = stats(p, null, s).max; maxes.set(p, { l: p.lvl, u, a: g.weapon, b: g.hat, c: g.armour, d: g.charm, m }); return m; }
  const robbable = s => s.lvl >= 12 && s.t >= s.robT && !s.law && !s.bodies.length && s.hp > stats(s).max * 0.6;
  function step(s, dt, busy, ev) {
    s.t += dt * 1000;
    if (s.mode === 'dead') return;
    if (s.kids.length) for (const k of s.kids) if (k.egg && s.t >= k.egg) hatch(s, k, ev);
    if (s.mode === 'egg') { s.timer -= dt; if (s.timer <= 0) { s.mode = 'home'; s.timer = 40; s.born = s.t; s.hp = stats(s).max; note(s, `${s.name} hatched`); mark(s, 'born', 8, `${s.name} hatched!`, [s]); outfit(s); ev && ev({ k: 'hatch' }); } return; }
    const away = out(s), asleep = s.mode === 'sleep', h = dt / H, slow = asleep ? 0.4 : 1, all = everyone(s), n = all.length - 1;
    if (s.mode !== 'fight') {
      for (const p of all) if (!p.egg) {
        if (!p.old && elder(s, p)) { p.old = true; note(s, `${p.name} is getting old`); ev && ev({ k: 'old', p }); }
        if (s.t - p.born > p.life * 1000) { dieP(s, p, 'old age', ev); return; }
      }
      const e = s.tot.bosses, want = s.gen > 1 || e >= 14 ? 4 : s.kids.length || e >= 10 ? 3 : s.mate || e >= 7 ? 2 : e ? 1 : 0;
      if (s.era < want) { s.era++; note(s, ERA[s.era].log); }
      if (s.mate && s.eggT > 0) { if (s.fed > 20 && s.mood > 30 && canEgg(s)) s.eggT -= dt * (s.joy > 75 ? 1.3 : s.joy < 35 ? 0.5 : 1); if (s.eggT <= 0) { if (room(s) < 1) flyNest(s); if (room(s) > 0) layEgg(s, ev); else s.eggT = 600; } }
    }
    // Everyone learns a little just by living: about a level a day.
    s.passT += dt; if (s.passT >= 60 && s.mode !== 'fight') { for (const p of all) if (!p.egg) xp(s, next(p.lvl) * 0.04 * s.passT / H, ev, p); stir(s, s.passT / H, ev); s.passT = 0; }
    if (s.door && (s.t >= s.door.end && !busy || s.mode !== 'home')) doorEnd(s, ev);
    if (s.visit && (s.t >= s.visit.end || s.mode !== 'home')) endVisit(s, ev);
    s.fed = Math.max(0, s.fed - h * 11 * slow * (away ? 1.15 : 1) * (1 + 0.08 * n) * (1 - cfq(s, 'fed')));
    s.clean = Math.max(0, s.clean - h * (9 * slow + s.poops.length * 1.5) * (s.soiled ? 2.5 : 1) * (s.fresh > s.t ? 0.4 : 1) * (1 - cfq(s, 'clean')));
    s.mood = Math.max(0, s.mood - h * (8 * slow + (s.fed <= 0) * 8 + (s.clean < 20) * 5 + s.sick * 5) * (1 - cfq(s, 'mood')));
    if (asleep) s.rest = Math.min(100, s.rest + h * (s.lights ? 45 : 70) * (s.own.bed ? 1.4 : 1) * dreamX(s)); else s.rest = Math.max(0, s.rest - h * (away ? 9 : 6) * (1 - cfq(s, 'rest')));
    if (!asleep) { s.dream = 0; s.sweet = false; } else if (!s.sweet) s.dream = Math.max(0, s.dream - dt * 2.5);
    if (!asleep) { const bad = Math.min(s.fed, s.clean, s.mood) < 15; for (const p of all) { p.awake += dt; if (bad) p.slob += dt; } }
    if (s.own.robot && s.poops.length) { s.robT += dt; if (s.robT > 2400) { s.robT = 0; s.poops.shift(); ev && ev({ k: 'robot' }); } }
    // nature calls
    const tidy = 1 - cfq(s, 'tidy');
    for (const p of all) if (!p.egg) {
      if (p.going > 0) { p.going -= dt; if (p.going < 4) p.loo = Math.min(100, p.loo + dt * 25); if (p.going <= 0) { p.going = 0; p.loo = 100; ev && ev({ k: 'flush', p }); } continue; }
      p.loo = Math.max(0, p.loo - h * 43 * slow * (p === s ? 1 : 0.5) * (s.fed > 0 ? 1 : 0.3) * tidy);
      const gone = away && (p === s || p.out && p.lvl >= 5), here = !gone && !asleep;
      if (grown(p)) { if (p.loo <= 8 && here) p.going = 30; } // grown-ups hold on, then go and find the toilet
      else if (p.loo <= 0) {
        if (here && rnd() < (p.lvl < 5 ? 0.1 : p.lvl < 11 ? 0.3 : 0.5)) { p.going = 30; continue; } // now and then a little one makes it in time
        p.loo = 100; if (p.lvl >= 5) feel(p, 'shame', 18, 'Had an accident');
        if (here && s.poops.length < MAXPOO) { s.poops.push(Math.floor(4 + rnd() * (rooms(s) * 64 - 16))); ev && ev({ k: 'poo', p }); }
        else if (s.own.pants > 0) { s.own.pants--; ev && ev({ k: 'pants' }); }
        else { s.soiled = true; s.soiler = p.pid; }
      }
    }
    if (!s.sick && rnd() < h * (s.poops.length * 0.012 + (s.clean < 15 ? 0.09 : 0) + (s.soiled ? 0.02 : 0))) { s.sick = true; note(s, `${s.name} fell ill`); mark(s, 'sick', 5, `${s.name} fell ill`, [s]); ev && ev({ k: 'sick' }); }
    // danger of dying: starving 20h, untreated injury 16h, sickness 24h
    let d = 0, w = '', m = 1 - cfq(s, 'mend') * 0.5;
    if (s.sick) { d += 100 / 24; w = 'illness'; } if (s.fed <= 0) { d += 100 / 20; w = 'hunger'; } if (s.hurt === 1) { d += 100 / 16; w = 'its wounds'; }
    if (d) { s.peril += Math.min(d, 100 / 13) * m * h; s.why = w; if (s.peril >= 100) return dieP(s, s, w, ev); } else s.peril = Math.max(0, s.peril - h * 20);
    // healing
    const max = maxq(s, s), mend = 1 + cfq(s, 'mend');
    if (s.hurt === 2 && !away) { s.heal -= dt * mend; if (s.heal <= 0) { s.hurt = 0; note(s, `${s.name} is back on its feet`); ev && ev({ k: 'well' }); } }
    if (!away && s.hurt !== 1 && !s.sick && s.fed > 0) s.hp = Math.min(max, s.hp + max * dt / (s.hurt ? 2400 : s.lvl < 5 ? 100 : 330) * mend);
    if (s.hp > max) s.hp = max;
    if (n) for (const p of all) if (p !== s && !p.egg) {
      if (p.hurt === 1) { p.wound += 100 / 16 * m * h; if (p.wound >= 100) { dieP(s, p, 'wounds', ev); return; } }
      if (away && (p.hurt !== 2)) continue;
      if (p.hurt === 2) { p.heal -= dt * mend; if (p.heal <= 0) { p.hurt = 0; p.wound = 0; note(s, `${p.name} is back on form`); } }
      if (p.hurt !== 1 && s.fed > 0) { const q = maxq(p, s); if (p.hp < q) p.hp = Math.min(q, p.hp + q * dt / (p.hurt ? 2400 : 330) * mend); else p.hp = q; }
    }

    if (s.mode === 'fight') { stepFight(s.fight, ev); if (s.fight.end) endFight(s, ev); return; }
    s.timer -= dt; if (s.timer > 0 && !asleep) return;
    if (asleep) { if (!busy && !s.sweet && !s.hurt && !s.sick && robbable(s)) return rob(s, ev); if (s.rest >= 99.5) { s.mode = 'home'; s.timer = 20; s.lights = true; if (s.sweet) s.mood = Math.min(100, s.mood + 10); ev && ev({ k: 'wake', sweet: s.sweet }); } }
    else if (s.mode === 'meet') endMeet(s, ev);
    else if (s.mode === 'do') endDo(s, ev);
    else if (s.mode === 'date') endDate(s, ev);
    else if (s.mode === 'walk') {
      const boss = s.wantBoss;
      if (!boss && s.lvl >= 3 && s.t >= s.strT) return stranger(s, ev);
      if (!boss && rnd() < 0.45) return startDo(s, ev);
      s.left--; startFight(s, enemy(s.cur, boss, !boss && rnd() < 0.08), ev);
    } else if (s.mode === 'won') onward(s);
    else if (s.mode === 'back') { s.mode = 'home'; s.timer = s.lvl < 5 ? 25 : 60; }
    else if (s.mode === 'home') {
      if (busy || s.visit || s.door || all.some(p => p.going > 0)) return; // nobody leaves while somebody is on the toilet
      if (!s.hurt && !s.sick) { if (robbable(s)) return rob(s, ev); if (s.law && s.t >= s.law.t) return police(s, ev); if (s.lvl >= 5 && s.t >= s.doorT) return ring(s, ev); }
      if (s.rest < 14 && !s.sick) { s.mode = 'sleep'; return; }
      if (!unfit(s) && s.hp / max > 0.85) sendOut(s); else s.timer = 5;
    }
  }
  const look = (s, h) => ({ pid: s.pid, stage: stage(s), sex: s.sex, ...s.dna, fur: s.fur, mark: s.mark, old: elder(h || s, s), weapon: s.gear.weapon && s.gear.weapon.k, wr: s.gear.weapon ? s.gear.weapon.r : 0, hat: s.gear.hat && s.gear.hat.k, armour: s.gear.armour && s.gear.armour.k });
  const how = w => (w === 'battle' ? 'in ' : 'of ') + w;
  function hatch(s, k, ev) { for (const p of folks(s)) if (s.kids.includes(p) && !grown(p)) feel(p, 'jealous', 45, `${k.name} gets all the attention`); else feel(p, 'loved', 40, `Baby ${k.name} arrived`); k.egg = 0; k.born = s.t; k.hp = stats(k, null, s).max; mark(s, 'born', 8, `${k.name} hatched!`, [s, k, s.mate]); note(s, `${k.name} hatched. It's a ${k.sex === 'm' ? 'boy' : 'girl'}!${after(k) < 0 ? '' : ` Takes after ${k.kin.n[after(k)]}`}`); outfit(s); ev && ev({ k: 'born', p: k }); }
  function promote(s, p) {
    if (s.mate === p) s.mate = null; else s.kids = s.kids.filter(k => k !== p);
    for (const k of P) s[k] = p[k];
    s.heir = 0; s.crush = null; s.meet = null; s.doing = null; s.pal = 0; s.visit = null; s.door = null; for (const f of s.friends) { f.bond *= 0.5; f.sore = 0; } s.flame = null; s.rival = null; s.flirts = 0; s.fight = null; s.snap = null; s.wantBoss = false; s.dateT = s.t + 6 * H * 1000;
    if (s.egg) { s.mode = 'egg'; s.timer = 60; s.egg = 0; } else { s.mode = 'home'; s.timer = 90; }
  }
  // Somebody dies. If it was the head of the house, the next in line takes over and keeps everything.
  function dieP(s, p, why, ev) {
    s.past.push({ n: p.name, sex: p.sex, l: p.lvl, h: Math.round((s.t - p.born) / 3600000), w: why, k: p.kc, gen: p.gen });
    s.rites.push({ n: p.name, l: look(p, s), h: Math.round((s.t - p.born) / 3600000), k: p.kc }); if (s.rites.length > 3) s.rites.shift(); // still to be buried
    if (s.past.length > 60) { s.past.shift(); s.gv = Math.max(0, (s.gv || 0) - 1); }
    note(s, `${p.name} died ${how(why)}`); s.why = why;
    const id = p.pid, pa = p.pa, was = { name: p.name, why }, gear = SLOTS.map(k => p.gear[k]).filter(Boolean), head = p === s;
    if (!head) { if (s.mate === p) { s.mate = null; s.eggT = 0; s.dateT = s.t + 6 * H * 1000; } else s.kids = s.kids.filter(k => k !== p); }
    else {
      const to = heirOf(s); if (!to) { s.mode = 'dead'; s.fight = null; s.died = s.t; ev && ev({ k: 'dead' }); return; }
      promote(s, to); note(s, `${s.name} now leads the family`);
      if (why !== 'old age' && why !== 'battle') { s.peril = 0; s.sick = false; s.fed = Math.max(s.fed, 40); s.clean = Math.max(s.clean, 30); } // the neighbours help out
    }
    for (const i of gear) stash(s, i);
    mark(s, 'pass', 10, `${was.name} died ${how(why)}`, folks(s)); for (const q of folks(s)) feel(q, 'grief', pa.includes(q.pid) || q.pa.includes(id) || head && q === s ? 75 : 50, `Misses ${was.name}`);
    s.mood = Math.min(s.mood, 45); ev && ev({ k: 'pass', was, head });
  }
  // After the funeral: saying goodbye together makes it a little easier.
  function mourned(s) { s.rites = []; feelAll(s, 'grief', -20); s.mood = Math.min(100, s.mood + 5); }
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
    for (const p of folks(s)) { if (f.heal && p.hurt !== 1) { const m = stats(p, null, s).max; p.hp = Math.min(m, p.hp + m * f.heal); } if (p.hurt === 2) p.heal -= 400; }
    return '';
  }
  // Nursing treats the whole family at once.
  function bandage(s) {
    for (const p of folks(s)) {
      const mx = stats(p, null, s).max;
      if (p.hurt === 1) {
        const was = p.crit; if (p.crit) p.crit--; p.wound = Math.max(0, p.wound - 60); if (p === s) s.peril = Math.max(0, s.peril - 50);
        if (!p.crit) { p.hurt = 2; p.heal = was ? 3600 : 1500; p.wound = 0; p.hp = Math.max(p.hp, mx * 0.2); }
      }
      else { p.hp = Math.min(mx, p.hp + mx * 0.35); if (p.hurt === 2) p.heal -= 300; }
    }
    s.bandage = s.t + 600000; s.mood = Math.min(100, s.mood + 3); feelAll(s, 'worry', -15);
  }
  function medicine(s) {
    if (s.potions > 0) s.potions--; else if (s.coins >= POTION) s.coins -= POTION; else return 'poor';
    s.sick = false; s.peril = Math.max(0, s.peril - 40); s.mood = Math.max(0, s.mood - 3);
    for (const p of folks(s)) { const m = stats(p, null, s).max; if (p.crit > 1) { p.crit--; p.wound = 0; continue; } if (p.hurt) { p.heal = Math.min(p.heal || 1500, 1500) - 1000; p.hurt = 2; p.wound = 0; p.crit = 0; } p.hp = Math.min(m, p.hp + m * 0.4); }
    return '';
  }
  function bathe(s) { s.clean = 100; s.soiled = false; s.mood = Math.min(100, s.mood + 8); if (s.own.soap > 0) { s.own.soap--; s.fresh = s.t + 8 * H * 1000; return true; } return false; }

  // ---- the store
  function buy(s, k, n) {
    const f = FOOD[k], g = GOODS[k], cost = f ? f.cost : k === 'potion' ? POTION : g.cost;
    if (g && g.one && s.own[k]) return 'owned'; if (s.coins < cost) return 'poor';
    s.coins -= cost; if (f) s.larder[k]++; else if (k === 'potion') s.potions++; else s.own[k] = (s.own[k] || 0) + 1; return '';
  }
  function buyHouse(s) { const h = HOUSES[s.house + 1]; if (!h) return 'owned'; if (s.coins < h.cost) return 'poor'; s.coins -= h.cost; s.house++; s.mood = 100; s.poops = []; feelAll(s, 'excited', 60, 'A new home'); note(s, `Moved into a ${h.n.toLowerCase()}!`); return ''; }
  const price = i => sellVal(i) * 8;
  function rack(s) { // four pieces of gear, new every 4 hours
    if (!s.shop || s.t >= s.shop.t) s.shop = { t: s.t + 4 * H * 1000, items: SLOTS.map(sl => { const x = rnd(); return makeItem(s, s.zone, x < 0.08 ? 3 : x < 0.35 ? 2 : 1, sl); }) };
    return s.shop.items;
  }
  function buyGear(s, id) { const r = rack(s), i = r.findIndex(x => x.id === id); if (i < 0) return 'gone'; const c = price(r[i]); if (s.coins < c) return 'poor'; s.coins -= c; stash(s, r.splice(i, 1)[0]); return ''; }
  // What the screen has learned to show, and what taught it.
  const ERA = [{ n: 'Grey screen' }, { n: 'First colours', how: 'beating a boss', log: 'The world has a hint of colour!' }, { n: 'Full colour', how: 'finding love', log: 'Love filled the world with colour!' }, { n: 'Fine detail', how: 'having a child', log: 'Everything looks sharper with a little one around!' }, { n: 'Golden age', how: 'a new generation leading', log: 'A golden age begins!' }];
  // Dream buff, 0-100, drains in 40 seconds. At 100 it locks in (sweet) and sleep is 50 times faster until fully rested.
  const dreamX = s => s.sweet ? 50 : 1 + 49 * (s.dream / 100) ** 2;
  const soothe = (s, d) => { if (s.sweet) return; s.dream = clamp(s.dream + d, 0, 100); if (s.dream >= 100) s.sweet = true; };
  const trainCap = s => 3 + s.lvl * 2 + (s.inh || 0);
  function train(s, stat, score) { // score 0..1
    s.mood = Math.min(100, s.mood + 8 + 17 * score); s.rest = Math.max(0, s.rest - 4);
    let best = 0;
    for (const p of folks(s)) { const g = Math.min(Math.round(score * 3), Math.max(0, trainCap(p) - (p.str + p.agi + p.vit))); p[stat] += g; best = Math.max(best, g); }
    return best;
  }
  return { H, STEP, SLOTS, RAR, NERVE, ZONES, FX, UNI, sheet, CF, FOOD, POTION, BAG, create, note, stats, power, comfort, itemPower, next, stage, makeItem, relic, sellVal, upCost, gain, equip, sell, upgrade, enemy, makeFight, stepFight, cheer, odds, need, bossReady, zoneName, unfit, sendOut, goHome, out, look, step, advance, feed, bandage, medicine, train, trainCap, fmt, clamp, cf, xp, GOODS, HOUSES, NAMES, ERA, GROWN, migrate, folks, everyone, LOOKS, GENES, genes, shown, inherit, after, DO, startDo, stranger, rooms, potty, capOf, how, needsNurse, CRIT, grown, elder, byId, mine, party, room, goDate, leave, heirOf, canMeet, canEgg, bathe, dreamX, soothe, buy, buyHouse, price, rack, buyGear, outfit, dieP, layEgg, newcomer, FEEL, BAD, GOOD, TRAITS, FIX, PARTY, FAVOUR, feel, feelAll, worst, best, joy, joyAll, fixes, fix, coolFor, chatted, pals, palOf, closeness, befriend, fallOut, makeUp, invite, canHost, favour, mark, ring, answer, doorEnd, readLetter, letter, rob, police, reply, clearUp, HIDE, mourned };
})();
if (typeof module !== 'undefined') module.exports = Sim;
