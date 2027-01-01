// The shape of the land for the 3D view: one height grid that the ground, the track and the
// trains all read, so everything sits on the same surface.
//
// Squares are one unit across. The grid has SUB points per square edge. Each point's height
// comes from a smoothed field of the squares' terrain (lowland, hills, mountains) plus noise;
// valleys open out round rivers and coasts, and water squares are carved below sea level (y = 0).
// Near track and stations the noise is taken out, so lines run on smooth embankments and cuttings.

import { T, TERRAIN } from '../terrain';
import { Kind, type World } from '../world';
import { fbm, ridged } from './noise';

export const SUB = 2;
/** Height of the sea and of every river and lake. */
export const WATER_Y = 0;

/** Height of a bridge's deck over the water. */
export const BRIDGE_Y = 0.24;
const LOW = 0.07;
const HILL = 0.5;
const MOUNTAIN = 1.75;

export class Heights {
  readonly gw: number;
  readonly gh: number;
  /** Ground height at each grid point, water carved out. */
  readonly ground: Float32Array;
  /** The land without the carving: what bridges and track run on. */
  readonly land: Float32Array;
  /** Smoothed land height of each square (no noise). */
  private base: Float32Array;
  /** Noise strength of each square. */
  private amp: Float32Array;
  /** How much each square is water (1) or land (0), lightly blurred. */
  private wet: Float32Array;
  private sea: Float32Array;

  constructor(readonly world: World) {
    const { w, h } = world;
    this.gw = w * SUB + 1;
    this.gh = h * SUB + 1;
    this.ground = new Float32Array(this.gw * this.gh);
    this.land = new Float32Array(this.gw * this.gh);
    this.base = new Float32Array(w * h);
    this.amp = new Float32Array(w * h);
    this.wet = new Float32Array(w * h);
    this.sea = new Float32Array(w * h);
    this.prepare();
    this.rebuild(0, 0, w - 1, h - 1);
  }

  private prepare(): void {
    const { world } = this;
    const { w, h } = world;
    const isWater = (t: number): boolean => TERRAIN[t as 0].water;
    // Distance to the nearest water, in squares (up to 8): valleys open round rivers and coasts.
    const dist = new Float32Array(w * h).fill(99);
    const queue: number[] = [];
    for (let i = 0; i < w * h; i++) if (isWater(world.terrain[i])) {
      dist[i] = 0;
      queue.push(i);
    }
    for (let q = 0; q < queue.length; q++) {
      const i = queue[q];
      const x = i % w;
      const y = (i - x) / w;
      const d = dist[i] + 1;
      if (d > 8) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (dist[j] > d) {
          dist[j] = d;
          queue.push(j);
        }
      }
    }
    const raw = new Float32Array(w * h);
    const amp = new Float32Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const t = world.terrain[i];
        let v = t === T.Mountains ? MOUNTAIN : t === T.Hills ? HILL : LOW;
        if (isWater(t)) v = LOW;
        // A valley round water: land rises with distance from it.
        v = Math.min(v, LOW + 0.26 * Math.max(0, dist[i] - 0.7));
        raw[i] = v;
        amp[i] = t === T.Mountains ? 1.25 : t === T.Hills ? 0.3 : t === T.Town ? 0.012 : isWater(t) ? 0.02 : 0.035;
        this.wet[i] = isWater(t) ? 1 : 0;
        this.sea[i] = t === T.Ocean || t === T.Lake ? 1 : 0;
      }
    }
    blur(raw, w, h, 2);
    blur(amp, w, h, 1);
    this.base = raw;
    this.amp = amp;
    soften(this.wet, w, h);
    soften(this.sea, w, h);
  }

  /** Tiles whose ground must be smooth: track (not tunnels), stations, and what a station stands on. */
  private flatAt(x: number, y: number): boolean {
    const { world } = this;
    if (!world.inBounds(x, y)) return false;
    const i = world.idx(x, y);
    return (world.track[i] !== 0 && world.kind[i] !== Kind.Tunnel) || world.stationId[i] !== 0 || this.extraFlat.has(i);
  }

  /** Squares near stations that should be smooth (their platforms and buildings). */
  extraFlat = new Set<number>();
  /** Squares levelled for a station, and the square whose height they take. */
  pads = new Map<number, number>();

  /** Recomputes the grid over squares x0..x1, y0..y1 (and their edges). */
  rebuild(x0: number, y0: number, x1: number, y1: number): void {
    const { world } = this;
    const { w, h } = world;
    const gx0 = Math.max(0, x0 * SUB);
    const gy0 = Math.max(0, y0 * SUB);
    const gx1 = Math.min(this.gw - 1, (x1 + 1) * SUB);
    const gy1 = Math.min(this.gh - 1, (y1 + 1) * SUB);
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        const px = gx / SUB;
        const py = gy / SUB;
        const b = sample(this.base, w, h, px, py);
        let a = sample(this.amp, w, h, px, py);
        // Is any square touching this point flat (track or station)?
        const tx0 = Math.floor((gx - 1) / SUB);
        const ty0 = Math.floor((gy - 1) / SUB);
        const tx1 = Math.floor(gx / SUB);
        const ty1 = Math.floor(gy / SUB);
        let flat = false;
        let pad = -1;
        let padWet = false;
        for (let ty = Math.max(0, ty0); ty <= Math.min(h - 1, ty1); ty++)
          for (let tx = Math.max(0, tx0); tx <= Math.min(w - 1, tx1); tx++) {
            const i = ty * w + tx;
            const p = this.pads.get(i);
            if (p !== undefined && p > pad) pad = p;
            if (TERRAIN[world.terrain[i] as 0].water) padWet = true;
          }
        for (let ty = ty0; ty <= ty1 && !flat; ty++) for (let tx = tx0; tx <= tx1 && !flat; tx++) if (this.flatAt(tx, ty)) flat = true;
        const mountainous = Math.max(0, Math.min(1, (b - HILL) / (MOUNTAIN - HILL)));
        let n = fbm(px * 0.55, py * 0.55, 4, 5) * (1 - mountainous) + (ridged(px * 0.26, py * 0.26, 4, 9) - 0.42) * 1.35 * mountainous;
        n += fbm(px * 2.3, py * 2.3, 2, 13) * 0.25;
        if (flat) {
          a *= 0.08;
          n = Math.max(-0.2, Math.min(0.2, n));
        }
        let land = Math.max(0.035, b + n * a);
        if (pad >= 0) land = Math.max(0.06, sample(this.base, w, h, (pad % w) + 0.5, Math.floor(pad / w) + 0.5));
        // A tunnel always has a hill over it, however low the ground is there.
        if (!flat && pad < 0) for (let ty = Math.max(0, ty0); ty <= Math.min(h - 1, ty1); ty++) for (let tx = Math.max(0, tx0); tx <= Math.min(w - 1, tx1); tx++) if (world.kind[ty * w + tx] === Kind.Tunnel) land = Math.max(land, b + 0.72 + n * a * 0.3);
        // Track climbs to a bridge on a ramp, so there is room for arches under the deck.
        if (flat) land = Math.max(land, this.bridgeLift(px, py));
        // Water: carve the ground below the surface, deeper in the sea.
        // The bank wanders a little, so shores are not ruled lines (straight by a bridge).
        let wx = flat ? 0 : fbm(px * 0.9, py * 0.9, 2, 31) * 0.42;
        let wy = flat ? 0 : fbm(px * 0.9, py * 0.9, 2, 32) * 0.42;
        // Beside a bridge the banks are straight too, so the water is no wider than the bridge is long
        // and the line doesn't reach it on a causeway.
        if (!flat && (sample(this.wet, w, h, px + wx, py + wy, true) > 0.15 || sample(this.wet, w, h, px, py, true) > 0.15)) {
          const keep = 1 - Math.min(1, (this.bridgeLift(px, py) / BRIDGE_Y) * 1.6);
          wx *= keep;
          wy *= keep;
        }
        let wf = pad >= 0 && !padWet ? 0 : smoothstep(0.2, 0.5, sample(this.wet, w, h, px + wx, py + wy, true));
        // The line to a timber bridge doesn't stand in the water on a bank of its own: the ground falls
        // away under it and the trestle carries on to the shore (trackmesh.ts).
        if (flat && wf > 0 && wf < 1 && this.woodenNear(px, py)) wf = smoothstep(0, 0.25, wf);
        const sf = sample(this.sea, w, h, px, py, true);
        const depth = -(0.1 + 0.22 * sf) + fbm(px * 1.7, py * 1.7, 2, 21) * 0.04;
        const k = gy * this.gw + gx;
        this.land[k] = land;
        this.ground[k] = wf > 0 ? land + (depth - land) * wf : land;
      }
    }
  }

  /** Is there a timber bridge within a square and a half of a point? */
  woodenNear(px: number, py: number): boolean {
    const { world } = this;
    for (let y = Math.floor(py - 1.5); y <= Math.floor(py + 1.5); y++)
      for (let x = Math.floor(px - 1.5); x <= Math.floor(px + 1.5); x++) if (world.inBounds(x, y) && world.kind[world.idx(x, y)] === Kind.WoodenBridge) return true;
    return false;
  }

  /** How high the line must be at a point because of a bridge close by. */
  private bridgeLift(px: number, py: number): number {
    const { world } = this;
    let best = 0;
    for (let y = Math.floor(py - 1.6); y <= Math.floor(py + 1.6); y++)
      for (let x = Math.floor(px - 1.6); x <= Math.floor(px + 1.6); x++) {
        if (!world.inBounds(x, y)) continue;
        const k = world.kind[world.idx(x, y)];
        if (k !== Kind.StoneBridge && k !== Kind.WoodenBridge) continue;
        const d = Math.hypot(Math.max(x - px, 0, px - x - 1), Math.max(y - py, 0, py - y - 1));
        best = Math.max(best, BRIDGE_Y * (1 - smoothstep(0, 1.6, d)));
      }
    return best;
  }

  /** Height at a point (in squares), on the same triangles the ground mesh is made of. */
  heightAt(x: number, y: number, onLand = false): number {
    const g = onLand ? this.land : this.ground;
    const fx = Math.max(0, Math.min(this.gw - 1.0001, x * SUB));
    const fy = Math.max(0, Math.min(this.gh - 1.0001, y * SUB));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const k = j * this.gw + i;
    const a = g[k];
    const b = g[k + 1];
    const c = g[k + this.gw];
    const d = g[k + this.gw + 1];
    if (u + v <= 1) return a + (b - a) * u + (c - a) * v;
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  /** Where track and trains run: the land (bridges span over the water). */
  trackY(x: number, y: number): number {
    return this.heightAt(x, y, true);
  }
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** A field of squares read at a point (square centres at +0.5), bilinear. */
function sample(f: Float32Array, w: number, h: number, x: number, y: number, edgeWet = false): number {
  const fx = x - 0.5;
  const fy = y - 0.5;
  const i = Math.floor(fx);
  const j = Math.floor(fy);
  const u = fx - i;
  const v = fy - j;
  const at = (a: number, b: number): number => {
    if (a < 0 || b < 0 || a >= w || b >= h) {
      if (edgeWet) return f[Math.min(h - 1, Math.max(0, b)) * w + Math.min(w - 1, Math.max(0, a))];
      return f[Math.min(h - 1, Math.max(0, b)) * w + Math.min(w - 1, Math.max(0, a))];
    }
    return f[b * w + a];
  };
  const a = at(i, j);
  const b = at(i + 1, j);
  const c = at(i, j + 1);
  const d = at(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** A light blur that rounds the corners of the shore. */
function soften(f: Float32Array, w: number, h: number): void {
  const src = f.slice();
  const at = (x: number, y: number): number => src[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) f[y * w + x] = (4 * at(x, y) + 2 * (at(x - 1, y) + at(x + 1, y) + at(x, y - 1) + at(x, y + 1)) + at(x - 1, y - 1) + at(x + 1, y - 1) + at(x - 1, y + 1) + at(x + 1, y + 1)) / 16;
}

/** Box blur, `passes` times, radius 1. */
function blur(f: Float32Array, w: number, h: number, passes: number): void {
  const tmp = new Float32Array(f.length);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        let n = 0;
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx;
          if (xx < 0 || xx >= w) continue;
          s += f[y * w + xx];
          n++;
        }
        tmp[y * w + x] = s / n;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        let n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          s += tmp[yy * w + x];
          n++;
        }
        f[y * w + x] = s / n;
      }
    }
  }
}
