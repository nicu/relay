import { app, net } from 'electron';
import { existsSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { registerBusIpc } from './main/core/bus-ipc';
import { CommandBus } from './main/core/commands';
import type { AppContext } from './main/core/context';
import { StoreHub } from './main/core/stores';
import { openAccounts, ownerKey } from './main/accounts';
import { openDatabase } from './main/db/database';
import { clearDataSizes } from './main/db/storage';
import { createSettings } from './main/db/settings';
import { registerAppFeature } from './main/features/app';
import {
  registerAttachments,
  registerImageSchemes,
} from './main/features/attachments';
import { registerAvatars } from './main/features/avatars';
import { registerInbox } from './main/features/inbox';
import { registerIssues } from './main/features/issues';
import { createQueries, type Queries } from './main/data/queries';
import { createSkillQueries } from './main/data/skill-queries';
import { createConversationQueries } from './main/data/conversation-queries';
import { createFieldQueries } from './main/data/field-queries';
import { createMentionQueries } from './main/data/mention-queries';
import { createFieldSuggestionQueries } from './main/data/field-suggestion-queries';
import { createActivityQueries } from './main/data/activity-queries';
import { createErrorQueries } from './main/data/error-queries';
import { createChangeSetQueries } from './main/data/change-sets';
import { createMcpRequestQueries } from './main/data/mcp-mutations';
import { createWorklogDraftRepository } from './main/db/worklog-drafts';
import { keepWindow } from './shared/settings';
import { withFeedDaysOff } from './shared/calendar';
import { registerDataIpc } from './main/ipc/data';
import { createWrite } from './main/data/mutations';
import { registerWriteCommands } from './main/features/write-commands';
import { registerChangeSets } from './main/features/change-sets';
import { registerJiraConnection } from './main/features/jira-connection';
import { registerMcp } from './main/features/mcp';
import { registerPlugins } from './main/features/plugins';
import { registerOffline } from './main/features/offline';
import { registerLoadLog } from './main/features/load-log';
import { registerIndexing } from './main/features/indexing';
import { registerReadWorker } from './main/features/read-worker';
import { registerOutbox } from './main/features/outbox';
import { createPendingFiles } from './main/sync/pending-files';
import { registerRules } from './main/features/rules';
import { openedAtLogin, registerSettings } from './main/features/settings';
import { registerTabs } from './main/features/tabs';
import { registerFilters } from './main/features/filters';
import { registerProjects } from './main/features/projects';
import { registerSetup } from './main/features/setup';
import { registerUndo } from './main/features/undo';
import { registerCalendarFeed } from './main/features/calendar-feed';
import { registerUpdates } from './main/features/updates';
import { registerSpotlight } from './main/features/spotlight';
import { registerSearch } from './main/features/search';
import { registerWeek } from './main/features/week';
import { registerActivity } from './main/features/activity';
import { registerKnowledge } from './main/features/knowledge';
import { registerDocs } from './main/features/docs';
import { registerDecisions } from './main/features/decisions';
import { createDecisionQueries } from './main/data/decision-queries';
import { createSearchPageQueries } from './main/data/search-queries';
import { createDocQueries } from './main/data/doc-queries';
import { createDecisionRepository } from './main/db/decisions';
import { createDocRepository } from './main/db/docs';
import { createKnowledgeRepository } from './main/db/knowledge';
import { installAppMenu } from './main/menu';
import { APP_NAME } from './main/app-name';
import { BRIDGE_FLAG, runMcpBridge } from './main/mcp/bridge';
import { createMcpToolset } from './main/mcp/tools';
import { createSecrets } from './main/secrets';
import { createErrorLog } from './main/errors/log';
import { registerErrors } from './main/features/errors';
import {
  DEMO_DIR,
  DEMO_FRAME,
  DEMO_JIRA,
  demoSecrets,
  prepareDemo,
} from './main/demo';
import { seedDemo } from './main/demo/seed';
import { demoJiraText } from './main/demo/remote';
import { registerAgents } from './main/features/agents';
import { registerStandup } from './main/features/standup';
import { systemOutbound } from './main/outbound/system';
import { registerAssistant } from './main/features/assistant';
import { APP_SCHEME_PRIVILEGES, serveAppBundle } from './main/windows/app-url';
import { registerWindowIpc } from './main/windows/ipc';
import { hardenEveryContents } from './main/windows/harden';
import { WindowManager } from './main/windows/manager';

// `Relay --mcp-bridge`: the MCP stdio bridge for Claude Desktop
// (docs/mcp-server.md). Packaged builds disable the RunAsNode fuse, so the
// bridge runs inside the app binary instead of under ELECTRON_RUN_AS_NODE. It
// opens no window, takes no lock and touches no data: it proxies stdin to the
// running app's HTTP endpoint and exits when stdin closes.
if (process.argv.includes(BRIDGE_FLAG)) {
  app.setName(APP_NAME);
  // Demo mode: its own folder (and so its own lock), offline.
  prepareDemo();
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
  // Demo mode: its own folder (and so its own lock), offline.
  prepareDemo();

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
  // Electron binary's own icon would show, so point it at ours. A build run on
  // its own (e2e starts `.vite/build/main.cjs`) has no assets: keep Electron's.
  const devIcons = path.join(app.getAppPath(), 'assets/icons');
  const devIcon =
    !app.isPackaged && existsSync(path.join(devIcons, 'icon.png'))
      ? path.join(devIcons, 'icon.png')
      : undefined;

  app.whenReady().then(() => {
    // Every window and view, kept on the app's pages; the links they try to
    // leave by go to `app.openExternal` (no window opens before `context`).
    hardenEveryContents(
      (url, from) =>
        void context.commands.run('app.openExternal', { url }, from),
    );
    serveAppBundle();
    // The macOS variant carries the Dock's standard padding; the plain icon would look oversized.
    const dockIcon = path.join(devIcons, 'icon-macos.png');
    if (devIcon && existsSync(dockIcon)) app.dock?.setIcon(dockIcon);

    // The open account's folder (src/main/accounts.ts): its database and
    // images. Data stored before accounts existed belongs to whoever its
    // settings say signed in.
    const accounts = openAccounts(app.getPath('userData'));
    // The coloured app icon is gone; so is the image it kept.
    rmSync(path.join(app.getPath('userData'), 'app-icon'), {
      recursive: true,
      force: true,
    });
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
    const context: AppContext = {
      commands: new CommandBus(),
      stores: new StoreHub(),
      windows: new WindowManager({
        preloadPath: path.join(__dirname, 'preload.cjs'),
        icon: devIcon,
        framePreview: DEMO_FRAME,
        windowFrame: () => settings.get('app.preferences')?.windowFrame,
        // A custom frame's colour, in either mode.
        frames: () => {
          const prefs = context.stores.get('app.preferences');
          return prefs?.customFrame
            ? { dark: prefs.frameBackground, light: prefs.frameBackground }
            : undefined;
        },
        backgrounds: () => {
          const prefs = context.stores.get('app.preferences');
          return (
            prefs && {
              dark: prefs.darkBackground,
              light: prefs.lightBackground,
            }
          );
        },
      }),
      db,
      settings,
      secrets: DEMO_DIR ? demoSecrets() : createSecrets(),
      accounts,
      outbound: systemOutbound(DEMO_DIR !== null),
      errors: createErrorLog(db),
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

    if (DEMO_DIR) seedDemo(context, DEMO_DIR, DEMO_JIRA);
    // Feature modules register their commands and stores. Add new ones here.
    registerAppFeature(context);
    // Before the features that read the preferences at startup.
    const preferences = registerSettings(context, { dbFile });
    const jira = registerJiraConnection(context);
    const load = registerLoadLog(context);
    const data = registerIssues(
      context,
      jira,
      load.announced,
      // Offline, the demo's Search Jira finds its issues stored nowhere yet.
      DEMO_DIR && !DEMO_JIRA ? demoJiraText : undefined,
    );
    load.watch(data.sync);
    registerIndexing({
      sync: data.sync,
      search: data.search,
      mentions: data.mentions,
      errors: context.errors,
    });
    registerErrors(context, {
      changed: (changed) => data.sync.changed(changed),
    });
    // Files added in the app, on disk until Jira has them.
    const pendingFiles = createPendingFiles(
      path.join(accounts.dataDir, 'attachments'),
    );
    // Undo steps don't outlive the app: the bytes they kept go too.
    pendingFiles.sweepUndo();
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
    const inbox = registerInbox(context, jira, data, outbox, pendingFiles);
    registerRules(context, jira, data, inbox);
    registerWeek(context);
    registerSpotlight(context);
    registerSearch(context);
    const activity = registerActivity(context, jira, data);
    const knowledge = registerKnowledge(context, jira, data, dbFile);
    app.on('will-quit', () => knowledge.stop());
    const undo = registerUndo(context, data.sync);
    const tabs = registerTabs(context, data, undo.record);
    registerFilters(context, undo.record);
    registerSetup(context, registerProjects(context, jira, undo.record));
    const coreQueries = createQueries({
      ...data,
      outbox,
      inbox: inbox.shown,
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
      ...createSkillQueries({ db }),
      ...createConversationQueries({ db }),
      ...createFieldQueries({ data, outbox }),
      ...createFieldSuggestionQueries({ db }),
      // Answered by product knowledge's utility process.
      ...knowledge.queries,
      ...createMentionQueries({
        mentions: data.mentions,
        richTextFields: data.richTextFields,
        issueCode: (key) => knowledge.queries.knowledgeIssueCode({ key }),
      }),
      ...createErrorQueries({ errors: context.errors.repository }),
      ...createChangeSetQueries({ repo: inbox.changeSets }),
      // An epic's decision record (docs/plans/decision-record.md).
      ...createDecisionQueries({ decisions: createDecisionRepository(db) }),
      // The Search page's comments, docs and decisions.
      ...createSearchPageQueries({
        search: data.search,
        log: createKnowledgeRepository(db),
        decisions: createDecisionRepository(db),
      }),
      ...createMcpRequestQueries({
        requests: inbox.requests,
        rules: () => inbox.rules.list(),
      }),
      // Doc sources (docs/plans/doc-sources.md).
      ...createDocQueries({
        docs: createDocRepository(db),
        log: createKnowledgeRepository(db),
        details: (key) => coreQueries.issueDetails({ key }).data,
      }),
      ...createActivityQueries({
        activity: activity.activity,
        issues: data.issues,
        worklogs: data.worklogs,
        syncState: data.syncState,
        repositories: () => context.stores.get('app.preferences').repositories,
        projects: () => context.stores.get('jira.projects'),
        drafts: createWorklogDraftRepository(db),
        preferences: () => context.stores.get('app.preferences'),
        calendar: () =>
          withFeedDaysOff(
            context.stores.get('app.preferences'),
            context.stores.get('calendar.feed').daysOff,
          ),
        me: () => settings.get('jira.account')?.id ?? null,
      }),
    };
    const write = createWrite(inbox.mutations, undo.record, (touched) =>
      data.sync.changed(touched),
    );
    registerDataIpc(queries, write, data.sync, load.read);
    // The heavy reads, off main: windows ask the data process directly.
    registerReadWorker(context, {
      dbFile,
      sync: data.sync,
      took: load.readInWorker,
    });
    registerWriteCommands(
      context,
      write,
      queries,
      inbox.rules,
      (touched) => data.sync.changed(touched),
      outbox,
    );
    registerDocs(context, {
      write,
      queries,
      jira,
      changed: (touched) => data.sync.changed(touched),
    });
    registerDecisions(context, { write });
    const changeSets = registerChangeSets(context, {
      write,
      queries,
      repo: inbox.changeSets,
      changed: (touched) => data.sync.changed(touched),
    });
    registerPlugins(context, { queries, write });
    const mcpTools = createMcpToolset({
      queries,
      mutations: inbox.mutations,
      commands: context.commands,
      stores: context.stores,
      sync: data.sync,
      requests: inbox.requests,
      online: () => net.isOnline(),
    });
    registerAssistant(context, {
      queries,
      mutations: inbox.mutations,
      record: undo.record,
      changed: (changed) => data.sync.changed(changed),
      mcpTools,
      proposeChanges: changeSets.propose,
    });
    registerAgents(context, { queries });
    registerStandup(context, { queries });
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
