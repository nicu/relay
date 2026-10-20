import type { Recipe } from '../../shared/recipes';
import { useDataQuery, type ReadResult } from './useDataQuery';

const NO_PARAMS = {};

/** Every recipe, in list order. */
export function useRecipes(): ReadResult<Recipe[]> {
  return useDataQuery('recipes', NO_PARAMS);
}

/** Every recipe, in list order, read once (outside a component: a menu opening). */
export async function readRecipes(): Promise<Recipe[]> {
  const snapshot = await window.relay.data.read('recipes', NO_PARAMS);
  return snapshot.data ?? [];
}
