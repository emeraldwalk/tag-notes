import { createResource, createSignal, For, onCleanup, Show } from 'solid-js';
import { errorMessage } from '../lib/api';
import { foodStore } from '../lib/foods/store-instance';
import { type FoodSuggestion, formatUsual, suggestFoods, suggestSince } from '../lib/foods/suggest';
import { dateKey } from '../lib/foods/targets';
import type { FoodNumbers, Proposal } from '../lib/inbox/types';
import Button from './Button';
import Message from './Message';
import ProposalRow from './ProposalRow';
import styles from './FoodSuggestions.module.css';

export interface FoodSuggestionsProps {
  /** Bumped after anything that may have logged food: suggestions load again. */
  version: number;
  /** Called after a suggestion is logged. */
  onLogged: () => void;
}

/** The time of day moves on: suggestions are worked out again this often, and when the app comes back. */
const REFRESH_MS = 5 * 60_000;

async function load(): Promise<FoodSuggestion[]> {
  const now = new Date();
  return suggestFoods(await foodStore.listSince(suggestSince(now)), now);
}

/** A suggestion as a proposal (kept here, never saved), eaten now unless I change the time. */
const toProposal = (s: FoodSuggestion, n: number): Proposal => ({
  id: `suggestion-${n}`,
  status: 'proposed',
  data: {
    kind: 'food',
    status: 'known',
    name: s.name,
    ...(s.servingSize ? { servingSize: s.servingSize } : {}),
    quantity: s.quantity,
    protein: s.protein,
    calories: s.calories,
    carbs: s.carbs,
    eatenAt: new Date().toISOString(),
  },
});

/**
 * Today's "Usually around now": foods eaten at about this time on most recent days, as chips. A tap proposes the food
 * the way a parsed entry does; nothing is logged until accepted.
 */
function FoodSuggestions(props: FoodSuggestionsProps) {
  const [tick, setTick] = createSignal(0);
  const [suggestions] = createResource(() => [props.version, tick()] as const, load);
  const [proposals, setProposals] = createSignal<Proposal[]>([]);
  /** Times I picked, by proposal id. */
  const [times, setTimes] = createSignal<Record<string, string>>({});
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | undefined>();
  let next = 0;

  const timer = setInterval(() => setTick((n) => n + 1), REFRESH_MS);
  const onVisible = () => {
    if (document.visibilityState === 'visible') setTick((n) => n + 1);
  };
  document.addEventListener('visibilitychange', onVisible);
  onCleanup(() => {
    clearInterval(timer);
    document.removeEventListener('visibilitychange', onVisible);
  });

  const picked = (name: string) => proposals().some((p) => p.data.kind === 'food' && p.data.name === name);
  const chips = () => (suggestions.latest ?? []).filter((s) => !picked(s.name));

  const drop = (id: string) => setProposals((list) => list.filter((p) => p.id !== id));

  const log = async (proposal: Proposal, food?: FoodNumbers) => {
    if (proposal.data.kind !== 'food' || proposal.data.status !== 'known') return;
    const data = { ...proposal.data, ...food };
    const eatenAt = times()[proposal.id] ?? proposal.data.eatenAt;
    await foodStore.create({
      name: data.name,
      ...(data.servingSize ? { servingSize: data.servingSize } : {}),
      quantity: data.quantity,
      protein: data.protein,
      calories: data.calories,
      carbs: data.carbs,
      date: dateKey(new Date(eatenAt)),
      eatenAt,
    });
    drop(proposal.id);
  };

  /** One at a time, so a failure stops the rest and what was logged stays logged. */
  const accept = async (list: Proposal[]) => {
    setBusy(true);
    setError(undefined);
    try {
      for (const proposal of list) await log(proposal);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      props.onLogged();
    }
  };

  return (
    <Show when={chips().length > 0 || proposals().length > 0}>
      <section class={styles.root} aria-label="Usually around now">
        <Show when={chips().length > 0}>
          <h2 class={styles.title}>Usually around now</h2>
          <div class={styles.chips}>
            <For each={chips()}>
              {(s) => (
                <button
                  type="button"
                  class={styles.chip}
                  disabled={busy()}
                  onClick={() => setProposals((list) => [...list, toProposal(s, ++next)])}
                >
                  {s.name}
                  <span class={styles.usual}> · {formatUsual(s.usualMinutes)}</span>
                </button>
              )}
            </For>
          </div>
        </Show>
        <Show when={proposals().length > 0}>
          <div class={styles.proposals}>
            <ul class={styles.list}>
              <For each={proposals()}>
                {(proposal) => (
                  <ProposalRow
                    proposal={proposal}
                    disabled={busy()}
                    at={times()[proposal.id]}
                    onTimeChange={(iso) => setTimes((t) => ({ ...t, [proposal.id]: iso }))}
                    onAccept={() => void accept([proposal])}
                    onReject={() => drop(proposal.id)}
                  />
                )}
              </For>
            </ul>
            <Show when={proposals().length > 1}>
              <div class={styles.row}>
                <Button variant="tinted" small disabled={busy()} onClick={() => void accept(proposals())}>
                  Accept All
                </Button>
              </div>
            </Show>
          </div>
        </Show>
        <Message kind="error" text={error()} />
      </section>
    </Show>
  );
}

export default FoodSuggestions;
