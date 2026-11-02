// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../test/db';
import { createStatusRepository } from '../statuses';

describe('statuses on a real schema', () => {
  it("reads one project's statuses in order, and its first To do", () => {
    const statuses = createStatusRepository(testDatabase());
    statuses.replaceProject('NW', [
      { id: '3', name: 'Doing', category: 'indeterminate' },
      { id: '1', name: 'Backlog', category: 'new' },
      { id: '2', name: 'Ready', category: 'new' },
    ]);
    statuses.replaceProject('AP', [{ id: '9', name: 'Open', category: 'new' }]);
    expect(statuses.ofProject('NW')).toEqual([
      { id: '3', name: 'Doing', category: 'indeterminate' },
      { id: '1', name: 'Backlog', category: 'new' },
      { id: '2', name: 'Ready', category: 'new' },
    ]);
    expect(statuses.firstNew('NW')).toEqual({
      id: '1',
      name: 'Backlog',
      category: 'new',
    });
    expect(statuses.ofProject('XX')).toEqual([]);
    expect(statuses.firstNew('XX')).toBeNull();
  });
});
