import { describe, expect, it } from 'vitest';
import { MockIssue, MockWorklogDraft } from '../../../test/mocks/models.mock';
import {
  type NavListItem,
  peekCrumbName,
  sidebarPages,
  withPageCounts,
} from '../windowPage';
import { pageTitle } from '../../../shared/pages';
import { MODULES_CORE } from '../../../shared/modules';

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
      // Something waits in Triage, and the site has a release.
      { ...facts, triage: 2, releases: 1 },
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

  it('counts My work’s open issues, with no badge for what blocks someone', () => {
    const shown = sidebarPages(items, {
      assistantOn: false,
      unread: 0,
      open: [
        MockIssue({ blocks: ['NW-212'] }),
        MockIssue({ blocks: [] }),
        MockIssue({ blocks: undefined }),
      ],
    });
    expect(shown[1]).toMatchObject({ trailing: '3' });
    expect(shown[1]).not.toHaveProperty('badge');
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
  const items: NavListItem[] = [
    { id: 'triage', label: 'Triage', icon: 'triage' },
    { id: 'timesheet', label: 'Timesheet', icon: 'calendar' },
    { id: 'releases', label: 'Releases', icon: 'release' },
  ];

  it('counts this week’s drafts on the Timesheet, and nothing else', () => {
    const shown = withPageCounts(items, {
      drafts: [
        MockWorklogDraft({ timer: undefined }),
        MockWorklogDraft({ timer: undefined }),
        // A timer's entry isn't a draft.
        MockWorklogDraft({ timer: { held: 600, runningSince: null } }),
      ],
    });
    expect(shown.map((item) => item.trailing)).toEqual([
      undefined,
      '2 drafts',
      undefined,
    ]);
  });

  it('shows nothing without drafts', () => {
    const shown = withPageCounts(items, { drafts: [] });
    expect(shown.map((item) => item.trailing)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
  });
});

describe('sidebarPages with feature modules', () => {
  it('leaves out the pages of a module that’s off', () => {
    const items: NavListItem[] = [
      { id: 'inbox', label: 'Inbox', icon: 'inbox-clear' },
      { id: 'triage', label: 'Triage', icon: 'triage' },
      { id: 'timesheet', label: 'Timesheet', icon: 'calendar' },
      { id: 'releases', label: 'Releases', icon: 'release' },
    ];
    const shown = sidebarPages(items, {
      assistantOn: true,
      modules: { ...MODULES_CORE, releases: true },
      unread: 0,
      open: [],
      triage: 1,
      releases: 1,
    });
    expect(shown.map((item) => item.id)).toEqual([
      'inbox',
      'timesheet',
      'releases',
    ]);
  });
});

describe('sidebarPages waiting for something to show', () => {
  const items: NavListItem[] = [
    { id: 'inbox', label: 'Inbox', icon: 'inbox-clear' },
    { id: 'triage', label: 'Triage', icon: 'triage' },
    { id: 'releases', label: 'Releases', icon: 'release' },
  ];
  const shown = (facts: {
    triage?: number;
    releases?: number;
    current?: string;
  }) =>
    sidebarPages(items, {
      assistantOn: true,
      unread: 0,
      open: [],
      ...facts,
    });

  it('drops Triage with nothing waiting and Releases with no release', () => {
    expect(shown({ triage: 0, releases: 0 }).map((item) => item.id)).toEqual([
      'inbox',
    ]);
  });

  it('counts what waits in Triage', () => {
    const triage = shown({ triage: 3, releases: 1 }).find(
      (item) => item.id === 'triage',
    );
    expect(triage?.trailing).toBe('3');
  });

  it('keeps the page shown, and neither before it’s read', () => {
    expect(
      shown({ triage: 0, releases: 0, current: 'triage' }).map(
        (item) => item.id,
      ),
    ).toEqual(['inbox', 'triage']);
    expect(shown({}).map((item) => item.id)).toEqual(['inbox']);
  });
});
