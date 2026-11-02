import { BrowserWindow, ipcMain } from 'electron';
import { BUS_IPC } from '../../shared/bridge';
import { COMMANDS, isCommandId, paramsOfCommand } from '../../shared/commands';
import type { StoreId } from '../../shared/stores';
import { assertAppSender, isAppUrl } from '../windows/app-url';
import type { CommandBus } from './commands';
import { refusedFromWindow } from './ipc-params';
import type { StoreHub } from './stores';

/** Lets renderers run main-hosted commands and read stores. */
export function registerBusIpc(commands: CommandBus, stores: StoreHub) {
  ipcMain.handle(BUS_IPC.run, (event, id: unknown, params: unknown) => {
    assertAppSender(event);
    if (!isCommandId(id) || COMMANDS[id].host !== 'main') {
      throw new Error(`Unknown main command: ${String(id)}`);
    }
    const refused = refusedFromWindow(id, params);
    if (refused) throw new Error(refused);
    return commands.run(
      id,
      paramsOfCommand(id, params),
      BrowserWindow.fromWebContents(event.sender),
    );
  });

  ipcMain.on(BUS_IPC.storeGet, (event, id: unknown) => {
    if (!isAppUrl(event.senderFrame?.url) || typeof id !== 'string') {
      event.returnValue = undefined;
      return;
    }
    event.returnValue = stores.get(id as StoreId);
  });
}
