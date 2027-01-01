// Smooth curves for track and trains. The rules move trains along straight lines from square to
// square; here each square's piece is bent into a curve, and the track is drawn and the trains
// placed with the same curve, so wheels stay on rails. Drawing only: nothing here changes a rule.

import { DX, DY, Kind, opposite, turnSize, type Tile, type World } from '../world';
import { axisNormal, branchTrackIn, carriesOn, centreOffset, edgeOffset, halfTracks, lineShift, nextTracks, primaryMask, type LaneRun } from '../lanes';

export type P2 = [number, number];

/** A cubic from a to b, leaving along (ux, uy) and arriving along (vx, vy). */
export function cubic(a: P2, u: P2, b: P2, v: P2, s: number): P2 {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.39;
  const p1: P2 = [a[0] + u[0] * l, a[1] + u[1] * l];
  const p2: P2 = [b[0] - v[0] * l, b[1] - v[1] * l];
  const t = 1 - s;
  const c0 = t * t * t;
  const c1 = 3 * t * t * s;
  const c2 = 3 * t * s * s;
  const c3 = s * s * s;
  return [c0 * a[0] + c1 * p1[0] + c2 * p2[0] + c3 * b[0], c0 * a[1] + c1 * p1[1] + c2 * p2[1] + c3 * b[1]];
}

export function unit(d: number): P2 {
  const l = Math.hypot(DX[d], DY[d]);
  return [DX[d] / l, DY[d] / l];
}
const ease = (t: number): number => t * t * (3 - 2 * t);

/*
 * Station throats. The rules bring a station's platform tracks together at its square's edge;
 * drawn that way they would bend beside the platforms. Where the next square is plain straight
 * line, the tracks stay straight through the station and come together over that square instead.
 */
const LEAD = 0.075; // how far inside the station the tracks begin to turn
/** The direction from a square to the station whose throat it carries, or -1. */
export function throatOf(world: World, x: number, y: number): number {
  if (!world.inBounds(x, y)) return -1;
  const i = world.idx(x, y);
  const mask = world.track[i];
  if (!mask || world.stationId[i] || world.crossover[i] || world.kind[i] !== Kind.Plain) return -1;
  // A stub beside the station, plain straight line, or a gentle curve: nothing with a junction on it.
  const arms = [0, 1, 2, 3, 4, 5, 6, 7].filter((d) => mask & (1 << d));
  if (arms.length > 2 || (arms.length === 2 && turnSize(opposite(arms[0]), arms[1]) > 2)) return -1;
  let found = -1;
  for (const e of arms) {
    const [sx, sy] = [x + DX[e], y + DY[e]];
    if (!world.inBounds(sx, sy)) continue;
    if (!world.stationId[world.idx(sx, sy)]) continue;
    if (found >= 0) return -1; // a station on both sides: no room
    if (halfTracks(world, sx, sy, opposite(e)) > 1) found = e;
  }
  return found;
}
/** Track k's offset on a throat, at `s` squares out from the station's edge. */
function throatAt(world: World, x: number, y: number, d: number, own: number, far: number, s: number): number {
  const c = centreOffset(world, x + DX[d], y + DY[d], opposite(d), far);
  // On a stub, where the line ends beside the station, each platform track simply runs straight on to its own buffer stop.
  const mask = world.track[world.idx(x, y)];
  if ((mask & (mask - 1)) === 0) return c;
  return c + (own - c) * ease(Math.max(0, Math.min(1, (LEAD + s) / (1 + LEAD))));
}

/** Where track k of the half towards d meets the square's edge. */
export function edgePoint(world: World, x: number, y: number, d: number, k: number): P2 {
  const [nx, ny] = axisNormal(d);
  let e = edgeOffset(world, x, y, d, k);
  if (world.stationId[world.idx(x, y)] && throatOf(world, x + DX[d], y + DY[d]) === opposite(d)) {
    const c = centreOffset(world, x, y, d, k);
    e = c + (e - c) * ease(LEAD / (1 + LEAD));
  }
  return [x + 0.5 + DX[d] / 2 + nx * e, y + 0.5 + DY[d] / 2 + ny * e];
}
export function centrePoint(world: World, x: number, y: number, d: number, k: number): P2 {
  const [nx, ny] = axisNormal(d);
  const c = centreOffset(world, x, y, d, k);
  return [x + 0.5 + nx * c, y + 0.5 + ny * c];
}

/**
 * Half a square, from its centre to its edge towards d, on track k: t from 0 to 1. On a station's
 * throat, `far` is the number of the platform track it leads to.
 */
function halfAt(world: World, x: number, y: number, d: number, k: number, t: number, far = -1): P2 {
  const [nx, ny] = axisNormal(d);
  const c = centreOffset(world, x, y, d, k);
  const e = edgeOffset(world, x, y, d, k);
  // A line drifting back to the middle after a station does it evenly, not in a step on every square.
  const [qx, qy] = [x + DX[d], y + DY[d]];
  const even = lineShift(world, x, y) !== 0 && world.inBounds(qx, qy) && halfTracks(world, qx, qy, opposite(d)) === halfTracks(world, x, y, d);
  let o = c + (e - c) * (even ? t : ease(t));
  if (world.stationId[world.idx(x, y)]) {
    if (throatOf(world, x + DX[d], y + DY[d]) === opposite(d)) o = c + (e - c) * ease(Math.max(0, (t / 2 - 0.5 + LEAD) / (1 + LEAD)));
  } else if (far >= 0) {
    const to = throatOf(world, x, y);
    if (to >= 0) o = throatAt(world, x, y, to, o, far, to === d ? (1 - t) / 2 : (1 + t) / 2);
  }
  return [x + 0.5 + (DX[d] / 2) * t + nx * o, y + 0.5 + (DY[d] / 2) * t + ny * o];
}

/** One run of track through a square: a line of points. `end` marks a buffer stop at the first point. */
export interface Run {
  pts: P2[];
  /** Both ends lie on the square's edges. */
  through: boolean;
  main: boolean;
  /** Along the line of the square's own tracks, not a bend or a branch. */
  straight: boolean;
}

/** Every piece of track on a square, as smooth lines. */
export function tileRuns(world: World, x: number, y: number): Run[] {
  const i = world.idx(x, y);
  const mask = world.track[i];
  const out: Run[] = [];
  if (!mask) return out;
  const prim = primaryMask(world, x, y);
  const ds = [0, 1, 2, 3, 4, 5, 6, 7].filter((d) => mask & (1 << d));
  const isPrim = (d: number): boolean => (prim & (1 << d)) !== 0;
  const joined = new Set<string>();
  const throat = throatOf(world, x, y);
  const straight = (d: number, k: number): void => {
    // A stub beside a station fans out to every platform track it leads to.
    const fan = throat === d ? nextTracks(world, x, y, throat, k) : [-1];
    for (const far of fan) {
      const n = far < 0 ? 6 : 10;
      const pts: P2[] = [];
      for (let s = 0; s <= n; s++) pts.push(halfAt(world, x, y, d, k, s / n, far));
      out.push({ pts, through: false, main: isPrim(d), straight: true });
    }
  };
  const through = (a: number, ka: number, b: number, kb: number): void => {
    joined.add(`${a}:${ka}`);
    joined.add(`${b}:${kb}`);
    const main = isPrim(a) && isPrim(b);
    if (b === opposite(a)) {
      // On a throat, one line for every platform track that this one leads to.
      const fan = throat < 0 ? [-1] : nextTracks(world, x, y, throat, throat === a ? ka : kb);
      for (const far of fan) {
        const n = throat < 0 ? 6 : 10;
        const pts: P2[] = [];
        for (let s = n; s >= 0; s--) pts.push(halfAt(world, x, y, a, ka, s / n, far));
        for (let s = 1; s <= n; s++) pts.push(halfAt(world, x, y, b, kb, s / n, far));
        out.push({ pts, through: true, main, straight: true });
      }
      return;
    }
    // A curve beside a station fans out, round the bend, to each platform track it leads to.
    const onThroat = throat === a || throat === b;
    const fan = onThroat ? nextTracks(world, x, y, throat, throat === a ? ka : kb) : [-1];
    for (const far of fan) {
      const st = (d: number): P2 => edgePoint(world, x + DX[d], y + DY[d], opposite(d), far);
      const p = onThroat && throat === a ? st(a) : edgePoint(world, x, y, a, ka);
      const q = onThroat && throat === b ? st(b) : edgePoint(world, x, y, b, kb);
      const pts: P2[] = [];
      const n = turnSize(opposite(a), b) >= 2 ? 14 : 9;
      for (let s = 0; s <= n; s++) pts.push(cubic(p, unit(opposite(a)), q, unit(b), s / n));
      out.push({ pts, through: true, main, straight: false });
    }
  };
  for (let m = 0; m < ds.length; m++)
    for (let n = m + 1; n < ds.length; n++) {
      const [a, b] = [ds[m], ds[n]];
      if (turnSize(opposite(a), b) > 2) continue;
      if (isPrim(a) && isPrim(b)) for (let k = 0; k < Math.min(halfTracks(world, x, y, a), halfTracks(world, x, y, b)); k++) through(a, k, b, k);
      else if (isPrim(a)) through(a, branchTrackIn(world, x, y, b, a), b, 0);
      else if (isPrim(b)) through(a, 0, b, branchTrackIn(world, x, y, a, b));
      else through(a, 0, b, 0);
    }
  // Halves that lead nowhere further: the ends of lines.
  for (const d of ds) for (let k = 0; k < halfTracks(world, x, y, d); k++) if (!joined.has(`${d}:${k}`)) straight(d, k);
  // Beside a station: the platform tracks the line doesn't carry on from run out to buffer stops.
  if (throat >= 0) {
    const [sx, sy] = [x + DX[throat], y + DY[throat]];
    const back = opposite(throat);
    const u = unit(back);
    const len = ds.length === 1 ? 0.5 : 0.25;
    for (let far = 0; far < halfTracks(world, sx, sy, back); far++) {
      if (carriesOn(world, sx, sy, back, far)) continue;
      const p = edgePoint(world, sx, sy, back, far);
      const pts: P2[] = [];
      for (let s = 4; s >= 0; s--) pts.push([p[0] + (u[0] * len * s) / 4, p[1] + (u[1] * len * s) / 4]);
      out.push({ pts, through: false, main: true, straight: true });
    }
  }
  return out;
}

/** Where along its path a train's axle is: the point on the smooth curve, d squares from the start. */
export function pathPoint(world: World, tiles: Tile[], dirs: number[], cum: number[], run: LaneRun | null, d: number): P2 {
  const m = dirs.length;
  if (!m) return [tiles[0].x + 0.5, tiles[0].y + 0.5];
  // Past either end the line runs straight on.
  if (d < 0 || d > cum[m]) {
    const [i, dd, sgn, over] = d < 0 ? [0, dirs[0], -1, -d] : [m, dirs[m - 1], 1, d - cum[m]];
    const u = unit(dd);
    const p = i === 0 ? centrePoint(world, tiles[0].x, tiles[0].y, dd, run ? run.outT[0] : 0) : centrePoint(world, tiles[m].x, tiles[m].y, opposite(dd), run ? run.inT[m] : 0);
    return [p[0] + u[0] * sgn * over, p[1] + u[1] * sgn * over];
  }
  let i = 0;
  while (i < m - 1 && cum[i + 1] <= d) i++;
  const f = (d - cum[i]) / (cum[i + 1] - cum[i]);
  // The square it is on: the one behind for the first half of a step, the one ahead for the second.
  const k = f < 0.5 ? i : i + 1;
  const { x, y } = tiles[k];
  const inD = k > 0 ? opposite(dirs[k - 1]) : -1;
  const outD = k < m ? dirs[k] : -1;
  const kin = run ? run.inT[k] : 0;
  const kout = run ? run.outT[k] : 0;
  if (inD >= 0 && outD >= 0) {
    let a = edgePoint(world, x, y, inD, kin);
    let b = edgePoint(world, x, y, outD, kout);
    // On a curve beside a station, the train comes off (or runs onto) its own platform track.
    if (run && outD !== opposite(inD) && !world.stationId[world.idx(x, y)]) {
      const to = throatOf(world, x, y);
      if (to === inD) a = edgePoint(world, tiles[k - 1].x, tiles[k - 1].y, opposite(inD), run.outT[k - 1]);
      else if (to === outD) b = edgePoint(world, tiles[k + 1].x, tiles[k + 1].y, opposite(outD), run.inT[k + 1]);
    }
    const len = (cum[k] - cum[k - 1]) / 2;
    const s = (d - (cum[k] - len)) / (len + (cum[k + 1] - cum[k]) / 2);
    if (outD !== opposite(inD)) return cubic(a, unit(dirs[k - 1]), b, unit(outD), s);
    if (world.crossover[world.idx(x, y)] && kin !== kout) return cubic(a, unit(outD), b, unit(outD), s);
  }
  // On a station's throat: which platform track it is coming from or going to.
  let far = -1;
  if (run && !world.stationId[world.idx(x, y)]) {
    if (k > 0 && world.stationId[world.idx(tiles[k - 1].x, tiles[k - 1].y)]) far = run.outT[k - 1];
    else if (k < m && world.stationId[world.idx(tiles[k + 1].x, tiles[k + 1].y)]) far = run.inT[k + 1];
  }
  if (f < 0.5) return halfAt(world, x, y, outD, kout, f * 2, far);
  return halfAt(world, x, y, inD, kin, (1 - f) * 2, far);
}
