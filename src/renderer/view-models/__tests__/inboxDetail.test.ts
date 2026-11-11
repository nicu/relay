import { describe, expect, it, vi } from 'vitest';
import type { SnoozeCondition } from '../../../shared/data/inbox';
import {
  MockInboxActor,
  MockInboxAsk,
  MockInboxCheck,
  MockInboxEvent,
  MockInboxIssue,
  MockInboxItem,
  MockInboxReview,
} from '../../../test/mocks/inbox.mock';
import {
  itemActions,
  requestView,
  snoozeConditionOptions,
  type ItemHandlers,
} from '../inboxDetail';

const handlers = (over: Partial<ItemHandlers> = {}): ItemHandlers => ({
  assistantOn: true,
  approveRequest: vi.fn(),
  denyRequest: vi.fn(),
  approveAsk: vi.fn(),
  openConversation: vi.fn(),
  done: vi.fn(),
  logTime: vi.fn(),
  openWeek: vi.fn(),
  showStandup: vi.fn(),
  copyStandup: vi.fn(),
  commentOn: vi.fn(),
  captureCommand: vi.fn(),
  ...over,
});
const labels = (actions: { label: string }[]) => actions.map((a) => a.label);
const request = {
  id: 'q',
  clientLabel: 'Claude',
  tool: 'jira_comment',
  summary: 'Comment on PAY-1',
};

describe('itemActions', () => {
  it('approves or denies an MCP request', () => {
    const on = handlers();
    const [approve, deny] = itemActions(MockInboxItem({ request }), on);
    approve.onClick();
    deny.onClick();
    expect(on.approveRequest).toHaveBeenCalledWith('q');
    expect(on.denyRequest).toHaveBeenCalledWith('q');
  });

  it('approves a rule’s ask for its issue', () => {
    const on = handlers();
    const item = MockInboxItem({
      ask: MockInboxAsk({ id: 'a' }),
      issue: MockInboxIssue({ key: 'PAY-1' }),
    });
    const actions = itemActions(item, on);
    expect(labels(actions)).toEqual(['Approve', 'Done']);
    actions[0].onClick();
    expect(on.approveAsk).toHaveBeenCalledWith('a', 'PAY-1');
  });

  it('opens a draft’s conversation only while a model is set up', () => {
    const item = MockInboxItem({
      ask: MockInboxAsk({ review: MockInboxReview() }),
    });
    expect(labels(itemActions(item, handlers()))).toEqual([
      'Open conversation',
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

describe('requestView', () => {
  it('has no details without arguments, and nothing it replaces', () => {
    expect(requestView(request)).toMatchObject({
      clientLabel: 'Claude',
      replaces: [],
      rules: [],
      argsJson: undefined,
    });
  });
});
