import { chatTarget } from '../../shared/conversations';
import { useConversation } from '../data/useConversations';
import { useConversationCursor } from '../hooks/useConversationCursor';
import { AssistantContextLayout } from '../layouts/AssistantContextLayout';
import { AssistantContextHeaderPresenter } from '../presenters/AssistantContextHeaderPresenter';
import { AssistantGeneralContextContainer } from './AssistantGeneralContextContainer';
import { AssistantIssueContextContainer } from './AssistantIssueContextContainer';
import { AssistantNewChatContextContainer } from './AssistantNewChatContextContainer';

/**
 * The Assistant page's right panel: the open chat's context, under
 * `Context` and a toolbar row with its scope, Open and Hide. A chat for
 * one issue (its only tag, or the one picked): that issue, its text
 * fields' state, and what the answers read from code. Any other: the
 * issues it tags, then those and the epics its answers mention (a rule's:
 * the rule first, its sentence and when it last matched). A new chat: the
 * recently open issues to tag.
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
  const target = chatTarget(detail.conversation);
  return target ? (
    <AssistantIssueContextContainer detail={detail} issueKey={target} />
  ) : (
    <AssistantGeneralContextContainer detail={detail} />
  );
}
