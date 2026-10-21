import { useEffect } from 'react';
import type { Rule } from '../../shared/rules/model';
import { useMutation } from '../data/useMutation';
import { useRules } from '../data/useRules';
import { useLocalUndo } from '../hooks/useLocalUndo';
import {
  clearRuleDraft,
  draftOf,
  editRuleDraft,
  stepRuleDraft,
  useRuleDrafts,
} from '../hooks/useRuleDrafts';
import { RuleFromEventPresenter } from '../presenters/RuleFromEventPresenter';
import { RuleFormContainer } from './RuleFormContainer';

/**
 * "Hide changes like this" (docs/rules.md › Rule from an event): the rule
 * editor over an unsaved draft, with its Preview. Create adds it at the top
 * of the list, and with "Also apply" re-sorts stored events in the same undo
 * step.
 */
export function RuleFromEventContainer({
  initial,
  onClose,
}: {
  initial: Rule;
  onClose: () => void;
}) {
  const rules = useRules();
  const create = useMutation('ruleCreate');
  // The draft and its edits, which ⌘Z / ⇧⌘Z step through as in the editor.
  useRuleDrafts();
  const draft = draftOf(initial.id) ?? initial;
  useLocalUndo((which) => stepRuleDraft(initial.id, which));
  useEffect(() => () => clearRuleDraft(initial.id), [initial.id]);
  return (
    <RuleFromEventPresenter
      form={
        <RuleFormContainer
          rule={draft}
          all={rules.data?.rules ?? []}
          onChange={(next, typing) => editRuleDraft(initial.id, next, typing)}
        />
      }
      canCreate={draft.event.conditions.length > 0}
      onCancel={onClose}
      onCreate={() => {
        void create.run({ rule: draft, apply: draft.options.applyToExisting });
        onClose();
      }}
    />
  );
}
