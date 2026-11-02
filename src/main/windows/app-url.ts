import { net, protocol, type CustomScheme, type WebContents } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/**
 * Packaged builds serve the renderer bundle from `app://relay/`, never from
 * file://: the page's origin is one host, its paths are confined to the
 * bundle folder, and file:// keeps no extra privileges (the
 * GrantFileProtocolExtraPrivileges fuse is off, forge.config.mts). Dev loads
 * Vite's server instead.
 */
const APP_SCHEME = 'app';
const APP_HOST = 'relay';

/** The URL a window loads: the dev server, or the bundle's index page. */
export function appEntryUrl() {
  return (
    MAIN_WINDOW_VITE_DEV_SERVER_URL || `${APP_SCHEME}://${APP_HOST}/index.html`
  );
}

/**
 * The app scheme's privileges, declared with the image schemes in the one
 * `registerSchemesAsPrivileged` call (before ready): a standard, secure
 * origin, so CSP 'self', ES modules (`crossorigin`) and fetch work as on the
 * web.
 */
export const APP_SCHEME_PRIVILEGES: CustomScheme = {
  scheme: APP_SCHEME,
  privileges: {
    standard: true,
    secure: true,
    supportFetchAPI: true,
    corsEnabled: true,
  },
};

/** The folder holding the packaged renderer bundle. */
function bundleRoot() {
  return path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}`);
}

const refuse = (status: number) => new Response(null, { status });

/**
 * Serves `app://relay/<path>` from the bundle folder (after ready). Anything
 * resolving outside the folder, another host or a non-GET is refused.
 */
export function serveAppBundle() {
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) return;
  const root = bundleRoot();
  protocol.handle(APP_SCHEME, (request) => {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return refuse(405);
    }
    let url: URL;
    let relative: string;
    try {
      url = new URL(request.url);
      relative = decodeURIComponent(url.pathname);
    } catch {
      return refuse(400);
    }
    if (url.host !== APP_HOST || relative.includes('\0')) return refuse(404);
    if (relative === '/' || relative === '') relative = '/index.html';
    const file = path.resolve(root, `.${relative}`);
    const inside = path.relative(root, file);
    if (!inside || inside.startsWith('..') || path.isAbsolute(inside)) {
      return refuse(404);
    }
    return net.fetch(pathToFileURL(file).href);
  });
}

/** Whether a URL is one of the app's own pages (dev server or the bundle). */
export function isAppUrl(url: string | undefined) {
  if (!url) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    return parsed.origin === new URL(MAIN_WINDOW_VITE_DEV_SERVER_URL).origin;
  }
  // A custom scheme's URL origin is "null" in Node: compare its parts.
  return (
    parsed.protocol === `${APP_SCHEME}:` &&
    parsed.host === APP_HOST &&
    !parsed.username &&
    !parsed.password &&
    !parsed.port
  );
}

/** Throws unless the IPC came from a frame showing one of the app's pages. */
export function assertAppSender(
  event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
) {
  if (!isAppUrl(event.senderFrame?.url)) {
    throw new Error('IPC from an unknown sender was rejected.');
  }
}

/**
 * Keeps a window on the app's own pages: new windows are denied and links
 * open outside through `open` (`app.openExternal`, which checks them).
 */
export function hardenContents(
  contents: WebContents,
  open: (url: string) => void,
) {
  contents.setWindowOpenHandler(({ url }) => {
    open(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (isAppUrl(url)) return;
    event.preventDefault();
    open(url);
  });
  contents.on('will-redirect', (event, url) => {
    if (isAppUrl(url)) return;
    event.preventDefault();
  });
  // No embedded pages, even if a <webview> got into the DOM.
  contents.on('will-attach-webview', (event) => event.preventDefault());
}
