# Scrapling

A pocket pet that fights its own battles and raises a family. Play: https://schmackos-nz.github.io/scrapling/

It adventures in real time, even while the page is closed. You feed it, wash it, change it, put it to bed, play with it and nurse it. Grown pets find love, move in together, fight side by side and have children, who inherit everything when their parents die. If nobody is left, you start again.

The screen starts as a grey LCD and learns colour and detail as the family reaches milestones. The menus, bars and page take their colours from the place on screen.

No build step: open `index.html`.

- `js/sim.js` all rules, no DOM. Runs live, for catch-up after time away, and in Node. The head of the family is the save object itself; the mate and children are smaller objects with the same personal fields (`P`).
- `js/art.js` sprites and fonts as text, in three tones.
- `js/ink.js` what colour each tone becomes once the screen can show it.
- `js/voice.js` gibberish voices, built live from a creature's looks (style, pitch, pace and its own few words).
- `js/game.js` drawing (128 wide, as tall as the window), menus, mini games, input, saving (localStorage).
- `node test/balance.js [owners|neglect|pace|family [runs [days]]]` plays weeks of real time with different kinds of owner.
- `node test/sheet.js out.html` puts every sprite on one page.
