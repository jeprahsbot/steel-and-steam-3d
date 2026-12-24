import { describe, expect, it } from 'vitest';
import { STUCK_DAYS, trainAlerts } from './alerts';
import type { Train } from './trains';

const train = (id: number, extra: Partial<Train> = {}): Train =>
  ({ id, problem: false, status: 'Running', waitingSince: null, boughtDay: 0, ...extra }) as Train;
const money = (income: number, costs: number, total = income) => ({
  year: { income: 0, costs: 0 },
  last: { income, costs },
  total: { income: total, costs },
});

describe('train alerts', () => {
  it('flag broken routes, stuck trains, losers and idlers, worst first', () => {
    const ok = train(1);
    const broken = train(2, { problem: true, status: 'No track to Dover' });
    const stuck = train(3, { waitingSince: 100 });
    const waiting = train(4, { waitingSince: 100 + STUCK_DAYS + 5 });
    const losing = train(5);
    const idle = train(6, { boughtDay: 300 });
    const m = new Map([
      [1, money(50_000, 10_000)],
      [5, money(5_000, 9_000)],
      [6, money(0, 0, 0)],
    ]);
    const day = 100 + STUCK_DAYS + 10;
    const a = trainAlerts([ok, broken, stuck, waiting, losing, idle], (id) => m.get(id), day + 300);
    expect(a.map((x) => [x.train.id, x.kind])).toEqual([
      [2, 'problem'],
      [3, 'stuck'],
      [4, 'stuck'],
      [5, 'losing'],
      [6, 'idle'],
    ]);
  });
});
