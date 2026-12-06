import type { ApprovalAnswer } from '../../shared/assistant';
import { runCommand } from '../hooks/useCommands';
import { ApprovalPresenter } from '../presenters/ApprovalPresenter';
import type { ApprovalView } from '../view-models/conversationEntries';

/**
 * The running turn's approval in its chat: each answer is
 * `assistant.answerApproval`, which the agent waits on.
 */
export function ApprovalContainer({ view }: { view: ApprovalView }) {
  const answer = (said: ApprovalAnswer) =>
    void runCommand('assistant.answerApproval', {
      turnId: view.turnId,
      approvalId: view.id,
      answer: said,
    });
  return (
    <ApprovalPresenter
      view={view}
      onAllow={() => answer('allow')}
      onAllowChat={() => answer('allowChat')}
      onDeny={() => answer('deny')}
    />
  );
}
