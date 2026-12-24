import { describe, expect, it } from 'vitest';
import { LOCOS, ON_SALE_YEARS, availableLocos, newLocosIn, powerOf } from './rolling';

describe('engine roster', () => {
  it('runs from 1830 steam to modern electrics, on the rulebook curve', () => {
    expect(new Set(LOCOS.map((l) => l.id)).size).toBe(LOCOS.length);
    expect(LOCOS.some((l) => powerOf(l) === 'diesel')).toBe(true);
    expect(LOCOS.some((l) => powerOf(l) === 'electric')).toBe(true);
    const fastestBy = (y: number) => Math.max(...availableLocos(y).map((l) => l.topSpeed));
    expect(fastestBy(1830)).toBe(50);
    expect(fastestBy(1900)).toBeGreaterThanOrEqual(120);
    expect(fastestBy(1900)).toBeLessThanOrEqual(140);
    expect(fastestBy(1960)).toBeGreaterThanOrEqual(190);
    // Price reaches about $90,000 by the 1950s.
    const dearest1955 = Math.max(...availableLocos(1955).map((l) => l.price));
    expect(dearest1955).toBeGreaterThanOrEqual(85_000);
    expect(dearest1955).toBeLessThanOrEqual(100_000);
    // Modern fast engines cost less to keep than late steam.
    const goliath = LOCOS.find((l) => l.id === 'goliath')!;
    expect(LOCOS.find((l) => l.id === 'volta')!.maintenance).toBeLessThan(goliath.maintenance);
  });

  it('keeps every kind of work on sale and retires old models', () => {
    for (let y = 1830; y <= 2030; y += 5) {
      const on = availableLocos(y);
      for (const w of ['passengers', 'freight'] as const) expect(on.some((l) => l.work === w), `${w} in ${y}`).toBe(true);
      expect(on.length).toBeLessThanOrEqual(12);
    }
    expect(availableLocos(1830 + ON_SALE_YEARS + 5).some((l) => l.id === 'lark')).toBe(false);
    expect(newLocosIn(1830)).toEqual([]);
    expect(newLocosIn(1936).map((l) => l.id)).toEqual(['silverline']);
  });
});
