import type { ReactNode } from 'react';
import { keyScope, newChat } from '../../shared/assistant-chat';
import type {
  ConversationFilter,
  ConversationSummary,
} from '../../shared/conversations';
import { useConversations } from '../data/useConversations';
import { useMutation } from '../data/useMutation';
import {
  aboutHeading,
  chatHistoryEntries,
  recentChats,
} from '../view-models/assistantChat';
import {
  requestChatFocus,
  showChat,
  updateAssistantChat,
} from './useAssistantChat';
import { useChatTrail } from './useChatTrail';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton, type MenuEntry } from './useContextMenu';
import { selectConversation } from './useConversationCursor';
import { setNewChatAbout } from './useNewChatScope';
import { useNow } from './useNow';
import { usePlatform } from './usePlatform';
import type { WindowChat } from './useWindowChat';

/** The chats about what a panel shows: its key's tags, a project's, a rule's. */
function aboutFilter(key: string | null): ConversationFilter {
  const scope = keyScope(key);
  if (scope?.kind === 'project') return { projectKey: scope.key };
  if (scope?.kind === 'rule') return { ruleId: scope.id };
  // `-` matches no issue.
  return key ? { mentions: key } : { issueKey: '-' };
}

/**
 * The shown chat's commands: Chats (`assistant.history`: All chats, the
 * chats about what the side panel shows, Recent, New chat; a pick shows in
 * the chat), New chat, Delete and Open in main area. Returns Chats' menu
 * button.
 */
export function useChatCommands(
  chat: WindowChat,
  panelKey: string | null,
  markOf: (chat: ConversationSummary) => ReactNode,
) {
  const { trail, conversation } = chat;
  const { shortcutFor } = usePlatform();
  const now = useNow(60_000);
  const history = useMenuButton();

  // About: the chats tagging what the side panel shows.
  const about = useConversations(aboutFilter(panelKey)).data ?? [];
  const aboutLevel = useChatTrail(panelKey).trail.find((l) => l.current);
  const all = useConversations().data ?? [];
  useCommandHandler('assistant.history', () => {
    const aboutGroup = {
      heading: aboutLevel && panelKey ? aboutHeading(aboutLevel) : '',
      chats: panelKey ? about : [],
    };
    void history.show(
      chatHistoryEntries({
        groups: [
          aboutGroup,
          {
            heading: 'Recent',
            chats: recentChats(all, [aboutGroup]),
            keyed: true,
          },
        ],
        shownId: conversation?.id,
        now,
        markOf: markOf as (
          chat: ConversationSummary,
        ) => Extract<MenuEntry, { label: string }>['status'],
        onPick: (picked) =>
          showChat({ conversationId: picked.conversation.id }),
        onNew: () => void runCommand('assistant.newSidebarChat', undefined),
        onAll: () => void runCommand('nav.assistant', undefined),
        allShortcut: shortcutFor('nav.assistant'),
      }),
      { label: 'Chats', search: 'Search chats…' },
    );
  });

  useCommandHandler('assistant.newSidebarChat', () => {
    updateAssistantChat((state) => newChat(state));
    requestChatFocus();
  });

  // Delete: the chat shown goes (an undo step); a new chat takes its place.
  const remove = useMutation('conversationDelete');
  useCommandHandler(
    'assistant.deleteSidebarChat',
    () => {
      if (!conversation) return;
      void remove.run({ ids: [conversation.id] });
      updateAssistantChat((state) => newChat(state));
    },
    !!conversation,
  );
  // The page: this chat there, or (none asked yet) a new chat there.
  useCommandHandler('assistant.openInMain', () => {
    if (!conversation) {
      // Its scope goes with it: an issue's or an epic's new chat there.
      const scoped = trail.find((l) => l.current);
      if (scoped?.key && (scoped.kind === 'issue' || scoped.kind === 'epic')) {
        setNewChatAbout({ kind: scoped.kind, key: scoped.key });
      } else if (scoped?.key && scoped.kind === 'project') {
        setNewChatAbout({ kind: 'project', key: scoped.key.slice(8) });
      }
      void runCommand('assistant.newConversation', undefined);
      return;
    }
    selectConversation(conversation.id);
    void runCommand('nav.assistant', undefined);
  });

  return history;
}
