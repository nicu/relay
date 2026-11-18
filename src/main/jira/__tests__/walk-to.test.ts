// @vitest-environment node
import { ApiError } from 'jira.js';
import { describe, expect, it } from 'vitest';
import type { JiraClient } from '../client';
import { TransitionRefused, walkTo } from '../transitions';

// A workflow Jira only shows one move at a time: Backlog → Refined →
// Ready → Construction (docs/plans/playbooks.md › Status routes).
const STATUSES = {
  backlog: 'Backlog',
  refined: 'Refined',
  ready: 'Ready',
  construction: 'Construction',
} as const;
type Id = keyof typeof STATUSES;
const NEXT: Partial<Record<Id, Id>> = {
  backlog: 'refined',
  refined: 'ready',
  ready: 'construction',
};
const status = (id: Id) => ({ id, name: STATUSES[id] });

function jira(start: Id, refuse?: Id) {
  let at: Id = start;
  const moves: Id[] = [];
  const client = {
    issues: {
      getIssue: async () => ({
        fields: { status: { id: at } },
        transitions: NEXT[at]
          ? [
              {
                id: `t-${NEXT[at]}`,
                to: {
                  id: NEXT[at],
                  name: STATUSES[NEXT[at]!],
                  statusCategory: { key: 'indeterminate' },
                },
              },
            ]
          : [],
      }),
      doTransition: async ({ transition }: { transition: { id: string } }) => {
        const to = transition.id.slice(2) as Id;
        if (to === refuse) {
          throw new ApiError('Bad Request', 400, 'Bad Request', {
            errorMessages: ['Story points are required.'],
          });
        }
        at = to;
        moves.push(to);
      },
    },
  } as unknown as JiraClient;
  return { client, moves, at: () => at };
}

const ROUTE = [status('refined'), status('ready'), status('construction')];

describe('walkTo', () => {
  it('makes each move in turn, from where the issue is', async () => {
    const { client, moves } = jira('backlog');
    await walkTo(client, 'PAY-1', ROUTE);
    expect(moves).toEqual(['refined', 'ready', 'construction']);
  });

  it('walks on from a step it was moved to meanwhile', async () => {
    const { client, moves } = jira('ready');
    await walkTo(client, 'PAY-1', ROUTE);
    expect(moves).toEqual(['construction']);
  });

  it('stops where Jira refuses, and says where it got to', async () => {
    const { client, at } = jira('backlog', 'construction');
    const walk = walkTo(client, 'PAY-1', ROUTE);
    await expect(walk).rejects.toBeInstanceOf(TransitionRefused);
    await expect(walk).rejects.toThrow(
      /PAY-1 stopped at Ready, on its way to Construction/,
    );
    expect(at()).toBe('ready');
  });
});
