// Issue tabs: the issues kept open as pages, their groups and pins, and the
// recently opened issues ⌘P lists first. Main owns the state (the
// `issues.tabs` store, saved in settings); every change is a command that
// runs one of the transitions below. See docs/commands.md › Issue tabs.

import type { Issue } from './data/models';
import { epicTone, type EpicTone } from './workflow';
import { isEqual } from './equal';

/** A group's colour: one of the epic identity tones. */
export type TabGroupColor = EpicTone;

export interface IssueTab {
  key: string;
  /** Pinned tabs lead the strip (icon only in the title bar) and survive "Close all". */
  pinned: boolean;
  groupId?: string;
  /** Put in (or out of) a group by hand: automatic grouping leaves it alone. */
  placed?: boolean;
}

export interface TabGroup {
  id: string;
  name: string;
  color: TabGroupColor;
  collapsed: boolean;
  /**
   * Made by "Group tabs by": what it gathers (`epic:ONE-12`,
   * `status:In Progress`, from `autoGroupOf`). Tabs nobody placed by hand
   * follow their issue in and out of it.
   */
  auto?: string;
}

/** Preference `tabsGroupBy`: what tabs nobody placed by hand gather by. */
export type TabsGroupBy = 'none' | 'epic' | 'status';

/** The automatic group an issue's tab belongs in. */
export interface AutoGroup {
  /** Its `TabGroup.auto`. */
  key: string;
  name: string;
  tone: TabGroupColor;
}

/**
 * The group an issue's tab belongs in when tabs group `by` its epic or its
 * status: null for none (no epic, or not grouping).
 */
export function autoGroupOf(issue: Issue, by: TabsGroupBy): AutoGroup | null {
  if (by === 'epic' && issue.epic) {
    return {
      key: `epic:${issue.epic.key}`,
      name: issue.epic.summary || issue.epic.key,
      tone: epicTone(issue.epic.key),
    };
  }
  if (by === 'status') {
    // By name: a status of that name in any project is one group.
    const key = `status:${issue.status.name}`;
    return { key, name: issue.status.name, tone: epicTone(key) };
  }
  return null;
}

export interface RecentIssue {
  key: string;
  /** Epoch ms it was last opened, as a tab or in a panel. */
  at: number;
}

export interface TabsState {
  /** Strip order: pinned first, each group's tabs together. */
  tabs: IssueTab[];
  groups: TabGroup[];
  /** Newest first. */
  recent: RecentIssue[];
}

/** The `issues.tabs` store: the state plus each tab's issue as stored now. */
export interface TabsView extends TabsState {
  /** Stored rows of every tab and recent issue, by key (absent until synced). */
  issues: Record<string, Issue>;
}

export const EMPTY_TABS: TabsState = { tabs: [], groups: [], recent: [] };

const MAX_RECENT = 50;
const COLORS: TabGroupColor[] = [1, 2, 3, 4, 5, 6];

/** The page id of an issue's tab (`issue:ONE-12`), in the window's history. */
export const ISSUE_PAGE = 'issue:';
export const issuePage = (key: string) => ISSUE_PAGE + key;
export const issueOfPage = (page: string) =>
  page.startsWith(ISSUE_PAGE) ? page.slice(ISSUE_PAGE.length) : null;

/**
 * Pinned tabs first, then the rest with each group's tabs gathered where its
 * first tab is. Groups without tabs are dropped.
 */
export function arrange(state: TabsState): TabsState {
  const pinned = state.tabs.filter((tab) => tab.pinned);
  const rest = state.tabs.filter((tab) => !tab.pinned);
  // Pinned tabs leave their groups.
  const ordered: IssueTab[] = pinned.map((tab) => ({
    key: tab.key,
    pinned: true,
    ...(tab.placed ? { placed: true } : {}),
  }));
  const placed = new Set<string>();
  for (const tab of rest) {
    if (!tab.groupId) {
      ordered.push(tab);
      continue;
    }
    if (placed.has(tab.groupId)) continue;
    placed.add(tab.groupId);
    ordered.push(...rest.filter((other) => other.groupId === tab.groupId));
  }
  const used = new Set(ordered.map((tab) => tab.groupId).filter(Boolean));
  return {
    ...state,
    tabs: ordered,
    groups: state.groups.filter((group) => used.has(group.id)),
  };
}

/** A stored group's `auto`; one saved before it was `epicKey`, by epic. */
function autoOfStored(g: TabGroup & { epicKey?: unknown }) {
  if (typeof g.auto === 'string') return { auto: g.auto };
  if (typeof g.epicKey === 'string') return { auto: `epic:${g.epicKey}` };
  return {};
}

/** Coerces stored JSON into valid state. */
export function normalizeTabs(value: unknown): TabsState {
  const v = (value ?? {}) as Partial<TabsState>;
  const groups = Array.isArray(v.groups)
    ? v.groups.filter(
        (g): g is TabGroup =>
          !!g && typeof g.id === 'string' && typeof g.name === 'string',
      )
    : [];
  const groupIds = new Set(groups.map((g) => g.id));
  const seen = new Set<string>();
  const tabs = Array.isArray(v.tabs)
    ? v.tabs.filter((t): t is IssueTab => {
        if (!t || typeof t.key !== 'string' || seen.has(t.key)) return false;
        seen.add(t.key);
        return true;
      })
    : [];
  return arrange({
    tabs: tabs.map((t) => ({
      key: t.key,
      pinned: t.pinned === true,
      ...(t.groupId && groupIds.has(t.groupId) ? { groupId: t.groupId } : {}),
      ...(t.placed ? { placed: true } : {}),
    })),
    groups: groups.map((g) => ({
      id: g.id,
      name: g.name,
      color: COLORS.includes(g.color) ? g.color : 1,
      collapsed: g.collapsed === true,
      ...autoOfStored(g),
    })),
    recent: Array.isArray(v.recent)
      ? v.recent
          .filter(
            (r): r is RecentIssue =>
              !!r && typeof r.key === 'string' && typeof r.at === 'number',
          )
          .slice(0, MAX_RECENT)
      : [],
  });
}

/** Moves `key` to the top of the recent issues. */
export function touchRecent(
  state: TabsState,
  key: string,
  at: number,
): TabsState {
  return {
    ...state,
    recent: [{ key, at }, ...state.recent.filter((r) => r.key !== key)].slice(
      0,
      MAX_RECENT,
    ),
  };
}

/** A colour no other group uses, if one is left. */
function nextColor(groups: TabGroup[]): TabGroupColor {
  const used = new Set(groups.map((g) => g.color));
  return COLORS.find((c) => !used.has(c)) ?? COLORS[groups.length % 6];
}

export interface OpenTabOptions {
  /** Makes an id for a new group. */
  newId: () => string;
  /** The automatic group it joins ("Group tabs by"), made on demand. */
  auto?: AutoGroup | null;
  /** Put it in this group (a "New tab in group"). */
  groupId?: string;
}

/**
 * Opens a tab for `key` if there isn't one, at the end of its group (its
 * automatic one, made on demand, or the one asked for) or of the strip.
 */
export function openTab(
  state: TabsState,
  key: string,
  options: OpenTabOptions,
): TabsState {
  if (state.tabs.some((tab) => tab.key === key)) return state;
  let groups = state.groups;
  let groupId = options.groupId;
  let placed = false;
  if (groupId && groups.some((g) => g.id === groupId)) {
    placed = true;
  } else {
    groupId = undefined;
    const auto = options.auto;
    if (auto) {
      const existing = groups.find((g) => g.auto === auto.key);
      if (existing) {
        groupId = existing.id;
      } else {
        groupId = options.newId();
        groups = [
          ...groups,
          {
            id: groupId,
            name: auto.name,
            color: auto.tone,
            collapsed: false,
            auto: auto.key,
          },
        ];
      }
    }
  }
  const tab: IssueTab = {
    key,
    pinned: false,
    ...(groupId ? { groupId } : {}),
    ...(placed ? { placed } : {}),
  };
  // After the group's last tab, so the group stays together.
  const tabs = [...state.tabs];
  const last = groupId ? tabs.findLastIndex((t) => t.groupId === groupId) : -1;
  if (last >= 0) tabs.splice(last + 1, 0, tab);
  else tabs.push(tab);
  return arrange({ ...state, tabs, groups });
}

export function closeTabs(state: TabsState, keys: string[]): TabsState {
  const closing = new Set(keys);
  return arrange({
    ...state,
    tabs: state.tabs.filter((tab) => !closing.has(tab.key)),
  });
}

export function setPinned(
  state: TabsState,
  key: string,
  pinned: boolean,
): TabsState {
  return arrange({
    ...state,
    tabs: state.tabs.map((tab) =>
      tab.key === key
        ? {
            key: tab.key,
            pinned,
            // Unpinned, a tab joins the end of the strip, ungrouped.
            ...(pinned ? {} : { placed: true }),
          }
        : tab,
    ),
  });
}

/**
 * Puts tabs in a group: an existing one, or a new one named `name` (the
 * tabs' shared epic, else "Group").
 */
export function groupTabs(
  state: TabsState,
  keys: string[],
  target: { groupId: string } | { newId: string; name: string },
): TabsState {
  const moving = new Set(keys);
  let groups = state.groups;
  let groupId: string;
  if ('groupId' in target) {
    if (!groups.some((g) => g.id === target.groupId)) return state;
    groupId = target.groupId;
  } else {
    groupId = target.newId;
    groups = [
      ...groups,
      {
        id: groupId,
        name: target.name,
        color: nextColor(groups),
        collapsed: false,
      },
    ];
  }
  const others = state.tabs.filter((tab) => !moving.has(tab.key));
  const moved = state.tabs
    .filter((tab) => moving.has(tab.key))
    .map((tab) => ({ key: tab.key, pinned: false, groupId, placed: true }));
  // Into place after the group's existing tabs, or where the first one was.
  const tabs = [...others];
  const last = tabs.findLastIndex((t) => t.groupId === groupId);
  const first = state.tabs.findIndex((tab) => moving.has(tab.key));
  const at =
    last >= 0
      ? last + 1
      : state.tabs.slice(0, first).filter((t) => !moving.has(t.key)).length;
  tabs.splice(at, 0, ...moved);
  return arrange({ ...state, tabs, groups });
}

/** Takes tabs out of their groups, in place. */
export function ungroupTabs(state: TabsState, keys: string[]): TabsState {
  const moving = new Set(keys);
  return arrange({
    ...state,
    tabs: state.tabs.map((tab) =>
      moving.has(tab.key)
        ? { key: tab.key, pinned: tab.pinned, placed: true }
        : tab,
    ),
  });
}

export function updateGroup(
  state: TabsState,
  id: string,
  change: Partial<Pick<TabGroup, 'name' | 'color' | 'collapsed'>>,
): TabsState {
  return {
    ...state,
    groups: state.groups.map((g) =>
      g.id === id
        ? {
            ...g,
            ...change,
            // Renamed by hand: no longer an automatic group.
            ...(change.name !== undefined && change.name !== g.name
              ? { auto: undefined }
              : {}),
          }
        : g,
    ),
  };
}

/** Dissolves a group; its tabs stay open, ungrouped. */
export function ungroup(state: TabsState, id: string): TabsState {
  return ungroupTabs(
    state,
    state.tabs.filter((t) => t.groupId === id).map((t) => t.key),
  );
}

/** Closes a group and its tabs. */
export function closeGroup(state: TabsState, id: string): TabsState {
  return closeTabs(
    state,
    state.tabs.filter((t) => t.groupId === id).map((t) => t.key),
  );
}

/**
 * "Group tabs by", kept live: each tab nobody placed by hand moves to the
 * automatic group its issue belongs in now (`groups`, by tab key; null for
 * none), and an automatic group left empty goes. A tab whose issue isn't
 * known, pinned or placed, or in a group made by hand, stays where it is.
 */
export function regroup(
  state: TabsState,
  groups: ReadonlyMap<string, AutoGroup | null>,
  newId: () => string,
): TabsState {
  const autoOf = new Map(state.groups.map((g) => [g.id, g.auto]));
  const stays = (tab: IssueTab) => {
    if (tab.pinned || tab.placed || !groups.has(tab.key)) return true;
    if (tab.groupId && autoOf.get(tab.groupId) === undefined) return true;
    const now = tab.groupId ? autoOf.get(tab.groupId) : undefined;
    return now === groups.get(tab.key)?.key;
  };
  const moving = state.tabs.filter((tab) => !stays(tab));
  if (moving.length === 0) return state;
  // The others keep their place; each moving tab reopens at the end of its
  // new group (or of the strip), as a new one would.
  let next: TabsState = { ...state, tabs: state.tabs.filter(stays) };
  for (const tab of moving) {
    next = openTab(next, tab.key, { newId, auto: groups.get(tab.key) });
  }
  return arrange(next);
}

/**
 * The tab to show after the active one closes: the next one in the strip,
 * else the one before, skipping the closing ones.
 */
export function neighbourOf(
  tabs: IssueTab[],
  key: string,
  closing: ReadonlySet<string>,
): string | null {
  const index = tabs.findIndex((tab) => tab.key === key);
  if (index < 0) return null;
  const after = tabs.slice(index + 1).find((tab) => !closing.has(tab.key));
  if (after) return after.key;
  const before = tabs
    .slice(0, index)
    .reverse()
    .find((tab) => !closing.has(tab.key));
  return before?.key ?? null;
}

/** Where a dragged tab lands. */
export interface TabDrop {
  /** Before this tab; absent: at the end of its group, or of its part of the strip. */
  before?: string;
  /** Into this group; null takes it out of any. Ignored for pinned tabs. */
  groupId?: string | null;
  pinned?: boolean;
}

/** Moves a tab (a drag in the sidebar); it counts as placed by hand. */
export function moveTab(
  state: TabsState,
  key: string,
  drop: TabDrop,
): TabsState {
  const moving = state.tabs.find((tab) => tab.key === key);
  if (!moving || drop.before === key) return state;
  const pinned = drop.pinned ?? false;
  const groupId =
    !pinned && drop.groupId && state.groups.some((g) => g.id === drop.groupId)
      ? drop.groupId
      : undefined;
  const tab: IssueTab = {
    key,
    pinned,
    ...(groupId ? { groupId } : {}),
    placed: true,
  };
  const tabs = state.tabs.filter((t) => t.key !== key);
  let at = drop.before ? tabs.findIndex((t) => t.key === drop.before) : -1;
  if (at < 0) {
    const last = tabs.findLastIndex((t) =>
      groupId ? t.groupId === groupId : t.pinned === pinned,
    );
    at = last >= 0 ? last + 1 : pinned ? 0 : tabs.length;
  }
  tabs.splice(at, 0, tab);
  return arrange({ ...state, tabs });
}

/** Whether two states hold the same tabs and groups (nothing to record). */
export function sameTabs(a: TabsState, b: TabsState) {
  return isEqual(a.tabs, b.tabs) && isEqual(a.groups, b.groups);
}

/** Tabs whose record or place differs between two states. */
export function touchedTabs(before: TabsState, after: TabsState) {
  const prevOf = (state: TabsState) =>
    new Map(state.tabs.map((tab, i) => [tab.key, state.tabs[i - 1]?.key]));
  const recordOf = (state: TabsState) =>
    new Map(state.tabs.map((tab) => [tab.key, tab]));
  const [prevA, prevB] = [prevOf(before), prevOf(after)];
  const [recA, recB] = [recordOf(before), recordOf(after)];
  const keys = new Set([...recA.keys(), ...recB.keys()]);
  return new Set(
    [...keys].filter(
      (key) =>
        !isEqual(recA.get(key), recB.get(key)) ||
        prevA.get(key) !== prevB.get(key),
    ),
  );
}

/**
 * Undoes one change (`before` → `after`) on the tabs as they are now: only
 * the tabs and groups that change touched go back, each next to the tab it
 * followed; anything opened or changed since stays.
 */
export function revertChange(
  current: TabsState,
  before: TabsState,
  after: TabsState,
): TabsState {
  const touched = touchedTabs(before, after);
  const groupJson = (state: TabsState) =>
    new Map(state.groups.map((g) => [g.id, JSON.stringify(g)]));
  const [groupsA, groupsB] = [groupJson(before), groupJson(after)];
  const touchedGroups = new Set(
    [...new Set([...groupsA.keys(), ...groupsB.keys()])].filter(
      (id) => groupsA.get(id) !== groupsB.get(id),
    ),
  );

  // Groups: the touched ones as they were (gone if the change made them).
  const groups = [
    ...current.groups.filter((g) => !touchedGroups.has(g.id)),
    ...before.groups.filter((g) => touchedGroups.has(g.id)),
  ];
  const known = new Set(groups.map((g) => g.id));

  // Tabs: the touched ones out, then back where they were, in their order.
  const tabs = current.tabs.filter((tab) => !touched.has(tab.key));
  for (const [i, tab] of before.tabs.entries()) {
    if (!touched.has(tab.key)) continue;
    const prev = before.tabs
      .slice(0, i)
      .reverse()
      .find((t) => tabs.some((kept) => kept.key === t.key));
    const at = prev ? tabs.findIndex((t) => t.key === prev.key) + 1 : 0;
    // Its group may have gone since; then it comes back ungrouped.
    const { groupId, ...rest } = tab;
    tabs.splice(at, 0, groupId && known.has(groupId) ? tab : rest);
  }
  return arrange({ ...current, tabs, groups });
}

/**
 * Moves a group's tabs together (a drag in the sidebar): before tab
 * `before`, or before its group when it has one, so no group is split;
 * absent, to the end of the strip.
 */
export function moveGroup(
  state: TabsState,
  id: string,
  before?: string,
): TabsState {
  const members = state.tabs.filter((tab) => tab.groupId === id);
  if (members.length === 0 || members.some((tab) => tab.key === before)) {
    return state;
  }
  const tabs = state.tabs.filter((tab) => tab.groupId !== id);
  const target = tabs.find((tab) => tab.key === before);
  const at = !target
    ? tabs.length
    : target.groupId
      ? tabs.findIndex((tab) => tab.groupId === target.groupId)
      : tabs.indexOf(target);
  tabs.splice(at, 0, ...members);
  return arrange({ ...state, tabs });
}
