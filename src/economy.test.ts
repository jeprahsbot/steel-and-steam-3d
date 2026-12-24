import { TOWN_SIZES } from './towns';
import { describe, expect, it } from 'vitest';
import { CARGO, MARKET_MIN, deliveryPay, firstLinkBonus, lateFactor, speedFactor } from './cargo';
import { Economy } from './economy';
import { locoById, runningCostPerYear } from './rolling';
import { buildStation, upgradeStation } from './stations';
import { T } from './terrain';
import { SHRINK_DAYS } from './towns';
import { buildPlan, planPath } from './track';
import { TrainSystem, type RouteStop } from './trains';
import { World, type Tile } from './world';

const OPTS = { bridge: 'wooden', mountains: 'over' } as const;
const yearIndex = (day: number): number => Math.floor(day / 365);

function lay(world: World, a: Tile, b: Tile): void {
  const plan = planPath(world, a, b, OPTS);
  if (plan.blocked) throw new Error(plan.blocked);
  buildPlan(world, plan);
}

const stop = (stationId: number, extra: Partial<RouteStop> = {}): RouteStop => ({
  stationId,
  passThrough: false,
  fullLoad: false,
  cars: null,
  ...extra,
});

/**
 * A 40×9 strip: Westville (town tiles round 3,4) and Eastburg (round 36,4), a line along y = 4,
 * a coal mine by the line at 12,2 and a steel mill at 28,2.
 */
function setup() {
  const world = new World(40, 9);
  world.terrain.fill(T.Clear);
  for (const [cx, name] of [
    [3, 'Westville'],
    [36, 'Eastburg'],
  ] as const) {
    for (let y = 3; y <= 5; y++) for (let x = cx - 1; x <= cx + 1; x++) if (y !== 4) world.setT(x, y, T.Town);
    world.cities.push({ name, x: cx, y: 4, size: 1 });
  }
  const mine = world.addIndustry('coalMine', 'Test Colliery', 12, 2, 2);
  const mill = world.addIndustry('steelMill', 'Test Steel Works', 28, 2, 1);
  lay(world, { x: 1, y: 4 }, { x: 38, y: 4 });
  const west = buildStation(world, 3, 4).station;
  const pit = buildStation(world, 12, 4).station;
  const works = buildStation(world, 28, 4).station;
  const east = buildStation(world, 36, 4).station;
  const trains = new TrainSystem(world);
  const econ = new Economy(world, yearIndex);
  trains.cargo = econ;
  const run = (days: number): void => {
    for (let d = 0; d < days * 4; d++) {
      trains.update(0.25);
      econ.update(trains.day, trains.trains);
    }
  };
  return { world, trains, econ, west, pit, works, east, mine, mill, run };
}

describe('pay', () => {
  it('pays passengers and mail by distance and speed', () => {
    expect(deliveryPay('passengers', 1, 100, 10, 1)).toBeGreaterThan(deliveryPay('passengers', 1, 50, 5, 1));
    expect(speedFactor(100, 5)).toBeGreaterThan(speedFactor(100, 40));
    // At the reference pace (8.3 km a day) a full load pays exactly price × km.
    expect(deliveryPay('passengers', 1, 83, 10, 1)).toBe(Math.round(CARGO.passengers.price * 83));
    // The same real distance pays what it did on the first maps ($80 a load per old square of about 5.56 km).
    const km = 15 * 5.56;
    expect(deliveryPay('passengers', 1, km, 10, 1) / (80 * 15)).toBeCloseTo(1, 1);
    expect(firstLinkBonus(km)).toBeCloseTo(10_000 + 1_000 * 15, -2);
  });

  it('pays freight its market price whatever the distance, less when late or when the market is full', () => {
    expect(deliveryPay('coal', 1, 5, 4, 1)).toBe(CARGO.coal.price);
    expect(deliveryPay('coal', 1, 40, 30, 1)).toBe(CARGO.coal.price);
    expect(deliveryPay('goods', 1, 10, 5, 1)).toBeGreaterThan(deliveryPay('steel', 1, 10, 5, 1));
    expect(deliveryPay('steel', 1, 10, 5, 1)).toBeGreaterThan(deliveryPay('coal', 1, 10, 5, 1));
    expect(lateFactor('food', 10)).toBe(1);
    expect(lateFactor('food', 40)).toBeLessThan(1);
    expect(lateFactor('food', 1000)).toBe(0.5);
    expect(deliveryPay('coal', 1, 10, 5, MARKET_MIN)).toBe(Math.round(CARGO.coal.price * MARKET_MIN));
  });
});

describe('stations in the economy', () => {
  it('know what their catchment supplies and accepts', () => {
    const { econ, west, pit, works } = setup();
    const town = econ.report(west);
    expect(town.town?.name).toBe('Westville');
    expect(west.kind).toBe('depot');
    expect(pit.kind).toBe('annex');
    expect(town.supplies.passengers).toBe(2); // a town (not a village) sends 2 loads a month
    expect(town.accepts).toEqual(expect.arrayContaining(['passengers', 'mail', 'food', 'goods']));
    expect(econ.report(pit).supplies.coal).toBe(8); // a size-2 mine, 4 loads a month per size
    expect(econ.report(pit).accepts).not.toContain('coal');
    expect(econ.report(works).accepts).toContain('coal');
  });

  it('only gather cargo when a train calls', () => {
    const { econ, trains, west, east, run } = setup();
    run(10);
    expect(econ.waitingAt(west.id).passengers).toBe(0);
    trains.buy(west.id, 'lark', [], [stop(west.id), stop(east.id)]);
    run(10);
    expect(econ.waitingAt(west.id).passengers).toBeGreaterThan(0.5);
  });
});

describe('trains earning money', () => {
  it('carry passengers between towns, get paid, and earn the first-link bonus once', () => {
    const { econ, trains, west, east, run } = setup();
    const t = trains.buy(west.id, 'lark', ['passengers', 'passengers'], [stop(west.id), stop(east.id)]);
    run(200);
    const pays = econ.events.filter((e) => e.type === 'pay');
    expect(pays.length).toBeGreaterThan(5);
    const bonuses = econ.events.filter((e) => e.type === 'toast' && /first passengers/i.test(e.text));
    expect(bonuses).toHaveLength(1);
    const money = econ.trainMoney.get(t.id)!;
    expect(money.total.income).toBeGreaterThan(firstLinkBonus(33));
    expect(money.total.costs).toBeGreaterThan(0);
    // 200 days of running costs: between the new engine's rate and its rate a year on.
    const days = Math.floor(trains.day);
    expect(money.total.costs).toBeGreaterThan((runningCostPerYear(locoById('lark'), 2, 0) * days) / 365 - 1);
    expect(money.total.costs).toBeLessThan((runningCostPerYear(locoById('lark'), 2, 1) * days) / 365);
  });

  it('feeds coal to the steel mill, which then makes steel for the next train', () => {
    const { econ, trains, pit, works, run } = setup();
    trains.buy(pit.id, 'shire', ['coal', 'coal', 'steel'], [stop(pit.id), stop(works.id)]);
    run(240);
    const coalPaid = econ.events.some((e) => e.type === 'pay' && e.text === 'Coal');
    expect(coalPaid).toBe(true);
    // The mill turned the coal into steel, which waits at its station or rode off.
    const made = econ.waitingAt(works.id).steel + econ.events.filter((e) => e.type === 'pay' && e.text === 'Steel').length;
    expect(made).toBeGreaterThan(0);
  });

  it('lowers the market price of what it delivers, which then recovers', () => {
    const { econ, trains, pit, works, run } = setup();
    const t = trains.buy(pit.id, 'shire', ['coal', 'coal'], [stop(pit.id), stop(works.id)]);
    run(240);
    expect(econ.market.coal).toBeLessThan(1);
    expect(econ.market.passengers).toBe(1);
    trains.sell(t);
    const low = econ.market.coal;
    run(90);
    expect(econ.market.coal).toBeGreaterThan(low);
  });

  it('waits for cargo that never comes there when a full-load train has the wrong cars', () => {
    const { trains, pit, works, run } = setup();
    const t = trains.buy(pit.id, 'shire', ['coal', 'steel'], [stop(works.id), stop(pit.id, { fullLoad: true })]);
    run(120);
    // The steel car never fills at a coal mine: it says so, as a problem.
    expect(t.status).toMatch(/nothing here fills its cars/);
    expect(t.problem).toBe(true);
  });

  it('waits at a full-load stop until every car is full', () => {
    const { econ, trains, pit, works, mine, run } = setup();
    mine.level = 1; // 4 loads a month
    // Eight cars: more than the coal that piles up while it makes its first trip.
    // A fast freight engine, so it is back before the pit's stockpile (8 loads) fills.
    const t = trains.buy(pit.id, 'hauler', Array(8).fill('coal'), [stop(works.id), stop(pit.id, { fullLoad: true })]);
    // First trip to the works and back, then it waits at the pit.
    let sawLoading = false;
    for (let d = 0; d < 120 && !sawLoading; d++) {
      run(1);
      if (/Loading at/.test(t.status)) sawLoading = true;
    }
    expect(sawLoading).toBe(true);
    // The mine makes 4 loads a month: it tops up and leaves within two months, full.
    let left = false;
    for (let d = 0; d < 60 && !left; d++) {
      run(1);
      if (t.state === 'running') left = true;
    }
    expect(left).toBe(true);
    expect(t.loads.every((l) => l.amount > 0.99)).toBe(true);
    expect(econ.waitingAt(pit.id).coal).toBeLessThan(1);
  });

  it('keeps cargo the station does not want, and drops cargo back where it started', () => {
    const { econ, trains, west, pit, run } = setup();
    // Coal loaded nowhere (the pit isn't on this route): the coal car stays empty, the coach works.
    trains.buy(west.id, 'lark', ['passengers', 'coal'], [stop(west.id), stop(pit.id)]);
    run(120);
    // The colliery has no town, so passengers from Westville can't get off there: no passenger pay.
    expect(econ.events.some((e) => e.type === 'pay' && e.text === 'Passengers')).toBe(false);
  });
});

describe('stations', () => {
  it('pay more for passengers and mail when upgraded, averaged over both ends', () => {
    const { econ, west, east } = setup();
    expect(econ.stationBonus('passengers', west, east)).toBe(1);
    upgradeStation(west);
    expect(econ.stationBonus('passengers', west, east)).toBe(1.125);
    expect(econ.stationBonus('mail', west, east)).toBe(1.125);
    upgradeStation(west);
    upgradeStation(east);
    expect(econ.stationBonus('passengers', west, east)).toBe(1.375);
    expect(econ.stationBonus('coal', west, east)).toBe(1);
  });

  it('count time from when cargo appears, and cap what waits by the size of the place', () => {
    const { econ, trains, west, east, run } = setup();
    trains.buy(west.id, 'lark', [], [stop(west.id), stop(east.id)]);
    run(200);
    const w = econ.waitingAt(west.id);
    expect(w.passengers).toBeCloseTo(8, 5); // a town holds 8 loads
    // Full for months: the oldest is given up, so on average it has waited about half the time it takes to fill (120 days).
    const age = trains.day - econ.bornAt(west.id, 'passengers');
    expect(age).toBeGreaterThan(40);
    expect(age).toBeLessThan(80);
  });

  it('keep a monthly price history for the Goods report', () => {
    const { econ, run } = setup();
    run(95);
    expect(econ.priceHistory.coal).toHaveLength(4);
  });
});

describe('running costs', () => {
  it('rise with the engine\'s age', () => {
    const lark = locoById('lark');
    expect(runningCostPerYear(lark, 0, 0)).toBe(500);
    expect(runningCostPerYear(lark, 2, 0)).toBe(1_300);
    expect(runningCostPerYear(lark, 0, 10)).toBe(Math.round(500 * 1.06 ** 10));
  });
});

describe('growth', () => {
  it('grows a town by the carloads delivered to it', () => {
    const { econ, world } = setup();
    const town = world.cities[0];
    const before = world.terrain.filter((t) => t === T.Town).length;
    econ.growTown(town, 119, 1);
    expect(town.size).toBe(1);
    econ.growTown(town, 1, 2);
    expect(town.size).toBe(2);
    expect(world.terrain.filter((t) => t === T.Town).length).toBe(before + TOWN_SIZES[2].tiles);
    expect(TOWN_SIZES[2].tiles).toBe(16);
    expect(econ.events.some((e) => e.type === 'toast' && /grown into a city/.test(e.text))).toBe(true);
  });

  it('grows towns through deliveries by train', () => {
    const { econ, trains, west, east, run } = setup();
    trains.buy(west.id, 'yeoman', ['passengers', 'passengers', 'mail'], [stop(west.id), stop(east.id)]);
    run(200);
    expect(econ.cityStats.get('Eastburg')!.growth).toBeGreaterThan(5);
  });

  it('shrinks a served town that is neglected, but never one that was never served', () => {
    const { econ, world, run } = setup();
    const [westville, eastburg] = world.cities;
    econ.growTown(westville, 1, 0);
    run(SHRINK_DAYS + 10);
    expect(westville.size).toBe(0);
    expect(eastburg.size).toBe(1);
  });

  it('grows an industry from the carloads picked up there', () => {
    const { econ, mine } = setup();
    expect(mine.level).toBe(2);
    econ.growIndustry(mine, 80, 1);
    expect(mine.level).toBe(3);
  });
});
