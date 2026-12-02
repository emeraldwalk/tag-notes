import { describe, expect, it } from 'vitest';
import { describeFood, mergesWith, planFoodSave, splitServing } from './names';
import type { MyFood } from './types';

describe('splitServing', () => {
  it('splits a trailing bracketed serving off the name', () => {
    expect(splitServing('Heavy cream (1 tbsp)')).toEqual({ name: 'Heavy cream', servingSize: '1 tbsp' });
    expect(splitServing('Peanut butter (2tbsp) ')).toEqual({ name: 'Peanut butter', servingSize: '2tbsp' });
    expect(splitServing('Chicken 5.5oz')).toBeUndefined();
    expect(splitServing('(1 cup)')).toBeUndefined();
  });
});

describe('mergesWith', () => {
  const foods = [
    { name: 'Grilled chicken', entries: 3 },
    { name: 'Grilled chicken (3oz)', entries: 5 },
  ];
  it('finds another food with the new name, not the one being renamed', () => {
    expect(mergesWith(foods, 'Grilled chicken (3oz)', ' grilled CHICKEN')).toBe(foods[0]);
    expect(mergesWith(foods, 'Grilled chicken', 'Grilled Chicken')).toBeUndefined();
    expect(mergesWith(foods, 'Grilled chicken (3oz)', 'Chicken')).toBeUndefined();
  });
});

describe('describeFood', () => {
  it('gives the serving size and numbers per serving', () => {
    expect(describeFood({ servingSize: '1 cup', protein: 5.25, calories: 150.4, carbs: 27 })).toBe('1 cup · 5.3g protein · 150 cal · 27g carbs');
    expect(describeFood({ protein: 0, calories: 2, carbs: 0 })).toBe('0g protein · 2 cal · 0g carbs');
  });
});

describe('planFoodSave', () => {
  const oats: MyFood = { name: 'Oats ', servingSize: '1 cup', protein: 5, calories: 150, carbs: 27, entries: 3, saved: false, lastAt: '2026-11-30T12:00:00Z' };
  const same = { name: 'Oats', servingSize: '1 cup', protein: 5, calories: 150, carbs: 27 };

  it('defines a new food', () => {
    expect(planFoodSave(undefined, same)).toEqual({ define: same });
  });

  it('renames when the name or serving size changes, and defines when the numbers do', () => {
    expect(planFoodSave(oats, same)).toEqual({});
    expect(planFoodSave(oats, { ...same, servingSize: undefined })).toEqual({ rename: { from: 'Oats ', name: 'Oats', servingSize: '' } });
    expect(planFoodSave(oats, { ...same, protein: 6 })).toEqual({ define: { ...same, protein: 6 } });
    expect(planFoodSave(oats, { ...same, name: 'Rolled oats', calories: 140 })).toEqual({
      rename: { from: 'Oats ', name: 'Rolled oats', servingSize: '1 cup' },
      define: { ...same, name: 'Rolled oats', calories: 140 },
    });
  });
});
