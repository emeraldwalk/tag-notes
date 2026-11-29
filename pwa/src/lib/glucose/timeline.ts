// Plan 19: one day of glucose, and the response after each meal. Pure: no browser APIs beyond Date.
import type { FoodEntry } from '../foods/types';
import type { GlucoseReading } from './api';

const MINUTE_MS = 60_000;
/** Libre 3 records a reading every 5 minutes. */
export const READING_INTERVAL_MS = 5 * MINUTE_MS;
/** Readings closer than this from different sources or kinds are the same measurement. */
export const DUPLICATE_WINDOW_MS = 2 * MINUTE_MS;
/** A gap longer than this breaks the curve. */
export const GAP_MS = 15 * MINUTE_MS;
/** Foods eaten within this of the previous one are the same meal. */
export const MEAL_GROUP_MS = 30 * MINUTE_MS;
/** How long after a meal its response is measured. */
export const RESPONSE_WINDOW_MS = 2 * 60 * MINUTE_MS;
/** The baseline is the reading closest to the meal's start, from this long before… */
export const BASELINE_BEFORE_MS = 15 * MINUTE_MS;
/** …to this long after. */
export const BASELINE_AFTER_MS = 5 * MINUTE_MS;
/** The 2 h value is the reading closest to start + 2 h, within this. */
export const AT_2H_SLACK_MS = 10 * MINUTE_MS;
/** Below this share of expected readings in the window, a meal's numbers aren't shown. */
export const MIN_COVERAGE = 0.8;
/** Time in range. */
export const RANGE_LOW = 70;
export const RANGE_HIGH = 180;

export interface SeriesPoint {
  ts: number; // ms
  mgDl: number;
  trend: number | null;
}

const KIND_RANK: Record<GlucoseReading['kind'], number> = { historic: 0, scan: 1, current: 2 };
const SOURCE_RANK: Record<GlucoseReading['source'], number> = { llu: 0, ha: 1, csv: 2 };
const rank = (r: GlucoseReading) => KIND_RANK[r.kind] * 10 + SOURCE_RANK[r.source];

/**
 * One reading per measurement, sorted by ts. Readings within `DUPLICATE_WINDOW_MS` of the one kept before them are the
 * same measurement (LibreLinkUp and the CSV store the same reading a few seconds apart); the better one stays:
 * historic beats scan beats current, then llu beats ha beats csv. `current` readings are kept only after the last
 * historic one (the live tail); before it, the historic curve already covers them.
 */
export function toSeries(readings: GlucoseReading[]): SeriesPoint[] {
  const sorted = readings
    .map((r) => ({ r, ts: Date.parse(r.ts) }))
    .filter((x) => !Number.isNaN(x.ts))
    .sort((a, b) => a.ts - b.ts);
  let lastHistoric = -Infinity;
  for (const x of sorted) if (x.r.kind === 'historic') lastHistoric = x.ts;

  const kept: { r: GlucoseReading; ts: number }[] = [];
  for (const x of sorted) {
    if (x.r.kind === 'current' && x.ts <= lastHistoric) continue;
    const prev = kept[kept.length - 1];
    if (prev && x.ts - prev.ts < DUPLICATE_WINDOW_MS) {
      if (rank(x.r) < rank(prev.r)) kept[kept.length - 1] = x;
      continue;
    }
    kept.push(x);
  }
  return kept.map(({ r, ts }) => ({ ts, mgDl: r.mgDl, trend: r.trend }));
}

/** A local day (YYYY-MM-DD) as [its local midnight, the next local midnight) in ms: 23 or 25 h across DST. */
export function dayBounds(day: string): { start: number; end: number } {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return { start: new Date(y, m - 1, d).getTime(), end: new Date(y, m - 1, d + 1).getTime() };
}

/** The series split wherever readings are more than `GAP_MS` apart, for drawing. */
export function segments(series: SeriesPoint[]): SeriesPoint[][] {
  const out: SeriesPoint[][] = [];
  for (const p of series) {
    const last = out[out.length - 1];
    const prev = last?.[last.length - 1];
    if (last && prev && p.ts - prev.ts <= GAP_MS) last.push(p);
    else out.push([p]);
  }
  return out;
}

export interface DayStats {
  min: number;
  max: number;
  mean: number;
  /** Share of readings in 70–180, 0…1. */
  inRange: number;
}

/** Range, average and time in range of the readings with `start <= ts < end`; null with none. */
export function dayStats(series: SeriesPoint[], start: number, end: number): DayStats | null {
  const values = series.filter((p) => p.ts >= start && p.ts < end).map((p) => p.mgDl);
  if (values.length === 0) return null;
  const sum = values.reduce((a, b) => a + b, 0);
  return {
    min: Math.min(...values),
    max: Math.max(...values),
    mean: Math.round(sum / values.length),
    inRange: values.filter((v) => v >= RANGE_LOW && v <= RANGE_HIGH).length / values.length,
  };
}

export interface Meal {
  start: number; // ms: the earliest eatenAt in the group
  foods: FoodEntry[]; // entries with eatenAt, each within 30 min of the previous one
  carbs: number; // Σ carbs × quantity
}

/** Timed food entries grouped into meals, earliest first; foods without eatenAt are dropped. */
export function groupMeals(foods: FoodEntry[]): Meal[] {
  const timed = foods
    .filter((f) => f.eatenAt)
    .map((f) => ({ f, ts: Date.parse(f.eatenAt!) }))
    .filter((x) => !Number.isNaN(x.ts))
    .sort((a, b) => a.ts - b.ts);
  const meals: Meal[] = [];
  let prevTs = -Infinity;
  for (const { f, ts } of timed) {
    const meal = meals[meals.length - 1];
    if (meal && ts - prevTs <= MEAL_GROUP_MS) meal.foods.push(f);
    else meals.push({ start: ts, foods: [f], carbs: 0 });
    prevTs = ts;
  }
  for (const meal of meals) meal.carbs = meal.foods.reduce((sum, f) => sum + f.carbs * f.quantity, 0);
  return meals;
}

export interface MealResponse {
  meal: Meal;
  baseline: number | null;
  peak: { ts: number; mgDl: number } | null; // max in (start, start + 2 h]
  rise: number | null; // peak − baseline
  at2h: number | null;
  /** Fewer than 80% of the expected readings in the 2 h window: show the meal but no numbers. */
  sparse: boolean;
  /** Another meal starts within 2 h: its numbers include that meal. */
  overlapsNext: boolean;
}

/** The reading closest to `target` within [from, to]; null with none. */
function closest(series: SeriesPoint[], target: number, from: number, to: number): SeriesPoint | null {
  let best: SeriesPoint | null = null;
  for (const p of series) {
    if (p.ts < from || p.ts > to) continue;
    if (!best || Math.abs(p.ts - target) < Math.abs(best.ts - target)) best = p;
  }
  return best;
}

export function mealResponses(series: SeriesPoint[], meals: Meal[]): MealResponse[] {
  const expected = RESPONSE_WINDOW_MS / READING_INTERVAL_MS;
  return meals.map((meal, i) => {
    const end = meal.start + RESPONSE_WINDOW_MS;
    const window = series.filter((p) => p.ts > meal.start && p.ts <= end);
    let peak: SeriesPoint | null = null;
    for (const p of window) if (!peak || p.mgDl > peak.mgDl) peak = p;
    const baseline = closest(series, meal.start, meal.start - BASELINE_BEFORE_MS, meal.start + BASELINE_AFTER_MS)?.mgDl ?? null;
    const next = meals[i + 1];
    return {
      meal,
      baseline,
      peak: peak ? { ts: peak.ts, mgDl: peak.mgDl } : null,
      rise: peak && baseline !== null ? peak.mgDl - baseline : null,
      at2h: closest(series, end, end - AT_2H_SLACK_MS, end + AT_2H_SLACK_MS)?.mgDl ?? null,
      sparse: window.length < MIN_COVERAGE * expected,
      overlapsNext: next !== undefined && next.start < end,
    };
  });
}
