import { createSignal, onMount } from 'solid-js';
import { errorMessage } from '../lib/api';
import Message from './Message';
import styles from './CaptureBox.module.css';

export interface CaptureBoxProps {
  /** Saves the text; throws to keep it in the box and show why. */
  onSave: (text: string) => Promise<void>;
  /** Focus the box when it appears, ready to type or dictate. */
  autofocus?: boolean;
}

/** The Today tab's "say or type anything" box: sends the text word for word as a raw entry (the arrow, or Return). */
function CaptureBox(props: CaptureBoxProps) {
  const [text, setText] = createSignal('');
  const [saving, setSaving] = createSignal(false);
  const [error, setError] = createSignal<string | undefined>();
  let input: HTMLTextAreaElement | undefined;
  // preventScroll: the large title stays in view. iOS opens the keyboard for this only right after a tap.
  // A frame later: on mount the page may not be in the document yet (the router swaps screens after rendering).
  onMount(() => {
    if (props.autofocus) requestAnimationFrame(() => input?.focus({ preventScroll: true }));
  });

  const handleSubmit = async (event: Event) => {
    event.preventDefault();
    const value = text().trim();
    if (!value || saving()) return;
    setSaving(true);
    setError(undefined);
    try {
      await props.onSave(value);
      setText('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form class={styles.form} onSubmit={(event) => void handleSubmit(event)}>
      <div class={styles.field}>
        <textarea
          ref={input}
          class={styles.textarea}
          placeholder="Say or type anything"
          aria-label="New inbox entry"
          rows={2}
          enterkeyhint="send"
          value={text()}
          onInput={(event) => setText(event.currentTarget.value)}
          onKeyDown={(event) => {
            // Return sends, like a chat box (the keyboard labels it "send"); Shift+Return is a new line.
            if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
        />
        <button
          type="submit"
          class={styles.send}
          classList={{ [styles.sending]: saving() }}
          disabled={saving() || text().trim() === ''}
          aria-label={saving() ? 'Sending' : 'Send'}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M12 19V5M6 11l6-6 6 6" />
          </svg>
        </button>
      </div>
      <div class={styles.message}>
        <Message kind="error" text={error()} />
      </div>
    </form>
  );
}

export default CaptureBox;
