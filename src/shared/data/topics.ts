// The topic vocabulary: what a read depends on and what a write or sync
// touches. Built by functions so keys never drift between main and renderers.

import type { IssueListView } from './queries';

export type Topic = `issue:${string}` | `list:${IssueListView}`;

export const topics = {
  issue: (key: string): Topic => `issue:${key}`,
  list: (view: IssueListView): Topic => `list:${view}`,
};
