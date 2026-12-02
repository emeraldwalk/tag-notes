// The Today tab's summary tiles (food eaten vs targets and the carb limit, latest glucose against its range). Pure.
import type { FoodEntry, FoodTargets } from './foods/types';
import { dayStats, RANGE_HIGH, RANGE_LOW, type SeriesPoint } from './glucose/timeline';

export interface TodaySummary {
  food: {
    /** Eaten today, rounded. */
    protein: number;
    calories: number;
    carbs: number;
    targets: FoodTargets;
    entries: number;
  };
  /** Null with no readings today. */
  glucose: { latest: SeriesPoint; inRange: number } | null;
}

export function summarize(input: {
  foods: FoodEntry[];
  targets: FoodTargets;
  series: SeriesPoint[];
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
  return {
    food: {
      protein: Math.round(totals.protein),
      calories: Math.round(totals.calories),
      carbs: Math.round(totals.carbs),
      targets: input.targets,
      entries: input.foods.length,
    },
    glucose: latest && stats ? { latest, inRange: stats.inRange } : null,
  };
}

/** "42g left", or "12g over" once past the target. */
export const leftOrOver = (value: number, unit = '') => (value < 0 ? `${-value}${unit} over` : `${value}${unit} left`);

/** How much of a target a bar fills, 0–1. */
export const fill = (eaten: number, target: number) => (target > 0 ? Math.min(1, Math.max(0, eaten / target)) : eaten > 0 ? 1 : 0);

/** Carbs against a ceiling: fine, getting close (from 75% of it), or over. */
export type CarbLevel = 'low' | 'near' | 'over';
export const NEAR_CARB_MAX = 0.75;

export function carbLevel(eaten: number, max: number): CarbLevel {
  if (eaten > max) return 'over';
  return max > 0 && eaten >= max * NEAR_CARB_MAX ? 'near' : 'low';
}

/** Where a value sits on a range card's track, 0–1, clamped to its ends. */
export const trackAt = (value: number, lo: number, hi: number) => Math.min(1, Math.max(0, (value - lo) / (hi - lo)));

/** The glucose card's track: 40–300 mg/dL, with the 70–180 range on it. */
export const GLUCOSE_TRACK = { lo: 40, hi: 300 } as const;

export type GlucoseLevel = 'low' | 'in' | 'high';
export const glucoseLevel = (mgDl: number): GlucoseLevel => (mgDl < RANGE_LOW ? 'low' : mgDl > RANGE_HIGH ? 'high' : 'in');
