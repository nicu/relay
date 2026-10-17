import { app, clipboard, shell } from 'electron';
import type { AppContext } from '../core/context';
import { normalizePlace } from '../../shared/place';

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
  commands.handle('nav.shown', ({ page }) => {
    stores.set('app.page', page);
    if (stores.get('app.place')?.page !== page) remember({ page });
  });
  commands.handle('nav.rememberSelection', (selection) => remember(selection));

  commands.handle('app.setTheme', ({ theme }) => {
    settings.set('app.theme', theme);
    stores.set('app.theme', theme);
  });

  commands.handle('app.openExternal', async ({ url }) => {
    const { protocol } = new URL(url);
    if (protocol !== 'https:' && protocol !== 'http:') {
      throw new Error(`Refusing to open ${protocol} URL.`);
    }
    await shell.openExternal(url);
  });

  commands.handle('app.copyText', ({ text }) => {
    clipboard.writeText(text);
  });

  commands.handle('app.openMainWindow', () => {
    windows.open('main');
    windows.close('setup');
  });

  commands.handle('app.openSetupWindow', () => {
    windows.open('setup');
  });
}
