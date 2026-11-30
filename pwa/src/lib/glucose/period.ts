// The glucose tab's period: a day, a calendar week (Sunday–Saturday) or a calendar month, anchored on a local day
// (YYYY-MM-DD). Pure: no browser APIs beyond Date and Intl.

export type Period = 'day' | 'week' | 'month';

export const PERIODS: readonly Period[] = ['day', 'week', 'month'];

const parse = (day: string) => day.split('-').map(Number) as [number, number, number];
const key = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The first and last local day of the period holding `day`, as Dates at local midnight. */
function range(period: Period, day: string): { first: Date; last: Date } {
  const [y, m, d] = parse(day);
  if (period === 'week') {
    const dow = new Date(y, m - 1, d).getDay();
    return { first: new Date(y, m - 1, d - dow), last: new Date(y, m - 1, d - dow + 6) };
  }
  if (period === 'month') return { first: new Date(y, m - 1, 1), last: new Date(y, m, 0) };
  return { first: new Date(y, m - 1, d), last: new Date(y, m - 1, d) };
}

/** The period holding `day` as [its first local midnight, the midnight after its last day) in ms. */
export function periodBounds(period: Period, day: string): { start: number; end: number } {
  const { first, last } = range(period, day);
  return { start: first.getTime(), end: new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1).getTime() };
}

/**
 * The anchor day `by` periods away, or null when that period starts after `today`. A month moves to the 1st of the
 * month (so Jan 31 doesn't skip February), and an anchor past today comes back to today.
 */
export function shiftPeriod(period: Period, day: string, by: number, today: string): string | null {
  const [y, m, d] = parse(day);
  const next =
    period === 'month' ? key(new Date(y, m - 1 + by, 1)) : key(new Date(y, m - 1, d + by * (period === 'week' ? 7 : 1)));
  if (key(range(period, next).first) > today) return null;
  return next > today ? today : next;
}

/** "Nov 23 – 29", "Nov 30 – Dec 6", "November 2026": the header for a week or month (the day view has its own). */
export function periodLabel(period: Exclude<Period, 'day'>, day: string): string {
  const { first, last } = range(period, day);
  if (period === 'month') return first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  const short = (d: Date) => d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const end = last.getMonth() === first.getMonth() ? String(last.getDate()) : short(last);
  return `${short(first)} – ${end}`;
}

/** The API serves at most 31 days per request; longer spans (a 31-day month with an extra DST hour) go in pieces. */
export const MAX_FETCH_MS = 31 * 86_400_000;

export function fetchWindows(start: number, end: number): { start: number; end: number }[] {
  const out: { start: number; end: number }[] = [];
  for (let s = start; s < end; s += MAX_FETCH_MS) out.push({ start: s, end: Math.min(end, s + MAX_FETCH_MS) });
  return out;
}
