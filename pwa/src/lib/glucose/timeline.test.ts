import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FoodEntry } from '../foods/types';
import type { GlucoseReading } from './api';
import { dayBounds, dayStats, groupMeals, mealResponses, segments, type SeriesPoint, toSeries } from './timeline';

beforeEach(() => {
  vi.stubEnv('TZ', 'America/Chicago');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

const reading = (ts: string, mgDl: number, source: GlucoseReading['source'] = 'llu', kind: GlucoseReading['kind'] = 'historic'): GlucoseReading => ({
  ts,
  mgDl,
  trend: null,
  source,
  kind,
});

const food = (eatenAt: string | undefined, carbs = 10, quantity = 1, name = 'x'): FoodEntry => ({
  id: `${name}-${eatenAt}`,
  name,
  quantity,
  protein: 0,
  calories: 0,
  carbs,
  date: '2026-11-25',
  eatenAt,
  createdAt: '2026-11-25T00:00:00Z',
});

const T0 = Date.parse('2026-11-25T18:00:00Z');
const MIN = 60_000;
/** Readings every 5 min from T0 + `fromMin`, values from `f(minute)`. */
const series = (fromMin: number, toMin: number, f: (m: number) => number): SeriesPoint[] => {
  const out: SeriesPoint[] = [];
  for (let m = fromMin; m <= toMin; m += 5) out.push({ ts: T0 + m * MIN, mgDl: f(m), trend: null });
  return out;
};

describe('toSeries', () => {
  it('keeps one of a same-minute LibreLinkUp and CSV pair, preferring LibreLinkUp', () => {
    const s = toSeries([reading('2026-11-25T18:00:00Z', 101, 'csv'), reading('2026-11-25T18:00:40Z', 100, 'llu'), reading('2026-11-25T18:05:00Z', 105, 'csv')]);
    expect(s.map((p) => p.mgDl)).toEqual([100, 105]);
  });

  it('prefers historic over scan over current, and sorts', () => {
    const s = toSeries([
      reading('2026-11-25T18:10:00Z', 120, 'llu', 'historic'),
      reading('2026-11-25T18:00:30Z', 99, 'llu', 'scan'),
      reading('2026-11-25T18:00:00Z', 98, 'csv', 'historic'),
    ]);
    expect(s.map((p) => p.mgDl)).toEqual([98, 120]);
  });

  it('keeps current readings only after the last historic one', () => {
    const s = toSeries([
      reading('2026-11-25T18:03:00Z', 111, 'llu', 'current'),
      reading('2026-11-25T18:05:00Z', 112, 'llu', 'historic'),
      reading('2026-11-25T18:09:00Z', 115, 'llu', 'current'),
    ]);
    expect(s.map((p) => p.mgDl)).toEqual([112, 115]);
  });
});

describe('dayBounds', () => {
  it('is 24 h on a normal day and 25 h on fall back', () => {
    const normal = dayBounds('2026-11-25');
    expect(new Date(normal.start).toISOString()).toBe('2026-11-25T06:00:00.000Z');
    expect(normal.end - normal.start).toBe(24 * 60 * MIN);
    const fallBack = dayBounds('2026-11-01');
    expect(fallBack.end - fallBack.start).toBe(25 * 60 * MIN);
    const springForward = dayBounds('2026-03-08');
    expect(springForward.end - springForward.start).toBe(23 * 60 * MIN);
  });
});

describe('segments and dayStats', () => {
  it('breaks the curve on gaps over 15 min', () => {
    const s = [...series(0, 10, () => 100), ...series(40, 45, () => 100)];
    expect(segments(s).map((seg) => seg.length)).toEqual([3, 2]);
  });

  it('works out range, average and time in range', () => {
    const s = [60, 100, 150, 200].map((mgDl, i) => ({ ts: T0 + i * 5 * MIN, mgDl, trend: null }));
    expect(dayStats(s, T0, T0 + 60 * MIN)).toEqual({ min: 60, max: 200, mean: 128, inRange: 0.5 });
    expect(dayStats(s, T0 + 60 * MIN, T0 + 120 * MIN)).toBeNull();
  });
});

describe('groupMeals', () => {
  it('groups foods within 30 min of the previous one, drops untimed ones, and sums carbs', () => {
    const meals = groupMeals([
      food('2026-11-25T18:30:00Z', 20, 2),
      food('2026-11-25T18:00:00Z', 10),
      food(undefined, 99),
      food('2026-11-25T19:01:00Z', 5),
    ]);
    expect(meals.map((m) => [new Date(m.start).toISOString(), m.foods.length, m.carbs])).toEqual([
      ['2026-11-25T18:00:00.000Z', 2, 50],
      ['2026-11-25T19:01:00.000Z', 1, 5],
    ]);
  });
});

describe('mealResponses', () => {
  it('finds baseline, peak, rise and the 2 h value', () => {
    // 100 at the meal, rising 2/min to a peak of 190 at +45 min, then falling 1/min.
    const s = series(-30, 150, (m) => (m <= 0 ? 100 : m <= 45 ? 100 + 2 * m : 190 - (m - 45)));
    const [r] = mealResponses(s, groupMeals([food('2026-11-25T18:00:00Z')]));
    expect(r).toMatchObject({ baseline: 100, rise: 90, at2h: 115, sparse: false, overlapsNext: false });
    expect(r!.peak).toEqual({ ts: T0 + 45 * MIN, mgDl: 190 });
  });

  it('marks a window with too few readings as sparse', () => {
    const s = series(-10, 60, () => 100); // nothing after +60 min
    expect(mealResponses(s, groupMeals([food('2026-11-25T18:00:00Z')]))[0]!.sparse).toBe(true);
  });

  it('marks a meal followed by another within 2 h', () => {
    const s = series(-10, 300, () => 100);
    const rs = mealResponses(s, groupMeals([food('2026-11-25T18:00:00Z'), food('2026-11-25T19:30:00Z')]));
    expect(rs.map((r) => r.overlapsNext)).toEqual([true, false]);
  });
});
