import { describe, expect, it } from 'vitest';
import {
  MockInboxActor,
  MockInboxAsk,
  MockInboxCheck,
  MockInboxEvent,
  MockInboxItem,
  MockInboxReview,
  MockInboxRule,
} from '../../test/mocks/inbox.mock';
import { CHECK_RULES } from '../inbox-text';
import {
  askNote,
  conditionId,
  inboxEmptyDetail,
  itemAsk,
  itemReason,
  requestArgsJson,
  reviewNote,
  snoozeConditions,
} from '../inbox-notes';

describe('itemReason', () => {
  it('gives a rule’s reason, and the rule to edit', () => {
    const rule = MockInboxRule({ id: 'r1', reason: 'You follow it' });
    expect(itemReason(MockInboxItem({ rule }))).toEqual({
      text: 'You follow it',
      ruleId: 'r1',
    });
  });

  it('falls back on the rule’s name', () => {
    const rule = MockInboxRule({ name: 'Blocked', reason: undefined });
    expect(itemReason(MockInboxItem({ rule }))?.text).toBe('Blocked');
  });

  it('explains a check, with no rule to edit', () => {
    const check = MockInboxCheck({ rule: 'stale' });
    expect(itemReason(MockInboxItem({ check }))).toEqual({
      text: CHECK_RULES.stale,
    });
  });

  it('has nothing to say without either', () => {
    expect(itemReason(MockInboxItem())).toBeUndefined();
  });
});

describe('itemAsk', () => {
  it('says who an MCP request came from', () => {
    const request = {
      id: 'q',
      clientLabel: 'Claude',
      tool: 'jira_comment',
      summary: 'Comment on PAY-1',
    };
    expect(itemAsk(MockInboxItem({ request }))?.note).toContain('Claude');
  });

  it('says a rule’s change waits for approval', () => {
    const ask = MockInboxAsk({ text: 'Move to Done', target: 'Done' });
    expect(itemAsk(MockInboxItem({ ask }))).toEqual({
      text: 'Move to Done',
      note: askNote('Done'),
    });
  });

  it('tells a failed draft from one to review', () => {
    const failed = MockInboxAsk({
      review: MockInboxReview({ error: 'No model' }),
    });
    expect(itemAsk(MockInboxItem({ ask: failed }))?.note).toBe(
      'The Assistant couldn’t draft it: No model',
    );
    const waiting = MockInboxAsk({ review: MockInboxReview() });
    expect(itemAsk(MockInboxItem({ ask: waiting }))?.note).toBe(
      reviewNote(undefined),
    );
  });

  it('has none on a plain item', () => {
    expect(itemAsk(MockInboxItem())).toBeUndefined();
  });
});

describe('requestArgsJson', () => {
  it('pretty-prints what the client sent', () => {
    expect(requestArgsJson({ a: 1 })).toBe('{\n  "a": 1\n}');
  });

  it('shows no details without arguments', () => {
    expect(requestArgsJson(undefined)).toBeUndefined();
  });
});

describe('inboxEmptyDetail', () => {
  it('mentions what’s snoozed only when something is', () => {
    expect(inboxEmptyDetail(2)).toContain('2 snoozed.');
    expect(inboxEmptyDetail(0)).not.toContain('snoozed');
  });
});

describe('snoozeConditions', () => {
  const ana = MockInboxActor({ id: 'ana' });

  it('offers nothing for several items or one without events', () => {
    expect(snoozeConditions(undefined)).toEqual([]);
    expect(snoozeConditions(MockInboxItem({ events: [] }))).toEqual([]);
  });

  it('waits for other people, once each, never yourself', () => {
    const events = [
      MockInboxEvent({ actor: ana }),
      MockInboxEvent({ actor: ana }),
      MockInboxEvent({ actor: MockInboxActor({ id: 'me' }), self: true }),
    ];
    const ids = snoozeConditions(MockInboxItem({ events })).map(conditionId);
    expect(ids).toEqual(['by:ana', 'statusChange', 'anyChange']);
  });
});
