import type { PendingRuleAsk } from '../../shared/data/rules';
import { bindingLabel } from '../../shared/keymap';
import { ruleAskNote } from '../../shared/rules/text';
import { usePlatform } from '../hooks/usePlatform';
import { useRuleAskDecision } from '../hooks/useRuleAskDecision';
import { ReviewDialogPresenter } from '../presenters/ReviewDialogPresenter';
import { RuleAskPresenter } from '../presenters/RuleAskPresenter';

/**
 * A rule's Jira action that asks first, in the review dialog (docs/rules.md
 * › Actions that ask first): the rule, the issue and the change, then
 * Dismiss and Approve (`rules.dismissAsk` / `rules.approveAsk`, each
 * undoable). ↵ approves; Esc or × closes, deciding nothing.
 */
export function RuleAskReviewContainer({
  ask,
  meta,
  onDecided,
  onClose,
}: {
  ask: PendingRuleAsk;
  /** Where it stands among those waiting: "1 of 3". */
  meta?: string;
  /** A decision went through: the review steps on, or closes. */
  onDecided: (id: string) => void;
  onClose: () => void;
}) {
  const decision = useRuleAskDecision(onDecided);
  const { platform } = usePlatform();
  const { id } = ask;
  return (
    <ReviewDialogPresenter
      testId="rule-ask-dialog"
      title={`${ask.text} · ${ask.issueKey}`}
      meta={meta}
      note={ruleAskNote(ask.ruleName, ask.action)}
      noteTestId="rule-ask-note"
      decline={{
        testId: 'rule-ask-dismiss',
        label: 'Dismiss',
        onClick: () => decision.dismiss(id),
      }}
      accept={{
        testId: 'rule-ask-approve',
        label: 'Approve',
        enabled: true,
        shortcut: bindingLabel('Enter', platform),
        onClick: () => decision.approve(ask),
      }}
      onClose={onClose}
    >
      <RuleAskPresenter
        issueKey={ask.issueKey}
        text={ask.text}
        detail={ask.issueSummary || undefined}
        error={decision.errorOf(id)}
      />
    </ReviewDialogPresenter>
  );
}
