import { priced } from './rates';
import { SCALE } from './units';
// Where the industries stand (DESIGN.md §7). Deterministic, like the rest of the map:
// raw materials where they were found in the period, mills and plants by the cities that had them.

import { type IndustryKind } from './cargo';
import { T, TERRAIN, type TerrainId } from './terrain';
import { TOWN_REACH, townNear } from './towns';
import { INDUSTRY_SPAN, type Industry, type Tile, type World } from './world';

type LonLatBox = [lonMin: number, lonMax: number, latMin: number, latMax: number];

interface FieldSite {
  kind: IndustryKind;
  count: number;
  terrain: TerrainId[];
  boxes: LonLatBox[];
}

/** Raw materials: scattered over the regions that produced them. */
const FIELDS: FieldSite[] = [
  // Anthracite in north-east Pennsylvania; bituminous in western Pennsylvania, West Virginia and Maryland.
  { kind: 'coalMine', count: 16, terrain: [T.Hills, T.Mountains], boxes: [[-76.9, -75.4, 40.5, 41.6], [-81.9, -77.8, 37.4, 41.2]] },
  { kind: 'loggingCamp', count: 14, terrain: [T.Woods], boxes: [[-80.5, -69.5, 41.3, 45.0], [-80.5, -77.0, 37.5, 41.3]] },
  { kind: 'grainFarm', count: 14, terrain: [T.Clear], boxes: [[-81.9, -75.6, 39.0, 43.4], [-77.9, -75.5, 37.2, 39.0]] },
  { kind: 'cattleRanch', count: 10, terrain: [T.Clear], boxes: [[-81.9, -72.0, 37.0, 44.5]] },
  // The oil region around Titusville and Oil City.
  { kind: 'oilWell', count: 6, terrain: [T.Clear, T.Woods, T.Hills], boxes: [[-80.2, -79.0, 41.2, 41.95]] },
];

/** Processing plants: next to the cities that had them. */
const TOWN_SITES: [IndustryKind, string[]][] = [
  ['steelMill', ['Pittsburgh', 'Cleveland', 'Youngstown', 'Allentown', 'Baltimore', 'Wheeling', 'Harrisburg']],
  ['factory', ['New York', 'Philadelphia', 'Boston', 'Providence', 'Hartford', 'Worcester', 'Springfield', 'Baltimore', 'Rochester']],
  ['foodPlant', ['New York', 'Philadelphia', 'Boston', 'Baltimore', 'Buffalo', 'Cleveland', 'Richmond']],
  ['paperMill', ['Springfield', 'Albany', 'Portland', 'Burlington', 'Watertown', 'Williamsport']],
  ['refinery', ['Pittsburgh', 'Cleveland', 'Philadelphia', 'New York']],
];

const TITLE: Record<IndustryKind, string> = {
  coalMine: 'Colliery',
  loggingCamp: 'Lumber Camp',
  grainFarm: 'Grain Farm',
  cattleRanch: 'Stock Farm',
  oilWell: 'Oil Wells',
  steelMill: 'Steel Works',
  factory: 'Manufacturing Co.',
  foodPlant: 'Packing House',
  paperMill: 'Paper Mill',
  refinery: 'Oil Refinery',
};

/** Industries keep at least this far apart (squares, in any direction): about 8 km. */
const SPACING = 3 * SCALE;

function hash(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export function placeIndustries(world: World, toTile: (lon: number, lat: number) => [number, number]): void {
  const usedNames = new Set<string>();
  const free = (x: number, y: number): boolean => {
    if (!world.inBounds(x, y)) return false;
    // The whole 2×2 block must be dry land outside any town.
    for (let dy = 0; dy < INDUSTRY_SPAN; dy++) {
      for (let dx = 0; dx < INDUSTRY_SPAN; dx++) {
        if (!world.inBounds(x + dx, y + dy)) return false;
        const t = world.t(x + dx, y + dy);
        if (TERRAIN[t].water || t === T.Town) return false;
      }
    }
    for (const ind of world.industries) if (Math.max(Math.abs(ind.x - x), Math.abs(ind.y - y)) < SPACING) return false;
    return true;
  };
  const name = (kind: IndustryKind, x: number, y: number): string => {
    const city = world.nearestCity(x, y, 40 * SCALE);
    const place = city?.name ?? 'Frontier';
    let n = `${place} ${TITLE[kind]}`;
    if (usedNames.has(n) && city) {
      const side = Math.abs(x - city.x) > Math.abs(y - city.y) ? (x > city.x ? 'East' : 'West') : y > city.y ? 'South' : 'North';
      n = `${side} ${place} ${TITLE[kind]}`;
    }
    for (let k = 2; usedNames.has(n); k++) n = `${place} ${TITLE[kind]} No. ${k}`;
    usedNames.add(n);
    return n;
  };

  // Plants first: they need room next to their city.
  TOWN_SITES.forEach(([kind, cities], ki) => {
    for (const cityName of cities) {
      const c = world.cities.find((c) => c.name === cityName);
      if (!c) continue;
      let best: [number, number] | null = null;
      let bestScore = Infinity;
      const R = 5 * SCALE;
      for (let dy = -R; dy <= R; dy++) {
        for (let dx = -R; dx <= R; dx++) {
          const x = c.x + dx;
          const y = c.y + dy;
          const d = Math.max(Math.abs(dx), Math.abs(dy));
          if (d < 2 || !free(x, y)) continue;
          const t = world.t(x, y);
          if (t !== T.Clear && t !== T.Woods && t !== T.Hills) continue;
          const score = d / SCALE + hash(x, y, 40 + ki) * 1.5 + (t === T.Clear ? 0 : 0.8);
          if (score < bestScore) {
            bestScore = score;
            best = [x, y];
          }
        }
      }
      if (best) world.addIndustry(kind, name(kind, best[0], best[1]), best[0], best[1], c.size >= 3 ? 2 : 1).town = c.name;
    }
  });

  // Raw materials: the best-scoring free tiles of the right terrain in their regions.
  FIELDS.forEach((site, si) => {
    const candidates: [number, number, number][] = [];
    for (const [lon0, lon1, lat0, lat1] of site.boxes) {
      const [x0, y0] = toTile(lon0, lat1);
      const [x1, y1] = toTile(lon1, lat0);
      for (let y = Math.max(0, Math.floor(y0)); y <= Math.min(world.h - 1, Math.floor(y1)); y++) {
        for (let x = Math.max(0, Math.floor(x0)); x <= Math.min(world.w - 1, Math.floor(x1)); x++) {
          if (!site.terrain.includes(world.t(x, y))) continue;
          candidates.push([x, y, hash(x, y, 7 + si)]);
        }
      }
    }
    candidates.sort((a, b) => a[2] - b[2]);
    let placed = 0;
    for (const [x, y] of candidates) {
      if (placed >= site.count) break;
      if (!free(x, y)) continue;
      world.addIndustry(site.kind, name(site.kind, x, y), x, y, 1 + Math.floor(hash(x, y, 99) * 2));
      placed++;
    }
  });
}

// ---------- rebuilding an industry that stands in the way (DESIGN.md §2) ----------

/** What it costs to have an industry rebuilt out of the way, by level (small, medium, large). [Ours] */
export const REBUILD_FEE = [0, 10_000, 20_000, 40_000];
export const rebuildFee = (ind: Industry): number => priced(REBUILD_FEE[Math.max(1, Math.min(3, ind.level))]);

/** Out in the country an industry is rebuilt within this many squares (about 6 km), so it keeps its resource. */
const COUNTRY_REACH = 2;

/**
 * Where an industry would be rebuilt: the nearest 2×2 block of free dry land, outside any
 * town, that avoids the given tiles. An industry in a town stays in reach of the same town
 * (so its depot still serves it); one in the country stays within about 6 km. Null if there
 * is no room.
 */
export function rebuildSpot(world: World, ind: Industry, avoid: Set<number>): Tile | null {
  const blockFree = (x: number, y: number): boolean => {
    for (let dy = 0; dy < INDUSTRY_SPAN; dy++) {
      for (let dx = 0; dx < INDUSTRY_SPAN; dx++) {
        const tx = x + dx;
        const ty = y + dy;
        if (!world.inBounds(tx, ty)) return false;
        const i = world.idx(tx, ty);
        const t = world.t(tx, ty);
        if (avoid.has(i) || TERRAIN[t].water || t === T.Town) return false;
        if (world.track[i] || world.stationId[i]) return false;
        if (world.industryId[i] && world.industryId[i] !== ind.id) return false;
      }
    }
    return true;
  };
  const reach = ind.town ? TOWN_REACH + 4 * SCALE : COUNTRY_REACH;
  let best: Tile | null = null;
  let bestD = Infinity;
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      if (dx === 0 && dy === 0) continue;
      const x = ind.x + dx;
      const y = ind.y + dy;
      const d = dx * dx + dy * dy;
      if (d >= bestD || !blockFree(x, y)) continue;
      if (ind.town && townNear(world, x, y, TOWN_REACH)?.name !== ind.town) continue;
      best = { x, y };
      bestD = d;
    }
  }
  return best;
}

/** The industry's squares. */
export function industryTiles(world: World, ind: Industry): number[] {
  const out: number[] = [];
  for (let dy = 0; dy < INDUSTRY_SPAN; dy++)
    for (let dx = 0; dx < INDUSTRY_SPAN; dx++)
      if (world.inBounds(ind.x + dx, ind.y + dy)) out.push(world.idx(ind.x + dx, ind.y + dy));
  return out;
}
