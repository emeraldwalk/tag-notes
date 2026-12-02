import { describe, expect, it } from 'vitest';
import { entryForm, formTotals, inputFromForm, newEntryForm } from './form';

const now = new Date(2026, 11, 2, 12, 30);
const oats = { name: ' Oats ', servingSize: '1 cup', protein: 5, calories: 150, carbs: 27 };

describe('Food entry form', () => {
  it('starts from one of my foods with one serving, now', () => {
    expect(newEntryForm(oats, now)).toEqual({
      name: 'Oats', servingSize: '1 cup', protein: '5', calories: '150', carbs: '27', quantity: '1', day: '2026-12-02', time: '12:30',
    });
    expect(newEntryForm(undefined, now)).toMatchObject({ name: '', protein: '', quantity: '1' });
  });

  it('saves a new entry eaten now unless the time was changed, blank numbers as 0', () => {
    const form = { ...newEntryForm(undefined, now), name: 'Tea', calories: '2', quantity: '' };
    expect(inputFromForm(form, { whenTouched: false, now })).toEqual({
      name: 'Tea', protein: 0, calories: 2, carbs: 0, quantity: 1, date: '2026-12-02', eatenAt: now.toISOString(),
    });
    expect(inputFromForm({ ...form, time: '08:00' }, { whenTouched: true, now }).eatenAt).toBe(new Date(2026, 11, 2, 8).toISOString());
  });

  it('keeps an edited entry’s time, and refuses bad numbers', () => {
    const entry = { id: 'f', ...oats, name: 'Oats', quantity: 2, date: '2026-12-01', createdAt: 'x' };
    expect(inputFromForm(entryForm(entry), { whenTouched: false, editing: entry, now })).toMatchObject({ date: '2026-12-01', quantity: 2 });
    expect(() => inputFromForm({ ...entryForm(entry), protein: 'lots' }, { whenTouched: false, editing: entry, now })).toThrow('Protein must be a number.');
    expect(() => inputFromForm({ ...entryForm(entry), quantity: '0' }, { whenTouched: false, editing: entry, now })).toThrow('Servings');
    expect(() => inputFromForm({ ...entryForm(entry), name: ' ' }, { whenTouched: false, editing: entry, now })).toThrow('Name the food.');
  });

  it('totals the servings', () => {
    expect(formTotals({ ...newEntryForm(oats, now), quantity: '2' })).toBe('10g protein · 300 cal · 54g carbs');
    expect(formTotals({ ...newEntryForm(oats, now), quantity: 'x' })).toBeUndefined();
  });
});
