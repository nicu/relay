// Recipe mutations, by registry name: local only (no outbox), undoable by
// restoring the whole stored state (the list and the removed defaults), like
// rule-mutations.ts. Editor autosaves pass `undoable: false`. docs/recipes.md.

import type { MutationName, MutationParams } from '../../shared/data/mutations';
import {
  DEFAULT_RECIPES,
  normalizeRecipe,
  recipeContent,
  type Recipe,
} from '../../shared/recipes';
import type { Database } from '../db/database';
import { createRecipesRepository, type RecipesState } from '../db/recipes';
import type { MutationImpl } from './mutations';
import type { UndoPlan } from './undo';
import { isEqual } from '../../shared/equal';

type RecipeMutationName = Extract<
  MutationName,
  `recipe${string}` | 'recipesImport'
>;

export type RecipeMutations = {
  [M in RecipeMutationName]: MutationImpl<MutationParams<M>>;
};

/** The defaults' `builtIn` names. */
const BUILT_INS = DEFAULT_RECIPES.flatMap((r) =>
  r.builtIn ? [r.builtIn] : [],
);

export function createRecipeMutations(deps: { db: Database }): RecipeMutations {
  const repo = createRecipesRepository(deps.db);

  const plan = (
    label: string,
    done: string,
    next: () => RecipesState | null,
    /** The recipe to open after an undo (one that's back or still there). */
    select?: string,
  ): UndoPlan | null => {
    const target = next();
    if (!target) return null;
    return {
      label,
      done,
      afterUndo: select
        ? { id: 'recipes.edit', params: { id: select } }
        : undefined,
      capture: () => {
        const before = repo.state();
        return () => repo.replace(before);
      },
      apply: () => repo.replace(target),
    };
  };

  const run = (target: RecipesState | null) => {
    if (target) repo.replace(target);
  };

  const named = (ids: string[]) => {
    if (ids.length !== 1) return `${ids.length} recipes`;
    const recipe = repo.list().find((r) => r.id === ids[0]);
    return recipe ? `“${recipe.name}”` : '1 recipe';
  };

  /** Untrusted input as a recipe, stamped now; null when it isn't one. */
  const clean = (value: unknown): Recipe | null => {
    const recipe = normalizeRecipe(value);
    return recipe && { ...recipe, updatedAt: Date.now() };
  };

  const created = ({ recipe }: MutationParams<'recipeCreate'>) => {
    const next = clean(recipe);
    const state = repo.state();
    if (!next || state.recipes.some((r) => r.id === next.id)) return null;
    // A new recipe is the user's own, whatever it says.
    const { builtIn: _builtIn, ...own } = next;
    return { ...state, recipes: [...state.recipes, own] };
  };

  // Update only: a late autosave of a deleted recipe must not bring it back.
  // Which default a recipe is stays as stored.
  const saved = ({ recipe }: MutationParams<'recipeSave'>) => {
    const next = clean(recipe);
    const state = repo.state();
    const index = state.recipes.findIndex((r) => r.id === next?.id);
    if (!next || index < 0) return null;
    const { builtIn: _builtIn, ...rest } = next;
    const builtIn = state.recipes[index].builtIn;
    const recipes = [...state.recipes];
    recipes[index] = { ...rest, ...(builtIn ? { builtIn } : {}) };
    return { ...state, recipes };
  };

  /** Deleting a default remembers it, so it isn't seeded again. */
  const deleted = (ids: string[]) => {
    const state = repo.state();
    const gone = state.recipes.filter((r) => ids.includes(r.id));
    if (gone.length === 0) return null;
    return {
      recipes: state.recipes.filter((r) => !ids.includes(r.id)),
      removed: [
        ...state.removed,
        ...gone.flatMap((r) => (r.builtIn ? [r.builtIn] : [])),
      ],
    };
  };

  const duplicated = (id: string, newId: string) => {
    const state = repo.state();
    const index = state.recipes.findIndex((r) => r.id === id);
    if (index < 0 || state.recipes.some((r) => r.id === newId)) return null;
    const { builtIn: _builtIn, ...rest } = state.recipes[index];
    const copy: Recipe = {
      ...rest,
      id: newId,
      name: `${rest.name} (copy)`,
      updatedAt: Date.now(),
    };
    const recipes = [...state.recipes];
    recipes.splice(index + 1, 0, copy);
    return { ...state, recipes };
  };

  const reordered = (ids: string[]) => {
    const state = repo.state();
    const byId = new Map(state.recipes.map((r) => [r.id, r]));
    const ordered = [...new Set(ids)]
      .map((id) => byId.get(id))
      .filter((r): r is Recipe => !!r);
    // Anything the caller didn't mention keeps its place at the end.
    const rest = state.recipes.filter((r) => !ids.includes(r.id));
    const recipes = [...ordered, ...rest];
    return recipes.some((r, i) => r.id !== state.recipes[i]?.id)
      ? { ...state, recipes }
      : null;
  };

  /** Every default as shipped: changed ones reset in place, missing ones at the end. */
  const restored = () => {
    const state = repo.state();
    const now = Date.now();
    const shipped = new Map(DEFAULT_RECIPES.map((r) => [r.builtIn, r]));
    const recipes = state.recipes.map((recipe) => {
      const original = recipe.builtIn && shipped.get(recipe.builtIn);
      return original && recipeContent(original) !== recipeContent(recipe)
        ? { ...original, updatedAt: now }
        : recipe;
    });
    for (const original of DEFAULT_RECIPES) {
      if (
        !recipes.some(
          (r) => r.builtIn === original.builtIn || r.id === original.id,
        )
      ) {
        recipes.push({ ...original, updatedAt: now });
      }
    }
    const next = { recipes, removed: [] };
    return isEqual(next, state) ? null : next;
  };

  // Every default goes, the user's own stay; none is seeded again.
  const cleared = () => {
    const state = repo.state();
    const recipes = state.recipes.filter((r) => !r.builtIn);
    const removed = [...new Set([...state.removed, ...BUILT_INS])];
    if (
      recipes.length === state.recipes.length &&
      removed.length === state.removed.length
    ) {
      return null;
    }
    return { recipes, removed };
  };

  const imported = ({
    recipes: incoming,
    ids,
  }: MutationParams<'recipesImport'>) => {
    const chosen = incoming
      .map(clean)
      .filter((r): r is Recipe => !!r && (!ids || ids.includes(r.id)));
    if (chosen.length === 0) return null;
    const state = repo.state();
    const recipes = [...state.recipes];
    for (const { builtIn: _builtIn, ...recipe } of chosen) {
      const index = recipes.findIndex((r) => r.id === recipe.id);
      // A replaced default stays that default; anything else is the user's.
      if (index >= 0) {
        const builtIn = recipes[index].builtIn;
        recipes[index] = { ...recipe, ...(builtIn ? { builtIn } : {}) };
      } else {
        recipes.push(recipe);
      }
    }
    return { ...state, recipes };
  };

  const count = (n: number) => `${n} ${n === 1 ? 'recipe' : 'recipes'}`;

  return {
    recipeCreate: {
      run: (params) => run(created(params)),
      undoable: (params) =>
        plan(
          `Add “${params.recipe.name}”`,
          `Added “${params.recipe.name}”`,
          () => created(params),
        ),
    },
    recipeSave: {
      run: (params) => run(saved(params)),
      undoable: (params) =>
        plan(
          `Save “${params.recipe.name}”`,
          `Saved “${params.recipe.name}”`,
          () => saved(params),
          params.recipe.id,
        ),
    },
    recipeDelete: {
      run: ({ ids }) => run(deleted(ids)),
      undoable: ({ ids }) =>
        plan(
          `Delete ${named(ids)}`,
          `Deleted ${named(ids)}`,
          () => deleted(ids),
          ids[0],
        ),
    },
    recipeDuplicate: {
      run: ({ id, newId }) => run(duplicated(id, newId)),
      undoable: ({ id, newId }) =>
        plan(
          `Duplicate ${named([id])}`,
          `Duplicated ${named([id])}`,
          () => duplicated(id, newId),
          id,
        ),
    },
    recipeReorder: {
      run: ({ ids }) => run(reordered(ids)),
      undoable: ({ ids }) =>
        plan('Reorder recipes', 'Reordered recipes', () => reordered(ids)),
    },
    recipeRestoreDefaults: {
      run: () => run(restored()),
      undoable: () =>
        plan('Restore default recipes', 'Restored default recipes', restored),
    },
    recipeStartClean: {
      run: () => run(cleared()),
      undoable: () =>
        plan('Remove default recipes', 'Removed default recipes', cleared),
    },
    recipesImport: {
      run: (params) => run(imported(params)),
      undoable: (params) => {
        const what = count(params.ids?.length ?? params.recipes.length);
        return plan(`Import ${what}`, `Imported ${what}`, () =>
          imported(params),
        );
      },
    },
  };
}
