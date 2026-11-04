import { useEffect, useRef } from 'react';
import { showConversation } from '../../shared/assistant-chat';
import { updateAssistantChat } from './useAssistantChat';

/**
 * The Assistant page's chat, handed to the window's chat as the page goes
 * (⌘2, the sidebar, back): the chat seen last there is the one the
 * window's chat shows next.
 */
export function useChatFollowsPage(
  conversationId: string | undefined,
  // The chat's scope key: kept for its callers; the chat shows by its id.
  _scopeKey?: string | null,
) {
  const seen = useRef(conversationId);
  seen.current = conversationId;
  // Moved back with ⇧⌘A: it set the window's chat itself.
  const handed = useRef(false);
  useEffect(
    () => () => {
      const last = seen.current;
      if (!last || handed.current) return;
      updateAssistantChat((state) => showConversation(state, last));
    },
    [],
  );
  return {
    /** Move to sidebar set the window's chat: leaving changes nothing more. */
    handedBack: () => {
      handed.current = true;
    },
  };
}
