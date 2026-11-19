// The store catalog: app-wide live state held in main and mirrored into every
// window. Read it with `useStore(id)`; change it only through commands.
// See docs/commands.md.

import type { AccountSwitching } from './account-switch';
import type { ActivityScan } from './activity';
import type { FiltersByView } from './issue-filters';
import type { AssistantTurn } from './assistant';
import type { ModelDownloads } from './builtin-models';
import type { CalendarFeed, WeekDisplay } from './calendar';
import type { InboxDisplay } from './data/inbox';
import type { IssueDisplayState } from './issue-display';
import type { JiraConnection } from './jira-connection';
import type { McpStatus } from './mcp';
import type { PluginInfo } from './plugins/manifest';
import type { Place } from './place';
import type { OutboxStatus } from './data/outbox';
import type { Preferences } from './settings';
import type { ProjectRef } from './projects';
import type { SetupFlow } from './setup';
import type { TabsView } from './tabs';
import type { ThemePreference } from './window-frame';
import type { Toast, UndoState } from './undo';
import type { UpdateStatus } from './updates';
import type { KnowledgeStatus } from './knowledge/api';
import type { TimersState } from './timers';
import type { Playbook } from './playbooks';
import type { BrowserStatus } from './browser';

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
] as const;
export type FetchPhase = (typeof FETCH_PHASES)[number];

export interface StoreMap {
  'app.theme': ThemePreference;
  /** The page the main window shows (`nav.shown`): `needs-me`, `issue:ONE-12`… */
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
  /** The keys of the projects the user follows (docs/plans/projects.md). */
  'projects.followed': string[];
  /** The setup window's steps after connecting, if any show (shared/setup.ts). */
  'setup.flow': SetupFlow | null;
  /**
   * Which optional fields the site has (from its custom fields, kept for
   * offline): menus offer Points and Start only where they can be set.
   */
  'jira.siteFields': { points: boolean; startDate: boolean };
  'issues.display': IssueDisplayState;
  /** Each issue view's filters (an epic's page, My work), by view id. */
  'issues.filters': FiltersByView;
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
    error?: string;
  };
  /** The account's tabs, each a page with its history, and recent pages (shared/tabs.ts). */
  tabs: TabsView;
  'week.display': WeekDisplay;
  /** The Activity page's git scan (docs/plans/activity.md). */
  'activity.scan': ActivityScan;
  /** The running timers (docs/plans/playbooks.md › Timers). */
  timers: TimersState;
  /** The account's playbooks (docs/plans/playbooks.md › Playbooks). */
  playbooks: Playbook[];
  /** The browser extension's bridge (docs/plans/browser-bridge.md). */
  'browser.status': BrowserStatus;
  'inbox.display': InboxDisplay;
  /** What Undo / Redo would do now (menus, ⌘K). */
  'app.undo': UndoState;
  /** The releases repository's latest release and getting it (docs/updates.md). */
  'app.update': UpdateStatus;
  /** The transient message at the bottom of the window, if any. */
  'app.toast': Toast | null;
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
   * The Assistant's turns by id: queued and running ones, and the latest
   * finished few (what they wrote is in the conversation). Rules watch it
   * for the turns they started.
   */
  'assistant.turns': Record<string, AssistantTurn>;
  /** Each Built-in model's download (docs/plans/builtin-model.md). */
  'assistant.models': ModelDownloads;
  /** Product knowledge's indexing, for the sync indicator and the Product page. */
  'knowledge.status': KnowledgeStatus;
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

/**
 * Whose each store is (docs/plans/multi-account.md › Commands and stores):
 * `app`, the same whichever account is shown; `account`, the open
 * account's, made again when another one opens.
 */
export const STORE_SCOPE: Record<StoreId, 'app' | 'account'> = {
  'app.theme': 'app',
  'app.page': 'account',
  'app.place': 'account',
  'app.preferences': 'account',
  'mcp.status': 'app',
  'plugins.list': 'account',
  'calendar.feed': 'account',
  'jira.connection': 'account',
  'jira.projects': 'account',
  'jira.projectList': 'account',
  'projects.followed': 'account',
  'setup.flow': 'account',
  'jira.siteFields': 'account',
  'issues.display': 'account',
  'issues.filters': 'account',
  'issues.fetchEverything': 'account',
  tabs: 'account',
  'week.display': 'account',
  'activity.scan': 'account',
  timers: 'account',
  playbooks: 'account',
  'browser.status': 'app',
  'inbox.display': 'account',
  'app.undo': 'account',
  'app.update': 'app',
  'app.toast': 'account',
  'issues.renamed': 'account',
  outbox: 'account',
  'assistant.turns': 'account',
  // The Built-in models' files are the computer's, whichever account shows.
  'assistant.models': 'app',
  'knowledge.status': 'account',
  'errors.unseen': 'account',
  accounts: 'app',
  'accounts.switching': 'app',
};
