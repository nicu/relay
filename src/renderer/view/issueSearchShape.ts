// A stored-issue search result as both palettes show it (⌘K, ⌘P): where
// else it matched, and the tip that operators narrow the issues.

import type { IssueSearchResult } from '../../shared/data/models';

const MATCH_LABELS = {
  description: 'Description',
  comments: 'Comments',
  field: 'Field',
  activity: 'Activity',
};

/** The key bar's tip while searching: operators narrow the issues. */
export const SEARCH_NOTE =
  'Narrow issues: from:me comment: is:open updated:>7d';

/** "Comments · …the words around it…": the row's second line, if any. */
export function matchExcerpt(issue: IssueSearchResult) {
  return issue.match
    ? {
        label: issue.match.name ?? MATCH_LABELS[issue.match.field],
        runs: issue.match.excerpt,
      }
    : undefined;
}
