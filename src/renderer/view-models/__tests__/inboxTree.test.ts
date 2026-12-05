import { describe, expect, it } from 'vitest';
import {
  MockClearedItem,
  MockInboxIssue,
  MockInboxItem,
} from '../../../test/mocks/inbox.mock';
import {
  clearedViews,
  inboxRowView,
  inboxTree,
  readToggleView,
} from '../inboxTree';
import { groupItems } from '../inboxItem';

const NOW = Date.UTC(2026, 9, 5);
const comment = (id: string) => MockInboxItem({ id, group: 'comment' });
const status = (id: string) => MockInboxItem({ id, group: 'status' });

describe('inboxTree', () => {
  it('stays flat without grouping', () => {
    const items = [comment('a'), status('b')];
    const nodes = inboxTree(items, groupItems(items, 'none'), 'none', []);
    expect(nodes.map((node) => node.key)).toEqual(['a', 'b']);
  });

  it('counts each group’s rows', () => {
    const items = [comment('a'), comment('b')];
    const nodes = inboxTree(items, groupItems(items, 'type'), 'type', []);
    expect(nodes).toHaveLength(1);
    expect(nodes[0].item).toMatchObject({ kind: 'group', count: 2 });
  });

  it('groups by issue: asks first, then newest, none last', () => {
    const about = (id: string, key: string | null, group = 'comment') =>
      MockInboxItem({
        id,
        group: group as 'comment',
        issue: key
          ? MockInboxIssue({ key, summary: `About ${key}` })
          : undefined,
      });
    // Newest first, as the list orders them.
    // An issue's event item is `issue:` and its key: its group's id isn't.
    const items = [
      about('issue:PAY-1', 'PAY-1'),
      about('b', null),
      about('c', 'PAY-2'),
      about('d', 'PAY-1', 'status'),
      about('e', 'PAY-3', 'ask'),
    ];
    const nodes = inboxTree(items, groupItems(items, 'issue'), 'issue', []);
    expect(nodes.map((node) => node.key)).toEqual([
      'about:PAY-3',
      'about:PAY-1',
      'about:PAY-2',
      'about:none',
    ]);
    expect(nodes[1].item).toMatchObject({
      kind: 'group',
      title: 'About PAY-1',
      issueKey: 'PAY-1',
      count: 2,
    });
    expect(nodes[1].children?.map((node) => node.key)).toEqual([
      'issue:PAY-1',
      'd',
    ]);
    expect(nodes[3].item).toMatchObject({ title: 'Not about an issue' });
    expect(nodes[3].item).not.toHaveProperty('issueKey', expect.anything());
  });

  it('adds Snoozed last, under its own keys', () => {
    const nodes = inboxTree([], [], 'none', [comment('a')]);
    expect(nodes[0].item).toMatchObject({ title: 'Snoozed', icon: 'clock' });
    expect(nodes[0].children?.map((node) => node.key)).toEqual(['snoozed:a']);
  });

  it('leaves Snoozed out when nothing is shown there', () => {
    expect(inboxTree([], [], 'none', [])).toEqual([]);
  });
});

describe('inboxRowView', () => {
  it('weighs an unread title and names its checkbox', () => {
    const item = MockInboxItem({
      unread: true,
      issue: MockInboxIssue({ key: 'PAY-1' }),
    });
    expect(inboxRowView(item, NOW)).toMatchObject({
      issueKey: 'PAY-1',
      unread: true,
      titleVariant: 'entryTitleUnread',
      selectLabel: 'Select PAY-1',
    });
  });

  it('keeps a read title plain', () => {
    const item = MockInboxItem({ unread: false });
    expect(inboxRowView(item, NOW).titleVariant).toBe('entryTitle');
  });
});

describe('readToggleView', () => {
  it('offers the other state', () => {
    expect(readToggleView(true).label).toBe('Mark as read');
    expect(readToggleView(false).label).toBe('Mark as unread');
  });
});

describe('clearedViews', () => {
  it('turns a stored type into its icon’s view', () => {
    const [view] = clearedViews([MockClearedItem({ type: 'Bug' })]);
    expect(view.type?.name).toBe('Bug');
  });
});
