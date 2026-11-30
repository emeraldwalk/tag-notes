import { createSignal, createUniqueId, onMount, Show } from 'solid-js';
import { mergesWith, splitServing } from '../lib/foods/names';
import type { FoodName } from '../lib/foods/types';
import Field from './Field';
import Message from './Message';
import styles from './FoodNameSheet.module.css';

export interface FoodNameSheetProps {
  food: FoodName;
  /** All my foods, to warn when the new name is one I already use. */
  foods: FoodName[];
  /** Resolves when saved (the sheet closes); rejects with a message to show. */
  onSave: (name: string, servingSize: string) => Promise<void>;
  onClose: () => void;
}

const plural = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`;

/** A modal sheet to rename a food and set its serving size, on every entry that uses it (My Foods). */
function FoodNameSheet(props: FoodNameSheetProps) {
  let dialog: HTMLDialogElement | undefined;
  const titleId = createUniqueId();
  const [name, setName] = createSignal(props.food.name);
  const [serving, setServing] = createSignal(props.food.servingSize ?? '');
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | undefined>();

  onMount(() => dialog?.showModal());

  /** "Heavy cream (1 tbsp)" with no serving size yet: offer to move the bracket into it. */
  const split = () => (serving().trim() === '' ? splitServing(name()) : undefined);
  const merge = () => mergesWith(props.foods, props.food.name, name());
  const unchanged = () => name().trim() === props.food.name && serving().trim() === (props.food.servingSize ?? '');

  const handleSubmit = async (event: Event) => {
    event.preventDefault();
    if (!name().trim()) {
      setError('Name the food.');
      return;
    }
    setBusy(true);
    setError(undefined);
    try {
      await props.onSave(name().trim(), serving().trim());
      dialog?.close();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      class={styles.sheet}
      aria-labelledby={titleId}
      onClose={() => props.onClose()}
      onClick={(event) => {
        // A tap on the backdrop closes it, like an iOS sheet.
        if (event.target === dialog) dialog.close();
      }}
    >
      <form class={styles.form} onSubmit={(e) => void handleSubmit(e)}>
        <header class={styles.header}>
          <button type="button" class={styles.headerButton} onClick={() => dialog?.close()}>
            Cancel
          </button>
          <h2 id={titleId} class={styles.title}>
            Edit Food
          </h2>
          <button type="submit" class={`${styles.headerButton} ${styles.headerPrimary}`} disabled={busy() || unchanged()}>
            Save
          </button>
        </header>
        <div class={styles.fields}>
          <Field label="Name">
            <input type="text" value={name()} onInput={(e) => setName(e.currentTarget.value)} />
          </Field>
          <Show when={split()}>
            {(s) => (
              <button
                type="button"
                class={styles.suggest}
                onClick={() => {
                  // Read both first: setting the name hides this button and ends `s`.
                  const { name: base, servingSize } = s();
                  setServing(servingSize);
                  setName(base);
                }}
              >
                Move “{s().servingSize}” to Serving size
              </button>
            )}
          </Show>
          <Field label="Serving size">
            <input type="text" placeholder="e.g. 1 tbsp" value={serving()} onInput={(e) => setServing(e.currentTarget.value)} />
          </Field>
          <Show
            when={merge()}
            fallback={<p class={styles.note}>Changes the name on all {plural(props.food.entries)}. Their numbers stay as they are.</p>}
          >
            {(other) => (
              <p class={`${styles.note} ${styles.warning}`}>
                You already have “{other().name}” ({plural(other().entries)}). Saving merges the two into one food, with this serving
                size.
              </p>
            )}
          </Show>
          <Message kind="error" text={error()} />
        </div>
      </form>
    </dialog>
  );
}

export default FoodNameSheet;
