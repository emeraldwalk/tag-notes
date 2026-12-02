-- A daily carb limit: a ceiling to stay under (not a goal like protein). NULL = no limit set.
ALTER TABLE food_targets ADD COLUMN carbs_max REAL;
