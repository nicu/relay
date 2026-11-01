import { describe, expect, it } from 'vitest';
import {
  MockActivity,
  MockActivitySignal,
} from '../../../test/mocks/src/shared/activity.mock';
import { COMMITS, counted, rootsOf } from '../activityShape';

const signal = (id: string, issueKey?: string) =>
  MockActivitySignal({ id, ...(issueKey ? { issueKey } : {}) });

describe('counted', () => {
  it('reads one, many and grouped thousands', () => {
    expect(counted(1, COMMITS)).toBe('1 commit');
    expect(counted(0, COMMITS)).toBe('0 commits');
    expect(counted(1234, COMMITS)).toBe(`${(1234).toLocaleString()} commits`);
  });
});

describe('rootsOf', () => {
  it('groups signals by issue, the busiest first', () => {
    const roots = rootsOf(MockActivity(), [
      signal('a', 'PAY-1'),
      signal('b', 'PAY-2'),
      signal('c', 'PAY-2'),
    ]);
    expect(roots.map((root) => root.key)).toEqual([
      'issue:PAY-2',
      'issue:PAY-1',
    ]);
    expect(roots[0].children?.map((child) => child.key)).toEqual(['b', 'c']);
  });

  it('puts signals naming no issue last, however many', () => {
    const roots = rootsOf(MockActivity(), [
      signal('a'),
      signal('b'),
      signal('c', 'PAY-1'),
    ]);
    expect(roots.map((root) => root.key)).toEqual(['issue:PAY-1', 'issue:']);
    expect(roots[1].item).toEqual({
      kind: 'issue',
      key: '',
      summary: 'No issue',
      count: 2,
    });
    expect(roots[1].children?.[0].item).toMatchObject({
      kind: 'signal',
      issueKey: null,
    });
  });

  it('names an issue by its summary, blank when it has none', () => {
    const roots = rootsOf(MockActivity({ summaries: { 'PAY-1': 'Refunds' } }), [
      signal('a', 'PAY-1'),
      signal('b', 'PAY-2'),
    ]);
    expect(roots.map((root) => root.item)).toEqual([
      { kind: 'issue', key: 'PAY-1', summary: 'Refunds', count: 1 },
      { kind: 'issue', key: 'PAY-2', summary: '', count: 1 },
    ]);
    expect(roots[0].children?.[0].item).toMatchObject({
      kind: 'signal',
      issueKey: 'PAY-1',
    });
  });

  it('has no roots without signals', () => {
    expect(rootsOf(MockActivity(), [])).toEqual([]);
  });
});
