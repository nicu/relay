import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { COMMANDS, type CommandId } from '../../shared/commands';
import {
  DEFAULT_RECIPES,
  READ_LABELS,
  SCOPE_LABELS,
  blankRecipe,
  newRecipeId,
  targetLabel,
  type Recipe,
  type RecipesImportPreview,
} from '../../shared/recipes';
import { useMutation } from '../data/useMutation';
import { useRecipes } from '../data/useRecipes';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu, useMenuButton } from '../hooks/useContextMenu';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { selectRecipe, useRecipesCursor } from '../hooks/useRecipesCursor';
import { useTokenPx } from '../hooks/useTokenPx';
import { RulesPageLayout } from '../layouts/RulesPageLayout';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';
import {
  ImportChecklistPresenter,
  type ImportChecklistRowView,
} from '../presenters/ImportChecklistPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { RecipeRowPresenter } from '../presenters/RecipeRowPresenter';
import {
  RecipesHeaderPresenter,
  type RecipesFilter,
} from '../presenters/RecipesHeaderPresenter';
import { Loader } from '../primitives';
import { recipeIcon } from '../view/assistantShape';
import {
  VirtualListContainer,
  type VirtualListHandle,
} from './VirtualListContainer';

type Drop = { id: string; at: 'before' | 'after' } | null;

interface ImportState {
  preview: RecipesImportPreview;
  chosen: ReadonlySet<string>;
}

type Confirm = { kind: 'delete'; recipe: Recipe } | { kind: 'startClean' };

/** "Test instructions, Release notes and Description from code". */
const DEFAULT_NAMES = DEFAULT_RECIPES.map((r) => r.name)
  .join(', ')
  .replace(/, ([^,]*)$/, ' and $1');

const matchesFilter = (recipe: Recipe, filter: RecipesFilter) =>
  filter === 'all' || recipe.scope === filter;

/**
 * Assistant › Recipes (page `recipes`): the ordered recipe list with its
 * filter, ⋯ import, export, Restore defaults and Start clean, drag to
 * reorder, and the recipe commands (⌘N, ⌘D, ⌘⌫), like Flow › Rules. The
 * editor is in the right panel (`RecipeEditorContainer`).
 */
export function RecipesPageContainer() {
  const { shortcutFor, acceleratorFor } = usePlatform();
  const recipes = useRecipes();
  const cursor = useRecipesCursor();
  const [filter, setFilter] = usePersistentState<RecipesFilter>(
    'relay.recipes.filter',
    'all',
  );
  const rowHeight = useTokenPx('--rule-row-min-h');
  const openMenu = useContextMenu();
  const add = useMutation('recipeCreate');
  const reorder = useMutation('recipeReorder');
  const duplicate = useMutation('recipeDuplicate');
  const remove = useMutation('recipeDelete');
  const importRecipes = useMutation('recipesImport');
  const restoreDefaults = useMutation('recipeRestoreDefaults');
  const startClean = useMutation('recipeStartClean');

  const [drag, setDrag] = useState<string | null>(null);
  const [drop, setDrop] = useState<Drop>(null);
  const [importing, setImporting] = useState<ImportState | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const recipesMenu = useMenuButton();

  const all = useMemo(() => recipes.data ?? [], [recipes.data]);
  const shown = useMemo(
    () => all.filter((recipe) => matchesFilter(recipe, filter)),
    [all, filter],
  );
  const current = all.find((recipe) => recipe.id === cursor.current);

  // A recipe just created here: selected before the list has it.
  const pendingNew = useRef<string | null>(null);
  const listRef = useRef<VirtualListHandle>(null);

  // Start on the first recipe, and move on when the open one is gone.
  useEffect(() => {
    const known = all.some((r) => r.id === cursor.current);
    if (known && pendingNew.current === cursor.current) {
      pendingNew.current = null;
      const index = shown.findIndex((r) => r.id === cursor.current);
      if (index >= 0) listRef.current?.moveTo(index, 'select');
    }
    if (shown.length === 0 || recipes.status !== 'ready') return;
    if (cursor.current && pendingNew.current === cursor.current) return;
    if (!cursor.current || !known) selectRecipe(shown[0].id);
  }, [cursor.current, all, shown, recipes.status]);

  usePaletteContext(
    current
      ? { kinds: ['recipe'], count: 1, title: current.name, issueKeys: [] }
      : null,
  );

  // ── Commands ─────────────────────────────────────────────────────────
  const create = (recipe: Recipe) => {
    void add.run({ recipe });
    if (!matchesFilter(recipe, filter)) setFilter('all');
    pendingNew.current = recipe.id;
    selectRecipe(recipe.id, true);
  };

  const duplicateRecipe = (recipe: Recipe | undefined) => {
    if (!recipe) return;
    const newId = newRecipeId();
    void duplicate.run({ id: recipe.id, newId });
    pendingNew.current = newId;
    selectRecipe(newId);
  };

  const askDelete = (recipe: Recipe | undefined) => {
    if (recipe) setConfirm({ kind: 'delete', recipe });
  };

  const deleteNow = (recipe: Recipe) => {
    setConfirm(null);
    const index = shown.findIndex((r) => r.id === recipe.id);
    const next = shown[index + 1] ?? shown[index - 1];
    void remove.run({ ids: [recipe.id] });
    selectRecipe(next ? next.id : null);
  };

  const startImport = async () => {
    const preview = await runCommand('recipes.readImport', undefined);
    if (!preview) return;
    setImporting({
      preview,
      chosen: new Set(
        preview.entries
          .filter((entry) => entry.state !== 'unchanged')
          .map((entry) => entry.recipe.id),
      ),
    });
  };

  const applyImport = () => {
    if (!importing) return;
    const ids = importing.preview.entries
      .filter(
        (entry) =>
          entry.state !== 'unchanged' && importing.chosen.has(entry.recipe.id),
      )
      .map((entry) => entry.recipe.id);
    void importRecipes.run({
      recipes: importing.preview.entries.map((entry) => entry.recipe),
      ids,
    });
    setImporting(null);
  };

  useCommandHandler('recipes.new', () => create(blankRecipe()));
  useCommandHandler('recipes.import', () => void startImport());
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
  const entry = (id: CommandId, label = COMMANDS[id].title) => ({
    label,
    accelerator: acceleratorFor(id),
    run: () => void runCommand(id, undefined as never),
  });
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

  // ── Drag to reorder (the full order goes to main) ────────────────────
  const dragHandlers = (recipe: Recipe) => ({
    onDragStart: (event: DragEvent<HTMLDivElement>) => {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', recipe.id);
      setDrag(recipe.id);
    },
    onDragOver: (event: DragEvent<HTMLDivElement>) => {
      if (!drag || drag === recipe.id) return;
      event.preventDefault();
      const rect = event.currentTarget.getBoundingClientRect();
      const at =
        event.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
      if (drop?.id !== recipe.id || drop.at !== at) {
        setDrop({ id: recipe.id, at });
      }
    },
    onDragLeave: () => {
      if (drop?.id === recipe.id) setDrop(null);
    },
    onDrop: (event: DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      if (drag && drop) {
        const ids = all.map((r) => r.id).filter((id) => id !== drag);
        const target = ids.indexOf(drop.id);
        ids.splice(drop.at === 'before' ? target : target + 1, 0, drag);
        void reorder.run({ ids });
      }
      setDrag(null);
      setDrop(null);
    },
    onDragEnd: () => {
      setDrag(null);
      setDrop(null);
    },
  });

  // ── Render ───────────────────────────────────────────────────────────
  const header = (
    <RecipesHeaderPresenter
      count={all.length}
      filter={filter}
      onFilterChange={setFilter}
      onNewRecipe={() => void runCommand('recipes.new', undefined)}
      newRecipeShortcut={shortcutFor('recipes.new')}
      menuOpen={recipesMenu.open}
      menuButtonRef={recipesMenu.buttonRef}
      onOpenMenu={openRecipesMenu}
    />
  );

  const phase = useLoaderVisible(recipes.status === 'loading');
  let list;
  if (phase !== 'content') {
    list = phase === 'loader' && <Loader size="page" label="Loading recipes" />;
  } else if (recipes.status === 'error' && !recipes.data) {
    list = (
      <MessagePresenter
        title="Couldn’t load recipes"
        detail={recipes.error}
        tone="error"
      />
    );
  } else {
    list = (
      <VirtualListContainer<Recipe>
        handleRef={listRef}
        items={shown}
        getKey={(recipe) => recipe.id}
        estimateSize={() => rowHeight}
        measure
        vimKeys
        multiple={false}
        label="Recipes"
        getLabel={(recipe) => recipe.name}
        selection={
          cursor.current ? new Set([cursor.current]) : new Set<string>()
        }
        onSelectionChange={(next) => {
          const id = [...next][0];
          if (id) selectRecipe(id);
        }}
        onActivate={(ids) => ids[0] && selectRecipe(ids[0], true)}
        onItemContextMenu={(recipe, at) => rowMenu(recipe, at)}
        onKeyDown={(event, navigation) => {
          const recipe = shown[navigation.focusedIndex];
          if (!recipe || event.metaKey || event.ctrlKey || event.altKey) {
            return false;
          }
          if (event.key === 'Enter') {
            event.preventDefault();
            selectRecipe(recipe.id, true);
            return true;
          }
          return false;
        }}
        empty={
          <MessagePresenter
            title={all.length === 0 ? 'No recipes yet' : 'No recipes here'}
            detail={
              all.length === 0
                ? 'Create a recipe with New recipe, import some, or put the defaults back.'
                : 'Pick another filter to see the rest.'
            }
            action={
              all.length === 0
                ? {
                    label: 'Restore defaults',
                    onClick: () =>
                      void runCommand('recipes.restoreDefaults', undefined),
                  }
                : undefined
            }
          />
        }
        renderItem={(recipe, state) => (
          <RecipeRowPresenter
            name={recipe.name}
            icon={recipeIcon(recipe.icon)}
            reads={
              recipe.reads.map((read) => READ_LABELS[read]).join(', ') ||
              'Its instructions only'
            }
            target={targetLabel(recipe.target)}
            scope={SCOPE_LABELS[recipe.scope]}
            builtIn={!!recipe.builtIn}
            selected={state.selected}
            focused={state.focused}
            dragging={drag === recipe.id}
            drop={drop?.id === recipe.id ? drop.at : null}
            {...dragHandlers(recipe)}
          />
        )}
      />
    );
  }

  const importRows: ImportChecklistRowView[] =
    importing?.preview.entries.map((entry) => ({
      id: entry.recipe.id,
      name: entry.recipe.name,
      state: entry.state,
      checked: importing.chosen.has(entry.recipe.id),
    })) ?? [];

  const overlay = (
    <>
      {importing && (
        <ImportChecklistPresenter
          title="Import recipes"
          fileName={importing.preview.fileName}
          noun={['recipe', 'recipes']}
          rows={importRows}
          onToggle={(id) =>
            setImporting((state) => {
              if (!state) return state;
              const chosen = new Set(state.chosen);
              if (chosen.has(id)) chosen.delete(id);
              else chosen.add(id);
              return { ...state, chosen };
            })
          }
          onApply={applyImport}
          onCancel={() => setImporting(null)}
        />
      )}
      {confirm?.kind === 'delete' && (
        <ConfirmPresenter
          title="Delete recipe?"
          detail={
            confirm.recipe.builtIn
              ? `“${confirm.recipe.name}” leaves the list. Restore defaults brings it back.`
              : `“${confirm.recipe.name}” leaves the list. Its past conversations stay.`
          }
          confirmLabel="Delete"
          onConfirm={() => deleteNow(confirm.recipe)}
          onCancel={() => setConfirm(null)}
        />
      )}
      {confirm?.kind === 'startClean' && (
        <ConfirmPresenter
          title="Remove the default recipes?"
          detail={`${DEFAULT_NAMES} leave the list, edited or not. Your own recipes stay. Restore defaults brings them back.`}
          confirmLabel="Remove defaults"
          onConfirm={() => {
            setConfirm(null);
            void startClean.run({});
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  );

  return (
    <RulesPageLayout
      header={header}
      list={list}
      footer={null}
      overlay={overlay}
    />
  );
}
