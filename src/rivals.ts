// Rival railroads (DESIGN.md §12): run by tycoons of the period, they start far away, spread
// toward you, race you for towns, and trade shares. Pure rules: no Pixi, no DOM.

import { Company, SHARES } from './finance';
import { availableLocos, trainPrice, type CarType, type LocoModel } from './rolling';
import { annexSpot, buildStation, checkStation, placeHome, stationPrice } from './stations';
import { T, TERRAIN } from './terrain';
import { buildPlan, kindFor, planPath, segmentCost, isSteep, type BuildOptions, type Plan } from './track';
import type { RouteStop, TrainSystem } from './trains';
import { INDUSTRY } from './cargo';
import { DX, DY, Kind, isDiagonal, ownerOf, turnSize, type City, type Industry, type Station, type Tile, type World } from './world';

export type Style = 'expander' | 'builder' | 'speculator' | 'cautious';

export interface Tycoon {
  id: string;
  /** A real rail tycoon of the period. Portrait, words and playing style are our own. */
  name: string;
  years: string;
  /** Our own name for the railroad. */
  railroad: string;
  /** Where the tycoon starts, far from the player. */
  homes: string[];
  bio: string;
  style: Style;
  color: string;
  /** For the drawn portrait (portraits.ts). */
  look: { hair: string; beard: 'mutton' | 'full' | 'chin' | 'none'; hat: 'top' | 'none'; coat: string };
}

export const TYCOONS: Tycoon[] = [
  {
    id: 'vanderbilt',
    name: 'Cornelius Vanderbilt',
    years: '1794–1877',
    railroad: 'Hudson & Great Western',
    homes: ['Albany', 'New York', 'Boston'],
    bio: 'Made his first fortune in steamboats and came to railroads late. Patient and hard: he would rather buy a rival than race it.',
    style: 'expander',
    color: '#b8433a',
    look: { hair: '#e8e4dc', beard: 'mutton', hat: 'top', coat: '#26262c' },
  },
  {
    id: 'thomson',
    name: 'J. Edgar Thomson',
    years: '1808–1874',
    railroad: 'Allegheny Trunk Line',
    homes: ['Pittsburgh', 'Buffalo', 'Cleveland'],
    bio: 'A civil engineer who laid out lines over the mountains and then ran them. Builds steadily and keeps his money in track.',
    style: 'builder',
    color: '#3a6fb8',
    look: { hair: '#8a8478', beard: 'none', hat: 'none', coat: '#2c3442' },
  },
  {
    id: 'gould',
    name: 'Jay Gould',
    years: '1836–1892',
    railroad: 'Lakes & Tidewater',
    homes: ['Buffalo', 'Cleveland', 'Albany'],
    bio: 'A speculator who fought for railroads on the stock exchange. Watch your share register: he buys shares before he buys rails.',
    style: 'speculator',
    color: '#7a4ab0',
    look: { hair: '#2a2420', beard: 'full', hat: 'none', coat: '#1e1e24' },
  },
  {
    id: 'forbes',
    name: 'John Murray Forbes',
    years: '1813–1898',
    railroad: 'Commonwealth Railway',
    homes: ['Boston', 'Providence', 'Norfolk'],
    bio: 'A Boston merchant who put trade money into railroads. Careful with cash, slow to borrow, steady to grow.',
    style: 'cautious',
    color: '#3a8a5a',
    look: { hair: '#5a4a3a', beard: 'chin', hat: 'top', coat: '#2a2f2a' },
  },
];

/** Railroad ids: 0 is the player, 1 to 3 the rivals. */
export interface Rival {
  id: number;
  tycoon: Tycoon;
  name: string;
  home: string;
  cash: number;
  company: Company;
  /** Next day it decides what to do. */
  nextThink: number;
  /** Towns it gave up on (no route found). */
  failed: Set<string>;
  /** Bought out: it no longer runs. */
  gone: boolean;
  /** Lines it has built, as pairs of station ids. */
  lines: [number, number][];
}

export const RIVAL_START_CASH = 1_000_000;
/** How often a rival decides what to do, in days. [Ours] */
export const THINK_DAYS = 45;
/** Cash a rival keeps in hand. [Ours] */
export const RESERVE = 150_000;
/** Longest link a rival builds in one go, and shortest, in squares. [Ours] */
export const MAX_LINK = 60;
export const MIN_LINK = 10;
/** Rivals leave the player's shares alone for this many years from the start. [Ours] */
export const GRACE_YEARS = 5;
/** A rival may start a takeover once it holds this many shares. [Ours] */
export const TAKEOVER_SHARES = 5;

const SIZE_WEIGHT = [0, 1, 2.5, 5];
const OPTS: BuildOptions = { bridge: 'stone', mountains: 'tunnel' };

/** A small, repeatable random number for a rival on a day. */
function chance(seed: number): number {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Picks the rivals for a game: each starts in a home far from the player's. */
export function chooseRivals(world: World, count: number, playerHome: Tile): Rival[] {
  const out: Rival[] = [];
  const used = new Set<string>();
  const far = (name: string): number => {
    const c = world.cityByName(name);
    return c ? Math.hypot(c.x - playerHome.x, c.y - playerHome.y) : -1;
  };
  for (const t of TYCOONS) {
    if (out.length >= count) break;
    const home = t.homes.filter((h) => !used.has(h) && world.cityByName(h)).sort((a, b) => far(b) - far(a))[0];
    if (!home) continue;
    used.add(home);
    const id = out.length + 1;
    out.push({ id, tycoon: t, name: t.railroad, home, cash: RIVAL_START_CASH, company: new Company(id), nextThink: 5 + id * 17, failed: new Set(), gone: false, lines: [] });
  }
  return out;
}

// ---------- route finding ----------

export interface Route {
  plans: Plan[];
  cost: number;
}

/**
 * The cheapest buildable line from a station to a goal square for railroad `owner`: never on
 * anyone else's track, through industries or across open water, turning at most 45° a square.
 */
export function findRoute(world: World, from: Station, goal: Tile, owner: number, maxNodes = 120_000): Route | null {
  const pad = 14;
  const x0 = Math.max(0, Math.min(from.x, goal.x) - pad);
  const y0 = Math.max(0, Math.min(from.y, goal.y) - pad);
  const x1 = Math.min(world.w - 1, Math.max(from.x, goal.x) + pad);
  const y1 = Math.min(world.h - 1, Math.max(from.y, goal.y) + pad);
  const bw = x1 - x0 + 1;
  const local = (x: number, y: number): number => (y - y0) * bw + (x - x0);
  const N = bw * (y1 - y0 + 1) * 9;
  const dist = new Float64Array(N).fill(Infinity);
  const prev = new Int32Array(N).fill(-1);
  const cheapest = TERRAIN[T.Clear].cost;
  const h = (x: number, y: number): number => {
    const dx = Math.abs(x - goal.x);
    const dy = Math.abs(y - goal.y);
    return cheapest * (Math.max(dx, dy) + 0.41 * Math.min(dx, dy));
  };
  // The first square must leave the station within 45° of its line.
  const si = world.idx(from.x, from.y);
  const axis: number[] = [];
  for (let d = 0; d < 8; d++) if (world.track[si] & (1 << d)) axis.push(d);
  const startOk = (d: number): boolean => !axis.length || axis.some((a) => turnSize(a, d) <= 1);

  const open: [number, number][] = [];
  const push = (f: number, s: number): void => {
    open.push([f, s]);
    let i = open.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (open[p][0] <= open[i][0]) break;
      [open[p], open[i]] = [open[i], open[p]];
      i = p;
    }
  };
  const pop = (): [number, number] => {
    const top = open[0];
    const last = open.pop()!;
    if (open.length) {
      open[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < open.length && open[l][0] < open[m][0]) m = l;
        if (r < open.length && open[r][0] < open[m][0]) m = r;
        if (m === i) break;
        [open[m], open[i]] = [open[i], open[m]];
        i = m;
      }
    }
    return top;
  };

  const start = local(from.x, from.y) * 9 + 8;
  dist[start] = 0;
  push(h(from.x, from.y), start);
  let found = -1;
  let nodes = 0;
  while (open.length && nodes++ < maxNodes) {
    const [f, s] = pop();
    const li = (s / 9) | 0;
    const inDir = s % 9;
    const x = x0 + (li % bw);
    const y = y0 + ((li / bw) | 0);
    if (f - h(x, y) > dist[s] + 1e-6) continue;
    if (x === goal.x && y === goal.y) {
      found = s;
      break;
    }
    for (let d = 0; d < 8; d++) {
      if (inDir === 8 ? !startOk(d) : turnSize(inDir, d) > 1) continue;
      const nx = x + DX[d];
      const ny = y + DY[d];
      if (nx < x0 || ny < y0 || nx > x1 || ny > y1) continue;
      const ni = world.idx(nx, ny);
      const atGoal = nx === goal.x && ny === goal.y;
      if (world.foreign(ni, owner)) continue;
      if (world.stationId[ni] && !atGoal) continue;
      // Each line gets its own track from station to station, so trains on one line never queue
      // behind another line's trains (blocks run from station to station).
      // (Near the start it may follow the station's own approach tracks.)
      const nearStart = Math.max(Math.abs(nx - from.x), Math.abs(ny - from.y)) <= 7;
      if (world.track[ni] && !world.stationId[ni] && !nearStart) continue;
      if (world.industryId[ni]) continue;
      const ter = TERRAIN[world.t(nx, ny)];
      if (ter.openWater) continue;
      if (atGoal && ter.water) continue;
      if (isDiagonal(d) && !ter.water && !TERRAIN[world.t(x, y)].water && TERRAIN[world.t(nx, y)].water && TERRAIN[world.t(x, ny)].water) continue;
      const ka = kindFor(world, x, y, OPTS);
      const kb = kindFor(world, nx, ny, OPTS);
      let c: number;
      if (world.hasSegment(x, y, d)) c = 100;
      else {
        c = segmentCost(world, x, y, ka, nx, ny, kb, d, owner);
        if (isSteep(world, x, y, ka, nx, ny, kb)) c += 8_000;
      }
      const ns = local(nx, ny) * 9 + d;
      const nd = dist[s] + c;
      if (nd < dist[ns]) {
        dist[ns] = nd;
        prev[ns] = s;
        push(nd + h(nx, ny), ns);
      }
    }
  }
  if (found < 0) return null;

  // Walk back to the list of squares and turn it into straight legs.
  const tiles: Tile[] = [];
  const dirs: number[] = [];
  for (let s = found; s >= 0; s = prev[s]) {
    const li = (s / 9) | 0;
    tiles.push({ x: x0 + (li % bw), y: y0 + ((li / bw) | 0) });
    if (s % 9 !== 8) dirs.push(s % 9);
  }
  tiles.reverse();
  dirs.reverse();
  const plans: Plan[] = [];
  let cost = 0;
  let k = 0;
  let prevDir: number | null = null;
  while (k < dirs.length) {
    let e = k;
    while (e + 1 < dirs.length && dirs[e + 1] === dirs[k]) e++;
    const plan = planPath(world, tiles[k], tiles[e + 1], { ...OPTS, owner }, prevDir);
    if (plan.blocked || plan.moves.length) return null;
    plans.push(plan);
    cost += plan.total;
    prevDir = dirs[e];
    k = e + 1;
  }
  return { plans, cost };
}

// ---------- decisions ----------

export interface RivalContext {
  world: World;
  trains: TrainSystem;
  day: number;
  year: number;
  /** Years since the start year, for the books. */
  yearIndex: number;
  playerHome: Tile;
  /** Every railroad's company, by id (0 the player). */
  companies: Company[];
  /** Whether a station takes a cargo; left out, rivals run no freight. */
  accepts?(st: Station, cargo: CarType): boolean;
  /** What an industry costs, and its yearly traffic; left out, rivals buy none. */
  industryPrice?(ind: Industry): number;
  industryTrade?(ind: Industry): number;
  /** Share price of a railroad, by id. */
  price(id: number): number;
}

export type RivalEvent =
  | { type: 'toast'; text: string }
  | { type: 'redraw'; tiles: Tile[] }
  | { type: 'station'; station: Station }
  | { type: 'trade'; rival: Rival; target: number; buy: boolean; price: number }
  /** Wants an industry: it goes to auction. */
  | { type: 'industry'; rival: Rival; industry: Industry }
  | { type: 'takeover'; rival: Rival; target: number; cost: number };

const ownStations = (world: World, id: number): Station[] => world.stations.filter((s) => ownerOf(s) === id);

/** A good engine for these cars that the rival can afford. */
function pickLoco(year: number, budget: number, cars: CarType[]): LocoModel | null {
  const freight = !cars.includes('passengers');
  const list = availableLocos(year)
    .filter((l) => l.work !== (freight ? 'passengers' : 'freight') && l.price <= budget)
    .sort((a, b) => b.topSpeed - a.topSpeed || a.price - b.price);
  return list[0] ?? null;
}

/** Looks for a free annex site beside an outlying industry. */
function annexSite(world: World, ind: Industry, owner: number): Tile | null {
  const at = annexSpot(world, ind.x, ind.y, owner);
  const c = checkStation(world, at.x, at.y, owner);
  return c.ok && c.site.kind === 'annex' && kindFor(world, at.x, at.y, OPTS) === Kind.Plain && !world.industryId[world.idx(at.x, at.y)] ? at : null;
}

/** The stops of a line's train: from an annex it waits for a full load. */
function lineRoute(a: Station, b: Station): RouteStop[] {
  return [a, b].sort((p, q) => Number(q.kind === 'annex') - Number(p.kind === 'annex')).map((s) => ({ stationId: s.id, passThrough: false, fullLoad: s.kind === 'annex', cars: null }));
}

/** The cars for a line: its industry's cargo, or passengers and mail. */
function lineCars(world: World, a: Station, b: Station): CarType[] {
  const annex = [a, b].find((s) => s.industryId);
  const cargo = annex && INDUSTRY[world.industries[annex.industryId! - 1].kind].produces;
  return cargo ? [cargo, cargo, cargo] : ['passengers', 'passengers', 'mail'];
}

/** Looks for a free depot site in or beside a town. */
export function depotSite(world: World, c: City, owner: number): Tile | null {
  let best: Tile | null = null;
  let bestD = Infinity;
  for (let r = 0; r <= 5; r++) {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = c.x + dx;
        const y = c.y + dy;
        // Not where the line would arrive in a tunnel or on a bridge: no station fits there.
        if (!world.inBounds(x, y) || kindFor(world, x, y, OPTS) !== Kind.Plain) continue;
        const chk = checkStation(world, x, y, owner);
        if (!chk.ok || chk.site.kind !== 'depot' || chk.site.town.name !== c.name) continue;
        const d = Math.hypot(dx, dy);
        if (d < bestD) {
          best = { x, y };
          bestD = d;
        }
      }
    if (best) return best;
  }
  return best;
}

/** One rival's turn to think: maybe build a line to a new town, maybe trade shares. */
export function rivalThink(r: Rival, ctx: RivalContext): RivalEvent[] {
  const out: RivalEvent[] = [];
  if (r.gone || ctx.day < r.nextThink) return out;
  r.nextThink = ctx.day + THINK_DAYS * (0.75 + 0.5 * chance(r.id * 7919 + ctx.day));
  const { world } = ctx;

  // Founding: a free home terminal, like the player's.
  if (!ownStations(world, r.id).length) {
    const st = placeHome(world, r.home, r.id);
    if (st) {
      out.push({ type: 'station', station: st });
      out.push({ type: 'toast', text: `${r.tycoon.name} founds the ${r.name} at ${r.home}.` });
    } else r.gone = true;
    return out;
  }

  trade(r, ctx, out);
  if (r.gone) return out;
  if (!expand(r, ctx, out)) addTrain(r, ctx, out);
  covet(r, ctx, out);
  return out;
}

function expand(r: Rival, ctx: RivalContext, out: RivalEvent[]): boolean {
  const { world } = ctx;
  const style = r.tycoon.style;
  const reserve = style === 'cautious' ? RESERVE * 2 : style === 'speculator' ? RESERVE * 1.5 : RESERVE;
  if (r.cash < reserve + 120_000) return false;
  const mine = ownStations(world, r.id);
  const served = new Set(mine.map((s) => s.town));
  const ph = ctx.playerHome;
  const cands: { c: City | Industry; from: Station; score: number }[] = [];
  for (const c of world.cities) {
    if (c.size < 1 || served.has(c.name) || r.failed.has(c.name)) continue;
    let from: Station | null = null;
    let d = Infinity;
    for (const s of mine) {
      if (!s.town) continue;
      const dd = Math.hypot(s.x - c.x, s.y - c.y);
      if (dd < d) {
        d = dd;
        from = s;
      }
    }
    if (!from || d < MIN_LINK || d > MAX_LINK) continue;
    // Spread toward the player (DESIGN.md §12), and prefer big towns close by.
    const toward = (Math.hypot(from.x - ph.x, from.y - ph.y) - Math.hypot(c.x - ph.x, c.y - ph.y)) / d;
    const taken = world.stations.some((s) => s.town === c.name) ? 0.7 : 1;
    cands.push({ c, from, score: (SIZE_WEIGHT[c.size] / d) * (1 + 0.6 * Math.max(-0.5, toward)) * taken });
  }
  // A mine or farm whose cargo one of its towns wants. [Ours]
  // Passengers stay their main business: freight is at most a third of their lines.
  const annexes = mine.filter((s) => !s.town).length;
  if (ctx.accepts && annexes * 2 < r.lines.length - annexes)
    for (const i of world.industries) {
      const cargo = INDUSTRY[i.kind].produces;
      if (i.town || !INDUSTRY[i.kind].base || !cargo || r.failed.has(i.name) || mine.some((s) => s.industryId === i.id)) continue;
      const near = mine
        .filter((s) => s.town && ctx.accepts!(s, cargo))
        .map((s) => ({ s, d: Math.hypot(s.x - i.x, s.y - i.y) }))
        .sort((p, q) => p.d - q.d)[0];
      if (!near || near.d < MIN_LINK || near.d > MAX_LINK * 0.7) continue;
      const taken = world.stations.some((s) => s.industryId === i.id) ? 0.4 : 1;
      cands.push({ c: i, from: near.s, score: ((0.5 + 0.6 * i.level) / near.d) * taken });
    }
  cands.sort((a, b) => b.score - a.score);
  for (const { c, from } of cands.slice(0, 3)) {
    const industry = 'kind' in c ? c : null;
    const site = industry ? annexSite(world, industry, r.id) : depotSite(world, c as City, r.id);
    if (!site) {
      r.failed.add(c.name);
      continue;
    }
    const route = findRoute(world, from, site, r.id);
    if (!route) {
      r.failed.add(c.name);
      continue;
    }
    const cargo = industry && INDUSTRY[industry.kind].produces;
    const cars: CarType[] = cargo ? [cargo, cargo, cargo] : (c as City).size >= 2 ? ['passengers', 'passengers', 'mail'] : ['passengers', 'mail'];
    const loco = pickLoco(ctx.year, r.cash, cars);
    const trainCost = loco ? trainPrice(loco, cars, r.id) : 0;
    const total = route.cost + stationPrice(industry ? 'annex' : 'depot', r.id) + trainCost;
    if (total > r.cash - reserve) continue;
    // Build the line, then the depot on its last square.
    const tiles: Tile[] = [];
    let cost = 0;
    for (const p of route.plans) {
      const b = buildPlan(world, p);
      cost += b.cost;
      tiles.push(...b.tiles);
    }
    const chk = checkStation(world, site.x, site.y, r.id);
    if (!chk.ok) {
      r.cash -= cost;
      r.company.record(yearIdx(ctx), 'track', cost);
      out.push({ type: 'redraw', tiles });
      r.failed.add(c.name);
      return true;
    }
    const built = buildStation(world, site.x, site.y, r.id);
    cost += built.cost;
    tiles.push(...built.tiles);
    r.cash -= cost;
    r.company.record(yearIdx(ctx), 'track', cost - built.cost);
    r.company.record(yearIdx(ctx), 'stations', built.cost);
    out.push({ type: 'redraw', tiles }, { type: 'station', station: built.station });
    out.push({ type: 'toast', text: `The ${r.name} reaches ${c.name}.` });
    r.lines.push([from.id, built.station.id]);
    if (loco && trainCost <= r.cash) {
      ctx.trains.buy(industry ? built.station.id : from.id, loco.id, cars, lineRoute(from, built.station), r.id);
      r.cash -= trainCost;
      r.company.record(yearIdx(ctx), 'trains', trainCost);
    }
    return true;
  }
  return false;
}

const yearIdx = (ctx: RivalContext): number => ctx.yearIndex;

/** Engines this old get replaced when the rival can afford it. [Ours] */
export const REPLACE_AGE_YEARS = 25;

/**
 * One train per line (single track runs from station to station, so a second would only queue).
 * A line left without one gets one; an old engine is replaced by a modern one.
 */
function addTrain(r: Rival, ctx: RivalContext, out: RivalEvent[]): void {
  void out;
  if (r.cash < RESERVE * 2) return;
  const mine = ctx.trains.trains.filter((t) => t.owner === r.id);
  const key = (a: number, b: number): string => [a, b].sort((x, y) => x - y).join('-');
  const run = new Set(mine.map((t) => key(t.route[0]?.stationId ?? 0, t.route[1]?.stationId ?? 0)));
  for (const [a, b] of r.lines) {
    if (run.has(key(a, b))) continue;
    const [sa, sb] = [ctx.world.stationById(a), ctx.world.stationById(b)];
    if (!sa || !sb) continue;
    const cars = lineCars(ctx.world, sa, sb);
    const loco = pickLoco(ctx.year, r.cash - RESERVE, cars);
    if (!loco || trainPrice(loco, cars, r.id) > r.cash - RESERVE) return;
    const route = lineRoute(sa, sb);
    ctx.trains.buy(route[0].stationId, loco.id, cars, route, r.id);
    r.cash -= trainPrice(loco, cars, r.id);
    r.company.record(yearIdx(ctx), 'trains', trainPrice(loco, cars, r.id));
    return;
  }
  const old = mine.find((t) => t.state === 'stopped' && ctx.day - t.boughtDay > REPLACE_AGE_YEARS * 365);
  if (!old) return;
  const cars = [...old.cars];
  const loco = pickLoco(ctx.year, r.cash - RESERVE, cars);
  if (!loco || loco.id === old.locoId) return;
  const cost = trainPrice(loco, cars, r.id);
  if (cost > r.cash - RESERVE) return;
  const at = ctx.world.stationAt(old.at.x, old.at.y);
  if (!at) return;
  const route = old.route.map((s) => ({ ...s, cars: null }));
  const refund = ctx.trains.sell(old);
  ctx.trains.buy(at.id, loco.id, cars, route, r.id);
  r.cash += refund - cost;
  r.company.record(yearIdx(ctx), 'trainSales', refund);
  r.company.record(yearIdx(ctx), 'trains', cost);
}

/** Rivals leave industries alone for this many years, then now and then go after a busy one they can pay for. [Ours] */
export const INDUSTRY_GRACE_YEARS = 4;
function covet(r: Rival, ctx: RivalContext, out: RivalEvent[]): void {
  if (!ctx.industryPrice || ctx.yearIndex < INDUSTRY_GRACE_YEARS) return;
  const appetite = { speculator: 0.07, expander: 0.05, builder: 0.06, cautious: 0.03 }[r.tycoon.style];
  if (chance(r.id * 15485863 + ctx.day * 17) > appetite) return;
  const best = ctx.world.industries
    .filter((i) => i.owner === undefined)
    .map((i) => ({ i, price: ctx.industryPrice!(i), trade: ctx.industryTrade?.(i) ?? 0 }))
    .filter((x) => x.trade > 0 && x.price * 1.1 < r.cash * 0.55)
    .sort((a, b) => b.trade / b.price - a.trade / a.price)[0];
  if (best) out.push({ type: 'industry', rival: r, industry: best.i });
}

/** Buying and selling shares, and takeovers, by style. [Ours] */
function trade(r: Rival, ctx: RivalContext, out: RivalEvent[]): void {
  const roll = chance(r.id * 104729 + ctx.day * 31);
  const style = r.tycoon.style;
  // Short of cash: sell shares in others first, then its own.
  if (r.cash < 60_000) {
    for (const c of ctx.companies) {
      if (c.id === r.id || c.holdings[r.id] <= 0) continue;
      const p = c.bidPrice(ctx.price(c.id));
      if (!c.sellTo(r.id)) {
        r.cash += p;
        r.company.record(yearIdx(ctx), 'otherShareSales', p);
        out.push({ type: 'trade', rival: r, target: c.id, buy: false, price: p });
        return;
      }
    }
    const p = r.company.bidPrice(ctx.price(r.id));
    if (r.company.ownShares > 2 && !r.company.sellShare()) {
      r.cash += p;
      r.company.record(yearIdx(ctx), 'shareSales', p);
    }
    return;
  }
  // Takeover when the register allows it and the cash is there.
  for (const c of ctx.companies) {
    if (c.id === r.id || c.holdings[r.id] < TAKEOVER_SHARES || !c.canBuyOut(r.id)) continue;
    const cost = c.buyOutCost(r.id, ctx.price(c.id));
    if (cost <= r.cash * 0.8) {
      r.cash -= cost;
      r.company.record(yearIdx(ctx), 'buyouts', cost);
      out.push({ type: 'takeover', rival: r, target: c.id, cost });
      return;
    }
  }
  const appetite = { speculator: 0.6, expander: 0.3, builder: 0.12, cautious: 0.08 }[style];
  const spare = { speculator: 1.2, expander: 1.6, builder: 2.5, cautious: 3 }[style];
  if (roll > appetite) return;
  // Buy into whoever is strongest and has shares left with the public (often the player).
  const targets = ctx.companies
    .filter((c) => c.id !== r.id && c.publicShares() > 0 && (c.id !== 0 || ctx.yearIndex >= GRACE_YEARS))
    .sort((a, b) => (a.id === 0 ? -1 : 0) - (b.id === 0 ? -1 : 0) || ctx.price(b.id) - ctx.price(a.id));
  for (const c of targets) {
    const p = c.askPrice(ctx.price(c.id));
    if (r.cash < spare * p + RESERVE) continue;
    if (!c.buyBy(r.id)) {
      r.cash -= p;
      r.company.record(yearIdx(ctx), 'otherShareBuys', p);
      out.push({ type: 'trade', rival: r, target: c.id, buy: true, price: p });
      return;
    }
  }
  // Otherwise protect itself by buying its own shares back.
  const own = r.company.askPrice(ctx.price(r.id));
  if (r.company.ownShares < SHARES / 2 + 1 && r.cash > own * spare + RESERVE && !r.company.buyShare()) {
    r.cash -= own;
    r.company.record(yearIdx(ctx), 'shareBuys', own);
  }
}

/** Hands everything a railroad owns to the one that bought it out: track, stations, trains, cash and shares. */
export function mergeInto(world: World, trains: TrainSystem, companies: Company[], from: number, to: number): { tiles: Tile[]; cash: number } {
  const tiles: Tile[] = [];
  for (let i = 0; i < world.owner.length; i++) {
    if (world.owner[i] === from && (world.track[i] || world.stationId[i])) {
      world.owner[i] = to;
      tiles.push({ x: i % world.w, y: (i / world.w) | 0 });
    }
  }
  for (const s of world.stations) if (ownerOf(s) === from) s.owner = to;
  for (const i of world.industries) if (i.owner === from) i.owner = to;
  for (const t of trains.trains) if (t.owner === from) t.owner = to;
  // Shares it held in others pass to the buyer; its own register is closed.
  for (const c of companies) {
    if (c.id === from) continue;
    c.holdings[to] += c.holdings[from];
    c.holdings[from] = 0;
  }
  companies[to].assets += companies[from].assets;
  companies[from].assets = 0;
  companies[from].holdings.fill(0);
  return { tiles, cash: 0 };
}

/** Track squares a railroad owns. */
export function trackLength(world: World, owner: number): number {
  let n = 0;
  for (let i = 0; i < world.owner.length; i++) if (world.owner[i] === owner && world.track[i]) n++;
  return n;
}

