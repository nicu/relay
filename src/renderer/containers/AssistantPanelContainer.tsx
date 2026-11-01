import { useConversation } from '../data/useConversations';
import { useConversationCursor } from '../hooks/useConversationCursor';
import { AssistantContextLayout } from '../layouts/AssistantContextLayout';
import { AssistantContextHeaderPresenter } from '../presenters/AssistantContextPresenter';
import { AssistantGeneralContextContainer } from './AssistantGeneralContextContainer';
import { AssistantIssueContextContainer } from './AssistantIssueContextContainer';
import { AssistantNewChatContextContainer } from './AssistantNewChatContextContainer';

/**
 * The Assistant page's right panel: the open chat's context, under
 * `Context` and a toolbar row with its scope, Open and Hide. An issue
 * chat: its issue, its text fields' state, and what the answers read from
 * code. A general chat: the issues and epics its answers mention (a
 * rule's: the rule first, its sentence and when it last matched). A new
 * chat: the recently open issues to @-mention.
 */
export function AssistantPanelContainer() {
  const [cursor] = useConversationCursor();
  const composing = cursor.composing || !cursor.current;
  return composing ? (
    <AssistantNewChatContextContainer />
  ) : (
    <AssistantChatContextContainer key={cursor.current} id={cursor.current!} />
  );
}

/** The open chat's context, once it has loaded. */
function AssistantChatContextContainer({ id }: { id: string }) {
  const detail = useConversation(id).data;
  if (!detail) {
    return (
      <AssistantContextLayout
        header={<AssistantContextHeaderPresenter scope={{ label: '' }} />}
      />
    );
  }
  return detail.conversation.issueKey ? (
    <AssistantIssueContextContainer
      detail={detail}
      issueKey={detail.conversation.issueKey}
    />
  ) : (
    <AssistantGeneralContextContainer detail={detail} />
  );
}
