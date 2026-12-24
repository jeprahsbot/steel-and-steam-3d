// Steam, smoke and dust: soft puffs that rise, drift with the wind and fade. The graphics card
// moves them; the game only says where and when each one starts.
import * as THREE from 'three';
import { SUN_DIR } from './light';

const MAX = 4096;

export class Smoke {
  readonly mesh: THREE.Mesh;
  private pos = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private vel = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private look = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private next = 0;
  private from = MAX;
  private to = -1;
  readonly time = { value: 0 };

  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    for (let i = 0; i < MAX; i++) this.pos.array[i * 4 + 3] = -999;
    for (const a of [this.pos, this.vel, this.look]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.pos); // start, and when it began
    g.setAttribute('iVel', this.vel); // drift, and how long it lasts
    g.setAttribute('iLook', this.look); // size, growth, shade, thickness
    g.instanceCount = MAX;
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: this.time, uSun: { value: SUN_DIR } },
      vertexShader: `
        attribute vec4 iPos, iVel, iLook;
        uniform float uTime;
        varying vec2 vQ; varying float vA, vS, vSeed;
        void main() {
          float t = (uTime - iPos.w) / iVel.w;
          vQ = position.xy;
          vSeed = fract(iPos.w * 7.31 + iPos.x * 3.7);
          if (t < 0.0 || t > 1.0) { gl_Position = vec4(0.0, 0.0, 9.0, 1.0); vA = 0.0; return; }
          float age = t * iVel.w;
          // Rises fast, then the wind takes it.
          float slow = 1.0 - exp(-age * 1.6);
          vec3 p = iPos.xyz + iVel.xyz * slow / 1.6 + vec3(0.085, 0.02, -0.03) * age * age * 0.35;
          float s = iLook.x + iLook.y * sqrt(t);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          mv.xy += position.xy * s;
          gl_Position = projectionMatrix * mv;
          vA = iLook.w * smoothstep(0.0, 0.06, t) * pow(1.0 - t, 1.5);
          vS = iLook.z;
        }`,
      fragmentShader: `
        uniform vec3 uSun;
        varying vec2 vQ; varying float vA, vS, vSeed;
        void main() {
          float a = atan(vQ.y, vQ.x);
          float r = length(vQ) * (1.0 + 0.13 * sin(a * 3.0 + vSeed * 40.0) + 0.09 * sin(a * 5.0 - vSeed * 70.0));
          if (r > 1.0) discard;
          vec3 n = normalize(vec3(vQ, sqrt(max(0.0, 1.0 - r * r)) + 0.35));
          vec3 sun = normalize((viewMatrix * vec4(uSun, 0.0)).xyz);
          float l = 0.60 + 0.46 * max(0.0, dot(n, sun));
          gl_FragColor = vec4(mix(vec3(0.80, 0.86, 0.94), vec3(1.0, 0.97, 0.90), l) * l * vS, vA * smoothstep(1.0, 0.25, r));
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, grow: number, shade: number, alpha: number): void {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.pos.setXYZW(i, x, y, z, this.time.value);
    this.vel.setXYZW(i, vx, vy, vz, life);
    this.look.setXYZW(i, size, grow, shade, alpha);
    this.from = Math.min(this.from, i);
    this.to = Math.max(this.to, i);
  }
  /** Sends the frame's new puffs to the graphics card. */
  flush(): void {
    if (this.to < 0) return;
    for (const a of [this.pos, this.vel, this.look]) {
      a.clearUpdateRanges();
      a.addUpdateRange(this.from * 4, (this.to - this.from + 1) * 4);
      a.needsUpdate = true;
    }
    this.from = MAX;
    this.to = -1;
  }
}
