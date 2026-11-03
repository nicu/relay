import { describe, expect, it } from 'vitest';
import { MockEpicChild } from '../../test/mocks/issue-models.mock';
import { epicPeople, UNASSIGNED } from '../epic-people';

describe('epicPeople', () => {
  it('offers Unassigned last even when every issue has someone', () => {
    const people = epicPeople([
      MockEpicChild({ key: 'A-1', assigneeId: 'priya' }),
    ]);
    expect(people.map(({ id, count }) => [id, count])).toEqual([
      ['priya', 1],
      [UNASSIGNED, 0],
    ]);
  });

  it('counts the unassigned issues', () => {
    const people = epicPeople([
      MockEpicChild({ key: 'A-1', assigneeId: undefined, assignee: undefined }),
      MockEpicChild({ key: 'A-2', assigneeId: 'priya' }),
      MockEpicChild({ key: 'A-3', assigneeId: 'priya' }),
    ]);
    expect(people.at(-1)).toMatchObject({ id: UNASSIGNED, count: 1 });
  });
});
