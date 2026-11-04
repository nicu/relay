import { useRef, type ReactNode } from 'react';
import {
  activeTab,
  chatScopeKey,
  newChat,
  showTab,
  togglePin,
  unpinTab,
  type TrailLevel,
} from '../../shared/assistant-chat';
import { neighbourOf } from '../../shared/conversation-place';
import type {
  ConversationFilter,
  ConversationSummary,
} from '../../shared/conversations';
import { useConversations } from '../data/useConversations';
import { useMutation } from '../data/useMutation';
import {
  chatHistoryEntries,
  groupHeading,
  newChatLabel,
  recentChats,
  type ChatGroup,
} from '../view-models/assistantChat';
import {
  requestChatFocus,
  showChat,
  updateAssistantChat,
} from './useAssistantChat';
import { runCommand, useCommandHandler } from './useCommands';
import { useMenuButton, type MenuEntry } from './useContextMenu';
import { selectConversation } from './useConversationCursor';
import { setNewChatAbout } from './useNewChatScope';
import { useNow } from './useNow';
import { usePlatform } from './usePlatform';
import type { WindowChat } from './useWindowChat';

/** A trail level's chats; none for a level the chat doesn't have. */
function useLevelChats(filter: ConversationFilter, on: boolean) {
  // `-` matches no issue.
  return useConversations(on ? filter : { issueKey: '-' }).data ?? [];
}

/**
 * The shown chat's commands: Chats (`assistant.history`, grouped by its
 * scope's levels; a pick opens as a pinned tab), New chat, its tabs
 * (`assistant.showTab`, `assistant.switchChat` for the selection's, pin and
 * unpin), Delete and Open in main area. Returns Chats' menu button.
 */
export function useChatCommands(
  chat: WindowChat,
  markOf: (chat: ConversationSummary) => ReactNode,
) {
  const { trail, conversation, current, key } = chat;
  const selectionKey = chat.selection?.key ?? null;
  const { shortcutFor } = usePlatform();
  const now = useNow(60_000);
  const history = useMenuButton();

  // Chats: a group per trail level, then General.
  const levelKey = (kind: string) => trail.find((l) => l.kind === kind)?.key;
  const issueKey = levelKey('issue') ?? undefined;
  const epicKey = levelKey('epic') ?? undefined;
  const projectKey = levelKey('project')?.slice('project:'.length);
  const ruleId = levelKey('rule')?.slice('rule:'.length);
  const ofIssue = useLevelChats({ issueKey }, !!issueKey);
  const ofEpic = useLevelChats({ issueKey: epicKey }, !!epicKey);
  const ofProject = useLevelChats({ projectKey }, !!projectKey);
  const ofRule = useLevelChats({ ruleId }, !!ruleId);
  const general = (useConversations({ kind: 'general' }).data ?? []).filter(
    (c) => chatScopeKey(c.conversation) === null,
  );
  const byLevel: Record<TrailLevel['kind'], readonly ConversationSummary[]> = {
    issue: ofIssue,
    epic: ofEpic,
    project: ofProject,
    rule: ofRule,
    general,
  };
  const chatsOf = (kind: TrailLevel['kind']) => byLevel[kind];
  const groups: ChatGroup[] = [
    ...[...trail]
      .reverse()
      .flatMap((level) =>
        level.kind === 'general'
          ? []
          : [{ heading: groupHeading(level), chats: chatsOf(level.kind) }],
      ),
    { heading: 'General', chats: general },
  ];
  const all = useConversations().data ?? [];
  const level = trail.find((l) => l.current);
  useCommandHandler('assistant.history', () => {
    const shownGroups = groups.slice(0, -1);
    const recent = recentChats(all, shownGroups).filter(
      (c) => chatScopeKey(c.conversation) !== null,
    );
    void history.show(
      chatHistoryEntries({
        groups: [
          ...shownGroups,
          { heading: 'Recent', chats: recent, keyed: true },
          groups[groups.length - 1],
        ],
        shownId: conversation?.id,
        now,
        markOf: markOf as (
          chat: ConversationSummary,
        ) => Extract<MenuEntry, { label: string }>['status'],
        onPick: (picked) =>
          showChat({
            key: chatScopeKey(picked.conversation),
            conversationId: picked.conversation.id,
          }),
        newLabel: newChatLabel(level),
        onNew: () => void runCommand('assistant.newSidebarChat', undefined),
        onAll: () => void runCommand('nav.assistant', undefined),
        allShortcut: shortcutFor('nav.assistant'),
      }),
      { label: 'Chats', search: 'Search chats…' },
    );
  });

  useCommandHandler('assistant.newSidebarChat', () =>
    updateAssistantChat((state) => newChat(state, selectionKey)),
  );
  useCommandHandler('assistant.showTab', ({ index }) => {
    updateAssistantChat((state) => showTab(state, index));
    requestChatFocus();
  });
  useCommandHandler('assistant.switchChat', () => {
    updateAssistantChat((state) => showTab(state, null));
    requestChatFocus();
  });
  useCommandHandler('assistant.unpinTab', ({ index }) =>
    updateAssistantChat((state) => unpinTab(state, index)),
  );
  useCommandHandler('assistant.togglePin', () =>
    updateAssistantChat((state) => togglePin(state, selectionKey, current)),
  );

  // Delete: the chat shown goes (an undo step) and the next of its scope
  // shows (the one before it if it was the last; else a new chat).
  const remove = useMutation('conversationDelete');
  const scopeChats = useRef<readonly ConversationSummary[]>([]);
  scopeChats.current = chatsOf(level?.kind ?? 'general');
  useCommandHandler(
    'assistant.deleteSidebarChat',
    () => {
      if (!conversation) return;
      const chats = scopeChats.current;
      const at = chats.findIndex((c) => c.conversation.id === conversation.id);
      const next = neighbourOf(chats, at);
      void remove.run({ ids: [conversation.id] });
      const nextId = next?.conversation.id ?? null;
      // A pinned tab holds the next; the selection's shows its newest.
      updateAssistantChat((state) => {
        const at = activeTab(state, selectionKey);
        if (at !== null) {
          return {
            ...state,
            tabs: state.tabs.map((tab, i) =>
              i === at ? { key, conversationId: nextId } : tab,
            ),
          };
        }
        return key === null ? { ...state, general: nextId } : state;
      });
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
