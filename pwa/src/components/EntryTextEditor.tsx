import { createSignal, onMount } from 'solid-js';
import { MAX_RAW_ENTRY_TEXT } from '../lib/export';
import Button from './Button';
import styles from './EntryTextEditor.module.css';

export interface EntryTextEditorProps {
  text: string;
  disabled: boolean;
  onSave: (text: string) => void;
  onCancel: () => void;
}

/** Correcting an Inbox entry's words before it's parsed again (what Siri misheard, a missing time). */
function EntryTextEditor(props: EntryTextEditorProps) {
  const [text, setText] = createSignal(props.text);
  let input: HTMLTextAreaElement | undefined;
  onMount(() => {
    input?.focus();
    input?.setSelectionRange(input.value.length, input.value.length);
  });
  const valid = () => text().trim() !== '' && text().length <= MAX_RAW_ENTRY_TEXT;

  return (
    <form
      class={styles.form}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid() && !props.disabled) props.onSave(text().trim());
      }}
    >
      <textarea
        ref={input}
        class={styles.input}
        aria-label="Entry text"
        rows={3}
        maxLength={MAX_RAW_ENTRY_TEXT}
        value={text()}
        onInput={(e) => setText(e.currentTarget.value)}
      />
      <div class={styles.actions}>
        <Button variant="gray" small onClick={() => props.onCancel()}>
          Cancel
        </Button>
        <Button type="submit" small disabled={!valid() || props.disabled}>
          Save &amp; Re-parse
        </Button>
      </div>
    </form>
  );
}

export default EntryTextEditor;
