import { A } from '@solidjs/router';
import { createEffect, createResource, createSignal, on, onCleanup, Show } from 'solid-js';
import { foodStore } from '../lib/foods/store-instance';
import { getFoodTargets, todayDateKey } from '../lib/foods/targets';
import { getGlucose } from '../lib/glucose/api';
import { periodBounds } from '../lib/glucose/period';
import { toSeries } from '../lib/glucose/timeline';
import { trendArrow } from '../lib/glucose/trend';
import { medsStore } from '../lib/meds/store-instance';
import { formatTime } from '../lib/meds/time';
import { leftOrOver, summarize, type TodaySummary as Summary } from '../lib/today';
import styles from './TodaySummary.module.css';

export interface TodaySummaryProps {
  /** Bumped after anything that may have logged something (accepting a proposal): the tiles load again. */
  version: number;
}

/** Glucose arrives every few minutes; the tiles reload this often while shown, and when the app comes back. */
const REFRESH_MS = 5 * 60_000;
/** How long a tile that just changed stays highlighted. */
const CHANGED_MS = 2_500;

async function loadToday(): Promise<Summary> {
  const day = todayDateKey();
  const { start } = periodBounds('day', day);
  const now = Date.now();
  const [foods, targets, readings, doses] = await Promise.all([
    foodStore.listByDate(day),
    getFoodTargets(),
    getGlucose(new Date(start).toISOString(), new Date(now + 60_000).toISOString()),
    medsStore.listDoses({ from: new Date(start).toISOString(), to: new Date(now + 60_000).toISOString() }),
  ]);
  return summarize({ foods, targets, series: toSeries(readings), doses, start, now });
}

type Tile = 'food' | 'glucose' | 'meds';
const fingerprint = (s: Summary, tile: Tile) => JSON.stringify(s[tile]);

/**
 * The Today tab's tiles, under the capture box: what's left of my food targets, the latest glucose, today's doses.
 * Each opens its tab. A tile that changed since the last load (a proposal just accepted) is highlighted briefly, so a
 * dictated entry shows what it updated without switching tabs.
 */
function TodaySummary(props: TodaySummaryProps) {
  const [tick, setTick] = createSignal(0);
  const [summary] = createResource(() => [props.version, tick()] as const, loadToday);
  const [changed, setChanged] = createSignal<Set<Tile>>(new Set());

  let previous: Summary | undefined;
  let clearTimer: ReturnType<typeof setTimeout> | undefined;
  createEffect(
    on(summary, (s) => {
      if (!s) return;
      if (previous) {
        const tiles = (['food', 'glucose', 'meds'] as const).filter((t) => fingerprint(s, t) !== fingerprint(previous!, t));
        if (tiles.length) {
          setChanged(new Set(tiles));
          clearTimeout(clearTimer);
          clearTimer = setTimeout(() => setChanged(new Set<Tile>()), CHANGED_MS);
        }
      }
      previous = s;
    }),
  );

  const timer = setInterval(() => setTick((n) => n + 1), REFRESH_MS);
  const onVisible = () => {
    if (document.visibilityState === 'visible') setTick((n) => n + 1);
  };
  document.addEventListener('visibilitychange', onVisible);
  onCleanup(() => {
    clearInterval(timer);
    clearTimeout(clearTimer);
    document.removeEventListener('visibilitychange', onVisible);
  });

  // The last good summary stays up while a reload runs or fails.
  const shown = () => (summary.state === 'errored' ? previous : (summary.latest ?? previous));

  return (
    <Show when={shown()}>
      {(s) => (
        <div class={styles.grid}>
          <A href="/food" class={`${styles.tile} ${styles.food}`} classList={{ [styles.changed]: changed().has('food') }}>
            <span class={styles.label}>Food</span>
            <span class={styles.value}>{leftOrOver(s().food.proteinLeft, 'g protein')}</span>
            <span class={styles.detail}>
              {leftOrOver(s().food.caloriesLeft, ' cal')} · {s().food.carbs}g carbs
            </span>
          </A>
          <A href="/glucose" class={`${styles.tile} ${styles.glucose}`} classList={{ [styles.changed]: changed().has('glucose') }}>
            <span class={styles.label}>Glucose</span>
            <Show when={s().glucose} fallback={<span class={styles.detail}>No readings today</span>}>
              {(g) => (
                <>
                  <span class={styles.value}>
                    {g().latest.mgDl} {trendArrow(g().latest.trend)}
                  </span>
                  <span class={styles.detail}>
                    at {formatTime(new Date(g().latest.ts).toISOString())} · {Math.round(g().inRange * 100)}% in range
                  </span>
                </>
              )}
            </Show>
          </A>
          <A href="/meds" class={`${styles.tile} ${styles.meds}`} classList={{ [styles.changed]: changed().has('meds') }}>
            <span class={styles.label}>Meds</span>
            <span class={styles.value}>
              {s().meds.count} {s().meds.count === 1 ? 'dose' : 'doses'}
            </span>
            <span class={styles.detail}>
              {s().meds.last ? `${s().meds.last!.medicineName} at ${formatTime(s().meds.last!.takenAt)}` : 'None today'}
            </span>
          </A>
        </div>
      )}
    </Show>
  );
}

export default TodaySummary;
