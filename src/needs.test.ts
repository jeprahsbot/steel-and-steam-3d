import { beforeEach, describe, expect, it } from 'vitest';
import { Economy } from './economy';
import { FRESH_DAYS, Needs } from './needs';
import { World, type City, type Industry, type Station } from './world';

let world: World;
let economy: Economy;
let needs: Needs;
const town = { name: 'Eastburg', x: 30, y: 4, size: 2 } as City;
const mine = { id: 1, kind: 'coalMine', name: 'Dark Seam', x: 12, y: 2, level: 1, town: null } as Industry;
const far = { id: 2, kind: 'coalMine', name: 'Far Seam', x: 0, y: 2, level: 1, town: null } as Industry;
const mill = { id: 3, kind: 'steelMill', name: 'Eastburg Steel', x: 28, y: 2, level: 1, town: 'Eastburg' } as Industry;
const depot = { id: 7, name: 'Eastburg', x: 31, y: 5, kind: 'depot', town: 'Eastburg', industryId: null } as Station;

beforeEach(() => {
  world = new World(40, 9);
  world.cities.push({ ...town });
  world.industries.push({ ...mine }, { ...far }, { ...mill });
  economy = new Economy(world, (d) => Math.floor(d / 365));
  needs = new Needs(world, economy);
});
const at = (day: number, called: number[] = []) => needs.town(world.cities[0], day, new Set(called));

describe('what a place has and wants', () => {
  it('adds what a town’s plants use and make to its own list', () => {
    const p = at(0);
    expect(p.wants.map((w) => w.cargo)).toEqual(['passengers', 'mail', 'coal', 'goods', 'food', 'paper', 'fuel']);
    expect(p.supplies.map((s) => s.cargo)).toEqual(['passengers', 'mail', 'steel']);
  });
  it('shows no stock until one of your trains calls, then what is waiting', () => {
    world.stations.push({ ...depot });
    expect(at(0).supplies[0].waiting).toBeNull();
    expect(at(0, [7]).supplies[0].waiting).toBe(0);
    economy.waitingAt(7).passengers = 3.5;
    expect(at(0, [7]).supplies[0]).toMatchObject({ waiting: 3.5, cap: 16, rate: 5 });
  });
  it('does not count what waits at a rival’s station', () => {
    world.stations.push({ ...depot, owner: 1 });
    economy.waitingAt(7).passengers = 3.5;
    expect(at(0, [7]).supplies[0].waiting).toBeNull();
  });
  it('counts a want as supplied for half a year after a carload', () => {
    needs.note(depot, 'coal', 100);
    const coal = (day: number) => at(day).wants.find((w) => w.cargo === 'coal')!;
    expect(coal(100 + FRESH_DAYS).met).toBe(true);
    expect(coal(101 + FRESH_DAYS)).toMatchObject({ met: false, last: 100 });
    expect(at(110).wants.find((w) => w.cargo === 'food')).toMatchObject({ met: false, last: null });
    expect(needs.industry(world.industries[2], 110, new Set()).wants[0].met).toBe(true);
  });
  it('keeps that through a save', () => {
    needs.note(depot, 'coal', 100);
    const other = new Needs(world, economy);
    other.fromSave(JSON.parse(JSON.stringify(needs.toSave())));
    expect(other.town(world.cities[0], 110, new Set()).wants.find((w) => w.cargo === 'coal')!.met).toBe(true);
  });
  it('finds the nearest source, and none for passengers', () => {
    const s = needs.sources(world.cities[0], ['passengers', 'coal', 'food']);
    expect(s.map((x) => x.name)).toEqual(['Dark Seam']);
  });
});
