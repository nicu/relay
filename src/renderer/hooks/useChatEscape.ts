import { useEffect, useRef } from 'react';
import { noteFocusFrom } from './useAssistantChat';
import { runCommand } from './useCommands';

/**
 * Esc inside the floating chat folds it into its status bar tab
 * (`assistant.minimize`), unless something in it took the press first (a
 * menu closing). The ask box handles its own
 * (ProseMirror claims every Esc): it stops a turn, else leaves the box for
 * the chat (`leaveBox`), so a second Esc folds it away.
 */
export function useChatEscape() {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      if ((event.target as Element).closest('[contenteditable="true"]')) return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
        return;
      }
      event.preventDefault();
      void runCommand('assistant.minimize', undefined);
    };
    // Where focus came from, to go back to when the chat closes.
    const onFocusIn = (event: FocusEvent) => noteFocusFrom(event.relatedTarget);
    element.addEventListener('keydown', onKeyDown);
    element.addEventListener('focusin', onFocusIn);
    return () => {
      element.removeEventListener('keydown', onKeyDown);
      element.removeEventListener('focusin', onFocusIn);
    };
  }, []);
  /** Esc in the box: focus goes to the chat itself. */
  const leaveBox = () => {
    const chat = ref.current;
    chat?.focus({ preventScroll: true });
    // The editor may let focus go to the page as it handles the key.
    requestAnimationFrame(() => {
      if (chat && !chat.contains(document.activeElement)) {
        chat.focus({ preventScroll: true });
      }
    });
  };
  return { ref, leaveBox };
}
