import { app, clipboard, dialog, type MessageBoxOptions } from 'electron';
import type { AppContext } from '../core/context';
import { checkLink, type LinkConcern } from '../outbound/links';
import { redactUrl } from '../../shared/errors';
import type { Settings } from '../db/settings';
import type { Preferences } from '../../shared/settings';
import { mergePlace, normalizePlace } from '../../shared/place';
import type { ThemePreference } from '../../shared/window-frame';
import { backgroundsFromSurfaces } from '../../shared/background';

/** App-level commands: windows, theme, links, clipboard. */
export function registerAppFeature({
  commands,
  stores,
  windows,
  settings,
  appSettings,
  outbound,
  errors,
  scope,
}: AppContext) {
  // Light, dark or the system's: each account's (it's part of its look),
  // starting from the app-wide one kept before. Its own key: the account's
  // `app.theme` is a copy from before app.db, older than app.db's.
  stores.define(
    'app.theme',
    normalizeTheme(settings.get('account.theme')) ?? migrateTheme(appSettings),
  );

  // Trackpad back / forward (macOS: System Settings › Trackpad › Swipe
  // between pages, set to three fingers, or two or three): the same
  // commands as ⌘[ and ⌘]. The mouse's side buttons are the renderer's.
  scope.on(
    app,
    'browser-window-created',
    (_event: unknown, win: Electron.BrowserWindow) => {
      win.on('swipe', (_swipe, direction) => {
        if (direction === 'left') void commands.run('nav.back', undefined, win);
        if (direction === 'right') {
          void commands.run('nav.forward', undefined, win);
        }
      });
    },
  );
  stores.define('app.page', null);
  // Where the main window was, per account: the next launch reopens there.
  const place = normalizePlace(settings.get('app.place'));
  stores.define('app.place', place);
  const remember = (next: Parameters<typeof mergePlace>[1]) => {
    const current = stores.get('app.place') ?? { page: 'needs-me' };
    const merged = mergePlace(current, next);
    settings.set('app.place', merged);
    stores.set('app.place', merged);
  };
  // The page and tab shown (kept for "Where you left off").
  commands.handle('nav.shown', ({ page, tab }) => {
    stores.set('app.page', page);
    const current = stores.get('app.place');
    if (current?.page === page && (tab === undefined || current?.tab === tab))
      return;
    remember({ page, ...(tab !== undefined ? { tab } : {}) });
  });
  commands.handle('nav.rememberSelection', (selection) => remember(selection));

  commands.handle('app.setTheme', ({ theme }) => {
    settings.set('account.theme', theme);
    stores.set('app.theme', theme);
  });

  // Links from anywhere (Jira's text, the Assistant, main): only what
  // `checkLink` lets through opens (docs/security.md); anything else is
  // dropped without a word. Plain http, addresses on this machine or the
  // local network, and international host names ask first.
  commands.handle('app.openExternal', async (params, { window }) => {
    const link = checkLink(params?.url);
    if (!link) {
      errors.record({
        source: 'outbound',
        command: 'app.openExternal',
        message: 'A link was refused: Relay opens only web and mail links.',
        details: { url: redactUrl(params?.url) },
      });
      return;
    }
    if (link.concern) {
      const options: MessageBoxOptions = {
        type: 'warning',
        buttons: ['Open', 'Cancel'],
        defaultId: 1,
        cancelId: 1,
        message: ASK[link.concern],
        detail:
          link.concern === 'lookalike'
            ? `${link.href}

Shown as ${link.shownHost}`
            : link.href,
      };
      const { response } = window
        ? await dialog.showMessageBox(window, options)
        : await dialog.showMessageBox(options);
      if (response !== 0) return;
    }
    try {
      await outbound.open(link);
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

/** The question a link that asks first puts, by its concern. */
const ASK: Record<LinkConcern, string> = {
  local: 'Open a link to this computer or your local network?',
  lookalike:
    'Open a link whose address uses international letters? It may imitate another site.',
  insecure: 'Open a link that isn’t secure (http)?',
};

/**
 * The fixed themes before there was one (Graphite, Paper, Clay, Clay Dark,
 * Dynamic): each becomes Light or Dark with the colour, backgrounds and
 * Clay that look most like it (Clay's cream as the warm surfaces gave it),
 * its Mint or Emerald accent as the colour. Read once, before the
 * preferences load; Light, Dark and System pass through. (`surfaces`
 * itself, from the one theme before backgrounds, is read as backgrounds by
 * `normalizePreferences`.)
 */
const OLD_THEMES: Record<
  string,
  {
    theme: Exclude<ThemePreference, 'system'>;
    looks?: Pick<Preferences, 'clay'> & {
      surfaces: 'neutral' | 'warm';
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

/** A stored light / dark / system choice, else none. */
const normalizeTheme = (stored: unknown): ThemePreference | null =>
  stored === 'system' || stored === 'light' || stored === 'dark'
    ? stored
    : null;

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
    const { seed: seeds, surfaces, clay } = old.looks;
    const seed = seeds[accent ?? 'indigo'] ?? seeds.indigo;
    const backgrounds = backgroundsFromSurfaces(surfaces, seed);
    settings.set('app.preferences', {
      ...prefs,
      clay,
      seed,
      darkBackground: backgrounds.dark,
      lightBackground: backgrounds.light,
    } as Preferences);
  }
  settings.set('app.theme', theme);
  return theme;
}
