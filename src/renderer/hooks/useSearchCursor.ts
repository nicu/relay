import { createLocalStore, useLocalStore } from './localStore';
import type { SearchRow } from '../view-models/searchPage';

/**
 * The Search page's cursor, one per window: the row selected (its key and
 * what it is, which the preview panel draws), and a count bumped to ask
 * the page's field for focus (`search.show`, the sidebar's Search).
 */
export interface SearchCursor {
  key: string | null;
  row: SearchRow | null;
  focusField: number;
}

const cursor = createLocalStore<SearchCursor>({
  key: null,
  row: null,
  focusField: 0,
});

/** The Search page's selected row, and its field's focus requests. */
export const useSearchCursor = () => useLocalStore(cursor);

/** Selects a row (the preview panel shows it); null: none. */
export function selectSearchRow(key: string | null, row: SearchRow | null) {
  const now = cursor.get();
  if (now.key === key && now.row === row) return;
  cursor.set({ ...now, key, row });
}

/** Asks the Search page's field for focus. */
export function focusSearchField() {
  const now = cursor.get();
  cursor.set({ ...now, focusField: now.focusField + 1 });
}
