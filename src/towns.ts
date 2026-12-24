import { SCALE } from './units';
// Towns (DESIGN.md §6): four sizes, what each sends and wants, how big its stockpile is
// and how much traffic it takes to grow. Pure data and rules: no PixiJS or DOM.

import type { CargoId } from './cargo';
import type { City, Industry, World } from './world';

/** 0 village, 1 town, 2 city, 3 metropolis. */
export type CitySize = 0 | 1 | 2 | 3;
export const VILLAGE: CitySize = 0;
export const METROPOLIS: CitySize = 3;

export interface TownSizeInfo {
  name: string;
  /** Loads a month sent from the town. */
  sends: Partial<Record<CargoId, number>>;
  wants: CargoId[];
  /** Most loads of one cargo that wait at the town's depot. */
  cap: number;
  /** Carloads delivered to grow to the next size (none at the top). */
  growTo: number;
  /** Town tiles added (or removed) when it grows into (or shrinks from) this size. */
  tiles: number;
}

const TOWN_WANTS: CargoId[] = ['passengers', 'mail', 'food', 'goods'];
const CITY_WANTS: CargoId[] = [...TOWN_WANTS, 'paper', 'fuel'];

export const TOWN_SIZES: Record<CitySize, TownSizeInfo> = {
  0: { name: 'Village', sends: {}, wants: ['food'], cap: 8, growTo: 40, tiles: 0 },
  1: { name: 'Town', sends: { passengers: 2, mail: 0.6 }, wants: TOWN_WANTS, cap: 8, growTo: 120, tiles: 2 * SCALE * SCALE },
  2: { name: 'City', sends: { passengers: 5, mail: 1.5 }, wants: CITY_WANTS, cap: 16, growTo: 300, tiles: 4 * SCALE * SCALE },
  3: { name: 'Metropolis', sends: { passengers: 10, mail: 3 }, wants: CITY_WANTS, cap: 24, growTo: Infinity, tiles: 8 * SCALE * SCALE },
};

/** Industries: small, medium, large. */
export const MAX_INDUSTRY_LEVEL = 3;
export const INDUSTRY_SIZE_NAMES = ['', 'Small', 'Medium', 'Large'];
/** Waiting cap at an industry, by level. */
export const industryCap = (level: number): number => 8 * level;
/** Carloads (picked up or delivered) for an industry to grow from this level. */
export const industryGrowTo = (level: number): number => (level === 1 ? 30 : level === 2 ? 80 : Infinity);

/** Days without a carload before a served place starts losing growth, and before it shrinks. */
export const NEGLECT_DAYS = 180;
export const SHRINK_DAYS = 730;
/** Growth lost per day of neglect, as a share of what the next size needs. */
export const NEGLECT_LOSS = 0.1 / 30;

/** The smallest places of 1830, which start as villages. */
export const VILLAGES_1830 = new Set([
  'Atlantic City', 'Altoona', 'Akron', 'Scranton', 'Youngstown', 'Morgantown', 'Plattsburgh', 'Rutland',
  'Ithaca', 'Elmira', 'Binghamton', 'Salisbury', 'Williamsport', 'Watertown', 'Durham', 'Roanoke',
]);

/** Starting size from the map's 1 to 3 scale. */
export function startSize(name: string, mapSize: 1 | 2 | 3): CitySize {
  if (mapSize === 1 && VILLAGES_1830.has(name)) return VILLAGE;
  return mapSize;
}

export function sizeName(size: CitySize): string {
  return TOWN_SIZES[size].name;
}

/** An industry within this many squares of a town's squares belongs to that town: about 11 km. */
export const TOWN_REACH = 2 * SCALE;
/** How far a town's buildings spread from its centre, in squares. */
const TOWN_SPAN = 8 * SCALE;

/** The town a tile's buildings belong to (town tiles only). */
export function townOfTile(world: World, x: number, y: number): City | null {
  return world.nearestCity(x, y, TOWN_SPAN);
}

/** Every town tile of a town. */
export function townTiles(world: World, c: City): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let y = c.y - TOWN_SPAN; y <= c.y + TOWN_SPAN; y++) {
    for (let x = c.x - TOWN_SPAN; x <= c.x + TOWN_SPAN; x++) {
      if (!world.inBounds(x, y) || world.t(x, y) !== 7 /* T.Town */) continue;
      if (townOfTile(world, x, y) === c) out.push({ x, y });
    }
  }
  return out;
}

/** The town within `reach` tiles of (x, y), measured to its nearest town tile. */
export function townNear(world: World, x: number, y: number, reach: number): City | null {
  let best: City | null = null;
  let bestD = Infinity;
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const tx = x + dx;
      const ty = y + dy;
      if (!world.inBounds(tx, ty) || world.t(tx, ty) !== 7) continue;
      const d = Math.max(Math.abs(dx), Math.abs(dy)) + (dx * dx + dy * dy) * 0.001;
      if (d >= bestD) continue;
      const c = townOfTile(world, tx, ty);
      if (c) {
        best = c;
        bestD = d;
      }
    }
  }
  return best;
}

/** Sets which town each industry belongs to. Plants keep the town they were placed for. */
export function assignIndustryTowns(world: World): void {
  for (const ind of world.industries) {
    if (ind.town !== undefined && ind.town !== null) continue;
    ind.town = townNear(world, ind.x, ind.y, TOWN_REACH)?.name ?? null;
  }
}

export function industriesOf(world: World, c: City): Industry[] {
  return world.industries.filter((i) => i.town === c.name);
}
