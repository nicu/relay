// The store catalog: app-wide live state held in main and mirrored into every
// window. Read it with `useStore(id)`; change it only through commands.
// See docs/commands.md.

import type { AccountSwitching } from './account-switch';
import type { OffScreen } from './off-screen';
import type { ActivityScan } from './activity';
import type { FiltersByView } from './issue-filters';
import type { AssistantTurn } from './assistant';
import type { CalendarFeed, WeekDisplay } from './calendar';
import type { InboxDisplay } from './data/inbox';
import type { IssueDisplayState } from './issue-display';
import type { JiraConnection } from './jira-connection';
import type { McpStatus } from './mcp';
import type { PluginInfo } from './plugins/manifest';
import type { PluginSettingValues } from './plugins/settings';
import type { Place } from './place';
import type { OutboxStatus } from './data/outbox';
import type { TopicSyncStatus } from './data/sync';
import type { Preferences } from './settings';
import type { ProjectArrangement, ProjectRef } from './projects';
import type { SetupFlow } from './setup';
import type { TabsView } from './tabs';
import type { ThemePreference } from './window-frame';
import type { Toast, UndoState } from './undo';
import type { Notice } from './notices';
import type { UpdateStatus } from './updates';
import type { TimersState } from './timers';
import type { Playbook } from './playbooks';
import type { BrowserStatus } from './browser';
import type { ViewStates } from './view-state';

/**
 * Fetch Everything's phases, in the order they run: the sidebar's epics'
 * issue lists, issue details and comments, links and development, image
 * attachments, avatars. Each also runs on its own (⌘K › Fetch Links).
 */
export const FETCH_PHASES = [
  'epics',
  'details',
  'links',
  'images',
  'avatars',
  // Done issues past the sync window, newest first, with their details.
  'older',
] as const;
export type FetchPhase = (typeof FETCH_PHASES)[number];

export interface StoreMap {
  'app.theme': ThemePreference;
  /** The page the main window shows (`nav.shown`): `inbox`, `issue:ONE-12`… */
  'app.page': string | null;
  /**
   * Where the main window was when last shown, as stored for this account:
   * the window reopens there ("Open to: Where you left off").
   */
  'app.place': Place | null;
  /** Every setting the Settings modal changes (docs/settings.md). */
  'app.preferences': Preferences;
  /** The MCP server: listening, port, clients (docs/mcp-server.md). */
  'mcp.status': McpStatus;
  /** Every plugin: its manifest, what it may do, its last failure (docs/plugins.md). */
  'plugins.list': PluginInfo[];
  /**
   * Each plugin's settings as the user kept them (docs/plugins.md ›
   * Settings), by plugin id; a `file`'s is its path. App-wide.
   */
  'plugins.settings': Record<string, PluginSettingValues>;
  /** The calendar feed's out-of-office days and how its last read went. */
  'calendar.feed': CalendarFeed;
  'jira.connection': JiraConnection;
  /**
   * The keys of the projects the user can browse; empty until first read.
   * A key-shaped word whose project isn't one of them is plain text.
   */
  'jira.projects': string[];
  /** The same projects with their names; null until first read. */
  'jira.projectList': ProjectRef[] | null;
  /** The setup window's steps after connecting, if any show (shared/setup.ts). */
  'setup.flow': SetupFlow | null;
  /**
   * Which optional fields the site has (from its custom fields, kept for
   * offline): menus offer Points and Start only where they can be set.
   */
  'jira.siteFields': {
    points: boolean;
    startDate: boolean;
    /** Fields a project's screen turned down: not offered there. */
    offScreen: OffScreen;
  };
  'issues.display': IssueDisplayState;
  /** Projects pinned and hidden in the sidebar, for the whole app (`projects.pin`, `projects.hide`). */
  'projects.arrangement': ProjectArrangement;
  /** Each issue view's filters (an epic's page, My work), by view id. */
  'issues.filters': FiltersByView;
  /**
   * Until when Jira's rate limit pauses reading and sending (epoch ms);
   * null: it doesn't.
   */
  'jira.pausedUntil': number | null;
  /**
   * Progress of `issues.fetchEverything`: its phase (`FETCH_PHASES`, in
   * that order) and how much of it is done.
   */
  'issues.fetchEverything': {
    running: boolean;
    phase: FetchPhase;
    done: number;
    total: number;
    /** The phases this run does; absent: all of them. */
    phases?: FetchPhase[];
    /** What each phase read once it was over. */
    finished?: Partial<Record<FetchPhase, number>>;
    /** What each phase couldn't read (issues: in the Sync failed list too). */
    failed?: Partial<Record<FetchPhase, number>>;
    /** It refills Jira's copy, made again on open for a new version. */
    refill?: true;
    error?: string;
  };
  /** The account's tabs, each a page with its history, and recent pages (shared/tabs.ts). */
  tabs: TabsView;
  'timesheet.display': WeekDisplay;
  /** The Activity page's git scan (docs/plans/activity.md). */
  'activity.scan': ActivityScan;
  /** The running timers (docs/plans/playbooks.md › Timers). */
  timers: TimersState;
  /** The account's playbooks (docs/plans/playbooks.md › Playbooks). */
  playbooks: Playbook[];
  /** The browser extension's bridge (docs/plans/browser-bridge.md). */
  'browser.status': BrowserStatus;
  'inbox.display': InboxDisplay;
  /** How each view shows: layout, folded groups, filter (shared/view-state.ts). */
  views: ViewStates;
  /** What Undo / Redo would do now (menus, ⌘K). */
  'app.undo': UndoState;
  /** The releases repository's latest release and getting it (docs/updates.md). */
  'app.update': UpdateStatus;
  /** The transient message at the bottom of the window, if any. */
  'app.toast': Toast | null;
  /**
   * Notices waiting for an answer (`notify.post` with `sticky`), oldest
   * first: the window shows the first as a dialog until it's acted on or
   * dismissed (`notify.dismiss`).
   */
  'app.notices': Notice[];
  /**
   * Issues created in the app that got their Jira key, the latest few,
   * numbered: each window moves pages and selections from the temporary key
   * for those it hasn't applied yet (a window opened later skips them). A
   * list, so two quick renames never merge into one notice. `to` null: the
   * issue is gone (a draft discarded): its pages and selection go.
   */
  'issues.renamed': {
    seq: number;
    recent: { seq: number; from: string; to: string | null }[];
  };
  /** Changes made in the app that Jira hasn't taken yet (docs/data-layer.md › Outbox). */
  outbox: OutboxStatus;
  /**
   * Each topic's sync with Jira, as it last started, finished or failed
   * (docs/data-layer.md › Sync status): the sidebar's status, a page's
   * "synced 2m ago", the Sync failed list.
   */
  'sync.status': TopicSyncStatus[];
  /**
   * The Assistant's turns by id: queued and running ones, and the latest
   * finished few (what they wrote is in the conversation). Rules watch it
   * for the turns they started.
   */
  'assistant.turns': Record<string, AssistantTurn>;
  /**
   * Chats whose status bar tab was closed with ×, kept across restarts:
   * no tab until shown again or a new answer starts in them
   * (`assistant.closeRun`, `assistant.openRun`, shared/assistant-chat.ts).
   */
  'assistant.closedRuns': readonly string[];
  /** Errors recorded since the Errors page last showed (docs/data-layer.md › Error log). */
  'errors.unseen': number;
  /** Every Jira account the app knows, in the switcher's order. */
  accounts: AccountView[];
  /** A switch asking what to do with changes not in Jira yet, or sending them. */
  'accounts.switching': AccountSwitching | null;
}

/** An account as the switcher shows it (docs/plans/multi-account.md). */
export interface AccountView {
  /** Its key (`ownerKey`): what `accounts.switchTo` takes. */
  key: string;
  /** Its site's name, else its address. */
  name: string;
  /** `northwind.atlassian.net` */
  host: string;
  email?: string;
  /** Its credentials are stored; a signed-out one signs in when chosen. */
  signedIn: boolean;
  /** The account the window shows. */
  shown: boolean;
}

export type StoreId = keyof StoreMap;

/** Every store, so a check can walk them all (a new store fails typecheck until it is listed). */
const EVERY_STORE: Record<StoreId, true> = {
  'app.theme': true,
  'app.page': true,
  'app.place': true,
  'app.preferences': true,
  'mcp.status': true,
  'plugins.list': true,
  'plugins.settings': true,
  'calendar.feed': true,
  'jira.connection': true,
  'jira.projects': true,
  'jira.projectList': true,
  'setup.flow': true,
  'jira.siteFields': true,
  'issues.display': true,
  'projects.arrangement': true,
  'issues.filters': true,
  'jira.pausedUntil': true,
  'issues.fetchEverything': true,
  tabs: true,
  'timesheet.display': true,
  'activity.scan': true,
  timers: true,
  playbooks: true,
  'browser.status': true,
  'inbox.display': true,
  views: true,
  'app.undo': true,
  'app.update': true,
  'app.toast': true,
  'app.notices': true,
  'issues.renamed': true,
  outbox: true,
  'sync.status': true,
  'assistant.turns': true,
  'assistant.closedRuns': true,
  'errors.unseen': true,
  accounts: true,
  'accounts.switching': true,
};
export const STORE_IDS = Object.keys(EVERY_STORE) as StoreId[];
