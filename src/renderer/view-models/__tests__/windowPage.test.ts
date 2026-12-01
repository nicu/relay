import { describe, expect, it } from 'vitest';
import { MockIssue, MockWorklogDraft } from '../../../test/mocks/models.mock';
import { MockReleaseLane } from '../../../test/mocks/src/shared/release-lanes.mock';
import type { ReleaseLane } from '../../../shared/release-lanes';
import {
  type NavListItem,
  peekCrumbName,
  sidebarPages,
  withPageCounts,
} from '../windowPage';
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

describe('sidebarPages’ My work badge', () => {
  const items: NavListItem[] = [
    { id: 'inbox', label: 'Inbox', icon: 'inbox-clear' },
    { id: 'my-work', label: 'My work', icon: 'person' },
  ];

  it('badges My work with the open issues that block someone', () => {
    const shown = sidebarPages(items, {
      assistantOn: false,
      unread: 0,
      open: [
        MockIssue({ blocks: ['NW-212'] }),
        MockIssue({ blocks: [] }),
        MockIssue({ blocks: undefined }),
      ],
    });
    expect(shown[1]).toMatchObject({ trailing: '3', badge: 1 });
  });

  it('leaves the badge off when nothing blocks anyone', () => {
    const shown = sidebarPages(items, {
      assistantOn: false,
      unread: 0,
      open: [MockIssue({ blocks: undefined })],
    });
    expect(shown[1].badge).toBeUndefined();
  });
});

describe('withPageCounts', () => {
  const NOW = new Date('2026-12-01T10:00').getTime();
  const items: NavListItem[] = [
    { id: 'triage', label: 'Triage', icon: 'triage' },
    { id: 'timesheet', label: 'Timesheet', icon: 'calendar' },
    { id: 'releases', label: 'Releases', icon: 'release' },
  ];
  const lane = (overrides: Partial<ReleaseLane>) =>
    MockReleaseLane({
      role: 'current',
      released: false,
      leftBehind: undefined,
      ...overrides,
    });

  it('counts what asks for something on each page', () => {
    const shown = withPageCounts(items, {
      triage: [
        MockIssue({
          assigneeId: undefined,
          epic: undefined,
          parent: undefined,
        }),
        MockIssue({ assigneeId: 'someone' }),
      ],
      drafts: [
        MockWorklogDraft({ timer: undefined }),
        MockWorklogDraft({ timer: undefined }),
        // A timer's entry isn't a draft.
        MockWorklogDraft({ timer: { held: 600, runningSince: null } }),
      ],
      releases: [
        lane({ name: '4.3', date: '2026-12-20' }),
        lane({ name: '4.2', date: '2026-11-27' }),
      ],
      now: NOW,
    });
    expect(shown.map((item) => item.trailing)).toEqual([
      '1',
      '2 drafts',
      '4.2 late',
    ]);
  });

  it('shows nothing where nothing asks', () => {
    const shown = withPageCounts(items, {
      triage: [MockIssue({ assigneeId: 'someone' })],
      drafts: [],
      releases: [
        lane({ name: '4.2', date: '2026-12-20' }),
        lane({ name: '4.1', date: '2026-11-01', released: true }),
        lane({ name: '4.0', date: '2026-10-01', role: 'recent' }),
      ],
      now: NOW,
    });
    expect(shown.map((item) => item.trailing)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });
});
