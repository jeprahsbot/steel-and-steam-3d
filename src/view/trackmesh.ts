// Track in 3D, one block of the map at a time: ballast, sleepers, rails, crossovers, buffer
// stops, stone and timber bridges, and tunnel mouths. The lines come from curves.ts.

import * as THREE from 'three';
import { DX, DY, Kind, opposite, type World } from '../world';
import { axisNormal, canCrossover, edgeOffset } from '../lanes';
import { BLOCK } from './ground';
import { cubic, edgePoint, tileRuns, unit, type P2 } from './curves';
import type { Heights } from './heights';
import { Kit3, Tex, mixHex } from './kit3';

/** Half the distance between the rails. */
export const GAUGE = 0.056;
/** Top of the rails above the land. */
export const RAIL_TOP = 0.05;
const BED_TOP = 0.028;
const BED_HALF = 0.135;
const BED_FOOT = 0.205;
const TIE_STEP = 0.082;

const BALLAST = 0x8d8a84;
const TIE = 0x4a3222;
const TIE_NEW = 0x5d402b;
const RAIL = 0xb9b4ac;
const RUST = 0x6a4a36;
const STONE = 0xa7977a;
const TIMBER = 0x7d5b3a;

interface P3 { x: number; y: number; z: number; nx: number; nz: number }

/** Adds height and a sideways direction to each point of a line. */
function lift(pts: P2[], hy: (x: number, z: number) => number): P3[] {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { x: p[0], z: p[1], y: hy(p[0], p[1]), nx: -(b[1] - a[1]) / l, nz: (b[0] - a[0]) / l };
  });
}

/** Sweeps a cross-section (offset sideways, height) along a line. */
function sweep(k: Kit3, line: P3[], prof: [number, number][], color: number, s: Parameters<Kit3['tris']>[2] = {}): void {
  const pos: number[] = [];
  const idx: number[] = [];
  const nor: number[] = [];
  for (let j = 0; j + 1 < prof.length; j++) {
    const [o1, h1] = prof[j];
    const [o2, h2] = prof[j + 1];
    const l = Math.hypot(o2 - o1, h2 - h1) || 1;
    // Outward normal of this strip of the profile (listed from +side over the top to -side).
    const ns = (h1 - h2) / l;
    const ny = (o1 - o2) / l;
    const base = pos.length / 3;
    for (const p of line) {
      pos.push(p.x + p.nx * o1, p.y + h1, p.z + p.nz * o1, p.x + p.nx * o2, p.y + h2, p.z + p.nz * o2);
      nor.push(-p.nx * ns, ny, -p.nz * ns, -p.nx * ns, ny, -p.nz * ns);
    }
    for (let i = 0; i + 1 < line.length; i++) {
      const q = base + i * 2;
      idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  // Wind the triangles to match their normals.
  if (idx.length) {
    const v = (i: number): THREE.Vector3 => new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [v(idx[t]), v(idx[t + 1]), v(idx[t + 2])];
      const n = b.sub(a).cross(c.sub(a));
      if (n.x * nor[idx[t] * 3] + n.y * nor[idx[t] * 3 + 1] + n.z * nor[idx[t] * 3 + 2] < 0) {
        const q = idx[t + 1];
        idx[t + 1] = idx[t + 2];
        idx[t + 2] = q;
      }
    }
  }
  g.setIndex(idx);
  k.add(g, color, s);
  g.dispose();
}

export interface TrackGeo {
  main: THREE.BufferGeometry | null;
  /** Sleepers, left out from far away. */
  ties: THREE.BufferGeometry | null;
}

/** The track of one block. `tint` gives a rival railroad's colour for its ballast. */
export function buildTrack(world: World, heights: Heights, bx: number, by: number, tint: (owner: number) => number | null): TrackGeo {
  const k = new Kit3();
  const ties = new Kit3();
  const hy = (x: number, z: number): number => heights.trackY(x, z);
  const x1 = Math.min(world.w, (bx + 1) * BLOCK);
  const y1 = Math.min(world.h, (by + 1) * BLOCK);
  for (let y = by * BLOCK; y < y1; y++)
    for (let x = bx * BLOCK; x < x1; x++) {
      const i = world.idx(x, y);
      if (!world.track[i]) continue;
      const kind = world.kind[i];
      if (kind === Kind.Tunnel) {
        portals(k, world, heights, x, y);
        continue;
      }
      const bridge = kind === Kind.StoneBridge || kind === Kind.WoodenBridge;
      const own = tint(world.owner[i]);
      const bed = own === null ? BALLAST : mixHex(BALLAST, own, 0.5);
      const runs = tileRuns(world, x, y);
      if (world.crossover[i] && canCrossover(world, x, y)) {
        const d = [0, 1, 2, 3].find((q) => world.track[i] & (1 << q))!;
        const n = world.tracksAt(x, y);
        const order = Array.from({ length: n }, (_, q) => q).sort((p, q) => edgeOffset(world, x, y, d, p) - edgeOffset(world, x, y, d, q));
        for (let j = 0; j + 1 < n; j++)
          for (const [p, q] of [[order[j], order[j + 1]], [order[j + 1], order[j]]]) {
            const a = edgePoint(world, x, y, opposite(d), p);
            const b = edgePoint(world, x, y, d, q);
            const pts: P2[] = [];
            for (let s = 0; s <= 10; s++) pts.push(cubic(a, unit(d), b, unit(d), s / 10));
            runs.push({ pts, through: true, main: false, straight: false });
          }
      }
      runs.forEach((r, n) => {
        const line = lift(r.pts, hy);
        // Runs that share ground are set a hair apart so they don't flicker.
        const e = n * 0.0006;
        if (kind === Kind.StoneBridge) sweep(k, line, [[0.17, -0.03], [0.17, 0.02], [-0.17, 0.02], [-0.17, -0.03]], 0x8f866f, { tex: Tex.Stone });
        else if (kind === Kind.WoodenBridge) {
          for (const o of [-0.09, 0.09]) sweep(k, line, [[o + 0.02, -0.02], [o + 0.02, BED_TOP], [o - 0.02, BED_TOP], [o - 0.02, -0.02]], TIMBER, { rough: 0.9 });
        } else {
          // Beside a timber bridge, the stretch still over the water is trestle too.
          const over = heights.woodenNear(x + 0.5, y + 0.5) ? line.map((p) => heights.heightAt(p.x, p.z) < p.y - 0.09) : null;
          if (!over || !over.some(Boolean)) sweep(k, line, [[BED_FOOT, -0.05], [BED_HALF, BED_TOP - e], [-BED_HALF, BED_TOP - e], [-BED_FOOT, -0.05]], bed, { rough: 1, tex: Tex.Gravel });
          else {
            for (let a0 = 0; a0 + 1 < line.length; ) {
              let a1 = a0 + 1;
              const wet = over[a0] || over[a1];
              while (a1 + 1 < line.length && (over[a1] || over[a1 + 1]) === wet) a1++;
              const part = line.slice(a0, a1 + 1);
              if (wet) {
                for (const o of [-0.09, 0.09]) sweep(k, part, [[o + 0.02, -0.02], [o + 0.02, BED_TOP], [o - 0.02, BED_TOP], [o - 0.02, -0.02]], TIMBER, { rough: 0.9 });
                trestle(k, heights, [part]);
              } else sweep(k, part, [[BED_FOOT, -0.05], [BED_HALF, BED_TOP - e], [-BED_HALF, BED_TOP - e], [-BED_FOOT, -0.05]], bed, { rough: 1, tex: Tex.Gravel });
              a0 = a1;
            }
          }
        }
        for (const o of [-GAUGE, GAUGE]) {
          sweep(k, line, [[o + 0.0075, 0.034], [o + 0.0075, RAIL_TOP - 0.004]], RUST, { rough: 0.8, metal: 0.3 });
          sweep(k, line, [[o - 0.0075, RAIL_TOP - 0.004], [o - 0.0075, 0.034]], RUST, { rough: 0.8, metal: 0.3 });
          sweep(k, line, [[o + 0.0075, RAIL_TOP - 0.004], [o + 0.005, RAIL_TOP + e * 0.3], [o - 0.005, RAIL_TOP + e * 0.3], [o - 0.0075, RAIL_TOP - 0.004]], RAIL, { rough: 0.3, metal: 0.85 });
        }
        sleepers(ties, line, bridge ? 0.03 : BED_TOP, n);
      });
      stops(k, world, heights, x, y, runs);
      if (kind === Kind.StoneBridge) stoneBridge(k, world, heights, x, y, runs.map((r) => lift(r.pts, hy)));
      if (kind === Kind.WoodenBridge) trestle(k, heights, runs.map((r) => lift(r.pts, hy)));
    }
  return { main: k.empty ? null : k.build(), ties: ties.empty ? null : ties.build() };
}

function sleepers(k: Kit3, line: P3[], y0: number, run: number): void {
  let len = 0;
  const cum = [0];
  for (let i = 1; i < line.length; i++) cum.push((len += Math.hypot(line[i].x - line[i - 1].x, line[i].z - line[i - 1].z)));
  const n = Math.max(1, Math.round(len / TIE_STEP));
  const step = len / n;
  let i = 0;
  const top = y0 + 0.013 - run * 0.0008;
  for (let t = 0; t < n; t++) {
    const s = (t + 0.5) * step;
    while (i < line.length - 2 && cum[i + 1] < s) i++;
    const f = (s - cum[i]) / (cum[i + 1] - cum[i] || 1);
    const a = line[i];
    const b = line[i + 1];
    const x = a.x + (b.x - a.x) * f;
    const y = a.y + (b.y - a.y) * f;
    const z = a.z + (b.z - a.z) * f;
    const h = (Math.sin(x * 91.7 + z * 47.3) * 43758.5) % 1;
    k.push();
    k.move(x, y + top - 0.012, z);
    k.turn(Math.atan2(a.nx, a.nz) + h * 0.05);
    k.box(0, 0, 0, 0.034, 0.026, 0.212 + h * 0.008, mixHex(TIE, TIE_NEW, Math.abs(h)), { rough: 0.95 });
    k.pop();
  }
}

/** Buffer stops where a track simply ends beside others that go on. */
function stops(k: Kit3, world: World, heights: Heights, x: number, y: number, runs: { pts: P2[]; through: boolean }[]): void {
  const i = world.idx(x, y);
  if (!world.single[i] || world.stationId[i] || world.tracksAt(x, y) < 2) return;
  for (const r of runs) {
    if (r.through) continue;
    const [a, b] = [r.pts[0], r.pts[1]];
    const yaw = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
    k.at(a[0], heights.trackY(a[0], a[1]), a[1], () => {
      for (const z of [-GAUGE, GAUGE]) {
        k.bar([0.02, 0.03, z], [0.02, 0.13, z], 0.01, 0x3a3a3c, { metal: 0.6, rough: 0.5 });
        k.bar([-0.06, 0.03, z], [0.02, 0.12, z], 0.008, 0x3a3a3c, { metal: 0.6, rough: 0.5 });
      }
      k.box(0.03, 0.115, 0, 0.022, 0.036, 0.17, 0xb03a2a);
      k.box(0.0315, 0.115, 0, 0.022, 0.012, 0.171, 0xe8e2d4);
    }, yaw);
  }
}

/** The outer sides of a bridge's deck: one pair of lines, whatever the number of tracks. */
function outline(lines: P3[][]): { left: P3[]; right: P3[] } | null {
  const main = lines.filter((l) => l.length > 2);
  if (!main.length) return null;
  const mid = (l: P3[]): P3 => l[l.length >> 1];
  const m = mid(main[0]);
  const across = (l: P3[]): number => (mid(l).x - m.x) * m.nx + (mid(l).z - m.z) * m.nz;
  const sorted = [...main].sort((a, b) => across(a) - across(b));
  return { right: sorted[0], left: sorted[sorted.length - 1] };
}

function stoneBridge(k: Kit3, world: World, heights: Heights, x: number, y: number, lines: P3[][]): void {
  const o = outline(lines);
  if (!o) return;
  const i = world.idx(x, y);
  const mask = world.track[i];
  const straight = [0, 1, 2, 3].find((d) => mask === ((1 << d) | (1 << (d + 4))));
  const parapet = (l: P3[], s: number): void => {
    sweep(k, l, [[s * 0.17 + 0.014, -0.02], [s * 0.17 + 0.014, 0.075], [s * 0.17 - 0.014, 0.075], [s * 0.17 - 0.014, -0.02]], STONE, { tex: Tex.Stone });
    sweep(k, l, [[s * 0.17 + 0.021, 0.072], [s * 0.17 + 0.021, 0.086], [s * 0.17 - 0.021, 0.086], [s * 0.17 - 0.021, 0.072]], 0xb9ab8e);
  };
  parapet(o.right, -1);
  parapet(o.left, 1);
  // The bottom: a pier at each end of the square and an arch between.
  const dx = o.left[o.left.length >> 1].x - o.right[o.right.length >> 1].x;
  const dz = o.left[o.left.length >> 1].z - o.right[o.right.length >> 1].z;
  const width = Math.hypot(dx, dz) + 0.34;
  if (straight !== undefined) {
    const len = Math.hypot(DX[straight], DY[straight]);
    const cy = heights.trackY(x + 0.5, y + 0.5);
    const arches = len > 1.2 ? 2 : 1;
    const span = len / arches;
    k.at(x + 0.5 + (o.left[o.left.length >> 1].x + o.right[o.right.length >> 1].x) / 2 - (x + 0.5), cy, (o.left[o.left.length >> 1].z + o.right[o.right.length >> 1].z) / 2, () => {
      for (let a = 0; a < arches; a++) {
        const c = -len / 2 + span * (a + 0.5);
        const sh = new THREE.Shape();
        const r = span / 2 - 0.075;
        const foot = -0.55;
        const spring = -0.22;
        sh.moveTo(c - span / 2, foot);
        sh.lineTo(c - span / 2, 0);
        sh.lineTo(c + span / 2, 0);
        sh.lineTo(c + span / 2, foot);
        sh.lineTo(c + r, foot);
        sh.lineTo(c + r, spring);
        sh.absellipse(c, spring, r, 0.17, 0, Math.PI, false, 0);
        sh.lineTo(c - r, foot);
        k.extrude(sh, -width / 2 + 0.012, width / 2 - 0.012, STONE, { tex: Tex.Stone, curve: 14 });
        // The ring of the arch, picked out in paler stone.
        for (const s of [-1, 1]) {
          const ring = new THREE.Shape();
          ring.absellipse(c, spring, r + 0.03, 0.2, 0, Math.PI, false, 0);
          ring.absellipse(c, spring, r, 0.17, Math.PI, 0, true, 0);
          k.extrude(ring, s > 0 ? width / 2 - 0.013 : -width / 2 - 0.001, s > 0 ? width / 2 + 0.001 : -width / 2 + 0.013, 0xc4b796, { curve: 14 });
        }
      }
      // Buttresses with pointed cutwaters where the piers stand.
      for (let a = 0; a <= arches; a++) for (const s of [-1, 1]) {
        k.box(-len / 2 + span * a, -0.25, s * (width / 2 + 0.012), 0.12, 0.6, 0.05, 0x9c8d70, { tex: Tex.Stone });
        k.box(-len / 2 + span * a, 0.055, s * (width / 2 - 0.004), 0.1, 0.12, 0.06, 0xb2a283, { tex: Tex.Stone });
        k.box(-len / 2 + span * a, 0.12, s * (width / 2 - 0.004), 0.12, 0.016, 0.08, 0xc4b796);
      }
    }, -Math.atan2(DY[straight], DX[straight]));
  } else {
    sweep(k, o.right, [[-0.17, -0.02], [-0.17, -0.1]], STONE, { tex: Tex.Stone });
    sweep(k, o.left, [[0.17, -0.1], [0.17, -0.02]], STONE, { tex: Tex.Stone });
    const l = lines[0];
    for (const p of [l[0], l[l.length >> 1], l[l.length - 1]]) k.at(p.x, p.y, p.z, () => k.box(0, -0.29, 0, 0.13, 0.52, width - 0.02, STONE, { tex: Tex.Stone }), -Math.atan2(-p.nx, p.nz));
  }
}

/** A timber trestle: bents of posts with cross-braces. */
function trestle(k: Kit3, heights: Heights, lines: P3[][]): void {
  for (const l of lines) {
    let along = 0;
    let next = 0.02;
    for (let i = 0; i < l.length; i++) {
      if (i) along += Math.hypot(l[i].x - l[i - 1].x, l[i].z - l[i - 1].z);
      if (along < next && i !== l.length - 1) continue;
      next += 0.24;
      const p = l[i];
      const foot = Math.min(-0.1, heights.heightAt(p.x, p.z) - p.y - 0.05);
      k.at(p.x, p.y, p.z, () => {
        for (const [z0, z1] of [[-0.05, -0.05], [0.05, 0.05], [-0.1, -0.17], [0.1, 0.17]]) k.bar([0, -0.02, z0], [0, foot, z1], 0.012, TIMBER, { rough: 0.95 });
        k.box(0, -0.02, 0, 0.034, 0.03, 0.27, mixHex(TIMBER, 0x000000, 0.15), { rough: 0.95 });
        k.bar([0.012, -0.03, -0.12], [0.012, foot * 0.8, 0.13], 0.008, 0x8d6a45, { rough: 0.95 });
        k.bar([-0.012, -0.03, 0.12], [-0.012, foot * 0.8, -0.13], 0.008, 0x8d6a45, { rough: 0.95 });
      }, -Math.atan2(-p.nx, p.nz));
    }
  }
}

/** A stone mouth where the line goes into a mountain. */
function portals(k: Kit3, world: World, heights: Heights, x: number, y: number): void {
  const mask = world.track[world.idx(x, y)];
  for (let d = 0; d < 8; d++) {
    if (!(mask & (1 << d))) continue;
    const nx = x + DX[d];
    const ny = y + DY[d];
    if (world.inBounds(nx, ny) && world.kind[world.idx(nx, ny)] === Kind.Tunnel) continue;
    const n = Math.max(1, world.tracksAt(x, y));
    const [px, py] = [x + 0.5 + DX[d] / 2, y + 0.5 + DY[d] / 2];
    const yy = heights.trackY(px, py);
    const w = 0.17 + (n - 1) * 0.15;
    axisNormal(d);
    k.at(px, yy, py, () => {
      // Looking along -x into the hill; the shape lies across the line.
      k.push();
      k.turn(Math.PI / 2);
      const sh = new THREE.Shape();
      sh.moveTo(-w - 0.2, -0.12);
      sh.lineTo(-w - 0.2, 0.36);
      sh.lineTo(-w - 0.08, 0.46);
      sh.lineTo(w + 0.08, 0.46);
      sh.lineTo(w + 0.2, 0.36);
      sh.lineTo(w + 0.2, -0.12);
      sh.lineTo(w, -0.12);
      sh.lineTo(w, 0.17);
      sh.absellipse(0, 0.17, w, 0.17, 0, Math.PI, false, 0);
      sh.lineTo(-w, -0.12);
      k.extrude(sh, -0.34, 0.02, 0x93866e, { tex: Tex.Stone, curve: 14 });
      const ring = new THREE.Shape();
      ring.absellipse(0, 0.17, w + 0.04, 0.21, 0, Math.PI, false, 0);
      ring.absellipse(0, 0.17, w, 0.17, Math.PI, 0, true, 0);
      k.extrude(ring, 0.015, 0.035, 0xbcae90, { curve: 14 });
      k.box(0, 0.47, -0.02, 2 * w + 0.24, 0.03, 0.11, 0xb0a184);
      // The dark inside; the land itself rises over it (heights.ts).
      k.box(0, 0.12, -0.045, 2 * w + 0.05, 0.5, 0.05, 0x050505, { rough: 1 });
      k.pop();
    }, -Math.atan2(DY[d], DX[d]));
  }
}
