import { For, Show } from 'solid-js';
import type { Dose } from '../lib/meds/types';
import { type Meal, RANGE_HIGH, RANGE_LOW, segments, type SeriesPoint } from '../lib/glucose/timeline';
import styles from './GlucoseChart.module.css';

export interface GlucoseChartProps {
  series: SeriesPoint[];
  /** The day shown, in ms: [start, end). */
  start: number;
  end: number;
  meals: Meal[];
  doses: Dose[];
  /** Today: the current time in ms, drawn as a vertical line. */
  now?: number;
}

const W = 360;
const LEFT = 28;
const RIGHT = 6;
const TOP = 8;
const PLOT_H = 160;
/** Two rows of markers under the plot: meals, then doses. */
const LANE_H = 18;
const AXIS_H = 16;
const H = TOP + PLOT_H + AXIS_H + 2 * LANE_H + 4;
const Y_MIN = 40;
const Y_MAX = 300;
const Y_TICKS = [RANGE_LOW, RANGE_HIGH, 250];
/** Markers closer than this (px) to the previous one in their row go on a second level. */
const MARKER_MIN_GAP = 22;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const y = (mgDl: number) => TOP + PLOT_H - ((clamp(mgDl, Y_MIN, Y_MAX) - Y_MIN) / (Y_MAX - Y_MIN)) * PLOT_H;

/** Local 12a, 3a, … 9p labels across the day, placed by real time so DST days come out right. */
function hourTicks(start: number): { ts: number; label: string }[] {
  const d = new Date(start);
  return [0, 3, 6, 9, 12, 15, 18, 21].map((h) => ({
    ts: new Date(d.getFullYear(), d.getMonth(), d.getDate(), h).getTime(),
    label: `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? 'a' : 'p'}`,
  }));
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

/** A day of glucose: the 70–180 band, the curve (broken at gaps), and meal and dose markers under it. */
function GlucoseChart(props: GlucoseChartProps) {
  const x = (ts: number) => LEFT + ((ts - props.start) / (props.end - props.start)) * (W - LEFT - RIGHT);
  const paths = () =>
    segments(props.series.filter((p) => p.ts >= props.start && p.ts < props.end)).map((seg) =>
      seg.map((p, i) => `${i ? 'L' : 'M'}${x(p.ts).toFixed(1)},${y(p.mgDl).toFixed(1)}`).join(''),
    );
  const mealMarks = () => {
    const xs = props.meals.map((m) => x(m.start));
    const lv = levels(xs);
    return props.meals.map((m, i) => ({ x: xs[i]!, level: lv[i]!, label: `${Math.round(m.carbs)}g` }));
  };
  const doseMarks = () => {
    const sorted = [...props.doses].sort((a, b) => a.takenAt.localeCompare(b.takenAt));
    const xs = sorted.map((d) => x(Date.parse(d.takenAt)));
    const lv = levels(xs);
    return sorted.map((d, i) => ({ x: xs[i]!, level: lv[i]!, name: d.medicineName }));
  };
  const axisY = TOP + PLOT_H;
  const mealLaneY = axisY + AXIS_H + LANE_H / 2;
  const doseLaneY = mealLaneY + LANE_H;

  return (
    <svg class={styles.chart} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Glucose for the day, with meals and doses">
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
      <For each={hourTicks(props.start)}>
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
      <Show when={props.now !== undefined && props.now >= props.start && props.now < props.end}>
        <line class={styles.now} x1={x(props.now!)} x2={x(props.now!)} y1={TOP} y2={axisY} />
      </Show>
      <For each={paths()}>{(d) => <path class={styles.curve} d={d} />}</For>
      <For each={doseMarks()}>
        {(m) => (
          <>
            <path class={styles.dose} d={`M${m.x},${doseLaneY - 4 - m.level * 6}l4,7h-8z`}>
              <title>{m.name}</title>
            </path>
          </>
        )}
      </For>
      <Show when={props.doses.length > 0 || props.meals.length > 0}>
        <text class={styles.laneLabel} x={2} y={mealLaneY}>
          Meals
        </text>
        <text class={styles.laneLabel} x={2} y={doseLaneY}>
          Meds
        </text>
      </Show>
    </svg>
  );
}

export default GlucoseChart;
