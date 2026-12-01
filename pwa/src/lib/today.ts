// The Today tab's summary tiles (food left vs targets, latest glucose, today's doses). Pure.
import type { FoodEntry, FoodTargets } from './foods/types';
import { dayStats, type SeriesPoint } from './glucose/timeline';
import type { Dose } from './meds/types';

export interface TodaySummary {
  food: { proteinLeft: number; caloriesLeft: number; carbs: number; entries: number };
  /** Null with no readings today. */
  glucose: { latest: SeriesPoint; inRange: number } | null;
  meds: { count: number; last?: Dose };
}

export function summarize(input: {
  foods: FoodEntry[];
  targets: FoodTargets;
  series: SeriesPoint[];
  doses: Dose[];
  /** Today, as [local midnight, now] in ms. */
  start: number;
  now: number;
}): TodaySummary {
  const totals = input.foods.reduce(
    (acc, f) => ({ protein: acc.protein + f.protein * f.quantity, calories: acc.calories + f.calories * f.quantity, carbs: acc.carbs + f.carbs * f.quantity }),
    { protein: 0, calories: 0, carbs: 0 },
  );
  const today = input.series.filter((p) => p.ts >= input.start && p.ts <= input.now);
  const stats = dayStats(today, input.start, input.now + 1);
  const latest = today.at(-1);
  const doses = [...input.doses].sort((a, b) => a.takenAt.localeCompare(b.takenAt));
  return {
    food: {
      proteinLeft: Math.round(input.targets.protein - totals.protein),
      caloriesLeft: Math.round(input.targets.calories - totals.calories),
      carbs: Math.round(totals.carbs),
      entries: input.foods.length,
    },
    glucose: latest && stats ? { latest, inRange: stats.inRange } : null,
    meds: { count: doses.length, ...(doses.length ? { last: doses.at(-1) } : {}) },
  };
}

/** "42g left", or "12g over" once past the target. */
export const leftOrOver = (value: number, unit = '') => (value < 0 ? `${-value}${unit} over` : `${value}${unit} left`);
