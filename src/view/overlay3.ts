// Marks drawn over the land: planned track, served squares, the square under the pointer.
import * as THREE from 'three';
import type { Heights } from './heights';

export class Overlay3 {
  readonly group = new THREE.Group();
  private pos: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  private meshes: THREE.Mesh[] = [];
  private dirty = false;

  constructor(private heights: Heights) {
    // Drawn twice: clearly where in view, faintly where trees or hills stand in front.
    for (const hidden of [true, false]) {
      const m = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, opacity: hidden ? 0.45 : 0.75, depthFunc: hidden ? THREE.GreaterDepth : THREE.LessEqualDepth }),
      );
      m.frustumCulled = false;
      m.renderOrder = 8;
      this.meshes.push(m);
      this.group.add(m);
    }
  }
  clear(): void {
    this.pos.length = this.col.length = this.idx.length = 0;
    this.dirty = true;
  }
  private y(x: number, z: number, lift: number): number {
    return Math.max(0.02, this.heights.trackY(x, z)) + lift;
  }
  private vert(x: number, y: number, z: number, c: THREE.Color, a: number): number {
    this.pos.push(x, y, z);
    this.col.push(c.r, c.g, c.b, a);
    return this.pos.length / 3 - 1;
  }
  fill(x: number, y: number, color: number, alpha: number): void {
    const c = new THREE.Color(color);
    const v: number[] = [];
    for (let j = 0; j <= 2; j++) for (let i = 0; i <= 2; i++) v.push(this.vert(x + i / 2, this.y(x + i / 2, y + j / 2, 0.056), y + j / 2, c, alpha));
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 2; i++) {
        const a = j * 3 + i;
        this.idx.push(v[a], v[a + 3], v[a + 1], v[a + 1], v[a + 3], v[a + 4]);
      }
    this.dirty = true;
  }
  /** A band `w` squares wide along points, lying on the land. */
  line(pts: [number, number][], w: number, color: number, alpha: number, lift = 0.07): void {
    const c = new THREE.Color(color);
    // Cut long pieces so the band follows the ground.
    const fine: [number, number][] = [];
    pts.forEach((p, k) => {
      if (!k) return void fine.push(p);
      const q = pts[k - 1];
      const n = Math.max(1, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 0.25));
      for (let j = 1; j <= n; j++) fine.push([q[0] + ((p[0] - q[0]) * j) / n, q[1] + ((p[1] - q[1]) * j) / n]);
    });
    let prev: [number, number] | null = null;
    fine.forEach((p, k) => {
      const a = fine[Math.max(0, k - 1)];
      const b = fine[Math.min(fine.length - 1, k + 1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = (-(b[1] - a[1]) / l) * w * 0.5;
      const nz = ((b[0] - a[0]) / l) * w * 0.5;
      const y = this.y(p[0], p[1], lift);
      const e: [number, number] = [this.vert(p[0] + nx, y, p[1] + nz, c, alpha), this.vert(p[0] - nx, y, p[1] - nz, c, alpha)];
      if (prev) this.idx.push(prev[0], prev[1], e[0], e[0], prev[1], e[1]);
      prev = e;
    });
    this.dirty = true;
  }
  outline(x: number, y: number, w: number, color: number, alpha: number): void {
    const i = w / 2;
    this.line([[x + i, y], [x + i, y + 1 - i], [x + 1 - i, y + 1 - i], [x + 1 - i, y + i], [x, y + i]], w, color, alpha);
  }
  /** Sends changes to the graphics card (once a frame). */
  flush(): void {
    if (!this.dirty) return;
    this.dirty = false;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 4));
    g.setIndex(this.idx);
    this.meshes[0].geometry.dispose();
    for (const m of this.meshes) {
      m.geometry = g;
      m.visible = this.idx.length > 0;
    }
  }
}
