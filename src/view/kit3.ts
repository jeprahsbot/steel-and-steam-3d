// A small kit for building models in code: boxes, cylinders, roofs, tubes and so on, gathered
// into one mesh with a colour and a surface (roughness, metal, glow) at every point.
//
// Models use x along their length (forward), y up, z across.

import * as THREE from 'three';
import { DUSK } from './light';

export interface Surf {
  /** 0 mirror-smooth to 1 matt. */
  rough?: number;
  /** 0 paint or stone, 1 bare metal. */
  metal?: number;
  /** Light it gives off (lamps, lit windows), times its colour. */
  glow?: number;
  /** Darkens the bottom of the piece, like dirt and shade near the ground: 0 to 1. */
  ao?: number;
  seg?: number;
  /** Surface pattern drawn by the material: see Tex. */
  tex?: number;
}

/** Surface patterns, drawn by the model material from where a point lies on its wall or roof. */
export const Tex = {
  None: 0,
  Brick: 1,
  Tiles: 2,
  Boards: 3,
  Stone: 4,
  Corrugated: 5,
  /** Walls with a grid of windows: brick, clapboard, dressed stone, glass. */
  WinBrick: 6,
  WinBoards: 7,
  WinStone: 8,
  WinGlass: 9,
  /** Upright boards: barns and wagons. */
  Planks: 10,
  Slate: 11,
  Gravel: 12,
} as const;

type Axis = 'x' | 'y' | 'z';

const colorCache = new Map<number, THREE.Color>();
export function lin(hex: number): THREE.Color {
  let c = colorCache.get(hex);
  if (!c) {
    c = new THREE.Color(hex);
    colorCache.set(hex, c);
  }
  return c;
}

/** Mixes two colours given as 0xrrggbb. */
export function mixHex(a: number, b: number, t: number): number {
  const ch = (s: number): number => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t);
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}
export const shadeHex = (c: number, k: number): number => (k >= 1 ? mixHex(c, 0xffffff, Math.min(1, k - 1)) : mixHex(0x000000, c, k));

const V = new THREE.Vector3();
const N = new THREE.Vector3();
const NM = new THREE.Matrix3();

/** Cached unit shapes, so many models share the same source geometry. */
const unit = new Map<string, THREE.BufferGeometry>();
function shape(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = unit.get(key);
  if (!g) {
    g = make();
    unit.set(key, g);
  }
  return g;
}

export class Kit3 {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private pbr: number[] = [];
  private fac: number[] = [];
  private idx: number[] = [];
  private m = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];

  get empty(): boolean {
    return this.idx.length === 0;
  }
  get vertexCount(): number {
    return this.pos.length / 3;
  }

  push(): this {
    this.stack.push(this.m.clone());
    return this;
  }
  pop(): this {
    this.m = this.stack.pop()!;
    return this;
  }
  move(x: number, y: number, z: number): this {
    this.m.multiply(new THREE.Matrix4().makeTranslation(x, y, z));
    return this;
  }
  turn(rad: number, axis: Axis = 'y'): this {
    const r = new THREE.Matrix4();
    if (axis === 'x') r.makeRotationX(rad);
    else if (axis === 'y') r.makeRotationY(rad);
    else r.makeRotationZ(rad);
    this.m.multiply(r);
    return this;
  }
  scale(s: number, sy = s, sz = s): this {
    this.m.multiply(new THREE.Matrix4().makeScale(s, sy, sz));
    return this;
  }
  /** Runs `f` with the transform moved, then puts it back. */
  at(x: number, y: number, z: number, f: () => void, yaw = 0): this {
    this.push();
    this.move(x, y, z);
    if (yaw) this.turn(yaw);
    f();
    return this.pop();
  }

  /** Adds any geometry with one colour. */
  add(g: THREE.BufferGeometry, color: number, s: Surf = {}, local?: THREE.Matrix4): this {
    const m = local ? this.m.clone().multiply(local) : this.m;
    NM.getNormalMatrix(m);
    const flip = m.determinant() < 0;
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const base = this.pos.length / 3;
    const c = lin(color);
    const rough = s.rough ?? 0.75;
    const metal = s.metal ?? 0;
    const glow = s.glow ?? 0;
    const tex = s.tex ?? 0;
    const uv = s.tex && s.tex >= Tex.WinBrick && s.tex <= Tex.WinGlass ? g.getAttribute('uv') : null;
    let minY = Infinity;
    let maxY = -Infinity;
    if (s.ao) {
      for (let i = 0; i < p.count; i++) {
        V.fromBufferAttribute(p, i).applyMatrix4(m);
        minY = Math.min(minY, V.y);
        maxY = Math.max(maxY, V.y);
      }
    }
    for (let i = 0; i < p.count; i++) {
      V.fromBufferAttribute(p, i).applyMatrix4(m);
      this.pos.push(V.x, V.y, V.z);
      N.fromBufferAttribute(n, i).applyMatrix3(NM).normalize();
      this.nor.push(N.x, N.y, N.z);
      let k = 1;
      if (s.ao && maxY > minY) k = 1 - s.ao * (1 - Math.min(1, ((V.y - minY) / (maxY - minY)) * 1.6)) * 0.55;
      this.col.push(c.r * k, c.g * k, c.b * k);
      this.pbr.push(rough, metal, glow, tex);
      this.fac.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
    }
    const ix = g.index;
    if (ix) {
      for (let i = 0; i < ix.count; i += 3) {
        const [a, b, d] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)];
        if (flip) this.idx.push(base + a, base + d, base + b);
        else this.idx.push(base + a, base + b, base + d);
      }
    } else for (let i = 0; i < p.count; i += 3) this.idx.push(base + i, base + i + 1, base + i + 2);
    return this;
  }

  /** A box by its centre and size. */
  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: number, s: Surf = {}): this {
    const g = shape('box', () => new THREE.BoxGeometry(1, 1, 1));
    return this.add(g, color, s, new THREE.Matrix4().makeTranslation(cx, cy, cz).multiply(new THREE.Matrix4().makeScale(sx, sy, sz)));
  }
  /** A box standing on y0. */
  slab(cx: number, y0: number, cz: number, sx: number, sy: number, sz: number, color: number, s: Surf = {}): this {
    return this.box(cx, y0 + sy / 2, cz, sx, sy, sz, color, s);
  }

  /** Four walls standing on y0 with a grid of windows: `floors` high, a bay about every `bay` units. No top. */
  walls(cx: number, y0: number, cz: number, sx: number, sy: number, sz: number, floors: number, bay: number, color: number, tex: number, s: Surf = {}): this {
    const [x0, x1, z0, z1, y1] = [cx - sx / 2, cx + sx / 2, cz - sz / 2, cz + sz / 2, y0 + sy];
    const nx = Math.max(1, Math.round(sx / bay));
    const nz = Math.max(1, Math.round(sz / bay));
    const f: [number[], number[], number][] = [
      [[x0, z1, x1, z1], [0, 0, 1], nx],
      [[x1, z0, x0, z0], [0, 0, -1], nx],
      [[x1, z1, x1, z0], [1, 0, 0], nz],
      [[x0, z0, x0, z1], [-1, 0, 0], nz],
    ];
    f.forEach(([[ax, az, bx, bz], n, bays], k) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([ax, y0, az, bx, y0, bz, bx, y1, bz, ax, y1, az], 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute([...n, ...n, ...n, ...n], 3));
      // Each wall counts its windows from its own number, so lit ones differ.
      const u = k * 40;
      g.setAttribute('uv', new THREE.Float32BufferAttribute([u, 0, u + bays, 0, u + bays, floors, u, floors], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      this.add(g, color, { ...s, tex });
    });
    return this;
  }

  /** A box with softened edges, for panels, cabs and coach bodies. */
  round(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, r: number, color: number, s: Surf = {}): this {
    const hx = sx / 2 - r;
    const hy = sy / 2 - r;
    const key = `round:${sx.toFixed(3)}:${sy.toFixed(3)}:${sz.toFixed(3)}:${r.toFixed(3)}`;
    const g = shape(key, () => {
      const sh = new THREE.Shape();
      sh.moveTo(-hx - r, -hy);
      sh.lineTo(-hx - r, hy);
      sh.quadraticCurveTo(-hx - r, hy + r, -hx, hy + r);
      sh.lineTo(hx, hy + r);
      sh.quadraticCurveTo(hx + r, hy + r, hx + r, hy);
      sh.lineTo(hx + r, -hy);
      sh.quadraticCurveTo(hx + r, -hy - r, hx, -hy - r);
      sh.lineTo(-hx, -hy - r);
      sh.quadraticCurveTo(-hx - r, -hy - r, -hx - r, -hy);
      const e = new THREE.ExtrudeGeometry(sh, { depth: sz, bevelEnabled: false, curveSegments: 3 });
      e.translate(0, 0, -sz / 2);
      return e;
    });
    return this.add(g, color, s, new THREE.Matrix4().makeTranslation(cx, cy, cz));
  }

  /** A cylinder (or cone, with r2) centred at a point, along an axis. */
  cyl(cx: number, cy: number, cz: number, r: number, len: number, axis: Axis, color: number, s: Surf & { r2?: number; open?: boolean } = {}): this {
    const seg = s.seg ?? 16;
    const r2 = s.r2 ?? r;
    const k = r2 / r;
    const g = shape(`cyl:${seg}:${k.toFixed(3)}:${s.open ? 1 : 0}`, () => new THREE.CylinderGeometry(k, 1, 1, seg, 1, !!s.open));
    const m = new THREE.Matrix4().makeTranslation(cx, cy, cz);
    if (axis === 'x') m.multiply(new THREE.Matrix4().makeRotationZ(-Math.PI / 2));
    else if (axis === 'z') m.multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2));
    m.multiply(new THREE.Matrix4().makeScale(r, len, r));
    return this.add(g, color, s, m);
  }

  /** An ellipsoid. */
  ball(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, color: number, s: Surf = {}): this {
    const seg = s.seg ?? 14;
    const g = shape(`ball:${seg}`, () => new THREE.SphereGeometry(1, seg, Math.max(6, Math.round(seg * 0.6))));
    return this.add(g, color, s, new THREE.Matrix4().makeTranslation(cx, cy, cz).multiply(new THREE.Matrix4().makeScale(rx, ry, rz)));
  }
  /** The top half of an ellipsoid, standing on y0. */
  dome(cx: number, y0: number, cz: number, rx: number, ry: number, rz: number, color: number, s: Surf = {}): this {
    const seg = s.seg ?? 14;
    const g = shape(`dome:${seg}`, () => new THREE.SphereGeometry(1, seg, Math.max(5, seg >> 1), 0, Math.PI * 2, 0, Math.PI / 2));
    return this.add(g, color, s, new THREE.Matrix4().makeTranslation(cx, y0, cz).multiply(new THREE.Matrix4().makeScale(rx, ry, rz)));
  }

  /** A polygon in the (x, y) plane pushed along z from z0 to z1. */
  prism(pts: [number, number][], z0: number, z1: number, color: number, s: Surf = {}): this {
    const sh = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: z1 - z0, bevelEnabled: false, curveSegments: 6 });
    g.translate(0, 0, z0);
    this.add(g, color, s);
    g.dispose();
    return this;
  }
  /** A shape (with holes and curves) in the (x, y) plane pushed along z. */
  extrude(sh: THREE.Shape, z0: number, z1: number, color: number, s: Surf & { curve?: number } = {}): this {
    const g = new THREE.ExtrudeGeometry(sh, { depth: z1 - z0, bevelEnabled: false, curveSegments: s.curve ?? 10 });
    g.translate(0, 0, z0);
    this.add(g, color, s);
    g.dispose();
    return this;
  }

  /**
   * A pitched roof over a footprint centred on (cx, cz), sx by sz, sitting at y0 and rising h.
   * The ridge runs along `ridge`; it overhangs the walls by `over`. Gable ends in `wall`.
   */
  gable(cx: number, y0: number, cz: number, sx: number, sz: number, h: number, roof: number, wall: number, ridge: 'x' | 'z' = 'x', over = 0.015, s: Surf = {}): this {
    this.push();
    this.move(cx, y0, cz);
    if (ridge === 'z') this.turn(Math.PI / 2);
    const [lx, lz] = ridge === 'x' ? [sx, sz] : [sz, sx];
    const hz = lz / 2 + over;
    const drop = (over * h) / (lz / 2);
    const t = 0.012;
    // The two slopes as thin slabs, and the triangular ends.
    for (const side of [1, -1]) {
      const p: [number, number][] = side > 0
        ? [[0, h + t], [hz, -drop + t], [hz, -drop], [0, h]]
        : [[0, h + t], [0, h], [-hz, -drop], [-hz, -drop + t]];
      this.push();
      this.turn(Math.PI / 2); // prism's x runs along -z here
      this.prism(p.map(([z, y]) => [-z, y] as [number, number]), -lx / 2 - over, lx / 2 + over, roof, s);
      this.pop();
    }
    this.push();
    this.turn(Math.PI / 2);
    this.prism([[-lz / 2, 0], [lz / 2, 0], [0, h]], -lx / 2, lx / 2, wall, s);
    this.pop();
    return this.pop();
  }

  /** A hipped roof (pyramid when the plan is square). */
  hip(cx: number, y0: number, cz: number, sx: number, sz: number, h: number, color: number, over = 0.02, s: Surf = {}): this {
    const ax = sx / 2 + over;
    const az = sz / 2 + over;
    const long = Math.max(sx, sz);
    const short = Math.min(sx, sz);
    const rl = Math.max(0.0001, (long - short) / 2);
    const [rx, rz] = sx >= sz ? [rl, 0] : [0, rl];
    const v: [number, number, number][] = [
      [-ax, 0, -az], [ax, 0, -az], [ax, 0, az], [-ax, 0, az],
      [-rx, h, -rz], [rx, h, rz],
    ];
    const A = v[4];
    const B = v[5];
    const tris: [number, number, number][][] = sx >= sz
      ? [[v[3], v[2], B], [v[3], B, A], [v[1], v[0], A], [v[1], A, B], [v[2], v[1], B], [v[0], v[3], A]]
      : [[v[2], v[1], A], [v[2], A, B], [v[0], v[3], B], [v[0], B, A], [v[3], v[2], B], [v[1], v[0], A]];
    this.push();
    this.move(cx, y0, cz);
    this.tris(tris, color, s);
    return this.pop();
  }

  /** Loose triangles (counter-clockwise from outside). */
  tris(list: [number, number, number][][], color: number, s: Surf = {}): this {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(2), 3));
    g.computeVertexNormals();
    this.add(g, color, s);
    g.dispose();
    return this;
  }
  quad(a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number], color: number, s: Surf = {}): this {
    return this.tris([[a, b, c], [a, c, d]], color, s);
  }

  /** A round tube through points. */
  tube(pts: [number, number, number][], r: number, color: number, s: Surf & { steps?: number } = {}): this {
    const curve = pts.length === 2 ? new THREE.LineCurve3(new THREE.Vector3(...pts[0]), new THREE.Vector3(...pts[1])) : new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const g = new THREE.TubeGeometry(curve as THREE.Curve<THREE.Vector3>, s.steps ?? (pts.length === 2 ? 1 : pts.length * 3), r, s.seg ?? 6, false);
    this.add(g, color, s);
    g.dispose();
    return this;
  }
  /** A straight bar between two points. */
  bar(a: [number, number, number], b: [number, number, number], r: number, color: number, s: Surf = {}): this {
    return this.tube([a, b], r, color, { seg: 5, ...s });
  }

  /** A spun profile: (radius, y) points turned about the y axis. */
  lathe(pts: [number, number][], cx: number, y0: number, cz: number, color: number, s: Surf = {}): this {
    const g = new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), s.seg ?? 16);
    this.add(g, color, s, new THREE.Matrix4().makeTranslation(cx, y0, cz));
    g.dispose();
    return this;
  }

  /** Copies everything in another kit in, with this kit's transform. */
  merge(k: Kit3): this {
    const base = this.pos.length / 3;
    NM.getNormalMatrix(this.m);
    for (let i = 0; i < k.pos.length; i += 3) {
      V.set(k.pos[i], k.pos[i + 1], k.pos[i + 2]).applyMatrix4(this.m);
      this.pos.push(V.x, V.y, V.z);
      N.set(k.nor[i], k.nor[i + 1], k.nor[i + 2]).applyMatrix3(NM).normalize();
      this.nor.push(N.x, N.y, N.z);
    }
    for (const c of k.col) this.col.push(c);
    for (const p of k.pbr) this.pbr.push(p);
    for (const p of k.fac) this.fac.push(p);
    for (const i of k.idx) this.idx.push(base + i);
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('pbr', new THREE.Float32BufferAttribute(this.pbr, 4));
    g.setAttribute('fac', new THREE.Float32BufferAttribute(this.fac, 2));
    const n = this.pos.length / 3;
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** The one material every model uses: colour, surface and pattern come from the mesh itself. */
export function modelMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: 0.9 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uDusk = DUSK;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 pbr;\nattribute vec2 fac;\nvarying vec4 vPbr;\nvarying vec2 vFac;\nvarying vec3 vOP;\nvarying vec3 vON;\nvarying float vSeed;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vPbr = pbr; vFac = fac; vOP = position; vON = normal;
        #ifdef USE_INSTANCING
          vSeed = fract(instanceMatrix[3].x * 7.31 + instanceMatrix[3].z * 3.17);
        #else
          vSeed = 0.0;
        #endif`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PATTERN_HEAD)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + PATTERNS)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(pRough, 0.04, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = pMetal;')
      .replace('#include <normal_fragment_maps>', `
        if (pBumpOn > 0.0) {
          vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
          vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
          float det = dot(dpx, r1);
          vec3 grad = sign(det) * (dFdx(pBump) * r1 + dFdy(pBump) * r2);
          normal = normalize(max(abs(det), 1e-9) * normal - grad * pBumpOn);
        }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += (vPbr.z > 9.0 ? vec3(0.95, 0.66, 0.32) * (vPbr.z - 10.0) * uDusk : diffuseColor.rgb * vPbr.z) + pLit;');
  };
  m.customProgramCacheKey = () => 'model-pbr';
  return m;
}

const PATTERN_HEAD = /* glsl */ `
  varying vec4 vPbr;
  varying vec2 vFac;
  varying vec3 vOP;
  varying vec3 vON;
  varying float vSeed;
  uniform float uDusk;
  float pRough, pMetal, pBump, pBumpOn;
  vec3 pLit;
  float ph(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  // A line of width w (0 to 1) at each whole number, softened to the pixel.
  float gl(float x, float w) { float f = fwidth(x); float d = min(fract(x), 1.0 - fract(x)); return 1.0 - smoothstep(w * 0.5, w * 0.5 + f, d); }
  float vis(float x) { return 1.0 - smoothstep(0.35, 0.8, fwidth(x)); }
`;

const PATTERNS = /* glsl */ `
  pRough = vPbr.x; pMetal = vPbr.y; pBump = 0.0; pBumpOn = 0.0; pLit = vec3(0.0);
  int tex = int(vPbr.w + 0.5);
  if (tex > 0) {
    vec3 on = normalize(vON);
    vec3 tg = abs(on.y) > 0.99 ? vec3(1.0, 0.0, 0.0) : normalize(cross(vec3(0.0, 1.0, 0.0), on));
    vec3 bt = cross(on, tg);
    vec2 q = vec2(dot(vOP, tg), dot(vOP, bt));
    bool win = tex >= 6 && tex <= 9;
    int skin = tex == 6 ? 1 : tex == 7 ? 3 : tex == 8 ? 4 : tex;
    vec3 c = diffuseColor.rgb;
    if (skin == 1) {
      vec2 b = q / vec2(0.034, 0.0135);
      float row = floor(b.y);
      b.x += mod(row, 2.0) * 0.5;
      float v = vis(b.y);
      float mortar = max(gl(b.x, 0.12), gl(b.y, 0.22));
      c *= mix(1.0, 0.80 + 0.42 * ph(vec2(floor(b.x), row)), v);
      c = mix(c, vec3(0.42, 0.39, 0.34), mortar * v * 0.55);
      pBump = (1.0 - mortar) * v; pBumpOn = 0.0012;
    } else if (skin == 2 || skin == 11) {
      vec2 b = q / (skin == 2 ? vec2(0.026, 0.030) : vec2(0.030, 0.026));
      float row = floor(b.y);
      b.x += mod(row, 2.0) * 0.5;
      float v = vis(b.y);
      float f = fract(b.y);
      float shade = skin == 2 ? 0.66 + 0.46 * smoothstep(1.0, 0.0, f) * (0.7 + 0.3 * sin(fract(b.x) * 3.1416)) : 0.80 + 0.26 * (1.0 - f);
      c *= mix(0.92, shade * (0.80 + 0.40 * ph(vec2(floor(b.x), row))), v);
      c *= 1.0 - 0.45 * max(gl(b.x, 0.10), gl(b.y, 0.14)) * v;
      pBump = (1.0 - f) * v; pBumpOn = 0.0035;
    } else if (skin == 3) {
      float b = q.y / 0.0185;
      float v = vis(b);
      c *= mix(1.0, 0.90 + 0.16 * fract(b), v);
      c *= 1.0 - 0.42 * gl(b, 0.16) * v;
      pBump = 1.0 - fract(b); pBumpOn = 0.0014 * v;
    } else if (skin == 10) {
      float b = q.x / 0.021;
      float v = vis(b);
      c *= mix(1.0, 0.82 + 0.32 * ph(vec2(floor(b), 3.0)), v);
      c *= 1.0 - 0.5 * gl(b, 0.16) * v;
      pBump = 1.0 - gl(b, 0.2); pBumpOn = 0.001 * v;
    } else if (skin == 4) {
      vec2 b = q / (win ? vec2(0.044, 0.022) : vec2(0.062, 0.034));
      float soft = win ? 0.3 : 1.0;
      float row = floor(b.y);
      b.x += ph(vec2(row, 7.0)) * 1.7;
      float v = vis(b.y);
      float j = max(gl(b.x, 0.07), gl(b.y, 0.12));
      c *= mix(1.0, 0.80 + 0.38 * ph(vec2(floor(b.x), row)), v * soft);
      c *= 1.0 - 0.38 * j * v * soft;
      pBump = (1.0 - j) * v; pBumpOn = 0.0018 * soft;
    } else if (skin == 5) {
      float b = q.x / 0.022;
      float v = vis(b);
      float s = sin(b * 6.28318);
      c *= mix(1.0, 0.86 + 0.18 * s, v);
      pBump = s * v; pBumpOn = 0.0016;
    } else if (skin == 12) {
      vec2 b = q / 0.018;
      float v = vis(b.x);
      c *= mix(1.0, 0.55 + 0.85 * ph(floor(b) + floor(b.yx * 1.7)), v);
      pBump = ph(floor(b)) * v; pBumpOn = 0.003;
    }
    if (win) {
      vec2 cell = floor(vFac);
      vec2 f = fract(vFac);
      vec2 fw = fwidth(vFac);
      float v = 1.0 - smoothstep(0.35, 0.75, max(fw.x, fw.y));
      vec2 half2 = tex == 9 ? vec2(0.46, 0.40) : vec2(0.245, 0.31);
      vec2 mid = vec2(0.5, tex == 9 ? 0.5 : 0.54);
      vec2 d = abs(f - mid) - half2;
      float pane = 1.0 - smoothstep(-fw.x, fw.x, d.x);
      pane *= 1.0 - smoothstep(-fw.y, fw.y, d.y);
      vec2 dF = abs(f - mid) - half2 - vec2(0.065, 0.05);
      float frame = (1.0 - smoothstep(-fw.x, fw.x, dF.x)) * (1.0 - smoothstep(-fw.y, fw.y, dF.y));
      float bars = tex == 9 ? 0.0 : max(1.0 - smoothstep(0.02, 0.02 + fw.x, abs(f.x - 0.5)), 1.0 - smoothstep(0.022, 0.022 + fw.y, abs(f.y - 0.56)));
      float r = ph(cell + 0.37);
      vec3 glass = mix(vec3(0.030, 0.045, 0.060), vec3(0.085, 0.125, 0.150), smoothstep(0.2, 0.9, f.y) * 0.8 + 0.3 * r);
      vec3 trim = tex == 6 ? vec3(0.50, 0.46, 0.38) : tex == 7 ? vec3(0.66, 0.65, 0.60) : tex == 8 ? c * 1.12 : c * 0.8;
      vec3 far = mix(c, glass, tex == 9 ? 0.7 : 0.26);
      vec3 near = mix(mix(c, trim, frame * 0.85), mix(glass, trim, bars * 0.75), pane);
      c = mix(far, near, v);
      float g = pane * (1.0 - bars) * v;
      pRough = mix(pRough, 0.12, max(g, tex == 9 ? 0.6 : 0.0));
      pBumpOn *= 1.0 - max(pane, frame) * v;
      // A few rooms have a lamp lit.
      if (r > mix(0.86, 0.60, uDusk)) pLit = vec3(0.55, 0.34, 0.12) * g * (0.8 + uDusk * (1.2 + 1.6 * fract(r * 7.3)));
    }
    diffuseColor.rgb = c;
  }
`;
