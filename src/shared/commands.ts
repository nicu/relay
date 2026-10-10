// The command catalog: every action the app can perform, by name.
//
// Anything can run a command: a click, a shortcut, a menu item, the tray, an
// MCP tool, another command. Triggers only know the id; the handler lives in
// one feature module. See docs/commands.md.

import type { WeekDisplay } from './calendar';
import type { InboxDisplay, SnoozeCondition } from './data/inbox';
import type { IssueDisplay, IssueProperty } from './issue-display';
import type { ThemePreference } from './window-frame';

/**
 * Where a command's handler runs.
 * - `main`: once, in the main process (app-wide effects, Jira, windows).
 * - `window`: in one window's renderer (UI state of that window). When run
 *   from main (a menu item), it goes to the focused window.
 */
export type CommandHost = 'main' | 'window';

interface Spec<P = void, R = void> {
  params: P;
  result: R;
}

export interface CommandMap {
  // App
  'app.openMainWindow': Spec;
  'app.openSetupWindow': Spec;
  'app.openExternal': Spec<{ url: string }>;
  'app.copyText': Spec<{ text: string }>;
  'app.setTheme': Spec<{ theme: ThemePreference }>;
  /** Shows a native context menu; resolves with the chosen item's id, or null. */
  'app.showContextMenu': Spec<
    { items: ContextMenuItem[]; x?: number; y?: number },
    string | null
  >;

  // Jira connection
  'jira.createToken': Spec;
  'jira.enterToken': Spec;
  'jira.connectWithToken': Spec<{
    site: string;
    email: string;
    apiToken: string;
  }>;
  'jira.backToStart': Spec;
  'jira.disconnect': Spec;

  // Issues
  'issue.openInBrowser': Spec<{ key: string }>;
  /** Shows an issue inside the app (its inbox item if it has one), else in the browser. */
  'issue.open': Spec<{ key: string }>;
  'issues.refresh': Spec;
  /** Changes some of one view's display options; main merges the change. */
  'issues.setDisplay': Spec<{
    view: string;
    change?: Partial<IssueDisplay>;
    /** Shows a hidden property or hides a shown one. */
    toggleProperty?: IssueProperty;
  }>;
  /** Makes a view follow the default options again. */
  'issues.resetDisplay': Spec<{ view: string }>;
  /** Makes a view's current options the default for every view. */
  'issues.setDefaultDisplay': Spec<{ view: string }>;
  /** Changes some of the inbox's display options. */
  'inbox.setDisplay': Spec<{ change: Partial<InboxDisplay> }>;
  /** Changes some of the Week page's display options. */
  'week.setDisplay': Spec<{ change: Partial<WeekDisplay> }>;

  // Window UI
  'view.toggleSidebar': Spec;
  'view.toggleInspector': Spec;
  'view.focusSearch': Spec;
  'nav.back': Spec;
  'nav.forward': Spec;
  /** Shows a page by id (`needs-me`, `my-work`, `week`, `epic:ONE-12`). */
  'nav.open': Spec<{ page: string }>;
  'view.showInspector': Spec;
  // Needs me: act on the selected items.
  'inbox.done': Spec;
  'inbox.dismiss': Spec;
  'inbox.snooze': Spec;
  /** Snoozes the selected items until a time or a condition. */
  'inbox.snoozeWith': Spec<{ until?: number; condition?: SnoozeCondition }>;
  'inbox.wake': Spec<{ ids: string[] }>;
  'inbox.comment': Spec;
  /** Marks the selected items read, or unread if they all are read. */
  'inbox.toggleRead': Spec;
  'inbox.toggleDisplayOptions': Spec;
  // Needs me: act on every listed item (the ⋯ menu).
  'inbox.openMoreMenu': Spec;
  'inbox.markAllRead': Spec;
  'inbox.markAllUnread': Spec;
  /** Marks every read item done. */
  'inbox.clearRead': Spec;
  /** Marks every item done. */
  'inbox.clearAll': Spec;
  /** Shows or hides the Snoozed section. */
  'inbox.toggleSnoozed': Spec;
  'issues.showList': Spec;
  'issues.showBoard': Spec;
  'issues.toggleDisplayOptions': Spec;
  'week.previous': Spec;
  'week.next': Spec;
  'week.today': Spec;
  /** Shows one day (the given ISO date, or the current one). */
  'week.showDay': Spec<{ date?: string } | undefined>;
  'week.showWeek': Spec;
  'week.showMonth': Spec;
  'week.toggleDisplayOptions': Spec;
}

/** An entry in a native context menu. Headers show as a disabled first line. */
export type ContextMenuItem =
  | { id: string; label: string; accelerator?: string; enabled?: boolean }
  | { type: 'separator' }
  | { type: 'header'; label: string };

export type CommandId = keyof CommandMap;
export type CommandParams<K extends CommandId> = CommandMap[K]['params'];
export type CommandResult<K extends CommandId> = CommandMap[K]['result'];

export interface CommandSpec {
  host: CommandHost;
  /** Menu label and command palette title. */
  title: string;
}

export const COMMANDS: { [K in CommandId]: CommandSpec } = {
  'app.openMainWindow': { host: 'main', title: 'Open JiraAssistant' },
  'app.openSetupWindow': { host: 'main', title: 'Connect to Jira…' },
  'app.openExternal': { host: 'main', title: 'Open in Browser' },
  'app.copyText': { host: 'main', title: 'Copy' },
  'app.setTheme': { host: 'main', title: 'Theme' },
  'app.showContextMenu': { host: 'main', title: 'Context Menu' },

  'jira.createToken': { host: 'main', title: 'Create API Token…' },
  'jira.enterToken': { host: 'main', title: 'Enter API Token…' },
  'jira.connectWithToken': { host: 'main', title: 'Connect' },
  'jira.backToStart': { host: 'main', title: 'Back' },
  'jira.disconnect': { host: 'main', title: 'Disconnect from Jira' },

  'issue.openInBrowser': { host: 'main', title: 'Open in Jira' },
  'issue.open': { host: 'window', title: 'Open' },
  'issues.refresh': { host: 'main', title: 'Refresh' },
  'issues.setDisplay': { host: 'main', title: 'Display Options' },
  'issues.resetDisplay': { host: 'main', title: 'Reset Display Options' },
  'issues.setDefaultDisplay': {
    host: 'main',
    title: 'Set Display Options as Default',
  },
  'week.setDisplay': { host: 'main', title: 'Calendar Display Options' },
  'inbox.setDisplay': { host: 'main', title: 'Needs Me Display Options' },

  'view.toggleSidebar': { host: 'window', title: 'Toggle Sidebar' },
  'view.toggleInspector': { host: 'window', title: 'Toggle Right Panel' },
  'view.focusSearch': { host: 'window', title: 'Search or Run Command' },
  'nav.back': { host: 'window', title: 'Back' },
  'nav.forward': { host: 'window', title: 'Forward' },
  'nav.open': { host: 'window', title: 'Go To' },
  'view.showInspector': { host: 'window', title: 'Show Right Panel' },
  'inbox.done': { host: 'window', title: 'Done' },
  'inbox.dismiss': { host: 'window', title: 'Not Mine' },
  'inbox.snooze': { host: 'window', title: 'Snooze…' },
  'inbox.snoozeWith': { host: 'window', title: 'Snooze' },
  'inbox.wake': { host: 'window', title: 'Bring Back' },
  'inbox.comment': { host: 'window', title: 'Comment in Jira' },
  'inbox.toggleRead': { host: 'window', title: 'Mark as Read / Unread' },
  'inbox.toggleDisplayOptions': {
    host: 'window',
    title: 'Needs Me Display Options…',
  },
  'inbox.openMoreMenu': { host: 'window', title: 'More Needs Me Actions…' },
  'inbox.markAllRead': { host: 'window', title: 'Mark All as Read' },
  'inbox.markAllUnread': { host: 'window', title: 'Mark All as Unread' },
  'inbox.clearRead': { host: 'window', title: 'Clear All Read' },
  'inbox.clearAll': { host: 'window', title: 'Clear All' },
  'inbox.toggleSnoozed': { host: 'window', title: 'Show Snoozed' },
  'issues.showList': { host: 'window', title: 'As List' },
  'issues.showBoard': { host: 'window', title: 'As Board' },
  'issues.toggleDisplayOptions': { host: 'window', title: 'Display Options…' },
  'week.previous': { host: 'window', title: 'Previous' },
  'week.next': { host: 'window', title: 'Next' },
  'week.today': { host: 'window', title: 'Today' },
  'week.showDay': { host: 'window', title: 'Day' },
  'week.showWeek': { host: 'window', title: 'Week' },
  'week.showMonth': { host: 'window', title: 'Month' },
  'week.toggleDisplayOptions': {
    host: 'window',
    title: 'Calendar Display Options…',
  },
};

export function isCommandId(value: unknown): value is CommandId {
  return typeof value === 'string' && Object.hasOwn(COMMANDS, value);
}
