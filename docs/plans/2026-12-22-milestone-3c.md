# Milestone 3c: finer squares and kilometres

Spec: DESIGN.md ("Units", §1, §2, §8, §10, milestone 3c). Approved by the owner 2026-12-22.

**Goal:** the map in squares of about 2.8 km (four for every old one), every rule stated per km and every speed in km/h, so the same real distance costs and pays the same as before.

**Approach:** one module, `src/units.ts`, holds the square size (`TILES_PER_DEGREE = 40`, `KM_PER_TILE ≈ 2.78`) and converters. Rules keep their figures in km and convert to squares where they need a radius or a count. Art and per-square screen size stay as they are, so the map is twice as wide and tall on screen; the overview zoom is halved so the whole map still fits.

## Tasks

1. **Units and map** (`units.ts`, `mapgen.ts`): squares per degree 40; noise scales, city clearings, town patches and the open-water search scaled by 2; tests: map size doubles, every city still lands on land with a town patch about 4 times the old area.
2. **Prices and pay in km** (`terrain.ts`, `track.ts`, `cargo.ts`, `economy.ts`): track $2,000/$3,500/$6,000/$12,500/$10,000 a square (per km $720/$1,260/$2,160/$4,500/$3,600); a river crossing stays one square at the old bridge prices; tunnels $25,000 a square; open water $75,000 a square, at most 6 squares; passengers $14.40 and mail $19.80 a load per km, at least 5 km; reference pace 8.3 km a day; first link $10,000 + $180 a km. Tests: a 10-square line on clear land costs $20,000; pay for the same km equals the old pay within 1%.
3. **Engines in km/h** (`rolling.ts`, `trains.ts`, `panels.ts`): `topSpeed` in km/h (Lark 50, Shire 30, Drover 65, Bulwark 50, Yeoman 80, Courier 95, Hauler 70, Consul 105); movement 0.1728 km a game day per km/h, converted to squares; acceleration 20 km/h a day; every screen shows km/h and km. Tests: a Lark covers 8.6 km a day on level track.
4. **Reach, spacing and growth in km** (`towns.ts`, `stations.ts`, `industries.ts`): depot within about 5.6 km (2 squares) of town land; town owns industries within 11 km (4 squares); annex reach 11 km; stations at least 17 km apart (6 squares); a town grows by 8/16/32 squares per size; industry placement distances doubled. Tests updated to the new squares.
5. **Screens and checks:** zoom levels re-tuned, help text and every "tile" in the interface say km or squares; balance sim re-run (figures for the same km within a few % of 3b); browser playtest including frame rate at full zoom-out; README, CLAUDE.md progress; offline build.
