import { useAssistantPageChats } from '../hooks/useAssistantPageChats';
import { AssistantPageLayout } from '../layouts/AssistantPageLayout';
import { AssistantChatContainer } from './AssistantChatContainer';

/**
 * The Assistant page (sidebar, ⌘7): the chat, full page: the open one, or a
 * new one (⌘N) when composing or when there is none. Its title drops every
 * chat (Chats, `assistant.history`), as the status bar's Chats does
 * elsewhere. Issue chats are the ones the side panel shows on the issue.
 */
export function AssistantPageContainer() {
  const chats = useAssistantPageChats();
  const { composing, shownId, current, justStarted, openStarted, history } =
    chats;
  return (
    <AssistantPageLayout>
      {(composing || shownId) && (
        <AssistantChatContainer
          key={shownId ?? 'new'}
          id={shownId ?? undefined}
          summary={shownId ? current : undefined}
          history={history}
          onStarted={openStarted}
          focusBox={justStarted}
        />
      )}
    </AssistantPageLayout>
  );
}
