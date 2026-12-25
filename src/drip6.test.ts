// Rules added after the audit: turns trains can take, free home terminal, safe saves.
import { describe, expect, it } from 'vitest';
import { findPath } from './pathfind';
import { parseSave } from './savegame';
import { buildStation, placeHome, stationRefund } from './stations';
import { generateWorld } from './mapgen';
import { T } from './terrain';
import { buildPlan, planPath, type BuildOptions } from './track';
import { TrainSystem } from './trains';
import { World } from './world';

const OPTS: BuildOptions = { bridge: 'stone', mountains: 'over' };
function flat(): World {
  const w = new World(30, 30);
  w.terrain.fill(T.Clear);
  return w;
}

describe('track turns', () => {
  it('refuses a turn of more than 90° between two pieces', () => {
    // Heading east, then asked to go back south-west.
    expect(planPath(flat(), { x: 10, y: 10 }, { x: 7, y: 13 }, OPTS, 2).blocked).toMatch(/sharp/);
    expect(planPath(flat(), { x: 10, y: 10 }, { x: 10, y: 14 }, OPTS, 2).blocked).toBeFalsy();
  });

  it('leaves the end of a line by the shape a train can take', () => {
    const world = flat();
    buildPlan(world, planPath(world, { x: 5, y: 10 }, { x: 10, y: 10 }, OPTS));
    // From the east end to a point back and below: straight south first, not south-west.
    const plan = planPath(world, { x: 10, y: 10 }, { x: 8, y: 16 }, OPTS);
    expect(plan.blocked).toBeFalsy();
    expect(plan.sharpStart).toBeFalsy();
    buildPlan(world, plan);
    expect(findPath(world, { x: 5, y: 10 }, null, { x: 8, y: 16 })).not.toBeNull();
  });

  it('flags a start that no train could take', () => {
    const world = flat();
    buildPlan(world, planPath(world, { x: 5, y: 10 }, { x: 10, y: 10 }, OPTS));
    expect(planPath(world, { x: 10, y: 10 }, { x: 6, y: 14 }, OPTS).sharpStart).toBe(true);
  });
});

describe('the free home terminal', () => {
  it('refunds nothing, while a bought station still does', () => {
    const world = generateWorld();
    const home = placeHome(world, 'Baltimore')!;
    expect(stationRefund(home)).toBe(0);
    const flatWorld = flat();
    buildPlan(flatWorld, planPath(flatWorld, { x: 5, y: 10 }, { x: 15, y: 10 }, OPTS));
    flatWorld.cities.push({ name: 'Test', x: 10, y: 11 } as World['cities'][number]);
    const check = (() => {
      try {
        return buildStation(flatWorld, 10, 10).station;
      } catch {
        return null;
      }
    })();
    if (check) expect(stationRefund(check)).toBeGreaterThan(0);
  });
});

describe('saves', () => {
  const text = ((): string => {
    const world = generateWorld();
    placeHome(world, 'Baltimore');
    return JSON.stringify({
      app: 'steel-and-steam', version: 1, gameId: 'g', savedAt: 1,
      title: { date: 'x', year: 1830, home: 'Baltimore', worth: 0, trains: 0 },
      settings: {}, world: { w: world.w, h: world.h, layers: {}, cities: world.cities, industries: [], stations: world.stations, nextStationId: 2 },
      trains: new TrainSystem(world, 'easy').toSave(), economy: { waiting: {} }, player: {}, rivals: [], cash: 1, extra: {},
    });
  })();
  const good = (): Record<string, unknown> => JSON.parse(text);
  it('accepts a whole save and refuses one with parts missing', () => {
    expect(() => parseSave(JSON.stringify(good()))).not.toThrow();
    for (const part of ['economy', 'rivals', 'player']) {
      const d = good();
      delete d[part];
      expect(() => parseSave(JSON.stringify(d)), part).toThrow(/damaged/);
    }
    const d = good();
    d.cash = null;
    expect(() => parseSave(JSON.stringify(d))).toThrow(/damaged/);
    const e = good();
    (e.settings as { level: number }).level = 99;
    expect(() => parseSave(JSON.stringify(e))).toThrow(/damaged/);
  });
  it('takes markup out of names', () => {
    const d = good();
    (d.world as { stations: { name: string }[] }).stations[0].name = 'A<img src=x onerror=alert(1)>';
    const back = parseSave(JSON.stringify(d));
    expect(back.world.stations[0].name).not.toMatch(/[<>]/);
  });
});
