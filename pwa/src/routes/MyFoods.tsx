import { createMemo, createResource, createSignal, For, Show } from 'solid-js';
import EmptyState from '../components/EmptyState';
import FoodNameSheet from '../components/FoodNameSheet';
import ListRow from '../components/ListRow';
import ListSection from '../components/ListSection';
import Message from '../components/Message';
import Page from '../components/Page';
import SearchField from '../components/SearchField';
import { errorMessage } from '../lib/api';
import { filterFoodsByName } from '../lib/foods/search';
import { foodStore } from '../lib/foods/store-instance';
import type { FoodName } from '../lib/foods/types';
import styles from './MyFoods.module.css';

/**
 * Every food I've logged, once (Food → Recent foods → Edit). Tapping one renames it, or sets its serving size, on every
 * entry with that name: what the Recent foods chips and the Inbox parser match against.
 */
function MyFoods() {
  const [foods, { refetch }] = createResource(() => foodStore.listNames());
  const [query, setQuery] = createSignal('');
  const [editing, setEditing] = createSignal<FoodName | undefined>();
  const [saved, setSaved] = createSignal<string | undefined>();
  const shown = createMemo(() => filterFoodsByName(foods() ?? [], query()));

  const handleSave = async (food: FoodName, name: string, servingSize: string) => {
    try {
      const updated = await foodStore.rename(food.name, name, servingSize);
      setSaved(`Updated ${updated} ${updated === 1 ? 'entry' : 'entries'}.`);
      await refetch();
    } catch (err) {
      throw new Error(errorMessage(err));
    }
  };

  return (
    <Page title="My Foods" back={{ href: '/food', label: 'Food' }}>
      <div class={styles.top}>
        <SearchField label="Search my foods" placeholder="Search" value={query()} onInput={setQuery} />
      </div>
      <Message kind="error" text={foods.error ? errorMessage(foods.error) : undefined} />
      <Message kind="success" text={saved()} />
      <Show when={foods()} fallback={<Show when={foods.loading}><EmptyState>Loading…</EmptyState></Show>}>
        <Show when={shown().length > 0} fallback={<EmptyState>{query().trim() ? `No foods match “${query().trim()}”.` : 'No foods logged yet.'}</EmptyState>}>
          <ListSection footer="Tap a food to rename it or set its serving size on every entry. Numbers don't change.">
            <For each={shown()}>
              {(food) => (
                <ListRow
                  title={food.name}
                  subtitle={food.servingSize}
                  detail={String(food.entries)}
                  onClick={() => {
                    setSaved(undefined);
                    setEditing(food);
                  }}
                />
              )}
            </For>
          </ListSection>
        </Show>
      </Show>
      <Show when={editing()}>
        {(food) => (
          <FoodNameSheet
            food={food()}
            foods={foods() ?? []}
            onSave={(name, servingSize) => handleSave(food(), name, servingSize)}
            onClose={() => setEditing(undefined)}
          />
        )}
      </Show>
    </Page>
  );
}

export default MyFoods;
