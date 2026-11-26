import { describe, expect, it } from 'vitest';
import type { ChangeSet } from '../../../shared/change-sets/model';
import type { PendingRuleAsk } from '../../../shared/data/rules';
import {
  mcpRequestArgsJson,
  mcpRequestNote,
  mcpRequestText,
  type PendingMcpRequest,
} from '../../../shared/mcp';
import { mcpRequestView, reviewItems, reviewStatusTitle } from '../review';

const set = (id: string, createdAt: number): ChangeSet => ({
  id,
  source: { kind: 'mcp', label: 'Claude Code' },
  ops: [],
  rejected: [],
  status: 'pending',
  createdAt,
  decidedAt: null,
});

const request = (
  id: string,
  createdAt: number,
  over: Partial<PendingMcpRequest> = {},
): PendingMcpRequest => ({
  id,
  clientLabel: 'Claude',
  tool: 'add_comment',
  summary: 'Comment on PAY-1',
  createdAt,
  ...over,
});

const ask = (id: string, createdAt: number): PendingRuleAsk => ({
  id,
  ruleId: 'r1',
  ruleName: 'Ship it',
  issueKey: 'PAY-1',
  issueSummary: 'Checkout fails',
  action: { do: 'comment', text: 'Hi' },
  text: 'Comment “Hi”',
  createdAt,
});

describe('reviewItems', () => {
  it('takes a rule’s Jira change in the same queue', () => {
    const items = reviewItems(
      [set('s2', 2)],
      [request('r3', 3)],
      [ask('a1', 1)],
    );
    expect(items.map((item) => [item.kind, item.id])).toEqual([
      ['ask', 'a1'],
      ['changes', 's2'],
      ['request', 'r3'],
    ]);
    expect(reviewStatusTitle(items)).toBe(
      '1 proposed change set, 1 MCP request, 1 rule’s change · Review',
    );
    expect(
      reviewStatusTitle(reviewItems([], [], [ask('a', 1), ask('b', 2)])),
    ).toBe('2 rules’ changes · Review');
  });

  it('steps through change sets and MCP requests together, oldest first', () => {
    const items = reviewItems(
      [set('s1', 1), set('s3', 3)],
      [request('r2', 2), request('r4', 4)],
    );
    expect(items.map((item) => [item.kind, item.id])).toEqual([
      ['changes', 's1'],
      ['request', 'r2'],
      ['changes', 's3'],
      ['request', 'r4'],
    ]);
  });
});

describe('reviewStatusTitle', () => {
  it('names what waits, by kind', () => {
    expect(reviewStatusTitle(reviewItems([set('s', 1)], []))).toBe(
      '1 proposed change set · Review',
    );
    expect(
      reviewStatusTitle(
        reviewItems([set('a', 1), set('b', 2)], [request('r', 3)]),
      ),
    ).toBe('2 proposed change sets, 1 MCP request · Review');
    expect(
      reviewStatusTitle(reviewItems([], [request('r', 1), request('q', 2)])),
    ).toBe('2 MCP requests · Review');
  });
});

describe('mcpRequestView', () => {
  it('has no details without arguments, and nothing it replaces', () => {
    expect(mcpRequestView(request('q', 1))).toMatchObject({
      clientLabel: 'Claude',
      replaces: [],
      rules: [],
      argsJson: undefined,
    });
  });

  it('quotes the rules it would replace, built-ins flagged', () => {
    const view = mcpRequestView(
      request('q', 1, { replaces: ['Blocked (built-in)', 'Mine'] }),
    );
    expect(view.replaces).toEqual(['“Blocked” (built-in)', '“Mine”']);
  });
});

describe('an MCP request’s text', () => {
  it('says who wants what, and that nothing changes before approval', () => {
    expect(mcpRequestText(request('q', 1))).toBe(
      'Claude wants to comment on PAY-1',
    );
    expect(mcpRequestNote('Claude')).toContain('Claude');
  });

  it('pretty-prints what the client sent', () => {
    expect(mcpRequestArgsJson({ a: 1 })).toBe('{\n  "a": 1\n}');
    expect(mcpRequestArgsJson(undefined)).toBeUndefined();
  });
});
