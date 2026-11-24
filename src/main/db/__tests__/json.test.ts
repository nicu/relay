// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import { createIssueRepository } from '../issues';
import { parseJson } from '../json';

describe('a JSON column', () => {
  it('reads as stored, else as the caller’s fallback', () => {
    expect(parseJson('["a"]', [])).toEqual(['a']);
    for (const bad of [null, undefined, '', '{not json'])
      expect(parseJson(bad, ['none'])).toEqual(['none']);
  });

  it('that’s unreadable never fails a whole read', () => {
    const db = testDatabase();
    const issues = createIssueRepository(db);
    issues.replaceList('assigned', [
      {
        key: 'NW-1',
        id: '1',
        project_key: 'NW',
        summary: 'One',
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
      },
    ]);
    db.prepare("UPDATE issues SET raw = '{broken' WHERE key = 'NW-1'").run();
    expect(issues.listWithRaw('assigned')).toMatchObject([
      { issue: { key: 'NW-1' }, raw: null },
    ]);
  });
});
