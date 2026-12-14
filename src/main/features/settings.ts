import { app, nativeTheme } from 'electron';
import { themeForBackground } from '../../shared/background';
import { topics, type Topic } from '../../shared/data/topics';
import { COMMANDS } from '../../shared/commands';
import {
  CLEAR_DATA,
  DEFAULT_PREFERENCES,
  mergePreferences,
  normalizePreferences,
  preferencesIn,
  withoutOnceAppWide,
  type Preferences,
} from '../../shared/settings';
import type { AppContext } from '../core/context';
import type { AttachmentsFeature } from './attachments';
import type { AvatarsFeature } from './avatars';
import type { InboxFeature } from './inbox';
import type { McpFeature } from './mcp';
import type { IssueData } from './issues';
import type { TabsFeature } from './tabs';
import type { JiraService } from './jira-connection';
import { deleteAccountSecrets } from '../secrets';
import { repositoriesOf } from '../db/repositories';
import { DEMO_DIR } from '../demo';
import { modulesAtFirstOpen } from '../../shared/modules';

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
    avatars: AvatarsFeature;
    tabs: TabsFeature;
    jira: JiraService;
  }): void;
  /**
   * Sets one preference as `settings.set` does: for a feature that changes
   * one as an undo step (days off from the Timesheet), so its apply and
   * revert are writes, not commands.
   */
  setPreference<K extends keyof Preferences>(
    key: K,
    value: Preferences[K],
  ): void;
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
  const { commands, stores, settings, appSettings, outbound } = context;

  // This account's own preferences; one stored before accounts kept their
  // own takes, of the whole set the database held then, what it stored
  // (no defaults filling the rest) and was this account's then: the look,
  // repositories and Assistant were the app's until they became each
  // account's, so they come from app.db (mergePreferences), as they are now.
  const own =
    settings.get('account.preferences') ??
    withoutOnceAppWide(
      preferencesIn('account', settings.get('app.preferences')),
    );
  const loaded = normalize(
    mergePreferences(appSettings.get('app.preferences'), own),
  );
  // "Where you left off" became the default after Inbox was: installs
  // that never recorded a place yet (never chose otherwise since) move to it.
  if (!settings.get('app.place') && loaded.openTo === 'inbox') {
    loaded.openTo = 'last';
  }
  // Feature modules (docs/modules.md), chosen once (`modulesAtFirstOpen`)
  // and stored at once, so the next launch, which has a place by then,
  // doesn't take a fresh install for an old one.
  const appStored = appSettings.get('app.preferences') as
    | Record<string, unknown>
    | undefined;
  const modulesChosen = !!appStored && Object.hasOwn(appStored, 'modules');
  if (!modulesChosen) {
    const before =
      appStored !== undefined ||
      settings.get('account.preferences') !== undefined ||
      settings.get('app.place') !== undefined;
    loaded.modules = modulesAtFirstOpen({ before, demo: !!DEMO_DIR });
  }
  stores.define('app.preferences', loaded);
  // Each preference where it's kept (PREFERENCE_SCOPE): the app's in
  // app.db, this account's in its database.
  const save = (prefs: Preferences) => {
    appSettings.set('app.preferences', {
      // What app.db held of those now each account's stays, as where an
      // account that has none of its own yet starts.
      ...preferencesIn('account', appSettings.get('app.preferences')),
      ...preferencesIn('app', prefs),
    });
    settings.set('account.preferences', preferencesIn('account', prefs));
    stores.set('app.preferences', prefs);
  };

  // Only the choice: the rest stays as stored, for the migrations that read it.
  if (!modulesChosen)
    appSettings.set('app.preferences', {
      ...appStored,
      modules: loaded.modules,
    });

  // Open at login (in the background on macOS, see `openedAtLogin`). Only
  // packaged builds apply it, so a dev run never registers the bare
  // Electron binary.

  const applyLoginItem = (openAtLogin: boolean) => {
    if (process.platform === 'linux') return;
    outbound.setOpenAtLogin(openAtLogin);
  };
  let openAtLogin = stores.get('app.preferences').openAtLogin;
  if (app.isPackaged && outbound.openAtLogin() !== openAtLogin) {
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

  commands.handle('settings.setBackground', async ({ mode, value }, origin) => {
    const key = mode === 'dark' ? 'darkBackground' : 'lightBackground';
    save(normalize({ ...stores.get('app.preferences'), [key]: value }));
    const theme = stores.get('app.theme');
    const systemMode = nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
    const next = themeForBackground(theme, mode, systemMode);
    if (next !== theme) {
      await commands.run('app.setTheme', { theme: next }, origin.window);
    }
  });

  commands.handle('issues.toggleThreadOrder', () =>
    save(
      normalize({
        ...stores.get('app.preferences'),
        threadOldestFirst: !stores.get('app.preferences').threadOldestFirst,
      }),
    ),
  );

  commands.handle('issues.toggleOwnWorklogs', () =>
    save(
      normalize({
        ...stores.get('app.preferences'),
        worklogsMineOnly: !stores.get('app.preferences').worklogsMineOnly,
      }),
    ),
  );

  commands.handle('timesheet.toggleAutoFit', () =>
    save(
      normalize({
        ...stores.get('app.preferences'),
        autoFitDrafts: !stores.get('app.preferences').autoFitDrafts,
      }),
    ),
  );

  commands.handle('settings.reset', async (_params, origin) => {
    // The features shown stay: a reset is about how they behave.
    save({
      ...DEFAULT_PREFERENCES,
      modules: stores.get('app.preferences').modules,
    });
    await commands.run('app.setTheme', { theme: 'system' }, origin.window);
  });

  commands.handle('settings.showDatabase', () => {
    outbound.showItemInFolder(options.dbFile);
  });

  commands.handle('settings.showLogs', async () => {
    const error = await outbound.openPath(app.getPath('logs'));
    if (error) throw new Error(error);
  });

  return {
    setPreference: (key, value) =>
      save(normalize({ ...stores.get('app.preferences'), [key]: value })),
    attachData({ data, inbox, mcp, attachments, avatars, tabs, jira }) {
      const { sync } = data;

      // The modal's live values follow what they're computed from: each
      // query names the tables it reads, read again when one is written.

      // Clear data: only what the user ticked. Settings, the Jira connection
      // and MCP clients are never touched here.
      commands.handle('settings.clearData', ({ targets }) =>
        clearData(Array.isArray(targets) ? targets : []),
      );
      // Jira's copies only: the user's own data stays.
      commands.handle('settings.downloadJiraAgain', () =>
        clearData(
          CLEAR_DATA.filter((choice) => choice.kind === 'jira').map(
            (choice) => choice.id,
          ),
        ),
      );
      async function clearData(targets: readonly string[]) {
        const known = new Set<string>(CLEAR_DATA.map((choice) => choice.id));
        const what = new Set(targets.filter((t) => known.has(t)));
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
          // Inbox never expires: its issues stay unless it's cleared too.
          data.issues.clear({
            keep: [
              // Changes not in Jira yet are the user's own: never cleared.
              'outbox' as const,
              ...(what.has('searched') ? [] : ['searched' as const]),
              ...(what.has('needsMe') ? [] : ['needs-me' as const]),
            ],
          });
          inbox.statuses.clear();
          // Older issues are read again from the newest.
          settings.delete('offline.olderBefore');
        } else if (what.has('searched')) {
          // Cleared means gone, however fresh.
          for (const key of data.issues.listKeys(['searched']))
            data.syncState.forget(topics.issue(key));
          data.issues.replaceList('searched', []);
        }
        if (what.has('searched')) {
          for (const searches of ['text:', 'jira:', 'key:'])
            data.cache.forgetPrefix(searches);
        }
        if (what.has('details')) data.issueDetails.clear();
        if (what.has('attachments')) {
          attachments.clearAll();
          avatars.clearAll();
        }
        if (what.has('worklogs')) data.worklogs.clear();
        if (what.has('seen')) data.issues.clearSeen();
        if (what.has('needsMe')) {
          // Events (and their rule decisions), read/done/snooze marks and
          // state rules' items: Inbox is rebuilt from Jira.
          inbox.inbox.clear();
          inbox.rules.clearMatches();
        } else if (what.has('activity')) {
          // Open items keep their events: Inbox doesn't expire.
          inbox.forgetClosedEvents();
        }
        if (what.has('kept')) {
          // The next read goes back the whole first window again.
          repositoriesOf(context.db).activity.clear();
          data.syncState.forget(topics.activity());
          touched.add(topics.activity());
        }
        if (what.has('drafts')) {
          repositoriesOf(context.db).worklogDrafts.clear();
          touched.add(topics.drafts());
        }
        if (what.has('history')) {
          inbox.rules.prune(Infinity);
          inbox.notifications.clear();
        }
        if (what.has('tabs')) tabs.clear();
        if (what.has('conversations')) {
          // Their turns stop as they go (`onConversationsRemoved`).
          const conversations = repositoriesOf(context.db).conversations;
          conversations.remove(conversations.all().map((c) => c.id));
          touched.add(topics.conversations());
        }
        if (what.has('triage')) {
          repositoriesOf(context.db).triage.clear();
          touched.add(topics.triage());
          touched.add(topics.list('triage'));
        }
        if (what.has('rules')) {
          // Back to the shipped set: built-ins return as new, the user's go.
          // Decisions already made stay; new events meet the defaults.
          inbox.rules.replaceAll([]);
          inbox.rulesService.ensureBuiltIns();
        }

        // Jira copies download again; the rebuild doesn't notify again.
        // Images and avatars come again as they're shown: no sync for them.
        const jira = CLEAR_DATA.some(
          (choice) =>
            choice.kind === 'jira' &&
            choice.id !== 'attachments' &&
            what.has(choice.id),
        );
        if (jira || what.has('needsMe')) {
          data.syncState.clear();
          data.cache.clear();
          sync.reset();
          inbox.syncQuietly();
        }
        if (jira || what.has('needsMe')) {
          await sync.refreshAll({ force: true });
        }
      }

      // This account's folder goes entirely (database, images); other
      // accounts' folders stay. The app relaunches as a fresh install.
      // The account's folder goes, and its registry entry; the app shows
      // another account signed in, else starts like a fresh install, in
      // place (docs/plans/multi-account.md › Signing in, out and away).
      commands.handle('settings.removeAllData', async (_params, origin) => {
        jira.signOut();
        // MCP clients' tokens live in the keychain, not the folder.
        mcp.removeClients();
        // So do its Assistant keys and calendar feed (secrets.ts).
        deleteAccountSecrets(context.secrets);
        // The read worker holds the database open: stopped and waited for,
        // since closing the account doesn't wait and Windows won't delete a
        // file a process still has open.
        await commands.run('reads.stop', undefined, origin.window);
        await commands.run('accounts.removeShown', undefined, origin.window);
      });
    },
  };
}
