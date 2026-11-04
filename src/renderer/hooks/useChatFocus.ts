import { useLayoutEffect, type RefObject } from 'react';
import { useChatFocusRequest } from './useAssistantChat';

/** The last focus request a chat answered, across its mounts. */
let answered = 0;

/**
 * Focus into the chat's box when asked (⌘J, Open chat, the place switch),
 * now or once the chat shows after the request.
 */
export function useChatFocus(panel: RefObject<HTMLElement | null>) {
  const request = useChatFocusRequest();
  // Before paint, so a key typed right after ⌘J lands in the box.
  useLayoutEffect(() => {
    if (request <= answered) return;
    const box = panel.current?.querySelector<HTMLElement>(
      '[contenteditable="true"]',
    );
    if (box) {
      answered = request;
      box.focus();
      return;
    }
    // The editor mounts a moment after the chat: try once it has.
    const frame = requestAnimationFrame(() => {
      answered = request;
      panel.current
        ?.querySelector<HTMLElement>('[contenteditable="true"]')
        ?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [request, panel]);
}
