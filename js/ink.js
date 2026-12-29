// Colour. Sprites are drawn in tones 1-3 (light, mid, dark); each ink says what those tones look like
// once the screen has learned colour. Era 0 ignores inks and is the original grey LCD.
const Ink = (() => {
  const list = [], id = {};
  const add = (n, a, b, c) => { id[n] = list.length; list.push([a, b, c]); };
  add('ui', '#fffaf0', '#86796a', '#33283a');
  [['#fbe0ae', '#e2ac66', '#5b3418'], ['#ffbd7a', '#e8843b', '#6b2a12'], ['#ffc6d8', '#ee8aab', '#6e2140'], ['#b2f0d0', '#5fc69a', '#17493a'], ['#b3defc', '#64a8e4', '#1c3a66'], ['#d9c4fa', '#a283e4', '#3a2470'], ['#fdf09a', '#e5c244', '#5f4708'], ['#d2a583', '#9a6a45', '#3b2013']].forEach((c, i) => add('fur' + i, ...c));
  add('wood', '#dba36a', '#a86d3c', '#4b2a14'); add('metal', '#dfe8f0', '#94a6b8', '#2f3b4c'); add('red', '#ff8f7d', '#dd4b42', '#5e1420'); add('gold', '#ffe27a', '#e9ae2c', '#6b4206');
  add('green', '#aee07a', '#62ab48', '#1f4420'); add('blue', '#9fd0ff', '#4b8fe0', '#1a3260'); add('pink', '#ffc2da', '#f07fac', '#74204a'); add('purple', '#ccb0f5', '#8f66cf', '#33205c');
  add('orange', '#ffc27d', '#ee8b36', '#6a2e0c'); add('bone', '#fff6df', '#d5c4a0', '#4c4133'); add('stone', '#d3d0c8', '#9a958c', '#3d3b3f'); add('ice', '#eaf9ff', '#9ed3ee', '#2b5474');
  add('white', '#ffffff', '#c9d3df', '#46506a'); add('blush', '#ff9db0', '#ff9db0', '#ff9db0'); add('poo', '#b98552', '#8c5a30', '#3f240f'); add('shine', '#ffffff', '#ffffff', '#ffffff');
  // solids: tone 3 is a bright fill, for bars, buttons and headers
  for (const [n, a, c] of [['sRed', '#ffd9d3', '#e5484d'], ['sOrange', '#ffe6c9', '#f08a24'], ['sBlue', '#d8ecff', '#3d8fe6'], ['sPink', '#ffdcea', '#ea5c97'], ['sPurple', '#e7dcff', '#7d5bd6'], ['sGreen', '#dcf5cf', '#46a758'], ['sGold', '#fff0bf', '#d99a11'], ['accent', '#dfe3ff', '#4a4fc4'], ['card', '#ffffff', '#e8dcc4']]) add(n, a, c, n === 'card' ? '#e8dcc4' : c);
  const zone = [['#a5dcf5', '#e4f6dc', '#9bd17c', '#78b657'], ['#ecd39a', '#f8ecca', '#c79f5c', '#8d6a3a'], ['#7f9db5', '#bcd3da', '#6e8a9a', '#566b78'], ['#c3b2de', '#f1dfe2', '#a292bd', '#80759a'], ['#e3a883', '#f7dcc0', '#c28562', '#8f6250'], ['#b9d6f2', '#f0f8ff', '#d5e8f7', '#e8f4fb'], ['#e88a6b', '#ffd38f', '#b5533f', '#7a3a37'], ['#8c7bc0', '#d9b4e4', '#6c5ca6', '#584a86']];
  zone.forEach((z, i) => add('hill' + i, z[2], z[2], z[2]));
  const house = [['#ecd8b0', '#f6e9cc', '#e2c794', '#bb8653'], ['#cfe6c3', '#ecf6e0', '#b5d6a6', '#b57f4d'], ['#bcd8ee', '#e6f2fa', '#a3c6e2', '#a87148'], ['#e6c2dc', '#f9e6f1', '#d6a4c8', '#96603f']];
  house.forEach((z, i) => add('wall' + i, z[2], z[2], z[2]));
  // Walls and floors room by room: living (by house), kitchen, bathroom, bedroom, garden, playroom.
  const room = [['#fbe8c0', '#efd193', '#c98f58'], ['#d3eef0', '#a5d6dc', '#9dbcc4'], ['#dcd3f3', '#bfb0e6', '#8a6a9c'], ['#aee0f7', '#c9ecfa', '#7fbd5b'], ['#ffd9c2', '#f7b896', '#a8643f']]; room.forEach((c, i) => { add('room' + (i + 1), c[0], c[1], c[1]); add('floor' + (i + 1), c[2], c[2], c[2]); });
  // more coats, after the first eight
  [['#cfd3d8', '#99a0ab', '#363b46'], ['#ffffff', '#cfdbe8', '#4b5a72'], ['#7d7a8c', '#565365', '#1d1b28'], ['#ffb3a1', '#ee7b6b', '#6b221f'], ['#8fe0dc', '#3faeb0', '#0f4149'], ['#d6f08a', '#9cc944', '#38500f'], ['#8c9fdc', '#5468b4', '#1a2350'], ['#d9a0c8', '#a85f98', '#43183e'], ['#eed7b4', '#c7a478', '#574126'], ['#f08a8a', '#c94a55', '#4f1020'], ['#fff0a0', '#ffc52e', '#7a4a00'], ['#7f74d8', '#4a3fa8', '#150f45']].forEach((c, i) => add('fur' + (i + 8), ...c));
  add('nightsky', '#34457d', '#4a5c99', '#34457d');
  house.forEach((z, i) => { add('living' + i, z[0], z[2], z[2]); add('boards' + i, z[3], z[3], z[3]); });
  const date = [zone[0], ['#f3c6a0', '#fce9d2', '#e5ab7d', '#a5673f'], ['#a98be0', '#f0b6dd', '#8f6fcb', '#6a4d9e'], ['#33457f', '#8088bd', '#2b3a6c', '#46568c']];
  const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const pal = new Float32Array(list.length * 9); list.forEach((l, i) => l.forEach((h, t) => pal.set(rgb(h), i * 9 + t * 3)));
  const back = a => ({ top: rgb(a[0]), bot: rgb(a[1]), floor: rgb(a[3]) });
  const bg = { zone: zone.map(back), house: house.map(back), date: date.map(back), room: room.map(c => back([c[1], c[0], c[1], c[2]])) };
  const foe = { Slug: 'green', Beetle: 'purple', Worm: 'pink', Blowfly: 'blue', Bat: 'purple', Ooze: 'green', Skull: 'bone', Wisp: 'ice', Cog: 'metal', 'Tin Man': 'metal', Snowlump: 'white', Icicle: 'ice', Imp: 'red', Candle: 'gold', Glitch: 'pink', Watcher: 'orange' };
  const by = {
    foe, boss: ['green', 'wood', 'blue', 'gold', 'orange', 'white', 'red', 'purple'], prop: ['green', 'wood', 'stone', 'stone', 'metal', 'ice', 'red', 'purple'],
    weapon: ['wood', 'metal', 'metal', 'metal', 'wood', 'metal', 'gold', 'metal', 'wood', 'metal'], hat: ['metal', 'red', 'bone', 'purple', 'pink', 'gold'], armour: ['white', 'blue', 'metal', 'gold', 'red'], charm: ['gold', 'red', 'wood', 'pink', 'blue', 'gold'],
    food: { gruel: 'bone', berry: 'red', meat: 'orange', cake: 'pink', stew: 'wood', potion: 'green' },
    icon: { care: 'red', feed: 'red', wash: 'blue', nurse: 'red', play: 'orange', bed: 'purple', shop: 'gold', bag: 'wood', family: 'pink', quest: 'metal', more: 'green' },
    goods: { soap: 'pink', pants: 'blue', robot: 'metal', ball: 'red', music: 'gold', telly: 'purple', bed: 'purple', fridge: 'ice', flowers: 'pink', house: 'orange' }
  };
  for (const k in by) if (Array.isArray(by[k])) by[k] = by[k].map(n => id[n]); else for (const j in by[k]) by[k][j] = id[by[k][j]];
  return { id, pal, bg, by };
})();
if (typeof module !== 'undefined') module.exports = Ink;
