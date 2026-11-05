import { useEffect, useRef } from 'react';
import { noteFocusFrom } from './useAssistantChat';
import { canRunCommand, runCommand } from './useCommands';

/**
 * Esc inside the chat closes it (`assistant.close`; as the side panel's
 * tab, puts it behind the panel's pane, `assistant.hideTab`), unless something in
 * it took the press first (a menu closing). The ask box handles its own
 * (ProseMirror claims every Esc): it stops a turn, else leaves the box for
 * the chat (`leaveBox`), so a second Esc closes it.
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
      if (canRunCommand('assistant.hideTab'))
        void runCommand('assistant.hideTab', undefined);
      else void runCommand('assistant.close', undefined);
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
