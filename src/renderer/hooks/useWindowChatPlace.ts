import { useEffect } from 'react';
import { chatShownAt, type ChatShown } from '../../shared/assistant-chat';
import type { InboxItem } from '../../shared/data/inbox';
import type { PageView } from '../../shared/pages';
import {
  chatHasFocus,
  closeChat,
  minimiseChat,
  openChat,
  readAssistantChat,
  requestChatFocus,
  showChat,
  useAssistantChat,
} from './useAssistantChat';
import { runCommand, useCommandHandler } from './useCommands';

/**
 * The window's chat from outside it (docs/assistant.md › Where it shows):
 * where it shows now, ⌘J (`assistant.toggleSidebar`: shows it with its box
 * focused, or closes it when focus is already in it), floating or docking
 * it, minimising and closing it, `issue.openConversation` (an issue's
 * newest chat, docked or floating where the chat was), and an Inbox item
 * with a draft to review opening it. Docked while the side panel is hidden,
 * it waits as its pill; the pill or ⌘J opens the panel again. The
 * Assistant page shows chats itself, so the chat hides there.
 */
export function useWindowChatPlace({
  page,
  inboxItem,
  assistantOn,
  inspectorOpen,
  showInspector,
}: {
  page: PageView;
  inboxItem: InboxItem | undefined;
  assistantOn: boolean;
  inspectorOpen: boolean;
  showInspector: () => void;
}): ChatShown {
  const state = useAssistantChat();
  const onPage = page.id === 'assistant';
  const shown = chatShownAt(state, {
    hidden: !assistantOn || onPage,
    inspectorOpen,
  });

  // Shows the chat where it was (docked, with the side panel), its box
  // focused.
  const show = () => {
    if (readAssistantChat().place === 'dock') showInspector();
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
      // Shown: focus it, or close it once focus is already in it.
      if ((shown === 'dock' || shown === 'float') && chatHasFocus()) {
        closeChat();
      } else {
        show();
      }
    },
    assistantOn,
  );
  // No model yet: ⌘J (and the title bar's ✦) sets one up.
  useCommandHandler(
    'assistant.toggleSidebar',
    () => void runCommand('settings.open', { section: 'model' }),
    !assistantOn,
  );
  useCommandHandler(
    'assistant.toggleFloat',
    () => {
      const place = shown === 'float' ? 'dock' : 'float';
      if (place === 'dock') showInspector();
      openChat(place);
      requestChatFocus();
    },
    assistantOn && !onPage,
  );
  useCommandHandler(
    'assistant.dock',
    () => {
      showInspector();
      openChat('dock');
      requestChatFocus();
    },
    assistantOn && shown !== 'dock' && !onPage,
  );
  useCommandHandler('assistant.minimise', minimiseChat, shown === 'float');
  useCommandHandler('assistant.close', closeChat, shown !== null);

  // The issue's newest chat, shown where the chat was (not on its page).
  useCommandHandler('issue.openConversation', ({ key }) => {
    if (onPage) void runCommand('nav.back', undefined);
    showChat({ key });
    if (readAssistantChat().place === 'dock') showInspector();
    requestChatFocus();
  });

  // An Inbox item with an Assistant draft to review opens the chat, once
  // as the cursor lands on it; a chat pinned elsewhere offers to switch.
  const reviewKey = inboxItem?.ask?.review ? inboxItem.issue?.key : undefined;
  useEffect(() => {
    // Shown, not focused: the cursor stays in the Inbox.
    if (!reviewKey || !assistantOn) return;
    if (readAssistantChat().place === 'dock') showInspector();
    openChat();
    // Once per item, not each time the panel changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inboxItem?.id, reviewKey]);

  return shown;
}
