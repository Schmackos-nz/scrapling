// node test/sheet.js out.html  - every sprite on one page, for checking art.
const A = require('../js/art.js'), fs = require('fs');
const list = []; const add = (n, s) => list.push([n, s]);
for (const k in A.pets) add(k, A.pets[k].s); A.boss.forEach((b, i) => add('boss' + i, b)); for (const k in A.foe) add(k, A.foe[k]);
for (const g of ['weapon', 'hat', 'armourIcon', 'charm', 'prop']) A[g].forEach((s, i) => add(g + i, s));
for (const g of ['food', 'icon', 'goods']) for (const k in A[g]) add(k, A[g][k]); for (const k of ['poop', 'cup', 'bowl', 'grave', 'ghost', 'rock', 'plaster', 'nasty', 'sheep']) add(k, A[k]);
fs.writeFileSync(process.argv[2], `<body style="background:#b9c7a0;margin:8px;font:10px sans-serif"><script>const L=${JSON.stringify(list.map(([n, s]) => [n, s.w, s.h, [...s.d].join('')]))};
for(const [n,w,h,d] of L){const k=${process.argv[3] || 4},c=document.createElement('canvas');c.width=w*k;c.height=h*k;const g=c.getContext('2d');for(let i=0;i<d.length;i++){if(d[i]=='0')continue;g.fillStyle=['','#dfe8c8','#7c8a6b','#1c2620'][d[i]];g.fillRect(i%w*k,(i/w|0)*k,k,k)}const b=document.createElement('div');b.style='display:inline-block;margin:5px;text-align:center';b.append(c,document.createElement('br'),n);document.body.append(b)}</script>`);
