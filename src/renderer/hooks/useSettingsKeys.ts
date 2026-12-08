import { useEffect, useRef, type RefObject } from 'react';
import { useCommandHandler } from './useCommands';

/** Where Settings' keys count: its page and its sidebar. */
const SETTINGS_AREAS =
  '[data-testid="settings-main"],[data-testid="settings-nav"]';

/**
 * A settings page's keys: Esc goes back to the app (or first clears the
 * search); find (`page.find`, ⌘F) focuses the sidebar's search. Only for
 * keys meant for Settings, not for the palette or a dialog over it
 * (`held`). Bubble phase, so anything inside that handles a key first (a
 * shortcut being recorded, a menu's Esc) keeps it; keys pressed in a
 * recorder (a shortcut, the shortcuts search by keys) never reach it.
 */
export function useSettingsKeys({
  searchRef,
  query,
  held,
  onClearQuery,
  onBack,
}: {
  searchRef: RefObject<HTMLInputElement | null>;
  query: string;
  /** Something over the page has the keys. */
  held: boolean;
  onClearQuery: () => void;
  onBack: () => void;
}) {
  const keys = useRef({ query, held, onClearQuery, onBack });
  keys.current = { query, held, onClearQuery, onBack };
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.key !== 'Escape') return;
      const target = event.target as Node | null;
      const inside =
        target === document.body ||
        (target instanceof Element && !!target.closest(SETTINGS_AREAS));
      if (!inside || keys.current.held) return;
      if (target instanceof Element && target.closest('[data-recording]'))
        return;
      event.preventDefault();
      if (target === searchRef.current && keys.current.query) {
        keys.current.onClearQuery();
      } else keys.current.onBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchRef]);
  // Find (⌘F) on a settings page is its search.
  useCommandHandler(
    'page.find',
    () => {
      searchRef.current?.focus();
      searchRef.current?.select();
    },
    !held,
  );
}
