// My Foods (defining foods, renaming a food everywhere). Pure.
import type { MyFood, SavedFoodInput } from './types';

/** A name ending in a bracketed serving, split: "Heavy cream (1 tbsp)" is "Heavy cream" and "1 tbsp". */
export function splitServing(name: string): { name: string; servingSize: string } | undefined {
  const m = /^(.*\S)\s*\(([^()]+)\)\s*$/.exec(name.trim());
  return m ? { name: m[1]!, servingSize: m[2]!.trim() } : undefined;
}

const key = (name: string) => name.trim().toLowerCase();

/** Another of my foods a rename would merge into (same name, case and spacing aside), if any. */
export function mergesWith<T extends Pick<MyFood, 'name'>>(foods: T[], from: string, to: string): T | undefined {
  if (key(to) === key(from)) return undefined;
  return foods.find((f) => key(f.name) === key(to));
}

const round = (n: number) => Math.round(n * 10) / 10;

/** "1 cup · 5g protein · 150 cal · 27g carbs": a food per serving, for a list row. */
export function describeFood(food: Pick<MyFood, 'servingSize' | 'protein' | 'calories' | 'carbs'>): string {
  const numbers = `${round(food.protein)}g protein · ${Math.round(food.calories)} cal · ${round(food.carbs)}g carbs`;
  return food.servingSize ? `${food.servingSize} · ${numbers}` : numbers;
}

/** What saving My Foods' sheet does: rename the food on its entries (and definition), and/or save its numbers. */
export interface FoodSavePlan {
  rename?: { from: string; name: string; servingSize: string };
  define?: SavedFoodInput;
}

/**
 * A new food is defined. An edited one is renamed when its name or serving size changed, and defined when its numbers
 * changed (from now on; logged entries keep theirs). Unchanged, nothing.
 */
export function planFoodSave(original: MyFood | undefined, values: SavedFoodInput): FoodSavePlan {
  if (!original) return { define: values };
  const plan: FoodSavePlan = {};
  const serving = values.servingSize ?? '';
  if (values.name !== original.name.trim() || serving !== (original.servingSize ?? '')) {
    plan.rename = { from: original.name, name: values.name, servingSize: serving };
  }
  if (values.protein !== original.protein || values.calories !== original.calories || values.carbs !== original.carbs) {
    plan.define = values;
  }
  return plan;
}
