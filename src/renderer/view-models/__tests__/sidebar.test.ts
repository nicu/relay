import { describe, expect, it } from 'vitest';
import { MockIssueRef } from '../../../test/mocks/models.mock';
import {
  type ProjectNavItem,
  type SidebarRow,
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
const project = (key: string): ProjectNavItem => ({
  key,
  name: key,
  epics: [],
});

describe('projectNavItems', () => {
  it('draws each epic as its page’s row, counting your open issues', () => {
    const busy = epic('PAY-2', 'Busy');
    const [pay] = projectNavItems({
      open: [{ epic: busy }, { epic: busy }],
      epics: [],
      projects: [],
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
      projects: [],
      showEpics: true,
      ...over,
    });

  it('shows only the sections with something in them', () => {
    expect(tree()).toEqual([]);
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

  it('ends Projects with a Hidden row holding the hidden ones, folded', () => {
    const [section] = tree({
      projects: [project('SHIP'), project('NW')],
      hiddenProjects: [project('PAY')],
      pinned: ['SHIP'],
    });
    const rows = section.children ?? [];
    expect(rows.map((row) => sidebarRowKey(row.item))).toEqual([
      'project:SHIP',
      'project:NW',
      'hidden-projects',
    ]);
    expect(rows[0].item).toMatchObject({ kind: 'project', pinned: true });
    const hidden = rows[2];
    expect(hidden.item).toEqual({ kind: 'hidden', count: 1 });
    expect(hidden.children?.map((row) => row.item)).toEqual([
      { kind: 'project', key: 'PAY', name: 'PAY', count: 0, hidden: true },
    ]);
    expect(isPageRow(hidden.item)).toBe(false);
    expect(
      sidebarExpanded({ sections: [], projects: [] }, []).has(
        'hidden-projects',
      ),
    ).toBe(false);
    expect(foldsFrom(new Set(['hidden-projects']), []).hiddenOpen).toBe(true);
  });

  it('shows Projects when every project is hidden', () => {
    const [section] = tree({ hiddenProjects: [project('PAY')] });
    expect(section.children?.map((row) => row.item.kind)).toEqual(['hidden']);
  });

  it('leaves Projects out when the preference hides it', () => {
    expect(tree({ projects: [project('PAY')], showEpics: false })).toEqual([]);
  });
});

describe('folds', () => {
  const projects = [project('PAY'), project('OPS')];

  it('round-trips what the user folded', () => {
    const expanded = sidebarExpanded(
      { sections: ['epics'], projects: ['OPS'] },
      projects,
    );
    expect(foldsFrom(expanded, projects)).toEqual({
      sections: ['epics'],
      projects: ['OPS'],
      hiddenOpen: false,
    });
  });

  describe('collapse and expand all', () => {
    const roots = sidebarTree({
      navItems: [],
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
    const all = new Set(['section:epics', 'project:PAY', 'project:OPS']);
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
      expect(folds(foldAllUnder(roots, none, true, 'section:epics'))).toEqual(
        [],
      );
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
  });

  it('lets only pages be picked', () => {
    expect(isPageRow(nav)).toBe(true);
    expect(isPageRow({ kind: 'heading', id: 'epics', label: 'Projects' })).toBe(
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
});

describe('markedRows', () => {
  it('marks the rows an item stands for: its epic row', () => {
    expect([...markedRows(['NW-100', null, undefined])]).toEqual([
      'epic:NW-100',
    ]);
  });

  it('marks a project by its page', () => {
    expect([...markedRows(['project:NW'])]).toEqual(['project:NW']);
  });
});
