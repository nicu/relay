import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { useCommandHandler } from './useCommands';
import { isEditable } from './useKeymap';
import { usePersistentState } from './usePersistentState';

/** The key that puts the cursor in the history's search, outside text fields. */
export const HISTORY_SEARCH_KEY = '/';

/**
 * The Assistant page's list of chats: whether it shows
 * (`assistant.toggleHistory`, kept per window) and its search (`/`, ⌘F
 * `assistant.find`).
 */
export function useHistorySearch() {
  const [historyOpen, setHistoryOpen] = usePersistentState(
    'relay.assistant.history',
    true,
  );
  useCommandHandler('assistant.toggleHistory', () =>
    setHistoryOpen((open) => !open),
  );

  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  // Hidden, the list shows first; the search is there a frame later.
  const focusSearch = useCallback(() => {
    setHistoryOpen(true);
    requestAnimationFrame(() => {
      searchRef.current?.focus();
      searchRef.current?.select();
    });
  }, [setHistoryOpen]);
  useCommandHandler('assistant.find', focusSearch);
  // `/` is the page's view key: anywhere on it but in a field or a menu
  // (before a list's type-to-find takes it).
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== HISTORY_SEARCH_KEY || event.defaultPrevented) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditable(event.target)) return;
      if ('floating' in document.documentElement.dataset) return;
      event.preventDefault();
      event.stopPropagation();
      focusSearch();
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [focusSearch]);

  // Esc clears the search, then leaves it.
  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    if (query) setQuery('');
    else event.currentTarget.blur();
  };

  return { historyOpen, query, setQuery, searchRef, onSearchKeyDown };
}
