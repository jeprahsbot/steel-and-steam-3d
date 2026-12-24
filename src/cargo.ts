// Cargo, industries and delivery pay (DESIGN.md §6–8). Pure data and formulas: no PixiJS or DOM.
//
// Amounts are carloads: one car holds one load. Production is in loads per month.

export type CargoId =
  | 'passengers'
  | 'mail'
  | 'coal'
  | 'steel'
  | 'goods'
  | 'grain'
  | 'livestock'
  | 'food'
  | 'wood'
  | 'paper'
  | 'oil'
  | 'fuel';

export interface CargoInfo {
  name: string;
  /** One letter for compact lists. */
  short: string;
  /** The car that carries it. */
  car: string;
  carPrice: number;
  /**
   * Passengers and mail: dollars per load per km of distance. Freight: dollars
   * per load, whatever the distance, at a normal market (DESIGN.md §8).
   */
  price: number;
  /** True for passengers and mail, which are paid by distance. */
  byDistance: boolean;
  /** Freight: days a load keeps its full price; it loses value after that. */
  keeps: number;
}

export const CARGO: Record<CargoId, CargoInfo> = {
  passengers: { name: 'Passengers', short: 'P', car: 'Passenger coach', carPrice: 3_000, price: 14.4, byDistance: true, keeps: 0 },
  mail: { name: 'Mail', short: 'M', car: 'Mail van', carPrice: 3_000, price: 19.8, byDistance: true, keeps: 0 },
  coal: { name: 'Coal', short: 'C', car: 'Coal hopper', carPrice: 2_000, price: 1_800, byDistance: false, keeps: 60 },
  steel: { name: 'Steel', short: 'S', car: 'Flatcar (steel)', carPrice: 2_500, price: 3_600, byDistance: false, keeps: 45 },
  goods: { name: 'Goods', short: 'G', car: 'Boxcar', carPrice: 2_500, price: 4_500, byDistance: false, keeps: 30 },
  grain: { name: 'Grain', short: 'R', car: 'Grain car', carPrice: 2_000, price: 2_000, byDistance: false, keeps: 45 },
  livestock: { name: 'Livestock', short: 'L', car: 'Stock car', carPrice: 2_500, price: 2_400, byDistance: false, keeps: 20 },
  food: { name: 'Food', short: 'F', car: 'Refrigerator car', carPrice: 3_000, price: 3_800, byDistance: false, keeps: 15 },
  wood: { name: 'Wood', short: 'W', car: 'Log car', carPrice: 2_000, price: 1_800, byDistance: false, keeps: 60 },
  paper: { name: 'Paper', short: 'A', car: 'Boxcar (paper)', carPrice: 2_500, price: 3_400, byDistance: false, keeps: 45 },
  oil: { name: 'Oil', short: 'O', car: 'Tank car (oil)', carPrice: 3_000, price: 2_400, byDistance: false, keeps: 45 },
  fuel: { name: 'Fuel', short: 'U', car: 'Tank car (fuel)', carPrice: 3_000, price: 3_800, byDistance: false, keeps: 30 },
};
export const CARGO_IDS = Object.keys(CARGO) as CargoId[];

/** What towns supply and want. */
export const TOWN_SUPPLIES: CargoId[] = ['passengers', 'mail'];
/** A town cargo is wanted once the catchment holds at least this many town tiles. */
export const TOWN_WANTS: Partial<Record<CargoId, number>> = { passengers: 1, mail: 1, food: 2, goods: 3, paper: 3, fuel: 3 };
/** Loads per town tile per month. */
export const TOWN_RATE: Partial<Record<CargoId, number>> = { passengers: 0.4, mail: 0.1 };

export type IndustryKind =
  | 'coalMine'
  | 'loggingCamp'
  | 'grainFarm'
  | 'cattleRanch'
  | 'oilWell'
  | 'steelMill'
  | 'factory'
  | 'foodPlant'
  | 'paperMill'
  | 'refinery';

export interface IndustryInfo {
  name: string;
  produces: CargoId | null;
  consumes: CargoId[];
  /** Loads per month per level, for industries that dig or grow their cargo. */
  base: number;
}

export const INDUSTRY: Record<IndustryKind, IndustryInfo> = {
  coalMine: { name: 'Coal mine', produces: 'coal', consumes: [], base: 4 },
  loggingCamp: { name: 'Logging camp', produces: 'wood', consumes: [], base: 4 },
  grainFarm: { name: 'Grain farm', produces: 'grain', consumes: [], base: 3 },
  cattleRanch: { name: 'Cattle ranch', produces: 'livestock', consumes: [], base: 3 },
  oilWell: { name: 'Oil well', produces: 'oil', consumes: [], base: 3 },
  steelMill: { name: 'Steel mill', produces: 'steel', consumes: ['coal'], base: 0 },
  factory: { name: 'Factory', produces: 'goods', consumes: ['steel'], base: 0 },
  foodPlant: { name: 'Food plant', produces: 'food', consumes: ['grain', 'livestock'], base: 0 },
  paperMill: { name: 'Paper mill', produces: 'paper', consumes: ['wood'], base: 0 },
  refinery: { name: 'Refinery', produces: 'fuel', consumes: ['oil'], base: 0 },
};
export const INDUSTRY_KINDS = Object.keys(INDUSTRY) as IndustryKind[];
export const MAX_LEVEL = 3;
/** Loads of output a processing industry makes from each load delivered to it. */
export const PROCESS_YIELD = 1;

/** The speed (km a day, door to door) that earns exactly the base rate. About 50 km/h. */
export const REFERENCE_PACE = 8.3;
/** Passengers and mail are paid for at least this many km. */
export const MIN_PAID_KM = 5;

/** Passengers and mail: fast trips pay more, slow ones less (0.5 to 1.4). */
export function speedFactor(distance: number, days: number): number {
  const pace = distance / Math.max(days, 0.25);
  return Math.min(1.4, Math.max(0.5, pace / REFERENCE_PACE));
}

/** Freight: full price while fresh, then down to half by four times as long. */
export function lateFactor(cargo: CargoId, days: number): number {
  const keeps = CARGO[cargo].keeps;
  if (days <= keeps) return 1;
  return Math.max(0.5, 1 - (0.5 * (days - keeps)) / (3 * keeps));
}

/** The market: each load delivered anywhere lowers a cargo's price a little; it recovers over a couple of months. */
export const MARKET_MIN = 0.4;
export const MARKET_RECOVERY = 1 / 60;
export function marketDrop(cargo: CargoId): number {
  return CARGO[cargo].byDistance ? 0.001 : 0.005;
}

/** What one delivery pays. `market` is the cargo's market level, MARKET_MIN to 1. */
/** `distance` is straight-line km between the two stations. */
export function deliveryPay(cargo: CargoId, loads: number, distance: number, days: number, market: number): number {
  const c = CARGO[cargo];
  const base = c.byDistance ? c.price * Math.max(MIN_PAID_KM, distance) * speedFactor(distance, days) : c.price * lateFactor(cargo, days);
  return Math.round(base * loads * market);
}

/** Bonus for the first passengers carried between two towns. */
export function firstLinkBonus(distance: number): number {
  return Math.round(10_000 + 180 * distance);
}

/** Days in a month, for converting monthly rates. */
export const MONTH_DAYS = 30;
