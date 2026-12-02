import { createSignal, Show } from 'solid-js';
import { foodFromForm } from '../lib/foods/form';
import { mergesWith, splitServing } from '../lib/foods/names';
import type { MyFood, SavedFoodInput } from '../lib/foods/types';
import FoodFields from './FoodFields';
import Sheet from './Sheet';
import styles from './FoodSheet.module.css';

export interface FoodSheetProps {
  /** The food to edit; otherwise this defines a new one. */
  food?: MyFood;
  /** All my foods, to warn when the name is one I already have. */
  foods: MyFood[];
  /** Resolves when saved (the sheet closes); throws an Error to show. */
  onSave: (values: SavedFoodInput) => Promise<void>;
  /** Deletes the food (only one that's defined and never logged). */
  onDelete?: () => Promise<void>;
  onClose: () => void;
}

const plural = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`;
const text = (n: number | undefined) => (n === undefined ? '' : String(n));

/** My Foods: define a food with its numbers per serving, or change one (renaming it on every entry). */
function FoodSheet(props: FoodSheetProps) {
  const [form, setForm] = createSignal({
    name: props.food?.name.trim() ?? '',
    servingSize: props.food?.servingSize ?? '',
    protein: text(props.food?.protein),
    calories: text(props.food?.calories),
    carbs: text(props.food?.carbs),
  });
  const update = (field: keyof ReturnType<typeof form>, value: string) => setForm((f) => ({ ...f, [field]: value }));

  /** "Heavy cream (1 tbsp)" with no serving size yet: offer to move the bracket into it. */
  const split = () => (form().servingSize.trim() === '' ? splitServing(form().name) : undefined);
  const merge = () => mergesWith(props.foods, props.food?.name ?? '', form().name);
  const renamed = () =>
    props.food !== undefined &&
    (form().name.trim() !== props.food.name.trim() || form().servingSize.trim() !== (props.food.servingSize ?? ''));

  /** Numbers are per serving; past entries keep theirs, and take a new name. */
  const note = () => {
    const n = props.food?.entries ?? 0;
    if (n === 0) return 'Numbers are per serving.';
    const name = renamed() ? ' The new name and serving size go on all of them.' : '';
    return `Numbers are per serving. Your ${plural(n)} keep the numbers they were logged with.${name}`;
  };

  return (
    <Sheet
      title={props.food ? 'Edit Food' : 'New Food'}
      saveLabel={props.food ? 'Save' : 'Add'}
      canSave={form().name.trim() !== ''}
      onSave={() => props.onSave(foodFromForm(form()))}
      remove={props.onDelete ? { label: 'Delete Food', confirm: `Delete ${props.food?.name.trim() ?? 'this food'}?`, run: props.onDelete } : undefined}
      onClose={props.onClose}
    >
      <FoodFields form={form()} onInput={update} />
      <Show when={split()}>
        {(s) => (
          <button
            type="button"
            class={styles.suggest}
            onClick={() => {
              // Read both first: setting the name hides this button and ends `s`.
              const { name, servingSize } = s();
              setForm((f) => ({ ...f, name, servingSize }));
            }}
          >
            Move “{s().servingSize}” to Serving size
          </button>
        )}
      </Show>
      <Show
        when={merge()}
        fallback={<p class={styles.note}>{note()}</p>}
      >
        {(other) => (
          <p class={`${styles.note} ${styles.warning}`}>
            You already have “{other().name.trim()}”{other().entries > 0 ? ` (${plural(other().entries)})` : ''}. Saving merges the two into one
            food.
          </p>
        )}
      </Show>
    </Sheet>
  );
}

export default FoodSheet;
