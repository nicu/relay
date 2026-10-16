// Where the main window was, kept per account so a restart reopens there
// (preference "Open to: Where you left off").

/** The page shown and what was open on it. */
export interface Place {
  /** `needs-me`, `my-work`, `issue:ONE-12`, `epic:ONE-5`… */
  page: string;
  /** The Needs me item open in its panel. */
  inboxItem?: string | null;
  /** The issue open in an issue list's panel, and the list (`view`) it was opened on. */
  issue?: { view: string | null; key: string | null } | null;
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
  };
}
