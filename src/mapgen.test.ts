import { packWorld, unpackWorld } from './savegame';
import { placeHome } from './stations';
import { townTiles } from './towns';
import { KM_PER_TILE } from './units';
import { describe, expect, it } from 'vitest';
import { generateWorld, toTile } from './mapgen';
import { T } from './terrain';

const world = generateWorld();
const at = (lon: number, lat: number) => {
  const [x, y] = toTile(lon, lat);
  return world.t(Math.floor(x), Math.floor(y));
};

describe('East Coast map', () => {
  it('has the Atlantic, the lakes and the bays where they belong', () => {
    expect(at(-70.5, 37.0)).toBe(T.Ocean);
    expect(at(-81.0, 42.1)).toBe(T.Lake); // Lake Erie
    expect(at(-77.5, 43.6)).toBe(T.Lake); // Lake Ontario
    expect(at(-76.35, 38.5)).toBe(T.Ocean); // Chesapeake Bay
    expect(at(-77.5, 40.0)).not.toBe(T.Ocean); // central Pennsylvania
  });

  it('has a mix of every land terrain', () => {
    const count = new Map<number, number>();
    for (const t of world.terrain) count.set(t, (count.get(t) ?? 0) + 1);
    const land = world.terrain.length - (count.get(T.Ocean) ?? 0) - (count.get(T.Lake) ?? 0);
    for (const t of [T.Clear, T.Woods, T.Hills, T.Mountains, T.River, T.Town]) {
      expect(count.get(t) ?? 0).toBeGreaterThan(0);
    }
    const mountains = (count.get(T.Mountains) ?? 0) / land;
    expect(mountains).toBeGreaterThan(0.03);
    expect(mountains).toBeLessThan(0.25);
  });

  it('places the big cities on land', () => {
    for (const name of ['New York', 'Philadelphia', 'Boston', 'Baltimore', 'Pittsburgh']) {
      const c = world.cities.find((c) => c.name === name);
      expect(c, name).toBeDefined();
      const t = world.t(c!.x, c!.y);
      expect([T.Town, T.River], name).toContain(t);
    }
  });

  it('places every kind of industry on land, apart from towns and each other', () => {
    const kinds = new Set(world.industries.map((i) => i.kind));
    expect(kinds.size).toBe(10);
    for (const ind of world.industries) {
      expect([T.Clear, T.Woods, T.Hills, T.Mountains], ind.name).toContain(world.t(ind.x, ind.y));
      expect(world.industryAt(ind.x, ind.y)).toBe(ind);
    }
    expect(new Set(world.industries.map((i) => i.name)).size).toBe(world.industries.length);
    const coal = world.industries.filter((i) => i.kind === 'coalMine');
    expect(coal.length).toBeGreaterThanOrEqual(10);
    expect(world.industries.find((i) => i.kind === 'steelMill' && i.name.startsWith('Pittsburgh'))).toBeDefined();
  });

  it('is drawn in squares of about 2.8 km, with towns covering the same ground as before', () => {
    expect(KM_PER_TILE).toBeCloseTo(2.78, 2);
    expect(world.w).toBeGreaterThan(370);
    const balt = world.cities.find((c) => c.name === 'Baltimore')!;
    const squares = townTiles(world, balt).length;
    expect(squares).toBeGreaterThan(50); // a metropolis: about 4 × 21 squares, less what water takes
    const small = world.cities.find((c) => c.size === 1)!;
    expect(townTiles(world, small).length).toBeGreaterThanOrEqual(3); // a 2×2 block
  });

  it('draws the Hudson as river', () => {
    expect(at(-73.95, 41.6)).toBe(T.River);
  });

  it('has room for a home terminal in every town that isn\'t a village', () => {
    const world = generateWorld();
    const fresh = JSON.stringify(packWorld(world));
    const towns = world.cities.filter((c) => c.size > 0);
    const none = towns.filter((c) => {
      unpackWorld(JSON.parse(fresh), world);
      const st = placeHome(world, c.name);
      return !st || st.town !== c.name || world.tracksAt(st.x, st.y) !== 6;
    });
    expect(none.map((c) => c.name)).toEqual([]);
  }, 20_000);
});
