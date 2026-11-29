# 18 — Food entry date

- [x] Food form: a **Date** field beside **Time eaten**, for new entries and edits
- [x] Saving: `date` and `eatenAt` come from the two fields, on the same local day
- [x] A new entry can't be saved with the time cleared
- [x] Saved to another day: say so, since the entry leaves the Today list
- [x] Tests for the date + time → `eatenAt` rules (`pwa/src/lib/foods/time.test.ts`)
- [x] `npm run check`
- [ ] Owner: push; log yesterday's dinner, and move an entry to another day

## Implementation notes (2026-11-29)

- The rules in the Saving table are `entryWhen` in `pwa/src/lib/foods/time.ts`, so the form only gathers fields. It
  also refuses a cleared Date field and a future day typed past the picker's `max`.
- Servings now has its own row, and Date and Time eaten share the two-column row.
- One "touched" flag covers both fields (`whenTouched`, was `timeTouched`). Changing either recomputes both `date`
  and `eatenAt`.

## Goal

Meals can be logged after the fact on the right day and at the right time, so the glucose timeline (plan 19) puts them
where they happened. Today a new entry always counts towards today, and editing changes only the clock time, never
the day (`eatenAtToSave` in `pwa/src/routes/Food.tsx`). PWA only: the Worker already accepts any `date` and
`eatenAt` on `POST /api/foods` and `PUT /api/foods/:id`.

This is separate from voice capture (plans 10 and 12) on purpose. Manual entry is the reliable path while dictation
is tuned.

## Existing touchpoints

- `pwa/src/routes/Food.tsx`: the form (`FormState`, `newForm`, `handleEdit`, `eatenAtToSave`, `handleSubmit`) and the
  30-second timer that keeps the default time current.
- `pwa/src/lib/foods/time.ts`: `eatenAtFrom(day, time)`, `eatenDay`, `timeInputValue`. Add helpers here, with tests in
  `time.test.ts`.
- `pwa/src/lib/foods/targets.ts`: `todayDateKey()`, `dateKey(date)`.
- `pwa/src/lib/meds/time.ts`: `formatDay(day)` ("Tue, Nov 24") for the confirmation. Import it, or move it somewhere
  shared if that reads better. Don't copy it.
- `pwa/src/routes/FoodHistory.tsx`: read-only, no change. Entries on other days show up there.

## Contracts

### Form

- `FormState` gains `day: string` (YYYY-MM-DD local), shown as `<input type="date">` labelled **Date**, with `max` set
  to today. No future days.
- **New entry:** `day` defaults to today and stays current like the time does (the timer, and nothing touched).
  Picking a recent food keeps the chosen day and time.
- **Editing:** `day` is the entry's `date`.
- Leaving an edit (Cancel, picking a recent food, saving) resets `day` to today, as the time already resets to now.

### Saving

| Case | `date` | `eatenAt` |
| ---- | ------ | --------- |
| New, nothing touched | today | now |
| New, day or time touched | `day` | `eatenAtFrom(day, time)` |
| New, time empty | — | Not saved: show "Enter the time you ate it." |
| Edit, nothing touched | unchanged | unchanged (may be absent) |
| Edit, day or time touched, time set | `day` | `eatenAtFrom(day, time)` |
| Edit, time empty | `day` | absent (allowed: an old entry with no time stays without one) |

`date` and the local day of `eatenAt` are always equal for anything saved from this form. Plan 8's rule that `date`
is the day the entry counts towards and `eatenAt` the clock time still holds. This form just keeps them on the same
day.

### After saving

If the saved `date` isn't today, show a success message "Saved to Tue, Nov 24" (the existing `Message` component).
The Today list and totals stay today's.

## Concept boundaries

- **`date`** (the day the entry counts towards, used for daily totals and `GET /api/foods?date=`) vs **`eatenAt`**
  (UTC clock time, used for glucose). Don't drop either.
- **`todayDateKey()`** is the browser's local day. The Worker's `TZ_NAME` is only for imports. Don't use it here.
- Parse-agent proposals (`ProposalRow.tsx`, `FoodNumbersForm.tsx`) have their own `eatenAt` from the captured time.
  Out of scope.

## Validation

1. `npm run check`.
2. Owner, on the phone: log a food for yesterday at 7:00 PM. It's missing from Today, the message names yesterday,
   and Food History shows it under yesterday at 7:00 PM.
3. Edit that entry and change the day to today. It shows in Today at 7:00 PM.
4. Clear the time on a new entry and save. It's refused with the message.
