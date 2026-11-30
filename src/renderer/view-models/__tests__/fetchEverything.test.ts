import { describe, expect, it } from 'vitest';
import { fetchHeading } from '../fetchEverything';

const running = {
  running: true,
  phase: 'details' as const,
  done: 3,
  total: 10,
  finished: { epics: 2 },
};

describe('fetchHeading', () => {
  it('names what Fetch Everything keeps for offline', () => {
    expect(fetchHeading(running)).toMatchObject({
      title: 'Fetching everything',
      sentence: 'Everything the rules look at, kept for offline.',
    });
  });

  it('says why Jira is read again after a new version, the same steps beneath', () => {
    const heading = fetchHeading({ ...running, refill: true });
    expect(heading.title).toBe('Reading Jira again');
    expect(heading.sentence).toMatch(/rules, drafts and changes waiting/);
    expect(heading.steps.slice(0, 2)).toEqual([
      { label: 'Epics', state: 'done', count: '2' },
      { label: 'Issues', state: 'running', count: '3 of 10' },
    ]);
  });
});
