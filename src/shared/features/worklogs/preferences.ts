// How time is logged and drafted (Settings › Timesheet).

import { bool, oneOf, preference } from '../../preferences';

export const WORKLOGS_PREFERENCES = {
  /**
   * Worklogs logged or changed in the app last a whole number of these
   * minutes (rounded up, one at least, never past the working day); so do
   * timesheet drafts. 1: any minute.
   */
  worklogStepMinutes: preference<1 | 5 | 10 | 15 | 30>({
    default: 15,
    scope: 'account',
    read: (value, { fallback }) =>
      oneOf(value, [1, 5, 10, 15, 30] as const, fallback),
  }),
  /**
   * Auto-fit Drafts: a timesheet draft moved or resized, the day's drafts
   * the user hasn't set share what's left of its hours again
   * (shared/timesheet.ts › fitDay).
   */
  autoFitDrafts: preference<boolean>({
    default: false,
    scope: 'account',
    read: (value, { fallback }) => bool(value, fallback),
  }),
  /** Fields whose changes are no signal, comma-separated (`Rank, Sprint`). */
  draftIgnoredFields: preference<string>({
    default: 'Rank, Sprint',
    scope: 'account',
    read: (value, { fallback }) =>
      typeof value === 'string' ? value : fallback,
  }),
  /** Projects and issues that never get drafts, comma-separated (`SUPPORT, PAY-12`). */
  draftExcluded: preference<string>({
    default: '',
    scope: 'account',
    read: (value, { fallback }) =>
      typeof value === 'string' ? value : fallback,
  }),
};
