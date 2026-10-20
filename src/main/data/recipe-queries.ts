// Recipe reads (query `recipes`): every recipe in list order, from the
// `recipes` table (0021_recipes.sql), the defaults seeded on the first read.
// Local only, so `syncedAt` is null. docs/recipes.md.

import { createRecipesRepository } from '../db/recipes';
import type { Database } from '../db/database';
import type { Queries } from './queries';

export type RecipeQueries = Pick<Queries, 'recipes'>;

export function createRecipeQueries(deps: { db: Database }): RecipeQueries {
  const repo = createRecipesRepository(deps.db);
  return {
    recipes: () => ({ data: repo.list(), syncedAt: null }),
  };
}
