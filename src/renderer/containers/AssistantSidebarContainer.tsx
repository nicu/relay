import { useEffect, useRef, type ReactNode } from 'react';
import { chatState } from '../../shared/assistant';
import type { ConversationDetail } from '../../shared/conversations';
import { formatAge } from '../../shared/format';
import {
  useConversation,
  useConversations,
  useIssueConversation,
} from '../data/useConversations';
import { useIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import {
  clearChosenChat,
  showInSidebar,
  showNewChat,
  showSide,
  useAssistantSide,
  type AssistantScope,
} from '../hooks/useAssistantSide';
import { useAssistantRecipes } from '../hooks/useAssistantRecipes';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useMenuButton, type MenuEntry } from '../hooks/useContextMenu';
import { selectConversation } from '../hooks/useConversationCursor';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { AssistantSidebarLayout } from '../layouts/AssistantSidebarLayout';
import { issueTypeView } from '../view/issueShape';
import { AssistantSidebarHeaderPresenter } from '../presenters/AssistantSidebarHeaderPresenter';
import { ChatStatePresenter } from '../presenters/ChatStatePresenter';
import { AssistantToolbarPresenter } from '../presenters/AssistantToolbarPresenter';
import { ConversationComposerContainer } from './ConversationComposerContainer';
import {
  ConversationContainer,
  type ConversationPlace,
} from './ConversationContainer';

/**
 * The side panel's Assistant (reference/assistant-current §1, §6), scoped
 * to what the page has selected: the header (the switch only), the
 * toolbar row (`KEY · chat title`; New chat, History, Open in main area),
 * the chat (its starter cards while empty), and its composer. It shows the
 * chat picked for the issue (History, Move to sidebar, New chat), the same
 * in every view that selects it, else the issue's newest; a general chat
 * moved here shows until the selection changes. The chat and its box are
 * the ones the
 * Assistant page draws. Handles `assistant.history`,
 * `assistant.newSidebarChat`, `assistant.deleteSidebarChat`,
 * `assistant.openInMain` and, through
 * `useAssistantRecipes`, `assistant.recipes` (`/` in the box, ⌘K).
 */
export function AssistantSidebarContainer({
  scope,
  sideSwitch,
}: {
  scope: AssistantScope;
  /** The side panel's one switch, for this header's `tabs`. */
  sideSwitch: ReactNode;
}) {
  const key = scope.key;
  const { shortcutFor } = usePlatform();
  const chats = useConversations({ issueKey: key }).data ?? [];
  const now = useNow(60_000);

  // The chat shown: a general one moved beside the selection, else the
  // one picked for this issue, else the issue's newest.
  const side = useAssistantSide();
  const pick =
    side.general !== null
      ? { conversationId: side.general }
      : key in side.chats
        ? { conversationId: side.chats[key] }
        : null;
  const fresh = !!pick && pick.conversationId === null;
  const latest = useIssueConversation(key);
  const picked = useConversation(pick?.conversationId ?? '');
  const pickGone =
    !!pick?.conversationId && picked.status === 'ready' && !picked.data;
  const detail: ConversationDetail | null = fresh
    ? null
    : pick?.conversationId && !pickGone
      ? (picked.data ?? null)
      : (latest.data ?? null);
  const conversation = detail?.conversation;

  // An issue's pick stays with the issue; a general chat goes with the
  // selection it was moved beside.
  const shownKey = useRef(key);
  const general = side.general !== null;
  useEffect(() => {
    const previous = shownKey.current;
    shownKey.current = key;
    if (previous !== key && general) clearChosenChat();
  }, [key, general]);
  useEffect(() => {
    if (pickGone) clearChosenChat(key);
  }, [pickGone, key]);

  const place: ConversationPlace = conversation?.issueKey
    ? { issueKey: conversation.issueKey, detail }
    : detail
      ? { issueKey: undefined, detail }
      : {
          issueKey: key,
          detail: null,
          // Picked but not loaded yet: that chat's turn, not the issue's.
          conversationId: pick?.conversationId ?? undefined,
          fresh,
        };
  // A chat started here (a new one, or the issue's first) stays shown.
  const keepShown = (id: string) => {
    if (fresh) showInSidebar(id, key);
  };

  // Recipes: the empty chat's starter cards, and `/` for every one; each
  // runs in the chat shown (a new chat starts with it).
  const recipes = useAssistantRecipes({
    place: scope.kind === 'inboxItem' ? 'inbox' : 'issue',
    issueKey: key,
    conversation,
    onStarted: keepShown,
  });

  // History: this issue's chats, each with its state; the pick shows here.
  const turns = useStore('assistant.turns');
  const chatMark = (chat: (typeof chats)[number]) => {
    const state = chatState(turns, chat.conversation.id, chat.hasDraft);
    return state && <ChatStatePresenter state={state} />;
  };
  const history = useMenuButton();
  useCommandHandler('assistant.history', () => {
    const entries: MenuEntry[] = [
      { header: `Chats on ${key}` },
      ...chats.map(
        (chat): MenuEntry => ({
          label: chat.conversation.title || 'Untitled chat',
          meta: formatAge(chat.last?.at ?? chat.conversation.updatedAt, now),
          status: chatMark(chat),
          checked: chat.conversation.id === conversation?.id,
          run: () => showInSidebar(chat.conversation.id, key),
        }),
      ),
      ...(chats.length > 0 ? [{ separator: true } as const] : []),
      {
        label: 'New chat',
        run: () => void runCommand('assistant.newSidebarChat', undefined),
      },
    ];
    void history.show(entries, { label: `Chats on ${key}` });
  });
  useCommandHandler('assistant.newSidebarChat', () => showNewChat(key));
  // The toolbar's Delete: the chat shown goes (an undo step) and the next
  // in History shows (the one before it if it was the last; else a new
  // chat).
  const remove = useMutation('conversationDelete');
  const deleteShown = () => {
    if (!conversation) return;
    const at = chats.findIndex((c) => c.conversation.id === conversation.id);
    const next = chats[at + 1] ?? chats[at - 1];
    void remove.run({ ids: [conversation.id] });
    if (next && next.conversation.id !== conversation.id)
      showInSidebar(next.conversation.id, key);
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

  // The toolbar's issue: its type leads the key.
  const toolbarKey = conversation ? conversation.issueKey : key;
  const toolbarIssue = useIssueDetails(toolbarKey ?? '').data?.issue;

  return (
    <AssistantSidebarLayout
      name={`assistant:${key}`}
      header={<AssistantSidebarHeaderPresenter sideSwitch={sideSwitch} />}
      toolbar={
        <AssistantToolbarPresenter
          issueKey={toolbarKey}
          type={issueTypeView(toolbarIssue?.type)}
          title={(!fresh && conversation?.title) || 'new chat'}
          newChatShortcut={shortcutFor('assistant.newSidebarChat')}
          onNewChat={() =>
            void runCommand('assistant.newSidebarChat', undefined)
          }
          historyRef={history.buttonRef}
          historyOpen={history.open}
          onHistory={() => void runCommand('assistant.history', undefined)}
          onDelete={
            conversation
              ? () => void runCommand('assistant.deleteSidebarChat', undefined)
              : undefined
          }
          openInMainShortcut={shortcutFor('assistant.openInMain')}
          onOpenInMain={
            conversation
              ? () => void runCommand('assistant.openInMain', undefined)
              : undefined
          }
        />
      }
      messages={
        <ConversationContainer
          {...place}
          starters={recipes.starters}
          onStarter={recipes.run}
        />
      }
      composer={
        <ConversationComposerContainer {...place} onStarted={keepShown} />
      }
    />
  );
}
