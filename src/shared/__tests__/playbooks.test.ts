import { describe, expect, it } from 'vitest';
import { branchName, slug } from '../branch-name';
import {
  fillTemplate,
  planPlaybook,
  playbookProblem,
  STARTER_PLAYBOOKS,
  toggledTrigger,
  triggersOf,
  triggersText,
  type Playbook,
  type PlaybookFacts,
} from '../playbooks';

const facts = (over: Partial<PlaybookFacts> = {}): PlaybookFacts => ({
  key: 'INS-1',
  projectKey: 'INS',
  summary: 'Refunds',
  status: 'Backlog',
  assigneeId: null,
  me: 'me-1',
  timerRunning: false,
  ...over,
});

const startWork = STARTER_PLAYBOOKS.find((one) => one.id === 'start-work')!;

describe('planPlaybook', () => {
  it('lists the steps, skipping those with nothing to do and saying why', () => {
    const plan = planPlaybook(
      startWork,
      facts({ assigneeId: 'me-1', timerRunning: true }),
      STARTER_PLAYBOOKS,
    );
    expect(plan.map((step) => [step.label, step.skip ?? null])).toEqual([
      ['Move to In Progress', null],
      ['Assign to me', 'it is assigned'],
      ['Start timer', 'its timer runs'],
    ]);
    expect(plan[0]).toMatchObject({ optional: true, on: true });
  });

  it('moves to the status picked for the project', () => {
    const picked: Playbook = {
      ...startWork,
      steps: [
        {
          id: 's1',
          action: {
            kind: 'move',
            status: 'In Progress',
            byProject: { INS: 'Construction' },
          },
        },
      ],
    };
    expect(planPlaybook(picked, facts(), []).map((s) => s.label)).toEqual([
      'Move to Construction',
    ]);
  });

  it('runs another playbook’s steps as its own, and refuses one running itself', () => {
    const wrapUp: Playbook = {
      id: 'wrap-up',
      name: 'Wrap up',
      steps: [
        { id: 's1', action: { kind: 'playbook', id: 'start-work' } },
        { id: 's2', action: { kind: 'comment', text: 'Done with {key}' } },
      ],
    };
    const plan = planPlaybook(wrapUp, facts(), [...STARTER_PLAYBOOKS, wrapUp]);
    expect(plan.map((step) => [step.id, step.from ?? null])).toEqual([
      ['s1/s1', 'Start work'],
      ['s1/s2', 'Start work'],
      ['s1/s3', 'Start work'],
      ['s2', null],
    ]);
    const loop: Playbook = {
      id: 'loop',
      name: 'Loop',
      steps: [{ id: 's1', action: { kind: 'playbook', id: 'loop' } }],
    };
    expect(playbookProblem(loop, [loop])).toMatch(/runs itself/);
    expect(playbookProblem(startWork, STARTER_PLAYBOOKS)).toBeNull();
  });

  it('fills a comment’s key and summary', () => {
    expect(fillTemplate('{key}: {summary} is ready', facts())).toBe(
      'INS-1: Refunds is ready',
    );
  });
});

describe('branchName', () => {
  it('makes a branch name from an issue by the pattern', () => {
    const issue = {
      key: 'PAY-12',
      summary: 'Fix refund rounding — café edition!',
      type: 'Bug',
    };
    expect(branchName('{key}-{title}', issue)).toBe(
      'PAY-12-fix-refund-rounding-cafe-edition',
    );
    expect(branchName('{type}/{key}-{title}', issue)).toBe(
      'bug/PAY-12-fix-refund-rounding-cafe-edition',
    );
    expect(branchName('{key}', issue)).toBe('PAY-12');
    expect(slug('a'.repeat(30) + ' ' + 'b'.repeat(30))).toBe('a'.repeat(30));
  });
});

describe('playbook triggers', () => {
  const prefs = { branchPlaybook: 'start-work', mergePlaybook: 'start-work' };

  it('says which triggers offer a playbook', () => {
    expect(triggersOf(prefs, 'start-work')).toEqual(['branch', 'merge']);
    expect(triggersOf(prefs, 'done')).toEqual([]);
    expect(triggersText(['branch', 'merge'])).toBe(
      'On a New Branch · On a Merge',
    );
    expect(triggersText([])).toBe('Only when run');
  });

  it('turns a trigger off for the playbook it offers, else to this one', () => {
    expect(toggledTrigger(prefs, 'merge', 'start-work')).toEqual({
      trigger: 'merge',
      id: null,
    });
    expect(toggledTrigger(prefs, 'branch', 'done')).toEqual({
      trigger: 'branch',
      id: 'done',
    });
  });
});
