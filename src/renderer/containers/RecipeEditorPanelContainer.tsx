import type { ReactNode } from 'react';
import {
  needsCodeEdit,
  scopeEdit,
  targetNote,
  toggledRead,
} from '../../shared/recipe-edit';
import { targetLabel, type Recipe } from '../../shared/recipes';
import { useAskAssistant } from '../hooks/useAskAssistant';
import { runCommand } from '../hooks/useCommands';
import { keepDeleteInTextFields } from '../hooks/textFieldKeys';
import { usePlatform } from '../hooks/usePlatform';
import { useRecipeEditor } from '../hooks/useRecipeEditor';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { EditorFooterPresenter } from '../presenters/EditorFooterPresenter';
import { EditorHeaderPresenter } from '../presenters/EditorHeaderPresenter';
import { RecipeFormPresenter } from '../presenters/RecipeFormPresenter';
import { recipeIcon } from '../view-models/conversationEntries';
import {
  RECIPE_ICON_OPTIONS,
  RECIPE_SCOPE_OPTIONS,
  recipeReadViews,
} from '../view-models/recipesPage';

/** One recipe's editor: the form over its draft, Save, Restore and Delete. */
export function RecipeEditorPanelContainer({
  recipe,
  focusEditor,
  sideSwitch,
}: {
  recipe: Recipe;
  focusEditor: number;
  /** The side panel's switch, for the header. */
  sideSwitch: ReactNode;
}) {
  const { shortcutFor } = usePlatform();
  const editor = useRecipeEditor(recipe, focusEditor);
  // A recipe is no subject of a chat: nothing in particular.
  const assistant = useAskAssistant(null);
  const { draft, update } = editor;
  return (
    <DetailPanelLayout
      name="recipe-editor"
      onKeyDown={keepDeleteInTextFields}
      header={
        <EditorHeaderPresenter
          icon="sparkle"
          title="Recipe"
          saved={editor.saved}
          sideSwitch={sideSwitch}
          assistant={assistant}
        />
      }
      body={
        <RecipeFormPresenter
          name={draft.name}
          nameRef={editor.nameRef}
          onNameChange={(name) => update({ name }, true)}
          icon={recipeIcon(draft.icon)}
          icons={RECIPE_ICON_OPTIONS}
          onIconChange={(icon) => update({ icon })}
          scope={draft.scope}
          scopes={RECIPE_SCOPE_OPTIONS}
          onScopeChange={(scope) => update(scopeEdit(scope))}
          prompt={draft.prompt}
          onPromptChange={(prompt) => update({ prompt }, true)}
          reads={recipeReadViews(draft.reads)}
          onReadToggle={(read) =>
            update({ reads: toggledRead(draft.reads, read) })
          }
          needsCode={
            draft.scope === 'issue'
              ? {
                  checked: draft.needsCode === true,
                  onChange: (checked) =>
                    update(needsCodeEdit(draft.reads, checked)),
                }
              : undefined
          }
          target={targetLabel(draft.target)}
          targetNote={targetNote(draft)}
          targetOpen={editor.targetOpen}
          targetButtonRef={editor.targetButtonRef}
          onOpenTarget={editor.openTarget}
        />
      }
      footer={
        <EditorFooterPresenter
          lead={{
            label: 'Delete',
            onClick: () => void runCommand('recipes.delete', undefined),
          }}
          secondary={{
            label: 'Duplicate',
            shortcut: shortcutFor('recipes.duplicate'),
            onClick: () => void runCommand('recipes.duplicate', undefined),
          }}
          unsaved={editor.unsaved}
          saveShortcut={shortcutFor('recipes.save')}
          onSave={editor.saveDraft}
          onRestore={editor.restore}
        />
      }
    />
  );
}
