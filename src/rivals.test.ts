import { Economy } from './economy';
import { describe, expect, it } from 'vitest';
import { Company } from './finance';
import { generateWorld } from './mapgen';
import { chooseRivals, findRoute, mergeInto, rivalThink, trackLength, type RivalContext } from './rivals';
import { placeHome } from './stations';
import { planPath } from './track';
import { TrainSystem } from './trains';
import { ownerOf } from './world';

describe('rival railroads', () => {
  const world = generateWorld();
  const home = placeHome(world, 'Baltimore')!;
  const trains = new TrainSystem(world);
  const rivals = chooseRivals(world, 2, home);
  const companies = [new Company(0), ...rivals.map((r) => r.company)];
  const ctx = (day: number): RivalContext => ({
    world,
    trains,
    day,
    year: 1830 + Math.floor(day / 365),
    yearIndex: Math.floor(day / 365),
    playerHome: home,
    companies,
    price: () => 50_000,
  });

  it('start far from the player, each at its own home', () => {
    expect(rivals.length).toBe(2);
    for (const r of rivals) {
      const c = world.cityByName(r.home)!;
      expect(Math.hypot(c.x - home.x, c.y - home.y)).toBeGreaterThan(60);
    }
    expect(new Set(rivals.map((r) => r.home)).size).toBe(2);
  });

  it('found a home terminal, then build lines to new towns and buy trains', () => {
    const events = [];
    for (let day = 0; day < 1500; day += 5) for (const r of rivals) events.push(...rivalThink(r, ctx(day)));
    for (const r of rivals) {
      const mine = world.stations.filter((s) => ownerOf(s) === r.id);
      expect(mine.length, r.name).toBeGreaterThanOrEqual(2);
      expect(trains.trains.some((t) => t.owner === r.id), r.name).toBe(true);
      expect(trackLength(world, r.id)).toBeGreaterThan(10);
      expect(r.cash).toBeGreaterThanOrEqual(0);
    }
    expect(events.some((e) => e.type === 'toast' && /reaches/.test(e.text))).toBe(true);
    // In the first five years they leave the player's shares alone.
    expect(companies[0].holdings[1] + companies[0].holdings[2]).toBe(0);
  });

  it("keep everyone off each other's track", () => {
    const r = rivals[0];
    const i = world.owner.findIndex((o, k) => o === r.id && world.track[k] !== 0 && !world.stationId[k]);
    const x = i % world.w;
    const y = (i / world.w) | 0;
    // The player can't lay track onto it...
    const p = planPath(world, { x: x - 3, y }, { x: x + 3, y }, { bridge: 'stone', mountains: 'over' });
    expect(p.blocked).toMatch(/railroad/);
    // ...and a rival's route never runs on another railroad's squares.
    const other = world.stations.find((s) => ownerOf(s) === rivals[1].id)!;
    const route = findRoute(world, other, { x: other.x + 12, y: other.y + 3 }, rivals[1].id);
    if (route) for (const pl of route.plans) for (const s of pl.steps) expect(world.foreign(world.idx(s.nx, s.ny), rivals[1].id)).toBe(false);
  });

  it('hand over track, stations and trains in a takeover', () => {
    const r = rivals[1];
    const before = trackLength(world, r.id);
    const theirTrains = trains.trains.filter((t) => t.owner === r.id).length;
    mergeInto(world, trains, companies, r.id, 0);
    expect(trackLength(world, r.id)).toBe(0);
    expect(trackLength(world, 0)).toBeGreaterThanOrEqual(before);
    expect(world.stations.some((s) => ownerOf(s) === r.id)).toBe(false);
    expect(trains.trains.filter((t) => t.owner === 0).length).toBeGreaterThanOrEqual(theirTrains);
  });

  it('build freight lines from mines and farms to towns that want their cargo', () => {
    const w = generateWorld();
    const h = placeHome(w, 'Baltimore')!;
    const sys = new TrainSystem(w);
    const eco = new Economy(w, (d) => Math.floor(d / 365));
    sys.cargo = eco;
    const rs = chooseRivals(w, 2, h);
    const cs = [new Company(0), ...rs.map((r) => r.company)];
    for (let day = 0; day < 365 * 8; day += 5) {
      sys.update(5);
      eco.update(sys.day, sys.trains);
      eco.events = [];
      for (const r of rs) {
        r.cash = Math.max(r.cash, 700_000);
        rivalThink(r, { world: w, trains: sys, day, year: 1830 + Math.floor(day / 365), yearIndex: Math.floor(day / 365), playerHome: h, companies: cs, price: () => 1e9, accepts: (st, c) => eco.report(st).accepts.includes(c) });
      }
    }
    const freight = sys.trains.filter((t) => !t.cars.includes('passengers'));
    expect(freight.length).toBeGreaterThan(0);
    for (const t of sys.trains) {
      // A passenger train never calls at a farm.
      if (t.cars.includes('passengers')) for (const s of t.route) expect(w.stationById(s.stationId)!.town).not.toBeNull();
    }
    for (const t of freight) {
      expect(w.stationById(t.route[0].stationId)!.kind).toBe('annex');
      expect(t.problem, t.status).toBe(false);
      expect(eco.trainMoney.get(t.id)?.total.income ?? 0, `${t.id} ${t.status} bought ${t.boughtDay}`).toBeGreaterThanOrEqual(0);
    }
    expect(freight.some((t) => (eco.trainMoney.get(t.id)?.total.income ?? 0) > 5_000)).toBe(true);
  }, 60_000);
});
