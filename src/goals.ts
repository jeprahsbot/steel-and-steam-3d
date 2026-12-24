// Goals, the final score and its title (DESIGN.md §14). Pure rules: no Pixi, no DOM.

import { CARGO, INDUSTRY, type CargoId } from './cargo';
import { LEVELS } from './rates';
import type { GameSettings } from './settings';
import { TOWN_SIZES, industriesOf } from './towns';
import { ownerOf, type City, type World } from './world';

export type GoalKind =
  | { kind: 'link'; a: string; b: string }
  | { kind: 'terminal'; town: string }
  | { kind: 'grow'; town: string }
  | { kind: 'haul'; cargo: CargoId; loads: number }
  | { kind: 'towns'; count: number };

export interface Goal {
  id: string;
  /** Which era of the game it belongs to, from 0. */
  era: number;
  /** To be met before the end of this year. */
  by: number;
  what: GoalKind;
  bonus: number;
  state: 'open' | 'met' | 'missed';
}

/** Years in an era: each has three goals. [Ours] */
export const ERA_YEARS = 20;
const GOALS_PER_ERA = 3;
/** A town to join is at least this far from home, in squares (about 110 km). [Ours] */
const MIN_LINK_GOAL = 40;
/** Score for a goal in the first era (each later era's are worth this much more), for all three of an era, and, for every goal of the game, this much an era. [Ours] */
export const GOAL_BONUS = 250_000;
export const ERA_BONUS = 500_000;
export const ALL_BONUS_PER_ERA = 750_000;

const HAUL: [CargoId, number][] = [
  ['passengers', 300],
  ['coal', 40],
  ['food', 25],
  ['steel', 30],
  ['mail', 120],
  ['goods', 40],
  ['paper', 40],
  ['fuel', 50],
];

/** The goals of a game: the same for the same home town, years and seed. */
export function makeGoals(world: World, s: GameSettings, seed: number): Goal[] {
  let a = seed | 0;
  const rnd = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const home = world.cityByName(s.home);
  if (!home) return [];
  const far = (c: City): number => Math.hypot(c.x - home.x, c.y - home.y);
  const near = world.cities.filter((c) => c !== home && c.size > 0).sort((p, q) => far(p) - far(q));
  const goals: Goal[] = [];
  const used = new Set<string>();
  const eras = Math.max(1, Math.ceil((s.endYear - s.startYear) / ERA_YEARS));
  // Reach further out with every era.
  const town = (era: number, big: boolean, link = false): City => {
    const from = Math.min(near.length - 4, Math.floor((near.length * era) / Math.max(4, eras + 1)));
    const pool = near.slice(Math.max(0, from), from + 10).filter((c) => !used.has(c.name) && (!big || c.size > 1) && (!link || far(c) >= MIN_LINK_GOAL));
    const c = pool[Math.floor(rnd() * pool.length)] ?? near.find((n) => !used.has(n.name) && (!link || far(n) >= MIN_LINK_GOAL)) ?? near[0];
    used.add(c.name);
    return c;
  };
  for (let era = 0; era < eras; era++) {
    const by = Math.min(s.endYear - 1, s.startYear + (era + 1) * ERA_YEARS - 1);
    const add = (what: GoalKind): void => {
      goals.push({ id: `${era}-${goals.length}`, era, by, what, bonus: GOAL_BONUS * (era + 1), state: 'open' });
    };
    add({ kind: 'link', a: home.name, b: town(era, true, true).name });
    const [cargo, loads] = HAUL[(era * 2 + Math.floor(rnd() * 2)) % HAUL.length];
    add({ kind: 'haul', cargo, loads: loads * (era + 1) });
    const third = era % 3;
    if (third === 0) add({ kind: 'towns', count: 6 + era * 4 });
    else if (third === 1) add({ kind: 'terminal', town: town(era, true).name });
    else {
      const c = town(era, false);
      add(c.size < 3 ? { kind: 'grow', town: c.name } : { kind: 'terminal', town: c.name });
    }
  }
  return goals.slice(0, eras * GOALS_PER_ERA);
}

export function goalText(g: Goal): string {
  const w = g.what;
  switch (w.kind) {
    case 'link':
      return `Join ${w.a} and ${w.b} by your own line`;
    case 'terminal':
      return `Have a terminal in ${w.town}`;
    case 'grow':
      return `Help ${w.town} grow into a metropolis`;
    case 'haul':
      return `Deliver ${w.loads} loads of ${CARGO[w.cargo].name.toLowerCase()} in one year`;
    case 'towns':
      return `Have depots in ${w.count} towns`;
  }
}

export interface GoalContext {
  world: World;
  hauled: Record<CargoId, number>;
  /** Can a train of yours run between these two towns' stations? */
  joined(a: string, b: string): boolean;
}

/** How far along a goal is, as numbers for a bar, or null if it is all or nothing. */
export function goalProgress(g: Goal, ctx: GoalContext): [number, number] | null {
  const w = g.what;
  if (w.kind === 'haul') return [Math.floor(ctx.hauled[w.cargo]), w.loads];
  if (w.kind === 'towns') return [new Set(ctx.world.stations.filter((s) => ownerOf(s) === 0 && s.town).map((s) => s.town)).size, w.count];
  if (w.kind === 'grow') return [ctx.world.cityByName(w.town)?.size ?? 0, 3];
  return null;
}

export function goalMet(g: Goal, ctx: GoalContext): boolean {
  const w = g.what;
  const p = goalProgress(g, ctx);
  if (p) return p[0] >= p[1];
  if (w.kind === 'link') return ctx.joined(w.a, w.b);
  if (w.kind === 'terminal') return ctx.world.stations.some((s) => ownerOf(s) === 0 && s.town === w.town && s.kind === 'terminal');
  return false;
}

/** Checks the open goals; returns those met or missed just now. */
export function checkGoals(goals: Goal[], year: number, ctx: GoalContext): Goal[] {
  const changed: Goal[] = [];
  for (const g of goals) {
    if (g.state !== 'open') continue;
    // A later era's goal can be met early; one met in the last weeks of its time counts.
    if (goalMet(g, ctx)) g.state = 'met';
    else if (year > g.by) g.state = 'missed';
    else continue;
    changed.push(g);
  }
  return changed;
}

/** Score from goals: each one met, whole eras, and all of them. */
export function goalScore(goals: Goal[]): number {
  if (!goals.length) return 0;
  let n = 0;
  const eras = new Map<number, boolean>();
  for (const g of goals) {
    if (g.state === 'met') n += g.bonus;
    eras.set(g.era, (eras.get(g.era) ?? true) && g.state === 'met');
  }
  for (const all of eras.values()) if (all) n += ERA_BONUS;
  if (goals.every((g) => g.state === 'met')) n += ALL_BONUS_PER_ERA * eras.size;
  return n;
}

export interface Score {
  worth: number;
  goals: number;
  /** From the level and the number of rivals. */
  factor: number;
  total: number;
  title: string;
}

/** Each rival you started against adds this to the score's factor. [Ours] */
export const RIVAL_FACTOR = 0.1;

const TITLES: [number, string][] = [
  [100_000_000, 'Railroad King of the Atlantic'],
  [50_000_000, 'Captain of Industry'],
  [25_000_000, 'Railroad Baron'],
  [12_000_000, 'President of the Line'],
  [6_000_000, 'General Manager'],
  [3_000_000, 'Division Superintendent'],
  [1_500_000, 'Station Master'],
  [750_000, 'Ticket Clerk'],
  [-Infinity, 'Track Walker'],
];

export function finalScore(worth: number, goals: Goal[], s: GameSettings): Score {
  const g = goalScore(goals);
  const factor = LEVELS[s.level].score + RIVAL_FACTOR * s.rivals;
  const total = Math.round((worth + g) * (worth + g > 0 ? factor : 1));
  return { worth, goals: g, factor, total, title: TITLES.find(([n]) => total >= n)![1] };
}

/** A line about a town for choosing a home: its size and works. */
export function townBlurb(world: World, c: City): string {
  const works = industriesOf(world, c).map((i) => INDUSTRY[i.kind].name.toLowerCase());
  return `${TOWN_SIZES[c.size].name}${works.length ? ` with a ${works.join(', a ')}` : ', no industry yet'}`.replace(/a (oil|a)/g, 'an $1');
}
