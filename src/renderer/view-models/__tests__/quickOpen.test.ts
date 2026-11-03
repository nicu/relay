import { describe, expect, it } from 'vitest';
import type { TabsView } from '../../../shared/tabs';
import {
  MockIssue,
  MockIssueSearchResult,
  MockIssueStatus,
} from '../../../test/mocks/models.mock';
import {
  browseSections,
  quickOpenHints,
  quickOpenNote,
  quickOpenPlaceholder,
  searchSections,
  type IssueRowContext,
  type SearchSectionsInput,
} from '../quickOpen';
import { NO_PILLS } from '../../../shared/issue-search';

const view = (overrides: Partial<TabsView> = {}): TabsView => ({
  tabs: [],
  groups: [],
  recent: [],
  issues: {},
  ...overrides,
});

const context = (
  overrides: Partial<IssueRowContext> = {},
): IssueRowContext => ({
  tabs: new Map(),
  recentAt: new Map(),
  words: '',
  now: 1_000_000,
  ...overrides,
});

const search = (
  overrides: Partial<SearchSectionsInput> = {},
): SearchSectionsInput => {
  const query = overrides.query ?? 'login';
  return {
    query,
    needle: query.trim().toLowerCase(),
    operators: false,
    pills: NO_PILLS,
    filter: 'all',
    project: undefined,
    view: view(),
    found: [],
    jira: undefined,
    standalone: false,
    ...overrides,
  };
};

const section = (sections: { id: string; rows: unknown[] }[], id: string) =>
  sections.find((s) => s.id === id)?.rows as { id: string; key: string }[];

describe('browseSections', () => {
  it('lists recent issues first, then My work without them', () => {
    const recent = MockIssue({ key: 'APP-1' });
    const assigned = MockIssue({
      key: 'APP-2',
      status: MockIssueStatus({ category: 'indeterminate' }),
    });
    const sections = browseSections(
      view({
        recent: [{ key: 'APP-1', at: 1 }],
        issues: { 'APP-1': recent },
      }),
      [recent, assigned],
      context(),
    );
    expect(section(sections, 'recent').map((r) => r.key)).toEqual(['APP-1']);
    expect(section(sections, 'mine').map((r) => r.key)).toEqual(['APP-2']);
  });

  it('with a tab filter on, lists its tabs instead', () => {
    const pinned = MockIssue({ key: 'APP-1' });
    const open = MockIssue({ key: 'APP-2' });
    const shown = view({
      tabs: [
        { key: 'APP-1', pinned: true },
        { key: 'APP-2', pinned: false },
      ],
      recent: [{ key: 'APP-2', at: 1 }],
      issues: { 'APP-1': pinned, 'APP-2': open },
    });
    const pinnedOnly = browseSections(shown, [open], context(), {
      filter: 'pinned',
    });
    expect(pinnedOnly.map((s) => [s.id, s.title])).toEqual([
      ['pinned', 'Pinned'],
    ]);
    expect(section(pinnedOnly, 'pinned').map((r) => r.key)).toEqual(['APP-1']);
    const inTabs = browseSections(shown, [], context(), { filter: 'open' });
    expect(inTabs.map((s) => s.title)).toEqual(['In tabs']);
    expect(section(inTabs, 'open').map((r) => r.key)).toEqual([
      'APP-1',
      'APP-2',
    ]);
  });

  it('leaves done work out of My work', () => {
    const done = MockIssue({
      status: MockIssueStatus({ category: 'done' }),
    });
    expect(section(browseSections(view(), [done], context()), 'mine')).toEqual(
      [],
    );
  });

  it('marks tabs and says when each was opened', () => {
    const issue = MockIssue({ key: 'APP-1' });
    const [recent] = browseSections(
      view({ recent: [{ key: 'APP-1', at: 1 }], issues: { 'APP-1': issue } }),
      [],
      context({
        tabs: new Map([['APP-1', { key: 'APP-1', pinned: true }]]),
        recentAt: new Map([['APP-1', 1]]),
      }),
    );
    expect(recent.rows[0]).toMatchObject({
      mark: 'pinned',
      meta: expect.any(String),
    });
  });
});

describe('searchSections', () => {
  it('shows matches, leaving out what the tab filter hides', () => {
    const kept = MockIssueSearchResult({ key: 'APP-1' });
    const hidden = MockIssueSearchResult({ key: 'APP-2' });
    const sections = searchSections(
      search({ found: [kept, hidden], filter: 'open' }),
      context({ tabs: new Map([['APP-1', { key: 'APP-1', pinned: false }]]) }),
    );
    expect(section(sections, 'best').map((r) => r.key)).toEqual(['APP-1']);
  });

  it('jumps to a number in the project, and doesn’t list it twice', () => {
    const issue = MockIssueSearchResult({ key: 'ONE-23' });
    const sections = searchSections(
      search({ query: '23', project: 'ONE', found: [issue] }),
      context(),
    );
    expect(section(sections, 'jump').map((r) => r.id)).toEqual(['jump:ONE-23']);
    expect(section(sections, 'best')).toEqual([]);
  });

  it('offers a whole key that nothing stored has', () => {
    const sections = searchSections(search({ query: 'pay-12' }), context());
    expect(section(sections, 'jump')).toEqual([
      expect.objectContaining({ key: 'PAY-12', label: 'Go to PAY-12' }),
    ]);
  });

  it('shows what only Jira has, for the query asked', () => {
    const stored = MockIssueSearchResult({ key: 'APP-1' });
    const issues = [MockIssue({ key: 'APP-1' }), MockIssue({ key: 'APP-2' })];
    const sections = searchSections(
      search({ found: [stored], jira: { query: 'login', issues } }),
      context(),
    );
    expect(section(sections, 'jira').map((r) => r.key)).toEqual(['APP-2']);
    const stale = searchSections(
      search({ jira: { query: 'older', issues } }),
      context(),
    );
    expect(section(stale, 'jira')).toEqual([]);
  });

  it('leads with the operator being completed, else keeps it after', () => {
    const order = (query: string) =>
      searchSections(search({ query }), context()).map((s) => s.id);
    expect(order('is:')[0]).toBe('operators');
    const typing = order('comm');
    expect(typing.indexOf('operators')).toBeGreaterThan(typing.indexOf('jira'));
  });

  it('offers All search operators… only where Settings can show', () => {
    const ids = (standalone: boolean) =>
      section(
        searchSections(search({ query: 'is:', standalone }), context()),
        'operators',
      ).map((r) => r.id);
    expect(ids(false)).toContain('operators');
    expect(ids(true)).not.toContain('operators');
  });

  it('turns plain words into what they could be', () => {
    const sections = searchSections(search({ query: 'ana' }), context());
    expect(section(sections, 'where')).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          label: '“ana” in comments',
          pill: 'scope:comment',
        }),
        expect.objectContaining({
          label: 'Comments by “ana”',
          pill: 'person:by',
        }),
      ]),
    );
  });

  it('drops what a pill already holds from those rows', () => {
    const sections = searchSections(
      search({
        query: 'ana',
        pills: { ...NO_PILLS, scope: 'comment' },
      }),
      context(),
    );
    const rows = section(sections, 'where') as unknown as { pill: string }[];
    expect(rows.every((row) => !row.pill.startsWith('scope:'))).toBe(true);
  });
});

describe('quickOpenHints', () => {
  it('shows the pills’ keys while in them', () => {
    const hints = quickOpenHints(true, {}, 'macos');
    expect(hints.map((hint) => hint.label)).toEqual([
      'Move',
      'Toggle',
      'Remove',
      'Results',
    ]);
  });

  it('shows only the bindings the user still has', () => {
    const hints = quickOpenHints(false, { pin: 'Mod+Alt+P' }, 'macos');
    expect(hints.map((hint) => hint.label)).toEqual([
      'Move',
      'Open',
      'Filters',
      'Pin',
    ]);
  });
});

describe('quickOpenNote', () => {
  it('teaches the number jump until something is typed', () => {
    expect(quickOpenNote('', 'ONE')).toBe('Type 2318 to jump to ONE-2318');
    expect(quickOpenNote('', undefined)).toBeUndefined();
    expect(quickOpenNote('login', 'ONE')).toMatch(/^Narrow issues/);
  });
});

describe('quickOpenPlaceholder', () => {
  const group = {
    id: 'g1',
    name: 'Release',
    color: 'blue',
    collapsed: false,
  } as never;

  it('names the group an issue will open in', () => {
    expect(quickOpenPlaceholder('g1', [group])).toBe(
      'Open an issue in “Release”…',
    );
    expect(quickOpenPlaceholder('gone', [group])).toBe(
      'Open an issue in “the group”…',
    );
    expect(quickOpenPlaceholder(undefined, [group])).toBe('Go to issue…');
  });
});
