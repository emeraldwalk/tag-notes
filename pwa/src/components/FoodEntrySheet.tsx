import { createMemo, createSignal, For, Show } from 'solid-js';
import { entryForm, type FoodForm, foodFromForm, formTotals, inputFromForm, newEntryForm } from '../lib/foods/form';
import { describeFood } from '../lib/foods/names';
import { filterFoodsByName } from '../lib/foods/search';
import { todayDateKey } from '../lib/foods/targets';
import type { FoodEntry, FoodInput, MyFood, SavedFoodInput } from '../lib/foods/types';
import Field from './Field';
import FoodFields from './FoodFields';
import ListRow from './ListRow';
import ListSection from './ListSection';
import SearchField from './SearchField';
import Sheet from './Sheet';
import styles from './FoodEntrySheet.module.css';

export interface FoodEntrySheetProps {
  /** A logged entry to edit; otherwise this adds one. */
  entry?: FoodEntry;
  /** Adding: start from this food (a quick-add chip) instead of the picker. */
  food?: MyFood;
  /** My Foods, newest first, for the picker. */
  foods: MyFood[];
  /** Resolves when saved (the sheet closes); throws an Error to show. */
  onSave: (input: FoodInput) => Promise<void>;
  /** Adding a new food: saves it to My Foods without logging it. */
  onDefine?: (food: SavedFoodInput) => Promise<void>;
  /** Editing: deletes the entry. */
  onDelete?: () => Promise<void>;
  onClose: () => void;
}

/**
 * Logging food, as a sheet (Food tab "+", a quick-add chip, or a tap on a logged entry). Adding starts with a picker of
 * My Foods (or a new one); picking one fills in its numbers.
 */
function FoodEntrySheet(props: FoodEntrySheetProps) {
  const start = props.entry ? entryForm(props.entry) : props.food ? newEntryForm(props.food) : undefined;
  const [form, setForm] = createSignal<FoodForm | undefined>(start);
  /** Whether the Date or Time field was changed by hand; untouched, a new entry is eaten when it's saved. */
  const [whenTouched, setWhenTouched] = createSignal(false);
  const [query, setQuery] = createSignal('');
  const shown = createMemo(() => filterFoodsByName(props.foods, query()));
  /** Typed a name that isn't one of mine: offer it as a new food. */
  const newName = createMemo(() => {
    const q = query().trim();
    return q && !props.foods.some((f) => f.name.trim().toLowerCase() === q.toLowerCase()) ? q : undefined;
  });
  const cameFromPicker = !start;
  /** The form is for a food that isn't one of mine yet ("New Food" in the picker). */
  const [isNew, setIsNew] = createSignal(false);

  const update = (field: keyof FoodForm, value: string) => {
    if (field === 'day' || field === 'time') setWhenTouched(true);
    setForm((f) => (f ? { ...f, [field]: value } : f));
  };

  const pick = (food?: MyFood, name?: string) => {
    setWhenTouched(false);
    setIsNew(!food);
    setForm({ ...newEntryForm(food), ...(name ? { name } : {}) });
  };

  const title = () => (props.entry ? 'Edit Entry' : form() ? (form()!.name.trim() || 'New Food') : 'Add Food');

  return (
    <Sheet
      title={title()}
      tall={!form()}
      saveLabel={form() ? (props.entry ? 'Save' : 'Add') : undefined}
      canSave={Boolean(form()?.name.trim())}
      onSave={() => props.onSave(inputFromForm(form()!, { whenTouched: whenTouched(), editing: props.entry }))}
      back={form() && cameFromPicker ? { label: 'Foods', onClick: () => setForm(undefined) } : undefined}
      secondary={
        form() && isNew() && props.onDefine
          ? { label: 'Save to My Foods Only', run: () => props.onDefine!(foodFromForm(form()!)) }
          : undefined
      }
      remove={props.entry && props.onDelete ? { label: 'Delete Entry', confirm: `Delete ${props.entry.name}?`, run: props.onDelete } : undefined}
      onClose={props.onClose}
    >
      <Show
        when={form()}
        fallback={
          <>
            <SearchField label="Search my foods" placeholder="Search my foods" value={query()} onInput={setQuery} />
            <ListSection>
              <ListRow title={newName() ? `New food “${newName()}”` : 'New Food'} onClick={() => pick(undefined, newName())} />
            </ListSection>
            <Show when={shown().length > 0}>
              <ListSection title="My Foods">
                <For each={shown()}>{(food) => <ListRow title={food.name} subtitle={describeFood(food)} onClick={() => pick(food)} />}</For>
              </ListSection>
            </Show>
          </>
        }
      >
        {(f) => (
          <>
            <FoodFields form={f()} onInput={update} />
            <Field label="Servings">
              <input
                type="text"
                inputmode="decimal"
                placeholder="1"
                value={f().quantity}
                onInput={(e) => update('quantity', e.currentTarget.value)}
              />
            </Field>
            <div class={styles.grid2}>
              <Field label="Date">
                <input type="date" max={todayDateKey()} value={f().day} onInput={(e) => update('day', e.currentTarget.value)} />
              </Field>
              <Field label="Time eaten">
                <input type="time" value={f().time} onInput={(e) => update('time', e.currentTarget.value)} />
              </Field>
            </div>
            <Show when={formTotals(f())}>{(t) => <p class={styles.totals}>{t()}</p>}</Show>
          </>
        )}
      </Show>
    </Sheet>
  );
}

export default FoodEntrySheet;
