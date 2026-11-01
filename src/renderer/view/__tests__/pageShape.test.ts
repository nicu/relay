import { describe, expect, it } from 'vitest';
import { pageView } from '../../../shared/pages';
import { MockInboxIssue, MockInboxItem } from '../../../test/mocks/inbox.mock';
import { MockIssue } from '../../../test/mocks/models.mock';
import type { NavListItem } from '../../presenters/NavListPresenter';
import { pagePanes, pageScope, sidebarPages } from '../pageShape';

const none = { listIssue: null, epicIssue: null };
const page = (id: string, type?: string) => pageView(id, () => type);

describe('pagePanes', () => {
  it('is the page’s pane alone with nothing selected', () => {
    expect(pagePanes({ label: 'Epic' }, null)).toEqual([
      { value: 'page', label: 'Epic', lead: undefined },
    ]);
  });

  it('adds the selected issue, by its shown key', () => {
    expect(pagePanes({ label: 'Epic', lead: 'e' }, 'ONE-6', 'i')).toEqual([
      { value: 'page', label: 'Epic', lead: 'e' },
      { value: 'issue', label: 'ONE-6', issueKey: true, lead: 'i' },
    ]);
  });
});

describe('pageScope', () => {
  it('is an issue page’s issue', () => {
    expect(pageScope(page('issue:ONE-1', 'Story'), none)).toEqual({
      kind: 'issue',
      key: 'ONE-1',
    });
  });

  it('is the epic until an issue is selected on its page', () => {
    const epic = page('epic:ONE-5');
    expect(pageScope(epic, none)).toEqual({ kind: 'epic', key: 'ONE-5' });
    expect(pageScope(epic, { ...none, epicIssue: 'ONE-6' })).toEqual({
      kind: 'issue',
      key: 'ONE-6',
    });
  });

  it('is Inbox’s open item, by its issue', () => {
    const inboxItem = MockInboxItem({
      id: 'item',
      issue: MockInboxIssue({ key: 'ONE-2' }),
    });
    expect(pageScope(page('needs-me'), { ...none, inboxItem })).toEqual({
      kind: 'inboxItem',
      key: 'ONE-2',
      itemId: 'item',
    });
  });

  it('is nothing on an Inbox item without an issue', () => {
    const inboxItem = MockInboxItem();
    expect(pageScope(page('needs-me'), { ...none, inboxItem })).toBeNull();
  });

  it('is a list’s open issue, on lists only', () => {
    const selection = { ...none, listIssue: 'ONE-3' };
    expect(pageScope(page('my-work'), selection)).toEqual({
      kind: 'issue',
      key: 'ONE-3',
    });
    expect(pageScope(page('week'), selection)).toBeNull();
  });
});

describe('sidebarPages', () => {
  const items: NavListItem[] = [
    { id: 'needs-me', label: 'Inbox', icon: 'inbox-clear' },
    { id: 'my-work', label: 'My work', icon: 'person' },
    { id: 'assistant', label: 'Assistant', icon: 'sparkle' },
    { id: 'recipes', label: 'Recipes', icon: 'sparkle' },
  ];
  const facts = { assistantOn: true, inboxItems: [], open: [] };

  it('counts Inbox’s unread and My work’s open issues', () => {
    const shown = sidebarPages(items, {
      ...facts,
      inboxItems: [
        MockInboxItem({ unread: true }),
        MockInboxItem({ unread: false }),
      ],
      open: [MockIssue(), MockIssue(), MockIssue()],
    });
    expect(shown[0].badge).toBe(1);
    expect(shown[1].trailing).toBe('3');
  });

  it('hides the Assistant’s pages until a model is set up', () => {
    const shown = sidebarPages(items, { ...facts, assistantOn: false });
    expect(shown.map((item) => item.id)).toEqual(['needs-me', 'my-work']);
  });
});
