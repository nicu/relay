import { app, clipboard, dialog, type MessageBoxOptions } from 'electron';
import type { AppContext } from '../core/context';
import { checkLink, type LinkConcern } from '../outbound/links';
import { redactUrl } from '../../shared/errors';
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
  outbound,
  errors,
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

  // Window zoom: Electron's zoom factor (1 = normal, 1.25 = 125%, etc.).
  commands.handle('app.zoomIn', (_params, { window }) => {
    if (!window || window.isDestroyed()) return;
    const current = window.webContents.getZoomFactor();
    window.webContents.setZoomFactor(current + 0.25);
  });
  commands.handle('app.zoomOut', (_params, { window }) => {
    if (!window || window.isDestroyed()) return;
    const current = window.webContents.getZoomFactor();
    window.webContents.setZoomFactor(Math.max(0.25, current - 0.25));
  });
  commands.handle('app.zoomReset', (_params, { window }) => {
    if (!window || window.isDestroyed()) return;
    window.webContents.setZoomFactor(1);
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
