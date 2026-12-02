import { A } from '@solidjs/router';
import { createEffect, createResource, createSignal, on, onCleanup, Show } from 'solid-js';
import { foodStore } from '../lib/foods/store-instance';
import { getFoodTargets, todayDateKey } from '../lib/foods/targets';
import { getGlucose } from '../lib/glucose/api';
import { periodBounds } from '../lib/glucose/period';
import { toSeries } from '../lib/glucose/timeline';
import { trendArrow } from '../lib/glucose/trend';
import { formatTime } from '../lib/meds/time';
import { RANGE_HIGH, RANGE_LOW } from '../lib/glucose/timeline';
import {
  carbLevel,
  fill,
  GLUCOSE_TRACK,
  glucoseLevel,
  NEAR_CARB_MAX,
  type TodaySummary as Summary,
  summarize,
  trackAt,
} from '../lib/today';
import styles from './TodaySummary.module.css';

export interface TodaySummaryProps {
  /** Bumped after anything that may have logged something (accepting a proposal): the cards load again. */
  version: number;
}

/** Glucose arrives every few minutes; the cards reload this often while shown, and when the app comes back. */
const REFRESH_MS = 5 * 60_000;
/** How long a card that just changed stays highlighted. */
const CHANGED_MS = 2_500;

async function loadToday(): Promise<Summary> {
  const day = todayDateKey();
  const { start } = periodBounds('day', day);
  const now = Date.now();
  const [foods, targets, readings] = await Promise.all([
    foodStore.listByDate(day),
    getFoodTargets(),
    getGlucose(new Date(start).toISOString(), new Date(now + 60_000).toISOString()),
  ]);
  return summarize({ foods, targets, series: toSeries(readings), start, now });
}

type Card = 'protein' | 'calories' | 'glucose' | 'carbs';
const CARDS: readonly Card[] = ['protein', 'calories', 'glucose', 'carbs'];

/** What each card shows, to tell which changed since the last load. */
function fingerprint(s: Summary, card: Card): string {
  switch (card) {
    case 'protein':
    case 'calories':
    case 'carbs':
      return JSON.stringify([s.food[card], s.food.targets]);
    default:
      return JSON.stringify(s[card]);
  }
}

/** A goal's bar: how far toward the target. */
function Bar(props: { fill: number }) {
  return (
    <span class={styles.bar}>
      <i style={{ width: `${props.fill * 100}%` }} />
    </span>
  );
}

/**
 * A range's track: the range shaded green (and, for a ceiling, its last stretch yellow), with a dot at the value. All
 * positions are 0–1 along the track.
 */
function Track(props: { from: number; to: number; nearFrom?: number; at: number; tone: 'ok' | 'near' | 'bad'; ticks: { label: string; at: number }[] }) {
  return (
    <>
      <span class={styles.track}>
        <span class={styles.band} style={{ left: `${props.from * 100}%`, width: `${(props.to - props.from) * 100}%` }} />
        <Show when={props.nearFrom !== undefined}>
          <span class={styles.nearBand} style={{ left: `${props.nearFrom! * 100}%`, width: `${(props.to - props.nearFrom!) * 100}%` }} />
        </Show>
        <span class={styles.dot} classList={{ [styles[props.tone]!]: true }} style={{ left: `${props.at * 100}%` }} />
      </span>
      <span class={styles.ticks}>
        {props.ticks.map((t) => (
          // At either end a label lines up with that end; between, it centers on its spot.
          <span style={{ left: `${t.at * 100}%`, transform: `translateX(-${t.at * 100}%)` }}>{t.label}</span>
        ))}
      </span>
    </>
  );
}

/**
 * The Today tab's cards, one per metric, under the capture box: protein and calories against their targets (goals),
 * glucose and carbs against their ranges.
 * Each opens its tab. A card that changed since the last load (a proposal just accepted) is highlighted briefly, so a
 * dictated entry shows what it updated without switching tabs.
 */
function TodaySummary(props: TodaySummaryProps) {
  const [tick, setTick] = createSignal(0);
  const [summary] = createResource(() => [props.version, tick()] as const, loadToday);
  const [changed, setChanged] = createSignal<Set<Card>>(new Set());

  let previous: Summary | undefined;
  let clearTimer: ReturnType<typeof setTimeout> | undefined;
  createEffect(
    on(summary, (s) => {
      if (!s) return;
      if (previous) {
        const cards = CARDS.filter((c) => fingerprint(s, c) !== fingerprint(previous!, c));
        if (cards.length) {
          setChanged(new Set(cards));
          clearTimeout(clearTimer);
          clearTimer = setTimeout(() => setChanged(new Set<Card>()), CHANGED_MS);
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
          <A href="/food" class={`${styles.card} ${styles.protein}`} classList={{ [styles.changed]: changed().has('protein') }}>
            <span class={styles.label}>Protein</span>
            <span class={styles.value}>
              {s().food.protein}g <small>/ {s().food.targets.protein}g</small>
            </span>
            <Bar fill={fill(s().food.protein, s().food.targets.protein)} />
            <span class={styles.detail}>
              {s().food.protein >= s().food.targets.protein ? 'Target met ✓' : `${s().food.targets.protein - s().food.protein}g to go`}
            </span>
          </A>
          <A
            href="/food"
            class={`${styles.card} ${styles.calories}`}
            classList={{ [styles.changed]: changed().has('calories'), [styles.out]: s().food.calories > s().food.targets.calories }}
          >
            <span class={styles.label}>Calories</span>
            <span class={styles.value}>
              {s().food.calories} <small>/ {s().food.targets.calories}</small>
            </span>
            <Bar fill={fill(s().food.calories, s().food.targets.calories)} />
            <span class={styles.detail}>
              {s().food.calories > s().food.targets.calories
                ? `${s().food.calories - s().food.targets.calories} over`
                : `${s().food.targets.calories - s().food.calories} left`}
            </span>
          </A>
          <A href="/glucose" class={`${styles.card} ${styles.glucose}`} classList={{ [styles.changed]: changed().has('glucose') }}>
            <span class={styles.label}>Glucose</span>
            <Show when={s().glucose} fallback={<span class={styles.detail}>No readings today</span>}>
              {(g) => {
                const level = () => glucoseLevel(g().latest.mgDl);
                return (
                  <>
                    <span class={styles.value} classList={{ [styles.outValue]: level() !== 'in' }}>
                      {g().latest.mgDl} <small>{trendArrow(g().latest.trend)} mg/dL</small>
                    </span>
                    <Track
                      from={trackAt(RANGE_LOW, GLUCOSE_TRACK.lo, GLUCOSE_TRACK.hi)}
                      to={trackAt(RANGE_HIGH, GLUCOSE_TRACK.lo, GLUCOSE_TRACK.hi)}
                      at={trackAt(g().latest.mgDl, GLUCOSE_TRACK.lo, GLUCOSE_TRACK.hi)}
                      tone={level() === 'in' ? 'ok' : 'bad'}
                      ticks={[
                        { label: String(GLUCOSE_TRACK.lo), at: 0 },
                        { label: `${RANGE_LOW}–${RANGE_HIGH}`, at: (trackAt(RANGE_LOW, GLUCOSE_TRACK.lo, GLUCOSE_TRACK.hi) + trackAt(RANGE_HIGH, GLUCOSE_TRACK.lo, GLUCOSE_TRACK.hi)) / 2 },
                        { label: String(GLUCOSE_TRACK.hi), at: 1 },
                      ]}
                    />
                    <span class={styles.detail}>
                      {Math.round(g().inRange * 100)}% in range · {formatTime(new Date(g().latest.ts).toISOString())}
                    </span>
                  </>
                );
              }}
            </Show>
          </A>
          <A href="/food" class={`${styles.card} ${styles.carbs}`} classList={{ [styles.changed]: changed().has('carbs') }}>
            <span class={styles.label}>Carbs</span>
            <Show
              when={s().food.targets.carbsMax}
              fallback={
                <>
                  <span class={styles.value}>{s().food.carbs}g</span>
                  <span class={styles.detail}>Set a max in Settings</span>
                </>
              }
            >
              {(max) => {
                const level = () => carbLevel(s().food.carbs, max());
                // Over the max, the track stretches to the total so the max sits inside it.
                const end = () => Math.max(max(), s().food.carbs);
                return (
                  <>
                    <span class={styles.value} classList={{ [styles.outValue]: level() === 'over' }}>
                      {s().food.carbs}g
                    </span>
                    <Track
                      from={0}
                      to={max() / end()}
                      nearFrom={(max() * NEAR_CARB_MAX) / end()}
                      at={s().food.carbs / end()}
                      tone={level() === 'low' ? 'ok' : level() === 'near' ? 'near' : 'bad'}
                      ticks={[{ label: '0', at: 0 }, { label: `max ${max()}g`, at: max() / end() }]}
                    />
                    <span class={styles.detail} classList={{ [styles.outText]: level() === 'over' }}>
                      {level() === 'over' ? `${s().food.carbs - max()}g over max` : `${max() - s().food.carbs}g below max`}
                    </span>
                  </>
                );
              }}
            </Show>
          </A>
        </div>
      )}
    </Show>
  );
}

export default TodaySummary;
