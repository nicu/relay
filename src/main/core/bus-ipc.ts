import { BrowserWindow, dialog, ipcMain } from 'electron';
import { BUS_IPC } from '../../shared/bridge';
import { COMMANDS, isCommandId, paramsOfCommand } from '../../shared/commands';
import type { StoreId } from '../../shared/stores';
import { assertAppSender, isAppUrl } from '../windows/app-url';
import { isLeftBehind } from '../windows/left-behind';
import type { CommandBus } from './commands';
import { askFromWindow, refusedFromWindow, type WindowAsk } from './ipc-params';
import type { StoreHub } from './stores';

/**
 * The user's answer, in a dialog main draws (a page can't draw or click it),
 * so a window alone never widens access or redirects a credential.
 */
async function confirmed(ask: WindowAsk, window: BrowserWindow | null) {
  const options = {
    type: 'warning' as const,
    buttons: [ask.confirm, 'Cancel'],
    defaultId: 1,
    cancelId: 1,
    message: ask.message,
    detail: ask.detail,
  };
  const { response } = window
    ? await dialog.showMessageBox(window, options)
    : await dialog.showMessageBox(options);
  return response === 0;
}

/** Lets renderers run main-hosted commands and read stores. */
export function registerBusIpc(commands: CommandBus, stores: StoreHub) {
  ipcMain.handle(BUS_IPC.run, async (event, id: unknown, params: unknown) => {
    assertAppSender(event);
    if (!isCommandId(id) || COMMANDS[id].host !== 'main') {
      throw new Error(`Unknown main command: ${String(id)}`);
    }
    // A page an account switch left behind acts on the next account: dropped.
    if (isLeftBehind(event.sender)) return undefined;
    const refused = refusedFromWindow(id, params);
    if (refused) throw new Error(refused);
    const window = BrowserWindow.fromWebContents(event.sender);
    // Widening asks the user first; Cancel leaves everything as it was.
    const ask = askFromWindow(
      id,
      params,
      stores.get('app.preferences'),
      stores.get('plugins.list') ?? [],
      stores.get('mcp.status')?.clients ?? [],
    );
    if (ask && !(await confirmed(ask, window))) return undefined;
    return commands.run(id, paramsOfCommand(id, params), window);
  });

  ipcMain.on(BUS_IPC.storeGet, (event, id: unknown) => {
    if (!isAppUrl(event.senderFrame?.url) || typeof id !== 'string') {
      event.returnValue = undefined;
      return;
    }
    event.returnValue = stores.get(id as StoreId);
  });
}
