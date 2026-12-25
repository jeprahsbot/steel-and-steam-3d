// Track planning, costs, building and removal (DESIGN.md §2–3).
//
// Cost model: a piece of track joins the centres of two neighbouring tiles and
// costs half of each tile's price (×1.4 on a diagonal). Along a line every tile
// is therefore paid for once in full, whatever it is: terrain, bridge or tunnel.

import { COST, T, TERRAIN, type TerrainId } from './terrain';
import { tilesToKm } from './units';
import { RATES, priced } from './rates';
import { industryTiles, rebuildFee, rebuildSpot } from './industries';
import { MAX_LINE_TRACKS, MAX_PLATFORMS, canCrossover, isLineEnd, stationGround } from './lanes';
import {
  DX,
  DY,
  Kind,
  type Industry,
  type KindId,
  type Tile,
  World,
  dirOf,
  isDiagonal,
  opposite,
  turnSize,
} from './world';

export type BridgeType = 'wooden' | 'stone';

/** The longest bridge over open water (bay, harbour or lake), counting any river tiles in the same crossing. */
export const MAX_OPEN_WATER_SPAN = 6; // about 17 km
export type MountainMode = 'over' | 'tunnel';

export interface BuildOptions {
  bridge: BridgeType;
  mountains: MountainMode;
  /** Who builds: 0 the player (default), 1 to 3 a rival. Nobody may build on another railroad's track. */
  owner?: number;
}

/** The kind a tile has, or would get if track were built on it now. */
export function kindFor(world: World, x: number, y: number, opts: BuildOptions): KindId {
  const existing = world.kind[world.idx(x, y)] as KindId;
  if (existing !== Kind.None) return existing;
  const t = world.t(x, y);
  if (TERRAIN[t].openWater) return Kind.StoneBridge;
  if (t === T.River) return opts.bridge === 'stone' ? Kind.StoneBridge : Kind.WoodenBridge;
  if (t === T.Mountains && opts.mountains === 'tunnel') return Kind.Tunnel;
  return Kind.Plain;
}

/** Full price of one tile of track of this kind on this terrain, for one railroad. */
export function tilePrice(t: TerrainId, kind: KindId, owner = 0): number {
  const r = RATES[owner];
  switch (kind) {
    case Kind.WoodenBridge:
      return priced(COST.woodenBridge * r.bridge, owner);
    case Kind.StoneBridge:
      return priced((TERRAIN[t].openWater ? COST.openWaterBridge : COST.stoneBridge) * r.bridge, owner);
    case Kind.Tunnel:
      return priced(COST.tunnel * r.tunnel, owner);
    default:
      return priced(TERRAIN[t].cost * r.track, owner);
  }
}

export function segmentCost(
  world: World,
  ax: number,
  ay: number,
  ka: KindId,
  bx: number,
  by: number,
  kb: KindId,
  dir: number,
  owner = 0,
): number {
  const half = (tilePrice(world.t(ax, ay), ka, owner) + tilePrice(world.t(bx, by), kb, owner)) / 2;
  return Math.round(half * (isDiagonal(dir) ? COST.diagonalFactor : 1));
}

/** A steep grade: the track climbs or drops a height step. Tunnels stay level. */
export function isSteep(
  world: World,
  ax: number,
  ay: number,
  ka: KindId,
  bx: number,
  by: number,
  kb: KindId,
): boolean {
  if (ka === Kind.Tunnel || kb === Kind.Tunnel) return false;
  return TERRAIN[world.t(ax, ay)].level !== TERRAIN[world.t(bx, by)].level;
}

/**
 * The directions of an 8-way path from a to b: diagonal steps plus straight
 * steps. When the previous piece ran straight, the straight part comes first so
 * the line carries on smoothly; otherwise the diagonal part comes first.
 */
export function stepDirs(ax: number, ay: number, bx: number, by: number, straightFirst: boolean): number[] {
  const dx = bx - ax;
  const dy = by - ay;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const diagN = Math.min(adx, ady);
  const straightN = Math.max(adx, ady) - diagN;
  const diag = diagN > 0 ? dirOf(Math.sign(dx), Math.sign(dy)) : -1;
  const straight = straightN > 0 ? (adx > ady ? dirOf(Math.sign(dx), 0) : dirOf(0, Math.sign(dy))) : -1;
  const ds: number[] = Array(diagN).fill(diag);
  const ss: number[] = Array(straightN).fill(straight);
  return straightFirst ? [...ss, ...ds] : [...ds, ...ss];
}

/** Share of its top speed a train keeps through a turn of 0, 45 or 90 degrees, and up a steep grade (DESIGN.md §2). */
export const TURN_SPEED = [1, 0.85, 0.6];
export const CLIMB_SPEED = 0.5;

/**
 * The share of top speed trains will reach on each step of a plan: bends slow them, and a
 * steep grade halves their speed going up it (either way, since trains run both ways).
 */
export function stepSpeeds(plan: Plan, prevDir: number | null): number[] {
  let prev = prevDir;
  return plan.steps.map((s) => {
    let f = prev === null ? 1 : TURN_SPEED[Math.min(2, turnSize(prev, s.dir))];
    if (s.steep) f = Math.min(f, CLIMB_SPEED);
    prev = s.dir;
    return f;
  });
}

export interface Step {
  x: number;
  y: number;
  dir: number;
  nx: number;
  ny: number;
  kindA: KindId;
  kindB: KindId;
  cost: number;
  existing: boolean;
  steep: boolean;
}

export interface Plan {
  owner?: number;
  from: Tile;
  to: Tile;
  steps: Step[];
  /** Cost of the new track only. */
  total: number;
  /** Why it can't be built, or null. */
  blocked: string | null;
  blockedAt: Tile | null;
  newSegments: number;
  bridgeTiles: number;
  /** New bridge tiles over bay, harbour or lake (always stone). */
  openWaterTiles: number;
  tunnelTiles: number;
  steep: number;
  sharpCurve: boolean;
  /** The line leaves existing track by a turn of more than 90°: trains can take it only at a station. */
  sharpStart?: boolean;
  /** Industries in the way, rebuilt nearby for a fee (included in total). */
  moves: Move[];
  /** Tracks picked where the plan starts from, or runs into, the end of a double line (lanes.ts, isLineEnd). */
  fromTrack?: number;
  toTrack?: number;
}

/** An industry to be rebuilt out of the way, and where. */
export interface Move {
  ind: Industry;
  to: Tile;
  fee: number;
}

/**
 * Finds where each industry in the way gets rebuilt, avoiding the given tiles and each
 * other. Returns the moves, or the name of one that has no room.
 */
export function planMoves(world: World, inds: Industry[], avoid: Set<number>): { moves: Move[]; noRoom: string | null } {
  const taken = new Set(avoid);
  const moves: Move[] = [];
  for (const ind of inds) {
    const to = rebuildSpot(world, ind, taken);
    if (!to) return { moves, noRoom: ind.name };
    for (const i of industryTiles(world, { ...ind, x: to.x, y: to.y })) taken.add(i);
    moves.push({ ind, to, fee: rebuildFee(ind) });
  }
  return { moves, noRoom: null };
}

/** Rebuilds industries where planMoves said. Returns the tiles to redraw. */
export function applyMoves(world: World, moves: Move[]): Tile[] {
  const tiles: Tile[] = [];
  for (const m of moves) {
    for (const i of industryTiles(world, m.ind)) tiles.push({ x: i % world.w, y: Math.floor(i / world.w) });
    world.moveIndustry(m.ind, m.to.x, m.to.y);
    for (const i of industryTiles(world, m.ind)) tiles.push({ x: i % world.w, y: Math.floor(i / world.w) });
  }
  return tiles;
}

/**
 * Plans track from one tile to another. There are two shapes of 8-way line
 * (diagonal part first, or straight part first); this tries both and returns
 * the one that can be built and costs less. On a tie it keeps the shape that
 * carries on most smoothly from the previous piece.
 */
export function planPath(
  world: World,
  from: Tile,
  to: Tile,
  opts: BuildOptions,
  prevDir: number | null = null,
  /** Marks a shape of line to avoid where the other shape will do (one no train could turn onto). */
  worse?: (p: Plan) => boolean,
): Plan {
  const straightFirst = prevDir !== null && !isDiagonal(prevDir);
  const preferred = planShape(world, from, to, opts, prevDir, straightFirst);
  const other = planShape(world, from, to, opts, prevDir, !straightFirst);
  if (!!preferred.blocked !== !!other.blocked) return preferred.blocked ? other : preferred;
  if (!preferred.blocked && !!preferred.sharpStart !== !!other.sharpStart) return preferred.sharpStart ? other : preferred;
  if (!preferred.blocked && worse && worse(preferred) !== worse(other)) return worse(preferred) ? other : preferred;
  return other.total < preferred.total ? other : preferred;
}

function planShape(
  world: World,
  from: Tile,
  to: Tile,
  opts: BuildOptions,
  prevDir: number | null,
  straightFirst: boolean,
): Plan {
  const plan: Plan = {
    from,
    to,
    owner: opts.owner ?? 0,
    steps: [],
    total: 0,
    blocked: null,
    blockedAt: null,
    newSegments: 0,
    bridgeTiles: 0,
    openWaterTiles: 0,
    tunnelTiles: 0,
    steep: 0,
    sharpCurve: false,
    moves: [],
  };
  if (!world.inBounds(from.x, from.y)) {
    plan.blocked = 'Off the edge of the map';
    return plan;
  }
  if (TERRAIN[world.t(from.x, from.y)].openWater) {
    plan.blocked = 'Start the line on land';
    plan.blockedAt = from;
    return plan;
  }
  const me = opts.owner ?? 0;
  if (world.foreign(world.idx(from.x, from.y), me)) {
    plan.blocked = "That's another railroad's track";
    plan.blockedAt = from;
    return plan;
  }
  const inWay: Industry[] = [];
  const startInd = world.industryAt(from.x, from.y);
  if (startInd) inWay.push(startInd);

  const dirs = stepDirs(from.x, from.y, to.x, to.y, straightFirst);
  const newTiles = new Set<number>();
  let x = from.x;
  let y = from.y;
  let prev = prevDir;
  let waterRun = 0;
  let runHasOpen = false;

  for (const d of dirs) {
    const nx = x + DX[d];
    const ny = y + DY[d];
    if (!world.inBounds(nx, ny)) {
      plan.blocked = 'Off the edge of the map';
      break;
    }
    if (world.foreign(world.idx(nx, ny), me)) {
      plan.blocked = "Another railroad's track is in the way: no crossing it";
      plan.blockedAt = { x: nx, y: ny };
      break;
    }
    const ind = world.industryAt(nx, ny);
    if (ind && !inWay.includes(ind)) inWay.push(ind);
    const ter = TERRAIN[world.t(nx, ny)];
    if (ter.water) {
      waterRun++;
      runHasOpen ||= ter.openWater;
    } else {
      waterRun = 0;
      runHasOpen = false;
    }
    if (runHasOpen && waterRun > MAX_OPEN_WATER_SPAN) {
      plan.blocked = `A bridge over open water can span at most ${MAX_OPEN_WATER_SPAN} squares (about ${Math.round(tilesToKm(MAX_OPEN_WATER_SPAN))} km)`;
      plan.blockedAt = { x: nx, y: ny };
      break;
    }
    // Slipping between two water tiles that touch at a corner would cross the water without a bridge.
    // A step that starts or ends on water is on a bridge already, so it's fine.
    const bridged = TERRAIN[world.t(x, y)].water || ter.water;
    if (isDiagonal(d) && !bridged && TERRAIN[world.t(nx, y)].water && TERRAIN[world.t(x, ny)].water) {
      plan.blocked = "Can't slip diagonally between water tiles: cross the water straight on";
      plan.blockedAt = { x: nx, y: ny };
      break;
    }

    const existing = world.hasSegment(x, y, d);
    // Trains turn at most 90° on a square, except at a station, where they can run round (pathfind.ts).
    if (!existing && !world.stationId[world.idx(x, y)]) {
      const mask = world.track[world.idx(x, y)];
      const arms = [0, 1, 2, 3, 4, 5, 6, 7].filter((a) => mask & (1 << a));
      if (prev !== null && turnSize(prev, d) > 2) {
        plan.blocked = 'Too sharp a turn: no train could take it. Curve round more gently';
        plan.blockedAt = { x: nx, y: ny };
        break;
      }
      // Leaving existing track that sharply is allowed (a station may be meant for that square), but the
      // other shape of line is tried first, and the player is told.
      if (prev === null && arms.length > 0 && !arms.some((a) => turnSize(opposite(a), d) <= 2)) plan.sharpStart = true;
    }
    const kindA = kindFor(world, x, y, opts);
    const kindB = kindFor(world, nx, ny, opts);
    const steep = isSteep(world, x, y, kindA, nx, ny, kindB);
    const cost = existing ? 0 : segmentCost(world, x, y, kindA, nx, ny, kindB, d, opts.owner ?? 0);
    if (prev !== null && turnSize(prev, d) >= 2) plan.sharpCurve = true;

    plan.steps.push({ x, y, dir: d, nx, ny, kindA, kindB, cost, existing, steep });
    if (!existing) {
      plan.newSegments++;
      plan.total += cost;
      if (steep) plan.steep++;
      for (const [tx, ty, k] of [
        [x, y, kindA],
        [nx, ny, kindB],
      ] as const) {
        const i = world.idx(tx, ty);
        if (world.track[i] === 0 && !newTiles.has(i)) {
          newTiles.add(i);
          if (TERRAIN[world.t(tx, ty)].openWater) plan.openWaterTiles++;
          else if (k === Kind.WoodenBridge || k === Kind.StoneBridge) plan.bridgeTiles++;
          if (k === Kind.Tunnel) plan.tunnelTiles++;
        }
      }
    }
    prev = d;
    x = nx;
    y = ny;
  }
  // A line can't stop part-way across open water: the bridge has to land somewhere.
  if (!plan.blocked && plan.steps.length && TERRAIN[world.t(x, y)].openWater) {
    plan.blocked = 'Carry the bridge on to land';
    plan.blockedAt = { x, y };
  }
  // Industries in the way are rebuilt nearby, off the line.
  if (!plan.blocked && inWay.length) {
    const line = new Set<number>([world.idx(from.x, from.y)]);
    for (const st of plan.steps) line.add(world.idx(st.nx, st.ny));
    const { moves, noRoom } = planMoves(world, inWay, line);
    if (noRoom) {
      const ind = inWay.find((i) => i.name === noRoom)!;
      plan.blocked = `No room nearby to rebuild ${noRoom}: run the line beside it`;
      plan.blockedAt = { x: ind.x, y: ind.y };
    } else {
      plan.moves = moves;
      for (const m of moves) plan.total += m.fee;
    }
  }
  return plan;
}

/** What the squares of a plan held before it was built, to undo it. */
export interface Undo {
  cells: { i: number; v: number[] }[];
}
const LAYERS = ['track', 'kind', 'lanes', 'crossover', 'single', 'join', 'owner'] as const;

/** Remembers a plan's squares. Null if it moves an industry: that can't be undone. */
export function rememberPlan(world: World, plan: Plan): Undo | null {
  if (plan.moves.length) return null;
  const seen = new Set<number>();
  for (const s of plan.steps) seen.add(world.idx(s.x, s.y)).add(world.idx(s.nx, s.ny));
  return { cells: [...seen].map((i) => ({ i, v: [...LAYERS.map((l) => world[l][i]), world.stationId[i]] })) };
}

/** True if the squares are still as building the plan left them: nothing added, removed or washed away since. */
export function untouched(world: World, after: Undo): boolean {
  return after.cells.every(({ i, v }) => LAYERS.every((l, k) => world[l][i] === v[k]) && world.stationId[i] === v[LAYERS.length]);
}

export function undoPlan(world: World, u: Undo): Tile[] {
  for (const { i, v } of u.cells) LAYERS.forEach((l, k) => (world[l][i] = v[k]));
  return u.cells.map(({ i }) => ({ x: i % world.w, y: Math.floor(i / world.w) }));
}

/** Builds a plan that isn't blocked. Returns what it cost and the tiles that changed. */
export function buildPlan(world: World, plan: Plan): { cost: number; tiles: Tile[] } {
  if (plan.blocked) return { cost: 0, tiles: [] };
  const tiles: Tile[] = applyMoves(world, plan.moves);
  for (const s of plan.steps) {
    if (s.existing) continue;
    const a = world.idx(s.x, s.y);
    const b = world.idx(s.nx, s.ny);
    if (world.kind[a] === Kind.None) world.kind[a] = s.kindA;
    if (world.kind[b] === Kind.None) world.kind[b] = s.kindB;
    // Single track laid on from the end of double track joins only the track on its side;
    // the others end there at buffer stops. [Owner, 2026-12-23]
    for (const [i, d, pick] of [[a, s.dir, s === plan.steps[0] ? plan.fromTrack : undefined], [b, opposite(s.dir), s === plan.steps[plan.steps.length - 1] ? plan.toTrack : undefined]] as const) {
      if (world.stationId[i] || world.tracksAt(i % world.w, Math.floor(i / world.w)) < 2 || world.track[i] & (1 << d)) continue;
      if (pick !== undefined && isLineEnd(world, i % world.w, Math.floor(i / world.w))) world.join[i] = pick + 1;
      world.single[i] |= 1 << d;
    }
    world.track[a] |= 1 << s.dir;
    world.track[b] |= 1 << opposite(s.dir);
    world.owner[a] = world.owner[b] = plan.owner ?? 0;
    // A branch off a straight stretch of double track joins the track on its side; a junction
    // anywhere else is single track (a station keeps its platforms).
    for (const i of [a, b]) junctionCheck(world, i);
    tiles.push({ x: s.x, y: s.y }, { x: s.nx, y: s.ny });
  }
  return { cost: plan.total, tiles };
}

function junctionCheck(world: World, i: number): void {
  if (world.stationId[i] || world.lanes[i] <= 1) return;
  let n = 0;
  for (let d = 0; d < 8; d++) if (world.track[i] & (1 << d)) n++;
  if (n > 2) {
    world.crossover[i] = 0;
    const m = world.track[i];
    const straight = [0, 1, 2, 3].some((d) => m & (1 << d) && m & (1 << (d + 4)));
    if (!straight) {
      world.lanes[i] = 1;
      world.single[i] = world.join[i] = 0;
    }
  }
}

// ---------- parallel tracks (DESIGN.md §2, §5) ----------

/** Each extra parallel track costs this share of the first. [Ours] */
export const EXTRA_TRACK_RATE = 0.6;
/** A crossover between parallel tracks. [Ours] */
export const CROSSOVER_COST = 5_000;

/** Price of one more track on a tile that has track: a share of the first track's price. */
export function extraTrackPrice(world: World, x: number, y: number): number {
  const i = world.idx(x, y);
  const mask = world.track[i];
  let diag = false;
  for (let d = 1; d < 8; d += 2) if (mask & (1 << d)) diag = true;
  const base = tilePrice(world.t(x, y), world.kind[i] as KindId, world.owner[i]) * (diag ? COST.diagonalFactor : 1);
  return Math.round(base * EXTRA_TRACK_RATE);
}

/** Most tracks a tile can hold: 3 on a line, the station's limit on a station. Junctions stay single, except branches off a straight line. */
export function maxTracks(world: World, x: number, y: number): number {
  const i = world.idx(x, y);
  const st = world.stationAt(x, y);
  if (st) return MAX_PLATFORMS[st.kind];
  let n = 0;
  for (let d = 0; d < 8; d++) if (world.track[i] & (1 << d)) n++;
  const m = world.track[i];
  const straight = [0, 1, 2, 3].some((d) => m & (1 << d) && m & (1 << (d + 4)));
  return n > 2 && !straight ? 1 : MAX_LINE_TRACKS;
}

/** The shortest way along existing track from one tile to another, or null. */
export function trackRoute(world: World, from: Tile, to: Tile): Tile[] | null {
  if (!world.inBounds(from.x, from.y) || !world.inBounds(to.x, to.y)) return null;
  const a = world.idx(from.x, from.y);
  const b = world.idx(to.x, to.y);
  if (!world.track[a] || !world.track[b]) return null;
  const prev = new Map<number, number>([[a, -1]]);
  const queue = [a];
  for (let q = 0; q < queue.length && !prev.has(b); q++) {
    const i = queue[q];
    const x = i % world.w;
    const y = Math.floor(i / world.w);
    for (let d = 0; d < 8; d++) {
      if (!(world.track[i] & (1 << d))) continue;
      const j = world.idx(x + DX[d], y + DY[d]);
      if (prev.has(j)) continue;
      prev.set(j, i);
      queue.push(j);
    }
  }
  if (!prev.has(b)) return null;
  const out: Tile[] = [];
  for (let i = b; i !== -1; i = prev.get(i)!) out.push({ x: i % world.w, y: Math.floor(i / world.w) });
  return out.reverse();
}

export interface DoublePlan {
  /** The stretch of line, end to end. */
  route: Tile[];
  /** Tiles that get one more track. */
  adds: Tile[];
  /** Tiles left as they are: already at their limit, or a junction. */
  skipped: number;
  total: number;
  blocked: string | null;
  /** Industries rebuilt to make room for a station's wider platforms. */
  moves: Move[];
}

/**
 * Lays one more track beside an existing line, from one tile to another along it: double
 * track, then triple. A station on the way gets one more platform track, up to its limit.
 */
export function planDouble(world: World, from: Tile, to: Tile): DoublePlan {
  const plan: DoublePlan = { route: [], adds: [], skipped: 0, total: 0, blocked: null, moves: [] };
  const route = trackRoute(world, from, to);
  if (!route) {
    plan.blocked = 'Drag along a line you have built';
    return plan;
  }
  plan.route = route;
  const inWay: Industry[] = [];
  const keep = new Set<number>();
  for (let r = 0; r < route.length; r++) {
    const t = route[r];
    const i = world.idx(t.x, t.y);
    keep.add(i);
    const widen = singleHalvesOn(world, route, r);
    if (widen) {
      // The single half the drag runs along gets the line's other tracks.
      plan.adds.push(t);
      plan.total += extraTrackPrice(world, t.x, t.y);
      continue;
    }
    if (world.tracksAt(t.x, t.y) >= maxTracks(world, t.x, t.y)) {
      plan.skipped++;
      continue;
    }
    plan.adds.push(t);
    plan.total += extraTrackPrice(world, t.x, t.y);
    const st = world.stationAt(t.x, t.y);
    if (st) {
      // Wider platforms need their ground clear of industries.
      const was = world.lanes[i];
      world.lanes[i] = world.tracksAt(t.x, t.y) + 1;
      for (const g of stationGround(world, st)) {
        const ind = world.industryAt(g.x, g.y);
        if (ind && !inWay.includes(ind)) inWay.push(ind);
      }
      world.lanes[i] = was;
    }
  }
  if (!plan.adds.length) {
    plan.blocked = route.length < 2 ? 'Drag along the line to double it' : 'This stretch already has as many tracks as it can take';
    return plan;
  }
  if (inWay.length) {
    const { moves, noRoom } = planMoves(world, inWay, keep);
    if (noRoom) {
      plan.blocked = `No room nearby to rebuild ${noRoom}`;
      return plan;
    }
    plan.moves = moves;
    for (const m of moves) plan.total += m.fee;
  }
  return plan;
}

export function buildDouble(world: World, plan: DoublePlan): { cost: number; tiles: Tile[] } {
  if (plan.blocked) return { cost: 0, tiles: [] };
  const tiles = applyMoves(world, plan.moves);
  for (const t of plan.adds) {
    const i = world.idx(t.x, t.y);
    const r = plan.route.findIndex((q) => q.x === t.x && q.y === t.y);
    const widen = singleHalvesOn(world, plan.route, r);
    if (widen) {
      world.single[i] &= ~widen;
      world.join[i] = 0;
    }
    else world.lanes[i] = world.tracksAt(t.x, t.y) + 1;
    tiles.push(t);
    for (let d = 0; d < 8; d++) if (world.track[i] & (1 << d)) tiles.push({ x: t.x + DX[d], y: t.y + DY[d] });
  }
  return { cost: plan.total, tiles };
}

/** Single halves of route[r] that the route runs along (as direction bits), or 0. */
function singleHalvesOn(world: World, route: Tile[], r: number): number {
  const t = route[r];
  const single = world.single[world.idx(t.x, t.y)];
  if (!single) return 0;
  let m = 0;
  for (const q of [route[r - 1], route[r + 1]]) {
    if (!q) continue;
    for (let d = 0; d < 8; d++) if (t.x + DX[d] === q.x && t.y + DY[d] === q.y) m |= 1 << d;
  }
  return m & single;
}

/** Puts a crossover on (or takes it off) a straight tile of double or triple track. */
export function checkCrossover(world: World, x: number, y: number): { ok: true; cost: number; remove: boolean } | { ok: false; reason: string } {
  if (!world.inBounds(x, y)) return { ok: false, reason: 'Off the map' };
  const i = world.idx(x, y);
  if (world.crossover[i]) return { ok: true, cost: 0, remove: true };
  if (!canCrossover(world, x, y)) return { ok: false, reason: 'A crossover goes on a straight stretch of double or triple track' };
  return { ok: true, cost: priced(CROSSOVER_COST), remove: false };
}

export function toggleCrossover(world: World, x: number, y: number): number {
  const c = checkCrossover(world, x, y);
  if (!c.ok) throw new Error(c.reason);
  world.crossover[world.idx(x, y)] = c.remove ? 0 : 1;
  return c.cost;
}

/** What removing all track on a tile would refund. */
export function removalRefund(world: World, x: number, y: number): number {
  const i = world.idx(x, y);
  if (world.tracksAt(x, y) > 1) return Math.round(extraTrackPrice(world, x, y) * COST.refundRate);
  const mask = world.track[i];
  let sum = 0;
  for (let d = 0; d < 8; d++) {
    if (!(mask & (1 << d))) continue;
    const nx = x + DX[d];
    const ny = y + DY[d];
    sum += segmentCost(world, x, y, world.kind[i] as KindId, nx, ny, world.kind[world.idx(nx, ny)] as KindId, d, world.owner[i]);
  }
  return Math.round(sum * COST.refundRate);
}

/** Removes every piece of track touching a tile. */
export function removeAt(world: World, x: number, y: number): { refund: number; tiles: Tile[] } {
  const refund = removalRefund(world, x, y);
  const i = world.idx(x, y);
  // Parallel tracks come up one at a time.
  if (world.tracksAt(x, y) > 1) {
    world.lanes[i] = world.tracksAt(x, y) - 1;
    if (world.lanes[i] < 2) world.crossover[i] = world.single[i] = world.join[i] = 0;
    const tiles: Tile[] = [{ x, y }];
    for (let d = 0; d < 8; d++) if (world.track[i] & (1 << d)) tiles.push({ x: x + DX[d], y: y + DY[d] });
    return { refund, tiles };
  }
  const mask = world.track[i];
  const tiles: Tile[] = [{ x, y }];
  for (let d = 0; d < 8; d++) {
    if (!(mask & (1 << d))) continue;
    const nx = x + DX[d];
    const ny = y + DY[d];
    const j = world.idx(nx, ny);
    world.track[j] &= ~(1 << opposite(d));
    world.single[j] &= ~(1 << opposite(d));
    if (!world.single[j]) world.join[j] = 0;
    else if (!(world.track[j] & ~world.single[j])) {
      // Only the single track carried on is left: its square is single track too.
      world.lanes[j] = 1;
      world.single[j] = world.join[j] = 0;
    }
    if (world.track[j] === 0) {
      world.kind[j] = Kind.None;
      world.lanes[j] = 0;
      world.crossover[j] = 0;
    } else junctionCheck(world, j);
    tiles.push({ x: nx, y: ny });
  }
  world.track[i] = 0;
  world.kind[i] = Kind.None;
  world.lanes[i] = 0;
  world.crossover[i] = 0;
  world.single[i] = 0;
  world.join[i] = 0;
  return { refund, tiles };
}
