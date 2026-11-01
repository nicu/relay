// What ⌘K's and ⌘P's rows have in common: an issue's row, and the search
// operators completed in place.

import type { Issue, IssueSearchResult } from '../../shared/data/models';
import { searchSuggestions } from '../../shared/issue-search';
import { statusKind } from '../../shared/workflow';
import { matchExcerpt } from './issueSearchShape';
import { issueTypeView } from './issueShape';

/** An issue's row, as either palette draws it. */
export function issueRowFields(issue: Issue | IssueSearchResult) {
  return {
    issueKey: issue.key,
    type: issueTypeView(issue.type),
    status: statusKind(issue.status),
    label: issue.summary,
    excerpt: 'match' in issue ? matchExcerpt(issue) : undefined,
  };
}

/** A search operator's row, without the palette's own id prefix. */
export interface OperatorRow {
  id: string;
  icon: 'filter' | 'info';
  label: string;
  meta?: string;
  /** The query it completes to; none for All search operators…. */
  complete?: string;
}

/**
 * The operator or value being typed, completed in place, then every
 * operator, explained in Settings › Search (`offerAll`: Settings can show).
 */
export function operatorRows(
  query: string,
  operators: boolean,
  offerAll = true,
): OperatorRow[] {
  const suggestions = searchSuggestions(query);
  const rows: OperatorRow[] = suggestions.map((suggestion) => ({
    id: `operator:${suggestion.label}`,
    icon: 'filter',
    label: suggestion.label,
    meta: suggestion.hint,
    complete: suggestion.query,
  }));
  if ((suggestions.length > 0 || operators) && offerAll) {
    rows.push({
      id: 'operators',
      icon: 'info',
      label: 'All search operators…',
    });
  }
  return rows;
}
