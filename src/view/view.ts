// The 3D view of the game: camera, light, and everything drawn. main.ts tells it what changed;
// the rules never see it. One square of the map is one unit; x runs with the map's x, z with its
// y, and y is up. The camera looks from the south-east, so far away is up the screen.

import * as THREE from 'three';
import { SHIFT_FADE, SHIFT_HOLD, stationGround } from '../lanes';
import type { Train } from '../trains';
import { INDUSTRY_SPAN, Kind, DX, DY, ownerOf, type Station, type Tile, type World } from '../world';
import { BLOCK, Ground } from './ground';
import { Atmosphere } from './atmos';
import { Heights } from './heights';
import { lin, modelMaterial } from './kit3';
import { Labels } from './labels';
import { Tags } from './tags';
import { Signals } from './signals';
import { DUSK, SKY, SUN_DIR, makeRenderer, makeSun, skyReflection } from './light';
import { Overlay3 } from './overlay3';
import { Scenery, eraOf } from './scenery';
import { Smoke } from './smoke';
import { lampSpots, stationFrame, stationModel } from './stations3';
import { buildTrack } from './trackmesh';
import { Trains3, type Placed } from './trains3';

/** Squares across the screen at each zoom level; level 1 shows the whole map. */
const WIDE = [0, 0, 104, 44, 18.5, 6.8, 5.6];
/** Level 6 looks along the land to the horizon. */
const PITCH = [0, 66, 58, 51, 45, 34, 3.5].map((d) => (d * Math.PI) / 180);
export const MAX_ZOOM = WIDE.length - 1;
const FOV = 24;
const WIND = new THREE.Vector2(0.0011, 0.0004);
const MAX_BLOCKS = 260;
/** Below this pitch the horizon and the sky are in sight. */
const LOW = (20 * Math.PI) / 180;
/** How far the land is drawn in the horizon view, in squares. */
const LOW_FAR = 64;

interface Pose { x: number; z: number; wide: number; pitch: number }
interface StationArt { st: Station; mesh: THREE.Mesh; lamps: THREE.Vector3[]; key: string; glow?: THREE.Mesh }

export interface ViewHooks {
  /** The colour of a railroad (rivals only). */
  color: (owner: number) => string | undefined;
  insets: () => { top: number; bottom: number };
  /** How much of the left side the open window covers. */
  windowWidth: () => number;
  home: string;
}

export class View {
  readonly renderer: THREE.WebGLRenderer;
  readonly canvas: HTMLCanvasElement;
  readonly heights: Heights;
  readonly ground: Ground;
  readonly scenery: Scenery;
  readonly overlay: Overlay3;
  readonly labels: Labels;
  readonly tags = new Tags();
  readonly trains: Trains3;
  readonly smoke = new Smoke();
  readonly atmos: Atmosphere;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(FOV, 1, 1, 2000);
  /** Where the camera is going, and where it is. */
  goal: Pose = { x: 0, z: 0, wide: WIDE[2], pitch: PITCH[2] };
  now: Pose = { ...this.goal };
  zoom = 2;
  /** Heights of the bars, taken when the window changes size only: hints that come and go must not nudge the map. */
  private bars = { top: 0, bottom: 0 };
  width = 1;
  height = 1;
  private material = modelMaterial();
  private sun = makeSun(4096);
  private frameNo = 0;
  private track = new Map<number, { main: THREE.Mesh | null; ties: THREE.Mesh | null }>();
  private trackGroup = new THREE.Group();
  private stationGroup = new THREE.Group();
  private stations = new Map<number, StationArt>();
  /** The lamplight that spills from a station's platforms at dusk. */
  private glow = new THREE.MeshBasicMaterial({ map: glowTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, opacity: 0 });
  private glowGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private ribbon: THREE.Mesh | null = null;
  private ribbonStale = true;
  private ribbonWidth = { value: 1 };
  private lamps: THREE.InstancedMesh;
  private dots: THREE.Points;
  private ring: THREE.Mesh;
  private signs: THREE.Sprite[] = [];
  private signTex: THREE.Texture[];
  private frustum = new THREE.Frustum();
  private ray = new THREE.Raycaster();
  private year = 1830;
  private targetY = 0;
  private sharp = Math.min(window.devicePixelRatio || 1, 2);
  /** How long frames take lately against what was asked for: slow machines get fewer pixels. */
  private slow = 1;
  private shadowSize = 4096;
  /** Blocks in view that are still to be built. */
  private missing = 0;

  constructor(readonly world: World, private hooks: ViewHooks, host: HTMLElement) {
    this.renderer = makeRenderer();
    this.canvas = this.renderer.domElement;
    host.append(this.canvas);
    this.scene.background = new THREE.Color(SKY);
    this.scene.fog = new THREE.Fog(SKY, 100, 400);
    this.scene.environment = skyReflection(this.renderer);
    this.scene.environmentIntensity = 0.55;
    this.scene.add(this.sun, this.sun.target);
    this.heights = new Heights(world);
    this.levelFor();
    this.heights.rebuild(0, 0, world.w - 1, world.h - 1);
    this.ground = new Ground(world, this.heights);
    this.scenery = new Scenery(world, this.heights, this.ground, this.material);
    this.overlay = new Overlay3(this.heights);
    this.trains = new Trains3(world, this.heights, this.material, this.smoke);
    this.atmos = new Atmosphere(world, this.material);
    this.scene.add(this.atmos.group);
    this.labels = new Labels(world.cities, hooks.home);
    host.append(this.tags.box, this.labels.box, this.tags.pinBox);
    for (const l of this.labels.cities) {
      const c = l.city!;
      l.x = c.x + 0.5;
      l.z = c.y + 0.5;
      l.y = this.heights.trackY(l.x, l.z) + 0.9;
    }
    this.lamps = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0085, 0.0085, 0.006, 12).rotateZ(Math.PI / 2), new THREE.MeshBasicMaterial({ toneMapped: false }), 2048);
    this.lamps.setColorAt(0, new THREE.Color(1, 1, 1));
    this.lamps.count = 0;
    this.lamps.frustumCulled = false;
    const dg = new THREE.BufferGeometry();
    dg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(3000 * 3), 3));
    dg.setAttribute('color', new THREE.BufferAttribute(new Float32Array(3000 * 4), 4));
    this.dots = new THREE.Points(dg, new THREE.ShaderMaterial({
      transparent: true,
      depthTest: false,
      uniforms: { uPx: { value: 1 } },
      vertexShader: 'attribute vec4 color; varying vec4 c; uniform float uPx; void main() { c = color; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); gl_PointSize = c.a * uPx; }',
      fragmentShader: 'varying vec4 c; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(mix(c.rgb, vec3(0.07, 0.08, 0.1), smoothstep(0.62, 0.72, r)), smoothstep(1.0, 0.86, r)); }',
    }));
    this.dots.frustumCulled = false;
    this.dots.renderOrder = 12;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd24a, transparent: true, opacity: 0.9, depthTest: false, toneMapped: false }));
    this.ring.renderOrder = 7;
    this.ring.visible = false;
    this.signTex = [signTexture('#ff5a4a'), signTexture('#ffb43a')];
    this.posts = new Signals(world, this.heights);
    this.scene.add(this.posts.group);
    this.scene.add(this.ground.group, this.scenery.group, this.trackGroup, this.stationGroup, this.trains.group, this.smoke.mesh, this.overlay.group, this.lamps, this.dots, this.ring);
    this.resize();
  }

  /** Sharpness and shadow size, from the picture setting. */
  setLook(sharp: number, shadow: number): void {
    const s = Math.min(window.devicePixelRatio || 1, sharp);
    if (s !== this.sharp) {
      this.sharp = s;
      this.slow = 1;
      this.renderer.setPixelRatio(s);
      this.renderer.setSize(this.width, this.height);
    }
    if (shadow !== this.shadowSize) {
      this.shadowSize = shadow;
      const l = this.sun.shadow;
      l.mapSize.set(shadow, shadow);
      l.map?.dispose();
      l.map = null;
      l.camera.right = 0; // so that light() sets the frame and bias afresh
    }
  }
  /** True while the map is gliding or blocks in view are still being built. */
  get busy(): boolean {
    const [n, g] = [this.now, this.goal];
    return this.frameNo < 10 || this.missing > 0 || n.x !== g.x || n.z !== g.z || n.wide !== g.wide || n.pitch !== g.pitch;
  }

  // ---------- camera ----------
  resize(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.bars = this.hooks.insets();
    this.renderer.setPixelRatio(this.sharp);
    this.renderer.setSize(this.width, this.height);
    this.goal.wide = this.wideFor(this.zoom);
    this.now.wide = this.goal.wide;
    this.clamp();
    this.aim(this.now);
  }
  private wideFor(level: number): number {
    if (level !== 1) return WIDE[level] * Math.max(0.8, Math.min(1.35, this.width / 1500));
    // The whole map, corner to corner, between the bars.
    const { w, h } = this.world;
    const { top, bottom } = this.bars;
    const across = (w + h) * Math.SQRT1_2;
    const down = across * Math.sin(PITCH[1]) * 1.1;
    return Math.max(across * 1.07, (down * this.width) / Math.max(200, this.height - top - bottom));
  }
  /** Squares to a screen pixel, across, at the middle of the view. */
  get unitsPerPixel(): number {
    return this.now.wide / this.width;
  }
  private dist(p: Pose): number {
    return p.wide / (2 * Math.tan((FOV * Math.PI) / 360) * (this.width / this.height));
  }
  /** Points the camera. The middle of the view is the middle of the screen between the bars. */
  private aim(p: Pose): void {
    const d = this.dist(p);
    const { top, bottom } = this.bars;
    const c = this.camera;
    c.aspect = this.width / this.height;
    c.near = Math.max(0.2, d * 0.12);
    c.far = p.pitch < LOW ? LOW_FAR + 12 : d * 4 + 200;
    c.setViewOffset(this.width, this.height, 0, -(top - bottom) / 2, this.width, this.height);
    const flat = Math.cos(p.pitch) * d * Math.SQRT1_2;
    c.position.set(p.x + flat, this.targetY + Math.sin(p.pitch) * d, p.z + flat);
    c.lookAt(p.x, this.targetY, p.z);
    c.updateMatrixWorld();
  }
  private clamp(): void {
    const { w, h } = this.world;
    const g = this.goal;
    if (this.zoom === 1) {
      g.x = w / 2 + 12;
      g.z = h / 2 + 12;
      return;
    }
    g.x = Math.max(0, Math.min(w, g.x));
    g.z = Math.max(0, Math.min(h, g.z));
  }
  /** Moves the map under the pointer by screen pixels. */
  pan(dx: number, dy: number, glide = false): void {
    const u = this.goal.wide / this.width;
    const r = dx * u * Math.SQRT1_2;
    const d = ((dy * u) / Math.sin(this.goal.pitch)) * Math.SQRT1_2;
    this.goal.x += r + d;
    this.goal.z += d - r;
    this.clamp();
    if (!glide) {
      this.now.x = this.goal.x;
      this.now.z = this.goal.z;
      this.aim(this.now);
    }
  }
  setZoom(level: number, sx: number, sy: number): void {
    const p = this.groundAt(sx, sy);
    this.zoom = level;
    this.goal.wide = this.wideFor(level);
    this.goal.pitch = PITCH[level];
    if (level > 1) {
      // Keep the spot under the pointer where it is.
      for (let k = 0; k < 2; k++) {
        this.aim(this.goal);
        const q = this.groundAt(sx, sy);
        this.goal.x += p.x - q.x;
        this.goal.z += p.y - q.y;
      }
    }
    this.clamp();
    this.aim(this.now);
  }
  /** Goes straight to a zoom level, without the glide. */
  jump(level: number): void {
    this.zoom = level;
    this.goal.wide = this.wideFor(level);
    this.goal.pitch = PITCH[level];
    this.clamp();
    this.now = { ...this.goal };
    this.aim(this.now);
  }
  centreOn(x: number, y: number, glide = false): void {
    this.goal.x = x;
    this.goal.z = y;
    this.clamp();
    if (!glide) {
      this.now.x = this.goal.x;
      this.now.z = this.goal.z;
      this.aim(this.now);
    }
  }

  /** The point of the land under a point of the screen, in squares. */
  groundAt(sx: number, sy: number): { x: number; y: number } {
    this.ray.setFromCamera(new THREE.Vector2((sx / this.width) * 2 - 1, 1 - (sy / this.height) * 2), this.camera);
    const { origin: o, direction: d } = this.ray.ray;
    const at = (t: number): number => {
      const [x, z] = [o.x + d.x * t, o.z + d.z * t];
      const inside = x >= 0 && z >= 0 && x <= this.world.w && z <= this.world.h;
      return o.y + d.y * t - (inside ? Math.max(0, this.heights.trackY(x, z)) : 0);
    };
    // Down to the highest land, then in steps until the ray goes under, then closer by halves.
    const top = 4;
    let t0 = d.y < 0 ? Math.max(0, (o.y - top) / -d.y) : 0;
    const t1 = d.y < 0 ? o.y / -d.y : t0;
    const n = Math.min(240, Math.max(8, Math.ceil((t1 - t0) / 0.12)));
    const step = (t1 - t0) / n;
    let t = t0;
    for (let k = 0; k < n; k++) {
      t = t0 + step;
      if (at(t) <= 0) break;
      t0 = t;
    }
    let hi = t;
    for (let k = 0; k < 12; k++) {
      const m = (t0 + hi) / 2;
      if (at(m) > 0) t0 = m;
      else hi = m;
    }
    return { x: o.x + d.x * hi, y: o.z + d.z * hi };
  }
  private v = new THREE.Vector3();
  project(x: number, y: number, z: number): [number, number, boolean] {
    this.v.set(x, y, z).project(this.camera);
    return [((this.v.x + 1) / 2) * this.width, ((1 - this.v.y) / 2) * this.height, this.v.z < 1];
  }
  /** Where a point of the map is on screen (in squares, on the land). */
  screenOf(x: number, y: number, up = 0): [number, number] {
    const [a, b] = this.project(x, Math.max(0, this.heights.trackY(x, y)) + up, y);
    return [a, b];
  }
  trainAt(sx: number, sy: number): Train | null {
    let best: Placed | null = null;
    const reach = Math.max(14, 0.22 / this.unitsPerPixel);
    let bestD = reach * reach;
    for (const p of this.trains.placed) {
      const [x, y] = this.project(p.x, p.y, p.z);
      const d = (x - sx) ** 2 + (y - sy) ** 2;
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best?.train ?? null;
  }

  // ---------- changes on the map ----------
  setYear(year: number): void {
    this.year = year;
    this.ground.uniforms.uPaved.value = Math.max(0, Math.min(1, (year - 1905) / 25));
    const era = eraOf(year);
    if (era !== this.scenery.era) {
      this.scenery.setYear(year);
      for (const s of this.stations.values()) this.syncStation(s.st);
    }
  }
  /** Squares changed: new ground, track, trees and houses there. */
  changed(tiles: Tile[]): void {
    if (!tiles.length) return;
    if (tiles.some((t) => this.world.industryId[this.world.idx(t.x, t.y)])) this.levelFor(); // built or moved
    // Nearby squares together, so a change at each end of the map doesn't redo all between.
    const cells = new Map<number, [number, number, number, number]>();
    for (const { x, y } of tiles) {
      const k = (y >> 4) * 4096 + (x >> 4);
      const c = cells.get(k);
      if (!c) cells.set(k, [x, y, x, y]);
      else {
        c[0] = Math.min(c[0], x);
        c[1] = Math.min(c[1], y);
        c[2] = Math.max(c[2], x);
        c[3] = Math.max(c[3], y);
      }
    }
    for (const [x0, y0, x1, y1] of cells.values()) {
      // Two squares wider: a new bridge lifts the line leading to it.
      this.ground.update(x0 - 2, y0 - 2, x1 + 2, y1 + 2);
      this.scenery.invalidate(x0 - 2, y0 - 2, x1 + 2, y1 + 2);
      // Track is redrawn further out: a line runs straight on from its platform track for some squares past a station.
      const far = SHIFT_HOLD + SHIFT_FADE + 2;
      this.scenery.invalidate(x0 - far, y0 - far, x1 + far, y1 + far);
      for (let by = Math.floor((y0 - far) / BLOCK); by <= Math.floor((y1 + far) / BLOCK); by++)
        for (let bx = Math.floor((x0 - far) / BLOCK); bx <= Math.floor((x1 + far) / BLOCK); bx++) this.dropTrack(by * this.scenery.nx + bx);
    }
    this.ribbonStale = true;
    this.shadowStale = 3;
    this.trains.trackChanged();
    this.posts.trackChanged();
    for (const s of this.stations.values()) if (tiles.some((t) => Math.abs(t.x - s.st.x) <= 2 && Math.abs(t.y - s.st.y) <= 2)) this.placeStation(s.st);
  }
  private dropTrack(key: number): void {
    const t = this.track.get(key);
    if (!t) return;
    for (const m of [t.main, t.ties]) if (m) {
      this.trackGroup.remove(m);
      m.geometry.dispose();
    }
    this.track.delete(key);
  }

  /** Marks the ground a station stands on as level and bare. */
  private levelFor(): void {
    const { heights, world } = this;
    heights.extraFlat.clear();
    heights.pads.clear();
    // An industry's plot is level too.
    for (const n of world.industries)
      for (let y = n.y; y < n.y + INDUSTRY_SPAN; y++) for (let x = n.x; x < n.x + INDUSTRY_SPAN; x++) if (world.inBounds(x, y)) heights.pads.set(world.idx(x, y), world.idx(n.x, n.y));
    for (const s of this.stations.values()) {
      const i = world.idx(s.st.x, s.st.y);
      heights.pads.set(i, i);
      for (const t of stationGround(world, s.st)) {
        const j = world.idx(t.x, t.y);
        if (world.industryId[j]) continue;
        heights.extraFlat.add(j);
        if (!heights.pads.has(j)) heights.pads.set(j, i);
      }
    }
  }
  syncStation(st: Station): void {
    let s = this.stations.get(st.id);
    if (!s) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
      mesh.castShadow = mesh.receiveShadow = true;
      s = { st, mesh, lamps: [], key: '' };
      this.stations.set(st.id, s);
      this.stationGroup.add(mesh);
    }
    s.st = st;
    this.levelFor();
    this.changed([st, ...stationGround(this.world, st)]);
  }
  syncStations(list: Station[]): void {
    for (const st of list) if (!this.stations.has(st.id)) {
      const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
      mesh.castShadow = mesh.receiveShadow = true;
      this.stations.set(st.id, { st, mesh, lamps: [], key: '' });
      this.stationGroup.add(mesh);
    }
    this.levelFor();
    this.changed(list.flatMap((st) => [st, ...stationGround(this.world, st)]));
  }
  private placeStation(st: Station): void {
    const s = this.stations.get(st.id)!;
    const { world, heights } = this;
    const mask = world.track[world.idx(st.x, st.y)];
    const owner = ownerOf(st);
    const tint = owner ? parseInt((this.hooks.color(owner) ?? '#888888').slice(1), 16) : null;
    const { spot, tracks, len, cross } = mask ? stationFrame(world, st, heights) : { spot: { x: st.x + 0.5, z: st.y + 0.5, y: heights.trackY(st.x + 0.5, st.y + 0.5), yaw: 0 }, tracks: [0], len: 0.98, cross: [] };
    const era = eraOf(this.year);
    const key = [st.kind, tracks.map((t) => t.toFixed(3)).join(), len, era, tint, st.shop ? 1 : 0, cross.map((c) => c[0].toFixed(1) + c[1].toFixed(1)).join()].join('|');
    if (key !== s.key) {
      s.key = key;
      s.mesh.geometry.dispose();
      s.mesh.geometry = stationModel(st.kind, tracks, len, era, tint, st.id, !!st.shop, { annex: 2, depot: 8, station: 18, terminal: 34 }[st.kind], cross);
    }
    s.mesh.position.set(spot.x, spot.y, spot.z);
    s.mesh.rotation.y = spot.yaw;
    if (!s.glow) {
      s.glow = new THREE.Mesh(this.glowGeo, this.glow);
      s.glow.renderOrder = 3;
      this.stationGroup.add(s.glow);
    }
    const [lo, hi] = [Math.min(...tracks), Math.max(...tracks)];
    s.glow.position.set(spot.x, spot.y + 0.058, spot.z).add(new THREE.Vector3(0, 0, (lo + hi) / 2).applyAxisAngle(new THREE.Vector3(0, 1, 0), spot.yaw));
    s.glow.rotation.y = spot.yaw;
    s.glow.scale.set(len + 0.7, 1, hi - lo + 1.0);
    s.mesh.updateMatrixWorld();
    s.lamps = lampSpots(tracks, len).map((p) => new THREE.Vector3(...p).applyMatrix4(s.mesh.matrixWorld));
    const l = this.labels.station(st, (owner && this.hooks.color(owner)) || '#ffe08a');
    l.x = st.x + 0.5;
    l.z = st.y + 0.5;
    l.y = spot.y;
  }
  dropStation(st: Station): void {
    const s = this.stations.get(st.id);
    if (s) {
      const ground = [st, ...stationGround(this.world, st)];
      this.stationGroup.remove(s.mesh);
      if (s.glow) this.stationGroup.remove(s.glow);
      s.mesh.geometry.dispose();
      this.stations.delete(st.id);
      this.labels.dropStation(st.id);
      this.levelFor();
      this.changed(ground);
    }
  }

  // ---------- far-off lines ----------
  /** Every line on the map as a flat band in its railroad's colour, for the wide views. */
  private buildRibbon(): void {
    const { world, heights } = this;
    const pos: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const mine = new THREE.Color(0xfff1c9);
    const base = new THREE.Color(0x2b2521);
    const add = (x0: number, z0: number, x1: number, z1: number, c: THREE.Color, w: number, lift: number): void => {
      const l = Math.hypot(x1 - x0, z1 - z0);
      const [nx, nz] = [(-(z1 - z0) / l) * w, ((x1 - x0) / l) * w];
      const [ex, ez] = [((x1 - x0) / l) * w, ((z1 - z0) / l) * w];
      const b = pos.length / 3;
      for (const [x, z, s, e] of [[x0, z0, 1, -0.5], [x0, z0, -1, -0.5], [x1, z1, 1, 0.5], [x1, z1, -1, 0.5]]) {
        pos.push(x, heights.trackY(x, z) + lift, z);
        nor.push(nx * s + ex * e, 0, nz * s + ez * e);
        col.push(c.r, c.g, c.b);
      }
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    };
    for (const under of [true, false])
      for (let y = 0; y < world.h; y++)
        for (let x = 0; x < world.w; x++) {
          const i = world.idx(x, y);
          const m = world.track[i];
          if (!m) continue;
          const theirs = world.owner[i] ? this.hooks.color(world.owner[i]) : undefined;
          const c = under ? base : theirs ? new THREE.Color(theirs) : mine;
          if (!under && world.kind[i] === Kind.Tunnel) continue;
          for (let d = 0; d < 4; d++) if (m & (1 << d)) {
            const [a, b] = [x + 0.5, y + 0.5];
            add(a, b, a + DX[d], b + DY[d], c, under ? 1 : 0.58, under ? 0.05 : 0.09);
          }
        }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    if (!this.ribbon) {
      const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 });
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uW = this.ribbonWidth;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uW;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += normal * uW;');
      };
      this.ribbon = new THREE.Mesh(g, m);
      this.ribbon.frustumCulled = false;
      this.scene.add(this.ribbon);
    } else {
      this.ribbon.geometry.dispose();
      this.ribbon.geometry = g;
    }
    this.ribbonStale = false;
  }

  // ---------- each frame ----------
  /** The blocks in view, nearest first, and room in time to build those that are missing. */
  private stock(budget: number): void {
    const s = this.scenery;
    const m = new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(m);
    const box = new THREE.Box3();
    const want: [number, number, number][] = [];
    // Shadows and tall things reach in from just outside.
    const pad = this.zoom >= 3 ? 2.5 : 0.5;
    const full = this.zoom >= 2;
    if (full)
      for (let by = 0; by < s.ny; by++)
        for (let bx = 0; bx < s.nx; bx++) {
          box.min.set(bx * BLOCK - pad, -0.2, by * BLOCK - pad);
          box.max.set((bx + 1) * BLOCK + pad, 4, (by + 1) * BLOCK + pad);
          if (this.frustum.intersectsBox(box)) want.push([bx, by, Math.hypot((bx + 0.5) * BLOCK - this.now.x, (by + 0.5) * BLOCK - this.now.z)]);
        }
    want.sort((a, b) => a[2] - b[2]);
    this.missing = 0;
    for (const b of s.blocks.values()) b.group.visible = false;
    for (const t of this.track.values()) for (const q of [t.main, t.ties]) if (q) q.visible = false;
    const t0 = performance.now();
    const close = this.zoom >= 3 || this.now.wide < 70;
    for (const [bx, by] of want) {
      const key = by * s.nx + bx;
      if (close) {
        let t = this.track.get(key);
        if (!t && performance.now() - t0 < budget) {
          const g = buildTrack(this.world, this.heights, bx, by, (o) => {
            const c = o ? this.hooks.color(o) : undefined;
            return c ? parseInt(c.slice(1), 16) : null;
          });
          const mesh = (geo: THREE.BufferGeometry | null): THREE.Mesh | null => {
            if (!geo) return null;
            const q = new THREE.Mesh(geo, this.material);
            q.receiveShadow = true;
            q.castShadow = true;
            q.matrixAutoUpdate = false;
            this.trackGroup.add(q);
            return q;
          };
          t = { main: mesh(g.main), ties: mesh(g.ties) };
          if (t.ties) t.ties.castShadow = false;
          this.track.set(key, t);
        }
        if (!t) this.missing++;
        if (t?.main) t.main.visible = true;
        if (t?.ties) t.ties.visible = this.now.wide < 60;
      }
      let b = s.blocks.get(key);
      if (!b) {
        if (performance.now() - t0 > budget) {
          this.missing++;
          continue;
        }
        b = s.build(bx, by, this.frameNo);
      }
      b.used = this.frameNo;
      b.group.visible = true;
    }
    if (s.blocks.size > MAX_BLOCKS) {
      const old = [...s.blocks].filter(([, b]) => b.used < this.frameNo).sort((a, b) => a[1].used - b[1].used);
      for (const [key] of old.slice(0, s.blocks.size - MAX_BLOCKS)) s.drop(key);
    }
  }

  private light(): void {
    const on = this.now.wide < 80;
    this.sun.castShadow = on;
    const p = this.now;
    // Enough to cover what is seen, the far edge included.
    const low = p.pitch < LOW;
    const r = low ? 15 : on ? p.wide * 0.86 + 1.5 : 20;
    const c = this.sun.shadow.camera;
    if (Math.abs(c.right - r) > r * 0.002) {
      c.left = c.bottom = -r;
      c.right = c.top = r;
      c.near = 1;
      c.far = r * 4 + 12;
      c.updateProjectionMatrix();
      this.sun.shadow.normalBias = 0.004 + (r / this.shadowSize) * 1.2;
      this.sun.shadow.bias = -0.00025;
    }
    // Moved in whole steps of the shadow map, so shadow edges don't crawl.
    const step = ((2 * r) / this.shadowSize) * 8;
    const ahead = low ? 8 : p.wide * 0.12;
    const cx = Math.round((p.x - ahead) / step) * step;
    const cz = Math.round((p.z - ahead) / step) * step;
    this.sun.target.position.set(cx, 0, cz);
    this.sun.position.set(cx, 0, cz).addScaledVector(SUN_DIR, r * 2 + 6);
    this.sun.target.updateMatrixWorld();
    // The shadows are the dearest thing to draw, and while the map is held still only trains and smoke
    // change them: then they are drawn afresh on every second or third frame, not on every one, and
    // hardly at all while the clock is stopped.
    const key = `${cx.toFixed(3)},${cz.toFixed(3)},${r.toFixed(3)},${p.x.toFixed(3)},${p.z.toFixed(3)},${p.pitch.toFixed(4)},${SUN_DIR.x.toFixed(3)},${SUN_DIR.y.toFixed(3)},${SUN_DIR.z.toFixed(3)},${this.shadowSize}`;
    const every = this.running ? (p.wide < 26 ? 2 : 3) : 30;
    this.sun.shadow.autoUpdate = false;
    if (this.missing > 0 || this.scenery.blocks.size !== this.blocksSeen) this.shadowStale = 2;
    this.blocksSeen = this.scenery.blocks.size;
    if (key !== this.shadowKey || this.busy || this.shadowStale > 0 || this.frameNo % every === 0) {
      this.sun.shadow.needsUpdate = true;
      this.shadowKey = key;
      if (this.shadowStale > 0) this.shadowStale--;
    }
  }
  private posts!: Signals;
  private shadowKey = '';
  private blocksSeen = 0;
  /** Frames for which the shadows are still to be drawn afresh, after something on the map changed. */
  private shadowStale = 2;
  private running = false;

  private clock = 0;
  private chimneyAt = 0;

  /** Draws a frame. `dt` is real seconds; `run` is how fast the game's clock turns (0 paused); `due` is the ms this frame was meant to take. */
  frame(dt: number, run: number, trains: Train[], marks: { selected: Train | null; warn: (t: Train) => 0 | 1 | 2 }, due = 1000 / 60): void {
    this.frameNo++;
    this.running = run > 0;
    // Slow machines get fewer pixels rather than fewer frames.
    if (due < 60 && dt < 0.1) this.slow += ((dt * 1000) / due - this.slow) * 0.03;
    if (this.frameNo > 240 && this.frameNo % 90 === 0 && this.slow > 1.5 && this.sharp > 1) {
      this.sharp = Math.max(1, this.sharp - 0.25);
      this.renderer.setPixelRatio(this.sharp);
      this.renderer.setSize(this.width, this.height);
    }
    const k = 1 - Math.exp(-dt * 9);
    const [n, g] = [this.now, this.goal];
    n.x += (g.x - n.x) * k;
    n.z += (g.z - n.z) * k;
    n.wide = Math.exp(Math.log(n.wide) + (Math.log(g.wide) - Math.log(n.wide)) * k);
    n.pitch += (g.pitch - n.pitch) * k;
    if (Math.abs(n.wide / g.wide - 1) < 0.002) n.wide = g.wide;
    if (Math.hypot(g.x - n.x, g.z - n.z) < g.wide * 0.0002) [n.x, n.z] = [g.x, g.z];
    if (Math.abs(g.pitch - n.pitch) < 0.0005) n.pitch = g.pitch;
    this.targetY += (Math.max(0, this.heights.trackY(n.x, n.z)) - this.targetY) * k;
    this.aim(n);
    const d = this.dist(n);
    // The hour of the day: where the sun stands, its colour, and the sky.
    const low = n.pitch < LOW;
    const air = this.atmos;
    air.frame(dt, run > 0, this.camera, n.x, n.z, n.wide, low);
    this.sun.color.copy(air.sunColor);
    this.sun.intensity = air.sunPower;
    this.scene.environmentIntensity = air.env;
    const bright = Math.max(0.12, Math.min(1, air.sunPower / 3.2));
    const fog = this.scene.fog as THREE.Fog;
    if (low) {
      // The land fades into the haze at the horizon.
      fog.near = 10;
      fog.far = LOW_FAR;
      fog.color.copy(air.horizon);
      (this.scene.background as THREE.Color).copy(air.horizon);
    } else {
      fog.near = d * (this.zoom === 1 ? 2 : 1.25);
      fog.far = d * (this.zoom === 1 ? 6 : 4.2);
      fog.color.setHex(SKY).lerp(air.horizon, 0.5).multiplyScalar(bright);
      (this.scene.background as THREE.Color).setHex(SKY).lerp(lin(0x2a3640), Math.max(0, Math.min(1, (n.wide - 25) / 60))).multiplyScalar(bright);
    }
    this.ground.uniforms.uSky.value.copy(air.horizon);
    this.glow.opacity = DUSK.value * 0.85;
    this.ground.uniforms.uCloud.value = 0.2 * bright * (1 - Math.max(0, Math.min(1, (n.wide - 120) / 80)));
    if (run) this.ground.uniforms.uDrift.value.addScaledVector(WIND, dt);

    const pace = run ? Math.min(1.6, 0.7 + run * 0.3) : 0;
    this.clock += dt * pace;
    this.smoke.time.value = this.clock;
    if (run) this.ground.uniforms.uTime.value += dt;
    this.ground.uniforms.uFar.value = Math.max(0, Math.min(1, (n.wide - 60) / 80));
    this.scenery.setDetail(n.wide < 26, n.wide > 72, n.wide < 80);
    this.stock(this.frameNo < 4 ? 400 : 9);

    const map = n.wide > 190;
    const wide = n.wide > 70;
    if (wide && this.ribbonStale) this.buildRibbon();
    if (this.ribbon) this.ribbon.visible = wide;
    this.ribbonWidth.value = map ? n.wide * 0.0016 : 0.17;
    this.stationGroup.visible = !map;
    this.smoke.mesh.visible = !wide;
    for (const s of this.stations.values()) s.mesh.visible = Math.hypot(s.st.x - n.x, s.st.y - n.z) < (low ? LOW_FAR : n.wide * 1.3);

    this.posts.group.visible = !wide;
    if (!wide && this.posts.update(trains)) this.shadowStale = Math.max(this.shadowStale, 1);
    this.trains.group.visible = !map;
    if (map) this.trains.placed = [];
    else this.trains.draw(trains, n.x, n.z, low ? LOW_FAR * 0.7 : n.wide * 1.05 + 1, n.wide < 26 ? 0 : wide ? 2 : 1, dt * pace, this.clock);
    if (!wide && pace && this.clock > this.chimneyAt) {
      this.chimneyAt = this.clock + 0.22;
      for (const b of this.scenery.blocks.values()) if (b.group.visible) for (const [x, y, z] of b.smoke) {
        if (Math.random() > 0.55 || Math.hypot(x - n.x, z - n.z) > (low ? 24 : n.wide)) continue;
        this.smoke.puff(x, y, z, 0.03, 0.2, -0.01, 3.4 + Math.random() * 1.6, 0.018, 0.13 + Math.random() * 0.06, 0.62, 0.34);
      }
    }
    this.smoke.flush();
    this.signals(trains, !wide);
    this.mark(trains, marks, map);
    this.overlay.flush();
    this.light();
    this.renderer.render(this.scene, this.camera);
    const project = (x: number, y: number, z: number): [number, number, boolean] => this.project(x, y, z);
    const names = this.labels.layout(project, this.width, this.height, this.zoom);
    this.tags.layout(project, (x, z) => Math.max(0, this.heights.trackY(x, z)), this.width, this.height, this.zoom, { left: this.hooks.windowWidth(), ...this.bars }, names);
  }

  /** Lamps on the signal bridges: red over a track a train stands on, else green. */
  private signals(trains: Train[], show: boolean): void {
    const l = this.lamps;
    l.count = 0;
    l.visible = show;
    if (!show) return;
    const taken = new Map<number, number>();
    for (const t of trains) if (t.state === 'stopped') {
      const i = this.world.idx(t.at.x, t.at.y);
      taken.set(i, (taken.get(i) ?? 0) | (1 << t.track));
    }
    const m = new THREE.Matrix4();
    const red = new THREE.Color(0xff3a22);
    const green = new THREE.Color(0x3dff8a);
    let n = 0;
    for (const s of this.stations.values()) {
      if (!s.mesh.visible) continue;
      const busy = taken.get(this.world.idx(s.st.x, s.st.y)) ?? 0;
      s.lamps.forEach((p, j) => {
        if (n >= 2048) return;
        const t = j >> 1;
        const stop = (busy >> t) & 1 || (busy >> (s.lamps.length / 2 - 1 - t)) & 1;
        m.makeRotationY(s.mesh.rotation.y).setPosition(p);
        l.setMatrixAt(n, m);
        l.setColorAt(n++, stop ? red : green);
      });
    }
    l.count = n;
    l.instanceMatrix.needsUpdate = true;
    if (l.instanceColor) l.instanceColor.needsUpdate = true;
  }

  private mark(trains: Train[], marks: { selected: Train | null; warn: (t: Train) => 0 | 1 | 2 }, map: boolean): void {
    const at = (t: Train): { x: number; y: number } => (t.path ? this.headOf(t) : { x: t.at.x + 0.5, y: t.at.y + 0.5 });
    const g = this.dots.geometry;
    let n = 0;
    if (map) {
      const p = g.getAttribute('position') as THREE.BufferAttribute;
      const c = g.getAttribute('color') as THREE.BufferAttribute;
      for (const own of [false, true])
        for (const t of trains) {
          if ((t.owner === 0) !== own || n >= 3000) continue;
          const h = at(t);
          const theirs = this.hooks.color(t.owner);
          const q = theirs ? lin(parseInt(theirs.slice(1), 16)) : lin(t.problem ? 0xff5a4a : 0xffffff);
          p.setXYZ(n, h.x, this.heights.trackY(h.x, h.y) + 0.2, h.y);
          c.setXYZW(n++, q.r, q.g, q.b, own ? 11 : 8);
        }
      p.needsUpdate = c.needsUpdate = true;
    }
    g.setDrawRange(0, n);
    this.dots.visible = n > 0;
    (this.dots.material as THREE.ShaderMaterial).uniforms.uPx.value = this.renderer.getPixelRatio();
    let used = 0;
    const px = this.unitsPerPixel;
    if (!map)
      for (const t of trains) {
        const w = marks.warn(t);
        if (!w) continue;
        const h = at(t);
        let s = this.signs[used];
        if (!s) {
          s = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, toneMapped: false }));
          s.renderOrder = 13;
          this.signs.push(s);
          this.scene.add(s);
        }
        used++;
        const tex = this.signTex[w - 1];
        if (s.material.map !== tex) {
          s.material.map = tex;
          s.material.needsUpdate = true;
        }
        const size = Math.max(0.2, 26 * px);
        s.scale.set(size, size, 1);
        s.position.set(h.x, this.heights.trackY(h.x, h.y) + 0.42 + size * 0.5, h.y);
        s.visible = true;
      }
    for (let j = used; j < this.signs.length; j++) this.signs[j].visible = false;
    const sel = marks.selected;
    this.ring.visible = !!sel;
    if (sel) {
      const h = at(sel);
      this.ring.position.set(h.x, this.heights.trackY(h.x, h.y) + 0.08, h.y);
      this.ring.scale.setScalar(Math.max(0.42, 15 * px));
    }
  }
  /** Set by main.ts: the front of a running train. */
  headOf: (t: Train) => { x: number; y: number } = (t) => t.at;
}

function signTexture(color: string): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d')!;
  g.lineJoin = 'round';
  g.beginPath();
  g.moveTo(48, 12);
  g.lineTo(86, 80);
  g.lineTo(10, 80);
  g.closePath();
  g.lineWidth = 14;
  g.strokeStyle = '#1d1f24';
  g.stroke();
  g.lineWidth = 5;
  g.fillStyle = color;
  g.strokeStyle = color;
  g.fill();
  g.stroke();
  g.fillStyle = '#1d1f24';
  g.fillRect(43, 34, 10, 24);
  g.fillRect(43, 64, 10, 10);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** A soft warm patch, brightest in the middle, for lamplight on the ground. */
function glowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const img = g.createImageData(64, 64);
  for (let y = 0; y < 64; y++)
    for (let x = 0; x < 64; x++) {
      const [u, v] = [(x - 31.5) / 31.5, (y - 31.5) / 31.5];
      // A rounded rectangle that fades to nothing at its edge.
      const d = Math.pow(Math.pow(Math.abs(u), 4) + Math.pow(Math.abs(v), 4), 0.25);
      const a = Math.max(0, 1 - d) ** 1.6;
      const i = (y * 64 + x) * 4;
      img.data[i] = 255 * a;
      img.data[i + 1] = 200 * a;
      img.data[i + 2] = 120 * a;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
