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

describe('a week read from Jira while the app wrote to it', () => {
  const WEEK = '2026-10-26';

  it('keeps what the app wrote or removed after the read began', () => {
    const worklogs = createWorklogRepository(testDatabase());
    worklogs.replaceWeek(WEEK, [
      worklog('edited', WEEK, 10),
      worklog('removed', WEEK, 20),
    ]);
    const readSince = Date.now();
    // Pushes land while the read is out: Jira's answer predates them.
    worklogs.put({ ...worklog('edited', WEEK, 10), seconds: 7200 });
    worklogs.remove('removed');
    worklogs.put(worklog('added', WEEK, 30));

    worklogs.replaceWeek(
      WEEK,
      [worklog('edited', WEEK, 10), worklog('removed', WEEK, 20)],
      readSince,
    );

    expect(worklogs.week(WEEK).map((one) => [one.id, one.seconds])).toEqual([
      ['edited', 7200],
      ['added', 3600],
    ]);
  });

  it('takes Jira’s week whole when the app wrote nothing since', () => {
    const worklogs = createWorklogRepository(testDatabase());
    worklogs.put(worklog('old', WEEK, 10));
    worklogs.replaceWeek(WEEK, [worklog('new', WEEK, 20)], Date.now() + 1);
    expect(worklogs.week(WEEK).map((one) => one.id)).toEqual(['new']);
  });
});
