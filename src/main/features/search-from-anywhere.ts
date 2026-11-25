import { app } from 'electron';
import { shortcutTakenMessage } from '../../shared/global-shortcut';
import { platformOf } from '../../shared/window-frame';
import type { AppContext } from '../core/context';
import { ready } from '../windows/open-main';

/**
 * Search from anywhere (docs/ui-structure.md › Finders): a global shortcut
 * (preference `spotlightShortcut`, ⌥Space by default) brings the main
 * window to the front with ⌘K open, from any app. One finder: there is no
 * window of its own.
 */
export function registerSearchFromAnywhere(context: AppContext) {
  const { commands, stores, windows, outbound } = context;

  commands.handle('app.showFinder', async () => {
    const existed = !!windows.get('main');
    const main = windows.open('main');
    if (process.platform === 'darwin') app.focus({ steal: true });
    main.show();
    main.focus();
    if (!existed) await ready(main);
    void commands.run('view.focusSearch', undefined, main);
  });

  // The shortcut, kept in step with the preference; one another app holds
  // can't be had, and a toast says so.
  let held: string | null = null;
  const apply = () => {
    const wanted = stores.get('app.preferences').spotlightShortcut;
    const next = wanted === 'off' ? null : wanted;
    if (next === held) return;
    if (held) outbound.unregisterShortcut(held);
    held = null;
    if (!next) return;
    if (
      outbound.registerShortcut(
        next,
        () => void commands.run('app.showFinder', undefined, null),
      )
    ) {
      held = next;
    } else {
      void commands.run(
        'app.toast',
        {
          message: shortcutTakenMessage(next, platformOf(process.platform)),
        },
        null,
      );
    }
  };
  apply();
  stores.subscribe((id) => {
    if (id === 'app.preferences') apply();
  });
  app.on('will-quit', () => outbound.unregisterShortcuts());
}
