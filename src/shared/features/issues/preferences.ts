// How an issue's thread reads (View menu, the thread's tabs).

import { bool, preference } from '../../preferences';

export const ISSUES_PREFERENCES = {
  /** Comments and Activity run oldest first (newest first by default, as Jira). */
  threadOldestFirst: preference<boolean>({
    default: false,
    scope: 'account',
    read: (value, { fallback }) => bool(value, fallback),
  }),
  /** An issue's Worklogs tab lists only the user's own (its total still counts everyone's). */
  worklogsMineOnly: preference<boolean>({
    default: true,
    scope: 'account',
    read: (value, { fallback }) => bool(value, fallback),
  }),
};
