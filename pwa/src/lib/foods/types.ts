export interface FoodEntry {
  id: string; // generated, e.g. crypto.randomUUID()
  name: string;
  servingSize?: string; // free-text description, e.g. "1 cup" or "100g"
  quantity: number;
  protein: number; // per single unit of quantity
  calories: number; // per single unit of quantity
  carbs: number; // per single unit of quantity
  date: string; // YYYY-MM-DD, local date the entry counts towards (daily totals)
  eatenAt?: string; // UTC ISO 8601, when it was eaten (for glucose); absent = unknown
  createdAt: string; // ISO 8601
}

/** A food entry read from an export file; missing `id`/`createdAt` are generated on import. */
export interface ImportableFoodEntry {
  id?: string;
  name: string;
  servingSize?: string; // free text, e.g. "1 cup"
  quantity: number;
  protein: number;
  calories: number;
  carbs: number;
  date: string; // YYYY-MM-DD
  eatenAt?: string; // ISO 8601 with a zone; absent in files from before plan 8
  createdAt?: string;
}

export interface FoodTargets {
  protein: number;
  calories: number;
  /** A ceiling to stay under (grams a day), not a goal; absent = none set. */
  carbsMax?: number;
}

/** What `POST /api/foods` and `PUT /api/foods/:id` take. */
export type FoodInput = Omit<FoodEntry, 'id' | 'createdAt'>;

/**
 * A food in My Foods: one per name (case and spacing aside), from what I've logged and what I've defined there.
 * Its name, serving size and numbers (per serving) are the newer of its latest entry and its definition.
 */
export interface MyFood {
  name: string;
  servingSize?: string;
  protein: number;
  calories: number;
  carbs: number;
  /** How many logged entries have this name. */
  entries: number;
  /** Defined in My Foods, so it stays (with its numbers) without any entries. */
  saved: boolean;
  /** UTC ISO: when it was last logged or defined. */
  lastAt: string;
}

/** A food defined in My Foods without logging it: what `PUT /api/foods/saved` takes. */
export interface SavedFoodInput {
  name: string;
  servingSize?: string;
  protein: number;
  calories: number;
  carbs: number;
}

export interface SavedFood extends SavedFoodInput {
  id: string;
  createdAt: string; // UTC ISO
  updatedAt: string;
}

/** A saved food read from an export file. */
export type ImportableSavedFood = SavedFoodInput & { createdAt?: string; updatedAt?: string };

export interface FoodStore {
  list(): Promise<FoodEntry[]>;
  listByDate(date: string): Promise<FoodEntry[]>;
  /** Every entry on `date` (YYYY-MM-DD) or later, newest first. */
  listSince(date: string): Promise<FoodEntry[]>;
  create(entry: FoodInput): Promise<FoodEntry>;
  update(id: string, entry: FoodInput): Promise<FoodEntry>;
  remove(id: string): Promise<void>;
  /** Most recently logged entry for each distinct food name, newest first. */
  listRecentDistinct(): Promise<FoodEntry[]>;
  /** My Foods: every food I've logged or defined, once, alphabetically. */
  listMine(): Promise<MyFood[]>;
  /** Defines a food (or changes its definition), without logging it. */
  define(food: SavedFoodInput): Promise<SavedFood>;
  /** Removes a food's definition; its logged entries stay. */
  forget(name: string): Promise<void>;
  /** Every definition, for Export All. */
  listSaved(): Promise<SavedFood[]>;
  /** Renames a food on every entry that has its name; resolves with how many changed. */
  rename(from: string, name: string, servingSize: string): Promise<number>;
}
