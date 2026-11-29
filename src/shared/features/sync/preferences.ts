// How often Jira is read (Settings › Jira › Sync).

import { bool, oneOf, preference } from '../../preferences';

export const SYNC_PREFERENCES = {
  /** Five at least: shorter is what Jira rate-limits. */
  syncEveryMinutes: preference<5 | 15 | 30 | 60>({
    default: 5,
    scope: 'account',
    read: (value, { fallback }) =>
      oneOf(value, [5, 15, 30, 60] as const, fallback),
  }),
  syncOnWake: preference<boolean>({
    default: true,
    scope: 'account',
    read: (value, { fallback }) => bool(value, fallback),
  }),
};
