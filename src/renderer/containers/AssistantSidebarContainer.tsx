import { useEffect, useRef, type ReactNode } from 'react';
import type { ConversationDetail } from '../../shared/conversations';
import { formatAge } from '../../shared/format';
import {
  useConversation,
  useConversations,
  useIssueConversation,
} from '../data/useConversations';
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
import { AssistantSidebarLayout } from '../layouts/AssistantSidebarLayout';
import { AssistantRecipesPresenter } from '../presenters/AssistantRecipesPresenter';
import { AssistantSidebarHeaderPresenter } from '../presenters/AssistantSidebarHeaderPresenter';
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
 * the Recipes strip, the chat, and its composer. It shows the scope's
 * newest chat, or the one picked (History, Move to sidebar, New chat)
 * while its scope is shown. The chat and its box are the ones the
 * Assistant page draws. Handles `assistant.history`,
 * `assistant.newSidebarChat`, `assistant.openInMain` and, through
 * `useAssistantRecipes`, `assistant.recipes` (All…, `/` in the box).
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

  // The chat shown: the one picked while its scope is shown (a general
  // one until the selection changes), else the scope's newest.
  const { chosen } = useAssistantSide();
  const pick =
    chosen && (chosen.scopeKey === null || chosen.scopeKey === key)
      ? chosen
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

  // A picked chat lasts while its scope is shown: leaving it drops it.
  const shownKey = useRef(key);
  useEffect(() => {
    const previous = shownKey.current;
    shownKey.current = key;
    if (previous === key || !chosen) return;
    if (chosen.scopeKey === null || chosen.scopeKey === previous) {
      clearChosenChat();
    }
  }, [key, chosen]);
  useEffect(() => {
    if (pickGone) clearChosenChat();
  }, [pickGone]);

  const place: ConversationPlace = conversation?.issueKey
    ? { issueKey: conversation.issueKey, detail }
    : detail
      ? { issueKey: undefined, detail }
      : { issueKey: key, detail: null };
  // A chat started here (a new one, or the issue's first) stays shown.
  const keepShown = (id: string) => {
    if (fresh) showInSidebar(id, key);
  };

  // Recipes: the strip's first few, All… and `/` for every one; each runs
  // in the chat shown (a new chat starts with it).
  const recipes = useAssistantRecipes({
    place: scope.kind === 'inboxItem' ? 'inbox' : 'issue',
    issueKey: key,
    conversation,
    onStarted: keepShown,
  });

  // History: this issue's chats; the pick shows here.
  const history = useMenuButton();
  useCommandHandler('assistant.history', () => {
    const entries: MenuEntry[] = [
      { header: `Chats on ${key}` },
      ...chats.map(
        (chat): MenuEntry => ({
          label: chat.conversation.title || 'Untitled chat',
          meta: formatAge(chat.last?.at ?? chat.conversation.updatedAt, now),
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

  return (
    <AssistantSidebarLayout
      name={`assistant:${key}`}
      header={<AssistantSidebarHeaderPresenter sideSwitch={sideSwitch} />}
      toolbar={
        <AssistantToolbarPresenter
          issueKey={conversation ? conversation.issueKey : key}
          title={(!fresh && conversation?.title) || 'new chat'}
          newChatShortcut={shortcutFor('assistant.newSidebarChat')}
          onNewChat={() =>
            void runCommand('assistant.newSidebarChat', undefined)
          }
          historyRef={history.buttonRef}
          historyOpen={history.open}
          onHistory={() => void runCommand('assistant.history', undefined)}
          openInMainShortcut={shortcutFor('assistant.openInMain')}
          onOpenInMain={
            conversation
              ? () => void runCommand('assistant.openInMain', undefined)
              : undefined
          }
        />
      }
      recipes={
        recipes.strip.length > 0 && (
          <AssistantRecipesPresenter
            recipes={recipes.strip}
            onRun={recipes.run}
            allRef={recipes.all.buttonRef}
            allOpen={recipes.all.open}
            onAll={() => void runCommand('assistant.recipes', undefined)}
          />
        )
      }
      // The strip offers the recipes: no starter cards here.
      messages={<ConversationContainer {...place} />}
      composer={
        <ConversationComposerContainer {...place} onStarted={keepShown} />
      }
    />
  );
}
