import { useSyncExternalStore } from 'react';

/**
 * The issue open in an issue list's right panel (My work, an epic page),
 * shared by the list and the panel. `view` is the page it was opened on, so
 * another page's panel never shows it.
 */
export interface IssueCursor {
  view: string | null;
  key: string | null;
}

/** The Week page's worklogs, as the cursor's `view`: the selected one's issue. */
export const WEEK_CURSOR_VIEW = 'week';

/** An epic page's list, as the cursor's `view` (in place or in its tab). */
export const epicCursorView = (epicKey: string) => `epic:${epicKey}`;

// One cursor per window.
let cursor: IssueCursor = { view: null, key: null };
const listeners = new Set<() => void>();

function set(next: IssueCursor) {
  if (next.view === cursor.view && next.key === cursor.key) return;
  cursor = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Which issue the issue lists' panel shows, and a way to change it. */
export function useIssueCursor() {
  const value = useSyncExternalStore(subscribe, () => cursor);
  return [value, set] as const;
}

/** Changes the cursor outside a component (restoring it at launch). */
export function setIssueCursor(next: IssueCursor) {
  set(next);
}

/** The cursor now, outside a component (an effect following a renamed issue). */
export function readIssueCursor(): IssueCursor {
  return cursor;
}
