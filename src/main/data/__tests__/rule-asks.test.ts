// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { toolHarness } from '../../mcp/__tests__/harness';

describe('a rule’s Jira action that asks first', () => {
  it('waits in the review with its rule and issue, not an Assistant draft', () => {
    const h = toolHarness();
    h.addIssue('NW-1', { summary: 'Checkout fails' });
    const move = { do: 'transition', to: { id: '3', name: 'In Review' } };
    const base = { ruleId: 'r1', issueKey: 'NW-1', resolvedAt: null };
    h.rules.addAsk({
      ...base,
      id: 'ask:1',
      action: move,
      createdAt: 2,
    } as never);
    h.rules.addAsk({
      ...base,
      id: 'ask:2',
      action: { do: 'assistant', skillName: 'Test notes' },
      review: { conversationId: 'c1' },
      createdAt: 1,
    } as never);
    h.rules.addAsk({
      ...base,
      id: 'ask:3',
      action: move,
      createdAt: 3,
      resolvedAt: 4,
    } as never);
    expect(h.queries.ruleAsks({}).data).toEqual([
      {
        id: 'ask:1',
        ruleId: 'r1',
        ruleName: '',
        issueKey: 'NW-1',
        issueSummary: 'Checkout fails',
        action: move,
        text: 'Move to In Review',
        createdAt: 2,
      },
    ]);
  });

  it('is dismissed as one undo step that puts it back', () => {
    const h = toolHarness();
    const action = { do: 'comment', text: 'Hi' };
    h.rules.addAsk({
      id: 'ask:1',
      ruleId: 'r1',
      issueKey: 'NW-1',
      action,
      createdAt: 1,
      resolvedAt: null,
    } as never);
    const step = h.mutations.ruleAskDismiss.undoable?.({ id: 'ask:1' });
    const revert = step?.capture();
    step?.apply();
    expect(h.queries.ruleAsks({}).data).toEqual([]);
    revert?.();
    expect(h.queries.ruleAsks({}).data).toHaveLength(1);
    // Nothing waiting: nothing to record.
    step?.apply();
    expect(h.mutations.ruleAskDismiss.undoable?.({ id: 'ask:1' })).toBeNull();
  });
});
