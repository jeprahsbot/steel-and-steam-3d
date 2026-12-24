import { describe, expect, it } from 'vitest';
import { Economy } from './economy';
import { Company } from './finance';
import { chooseRivals, depotSite, findRoute, rivalThink, type Rival } from './rivals';
import { packLayer, packRival, packWorld, parseSave, unpackLayer, unpackRival, unpackWorld, SAVE_VERSION, type SaveData } from './savegame';
import { DEFAULT_SETTINGS } from './settings';
import { buildStation, placeHome } from './stations';
import { generateWorld } from './mapgen';
import { buildPlan } from './track';
import { TrainSystem } from './trains';
import type { World } from './world';

interface Game {
  world: World;
  trains: TrainSystem;
  economy: Economy;
  player: Company;
  rivals: Rival[];
}
const yearIdx = (d: number): number => Math.floor(d / 365);

function run(g: Game, days: number): void {
  const companies = [g.player, ...g.rivals.map((r) => r.company)];
  for (let i = 0; i < days * 4; i++) {
    g.trains.update(0.25);
    g.economy.update(g.trains.day, g.trains.trains);
    for (const e of g.economy.events) {
      const r = 'owner' in e ? g.rivals.find((x) => x.id === e.owner) : undefined;
      if (r && e.type === 'pay') r.cash += e.amount;
      if (r && e.type === 'cost') r.cash -= e.amount;
    }
    g.economy.events = [];
    for (const r of g.rivals)
      rivalThink(r, { world: g.world, trains: g.trains, day: g.trains.day, year: 1830 + yearIdx(g.trains.day), yearIndex: yearIdx(g.trains.day), playerHome: { x: 0, y: 0 }, companies, price: () => 100_000 });
  }
}

function snapshot(g: Game): SaveData {
  return {
    app: 'steel-and-steam',
    version: SAVE_VERSION,
    gameId: 'g',
    savedAt: 1,
    title: { date: 'x', year: 1830, home: 'Baltimore', worth: 0, trains: 0 },
    settings: DEFAULT_SETTINGS,
    world: packWorld(g.world),
    trains: g.trains.toSave(),
    economy: g.economy.toSave(),
    player: g.player.toSave(),
    rivals: g.rivals.map(packRival),
    cash: 0,
    spent: 0,
    view: { x: 0, y: 0, zoom: 2 },
    extra: {},
  };
}

function restore(d: SaveData): Game {
  const world = generateWorld();
  unpackWorld(d.world, world);
  const trains = new TrainSystem(world, d.settings.traffic);
  const economy = new Economy(world, yearIdx);
  trains.cargo = economy;
  trains.fromSave(d.trains);
  economy.fromSave(d.economy);
  const player = new Company(0);
  player.fromSave(d.player);
  return { world, trains, economy, player, rivals: d.rivals.map((r) => unpackRival(r, new Company(r.id))) };
}

describe('saves', () => {
  it('pack map layers and refuse damaged ones', () => {
    const a = new Uint8Array([0, 0, 0, 5, 5, 7, 0]);
    const text = packLayer(a);
    const b = new Uint8Array(7);
    unpackLayer(text, b);
    expect([...b]).toEqual([...a]);
    expect(() => unpackLayer(text, new Uint8Array(6))).toThrow(/damaged/);
    expect(() => unpackLayer('0*3', b)).toThrow(/damaged/);
  });

  it('refuse files that are not saves, and saves from a newer game', () => {
    expect(() => parseSave('hello')).toThrow(/isn't a Steel & Steam save/);
    expect(() => parseSave('{"a":1}')).toThrow(/isn't a Steel & Steam save/);
    expect(() => parseSave(JSON.stringify({ app: 'steel-and-steam', world: {}, trains: {}, version: 999 }))).toThrow(/newer/);
  });

  it('carry on exactly as the unsaved game would', { timeout: 60_000 }, () => {
    const world = generateWorld();
    const home = placeHome(world, 'Baltimore')!;
    const trains = new TrainSystem(world, 'easy');
    const economy = new Economy(world, yearIdx);
    trains.cargo = economy;
    const g: Game = { world, trains, economy, player: new Company(0), rivals: chooseRivals(world, 2, home) };
    const site = depotSite(world, world.cityByName('Washington')!, 0)!;
    for (const p of findRoute(world, home, site, 0)!.plans) buildPlan(world, p);
    const b = buildStation(world, site.x, site.y).station;
    const stop = (stationId: number) => ({ stationId, passThrough: false, fullLoad: false, cars: null });
    for (const st of [home, b]) trains.buy(st.id, 'lark', ['passengers', 'mail'], [stop(home.id), stop(b.id)]);
    run(g, 200);
    const text = JSON.stringify(snapshot(g));
    expect(text.length).toBeLessThan(1_200_000);
    const back = restore(parseSave(text));
    expect(JSON.stringify(snapshot(back))).toBe(text);
    run(g, 200);
    run(back, 200);
    expect(JSON.stringify(snapshot(back))).toBe(JSON.stringify(snapshot(g)));
  });
});
