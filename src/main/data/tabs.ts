import { randomUUID } from 'node:crypto';
import { parseTopic } from '../../shared/data/topics';
import { isEqual } from '../../shared/equal';
import { isLocalIssueKey } from '../../shared/new-issue';
import {
  closeGroup,
  closeTabs,
  autoGroupOf,
  EMPTY_TABS,
  groupTabs,
  issueOfPage,
  moveGroup,
  moveTab,
  normalizeTabs,
  openTab,
  regroup,
  revertChange,
  sameTabs,
  setPinned,
  touchRecent,
  touchedTabs,
  ungroup,
  ungroupTabs,
  updateGroup,
  type AutoGroup,
  type TabGroup,
  type TabsState,
} from '../../shared/tabs';
import type { CommandContext } from '../core/commands';
import type { Settings } from '../db/settings';
import type { Stores } from '../sync/deps';
import type { IssueData } from './issue-data';
import type { RecordUndo } from './mutations';

/** A sidebar Epics row's page: the epic shown in place, no tab. */
const EPIC_PAGE = 'epic:';

/** Who ran a change: a window's run is the user's, an undo step. */
export type TabsOrigin = Pick<CommandContext, 'window'>;

interface TabsDeps {
  data: Pick<IssueData, 'issues' | 'sync' | 'keepEpicLists'>;
  settings: Settings;
  stores: Stores;
  record: RecordUndo;
}

/** `ONE-12`, or `3 tabs`. */
const tabsPhrase = (keys: string[]) =>
  keys.length === 1 ? keys[0] : `${keys.length} tabs`;

/**
 * Issue tabs (docs/commands.md › Issue tabs): the `issues.tabs` store, saved
 * in settings, and the verbs on it. The store carries each tab's and recent
 * issue's stored row, refreshed whenever synced data changes.
 *
 * Changes the user makes in the app (a window ran the command) go on the undo
 * stack, opening a new tab too; MCP's don't. Without a key or group id, a verb
 * acts on the tab the window shows and its group.
 */
export function createTabs(deps: TabsDeps) {
  const held = tabsState(deps);
  return { ...tabVerbs(deps, held), ...groupVerbs(deps, held) };
}

/** The tabs as they stand, what they keep stored, and how they change. */
function tabsState({ data, settings, stores, record }: TabsDeps) {
  let state = normalizeTabs(settings.get('issues.tabs'));
  // Tabs of drafts or new issues no longer stored (discarded before their
  // tabs closed with them) go: Jira never had them.
  {
    const local = [
      ...state.tabs.map((tab) => tab.key),
      ...state.recent.map((entry) => entry.key),
    ].filter(isLocalIssueKey);
    const stored = data.issues.byKeys(local);
    const gone = new Set(local.filter((key) => !stored.has(key)));
    if (gone.size > 0) {
      state = {
        ...closeTabs(state, [...gone]),
        recent: state.recent.filter((entry) => !gone.has(entry.key)),
      };
      settings.set('issues.tabs', state);
    }
  }
  // The preview slot (preference `issuePreview`): an issue shown without a
  // tab. In memory only; a tab for it (opened, pinned) empties it.
  let preview: string | null = null;
  // The tab the main window shows (its page, `nav.shown`), for commands
  // without a key.
  let shown: string | null = null;
  stores.subscribe((id) => {
    if (id === 'app.page') shown = issueOfPage(stores.get('app.page') ?? '');
  });

  const withIssues = (next: TabsState) => {
    const keys = [
      ...new Set([
        ...next.tabs.map((tab) => tab.key),
        ...next.recent.map((r) => r.key),
      ]),
    ];
    return { ...next, issues: Object.fromEntries(data.issues.byKeys(keys)) };
  };

  // Epics whose page can be shown besides tabs: the one shown in place
  // (page `epic:KEY`, from a sidebar Epics row) and every epic the sidebar
  // lists (those of the user's assigned issues, and the followed projects').
  const reachableEpics = () => {
    const page = stores.get('app.page') ?? '';
    return [
      ...(page.startsWith(EPIC_PAGE) ? [page.slice(EPIC_PAGE.length)] : []),
      ...data.issues.epicKeys('assigned', 'epics'),
    ];
  };

  // Open and recent issues stay stored even once no other list holds them
  // (a ⌘P result from Jira, an issue that left My work). So do the epics
  // whose page can be shown, and their issues; other epics' issues go.
  const heldKeys = () =>
    new Set([
      ...state.tabs.map((tab) => tab.key),
      ...state.recent.map((r) => r.key),
      ...(preview ? [preview] : []),
      ...reachableEpics(),
    ]);
  const keepStored = () => {
    const keys = [...heldKeys()];
    data.issues.keep('tabs', keys);
    data.keepEpicLists(keys);
  };
  keepStored();
  // An issue fetched on its own may be one the tabs hold but no list had
  // (its row was cleared): take it back in before a list change prunes it.
  // Only then: most issue reads are of issues the list already has.
  data.sync.onChanged((changed) => {
    const fetched = changed.flatMap((topic) => {
      const parts = parseTopic(topic);
      return parts.kind === 'issue' ? [parts.key] : [];
    });
    if (fetched.length === 0) return;
    const heldNow = heldKeys();
    const listed = new Set(data.issues.entries('tabs').map((e) => e.key));
    if (fetched.some((key) => heldNow.has(key) && !listed.has(key)))
      keepStored();
  });

  stores.define('issues.tabs', withIssues(state));
  stores.define('issues.preview', preview);
  const setPreview = (key: string | null) => {
    if (key === preview) return;
    preview = key;
    keepStored();
    stores.set('issues.preview', preview);
  };
  const save = (next: TabsState) => {
    if (next === state) return;
    state = next;
    settings.set('issues.tabs', state);
    keepStored();
    stores.set('issues.tabs', withIssues(state));
    // After the tabs: windows see the tab before the slot empties.
    if (preview && state.tabs.some((tab) => tab.key === preview)) {
      setPreview(null);
    }
  };

  /**
   * Applies a transition. From a window it's recorded for undo (redo runs it
   * again on whatever the tabs are then); otherwise it just runs.
   */
  const change = (
    origin: TabsOrigin,
    words: { label: string; done: string },
    transition: (current: TabsState) => TabsState,
  ) => {
    const first = transition(state);
    if (sameTabs(first, state)) return;
    if (!origin.window) {
      save(first);
      return;
    }
    // Undo shows what came back: the tab that was shown, if it closed; else
    // the tabs it touched, their section and group unfolded.
    const closed = state.tabs
      .map((tab) => tab.key)
      .filter((key) => !first.tabs.some((tab) => tab.key === key));
    const afterUndo =
      shown && closed.includes(shown)
        ? { id: 'issue.open' as const, params: { key: shown, reveal: true } }
        : {
            id: 'tabs.reveal' as const,
            params: { keys: [...touchedTabs(state, first)] },
          };
    // The latest apply's result, which its revert takes back.
    let after = first;
    record(
      {
        ...words,
        afterUndo,
        // Only what this change touched goes back; tabs opened since stay.
        capture: () => {
          const before = state;
          return () => save(revertChange(state, before, after));
        },
        apply: () => {
          after = transition(state);
          save(after);
        },
      },
      [],
    );
  };

  const groupBy = () => stores.get('app.preferences').tabsGroupBy;
  const issueOf = (key: string) => data.issues.byKeys([key]).get(key);
  /** The automatic group a new tab of `key` joins ("Group tabs by"). */
  const autoOf = (key: string) => {
    const issue = issueOf(key);
    return issue ? autoGroupOf(issue, groupBy()) : null;
  };
  /**
   * "Group tabs by", kept live: tabs nobody placed follow their issue's epic
   * or status into its group (not an undo step).
   */
  const keepGrouped = () => {
    const by = groupBy();
    if (by === 'none') return;
    const issues = data.issues.byKeys(state.tabs.map((tab) => tab.key));
    const groups = new Map<string, AutoGroup | null>(
      [...issues].map(([key, issue]) => [key, autoGroupOf(issue, by)]),
    );
    save(regroup(state, groups, randomUUID));
  };
  let grouping = groupBy();
  stores.subscribe((id) => {
    if (id !== 'app.preferences' || groupBy() === grouping) return;
    grouping = groupBy();
    keepGrouped();
  });
  keepGrouped();

  // A sync, a lookup or a write may bring a tab's issue in or change its
  // row, its epic or its status. Sent only when it did: each set goes to
  // every window, and most changes during a sync are other issues'.
  data.sync.onChanged(() => {
    const before = state;
    keepGrouped();
    if (state !== before) return;
    const next = withIssues(state);
    if (!isEqual(next, stores.get('issues.tabs'))) {
      stores.set('issues.tabs', next);
    }
  });

  return {
    now: () => state,
    preview: () => preview,
    shown: () => shown,
    setPreview,
    save,
    change,
    keysOr: (keys?: string[]) => (keys?.length ? keys : shown ? [shown] : []),
    groupOf: (id?: string): TabGroup | undefined =>
      state.groups.find(
        (g) =>
          g.id === (id ?? state.tabs.find((t) => t.key === shown)?.groupId),
      ),
    autoOf,
  };
}

type Held = ReturnType<typeof tabsState>;

/** Tabs one at a time: opening, closing, pinning, moving. */
function tabVerbs({ stores }: TabsDeps, held: Held) {
  const { now, preview, shown, setPreview, save, change, keysOr } = held;
  const { autoOf } = held;

  // "Open issues in preview" turned off: the preview shown becomes a tab.
  stores.subscribe((id) => {
    const slot = preview();
    if (id !== 'app.preferences' || !slot) return;
    if (stores.get('app.preferences').issuePreview) return;
    save(openTab(now(), slot, { newId: randomUUID, auto: autoOf(slot) }));
  });

  return {
    /**
     * A new tab is an undo step (undo closes it, back on the page it was
     * opened from); switching to an open one only moves it up in Recent.
     */
    open(key: string, groupId: string | undefined, origin: TabsOrigin) {
      // A new epic group's id is made once, so redo makes the same group.
      const newId = randomUUID();
      change(origin, { label: `Open ${key}`, done: `Opened ${key}` }, (s) =>
        openTab(s, key, {
          newId: () => newId,
          auto: autoOf(key),
          groupId,
        }),
      );
      save(touchRecent(now(), key, Date.now()));
    },

    visit(key: string) {
      save(touchRecent(now(), key, Date.now()));
    },

    /** Not an undo step: the next preview replaces it, "Open in tab" keeps it. */
    showPreview(key: string) {
      if (!now().tabs.some((tab) => tab.key === key)) setPreview(key);
      save(touchRecent(now(), key, Date.now()));
    },

    /**
     * An issue created in the app got its Jira key: its tab, recent entry
     * and preview move to it (not an undo step).
     */
    renameIssue(from: string, to: string) {
      const rename = (key: string) => (key === from ? to : key);
      if (preview() === from) setPreview(to);
      const state = now();
      save({
        ...state,
        tabs: state.tabs.map((tab) => ({ ...tab, key: rename(tab.key) })),
        recent: state.recent.map((entry) => ({
          ...entry,
          key: rename(entry.key),
        })),
      });
    },

    /**
     * An issue gone for good (a draft discarded): its tab and its recent
     * entry go quietly; undoing the discard opens it again.
     */
    forget(keys: string[]) {
      const gone = new Set(keys);
      const slot = preview();
      if (slot && gone.has(slot)) setPreview(null);
      const state = now();
      if (
        !state.tabs.some((tab) => gone.has(tab.key)) &&
        !state.recent.some((entry) => gone.has(entry.key))
      )
        return;
      const closed = closeTabs(state, keys);
      save({
        ...closed,
        recent: closed.recent.filter((entry) => !gone.has(entry.key)),
      });
    },

    close(asked: string[] | undefined, origin: TabsOrigin) {
      let keys = keysOr(asked);
      // Closing the preview empties its slot (⌘W on it); not an undo step.
      const closed = preview();
      if (closed && keys.includes(closed)) {
        setPreview(null);
        keys = keys.filter((key) => key !== closed);
      }
      if (keys.length === 0) return;
      const what = tabsPhrase(keys);
      change(origin, { label: `Close ${what}`, done: `Closed ${what}` }, (s) =>
        closeTabs(s, keys),
      );
    },

    closeOthers(asked: string | undefined, origin: TabsOrigin) {
      const key = asked ?? shown();
      if (!key) return;
      change(
        origin,
        { label: 'Close other tabs', done: 'Closed other tabs' },
        (s) =>
          closeTabs(
            s,
            s.tabs.filter((t) => !t.pinned && t.key !== key).map((t) => t.key),
          ),
      );
    },

    closeAll(origin: TabsOrigin) {
      change(
        origin,
        { label: 'Close all tabs', done: 'Closed all tabs' },
        (s) =>
          closeTabs(
            s,
            s.tabs.filter((t) => !t.pinned).map((t) => t.key),
          ),
      );
    },

    setPinned(key: string, pinned: boolean, origin: TabsOrigin) {
      const verb = pinned ? 'Pin' : 'Unpin';
      change(
        origin,
        {
          label: `${verb} ${key}`,
          done: `${pinned ? 'Pinned' : 'Unpinned'} ${key}`,
        },
        (s) => {
          const open = s.tabs.some((tab) => tab.key === key)
            ? s
            : openTab(s, key, { newId: randomUUID });
          return setPinned(open, key, pinned);
        },
      );
    },

    move(key: string, drop: Parameters<typeof moveTab>[2], origin: TabsOrigin) {
      change(origin, { label: `Move ${key}`, done: `Moved ${key}` }, (s) =>
        moveTab(s, key, drop),
      );
    },

    /** Closes every tab, pinned too, with its groups and recent issues (Clear data). */
    clear() {
      setPreview(null);
      save(EMPTY_TABS);
    },
  };
}

/** Groups of tabs: making them, changing them, undoing them. */
function groupVerbs({ data }: TabsDeps, held: Held) {
  const { now, save, change, keysOr, groupOf } = held;

  return {
    group(
      params: { keys?: string[]; groupId?: string; name?: string } | undefined,
      origin: TabsOrigin,
    ) {
      const keys = keysOr(params?.keys);
      if (keys.length === 0) return;
      const what = tabsPhrase(keys);
      const target = params?.groupId ? groupOf(params.groupId) : undefined;
      if (target) {
        change(
          origin,
          {
            label: `Add ${what} to “${target.name}”`,
            done: `Added ${what} to “${target.name}”`,
          },
          (s) => groupTabs(s, keys, { groupId: target.id }),
        );
        return;
      }
      // A new group takes the tabs' shared epic as its name, else "Group".
      // Its id is made once, so redo makes the same group.
      const epics = new Set(
        [...data.issues.byKeys(keys).values()].map(
          (issue) => issue.epic?.summary || issue.epic?.key,
        ),
      );
      const shared = epics.size === 1 ? [...epics][0] : undefined;
      const name = params?.name?.trim() || shared || 'Group';
      const newId = randomUUID();
      change(
        origin,
        { label: `Group ${what}`, done: `Grouped ${what} as “${name}”` },
        (s) => groupTabs(s, keys, { newId, name }),
      );
    },

    ungroup(asked: string[] | undefined, origin: TabsOrigin) {
      const keys = keysOr(asked);
      if (keys.length === 0) return;
      const what = tabsPhrase(keys);
      change(
        origin,
        {
          label: `Take ${what} out of the group`,
          done: `Took ${what} out of the group`,
        },
        (s) => ungroupTabs(s, keys),
      );
    },

    moveGroup(
      id: string,
      before: Parameters<typeof moveGroup>[2],
      origin: TabsOrigin,
    ) {
      const group = groupOf(id);
      if (!group) return;
      change(
        origin,
        { label: `Move “${group.name}”`, done: `Moved “${group.name}”` },
        (s) => moveGroup(s, group.id, before),
      );
    },

    updateGroup(
      id: string | undefined,
      asked: { name?: string; color?: TabGroup['color']; collapsed?: boolean },
      origin: TabsOrigin,
    ) {
      const group = groupOf(id);
      if (!group) return;
      const name = asked.name?.trim();
      const edit = {
        ...(name ? { name } : {}),
        ...(asked.color !== undefined ? { color: asked.color } : {}),
      };
      // Folding is a view of the group: never an undo step.
      if (asked.collapsed !== undefined) {
        save(updateGroup(now(), group.id, { collapsed: asked.collapsed }));
      }
      if (Object.keys(edit).length === 0) return;
      change(
        origin,
        edit.name
          ? {
              label: `Rename “${group.name}” to “${edit.name}”`,
              done: `Renamed “${group.name}” to “${edit.name}”`,
            }
          : {
              label: `Change the colour of “${group.name}”`,
              done: `Changed the colour of “${group.name}”`,
            },
        (s) => updateGroup(s, group.id, edit),
      );
    },

    toggleGroup(id: string | undefined) {
      const group = groupOf(id);
      if (group) {
        save(updateGroup(now(), group.id, { collapsed: !group.collapsed }));
      }
    },

    dissolveGroup(id: string | undefined, origin: TabsOrigin) {
      const group = groupOf(id);
      if (!group) return;
      change(
        origin,
        { label: `Ungroup “${group.name}”`, done: `Ungrouped “${group.name}”` },
        (s) => ungroup(s, group.id),
      );
    },

    closeGroup(id: string | undefined, origin: TabsOrigin) {
      const group = groupOf(id);
      if (!group) return;
      change(
        origin,
        { label: `Close “${group.name}”`, done: `Closed “${group.name}”` },
        (s) => closeGroup(s, group.id),
      );
    },
  };
}
