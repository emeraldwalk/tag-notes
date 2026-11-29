# 19 — Glucose timeline

- [x] `pwa/src/lib/glucose/timeline.ts`: a day's readings deduplicated into one series; meals grouped and their
      glucose response worked out; tests
- [x] `getGlucose(from, to)` client for `GET /api/glucose`
- [x] `/glucose` route: day picker, glucose curve (inline SVG) with food and dose markers, meal responses below
- [x] A **Glucose** tab in `BottomNav`
- [x] `npm run check`
- [ ] Owner: push; check a few days against the Libre app; check `wrangler tail` CPU on `GET /api/glucose`

## Implementation notes (2026-11-29)

- **Dedupe is by closeness, not 5-minute slots.** `toSeries` keeps the better of two readings less than 2 min apart
  (`DUPLICATE_WINDOW_MS`). LibreLinkUp's seconds-precision time and the CSV's minute-precision time can fall either
  side of a slot boundary, and fixed slots would keep both.
- Files: `pwa/src/lib/glucose/{api,timeline,trend}.ts`, `timeline.test.ts`, `pwa/src/components/GlucoseChart.tsx`,
  `pwa/src/routes/Glucose.tsx`. `GlucoseSection` now uses the shared `trendArrow`.
- New design tokens in `index.css`: `--color-glucose`, `--color-glucose-range`, `--color-food`, `--color-dose`.
- **Six tabs fit at 390 px** (checked in Chromium with mocked data, light and dark), so Glucose is a tab.
- Meal and medicine rows use `ListRow`. Medicine rows link to Meds, and meal rows aren't links.

## Goal

See glucose in the app: one day's curve, with what I ate and took marked on it, and how glucose responded after each
meal. Built only from data that already exists: glucose readings (plans 14 and 17), manual food entries with
`eatenAt`, and medicine doses (plan 16). It doesn't wait on voice capture (plans 10 and 12) or sleep and exercise
(plan 13). Plan 15 keeps the reports that need those.

**Foods without `eatenAt` are ignored** (owner, 2026-11-29). No times are guessed from `date`, and there's no
untimed row. Entries from now on all have one (plan 18). Older days show glucose and doses only.

## Existing touchpoints

- `worker/src/glucoseRoutes.ts`: `GET /api/glucose?from=&to=` (31-day max), no change. Readings come back sorted by
  `ts`, every source and kind, including two rows for the same minute.
- `pwa/src/lib/account.ts`: `getGlucoseStatus`, `importGlucose`. Add `getGlucose` here or in a new
  `pwa/src/lib/glucose/api.ts`.
- `pwa/src/lib/foods/store-instance.ts` `foodStore.listByDate(date)`, and `pwa/src/lib/meds/store-instance.ts`
  `listDoses({ from, to })`.
- `pwa/src/lib/foods/targets.ts` `dateKey`, `todayDateKey`. `pwa/src/lib/meds/time.ts` `dayLabel`, `formatTime`.
- `pwa/src/components/GlucoseSection.tsx`: `ARROWS` trend map. Share it rather than copying.
- `pwa/src/App.tsx` (route), `pwa/src/components/BottomNav.tsx` (`TABS`), `Page`, `ListSection`, `ListRow`,
  `EmptyState`, `Message`.
- `.claude/skills/solidjs`: CSS modules and design tokens. No chart library: an inline SVG is enough, and the app has
  no dependencies beyond Solid and the router.

## Contracts

### Client

```ts
// GET /api/glucose: worker/src/glucose.ts GlucoseReading as served
export interface GlucoseReading {
  ts: string; // UTC ISO
  mgDl: number;
  trend: number | null; // 1…5
  source: 'llu' | 'ha' | 'csv';
  kind: 'historic' | 'current' | 'scan';
}
export function getGlucose(from: string, to: string): Promise<GlucoseReading[]>;
```

Check the field names and `source` / `kind` values against `worker/src/glucose.ts` and use what it really returns.

### `pwa/src/lib/glucose/timeline.ts` (pure, no browser APIs)

```ts
export interface SeriesPoint { ts: number; mgDl: number } // ms

/**
 * One reading per 5-minute slot. Within a slot: historic beats scan beats current, then llu beats ha beats csv.
 * `current` readings are kept only after the last historic one (the live tail). Sorted by ts.
 */
export function toSeries(readings: GlucoseReading[]): SeriesPoint[];

export interface Meal {
  start: number; // ms: the earliest eatenAt in the group
  foods: FoodEntry[]; // entries with eatenAt, each within 30 min of the previous one
  carbs: number; // Σ carbs × quantity
}
/** Timed food entries grouped into meals; foods without eatenAt are dropped. */
export function groupMeals(foods: FoodEntry[]): Meal[];

export interface MealResponse {
  meal: Meal;
  baseline: number | null; // the reading closest to start, within 15 min before to 5 min after
  peak: { ts: number; mgDl: number } | null; // max in (start, start + 2 h]
  rise: number | null; // peak − baseline
  at2h: number | null; // the reading closest to start + 2 h, within 10 min
  /** Fewer than 80% of the 5-minute slots in the 2 h window have a reading: show the meal but no numbers. */
  sparse: boolean;
  /** Another meal starts within 2 h: its numbers include that meal. */
  overlapsNext: boolean;
}
export function mealResponses(series: SeriesPoint[], meals: Meal[]): MealResponse[];
```

The thresholds (5-min slots, 30-min grouping, 2 h window, 80% coverage) are named constants at the top of the file,
so they're easy to tune.

### `/glucose` route

- Title **Glucose**. A day picker: ‹ previous, the day label (`dayLabel`: Today, Yesterday, Tue, Nov 24), next ›
  (disabled on today). The day is in the URL (`/glucose?day=YYYY-MM-DD`, defaulting to today) so Back and reload
  keep it.
- **Loads for day D** (local midnight to the next local midnight, a 23 or 25 h day across DST):
  - glucose `from` = D's start, `to` = D's end + 2 h, so late meals have a full window;
  - `foodStore.listByDate(D)`, keeping entries whose `eatenAt` falls on D;
  - `listDoses({ from: D's start, to: D's end })`.
  
  The three requests go in parallel. That's about 300–600 readings, well inside plan 14's tested range.
- **Header:** the latest reading on D, with its trend arrow and time (today: the live value). Then the day's range,
  average and time in range 70–180 (the share of series points).
- **Chart** (SVG, full width, about 220 px tall):
  - x is D's start to D's end, ticked every 3 h; y runs 40–300 mg/dL, with values outside it clamped to the edge.
  - A shaded 70–180 band, and the curve with a break wherever readings are more than 15 min apart.
  - Food markers at each meal's `start` (a dot or tick labelled with carbs), and dose markers at `takenAt`, in two
    distinguishable styles. Overlapping markers stay readable (stack or nudge them; either is fine).
  - Theme colors come from the app's design tokens, so it works in light and dark.
  - Tapping a marker isn't required. The list below carries the detail.
- **Meals** (`ListSection`): one row per `MealResponse`, e.g. `12:30 PM · Burrito, rice · 85 g carbs` on the first
  line and `112 → 198 (+86) at 1:15 PM · 2 h: 160` on the second. A sparse meal shows "Not enough readings". An
  overlapping one adds "includes next meal".
- **Doses** (`ListSection`): time, medicine name, dose.
- No readings on D: an `EmptyState`. Foods and doses still list.

### Tab

Add **Glucose** to `TABS` in `BottomNav.tsx` (between Food and Meds, with a simple line-graph icon; first placed after Meds, moved 2026-11-29). That makes six
tabs. If they don't fit at iPhone width, move Glucose to a nav-bar button on Food instead and note it here.

## Concept boundaries

- **`source`** (where a reading came from) vs **`kind`** (historic, scan, current): `toSeries` uses both but merges
  neither into the other.
- **Meal** is a display grouping of food entries, computed in the browser and not stored. It isn't a food entry, and
  it isn't plan 10's proposal.
- **`date`** vs **`eatenAt`**: the timeline uses `eatenAt` only, and `date` only to pick which foods to fetch.
- The **Glucose tab** vs **Settings → Glucose** (`GlucoseSection`: poller status and CSV import). They stay separate,
  and Settings keeps its section.
- **Plan 15 (Reports)** keeps comparisons across many days (average response per food), sleep and exercise. Don't
  build those here.

## Validation

1. `npm run check`, including `timeline.test.ts`: the dedupe priorities, a same-minute LLU and CSV pair, the live
   tail, meal grouping at the 30-min edge, a sparse window, an overlapping meal, and a DST day's length.
2. Owner: open today's timeline. The latest value matches the Libre app (±1 reading). Log a meal, and see it on the
   curve and in Meals.
3. Owner: step back to a CSV-only day from before 2026-11-24. The curve shows and there are no food markers (no
   `eatenAt`).
4. Owner: `wrangler tail` on a few `GET /api/glucose` day loads. CPU under 10 ms. If not, page the range in two.
