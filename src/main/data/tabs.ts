import { randomUUID } from 'node:crypto';
import type { Database } from '../db/database';
import { onWritten } from '../db/tables';
import { isEqual } from '../../shared/equal';
import { currentKey } from '../../shared/issue-key';
import { isLocalIssueKey } from '../../shared/new-issue';
import {
  currentPage,
  EPIC_PAGE,
  pageTitle,
  RELEASE_PAGE,
} from '../../shared/pages';
import { releaseKey } from '../../shared/release-readiness';
import {
  closeTabs,
  EMPTY_TABS,
  forgetPages,
  forgetRecent,
  restoreRecent,
  issueOfPage,
  issuePage,
  migrateTabs,
  moveTab,
  navigateTab,
  normalizeTabs,
  openTab,
  pageOf,
  renamePage,
  revertChange,
  sameTabs,
  closedBy,
  reopenTab,
  type ClosedTab,
  setIssuePinned,
  setPinned,
  stepTab,
  tabShowing,
  touchRecent,
  type NewTab,
  type TabsByOwner,
  type TabsState,
} from '../../shared/tabs';
import { ownerKey } from '../accounts';
import type { CommandContext } from '../core/commands';
import type { Settings } from '../db/settings';
import type { Stores } from '../sync/deps';
import type { IssueData } from './issue-data';
import type { RecordUndo } from './mutations';

/** Who ran a change: a window's run is the user's, an undo step. */
export type TabsOrigin = Pick<CommandContext, 'window'>;

interface TabsDeps {
  /** The account's connection: what's written to it, the tabs follow. */
  db: Database;
  data: Pick<
    IssueData,
    'issues' | 'sync' | 'keepEpicLists' | 'keepReleaseLists'
  >;
  settings: Settings;
  stores: Stores;
  record: RecordUndo;
}

/** `ONE-12`, or `3 tabs`. */
const tabsPhrase = (names: string[]) =>
  names.length === 1 ? names[0] : `${names.length} tabs`;

/** The account whose tabs these are (`ownerKey`); '' before sign-in. */
function ownerOf(settings: Settings) {
  const site = settings.get('jira.site');
  const account = settings.get('jira.account');
  return site && account ? ownerKey(site.url, account.id) : '';
}

/**
 * The account's saved tabs: from `tabs` (per account), else made once from
 * the issue tabs saved before (`issues.tabs`), else from before sign-in.
 */
function loadTabs(settings: Settings, owner: string): TabsState {
  const all = (settings.get('tabs') ?? {}) as TabsByOwner;
  if (all[owner]) return normalizeTabs(all[owner], currentPage);
  const legacy = settings.get('issues.tabs');
  if (legacy !== undefined) {
    const migrated = migrateTabs(legacy, randomUUID);
    settings.set('tabs', { ...all, [owner]: migrated });
    settings.delete('issues.tabs');
    return migrated;
  }
  return all[''] ? normalizeTabs(all[''], currentPage) : EMPTY_TABS;
}

/**
 * Tabs (docs/commands.md › Tabs): the `tabs` store, saved in settings per
 * account, and the verbs on it. The store carries the stored row of every
 * issue its pages show, refreshed whenever synced data changes.
 *
 * Opening, closing, pinning and moving from a window are undo steps; MCP's
 * aren't, nor is browsing within a tab. Without an id, a verb acts on the tab
 * the window shows (`nav.shown`).
 */
/** How many closed tabs Reopen closed tab remembers. */
const MAX_CLOSED = 25;

export function createTabs({ db, data, settings, stores, record }: TabsDeps) {
  let state = loadTabs(settings, ownerOf(settings));
  // Tabs of drafts or new issues no longer stored (discarded before their
  // tabs closed with them) go: Jira never had them.
  {
    const pages = [
      ...state.tabs.flatMap((tab) => tab.history),
      ...state.recent.map((r) => r.page),
    ];
    const local = [
      ...new Set(pages.map(issueOfPage).filter((k) => k !== null)),
    ].filter(isLocalIssueKey);
    const stored = data.issues.byKeys(local);
    const gone = local.filter((key) => !stored.has(key)).map(issuePage);
    if (gone.length > 0) state = forgetPages(state, gone);
  }
  // The tab the main window shows (`nav.shown`, kept in `app.place`), for
  // verbs without an id.
  let shown: string | null = stores.get('app.place')?.tab ?? null;
  stores.subscribe((id) => {
    if (id === 'app.place') shown = stores.get('app.place')?.tab ?? null;
  });

  const issueKeysOf = (next: TabsState) => [
    ...new Set(
      [
        ...next.tabs.flatMap((tab) => tab.history),
        ...next.recent.map((r) => r.page),
      ]
        .map(issueOfPage)
        .filter((key): key is string => key !== null),
    ),
  ];
  const withIssues = (next: TabsState) => ({
    ...next,
    issues: Object.fromEntries(data.issues.byKeys(issueKeysOf(next))),
  });

  // Epics whose page can be shown besides tabs: the one shown in place
  // (page `epic:KEY`) and every epic the sidebar lists.
  const reachableEpics = () => [
    ...state.tabs
      .map(pageOf)
      .filter((page) => page.startsWith(EPIC_PAGE))
      .map((page) => page.slice(EPIC_PAGE.length)),
    ...data.issues.epicKeys('assigned', 'epics'),
  ];

  // Issues the tabs and recent pages show stay stored even once no other
  // list holds them (a ⌘P result from Jira, an issue that left My work). So
  // do the epics whose page can be shown, and their issues.
  const heldKeys = () => new Set([...issueKeysOf(state), ...reachableEpics()]);
  const keepStored = () => {
    const keys = [...heldKeys()];
    data.issues.keep('tabs', keys);
    data.keepEpicLists(keys);
    // A release's issues while a tab shows its page, or while it's one of
    // the projects' upcoming versions (what Go to Release offers).
    data.keepReleaseLists([
      ...state.tabs
        .map(pageOf)
        .filter((page) => page.startsWith(RELEASE_PAGE))
        .map((page) => page.slice(RELEASE_PAGE.length)),
      ...Object.values(settings.get('jira.versions') ?? {}).flatMap(
        (versions) => versions.map((version) => releaseKey(version.name)),
      ),
      // The Releases page's shipped ones (its Recent).
      ...Object.values(settings.get('jira.releasedVersions') ?? {}).flatMap(
        (versions) => versions.map((version) => releaseKey(version.name)),
      ),
    ]);
  };
  keepStored();
  // An issue fetched on its own may be one the tabs hold but no list had:
  // take it back in before a list change prunes it.
  onWritten(db, ['issues'], () => {
    const listed = new Set(data.issues.entries('tabs').map((e) => e.key));
    const unlisted = [...heldKeys()].filter((key) => !listed.has(key));
    if (unlisted.length > 0 && data.issues.byKeys(unlisted).size > 0)
      keepStored();
  });

  stores.define('tabs', withIssues(state));
  /** What decides which issues stay stored: the pages the tabs hold. */
  const heldPages = (s: TabsState) =>
    issueKeysOf(s).join(' ') + ' ' + s.tabs.map(pageOf).join(' ');
  const save = (next: TabsState) => {
    if (next === state) return;
    const held = heldPages(state) !== heldPages(next);
    state = next;
    // Saved under the signed-in account; tabs from before sign-in move to it.
    const { ['']: _anonymous, ...accounts } = (settings.get('tabs') ??
      {}) as TabsByOwner;
    settings.set('tabs', { ...accounts, [ownerOf(settings)]: state });
    if (held) keepStored();
    stores.set('tabs', withIssues(state));
  };

  // A sync, a lookup or a write may bring a tab's issue in or change its
  // row. Sent only when it did: most changes during a sync are others'.
  onWritten(db, ['issues', 'issue_lists', 'outbox'], () => {
    const next = withIssues(state);
    if (!isEqual(next, stores.get('tabs'))) stores.set('tabs', next);
  });

  /** A tab's name for undo's labels: its page's title. */
  const nameOf = (id: string, s: TabsState = state) => {
    const tab = s.tabs.find((t) => t.id === id);
    if (!tab) return 'tab';
    const page = pageOf(tab);
    const key = issueOfPage(page);
    return key ?? pageTitle(page).title;
  };

  /**
   * Applies a transition. From a window it's recorded for undo (redo runs it
   * again on whatever the tabs are then); otherwise it just runs.
   */
  /** Tabs closed this session, newest last: Reopen closed tab takes them back. */
  const closed: ClosedTab[] = [];
  const keepClosed = (before: TabsState, after: TabsState) => {
    closed.push(...closedBy(before, after));
    closed.splice(0, Math.max(0, closed.length - MAX_CLOSED));
  };

  const change = (
    origin: TabsOrigin,
    words: { label: string; done: string },
    transition: (current: TabsState) => TabsState,
  ) => {
    const first = transition(state);
    if (sameTabs(first, state)) return;
    keepClosed(state, first);
    if (!origin.window) {
      save(first);
      return;
    }
    // The latest apply's result, which its revert takes back.
    let after = first;
    record({
      ...words,
      // Only what this change touched goes back; tabs opened since stay.
      capture: () => {
        const before = state;
        return () => save(revertChange(state, before, after));
      },
      apply: () => {
        after = transition(state);
        save(after);
      },
    });
  };

  /** The tabs named, else the one shown. */
  const idsOr = (ids?: string[]) => (ids?.length ? ids : shown ? [shown] : []);
  /** The tabs showing these issues. */
  const idsOfIssues = (keys: string[]) =>
    keys.flatMap((key) =>
      state.tabs.filter((t) => pageOf(t) === issuePage(key)).map((t) => t.id),
    );

  // Keys renamed (a new issue's local key, then Jira's): a window may ask
  // for a page by the old key after the rename (it opened what Create
  // returned while the outbox was already sending it), so that page is
  // the issue's under its key now.
  const renames: { from: string; to: string }[] = [];
  const current = (page: string) => {
    const key = issueOfPage(page);
    return key ? issuePage(currentKey(key, renames)) : page;
  };

  const touch = (asked: string) => {
    const page = current(asked);
    save(touchRecent(state, page, Date.now()));
  };

  return {
    now: () => state,

    /**
     * A new tab on `page`: an undo step from a window (undo closes it), not
     * when `quiet` (the window's first tab). Returns its id.
     */
    open(
      tab: Omit<NewTab, 'id'> & { quiet?: boolean },
      origin: TabsOrigin,
    ): { id: string } {
      tab = { ...tab, page: current(tab.page) };
      const id = randomUUID();
      const name = issueOfPage(tab.page) ?? pageTitle(tab.page).title;
      change(
        tab.quiet ? { window: null } : origin,
        { label: `Open ${name}`, done: `Opened ${name}` },
        (s) => openTab(s, { ...tab, id }),
      );
      touch(tab.page);
      return { id };
    },

    /** Browsing within a tab: never an undo step. */
    navigate(id: string, asked: string) {
      const page = current(asked);
      save(touchRecent(navigateTab(state, id, page), page, Date.now()));
    },

    step(id: string, by: 1 | -1) {
      const next = stepTab(state, id, by);
      const tab = next.tabs.find((t) => t.id === id);
      save(tab ? touchRecent(next, pageOf(tab), Date.now()) : next);
    },

    /** A page seen without browsing to it (a peek): first in Recent. */
    visit: touch,

    /**
     * An issue created in the app got its Jira key: its pages follow (not an
     * undo step).
     */
    renameIssue(from: string, to: string) {
      renames.push({ from, to });
      if (renames.length > 20) renames.shift();
      save(renamePage(state, issuePage(from), issuePage(to)));
    },

    /**
     * Issues gone for good (a draft discarded): their pages leave every
     * tab and Recent quietly; a tab left with none closes.
     */
    forget(keys: string[]) {
      save(forgetPages(state, keys.map(issuePage)));
    },

    /**
     * Leaves the pages `gone` matches out of Recently viewed (Clear History:
     * every search), an undo step from a window; tabs keep their history.
     */
    forgetRecent(
      gone: (page: string) => boolean,
      origin: TabsOrigin,
      words: { label: string; done: string },
    ) {
      // Not `change`: that one weighs and reverts the strip, not Recent.
      if (!state.recent.some((r) => gone(r.page))) return;
      const apply = () => save(forgetRecent(state, gone));
      if (!origin.window) {
        apply();
        return;
      }
      record({
        ...words,
        capture: () => {
          const removed = state.recent.filter((r) => gone(r.page));
          return () => save(restoreRecent(state, removed));
        },
        apply,
      });
    },

    close(
      asked: { ids?: string[]; keys?: string[] } | undefined,
      origin: TabsOrigin,
    ) {
      const ids = asked?.keys?.length
        ? idsOfIssues(asked.keys)
        : idsOr(asked?.ids);
      if (ids.length === 0) return;
      const what = tabsPhrase(ids.map((id) => nameOf(id)));
      change(origin, { label: `Close ${what}`, done: `Closed ${what}` }, (s) =>
        closeTabs(s, ids, shown),
      );
    },

    closeOthers(asked: string | undefined, origin: TabsOrigin) {
      const id = asked ?? shown;
      if (!id) return;
      change(
        origin,
        { label: 'Close other tabs', done: 'Closed other tabs' },
        (s) =>
          closeTabs(
            s,
            s.tabs.filter((t) => !t.pinned && t.id !== id).map((t) => t.id),
          ),
      );
    },

    /**
     * The tab closed last (and not back since) reopened where it was, with
     * its history: its id, for the window to show; null when none is left.
     */
    reopenClosed(origin: TabsOrigin): string | null {
      const open = new Set(state.tabs.map((tab) => tab.id));
      let next = closed.pop();
      while (next && open.has(next.tab.id)) next = closed.pop();
      if (!next) return null;
      const reopening = next;
      const what = nameOf(reopening.tab.id, {
        ...state,
        tabs: [reopening.tab],
      });
      change(
        origin,
        { label: `Reopen ${what}`, done: `Reopened ${what}` },
        (s) => reopenTab(s, reopening),
      );
      return reopening.tab.id;
    },

    closeAll(origin: TabsOrigin) {
      change(
        origin,
        { label: 'Close all tabs', done: 'Closed all tabs' },
        (s) =>
          closeTabs(
            s,
            s.tabs.filter((t) => !t.pinned).map((t) => t.id),
            shown,
          ),
      );
    },

    /**
     * Pins or unpins a tab: the one named; an issue's (`setIssuePinned`:
     * unpinning, every tab on it; pinning, the shown one on it, else a new
     * tab when none shows it); else the one shown.
     */
    setPinned(
      asked: { id?: string; key?: string },
      pinned: boolean,
      origin: TabsOrigin,
    ) {
      let id = asked.id ?? (asked.key ? undefined : (shown ?? undefined));
      const page = asked.key ? issuePage(asked.key) : undefined;
      if (!id && page) id = tabShowing(state, page)?.id;
      const newId = randomUUID();
      const name = asked.key ?? (id ? nameOf(id) : 'tab');
      change(
        origin,
        {
          label: `${pinned ? 'Pin' : 'Unpin'} ${name}`,
          done: `${pinned ? 'Pinned' : 'Unpinned'} ${name}`,
        },
        (s) => {
          if (asked.id && s.tabs.some((t) => t.id === asked.id))
            return setPinned(s, asked.id, pinned);
          // An issue: every tab on it, as its page's star shows it.
          if (asked.key) {
            const next = setIssuePinned(s, asked.key, pinned, shown);
            if (next) return next;
            return pinned && page
              ? openTab(s, { id: newId, page, pinned: true })
              : s;
          }
          return id ? setPinned(s, id, pinned) : s;
        },
      );
    },

    move(id: string, before: string | null | undefined, origin: TabsOrigin) {
      const name = nameOf(id);
      change(origin, { label: `Move ${name}`, done: `Moved ${name}` }, (s) =>
        moveTab(s, id, before),
      );
    },

    /** Closes every tab, pinned too, with the recent pages (Clear data). */
    clear() {
      save(EMPTY_TABS);
    },
  };
}
