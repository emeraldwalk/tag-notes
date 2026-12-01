import { createEffect, createSignal, For, on, Show } from 'solid-js';
import type { Dose } from '../lib/meds/types';
import { type Meal, RANGE_HIGH, RANGE_LOW, segments, type SeriesPoint } from '../lib/glucose/timeline';
import { DAY_MS, panWindow, type TimeWindow, tickStepMs, zoomWindow } from '../lib/glucose/zoom';
import styles from './GlucoseChart.module.css';

export interface GlucoseChartProps {
  series: SeriesPoint[];
  /** The period shown (a day, week or month), in ms: [start, end). */
  start: number;
  end: number;
  meals: Meal[];
  doses: Dose[];
  /** Today: the current time in ms, drawn as a vertical line. */
  now?: number;
  /** The meal and dose rows under the plot (the day view). Default true. */
  markers?: boolean;
  /** The zoom-out button's label. Default "Show all day". */
  resetLabel?: string;
}

const W = 360;
const LEFT = 28;
const RIGHT = 6;
const TOP = 8;
const PLOT_H = 160;
/** Two rows of markers under the plot: meals, then doses. */
const LANE_H = 18;
const AXIS_H = 16;
const Y_MIN = 40;
const Y_MAX = 300;
const Y_TICKS = [RANGE_LOW, RANGE_HIGH, 250];
/** Markers closer than this (px) to the previous one in their row go on a second level. */
const MARKER_MIN_GAP = 22;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const y = (mgDl: number) => TOP + PLOT_H - ((clamp(mgDl, Y_MIN, Y_MAX) - Y_MIN) / (Y_MAX - Y_MIN)) * PLOT_H;

/** Two taps closer together than this reset the zoom. */
const DOUBLE_TAP_MS = 300;
/** A pointer that moves less than this (px) between down and up is a tap. */
const TAP_SLOP_PX = 8;

/** "Tue 24" for daily ticks, "Nov 8" for weekly ones. */
const dayTick = (t: Date, daily: boolean) =>
  daily ? `${t.toLocaleDateString(undefined, { weekday: 'short' })} ${t.getDate()}` : t.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/**
 * Labels across the visible window, every `tickStepMs` from the period's first midnight: local clock times (12a, 3a,
 * 1:30p, …) or, for a day or more, dates. Over more than one day, midnight shows the date. Placed by local wall-clock
 * time, so DST days come out right.
 */
function ticks(periodStart: number, view: TimeWindow, multiDay: boolean): { ts: number; label: string }[] {
  const d = new Date(periodStart);
  const step = tickStepMs(view.end - view.start);
  const out: { ts: number; label: string }[] = [];
  for (let k = 0; ; k++) {
    const t =
      step >= DAY_MS
        ? new Date(d.getFullYear(), d.getMonth(), d.getDate() + k * (step / DAY_MS))
        : new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, k * (step / 60_000));
    const ts = t.getTime();
    if (ts >= view.end) break;
    if (ts < view.start) continue;
    const h = t.getHours();
    const m = t.getMinutes();
    if (step >= DAY_MS || (multiDay && h === 0 && m === 0)) out.push({ ts, label: dayTick(t, step <= DAY_MS) });
    else out.push({ ts, label: `${h % 12 === 0 ? 12 : h % 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'a' : 'p'}` });
  }
  return out;
}

/** x positions, each with a level (0 or 1) so neighbours that would overlap alternate. */
function levels(xs: number[]): number[] {
  let prevX = -Infinity;
  let prevLevel = 1;
  return xs.map((x) => {
    const level = x - prevX < MARKER_MIN_GAP ? 1 - prevLevel : 0;
    prevX = x;
    prevLevel = level;
    return level;
  });
}

/**
 * A day, week or month of glucose: the 70–180 band, the curve (broken at gaps, red below 70), the period's min and max,
 * and on a day, meal and dose markers under it. Pinch (or
 * ctrl/trackpad-pinch wheel) zooms the time axis, one finger drags it while zoomed, and a double tap or Reset shows
 * the whole day again. Vertical scrolling stays with the page.
 */
function GlucoseChart(props: GlucoseChartProps) {
  const bounds = (): TimeWindow => ({ start: props.start, end: props.end });
  const [view, setView] = createSignal<TimeWindow>(bounds());
  // A new period shows all of it. The end alone moving (today's edge following the clock) keeps a zoom, and widens
  // the view only when it showed everything.
  createEffect(
    on(
      () => [props.start, props.end] as const,
      ([start], prev) => {
        const v = view();
        if (!prev || start !== prev[0] || (v.start <= prev[0] && v.end >= prev[1])) setView(bounds());
        else setView(panWindow(v, bounds(), 0));
      },
      { defer: true },
    ),
  );
  const zoomed = () => view().start > props.start || view().end < props.end;

  const PLOT_W = W - LEFT - RIGHT;
  const markers = () => props.markers !== false;
  const H = () => TOP + PLOT_H + AXIS_H + (markers() ? 2 * LANE_H : 0) + 4;
  const multiDay = () => props.end - props.start > 26 * 60 * 60_000;
  /** The period's lowest and highest readings. */
  const extremes = () => {
    const values = props.series.filter((p) => p.ts >= props.start && p.ts < props.end).map((p) => p.mgDl);
    return values.length ? { min: Math.min(...values), max: Math.max(...values) } : undefined;
  };
  /** Where the curve turns red, as a share of the plot's height from the top. */
  const lowStop = (y(RANGE_LOW) - TOP) / PLOT_H;
  const x = (ts: number) => LEFT + ((ts - view().start) / (view().end - view().start)) * PLOT_W;
  const visible = (ts: number) => ts >= view().start && ts <= view().end;
  const paths = () => {
    // One reading either side of the window, so the line runs to the edges.
    const span = view().end - view().start;
    const inView = props.series.filter((p) => p.ts >= view().start - span * 0.1 && p.ts <= view().end + span * 0.1);
    return segments(inView.filter((p) => p.ts >= props.start && p.ts < props.end)).map((seg) =>
      seg.map((p, i) => `${i ? 'L' : 'M'}${x(p.ts).toFixed(1)},${y(p.mgDl).toFixed(1)}`).join(''),
    );
  };
  const mealMarks = () => {
    const shown = props.meals.filter((m) => visible(m.start));
    const xs = shown.map((m) => x(m.start));
    const lv = levels(xs);
    return shown.map((m, i) => ({ x: xs[i]!, level: lv[i]!, label: `${Math.round(m.carbs)}g` }));
  };
  const doseMarks = () => {
    const sorted = props.doses.filter((d) => visible(Date.parse(d.takenAt))).sort((a, b) => a.takenAt.localeCompare(b.takenAt));
    const xs = sorted.map((d) => x(Date.parse(d.takenAt)));
    const lv = levels(xs);
    return sorted.map((d, i) => ({ x: xs[i]!, level: lv[i]!, name: d.medicineName }));
  };

  // Gestures. Pointer positions are kept in viewBox units.
  let svg: SVGSVGElement | undefined;
  const pointers = new Map<number, number>();
  let gesture: { view: TimeWindow; a: number; b?: number } | undefined;
  let down: { x: number; at: number } | undefined;
  let lastTap = 0;
  const toViewBoxX = (clientX: number) => {
    const rect = svg!.getBoundingClientRect();
    return ((clientX - rect.left) / rect.width) * W;
  };
  const tsAt = (vx: number, v: TimeWindow) => v.start + ((vx - LEFT) / PLOT_W) * (v.end - v.start);
  const startGesture = () => {
    const [a, b] = [...pointers.values()];
    gesture = a === undefined ? undefined : { view: view(), a, b };
  };
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    svg!.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, toViewBoxX(e.clientX));
    if (pointers.size === 1) down = { x: e.clientX, at: e.timeStamp };
    startGesture();
  };
  const onPointerMove = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId) || !gesture) return;
    pointers.set(e.pointerId, toViewBoxX(e.clientX));
    const [a, b] = [...pointers.values()];
    const g = gesture.view;
    const span = g.end - g.start;
    if (b !== undefined && gesture.b !== undefined && a !== undefined) {
      // Pinch: the time under the starting midpoint follows the fingers' midpoint, scaled by their spread.
      const spread0 = Math.abs(gesture.b - gesture.a);
      const spread = Math.abs(b - a);
      if (spread0 < 10 || spread < 10) return;
      const focus = tsAt((gesture.a + gesture.b) / 2, g);
      const zoomedView = zoomWindow(g, bounds(), focus, spread / spread0);
      const mid = (a + b) / 2;
      const shift = focus - tsAt(mid, zoomedView);
      setView(panWindow(zoomedView, bounds(), shift));
    } else if (a !== undefined && b === undefined) {
      setView(panWindow(g, bounds(), -((a - gesture.a) / PLOT_W) * span));
    }
  };
  const onPointerUp = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    if (pointers.size === 0 && down && Math.abs(e.clientX - down.x) < TAP_SLOP_PX) {
      if (e.timeStamp - lastTap < DOUBLE_TAP_MS) {
        setView(bounds());
        lastTap = 0;
      } else lastTap = e.timeStamp;
    }
    if (pointers.size === 0) down = undefined;
    startGesture();
  };
  // Trackpad pinch (and ctrl + wheel) on a computer.
  const onWheel = (e: WheelEvent) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    setView(zoomWindow(view(), bounds(), tsAt(toViewBoxX(e.clientX), view()), Math.exp(-e.deltaY / 100)));
  };
  const axisY = TOP + PLOT_H;
  const mealLaneY = axisY + AXIS_H + LANE_H / 2;
  const doseLaneY = mealLaneY + LANE_H;

  return (
    <div class={styles.wrap}>
      <svg
        ref={svg}
        class={styles.chart}
        viewBox={`0 0 ${W} ${H()}`}
        role="img"
        aria-label="Glucose over time, with its lowest and highest readings. Pinch to zoom the time axis."
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        <defs>
          <clipPath id="glucose-plot">
            <rect x={LEFT} y={0} width={PLOT_W} height={H()} />
          </clipPath>
          {/* In user space, so the colour changes at 70 mg/dL whatever a path's own extent. */}
          <linearGradient id="glucose-curve-color" gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={TOP} y2={TOP + PLOT_H}>
            <stop class={styles.stopNormal} offset={0} />
            <stop class={styles.stopNormal} offset={lowStop} />
            <stop class={styles.stopLow} offset={lowStop} />
            <stop class={styles.stopLow} offset={1} />
          </linearGradient>
        </defs>
        <rect class={styles.range} x={LEFT} width={W - LEFT - RIGHT} y={y(RANGE_HIGH)} height={y(RANGE_LOW) - y(RANGE_HIGH)} />
        <For each={Y_TICKS}>
          {(v) => (
            <>
              <line class={styles.grid} x1={LEFT} x2={W - RIGHT} y1={y(v)} y2={y(v)} />
              <text class={styles.yLabel} x={LEFT - 4} y={y(v)}>
                {v}
              </text>
            </>
          )}
        </For>
        <For each={ticks(props.start, view(), multiDay())}>
          {(t) => (
            <>
              <line class={styles.grid} x1={x(t.ts)} x2={x(t.ts)} y1={TOP} y2={axisY} />
              <text class={styles.xLabel} x={x(t.ts)} y={axisY + AXIS_H - 4}>
                {t.label}
              </text>
            </>
          )}
        </For>
        <line class={styles.axis} x1={LEFT} x2={W - RIGHT} y1={axisY} y2={axisY} />
        <Show when={extremes()}>
          {(e) => (
            <>
              <line class={styles.extreme} x1={LEFT} x2={W - RIGHT} y1={y(e().max)} y2={y(e().max)} />
              <line class={styles.extreme} x1={LEFT} x2={W - RIGHT} y1={y(e().min)} y2={y(e().min)} />
            </>
          )}
        </Show>
        <For each={mealMarks()}>
          {(m) => (
            <>
              <line class={styles.mealLine} x1={m.x} x2={m.x} y1={TOP} y2={axisY} />
              <circle class={styles.meal} cx={m.x} cy={mealLaneY - m.level * 6} r={3.5} />
              <text class={styles.mealLabel} x={m.x + 5} y={mealLaneY - m.level * 6}>
                {m.label}
              </text>
            </>
          )}
        </For>
        <Show when={props.now !== undefined && visible(props.now)}>
          <line class={styles.now} x1={x(props.now!)} x2={x(props.now!)} y1={TOP} y2={axisY} />
        </Show>
        <g clip-path="url(#glucose-plot)">
          <For each={paths()}>{(d) => <path class={styles.curve} d={d} />}</For>
        </g>
        {/* After the curve, so it never hides them. */}
        <Show when={extremes()}>
          {(e) => (
            <>
              <text class={styles.extremeLabel} x={W - RIGHT - 2} y={y(e().max) < TOP + 10 ? y(e().max) + 7 : y(e().max) - 6}>
                max {e().max}
              </text>
              <text class={styles.extremeLabel} x={W - RIGHT - 2} y={y(e().min) > axisY - 10 ? y(e().min) - 6 : y(e().min) + 7}>
                min {e().min}
              </text>
            </>
          )}
        </Show>
        <For each={doseMarks()}>
          {(m) => (
            <>
              <path class={styles.dose} d={`M${m.x},${doseLaneY - 4 - m.level * 6}l4,7h-8z`}>
                <title>{m.name}</title>
              </path>
            </>
          )}
        </For>
        <Show when={markers() && (props.doses.length > 0 || props.meals.length > 0)}>
          <text class={styles.laneLabel} x={2} y={mealLaneY}>
            Meals
          </text>
          <text class={styles.laneLabel} x={2} y={doseLaneY}>
            Meds
          </text>
        </Show>
      </svg>
      <Show when={zoomed()}>
        <button type="button" class={styles.reset} onClick={() => setView(bounds())}>
          {props.resetLabel ?? 'Show all day'}
        </button>
      </Show>
    </div>
  );
}

export default GlucoseChart;
