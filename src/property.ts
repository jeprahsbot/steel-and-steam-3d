// Owning industries (DESIGN.md §7): what they cost, what they earn, and building new ones.
// Pure rules: no Pixi, no DOM.

import { INDUSTRY, INDUSTRY_KINDS, type IndustryKind } from './cargo';
import type { Economy } from './economy';
import { priced } from './rates';
import { T, TERRAIN } from './terrain';
import { TOWN_REACH, industriesOf, townNear, type CitySize } from './towns';
import { INDUSTRY_SPAN, type City, type Industry, type Tile, type World } from './world';

/** The owner's share of the pay for every carload an industry sends or receives, on top of what the train earns. [RR; share Ours] */
export const OWNER_SHARE = 0.2;
/** Price: this many years of the owner's share at last year's traffic, but at least this much for each size. [Ours] */
export const PRICE_YEARS = 8;
export const MIN_PRICE = 100_000;
export const BUILD_PRICE = 500_000;
/** Industries a town has room for, by size: village, town, city, metropolis. [Ours] */
export const LOTS: Record<CitySize, number> = { 0: 0, 1: 1, 2: 2, 3: 4 };

/** Who owns an industry: a railroad id, or null for its founders. */
export const industryOwner = (ind: Industry): number | null => ind.owner ?? null;

/** The best twelve months' view of its traffic: last year's, or this year's if that is already more. */
export function yearlyShare(ind: Industry, economy: Economy): number {
  const t = economy.industryTrade.get(ind.id);
  return t ? Math.max(t.last, t.year) * OWNER_SHARE : 0;
}

export function industryPrice(ind: Industry, economy: Economy, owner = 0): number {
  const n = Math.max(priced(MIN_PRICE * ind.level, owner), PRICE_YEARS * yearlyShare(ind, economy));
  return Math.round(n / 5_000) * 5_000;
}

/** Plants that can be built in a town, with why not where they can't. */
export function buildableIn(world: World, c: City): { kind: IndustryKind; why: string | null }[] {
  const here = industriesOf(world, c);
  const made = new Set(here.map((i) => INDUSTRY[i.kind].produces));
  return INDUSTRY_KINDS.filter((k) => !INDUSTRY[k].base).map((kind) => {
    let why: string | null = null;
    if (here.length >= LOTS[c.size]) why = 'no lot free';
    else if (here.some((i) => i.kind === kind)) why = 'there is one already';
    else if (INDUSTRY[kind].consumes.some((g) => made.has(g))) why = `${c.name} already makes what it needs`;
    return { kind, why };
  });
}

/** The free 2×2 plot nearest the middle of town that its depot will reach. */
export function plotIn(world: World, c: City): Tile | null {
  let best: Tile | null = null;
  let bestD = Infinity;
  const R = 12;
  for (let y = c.y - R; y <= c.y + R; y++) {
    for (let x = c.x - R; x <= c.x + R; x++) {
      const d = Math.hypot(x - c.x, y - c.y);
      if (d >= bestD) continue;
      let free = true;
      for (let dy = 0; dy < INDUSTRY_SPAN && free; dy++)
        for (let dx = 0; dx < INDUSTRY_SPAN && free; dx++) {
          if (!world.inBounds(x + dx, y + dy)) free = false;
          else {
            const i = world.idx(x + dx, y + dy);
            const t = world.t(x + dx, y + dy);
            free = !TERRAIN[t].water && t !== T.Town && t !== T.Mountains && !world.track[i] && !world.stationId[i] && !world.industryId[i];
          }
        }
      if (!free || townNear(world, x, y, TOWN_REACH)?.name !== c.name) continue;
      best = { x, y };
      bestD = d;
    }
  }
  return best;
}

const PLANT: Partial<Record<IndustryKind, string>> = {
  steelMill: 'Steel Works',
  factory: 'Manufacturing Co.',
  foodPlant: 'Packing House',
  paperMill: 'Paper Mill',
  refinery: 'Oil Refinery',
};

/** Builds a small plant in a town for a railroad. Returns it, or why it can't be done. */
export function buildIndustry(world: World, economy: Economy, c: City, kind: IndustryKind, owner: number): Industry | string {
  const b = buildableIn(world, c).find((x) => x.kind === kind);
  if (!b) return 'That can’t be built in a town.';
  if (b.why) return `You can’t build a ${INDUSTRY[kind].name.toLowerCase()} in ${c.name}: ${b.why}.`;
  const at = plotIn(world, c);
  if (!at) return `There is no free ground in ${c.name} for it.`;
  let name = `${c.name} ${PLANT[kind] ?? INDUSTRY[kind].name}`;
  for (let k = 2; world.industries.some((i) => i.name === name); k++) name = `${c.name} ${PLANT[kind]} No. ${k}`;
  const ind = world.addIndustry(kind, name, at.x, at.y, 1);
  ind.town = c.name;
  ind.owner = owner;
  ind.paid = priced(BUILD_PRICE, owner);
  economy.addIndustry(ind);
  return ind;
}
