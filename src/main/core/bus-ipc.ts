import { BrowserWindow, ipcMain } from 'electron';
import { confirmed as answeredYes } from '../outbound/dialogs';
import { BUS_IPC } from '../../shared/bridge';
import { COMMANDS, isCommandId, paramsOfCommand } from '../../shared/commands';
import type { StoreId } from '../../shared/stores';
import { appSender, ipcSender } from '../windows/ipc-sender';
import type { CommandBus } from './commands';
import { askFromWindow, refusedFromWindow, type WindowAsk } from './ipc-params';
import type { StoreHub } from './stores';

/**
 * The user's answer, in a dialog main draws (a page can't draw or click it),
 * so a window alone never widens access or redirects a credential.
 */
const confirmed = (ask: WindowAsk, window: BrowserWindow | null) =>
  answeredYes(
    {
      type: 'warning',
      buttons: [ask.confirm, 'Cancel'],
      defaultId: 1,
      cancelId: 1,
      message: ask.message,
      detail: ask.detail,
    },
    window,
  );

/** Lets renderers run main-hosted commands and read stores. */
export function registerBusIpc(commands: CommandBus, stores: StoreHub) {
  ipcMain.handle(BUS_IPC.run, async (event, id: unknown, params: unknown) => {
    const from = appSender(event);
    if (!isCommandId(id) || COMMANDS[id].host !== 'main') {
      throw new Error(`Unknown main command: ${String(id)}`);
    }
    // A page an account switch left behind acts on the next account: dropped.
    if (from.leftBehind) return undefined;
    const refused = refusedFromWindow(id, params);
    if (refused) throw new Error(refused);
    const { window } = from;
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
    // Left behind by an account switch: the next account's stores aren't
    // its to read; it reloads with its own.
    const from = ipcSender(event);
    if (!from || from.leftBehind || typeof id !== 'string') {
      event.returnValue = undefined;
      return;
    }
    event.returnValue = stores.get(id as StoreId);
  });
}
