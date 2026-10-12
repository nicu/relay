import { shell, type WebContents } from 'electron';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

/** The folder holding the packaged renderer bundle, as a file:// URL prefix. */
function bundlePrefix() {
  return pathToFileURL(
    path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/`),
  ).href;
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
  return parsed.protocol === 'file:' && parsed.href.startsWith(bundlePrefix());
}

/** Throws unless the IPC came from a frame showing one of the app's pages. */
export function assertAppSender(
  event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent,
) {
  if (!isAppUrl(event.senderFrame?.url)) {
    throw new Error('IPC from an unknown sender was rejected.');
  }
}

function openExternal(url: string) {
  try {
    const { protocol } = new URL(url);
    if (protocol === 'http:' || protocol === 'https:') {
      void shell.openExternal(url);
    }
  } catch {
    // Not a URL: nothing to open.
  }
}

/**
 * Keeps a window on the app's own pages: new windows are denied and web links
 * open in the default browser instead.
 */
export function hardenContents(contents: WebContents) {
  contents.setWindowOpenHandler(({ url }) => {
    openExternal(url);
    return { action: 'deny' };
  });
  contents.on('will-navigate', (event, url) => {
    if (isAppUrl(url)) return;
    event.preventDefault();
    openExternal(url);
  });
}
