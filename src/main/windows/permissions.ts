import { session, type WebContents } from 'electron';
import { isAppUrl } from './app-url';

/**
 * What the app's pages may ask the browser for: copying to the clipboard and
 * a video attachment's full screen. Notifications come from main
 * (`Notification`), not the page. Everything else, and anything asked by a
 * page that isn't the app's, is refused.
 */
const ALLOWED = new Set<string>(['clipboard-sanitized-write', 'fullscreen']);

const fromApp = (contents: WebContents | null, url: string | undefined) =>
  isAppUrl(url || contents?.getURL());

/** Installs the default session's permission handlers (after ready). */
export function restrictPermissions() {
  const { defaultSession } = session;
  defaultSession.setPermissionRequestHandler(
    (contents, permission, callback, details) => {
      callback(
        ALLOWED.has(permission) && fromApp(contents, details.requestingUrl),
      );
    },
  );
  defaultSession.setPermissionCheckHandler(
    (contents, permission, requestingOrigin) =>
      ALLOWED.has(permission) && fromApp(contents, requestingOrigin),
  );
  defaultSession.setDevicePermissionHandler(() => false);
}
