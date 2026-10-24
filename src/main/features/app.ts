import {
  app,
  clipboard,
  dialog,
  shell,
  type MessageBoxOptions,
} from 'electron';
import { isIP } from 'node:net';
import type { AppContext } from '../core/context';
import { normalizeHistory, normalizePlace } from '../../shared/place';

/** App-level commands: windows, theme, links, clipboard. */
export function registerAppFeature({
  commands,
  stores,
  windows,
  settings,
}: AppContext) {
  stores.define('app.theme', settings.get('app.theme') ?? 'system');

  // Trackpad back / forward (macOS: System Settings › Trackpad › Swipe
  // between pages, set to three fingers, or two or three): the same
  // commands as ⌘[ and ⌘]. The mouse's side buttons are the renderer's.
  app.on('browser-window-created', (_event, win) => {
    win.on('swipe', (_swipe, direction) => {
      if (direction === 'left') void commands.run('nav.back', undefined, win);
      if (direction === 'right') {
        void commands.run('nav.forward', undefined, win);
      }
    });
  });
  stores.define('app.page', null);
  // Where the main window was, per account: the next launch reopens there.
  const place = normalizePlace(settings.get('app.place'));
  stores.define('app.place', place);
  const remember = (next: Partial<NonNullable<typeof place>>) => {
    const current = stores.get('app.place') ?? { page: 'needs-me' };
    const merged = { ...current, ...next };
    settings.set('app.place', merged);
    stores.set('app.place', merged);
  };
  // The page shown, and back and forward (kept for "Where you left off").
  commands.handle('nav.shown', ({ page, history }) => {
    stores.set('app.page', page);
    const kept = history ? normalizeHistory(history) : undefined;
    const current = stores.get('app.place');
    const same =
      current?.page === page &&
      JSON.stringify(current?.history ?? null) === JSON.stringify(kept ?? null);
    if (!same)
      remember({ page, ...(kept !== undefined ? { history: kept } : {}) });
  });
  commands.handle('nav.rememberSelection', (selection) => remember(selection));

  commands.handle('app.setTheme', ({ theme }) => {
    settings.set('app.theme', theme);
    stores.set('app.theme', theme);
  });

  // Links from anywhere (Jira's text, the Assistant, main): web and mail
  // links open; anything else is dropped without a word. Plain http and
  // addresses on this machine or the local network ask first.
  commands.handle('app.openExternal', async (params, { window }) => {
    const link = checkLink(params?.url);
    if (!link) return;
    if (link.confirm) {
      const options: MessageBoxOptions = {
        type: 'warning',
        buttons: ['Open', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
        message: link.local
          ? 'Open a link to this computer or your local network?'
          : 'Open a link that isn’t secure (http)?',
        detail: link.href,
      };
      const { response } = window
        ? await dialog.showMessageBox(window, options)
        : await dialog.showMessageBox(options);
      if (response !== 0) return;
    }
    try {
      await shell.openExternal(link.href);
    } catch {
      // No app for it: nothing to open.
    }
  });

  commands.handle('app.copyText', ({ text }) => {
    clipboard.writeText(text);
  });

  commands.handle('app.openMainWindow', () => {
    windows.open('main');
    windows.close('setup');
  });

  // The window it's run from; the spotlight only hides (it's kept ready).
  commands.handle('window.close', (_params, { window }) => {
    if (!window || window.isDestroyed()) return;
    if (window === windows.get('spotlight')) window.hide();
    else window.close();
  });

  commands.handle('app.openSetupWindow', () => {
    windows.open('setup');
  });
}

/** Loopback, link-local, private (RFC 1918, ULA) or `.local` hosts. */
function isLocalHost(hostname: string) {
  const host = hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local')
  ) {
    return true;
  }
  const version = isIP(host);
  if (version === 4) {
    const [a, b] = host.split('.').map(Number);
    return (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168)
    );
  }
  if (version === 6) {
    if (host === '::' || host === '::1') return true;
    // An IPv4 address written as IPv6 (::ffff:7f00:1).
    if (host.startsWith('::ffff:')) return true;
    const first = parseInt(host.split(':')[0] || '0', 16);
    // fc00::/7 (unique local), fe80::/10 (link-local).
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80;
  }
  return false;
}

/**
 * What `app.openExternal` may open: https, http and mailto links, as
 * parsed; `confirm` when it's plain http or points at this machine or the
 * local network. Null for anything else.
 */
function checkLink(
  url: unknown,
): { href: string; confirm: boolean; local: boolean } | null {
  if (typeof url !== 'string' || url.length > 8192) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol === 'mailto:') {
    return { href: parsed.href, confirm: false, local: false };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (!parsed.hostname) return null;
  const local = isLocalHost(parsed.hostname);
  return {
    href: parsed.href,
    confirm: local || parsed.protocol === 'http:',
    local,
  };
}
