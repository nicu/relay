import { useEffect, useEffectEvent } from 'react';
import {
  chatAbout,
  issuesKey,
  keyScope,
  newChat,
} from '../../shared/assistant-chat';
import { currentPaletteSelection } from './usePaletteContext';
import type { InboxItem } from '../../shared/data/inbox';
import type { PageView } from '../../shared/pages';
import {
  chatHasFocus,
  closeChat,
  hideChat,
  openChat,
  requestChatFocus,
  showChat,
  updateAssistantChat,
  useAssistantChat,
} from './useAssistantChat';
import { runCommand, useCommandHandler } from './useCommands';
import {
  selectConversation,
  useConversationCursor,
} from './useConversationCursor';
import { setNewChatAbout } from './useNewChatScope';
import { tagNextNewChat } from './useNewChatTag';

/**
 * The window's chat from outside it (docs/assistant.md › Where it shows):
 * `assistant.open`, its one entry, where the chat is (the floating chat, or
 * the Assistant page while it shows, never leaving it): a chat by id, a new
 * chat about a subject, or ⌘J (a new chat about the rows ticked, when
 * several are; else the chat as it was, its box focused; folded away when
 * focus is in it already). `assistant.new` off the page,
 * Minimise and Close, and an Inbox item with a draft to review showing its
 * chat. Moving the chat to its other size is the page's
 * (`AssistantChatContainer`) and the window chat's (`useChatCommands`).
 */
export function useWindowChatControl({
  page,
  inboxItem,
  assistantOn,
}: {
  page: PageView;
  inboxItem: InboxItem | undefined;
  assistantOn: boolean;
}): boolean {
  const state = useAssistantChat();
  const onPage = page.id === 'assistant';
  const shown = assistantOn && !onPage && state.open;
  const [, setCursor] = useConversationCursor();

  // On the page: its own chat, never back to the page before.
  const openOnPage = (params: { chat?: string; subject?: string | null }) => {
    if (params.chat) {
      selectConversation(params.chat);
      return;
    }
    if (params.subject === undefined) return;
    const scope = keyScope(params.subject);
    setNewChatAbout(
      scope?.kind === 'project'
        ? { kind: 'project', key: scope.key }
        : { kind: 'myWork' },
    );
    if (params.subject && !scope) tagNextNewChat(params.subject);
    setCursor({ current: null, composing: true });
  };

  useCommandHandler(
    'assistant.open',
    (params) => {
      const { chat, subject, size } = params ?? {};
      // The other size is the page's and the window chat's to move.
      if (size && !(size === 'page' && onPage)) return;
      if (onPage) {
        openOnPage({ chat, subject });
        return;
      }
      if (chat) {
        showChat({ conversationId: chat });
        requestChatFocus();
        return;
      }
      if (subject !== undefined) {
        updateAssistantChat((now) => chatAbout(now, subject));
        requestChatFocus();
        return;
      }
      if (shown && chatHasFocus()) {
        hideChat();
        return;
      }
      // Several rows ticked: a new chat about them all.
      const rows = currentPaletteSelection()?.issueKeys ?? [];
      if (rows.length > 1) {
        updateAssistantChat((now) => chatAbout(now, issuesKey(rows)));
        requestChatFocus();
        return;
      }
      openChat();
      requestChatFocus();
    },
    assistantOn,
  );
  // No model yet: ⌘J (and ✦) sets one up.
  useCommandHandler(
    'assistant.open',
    () => void runCommand('settings.open', { section: 'model' }),
    !assistantOn,
  );
  // Off the page, a new chat floats; the page handles its own.
  useCommandHandler(
    'assistant.new',
    () => {
      updateAssistantChat((now) => ({ ...newChat(now), open: true }));
      requestChatFocus();
    },
    assistantOn && !onPage,
    true,
  );
  useCommandHandler('assistant.minimize', hideChat, shown);
  useCommandHandler('assistant.close', closeChat, shown);

  // An Inbox item with an Assistant draft to review shows that chat, once
  // as the cursor lands on it; focus stays in the Inbox.
  const review = inboxItem?.ask?.review;
  const showReview = useEffectEvent(() => {
    if (!review || !assistantOn) return;
    showChat({ conversationId: review.conversationId });
  });
  // Once per item, not each time the panel changes.
  useEffect(() => showReview(), [inboxItem?.id, review?.conversationId]);

  return shown;
}
