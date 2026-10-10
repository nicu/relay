// The store catalog: app-wide live state held in main and mirrored into every
// window. Read it with `useStore(id)`; change it only through commands.
// See docs/commands.md.

import type { WeekDisplay } from './calendar';
import type { InboxDisplay } from './data/inbox';
import type { IssueDisplayState } from './issue-display';
import type { JiraConnection } from './jira-connection';
import type { ThemePreference } from './window-frame';

export interface StoreMap {
  'app.theme': ThemePreference;
  'jira.connection': JiraConnection;
  'issues.display': IssueDisplayState;
  'week.display': WeekDisplay;
  'inbox.display': InboxDisplay;
}

export type StoreId = keyof StoreMap;
