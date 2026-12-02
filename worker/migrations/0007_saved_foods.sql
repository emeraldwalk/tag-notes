-- My Foods: a food defined with its numbers, without logging that I ate it. One per name (case and spacing aside, as
-- My Foods groups entries). Logging it copies the numbers into a `foods` row; renaming in My Foods renames both.
CREATE TABLE saved_foods (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL,
  name         TEXT NOT NULL,
  serving_size TEXT,
  protein      REAL NOT NULL,          -- per serving
  calories     REAL NOT NULL,
  carbs        REAL NOT NULL,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE UNIQUE INDEX saved_foods_by_name ON saved_foods (user_id, lower(trim(name)));
