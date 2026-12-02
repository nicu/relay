import { on } from 'node:events';
import { execFile } from 'node:child_process';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import path from 'node:path';
import {
  app,
  autoUpdater,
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
  notify: ({ key, onClick, ...options }) => {
    if (!Notification.isSupported()) return;
    // The app's own black and white icon, built in, so no system's cached
    // icon shows instead (macOS always shows the app bundle's icon).
    const notification = new Notification({
      ...options,
      ...(process.platform === 'darwin' ? {} : { icon: notificationIcon() }),
    });
    const forget = () => {
      if (showing.get(key) === notification) showing.delete(key);
    };
    notification.on('click', () => {
      forget();
      onClick();
    });
    notification.on('close', forget);
    showing.get(key)?.close();
    showing.delete(key);
    showing.set(key, notification);
    for (const old of showing.keys()) {
      if (showing.size <= KEEP_SHOWING) break;
      showing.delete(old);
    }
    notification.show();
  },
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
