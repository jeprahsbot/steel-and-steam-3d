import { describe, expect, it } from 'vitest';
import { Economy, emptyLoad } from './economy';
import { MIN_PRICE, OWNER_SHARE, PRICE_YEARS, buildIndustry, buildableIn, industryPrice, plotIn } from './property';
import { buildStation } from './stations';
import { T } from './terrain';
import { buildPlan, planPath } from './track';
import { TrainSystem } from './trains';
import { World } from './world';

function setup() {
  const world = new World(60, 20);
  world.terrain.fill(T.Clear);
  world.setT(40, 9, T.Town);
  world.setT(41, 9, T.Town);
  world.cities.push({ name: 'Ashby', x: 40, y: 9, size: 2 });
  const mine = world.addIndustry('coalMine', 'Hill Colliery', 10, 7, 1);
  mine.town = null;
  const mill = world.addIndustry('steelMill', 'Ashby Steel Works', 43, 7, 1);
  mill.town = 'Ashby';
  buildPlan(world, planPath(world, { x: 5, y: 10 }, { x: 50, y: 10 }, { bridge: 'wooden', mountains: 'over' }));
  const annex = buildStation(world, 10, 10).station;
  const depot = buildStation(world, 40, 10).station;
  const economy = new Economy(world, (d) => Math.floor(d / 365));
  const trains = new TrainSystem(world);
  const t = trains.buy(annex.id, 'shire', ['coal'], []);
  const deliver = () => {
    t.loads = [{ ...emptyLoad(), amount: 1, from: annex.id, day: 0 }];
    economy.events = [];
    economy.unload(t, depot, 5);
    return economy.events.flatMap((e) => (e.type === 'pay' ? [e] : []));
  };
  return { world, economy, mine, mill, deliver };
}

describe('owning industries', () => {
  it('pays the owner a fifth of every carload in or out, on top of the train', () => {
    const { mine, mill, deliver } = setup();
    expect(deliver()).toHaveLength(1);
    mill.owner = 0;
    mine.owner = 2;
    const [train, ...shares] = deliver();
    expect(train).toMatchObject({ line: 'freight', owner: 0 });
    expect(shares.map((s) => [s.line, s.owner, s.amount]).sort()).toEqual([
      ['royalties', 0, Math.round(train.amount * OWNER_SHARE)],
      ['royalties', 2, Math.round(train.amount * OWNER_SHARE)],
    ]);
  });

  it('costs at least the minimum for its size, and more with traffic', () => {
    const { economy, mill, deliver } = setup();
    expect(industryPrice(mill, economy)).toBe(MIN_PRICE);
    let paid = 0;
    for (let k = 0; k < 100; k++) paid += deliver()[0].amount;
    expect(industryPrice(mill, economy)).toBeCloseTo(Math.round((paid * OWNER_SHARE * PRICE_YEARS) / 5_000) * 5_000, -1);
    mill.level = 3;
    expect(industryPrice(mill, economy)).toBeGreaterThanOrEqual(3 * MIN_PRICE);
  });

  it('lets you build a plant in a town with a free lot, but not one the town could feed itself', () => {
    const { world, economy } = setup();
    const c = world.cities[0];
    const can = Object.fromEntries(buildableIn(world, c).map((b) => [b.kind, b.why]));
    expect(can.steelMill).toMatch(/already/);
    expect(can.factory).toMatch(/already makes/);
    expect(can.foodPlant).toBeNull();
    expect(can.coalMine).toBeUndefined();
    const at = plotIn(world, c)!;
    expect(world.track[world.idx(at.x, at.y)]).toBe(0);
    const ind = buildIndustry(world, economy, c, 'foodPlant', 0);
    expect(ind).toMatchObject({ kind: 'foodPlant', town: 'Ashby', owner: 0, level: 1 });
    expect(world.industryAt(at.x, at.y)).toBe(ind);
    // A city has two lots: both are taken now.
    expect(buildIndustry(world, economy, c, 'paperMill', 0)).toMatch(/no lot free/);
    // It works like any other from the next day on.
    economy.update(3, []);
  });
});
