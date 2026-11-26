import { describe, expect, it, vi } from 'vitest';
import type { SnoozeCondition } from '../../../shared/data/inbox';
import {
  MockInboxActor,
  MockInboxAsk,
  MockInboxCheck,
  MockInboxEvent,
  MockInboxItem,
  MockInboxReview,
} from '../../../test/mocks/inbox.mock';
import {
  itemActions,
  snoozeConditionOptions,
  type ItemHandlers,
} from '../inboxDetail';

const handlers = (over: Partial<ItemHandlers> = {}): ItemHandlers => ({
  assistantOn: true,
  openConversation: vi.fn(),
  done: vi.fn(),
  logTime: vi.fn(),
  openWeek: vi.fn(),
  showStandup: vi.fn(),
  copyStandup: vi.fn(),
  ...over,
});
const labels = (actions: { label: string }[]) => actions.map((a) => a.label);

describe('itemActions', () => {
  it('opens a draft’s chat only while a model is set up', () => {
    const item = MockInboxItem({
      ask: MockInboxAsk({ review: MockInboxReview() }),
    });
    expect(labels(itemActions(item, handlers()))).toEqual([
      'Open chat',
      'Done',
    ]);
    const off = handlers({ assistantOn: false });
    expect(labels(itemActions(item, off))).toEqual(['Done']);
  });

  it('takes an under-logged day to the Timesheet', () => {
    const on = handlers();
    const check = MockInboxCheck({ rule: 'underLogged', day: '2026-10-05' });
    const [logTime] = itemActions(MockInboxItem({ check }), on);
    logTime.onClick();
    expect(on.logTime).toHaveBeenCalledWith('2026-10-05');
  });

  it('offers nothing on an ordinary item', () => {
    expect(itemActions(MockInboxItem(), handlers())).toEqual([]);
  });
});

describe('snoozeConditionOptions', () => {
  it('picks the condition its row names', () => {
    const actor = MockInboxActor({ id: 'ana', name: 'Ana' });
    const item = MockInboxItem({ events: [MockInboxEvent({ actor })] });
    const picked: SnoozeCondition[] = [];
    const [first] = snoozeConditionOptions(item, (c) => picked.push(c));
    expect(first.id).toBe('by:ana');
    first.onSelect();
    expect(picked).toEqual([{ kind: 'commentBy', actor }]);
  });
});
