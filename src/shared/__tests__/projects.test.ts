import { describe, expect, it } from 'vitest';
import { MockIssueRef } from '../../test/mocks/models.mock';
import { projectEpics } from '../projects';

const epic = (key: string, summary = key) => MockIssueRef({ key, summary });

describe('projectEpics', () => {
  const projects = (over = {}) =>
    projectEpics({
      open: [],
      epics: [],
      projects: [],
      followed: [],
      ...over,
    });

  it('lists followed projects first, even with no epics', () => {
    const items = projects({
      followed: ['ZED'],
      epics: [epic('ABC-1')],
    });
    expect(items.map((p) => [p.key, p.followed])).toEqual([
      ['ZED', true],
      ['ABC', false],
    ]);
  });

  it('counts your open issues per epic, busiest first', () => {
    const quiet = epic('PAY-1', 'A quiet one');
    const busy = epic('PAY-2', 'Busy');
    const [pay] = projects({
      epics: [quiet],
      open: [{ epic: busy }, { epic: busy }, {}],
    });
    expect(pay.epics.map((e) => [e.epic.key, e.mine])).toEqual([
      ['PAY-2', 2],
      ['PAY-1', 0],
    ]);
  });

  it('names a project from Jira’s list, else its key', () => {
    const items = projects({
      followed: ['PAY', 'OPS'],
      projects: [{ key: 'PAY', name: 'Payments' }],
    });
    expect(items.map((p) => p.name)).toEqual(['Payments', 'OPS']);
  });
});
