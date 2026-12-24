import { afterEach, describe, expect, it } from 'vitest';
import { Auction, type Turn } from './auction';
import { CARGO_IDS } from './cargo';
import { Economy } from './economy';
import { Newsroom, PATENTS, PATENT_YEARS, type NewsEvent } from './news';
import { RATES, resetRates } from './rates';
import { DEFAULT_SETTINGS } from './settings';
import { World } from './world';

afterEach(resetRates);

const run = (a: Auction, onTurn?: (t: Turn) => void): Turn => {
  for (let k = 0; k < 1000; k++) {
    const t = a.turn();
    onTurn?.(t);
    if (a.over) return t;
  }
  throw new Error('never ends');
};

describe('auctions', () => {
  it('go to the rival that values it most, near what the runner-up would pay', () => {
    const a = new Auction(50_000, [{ id: 1, max: 100_000 }, { id: 2, max: 400_000 }], () => 0.3);
    const t = run(a);
    expect(t).toMatchObject({ type: 'sold', id: 2 });
    expect(a.price).toBeLessThanOrEqual(150_000);
  });

  it('call three times before the hammer falls, so the player can come back', () => {
    const a = new Auction(50_000, [{ id: 1, max: 65_000 }], () => 0);
    expect(a.turn()).toMatchObject({ type: 'bid', id: 1, price: 50_000 });
    expect(a.turn()).toEqual({ type: 'call', n: 1 });
    expect(a.playerBid(40_000)).toMatch(/cover/);
    expect(a.playerBid(1_000_000)).toBeNull();
    expect(a.playerBid(1_000_000)).toMatch(/highest/);
    expect(a.price).toBe(55_000);
    expect(a.turn()).toMatchObject({ type: 'bid', id: 1, price: 61_000 });
    expect(a.playerBid(1_000_000)).toBeNull();
    expect(run(a)).toMatchObject({ type: 'sold', id: 0 });
  });

  it('end unsold when nobody bids, and always raise the price', () => {
    expect(run(new Auction(50_000, [], () => 0))).toEqual({ type: 'unsold' });
    for (const open of [25_000, 60_000, 123_000, 2_000_000]) {
      const a = new Auction(open, [{ id: 1, max: open * 20 }, { id: 2, max: open * 20 }], () => 0);
      let last = 0;
      run(a, (t) => {
        if (t.type !== 'bid') return;
        expect(t.price).toBeGreaterThan(last);
        last = t.price;
      });
    }
  });
});

describe('news', () => {
  const setup = (over = {}) => {
    const world = new World(10, 10);
    const economy = new Economy(world, (d) => Math.floor(d / 365));
    return { economy, news: new Newsroom({ ...DEFAULT_SETTINGS, ...over }, economy, 7) };
  };
  const years = (news: Newsroom, n: number, from = 1830): NewsEvent[] => {
    const out: NewsEvent[] = [];
    for (let m = 1; m <= n * 12; m++) out.push(...news.monthly(m * 30.4, from + Math.floor((m - 1) / 12), [{ id: 0, name: 'you' }, { id: 1, name: 'Test Line' }]));
    return out;
  };

  it('give a patent to its winner alone for ten years, then to everyone', () => {
    const { news } = setup({ level: 2 });
    const p = PATENTS.find((x) => x.id === 'steelrail')!;
    news.grant(p, 1, 0);
    expect(RATES[1].track).toBe(0.75);
    expect(RATES[0].track).toBe(1);
    // The level's prices stay on the player.
    expect(RATES[0].cost).toBe(1.5);
    news.transfer(1, 2);
    expect([RATES[1].track, RATES[2].track]).toEqual([1, 0.75]);
    news.monthly(PATENT_YEARS * 365 + 1, 1840, []);
    expect(RATES.map((r) => r.track)).toEqual([0.75, 0.75, 0.75, 0.75]);
    expect(news.held).toHaveLength(0);
  });

  it('let a later invention add to the earlier one that everyone has', () => {
    const { news } = setup({ startYear: 1950, endYear: 1990 });
    expect(RATES[0].track).toBe(0.75);
    for (const p of PATENTS.filter((x) => !news.open.includes(x.id))) {
      const before = RATES[1][p.field];
      news.grant(p, 1, 0);
      expect(RATES[1][p.field], p.id).not.toBe(before);
    }
    expect(RATES[0].track).toBe(0.75);
  });

  it('bring booms, busts, price moves and patents over the years, all of which pass', () => {
    const { news, economy } = setup();
    const ev = years(news, 100);
    const heads = ev.flatMap((e) => (e.type === 'headline' ? [e.h] : []));
    expect(heads.some((h) => /Panic/.test(h.title))).toBe(true);
    expect(ev.filter((e) => e.type === 'patent').length).toBeGreaterThan(20);
    expect(ev.some((e) => e.type === 'shares')).toBe(true);
    expect(news.log.length).toBeLessThanOrEqual(200);
    for (const c of CARGO_IDS) {
      expect(economy.demand[c]).toBeGreaterThanOrEqual(0.7);
      expect(economy.demand[c]).toBeLessThanOrEqual(1.5);
      if (!news.demand.some((d) => d.cargo === c)) expect(economy.demand[c]).toBe(1);
    }
    expect([0.8, 1, 1.2]).toContain(economy.climate);
  });

  it('never offer an invention before its time, and start later games with the old ones free', () => {
    const { news } = setup();
    for (const e of years(news, 40)) if (e.type === 'patent') expect(e.patent.year).toBeLessThanOrEqual(1870);
    const late = setup({ startYear: 1950, endYear: 1990 }).news;
    expect(late.open).toContain('steelrail');
    expect(late.open).not.toContain('borer');
  });

  it('stay quiet when switched off', () => {
    const { news } = setup({ events: false });
    expect(years(news, 50)).toHaveLength(0);
  });

  it('carry on the same after a save', () => {
    const a = setup();
    years(a.news, 10);
    const b = setup();
    b.news.fromSave(JSON.parse(JSON.stringify(a.news.toSave())));
    b.economy.fromSave(JSON.parse(JSON.stringify(a.economy.toSave())));
    expect(years(b.news, 10, 1841)).toEqual(years(a.news, 10, 1841));
  });
});
