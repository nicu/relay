import { createLocalStore, useLocalStore } from './localStore';
import { useCommandHandler } from './useCommands';
import { setIssueCursor } from './useIssueCursor';

/**
 * The peek (docs/ui-structure.md › Page layouts): the issue beside a list,
 * following its cursor, until Space or Esc closes it. Kept as the page it
 * was opened on, so another page (or tab) shows none, and a tab's snapshot
 * brings it back with the cursor.
 */
const peek = createLocalStore<string | null>(null);

const set = (page: string | null) => {
  if (peek.get() !== page) peek.set(page);
};

/** Whether a peek is open on `page`, and a way to open or close it there. */
export function usePeek(page: string) {
  const open = useLocalStore(peek) === page;
  return [open, (next: boolean) => set(next ? page : null)] as const;
}

/** The page a peek is open on, outside a component (a tab's snapshot). */
export const readPeek = () => peek.get();

/** Opens a peek on a page, or closes it (null), outside a component. */
export const setPeek = (page: string | null) => set(page);

/** Hears every change (a tab's snapshot follows it). */
export const subscribePeek = (listener: () => void) => peek.subscribe(listener);

/**
 * Where a peek opens its issue: a Jira change or worklog it was opened at
 * (a signal's `panel.showEvent`), for that issue only. `n` counts the
 * openings, so the same signal opened twice scrolls to it again.
 */
export interface PeekFocus {
  key: string;
  id?: string;
  comment?: string;
  at: number;
  tab?: 'activity' | 'worklogs';
  n: number;
}

const focus = createLocalStore<PeekFocus | null>(null);

/** The focus of the issue peeked, when it has one. */
export function usePeekFocus(key: string | null) {
  const shown = useLocalStore(focus);
  return shown && shown.key === key ? shown : null;
}

/**
 * `panel.showEvent` on a page with a peek (Activity, Standup): the signal's
 * issue peeked at it, under the page's list cursor `view`.
 */
export function usePeekEvents(page: string, view: string | null) {
  const [, setPeeking] = usePeek(page);
  useCommandHandler(
    'panel.showEvent',
    ({ key, id, at, tab }) => {
      if (!view) return;
      const last = focus.get();
      focus.set({
        key,
        ...(id ? { id } : {}),
        ...(tab ? { tab } : {}),
        at,
        n: (last?.n ?? 0) + 1,
      });
      setIssueCursor({ view, key });
      setPeeking(true);
    },
    view !== null,
  );
}
