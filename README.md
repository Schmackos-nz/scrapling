# Scrapling

A pocket pet that fights its own battles. Play: https://schmackos-nz.github.io/scrapling/

It adventures in real time, even while the page is closed. You feed it, wash it, change it, sweep up, play with it and nurse it. If it dies, you start again.

No build step: open `index.html`.

- `js/sim.js` all rules, no DOM. Runs live, for catch-up after time away, and in Node.
- `js/art.js` sprites and fonts as text.
- `js/game.js` LCD drawing, menus, mini games, input, saving (localStorage).
- `node test/balance.js [owners|neglect|pace]` plays weeks of real time with different kinds of owner.
- `node test/sheet.js out.html` puts every sprite on one page.
