import { useAssistantPageChats } from '../hooks/useAssistantPageChats';
import { useHistorySearch } from '../hooks/useHistorySearch';
import { AssistantPageLayout } from '../layouts/AssistantPageLayout';
import { AssistantChatContainer } from './AssistantChatContainer';
import { AssistantHistoryContainer } from './AssistantHistoryContainer';

/**
 * The Assistant page (sidebar, ⌘5): the history of chats
 * (`AssistantHistoryContainer`) beside the chat column
 * (`AssistantChatContainer`): the open chat, or a new one (⌘N) when
 * composing or when there is none. The history hides and shows with
 * `assistant.toggleHistory` (⇧⌘\, the chat header's sidebar button), kept
 * per window. Its context is the right panel (`AssistantPanelContainer`).
 * Issue chats are the ones the side panel shows on the issue.
 */
export function AssistantPageContainer() {
  const search = useHistorySearch();
  const chats = useAssistantPageChats(search.query);
  const { composing, current, justStarted, openStarted } = chats;
  return (
    <AssistantPageLayout
      history={
        search.historyOpen && (
          <AssistantHistoryContainer chats={chats} search={search} />
        )
      }
      chat={
        (composing || current) && (
          <AssistantChatContainer
            key={composing ? 'new' : current?.conversation.id}
            summary={composing ? undefined : current}
            historyOpen={search.historyOpen}
            onStarted={openStarted}
            focusBox={justStarted}
          />
        )
      }
    />
  );
}
