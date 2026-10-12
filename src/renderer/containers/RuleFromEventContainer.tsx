import { useState } from 'react';
import type { Rule } from '../../shared/rules/model';
import { useMutation } from '../data/useMutation';
import { useRules } from '../data/useRules';
import { RuleFromEventPresenter } from '../presenters/RuleFromEventPresenter';
import { DryRunContainer, type DryRunRequest } from './DryRunContainer';
import { RuleFormContainer } from './RuleFormContainer';

/**
 * "Hide changes like this" (docs/rules.md › Rule from an event): the rule
 * editor over an unsaved draft. Dry run shows the draft alone (read-only);
 * Create adds it at the top of the list, and with "Also apply" re-sorts
 * stored events in the same undo step.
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
  const [draft, setDraft] = useState(initial);
  const [apply, setApply] = useState(false);
  const [dryRun, setDryRun] = useState<DryRunRequest | null>(null);

  // The dry run takes the window; closing it comes back to the draft.
  if (dryRun) {
    return <DryRunContainer request={dryRun} onClose={() => setDryRun(null)} />;
  }
  return (
    <RuleFromEventPresenter
      form={
        <RuleFormContainer
          rule={draft}
          all={rules.data?.rules ?? []}
          onChange={setDraft}
        />
      }
      apply={apply}
      onApplyChange={setApply}
      canCreate={draft.event.conditions.length > 0}
      onDryRun={() => setDryRun({ draft })}
      onCancel={onClose}
      onCreate={() => {
        void create.run({ rule: draft, apply });
        onClose();
      }}
    />
  );
}
