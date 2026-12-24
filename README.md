# Steel & Steam 3D

An original railway-empire strategy game, drawn in real 3D.

![New York in 1955](<docs/screens/02 New York 1955.jpg>)

**Play it now:** https://jeprahsbot.github.io/steel-and-steam-3d/ (best on a computer, in Chrome or Edge).

**Play it offline:** download `play/Steel and Steam 3D.html` and double-click it.

**New to it?** Choose How to play on the first screen, or press H at any time: the manual is inside the game.

![The manual](<docs/screens/05 Manual.jpg>)

The design and every rule are in [DESIGN.md](DESIGN.md). The 3D drawing uses [Three.js](https://threejs.org); its licence is in [THIRD-PARTY.md](THIRD-PARTY.md).

## Run it

Needs [Node.js](https://nodejs.org).

```bash
git clone https://github.com/jeprahsbot/steel-and-steam-3d.git
cd steel-and-steam-3d
npm install      # first time only, or after package.json changes
npm run dev      # then open http://localhost:5173
```

Other commands: `npm test` (rule tests), `npm run build` (static build in `dist/`).

**Testing in the browser:** any setting can go in the address, which also skips the title screen: `?year=1890&home=Boston&rivals=0&level=2&traffic=hard&trestles&breakdowns&heritage&bonds`, or `?sandbox`. `window.__game` gives the console the running game; `__game.stepGame(days)` moves it on.

**Offline copy:** `npm run build:offline` writes `play/Steel and Steam 3D.html`, the whole game in one file (`vite.offline.config.ts` puts the code and styles inside the page). Copy it to any Mac and double-click it: no internet, Node or server needed. Rebuild it after each change.

## Code map

- `src/geo.ts`: hand-traced East Coast geography (coast, bays, lakes, rivers, ranges, cities).
- `src/mapgen.ts`: turns the geography into the tile map.
- `src/terrain.ts`: terrain types and every price.
- `src/world.ts`: the tile grid, directions, track kinds, industries.
- `src/industries.ts`: where the industries stand (period geography).
- `src/cargo.ts`: cargo types, industries and what they make and use, the pay formula and the market.
- `src/economy.ts`: what each depot or annex supplies and accepts, waiting cargo and its age, loading and delivering, pay with station bonuses, running costs, price history, growth and neglect of towns and industries (tested in `economy.test.ts`).
- `src/units.ts`: the square size (about 2.8 km, 40 to a degree) and km and km/h conversions; every rule is stated in km.
- `src/towns.ts`: the four town sizes (what each sends and wants, stockpile caps, growth), industry sizes, the 1830 villages, which town each industry belongs to.
- `src/track.ts`: track planning, costs, building, removal, double track, crossovers, industries rebuilt out of the way (tested in `track.test.ts`).
- `src/lanes.ts`: parallel tracks on a square: where each lies, how they fan in and out, which track a train takes next, a station's ground (tested in `lanes.test.ts`).
- `src/finance.ts`: the Finance ledger, net worth, shares and share price, bonds, takeovers.
- `src/rivals.ts`: rival railroads: tycoons, route finding, building, trains and share trading.
- `src/needs.ts`: what each place has and wants, and where to fetch it (tested in `needs.test.ts`); drawn by `src/view/tags.ts` with the pictures in `src/icons.ts`.
- `src/manual-pages.ts`: the manual's words and its search; `src/manual.ts` shows them. **When a rule, key or window changes, change its page too** (`manual.test.ts` checks links, keys and price names).
- `src/portraits.ts`: tycoon portraits drawn as SVG.
- `src/alerts.ts`: alerts for trains that need the player.
- `src/stations.ts`: depots and annexes (the site decides which), upgrades to station and terminal with their bonuses, prices, spacing, the free home terminal.
- `src/rolling.ts`: locomotives (real mph, passenger/freight/mixed work, upkeep that rises with age), cars, prices, speed when overloaded or on the wrong work.
- `src/pathfind.ts`: route finding over the track (no hairpins, reversing only at stations).
- `src/trains.ts`: trains running, routes, automatic signals (tested in `trains.test.ts`).
- `src/clock.ts`: game date and speeds.
- `src/iso.ts`, `src/art.ts`, `src/art-industry.ts`: left from the 2D game. Still used for the small map in the new-game form, the price list's colours, and the 2D view position kept in saves.
- `src/panels.ts`: the station, buy-train, train and train-list windows.
- `src/settings.ts`: the choices made when a game starts.
- `src/rates.ts`: the five levels, and what each railroad pays and earns (level and patents both work through it).
- `src/goals.ts`: goals, the final score and its title (tested in `goals.test.ts`).
- `src/news.ts`, `src/auction.ts`: patents, booms and busts, price moves, headlines; the auction (tested in `news.test.ts`).
- `src/newspaper.ts`: the newspaper cutting and the auction room on screen.
- `src/property.ts`: owning and building industries (tested in `property.test.ts`).
- `src/hazards.ts`: floods and heritage steam (tested in `hazards.test.ts`); breakdowns are in `trains.ts`.
- `src/savegame.ts`, `src/savestore.ts`: a game as one JSON object, and where saves live. Starting or loading a game reloads the page (`bootWith`, `takeBoot`).
- `src/newgame.ts`: title screen, new-game form, final count, hall of fame.
- `src/guide.ts`: the first-steps card.
- `src/sound.ts`: every sound effect, made in code; `checkSounds()` renders and measures them.
- `src/fuzz.test.ts`: lays and removes track at random and checks it stays joined up.
- `src/ui.ts`, `index.html`, `src/style.css`: top bar, help, status bar.
- `src/main.ts`: input, tools and the game loop; it drives the 3D view through `View`.

The 3D view (Three.js) is in `src/view/`. Nothing there changes a rule, and no model or texture is loaded: everything is built in code.

- `view.ts`: camera and the five zoom levels, mouse picking, what gets built and drawn each frame.
- `heights.ts`: the shape of the land, one height grid that ground, track and trains all read. `ground.ts`: the ground's colours and textures, and the water.
- `curves.ts`: smooth curves for both track and trains, so wheels stay on rails; also where platform tracks come together outside a station.
- `trackmesh.ts`: rails, sleepers, ballast, bridges, trestles, tunnel mouths, buffer stops.
- `trains3.ts`, `engines.ts`, `loft.ts`: trains on the curves; every engine and car.
- `stations3.ts`, `buildings.ts`, `industry3.ts`, `trees.ts`, `scenery.ts`: stations, town buildings by era, industries, trees, and what stands where.
- `shed.ts`: the engine shed in the buy-train window.
- `power.ts`: how many frames to draw and how sharp, by what is going on and the Picture setting. Anything new that moves by itself while the clock is stopped must count as `busy` in `View`, or it will show at one frame a second.
- `smoke.ts`, `overlay3.ts`, `labels.ts`, `light.ts`: smoke, tool shading, names, sun and sky.
- `kit3.ts`, `batch.ts`, `simplify.ts`, `noise.ts`: the building kit and helpers.
- `viewer.ts`, `viewer.html`: a page for looking at models one by one while making them (`/viewer.html?show=locos`, or `cars`, `industry`, `stations`, `town`, `trees`). Not in the game.

## Licence

[MIT](LICENSE): you may copy, change and share this game, as long as you keep the copyright notice. Three.js has its own notice in [THIRD-PARTY.md](THIRD-PARTY.md).
