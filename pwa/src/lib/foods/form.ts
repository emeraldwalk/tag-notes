// The Food entry sheet's fields and what they save. Pure.
import { dateKey } from './targets';
import { entryWhen, timeInputValue } from './time';
import type { FoodEntry, FoodInput, MyFood, SavedFoodInput } from './types';

export interface FoodForm {
  name: string;
  servingSize: string;
  protein: string;
  calories: string;
  carbs: string;
  /** Servings eaten. */
  quantity: string;
  /** YYYY-MM-DD local: the day it was eaten (and counts towards). */
  day: string;
  /** HH:mm local; "" = unknown. */
  time: string;
}

const num = (n: number) => String(n);

/** A new entry: blank, or one of my foods with its numbers; eaten now. */
export function newEntryForm(food?: Pick<MyFood, 'name' | 'servingSize' | 'protein' | 'calories' | 'carbs'>, now = new Date()): FoodForm {
  return {
    name: food?.name.trim() ?? '',
    servingSize: food?.servingSize ?? '',
    protein: food ? num(food.protein) : '',
    calories: food ? num(food.calories) : '',
    carbs: food ? num(food.carbs) : '',
    quantity: '1',
    day: dateKey(now),
    time: timeInputValue(now),
  };
}

export function entryForm(entry: FoodEntry): FoodForm {
  return {
    name: entry.name,
    servingSize: entry.servingSize ?? '',
    protein: num(entry.protein),
    calories: num(entry.calories),
    carbs: num(entry.carbs),
    quantity: num(entry.quantity),
    day: entry.date,
    time: timeInputValue(entry.eatenAt),
  };
}

/** A number field: blank is 0; anything else must be a number ≥ 0. */
function amount(value: string, what: string): number {
  if (value.trim() === '') return 0;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new Error(`${what} must be a number.`);
  return n;
}

/** A food's name, serving size and numbers per serving; throws an Error to show. */
export function foodFromForm(form: Pick<FoodForm, 'name' | 'servingSize' | 'protein' | 'calories' | 'carbs'>): SavedFoodInput {
  const name = form.name.trim();
  if (!name) throw new Error('Name the food.');
  const servingSize = form.servingSize.trim();
  return {
    name,
    ...(servingSize ? { servingSize } : {}),
    protein: amount(form.protein, 'Protein'),
    calories: amount(form.calories, 'Calories'),
    carbs: amount(form.carbs, 'Carbs'),
  };
}

/**
 * The entry to save. `whenTouched`: the Date or Time field was changed; untouched, a new entry is eaten now and an
 * edit keeps its own time. Throws an Error to show.
 */
export function inputFromForm(form: FoodForm, opts: { whenTouched: boolean; editing?: FoodEntry; now?: Date }): FoodInput {
  const food = foodFromForm(form);
  const quantity = form.quantity.trim() === '' ? 1 : amount(form.quantity, 'Servings');
  if (quantity === 0) throw new Error('Servings must be more than 0.');
  const when = entryWhen({ day: form.day, time: form.time, touched: opts.whenTouched, editing: opts.editing, now: opts.now ?? new Date() });
  if ('error' in when) throw new Error(when.error);
  return { ...food, quantity, date: when.date, eatenAt: when.eatenAt };
}

/** "24g protein · 300 cal · 4g carbs" for the servings in the form, or undefined while a field isn't a number. */
export function formTotals(form: FoodForm): string | undefined {
  const q = form.quantity.trim() === '' ? 1 : Number(form.quantity);
  const n = (v: string) => (v.trim() === '' ? 0 : Number(v));
  const [p, c, k] = [n(form.protein), n(form.calories), n(form.carbs)];
  if (![q, p, c, k].every(Number.isFinite)) return undefined;
  return `${Math.round(p * q)}g protein · ${Math.round(c * q)} cal · ${Math.round(k * q)}g carbs`;
}
