// What each place has and wants, for the tags on the map and the town window (DESIGN.md §18).
// Reads the economy and never changes it. No drawing code or DOM.
import { CARGO, CARGO_IDS, INDUSTRY, type CargoId } from './cargo';
import type { Economy } from './economy';
import { TOWN_SIZES, industriesOf } from './towns';
import { tilesToKm } from './units';
import { ownerOf, type City, type Industry, type Station, type World } from './world';

/** A want counts as supplied for this long after a carload arrives. [Ours] */
export const FRESH_DAYS = 180;

export interface Supply {
  cargo: CargoId;
  /** Loads waiting at your stations here, or null where none of your trains collects yet. */
  waiting: number | null;
  /** Most that will wait. */
  cap: number;
  /** Loads a month it makes. */
  rate: number;
}
export interface Want {
  cargo: CargoId;
  /** The last day a carload came, or null. */
  last: number | null;
  met: boolean;
}
export interface Place {
  supplies: Supply[];
  wants: Want[];
}
export interface Source {
  cargo: CargoId;
  name: string;
  x: number;
  y: number;
  km: number;
}

export const townKey = (name: string): string => `t:${name}`;
export const plantKey = (id: number): string => `i:${id}`;

export class Needs {
  /** Day of the last carload of each cargo at each place, whoever brought it. */
  private readonly came = new Map<string, Partial<Record<CargoId, number>>>();

  constructor(private readonly world: World, private readonly economy: Economy) {}

  /** A carload was paid for at this station. */
  note(st: Station, cargo: CargoId, day: number): void {
    const put = (key: string): void => {
      const m = this.came.get(key) ?? {};
      m[cargo] = day;
      this.came.set(key, m);
    };
    if (st.town) put(townKey(st.town));
    for (const i of this.economy.industriesAt(st)) if (INDUSTRY[i.kind].consumes.includes(cargo)) put(plantKey(i.id));
  }
  toSave(): [string, Partial<Record<CargoId, number>>][] {
    return [...this.came];
  }
  fromSave(s: [string, Partial<Record<CargoId, number>>][]): void {
    this.came.clear();
    for (const [k, v] of s) this.came.set(k, v);
  }

  private want(key: string, cargo: CargoId, day: number): Want {
    const last = this.came.get(key)?.[cargo] ?? null;
    return { cargo, last, met: last !== null && day - last <= FRESH_DAYS };
  }
  /** Your stations that some train of any kind calls at, out of these. */
  private supply(cargo: CargoId, rate: number, stations: Station[], called: Set<number>): Supply {
    const live = stations.filter((s) => called.has(s.id));
    const has = (s: Station): number => this.economy.waiting.get(s.id)?.[cargo] ?? 0;
    return {
      cargo,
      rate,
      waiting: live.length || stations.some((s) => has(s) > 0) ? stations.reduce((n, s) => n + has(s), 0) : null,
      cap: stations.reduce((n, s) => n + this.economy.capFor(s, cargo), 0),
    };
  }

  /** `called`: the stations your trains stop at. */
  town(c: City, day: number, called: Set<number>): Place {
    const info = TOWN_SIZES[c.size];
    const inds = industriesOf(this.world, c);
    const mine = this.world.stations.filter((s) => ownerOf(s) === 0 && s.town === c.name);
    const rates = new Map<CargoId, number>(Object.entries(info.sends) as [CargoId, number][]);
    const wants = new Set<CargoId>(info.wants);
    for (const i of inds) {
      const { produces, consumes } = INDUSTRY[i.kind];
      if (produces) rates.set(produces, (rates.get(produces) ?? 0) + this.economy.monthlyOutput(i));
      for (const k of consumes) wants.add(k);
    }
    return {
      supplies: CARGO_IDS.filter((k) => rates.has(k)).map((k) => this.supply(k, rates.get(k)!, mine, called)),
      wants: CARGO_IDS.filter((k) => wants.has(k)).map((k) => this.want(townKey(c.name), k, day)),
    };
  }

  industry(i: Industry, day: number, called: Set<number>): Place {
    const { produces, consumes } = INDUSTRY[i.kind];
    const mine = this.world.stations.filter((s) => ownerOf(s) === 0 && (i.town ? s.town === i.town : s.industryId === i.id));
    return {
      supplies: produces ? [this.supply(produces, this.economy.monthlyOutput(i), mine, called)] : [],
      wants: consumes.map((k) => this.want(plantKey(i.id), k, day)),
    };
  }

  /**
   * The nearest place to fetch each freight cargo a town wants. A plant counts as well as a mine,
   * though it makes nothing until it is fed. Passengers and mail come from any other town.
   */
  sources(c: City, wants: CargoId[]): Source[] {
    const out: Source[] = [];
    for (const cargo of wants) {
      if (CARGO[cargo].byDistance) continue;
      let best: Source | null = null;
      for (const i of this.world.industries) {
        if (INDUSTRY[i.kind].produces !== cargo || i.town === c.name) continue;
        // A plant is reached through its town's depot, so it counts from the town.
        const home = this.world.cityByName(i.town ?? null);
        const at = home ? { x: home.x + 0.5, y: home.y + 0.5 } : { x: i.x + 1, y: i.y + 1 };
        const km = tilesToKm(Math.hypot(at.x - c.x - 0.5, at.y - c.y - 0.5));
        if (!best || km < best.km) best = { cargo, name: i.town ?? i.name, ...at, km };
      }
      if (best) out.push(best);
    }
    return out;
  }
}
