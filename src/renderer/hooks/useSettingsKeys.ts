import { useEffect, useRef, type RefObject } from 'react';
import { useCommandHandler } from './useCommands';

/**
 * The Settings sheet's keys: Esc closes (or first clears the search); find
 * (`page.find`, ⌘F) focuses the search. Only for keys meant for the sheet,
 * not for the palette or a dialog over it (`held`). Bubble phase, so
 * anything inside that handles a key first (a shortcut being recorded, a
 * menu's Esc) keeps it; keys pressed in a recorder (a shortcut, the
 * shortcuts search by keys) never reach the sheet.
 */
export function useSettingsKeys({
  sheetRef,
  searchRef,
  query,
  held,
  onClearQuery,
  onClose,
}: {
  sheetRef: RefObject<HTMLElement | null>;
  searchRef: RefObject<HTMLInputElement | null>;
  query: string;
  /** Something over the sheet has the keys. */
  held: boolean;
  onClearQuery: () => void;
  onClose: () => void;
}) {
  const keys = useRef({ query, held, onClearQuery, onClose });
  keys.current = { query, held, onClearQuery, onClose };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      const target = event.target as Node | null;
      const inside =
        target === document.body || !!sheetRef.current?.contains(target);
      if (!inside || keys.current.held) return;
      if (target instanceof Element && target.closest('[data-recording]'))
        return;
      if (event.key === 'Escape') {
        event.preventDefault();
        if (target === searchRef.current && keys.current.query) {
          keys.current.onClearQuery();
        } else keys.current.onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sheetRef, searchRef]);
  // Find (⌘F) under the sheet is its search: the page's find waits while a
  // modal is up (useFindInPage).
  useCommandHandler(
    'page.find',
    () => {
      searchRef.current?.focus();
      searchRef.current?.select();
    },
    !held,
  );
}
