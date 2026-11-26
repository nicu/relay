import type { ReactNode } from 'react';
import { closeShown, keyScope } from '../../shared/assistant-chat';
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
import { showChat, updateAssistantChat } from './useAssistantChat';
import { useChatTrail } from './useChatTrail';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton, type MenuEntry } from './useContextMenu';
import {
  selectConversation,
  useConversationCursor,
} from './useConversationCursor';
import { useStore } from './useStore';
import { setNewChatAbout } from './useNewChatScope';
import { useNow } from './useNow';
import { usePlatform } from './usePlatform';
import type { WindowChat } from './useWindowChat';

/** The chats about what a panel shows: its key's tags, a project's, a rule's. */
function aboutFilter(key: string | null): ConversationFilter {
  const scope = keyScope(key);
  if (scope?.kind === 'project') return { projectKey: scope.key };
  if (scope?.kind === 'rule') return { ruleId: scope.id };
  // `-` is tagged nowhere.
  return { mentions: key ?? '-' };
}

/**
 * The window's chat commands: Chats (`assistant.history`: All chats, the
 * chats about what the side panel shows, Recent, New chat; a pick shows in
 * the floating chat), Delete, and the chat full size on the Assistant page
 * (`assistant.open { size: 'page' }`, ⇧⌘A). Returns Chats' menu button
 * (the status bar's).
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
  const [, setCursor] = useConversationCursor();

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
        onNew: () => void runCommand('assistant.new', undefined),
        onAll: () => void runCommand('nav.assistant', undefined),
        allShortcut: shortcutFor('nav.assistant'),
      }),
      { label: 'Chats', search: 'Search chats…' },
    );
  });

  // Delete: the chat shown goes (an undo step); a new chat takes its place.
  const remove = useMutation('conversationDelete');
  useCommandHandler(
    'assistant.deleteFloatChat',
    () => {
      if (!conversation) return;
      void remove.run({ ids: [conversation.id] });
      updateAssistantChat((state) => ({
        ...closeShown(state, conversation.id),
        open: state.open,
      }));
    },
    !!conversation,
  );
  // Full size: this chat on the Assistant page (or the one named), or
  // (none asked yet) a new chat there. On the page, the page's to move.
  const onPage = useStore('app.page') === 'assistant';
  useCommandHandler(
    'assistant.open',
    (params) => {
      const size = params?.size;
      if (size !== 'page' && size !== 'swap') return;
      const id = params?.chat ?? conversation?.id;
      if (!id) {
        // A project's scope goes with it; tags are in the box's draft.
        const scoped = trail.find((l) => l.current);
        if (scoped?.key && scoped.kind === 'project') {
          setNewChatAbout({ kind: 'project', key: scoped.key.slice(8) });
        }
        setCursor({ current: null, composing: true });
      } else selectConversation(id);
      void runCommand('nav.assistant', undefined);
    },
    !onPage,
  );

  return history;
}
