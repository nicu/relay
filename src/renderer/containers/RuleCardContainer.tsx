import { useState } from 'react';
import { useConversation } from '../data/useConversations';
import { useMutation } from '../data/useMutation';
import { clearRuleDraft } from '../hooks/useRuleDrafts';
import { useRules } from '../data/useRules';
import { runCommand } from '../hooks/useCommands';
import { RuleCardPresenter } from '../presenters/RuleCardPresenter';
import { SaveImpactPresenter } from '../presenters/SaveImpactPresenter';
import { ruleCardView } from '../view-models/ruleCard';

/**
 * The rule card on an answer (docs/assistant.md › Rule tools): the rule
 * `propose_rule` put there. Create rule runs `ruleCreate` (or `ruleSave`
 * over the rule it changes) with the stored-changes answer, one undo step;
 * the card then reads Created while the rules hold it, so ⌘Z brings it
 * back. Edit… opens the rule dialog over it (`rules.openDraft`), Open rule
 * shows it (`automation.edit { kind: 'rule', id }`), Dismiss and Restore are `messageRuleState`
 * (undoable). The Apply to these tick is this view's own.
 */
export function RuleCardContainer({
  conversationId,
  messageId,
}: {
  conversationId: string;
  messageId: string;
}) {
  const detail = useConversation(conversationId).data;
  const rules = useRules().data?.rules;
  const create = useMutation('ruleCreate');
  const save = useMutation('ruleSave');
  const ruleState = useMutation('messageRuleState');
  const [apply, setApply] = useState(false);

  const proposal = detail?.messages.find((m) => m.id === messageId)?.rule;
  if (!proposal) return null;
  const { rule } = proposal;
  const saved = rules?.find((entry) => entry.rule.id === rule.id)?.rule;
  const view = ruleCardView(proposal, saved);
  // Asked only when something would move; unasked, nothing is re-decided.
  const applying = !!view.impact && apply;

  return (
    <RuleCardPresenter
      view={view}
      question={
        view.impact && (
          <SaveImpactPresenter
            text={view.impact.text}
            keys={view.impact.keys}
            apply={{ checked: apply, onChange: setApply }}
          />
        )
      }
      onCreate={() =>
        void (proposal.replaces && saved
          ? // Saved over: the editor shows it, not an older unsaved edit.
            save
              .run({ rule, apply: applying })
              .then(() => clearRuleDraft(rule.id))
          : create.run({ rule, apply: applying }))
      }
      onEdit={() => void runCommand('rules.openDraft', { rule })}
      onDismiss={() =>
        void ruleState.run({ id: messageId, state: 'dismissed' })
      }
      onOpen={() =>
        void runCommand('automation.edit', { kind: 'rule', id: rule.id })
      }
      onRestore={() => void ruleState.run({ id: messageId, state: 'proposed' })}
    />
  );
}
