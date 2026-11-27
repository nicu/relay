import { describe, expect, it } from 'vitest';
import { actionLabel, actionProblem, ACTION_EFFECTS, ACTION_KINDS } from '..';
import { changeOpAction, playbookAction, ruleAction } from '../from';

describe('an action', () => {
  it('says what’s wrong with its shape, naming the kinds there are', () => {
    expect(
      actionProblem({ kind: 'move', key: 'PAY-1', to: { name: 'Done' } }),
    ).toBeNull();
    expect(actionProblem({ kind: 'move', key: 'PAY-1', to: {} })).toMatch(
      /status/,
    );
    expect(actionProblem({ kind: 'comment', body: 'Hi' })).toMatch(/by key/);
    expect(actionProblem({ kind: 'jql', query: 'x' })).toMatch(/one of move/);
    expect(actionProblem('move')).toMatch(/object/);
    // A new issue and a decision name no issue of their own.
    expect(
      actionProblem({
        kind: 'createIssue',
        projectKey: 'PAY',
        type: 'Bug',
        summary: 'S',
      }),
    ).toBeNull();
    expect(
      actionProblem({ kind: 'addDecision', text: 'Ship Friday' }),
    ).toBeNull();
  });

  it('has an effect for every kind, and a label', () => {
    expect(ACTION_KINDS.every((kind) => ACTION_EFFECTS[kind])).toBe(true);
    expect(
      actionLabel({ kind: 'move', key: 'PAY-1', to: { name: 'Done' } }),
    ).toBe('Move PAY-1 to Done');
  });
});

describe('the older shapes, read as actions', () => {
  it('reads a rule’s Jira action on its issue, and nothing else', () => {
    expect(
      ruleAction({ do: 'transition', to: { id: '3', name: 'Done' } }, 'PAY-1'),
    ).toEqual({ kind: 'move', key: 'PAY-1', to: { id: '3', name: 'Done' } });
    expect(
      ruleAction({ do: 'add_to_release', version: 'next_unreleased' }, 'PAY-1'),
    ).toEqual({
      kind: 'addToRelease',
      key: 'PAY-1',
      version: 'next_unreleased',
    });
    expect(ruleAction({ do: 'hide' }, 'PAY-1')).toBeNull();
  });

  it('reads a playbook step, its comment filled and its move by the status picked', () => {
    const fill = (text: string) => text.replace('{key}', 'PAY-1');
    expect(
      playbookAction({ kind: 'comment', text: 'On {key}' }, 'PAY-1', fill),
    ).toEqual({
      kind: 'comment',
      key: 'PAY-1',
      body: 'On PAY-1',
    });
    expect(
      playbookAction({ kind: 'move', status: 'Done' }, 'PAY-1', fill, 's9'),
    ).toEqual({
      kind: 'move',
      key: 'PAY-1',
      to: { id: 's9' },
    });
    expect(playbookAction({ kind: 'assignToMe' }, 'PAY-1', fill)).toEqual({
      kind: 'assign',
      key: 'PAY-1',
      to: 'me',
    });
    expect(
      playbookAction({ kind: 'playbook', id: 'pb2' }, 'PAY-1', fill),
    ).toEqual({
      kind: 'runPlaybook',
      key: 'PAY-1',
      playbookId: 'pb2',
    });
  });

  it('reads a change set’s op', () => {
    expect(
      changeOpAction({
        id: 'o1',
        kind: 'link',
        issueKey: 'PAY-1',
        otherKey: 'PAY-2',
        type: 'Blocks',
      } as never),
    ).toEqual({ kind: 'link', key: 'PAY-1', to: 'PAY-2', type: 'Blocks' });
  });
});
