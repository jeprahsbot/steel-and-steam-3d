// Town and farm buildings, made in code and period-true: clapboard houses and false-front shops
// first, brick blocks with cornices later, then stone towers and glass slabs.

import * as THREE from 'three';
import { Kit3, Tex, shadeHex } from './kit3';

/** Height of one storey. */
export const FLOOR = 0.088;

const WALLS = [0xd9d2c0, 0xc8b48a, 0xa9b39a, 0xb8c2c6, 0xc9a07a, 0xe2dccd];
const BRICKS = [0x94452f, 0x8a3b2a, 0xa5593a, 0x7a3a2e, 0xb07048];
const ROOFS = [0x8f4a30, 0x5d6470, 0x7a5a44, 0x9c5638, 0x4e5560, 0x6e4636];
const STONES = [0xc4b698, 0xb5ab98, 0xd2c6a8, 0xa39a88];
const DEEP = -0.12; // walls reach below the ground so slopes show no gap

function chimney(k: Kit3, x: number, y: number, z: number, h: number): void {
  k.slab(x, y, z, 0.034, h, 0.034, 0x8a4632, { tex: Tex.Brick });
  k.slab(x, y + h, z, 0.042, 0.01, 0.042, 0x6f3a2a);
  k.cyl(x, y + h + 0.018, z, 0.009, 0.02, 'y', 0xb06a44, { seg: 6 });
}

function house(v: number): Kit3 {
  const k = new Kit3();
  const brick = v % 3 === 2;
  const wall = brick ? BRICKS[v % BRICKS.length] : WALLS[v % WALLS.length];
  const roof = ROOFS[(v * 2 + (v >> 2)) % ROOFS.length];
  const slate = roof === 0x5d6470 || roof === 0x4e5560;
  const floors = v % 4 === 1 ? 1 : 2;
  const w = [0.27, 0.24, 0.3, 0.26][v % 4];
  const d = [0.2, 0.22, 0.2, 0.19][(v >> 1) % 4];
  const h = floors * FLOOR + 0.012;
  const tex = brick ? Tex.WinBrick : Tex.WinBoards;
  const rs = { tex: slate ? Tex.Slate : Tex.Tiles, rough: 0.85 };
  k.slab(0, DEEP, 0, w + 0.012, -DEEP + 0.014, d + 0.012, 0x8d8474, { tex: Tex.Stone });
  k.walls(0, 0.014, 0, w, h, d, floors, 0.072, wall, tex, { ao: 0.35 });
  const rh = d * 0.56;
  k.gable(0, h + 0.014, 0, w, d, rh, roof, wall, 'x', 0.022, rs);
  k.box(0, 0.014 + 0.034, d / 2 + 0.002, 0.032, 0.066, 0.008, 0x4a2f20);
  k.slab(0, 0, d / 2 + 0.02, 0.05, 0.012, 0.034, 0x9a917f);
  if (v % 2 === 0) {
    // A wing at the back or side.
    const ww = w * 0.46;
    k.walls(-w * 0.2, 0.0, d / 2 + 0.05, ww, FLOOR + 0.02, 0.1, 1, 0.06, wall, tex, { ao: 0.35 });
    k.gable(-w * 0.2, FLOOR + 0.02, d / 2 + 0.045, ww, 0.12, ww * 0.42, roof, wall, 'z', 0.016, rs);
  }
  if (v % 4 === 3 || v % 5 === 0) {
    // A porch on posts.
    k.box(w * 0.18, FLOOR * 0.92, d / 2 + 0.036, w * 0.55, 0.01, 0.078, shadeHex(roof, 0.9), rs);
    for (const x of [-0.06, 0.06]) k.cyl(w * 0.18 + x, FLOOR * 0.46, d / 2 + 0.066, 0.006, FLOOR * 0.92, 'y', 0xe8e2d4, { seg: 6 });
  }
  if (floors === 2 && v % 3 !== 1) for (const x of [-w * 0.24, w * 0.24]) {
    // Dormers.
    k.at(x, h + rh * 0.38, d * 0.29, () => {
      k.walls(0, 0, 0, 0.046, 0.044, 0.05, 1, 0.046, wall, tex);
      k.gable(0, 0.044, -0.012, 0.05, 0.075, 0.026, roof, wall, 'z', 0.008, rs);
    });
  }
  chimney(k, w * 0.3, h + rh * 0.42, -d * 0.08, rh * 0.95);
  if (v % 2) chimney(k, -w * 0.33, h + rh * 0.42, d * 0.05, rh * 0.85);
  return k;
}

/** A shop with a tall square front hiding its roof. */
function falseFront(v: number): Kit3 {
  const k = new Kit3();
  const wall = WALLS[(v + 2) % WALLS.length];
  k.slab(0, DEEP, 0, 0.24, -DEEP + 0.01, 0.3, 0x7d7464, { tex: Tex.Stone });
  k.walls(0, 0.01, 0, 0.22, FLOOR * 1.7, 0.28, 2, 0.075, wall, Tex.WinBoards, { ao: 0.35 });
  k.gable(0, FLOOR * 1.7 + 0.01, 0, 0.22, 0.28, 0.07, ROOFS[v % ROOFS.length], wall, 'z', 0.012, { tex: Tex.Slate });
  k.box(0, FLOOR * 1.72, 0.142, 0.25, 0.13, 0.012, wall, { tex: Tex.Boards });
  k.box(0, FLOOR * 1.72 + 0.068, 0.144, 0.27, 0.014, 0.022, 0xe8e2d4);
  k.box(0, FLOOR * 1.72, 0.15, 0.17, 0.034, 0.004, [0x2f4a3a, 0x6a2a22, 0x2a3a5a][v % 3]);
  k.box(0, 0.075, 0.19, 0.25, 0.008, 0.085, 0x6b5138, { tex: Tex.Boards });
  for (const x of [-0.11, 0, 0.11]) k.cyl(x, 0.036, 0.225, 0.006, 0.075, 'y', 0xd8d0c0, { seg: 5 });
  return k;
}

function awning(k: Kit3, w: number, z: number, color: number): void {
  const n = 5;
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + (w * (i + 0.5)) / n;
    k.quad([x - w / n / 2, 0.052, z + 0.05], [x + w / n / 2, 0.052, z + 0.05], [x + w / n / 2, 0.08, z], [x - w / n / 2, 0.08, z], i % 2 ? 0xe9e3d3 : color);
  }
}

function cornice(k: Kit3, y: number, w: number, d: number, color: number): void {
  k.box(0, y + 0.006, 0, w + 0.03, 0.014, d + 0.03, color);
  k.box(0, y - 0.008, 0, w + 0.016, 0.016, d + 0.016, shadeHex(color, 0.85));
  // A low wall round a flat roof.
  for (const s of [-1, 1]) {
    k.box(0, y + 0.024, (s * d) / 2, w + 0.012, 0.026, 0.014, color);
    k.box((s * w) / 2, y + 0.024, 0, 0.014, 0.026, d + 0.012, color);
  }
  k.box(0, y + 0.012, 0, w - 0.01, 0.004, d - 0.01, 0x55524c, { rough: 1 });
}

function waterTank(k: Kit3, x: number, y: number, z: number): void {
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.bar([x + a * 0.024, y, z + b * 0.024], [x + a * 0.02, y + 0.05, z + b * 0.02], 0.003, 0x3a3630);
  k.cyl(x, y + 0.08, z, 0.032, 0.06, 'y', 0x7a5a3c, { seg: 10, tex: Tex.Planks });
  k.cyl(x, y + 0.122, z, 0.036, 0.026, 'y', 0x4a4038, { seg: 10, r2: 0.002 });
}

/** A flat-roofed block of shops, offices or flats. */
function block(v: number, floors: number, w: number, d: number): Kit3 {
  const k = new Kit3();
  const brick = v % 4 !== 3;
  const wall = brick ? BRICKS[v % BRICKS.length] : STONES[v % STONES.length];
  const trim = brick ? 0xcdbf9f : 0xe0d6bc;
  k.slab(0, DEEP, 0, w + 0.008, -DEEP, d + 0.008, 0x857c6c, { tex: Tex.Stone });
  // The ground floor: shop windows under a band of stone.
  k.walls(0, 0, 0, w, FLOOR * 1.1, d, 1, 0.105, brick ? shadeHex(wall, 0.82) : wall, Tex.WinStone, { ao: 0.4 });
  k.box(0, FLOOR * 1.1 + 0.005, 0, w + 0.014, 0.012, d + 0.014, trim);
  k.walls(0, FLOOR * 1.1, 0, w, FLOOR * (floors - 1), d, floors - 1, 0.062, wall, brick ? Tex.WinBrick : Tex.WinStone);
  if (floors > 4) k.box(0, FLOOR * (floors - 0.9), 0, w + 0.01, 0.01, d + 0.01, trim);
  const top = FLOOR * (floors + 0.1);
  cornice(k, top, w, d, trim);
  awning(k, w * 0.8, d / 2 + 0.002, [0x9c3a2c, 0x2f5a40, 0x2f4a78][v % 3]);
  k.slab(-w * 0.2, top + 0.01, -d * 0.18, 0.06, 0.05, 0.07, shadeHex(wall, 0.8), { tex: Tex.Brick });
  if (v % 2) waterTank(k, w * 0.2, top + 0.012, d * 0.05);
  else chimney(k, w * 0.28, top, -d * 0.25, 0.06);
  return k;
}

/** A steep red-roofed block with corner bays, a small hotel. */
function mansard(v: number): Kit3 {
  const k = new Kit3();
  const [w, d, n] = [0.27, 0.27, 4 + (v % 2)];
  const wall = [0xc9b07a, 0xb9a888, 0xa8553c][v % 3];
  const roof = [0x8c3328, 0x4e5560, 0x8c3328][v % 3];
  k.slab(0, DEEP, 0, w, -DEEP, d, 0x857c6c, { tex: Tex.Stone });
  k.walls(0, 0, 0, w, FLOOR * n, d, n, 0.066, wall, v % 3 === 2 ? Tex.WinBrick : Tex.WinStone, { ao: 0.35 });
  const y = FLOOR * n;
  k.box(0, y + 0.006, 0, w + 0.028, 0.014, d + 0.028, 0xe2d8c0);
  for (const [x, z] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
    k.walls((x * w) / 2, 0, (z * d) / 2, 0.066, y, 0.066, n, 0.066, wall, Tex.WinStone);
    k.cyl((x * w) / 2, y + 0.07, (z * d) / 2, 0.058, 0.13, 'y', roof, { seg: 8, r2: 0.003, tex: Tex.Slate });
  }
  const t: [number, number, number][] = [[-w / 2, 0, d / 2], [w / 2, 0, d / 2], [w * 0.36, 0.1, d * 0.36], [-w * 0.36, 0.1, d * 0.36]];
  for (let i = 0; i < 4; i++) k.at(0, y + 0.012, 0, () => k.quad(t[0], t[1], t[2], t[3], roof, { tex: Tex.Slate }), (i * Math.PI) / 2);
  k.box(0, y + 0.114, 0, w * 0.74, 0.008, d * 0.74, 0x6a645a);
  chimney(k, 0.05, y + 0.1, 0.02, 0.06);
  chimney(k, -0.06, y + 0.1, -0.03, 0.06);
  return k;
}

/** An early skyscraper: base, shaft and a crowned top. */
function tower(v: number): Kit3 {
  const k = new Kit3();
  const n = 13 + (v % 3) * 3;
  const w = 0.36;
  const wall = [0xcabd9f, 0x9c4a34, 0xb9b0a0][v % 3];
  const tex = v % 3 === 1 ? Tex.WinBrick : Tex.WinStone;
  k.slab(0, DEEP, 0, w + 0.06, -DEEP, w + 0.06, 0x7f7768, { tex: Tex.Stone });
  k.walls(0, 0, 0, w + 0.05, FLOOR * 3, w + 0.05, 3, 0.07, shadeHex(wall, 0.9), Tex.WinStone, { ao: 0.3 });
  k.box(0, FLOOR * 3 + 0.006, 0, w + 0.075, 0.014, w + 0.075, 0xd8ccb0);
  k.walls(0, FLOOR * 3, 0, w, FLOOR * (n - 3), w, n - 3, 0.058, wall, tex);
  const y = FLOOR * n;
  k.box(0, y, 0, w + 0.03, 0.016, w + 0.03, 0xd8ccb0);
  if (v % 3 === 1) {
    k.walls(0, y, 0, w * 0.8, FLOOR * 1.4, w * 0.8, 1, 0.06, wall, tex);
    k.hip(0, y + FLOOR * 1.4, 0, w * 0.8, w * 0.8, 0.22, 0x4f8a72, 0.02, { rough: 0.6, metal: 0.2 });
    k.cyl(0, y + FLOOR * 1.4 + 0.25, 0, 0.006, 0.08, 'y', 0xc9b26a, { r2: 0.001, seg: 5, metal: 0.8, rough: 0.3 });
  } else {
    cornice(k, y + 0.01, w, w, 0xd8ccb0);
    k.slab(0, y, 0, w * 0.4, 0.09, w * 0.4, shadeHex(wall, 0.85));
    waterTank(k, w * 0.3, y + 0.02, -w * 0.28);
  }
  return k;
}

/** A 1920s and 30s tower stepping back to a spire. */
function decoTower(v: number): Kit3 {
  const k = new Kit3();
  const wall = [0xc9bfa6, 0xa89a80, 0xd0c8b8][v % 3];
  let y = 0;
  k.slab(0, DEEP, 0, 0.48, -DEEP, 0.48, 0x7f7768, { tex: Tex.Stone });
  const steps: [number, number][] = [[0.46, 6], [0.37, 8 + (v % 3) * 2], [0.28, 6], [0.19, 4]];
  for (const [w, n] of steps) {
    k.walls(0, y, 0, w, n * FLOOR, w, n, 0.05, wall, Tex.WinStone, y ? {} : { ao: 0.3 });
    // Upright ribs from bottom to top of each step.
    for (const s of [-1, 1]) for (const t of [-0.3, 0, 0.3]) {
      k.box(t * w, y + (n * FLOOR) / 2, (s * w) / 2, 0.012, n * FLOOR + 0.02, 0.012, shadeHex(wall, 1.12));
      k.box((s * w) / 2, y + (n * FLOOR) / 2, t * w, 0.012, n * FLOOR + 0.02, 0.012, shadeHex(wall, 1.12));
    }
    y += n * FLOOR;
    k.box(0, y + 0.004, 0, w + 0.008, 0.014, w + 0.008, shadeHex(wall, 1.1));
  }
  const crown = v % 2 ? 0xb8bcc2 : 0x5f9080;
  const m = { metal: v % 2 ? 0.85 : 0.2, rough: 0.35 };
  k.cyl(0, y + 0.06, 0, 0.1, 0.12, 'y', crown, { seg: 8, r2: 0.066, ...m });
  k.cyl(0, y + 0.17, 0, 0.066, 0.1, 'y', crown, { seg: 8, r2: 0.03, ...m });
  k.cyl(0, y + 0.33, 0, 0.026, 0.24, 'y', crown, { seg: 6, r2: 0.002, ...m });
  return k;
}

/** Glass and steel of the later twentieth century. */
function glassTower(v: number): Kit3 {
  const k = new Kit3();
  const n = 14 + (v % 3) * 5;
  const [w, d] = v % 2 ? [0.44, 0.28] : [0.36, 0.36];
  const frame = [0x3c444c, 0x9aa3a8, 0x54483c][v % 3];
  k.slab(0, DEEP, 0, w + 0.1, -DEEP + 0.012, d + 0.1, 0x9c988e);
  k.walls(0, 0.01, 0, w * 0.84, FLOOR * 1.2, d * 0.84, 1, 0.09, 0x2a3036, Tex.WinGlass);
  k.walls(0, FLOOR * 1.2, 0, w, FLOOR * n, d, n, 0.05, frame, Tex.WinGlass, { rough: 0.4, metal: 0.3 });
  k.box(0, FLOOR * 1.2, 0, w, 0.01, d, frame);
  const y = FLOOR * (n + 1.2);
  k.box(0, y + 0.01, 0, w + 0.006, 0.024, d + 0.006, frame);
  k.slab(0, y + 0.02, 0, w * 0.5, 0.05, d * 0.5, 0x6c7074, { tex: Tex.Corrugated });
  if (v % 3 === 1) k.cyl(0.05, y + 0.17, 0, 0.004, 0.24, 'y', 0xd0d0d0, { seg: 5 });
  return k;
}

function church(stone: boolean): Kit3 {
  const k = new Kit3();
  const wall = stone ? 0xa89c84 : 0xe6e1d5;
  const tex = stone ? Tex.Stone : Tex.Boards;
  const roof = 0x4e5560;
  const s = stone ? 1.3 : 1;
  k.scale(s);
  k.slab(0, DEEP, 0, 0.48, -DEEP + 0.01, 0.25, 0x857c6c, { tex: Tex.Stone });
  k.box(0.03, 0.1, 0, 0.38, 0.19, 0.22, wall, { tex, ao: 0.3 });
  k.gable(0.03, 0.195, 0, 0.38, 0.22, 0.15, roof, wall, 'x', 0.018, { tex: Tex.Slate });
  for (const z of [-1, 1]) for (let i = 0; i < 4; i++) {
    // Pointed windows.
    k.at(-0.09 + i * 0.09, 0.1, z * 0.111, () => {
      k.box(0, 0, 0, 0.026, 0.075, 0.004, 0x26343e, { rough: 0.15 });
      k.cyl(0, 0.037, 0, 0.013, 0.004, 'z', 0x26343e, { seg: 10, rough: 0.15 });
    });
    if (stone) k.slab(-0.135 + i * 0.09, 0, z * 0.118, 0.016, 0.16, 0.024, wall, { tex });
  }
  k.box(-0.2, 0.17, 0, 0.115, 0.34, 0.115, wall, { tex, ao: 0.3 });
  k.box(-0.2, 0.345, 0, 0.13, 0.014, 0.13, shadeHex(wall, 1.1));
  k.box(-0.2, 0.39, 0, 0.09, 0.08, 0.09, wall, { tex });
  for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) k.box(-0.2 + x * 0.045, 0.39, z * 0.045, x ? 0.004 : 0.034, 0.05, x ? 0.034 : 0.004, 0x2c2a28);
  k.cyl(-0.2, 0.55, 0, 0.062, 0.24, 'y', roof, { seg: 8, r2: 0.002, tex: Tex.Slate });
  k.box(-0.2, 0.69, 0, 0.004, 0.05, 0.004, 0xd8b04a, { metal: 0.9, rough: 0.3 });
  k.box(-0.2, 0.7, 0, 0.004, 0.004, 0.026, 0xd8b04a, { metal: 0.9, rough: 0.3 });
  k.box(-0.259, 0.055, 0, 0.004, 0.1, 0.05, 0x5a3b26, { tex: Tex.Planks });
  return k;
}

/** A town hall with columns and a dome, for the middle of a great city. */
function townHall(): Kit3 {
  const k = new Kit3();
  const c = 0xd6cbb0;
  k.slab(0, DEEP, 0, 0.66, -DEEP + 0.03, 0.46, 0xb8ad94, { tex: Tex.Stone });
  k.walls(0, 0.03, 0, 0.58, FLOOR * 2.2, 0.34, 2, 0.068, c, Tex.WinStone);
  cornice(k, 0.03 + FLOOR * 2.2, 0.58, 0.34, 0xe4dac2);
  for (let i = 0; i < 6; i++) k.cyl(-0.125 + i * 0.05, 0.03 + FLOOR * 1.05, 0.205, 0.012, FLOOR * 2.1, 'y', 0xe8dfca, { seg: 10 });
  k.at(0, 0.03 + FLOOR * 2.1, 0.19, () => k.gable(0, 0, 0, 0.31, 0.09, 0.075, 0x8d8877, c, 'z', 0.01));
  k.box(0, 0.03 + FLOOR * 2.12, 0.2, 0.31, 0.016, 0.06, 0xe4dac2);
  k.cyl(0, 0.3, 0, 0.115, 0.12, 'y', c, { seg: 20 });
  for (let i = 0; i < 14; i++) k.cyl(Math.cos((i / 14) * 6.283) * 0.12, 0.3, Math.sin((i / 14) * 6.283) * 0.12, 0.008, 0.12, 'y', 0xe8dfca, { seg: 6 });
  k.cyl(0, 0.364, 0, 0.132, 0.012, 'y', 0xe4dac2, { seg: 20 });
  k.dome(0, 0.37, 0, 0.115, 0.13, 0.115, 0x5f9080, { seg: 20, rough: 0.5, metal: 0.25 });
  k.cyl(0, 0.52, 0, 0.022, 0.05, 'y', c, { seg: 8 });
  k.cyl(0, 0.565, 0, 0.022, 0.05, 'y', 0xd8b04a, { seg: 8, r2: 0.001, metal: 0.8, rough: 0.3 });
  return k;
}

export function barnKit(color = 0x8e2f22): Kit3 {
  const k = new Kit3();
  const s = { tex: Tex.Planks, rough: 0.95, ao: 0.35 };
  k.slab(0, DEEP, 0, 0.36, -DEEP + 0.012, 0.24, 0x857c6c, { tex: Tex.Stone });
  k.box(0, 0.075, 0, 0.35, 0.15, 0.23, color, s);
  // A bent roof: steep below, shallow above.
  const pts: [number, number][] = [[-0.128, 0.142], [-0.088, 0.225], [0, 0.265], [0.088, 0.225], [0.128, 0.142]];
  k.push();
  k.turn(Math.PI / 2);
  k.prism([[-0.115, 0.148], [-0.084, 0.22], [0, 0.257], [0.084, 0.22], [0.115, 0.148]], -0.174, 0.174, color, s);
  for (let i = 0; i < 4; i++) {
    const [a, b] = [pts[i], pts[i + 1]];
    k.prism([a, b, [b[0], b[1] + 0.012], [a[0], a[1] + 0.012]], -0.19, 0.19, 0x5e5850, { tex: Tex.Slate });
  }
  k.pop();
  for (const x of [-1, 1]) {
    k.box(x * 0.176, 0.06, 0, 0.004, 0.11, 0.1, 0xe8e2d4);
    k.box(x * 0.1775, 0.06, 0, 0.004, 0.1, 0.09, shadeHex(color, 0.75), { tex: Tex.Planks });
    k.box(x * 0.176, 0.18, 0, 0.004, 0.04, 0.036, 0xe8e2d4);
    k.box(x * 0.1775, 0.18, 0, 0.004, 0.032, 0.028, 0x2a2018);
  }
  k.cyl(0, 0.285, 0, 0.018, 0.034, 'y', 0xe8e2d4, { seg: 8 });
  k.cyl(0, 0.312, 0, 0.026, 0.022, 'y', 0x4e5560, { seg: 8, r2: 0.002 });
  return k;
}

export function siloKit(color = 0xb9b4a8): Kit3 {
  const k = new Kit3();
  k.cyl(0, 0.14, 0, 0.052, 0.4, 'y', color, { seg: 16, tex: Tex.Corrugated, rough: 0.6, metal: 0.2 });
  k.dome(0, 0.34, 0, 0.054, 0.042, 0.054, 0x7d8890, { seg: 14, metal: 0.4, rough: 0.4 });
  for (const y of [0.05, 0.15, 0.25]) k.cyl(0, y, 0, 0.0545, 0.006, 'y', 0x55524c, { seg: 16, metal: 0.5 });
  return k;
}

function haystack(): Kit3 {
  const k = new Kit3();
  k.dome(0, -0.01, 0, 0.055, 0.075, 0.055, 0xd3ac4e, { rough: 1, seg: 10 });
  k.dome(0.12, -0.01, 0.05, 0.05, 0.065, 0.05, 0xc9a044, { rough: 1, seg: 10 });
  return k;
}
function windmill(): Kit3 {
  const k = new Kit3();
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.bar([x * 0.036, -0.04, z * 0.036], [x * 0.008, 0.34, z * 0.008], 0.003, 0x8a8a88, { metal: 0.5 });
  for (const y of [0.1, 0.2]) for (const s of [-1, 1]) k.bar([-0.03 + y * 0.06, y, s * (0.03 - y * 0.06)], [0.03 - y * 0.06, y, s * (0.03 - y * 0.06)], 0.002, 0x8a8a88);
  for (let i = 0; i < 12; i++) k.at(0.018, 0.35, 0, () => {
    k.turn((i / 12) * Math.PI * 2, 'x');
    k.box(0, 0.042, 0, 0.003, 0.05, 0.014, 0xc9ccd0, { metal: 0.6, rough: 0.4 });
  });
  k.box(-0.05, 0.35, 0, 0.05, 0.03, 0.003, 0xa03a2a);
  return k;
}

export interface BuildingKit {
  houses: THREE.BufferGeometry[];
  shops: THREE.BufferGeometry[];
  rows: THREE.BufferGeometry[];
  hotels: THREE.BufferGeometry[];
  blocks: THREE.BufferGeometry[];
  towers: THREE.BufferGeometry[];
  deco: THREE.BufferGeometry[];
  glass: THREE.BufferGeometry[];
  churches: THREE.BufferGeometry[];
  hall: THREE.BufferGeometry;
  barns: THREE.BufferGeometry[];
  silo: THREE.BufferGeometry;
  hay: THREE.BufferGeometry;
  windmill: THREE.BufferGeometry;
}

export function makeBuildings(): BuildingKit {
  const each = (n: number, f: (v: number) => Kit3): THREE.BufferGeometry[] => Array.from({ length: n }, (_, v) => f(v).build());
  return {
    houses: each(12, house),
    shops: each(4, falseFront),
    rows: each(6, (v) => block(v, 3, 0.28, 0.3)),
    hotels: each(3, mansard),
    blocks: each(6, (v) => block(v + 1, 5 + (v % 3), 0.34, 0.34)),
    towers: each(4, tower),
    deco: each(4, decoTower),
    glass: each(4, glassTower),
    churches: [church(false).build(), church(true).build()],
    hall: townHall().build(),
    barns: [barnKit().build(), barnKit(0x9a917f).build()],
    silo: siloKit().build(),
    hay: haystack().build(),
    windmill: windmill().build(),
  };
}
