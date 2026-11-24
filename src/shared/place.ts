// Where the main window was, kept per account so a restart reopens there
// (preference "Open to: Where you left off").

/** The page shown and what was open on it. */
export interface Place {
  /** `needs-me`, `my-work`, `issue:ONE-12`, `epic:ONE-5`… */
  page: string;
  /** The Inbox item open in its panel. */
  inboxItem?: string | null;
  /** The issue open in an issue list's panel, and the list (`view`) it was opened on. */
  issue?: { view: string | null; key: string | null } | null;
  /**
   * What each list page had open (`rules`, `skills`, `playbooks`, `errors`,
   * `captures`: its item's id). Merged by page, so one page's never drops
   * another's.
   */
  lists?: Record<string, string> | null;
  /**
   * Back and forward as kept before tabs held them: the pages visited,
   * oldest first, and the one shown. Read once, for the window's first tab.
   */
  history?: PlaceHistory | null;
  /** The tab shown (shared/tabs.ts). */
  tab?: string | null;
}

export interface PlaceHistory {
  stack: string[];
  index: number;
}

/** Pages kept for back and forward across restarts, around the one shown. */
export const HISTORY_KEPT = 50;

/**
 * A history trimmed to `HISTORY_KEPT` pages (the oldest go first, then the
 * newest past the shown one); null when it isn't one.
 */
export function normalizeHistory(value: unknown): PlaceHistory | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (!Array.isArray(v.stack) || typeof v.index !== 'number') return null;
  const stack = v.stack.filter(
    (page): page is string => typeof page === 'string' && page !== '',
  );
  if (stack.length === 0 || stack.length !== v.stack.length) return null;
  let index = Math.min(Math.max(0, Math.floor(v.index)), stack.length - 1);
  let start = Math.max(0, index - (HISTORY_KEPT - 1));
  const end = Math.min(stack.length, start + HISTORY_KEPT);
  start = Math.max(0, end - HISTORY_KEPT);
  index -= start;
  return { stack: stack.slice(start, end), index };
}

/** The list pages' open items: string ids only, null ones dropped. */
export function normalizeLists(value: unknown): Record<string, string> | null {
  if (!value || typeof value !== 'object') return null;
  const lists = Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] =>
        typeof entry[1] === 'string' && entry[1] !== '',
    ),
  );
  return Object.keys(lists).length > 0 ? lists : null;
}

/** What `nav.rememberSelection` keeps, merged into the place kept before. */
export function mergePlace(
  current: Place,
  next: Partial<Omit<Place, 'lists'>> & {
    lists?: Record<string, string | null> | null;
  },
): Place {
  const { lists, ...rest } = next;
  const merged: Place = { ...current, ...rest };
  if (lists) merged.lists = normalizeLists({ ...current.lists, ...lists });
  return merged;
}

export function normalizePlace(value: unknown): Place | null {
  if (!value || typeof value !== 'object') return null;
  const v = value as Record<string, unknown>;
  if (typeof v.page !== 'string' || !v.page) return null;
  const issue = v.issue as Record<string, unknown> | null | undefined;
  return {
    page: v.page,
    inboxItem: typeof v.inboxItem === 'string' ? v.inboxItem : null,
    issue:
      issue && typeof issue === 'object'
        ? {
            view: typeof issue.view === 'string' ? issue.view : null,
            key: typeof issue.key === 'string' ? issue.key : null,
          }
        : null,
    lists: normalizeLists(v.lists),
    history: normalizeHistory(v.history),
    tab: typeof v.tab === 'string' ? v.tab : null,
  };
}
