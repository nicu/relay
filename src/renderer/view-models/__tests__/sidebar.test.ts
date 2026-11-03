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
  arrowsFold,
  foldAllProjects,
  foldsFrom,
  foldsHolding,
  isPageRow,
  projectNavItems,
  sidebarExpanded,
  sidebarRowKey,
  sidebarRowView,
  sidebarTree,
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
      onCollapseAll: () => undefined,
      onExpandAll: () => undefined,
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

  it('offers Collapse All and Expand All on Projects while one has epics', () => {
    const actions = (projects: ProjectNavItem[]) => {
      const [heading] = tree({ projects });
      return heading.item.kind === 'heading'
        ? heading.item.actions?.map((action) => action.id)
        : undefined;
    };
    expect(actions([project('PAY')])).toBeUndefined();
    const withEpic: ProjectNavItem = {
      ...project('OPS'),
      epics: [{ id: 'epic:OPS-1', name: 'Launch', tone: 1, count: 0 }],
    };
    expect(actions([project('PAY'), withEpic])).toEqual([
      'collapse-all',
      'expand-all',
    ]);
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

  it('folds every project, the section staying as it was', () => {
    expect(
      foldAllProjects(
        { sections: ['pinned'], projects: ['OPS'] },
        projects,
        true,
      ),
    ).toEqual({ sections: ['pinned'], projects: ['PAY', 'OPS'] });
  });

  it('unfolds Projects and every project in it', () => {
    const folds = foldAllProjects(
      { sections: ['pinned', 'epics'], projects: ['OPS'] },
      projects,
      false,
    );
    expect(folds).toEqual({ sections: ['pinned'], projects: [] });
    expect(sidebarExpanded(folds, [], projects)).toEqual(
      new Set(['section:open', 'section:epics', 'project:PAY', 'project:OPS']),
    );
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
  const facts = { expanded: false, showCounts: true, closeLabel: 'Close' };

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

  it('drops counts when the preference hides them', () => {
    expect(sidebarRowView(nav, facts).trailing).toBe('4');
    const hidden = { ...facts, showCounts: false };
    expect(sidebarRowView(nav, hidden).trailing).toBeUndefined();
  });

  it('counts a project’s epics only while folded', () => {
    expect(sidebarRowView(projectRow, facts).trailing).toBe('3');
    const open = { ...facts, expanded: true };
    expect(sidebarRowView(projectRow, open).trailing).toBeUndefined();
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
