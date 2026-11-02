import { neighbourOf } from '../../shared/conversation-place';
import type { ConversationSummary } from '../../shared/conversations';
import { useMutation } from '../data/useMutation';
import { chatsHeading, historyEntries } from '../view-models/assistantSidebar';
import { showInSidebar, showNewChat, showSide } from './useAssistantSide';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton, type MenuEntry } from './useContextMenu';
import { selectConversation } from './useConversationCursor';
import { useNow } from './useNow';
import type { SidebarChat } from './useSidebarChat';

/**
 * The side panel chat's commands: `assistant.history`,
 * `assistant.newSidebarChat`, `assistant.deleteSidebarChat` and
 * `assistant.openInMain`. Returns History's menu button.
 */
export function useSidebarChatCommands(
  { key, issueKey, rule, chats, conversation }: SidebarChat,
  markOf: (
    chat: ConversationSummary,
  ) => Extract<MenuEntry, { label: string }>['status'],
) {
  const now = useNow(60_000);
  const history = useMenuButton();
  const heading = chatsHeading(issueKey, rule?.name);
  useCommandHandler('assistant.history', () => {
    const entries = historyEntries({
      heading,
      chats,
      shownId: conversation?.id,
      now,
      markOf,
      onPick: (id) => showInSidebar(id, key),
      onNew: () => void runCommand('assistant.newSidebarChat', undefined),
    });
    void history.show(entries, { label: heading });
  });
  useCommandHandler('assistant.newSidebarChat', () => showNewChat(key));

  // The toolbar's Delete: the chat shown goes (an undo step) and the next
  // in History shows (the one before it if it was the last; else a new
  // chat).
  const remove = useMutation('conversationDelete');
  const deleteShown = () => {
    if (!conversation) return;
    const at = chats.findIndex((c) => c.conversation.id === conversation.id);
    const next = neighbourOf(chats, at);
    void remove.run({ ids: [conversation.id] });
    if (next) showInSidebar(next.conversation.id, key);
    else showNewChat(key);
  };
  useCommandHandler('assistant.deleteSidebarChat', deleteShown, !!conversation);
  useCommandHandler(
    'assistant.openInMain',
    () => {
      if (!conversation) return;
      selectConversation(conversation.id);
      void runCommand('nav.assistant', undefined);
      showSide('details');
    },
    !!conversation,
  );

  return history;
}
