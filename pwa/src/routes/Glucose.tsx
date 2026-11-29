import { useSearchParams } from '@solidjs/router';
import { createMemo, createResource, createSignal, For, onCleanup, Show } from 'solid-js';
import EmptyState from '../components/EmptyState';
import GlucoseChart from '../components/GlucoseChart';
import ListRow from '../components/ListRow';
import ListSection from '../components/ListSection';
import Message from '../components/Message';
import Page from '../components/Page';
import { errorMessage } from '../lib/api';
import { foodStore } from '../lib/foods/store-instance';
import { dateKey, todayDateKey } from '../lib/foods/targets';
import { getGlucose } from '../lib/glucose/api';
import { dayBounds, dayStats, groupMeals, mealResponses, type MealResponse, RESPONSE_WINDOW_MS, toSeries } from '../lib/glucose/timeline';
import { trendArrow } from '../lib/glucose/trend';
import { medsStore } from '../lib/meds/store-instance';
import { dayLabel, formatTime } from '../lib/meds/time';
import styles from './Glucose.module.css';

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

const shiftDay = (day: string, by: number) => {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return dateKey(new Date(y, m - 1, d + by));
};

const clock = (ms: number) => formatTime(new Date(ms).toISOString());

/** One day's data: glucose to 2 h past midnight (late meals get a full window), the day's timed foods and doses. */
async function loadDay(day: string) {
  const { start, end } = dayBounds(day);
  const [readings, foods, doses] = await Promise.all([
    getGlucose(new Date(start).toISOString(), new Date(end + RESPONSE_WINDOW_MS).toISOString()),
    foodStore.listByDate(day),
    medsStore.listDoses({ from: new Date(start).toISOString(), to: new Date(end).toISOString() }),
  ]);
  const series = toSeries(readings);
  const meals = groupMeals(foods.filter((f) => f.eatenAt && Date.parse(f.eatenAt) >= start && Date.parse(f.eatenAt) < end));
  return {
    start,
    end,
    series,
    meals,
    responses: mealResponses(series, meals),
    doses: [...doses].sort((a, b) => a.takenAt.localeCompare(b.takenAt)),
    stats: dayStats(series, start, end),
    latest: series.filter((p) => p.ts < end).at(-1),
  };
}

function responseLine(r: MealResponse): string {
  if (r.sparse || r.baseline === null || !r.peak) return 'Not enough readings';
  const rise = r.rise === null ? '' : ` (${r.rise >= 0 ? '+' : ''}${r.rise})`;
  const at2h = r.at2h === null ? '' : ` · 2 h: ${r.at2h}`;
  const overlap = r.overlapsNext ? ' · includes next meal' : '';
  return `${r.baseline} → ${r.peak.mgDl}${rise} at ${clock(r.peak.ts)}${at2h}${overlap}`;
}

/** Plan 19: a day of glucose, with what I ate and took on it, and how glucose responded after each meal. */
function Glucose() {
  const [search, setSearch] = useSearchParams<{ day?: string }>();
  const today = todayDateKey();
  const day = () => (search.day && DAY_KEY.test(search.day) && search.day <= today ? search.day : today);
  const [data] = createResource(day, loadDay);
  const isToday = () => day() === today;
  const go = (by: number) => {
    const next = shiftDay(day(), by);
    setSearch({ day: next === today ? undefined : next });
  };
  const stats = createMemo(() => data()?.stats);
  /** The now line on today's chart, moved every minute. */
  const [now, setNow] = createSignal(Date.now());
  const timer = setInterval(() => setNow(Date.now()), 60_000);
  onCleanup(() => clearInterval(timer));

  return (
    <Page title="Glucose" large>
      <div class={styles.dayPicker}>
        <button type="button" class={styles.dayButton} onClick={() => go(-1)} aria-label="Previous day">
          ‹
        </button>
        <span class={styles.dayLabel}>{dayLabel(day())}</span>
        <button type="button" class={styles.dayButton} onClick={() => go(1)} disabled={isToday()} aria-label="Next day">
          ›
        </button>
      </div>

      <Message kind="error" text={data.error ? errorMessage(data.error) : undefined} />

      <Show when={data()} fallback={<Show when={data.loading}><EmptyState>Loading…</EmptyState></Show>}>
        {(d) => (
          <>
            <Show when={d().series.length > 0} fallback={<EmptyState>No glucose readings on this day.</EmptyState>}>
              <div class={styles.summary}>
                <Show when={d().latest}>
                  {(p) => (
                    <div class={styles.latest}>
                      <span class={styles.latestValue}>
                        {p().mgDl} {trendArrow(p().trend)}
                      </span>
                      <span class={styles.latestUnit}>mg/dL {isToday() ? 'at' : 'last at'} {clock(p().ts)}</span>
                    </div>
                  )}
                </Show>
                <Show when={stats()}>
                  {(s) => (
                    <div class={styles.stats}>
                      <span>
                        {s().min}–{s().max}
                      </span>
                      <span>avg {s().mean}</span>
                      <span>{Math.round(s().inRange * 100)}% in range</span>
                    </div>
                  )}
                </Show>
              </div>
              <div class={styles.chartCard}>
                <GlucoseChart series={d().series} start={d().start} end={d().end} meals={d().meals} doses={d().doses} now={isToday() ? now() : undefined} />
              </div>
            </Show>

            <Show when={d().responses.length > 0}>
              <ListSection title="Meals" footer="Glucose when you ate → the peak in the next 2 hours, and the reading at 2 hours.">
                <For each={d().responses}>
                  {(r) => (
                    <ListRow
                      title={r.meal.foods.map((f) => f.name).join(', ')}
                      detail={`${clock(r.meal.start)} · ${Math.round(r.meal.carbs)} g carbs`}
                      subtitle={responseLine(r)}
                    />
                  )}
                </For>
              </ListSection>
            </Show>

            <Show when={d().doses.length > 0}>
              <ListSection title="Medicine">
                <For each={d().doses}>
                  {(dose) => <ListRow title={dose.medicineName} detail={formatTime(dose.takenAt)} subtitle={dose.dose} href="/meds" />}
                </For>
              </ListSection>
            </Show>
          </>
        )}
      </Show>
    </Page>
  );
}

export default Glucose;
