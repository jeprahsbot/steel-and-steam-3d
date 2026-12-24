// The engine shed: where a new train is chosen. The engines on sale stand side by side on their
// roads in a lit shed; click one, or step along with the arrows. A second view shows the train
// made up so far. It has its own small renderer, made the first time a train is bought.
import * as THREE from 'three';
import type { CarType, LocoModel } from '../rolling';
import { vehicleModel, wheelShapes } from './engines';
import { Kit3, Tex, lin, modelMaterial } from './kit3';
import { makeRenderer, makeSun, skyReflection } from './light';

const ROAD = 0.42; // between the shed's tracks
const TOP = 0.052; // rail height
const DEEP = 1.5;

export class Shed {
  readonly canvas = document.createElement('canvas');
  readonly strip = document.createElement('canvas');
  onPick: (id: string) => void = () => {};
  private renderer = makeRenderer(this.canvas);
  private hall = new THREE.Scene();
  private yard = new THREE.Scene();
  private cam = new THREE.PerspectiveCamera(30, 2.4, 0.05, 40);
  private side = new THREE.PerspectiveCamera(3.2, 8, 0.5, 90);
  private engines = new THREE.Group();
  private train = new THREE.Group();
  private room = new THREE.Group();
  private material = modelMaterial();
  private wheels = wheelShapes();
  private locos: LocoModel[] = [];
  private key = '';
  private at = 0;
  private goal = 0;
  private raf = 0;
  private last = 0;
  private spot = new THREE.SpotLight(0xffe2b0, 14, 6, 0.42, 0.7, 1.4);

  constructor() {
    const env = skyReflection(this.renderer);
    this.hall.environment = this.yard.environment = env;
    this.hall.environmentIntensity = 0.42;
    this.yard.environmentIntensity = 0.6;
    this.hall.background = new THREE.Color(0x14110d);
    this.hall.fog = new THREE.Fog(0x1c1710, 3.2, 7);
    const sun = makeSun(2048);
    sun.color.set(0xffdca6);
    sun.intensity = 1.9;
    sun.position.set(-2.2, 4, 3.2);
    Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 3, bottom: -3, near: 0.1, far: 12 });
    this.hall.add(sun, sun.target, this.spot, this.spot.target, this.room, this.engines);
    const day = makeSun(1024);
    day.position.set(-3, 5, 5);
    Object.assign(day.shadow.camera, { left: -4, right: 4, top: 2, bottom: -2, near: 0.1, far: 14 });
    this.yard.background = new THREE.Color(0x9fb4b4);
    this.yard.add(day, day.target, this.train);
    const k = new Kit3();
    k.box(0, -0.06, 0, 30, 0.1, 6, 0x6f7a44, { rough: 1 });
    k.box(0, -0.005, 0, 30, 0.03, 0.34, 0x9b9486, { tex: Tex.Gravel, rough: 1 });
    track(k, 15, true);
    const g = new THREE.Mesh(k.build(), this.material);
    g.receiveShadow = true;
    this.yard.add(g);

    this.canvas.className = 'shedview';
    this.strip.className = 'trainview';
    this.canvas.addEventListener('click', (e) => {
      const b = this.canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), this.cam);
      const hit = ray.intersectObjects(this.engines.children, true)[0];
      const n = hit ? (hit.object.userData.n as number) : -1;
      if (this.locos[n]) this.onPick(this.locos[n].id);
    });
    let turned = 0;
    this.canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      turned += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(turned) < 60) return;
      this.step(Math.sign(turned));
      turned = 0;
    }, { passive: false });
  }

  /** The next engine along, left or right. */
  step(d: number): void {
    const n = Math.max(0, Math.min(this.locos.length - 1, this.goal + d));
    if (n !== this.goal) this.onPick(this.locos[n].id);
  }

  private changes = 0;

  show(locos: LocoModel[], id: string, cars: CarType[]): void {
    const key = locos.map((l) => l.id).join();
    this.goal = Math.max(0, locos.findIndex((l) => l.id === id));
    if (key !== this.key) {
      this.key = key;
      this.locos = locos;
      this.at = this.goal;
      this.build();
    }
    this.makeTrain(locos[this.goal], cars);
    this.changes++;
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.frame);
    }
  }

  private vehicle(kind: 'loco' | 'tender' | CarType, id: string, n: number): THREE.Group {
    const v = vehicleModel(kind, id, true);
    const out = new THREE.Group();
    const add = (m: THREE.Mesh): void => {
      m.castShadow = m.receiveShadow = true;
      m.userData.n = n;
      out.add(m);
    };
    add(new THREE.Mesh(v.geo, this.material));
    for (const w of v.wheels) for (const s of [1, -1]) {
      const m = new THREE.InstancedMesh(w.spoked ? this.wheels.spoked : this.wheels.plain, this.material, 1);
      m.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(w.x, w.r, s * 0.056), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s > 0 ? 0 : Math.PI), new THREE.Vector3(w.r, w.r, 1)));
      if (w.spoked) m.setColorAt(0, lin(v.wheelColor));
      add(m);
    }
    // Side rods, at rest.
    for (const q of v.rods) {
      const k = new Kit3();
      const [a, b] = [Math.min(...q.xs), Math.max(...q.xs)];
      const steel = { metal: 0.85, rough: 0.3 };
      for (const s of [1, -1]) {
        if (b > a) k.box((a + b) / 2 + q.r / 2, q.r, s * 0.069, b - a + 0.014, 0.009, 0.005, 0xc9ccd0, steel);
        const pin = q.xs[Math.floor(q.xs.length / 2)] + q.r / 2;
        k.bar([pin, q.r, s * 0.075], [q.cyl - 0.03, Math.max(q.r, 0.038), s * 0.075], 0.0035, 0xc9ccd0, steel);
      }
      if (!k.empty) add(new THREE.Mesh(k.build(), this.material));
    }
    return out;
  }

  /** The hall is as wide as its roads; each engine noses out towards the rope. */
  private build(): void {
    for (const c of [...this.room.children]) (c as THREE.Mesh).geometry.dispose();
    this.room.clear();
    this.engines.clear();
    const n = this.locos.length;
    const k = new Kit3();
    const [x0, x1] = [-ROAD * 3.5, (n + 2.5) * ROAD];
    const mid = (x0 + x1) / 2;
    const w = x1 - x0;
    k.box(mid, -0.05, -0.1, w, 0.1, DEEP * 2 + 1.6, 0x857c6c, { tex: Tex.Stone, rough: 0.8 });
    for (let i = -3; i < n + 3; i++) {
      const x = i * ROAD;
      k.box(x, 0.003, -0.35, 0.2, 0.012, DEEP * 2 - 0.5, 0x4a4238, { tex: Tex.Gravel, rough: 1 });
      k.push();
      k.move(x, 0, -0.35);
      k.turn(Math.PI / 2);
      track(k, DEEP - 0.27, false);
      k.pop();
      // Buffer beam at the end of each road.
      k.box(x, 0.075, 0.82, 0.16, 0.035, 0.03, 0xa8322a);
      for (const s of [-0.05, 0.05]) k.box(x + s, 0.04, 0.83, 0.018, 0.09, 0.03, 0x3a3028);
    }
    // Back wall with tall arched windows, iron columns and roof trusses.
    k.box(mid, 0.75, -1.9, w, 1.6, 0.1, 0x7a4230, { tex: Tex.Brick, rough: 0.9 });
    for (let i = -3; i < n + 3; i++) {
      const x = (i + 0.5) * ROAD;
      const s = new THREE.Shape();
      s.moveTo(x - 0.13, 0.3);
      s.lineTo(x - 0.13, 0.78);
      s.absarc(x, 0.78, 0.13, Math.PI, 0, true);
      s.lineTo(x + 0.13, 0.3);
      k.extrude(s, -1.85, -1.842, 0xffe3ab, { glow: 1.25, curve: 12 });
      for (const o of [-0.045, 0.045]) k.box(x + o, 0.6, -1.838, 0.008, 0.6, 0.008, 0x2a2420);
      for (const y of [0.42, 0.56, 0.7, 0.8]) k.box(x, y, -1.838, 0.26, 0.008, 0.008, 0x2a2420);
      if (i % 2) continue;
      for (const z of [-0.95]) {
        k.cyl(x, 0.5, z, 0.016, 1, 'y', 0x2f4a3c, { seg: 10, metal: 0.3 });
        k.box(x, 0.02, z, 0.07, 0.05, 0.07, 0x6a6254);
        k.cyl(x, 0.93, z, 0.03, 0.03, 'y', 0xb8923e, { seg: 12, metal: 0.7, rough: 0.35 });
        // A lamp on a bracket.
        k.cyl(x, 0.72, z + 0.11, 0.05, 0.03, 'y', 0x24352c, { seg: 14, r2: 0.015 });
        k.ball(x, 0.7, z + 0.11, 0.02, 0.02, 0.02, 0xffe9b8, { glow: 2.2, seg: 10 });
        k.bar([x, 0.76, z], [x, 0.74, z + 0.11], 0.005, 0x24352c);
      }
    }
    for (const z of [-0.95, -1.5]) for (const y of [1, 1.14]) k.box(mid, y, z, w, 0.022, 0.022, 0x2c3a33, { metal: 0.3 });
    // The rope that keeps visitors back.
    const posts = Math.ceil(w / ROAD);
    for (let i = 0; i < posts; i++) {
      const x = x0 + (i + 0.5) * ROAD;
      k.cyl(x, 0.075, 1.03, 0.007, 0.15, 'y', 0xcfa040, { seg: 10, metal: 0.85, rough: 0.25 });
      k.cyl(x, 0.006, 1.03, 0.025, 0.012, 'y', 0xcfa040, { seg: 16, metal: 0.85, rough: 0.25 });
      k.ball(x, 0.158, 1.03, 0.012, 0.012, 0.012, 0xe2bc62, { seg: 12, metal: 0.85, rough: 0.2 });
      const drop = (t: number): number => 0.135 - Math.sin(t * Math.PI) * 0.045;
      for (let j = 0; j < 8; j++) k.bar([x + (j / 8) * ROAD, drop(j / 8), 1.03], [x + ((j + 1) / 8) * ROAD, drop((j + 1) / 8), 1.03], 0.0055, 0x8c1f26, { rough: 0.8 });
    }
    const room = new THREE.Mesh(k.build(), this.material);
    room.castShadow = room.receiveShadow = true;
    this.room.add(room);
    this.locos.forEach((m, i) => {
      const g = this.vehicle('loco', m.id, i);
      if (!m.power) {
        const t = this.vehicle('tender', m.id, i);
        t.position.x = -0.56;
        g.add(t);
      }
      g.position.set(i * ROAD, TOP, 0.42);
      g.rotation.y = -Math.PI / 2;
      this.engines.add(g);
    });
  }

  private makeTrain(m: LocoModel, cars: CarType[]): void {
    for (const o of this.train.children) for (const c of o.children) if (c instanceof THREE.InstancedMesh) c.dispose();
    this.train.clear();
    let x = 0;
    const put = (kind: 'loco' | 'tender' | CarType): void => {
      const g = this.vehicle(kind, m.id, 0);
      const geo = vehicleModel(kind, m.id, true).geo;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const b = geo.boundingBox!;
      g.position.set(x - b.max.x, TOP, 0);
      x -= b.max.x - b.min.x + 0.012;
      this.train.add(g);
    };
    put('loco');
    if (!m.power) put('tender');
    for (const c of cars) put(c);
    this.train.position.x = -x / 2;
    this.train.userData.len = -x;
  }

  /** What was last drawn: nothing in the shed moves by itself, so it is only drawn again when this changes. */
  private seen = '';

  private frame = (now: number): void => {
    // Stops by itself when its window has gone.
    if (!this.canvas.isConnected) {
      this.raf = 0;
      return;
    }
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.at += (this.goal - this.at) * (still ? 1 : 1 - Math.exp(-dt * 7));
    if (Math.abs(this.goal - this.at) < 0.0005) this.at = this.goal;
    const seen = [this.at, this.changes, this.canvas.clientWidth, this.canvas.clientHeight, this.strip.clientWidth, this.strip.clientHeight, devicePixelRatio].join();
    if (seen === this.seen) return;
    this.seen = seen;
    const x = this.at * ROAD;
    this.draw(this.strip, () => {
      const len = Math.max(1.7, (this.train.userData.len as number) + 0.4);
      const aspect = this.side.aspect;
      const d = len / aspect / 2 / Math.tan((this.side.fov * Math.PI) / 360);
      this.side.position.set(d * 0.12, 0.12 + d * 0.1, d);
      this.side.lookAt(0, 0.13, 0);
      this.renderer.render(this.yard, this.side);
    }, this.side);
    this.draw(null, () => {
      this.cam.position.set(x + 0.62, 0.52, 1.95);
      this.cam.lookAt(x + 0.02, 0.13, 0.3);
      this.spot.position.set(x + 0.35, 1.5, 1.6);
      this.spot.target.position.set(x, 0.1, 0.35);
      this.renderer.render(this.hall, this.cam);
    }, this.cam);
  };

  /** Draws at the size a canvas is shown; the strip's picture is copied across. */
  private draw(to: HTMLCanvasElement | null, go: () => void, cam: THREE.PerspectiveCamera): void {
    const el = to ?? this.canvas;
    const [w, h] = [el.clientWidth, el.clientHeight];
    if (!w || !h) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    go();
    if (!to) return;
    const [pw, ph] = [this.canvas.width, this.canvas.height];
    if (to.width !== pw || to.height !== ph) [to.width, to.height] = [pw, ph];
    to.getContext('2d')!.drawImage(this.canvas, 0, 0);
  }
}

/** Two rails and their sleepers along x, `half` each way. */
function track(k: Kit3, half: number, ties: boolean): void {
  for (const z of [-0.056, 0.056]) k.box(0, TOP - 0.009, z, half * 2, 0.018, 0.009, 0xb4b8bc, { metal: 0.85, rough: 0.3 });
  if (ties) for (let x = -half; x < half; x += 0.075) k.box(x, 0.022, 0, 0.034, 0.02, 0.2, 0x4a3325, { tex: Tex.Planks });
}

let shed: Shed | null = null;
/** The one shed, or null where 3D is not to be had. */
export function engineShed(): Shed | null {
  try {
    return (shed ??= new Shed());
  } catch {
    return null;
  }
}
