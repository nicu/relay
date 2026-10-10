// The command catalog: every action the app can perform, by name.
//
// Anything can run a command: a click, a shortcut, a menu item, the tray, an
// MCP tool, another command. Triggers only know the id; the handler lives in
// one feature module. See docs/commands.md.

import type { WeekDisplay } from './calendar';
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
  /** Changes some of the Week page's display options. */
  'week.setDisplay': Spec<{ change: Partial<WeekDisplay> }>;

  // Window UI
  'view.toggleSidebar': Spec;
  'view.toggleInspector': Spec;
  'view.focusSearch': Spec;
  'nav.back': Spec;
  'nav.forward': Spec;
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

  'jira.createToken': { host: 'main', title: 'Create API Token…' },
  'jira.enterToken': { host: 'main', title: 'Enter API Token…' },
  'jira.connectWithToken': { host: 'main', title: 'Connect' },
  'jira.backToStart': { host: 'main', title: 'Back' },
  'jira.disconnect': { host: 'main', title: 'Disconnect from Jira' },

  'issue.openInBrowser': { host: 'main', title: 'Open in Jira' },
  'issues.refresh': { host: 'main', title: 'Refresh' },
  'issues.setDisplay': { host: 'main', title: 'Display Options' },
  'issues.resetDisplay': { host: 'main', title: 'Reset Display Options' },
  'issues.setDefaultDisplay': {
    host: 'main',
    title: 'Set Display Options as Default',
  },
  'week.setDisplay': { host: 'main', title: 'Calendar Display Options' },

  'view.toggleSidebar': { host: 'window', title: 'Toggle Sidebar' },
  'view.toggleInspector': { host: 'window', title: 'Toggle Right Panel' },
  'view.focusSearch': { host: 'window', title: 'Search or Run Command' },
  'nav.back': { host: 'window', title: 'Back' },
  'nav.forward': { host: 'window', title: 'Forward' },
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
