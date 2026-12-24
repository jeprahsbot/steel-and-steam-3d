// Industries and freight cars, drawn in code with the kit in iso.ts (no image files).
// The look is 1830s–1870s American: timber headframes, brick mill stacks, red barns, wooden derricks.
//
// Painter order: drawIndustry sets its own sort keys (it turns auto mode off while it draws and
// restores it after). Every key lies between x + y and x + y + 2, i.e. the part's own ground depth,
// the same scheme the town houses and trees in art.ts use, so industries sort with them.
// drawFreightCar draws in auto mode (like the coaches in art.ts) and keys its wheels at 9999 + a.

import { AXIS, Frame, Kit, faceShade, shade, type V3 } from './iso';
import type { CargoId, IndustryKind } from './cargo';

// The palette is copied from PAL in art.ts (not imported, so art.ts can import this file freely).
const C = {
  brick: '#b5553e',
  brickDark: '#7d3627',
  clap: '#efe6d2',
  slate: '#5d6573',
  shingle: '#8c5b3b',
  barn: '#b23b2e',
  barnRoof: '#5b4a44',
  soot: '#2b2b30',
  glass: '#3d4f63',
  pine: '#3f7f45',
  pineHi: '#5f9c52',
  trunk: '#6b4a2f',
  cream: '#f2e3b4',
  timber: '#8a6340',
  post: '#6e5236',
  stone: '#a9a193',
  wheat: '#e4c96c',
  wheatRow: '#d3b55a',
  plough: '#b98a58',
  ploughRow: '#a3764a',
  pasture: '#a9d76c',
  door: '#5a3b26',
  dark: '#2a1c14',
  glow: '#f08a2a',
  coal: '#3a3a40',
  water: '#57aadf',
  waterHi: '#93d3f3',
  bank: '#cdb98c',
  bark: '#7a5232',
  logEnd: '#d9b07a',
  iron: '#55585e',
  roofIron: '#4e5560',
  under: '#2b2b30',
  carRoof: '#4a4a50',
};

/** How far the view direction rises: a face is seen if nx + ny + nz * VZ > 0. */
const VZ = 32 / 36;
const seen = (nx: number, ny: number, nz = 0): boolean => nx + ny + nz * VZ > 1e-6;

// ---------- shared pieces ----------

/** A cylinder lying along the frame's a axis (a log, a still, a tank car), n-sided. */
function hprism(k: Kit, f: Frame, a0: number, a1: number, b: number, z: number, r: number, n: number, c: string, cap?: string, rot = 0): void {
  if (k.auto) {
    const m = f.p((a0 + a1) / 2, b, z);
    k.key(m[0] + m[1] + 3 * (z - r));
  }
  const ring = (a: number): V3[] => {
    const out: V3[] = [];
    for (let i = 0; i < n; i++) {
      const t = rot + (i / n) * Math.PI * 2;
      out.push(f.p(a, b + Math.cos(t) * r, z + Math.sin(t) * r));
    }
    return out;
  };
  const r0 = ring(a0);
  const r1 = ring(a1);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const tm = rot + ((i + 0.5) / n) * Math.PI * 2;
    const nb = Math.cos(tm);
    const nz = Math.sin(tm);
    const wx = nb * f.nx;
    const wy = nb * f.ny;
    if (!seen(wx, wy, nz)) continue;
    const base = Math.abs(nb) > 1e-6 ? faceShade(wx, wy) : 0.74;
    const s = nz > 0 ? base + (1.16 - base) * nz : base * (1 + 0.25 * nz);
    k.poly([r0[i], r1[i], r1[j], r0[j]], shade(c, s));
  }
  if (seen(f.ux, f.uy)) k.poly(r1, cap ?? shade(c, faceShade(f.ux, f.uy)));
  if (seen(-f.ux, -f.uy)) k.poly(r0, cap ?? shade(c, faceShade(-f.ux, -f.uy)));
}

/** A standing cylinder (a tank, a column) centred on world point (x, y), n-sided. */
function vcyl(k: Kit, x: number, y: number, z: number, r: number, h: number, c: string, top?: string, n = 12): void {
  if (k.auto) k.key(x + y + 3 * z);
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * Math.PI * 2;
    const t1 = ((i + 1) / n) * Math.PI * 2;
    const tm = (t0 + t1) / 2;
    const nx = Math.cos(tm);
    const ny = Math.sin(tm);
    if (!seen(nx, ny)) continue;
    k.poly(
      [
        [x + Math.cos(t0) * r, y + Math.sin(t0) * r, z],
        [x + Math.cos(t1) * r, y + Math.sin(t1) * r, z],
        [x + Math.cos(t1) * r, y + Math.sin(t1) * r, z + h],
        [x + Math.cos(t0) * r, y + Math.sin(t0) * r, z + h],
      ],
      shade(c, faceShade(nx, ny)),
    );
  }
  const lid: V3[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    lid.push([x + Math.cos(t) * r, y + Math.sin(t) * r, z + h]);
  }
  k.poly(lid, top ?? shade(c, 1.16));
}

/** A low cone (a tank roof) over a standing cylinder of radius r at height z. */
function cone(k: Kit, x: number, y: number, z: number, r: number, h: number, c: string, n = 12): void {
  const apex: V3 = [x, y, z + h];
  for (let i = 0; i < n; i++) {
    const t0 = (i / n) * Math.PI * 2;
    const t1 = ((i + 1) / n) * Math.PI * 2;
    const tm = (t0 + t1) / 2;
    const nx = Math.cos(tm);
    const ny = Math.sin(tm);
    const lit = seen(nx, ny, r / Math.max(h, 1e-3));
    if (!lit) continue;
    k.poly(
      [[x + Math.cos(t0) * r, y + Math.sin(t0) * r, z], [x + Math.cos(t1) * r, y + Math.sin(t1) * r, z], apex],
      shade(c, 0.45 * faceShade(nx, ny) + 0.55 * 1.12),
    );
  }
}

/** A thin timber or pipe drawn between two world points, w screen px wide. */
function beam(k: Kit, p: V3, q: V3, w: number, c: string): void {
  const [x0, y0] = k.toScreen(p[0], p[1], p[2]);
  const [x1, y1] = k.toScreen(q[0], q[1], q[2]);
  const l = Math.hypot(x1 - x0, y1 - y0) || 1;
  const ox = (-(y1 - y0) / l) * ((w * k.px) / 2);
  const oy = ((x1 - x0) / l) * ((w * k.px) / 2);
  k.screen([x0 + ox, y0 + oy, x1 + ox, y1 + oy, x1 - ox, y1 - oy, x0 - ox, y0 - oy], c);
}

/** Wheels on the side that faces the viewer (none when both sides are edge-on). Same as art.ts. */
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

// ---------- industry pieces (all in world units, AXIS frame, keys set by the caller) ----------

interface BldgOpts {
  /** Storeys of windows (default from the wall height). */
  floors?: number;
  /** Window spacing along the walls. */
  pitch?: number;
  /** Door centre as a fraction along the front (+y) wall; omit for no door. */
  door?: number;
  doorW?: number;
  doorH?: number;
  /** Fire glow in the doorway (forges, furnaces). */
  glow?: boolean;
  /** Roof rise; 0 for none. */
  rh?: number;
  ov?: number;
  win?: string;
  noWin?: boolean;
}

/** A building with windows on its two visible walls, a door and a pitched roof. */
function bldg(k: Kit, X: number, Y: number, w: number, d: number, h: number, wall: string, roof: string, along: 'a' | 'b', o: BldgOpts = {}): void {
  k.box(AXIS, X, Y, 0, w, d, h, wall);
  const floors = o.floors ?? Math.max(1, Math.round(h / 0.1));
  const fh = h / floors;
  const pitch = o.pitch ?? 0.075;
  const win = o.win ?? C.glass;
  const nF = Math.max(1, Math.round(w / pitch));
  const nS = Math.max(1, Math.round(d / pitch));
  const dw = o.doorW ?? 0.05;
  const dm = o.door !== undefined ? X + w * o.door : NaN;
  if (!o.noWin) {
    for (let fl = 0; fl < floors; fl++) {
      const z0 = fl * fh + fh * 0.32;
      const z1 = z0 + fh * 0.42;
      for (let i = 0; i < nF; i++) {
        const m = X + (w * (i + 0.5)) / nF;
        if (fl === 0 && Math.abs(m - dm) < dw / 2 + 0.02) continue;
        k.pane(AXIS, Y + d + 0.001, m - 0.013, m + 0.013, z0, z1, win);
      }
      for (let i = 0; i < nS; i++) {
        const m = Y + (d * (i + 0.5)) / nS;
        k.paneEnd(AXIS, X + w + 0.001, m - 0.013, m + 0.013, z0, z1, shade(win, 0.85));
      }
    }
  }
  if (o.door !== undefined) {
    const dh = o.doorH ?? Math.min(0.08, h * 0.7);
    k.pane(AXIS, Y + d + 0.002, dm - dw / 2, dm + dw / 2, 0, dh, o.glow ? C.dark : C.door);
    if (o.glow) k.pane(AXIS, Y + d + 0.003, dm - dw / 2 + 0.008, dm + dw / 2 - 0.008, 0, dh * 0.4, C.glow);
  }
  const rh = o.rh ?? Math.min(w, d) * 0.4;
  if (rh > 0) k.gable(AXIS, X, Y, h, w, d, rh, roof, wall, along, o.ov ?? 0.015);
}

/** A square brick chimney stack with a darker cap. */
function stack(k: Kit, X: number, Y: number, s: number, h: number, c = C.brick, z = 0): void {
  k.box(AXIS, X, Y, z, s, s, h, c);
  k.box(AXIS, X - 0.006, Y - 0.006, z + h, s + 0.012, s + 0.012, 0.025, c === C.brick ? C.brickDark : shade(c, 0.7));
}

function pineTree(k: Kit, x: number, y: number, s: number): void {
  k.key(x + y);
  k.ellipse(x, y, 0, 6 * s, 3 * s, '#1e3214', 0.18, 3 * s, 1);
  k.box(AXIS, x - 0.015, y - 0.015, 0, 0.03, 0.03, 0.12 * s, C.trunk);
  // a frame whose b axis runs across the screen, so the two halves show as a lit and a shaded side
  const f = new Frame(x, y, 1, 1);
  k.poly([f.p(0, 0, 0.62 * s), f.p(0, 0, 0.1 * s), f.p(0, 0.13 * s, 0.1 * s)], C.pineHi);
  k.poly([f.p(0, 0, 0.62 * s), f.p(0, 0, 0.1 * s), f.p(0, -0.13 * s, 0.1 * s)], C.pine);
}

const COW = ['#f4f1ea', '#7a4a2a', '#3b2a22'];

/** A cow standing at (x, y), body along x or y. */
function cow(k: Kit, x: number, y: number, col: string, alongX: boolean): void {
  k.key(x + y);
  k.ellipse(x, y, 0, 4.5, 2.2, '#1e3214', 0.2, 1, 0.5);
  const L = 0.1;
  const W = 0.04;
  const bx = alongX ? x - L / 2 : x - W / 2;
  const by = alongX ? y - W / 2 : y - L / 2;
  const lw = alongX ? L : W;
  const ld = alongX ? W : L;
  k.box(AXIS, bx + 0.01, by + 0.005, 0, lw - 0.02, ld - 0.01, 0.025, shade(col, 0.55));
  k.box(AXIS, bx, by, 0.025, lw, ld, 0.04, col);
  if (col === COW[0]) k.box(AXIS, bx + lw * 0.3, by + ld * 0.2, 0.065, lw * 0.35, ld * 0.6, 0.002, '#2b2b2b');
  // head at the +x or +y end
  if (alongX) k.box(AXIS, x + L / 2, y - 0.015, 0.045, 0.03, 0.03, 0.03, col);
  else k.box(AXIS, x - 0.015, y + L / 2, 0.045, 0.03, 0.03, 0.03, col);
}

/** An axis-aligned post-and-rail fence from (x0, y0) to (x1, y1), each bay keyed on its own centre. */
function fence(k: Kit, x0: number, y0: number, x1: number, y1: number, c = '#8f6b47'): void {
  const L = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(1, Math.round(L / 0.1));
  const alongX = Math.abs(x1 - x0) > Math.abs(y1 - y0);
  for (let i = 0; i <= n; i++) {
    const px = x0 + ((x1 - x0) * i) / n;
    const py = y0 + ((y1 - y0) * i) / n;
    k.key(px + py);
    k.box(AXIS, px - 0.007, py - 0.007, 0, 0.014, 0.014, 0.07, c);
    if (i === n) continue;
    const qx = x0 + ((x1 - x0) * (i + 1)) / n;
    const qy = y0 + ((y1 - y0) * (i + 1)) / n;
    k.key((px + qx) / 2 + (py + qy) / 2 + 0.001);
    for (const z of [0.028, 0.055]) {
      if (alongX) k.box(AXIS, Math.min(px, qx), py - 0.004, z, Math.abs(qx - px), 0.008, 0.01, c);
      else k.box(AXIS, px - 0.004, Math.min(py, qy), z, 0.008, Math.abs(qy - py), 0.01, c);
    }
  }
}

/** A pile of logs lying along x: rows of n, n-1, … logs, starting at (X, Y). Keys itself. */
function logPile(k: Kit, X: number, Y: number, len: number, n: number, rows: number, r = 0.028): void {
  const step = r * 2.1;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < n - j; i++) {
      const y = Y + r + i * step + j * step * 0.5;
      const z = r + j * step * 0.86;
      k.key(X + len / 2 + y + 3 * z);
      hprism(k, AXIS, X + j * 0.01, X + len - j * 0.01, y, z, r, 6, C.bark, C.logEnd, Math.PI / 6);
    }
  }
}

/** A wooden oil derrick: a tall tapering open frame of four legs and braces. */
function derrick(k: Kit, cx: number, cy: number, h: number): void {
  const B = 0.075;
  const T = 0.018;
  const half = (z: number): number => B - ((B - T) * z) / h;
  const P = (sx: number, sy: number, z: number): V3 => [cx + sx * half(z), cy + sy * half(z), z];
  const t = C.post;
  k.key(cx + cy);
  k.ellipse(cx, cy, 0, 7, 3.5, '#1a1410', 0.25, 2, 1);
  const levels = [0.0, 0.14, 0.27, 0.39, 0.5].map((v) => v * (h / 0.55));
  // back faces (-y and -x), then the back leg, side legs, front faces, front leg
  const face = (s1: [number, number], s2: [number, number]): void => {
    for (let i = 1; i < levels.length; i++) {
      beam(k, P(s1[0], s1[1], levels[i]), P(s2[0], s2[1], levels[i]), 1.2, shade(t, 0.9));
      beam(k, P(s1[0], s1[1], levels[i - 1]), P(s2[0], s2[1], levels[i]), 0.9, shade(t, 0.9));
    }
  };
  face([-1, -1], [1, -1]);
  face([-1, -1], [-1, 1]);
  beam(k, P(-1, -1, 0), P(-1, -1, h), 1.8, shade(t, 0.85));
  beam(k, P(1, -1, 0), P(1, -1, h), 1.8, shade(t, 0.8));
  beam(k, P(-1, 1, 0), P(-1, 1, h), 1.8, t);
  face([-1, 1], [1, 1]);
  face([1, -1], [1, 1]);
  beam(k, P(1, 1, 0), P(1, 1, h), 2, shade(t, 1.1));
  // crown block at the top
  k.box(AXIS, cx - T - 0.006, cy - T - 0.006, h, 2 * T + 0.012, 2 * T + 0.012, 0.02, '#5a4030');
}

/** Ground patch: the industry's yard, inset a little from the tile edge. */
function yard(k: Kit, x: number, y: number, c: string, inset = 0.04): void {
  k.key(x + y);
  k.flat(x + inset, y + inset, 1 - 2 * inset, 1 - 2 * inset, 0.002, c);
}

// ---------- the industries ----------

type Draw = (k: Kit, x: number, y: number, lv: number) => void;

const coalMine: Draw = (k, x, y, lv) => {
  yard(k, x, y, '#6e6256');
  k.flat(x + 0.04, y + 0.48, 0.92, 0.06, 0.003, '#4e453e');
  // engine (winding) house and its stack behind it
  k.key(x + y + 0.4);
  stack(k, x + 0.74, y + 0.1, 0.05, 0.5);
  if (lv >= 5) stack(k, x + 0.86, y + 0.2, 0.045, 0.42);
  k.key(x + y + 0.98);
  bldg(k, x + 0.52, y + 0.16, 0.34, 0.28, 0.16, C.brick, C.slate, 'a', { door: 0.3, pitch: 0.09 });
  // headframe over the shaft
  const X0 = x + 0.12;
  const X1 = x + 0.34;
  const Y0 = y + 0.14;
  const Y1 = y + 0.36;
  const H = 0.46;
  const t = C.post;
  const post = (px: number, py: number): void => {
    k.key(px + py);
    k.box(AXIS, px - 0.011, py - 0.011, 0, 0.022, 0.022, H, t);
  };
  const rails = (px0: number, py0: number, px1: number, py1: number): void => {
    k.key((px0 + px1) / 2 + (py0 + py1) / 2);
    for (const z of [0.13, 0.27, 0.41]) {
      if (py0 === py1) k.box(AXIS, px0, py0 - 0.007, z, px1 - px0, 0.014, 0.016, shade(t, 0.95));
      else k.box(AXIS, px0 - 0.007, py0, z, 0.014, py1 - py0, 0.016, shade(t, 0.95));
    }
    k.poly([[px0, py0, 0.13], [px1, py1, 0.27], [px1, py1, 0.29], [px0, py0, 0.15]], shade(t, 0.8));
  };
  post(X0, Y0);
  rails(X0, Y0, X1, Y0);
  rails(X0, Y0, X0, Y1);
  post(X1, Y0);
  post(X0, Y1);
  rails(X0, Y1, X1, Y1);
  rails(X1, Y0, X1, Y1);
  post(X1, Y1);
  // the back leg (strut) toward the engine house, the hoisting rope and the sheave wheel
  k.key(X1 + Y1 + 0.01);
  beam(k, [x + 0.5, y + 0.25, 0], [X1, y + 0.25, H - 0.02], 2.4, shade(t, 0.9));
  beam(k, [x + 0.52, y + 0.27, 0.12], [x + 0.25, y + 0.25, H + 0.09], 0.7, '#2a2a2a');
  k.box(AXIS, X0 - 0.015, Y0 - 0.015, H, X1 - X0 + 0.03, Y1 - Y0 + 0.03, 0.02, shade(t, 0.85));
  const sc = (X0 + X1) / 2;
  k.disc(AXIS, sc, (Y0 + Y1) / 2, H + 0.07, 0.055, '#2b2b30', 14);
  k.disc(AXIS, sc, (Y0 + Y1) / 2 + 0.001, H + 0.07, 0.04, '#6a6a70', 14);
  k.disc(AXIS, sc, (Y0 + Y1) / 2 + 0.002, H + 0.07, 0.012, '#2b2b30', 8);
  // tipple chute down to the heap
  k.key(x + y + 0.9);
  beam(k, [X1, Y1, 0.24], [x + 0.3, y + 0.64, 0.14], 3, '#5a4030');
  // the coal heap (and more at higher levels)
  k.key(x + y + 1.05);
  k.pyramid(AXIS, x + 0.07, y + 0.52, 0, 0.42, 0.4, 0.2, C.coal, 0.03, -0.02);
  if (lv >= 3) {
    k.key(x + y + 1.4);
    k.pyramid(AXIS, x + 0.56, y + 0.6, 0, 0.32, 0.3, 0.14, '#404046', -0.02, 0.02);
  }
  if (lv >= 2) {
    // a loaded mine tub on the yard road
    k.key(x + y + 1.0);
    k.box(AXIS, x + 0.5, y + 0.47, 0.01, 0.08, 0.05, 0.04, '#5a5048');
    k.pyramid(AXIS, x + 0.51, y + 0.475, 0.05, 0.06, 0.04, 0.02, C.coal);
  }
};

const loggingCamp: Draw = (k, x, y, lv) => {
  yard(k, x, y, '#9a7a52');
  k.key(x + y + 0.01);
  k.flat(x + 0.1, y + 0.44, 0.5, 0.06, 0.003, '#c9a46a'); // sawdust
  // pines at the back right, stumps
  pineTree(k, x + 0.84, y + 0.16, 0.8);
  pineTree(k, x + 0.66, y + 0.1, 0.7);
  pineTree(k, x + 0.9, y + 0.42, 0.75);
  for (const [sx, sy] of [[0.72, 0.3], [0.8, 0.52]]) {
    k.key(x + sx + y + sy);
    vcyl(k, x + sx, y + sy, 0, 0.022, 0.025, C.bark, C.logEnd, 8);
  }
  // the sawmill shed, open at the front
  k.key(x + y + 0.55);
  bldg(k, x + 0.08, y + 0.1, 0.42, 0.28, 0.13, C.timber, C.shingle, 'a', { door: 0.5, doorW: 0.16, doorH: 0.1, noWin: true });
  k.paneEnd(AXIS, x + 0.501, y + 0.18, y + 0.3, 0.05, 0.09, C.dark);
  if (lv >= 3) {
    k.key(x + y + 0.75);
    stack(k, x + 0.4, y + 0.18, 0.03, 0.22, '#3a3a40', 0.13);
  }
  // log piles
  logPile(k, x + 0.1, y + 0.54, 0.5, 5, lv >= 2 ? 3 : 2);
  if (lv >= 3) logPile(k, x + 0.64, y + 0.62, 0.28, 4, lv >= 5 ? 3 : 2);
  // a sawbuck with a log on it
  k.key(x + y + 1.0);
  k.box(AXIS, x + 0.52, y + 0.42, 0, 0.012, 0.012, 0.05, C.post);
  k.box(AXIS, x + 0.6, y + 0.42, 0, 0.012, 0.012, 0.05, C.post);
};

const grainFarm: Draw = (k, x, y, lv) => {
  k.key(x + y);
  k.flat(x + 0.04, y + 0.04, 0.92, 0.46, 0.002, '#b8a27a');
  // field strips: wheat, plough, wheat
  k.flat(x + 0.04, y + 0.52, 0.92, 0.14, 0.002, C.wheat);
  k.flat(x + 0.04, y + 0.67, 0.92, 0.13, 0.002, C.plough);
  k.flat(x + 0.04, y + 0.81, 0.92, 0.15, 0.002, C.wheat);
  for (let i = 0; i < 15; i++) {
    const fx = x + 0.06 + i * 0.06;
    k.flat(fx, y + 0.52, 0.015, 0.14, 0.003, C.wheatRow);
    k.flat(fx, y + 0.81, 0.015, 0.15, 0.003, C.wheatRow);
  }
  for (let i = 0; i < 4; i++) k.flat(x + 0.04, y + 0.685 + i * 0.03, 0.92, 0.01, 0.003, C.ploughRow);
  // the wooden grain elevator with a lean-to annex
  k.key(x + y + 0.4);
  k.box(AXIS, x + 0.12, y + 0.1, 0, 0.18, 0.18, 0.46, '#c9a46a');
  k.pane(AXIS, y + 0.281, x + 0.185, x + 0.235, 0.06, 0.42, '#8f6f45');
  k.paneEnd(AXIS, x + 0.301, y + 0.17, y + 0.21, 0.36, 0.42, '#6f5435');
  k.gable(AXIS, x + 0.12, y + 0.1, 0.46, 0.18, 0.18, 0.08, C.slate, '#c9a46a', 'b', 0.015);
  k.key(x + y + 0.55);
  bldg(k, x + 0.3, y + 0.15, 0.16, 0.13, 0.13, '#b38f5a', C.slate, 'a', { door: 0.5, noWin: true });
  // farmhouse
  k.key(x + y + 0.95);
  bldg(k, x + 0.6, y + 0.12, 0.24, 0.18, 0.13, C.clap, '#7a3a2e', 'a', { door: 0.5, pitch: 0.06 });
  k.box(AXIS, x + 0.65, y + 0.17, 0.13, 0.03, 0.03, 0.1, C.brick);
  // haystacks and a tin bin with growth
  if (lv >= 2) {
    k.key(x + y + 0.95);
    k.pyramid(AXIS, x + 0.5, y + 0.34, 0, 0.1, 0.1, 0.1, '#d8b75a');
  }
  if (lv >= 3) {
    k.key(x + y + 0.82);
    vcyl(k, x + 0.4, y + 0.42, 0, 0.045, 0.12, '#a8a8a0');
    cone(k, x + 0.4, y + 0.42, 0.12, 0.05, 0.04, '#8c8c86');
  }
  if (lv >= 4) {
    k.key(x + y + 1.16);
    k.pyramid(AXIS, x + 0.66, y + 0.38, 0, 0.1, 0.1, 0.09, '#d0ad52');
  }
};

const cattleRanch: Draw = (k, x, y, lv) => {
  yard(k, x, y, C.pasture);
  k.key(x + y + 0.01);
  k.flat(x + 0.1, y + 0.5, 0.8, 0.42, 0.003, '#a58a62');
  // red barn with X-braced doors, a hay loft door and a cupola
  k.key(x + y + 0.5);
  k.box(AXIS, x + 0.08, y + 0.1, 0, 0.4, 0.28, 0.18, C.barn);
  const fy = y + 0.381;
  k.pane(AXIS, fy, x + 0.2, x + 0.34, 0, 0.13, '#6b2219');
  k.poly([[x + 0.2, fy + 0.001, 0], [x + 0.21, fy + 0.001, 0], [x + 0.34, fy + 0.001, 0.12], [x + 0.33, fy + 0.001, 0.13]], '#f1e6d0');
  k.poly([[x + 0.33, fy + 0.001, 0], [x + 0.34, fy + 0.001, 0], [x + 0.21, fy + 0.001, 0.13], [x + 0.2, fy + 0.001, 0.12]], '#f1e6d0');
  k.pane(AXIS, fy + 0.002, x + 0.268, x + 0.272, 0, 0.13, '#f1e6d0');
  k.paneEnd(AXIS, x + 0.481, y + 0.19, y + 0.29, 0.12, 0.17, '#6b2219');
  k.gable(AXIS, x + 0.08, y + 0.1, 0.18, 0.4, 0.28, 0.12, C.barnRoof, C.barn, 'a', 0.02);
  k.key(x + y + 0.53);
  k.box(AXIS, x + 0.25, y + 0.21, 0.27, 0.06, 0.06, 0.05, '#efe6d2');
  k.pyramid(AXIS, x + 0.245, y + 0.205, 0.32, 0.07, 0.07, 0.04, C.barnRoof);
  // farmhouse
  k.key(x + y + 0.84);
  bldg(k, x + 0.62, y + 0.12, 0.22, 0.17, 0.12, C.clap, C.shingle, 'a', { door: 0.5, pitch: 0.06 });
  k.box(AXIS, x + 0.66, y + 0.16, 0.12, 0.03, 0.03, 0.09, C.brick);
  if (lv >= 2) {
    k.key(x + y + 0.92);
    k.pyramid(AXIS, x + 0.5, y + 0.33, 0, 0.1, 0.1, 0.1, '#d8b75a');
  }
  // the pen: back rails, cattle, then the front rails (each bay sorts on its own)
  fence(k, x + 0.1, y + 0.5, x + 0.9, y + 0.5);
  fence(k, x + 0.1, y + 0.5, x + 0.1, y + 0.92);
  fence(k, x + 0.9, y + 0.5, x + 0.9, y + 0.92);
  fence(k, x + 0.1, y + 0.92, x + 0.9, y + 0.92);
  k.key(x + y + 1.3);
  k.box(AXIS, x + 0.15, y + 0.56, 0, 0.12, 0.04, 0.03, '#7a5a3c');
  k.flat(x + 0.155, y + 0.565, 0.11, 0.03, 0.031, C.water);
  const herd: [number, number, number, boolean][] = [
    [0.4, 0.62, 0, true],
    [0.62, 0.7, 1, false],
    [0.8, 0.62, 2, true],
    [0.3, 0.8, 1, true],
    [0.56, 0.86, 0, true],
    [0.8, 0.82, 0, false],
    [0.2, 0.7, 2, false],
  ];
  for (const [cx, cy, c, ax] of herd.slice(0, 2 + lv)) cow(k, x + cx, y + cy, COW[c], ax);
};

const oilWell: Draw = (k, x, y, lv) => {
  yard(k, x, y, '#6b5442');
  k.key(x + y + 0.01);
  k.ellipse(x + 0.45, y + 0.45, 0.003, 12, 5, '#2a211b', 0.8);
  k.ellipse(x + 0.7, y + 0.35, 0.003, 7, 3, '#2a211b', 0.7);
  // derricks
  const spots: [number, number, number][] = [
    [0.24, 0.24, 0.55],
    [0.66, 0.22, 0.5],
    [0.24, 0.66, 0.48],
  ];
  const n = lv >= 3 ? 3 : 2;
  for (let i = 0; i < n; i++) {
    const [u, v, h] = spots[i];
    derrick(k, x + u, y + v, h);
    // engine shed at the derrick's foot
    k.key(x + u + y + v + 0.12);
    bldg(k, x + u + 0.08, y + v - 0.03, 0.12, 0.09, 0.06, '#8a6a48', C.shingle, 'a', { noWin: true });
    k.box(AXIS, x + u + 0.16, y + v - 0.01, 0.06, 0.015, 0.015, 0.08, '#3a3a40');
  }
  // wooden storage tanks with iron hoops
  const tank = (u: number, v: number, r: number, h: number): void => {
    k.key(x + u + y + v);
    vcyl(k, x + u, y + v, 0, r, h, '#7a5a3c', '#5c4430');
    for (const z of [0.03, h - 0.03]) {
      for (let i = 0; i < 12; i++) {
        const t0 = (i / 12) * Math.PI * 2;
        const t1 = ((i + 1) / 12) * Math.PI * 2;
        if (!seen(Math.cos((t0 + t1) / 2), Math.sin((t0 + t1) / 2))) continue;
        k.poly(
          [
            [x + u + Math.cos(t0) * (r + 0.001), y + v + Math.sin(t0) * (r + 0.001), z],
            [x + u + Math.cos(t1) * (r + 0.001), y + v + Math.sin(t1) * (r + 0.001), z],
            [x + u + Math.cos(t1) * (r + 0.001), y + v + Math.sin(t1) * (r + 0.001), z + 0.008],
            [x + u + Math.cos(t0) * (r + 0.001), y + v + Math.sin(t0) * (r + 0.001), z + 0.008],
          ],
          '#3a3a3e',
        );
      }
    }
  };
  tank(0.72, 0.7, 0.13, 0.14);
  if (lv >= 4) tank(0.48, 0.86, 0.08, 0.1);
  // a pipe from the wells to the tank
  k.key(x + y + 1.0);
  beam(k, [x + 0.3, y + 0.7, 0.01], [x + 0.6, y + 0.7, 0.01], 1.5, '#3a3a3e');
};

const steelMill: Draw = (k, x, y, lv) => {
  yard(k, x, y, '#4a4440');
  // a row of tall brick stacks behind the sheds
  const ns = Math.min(4, 2 + Math.floor(lv / 2));
  const us = ns === 2 ? [0.3, 0.62] : ns === 3 ? [0.2, 0.45, 0.7] : [0.14, 0.34, 0.54, 0.74];
  us.forEach((u, i) => {
    k.key(x + y + 0.2 + i * 0.01);
    stack(k, x + u, y + 0.07, 0.055, 0.66 - i * 0.03);
  });
  // the main shed with a monitor (clerestory) roof
  const X = x + 0.08;
  const Y = y + 0.18;
  const w = 0.84;
  const d = 0.32;
  const h = 0.2;
  k.key(x + y + 0.85);
  k.box(AXIS, X, Y, 0, w, d, h, '#7b6f66');
  for (let i = 0; i < 9; i++) {
    const m = X + 0.05 + i * 0.093;
    if (i === 4) continue;
    k.pane(AXIS, Y + d + 0.001, m - 0.018, m + 0.018, 0.1, 0.17, '#2e3640');
  }
  for (let i = 0; i < 3; i++) {
    const m = Y + 0.06 + i * 0.1;
    k.paneEnd(AXIS, X + w + 0.001, m - 0.018, m + 0.018, 0.1, 0.17, '#262d35');
  }
  k.pane(AXIS, Y + d + 0.002, X + w / 2 - 0.05, X + w / 2 + 0.05, 0, 0.13, C.dark);
  k.pane(AXIS, Y + d + 0.003, X + w / 2 - 0.04, X + w / 2 + 0.04, 0, 0.06, '#ff9a2e');
  k.gable(AXIS, X, Y, h, w, d, 0.1, C.roofIron, '#7b6f66', 'a', 0.015);
  k.key(x + y + 0.86);
  k.box(AXIS, X + 0.06, Y + d / 2 - 0.05, h + 0.05, w - 0.12, 0.1, 0.07, '#3f454f');
  k.pane(AXIS, Y + d / 2 + 0.051, X + 0.07, X + w - 0.07, h + 0.075, h + 0.105, '#2a3038');
  k.gable(AXIS, X + 0.06, Y + d / 2 - 0.05, h + 0.12, w - 0.12, 0.1, 0.04, C.roofIron, '#3f454f', 'a', 0.012);
  // rolling-mill shed in front
  k.key(x + y + 1.05);
  bldg(k, x + 0.08, y + 0.6, 0.46, 0.3, 0.13, '#8a6e5a', C.roofIron, 'a', { door: 0.3, glow: true, doorW: 0.07, rh: 0.08, pitch: 0.09 });
  // the blast furnace with its glowing throat, and a hot-blast stove
  k.key(x + y + 1.42);
  k.frustum(AXIS, x + 0.64, y + 0.58, 0, 0.26, 0.28, 0.34, 0.06, '#9e9384');
  k.flat(x + 0.71, y + 0.65, 0.12, 0.14, 0.341, '#3a2a22');
  k.flat(x + 0.74, y + 0.68, 0.06, 0.08, 0.342, C.glow);
  k.pane(AXIS, y + 0.861, x + 0.72, x + 0.8, 0, 0.06, '#ff9a2e');
  if (lv >= 3) {
    k.key(x + y + 1.0);
    k.pyramid(AXIS, x + 0.56, y + 0.88, 0, 0.14, 0.08, 0.05, '#6a5a50');
  }
};

const factory: Draw = (k, x, y, lv) => {
  yard(k, x, y, '#a89a84');
  k.key(x + y + 0.3);
  stack(k, x + 0.8, y + 0.07, 0.06, 0.64);
  if (lv >= 5) stack(k, x + 0.12, y + 0.06, 0.05, 0.56);
  // the long brick mill, three storeys, with a stair-and-bell tower on its front
  k.key(x + y + 0.78);
  bldg(k, x + 0.08, y + 0.15, 0.8, 0.28, 0.3, C.brick, C.slate, 'a', { floors: 3, pitch: 0.06, rh: 0.08 });
  k.key(x + y + 0.98);
  k.box(AXIS, x + 0.42, y + 0.43, 0, 0.1, 0.08, 0.4, shade(C.brick, 0.95));
  k.pane(AXIS, y + 0.511, x + 0.45, x + 0.49, 0, 0.08, C.door);
  for (const z of [0.13, 0.23, 0.33]) k.pane(AXIS, y + 0.511, x + 0.455, x + 0.485, z, z + 0.04, C.glass);
  k.box(AXIS, x + 0.43, y + 0.44, 0.4, 0.08, 0.06, 0.05, '#efe6d2');
  k.pane(AXIS, y + 0.501, x + 0.45, x + 0.49, 0.41, 0.44, '#3a3a40');
  k.pyramid(AXIS, x + 0.42, y + 0.43, 0.45, 0.1, 0.08, 0.1, C.slate);
  // single-storey weave shed with a ridge-and-furrow roof
  const bays = Math.min(7, 3 + lv);
  const X0 = x + 0.1;
  const Y0 = y + 0.6;
  k.key(x + y + 1.2);
  k.box(AXIS, X0, Y0, 0, bays * 0.11, 0.3, 0.08, C.brick);
  for (let i = 0; i < bays; i++) k.pane(AXIS, Y0 + 0.301, X0 + i * 0.11 + 0.03, X0 + i * 0.11 + 0.08, 0.025, 0.06, C.glass);
  for (let i = 0; i < bays; i++) {
    k.key(x + y + 1.21 + i * 0.001);
    k.gable(AXIS, X0 + i * 0.11, Y0, 0.08, 0.11, 0.3, 0.05, C.slate, C.brick, 'b', 0.005);
  }
};

const foodPlant: Draw = (k, x, y, lv) => {
  yard(k, x, y, '#b8a98c');
  // water tower at the back right
  const tx = x + 0.8;
  const ty = y + 0.16;
  k.key(x + y + 0.5);
  for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(AXIS, tx + sx * 0.05 - 0.007, ty + sy * 0.05 - 0.007, 0, 0.014, 0.014, 0.22, C.post);
  beam(k, [tx - 0.05, ty + 0.05, 0.02], [tx + 0.05, ty + 0.05, 0.18], 1, C.post);
  beam(k, [tx + 0.05, ty - 0.05, 0.02], [tx + 0.05, ty + 0.05, 0.18], 1, C.post);
  vcyl(k, tx, ty, 0.22, 0.075, 0.1, '#8a6340', '#6e5236');
  cone(k, tx, ty, 0.32, 0.085, 0.06, C.shingle);
  // brick packing house with a cream sign band
  k.key(x + y + 0.7);
  bldg(k, x + 0.08, y + 0.12, 0.48, 0.32, 0.22, C.brick, C.slate, 'a', { floors: 2, door: 0.7, doorW: 0.07, pitch: 0.07, rh: 0.1 });
  k.pane(AXIS, y + 0.442, x + 0.1, x + 0.54, 0.185, 0.21, C.cream);
  k.box(AXIS, x + 0.18, y + 0.2, 0.3, 0.035, 0.035, 0.1, C.brick);
  // white ice house / cold store
  k.key(x + y + 1.0);
  bldg(k, x + 0.6, y + 0.32, 0.3, 0.22, 0.14, C.clap, '#7a3a2e', 'b', { door: 0.4, noWin: true, rh: 0.08 });
  if (lv >= 4) {
    k.key(x + y + 1.62);
    bldg(k, x + 0.7, y + 0.66, 0.16, 0.14, 0.1, C.brick, C.slate, 'a', { noWin: true, door: 0.5, doorW: 0.04 });
    k.box(AXIS, x + 0.76, y + 0.71, 0.1, 0.03, 0.03, 0.08, C.brickDark);
  }
  // the stock pen
  fence(k, x + 0.1, y + 0.58, x + 0.6, y + 0.58);
  fence(k, x + 0.1, y + 0.58, x + 0.1, y + 0.92);
  fence(k, x + 0.6, y + 0.58, x + 0.6, y + 0.92);
  fence(k, x + 0.1, y + 0.92, x + 0.6, y + 0.92);
  const herd: [number, number, string, boolean][] = [
    [0.25, 0.68, COW[0], true],
    [0.45, 0.75, COW[1], false],
    [0.3, 0.84, '#d9a38f', true],
    [0.48, 0.86, '#d9a38f', true],
    [0.2, 0.78, COW[2], false],
  ];
  for (const [cx, cy, c, ax] of herd.slice(0, 2 + Math.min(3, lv))) cow(k, x + cx, y + cy, c, ax);
};

const paperMill: Draw = (k, x, y, lv) => {
  yard(k, x, y, '#a39a88');
  // mill pond with its bank, and the race to the mill
  k.key(x + y + 0.01);
  k.flat(x + 0.05, y + 0.55, 0.43, 0.4, 0.003, C.bank);
  k.flat(x + 0.07, y + 0.57, 0.39, 0.36, 0.004, C.water);
  k.flat(x + 0.2, y + 0.44, 0.06, 0.14, 0.004, C.water);
  for (const [a, b] of [[0.12, 0.65], [0.28, 0.8], [0.16, 0.86]]) k.flat(x + a, y + b, 0.1, 0.012, 0.005, C.waterHi);
  // tall stack
  k.key(x + y + 0.3);
  stack(k, x + 0.72, y + 0.07, 0.055, 0.62);
  // stone mill, two storeys
  k.key(x + y + 0.7);
  bldg(k, x + 0.1, y + 0.14, 0.54, 0.3, 0.24, C.stone, C.slate, 'a', { floors: 2, door: 0.65, pitch: 0.07, rh: 0.1 });
  // wood for pulp
  if (lv >= 2) {
    const f = new Frame(0, 0, 0, 1);
    const rows = lv >= 4 ? 3 : 2;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < 4 - j; i++) {
        const xx = x + 0.7 + 0.03 + i * 0.06 + j * 0.03;
        const z = 0.028 + j * 0.05;
        k.key(xx + y + 0.34 + 3 * z);
        hprism(k, new Frame(xx, 0, f.ux, f.uy), y + 0.2, y + 0.48, 0, z, 0.028, 6, C.bark, C.logEnd, Math.PI / 6);
      }
    }
  }
  // pulp shed
  k.key(x + y + 1.4);
  bldg(k, x + 0.56, y + 0.58, 0.32, 0.3, 0.12, C.timber, C.shingle, 'b', { door: 0.5, doorW: 0.08, noWin: true, rh: 0.09 });
};

const refinery: Draw = (k, x, y, lv) => {
  yard(k, x, y, '#6f6457');
  k.key(x + y + 0.01);
  k.ellipse(x + 0.55, y + 0.55, 0.003, 10, 4, '#3a322a', 0.6);
  k.key(x + y + 0.3);
  stack(k, x + 0.62, y + 0.06, 0.05, 0.46);
  // brick office
  k.key(x + y + 0.4);
  bldg(k, x + 0.08, y + 0.1, 0.2, 0.18, 0.12, C.brick, C.slate, 'b', { door: 0.5, pitch: 0.07 });
  // still bench: horizontal iron stills set in brick
  k.key(x + y + 0.5);
  k.box(AXIS, x + 0.34, y + 0.14, 0, 0.36, 0.18, 0.06, C.brick);
  k.pane(AXIS, y + 0.321, x + 0.38, x + 0.42, 0.01, 0.04, C.glow);
  k.pane(AXIS, y + 0.321, x + 0.6, x + 0.64, 0.01, 0.04, C.glow);
  const fy = new Frame(0, 0, 0, 1);
  for (const sx of [0.4, 0.52, 0.64]) {
    k.key(x + sx + y + 0.23 + 0.2);
    hprism(k, new Frame(x + sx, 0, fy.ux, fy.uy), y + 0.15, y + 0.31, 0, 0.105, 0.045, 10, C.iron);
  }
  // fractionating column with a platform
  k.key(x + y + 1.06);
  vcyl(k, x + 0.82, y + 0.24, 0, 0.04, 0.5, '#4a4d52');
  cone(k, x + 0.82, y + 0.24, 0.5, 0.045, 0.04, '#3a3d42');
  k.box(AXIS, x + 0.76, y + 0.18, 0.3, 0.12, 0.12, 0.01, '#3a3a3e');
  beam(k, [x + 0.8, y + 0.26, 0.42], [x + 0.66, y + 0.24, 0.15], 0.8, '#3a3a3e');
  // pipe run and tanks
  k.key(x + y + 0.6);
  k.box(AXIS, x + 0.18, y + 0.44, 0.02, 0.52, 0.014, 0.014, '#3f4146');
  const spots: [number, number][] = [
    [0.22, 0.62],
    [0.76, 0.62],
    [0.5, 0.82],
    [0.82, 0.86],
  ];
  const n = Math.min(4, 2 + Math.floor(lv / 2));
  for (let i = 0; i < n; i++) {
    const [u, v] = spots[i];
    k.key(x + u + y + v);
    vcyl(k, x + u, y + v, 0, 0.1, 0.12, '#5e5a55', '#4a4642');
    cone(k, x + u, y + v, 0.12, 0.1, 0.025, '#6a6560');
    k.pane(AXIS, y + v + 0.1, x + u - 0.005, x + u + 0.005, 0, 0.12, '#3a3632');
  }
};

const DRAW: Record<IndustryKind, Draw> = {
  coalMine,
  loggingCamp,
  grainFarm,
  cattleRanch,
  oilWell,
  steelMill,
  factory,
  foodPlant,
  paperMill,
  refinery,
};

/**
 * Draws one industry on tile (x, y) (tile corner at x,y; centre at x+0.5,y+0.5). level is 1..5:
 * bigger levels add a bit more (an extra shed, a second stack, a bigger heap) without leaving the tile.
 * Sets its own sort keys (between x + y and x + y + 2) with auto mode off, and restores k.auto after.
 */
export function drawIndustry(k: Kit, kind: IndustryKind, x: number, y: number, level: number): void {
  const prev = k.auto;
  k.auto = false;
  DRAW[kind](k, x, y, Math.max(1, Math.min(5, Math.round(level))));
  k.auto = prev;
}

// ---------- freight cars ----------

const W4: [number, number][] = [
  [-0.2, 0.03],
  [-0.12, 0.03],
  [0.12, 0.03],
  [0.2, 0.03],
];

/** Runs fn with a fixed sort key (auto mode off), then goes back to auto. */
function fixed(k: Kit, key: number, fn: () => void): void {
  k.auto = false;
  k.key(key);
  fn();
  k.auto = true;
}

function flatDeck(k: Kit, f: Frame): void {
  k.box(f, -0.26, -0.075, 0.03, 0.52, 0.15, 0.025, '#6d5236', { top: '#8a6a48' });
  if (f.side) k.pane(f, f.side * 0.076, -0.26, 0.26, 0.03, 0.04, C.under);
}

interface BoxCarLook {
  body: string;
  roof: string;
  door: string;
  h?: number;
}

function boxCar(k: Kit, f: Frame, look: BoxCarLook, loaded: boolean, extra?: () => void): void {
  const h = look.h ?? 0.13;
  k.box(f, -0.26, -0.075, 0.03, 0.52, 0.15, h, look.body);
  const s = f.side;
  if (s) {
    for (let i = 1; i < 8; i++) {
      const a = -0.26 + i * 0.065;
      if (Math.abs(a) < 0.07) continue;
      k.pane(f, s * 0.0755, a - 0.002, a + 0.002, 0.03, 0.03 + h, shade(look.body, 0.85));
    }
    if (loaded) {
      k.pane(f, s * 0.076, -0.06, 0.06, 0.04, 0.03 + h - 0.01, look.door);
      k.pane(f, s * 0.077, -0.002, 0.002, 0.04, 0.03 + h - 0.01, shade(look.door, 0.75));
    } else {
      // door slid back, showing the empty, dark car
      k.pane(f, s * 0.076, -0.06, 0.06, 0.04, 0.03 + h - 0.01, '#1e1a17');
      k.pane(f, s * 0.077, 0.03, 0.15, 0.04, 0.03 + h - 0.01, look.door);
    }
  }
  extra?.();
  k.box(f, -0.27, -0.085, 0.03 + h, 0.54, 0.17, 0.014, look.roof);
  k.box(f, -0.25, -0.014, 0.044 + h, 0.5, 0.028, 0.006, '#6b5a48');
}

/**
 * Draws one freight car centred at the frame origin, facing along the frame's +a axis, for a cargo that
 * is NOT passengers or mail. loaded=false draws it empty (no coal heap, no logs, etc.).
 * Draws in auto mode (turned on here and left on), the same as the coaches in art.ts.
 */
export function drawFreightCar(k: Kit, f: Frame, cargo: CargoId, loaded: boolean): void {
  k.auto = true;
  const s = f.side;
  switch (cargo) {
    case 'coal': {
      k.box(f, -0.25, -0.065, 0.025, 0.5, 0.13, 0.012, C.under);
      k.box(f, -0.26, -0.075, 0.037, 0.52, 0.15, 0.1, '#6a6b72', { top: loaded ? '#1c1c1e' : '#45464c' });
      if (s) for (const a of [-0.19, -0.1, 0, 0.1, 0.19]) k.pane(f, s * 0.076, a - 0.006, a + 0.006, 0.037, 0.137, '#4a4b51');
      if (f.end) k.paneEnd(f, f.end * 0.261, -0.006, 0.006, 0.037, 0.137, '#4a4b51');
      if (loaded) {
        // two heaped mounds of coal standing proud of the sides
        for (const a of [-0.25, 0.005]) k.frustum(f, a, -0.07, 0.137, 0.245, 0.14, 0.045, 0.06, '#1f1f22');
      }
      break;
    }
    case 'steel': {
      flatDeck(k, f);
      // stake pockets
      if (s) for (const a of [-0.2, -0.07, 0.07, 0.2]) k.pane(f, s * 0.077, a - 0.006, a + 0.006, 0.035, 0.05, C.under);
      if (loaded) {
        for (const b of [-0.05, 0, 0.05]) k.box(f, -0.23, b - 0.018, 0.055, 0.46, 0.036, 0.022, '#7d848d', { top: '#a6adb6' });
        for (const b of [-0.025, 0.025]) k.box(f, -0.21, b - 0.018, 0.077, 0.42, 0.036, 0.022, '#7d848d', { top: '#b3bac2' });
      }
      break;
    }
    case 'goods':
      boxCar(k, f, { body: '#9a5a32', roof: '#5a4535', door: '#7e4626' }, loaded);
      break;
    case 'paper':
      boxCar(k, f, { body: '#3f5e45', roof: '#3a3a40', door: '#30493a' }, loaded, () => {
        if (s) k.pane(f, s * 0.0765, -0.24, -0.08, 0.13, 0.145, C.cream);
      });
      break;
    case 'grain':
      boxCar(k, f, { body: '#c9a14a', roof: '#5a4535', door: '#a9823a', h: 0.12 }, loaded, () => {
        if (s) k.pane(f, s * 0.0765, 0.09, 0.24, 0.12, 0.135, '#7a5a2a');
      });
      break;
    case 'food': {
      boxCar(k, f, { body: '#ece3cc', roof: '#3a3a40', door: '#d6cbb0' }, loaded, () => {
        if (s) k.pane(f, s * 0.0765, -0.24, 0.24, 0.035, 0.045, '#3a3a40');
      });
      // ice hatches at both ends of the roof
      for (const a of [-0.24, 0.19]) k.box(f, a, -0.05, 0.174, 0.05, 0.1, 0.008, '#2e2e33');
      break;
    }
    case 'livestock': {
      const body = '#9a6a42';
      k.box(f, -0.26, -0.075, 0.03, 0.52, 0.15, 0.13, body);
      const inside = ['#e8e2d6', '#6b4630', '#4a3222', '#e8e2d6', '#3b2a22', '#7a4a2a'];
      const gaps = [0.05, 0.085, 0.12];
      if (s) {
        for (const [gi, z] of gaps.entries()) {
          for (let i = 0; i < 8; i++) {
            const a0 = -0.24 + i * 0.06;
            if (a0 > -0.07 && a0 < 0.05) continue;
            const col = loaded ? inside[(i + gi * 2) % inside.length] : '#1e1a17';
            k.pane(f, s * 0.076, a0, a0 + 0.055, z, z + 0.016, col);
          }
        }
        k.pane(f, s * 0.076, -0.055, 0.055, 0.035, 0.155, shade(body, 0.8));
        k.pane(f, s * 0.077, -0.055, 0.055, 0.09, 0.1, shade(body, 0.6));
      }
      if (f.end) for (const z of gaps) k.paneEnd(f, f.end * 0.261, -0.06, 0.06, z, z + 0.016, loaded ? '#5a3d2a' : '#1e1a17');
      k.box(f, -0.27, -0.085, 0.16, 0.54, 0.17, 0.014, '#5a4535');
      break;
    }
    case 'wood': {
      flatDeck(k, f);
      const stakes = (near: boolean): void => {
        for (const a of [-0.2, -0.07, 0.07, 0.2]) {
          for (const b of [-0.066, 0.066]) {
            const isNear = s !== 0 ? Math.sign(b) === s : f.end !== 0 ? a * f.end > 0 : true;
            if (isNear !== near) continue;
            k.box(f, a - 0.006, b - 0.006, 0.055, 0.012, 0.012, 0.08, '#4a3628');
          }
        }
      };
      fixed(k, 0.2, () => stakes(false));
      if (loaded) {
        for (const b of [-0.042, 0, 0.042]) hprism(k, f, -0.24, 0.24, b, 0.076, 0.021, 6, C.bark, C.logEnd, Math.PI / 6);
        for (const b of [-0.021, 0.021]) hprism(k, f, -0.23, 0.23, b, 0.112, 0.021, 6, shade(C.bark, 1.08), C.logEnd, Math.PI / 6);
      }
      fixed(k, 50, () => stakes(true));
      break;
    }
    case 'oil':
    case 'fuel': {
      const c = cargo === 'oil' ? '#2e2e32' : '#a9aeb5';
      k.box(f, -0.26, -0.07, 0.03, 0.52, 0.14, 0.022, C.under);
      // saddles
      for (const a of [-0.17, 0.17]) k.box(f, a - 0.02, -0.05, 0.052, 0.04, 0.1, 0.012, '#3a3a40');
      hprism(k, f, -0.24, 0.24, 0, 0.115, 0.062, 12, c, shade(c, 0.8));
      // the dome on top
      const top = f.p(0, 0, 0);
      fixed(k, top[0] + top[1] + 3 * 0.177, () => {
        vcyl(k, top[0], top[1], 0.172, 0.03, 0.028, shade(c, 1.05), shade(c, 1.25), 10);
      });
      break;
    }
    default:
      // passengers and mail are drawn by art.ts; draw a plain boxcar if asked anyway
      boxCar(k, f, { body: '#9a5a32', roof: '#5a4535', door: '#7e4626' }, loaded);
  }
  wheels(k, f, W4, 0.075, '#4a4a50');
}
