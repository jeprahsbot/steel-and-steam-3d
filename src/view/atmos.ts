// The air over the map: the hour of the day (where the sun stands, its colour, dusk and a short night),
// a sky with drifting clouds for the low views, and small living things: gulls over the harbours and
// sailing boats on the bays. Nothing here touches the rules.

import * as THREE from 'three';
import { TERRAIN } from '../terrain';
import type { World } from '../world';
import { Kit3 } from './kit3';
import { DUSK, SUN_DIR } from './light';

export type Daytime = 'changing' | 'morning' | 'noon' | 'evening' | 'dusk';
export const DAYTIME_NAMES: Record<Daytime, string> = { changing: 'Changing', morning: 'Morning', noon: 'Midday', evening: 'Golden evening', dusk: 'Dusk' };
export const DAYTIME_TEXT: Record<Daytime, string> = {
  changing: 'The light moves from morning to dusk and a short night, about every twelve minutes while the clock runs.',
  morning: 'Always a clear morning.',
  noon: 'Always midday: the plainest light, as in earlier versions.',
  evening: 'Always a low golden sun and long shadows.',
  dusk: 'Always dusk, with the lamps lit.',
};
const FIXED: Record<Exclude<Daytime, 'changing'>, number> = { morning: 0.12, noon: 0.4, evening: 0.74, dusk: 0.845 };
const KEY = 'steel-and-steam-3d:daytime';
/** Real seconds for one day of light. */
const DAY_SECONDS = 720;

interface Hour {
  t: number;
  /** Height of the sun in degrees, and where it stands round the compass. */
  el: number;
  az: number;
  sun: [number, number, number];
  power: number;
  top: [number, number, number];
  hor: [number, number, number];
  /** 0 by day, 1 when lamps are lit. */
  dusk: number;
  /** How much the sky lights the shade. */
  env: number;
  night: number;
}

const HOURS: Hour[] = [
  { t: 0.0, el: 20, az: 150, sun: [1, 0.8, 0.62], power: 2.9, top: [0.2, 0.34, 0.6], hor: [0.93, 0.74, 0.58], dusk: 0.3, env: 0.42, night: 0 },
  { t: 0.12, el: 36, az: 148, sun: [1, 0.92, 0.8], power: 3.4, top: [0.13, 0.33, 0.72], hor: [0.60, 0.76, 0.92], dusk: 0, env: 0.55, night: 0 },
  { t: 0.4, el: 54, az: 146, sun: [1, 0.94, 0.84], power: 3.5, top: [0.12, 0.31, 0.70], hor: [0.56, 0.73, 0.92], dusk: 0, env: 0.55, night: 0 },
  { t: 0.62, el: 36, az: 178, sun: [1, 0.88, 0.7], power: 3.4, top: [0.14, 0.30, 0.64], hor: [0.80, 0.78, 0.74], dusk: 0, env: 0.52, night: 0 },
  { t: 0.76, el: 23, az: 196, sun: [1, 0.74, 0.46], power: 3.4, top: [0.18, 0.27, 0.5], hor: [0.98, 0.72, 0.46], dusk: 0.3, env: 0.7, night: 0 },
  { t: 0.845, el: 14, az: 206, sun: [1, 0.55, 0.34], power: 2.4, top: [0.1, 0.14, 0.32], hor: [0.9, 0.48, 0.3], dusk: 1, env: 0.74, night: 0.25 },
  { t: 0.9, el: 34, az: 206, sun: [0.55, 0.66, 1], power: 1.0, top: [0.02, 0.035, 0.09], hor: [0.08, 0.11, 0.2], dusk: 1, env: 0.42, night: 1 },
  { t: 0.955, el: 34, az: 150, sun: [0.55, 0.66, 1], power: 1.0, top: [0.02, 0.035, 0.09], hor: [0.08, 0.11, 0.2], dusk: 1, env: 0.42, night: 1 },
  { t: 1.0, el: 20, az: 150, sun: [1, 0.8, 0.62], power: 2.9, top: [0.2, 0.34, 0.6], hor: [0.93, 0.74, 0.58], dusk: 0.3, env: 0.42, night: 0 },
];

const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

export class Atmosphere {
  mode: Daytime = 'changing';
  /** Where the day stands, 0 to 1. */
  t = 0.3;
  readonly group = new THREE.Group();
  readonly sunColor = new THREE.Color();
  sunPower = 3.5;
  env = 0.55;
  readonly horizon = new THREE.Color();
  private sky: THREE.Mesh;
  private skyU = {
    uTop: { value: new THREE.Color() },
    uHor: { value: new THREE.Color() },
    uSun: { value: SUN_DIR },
    uSunCol: { value: new THREE.Color() },
    uTime: { value: 0 },
    uNight: { value: 0 },
  };
  private birds: THREE.InstancedMesh;
  private birdU = { uTime: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) } };
  private flocks: { x: number; z: number; n: number; seed: number }[] = [];
  private boats: THREE.InstancedMesh;
  private fleet: { x: number; z: number; r: number; w: number; a: number }[] = [];
  private m = new THREE.Matrix4();

  constructor(world: World, material: THREE.Material) {
    try {
      const v = localStorage.getItem(KEY);
      if (v && v in DAYTIME_NAMES) this.mode = v as Daytime;
    } catch {
      // Not remembered, then.
    }
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(1, 48, 24),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthTest: false,
        depthWrite: false,
        fog: false,
        uniforms: this.skyU,
        vertexShader: 'varying vec3 d; void main() { d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: SKY_FRAG,
      }),
    );
    this.sky.renderOrder = -10;
    this.sky.frustumCulled = false;

    this.harbours(world);
    this.birds = new THREE.InstancedMesh(
      birdGeometry(),
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: this.birdU,
        vertexShader: `uniform float uTime; varying float tip;
          void main() {
            vec3 p = position;
            float ph = instanceMatrix[3].x * 5.1 + instanceMatrix[3].z * 3.3;
            float beat = sin(uTime * 7.0 + ph);
            // Glide a while, then beat.
            float glide = smoothstep(-0.2, 0.5, sin(uTime * 0.7 + ph * 1.7));
            p.y += abs(p.x) * (beat * 0.55 * glide + 0.12);
            tip = abs(position.x);
            gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: `uniform vec3 uTint; varying float tip;
          void main() { gl_FragColor = vec4(mix(vec3(0.95), vec3(0.2, 0.21, 0.24), smoothstep(0.78, 0.9, tip)) * uTint, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
      Math.max(1, this.flocks.reduce((n, f) => n + f.n, 0)),
    );
    this.birds.frustumCulled = false;
    this.boats = new THREE.InstancedMesh(boatGeometry(), material, Math.max(1, this.fleet.length));
    this.boats.castShadow = true;
    this.boats.frustumCulled = false;
    this.group.add(this.sky, this.birds, this.boats);
    this.apply();
  }

  set(mode: Daytime): void {
    this.mode = mode;
    try {
      localStorage.setItem(KEY, mode);
    } catch {
      // It lasts until the page closes.
    }
  }

  /** Open water near towns: a flock of gulls and a boat or two at each. */
  private harbours(world: World): void {
    const open = (x: number, y: number, r: number): boolean => {
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (!world.inBounds(x + dx, y + dy) || !TERRAIN[world.t(x + dx, y + dy)].openWater) return false;
          if (world.track[world.idx(x + dx, y + dy)]) return false;
        }
      return true;
    };
    for (const c of world.cities) {
      let best: [number, number, number] | null = null;
      for (let dy = -7; dy <= 7; dy++)
        for (let dx = -7; dx <= 7; dx++) {
          const d = Math.hypot(dx, dy);
          if (d > 7 || d < 2 || !world.inBounds(c.x + dx, c.y + dy)) continue;
          if (open(c.x + dx, c.y + dy, 2) && (!best || d < best[2])) best = [c.x + dx, c.y + dy, d];
        }
      if (!best) continue;
      const seed = (c.x * 73 + c.y * 31) % 97;
      this.flocks.push({ x: best[0] + 0.5, z: best[1] + 0.5, n: 4 + (seed % 4), seed });
      const n = 1 + (seed % 2);
      for (let k = 0; k < n; k++) this.fleet.push({ x: best[0] + 0.5, z: best[1] + 0.5, r: 0.7 + k * 0.7 + (seed % 5) * 0.06, w: (k % 2 ? -1 : 1) * (0.05 + (seed % 7) * 0.004), a: seed + k * 2.4 });
    }
  }

  /** Sets the sun and the colours for the hour. */
  private apply(): void {
    const t = this.mode === 'changing' ? this.t : FIXED[this.mode];
    let i = 0;
    while (i < HOURS.length - 2 && HOURS[i + 1].t <= t) i++;
    const [a, b] = [HOURS[i], HOURS[i + 1]];
    let k = Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t)));
    k = k * k * (3 - 2 * k);
    const el = (mix(a.el, b.el, k) * Math.PI) / 180;
    const az = (mix(a.az, b.az, k) * Math.PI) / 180;
    SUN_DIR.set(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
    const c3 = (p: [number, number, number], q: [number, number, number], into: THREE.Color): void => void into.setRGB(mix(p[0], q[0], k), mix(p[1], q[1], k), mix(p[2], q[2], k));
    c3(a.sun, b.sun, this.sunColor);
    c3(a.top, b.top, this.skyU.uTop.value);
    c3(a.hor, b.hor, this.horizon);
    this.skyU.uHor.value.copy(this.horizon);
    this.skyU.uSunCol.value.copy(this.sunColor);
    this.skyU.uNight.value = mix(a.night, b.night, k);
    this.sunPower = mix(a.power, b.power, k);
    this.env = mix(a.env, b.env, k);
    DUSK.value = mix(a.dusk, b.dusk, k);
    const dim = 0.35 + 0.65 * Math.min(1, this.sunPower / 3);
    this.birdU.uTint.value.copy(this.sunColor).multiplyScalar(dim);
  }

  /** Each frame. `dt` real seconds, `running` whether the game's clock turns, `wide` squares across the view, `low` whether the horizon is in sight. */
  frame(dt: number, running: boolean, camera: THREE.PerspectiveCamera, cx: number, cz: number, wide: number, low: boolean): void {
    if (running && this.mode === 'changing') this.t = (this.t + dt / DAY_SECONDS) % 1;
    this.apply();
    if (running) {
      this.skyU.uTime.value += dt;
      this.birdU.uTime.value += dt;
    }
    const time = this.birdU.uTime.value;
    this.sky.visible = low;
    if (low) {
      this.sky.position.copy(camera.position);
      this.sky.scale.setScalar(camera.far * 0.9);
    }
    const m = this.m;
    // Boats: slow rounds of the bay, heeling a little.
    this.boats.visible = wide < 90 && this.fleet.length > 0;
    if (this.boats.visible) {
      this.fleet.forEach((b, i) => {
        const a = b.a + time * b.w;
        const x = b.x + Math.cos(a) * b.r;
        const z = b.z + Math.sin(a) * b.r * 0.8;
        m.makeRotationY(-a - (b.w > 0 ? Math.PI / 2 : -Math.PI / 2));
        m.setPosition(x, 0.004 + Math.sin(time * 1.3 + i) * 0.002, z);
        this.boats.setMatrixAt(i, m);
      });
      this.boats.instanceMatrix.needsUpdate = true;
    }
    // Gulls wheel over the harbours; asleep at night.
    this.birds.visible = wide < 34 && this.skyU.uNight.value < 0.6 && this.flocks.length > 0;
    if (this.birds.visible) {
      let n = 0;
      const far = (low ? 40 : wide) + 6;
      for (const f of this.flocks) {
        const near = Math.hypot(f.x - cx, f.z - cz) < far;
        for (let k = 0; k < f.n; k++) {
          const sp = 0.16 + ((f.seed + k * 13) % 9) * 0.012;
          const a = f.seed + k * 1.9 + time * sp * (k % 2 ? 1 : -1);
          const r = 0.5 + k * 0.28 + Math.sin(time * 0.11 + k) * 0.2;
          const s = near ? 1 : 0;
          m.makeRotationY(-a - (k % 2 ? Math.PI / 2 : -Math.PI / 2));
          m.scale(new THREE.Vector3(s, s, s));
          m.setPosition(f.x + Math.cos(a) * r, 0.32 + k * 0.05 + Math.sin(time * 0.4 + k * 2) * 0.05, f.z + Math.sin(a) * r);
          this.birds.setMatrixAt(n++, m);
        }
      }
      this.birds.instanceMatrix.needsUpdate = true;
    }
  }
}

/** Two wings, flapped in the shader: the tips are the points furthest out in x. */
function birdGeometry(): THREE.BufferGeometry {
  const s = 0.03;
  const g = new THREE.BufferGeometry();
  // prettier-ignore
  const p = [
    0, 0, 0.3,  1, 0, -0.1,  0, 0, -0.25,
    0, 0, 0.3,  0, 0, -0.25,  -1, 0, -0.1,
    0, 0, 0.55,  0.12, 0, 0,  -0.12, 0, 0,
  ].map((v) => v * s);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
  return g;
}

/** A small gaff-rigged sailing boat, about a twelfth of a square long. It sails along +x. */
function boatGeometry(): THREE.BufferGeometry {
  const k = new Kit3();
  const hull = 0x5a3b22;
  const L = 0.045;
  // Hull: a pointed bow and a flat stern.
  k.push().turn(Math.PI / 2, 'x');
  k.prism([[-L, -0.012], [L * 0.55, -0.012], [L, 0], [L * 0.55, 0.012], [-L, 0.012]], -0.012, 0.002, hull, { rough: 0.7 });
  k.pop();
  k.box(-0.004, 0.0135, 0, L * 1.5, 0.003, 0.018, 0xc9b48a, { rough: 0.8 });
  k.cyl(0.006, 0.05, 0, 0.0014, 0.075, 'y', 0x3a2a1c, { seg: 6 });
  const sail = 0xf1e7cf;
  // Mainsail and jib, set a little off the centre line.
  k.tris([[[0.004, 0.018, 0.001], [-0.036, 0.02, 0.009], [0.004, 0.082, 0.001]]], sail, { rough: 0.9 });
  k.tris([[[0.004, 0.082, -0.001], [-0.036, 0.02, 0.007], [0.004, 0.018, -0.001]]], sail, { rough: 0.9 });
  k.tris([[[0.009, 0.02, 0], [0.043, 0.016, 0.003], [0.008, 0.074, 0]]], sail, { rough: 0.9 });
  k.tris([[[0.008, 0.074, 0], [0.043, 0.016, 0.001], [0.009, 0.02, 0]]], sail, { rough: 0.9 });
  return k.build();
}

const SKY_FRAG = /* glsl */ `
  varying vec3 d;
  uniform vec3 uTop, uHor, uSun, uSunCol;
  uniform float uTime, uNight;
  float h2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
  float fbm(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
  void main() {
    vec3 n = normalize(d);
    float up = max(n.y, 0.0);
    // The view is narrow and low, so the sky's colours are gathered near the horizon.
    vec3 c = mix(uHor, uTop, pow(smoothstep(0.0, 0.17, up), 0.8));
    float toSun = max(dot(n, normalize(uSun)), 0.0);
    // The glow round the sun, strongest low down, and the sun itself.
    c += uSunCol * (pow(toSun, 6.0) * 0.22 + pow(toSun, 40.0) * 0.35) * (1.0 - uNight);
    c += uSunCol * smoothstep(0.9993, 0.9997, toSun) * mix(6.0, 0.9, uNight);
    // Stars.
    vec2 sp = n.xz / (n.y + 0.4) * 60.0;
    c += vec3(0.8, 0.85, 1.0) * step(0.9965, h2(floor(sp))) * uNight * smoothstep(0.02, 0.2, n.y);
    // Clouds: a flat layer far overhead, drifting, lit from the sun's side.
    vec2 q = n.xz / (up + 0.13) * 0.34 + vec2(uTime * 0.004, uTime * 0.0015);
    float cl = fbm(q);
    float cover = smoothstep(0.46, 0.64, cl) * smoothstep(0.004, 0.03, n.y) * mix(0.55, 1.0, smoothstep(0.01, 0.09, n.y));
    // Bright where thin and on the sun's side, grey in the thick middles.
    float lit = clamp(0.95 - smoothstep(0.56, 0.86, cl) * 0.55 + (fbm(q + normalize(uSun).xz * 0.12) - cl) * 1.6, 0.0, 1.0);
    vec3 bright = mix(vec3(1.0), uSunCol, 0.55) * mix(1.0, 0.3, uNight);
    vec3 cloud = mix(mix(uHor, uTop, 0.35) * 0.8, bright, lit);
    cloud = mix(cloud, uHor, smoothstep(0.07, 0.0, n.y) * 0.7);
    c = mix(c, cloud * mix(1.0, 0.16, uNight), cover * 0.92);
    // Below the horizon: the haze the land fades into.
    c = mix(c, uHor, smoothstep(0.0, -0.02, n.y));
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
