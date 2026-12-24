// Smooth bodies: a cross-section that changes along the length, for coaches, streamliners and noses.
import * as THREE from 'three';
import type { Kit3, Surf } from './kit3';

/** One cross-section: x along the body, and half the outline from the bottom edge up to the roof's middle. */
export interface Station { x: number; pts: [number, number][] }
export interface Strip extends Surf { color: number }

/** `strips[j]` paints the band between outline points j and j + 1. Ends are closed flat in `cap`. */
export function loft(k: Kit3, st: Station[], strips: Strip[], cap?: Strip): void {
  const m = st[0].pts.length;
  const P = (i: number, j: number, s: number): THREE.Vector3 => new THREE.Vector3(st[i].x, st[i].pts[j][1], st[i].pts[j][0] * s);
  for (const s of [1, -1]) {
    // Soft normals from the neighbours along and around.
    const nrm = (i: number, j: number): THREE.Vector3 => {
      const a = P(Math.min(st.length - 1, i + 1), j, s).sub(P(Math.max(0, i - 1), j, s));
      const b = P(i, Math.min(m - 1, j + 1), s).sub(P(i, Math.max(0, j - 1), s));
      if (j === m - 1) b.set(0, 0, -s);
      const n = a.cross(b).multiplyScalar(s);
      return n.lengthSq() < 1e-16 ? new THREE.Vector3(1, 0, 0) : n.normalize();
    };
    for (let j = 0; j + 1 < m; j++) {
      const pos: number[] = [];
      const nor: number[] = [];
      const idx: number[] = [];
      for (let i = 0; i < st.length; i++) for (const q of [j, j + 1]) {
        const p = P(i, q, s);
        const n = nrm(i, q);
        pos.push(p.x, p.y, p.z);
        nor.push(n.x, n.y, n.z);
      }
      for (let i = 0; i + 1 < st.length; i++) {
        const a = i * 2;
        if (s > 0) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
        else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
      g.setIndex(idx);
      k.add(g, strips[j].color, strips[j]);
      g.dispose();
    }
  }
  if (!cap) return;
  for (const [i, dir] of [[0, -1], [st.length - 1, 1]]) {
    const o = st[i].pts;
    for (let j = 0; j + 1 < m; j++) {
      const [a, b] = [o[j], o[j + 1]];
      const x = st[i].x;
      const q: [number, number, number][] = [[x, a[1], a[0]], [x, a[1], -a[0]], [x, b[1], -b[0]], [x, b[1], b[0]]];
      if (dir > 0) k.quad(q[0], q[1], q[2], q[3], cap.color, cap);
      else k.quad(q[1], q[0], q[3], q[2], cap.color, cap);
    }
  }
}
