import { createSignal, For, Show } from 'solid-js';
import type { MealResponse } from '../lib/glucose/timeline';
import { formatTime } from '../lib/meds/time';
import styles from './MealRow.module.css';

export interface MealRowProps {
  response: MealResponse;
  /** One line about the glucose response, shown under the foods when collapsed. */
  summary: string;
}

const clock = (ms: number) => formatTime(new Date(ms).toISOString());
const round1 = (n: number) => Math.round(n * 10) / 10;

/** "1 bowl", "2 × 1 bowl", "1 serving", "1.5 servings". */
function servings(quantity: number, servingSize: string | undefined): string {
  const q = round1(quantity);
  if (servingSize) return q === 1 ? servingSize : `${q} × ${servingSize}`;
  return `${q} serving${q === 1 ? '' : 's'}`;
}

/**
 * A meal on the Glucose tab. Collapsed: the foods' names and the response on one line each (ellipsed). Tapped: every
 * food in full with its time, servings and macros, and the response spelled out.
 */
function MealRow(props: MealRowProps) {
  const [open, setOpen] = createSignal(false);
  const r = () => props.response;

  return (
    <div class={styles.meal}>
      <button type="button" class={styles.head} aria-expanded={open()} onClick={() => setOpen(!open())}>
        <span class={styles.title}>
          {r().meal.foods.map((f) => f.name).join(', ')}
        </span>
        <span class={styles.detail}>
          {clock(r().meal.start)} · {Math.round(r().meal.carbs)} g carbs
        </span>
        <svg class={styles.chevron} classList={{ [styles.chevronOpen]: open() }} viewBox="0 0 12 21" aria-hidden="true">
          <path d="m1.5 1.5 9 9-9 9" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        <Show when={!open()}>
          <span class={styles.subtitle}>{props.summary}</span>
        </Show>
      </button>
      <Show when={open()}>
        <div class={styles.body}>
          <ul class={styles.foods}>
            <For each={r().meal.foods}>
              {(f) => (
                <li class={styles.food}>
                  <span class={styles.foodName}>{f.name}</span>
                  <span class={styles.foodMeta}>
                    {f.eatenAt ? formatTime(f.eatenAt) : ''} · {servings(f.quantity, f.servingSize)} ·{' '}
                    {round1(f.carbs * f.quantity)} g carbs · {Math.round(f.calories * f.quantity)} cal ·{' '}
                    {round1(f.protein * f.quantity)} g protein
                  </span>
                </li>
              )}
            </For>
          </ul>
          <Show when={!r().sparse && r().baseline !== null && r().peak} fallback={<p class={styles.note}>Not enough readings in the 2 hours after.</p>}>
            <dl class={styles.response}>
              <dt>When you ate</dt>
              <dd>{r().baseline} mg/dL</dd>
              <dt>Peak</dt>
              <dd>
                {r().peak!.mgDl} mg/dL at {clock(r().peak!.ts)}
                <Show when={r().rise !== null}> ({r().rise! >= 0 ? '+' : ''}{r().rise})</Show>
              </dd>
              <Show when={r().at2h !== null}>
                <dt>After 2 hours</dt>
                <dd>{r().at2h} mg/dL</dd>
              </Show>
            </dl>
          </Show>
          <Show when={r().overlapsNext}>
            <p class={styles.note}>The next meal started within 2 hours, so these numbers include it.</p>
          </Show>
        </div>
      </Show>
    </div>
  );
}

export default MealRow;
