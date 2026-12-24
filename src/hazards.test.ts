import { afterEach, describe, expect, it } from 'vitest';
import { floods, isHeritage } from './hazards';
import { availableLocos, showroom } from './rolling';
import { buildStation } from './stations';
import { T } from './terrain';
import { buildDouble, buildPlan, planDouble, planPath } from './track';
import { TrainSystem } from './trains';
import { Kind, World } from './world';

function line(bridge: 'wooden' | 'stone', double = false) {
  const world = new World(50, 12);
  world.terrain.fill(T.Clear);
  for (let y = 0; y < 12; y++) world.setT(20, y, T.River);
  for (const [x, name] of [[3, 'Ashby'], [45, 'Brook']] as const) {
    world.setT(x, 4, T.Town);
    world.cities.push({ name, x, y: 4, size: 1 });
  }
  buildPlan(world, planPath(world, { x: 2, y: 5 }, { x: 46, y: 5 }, { bridge, mountains: 'over' }));
  if (double) buildDouble(world, planDouble(world, { x: 2, y: 5 }, { x: 46, y: 5 }));
  const a = buildStation(world, 3, 5).station;
  const b = buildStation(world, 45, 5).station;
  const sys = new TrainSystem(world, 'easy');
  const stop = (stationId: number) => ({ stationId, passThrough: false, fullLoad: false, cars: null });
  const t = sys.buy(a.id, 'lark', ['mail'], [stop(a.id), stop(b.id)]);
  return { world, sys, t, a, b };
}
const sure = (): number => 0;
const bridgeAt = (w: World): number => w.idx(20, 5);

describe('floods', () => {
  it('come only in spring, and never take a stone bridge', () => {
    const { world, sys } = line('wooden');
    expect(floods(world, sys, 6, sure)).toHaveLength(0);
    expect(floods(world, sys, 12 + 3, () => 0.5)).toHaveLength(0);
    const stone = line('stone');
    expect(floods(stone.world, stone.sys, 3, sure)).toHaveLength(0);
  });

  it('take a trestle and leave a gap the train reports', () => {
    for (const double of [false, true]) {
      const { world, sys, t } = line('wooden', double);
      const [w] = floods(world, sys, 3, sure);
      expect(w).toMatchObject({ at: { x: 20, y: 5 }, owner: 0, lost: null });
      expect(world.track[bridgeAt(world)]).toBe(0);
      expect(world.kind[bridgeAt(world)]).toBe(Kind.None);
      sys.update(2);
      expect(t.problem).toBe(true);
      expect(sys.trains).toContain(t);
      // Laid again, the line works.
      buildPlan(world, planPath(world, { x: 19, y: 5 }, { x: 21, y: 5 }, { bridge: 'stone', mountains: 'over' }));
      sys.update(2);
      expect(t.state).toBe('running');
    }
  });

  it('spare a bridge a train is about to cross, but take the train that is on it', () => {
    const { world, sys, t } = line('wooden');
    sys.update(1);
    expect(t.state).toBe('running');
    expect(floods(world, sys, 3, sure)).toHaveLength(0);
    for (let k = 0; k < 2000 && !sys.vehicles(t).some((v) => Math.floor(v.x) === 20); k++) sys.update(0.02);
    const [w] = floods(world, sys, 3, sure);
    expect(w.lost).toBe(t);
    expect(sys.trains).toHaveLength(0);
    expect(sys.booked.size).toBe(0);
  });
});

describe('floods on double track', () => {
  it('spare a trestle that a second train is due over on the other track', () => {
    const { world, sys, t, a, b } = line('wooden', true);
    const stop = (stationId: number) => ({ stationId, passThrough: false, fullLoad: false, cars: null });
    const u = sys.buy(b.id, 'lark', ['mail'], [stop(b.id), stop(a.id)]);
    for (let k = 0; k < 3000 && !sys.vehicles(t).some((v) => Math.floor(v.x) === 20); k++) sys.update(0.02);
    expect(u.state).toBe('running');
    expect(floods(world, sys, 3, sure)).toHaveLength(0);
    expect(sys.trains).toHaveLength(2);
  });
});

describe('breakdowns', () => {
  const count = (shop: boolean): number => {
    const { sys, a, b } = line('stone');
    sys.breakdowns = true;
    a.shop = b.shop = shop;
    let n = 0;
    for (let k = 0; k < 365 * 12; k++) {
      sys.update(1);
      n += sys.stranded.splice(0).length;
    }
    return n;
  };

  it('stop a train now and then, far less when a shop services it', () => {
    const without = count(false);
    const withShop = count(true);
    expect(without).toBeGreaterThan(5);
    expect(withShop).toBeLessThan(without / 3);
  });

  it('never happen with the setting off, and a stopped train gets going again', () => {
    const { sys, t } = line('stone');
    sys.update(600);
    expect(sys.stranded).toHaveLength(0);
    sys.update(3);
    sys.breakdowns = true;
    while (t.state !== 'running') sys.update(0.05);
    t.broken = 1;
    const at = t.headDist;
    sys.update(0.5);
    expect(t.headDist).toBe(at);
    sys.update(1.5);
    expect(t.headDist).toBeGreaterThan(at);
  });
});

describe('heritage steam', () => {
  afterEach(() => {
    showroom.heritageFrom = Infinity;
  });
  it('counts from 1986, for steam only, and puts steam back on sale', () => {
    expect(isHeritage({ locoId: 'kestrel' }, 1985, true)).toBe(false);
    expect(isHeritage({ locoId: 'kestrel' }, 1986, true)).toBe(true);
    expect(isHeritage({ locoId: 'kestrel' }, 1990, false)).toBe(false);
    expect(isHeritage({ locoId: 'halcyon' }, 1990, true)).toBe(false);
    expect(availableLocos(1990).some((l) => l.id === 'kestrel')).toBe(false);
    showroom.heritageFrom = 1986;
    expect(availableLocos(1990).some((l) => l.id === 'kestrel')).toBe(true);
  });
});
