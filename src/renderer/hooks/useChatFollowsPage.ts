import { useEffect, useRef } from 'react';
import { pinChat } from '../../shared/assistant-chat';
import { updateAssistantChat } from './useAssistantChat';

/**
 * The Assistant page's chat, handed to the window's chat as the page goes
 * (⌘2, the sidebar, back): the chat seen last there is the one the
 * window's chat shows next, as a pinned tab (as a Chats pick is), so the
 * next page's selection doesn't swap it away.
 */
export function useChatFollowsPage(
  conversationId: string | undefined,
  scopeKey: string | null,
) {
  const seen = useRef({ conversationId, scopeKey });
  seen.current = { conversationId, scopeKey };
  // Moved back with ⇧⌘A: it set the window's chat itself.
  const handed = useRef(false);
  useEffect(
    () => () => {
      const { conversationId: last, scopeKey: key } = seen.current;
      if (!last || handed.current) return;
      // Held, so the next page's selection doesn't swap it away.
      updateAssistantChat((state) =>
        pinChat(state, { key, conversationId: last }),
      );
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
