import { TILES_PER_KMH_DAY as TILES_PER_KMH_DAY_UNITS } from './units';
// Trains: buying, routes, movement and automatic signalling (DESIGN.md §9–11).
//
// Signalling: every station is a block boundary, and so are points a train can wait at (holdAt). Before leaving a station a
// train books every tile up to the next station on its line (a stop or one it
// passes) and only leaves once all of them are free; if the block ahead is busy
// it waits in the station. It hands tiles back as its last car clears them.
// Station tiles are never booked, so trains can meet and pass in stations. A
// train never waits while holding track, so trains can neither collide nor
// gridlock each other.
//
// Parallel tracks (lanes.ts): a train books one track of each tile, so on double
// or triple track several trains share a block, in either direction. It keeps to
// its track except where the count changes, at a crossover, or in a station.
//
// Traffic setting (DESIGN.md §4): the booking rule above is Hard. On Easy a train that
// finds no free way sets off anyway and passes through the others; on Medium it waits
// WAIT_DAYS first. Where trains overlap, the lower-priority one crawls until they are clear.

import { findPath, climbs, type Path } from './pathfind';
import { emptyLoad, type CarLoad } from './economy';
import { CARS, SELL_RATE, levelSpeed, locoById, powerOf, trainPrice, type CarType } from './rolling';
import { RATES } from './rates';
import { STATION_TYPES } from './stations';
import { CLIMB_SPEED, TURN_SPEED } from './track';
import { assignTracks, standPoint, trackPoint, type LaneRun } from './lanes';
import { DX, DY, World, turnSize, type Station, type Tile } from './world';

export interface RouteStop {
  stationId: number;
  /** Go through without stopping or changing cars. */
  passThrough: boolean;
  /** Wait here until every car is full. */
  fullLoad: boolean;
  /** Cars the train leaves this stop with, or null to keep its cars. */
  cars: CarType[] | null;
}

export type Priority = 'low' | 'normal' | 'high';
export const PRIORITY_RANK: Record<Priority, number> = { low: 0, normal: 1, high: 2 };

export type Traffic = 'easy' | 'medium' | 'hard';
export const TRAFFIC_NAMES: Record<Traffic, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
export const TRAFFIC_TEXT: Record<Traffic, string> = {
  easy: 'Trains go round each other where they can and pass through each other where they can’t; the lower-priority train slows down.',
  medium: 'As Easy, but a train waits about a week for the line to clear before it passes through.',
  hard: 'Trains never pass through each other. They wait at a station until the line is clear.',
};
/** A maintenance shop at a station, with the breakdowns setting. [Ours] */
export const SHOP_PRICE = 50_000;
/** On Medium, days a train waits for a clear line before it passes through others. [Ours] */
export const WAIT_DAYS = 6;
/** Speed of the train that gives way while two overlap. [Ours] */
export const PASSING_SPEED = 0.4;
/** On Easy and Medium a way round may be this much longer than the best line, no more. [Ours] */
const DETOUR = 1.5;

export interface Train {
  id: number;
  /** The railroad that runs it: 0 the player, 1 to 3 a rival. */
  owner: number;
  /** Where two trains want the same track, the higher priority goes first (DESIGN.md §4). */
  priority: Priority;
  locoId: string;
  cars: CarType[];
  /** What each car holds, in step with cars. */
  loads: CarLoad[];
  /** Waiting at a full-load stop until every car is full. */
  loadingFull: boolean;
  route: RouteStop[];
  /** Index of the stop the train is at or heading for. */
  stop: number;
  state: 'stopped' | 'running';
  /** Where it is stopped, or where its current path began. */
  at: Tile;
  /** Direction it must keep leaving in, or null if it may reverse. */
  heading: number | null;
  /** Last direction moved: for drawing a stopped train. */
  facing: number;
  path: Path | null;
  headDist: number;
  speed: number;
  /** Days until it next tries to leave. */
  wait: number;
  status: string;
  problem: boolean;
  tripStart: number;
  lastTripDays: number | null;
  /** Booked tracks still held: [path index, booking key], oldest first. */
  booked: [number, number][];
  /** The track it stands on (a platform at a station). */
  track: number;
  /** Which track it takes on each tile of the current path. */
  run: LaneRun | null;
  /** Day it began waiting for a busy line, or null while it isn't. */
  waitingSince: number | null;
  /** The current path ends at a station on the way, not at the next stop. */
  via: boolean;
  /** Set off along track others have booked (Easy and Medium traffic). */
  sharing: boolean;
  /** Overlapping another train and giving way to it right now. */
  givingWay: boolean;
  /** It has the line only as far as this tile of its path: it stops there, at the points, until the rest is clear. */
  hold?: number | null;
  /** Day it last had a service (or was new), and days a breakdown still holds it. Only with the breakdowns setting. */
  serviced: number;
  broken: number;
  /** The player's own label, for working on several trains at once. */
  group?: string;
  /** The engine to change to at its next stop. */
  refit?: string | null;
  boughtDay: number;
  pricePaid: number;
}

/** A path in a save: where it starts and the direction of each step. */
interface PackedPath {
  x: number;
  y: number;
  d: string;
  c0: number;
  len: number;
}
interface PackedRun {
  i: string;
  o: string;
}
export type SavedTrain = Omit<Train, 'path' | 'run'> & { path: Path | PackedPath | null; run: LaneRun | PackedRun | null };

function packPath(p: Path | null): PackedPath | null {
  return p && { x: p.tiles[0].x, y: p.tiles[0].y, d: p.dirs.join(''), c0: p.cum[0], len: p.length };
}
function unpackPath(p: Path | PackedPath | null): Path | null {
  if (!p || 'tiles' in p) return p;
  const dirs = [...p.d].map(Number);
  const tiles: Tile[] = [{ x: p.x, y: p.y }];
  const cum = [p.c0];
  for (const d of dirs) {
    const last = tiles[tiles.length - 1];
    tiles.push({ x: last.x + DX[d], y: last.y + DY[d] });
    cum.push(cum[cum.length - 1] + (d % 2 ? Math.SQRT2 : 1));
  }
  return { tiles, dirs, cum, length: p.len };
}
const packRun = (r: LaneRun | null): PackedRun | null => r && { i: r.inT.join(''), o: r.outT.join('') };
const unpackRun = (r: LaneRun | PackedRun | null): LaneRun | null => (!r || 'inT' in r ? r : { inT: [...r.i].map(Number), outT: [...r.o].map(Number) });

export interface Vehicle {
  /** Centre in tile units. */
  x: number;
  y: number;
  dir: number;
  kind: 'loco' | 'tender' | CarType;
  /** A car with cargo in it. */
  loaded?: boolean;
}

/** What the economy does when a train stops (economy.ts). */
export interface CargoHooks {
  unload(t: Train, st: Station, day: number): void;
  /** Fills cars from what is waiting; returns how full the train is, 0 to 1. */
  load(t: Train, st: Station, day: number): number;
  dropOff(st: Station, cargo: CarType, amount: number): void;
  /** Carloads of a cargo this station gets a month (optional). */
  monthlySupply?(st: Station, cargo: CarType): number;
}

/** Train length per vehicle, in tiles. */
export const VEHICLE_LEN = 0.6;
/** Squares moved per game day for each km/h (DESIGN.md §10 and "Units"). */
export const TILES_PER_KMH_DAY = TILES_PER_KMH_DAY_UNITS;
/** Days to load and unload at a depot or annex; upgraded stations are quicker. */
const HANDLING_DAYS = 1.6;
/** Extra days when the train changes cars. */
const SWITCH_DAYS = 0.8;
const RETRY_DAYS = 0.5;
/** Days to run the engine round to the other end at a station on the way. [Ours] */
const TURN_DAYS = 0.6;
const ACCEL = 20; // km/h per day
const BRAKE = 50;

export class TrainSystem {
  trains: Train[] = [];
  /** Booked track (tile index × 8 + track) → the trains that booked it (more than one only when sharing). */
  readonly booked = new Map<number, number[]>();
  day = 0;
  /** The breakdowns setting (DESIGN.md §5). */
  breakdowns = false;
  /** Trains that broke down since this was last read. */
  stranded: Train[] = [];
  private seed = 1;
  /** Set by the economy; without it trains run empty (as in the tests of movement). */
  cargo: CargoHooks | null = null;
  private nextId = 1;
  /** Track each waiting train needs for its next stretch, so nobody pushes in front of it. */
  private readonly wants = new Map<number, Set<number>>();

  constructor(
    private readonly world: World,
    public traffic: Traffic = 'easy',
  ) {}

  toSave() {
    // Paths and track choices are most of a save's size, so they are kept in a short form.
    return { day: this.day, nextId: this.nextId, seed: this.seed, trains: this.trains.map((t): SavedTrain => ({ ...t, path: packPath(t.path), run: packRun(t.run) })) };
  }

  fromSave(s: { day: number; nextId: number; seed?: number; trains: (Train | SavedTrain)[] }): void {
    this.seed = s.seed ?? 1;
    this.day = s.day;
    this.nextId = s.nextId;
    this.trains = s.trains.map((t) => ({ ...t, path: unpackPath(t.path), run: unpackRun(t.run) }));
    this.booked.clear();
    for (const t of this.trains) {
      t.serviced ??= t.boughtDay;
      t.broken ??= 0;
    }
    for (const t of this.trains)
      for (const [, key] of t.booked) {
        const held = this.booked.get(key);
        if (!held) this.booked.set(key, [t.id]);
        else held.push(t.id);
      }
  }

  /** Buys a train at a station. The route needs at least two stops. */
  buy(stationId: number, locoId: string, cars: CarType[], route: RouteStop[], owner = 0): Train {
    const st = this.world.stationById(stationId);
    if (!st) throw new Error('No such station');
    const loco = locoById(locoId);
    const first = route.findIndex((s) => s.stationId !== stationId);
    const t: Train = {
      id: this.nextId++,
      owner,
      priority: 'normal',
      locoId,
      cars: [...cars],
      loads: cars.map(emptyLoad),
      loadingFull: false,
      route: route.map((s) => ({ ...s, cars: s.cars ? [...s.cars] : null })),
      stop: Math.max(0, first),
      state: 'stopped',
      at: { x: st.x, y: st.y },
      heading: null,
      facing: 2,
      path: null,
      headDist: 0,
      speed: 0,
      wait: 0.25,
      status: `Ready at ${st.name}`,
      problem: false,
      tripStart: this.day,
      lastTripDays: null,
      booked: [],
      waitingSince: null,
      track: this.freePlatform(st, null),
      run: null,
      via: false,
      sharing: false,
      givingWay: false,
      serviced: this.day,
      broken: 0,
      boughtDay: this.day,
      pricePaid: trainPrice(loco, cars, owner),
    };
    this.trains.push(t);
    return t;
  }

  /** Sells a train. Returns the refund. */
  sell(t: Train): number {
    this.wants.delete(t.id);
    this.releaseAll(t);
    this.trains = this.trains.filter((x) => x !== t);
    return Math.round(t.pricePaid * SELL_RATE);
  }

  /** What changing a train's engine costs: the new one, less what the old one is worth. */
  refitCost(t: Train, locoId: string): number {
    return trainPrice(locoById(locoId), [], t.owner) - Math.round(trainPrice(locoById(t.locoId), [], t.owner) * SELL_RATE);
  }

  /** Puts a new engine on a standing train. It keeps its number, cars, cargo and route. */
  refit(t: Train, locoId: string): void {
    const cars = Math.max(0, t.pricePaid - trainPrice(locoById(t.locoId), [], t.owner));
    t.locoId = locoId;
    t.refit = null;
    t.boughtDay = this.day;
    t.serviced = this.day;
    t.pricePaid = trainPrice(locoById(locoId), [], t.owner) + cars;
  }

  setRoute(t: Train, route: RouteStop[]): void {
    t.route = route.map((s) => ({ ...s, cars: s.cars ? [...s.cars] : null }));
    if (t.stop >= t.route.length) t.stop = 0;
    // On its way already: keep its place at the station it is heading for, wherever that now is in the route.
    if (t.state === 'running' && t.path && !t.via) {
      const end = t.path.tiles[t.path.tiles.length - 1];
      const st = this.world.stationAt(end.x, end.y);
      const near = t.route.map((s, i) => ({ i, d: Math.abs(i - t.stop), hit: s.stationId === st?.id })).filter((x) => x.hit).sort((a, b) => a.d - b.d)[0];
      if (near) t.stop = near.i;
    }
    // A running train keeps going to the station it set off for; the new route
    // applies from its next stop. A stopped train rethinks straight away.
    if (t.state === 'stopped') t.wait = Math.min(t.wait, RETRY_DAYS);
  }

  trainsUsing(stationId: number): Train[] {
    return this.trains.filter((t) => t.route.some((s) => s.stationId === stationId));
  }

  /** True if any track of the tile is booked. */
  isBooked(tileIdx: number): boolean {
    for (let k = 0; k < 8; k++) if (this.booked.has(tileIdx * 8 + k)) return true;
    return false;
  }

  /** Platforms of a station that trains stand on or are heading for (not counting `except`). */
  private platformsInUse(st: Station, except: Train | null): Set<number> {
    const used = new Set<number>();
    for (const o of this.trains) {
      if (o === except) continue;
      if (o.state === 'stopped' && o.at.x === st.x && o.at.y === st.y) used.add(o.track);
      else if (o.path && o.run && o.hold == null) {
        const end = o.path.tiles[o.path.tiles.length - 1];
        if (end.x === st.x && end.y === st.y) used.add(o.run.inT[o.path.tiles.length - 1]);
      }
    }
    return used;
  }

  private freePlatform(st: Station, except: Train | null): number {
    const used = this.platformsInUse(st, except);
    const n = Math.max(1, this.world.tracksAt(st.x, st.y));
    for (let k = 0; k < n; k++) if (!used.has(k)) return k;
    return 0;
  }

  length(t: Train): number {
    return (2 + t.cars.length) * VEHICLE_LEN;
  }

  /** Advances every train by dt game days. */
  update(dt: number): void {
    // Small steps keep braking and tile hand-back smooth at high speed.
    while (dt > 0) {
      const step = Math.min(dt, 0.05);
      dt -= step;
      this.day += step;
      // Higher-priority trains get the first chance at track that comes free.
      this.giveWay();
      // Among equals, the one that has waited longest.
      const order = [...this.trains].sort(
        (a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || (a.waitingSince ?? 1e9) - (b.waitingSince ?? 1e9),
      );
      for (const t of order) {
        if (t.state === 'stopped') {
          t.wait -= step;
          if (t.wait <= 0) this.tryDepart(t);
        } else {
          this.advance(t, step);
        }
      }
    }
  }

  /** Squares that other waiting trains have a better claim to: higher priority, or the same and waiting longer. */
  private claims(t: Train): Set<number> {
    const out = new Set<number>();
    if (this.traffic === 'easy' || !this.wants.size) return out;
    const rank = PRIORITY_RANK[t.priority];
    for (const [id, tiles] of this.wants) {
      if (id === t.id) continue;
      const o = this.trains.find((x) => x.id === id);
      if (!o || o.state !== 'stopped' || o.waitingSince === null) {
        this.wants.delete(id);
        continue;
      }
      const better = PRIORITY_RANK[o.priority] - rank;
      if (better < 0 || (better === 0 && (t.waitingSince ?? this.day) <= o.waitingSince)) continue;
      for (const i of tiles) out.add(i);
    }
    return out;
  }

  /** Another way to a station when the best one has a junction its track can't take: avoids each such junction in turn. */
  private wayAcross(t: Train, st: Station, first: Path, works: (block: Path) => boolean): Path | null {
    const world = this.world;
    const shut = new Set<number>();
    let block = first;
    for (let tries = 0; tries < 6; tries++) {
      // The first junction on the way that is shut to every track it can arrive on.
      let bad = -1;
      for (let k = 1; k < block.tiles.length && bad < 0; k++) {
        const part: Path = { tiles: block.tiles.slice(0, k + 1), dirs: block.dirs.slice(0, k), cum: block.cum.slice(0, k + 1), length: block.cum[k] };
        if (!works(part)) bad = k;
      }
      if (bad < 0) return null;
      const p = block.tiles[bad];
      shut.add(world.idx(p.x, p.y));
      const path = findPath(world, t.at, t.heading, st, (i) => shut.has(i) && i !== world.idx(st.x, st.y));
      if (!path || !path.dirs.length) return null;
      block = firstBlock(world, path);
      if (works(block)) return path;
    }
    return null;
  }

  /** Track (tile × 8 + track) under a running train, outside stations. */
  private under(t: Train): number[] {
    const p = t.path!;
    const out: number[] = [];
    const tail = t.headDist - this.length(t);
    for (let k = 0; k < p.tiles.length; k++) {
      if (p.cum[k] + 0.5 < tail) continue;
      if (p.cum[k] - 0.5 > t.headDist) break;
      const i = this.world.idx(p.tiles[k].x, p.tiles[k].y);
      if (this.stationTileIdx(i)) continue;
      out.push(i * 8 + t.run!.inT[k]);
      if (t.run!.outT[k] !== t.run!.inT[k] && k < p.tiles.length - 1) out.push(i * 8 + t.run!.outT[k]);
    }
    return out;
  }

  /** Where running trains overlap, all but the first in line give way: higher priority, then the older number. */
  private giveWay(): void {
    const running = this.trains.filter((t) => t.state === 'running' && t.path && t.run);
    for (const t of this.trains) t.givingWay = false;
    if (!running.some((t) => t.sharing)) return;
    running.sort((a, b) => PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || a.id - b.id);
    const taken = new Set<number>();
    for (const t of running) {
      const mine = this.under(t);
      t.givingWay = mine.some((k) => taken.has(k));
      for (const k of mine) taken.add(k);
    }
  }

  /** Gives back one booking: a train that runs over the same track twice holds it twice. */
  private unbook(key: number, id: number): void {
    const held = this.booked.get(key);
    const k = held?.indexOf(id) ?? -1;
    if (!held || k < 0) return;
    held.splice(k, 1);
    if (!held.length) this.booked.delete(key);
  }

  /** It is no longer waiting for a clear line. */
  private stopWaiting(t: Train): void {
    t.waitingSince = null;
    this.wants.delete(t.id);
  }

  private stationTileIdx(i: number): boolean {
    return this.world.stationId[i] !== 0;
  }

  /** Is a track of a tile free for this train? */
  private freeFor(t: Train): (i: number, k: number) => boolean {
    return (i, k) => {
      const owners = this.booked.get(i * 8 + k);
      return !owners || owners.every((o) => o === t.id);
    };
  }

  /**
   * A track for each tile of a path, starting on track `start`. A train doesn't pull onto a platform
   * track another train is standing on or running to. Not for ever, and not if the train in its way is
   * itself held up waiting (two trains swapping ends of a single line would never move). [Owner, 2027-01-01]
   */
  private lanesFor(t: Train, p: Path, start: number, share = false, anyPlatform = false): LaneRun | null {
    const world = this.world;
    const waited = this.day - (t.waitingSince ?? this.day);
    const end = p.tiles[p.tiles.length - 1];
    const endSt = world.stationAt(end.x, end.y);
    const used = endSt ? this.platformsInUse(endSt, t) : new Set<number>();
    const strict = !share && !anyPlatform && endSt && waited < WAIT_DAYS && !this.trains.some((o) => o !== t && o.state === 'stopped' && o.waitingSince !== null && o.at.x === endSt.x && o.at.y === endSt.y);
    return assignTracks(world, p.tiles, p.dirs, start, share ? () => true : this.freeFor(t), (k) => (used.has(k) ? 1 : 0), strict ? 0 : Infinity);
  }

  /**
   * The furthest points a train can run to and wait at when the line beyond is not clear: the last
   * square before the line narrows or another line joins it. It must leave a track beside it free for
   * trains the other way (on Hard; otherwise it may also wait on a single line before a junction).
   * Returns the tile of the path, its tracks that far and its tracks beyond (whatever is on them). [Owner, 2027-01-02]
   */
  private holdAt(t: Train, p: Path, start: number, from = 0): { k: number; near: LaneRun; far: LaneRun } | null {
    const world = this.world;
    const free = this.freeFor(t);
    const m = p.tiles.length - 1;
    for (let k = m - 1; k > from; k--) {
      const i = world.idx(p.tiles[k].x, p.tiles[k].y);
      const j = world.idx(p.tiles[k + 1].x, p.tiles[k + 1].y);
      if (this.stationTileIdx(i)) continue;
      const n = Math.max(1, world.lanes[i]);
      void j;
      if (!waitingPoint(world, p.tiles[k].x, p.tiles[k].y, p.dirs[k])) continue;
      const near = assignTracks(world, p.tiles.slice(from, k + 1), p.dirs.slice(from, k), start, free);
      if (!near) continue;
      const mine = near.inT[k - from];
      let beside = false;
      for (let q = 0; q < n; q++) if (q !== mine && free(i, q)) beside = true;
      if (!beside && (this.traffic === 'hard' || n > 1)) continue;
      const far = assignTracks(world, p.tiles.slice(k), p.dirs.slice(k), mine, () => true);
      if (!far) continue;
      return { k, near, far };
    }
    return null;
  }

  /** Books a train's track on tiles a+1..b of its path. */
  private book(t: Train, a: number, b: number): void {
    const p = t.path!;
    const lanes = t.run!;
    for (let k = a + 1; k <= b; k++) {
      const i = this.world.idx(p.tiles[k].x, p.tiles[k].y);
      if (this.stationTileIdx(i)) continue;
      for (const tr of new Set([lanes.inT[k], lanes.outT[k]])) {
        if (k === p.tiles.length - 1 && tr !== lanes.inT[k]) continue;
        const key = i * 8 + tr;
        const held = this.booked.get(key);
        if (held) held.push(t.id);
        else this.booked.set(key, [t.id]);
        t.booked.push([k, key]);
      }
    }
  }

  /** A train stopping at the points asks for the line beyond: all of it, or as far as the next points. */
  private tryOn(t: Train): void {
    const p = t.path!;
    const run = t.run!;
    const k = t.hold!;
    const m = p.tiles.length - 1;
    const rest: Path = { tiles: p.tiles.slice(k), dirs: p.dirs.slice(k), cum: p.cum.slice(k), length: p.length };
    const end = this.world.stationAt(p.tiles[m].x, p.tiles[m].y);
    const splice = (from: number, r: LaneRun, upTo: number): void => {
      for (let q = from; q <= upTo; q++) {
        if (q > from) run.inT[q] = r.inT[q - from];
        run.outT[q] = r.outT[q - from];
      }
    };
    let far = this.lanesFor(t, rest, run.inT[k]);
    const waited = this.day - (t.waitingSince ?? this.day);
    // Not for ever: two trains may each be waiting for the other. [Ours]
    if (!far && this.traffic !== 'hard' && waited >= WAIT_DAYS) {
      far = this.lanesFor(t, rest, run.inT[k], true);
      if (far) t.sharing = true;
    }
    if (far) {
      splice(k, far, m);
      this.book(t, k, m);
      t.hold = null;
      this.stopWaiting(t);
      t.status = t.status.replace(/^Waiting at the points[^:]*: r/, 'R');
      t.problem = false;
      return;
    }
    const on = this.holdAt(t, rest, run.inT[k]);
    if (on) {
      splice(k, on.near, k + on.k);
      splice(k + on.k, on.far, m);
      this.book(t, k, k + on.k);
      t.hold = k + on.k;
      return;
    }
    t.wait = RETRY_DAYS / 4;
    if (p.cum[k] - t.headDist < 0.05) {
      t.waitingSince ??= this.day;
      const why = this.lanesFor(t, rest, run.inT[k], false, true) ? `for a platform track at ${end?.name ?? 'the station'}` : 'for the line to clear';
      if (!t.status.startsWith('Waiting at the points')) t.status = `Waiting at the points ${why}: ${t.status.replace(/^R/, 'r')}`;
    }
  }

  private tryDepart(t: Train): void {
    const world = this.world;
    if (t.loadingFull && this.cargo) {
      const here = world.stationAt(t.at.x, t.at.y);
      const full = here ? this.cargo.load(t, here, this.day) : 1;
      if (here && full < 0.999) {
        // How long until full, from what this station gets a month of each cargo still missing.
        const supply = this.cargo.monthlySupply;
        let missing = 0;
        let perDay = 0;
        const seen = new Set<CarType>();
        t.cars.forEach((c, k) => {
          missing += 1 - t.loads[k].amount;
          if (supply && t.loads[k].amount < 0.999 && !seen.has(c)) {
            seen.add(c);
            perDay += supply.call(this.cargo, here, c) / 30;
          }
        });
        if (supply && perDay <= 0) {
          t.status = `Waiting for a full load at ${here.name}, but nothing here fills its cars`;
          t.problem = true;
        } else {
          const days = perDay > 0 ? Math.ceil(missing / perDay) : 0;
          t.status = `Loading at ${here.name}: ${Math.round(full * 100)}% full${days ? `, about ${days} more days` : ''}`;
          t.problem = false;
        }
        t.wait = RETRY_DAYS;
        return;
      }
      t.loadingFull = false;
    }
    if (t.route.length < 2) {
      this.stopWaiting(t);
      t.status = 'Needs a route with at least two stations';
      t.problem = true;
      t.wait = RETRY_DAYS;
      return;
    }
    const stop = t.route[t.stop];
    const st = world.stationById(stop.stationId);
    if (!st) {
      t.stop = (t.stop + 1) % t.route.length;
      t.wait = RETRY_DAYS;
      return;
    }
    const trackFree = this.freeFor(t);
    // A tile is full when every one of its tracks is booked by another train.
    const full = (i: number): boolean => {
      if (this.stationTileIdx(i)) return false;
      const n = Math.max(1, world.lanes[i]);
      for (let k = 0; k < n; k++) if (trackFree(i, k)) return false;
      return true;
    };
    const tracksFor = (p: Path, share = false, anyPlatform = false): LaneRun | null => this.lanesFor(t, p, t.track, share, anyPlatform);
    // The best line, ignoring other trains. If its first block is busy, look
    // for a way round that avoids every booked tile.
    let path = findPath(world, t.at, t.heading, st);
    if (!path) {
      this.stopWaiting(t);
      // The rails may be there but turn too sharply somewhere: a junction that faces the wrong way.
      t.status = findPath(world, t.at, null, st, undefined, true) ? `Too sharp a turn on the way to ${st.name}` : `No track to ${st.name}`;
      t.problem = true;
      t.wait = RETRY_DAYS;
      return;
    }
    if (path.length === 0) {
      // Already there (the same station twice in a row): skip to the stop after.
      t.stop = (t.stop + 1) % t.route.length;
      t.wait = RETRY_DAYS;
      return;
    }
    if (t.heading !== null && turnSize(t.heading, path.dirs[0]) > 2) {
      // The way on is back the way it came: the engine runs round to the other end first.
      t.heading = null;
      t.wait = TURN_DAYS;
      t.status = `Turning round at ${world.stationAt(t.at.x, t.at.y)?.name ?? 'a station'}`;
      return;
    }
    let block = firstBlock(world, path);
    // Even with no other train about, the tracks may not join up: a branch on the far side of a double
    // line with no crossover before it. Then only another way will do.
    if (!tracksFor(block, true)) {
      const way = this.wayAcross(t, st, block, (p) => tracksFor(p, true) !== null);
      if (!way) {
        this.stopWaiting(t);
        t.status = `Can't reach ${st.name}: its track doesn't join the one it needs. Add a crossover before the junction`;
        t.problem = true;
        t.wait = RETRY_DAYS;
        return;
      }
      path = way;
      block = firstBlock(world, path);
    }
    const claims = this.claims(t);
    const claimed = (p: Path): boolean => claims.size > 0 && p.tiles.some((q) => claims.has(world.idx(q.x, q.y)));
    let run = claimed(block) ? null : tracksFor(block);
    let sharing = false;
    // The line is not clear all the way: run as far as the last points before the trouble and wait there.
    let hold: number | null = null;
    if (!run && !claimed(block)) {
      const h = this.holdAt(t, block, t.track);
      if (h) {
        const m = block.tiles.length - 1;
        run = { inT: new Array<number>(m + 1).fill(0), outT: new Array<number>(m + 1).fill(0) };
        for (let q = 0; q <= h.k; q++) [run.inT[q], run.outT[q]] = [h.near.inT[q], h.near.outT[q]];
        for (let q = h.k; q <= m; q++) {
          if (q > h.k) run.inT[q] = h.far.inT[q - h.k];
          run.outT[q] = h.far.outT[q - h.k];
        }
        hold = h.k;
      }
    }
    if (!run && !claimed(block) && tracksFor(block, false, true)) {
      // The line is clear but the platform track it leads to is taken.
      t.status = `Waiting for a platform track at ${world.stationAt(block.tiles[block.tiles.length - 1].x, block.tiles[block.tiles.length - 1].y)?.name ?? st.name}`;
      t.problem = false;
      t.wait = RETRY_DAYS;
      t.waitingSince ??= this.day;
      return;
    }
    if (!run) {
      // Its own line is busy: look for a way round that avoids every full tile.
      const other = findPath(world, t.at, t.heading, st, (i) => full(i) || claims.has(i));
      const otherBlock = other ? firstBlock(world, other) : null;
      const otherRun = otherBlock ? tracksFor(otherBlock) : null;
      const mayShare = this.traffic !== 'hard';
      const roundOk = other && otherBlock && otherRun && (!mayShare || other.length <= path.length * DETOUR);
      const patient = this.traffic === 'medium' && this.day - (t.waitingSince ?? this.day) < WAIT_DAYS;
      const shared = !roundOk && mayShare && !patient ? tracksFor(block, true) : null;
      if (shared) {
        run = shared;
        sharing = true;
      } else if (roundOk) {
        path = other;
        block = otherBlock;
        run = otherRun;
      } else {
        t.status = `Waiting for the line to ${st.name} to clear`;
        t.problem = false;
        t.wait = RETRY_DAYS;
        t.waitingSince ??= this.day;
        this.wants.set(t.id, new Set(block.tiles.map((p) => world.idx(p.x, p.y)).filter((i) => !this.stationTileIdx(i))));
        return;
      }
    }
    t.path = block;
    t.run = run;
    t.hold = hold;
    // Book the block: the train's track on every tile up to the next station, or up to the points it will wait at.
    this.book(t, 0, hold ?? block.tiles.length - 1);
    t.sharing = sharing;
    t.via = block.length < path.length;
    t.headDist = 0;
    t.state = 'running';
    this.stopWaiting(t);
    t.status = `Running to ${st.name}`;
    t.problem = false;
  }

  /** Target speed on path segment i (from tiles[i] to tiles[i + 1]). */
  private segmentSpeed(t: Train, i: number): number {
    const p = t.path!;
    let v = levelSpeed(locoById(t.locoId), t.cars, t.owner);
    if (climbs(this.world, p.tiles[i], p.tiles[i + 1])) v *= Math.min(1, CLIMB_SPEED * RATES[t.owner].climb);
    if (t.givingWay) v *= PASSING_SPEED;
    if (i > 0) v *= Math.min(1, TURN_SPEED[Math.min(2, turnSize(p.dirs[i - 1], p.dirs[i]))] * RATES[t.owner].curve);
    return v;
  }

  private rnd(): number {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let t = Math.imul(this.seed ^ (this.seed >>> 15), 1 | this.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Chance a day on the move that a train breaks down: it grows with the years since its last service, and with age. [Ours] */
  breakdownRisk(t: Train): number {
    const since = (this.day - t.serviced) / 365;
    const age = (this.day - t.boughtDay) / 365;
    return 0.0004 + 0.0022 * Math.min(4, since) + 0.0001 * Math.min(30, age);
  }

  private advance(t: Train, dt: number): void {
    const p = t.path!;
    if (this.breakdowns) {
      if (t.broken > 0) {
        t.broken -= dt;
        t.speed = 0;
        if (t.broken > 0) return;
        t.broken = 0;
        t.status = t.status.replace(/^Broken down on the way/, 'Running');
      } else if (this.rnd() < this.breakdownRisk(t) * dt && t.headDist > 1 && t.headDist < p.length - 1.5) {
        t.broken = 2 + 4 * this.rnd();
        t.status = t.status.replace(/^Running/, 'Broken down on the way');
        this.stranded.push(t);
        return;
      }
    }
    const i = segmentAt(p, t.headDist);
    let target = this.segmentSpeed(t, i);
    if (t.hold != null) {
      // Coming up to the points it must wait at: ask for the line beyond, and stop if it isn't clear.
      const left = p.cum[t.hold] - t.headDist;
      if (left < 1.5) {
        t.wait -= dt;
        if (t.wait <= 0) this.tryOn(t);
      }
    }
    const remaining = (t.hold != null ? p.cum[t.hold] : p.length) - t.headDist;
    if (t.hold != null && remaining < 0.05) {
      t.speed = 0;
      return;
    }
    if (remaining < 1.5) target = Math.min(target, Math.max(3, (target * remaining) / 1.5));
    t.speed = t.speed < target ? Math.min(target, t.speed + ACCEL * dt) : Math.max(target, t.speed - BRAKE * dt);
    t.headDist += t.speed * TILES_PER_KMH_DAY * dt;
    t.facing = p.dirs[segmentAt(p, Math.min(t.headDist, p.length))];

    // Hand back tiles the whole train has cleared.
    const tail = t.headDist - this.length(t);
    while (t.booked.length && p.cum[t.booked[0][0]] + 0.5 < tail) this.unbook(t.booked.shift()![1], t.id);
    if (t.headDist >= p.length) this.arrive(t);
  }

  private releaseAll(t: Train): void {
    for (const [, key] of t.booked) this.unbook(key, t.id);
    t.booked = [];
  }

  private arrive(t: Train): void {
    this.releaseAll(t);
    const p = t.path!;
    const end = p.tiles[p.tiles.length - 1];
    t.at = { ...end };
    t.heading = p.dirs.length ? p.dirs[p.dirs.length - 1] : t.heading;
    if (t.run) t.track = t.run.inT[p.tiles.length - 1];
    t.path = null;
    t.run = null;
    t.hold = null;
    t.speed = 0;
    t.sharing = false;
    t.givingWay = false;
    t.state = 'stopped';

    if (t.via) {
      // A station on the way: carry on if the next block is free, else wait here.
      t.via = false;
      const here = this.world.stationAt(end.x, end.y);
      t.wait = 0;
      this.tryDepart(t);
      if (t.state === 'stopped') {
        t.heading = null;
        if (!t.status.startsWith('Turning')) t.status = `Held at ${here?.name ?? 'a station'}: ${t.status.toLowerCase()}`;
      }
      return;
    }

    // What it does here depends on where it is, not on what the route says now: the route may have
    // changed since it set off.
    const st = this.world.stationAt(end.x, end.y);
    if (!st) {
      t.heading = null;
      t.wait = RETRY_DAYS;
      return;
    }
    const next = t.route[t.stop];
    const planned = next?.stationId === st.id;
    const stop: RouteStop = planned ? next : { stationId: st.id, passThrough: false, fullLoad: false, cars: null };
    if (planned) t.stop = (t.stop + 1) % t.route.length;

    if (stop.passThrough) {
      // Carry straight on without reversing; if the line ahead is busy, pull
      // up here and wait like at any other stop.
      t.wait = 0;
      this.tryDepart(t);
      if (t.state === 'stopped') {
        t.heading = null;
        if (!t.status.startsWith('Turning')) t.status = `Held at ${st.name}: ${t.status.toLowerCase()}`;
      }
      return;
    }
    this.cargo?.unload(t, st, this.day);
    if (st.shop) t.serviced = this.day;
    const type = STATION_TYPES[st.kind];
    let dwell = HANDLING_DAYS / type.loadSpeed;
    if (stop.cars && stop.cars.join() !== t.cars.join()) dwell += SWITCH_DAYS / type.switchSpeed;
    if (stop.cars) this.changeCars(t, stop.cars, st);
    this.cargo?.load(t, st, this.day);
    t.loadingFull = stop.fullLoad && t.cars.length > 0 && this.cargo !== null;
    t.lastTripDays = this.day - t.tripStart;
    t.tripStart = this.day;
    t.heading = null;
    t.wait = dwell;
    t.status = `At ${st.name}`;
    t.problem = false;
  }

  /** Swaps the train's cars at a station. Cars kept keep their cargo; cargo in cars left behind stays on the platform. */
  private changeCars(t: Train, cars: CarType[], st: Station): void {
    const old = t.cars.map((c, k) => ({ c, load: t.loads[k], used: false }));
    const loads = cars.map((c) => {
      const keep = old.find((o) => !o.used && o.c === c);
      if (!keep) return emptyLoad();
      keep.used = true;
      return keep.load;
    });
    for (const o of old) if (!o.used && o.load.amount > 0.001) this.cargo?.dropOff(st, o.c, o.load.amount);
    t.cars = [...cars];
    t.loads = loads;
  }

  /** Where each vehicle is, for drawing. A stopped train shows its locomotive only. */
  vehicles(t: Train): Vehicle[] {
    if (t.state === 'stopped' || !t.path) {
      return [{ ...standPoint(this.world, t.at.x, t.at.y, t.facing, t.track), dir: t.facing, kind: 'loco' }];
    }
    const kinds: Vehicle['kind'][] = powerOf(locoById(t.locoId)) === 'steam' ? ['loco', 'tender', ...t.cars] : ['loco', ...t.cars];
    const out: Vehicle[] = [];
    const front = kinds.length - t.cars.length; // the engine, and its tender if it has one
    kinds.forEach((kind, k) => {
      const d = t.headDist - VEHICLE_LEN / 2 - k * VEHICLE_LEN;
      if (d < 0) return; // still inside the station it left
      const p = t.path!;
      const pt = trackPoint(this.world, p.tiles, p.dirs, p.cum, t.run, d);
      out.push({ ...pt, kind, loaded: k >= front && (t.loads[k - front]?.amount ?? 0) > 0.05 });
    });
    return out;
  }

  /** The train's front, in tile units. */
  headPoint(t: Train): { x: number; y: number } {
    if (t.state === 'stopped' || !t.path) return standPoint(this.world, t.at.x, t.at.y, t.facing, t.track);
    return trackPoint(this.world, t.path.tiles, t.path.dirs, t.path.cum, t.run, Math.min(t.headDist, t.path.length));
  }

  carsSummary(cars: CarType[]): string {
    return cars.length ? cars.map((c) => CARS[c].short).join('') : 'no cars';
  }
}

/** The start of a path, up to and including the first station it passes. */
/** Can a train going in direction d wait on this square for the line beyond: does the line narrow, or another join it, on the next square? */
export function waitingPoint(world: World, x: number, y: number, d: number): boolean {
  const i = world.idx(x, y);
  if (!(world.track[i] & (1 << d)) || world.stationId[i] || !world.inBounds(x + DX[d], y + DY[d])) return false;
  const j = world.idx(x + DX[d], y + DY[d]);
  if (!world.track[j]) return false;
  if (Math.max(1, world.tracksAt(x + DX[d], y + DY[d])) < Math.max(1, world.lanes[i])) return true;
  if (world.stationId[j]) return false;
  let arms = 0;
  for (let q = 0; q < 8; q++) if (world.track[j] & (1 << q)) arms++;
  return arms >= 3;
}

/** Every place a train can wait at the points, for the signal posts. */
export function waitingPoints(world: World): { x: number; y: number; d: number; n: number }[] {
  const out: { x: number; y: number; d: number; n: number }[] = [];
  for (let y = 0; y < world.h; y++)
    for (let x = 0; x < world.w; x++) {
      const i = world.idx(x, y);
      if (!world.track[i] || world.stationId[i]) continue;
      for (let d = 0; d < 8; d++) if (waitingPoint(world, x, y, d)) out.push({ x, y, d, n: Math.max(1, world.lanes[i]) });
    }
  return out;
}

export function firstBlock(world: World, p: Path): Path {
  for (let k = 1; k < p.tiles.length - 1; k++) {
    const tile = p.tiles[k];
    if (world.stationId[world.idx(tile.x, tile.y)]) {
      return { tiles: p.tiles.slice(0, k + 1), dirs: p.dirs.slice(0, k), cum: p.cum.slice(0, k + 1), length: p.cum[k] };
    }
  }
  return p;
}

export function segmentAt(p: Path, d: number): number {
  let i = 0;
  while (i < p.dirs.length - 1 && p.cum[i + 1] <= d) i++;
  return i;
}

export function pointAt(p: Path, d: number): { x: number; y: number; dir: number } {
  if (!p.dirs.length) return { x: p.tiles[0].x + 0.5, y: p.tiles[0].y + 0.5, dir: 2 };
  const i = segmentAt(p, d);
  const a = p.tiles[i];
  const b = p.tiles[i + 1];
  const f = Math.max(0, Math.min(1, (d - p.cum[i]) / (p.cum[i + 1] - p.cum[i])));
  return { x: a.x + 0.5 + (b.x - a.x) * f, y: a.y + 0.5 + (b.y - a.y) * f, dir: p.dirs[i] };
}
