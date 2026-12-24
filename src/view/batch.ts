// Gathers many copies of ready-made models into one mesh, quickly: a block of town houses or an
// industry is one draw for the graphics card.

import * as THREE from 'three';

interface Item { g: THREE.BufferGeometry; x: number; y: number; z: number; c: number; s: number; k: number; ky: number; tint: number }

export class Batch {
  private items: Item[] = [];
  private verts = 0;
  private inds = 0;

  /** A copy of `g` at a point, turned by yaw, scaled by k (ky upwards); tint darkens or lightens it. */
  add(g: THREE.BufferGeometry, x: number, y: number, z: number, yaw = 0, k = 1, tint = 1, ky = k): void {
    this.items.push({ g, x, y, z, c: Math.cos(yaw), s: Math.sin(yaw), k, ky, tint });
    this.verts += g.getAttribute('position').count;
    this.inds += g.index!.count;
  }
  get empty(): boolean {
    return !this.items.length;
  }

  build(): THREE.BufferGeometry {
    const pos = new Float32Array(this.verts * 3);
    const nor = new Float32Array(this.verts * 3);
    const col = new Float32Array(this.verts * 3);
    const pbr = new Float32Array(this.verts * 4);
    const fac = new Float32Array(this.verts * 2);
    const idx = new Uint32Array(this.inds);
    let v = 0;
    let q = 0;
    this.items.forEach((it, n) => {
      const p = it.g.getAttribute('position').array;
      const no = it.g.getAttribute('normal').array;
      const co = it.g.getAttribute('color').array;
      const f = it.g.getAttribute('fac').array;
      const count = p.length / 3;
      for (let i = 0; i < count; i++) {
        const a = i * 3;
        const o = (v + i) * 3;
        const x = p[a] * it.k;
        const z = p[a + 2] * it.k;
        pos[o] = it.x + x * it.c + z * it.s;
        pos[o + 1] = it.y + p[a + 1] * it.ky;
        pos[o + 2] = it.z - x * it.s + z * it.c;
        nor[o] = no[a] * it.c + no[a + 2] * it.s;
        nor[o + 1] = no[a + 1];
        nor[o + 2] = -no[a] * it.s + no[a + 2] * it.c;
        col[o] = co[a] * it.tint;
        col[o + 1] = co[a + 1] * it.tint;
        col[o + 2] = co[a + 2] * it.tint;
        // Each building's windows count from their own number, so different ones are lit.
        fac[(v + i) * 2] = f[i * 2] + (n % 97) * 160;
        fac[(v + i) * 2 + 1] = f[i * 2 + 1];
      }
      pbr.set(it.g.getAttribute('pbr').array, v * 4);
      const ix = it.g.index!.array;
      for (let i = 0; i < ix.length; i++) idx[q + i] = ix[i] + v;
      v += count;
      q += ix.length;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('pbr', new THREE.BufferAttribute(pbr, 4));
    g.setAttribute('fac', new THREE.BufferAttribute(fac, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  }
}
