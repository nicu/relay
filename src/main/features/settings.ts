import { app, shell } from 'electron';
import { normalizeWeekDisplay } from '../../shared/calendar';
import { normalizeInboxDisplay } from '../../shared/data/inbox';
import { topics, type Topic } from '../../shared/data/topics';
import { COMMANDS } from '../../shared/commands';
import { BUILT_IN_DISPLAY, normalizeDisplay } from '../../shared/issue-display';
import {
  CLEAR_DATA,
  DEFAULT_PREFERENCES,
  normalizePreferences,
  type Preferences,
} from '../../shared/settings';
import type { AppContext } from '../core/context';
import type { AttachmentsFeature } from './attachments';
import type { InboxFeature } from './inbox';
import type { McpFeature } from './mcp';
import type { IssueData } from './issues';

/**
 * Started by the login item (macOS): open no window until the Dock icon is
 * clicked. Elsewhere there is no tray yet, so the window always opens.
 */
export const openedAtLogin = () =>
  process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin;

export interface SettingsFeature {
  /**
   * Registers the commands that act on local data (clear data, remove all
   * data), once the data features exist. The preferences store is defined
   * before them, since they read it at startup.
   */
  attachData(deps: {
    data: IssueData;
    inbox: InboxFeature;
    mcp: McpFeature;
    attachments: AttachmentsFeature;
  }): void;
}

/**
 * Normalised preferences, minus shortcut overrides for commands that no
 * longer exist. Checked here, not in shared/settings.ts, which the command
 * catalog imports.
 */
const normalize = (value: unknown): Preferences => {
  const prefs = normalizePreferences(value);
  const shortcuts = Object.fromEntries(
    Object.entries(prefs.shortcuts).filter(([id]) =>
      Object.hasOwn(COMMANDS, id),
    ),
  );
  return { ...prefs, shortcuts };
};

/**
 * Settings (docs/settings.md): the `app.preferences` store and the
 * `settings.*` commands. Each preference is applied by the feature it
 * concerns, which subscribes to the store; only the login item lives here.
 */
export function registerSettings(
  context: AppContext,
  options: { dbFile: string },
): SettingsFeature {
  const { commands, stores, settings } = context;

  stores.define('app.preferences', normalize(settings.get('app.preferences')));
  const save = (prefs: Preferences) => {
    settings.set('app.preferences', prefs);
    stores.set('app.preferences', prefs);
  };

  // Open at login (in the background on macOS, see `openedAtLogin`). Only
  // packaged builds apply it, so a dev run never registers the bare
  // Electron binary.

  const applyLoginItem = (openAtLogin: boolean) => {
    if (process.platform === 'linux') return;
    app.setLoginItemSettings({ openAtLogin });
  };
  let openAtLogin = stores.get('app.preferences').openAtLogin;
  if (
    app.isPackaged &&
    app.getLoginItemSettings().openAtLogin !== openAtLogin
  ) {
    applyLoginItem(openAtLogin);
  }
  stores.subscribe((id) => {
    if (id !== 'app.preferences') return;
    const next = stores.get('app.preferences').openAtLogin;
    if (next === openAtLogin) return;
    openAtLogin = next;
    if (app.isPackaged) applyLoginItem(next);
  });

  commands.handle('settings.set', ({ key, value }) => {
    // Merged against the current value so quick changes never overwrite each other.
    save(normalize({ ...stores.get('app.preferences'), [key]: value }));
  });

  commands.handle('settings.reset', async () => {
    save(DEFAULT_PREFERENCES);
    await commands.run('app.setTheme', { theme: 'system' });
  });

  commands.handle('settings.showDatabase', () => {
    shell.showItemInFolder(options.dbFile);
  });

  commands.handle('settings.showLogs', async () => {
    const error = await shell.openPath(app.getPath('logs'));
    if (error) throw new Error(error);
  });

  // Auto-update doesn't exist yet; its row is "Coming soon".
  commands.handle('settings.checkForUpdates', () => undefined);

  return {
    attachData({ data, inbox, mcp, attachments }) {
      const { sync } = data;

      // The modal's live values follow what they're computed from.
      sync.relate((topic: Topic) =>
        topic === topics.inbox() ||
        topic === topics.rules() ||
        topic.startsWith('list:')
          ? [topics.settings()]
          : [],
      );

      // Clear data: only what the user ticked. Rules, settings, the Jira
      // connection and MCP clients are never touched here.
      commands.handle('settings.clearData', async ({ targets }) => {
        const known = new Set(CLEAR_DATA.map((choice) => choice.id));
        const what = new Set(
          (Array.isArray(targets) ? targets : []).filter((t) => known.has(t)),
        );
        if (what.size === 0) return;
        const touched = new Set<Topic>([
          ...sync.topics(),
          ...sync.status().map((status) => status.topic),
          topics.inbox(),
          topics.rules(),
          topics.statuses(),
          topics.search(),
          topics.notifications(),
          topics.settings(),
        ]);

        if (what.has('issues')) {
          data.issues.clear({ keepSearched: !what.has('searched') });
          inbox.statuses.clear();
        } else if (what.has('searched')) {
          data.issues.replaceList('searched', []);
        }
        if (what.has('details')) data.issueDetails.clear();
        if (what.has('attachments')) attachments.clearAll();
        if (what.has('worklogs')) data.worklogs.clear();
        if (what.has('seen')) data.issues.clearSeen();
        if (what.has('needsMe')) {
          // Events (and their rule decisions), read/done/snooze marks and
          // state rules' items: Needs me is rebuilt from Jira.
          inbox.inbox.clear();
          inbox.rules.clearMatches();
        } else if (what.has('activity')) {
          // Open items keep their events: Needs me doesn't expire.
          inbox.forgetClosedEvents();
        }
        if (what.has('history')) {
          inbox.rules.prune(Infinity);
          inbox.notifications.clear();
        }

        // Jira copies download again; the rebuild doesn't notify again.
        const jira = CLEAR_DATA.some(
          (choice) => choice.kind === 'jira' && what.has(choice.id),
        );
        if (jira || what.has('needsMe')) {
          data.syncState.clear();
          sync.reset();
          inbox.syncQuietly();
        }
        sync.changed([...touched]);
        if (jira || what.has('needsMe')) {
          await sync.refreshAll({ force: true });
        }
      });

      commands.handle('settings.removeAllData', async () => {
        // Disconnecting clears the Jira data, sync state and history.
        await commands.run('jira.disconnect', undefined);
        inbox.rules.replaceAll([]);
        inbox.notifications.clear();
        // MCP clients and their tokens go too (disconnecting alone keeps them).
        mcp.removeAllClients();
        settings.clear();
        // Back to a fresh install: the built-in rules, every store's default.
        inbox.rulesService.ensureBuiltIns();
        stores.set('app.preferences', DEFAULT_PREFERENCES);
        stores.set('app.theme', 'system');
        stores.set('issues.display', {
          defaults: normalizeDisplay(BUILT_IN_DISPLAY),
          views: {},
        });
        stores.set('week.display', normalizeWeekDisplay(undefined));
        stores.set('inbox.display', normalizeInboxDisplay(undefined));
        sync.changed([
          topics.rules(),
          topics.notifications(),
          topics.settings(),
        ]);
        // Deleted rows linger in the WAL and free pages until these run; both
        // must run outside a transaction.
        context.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
        context.db.exec('VACUUM');
      });
    },
  };
}
