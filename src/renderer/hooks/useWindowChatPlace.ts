import { useEffect } from 'react';
import {
  chatAbout,
  chatShownAt,
  draftWords,
  keyScope,
  type ChatShown,
} from '../../shared/assistant-chat';
import type { InboxItem } from '../../shared/data/inbox';
import type { PageView } from '../../shared/pages';
import {
  chatHasFocus,
  closeChat,
  minimiseChat,
  putChatBehind,
  openChat,
  readAssistantChat,
  requestChatFocus,
  requestChatPrefill,
  showChat,
  updateAssistantChat,
  useAssistantChat,
} from './useAssistantChat';
import { titleFrom } from '../../shared/assistant-turns';
import { composerOwner } from '../../shared/conversation-place';
import { runCommand, useCommandHandler } from './useCommands';
import { moveComposerDraft, readComposerDraft } from './useComposerDraft';

/**
 * The window's chat from outside it (docs/assistant.md › Where it shows):
 * where it shows now, ⌘J (`assistant.toggleSidebar`: shows it with its box
 * focused, or closes it when focus is already in it), floating or docking
 * it or making it the side panel's tab (`assistant.showAsTab`,
 * `assistant.toggleTab`), minimising and closing it, ✦ (`assistant.chatAbout`: a new chat
 * tagging what a side panel shows), `issue.openConversation` (an issue's
 * newest chat, docked or floating where the chat was), and an Inbox item
 * with a draft to review showing its chat. Docked while the side panel is hidden,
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
    if (readAssistantChat().place !== 'float') showInspector();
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
      // Shown: focus it, or close it once focus is already in it (as a
      // tab: behind the panel's pane, its tab kept, as Esc).
      if (shown !== null && shown !== 'pill' && chatHasFocus()) {
        if (shown === 'tab') putChatBehind();
        else closeChat();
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
  // As the side panel's tab, or split under its details again.
  const showIn = (place: 'dock' | 'tab') => {
    showInspector();
    openChat(place);
    requestChatFocus();
  };
  useCommandHandler(
    'assistant.showAsTab',
    () => showIn('tab'),
    assistantOn && shown !== 'tab' && !onPage,
  );
  useCommandHandler(
    'assistant.toggleTab',
    () => showIn(readAssistantChat().place === 'tab' ? 'dock' : 'tab'),
    assistantOn && !onPage,
  );
  useCommandHandler('assistant.minimise', minimiseChat, shown === 'float');
  // Also behind the panel's pane, where × isn't drawn: ⌘K takes its tab away.
  useCommandHandler(
    'assistant.close',
    closeChat,
    assistantOn && state.open && !onPage,
  );
  useCommandHandler('assistant.hideTab', putChatBehind, shown === 'tab');

  // ✦ in a side panel: a new chat about what it shows (`chatAbout`), where
  // the chat was (not on its page), its box focused.
  const chatAboutKey = async (key: string | null) => {
    if (onPage) void runCommand('nav.back', undefined);
    // A new chat with words of the user's in its box: kept in Chats, its
    // words with it, before ✦'s chat takes the box.
    const now = readAssistantChat();
    const scope = keyScope(now.newScope);
    const owner = composerOwner({ detail: null, ...(scope ? { scope } : {}) });
    const draft = now.conversationId === null && readComposerDraft(owner);
    const words = draft ? draftWords(draft, now.prefilled) : '';
    if (words) {
      const made = await runCommand('assistant.startConversation', {
        title: titleFrom(words),
        ...(scope ? { scope } : {}),
      });
      if (made) moveComposerDraft(owner, made.conversationId);
    }
    const about = chatAbout(readAssistantChat(), key, !!words);
    updateAssistantChat(about.state);
    if (about.prefill) requestChatPrefill(about.prefill);
    show();
  };
  useCommandHandler(
    'assistant.chatAbout',
    ({ key }) => void chatAboutKey(key),
    assistantOn,
  );
  // No model yet: ✦ sets one up, as ⌘J does.
  useCommandHandler(
    'assistant.chatAbout',
    () => void runCommand('settings.open', { section: 'model' }),
    !assistantOn,
  );

  // A chat about the issue, as ✦ starts one: its box tagging it.
  useCommandHandler(
    'issue.openConversation',
    ({ key }) => void chatAboutKey(key),
  );

  // An Inbox item with an Assistant draft to review shows that chat, once
  // as the cursor lands on it.
  const review = inboxItem?.ask?.review;
  useEffect(() => {
    // Shown, not focused: the cursor stays in the Inbox.
    if (!review || !assistantOn) return;
    // As a tab it would cover the item: it waits there, behind the item.
    if (readAssistantChat().place === 'tab') {
      const { open, behind } = readAssistantChat();
      updateAssistantChat({
        conversationId: review.conversationId,
        open: true,
        behind: !open || behind,
      });
      return;
    }
    if (readAssistantChat().place === 'dock') showInspector();
    showChat({ conversationId: review.conversationId });
    // Once per item, not each time the panel changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inboxItem?.id, review?.conversationId]);

  return shown;
}
