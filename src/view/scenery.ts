// What stands on the land, a block of squares at a time: trees, town buildings by the town's size
// and the age, farms and industries. Blocks near the camera are made as they come into view.

import * as THREE from 'three';
import { throatOf } from './curves';
import { lineShift } from '../lanes';
import { T } from '../terrain';
import { Kind, DX, DY, INDUSTRY_SPAN, type City, type World } from '../world';
import { townTiles } from '../towns';
import { Batch } from './batch';
import { makeBuildings, type BuildingKit } from './buildings';
import { BLOCK, type Ground } from './ground';
import type { Heights } from './heights';
import { industryModel } from './industry3';
import { Kit3, lin, mixHex } from './kit3';
import { hash2, rng, vnoise } from './noise';
import { makeTrees, type TreeKit } from './trees';

export interface Block {
  group: THREE.Group;
  trees: THREE.InstancedMesh[];
  /** Chimneys that smoke, in map units. */
  smoke: [number, number, number][];
  used: number;
}

/** 0 before 1870, then 1870, 1900, 1925 and 1960. */
export const eraOf = (year: number): number => (year < 1870 ? 0 : year < 1900 ? 1 : year < 1925 ? 2 : year < 1960 ? 3 : 4);

interface Lot { rank: number; city: City; order: number }

/** One tree in this many is left standing on the wide view (drawn bigger). */
const THIN = 5;

export class Scenery {
  readonly group = new THREE.Group();
  readonly blocks = new Map<number, Block>();
  private kit: BuildingKit = makeBuildings();
  readonly treeKit: TreeKit = makeTrees();
  /** Trees grow on the wide view, where fewer are drawn. */
  readonly treeScale = { value: 1 };
  private lots = new Map<number, Lot>();
  private stale = new Set<string>();
  private near = true;
  private thin = false;
  era = 0;
  readonly nx: number;
  readonly ny: number;
  private hump: THREE.BufferGeometry;

  constructor(private world: World, private heights: Heights, private ground: Ground, private material: THREE.Material) {
    this.nx = Math.ceil(world.w / BLOCK);
    this.ny = Math.ceil(world.h / BLOCK);
    for (const c of world.cities) this.countLots(c);
    const m = this.treeKit.material;
    const before = m.onBeforeCompile;
    m.onBeforeCompile = (sh, r) => {
      before.call(m, sh, r);
      sh.uniforms.uTree = this.treeScale;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTree;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed *= uTree;');
    };
    const k = new Kit3();
    k.dome(0, -0.02, 0, 0.05, 0.05, 0.05, 0xd0a546, { seg: 8, rough: 1 });
    this.hump = k.build();
  }

  /** Ranks a town's squares from its middle out: 0 is the centre, 1 the edge. */
  private countLots(c: City): void {
    const tiles = townTiles(this.world, c)
      .map((t) => ({ i: this.world.idx(t.x, t.y), d: Math.hypot(t.x - c.x, t.y - c.y) + hash2(t.x, t.y, 71) * 1.6 }))
      .sort((a, b) => a.d - b.d);
    let order = 0;
    tiles.forEach((t, k) => {
      const free = !this.world.track[t.i] && !this.world.stationId[t.i] && !this.world.industryId[t.i] && !this.heights.extraFlat.has(t.i);
      this.lots.set(t.i, { rank: tiles.length > 1 ? k / (tiles.length - 1) : 0, city: c, order: free ? order++ : -1 });
    });
  }

  /** Squares changed: their blocks are made again when next seen. */
  invalidate(x0: number, y0: number, x1: number, y1: number): void {
    const cities = new Set<City>();
    for (let y = Math.max(0, y0); y <= Math.min(this.world.h - 1, y1); y++)
      for (let x = Math.max(0, x0); x <= Math.min(this.world.w - 1, x1); x++) {
        if (this.world.t(x, y) !== T.Town) continue;
        const c = this.lots.get(this.world.idx(x, y))?.city ?? this.world.nearestCity(x, y, 40);
        if (c) cities.add(c);
      }
    for (const c of cities) this.stale.add(c.name);
    for (let by = Math.floor((y0 - 1) / BLOCK); by <= Math.floor((y1 + 1) / BLOCK); by++)
      for (let bx = Math.floor((x0 - 1) / BLOCK); bx <= Math.floor((x1 + 1) / BLOCK); bx++) this.drop(by * this.nx + bx);
  }
  setYear(year: number): void {
    const e = eraOf(year);
    if (e === this.era) return;
    this.era = e;
    for (const key of [...this.blocks.keys()]) {
      const bx = key % this.nx;
      const by = Math.floor(key / this.nx);
      let town = false;
      for (let y = by * BLOCK; y < Math.min(this.world.h, (by + 1) * BLOCK) && !town; y++) for (let x = bx * BLOCK; x < Math.min(this.world.w, (bx + 1) * BLOCK) && !town; x++) town = this.world.t(x, y) === T.Town;
      if (town) this.drop(key);
    }
  }

  drop(key: number): void {
    const b = this.blocks.get(key);
    if (!b) return;
    this.group.remove(b.group);
    b.group.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) o.dispose();
      else if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.blocks.delete(key);
  }

  /** Close views use the full tree shapes; the wide view a fifth of the trees. */
  setDetail(near: boolean, thin: boolean, shadows: boolean): void {
    this.treeScale.value = thin ? 1.75 : 1;
    if (near === this.near && thin === this.thin) return;
    this.near = near;
    this.thin = thin;
    for (const b of this.blocks.values()) this.fit(b);
    void shadows;
  }
  private fit(b: Block): void {
    for (const m of b.trees) {
      const u = m.userData as { kind: number; all: number };
      m.geometry = (this.near ? this.treeKit.near : this.treeKit.far)[u.kind];
      m.count = this.thin ? Math.ceil(u.all / THIN) : u.all;
    }
  }

  build(bx: number, by: number, used: number): Block {
    for (const n of this.stale) {
      const c = this.world.cityByName(n);
      if (c) this.countLots(c);
    }
    this.stale.clear();
    const { world, heights } = this;
    const batch = new Batch();
    const smoke: [number, number, number][] = [];
    const trees: number[][] = [[], [], []];
    const x1 = Math.min(world.w, (bx + 1) * BLOCK);
    const y1 = Math.min(world.h, (by + 1) * BLOCK);
    for (let y = by * BLOCK; y < y1; y++)
      for (let x = bx * BLOCK; x < x1; x++) {
        const i = world.idx(x, y);
        const t = world.terrain[i];
        const ind = world.industryId[i] ? world.industries[world.industryId[i] - 1] : undefined;
        if (ind) {
          if (ind.x === x && ind.y === y) {
            const m = industryModel(ind.kind, ind.level, ind.id);
            const c = INDUSTRY_SPAN / 2;
            const h = Math.max(0.05, heights.trackY(x + c, y + c) + 0.004);
            batch.add(m.geo, x + c, h, y + c, 0, 1);
            for (const s of m.smoke) smoke.push([x + c + s[0], h + s[1], y + c + s[2]]);
          }
          continue;
        }
        if (heights.extraFlat.has(i) || world.stationId[i]) continue;
        const rail = world.track[i] !== 0 && world.kind[i] !== Kind.Tunnel;
        if (t === T.Town) {
          if (rail) this.lineside(x, y, trees);
          else this.town(x, y, batch, trees, smoke);
        } else this.country(x, y, t, rail, batch, trees);
      }
    const group = new THREE.Group();
    const b: Block = { group, trees: [], smoke, used };
    if (!batch.empty) {
      const m = new THREE.Mesh(batch.build(), this.material);
      m.castShadow = m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      group.add(m);
    }
    const mat4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    trees.forEach((list, kind) => {
      const n = list.length / 6;
      if (!n) return;
      const m = new THREE.InstancedMesh(this.treeKit.near[kind], this.treeKit.material, n);
      // Shuffled, so the first fifth is an even scatter of all of them.
      const r = rng(bx * 131 + by * 7 + kind);
      const order = Array.from({ length: n }, (_, j) => j);
      for (let j = n - 1; j > 0; j--) {
        const o = Math.floor(r() * (j + 1));
        [order[j], order[o]] = [order[o], order[j]];
      }
      order.forEach((o, j) => {
        const p = o * 6;
        q.setFromAxisAngle(up, list[p + 4]);
        const s = list[p + 3];
        mat4.compose(new THREE.Vector3(list[p], list[p + 1] - 0.01, list[p + 2]), q, new THREE.Vector3(s, s, s));
        m.setMatrixAt(j, mat4);
        m.setColorAt(j, col.copy(lin(list[p + 5])).multiplyScalar(1.9));
      });
      m.userData = { kind, all: n };
      m.castShadow = true;
      m.receiveShadow = true;
      m.matrixAutoUpdate = false;
      m.computeBoundingSphere();
      b.trees.push(m);
      group.add(m);
    });
    this.fit(b);
    this.group.add(group);
    this.blocks.set(by * this.nx + bx, b);
    return b;
  }

  /** Is a point clear of every track near it? */
  private clear(px: number, pz: number, gap: number): boolean {
    const { world } = this;
    const tx = Math.floor(px);
    const ty = Math.floor(pz);
    for (let y = ty - 1; y <= ty + 1; y++)
      for (let x = tx - 1; x <= tx + 1; x++) {
        if (!world.inBounds(x, y)) continue;
        const i = world.idx(x, y);
        const mask = world.track[i];
        if (!mask || world.kind[i] === Kind.Tunnel) continue;
        const to = throatOf(world, x, y);
        const wide = to >= 0 ? world.tracksAt(x + DX[to], y + DY[to]) * 0.8 : world.lanes[i];
        const reach = gap + (Math.max(1, wide) - 1) * 0.17 + lineShift(world, x, y);
        const cx = px - x - 0.5;
        const cz = pz - y - 0.5;
        for (let d = 0; d < 8; d++) {
          if (!(mask & (1 << d))) continue;
          const ex = DX[d] / 2;
          const ez = DY[d] / 2;
          const s = Math.max(0, Math.min(1, (cx * ex + cz * ez) / (ex * ex + ez * ez)));
          if (Math.hypot(cx - ex * s, cz - ez * s) < reach) return false;
        }
      }
    return true;
  }

  private tree(trees: number[][], kind: number, x: number, z: number, size: number, color: number, yaw: number): void {
    const h = this.heights.heightAt(x, z);
    if (h < 0.035) return;
    trees[kind].push(x, h, z, size, yaw, color);
  }
  /** A leaf colour: mostly deep greens, a few lighter or turning. */
  private leaf(x: number, z: number, k: number): number {
    const patch = vnoise(x * 0.21, z * 0.21, 77);
    const base = mixHex(0x5a7d30, 0x8aa044, patch * 0.7 + k * 0.3);
    if (k > 0.965) return mixHex(base, 0xc8923a, 0.6);
    return mixHex(base, 0x3f6428, (1 - k) * 0.5);
  }
  private firColor(k: number): number {
    return mixHex(0x3d6040, 0x64864e, k);
  }

  private lineside(x: number, y: number, trees: number[][]): void {
    const r = rng(x * 7349 + y * 911);
    for (let n = 0; n < 2; n++) {
      const [px, pz] = [x + r(), y + r()];
      const k = r();
      if (this.clear(px, pz, 0.27)) this.tree(trees, k < 0.5 ? 0 : 1, px, pz, 0.2 + r() * 0.1, this.leaf(px, pz, k), r() * 6.28);
    }
  }

  private country(x: number, y: number, t: number, rail: boolean, batch: Batch, trees: number[][]): void {
    if (t === T.Ocean || t === T.Lake) return;
    const { world, ground } = this;
    const r = rng(x * 7349 + y * 911);
    const field = ground.fieldAt(x, y);
    const put = (px: number, pz: number, size: number, firs: number): void => {
      const k = r();
      const fir = r() < firs;
      if (!this.clear(px, pz, 0.26)) return;
      if (fir) this.tree(trees, 2, px, pz, size * 1.12, this.firColor(k), r() * 6.28);
      else this.tree(trees, r() < 0.55 ? 0 : 1, px, pz, size, this.leaf(px, pz, k), r() * 6.28);
    };
    if (field) {
      // Trees along the hedges; haystacks in the wheat.
      const n = Math.floor(r() * 3);
      for (let j = 0; j < n; j++) {
        const s = r();
        const side = r() < 0.5;
        const [a, b] = ground.plot(x, y);
        const [c, d] = side ? ground.plot(x, y - 1) : ground.plot(x - 1, y);
        if (a === c && b === d) continue; // only along the edge of a plot
        if (side) put(x + s, y + 0.02, 0.2 + r() * 0.12, 0);
        else put(x + 0.02, y + s, 0.2 + r() * 0.12, 0);
      }
      if (field === 1 && r() < 0.22) for (let j = 0; j < 4; j++) batch.add(this.hump, x + 0.2 + (j % 2) * 0.35 + r() * 0.2, this.heights.heightAt(x + 0.4, y + 0.4), y + 0.2 + (j >> 1) * 0.35 + r() * 0.2, r() * 6, 0.9 + r() * 0.4);
      return;
    }
    if (t === T.Clear && !rail) {
      let fields = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (world.inBounds(x + dx, y + dy) && ground.fieldAt(x + dx, y + dy)) fields++;
      if (fields >= 2 && r() < 0.3 && this.heights.heightAt(x + 0.5, y + 0.5) > 0.05) {
        this.farm(x, y, r, batch);
        for (let j = 0; j < 4; j++) put(x + 0.08 + r() * 0.25, y + 0.06 + r() * 0.12, 0.24 + r() * 0.12, 0);
        return;
      }
    }
    const firs = t === T.Mountains ? 0.9 : t === T.Hills ? 0.35 : 0.08 + 0.35 * vnoise(x * 0.08, y * 0.08, 91);
    // Trees stand thickest inside a wood and thin out over open country.
    let n: number;
    if (t === T.Woods) n = 14;
    else if (t === T.Hills) n = 1 + Math.round(9 * Math.max(0, vnoise(x * 0.3, y * 0.3, 92) - 0.25));
    else if (t === T.Mountains) n = 10;
    else if (t === T.River) n = 4;
    else {
      const v = vnoise(x * 0.35, y * 0.35, 93);
      n = v > 0.68 ? 5 : r() < 0.55 ? 1 : 0;
    }
    for (let j = 0; j < n; j++) {
      const px = x + r();
      const pz = y + r();
      const h = this.heights.heightAt(px, pz);
      if (t === T.Mountains && h > 2.15 - r() * 0.7) continue;
      put(px, pz, (t === T.Woods ? 0.3 : 0.24) + r() * 0.16, firs);
    }
  }

  private farm(x: number, y: number, r: () => number, batch: Batch): void {
    const { kit } = this;
    const at = (g: THREE.BufferGeometry, a: number, b: number, yaw: number, k: number): void => {
      if (this.clear(x + a, y + b, 0.36)) batch.add(g, x + a, this.heights.heightAt(x + a, y + b), y + b, yaw, k);
    };
    const turn = Math.floor(r() * 4) * (Math.PI / 2);
    at(kit.houses[Math.floor(r() * kit.houses.length)], 0.27, 0.7, 0, 0.85);
    at(kit.barns[r() < 0.75 ? 0 : 1], 0.7, 0.35, turn, 1.05);
    at(kit.silo, 0.42, 0.28, 0, 0.95);
    if (r() < 0.4) at(kit.windmill, 0.86, 0.76, 0, 1);
    at(kit.hay, 0.58, 0.75, r() * 3, 1);
  }

  private town(x: number, y: number, batch: Batch, trees: number[][], smoke: [number, number, number][]): void {
    const { kit, era } = this;
    const lot = this.lots.get(this.world.idx(x, y));
    const rank = lot?.rank ?? 1;
    const size = lot?.city.size ?? 1;
    const r = rng(x * 9241 + y * 523 + 5);
    const cx = x + 0.5;
    const cz = y + 0.5;
    const pick = <A,>(a: A[]): A => a[Math.floor(r() * a.length)];
    const put = (g: THREE.BufferGeometry, a: number, b: number, yaw: number, k: number): void => {
      const [px, pz] = [cx + a, cz + b];
      if (!this.clear(px, pz, 0.32)) return;
      // Nothing stands with a corner in the water.
      for (const [u, v] of [[-0.17, -0.17], [0.17, -0.17], [-0.17, 0.17], [0.17, 0.17]]) if (this.heights.heightAt(px + u, pz + v) < 0.015) return;
      batch.add(g, px, Math.max(0.045, this.heights.heightAt(px, pz)), pz, yaw, k, 0.94 + r() * 0.12);
    };
    const garden = (n: number): void => {
      for (let j = 0; j < n; j++) {
        const [a, b] = [(r() - 0.5) * 0.16, (r() - 0.5) * 0.8];
        const k = r();
        const [px, pz] = [cx + (r() < 0.5 ? a : (r() < 0.5 ? -1 : 1) * 0.41), cz + b];
        if (this.clear(px, pz, 0.26)) this.tree(trees, r() < 0.6 ? 0 : 1, px, pz, 0.17 + r() * 0.1, this.leaf(px, pz, k), r() * 6.28);
      }
    };
    // Landmarks on the first free lots by the middle.
    if (lot && lot.order === 1 && size >= 2) {
      put(kit.hall, 0, -0.02, 0, 1.12);
      garden(4);
      return;
    }
    if (lot && lot.order === (size >= 2 ? 3 : 0)) {
      put(kit.churches[size >= 2 ? 1 : 0], -0.03, 0, 0, size >= 2 ? 1.05 : 1.1);
      garden(3);
      return;
    }
    // Four plots to a square, each facing its street.
    const four = (f: (a: number, b: number, yaw: number) => void): void => {
      for (const b of [-1, 1]) for (const a of [-1, 1]) f(a, b, b > 0 ? 0 : Math.PI);
    };
    // How built-up it is here: 3 towers, 2 blocks, 1 rows and shops, 0 houses.
    const v = rank + (r() - 0.5) * 0.18;
    const steps = [[-1, -1, 0.12], [-1, 0.08, 0.3], [0.06, 0.26, 0.52], [0.2, 0.46, 0.74]][size];
    const dense = v < steps[0] ? 3 : v < steps[1] ? 2 : v < steps[2] ? 1 : 0;
    // Towers keep out of the way between the viewer and a station.
    const hides = this.world.stations.some((s) => x >= s.x && y >= s.y && x - s.x <= 2 && y - s.y <= 2);
    if (dense === 3) {
      const tall = era === 0 ? kit.hotels : era === 1 ? kit.blocks : era === 2 ? kit.towers : era === 3 ? kit.deco : r() < 0.6 ? kit.glass : kit.deco;
      let n = 0;
      four((a, b, yaw) => {
        const high = !hides && era >= 2 && r() < (n ? 0.4 : 0.85);
        if (high) n++;
        put(high ? pick(tall) : pick(era ? kit.blocks : r() < 0.5 ? kit.hotels : kit.rows), a * 0.212, b * 0.205, yaw, high ? (era >= 3 ? 0.84 : 0.9) : 1.06);
      });
      return;
    }
    if (dense === 2) {
      four((a, b, yaw) => put(r() < 0.18 ? pick(kit.hotels) : pick(era ? (r() < 0.65 ? kit.blocks : kit.rows) : kit.rows), a * 0.21, b * 0.2, yaw, 1.08));
      return;
    }
    if (dense === 1) {
      four((a, b, yaw) => {
        const c = r();
        if (c < 0.12) return garden(1);
        put(c < 0.62 ? pick(era < 2 && size < 2 ? kit.shops : r() < 0.35 && era < 3 ? kit.shops : kit.rows) : pick(kit.houses), a * 0.212, b * 0.2, yaw, 1.04);
      });
      return;
    }
    four((a, b, yaw) => {
      if (r() < 0.12 + Math.max(0, rank - 0.6) * 0.7) {
        garden(2);
        return;
      }
      put(pick(kit.houses), a * 0.215, b * 0.19, yaw, 0.98);
      if (era < 4 && r() < 0.12) smoke.push([cx + a * 0.21, this.heights.heightAt(cx, cz) + 0.35, cz + b * 0.19]);
    });
    garden(3);
  }
}

