import { beforeEach, describe, expect, it } from 'vitest';
import { clearData, Jar, send, sendJson, signIn, useHarness } from './harness';

const h = useHarness();
type Food = Record<string, unknown> & { id: string };

beforeEach(clearData);

const oats = { name: 'Oats', servingSize: '1 cup', quantity: 1.5, protein: 5, calories: 150, carbs: 27, date: '2026-11-24', eatenAt: '2026-11-24T14:00:00.000Z' };

const create = async (jar: Jar, body: Record<string, unknown>) => {
  const res = await sendJson(h, jar, 'POST', '/api/foods', body);
  expect(res.status).toBe(201);
  return ((await res.json()) as { food: Food }).food;
};
const list = async (jar: Jar, path = '/api/foods') => ((await (await send(h, jar, path)).json()) as { foods: Food[] }).foods;

describe('foods API signed out', () => {
  it('401s every route', async () => {
    const jar = new Jar();
    for (const [method, path] of [['GET', '/api/foods'], ['GET', '/api/foods/recent'], ['GET', '/api/foods/names'], ['POST', '/api/foods/rename'], ['GET', '/api/foods/saved'], ['PUT', '/api/foods/saved'], ['DELETE', '/api/foods/saved?name=x'], ['POST', '/api/foods'], ['PUT', '/api/foods/x'], ['DELETE', '/api/foods/x'], ['GET', '/api/food-targets'], ['PUT', '/api/food-targets'], ['POST', '/api/import']] as const) {
      expect((await sendJson(h, jar, method, path, method === 'GET' || method === 'DELETE' ? undefined : {})).status, `${method} ${path}`).toBe(401);
    }
  });
});

describe('foods API signed in', () => {
  it('creates, reads by date, updates and deletes', async () => {
    const jar = await signIn(h, new Jar());
    const food = await create(jar, { ...oats, id: 'ignored', createdAt: '2000-01-01T00:00:00Z' });
    expect(food).toMatchObject(oats);
    expect(food.id).not.toBe('ignored');
    expect(food.createdAt).not.toBe('2000-01-01T00:00:00Z');

    const noTime = await create(jar, { name: 'Tea', quantity: 1, protein: 0, calories: 2, carbs: 0, date: '2026-11-23' });
    expect(noTime).not.toHaveProperty('eatenAt');
    expect(noTime).not.toHaveProperty('servingSize');

    expect((await list(jar, '/api/foods?date=2026-11-24')).map((f) => f.id)).toEqual([food.id]);
    expect((await list(jar)).map((f) => f.id).sort()).toEqual([food.id, noTime.id].sort());
    expect((await list(jar, '/api/foods?since=2026-11-24')).map((f) => f.id)).toEqual([food.id]);
    expect((await list(jar, '/api/foods?since=2026-11-23')).map((f) => f.id).sort()).toEqual([food.id, noTime.id].sort());

    const res = await sendJson(h, jar, 'PUT', `/api/foods/${food.id}`, { ...oats, quantity: 2, eatenAt: '2026-11-24T09:30:00-06:00' });
    expect(res.status).toBe(200);
    const updated = ((await res.json()) as { food: Food }).food;
    expect(updated).toMatchObject({ id: food.id, quantity: 2, eatenAt: '2026-11-24T15:30:00.000Z', createdAt: food.createdAt });

    // Clearing the time (unknown) is allowed.
    const cleared = ((await (await sendJson(h, jar, 'PUT', `/api/foods/${food.id}`, { ...oats, eatenAt: null })).json()) as { food: Food }).food;
    expect(cleared).not.toHaveProperty('eatenAt');

    expect((await sendJson(h, jar, 'DELETE', `/api/foods/${food.id}`)).status).toBe(204);
    expect((await sendJson(h, jar, 'DELETE', `/api/foods/${food.id}`)).status).toBe(404);
    expect((await sendJson(h, jar, 'PUT', `/api/foods/${food.id}`, oats)).status).toBe(404);
  });

  it('orders newest first by eatenAt, then createdAt', async () => {
    const jar = await signIn(h, new Jar());
    const late = await create(jar, { ...oats, name: 'Late', eatenAt: '2026-11-24T20:00:00Z' });
    const early = await create(jar, { ...oats, name: 'Early', eatenAt: '2026-11-24T08:00:00Z' });
    expect((await list(jar)).map((f) => f.id)).toEqual([late.id, early.id]);
  });

  it('lists the newest entry per distinct food name', async () => {
    const jar = await signIn(h, new Jar());
    await create(jar, { ...oats, name: 'Oats', protein: 1 });
    await new Promise((r) => setTimeout(r, 5));
    await create(jar, { ...oats, name: 'Banana' });
    await new Promise((r) => setTimeout(r, 5));
    const newest = await create(jar, { ...oats, name: ' oats ', protein: 9 });
    const recent = await list(jar, '/api/foods/recent');
    expect(recent.map((f) => f.name)).toEqual([' oats ', 'Banana']);
    expect(recent[0]!.id).toBe(newest.id);
  });

  it('validates bodies and the date query', async () => {
    const jar = await signIn(h, new Jar());
    for (const body of [
      { ...oats, name: '' },
      { ...oats, protein: -1 },
      { ...oats, quantity: '1' },
      { ...oats, date: '11/24/2026' },
      { ...oats, eatenAt: '2026-11-24T14:00:00' },
      { ...oats, eatenAt: 'noon' },
      { ...oats, servingSize: 3 },
      [],
    ]) {
      const res = await sendJson(h, jar, 'POST', '/api/foods', body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(await res.json()).toMatchObject({ error: 'invalid', detail: expect.any(String) });
    }
    expect((await send(h, jar, '/api/foods?date=yesterday')).status).toBe(400);
    expect((await send(h, jar, '/api/foods?since=yesterday')).status).toBe(400);
    expect((await sendJson(h, jar, 'POST', '/api/foods', { ...oats, name: 'x'.repeat(70 * 1024) })).status).toBe(413);
  });

  it('keeps food targets per user', async () => {
    const jar = await signIn(h, new Jar());
    expect(await (await send(h, jar, '/api/food-targets')).json()).toEqual({ targets: null });
    const put = await sendJson(h, jar, 'PUT', '/api/food-targets', { protein: 140, calories: 1900 });
    expect(await put.json()).toEqual({ targets: { protein: 140, calories: 1900 } });
    expect(await (await send(h, jar, '/api/food-targets')).json()).toEqual({ targets: { protein: 140, calories: 1900 } });
    expect((await sendJson(h, jar, 'PUT', '/api/food-targets', { protein: -1, calories: 1 })).status).toBe(400);
    const withMax = await sendJson(h, jar, 'PUT', '/api/food-targets', { protein: 140, calories: 1900, carbsMax: 20 });
    expect(await withMax.json()).toEqual({ targets: { protein: 140, calories: 1900, carbsMax: 20 } });
    expect(await (await send(h, jar, '/api/food-targets')).json()).toEqual({ targets: { protein: 140, calories: 1900, carbsMax: 20 } });
    expect((await sendJson(h, jar, 'PUT', '/api/food-targets', { protein: 1, calories: 1, carbsMax: -5 })).status).toBe(400);
    await sendJson(h, jar, 'PUT', '/api/food-targets', { protein: 140, calories: 1900 });
    expect(await (await send(h, jar, '/api/food-targets')).json()).toEqual({ targets: { protein: 140, calories: 1900 } });

    const other = await signIn(h, new Jar(), 'sub-other');
    expect(await (await send(h, other, '/api/food-targets')).json()).toEqual({ targets: null });
  });
});

describe('My Foods', () => {
  it('lists each food once with its latest serving size and entry count, alphabetically', async () => {
    const jar = await signIn(h, new Jar());
    await create(jar, { ...oats, servingSize: '1/2 cup' });
    await create(jar, { ...oats, name: ' oats ' });
    await create(jar, { ...oats, name: 'Heavy cream (1 tbsp)', servingSize: undefined });
    expect(await list(jar, '/api/foods/names')).toEqual([
      { name: 'Heavy cream (1 tbsp)', protein: 5, calories: 150, carbs: 27, entries: 1, saved: false, lastAt: expect.any(String) },
      { name: ' oats ', servingSize: '1 cup', protein: 5, calories: 150, carbs: 27, entries: 2, saved: false, lastAt: expect.any(String) },
    ]);
  });

  it('defines a food without logging it, once per name, and forgets it', async () => {
    const jar = await signIn(h, new Jar());
    const put = (body: Record<string, unknown>) => sendJson(h, jar, 'PUT', '/api/foods/saved', body);
    expect((await put({ name: ' ', protein: 1, calories: 1, carbs: 1 })).status).toBe(400);
    expect((await put({ name: 'Tofu', protein: -1, calories: 1, carbs: 1 })).status).toBe(400);
    const first = await put({ name: ' Tofu ', servingSize: ' 100g ', protein: 8, calories: 76, carbs: 2 });
    expect(first.status).toBe(200);
    const tofu = ((await first.json()) as { food: Food }).food;
    expect(tofu).toMatchObject({ name: 'Tofu', servingSize: '100g', protein: 8, calories: 76, carbs: 2 });

    // The same name, case aside, changes that definition.
    const again = ((await (await put({ name: 'tofu', protein: 9, calories: 80, carbs: 2 })).json()) as { food: Food }).food;
    expect(again).toMatchObject({ id: tofu.id, name: 'tofu', protein: 9 });
    expect(again).not.toHaveProperty('servingSize');
    expect(await list(jar, '/api/foods')).toEqual([]);
    expect(await list(jar, '/api/foods/names')).toEqual([
      { name: 'tofu', protein: 9, calories: 80, carbs: 2, entries: 0, saved: true, lastAt: again.updatedAt },
    ]);
    expect((await list(jar, '/api/foods/saved')).map((f) => f.id)).toEqual([tofu.id]);

    const other = await signIn(h, new Jar(), 'sub-other');
    expect(await list(other, '/api/foods/names')).toEqual([]);
    expect((await send(h, other, '/api/foods/saved?name=tofu', { method: 'DELETE' })).status).toBe(404);

    expect((await send(h, jar, '/api/foods/saved?name=TOFU', { method: 'DELETE' })).status).toBe(204);
    expect(await list(jar, '/api/foods/names')).toEqual([]);
  });

  it('takes a food from whichever is newer, its latest entry or its definition', async () => {
    const jar = await signIn(h, new Jar());
    await create(jar, { ...oats, protein: 5 });
    await sendJson(h, jar, 'PUT', '/api/foods/saved', { name: 'Oats', servingSize: '1/2 cup', protein: 6, calories: 75, carbs: 13 });
    expect(await list(jar, '/api/foods/names')).toEqual([expect.objectContaining({ servingSize: '1/2 cup', protein: 6, entries: 1, saved: true })]);
    await create(jar, { ...oats, protein: 7 });
    expect(await list(jar, '/api/foods/names')).toEqual([expect.objectContaining({ servingSize: '1 cup', protein: 7, entries: 2, saved: true })]);
  });

  it('renames a definition with its entries, and merges into a food with its own', async () => {
    const jar = await signIn(h, new Jar());
    const rename = (body: Record<string, unknown>) => sendJson(h, jar, 'POST', '/api/foods/rename', body);
    await sendJson(h, jar, 'PUT', '/api/foods/saved', { name: 'Tofu (100g)', protein: 8, calories: 76, carbs: 2 });
    expect(await (await rename({ from: 'tofu (100g)', name: 'Tofu', servingSize: '100g' })).json()).toEqual({ updated: 0 });
    expect(await list(jar, '/api/foods/names')).toEqual([expect.objectContaining({ name: 'Tofu', servingSize: '100g', saved: true })]);

    await sendJson(h, jar, 'PUT', '/api/foods/saved', { name: 'Firm tofu', protein: 10, calories: 90, carbs: 2 });
    expect((await rename({ from: 'Firm tofu', name: 'tofu' })).status).toBe(200);
    expect((await list(jar, '/api/foods/saved')).map((f) => [f.name, f.protein])).toEqual([['Tofu', 8]]);
  });

  it('renames a food and sets its serving size on every entry with that name, keeping their numbers', async () => {
    const jar = await signIn(h, new Jar());
    await create(jar, { ...oats, name: 'Heavy cream (1 tbsp)', servingSize: undefined, calories: 51 });
    await create(jar, { ...oats, name: 'heavy cream (1 tbsp) ', servingSize: undefined, calories: 102, quantity: 2 });
    await create(jar, oats);
    const other = await signIn(h, new Jar(), 'sub-other');
    await create(other, { ...oats, name: 'Heavy cream (1 tbsp)' });

    expect((await sendJson(h, jar, 'POST', '/api/foods/rename', { from: 'Heavy cream (1 tbsp)', name: ' ' })).status).toBe(400);
    expect((await sendJson(h, jar, 'POST', '/api/foods/rename', { from: 'Nope', name: 'X' })).status).toBe(404);
    const res = await sendJson(h, jar, 'POST', '/api/foods/rename', { from: 'Heavy cream (1 tbsp)', name: 'Heavy cream', servingSize: ' 1 tbsp ' });
    expect(await res.json()).toEqual({ updated: 2 });

    const mine = await list(jar);
    expect(mine.filter((f) => f.name === 'Heavy cream').map((f) => [f.servingSize, f.calories, f.quantity])).toEqual(
      expect.arrayContaining([['1 tbsp', 51, 1.5], ['1 tbsp', 102, 2]]),
    );
    expect(mine.find((f) => f.name === 'Oats')).toMatchObject({ servingSize: '1 cup' });
    expect((await list(other))[0]).toMatchObject({ name: 'Heavy cream (1 tbsp)' });
  });
});

describe('foods between users', () => {
  it("can't read, change or delete another user's entries", async () => {
    const mine = await signIn(h, new Jar());
    const food = await create(mine, oats);
    const other = await signIn(h, new Jar(), 'sub-other');
    expect(await list(other)).toEqual([]);
    expect(await list(other, '/api/foods/recent')).toEqual([]);
    expect(await list(other, '/api/foods?date=2026-11-24')).toEqual([]);
    expect((await sendJson(h, other, 'PUT', `/api/foods/${food.id}`, { ...oats, name: 'Hijacked' })).status).toBe(404);
    expect((await sendJson(h, other, 'DELETE', `/api/foods/${food.id}`)).status).toBe(404);
    expect((await list(mine))[0]).toMatchObject({ id: food.id, name: 'Oats' });
  });
});
