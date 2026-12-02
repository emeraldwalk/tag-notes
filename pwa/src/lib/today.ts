// The Today tab's summary tiles (food eaten vs targets and the carb limit, latest glucose, today's doses). Pure.
import type { FoodEntry, FoodTargets } from './foods/types';
import { dayStats, type SeriesPoint } from './glucose/timeline';
import type { Dose } from './meds/types';

/** The latest entry logged today, with what it added (its servings). */
export interface LastFood {
  name: string;
  quantity: number;
  eatenAt?: string;
  protein: number;
  calories: number;
  carbs: number;
}

export interface TodaySummary {
  food: {
    /** Eaten today, rounded. */
    protein: number;
    calories: number;
    carbs: number;
    targets: FoodTargets;
    entries: number;
    last?: LastFood;
  };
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
  const lastLogged = [...input.foods].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const last: LastFood | undefined = lastLogged && {
    name: lastLogged.name,
    quantity: lastLogged.quantity,
    ...(lastLogged.eatenAt ? { eatenAt: lastLogged.eatenAt } : {}),
    protein: Math.round(lastLogged.protein * lastLogged.quantity),
    calories: Math.round(lastLogged.calories * lastLogged.quantity),
    carbs: Math.round(lastLogged.carbs * lastLogged.quantity),
  };
  return {
    food: {
      protein: Math.round(totals.protein),
      calories: Math.round(totals.calories),
      carbs: Math.round(totals.carbs),
      targets: input.targets,
      entries: input.foods.length,
      ...(last ? { last } : {}),
    },
    glucose: latest && stats ? { latest, inRange: stats.inRange } : null,
    meds: { count: doses.length, ...(doses.length ? { last: doses.at(-1) } : {}) },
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
