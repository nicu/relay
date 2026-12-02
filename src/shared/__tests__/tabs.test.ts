import { describe, expect, it } from 'vitest';
import { currentPage } from '../pages';
import { HISTORY_KEPT } from '../place';
import {
  closeTabs,
  EMPTY_TABS,
  forgetPages,
  forgetRecent,
  restoreRecent,
  issueTabs,
  migrateTabs,
  moveTab,
  navigateTab,
  neighbourOf,
  normalizeTabs,
  openTab,
  pageOf,
  recentIssues,
  renamePage,
  revertChange,
  setPinned,
  stepTab,
  touchRecent,
  type TabsState,
} from '../tabs';

const opened = (...pages: string[]): TabsState =>
  pages.reduce((state, page) => openTab(state, { id: page, page }), EMPTY_TABS);
const order = (state: TabsState) => state.tabs.map((t) => t.id);

describe('a tab’s history', () => {
  it('browses on, drops what was forward, and steps back and forth', () => {
    let state = opened('t');
    state = navigateTab(state, 't', 'a');
    state = navigateTab(state, 't', 'b');
    state = stepTab(state, 't', -1);
    expect(pageOf(state.tabs[0])).toBe('a');
    state = navigateTab(state, 't', 'c');
    expect(state.tabs[0]).toMatchObject({ history: ['t', 'a', 'c'], index: 2 });
    // Past either end: nothing changes.
    expect(stepTab(state, 't', 1)).toBe(state);
  });

  it('showing the page it shows is no change', () => {
    const state = opened('t');
    expect(navigateTab(state, 't', 't')).toBe(state);
  });

  it('keeps the latest pages only', () => {
    let state = opened('t');
    for (let i = 0; i < HISTORY_KEPT + 5; i++)
      state = navigateTab(state, 't', `p${i}`);
    expect(state.tabs[0].history).toHaveLength(HISTORY_KEPT);
    expect(pageOf(state.tabs[0])).toBe(`p${HISTORY_KEPT + 4}`);
  });

  it('starts with the history it’s given, when it ends on its page', () => {
    const state = openTab(EMPTY_TABS, {
      id: 't',
      page: 'b',
      history: { stack: ['a', 'b', 'c'], index: 1 },
    });
    expect(state.tabs[0]).toMatchObject({ history: ['a', 'b', 'c'], index: 1 });
  });
});

describe('the strip', () => {
  it('keeps pinned tabs first; pinning puts one after the pinned ones', () => {
    let state = opened('a', 'b', 'c');
    state = setPinned(state, 'c', true);
    state = setPinned(state, 'b', true);
    expect(order(state)).toEqual(['c', 'b', 'a']);
    state = setPinned(state, 'c', false);
    expect(order(state)).toEqual(['b', 'c', 'a']);
  });

  it('moves a tab within its part of the strip', () => {
    let state = setPinned(opened('a', 'b', 'c'), 'a', true);
    expect(order(moveTab(state, 'c', 'b'))).toEqual(['a', 'c', 'b']);
    // Dropped among the pinned: it stays unpinned, first after them.
    state = moveTab(state, 'c', 'a');
    expect(order(state)).toEqual(['a', 'c', 'b']);
    expect(order(moveTab(state, 'c', null))).toEqual(['a', 'b', 'c']);
  });

  it('picks the tab beside a closing one, after it first', () => {
    const { tabs } = opened('a', 'b', 'c');
    expect(neighbourOf(tabs, 'b', new Set(['b']))).toBe('c');
    expect(neighbourOf(tabs, 'c', new Set(['c']))).toBe('b');
    expect(neighbourOf(tabs, 'a', new Set(['a', 'b', 'c']))).toBeNull();
  });
});

describe('pages that change or go', () => {
  it('follows a renamed page in every history and in Recent', () => {
    let state = touchRecent(opened('issue:NEW-1'), 'issue:NEW-1', 1);
    state = renamePage(state, 'issue:NEW-1', 'issue:NW-9');
    expect(pageOf(state.tabs[0])).toBe('issue:NW-9');
    expect(state.recent[0].page).toBe('issue:NW-9');
  });

  it('forgets a page: earlier pages show, a tab left with none closes', () => {
    let state = opened('a', 'x');
    state = navigateTab(state, 'a', 'x');
    state = forgetPages(state, ['x']);
    expect(state.tabs).toEqual([
      { id: 'a', history: ['a'], index: 0, pinned: false },
    ]);
  });
});

describe('forgetting Recently viewed', () => {
  it('leaves the matching pages out of Recent, every tab’s history kept', () => {
    let state = opened('search:pay');
    state = touchRecent(state, 'search:pay', 1);
    state = touchRecent(state, 'my-work', 2);
    const after = forgetRecent(state, (page) => page.startsWith('search:'));
    expect(after.recent.map((r) => r.page)).toEqual(['my-work']);
    expect(after.tabs).toEqual(state.tabs);
    expect(forgetRecent(after, (page) => page === 'nope')).toBe(after);
    // Undo puts them back where their time puts them.
    expect(restoreRecent(after, state.recent).recent).toEqual(state.recent);
  });
});

describe('closing', () => {
  it('leaves the kept tab when all would close, else the last', () => {
    const state = opened('a', 'b', 'c');
    expect(order(closeTabs(state, ['a', 'b', 'c'], 'b'))).toEqual(['b']);
    expect(order(closeTabs(state, ['a', 'b', 'c']))).toEqual(['c']);
    expect(closeTabs(opened('a'), ['a'])).toEqual(opened('a'));
  });
});

describe('undo', () => {
  it('takes back only the tabs a step touched, as they are now', () => {
    const before = opened('a', 'b');
    const after = closeTabs(before, ['a']);
    // Browsed since in b, and c opened: both stay.
    let now = navigateTab(after, 'b', 'b2');
    now = openTab(now, { id: 'c', page: 'c' });
    const back = revertChange(now, before, after);
    expect(order(back)).toEqual(['a', 'b', 'c']);
    expect(pageOf(back.tabs[1])).toBe('b2');
  });

  it('unpins with the history browsed since', () => {
    const before = opened('a', 'b');
    const after = setPinned(before, 'b', true);
    const now = navigateTab(after, 'b', 'b2');
    const back = revertChange(now, before, after);
    expect(back.tabs.map((t) => [t.id, t.pinned, pageOf(t)])).toEqual([
      ['a', false, 'a'],
      ['b', false, 'b2'],
    ]);
  });
});

describe('issues in the tabs', () => {
  it('lists issue tabs once each, and the recent issues', () => {
    let state = opened('issue:A-1', 'my-work', 'x');
    state = navigateTab(state, 'x', 'issue:A-1');
    state = touchRecent(touchRecent(state, 'issue:A-2', 1), 'week', 2);
    expect(issueTabs(state)).toEqual([
      { key: 'A-1', id: 'issue:A-1', pinned: false },
    ]);
    expect(recentIssues(state)).toEqual([{ key: 'A-2', at: 1 }]);
  });
});

describe('saved tabs', () => {
  it('drops what isn’t a tab and clamps a history’s index', () => {
    const state = normalizeTabs({
      tabs: [
        { id: 'a', history: ['x', 'y'], index: 9, pinned: false },
        { id: 'a', history: ['dup'], index: 0 },
        { id: 'b', history: [] },
        null,
      ],
      recent: [{ page: 'x', at: 1 }, { key: 'old' }],
    });
    expect(state.tabs).toEqual([
      { id: 'a', history: ['x', 'y'], index: 1, pinned: false },
    ]);
    expect(state.recent).toEqual([{ page: 'x', at: 1 }]);
  });

  it('moves a page that’s gone to what replaced it, in tabs and recent pages', () => {
    const state = normalizeTabs(
      {
        tabs: [{ id: 'a', history: ['triage', 'flow'], index: 1 }],
        recent: [
          { page: 'flow', at: 3 },
          { page: 'rules', at: 2 },
          { page: 'notifications', at: 1 },
        ],
      },
      currentPage,
    );
    expect(state.tabs[0].history).toEqual(['triage', 'rules']);
    expect(state.recent).toEqual([
      { page: 'rules', at: 3 },
      { page: 'inbox', at: 1 },
    ]);
  });

  it('migrates issue tabs: pins and order kept, groups and repeats gone', () => {
    let n = 0;
    const state = migrateTabs(
      {
        tabs: [
          { key: 'A-2', pinned: false, groupId: 'g' },
          { key: 'A-1', pinned: true },
          { key: 'A-2', pinned: false },
        ],
        groups: [{ id: 'g', name: 'G' }],
        recent: [{ key: 'A-2', at: 3 }],
      },
      () => `t${++n}`,
    );
    expect(state.tabs).toEqual([
      { id: 't2', history: ['issue:A-1'], index: 0, pinned: true },
      { id: 't1', history: ['issue:A-2'], index: 0, pinned: false },
    ]);
    expect(state.recent).toEqual([{ page: 'issue:A-2', at: 3 }]);
  });
});
