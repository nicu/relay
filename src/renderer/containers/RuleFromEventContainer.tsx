import { useEffect, useMemo, useState } from 'react';
import { followIssueStatus } from '../../shared/rules/factory';
import type { Rule } from '../../shared/rules/model';
import { saveImpactKeys, saveImpactText } from '../../shared/rules/text';
import { useMutation } from '../data/useMutation';
import { useRules } from '../data/useRules';
import { useSaveImpact } from '../data/useSaveImpact';
import { answeredAtSave } from '../hooks/useRulesListQuestion';
import { useLocalUndo } from '../hooks/useLocalUndo';
import {
  clearRuleDraft,
  draftOf,
  editRuleDraft,
  stepRuleDraft,
  useRuleDrafts,
} from '../hooks/useRuleDrafts';
import { RuleFromEventPresenter } from '../presenters/RuleFromEventPresenter';
import { SaveImpactPresenter } from '../presenters/SaveImpactPresenter';
import { DryRunContainer, type DryRunRequest } from './DryRunContainer';
import { RuleFormContainer } from './RuleFormContainer';

/** What the rule dialog opens on: a draft, its title, where focus goes. */
export interface RuleDraftRequest {
  rule: Rule;
  /** "Hide changes like this" unless given ("Notify me when…"). */
  title?: string;
  /** The first value left to pick takes focus (Notify me when…). */
  focusEmpty?: boolean;
}

/**
 * "Hide changes like this" (docs/rules.md › Rule from an event), "Notify me
 * when…" and any other draft (`rules.openDraft`): the rule editor over an
 * unsaved draft. Dry run shows the draft alone (read-only); Create adds it
 * at the top of the list, and with Apply to these (the stored-changes
 * question) re-decides stored changes in the same undo step.
 */
export function RuleFromEventContainer({
  request,
  onClose,
}: {
  request: RuleDraftRequest;
  onClose: () => void;
}) {
  const initial = request.rule;
  const rules = useRules();
  const create = useMutation('ruleCreate');
  // The draft and its edits, which ⌘Z / ⇧⌘Z step through as in the editor.
  useRuleDrafts();
  const draft = draftOf(initial.id) ?? initial;
  useLocalUndo((which) => stepRuleDraft(initial.id, which));
  useEffect(() => () => clearRuleDraft(initial.id), [initial.id]);
  const [dryRun, setDryRun] = useState<DryRunRequest | null>(null);
  // The stored-changes question: the draft at the top of the saved list.
  const saved = rules.data?.rules;
  const list = useMemo(
    () => (saved ? [draft, ...saved.map((entry) => entry.rule)] : null),
    [draft, saved],
  );
  const impact = useSaveImpact(list);
  const [apply, setApply] = useState(false);

  // The dry run takes the window; closing it comes back to the draft.
  if (dryRun) {
    return <DryRunContainer request={dryRun} onClose={() => setDryRun(null)} />;
  }
  return (
    <RuleFromEventPresenter
      title={request.title ?? 'Hide changes like this'}
      form={
        <RuleFormContainer
          rule={draft}
          all={rules.data?.rules ?? []}
          focusEmpty={request.focusEmpty}
          // A "Notify me when…" name and reason follow the status picked.
          onChange={(next, typing) =>
            editRuleDraft(initial.id, followIssueStatus(draft, next), typing)
          }
        />
      }
      canCreate={draft.event.conditions.length > 0}
      question={
        impact && (
          <SaveImpactPresenter
            text={saveImpactText(impact)}
            keys={saveImpactKeys(impact)}
            apply={{ checked: apply, onChange: setApply }}
          />
        )
      }
      onDryRun={() => setDryRun({ draft })}
      onCancel={onClose}
      onCreate={() => {
        answeredAtSave(draft.id);
        void create.run({ rule: draft, apply: apply && !!impact });
        onClose();
      }}
    />
  );
}
