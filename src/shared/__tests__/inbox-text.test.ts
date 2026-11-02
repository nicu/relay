import { describe, expect, it } from 'vitest';
import {
  MockInboxCheck,
  MockInboxIssue,
  MockInboxItem,
  MockInboxReview,
  MockInboxRule,
} from '../../test/mocks/inbox.mock';
import { itemDay, itemTitle, untilText } from '../inbox-text';

describe('itemTitle', () => {
  it('is the issue’s summary', () => {
    const item = MockInboxItem({ issue: MockInboxIssue({ summary: 'Pay' }) });
    expect(itemTitle(item)).toBe('Pay');
  });

  it('is a general draft’s title, else the Assistant', () => {
    const ask = (review: object) => ({ text: '', review }) as never;
    expect(
      itemTitle(
        MockInboxItem({
          ask: ask(MockInboxReview({ title: 'Plan', issueKey: undefined })),
        }),
      ),
    ).toBe('Plan');
    expect(
      itemTitle(
        MockInboxItem({
          ask: ask({
            ...MockInboxReview(),
            title: undefined,
            issueKey: undefined,
          }),
        }),
      ),
    ).toBe('Assistant');
  });

  it('is a summary rule’s name, else a day rule’s day', () => {
    const summary = MockInboxItem({
      check: MockInboxCheck({ rule: 'summary' }),
      rule: MockInboxRule({ name: 'Weekly' }),
    });
    expect(itemTitle(summary)).toBe('Weekly');
    const day = MockInboxItem({ id: 'rule:r1:2026-10-05' });
    expect(itemDay(day)).toBe('2026-10-05');
    expect(itemTitle(day)).not.toBe('');
  });
});

describe('untilText', () => {
  it('says nothing for an item not snoozed', () => {
    expect(untilText(MockInboxItem(), '24h')).toBe('');
  });

  it('says what it waits for, else when it wakes', () => {
    const waiting = MockInboxItem({
      snooze: { condition: { kind: 'statusChange' } } as never,
    });
    expect(untilText(waiting, '24h')).toBe('Until status changes');
    const timed = MockInboxItem({
      snooze: { until: new Date(2026, 9, 5, 14, 30).getTime() } as never,
    });
    expect(untilText(timed, '24h')).toMatch(/^Until .*14:30/);
  });
});
