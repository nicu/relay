import { app } from 'electron';
import { existsSync, rmSync } from 'node:fs';
import path from 'node:path';
import started from 'electron-squirrel-startup';
import { registerBusIpc } from './main/core/bus-ipc';
import { leaveBehind } from './main/windows/left-behind';
import { CommandBus } from './main/core/commands';
import { StoreHub } from './main/core/stores';
import { openAccounts } from './main/accounts';
import { liveContext, openAccount, type AppBase } from './main/account/open';
import { registerAccounts } from './main/features/accounts';
import { registerMcpServer } from './main/features/mcp';
import { demoAccountCount, seedAcmeAccount } from './main/demo/accounts';
import { openAppDatabase } from './main/db/app-database';
import { appScope } from './main/account/scope';
import { registerImageSchemes } from './main/features/attachments';
import { openedAtLogin } from './main/features/settings';
import { registerUpdates } from './main/features/updates';
import { registerSpotlight } from './main/features/spotlight';
import { installAppMenu } from './main/menu';
import { APP_NAME } from './main/app-name';
import { BRIDGE_FLAG, runMcpBridge } from './main/mcp/bridge';
import {
  BROWSER_HOST_FLAG,
  browserSocketPath,
  runBrowserHost,
} from './main/browser/host';
import { registerBrowser } from './main/features/browser';
import { createCaptureHub } from './main/browser/capture-hub';
import { seedCaptures } from './main/demo/captures';
import { createSecrets, moveSharedSecrets } from './main/secrets';
import {
  DEMO_CLOCK,
  DEMO_DIR,
  DEMO_FRAME,
  demoSecrets,
  prepareDemo,
} from './main/demo';
import { systemOutbound } from './main/outbound/system';
import { APP_SCHEME_PRIVILEGES, serveAppBundle } from './main/windows/app-url';
import { registerWindowIpc } from './main/windows/ipc';
import { hardenEveryContents } from './main/windows/harden';
import { WindowManager } from './main/windows/manager';
import { readDesktopCaptions } from './main/windows/frame';
import { registerBuiltinModels } from './main/assistant/builtin-models';
import { errorMessage } from './shared/errors';
import { errorRefs } from './main/errors/log';

// `Relay --mcp-bridge`: the MCP stdio bridge for Claude Desktop
// (docs/mcp-server.md). Packaged builds disable the RunAsNode fuse, so the
// bridge runs inside the app binary instead of under ELECTRON_RUN_AS_NODE. It
// opens no window, takes no lock and touches no data: it proxies stdin to the
// running app's HTTP endpoint and exits when stdin closes.
// `Relay --browser-host`: the browser extension's native host, which Chrome
// starts (docs/plans/browser-bridge.md). Like the MCP bridge, it opens no
// window and touches no data: it pipes the extension to the running app's
// socket and exits when Chrome closes stdin.
if (process.argv.includes(BROWSER_HOST_FLAG)) {
  app.setName(APP_NAME);
  prepareDemo();
  app.dock?.hide();
  runBrowserHost({
    socketPath: browserSocketPath(app.getPath('userData')),
    exit: (code) => app.exit(code),
  });
} else if (process.argv.includes(BRIDGE_FLAG)) {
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

  app.whenReady().then(async () => {
    // Every window and view, kept on the app's pages; the links they try to
    // leave by go to `app.openExternal` (no window opens before `context`).
    hardenEveryContents(
      (url, from) => void base.commands.run('app.openExternal', { url }, from),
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
    const commands = new CommandBus();
    const stores = new StoreHub();
    const secrets = DEMO_DIR ? demoSecrets() : createSecrets();
    const scope = appScope();
    // Dev: the bridge script under the plain Electron binary (its RunAsNode
    // fuse is on). Packaged: the app binary itself, with BRIDGE_FLAG.
    const mcpBridge = () =>
      app.isPackaged
        ? { command: process.execPath, args: [BRIDGE_FLAG] }
        : {
            command: process.execPath,
            args: [path.join(__dirname, 'mcp-bridge.cjs')],
            // The dev Electron binary still honours this; packaged ones
            // are fused and run `--mcp-bridge` instead.
            env: { ELECTRON_RUN_AS_NODE: '1' },
          };
    // The MCP server is the app's: each open account attaches its tools.
    const mcp = registerMcpServer({
      commands,
      stores,
      secrets,
      accounts,
      db: appData.db,
      mcpBridge,
      scope,
    });
    // GNOME's button side, read before the first window draws its frame.
    await readDesktopCaptions();
    const base: AppBase = {
      commands,
      stores,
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
        panelTone: () => base.stores.get('app.preferences')?.panelTone,
        // Demo mode (e2e, guide shots) opens at the default size.
        ...(DEMO_DIR
          ? {}
          : {
              placement: {
                get: () => appData.settings.get('app.windowPlacement'),
                set: (placement) =>
                  appData.settings.set('app.windowPlacement', placement),
              },
            }),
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
      // The app's own: it never closes.
      scope,
      secrets,
      accounts,
      outbound: systemOutbound(DEMO_DIR !== null),
      mcp,
      mcpBridge,
      // The browser bridge's captures (docs/plans/browser-bridge.md): the
      // app's folder, whichever account shows.
      captures: createCaptureHub(
        path.join(app.getPath('userData'), 'captures'),
      ),
    };
    // The demo's captures, one of each kind, in its own folder.
    if (DEMO_DIR) seedCaptures(base.captures);
    // The open account and every feature on its data; another one opens in
    // its place on a switch (docs/plans/multi-account.md › Switching).
    let account = openAccount(base);
    // The Assistant keys and calendar feed every account shared before:
    // each account's now (secrets.ts), the shared copy gone.
    moveSharedSecrets(
      secrets,
      base.accounts.list().map((entry) => entry.key),
    );
    if (DEMO_DIR && demoAccountCount() === 2)
      seedAcmeAccount(base.accounts, base.secrets);
    // The app's own features read the open account's database, settings and
    // error log through this, whichever account that is now.
    const context = liveContext(base, () => account);
    const { windows } = base;

    const connectedNow = () =>
      base.stores.get('jira.connection').status === 'connected';
    const openStartWindow = () =>
      windows.open(connectedNow() ? 'main' : 'setup');

    // Adding an account: the one to go back to if its sign-in is closed.
    let returnTo: string | null = null;
    // The account asked for; if it can't open (a damaged database, a
    // feature failing to start), the one shown before, else an empty folder
    // to sign in on, so the app is never left with none.
    const openFirst = (owners: (string | null)[]) => {
      let failure: unknown;
      for (const owner of owners) {
        try {
          base.accounts.show(owner);
          return { opened: openAccount(base), owner };
        } catch (error) {
          console.error('[accounts] could not open', owner, error);
          failure ??= error;
        }
      }
      throw failure;
    };
    const reopen = (owner: string | null, previous: string | null = null) => {
      const tried = [...new Set([owner, previous, null])];
      const { opened, owner: shown } = openFirst(tried);
      account = opened;
      if (shown !== owner) {
        account.errors.record({
          source: 'auth',
          command: 'switch account',
          message: `That account couldn’t open, so Relay shows ${shown ? 'the one before' : 'sign-in'} instead.`,
          ref: errorRefs.accountOpen,
        });
      }
      // Every page starts again on the account now open: its stores, its
      // data, its tabs.
      for (const kind of ['main', 'setup', 'spotlight'] as const) {
        const shown = windows.get(kind);
        if (shown && !shown.isDestroyed()) shown.webContents.reload();
      }
      if (connectedNow()) {
        returnTo = null;
        windows.open('main');
        windows.close('setup');
        return;
      }
      windows.open('setup');
      windows.close('main');
      // Closing an account's sign-in while adding it goes back.
      windows.get('setup')?.once('closed', () => {
        const back = returnTo;
        if (back && base.accounts.shown() === null) {
          returnTo = null;
          switchTo(back);
        }
      });
    };
    // Until they reload on the next account, the windows' pages act on
    // nothing (windows/left-behind.ts).
    const leaveWindowsBehind = () => {
      for (const kind of ['main', 'setup', 'spotlight'] as const) {
        const shown = windows.get(kind);
        if (shown && !shown.isDestroyed()) leaveBehind(shown.webContents);
      }
    };
    // One change of account at a time: one asked while another runs waits
    // for it, and a failed one doesn't stop the next.
    let switching: Promise<void> = Promise.resolve();
    const queued = (run: () => Promise<void>) => {
      switching = switching.then(run).catch((error) => {
        console.error('[accounts] switch failed', error);
      });
      return switching;
    };
    const switchTo = (owner: string | null) =>
      queued(async () => {
        settleSwitch();
        // Asked twice (Switch Now while sending ends too): once is enough.
        if (owner !== null && owner === base.accounts.shown()) return;
        const previous = base.accounts.shown();
        leaveWindowsBehind();
        account.close();
        reopen(owner, previous);
      });
    // The switch asked about or sending, if any (features/accounts.ts).
    let settleSwitch = () => {};
    ({ settle: settleSwitch } = registerAccounts(context, {
      // Deferred: the command that asked runs in the account closing.
      switchTo: (owner) => setImmediate(() => switchTo(owner)),
      add: () =>
        setImmediate(() => {
          returnTo = base.accounts.shown() ?? returnTo;
          switchTo(null);
        }),
      // Remove all data: its folder goes once nothing holds it open.
      removeShown: () =>
        void queued(async () => {
          leaveWindowsBehind();
          account.close();
          let failure: unknown = null;
          try {
            base.accounts.removeCurrent();
          } catch (error) {
            // A file still held open: what's left stays, and an account
            // opens all the same.
            failure = error;
            console.error('[accounts] data not all removed', error);
          }
          const next = base.accounts.list().find((entry) => entry.signedIn);
          reopen(next?.key ?? null);
          if (failure)
            account.errors.record({
              source: 'auth',
              command: 'remove all data',
              message: `Some of that account’s data couldn’t be removed: ${errorMessage(failure)}`,
              ref: errorRefs.accountRemove,
            });
        }),
    }));
    // What is the app's alone, whichever account is open.
    registerUpdates(context);
    registerSpotlight(context);
    // The browser extension's bridge: the app's, whichever account shows.
    registerBrowser(context, {
      userData: app.getPath('userData'),
      // Dev: the host script under the plain Electron binary. Packaged: the
      // app binary itself, with BROWSER_HOST_FLAG.
      host: app.isPackaged
        ? { command: process.execPath, args: [BROWSER_HOST_FLAG] }
        : {
            command: process.execPath,
            args: [path.join(__dirname, 'browser-host.cjs')],
            env: { ELECTRON_RUN_AS_NODE: '1' },
          },
    });
    // The Built-in models are files on this computer, one set for every
    // account: their store lasts across switches, so an account opening
    // never reads them as gone.
    registerBuiltinModels(context);

    registerBusIpc(base.commands, base.stores);
    registerWindowIpc((contents) => ({
      ...windows.frameInfo(contents),
      // The demo's clock: the window follows main's (renderer/demoClock.ts).
      ...(DEMO_CLOCK && { demoNow: Date.now() }),
    }));
    installAppMenu(context, { develop: !app.isPackaged });

    // Opened at login while connected: stay in the background (the Dock icon
    // opens a window).
    if (!connectedNow() || !openedAtLogin()) openStartWindow();

    // On macOS, re-open a window when the Dock icon is clicked and none are
    // open (the hidden spotlight doesn't count).
    app.on('activate', () => {
      if (!windows.get('main') && !windows.get('setup')) openStartWindow();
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
