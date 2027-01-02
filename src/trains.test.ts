import { KM_PER_KMH_DAY, KM_PER_TILE, TILES_PER_KMH_DAY } from './units';
import { describe, expect, it } from 'vitest';
import { findPath } from './pathfind';
import { bestLoco, levelSpeed, locoById } from './rolling';
import { annexSpot, buildStation, checkStation, checkUpgrade, placeHome, removeStation, upgradeInWorld, upgradeStation } from './stations';
import { T, type TerrainId } from './terrain';
import { buildDouble, buildPlan, planDouble, planPath } from './track';
import { TrainSystem, type RouteStop } from './trains';
import { DX, DY, World, opposite, type Station, type Tile } from './world';
import { centreOffset, edgeOffset, nextTracks, platformOffset } from './lanes';

const OPTS = { bridge: 'wooden', mountains: 'over' } as const;

function flat(w = 30, h = 12, t: TerrainId = T.Clear): World {
  const world = new World(w, h);
  world.terrain.fill(t);
  return world;
}

function lay(world: World, ...pts: Tile[]): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const plan = planPath(world, pts[i], pts[i + 1], OPTS);
    if (plan.blocked) throw new Error(plan.blocked);
    buildPlan(world, plan);
  }
}

const stop = (stationId: number, extra: Partial<RouteStop> = {}): RouteStop => ({
  stationId,
  passThrough: false,
  fullLoad: false,
  cars: null,
  ...extra,
});

/** A one-tile town just north of (x, y) and a depot for it at (x, y). */
let townNo = 0;
function depot(world: World, x: number, y: number, name = `Town ${++townNo}`): Station {
  world.setT(x, y - 1, T.Town);
  world.cities.push({ name, x, y: y - 1, size: 1 });
  return buildStation(world, x, y).station;
}

describe('stations', () => {
  it('can go down before the track, bringing a short straight piece with them', () => {
    const world = flat();
    world.setT(10, 4, T.Town);
    world.cities.push({ name: 'Brook', x: 10, y: 4, size: 1 });
    const check = checkStation(world, 10, 5);
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.track).not.toBeNull();
    expect(check.cost).toBe(50_000 + check.track!.total);
    const { station, tiles } = buildStation(world, 10, 5);
    expect(station.kind).toBe('depot');
    expect(world.track[world.idx(10, 5)]).not.toBe(0);
    expect(tiles.length).toBeGreaterThanOrEqual(3);
    // On track already, no extra track is charged.
    const w2 = flat();
    lay(w2, { x: 0, y: 5 }, { x: 29, y: 5 });
    w2.setT(10, 4, T.Town);
    w2.cities.push({ name: 'Brook', x: 10, y: 4, size: 1 });
    expect(checkStation(w2, 10, 5)).toMatchObject({ ok: true, cost: 50_000, track: null });
  });

  it('are depots in towns and annexes at outlying industries, and nothing elsewhere', () => {
    const world = flat();
    lay(world, { x: 0, y: 5 }, { x: 29, y: 5 });
    world.setT(3, 4, T.Town);
    world.cities.push({ name: 'Ashby', x: 3, y: 4, size: 1 });
    const mine = world.addIndustry('coalMine', 'Ashby Colliery', 20, 3, 1);
    mine.town = null;
    expect(checkStation(world, 12, 5)).toMatchObject({ ok: false, reason: expect.stringMatching(/town/) });
    const { station, cost } = buildStation(world, 3, 5);
    expect(cost).toBe(50_000);
    expect(station).toMatchObject({ kind: 'depot', town: 'Ashby', name: 'Ashby', industryId: null });
    expect(checkStation(world, 5, 5)).toMatchObject({ ok: false });
    const annex = buildStation(world, 20, 5);
    expect(annex.cost).toBe(25_000);
    expect(annex.station).toMatchObject({ kind: 'annex', town: null, industryId: mine.id, name: 'Ashby Colliery' });
    expect(checkUpgrade(annex.station)).toMatchObject({ ok: false });
  });

  it('put an annex beside its industry, never on it', () => {
    const world = flat();
    const farm = world.addIndustry('grainFarm', 'Hill Farm', 14, 5, 1);
    farm.town = null;
    expect(checkStation(world, 14, 5)).toMatchObject({ ok: false, reason: expect.stringMatching(/beside Hill Farm/) });
    const spot = annexSpot(world, 14, 5);
    expect(world.industryId[world.idx(spot.x, spot.y)]).toBe(0);
    expect(checkStation(world, spot.x, spot.y)).toMatchObject({ ok: true });
    // Anywhere else the click is taken as it is.
    expect(annexSpot(world, 3, 3)).toEqual({ x: 3, y: 3 });
  });

  it('allow one depot per town', () => {
    const world = flat();
    lay(world, { x: 0, y: 5 }, { x: 29, y: 5 });
    for (let x = 3; x <= 9; x++) world.setT(x, 4, T.Town);
    world.cities.push({ name: 'Ashby', x: 6, y: 4, size: 2 });
    buildStation(world, 3, 5);
    expect(checkStation(world, 9, 5)).toMatchObject({ ok: false, reason: expect.stringMatching(/already has your depot/) });
  });

  it('upgrade from depot to station to terminal, and refund part of everything spent', () => {
    const world = flat();
    lay(world, { x: 0, y: 5 }, { x: 20, y: 5 });
    const st = depot(world, 3, 5);
    expect(upgradeStation(st)).toBe(100_000);
    expect(st.kind).toBe('station');
    expect(upgradeStation(st)).toBe(150_000);
    expect(st.kind).toBe('terminal');
    expect(checkUpgrade(st)).toMatchObject({ ok: false });
    expect(removeStation(world, st)).toBe(90_000);
    expect(world.stationAt(3, 5)).toBeUndefined();
    expect(world.track[world.idx(3, 5)]).not.toBe(0);
  });

  it('are not allowed on bridges', () => {
    const world = flat();
    for (let y = 0; y < world.h; y++) world.setT(6, y, T.River);
    lay(world, { x: 0, y: 5 }, { x: 10, y: 5 });
    world.setT(7, 4, T.Town);
    world.cities.push({ name: 'Ashby', x: 7, y: 4, size: 1 });
    expect(checkStation(world, 6, 5)).toMatchObject({ ok: false, reason: expect.stringMatching(/bridge/) });
  });

  it('give a free home terminal with its platform tracks and no line', () => {
    const world = flat();
    world.setT(10, 5, T.Town);
    world.cities.push({ name: 'Ashby', x: 10, y: 5, size: 3 });
    const home = placeHome(world, 'Ashby')!;
    expect(home).toMatchObject({ kind: 'terminal', town: 'Ashby', x: 10, y: 5 });
    // All six platform tracks laid, and nothing beyond the stubs they end on.
    expect(world.tracksAt(10, 5)).toBe(6);
    expect(world.track[world.idx(8, 5)]).toBe(0);
    expect(world.track[world.idx(12, 5)]).toBe(0);
  });

  it('carry the line on from one platform track, the one picked, and end the rest at buffers', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 8, y: 5 });
    const st = depot(world, 5, 5);
    upgradeInWorld(world, st);
    upgradeInWorld(world, st);
    const E = [0, 1, 2, 3, 4, 5, 6, 7].find((d) => DX[d] === 1 && DY[d] === 0)!;
    const W = opposite(E);
    const leaving = (d: number): number[] => [0, 1, 2, 3, 4, 5].filter((k) => nextTracks(world, 5, 5, d, k).length > 0);
    // One track of the six carries on each way, and by default it is the same one: a through station.
    expect(leaving(E)).toHaveLength(1);
    expect(leaving(W)).toHaveLength(1);
    const across = (d: number): number => centreOffset(world, 5, 5, d, leaving(d)[0]);
    expect(across(E)).toBeCloseTo(across(W), 6);
    expect(nextTracks(world, 4, 5, E, 0)).toEqual(leaving(W));
    // The player picks the outermost track for the line east.
    st.exit = { [E]: 5 };
    expect(leaving(E)).toHaveLength(1);
    expect(Math.abs(across(E))).toBeCloseTo(Math.abs(platformOffset(5, 6)), 6);
    expect(nextTracks(world, 6, 5, W, 0)).toEqual(leaving(E));
  });

  it('run the line straight on from its platform track, then bring it back to the middle of its squares', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 28, y: 5 });
    const st = depot(world, 5, 5);
    upgradeInWorld(world, st);
    upgradeInWorld(world, st);
    const E = [0, 1, 2, 3, 4, 5, 6, 7].find((d) => DX[d] === 1 && DY[d] === 0)!;
    const W = opposite(E);
    st.exit = { [E]: 5 };
    const k = [0, 1, 2, 3, 4, 5].find((j) => nextTracks(world, 5, 5, E, j).length > 0)!;
    const at = centreOffset(world, 5, 5, E, k);
    expect(Math.abs(at)).toBeCloseTo(Math.abs(platformOffset(5, 6)), 6);
    // No bend at the station's edge or on the squares just beyond it.
    expect(edgeOffset(world, 5, 5, E, k)).toBeCloseTo(at, 6);
    expect(centreOffset(world, 6, 5, E, 0)).toBeCloseTo(at, 6);
    expect(centreOffset(world, 7, 5, E, 0)).toBeCloseTo(at, 6);
    // Further out it is back in the middle, and every piece meets the next exactly on the way.
    expect(centreOffset(world, 20, 5, E, 0)).toBeCloseTo(0, 6);
    for (let x = 5; x < 20; x++) expect(edgeOffset(world, x, 5, E, x === 5 ? k : 0)).toBeCloseTo(edgeOffset(world, x + 1, 5, W, 0), 6);
    let last = Math.abs(at);
    for (let x = 6; x <= 20; x++) {
      const o = Math.abs(centreOffset(world, x, 5, E, 0));
      expect(o).toBeLessThanOrEqual(last + 1e-9);
      last = o;
    }
  });

  it('lay every platform track the new level allows with each upgrade', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 8, y: 5 });
    const st = depot(world, 5, 5);
    expect(world.tracksAt(5, 5)).toBe(1);
    upgradeInWorld(world, st);
    expect(st.kind).toBe('station');
    expect(world.tracksAt(5, 5)).toBe(4);
    expect(planDouble(world, { x: 5, y: 5 }, { x: 5, y: 5 }).blocked).not.toBeNull();
    upgradeInWorld(world, st);
    expect(st.kind).toBe('terminal');
    expect(world.tracksAt(5, 5)).toBe(6);
  });
});

describe('route finding', () => {
  it('follows the track and will not turn back on itself', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 12, y: 5 });
    const p = findPath(world, { x: 2, y: 5 }, null, { x: 12, y: 5 })!;
    expect(p.tiles).toHaveLength(11);
    expect(p.length).toBe(10);
    // Heading west at x=8, it can't reach x=12 without reversing.
    expect(findPath(world, { x: 8, y: 5 }, 6, { x: 12, y: 5 })).toBeNull();
  });

  it('refuses turns sharper than 90°', () => {
    const world = flat();
    // A hairpin: east along y=5, then back west-north-west from (10,5).
    lay(world, { x: 2, y: 5 }, { x: 10, y: 5 }, { x: 9, y: 4 }, { x: 4, y: 4 });
    expect(findPath(world, { x: 2, y: 5 }, null, { x: 4, y: 4 })).toBeNull();
  });

  it('goes round booked track on a second line', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 20, y: 5 });
    lay(world, { x: 4, y: 5 }, { x: 6, y: 3 }, { x: 16, y: 3 }, { x: 18, y: 5 });
    const blocked = (i: number) => i === world.idx(10, 5);
    const p = findPath(world, { x: 2, y: 5 }, null, { x: 20, y: 5 }, blocked)!;
    expect(p.tiles.some((t) => t.y === 3)).toBe(true);
  });
});

describe('trains', () => {
  it('slow down when overloaded', () => {
    const lark = locoById('lark');
    expect(levelSpeed(lark, 2)).toBe(50);
    expect(levelSpeed(lark, 4)).toBeLessThan(50);
  });

  it('do worse hauling the wrong kind of train', () => {
    const lark = locoById('lark'); // a passenger engine: pulls 2 cars at full speed
    const shire = locoById('shire'); // a freight engine
    expect(levelSpeed(lark, ['passengers', 'mail'])).toBe(50);
    expect(levelSpeed(lark, ['coal', 'coal'])).toBeLessThan(50);
    expect(levelSpeed(shire, ['coal'])).toBe(30);
    expect(levelSpeed(shire, ['passengers'])).toBeCloseTo(25.5, 0);
    expect(levelSpeed(locoById('yeoman'), ['passengers', 'coal'])).toBe(80);
  });

  it('cover real distance: 0.1728 km a game day for each km/h', () => {
    // A Lark at 50 km/h covers about 8.6 km, a little over three squares, in a game day.
    expect(50 * KM_PER_KMH_DAY).toBeCloseTo(8.64, 2);
    expect(50 * TILES_PER_KMH_DAY * KM_PER_TILE).toBeCloseTo(8.64, 2);
  });

  it('run between stations and back', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 22, y: 5 });
    const a = depot(world, 2, 5);
    const b = depot(world, 22, 5);
    const sys = new TrainSystem(world, 'hard');
    const t = sys.buy(a.id, 'lark', ['passengers'], [stop(a.id), stop(b.id)]);
    sys.update(1);
    expect(t.state).toBe('running');
    let reachedB = false;
    for (let i = 0; i < 400; i++) {
      sys.update(0.1);
      if (t.state === 'stopped' && t.at.x === b.x) reachedB = true;
      if (reachedB && t.state === 'stopped' && t.at.x === a.x) break;
    }
    expect(reachedB).toBe(true);
    expect(t.at.x).toBe(a.x);
    expect(t.lastTripDays).toBeGreaterThan(0);
  });

  it('change cars at a stop', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 12, y: 5 });
    const a = depot(world, 2, 5);
    const b = depot(world, 12, 5);
    const sys = new TrainSystem(world, 'hard');
    const t = sys.buy(a.id, 'shire', ['passengers'], [stop(a.id), stop(b.id, { cars: ['mail', 'mail'] })]);
    for (let i = 0; i < 300 && !(t.state === 'stopped' && t.at.x === b.x); i++) sys.update(0.1);
    expect(t.cars).toEqual(['mail', 'mail']);
  });

  it('never share track and never gridlock on a single line', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 26, y: 5 });
    const a = depot(world, 2, 5);
    const b = depot(world, 26, 5);
    const sys = new TrainSystem(world, 'hard');
    const t1 = sys.buy(a.id, 'lark', ['passengers'], [stop(a.id), stop(b.id)]);
    const t2 = sys.buy(b.id, 'lark', ['passengers'], [stop(b.id), stop(a.id)]);
    let arrivals = 0;
    let was = [t1.state, t2.state];
    for (let i = 0; i < 3000; i++) {
      sys.update(0.1);
      // Every non-station tile under a train belongs to that train alone.
      const owners = new Map<number, number>();
      for (const t of [t1, t2]) {
        for (const v of sys.vehicles(t)) {
          const ti = world.idx(Math.floor(v.x), Math.floor(v.y));
          if (world.stationId[ti]) continue;
          expect(owners.get(ti) ?? t.id).toBe(t.id);
          owners.set(ti, t.id);
        }
      }
      [t1, t2].forEach((t, k) => {
        if (was[k] === 'running' && t.state === 'stopped') arrivals++;
      });
      was = [t1.state, t2.state];
    }
    expect(arrivals).toBeGreaterThanOrEqual(6);
  });

  it('meet and pass at a station on a single line', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 26, y: 5 });
    const a = depot(world, 2, 5);
    depot(world, 14, 5); // not on either route
    const b = depot(world, 26, 5);
    const sys = new TrainSystem(world, 'hard');
    const t1 = sys.buy(a.id, 'lark', [], [stop(a.id), stop(b.id)]);
    const t2 = sys.buy(b.id, 'lark', [], [stop(b.id), stop(a.id)]);
    sys.update(1);
    // One sets off; the other holds back, since the one platform track half-way is spoken for.
    expect(t1.state).toBe('running');
    expect(t2.state).toBe('stopped');
    expect(t2.status).toMatch(/platform track/);
    let there = false;
    for (let i = 0; i < 900 && !(there && t1.state === 'stopped' && t1.at.x === b.x); i++) {
      sys.update(0.1);
      if (t2.state === 'stopped' && t2.at.x === a.x) there = true;
    }
    expect(t1.at.x).toBe(b.x);
    expect(there).toBe(true);
  });

  it('never stand two trains on one platform track: the second waits for it to clear', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 26, y: 5 });
    const a = depot(world, 2, 5);
    const mid = depot(world, 14, 5);
    const b = depot(world, 26, 5);
    const sys = new TrainSystem(world, 'easy');
    const t1 = sys.buy(a.id, 'lark', [], [stop(a.id), stop(mid.id)]);
    const t2 = sys.buy(b.id, 'lark', [], [stop(b.id), stop(mid.id)]);
    const at = (t: typeof t1): boolean => t.state === 'stopped' && t.at.x === mid.x;
    let calls = 0;
    let was = [false, false];
    for (let i = 0; i < 1500; i++) {
      sys.update(0.1);
      expect(at(t1) && at(t2)).toBe(false);
      [t1, t2].forEach((t, k) => {
        if (at(t) && !was[k]) calls++;
      });
      was = [at(t1), at(t2)];
    }
    // Both keep calling there, turn and turn about.
    expect(calls).toBeGreaterThanOrEqual(6);
  });

  it('run at the same time on double track', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 26, y: 5 });
    // A second line that leaves both station tiles on its own track.
    lay(world, { x: 2, y: 5 }, { x: 4, y: 3 }, { x: 24, y: 3 }, { x: 26, y: 5 });
    const a = depot(world, 2, 5);
    const b = depot(world, 26, 5);
    const sys = new TrainSystem(world, 'hard');
    const t1 = sys.buy(a.id, 'lark', [], [stop(a.id), stop(b.id)]);
    const t2 = sys.buy(b.id, 'lark', [], [stop(b.id), stop(a.id)]);
    sys.update(1);
    expect(t1.state).toBe('running');
    expect(t2.state).toBe('running');
  });

  it('pass each other on double track without waiting, each on its own track', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 26, y: 5 });
    buildDouble(world, planDouble(world, { x: 2, y: 5 }, { x: 26, y: 5 }));
    const a = depot(world, 2, 5);
    const b = depot(world, 26, 5);
    const sys = new TrainSystem(world, 'hard');
    const t1 = sys.buy(a.id, 'lark', ['passengers'], [stop(a.id), stop(b.id)]);
    const t2 = sys.buy(b.id, 'lark', ['passengers'], [stop(b.id), stop(a.id)]);
    sys.update(1);
    expect(t1.state).toBe('running');
    expect(t2.state).toBe('running');
    let closest = Infinity;
    for (let i = 0; i < 400; i++) {
      sys.update(0.05);
      for (const v of sys.vehicles(t1)) {
        if (world.stationId[world.idx(Math.floor(v.x), Math.floor(v.y))]) continue;
        for (const w of sys.vehicles(t2)) closest = Math.min(closest, Math.hypot(v.x - w.x, v.y - w.y));
      }
    }
    // They passed on the line, a track's width apart.
    expect(closest).toBeGreaterThan(0.25);
    expect(closest).toBeLessThan(0.6);
  });

  it('wait at the points for a single-track stretch, and go on when it clears', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 26, y: 5 });
    buildDouble(world, planDouble(world, { x: 2, y: 5 }, { x: 12, y: 5 }));
    const a = depot(world, 2, 5);
    const b = depot(world, 26, 5);
    const sys = new TrainSystem(world, 'hard');
    const t1 = sys.buy(a.id, 'lark', [], [stop(a.id), stop(b.id)]);
    const t2 = sys.buy(b.id, 'lark', [], [stop(b.id), stop(a.id)]);
    sys.update(1);
    // Both set off: the one on the double line has it only as far as the points at its end.
    expect([t1.state, t2.state]).toEqual(['running', 'running']);
    expect(t1.hold).toBe(10);
    let waited = false;
    let [at1, at2] = [false, false];
    for (let i = 0; i < 900 && !(at1 && at2); i++) {
      sys.update(0.1);
      const head = sys.vehicles(t1)[0];
      // It never goes past the points while the other train is on the single line.
      if (t1.state === 'running' && t1.hold != null) expect(head.x).toBeLessThan(12.6);
      if (t1.status.startsWith('Waiting at the points')) waited = true;
      // No two trains on one track of a square.
      const seen = new Set<string>();
      for (const t of [t1, t2]) {
        if (t.state !== 'running') continue;
        const mine = new Set<string>();
        for (const v of sys.vehicles(t)) {
          const ti = world.idx(Math.floor(v.x), Math.floor(v.y));
          if (!world.stationId[ti]) mine.add(`${ti}:${Math.round(v.y * 20)}`);
        }
        for (const k of mine) {
          expect(seen.has(k)).toBe(false);
          seen.add(k);
        }
      }
      if (t1.state === 'stopped' && t1.at.x === b.x) at1 = true;
      if (t2.state === 'stopped' && t2.at.x === a.x) at2 = true;
    }
    expect(waited).toBe(true);
    expect(at1 && at2).toBe(true);
  });

  it('pass through each other on Easy, the lower-priority train slowing down', () => {
    const run = (traffic: 'easy' | 'medium' | 'hard') => {
      const world = flat();
      lay(world, { x: 2, y: 5 }, { x: 26, y: 5 });
      const a = depot(world, 2, 5);
      const b = depot(world, 26, 5);
      const sys = new TrainSystem(world, traffic);
      const t1 = sys.buy(a.id, 'lark', ['mail'], [stop(a.id), stop(b.id)]);
      const t2 = sys.buy(b.id, 'lark', ['mail'], [stop(b.id), stop(a.id)]);
      t2.priority = 'high';
      return { sys, t1, t2, a, b };
    };
    const { sys, t1, t2 } = run('easy');
    sys.update(1);
    expect([t1.state, t2.state]).toEqual(['running', 'running']);
    let gave = [0, 0];
    let arrived = 0;
    for (let i = 0; i < 400; i++) {
      const was = [t1.state, t2.state];
      sys.update(0.05);
      gave = [gave[0] + Number(t1.givingWay), gave[1] + Number(t2.givingWay)];
      if (was[0] === 'running' && t1.state === 'stopped') arrived++;
    }
    expect(gave[0]).toBeGreaterThan(0);
    expect(gave[1]).toBe(0);
    expect(arrived).toBeGreaterThan(0);
    // Selling both leaves nothing booked, even track they shared.
    sys.sell(t1);
    sys.sell(t2);
    expect(sys.booked.size).toBe(0);
  });

  it('on Medium wait for a clear line first, then pass through', () => {
    // Two trains shuttle on a long single line; a third at one end can hardly get a turn.
    const world = flat(120, 12);
    lay(world, { x: 2, y: 5 }, { x: 110, y: 5 });
    const a = depot(world, 2, 5);
    const b = depot(world, 110, 5);
    const sys = new TrainSystem(world, 'medium');
    const t1 = sys.buy(a.id, 'lark', [], [stop(a.id), stop(b.id)]);
    const t2 = sys.buy(b.id, 'lark', [], [stop(b.id), stop(a.id)]);
    sys.update(1);
    expect([t1.state, t2.state].sort()).toEqual(['running', 'stopped']);
    sys.update(4);
    expect([t1.state, t2.state].sort()).toEqual(['running', 'stopped']);
    sys.update(3);
    expect([t1.state, t2.state]).toEqual(['running', 'running']);
  });

  it('take turns on a busy single line on Hard, whoever has waited longest first', () => {
    const world = flat(60, 12);
    lay(world, { x: 2, y: 5 }, { x: 50, y: 5 });
    const a = depot(world, 2, 5);
    const b = depot(world, 50, 5);
    const sys = new TrainSystem(world, 'hard');
    const ts = Array.from({ length: 5 }, (_, k) => sys.buy(k % 2 ? a.id : b.id, 'lark', [], k % 2 ? [stop(a.id), stop(b.id)] : [stop(b.id), stop(a.id)]));
    const trips = ts.map(() => 0);
    for (let i = 0; i < 8000; i++) {
      const was = ts.map((t) => t.state);
      sys.update(0.1);
      ts.forEach((t, k) => (trips[k] += Number(was[k] === 'running' && t.state === 'stopped')));
    }
    expect(Math.min(...trips)).toBeGreaterThan(3);
    expect(Math.max(...trips) - Math.min(...trips)).toBeLessThanOrEqual(2);
  });

  it('take a way round before passing through, unless it is far longer', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 26, y: 5 });
    lay(world, { x: 2, y: 5 }, { x: 4, y: 3 }, { x: 24, y: 3 }, { x: 26, y: 5 });
    const a = depot(world, 2, 5);
    const b = depot(world, 26, 5);
    const sys = new TrainSystem(world, 'easy');
    const t1 = sys.buy(a.id, 'lark', [], [stop(a.id), stop(b.id)]);
    const t2 = sys.buy(b.id, 'lark', [], [stop(b.id), stop(a.id)]);
    sys.update(1);
    expect([t1.state, t2.state]).toEqual(['running', 'running']);
    expect([t1.sharing, t2.sharing]).toEqual([false, false]);
  });

  it('pass through a station without stopping', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 22, y: 5 });
    const a = depot(world, 2, 5);
    const mid = depot(world, 12, 5);
    const b = depot(world, 22, 5);
    const sys = new TrainSystem(world, 'hard');
    const t = sys.buy(a.id, 'lark', [], [stop(a.id), stop(mid.id, { passThrough: true }), stop(b.id)]);
    let stoppedAtMid = false;
    for (let i = 0; i < 400 && !(t.state === 'stopped' && t.at.x === b.x); i++) {
      sys.update(0.1);
      if (t.state === 'stopped' && t.at.x === mid.x) stoppedAtMid = true;
    }
    expect(stoppedAtMid).toBe(false);
    expect(t.at.x).toBe(b.x);
  });

  it('turn round at a station on the way when the line on leaves from the same side', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 14, y: 5 });
    lay(world, { x: 14, y: 5 }, { x: 10, y: 9 }, { x: 7, y: 9 });
    const a = depot(world, 2, 5);
    depot(world, 14, 5);
    const b = depot(world, 8, 9);
    const sys = new TrainSystem(world);
    const t = sys.buy(a.id, 'lark', ['mail'], [stop(a.id), stop(b.id)]);
    let turned = false;
    for (let i = 0; i < 600 && !(t.state === 'stopped' && t.at.y === b.y); i++) {
      sys.update(0.1);
      if (/Turning round/.test(t.status)) turned = true;
    }
    expect(t.problem).toBe(false);
    expect(turned).toBe(true);
    expect(t.at).toEqual({ x: b.x, y: b.y });
  });

  it('report a missing line', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 8, y: 5 });
    lay(world, { x: 14, y: 5 }, { x: 20, y: 5 });
    const a = depot(world, 2, 5);
    const b = depot(world, 20, 5);
    const sys = new TrainSystem(world, 'hard');
    const t = sys.buy(a.id, 'lark', [], [stop(a.id), stop(b.id)]);
    sys.update(1);
    expect(t.problem).toBe(true);
    expect(t.status).toMatch(/No track/);
  });

  it('are paid for where they arrive, even if the route was changed on the way', () => {
    const world = flat(60, 12);
    lay(world, { x: 2, y: 5 }, { x: 56, y: 5 });
    const a = depot(world, 2, 5);
    const b = depot(world, 14, 5);
    const c = depot(world, 56, 5);
    const sys = new TrainSystem(world);
    const calls: string[] = [];
    sys.cargo = { unload: (_t, st) => void calls.push(st.name), load: () => 1, dropOff: () => undefined };
    const arrive = (t: { state: string }): void => {
      for (let i = 0; i < 2000 && t.state !== 'running'; i++) sys.update(0.05);
      for (let i = 0; i < 2000 && t.state === 'running'; i++) sys.update(0.05);
    };
    const t = sys.buy(a.id, 'lark', ['mail'], [stop(a.id), stop(b.id)]);
    sys.update(0.5);
    sys.setRoute(t, [stop(a.id), stop(c.id)]);
    arrive(t);
    expect(t.at.x).toBe(b.x);
    expect(calls).toEqual([b.name]);
    // Then on to the new stop.
    arrive(t);
    expect(calls).toEqual([b.name, c.name]);
    // Taking out an earlier stop while it runs does not make it skip or repeat one.
    const u = sys.buy(a.id, 'lark', [], [stop(a.id), stop(b.id), stop(c.id)]);
    sys.sell(t);
    calls.length = 0;
    sys.update(0.5);
    sys.setRoute(u, [stop(b.id), stop(c.id)]);
    arrive(u);
    arrive(u);
    expect(calls).toEqual([b.name, c.name]);
  });

  it('find another way when a junction does not join their track, or say what is wrong', () => {
    const build = (loop: boolean) => {
      const world = flat(60, 30);
      lay(world, { x: 12, y: 15 }, { x: 40, y: 15 });
      buildDouble(world, planDouble(world, { x: 12, y: 15 }, { x: 40, y: 15 }));
      lay(world, { x: 18, y: 15 }, { x: 14, y: 11 }, { x: 4, y: 11 }); // in from the north
      lay(world, { x: 32, y: 15 }, { x: 36, y: 19 }, { x: 50, y: 19 }); // out to the south
      if (loop) lay(world, { x: 4, y: 11 }, { x: 4, y: 25 }, { x: 44, y: 25 }, { x: 50, y: 19 });
      const a = depot(world, 4, 11);
      const b = depot(world, 50, 19);
      const sys = new TrainSystem(world, 'easy');
      const t = sys.buy(a.id, 'lark', [], [stop(a.id), stop(b.id)]);
      sys.update(3);
      return { world, sys, t };
    };
    expect(build(true).t).toMatchObject({ state: 'running', problem: false });
    const { world, sys, t } = build(false);
    expect(t).toMatchObject({ state: 'stopped', problem: true });
    expect(t.status).toMatch(/crossover/);
    world.crossover[world.idx(25, 15)] = 1;
    sys.update(2);
    expect(t.state).toBe('running');
  });

  it('let the higher priority go first on Hard, whenever each is ready', () => {
    for (let k = 0; k < 20; k++) {
      const world = flat(60, 12);
      lay(world, { x: 2, y: 5 }, { x: 50, y: 5 });
      const a = depot(world, 2, 5);
      const b = depot(world, 50, 5);
      const sys = new TrainSystem(world, 'hard');
      const first = sys.buy(a.id, 'lark', [], [stop(a.id), stop(b.id)]);
      sys.update(1);
      const high = sys.buy(b.id, 'lark', [], [stop(b.id), stop(a.id)]);
      const low = sys.buy(b.id, 'lark', [], [stop(b.id), stop(a.id)]);
      high.priority = 'high';
      low.priority = 'low';
      sys.update(1);
      low.wait = 0.013 * k;
      for (let i = 0; i < 4000 && (first.state === 'running' || (high.state === 'stopped' && low.state === 'stopped')); i++) sys.update(0.05);
      expect([high.state, low.state], `timing ${k}`).toEqual(['running', 'stopped']);
      // If its line is then cut, the one that waited gives up its claim.
      sys.sell(high);
      sys.update(4);
      expect(low.state).toBe('running');
    }
  });

  it('keep track they will use twice booked until the last time over it', () => {
    const world = flat(60, 24);
    // Out along a stem, round a balloon and back over the stem to a second station beside the first.
    lay(world, { x: 3, y: 12 }, { x: 24, y: 12 }, { x: 30, y: 6 }, { x: 36, y: 6 }, { x: 40, y: 10 }, { x: 40, y: 14 }, { x: 36, y: 18 }, { x: 30, y: 18 }, { x: 24, y: 12 });
    const a = depot(world, 3, 12);
    lay(world, { x: 16, y: 12 }, { x: 12, y: 8 }, { x: 8, y: 8 });
    const b = depot(world, 9, 8);
    const sys = new TrainSystem(world, 'hard');
    const t = sys.buy(a.id, 'lark', [], [stop(a.id), stop(b.id)]);
    sys.update(1);
    expect(t.state).toBe('running');
    expect(new Set(t.path!.tiles.map((p) => `${p.x},${p.y}`)).size).toBeLessThan(t.path!.tiles.length);
    while (t.state === 'running') {
      const p = t.path!;
      p.tiles.forEach((q, k) => {
        if (p.cum[k] < t.headDist + 1 || world.stationId[world.idx(q.x, q.y)]) return;
        expect(sys.isBooked(world.idx(q.x, q.y)), `square ${k} ahead`).toBe(true);
      });
      sys.update(0.2);
    }
    expect(sys.booked.size).toBe(0);
  });

  it('take a new engine and keep their number, cars, cargo and route', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 22, y: 5 });
    const a = depot(world, 2, 5);
    const b = depot(world, 22, 5);
    const sys = new TrainSystem(world);
    const t = sys.buy(a.id, 'lark', ['mail', 'mail'], [stop(a.id), stop(b.id)]);
    t.loads[0].amount = 0.7;
    sys.day = 4000;
    // A Yeoman at 30,000, less half the Lark's 10,000.
    expect(sys.refitCost(t, 'yeoman')).toBe(25_000);
    sys.refit(t, 'yeoman');
    expect(t).toMatchObject({ id: 1, locoId: 'yeoman', cars: ['mail', 'mail'], boughtDay: 4000, pricePaid: 36_000 });
    expect(t.loads[0].amount).toBe(0.7);
    expect(t.route).toHaveLength(2);
    // The best engine is the fastest for what it pulls.
    expect(bestLoco(['mail', 'mail'], 1850).id).toBe('yeoman');
    expect(bestLoco(['coal', 'coal', 'coal', 'coal', 'coal', 'coal', 'coal', 'coal'], 1870).id).toBe('hauler');
  });

  it('give back their booked track when sold', () => {
    const world = flat();
    lay(world, { x: 2, y: 5 }, { x: 22, y: 5 });
    const a = depot(world, 2, 5);
    const b = depot(world, 22, 5);
    const sys = new TrainSystem(world, 'hard');
    const t = sys.buy(a.id, 'lark', ['mail'], [stop(a.id), stop(b.id)]);
    sys.update(1);
    expect(sys.booked.size).toBeGreaterThan(0);
    expect(sys.sell(t)).toBe(Math.round((10_000 + 3_000) * 0.5));
    expect(sys.booked.size).toBe(0);
  });
});
