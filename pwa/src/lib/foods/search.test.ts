import { describe, expect, it } from 'vitest';
import { filterFoodsByName } from './search';

const foods = [{ name: 'Greek yogurt' }, { name: 'Chicken burrito' }, { name: 'Yogurt, plain' }];

describe('filterFoodsByName', () => {
  it('matches every word, in any order and case', () => {
    expect(filterFoodsByName(foods, 'YOG')).toEqual([foods[0], foods[2]]);
    expect(filterFoodsByName(foods, 'yogurt greek')).toEqual([foods[0]]);
    expect(filterFoodsByName(foods, 'pizza')).toEqual([]);
  });

  it('returns everything for an empty query', () => {
    expect(filterFoodsByName(foods, '  ')).toBe(foods);
  });
});
