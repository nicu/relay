import { app, BrowserWindow } from 'electron';
import { statSync } from 'node:fs';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { registerBusIpc } from './main/core/bus-ipc';
import { CommandBus } from './main/core/commands';
import type { AppContext } from './main/core/context';
import { StoreHub } from './main/core/stores';
import { openDatabase } from './main/db/database';
import { createSettings } from './main/db/settings';
import { registerAppFeature } from './main/features/app';
import { registerInbox } from './main/features/inbox';
import { registerIssues } from './main/features/issues';
import { createQueries } from './main/data/queries';
import { registerDataIpc } from './main/ipc/data';
import { registerJiraConnection } from './main/features/jira-connection';
import { registerRules } from './main/features/rules';
import { openedAtLogin, registerSettings } from './main/features/settings';
import { registerUndo } from './main/features/undo';
import { registerWeek } from './main/features/week';
import { installAppMenu } from './main/menu';
import { createSecrets } from './main/secrets';
import { registerWindowIpc } from './main/windows/ipc';
import { WindowManager } from './main/windows/manager';

// Handle creating/removing shortcuts on Windows when installing/uninstalling.
if (started) {
  app.quit();
}

// Set before the menu is built: "About / Hide / Quit JiraAssistant" read it.
app.setName('JiraAssistant');

// Packaged builds get their icon from the bundle (forge.config.mts); in dev the
// Electron binary's own icon would show, so point it at ours.
const devIcon = app.isPackaged
  ? undefined
  : path.join(app.getAppPath(), 'assets/icons/icon.png');

app.whenReady().then(() => {
  // The macOS variant carries the Dock's standard padding; the plain icon would look oversized.
  if (devIcon) {
    app.dock?.setIcon(
      path.join(app.getAppPath(), 'assets/icons/icon-macos.png'),
    );
  }

  const dbFile = path.join(app.getPath('userData'), 'jira-assistant.db');
  const db = openDatabase(dbFile);
  const context: AppContext = {
    commands: new CommandBus(),
    stores: new StoreHub(),
    windows: new WindowManager({
      preloadPath: path.join(__dirname, 'preload.cjs'),
      icon: devIcon,
    }),
    db,
    settings: createSettings(db),
    secrets: createSecrets(),
  };

  // Feature modules register their commands and stores. Add new ones here.
  registerAppFeature(context);
  // Before the features that read the preferences at startup.
  const preferences = registerSettings(context, { dbFile });
  const jira = registerJiraConnection(context);
  const data = registerIssues(context, jira);
  const inbox = registerInbox(context, jira, data);
  registerRules(context, jira, data, inbox);
  registerWeek(context);
  preferences.attachData({ data, inbox });
  const undo = registerUndo(context, data.sync);
  registerDataIpc(
    createQueries({
      ...data,
      inbox: inbox.current,
      inboxEvents: inbox.inbox,
      rules: inbox.rules,
      rulesService: inbox.rulesService,
      statuses: inbox.statuses,
      notifications: inbox.notifications,
      customFields: data.customFields,
      about: {
        version: app.getVersion(),
        // No build stamp yet: the main bundle's own file time stands in.
        buildDate: statSync(__filename).mtime.toISOString(),
        dbFile,
      },
    }),
    inbox.mutations,
    data.sync,
    undo.record,
  );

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

  // On macOS, re-open a window when the Dock icon is clicked and none are open.
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) openStartWindow();
  });
});

// Quit when all windows are closed, except on macOS. There, it's common
// for applications and their menu bar to stay active until the user quits
// explicitly with Cmd + Q.
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
