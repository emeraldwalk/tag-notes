import type { FoodEntry } from './types';

/** Foods whose name contains every word of `query` (any order, any case); all of them for an empty query. */
export function filterFoodsByName<T extends Pick<FoodEntry, 'name'>>(foods: T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return foods;
  return foods.filter((f) => {
    const name = f.name.toLowerCase();
    return words.every((w) => name.includes(w));
  });
}
