// Stations in 3D: an annex halt, a small depot, a brick station and a great terminal, each with
// platforms between its pairs of tracks, lamps, signals and people waiting.

import * as THREE from 'three';
import { axisNormal, centreOffset, halfTracks, stationAxis } from '../lanes';
import { DX, DY, Kind, type Station, type World } from '../world';
import { tileRuns } from './curves';
import { FLOOR } from './buildings';
import type { Heights } from './heights';
import { Kit3, Tex, mixHex, shadeHex } from './kit3';
import { rng } from './noise';

const PLAT = 0.052; // platform height above the land

/** Points on lines that cross a station's platforms, in its frame. */
export type Cross = [number, number][];
export interface StationSpot { yaw: number; x: number; y: number; z: number }

function lamp(k: Kit3, x: number, z: number, h = 0.17): void {
  k.cyl(x, PLAT + h / 2, z, 0.0035, h, 'y', 0x24352c, { seg: 6, metal: 0.5, rough: 0.4 });
  k.cyl(x, PLAT + 0.01, z, 0.009, 0.02, 'y', 0x24352c, { seg: 8 });
  k.cyl(x, PLAT + h + 0.01, z, 0.008, 0.022, 'y', 0xffe6a8, { seg: 6, r2: 0.012, glow: 0.8 });
  k.cyl(x, PLAT + h + 0.026, z, 0.015, 0.012, 'y', 0x24352c, { seg: 6, r2: 0.002 });
}

/** A person: coat, head and hat. */
export function person(k: Kit3, x: number, y: number, z: number, r: () => number, modern: boolean): void {
  const coat = [0x2a3350, 0x5a2a2a, 0x2f2f33, 0x6a5a3a, 0x3a5a4a, 0x8a3a4a, 0xb8a888][Math.floor(r() * 7)];
  const lady = !modern && r() < 0.4;
  const h = 0.05 + r() * 0.008;
  k.cyl(x, y + h * 0.42, z, lady ? 0.0135 : 0.0085, h * 0.84, 'y', coat, { seg: 7, r2: lady ? 0.006 : 0.0078, rough: 0.9 });
  k.ball(x, y + h * 0.95, z, 0.0062, 0.007, 0.0062, [0xd9a883, 0x8a5a3c, 0xe6c0a0][Math.floor(r() * 3)], { seg: 6 });
  if (modern) return;
  k.cyl(x, y + h + 0.006, z, 0.0095, 0.002, 'y', lady ? 0xe8dcc0 : 0x1f1f22, { seg: 8 });
  k.cyl(x, y + h + 0.01, z, 0.0058, 0.009, 'y', lady ? 0xc9a0a0 : 0x1f1f22, { seg: 7 });
}

function crate(k: Kit3, x: number, z: number, s: number, c = 0x9a7448): void {
  k.slab(x, PLAT, z, s, s * 0.8, s, c, { tex: Tex.Boards });
}
function bench(k: Kit3, x: number, z: number): void {
  k.box(x, PLAT + 0.016, z, 0.06, 0.004, 0.016, 0x6b4a30);
  k.box(x, PLAT + 0.026, z - 0.008, 0.06, 0.014, 0.003, 0x6b4a30);
  for (const o of [-0.024, 0.024]) k.box(x + o, PLAT + 0.008, z, 0.004, 0.016, 0.016, 0x24352c);
}

/** A platform canopy on iron posts, ridge along the track. */
function canopy(k: Kit3, x0: number, x1: number, z: number, w: number, roof: number): void {
  const y = PLAT + 0.225;
  const len = x1 - x0;
  const mid = (x0 + x1) / 2;
  for (const s of [1, -1]) k.quad([x0, y, s > 0 ? z : z - w / 2], [x0, y - (s > 0 ? 0 : 0.026), z + (s > 0 ? 0 : 0)], [x1, y - (s > 0 ? 0 : 0.026), z], [x1, y, z - w / 2], roof, { tex: 0 });
  k.gable(mid, y, z, len, w, 0.03, roof, 0xd8d0bc, 'x', 0.006, { tex: Tex.Slate });
  k.box(mid, y - 0.004, z, len, 0.012, w, 0x2f4a3c);
  // A saw-edged valance.
  const n = Math.round(len / 0.03);
  for (let i = 0; i < n; i++) for (const s of [1, -1]) k.box(x0 + (i + 0.5) * (len / n), y - 0.014, z + (s * w) / 2, (len / n) * 0.7, 0.014, 0.003, 0xe8e0c8);
  for (let x = x0 + 0.08; x < x1; x += 0.2) {
    k.cyl(x, (PLAT + y) / 2, z, 0.0055, y - PLAT, 'y', 0x2f4a3c, { seg: 8, metal: 0.4, rough: 0.5 });
    for (const s of [1, -1]) k.bar([x, y - 0.05, z], [x, y - 0.006, z + s * w * 0.42], 0.0028, 0x2f4a3c);
  }
}

function clock(k: Kit3, x: number, y: number, z: number, r: number, axis: 'x' | 'z'): void {
  k.cyl(x, y, z, r, 0.008, axis, 0x2a2a2e, { seg: 20 });
  k.cyl(x, y, z, r * 0.86, 0.0095, axis, 0xf6eed4, { seg: 20, glow: 0.35 });
  k.box(x, y + r * 0.3, z, axis === 'x' ? 0.011 : r * 0.1, r * 0.6, axis === 'x' ? r * 0.1 : 0.011, 0x1a1a1c);
  k.box(x, y, z + (axis === 'x' ? r * 0.2 : 0), axis === 'x' ? 0.011 : r * 0.42, r * 0.1, axis === 'x' ? r * 0.42 : 0.011, 0x1a1a1c);
}

/** The station's frame: x along the track, +z towards the viewer, and where its tracks lie across it. */
export function stationFrame(world: World, st: Station, heights: Heights): { spot: StationSpot; tracks: number[]; len: number; cross: Cross } {
  const d = stationAxis(world.track[world.idx(st.x, st.y)]);
  const l = Math.hypot(DX[d], DY[d]);
  let [ux, uz] = [DX[d] / l, DY[d] / l];
  // +z of the frame is (-uz, ux) turned: make it face the camera, which looks from the south-east.
  let [nx, nz] = [-uz, ux];
  if (nx + nz < -1e-6 || (Math.abs(nx + nz) < 1e-6 && nx < 0)) [ux, uz, nx, nz] = [-ux, -uz, -nx, -nz];
  const [ax, az] = axisNormal(d);
  const tracks: number[] = [];
  for (let k = 0; k < halfTracks(world, st.x, st.y, d); k++) {
    const o = centreOffset(world, st.x, st.y, d, k);
    tracks.push(o * (ax * nx + az * nz));
  }
  tracks.sort((a, b) => a - b);
  const x = st.x + 0.5;
  const z = st.y + 0.5;
  // Lines that leave to the side cut through the platforms: where they lie, in the station's frame.
  const cross: Cross = [];
  for (let ty = st.y - 1; ty <= st.y + 1; ty++)
    for (let tx = st.x - 1; tx <= st.x + 1; tx++) {
      if (!world.inBounds(tx, ty) || world.kind[world.idx(tx, ty)] === Kind.Tunnel) continue;
      for (const r of tileRuns(world, tx, ty)) if (!(r.main && r.straight && tx === st.x && ty === st.y)) for (let i = 0; i + 1 < r.pts.length; i++) for (const f of [0, 0.5]) {
        const px = r.pts[i][0] + (r.pts[i + 1][0] - r.pts[i][0]) * f - x;
        const pz = r.pts[i][1] + (r.pts[i + 1][1] - r.pts[i][1]) * f - z;
        const [a, b] = [px * ux + pz * uz, px * nx + pz * nz];
        if (Math.abs(a) < (d & 1 ? 0.63 : 0.5) && !tracks.some((t) => Math.abs(t - b) < 0.05)) cross.push([a, b]);
      }
    }
  return { spot: { x, z, y: heights.trackY(x, z), yaw: -Math.atan2(uz, ux) }, tracks, len: d & 1 ? 1.24 : 0.98, cross };
}

/** Builds a station at the origin of its frame. `era` runs 0 to 4 as for buildings; `tint` is a rival's colour. */
export function stationModel(kind: Station['kind'], tracks: number[], len: number, era: number, tint: number | null, seed: number, shop: boolean, busy: number, cross: Cross = []): THREE.BufferGeometry {
  const k = new Kit3();
  const free = (x0: number, x1: number, z0: number, z1: number, gap = 0.11): boolean =>
    !cross.some(([a, b]) => Math.hypot(Math.max(x0 - a, 0, a - x1), Math.max(z0 - b, 0, b - z1)) < gap);
  const r = rng(seed * 7919 + 13);
  const first = tracks[0];
  const last = tracks[tracks.length - 1];
  const paving = kind === 'annex' ? 0x7d6448 : 0xa89d88;
  const ps = kind === 'annex' ? { tex: Tex.Planks } : { tex: Tex.Stone };
  const trackHalf = 0.115;
  const modern = era >= 3;
  const spots: [number, number][] = [];
  /** A platform with gaps where other lines cross it. */
  const cut = (z0: number, z1: number): void => {
    const rows = Math.max(1, Math.round((z1 - z0) / 0.12));
    const cols = 16;
    for (let j = 0; j < rows; j++) {
      const [a, b] = [z0 + ((z1 - z0) * j) / rows, z0 + ((z1 - z0) * (j + 1)) / rows];
      let from = -1;
      for (let i = 0; i <= cols; i++) {
        const ok = i < cols && free((i / cols - 0.5) * len, ((i + 1) / cols - 0.5) * len, a, b);
        if (ok && from < 0) from = i;
        if (!ok && from >= 0 && i - from < 3) from = -1;
        if (!ok && from >= 0) {
          const [xa, xb] = [(from / cols - 0.5) * len, (i / cols - 0.5) * len];
          k.box((xa + xb) / 2, PLAT / 2 - 0.05, (a + b) / 2, xb - xa, PLAT + 0.1, b - a, paving, ps);
          from = -1;
        }
      }
    }
  };
  const platform = (z0: number, z1: number, l = len): void => {
    if (!free(-l / 2, l / 2, z0, z1)) return cut(z0, z1);
    k.box(0, PLAT / 2 - 0.05, (z0 + z1) / 2, l, PLAT + 0.1, z1 - z0, paving, ps);
    for (const e of [z0 + 0.008, z1 - 0.008]) k.box(0, PLAT + 0.001, e, l, 0.004, 0.016, 0xd9d2c0);
    for (const e of [1, -1]) k.quad([e * l / 2, PLAT, e > 0 ? z1 : z0], [e * (l / 2 + 0.07), -0.02, e > 0 ? z1 : z0], [e * (l / 2 + 0.07), -0.02, e > 0 ? z0 : z1], [e * l / 2, PLAT, e > 0 ? z0 : z1], shadeHex(paving, 0.9), ps);
  };
  // Island platforms between the two tracks of each pair.
  for (let i = 0; i + 1 < tracks.length; i += 2) {
    const [a, b] = [tracks[i] + trackHalf, tracks[i + 1] - trackHalf];
    if (b - a < 0.05) continue;
    platform(a, b);
    const z = (a + b) / 2;
    if (kind === 'station' || kind === 'terminal') {
      // The roof covers the longest clear stretch.
      let [best, bx, run] = [0, 0, 0];
      for (let i = 0; i < 16; i++) {
        run = free(len * (i / 20 - 0.4), len * ((i + 1) / 20 - 0.4), a, b) ? run + 1 : 0;
        if (run > best) [best, bx] = [run, i + 1];
      }
      if (best >= 4) canopy(k, len * ((bx - best) / 20 - 0.4), len * (bx / 20 - 0.4), z, b - a + 0.05, tint ?? 0x6d747c);
    }
    else for (const x of [-0.3, 0.3]) lamp(k, x, z);
    for (let n = 0; n < 6; n++) spots.push([(r() - 0.5) * len * 0.8, z + (r() - 0.5) * (b - a) * 0.6]);
  }
  // The main platform and building, beyond the far track.
  const edge = first - trackHalf;
  const depth = { annex: 0.3, depot: 0.42, station: 0.52, terminal: 0.62 }[kind];
  // A line leaving on the building's side: the building stands back behind it.
  let set = 0;
  for (let s = 0; s <= 0.7; s += 0.05) if (free(-0.47, 0.47, edge - depth - s, edge - s - 0.06, 0.09)) {
    set = s;
    break;
  }
  const back = edge - set;
  platform(back - depth, edge);
  const bz = back - depth * 0.62;
  for (let n = 0; n < 9; n++) spots.push([(r() - 0.5) * len * 0.86, back - 0.03 - r() * 0.07]);

  if (kind === 'annex') {
    k.at(-0.16, PLAT, bz + 0.02, () => {
      k.box(0, 0.065, 0, 0.26, 0.13, 0.15, 0xa9835a, { tex: Tex.Boards, ao: 0.3 });
      k.gable(0, 0.13, 0.012, 0.28, 0.18, 0.075, 0x6a5040, 0xa9835a, 'x', 0.02, { tex: Tex.Tiles });
      k.box(-0.05, 0.045, 0.076, 0.05, 0.086, 0.004, 0x5a3b26, { tex: Tex.Planks });
      k.box(0.06, 0.075, 0.076, 0.05, 0.04, 0.004, 0x24323c, { rough: 0.1 });
      k.box(0.06, 0.075, 0.078, 0.054, 0.004, 0.003, 0xe8e2d4);
    });
    // A loading stage with a hoist, and goods waiting.
    k.bar([0.26, PLAT, bz], [0.26, PLAT + 0.24, bz], 0.008, 0x5a4632);
    k.bar([0.26, PLAT + 0.23, bz], [0.26, PLAT + 0.19, bz + 0.17], 0.006, 0x5a4632);
    k.bar([0.26, PLAT + 0.12, bz], [0.26, PLAT + 0.2, bz + 0.1], 0.005, 0x5a4632);
    k.bar([0.26, PLAT + 0.19, bz + 0.17], [0.26, PLAT + 0.07, bz + 0.17], 0.0018, 0xb9b09a);
    for (let i = 0; i < 7; i++) crate(k, 0.1 + r() * 0.32, bz - 0.05 + r() * 0.1, 0.03 + r() * 0.022, i % 3 ? 0x9a7448 : 0x7a5a3c);
    for (let i = 0; i < 3; i++) k.cyl(0.36 + i * 0.032, PLAT + 0.02, back - 0.07, 0.013, 0.036, 'y', 0x7a5030, { seg: 10, tex: Tex.Planks });
    lamp(k, -0.36, back - 0.05, 0.14);
  } else if (kind === 'depot') {
    const wall = 0xc2ab7f;
    const roof = 0x6a7382;
    k.at(0, PLAT, bz, () => {
      k.box(0, 0.075, 0, 0.44, 0.15, 0.19, wall, { tex: Tex.Stone, ao: 0.3 });
      k.gable(0, 0.15, 0, 0.44, 0.19, 0.115, roof, wall, 'x', 0.028, { tex: Tex.Slate });
      // A cross gable with an arched porch towards the track.
      k.box(-0.08, 0.075, 0.105, 0.16, 0.15, 0.06, wall, { tex: Tex.Stone, ao: 0.3 });
      k.gable(-0.08, 0.15, 0.05, 0.16, 0.2, 0.105, roof, wall, 'z', 0.022, { tex: Tex.Slate });
      const arch = (x: number, z: number, w: number, h: number): void => {
        const s = new THREE.Shape();
        s.moveTo(x - w / 2, 0);
        s.lineTo(x - w / 2, h - w / 2);
        s.absarc(x, h - w / 2, w / 2, Math.PI, 0, true);
        s.lineTo(x + w / 2, 0);
        k.extrude(s, z, z + 0.004, 0x2b211a);
      };
      arch(-0.115, 0.1335, 0.045, 0.1);
      arch(-0.045, 0.1335, 0.045, 0.1);
      k.cyl(-0.08, 0.195, 0.137, 0.018, 0.005, 'z', 0x24323c, { seg: 14, rough: 0.1 });
      for (const x of [0.055, 0.115, 0.175]) {
        k.box(x, 0.08, 0.096, 0.034, 0.055, 0.004, 0x24323c, { rough: 0.1 });
        k.box(x, 0.108, 0.097, 0.042, 0.007, 0.005, 0xe2d8c0);
        k.box(x, 0.052, 0.098, 0.044, 0.006, 0.008, 0xe2d8c0);
      }
      // A striped green awning over the ticket window.
      k.quad([0.03, 0.112, 0.145], [0.2, 0.112, 0.145], [0.2, 0.142, 0.097], [0.03, 0.142, 0.097], tint ?? 0x3f8a6c, { rough: 0.6 });
      k.box(0.08, 0.255, -0.02, 0.05, 0.12, 0.04, 0x9a4a34, { tex: Tex.Brick });
      k.box(0.08, 0.318, -0.02, 0.06, 0.01, 0.05, 0x7a3a2a);
      for (const x of [0.068, 0.092]) k.cyl(x, 0.332, -0.02, 0.008, 0.022, 'y', 0xb06a44, { seg: 8 });
    });
    lamp(k, -0.38, back - 0.05);
    lamp(k, 0.36, back - 0.05);
    bench(k, 0.27, back - 0.12);
    for (let i = 0; i < 4; i++) crate(k, 0.34 + r() * 0.08, bz + r() * 0.1, 0.03 + r() * 0.012, i % 2 ? 0x8a4a3a : 0x9a7448);
    clock(k, 0.0, PLAT + 0.17, back - 0.052, 0.018, 'x');
    k.cyl(0, PLAT + 0.08, back - 0.052, 0.003, 0.16, 'y', 0x24352c, { seg: 6 });
  } else if (kind === 'station') {
    const wall = 0x9c4e36;
    const trim = 0xd9cba8;
    const roof = 0x59636f;
    k.at(0, PLAT, bz - 0.02, () => {
      k.walls(0, 0, 0, 0.66, FLOOR * 2.1, 0.22, 2, 0.062, wall, Tex.WinBrick, { ao: 0.25 });
      k.box(0, FLOOR * 1.05, 0, 0.672, 0.01, 0.232, trim);
      k.box(0, FLOOR * 2.1, 0, 0.69, 0.014, 0.25, trim);
      k.hip(0, FLOOR * 2.1 + 0.006, 0, 0.66, 0.22, 0.11, roof, 0.026, { tex: Tex.Slate });
      // Two end pavilions and a clock tower.
      for (const x of [-0.27, 0.27]) {
        k.walls(x, 0, 0.03, 0.17, FLOOR * 2.4, 0.24, 2, 0.057, wall, Tex.WinBrick, { ao: 0.25 });
        k.box(x, FLOOR * 2.4, 0.03, 0.19, 0.013, 0.26, trim);
        k.gable(x, FLOOR * 2.4 + 0.005, 0.03, 0.17, 0.24, 0.09, roof, wall, 'z', 0.022, { tex: Tex.Slate });
      }
      k.box(0.05, 0.22, 0.05, 0.1, 0.44, 0.1, wall, { tex: Tex.Brick });
      k.box(0.05, 0.44, 0.05, 0.116, 0.014, 0.116, trim);
      clock(k, 0.05, 0.385, 0.102, 0.032, 'z');
      clock(k, 0.102, 0.385, 0.05, 0.032, 'x');
      k.hip(0.05, 0.446, 0.05, 0.1, 0.1, 0.13, roof, 0.012, { tex: Tex.Slate });
      k.cyl(0.05, 0.6, 0.05, 0.003, 0.06, 'y', 0xd8b04a, { seg: 6, metal: 0.8, rough: 0.3 });
      for (const x of [-0.18, -0.06, 0.16]) k.box(x, 0.034, 0.112, 0.036, 0.068, 0.006, 0x4a2f20, { tex: Tex.Planks });
      for (const x of [-0.13, 0.12]) k.box(x, FLOOR * 2.1 + 0.09, -0.03, 0.034, 0.1, 0.034, 0x8a4632, { tex: Tex.Brick });
    });
    // A canopy along the building.
    k.box(0, PLAT + 0.125, back - 0.09, 0.78, 0.008, 0.13, tint ?? 0x3f5a4c);
    for (let x = -0.34; x <= 0.35; x += 0.17) k.cyl(x, PLAT + 0.06, back - 0.035, 0.005, 0.124, 'y', 0x2f4a3c, { seg: 8 });
    for (const x of [-0.42, 0.42]) lamp(k, x, back - 0.05, 0.19);
    for (const x of [-0.24, 0.23]) bench(k, x, back - 0.1);
  } else {
    const wall = 0xd2c5a4;
    const trim = 0xe9dfc6;
    k.at(0, PLAT, bz - 0.03, () => {
      k.walls(0, 0, 0, 0.92, FLOOR * 2.6, 0.3, 2, 0.076, wall, Tex.WinStone, { ao: 0.2 });
      k.box(0, FLOOR * 2.6, 0, 0.96, 0.02, 0.34, trim);
      k.box(0, FLOOR * 2.6 + 0.02, 0, 0.92, 0.03, 0.3, wall);
      k.box(0, FLOOR * 2.6 + 0.036, 0, 0.88, 0.004, 0.26, 0x6a6458);
      // The great hall: a high vault with a fan window, columns below.
      k.box(0, 0.16, 0.02, 0.42, 0.32, 0.3, wall, { tex: Tex.Stone });
      const v = new THREE.Shape();
      v.absarc(0, 0.32, 0.21, 0, Math.PI, false);
      k.extrude(v, -0.13, 0.17, wall, { curve: 20 });
      const rf = new THREE.Shape();
      rf.absarc(0, 0.32, 0.222, 0, Math.PI, false);
      rf.absarc(0, 0.32, 0.208, Math.PI, 0, true);
      k.extrude(rf, -0.14, 0.182, 0x5f9080, { curve: 20, rough: 0.5, metal: 0.2 });
      const win = new THREE.Shape();
      win.absarc(0, 0.31, 0.15, 0, Math.PI, false);
      k.extrude(win, 0.168, 0.174, 0x2b4250, { curve: 18, rough: 0.08, glow: 0.12 });
      for (let i = 1; i < 6; i++) {
        const a = (i / 6) * Math.PI;
        k.bar([0, 0.31, 0.175], [Math.cos(a) * 0.15, 0.31 + Math.sin(a) * 0.15, 0.175], 0.003, trim);
      }
      k.box(0, 0.305, 0.176, 0.34, 0.014, 0.012, trim);
      for (let i = 0; i < 6; i++) {
        const x = -0.175 + i * 0.07;
        k.cyl(x, 0.14, 0.184, 0.0125, 0.27, 'y', trim, { seg: 12 });
        k.box(x, 0.008, 0.184, 0.032, 0.016, 0.032, trim);
        k.box(x, 0.284, 0.184, 0.032, 0.014, 0.032, trim);
      }
      k.box(0, 0.296, 0.182, 0.42, 0.014, 0.05, trim);
      for (let i = 0; i < 5; i++) k.box(-0.14 + i * 0.07, 0.06, 0.171, 0.04, 0.12, 0.004, 0x3a2a1e, { tex: Tex.Planks });
      clock(k, 0, 0.5, 0.19, 0.045, 'z');
      for (const x of [-0.41, 0.41]) {
        // Corner towers.
        k.box(x, 0.19, 0.05, 0.13, 0.38, 0.13, wall, { tex: Tex.Stone });
        k.box(x, 0.385, 0.05, 0.15, 0.016, 0.15, trim);
        for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) k.cyl(x + a * 0.045, 0.43, 0.05 + b * 0.045, 0.009, 0.08, 'y', trim, { seg: 8 });
        k.dome(x, 0.468, 0.05, 0.068, 0.07, 0.068, 0x5f9080, { seg: 16, rough: 0.5, metal: 0.2 });
        k.cyl(x, 0.55, 0.05, 0.003, 0.06, 'y', 0xd8b04a, { seg: 6, metal: 0.8, rough: 0.3 });
      }
      for (const x of [-0.27, 0.27]) {
        k.cyl(x, FLOOR * 2.6 + 0.16, 0.12, 0.003, 0.26, 'y', 0xd8d8dc, { seg: 6 });
        k.box(x + 0.036, FLOOR * 2.6 + 0.265, 0.12, 0.07, 0.042, 0.002, tint ?? (x < 0 ? 0x2f6a4c : 0xa8322a));
      }
    });
    for (const x of [-0.45, -0.24, 0.24, 0.45]) lamp(k, x, back - 0.04, 0.19);
    for (const x of [-0.33, 0.33]) bench(k, x, back - 0.09);
  }
  if (shop) {
    // The maintenance shop: a brick shed with a saw-tooth roof on the near side.
    k.at(-0.2, 0, last + 0.32, () => {
      k.box(0, 0.09, 0, 0.36, 0.2, 0.2, 0x8a4632, { tex: Tex.Brick, ao: 0.3 });
      for (let i = 0; i < 3; i++) k.prism([[-0.18 + i * 0.12, 0.19], [-0.06 + i * 0.12, 0.19], [-0.18 + i * 0.12, 0.255]], -0.1, 0.1, 0x59636f, { tex: Tex.Slate });
      k.box(0.05, 0.075, 0.102, 0.11, 0.13, 0.005, 0x3a4a44, { tex: Tex.Planks });
    });
  }
  // A water crane, and a semaphore or colour-light at each end.
  if (era < 3 && kind !== 'annex') {
    const z = back - 0.02;
    k.cyl(len * 0.44, PLAT + 0.07, z, 0.008, 0.14, 'y', 0x2f5a48, { seg: 8, metal: 0.3 });
    k.bar([len * 0.44, PLAT + 0.145, z], [len * 0.44, PLAT + 0.145, z + 0.075], 0.006, 0x2f5a48, { metal: 0.3 });
    k.cyl(len * 0.44, PLAT + 0.12, z + 0.075, 0.007, 0.05, 'y', 0x3a3028, { seg: 8 });
  }
  gantry(k, len / 2 + 0.05, tracks, era);
  if (cross.length) for (let i = spots.length - 1; i >= 0; i--) if (!free(spots[i][0], spots[i][0], spots[i][1], spots[i][1], 0.17)) spots.splice(i, 1);
  const n = Math.min(spots.length, Math.round(busy));
  // Spread over all the platforms rather than filling one first.
  spots.sort((a, b) => ((a[0] * 97.3 + a[1] * 31.7) % 1) - ((b[0] * 97.3 + b[1] * 31.7) % 1));
  for (let i = 0; i < n; i++) person(k, spots[i][0], PLAT, spots[i][1], r, modern);
  return k.build();
}

/** A black lattice signal bridge over the tracks: a lamp for each. Lamps are lit apart (signalLamps). */
function gantry(k: Kit3, x: number, tracks: number[], era: number): void {
  const c = mixHex(0x18191c, 0x3a3f46, era / 6);
  const s = { metal: 0.4, rough: 0.5 };
  const [z0, z1] = [tracks[0] - 0.165, tracks[tracks.length - 1] + 0.165];
  const h = 0.36;
  for (const z of [z0, z1]) {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.bar([x + a * 0.02, 0, z + b * 0.016], [x + a * 0.012, h, z + b * 0.012], 0.0035, c, s);
    for (let i = 0; i < 5; i++) {
      const [y0, y1] = [i * 0.07 + 0.01, i * 0.07 + 0.078];
      const q = i % 2 ? 1 : -1;
      k.bar([x - q * 0.018, y0, z + 0.014], [x + q * 0.016, y1, z + 0.013], 0.0022, c, s);
      k.bar([x - q * 0.018, y0, z - 0.014], [x + q * 0.016, y1, z - 0.013], 0.0022, c, s);
    }
    k.box(x, 0.012, z, 0.07, 0.07, 0.055, 0x8d877a);
  }
  for (const y of [h, h + 0.05]) for (const o of [-0.013, 0.013]) k.bar([x + o, y, z0], [x + o, y, z1], 0.0035, c, s);
  const n = Math.max(3, Math.round((z1 - z0) / 0.06));
  for (let i = 0; i < n; i++) {
    const a = z0 + ((z1 - z0) * i) / n;
    const b = z0 + ((z1 - z0) * (i + 1)) / n;
    for (const o of [-0.013, 0.013]) k.bar([x + o, i % 2 ? h : h + 0.05, a], [x + o, i % 2 ? h + 0.05 : h, b], 0.0022, c, s);
  }
  for (const z of tracks) {
    k.box(x, h + 0.072, z, 0.02, 0.05, 0.012, c, s);
    for (const e of [1, -1]) k.cyl(x + e * 0.0115, h + 0.09, z, 0.021, 0.004, 'x', 0x101113, { seg: 14, rough: 0.8 });
  }
}
/** Where a station's signal lamps are, in its frame. */
export function lampSpots(tracks: number[], len: number): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const z of tracks) for (const e of [1, -1]) out.push([len / 2 + 0.05 + e * 0.015, 0.36 + 0.09, z]);
  return out;
}
