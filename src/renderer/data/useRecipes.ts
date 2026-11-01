import type { Recipe } from '../../shared/recipes';
import { readOnce } from './client';
import { useDataQuery, type ReadResult } from './useDataQuery';

const NO_PARAMS = {};

/** Every recipe, in list order. */
export function useRecipes(): ReadResult<Recipe[]> {
  return useDataQuery('recipes', NO_PARAMS);
}

/** Every recipe, in list order, read once (outside a component: a menu opening). */
export const readRecipes = () => readOnce('recipes', {});
