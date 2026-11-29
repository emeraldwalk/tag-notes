import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { eatenAtFrom, eatenDay, entryWhen, formatEatenAt, timeInputValue } from './time';

// Node re-reads TZ when it is set, so local times below are Chicago's.
beforeEach(() => {
  vi.stubEnv('TZ', 'America/Chicago');
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe('meal time helpers', () => {
  it('turns a local day and time into UTC', () => {
    expect(eatenAtFrom('2026-11-24', '19:30')).toBe('2026-11-25T01:30:00.000Z');
    expect(eatenAtFrom('2026-11-24', '')).toBeUndefined();
    expect(eatenAtFrom('bad', '10:00')).toBeUndefined();
  });

  it('shows a UTC time as local', () => {
    expect(timeInputValue('2026-11-25T01:30:00.000Z')).toBe('19:30');
    expect(timeInputValue(undefined)).toBe('');
    expect(eatenDay('2026-11-25T01:30:00.000Z')).toBe('2026-11-24');
    expect(formatEatenAt('2026-11-25T01:30:00.000Z')).toMatch(/7:30/);
    expect(formatEatenAt(undefined)).toBe('');
  });
});

describe('entryWhen (Food form Date + Time)', () => {
  // 2026-11-25 09:00 in Chicago.
  const now = new Date('2026-11-25T15:00:00.000Z');

  it('a new entry left alone is now, today', () => {
    expect(entryWhen({ day: '2026-11-25', time: '09:00', touched: false, now })).toEqual({
      date: '2026-11-25',
      eatenAt: '2026-11-25T15:00:00.000Z',
    });
  });

  it('a new entry on another day keeps date and eatenAt on that day', () => {
    expect(entryWhen({ day: '2026-11-24', time: '19:00', touched: true, now })).toEqual({
      date: '2026-11-24',
      eatenAt: '2026-11-25T01:00:00.000Z',
    });
  });

  it('a new entry needs a time', () => {
    expect(entryWhen({ day: '2026-11-25', time: '', touched: true, now })).toEqual({ error: 'Enter the time you ate it.' });
  });

  it('refuses a future day or a cleared day', () => {
    expect(entryWhen({ day: '2026-11-26', time: '08:00', touched: true, now })).toHaveProperty('error');
    expect(entryWhen({ day: '', time: '08:00', touched: true, now })).toHaveProperty('error');
  });

  it('an untouched edit keeps its own date and time, even none', () => {
    const editing = { date: '2026-11-20' };
    expect(entryWhen({ day: '2026-11-20', time: '', touched: false, editing, now })).toEqual({ date: '2026-11-20', eatenAt: undefined });
  });

  it('an edit can move to another day, or clear its time', () => {
    const editing = { date: '2026-11-25', eatenAt: '2026-11-25T14:00:00.000Z' };
    expect(entryWhen({ day: '2026-11-24', time: '19:00', touched: true, editing, now })).toEqual({
      date: '2026-11-24',
      eatenAt: '2026-11-25T01:00:00.000Z',
    });
    expect(entryWhen({ day: '2026-11-23', time: '', touched: true, editing, now })).toEqual({ date: '2026-11-23', eatenAt: undefined });
  });
});
