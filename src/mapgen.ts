// Builds the tile map from the geography in geo.ts. Deterministic: same map every time.

import { SCALE, TILES_PER_DEGREE } from './units';
import { BOUNDS, CITIES, DOMES, LAND, RIDGES, RIVERS, WATER, type LonLat } from './geo';
import { placeIndustries } from './industries';
import { T, TERRAIN } from './terrain';
import { assignIndustryTowns, startSize } from './towns';
import { World } from './world';

/** Tiles per degree of latitude (about 5.5 km a tile). */
export const TPD = TILES_PER_DEGREE;
const KX = Math.cos((((BOUNDS.latMin + BOUNDS.latMax) / 2) * Math.PI) / 180);
export const MAP_W = Math.round((BOUNDS.lonMax - BOUNDS.lonMin) * KX * TPD);
export const MAP_H = Math.round((BOUNDS.latMax - BOUNDS.latMin) * TPD);

/** Longitude/latitude to fractional tile coordinates. */
export function toTile(lon: number, lat: number): [number, number] {
  return [(lon - BOUNDS.lonMin) * KX * TPD, (BOUNDS.latMax - lat) * TPD];
}

/** Fractional tile coordinates to longitude/latitude. */
export function toLonLat(x: number, y: number): [number, number] {
  return [BOUNDS.lonMin + x / (KX * TPD), BOUNDS.latMax - y / TPD];
}

function inPolygon(lon: number, lat: number, pts: readonly LonLat[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function distToPolyline(px: number, py: number, pts: [number, number][]): number {
  let best = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
    best = Math.min(best, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)));
  }
  return best;
}

// Seeded value noise.
function hash(ix: number, iy: number, seed: number): number {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 982451653);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function valueNoise(x: number, y: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed);
  const b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed);
  const d = hash(ix + 1, iy + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(x: number, y: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(x, y, seed + o * 101) * amp;
    norm += amp;
    amp *= 0.5;
    x *= 2;
    y *= 2;
  }
  return sum / norm;
}

const bump = (d: number): number => (d >= 1 ? 0 : (1 - d * d) ** 2);

export function generateWorld(seed = 1830): World {
  const world = new World(MAP_W, MAP_H);
  const ridges = RIDGES.map((r) => ({
    pts: r.pts.map(([lon, lat]) => toTile(lon, lat)),
    width: r.width * TPD,
    height: r.height,
  }));
  const domes = DOMES.map((d) => {
    const [x, y] = toTile(d.lon, d.lat);
    return { x, y, r: d.radius * TPD, height: d.height };
  });
  const cityTiles = CITIES.map((c) => toTile(c.lon, c.lat));

  for (let y = 0; y < MAP_H; y++) {
    for (let x = 0; x < MAP_W; x++) {
      const [lon, lat] = toLonLat(x + 0.5, y + 0.5);
      if (!inPolygon(lon, lat, LAND)) {
        world.setT(x, y, T.Ocean);
        continue;
      }
      const body = WATER.find((w) => inPolygon(lon, lat, w.pts));
      if (body) {
        world.setT(x, y, body.kind === 'lake' ? T.Lake : T.Ocean);
        continue;
      }

      // Height: the strongest nearby range, roughened by noise.
      let e = 0;
      for (const r of ridges) e = Math.max(e, r.height * bump(distToPolyline(x, y, r.pts) / r.width));
      for (const d of domes) e = Math.max(e, d.height * bump(Math.hypot(x - d.x, y - d.y) / d.r));
      const n1 = fbm(x / (12 * SCALE), y / (12 * SCALE), 3, seed);
      const n2 = fbm(x / (4 * SCALE), y / (4 * SCALE), 2, seed + 7);
      e = e * (0.45 + 0.8 * n1) + (n2 - 0.5) * 0.25;

      if (e > 0.62) {
        world.setT(x, y, T.Mountains);
      } else if (e > 0.34) {
        world.setT(x, y, T.Hills);
      } else {
        // Woods: thicker in the north and on high ground, thinner by the cities.
        const north = (lat - BOUNDS.latMin) / (BOUNDS.latMax - BOUNDS.latMin);
        let w = fbm(x / (7 * SCALE), y / (7 * SCALE), 3, seed + 13) + 0.28 * north + 0.35 * Math.max(0, e);
        for (const [cx, cy] of cityTiles) {
          const d = Math.hypot(x - cx, y - cy);
          if (d < 6 * SCALE) w -= (6 * SCALE - d) * (0.05 / SCALE);
        }
        world.setT(x, y, w > 0.68 ? T.Woods : T.Clear);
      }
    }
  }

  // Rivers: a 4-connected line of tiles, so track can't slip past diagonally.
  for (const river of RIVERS) {
    let px = -1;
    let py = -1;
    const mark = (x: number, y: number): void => {
      if (world.inBounds(x, y) && !TERRAIN[world.t(x, y)].openWater) world.setT(x, y, T.River);
    };
    for (let i = 0; i < river.pts.length - 1; i++) {
      const [ax, ay] = toTile(...river.pts[i]);
      const [bx, by] = toTile(...river.pts[i + 1]);
      const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 4);
      for (let s = 0; s <= steps; s++) {
        const x = Math.floor(ax + ((bx - ax) * s) / steps);
        const y = Math.floor(ay + ((by - ay) * s) / steps);
        if (x === px && y === py) continue;
        if (px >= 0 && x !== px && y !== py) mark(x, py);
        mark(x, y);
        px = x;
        py = y;
      }
    }
  }

  // Towns: a patch of town tiles around each city; rivers keep running through.
  for (const c of CITIES) {
    const [fx, fy] = toTile(c.lon, c.lat);
    let cx = Math.floor(fx);
    let cy = Math.floor(fy);
    if (!world.inBounds(cx, cy)) continue;
    if (TERRAIN[world.t(cx, cy)].openWater) {
      const land = nearestLand(world, cx, cy, 3 * SCALE);
      if (!land) continue;
      [cx, cy] = land;
    }
    // The same ground as on the first maps (a single square, a plus of 5, a disc of 21),
    // now in squares half the size: a 2×2 block, or a disc of about four times as many squares.
    const r = c.size === 3 ? 4.6 : c.size === 2 ? 2.6 : 0;
    const R = Math.max(1, Math.ceil(r));
    for (let dy = -R; dy <= R; dy++) {
      for (let dx = -R; dx <= R; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        const inside = r === 0 ? dx >= 0 && dx <= 1 && dy >= 0 && dy <= 1 : dx * dx + dy * dy <= r * r;
        if (!inside || !world.inBounds(x, y)) continue;
        if (!TERRAIN[world.t(x, y)].water) world.setT(x, y, T.Town);
      }
    }
    world.cities.push({ name: c.name, x: cx, y: cy, size: startSize(c.name, c.size) });
  }
  placeIndustries(world, toTile);
  assignIndustryTowns(world);
  return world;
}

function nearestLand(world: World, x: number, y: number, maxR: number): [number, number] | null {
  for (let r = 1; r <= maxR; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = x + dx;
        const ny = y + dy;
        if (world.inBounds(nx, ny) && !TERRAIN[world.t(nx, ny)].water) return [nx, ny];
      }
    }
  }
  return null;
}
