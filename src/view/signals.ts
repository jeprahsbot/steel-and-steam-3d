// Signal posts: one wherever a train can wait at the points (trains.ts, waitingPoints).
// Red while a train is held there or has the line only that far, green otherwise.
import * as THREE from 'three';
import { LINE_GAP } from '../lanes';
import { waitingPoints, type Train } from '../trains';
import { DX, DY, type World } from '../world';
import type { Heights } from './heights';

const MAX = 4096;
const POST = 0.17;
const GREEN = new THREE.Color(0x3dff7a);
const RED = new THREE.Color(0xff3326);

export class Signals {
  group = new THREE.Group();
  private posts: THREE.InstancedMesh;
  private lamps: THREE.InstancedMesh;
  private at = new Map<number, number>();
  private red = new Set<number>();
  private stale = true;

  constructor(private world: World, private heights: Heights) {
    const post = new THREE.CylinderGeometry(0.007, 0.009, POST, 6).translate(0, POST / 2, 0);
    this.posts = new THREE.InstancedMesh(post, new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.8 }), MAX);
    this.lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.02, 10, 8), new THREE.MeshBasicMaterial({ toneMapped: false }), MAX);
    this.posts.castShadow = true;
    for (const m of [this.posts, this.lamps]) {
      m.count = 0;
      m.frustumCulled = false;
      this.group.add(m);
    }
  }

  trackChanged(): void {
    this.stale = true;
  }

  private build(): void {
    this.stale = false;
    this.at.clear();
    this.red.clear();
    const m = new THREE.Matrix4();
    let n = 0;
    for (const p of waitingPoints(this.world)) {
      if (n >= MAX) break;
      const l = Math.hypot(DX[p.d], DY[p.d]);
      const [ux, uy] = [DX[p.d] / l, DY[p.d] / l];
      const side = (p.n * LINE_GAP) / 2 + 0.1;
      const x = p.x + 0.5 + ux * 0.32 - uy * side;
      const z = p.y + 0.5 + uy * 0.32 + ux * side;
      const y = this.heights.trackY(x, z);
      this.posts.setMatrixAt(n, m.makeTranslation(x, y, z));
      this.lamps.setMatrixAt(n, m.makeTranslation(x, y + POST + 0.012, z));
      this.lamps.setColorAt(n, GREEN);
      this.at.set((p.y * this.world.w + p.x) * 8 + p.d, n);
      n++;
    }
    this.posts.count = this.lamps.count = n;
    this.posts.instanceMatrix.needsUpdate = this.lamps.instanceMatrix.needsUpdate = true;
    if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
  }

  /** Sets each lamp from the trains. True when a lamp changed or the posts were rebuilt. */
  update(trains: Train[]): boolean {
    let changed = this.stale;
    if (this.stale) this.build();
    const red = new Set<number>();
    for (const t of trains) {
      if (t.hold == null || !t.path) continue;
      const p = t.path.tiles[t.hold];
      const k = this.at.get((p.y * this.world.w + p.x) * 8 + t.path.dirs[t.hold]);
      if (k !== undefined) red.add(k);
    }
    for (const k of red) if (!this.red.has(k)) (this.lamps.setColorAt(k, RED), (changed = true));
    for (const k of this.red) if (!red.has(k)) (this.lamps.setColorAt(k, GREEN), (changed = true));
    this.red = red;
    if (changed && this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
    return changed;
  }
}
