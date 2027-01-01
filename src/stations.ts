import { SCALE } from './units';
// Stations (DESIGN.md §5): a depot serves a whole town and can be upgraded to a station and
// a terminal; an annex serves one outlying industry. Where you build decides which it is.

import { INDUSTRY } from './cargo';
import { priced } from './rates';
import { MAX_LINE_TRACKS, MAX_PLATFORMS, axisNormal, platformOffset, stationAxis, stationGround } from './lanes';
import { TERRAIN } from './terrain';
import { applyMoves, buildPlan, planMoves, planPath, type Move, type Plan } from './track';
import { townNear } from './towns';
import { DX, DY, Kind, World, ownerOf, type City, type Industry, type Station, type StationKind, type Tile } from './world';

export interface StationInfo {
  name: string;
  /** Price to build it, or to upgrade to it from the size below. */
  cost: number;
  rank: number;
  /** Extra pay for passengers and mail it sends or receives (DESIGN.md §5). */
  passengerBonus: number;
  mailBonus: number;
  /** How much faster cargo is loaded and unloaded, and cars changed. */
  loadSpeed: number;
  switchSpeed: number;
}

export const STATION_TYPES: Record<StationKind, StationInfo> = {
  annex: { name: 'Annex', cost: 25_000, rank: 0, passengerBonus: 0, mailBonus: 0, loadSpeed: 1, switchSpeed: 1 },
  depot: { name: 'Depot', cost: 50_000, rank: 1, passengerBonus: 0, mailBonus: 0, loadSpeed: 1, switchSpeed: 1 },
  station: { name: 'Station', cost: 100_000, rank: 2, passengerBonus: 0.25, mailBonus: 0.25, loadSpeed: 1.25, switchSpeed: 1.5 },
  terminal: { name: 'Terminal', cost: 150_000, rank: 3, passengerBonus: 0.5, mailBonus: 0.25, loadSpeed: 1.5, switchSpeed: 1.75 },
};
/** What a railroad pays for a station, or for the upgrade to it. */
export const stationPrice = (kind: StationKind, owner = 0): number => priced(STATION_TYPES[kind].cost, owner);

/** What each kind upgrades to. */
export const UPGRADE: Partial<Record<StationKind, StationKind>> = { depot: 'station', station: 'terminal' };

/** Stations must be at least this many tiles apart (in any direction). */
export const STATION_SPACING = 3 * SCALE;
/** Least gap to another railroad's station, in squares. [Ours] */
export const RIVAL_SPACING = 3;
/** A depot goes on or within this many squares of town land (about 5.6 km). */
export const DEPOT_REACH = SCALE;
export const STATION_REFUND_RATE = 0.3;
/** An annex must be within this many tiles of its industry. */
export const ANNEX_REACH = 2 * SCALE;

/** What a station built here would serve. */
export type Site = { kind: 'depot'; town: City } | { kind: 'annex'; industry: Industry };

export function siteAt(world: World, x: number, y: number): Site | null {
  const town = townNear(world, x, y, DEPOT_REACH);
  if (town) return { kind: 'depot', town };
  let best: Industry | null = null;
  let bestD = Infinity;
  for (const ind of world.industries) {
    if (ind.town) continue;
    const d = Math.max(Math.abs(ind.x - x), Math.abs(ind.y - y));
    if (d <= ANNEX_REACH && d < bestD) {
      best = ind;
      bestD = d;
    }
  }
  return best ? { kind: 'annex', industry: best } : null;
}

/**
 * A station can go down before the line reaches it: on a tile without track it comes
 * with a short straight piece (one tile either side), the cheapest way that needs no
 * bridge or tunnel. The player then lays track to either end.
 */
/** The four ways a station on open ground can lie, and their names. */
export const STATION_AXES = [[1, 0], [1, 1], [0, 1], [1, -1]] as const;
export const STATION_AXIS_NAMES = ['east to west', 'north-west to south-east', 'north to south', 'north-east to south-west'];
export function stubTrack(world: World, x: number, y: number, owner = 0, axis: number | null = null): Plan | null {
  let best: Plan | null = null;
  for (const [dx, dy] of axis === null ? STATION_AXES : [STATION_AXES[axis]]) {
    const a = { x: x - dx, y: y - dy };
    const b = { x: x + dx, y: y + dy };
    if (!world.inBounds(a.x, a.y) || !world.inBounds(b.x, b.y)) continue;
    const plan = planPath(world, a, b, { bridge: 'stone', mountains: 'over', owner });
    if (plan.blocked || plan.bridgeTiles || plan.tunnelTiles || plan.openWaterTiles || plan.steep) continue;
    if (!plan.steps.some((st) => st.x === x && st.y === y) && !(plan.from.x === x && plan.from.y === y)) continue;
    if (!best || plan.total < best.total) best = plan;
  }
  return best;
}

export type StationCheck =
  | { ok: true; cost: number; site: Site; track: Plan | null; moves: Move[] }
  | { ok: false; reason: string };

export function checkStation(world: World, x: number, y: number, owner = 0, axis: number | null = null): StationCheck {
  if (!world.inBounds(x, y)) return { ok: false, reason: 'Off the map' };
  const existing = world.stationAt(x, y);
  if (existing) return { ok: false, reason: `${existing.name} is already here` };
  const i = world.idx(x, y);
  if (world.foreign(i, owner)) return { ok: false, reason: "That's another railroad's track" };
  let track: Plan | null = null;
  if (!world.track[i]) {
    track = stubTrack(world, x, y, owner, axis);
    if (!track) return { ok: false, reason: axis === null ? 'No room for a straight piece of track here' : 'No room for the station facing this way. Press R to turn it' };
  }
  if (world.kind[i] === Kind.WoodenBridge || world.kind[i] === Kind.StoneBridge)
    return { ok: false, reason: "Stations can't go on a bridge" };
  if (world.kind[i] === Kind.Tunnel) return { ok: false, reason: "Stations can't go in a tunnel" };
  const site = siteAt(world, x, y);
  if (site?.kind === 'annex' && world.industryId[i] === site.industry.id) return { ok: false, reason: `The annex goes beside ${site.industry.name}, not on it` };
  if (!site) return { ok: false, reason: 'A depot goes in or beside a town; an annex next to a mine, farm, camp or well' };
  if (site.kind === 'depot') {
    const has = world.stations.find((s) => s.town === site.town.name && ownerOf(s) === owner);
    if (has) return { ok: false, reason: `${site.town.name} already has your depot (${has.name})` };
  } else {
    const has = world.stations.find((s) => s.industryId === site.industry.id && ownerOf(s) === owner);
    if (has) return { ok: false, reason: `${site.industry.name} already has your annex` };
  }
  for (const s of world.stations) {
    // Your own stations keep their spacing; another railroad's only need a little room. [Ours]
    const gap = ownerOf(s) === owner ? STATION_SPACING : RIVAL_SPACING;
    if (Math.max(Math.abs(s.x - x), Math.abs(s.y - y)) < gap)
      return { ok: false, reason: ownerOf(s) === owner ? `Too close to ${s.name}` : `Too close to another railroad's station (${s.name})` };
  }
  // The building and platforms need their ground clear: industries there are rebuilt nearby.
  let extra = 0;
  if (track) for (const st of track.steps) if (st.x === x && st.y === y) extra |= 1 << st.dir;
  if (track) for (const st of track.steps) if (st.nx === x && st.ny === y) extra |= 1 << ((st.dir + 4) & 7);
  const ground = groundMoves(world, { x, y, kind: site.kind, industryId: site.kind === 'annex' ? site.industry.id : null }, extra, 1, track);
  if (typeof ground === 'string') return { ok: false, reason: ground };
  return { ok: true, cost: stationPrice(site.kind, owner) + (track?.total ?? 0) + ground.reduce((a, m) => a + m.fee, 0), site, track, moves: ground };
}

/**
 * Industries standing where a station's platforms and building would go, with where each is
 * rebuilt; or why it can't be done. `extraMask` is track the station tile will get, `tracks`
 * how many platform tracks it will have. An annex never moves its own industry.
 */
export function groundMoves(
  world: World,
  st: Pick<Station, 'x' | 'y' | 'kind' | 'industryId'>,
  extraMask: number,
  tracks: number,
  plan: Plan | null = null,
): Move[] | string {
  const i = world.idx(st.x, st.y);
  const [mask, lanes] = [world.track[i], world.lanes[i]];
  world.track[i] |= extraMask;
  world.lanes[i] = tracks;
  const ground = stationGround(world, { ...st, id: 0, name: '', town: null } as Station);
  // Platforms, their tracks (out to the buffer stops either end) and the building all stand on dry land. [Owner, 2027-01-01]
  let wet = ground.some((g) => TERRAIN[world.t(g.x, g.y)].water);
  const d = stationAxis(world.track[i]);
  const [nx, ny] = axisNormal(d);
  const len = Math.hypot(DX[d], DY[d]);
  for (let w = 0; w < tracks && !wet; w++) {
    const o = platformOffset(w, tracks);
    for (const along of [-1, -0.5, 0, 0.5, 1]) {
      const [px, py] = [Math.floor(st.x + 0.5 + (DX[d] / len) * along * len + nx * o), Math.floor(st.y + 0.5 + (DY[d] / len) * along * len + ny * o)];
      if (world.inBounds(px, py) && TERRAIN[world.t(px, py)].water) wet = true;
    }
  }
  world.track[i] = mask;
  world.lanes[i] = lanes;
  if (wet && tracks > 1) return tracks > lanes && lanes > 0 && world.stationId[i] ? 'No room: the extra platform tracks would stand in the water' : 'No room: the platforms would stand in the water';
  const inWay: Industry[] = [];
  for (const g of ground) {
    const ind = world.industryAt(g.x, g.y);
    if (ind && ind.id !== st.industryId && !inWay.includes(ind) && !plan?.moves.some((m) => m.ind === ind)) inWay.push(ind);
  }
  if (!inWay.length) return [];
  const avoid = new Set<number>([i, ...ground.map((g) => world.idx(g.x, g.y))]);
  if (plan) for (const s of plan.steps) avoid.add(world.idx(s.nx, s.ny));
  const { moves, noRoom } = planMoves(world, inWay, avoid);
  return noRoom ? `No room nearby to rebuild ${noRoom} out of the station's way` : moves;
}

/** Where a click on an outlying industry puts its annex: the nearest square beside it that will do. Any other tile is returned as it is. */
export function annexSpot(world: World, x: number, y: number, owner = 0): Tile {
  const ind = world.inBounds(x, y) ? world.industryAt(x, y) : undefined;
  if (!ind || ind.town) return { x, y };
  let best: Tile = { x, y };
  let bestD = Infinity;
  for (let ty = ind.y - 3; ty <= ind.y + 4; ty++)
    for (let tx = ind.x - 3; tx <= ind.x + 4; tx++) {
      if (!world.inBounds(tx, ty)) continue;
      // Beside track already laid there is best; otherwise the side that was clicked.
      const d = Math.hypot(tx - ind.x - 0.5, ty - ind.y - 0.5) + 0.2 * Math.hypot(tx - x, ty - y) - (world.track[world.idx(tx, ty)] ? 3 : 0);
      if (d >= bestD) continue;
      const c = checkStation(world, tx, ty, owner);
      if (!c.ok || c.site.kind !== 'annex' || c.site.industry !== ind) continue;
      best = { x: tx, y: ty };
      bestD = d;
    }
  return best;
}

/** Builds a depot or annex. Throws if checkStation says no. */
export function buildStation(world: World, x: number, y: number, owner = 0, axis: number | null = null): { station: Station; cost: number; tiles: Tile[] } {
  const check = checkStation(world, x, y, owner, axis);
  if (!check.ok) throw new Error(check.reason);
  const { site } = check;
  const tiles = check.track ? buildPlan(world, check.track).tiles : [];
  tiles.push(...applyMoves(world, check.moves));
  const station: Station = {
    id: world.nextStationId++,
    name: site.kind === 'depot' ? site.town.name : site.industry.name,
    x,
    y,
    kind: site.kind,
    town: site.kind === 'depot' ? site.town.name : null,
    industryId: site.kind === 'annex' ? site.industry.id : null,
    owner,
  };
  world.stations.push(station);
  const i = world.idx(x, y);
  world.stationId[i] = station.id;
  world.owner[i] = owner;
  // A station on double or triple track keeps as many as its level allows.
  world.lanes[i] = Math.min(Math.max(1, world.lanes[i]), MAX_PLATFORMS[station.kind]);
  world.crossover[i] = 0;
  world.single[i] = 0;
  world.join[i] = 0;
  return { station, cost: check.cost, tiles };
}

export type UpgradeCheck = { ok: true; to: StationKind; cost: number; moves: Move[] } | { ok: false; reason: string };

/** An upgrade also lays every platform track the new level allows (DESIGN.md §5); with the world given, its industry fees are added. */
export function checkUpgrade(st: Station, world?: World): UpgradeCheck {
  const to = UPGRADE[st.kind];
  if (!to) return { ok: false, reason: st.kind === 'annex' ? "Annexes can't be upgraded" : `${st.name} is already a terminal` };
  if (!world) return { ok: true, to, cost: stationPrice(to, ownerOf(st)), moves: [] };
  // An upgrade lays every platform track the new level allows.
  const tracks = MAX_PLATFORMS[to];
  const moves = groundMoves(world, { ...st, kind: to }, 0, tracks);
  if (typeof moves === 'string') return { ok: false, reason: moves };
  return { ok: true, to, cost: stationPrice(to, ownerOf(st)) + moves.reduce((a, m) => a + m.fee, 0), moves };
}

/** Upgrades a station in the world: the next level, all its platform tracks, industries moved. */
export function upgradeInWorld(world: World, st: Station): { cost: number; tiles: Tile[] } {
  const check = checkUpgrade(st, world);
  if (!check.ok) throw new Error(check.reason);
  const tiles = applyMoves(world, check.moves);
  st.kind = check.to;
  const i = world.idx(st.x, st.y);
  world.lanes[i] = MAX_PLATFORMS[st.kind];
  tiles.push({ x: st.x, y: st.y }, ...stationGround(world, st));
  return { cost: check.cost, tiles };
}

/** Upgrades a depot to a station or a station to a terminal. Returns the cost. */
export function upgradeStation(st: Station): number {
  const check = checkUpgrade(st);
  if (!check.ok) throw new Error(check.reason);
  st.kind = check.to;
  return check.cost;
}

/** Everything spent on a station, from building it through its upgrades. */
export function stationValue(kind: StationKind): number {
  if (kind === 'annex') return stationPrice('annex');
  let v = 0;
  for (const k of ['depot', 'station', 'terminal'] as const) {
    v += stationPrice(k);
    if (k === kind) break;
  }
  return v;
}

export function stationRefund(station: Station): number {
  if (station.free) return 0;
  return Math.round(stationValue(station.kind) * STATION_REFUND_RATE);
}

/** Removes a station (its track stays). Returns the refund. */
export function removeStation(world: World, station: Station): number {
  world.stations = world.stations.filter((s) => s !== station);
  const i = world.idx(station.x, station.y);
  world.stationId[i] = 0;
  // Its track stays, as a line of at most three tracks.
  world.lanes[i] = Math.min(world.lanes[i], MAX_LINE_TRACKS);
  return stationRefund(station);
}

/** What a station serves, in words. */
export function servesText(world: World, st: Station): string {
  if (st.town) return `the town of ${st.town}`;
  const ind = st.industryId ? world.industries[st.industryId - 1] : undefined;
  return ind ? `${ind.name} (${INDUSTRY[ind.kind].name.toLowerCase()})` : 'nothing';
}

/**
 * The home town: a free terminal with a short stretch of free track through it (DESIGN.md §5).
 * Tries the four straight lines through the middle of town, longest clear one first.
 */
export function placeHome(world: World, townName: string, owner = 0): Station | null {
  const c = world.cityByName(townName);
  if (!c) return null;
  // The middle of town first; where hills or water leave no room there, the nearest square that has it.
  const spots: Tile[] = [];
  for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) spots.push({ x: c.x + dx, y: c.y + dy });
  spots.sort((p, q) => Math.hypot(p.x - c.x, p.y - c.y) - Math.hypot(q.x - c.x, q.y - c.y));
  // Just the terminal, with all its platform tracks and no line laid: the player chooses where it goes. [Owner, 2026-12-25]
  // First a spot where all six platform tracks stand on dry land with nothing to move; failing that, any spot.
  for (const strict of [true, false]) {
    for (const at of spots) {
      for (let axis = 0; axis < STATION_AXES.length; axis++) {
        if (!world.inBounds(at.x, at.y) || world.track[world.idx(at.x, at.y)]) continue;
        const check = checkStation(world, at.x, at.y, owner, axis);
        if (!check.ok || check.site.kind !== 'depot' || check.site.town.name !== townName) continue;
        if (strict) {
          const [dx, dy] = STATION_AXES[axis];
          let extra = 0;
          for (let q = 0; q < 8; q++) if ((DX[q] === dx && DY[q] === dy) || (DX[q] === -dx && DY[q] === -dy)) extra |= 1 << q;
          if (typeof groundMoves(world, { x: at.x, y: at.y, kind: 'terminal', industryId: null }, extra, MAX_PLATFORMS.terminal, check.track) === 'string') continue;
        }
        const { station } = buildStation(world, at.x, at.y, owner, axis);
        station.kind = 'terminal';
        station.free = true;
        const moves = groundMoves(world, station, 0, MAX_PLATFORMS.terminal);
        if (typeof moves !== 'string') applyMoves(world, moves);
        world.lanes[world.idx(at.x, at.y)] = MAX_PLATFORMS.terminal;
        return station;
      }
    }
  }
  return null;
}

const SPARE_NAMES = [
  'Cedar Gap', 'Fox Hollow', 'Iron Ridge', 'Millbrook', 'Stony Ford', 'Elk Run', 'Pine Bluff',
  'Copper Creek', 'Laurel Summit', 'Hawk Valley', "Mason's Crossing", 'Bramble Flats', 'Granite Falls',
  'Willow Bend', 'Ashford', 'Blackwater', 'Kettle Rock', 'Oak Siding', 'Harrow Hill', 'Thistle Mill',
  'Beaver Dam', 'Quarry Point', 'Sycamore', 'Lantern Hill', 'Owl Creek', 'Saddle Notch', 'Tanner',
  'Wolf Pond', 'Larch Grove', 'Red Bank',
];

/** Named after the nearest town, or an invented place name out in the country. */
export function nameStation(world: World, x: number, y: number): string {
  const used = new Set(world.stations.map((s) => s.name));
  const city = world.nearestCity(x, y, 6);
  if (city) {
    if (!used.has(city.name)) return city.name;
    const dx = x - city.x;
    const dy = y - city.y;
    const side = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'East' : 'West') : dy > 0 ? 'South' : 'North';
    for (const suffix of [side, 'Junction', 'Central', 'Yard', 'Halt']) {
      const n = `${city.name} ${suffix}`;
      if (!used.has(n)) return n;
    }
  }
  const start = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663)) >>> 0;
  for (let k = 0; k < SPARE_NAMES.length; k++) {
    const n = SPARE_NAMES[(start + k) % SPARE_NAMES.length];
    if (!used.has(n)) return n;
  }
  return `Station ${world.nextStationId}`;
}
