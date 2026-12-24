// The optional settings that make life harder or odder (DESIGN.md §3, §5, §10, §17): floods and
// wooden trestles, and heritage steam. Breakdowns live with the trains (trains.ts). Pure rules.

import { powerOf, locoById } from './rolling';
import { removeAt } from './track';
import type { Train, TrainSystem } from './trains';
import { Kind, type Tile, type World } from './world';

/** Months with floods: March to May. */
const FLOOD_MONTHS = [2, 3, 4];
/** Chance that one trestle square goes in each of them: about one in eleven a year. [Ours] */
export const FLOOD_CHANCE = 0.03;

export interface Washout {
  at: Tile;
  owner: number;
  /** The train that was on it, now lost. */
  lost: Train | null;
  tiles: Tile[];
}

/** One month's floods: which trestles go. A train on one goes with it; one still on its way is flagged down in time. */
export function floods(world: World, trains: TrainSystem, month: number, rnd: () => number): Washout[] {
  if (!FLOOD_MONTHS.includes(month % 12)) return [];
  const out: Washout[] = [];
  for (let i = 0; i < world.kind.length; i++) {
    if (world.kind[i] !== Kind.WoodenBridge || !world.track[i] || rnd() >= FLOOD_CHANCE) continue;
    const at = { x: i % world.w, y: Math.floor(i / world.w) };
    const riders = trains.trains.filter((t) => t.state === 'running' && trains.vehicles(t).some((v) => Math.floor(v.x) === at.x && Math.floor(v.y) === at.y));
    const on = riders[0] ?? null;
    // A bridge that any other train is on or due over holds a while longer.
    let due = riders.length > 1;
    for (let k = 0; k < 8; k++) due ||= (trains.booked.get(i * 8 + k) ?? []).some((id) => id !== on?.id);
    if (due) continue;
    const owner = world.owner[i];
    if (on) trains.sell(on);
    const tiles: Tile[] = [];
    // All its tracks go at once.
    while (world.track[i]) tiles.push(...removeAt(world, at.x, at.y).tiles);
    out.push({ at, owner, lost: on, tiles });
  }
  return out;
}

/** Heritage: from this year steam draws tourists. */
export const HERITAGE_YEAR = 1986;
/** What passengers pay behind a steam engine then. [Ours] */
export const HERITAGE_PAY = 2.5;

export const isHeritage = (t: Pick<Train, 'locoId'>, year: number, on: boolean): boolean => on && year >= HERITAGE_YEAR && powerOf(locoById(t.locoId)) === 'steam';
