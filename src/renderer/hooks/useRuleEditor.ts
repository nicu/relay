import { useMemo, useState } from 'react';
import type { RuleEntry } from '../../shared/data/rules';
import type { Rule } from '../../shared/rules/model';
import { useMutation } from '../data/useMutation';
import { useSaveImpact } from '../data/useSaveImpact';
import { useCommandHandler } from './useCommands';
import { useLocalUndo } from './useLocalUndo';
import {
  clearRuleDraft,
  editRuleDraft,
  ruleDraft,
  stepRuleDraft,
  useRuleDrafts,
} from './useRuleDrafts';
import { answeredAtSave } from './useRulesListQuestion';
import { useSavedFlash } from './useSavedFlash';

/**
 * The open rule's draft: edits stay unsaved until Save; Restore drops them.
 * ⌘Z / ⇧⌘Z step through the edits first (`useLocalUndo`); once saved or
 * restored, they reach the app's stack (where Save is a step).
 */
export function useRuleEditor(entry: RuleEntry, all: RuleEntry[]) {
  const save = useMutation('ruleSave');
  const reset = useMutation('ruleReset');
  const { saved, flash } = useSavedFlash();

  useRuleDrafts();
  const id = entry.rule.id;
  const unsaved = ruleDraft(entry.rule);

  // The stored-changes question: the whole list with the draft in its place.
  const edited = useMemo(
    () =>
      unsaved ? all.map((e) => (e.rule.id === id ? unsaved : e.rule)) : null,
    [all, id, unsaved],
  );
  const impact = useSaveImpact(edited).data;
  const [apply, setApply] = useState(false);

  useLocalUndo((which) => stepRuleDraft(id, which));
  const saveDraft = () => {
    if (!unsaved) return;
    // Asked here: the Rules page doesn't ask again for this change.
    answeredAtSave(id);
    void save.run({ rule: unsaved, apply: apply && !!impact }).then(() => {
      clearRuleDraft(id);
      setApply(false);
      flash();
    });
  };
  const restore = () => {
    clearRuleDraft(id);
    setApply(false);
  };
  useCommandHandler('automation.save', saveDraft, true, false, 'rule');
  useCommandHandler('automation.restore', restore, true, false, 'rule');

  return {
    draft: unsaved ?? entry.rule,
    unsaved: !!unsaved,
    saved,
    impact,
    apply,
    setApply,
    update: (next: Rule, typing = false) => editRuleDraft(id, next, typing),
    saveDraft,
    restore,
    resetToDefault: () => void reset.run({ id }),
  };
}
