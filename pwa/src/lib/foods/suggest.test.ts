import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatUsual, suggestFoods, suggestSince } from './suggest';
import type { FoodEntry } from './types';

beforeEach(() => {
  vi.stubEnv('TZ', 'America/Chicago');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

let n = 0;
/** An entry eaten `daysAgo` days before 2026-12-03 at local `time` (HH:mm). */
function eaten(name: string, daysAgo: number, time: string, extra: Partial<FoodEntry> = {}): FoodEntry {
  const [h, m] = time.split(':').map(Number);
  const at = new Date(2026, 11, 3 - daysAgo, h, m);
  n += 1;
  return {
    id: `f${n}`,
    name,
    quantity: 1,
    protein: 5,
    calories: 150,
    carbs: 27,
    date: `2026-12-${String(3 - daysAgo).padStart(2, '0')}`,
    eatenAt: at.toISOString(),
    createdAt: new Date(at.getTime() + 60_000).toISOString(),
    ...extra,
  };
}
const at = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return new Date(2026, 11, 3, h, m);
};

describe('suggestFoods', () => {
  it('suggests a food eaten around now on most recent days, with its usual time and latest numbers', () => {
    const entries = [
      eaten('Oatmeal', 1, '07:30', { protein: 9, servingSize: '1 cup', quantity: 2 }),
      eaten('Oatmeal', 2, '07:15'),
      eaten('oatmeal ', 3, '07:45'),
      eaten('Oatmeal', 4, '07:30'),
    ];
    const [s, ...rest] = suggestFoods(entries, at('07:00'));
    expect(rest).toEqual([]);
    expect(s).toMatchObject({ name: 'Oatmeal', servingSize: '1 cup', quantity: 2, protein: 9, days: 4 });
    expect(formatUsual(s!.usualMinutes)).toMatch(/7:30/);
  });

  it('needs 3 of the last 7 days, within 90 minutes of now', () => {
    const twice = [eaten('Toast', 1, '07:30'), eaten('Toast', 2, '07:30')];
    expect(suggestFoods(twice, at('07:30'))).toEqual([]);
    const old = [eaten('Toast', 8, '07:30'), eaten('Toast', 9, '07:30'), eaten('Toast', 10, '07:30')];
    expect(suggestFoods(old, at('07:30'))).toEqual([]);
    const thrice = [...twice, eaten('Toast', 5, '07:30')];
    expect(suggestFoods(thrice, at('07:30'))).toHaveLength(1);
    expect(suggestFoods(thrice, at('09:30'))).toEqual([]);
  });

  it('leaves out a food already logged today near its usual time, but not at another meal', () => {
    const coffee = [1, 2, 3].flatMap((d) => [eaten('Coffee', d, '07:00'), eaten('Coffee', d, '14:00')]);
    expect(suggestFoods([...coffee, eaten('Coffee', 0, '06:40')], at('07:30'))).toEqual([]);
    expect(suggestFoods([...coffee, eaten('Coffee', 0, '06:40')], at('14:10'))).toHaveLength(1);
  });

  it('ranks recent habits first and keeps three', () => {
    const entries = [
      ...[1, 2, 3, 4, 5, 6, 7].map((d) => eaten('Eggs', d, '08:00')),
      ...[5, 6, 7].map((d) => eaten('Bagel', d, '08:00')),
      ...[1, 2, 3].map((d) => eaten('Yogurt', d, '08:10')),
      ...[1, 2, 3].map((d) => eaten('Banana', d, '08:20')),
      ...[1, 2, 3].map((d) => eaten('Juice', d, '08:30', { eatenAt: undefined })),
    ];
    expect(suggestFoods(entries, at('08:00')).map((s) => s.name)).toEqual(['Eggs', 'Yogurt', 'Banana']);
  });

  it('wraps around midnight', () => {
    const entries = [1, 2, 3].map((d) => eaten('Snack', d, '23:50'));
    const [s] = suggestFoods(entries, at('00:20'));
    expect(s?.name).toBe('Snack');
    expect(formatUsual(s!.usualMinutes)).toMatch(/11:50/);
  });

  it('reads two weeks back', () => {
    expect(suggestSince(at('08:00'))).toBe('2026-11-19');
  });
});
