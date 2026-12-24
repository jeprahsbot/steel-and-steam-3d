// A light version of a model for far away: points are snapped to a coarse grid and the triangles
// that vanish are left out.
import * as THREE from 'three';

export function simplify(g: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const p = g.getAttribute('position').array;
  const ix = g.index!.array;
  const snap = (v: number): number => Math.round(v / cell);
  const keep: number[] = [];
  const seen = new Set<string>();
  for (let t = 0; t < ix.length; t += 3) {
    const k = [0, 1, 2].map((j) => {
      const a = ix[t + j] * 3;
      return `${snap(p[a])},${snap(p[a + 1])},${snap(p[a + 2])}`;
    });
    if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) continue;
    const id = [...k].sort().join('|');
    if (seen.has(id)) continue;
    seen.add(id);
    keep.push(ix[t], ix[t + 1], ix[t + 2]);
  }
  const map = new Map<number, number>();
  for (const v of keep) if (!map.has(v)) map.set(v, map.size);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color', 'pbr', 'fac']) {
    const a = g.getAttribute(name);
    const d = new Float32Array(map.size * a.itemSize);
    for (const [from, to] of map) for (let j = 0; j < a.itemSize; j++) d[to * a.itemSize + j] = a.array[from * a.itemSize + j];
    if (name === 'position') for (let j = 0; j < d.length; j++) d[j] = snap(d[j]) * cell;
    out.setAttribute(name, new THREE.BufferAttribute(d, a.itemSize));
  }
  out.setIndex(keep.map((v) => map.get(v)!));
  out.computeBoundingSphere();
  return out;
}
