import { describe, expect, it } from 'vitest';
import { leftOrOver, summarize } from './today';

const food = (protein: number, calories: number, carbs: number, quantity = 1) =>
  ({ id: 'f', name: 'x', quantity, protein, calories, carbs, date: '2026-12-01', createdAt: '' }) as const;
const dose = (name: string, takenAt: string) => ({ id: name, medicineName: name, takenAt, source: 'tap', createdAt: takenAt }) as const;

describe('summarize', () => {
  it('works out food left, the latest reading and time in range, and today’s doses', () => {
    const s = summarize({
      foods: [food(30, 400, 10, 2), food(20, 100, 5)],
      targets: { protein: 150, calories: 800 },
      series: [
        { ts: 50, mgDl: 300, trend: 3 },
        { ts: 100, mgDl: 120, trend: 3 },
        { ts: 200, mgDl: 60, trend: 2 },
      ],
      doses: [dose('B', '2026-12-01T15:00:00Z'), dose('A', '2026-12-01T13:00:00Z')],
      start: 100,
      now: 250,
    });
    expect(s.food).toEqual({ proteinLeft: 70, caloriesLeft: -100, carbs: 25, entries: 2 });
    expect(s.glucose).toEqual({ latest: { ts: 200, mgDl: 60, trend: 2 }, inRange: 0.5 });
    expect(s.meds).toMatchObject({ count: 2, last: { medicineName: 'B' } });
  });

  it('has no glucose without readings today', () => {
    expect(summarize({ foods: [], targets: { protein: 1, calories: 1 }, series: [], doses: [], start: 0, now: 1 }).glucose).toBeNull();
  });

  it('says left or over', () => {
    expect(leftOrOver(42, 'g')).toBe('42g left');
    expect(leftOrOver(-12, 'g')).toBe('12g over');
    expect(leftOrOver(150, 'g protein')).toBe('150g protein left');
  });
});
