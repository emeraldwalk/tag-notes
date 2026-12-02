import { createSignal, Show } from 'solid-js';
import Field from './Field';
import Sheet from './Sheet';
import { fromLocalInput, localInputValue } from '../lib/meds/time';

export interface DoseSheetValues {
  /** Only when the sheet asks for a name ("Log something else"). */
  medicineName?: string;
  takenAt: string; // UTC ISO
  dose: string; // "" = none
  note: string; // "" = none
}

export interface DoseSheetProps {
  title: string;
  /** Ask for the medicine's name (a one-off). */
  askName?: boolean;
  initial: { takenAt: string; dose?: string; note?: string };
  saveLabel?: string;
  /** Resolves when saved (the sheet closes); rejects with a message to show. */
  onSave: (values: DoseSheetValues) => Promise<void>;
  /** Shows a Delete button (History). */
  onDelete?: () => Promise<void>;
  onClose: () => void;
}

/**
 * A modal sheet to set a dose's time, dose and note before saving (Meds "…" / long press, "Log something else") or to
 * edit one (History). Rendered only while open; closing it (Cancel, Escape) calls `onClose`.
 */
function DoseSheet(props: DoseSheetProps) {
  const [name, setName] = createSignal('');
  const [time, setTime] = createSignal(localInputValue(props.initial.takenAt));
  const [dose, setDose] = createSignal(props.initial.dose ?? '');
  const [note, setNote] = createSignal(props.initial.note ?? '');

  const save = async () => {
    const takenAt = fromLocalInput(time());
    if (!takenAt) throw new Error('Pick a date and time.');
    if (props.askName && !name().trim()) throw new Error('Name what you took.');
    await props.onSave({ medicineName: props.askName ? name().trim() : undefined, takenAt, dose: dose().trim(), note: note().trim() });
  };

  return (
    <Sheet
      title={props.title}
      saveLabel={props.saveLabel ?? 'Save'}
      onSave={save}
      remove={props.onDelete ? { label: 'Delete Dose', confirm: 'Delete this dose?', run: props.onDelete } : undefined}
      onClose={props.onClose}
    >
      <Show when={props.askName}>
        <Field label="Name">
          <input type="text" placeholder="e.g. Ibuprofen" value={name()} onInput={(event) => setName(event.currentTarget.value)} />
        </Field>
      </Show>
      <Field label="Taken at">
        <input type="datetime-local" value={time()} onInput={(event) => setTime(event.currentTarget.value)} />
      </Field>
      <Field label="Dose">
        <input type="text" placeholder="e.g. 500 mg" value={dose()} onInput={(event) => setDose(event.currentTarget.value)} />
      </Field>
      <Field label="Note">
        <textarea rows={2} value={note()} onInput={(event) => setNote(event.currentTarget.value)} />
      </Field>
    </Sheet>
  );
}

export default DoseSheet;
