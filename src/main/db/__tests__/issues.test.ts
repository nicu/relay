// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import { createIssueRepository, type IssueRow } from '../issues';

const row = (key: string, fields: Partial<IssueRow> = {}) =>
  ({
    key,
    id: key.replace(/\D/g, ''),
    project_key: 'NW',
    summary: `${key} summary`,
    status_id: '1',
    status_name: 'To Do',
    status_category: 'new',
    issue_type: 'Task',
    updated_at: 1,
    created_at: 1,
    raw: '{}',
    ...fields,
  }) as IssueRow;

describe('issues on a real schema', () => {
  it('keeps a list as replaced, and drops what no list holds', () => {
    const issues = createIssueRepository(testDatabase());
    issues.upsertRows([row('NW-1'), row('NW-2')]);
    issues.replaceList('assigned', [row('NW-1'), row('NW-2')]);
    expect(
      issues
        .list('assigned')
        .map((one) => one.key)
        .sort(),
    ).toEqual(['NW-1', 'NW-2']);

    issues.replaceList('assigned', [row('NW-2')]);
    expect(issues.list('assigned').map((one) => one.key)).toEqual(['NW-2']);
    expect(issues.row('NW-1')).toBeNull();
  });
});
