import { createSignal, createUniqueId, type JSX, onMount, Show } from 'solid-js';
import Button from './Button';
import Message from './Message';
import styles from './Sheet.module.css';

export interface SheetProps {
  title: string;
  /** The header's bold action (Save, Add); left out, the header has none (a picker). */
  saveLabel?: string;
  /** Whether the save action is enabled (besides while saving). Default true. */
  canSave?: boolean;
  /** Resolves when done (the sheet closes); throws an Error whose message is shown, and the sheet stays open. */
  onSave?: () => Promise<void>;
  /** Replaces Cancel at the top left, e.g. "‹ Foods" back to a picker. */
  back?: { label: string; onClick: () => void };
  /** A gray button at the bottom: another way to finish (it closes the sheet the same way). */
  secondary?: { label: string; run: () => Promise<void> };
  /** A red button at the bottom, confirmed first. */
  remove?: { label: string; confirm: string; run: () => Promise<void> };
  /** A fixed tall sheet, for a list that filters as you type (it doesn't jump as it shrinks). */
  tall?: boolean;
  /** Called once the sheet has closed (Cancel, Escape, a backdrop tap, or after saving). */
  onClose: () => void;
  children: JSX.Element;
}

/**
 * An iOS bottom sheet (a modal `<dialog>`): Cancel, the title and the save action in its header, the content below.
 * Rendered only while open.
 */
function Sheet(props: SheetProps) {
  let dialog: HTMLDialogElement | undefined;
  const titleId = createUniqueId();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | undefined>();

  onMount(() => dialog?.showModal());

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(undefined);
    try {
      await action();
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
      classList={{ [styles.tall]: props.tall }}
      aria-labelledby={titleId}
      onClose={() => props.onClose()}
      onClick={(event) => {
        // A tap on the backdrop (the dialog itself, outside the form) closes it, like an iOS sheet.
        if (event.target === dialog) dialog.close();
      }}
    >
      <form
        class={styles.form}
        onSubmit={(event) => {
          event.preventDefault();
          const save = props.onSave;
          if (save && props.canSave !== false && !busy()) void run(save);
        }}
      >
        <header class={styles.header}>
          <Show
            when={props.back}
            fallback={
              <button type="button" class={styles.headerButton} onClick={() => dialog?.close()}>
                Cancel
              </button>
            }
          >
            {(back) => (
              <button type="button" class={styles.headerButton} onClick={() => back().onClick()}>
                ‹ {back().label}
              </button>
            )}
          </Show>
          <h2 id={titleId} class={styles.title}>
            {props.title}
          </h2>
          <Show when={props.saveLabel}>
            <button type="submit" class={`${styles.headerButton} ${styles.headerPrimary}`} disabled={busy() || props.canSave === false}>
              {props.saveLabel}
            </button>
          </Show>
        </header>
        <div class={styles.body}>
          {props.children}
          <Message kind="error" text={error()} />
          <Show when={props.secondary}>
            {(secondary) => (
              <Button variant="gray" disabled={busy() || props.canSave === false} onClick={() => void run(secondary().run)}>
                {secondary().label}
              </Button>
            )}
          </Show>
          <Show when={props.remove}>
            {(remove) => (
              <Button
                variant="destructive"
                disabled={busy()}
                onClick={() => {
                  if (window.confirm(remove().confirm)) void run(remove().run);
                }}
              >
                {remove().label}
              </Button>
            )}
          </Show>
        </div>
      </form>
    </dialog>
  );
}

export default Sheet;
