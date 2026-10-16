import {
  app,
  clipboard,
  Menu,
  shell,
  type MenuItemConstructorOptions,
} from 'electron';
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

  // Native menus look like the OS and handle the keyboard themselves.
  commands.handle('app.showContextMenu', ({ items, x, y }, { window }) => {
    return new Promise<string | null>((resolve) => {
      let settled = false;
      const settle = (id: string | null) => {
        if (settled) return;
        settled = true;
        resolve(id);
      };
      const template: MenuItemConstructorOptions[] = items.map((item) => {
        if ('type' in item) {
          return item.type === 'separator'
            ? { type: 'separator' }
            : { label: item.label, enabled: false };
        }
        return {
          label: item.label,
          accelerator: item.accelerator,
          registerAccelerator: false,
          enabled: item.enabled ?? true,
          ...(item.checked === undefined
            ? {}
            : { type: 'checkbox' as const, checked: item.checked }),
          click: () => settle(item.id),
        };
      });
      Menu.buildFromTemplate(template).popup({
        window: window ?? undefined,
        x: x === undefined ? undefined : Math.round(x),
        y: y === undefined ? undefined : Math.round(y),
        // On some platforms the menu closes before the click is delivered.
        callback: () => setTimeout(() => settle(null), 100),
      });
    });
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
