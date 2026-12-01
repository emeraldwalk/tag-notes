import { useSearchParams } from '@solidjs/router';
import { createMemo, createResource, createSignal, For, onCleanup, Show } from 'solid-js';
import EmptyState from '../components/EmptyState';
import GlucoseChart from '../components/GlucoseChart';
import ListRow from '../components/ListRow';
import ListSection from '../components/ListSection';
import MealRow from '../components/MealRow';
import Message from '../components/Message';
import Page from '../components/Page';
import { errorMessage } from '../lib/api';
import { foodStore } from '../lib/foods/store-instance';
import { todayDateKey } from '../lib/foods/targets';
import { getGlucose } from '../lib/glucose/api';
import { fetchWindows, type Period, PERIODS, periodBounds, periodLabel, shiftPeriod } from '../lib/glucose/period';
import { dayStats, groupMeals, mealResponses, type MealResponse, RESPONSE_WINDOW_MS, toSeries } from '../lib/glucose/timeline';
import { trendArrow } from '../lib/glucose/trend';
import { medsStore } from '../lib/meds/store-instance';
import { dayLabel, formatTime } from '../lib/meds/time';
import styles from './Glucose.module.css';

const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

const PERIOD_NAMES: Record<Period, string> = { day: 'Day', week: 'Week', month: 'Month' };

const clock = (ms: number) => formatTime(new Date(ms).toISOString());

/** A week or month: glucose only (meals and doses are for the day view). */
async function loadSpan(period: Period, day: string) {
  const { start, end } = periodBounds(period, day);
  const parts = await Promise.all(
    fetchWindows(start, end).map((w) => getGlucose(new Date(w.start).toISOString(), new Date(w.end).toISOString())),
  );
  const series = toSeries(parts.flat());
  return {
    start,
    end,
    series,
    meals: [],
    responses: [],
    doses: [],
    stats: dayStats(series, start, end),
    latest: series.filter((p) => p.ts < end).at(-1),
  };
}

/** One day's data: glucose to 2 h past midnight (late meals get a full window), the day's timed foods and doses. */
async function loadDay(day: string) {
  const { start, end } = periodBounds('day', day);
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

/**
 * Plan 19: a day of glucose, with what I ate and took on it, and how glucose responded after each meal. The header's
 * label picks a week or month instead (`?view=`), which shows glucose and its numbers only.
 */
function Glucose() {
  const [search, setSearch] = useSearchParams<{ day?: string; view?: string }>();
  const today = todayDateKey();
  const day = () => (search.day && DAY_KEY.test(search.day) && search.day <= today ? search.day : today);
  const period = (): Period => (PERIODS.includes(search.view as Period) ? (search.view as Period) : 'day');
  const [data] = createResource(
    () => ({ period: period(), day: day() }),
    (k) => (k.period === 'day' ? loadDay(k.day) : loadSpan(k.period, k.day)),
  );
  const isDay = () => period() === 'day';
  /** The day view of today: the live number and the now line. */
  const isToday = () => day() === today;
  const holdsToday = () => {
    const { start, end } = periodBounds(period(), day());
    return Date.now() >= start && Date.now() < end;
  };
  const show = (next: { day?: string; view?: Period }) => {
    const d = next.day ?? day();
    const v = next.view ?? period();
    setSearch({ day: d === today ? undefined : d, view: v === 'day' ? undefined : v });
  };
  const go = (by: number) => {
    const next = shiftPeriod(period(), day(), by, today);
    if (next) show({ day: next });
  };
  /**
   * Where today's chart ends: a little after now (the next whole hour at least 30 min on, and at least 6 h into the
   * day), not midnight, so the morning's curve isn't squeezed into the left edge. A week or month ends after today.
   */
  const chartEnd = (start: number, end: number) => {
    if (!holdsToday()) return end;
    const t = now();
    if (period() !== 'day') return Math.min(end, periodBounds('day', today).end);
    const hour = 60 * 60_000;
    return Math.min(end, Math.max(start + 6 * hour, Math.ceil((t + hour / 2) / hour) * hour));
  };
  const label = () => {
    const p = period();
    return p === 'day' ? dayLabel(day()) : periodLabel(p, day());
  };
  const stats = createMemo(() => data()?.stats);
  /** The now line on today's chart, moved every minute. */
  const [now, setNow] = createSignal(Date.now());
  const timer = setInterval(() => setNow(Date.now()), 60_000);
  onCleanup(() => clearInterval(timer));

  return (
    <Page title="Glucose" large>
      <div class={styles.dayPicker}>
        <button type="button" class={styles.dayButton} onClick={() => go(-1)} aria-label={`Previous ${period()}`}>
          ‹
        </button>
        {/* The label is the picker: a native select over it, so iOS shows its own Day / Week / Month wheel. */}
        <label class={styles.periodPicker}>
          <span class={styles.dayLabel} aria-hidden="true">
            {label()} <span class={styles.chevron}>▾</span>
          </span>
          <select
            class={styles.periodSelect}
            aria-label={`Showing ${label()}. Show a day, week or month`}
            value={period()}
            onChange={(e) => show({ view: e.currentTarget.value as Period })}
          >
            <For each={PERIODS}>{(p) => <option value={p}>{PERIOD_NAMES[p]}</option>}</For>
          </select>
        </label>
        <button
          type="button"
          class={styles.dayButton}
          onClick={() => go(1)}
          disabled={shiftPeriod(period(), day(), 1, today) === null}
          aria-label={`Next ${period()}`}
        >
          ›
        </button>
      </div>

      <Message kind="error" text={data.error ? errorMessage(data.error) : undefined} />

      <Show when={data()} fallback={<Show when={data.loading}><EmptyState>Loading…</EmptyState></Show>}>
        {(d) => (
          <>
            <Show when={d().series.length > 0} fallback={<EmptyState>No glucose readings {isDay() ? 'on this day' : `this ${period()}`}.</EmptyState>}>
              <div class={styles.summary}>
                <Show when={isDay() && d().latest}>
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
                <GlucoseChart
                  series={d().series}
                  start={d().start}
                  end={chartEnd(d().start, d().end)}
                  meals={d().meals}
                  doses={d().doses}
                  now={holdsToday() ? now() : undefined}
                  markers={isDay()}
                  resetLabel={`Show all ${period()}`}
                />
              </div>
            </Show>

            <Show when={d().responses.length > 0}>
              <ListSection title="Meals" footer="Glucose when you ate → the peak in the next 2 hours, and the reading at 2 hours. Tap a meal for its foods.">
                <For each={d().responses}>{(r) => <MealRow response={r} summary={responseLine(r)} />}</For>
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
