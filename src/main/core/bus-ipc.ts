import { BrowserWindow, ipcMain } from 'electron';
import { BUS_IPC } from '../../shared/bridge';
import { COMMANDS, isCommandId } from '../../shared/commands';
import type { StoreId } from '../../shared/stores';
import { assertAppSender, isAppUrl } from '../windows/app-url';
import type { CommandBus } from './commands';
import type { StoreHub } from './stores';

/** Lets renderers run main-hosted commands and read stores. */
export function registerBusIpc(commands: CommandBus, stores: StoreHub) {
  ipcMain.handle(BUS_IPC.run, (event, id: unknown, params: unknown) => {
    assertAppSender(event);
    if (!isCommandId(id) || COMMANDS[id].host !== 'main') {
      throw new Error(`Unknown main command: ${String(id)}`);
    }
    return commands.run(
      id,
      params as never,
      BrowserWindow.fromWebContents(event.sender),
    );
  });

  ipcMain.on(BUS_IPC.storeGet, (event, id: StoreId) => {
    if (!isAppUrl(event.senderFrame?.url)) {
      event.returnValue = undefined;
      return;
    }
    event.returnValue = stores.get(id);
  });
}
