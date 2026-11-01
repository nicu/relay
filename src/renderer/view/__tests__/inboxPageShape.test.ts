import { describe, expect, it } from 'vitest';
import {
  MockClearedItem,
  MockInboxIssue,
  MockInboxItem,
} from '../../../test/mocks/inbox.mock';
import {
  clearedViews,
  inboxOrder,
  inboxPalette,
  inboxRowView,
  inboxTree,
  readToggleView,
} from '../inboxPageShape';
import { groupItems } from '../inboxShape';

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

  it('adds Snoozed last, under its own keys', () => {
    const nodes = inboxTree([], [], 'none', [comment('a')]);
    expect(nodes[0].item).toMatchObject({ title: 'Snoozed', icon: 'clock' });
    expect(nodes[0].children?.map((node) => node.key)).toEqual(['snoozed:a']);
  });

  it('leaves Snoozed out when nothing is shown there', () => {
    expect(inboxTree([], [], 'none', [])).toEqual([]);
  });
});

describe('inboxOrder', () => {
  const items = [comment('a'), status('b')];
  const groups = groupItems(items, 'type');

  it('skips what a folded group hides', () => {
    const shown = inboxOrder(groups, 'type', ['type:status']);
    expect(shown).toEqual(['a']);
  });

  it('ignores folds without groups', () => {
    const flat = groupItems(items, 'none');
    expect(inboxOrder(flat, 'none', ['all'])).toEqual(['a', 'b']);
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
    expect(readToggleView(true).label).toBe('Mark read');
    expect(readToggleView(false).label).toBe('Mark unread');
  });
});

describe('inboxPalette', () => {
  const issued = (key: string) =>
    MockInboxItem({ issue: MockInboxIssue({ key }) });

  it('publishes nothing with nothing selected', () => {
    expect(inboxPalette([], NOW)).toBeNull();
  });

  it('offers issue commands only when every item has an issue', () => {
    const all = inboxPalette([issued('A-1'), issued('A-1')], NOW);
    expect(all?.kinds).toEqual(['inboxItem', 'issue']);
    expect(all?.issueKeys).toEqual(['A-1']);
    const mixed = inboxPalette([issued('A-1'), MockInboxItem()], NOW);
    expect(mixed?.kinds).toEqual(['inboxItem']);
  });
});

describe('clearedViews', () => {
  it('turns a stored type into its icon’s view', () => {
    const [view] = clearedViews([MockClearedItem({ type: 'Bug' })]);
    expect(view.type?.name).toBe('Bug');
  });
});
