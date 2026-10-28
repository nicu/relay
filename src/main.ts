import { app, net } from 'electron';
import { statSync } from 'node:fs';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { registerBusIpc } from './main/core/bus-ipc';
import { CommandBus } from './main/core/commands';
import { createDevLog } from './main/core/dev-log';
import type { AppContext } from './main/core/context';
import { StoreHub } from './main/core/stores';
import { openAccounts, ownerKey } from './main/accounts';
import { openDatabase } from './main/db/database';
import { clearDataSizes } from './main/db/storage';
import { createSettings } from './main/db/settings';
import { registerAppFeature } from './main/features/app';
import { registerAppIcon } from './main/features/app-icon';
import {
  registerAttachments,
  registerImageSchemes,
} from './main/features/attachments';
import { registerAvatars } from './main/features/avatars';
import { registerInbox } from './main/features/inbox';
import { registerIssues } from './main/features/issues';
import { createQueries, type Queries } from './main/data/queries';
import { createRecipeQueries } from './main/data/recipe-queries';
import { createConversationQueries } from './main/data/conversation-queries';
import { createFieldQueries } from './main/data/field-queries';
import { createFieldSuggestionQueries } from './main/data/field-suggestion-queries';
import { createActivityQueries } from './main/data/activity-queries';
import { createWorklogDraftRepository } from './main/db/worklog-drafts';
import { keepWindow } from './shared/settings';
import { registerDataIpc } from './main/ipc/data';
import { registerJiraConnection } from './main/features/jira-connection';
import { registerMcp } from './main/features/mcp';
import { registerOffline } from './main/features/offline';
import { registerOutbox } from './main/features/outbox';
import { createPendingFiles } from './main/sync/pending-files';
import { registerRules } from './main/features/rules';
import { openedAtLogin, registerSettings } from './main/features/settings';
import { registerTabs } from './main/features/tabs';
import { registerFilters } from './main/features/filters';
import { registerUndo } from './main/features/undo';
import { registerCalendarFeed } from './main/features/calendar-feed';
import { registerUpdates } from './main/features/updates';
import { registerSpotlight } from './main/features/spotlight';
import { registerWeek } from './main/features/week';
import { registerActivity } from './main/features/activity';
import { registerMail } from './main/features/mail';
import { registerAnalysis } from './main/features/analysis';
import { registerMailAnalysis } from './main/features/mail-analysis';
import { createMailFactsQueries } from './main/data/mail-facts';
import { createAnalyzerQueries } from './main/data/analyzer-queries';
import { createMailQueries } from './main/data/mail-queries';
import { modelQueries } from './main/data/model-queries';
import { registerDevLogs } from './main/features/dev-logs';
import { installAppMenu } from './main/menu';
import { APP_NAME } from './main/app-name';
import { BRIDGE_FLAG, runMcpBridge } from './main/mcp/bridge';
import { createMcpToolset } from './main/mcp/tools';
import { createSecrets } from './main/secrets';
import { registerAssistant } from './main/features/assistant';
import { APP_SCHEME_PRIVILEGES, serveAppBundle } from './main/windows/app-url';
import { registerWindowIpc } from './main/windows/ipc';
import { restrictPermissions } from './main/windows/permissions';
import { WindowManager } from './main/windows/manager';

// `Relay --mcp-bridge`: the MCP stdio bridge for Claude Desktop
// (docs/mcp-server.md). Packaged builds disable the RunAsNode fuse, so the
// bridge runs inside the app binary instead of under ELECTRON_RUN_AS_NODE. It
// opens no window, takes no lock and touches no data: it proxies stdin to the
// running app's HTTP endpoint and exits when stdin closes.
if (process.argv.includes(BRIDGE_FLAG)) {
  app.setName(APP_NAME);
  app.dock?.hide();
  runMcpBridge({
    userData: app.getPath('userData'),
    token: process.env.RELAY_MCP_TOKEN,
    exit: (code) => app.exit(code),
  });
} else {
  startApp();
}

function startApp() {
  // Handle creating/removing shortcuts on Windows when installing/uninstalling.
  if (started) {
    app.quit();
  }

  // The terminal that started the app may be gone (closed, or the dev
  // server stopped): a log line written to it then fails with EPIPE, which
  // isn't the app's problem.
  for (const stream of [process.stdout, process.stderr]) {
    stream.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EPIPE') throw error;
    });
  }

  // Set before the menu is built: "About / Hide / Quit Relay" read it.
  app.setName(APP_NAME);

  // One app at a time (the MCP bridge above never gets here): a second launch
  // quits and the running one comes forward ('second-instance' below).
  if (!app.requestSingleInstanceLock()) {
    app.quit();
    return;
  }

  // Custom schemes must be declared before the app is ready, in one call:
  // the renderer bundle's (windows/app-url.ts) and the images'.
  registerImageSchemes([APP_SCHEME_PRIVILEGES]);

  // Packaged builds get their icon from the bundle (forge.config.mts); in dev the
  // Electron binary's own icon would show, so point it at ours.
  const devIcon = app.isPackaged
    ? undefined
    : path.join(app.getAppPath(), 'assets/icons/icon.png');

  app.whenReady().then(() => {
    restrictPermissions();
    serveAppBundle();
    // The macOS variant carries the Dock's standard padding; the plain icon would look oversized.
    if (devIcon) {
      app.dock?.setIcon(
        path.join(app.getAppPath(), 'assets/icons/icon-macos.png'),
      );
    }

    // The open account's folder (src/main/accounts.ts): its database and
    // images. Data stored before accounts existed belongs to whoever its
    // settings say signed in.
    const accounts = openAccounts(app.getPath('userData'));
    const dbFile = accounts.dbFile;
    const db = openDatabase(dbFile);
    const settings = createSettings(db);
    const owner = {
      site: settings.get('jira.site'),
      account: settings.get('jira.account'),
    };
    if (owner.site && owner.account) {
      accounts.claim(ownerKey(owner.site.url, owner.account.id));
    }
    const stores = new StoreHub();
    const context: AppContext = {
      commands: new CommandBus(),
      stores,
      log: createDevLog(stores, !app.isPackaged),
      windows: new WindowManager({
        preloadPath: path.join(__dirname, 'preload.cjs'),
        icon: devIcon,
        openLink: (url, from) =>
          void context.commands.run('app.openExternal', { url }, from),
      }),
      db,
      settings,
      secrets: createSecrets(),
      accounts,
      // Dev: the bridge script under the plain Electron binary (its RunAsNode
      // fuse is on). Packaged: the app binary itself, with BRIDGE_FLAG.
      mcpBridge: () =>
        app.isPackaged
          ? { command: process.execPath, args: [BRIDGE_FLAG] }
          : {
              command: process.execPath,
              args: [path.join(__dirname, 'mcp-bridge.cjs')],
              // The dev Electron binary still honours this; packaged ones
              // are fused and run `--mcp-bridge` instead.
              env: { ELECTRON_RUN_AS_NODE: '1' },
            },
    };

    // Feature modules register their commands and stores. Add new ones here.
    registerAppFeature(context);
    registerDevLogs(context);
    // Before the features that read the preferences at startup.
    const preferences = registerSettings(context, { dbFile });
    registerAppIcon(context);
    const jira = registerJiraConnection(context);
    const data = registerIssues(context, jira);
    // Files added in the app, on disk until Jira has them.
    const pendingFiles = createPendingFiles(
      path.join(accounts.dataDir, 'attachments'),
    );
    const attachments = registerAttachments(context, {
      jira,
      issueDetails: data.issueDetails,
      changed: (changed) => data.sync.changed(changed),
      pendingFiles,
    });
    const avatars = registerAvatars(context);
    registerOffline(context, { jira, data, attachments, avatars });
    const outbox = registerOutbox(context, jira, data, pendingFiles);
    // Before the rules and drafts, which read its days off.
    registerCalendarFeed(context);
    registerUpdates(context);
    // The analyzer's vocabulary and cache (docs/plans/text-analysis.md):
    // comments are read at ingest, before the rules see them.
    const analysis = registerAnalysis(context, data);
    const inbox = registerInbox(
      context,
      jira,
      data,
      outbox,
      pendingFiles,
      analysis,
    );
    registerRules(context, jira, data, inbox);
    registerWeek(context);
    registerSpotlight(context);
    const activity = registerActivity(context, jira, data);
    // Mail beside Jira (docs/plans/email.md); intake reads the rules.
    const mail = registerMail(context, {
      rules: inbox.rules,
      sync: data.sync,
    });
    // Each message read: analysed, linked, decided by the message rules.
    registerMailAnalysis(context, {
      mail,
      analysis,
      inbox,
      sync: data.sync,
    });
    const undo = registerUndo(context, data.sync);
    const tabs = registerTabs(context, data, undo.record);
    registerFilters(context, undo.record);
    const coreQueries = createQueries({
      ...data,
      outbox,
      inbox: inbox.current,
      inboxEvents: inbox.inbox,
      rules: inbox.rules,
      rulesService: inbox.rulesService,
      statuses: inbox.statuses,
      notifications: inbox.notifications,
      customFields: data.customFields,
      keepFor: () => keepWindow(context.stores.get('app.preferences')),
      about: {
        version: app.getVersion(),
        // No build stamp yet: the main bundle's own file time stands in.
        buildDate: statSync(__filename).mtime.toISOString(),
        dbFile,
      },
      attachmentCache: attachments.cacheStats,
      clearSizes: () =>
        clearDataSizes(
          db,
          attachments.cacheStats().bytes + avatars.cacheStats().bytes,
        ),
    });
    // The Assistant's reads (docs/assistant.md), from their own files.
    const queries: Queries = {
      ...coreQueries,
      ...createRecipeQueries({ db }),
      ...createConversationQueries({ db, queries: () => queries }),
      ...createFieldQueries({ data, outbox }),
      ...createFieldSuggestionQueries({ db }),
      ...createActivityQueries({
        activity: activity.activity,
        issues: data.issues,
        worklogs: data.worklogs,
        syncState: data.syncState,
        repositories: () => context.stores.get('app.preferences').repositories,
        projects: () => context.stores.get('jira.projects'),
        drafts: createWorklogDraftRepository(db),
        preferences: () => context.stores.get('app.preferences'),
      }),
      ...createMailQueries({ mail: mail.repository, rules: inbox.rules }),
      ...createMailFactsQueries({ mail: mail.repository }),
      ...createAnalyzerQueries({
        analysis,
        enabled: context.stores.get('dev.logs').enabled,
      }),
    };
    registerDataIpc(queries, inbox.mutations, data.sync, undo.record);
    // What a model may read: no mail's words, only its facts.
    const forModels = modelQueries(queries);
    const mcpTools = createMcpToolset({
      queries: forModels,
      mutations: inbox.mutations,
      commands: context.commands,
      stores: context.stores,
      sync: data.sync,
      requests: inbox.requests,
      online: () => net.isOnline(),
    });
    registerAssistant(context, {
      queries: forModels,
      mutations: inbox.mutations,
      record: undo.record,
      changed: (changed) => data.sync.changed(changed),
      mcpTools,
    });
    const mcp = registerMcp(context, {
      toolset: mcpTools,
      requests: inbox.requests,
      changed: (changed) => data.sync.changed(changed),
    });
    preferences.attachData({ data, inbox, mcp, attachments, avatars, tabs });

    registerBusIpc(context.commands, context.stores);
    registerWindowIpc((contents) => context.windows.frameInfo(contents));
    installAppMenu(context, { develop: !app.isPackaged });

    const openStartWindow = () => {
      const connected =
        context.stores.get('jira.connection').status === 'connected';
      context.windows.open(connected ? 'main' : 'setup');
    };
    // Opened at login while connected: stay in the background (the Dock icon
    // opens a window).
    const connected =
      context.stores.get('jira.connection').status === 'connected';
    if (!connected || !openedAtLogin()) openStartWindow();

    // On macOS, re-open a window when the Dock icon is clicked and none are
    // open (the hidden spotlight doesn't count).
    app.on('activate', () => {
      if (!context.windows.get('main') && !context.windows.get('setup'))
        openStartWindow();
    });
    // Launched again: show this one's window instead.
    app.on('second-instance', () => openStartWindow());
  });

  // Quit when all windows are closed, except on macOS. There, it's common
  // for applications and their menu bar to stay active until the user quits
  // explicitly with Cmd + Q.
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
