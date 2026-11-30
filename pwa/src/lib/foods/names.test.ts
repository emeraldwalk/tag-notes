import { describe, expect, it } from 'vitest';
import { mergesWith, splitServing } from './names';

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
