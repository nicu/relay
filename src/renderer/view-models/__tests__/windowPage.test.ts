import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../../test/mocks/models.mock';
import type { NavListItem } from '../../presenters/NavListPresenter';
import { pagePanes, sidebarPages } from '../windowPage';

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

describe('sidebarPages', () => {
  const items: NavListItem[] = [
    { id: 'needs-me', label: 'Inbox', icon: 'inbox-clear' },
    { id: 'my-work', label: 'My work', icon: 'person' },
    { id: 'assistant', label: 'Assistant', icon: 'sparkle' },
    { id: 'recipes', label: 'Recipes', icon: 'sparkle' },
  ];
  const facts = { assistantOn: true, unread: 0, open: [] };

  it('counts Inbox’s unread and My work’s open issues', () => {
    const shown = sidebarPages(items, {
      ...facts,
      unread: 1,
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

describe('the Errors row', () => {
  const items: NavListItem[] = [
    { id: 'errors', label: 'Errors', icon: 'warning' },
  ];
  const facts = { assistantOn: true, unread: 0, open: [] };

  it('counts quietly what came since the page showed, and nothing at none', () => {
    expect(sidebarPages(items, { ...facts, errors: 3 })[0].trailing).toBe('3');
    expect(sidebarPages(items, { ...facts, errors: 0 })[0]).toEqual(items[0]);
  });
});
