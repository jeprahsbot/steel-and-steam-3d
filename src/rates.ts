// What each railroad pays and earns against the standard figures: the difficulty level sets the
// player's (DESIGN.md §15), and patents move anyone's (§13). Pure rules: no Pixi, no DOM.

export interface Rates {
  /** Multiplies every price: track, stations, trains, fees. */
  cost: number;
  /** On top of `cost`, for these alone. */
  track: number;
  tunnel: number;
  bridge: number;
  /** Trains' running costs. */
  maintenance: number;
  /** Multiplies everything a train is paid. */
  pay: number;
  passengerPay: number;
  /** Food, grain and livestock. */
  perishablePay: number;
  /** Speed up a steep grade, and round a bend. */
  climb: number;
  curve: number;
  /** Cars an engine pulls before it slows. */
  pull: number;
}

export const STANDARD: Rates = { cost: 1, track: 1, tunnel: 1, bridge: 1, maintenance: 1, pay: 1, passengerPay: 1, perishablePay: 1, climb: 1, curve: 1, pull: 1 };

/** One set for each railroad: 0 the player, 1 to 3 the rivals. */
export const RATES: Rates[] = [0, 1, 2, 3].map(() => ({ ...STANDARD }));

export function resetRates(): void {
  for (const r of RATES) Object.assign(r, STANDARD);
}

/** The five levels (DESIGN.md §15). [RR; starting cash Ours] */
export interface Level {
  name: string;
  text: string;
  cost: number;
  pay: number;
  cash: number;
  /** Multiplies the final score. [Ours] */
  score: number;
}
export const LEVELS: Level[] = [
  { name: 'Fireman', text: 'Standard prices and pay. Room to learn.', cost: 1, pay: 1, cash: 1_000_000, score: 1 },
  { name: 'Engineer', text: 'Prices a quarter higher, pay an eighth lower.', cost: 1.25, pay: 0.875, cash: 900_000, score: 1.5 },
  { name: 'Conductor', text: 'Prices half as much again, pay a quarter lower.', cost: 1.5, pay: 0.75, cash: 800_000, score: 2 },
  { name: 'Superintendent', text: 'Prices three quarters higher, pay down by three eighths.', cost: 1.75, pay: 0.625, cash: 700_000, score: 3 },
  { name: 'President', text: 'Double prices, half pay. Every line must earn its keep.', cost: 2, pay: 0.5, cash: 600_000, score: 4 },
];

/** A standard price as this railroad pays it. */
export const priced = (n: number, owner = 0): number => Math.round(n * RATES[owner].cost);
