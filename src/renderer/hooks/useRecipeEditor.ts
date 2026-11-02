import { useEffect, useRef, useState } from 'react';
import { recipeContent, type Recipe } from '../../shared/recipes';
import { useMutation } from '../data/useMutation';
import { useRichTextFields } from '../data/useRichFields';
import { newEditHistory, recordEdit, stepEdit } from './editHistory';
import { useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useFocusRequest } from './useFocusRequest';
import { useLocalUndo } from './useLocalUndo';
import { useSavedFlash } from './useSavedFlash';
import { recipeTargetEntries } from '../view-models/recipesPage';

/** Edits save this long after the last change (or at once with Save). */
const AUTOSAVE_MS = 600;

/**
 * The open recipe's draft: shown at once, saved after a pause (`recipeSave`
 * with `undoable: false`); ⌘Z in the editor steps through the edits.
 */
export function useRecipeEditor(recipe: Recipe, focusEditor: number) {
  const save = useMutation('recipeSave', { undoable: false });
  const fields = useRichTextFields();
  const targetMenu = useMenuButton();
  const { saved, flash } = useSavedFlash();

  const [draft, setDraft] = useState(recipe);
  const draftRef = useRef(draft);
  const history = useRef(newEditHistory<Recipe>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pending, setPending] = useState(false);
  const pendingRef = useRef(false);

  const flush = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    if (!pendingRef.current) return;
    pendingRef.current = false;
    setPending(false);
    void save.run({ recipe: draftRef.current }).then(flash);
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
    recordEdit(history.current, draftRef.current, typing);
    show({ ...draftRef.current, ...change });
  };

  useLocalUndo((which) => {
    const step = stepEdit(history.current, draftRef.current, which);
    if (step) show(step.value);
    return !!step;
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
  useEffect(() => () => flushRef.current(), []);

  // ↵ in the list or a new recipe: the name takes focus, once per request.
  const nameRef = useFocusRequest('recipe', focusEditor);

  return {
    draft,
    pending,
    saved,
    update,
    nameRef,
    targetOpen: targetMenu.open,
    targetButtonRef: targetMenu.buttonRef,
    // Result: where the answer goes.
    openTarget: () =>
      void targetMenu.show(
        recipeTargetEntries(draftRef.current, fields.data ?? [], (target) =>
          update({ target }),
        ),
      ),
  };
}
