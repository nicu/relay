import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  READ_LABELS,
  RECIPE_ICONS,
  RECIPE_READS,
  SCOPE_LABELS,
  recipeContent,
  targetLabel,
  type Recipe,
  type RecipeRead,
  type RecipeScope,
  type RecipeTarget,
} from '../../shared/recipes';
import { useMutation } from '../data/useMutation';
import { useRecipes } from '../data/useRecipes';
import { useRichTextFields } from '../data/useRichFields';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useMenuButton, type MenuEntry } from '../hooks/useContextMenu';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useLocalUndo } from '../hooks/useLocalUndo';
import { usePlatform } from '../hooks/usePlatform';
import { useRecipesCursor } from '../hooks/useRecipesCursor';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { EditorFooterPresenter } from '../presenters/EditorFooterPresenter';
import { EditorHeaderPresenter } from '../presenters/EditorHeaderPresenter';
import { RecipeFormPresenter } from '../presenters/RecipeFormPresenter';
import { Loader, type IconName, type SegmentedOption } from '../primitives';
import { recipeIcon } from '../view/assistantShape';

/** Edits save this long after the last change (or at once with Save). */
const AUTOSAVE_MS = 600;
const SAVED_FLASH = 1500;

const ICONS: SegmentedOption<IconName>[] = RECIPE_ICONS.map((name) => ({
  value: name,
  icon: name,
  label: name,
}));

const SCOPES: SegmentedOption<RecipeScope>[] = (
  ['issue', 'general'] as const
).map((value) => ({ value, label: SCOPE_LABELS[value] }));

/**
 * The Recipes page's right panel: the open recipe's editor (name, icon,
 * scope, instructions, reads, result). Edits save as they're made
 * (`recipeSave` with `undoable: false`); ⌘Z in the editor steps through them.
 */
export function RecipeEditorContainer() {
  const cursor = useRecipesCursor();
  const recipes = useRecipes();
  const recipe = recipes.data?.find((r) => r.id === cursor.current);
  const phase = useLoaderVisible(recipes.status === 'loading');
  if (phase !== 'content') {
    return phase === 'loader' ? <Loader size="panel" label="Loading…" /> : null;
  }
  if (!recipe) {
    return (
      <MessagePresenter
        title="No recipe open"
        detail="Pick a recipe in the list, or start a new one."
      />
    );
  }
  return (
    <RecipeEditor
      key={recipe.id}
      recipe={recipe}
      focusEditor={cursor.focusEditor}
    />
  );
}

/** The focus request the editor last served, across remounts. */
let focusServed = 0;

function RecipeEditor({
  recipe,
  focusEditor,
}: {
  recipe: Recipe;
  focusEditor: number;
}) {
  const { shortcutFor } = usePlatform();
  const save = useMutation('recipeSave', { undoable: false });
  const fields = useRichTextFields();
  const targetMenu = useMenuButton();

  // ── The draft: shown at once, saved after a pause ───────────────────
  const [draft, setDraft] = useState(recipe);
  const draftRef = useRef(draft);
  const history = useRef<{ past: Recipe[]; future: Recipe[]; typing: boolean }>(
    { past: [], future: [], typing: false },
  );
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flash = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pending, setPending] = useState(false);
  const [saved, setSaved] = useState(false);
  const pendingRef = useRef(false);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!pendingRef.current) return;
    pendingRef.current = false;
    setPending(false);
    void save.run({ recipe: draftRef.current }).then(() => {
      setSaved(true);
      if (flash.current) clearTimeout(flash.current);
      flash.current = setTimeout(() => setSaved(false), SAVED_FLASH);
    });
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  // ⌘S: save now instead of after the pause.
  useCommandHandler('recipes.save', flush, pending);

  const show = (next: Recipe) => {
    draftRef.current = next;
    setDraft(next);
    pendingRef.current = true;
    setPending(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => flushRef.current(), AUTOSAVE_MS);
  };

  /** An edit: one undo step, or with `typing` one per run of keystrokes. */
  const update = (change: Partial<Recipe>, typing = false) => {
    const steps = history.current;
    if (!(typing && steps.typing)) steps.past.push(draftRef.current);
    steps.future = [];
    steps.typing = typing;
    show({ ...draftRef.current, ...change });
  };

  useLocalUndo((which) => {
    const steps = history.current;
    const from = which === 'undo' ? steps.past : steps.future;
    const to = which === 'undo' ? steps.future : steps.past;
    const next = from.pop();
    if (!next) return false;
    to.push(draftRef.current);
    steps.typing = false;
    show(next);
    return true;
  });

  // A change from elsewhere (an undo, an import, Restore defaults) shows
  // here, unless an edit of this editor is waiting to be saved.
  const content = recipeContent(recipe);
  useEffect(() => {
    if (pendingRef.current) return;
    if (recipeContent(draftRef.current) === content) return;
    draftRef.current = recipe;
    setDraft(recipe);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content]);

  // Leaving the recipe (another one, another page) saves what's waiting.
  useEffect(
    () => () => {
      flushRef.current();
      if (flash.current) clearTimeout(flash.current);
    },
    [],
  );

  // ↵ in the list or a new recipe: the name takes focus, once per request.
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focusEditor <= focusServed) return;
    focusServed = focusEditor;
    nameRef.current?.focus();
    nameRef.current?.select();
  }, [focusEditor]);

  // ── Result: where the answer goes ───────────────────────────────────
  const setTarget = (target: RecipeTarget) => update({ target });
  const pick = (
    label: string,
    target: RecipeTarget,
    checked: boolean,
  ): MenuEntry => ({ label, checked, run: () => setTarget(target) });
  const openTarget = () => {
    const now = draftRef.current.target;
    const general = draftRef.current.scope === 'general';
    const siteFields = fields.data ?? [];
    const entries: MenuEntry[] = general
      ? [pick(targetLabel({ kind: 'note' }), { kind: 'note' }, true)]
      : [
          pick(
            targetLabel({ kind: 'comment' }),
            { kind: 'comment' },
            now.kind === 'comment',
          ),
          pick(
            targetLabel({ kind: 'description' }),
            { kind: 'description' },
            now.kind === 'description',
          ),
          {
            label: 'Field',
            enabled: siteFields.length > 0,
            submenu: () =>
              siteFields.map((field) =>
                pick(
                  field.name,
                  { kind: 'field', fieldId: field.id, fieldName: field.name },
                  now.kind === 'field' && now.fieldId === field.id,
                ),
              ),
            run: () => {},
          },
          { separator: true },
          pick(
            targetLabel({ kind: 'note' }),
            { kind: 'note' },
            now.kind === 'note',
          ),
        ];
    void targetMenu.show(entries);
  };

  // ⌘⌫ in a text field deletes text, not the recipe.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const editing = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA';
    if (
      editing &&
      (event.metaKey || event.ctrlKey) &&
      event.key === 'Backspace'
    ) {
      event.stopPropagation();
    }
  };

  return (
    <DetailPanelLayout
      name="recipe-editor"
      onKeyDown={onKeyDown}
      header={
        <EditorHeaderPresenter
          icon="sparkle"
          title="Recipe"
          saved={saved && !pending}
        />
      }
      body={
        <RecipeFormPresenter
          name={draft.name}
          nameRef={nameRef}
          onNameChange={(name) => update({ name }, true)}
          icon={recipeIcon(draft.icon)}
          icons={ICONS}
          onIconChange={(icon) => update({ icon })}
          scope={draft.scope}
          scopes={SCOPES}
          onScopeChange={(scope) =>
            // A general recipe has no issue to post to: its result is a note.
            update(
              scope === 'general'
                ? { scope, target: { kind: 'note' } }
                : { scope },
            )
          }
          prompt={draft.prompt}
          onPromptChange={(prompt) => update({ prompt }, true)}
          reads={RECIPE_READS.map((read) => ({
            value: read,
            label: READ_LABELS[read],
            checked: draft.reads.includes(read),
          }))}
          onReadToggle={(read: RecipeRead) =>
            update({
              reads: draft.reads.includes(read)
                ? draft.reads.filter((r) => r !== read)
                : RECIPE_READS.filter(
                    (r) => r === read || draft.reads.includes(r),
                  ),
            })
          }
          target={targetLabel(draft.target)}
          targetNote={
            draft.scope === 'general'
              ? 'A general recipe answers in its conversation; it reads Relay’s data instead of one issue.'
              : draft.target.kind === 'note'
                ? undefined
                : 'A draft to review: nothing reaches Jira until you post or save it.'
          }
          targetOpen={targetMenu.open}
          targetButtonRef={targetMenu.buttonRef}
          onOpenTarget={openTarget}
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
          unsaved={pending}
          saveShortcut={shortcutFor('recipes.save')}
          onSave={() => void runCommand('recipes.save', undefined)}
        />
      }
    />
  );
}
