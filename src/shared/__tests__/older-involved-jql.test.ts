import { describe, expect, it } from 'vitest';
import { olderInvolvedJql } from '../involvement';

describe('olderInvolvedJql', () => {
  it('reads done issues before the sync window, newest first', () => {
    const jql = olderInvolvedJql(31);
    expect(jql).toContain('statusCategory = Done AND updated < -31d');
    expect(jql).toMatch(/ORDER BY updated DESC$/);
    expect(jql).not.toContain('"');
  });

  it('goes on from where the last run got, re-reading a day of slack', () => {
    const reached = new Date(2026, 2, 10, 15, 30).getTime();
    expect(olderInvolvedJql(31, reached)).toContain(
      'AND updated < "2026/03/12"',
    );
  });
});
