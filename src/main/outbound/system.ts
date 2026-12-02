import { on } from 'node:events';
import { execFile } from 'node:child_process';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import path from 'node:path';
import {
  app,
  autoUpdater,
  BrowserWindow,
  globalShortcut,
  nativeImage,
  net,
  Notification,
  shell,
  type IncomingMessage,
  type NativeImage,
} from 'electron';
import appIcon from '../../../assets/icons/icon.png?inline';
import {
  createOutbound,
  DEMO_OUTBOUND,
  type AttentionLevel,
  type DownloadRequest,
  type Fetched,
  type Outbound,
  type OutboundSystem,
} from './outbound';

/**
 * The notifications showing, by key: kept so their clicks still arrive (one
 * nothing holds can be collected, and its click lost), and so a new one with
 * the same key replaces it. The oldest go past a few dozen.
 */
const showing = new Map<string, Notification>();
const KEEP_SHOWING = 30;

/** How long a flash for `once` lasts (Windows, Linux). */
const FLASH_ONCE_MS = 3000;

/**
 * Windows' taskbar overlay for Inbox's count: a 16×16 dot (the taskbar has
 * no badge with a number), made once. Pixels as `toBitmap` gives them, BGRA.
 */
let dot: NativeImage | undefined;
const badgeDot = () => {
  if (dot) return dot;
  const size = 16;
  const pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      if (dx * dx + dy * dy > 7.5 * 7.5) continue;
      pixels.set([0x4d, 0x48, 0xe5, 0xff], (y * size + x) * 4);
    }
  return (dot = nativeImage.createFromBitmap(pixels, {
    width: size,
    height: size,
  }));
};

/** Inbox's count as last set: a window opened later gets its overlay too (Windows). */
let badge = 0;
const overlay = (win: BrowserWindow) =>
  win.setOverlayIcon(
    badge > 0 ? badgeDot() : null,
    badge > 0 ? `${badge} in Inbox` : '',
  );
let overlaysFollow = false;

/** The window to flash: one showing, else any (Windows, Linux). */
const windowToFlash = () => {
  const open = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed());
  return open.find((w) => w.isVisible()) ?? open[0];
};

const attention = (level: AttentionLevel) => {
  if (process.platform === 'darwin') {
    // Critical bounces until Relay is in front; the system stops it then.
    app.dock?.bounce(level === 'once' ? 'informational' : 'critical');
    return;
  }
  const win = windowToFlash();
  if (!win || win.isFocused()) return;
  const stop = () => {
    if (!win.isDestroyed()) win.flashFrame(false);
  };
  win.flashFrame(true);
  win.once('focus', stop);
  if (level === 'once') setTimeout(stop, FLASH_ONCE_MS);
};

const setBadge = (count: number) => {
  if (process.platform !== 'win32') {
    app.setBadgeCount(count);
    return;
  }
  badge = count;
  if (!overlaysFollow) {
    overlaysFollow = true;
    app.on('browser-window-created', (_event, win) => overlay(win));
  }
  for (const win of BrowserWindow.getAllWindows())
    if (!win.isDestroyed()) overlay(win);
};

let icon: NativeImage | undefined;
/** assets/icons/icon.png, made once on first use. */
const notificationIcon = () =>
  (icon ??= nativeImage.createFromDataURL(appIcon));

/** A response's body as chunks (Electron's message is a stream at run time). */
async function* bodyOf(
  response: IncomingMessage,
  signal: AbortSignal,
): AsyncIterable<Uint8Array> {
  // An aborted request may never say `end`: the signal ends it too (the
  // iteration then throws an AbortError).
  for await (const [chunk] of on(response, 'data', {
    close: ['end', 'aborted'],
    signal,
  }))
    yield chunk;
}

/** A redirect `allowRedirect` refused. */
export class RedirectRefused extends Error {}

/**
 * GET through Chromium's network stack (proxies as the system has them),
 * no cookies, each redirect asked first; `from` past 0 asks for the rest
 * (Range), `signal` aborts it. Updates' downloads use it too.
 */
export const netGet = (
  url: string,
  { from, allowRedirect, signal }: DownloadRequest,
) =>
  new Promise<Fetched>((resolve, reject) => {
    const request = net.request({
      url,
      redirect: 'manual',
      credentials: 'omit',
    });
    if (from > 0) request.setHeader('Range', `bytes=${from}-`);
    const abort = () => {
      request.abort();
      reject(signal.reason);
    };
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    request.on('redirect', (_status, _method, to) => {
      if (allowRedirect(to)) {
        request.followRedirect();
        return;
      }
      request.abort();
      reject(new RedirectRefused(`Redirected to a host Relay doesn’t allow.`));
    });
    request.on('response', (response) =>
      resolve({
        status: response.statusCode,
        body: bodyOf(response, signal),
      }),
    );
    request.on('error', reject);
    request.end();
  });

/** Electron's side of `Outbound`: the only file that calls these. */
const electronSystem: OutboundSystem = {
  openExternal: (href) => shell.openExternal(href),
  openPath: (path) => shell.openPath(path),
  showItemInFolder: (path) => shell.showItemInFolder(path),
  appFor: (href) => app.getApplicationNameForProtocol(href),
  openAtLogin: () => app.getLoginItemSettings().openAtLogin,
  setOpenAtLogin: (openAtLogin) => app.setLoginItemSettings({ openAtLogin }),
  registerShortcut: (accelerator, run) =>
    globalShortcut.register(accelerator, run),
  unregisterShortcut: (accelerator) => globalShortcut.unregister(accelerator),
  unregisterShortcuts: () => globalShortcut.unregisterAll(),
  notify: ({
    key,
    onClick,
    onAction,
    onFailed,
    actions,
    sticky,
    ...options
  }) => {
    if (!Notification.isSupported()) return;
    // The app's own black and white icon, built in, so no system's cached
    // icon shows instead (macOS always shows the app bundle's icon).
    const notification = new Notification({
      ...options,
      ...(process.platform === 'darwin' ? {} : { icon: notificationIcon() }),
      ...(actions?.length
        ? { actions: actions.map((text) => ({ type: 'button', text })) }
        : {}),
      // Stays until acted on: Windows' never times out, Linux's is critical.
      ...(sticky
        ? process.platform === 'linux'
          ? { urgency: 'critical' }
          : { timeoutType: 'never' }
        : {}),
    });
    const forget = () => {
      if (showing.get(key) === notification) showing.delete(key);
    };
    notification.on('click', () => {
      forget();
      onClick();
    });
    notification.on('action', ({ actionIndex }) => {
      forget();
      onAction?.(actionIndex);
    });
    notification.on('close', forget);
    notification.on('failed', (_event, error) => {
      forget();
      onFailed?.(error);
    });
    showing.get(key)?.close();
    showing.delete(key);
    showing.set(key, notification);
    for (const old of showing.keys()) {
      if (showing.size <= KEEP_SHOWING) break;
      showing.delete(old);
    }
    notification.show();
  },
  attention,
  setBadge,
  relaunch: () => app.relaunch(),
  installUpdate: () => autoUpdater.quitAndInstall(),
  download: netGet,
  writeFiles: async (files) => {
    for (const file of files) {
      await mkdir(path.dirname(file.path), { recursive: true });
      await writeFile(file.path, file.content, { mode: file.mode });
      // An existing file keeps its mode through writeFile: set it.
      await chmod(file.path, file.mode);
    }
  },
  trash: async (paths) => {
    for (const file of paths) await shell.trashItem(file);
  },
  // reg.exe with an argument list, no shell: nothing in a value is run.
  setRegistryValues: async (values) => {
    if (process.platform !== 'win32')
      throw new Error('The registry is Windows’ only.');
    for (const { key, value } of values)
      await promisify(execFile)(
        'reg',
        ['add', `HKCU\\${key}`, '/ve', '/t', 'REG_SZ', '/d', value, '/f'],
        { windowsHide: true },
      );
  },
};

/**
 * The app's `Outbound`; in demo mode the records, and the app's own
 * `globalThis[DEMO_OUTBOUND]` for tests to read.
 */
export function systemOutbound(demo: boolean): Outbound {
  const outbound = createOutbound(electronSystem, demo, () =>
    app.getPath('userData'),
  );
  if (demo) Object.assign(globalThis, { [DEMO_OUTBOUND]: outbound });
  return outbound;
}
