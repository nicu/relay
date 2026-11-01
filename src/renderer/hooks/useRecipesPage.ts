import { useMemo, useState, type KeyboardEvent } from 'react';
import { nextAfter } from '../../shared/list-page';
import {
  matchesRecipesFilter,
  type RecipesFilter,
} from '../../shared/recipe-edit';
import { blankRecipe, newRecipeId, type Recipe } from '../../shared/recipes';
import { useMutation } from '../data/useMutation';
import { useRecipes } from '../data/useRecipes';
import { useCommandEntry } from './useCommandEntry';
import { runCommand, useCommandHandler } from './useCommands';
import { useContextMenu, useMenuButton } from './useContextMenu';
import { useDragReorder } from './useDragReorder';
import { useImportChecklist } from './useImportChecklist';
import { useListPageCursor } from './useListPageCursor';
import { usePaletteContext } from './usePaletteContext';
import { usePersistentState } from './usePersistentState';
import { usePlatform } from './usePlatform';
import { selectRecipe, useRecipesCursor } from './useRecipesCursor';

type Confirm = { kind: 'delete'; recipe: Recipe } | { kind: 'startClean' };

/**
 * The Recipes page's state and handlers, like `useRulesPage`: the filtered
 * list, the recipe commands (⌘N, ⌘D, ⌘⌫), import, export, Restore defaults
 * and Start clean, drag to reorder.
 */
export function useRecipesPage() {
  const { acceleratorFor } = usePlatform();
  const entry = useCommandEntry();
  const recipes = useRecipes();
  const cursor = useRecipesCursor();
  const [filter, setFilter] = usePersistentState<RecipesFilter>(
    'relay.recipes.filter',
    'all',
  );
  const openMenu = useContextMenu();
  const add = useMutation('recipeCreate');
  const reorder = useMutation('recipeReorder');
  const duplicate = useMutation('recipeDuplicate');
  const remove = useMutation('recipeDelete');
  const importRecipes = useMutation('recipesImport');
  const restoreDefaults = useMutation('recipeRestoreDefaults');
  const startClean = useMutation('recipeStartClean');

  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const recipesMenu = useMenuButton();

  const all = useMemo(() => recipes.data ?? [], [recipes.data]);
  const shown = useMemo(
    () => all.filter((recipe) => matchesRecipesFilter(recipe, filter)),
    [all, filter],
  );
  const current = all.find((recipe) => recipe.id === cursor.current);

  const { listRef, markNew } = useListPageCursor({
    all,
    shown,
    idOf: (recipe: Recipe) => recipe.id,
    rowIndex: (id) => shown.findIndex((r) => r.id === id),
    current: cursor.current,
    status: recipes.status,
    select: selectRecipe,
  });

  usePaletteContext(
    current
      ? { kinds: ['recipe'], count: 1, title: current.name, issueKeys: [] }
      : null,
  );

  // ── Commands ─────────────────────────────────────────────────────────
  const create = (recipe: Recipe) => {
    void add.run({ recipe });
    if (!matchesRecipesFilter(recipe, filter)) setFilter('all');
    markNew(recipe.id);
    selectRecipe(recipe.id, true);
  };

  const duplicateRecipe = (recipe: Recipe | undefined) => {
    if (!recipe) return;
    const newId = newRecipeId();
    void duplicate.run({ id: recipe.id, newId });
    markNew(newId);
    selectRecipe(newId);
  };

  const askDelete = (recipe: Recipe | undefined) => {
    if (recipe) setConfirm({ kind: 'delete', recipe });
  };

  const deleteNow = (recipe: Recipe) => {
    setConfirm(null);
    const next = nextAfter(shown, (r) => r.id, recipe.id);
    void remove.run({ ids: [recipe.id] });
    selectRecipe(next ? next.id : null);
  };

  const importing = useImportChecklist(
    () => runCommand('recipes.readImport', undefined),
    (e) => e.recipe.id,
  );

  const applyImport = () => {
    if (!importing.state) return;
    const { preview, chosen } = importing.state;
    const ids = preview.entries
      .filter((e) => e.state !== 'unchanged' && chosen.has(e.recipe.id))
      .map((e) => e.recipe.id);
    void importRecipes.run({
      recipes: preview.entries.map((e) => e.recipe),
      ids,
    });
    importing.close();
  };

  useCommandHandler('recipes.new', () => create(blankRecipe()));
  useCommandHandler('recipes.import', () => void importing.start());
  useCommandHandler('recipes.duplicate', () => duplicateRecipe(current));
  useCommandHandler('recipes.delete', () => askDelete(current));
  useCommandHandler('recipes.exportSelected', () => {
    if (current) void runCommand('recipes.export', { ids: [current.id] });
  });
  useCommandHandler('recipes.restoreDefaults', () => {
    void restoreDefaults.run({});
  });
  useCommandHandler('recipes.startClean', () =>
    setConfirm({ kind: 'startClean' }),
  );

  // The header's Recipes menu: what acts on all of them.
  const openRecipesMenu = () =>
    void recipesMenu.show([
      entry('recipes.import'),
      {
        label: 'Export',
        submenu: () => [
          entry('recipes.export', 'All Recipes…'),
          {
            ...entry('recipes.exportSelected', 'This Recipe…'),
            enabled: !!current,
          },
        ],
        run: () => {},
      },
      { separator: true },
      entry('recipes.restoreDefaults'),
      entry('recipes.startClean', 'Start Clean…'),
    ]);

  const rowMenu = (recipe: Recipe, at?: { x: number; y: number }) => {
    selectRecipe(recipe.id);
    void openMenu(
      [
        { header: recipe.name },
        {
          label: 'Duplicate',
          accelerator: acceleratorFor('recipes.duplicate'),
          run: () => duplicateRecipe(recipe),
        },
        {
          label: 'Export…',
          run: () => void runCommand('recipes.export', { ids: [recipe.id] }),
        },
        { separator: true },
        {
          label: 'Delete',
          accelerator: acceleratorFor('recipes.delete'),
          run: () => askDelete(recipe),
        },
      ],
      at,
    );
  };

  /** ↵ on the row under the cursor; true when it took the key. */
  const rowKey = (event: KeyboardEvent, focusedIndex: number) => {
    const recipe = shown[focusedIndex];
    if (!recipe || event.metaKey || event.ctrlKey || event.altKey) return false;
    if (event.key === 'Enter') {
      event.preventDefault();
      selectRecipe(recipe.id, true);
      return true;
    }
    return false;
  };

  // The full order goes to main.
  const reorderable = useDragReorder(
    all.map((recipe) => recipe.id),
    (ids) => void reorder.run({ ids }),
  );

  return {
    recipes,
    all,
    shown,
    filter,
    setFilter,
    openId: cursor.current,
    listRef,
    recipesMenu,
    openRecipesMenu,
    rowMenu,
    rowKey,
    rowProps: reorderable.rowProps,
    importing,
    applyImport,
    confirm,
    deleteNow,
    confirmStartClean: () => {
      setConfirm(null);
      void startClean.run({});
    },
    cancelConfirm: () => setConfirm(null),
  };
}

export type RecipesPage = ReturnType<typeof useRecipesPage>;
