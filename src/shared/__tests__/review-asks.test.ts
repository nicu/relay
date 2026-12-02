import { describe, expect, it } from 'vitest';
import { newAsks, reviewAsks } from '../review-asks';

const waiting = {
  changeSets: [
    {
      id: 'set-1',
      source: { kind: 'skill', label: 'Extract tickets', issueKey: 'PAY-1' },
      ops: [{}, {}],
      rejected: [],
      status: 'pending',
      createdAt: 3,
      decidedAt: null,
    },
  ],
  requests: [
    {
      id: 'req-1',
      clientLabel: 'Status walk',
      tool: 'issues.moveNow',
      summary: 'Move issue now (PAY-2)',
      createdAt: 1,
    },
  ],
  asks: [
    {
      id: 'ask-1',
      ruleId: 'r1',
      ruleName: 'Tested',
      issueKey: 'PAY-3',
      issueSummary: 'Refunds',
      action: { do: 'comment', text: 'Passed' },
      text: 'Comment “Passed”',
      createdAt: 2,
    },
  ],
} as never;

describe('what asks for review', () => {
  it('names each ask as its notification says it, oldest first', () => {
    expect(reviewAsks(waiting)).toEqual([
      {
        id: 'req-1',
        title: 'Status walk wants to move issue now (PAY-2)',
        at: 1,
      },
      {
        id: 'ask-1',
        title: 'Rule “Tested” asks to comment “Passed”',
        body: 'PAY-3 Refunds',
        issueKey: 'PAY-3',
        at: 2,
      },
      {
        id: 'set-1',
        title: 'Extract tickets proposes 2 changes',
        issueKey: 'PAY-1',
        at: 3,
      },
    ]);
  });

  it('tells only what wasn’t waiting before', () => {
    const now = reviewAsks(waiting);
    expect(newAsks(new Set(['req-1', 'set-1']), now).map((a) => a.id)).toEqual([
      'ask-1',
    ]);
  });
});
