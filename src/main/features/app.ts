import {
  app,
  clipboard,
  dialog,
  shell,
  type MessageBoxOptions,
} from 'electron';
import { isIP } from 'node:net';
import type { AppContext } from '../core/context';
import type { Settings } from '../db/settings';
import type { Preferences } from '../../shared/settings';
import { normalizeHistory, normalizePlace } from '../../shared/place';
import type { ThemePreference } from '../../shared/window-frame';
import { isEqual } from '../../shared/equal';

/** App-level commands: windows, theme, links, clipboard. */
export function registerAppFeature({
  commands,
  stores,
  windows,
  settings,
}: AppContext) {
  stores.define('app.theme', migrateTheme(settings));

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
      current?.page === page && isEqual(current?.history ?? null, kept ?? null);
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

/**
 * The fixed themes before there was one (Graphite, Paper, Clay, Clay Dark,
 * Dynamic): each becomes Light or Dark with the colour, surfaces and Clay
 * that look most like it, its Mint or Emerald accent as the colour. Read
 * once, before the preferences load; Light, Dark and System pass through.
 */
const OLD_THEMES: Record<
  string,
  {
    theme: Exclude<ThemePreference, 'system'>;
    looks?: Pick<Preferences, 'surfaces' | 'clay'> & {
      seed: Record<string, string>;
    };
  }
> = {
  graphite: {
    theme: 'dark',
    looks: {
      surfaces: 'neutral',
      clay: false,
      seed: { indigo: '#5e6ad2', mint: '#9fe8c4', emerald: '#3ddc84' },
    },
  },
  paper: {
    theme: 'light',
    looks: {
      surfaces: 'neutral',
      clay: false,
      seed: { indigo: '#5e6ad2', mint: '#8ee3b9', emerald: '#2fc777' },
    },
  },
  clay: {
    theme: 'light',
    looks: {
      surfaces: 'warm',
      clay: true,
      seed: { indigo: '#0f5257', mint: '#8ee3b9', emerald: '#2fc777' },
    },
  },
  'clay-dark': {
    theme: 'dark',
    looks: {
      surfaces: 'warm',
      clay: true,
      seed: { indigo: '#4fb3a8', mint: '#9fe8c4', emerald: '#3ddc84' },
    },
  },
  dynamic: { theme: 'light' },
  'dynamic-dark': { theme: 'dark' },
};

function migrateTheme(settings: Settings): ThemePreference {
  const stored: string = settings.get('app.theme') ?? 'system';
  if (stored === 'system' || stored === 'light' || stored === 'dark') {
    return stored;
  }
  const old = OLD_THEMES[stored];
  const theme = old?.theme ?? 'system';
  if (old?.looks) {
    const { accent, ...prefs } = (settings.get('app.preferences') ??
      {}) as Partial<Preferences> & { accent?: string };
    const { seed, ...looks } = old.looks;
    settings.set('app.preferences', {
      ...prefs,
      ...looks,
      seed: seed[accent ?? 'indigo'] ?? seed.indigo,
    } as Preferences);
  }
  settings.set('app.theme', theme);
  return theme;
}
