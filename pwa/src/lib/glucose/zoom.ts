// The glucose chart's visible time window when pinch-zoomed on the x axis. Pure.

export interface TimeWindow {
  start: number; // ms
  end: number; // ms
}

/** Zoomed in no further than this. */
export const MIN_SPAN_MS = 60 * 60_000;

/** `view` moved by `deltaMs`, kept inside `bounds`. */
export function panWindow(view: TimeWindow, bounds: TimeWindow, deltaMs: number): TimeWindow {
  const span = view.end - view.start;
  const start = Math.min(Math.max(view.start + deltaMs, bounds.start), bounds.end - span);
  return { start, end: start + span };
}

/**
 * `view` scaled by `factor` (> 1 zooms in) around `focus`, which stays at the same place on screen. The span stays
 * between `MIN_SPAN_MS` and the whole of `bounds`, and the window inside `bounds`.
 */
export function zoomWindow(view: TimeWindow, bounds: TimeWindow, focus: number, factor: number): TimeWindow {
  const span = view.end - view.start;
  const full = bounds.end - bounds.start;
  const next = Math.min(full, Math.max(Math.min(MIN_SPAN_MS, full), span / factor));
  const ratio = span > 0 ? (focus - view.start) / span : 0.5;
  const start = focus - ratio * next;
  return panWindow({ start, end: start + next }, bounds, 0);
}

export const HOUR_MS = 60 * 60_000;
export const DAY_MS = 24 * HOUR_MS;

/** Tick spacing for a visible span: about 4–8 labels across. A day or more is a whole number of days. */
export function tickStepMs(span: number): number {
  const hour = HOUR_MS;
  if (span <= 2 * hour) return 15 * 60_000;
  if (span <= 4 * hour) return 30 * 60_000;
  if (span <= 8 * hour) return hour;
  if (span <= 14 * hour) return 2 * hour;
  if (span <= 26 * hour) return 3 * hour;
  if (span <= 2 * DAY_MS) return 6 * hour;
  if (span <= 4 * DAY_MS) return 12 * hour;
  if (span <= 8 * DAY_MS) return DAY_MS;
  if (span <= 16 * DAY_MS) return 2 * DAY_MS;
  return 7 * DAY_MS;
}
