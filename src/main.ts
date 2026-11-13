import { app } from 'electron';
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { registerBusIpc } from './main/core/bus-ipc';
import { CommandBus } from './main/core/commands';
import { StoreHub } from './main/core/stores';
import { openAccounts } from './main/accounts';
import { openAccount, type AppBase } from './main/account/open';
import { openAppDatabase } from './main/db/app-database';
import { registerImageSchemes } from './main/features/attachments';
import { openedAtLogin } from './main/features/settings';
import { registerUpdates } from './main/features/updates';
import { registerSpotlight } from './main/features/spotlight';
import { installAppMenu } from './main/menu';
import { APP_NAME } from './main/app-name';
import { BRIDGE_FLAG, runMcpBridge } from './main/mcp/bridge';
import { createSecrets } from './main/secrets';
import { DEMO_DIR, DEMO_FRAME, demoSecrets, prepareDemo } from './main/demo';
import { systemOutbound } from './main/outbound/system';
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
    // app.db: what is the app's whichever account is shown (the theme,
    // app-wide preferences; docs/plans/multi-account.md).
    const appData = openAppDatabase(app.getPath('userData'));
    const base: AppBase = {
      commands: new CommandBus(),
      stores: new StoreHub(),
      windows: new WindowManager({
        preloadPath: path.join(__dirname, 'preload.cjs'),
        icon: devIcon,
        framePreview: DEMO_FRAME,
        windowFrame: () => appData.settings.get('app.preferences')?.windowFrame,
        // A custom frame's colour, in either mode.
        frames: () => {
          const prefs = base.stores.get('app.preferences');
          return prefs?.customFrame
            ? { dark: prefs.frameBackground, light: prefs.frameBackground }
            : undefined;
        },
        backgrounds: () => {
          const prefs = base.stores.get('app.preferences');
          return (
            prefs && {
              dark: prefs.darkBackground,
              light: prefs.lightBackground,
            }
          );
        },
      }),
      appSettings: appData.settings,
      secrets: DEMO_DIR ? demoSecrets() : createSecrets(),
      accounts,
      outbound: systemOutbound(DEMO_DIR !== null),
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
    // The open account and every feature on its data.
    const context = openAccount(base);
    // What is the app's alone, whichever account is open.
    registerUpdates(context);
    registerSpotlight(context);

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
