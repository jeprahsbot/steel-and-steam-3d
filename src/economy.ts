import { SCALE, tilesToKm } from './units';
// The economy (DESIGN.md §5–8): what each station supplies and accepts, cargo piling up at
// stations, loading and delivering it, pay, running costs, and towns and industries growing
// and shrinking. Pure rules: no PixiJS or DOM. main.ts drains `events` to move cash and show
// what happened.

import {
  CARGO,
  CARGO_IDS,
  INDUSTRY,
  MONTH_DAYS,
  PROCESS_YIELD,
  deliveryPay,
  firstLinkBonus,
  MIN_PAID_KM,
  MARKET_MIN,
  MARKET_RECOVERY,
  marketDrop,
  type CargoId,
} from './cargo';
import { RATES } from './rates';
import { locoById, runningCostPerYear } from './rolling';
import { OWNER_SHARE } from './property';
import { STATION_TYPES } from './stations';
import { T } from './terrain';
import {
  NEGLECT_DAYS,
  NEGLECT_LOSS,
  SHRINK_DAYS,
  TOWN_SIZES,
  industriesOf,
  industryCap,
  industryGrowTo,
  sizeName,
  townTiles,
  type CitySize,
} from './towns';
import type { Train } from './trains';
import { type City, type Industry, type Station, type Tile, type World } from './world';

/** What a car holds: an amount from 0 (empty) to 1 (full), where it was loaded and when the cargo appeared. */
export interface CarLoad {
  amount: number;
  from: number;
  day: number;
}
export const emptyLoad = (): CarLoad => ({ amount: 0, from: 0, day: 0 });

export type EconomyEvent =
  | { type: 'pay'; amount: number; at: Tile; text: string; line: 'passengers' | 'mail' | 'freight' | 'bonuses' | 'royalties'; owner: number }
  | { type: 'cost'; amount: number; owner: number }
  | { type: 'toast'; text: string; owner?: number }
  /** Tiles whose look changed: a town grew, an industry got bigger. */
  | { type: 'redraw'; tiles: Tile[] };

export interface StationReport {
  /** The town a depot serves. */
  town: City | null;
  industries: Industry[];
  /** Cargo it sends, loads a month. */
  supplies: Partial<Record<CargoId, number>>;
  accepts: CargoId[];
}

export interface Money {
  income: number;
  costs: number;
}

/** Growth towards the next size, and the last day it got a carload (null: never served, so never neglected). */
export interface GrowthStats {
  growth: number;
  lastServed: number | null;
}

interface IndustryStats extends GrowthStats {
  /** Output this year (decayed). */
  made: number;
  /** Inputs waiting to be turned into output. */
  stock: number;
}

/** Cargo that spoils: a patent can lift its pay (DESIGN.md §13). */
export const PERISHABLE: CargoId[] = ['food', 'grain', 'livestock'];
/** What a railroad is paid against the standard rate, from its level and patents. */
export const payRate = (c: CargoId, owner: number): number =>
  RATES[owner].pay * (c === 'passengers' ? RATES[owner].passengerPay : 1) * (PERISHABLE.includes(c) ? RATES[owner].perishablePay : 1);

/** Year scores fade with this share kept per day (half-life about 8 months). */
const YEAR_KEEP = 0.9971;
/** Months of price history kept for the Goods report. */
export const HISTORY_MONTHS = 24;

export class Economy {
  /** Cargo waiting at each station, in loads. */
  readonly waiting = new Map<number, Record<CargoId, number>>();
  /** The average day the waiting cargo appeared: time counts from then (DESIGN.md §8). */
  readonly born = new Map<number, Record<CargoId, number>>();
  /** Market level of each cargo, MARKET_MIN to 1: falls as it is delivered, recovers with time. */
  readonly market = Object.fromEntries(CARGO_IDS.map((c) => [c, 1])) as Record<CargoId, number>;
  /** What the news does to each cargo's price, and to all pay in a boom or a bust (news.ts). */
  readonly demand = Object.fromEntries(CARGO_IDS.map((c) => [c, 1])) as Record<CargoId, number>;
  climate = 1;
  /** Extra pay for a train (heritage steam, DESIGN.md §10). */
  extraPay: ((t: Train, cargo: CargoId) => number) | null = null;
  /** Market level at the start of each month, oldest first, for the Goods report. */
  readonly priceHistory = Object.fromEntries(CARGO_IDS.map((c) => [c, [1]])) as Record<CargoId, number[]>;
  /** Loads you delivered, this year and last. */
  hauled = Object.fromEntries(CARGO_IDS.map((c) => [c, 0])) as Record<CargoId, number>;
  hauledLast = Object.fromEntries(CARGO_IDS.map((c) => [c, 0])) as Record<CargoId, number>;
  readonly industryStats = new Map<number, IndustryStats>();
  /** What the carloads each industry sent or received were paid, this year and last. */
  readonly industryTrade = new Map<number, { year: number; last: number }>();
  readonly cityStats = new Map<string, GrowthStats>();
  /** Money per train: this year, last year and since bought. */
  readonly trainMoney = new Map<number, { year: Money; last: Money; total: Money }>();
  /** The whole railroad, by calendar year index (0 = start year). */
  readonly yearly: Money[] = [{ income: 0, costs: 0 }];
  /** Pairs of towns already linked by passengers ("A|B", sorted). */
  readonly linked = new Set<string>();
  events: EconomyEvent[] = [];
  private lastDay = 0;

  constructor(
    private readonly world: World,
    private readonly yearIndex: (day: number) => number,
  ) {
    for (const ind of world.industries) this.industryStats.set(ind.id, { made: 0, stock: 0, growth: 0, lastServed: null });
    for (const c of world.cities) this.cityStats.set(c.name, { growth: 0, lastServed: null });
  }

  /** An industry built during the game. */
  addIndustry(ind: Industry): void {
    this.industryStats.set(ind.id, { made: 0, stock: 0, growth: 0, lastServed: null });
  }

  /** Books a carload's pay to an industry, and pays its owner a share. */
  private trade(ind: Industry, pay: number): void {
    let t = this.industryTrade.get(ind.id);
    if (!t) this.industryTrade.set(ind.id, (t = { year: 0, last: 0 }));
    t.year += pay;
    if (ind.owner === undefined || pay <= 0) return;
    this.events.push({ type: 'pay', amount: Math.round(pay * OWNER_SHARE), at: { x: ind.x, y: ind.y }, text: 'owner’s share', line: 'royalties', owner: ind.owner });
  }

  toSave() {
    return {
      waiting: [...this.waiting],
      born: [...this.born],
      market: this.market,
      demand: this.demand,
      climate: this.climate,
      priceHistory: this.priceHistory,
      hauled: this.hauled,
      hauledLast: this.hauledLast,
      industryStats: [...this.industryStats],
      industryTrade: [...this.industryTrade],
      cityStats: [...this.cityStats],
      trainMoney: [...this.trainMoney],
      yearly: this.yearly,
      linked: [...this.linked],
      lastDay: this.lastDay,
    };
  }

  fromSave(s: ReturnType<Economy['toSave']>): void {
    const fill = <K, V>(m: Map<K, V>, entries: [K, V][]): void => {
      m.clear();
      for (const [k, v] of entries) m.set(k, v);
    };
    fill(this.waiting, s.waiting);
    fill(this.born, s.born);
    Object.assign(this.market, s.market);
    Object.assign(this.demand, s.demand ?? {});
    this.climate = s.climate ?? 1;
    Object.assign(this.priceHistory, s.priceHistory);
    this.hauled = s.hauled;
    this.hauledLast = s.hauledLast;
    fill(this.industryStats, s.industryStats);
    fill(this.industryTrade, s.industryTrade ?? []);
    fill(this.cityStats, s.cityStats);
    fill(this.trainMoney, s.trainMoney);
    this.yearly.splice(0, this.yearly.length, ...s.yearly);
    this.linked.clear();
    for (const k of s.linked) this.linked.add(k);
    this.lastDay = s.lastDay;
    this.events = [];
  }

  // ---------- what a station sees ----------

  townOf(st: Station): City | null {
    return this.world.cityByName(st.town) ?? null;
  }

  industriesAt(st: Station): Industry[] {
    const town = this.townOf(st);
    if (town) return industriesOf(this.world, town);
    const ind = st.industryId ? this.world.industries[st.industryId - 1] : undefined;
    return ind ? [ind] : [];
  }

  report(st: Station): StationReport {
    const town = this.townOf(st);
    const industries = this.industriesAt(st);
    const supplies: Partial<Record<CargoId, number>> = {};
    const add = (c: CargoId, n: number): void => {
      if (n > 0) supplies[c] = (supplies[c] ?? 0) + n;
    };
    const accepts = new Set<CargoId>();
    if (town) {
      const info = TOWN_SIZES[town.size];
      for (const [c, n] of Object.entries(info.sends) as [CargoId, number][]) add(c, n);
      for (const c of info.wants) accepts.add(c);
    }
    for (const ind of industries) {
      const info = INDUSTRY[ind.kind];
      if (info.produces) add(info.produces, this.monthlyOutput(ind));
      for (const c of info.consumes) accepts.add(c);
    }
    return { town, industries, supplies, accepts: CARGO_IDS.filter((c) => accepts.has(c)) };
  }

  /** Loads a month an industry makes now. Processing plants show what they made lately. */
  monthlyOutput(ind: Industry): number {
    const info = INDUSTRY[ind.kind];
    if (info.base) return info.base * ind.level;
    const s = this.industryStats.get(ind.id)!;
    // `made` is a fading sum, so made × (1 − keep) is about one day's output.
    return s.made * (1 - YEAR_KEEP) * MONTH_DAYS;
  }

  /** Most loads of a cargo that wait at a station: set by the size of the town or industry (DESIGN.md §6). */
  capFor(st: Station, cargo: CargoId): number {
    const town = this.townOf(st);
    if (town && TOWN_SIZES[town.size].sends[cargo]) return TOWN_SIZES[town.size].cap;
    const makers = this.industriesAt(st).filter((i) => INDUSTRY[i.kind].produces === cargo);
    if (makers.length) return Math.max(...makers.map((i) => industryCap(i.level)));
    return town ? TOWN_SIZES[town.size].cap : industryCap(1);
  }

  waitingAt(stationId: number): Record<CargoId, number> {
    let w = this.waiting.get(stationId);
    if (!w) {
      w = Object.fromEntries(CARGO_IDS.map((c) => [c, 0])) as Record<CargoId, number>;
      this.waiting.set(stationId, w);
      this.born.set(stationId, Object.fromEntries(CARGO_IDS.map((c) => [c, 0])) as Record<CargoId, number>);
    }
    return w;
  }

  /** The average day the cargo waiting at a station appeared. */
  bornAt(stationId: number, cargo: CargoId): number {
    this.waitingAt(stationId);
    return this.born.get(stationId)![cargo];
  }

  /** Adds cargo to a station's platform, up to its cap. Past the cap the oldest cargo is given up, so what waits stays fresh. */
  private put(st: Station, cargo: CargoId, amount: number, day: number): void {
    const w = this.waitingAt(st.id);
    const b = this.born.get(st.id)!;
    const room = Math.max(0, this.capFor(st, cargo) - w[cargo]);
    const add = Math.min(room, amount);
    if (add > 0) {
      b[cargo] = (b[cargo] * w[cargo] + day * add) / (w[cargo] + add);
      w[cargo] += add;
    }
    const over = amount - add;
    if (over > 0 && w[cargo] > 0) {
      // Taking the ages as evenly spread, dropping the oldest share f and adding as much new cargo
      // scales the average age by (1 − f)².
      const f = Math.min(1, over / w[cargo]);
      b[cargo] = day - (day - b[cargo]) * (1 - f) ** 2;
    }
  }

  /** What one load of a cargo pays the player right now: per km for passengers and mail, per load for freight. */
  priceNow(cargo: CargoId): number {
    return CARGO[cargo].price * this.market[cargo] * this.demand[cargo] * this.climate * payRate(cargo, 0);
  }

  /** Extra pay for passengers and mail from the stations at both ends (DESIGN.md §5): the average of their bonuses. */
  stationBonus(cargo: CargoId, a: Station | undefined, b: Station): number {
    const bonus = (st: Station | undefined): number => {
      if (!st) return 0;
      const type = STATION_TYPES[st.kind];
      return cargo === 'passengers' ? type.passengerBonus : cargo === 'mail' ? type.mailBonus : 0;
    };
    return 1 + (bonus(a) + bonus(b)) / 2;
  }

  // ---------- time passing ----------

  /** Run every whole day passed. `day` is the train system's clock. */
  update(day: number, trains: Train[]): void {
    while (this.lastDay + 1 <= day) {
      this.lastDay++;
      this.daily(this.lastDay, trains);
    }
  }

  private trainMoneyOf(id: number): { year: Money; last: Money; total: Money } {
    let m = this.trainMoney.get(id);
    if (!m) {
      m = { year: { income: 0, costs: 0 }, last: { income: 0, costs: 0 }, total: { income: 0, costs: 0 } };
      this.trainMoney.set(id, m);
    }
    return m;
  }

  private book(day: number, t: Pick<Train, 'id' | 'owner'>, income: number, costs: number): void {
    const y = this.yearIndex(day);
    while (this.yearly.length <= y) this.yearly.push({ income: 0, costs: 0 });
    // The yearly totals are the player's own railroad.
    if (t.owner === 0) {
      this.yearly[y].income += income;
      this.yearly[y].costs += costs;
    }
    const m = this.trainMoneyOf(t.id);
    m.year.income += income;
    m.year.costs += costs;
    m.total.income += income;
    m.total.costs += costs;
  }

  private daily(day: number, trains: Train[]): void {
    const world = this.world;
    if (this.yearIndex(day) !== this.yearIndex(day - 1)) {
      for (const m of this.trainMoney.values()) {
        m.last = m.year;
        m.year = { income: 0, costs: 0 };
      }
      for (const t of this.industryTrade.values()) {
        t.last = t.year;
        t.year = 0;
      }
      this.hauledLast = this.hauled;
      this.hauled = Object.fromEntries(CARGO_IDS.map((c) => [c, 0])) as Record<CargoId, number>;
    }

    // Running costs: maintenance rises with the engine's age.
    const costs = new Map<number, number>();
    for (const t of trains) {
      const c = runningCostPerYear(locoById(t.locoId), t.cars.length, (day - t.boughtDay) / 365, t.owner) / 365;
      costs.set(t.owner, (costs.get(t.owner) ?? 0) + c);
      this.book(day, t, 0, c);
    }
    for (const [owner, amount] of costs) if (amount) this.events.push({ type: 'cost', amount, owner });

    // Cargo only gathers at stations some train calls at.
    const served = new Set<number>();
    for (const t of trains) for (const s of t.route) if (!s.passThrough) served.add(s.stationId);
    const reached = new Set<number>();
    const servedIn = new Map<string, number>();
    for (const st of world.stations) {
      if (!served.has(st.id)) continue;
      const town = this.townOf(st);
      if (town) servedIn.set(town.name, (servedIn.get(town.name) ?? 0) + 1);
    }
    for (const st of world.stations) {
      if (!served.has(st.id)) continue;
      const town = this.townOf(st);
      if (town) {
        // A town served by several railroads shares its passengers and mail between them. [Ours]
        const sharing = servedIn.get(town.name) ?? 1;
        for (const [c, n] of Object.entries(TOWN_SIZES[town.size].sends) as [CargoId, number][]) this.put(st, c, n / MONTH_DAYS / sharing, day);
      }
      for (const ind of this.industriesAt(st)) {
        if (reached.has(ind.id)) continue;
        reached.add(ind.id);
        const out = this.produce(ind);
        const made = INDUSTRY[ind.kind].produces;
        if (made && out > 0) this.put(st, made, out, day);
      }
    }
    // Plants no train reaches still turn their stock over (and lose the output).
    for (const ind of world.industries) {
      const s = this.industryStats.get(ind.id)!;
      s.made *= YEAR_KEEP;
      if (!reached.has(ind.id) && !INDUSTRY[ind.kind].base) s.stock *= 0.9;
    }

    for (const c of CARGO_IDS) this.market[c] += (1 - this.market[c]) * MARKET_RECOVERY;
    if (day % MONTH_DAYS === 0) {
      for (const c of CARGO_IDS) {
        const h = this.priceHistory[c];
        h.push(this.market[c]);
        if (h.length > HISTORY_MONTHS) h.shift();
      }
    }
    this.neglect(day);
  }

  /** One day's output of an industry. */
  private produce(ind: Industry): number {
    const info = INDUSTRY[ind.kind];
    const s = this.industryStats.get(ind.id)!;
    let out: number;
    if (info.base) out = (info.base * ind.level) / MONTH_DAYS;
    else {
      out = Math.min(s.stock, (PROCESS_YIELD * 3 * ind.level) / MONTH_DAYS + s.stock * 0.2);
      s.stock -= out;
    }
    s.made += out;
    return out;
  }

  // ---------- trains at a station ----------

  /** Unloads every car whose cargo this station wants, and pays for it. */
  unload(t: Train, st: Station, day: number): void {
    const rep = this.report(st);
    t.cars.forEach((cargo, k) => {
      const load = t.loads[k];
      if (load.amount <= 0.001) return;
      if (load.from === st.id) {
        // Back where it started: it gets off unpaid.
        t.loads[k] = emptyLoad();
        return;
      }
      if (!rep.accepts.includes(cargo)) return;
      const origin = this.world.stationById(load.from);
      const dist = origin ? tilesToKm(Math.hypot(origin.x - st.x, origin.y - st.y)) : MIN_PAID_KM;
      const days = day - load.day;
      const pay = Math.round(deliveryPay(cargo, load.amount, dist, days, this.market[cargo]) * this.stationBonus(cargo, origin, st) * this.demand[cargo] * this.climate * payRate(cargo, t.owner) * (this.extraPay?.(t, cargo) ?? 1));
      this.market[cargo] = Math.max(MARKET_MIN, this.market[cargo] - marketDrop(cargo) * load.amount);
      if (t.owner === 0) this.hauled[cargo] += load.amount;
      this.book(day, t, pay, 0);
      this.events.push({ type: 'pay', amount: pay, at: { x: st.x, y: st.y }, text: `${CARGO[cargo].name}`, line: cargo === 'passengers' ? 'passengers' : cargo === 'mail' ? 'mail' : 'freight', owner: t.owner });
      // Industries that use it get the cargo to work on, and grow from it.
      const users = rep.industries.filter((i) => INDUSTRY[i.kind].consumes.includes(cargo));
      for (const ind of users) {
        const s = this.industryStats.get(ind.id)!;
        s.stock += (load.amount * PROCESS_YIELD) / users.length;
        this.growIndustry(ind, load.amount / users.length, day);
        this.trade(ind, pay / users.length);
      }
      // The mine or farm it came from.
      const maker = origin?.industryId ? this.world.industries[origin.industryId - 1] : undefined;
      if (maker && INDUSTRY[maker.kind].produces === cargo) this.trade(maker, pay);
      // Every carload delivered to a town helps it grow (DESIGN.md §6).
      if (rep.town) this.growTown(rep.town, load.amount, day);
      if (cargo === 'passengers' && origin) this.firstLink(origin, st, dist, day, t);
      t.loads[k] = emptyLoad();
    });
  }

  /** Fills cars from cargo waiting here. Returns how full the train is, 0 to 1 (1 with no cars). */
  load(t: Train, st: Station, day: number): number {
    const w = this.waitingAt(st.id);
    const b = this.born.get(st.id)!;
    const makers = this.industriesAt(st);
    let have = 0;
    t.cars.forEach((cargo, k) => {
      const load = t.loads[k];
      const take = Math.min(1 - load.amount, w[cargo]);
      if (take > 0.001) {
        if (load.amount <= 0.001) {
          load.from = st.id;
          load.day = b[cargo];
        } else {
          load.day = (load.day * load.amount + b[cargo] * take) / (load.amount + take);
        }
        load.amount += take;
        w[cargo] -= take;
        // Every carload picked up from a producer helps it grow.
        const from = makers.filter((i) => INDUSTRY[i.kind].produces === cargo && INDUSTRY[i.kind].base);
        for (const ind of from) this.growIndustry(ind, take / from.length, day);
      }
      have += load.amount;
    });
    return t.cars.length ? have / t.cars.length : 1;
  }

  /** Carloads of a cargo this station gets a month, from its town and industries. */
  monthlySupply(st: Station, cargo: CargoId): number {
    return this.report(st).supplies[cargo] ?? 0;
  }

  /** Puts cargo from cars the train no longer has back on the platform. */
  dropOff(st: Station, cargo: CargoId, amount: number): void {
    this.put(st, cargo, amount, this.lastDay);
  }

  private firstLink(a: Station, b: Station, dist: number, day: number, t: Train): void {
    if (!a.town || !b.town || a.town === b.town) return;
    const key = [a.town, b.town].sort().join('|');
    if (this.linked.has(key)) return;
    this.linked.add(key);
    const bonus = firstLinkBonus(dist);
    this.book(day, t, bonus, 0);
    const owner = t.owner;
    this.events.push({ type: 'pay', amount: bonus, at: { x: b.x, y: b.y }, text: 'First train!', line: 'bonuses', owner });
    this.events.push({
      type: 'toast',
      owner,
      text: owner
        ? `RIVAL's first passengers from ${a.town} reach ${b.town}: they win the bonus of $${bonus.toLocaleString('en-US')}.`
        : `The first passengers from ${a.town} reach ${b.town}: a bonus of $${bonus.toLocaleString('en-US')}.`,
    });
  }

  // ---------- growth and neglect (DESIGN.md §6–7) ----------

  growTown(c: City, loads: number, day: number): void {
    const cs = this.cityStats.get(c.name)!;
    cs.lastServed = day;
    cs.growth += loads;
    const need = TOWN_SIZES[c.size].growTo;
    if (cs.growth < need) return;
    cs.growth = 0;
    c.size = (c.size + 1) as CitySize;
    const tiles = this.addTownTiles(c, TOWN_SIZES[c.size].tiles);
    this.events.push({ type: 'toast', text: `${c.name} has grown into a ${sizeName(c.size).toLowerCase()}.` });
    if (tiles.length) this.events.push({ type: 'redraw', tiles });
  }

  growIndustry(ind: Industry, loads: number, day: number): void {
    const s = this.industryStats.get(ind.id)!;
    s.lastServed = day;
    s.growth += loads;
    if (s.growth < industryGrowTo(ind.level)) return;
    s.growth = 0;
    ind.level++;
    this.events.push({ type: 'toast', text: `${ind.name} is doing well and expands.` });
    this.events.push({ type: 'redraw', tiles: [{ x: ind.x, y: ind.y }] });
  }

  private neglect(day: number): void {
    for (const c of this.world.cities) {
      const cs = this.cityStats.get(c.name)!;
      if (cs.lastServed === null) continue;
      const since = day - cs.lastServed;
      if (since <= NEGLECT_DAYS) continue;
      cs.growth = Math.max(0, cs.growth - growStep(TOWN_SIZES[c.size].growTo) * NEGLECT_LOSS);
      if (since > SHRINK_DAYS && c.size > 0) {
        const tiles = this.removeTownTiles(c, TOWN_SIZES[c.size].tiles);
        c.size = (c.size - 1) as CitySize;
        cs.lastServed = day;
        this.events.push({ type: 'toast', text: `With no trains calling, ${c.name} has shrunk to a ${sizeName(c.size).toLowerCase()}.` });
        if (tiles.length) this.events.push({ type: 'redraw', tiles });
      }
    }
    for (const ind of this.world.industries) {
      const s = this.industryStats.get(ind.id)!;
      if (s.lastServed === null) continue;
      const since = day - s.lastServed;
      if (since <= NEGLECT_DAYS) continue;
      s.growth = Math.max(0, s.growth - growStep(industryGrowTo(ind.level)) * NEGLECT_LOSS);
      if (since > SHRINK_DAYS && ind.level > 1) {
        ind.level--;
        s.lastServed = day;
        this.events.push({ type: 'toast', text: `With no trains calling, ${ind.name} has cut back.` });
        this.events.push({ type: 'redraw', tiles: [{ x: ind.x, y: ind.y }] });
      }
    }
  }

  /** Turns the free tiles next to town nearest its middle into town. */
  private addTownTiles(c: City, n: number): Tile[] {
    const world = this.world;
    const added: Tile[] = [];
    for (let k = 0; k < n; k++) {
      let best: Tile | null = null;
      let bestD = Infinity;
      for (const { x, y } of townTiles(world, c)) {
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (!world.inBounds(nx, ny)) continue;
            const t = world.t(nx, ny);
            if (t !== T.Clear && t !== T.Woods && t !== T.Hills) continue;
            const i = world.idx(nx, ny);
            if (world.track[i] || world.industryId[i] || world.stationId[i]) continue;
            const d = Math.hypot(nx - c.x, ny - c.y) + ((nx * 7 + ny * 13) % 10) * 0.01;
            if (d < bestD && d <= 6 * SCALE) {
              bestD = d;
              best = { x: nx, y: ny };
            }
          }
        }
      }
      if (!best) break;
      world.setT(best.x, best.y, T.Town);
      added.push(best);
    }
    return added;
  }

  /** Turns the outermost town tiles without track back into clear land. The middle tile always stays. */
  private removeTownTiles(c: City, n: number): Tile[] {
    const world = this.world;
    const tiles = townTiles(world, c)
      .filter(({ x, y }) => (x !== c.x || y !== c.y) && !world.track[world.idx(x, y)] && !world.stationId[world.idx(x, y)])
      .sort((a, b) => Math.hypot(b.x - c.x, b.y - c.y) - Math.hypot(a.x - c.x, a.y - c.y));
    const gone = tiles.slice(0, n);
    for (const { x, y } of gone) world.setT(x, y, T.Clear);
    return gone;
  }
}

/** The growth a size needs, with the top size (which can't grow) counted as 300. */
function growStep(need: number): number {
  return Number.isFinite(need) ? need : 300;
}
