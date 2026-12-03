// Today's "Usually around now" suggestions: foods I've eaten at about this time on most recent days. Pure.
import { dateKey } from './targets';
import type { FoodEntry } from './types';

/** How many days back the pattern is read from (today aside). */
export const SUGGEST_DAYS = 14;
/** How far (minutes) from now an earlier meal still counts as "around now". */
export const SUGGEST_WINDOW_MIN = 90;
/** A food must have been eaten around now on at least this many of the last `RECENT_DAYS` days. */
export const MIN_RECENT_DAYS = 3;
export const RECENT_DAYS = 7;
/** Each day further back counts this much less. */
const DECAY = 0.85;
export const MAX_SUGGESTIONS = 3;

export interface FoodSuggestion {
  /** The food as last logged: name, serving, quantity and numbers per unit. */
  name: string;
  servingSize?: string;
  quantity: number;
  protein: number;
  calories: number;
  carbs: number;
  /** Local minutes after midnight it's usually eaten at (around now). */
  usualMinutes: number;
  /** On how many of the last `SUGGEST_DAYS` days it was eaten around now. */
  days: number;
}

const key = (name: string) => name.trim().toLowerCase().replace(/\s+/g, ' ');
const MINUTES_PER_DAY = 24 * 60;
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
/** `m` minus `from`, wrapped to -720…720 (so 23:50 is 20 minutes before 00:10). */
const offset = (m: number, from: number) => ((((m - from) % MINUTES_PER_DAY) + MINUTES_PER_DAY * 1.5) % MINUTES_PER_DAY) - MINUTES_PER_DAY / 2;
const dayNumber = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return Date.UTC(y!, m! - 1, d!) / 86_400_000;
};
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
};

/** The first day (YYYY-MM-DD) whose entries `suggestFoods` reads. */
export function suggestSince(now: Date): string {
  const d = new Date(now);
  d.setDate(d.getDate() - SUGGEST_DAYS);
  return dateKey(d);
}

/**
 * Foods to suggest now, best first: eaten within `SUGGEST_WINDOW_MIN` of this time of day on at least
 * `MIN_RECENT_DAYS` of the last `RECENT_DAYS` days, recent days counting most. A food already logged today near its
 * usual time is left out. Entries without a time don't count.
 */
export function suggestFoods(entries: FoodEntry[], now: Date): FoodSuggestion[] {
  const today = dayNumber(dateKey(now));
  const nowMin = minutesOf(now);

  interface Group {
    latest: FoodEntry;
    /** Days ago → offsets (minutes from now) of the entries that day. */
    byDay: Map<number, number[]>;
    /** Today's offsets from now. */
    todayAt: number[];
  }
  const groups = new Map<string, Group>();

  for (const entry of entries) {
    const k = key(entry.name);
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { latest: entry, byDay: new Map(), todayAt: [] }));
    if (entry.createdAt > g.latest.createdAt) g.latest = entry;
    if (!entry.eatenAt) continue;
    const at = new Date(entry.eatenAt);
    const ago = today - dayNumber(dateKey(at));
    const off = offset(minutesOf(at), nowMin);
    if (ago === 0) g.todayAt.push(off);
    else if (ago > 0 && ago <= SUGGEST_DAYS && Math.abs(off) <= SUGGEST_WINDOW_MIN) {
      const list = g.byDay.get(ago) ?? [];
      list.push(off);
      g.byDay.set(ago, list);
    }
  }

  const scored: { suggestion: FoodSuggestion; score: number; distance: number }[] = [];
  for (const g of groups.values()) {
    const recent = [...g.byDay.keys()].filter((ago) => ago <= RECENT_DAYS).length;
    if (recent < MIN_RECENT_DAYS) continue;
    // One time per day (the one nearest now), so a food eaten twice in the window doesn't pull the usual time.
    const perDay = [...g.byDay.values()].map((offs) => offs.reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a)));
    const usual = Math.round(median(perDay));
    if (g.todayAt.some((off) => Math.abs(off - usual) <= SUGGEST_WINDOW_MIN)) continue;
    const score = [...g.byDay.keys()].reduce((sum, ago) => sum + DECAY ** (ago - 1), 0);
    const { name, servingSize, quantity, protein, calories, carbs } = g.latest;
    scored.push({
      suggestion: {
        name,
        ...(servingSize ? { servingSize } : {}),
        quantity,
        protein,
        calories,
        carbs,
        usualMinutes: (((nowMin + usual) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY,
        days: g.byDay.size,
      },
      score,
      distance: Math.abs(usual),
    });
  }

  return scored
    .sort((a, b) => b.score - a.score || a.distance - b.distance || a.suggestion.name.localeCompare(b.suggestion.name))
    .slice(0, MAX_SUGGESTIONS)
    .map((s) => s.suggestion);
}

/** The usual time as a local clock time ("7:30 AM"). */
export function formatUsual(minutes: number): string {
  const d = new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60);
  return d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}
