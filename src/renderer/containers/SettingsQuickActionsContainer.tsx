import {
  blankRecipe,
  quickActionRows,
  type QuickActionPref,
} from '../../shared/recipes';
import type { Preferences } from '../../shared/settings';
import { useMutation } from '../data/useMutation';
import { useRecipes } from '../data/useRecipes';
import { runCommand } from '../hooks/useCommands';
import { useDragReorder } from '../hooks/useDragReorder';
import { SettingsQuickActionsPresenter } from '../presenters/SettingsQuickActionsPresenter';

const NEEDS_CODE = 'needs code';

/**
 * Settings › Assistant › Quick actions: the issue recipes as a checklist
 * (the shipped defaults ticked until the user changes it), ticked and dragged into `quickActions` through
 * `settings.set`. "+ Custom prompt…" makes a recipe, ticks it and opens it
 * in the Recipes editor.
 */
export function SettingsQuickActionsContainer({
  rowId,
  prefs,
  onClose,
}: {
  rowId: string;
  prefs: Preferences;
  onClose: () => void;
}) {
  const recipes = useRecipes().data ?? [];
  const create = useMutation('recipeCreate');

  const rows = quickActionRows(prefs.quickActions, recipes);
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]));
  const save = (value: QuickActionPref[]) =>
    void runCommand('settings.set', { key: 'quickActions', value });

  const reorderable = useDragReorder(
    rows.map((row) => row.recipeId),
    (ids) =>
      save(ids.flatMap((id) => rows.filter((row) => row.recipeId === id))),
  );
  const { rowProps, drop } = reorderable;

  const addCustom = async () => {
    const recipe = { ...blankRecipe(), name: 'Custom prompt' };
    await create.run({ recipe });
    save([...rows, { recipeId: recipe.id, enabled: true }]);
    void runCommand('recipes.edit', { id: recipe.id });
    onClose();
  };

  return (
    <SettingsQuickActionsPresenter
      rowId={rowId}
      actions={rows.map((row) => {
        const recipe = byId.get(row.recipeId);
        return {
          id: row.recipeId,
          label: recipe?.name ?? row.recipeId,
          note: recipe?.needsCode ? NEEDS_CODE : undefined,
          checked: row.enabled,
        };
      })}
      dragging={reorderable.dragging}
      drop={drop && { id: drop.id, side: drop.at }}
      onToggle={(id, enabled) =>
        save(
          rows.map((row) => (row.recipeId === id ? { ...row, enabled } : row)),
        )
      }
      onDragStart={(id, event) => rowProps(id).onDragStart(event)}
      onDragOver={(id, event) => rowProps(id).onDragOver(event)}
      onDragLeave={(id) => rowProps(id).onDragLeave()}
      onDrop={(id, event) => rowProps(id).onDrop(event)}
      onDragEnd={reorderable.onDragEnd}
      onMove={(id, by) => {
        const from = rows.findIndex((row) => row.recipeId === id);
        const to = from + by;
        if (from < 0 || to < 0 || to >= rows.length) return;
        const next = [...rows];
        [next[from], next[to]] = [next[to], next[from]];
        save(next);
      }}
      addLabel="Custom prompt…"
      onAdd={() => void addCustom()}
    />
  );
}
