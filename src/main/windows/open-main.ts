// Running a window command in the main window from where there may be none:
// the app menu, a notification's click, the tray (docs/commands.md › Menus).

import type { BrowserWindow } from 'electron';
import type {
  CommandId,
  CommandParams,
  CommandResult,
} from '../../shared/commands';
import type { CommandBus } from '../core/commands';
import type { WindowManager } from './manager';

/** A just-created main window's renderer needs a moment to take commands. */
const MOUNT_MS = 400;

/** Resolves once a window's page has loaded and its handlers mounted. */
export const ready = (win: BrowserWindow) =>
  new Promise<void>((resolve) => {
    const settle = () => setTimeout(resolve, MOUNT_MS);
    if (win.webContents.isLoading())
      win.webContents.once('did-finish-load', settle);
    else resolve();
  });

/**
 * Shows the main window (opened if there is none, and waited for while it
 * loads), then runs `id` there: Settings…, Go › a page, a notification's
 * issue. Its origin is that window, as a click in it would be.
 */
export async function runInMainWindow<K extends CommandId>(
  { commands, windows }: { commands: CommandBus; windows: WindowManager },
  id: K,
  params: CommandParams<K>,
): Promise<CommandResult<K> | undefined> {
  const existed = !!windows.get('main');
  const main = windows.open('main');
  if (!existed || main.webContents.isLoading()) await ready(main);
  return commands.run(id, params, main);
}
