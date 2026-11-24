import { describe, expect, it } from 'vitest';
import { MockIssue, MockIssueStatus } from '../../test/mocks/models.mock';
import { NO_PILLS } from '../issue-search';
import {
  browseIssues,
  quickOpenSearches,
  numberJump,
  searchIssueResults,
  openIssueCall,
  passesTabFilter,
  typedKeyJump,
} from '../quick-open';

describe('passesTabFilter', () => {
  const tab = { key: 'APP-1', id: 't1', pinned: false };
  const pinned = { key: 'APP-1', id: 't1', pinned: true };

  it('shows everything on all', () => {
    expect(passesTabFilter('all', undefined)).toBe(true);
  });

  it('shows issues with a tab on open', () => {
    expect(passesTabFilter('open', tab)).toBe(true);
    expect(passesTabFilter('open', undefined)).toBe(false);
  });

  it('shows pinned tabs only on pinned', () => {
    expect(passesTabFilter('pinned', pinned)).toBe(true);
    expect(passesTabFilter('pinned', tab)).toBe(false);
  });
});

describe('numberJump', () => {
  it('finds the issue in your project', () => {
    const issue = MockIssue({ key: 'ONE-2318' });
    expect(numberJump('2318', 'ONE', { 'ONE-2318': issue }, [])).toEqual({
      issue,
    });
    expect(numberJump('2318', 'ONE', {}, [issue])).toEqual({ issue });
  });

  it('guesses the key while nothing has that number', () => {
    expect(numberJump('404', 'PAY', {}, [])).toEqual({ key: 'PAY-404' });
  });

  it('offers no guess when another project’s issue has the number', () => {
    const issue = MockIssue({ key: 'ONE-404' });
    expect(numberJump('404', 'PAY', {}, [issue])).toBeNull();
  });

  it('only takes a bare number, with a project to put it in', () => {
    expect(numberJump('404a', 'PAY', {}, [])).toBeNull();
    expect(numberJump('404', undefined, {}, [])).toBeNull();
  });
});

describe('typedKeyJump', () => {
  it('offers a whole key no row shows yet, upper-cased', () => {
    expect(typedKeyJump('pay-12', new Set())).toBe('PAY-12');
  });

  it('adds nothing for a key already shown, or for plain words', () => {
    expect(typedKeyJump('pay-12', new Set(['PAY-12']))).toBeNull();
    expect(typedKeyJump('login', new Set())).toBeNull();
  });
});

describe('openIssueCall', () => {
  const window = { standalone: false };

  it('opens the issue in the window', () => {
    expect(openIssueCall('APP-1', 'show', window)).toEqual({
      id: 'issues.open',
      params: { key: 'APP-1' },
    });
  });

  it('opens a tab behind, or Jira, as asked', () => {
    expect(openIssueCall('APP-1', 'background', window).id).toBe('tabs.open');
    expect(openIssueCall('APP-1', 'jira', window).id).toBe(
      'issues.openInBrowser',
    );
  });

  it('shows the issue in the main window from the spotlight', () => {
    expect(openIssueCall('APP-1', 'show', { standalone: true }).id).toBe(
      'spotlight.openIssue',
    );
  });
});

describe('browseIssues', () => {
  const open = MockIssueStatus({ category: 'indeterminate' });
  const done = MockIssueStatus({ category: 'done' });

  it('lists the recent, then My work’s open issues not among them', () => {
    const recent = MockIssue({ key: 'A-1', status: open });
    const mine = MockIssue({ key: 'A-2', status: open });
    const closed = MockIssue({ key: 'A-3', status: done });
    const shown = browseIssues(
      {
        tabs: [],
        recent: [{ page: 'issue:A-1', at: 1 }],
        issues: { 'A-1': recent },
      },
      [recent, mine, closed],
    );
    expect(shown).toEqual({ kind: 'recent', recent: [recent], mine: [mine] });
  });

  const a1 = MockIssue({ key: 'A-1', status: open });
  const a2 = MockIssue({ key: 'A-2', status: done });
  const a3 = MockIssue({ key: 'A-3', status: open });
  const a4 = MockIssue({ key: 'A-4', status: open });
  const view = {
    // The strip's order: pinned first; a page that isn't an issue's is
    // left out.
    tabs: [
      { key: 'A-2', pinned: true },
      { key: 'A-1', pinned: true },
      { key: 'A-3', pinned: false },
      { page: 'my-work', pinned: false },
    ].map(({ key, page, pinned }, i) => ({
      id: `t${i}`,
      history: [page ?? `issue:${key}`],
      index: 0,
      pinned,
    })),
    recent: [
      { page: 'issue:A-4', at: 2 },
      { page: 'week', at: 2 },
      { page: 'issue:A-2', at: 1 },
    ],
    issues: { 'A-1': a1, 'A-2': a2, 'A-3': a3, 'A-4': a4 },
  };

  it('with In tabs, lists every issue tab in the strip’s order, not Recent or My work', () => {
    expect(browseIssues(view, [a4], { filter: 'open' })).toEqual({
      kind: 'tabs',
      filter: 'open',
      tabs: [a2, a1, a3],
    });
  });

  it('with Pinned, lists the pinned tabs only', () => {
    expect(browseIssues(view, [a4], { filter: 'pinned' })).toEqual({
      kind: 'tabs',
      filter: 'pinned',
      tabs: [a2, a1],
    });
  });

  it('with Not done, leaves the done ones out of either', () => {
    expect(
      browseIssues(view, [], { filter: 'pinned', notDone: true }),
    ).toMatchObject({ tabs: [a1] });
    expect(browseIssues(view, [], { notDone: true })).toMatchObject({
      recent: [a4],
    });
  });

  it('skips a tab whose issue isn’t stored yet', () => {
    expect(
      browseIssues({ ...view, issues: { 'A-1': a1 } }, [], { filter: 'open' }),
    ).toMatchObject({ tabs: [a1] });
  });
});

describe('quickOpenSearches', () => {
  it('searches what is typed, or a scope or a person picked', () => {
    expect(quickOpenSearches('nw', NO_PILLS)).toBe(true);
    expect(
      quickOpenSearches('', { ...NO_PILLS, scope: 'comments' } as never),
    ).toBe(true);
    expect(
      quickOpenSearches('', {
        ...NO_PILLS,
        people: { assignee: { id: 'me', name: 'Me' } },
      } as never),
    ).toBe(true);
  });

  it('browses with nothing typed, Not done and the tab filter included', () => {
    expect(quickOpenSearches('', NO_PILLS)).toBe(false);
    expect(quickOpenSearches('', { ...NO_PILLS, notDone: true })).toBe(false);
  });
});

describe('searchIssueResults', () => {
  const results = (over: Partial<Parameters<typeof searchIssueResults>[0]>) =>
    searchIssueResults({
      needle: 'login',
      filter: 'all',
      project: undefined,
      tabs: new Map(),
      view: { issues: {} },
      found: [],
      jira: undefined,
      ...over,
    });

  it('jumps to a bare number’s issue, and lists it once', () => {
    const issue = MockIssue({ key: 'PAY-12' });
    const { jumps, best } = results({
      needle: '12',
      project: 'PAY',
      found: [issue],
    });
    expect(jumps).toEqual([{ issue }]);
    expect(best).toEqual([]);
  });

  it('offers a whole key typed, and Jira’s for the same text only', () => {
    const remote = MockIssue({ key: 'PAY-9' });
    const typed = results({
      needle: 'pay-12',
      jira: { query: 'pay-12', issues: [remote] },
    });
    expect(typed.jumps).toEqual([{ key: 'PAY-12' }]);
    expect(typed.jira).toEqual([remote]);
    expect(
      results({ jira: { query: 'other', issues: [remote] } }).jira,
    ).toEqual([]);
  });

  it('lets through what the tab filter does', () => {
    const tabbed = MockIssue({ key: 'A-1' });
    const other = MockIssue({ key: 'A-2' });
    const { best } = results({
      filter: 'open',
      tabs: new Map([['A-1', { key: 'A-1', id: 't1', pinned: false }]]),
      found: [tabbed, other],
    });
    expect(best.map((i) => i.key)).toEqual(['A-1']);
  });
});
