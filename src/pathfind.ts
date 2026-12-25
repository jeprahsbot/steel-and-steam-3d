// Route finding over the track network. Trains can't turn more than 90° on a
// tile, and can only reverse at a station: where they start, or on the way at a cost.

import { TERRAIN } from './terrain';
import { DX, DY, Kind, World, isDiagonal, turnSize, type Tile } from './world';

export interface Path {
  tiles: Tile[];
  /** dirs[i] is the direction from tiles[i] to tiles[i + 1]. */
  dirs: number[];
  /** Distance along the path to the centre of tiles[i], in tiles. */
  cum: number[];
  length: number;
}

/** True if going from a to b climbs a height step (tunnels stay level). */
export function climbs(world: World, a: Tile, b: Tile): boolean {
  const ia = world.idx(a.x, a.y);
  const ib = world.idx(b.x, b.y);
  if (world.kind[ia] === Kind.Tunnel || world.kind[ib] === Kind.Tunnel) return false;
  return TERRAIN[world.t(b.x, b.y)].level > TERRAIN[world.t(a.x, a.y)].level;
}

const STATES = 9; // arrival direction 0–7, or 8 for "no heading"
let dist = new Float64Array(0);
let prev = new Int32Array(0);
/** Which search last wrote each state, so nothing needs clearing between searches. */
let stamp = new Int32Array(0);
let search = 0;
/** What turning round at a station on the way counts for, in squares, against going another way. [Ours] */
const REVERSE_COST = 8;

class Heap {
  private c: number[] = [];
  private s: number[] = [];
  get size(): number {
    return this.c.length;
  }
  push(cost: number, state: number): void {
    const c = this.c;
    const s = this.s;
    let i = c.length;
    c.push(cost);
    s.push(state);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (c[p] <= c[i]) break;
      [c[p], c[i]] = [c[i], c[p]];
      [s[p], s[i]] = [s[i], s[p]];
      i = p;
    }
  }
  pop(): [number, number] {
    const c = this.c;
    const s = this.s;
    const top: [number, number] = [c[0], s[0]];
    const lc = c.pop()!;
    const ls = s.pop()!;
    if (c.length) {
      c[0] = lc;
      s[0] = ls;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < c.length && c[l] < c[m]) m = l;
        if (r < c.length && c[r] < c[m]) m = r;
        if (m === i) break;
        [c[m], c[i]] = [c[i], c[m]];
        [s[m], s[i]] = [s[i], s[m]];
        i = m;
      }
    }
    return top;
  }
}

/**
 * Cheapest route from `from` to `to`. `heading` is the direction the train is
 * already moving in, or null if it may leave in any direction. `blocked` marks
 * tiles it may not enter.
 */
export function findPath(
  world: World,
  from: Tile,
  heading: number | null,
  to: Tile,
  blocked?: (tileIdx: number) => boolean,
  /** Ignore the limit on turns: only for telling a gap from a junction that faces the wrong way. */
  anyTurn = false,
): Path | null {
  if (from.x === to.x && from.y === to.y) return { tiles: [from], dirs: [], cum: [0], length: 0 };
  const n = world.w * world.h * STATES;
  if (dist.length !== n) {
    dist = new Float64Array(n);
    prev = new Int32Array(n);
    stamp = new Int32Array(n);
  }
  search++;
  const goal = world.idx(to.x, to.y);
  const start = world.idx(from.x, from.y) * STATES + (heading ?? 8);
  dist[start] = 0;
  stamp[start] = search;
  prev[start] = -1;
  const heap = new Heap();
  heap.push(0, start);
  let found = -1;

  while (heap.size) {
    const [cost, state] = heap.pop();
    if (cost > dist[state]) continue;
    const ti = (state / STATES) | 0;
    if (ti === goal) {
      found = state;
      break;
    }
    const inDir = state % STATES;
    const x = ti % world.w;
    const y = (ti / world.w) | 0;
    const mask = world.track[ti];
    for (let d = 0; d < 8; d++) {
      if (!(mask & (1 << d))) continue;
      const turn = inDir === 8 ? 0 : turnSize(inDir, d);
      if (turn > 2 && !world.stationId[ti] && !anyTurn) continue;
      const nx = x + DX[d];
      const ny = y + DY[d];
      const ni = world.idx(nx, ny);
      if (blocked && blocked(ni)) continue;
      let step = isDiagonal(d) ? Math.SQRT2 : 1;
      step += turn === 1 ? 0.1 : turn === 2 ? 0.6 : turn > 2 ? REVERSE_COST : 0;
      if (climbs(world, { x, y }, { x: nx, y: ny })) step += 0.5;
      const ns = ni * STATES + d;
      const nc = cost + step;
      if (stamp[ns] !== search || nc < dist[ns]) {
        stamp[ns] = search;
        dist[ns] = nc;
        prev[ns] = state;
        heap.push(nc, ns);
      }
    }
  }
  if (found < 0) return null;

  const states: number[] = [];
  for (let s = found; s !== -1; s = prev[s]) states.push(s);
  states.reverse();
  const tiles: Tile[] = states.map((s) => {
    const ti = (s / STATES) | 0;
    return { x: ti % world.w, y: (ti / world.w) | 0 };
  });
  const dirs = states.slice(1).map((s) => s % STATES);
  const cum = [0];
  for (const d of dirs) cum.push(cum[cum.length - 1] + (isDiagonal(d) ? Math.SQRT2 : 1));
  return { tiles, dirs, cum, length: cum[cum.length - 1] };
}
