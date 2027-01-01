// Parallel tracks on a square (DESIGN.md §2 and §5): where each one lies, how they fan in
// and out where the count changes, and which track a train can take next.
//
// A square holds 1–3 tracks on a line, or up to five platform tracks at a station. All of
// them run along the square's own track directions, side by side. Each half of a square
// (centre to one edge) is drawn and run on separately: the tracks of a half sit at offsets
// across its axis, and at the edge they meet the tracks of the next square. Where the two
// counts differ the outer tracks merge, so a station's platform tracks fan into the line.

import { DX, DY, Kind, type Station, type StationKind, type Tile, World, opposite } from './world';

/** Most parallel tracks on a line. [RR] */
export const MAX_LINE_TRACKS = 3;
/** Most platform tracks each station level can hold: one platform for every two tracks. [Owner, 2026-12-23] */
export const MAX_PLATFORMS: Record<StationKind, number> = { annex: 2, depot: 2, station: 4, terminal: 6 };
/** Gap between parallel tracks, in squares: close, like real double track. */
export const LINE_GAP = 0.3;
/** Gap between the two tracks of a pair at a station, with an island platform between them. */
export const PLATFORM_GAP = 0.4;
/** Gap between one pair of platform tracks and the next (no platform there). */
export const PAIR_GAP = 0.22;

/** Where platform track k of n lies across a station, centred: tracks in pairs round island platforms. */
export function platformOffset(k: number, n: number): number {
  const at = (j: number): number => (j >> 1) * (PLATFORM_GAP + PAIR_GAP) + (j & 1) * PLATFORM_GAP;
  return at(k) - at(n - 1) / 2;
}

/** The track direction a station lines up with: the first pair of opposite bits, else any bit. */
export function stationAxis(mask: number): number {
  for (let d = 0; d < 4; d++) if (mask & (1 << d) && mask & (1 << (d + 4))) return d;
  for (let d = 0; d < 8; d++) if (mask & (1 << d)) return d;
  return 2;
}

const bits = (m: number): number => {
  let n = 0;
  for (let d = 0; d < 8; d++) if (m & (1 << d)) n++;
  return n;
};

/** Unit normal of the axis of direction d, the same for d and its opposite. */
export function axisNormal(d: number): [number, number] {
  const a = d & 3;
  const l = Math.hypot(DX[a], DY[a]);
  let nx = -DY[a] / l;
  let ny = DX[a] / l;
  if (nx + 0.3 * ny < 0) {
    nx = -nx;
    ny = -ny;
  }
  return [nx, ny];
}

/** Directions of a tile whose halves carry all its tracks; any other half (a branch) has one track. */
export function primaryMask(world: World, x: number, y: number): number {
  const i = world.idx(x, y);
  if (world.tracksAt(x, y) <= 1) return world.track[i];
  // Halves marked single (track laid on from the end of a double line) are branches.
  const rest = world.track[i] & ~world.single[i];
  const mask = rest || world.track[i];
  if (bits(mask) <= 2) return mask;
  const d = stationAxis(mask);
  return d < 4 && mask & (1 << (d + 4)) ? (1 << d) | (1 << (d + 4)) : 1 << d;
}

/** Tracks in the half of (x, y) towards d. */
export function halfTracks(world: World, x: number, y: number, d: number): number {
  return primaryMask(world, x, y) & (1 << d) ? world.tracksAt(x, y) : 1;
}

/**
 * +1 or -1: which way track 0 of the half towards d lies along axisNormal(d). The second half
 * of a two-way tile is turned so each track stays on the same side of a train running through.
 */
export function halfSign(world: World, x: number, y: number, d: number): number {
  const prim = primaryMask(world, x, y);
  if (!(prim & (1 << d))) return 1;
  let p0 = -1;
  for (let e = 0; e < 8; e++) if (prim & (1 << e)) {
    p0 = e;
    break;
  }
  if (d === p0) return 1;
  // Travel in from p0's edge to the centre, then out towards d; "left" of each.
  const [n1x, n1y] = axisNormal(p0);
  const [n2x, n2y] = axisNormal(d);
  const l1 = n1x * -DY[p0] - n1y * -DX[p0];
  const l2 = n2x * DY[d] - n2y * DX[d];
  return Math.sign(l1) * Math.sign(l2) || 1;
}

export const gapAt = (world: World, x: number, y: number): number => (world.stationId[world.idx(x, y)] ? PLATFORM_GAP : LINE_GAP);
const off = (k: number, n: number, g: number): number => (k - (n - 1) / 2) * g;
/** Offset of track k of n at the centre of (x, y): paired platform tracks at a station, evenly spaced on a line. */
const layoutOff = (world: World, x: number, y: number, k: number, n: number): number =>
  world.stationId[world.idx(x, y)] ? platformOffset(k, n) : off(k, n, LINE_GAP);
const worldIndex = (k: number, n: number, sign: number): number => (sign > 0 ? k : n - 1 - k);
const edgeIndex = (w: number, n: number, e: number): number => Math.max(0, Math.min(e - 1, Math.round(w - (n - e) / 2)));

/** Offset of track k of the half towards d at the tile centre, along axisNormal(d). */
export function centreOffset(world: World, x: number, y: number, d: number, k: number): number {
  const n = halfTracks(world, x, y, d);
  if (!(primaryMask(world, x, y) & (1 << d)) && world.tracksAt(x, y) > 1) {
    // A branch leaves from the track on its own side of the line, not from between the tracks.
    const j = branchTrack(world, x, y, d);
    const [px, py] = trackCentre(world, x, y, j.half, j.k);
    const [nx, ny] = axisNormal(d);
    return px * nx + py * ny;
  }
  const sign = halfSign(world, x, y, d);
  return sign * layoutOff(world, x, y, Math.min(k, n - 1), n) + centreShift(world, x, y, worldIndex(Math.min(k, n - 1), n, sign), n);
}

/** Centre point of track k of the half towards d, relative to the tile centre. */
export function trackCentre(world: World, x: number, y: number, d: number, k: number): [number, number] {
  const n = halfTracks(world, x, y, d);
  const sign = halfSign(world, x, y, d);
  const o = sign * layoutOff(world, x, y, Math.min(k, n - 1), n) + centreShift(world, x, y, worldIndex(Math.min(k, n - 1), n, sign), n);
  const [nx, ny] = axisNormal(d);
  return [nx * o, ny * o];
}

/**
 * The one track of the line that a branch towards d joins: the outermost track on the branch's
 * side. `half` is a primary half of the tile and `k` that track's number in it.
 */
export function branchTrack(world: World, x: number, y: number, d: number): { half: number; k: number } {
  const prim = primaryMask(world, x, y);
  let half = -1;
  for (let e = 0; e < 8; e++) if (prim & (1 << e)) {
    half = e;
    break;
  }
  return { half, k: branchTrackIn(world, x, y, d, half) };
}

/** The number, in the half towards `half`, of the track a branch towards d joins. */
export function branchTrackIn(world: World, x: number, y: number, d: number, half: number): number {
  const n = halfTracks(world, x, y, half);
  const i = world.idx(x, y);
  // The player picked the track to carry on from the end of the line.
  if (world.single[i] & (1 << d) && world.join[i]) return Math.min(n - 1, world.join[i] - 1);
  const ux = DX[d] / Math.hypot(DX[d], DY[d]);
  const uy = DY[d] / Math.hypot(DX[d], DY[d]);
  let best = 0;
  let bestV = -Infinity;
  for (let k = 0; k < n; k++) {
    const [px, py] = trackCentre(world, x, y, half, k);
    // Straight ahead every track is level with the branch: take the one nearer the viewer.
    const v = px * ux + py * uy + (px + py) * 1e-6;
    if (v > bestV + 1e-12) {
      best = k;
      bestV = v;
    }
  }
  return best;
}

/** The track of a double or triple line nearest a point on the tile (fx, fy from 0 to 1), or null on single track or at a station. */
export function nearestTrack(world: World, x: number, y: number, fx: number, fy: number): { half: number; k: number } | null {
  if (!world.inBounds(x, y) || world.tracksAt(x, y) < 2 || world.stationId[world.idx(x, y)]) return null;
  const prim = primaryMask(world, x, y);
  let best: { half: number; k: number } | null = null;
  let bestD = Infinity;
  for (let d = 0; d < 8; d++) {
    if (!(prim & (1 << d))) continue;
    const [nx, ny] = axisNormal(d);
    const at = (fx - 0.5) * nx + (fy - 0.5) * ny;
    for (let k = 0; k < halfTracks(world, x, y, d); k++) {
      const [px, py] = trackCentre(world, x, y, d, k);
      const dist = Math.abs(px * nx + py * ny - at);
      if (dist < bestD - 1e-9) {
        bestD = dist;
        best = { half: d, k };
      }
    }
    break; // both halves of a line number their tracks alike
  }
  return best;
}

/** True where a double or triple line simply ends: new track from here carries on whichever track is picked. */
export function isLineEnd(world: World, x: number, y: number): boolean {
  const i = world.idx(x, y);
  return world.tracksAt(x, y) > 1 && !world.stationId[i] && bits(world.track[i]) === 1;
}

/** One track of a line as points in tile units, through a tile and `reach` tiles along it each way: for lighting it up. */
export function trackLine(world: World, x: number, y: number, half: number, k: number, reach = 3): [number, number][][] {
  const out: [number, number][][] = [];
  const prim = primaryMask(world, x, y);
  for (let d = 0; d < 8; d++) {
    if (!(prim & (1 << d)) || (d !== half && d !== opposite(half) && bits(prim) > 2)) continue;
    let [cx, cy, cd, ck] = [x, y, d, k];
    const pts: [number, number][] = [];
    for (let step = 0; step <= reach; step++) {
      const [nx, ny] = axisNormal(cd);
      const c = centreOffset(world, cx, cy, cd, ck);
      const e = edgeOffset(world, cx, cy, cd, ck);
      pts.push([cx + 0.5 + nx * c, cy + 0.5 + ny * c], [cx + 0.5 + DX[cd] / 2 + nx * e, cy + 0.5 + DY[cd] / 2 + ny * e]);
      const [tx, ty] = [cx + DX[cd], cy + DY[cd]];
      if (!world.inBounds(tx, ty) || !world.track[world.idx(tx, ty)] || world.stationId[world.idx(tx, ty)]) break;
      const nk = nextTracks(world, cx, cy, cd, ck)[0];
      const on = primaryMask(world, tx, ty) & ~(1 << opposite(cd));
      if (nk === undefined || bits(on) !== 1) break;
      [cx, cy, ck] = [tx, ty, nk];
      cd = [0, 1, 2, 3, 4, 5, 6, 7].find((q) => on & (1 << q))!;
    }
    out.push(pts);
  }
  return out;
}

interface EdgeSide {
  n: number;
  sign: number;
  gap: number;
}
function side(world: World, x: number, y: number, d: number): EdgeSide {
  return { n: halfTracks(world, x, y, d), sign: halfSign(world, x, y, d), gap: gapAt(world, x, y) };
}

/** The first platform track (counted across the station) that a line of `e` tracks leaving towards d carries on from. */
export function exitBase(world: World, x: number, y: number, d: number, e: number): number {
  const n = world.tracksAt(x, y);
  const st = world.stations.find((s) => s.x === x && s.y === y);
  const picked = st?.exit?.[d];
  const base = picked === undefined || picked === null ? Math.floor((n - e) / 2) : picked;
  return Math.max(0, Math.min(n - e, base));
}

/**
 * Which track of the edge (0 to e-1) a half's track w runs on to, or -1 if it ends there. A
 * station's platform tracks don't come together: the line carries on from as many of them as it
 * has tracks, and the rest end at buffer stops. Elsewhere the outer tracks merge.
 */
function edgeSlot(world: World, x: number, y: number, d: number, s: EdgeSide, w: number, e: number): number {
  const nx = x + DX[d];
  const ny = y + DY[d];
  if (s.n > e && world.stationId[world.idx(x, y)] && !world.stationId[world.idx(nx, ny)] && primaryMask(world, x, y) & (1 << d)) {
    const j = w - exitBase(world, x, y, d, e);
    return j >= 0 && j < e ? j : -1;
  }
  return edgeIndex(w, s.n, e);
}

/** True if track k of the half towards d carries on into the next tile (false: it ends at a buffer stop, or there is no track beyond). */
export function carriesOn(world: World, x: number, y: number, d: number, k: number): boolean {
  const nx = x + DX[d];
  const ny = y + DY[d];
  if (!world.inBounds(nx, ny) || !world.track[world.idx(nx, ny)]) return false;
  const a = side(world, x, y, d);
  const b = side(world, nx, ny, opposite(d));
  return edgeSlot(world, x, y, d, a, worldIndex(k, a.n, a.sign), Math.min(a.n, b.n)) >= 0;
}

/*
 * Track leaving a station runs straight on from its platform track: for SHIFT_HOLD squares it
 * keeps that track's place across the line, then over SHIFT_FADE squares it drifts back to the
 * middle of its squares. Only plain straight line along the station's own direction is moved;
 * a bend, junction, bridge or crossover on the way takes the line back to the middle at once.
 * [Owner, 2027-01-01]
 */
export const SHIFT_HOLD = 2;
export const SHIFT_FADE = 6;

/** Plain straight line along d with e tracks: the only kind of square that is moved across. */
function straightOn(world: World, x: number, y: number, d: number, e: number): boolean {
  const i = world.idx(x, y);
  return (
    !world.stationId[i] && world.kind[i] === Kind.Plain && !world.crossover[i] && !world.single[i] && world.tracksAt(x, y) === e && world.track[i] === ((1 << d) | (1 << opposite(d)))
  );
}
const plainEnd = (world: World, x: number, y: number): boolean => {
  const i = world.idx(x, y);
  return world.stationId[i] !== 0 || (world.kind[i] === Kind.Plain && !world.crossover[i]);
};

/** The station straight ahead from (x, y) going d, over plain straight line only: how many squares off, and where track `slot` of the line lies across it. */
function stationAhead(world: World, x: number, y: number, d: number, slot: number, e: number): { dist: number; at: number } | null {
  for (let i = 0; i <= SHIFT_HOLD + SHIFT_FADE; i++) {
    const [tx, ty] = [x + DX[d] * i, y + DY[d] * i];
    if (!world.inBounds(tx, ty)) return null;
    if (world.stationId[world.idx(tx, ty)]) {
      const n = world.tracksAt(tx, ty);
      const back = opposite(d);
      if (n < e || !(primaryMask(world, tx, ty) & (1 << back)) || !(world.track[world.idx(tx, ty)] & (1 << back))) return null;
      return { dist: i, at: platformOffset(exitBase(world, tx, ty, back, e) + slot, n) };
    }
    if (!straightOn(world, tx, ty, d, e)) return null;
  }
  return null;
}

/** How far across track `slot` (of e) is moved where (x, y) meets the next square towards d. */
function edgeShift(world: World, x: number, y: number, d: number, slot: number, e: number): number {
  const [qx, qy] = [x + DX[d], y + DY[d]];
  if (!world.inBounds(qx, qy)) return 0;
  if (world.stationId[world.idx(x, y)] && world.stationId[world.idx(qx, qy)]) return 0;
  const f = plainEnd(world, x, y) ? stationAhead(world, qx, qy, d, slot, e) : null;
  const g = plainEnd(world, qx, qy) ? stationAhead(world, x, y, opposite(d), slot, e) : null;
  const near = !f ? g : !g ? f : f.dist < g.dist ? f : g.dist < f.dist ? g : d < opposite(d) ? f : g;
  if (!near) return 0;
  const t = Math.max(0, Math.min(1, (near.dist - SHIFT_HOLD) / SHIFT_FADE));
  return (near.at - off(slot, e, LINE_GAP)) * (1 - t * t * (3 - 2 * t));
}

/** How far across track w (of n, counted across the line) is moved at the centre of a line square: the mean of its ends. */
export function centreShift(world: World, x: number, y: number, w: number, n: number): number {
  const i = world.idx(x, y);
  const mask = world.track[i];
  if (!mask || world.stationId[i] || world.single[i] || world.kind[i] !== Kind.Plain || world.crossover[i]) return 0;
  let a = -1;
  let b = -1;
  for (let d = 0; d < 8; d++) if (mask & (1 << d)) {
    if (a < 0) a = d;
    else if (b < 0) b = d;
    else return 0;
  }
  if (b >= 0 && b !== opposite(a)) return 0;
  let sum = 0;
  let arms = 0;
  for (const d of b < 0 ? [a] : [a, b]) {
    const [qx, qy] = [x + DX[d], y + DY[d]];
    if (!world.inBounds(qx, qy) || !world.track[world.idx(qx, qy)]) continue;
    const e = Math.min(n, halfTracks(world, qx, qy, opposite(d)));
    sum += edgeShift(world, x, y, d, edgeIndex(w, n, e), e);
    arms++;
  }
  return arms ? sum / arms : 0;
}

/** The furthest any track on a square is moved across, in squares: trees and houses keep that much further off. */
export function lineShift(world: World, x: number, y: number): number {
  const n = world.tracksAt(x, y);
  return Math.max(Math.abs(centreShift(world, x, y, 0, n)), Math.abs(centreShift(world, x, y, n - 1, n)));
}

/** Offset of track k of the half towards d where it meets the next tile, along axisNormal(d). */
export function edgeOffset(world: World, x: number, y: number, d: number, k: number): number {
  const a = side(world, x, y, d);
  const nx = x + DX[d];
  const ny = y + DY[d];
  if (!world.inBounds(nx, ny) || !world.track[world.idx(nx, ny)]) return layoutOff(world, x, y, worldIndex(k, a.n, a.sign), a.n);
  const b = side(world, nx, ny, opposite(d));
  const e = Math.min(a.n, b.n);
  const slot = edgeSlot(world, x, y, d, a, worldIndex(k, a.n, a.sign), e);
  if (slot < 0) return layoutOff(world, x, y, worldIndex(k, a.n, a.sign), a.n);
  return off(slot, e, Math.min(a.gap, b.gap)) + edgeShift(world, x, y, d, slot, e);
}

/** The tracks of the next tile's half (towards this tile) that track k of the half towards d leads on to, nearest first. */
export function nextTracks(world: World, x: number, y: number, d: number, k: number): number[] {
  const a = side(world, x, y, d);
  const nx = x + DX[d];
  const ny = y + DY[d];
  const b = side(world, nx, ny, opposite(d));
  const e = Math.min(a.n, b.n);
  const wa = worldIndex(k, a.n, a.sign);
  const target = edgeSlot(world, x, y, d, a, wa, e);
  if (target < 0) return [];
  const out: number[] = [];
  for (let j = 0; j < b.n; j++) if (edgeSlot(world, nx, ny, opposite(d), b, worldIndex(j, b.n, b.sign), e) === target) out.push(j);
  // Nearest to where the train is (b's half points back, so its world order runs the other way along the axis only if signs differ).
  const pos = a.sign * layoutOff(world, x, y, Math.min(k, a.n - 1), a.n);
  const at = (j: number): number => b.sign * layoutOff(world, nx, ny, j, b.n);
  return out.sort((p, q) => Math.abs(at(p) - pos) - Math.abs(at(q) - pos));
}

/** The platform track of a station (counted across it, as exitBase counts) nearest a point `across` squares from its centre along axisNormal(d). */
export function nearestPlatform(world: World, x: number, y: number, across: number): number {
  const n = world.tracksAt(x, y);
  let best = 0;
  for (let w = 1; w < n; w++) if (Math.abs(platformOffset(w, n) - across) < Math.abs(platformOffset(best, n) - across)) best = w;
  return best;
}

/** A crossover can go on a straight tile of a line with two or three tracks. */
export function canCrossover(world: World, x: number, y: number): boolean {
  const i = world.idx(x, y);
  if (world.stationId[i] || world.single[i] || world.tracksAt(x, y) < 2) return false;
  const m = world.track[i];
  return bits(m) === 2 && [0, 1, 2, 3].some((d) => m === ((1 << d) | (1 << (d + 4))));
}

/** Where a train can change track on a tile: at a station, at a crossover, or where it leaves by a branch. */
function freeChoice(world: World, x: number, y: number): boolean {
  const i = world.idx(x, y);
  return world.stationId[i] !== 0 || world.crossover[i] !== 0;
}

/** Which tracks a train can use on a tile: the one it arrives on (inT) and the one it leaves on (outT). */
export interface LaneRun {
  inT: number[];
  outT: number[];
}

/**
 * Picks a track for every tile of a path so no tile's track is taken by another train.
 * `startTrack` is the track the train stands on at tiles[0]; `ok(tileIndex, track)` says
 * whether that track of a line tile is free (station tiles are always free); `prefer(track)`
 * ranks platform tracks at the last tile (lower is better); `worst` is the highest rank it may
 * end on. Returns null if there is no way.
 */
export function assignTracks(
  world: World,
  tiles: Tile[],
  dirs: number[],
  startTrack: number,
  ok: (tileIdx: number, track: number) => boolean,
  prefer: (track: number) => number = () => 0,
  worst = Infinity,
): LaneRun | null {
  const m = tiles.length - 1;
  const inT = new Array<number>(m + 1).fill(0);
  const outT = new Array<number>(m + 1).fill(0);
  if (m <= 0) return { inT, outT };
  const dead = new Set<number>();
  /** The worst rank of platform track the search may end on. */
  let limit = Infinity;
  const idx = (k: number): number => world.idx(tiles[k].x, tiles[k].y);
  const isStation = (k: number): boolean => world.stationId[idx(k)] !== 0;
  const free = (k: number, track: number): boolean => k === 0 || isStation(k) || ok(idx(k), track);

  /** Tracks of the exit half of tile k for a train that arrived on track c. */
  const exits = (k: number, c: number, start: boolean): number[] => {
    const { x, y } = tiles[k];
    const d = dirs[k];
    const n = halfTracks(world, x, y, d);
    const prim = primaryMask(world, x, y);
    const entryPrimary = start ? true : (prim & (1 << opposite(dirs[k - 1]))) !== 0;
    const exitPrimary = (prim & (1 << d)) !== 0;
    const all = Array.from({ length: n }, (_, j) => j).sort((p, q) => Math.abs(p - c) - Math.abs(q - c));
    const free = freeChoice(world, x, y) || world.tracksAt(x, y) <= 1;
    if (!exitPrimary) {
      // Onto a branch: only from the track on the branch's side (anywhere at a station or crossover).
      if (free || start || !entryPrimary) return [0];
      return c === branchTrackIn(world, x, y, d, opposite(dirs[k - 1])) ? [0] : [];
    }
    if (freeChoice(world, x, y)) return all;
    // Off a branch: onto the track on the branch's side.
    if (!entryPrimary) return world.tracksAt(x, y) <= 1 ? all : [branchTrackIn(world, x, y, opposite(dirs[k - 1]), d)];
    return [Math.min(c, n - 1)];
  };

  const walk = (k: number, c: number): boolean => {
    // At tile k, arrived on track c (or standing on it when k is 0).
    const key = k * 8 + c;
    if (dead.has(key)) return false;
    for (const o of exits(k, c, k === 0)) {
      if (!free(k, o)) continue;
      const { x, y } = tiles[k];
      let next = nextTracks(world, x, y, dirs[k], o);
      if (k + 1 === m) next = [...next].sort((p, q) => prefer(p) - prefer(q));
      for (const c2 of next) {
        if (k + 1 < m ? !free(k + 1, c2) : prefer(c2) > limit) continue;
        outT[k] = o;
        inT[k + 1] = c2;
        if (k + 1 === m || walk(k + 1, c2)) return true;
      }
    }
    dead.add(key);
    return false;
  };
  // First a way that ends on the best platform track there is (a free one); the track is chosen
  // back at the last station or crossover, so a train takes the other track of a double line to
  // reach the empty platform. Failing that, any way.
  const last = tiles[m];
  const ends = halfTracks(world, last.x, last.y, opposite(dirs[m - 1]));
  let best = Infinity;
  for (let j = 0; j < ends; j++) best = Math.min(best, prefer(j));
  if (best > worst) return null;
  limit = best;
  if (walk(0, startTrack)) return { inT, outT };
  if (worst <= best) return null;
  limit = worst;
  dead.clear();
  return walk(0, startTrack) ? { inT, outT } : null;
}

/**
 * Where a train is, d squares along a path, with its track offsets: a point in tile units
 * and the direction it faces. Between a tile's centre and its edge the train eases from the
 * centre offset of its track to where that track meets the next tile, so it follows the fans.
 */
export function trackPoint(world: World, tiles: Tile[], dirs: number[], cum: number[], run: LaneRun | null, d: number): { x: number; y: number; dir: number } {
  if (!dirs.length) return { x: tiles[0].x + 0.5, y: tiles[0].y + 0.5, dir: 2 };
  let i = 0;
  while (i < dirs.length - 1 && cum[i + 1] <= d) i++;
  const a = tiles[i];
  const b = tiles[i + 1];
  const dir = dirs[i];
  const f = Math.max(0, Math.min(1, (d - cum[i]) / (cum[i + 1] - cum[i])));
  let o = 0;
  if (run) {
    const [nx, ny] = axisNormal(dir);
    const back = opposite(dir);
    const o1 = run.outT[i];
    const i2 = run.inT[i + 1];
    let cA = centreOffset(world, a.x, a.y, dir, o1);
    const e = edgeOffset(world, a.x, a.y, dir, o1);
    let cB = centreOffset(world, b.x, b.y, back, i2);
    // A crossover: run straight across the tile from one track to the other.
    if (i > 0 && world.crossover[world.idx(a.x, a.y)]) cA = (cA + edgeOffset(world, a.x, a.y, back, run.inT[i])) / 2;
    if (i + 1 < dirs.length && world.crossover[world.idx(b.x, b.y)]) cB = (cB + edgeOffset(world, b.x, b.y, dirs[i + 1], run.outT[i + 1])) / 2;
    o = f < 0.5 ? cA + (e - cA) * f * 2 : e + (cB - e) * (f - 0.5) * 2;
    return { x: a.x + 0.5 + (b.x - a.x) * f + nx * o, y: a.y + 0.5 + (b.y - a.y) * f + ny * o, dir };
  }
  return { x: a.x + 0.5 + (b.x - a.x) * f, y: a.y + 0.5 + (b.y - a.y) * f, dir };
}

/** Where a train standing on track k of a tile is drawn: its centre, on the half it came in by. */
export function standPoint(world: World, x: number, y: number, facing: number, k: number): { x: number; y: number } {
  if (!world.track[world.idx(x, y)]) return { x: x + 0.5, y: y + 0.5 };
  let d = opposite(facing);
  if (!world.hasSegment(x, y, d)) d = stationAxis(world.track[world.idx(x, y)]);
  const [nx, ny] = axisNormal(d);
  const o = centreOffset(world, x, y, d, k);
  return { x: x + 0.5 + nx * o, y: y + 0.5 + ny * o };
}

/** How far a station's building and platforms reach either side of its tracks, in squares. */
const FAR_REACH: Record<StationKind, number> = { annex: 0.8, depot: 0.8, station: 1.25, terminal: 1.4 };
const NEAR_REACH: Record<StationKind, number> = { annex: 0.75, depot: 0.3, station: 0.5, terminal: 0.75 };

/**
 * The squares a station's platforms, roof and building stand on, besides its own: no trees or
 * houses are drawn there and no industry may stand there (DESIGN.md §5).
 */
export function stationGround(world: World, st: Station): Tile[] {
  const mask = world.track[world.idx(st.x, st.y)];
  const d = stationAxis(mask);
  const [nx, ny] = axisNormal(d);
  const n = halfTracks(world, st.x, st.y, d);
  const half = -platformOffset(0, n);
  // The building stands on the far side from the viewer (as art.ts draws it): -n if +n faces the viewer.
  const viewer = nx + ny > 1e-6 || (Math.abs(nx + ny) < 1e-6 && nx > 0) ? 1 : -1;
  const lo = viewer > 0 ? -half - FAR_REACH[st.kind] : -half - NEAR_REACH[st.kind];
  const hi = viewer > 0 ? half + NEAR_REACH[st.kind] : half + FAR_REACH[st.kind];
  const ux = DX[d] / Math.hypot(DX[d], DY[d]);
  const uy = DY[d] / Math.hypot(DX[d], DY[d]);
  const out: Tile[] = [];
  for (let y = st.y - 3; y <= st.y + 3; y++) {
    for (let x = st.x - 3; x <= st.x + 3; x++) {
      if (!world.inBounds(x, y) || (x === st.x && y === st.y)) continue;
      const px = x - st.x;
      const py = y - st.y;
      const along = px * ux + py * uy;
      const across = px * nx + py * ny;
      if (Math.abs(along) <= 0.95 && across >= lo - 0.45 && across <= hi + 0.45) out.push({ x, y });
    }
  }
  return out;
}
