import { formatEntryTime } from '../lib/inbox/time';
import styles from './ProposalTime.module.css';

export interface ProposalTimeProps {
  /** UTC ISO. */
  value: string;
  disabled: boolean;
  onChange: (iso: string) => void;
}

const pad = (n: number) => String(n).padStart(2, '0');
/** An instant as a `datetime-local` value, in this device's zone. */
const toLocalInput = (iso: string) => {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * A proposal's time as a tappable value: an invisible `datetime-local` input over the label, so the phone's own date
 * and time picker opens. No later than now.
 */
function ProposalTime(props: ProposalTimeProps) {
  return (
    <label class={styles.root} classList={{ [styles.disabled]: props.disabled }}>
      <span class={styles.label} aria-hidden="true">
        {formatEntryTime(props.value)}
      </span>
      <input
        class={styles.input}
        type="datetime-local"
        aria-label={`Time: ${formatEntryTime(props.value)}. Change`}
        value={toLocalInput(props.value)}
        max={toLocalInput(new Date().toISOString())}
        disabled={props.disabled}
        onChange={(e) => {
          const ms = new Date(e.currentTarget.value).getTime();
          // Cleared, or past now: keep the time as it was.
          if (Number.isNaN(ms) || ms > Date.now()) e.currentTarget.value = toLocalInput(props.value);
          else props.onChange(new Date(ms).toISOString());
        }}
      />
    </label>
  );
}

export default ProposalTime;
