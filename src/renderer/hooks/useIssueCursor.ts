import { createLocalStore, useLocalStore } from './localStore';

/**
 * The issue open in an issue list's right panel (My work, an epic page),
 * shared by the list and the panel. `view` is the page it was opened on, so
 * another page's panel never shows it.
 */
export interface IssueCursor {
  view: string | null;
  key: string | null;
}

/** The Timesheet's worklogs, as the cursor's `view`: the selected one's issue. */
export { WEEK_CURSOR_VIEW } from '../../shared/pages';

/** An epic page's list, as the cursor's `view` (in place or in its tab). */
export const epicCursorView = (epicKey: string) => `epic:${epicKey}`;

// One cursor per window.
const cursor = createLocalStore<IssueCursor>({ view: null, key: null });

function set(next: IssueCursor) {
  const now = cursor.get();
  if (next.view === now.view && next.key === now.key) return;
  cursor.set(next);
}

/** Which issue the issue lists' panel shows, and a way to change it. */
export function useIssueCursor() {
  return [useLocalStore(cursor), set] as const;
}

/** Changes the cursor outside a component (restoring it at launch). */
export function setIssueCursor(next: IssueCursor) {
  set(next);
}

/** The cursor now, outside a component (an effect following a renamed issue). */
export function readIssueCursor(): IssueCursor {
  return cursor.get();
}

/** Hears every change of the cursor (a tab's snapshot follows it). */
export const subscribeIssueCursor = (listener: () => void) =>
  cursor.subscribe(listener);
