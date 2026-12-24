// Alerts for trains that need you (DESIGN.md §16): stuck, broken routes, losing money, earning nothing.

import type { Train } from './trains';

export type AlertKind = 'problem' | 'stuck' | 'losing' | 'idle';

export interface Alert {
  train: Train;
  kind: AlertKind;
  text: string;
}

/** A train waiting this long for a busy line is stuck. [Ours] */
export const STUCK_DAYS = 20;
/** A new train that has earned nothing after this long is idle. [Ours] */
export const IDLE_DAYS = 120;

interface MoneyOf {
  year: { income: number; costs: number };
  last: { income: number; costs: number };
  total: { income: number; costs: number };
}

/** Every train that needs looking at, worst first. `lastYearStart` is the day last year began: a train is judged on it only if it ran all of it. */
export function trainAlerts(trains: Train[], money: (id: number) => MoneyOf | undefined, day: number, lastYearStart = day - 365): Alert[] {
  const out: Alert[] = [];
  for (const t of trains) {
    const m = money(t.id);
    if (t.problem) out.push({ train: t, kind: 'problem', text: t.status });
    else if (t.waitingSince !== null && day - t.waitingSince >= STUCK_DAYS)
      out.push({ train: t, kind: 'stuck', text: `Stuck for ${Math.floor(day - t.waitingSince)} days: ${t.status.toLowerCase()}. More track or double track would help.` });
    else if (m && t.boughtDay <= lastYearStart && m.last.income + m.last.costs > 0 && m.last.income < m.last.costs)
      out.push({ train: t, kind: 'losing', text: 'Lost money last year: try other stops or cars, or sell it.' });
    else if (day - t.boughtDay >= IDLE_DAYS && (!m || m.total.income === 0))
      out.push({ train: t, kind: 'idle', text: `Has earned nothing in ${Math.floor(day - t.boughtDay)} days: check its cars and stops.` });
  }
  const rank: Record<AlertKind, number> = { problem: 0, stuck: 1, losing: 2, idle: 3 };
  return out.sort((a, b) => rank[a.kind] - rank[b.kind] || a.train.id - b.train.id);
}
