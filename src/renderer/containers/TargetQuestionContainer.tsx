import { targetQuestionText } from '../../shared/conversations';
import { useConversation } from '../data/useConversations';
import { runCommand } from '../hooks/useCommands';
import { TargetQuestionPresenter } from '../presenters/TargetQuestionPresenter';
import type { TargetQuestionView } from '../view-models/targetQuestion';

/**
 * "Which issue is this for?" in a conversation (docs/assistant.md › Tags):
 * the `system` message with a `targetQuestion`, drawn as one line, as the
 * repository question is (`RepoQuestionContainer`). A button per tag runs
 * `assistant.answerTargetQuestion`; answered, `For PAY-12 · Change`
 * (`assistant.changeTargetAnswer`). A message that is one `#tag` alone
 * answers it too (main's).
 */
export function TargetQuestionContainer({
  conversationId,
  messageId,
}: {
  conversationId: string;
  messageId: string;
}) {
  const detail = useConversation(conversationId).data;
  const question = detail?.messages.find(
    (m) => m.id === messageId,
  )?.targetQuestion;
  if (!question) return null;

  const text = targetQuestionText(question);
  const view: TargetQuestionView = question.answer
    ? { state: 'answered', text }
    : question.dropped
      ? { state: 'dropped', text }
      : { state: 'asking', text, candidates: question.candidates };

  return (
    <TargetQuestionPresenter
      view={view}
      onPick={(key) =>
        void runCommand('assistant.answerTargetQuestion', { messageId, key })
      }
      onChange={() =>
        void runCommand('assistant.changeTargetAnswer', { messageId })
      }
    />
  );
}
