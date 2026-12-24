// The ten industries in 3D, each on its 2×2 squares and growing with its level. x and z run
// from -1 to 1 over the plot; the front faces +z and +x, towards the viewer.

import * as THREE from 'three';
import type { IndustryKind } from '../cargo';
import { barnKit, siloKit } from './buildings';
import { Kit3, Tex, shadeHex } from './kit3';
import { rng } from './noise';

export interface IndustryModel {
  geo: THREE.BufferGeometry;
  /** Chimney tops, for smoke. */
  smoke: [number, number, number][];
}

const TIMBER = 0x7a5a3c;
const IRON = { metal: 0.45, rough: 0.5 };

class Plot extends Kit3 {
  smoke: [number, number, number][] = [];

  /** A tapering brick chimney with a pale band. */
  chimney(x: number, z: number, h: number, r = 0.035, color = 0x9a4e38): void {
    this.cyl(x, h / 2, z, r * 1.25, h, 'y', color, { seg: 14, r2: r * 0.8, tex: Tex.Brick, ao: 0.2 });
    this.cyl(x, h * 0.93, z, r * 0.92, 0.025, 'y', 0xd9cdb4, { seg: 14 });
    this.cyl(x, h + 0.003, z, r * 0.7, 0.012, 'y', 0x1a1614, { seg: 12 });
    this.slab(x, 0, z, r * 3.4, 0.05, r * 3.4, shadeHex(color, 0.85), { tex: Tex.Brick });
    this.smoke.push([x, h + 0.01, z]);
  }
  /** A long shed: walls, pitched roof, doors and windows on the near side. */
  shed(x: number, z: number, sx: number, sz: number, h: number, wall: number, roof: number, tex: number = Tex.Boards, roofTex: number = Tex.Corrugated): void {
    this.slab(x, 0, z, sx, h, sz, wall, { tex, ao: 0.3 });
    const along = sx >= sz ? 'x' : 'z';
    this.gable(x, h, z, sx, sz, Math.min(sx, sz) * 0.3, roof, wall, along, 0.018, { tex: roofTex });
    const n = Math.max(1, Math.round(sx / 0.13));
    for (let i = 0; i < n; i++) {
      const px = x - sx / 2 + ((i + 0.5) * sx) / n;
      if (i === (n >> 1)) this.slab(px, 0, z + sz / 2 + 0.002, 0.075, h * 0.72, 0.006, 0x3b2a1e, { tex: Tex.Planks });
      else {
        this.box(px, h * 0.58, z + sz / 2 + 0.001, 0.045, h * 0.32, 0.005, 0x26343d, { rough: 0.12 });
        this.box(px, h * 0.4, z + sz / 2 + 0.003, 0.055, 0.007, 0.008, 0xe0d8c4);
      }
    }
  }
  /** A works building with rows of windows and a saw-tooth glass roof. */
  sawtooth(x: number, z: number, sx: number, sz: number, floors: number, wall: number): void {
    const h = floors * 0.095;
    this.walls(x, 0, z, sx, h, sz, floors, 0.065, wall, Tex.WinBrick, { ao: 0.25 });
    this.box(x, h, z, sx + 0.014, 0.012, sz + 0.014, 0xcfc2a6);
    const n = Math.max(2, Math.round(sx / 0.15));
    const w = sx / n;
    for (let i = 0; i < n; i++) {
      const a = x - sx / 2 + i * w;
      this.prism([[a, h], [a + w, h], [a, h + 0.075]], z - sz / 2 + 0.01, z + sz / 2 - 0.01, 0x565d66, { tex: Tex.Slate });
      this.box(a - 0.001, h + 0.036, z, 0.004, 0.052, sz - 0.05, 0x9fc0cc, { rough: 0.08, glow: 0.05 });
    }
  }
  /** A round tank with a shallow lid and a stair. */
  tank(x: number, z: number, r: number, h: number, color = 0xdcd8cc): void {
    this.cyl(x, h / 2, z, r, h, 'y', color, { seg: 26, rough: 0.5, metal: 0.15, ao: 0.2 });
    this.cyl(x, h + r * 0.07, z, r * 1.005, r * 0.14, 'y', shadeHex(color, 0.93), { seg: 26, r2: 0.01, rough: 0.5 });
    for (const y of [0.33, 0.66]) this.cyl(x, h * y, z, r * 1.006, 0.004, 'y', shadeHex(color, 0.75), { seg: 26 });
    for (let i = 0; i < 9; i++) {
      const a = 0.3 + i * 0.16;
      this.box(x + Math.cos(a) * (r + 0.012), (h * (i + 1)) / 9, z + Math.sin(a) * (r + 0.012), 0.02, 0.004, 0.02, 0x55585c, IRON);
    }
  }
  /** Four splayed legs with cross bracing. */
  lattice(x: number, z: number, h: number, w0: number, w1: number, r: number, color: number, tiers = 4, s: { metal?: number; rough?: number } = {}): void {
    const at = (t: number, a: number, b: number): [number, number, number] => {
      const w = (w0 + (w1 - w0) * t) / 2;
      return [x + a * w, h * t, z + b * w];
    };
    const c: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (const [a, b] of c) this.bar(at(0, a, b), at(1, a, b), r, color, s);
    for (let i = 0; i < tiers; i++)
      for (let j = 0; j < 4; j++) {
        const [p, q] = [c[j], c[(j + 1) % 4]];
        const [t0, t1] = [i / tiers, (i + 1) / tiers];
        this.bar(at(t1, ...p), at(t1, ...q), r * 0.7, color, s);
        this.bar(at(t0, ...p), at(t1, ...q), r * 0.55, color, s);
        this.bar(at(t0, ...q), at(t1, ...p), r * 0.55, color, s);
      }
  }
  heap(x: number, z: number, r: number, h: number, color: number, seed: number): void {
    const q = rng(seed);
    this.cyl(x, h / 2 - 0.01, z, r, h, 'y', color, { seg: 11, r2: r * 0.12, rough: 1 });
    this.cyl(x + r * 0.45, h * 0.3, z + r * 0.3, r * 0.6, h * 0.6, 'y', color, { seg: 9, r2: r * 0.08, rough: 1 });
    for (let i = 0; i < 12; i++) {
      const a = q() * 6.28;
      const d = r * (0.5 + q() * 0.6);
      this.box(x + Math.cos(a) * d, h * Math.max(0.03, 0.9 - d / r) * 0.9, z + Math.sin(a) * d, 0.016, 0.014, 0.016, shadeHex(color, 1.1), { rough: 0.9 });
    }
  }
  logs(x: number, z: number, n: number, len: number, seed: number, yaw = 0): void {
    const q = rng(seed);
    this.at(x, 0, z, () => {
      for (let row = 0; row < n; row++)
        for (let i = 0; i < n - row; i++) {
          const pz = (i - (n - row - 1) / 2) * 0.034;
          const y = 0.017 + row * 0.029;
          const l = len * (0.93 + q() * 0.12);
          this.cyl(0, y, pz, 0.0165, l, 'x', q() < 0.5 ? 0x6a4c33 : 0x7b5a3d, { seg: 8, rough: 1 });
          for (const s of [1, -1]) this.cyl((s * l) / 2, y, pz, 0.0145, 0.003, 'x', 0xd9b483, { seg: 8 });
        }
    }, yaw);
  }
  fence(pts: [number, number][], color = 0xd9d0bd): void {
    for (let i = 0; i + 1 < pts.length; i++) {
      const [a, b] = [pts[i], pts[i + 1]];
      for (const y of [0.022, 0.04]) this.bar([a[0], y, a[1]], [b[0], y, b[1]], 0.0028, color);
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.09));
      for (let j = 0; j <= n; j++) this.slab(a[0] + ((b[0] - a[0]) * j) / n, 0, a[1] + ((b[1] - a[1]) * j) / n, 0.008, 0.05, 0.008, color);
    }
  }
  yard(color = 0x8a7352, x0 = -0.92, x1 = 0.92, z0 = -0.92, z1 = 0.92, y = 0.012): void {
    this.box((x0 + x1) / 2, y - 0.06, (z0 + z1) / 2, x1 - x0, 0.12, z1 - z0, color, { tex: Tex.Gravel, rough: 1 });
  }
  crates(x: number, z: number, n: number, seed: number): void {
    const q = rng(seed);
    for (let i = 0; i < n; i++) {
      const s = 0.034 + q() * 0.02;
      this.slab(x + (i % 4) * 0.055, i > 5 ? 0.045 : 0, z + (Math.floor(i / 4) % 2) * 0.055, s, s * 0.85, s, q() < 0.5 ? 0x9a7448 : 0x85603a, { tex: Tex.Planks });
    }
  }
  waterTower(x: number, z: number, h = 0.3): void {
    this.lattice(x, z, h, 0.15, 0.1, 0.005, 0x4a4d52, 3, IRON);
    this.cyl(x, h + 0.055, z, 0.068, 0.11, 'y', 0x8a5a3a, { seg: 16, tex: Tex.Planks });
    this.cyl(x, h + 0.13, z, 0.076, 0.045, 'y', 0x55585c, { seg: 16, r2: 0.004 });
  }
}

type Maker = (k: Plot, level: number, seed: number) => void;

const MAKERS: Record<IndustryKind, Maker> = {
  coalMine(k, level, seed) {
    k.yard(0x5d5349);
    // The headframe over the shaft, with its winding wheel.
    const frame = (x: number, z: number, h: number): void => {
      k.lattice(x, z, h, 0.26, 0.12, 0.01, level > 1 ? 0x4b4f55 : TIMBER, 4, level > 1 ? IRON : {});
      k.bar([x - 0.42, 0, z], [x - 0.02, h, z], 0.012, level > 1 ? 0x4b4f55 : TIMBER);
      for (const o of [-0.022, 0.022]) {
        const ring: [number, number, number][] = [];
        for (let i = 0; i <= 16; i++) ring.push([x + Math.cos((i / 16) * 6.2832) * 0.075, h + 0.06 + Math.sin((i / 16) * 6.2832) * 0.075, z + o]);
        k.tube(ring, 0.006, 0xa8382a, { steps: 32, seg: 6 });
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI;
          k.bar([x - Math.cos(a) * 0.072, h + 0.06 - Math.sin(a) * 0.072, z + o], [x + Math.cos(a) * 0.072, h + 0.06 + Math.sin(a) * 0.072, z + o], 0.003, 0xa8382a);
        }
      }
      k.bar([x - 0.07, h + 0.09, z], [x - 0.58, 0.14, z], 0.0025, 0x2a2a2a);
    };
    frame(0.02, -0.35, 0.62);
    k.shed(-0.62, -0.35, 0.3, 0.26, 0.17, 0x9a5038, 0x55504a, Tex.Brick);
    k.chimney(-0.62, -0.62, 0.55);
    // The screens: a tall shed on legs over the wagons, fed by a covered conveyor.
    for (const [x, z] of [[0.42, 0.12], [0.72, 0.12], [0.42, 0.36], [0.72, 0.36]]) k.slab(x, 0, z, 0.02, 0.16, 0.02, TIMBER);
    k.slab(0.57, 0.15, 0.24, 0.36, 0.2, 0.3, 0x8a6f52, { tex: Tex.Planks });
    k.gable(0.57, 0.35, 0.24, 0.36, 0.3, 0.09, 0x6a6560, 0x8a6f52, 'x', 0.02, { tex: Tex.Corrugated });
    k.bar([0.08, 0.2, -0.3], [0.45, 0.34, 0.16], 0.026, 0x7d6549, { seg: 4 });
    k.heap(-0.25, 0.3, 0.2, 0.17, 0x1e1d1f, seed);
    k.heap(-0.6, 0.55, 0.16, 0.12, 0x232224, seed + 1);
    for (let i = 0; i < 4; i++) {
      k.slab(-0.05 + i * 0.085, 0.022, 0.68, 0.062, 0.036, 0.046, 0x6a4632, { tex: Tex.Planks });
      k.cyl(-0.05 + i * 0.085, 0.058, 0.68, 0.028, 0.018, 'y', 0x1e1d1f, { seg: 7, r2: 0.012 });
    }
    for (const o of [-0.016, 0.016]) k.box(0.05, 0.014, 0.68 + o, 0.8, 0.008, 0.005, 0x8b7a6c, IRON);
    if (level > 1) {
      k.heap(0.55, 0.7, 0.18, 0.15, 0x1c1b1d, seed + 2);
      k.shed(0.62, -0.55, 0.34, 0.24, 0.13, 0x9a5038, 0x55504a, Tex.Brick);
    }
    if (level > 2) {
      frame(-0.1, -0.75, 0.5);
      k.chimney(-0.82, -0.62, 0.66);
      k.heap(-0.72, 0.15, 0.2, 0.2, 0x1e1d1f, seed + 3);
    }
  },
  loggingCamp(k, level, seed) {
    k.yard(0x7d6646);
    k.shed(-0.35, -0.4, 0.66, 0.34, 0.16, 0x9a7448, 0x6a5a48, Tex.Planks, Tex.Boards);
    // An open lean-to with the saw bench.
    for (const x of [0.12, 0.42]) for (const z of [-0.52, -0.24]) k.slab(x, 0, z, 0.018, 0.17, 0.018, TIMBER);
    k.box(0.27, 0.178, -0.38, 0.4, 0.012, 0.38, 0x6a5a48, { tex: Tex.Boards });
    k.box(0.27, 0.05, -0.38, 0.32, 0.012, 0.1, 0xb08b5a);
    k.cyl(0.27, 0.075, -0.38, 0.05, 0.004, 'z', 0xc8ccd0, { seg: 20, metal: 0.9, rough: 0.25 });
    k.logs(-0.5, 0.2, 5, 0.46, seed);
    k.logs(0.1, 0.25, 4, 0.44, seed + 1);
    k.logs(-0.42, 0.62, 4, 0.5, seed + 2, 0.12);
    const q = rng(seed + 9);
    for (let i = 0; i < 9; i++) k.cyl(0.45 + q() * 0.42, 0.018, -0.1 + q() * 0.9, 0.016 + q() * 0.008, 0.04, 'y', 0xb08b5e, { seg: 8 });
    // Stacks of sawn boards.
    for (let i = 0; i < 3 + level; i++) k.slab(0.1 + (i % 3) * 0.17, 0, 0.6 + Math.floor(i / 3) * 0.13, 0.15, 0.05 + (i % 2) * 0.02, 0.08, 0xd2aa6e, { tex: Tex.Boards });
    // A derrick crane for the logs.
    k.bar([-0.12, 0, 0.42], [-0.12, 0.42, 0.42], 0.011, TIMBER);
    k.bar([-0.12, 0.1, 0.42], [0.18, 0.4, 0.32], 0.008, TIMBER);
    k.bar([-0.12, 0.42, 0.42], [0.18, 0.4, 0.32], 0.0025, 0x3a332a);
    k.bar([0.18, 0.4, 0.32], [0.18, 0.14, 0.32], 0.0022, 0x3a332a);
    k.chimney(-0.72, -0.5, 0.34, 0.022, 0x4a4a4e);
    if (level > 1) {
      k.shed(-0.6, -0.76, 0.3, 0.22, 0.11, 0x8a6844, 0x5e6a50, Tex.Planks, Tex.Boards);
      k.logs(0.62, 0.45, 5, 0.4, seed + 3, 1.5);
    }
    if (level > 2) {
      k.shed(0.35, -0.76, 0.5, 0.2, 0.13, 0x9a7448, 0x6a5a48, Tex.Planks, Tex.Boards);
      k.logs(-0.62, 0.85, 4, 0.44, seed + 4);
    }
  },
  grainFarm(k, level) {
    // Wheat standing in strips, the farmyard at the back.
    const patch = (x0: number, x1: number, z0: number, z1: number, c: number): void => {
      const n = Math.round((x1 - x0) / 0.04);
      for (let i = 0; i < n; i++) k.box(x0 + (i + 0.5) * ((x1 - x0) / n), 0.014, (z0 + z1) / 2, 0.027, 0.05, z1 - z0, i % 2 ? c : shadeHex(c, 0.9), { rough: 1, tex: Tex.Gravel });
    };
    patch(-0.9, 0.02, 0.1, 0.9, 0xd8a83e);
    patch(0.12, 0.9, 0.3, 0.9, 0xc99a36);
    k.yard(0x9a8258, -0.85, 0.85, -0.88, 0.02);
    k.at(-0.45, 0.01, -0.42, () => { k.scale(1.35); k.merge(barnKit()); }, 0.0);
    k.at(-0.02, 0.01, -0.5, () => { k.scale(1.3); k.merge(siloKit()); });
    k.at(0.12, 0.01, -0.5, () => { k.scale(1.3); k.merge(siloKit(0xc9c4b6)); });
    k.shed(0.55, -0.55, 0.3, 0.2, 0.15, 0xe8e2d2, 0x8a3a2c, Tex.Boards, Tex.Tiles);
    k.box(0.64, 0.24, -0.58, 0.034, 0.09, 0.034, 0x9a4a34, { tex: Tex.Brick });
    k.fence([[-0.85, 0.05], [0.85, 0.05]]);
    // A cart with sacks.
    k.slab(0.3, 0.03, -0.12, 0.13, 0.014, 0.07, 0x8a5a36, { tex: Tex.Planks });
    for (const x of [0.26, 0.34]) for (const z of [-0.155, -0.085]) k.cyl(x, 0.025, z, 0.022, 0.006, 'z', 0x6a4630, { seg: 12 });
    for (let i = 0; i < 5; i++) k.ball(0.26 + (i % 3) * 0.035, 0.055 + (i > 2 ? 0.016 : 0), -0.12 + (i % 2) * 0.02, 0.018, 0.011, 0.013, 0xd9c79a, { seg: 6 });
    if (level > 1) {
      k.at(0.25, 0.01, -0.62, () => { k.scale(1.3); k.merge(siloKit(0xb0382a)); });
      k.at(-0.45, 0.01, -0.75, () => { k.scale(1.1); k.merge(barnKit(0x9a917f)); });
    }
    if (level > 2) {
      // A country grain elevator.
      k.slab(0.42, 0, -0.2, 0.2, 0.42, 0.18, 0xd8d0bc, { tex: Tex.Boards });
      k.gable(0.42, 0.42, -0.2, 0.2, 0.18, 0.06, 0x5a5f66, 0xd8d0bc, 'x', 0.015, { tex: Tex.Slate });
      k.slab(0.42, 0.46, -0.2, 0.1, 0.12, 0.1, 0xd8d0bc, { tex: Tex.Boards });
      k.gable(0.42, 0.58, -0.2, 0.1, 0.1, 0.04, 0x5a5f66, 0xd8d0bc, 'x', 0.012, { tex: Tex.Slate });
    }
  },
  cattleRanch(k, level, seed) {
    const q = rng(seed);
    k.yard(0x9a8258, -0.88, 0.2, -0.88, -0.05);
    k.at(-0.5, 0.01, -0.5, () => { k.scale(1.35); k.merge(barnKit(0x8e3a24)); });
    k.shed(0.0, -0.62, 0.28, 0.2, 0.14, 0xe4dcc8, 0x5c6470, Tex.Boards, Tex.Tiles);
    const pen = (x0: number, z0: number, x1: number, z1: number): void => k.fence([[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]], 0xb59a72);
    pen(-0.88, 0.02, -0.02, 0.88);
    pen(0.05, -0.02, 0.88, 0.88);
    if (level > 1) pen(0.3, -0.88, 0.88, -0.12);
    const cow = (x: number, z: number, yaw: number, c: number, spots: boolean): unknown => k.at(x, 0, z, () => {
      k.box(0, 0.036, 0, 0.05, 0.022, 0.021, c, { rough: 0.9 });
      if (spots) for (const s of [-0.012, 0.012]) k.box(s, 0.038, 0, 0.012, 0.016, 0.0218, 0xf0ece2);
      k.box(0.032, 0.046, 0, 0.018, 0.014, 0.012, c, { rough: 0.9 });
      k.box(0.041, 0.042, 0, 0.006, 0.008, 0.01, 0xd9b8a0);
      for (const [a, b] of [[-0.02, -0.007], [-0.02, 0.007], [0.018, -0.007], [0.018, 0.007]]) k.slab(a, 0, b, 0.005, 0.027, 0.005, shadeHex(c, 0.8));
    }, yaw);
    const herd = (x0: number, z0: number, x1: number, z1: number, n: number): void => {
      for (let i = 0; i < n; i++) {
        const c = [0x6e3f26, 0x8a5230, 0x2c2826, 0xb98a5a][Math.floor(q() * 4)];
        cow(x0 + 0.06 + q() * (x1 - x0 - 0.12), z0 + 0.06 + q() * (z1 - z0 - 0.12), q() * 6.28, c, q() < 0.35);
      }
    };
    herd(-0.88, 0.02, -0.02, 0.88, 7 + level * 3);
    herd(0.05, 0.2, 0.88, 0.88, 6 + level * 3);
    if (level > 1) herd(0.3, -0.88, 0.88, -0.12, 6 + level * 2);
    k.slab(-0.45, 0, 0.12, 0.2, 0.024, 0.04, 0x7a6a58, { tex: Tex.Planks });
    k.box(-0.45, 0.022, 0.12, 0.18, 0.004, 0.026, 0x3c6a7a, { rough: 0.1 });
    // A water windmill on a lattice.
    k.lattice(0.14, -0.3, 0.38, 0.12, 0.03, 0.004, 0x8a8f94, 4, IRON);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * 6.283;
      k.tris([[[0.14, 0.4, -0.28], [0.14 + Math.cos(a) * 0.07, 0.4 + Math.sin(a) * 0.07, -0.282], [0.14 + Math.cos(a + 0.32) * 0.07, 0.4 + Math.sin(a + 0.32) * 0.07, -0.276]]], 0xd8dadc, { rough: 0.4 });
    }
    k.quad([0.14, 0.39, -0.32], [0.14, 0.39, -0.4], [0.14, 0.43, -0.41], [0.14, 0.41, -0.32], 0xa8382a);
    if (level > 2) k.at(-0.12, 0.01, -0.34, () => { k.scale(1.2); k.merge(siloKit()); });
  },
  oilWell(k, level, seed) {
    k.yard(0x7a6a50);
    const spots: [number, number][] = [[-0.5, -0.5], [0.35, -0.55], [-0.05, 0.02], [-0.62, 0.35], [0.62, 0.05], [0.1, -0.85]];
    const n = 2 + level;
    for (let i = 0; i < n; i++) {
      const [x, z] = spots[i];
      const h = 0.56 + ((seed + i) % 3) * 0.06;
      k.lattice(x, z, h, 0.22, 0.05, 0.0065, 0x7d6043, 6);
      k.slab(x, h, z, 0.07, 0.03, 0.07, 0x7d6043, { tex: Tex.Planks });
      k.slab(x + 0.17, 0, z, 0.16, 0.09, 0.13, 0x8a7050, { tex: Tex.Planks });
      k.gable(x + 0.17, 0.09, z, 0.16, 0.13, 0.04, 0x5a5a5a, 0x8a7050, 'x', 0.01, { tex: Tex.Corrugated });
      // The walking beam.
      k.slab(x + 0.05, 0, z + 0.07, 0.014, 0.12, 0.014, TIMBER);
      k.bar([x - 0.04, 0.1, z + 0.07], [x + 0.15, 0.15, z + 0.07], 0.009, TIMBER);
      k.cyl(x, 0.012, z, 0.07, 0.012, 'y', 0x1b1714, { seg: 12, rough: 0.2 });
    }
    k.tank(0.3, 0.58, 0.13, 0.13, 0x8f4a34);
    k.tank(0.64, 0.55, 0.14, 0.15);
    if (level > 1) k.tank(-0.1, 0.66, 0.14, 0.14);
    if (level > 2) k.tank(-0.45, 0.72, 0.14, 0.17);
    k.bar([-0.5, 0.03, -0.3], [0.3, 0.03, 0.45], 0.008, 0x4a4d52, IRON);
    k.bar([0.35, 0.03, -0.4], [0.62, 0.03, 0.42], 0.008, 0x4a4d52, IRON);
    const q = rng(seed);
    for (let i = 0; i < 9; i++) k.cyl(0.05 + q() * 0.22, 0.022, 0.8 + q() * 0.1, 0.014, 0.04, 'y', i % 2 ? 0x3a5a7a : 0x7a5030, { seg: 10 });
  },
  steelMill(k, level, seed) {
    k.yard(0x5f5852);
    k.shed(-0.32, 0.3, 1.0, 0.42, 0.26, 0x7d4a38, 0x4d5157, Tex.Brick);
    k.slab(-0.32, 0.36, 0.3, 0.8, 0.05, 0.1, 0x3f4348, { tex: Tex.Corrugated });
    for (let i = 0; i < 3; i++) k.slab(-0.62 + i * 0.3, 0.02, 0.513, 0.1, 0.13, 0.006, 0xff8a2a, { glow: 1.1 });
    const furnace = (x: number, z: number, s: number): void => {
      k.at(x, 0, z, () => {
        k.scale(s);
        k.lathe([[0.11, 0], [0.12, 0.05], [0.13, 0.12], [0.105, 0.26], [0.075, 0.46], [0.08, 0.5], [0.05, 0.53], [0.05, 0.6]], 0, 0, 0, 0x6a3f30, { rough: 0.6, metal: 0.3, seg: 20 });
        for (const y of [0.06, 0.14, 0.24, 0.36, 0.47]) k.cyl(0, y, 0, 0.142 - y * 0.12, 0.01, 'y', 0x3a3a3e, { seg: 20, ...IRON });
        k.cyl(0.13, 0.03, 0.04, 0.02, 0.03, 'y', 0xffa040, { seg: 8, glow: 1.2 });
        k.tube([[0, 0.6, 0], [0.02, 0.68, 0], [0.12, 0.66, 0.02], [0.2, 0.36, 0.05], [0.22, 0.05, 0.05]], 0.02, 0x55504e, { ...IRON, steps: 16, seg: 8 });
        for (const o of [0.33, 0.46]) {
          k.cyl(o, 0.17, 0, 0.052, 0.34, 'y', 0x7a5548, { seg: 16, rough: 0.6, metal: 0.25 });
          k.dome(o, 0.34, 0, 0.052, 0.045, 0.052, 0x7a5548, { seg: 16, rough: 0.6, metal: 0.25 });
        }
        k.bar([-0.42, 0.02, 0], [-0.03, 0.56, 0], 0.013, 0x4a4d52, IRON);
        k.lattice(-0.02, 0, 0.64, 0.24, 0.12, 0.005, 0x3a3c40, 4, IRON);
      });
      k.smoke.push([x, 0.62 * s, z]);
    };
    furnace(-0.35, -0.42, 1.15);
    if (level > 1) furnace(0.35, -0.5, 1.15);
    k.chimney(0.42, 0.1, 0.85, 0.04);
    k.chimney(0.42, 0.3, 0.85, 0.04);
    if (level > 1) k.chimney(0.42, 0.5, 0.95, 0.04);
    k.heap(-0.7, -0.75, 0.17, 0.14, 0x7a3b28, seed);
    k.heap(0.7, 0.7, 0.18, 0.14, 0x1e1d1f, seed + 1);
    for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) k.box(-0.7 + i * 0.045, 0.02 + j * 0.02, 0.72, 0.018, 0.014, 0.34, 0x8d9299, { metal: 0.7, rough: 0.4 });
    if (level > 2) {
      k.shed(0.7, -0.02, 0.34, 0.62, 0.2, 0x7d4a38, 0x4d5157, Tex.Brick);
      k.chimney(0.86, -0.5, 1.0, 0.04);
      k.waterTower(-0.8, -0.35);
    }
  },
  factory(k, level, seed) {
    k.yard(0x8a8276);
    k.sawtooth(-0.25, 0.22, 1.05, 0.46, 2, 0x9c4e36);
    k.walls(-0.45, 0, -0.38, 0.62, 0.36, 0.3, 4, 0.062, 0xa8573c, Tex.WinBrick, { ao: 0.25 });
    k.box(-0.45, 0.365, -0.38, 0.65, 0.018, 0.33, 0xd6caae);
    k.box(-0.45, 0.378, -0.38, 0.58, 0.004, 0.26, 0x5c5850);
    k.waterTower(-0.6, -0.4, 0.44);
    k.chimney(0.08, -0.35, 0.82, 0.045);
    k.slab(0.02, 0, 0.455, 0.12, 0.12, 0.008, 0x35503f, { tex: Tex.Planks });
    k.slab(-0.5, 0, 0.455, 0.1, 0.12, 0.008, 0x35503f, { tex: Tex.Planks });
    k.slab(-0.25, 0, 0.52, 1.0, 0.03, 0.12, 0xa79c86, { tex: Tex.Stone });
    k.crates(-0.1, 0.62, 8 + level * 2, seed);
    k.crates(0.42, 0.64, 8, seed + 1);
    if (level > 1) {
      k.sawtooth(0.62, -0.42, 0.46, 0.46, 2, 0x9c4e36);
      k.chimney(0.28, -0.35, 0.92, 0.045);
    }
    if (level > 2) {
      k.walls(0.62, 0, 0.18, 0.36, 0.46, 0.38, 5, 0.062, 0xb06a4a, Tex.WinBrick, { ao: 0.25 });
      k.box(0.62, 0.466, 0.18, 0.39, 0.018, 0.41, 0xd6caae);
      k.chimney(-0.85, -0.55, 0.92, 0.045);
    }
  },
  foodPlant(k, level, seed) {
    k.yard(0x958b7a);
    // A row of grain silos with a head house on top.
    const n = 3 + level;
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) k.cyl(-0.72 + i * 0.17, 0.24, -0.6 + j * 0.17, 0.086, 0.48, 'y', 0xd9d3c4, { seg: 18, rough: 0.8, ao: 0.2 });
    k.slab(-0.72 + ((n - 1) * 0.17) / 2, 0.48, -0.515, n * 0.17, 0.07, 0.16, 0xc9c2b0, { tex: Tex.Corrugated });
    k.slab(-0.76, 0.48, -0.515, 0.14, 0.2, 0.2, 0xc9c2b0, { tex: Tex.Corrugated });
    k.gable(-0.76, 0.68, -0.515, 0.14, 0.2, 0.05, 0x7a3a2c, 0xc9c2b0, 'z', 0.012, { tex: Tex.Tiles });
    k.walls(-0.28, 0, 0.12, 0.95, 0.29, 0.4, 3, 0.07, 0xe3d6b8, Tex.WinStone, { ao: 0.2 });
    k.box(-0.28, 0.295, 0.12, 0.98, 0.018, 0.43, 0xb5402f);
    k.box(-0.28, 0.307, 0.12, 0.9, 0.004, 0.36, 0x6a665e);
    for (let i = 0; i < 3; i++) {
      k.cyl(-0.55 + i * 0.27, 0.34, 0.1, 0.024, 0.07, 'y', 0xb8bcc0, { seg: 10, ...IRON });
      k.cyl(-0.55 + i * 0.27, 0.385, 0.1, 0.036, 0.02, 'y', 0xb8bcc0, { seg: 10, r2: 0.01, ...IRON });
    }
    k.slab(-0.28, 0, 0.38, 0.95, 0.032, 0.12, 0xa79c86, { tex: Tex.Stone });
    k.box(-0.28, 0.12, 0.38, 0.92, 0.008, 0.14, 0x3f7a5a);
    k.crates(-0.62, 0.55, 9, seed);
    k.crates(-0.1, 0.55, 7, seed + 1);
    k.chimney(0.36, -0.15, 0.6, 0.034, 0xb06a4a);
    if (level > 1) k.shed(0.62, 0.35, 0.34, 0.5, 0.18, 0xe3d6b8, 0xb5402f, Tex.Boards);
    if (level > 2) {
      k.tank(0.62, -0.35, 0.13, 0.22);
      k.tank(0.62, -0.68, 0.13, 0.22);
      k.chimney(0.36, 0.05, 0.7, 0.034, 0xb06a4a);
    }
  },
  paperMill(k, level, seed) {
    k.yard(0x877a62);
    k.walls(-0.3, 0, -0.35, 0.95, 0.28, 0.36, 3, 0.066, 0xa86a4a, Tex.WinBrick, { ao: 0.25 });
    k.gable(-0.3, 0.28, -0.35, 0.95, 0.36, 0.13, 0x56616c, 0xa86a4a, 'x', 0.02, { tex: Tex.Slate });
    k.chimney(0.3, -0.5, 0.78, 0.04);
    if (level > 2) k.chimney(0.45, -0.5, 0.88, 0.04);
    k.shed(0.1, 0.12, 0.42, 0.26, 0.15, 0xc8b48a, 0x56616c, Tex.Boards);
    k.logs(-0.62, 0.2, 6, 0.4, seed);
    k.logs(-0.62, 0.55, 5, 0.42, seed + 1);
    if (level > 1) {
      k.logs(-0.15, 0.6, 6, 0.4, seed + 2);
      k.shed(0.66, 0.0, 0.3, 0.5, 0.17, 0xc8b48a, 0x56616c, Tex.Boards);
    }
    // Rolls of paper on the loading stage, pulp vats behind.
    k.slab(0.4, 0, 0.58, 0.5, 0.03, 0.2, 0x8a6c4a, { tex: Tex.Planks });
    for (let i = 0; i < 6 + level * 2; i++) k.cyl(0.2 + (i % 6) * 0.07, 0.06, 0.53 + Math.floor(i / 6) * 0.09, 0.026, 0.06, 'y', 0xf2ecdc, { seg: 14 });
    k.tank(0.62, -0.45, 0.12, 0.17, 0xb8a98c);
    if (level > 2) k.tank(0.8, -0.2, 0.1, 0.17, 0xb8a98c);
    k.bar([0.18, 0.2, -0.3], [0.55, 0.19, -0.42], 0.011, 0x7a7e84, IRON);
    // The conveyor from the log pond.
    k.bar([-0.62, 0.05, 0.02], [-0.62, 0.24, -0.2], 0.018, 0x7d6549, { seg: 4 });
  },
  refinery(k, level, seed) {
    k.yard(0x8f897d);
    const column = (x: number, z: number, h: number, r: number): void => {
      k.cyl(x, h / 2, z, r, h, 'y', 0xc9ccd0, { seg: 16, metal: 0.55, rough: 0.35 });
      k.dome(x, h, z, r, r * 0.8, r, 0xc9ccd0, { seg: 16, metal: 0.55, rough: 0.35 });
      k.cyl(x, 0.03, z, r * 1.25, 0.06, 'y', 0x9a948a, { seg: 16 });
      for (let y = 0.16; y < h; y += 0.13) k.cyl(x, y, z, r * 1.5, 0.006, 'y', 0xb8862a, { seg: 16, ...IRON });
      k.bar([x + r * 1.2, 0, z + r], [x + r * 1.2, h, z + r], 0.004, 0xb8862a, IRON);
      k.tube([[x, h + r * 0.7, z], [x + 0.03, h + 0.05, z], [x + 0.1, h - 0.02, z], [x + 0.11, 0.1, z]], 0.008, 0x9aa0a6, { ...IRON, steps: 14, seg: 6 });
    };
    column(-0.55, -0.5, 0.72, 0.045);
    column(-0.32, -0.55, 0.56, 0.055);
    column(-0.1, -0.5, 0.86, 0.038);
    if (level > 1) column(0.12, -0.55, 0.64, 0.05);
    if (level > 2) {
      column(-0.7, -0.2, 0.8, 0.04);
      column(-0.45, -0.2, 0.6, 0.05);
    }
    // Pipe rack.
    for (let i = 0; i < 5; i++) for (const z of [-0.06, 0.06]) k.slab(-0.7 + i * 0.32, 0, z, 0.012, 0.12, 0.012, 0x55585e, IRON);
    for (let i = 0; i < 5; i++) k.bar([-0.8, 0.126 + (i % 2) * 0.02, -0.05 + i * 0.025], [0.7, 0.126 + (i % 2) * 0.02, -0.05 + i * 0.025], 0.008, [0xb9bdc2, 0xa8402f, 0xb9bdc2, 0xc9a23a, 0x7f858c][i], IRON);
    k.tank(-0.55, 0.45, 0.2, 0.17);
    k.tank(-0.08, 0.48, 0.2, 0.17);
    if (level > 1) k.tank(0.38, 0.48, 0.2, 0.17);
    if (level > 2) k.tank(0.75, 0.68, 0.14, 0.17);
    const ball = (x: number, z: number): void => {
      k.ball(x, 0.17, z, 0.105, 0.105, 0.105, 0xe6e4dc, { seg: 22, rough: 0.4 });
      for (let i = 0; i < 6; i++) k.slab(x + Math.cos(i * 1.047) * 0.09, 0, z + Math.sin(i * 1.047) * 0.09, 0.01, 0.16, 0.01, 0xb8bcc0, IRON);
    };
    ball(0.45, -0.3);
    if (level > 1) ball(0.72, -0.3);
    k.shed(0.62, 0.15, 0.3, 0.18, 0.12, 0xb8a98c, 0x55585e, Tex.Brick);
    k.chimney(0.35, -0.7, 0.8, 0.034, 0xb9b0a0);
    // The flare.
    k.lattice(0.78, -0.75, 0.86, 0.1, 0.02, 0.0035, 0x8a2f24, 6, IRON);
    k.cyl(0.78, 0.45, -0.75, 0.008, 0.9, 'y', 0x9aa0a6, { seg: 8, ...IRON });
    k.ball(0.78, 0.94, -0.75, 0.016, 0.04, 0.016, 0xffa030, { glow: 1.6, seg: 8 });
    void seed;
  },
};

const cache = new Map<string, IndustryModel>();
export function industryModel(kind: IndustryKind, level: number, seed: number): IndustryModel {
  const key = `${kind}:${level}:${seed % 3}`;
  let m = cache.get(key);
  if (!m) {
    const k = new Plot();
    MAKERS[kind](k, level, (seed % 3) * 31 + 7);
    m = { geo: k.build(), smoke: k.smoke };
    cache.set(key, m);
  }
  return m;
}
