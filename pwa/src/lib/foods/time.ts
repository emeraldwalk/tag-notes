import { dateKey } from './targets';

/** `eatenAt` as a local clock time ("1:05 PM"); empty when unknown. */
export function formatEatenAt(eatenAt: string | undefined): string {
  if (!eatenAt) return '';
  return new Date(eatenAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
}

/** A local time as an `<input type="time">` value (HH:mm); empty when unknown. */
export function timeInputValue(eatenAt: string | Date | undefined): string {
  if (!eatenAt) return '';
  const d = typeof eatenAt === 'string' ? new Date(eatenAt) : eatenAt;
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** The local day (YYYY-MM-DD) plus a time field's HH:mm, as UTC ISO 8601; undefined if the time is empty or bad. */
export function eatenAtFrom(day: string, time: string): string | undefined {
  const t = /^(\d{2}):(\d{2})$/.exec(time);
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!t || !d) return undefined;
  const local = new Date(Number(d[1]), Number(d[2]) - 1, Number(d[3]), Number(t[1]), Number(t[2]));
  return Number.isNaN(local.getTime()) ? undefined : local.toISOString();
}

/** The local day an `eatenAt` falls on. */
export const eatenDay = (eatenAt: string) => dateKey(new Date(eatenAt));

/** What the Food form's Date and Time fields hold when saving (plan 18). */
export interface EntryWhenInput {
  /** Date field, YYYY-MM-DD local. */
  day: string;
  /** Time field, HH:mm local; "" when cleared. */
  time: string;
  /** Whether the Date or Time field was changed by hand. */
  touched: boolean;
  /** The entry being edited, as loaded; absent for a new entry. */
  editing?: { date: string; eatenAt?: string };
  now: Date;
}

export type EntryWhen = { date: string; eatenAt?: string } | { error: string };

/**
 * `date` and `eatenAt` to save from the Food form. Untouched: a new entry is now, an edit keeps its own. Touched: both
 * come from the fields, on the same local day; a new entry needs a time, an edit may clear it.
 */
export function entryWhen(input: EntryWhenInput): EntryWhen {
  const { editing } = input;
  if (!input.touched) {
    return editing ? { date: editing.date, eatenAt: editing.eatenAt } : { date: dateKey(input.now), eatenAt: input.now.toISOString() };
  }
  const eatenAt = eatenAtFrom(input.day, input.time);
  if (!eatenAt && !editing) return { error: 'Enter the time you ate it.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.day)) return { error: 'Enter the day you ate it.' };
  if (input.day > dateKey(input.now)) return { error: "The day can't be in the future." };
  return { date: input.day, eatenAt };
}
