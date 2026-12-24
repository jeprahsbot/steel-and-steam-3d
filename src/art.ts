import { SCALE } from './units';
// All the game's art: flat-shaded isometric shapes drawn in code with the kit in iso.ts.
// Nothing here is an image file. The look is period-true: buildings and engines change with the era.
// Shape lists are built here; main.ts paints them into canvases (terrain, vehicles) or Pixi Graphics.

import { drawFreightCar, drawIndustry } from './art-industry';
import { type CargoId } from './cargo';
import { AXIS, Frame, Kit, hexNum, shade, type Shape, type V3 } from './iso';
import { locoById, powerOf, type LocoModel } from './rolling';
import { T, type TerrainId } from './terrain';
import { PAIR_GAP, PLATFORM_GAP, axisNormal, branchTrack, canCrossover, centreOffset, edgeOffset, halfTracks, primaryMask, stationAxis, stationGround, trackCentre } from './lanes';
import { DX, DY, INDUSTRY_SPAN, Kind, type Station, type StationKind, type World } from './world';

// ---------- palette ----------
export const PAL = {
  grass: '#9bcf5e',
  grassWoods: '#8cc451',
  grassHills: '#b2c86b',
  rock: '#b8ad98',
  townGround: '#d9cdb2',
  sand: '#e6d49e',
  earthL: '#9b7650',
  earthR: '#7a583a',
  ocean: '#4b9bd4',
  lake: '#57aadf',
  river: '#5ab2e4',
  waterHi: '#93d3f3',
  wheat: '#e4c96c',
  wheatRow: '#d3b55a',
  plough: '#b98a58',
  ploughRow: '#a3764a',
  ballast: '#c2b6a2',
  tie: '#6d4f36',
  rail: '#59606b',
  bufferStop: '#a8442f',
  brick: '#b5553e',
  clap: '#efe6d2',
  ochre: '#e3bf72',
  sage: '#a9b98f',
  slate: '#5d6573',
  shingle: '#8c5b3b',
  barn: '#b23b2e',
  soot: '#2b2b30',
  glass: '#3d4f63',
  foliage: '#4f9a45',
  foliageHi: '#72b75a',
  pine: '#3f7f45',
  pineHi: '#5f9c52',
  trunk: '#6b4a2f',
  coach: '#8c2f2a',
  cream: '#f2e3b4',
  mail: '#2c527f',
};

// ---------- overview (whole-map) colours ----------
const OVERVIEW: Record<TerrainId, string> = {
  [T.Ocean]: '#3f8fcb',
  [T.Lake]: '#4f9fd6',
  [T.River]: '#4f9fd6',
  [T.Clear]: '#94c95a',
  [T.Woods]: '#5c9e48',
  [T.Hills]: '#adc069',
  [T.Mountains]: '#a89c88',
  [T.Town]: '#d8c7a2',
};
export const OVERVIEW_TRACK = '#3b2a1e';
export const OVERVIEW_STATION = '#ffd24a';
export const OVERVIEW_INDUSTRY = '#6b4226';

export function overviewColor(t: TerrainId): string {
  return OVERVIEW[t];
}

/** Pixels per tile half-width on the overview canvas. */
export const OV = 4;

export function overviewDiamond(ctx: CanvasRenderingContext2D, world: World, x: number, y: number, color: string): void {
  const cx = (x - y) * OV + world.h * OV;
  const cy = (x + y) * (OV / 2);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + OV, cy + OV / 2);
  ctx.lineTo(cx, cy + OV);
  ctx.lineTo(cx - OV, cy + OV / 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

export function renderOverviewCanvas(world: World): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = (world.w + world.h) * OV;
  cv.height = (world.w + world.h) * (OV / 2) + 2;
  const ctx = cv.getContext('2d')!;
  for (let y = 0; y < world.h; y++) {
    for (let x = 0; x < world.w; x++) {
      overviewDiamond(ctx, world, x, y, world.industryAt(x, y) ? OVERVIEW_INDUSTRY : OVERVIEW[world.t(x, y) as TerrainId]);
    }
  }
  return cv;
}

// ---------- painting ----------
/** Paint shapes into a 2D canvas whose top-left is iso pixel (ox, oy), at res canvas px per iso px. */
export function paintCanvas(ctx: CanvasRenderingContext2D, shapes: Shape[], ox: number, oy: number, res: number): void {
  ctx.setTransform(res, 0, 0, res, -ox * res, -oy * res);
  ctx.lineJoin = 'round';
  for (const s of shapes) {
    const p = s.pts;
    ctx.beginPath();
    ctx.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    ctx.closePath();
    ctx.globalAlpha = s.alpha;
    ctx.fillStyle = s.fill;
    ctx.fill();
    if (s.seam) {
      ctx.strokeStyle = s.fill;
      ctx.lineWidth = 1.2 / res;
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

/** Bounds of a shape list in iso px. */
export function boundsOf(shapes: Shape[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of shapes) {
    for (let i = 0; i < s.pts.length; i += 2) {
      minX = Math.min(minX, s.pts[i]);
      maxX = Math.max(maxX, s.pts[i]);
      minY = Math.min(minY, s.pts[i + 1]);
      maxY = Math.max(maxY, s.pts[i + 1]);
    }
  }
  return { minX, minY, maxX, maxY };
}

// ---------- helpers ----------
/** A repeatable pseudo-random number in [0, 1) for a tile and a salt. */
export function hash(x: number, y: number, s = 0): number {
  let h = (x * 374761393 + y * 668265263 + s * 1013904223) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const isWater = (t: number): boolean => t === T.Ocean || t === T.Lake || t === T.River;
const WATER_Z = -0.08;

// ---------- terrain: the ground layer ----------
function groundColor(t: number): string {
  switch (t) {
    case T.Ocean:
      return PAL.ocean;
    case T.Lake:
      return PAL.lake;
    case T.River:
      return PAL.river;
    case T.Woods:
      return PAL.grassWoods;
    case T.Hills:
      return PAL.grassHills;
    case T.Mountains:
      return PAL.rock;
    case T.Town:
      return PAL.townGround;
    default:
      return PAL.grass;
  }
}

/** Flat ground of one chunk: tiles, shores, banks, fields and the map's edge. */
export function groundShapes(world: World, x0: number, y0: number, n: number): Shape[] {
  const k = new Kit();
  const x1 = Math.min(world.w, x0 + n);
  const y1 = Math.min(world.h, y0 + n);
  const sea = (x: number, y: number): boolean => world.inBounds(x, y) && (world.t(x, y) === T.Ocean || world.t(x, y) === T.Lake);
  const wet = (x: number, y: number): boolean => world.inBounds(x, y) && isWater(world.t(x, y));
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const t = world.t(x, y);
      const water = isWater(t);
      const z = water ? WATER_Z : 0;
      k.key(x + y);
      k.flat(x, y, 1, 1, z, groundColor(t), true);
      if (water) {
        if (hash(x, y, 7) < 0.18) k.flat(x + 0.25, y + 0.4 + hash(x, y, 8) * 0.3, 0.4, 0.04, z, PAL.waterHi);
        continue;
      }
      // Sandy shore where the land meets open water.
      if (sea(x + 1, y)) k.flat(x + 0.8, y, 0.2, 1, 0, PAL.sand, true);
      if (sea(x - 1, y)) k.flat(x, y, 0.2, 1, 0, PAL.sand, true);
      if (sea(x, y + 1)) k.flat(x, y + 0.8, 1, 0.2, 0, PAL.sand, true);
      if (sea(x, y - 1)) k.flat(x, y, 1, 0.2, 0, PAL.sand, true);
      // Banks: the drop from land down to water in front of it.
      if (wet(x + 1, y)) k.poly([[x + 1, y, 0], [x + 1, y + 1, 0], [x + 1, y + 1, WATER_Z], [x + 1, y, WATER_Z]], PAL.earthR, 1, true);
      if (wet(x, y + 1)) k.poly([[x, y + 1, 0], [x + 1, y + 1, 0], [x + 1, y + 1, WATER_Z], [x, y + 1, WATER_Z]], PAL.earthL, 1, true);
      // Fields on open farmland.
      if (t === T.Clear) {
        const r = hash(x, y, 3);
        if (r < 0.16) {
          const wheat = r < 0.08;
          k.flat(x + 0.08, y + 0.08, 0.84, 0.84, 0.001, wheat ? PAL.wheat : PAL.plough);
          for (let i = 0; i < 5; i++) {
            if (wheat) k.flat(x + 0.12 + i * 0.16, y + 0.1, 0.05, 0.8, 0.002, PAL.wheatRow);
            else k.flat(x + 0.1, y + 0.12 + i * 0.16, 0.8, 0.05, 0.002, PAL.ploughRow);
          }
        }
      }
    }
  }
  // The edge of the world: a slab of earth (or water) along the near sides.
  const D = -0.35;
  if (x1 === world.w) {
    for (let y = y0; y < y1; y++) {
      const w = isWater(world.t(world.w - 1, y));
      const z = w ? WATER_Z : 0;
      k.key(world.w + y + 1);
      k.poly([[world.w, y, z], [world.w, y + 1, z], [world.w, y + 1, D], [world.w, y, D]], w ? shade(PAL.ocean, 0.7) : PAL.earthR, 1, true);
    }
  }
  if (y1 === world.h) {
    for (let x = x0; x < x1; x++) {
      const w = isWater(world.t(x, world.h - 1));
      const z = w ? WATER_Z : 0;
      k.key(world.h + x + 1);
      k.poly([[x, world.h, z], [x + 1, world.h, z], [x + 1, world.h, D], [x, world.h, D]], w ? shade(PAL.ocean, 0.85) : PAL.earthL, 1, true);
    }
  }
  return k.shapes();
}

// ---------- terrain: the object layer (trees, hills, mountains, towns, farms) ----------
function tree(k: Kit, x: number, y: number, s: number, pine: boolean): void {
  k.key(x + y);
  k.ellipse(x, y, 0, 6 * s, 3 * s, '#1e3214', 0.18, 3 * s, 1);
  k.box(AXIS, x - 0.015, y - 0.015, 0, 0.03, 0.03, 0.12 * s, PAL.trunk);
  if (pine) {
    const f = new Frame(x, y, 1, 1);
    k.poly([f.p(0, 0, 0.62 * s), f.p(0, 0, 0.1 * s), f.p(0, 0.13 * s, 0.1 * s)], PAL.pineHi);
    k.poly([f.p(0, 0, 0.62 * s), f.p(0, 0, 0.1 * s), f.p(0, -0.13 * s, 0.1 * s)], PAL.pine);
  } else {
    k.ellipse(x, y, 0.3 * s, 6.5 * s, 6.5 * s, PAL.foliage);
    k.ellipse(x, y, 0.3 * s, 3.6 * s, 3.6 * s, PAL.foliageHi, 1, -2 * s, -2.2 * s);
  }
}

/** A rounded two-tone hill, drawn in screen space around a ground point. */
function hill(k: Kit, x: number, y: number, r: number, h: number, c: string): void {
  k.key(x + y);
  const [cx, cy] = k.toScreen(x, y, 0);
  const rx = r * 32 * Math.SQRT2 * k.px;
  const ry = r * 16 * Math.SQRT2 * k.px;
  const top = ry + h * 36 * k.px;
  const n = 14;
  const out: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = Math.PI + (i / n) * Math.PI;
    out.push(cx + Math.cos(t) * rx, cy + Math.sin(t) * top);
  }
  for (let i = 1; i < n; i++) {
    const t = (i / n) * Math.PI;
    out.push(cx + Math.cos(t) * rx, cy + Math.sin(t) * ry);
  }
  k.screen(out, c);
  const lit: number[] = [];
  for (let i = n / 2; i >= 0; i--) {
    const t = Math.PI + (i / n) * Math.PI;
    lit.push(cx + Math.cos(t) * rx, cy + Math.sin(t) * top);
  }
  for (let i = 1; i <= n / 2; i++) {
    const t = Math.PI - (i / n) * Math.PI;
    lit.push(cx + Math.cos(t) * rx, cy + Math.sin(t) * ry);
  }
  k.screen(lit, shade(c, 1.12));
}

function mountain(k: Kit, x: number, y: number): void {
  const s = 0.75 + hash(x, y, 11) * 0.45;
  const h = 0.75 + hash(x, y, 12) * 0.55;
  const da = (hash(x, y, 13) - 0.5) * 0.25;
  const db = (hash(x, y, 14) - 0.5) * 0.25;
  const a = x + 0.5 - s / 2;
  const b = y + 0.5 - s / 2;
  k.key(x + y + 0.9);
  k.pyramid(AXIS, a, b, 0, s, s, h, '#9a8f80', da, db);
  if (h > 1.0) {
    // a snow cap: the top 30% of the same pyramid
    const f = 0.3;
    const ax = a + s / 2 + da;
    const ay = b + s / 2 + db;
    k.pyramid(AXIS, ax - (s / 2 + da) * f, ay - (s / 2 + db) * f, h * (1 - f), s * f, s * f, h * f, '#f4f4f0', da * f, db * f);
  }
}

interface HouseStyle {
  wall: string;
  roof: string;
}
const HOUSE_STYLES: HouseStyle[] = [
  { wall: PAL.clap, roof: PAL.slate },
  { wall: PAL.brick, roof: PAL.slate },
  { wall: PAL.ochre, roof: PAL.shingle },
  { wall: PAL.clap, roof: '#7a3a2e' },
  { wall: PAL.sage, roof: PAL.shingle },
  { wall: PAL.brick, roof: '#4e4a48' },
];

/** A house centred on (x, y): w along x, d along y, h wall height. */
function house(k: Kit, x: number, y: number, w: number, d: number, h: number, st: HouseStyle, along: 'a' | 'b', chimney: boolean): void {
  const a = x - w / 2;
  const b = y - d / 2;
  k.key(x + y);
  k.box(AXIS, a, b, 0, w, d, h, st.wall);
  const floors = h > 0.22 ? 2 : 1;
  for (let fl = 0; fl < floors; fl++) {
    const z0 = 0.035 + fl * 0.11;
    const nwF = Math.max(1, Math.round(w / 0.1));
    const nwS = Math.max(1, Math.round(d / 0.1));
    for (let i = 0; i < nwF; i++) {
      if (fl === 0 && nwF > 1 && i === Math.floor(nwF / 2)) continue;
      const m = a + (w * (i + 0.5)) / nwF;
      k.pane(AXIS, b + d + 0.001, m - 0.018, m + 0.018, z0, z0 + 0.05, PAL.glass);
    }
    for (let i = 0; i < nwS; i++) {
      const m = b + (d * (i + 0.5)) / nwS;
      k.paneEnd(AXIS, a + w + 0.001, m - 0.018, m + 0.018, z0, z0 + 0.05, shade(PAL.glass, 0.85));
    }
  }
  const dm = a + w / 2;
  k.pane(AXIS, b + d + 0.002, dm - 0.022, dm + 0.022, 0, 0.075, '#5a3b26');
  const rh = Math.min(w, d) * 0.55;
  k.gable(AXIS, a, b, h, w, d, rh, st.roof, st.wall, along, 0.02);
  if (chimney) k.box(AXIS, a + w * 0.2, b + d * 0.3, h, 0.035, 0.035, rh + 0.04, PAL.brick);
}

function church(k: Kit, x: number, y: number): void {
  k.key(x + y);
  k.box(AXIS, x - 0.18, y - 0.26, 0, 0.36, 0.42, 0.22, PAL.clap);
  k.gable(AXIS, x - 0.18, y - 0.26, 0.22, 0.36, 0.42, 0.18, PAL.slate, PAL.clap, 'b', 0.02);
  k.key(x + y + 0.3);
  k.box(AXIS, x - 0.08, y + 0.16, 0, 0.16, 0.14, 0.42, PAL.clap);
  k.pane(AXIS, y + 0.301, x - 0.025, x + 0.025, 0.28, 0.35, PAL.glass);
  k.pane(AXIS, y + 0.301, x - 0.03, x + 0.03, 0, 0.09, '#5a3b26');
  k.pyramid(AXIS, x - 0.09, y + 0.15, 0.42, 0.18, 0.16, 0.3, PAL.slate);
}

function farm(k: Kit, x: number, y: number): void {
  k.key(x + y - 0.3);
  k.box(AXIS, x - 0.3, y - 0.25, 0, 0.32, 0.26, 0.16, PAL.barn);
  k.pane(AXIS, y + 0.011, x - 0.2, x - 0.1, 0, 0.11, '#6b2219');
  k.gable(AXIS, x - 0.3, y - 0.25, 0.16, 0.32, 0.26, 0.12, '#5b4a44', PAL.barn, 'a', 0.02);
  house(k, x + 0.2, y + 0.18, 0.2, 0.18, 0.14, HOUSE_STYLES[0], 'a', true);
  k.key(x + y + 0.1);
  k.pyramid(AXIS, x - 0.3, y + 0.12, 0, 0.14, 0.14, 0.12, '#d8b75a');
}

/**
 * One old square's buildings in a town: more and taller near the middle of a big city.
 * (x, y) is the corner in art coordinates; (cx, cy) the real centre of the ground it covers,
 * span squares across (2 for a whole block, 1 for a lone square).
 */
function townTile(k: Kit, world: World, x: number, y: number, cx: number, cy: number, span: number): void {
  const city = world.nearestCity(Math.floor(cx), Math.floor(cy), 7 * SCALE);
  if (city && Math.abs(city.x + 0.5 - cx) < span / 2 && Math.abs(city.y + 0.5 - cy) < span / 2) {
    church(k, x + 0.5, y + 0.5);
    return;
  }
  // Distances in old squares, so the look of a town is as before.
  const dist = city ? Math.hypot(city.x + 0.5 - cx, city.y + 0.5 - cy) / SCALE : 9;
  const big = city ? city.size : 1;
  const core = big >= 2 && dist < big * 1.2;
  const spots: [number, number][] = [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.27, 0.73],
    [0.73, 0.73],
  ];
  spots.forEach(([sx, sy], i) => {
    const r = hash(x, y, 20 + i);
    if (!core && r < 0.3) return;
    const st = HOUSE_STYLES[Math.floor(hash(x, y, 30 + i) * HOUSE_STYLES.length)];
    const along = hash(x, y, 40 + i) < 0.5 ? 'a' : 'b';
    const tall = core && r > 0.45;
    const w = along === 'a' ? 0.34 : 0.26;
    const d = along === 'a' ? 0.26 : 0.34;
    house(k, x + sx, y + sy, w, d, tall ? 0.26 : 0.15, tall ? HOUSE_STYLES[1 + (i % 2) * 4] : st, along, r > 0.6);
  });
}

/** Scenery and buildings are drawn for the first maps' squares, filling a BLOCK × BLOCK block of today's. */
const BLOCK = SCALE;

/** A square that can't take part in a scenery block: it has track (tunnels aside), a station or an industry. */
function busy(world: World, x: number, y: number): boolean {
  const i = world.idx(x, y);
  return (world.track[i] !== 0 && world.kind[i] !== Kind.Tunnel) || world.stationId[i] !== 0 || world.industryId[i] !== 0 || onStationGround(world, x, y);
}

let groundCache: { world: World; key: string; tiles: Set<number> } | null = null;
/** True on the squares a station's platforms and building cover (no trees or houses there). */
function onStationGround(world: World, x: number, y: number): boolean {
  const key = world.stations.map((s) => `${s.id}:${s.kind}:${world.track[world.idx(s.x, s.y)]}:${world.lanes[world.idx(s.x, s.y)]}`).join(',');
  if (!groundCache || groundCache.world !== world || groundCache.key !== key) {
    const tiles = new Set<number>();
    for (const st of world.stations) for (const g of stationGround(world, st)) tiles.add(world.idx(g.x, g.y));
    groundCache = { world, key, tiles };
  }
  return groundCache.tiles.has(world.idx(x, y));
}

/** True if the block at (bx, by) is all one terrain with nothing on it, so it gets full-size scenery. */
function wholeBlock(world: World, bx: number, by: number): boolean {
  if (!world.inBounds(bx + BLOCK - 1, by + BLOCK - 1)) return false;
  const t = world.t(bx, by);
  for (let dy = 0; dy < BLOCK; dy++)
    for (let dx = 0; dx < BLOCK; dx++) if (world.t(bx + dx, by + dy) !== t || busy(world, bx + dx, by + dy)) return false;
  return true;
}

/** The scenery of one old square at art corner (x, y), covering real ground centred on (cx, cy), span squares across. */
function scenery(k: Kit, world: World, t: number, x: number, y: number, cx: number, cy: number, span: number): void {
  if (t === T.Woods) {
    const nTrees = 3 + Math.floor(hash(x, y, 1) * 2);
    for (let j = 0; j < nTrees; j++) {
      const px = x + 0.2 + hash(x, y, 50 + j) * 0.6;
      const py = y + 0.2 + hash(x, y, 60 + j) * 0.6;
      const pine = hash(x, y, 80 + j) < 0.3 + (cy < world.h * 0.4 ? 0.3 : 0);
      tree(k, px, py, 0.85 + hash(x, y, 70 + j) * 0.35, pine);
    }
  } else if (t === T.Hills) {
    hill(k, x + 0.5 + (hash(x, y, 2) - 0.5) * 0.3, y + 0.5 + (hash(x, y, 4) - 0.5) * 0.3, 0.42 + hash(x, y, 5) * 0.12, 0.16 + hash(x, y, 6) * 0.12, '#9dbb5c');
    if (hash(x, y, 9) < 0.3) tree(k, x + 0.8, y + 0.75, 0.8, true);
  } else if (t === T.Mountains) {
    mountain(k, x, y);
  } else if (t === T.Town) {
    townTile(k, world, x, y, cx, cy, span);
  } else if (t === T.Clear) {
    const r = hash(x, y, 3);
    if (r > 0.16 && r < 0.2) farm(k, x + 0.5, y + 0.5);
    else if (r > 0.9) tree(k, x + 0.3 + hash(x, y, 90) * 0.4, y + 0.3 + hash(x, y, 91) * 0.4, 0.9, false);
  }
}

/**
 * Trees, hills, mountains, towns, farms and industries of one chunk. Scenery fills whole 2×2 blocks
 * at the size it had on the first maps; where track or a station breaks a block up, each free square
 * gets its own smaller scenery. Squares with track keep clear ground.
 */
export function objectShapes(world: World, x0: number, y0: number, n: number): Shape[] {
  const k = new Kit();
  const x1 = Math.min(world.w, x0 + n);
  const y1 = Math.min(world.h, y0 + n);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = world.idx(x, y);
      const kind = world.kind[i];
      const ind = world.industryAt(x, y);
      if (ind) {
        if (ind.x === x && ind.y === y) {
          k.scaleAbout(x, y, INDUSTRY_SPAN);
          drawIndustry(k, ind.kind, x, y, ind.level);
          k.scaleAbout(0, 0, 1);
        }
        continue;
      }
      if (world.track[i] && kind !== Kind.Tunnel) continue;
      const bx = x - (x % BLOCK);
      const by = y - (y % BLOCK);
      if (wholeBlock(world, bx, by)) {
        if (x === bx && y === by) {
          k.scaleAbout(bx, by, BLOCK);
          scenery(k, world, world.t(bx, by), bx, by, bx + BLOCK / 2, by + BLOCK / 2, BLOCK);
          k.scaleAbout(0, 0, 1);
        }
      } else if (!world.stationId[i] && !onStationGround(world, x, y)) {
        scenery(k, world, world.t(x, y), x, y, x + 0.5, y + 0.5, 1);
      }
      if (kind === Kind.Tunnel) tunnelPortals(k, world, x, y);
    }
  }
  return k.shapes();
}

function tunnelPortals(k: Kit, world: World, x: number, y: number): void {
  const mask = world.track[world.idx(x, y)];
  for (let d = 0; d < 8; d++) {
    if (!(mask & (1 << d))) continue;
    const nx = x + DX[d];
    const ny = y + DY[d];
    if (world.inBounds(nx, ny) && world.kind[world.idx(nx, ny)] === Kind.Tunnel) continue;
    // A stone arch at the tile's edge, facing out along d.
    const f = new Frame(x + 0.5 + DX[d] * 0.38, y + 0.5 + DY[d] * 0.38, DY[d], -DX[d]);
    k.key(x + y + 1.9);
    const outer: V3[] = [];
    const inner: V3[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = (i / 10) * Math.PI;
      outer.push(f.p(Math.cos(t) * 0.24, 0, 0.02 + Math.sin(t) * 0.26));
      inner.push(f.p(Math.cos(t) * 0.16, 0, Math.sin(t) * 0.18));
    }
    k.poly(outer, '#8c8478');
    k.poly(inner, '#1f1d1b');
  }
}

// ---------- track (above the ground, below the object layer) ----------
const HALF_BALLAST = 0.17;
const GAUGE = 0.075;

/** Track of one chunk in three passes (beds, ties, rails) so the rails run unbroken over joints. */
export function trackShapes(world: World, x0: number, y0: number, n: number): Shape[] {
  const beds = new Kit();
  const ties = new Kit();
  const rails = new Kit();
  const x1 = Math.min(world.w, x0 + n);
  const y1 = Math.min(world.h, y0 + n);
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = world.idx(x, y);
      const mask = world.track[i];
      if (!mask) continue;
      const kind = world.kind[i];
      if (kind === Kind.Tunnel) continue;
      const bridge = kind === Kind.WoodenBridge || kind === Kind.StoneBridge;
      const z = bridge ? 0.05 : 0;
      const cx = x + 0.5;
      const cy = y + 0.5;
      beds.key(x + y - 1);
      if (bridge) bridgePiers(beds, cx, cy, kind === Kind.StoneBridge);
      beds.key(x + y);
      /** One piece of track from (ax, ay) to (bx, by). */
      const piece = (ax: number, ay: number, bx: number, by: number, sleepers = true): void => {
        const len = Math.hypot(bx - ax, by - ay);
        if (len < 0.005) return;
        const f = new Frame(ax, ay, bx - ax, by - ay);
        if (kind === Kind.WoodenBridge) {
          beds.box(f, 0, -0.17, 0.02, len, 0.34, 0.03, '#9a7148');
        } else if (kind === Kind.StoneBridge) {
          beds.box(f, 0, -0.19, 0.0, len, 0.38, 0.05, '#aaa192');
          beds.box(f, 0, -0.19, 0.05, len, 0.03, 0.04, '#8f8676');
          beds.box(f, 0, 0.16, 0.05, len, 0.03, 0.04, '#8f8676');
        } else {
          beds.poly([f.p(0, -HALF_BALLAST, 0), f.p(len, -HALF_BALLAST, 0), f.p(len, HALF_BALLAST, 0), f.p(0, HALF_BALLAST, 0)], ownerBallast[world.owner[i]] ?? PAL.ballast);
        }
        if (sleepers) {
          for (let t = 0.06; t < len; t += 0.11) {
            ties.poly([f.p(t - 0.02, -0.13, z + 0.005), f.p(t + 0.02, -0.13, z + 0.005), f.p(t + 0.02, 0.13, z + 0.005), f.p(t - 0.02, 0.13, z + 0.005)], PAL.tie);
          }
        }
        for (const s of [-GAUGE, GAUGE]) {
          rails.poly([f.p(-0.01, s - 0.011, z + 0.012), f.p(len + 0.01, s - 0.011, z + 0.012), f.p(len + 0.01, s + 0.011, z + 0.012), f.p(-0.01, s + 0.011, z + 0.012)], PAL.rail);
        }
      };
      const centres: Record<number, [number, number][]> = {};
      for (let d = 0; d < 8; d++) {
        if (!(mask & (1 << d))) continue;
        const [nx, ny] = axisNormal(d);
        const ex = cx + DX[d] / 2;
        const ey = cy + DY[d] / 2;
        const list: [number, number][] = [];
        const branch = !(primaryMask(world, x, y) & (1 << d)) && world.tracksAt(x, y) > 1;
        for (let k = 0; k < halfTracks(world, x, y, d); k++) {
          const c = centreOffset(world, x, y, d, k);
          const e = edgeOffset(world, x, y, d, k);
          let [sx, sy] = [cx + nx * c, cy + ny * c];
          if (branch) {
            // It leaves from the track on its side of the line.
            const j = branchTrack(world, x, y, d);
            const [px, py] = trackCentre(world, x, y, j.half, j.k);
            [sx, sy] = [cx + px, cy + py];
          }
          list.push([sx, sy]);
          piece(sx, sy, ex + nx * e, ey + ny * e);
        }
        centres[d] = list;
      }
      // Round a bend, join each track's two halves at the centre.
      const prim = primaryMask(world, x, y);
      const ds = Object.keys(centres).map(Number).filter((d) => prim & (1 << d));
      if (ds.length === 2 && world.tracksAt(x, y) > 1) {
        const [a, b] = ds;
        centres[a].forEach(([px, py], k) => {
          const q = centres[b][k];
          if (q) piece(px, py, q[0], q[1], false);
        });
      }
      // Where single track goes on from the end of a double line, the other tracks end at buffer stops.
      if (ds.length === 1 && world.single[i] && world.tracksAt(x, y) > 1 && !world.stationId[i]) {
        const joined = new Set<number>();
        for (let d = 0; d < 8; d++) if (mask & ~prim & (1 << d)) joined.add(branchTrack(world, x, y, d).k);
        const d = ds[0];
        const len = Math.hypot(DX[d], DY[d]);
        centres[d].forEach(([px, py], k) => {
          if (joined.has(k)) return;
          const f = new Frame(px, py, DX[d] / len, DY[d] / len);
          rails.box(f, -0.05, -0.12, z, 0.06, 0.24, 0.07, PAL.bufferStop);
        });
      }
      // A crossover: an X between each pair of neighbouring tracks, across the whole square.
      if (world.crossover[i] && canCrossover(world, x, y)) {
        const d = ds[0];
        const back = (d + 4) & 7;
        const [nx, ny] = axisNormal(d);
        const n = world.tracksAt(x, y);
        const at = (dd: number, k: number): [number, number] => {
          const o = edgeOffset(world, x, y, dd, k);
          return [cx + DX[dd] / 2 + nx * o, cy + DY[dd] / 2 + ny * o];
        };
        // Tracks in order across the line, the same on both halves of a straight square.
        const order = Array.from({ length: n }, (_, k) => k).sort((p, q) => edgeOffset(world, x, y, d, p) - edgeOffset(world, x, y, d, q));
        for (let j = 0; j + 1 < n; j++) {
          const [p, q] = [order[j], order[j + 1]];
          const [a1, a2] = [at(back, p), at(d, q)];
          const [b1, b2] = [at(back, q), at(d, p)];
          piece(a1[0], a1[1], a2[0], a2[1]);
          piece(b1[0], b1[1], b2[0], b2[1]);
        }
      }
    }
  }
  return [...beds.shapes(), ...ties.shapes(), ...rails.shapes()];
}

function bridgePiers(k: Kit, cx: number, cy: number, stone: boolean): void {
  if (stone) {
    k.box(AXIS, cx - 0.1, cy - 0.1, -0.08, 0.2, 0.2, 0.08, '#958b7a');
  } else {
    for (const [ox, oy] of [[-0.1, -0.1], [0.08, -0.1], [-0.1, 0.08], [0.08, 0.08]]) {
      k.box(AXIS, cx + ox, cy + oy, -0.08, 0.025, 0.025, 0.1, '#6e5236');
    }
  }
}

// ---------- stations ----------
export { stationAxis };

/**
 * A station on its tile, lined up with the track and spanning every platform track. The
 * building stands beyond the far track (away from the viewer), so trains pass in front of it.
 */
export function stationShapes(world: World, st: Station): Shape[] {
  const mask = world.track[world.idx(st.x, st.y)];
  const d = stationAxis(mask);
  let f = new Frame(st.x + 0.5, st.y + 0.5, DX[d], DY[d]);
  // The -b side must be the far side: turn the frame round if +b points away from the viewer.
  if (f.nx + f.ny < -1e-6 || (Math.abs(f.nx + f.ny) < 1e-6 && f.nx < 0)) f = new Frame(st.x + 0.5, st.y + 0.5, -DX[d], -DY[d]);
  // Where each track crosses the station, across the frame, in the old units (drawn at twice the size).
  const [nx, ny] = axisNormal(d);
  const bs: number[] = [];
  for (let k = 0; k < halfTracks(world, st.x, st.y, d); k++) {
    const o = centreOffset(world, st.x, st.y, d, k);
    bs.push(((nx * f.nx + ny * f.ny) * o) / BLOCK);
  }
  bs.sort((p, q) => p - q);
  if (!bs.length) bs.push(0);
  const k = new Kit();
  k.auto = true;
  // Drawn at the size it had on the first maps; platforms and roof reach the ends of its square.
  k.scaleAbout(st.x + 0.5, st.y + 0.5, BLOCK);
  drawStation(k, f, st.kind, (d & 1 ? Math.SQRT1_2 : 0.5) / BLOCK, bs);
  return k.shapes();
}

function drawStation(k: Kit, f: Frame, size: StationKind, L: number, bs: number[]): void {
  const plat = '#cdbfa6';
  const far = bs[0];
  const near = bs[bs.length - 1];
  const RAIL = 0.07; // half the width a track needs, in the old units
  /** An island platform between the two tracks of each pair; a track without a partner gets one on its outer side. */
  const pairGap = (PLATFORM_GAP + PAIR_GAP) / 2 / BLOCK;
  const islands = (h: number): void => {
    const paired = bs.map(() => false);
    for (let j = 0; j + 1 < bs.length; j++) {
      if (bs[j + 1] - bs[j] < pairGap) continue;
      paired[j] = paired[j + 1] = true;
      k.box(f, -L, bs[j] + RAIL, 0, 2 * L, bs[j + 1] - bs[j] - 2 * RAIL, h, plat);
    }
    bs.forEach((b, j) => {
      if (paired[j]) return;
      if (j === 0) k.box(f, -L, b - 0.2, 0, 2 * L, 0.13, h, plat);
      else k.box(f, -L, b + 0.07, 0, 2 * L, 0.13, h, plat);
    });
  };
  if (size === 'annex') {
    // A loading siding: a timber stage with a gantry over the tracks and a small office.
    k.box(f, -L, far - 0.33, 0, 2 * L, 0.15, 0.05, '#8a6a48');
    for (const a of [-0.22, 0.18]) {
      k.box(f, a, far - 0.36, 0, 0.04, 0.04, 0.3, '#5e4a36');
      k.box(f, a, near + 0.3, 0, 0.04, 0.04, 0.3, '#5e4a36');
    }
    k.box(f, -0.22, far - 0.36, 0.3, 0.44, near - far + 0.7, 0.04, '#6b5440');
    k.box(f, 0.22, far - 0.32, 0.05, 0.16, 0.12, 0.09, '#a58a62');
    k.gable(f, 0.22, far - 0.32, 0.14, 0.16, 0.12, 0.05, PAL.shingle, '#a58a62', 'a', 0.015);
    return;
  }
  if (size === 'depot') {
    islands(0.03);
    k.box(f, -0.12, far - 0.33, 0.03, 0.24, 0.1, 0.1, '#9a6a3e');
    k.pane(f, far - 0.23 + 0.001, -0.03, 0.03, 0.03, 0.11, '#5a3b26');
    k.gable(f, -0.12, far - 0.33, 0.13, 0.24, 0.1, 0.07, PAL.shingle, '#9a6a3e', 'a', 0.02);
    return;
  }
  if (size === 'station') {
    islands(0.03);
    k.box(f, -0.24, far - 0.46, 0, 0.48, 0.26, 0.18, PAL.brick);
    for (let i = 0; i < 4; i++) {
      const m = -0.18 + i * 0.12;
      if (i === 2) k.pane(f, far - 0.2 + 0.001, m - 0.025, m + 0.025, 0, 0.11, '#5a3b26');
      else k.pane(f, far - 0.2 + 0.001, m - 0.02, m + 0.02, 0.06, 0.12, PAL.glass);
    }
    k.gable(f, -0.24, far - 0.46, 0.18, 0.48, 0.26, 0.13, PAL.slate, PAL.brick, 'a', 0.03);
    k.box(f, -0.14, far - 0.38, 0.18, 0.04, 0.04, 0.17, PAL.brick);
    // A train shed roof over every track, carried on posts on the far and near sides.
    for (const a of [-L + 0.02, L - 0.04]) {
      k.box(f, a, far - 0.12, 0.03, 0.02, 0.02, 0.13, '#5e4a36');
      k.box(f, a, near + 0.1, 0, 0.02, 0.02, 0.16, '#5e4a36');
    }
    k.gable(f, -L, far - 0.16, 0.16, 2 * L, near - far + 0.32, 0.06, '#8a6f55', '#a58a62', 'a', 0.015);
    return;
  }
  // terminal: a stone head house with a clock tower, platforms on both sides and between the tracks
  islands(0.03);
  k.box(f, -0.36, far - 0.52, 0, 0.72, 0.32, 0.26, '#c9b48d');
  for (let fl = 0; fl < 2; fl++) {
    for (let i = 0; i < 6; i++) {
      const m = -0.3 + i * 0.12;
      k.pane(f, far - 0.2 + 0.001, m - 0.025, m + 0.025, 0.05 + fl * 0.11, 0.11 + fl * 0.11, PAL.glass);
    }
  }
  k.gable(f, -0.36, far - 0.52, 0.26, 0.72, 0.32, 0.12, '#6e3b2e', '#c9b48d', 'a', 0.03);
  k.box(f, -0.07, far - 0.28, 0, 0.14, 0.12, 0.5, '#bfa77c');
  k.pane(f, far - 0.16 + 0.001, -0.035, 0.035, 0.36, 0.43, '#f6efd9');
  k.pyramid(f, -0.08, far - 0.29, 0.5, 0.16, 0.14, 0.14, '#4e5a66');
  for (const a of [-L + 0.02, L - 0.04]) {
    k.box(f, a, far - 0.12, 0.03, 0.018, 0.018, 0.15, '#4a4f57');
    k.box(f, a, near + 0.1, 0.03, 0.018, 0.018, 0.15, '#4a4f57');
  }
  // A flat glass roof over every track.
  k.box(f, -L, far - 0.16, 0.18, 2 * L, near - far + 0.32, 0.012, '#8aa0ad');
}

// ---------- railroad colours ----------

/** Ballast colour of each railroad's track: the player's plain, each rival's tinted with its colour. */
let ownerBallast: string[] = [];

/** Sets the railroads' colours, by id (0, the player, is ignored). */
export function setOwnerColors(colors: string[]): void {
  const mixHex = (a: string, b: string, t: number): string => {
    const pa = [1, 3, 5].map((k) => parseInt(a.slice(k, k + 2), 16));
    const pb = [1, 3, 5].map((k) => parseInt(b.slice(k, k + 2), 16));
    return '#' + pa.map((v, k) => Math.round(v + (pb[k] - v) * t).toString(16).padStart(2, '0')).join('');
  };
  ownerBallast = colors.map((c, i) => (i && c ? mixHex(PAL.ballast, c, 0.55) : PAL.ballast));
}

// ---------- rolling stock ----------
export const VEHICLE_RES = 8; // texture px per iso px, so the closest zoom stays sharp

interface LocoLook {
  leading: number;
  drivers: number;
  cab: boolean;
  stack: 'tall' | 'balloon' | 'diamond' | 'short';
  long: number;
}

function locoLook(m: LocoModel): LocoLook {
  const [lead, drive] = m.wheels.split('-').map(Number);
  return {
    leading: lead,
    drivers: drive / 2,
    cab: m.year >= 1840,
    stack: m.year < 1840 ? 'tall' : m.year < 1860 ? 'balloon' : m.year < 1880 ? 'diamond' : 'short',
    long: drive >= 6 || lead >= 4 ? 0.04 : 0,
  };
}

/** Wheels on the side that faces the viewer (none when both sides are edge-on). */
function wheels(k: Kit, f: Frame, list: [number, number][], half: number, spoke: string): void {
  const s = f.side;
  if (!s) return;
  for (const [a, r] of list) {
    k.key(9999 + a);
    const b = s * (half + 0.004);
    k.disc(f, a, b, r, r, '#1f1f22', 12);
    k.disc(f, a, b + s * 0.001, r, r * 0.72, spoke, 12);
    k.disc(f, a, b + s * 0.002, r, r * 0.25, '#1f1f22', 8);
  }
}

/** A diesel or electric: one long body on two bogies, a cab at each end. */
function drawUnit(k: Kit, f: Frame, m: LocoModel): void {
  const body = hexNum(m.colors.body);
  const accent = hexNum(m.colors.accent);
  const trim = hexNum(m.colors.trim);
  const electric = powerOf(m) === 'electric';
  const streamliner = m.year < 1950 || (electric && m.topSpeed >= 230);
  k.box(f, -0.29, -0.08, 0.035, 0.58, 0.16, 0.02, PAL.soot);
  k.box(f, -0.28, -0.075, 0.055, 0.56, 0.15, 0.13, body);
  // a stripe along the side and a lighter roof
  k.box(f, -0.28, -0.077, 0.09, 0.56, 0.154, 0.025, accent);
  k.box(f, -0.27, -0.065, 0.185, 0.54, 0.13, 0.01, shade(body, 1.2));
  if (streamliner) k.frustum(f, 0.27, -0.075, 0.055, 0.04, 0.15, 0.13, 0.03, body);
  // cab windows at the front, and side windows or grilles
  if (f.side) {
    k.pane(f, f.side * 0.0765, 0.19, 0.26, 0.13, 0.17, '#2a3a4a');
    k.pane(f, f.side * 0.0765, -0.26, -0.19, 0.13, 0.17, '#2a3a4a');
    for (let i = 0; i < 4; i++) {
      const a = -0.14 + i * 0.075;
      k.pane(f, f.side * 0.0766, a, a + 0.05, 0.13, 0.165, electric || m.work === 'passengers' ? '#43566b' : shade(body, 0.7));
    }
  }
  k.box(f, 0.27, -0.03, 0.12, 0.012, 0.06, 0.04, '#2a3a4a');
  k.box(f, 0.27, -0.02, 0.07, 0.014, 0.04, 0.02, trim);
  if (electric) {
    // pantographs on the roof
    for (const a of [-0.14, 0.12]) {
      k.box(f, a - 0.03, -0.04, 0.195, 0.06, 0.08, 0.012, '#3a3a40');
      k.box(f, a - 0.005, -0.005, 0.205, 0.01, 0.01, 0.06, '#2a2a2e');
      k.box(f, a - 0.04, -0.045, 0.262, 0.08, 0.09, 0.006, '#4a4a50');
    }
  } else {
    // exhaust stacks and radiator fans
    k.box(f, 0.02, -0.02, 0.195, 0.03, 0.04, 0.02, PAL.soot);
    k.box(f, -0.14, -0.04, 0.195, 0.08, 0.08, 0.008, '#3a3a40');
  }
  const axles = m.wheels.startsWith('C') || m.wheels.startsWith('A1A') ? 3 : 2;
  const list: [number, number][] = [];
  for (const c of [-0.17, 0.17]) for (let i = 0; i < axles; i++) list.push([c + (i - (axles - 1) / 2) * 0.06, 0.028]);
  wheels(k, f, list, 0.075, '#3a3a40');
}

function drawLoco(k: Kit, f: Frame, m: LocoModel): void {
  if (powerOf(m) !== 'steam') {
    drawUnit(k, f, m);
    return;
  }
  const look = locoLook(m);
  const body = hexNum(m.colors.body);
  const accent = hexNum(m.colors.accent);
  const trim = hexNum(m.colors.trim);
  const e = look.long;
  const back = -0.27 - e;
  k.box(f, back, -0.08, 0.025, 0.54 + e, 0.16, 0.015, PAL.soot);
  // boiler with a highlight along the top and brass bands
  k.box(f, -0.14 - e, -0.06, 0.04, 0.33 + e, 0.12, 0.1, body);
  k.box(f, -0.14 - e, -0.03, 0.14, 0.33 + e, 0.06, 0.006, shade(body, 1.35));
  if (f.side) for (const a of [-0.08, 0.02, 0.12]) k.pane(f, f.side * 0.061, a - e / 2, a - e / 2 + 0.012, 0.04, 0.14, trim);
  k.box(f, 0.19, -0.065, 0.04, 0.06, 0.13, 0.11, PAL.soot);
  k.box(f, 0.0, -0.025, 0.14, 0.05, 0.05, 0.035, trim);
  if (look.stack === 'tall') {
    k.box(f, 0.205, -0.02, 0.15, 0.04, 0.04, 0.17, PAL.soot);
    k.box(f, 0.195, -0.03, 0.32, 0.06, 0.06, 0.025, PAL.soot);
  } else {
    k.box(f, 0.205, -0.02, 0.15, 0.04, 0.04, 0.08, PAL.soot);
    if (look.stack === 'balloon') k.box(f, 0.19, -0.04, 0.23, 0.07, 0.08, 0.05, PAL.soot);
    else if (look.stack === 'short') k.box(f, 0.195, -0.03, 0.2, 0.05, 0.06, 0.03, PAL.soot);
    else k.frustum(f, 0.19, -0.04, 0.23, 0.07, 0.08, 0.05, -0.012, PAL.soot);
  }
  if (m.year >= 1840) k.box(f, 0.22, -0.022, 0.16, 0.035, 0.045, 0.04, trim);
  if (look.cab) {
    k.box(f, back, -0.08, 0.04, 0.13, 0.16, 0.15, accent);
    if (f.side) k.pane(f, f.side * 0.081, back + 0.03, back + 0.09, 0.11, 0.16, '#f2dfa0');
    k.box(f, back - 0.01, -0.095, 0.19, 0.15, 0.19, 0.012, PAL.soot);
  } else {
    // the earliest engines had an open footplate with a hand rail
    k.box(f, back, -0.08, 0.04, 0.1, 0.16, 0.035, accent);
    k.box(f, back, -0.08, 0.075, 0.1, 0.012, 0.05, PAL.soot);
    k.box(f, back, 0.068, 0.075, 0.1, 0.012, 0.05, PAL.soot);
  }
  if (look.leading && m.year < 1900) k.frustum(f, 0.25, -0.07, 0.005, 0.05, 0.14, 0.035, 0.018, '#b5322b');
  if (m.streamlined) {
    // a smooth casing over boiler and stack, with a rounded nose
    k.box(f, -0.15 - e, -0.075, 0.035, 0.36 + e, 0.15, 0.135, body);
    k.box(f, -0.15 - e, -0.077, 0.08, 0.36 + e, 0.154, 0.02, accent);
    k.frustum(f, 0.21, -0.075, 0.035, 0.05, 0.15, 0.135, 0.035, body);
  }
  const list: [number, number][] = [];
  const dr = look.drivers >= 3 ? 0.045 : 0.06;
  for (let i = 0; i < look.drivers; i++) list.push([back + 0.08 + i * (dr * 2 + 0.01), dr]);
  for (let i = 0; i < look.leading / 2; i++) list.push([0.2 - i * 0.07, 0.028]);
  wheels(k, f, list, 0.08, accent);
}

function drawTender(k: Kit, f: Frame, m: LocoModel): void {
  k.box(f, -0.25, -0.075, 0.03, 0.5, 0.15, 0.1, shade(hexNum(m.colors.body), 0.92));
  k.box(f, -0.22, -0.055, 0.13, 0.42, 0.11, 0.015, '#1c1c1c');
  wheels(k, f, [[-0.15, 0.03], [-0.05, 0.03], [0.07, 0.03], [0.17, 0.03]], 0.075, hexNum(m.colors.accent));
}

function drawCar(k: Kit, f: Frame, kind: string): void {
  if (kind === 'mail') {
    k.box(f, -0.26, -0.075, 0.03, 0.52, 0.15, 0.13, PAL.mail);
    if (f.side) {
      k.pane(f, f.side * 0.076, -0.06, 0.06, 0.05, 0.15, shade(PAL.mail, 0.75));
      k.pane(f, f.side * 0.077, -0.2, -0.1, 0.11, 0.13, PAL.cream);
    }
    k.box(f, -0.27, -0.085, 0.16, 0.54, 0.17, 0.014, '#4a4a50');
  } else {
    k.box(f, -0.26, -0.075, 0.03, 0.52, 0.15, 0.13, PAL.coach);
    if (f.side) {
      k.pane(f, f.side * 0.076, -0.26, 0.26, 0.09, 0.145, PAL.cream);
      for (let i = 0; i < 6; i++) {
        const m = -0.22 + i * 0.088;
        k.pane(f, f.side * 0.077, m - 0.02, m + 0.02, 0.097, 0.14, '#43566b');
      }
    }
    k.box(f, -0.27, -0.085, 0.16, 0.54, 0.17, 0.014, '#4a4a50');
    k.box(f, -0.2, -0.03, 0.174, 0.4, 0.06, 0.018, '#3a3a40');
  }
  wheels(k, f, [[-0.2, 0.03], [-0.12, 0.03], [0.12, 0.03], [0.2, 0.03]], 0.075, '#4a4a50');
}

/** One vehicle at the origin, facing direction dir (0 = N … 7 = NW). */
export function vehicleShapes(kind: string, locoId: string, dir: number, loaded = false): Shape[] {
  const k = new Kit();
  k.key(-100);
  k.ellipse(0, 0, 0, 13, 6, '#14200a', 0.18);
  k.auto = true;
  const f = new Frame(0, 0, DX[dir], DY[dir]);
  const m = locoById(locoId);
  if (kind === 'loco') drawLoco(k, f, m);
  else if (kind === 'tender') drawTender(k, f, m);
  else if (kind === 'passengers' || kind === 'mail') drawCar(k, f, kind);
  else drawFreightCar(k, f, kind as CargoId, loaded);
  return k.shapes();
}

/** Puffs of steam drifting back from a moving locomotive's stack (shapes at the origin). */
export function steamShapes(dir: number, phase: number, color = '#ffffff', size = 1): Shape[] {
  const k = new Kit();
  const bx = -DX[dir] / Math.hypot(DX[dir], DY[dir]);
  const by = -DY[dir] / Math.hypot(DX[dir], DY[dir]);
  for (let i = 0; i < 4; i++) {
    const t = (i + phase) / 4;
    k.key(i);
    k.ellipse(bx * (t * 0.5 - 0.2), by * (t * 0.5 - 0.2), 0.36 + t * 0.3, (2.5 + t * 5) * size, (2.5 + t * 5) * size, color, 0.8 * (1 - t));
  }
  return k.shapes();
}
