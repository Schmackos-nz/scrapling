// node test/balance.js [owners|neglect|pace|family]  - plays days of real time with different kinds of owner.
const S = require('../js/sim.js');
const HR = 3600e3;
function care(s) {
  if (s.mode === 'dead') return;
  if (s.sick) S.medicine(s);
  if (S.folks(s).some(p => p.hurt === 1)) S.bandage(s);
  for (const k of ['stew', 'meat', 'berry', 'cake']) if (s.larder[k] > 0 && s.fed < 60) S.feed(s, k);
  while (s.fed < 80) S.feed(s, 'gruel');
  s.poops = []; s.soiled = false; s.clean = 100;
  for (let i = 0; i < 3; i++) S.train(s, ['str', 'agi', 'vit'][i], 0.7);
  if (s.house < 3 && s.coins > S.HOUSES[s.house + 1].cost) S.buyHouse(s);
  for (const k of S.SLOTS) { const g = s.gear[k]; if (g && S.upCost(g) < s.coins * 0.6) S.upgrade(s, g); }
}
function run(label, gaps, days, nerve = 1, verbose) {
  let t = Date.UTC(2026, 0, 1), s = S.create('T', t), i = 0; const end = t + days * 24 * HR; let day = 0; s.nerve = nerve; let line = [];
  while (t < end && s.mode !== 'dead') {
    t += gaps[i++ % gaps.length] * HR; S.advance(s, t); care(s);
    const d = Math.floor((s.t - s.born) / (24 * HR)); if (d !== day) { day = d; line.push(`d${d}:L${s.lvl}/Z${s.zone + 1}`); }
  }
  console.log(label.padEnd(22), s.mode === 'dead' ? `DEAD ${s.why} @${((s.died - s.born) / HR).toFixed(0)}h` : 'alive', `kills ${s.tot.kills} did ${s.tot.did} downs ${s.tot.downs} fled ${s.tot.fled} items ${s.tot.items} coins ${s.coins}`, s.form, `gen ${s.gen} house ${s.house} folks ${S.everyone(s).length} era ${s.era}`, line.join(' '));
  return s;
}
const part = process.argv[2] || 'all', on = p => part === 'all' || part === p;
if (on('owners')) for (let i = 0; i < 2; i++) {
  run('attentive', [2, 2, 2, 2, 2, 2, 3, 9], 14);
  run('casual', [4, 6, 5, 9], 14);
  run('careless', [12], 14);
  run('reckless casual', [4, 6, 5, 9], 14, 2);
}
if (on('neglect')) { const dead = []; for (let i = 0; i < 40; i++) { const s = S.create('T', 0); S.advance(s, 200 * HR); dead.push([s.died / HR, s.why]); }
dead.sort((a, b) => a[0] - b[0]); console.log('never visited: dies at h', dead[0], dead[20], dead[39]);
let bad = 0; for (let i = 0; i < 300; i++) { const s = S.create('T', 0); S.advance(s, 1 * HR); care(s); S.advance(s, 13 * HR); if (s.mode === 'dead') bad++; }
console.log('dead after a 12h absence:', bad, '/ 300'); }
if (on('pace')) {
{ const s = S.create('T', 0); let line = ''; for (const m of [2, 5, 10, 20, 30, 60, 120]) { S.advance(s, m * 60e3); line += ` ${m}m:L${s.lvl} k${s.tot.kills} a${s.tot.did} i${s.tot.items}`; } console.log('first session', line); }
{ let w = 0, tk = 0; const s = S.create('T', 0); s.mode = 'home'; s.hp = 40; for (let i = 0; i < 200; i++) { const f = S.makeFight(s, S.enemy(0)); while (!f.end) S.stepFight(f); w += f.end === 'win'; tk += f.tick; } console.log('naked zone1 win', w / 200, 'secs', tk / 2000); }
console.time('14 days catch-up'); { const s = S.create('T', 0); s.fed = 1e9; S.advance(s, 14 * 24 * HR); } console.timeEnd('14 days catch-up');
}

if (on('family')) {
  const N = +process.argv[3] || 6, DAYS = +process.argv[4] || 40, at = { grown: [], crush: [], mate: [], egg: [], gen2: [], gen3: [] }; let ended = 0; const why = {};
  for (let i = 0; i < N; i++) {
    const s = S.create('T', 0), got = {}; let t = 0, j = 0; const see = (k, v) => { if (v && !got[k]) { got[k] = 1; at[k].push(+(s.t / HR).toFixed(1)); } };
    while (t < DAYS * 24 * HR && s.mode !== 'dead') { t += [4, 6, 5, 9][j++ % 4] * HR; S.advance(s, t); care(s); see('grown', s.lvl >= 20); see('crush', s.crush); see('mate', s.mate); see('egg', s.kids.length); see('gen2', s.gen > 1); see('gen3', s.gen > 2); JSON.stringify(s); }
    if (s.mode === 'dead') ended++; for (const p of s.past) why[p.w] = (why[p.w] || 0) + 1;
    console.log(DAYS + ' days:', s.mode === 'dead' ? 'line ended ' + (s.t / 24 / HR).toFixed(1) + 'd' : 'alive', 'gen', s.gen, 'zone', s.zone + 1, 'house', s.house, 'folks', S.everyone(s).length, 'coins', s.coins, 'died', s.past.length);
  }
  for (const k in at) { const a = at[k].sort((x, y) => x - y); console.log(k.padEnd(6), 'reached', a.length + '/' + N, 'hours: first', a[0], 'middle', a[a.length >> 1], 'last', a[a.length - 1]); }
  console.log('lines ended', ended, 'causes', why);
}
