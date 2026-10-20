-- The Assistant's recipes (docs/assistant.md): reusable jobs, local only,
-- exported and imported as JSON like rules. `body` is the recipe as JSON
-- (shared/recipes.ts); `built_in` names the default it came from.
CREATE TABLE recipes (
  id         TEXT PRIMARY KEY,
  position   INTEGER NOT NULL,
  built_in   TEXT,
  body       TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) STRICT;

-- Defaults the user deleted or cleared (Start clean): not seeded again
-- until Restore defaults.
CREATE TABLE recipe_defaults_removed (
  built_in TEXT PRIMARY KEY
) STRICT;
