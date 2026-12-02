import { A } from '@solidjs/router';
import { createMemo, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import EmptyState from '../components/EmptyState';
import FoodEntrySheet from '../components/FoodEntrySheet';
import ListSection from '../components/ListSection';
import Message from '../components/Message';
import NavButton from '../components/NavButton';
import Page from '../components/Page';
import { errorMessage } from '../lib/api';
import { foodStore } from '../lib/foods/store-instance';
import { DEFAULT_FOOD_TARGETS, getFoodTargets, todayDateKey } from '../lib/foods/targets';
import { formatEatenAt } from '../lib/foods/time';
import { formatDay } from '../lib/meds/time';
import type { FoodEntry, FoodInput, MyFood, SavedFoodInput } from '../lib/foods/types';
import styles from './Food.module.css';

/** Quick-add chips: the foods I logged or defined most recently. The rest are a tap on "+" away. */
const QUICK_ADD = 12;

type SheetState = { kind: 'add'; food?: MyFood } | { kind: 'edit'; entry: FoodEntry };

/** The Food tab: today's numbers and entries. Adding and editing happen in a sheet ("+", a chip, or a tap on an entry). */
function Food() {
  const [todayEntries, setTodayEntries] = createSignal<FoodEntry[]>([]);
  /** My Foods, newest first. */
  const [myFoods, setMyFoods] = createSignal<MyFood[]>([]);
  const [loaded, setLoaded] = createSignal(false);
  const [targets, setTargets] = createSignal(DEFAULT_FOOD_TARGETS);
  const [sheet, setSheet] = createSignal<SheetState | undefined>();
  const [error, setError] = createSignal<string | undefined>();
  /** "Added to Tue, Nov 24" after saving to a day other than today (that entry isn't in the Today list). */
  const [savedNote, setSavedNote] = createSignal<string | undefined>();
  const [today, setToday] = createSignal(todayDateKey());

  const refresh = async () => {
    try {
      const [entries, foods] = await Promise.all([foodStore.listByDate(todayDateKey()), foodStore.listMine()]);
      setToday(todayDateKey());
      setTodayEntries(entries);
      setMyFoods(foods.sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0)));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoaded(true);
    }
  };

  onMount(() => {
    getFoodTargets().then(setTargets, (err) => setError(errorMessage(err)));
    void refresh();
    // Past midnight, "Today" is a new day.
    const timer = setInterval(() => {
      if (todayDateKey() !== today()) void refresh();
    }, 60_000);
    onCleanup(() => clearInterval(timer));
  });

  const totals = createMemo(() => {
    return todayEntries().reduce(
      (acc, entry) => ({
        protein: acc.protein + entry.protein * entry.quantity,
        calories: acc.calories + entry.calories * entry.quantity,
        carbs: acc.carbs + entry.carbs * entry.quantity,
      }),
      { protein: 0, calories: 0, carbs: 0 },
    );
  });

  const remainingProtein = createMemo(() => Math.round(targets().protein - totals().protein));
  const remainingCalories = createMemo(() => Math.round(targets().calories - totals().calories));

  const openSheet = (state: SheetState) => {
    setError(undefined);
    setSavedNote(undefined);
    setSheet(state);
  };

  const handleSave = async (input: FoodInput) => {
    const current = sheet();
    try {
      if (current?.kind === 'edit') await foodStore.update(current.entry.id, input);
      else await foodStore.create(input);
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    if (input.date !== todayDateKey()) setSavedNote(`Saved to ${formatDay(input.date)}`);
    await refresh();
  };

  /** "Save to My Foods Only": defines the food without logging it. */
  const handleDefine = async (food: SavedFoodInput) => {
    try {
      await foodStore.define(food);
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    setSavedNote(`Added ${food.name} to My Foods`);
    await refresh();
  };

  const handleDelete = async (entry: FoodEntry) => {
    try {
      await foodStore.remove(entry.id);
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    await refresh();
  };

  /** "42g" left, or "12g over" once past the target. */
  const remaining = (value: number, unit: string) => ({
    value: `${Math.abs(value)}${unit}`,
    label: value < 0 ? 'over' : 'left',
    over: value < 0,
  });

  const macros = (entry: FoodEntry) =>
    `${Math.round(entry.protein * entry.quantity)}g protein · ${Math.round(entry.calories * entry.quantity)} cal · ${Math.round(entry.carbs * entry.quantity)}g carbs`;

  return (
    <Page
      title="Food"
      large
      leading={<NavButton href="/food/history">History</NavButton>}
      trailing={
        <NavButton label="Add food" onClick={() => openSheet({ kind: 'add' })}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </NavButton>
      }
    >
      <div class={styles.stats}>
        <div class={styles.remainingRow}>
          <For
            each={[
              { ...remaining(remainingProtein(), 'g'), what: 'protein' },
              { ...remaining(remainingCalories(), ''), what: 'calories' },
            ]}
          >
            {(stat) => (
              <div class={styles.remainingCard} classList={{ [styles.over]: stat.over }}>
                <div class={styles.remainingValue}>{stat.value}</div>
                <div class={styles.remainingLabel}>
                  {stat.what} {stat.label}
                </div>
              </div>
            )}
          </For>
        </div>
        <div class={styles.detailRow}>
          <span>
            {Math.round(totals().protein)} / {targets().protein}g protein
          </span>
          <span>
            {Math.round(totals().calories)} / {targets().calories} cal
          </span>
          <span classList={{ [styles.overText]: targets().carbsMax !== undefined && totals().carbs > targets().carbsMax! }}>
            {Math.round(totals().carbs)}
            {targets().carbsMax !== undefined ? ` / ${targets().carbsMax}g max carbs` : 'g carbs'}
          </span>
        </div>
      </div>

      <Message kind="error" text={error()} />
      <Message kind="success" text={savedNote()} />

      <section class={styles.quickSection}>
        <div class={styles.sectionHeader}>
          <h2 class={styles.sectionTitle}>My Foods</h2>
          <A class={styles.sectionAction} href="/food/foods">
            Edit
          </A>
        </div>
        <Show when={myFoods().length > 0} fallback={<Show when={loaded()}><p class={styles.hint}>Foods you log or add in My Foods show here, to log again with a tap.</p></Show>}>
          <div class={styles.chips}>
            <For each={myFoods().slice(0, QUICK_ADD)}>
              {(food) => (
                <button type="button" class={styles.chip} onClick={() => openSheet({ kind: 'add', food })}>
                  {food.name}
                </button>
              )}
            </For>
          </div>
        </Show>
      </section>

      <Show when={todayEntries().length > 0} fallback={<Show when={loaded()}><EmptyState>No food logged today. Tap + to add some.</EmptyState></Show>}>
        <ListSection title="Today">
          <For each={todayEntries()}>
            {(entry) => (
              <button type="button" class={styles.row} onClick={() => openSheet({ kind: 'edit', entry })}>
                <span class={styles.rowName}>
                  <Show when={entry.eatenAt}>
                    <span class={styles.rowTime}>{formatEatenAt(entry.eatenAt)} </span>
                  </Show>
                  {entry.name}
                  <Show when={entry.servingSize}>
                    <span class={styles.rowQuantity}> ({entry.servingSize})</span>
                  </Show>
                  <Show when={entry.quantity !== 1}>
                    <span class={styles.rowQuantity}> ×{entry.quantity}</span>
                  </Show>
                </span>
                <span class={styles.rowMacros}>{macros(entry)}</span>
              </button>
            )}
          </For>
        </ListSection>
      </Show>

      <Show when={sheet()}>
        {(state) => {
          const s = state();
          return (
            <FoodEntrySheet
              entry={s.kind === 'edit' ? s.entry : undefined}
              food={s.kind === 'add' ? s.food : undefined}
              foods={myFoods()}
              onSave={handleSave}
              onDefine={handleDefine}
              onDelete={s.kind === 'edit' ? () => handleDelete(s.entry) : undefined}
              onClose={() => setSheet(undefined)}
            />
          );
        }}
      </Show>
    </Page>
  );
}

export default Food;
