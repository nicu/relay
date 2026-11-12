import { describe, expect, it } from 'vitest';
import { MockIssueRef } from '../../../test/mocks/models.mock';
import type { Tab, TabsView } from '../../../shared/tabs';
import type {
  ProjectNavItem,
  SidebarRow,
} from '../../presenters/SidebarRowPresenter';
import {
  markedRows,
  arrowsFold,
  foldAllUnder,
  foldsFrom,
  isPageRow,
  projectNavItems,
  sidebarExpanded,
  sidebarRowKey,
  sidebarRowView,
  sidebarTree,
  withFoldToggles,
} from '../sidebar';

const epic = (key: string, summary = key) => MockIssueRef({ key, summary });
const tab = (id: string, page: string, pinned: boolean): Tab => ({
  id,
  history: [page],
  index: 0,
  pinned,
});
const tabsView = (tabs: Tab[]): TabsView => ({ tabs, recent: [], issues: {} });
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
      tabs: tabsView([]),
      projects: [],
      showEpics: true,
      ...over,
    });

  it('shows only the sections with something in them', () => {
    expect(tree()).toEqual([]);
  });

  it('lists the pinned tabs in Pinned, and no other tab', () => {
    const tabs = tabsView([
      tab('t1', 'issue:A-1', true),
      tab('t2', 'my-work', true),
      tab('t3', 'issue:A-2', false),
    ]);
    const [pinned, ...rest] = tree({ tabs });
    expect(rest).toEqual([]);
    expect(pinned.item).toMatchObject({ id: 'pinned', icon: 'star' });
    expect(pinned.children?.map((node) => [node.key, node.item])).toEqual([
      ['tab:t1', { kind: 'issue', key: 'A-1', tabId: 't1' }],
      [
        'tab:t2',
        { kind: 'tab', tabId: 't2', label: 'My work', icon: 'my-work' },
      ],
    ]);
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

    it('is only on Projects, once a project has epics', () => {
      expect(
        actionsOf(toggles(tree({ projects: [project('PAY')] }), [])[0]),
      ).toBeUndefined();
      const [heading] = toggles(
        tree({ projects: [project('PAY'), withEpic] }),
        ['project:OPS'],
      );
      expect(actionsOf(heading)).toEqual(['collapse-all']);
      for (const row of heading.children ?? []) {
        expect(actionsOf(row)).toBeUndefined();
      }
    });

    it('expands only once everything under it is folded', () => {
      const roots = tree({ projects: [project('PAY'), withEpic] });
      expect(actionsOf(toggles(roots, [])[0])).toEqual(['expand-all']);
      // An empty project's fold doesn't count: it has nothing to show.
      expect(actionsOf(toggles(roots, ['project:PAY'])[0])).toEqual([
        'expand-all',
      ]);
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
  const projects = [project('PAY'), project('OPS')];

  it('round-trips what the user folded', () => {
    const expanded = sidebarExpanded(
      { sections: ['pinned'], projects: ['OPS'] },
      projects,
    );
    expect(foldsFrom(expanded, projects)).toEqual({
      sections: ['pinned'],
      projects: ['OPS'],
    });
  });

  describe('collapse and expand all', () => {
    const tabs = tabsView([tab('t1', 'issue:A-1', true)]);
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
    });
    const all = new Set([
      'section:pinned',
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
        'section:pinned',
      ]);
    });

    it('without a row, acts on every section', () => {
      expect(folds(foldAllUnder(roots, all, false))).toEqual([
        'project:PAY',
        'project:OPS',
      ]);
      expect(folds(foldAllUnder(roots, new Set(), true))).toEqual([]);
    });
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
    expect(sidebarRowKey({ kind: 'issue', key: 'A-1', tabId: 't1' })).toBe(
      'tab:t1',
    );
  });

  it('lets only pages be picked', () => {
    expect(isPageRow(nav)).toBe(true);
    expect(isPageRow({ kind: 'heading', id: 'pinned', label: 'Pinned' })).toBe(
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
    const row: SidebarRow = { kind: 'issue', key: 'A-1', tabId: 't1' };
    expect(sidebarRowView(row, facts)).toMatchObject({
      label: 'A-1',
      tooltip: 'A-1',
      closeLabel: 'Close',
    });
  });
});

describe('markedRows', () => {
  it('marks the rows an item stands for: its epic row and pinned tab', () => {
    const tabs = tabsView([tab('t1', 'issue:NW-100', true)]);
    expect([...markedRows(['NW-100', null, undefined], tabs)]).toEqual([
      'epic:NW-100',
      'tab:t1',
    ]);
  });

  it('marks a project by its page', () => {
    expect([...markedRows(['project:NW'])]).toEqual(['project:NW']);
  });
});
