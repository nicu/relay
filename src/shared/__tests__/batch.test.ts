import { describe, expect, it } from 'vitest';
import {
  batchMoveChoices,
  batchNotice,
  editedList,
  listTally,
  planBatchMove,
  planColumnMoveMany,
  type MoveCandidate,
} from '../batch';
import type { IssueStatus } from '../data/models';
import { DEFAULT_COLUMNS } from '../workflow';

const status = (id: string, name: string): IssueStatus => ({
  id,
  name,
  category: 'indeterminate',
});
const TODO = status('1', 'To Do');
const REVIEW = status('3', 'In Review');
// Another project's workflow: its own status of the same name.
const THEIR_REVIEW = status('30', 'In review');
const DONE = status('4', 'Done');

const issue = (
  key: string,
  moves: MoveCandidate['moves'],
  at: IssueStatus = TODO,
): MoveCandidate => ({ key, status: at, moves });

describe('moving several issues', () => {
  it('moves each by its own workflow, to the status of that name', () => {
    expect(
      planBatchMove(
        [
          issue('ONE-1', [REVIEW, DONE]),
          issue('TWO-1', [THEIR_REVIEW]),
          issue('ONE-2', [DONE], REVIEW),
        ],
        REVIEW,
      ),
    ).toEqual([
      { key: 'ONE-1', do: 'move', statusId: '3' },
      { key: 'TWO-1', do: 'move', statusId: '30' },
      { key: 'ONE-2', do: 'already' },
    ]);
  });

  it('says why one can’t, and never holds the others back', () => {
    expect(
      planBatchMove(
        [
          issue('ONE-1', [DONE]),
          issue('ONE-2', 'offline'),
          issue('ONE-3', [REVIEW]),
        ],
        REVIEW,
      ),
    ).toEqual([
      {
        key: 'ONE-1',
        do: 'cannot',
        reason: 'Its workflow doesn’t lead from To Do to In Review',
      },
      {
        key: 'ONE-2',
        do: 'cannot',
        reason: 'Offline: Jira says where it can move once connected',
      },
      { key: 'ONE-3', do: 'move', statusId: '3' },
    ]);
  });

  it('offers every status one of them can reach, once by name, with how many can', () => {
    expect(
      batchMoveChoices([
        issue('ONE-1', [REVIEW, DONE]),
        issue('TWO-1', [THEIR_REVIEW]),
        issue('ONE-2', 'waiting'),
      ]),
    ).toEqual([
      { ...REVIEW, count: 2 },
      { ...DONE, count: 1 },
    ]);
  });

  it('leaves out a status they are all in already', () => {
    expect(
      batchMoveChoices([
        issue('ONE-1', [DONE], REVIEW),
        issue('ONE-2', [DONE], DONE),
      ]),
    ).toEqual([{ ...DONE, count: 1 }]);
  });
});

describe('a list field on several issues', () => {
  it('keeps what each has, less what’s taken off, plus what’s added', () => {
    expect(
      editedList(['ui', 'bug'], { add: ['p1', 'ui'], remove: ['bug'] }),
    ).toEqual(['ui', 'p1']);
  });

  it('counts how many hold each value', () => {
    expect(listTally([['ui', 'bug'], ['ui'], []])).toEqual([
      { value: 'ui', count: 2 },
      { value: 'bug', count: 1 },
    ]);
  });
});

describe('what a window says after', () => {
  it('names the refused and why, and the moves waiting for their screen', () => {
    expect(
      batchNotice({
        changed: ['ONE-1'],
        unchanged: [],
        refused: [{ key: 'ONE-2', error: 'Ana can’t be assigned.' }],
        asks: [
          {
            key: 'ONE-3',
            statusId: '4',
            to: DONE,
            asks: { fields: [], worklog: 'required' },
            missing: ['a worklog'],
          },
        ],
      }),
    ).toBe(
      'Couldn’t change 1 issue: ONE-2 (Ana can’t be assigned). ONE-3 needs more to move.',
    );
  });

  it('says nothing when every one took it', () => {
    expect(
      batchNotice({ changed: ['ONE-1'], unchanged: ['ONE-2'], refused: [] }),
    ).toBeNull();
  });
});

describe('dropping several cards on a column', () => {
  const columns = DEFAULT_COLUMNS;
  const review = columns.find((column) => column.id === 'in-review')!;
  const QA = status('5', 'QA');

  it('moves those not in it, offering each status of it any can reach', () => {
    expect(
      planColumnMoveMany(
        [
          issue('ONE-1', [REVIEW, QA]),
          issue('TWO-1', [THEIR_REVIEW]),
          issue('ONE-2', [DONE], REVIEW),
          issue('ONE-3', 'offline'),
        ],
        review,
        columns,
      ),
    ).toEqual({
      // ONE-2 is in it already; ONE-3's moves aren't known, so it's tried.
      moving: ['ONE-1', 'TWO-1', 'ONE-3'],
      choices: [
        { ...REVIEW, count: 2 },
        { ...QA, count: 1 },
      ],
    });
  });

  it('offers nothing when no workflow leads there', () => {
    expect(
      planColumnMoveMany([issue('ONE-1', [DONE])], review, columns).choices,
    ).toEqual([]);
  });
});
