import { type Context, Hono } from 'hono';
import { InvalidExportFileError, parseFoodEntry, parseFoodTargets, parseSavedFood } from '../../pwa/src/lib/export';
import type { FoodEntry, FoodTargets, ImportableFoodEntry, ImportableSavedFood, MyFood, SavedFood } from '../../pwa/src/lib/foods/types';
import type { AppEnv } from './app';
import { guardedInsert, type InsertGuard, invalid, readJson, toIso } from './body';
import { jsonError } from './http';

export interface FoodRow {
  id: string;
  name: string;
  serving_size: string | null;
  quantity: number;
  protein: number;
  calories: number;
  carbs: number;
  date: string;
  eaten_at: string | null;
  created_at: string;
}

const COLUMNS = 'id, name, serving_size, quantity, protein, calories, carbs, date, eaten_at, created_at';
/** Newest first: by when it was eaten, else when it was logged. */
const ORDER = 'ORDER BY COALESCE(eaten_at, created_at) DESC, created_at DESC';
const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
/** Recent foods are a list of chips to tap; enough for anyone's repertoire, bounded for CPU. */
const RECENT_LIMIT = 200;
/** A food's name or serving size, renamed in My Foods. */
const MAX_FOOD_NAME = 200;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function toFood(r: FoodRow): FoodEntry {
  const food: FoodEntry = {
    id: r.id,
    name: r.name,
    quantity: r.quantity,
    protein: r.protein,
    calories: r.calories,
    carbs: r.carbs,
    date: r.date,
    createdAt: r.created_at,
  };
  if (r.serving_size !== null) food.servingSize = r.serving_size;
  if (r.eaten_at !== null) food.eatenAt = r.eaten_at;
  return food;
}

interface SavedFoodRow {
  id: string;
  name: string;
  serving_size: string | null;
  protein: number;
  calories: number;
  carbs: number;
  created_at: string;
  updated_at: string;
}
const SAVED_COLUMNS = 'id, name, serving_size, protein, calories, carbs, created_at, updated_at';

function toSaved(r: SavedFoodRow): SavedFood {
  return {
    id: r.id,
    name: r.name,
    ...(r.serving_size !== null ? { servingSize: r.serving_size } : {}),
    protein: r.protein,
    calories: r.calories,
    carbs: r.carbs,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/** Upserts a definition by name (case and spacing aside), returning its row. */
export function savedFoodUpsert(db: D1Database, userId: string, f: ImportableSavedFood, now: string): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO saved_foods (id, user_id, name, serving_size, protein, calories, carbs, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, lower(trim(name))) DO UPDATE SET name = excluded.name, serving_size = excluded.serving_size,
         protein = excluded.protein, calories = excluded.calories, carbs = excluded.carbs, updated_at = excluded.updated_at
       RETURNING ${SAVED_COLUMNS}`,
    )
    .bind(crypto.randomUUID(), userId, f.name.trim(), f.servingSize ?? null, f.protein, f.calories, f.carbs, f.createdAt ?? now,
      f.updatedAt ?? now);
}

const nameKey = (name: string) => name.trim().toLowerCase();

/**
 * My Foods: each food once (case and spacing aside), from my entries and my definitions, newest first. Each takes
 * its name, serving size and numbers from whichever is newer, its latest entry or its definition, so the last thing
 * I said about a food wins.
 */
export async function myFoods(db: D1Database, userId: string): Promise<MyFood[]> {
  const [entries, saved] = await db.batch([
    db
      .prepare(
        `SELECT name, serving_size, protein, calories, carbs, created_at, n FROM (
           SELECT *, ROW_NUMBER() OVER (PARTITION BY lower(trim(name)) ORDER BY created_at DESC) AS rn,
             COUNT(*) OVER (PARTITION BY lower(trim(name))) AS n
           FROM foods WHERE user_id = ?
         ) WHERE rn = 1`,
      )
      .bind(userId),
    db.prepare(`SELECT ${SAVED_COLUMNS} FROM saved_foods WHERE user_id = ?`).bind(userId),
  ]);
  type EntryRow = { name: string; serving_size: string | null; protein: number; calories: number; carbs: number; created_at: string; n: number };
  const byKey = new Map<string, MyFood>();
  const from = (r: { name: string; serving_size: string | null; protein: number; calories: number; carbs: number }, at: string) => ({
    name: r.name,
    ...(r.serving_size !== null ? { servingSize: r.serving_size } : {}),
    protein: r.protein,
    calories: r.calories,
    carbs: r.carbs,
    lastAt: at,
  });
  for (const r of entries!.results as EntryRow[]) byKey.set(nameKey(r.name), { ...from(r, r.created_at), entries: r.n, saved: false });
  // D1 rows compare in SQLite's lower(), which only folds ASCII; JS folds more, so two names SQLite keeps apart can
  // meet here. Rare, and then the newer wins, as for any one food.
  for (const r of saved!.results as SavedFoodRow[]) {
    const key = nameKey(r.name);
    const logged = byKey.get(key);
    if (!logged) byKey.set(key, { ...from(r, r.updated_at), entries: 0, saved: true });
    else if (r.updated_at > logged.lastAt) byKey.set(key, { ...from(r, r.updated_at), entries: logged.entries, saved: true });
    else logged.saved = true;
  }
  return [...byKey.values()].sort((a, b) => (a.lastAt < b.lastAt ? 1 : a.lastAt > b.lastAt ? -1 : 0));
}

/** A food entry to write: `date` is its local day, `eatenAt` UTC ISO or null. */
export interface FoodInsert {
  name: string;
  servingSize?: string | null;
  quantity: number;
  protein: number;
  calories: number;
  carbs: number;
  date: string;
  eatenAt: string | null;
}

/** The INSERT for one food entry (`POST /api/foods`, and accepting a food proposal under a guard), returning its row. */
export function foodInsert(db: D1Database, userId: string, id: string, f: FoodInsert, now: string, guard?: InsertGuard): D1PreparedStatement {
  return guardedInsert(
    db,
    'foods',
    ['id', 'user_id', 'name', 'serving_size', 'quantity', 'protein', 'calories', 'carbs', 'date', 'eaten_at', 'created_at', 'updated_at'],
    [id, userId, f.name, f.servingSize ?? null, f.quantity, f.protein, f.calories, f.carbs, f.date, f.eatenAt, now, now],
    guard,
    COLUMNS,
  );
}

/** A request body as a food entry; `id` and `createdAt` in it are ignored. */
async function foodFrom(c: Context<AppEnv>): Promise<ImportableFoodEntry | Response> {
  const read = await readJson(c);
  if (read instanceof Response) return read;
  try {
    return parseFoodEntry(read.value, 'Food');
  } catch (err) {
    if (err instanceof InvalidExportFileError) return invalid(err.message);
    throw err;
  }
}

/** `/api/foods` and `/api/food-targets`, mounted inside `/api`. */
export function foodsApi(db: D1Database): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  const noStore = { 'Cache-Control': 'no-store' };

  app.get('/foods', async (c) => {
    const sub = c.var.session.sub;
    const date = c.req.query('date');
    if (date !== undefined && !DATE_KEY.test(date)) return invalid('date must be YYYY-MM-DD.');
    // `since`: every entry on that day or later (Today's suggestions read the last couple of weeks).
    const since = c.req.query('since');
    if (since !== undefined && !DATE_KEY.test(since)) return invalid('since must be YYYY-MM-DD.');
    const stmt = date
      ? db.prepare(`SELECT ${COLUMNS} FROM foods WHERE user_id = ? AND date = ? ${ORDER}`).bind(sub, date)
      : since
        ? db.prepare(`SELECT ${COLUMNS} FROM foods WHERE user_id = ? AND date >= ? ${ORDER}`).bind(sub, since)
        : db.prepare(`SELECT ${COLUMNS} FROM foods WHERE user_id = ? ${ORDER}`).bind(sub);
    const { results } = await stmt.all<FoodRow>();
    return c.json({ foods: results.map(toFood) }, 200, noStore);
  });

  app.get('/foods/recent', async (c) => {
    const { results } = await db
      .prepare(
        `SELECT ${COLUMNS} FROM (
           SELECT *, ROW_NUMBER() OVER (PARTITION BY lower(trim(name)) ORDER BY created_at DESC) AS rn
           FROM foods WHERE user_id = ?
         ) WHERE rn = 1 ORDER BY created_at DESC LIMIT ${RECENT_LIMIT}`,
      )
      .bind(c.var.session.sub)
      .all<FoodRow>();
    return c.json({ foods: results.map(toFood) }, 200, noStore);
  });

  /** My Foods, alphabetically. */
  app.get('/foods/names', async (c) => {
    const foods = (await myFoods(db, c.var.session.sub)).sort((a, b) => nameKey(a.name).localeCompare(nameKey(b.name)));
    return c.json({ foods }, 200, noStore);
  });

  app.get('/foods/saved', async (c) => {
    const { results } = await db
      .prepare(`SELECT ${SAVED_COLUMNS} FROM saved_foods WHERE user_id = ? ORDER BY lower(trim(name))`)
      .bind(c.var.session.sub)
      .all<SavedFoodRow>();
    return c.json({ foods: results.map(toSaved) }, 200, noStore);
  });

  /** Defines a food, or changes the definition with its name (case and spacing aside). Entries are left alone. */
  app.put('/foods/saved', async (c) => {
    const read = await readJson(c);
    if (read instanceof Response) return read;
    let food: ImportableSavedFood;
    try {
      food = parseSavedFood(read.value, 'Food');
    } catch (err) {
      if (err instanceof InvalidExportFileError) return invalid(err.message);
      throw err;
    }
    if (food.name.length > MAX_FOOD_NAME || (food.servingSize?.length ?? 0) > MAX_FOOD_NAME) {
      return invalid(`name and servingSize must be at most ${MAX_FOOD_NAME} characters.`);
    }
    const { createdAt: _c, updatedAt: _u, ...input } = food;
    const row = await savedFoodUpsert(db, c.var.session.sub, input, new Date().toISOString()).first<SavedFoodRow>();
    return c.json({ food: toSaved(row!) }, 200, noStore);
  });

  app.delete('/foods/saved', async (c) => {
    const name = c.req.query('name')?.trim();
    if (!name) return invalid('name is required.');
    const res = await db
      .prepare('DELETE FROM saved_foods WHERE user_id = ? AND lower(trim(name)) = lower(?)')
      .bind(c.var.session.sub, name)
      .run();
    return res.meta.changes ? c.body(null, 204) : jsonError(404, 'not_found');
  });

  /**
   * Renames a food everywhere: every entry whose name is `from` (case and spacing aside) gets the new name and serving
   * size. Their numbers stay. Its definition, if any, is renamed too. A name I already use merges the two (and of two
   * definitions, the one already under the new name stays).
   */
  app.post('/foods/rename', async (c) => {
    const read = await readJson(c);
    if (read instanceof Response) return read;
    const body = read.value;
    if (!isRecord(body)) return invalid('Expected { from, name, servingSize? }.');
    const from = typeof body.from === 'string' ? body.from.trim() : '';
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const serving = body.servingSize === undefined || body.servingSize === null ? '' : body.servingSize;
    if (!from) return invalid('from must be a food name.');
    if (!name || name.length > MAX_FOOD_NAME) return invalid(`name must be 1–${MAX_FOOD_NAME} characters.`);
    if (typeof serving !== 'string' || serving.trim().length > MAX_FOOD_NAME) return invalid(`servingSize must be at most ${MAX_FOOD_NAME} characters.`);
    const sub = c.var.session.sub;
    const now = new Date().toISOString();
    const servingSize = serving.trim() || null;
    const [entries, merged, renamed] = await db.batch([
      db
        .prepare('UPDATE foods SET name = ?, serving_size = ?, updated_at = ? WHERE user_id = ? AND lower(trim(name)) = lower(?)')
        .bind(name, servingSize, now, sub, from),
      // Merging into a food that has its own definition: that one stays, this one goes.
      db
        .prepare(
          `DELETE FROM saved_foods WHERE user_id = ?1 AND lower(trim(name)) = lower(?2) AND lower(?2) <> lower(?3)
             AND EXISTS (SELECT 1 FROM saved_foods WHERE user_id = ?1 AND lower(trim(name)) = lower(?3))`,
        )
        .bind(sub, from, name),
      db
        .prepare('UPDATE saved_foods SET name = ?, serving_size = ?, updated_at = ? WHERE user_id = ? AND lower(trim(name)) = lower(?)')
        .bind(name, servingSize, now, sub, from),
    ]);
    if (!entries!.meta.changes && !merged!.meta.changes && !renamed!.meta.changes) return jsonError(404, 'not_found');
    return c.json({ updated: entries!.meta.changes }, 200, noStore);
  });

  app.post('/foods', async (c) => {
    const input = await foodFrom(c);
    if (input instanceof Response) return input;
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const row = await foodInsert(db, c.var.session.sub, id, { ...input, eatenAt: toIso(input.eatenAt) }, now).first<FoodRow>();
    return c.json({ food: toFood(row!) }, 201, noStore);
  });

  app.put('/foods/:id', async (c) => {
    const input = await foodFrom(c);
    if (input instanceof Response) return input;
    const row = await db
      .prepare(
        `UPDATE foods SET name = ?, serving_size = ?, quantity = ?, protein = ?, calories = ?, carbs = ?, date = ?, eaten_at = ?,
         updated_at = ? WHERE id = ? AND user_id = ? RETURNING ${COLUMNS}`,
      )
      .bind(input.name, input.servingSize ?? null, input.quantity, input.protein, input.calories, input.carbs, input.date,
        toIso(input.eatenAt), new Date().toISOString(), c.req.param('id'), c.var.session.sub)
      .first<FoodRow>();
    return row ? c.json({ food: toFood(row) }, 200, noStore) : jsonError(404, 'not_found');
  });

  app.delete('/foods/:id', async (c) => {
    const res = await db.prepare('DELETE FROM foods WHERE id = ? AND user_id = ?').bind(c.req.param('id'), c.var.session.sub).run();
    return res.meta.changes ? c.body(null, 204) : jsonError(404, 'not_found');
  });

  app.get('/food-targets', async (c) => {
    const row = await db
      .prepare('SELECT protein, calories, carbs_max FROM food_targets WHERE user_id = ?')
      .bind(c.var.session.sub)
      .first<{ protein: number; calories: number; carbs_max: number | null }>();
    const targets: FoodTargets | null = row
      ? { protein: row.protein, calories: row.calories, ...(row.carbs_max !== null ? { carbsMax: row.carbs_max } : {}) }
      : null;
    return c.json({ targets }, 200, noStore);
  });

  app.put('/food-targets', async (c) => {
    const read = await readJson(c);
    if (read instanceof Response) return read;
    let targets: FoodTargets;
    try {
      targets = parseFoodTargets(read.value);
    } catch (err) {
      if (err instanceof InvalidExportFileError) return invalid(err.message);
      throw err;
    }
    await upsertTargets(db, c.var.session.sub, targets).run();
    return c.json({ targets }, 200, noStore);
  });

  return app;
}

export const upsertTargets = (db: D1Database, userId: string, t: FoodTargets) =>
  db
    .prepare(
      `INSERT INTO food_targets (user_id, protein, calories, carbs_max) VALUES (?, ?, ?, ?)
       ON CONFLICT (user_id) DO UPDATE SET protein = excluded.protein, calories = excluded.calories, carbs_max = excluded.carbs_max`,
    )
    .bind(userId, t.protein, t.calories, t.carbsMax ?? null);
