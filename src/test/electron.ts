// Electron, as much of it as main's features touch while an account is open,
// for `createTestApp` (src/test/app.ts): no window, no system, no network.
// What a feature hands the system goes through `context.outbound`, which
// demo mode records; this only keeps the calls around it from failing.
//
// `vi.mock('electron', () => import('../test/electron'))`.

import { EventEmitter } from 'node:events';
import { servePlugin } from '../main/plugins/serve';
import { FakeWorker } from './assistant-worker';

/** Whether main may reach the network, as `net.isOnline` says. */
export const connection = { online: false };

/** Where `app.getPath` points: the test app's folder. */
export const paths = { userData: '/nonexistent' };

/** What `ipcMain.handle` was given, by channel: the windows' doors. */
export const handlers = new Map<string, (...args: unknown[]) => unknown>();

const emitter = () => {
  const events = new EventEmitter();
  events.setMaxListeners(0);
  return events;
};

const appEvents = emitter();
export const app = Object.assign(appEvents, {
  isPackaged: false,
  getVersion: () => '0.0.0-test',
  getPath: (name: string) =>
    name === 'userData' ? paths.userData : `${paths.userData}/.${name}`,
  setPath: () => undefined,
  getName: () => 'Relay',
  setName: () => undefined,
  whenReady: () => Promise.resolve(),
  isReady: () => true,
  setBadgeCount: () => true,
  getLoginItemSettings: () => ({ openAtLogin: false, wasOpenedAtLogin: false }),
  setLoginItemSettings: () => undefined,
  getApplicationNameForProtocol: () => '',
  relaunch: () => undefined,
  exit: () => undefined,
  quit: () => undefined,
  focus: () => undefined,
  dock: undefined,
});

export const net = {
  isOnline: () => connection.online,
  fetch: (input: string | URL | Request, init?: RequestInit) =>
    globalThis.fetch(input, init),
  request: () => {
    throw new Error('net.request is not faked: use net.fetch.');
  },
};

export const ipcMain = {
  handle: (channel: string, handler: (...args: unknown[]) => unknown) =>
    void handlers.set(channel, handler),
  removeHandler: (channel: string) => void handlers.delete(channel),
  on: () => ipcMain,
  off: () => ipcMain,
  once: () => ipcMain,
  removeListener: () => ipcMain,
};

export const powerMonitor = Object.assign(emitter(), {
  getSystemIdleTime: () => 0,
  getSystemIdleState: () => 'active',
});

export const protocol = {
  handle: () => undefined,
  unhandle: () => undefined,
  isProtocolHandled: () => false,
  registerSchemesAsPrivileged: () => undefined,
};

/** A session apart (printing's): nothing to fetch in a test app either. */
const partition = () => ({
  on: () => undefined,
  setPermissionRequestHandler: () => undefined,
  setPermissionCheckHandler: () => undefined,
  webRequest: { onBeforeRequest: () => undefined },
});

export const session = {
  fromPartition: partition,
  defaultSession: {
    fetch: net.fetch,
    protocol,
    on: () => undefined,
    setPermissionRequestHandler: () => undefined,
    setPermissionCheckHandler: () => undefined,
  },
};

/** The Assistant's workers forked so far, newest last: the test plays each. */
export const assistantWorkers: FakeWorker[] = [];

/**
 * A plugin's process, in this one: its real end (`servePlugin`), its
 * messages passed straight across. Killed, it exits as a process does.
 */
function pluginProcess() {
  const child = emitter();
  const ears: ((message: unknown, ports: unknown[]) => void)[] = [];
  servePlugin({
    send: (message) => void child.emit('message', message),
    listen: (hear) => void ears.push(hear),
  });
  return Object.assign(child, {
    pid: undefined,
    postMessage: (message: unknown) => {
      for (const hear of ears) hear(message, []);
    },
    kill: () => {
      child.emit('exit', 0);
      return true;
    },
    stdout: null,
    stderr: null,
  });
}

/**
 * `utilityProcess.fork`, by what it forks: a plugin's process runs here, an
 * Assistant worker is a `FakeWorker` the test plays, and any other (the
 * read worker) never starts: what it would answer, main does.
 */
export const utilityProcess = {
  fork: (modulePath: string) => {
    const name = modulePath.split(/[\\/]/).pop();
    if (name === 'plugin-host.cjs') return pluginProcess();
    if (name === 'assistant-worker.cjs') {
      const worker = new FakeWorker();
      assistantWorkers.push(worker);
      return worker;
    }
    return Object.assign(emitter(), {
      pid: undefined,
      postMessage: () => undefined,
      kill: () => true,
      stdout: null,
      stderr: null,
    });
  },
};

const written = new Map<string, string>();
export const clipboard = {
  readText: () => written.get('text') ?? '',
  writeText: (text: string) => void written.set('text', text),
  write: (data: { text?: string }) => void written.set('text', data.text ?? ''),
  clear: () => void written.clear(),
};

/** A page of the app's own, as a window shows it: it hears what main sends. */
export interface FakePage {
  id: number;
  /** Every message main sent it, in order: `[channel, ...args]`. */
  sent: unknown[][];
  getURL(): string;
  isDestroyed(): boolean;
  isLoading(): boolean;
  send(channel: string, ...args: unknown[]): void;
  postMessage(channel: string, message: unknown): void;
  /** What a page's script answers: nothing is being edited, no local undo. */
  executeJavaScript(code: string): Promise<unknown>;
  on(): FakePage;
  once(): FakePage;
  off(): FakePage;
}

/** The window a page is shown in: what a window's commands carry. */
export interface FakeWindow {
  id: number;
  webContents: FakePage;
  isDestroyed(): boolean;
  isVisible(): boolean;
  isFocused(): boolean;
  isMinimized(): boolean;
  focus(): void;
  show(): void;
  restore(): void;
  on(): FakeWindow;
  once(): FakeWindow;
}

/** The windows main sees (`BrowserWindow.getAllWindows`). */
export const windows: FakeWindow[] = [];

/** The pages main's broadcasts reach (`webContents.getAllWebContents`). */
export const pages: FakePage[] = [];

/** A page showing the app (`app://relay/`), heard on every channel. */
export function openPage(): FakePage {
  const page: FakePage = {
    id: pages.length + 1,
    sent: [],
    getURL: () => 'app://relay/index.html',
    isDestroyed: () => false,
    isLoading: () => false,
    send: (channel, ...args) => void page.sent.push([channel, ...args]),
    postMessage: (channel, message) => void page.sent.push([channel, message]),
    executeJavaScript: () => Promise.resolve(false),
    on: () => page,
    once: () => page,
    off: () => page,
  };
  pages.push(page);
  const window: FakeWindow = {
    id: page.id,
    webContents: page,
    isDestroyed: () => false,
    isVisible: () => true,
    isFocused: () => true,
    isMinimized: () => false,
    focus: () => undefined,
    show: () => undefined,
    restore: () => undefined,
    on: () => window,
    once: () => window,
  };
  windows.push(window);
  return page;
}

export class MessageChannelMain {
  port1 = Object.assign(emitter(), {
    postMessage: () => undefined,
    start: () => undefined,
    close: () => undefined,
  });
  port2 = Object.assign(emitter(), {
    postMessage: () => undefined,
    start: () => undefined,
    close: () => undefined,
  });
}

export const webContents = {
  getAllWebContents: () => pages,
  fromId: () => undefined,
  getFocusedWebContents: () => null,
};

/**
 * A hidden window printing a page (`printPdf`), the one window a test app
 * makes: its "PDF" is a PDF's header and the page as loaded, so a test reads
 * what was printed.
 */
function printWindow() {
  let page = '';
  // The CSS main inserted (a later page moved into view), drawn after it.
  let inserted = '';
  return {
    webContents: {
      loadURL: async (url: string) => {
        page = Buffer.from(url.slice(url.indexOf(',') + 1), 'base64').toString(
          'utf8',
        );
      },
      printToPDF: async () => Buffer.from(`%PDF-1.7 (test)\n${page}`, 'utf8'),
      setZoomFactor: () => undefined,
      insertCSS: async (css: string) => {
        inserted = css;
        return 'inserted';
      },
      removeInsertedCSS: async () => {
        inserted = '';
      },
      capturePage: async () => ({
        toPNG: () => Buffer.from(`PNG (test)\n${inserted}\n${page}`, 'utf8'),
      }),
    },
    destroy: () => undefined,
  };
}

export const BrowserWindow = Object.assign(
  function BrowserWindow(options?: {
    show?: boolean;
    webPreferences?: { javascript?: boolean };
  }) {
    if (options?.show === false && options.webPreferences?.javascript === false)
      return printWindow();
    throw new Error('No windows in a test app.');
  },
  {
    getAllWindows: () => windows,
    getFocusedWindow: () => null,
    fromId: (id: number) => windows.find((window) => window.id === id) ?? null,
    fromWebContents: (contents: unknown) =>
      windows.find((window) => window.webContents === contents) ?? null,
  },
);

export const nativeImage = {
  createFromBuffer: () => ({ isEmpty: () => true, toPNG: () => Buffer.of() }),
  createFromDataURL: () => ({ isEmpty: () => true, toPNG: () => Buffer.of() }),
  createEmpty: () => ({ isEmpty: () => true, toPNG: () => Buffer.of() }),
};

export const nativeTheme = Object.assign(emitter(), {
  shouldUseDarkColors: false,
  themeSource: 'system',
});

export const autoUpdater = Object.assign(emitter(), {
  setFeedURL: () => undefined,
  checkForUpdates: () => undefined,
  quitAndInstall: () => undefined,
});

/** What only `context.outbound` may do: a test app's main never calls it. */
const refused = (module: string, what: string) => () => {
  throw new Error(`${module}'s ${what} goes through context.outbound.`);
};
export const shell = {
  openExternal: refused('shell', 'openExternal'),
  openPath: refused('shell', 'openPath'),
  showItemInFolder: refused('shell', 'showItemInFolder'),
  trashItem: refused('shell', 'trashItem'),
};
export const dialog = {
  showMessageBox: refused('dialog', 'showMessageBox'),
  showOpenDialog: refused('dialog', 'showOpenDialog'),
  showSaveDialog: refused('dialog', 'showSaveDialog'),
};
export const globalShortcut = {
  register: refused('globalShortcut', 'register'),
  unregister: () => undefined,
  unregisterAll: () => undefined,
};

export const Notification = Object.assign(
  function Notification() {
    throw new Error('Notifications go through context.outbound.');
  },
  { isSupported: () => false },
);

export const Menu = {
  buildFromTemplate: () => ({ popup: () => undefined, items: [] }),
  setApplicationMenu: () => undefined,
  getApplicationMenu: () => null,
};

export const screen = Object.assign(emitter(), {
  getAllDisplays: () => [],
  getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 0, height: 0 } }),
});

export default {
  MessageChannelMain,
  app,
  net,
  ipcMain,
  powerMonitor,
  protocol,
  session,
  utilityProcess,
  clipboard,
  webContents,
  BrowserWindow,
  nativeImage,
  nativeTheme,
  autoUpdater,
  shell,
  dialog,
  globalShortcut,
  Notification,
  Menu,
  screen,
};
