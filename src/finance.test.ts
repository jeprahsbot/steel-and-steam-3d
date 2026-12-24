import { describe, expect, it } from 'vitest';
import { BOND_SIZE, Company, FOUNDER_SHARES, MAX_BONDS, SHARES } from './finance';

describe('company finance', () => {
  it('books income and costs by kind, and works out operating profit', () => {
    const c = new Company();
    c.record(0, 'passengers', 50_000);
    c.record(0, 'freight', 30_000);
    c.record(0, 'running', 20_000);
    c.record(0, 'track', 100_000); // building is not operating cost
    expect(c.profit(0)).toBe(60_000);
    expect(c.assets).toBe(100_000);
    c.record(0, 'sales', 3_000); // removing $10,000 of track refunds $3,000
    expect(c.assets).toBe(90_000);
    expect(c.year(1).passengers).toBe(0);
  });

  it('nets debt out of net worth and prices shares from worth and profit', () => {
    const c = new Company();
    c.record(0, 'track', 200_000);
    expect(c.netWorth(800_000, 50_000)).toBe(1_050_000);
    const flat = c.sharePrice(1_000_000, 0, 0.5);
    expect(flat).toBe(100_000);
    c.record(0, 'passengers', 100_000);
    expect(c.sharePrice(1_000_000, 0, 0.5)).toBeGreaterThan(flat);
  });

  it('lowers the price when own shares are sold, and lets it recover', () => {
    const c = new Company();
    const p0 = c.sharePrice(1_000_000, 0, 1);
    expect(c.sellShare()).toBeNull();
    expect(c.ownShares).toBe(FOUNDER_SHARES - 1);
    c.record(0, 'shareSales', p0);
    expect(c.netWorth(1_000_000 + p0, 0)).toBe(1_000_000); // cash in, but worth unchanged
    const p1 = c.sharePrice(1_000_000, 0, 1);
    expect(p1).toBeLessThan(p0);
    for (let m = 0; m < 24; m++) c.monthly();
    expect(c.sharePrice(1_000_000, 0, 1)).toBe(p0);
    for (let i = 0; i < 3; i++) c.sellShare();
    expect(c.sellShare()).toMatch(/none/);
  });

  it('lets other railroads buy shares from the public, and take over once none are left', () => {
    const c = new Company(0);
    expect(c.publicShares()).toBe(SHARES - FOUNDER_SHARES);
    for (let i = 0; i < 5; i++) expect(c.buyBy(2)).toBeNull();
    expect(c.canBuyOut(2)).toBe(false);
    expect(c.buyBy(2)).toBeNull();
    expect(c.publicShares()).toBe(0);
    expect(c.buyBy(1)).toMatch(/No shares/);
    expect(c.canBuyOut(2)).toBe(true);
    expect(c.canBuyOut(1)).toBe(false);
    expect(c.buyOutCost(2, 10_000)).toBe(2 * 10_000 * FOUNDER_SHARES);
    expect(c.sellTo(2)).toBeNull();
    expect(c.canBuyOut(2)).toBe(false);
  });

  it('never pays for buying and selling back and forth, or lets it wreck the price', () => {
    for (const first of ['buy', 'sell'] as const) {
      const c = new Company(1);
      c.holdings[0] = 2;
      let cash = 0;
      const worth = 2_000_000;
      const start = c.sharePrice(worth, 0, 1);
      const buy = (): void => {
        const p = c.askPrice(c.sharePrice(worth, 0, 1));
        if (!c.buyBy(0)) cash -= p;
      };
      const sell = (): void => {
        const p = c.bidPrice(c.sharePrice(worth, 0, 1));
        if (!c.sellTo(0)) cash += p;
      };
      for (let k = 0; k < 60; k++) {
        (first === 'buy' ? buy : sell)();
        (first === 'buy' ? sell : buy)();
      }
      expect(cash).toBeLessThan(0);
      expect(c.sharePrice(worth, 0, 1)).toBeCloseTo(start, -3);
    }
  });

  it('issues bonds only with the setting on, at rising rates, and charges interest', () => {
    const c = new Company();
    expect(c.issueBond(0)).toMatch(/off/);
    c.bondsAllowed = true;
    expect(c.issueBond(0)).toBeNull();
    expect(c.issueBond(0)).toBeNull();
    expect(c.bonds.map((b) => b.rate)).toEqual([0.05, 0.06]);
    expect(c.debt()).toBe(2 * BOND_SIZE);
    expect(c.monthly()).toBe(Math.round((BOND_SIZE * 0.11) / 12));
    expect(c.repayBond()).toBe(BOND_SIZE);
    expect(c.bonds[0].rate).toBe(0.05); // the dearer one went first
    for (let i = 0; i < MAX_BONDS; i++) c.issueBond(0);
    expect(c.bonds.length).toBe(MAX_BONDS);
  });
});
