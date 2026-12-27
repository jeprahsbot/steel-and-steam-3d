// The land and the water of the 3D view. The ground is a height-mapped mesh in blocks, textured
// by a shader that blends grass, forest floor, rock, sand, fields and streets, with noise made
// here in code (no image files). The water is one sheet at sea level.

import * as THREE from 'three';
import { T, TERRAIN } from '../terrain';
import { Kind, type World } from '../world';
import { Heights, SUB } from './heights';
import { DUSK } from './light';
import { hash2 } from './noise';

/** Squares along a block of ground (and of scenery and track). */
export const BLOCK = 16;

/** Four channels of seamless noise: soft clouds, mid clumps, fine grain, pebbles. */
export function noiseTexture(size = 512): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const layer = (freq: number, octaves: number, seed: number, out: Float32Array): void => {
    let amp = 1;
    let norm = 0;
    for (let o = 0; o < octaves; o++) {
      const n = freq << o;
      const lat = new Float32Array(n * n);
      for (let i = 0; i < n * n; i++) lat[i] = hash2(i % n, Math.floor(i / n), seed + o);
      const step = n / size;
      for (let y = 0; y < size; y++) {
        const fy = y * step;
        const y0 = Math.floor(fy) % n;
        const y1 = (y0 + 1) % n;
        let v = fy - Math.floor(fy);
        v = v * v * (3 - 2 * v);
        for (let x = 0; x < size; x++) {
          const fx = x * step;
          const x0 = Math.floor(fx) % n;
          const x1 = (x0 + 1) % n;
          let u = fx - Math.floor(fx);
          u = u * u * (3 - 2 * u);
          const a = lat[y0 * n + x0];
          const b = lat[y0 * n + x1];
          const c = lat[y1 * n + x0];
          const d = lat[y1 * n + x1];
          out[y * size + x] += amp * (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v);
        }
      }
      norm += amp;
      amp *= 0.55;
    }
    for (let i = 0; i < out.length; i++) out[i] /= norm;
  };
  const specs: [number, number, number][] = [[4, 6, 100], [8, 5, 200], [64, 3, 300], [32, 2, 400]];
  specs.forEach(([f, o, s], ch) => {
    const out = new Float32Array(size * size);
    layer(f, o, s, out);
    // Stretch the contrast so each channel fills 0 to 1.
    let lo = 1;
    let hi = 0;
    for (const v of out) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    for (let i = 0; i < out.length; i++) data[i * 4 + ch] = ((out[i] - lo) / (hi - lo)) * 255;
  });
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

export class Ground {
  readonly group = new THREE.Group();
  private blocks: THREE.Mesh[] = [];
  private nx: number;
  private ny: number;
  /** Per square: woods, rockiness, town, hills. Read smoothly. */
  private splat: THREE.DataTexture;
  /** Per square: kind of field, its row direction and shade, and whether it is a town. Read exactly. */
  private field: THREE.DataTexture;
  private depth: THREE.DataTexture;
  readonly noise = noiseTexture();
  readonly uniforms = {
    uNoise: { value: null as THREE.Texture | null },
    uSplat: { value: null as THREE.Texture | null },
    uField: { value: null as THREE.Texture | null },
    uDepth: { value: null as THREE.Texture | null },
    uSize: { value: new THREE.Vector2() },
    uTime: { value: 0 },
    /** 0 dirt streets, 1 paved. */
    uPaved: { value: 0 },
    /** 1 on the whole-map view: broader colours. */
    uFar: { value: 0 },
    /** Cloud shadows: how dark, and how far they have drifted. */
    uCloud: { value: 0 },
    uDrift: { value: new THREE.Vector2() },
    /** 0 by day, 1 when the street lamps are lit. */
    uDusk: DUSK,
    /** The sky's colour at the horizon, which flat water takes on. */
    uSky: { value: new THREE.Color(0.7, 0.8, 0.9) },
  };
  /** Squares a country lane crosses, from each town to its nearest neighbours. Looks only. */
  private lanes = new Set<number>();
  private townNear: Float32Array;

  constructor(
    readonly world: World,
    readonly heights: Heights,
  ) {
    const { w, h } = world;
    this.nx = Math.ceil(w / BLOCK);
    this.ny = Math.ceil(h / BLOCK);
    this.townNear = new Float32Array(w * h);
    for (const c of world.cities) {
      const R = 9 + c.size * 3;
      for (let y = Math.max(0, c.y - R); y <= Math.min(h - 1, c.y + R); y++)
        for (let x = Math.max(0, c.x - R); x <= Math.min(w - 1, c.x + R); x++) {
          const v = 1 - Math.hypot(x - c.x, y - c.y) / R;
          if (v > this.townNear[y * w + x]) this.townNear[y * w + x] = v;
        }
    }
    for (const c of world.cities) {
      const near = world.cities.filter((o) => o !== c).sort((p, q) => Math.hypot(p.x - c.x, p.y - c.y) - Math.hypot(q.x - c.x, q.y - c.y)).slice(0, 2);
      for (const o of near) {
        const n = Math.max(Math.abs(o.x - c.x), Math.abs(o.y - c.y));
        if (n > 70) continue;
        for (let s = 0; s <= n; s++) {
          // A lane wanders a little, and stops at water and mountains.
          const bend = Math.sin((s / n) * Math.PI) * (hash2(c.x + o.x, c.y + o.y, 71) - 0.5) * n * 0.18;
          const x = Math.round(c.x + ((o.x - c.x) * s) / n + (bend * (o.y - c.y)) / n);
          const y = Math.round(c.y + ((o.y - c.y) * s) / n - (bend * (o.x - c.x)) / n);
          if (!world.inBounds(x, y)) continue;
          const t = world.terrain[world.idx(x, y)];
          if (t === T.Ocean || t === T.River || t === T.Mountains || t === T.Town || TERRAIN[t as keyof typeof TERRAIN].water) continue;
          this.lanes.add(world.idx(x, y));
        }
      }
    }
    this.splat = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat);
    this.splat.magFilter = this.splat.minFilter = THREE.LinearFilter;
    this.field = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat);
    this.field.magFilter = this.field.minFilter = THREE.NearestFilter;
    this.depth = new THREE.DataTexture(new Uint8Array(heights.gw * heights.gh * 4), heights.gw, heights.gh, THREE.RGBAFormat);
    this.depth.magFilter = this.depth.minFilter = THREE.LinearFilter;
    this.uniforms.uNoise.value = this.noise;
    this.uniforms.uSplat.value = this.splat;
    this.uniforms.uField.value = this.field;
    this.uniforms.uDepth.value = this.depth;
    this.uniforms.uSize.value.set(w, h);
    this.paint(0, 0, w - 1, h - 1);
    const mat = this.groundMaterial();
    for (let by = 0; by < this.ny; by++)
      for (let bx = 0; bx < this.nx; bx++) {
        const m = new THREE.Mesh(new THREE.BufferGeometry(), mat);
        m.receiveShadow = true;
        m.castShadow = true;
        m.matrixAutoUpdate = false;
        this.group.add(m);
        this.blocks.push(m);
        this.shapeBlock(bx, by);
      }
    this.group.add(this.waterMesh(), this.edgeMesh());
  }

  /** Squares changed (track, towns, stations): new heights, colours and ground there. */
  update(x0: number, y0: number, x1: number, y1: number): void {
    const { w, h } = this.world;
    x0 = Math.max(0, x0);
    y0 = Math.max(0, y0);
    x1 = Math.min(w - 1, x1);
    y1 = Math.min(h - 1, y1);
    this.heights.rebuild(x0, y0, x1, y1);
    this.paint(x0, y0, x1, y1);
    // A block's border points belong to its neighbours too.
    for (let by = Math.floor(Math.max(0, y0 - 1) / BLOCK); by <= Math.floor(Math.min(h - 1, y1 + 1) / BLOCK); by++)
      for (let bx = Math.floor(Math.max(0, x0 - 1) / BLOCK); bx <= Math.floor(Math.min(w - 1, x1 + 1) / BLOCK); bx++) this.shapeBlock(bx, by);
  }

  /** The kind of field on a square: 0 none, 1 wheat, 2 ploughed, 3 green crop, 4 meadow. */
  fieldAt(x: number, y: number): number {
    const { world } = this;
    const i = world.idx(x, y);
    if (world.terrain[i] !== T.Clear || world.track[i] || world.stationId[i] || world.industryId[i] || this.heights.extraFlat.has(i)) return 0;
    // Not right beside water: fields end before the bank.
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) if (world.inBounds(x + dx, y + dy) && TERRAIN[world.t(x + dx, y + dy)].water) return 0;
    // Farms gather in patches, thicker near towns; a crop covers a few squares together.
    const [gx, gy] = this.plot(x, y);
    const patch = hash2(x >> 3, y >> 3, 41);
    const p = 0.02 + 0.62 * this.townNear[i] + (patch < 0.22 ? 0.5 : 0);
    if (hash2(gx, gy, 42) > p) return 0;
    const k = hash2(gx, gy, 43);
    return k < 0.34 ? 1 : k < 0.56 ? 2 : k < 0.83 ? 3 : 4;
  }
  /** The plot of farmland a square belongs to: two or three squares by two, staggered. */
  plot(x: number, y: number): [number, number] {
    const row = y >> 1;
    const wide = hash2(row, 7, 46) < 0.5 ? 2 : 3;
    return [Math.floor((x + Math.floor(hash2(row, 9, 47) * 3)) / wide), row];
  }

  private paint(x0: number, y0: number, x1: number, y1: number): void {
    const { world, heights } = this;
    const s = this.splat.image.data as Uint8Array;
    const f = this.field.image.data as Uint8Array;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const i = world.idx(x, y);
        const t = world.terrain[i];
        s[i * 4] = t === T.Woods ? 255 : t === T.Mountains ? 170 : t === T.Hills ? 60 : 0;
        s[i * 4 + 1] = t === T.Mountains ? 255 : 0;
        s[i * 4 + 2] = t === T.Town ? 255 : 0;
        s[i * 4 + 3] = t === T.Hills ? 255 : 0;
        const kind = this.fieldAt(x, y);
        f[i * 4] = kind * 40;
        const [gx, gy] = kind ? this.plot(x, y) : [0, 0];
        f[i * 4 + 1] = hash2(gx, gy, 44) < 0.5 ? 0 : 255;
        f[i * 4 + 2] = Math.floor(hash2(gx, gy, 45) * 255);
        // Streets run through town squares, but not under track.
        f[i * 4 + 3] = t === T.Town ? (world.track[i] && world.kind[i] !== Kind.Tunnel ? 120 : 255) : this.lanes.has(i) ? 60 : 0;
      }
    const d = this.depth.image.data as Uint8Array;
    for (let gy = y0 * SUB; gy <= (y1 + 1) * SUB; gy++)
      for (let gx = x0 * SUB; gx <= (x1 + 1) * SUB; gx++) {
        const k = gy * heights.gw + gx;
        // -0.1 to 0.4 below the surface.
        d[k * 4] = Math.max(0, Math.min(255, ((-heights.ground[k] + 0.1) / 0.5) * 255));
        d[k * 4 + 3] = 255;
      }
    this.splat.needsUpdate = this.field.needsUpdate = this.depth.needsUpdate = true;
  }

  private shapeBlock(bx: number, by: number): void {
    const { world, heights } = this;
    const mesh = this.blocks[by * this.nx + bx];
    const x0 = bx * BLOCK * SUB;
    const y0 = by * BLOCK * SUB;
    const x1 = Math.min(world.w * SUB, x0 + BLOCK * SUB);
    const y1 = Math.min(world.h * SUB, y0 + BLOCK * SUB);
    const nx = x1 - x0 + 1;
    const ny = y1 - y0 + 1;
    const pos = new Float32Array(nx * ny * 3);
    const nor = new Float32Array(nx * ny * 3);
    const { ground: g, gw, gh } = heights;
    const at = (a: number, b: number): number => g[Math.min(gh - 1, Math.max(0, b)) * gw + Math.min(gw - 1, Math.max(0, a))];
    let p = 0;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        pos[p] = x / SUB;
        pos[p + 1] = at(x, y);
        pos[p + 2] = y / SUB;
        const dx = (at(x + 1, y) - at(x - 1, y)) * SUB * 0.5;
        const dz = (at(x, y + 1) - at(x, y - 1)) * SUB * 0.5;
        const l = Math.hypot(dx, 1, dz);
        nor[p] = -dx / l;
        nor[p + 1] = 1 / l;
        nor[p + 2] = -dz / l;
        p += 3;
      }
    const geo = mesh.geometry;
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    if (!geo.index) {
      const idx = new Uint16Array((nx - 1) * (ny - 1) * 6);
      let k = 0;
      for (let y = 0; y < ny - 1; y++)
        for (let x = 0; x < nx - 1; x++) {
          const a = y * nx + x;
          idx[k++] = a;
          idx[k++] = a + nx;
          idx[k++] = a + 1;
          idx[k++] = a + 1;
          idx[k++] = a + nx;
          idx[k++] = a + nx + 1;
        }
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    geo.computeBoundingSphere();
  }

  private groundMaterial(): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.96, metalness: 0, envMapIntensity: 0.55 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW;\nvarying vec3 vWN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = transformed;\nvWN = normal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vW;
          varying vec3 vWN;
          uniform sampler2D uNoise, uSplat, uField;
          uniform vec2 uSize;
          uniform float uPaved, uFar, uCloud, uDusk;
          uniform vec2 uDrift;
          float gBump;
          vec3 gGlow;`)
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gGlow;')
        .replace('#include <color_fragment>', GROUND_COLOR)
        .replace('#include <normal_fragment_maps>', `
          {
            // Small bumps, from how the brightness of the texture changes across the screen.
            vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
            float hx = dFdx(gBump), hy = dFdy(gBump);
            vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx);
            float det = dot(dpx, r1);
            vec3 grad = sign(det) * (hx * r1 + hy * r2);
            normal = normalize(max(abs(det), 1e-9) * normal - grad * 0.004);
          }`);
    };
    m.customProgramCacheKey = () => 'ground';
    return m;
  }

  private waterMesh(): THREE.Mesh {
    const { w, h } = this.world;
    const geo = new THREE.PlaneGeometry(w, h);
    geo.rotateX(-Math.PI / 2);
    geo.translate(w / 2, 0, h / 2);
    const m = new THREE.MeshStandardMaterial({ roughness: 0.11, metalness: 0, transparent: true, envMapIntensity: 1.1 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = transformed;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vW;
          uniform sampler2D uNoise, uDepth;
          uniform vec2 uSize;
          uniform float uTime, uFar;
          uniform vec3 uSky;`)
        .replace('#include <color_fragment>', `
          vec2 wp = vW.xz;
          vec2 grid = (wp * ${SUB.toFixed(1)} + 0.5) / (uSize * ${SUB.toFixed(1)} + 1.0);
          float dep = texture2D(uDepth, grid).r * 0.5 - 0.1;
          vec4 wn = texture2D(uNoise, wp * 0.05 + uTime * 0.0012);
          vec4 wm = texture2D(uNoise, wp * 0.31 - uTime * 0.006);
          vec3 shallow = vec3(0.055, 0.235, 0.265);
          vec3 deep = vec3(0.014, 0.078, 0.140);
          vec3 wc = mix(shallow, deep, smoothstep(0.015, 0.21, dep + (wn.r - 0.5) * 0.05));
          wc *= 0.88 + 0.26 * wn.g;
          // Surf: soft lines that wash in and out along the shore.
          float surf = sin(dep * 190.0 - uTime * 1.1 + wm.r * 7.0) * 0.5 + 0.5;
          float edge = smoothstep(0.05, 0.004, dep);
          float foam = edge * smoothstep(0.42, 0.95, surf * 0.65 + wm.g * 0.5) * (1.0 - uFar);
          foam += smoothstep(0.012, 0.0, dep) * 0.4 * (1.0 - uFar);
          wc = mix(wc, vec3(0.75, 0.82, 0.82), clamp(foam, 0.0, 0.8));
          // Seen along the surface, water hides its bed and takes the colour of the sky.
          float graze = 1.0 - abs(dot(normalize(vViewPosition), normalize(vNormal)));
          wc = mix(wc, uSky * 0.62, smoothstep(0.72, 0.99, graze) * 0.7 * (1.0 - clamp(foam, 0.0, 1.0)));
          diffuseColor.rgb = wc;
          diffuseColor.a = clamp(smoothstep(-0.004, 0.075, dep) * 0.55 + 0.42 + foam + smoothstep(0.55, 0.9, graze) * smoothstep(-0.004, 0.03, dep), 0.0, 1.0);`)
        .replace('#include <normal_fragment_maps>', `
          {
            vec2 q = vW.xz;
            float fade = 1.15 / (1.0 + length(vViewPosition) * 0.012);
            // Seen along the surface, the ripples flatten out.
            fade *= mix(0.35, 1.0, smoothstep(0.05, 0.5, abs(dot(normalize(vViewPosition), normalize(vNormal)))));
            vec2 a = texture2D(uNoise, q * 0.42 + vec2(uTime * 0.011, uTime * 0.007)).rg - 0.5;
            vec2 b = texture2D(uNoise, q * 1.35 - vec2(uTime * 0.017, -uTime * 0.012)).gr - 0.5;
            vec3 wnrm = normalize(vec3((a.x + b.x * 0.7) * 0.30 * fade, 1.0, (a.y + b.y * 0.7) * 0.30 * fade));
            normal = normalize((viewMatrix * vec4(wnrm, 0.0)).xyz);
          }`);
    };
    m.customProgramCacheKey = () => 'water';
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = true;
    mesh.renderOrder = 1;
    return mesh;
  }

  /** The cut edge of the map, like the side of a model board. */
  private edgeMesh(): THREE.Mesh {
    const { world, heights } = this;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const D = -1.6;
    const top = new THREE.Color(0x6b5238);
    const low = new THREE.Color(0x3a2c20);
    const sea = new THREE.Color(0x1d4a63);
    const ring: [number, number][] = [];
    for (let i = 0; i <= world.w * SUB; i++) ring.push([i, 0]);
    for (let j = 1; j <= world.h * SUB; j++) ring.push([world.w * SUB, j]);
    for (let i = world.w * SUB - 1; i >= 0; i--) ring.push([i, world.h * SUB]);
    for (let j = world.h * SUB - 1; j >= 0; j--) ring.push([0, j]);
    ring.forEach(([gx, gy], k) => {
      const g = heights.ground[gy * heights.gw + gx];
      const wet = g < 0;
      pos.push(gx / SUB, Math.max(g, 0), gy / SUB, gx / SUB, D, gy / SUB);
      const c = wet ? sea : top;
      col.push(c.r, c.g, c.b, low.r, low.g, low.b);
      if (k) idx.push(2 * k - 2, 2 * k, 2 * k - 1, 2 * k, 2 * k + 1, 2 * k - 1);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }));
  }
}

const GROUND_COLOR = /* glsl */ `
  vec2 gp = vW.xz;
  float gh = vW.y;
  vec4 nA = texture2D(uNoise, gp * 0.017);
  vec4 nB = texture2D(uNoise, gp * 0.13 + 0.37);
  vec4 nC = texture2D(uNoise, gp * 0.71 + 0.11);
  vec4 nD = texture2D(uNoise, gp * 3.1);
  vec2 wob = (nB.rg - 0.5) * 1.1 + (nC.rg - 0.5) * 0.35;
  vec4 sp = texture2D(uSplat, (gp + wob) / uSize);
  vec4 fd = texture2D(uField, (floor(gp) + 0.5) / uSize);
  // Grass: lush, drier and worn patches, at three scales.
  float patchy = nA.r * 0.5 + nB.g * 0.35 + nC.r * 0.25;
  vec3 grass = mix(vec3(0.090, 0.165, 0.028), vec3(0.235, 0.270, 0.060), smoothstep(0.32, 0.78, patchy));
  grass = mix(grass, vec3(0.300, 0.235, 0.085), smoothstep(0.66, 0.92, nB.r * 0.6 + nC.g * 0.5) * 0.55);
  // Broad sweeps of country: sun-dried here, deep and cool there.
  vec4 nL = texture2D(uNoise, gp * 0.0043 + 0.21);
  grass = mix(grass, grass * vec3(1.42, 1.18, 0.66), smoothstep(0.42, 0.72, nL.r) * 0.6);
  grass = mix(grass, grass * vec3(0.62, 0.82, 0.86), smoothstep(0.45, 0.75, nL.g) * 0.55);
  // Each blade and tuft.
  float grain = nD.b * 0.65 + nD.g * 0.35;
  grass *= 0.62 + 0.76 * grain;
  // Hills run a little drier.
  grass = mix(grass, grass * vec3(1.18, 1.06, 0.92), sp.a * 0.7);
  // Forest floor.
  vec3 forest = mix(vec3(0.052, 0.090, 0.022), vec3(0.125, 0.100, 0.045), smoothstep(0.35, 0.75, nC.r)) * (0.65 + 0.7 * grain);
  vec3 gcol = mix(grass, forest, smoothstep(0.25, 0.75, sp.r) * (0.85 - 0.25 * uFar * 0.0));
  gBump = grain * 0.6 + nC.g * 0.5;
  // Fields: rows of wheat, furrows, green crops, meadow; hedges between.
  float kind = floor(fd.r * 255.0 / 40.0 + 0.5);
  if (kind > 0.5) {
    vec2 q = fract(gp);
    float row = fd.g > 0.5 ? q.x : q.y;
    // A hedge only where the neighbouring square is another plot.
    vec2 cell = floor(gp) + 0.5;
    #define SAME(o) (distance(texture2D(uField, (cell + o) / uSize).rgb, fd.rgb) < 0.004 ? 1.0 : 0.0)
    float edge = min(min(q.x + SAME(vec2(-1.0, 0.0)), 1.0 - q.x + SAME(vec2(1.0, 0.0))), min(q.y + SAME(vec2(0.0, -1.0)), 1.0 - q.y + SAME(vec2(0.0, 1.0)))) + (nC.r - 0.5) * 0.05;
    float rows = 0.5 + 0.5 * sin(row * 6.28318 * 9.0);
    vec3 fc;
    if (kind < 1.5) fc = mix(vec3(0.50, 0.33, 0.075), vec3(0.72, 0.52, 0.16), rows) * (0.72 + 0.5 * grain);
    else if (kind < 2.5) fc = mix(vec3(0.115, 0.066, 0.032), vec3(0.215, 0.135, 0.070), rows) * (0.75 + 0.5 * grain);
    else if (kind < 3.5) fc = mix(vec3(0.150, 0.110, 0.050), vec3(0.120, 0.240, 0.035), smoothstep(0.25, 0.7, rows)) * (0.75 + 0.5 * grain);
    else fc = vec3(0.200, 0.310, 0.060) * (0.75 + 0.5 * grain);
    fc *= 0.88 + 0.24 * fd.b;
    float inside = smoothstep(0.045, 0.075, edge);
    vec3 hedge = vec3(0.060, 0.105, 0.025) * (0.6 + 0.8 * grain);
    gcol = mix(mix(gcol, hedge, smoothstep(0.0, 0.03, edge)), fc, inside);
    gBump = mix(gBump, rows * 0.9 + grain * 0.4, inside);
  }
  // Rock on steep ground and high tops.
  float steep = 1.0 - normalize(vWN).y;
  float rocky = smoothstep(0.24, 0.42, steep + (nC.r - 0.5) * 0.22 + sp.g * 0.03);
  rocky = max(rocky, smoothstep(1.75, 2.35, gh + (nB.g - 0.5) * 0.7) * 0.9);
  vec3 rock = mix(vec3(0.175, 0.155, 0.130), vec3(0.370, 0.335, 0.285), nC.g * 0.55 + nD.a * 0.45);
  rock *= 0.80 + 0.35 * sin(gh * 30.0 + nC.r * 6.0) * 0.4 + 0.1;
  gcol = mix(gcol, rock, rocky);
  gBump = mix(gBump, nD.a * 1.3 + nC.g, rocky);
  // A dusting of snow on the very highest.
  gcol = mix(gcol, vec3(0.78, 0.81, 0.86), smoothstep(2.65, 2.95, gh + (nC.r - 0.5) * 0.4) * smoothstep(0.5, 0.25, steep));
  // Country lanes: a worn dirt track from square to square.
  if (fd.a > 0.15 && fd.a < 0.32) {
    vec2 cell = floor(gp) + 0.5;
    vec2 q = gp - cell + (nC.rg - 0.5) * 0.10;
    float dl = 1.0;
    for (int oy = -1; oy <= 1; oy++) for (int ox = -1; ox <= 1; ox++) {
      if (ox == 0 && oy == 0) continue;
      vec2 o = vec2(float(ox), float(oy));
      if (texture2D(uField, (cell + o) / uSize).a < 0.15) continue;
      // No short cuts across a corner the lane already goes round.
      if (ox != 0 && oy != 0 && (texture2D(uField, (cell + vec2(o.x, 0.0)) / uSize).a > 0.15 || texture2D(uField, (cell + vec2(0.0, o.y)) / uSize).a > 0.15)) continue;
      float tq = clamp(dot(q, o) / dot(o, o), 0.0, 0.5);
      dl = min(dl, length(q - o * tq));
    }
    float lane = smoothstep(0.050, 0.028, dl);
    vec3 dirt = mix(vec3(0.33, 0.26, 0.16), vec3(0.46, 0.38, 0.25), nD.g);
    gcol = mix(gcol, dirt, lane * 0.7);
    gcol = mix(gcol, gcol * vec3(1.15, 1.05, 0.8), smoothstep(0.12, 0.05, dl) * (1.0 - lane) * 0.35);
  }
  // Town ground and its streets, with trodden ground fading out round the edge.
  float town = smoothstep(0.35, 0.7, sp.b);
  gcol = mix(gcol, mix(gcol, vec3(0.24, 0.21, 0.11), 0.5), smoothstep(0.04, 0.4, sp.b) * (1.0 - town) * (0.5 + nC.r));
  vec3 earth = mix(vec3(0.165, 0.150, 0.080), vec3(0.265, 0.225, 0.145), nC.g) * (0.75 + 0.45 * nD.g);
  earth = mix(earth, vec3(0.200, 0.195, 0.180) * (0.8 + 0.4 * nD.a), uPaved * 0.55);
  gcol = mix(gcol, earth, town * 0.88 * (1.0 - smoothstep(0.5, 0.72, nC.r) * 0.75 * (1.0 - uPaved * 0.5)));
  if (fd.a > 0.9) {
    vec2 q = abs(fract(gp + 0.5) - 0.5);
    float road = min(q.x, q.y);
    float on = smoothstep(0.075, 0.060, road);
    vec3 street = mix(vec3(0.400, 0.330, 0.235) * (0.78 + 0.4 * nD.g), vec3(0.085, 0.085, 0.088) * (0.85 + 0.3 * nD.g), uPaved);
    float kerb = smoothstep(0.075, 0.068, road) - smoothstep(0.066, 0.058, road);
    gcol = mix(gcol, street, on * 0.92);
    gcol = mix(gcol, vec3(0.42, 0.40, 0.36), kerb * uPaved * 0.7);
    gBump = mix(gBump, nD.a * 0.4, on);
  }
  // Street lamps at dusk: a warm pool at the corners where streets meet.
  {
    vec2 corner = floor(gp + 0.5);
    float has = step(0.3, fract(sin(dot(corner, vec2(12.9898, 78.233))) * 43758.5453));
    float dc = length(gp - corner);
    gGlow = gcol * vec3(1.0, 0.62, 0.26) * exp(-dc * dc / 0.035) * has * town * uDusk * 5.0;
  }
  // Sand and mud by the water.
  float beach = smoothstep(0.052, 0.022, gh + (nC.r - 0.5) * 0.034);
  vec3 sand = mix(vec3(0.480, 0.375, 0.225), vec3(0.690, 0.570, 0.380), nB.r * 0.5 + nD.g * 0.5);
  sand = mix(sand, sand * vec3(0.46, 0.44, 0.42), smoothstep(0.008, -0.012, gh));
  gcol = mix(gcol, sand, beach);
  gBump = mix(gBump, nD.b * 0.4, beach);
  gcol = mix(gcol, vec3(0.045, 0.080, 0.075), smoothstep(-0.03, -0.14, gh));
  // Cloud shadows, broad and soft, drifting with the wind.
  float cs = texture2D(uNoise, vW.xz * 0.011 + uDrift).r * 0.65 + texture2D(uNoise, vW.xz * 0.029 - uDrift * 1.7).g * 0.35;
  gcol *= 1.0 - uCloud * smoothstep(0.50, 0.70, cs);
  diffuseColor.rgb = gcol;
`;
