// Trees: trunks with crowns of leaf clumps, painted here in code on small cards.

import * as THREE from 'three';
import { rng } from './noise';

/** One picture with a clump of leaves, a fir branch, and a plain corner for trunks. */
function leafTexture(): THREE.CanvasTexture {
  const S = 256;
  const cv = document.createElement('canvas');
  cv.width = S * 2;
  cv.height = S;
  const c = cv.getContext('2d')!;
  const r = rng(77);
  // Broad leaves: many small ovals, darker underneath, paler on top.
  for (let i = 0; i < 420; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.sqrt(r()) * 112;
    const x = 128 + Math.cos(a) * d;
    const y = 128 + Math.sin(a) * d;
    const l = 88 + (i / 420) * 105 + r() * 50 - (y - 128) * 0.25;
    c.fillStyle = `rgb(${l * 0.98},${l},${l * 0.8})`;
    c.beginPath();
    c.ellipse(x, y, 5 + r() * 6, 3 + r() * 3, r() * Math.PI, 0, Math.PI * 2);
    c.fill();
  }
  // A fir branch: needles either side of a stem, from the trunk (left) to the tip.
  c.save();
  c.translate(S, 0);
  for (let i = 0; i < 520; i++) {
    const t = r();
    const x = 8 + t * 236;
    const w = Math.sin(Math.min(1, t * 1.6 + 0.12) * Math.PI * 0.62) * (1 - t * 0.72) * 118;
    const side = r() < 0.5 ? -1 : 1;
    const l = 80 + r() * 120;
    c.strokeStyle = `rgb(${l * 0.9},${l},${l * 0.9})`;
    c.lineWidth = 2.4 + r() * 1.8;
    c.beginPath();
    c.moveTo(x, 128 + side * w * r() * 0.55);
    c.lineTo(x + 14 + r() * 12, 128 + side * w * (0.45 + r() * 0.55));
    c.stroke();
  }
  c.restore();
  c.fillStyle = '#fff';
  c.fillRect(0, 0, 14, 14);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

class Cards {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  /** A card round a centre with two half-edges; its light comes as if from a round crown (nx, ny, nz). */
  card(c: THREE.Vector3, u: THREE.Vector3, v: THREE.Vector3, n: THREE.Vector3[], fir: boolean, k: number): void {
    const b = this.pos.length / 3;
    const [u0, u1] = fir ? [0.505, 0.995] : [0.03, 0.47];
    ([[-1, -1, u0, 0.03], [1, -1, u1, 0.03], [1, 1, u1, 0.97], [-1, 1, u0, 0.97]] as const).forEach(([a, d, s, t], i) => {
      const p = c.clone().addScaledVector(u, a).addScaledVector(v, d);
      this.pos.push(p.x, p.y, p.z);
      const m = n[i % n.length];
      this.nor.push(m.x, m.y, m.z);
      this.uv.push(s, t);
      this.col.push(k, k, k);
    });
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  trunk(h: number, r0: number, r1: number, seg: number, color: number, bend = 0): void {
    const b = this.pos.length / 3;
    const c = new THREE.Color(color);
    for (let j = 0; j <= 1; j++)
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const r = j ? r1 : r0;
        this.pos.push(Math.cos(a) * r + bend * j, j ? h : -0.08, Math.sin(a) * r);
        this.nor.push(Math.cos(a), 0, Math.sin(a));
        this.uv.push(0.012, 0.976);
        this.col.push(c.r, c.g, c.b);
      }
    for (let i = 0; i < seg; i++) this.idx.push(b + i, b + seg + 1 + i, b + i + 1, b + i + 1, b + seg + 1 + i, b + seg + 2 + i);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    g.computeBoundingSphere();
    return g;
  }
}

/** A broadleaf tree about 1 unit tall: a trunk, and a crown of several uneven clumps. */
function broadleaf(seed: number, lobes: number, per: number, size: number, tall: number): THREE.BufferGeometry {
  const r = rng(seed);
  const k = new Cards();
  k.trunk(0.55, 0.034, 0.016, per > 3 ? 7 : 4, 0x5a4632, 0.02);
  for (let l = 0; l < lobes; l++) {
    const la = l * 2.4 + r() * 0.8;
    const lf = l / Math.max(1, lobes - 1);
    const out = l === lobes - 1 ? 0.03 : 0.15 + r() * 0.06;
    const lc = new THREE.Vector3(Math.cos(la) * out, 0.46 + lf * tall + (r() - 0.5) * 0.06, Math.sin(la) * out);
    const lr = 0.15 + r() * 0.035;
    for (let i = 0; i < per; i++) {
      const phi = Math.acos(1 - (1.7 * (i + 0.5)) / per);
      const th = i * 2.39996 + r() * 0.7;
      const d = new THREE.Vector3(Math.sin(phi) * Math.cos(th), Math.cos(phi), Math.sin(phi) * Math.sin(th));
      const c = lc.clone().addScaledVector(d, lr * (0.55 + r() * 0.5));
      const n = d.clone().add(new THREE.Vector3(r() - 0.5, r() * 0.6 - 0.1, r() - 0.5).multiplyScalar(1.3)).normalize();
      const u = new THREE.Vector3(0, 1, 0).cross(n).normalize().applyAxisAngle(n, r() * 6.28);
      const v = n.clone().cross(u);
      const s = size * (0.75 + r() * 0.5);
      // Lit as if round: partly by its clump, partly by the whole crown.
      const crown = c.clone().sub(new THREE.Vector3(0, 0.5, 0)).normalize();
      const base = d.clone().multiplyScalar(0.8).addScaledVector(crown, 0.7);
      const norms = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => base.clone().addScaledVector(u, a * 0.4).addScaledVector(v, b * 0.4).add(new THREE.Vector3(0, 0.25, 0)).normalize());
      const depth = Math.min(1, c.clone().sub(new THREE.Vector3(0, 0.55, 0)).length() / 0.3);
      k.card(c, u.multiplyScalar(s), v.multiplyScalar(s), norms, false, (0.45 + 0.35 * depth) * (0.72 + 0.4 * Math.min(1, Math.max(0, (c.y - 0.35) / 0.5))));
    }
  }
  return k.build();
}

function fir(seed: number, tiers: number, per: number): THREE.BufferGeometry {
  const r = rng(seed);
  const k = new Cards();
  k.trunk(0.9, 0.028, 0.004, per > 4 ? 6 : 3, 0x42301f);
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1);
    const y = 0.17 + (1 - (1 - f) ** 1.35) * 0.81;
    const len = 0.285 * (1 - f * 0.8);
    for (let i = 0; i < per; i++) {
      const a = (i / per) * Math.PI * 2 + t * 0.7 + r() * 0.3;
      const out = new THREE.Vector3(Math.cos(a), -0.42 - 0.2 * (1 - f), Math.sin(a)).normalize();
      const side = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
      const c = new THREE.Vector3(0, y, 0).addScaledVector(out, len * 0.5);
      const up = new THREE.Vector3(Math.cos(a) * 0.55, 0.75, Math.sin(a) * 0.55).normalize();
      const w = (len * 2.6 * Math.PI) / per / 2 + 0.012;
      k.card(c, out.clone().multiplyScalar(len * 0.56), side.multiplyScalar(w), [up], true, 0.68 + 0.4 * f);
    }
  }
  return k.build();
}

export interface TreeKit {
  /** Shapes for close up and for further off, by kind: two broadleaf, one fir. */
  near: THREE.BufferGeometry[];
  far: THREE.BufferGeometry[];
  material: THREE.MeshStandardMaterial;
}

export function makeTrees(): TreeKit {
  const material = new THREE.MeshStandardMaterial({ map: leafTexture(), alphaTest: 0.42, vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, envMapIntensity: 0.55 });
  material.onBeforeCompile = (sh) => {
    // Light the back of a leaf card like its front.
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif');
  };
  return {
    near: [broadleaf(5, 6, 7, 0.108, 0.26), broadleaf(9, 7, 6, 0.1, 0.36), fir(3, 11, 7)],
    far: [broadleaf(5, 4, 3, 0.17, 0.26), broadleaf(9, 4, 3, 0.16, 0.36), fir(3, 6, 4)],
    material,
  };
}
export const TREE_FIR = 2;
