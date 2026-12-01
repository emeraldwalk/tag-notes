import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lastTab, rememberTab, tabOf } from './lastTab';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
});

describe('last tab', () => {
  it('remembers the tab of the path I was on, and opens Notes when there is none', () => {
    expect(lastTab()).toBe('/notes');
    rememberTab('/food/history');
    expect(lastTab()).toBe('/food');
    rememberTab('/inbox');
    expect(lastTab()).toBe('/inbox');
    rememberTab('/nowhere');
    expect(lastTab()).toBe('/inbox');
  });

  it('copes with storage that throws or holds junk', () => {
    store.set('tracker.lastTab', '/evil');
    expect(lastTab()).toBe('/notes');
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } });
    expect(() => rememberTab('/food')).not.toThrow();
    expect(lastTab()).toBe('/notes');
  });

  it('knows which tab a path is under', () => {
    expect(tabOf('/glucose')).toBe('/glucose');
    expect(tabOf('/notes/abc')).toBe('/notes');
    expect(tabOf('/foodish')).toBeUndefined();
  });
});
