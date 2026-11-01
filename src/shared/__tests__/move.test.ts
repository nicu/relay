import { describe, expect, it } from 'vitest';
import { MockIssueStatus } from '../../test/mocks/models.mock';
import { moveMissing } from '../move';
import {
  columnHolding,
  EPIC_COLUMNS,
  planColumnMove,
  workflowColumns,
} from '../workflow';

describe('moveMissing', () => {
  const asks = {
    fields: [{ id: 'f1', name: 'Resolution', kind: 'text' as const }],
    worklog: 'required' as const,
  };

  it('names everything a move still wants', () => {
    expect(moveMissing(asks)).toEqual(['Resolution', 'a worklog']);
  });

  it('wants nothing once given it', () => {
    expect(
      moveMissing(asks, {
        fields: [{ id: 'f1', kind: 'text', value: 'Fixed' }],
        worklog: { startedAt: 1, seconds: 60 },
      }),
    ).toEqual([]);
  });

  it('treats a blank answer as no answer', () => {
    const given = { fields: [{ id: 'f1', kind: 'text' as const, value: ' ' }] };
    expect(moveMissing({ ...asks, worklog: null }, given)).toEqual([
      'Resolution',
    ]);
  });

  it('always wants a field only Jira can fill', () => {
    const other = { id: 'f2', name: 'Team', kind: 'other' as const };
    const given = {
      fields: [{ id: 'f2', kind: 'other' as const, value: 'x' }],
    };
    expect(moveMissing({ fields: [other], worklog: null }, given)).toEqual([
      'Team',
    ]);
  });
});

describe('planColumnMove', () => {
  const columns = workflowColumns(EPIC_COLUMNS);
  const status = (
    id: string,
    name: string,
    category: 'new' | 'indeterminate' | 'done',
  ) => MockIssueStatus({ id, name, category });
  const todo = status('1', 'To Do', 'new');
  const doing = status('2', 'In Progress', 'indeterminate');
  const building = status('3', 'In Development', 'indeterminate');
  const done = status('4', 'Done', 'done');
  const into = (target: typeof todo) => columnHolding(target, columns);

  it('does nothing inside its own column', () => {
    expect(planColumnMove(todo, [doing], into(todo), columns)).toEqual({
      state: 'here',
    });
  });

  it('says when the workflow has no way there', () => {
    expect(planColumnMove(todo, [doing], into(done), columns)).toEqual({
      state: 'none',
    });
  });

  it('goes straight to the only status that fits', () => {
    expect(planColumnMove(todo, [doing, done], into(done), columns)).toEqual({
      state: 'one',
      to: done,
    });
  });

  it('leaves a choice when several fit', () => {
    expect(
      planColumnMove(todo, [doing, building], into(doing), columns),
    ).toEqual({ state: 'several', to: [doing, building] });
  });
});
