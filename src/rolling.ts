// Locomotives and cars (DESIGN.md §9). All names and figures are original.

import { RATES, priced } from './rates';
import { CARGO, CARGO_IDS, type CargoId } from './cargo';
// Speeds are km/h on the curve of DESIGN.md §10; trains.ts scales them to the map.
// The roster runs from 1830 steam to modern electrics, a few models per era. [Ours, on the RR curve]

export type LocoWork = 'passengers' | 'freight' | 'mixed';
export type LocoPower = 'steam' | 'diesel' | 'electric';

export interface LocoModel {
  id: string;
  name: string;
  wheels: string;
  /** First year it can be bought. */
  year: number;
  /** Top speed on level track with a light train, km/h. */
  topSpeed: number;
  /** Cars it can haul at full speed; more cars slow it down. */
  pull: number;
  price: number;
  /** What it is built for (DESIGN.md §10). */
  work: LocoWork;
  /** Maintenance a year when new; it rises as the engine ages. */
  maintenance: number;
  blurb: string;
  /** Steam unless given. Steam engines run with a tender. */
  power?: LocoPower;
  /** Steam with a streamlined casing. */
  streamlined?: boolean;
  colors: { body: number; accent: number; trim: number };
}

export const LOCOS: LocoModel[] = [
  {
    id: 'lark',
    name: 'Lark',
    wheels: '0-4-0',
    year: 1830,
    topSpeed: 50,
    pull: 2,
    price: 10_000,
    work: 'passengers',
    maintenance: 500,
    blurb: 'Light and quick: a passenger engine. Struggles with more than two cars.',
    colors: { body: 0x2f5d3a, accent: 0xa8432f, trim: 0xd8b04a },
  },
  {
    id: 'shire',
    name: 'Shire',
    wheels: '0-4-0',
    year: 1830,
    topSpeed: 30,
    pull: 4,
    price: 12_000,
    work: 'freight',
    maintenance: 600,
    blurb: 'Slow but strong: a freight engine that keeps its pace with four cars.',
    colors: { body: 0x2b2b30, accent: 0x5b6f8a, trim: 0xb8b8c0 },
  },
  {
    id: 'drover',
    name: 'Drover',
    wheels: '4-2-0',
    year: 1836,
    topSpeed: 65,
    pull: 3,
    price: 20_000,
    work: 'passengers',
    maintenance: 1_000,
    blurb: 'A leading truck lets it run faster through curves.',
    colors: { body: 0x6a2a2a, accent: 0x2f4f6f, trim: 0xd8b04a },
  },
  {
    id: 'bulwark',
    name: 'Bulwark',
    wheels: '0-6-0',
    year: 1842,
    topSpeed: 50,
    pull: 6,
    price: 25_000,
    work: 'freight',
    maintenance: 1_500,
    blurb: 'Six driving wheels for heavy freight.',
    colors: { body: 0x1f2a24, accent: 0x7a6a3a, trim: 0xb0a080 },
  },
  {
    id: 'yeoman',
    name: 'Yeoman',
    wheels: '4-4-0',
    year: 1848,
    topSpeed: 80,
    pull: 4,
    price: 30_000,
    work: 'mixed',
    maintenance: 2_000,
    blurb: 'The all-rounder of the age: as happy with freight as with passengers.',
    colors: { body: 0x23415f, accent: 0xa8432f, trim: 0xe0c060 },
  },
  {
    id: 'courier',
    name: 'Courier',
    wheels: '4-4-0',
    year: 1857,
    topSpeed: 95,
    pull: 4,
    price: 36_000,
    work: 'passengers',
    maintenance: 2_500,
    blurb: 'Tall drivers for express passengers and mail.',
    colors: { body: 0x5a1f3a, accent: 0x2a2a2a, trim: 0xe8d080 },
  },
  {
    id: 'hauler',
    name: 'Hauler',
    wheels: '2-6-0',
    year: 1863,
    topSpeed: 70,
    pull: 8,
    price: 40_000,
    work: 'freight',
    maintenance: 3_000,
    blurb: 'Pulls long freight trains up grades.',
    colors: { body: 0x2a2a2a, accent: 0x8a2a1a, trim: 0xc0c0c0 },
  },
  {
    id: 'consul',
    name: 'Consul',
    wheels: '4-6-0',
    year: 1872,
    topSpeed: 105,
    pull: 7,
    price: 48_000,
    work: 'mixed',
    maintenance: 3_500,
    blurb: 'Fast and strong: the best of early steam.',
    colors: { body: 0x1e3a2a, accent: 0xb8862a, trim: 0xe8d8a0 },
  },
  // ----- late steam -----
  L('herald', 'Herald', '4-4-0', 1880, 115, 5, 52_000, 'passengers', 3_200, 'A taller boiler and big drivers: the express engine of the 1880s.', 0x2a3f6a, 0xb03a2a, 0xe0c060),
  L('ridgeback', 'Ridgeback', '2-8-0', 1884, 60, 10, 55_000, 'freight', 3_600, 'Eight driving wheels: drags long coal and ore trains at a steady pace.', 0x262626, 0x5a3a2a, 0xa0a0a0),
  L('swift', 'Swift', '4-4-2', 1893, 130, 6, 60_000, 'passengers', 3_800, 'A wide firebox over a trailing axle: built for speed.', 0x3a1f4a, 0x2a2a2a, 0xe8d080),
  L('ironside', 'Ironside', '2-8-2', 1902, 75, 12, 64_000, 'freight', 4_000, 'The heavy freight engine of the new century.', 0x1e1e22, 0x6a2a1a, 0xb8b8c0),
  L('statesman', 'Statesman', '4-6-2', 1910, 145, 8, 70_000, 'passengers', 4_200, 'Six drivers and a big boiler: crack expresses between the great cities.', 0x1f4a3a, 0xb8862a, 0xe8d8a0),
  L('drummer', 'Drummer', '2-8-4', 1925, 120, 12, 78_000, 'mixed', 4_600, 'Super-power steam: fast and strong with any train.', 0x2a2a30, 0x8a6a2a, 0xd0c090),
  L('kestrel', 'Kestrel', '4-6-4', 1937, 165, 9, 84_000, 'passengers', 4_800, 'Streamlined steam: the fastest steam engine on the roster.', 0x3a5a8a, 0xd8d8e0, 0xf0d060, { streamlined: true }),
  L('goliath', 'Goliath', '2-6-6-4', 1941, 110, 16, 90_000, 'freight', 5_200, 'Two sets of drivers under one boiler: the last word in freight steam.', 0x1a1a1a, 0x4a4a4a, 0xa0a0a0),
  // ----- diesel -----
  L('silverline', 'Silverline', 'A1A-A1A', 1936, 160, 8, 85_000, 'passengers', 3_800, 'A diesel streamliner: no water stops, no coal, less upkeep.', 0xc8ccd2, 0xb03a2a, 0x2a2a30, { power: 'diesel' }),
  L('workhorse', 'Workhorse', 'Bo-Bo', 1949, 105, 14, 88_000, 'freight', 3_400, 'A plain hood diesel that hauls anything, cheaply.', 0x2a4a7a, 0xe8c040, 0x1e1e22, { power: 'diesel' }),
  L('meridian', 'Meridian', 'Co-Co', 1955, 140, 14, 92_000, 'mixed', 3_600, 'Six-axle diesel: fast enough for passengers, strong enough for coal.', 0x8a2a2a, 0xe0e0e0, 0x2a2a2a, { power: 'diesel' }),
  L('vanguard', 'Vanguard', 'Co-Co', 1968, 120, 18, 110_000, 'freight', 3_800, 'High-horsepower freight diesel for unit trains.', 0x2a5a3a, 0xf0d040, 0x1e1e22, { power: 'diesel' }),
  L('liberty', 'Liberty', 'Bo-Bo', 1975, 175, 10, 105_000, 'passengers', 3_700, 'A passenger diesel built for long-distance comfort.', 0x3a4a8a, 0xd02a2a, 0xe8e8f0, { power: 'diesel' }),
  L('juggernaut', 'Juggernaut', 'Co-Co', 1990, 125, 24, 140_000, 'freight', 4_000, 'Modern freight diesel: pulls the longest trains on the map.', 0xe08a2a, 0x2a2a2a, 0xe8e8e8, { power: 'diesel' }),
  // ----- electric -----
  L('volta', 'Volta', 'Bo-Bo', 1958, 190, 10, 120_000, 'passengers', 3_300, 'Electric power: quiet, quick off the mark, cheap to run.', 0x1e5a8a, 0xe8e8e8, 0xd0d0d0, { power: 'electric' }),
  L('halcyon', 'Halcyon', 'Bo-Bo', 1983, 230, 10, 140_000, 'passengers', 3_000, 'A high-speed electric for intercity expresses.', 0xe8e8ec, 0xc02a2a, 0x3a3a40, { power: 'electric' }),
  L('dynamo', 'Dynamo', 'Co-Co', 1986, 140, 20, 135_000, 'mixed', 3_200, 'A heavy electric for freight and passengers alike.', 0x3a3a42, 0xe0a020, 0xd0d0d0, { power: 'electric' }),
  L('zenith', 'Zenith', 'Bo-Bo', 2000, 300, 8, 180_000, 'passengers', 3_000, 'The fastest train on the roster: 300 km/h between the big cities.', 0xf0f0f4, 0x2a4a9a, 0x2a2a30, { power: 'electric' }),
];

function L(
  id: string,
  name: string,
  wheels: string,
  year: number,
  topSpeed: number,
  pull: number,
  price: number,
  work: LocoWork,
  maintenance: number,
  blurb: string,
  body: number,
  accent: number,
  trim: number,
  extra: Partial<LocoModel> = {},
): LocoModel {
  return { id, name, wheels, year, topSpeed, pull, price, work, maintenance, blurb, colors: { body, accent, trim }, ...extra };
}

export const powerOf = (m: LocoModel): LocoPower => m.power ?? 'steam';

/** A model stays on sale this many years after it first appears. [Ours] */
export const ON_SALE_YEARS = 40;

/** Each car carries one cargo, so a car type is the cargo it carries. */
export type CarType = CargoId;

export const CARS: Record<CarType, { name: string; short: string; price: number; cargo: string }> = Object.fromEntries(
  CARGO_IDS.map((c) => [c, { name: CARGO[c].car, short: CARGO[c].short, price: CARGO[c].carPrice, cargo: CARGO[c].name }]),
) as Record<CarType, { name: string; short: string; price: number; cargo: string }>;
export const CAR_TYPES = CARGO_IDS;

export const MAX_CARS = 8;
export const MAX_STOPS = 8;
/** Share of the purchase price returned when a train is sold. */
export const SELL_RATE = 0.5;

export function locoById(id: string): LocoModel {
  const l = LOCOS.find((l) => l.id === id);
  if (!l) throw new Error(`No locomotive ${id}`);
  return l;
}

/** Sandbox: every engine is on sale, whatever the year. */
export const showroom = { everything: false, heritageFrom: Infinity };

/**
 * Models on sale in a year: each for ON_SALE_YEARS after it appears, but the newest of each
 * kind of work stays on sale until something replaces it.
 */
export function availableLocos(year: number): LocoModel[] {
  if (showroom.everything) return LOCOS;
  const out = LOCOS.filter((l) => l.year <= year);
  const newest = new Set((['passengers', 'freight', 'mixed'] as LocoWork[]).map((w) => out.filter((l) => l.work === w).sort((a, b) => b.year - a.year)[0]?.id));
  // Heritage: rebuilt steam comes back on sale for the tourist lines.
  return out.filter((l) => year - l.year < ON_SALE_YEARS || newest.has(l.id) || (year >= showroom.heritageFrom && powerOf(l) === 'steam' && l.year >= 1890));
}

/** The engine on sale that pulls these cars fastest; of equals, the cheaper. A freight engine for freight only where it is as quick. */
export function bestLoco(cars: CarType[], year: number, owner = 0): LocoModel {
  return [...availableLocos(year)].sort((a, b) => levelSpeed(b, cars, owner) - levelSpeed(a, cars, owner) || a.price - b.price)[0];
}

/** Models that first go on sale in this year. */
export const newLocosIn = (year: number): LocoModel[] => LOCOS.filter((l) => l.year === year && year > 1830);

const isPassengerCar = (c: CarType): boolean => c === 'passengers' || c === 'mail';

/**
 * Speed on level, straight track: full speed up to `pull` cars, then slower. An engine
 * hauling the wrong kind of train does worse (DESIGN.md §10): a passenger engine pulls 25%
 * fewer freight cars, a freight engine runs 15% slower with passengers or mail.
 * `cars` may be a count (all of the engine's own kind) or the list of cars.
 */
export function levelSpeed(loco: LocoModel, cars: number | CarType[], owner = 0): number {
  const list = typeof cars === 'number' ? null : cars;
  const n = list ? list.length : (cars as number);
  let pull = loco.pull * RATES[owner].pull;
  let top = loco.topSpeed;
  if (list && loco.work === 'passengers' && list.some((c) => !isPassengerCar(c))) pull *= 0.75;
  if (list && loco.work === 'freight' && list.some(isPassengerCar)) top *= 0.85;
  if (n <= pull) return top;
  return top * (pull / n) ** 0.7;
}

/** Maintenance grows by this share for every year of age. */
export const AGEING = 0.06;
/** Running cost of each car, a year. */
export const CAR_RUNNING_COST = 400;

/** Yearly running cost of a train: the engine's maintenance, rising with age, plus its cars. */
export function runningCostPerYear(loco: LocoModel, cars: number, ageYears: number, owner = 0): number {
  return Math.round((loco.maintenance * (1 + AGEING) ** Math.max(0, ageYears) + cars * CAR_RUNNING_COST) * RATES[owner].maintenance);
}

export const WORK_NAMES: Record<LocoWork, string> = { passengers: 'Passenger', freight: 'Freight', mixed: 'Mixed' };

export function trainPrice(loco: LocoModel, cars: CarType[], owner = 0): number {
  return priced(loco.price + cars.reduce((sum, c) => sum + CARS[c].price, 0), owner);
}
