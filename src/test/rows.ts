// Builders for main's database rows, as typemockr's are for the data models
// (docs/testing.md › Mock builders): a complete, valid row with plain
// defaults, so a test names only what it cares about. Fixed values, not
// random ones: a row's key, id and project agree, and a list's order is the
// test's.

import type { IssueRow } from '../main/db/issues';

/**
 * One `issues` row as sync writes it: `NW-1` unless a key is given, its id
 * the key's number and its project the key's prefix, To Do, a Task in no
 * epic, nobody assigned.
 */
export function MockIssueRow(fields: Partial<IssueRow> = {}): IssueRow {
  const key = fields.key ?? 'NW-1';
  return {
    key,
    id: key.replace(/\D/g, ''),
    project_key: key.split('-')[0],
    summary: `${key} summary`,
    status_id: '1',
    status_name: 'To Do',
    status_category: 'new',
    issue_type: 'Task',
    parent_key: null,
    parent_summary: null,
    epic_key: null,
    epic_summary: null,
    assignee_id: null,
    created_at: 1,
    updated_at: 1,
    raw: '{}',
    ...fields,
  };
}
