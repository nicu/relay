import { useEffect, useEffectEvent } from 'react';
import { chatAbout, closeTab, pressTab } from '../../shared/assistant-chat';
import type { InboxItem } from '../../shared/data/inbox';
import type { PageView } from '../../shared/pages';
import {
  chatHasFocus,
  closeChat,
  hideChat,
  openChat,
  readAssistantChat,
  requestChatFocus,
  showChat,
  updateAssistantChat,
  useAssistantChat,
} from './useAssistantChat';
import { runCommand, useCommandHandler } from './useCommands';

/**
 * The window's chat from outside it (docs/assistant.md › Where it shows):
 * whether the floating chat shows, ⌘J (`assistant.toggleSidebar`: shows it
 * with its box focused, or folds it into its tab when focus is already in
 * it), Minimise, Close, the status bar's tabs (`assistant.showTab`,
 * `assistant.closeTab`), ✦ (`assistant.chatAbout`: a new chat about what a
 * side panel shows), `issue.openConversation`, and an Inbox item with a
 * draft to review showing its chat. The Assistant page shows chats itself,
 * so the floating chat hides there.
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

  const show = () => {
    openChat();
    requestChatFocus();
  };
  useCommandHandler(
    'assistant.toggleSidebar',
    () => {
      if (onPage) {
        void runCommand('assistant.moveToSidebar', undefined);
        return;
      }
      if (shown && chatHasFocus()) hideChat();
      else show();
    },
    assistantOn,
  );
  // No model yet: ⌘J (and ✦) sets one up.
  useCommandHandler(
    'assistant.toggleSidebar',
    () => void runCommand('settings.open', { section: 'model' }),
    !assistantOn,
  );
  useCommandHandler('assistant.minimise', hideChat, shown);
  useCommandHandler('assistant.close', closeChat, shown);

  // The status bar's tabs: a press shows its chat or folds it away.
  useCommandHandler(
    'assistant.showTab',
    ({ conversationId }) => {
      if (onPage) {
        void runCommand('assistant.showConversation', { id: conversationId });
        return;
      }
      const next = pressTab(readAssistantChat(), conversationId);
      if (next.open) {
        updateAssistantChat(next);
        requestChatFocus();
      } else hideChat();
    },
    assistantOn,
  );
  useCommandHandler(
    'assistant.closeTab',
    ({ conversationId }) =>
      updateAssistantChat((now) => closeTab(now, conversationId)),
    assistantOn,
  );

  // ✦ in a side panel: a new chat about what it shows, its box focused.
  const chatAboutKey = (key: string | null) => {
    if (onPage) void runCommand('nav.back', undefined);
    updateAssistantChat((now) => chatAbout(now, key));
    requestChatFocus();
  };
  useCommandHandler(
    'assistant.chatAbout',
    ({ key }) => chatAboutKey(key),
    assistantOn,
  );
  // No model yet: ✦ sets one up, as ⌘J does.
  useCommandHandler(
    'assistant.chatAbout',
    () => void runCommand('settings.open', { section: 'model' }),
    !assistantOn,
  );
  useCommandHandler('issue.openConversation', ({ key }) => chatAboutKey(key));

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
