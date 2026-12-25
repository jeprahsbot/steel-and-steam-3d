// Every engine and car on the roster, modelled in code. Shapes are our own, toy-like and
// period-true: each engine's wheels, boiler, cab and livery follow its entry in rolling.ts.
//
// A vehicle is about 0.56 squares long, centred on x = 0, facing +x, with y = 0 on the rails.

import * as THREE from 'three';
import { LOCOS, locoById, powerOf, type CarType, type LocoModel } from '../rolling';
import { Kit3, Tex, mixHex, shadeHex, type Surf } from './kit3';
import { loft, type Station, type Strip } from './loft';

export interface Wheel { x: number; r: number; spoked: boolean }
export interface VehicleModel {
  geo: THREE.BufferGeometry;
  wheels: Wheel[];
  wheelColor: number;
  /** Coupled drivers: the crank pins joined by a rod, and the cylinder that drives them. */
  rods: { xs: number[]; r: number; cyl: number }[];
  /** Where smoke comes out, if anywhere. */
  stack: [number, number] | null;
  power: 'steam' | 'diesel' | 'electric';
}

/** Glass that glows from inside once the light goes (kit3.ts reads a glow over 9 that way). */
const DUSK_LIT = 11.6;
const PAINT: Surf = { rough: 0.32, metal: 0.05 };
const BRASS: Surf = { rough: 0.25, metal: 0.9 };
const STEEL: Surf = { rough: 0.35, metal: 0.8 };
const BLACK: Surf = { rough: 0.5, metal: 0.25 };
const IRON = 0x26262a;
const GZ = 0.056;

/** A richer version of the roster's darker paints, so liveries read in sunlight. */
function paint(c: number): number {
  const col = new THREE.Color(c);
  const h = { h: 0, s: 0, l: 0 };
  col.getHSL(h, THREE.SRGBColorSpace);
  if (h.s > 0.12) {
    h.s = Math.min(1, h.s * 1.08);
    h.l = Math.min(0.72, h.l * 1.22);
  }
  col.setHSL(h.h, h.s, h.l, THREE.SRGBColorSpace);
  return col.getHex(THREE.SRGBColorSpace);
}

function glass(k: Kit3, x: number, y: number, z: number, w: number, h: number, lit = false): void {
  // A pane on each side of the body.
  for (const s of [1, -1]) k.box(x, y, s * z, w, h, 0.004, lit ? 0xf2c878 : 0x1d2b36, { rough: 0.1, metal: 0.1, glow: lit ? 0.55 : DUSK_LIT });
}

/** A bogie: side frames and springs; its wheels are drawn apart so they turn. */
function truck(k: Kit3, x: number, axles: number, gap: number, r: number, wheels: Wheel[], y = 0): void {
  const len = gap * (axles - 1);
  for (let i = 0; i < axles; i++) wheels.push({ x: x - len / 2 + i * gap, r, spoked: false });
  for (const s of [1, -1]) {
    k.box(x, r + 0.006 + y, s * (GZ + 0.017), len + r * 1.2, 0.009, 0.006, 0x3a3733, BLACK);
    for (let i = 0; i < axles; i++) k.box(x - len / 2 + i * gap, r, s * (GZ + 0.02), 0.013, 0.013, 0.008, 0x55504a, BLACK);
    k.box(x, r - 0.003, s * (GZ + 0.017), 0.016, 0.02, 0.008, 0x4a4640, BLACK);
  }
  k.box(x, r + 0.012, 0, 0.05, 0.02, 0.13, 0x2c2a28, BLACK);
}

function coupler(k: Kit3, x: number): void {
  const s = Math.sign(x);
  k.box(x, 0.042, 0, 0.03, 0.012, 0.016, IRON, STEEL);
  k.box(x + s * 0.016, 0.042, 0, 0.012, 0.02, 0.024, IRON, STEEL);
}

// ---------------------------------------------------------------- steam

function steam(m: LocoModel): VehicleModel {
  const k = new Kit3();
  const wheels: Wheel[] = [];
  const rods: VehicleModel['rods'] = [];
  const parts = m.wheels.split('-').map(Number);
  const lead = parts[0] / 2;
  const trail = parts[parts.length - 1] / 2;
  const sets = parts.slice(1, -1).map((n) => n / 2);
  const Y = m.year;
  const early = Y < 1845;
  const ornate = Y < 1880;
  const big = Y >= 1900;
  const body = paint(m.colors.body);
  const accent = paint(m.colors.accent);
  const trim = m.colors.trim;
  const bright = trim === 0xb8b8c0 || trim === 0xc0c0c0 || trim === 0xa0a0a0 ? 0xc9c9cc : 0xe3b84a;
  const boilerColor = body;

  const rb = early ? 0.044 : ornate ? 0.05 : big ? 0.066 : 0.058;
  const wantR = m.work === 'passengers' ? (early ? 0.05 : big ? 0.054 : 0.057) : m.work === 'mixed' ? 0.049 : 0.041;
  // Axles: leading truck at the front, trailing under the cab, drivers between.
  const lr = 0.023;
  const xl = 0.248;
  for (let i = 0; i < lead; i++) wheels.push({ x: xl - i * 0.052, r: lr, spoked: ornate });
  const xt = -0.235;
  for (let i = 0; i < trail; i++) wheels.push({ x: xt + i * 0.052, r: 0.026, spoked: false });
  const x1 = lead ? xl - lead * 0.052 + 0.012 : 0.2;
  const x0 = trail ? xt + trail * 0.052 - 0.008 : -0.2;
  const nd = sets.reduce((a, b) => a + b, 0);
  const gapSets = (sets.length - 1) * 0.036;
  let rd = Math.min(wantR, (x1 - x0 - gapSets) / nd / 2 - 0.0015);
  if (nd === 1) rd = Math.min(0.064, wantR * 1.2);
  let gx = nd <= 2 && !early ? Math.min((x1 - x0) / nd, rd * 2.35) : Math.min((x1 - x0 - gapSets) / nd, rd * 2.25);
  if (nd === 1) gx = 0;
  const span = gx * (nd - 1) + gapSets;
  // Single drivers stand by the firebox; the rest are centred in their room.
  let dx = nd === 1 ? -0.12 : (x0 + x1) / 2 - span / 2 + (early ? -0.01 : 0);
  if (nd === 2 && lead) dx = x0 + rd * 0.75;
  let x = dx;
  for (const n of sets) {
    const xs: number[] = [];
    for (let i = 0; i < n; i++) {
      xs.push(x);
      wheels.push({ x, r: rd, spoked: true });
      x += gx;
    }
    rods.push({ xs: [...xs], r: rd, cyl: Math.min(xs[xs.length - 1] + rd + 0.055, 0.235) });
    x += 0.036;
  }

  // Heights: the boiler clears the drivers.
  const yb = Math.max(rd * 2 * 0.86 + rb * 0.62, 0.105) + (early ? 0.004 : 0.008);
  const cabF = early ? -0.17 : big ? -0.135 : -0.145;
  const cabB = -0.262;
  const front = early ? 0.2 : big ? 0.262 : 0.238;
  const smoke = front - (early ? 0.05 : 0.066);
  const run = rd * 2 > 0.1 ? yb - rb * 0.72 : Math.max(rd * 2 + 0.004, 0.078);

  if (m.streamlined) return streamliner(wheels, rods, rd, body, accent, bright);

  // Frames and running boards.
  k.box(0.0, 0.052, 0, 0.5, 0.024, 0.078, 0x1f1f22, BLACK);
  k.box((cabF + front) / 2 + 0.005, run, 0, front - cabF + 0.01, 0.007, 0.168, shadeHex(body, 0.8), PAINT);
  for (const s of [1, -1]) k.box((cabF + front) / 2 + 0.005, run - 0.007, s * 0.083, front - cabF + 0.01, 0.012, 0.005, ornate ? accent : shadeHex(body, 0.62), PAINT);
  if (ornate || Y < 1912) for (const s of [1, -1]) k.box((cabF + front) / 2 + 0.005, run + 0.001, s * 0.0855, front - cabF + 0.01, 0.0035, 0.002, bright, BRASS);

  // Boiler, firebox and smokebox.
  const bx = (cabF + smoke) / 2;
  k.cyl(bx, yb, 0, rb, smoke - cabF, 'x', boilerColor, { seg: 26, ...PAINT });
  if (early && Y < 1835) {
    // Wood lagging on the very first boilers.
    k.cyl(bx + 0.01, yb, 0, rb + 0.002, smoke - cabF - 0.07, 'x', 0x7a5030, { seg: 20, rough: 0.7 });
  }
  if (big) k.cyl(cabF + 0.05, yb + 0.004, 0, rb * 1.12, 0.13, 'x', boilerColor, { seg: 26, r2: rb * 1.01, ...PAINT });
  k.cyl((smoke + front) / 2, yb, 0, rb * 1.03, front - smoke, 'x', big ? 0x3a3b3f : 0x202023, { seg: 26, rough: 0.55, metal: 0.35 });
  // Smokebox door: a dished plate, a ring, hinges and a number plate.
  k.push();
  k.move(front, yb, 0);
  k.ball(0, 0, 0, 0.013, rb * 0.86, rb * 0.86, big ? 0x47484d : 0x29292c, { seg: 20, rough: 0.5, metal: 0.4 });
  k.pop();
  k.cyl(front + 0.001, yb, 0, rb * 0.99, 0.007, 'x', ornate ? bright : 0x55555a, { seg: 24, open: true, ...STEEL });
  k.cyl(front + 0.014, yb, 0, 0.011, 0.005, 'x', ornate ? bright : 0xa8322a, { seg: 12, ...(ornate ? BRASS : PAINT) });
  for (const dy of [-0.018, 0.018]) k.box(front + 0.011, yb + dy, rb * 0.45, 0.004, 0.005, rb * 0.8, 0x55555a, STEEL);
  // Bands round the boiler.
  const bands = early ? 3 : big ? 6 : 5;
  for (let i = 0; i <= bands; i++) k.cyl(cabF + 0.012 + ((smoke - cabF - 0.02) * i) / bands, yb, 0, rb + 0.0022, 0.0055, 'x', Y < 1915 ? bright : shadeHex(bright, 0.8), { seg: 26, open: true, ...BRASS });
  // Firebox sides down between the frames.
  k.box(cabF + 0.05, yb - rb * 0.6, 0, 0.1, rb * 1.1, big ? 0.115 : 0.085, shadeHex(body, 0.7), PAINT);

  // The chimney tells the age.
  const sx = front - (early ? 0.024 : 0.034);
  let sy = yb + rb;
  if (Y < 1850) {
    k.cyl(sx, sy + 0.035, 0, 0.013, 0.09, 'y', 0x1d1d20, { seg: 14, ...BLACK });
    k.cyl(sx, sy + 0.085, 0, 0.021, 0.014, 'y', bright, { seg: 16, r2: 0.017, ...BRASS });
    k.cyl(sx, sy + 0.005, 0, 0.02, 0.012, 'y', bright, { seg: 16, r2: 0.014, ...BRASS });
    sy += 0.095;
  } else if (Y < 1875) {
    // A wide funnel to catch sparks from wood fires.
    k.lathe([[0.016, 0], [0.013, 0.02], [0.018, 0.034], [0.045, 0.078], [0.043, 0.09], [0.03, 0.104], [0.024, 0.104], [0.012, 0.09]], sx, sy - 0.006, 0, 0x212124, { seg: 20, ...BLACK });
    k.cyl(sx, sy + 0.074, 0, 0.0455, 0.005, 'y', bright, { seg: 20, open: true, ...BRASS });
    k.cyl(sx, sy + 0.002, 0, 0.022, 0.01, 'y', bright, { seg: 16, r2: 0.016, ...BRASS });
    sy += 0.1;
  } else {
    const h = big ? 0.034 : 0.056;
    k.lathe([[0.024, 0], [0.016, 0.01], [0.015, h - 0.012], [0.02, h - 0.004], [0.02, h], [0.013, h], [0.011, h - 0.02]], sx, sy - 0.005, 0, 0x1d1d20, { seg: 18, ...BLACK });
    if (!big) k.cyl(sx, sy + h - 0.008, 0, 0.0205, 0.005, 'y', 0xc07a4a, { seg: 18, open: true, ...BRASS });
    sy += h;
  }
  // Domes: steam and sand.
  const domeC = ornate ? bright : boilerColor;
  const domeS = ornate ? BRASS : PAINT;
  const domes: [number, number, number, number, Surf][] = big
    ? [[bx + 0.05, 0.024, 0.026, boilerColor, PAINT], [bx - 0.035, 0.027, 0.03, boilerColor, PAINT]]
    : early
      ? [[cabF + 0.05, 0.03, 0.055, bright, BRASS]]
      : [[bx + 0.052, 0.02, 0.036, boilerColor, PAINT], [bx - 0.05, 0.025, 0.05, domeC, domeS]];
  for (const [x2, r, h, c, s] of domes) {
    k.cyl(x2, yb + rb + h * 0.2 - 0.006, 0, r, h * 0.55, 'y', c, { seg: 18, ...s });
    k.dome(x2, yb + rb + h * 0.45 - 0.006, 0, r, h * 0.55, r, c, { seg: 18, ...s });
    k.cyl(x2, yb + rb - 0.004, 0, r * 1.22, 0.008, 'y', ornate ? bright : shadeHex(c, 0.8), { seg: 18, r2: r, ...(ornate ? BRASS : PAINT) });
  }
  // Bell in its yoke, whistle, safety valves.
  const bellX = bx + 0.004;
  k.dome(bellX, yb + rb + 0.012, 0, 0.012, 0.018, 0.012, 0xe3b84a, { seg: 12, ...BRASS });
  k.cyl(bellX, yb + rb + 0.012, 0, 0.014, 0.004, 'y', 0xe3b84a, { seg: 12, ...BRASS });
  for (const s of [1, -1]) k.bar([bellX, yb + rb - 0.004, s * 0.016], [bellX, yb + rb + 0.026, s * 0.016], 0.002, IRON, STEEL);
  k.bar([bellX, yb + rb + 0.028, -0.017], [bellX, yb + rb + 0.028, 0.017], 0.002, IRON, STEEL);
  for (const z of [-0.012, 0.012]) k.cyl(cabF + 0.022, yb + rb + 0.012, z, 0.004, 0.03, 'y', 0xe3b84a, { seg: 6, ...BRASS });
  // Handrails along the boiler, and pipes under it.
  for (const s of [1, -1]) {
    k.bar([cabF, yb + rb * 0.52, s * rb * 0.98], [front - 0.012, yb + rb * 0.52, s * rb * 0.98], 0.0022, ornate ? bright : 0xb9b9bd, STEEL);
    for (let i = 0; i < 4; i++) k.ball(cabF + 0.03 + i * 0.095, yb + rb * 0.52, s * rb * 0.97, 0.004, 0.004, 0.004, bright, { seg: 6, ...BRASS });
    if (big) {
      k.tube([[cabF, yb - rb * 0.35, s * (rb + 0.006)], [bx, yb - rb * 0.5, s * (rb + 0.01)], [smoke, yb - rb * 0.5, s * (rb + 0.004)], [smoke + 0.02, yb - rb * 1.2, s * rb * 0.8]], 0.0035, 0x4a4a4e, STEEL);
      if (s > 0) for (const o of [0, 0.02]) k.cyl(bx + 0.02 + o, yb - rb * 0.15, s * (rb + 0.008), 0.0095, 0.036, 'y', 0x4a4a4e, { seg: 10, ...STEEL });
      else k.cyl(bx + 0.02, yb - rb * 0.72, s * (rb + 0.012), 0.013, 0.1, 'x', shadeHex(body, 0.8), { seg: 12, ...PAINT });
    }
  }
  // Headlamp: a big box lamp early, a neat drum later.
  if (Y < 1890) {
    const [hx, hy] = [front + 0.0, yb + rb + (Y < 1850 ? 0.012 : 0.016)];
    k.box(hx, hy, 0, 0.036, 0.04, 0.036, accent, PAINT);
    k.box(hx, hy + 0.024, 0, 0.042, 0.008, 0.042, bright, BRASS);
    k.cyl(hx + 0.019, hy, 0, 0.014, 0.004, 'x', 0xfff0c0, { seg: 14, rough: 0.1, glow: 0.9 });
    k.cyl(hx + 0.0185, hy, 0, 0.0165, 0.004, 'x', bright, { seg: 14, ...BRASS });
    k.box(hx, hy - 0.022, 0, 0.034, 0.005, 0.03, bright, BRASS);
  } else {
    const hy = big ? yb + rb * 0.05 + 0.022 : yb + rb + 0.012;
    k.cyl(front + 0.02, hy, 0, 0.0145, 0.026, 'x', 0x2c2c30, { seg: 14, ...BLACK });
    k.cyl(front + 0.034, hy, 0, 0.0125, 0.003, 'x', 0xfff0c0, { seg: 14, rough: 0.1, glow: 0.9 });
  }

  // Splashers over tall drivers: curved arches with a bright edge.
  if (rd * 2 > run - 0.004) for (const r of rods) for (const wx of r.xs) for (const s of [1, -1]) {
    const h = rd + rd + 0.007 - run;
    if (h < 0.006) continue;
    const half = Math.sqrt(Math.max(0, (rd + 0.007) ** 2 - (run - rd) ** 2));
    const sh = new THREE.Shape();
    const a0 = Math.asin(Math.min(1, (run - rd) / (rd + 0.007)));
    sh.absarc(wx, rd, rd + 0.007, a0, Math.PI - a0, false);
    sh.lineTo(wx + half, run);
    k.extrude(sh, s > 0 ? 0.044 : -0.078, s > 0 ? 0.078 : -0.044, body, { curve: 12, ...PAINT });
    const ring = new THREE.Shape();
    ring.absarc(wx, rd, rd + 0.0075, a0, Math.PI - a0, false);
    ring.absarc(wx, rd, rd + 0.0025, Math.PI - a0, a0, true);
    k.extrude(ring, s > 0 ? 0.0775 : -0.0795, s > 0 ? 0.0795 : -0.0775, bright, { curve: 12, ...BRASS });
  }

  // Cylinders at the front, with their slide bars.
  for (const r of rods) for (const s of [1, -1]) {
    const cy = Math.max(rd, 0.038);
    k.cyl(r.cyl, cy, s * 0.079, big ? 0.02 : 0.017, 0.056, 'x', ornate ? shadeHex(body, 0.9) : 0x333338, { seg: 14, ...PAINT });
    for (const e of [-1, 1]) k.cyl(r.cyl + e * 0.028, cy, s * 0.079, big ? 0.021 : 0.018, 0.005, 'x', ornate ? bright : 0xa0a0a6, { seg: 14, ...STEEL });
    k.box(r.cyl, cy + 0.02, s * 0.077, 0.046, 0.018, 0.022, ornate ? shadeHex(body, 0.9) : 0x333338, PAINT);
    k.bar([r.cyl - 0.03, cy + 0.007, s * 0.084], [r.cyl - 0.075, cy + 0.007, s * 0.084], 0.002, 0xb9b9bd, STEEL);
  }

  // The cab.
  const cw = big ? 0.166 : ornate ? 0.15 : 0.158;
  const roofY = yb + rb + (big ? 0.03 : early ? 0.052 : 0.046);
  const floor = run - (big ? 0.03 : 0.012);
  const mid = (cabF + cabB) / 2;
  const cl = cabF - cabB;
  if (early && Y < 1840) {
    // An open footplate with railings, and a canopy on posts.
    k.box(mid, floor + 0.01, 0, cl, 0.01, cw, 0x6b4a30, { tex: Tex.Planks });
    for (const s of [1, -1]) {
      k.box(mid, floor + 0.036, s * cw * 0.49, cl, 0.044, 0.006, body, PAINT);
      k.box(mid, floor + 0.06, s * cw * 0.49, cl, 0.005, 0.008, bright, BRASS);
      for (const xx of [cabF - 0.004, cabB + 0.004]) k.cyl(xx, (floor + roofY) / 2, s * cw * 0.47, 0.003, roofY - floor, 'y', bright, { seg: 6, ...BRASS });
    }
  } else {
    for (const s of [1, -1]) {
      // Sides with window openings: panels below, posts between, a band above.
      const z = (s * cw) / 2;
      const sill = yb + rb * 0.22;
      const lintel = roofY - 0.014;
      k.box(mid, (floor + sill) / 2, z, cl, sill - floor, 0.007, body, PAINT);
      k.box(mid, (lintel + roofY) / 2, z, cl, roofY - lintel, 0.007, body, PAINT);
      for (const xx of [cabF - 0.005, mid, cabB + 0.005]) k.box(xx, (sill + lintel) / 2, z, 0.009, lintel - sill, 0.007, body, PAINT);
      k.box(mid, (sill + lintel) / 2, z * 0.985, cl - 0.01, lintel - sill, 0.002, 0x24323c, { rough: 0.08, metal: 0.1 });
      // Lining.
      const ln = (y: number): void => void k.box(mid, y, z + s * 0.0042, cl - 0.016, 0.0028, 0.001, bright, BRASS);
      ln(floor + 0.008);
      ln(sill - 0.007);
      for (const xx of [cabF - 0.009, cabB + 0.009]) k.box(xx, (floor + sill) / 2, z + s * 0.0042, 0.0028, sill - floor - 0.015, 0.001, bright, BRASS);
      k.box(mid, (floor + sill) / 2, z + s * 0.0044, 0.034, 0.013, 0.001, bright, BRASS);
    }
    k.box(cabF - 0.003, (floor + roofY) / 2, 0, 0.006, roofY - floor, cw, shadeHex(body, 0.86), PAINT);
    for (const s of [1, -1]) k.box(cabF + 0.001, yb + rb * 0.7, s * (cw / 2 - 0.018), 0.003, 0.026, 0.022, 0x24323c, { rough: 0.08 });
  }
  roof(k, mid - 0.004, roofY, cl + 0.034, cw + 0.018, big ? 0.018 : 0.022, early ? accent : ornate ? accent : big ? 0x2a2a2e : shadeHex(body, 0.55));
  k.box(mid, floor, 0, cl + 0.01, 0.01, cw - 0.004, 0x1f1f22, BLACK);
  // Backhead glow from the fire.
  k.cyl(cabF - 0.008, yb - rb * 0.35, 0, 0.012, 0.004, 'x', 0xff7a2a, { seg: 10, glow: 1.6 });

  // The front: buffer beam and pilot.
  k.box(front + 0.012, 0.06, 0, 0.014, 0.024, 0.15, ornate ? accent : 0x9a2f26, PAINT);
  if (Y >= 1836 && Y < 1925) {
    // A slatted cow-catcher.
    const n = 9;
    for (let i = 0; i < n; i++) {
      const t = (i / (n - 1)) * 2 - 1;
      k.bar([front + 0.014, 0.052, t * 0.068], [front + 0.052 - Math.abs(t) * 0.032, 0.008, t * 0.05], 0.0032, ornate ? accent : 0x3a3a3e, PAINT);
    }
    for (const s of [1, -1]) k.bar([front + 0.053, 0.008, 0], [front + 0.02, 0.008, s * 0.052], 0.004, ornate ? accent : 0x3a3a3e, PAINT);
  } else if (Y >= 1925) {
    k.prism([[front + 0.01, 0.056], [front + 0.045, 0.012], [front + 0.01, 0.012]], -0.06, 0.06, 0x3a3a3e, STEEL);
    for (const s of [1, -1]) k.bar([front + 0.012, 0.062, s * 0.06], [front - 0.03, yb - rb * 0.4, s * 0.052], 0.003, 0xa0a0a6, STEEL);
  } else for (const s of [1, -1]) k.cyl(front + 0.026, 0.058, s * 0.05, 0.011, 0.018, 'x', IRON, { seg: 10, ...STEEL });
  if (trail) k.box(xt + (trail - 1) * 0.026, 0.03, 0, 0.05 + trail * 0.036, 0.016, 0.135, 0x2a2a2d, BLACK);
  if (lead) k.box(xl - (lead - 1) * 0.026, 0.026, 0, 0.03 + lead * 0.03, 0.014, 0.09, ornate ? accent : 0x2a2a2d, BLACK);
  // Steps to the cab.
  for (const s of [1, -1]) {
    k.box(cabB + 0.02, 0.036, s * 0.074, 0.024, 0.005, 0.016, IRON, BLACK);
    for (const o of [-0.011, 0.011]) k.box(cabB + 0.02 + o, (0.036 + floor) / 2, s * 0.074, 0.003, floor - 0.036, 0.014, IRON, BLACK);
  }
  return { geo: k.build(), wheels, wheelColor: ornate ? accent : big ? 0x3a3a3e : shadeHex(body, 0.8), rods, stack: [sx, sy], power: 'steam' };
}

/** A curved cab or coach roof: ends at the eaves, arched across. */
function roof(k: Kit3, x: number, y: number, len: number, w: number, rise: number, color: number, s: Surf = { rough: 0.55, metal: 0.15 }): void {
  const n = 8;
  const pts: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI;
    pts.push([(-Math.cos(a) * w) / 2, Math.sin(a) * rise]);
  }
  k.push();
  k.move(x, y, 0);
  k.turn(Math.PI / 2);
  k.prism([...pts, [w / 2, -0.005], [-w / 2, -0.005]], -len / 2, len / 2, color, s);
  k.pop();
}

/** The Kestrel: a boiler under a smooth casing. */
function streamliner(wheels: Wheel[], rods: VehicleModel['rods'], rd: number, body: number, accent: number, bright: number): VehicleModel {
  const k = new Kit3();
  const top = 0.232;
  const st: Station[] = [];
  const sect = (x: number, w: number, y0: number, h: number, sharp: number): Station => ({
    x,
    pts: [[w * 0.98, y0], [w, y0 + (h - y0) * 0.22], [w, y0 + (h - y0) * 0.32], [w * 0.97, y0 + (h - y0) * 0.56], [w * (0.86 - sharp * 0.1), y0 + (h - y0) * 0.78], [w * (0.56 - sharp * 0.1), y0 + (h - y0) * 0.94], [w * 0.25, h - 0.001], [0, h]],
  });
  for (const x of [-0.27, -0.14, 0.05, 0.16]) st.push(sect(x, 0.083, 0.082, top, 0));
  // The bullet nose rounds down and in.
  for (const [x, w, h] of [[0.2, 0.082, 0.226], [0.235, 0.076, 0.21], [0.262, 0.064, 0.186], [0.282, 0.044, 0.156], [0.294, 0.014, 0.125]]) st.push(sect(x, w, 0.082 - (x - 0.16) * 0.28, h, 0.3));
  const p: Strip = { color: body, ...PAINT, rough: 0.2, metal: 0.3 };
  const silver: Strip = { color: accent, rough: 0.2, metal: 0.75 };
  loft(k, st, [p, silver, p, p, p, p, p], { color: 0x222226 });
  // Skirt over the running gear, open at the drivers.
  for (const s of [1, -1]) {
    k.box(0.0, 0.078, s * 0.08, 0.52, 0.012, 0.004, accent, silver);
    k.box(0.215, 0.05, s * 0.074, 0.09, 0.05, 0.004, body, p);
    k.box(-0.235, 0.05, s * 0.078, 0.06, 0.05, 0.004, body, p);
    k.box(0.0, 0.118, s * 0.0835, 0.4, 0.004, 0.002, bright, BRASS);
  }
  k.box(0, 0.05, 0, 0.5, 0.03, 0.08, 0x1f1f22, BLACK);
  k.prism([[0.24, 0.07], [0.296, 0.05], [0.29, 0.01], [0.24, 0.01]], -0.05, 0.05, body, p);
  k.box(0.293, 0.042, 0, 0.012, 0.018, 0.03, 0xb9b9bd, STEEL);
  // Headlamp in the nose, chimney slot, cab windows.
  k.cyl(0.289, 0.145, 0, 0.0135, 0.02, 'x', 0xfff0c0, { seg: 16, rough: 0.1, glow: 1 });
  k.cyl(0.286, 0.145, 0, 0.017, 0.016, 'x', accent, { seg: 16, ...STEEL });
  k.round(0.15, 0.232, 0, 0.08, 0.02, 0.05, 0.008, 0x2a2a2e, BLACK);
  k.box(-0.205, 0.238, 0, 0.13, 0.008, 0.13, 0x2a2a2e, BLACK);
  glass(k, -0.2, 0.178, 0.081, 0.05, 0.034);
  glass(k, -0.146, 0.178, 0.0805, 0.03, 0.034);
  for (const r of rods) for (const s of [1, -1]) k.cyl(r.cyl, Math.max(rd, 0.038), s * 0.076, 0.018, 0.06, 'x', 0x9a9aa0, { seg: 12, ...STEEL });
  return { geo: k.build(), wheels, wheelColor: 0xb9bcc2, rods, stack: [0.15, 0.245], power: 'steam' };
}

export function tender(m: LocoModel): VehicleModel {
  const k = new Kit3();
  const wheels: Wheel[] = [];
  const body = paint(m.colors.body);
  const accent = paint(m.colors.accent);
  const early = m.year < 1850;
  const wood = m.year < 1868;
  const bright = m.year < 1915 ? 0xe3b84a : shadeHex(m.colors.trim, 0.9);
  const len = early ? 0.36 : m.year < 1900 ? 0.44 : 0.52;
  const h = early ? 0.07 : m.year < 1900 ? 0.082 : 0.108;
  const x0 = 0.28 - len / 2; // close behind the engine
  if (early) for (const x of [x0 - 0.1, x0 + 0.1]) wheels.push({ x, r: 0.034, spoked: true });
  else {
    const big = m.year >= 1920;
    truck(k, x0 - len * 0.29, big ? 3 : 2, 0.052, 0.024, wheels);
    truck(k, x0 + len * 0.29, big ? 3 : 2, 0.052, 0.024, wheels);
  }
  k.box(x0, 0.062, 0, len, 0.02, 0.13, wood ? accent : 0x26262a, PAINT);
  const y = 0.072 + h / 2;
  if (m.streamlined) {
    const sec = (x: number): Station => ({ x, pts: [[0.081, 0.05], [0.083, 0.115], [0.083, 0.13], [0.08, 0.17], [0.07, 0.195], [0.045, 0.21], [0, 0.212]] });
    const p: Strip = { color: body, rough: 0.2, metal: 0.3 };
    loft(k, [sec(x0 - len / 2), sec(x0 + len / 2)], [p, { color: accent, rough: 0.2, metal: 0.75 }, p, p, p, p], { color: 0x222226 });
    k.box(x0 + 0.08, 0.212, 0, 0.26, 0.006, 0.1, 0x151517, { rough: 1 });
  } else {
    k.round(x0, y, 0, len, h, 0.158, 0.012, body, PAINT);
    // The coal space, or a stack of cut logs.
    k.box(x0 + len * 0.12, 0.072 + h, 0, len * 0.68, 0.004, 0.136, 0x18181a, { rough: 1 });
    for (const s of [1, -1]) {
      k.box(x0 + len * 0.12, 0.072 + h + 0.012, s * 0.074, len * 0.72, 0.024, 0.006, body, PAINT);
      k.box(x0, 0.072 + h - 0.008, s * 0.0795, len - 0.03, 0.003, 0.001, bright, BRASS);
      k.box(x0, 0.084, s * 0.0795, len - 0.03, 0.003, 0.001, bright, BRASS);
      for (const e of [-1, 1]) k.box(x0 + e * (len / 2 - 0.0165), y, s * 0.0795, 0.003, h - 0.02, 0.001, bright, BRASS);
      k.box(x0, y, s * 0.0797, 0.07, 0.016, 0.001, bright, BRASS);
    }
    k.box(x0 - len * 0.235, 0.072 + h + 0.012, 0, 0.006, 0.024, 0.15, body, PAINT);
    k.cyl(x0 - len * 0.38, 0.072 + h + 0.006, 0, 0.018, 0.014, 'y', shadeHex(body, 0.8), { seg: 12, ...PAINT });
  }
  const cy = m.streamlined ? 0.212 : 0.072 + h;
  let s = 9;
  const rnd = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
  if (wood) {
    for (let row = 0; row < 3; row++) for (let i = 0; i < 6 - row; i++) k.cyl(x0 + len * 0.12, cy + 0.009 + row * 0.015, -0.053 + row * 0.01 + i * 0.021, 0.0095, len * 0.6 - rnd() * 0.03, 'x', mixHex(0x8a5f3a, 0xb98d5a, rnd()), { seg: 7, rough: 0.9 });
  } else for (let i = 0; i < 70; i++) {
    const u = rnd() * 2 - 1;
    const v = rnd() * 2 - 1;
    const hh = 0.03 * (1 - u * u * 0.75) * (1 - v * v * 0.7);
    k.ball(x0 + len * 0.12 + u * len * 0.31, cy + hh * (0.45 + rnd() * 0.55), v * 0.058, 0.011 + rnd() * 0.007, 0.009 + rnd() * 0.005, 0.011 + rnd() * 0.006, rnd() < 0.3 ? 0x2b2c30 : 0x141416, { seg: 5, rough: 0.55 });
  }
  coupler(k, x0 - len / 2 - 0.012);
  return { geo: k.build(), wheels, wheelColor: early ? accent : 0x3a3a3e, rods: [], stack: null, power: 'steam' };
}

// ---------------------------------------------------------------- diesel and electric

/** Half a body outline: skirt, lower side, stripe, side, window band, shoulder, roof. */
function side(x: number, w: number, y0: number, top: number, lean = 0): Station {
  const h = top - y0;
  return { x, pts: [[w * 0.97, y0], [w, y0 + h * 0.2], [w, y0 + h * 0.3], [w, y0 + h * 0.55], [w * (0.985 - lean * 0.05), y0 + h * 0.78], [w * (0.86 - lean * 0.12), y0 + h * 0.92], [w * (0.5 - lean * 0.08), y0 + h * 0.985], [0, top]] };
}

function trucksFor(k: Kit3, m: LocoModel, wheels: Wheel[], at = 0.17): void {
  const three = m.wheels.includes('Co') || m.wheels.includes('A1A');
  for (const x of [-at, at]) truck(k, x, three ? 3 : 2, three ? 0.05 : 0.072, three ? 0.024 : 0.027, wheels);
}

/** Two-pane windscreen on a sloping nose. */
function screen(k: Kit3, x: number, y: number, tilt: number, w: number, h: number, wrap = true): void {
  for (const s of [1, -1]) k.at(x, y, s * w * 0.27, () => {
    k.turn(-s * 0.22);
    k.turn(tilt, 'z');
    k.round(0, 0, 0, 0.006, h, w * 0.46, 0.002, 0x15202a, { rough: 0.06, metal: 0.2 });
  });
  if (wrap) glass(k, x - 0.035, y - 0.002, w * 0.505, 0.03, h * 0.85);
}

function fan(k: Kit3, x: number, y: number, r: number): void {
  k.cyl(x, y, 0, r, 0.012, 'y', 0x8f959b, { seg: 16, ...STEEL });
  k.cyl(x, y + 0.0065, 0, r * 0.84, 0.002, 'y', 0x2c2f33, { seg: 16, ...BLACK });
  for (let i = 0; i < 3; i++) k.at(x, y + 0.008, 0, () => k.box(0, 0, 0, r * 1.7, 0.002, 0.004, 0x9aa0a6, STEEL), (i * Math.PI) / 3);
}
function horns(k: Kit3, x: number, y: number): void {
  for (const z of [-0.012, 0.012]) k.cyl(x, y + 0.008, z, 0.003, 0.034, 'x', 0xe3c060, { seg: 8, r2: 0.0065, ...BRASS });
}

/** Rounded-nose streamliner diesels: full-width body, raked cab. */
function cabUnit(m: LocoModel, modern: boolean): VehicleModel {
  const k = new Kit3();
  const wheels: Wheel[] = [];
  const body = paint(m.colors.body);
  const accent = paint(m.colors.accent);
  const top = 0.226;
  const metal = m.id === 'silverline';
  trucksFor(k, m, wheels);
  const B: Strip = metal ? { color: 0xd3d7db, rough: 0.24, metal: 0.85 } : { color: body, ...PAINT, rough: 0.22 };
  const S: Strip = { color: accent, ...PAINT, rough: 0.22 };
  const R: Strip = { color: metal ? 0xaeb4ba : modern ? 0x5a5e64 : shadeHex(body, 0.72), rough: 0.4, metal: 0.4 };
  const st: Station[] = [];
  for (const x of [-0.283, -0.1, 0.06, 0.135]) st.push(side(x, 0.083, 0.048, top));
  if (modern) for (const [x, w, t] of [[0.165, 0.083, 0.224], [0.2, 0.082, 0.19], [0.235, 0.08, 0.15], [0.272, 0.076, 0.136], [0.284, 0.07, 0.126]]) st.push(side(x, w, 0.046, t, 0.3));
  // Bonnet: the nose bulges below a set-back windscreen.
  else for (const [x, w, t] of [[0.15, 0.083, 0.222], [0.172, 0.082, 0.196], [0.19, 0.08, 0.172], [0.22, 0.076, 0.162], [0.25, 0.067, 0.15], [0.272, 0.052, 0.134], [0.285, 0.032, 0.115], [0.29, 0.012, 0.1]]) st.push(side(x, w, 0.044, t, 0.6));
  loft(k, st, [{ color: 0x3a3c40, rough: 0.6 }, B, S, B, B, R, R], { color: shadeHex(body, 0.7), ...PAINT });
  if (!modern) {
    // The coloured nose sweeping back to a point along the sides.
    for (const s of [1, -1]) {
      const sh: [number, number][] = [[0.14, 0.09], [0.14, 0.196], [0.105, 0.19], [0.055, 0.165], [0.02, 0.135], [-0.02, 0.105], [-0.1, 0.09]];
      k.prism(sh, s > 0 ? 0.0828 : -0.0845, s > 0 ? 0.0845 : -0.0828, accent, PAINT);
    }
    k.box(0, 0.094, 0, 0.55, 0.005, 0.1695, metal ? 0x2a2a30 : 0xe8dcae, PAINT);
  } else k.box(-0.05, 0.086, 0, 0.46, 0.004, 0.1682, 0xe8e8ec, PAINT);
  if (modern) {
    // One raked pane, set just proud of the slope between two of the nose's sections.
    const slope = Math.atan2(0.035, 0.034);
    for (const z of [-0.026, 0.026]) k.at(0.182, 0.2075, z, () => {
      k.turn(slope, 'z');
      k.box(0, 0, 0, 0.007, 0.034, 0.047, 0x15202a, { rough: 0.06, metal: 0.2 });
    });
    glass(k, 0.125, 0.186, 0.0795, 0.04, 0.03);
  } else screen(k, 0.171, 0.197, 0.62, 0.15, 0.036);
  // Headlamps, number boards, grilles, doors.
  k.cyl(modern ? 0.282 : 0.27, modern ? 0.112 : 0.142, 0, 0.011, 0.02, 'x', 0xfff2cc, { seg: 14, rough: 0.1, glow: 1.1 });
  k.cyl(modern ? 0.281 : 0.268, modern ? 0.112 : 0.142, 0, 0.0145, 0.018, 'x', 0xc9ccd0, { seg: 14, ...STEEL });
  for (const s of [1, -1]) k.at(0.232, 0.135, s * 0.0735, () => k.box(0, 0, 0, 0.026, 0.011, 0.005, 0xf2ecd0, { glow: 0.35 }), s * 0.18);
  for (let i = 0; i < 4; i++) for (const s of [1, -1]) {
    const x = -0.23 + i * 0.075;
    if (metal || !modern) k.cyl(x, 0.155, s * 0.083, 0.011, 0.004, 'z', 0x1d2b36, { seg: 14, rough: 0.1 });
    k.box(x + 0.034, 0.18, s * 0.0825, 0.056, 0.022, 0.003, 0x34383c, { tex: Tex.Corrugated, rough: 0.6, metal: 0.5 });
  }
  for (const s of [1, -1]) for (const x of [0.095, 0.118]) k.bar([x, 0.066, s * 0.0855], [x, 0.17, s * 0.0855], 0.0014, 0xd8d8dc, STEEL);
  for (let i = 0; i < 4; i++) fan(k, -0.23 + i * 0.062, top + 0.002, 0.021);
  k.box(0.05, top + 0.004, 0, 0.05, 0.012, 0.03, 0x55585c, BLACK);
  horns(k, 0.125, top - 0.002);
  k.prism([[0.262, 0.046], [0.3, 0.012], [0.255, 0.008], [0.23, 0.04]], -0.06, 0.06, metal ? 0xc9ccd0 : 0x9aa0a6, STEEL);
  k.box(0.0, 0.034, 0, 0.13, 0.032, 0.11, 0x2c2e32, BLACK);
  coupler(k, -0.294);
  coupler(k, 0.294);
  return { geo: k.build(), wheels, wheelColor: 0x8d8f93, rods: [], stack: [0.05, top + 0.012], power: 'diesel' };
}

/** Hood units: a narrow engine bonnet with walkways and railings, cab towards one end. */
function hoodUnit(m: LocoModel): VehicleModel {
  const k = new Kit3();
  const wheels: Wheel[] = [];
  const body = paint(m.colors.body);
  const accent = paint(m.colors.accent);
  const wide = m.id === 'juggernaut';
  const low = m.year >= 1960;
  trucksFor(k, m, wheels, 0.175);
  const y0 = 0.07;
  k.box(0, y0 - 0.008, 0, 0.565, 0.018, 0.162, 0x222327, BLACK);
  for (const s of [1, -1]) k.box(0, y0 - 0.006, s * 0.0815, 0.565, 0.01, 0.002, accent, PAINT);
  // The long hood.
  const hw = wide ? 0.118 : 0.105;
  const hh = low ? 0.128 : 0.112;
  const hx0 = -0.27;
  const hx1 = low ? 0.1 : 0.075;
  k.round((hx0 + hx1) / 2, y0 + hh / 2, 0, hx1 - hx0, hh, hw, 0.012, body, PAINT);
  for (const s of [1, -1]) {
    k.box((hx0 + hx1) / 2, y0 + 0.024, (s * hw) / 2, hx1 - hx0 - 0.004, 0.022, 0.003, accent, PAINT);
    for (let i = 0; i < 8; i++) k.box(hx0 + 0.03 + i * 0.041, y0 + 0.062, (s * hw) / 2, 0.034, 0.048, 0.003, shadeHex(body, 0.92), { ...PAINT, tex: i % 3 === 1 ? Tex.Corrugated : 0 });
    k.box(hx0 + 0.055, y0 + hh - 0.026, (s * hw) / 2 + 0.002, 0.08, 0.03, 0.006, 0x2a2c30, { tex: Tex.Corrugated, metal: 0.4, rough: 0.6 });
  }
  // Cab and short hood.
  const cx = hx1 + 0.04;
  const cabH = low ? 0.152 : 0.148;
  k.round(cx, y0 + cabH / 2, 0, 0.082, cabH, 0.156, 0.01, wide ? body : accent, PAINT);
  k.round(cx, y0 + cabH - 0.002, 0, 0.09, 0.014, 0.158, 0.006, shadeHex(body, 0.8), PAINT);
  glass(k, cx - 0.015, y0 + cabH * 0.68, 0.0785, 0.022, 0.034);
  glass(k, cx + 0.016, y0 + cabH * 0.68, 0.0785, 0.022, 0.034);
  for (const s of [1, -1]) k.box(cx + 0.0415, y0 + cabH * 0.72, s * 0.038, 0.004, 0.034, 0.05, 0x15202a, { rough: 0.06 });
  const nh = low ? 0.075 : hh;
  const nx1 = 0.262;
  const nw = wide ? 0.15 : hw;
  if (wide) {
    // The broad safety nose.
    k.prism([[cx + 0.03, y0], [cx + 0.03, y0 + cabH * 0.98], [cx + 0.05, y0 + cabH * 0.94], [cx + 0.066, y0 + 0.09], [nx1 - 0.01, y0 + 0.074], [nx1, y0 + 0.055], [nx1, y0]], -nw / 2, nw / 2, body, PAINT);
    for (const s of [1, -1]) k.at(cx + 0.0605, y0 + 0.117, s * 0.036, () => k.turn(0.36, 'z').box(0, 0, 0, 0.005, 0.036, 0.056, 0x15202a, { rough: 0.06 }));
    k.box(nx1 + 0.001, y0 + 0.026, 0, 0.004, 0.03, nw * 0.98, accent, PAINT);
  } else {
    k.round((cx + 0.04 + nx1) / 2, y0 + nh / 2, 0, nx1 - cx - 0.04, nh, nw, 0.01, body, PAINT);
    k.box(nx1 + 0.001, y0 + nh * 0.45, 0, 0.003, 0.022, nw * 0.96, accent, PAINT);
  }
  for (const z of [-0.01, 0.01]) {
    k.cyl(low ? cx + 0.044 : nx1 + 0.002, y0 + (low ? cabH - 0.008 : nh - 0.014), z, 0.007, 0.006, 'x', 0xfff2cc, { seg: 10, glow: 1.1, rough: 0.1 });
  }
  // Railings along the walkways.
  for (const s of [1, -1]) {
    const z = s * 0.078;
    k.bar([-0.278, y0 + 0.05, z], [hx1 - 0.004, y0 + 0.05, z], 0.0016, 0xe8e4d8, STEEL);
    for (let i = 0; i <= 7; i++) k.bar([-0.278 + i * 0.0505, y0, z], [-0.278 + i * 0.0505, y0 + 0.05, z], 0.0013, 0xe8e4d8, STEEL);
    k.bar([0.278, y0 + 0.05, z], [cx + 0.045, y0 + 0.05, z], 0.0016, 0xe8e4d8, STEEL);
    for (const x of [0.278, 0.23]) k.bar([x, y0, z], [x, y0 + 0.05, z], 0.0013, 0xe8e4d8, STEEL);
    for (const x of [-0.272, 0.272]) for (let i = 0; i < 3; i++) k.box(x, 0.016 + i * 0.017, s * 0.072, 0.018, 0.003, 0.018, 0x3a3c40, BLACK);
  }
  const top = y0 + hh;
  for (let i = 0; i < (wide ? 3 : 2); i++) fan(k, hx0 + 0.045 + i * 0.05, top + 0.003, 0.022);
  if (low) k.box(hx0 + 0.055, top - 0.006, 0, 0.12, 0.022, hw + 0.026, shadeHex(body, 0.86), { ...PAINT, tex: Tex.Corrugated });
  k.box(0.0, top + 0.006, 0, 0.055, 0.016, 0.03, 0x3a3c40, BLACK);
  k.cyl(0.05, top + 0.008, 0, 0.018, 0.02, 'y', shadeHex(body, 0.8), { seg: 12, ...PAINT });
  horns(k, cx, y0 + cabH + 0.004);
  // Fuel tank between the trucks.
  k.cyl(0, 0.036, 0, 0.034, 0.14, 'x', 0x2c2e32, { seg: 12, ...BLACK });
  for (const x of [-0.284, 0.284]) k.prism([[x, 0.056], [x + Math.sign(x) * 0.012, 0.012], [x - Math.sign(x) * 0.006, 0.012]].map(([a, b]) => [a, b] as [number, number]), -0.07, 0.07, 0x3a3c40, STEEL);
  coupler(k, -0.294);
  coupler(k, 0.294);
  return { geo: k.build(), wheels, wheelColor: 0x8d8f93, rods: [], stack: [0.0, top + 0.016], power: 'diesel' };
}

function pantograph(k: Kit3, x: number, y: number, up: boolean): void {
  k.box(x, y + 0.004, 0, 0.06, 0.004, 0.07, 0x6a6e74, STEEL);
  for (const [a, b] of [[-0.024, 0.026], [0.024, 0.026], [-0.024, -0.026], [0.024, -0.026]]) k.cyl(x + a, y + 0.002, b, 0.004, 0.014, 'y', 0x8a4a3a, { seg: 8 });
  const h = up ? 0.066 : 0.02;
  for (const s of [1, -1]) {
    k.bar([x - 0.024, y + 0.008, s * 0.022], [x + 0.022, y + 0.008 + h / 2, s * 0.014], 0.0018, 0xb0342a, STEEL);
    k.bar([x + 0.022, y + 0.008 + h / 2, s * 0.014], [x, y + 0.008 + h, s * 0.02], 0.0018, 0xb0342a, STEEL);
  }
  for (const o of [-0.007, 0.007]) k.bar([x + o, y + 0.009 + h, -0.042], [x + o, y + 0.009 + h, 0.042], 0.002, 0x3a3c40, STEEL);
}

function electric(m: LocoModel): VehicleModel {
  const k = new Kit3();
  const wheels: Wheel[] = [];
  const body = paint(m.colors.body);
  const accent = paint(m.colors.accent);
  trucksFor(k, m, wheels, 0.165);
  const B: Strip = { color: body, ...PAINT, rough: 0.2 };
  const S: Strip = { color: accent, ...PAINT, rough: 0.2 };
  const R: Strip = { color: 0x74797f, rough: 0.5, metal: 0.45 };
  const st: Station[] = [];
  let top = 0.218;
  if (m.id === 'zenith') {
    // A long smooth wedge.
    top = 0.2;
    for (const x of [-0.284, -0.1, 0.0, 0.06]) st.push(side(x, 0.082, 0.026, top));
    for (const [x, w, t] of [[0.105, 0.082, 0.19], [0.15, 0.08, 0.166], [0.195, 0.076, 0.135], [0.235, 0.069, 0.108], [0.268, 0.056, 0.086], [0.29, 0.037, 0.068], [0.3, 0.014, 0.055]]) st.push(side(x, w, 0.024, t, 0.8));
  } else if (m.id === 'halcyon') {
    top = 0.21;
    for (const x of [-0.284, -0.1, 0.06, 0.12]) st.push(side(x, 0.083, 0.04, top));
    for (const [x, w, t] of [[0.155, 0.082, 0.2], [0.2, 0.079, 0.158], [0.24, 0.073, 0.128], [0.275, 0.064, 0.11], [0.29, 0.05, 0.092]]) st.push(side(x, w, 0.036, t, 0.5));
  } else {
    // A cab at each end, gently raked.
    const n = m.id === 'dynamo' ? 0.3 : 0.6;
    for (const [x, w, t] of [[-0.288, 0.066, 0.15], [-0.282, 0.076, 0.172], [-0.262, 0.082, 0.206], [-0.24, 0.083, top], [0, 0.083, top], [0.24, 0.083, top], [0.262, 0.082, 0.206], [0.282, 0.076, 0.172], [0.288, 0.066, 0.15]]) st.push(side(x, w, 0.05, t, Math.abs(x) > 0.25 ? n : 0));
  }
  const fast = m.id === 'zenith' || m.id === 'halcyon';
  loft(k, st, fast ? [{ color: 0x4a4e54, rough: 0.5 }, S, B, B, B, B, R] : [{ color: 0x3a3c40, rough: 0.6 }, B, S, B, B, R, R], { color: shadeHex(body, 0.75), ...PAINT });
  if (m.id === 'zenith') {
    k.at(0.158, 0.1585, 0, () => {
      k.turn(-0.6, 'z');
      k.round(0, 0, 0, 0.066, 0.006, 0.1, 0.002, 0x10181f, { rough: 0.05, metal: 0.2 });
    });
    k.box(-0.06, 0.135, 0, 0.36, 0.026, 0.1652, 0x1a2530, { rough: 0.1 });
    for (const s of [1, -1]) k.at(0.262, 0.074, s * 0.043, () => k.box(0, 0, 0, 0.026, 0.007, 0.018, 0xfff6e0, { glow: 1 }), s * 0.35);
  } else if (m.id === 'halcyon') {
    k.at(0.176, 0.183, 0, () => {
      k.turn(-0.76, 'z');
      k.round(0, 0, 0, 0.056, 0.006, 0.116, 0.002, 0x10181f, { rough: 0.05, metal: 0.2 });
    });
    glass(k, 0.13, 0.166, 0.082, 0.03, 0.028);
    for (const s of [1, -1]) k.at(0.284, 0.088, s * 0.04, () => k.box(0, 0, 0, 0.012, 0.012, 0.022, 0xfff6e0, { glow: 1 }), s * 0.3);
    for (let i = 0; i < 5; i++) for (const s of [1, -1]) k.box(-0.23 + i * 0.066, 0.165, s * 0.0825, 0.048, 0.026, 0.003, 0x3a3e44, { tex: Tex.Corrugated, metal: 0.4 });
  } else {
    for (const e of [1, -1]) {
      for (const s of [1, -1]) k.at(e * 0.2755, 0.181, s * 0.034, () => k.turn(e * 0.5, 'z').box(0, 0, 0, 0.006, 0.036, 0.056, 0x15202a, { rough: 0.06 }), -e * s * 0.1);
      for (const s of [1, -1]) k.cyl(e * 0.287, 0.1, s * 0.044, 0.009, 0.008, 'x', 0xfff2cc, { seg: 12, glow: e > 0 ? 1.1 : 0.1, rough: 0.1 });
      glass(k, e * 0.235, 0.172, 0.083, 0.028, 0.032);
      k.box(e * 0.29, 0.058, 0, 0.012, 0.024, 0.15, 0x3a3c40, BLACK);
      for (const s of [1, -1]) k.cyl(e * 0.302, 0.058, s * 0.05, 0.012, 0.012, 'x', 0x55585c, { seg: 10, ...STEEL });
    }
    for (let i = 0; i < 5; i++) for (const s of [1, -1]) k.box(-0.14 + i * 0.07, 0.17, s * 0.0832, 0.05, 0.028, 0.003, i % 2 ? 0x1d2b36 : 0x4a4e54, i % 2 ? { rough: 0.1 } : { tex: Tex.Corrugated, metal: 0.5 });
  }
  pantograph(k, fast ? -0.2 : -0.17, top - 0.002, true);
  if (!fast) pantograph(k, 0.17, top - 0.002, false);
  k.box(fast ? -0.06 : 0, top + 0.004, 0, 0.14, 0.014, 0.07, 0x5f646a, { metal: 0.4, rough: 0.5 });
  k.box(0, 0.034, 0, 0.12, 0.034, 0.12, 0x2c2e32, BLACK);
  coupler(k, -0.294);
  return { geo: k.build(), wheels, wheelColor: 0x9a9da2, rods: [], stack: null, power: 'electric' };
}

export function engineModel(m: LocoModel): VehicleModel {
  if (powerOf(m) === 'steam') return steam(m);
  if (powerOf(m) === 'electric') return electric(m);
  if (m.id === 'silverline' || m.id === 'meridian') return cabUnit(m, false);
  if (m.id === 'liberty') return cabUnit(m, true);
  return hoodUnit(m);
}

// ---------------------------------------------------------------- cars

function flatBase(k: Kit3, wheels: Wheel[], era: number, wood: number): void {
  for (const x of [-0.17, 0.17]) truck(k, x, 2, 0.062, 0.023, wheels);
  k.box(0, 0.06, 0, 0.53, 0.018, 0.15, era ? 0x3a3a3e : wood, { rough: 0.7 });
  if (!era) for (const s of [1, -1]) {
    // Truss rods under wooden cars.
    k.bar([-0.2, 0.052, s * 0.05], [-0.06, 0.03, s * 0.05], 0.002, IRON, STEEL);
    k.bar([-0.06, 0.03, s * 0.05], [0.06, 0.03, s * 0.05], 0.002, IRON, STEEL);
    k.bar([0.06, 0.03, s * 0.05], [0.2, 0.052, s * 0.05], 0.002, IRON, STEEL);
  }
  coupler(k, -0.278);
  coupler(k, 0.278);
}
function ladder(k: Kit3, x: number, z: number, y0: number, y1: number): void {
  for (const o of [-0.01, 0.01]) k.bar([x + o, y0, z], [x + o, y1, z], 0.0013, 0x2a2a2d, STEEL);
  for (let y = y0 + 0.012; y < y1; y += 0.018) k.bar([x - 0.01, y, z], [x + 0.01, y, z], 0.0012, 0x2a2a2d, STEEL);
}

function coach(m: LocoModel, mail: boolean): VehicleModel {
  const k = new Kit3();
  const wheels: Wheel[] = [];
  const Y = m.year;
  const lum = new THREE.Color(m.colors.body).getHSL({ h: 0, s: 0, l: 0 });
  // Coaches wear the engine's colours; plain black engines pull dark red or green ones.
  let c = lum.s < 0.15 && lum.l < 0.3 ? (m.id.length % 2 ? 0x6e2f28 : 0x2f4a38) : paint(m.colors.body);
  const accent = paint(m.colors.accent);
  if (mail && Y < 1930) c = mixHex(c, 0xd9d2bd, 0.62);
  if (Y < 1846) {
    // Stagecoach bodies on a wagon frame.
    for (const x of [-0.16, 0.16]) wheels.push({ x, r: 0.034, spoked: true });
    k.box(0, 0.066, 0, 0.5, 0.014, 0.13, 0x5a3b26);
    for (const x of [-0.155, 0, 0.155]) {
      const st = (w: number, xx: number, y: number): Station => ({ x: xx, pts: [[w * 0.7, 0.078 + y], [w * 0.95, 0.1], [w, 0.13], [w, 0.175], [w * 0.95, 0.182], [0, 0.184]] });
      loft(k, [st(0.07, x - 0.075, 0.016), st(0.074, x - 0.05, 0), st(0.074, x + 0.05, 0), st(0.07, x + 0.075, 0.016)], [c, c, c, c, 0x3a3230].map((q) => ({ color: q, ...PAINT })), { color: c, ...PAINT });
      glass(k, x - 0.042, 0.154, 0.074, 0.03, 0.028);
      glass(k, x + 0.042, 0.154, 0.074, 0.03, 0.028);
      k.box(x, 0.133, 0, 0.026, 0.09, 0.15, shadeHex(c, 0.85), PAINT);
      k.box(x, 0.128, 0, 0.152, 0.004, 0.1505, 0xe3b84a, BRASS);
      roof(k, x, 0.185, 0.158, 0.156, 0.014, 0x3a3230);
    }
    if (mail) k.box(0, 0.208, 0, 0.34, 0.022, 0.09, 0x8a6a42, { tex: Tex.Planks });
    coupler(k, -0.262);
    coupler(k, 0.262);
    return { geo: k.build(), wheels, wheelColor: accent, rods: [], stack: null, power: 'steam' };
  }
  const steel = Y >= 1905;
  const slick = Y >= 1934;
  for (const x of [-0.18, 0.18]) truck(k, x, steel && !slick ? 3 : 2, steel && !slick ? 0.044 : 0.06, 0.023, wheels);
  const n = 7;
  if (slick) {
    // Smooth-sided streamlined stock.
    const metal = m.id === 'silverline' || m.id === 'kestrel' || Y >= 1968;
    const B: Strip = metal ? { color: 0xccd0d4, rough: 0.26, metal: 0.82, tex: Y < 1968 ? 0 : 0 } : { color: c, ...PAINT, rough: 0.22 };
    const stripe: Strip = { color: metal ? (m.id === 'zenith' || m.id === 'kestrel' ? c : accent) : accent, ...PAINT };
    const t = m.id === 'zenith' ? 0.196 : 0.208;
    loft(k, [side(-0.282, 0.082, 0.04, t), side(0.282, 0.082, 0.04, t)], [{ color: 0x4a4e54, rough: 0.5 }, B, stripe, B, B, B, B], { color: shadeHex(c, 0.6), ...PAINT });
    const wy = 0.146;
    if (mail) for (const x of [-0.14, 0.14]) for (const s of [1, -1]) k.box(x, 0.12, s * 0.0826, 0.08, 0.1, 0.003, shadeHex(metal ? 0xb0b5ba : c, 0.9), { tex: Tex.Corrugated, metal: 0.5, rough: 0.4 });
    else if (Y >= 1968) k.box(0, wy, 0, 0.46, 0.032, 0.1655, 0x18222b, { rough: 0.08 });
    else for (let i = 0; i < n; i++) glass(k, -0.198 + i * 0.066, wy, 0.082, 0.05, 0.034, i % 3 === 1);
    for (const x of [-0.255, 0.255]) for (const s of [1, -1]) k.box(x, 0.118, s * 0.0824, 0.026, 0.108, 0.003, shadeHex(metal ? 0xb0b5ba : c, 0.85), PAINT);
  } else {
    const top = 0.176;
    const base = 0.064;
    k.box(0, (top + base) / 2, 0, 0.53, top - base, 0.15, c, { ...PAINT, tex: steel ? 0 : 0 });
    k.box(0, base - 0.002, 0, 0.54, 0.012, 0.152, steel ? 0x2c2c30 : shadeHex(c, 0.6), PAINT);
    for (const s of [1, -1]) {
      // Panels and lining, and the letter board under the eaves.
      k.box(0, top - 0.009, s * 0.0755, 0.52, 0.012, 0.002, mail ? 0x8a3b2a : shadeHex(c, 0.72), PAINT);
      k.box(0, top - 0.009, s * 0.0768, 0.2, 0.0055, 0.001, 0xe3b84a, BRASS);
      k.box(0, 0.108, s * 0.0755, 0.52, 0.003, 0.0015, steel ? 0xc9b26a : 0xe3b84a, BRASS);
      k.box(0, 0.075, s * 0.0755, 0.52, 0.003, 0.0015, steel ? 0xc9b26a : 0xe3b84a, BRASS);
    }
    if (mail) {
      for (const x of [-0.13, 0.13]) for (const s of [1, -1]) {
        k.box(x, 0.115, s * 0.0755, 0.085, 0.092, 0.003, x < 0 ? 0x26221e : shadeHex(c, 0.86), x < 0 ? { rough: 1 } : { tex: Tex.Planks });
        k.box(x, 0.163, s * 0.077, 0.14, 0.003, 0.003, IRON, STEEL);
      }
      for (const x of [-0.02, 0.022]) glass(k, x, 0.138, 0.075, 0.026, 0.028);
    } else for (let i = 0; i < n; i++) {
      const x = -0.189 + i * 0.063;
      for (const s of [1, -1]) k.box(x, 0.138, s * 0.0752, 0.046, 0.043, 0.002, shadeHex(c, steel ? 0.8 : 1.12), PAINT);
      glass(k, x, 0.138, 0.0757, 0.036, 0.034, i % 3 === 1);
    }
    const rc = steel ? 0x3a3c42 : shadeHex(c, 0.5);
    roof(k, 0, top, 0.55, 0.166, steel ? 0.026 : 0.016, rc);
    // The raised clerestory, with little windows.
    if (Y >= 1860 && !steel) {
      k.box(0, top + 0.022, 0, 0.47, 0.02, 0.066, shadeHex(c, 1.1), PAINT);
      for (let i = 0; i < 10; i++) glass(k, -0.207 + i * 0.046, top + 0.022, 0.0325, 0.024, 0.01, true);
      roof(k, 0, top + 0.031, 0.49, 0.082, 0.01, rc);
    } else for (let i = 0; i < 5; i++) k.cyl(-0.2 + i * 0.1, top + (steel ? 0.03 : 0.02), 0, 0.007, 0.012, 'y', 0x4a4c52, { seg: 8, ...BLACK });
    // End platforms with railings.
    if (!steel) for (const e of [1, -1]) for (const s of [1, -1]) k.bar([e * 0.272, 0.064, s * 0.05], [e * 0.272, 0.1, s * 0.05], 0.002, 0xe3b84a, BRASS);
  }
  if (slick) k.box(0, 0.036, 0, 0.2, 0.022, 0.1, 0x3a3c40, BLACK);
  coupler(k, -0.284);
  coupler(k, 0.284);
  return { geo: k.build(), wheels, wheelColor: 0x55555a, rods: [], stack: null, power: 'steam' };
}

function boxcar(era: number, color: number, kind: 'box' | 'reefer' | 'stock'): VehicleModel {
  const k = new Kit3();
  const wheels: Wheel[] = [];
  flatBase(k, wheels, era, 0x5a3b26);
  const [y0, y1] = [0.068, 0.186];
  const h = y1 - y0;
  const mid = (y0 + y1) / 2;
  if (kind === 'stock') {
    k.box(0, mid, 0, 0.5, h - 0.02, 0.12, 0x1f1712, { rough: 1 });
    for (const s of [1, -1]) {
      for (let i = 0; i < 6; i++) k.box(0, y0 + 0.012 + i * 0.0195, s * 0.073, 0.515, 0.011, 0.005, color, { rough: 0.9 });
      for (let i = 0; i < 8; i++) k.box(-0.252 + i * 0.072, mid, s * 0.0765, 0.009, h, 0.005, shadeHex(color, 0.85), { rough: 0.9 });
      k.bar([-0.24, y0 + 0.01, s * 0.079], [-0.05, y1 - 0.01, s * 0.079], 0.0035, shadeHex(color, 0.8));
      k.bar([0.24, y0 + 0.01, s * 0.079], [0.05, y1 - 0.01, s * 0.079], 0.0035, shadeHex(color, 0.8));
      // Backs of cattle showing through the slats.
      for (let i = 0; i < 6; i++) k.ball(-0.2 + i * 0.08, y0 + 0.052, s * 0.058, 0.03, 0.017, 0.012, [0x8a5a3a, 0xe8e2d8, 0x3a2a20][i % 3], { seg: 8 });
    }
    for (const e of [1, -1]) for (let i = 0; i < 6; i++) k.box(e * 0.256, y0 + 0.012 + i * 0.0195, 0, 0.005, 0.011, 0.15, color, { rough: 0.9 });
  } else {
    k.box(0, mid, 0, 0.516, h, 0.15, color, { tex: era ? Tex.Corrugated : Tex.Planks, rough: 0.75 });
    for (const s of [1, -1]) {
      const dc = kind === 'reefer' ? shadeHex(color, 0.9) : shadeHex(color, 0.82);
      const dw = kind === 'reefer' ? 0.075 : 0.115;
      k.box(0, mid - 0.004, s * 0.0765, dw, h - 0.012, 0.005, dc, { tex: Tex.Planks, rough: 0.75 });
      k.box(kind === 'reefer' ? 0 : 0.05, y1 - 0.004, s * 0.0785, 0.22, 0.004, 0.004, IRON, STEEL);
      k.box(0, mid, s * 0.0795, 0.006, h - 0.02, 0.003, IRON, STEEL);
      // Lettering, as plain bars of paint.
      for (const [x, y, w] of [[-0.16, 0.15, 0.09], [-0.16, 0.136, 0.055], [0.165, 0.146, 0.07]]) k.box(x, y, s * 0.0762, w, 0.007, 0.002, kind === 'reefer' ? 0x2a3a5a : 0xe8e0cc);
      ladder(k, 0.243, s * 0.079, y0, y1);
      ladder(k, -0.243, s * 0.079, y0, y1);
    }
    for (const x of [-0.254, 0.254]) for (const z of [-0.07, 0.07]) k.box(x, mid, z, 0.01, h, 0.012, shadeHex(color, 0.8));
  }
  const rc = era ? 0x8d9298 : shadeHex(color, 0.55);
  roof(k, 0, y1, 0.53, 0.162, 0.02, rc, { rough: 0.6, metal: era ? 0.4 : 0 });
  k.box(0, y1 + 0.023, 0, 0.53, 0.004, 0.024, 0x7a5a3c, { tex: Tex.Boards });
  if (kind === 'reefer') for (const x of [-0.225, 0.225]) for (const s of [1, -1]) k.box(x, y1 + 0.017, s * 0.045, 0.04, 0.01, 0.034, shadeHex(color, 0.75));
  if (!era) k.cyl(-0.262, y1 + 0.022, 0.03, 0.012, 0.004, 'y', IRON, { seg: 12, ...STEEL });
  return { geo: k.build(), wheels, wheelColor: 0x55555a, rods: [], stack: null, power: 'steam' };
}

function heap(k: Kit3, y: number, color: number, color2: number, r: number, n: number, seed: number, hx = 0.215, hz = 0.052, rise = 0.034): void {
  let s = seed;
  const rnd = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1;
    const v = rnd() * 2 - 1;
    const h = rise * (0.72 + 0.28 * Math.cos(u * 9)) * (1 - v * v * 0.75) * (1 - u ** 6);
    k.ball(u * hx, y + h - r * 0.4, v * hz, r * (0.8 + rnd() * 0.7), r * (0.7 + rnd() * 0.5), r * (0.8 + rnd() * 0.6), mixHex(color, color2, rnd()), { seg: 5, rough: 0.7 });
  }
}

function hopper(era: number, color: number, loaded: boolean, grain: boolean): VehicleModel {
  const k = new Kit3();
  const wheels: Wheel[] = [];
  for (const x of [-0.185, 0.185]) truck(k, x, 2, 0.058, 0.023, wheels);
  k.box(0, 0.056, 0, 0.53, 0.014, 0.05, 0x2c2c30, BLACK);
  const [y0, y1] = [0.078, grain && era ? 0.182 : 0.164];
  const tex = era ? 0 : Tex.Boards;
  for (const s of [1, -1]) {
    k.box(0, (y0 + y1) / 2, s * 0.072, 0.52, y1 - y0, 0.007, color, { tex, rough: 0.7 });
    for (let i = 0; i < 9; i++) k.box(-0.252 + i * 0.063, (y0 + y1) / 2, s * 0.078, 0.008, y1 - y0, 0.007, shadeHex(color, 0.82));
    k.box(0, y1, s * 0.075, 0.526, 0.008, 0.014, shadeHex(color, 0.9));
    for (const [x, y, w] of [[-0.03, 0.142, 0.1], [0.0, 0.126, 0.05]]) k.box(x, y, s * 0.0816, w, 0.007, 0.001, 0xe8e0cc);
  }
  for (const e of [1, -1]) {
    // Sloping ends over the trucks.
    k.quad([e * 0.258, y1, e * 0.07], [e * 0.258, y1, -e * 0.07], [e * 0.13, 0.05, -e * 0.07], [e * 0.13, 0.05, e * 0.07], shadeHex(color, 0.75), { rough: 0.8 });
    k.box(e * 0.256, y1 - 0.02, 0, 0.006, 0.044, 0.146, color, { tex });
    k.bar([e * 0.25, 0.062, 0.06], [e * 0.25, y1, 0.06], 0.004, shadeHex(color, 0.8));
    k.bar([e * 0.25, 0.062, -0.06], [e * 0.25, y1, -0.06], 0.004, shadeHex(color, 0.8));
  }
  for (const x of [-0.06, 0.06]) k.prism([[x - 0.05, 0.08], [x + 0.05, 0.08], [x + 0.022, 0.026], [x - 0.022, 0.026]], -0.056, 0.056, shadeHex(color, 0.7));
  if (grain && era) {
    roof(k, 0, y1, 0.52, 0.146, 0.018, shadeHex(color, 1.12));
    for (let i = 0; i < 4; i++) k.cyl(-0.18 + i * 0.12, y1 + 0.02, 0, 0.018, 0.008, 'y', shadeHex(color, 0.8), { seg: 12 });
  } else {
    k.box(0, loaded ? y1 - 0.022 : y0 + 0.004, 0, 0.5, 0.004, 0.138, loaded ? (grain ? 0xcfa040 : 0x161618) : 0x2a2420, { rough: 1 });
    if (loaded) {
      if (grain) k.ball(0, y1 - 0.022, 0, 0.245, 0.044, 0.067, 0xdcae4c, { seg: 18, rough: 1 });
      else heap(k, y1 - 0.02, 0x121214, 0x33343a, 0.0125, 130, 11);
    }
  }
  coupler(k, -0.278);
  coupler(k, 0.278);
  return { geo: k.build(), wheels, wheelColor: 0x55555a, rods: [], stack: null, power: 'steam' };
}

function flatcar(era: number, loaded: boolean, logs: boolean): VehicleModel {
  const k = new Kit3();
  const wheels: Wheel[] = [];
  flatBase(k, wheels, era, 0x6a4a30);
  k.box(0, 0.072, 0, 0.53, 0.007, 0.156, 0x8a6a48, { tex: Tex.Planks, rough: 0.95 });
  for (let i = 0; i < 5; i++) for (const s of [1, -1]) k.box(-0.21 + i * 0.105, logs ? 0.116 : 0.08, s * 0.078, 0.009, logs ? 0.09 : 0.022, 0.007, era ? 0x3a3a3e : 0x5a3b26);
  if (loaded && logs) {
    const rows = [[-0.054, -0.018, 0.018, 0.054], [-0.036, 0, 0.036], [-0.018, 0.018]];
    rows.forEach((row, j) => row.forEach((z, i) => {
      const len = 0.49 - ((i * 7 + j * 3) % 4) * 0.012;
      k.cyl(0.004 * (i - 1), 0.094 + j * 0.031, z, 0.0178, len, 'x', [0x5f4330, 0x6e4e36, 0x543a2a][(i + j) % 3], { seg: 10, rough: 1 });
      for (const e of [1, -1]) k.cyl(0.004 * (i - 1) + e * (len / 2 + 0.0004), 0.094 + j * 0.031, z, 0.0155, 0.002, 'x', 0xd0a56e, { seg: 10, rough: 0.9 });
    }));
    for (const x of [-0.13, 0.13]) k.tube([[x, 0.076, 0.076], [x, 0.13, 0.06], [x, 0.178, 0], [x, 0.13, -0.06], [x, 0.076, -0.076]], 0.0022, 0x8d9298, STEEL);
  } else if (loaded) {
    // Rolled beams and coils.
    for (let j = 0; j < 2; j++) for (let i = 0; i < 3; i++) {
      const [y, z] = [0.09 + j * 0.03, -0.045 + i * 0.045];
      k.box(0.09, y, z, 0.32, 0.004, 0.03, 0x8a94a0, STEEL);
      k.box(0.09, y + 0.022, z, 0.32, 0.004, 0.03, 0x8a94a0, STEEL);
      k.box(0.09, y + 0.011, z, 0.32, 0.02, 0.005, 0x6f7984, STEEL);
    }
    for (const x of [-0.205, -0.125]) {
      k.cyl(x, 0.112, 0, 0.036, 0.09, 'z', 0x9aa5b0, { seg: 20, ...STEEL });
      k.cyl(x, 0.112, 0, 0.013, 0.092, 'z', 0x1f2226, { seg: 12 });
    }
  }
  return { geo: k.build(), wheels, wheelColor: 0x55555a, rods: [], stack: null, power: 'steam' };
}

function tank(era: number, fuel: boolean): VehicleModel {
  const k = new Kit3();
  const wheels: Wheel[] = [];
  flatBase(k, wheels, era, 0x5a3b26);
  const c = fuel ? (era ? 0xc9ced3 : 0x9a2f26) : era ? 0x1f1f23 : 0x2c2c30;
  const s: Surf = { rough: 0.28, metal: fuel && era ? 0.75 : 0.2 };
  const y = 0.126;
  const r = 0.056;
  k.cyl(0, y, 0, r, 0.45, 'x', c, { seg: 24, ...s });
  for (const e of [1, -1]) k.ball(e * 0.225, y, 0, 0.024, r, r, c, { seg: 20, ...s });
  for (let i = 0; i < 5; i++) k.cyl(-0.19 + i * 0.095, y, 0, r + 0.0015, 0.006, 'x', shadeHex(c, fuel ? 0.8 : 1.35), { seg: 24, open: true, ...STEEL });
  k.cyl(0, y + r + 0.008, 0, 0.026, 0.03, 'y', c, { seg: 16, ...s });
  k.dome(0, y + r + 0.022, 0, 0.026, 0.01, 0.026, shadeHex(c, 0.85), { seg: 16, ...s });
  for (const z of [1, -1]) {
    k.bar([-0.24, 0.1, z * 0.07], [0.24, 0.1, z * 0.07], 0.002, 0xb9b9bd, STEEL);
    ladder(k, 0.03, z * 0.06, 0.07, 0.17);
    k.box(-0.12, y + 0.008, z * (r + 0.0002), 0.1, 0.013, 0.003, fuel ? (era ? 0xb0342a : 0xe8e0cc) : 0xe8e0cc);
    for (const x of [-0.16, 0.16]) k.box(x, 0.078, z * 0.036, 0.03, 0.022, 0.03, 0x3a3230);
  }
  return { geo: k.build(), wheels, wheelColor: 0x55555a, rods: [], stack: null, power: 'steam' };
}

/** The model of any vehicle: the key says how many can share it. */
export function vehicleKey(kind: 'loco' | 'tender' | CarType, locoId: string, loaded: boolean): string {
  if (kind === 'loco' || kind === 'tender' || kind === 'passengers' || kind === 'mail') return `${kind}:${locoId}`;
  const open = kind === 'coal' || kind === 'grain' || kind === 'steel' || kind === 'wood' || kind === 'livestock';
  return `${kind}:${locoById(locoId).year >= 1905 ? 1 : 0}:${open && loaded ? 1 : 0}`;
}

const models = new Map<string, VehicleModel>();
export function vehicleModel(kind: 'loco' | 'tender' | CarType, locoId: string, loaded: boolean): VehicleModel {
  const key = vehicleKey(kind, locoId, loaded);
  let v = models.get(key);
  if (!v) {
    v = make(kind, locoById(locoId) ?? LOCOS[0], loaded);
    models.set(key, v);
  }
  return v;
}

function make(kind: 'loco' | 'tender' | CarType, m: LocoModel, loaded: boolean): VehicleModel {
  const era = m.year >= 1905 ? 1 : 0;
  switch (kind) {
    case 'loco': return engineModel(m);
    case 'tender': return tender(m);
    case 'passengers': return coach(m, false);
    case 'mail': return coach(m, true);
    case 'goods': return boxcar(era, era ? 0x8c4a34 : 0xb98a3a, 'box');
    case 'paper': return boxcar(era, era ? 0x3f6a5a : 0x6f8a6a, 'box');
    case 'food': return boxcar(era, era ? 0xe6c65a : 0xe6dfcc, 'reefer');
    case 'livestock': return boxcar(era, 0x9a5a3a, 'stock');
    case 'coal': return hopper(era, era ? 0x3f4248 : 0x7a4632, loaded, false);
    case 'grain': return hopper(era, era ? 0xb9b2a2 : 0x9a7a4a, loaded, true);
    case 'steel': return flatcar(era, loaded, false);
    case 'wood': return flatcar(era, loaded, true);
    case 'oil': return tank(era, false);
    case 'fuel': return tank(era, true);
  }
}

/** Wheels of radius 1 about the z axis: tall spoked drivers, and plain rolling ones. */
export function wheelShapes(): { spoked: THREE.BufferGeometry; plain: THREE.BufferGeometry } {
  const a = new Kit3();
  const T: Surf = { rough: 0.3, metal: 0.85 };
  const ring = new THREE.Shape();
  ring.absarc(0, 0, 1, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, 0.86, 0, Math.PI * 2, true);
  ring.holes.push(hole);
  a.extrude(ring, -0.009, 0.007, 0xd8d8dc, { curve: 28, ...T });
  const rim = new THREE.Shape();
  rim.absarc(0, 0, 0.88, 0, Math.PI * 2, false);
  const h2 = new THREE.Path();
  h2.absarc(0, 0, 0.76, 0, Math.PI * 2, true);
  rim.holes.push(h2);
  a.extrude(rim, -0.006, 0.0055, 0xffffff, { curve: 24, rough: 0.4 });
  for (let i = 0; i < 12; i++) {
    a.push();
    a.turn((i / 12) * Math.PI * 2, 'z');
    a.box(0.48, 0, 0, 0.66, 0.065, 0.007, 0xffffff, { rough: 0.4 });
    a.pop();
  }
  a.cyl(0, 0, 0, 0.2, 0.018, 'z', 0xffffff, { seg: 14, rough: 0.4 });
  // The counterweight, opposite the crank pin.
  const cw = new THREE.Shape();
  cw.absarc(0, 0, 0.8, Math.PI - 0.62, Math.PI + 0.62, false);
  a.extrude(cw, -0.005, 0.0065, 0xffffff, { curve: 10, rough: 0.4 });
  const b = new Kit3();
  b.cyl(0, 0, 0, 1, 0.014, 'z', 0xc9c9cd, { seg: 18, ...T });
  b.cyl(0, 0, 0.0005, 0.8, 0.0148, 'z', 0x8a8580, { seg: 18, rough: 0.7 });
  b.cyl(0, 0, 0.001, 0.32, 0.019, 'z', 0x9a958f, { seg: 12, rough: 0.6 });
  return { spoked: a.build(), plain: b.build() };
}
