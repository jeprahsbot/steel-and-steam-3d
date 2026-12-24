// The game calendar. Time is counted in days from 1 January of the start year.

export const DEFAULT_START_YEAR = 1830;
/** Real seconds per game day at 1× speed. */
export const SECONDS_PER_DAY = 2;
export const SPEEDS = [0, 1, 2, 4] as const;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dateOf(startYear: number, day: number): Date {
  return new Date(Date.UTC(startYear, 0, 1) + Math.floor(day) * 86_400_000);
}

export function yearOf(startYear: number, day: number): number {
  return dateOf(startYear, day).getUTCFullYear();
}

export function formatDate(startYear: number, day: number): string {
  const d = dateOf(startYear, day);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Months since January of the start year. */
export function monthIndex(startYear: number, day: number): number {
  const d = dateOf(startYear, day);
  return (d.getUTCFullYear() - startYear) * 12 + d.getUTCMonth();
}

/** How far through its year a day is, from 0 to 1. */
export function yearFraction(startYear: number, day: number): number {
  const d = dateOf(startYear, day);
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return (d.getTime() - start) / (Date.UTC(d.getUTCFullYear() + 1, 0, 1) - start);
}
