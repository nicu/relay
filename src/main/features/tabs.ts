import { isLocalIssueKey } from '../../shared/new-issue';
import { randomUUID } from 'node:crypto';
import type { Issue } from '../../shared/data/models';
import {
  closeGroup,
  closeTabs,
  groupByEpic,
  issueOfPage,
  groupTabs,
  moveGroup,
  moveTab,
  EMPTY_TABS,
  normalizeTabs,
  openTab,
  revertChange,
  sameTabs,
  setPinned,
  touchRecent,
  touchedTabs,
  ungroup,
  ungroupTabs,
  updateGroup,
  type OpenTabOptions,
  type TabsState,
} from '../../shared/tabs';
import { epicTone } from '../../shared/workflow';
import type { CommandContext } from '../core/commands';
import type { AppContext } from '../core/context';
import type { RecordUndo } from '../data/mutations';
import type { IssueData } from './issues';

/** A sidebar Epics row's page: the epic shown in place, no tab. */
const EPIC_PAGE = 'epic:';

const epicOf = (
  issue: Issue | undefined,
): NonNullable<OpenTabOptions['epic']> | undefined =>
  issue?.epic
    ? {
        key: issue.epic.key,
        name: issue.epic.summary || issue.epic.key,
        tone: epicTone(issue.epic.key),
      }
    : undefined;

/** `ONE-12`, or `3 tabs`. */
const tabsPhrase = (keys: string[]) =>
  keys.length === 1 ? keys[0] : `${keys.length} tabs`;

/**
 * Issue tabs (docs/commands.md › Issue tabs): the `issues.tabs` store, saved
 * in settings, and the `tabs.*` main commands. The store carries each tab's
 * and recent issue's stored row, refreshed whenever synced data changes.
 *
 * Changes the user makes in the app (a window ran the command) go on the undo
 * stack, opening a new tab too; MCP's don't. Without a key or group id, a command
 * acts on the tab the window shows and its group.
 */
/** What other main features may do to the tabs. */
export interface TabsFeature {
  /** Closes every tab, pinned too, with its groups and recent issues (Clear data). */
  clear(): void;
}

export function registerTabs(
  context: AppContext,
  data: IssueData,
  record: RecordUndo,
): TabsFeature {
  const { commands, stores, settings } = context;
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
      ...data.issues
        .list('assigned')
        .flatMap((issue) => (issue.epic ? [issue.epic.key] : [])),
      ...data.issues.list('epics').map((epic) => epic.key),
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
    const fetched = changed.flatMap((topic) =>
      topic.startsWith('issue:') ? [topic.slice('issue:'.length)] : [],
    );
    if (fetched.length === 0) return;
    const held = heldKeys();
    const listed = new Set(data.issues.entries('tabs').map((e) => e.key));
    if (fetched.some((key) => held.has(key) && !listed.has(key))) keepStored();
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
    origin: CommandContext,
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
        ? { id: 'issue.open' as const, params: { key: shown } }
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

  // A sync or a lookup may bring a tab's issue in or change its row.
  data.sync.onChanged(() => stores.set('issues.tabs', withIssues(state)));

  const groupByEpicOn = () => stores.get('app.preferences').tabsGroupByEpic;
  const issueOf = (key: string) => data.issues.byKeys([key]).get(key);
  const keysOr = (keys?: string[]) =>
    keys?.length ? keys : shown ? [shown] : [];
  const groupOf = (id?: string) =>
    state.groups.find(
      (g) => g.id === (id ?? state.tabs.find((t) => t.key === shown)?.groupId),
    );

  // "Open issues in preview" turned off: the preview shown becomes a tab.
  stores.subscribe((id) => {
    if (id !== 'app.preferences' || !preview) return;
    if (stores.get('app.preferences').issuePreview) return;
    save(
      openTab(state, preview, {
        newId: randomUUID,
        epic: epicOf(issueOf(preview)),
        groupByEpic: groupByEpicOn(),
      }),
    );
  });

  // Turned on: tabs nobody placed by hand join their epic's group.
  let grouping = groupByEpicOn();
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const next = groupByEpicOn();
    if (next === grouping) return;
    grouping = next;
    if (!next) return;
    const issues = data.issues.byKeys(state.tabs.map((tab) => tab.key));
    const epics = new Map(
      [...issues].flatMap(([key, issue]) => {
        const epic = epicOf(issue);
        return epic ? [[key, epic] as const] : [];
      }),
    );
    save(groupByEpic(state, epics, randomUUID));
  });

  // A new tab is an undo step (undo closes it, back on the page it was
  // opened from); switching to an open one only moves it up in Recent.
  commands.handle('tabs.open', ({ key, groupId }, origin) => {
    // A new epic group's id is made once, so redo makes the same group.
    const newId = randomUUID();
    change(origin, { label: `Open ${key}`, done: `Opened ${key}` }, (s) =>
      openTab(s, key, {
        newId: () => newId,
        epic: epicOf(issueOf(key)),
        groupByEpic: groupByEpicOn(),
        groupId,
      }),
    );
    save(touchRecent(state, key, Date.now()));
  });

  commands.handle('tabs.visit', ({ key }) => {
    save(touchRecent(state, key, Date.now()));
  });

  // Not an undo step: the next preview replaces it, "Open in tab" keeps it.
  commands.handle('tabs.preview', ({ key }) => {
    if (!state.tabs.some((tab) => tab.key === key)) setPreview(key);
    save(touchRecent(state, key, Date.now()));
  });

  // An issue created in the app got its Jira key: its tab, recent entry
  // and preview move to it (not an undo step).
  commands.handle('tabs.renameIssue', ({ from, to }) => {
    const rename = (key: string) => (key === from ? to : key);
    if (preview === from) setPreview(to);
    save({
      ...state,
      tabs: state.tabs.map((tab) => ({ ...tab, key: rename(tab.key) })),
      recent: state.recent.map((entry) => ({
        ...entry,
        key: rename(entry.key),
      })),
    });
  });

  // An issue gone for good (a draft discarded): its tab and its recent
  // entry go quietly; undoing the discard opens it again.
  commands.handle('tabs.forget', ({ keys }) => {
    const gone = new Set(keys);
    if (preview && gone.has(preview)) setPreview(null);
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
  });

  commands.handle('tabs.close', (params, origin) => {
    let keys = keysOr(params?.keys);
    // Closing the preview empties its slot (⌘W on it); not an undo step.
    if (preview && keys.includes(preview)) {
      const closed = preview;
      setPreview(null);
      keys = keys.filter((key) => key !== closed);
    }
    if (keys.length === 0) return;
    const what = tabsPhrase(keys);
    change(origin, { label: `Close ${what}`, done: `Closed ${what}` }, (s) =>
      closeTabs(s, keys),
    );
  });

  commands.handle('tabs.closeOthers', (params, origin) => {
    const key = params?.key ?? shown;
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
  });

  commands.handle('tabs.closeAll', (_params, origin) =>
    change(origin, { label: 'Close all tabs', done: 'Closed all tabs' }, (s) =>
      closeTabs(
        s,
        s.tabs.filter((t) => !t.pinned).map((t) => t.key),
      ),
    ),
  );

  commands.handle('tabs.setPinned', ({ key, pinned }, origin) => {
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
          : openTab(s, key, { newId: randomUUID, groupByEpic: false });
        return setPinned(open, key, pinned);
      },
    );
  });

  commands.handle('tabs.group', (params, origin) => {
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
  });

  commands.handle('tabs.ungroup', (params, origin) => {
    const keys = keysOr(params?.keys);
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
  });

  commands.handle('tabs.move', ({ key, ...drop }, origin) =>
    change(origin, { label: `Move ${key}`, done: `Moved ${key}` }, (s) =>
      moveTab(s, key, drop),
    ),
  );

  commands.handle('tabs.moveGroup', ({ id, before }, origin) => {
    const group = groupOf(id);
    if (!group) return;
    change(
      origin,
      { label: `Move “${group.name}”`, done: `Moved “${group.name}”` },
      (s) => moveGroup(s, group.id, before),
    );
  });

  commands.handle('tabs.updateGroup', ({ id, ...change_ }, origin) => {
    const group = groupOf(id);
    if (!group) return;
    const name = change_.name?.trim();
    const edit = {
      ...(name ? { name } : {}),
      ...(change_.color !== undefined ? { color: change_.color } : {}),
    };
    // Folding is a view of the group: never an undo step.
    if (change_.collapsed !== undefined) {
      save(updateGroup(state, group.id, { collapsed: change_.collapsed }));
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
  });

  commands.handle('tabs.toggleGroup', (params) => {
    const group = groupOf(params?.id);
    if (group) {
      save(updateGroup(state, group.id, { collapsed: !group.collapsed }));
    }
  });

  commands.handle('tabs.dissolveGroup', (params, origin) => {
    const group = groupOf(params?.id);
    if (!group) return;
    change(
      origin,
      { label: `Ungroup “${group.name}”`, done: `Ungrouped “${group.name}”` },
      (s) => ungroup(s, group.id),
    );
  });

  commands.handle('tabs.closeGroup', (params, origin) => {
    const group = groupOf(params?.id);
    if (!group) return;
    change(
      origin,
      { label: `Close “${group.name}”`, done: `Closed “${group.name}”` },
      (s) => closeGroup(s, group.id),
    );
  });

  commands.handle('tabs.toggleGroupByEpic', () =>
    commands.run(
      'settings.set',
      { key: 'tabsGroupByEpic', value: !groupByEpicOn() },
      null,
    ),
  );
  return {
    clear() {
      setPreview(null);
      save(EMPTY_TABS);
    },
  };
}
