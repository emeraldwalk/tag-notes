import type { FoodForm } from '../lib/foods/form';
import Field from './Field';
import styles from './FoodFields.module.css';

type Fields = Pick<FoodForm, 'name' | 'servingSize' | 'protein' | 'calories' | 'carbs'>;

export interface FoodFieldsProps {
  form: Fields;
  onInput: (field: keyof Fields, value: string) => void;
}

/** A food's name, serving size and numbers per serving: the same fields when logging it and in My Foods. */
function FoodFields(props: FoodFieldsProps) {
  const numberInput = (field: 'protein' | 'calories' | 'carbs') => (
    <input
      type="text"
      inputmode="decimal"
      placeholder="0"
      value={props.form[field]}
      onInput={(e) => props.onInput(field, e.currentTarget.value)}
    />
  );
  return (
    <>
      <Field label="Food">
        <input type="text" placeholder="e.g. Greek yogurt" value={props.form.name} onInput={(e) => props.onInput('name', e.currentTarget.value)} />
      </Field>
      <Field label="Serving size">
        <input
          type="text"
          placeholder="e.g. 1 cup (optional)"
          value={props.form.servingSize}
          onInput={(e) => props.onInput('servingSize', e.currentTarget.value)}
        />
      </Field>
      <div class={styles.numbers}>
        <Field label="Protein (g)">{numberInput('protein')}</Field>
        <Field label="Calories">{numberInput('calories')}</Field>
        <Field label="Carbs (g)">{numberInput('carbs')}</Field>
      </div>
    </>
  );
}

export default FoodFields;
