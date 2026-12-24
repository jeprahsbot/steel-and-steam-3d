// A page for looking at the models one by one while making them (viewer.html). Not in the game.
import * as THREE from 'three';
import { LOCOS } from '../rolling';
import { CARGO_IDS, INDUSTRY_KINDS } from '../cargo';
import { industryModel } from './industry3';
import { stationModel } from './stations3';
import { makeBuildings } from './buildings';
import { vehicleModel, wheelShapes, type VehicleModel } from './engines';
import { modelMaterial, lin } from './kit3';
import { SKY, SUN_DIR, makeRenderer, makeSun, skyReflection } from './light';
import { makeTrees } from './trees';

const q = new URLSearchParams(location.search);
const r = makeRenderer();
document.body.appendChild(r.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(SKY);
scene.environment = skyReflection(r);
scene.environmentIntensity = 0.55;
const sun = makeSun();
scene.add(sun, sun.target);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b7a45, roughness: 1 }));
ground.receiveShadow = true;
scene.add(ground);
const mat = modelMaterial();
const wheels = wheelShapes();
function add(g: THREE.BufferGeometry, x: number, y: number, z: number, m: THREE.Material = mat): THREE.Mesh {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  scene.add(o);
  return o;
}
function vehicle(v: VehicleModel, x: number, z: number): void {
  add(v.geo, x, 0, z);
  for (const w of v.wheels) for (const s of [1, -1]) {
    const m = new THREE.InstancedMesh(w.spoked ? wheels.spoked : wheels.plain, mat, 1);
    m.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3(x + w.x, w.r, z + s * 0.056), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), s > 0 ? 0 : Math.PI), new THREE.Vector3(w.r, w.r, 1)));
    if (w.spoked) m.setColorAt(0, lin(v.wheelColor));
    m.castShadow = true;
    scene.add(m);
  }
}
const what = q.get('show') ?? 'locos';
let W = 2.6;
if (what === 'locos') {
  const from = Number(q.get('from') ?? 0);
  LOCOS.slice(from, from + 8).forEach((m, i) => {
    const [x, z] = [-0.75 + (i % 2) * 1.35, -0.75 + Math.floor(i / 2) * 0.5];
    vehicle(vehicleModel('loco', m.id, false), x, z);
    if (!m.power) vehicle(vehicleModel('tender', m.id, false), x - 0.6, z);
  });
} else if (what === 'cars') {
  const id = q.get('loco') ?? 'yeoman';
  CARGO_IDS.forEach((c, i) => vehicle(vehicleModel(c, id, true), -0.75 + (i % 3) * 0.72, -0.75 + Math.floor(i / 3) * 0.45));
} else if (what === 'industry') {
  const lv = Number(q.get('level') ?? 2);
  INDUSTRY_KINDS.slice(Number(q.get('from') ?? 0), Number(q.get('from') ?? 0) + 5).forEach((k, i) => add(industryModel(k, lv, i).geo, -2.2 + (i % 3) * 2.2, 0.02, -1.2 + Math.floor(i / 3) * 2.3));
  W = 7.5;
} else if (what === 'stations') {
  const e = Number(q.get('era') ?? 1);
  (['annex', 'depot', 'station', 'terminal'] as const).forEach((k, i) => add(stationModel(k, [[0, 0.44], [0, 0.44], [-0.42, 0.02, 0.24, 0.68], [-0.85, -0.41, -0.2, 0.24, 0.45, 0.89]][i], 0.98, e, null, i, i === 1, [2, 8, 18, 34][i]), -1.1 + (i % 2) * 1.6, 0, -0.6 + Math.floor(i / 2) * 1.5));
  W = 4;
} else if (what === 'town') {
  const b = makeBuildings();
  const all = [...b.houses, ...b.shops, ...b.rows, ...b.hotels, ...b.blocks, ...b.churches, b.hall, ...b.barns, b.silo, b.hay, b.windmill, ...b.towers, ...b.deco, ...b.glass];
  all.forEach((g, i) => add(g, -2.6 + (i % 10) * 0.6, 0, 1.6 - Math.floor(i / 10) * 0.75));
  W = 6.5;
} else {
  const t = makeTrees();
  [...t.near, ...t.far].forEach((g, i) => add(g, -1.2 + i * 0.5, 0, 0, t.material));
}
W = Number(q.get('w') ?? W);
const cx = Number(q.get('x') ?? 0);
const cz = Number(q.get('z') ?? 0);
const cam = new THREE.PerspectiveCamera(26, 1, 0.05, 100);
const yaw = Number(q.get('yaw') ?? 0.5);
const pitch = Number(q.get('pitch') ?? 0.5);
function draw(): void {
  r.setPixelRatio(devicePixelRatio);
  r.setSize(innerWidth, innerHeight);
  cam.aspect = innerWidth / innerHeight;
  const d = W / (2 * Math.tan((13 * Math.PI) / 180) * cam.aspect);
  cam.position.set(cx + Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d + 0.1, cz + Math.cos(yaw) * Math.cos(pitch) * d);
  cam.lookAt(cx, 0.1, cz);
  cam.updateProjectionMatrix();
  sun.position.copy(SUN_DIR).multiplyScalar(12);
  const c = sun.shadow.camera;
  c.left = c.bottom = -W;
  c.right = c.top = W;
  c.updateProjectionMatrix();
  r.render(scene, cam);
}
draw();
addEventListener('resize', draw);
