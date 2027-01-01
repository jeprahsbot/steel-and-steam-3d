import { type IndustryKind } from './cargo';
import { type TerrainId } from './terrain';
import { type CitySize } from './towns';

// Eight directions, clockwise from north. Track on a tile is a bitmask of these.
export const DX = [0, 1, 1, 1, 0, -1, -1, -1] as const;
export const DY = [-1, -1, 0, 1, 1, 1, 0, -1] as const;
export const DIR_NAMES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const;

export const opposite = (d: number): number => (d + 4) & 7;
export const isDiagonal = (d: number): boolean => (d & 1) === 1;

/** Direction index for a step of (sx, sy), each -1, 0 or 1. -1 if none. */
export function dirOf(sx: number, sy: number): number {
  for (let d = 0; d < 8; d++) if (DX[d] === sx && DY[d] === sy) return d;
  return -1;
}

/** How far a train turns going from direction a to b: 0 straight, 1 = 45°, 2 = 90°… */
export function turnSize(a: number, b: number): number {
  const x = Math.abs(a - b) % 8;
  return Math.min(x, 8 - x);
}

/** What kind of track a tile holds. Fixed when the tile first gets track. */
export const Kind = {
  None: 0,
  Plain: 1,
  WoodenBridge: 2,
  StoneBridge: 3,
  Tunnel: 4,
} as const;
export type KindId = (typeof Kind)[keyof typeof Kind];

export const KIND_NAMES: Record<KindId, string> = {
  [Kind.None]: 'none',
  [Kind.Plain]: 'track',
  [Kind.WoodenBridge]: 'wooden bridge',
  [Kind.StoneBridge]: 'stone bridge',
  [Kind.Tunnel]: 'tunnel',
};

export interface City {
  name: string;
  x: number;
  y: number;
  /** 0 village, 1 town, 2 city, 3 metropolis (towns.ts). */
  size: CitySize;
}

export interface Tile {
  x: number;
  y: number;
}

/** An industry stands on a block this many squares wide and deep, from its (x, y) (DESIGN.md §1). */
export const INDUSTRY_SPAN = 2;

export interface Industry {
  id: number;
  kind: IndustryKind;
  name: string;
  x: number;
  y: number;
  /** 1 small, 2 medium, 3 large. Primary industries make base × level loads a month. */
  level: number;
  /** The town it belongs to (served by that town's depot), or null if it stands alone (served by an annex). */
  town?: string | null;
  /** The railroad that owns it, if any, and what it paid. */
  owner?: number;
  paid?: number;
}

/** An annex at an outlying industry, or a depot in a town that can be upgraded to a station and a terminal. */
export type StationKind = 'annex' | 'depot' | 'station' | 'terminal';

export interface Station {
  id: number;
  name: string;
  x: number;
  y: number;
  kind: StationKind;
  /** The town a depot serves. */
  town: string | null;
  /** The industry an annex serves. */
  industryId: number | null;
  /** The free home terminal: nothing was paid for it, so removing it refunds nothing. */
  free?: boolean;
  /** A maintenance shop: trains calling here are serviced (the breakdowns setting). */
  shop?: boolean;
  /** The railroad that owns it: 0 is the player, 1 to 3 the rivals. Missing means 0. */
  owner?: number;
  /** For each direction a line leaves by: the platform track (counted across the station) that the line's first track carries on from. Missing means the middle. [Owner, 2027-01-01] */
  exit?: { [dir: number]: number };
}

/** Owner id of a station: 0 is the player. */
export const ownerOf = (s: Station): number => s.owner ?? 0;

export class World {
  readonly terrain: Uint8Array;
  readonly track: Uint8Array;
  readonly kind: Uint8Array;
  /** Station id on each tile, 0 for none. */
  readonly stationId: Int32Array;
  /** Industry id on each tile, 0 for none. */
  readonly industryId: Int32Array;
  /** Parallel tracks on each tile with track (0 is read as 1): up to 3 on a line, more on a station (lanes.ts). */
  readonly lanes: Uint8Array;
  /** 1 where a crossover lets trains change between parallel tracks. */
  readonly crossover: Uint8Array;
  /** Direction bits of the halves of a multi-track tile that carry one track only: single track laid on from the end of double track joins just the track on its side (lanes.ts). */
  readonly single: Uint8Array;
  /** Where single track goes on from the end of a double line: the number (plus 1) of the track it carries on, or 0 for the one on its side. */
  readonly join: Uint8Array;
  /** The railroad that owns the track or station on each tile: 0 the player, 1 to 3 rivals. */
  readonly owner: Uint8Array;
  cities: City[] = [];
  industries: Industry[] = [];
  stations: Station[] = [];
  nextStationId = 1;

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.terrain = new Uint8Array(w * h);
    this.track = new Uint8Array(w * h);
    this.kind = new Uint8Array(w * h);
    this.stationId = new Int32Array(w * h);
    this.industryId = new Int32Array(w * h);
    this.lanes = new Uint8Array(w * h);
    this.crossover = new Uint8Array(w * h);
    this.single = new Uint8Array(w * h);
    this.join = new Uint8Array(w * h);
    this.owner = new Uint8Array(w * h);
  }

  /** True if the tile has track or a station belonging to a railroad other than `owner`. */
  foreign(i: number, owner: number): boolean {
    return (this.track[i] !== 0 || this.stationId[i] !== 0) && this.owner[i] !== owner;
  }

  /** How many parallel tracks a tile holds: 0 without track. */
  tracksAt(x: number, y: number): number {
    const i = this.idx(x, y);
    return this.track[i] ? Math.max(1, this.lanes[i]) : 0;
  }

  /** Moves an industry's 2×2 block so its corner is at (x, y). */
  moveIndustry(ind: Industry, x: number, y: number): void {
    for (let dy = 0; dy < INDUSTRY_SPAN; dy++)
      for (let dx = 0; dx < INDUSTRY_SPAN; dx++)
        if (this.inBounds(ind.x + dx, ind.y + dy) && this.industryId[this.idx(ind.x + dx, ind.y + dy)] === ind.id)
          this.industryId[this.idx(ind.x + dx, ind.y + dy)] = 0;
    ind.x = x;
    ind.y = y;
    for (let dy = 0; dy < INDUSTRY_SPAN; dy++)
      for (let dx = 0; dx < INDUSTRY_SPAN; dx++) if (this.inBounds(x + dx, y + dy)) this.industryId[this.idx(x + dx, y + dy)] = ind.id;
  }

  industryAt(x: number, y: number): Industry | undefined {
    const id = this.industryId[this.idx(x, y)];
    return id ? this.industries[id - 1] : undefined;
  }

  /** Adds an industry whose ground is the 2×2 block of squares from (x, y) (INDUSTRY_SPAN). */
  addIndustry(kind: IndustryKind, name: string, x: number, y: number, level = 1): Industry {
    const ind: Industry = { id: this.industries.length + 1, kind, name, x, y, level };
    this.industries.push(ind);
    for (let dy = 0; dy < INDUSTRY_SPAN; dy++)
      for (let dx = 0; dx < INDUSTRY_SPAN; dx++) if (this.inBounds(x + dx, y + dy)) this.industryId[this.idx(x + dx, y + dy)] = ind.id;
    return ind;
  }

  stationAt(x: number, y: number): Station | undefined {
    const id = this.stationId[this.idx(x, y)];
    return id ? this.stationById(id) : undefined;
  }

  stationById(id: number): Station | undefined {
    return this.stations.find((s) => s.id === id);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  idx(x: number, y: number): number {
    return y * this.w + x;
  }

  t(x: number, y: number): TerrainId {
    return this.terrain[y * this.w + x] as TerrainId;
  }

  setT(x: number, y: number, t: TerrainId): void {
    this.terrain[y * this.w + x] = t;
  }

  hasSegment(x: number, y: number, d: number): boolean {
    return (this.track[y * this.w + x] & (1 << d)) !== 0;
  }

  cityByName(name: string | null | undefined): City | undefined {
    return name ? this.cities.find((c) => c.name === name) : undefined;
  }

  nearestCity(x: number, y: number, maxDist: number): City | null {
    let best: City | null = null;
    let bestD = maxDist * maxDist;
    for (const c of this.cities) {
      const d = (c.x - x) ** 2 + (c.y - y) ** 2;
      if (d <= bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }
}
