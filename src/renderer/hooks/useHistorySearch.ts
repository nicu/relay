import { useCallback } from 'react';
import { useCommandHandler } from './useCommands';
import { LIST_SEARCH_KEY, useListSearch } from './useListSearch';
import { usePersistentState } from './usePersistentState';

/** The key that puts the cursor in the history's search, outside text fields. */
export const HISTORY_SEARCH_KEY = LIST_SEARCH_KEY;

/**
 * The Assistant page's list of chats: whether it shows
 * (`assistant.toggleHistory`, kept per window) and its search (`/`, ⌥⌘F
 * `assistant.find`; `useListSearch`), which shows the list first.
 */
export function useHistorySearch() {
  const [historyOpen, setHistoryOpen] = usePersistentState(
    'relay.assistant.history',
    true,
  );
  useCommandHandler('assistant.toggleHistory', () =>
    setHistoryOpen((open) => !open),
  );
  const showHistory = useCallback(() => setHistoryOpen(true), [setHistoryOpen]);
  const search = useListSearch('assistant.find', showHistory);
  return { historyOpen, ...search };
}
