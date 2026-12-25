// Trains in 3D: every car on the smooth curves of the track, wheels and rods turning, sharing
// models so a hundred trains cost little. A train keeps the last lines it ran along, so its cars
// follow it through a station and stand behind it when it stops.

import * as THREE from 'three';
import { locoById, powerOf } from '../rolling';
import type { Path } from '../pathfind';
import { VEHICLE_LEN, type Train } from '../trains';
import { Kind, turnSize, type World } from '../world';
import { stationAxis, standPoint, type LaneRun } from '../lanes';
import { pathPoint, unit } from './curves';
import { vehicleKey, vehicleModel, wheelShapes, type VehicleModel } from './engines';
import type { Heights } from './heights';
import { Kit3, lin } from './kit3';
import { DUSK } from './light';
import { simplify } from './simplify';
import type { Smoke } from './smoke';
import { RAIL_TOP } from './trackmesh';

const BOGIE = 0.17;
/** How far coupled vehicles overlap, so that their couplers meet. */
const COUPLED = 0.006;
declare const kindsOf: Parameters<typeof vehicleModel>[0][];
/** Points along a path are worked out this far apart and kept. */
const STEP = 0.125;

class Line {
  private pts: Float32Array;
  stamp = -1;
  constructor(readonly path: Path, readonly run: LaneRun | null) {
    this.pts = new Float32Array((Math.ceil(path.length / STEP) + 6) * 3).fill(NaN);
  }
  at(d: number, world: World, heights: Heights, out: THREE.Vector3): void {
    const f = Math.max(0, d / STEP + 2);
    const i = Math.min(this.pts.length / 3 - 2, Math.floor(f));
    const u = f - i;
    for (const j of [i, i + 1]) if (Number.isNaN(this.pts[j * 3])) {
      const p = pathPoint(world, this.path.tiles, this.path.dirs, this.path.cum, this.run, (j - 2) * STEP);
      this.pts[j * 3] = p[0];
      this.pts[j * 3 + 1] = heights.trackY(p[0], p[1]) + RAIL_TOP;
      this.pts[j * 3 + 2] = p[1];
    }
    const a = i * 3;
    const b = a + 3;
    const q = this.pts;
    out.set(q[a] + (q[b] - q[a]) * u, q[a + 1] + (q[b + 1] - q[a + 1]) * u, q[a + 2] + (q[b + 2] - q[a + 2]) * u);
  }
  clear(): void {
    this.pts.fill(NaN);
  }
}

interface Rec {
  /** The line it is on, then those before it, newest first. */
  lines: Line[];
  /** Distance the wheels have rolled before this line. */
  rolled: number;
  seen: number;
  puffAt: number;
}
export interface Placed { train: Train; x: number; y: number; z: number }

class Pool {
  mesh: THREE.InstancedMesh;
  n = 0;
  constructor(private geo: THREE.BufferGeometry, private mat: THREE.Material, private group: THREE.Group, private tinted: boolean, private cap = 16, private solid = true) {
    this.mesh = this.make(cap);
  }
  private make(cap: number): THREE.InstancedMesh {
    const m = new THREE.InstancedMesh(this.geo, this.mat, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (this.tinted) m.setColorAt(0, new THREE.Color(1, 1, 1));
    m.frustumCulled = false;
    m.castShadow = m.receiveShadow = this.solid;
    if (!this.solid) m.renderOrder = 3;
    this.group.add(m);
    return m;
  }
  push(mat: THREE.Matrix4, color?: THREE.Color): void {
    if (this.n >= this.cap) {
      const old = this.mesh;
      this.cap *= 2;
      this.mesh = this.make(this.cap);
      this.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
      if (this.tinted) this.mesh.instanceColor!.array.set(old.instanceColor!.array);
      this.group.remove(old);
      old.dispose();
    }
    this.mesh.setMatrixAt(this.n, mat);
    if (color) this.mesh.setColorAt(this.n, color);
    this.n++;
  }
  done(): void {
    const m = this.mesh;
    m.count = this.n;
    m.visible = this.n > 0;
    if (this.n) {
      m.instanceMatrix.clearUpdateRanges();
      m.instanceMatrix.addUpdateRange(0, this.n * 16);
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) {
        m.instanceColor.clearUpdateRanges();
        m.instanceColor.addUpdateRange(0, this.n * 3);
        m.instanceColor.needsUpdate = true;
      }
    }
    this.n = 0;
  }
}

export class Trains3 {
  readonly group = new THREE.Group();
  /** Where every car in view was last drawn, for clicking on trains. */
  placed: Placed[] = [];
  private recs = new Map<number, Rec>();
  private pools = new Map<string, Pool>();
  private wheels = wheelShapes();
  private rodGeo: THREE.BufferGeometry;
  private frame = 0;
  /** The pool of light a headlamp throws on the track ahead, once the light goes. */
  private beam = new THREE.MeshBasicMaterial({ map: beamTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0 });
  private beams: Pool;

  constructor(private world: World, private heights: Heights, private mat: THREE.Material, private smoke: Smoke) {
    const k = new Kit3();
    k.box(0, 0, 0, 1, 0.011, 0.006, 0xd4d6da, { metal: 0.85, rough: 0.28 });
    this.rodGeo = k.build();
    this.beams = new Pool(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), this.beam, this.group, false, 16, false);
  }

  /** The track changed: lines must be worked out again. */
  trackChanged(): void {
    for (const r of this.recs.values()) for (const l of r.lines) l.clear();
  }

  private pool(key: string, geo: () => THREE.BufferGeometry, tinted = false): Pool {
    let p = this.pools.get(key);
    if (!p) {
      p = new Pool(geo(), this.mat, this.group, tinted);
      this.pools.set(key, p);
    }
    return p;
  }

  private record(t: Train): Rec {
    let r = this.recs.get(t.id);
    if (!r) {
      r = { lines: [], rolled: 0, seen: 0, puffAt: 0 };
      this.recs.set(t.id, r);
    }
    if (t.path && r.lines[0]?.path !== t.path) {
      const last = r.lines[0];
      const line = new Line(t.path, t.run);
      if (last) r.rolled += last.path.length;
      const a = last?.path.dirs[last.path.dirs.length - 1];
      const end = last?.path.tiles[last.path.tiles.length - 1];
      const start = t.path.tiles[0];
      const on = last && end!.x === start.x && end!.y === start.y && a !== undefined && t.path.dirs.length && turnSize(a, t.path.dirs[0]) <= 2;
      r.lines = on ? [line, ...r.lines].slice(0, 4) : [line];
    } else if (!t.path && r.lines[0]) {
      // Moved by the game (a line taken up under it): forget where it came from.
      const p = r.lines[0].path.tiles;
      const e = p[p.length - 1];
      if (e.x !== t.at.x || e.y !== t.at.y) r.lines = [];
    }
    return r;
  }

  private spans = new Map<string, [number, number]>();
  /** How far a vehicle reaches behind and ahead of its middle. */
  private span(kind: (typeof kindsOf)[number], locoId: string): [number, number] {
    const key = vehicleKey(kind, locoId, false);
    let s = this.spans.get(key);
    if (!s) {
      const g = vehicleModel(kind, locoId, false).geo;
      g.computeBoundingBox();
      s = [g.boundingBox!.min.x, g.boundingBox!.max.x];
      this.spans.set(key, s);
    }
    return s;
  }

  private point(r: Rec, d: number, out: THREE.Vector3): boolean {
    let k = 0;
    while (d < 0 && k + 1 < r.lines.length) {
      k++;
      d += r.lines[k].path.length;
    }
    if (d < -0.2) return false;
    r.lines[k].at(d, this.world, this.heights, out);
    return true;
  }

  /** Places every train near the target. lod: 0 full, 1 plainer, 2 plainest. */
  draw(trains: Train[], tx: number, tz: number, radius: number, lod: 0 | 1 | 2, dt: number, clock: number): void {
    this.frame++;
    this.placed = [];
    const A = new THREE.Vector3();
    const B = new THREE.Vector3();
    const X = new THREE.Vector3();
    const Y = new THREE.Vector3();
    const Z = new THREE.Vector3();
    const M = new THREE.Matrix4();
    const W = new THREE.Matrix4();
    const L = new THREE.Matrix4();
    const c = new THREE.Vector3();
    const white = new THREE.Color(1, 1, 1);
    for (const t of trains) {
      const r = this.record(t);
      r.seen = this.frame;
      const loco = locoById(t.locoId);
      const kinds = powerOf(loco) === 'steam' ? (['loco', 'tender', ...t.cars] as const) : (['loco', ...t.cars] as const);
      const running = t.state === 'running' && !!t.path;
      const line = r.lines[0];
      const head = line ? (running ? Math.min(t.headDist, line.path.length) : line.path.length) : 0;
      if (line) {
        this.point(r, head, c);
        if (Math.hypot(c.x - tx, c.z - tz) > radius + kinds.length * VEHICLE_LEN) continue;
      } else if (Math.hypot(t.at.x - tx, t.at.y - tz) > radius) continue;
      const front = kinds.length - t.cars.length;
      // Each vehicle is set buffer to buffer behind the one in front, by its own length: a short tender leaves no gap.
      let nose = head;
      for (let k = 0; k < kinds.length; k++) {
        const kind = kinds[k];
        if (line) {
          const [rear, fore] = this.span(kind, t.locoId);
          const d = nose - fore;
          nose = d + rear + COUPLED;
          if (!this.point(r, d - BOGIE, A) || !this.point(r, d + BOGIE, B)) break;
        } else {
          // A train just bought: its engine at the platform, its cars behind if the track is straight there.
          if (k) break;
          const p = standPoint(this.world, t.at.x, t.at.y, t.facing, t.track);
          const mask = this.world.track[this.world.idx(t.at.x, t.at.y)];
          const ax = stationAxis(mask);
          const u = unit(turnSize(ax, t.facing) <= 2 ? ax : (ax + 4) & 7);
          const h = this.heights.trackY(p.x, p.y) + RAIL_TOP;
          A.set(p.x - u[0] * BOGIE, h, p.y - u[1] * BOGIE);
          B.set(p.x + u[0] * BOGIE, h, p.y + u[1] * BOGIE);
        }
        c.addVectors(A, B).multiplyScalar(0.5);
        const [mx, my] = [Math.floor(c.x), Math.floor(c.z)];
        // Out of sight in a tunnel.
        if (this.world.inBounds(mx, my) && this.world.kind[this.world.idx(mx, my)] === Kind.Tunnel) continue;
        X.subVectors(B, A).normalize();
        Z.set(-X.z, 0, X.x).normalize();
        Y.crossVectors(Z, X);
        M.makeBasis(X, Y, Z).setPosition(c);
        this.placed.push({ train: t, x: c.x, y: c.y + 0.1, z: c.z });
        const loaded = k >= front && (t.loads[k - front]?.amount ?? 0) > 0.05;
        const model = vehicleModel(kind, t.locoId, loaded);
        const key = vehicleKey(kind, t.locoId, loaded);
        this.pool(`${lod}:${key}`, () => (lod ? simplify(model.geo, lod === 1 ? 0.016 : 0.034) : model.geo)).push(M);
        if (lod < 2) this.gear(model, M, W, L, r.rolled + head, lod, white);
        if (k === 0 && running && t.speed > 0.5 && model.stack) this.exhaust(t, r, model, M, X, dt, clock, lod);
        if (k === 0 && lod < 2 && DUSK.value > 0.05) {
          L.makeScale(1.1, 1, 0.42).setPosition(0.86, 0.012 - RAIL_TOP, 0);
          this.beams.push(W.multiplyMatrices(M, L));
        }
      }
    }
    for (const [id, r] of this.recs) if (r.seen !== this.frame) this.recs.delete(id);
    for (const p of this.pools.values()) p.done();
    this.beam.opacity = DUSK.value * 0.8;
    this.beams.done();
  }

  private gear(v: VehicleModel, M: THREE.Matrix4, W: THREE.Matrix4, L: THREE.Matrix4, rolled: number, lod: number, white: THREE.Color): void {
    const spoked = this.pool(`w1:${lod}`, () => (lod ? simplify(this.wheels.spoked, 0.3) : this.wheels.spoked), true);
    const plain = this.pool(`w0:${lod}`, () => (lod ? simplify(this.wheels.plain, 0.4) : this.wheels.plain), true);
    for (const w of v.wheels)
      for (const s of [1, -1]) {
        const a = -rolled / w.r + (s > 0 ? 0 : Math.PI / 2);
        const f = s > 0 ? a : Math.PI - a;
        const [co, si] = [Math.cos(f), Math.sin(f)];
        // Turned about its axle; the far side is the same wheel seen from the other face.
        L.set(s * co * w.r, -s * si * w.r, 0, w.x, si * w.r, co * w.r, 0, w.r, 0, 0, s, s * 0.056, 0, 0, 0, 1);
        W.multiplyMatrices(M, L);
        (w.spoked ? spoked : plain).push(W, w.spoked ? lin(v.wheelColor) : white);
      }
    if (lod) return;
    const rod = this.pool('rod', () => this.rodGeo);
    for (const q of v.rods)
      for (const s of [1, -1]) {
        const a = -rolled / q.r + (s > 0 ? 0 : Math.PI / 2);
        const [px, py] = [Math.cos(a) * q.r * 0.5, q.r + Math.sin(a) * q.r * 0.5];
        const x0 = Math.min(...q.xs);
        const x1 = Math.max(...q.xs);
        if (x1 > x0) {
          L.makeScale(x1 - x0 + 0.014, 1, 1).setPosition((x0 + x1) / 2 + px, py, s * 0.069);
          rod.push(W.multiplyMatrices(M, L));
        }
        // The main rod, from the crosshead to a crank pin.
        const pin = q.xs[Math.floor(q.xs.length / 2)] + px;
        const cross = q.cyl - 0.055 + px * 0.9;
        const [dx, dy] = [cross - pin, q.r - py];
        const l = Math.hypot(dx, dy);
        L.set((dx / l) * l, -dy / l, 0, (pin + cross) / 2, (dy / l) * l, dx / l, 0, (py + q.r) / 2, 0, 0, 1, s * 0.077, 0, 0, 0, 1);
        rod.push(W.multiplyMatrices(M, L));
      }
  }

  private exhaust(t: Train, r: Rec, v: VehicleModel, M: THREE.Matrix4, X: THREE.Vector3, dt: number, clock: number, lod: number): void {
    if (!dt || lod > 1) return;
    const steam = v.power === 'steam';
    const gap = steam ? Math.max(0.05, 0.13 - t.speed * 0.0006) : 0.1;
    if (clock < r.puffAt) return;
    r.puffAt = clock + gap;
    const p = new THREE.Vector3(v.stack![0], v.stack![1], 0).applyMatrix4(M);
    const j = (k: number): number => (Math.random() - 0.5) * k;
    if (steam) {
      const grey = 0.72 + Math.random() * 0.35;
      this.smoke.puff(p.x, p.y, p.z, X.x * 0.12 + j(0.08), 0.34 + Math.random() * 0.12, X.z * 0.12 + j(0.08), 2.2 + Math.random() * 1.3, 0.03, 0.21 + Math.random() * 0.09, grey, 0.9);
      // Steam from the cylinders at low speed.
      if (!lod && t.speed < 40 && v.rods.length) {
        for (const s of [1, -1]) {
          const q = new THREE.Vector3(v.rods[0].cyl + 0.03, 0.03, s * 0.085).applyMatrix4(M);
          this.smoke.puff(q.x, q.y, q.z, j(0.1) - X.z * s * 0.16, 0.03, j(0.1) + X.x * s * 0.16, 0.7, 0.008, 0.055, 1.05, 0.4);
        }
      }
    } else this.smoke.puff(p.x, p.y, p.z, j(0.05), 0.3, j(0.05), 0.9, 0.012, 0.07, 0.35, 0.32);
  }
}

/** Bright by the engine, fading ahead and to the sides. */
function beamTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const g = c.getContext('2d')!;
  const img = g.createImageData(128, 64);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 128; x++) {
      const u = x / 127;
      const v = (y - 31.5) / 31.5;
      const spread = 0.25 + u * 0.75;
      const a = Math.max(0, 1 - (v / spread) ** 2) * (1 - u) ** 1.4 * Math.min(1, u * 9);
      const i = (y * 128 + x) * 4;
      img.data[i] = 255 * a;
      img.data[i + 1] = 226 * a;
      img.data[i + 2] = 160 * a;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
