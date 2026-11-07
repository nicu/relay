import { describe, expect, it } from 'vitest';
import { MockIssueRef } from '../../../test/mocks/models.mock';
import {
  MockIssueTab,
  MockTabGroup,
  MockTabsView,
} from '../../../test/mocks/src/shared/tabs.mock';
import type {
  ProjectNavItem,
  SidebarRow,
} from '../../presenters/SidebarRowPresenter';
import {
  markedRows,
  arrowsFold,
  foldAllUnder,
  foldsFrom,
  foldsHolding,
  isPageRow,
  projectNavItems,
  sidebarExpanded,
  sidebarRowKey,
  sidebarRowView,
  sidebarTree,
  withFoldToggles,
} from '../sidebar';

const epic = (key: string, summary = key) => MockIssueRef({ key, summary });
const project = (key: string): ProjectNavItem => ({
  key,
  name: key,
  followed: true,
  epics: [],
});

describe('projectNavItems', () => {
  it('draws each epic as its page’s row, counting your open issues', () => {
    const busy = epic('PAY-2', 'Busy');
    const [pay] = projectNavItems({
      open: [{ epic: busy }, { epic: busy }],
      epics: [],
      projects: [],
      followed: [],
    });
    expect(pay.epics).toEqual([
      expect.objectContaining({ id: 'epic:PAY-2', name: 'Busy', count: 2 }),
    ]);
  });
});

describe('sidebarTree', () => {
  const tree = (over = {}) =>
    sidebarTree({
      navItems: [],
      tabs: MockTabsView({ tabs: [], groups: [] }),
      projects: [],
      showEpics: true,
      onCloseAll: () => undefined,
      ...over,
    });

  it('shows only the sections with something in them', () => {
    expect(tree()).toEqual([]);
  });

  it('holds grouped tabs in one group row, once', () => {
    const group = MockTabGroup({ id: 'g', name: 'Release' });
    const tabs = MockTabsView({
      groups: [group],
      tabs: [
        MockIssueTab({ key: 'A-1', pinned: false, groupId: 'g' }),
        MockIssueTab({ key: 'A-2', pinned: false }),
        MockIssueTab({ key: 'A-3', pinned: false, groupId: 'g' }),
      ],
    });
    const [open] = tree({ tabs });
    expect(open.children?.map((node) => node.key)).toEqual([
      'group:g',
      'issue:A-2',
    ]);
    expect(open.children?.[0].children?.map((node) => node.key)).toEqual([
      'issue:A-1',
      'issue:A-3',
    ]);
  });

  it('puts pinned tabs in Pinned, not Open', () => {
    const tabs = MockTabsView({
      groups: [],
      tabs: [
        MockIssueTab({ key: 'A-1', pinned: true }),
        MockIssueTab({ key: 'A-2', pinned: false }),
      ],
    });
    const [pinned, open] = tree({ tabs });
    expect(pinned.item).toMatchObject({ id: 'pinned', icon: 'star' });
    expect(open.children?.map((node) => node.key)).toEqual(['issue:A-2']);
  });

  const withEpic: ProjectNavItem = {
    ...project('OPS'),
    epics: [{ id: 'epic:OPS-1', name: 'Launch', tone: 1, count: 0 }],
  };
  const actionsOf = (node: { item: SidebarRow } | undefined) =>
    node && 'actions' in node.item
      ? node.item.actions?.map((action) => action.id)
      : undefined;

  describe('fold toggle', () => {
    const toggles = (
      roots: ReturnType<typeof tree>,
      expanded: Iterable<string>,
      onFoldAll = (_key: string, _open: boolean) => undefined as void,
    ) => withFoldToggles(roots, new Set(expanded), onFoldAll);

    it('is on a heading with rows that fold, and on a project with epics', () => {
      expect(
        actionsOf(toggles(tree({ projects: [project('PAY')] }), [])[0]),
      ).toBeUndefined();
      const [heading] = toggles(
        tree({ projects: [project('PAY'), withEpic] }),
        ['project:OPS'],
      );
      expect(actionsOf(heading)).toEqual(['collapse-all']);
      const [pay, ops] = heading.children ?? [];
      expect(actionsOf(pay)).toBeUndefined();
      expect(actionsOf(ops)).toEqual(['collapse-all']);
      expect(actionsOf(ops.children?.[0])).toBeUndefined();
      // Folded, a project's toggle expands it.
      const [folded] = toggles(tree({ projects: [withEpic] }), []);
      expect(actionsOf(folded.children?.[0])).toEqual(['expand-all']);
    });

    it('expands only once everything under it is folded', () => {
      const roots = tree({ projects: [project('PAY'), withEpic] });
      expect(actionsOf(toggles(roots, [])[0])).toEqual(['expand-all']);
      // An empty project's fold doesn't count: it has nothing to show.
      expect(actionsOf(toggles(roots, ['project:PAY'])[0])).toEqual([
        'expand-all',
      ]);
    });

    it('comes before Open’s Close all; a group has none', () => {
      const tabs = MockTabsView({
        groups: [MockTabGroup({ id: 'g' })],
        tabs: [MockIssueTab({ key: 'A-1', pinned: false, groupId: 'g' })],
      });
      const [open] = toggles(tree({ tabs }), ['group:g']);
      expect(actionsOf(open)).toEqual(['collapse-all', undefined]);
      expect(actionsOf(open.children?.[0])).toBeUndefined();
    });

    it('runs on its own section', () => {
      const calls: [string, boolean][] = [];
      const [heading] = toggles(
        tree({ projects: [withEpic] }),
        [],
        (key, open) => {
          calls.push([key, open]);
        },
      );
      for (const action of heading.item.kind === 'heading'
        ? (heading.item.actions ?? [])
        : []) {
        action.onClick();
      }
      expect(calls).toEqual([['section:epics', true]]);
    });
  });

  it('leaves Projects out when the preference hides it', () => {
    expect(tree({ projects: [project('PAY')], showEpics: false })).toEqual([]);
  });
});

describe('folds', () => {
  const groups = [
    MockTabGroup({ id: 'a', collapsed: false }),
    MockTabGroup({ id: 'b', collapsed: true }),
  ];
  const projects = [project('PAY'), project('OPS')];

  it('round-trips what the user folded', () => {
    const expanded = sidebarExpanded(
      { sections: ['pinned'], projects: ['OPS'] },
      groups,
      projects,
    );
    expect(foldsFrom(expanded, groups, projects)).toEqual({
      sections: ['pinned'],
      projects: ['OPS'],
      groups: [],
    });
  });

  it('reports only the groups that changed', () => {
    const expanded = new Set(['group:a', 'group:b']);
    expect(foldsFrom(expanded, groups, projects).groups).toEqual([
      { id: 'b', collapsed: false },
    ]);
  });

  describe('collapse and expand all', () => {
    const tabs = MockTabsView({
      groups: [MockTabGroup({ id: 'g' })],
      tabs: [MockIssueTab({ key: 'A-1', pinned: false, groupId: 'g' })],
    });
    const roots = sidebarTree({
      navItems: [],
      tabs,
      projects: [
        {
          ...project('PAY'),
          epics: [{ id: 'epic:PAY-1', name: 'P', tone: 1, count: 0 }],
        },
        {
          ...project('OPS'),
          epics: [{ id: 'epic:OPS-1', name: 'O', tone: 2, count: 0 }],
        },
      ],
      showEpics: true,
      onCloseAll: () => undefined,
    });
    const all = new Set([
      'section:open',
      'group:g',
      'section:epics',
      'project:PAY',
      'project:OPS',
    ]);
    const folds = (expanded: Set<string>) =>
      [...all].filter((key) => !expanded.has(key));

    it('folds a section’s rows, its heading staying open', () => {
      expect(folds(foldAllUnder(roots, all, false, 'section:epics'))).toEqual([
        'project:PAY',
        'project:OPS',
      ]);
    });

    it('leaves a folded section folded', () => {
      const shut = new Set([...all].filter((key) => key !== 'section:epics'));
      expect(folds(foldAllUnder(roots, shut, false, 'section:epics'))).toEqual([
        'section:epics',
        'project:PAY',
        'project:OPS',
      ]);
    });

    it('folds a row itself', () => {
      expect(folds(foldAllUnder(roots, all, false, 'project:OPS'))).toEqual([
        'project:OPS',
      ]);
    });

    it('unfolds a row and everything under it', () => {
      const none = new Set<string>();
      expect(folds(foldAllUnder(roots, none, true, 'section:epics'))).toEqual([
        'section:open',
        'group:g',
      ]);
    });

    it('without a row, acts on every section', () => {
      expect(folds(foldAllUnder(roots, all, false))).toEqual([
        'group:g',
        'project:PAY',
        'project:OPS',
      ]);
      expect(folds(foldAllUnder(roots, new Set(), true))).toEqual([]);
    });
  });

  it('unfolds what holds the tabs an undo brought back', () => {
    const tabs = {
      groups,
      tabs: [
        MockIssueTab({ key: 'A-1', pinned: true }),
        MockIssueTab({ key: 'A-2', pinned: false, groupId: 'b' }),
        MockIssueTab({ key: 'A-3', pinned: false, groupId: 'a' }),
      ],
    };
    const { sections, groups: closed } = foldsHolding(tabs, ['A-1', 'A-2']);
    expect(sections).toEqual(['pinned', 'open']);
    expect(closed.map((group) => group.id)).toEqual(['b']);
  });
});

describe('rows', () => {
  const nav: SidebarRow = {
    kind: 'nav',
    item: { id: 'my-work', label: 'My work', icon: 'person', trailing: '4' },
  };
  const projectRow: SidebarRow = {
    kind: 'project',
    key: 'PAY',
    name: 'Payments',
    count: 3,
  };
  const facts = { expanded: false, closeLabel: 'Close' };

  it('keys a row by what it opens', () => {
    expect(sidebarRowKey(nav)).toBe('my-work');
    expect(sidebarRowKey(projectRow)).toBe('project:PAY');
    expect(sidebarRowKey({ kind: 'issue', key: 'A-1', nested: false })).toBe(
      'issue:A-1',
    );
  });

  it('lets only pages be picked', () => {
    expect(isPageRow(nav)).toBe(true);
    expect(isPageRow({ kind: 'heading', id: 'open', label: 'Open' })).toBe(
      false,
    );
  });

  it('keeps ← and → for rows that fold', () => {
    expect(arrowsFold('ArrowLeft', projectRow)).toBe(true);
    expect(arrowsFold('ArrowLeft', nav)).toBe(false);
    expect(arrowsFold('ArrowUp', projectRow)).toBe(false);
  });

  it('shows a page’s count', () => {
    expect(sidebarRowView(nav, facts).trailing).toBe('4');
  });

  it('counts a project’s epics, open or folded, and none for none', () => {
    expect(sidebarRowView(projectRow, facts).trailing).toBe('3');
    const open = { ...facts, expanded: true };
    expect(sidebarRowView(projectRow, open).trailing).toBe('3');
    const empty: SidebarRow = { ...projectRow, count: 0 };
    expect(sidebarRowView(empty, facts).trailing).toBeUndefined();
  });

  it('gives a project without epics nothing to fold', () => {
    const empty: SidebarRow = { ...projectRow, count: 0 };
    expect(sidebarRowView(empty, facts).expanded).toBeUndefined();
  });

  it('labels an unsynced tab by its key', () => {
    const row: SidebarRow = { kind: 'issue', key: 'A-1', nested: false };
    expect(sidebarRowView(row, facts)).toMatchObject({
      label: 'A-1',
      tooltip: 'A-1',
      closeLabel: 'Close',
    });
  });

  it('counts a folded group’s tabs in its tooltip', () => {
    const row: SidebarRow = {
      kind: 'group',
      id: 'g',
      name: 'Release',
      tone: 1,
      count: 1,
    };
    expect(sidebarRowView(row, facts)).toMatchObject({
      tooltip: 'Release · 1 tab',
      trailing: '1',
      closeLabel: 'Close Release',
    });
  });
});

describe('markedRows', () => {
  it('marks the rows an item stands for: its tab and its epic row', () => {
    expect([...markedRows(['NW-100', null, undefined])]).toEqual([
      'issue:NW-100',
      'epic:NW-100',
    ]);
  });

  it('marks a project by its page', () => {
    expect([...markedRows(['project:NW'])]).toEqual(['project:NW']);
  });
});
