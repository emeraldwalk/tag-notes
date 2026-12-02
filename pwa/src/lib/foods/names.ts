// My Foods (renaming a food everywhere). Pure.
import type { MyFood } from './types';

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
