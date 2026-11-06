import { on } from 'node:events';
import {
  app,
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
  notify: ({ onClick, ...options }) => {
    if (!Notification.isSupported()) return;
    // The app's own black and white icon, built in, so no system's cached
    // icon shows instead (macOS always shows the app bundle's icon).
    const notification = new Notification({
      ...options,
      ...(process.platform === 'darwin' ? {} : { icon: notificationIcon() }),
    });
    notification.on('click', onClick);
    notification.show();
  },
  relaunch: () => app.relaunch(),
  download: netGet,
};

/**
 * The app's `Outbound`; in demo mode the records, and the app's own
 * `globalThis[DEMO_OUTBOUND]` for tests to read.
 */
export function systemOutbound(demo: boolean): Outbound {
  const outbound = createOutbound(electronSystem, demo);
  if (demo) Object.assign(globalThis, { [DEMO_OUTBOUND]: outbound });
  return outbound;
}
