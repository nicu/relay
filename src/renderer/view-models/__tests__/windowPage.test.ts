import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../../test/mocks/models.mock';
import { type NavListItem, peekCrumbName, sidebarPages } from '../windowPage';
import { pageTitle } from '../../../shared/pages';

describe('peekCrumbName', () => {
  it('names the page under a peek', () => {
    expect(peekCrumbName(pageTitle('release:#4.2'))).toBe('Release 4.2');
    expect(peekCrumbName(pageTitle('epic:PAY-776'))).toBe('Epic PAY-776');
    expect(
      peekCrumbName(pageTitle('project:PAY', { project: 'Payments' })),
    ).toBe('Project Payments');
    expect(peekCrumbName(pageTitle('releases'))).toBe('Releases');
  });
});

describe('sidebarPages', () => {
  const items: NavListItem[] = [
    { id: 'inbox', label: 'Inbox', icon: 'inbox-clear' },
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
    expect(shown.map((item) => item.id)).toEqual(['inbox', 'my-work']);
  });

  it('leaves Captures out: the palette and the Go menu reach it', () => {
    const withCaptures = [
      ...items,
      { id: 'captures', label: 'Captures', icon: 'lucide:camera' as const },
    ];
    expect(
      sidebarPages(withCaptures, facts).map((item) => item.id),
    ).not.toContain('captures');
  });

  it('lists the work pages in their order, automation and Errors left to the footer', () => {
    const shown = sidebarPages(
      [
        ...items,
        { id: 'rules', label: 'Rules', icon: 'flow' },
        { id: 'triage', label: 'Triage', icon: 'triage' },
        { id: 'errors', label: 'Errors', icon: 'warning' },
        { id: 'releases', label: 'Releases', icon: 'release' },
      ],
      facts,
    );
    expect(shown.map((item) => item.id)).toEqual([
      'inbox',
      'my-work',
      'triage',
      'releases',
      'assistant',
    ]);
  });
});
