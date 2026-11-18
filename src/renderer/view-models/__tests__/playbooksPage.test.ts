import { describe, expect, it } from 'vitest';
import { STARTER_PLAYBOOKS } from '../../../shared/playbooks';
import {
  duplicatedPlaybook,
  newAction,
  playbookRowView,
  stepValues,
  stepView,
} from '../playbooksPage';

const facts = {
  statuses: ['Backlog', 'Construction'],
  skills: [{ id: 'test-notes', name: 'Testing instructions' }],
  playbooks: [...STARTER_PLAYBOOKS],
};
const startWork = STARTER_PLAYBOOKS[0];

describe('the Playbooks page', () => {
  it('draws a step as what it does, its value, when and whether optional', () => {
    expect(stepView(startWork.steps[0], STARTER_PLAYBOOKS)).toMatchObject({
      label: 'Move to',
      summary: 'In Progress · optional',
    });
    expect(stepView(startWork.steps[1], STARTER_PLAYBOOKS)).toMatchObject({
      label: 'Assign to me',
      summary: 'Assign to me · when unassigned',
    });
    const comment = stepView(
      { id: 's9', action: { kind: 'comment', text: 'On it' } },
      [],
    );
    expect(comment.text).toBe('On it');
  });

  it('starts a step with the first value that fits, and lists the others', () => {
    expect(newAction('move', facts)).toEqual({
      kind: 'move',
      status: 'Backlog',
    });
    const values = stepValues(
      { kind: 'move', status: 'Backlog' },
      { ...facts, self: 'start-work' },
    );
    expect(values.map((v) => [v.label, v.checked])).toEqual([
      ['Backlog', true],
      ['Construction', false],
    ]);
    // A playbook never offers to run itself.
    expect(
      stepValues(
        { kind: 'playbook', id: 'done' },
        { ...facts, self: 'done' },
      ).map((v) => v.label),
    ).toEqual(['Start work', 'Ready for review']);
  });

  it('describes a row, and duplicates under a new id', () => {
    expect(playbookRowView(startWork)).toEqual({
      name: 'Start work',
      detail: 'Move it on, take it, and time it.',
      steps: '3 steps',
    });
    const copy = duplicatedPlaybook(startWork);
    expect(copy.id).not.toBe(startWork.id);
    expect(copy.name).toBe('Start work copy');
  });
});
