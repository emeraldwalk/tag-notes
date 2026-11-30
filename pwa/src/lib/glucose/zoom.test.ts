import { describe, expect, it } from 'vitest';
import { MIN_SPAN_MS, panWindow, tickStepMs, zoomWindow } from './zoom';

const H = 60 * 60_000;
const day = { start: 0, end: 24 * H };

describe('zoomWindow', () => {
  it('zooms in around the focus, keeping it in place', () => {
    const v = zoomWindow(day, day, 6 * H, 2);
    expect(v).toEqual({ start: 3 * H, end: 15 * H });
  });

  it('stops at the minimum span and at the whole day', () => {
    const tight = zoomWindow(day, day, 12 * H, 1000);
    expect(tight.end - tight.start).toBe(MIN_SPAN_MS);
    expect(zoomWindow(tight, day, 12 * H, 0.0001)).toEqual(day);
  });

  it('stays inside the day near an edge', () => {
    expect(zoomWindow({ start: 0, end: 4 * H }, day, 0, 0.5)).toEqual({ start: 0, end: 8 * H });
    expect(zoomWindow({ start: 20 * H, end: 24 * H }, day, 24 * H, 0.5)).toEqual({ start: 16 * H, end: 24 * H });
  });
});

describe('panWindow', () => {
  it('moves and clamps to the day', () => {
    const v = { start: 4 * H, end: 8 * H };
    expect(panWindow(v, day, 2 * H)).toEqual({ start: 6 * H, end: 10 * H });
    expect(panWindow(v, day, -10 * H)).toEqual({ start: 0, end: 4 * H });
    expect(panWindow(v, day, 30 * H)).toEqual({ start: 20 * H, end: 24 * H });
  });
});

describe('tickStepMs', () => {
  it('ticks more often when zoomed in', () => {
    expect(tickStepMs(24 * H)).toBe(3 * H);
    expect(tickStepMs(6 * H)).toBe(H);
    expect(tickStepMs(H)).toBe(15 * 60_000);
  });

  it('ticks by whole days for a week and by weeks for a month', () => {
    expect(tickStepMs(25 * H)).toBe(3 * H); // a fall-back day
    expect(tickStepMs(3 * 24 * H)).toBe(12 * H);
    expect(tickStepMs(7 * 24 * H)).toBe(24 * H);
    expect(tickStepMs(31 * 24 * H)).toBe(7 * 24 * H);
  });
});
