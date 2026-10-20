// The Assistant's recipes in SQLite (0021_recipes.sql): the list in order,
// and the defaults the user removed (not seeded again until Restore
// defaults). docs/recipes.md.

import {
  DEFAULT_RECIPES,
  normalizeRecipe,
  type Recipe,
} from '../../shared/recipes';
import { transaction, type Database } from './database';

/** The whole stored state: what an undo step snapshots and puts back. */
export interface RecipesState {
  recipes: Recipe[];
  /** `builtIn` names of defaults deleted or cleared (Start clean). */
  removed: string[];
}

export interface RecipesRepository {
  /** Every recipe, in list order; the defaults are seeded on the first read. */
  list(): Recipe[];
  state(): RecipesState;
  /** Replaces the list (order included) and the removed defaults in one transaction. */
  replace(state: RecipesState): void;
}

/** Databases whose defaults were seeded by this process. */
const seeded = new WeakSet<Database>();

export function createRecipesRepository(db: Database): RecipesRepository {
  const selectRecipes = db.prepare(
    'SELECT body FROM recipes ORDER BY position',
  );
  const selectRemoved = db.prepare(
    'SELECT built_in FROM recipe_defaults_removed',
  );
  const insertRecipe = db.prepare(
    'INSERT INTO recipes (id, position, built_in, body, updated_at) VALUES (?, ?, ?, ?, ?)',
  );
  const insertRemoved = db.prepare(
    'INSERT OR IGNORE INTO recipe_defaults_removed (built_in) VALUES (?)',
  );

  const read = (): RecipesState => ({
    recipes: (selectRecipes.all() as { body: string }[])
      .map((row) => normalizeRecipe(JSON.parse(row.body)))
      .filter((recipe): recipe is Recipe => recipe !== null),
    removed: (selectRemoved.all() as { built_in: string }[]).map(
      (row) => row.built_in,
    ),
  });

  const replace = ({ recipes, removed }: RecipesState) => {
    transaction(db, () => {
      db.exec('DELETE FROM recipes');
      db.exec('DELETE FROM recipe_defaults_removed');
      recipes.forEach((recipe, index) =>
        insertRecipe.run(
          recipe.id,
          index,
          recipe.builtIn ?? null,
          JSON.stringify(recipe),
          recipe.updatedAt,
        ),
      );
      for (const name of new Set(removed)) insertRemoved.run(name);
    });
  };

  // Defaults neither here nor removed join the end of the list: on the first
  // open, and when a later version ships a new one.
  const seed = () => {
    if (seeded.has(db)) return;
    seeded.add(db);
    const state = read();
    const missing = DEFAULT_RECIPES.filter(
      (recipe) =>
        !state.removed.includes(recipe.builtIn ?? '') &&
        !state.recipes.some(
          (r) => r.id === recipe.id || r.builtIn === recipe.builtIn,
        ),
    );
    if (missing.length === 0) return;
    const now = Date.now();
    replace({
      ...state,
      recipes: [
        ...state.recipes,
        ...missing.map((recipe) => ({ ...recipe, updatedAt: now })),
      ],
    });
  };

  return {
    list() {
      seed();
      return read().recipes;
    },
    state() {
      seed();
      return read();
    },
    replace(state) {
      seed();
      replace(state);
    },
  };
}
