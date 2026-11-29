// Settings › Data & privacy's own: how long anything is kept.

import { oneOf, preference } from '../../preferences';

export const SETTINGS_PREFERENCES = {
  /**
   * How long anything is kept around, in days: done issues in My work and
   * the involved set, activity, rule history, notifications, issues looked
   * up in Jira and unviewed images. Never Inbox: its items stay until cleared.
   */
  keepDays: preference<7 | 14 | 30 | 90>({
    default: 30,
    scope: 'account',
    // Was "Keep run history for", the one window it now replaces.
    read: (value, { stored, fallback }) =>
      oneOf(
        value ?? stored.rulesHistoryDays,
        [7, 14, 30, 90] as const,
        fallback,
      ),
  }),
};
