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
import { carbLevel, fill, leftOrOver, summarize, type TodaySummary as Summary } from '../lib/today';
import { formatEatenAt } from '../lib/foods/time';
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

/** Protein is a goal: what's left, then "Target met". */
const protein = (eaten: number, target: number) => (eaten >= target ? 'Target met' : `${target - eaten}g left`);
/** Carbs is a ceiling: how close, never what's "left" to eat. */
const carbSide = (eaten: number, max: number) => (eaten > max ? `${eaten - max}g over max` : `max ${max}g`);

type Tone = 'protein' | 'calories' | 'carbs' | 'near' | 'over';
const CARB_TONE = { low: 'carbs', near: 'near', over: 'over' } as const satisfies Record<string, Tone>;

/** One line of the food tile: the amount eaten, large; its target; a note at the right; and a bar when it has a target. */
function FoodRow(props: { eaten: string; of: string; side?: string; fill?: number; tone?: Tone }) {
  return (
    <div class={styles.foodRow} classList={{ [styles[props.tone ?? 'protein']!]: true }}>
      <span class={styles.eaten}>
        <b>{props.eaten}</b> {props.of}
      </span>
      <Show when={props.side}>
        <span class={styles.side}>{props.side}</span>
      </Show>
      <Show when={props.fill !== undefined}>
        <span class={styles.bar}>
          <i style={{ width: `${(props.fill ?? 0) * 100}%` }} />
        </span>
      </Show>
    </div>
  );
}
const fingerprint = (s: Summary, tile: Tile) => JSON.stringify(s[tile]);

/**
 * The Today tab's tiles, under the capture box: what I've eaten against my targets (and the last entry), the latest glucose, today's doses.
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
            <span class={styles.label}>Food today</span>
            <FoodRow
              eaten={`${s().food.protein}g`}
              of={`of ${s().food.targets.protein}g protein`}
              side={protein(s().food.protein, s().food.targets.protein)}
              fill={fill(s().food.protein, s().food.targets.protein)}
              tone="protein"
            />
            <FoodRow
              eaten={String(s().food.calories)}
              of={`of ${s().food.targets.calories} cal`}
              side={leftOrOver(s().food.targets.calories - s().food.calories)}
              fill={fill(s().food.calories, s().food.targets.calories)}
              tone={s().food.calories > s().food.targets.calories ? 'over' : 'calories'}
            />
            <Show
              when={s().food.targets.carbsMax !== undefined}
              fallback={<FoodRow eaten={`${s().food.carbs}g`} of="carbs" />}
            >
              <FoodRow
                eaten={`${s().food.carbs}g`}
                of="carbs"
                side={carbSide(s().food.carbs, s().food.targets.carbsMax!)}
                fill={fill(s().food.carbs, s().food.targets.carbsMax!)}
                tone={CARB_TONE[carbLevel(s().food.carbs, s().food.targets.carbsMax!)]}
              />
            </Show>
            <Show when={s().food.last}>
              {(last) => (
                <span class={styles.last}>
                  Last: <b>{last().name}{last().quantity !== 1 ? ` ×${last().quantity}` : ''}</b>
                  {last().eatenAt ? ` at ${formatEatenAt(last().eatenAt)}` : ''} · +{last().protein}g protein, +{last().calories} cal, +{last().carbs}g carbs
                </span>
              )}
            </Show>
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
