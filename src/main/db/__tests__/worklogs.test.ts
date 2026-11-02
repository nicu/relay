// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import { createWorklogRepository, type WorklogRow } from '../worklogs';

const worklog = (id: string, week: string, started_at: number): WorklogRow => ({
  id,
  week,
  issue_key: 'NW-1',
  issue_summary: 'Fix it',
  epic_key: null,
  epic_summary: null,
  started_at,
  seconds: 3600,
  comment: null,
  raw: '{}',
});

describe('worklogs on a real schema', () => {
  it('reads the weeks from one to before a day, started in the window', () => {
    const worklogs = createWorklogRepository(testDatabase());
    worklogs.replaceWeek('2026-10-19', [worklog('before', '2026-10-19', 15)]);
    worklogs.replaceWeek('2026-10-26', [
      worklog('late-in-week', '2026-10-26', 40),
      worklog('early', '2026-10-26', 5),
      worklog('in', '2026-10-26', 20),
    ]);
    worklogs.replaceWeek('2026-11-02', [worklog('next', '2026-11-02', 30)]);
    worklogs.replaceWeek('2026-11-09', [worklog('after', '2026-11-09', 25)]);

    expect(
      worklogs.between('2026-10-26', '2026-11-05', 10, 50).map((one) => one.id),
    ).toEqual(['in', 'late-in-week', 'next']);
  });
});
