import { clipboard, shell } from 'electron';
import type { AppContext } from '../core/context';

/** App-level commands: windows, theme, links, clipboard. */
export function registerAppFeature({
  commands,
  stores,
  windows,
  settings,
}: AppContext) {
  stores.define('app.theme', settings.get('app.theme') ?? 'system');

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
