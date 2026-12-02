// Tabs: every tab is a page with its own back / forward history (Inbox, My
// work, an issue, an epic, a project…), pinned ones first, and the pages
// recently viewed, which the clock button and ⌘P list. Main owns the state
// (the `tabs` store, saved in settings per account); every change is a
// command that runs one of the transitions below. See docs/commands.md › Tabs.

import type { Issue } from './data/models';
import { isEqual } from './equal';
import { HISTORY_KEPT } from './place';

export interface Tab {
  id: string;
  /** Pages visited in this tab, oldest first; `index` is the one shown. */
  history: string[];
  index: number;
  /** Pinned tabs lead the strip (icon only) and survive "Close all". */
  pinned: boolean;
}

export interface RecentPage {
  /** A page id: `my-work`, `issue:ONE-12`, `epic:ONE-5`… */
  page: string;
  /** Epoch ms it was last shown. */
  at: number;
}

export interface TabsState {
  /** Strip order: pinned first. */
  tabs: Tab[];
  /** Newest first. */
  recent: RecentPage[];
}

/** The `tabs` store: the account's state plus the issues its pages show. */
export interface TabsView extends TabsState {
  /** Stored rows of every issue page in the tabs and recent pages, by key. */
  issues: Record<string, Issue>;
}

/** Saved in settings: each account's tabs, by `ownerKey` (main/accounts.ts). */
export type TabsByOwner = Record<string, TabsState>;

export const EMPTY_TABS: TabsState = { tabs: [], recent: [] };

const MAX_RECENT = 50;

/** The page id of an issue (`issue:ONE-12`). */
export const ISSUE_PAGE = 'issue:';
export const issuePage = (key: string) => ISSUE_PAGE + key;
export const issueOfPage = (page: string) =>
  page.startsWith(ISSUE_PAGE) ? page.slice(ISSUE_PAGE.length) : null;

/** The page a tab shows. */
export const pageOf = (tab: Tab) => tab.history[tab.index];

/** A tab whose shown page is `page`, pinned ones first. */
export const tabShowing = (state: TabsState, page: string) =>
  state.tabs.find((tab) => pageOf(tab) === page);

/** An issue's tab as the issue lists see it: open, and pinned or not. */
export interface IssueTab {
  key: string;
  id: string;
  pinned: boolean;
}

/** The tabs that show an issue, in strip order (one per issue). */
export function issueTabs(state: TabsState): IssueTab[] {
  const seen = new Set<string>();
  const out: IssueTab[] = [];
  for (const tab of state.tabs) {
    const key = issueOfPage(pageOf(tab));
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push({ key, id: tab.id, pinned: tab.pinned });
  }
  return out;
}

export interface RecentIssue {
  key: string;
  at: number;
}

/** The recently viewed issues, newest first (⌘P's Recent). */
export const recentIssues = (state: TabsState): RecentIssue[] =>
  state.recent.flatMap((r) => {
    const key = issueOfPage(r.page);
    return key ? [{ key, at: r.at }] : [];
  });

/** Pinned tabs first, each part in its order. */
export function arrange(state: TabsState): TabsState {
  return {
    ...state,
    tabs: [
      ...state.tabs.filter((tab) => tab.pinned),
      ...state.tabs.filter((tab) => !tab.pinned),
    ],
  };
}

/** A history trimmed to the pages kept, around the one shown. */
function trimmed(history: string[], index: number) {
  const start = Math.max(0, index - (HISTORY_KEPT - 1));
  const end = Math.min(history.length, start + HISTORY_KEPT);
  return { history: history.slice(start, end), index: index - start };
}

const isTab = (t: unknown): t is Tab => {
  const v = t as Partial<Tab> | null;
  return (
    !!v &&
    typeof v.id === 'string' &&
    Array.isArray(v.history) &&
    v.history.length > 0 &&
    v.history.every((p) => typeof p === 'string' && p !== '')
  );
};

/** Saved before tabs held any page: issue tabs, groups, recent issues. */
interface LegacyTabs {
  tabs?: { key?: unknown; pinned?: unknown }[];
  recent?: { key?: unknown; at?: unknown }[];
}

/**
 * Today's issue tabs, made into page tabs once: each open issue a tab on its
 * page, pins and order kept (groups go; their tabs stay, in place); recent
 * issues become recent pages.
 */
export function migrateTabs(value: unknown, newId: () => string): TabsState {
  const v = (value ?? {}) as LegacyTabs;
  const seen = new Set<string>();
  const tabs: Tab[] = [];
  for (const t of Array.isArray(v.tabs) ? v.tabs : []) {
    if (!t || typeof t.key !== 'string' || seen.has(t.key)) continue;
    seen.add(t.key);
    tabs.push({
      id: newId(),
      history: [issuePage(t.key)],
      index: 0,
      pinned: t.pinned === true,
    });
  }
  const recent = (Array.isArray(v.recent) ? v.recent : []).flatMap((r) =>
    r && typeof r.key === 'string' && typeof r.at === 'number'
      ? [{ page: issuePage(r.key), at: r.at }]
      : [],
  );
  return arrange({ tabs, recent: recent.slice(0, MAX_RECENT) });
}

/**
 * Coerces stored JSON into valid state. `pageNow` moves a page that's gone
 * to what replaced it (`currentPage`: the Handover page is My work), so a
 * tab saved on one opens somewhere real.
 */
export function normalizeTabs(
  value: unknown,
  pageNow: (page: string) => string = (page) => page,
): TabsState {
  const v = (value ?? {}) as Partial<TabsState>;
  const seen = new Set<string>();
  const tabs = (Array.isArray(v.tabs) ? v.tabs : []).flatMap((t) => {
    if (!isTab(t) || seen.has(t.id)) return [];
    seen.add(t.id);
    const index =
      typeof t.index === 'number' && Number.isFinite(t.index)
        ? Math.min(Math.max(0, Math.floor(t.index)), t.history.length - 1)
        : t.history.length - 1;
    return [
      {
        id: t.id,
        ...trimmed(t.history.map(pageNow), index),
        pinned: t.pinned === true,
      },
    ];
  });
  const kept = new Set<string>();
  const recent = (Array.isArray(v.recent) ? v.recent : [])
    .filter(
      (r): r is RecentPage =>
        !!r && typeof r.page === 'string' && typeof r.at === 'number',
    )
    .map((r) => ({ ...r, page: pageNow(r.page) }))
    // Two gone pages moved to one: kept once, the latest.
    .filter((r) => !kept.has(r.page) && !!kept.add(r.page))
    .slice(0, MAX_RECENT);
  return arrange({ tabs, recent });
}

/** Moves `page` to the top of the recent pages. */
export function touchRecent(
  state: TabsState,
  page: string,
  at: number,
): TabsState {
  if (state.recent[0]?.page === page && state.recent[0].at === at) return state;
  return {
    ...state,
    recent: [
      { page, at },
      ...state.recent.filter((r) => r.page !== page),
    ].slice(0, MAX_RECENT),
  };
}

export interface NewTab {
  id: string;
  page: string;
  /** Back and forward it starts with (ending on `page`), e.g. kept from before. */
  history?: { stack: string[]; index: number } | null;
  pinned?: boolean;
}

/** Opens a new tab at the end of its part of the strip. */
export function openTab(state: TabsState, tab: NewTab): TabsState {
  if (state.tabs.some((t) => t.id === tab.id)) return state;
  const kept =
    tab.history && tab.history.stack[tab.history.index] === tab.page
      ? trimmed(tab.history.stack, tab.history.index)
      : { history: [tab.page], index: 0 };
  return arrange({
    ...state,
    tabs: [...state.tabs, { id: tab.id, ...kept, pinned: !!tab.pinned }],
  });
}

const withTab = (
  state: TabsState,
  id: string,
  change: (tab: Tab) => Tab,
): TabsState => {
  let changed = false;
  const tabs = state.tabs.map((tab) => {
    if (tab.id !== id) return tab;
    const next = change(tab);
    changed = next !== tab;
    return next;
  });
  return changed ? { ...state, tabs } : state;
};

/** Shows `page` in a tab: forward history goes, as in a browser. */
export function navigateTab(
  state: TabsState,
  id: string,
  page: string,
): TabsState {
  return withTab(state, id, (tab) =>
    pageOf(tab) === page
      ? tab
      : {
          ...tab,
          ...trimmed(
            [...tab.history.slice(0, tab.index + 1), page],
            tab.index + 1,
          ),
        },
  );
}

/** Back (-1) or forward (+1) in a tab's history. */
export function stepTab(state: TabsState, id: string, by: 1 | -1): TabsState {
  return withTab(state, id, (tab) => {
    const index = Math.min(Math.max(0, tab.index + by), tab.history.length - 1);
    return index === tab.index ? tab : { ...tab, index };
  });
}

export function closeTabs(
  state: TabsState,
  ids: string[],
  keep?: string | null,
): TabsState {
  const closing = new Set(ids);
  // A window always shows a tab: closing them all leaves `keep` (the shown
  // one), else the last.
  if (state.tabs.every((tab) => closing.has(tab.id))) {
    const kept = state.tabs.find((tab) => tab.id === keep) ?? state.tabs.at(-1);
    if (kept) closing.delete(kept.id);
  }
  if (!state.tabs.some((tab) => closing.has(tab.id))) return state;
  return { ...state, tabs: state.tabs.filter((tab) => !closing.has(tab.id)) };
}

/** Pinning moves a tab to the end of the pinned ones; unpinning, to their start. */
export function setPinned(
  state: TabsState,
  id: string,
  pinned: boolean,
): TabsState {
  const tab = state.tabs.find((t) => t.id === id);
  if (!tab || tab.pinned === pinned) return state;
  const others = state.tabs.filter((t) => t.id !== id);
  const at = others.filter((t) => t.pinned).length;
  others.splice(at, 0, { ...tab, pinned });
  return arrange({ ...state, tabs: others });
}

/**
 * Pins or unpins an issue (its page's star): unpinning, every tab showing
 * it; pinning, the shown tab when it shows the issue, else the first that
 * does, and nothing when one is pinned already. `null`: no tab shows it.
 */
export function setIssuePinned(
  state: TabsState,
  key: string,
  pinned: boolean,
  shown?: string | null,
): TabsState | null {
  const showing = state.tabs.filter((tab) => issueOfPage(pageOf(tab)) === key);
  if (!pinned) {
    return showing.reduce((s, tab) => setPinned(s, tab.id, false), state);
  }
  if (showing.some((tab) => tab.pinned)) return state;
  const tab = showing.find((t) => t.id === shown) ?? showing[0];
  return tab ? setPinned(state, tab.id, true) : null;
}

/**
 * Moves a tab (a drag in the strip) before tab `before`, or to the end of
 * its part of the strip; it stays pinned or not.
 */
export function moveTab(
  state: TabsState,
  id: string,
  before?: string | null,
): TabsState {
  const moving = state.tabs.find((tab) => tab.id === id);
  if (!moving || before === id) return state;
  const tabs = state.tabs.filter((t) => t.id !== id);
  const pinnedEnd = tabs.filter((t) => t.pinned).length;
  let at = before ? tabs.findIndex((t) => t.id === before) : -1;
  // Dropped on the other part: as near it as its own part lets it.
  if (at >= 0 && tabs[at].pinned !== moving.pinned) at = pinnedEnd;
  if (at < 0) at = moving.pinned ? pinnedEnd : tabs.length;
  tabs.splice(at, 0, moving);
  const next = arrange({ ...state, tabs });
  return isEqual(next.tabs, state.tabs) ? state : next;
}

/** A page's id changed (a new issue got its Jira key): tabs and recent follow. */
export function renamePage(
  state: TabsState,
  from: string,
  to: string,
): TabsState {
  const rename = (page: string) => (page === from ? to : page);
  return {
    tabs: state.tabs.map((tab) =>
      tab.history.includes(from)
        ? { ...tab, history: tab.history.map(rename) }
        : tab,
    ),
    recent: state.recent.map((r) => (r.page === from ? { ...r, page: to } : r)),
  };
}

/** Recently viewed without the pages `gone` matches; tabs keep their history. */
export function forgetRecent(
  state: TabsState,
  gone: (page: string) => boolean,
): TabsState {
  if (!state.recent.some((r) => gone(r.page))) return state;
  return { ...state, recent: state.recent.filter((r) => !gone(r.page)) };
}

/** Recently viewed with `entries` back where their time puts them (undo). */
export function restoreRecent(
  state: TabsState,
  entries: readonly RecentPage[],
): TabsState {
  const back = entries.filter(
    (entry) => !state.recent.some((r) => r.page === entry.page),
  );
  if (back.length === 0) return state;
  return {
    ...state,
    recent: [...state.recent, ...back]
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX_RECENT),
  };
}

/**
 * Pages gone for good (a draft discarded) leave every history and the recent
 * pages; a tab left with none closes.
 */
export function forgetPages(state: TabsState, pages: string[]): TabsState {
  const gone = new Set(pages);
  const touches =
    state.tabs.some((tab) => tab.history.some((p) => gone.has(p))) ||
    state.recent.some((r) => gone.has(r.page));
  if (!touches) return state;
  const tabs = state.tabs.flatMap((tab) => {
    if (!tab.history.some((p) => gone.has(p))) return [tab];
    const history = tab.history.filter((p) => !gone.has(p));
    if (history.length === 0) return [];
    // The nearest earlier page left is shown.
    const before = tab.history
      .slice(0, tab.index + 1)
      .filter((p) => !gone.has(p)).length;
    return [{ ...tab, history, index: Math.max(0, before - 1) }];
  });
  return { tabs, recent: state.recent.filter((r) => !gone.has(r.page)) };
}

/**
 * The tab to show after `id` closes: the next one in the strip, else the one
 * before, skipping the closing ones.
 */
export function neighbourOf(
  tabs: Tab[],
  id: string,
  closing: ReadonlySet<string>,
): string | null {
  const index = tabs.findIndex((tab) => tab.id === id);
  if (index < 0) return null;
  const after = tabs.slice(index + 1).find((tab) => !closing.has(tab.id));
  if (after) return after.id;
  const before = tabs
    .slice(0, index)
    .reverse()
    .find((tab) => !closing.has(tab.id));
  return before?.id ?? null;
}

/** Whether two states hold the same tabs (nothing to record). */
export function sameTabs(a: TabsState, b: TabsState) {
  return isEqual(a.tabs, b.tabs);
}

/** Tabs opened, closed, pinned or moved between two states. */
export function touchedTabs(before: TabsState, after: TabsState) {
  const prevOf = (state: TabsState) =>
    new Map(state.tabs.map((tab, i) => [tab.id, state.tabs[i - 1]?.id]));
  const pinOf = (state: TabsState) =>
    new Map(state.tabs.map((tab) => [tab.id, tab.pinned]));
  const [prevA, prevB] = [prevOf(before), prevOf(after)];
  const [pinA, pinB] = [pinOf(before), pinOf(after)];
  const ids = new Set([...pinA.keys(), ...pinB.keys()]);
  return new Set(
    [...ids].filter(
      (id) => pinA.get(id) !== pinB.get(id) || prevA.get(id) !== prevB.get(id),
    ),
  );
}

/**
 * Undoes one change (`before` → `after`) on the tabs as they are now: only
 * the tabs it touched go back, each next to the tab it followed (a closed
 * one with the history it had, one still open with its own); anything
 * opened or browsed since stays.
 */
export function revertChange(
  current: TabsState,
  before: TabsState,
  after: TabsState,
): TabsState {
  const touched = touchedTabs(before, after);
  const now = new Map(current.tabs.map((tab) => [tab.id, tab]));
  const tabs = current.tabs.filter((tab) => !touched.has(tab.id));
  for (const [i, tab] of before.tabs.entries()) {
    if (!touched.has(tab.id)) continue;
    const prev = before.tabs
      .slice(0, i)
      .reverse()
      .find((t) => tabs.some((kept) => kept.id === t.id));
    const at = prev ? tabs.findIndex((t) => t.id === prev.id) + 1 : 0;
    const open = now.get(tab.id);
    tabs.splice(at, 0, open ? { ...open, pinned: tab.pinned } : tab);
  }
  return arrange({ ...current, tabs });
}

/** A closed tab, with the tab it followed then: Reopen closed tab puts it back there. */
export interface ClosedTab {
  tab: Tab;
  /** The tab before it in the strip as it closed, else null (it was first). */
  after: string | null;
}

/** The tabs a change closed, oldest strip position first, each with the tab it followed. */
export function closedBy(before: TabsState, after: TabsState): ClosedTab[] {
  const open = new Set(after.tabs.map((tab) => tab.id));
  return before.tabs.flatMap((tab, i) =>
    open.has(tab.id) ? [] : [{ tab, after: before.tabs[i - 1]?.id ?? null }],
  );
}

/**
 * A closed tab back in the strip: after the tab it followed if that's still
 * open, else first among its kind (pinned or not), with the history it had.
 */
export function reopenTab(state: TabsState, closed: ClosedTab): TabsState {
  if (state.tabs.some((tab) => tab.id === closed.tab.id)) return state;
  const at = closed.after
    ? state.tabs.findIndex((tab) => tab.id === closed.after) + 1
    : 0;
  const tabs = [...state.tabs];
  tabs.splice(Math.max(0, at), 0, closed.tab);
  return arrange({ ...state, tabs });
}
