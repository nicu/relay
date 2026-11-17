import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import type { CommandId } from '../../shared/commands';
import { useCommandHandler } from './useCommands';
import { isEditable } from './useKeymap';

/** The key that puts the cursor in a page's list search, outside text fields. */
export const LIST_SEARCH_KEY = '/';

/**
 * A page's search over its own list (the Assistant's chats): its text, `/` anywhere on the page but in a field or a menu,
 * and the page's ⌥⌘F command, to focus it; Esc clears it, then leaves it.
 * `beforeFocus` shows what holds the field first (a hidden list).
 */
export function useListSearch(command: CommandId, beforeFocus?: () => void) {
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const focusSearch = useCallback(() => {
    beforeFocus?.();
    // Shown just now, the field is there a frame later.
    requestAnimationFrame(() => {
      searchRef.current?.focus();
      searchRef.current?.select();
    });
  }, [beforeFocus]);
  useCommandHandler(command, focusSearch);
  // `/` is the page's view key (before a list's type-to-find takes it).
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== LIST_SEARCH_KEY || event.defaultPrevented) return;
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

  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    if (query) setQuery('');
    else event.currentTarget.blur();
  };

  return { query, setQuery, searchRef, onSearchKeyDown };
}
