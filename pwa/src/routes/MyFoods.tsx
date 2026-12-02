import { createMemo, createResource, createSignal, For, Show } from 'solid-js';
import EmptyState from '../components/EmptyState';
import FoodSheet from '../components/FoodSheet';
import ListRow from '../components/ListRow';
import ListSection from '../components/ListSection';
import Message from '../components/Message';
import NavButton from '../components/NavButton';
import Page from '../components/Page';
import SearchField from '../components/SearchField';
import { errorMessage } from '../lib/api';
import { describeFood, planFoodSave } from '../lib/foods/names';
import { filterFoodsByName } from '../lib/foods/search';
import { foodStore } from '../lib/foods/store-instance';
import type { MyFood, SavedFoodInput } from '../lib/foods/types';
import styles from './MyFoods.module.css';

type SheetState = { kind: 'new' } | { kind: 'edit'; food: MyFood };

/**
 * Every food I've logged or defined, once (Food → My Foods). "+" defines one without logging it; tapping one changes
 * its name, serving size (on every entry) or numbers (from now on). What the Food tab's chips and the Inbox parser use.
 */
function MyFoods() {
  const [foods, { refetch }] = createResource(() => foodStore.listMine());
  const [query, setQuery] = createSignal('');
  const [sheet, setSheet] = createSignal<SheetState | undefined>();
  const [saved, setSaved] = createSignal<string | undefined>();
  const shown = createMemo(() => filterFoodsByName(foods() ?? [], query()));

  const open = (state: SheetState) => {
    setSaved(undefined);
    setSheet(state);
  };

  const handleSave = async (original: MyFood | undefined, values: SavedFoodInput) => {
    const plan = planFoodSave(original, values);
    try {
      let updated = 0;
      if (plan.rename) updated = await foodStore.rename(plan.rename.from, plan.rename.name, plan.rename.servingSize);
      if (plan.define) await foodStore.define(plan.define);
      setSaved(updated > 0 ? `Renamed on ${updated} ${updated === 1 ? 'entry' : 'entries'}.` : undefined);
    } catch (err) {
      throw new Error(errorMessage(err));
    } finally {
      await refetch();
    }
  };

  const handleDelete = async (food: MyFood) => {
    try {
      await foodStore.forget(food.name);
    } catch (err) {
      throw new Error(errorMessage(err));
    }
    await refetch();
  };

  return (
    <Page
      title="My Foods"
      back={{ href: '/food', label: 'Food' }}
      trailing={
        <NavButton label="New food" onClick={() => open({ kind: 'new' })}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </NavButton>
      }
    >
      <div class={styles.top}>
        <SearchField label="Search my foods" placeholder="Search" value={query()} onInput={setQuery} />
      </div>
      <Message kind="error" text={foods.error ? errorMessage(foods.error) : undefined} />
      <Message kind="success" text={saved()} />
      <Show when={foods()} fallback={<Show when={foods.loading}><EmptyState>Loading…</EmptyState></Show>}>
        <Show
          when={shown().length > 0}
          fallback={
            <EmptyState>{query().trim() ? `No foods match “${query().trim()}”.` : 'No foods yet. Tap + to add one, or log some food.'}</EmptyState>
          }
        >
          <ListSection footer="Tap a food to change it. Foods here are the Food tab's quick adds and what the Inbox recognizes.">
            <For each={shown()}>
              {(food) => (
                <ListRow
                  title={food.name}
                  subtitle={describeFood(food)}
                  detail={food.entries > 0 ? `${food.entries} logged` : undefined}
                  onClick={() => open({ kind: 'edit', food })}
                />
              )}
            </For>
          </ListSection>
        </Show>
      </Show>
      <Show when={sheet()}>
        {(state) => {
          const s = state();
          const food = s.kind === 'edit' ? s.food : undefined;
          return (
            <FoodSheet
              food={food}
              foods={foods() ?? []}
              onSave={(values) => handleSave(food, values)}
              onDelete={food && food.saved && food.entries === 0 ? () => handleDelete(food) : undefined}
              onClose={() => setSheet(undefined)}
            />
          );
        }}
      </Show>
    </Page>
  );
}

export default MyFoods;
