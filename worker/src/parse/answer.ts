import { MAX_MEDICINE_TEXT } from '../../../pwa/src/lib/export';
import type { ProposalData } from '../../../pwa/src/lib/inbox/types';
import { createZoneConverter } from '../../../pwa/src/lib/zone';
import type { ParseContext } from './prompt';
import { ProviderError } from './providers';

/** Limits on what a model may propose (anything outside is dropped). */
export const MAX_ITEMS = 20;
const MAX_QUANTITY = 50;
const MAX_NAME = 200;
const MAX_NOTE = 4000;
const FUTURE_SLACK_MS = 5 * 60_000;
const LOCAL_TIME = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/;

/** Hours said as words ("at eight", "seven o'clock"). */
const HOUR_WORDS = 'one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve';
/** Amounts of time ("an hour ago", "a few minutes earlier"). */
const AMOUNT_WORDS = `${HOUR_WORDS}|an?|half an?|a few|a couple of|couple of`;
/**
 * Words in an entry that say when: a clock time ("at 8", "7:30", "6pm", "noon"), a time ago ("an hour ago", "20 min
 * earlier"), or another day or part of one ("yesterday", "last night", "this morning"). Meal names and counts ("for
 * breakfast", "3 eggs") are not.
 */
const TIME_WORDS = new RegExp(
  [
    String.raw`\b(at|around|about|by|before|after|since|until)\s+(\d|(${HOUR_WORDS})\b)`,
    String.raw`\d\s*(:\d\d|[ap]\.?m\b|o'?clock)`,
    String.raw`\b(${HOUR_WORDS})\s+o'?clock\b`,
    String.raw`\b(noon|midday|midnight)\b`,
    String.raw`\b(\d+|${AMOUNT_WORDS})\s+(minutes?|mins?|hours?|hrs?)\s+(ago|earlier|back)\b`,
    String.raw`\b(yesterday|last night|this morning|this afternoon|this evening|tonight|earlier today)\b`,
  ].join('|'),
  'i',
);

/**
 * A meal's part of the day and its usual time, in local minutes after midnight. Logged within its part of the day, a
 * meal keeps the entry's time (you're telling it as you eat); logged later, it takes the usual time.
 */
export const MEALS = {
  breakfast: { from: 5 * 60, to: 11 * 60, at: 8 * 60 },
  lunch: { from: 11 * 60, to: 15 * 60, at: 12 * 60 + 30 },
  dinner: { from: 17 * 60, to: 22 * 60, at: 18 * 60 + 30 },
} as const;
export type MealName = keyof typeof MEALS;
const isMeal = (v: unknown): v is MealName => typeof v === 'string' && Object.hasOwn(MEALS, v);

/** Whether an entry says when; without that, a model's time is a guess and the entry's own time is used. */
export const mentionsTime = (text: string) => TIME_WORDS.test(text);

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): string | undefined => {
  if (typeof v !== 'string') return undefined;
  const t = v.trim();
  return t.length > 0 && t.length <= max ? t : undefined;
};

/** The JSON object in a model's answer: the whole text, a fenced ```json block, or the outermost `{…}`. */
export function extractJson(answer: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(answer);
  const candidates = [answer.trim(), fenced?.[1]?.trim(), answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      return JSON.parse(candidate);
    } catch {
      // try the next
    }
  }
  throw new ProviderError('bad_output', 'The answer has no JSON object.');
}

/**
 * A model's answer as proposals. Known foods take their numbers from my foods, never the model's; times are local
 * wall-clock in `ctx.timeZone`, defaulting to (and never later than) the entry's time. Bad items are dropped; an
 * answer without an `items` list throws `ProviderError('bad_output')`.
 */
export function interpretAnswer(answer: string, ctx: ParseContext): ProposalData[] {
  const parsed = extractJson(answer);
  const items = isRecord(parsed) ? parsed.items : undefined;
  if (!Array.isArray(items)) throw new ProviderError('bad_output', 'The answer has no "items" list.');

  const zone = createZoneConverter(ctx.timeZone);
  const local = localParts(ctx.occurredAt, ctx.timeZone);
  const latest = Date.parse(ctx.receivedAt) + FUTURE_SLACK_MS;
  // Models still guess times from meal names ("for breakfast" came back as midnight); only take one the text supports.
  const timed = mentionsTime(ctx.text);
  /**
   * A named meal without a stated time: the entry's time within the meal's part of the day, else the meal's usual time
   * on the latest day it has passed (dinner told at 7 AM is last night's).
   */
  const mealTime = (meal: MealName): string => {
    const { from, to, at } = MEALS[meal];
    const now = local.hour * 60 + local.minute;
    if (now >= from && now < to) return ctx.occurredAt;
    const back = now >= at ? 0 : 1;
    const day = new Date(Date.UTC(local.year, local.month - 1, local.day - back));
    const instant = zone.candidates(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), Math.floor(at / 60), at % 60)[0];
    return instant === undefined || instant > latest ? ctx.occurredAt : new Date(instant).toISOString();
  };
  const when = (v: unknown, meal?: unknown): string => {
    const m = timed && typeof v === 'string' ? LOCAL_TIME.exec(v.trim()) : null;
    if (!m) return isMeal(meal) ? mealTime(meal) : ctx.occurredAt;
    const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return ctx.occurredAt;
    const instant = zone.candidates(y, mo, d, h, mi)[0];
    if (instant === undefined || instant > latest) return ctx.occurredAt;
    return new Date(instant).toISOString();
  };

  // Newest first, so on a clash after normalising, my latest food wins.
  type MyFood = ParseContext['foods'][number];
  const foods = new Map<string, MyFood>();
  for (const f of ctx.foods) if (!foods.has(foodKey(f.name))) foods.set(foodKey(f.name), f);
  // My names often carry their serving in brackets ("Heavy cream (1 tbsp)") and the model drops it ("Heavy cream").
  // Without the brackets a name matches only if one food has it: "Grilled chicken (7g)" and "(3oz)" are both
  // "grilled chicken", and picking one would put the wrong serving's numbers on it.
  const bases = new Map<string, MyFood | null>();
  for (const f of ctx.foods) {
    const base = foodKey(withoutBrackets(f.name));
    if (base === '' || base === foodKey(f.name)) continue;
    const seen = bases.get(base);
    bases.set(base, seen === undefined || seen === f ? f : null);
  }
  const lookup = (v: unknown): MyFood | undefined => {
    if (typeof v !== 'string' || foodKey(v) === '') return undefined;
    return foods.get(foodKey(v)) ?? bases.get(foodKey(withoutBrackets(v))) ?? undefined;
  };
  const meds = new Map(ctx.medicines.map((m) => [m.id, m]));
  const out: ProposalData[] = [];
  let notes = 0;

  for (const item of items.slice(0, MAX_ITEMS)) {
    if (!isRecord(item)) continue;
    if (item.kind === 'food') {
      const rawQuantity = item.quantity ?? 1;
      if (typeof rawQuantity !== 'number' || !(rawQuantity > 0) || rawQuantity > MAX_QUANTITY) continue;
      const quantity = Math.round(rawQuantity * 100) / 100;
      const eatenAt = when(item.time, item.meal);
      // The model doesn't always fill in myFood ("Heavy cream" came back as a new food while my list had it), so its
      // name is tried too.
      const mine = lookup(item.myFood) ?? lookup(item.name);
      if (mine) {
        const known: ProposalData = {
          kind: 'food',
          status: 'known',
          name: mine.name,
          quantity,
          protein: mine.protein,
          calories: mine.calories,
          carbs: mine.carbs,
          eatenAt,
        };
        if (mine.servingSize) known.servingSize = mine.servingSize;
        out.push(known);
        continue;
      }
      const name = text(item.name, MAX_NAME) ?? text(item.myFood, MAX_NAME);
      if (!name) continue;
      out.push({ kind: 'food', status: 'new', name, quantity, eatenAt });
    } else if (item.kind === 'dose') {
      const med = typeof item.medicineId === 'string' ? meds.get(item.medicineId) : undefined;
      const medicineName = med?.name ?? text(item.medicineName, MAX_MEDICINE_TEXT);
      if (!medicineName) continue;
      const dose: ProposalData = { kind: 'dose', medicineName, takenAt: when(item.time) };
      if (med) dose.medicineId = med.id;
      const amount = text(item.dose, MAX_MEDICINE_TEXT) ?? med?.defaultDose;
      if (amount) dose.dose = amount;
      out.push(dose);
    } else if (item.kind === 'note') {
      const note = text(item.text, MAX_NOTE);
      if (!note || notes > 0) continue;
      notes++;
      out.push({ kind: 'note', text: note });
    }
  }
  return out;
}

/** A name without its bracketed parts ("Heavy cream (1 tbsp)" is "Heavy cream"). */
const withoutBrackets = (name: string) => name.replace(/[([][^)\]]*[)\]]/g, ' ');

/**
 * A food name for matching mine: lower case, letters and digits only, one space between words, and a plural "s"
 * dropped ("Eggs" is "egg", "Heavy  Cream." is "heavy cream").
 */
export function foodKey(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
    .join(' ');
}

/** An instant's local date and wall-clock time in `timeZone`. */
function localParts(iso: string, timeZone: string): { year: number; month: number; day: number; hour: number; minute: number } {
  const p: Record<string, number> = {};
  const format = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
  for (const part of format.formatToParts(new Date(iso))) if (part.type !== 'literal') p[part.type] = Number(part.value);
  return { year: p.year!, month: p.month!, day: p.day!, hour: p.hour! % 24, minute: p.minute! };
}
