import { app, BrowserWindow, session, type Session } from 'electron';
import { hardenContents } from './app-url';
import { restrictPermissions } from './permissions';

/**
 * Every web contents the app makes, a window's or a view's, now or later,
 * kept on the app's own pages from the moment it exists (`hardenContents`),
 * and its session asking for nothing but the app's permissions. `open` takes
 * the links they try to leave by (`app.openExternal`, which checks them),
 * with the window they came from, if any. Call once, after ready.
 */
export function hardenEveryContents(
  open: (url: string, from: BrowserWindow | null) => void,
) {
  const restricted = new WeakSet<Session>();
  const restrict = (of: Session) => {
    if (restricted.has(of)) return;
    restricted.add(of);
    restrictPermissions(of);
  };
  restrict(session.defaultSession);
  app.on('web-contents-created', (_event, contents) => {
    hardenContents(contents, (url) =>
      open(url, BrowserWindow.fromWebContents(contents)),
    );
    restrict(contents.session);
  });
}
