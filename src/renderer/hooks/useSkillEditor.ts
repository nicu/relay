import { useRef } from 'react';
import type { Skill } from '../../shared/skills';
import { useMutation } from '../data/useMutation';
import { useRichTextFields } from '../data/useRichFields';
import { useCommandHandler } from './useCommands';
import { useMenuButton } from './useContextMenu';
import { useFocusRequest } from './useFocusRequest';
import { useLocalUndo } from './useLocalUndo';
import {
  clearSkillDraft,
  editSkillDraft,
  skillDraft,
  skillDraftOf,
  stepSkillDraft,
  useSkillDrafts,
} from './useSkillDrafts';
import { useSavedFlash } from './useSavedFlash';
import {
  skillIconEntries,
  skillTargetEntries,
} from '../view-models/skillsPage';
import { skillIcon } from '../view-models/conversationEntries';

/**
 * The open skill's draft, like `useRuleEditor`: edits stay unsaved until
 * Save (⌘S `automation.save { kind: 'skill' }`); Restore drops them. ⌘Z / ⇧⌘Z step through the
 * edits first (`useLocalUndo`); once saved, Save is a step on the app's stack.
 */
export function useSkillEditor(skill: Skill, focusEditor: number) {
  const save = useMutation('skillSave');
  const fields = useRichTextFields();
  const targetMenu = useMenuButton();
  const iconMenu = useMenuButton();
  const { saved, flash } = useSavedFlash();

  useSkillDrafts();
  const id = skill.id;
  const unsaved = skillDraft(skill);
  const draft = unsaved ?? skill;
  const draftRef = useRef(draft);
  draftRef.current = draft;

  /** An edit: one undo step, or with `typing` one per run of keystrokes. */
  const update = (change: Partial<Skill>, typing = false) =>
    editSkillDraft(id, { ...draftRef.current, ...change }, typing);

  useLocalUndo((which) => stepSkillDraft(id, which));
  const saveDraft = () => {
    if (!unsaved) return;
    void save.run({ skill: unsaved }).then(() => {
      // An edit made while saving stays a draft.
      if (skillDraftOf(id) === unsaved) clearSkillDraft(id);
      flash();
    });
  };
  const restore = () => clearSkillDraft(id);
  useCommandHandler('automation.save', saveDraft, true, false, 'skill');
  useCommandHandler('automation.restore', restore, true, false, 'skill');

  // ↵ in the list or a new skill: the name takes focus, once per request.
  const nameRef = useFocusRequest('skill', focusEditor);

  return {
    draft,
    unsaved: !!unsaved,
    saved,
    update,
    saveDraft,
    restore,
    nameRef,
    iconOpen: iconMenu.open,
    iconButtonRef: iconMenu.buttonRef,
    // Icon: one pick, its menu every icon.
    openIcon: () =>
      void iconMenu.show(
        skillIconEntries(skillIcon(draftRef.current.icon), (icon) =>
          update({ icon }),
        ),
      ),
    targetOpen: targetMenu.open,
    targetButtonRef: targetMenu.buttonRef,
    // Result: where the answer goes.
    openTarget: () =>
      void targetMenu.show(
        skillTargetEntries(draftRef.current, fields.data ?? [], (target) =>
          update({ target }),
        ),
      ),
  };
}
