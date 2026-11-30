import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchWindows, MAX_FETCH_MS, periodBounds, periodLabel, shiftPeriod } from './period';

beforeEach(() => vi.stubEnv('TZ', 'America/Chicago'));
afterEach(() => vi.unstubAllEnvs());

const local = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime();

describe('periodBounds', () => {
  it('is the local day, the Sunday–Saturday week, or the calendar month', () => {
    expect(periodBounds('day', '2026-11-25')).toEqual({ start: local(2026, 11, 25), end: local(2026, 11, 26) });
    // Wednesday Nov 25 is in Sunday Nov 22 – Saturday Nov 28.
    expect(periodBounds('week', '2026-11-25')).toEqual({ start: local(2026, 11, 22), end: local(2026, 11, 29) });
    expect(periodBounds('week', '2026-11-22')).toEqual({ start: local(2026, 11, 22), end: local(2026, 11, 29) });
    expect(periodBounds('month', '2026-02-14')).toEqual({ start: local(2026, 2, 1), end: local(2026, 3, 1) });
  });
});

describe('shiftPeriod', () => {
  const today = '2026-11-30';

  it('moves by a day, a week, or to the 1st of the next or previous month', () => {
    expect(shiftPeriod('day', '2026-11-25', -1, today)).toBe('2026-11-24');
    expect(shiftPeriod('week', '2026-11-25', -1, today)).toBe('2026-11-18');
    expect(shiftPeriod('month', '2026-03-31', -1, today)).toBe('2026-02-01');
  });

  it('stops at the period holding today, coming back to today', () => {
    expect(shiftPeriod('day', today, 1, today)).toBeNull();
    // Nov 28 + 7 is Dec 5, past today, but its week (Nov 29 – Dec 5) holds today.
    expect(shiftPeriod('week', '2026-11-28', 1, today)).toBe(today);
    expect(shiftPeriod('week', today, 1, today)).toBeNull();
    expect(shiftPeriod('month', '2026-10-15', 1, today)).toBe('2026-11-01');
    expect(shiftPeriod('month', today, 1, today)).toBeNull();
  });
});

describe('periodLabel', () => {
  it('shows a week as a date range and a month by name', () => {
    expect(periodLabel('week', '2026-11-25')).toBe('Nov 22 – 28');
    expect(periodLabel('week', '2026-12-01')).toBe('Nov 29 – Dec 5');
    expect(periodLabel('month', '2026-11-25')).toBe('November 2026');
  });
});

describe('fetchWindows', () => {
  it('splits a span over 31 days', () => {
    expect(fetchWindows(0, 7)).toEqual([{ start: 0, end: 7 }]);
    expect(fetchWindows(0, MAX_FETCH_MS + 5)).toEqual([
      { start: 0, end: MAX_FETCH_MS },
      { start: MAX_FETCH_MS, end: MAX_FETCH_MS + 5 },
    ]);
  });
});
