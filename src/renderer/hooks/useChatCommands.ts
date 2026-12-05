import { closeShown, keyScope } from '../../shared/assistant-chat';
import type { ConversationFilter } from '../../shared/conversations';
import { useConversations } from '../data/useConversations';
import { useMutation } from '../data/useMutation';
import { aboutHeading } from '../view-models/assistantChat';
import { showChat, updateAssistantChat } from './useAssistantChat';
import { useChatTrail } from './useChatTrail';
import { runCommand, useCommandHandler } from './useCommands';
import { useChatMenu } from './useChatMenu';
import {
  selectConversation,
  useConversationCursor,
} from './useConversationCursor';
import { useStore } from './useStore';
import { setNewChatAbout } from './useNewChatScope';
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
 * The window's chat commands: Chats (`assistant.history`, `useChatMenu`:
 * All chats, New chat, the chats about what the side panel shows, then
 * every chat by date; a pick shows in the floating chat; on the Assistant
 * page, the page's), Delete, and the chat full size on the Assistant page
 * (`assistant.open { size: 'page' }`, ⇧⌘A). Returns Chats' menu button
 * (the status bar's).
 */
export function useChatCommands(chat: WindowChat, panelKey: string | null) {
  const { trail, conversation } = chat;
  const { shortcutFor } = usePlatform();
  const history = useChatMenu();
  const [, setCursor] = useConversationCursor();

  // About: the chats tagging what the side panel shows.
  const about = useConversations(aboutFilter(panelKey)).data ?? [];
  const aboutLevel = useChatTrail(panelKey).trail.find((l) => l.current);
  // On the Assistant page its title drops Chats instead.
  const onPage = useStore('app.page') === 'assistant';
  useCommandHandler(
    'assistant.history',
    () =>
      void history.show({
        shownId: conversation?.id,
        onPick: (picked) =>
          showChat({ conversationId: picked.conversation.id }),
        about:
          panelKey && aboutLevel
            ? { heading: aboutHeading(aboutLevel), chats: about }
            : undefined,
        onAll: () => void runCommand('nav.assistant', undefined),
        allShortcut: shortcutFor('nav.assistant'),
      }),
    !onPage,
  );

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
