// What ⌘K's and ⌘P's rows have in common: an issue's row, and the search
// operators completed in place.

import type { Issue, IssueSearchResult } from '../../shared/data/models';
import { searchSuggestions } from '../../shared/issue-search';
import { matchExcerpt } from './issueSearchMatch';
import { issueRowBase } from './issueRow';

/** An issue's row, as either palette draws it. */
export function issueRowFields(issue: Issue | IssueSearchResult) {
  const { key, type, status, summary } = issueRowBase(issue);
  return {
    issueKey: key,
    type,
    status,
    label: summary,
    excerpt: 'match' in issue ? matchExcerpt(issue) : undefined,
  };
}

/** A search operator's row, without the palette's own id prefix. */
export interface OperatorRow {
  id: string;
  icon: 'filter' | 'info';
  label: string;
  meta?: string;
  /** The query it completes to. */
  complete: string;
}

/** The operator or value being typed, completed in place. */
export function operatorRows(query: string): OperatorRow[] {
  return searchSuggestions(query).map((suggestion) => ({
    id: `operator:${suggestion.label}`,
    icon: 'filter',
    label: suggestion.label,
    meta: suggestion.hint,
    complete: suggestion.query,
  }));
}
