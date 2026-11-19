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
    { id: 'skills', label: 'Skills', icon: 'sparkle' },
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

  it('hides the Assistant until a model is set up', () => {
    const shown = sidebarPages(items, { ...facts, assistantOn: false });
    expect(shown.map((item) => item.id)).toEqual(['needs-me', 'my-work']);
  });

  it('lists Captures, with their count, once there is one', () => {
    const withCaptures = [
      ...items,
      { id: 'captures', label: 'Captures', icon: 'lucide:camera' as const },
    ];
    expect(
      sidebarPages(withCaptures, facts).map((item) => item.id),
    ).not.toContain('captures');
    const shown = sidebarPages(withCaptures, { ...facts, captures: 7 });
    expect(shown.find((item) => item.id === 'captures')).toMatchObject({
      trailing: '7',
    });
  });

  it('leaves out the pages reached from elsewhere', () => {
    const shown = sidebarPages(
      [
        ...items,
        { id: 'rules', label: 'Rules', icon: 'flow' },
        { id: 'triage', label: 'Triage', icon: 'triage' },
        { id: 'errors', label: 'Errors', icon: 'warning' },
      ],
      facts,
    );
    expect(shown.map((item) => item.id)).toEqual([
      'needs-me',
      'my-work',
      'assistant',
    ]);
  });
});
