// Isometric projection and a small flat-shaded drawing kit. No PixiJS or DOM here, so it can be tested.
// World units are map tiles: tile (x, y) covers x..x+1, y..y+1. Height z is in the same units.
// Screen (iso) pixels at scale 1: a square is 32 wide and 16 tall; one unit of height is 18 px.
// (The first maps had squares twice the size: 64 by 32 px. Art made for those is drawn with
// Kit.scaleAbout(…, 2), so a building keeps its size on screen and covers a 2×2 block.)

export const HW = 16; // half a square's width on screen
export const HH = 8; // half a square's height on screen
export const ZU = 18; // screen px per unit of height
/** Screen px per old-art px at scale 1 (art written for 64-px squares). */
export const PX = HW / 32;

export type V3 = [number, number, number];

export function iso(x: number, y: number, z = 0): [number, number] {
  return [(x - y) * HW, (x + y) * HH - z * ZU];
}

/** The ground point (z = 0) under an iso pixel, in tile units. */
export function fromIso(ix: number, iy: number): { x: number; y: number } {
  const a = ix / HW;
  const b = iy / HH;
  return { x: (a + b) / 2, y: (b - a) / 2 };
}

const hexRgb = (h: string): number[] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgbHex = (c: number[]): string =>
  '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

/** k < 1 darkens towards black, k > 1 lightens towards white. */
export function shade(hex: string, k: number): string {
  const c = hexRgb(hex);
  return rgbHex(k >= 1 ? c.map((v) => v + (255 - v) * (k - 1)) : c.map((v) => v * k));
}

export function mix(a: string, b: string, t: number): string {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return rgbHex(x.map((v, i) => v + (y[i] - v) * t));
}

export function hexNum(n: number): string {
  return '#' + n.toString(16).padStart(6, '0');
}

/** Light falls from the upper left: faces towards +y are lit, towards +x shaded. */
export function faceShade(nx: number, ny: number): number {
  const deg = (Math.atan2(ny, nx) * 180) / Math.PI;
  return Math.max(0.6, Math.min(1.12, 0.74 + (0.26 * deg) / 90));
}

const facesViewer = (nx: number, ny: number): boolean => nx + ny > 1e-6;

/** A local frame on the ground: a runs along u, b across it (n = u turned 90°). */
export class Frame {
  readonly ux: number;
  readonly uy: number;
  readonly nx: number;
  readonly ny: number;

  constructor(
    readonly ox: number,
    readonly oy: number,
    ux = 1,
    uy = 0,
  ) {
    const l = Math.hypot(ux, uy) || 1;
    this.ux = ux / l;
    this.uy = uy / l;
    this.nx = -this.uy;
    this.ny = this.ux;
  }

  p(a: number, b: number, z: number): V3 {
    return [this.ox + this.ux * a + this.nx * b, this.oy + this.uy * a + this.ny * b, z];
  }

  /** +1 if the +b side faces the viewer, -1 if the -b side does, 0 if both are edge-on. */
  get side(): number {
    const s = this.nx + this.ny;
    return s > 1e-6 ? 1 : s < -1e-6 ? -1 : 0;
  }

  /** +1 if the front end (+a) faces the viewer, -1 if the back end does, 0 if edge-on. */
  get end(): number {
    const s = this.ux + this.uy;
    return s > 1e-6 ? 1 : s < -1e-6 ? -1 : 0;
  }
}

export const AXIS = new Frame(0, 0);

export interface Shape {
  pts: number[];
  fill: string;
  alpha: number;
  /** Ground pieces are stroked in their own colour so neighbours meet without hairline gaps. */
  seam: boolean;
}

interface Item {
  key: number;
  seq: number;
  shape: Shape;
}

export interface BoxOpts {
  top?: string;
  /** Leave the top off (for things seen only from the side). */
  noTop?: boolean;
}

/**
 * Collects flat-shaded shapes and sorts them for painting back to front.
 * In auto mode each primitive's sort key is its centre depth (x + y) plus 3 × its base height,
 * which keeps parts stacked on top of others (domes, roofs) drawn after them.
 */
export class Kit {
  private items: Item[] = [];
  private seq = 0;
  private cur = 0;
  auto = false;
  minX = Infinity;
  minY = Infinity;
  maxX = -Infinity;
  maxY = -Infinity;

  // Drawing scale: what follows is drawn s times larger about (ox, oy).
  private s = 1;
  private ox = 0;
  private oy = 0;

  /** Draw what follows s times larger about the ground point (ox, oy); s = 1 to stop. */
  scaleAbout(ox: number, oy: number, s: number): this {
    this.ox = ox;
    this.oy = oy;
    this.s = s;
    return this;
  }

  /** Screen px for one px of art written for the first maps' 64-px squares. */
  get px(): number {
    return this.s * PX;
  }

  /** Where a point of the art lands on screen, with the drawing scale applied. */
  toScreen(x: number, y: number, z = 0): [number, number] {
    const s = this.s;
    return s === 1 ? iso(x, y, z) : iso(this.ox + (x - this.ox) * s, this.oy + (y - this.oy) * s, z * s);
  }

  /** A sort key given as x + y (+ extras) in art coordinates, mapped through the drawing scale. */
  private mapKey(k: number): number {
    const o = this.ox + this.oy;
    return this.s === 1 ? k : o + (k - o) * this.s;
  }

  key(k: number): this {
    this.cur = this.mapKey(k);
    return this;
  }

  private begin(cx: number, cy: number, z: number, bonus = 0): void {
    if (this.auto) this.cur = this.mapKey(cx + cy) + 3 * z * this.s + bonus;
  }

  screen(pts: number[], fill: string, alpha = 1, seam = false): void {
    for (let i = 0; i < pts.length; i += 2) {
      if (pts[i] < this.minX) this.minX = pts[i];
      if (pts[i] > this.maxX) this.maxX = pts[i];
      if (pts[i + 1] < this.minY) this.minY = pts[i + 1];
      if (pts[i + 1] > this.maxY) this.maxY = pts[i + 1];
    }
    this.items.push({ key: this.cur, seq: this.seq++, shape: { pts, fill, alpha, seam } });
  }

  poly(pts: V3[], fill: string, alpha = 1, seam = false): void {
    const out: number[] = [];
    for (const p of pts) {
      const s = this.toScreen(p[0], p[1], p[2]);
      out.push(s[0], s[1]);
    }
    this.screen(out, fill, alpha, seam);
  }

  /** An axis-aligned flat quad on the ground (or at height z). */
  flat(x: number, y: number, w: number, d: number, z: number, fill: string, seam = false): void {
    this.poly(
      [
        [x, y, z],
        [x + w, y, z],
        [x + w, y + d, z],
        [x, y + d, z],
      ],
      fill,
      1,
      seam,
    );
  }

  /** A screen-space ellipse centred on a world point (tree crowns, shadows, smoke). Radii in old-art px. */
  ellipse(x: number, y: number, z: number, rx: number, ry: number, fill: string, alpha = 1, dx = 0, dy = 0): void {
    const [cx, cy] = this.toScreen(x, y, z);
    const k = this.px;
    const pts: number[] = [];
    const n = rx * k > 8 ? 18 : 12;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      pts.push(cx + (dx + Math.cos(t) * rx) * k, cy + (dy + Math.sin(t) * ry) * k);
    }
    this.screen(pts, fill, alpha);
  }

  box(f: Frame, a: number, b: number, z: number, la: number, lb: number, h: number, c: string, o: BoxOpts = {}): void {
    const c0 = f.p(a + la / 2, b + lb / 2, z);
    this.begin(c0[0], c0[1], z);
    const a1 = a + la;
    const b1 = b + lb;
    const sides: { nx: number; ny: number; q: [number, number][] }[] = [
      { nx: -f.ux, ny: -f.uy, q: [[a, b], [a, b1]] },
      { nx: f.ux, ny: f.uy, q: [[a1, b], [a1, b1]] },
      { nx: -f.nx, ny: -f.ny, q: [[a, b], [a1, b]] },
      { nx: f.nx, ny: f.ny, q: [[a, b1], [a1, b1]] },
    ];
    for (const s of sides) {
      if (!facesViewer(s.nx, s.ny)) continue;
      const [[pa, pb], [qa, qb]] = s.q;
      this.poly([f.p(pa, pb, z), f.p(qa, qb, z), f.p(qa, qb, z + h), f.p(pa, pb, z + h)], shade(c, faceShade(s.nx, s.ny)));
    }
    if (!o.noTop) this.poly([f.p(a, b, z + h), f.p(a1, b, z + h), f.p(a1, b1, z + h), f.p(a, b1, z + h)], o.top ?? shade(c, 1.16));
  }

  /** A box whose top is inset on every side by i (a furnace, a pilot, a heap). */
  frustum(f: Frame, a: number, b: number, z: number, la: number, lb: number, h: number, i: number, c: string): void {
    const base: V3[] = [f.p(a, b, z), f.p(a + la, b, z), f.p(a + la, b + lb, z), f.p(a, b + lb, z)];
    const top: V3[] = [f.p(a + i, b + i, z + h), f.p(a + la - i, b + i, z + h), f.p(a + la - i, b + lb - i, z + h), f.p(a + i, b + lb - i, z + h)];
    this.solid(base, top, c);
  }

  /** A pyramid; the apex can be offset (in a, b) for rough rocky peaks. */
  pyramid(f: Frame, a: number, b: number, z: number, la: number, lb: number, h: number, c: string, da = 0, db = 0): void {
    const base: V3[] = [f.p(a, b, z), f.p(a + la, b, z), f.p(a + la, b + lb, z), f.p(a, b + lb, z)];
    const apex = f.p(a + la / 2 + da, b + lb / 2 + db, z + h);
    this.solid(base, [apex, apex, apex, apex], c);
  }

  /** Four sloped sides between a base and a top quad, back faces first, then the top. */
  private solid(base: V3[], top: V3[], c: string): void {
    const cx = (base[0][0] + base[2][0]) / 2;
    const cy = (base[0][1] + base[2][1]) / 2;
    this.begin(cx, cy, base[0][2]);
    const faces = [0, 1, 2, 3].map((i) => {
      const j = (i + 1) % 4;
      const ex = base[j][0] - base[i][0];
      const ey = base[j][1] - base[i][1];
      // outward normal of a counter-clockwise... decide by pointing away from the centre
      let nx = ey;
      let ny = -ex;
      const mx = (base[i][0] + base[j][0]) / 2 - cx;
      const my = (base[i][1] + base[j][1]) / 2 - cy;
      if (nx * mx + ny * my < 0) {
        nx = -nx;
        ny = -ny;
      }
      const l = Math.hypot(nx, ny) || 1;
      return { pts: [base[i], base[j], top[j], top[i]], nx: nx / l, ny: ny / l };
    });
    const back = faces.filter((q) => !facesViewer(q.nx, q.ny));
    const front = faces.filter((q) => facesViewer(q.nx, q.ny));
    for (const q of back) this.poly(q.pts, shade(c, Math.min(1.18, faceShade(q.nx, q.ny) + 0.16)));
    for (const q of front) this.poly(q.pts, shade(c, faceShade(q.nx, q.ny)));
    if (top[0] !== top[1]) this.poly(top, shade(c, 1.16));
  }

  /**
   * A pitched roof over a box footprint. The ridge runs along a ('a') or across ('b').
   * ov is the eave overhang; wall colours the gable ends.
   */
  gable(f: Frame, a: number, b: number, z: number, la: number, lb: number, rh: number, roof: string, wall: string, along: 'a' | 'b' = 'a', ov = 0.02): void {
    const c0 = f.p(a + la / 2, b + lb / 2, z);
    this.begin(c0[0], c0[1], z);
    const A0 = a - ov;
    const A1 = a + la + ov;
    const B0 = b - ov;
    const B1 = b + lb + ov;
    const slopes: { pts: V3[]; nx: number; ny: number }[] = [];
    const ends: { pts: V3[]; nx: number; ny: number }[] = [];
    if (along === 'a') {
      const bm = b + lb / 2;
      const r0 = f.p(A0, bm, z + rh);
      const r1 = f.p(A1, bm, z + rh);
      slopes.push({ pts: [f.p(A0, B0, z), f.p(A1, B0, z), r1, r0], nx: -f.nx, ny: -f.ny });
      slopes.push({ pts: [f.p(A0, B1, z), f.p(A1, B1, z), r1, r0], nx: f.nx, ny: f.ny });
      const hz = z + rh * (lb / (lb + 2 * ov));
      ends.push({ pts: [f.p(a, b, z), f.p(a, b + lb, z), f.p(a, bm, hz)], nx: -f.ux, ny: -f.uy });
      ends.push({ pts: [f.p(a + la, b, z), f.p(a + la, b + lb, z), f.p(a + la, bm, hz)], nx: f.ux, ny: f.uy });
    } else {
      const am = a + la / 2;
      const r0 = f.p(am, B0, z + rh);
      const r1 = f.p(am, B1, z + rh);
      slopes.push({ pts: [f.p(A0, B0, z), f.p(A0, B1, z), r1, r0], nx: -f.ux, ny: -f.uy });
      slopes.push({ pts: [f.p(A1, B0, z), f.p(A1, B1, z), r1, r0], nx: f.ux, ny: f.uy });
      const hz = z + rh * (la / (la + 2 * ov));
      ends.push({ pts: [f.p(a, b, z), f.p(a + la, b, z), f.p(am, b, hz)], nx: -f.nx, ny: -f.ny });
      ends.push({ pts: [f.p(a, b + lb, z), f.p(a + la, b + lb, z), f.p(am, b + lb, hz)], nx: f.nx, ny: f.ny });
    }
    const roofShade = (nx: number, ny: number): string => shade(roof, Math.min(1.15, faceShade(nx, ny) + 0.1));
    const back = slopes.filter((s) => !facesViewer(s.nx, s.ny));
    const front = slopes.filter((s) => facesViewer(s.nx, s.ny));
    for (const s of back) this.poly(s.pts, roofShade(s.nx, s.ny));
    for (const e of ends) if (facesViewer(e.nx, e.ny)) this.poly(e.pts, shade(wall, faceShade(e.nx, e.ny)));
    for (const s of front) this.poly(s.pts, roofShade(s.nx, s.ny));
  }

  /** A flat rectangle painted on the side face at b (a window, a door, a stripe). */
  pane(f: Frame, b: number, a0: number, a1: number, z0: number, z1: number, fill: string): void {
    this.poly([f.p(a0, b, z0), f.p(a1, b, z0), f.p(a1, b, z1), f.p(a0, b, z1)], fill);
  }

  /** A flat rectangle painted on the end face at a. */
  paneEnd(f: Frame, a: number, b0: number, b1: number, z0: number, z1: number, fill: string): void {
    this.poly([f.p(a, b0, z0), f.p(a, b1, z0), f.p(a, b1, z1), f.p(a, b0, z1)], fill);
  }

  /** A disc standing on the side face at b (a wheel), centred at a, z. */
  disc(f: Frame, a: number, b: number, z: number, r: number, c: string, n = 12): void {
    const pts: V3[] = [];
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      pts.push(f.p(a + Math.cos(t) * r, b, z + Math.sin(t) * r));
    }
    this.poly(pts, c);
  }

  /** Same, on the end face at a (a waterwheel seen from the side, a headlamp). */
  discEnd(f: Frame, a: number, b: number, z: number, r: number, c: string, n = 12): void {
    const pts: V3[] = [];
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      pts.push(f.p(a, b + Math.cos(t) * r, z + Math.sin(t) * r));
    }
    this.poly(pts, c);
  }

  shapes(): Shape[] {
    this.items.sort((p, q) => p.key - q.key || p.seq - q.seq);
    return this.items.map((i) => i.shape);
  }

  get empty(): boolean {
    return this.items.length === 0;
  }
}
