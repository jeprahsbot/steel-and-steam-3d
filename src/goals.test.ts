import { afterEach, describe, expect, it } from 'vitest';
import { CARGO_IDS, type CargoId } from './cargo';
import { payRate } from './economy';
import { ERA_YEARS, checkGoals, finalScore, goalMet, goalScore, goalText, makeGoals, type Goal, type GoalContext } from './goals';
import { generateWorld } from './mapgen';
import { LEVELS, RATES, resetRates } from './rates';
import { availableLocos, locoById, showroom, trainPrice } from './rolling';
import { DEFAULT_SETTINGS } from './settings';
import { placeHome, stationPrice } from './stations';
import { T } from './terrain';
import { planPath, tilePrice } from './track';
import { Kind } from './world';

afterEach(() => {
  resetRates();
  showroom.everything = false;
});

describe('goals', () => {
  const world = generateWorld();
  const S = { ...DEFAULT_SETTINGS, startYear: 1830, endYear: 1890 };
  const ctx = (hauled: Partial<Record<CargoId, number>> = {}, joined = false): GoalContext => ({
    world,
    hauled: { ...(Object.fromEntries(CARGO_IDS.map((c) => [c, 0])) as Record<CargoId, number>), ...hauled },
    joined: () => joined,
  });

  it('come three to an era, the same for the same seed, about real towns', () => {
    for (let seed = 0; seed < 40; seed++) {
      for (const home of ['Baltimore', 'Boston', 'Pittsburgh', 'Augusta']) {
        const g = makeGoals(world, { ...S, home }, seed);
        expect(g).toHaveLength(((S.endYear - S.startYear) / ERA_YEARS) * 3);
        expect(makeGoals(world, { ...S, home }, seed)).toEqual(g);
        for (const x of g) {
          expect(goalText(x)).not.toMatch(/undefined/);
          if (x.what.kind === 'link') {
            expect(x.what.b).not.toBe(home);
            const [p, q] = [world.cityByName(home)!, world.cityByName(x.what.b)!];
            expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThanOrEqual(40);
          }
          expect(x.by).toBeLessThan(S.endYear);
          // Nothing is won before the game starts.
          expect(goalMet(x, ctx()), goalText(x)).toBe(false);
        }
      }
    }
  });

  it('are met once, or missed when their time is up, and add to the score', () => {
    const goals: Goal[] = [
      { id: 'a', era: 0, by: 1849, what: { kind: 'haul', cargo: 'coal', loads: 40 }, bonus: 250_000, state: 'open' },
      { id: 'b', era: 0, by: 1849, what: { kind: 'link', a: 'Baltimore', b: 'Boston' }, bonus: 250_000, state: 'open' },
    ];
    expect(checkGoals(goals, 1835, ctx({ coal: 39 }))).toHaveLength(0);
    expect(checkGoals(goals, 1836, ctx({ coal: 40 })).map((g) => g.id)).toEqual(['a']);
    expect(checkGoals(goals, 1837, ctx({ coal: 40 }))).toHaveLength(0);
    expect(goalScore(goals)).toBe(250_000);
    expect(checkGoals(goals, 1850, ctx()).map((g) => g.state)).toEqual(['missed']);
    expect(goalScore(goals)).toBe(250_000);
    // One reached in the last weeks of its time is seen at the first check of the new year, and counts.
    goals[1].state = 'open';
    expect(checkGoals(goals, 1850, ctx({}, true)).map((g) => g.state)).toEqual(['met']);
  });

  it('count harder levels and more rivals for more', () => {
    const easy = finalScore(2_000_000, [], { ...S, level: 0, rivals: 0 });
    const hard = finalScore(2_000_000, [], { ...S, level: 4, rivals: 3 });
    expect(easy.total).toBe(2_000_000);
    expect(hard.total).toBe(Math.round(2_000_000 * 4.3));
    expect(finalScore(-50_000, [], { ...S, level: 4 }).total).toBe(-50_000);
  });
});

describe('levels', () => {
  it('raise what the player pays and lower what trains earn, but not for rivals', () => {
    const lark = locoById('lark');
    const base = [tilePrice(T.Clear, Kind.Plain), stationPrice('depot'), trainPrice(lark, ['mail'])];
    Object.assign(RATES[0], { cost: LEVELS[4].cost, pay: LEVELS[4].pay });
    expect([tilePrice(T.Clear, Kind.Plain), stationPrice('depot'), trainPrice(lark, ['mail'])]).toEqual(base.map((n) => 2 * n));
    expect([tilePrice(T.Clear, Kind.Plain, 1), stationPrice('depot', 1), trainPrice(lark, ['mail'], 1)]).toEqual(base);
    expect(payRate('coal', 0)).toBe(0.5);
    expect(payRate('coal', 1)).toBe(1);
  });

  it('charge what the plan and the station check show', () => {
    Object.assign(RATES[0], { cost: 1.5 });
    const world = generateWorld();
    const home = placeHome(world, 'Baltimore')!;
    const plan = planPath(world, { x: home.x + 20, y: home.y + 20 }, { x: home.x + 24, y: home.y + 20 }, { bridge: 'stone', mountains: 'over' });
    expect(plan.total).toBe(plan.steps.reduce((s, p) => s + p.cost, 0) + plan.moves.reduce((s, m) => s + m.fee, 0));
  });

  it('put every engine on sale in the sandbox', () => {
    expect(availableLocos(1830).length).toBe(2);
    showroom.everything = true;
    expect(availableLocos(1830).some((l) => l.id === 'zenith')).toBe(true);
  });
});
